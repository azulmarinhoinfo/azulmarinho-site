/* =========================================================
   📲 Confirmar vínculo pelo WhatsApp (Farley, 29/dez/2026):
   "Bacana seria se ele me fizesse essa pergunta pelo Bob mesmo, no meu WhatsApp... caiu um valor tal, é sugerido um valor
    de tal pessoa que pagou ontem, pode confirmar? E aí ele confirma esse vínculo. Ou então, se eu não fizer essa confirmação
    no WhatsApp, deixar esse vínculo como uma tarefa pendente."

   💳 Também a saída: débito do banco ou do cartão com o valor de uma conta de assinatura (💳 Meu pagamento, origem ass:)
   que o 🔄 Puxar não ligou sozinho (ele liga sozinho quando é a mesma conta e até 3 dias de diferença).
   Quando o banco traz um movimento com o mesmo valor de um pagamento registrado à mão (💡 "É isto?" com item já pago, como o
   💵 Pagar agora das Assinaturas que fica ⏳ aguardando o banco), o site NÃO liga sozinho: monta uma pergunta para o Farley.
     • O robô (n8n) busca a pergunta em GET /api/zap/vinculo (só no horário do Bob, zap:config de/ate) e manda SÓ para o
       número do Farley. A resposta dele ("SIM 1234" / "NAO 1234"; só "sim" se houver uma pergunta aberta) vem em
       POST /api/zap/vinculo { op: "resposta", numero, texto }.
     • SIM → vincula (lib/vinculo.js vincular) e a assinatura fica paga. NÃO → ✕ Não é (não pergunta mais).
     • Sem resposta em HORAS_TAREFA depois do envio (ou sem envio em 24 h) → tarefa na agenda dele
       "🔗 Confirmar vínculo: R$ X ↔ Fulano" no próximo horário livre. O ✓/✕ do 💡 É isto? no Financeiro resolve também.
     • Resolvido por qualquer caminho (WhatsApp, Financeiro, desvinculado) → a pergunta fecha e a tarefa fica feita.
   Nada vai para clientes: o único número é o do Farley (cfg.numero).
   KV "fin:avisosVinc" = { cfg: { numero, agente }, itens: { <b>|<k>: { cod, b, k, v, desc, quem, dia, conta, criado,
     enviado, resp, tarefa, fim } } }
   ========================================================= */

import { lerCaixa } from "./caixa.js";
import { lerDados, gravar, CH_DADOS, limparTarefa, novoId, hojeBrasilia } from "./agenda.js";
import { juntarTudo } from "./financeiro.js";
import { lerFin } from "./fin-config.js";
import { lerV, gravarV, vincular, cobertura, sugestoes } from "./vinculo.js";
import { sincronizarAssinKV } from "./assinaturas-fin.js";
import { proximoLivre } from "./retorno-agenda.js";
import { CHAVE_CONFIG, lerJSON, configPadrao } from "./zap.js";

export var CH_AVV = "fin:avisosVinc";
export var NUMERO_FARLEY = "5531999646857";
var HORAS_TAREFA = 6, HORAS_SEM_ENVIO = 24, DIA_MS = 86400000;

