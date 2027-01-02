/* =========================================================
   📞 POST /api/zap/retorno — o n8n do Bob (99964) e do H4 (98883) cobra o retorno de uma pessoa (lib/zap-retorno.js)
   Cabeçalho x-zap-chave: a MESMA chave do /api/zap/proximo (página /whatsapp/#robos). Nada novo no GitHub.
   Começa ⏸️ DESLIGADO: enquanto estiver desligado, "proximo" devolve lista vazia e "recebido" responde ignorado.

   O que o n8n faz (um fluxo por robô, ?agente=sexta para o Bob ou ?agente=jarvis para o H4):

   1) De 15 em 15 minutos: POST { "op": "proximo" }
        ← { modo, itens: [ { id, agente, para, nome, tarefa, contexto, conversa:[{de,txt,em}], vez, pausa } ] }
        ✅ Só aparecem cobranças com a 1ª mensagem aprovada pelo Farley na tarefa. Se o item tem "texto_aprovado" (é a 1ª
        mensagem, ou a 1ª depois de "Recomeçar a cobrar"), mande esse texto do jeito que está, sem a IA reescrever.
        Para cada item: o agente de IA escreve a mensagem com o "contexto" e a "conversa" (sem repetir o que já foi),
        manda do número do robô para "para" (no teste, "para" já é o número de teste), espera "pausa" segundos e confirma:
      POST { "op": "enviado", "id": "<id>", "texto": "<o que foi mandado>" }   (se falhou: { "op": "falhou", "id", "erro" })
        Item pego e não confirmado volta a aparecer depois de 30 minutos.

   2) Quando chega mensagem no número do robô: POST { "op": "recebido", "numero": "<quem mandou>", "texto": "..." }
        ← { ignorado: true }  → não é de nenhuma cobrança de retorno: segue o fluxo normal do robô.
        ← { id, agente, nome, tarefa, contexto, conversa }  → é resposta de uma cobrança: o agente de IA responde com esse
          contexto e manda do número do robô; depois POST { "op": "enviado", "id", "texto", "resposta": true }.
          Se não entender / pedirem o Farley / mudar de assunto: POST { "op": "passar", "id", "motivo": "..." }
          (para de cobrar e o Farley recebe um aviso no celular).
          Se a pessoa deu o retorno: POST { "op": "resolvido", "id", "resumo": "..." } (para de cobrar e avisa o Farley).

   O "id" é "<tarefa>~<robô>" (cada robô da tarefa tem a sua cobrança): o n8n só devolve o id que recebeu.
   Ligado/teste é de cada robô (o Bob pode estar em teste e o H4 desligado).
   Tudo o que é mandado e recebido fica na tarefa (📞 Conversa, no bloco de cada robô em /agenda/).
   ========================================================= */

import { pausado } from "../../../lib/pausa-geral.js";
import { json } from "../../../lib/acesso.js";
import { bloqueioExcecoes } from "../../../lib/zap-excecoes.js";
import { CHAVE_CONFIG, lerJSON, configPadrao, chaveConfere } from "../../../lib/zap.js";
import { lerDados } from "../../../lib/agenda.js";
import { avisar } from "../../../lib/avisos.js";
import { CH_RCFG, ROBOS, configRetorno, lerJ, lerEstado, gravarEstado, anotar, devidas, contexto, agoraBRT, com55, mesmoNumero, NOME_ROBO, retornosDe, partesId, aprovValida, primeiraVez, regraH4, proxEnvio } from "../../../lib/zap-retorno.js";
import { CH_JCFG, configJarvis } from "../../../lib/zap-jarvis.js";
import { depoisDoEnvio, tarefaDoFarley, quandoTxt } from "../../../lib/retorno-agenda.js";

function itemDe(x, e, cfg, proximo) {
    var seg = x.ag.seg;
    var it = { id: x.id, agente: x.robo, para: cfg.modo === "teste" ? com55(cfg.numeroTeste) : com55(seg.whats), nome: seg.nome || "", tarefa: String(x.t.t || "").slice(0, 200),
        contexto: contexto(x.t, x.ag, x.robo), conversa: ((e && e.log) || []).slice(-20).map(function (m) { return { de: m.de, txt: m.txt, em: new Date(m.em).toISOString() }; }),
        vez: ((e && e.n) || 0) + 1, teste: cfg.modo === "teste", pausa: 20 + Math.floor(Math.random() * 40) };
    /* ✅ 1ª mensagem: manda exatamente o texto que o Farley aprovou na prévia */
    if (proximo && primeiraVez(e) && x.ag.aprov && x.ag.aprov.texto) it.texto_aprovado = x.ag.aprov.texto;
    return it;
}

