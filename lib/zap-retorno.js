/* =========================================================
   📞 COBRAR RETORNO DE UMA PESSOA pelo robô (Farley, 26/dez/2026)
   "Cobrar retorno de uma pessoa pelo Bob (99964) ou pelo H4 (98883) na tarefa: o robô manda do número dele,
    se apresenta como assistente virtual do Farley, varia o texto, na frequência escolhida até uma data,
    conversa; se não entender, passa para o Farley e avisa. As respostas ficam na tarefa."

   Na tarefa (lib/agenda.js limparTarefa), cada robô tem a sua parte (27/dez/2026):
     ags.sexta / ags.jarvis = { faz: "retorno", instr, seg { nome, whats, freq "1"|"2"|"7"|"dias", dias, hora, de, ate, pararResp } }.
   O robô precisa estar entre os responsáveis (resp ou resps). O id que vai para o n8n é "<tarefa>~<robô>".
   Ligado/teste é de cada robô: zap:retorno:config = { sexta: {modo, numeroTeste, de, ate}, jarvis: {...} }.

   TRAVA: começa ⏸️ DESLIGADO (zap:retorno:config.modo). Desligado = o n8n não recebe nada e nada é guardado.
   🧪 Teste = tudo vai só para o número de teste. ✅ Ligado só escrevendo LIGAR (o servidor confere).
   Quem escreve e manda a mensagem é o n8n (o agente de IA do Bob/H4); o site diz quem, quando e o que pedir,
   e guarda a conversa (zap:retorno:estado). O passo a passo do n8n está em functions/api/zap/retorno.js.
   ========================================================= */

import { nacionaisCalc, locaisDoAno, FERIADOS_LOCAIS_PADRAO } from "./feriados.js";

export var CH_RCFG = "zap:retorno:config";
export var CH_REST = "zap:retorno:estado";
export var NUM_ROBO = { sexta: "5531999646857", jarvis: "5531988836857" };
export var NOME_ROBO = { sexta: "Bob", jarvis: "H4" };
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;

export var ROBOS = ["sexta", "jarvis"];
/* Configuração de um robô (a gravada é { sexta: {...}, jarvis: {...} }) */
export function configRetorno(todas, robo) {
    var c = todas && typeof todas === "object" && todas[robo] && typeof todas[robo] === "object" ? todas[robo] : {};
    var nt = String(c.numeroTeste || "").replace(/\D/g, "").slice(0, 15);
    return {
        modo: /^(desligado|teste|ligado)$/.test(c.modo || "") ? c.modo : "desligado",
        numeroTeste: nt.length >= 10 ? nt : "",
        de: HORA_OK.test(c.de || "") ? c.de : "09:00",
        ate: HORA_OK.test(c.ate || "") ? c.ate : "19:00",
        ligadoEm: c.ligadoEm || 0
    };
}
export async function lerJ(kv, k, p) { try { var v = await kv.get(k); return v ? JSON.parse(v) : p; } catch (e) { return p; } }
export async function lerEstado(kv) { var e = await lerJ(kv, CH_REST, {}); return e && typeof e === "object" && !Array.isArray(e) ? e : {}; }
export async function gravarEstado(kv, e) { await kv.put(CH_REST, JSON.stringify(e)); }

/* Hora e dia em Brasília */
export function agoraBRT() { var d = new Date(Date.now() - 3 * 3600 * 1000); return { dia: d.toISOString().slice(0, 10), hora: d.toISOString().slice(11, 16), sem: d.getUTCDay() }; }
function difDias(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000); }
export function com55(w) { var d = String(w || "").replace(/\D/g, ""); return !d ? "" : d.length <= 11 ? "55" + d : d; }
/* Celular com e sem o 9 (o WhatsApp às vezes entrega sem ele) */
export function mesmoNumero(a, b) {
    a = com55(a); b = com55(b); if (!a || !b) return false;
    var s = function (x) { return x.length === 13 ? x.slice(0, 4) + x.slice(5) : x; };
    return a === b || s(a) === s(b);
}

