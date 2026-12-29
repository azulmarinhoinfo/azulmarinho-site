/* =========================================================
   📞→📋 COBRANÇA DE RETORNO NA AGENDA (Farley, 27/dez/2026, liberado 28/dez):
   "tarefa com Farley + Bob tem partes separadas com horário próprio; parte do Bob sai do dia após envio (repetição pula para
    o próximo disparo); tarefa fica Aguardando resposta; resposta da pessoa → Bob para e cria tarefa p/ Farley
    'Concluir alinhamento com X' no próximo horário livre + aviso; sem resposta após último envio → tarefa 'X não respondeu';
    só Farley conclui."
   Chamado pelo /api/zap/retorno (lib/zap-retorno.js). Nunca conclui a tarefa: só o Farley conclui.
   ========================================================= */

import { lerDados, gravar, CH_DADOS, CH_CONFIG, novoId, limparTarefa, itensDasTarefas, itensExternos, ler, hojeBrasilia, RESERVAS_PADRAO } from "./agenda.js";
import { horariosLivres } from "./pedidos.js";
import { proxEnvio, NOME_ROBO, retornosDe, configRetorno, regraH4, lerEstado, lerJ, CH_RCFG, agoraBRT } from "./zap-retorno.js";
import { CH_JCFG, configJarvis } from "./zap-jarvis.js";

function somaD(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }

/* Depois de cada mensagem do robô: a tarefa fica 💬 Aguardando resposta e, se o robô é o responsável principal,
   a tarefa sai de hoje e vai para o próximo envio (ou fica sem dia, se não tem mais envio). */
export async function depoisDoEnvio(env, x, e, h4) {
    var dados = await lerDados(env), t = dados.tarefas.filter(function (y) { return y && y.id === x.t.id; })[0];
    if (!t || t.feito) return;
    var agora = Date.now(), seg = (x.ag && x.ag.seg) || {};
    if (t.st !== "resp" && !e.respondeu) { t.st = "resp"; t.stDesde = agora; }
    if (t.resp === x.robo) {
        var px = proxEnvio(x, e, h4);
        if (t.ag) { if (px) t.ag = { dia: px, ini: seg.hora || t.ag.ini || "", fim: "" }; else delete t.ag; }
        else if (t.prazo) { if (px) t.prazo = px; }
    }
    t.editadoEm = agora;
    await gravar(env, CH_DADOS, dados);
}

/* O primeiro horário livre do Farley a partir de agora (blocos de 30 min das 8h às 22h; Futurotec, dormir, missa e o que já
   está na agenda dele ocupam — o mesmo jeito do 🕒 Horários livres) */
export async function proximoLivre(env, dados) {
    var hoje = hojeBrasilia(), ate = somaD(hoje, 14);
    var itens = itensDasTarefas(dados.tarefas, hoje, ate, dados.listas);
    try { itens = itens.concat(await itensExternos(env, hoje, ate, true)); } catch (e) {}
    var cfg = await ler(env, CH_CONFIG, {}) || {};
    var res = Array.isArray(cfg.reservas) ? cfg.reservas : RESERVAS_PADRAO;
    /* 🌙 29/dez/2026: a mesma regra das outras tarefas automáticas (seg a sex só depois das 20h; sem vaga, dia seguinte) */
    var l = horariosLivres({ seg: "", turnoId: "" }, itens, res, { dur: 30, dias: 14, maxDias: 14 });
    for (var j = 0; j < l.length; j++) {
        var w = new Date(l[j].dia + "T12:00:00Z").getUTCDay(), sem = w >= 1 && w <= 5;
        var hs = l[j].horas.filter(function (x) { return !sem || x.ini >= "20:00"; });
        if (hs.length) return { dia: l[j].dia, ini: hs[0].ini, fim: hs[0].fim };
    }
    return null;
}

/* Cria a tarefa do Farley (Concluir alinhamento / não respondeu) no mesmo grupo da tarefa de origem */
export async function tarefaDoFarley(env, x, titulo, nota, respondeu) {
    var dados = await lerDados(env), orig = dados.tarefas.filter(function (y) { return y && y.id === x.t.id; })[0] || x.t;
    var slot = await proximoLivre(env, dados);
    var t = limparTarefa({ t: titulo, nota: nota, lista: orig.lista, subcat: orig.subcat, resp: "admin", prio: 2, cliId: orig.cliId,
        ag: slot ? { dia: slot.dia, ini: slot.ini, fim: slot.fim } : null, prazo: slot ? "" : hojeBrasilia() });
    t.id = novoId(); t.criadoPor = "admin"; t.autor = NOME_ROBO[x.robo] || "Robô"; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    /* a tarefa de origem deixa de estar "Aguardando resposta" quando a pessoa respondeu */
    if (respondeu && orig && orig.id && orig.st === "resp") { delete orig.st; orig.stDesde = Date.now(); }
    await gravar(env, CH_DADOS, dados);
    return { id: t.id, slot: slot };
}

export function quandoTxt(slot) {
    if (!slot) return "sem horário livre nos próximos 14 dias (ficou para hoje)";
    var w = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][new Date(slot.dia + "T12:00:00Z").getUTCDay()];
    return w + ", " + slot.dia.slice(8, 10) + "/" + slot.dia.slice(5, 7) + " às " + slot.ini;
}

/* 🤖 Para a agenda: o próximo envio de cada robô com 📞 cobrar retorno, por tarefa.
   { <tarefa>: { jarvis: { prox, ini, nome, n, modo } } }. Sem próximo envio (parou, respondeu, passou do "até"): prox "". */
export async function robosNaAgenda(env, tarefas) {
    var kv = env.DADOS, r = {};
    var lista = []; (tarefas || []).forEach(function (t) { if (t && !t.feito) retornosDe(t).forEach(function (x) { lista.push(x); }); });
    if (!lista.length) return r;
    var est = await lerEstado(kv), cfgs = (await lerJ(kv, CH_RCFG, null)) || {}, cfgAg = (await lerJ(kv, CH_CONFIG, null)) || {};
    var hoje = agoraBRT();
    var h4 = regraH4(configJarvis(await lerJ(kv, CH_JCFG, null)), Array.isArray(cfgAg.feriados) ? cfgAg.feriados : null, +hoje.dia.slice(0, 4));
    lista.forEach(function (x) {
        var e = est[x.id] || {}, seg = x.ag.seg || {};
        (r[x.t.id] = r[x.t.id] || {})[x.robo] = { prox: proxEnvio(x, e, h4, hoje), ini: seg.hora || "", nome: seg.nome || "", n: e.n || 0, modo: configRetorno(cfgs, x.robo).modo };
    });
    return r;
}