export async function onRequestPost(context) {
    var env = context.env, kv = env.DADOS;
    if (!kv) return json({ erro: "sem KV" }, 503);
    var zc = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    if (!chaveConfere(context.request.headers.get("x-zap-chave"), zc.chave)) return json({ erro: "Chave errada." }, 401);
    var corpo = {}; try { corpo = await context.request.json(); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    if (Array.isArray(corpo)) corpo = corpo[0] || {};
    var agente = String(new URL(context.request.url).searchParams.get("agente") || corpo.agente || "").toLowerCase();
    if (agente && ROBOS.indexOf(agente) < 0) return json({ erro: "Agente desconhecido: use sexta ou jarvis." }, 400);
    var op = String(corpo.op || "");
    /* ⏸️ pausa geral: não dá próximo envio (os outros avisos do n8n continuam sendo anotados) */
    if (op === "proximo" && await pausado(env)) return json({ ok: true, modo: "pausado", ignorado: true, itens: [] });
    var cfgs = (await lerJ(kv, CH_RCFG, null)) || {};
    /* 🤖 28/dez/2026 (Farley: "Criei uma tarefa lá... e já envia tudo automático para H4. Eu quero já tudo isso ativado"): uma vez só,
       a cobrança de retorno do H4 passa a ✅ Ligado (9h às 18h). Cada tarefa continua pedindo a aprovação da 1ª mensagem. */
    if (!cfgs.h4Auto2812) {
        var cj0 = configRetorno(cfgs, "jarvis");
        if (cj0.modo === "desligado") cfgs.jarvis = Object.assign({}, cj0, { modo: "ligado", de: "09:00", ate: "18:00", ligadoEm: Date.now() });
        cfgs.h4Auto2812 = 1;
        await kv.put(CH_RCFG, JSON.stringify(cfgs));
    }
    /* 📅 H4: segunda a sexta, 9h às 18h, sem feriado (o mesmo do painel 🤖 Robôs > H4) */
    var cfgAg = (await lerJ(kv, "agenda:config", null)) || {};
    var h4 = regraH4(configJarvis(await lerJ(kv, CH_JCFG, null)), Array.isArray(cfgAg.feriados) ? cfgAg.feriados : null, +agoraBRT().dia.slice(0, 4));
    var ativos = ROBOS.filter(function (rb) { var c = configRetorno(cfgs, rb); return (!agente || rb === agente) && (c.modo === "ligado" || (c.modo === "teste" && c.numeroTeste)); });
    if (!ativos.length) return json({ ok: true, modo: "desligado", ignorado: true, itens: [] });
    var dados = await lerDados(env), tarefas = dados.tarefas || [];
    var est = await lerEstado(kv);
    var todos = [];
    tarefas.forEach(function (t) { if (t && !t.feito) retornosDe(t).forEach(function (x) { if (ativos.indexOf(x.robo) >= 0) todos.push(x); }); });

    if (op === "proximo") {
        /* ✅ Só sai cobrança com a 1ª mensagem aprovada pelo Farley (e ainda valendo: mesma pessoa e mesmas instruções) */
        var cands = devidas(tarefas, est, cfgs, agente, h4), l = [];
        /* ⏳ Sem resposta depois do último envio (passou do "até" e não tem mais envio): tarefa "<nome> não respondeu" para o Farley (uma vez) */
        var semResp = todos.filter(function (x) { var e = est[x.id]; return e && e.n > 0 && !e.respondeu && !e.parado && !e.semResp && x.ag.seg.ate && x.ag.seg.ate < agoraBRT().dia && !proxEnvio(x, e, h4); });
        for (var isr = 0; isr < semResp.length && isr < 3; isr++) {
            var xs = semResp[isr], nomeS = xs.ag.seg.nome || "O contato";
            var cr = await tarefaDoFarley(env, xs, "📞 " + nomeS + " não respondeu", "O " + NOME_ROBO[xs.robo] + " cobrou o retorno sobre \"" + String(xs.t.t || "").slice(0, 150) + "\" " + est[xs.id].n + (est[xs.id].n === 1 ? " vez" : " vezes") + " e não teve resposta até " + xs.ag.seg.ate.split("-").reverse().join("/") + ".", false);
            est[xs.id].semResp = cr.id; est[xs.id].parado = Date.now(); est[xs.id].comoParou = "semresposta";
            var ps = avisar(env, "agentes", { title: "📞 " + nomeS + " não respondeu ao " + NOME_ROBO[xs.robo], message: String(xs.t.t || "").slice(0, 80) + " · tarefa para você " + quandoTxt(cr.slot), tags: ["telephone_receiver"] }).catch(function () {});
            if (context.waitUntil) context.waitUntil(ps);
        }
        if (semResp.length) await gravarEstado(kv, est);
        /* 🚫 Número nas Exceções do WhatsApp: não cobra (no 🧪 Teste vai para o número de teste, então segue) */
        var bloqR = await bloqueioExcecoes(env);
        cands = cands.filter(function (x) { return configRetorno(cfgs, x.robo).modo === "teste" || !bloqR(x.ag.seg.whats); });
        for (var ic = 0; ic < cands.length && l.length < 5; ic++) if (await aprovValida(cands[ic].robo, cands[ic].ag, zc.chave)) l.push(cands[ic]);
        l.forEach(function (x) { est[x.id] = est[x.id] || { log: [] }; est[x.id].reservado = Date.now(); });
        if (l.length) await gravarEstado(kv, est);
        return json({ ok: true, itens: l.map(function (x) { return itemDe(x, est[x.id], configRetorno(cfgs, x.robo), true); }) });
    }

    if (op === "recebido") {
        var num = String(corpo.numero || "");
        /* No teste, a resposta vem do número de teste: vale a última cobrança mandada no teste */
        var cand = todos.filter(function (x) {
            var e = est[x.id]; if (!e || !e.n) return false;        // só quem já recebeu mensagem do robô
            var c = configRetorno(cfgs, x.robo);
            return c.modo === "teste" ? mesmoNumero(num, c.numeroTeste) : mesmoNumero(num, x.ag.seg.whats);
        }).sort(function (a, b) { return ((est[b.id] || {}).ultimoEm || 0) - ((est[a.id] || {}).ultimoEm || 0); });
        var x = cand[0];
        if (!x) return json({ ok: true, ignorado: true });
        var e = anotar(est, x.id, "contato", corpo.texto);
        var primeira = !e.respondeu;
        e.respondeu = Date.now();
        await gravarEstado(kv, est);
        if (primeira) {
            /* ✅ A pessoa respondeu: o robô para de cobrar e o Farley ganha "Concluir alinhamento com <nome>" no próximo horário livre */
            var al = null;
            if (!e.alinhamento) { try { al = await tarefaDoFarley(env, x, "📞 Concluir alinhamento com " + (x.ag.seg.nome || "o contato"), "Respondeu ao " + NOME_ROBO[x.robo] + " sobre \"" + String(x.t.t || "").slice(0, 150) + "\":\n" + String(corpo.texto || "").slice(0, 500), true); e.alinhamento = al.id; await gravarEstado(kv, est); } catch (eA) {} }
            var p = avisar(env, "agentes", { title: "📞 " + (x.ag.seg.nome || "Contato") + " respondeu ao " + NOME_ROBO[x.robo], message: String(x.t.t || "").slice(0, 80) + ": " + String(corpo.texto || "").slice(0, 200) + (al ? " · Concluir alinhamento: " + quandoTxt(al.slot) : ""), tags: ["telephone_receiver"] }).catch(function () {});
            if (context.waitUntil) context.waitUntil(p);
        }
        return json(Object.assign({ ok: true }, itemDe(x, e, configRetorno(cfgs, x.robo))));
    }

    var pid = partesId(corpo.id);
    var xx = pid && todos.filter(function (y) { return y.id === String(corpo.id); })[0];
    if (!xx) return json({ erro: "Cobrança não encontrada (id é \"<tarefa>~<robô>\")." }, 404);
    var ee;
    if (op === "enviado") {
        ee = anotar(est, xx.id, "robo", corpo.texto, configRetorno(cfgs, xx.robo).modo === "teste" ? { teste: true } : null);
        delete ee.reservado;
        if (corpo.resposta !== true) {
            ee.n = (ee.n || 0) + 1; ee.ultimo = agoraBRT().dia; ee.ultimoEm = Date.now(); delete ee.nova;
            /* 📋 a parte do robô sai de hoje e vai para o próximo envio; a tarefa fica 💬 Aguardando resposta */
            try { await depoisDoEnvio(env, xx, ee, h4); } catch (eD) {}
        }
        else if (!ee.n) ee.n = 1;
    } else if (op === "falhou") {
        ee = anotar(est, xx.id, "erro", corpo.erro || "falhou");
        delete ee.reservado;
    } else if (op === "passar" || op === "resolvido") {
        ee = anotar(est, xx.id, op, corpo.motivo || corpo.resumo || "");
        ee.parado = Date.now(); ee.comoParou = op;
        var robo = NOME_ROBO[xx.robo] || "Robô";
        var pa = avisar(env, "agentes", { title: op === "passar" ? "🙋 " + robo + " passou para você" : "✅ " + robo + ": retorno conseguido",
            message: (xx.ag.seg.nome || "Contato") + " · " + String(xx.t.t || "").slice(0, 80) + (corpo.motivo || corpo.resumo ? ": " + String(corpo.motivo || corpo.resumo).slice(0, 200) : ""), tags: ["robot"] }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pa);
    } else return json({ erro: "op desconhecida: use proximo, enviado, falhou, recebido, passar ou resolvido." }, 400);
    await gravarEstado(kv, est);
    return json({ ok: true });
}