/* Uma entrada da conversa (guarda as últimas 60 por tarefa) */
export function anotar(est, id, de, txt, extra) {
    var e = est[id] = est[id] || { log: [] };
    e.log = (e.log || []).concat([Object.assign({ em: Date.now(), de: de, txt: String(txt || "").slice(0, 2000) }, extra || {})]).slice(-60);
    return e;
}

/* Hoje é dia de mandar? (frequência a partir do começo, do último envio ou dos dias marcados) */
export function diaDeMandar(seg, e, hoje) {
    if (seg.de && hoje.dia < seg.de) return false;
    if (seg.ate && hoje.dia > seg.ate) return false;
    if (hoje.hora < (seg.hora || "10:00")) return false;
    var ult = e && e.ultimo || "";
    if (ult === hoje.dia) return false;
    if (seg.freq === "dias") return (seg.dias || []).indexOf(hoje.sem) >= 0;
    if (!ult) return true;
    return difDias(ult, hoje.dia) >= (+seg.freq || 1);
}

/* A parte de cada robô na tarefa (tarefa ainda sem "ags", gravada antes de 27/dez: vem dos campos antigos) */
export function agsDe(t) {
    if (!t) return {};
    if (t.ags && typeof t.ags === "object") return t.ags;
    var r = {}, dono = t.seg && ROBOS.indexOf(t.seg.robo) >= 0 ? t.seg.robo : ROBOS.indexOf(t.resp) >= 0 ? t.resp : "";
    if (dono && t.agFaz) r[dono] = { faz: t.agFaz, instr: t.agInstr, seg: t.seg };
    return r;
}
export function idItem(tid, robo) { return tid + "~" + robo; }
export function partesId(id) { var m = /^(.+)~(sexta|jarvis)$/.exec(String(id || "")); return m ? { tid: m[1], robo: m[2] } : null; }
/* As cobranças de retorno de uma tarefa: [{ t, robo, ag, id }] */
export function retornosDe(t) {
    var a = agsDe(t), r = [];
    ROBOS.forEach(function (rb) { var g = a[rb]; if (g && g.faz === "retorno" && g.seg && g.seg.whats) r.push({ t: t, robo: rb, ag: g, id: idItem(t.id, rb) }); });
    return r;
}