function r2(n) { return Math.round((+n || 0) * 100) / 100; }
function reais(v) { return "R$ " + r2(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
function dm(d) { return d ? d.slice(8, 10) + "/" + d.slice(5, 7) : ""; }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function agoraBRT() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(11, 16); }

/* 31 9 9964-6857 ou 31 9964-6857 (com e sem o 9), com ou sem 55 */
export function mesmoNumero(a, b) {
    var lim = function (n) { n = String(n || "").replace(/\D/g, ""); if (n.indexOf("55") === 0 && n.length >= 12) n = n.slice(2); return n.slice(0, 2) + "|" + n.slice(-8); };
    var x = lim(a), y = lim(b);
    return x.length > 9 && x === y;
}

export async function lerAvisos(env) {
    var a = await lerJSON(env.DADOS, CH_AVV, null) || {};
    a.cfg = a.cfg && typeof a.cfg === "object" ? a.cfg : {};
    if (!a.cfg.numero) a.cfg.numero = NUMERO_FARLEY;
    if (a.cfg.agente !== "jarvis") a.cfg.agente = "sexta";
    a.itens = a.itens && typeof a.itens === "object" ? a.itens : {};
    return a;
}
async function gravarAvisos(env, a) {
    /* fechados há mais de 30 dias saem */
    var lim = Date.now() - 30 * DIA_MS;
    Object.keys(a.itens).forEach(function (id) { var x = a.itens[id]; if (x.fim && x.fim < lim) delete a.itens[id]; });
    await env.DADOS.put(CH_AVV, JSON.stringify(a));
}
function codigoNovo(a) {
    var usados = {}; Object.keys(a.itens).forEach(function (id) { if (!a.itens[id].fim) usados[a.itens[id].cod] = 1; });
    for (var i = 0; i < 50; i++) { var c = String(1000 + Math.floor(Math.random() * 9000)); if (!usados[c]) return c; }
    return String(Date.now()).slice(-4);
}

async function base(env) {
    var dados = await lerDados(env), cx = await lerCaixa(env), v = await lerV(env);
    var j = await juntarTudo(env, dados, hojeBrasilia().slice(0, 4));
    return { dados: dados, cx: cx, v: v, todos: j.todos, cv: cobertura(v, cx.lanc) };
}

export function textoPergunta(x) {
    return (x.sai ? "🔗 Saiu " + reais(x.v) + (x.conta ? " do " + x.conta : "") : "🔗 Caiu " + reais(x.v) + (x.conta ? " no " + x.conta : "")) + " (" + dm(x.dia) + (x.desc ? ", " + x.desc : "") + ").\n" +
        (x.sai ? "Parece a conta de *" : "Parece o pagamento de *") + (x.quem || "?") + "*" + (x.item ? " · " + x.item : "") + (x.diaItem ? " (" + dm(x.diaItem) + ")" : "") + ".\n\n" +
        "Confirma? Responda *SIM " + x.cod + "* ou *NAO " + x.cod + "*.";
}

/* Acha as perguntas novas, fecha as resolvidas e cria a tarefa das sem resposta. Devolve o estado. */
export async function atualizarAvisos(env, B) {
    B = B || await base(env);
    var a = await lerAvisos(env), mudou = false, agora = Date.now();
    var nomes = {}; try { (await lerFin(env)).contas.forEach(function (c) { nomes[c.id] = c.nome; }); } catch (e) {}
    var ligadoB = {}; Object.keys(B.v.l).forEach(function (k) { ligadoB[B.v.l[k].b] = 1; });
    var nao = {}; B.v.nao.forEach(function (p) { nao[p] = 1; });
    var existe = {}; B.cx.lanc.forEach(function (l) { existe[l.id] = l; });

    var desde = new Date(agora - 3 * 3600000 - 3 * DIA_MS).toISOString().slice(0, 10);   // só o que caiu nos últimos 3 dias (o antigo fica no 💡 É isto?)
    /* 1) novas: só sugestão com item já pago à mão (o dinheiro já foi dado como recebido, falta o banco) */
    sugestoes(B.cx.lanc, B.todos, B.v, B.cv.cob).forEach(function (s) {
        if (!s.item || s.b.dia < desde) return;
        /* 💳 ou: débito do banco/cartão com o valor da sua conta de assinatura (💳 Meu pagamento, origem ass:) que o 🔄 Puxar não ligou sozinho
           (conta diferente da escolhida ou data longe) */
        var li = /^cx:/.test(s.item.k) ? existe[s.item.k.slice(3)] : null, sai = s.b.tipo === "saida";
        var custo = sai && li && /^ass:/.test(li.origem || "") && li.pago === false;
        if (!custo && !(s.item.pago && !sai)) return;
        var id = s.b.id + "|" + s.item.k;
        if (a.itens[id]) return;
        a.itens[id] = { cod: codigoNovo(a), b: s.b.id, k: s.item.k, v: s.b.v, dia: s.b.dia, desc: linha(s.b.cli || s.b.desc, 50),
            conta: linha(nomes[s.b.conta] || "", 30), quem: linha(s.item.quem || s.item.desc, 60), item: linha(s.item.quem ? s.item.desc : "", 60),
            diaItem: s.item.dia || "", criado: agora };
        if (custo) { a.itens[id].sai = 1; a.itens[id].quem = linha(li.cli || s.item.desc, 60); a.itens[id].item = "sua assinatura"; }
        mudou = true;
    });

    /* 1b) 💳 conta de assinatura com valor que varia (Farley, 29/dez/2026: "Sky varia (620–670): ao achar o débito na fatura/conta,
       atualizar o valor daquele mês com o valor real"): débito com até 15% de diferença, até 5 dias da data, na mesma conta (ou com o
       nome da assinatura no extrato). SIM liga e o mês fica com o valor do banco (lib/vinculo.js: o valor do item vira o do banco). */
    var usadoB = {}, usadoK = {};
    Object.keys(a.itens).forEach(function (id) { var x = a.itens[id]; if (!x.fim) { usadoB[x.b] = 1; usadoK[x.k] = 1; } });
    var abertasAss = B.cx.lanc.filter(function (l) { return /^ass:/.test(l.origem || "") && l.pago === false && !l.bco && !usadoK["cx:" + l.id] && !B.cv.cob["cx:" + l.id] && !B.v.l["cx:" + l.id] && l.v > 0; });
    if (abertasAss.length) B.cx.lanc.forEach(function (bl) {
        if (!/^banco:/.test(bl.origem || "") || bl.junto || ligadoB[bl.id] || usadoB[bl.id] || bl.tipo !== "saida" || !(bl.v > 0) || (bl.dia || "") < desde) return;
        var ext = linha((bl.desc || "") + " " + (bl.cli || ""), 200).toLowerCase(), melhor = null, mp = 99;
        abertasAss.forEach(function (l) {
            if (usadoK["cx:" + l.id] || nao[bl.id + "|cx:" + l.id]) return;
            var dif = Math.abs(bl.v - l.v); if (dif < 0.005 || dif > Math.max(5, l.v * 0.15)) return;
            var dd = Math.abs((Date.parse(bl.dia) - Date.parse(l.dia)) / DIA_MS); if (!(dd <= 5)) return;
            var nome = String(l.cli || "").toLowerCase().split(/\s+/)[0] || "";
            if (!(l.conta && l.conta === bl.conta) && !(nome.length >= 3 && ext.indexOf(nome) >= 0)) return;
            if (dd < mp) { mp = dd; melhor = l; }
        });
        if (!melhor) return;
        usadoK["cx:" + melhor.id] = usadoB[bl.id] = 1;
        var id2 = bl.id + "|cx:" + melhor.id;
        if (a.itens[id2]) return;
        a.itens[id2] = { cod: codigoNovo(a), b: bl.id, k: "cx:" + melhor.id, v: bl.v, dia: bl.dia, desc: linha(bl.cli || bl.desc, 50), conta: linha(nomes[bl.conta] || "", 30),
            quem: linha(melhor.cli || melhor.desc, 60), item: "sua assinatura, prevista " + reais(melhor.v), diaItem: melhor.dia || "", criado: agora, sai: 1 };
        mudou = true;
    });

    /* 2) resolvidas por outro caminho (✓/✕ no Financeiro, banco apagado, item já ligado a outro) → fecha */
    var fechar = [];
    Object.keys(a.itens).forEach(function (id) {
        var x = a.itens[id]; if (x.fim) return;
        var res = "";
        if (B.v.l[x.k] && B.v.l[x.k].b === x.b) res = "sim";
        else if (nao[x.b + "|" + x.k]) res = "nao";
        else if (!existe[x.b] || ligadoB[x.b] || B.v.l[x.k] || B.cv.cob[x.k]) res = "outro";
        if (res) { x.fim = agora; if (!x.resp) x.resp = res + ":site"; fechar.push(x); mudou = true; }
    });

    /* 3) sem resposta: tarefa pendente na agenda dele */
    var semResp = Object.keys(a.itens).map(function (id) { return a.itens[id]; }).filter(function (x) {
        if (x.fim || x.tarefa) return false;
        return x.enviado ? agora - x.enviado > HORAS_TAREFA * 3600000 : agora - x.criado > HORAS_SEM_ENVIO * 3600000;
    });
    if (semResp.length || fechar.some(function (x) { return x.tarefa; })) {
        var dados = await lerDados(env), mudouD = false;
        var listaFin = (dados.listas || []).filter(function (l) { return l && /financ/i.test(l.id + " " + (l.nome || "")); })[0];
        for (var i = 0; i < semResp.length; i++) {
            var x = semResp[i], slot = null;
            try { slot = await proximoLivre(env, dados); } catch (e) {}
            var t = limparTarefa({ t: "🔗 Confirmar vínculo: " + reais(x.v) + " ↔ " + (x.quem || "?"),
                nota: (x.sai ? "Saiu " : "Caiu ") + reais(x.v) + (x.conta ? (x.sai ? " do " : " no ") + x.conta : "") + " em " + dm(x.dia) + (x.desc ? " (" + x.desc + ")" : "") + ".\n" +
                    "Parece o pagamento de " + (x.quem || "?") + (x.item ? " · " + x.item : "") + ".\n\n" +
                    "Confirme em 💰 Financeiro › 💡 É isto? (✓ é isto / ✕ não é), ou responda SIM " + x.cod + " / NAO " + x.cod + " no WhatsApp.\n/financeiro/",
                lista: listaFin ? listaFin.id : "geral", resp: "admin", prio: 2,
                ag: slot ? { dia: slot.dia, ini: slot.ini, fim: slot.fim } : null, prazo: slot ? "" : hojeBrasilia() });
            t.id = novoId(); t.criadoPor = "admin"; t.autor = "Financeiro"; t.criadoEm = agora; t.feito = false;
            dados.tarefas.push(t); x.tarefa = t.id; mudouD = mudou = true;
        }
        fechar.forEach(function (x) {
            if (!x.tarefa) return;
            var t = dados.tarefas.filter(function (y) { return y && y.id === x.tarefa; })[0];
            if (t && !t.feito) { t.feito = true; t.feitoEm = agora; t.feitoPor = "Financeiro"; mudouD = true; }
        });
        if (mudouD) await gravar(env, CH_DADOS, dados);
    }
    if (mudou) await gravarAvisos(env, a);
    return a;
}

/* Para o robô: as perguntas a mandar agora (só no horário do Bob; cada uma uma vez) */
export async function paraEnviar(env, agente) {
    var a = await atualizarAvisos(env);
    var zc = configPadrao(await lerJSON(env.DADOS, CHAVE_CONFIG, null)), h = agoraBRT();
    var ag = agente === "jarvis" || agente === "sexta" ? agente : a.cfg.agente;
    if (h < zc.de || h >= zc.ate) return { itens: [], motivo: "fora do horário do Bob (" + zc.de + " às " + zc.ate + ")", agente: ag };
    var agora = Date.now(), saida = [];
    Object.keys(a.itens).forEach(function (id) {
        var x = a.itens[id];
        if (x.fim || x.enviado || x.tarefa || saida.length >= 3) return;
        x.enviado = agora;
        saida.push({ id: "vinc|" + x.cod, numero: a.cfg.numero, texto: textoPergunta(x), agente: ag, tipo: "vinculo" });
    });
    if (saida.length) await gravarAvisos(env, a);
    return { itens: saida, agente: ag };
}

/* O envio falhou: volta para a fila */
export async function envioFalhou(env, cod) {
    var a = await lerAvisos(env), ok = false;
    Object.keys(a.itens).forEach(function (id) { var x = a.itens[id]; if (x.cod === cod && !x.fim) { delete x.enviado; ok = true; } });
    if (ok) await gravarAvisos(env, a);
    return ok;
}

/* Confirma ou recusa (WhatsApp ou botão do site) */
export async function decidir(env, x, sim, por) {
    var B = await base(env);
    if (sim) {
        if (B.cv.cob[x.k] || B.v.l[x.k]) throw new Error("Esse pagamento já está vinculado.");
        var lb = B.cx.lanc.filter(function (l) { return l.id === x.b; })[0];
        if (!lb || lb.junto) throw new Error("Esse movimento do banco não está mais livre.");
        var its = B.todos.filter(function (m) { return m.k === x.k; }), it = its[0];
        if (!it) throw new Error("Não achei mais esse pagamento no site.");
        await vincular(env, x.k, x.b, it, por || "WhatsApp");
        await sincronizarAssinKV(env, "vinculo");
    } else {
        var par = x.b + "|" + x.k;
        if (B.v.nao.indexOf(par) < 0) { B.v.nao.push(par); await gravarV(env, B.v); }
    }
    var a = await lerAvisos(env), y = a.itens[x.b + "|" + x.k];
    if (y) { y.resp = (sim ? "sim" : "nao") + ":" + (por || "WhatsApp"); await gravarAvisos(env, a); }
    await atualizarAvisos(env);   // fecha e marca a tarefa como feita
}

/* Resposta do WhatsApp: "SIM 1234", "não 1234", "1234 sim"; só "sim" vale se houver uma pergunta aberta */
export async function resposta(env, numero, texto) {
    var a = await lerAvisos(env);
    if (!mesmoNumero(numero, a.cfg.numero)) return { ok: false, ignorado: "não é o número do Farley" };
    var t = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    var m = /^\s*(?:(sim|s|nao|n|confirmo|confirma|ok)\b\W*(\d{4})?|(\d{4})\W*(sim|s|nao|n|confirmo|confirma|ok)\b)\s*[.!]*\s*$/.exec(t);
    if (!m) return { ok: false, ignorado: "não é resposta de vínculo" };
    var pal = m[1] || m[4], cod = m[2] || m[3] || "", sim = !/^n/.test(pal);
    var abertos = Object.keys(a.itens).map(function (id) { return a.itens[id]; }).filter(function (x) { return !x.fim && x.enviado; });
    var x = cod ? abertos.filter(function (y) { return y.cod === cod; })[0] : (abertos.length === 1 ? abertos[0] : null);
    if (!x) return { ok: false, ignorado: cod ? "código não achado" : (abertos.length ? "mais de uma pergunta aberta: precisa do código" : "nenhuma pergunta aberta"),
        texto: abertos.length > 1 && !cod ? "Tenho " + abertos.length + " perguntas abertas. Responda com o código, por exemplo *SIM " + abertos[0].cod + "*." : "" };
    try { await decidir(env, x, sim, "WhatsApp"); }
    catch (e) { return { ok: false, erro: e.message, texto: "⚠️ Não consegui: " + e.message }; }
    return { ok: true, sim: sim, texto: sim ? "✅ Ligado: " + reais(x.v) + " ↔ " + x.quem + "." : "👍 Certo, não liguei. Não pergunto de novo." };
}

/* Para o site: as perguntas abertas */
export function abertos(a) {
    return Object.keys(a.itens).map(function (id) { var x = a.itens[id]; return x.fim ? null : { id: id, cod: x.cod, v: x.v, dia: x.dia, quem: x.quem, item: x.item, conta: x.conta, enviado: x.enviado || 0, tarefa: x.tarefa || "" }; }).filter(Boolean);
}
