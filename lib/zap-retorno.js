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
export function contexto(t, ag, roboId) {
    var seg = ag.seg || {}, robo = NOME_ROBO[roboId] || "assistente";
    var pend = (t.sub || []).filter(function (s) { return s && !s.f && s.t; }).map(function (s) { return "- " + s.t; }).join("\n");
    return "Você é o " + robo + ", assistente virtual do Farley, e fala pelo WhatsApp com " + (seg.nome || "um contato do Farley") + ".\n" +
        "Na primeira mensagem, diga que é o assistente virtual do Farley. Escreva curto, educado e natural, em português do Brasil.\n" +
        "Varie o texto a cada mensagem: nunca repita uma mensagem que já está na conversa.\n" +
        "Objetivo: conseguir o retorno sobre \"" + String(t.t || "").slice(0, 200) + "\"." + (pend ? "\nO que falta:\n" + pend : "") + "\n" +
        (ag.instr ? "Instruções do Farley:\n" + String(ag.instr).slice(0, 1000) + "\n" : "") +
        "Não prometa nada em nome do Farley (dia, valor, pagamento). Não mande link, número de conta ou chave.\n" +
        "Se a pessoa disser quando vai fazer ou responder o que foi pedido, agradeça e use a ação \"resolvido\" com um resumo.\n" +
        "Se não entender a resposta, se pedirem para falar com o Farley ou se o assunto mudar, diga que vai passar para o Farley e use a ação \"passar\".";
}

/* As cobranças que estão esperando mensagem agora (cfgs = a configuração gravada, com os dois robôs) */
export function devidas(tarefas, est, cfgs, agente) {
    var hoje = agoraBRT(), r = [];
    (tarefas || []).forEach(function (t) {
        if (!t || t.feito) return;
        retornosDe(t).forEach(function (x) {
            if (agente && x.robo !== agente) return;
            var cfg = configRetorno(cfgs, x.robo);
            if (cfg.modo === "desligado" || (cfg.modo === "teste" && !cfg.numeroTeste)) return;
            if (hoje.hora < cfg.de || hoje.hora >= cfg.ate) return;
            var e = est[x.id] || {};
            if (e.parado || (x.ag.seg.pararResp && e.respondeu)) return;
            if (e.reservado && Date.now() - e.reservado < 30 * 60000) return;     // o n8n pegou e ainda não confirmou: espera 30 min
            if (!diaDeMandar(x.ag.seg, e, hoje)) return;
            r.push(x);
        });
    });
    return r;
}