/* O texto que o n8n entrega ao agente de IA junto com a conversa */
function semAc(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
export function contexto(t, ag, roboId) {
    var seg = ag.seg || {}, robo = NOME_ROBO[roboId] || "assistente";
    /* 🔒 02/jan/2027 (Farley: o Bob mandou para o Sérgio os valores de várias pessoas da SKY, que estavam nos passos da tarefa):
       quando os passos são uma lista de pessoas com valores, só vão para o robô as linhas da pessoa da cobrança. Nos outros
       casos vão todos os passos, com a regra de não falar de outras pessoas. */
    var pend0 = (t.sub || []).filter(function (s) { return s && !s.f && s.t; }).map(function (s) { return String(s.t); });
    var prim = semAc(String(seg.nome || "").split(/\s+/)[0] || "");
    var daPessoa = prim.length >= 3 ? pend0.filter(function (x) { return semAc(x).indexOf(prim) >= 0; }) : [];
    var comNomeEValor = pend0.filter(function (x) { return /\d/.test(x) && /^[A-ZÀ-Ú][a-zà-ú]{2,}/.test(x.trim()); });
    var lista = comNomeEValor.length >= 2 ? daPessoa : pend0;   /* lista de várias pessoas com valor: só as linhas dela */
    var pend = lista.map(function (x) { return "- " + x; }).join("\n");
    return "Você é o " + robo + ", assistente virtual do Farley, e fala pelo WhatsApp com " + (seg.nome || "um contato do Farley") + ".\n" +
        "Na primeira mensagem, diga que é o assistente virtual do Farley. Escreva curto, educado e natural, em português do Brasil.\n" +
        "Varie o texto a cada mensagem: nunca repita uma mensagem que já está na conversa.\n" +
        "Objetivo: conseguir o retorno sobre \"" + String(t.t || "").slice(0, 200) + "\"." + (pend ? "\nO que falta:\n" + pend : "") + "\n" +
        (ag.instr ? "Instruções do Farley:\n" + String(ag.instr).slice(0, 1000) + "\n" : "") +
        "Não prometa nada em nome do Farley (dia, valor, pagamento). Não mande link, número de conta ou chave.\n" +
        "Fale só do que é de " + (seg.nome || "quem você está cobrando") + ": nunca cite nome, valor ou dívida de outras pessoas.\n" +
        "Assunto de dinheiro: tom sério e respeitoso, sem piadas nem brincadeiras.\n" +
        "Se a pessoa disser quando vai fazer ou responder o que foi pedido, agradeça e use a ação \"resolvido\" com um resumo.\n" +
        "Se não entender a resposta, se pedirem para falar com o Farley ou se o assunto mudar, diga que vai passar para o Farley e use a ação \"passar\".";
}

/* 📅 H4 só de segunda a sexta, 9h às 18h, fora de feriado (Farley, 27/dez/2026: "Os dias para envio de segunda a sexta, de 9 às 18").
   h4 = { dias, de, ate, fer: {dia: 1} } (montado por regraH4). O Bob segue o horário dele. */
export function regraH4(cfgJ, ferLocais, ano) {
    var fer = {};
    [ano, ano + 1].forEach(function (a) { nacionaisCalc(a).concat(locaisDoAno(a, ferLocais || FERIADOS_LOCAIS_PADRAO)).forEach(function (f) { if (f && f.d && f.tipo !== "facultativo") fer[f.d] = 1; }); });
    cfgJ = cfgJ || {};
    return { dias: Array.isArray(cfgJ.dias) && cfgJ.dias.length ? cfgJ.dias : [1, 2, 3, 4, 5], de: cfgJ.de || "09:00", ate: cfgJ.ate || "18:00", fer: fer };
}
function diaOkRobo(robo, dia, h4) {
    if (robo !== "jarvis" || !h4) return true;
    var w = new Date(dia + "T12:00:00Z").getUTCDay();
    return h4.dias.indexOf(w) >= 0 && !h4.fer[dia];
}
function somaD(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
/* 📅 Próximo dia em que o robô manda nesta cobrança ("" = não manda mais: parou, a pessoa respondeu ou passou do "até").
   Serve para a agenda: a parte do robô sai do dia assim que a mensagem sai e pula para o próximo envio (28/dez/2026). */
export function proxEnvio(x, e, h4, hoje) {
    var seg = (x.ag && x.ag.seg) || {}; e = e || {};
    hoje = hoje || agoraBRT();
    if (e.parado || (seg.pararResp !== false && e.respondeu)) return "";
    var d = e.ultimo === hoje.dia ? somaD(hoje.dia, 1) : hoje.dia;
    if (seg.de && d < seg.de) d = seg.de;
    for (var i = 0; i < 120; i++, d = somaD(d, 1)) {
        if (seg.ate && d > seg.ate) return "";
        if (!diaOkRobo(x.robo, d, h4)) continue;
        var w = new Date(d + "T12:00:00Z").getUTCDay();
        if (seg.freq === "dias") { if ((seg.dias || []).indexOf(w) >= 0) return d; continue; }
        if (!e.ultimo || difDias(e.ultimo, d) >= (+seg.freq || 1)) return d;
    }
    return "";
}

/* As cobranças que estão esperando mensagem agora (cfgs = a configuração gravada, com os dois robôs) */
export function devidas(tarefas, est, cfgs, agente, h4) {
    var hoje = agoraBRT(), r = [];
    (tarefas || []).forEach(function (t) {
        if (!t || t.feito) return;
        retornosDe(t).forEach(function (x) {
            if (agente && x.robo !== agente) return;
            var cfg = configRetorno(cfgs, x.robo);
            if (cfg.modo === "desligado" || (cfg.modo === "teste" && !cfg.numeroTeste)) return;
            if (hoje.hora < cfg.de || hoje.hora >= cfg.ate) return;
            if (x.robo === "jarvis" && h4 && (!diaOkRobo("jarvis", hoje.dia, h4) || hoje.hora < h4.de || hoje.hora >= h4.ate)) return;
            var e = est[x.id] || {};
            if (e.parado || (x.ag.seg.pararResp && e.respondeu)) return;
            if (e.reservado && Date.now() - e.reservado < 30 * 60000) return;     // o n8n pegou e ainda não confirmou: espera 30 min
            if (!diaDeMandar(x.ag.seg, e, hoje)) return;
            r.push(x);
        });
    });
    return r;
}

/* ✅ PRÉVIA DA 1ª MENSAGEM (Farley, 27/dez/2026): "depois que eu escrevo as instruções e escolho a pessoa, aparece a primeira
   mensagem que o robô vai mandar, com Aprovar e Gerar outra. O robô só envia depois que eu aprovo, e manda o texto aprovado.
   Se eu mudar algo depois, pede aprovação de novo."
   - A prévia vem do n8n (URL_PREVIA, chamada só pelo servidor, com a mesma chave x-zap-chave).
   - O aprovado fica na tarefa: ags.<robô>.aprov = { texto, sig, tk, em }. sig = marca do robô + pessoa + instruções
     (mudou qualquer um, a aprovação cai); tk = HMAC da chave do robô sobre sig + texto (só o servidor gera: não dá para forjar).
   - /api/zap/retorno só libera a cobrança com aprovação válida e manda "texto_aprovado" na 1ª mensagem
     (e na 1ª depois de "↺ Recomeçar a cobrar", que derruba a aprovação e pede uma nova). */
export var URL_PREVIA = "https://n8n.77-216-234-158.sslip.io/webhook/bob-h4-previa";
export function assinAprov(robo, ag) {
    var seg = (ag && ag.seg) || {};
    var s = [robo, String(seg.nome || "").trim().replace(/\s+/g, " ").toLowerCase(), com55(seg.whats), String((ag && ag.instr) || "").replace(/\r/g, "").trim()].join("|");
    var h1 = 0x811c9dc5, h2 = 5381;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = (Math.imul(h2, 33) ^ c) >>> 0; }
    return ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + h2.toString(16)).slice(-8);
}
export async function tokenAprov(chave, sig, texto) {
    var enc = new TextEncoder();
    var k = await crypto.subtle.importKey("raw", enc.encode(String(chave || "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    var b = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(sig + "\n" + texto)));
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
}
/* A aprovação gravada na tarefa ainda vale? (mesma pessoa, mesmas instruções e assinada pelo servidor) */
export async function aprovValida(robo, ag, chave) {
    var a = ag && ag.aprov;
    if (!chave || !a || typeof a.texto !== "string" || !a.texto.trim() || a.sig !== assinAprov(robo, ag)) return false;
    return a.tk === await tokenAprov(chave, a.sig, a.texto);
}
/* A 1ª mensagem (ou a 1ª depois de recomeçar) ainda não foi mandada? */
export function primeiraVez(e) { return !e || !e.n || !!e.nova; }

/* 🔎 Por que (não) saiu? (Farley, 28/dez/2026: "por que não mandou a mensagem para o Sérgio?")
   Uma linha para o bloco do robô na tarefa, com a mesma regra do "proximo". aprovOk = aprovValida(...) (calculado antes). */
function hm(ms) { return new Date(ms - 3 * 3600 * 1000).toISOString().slice(11, 16); }
function dm(d) { return d.slice(8, 10) + "/" + d.slice(5, 7); }
export function situacao(x, e, cfg, h4, aprovOk, feito) {
    var nome = NOME_ROBO[x.robo] || "robô", seg = x.ag.seg || {}, hoje = agoraBRT(), agora = Date.now();
    e = e || {};
    if (feito) return "Tarefa concluída: não manda mais.";
    if (cfg.modo === "desligado") return "⏸️ Parado: o " + nome + " está desligado na cobrança de retorno. Toque no aviso amarelo acima para ligar.";
    if (cfg.modo === "teste" && !cfg.numeroTeste) return "⏸️ Parado: o " + nome + " está em teste sem número de teste.";
    var teste = cfg.modo === "teste" ? " 🧪 Em teste: vai para o seu número de teste, não para " + (seg.nome || "a pessoa") + "." : "";
    if (!aprovOk) return (x.ag.aprov ? "⏳ Parado: a aprovação da 1ª mensagem não vale mais (mudou a pessoa ou as instruções). Gere e aprove de novo." : "⏳ Parado: falta aprovar a 1ª mensagem (abaixo).") + teste;
    if (e.parado) return (e.comoParou === "passar" ? "🙋 Parou: passou para você." : e.comoParou === "resolvido" ? "✅ Parou: retorno conseguido." : e.comoParou === "semresposta" ? "Parou: a pessoa não respondeu até a data." : "Parou de cobrar.") + " Use ↺ Recomeçar para voltar.";
    if (seg.pararResp !== false && e.respondeu) return "💬 A pessoa respondeu: parou de cobrar.";
    var log = e.log || [], ult = log[log.length - 1];
    if (e.reservado) {
        if (agora - e.reservado < 30 * 60000) return "📤 O " + nome + " pegou a mensagem às " + hm(e.reservado) + " e ainda não confirmou o envio." + teste;
        return "⚠️ O " + nome + " pegou a mensagem às " + hm(e.reservado) + " e não confirmou o envio: deve ter falhado no robô (n8n). Ele tenta de novo sozinho." + teste;
    }
    var erro = ult && ult.de === "erro" ? " ⚠️ Última tentativa falhou (" + hm(ult.em) + "): " + String(ult.txt || "").slice(0, 120) : "";
    if (e.ultimo === hoje.dia) { var px = proxEnvio(x, e, h4, hoje); return "✅ Hoje já mandou" + (e.ultimoEm ? " às " + hm(e.ultimoEm) : "") + "." + (px ? " Próximo envio: " + dm(px) + " a partir das " + (seg.hora || "10:00") + "." : "") + teste; }
    if (seg.ate && hoje.dia > seg.ate) return "Passou da data \"Até\" (" + dm(seg.ate) + "): não manda mais.";
    if (!diaDeMandar(seg, e, hoje)) { var p2 = proxEnvio(x, e, h4, hoje); return p2 ? "🗓️ Próximo envio: " + (p2 === hoje.dia ? "hoje" : dm(p2)) + " a partir das " + (seg.hora || "10:00") + "." + teste + erro : "Não tem mais envio marcado." + erro; }
    if (hoje.hora < cfg.de || hoje.hora >= cfg.ate) return "🕘 Fora do horário do " + nome + " (" + cfg.de + " às " + cfg.ate + "): sai " + (hoje.hora < cfg.de ? "hoje às " + cfg.de : "no próximo dia") + "." + teste + erro;
    if (x.robo === "jarvis" && h4 && (!diaOkRobo("jarvis", hoje.dia, h4) || hoje.hora < h4.de || hoje.hora >= h4.ate)) return "🕘 O H4 só manda de segunda a sexta, " + h4.de + " às " + h4.ate + ", fora de feriado." + teste;
    return "📤 Pronto para sair: o " + nome + " pega na próxima olhada do robô (n8n)." + (e.n ? "" : " É a 1ª mensagem: vai o texto aprovado.") + " Se passar de uns 20 minutos e não sair, o problema está no robô." + teste + erro;
}
