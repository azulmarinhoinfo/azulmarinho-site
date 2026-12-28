/* =========================================================
   🎉 FILA "EVENTOS" DO BOB NA CENTRAL (Farley, 28/dez/2026)
   "queria que entrasse no Bob só as pessoas que responderem os disparos que eu mandar... convite do evento, depois a
    cobrança da confirmação, depois uma mensagem lembrando a festa, depois uma de agradecimento... As pessoas que
    responderem essas mensagens vão entrar. As outras pessoas que não tem nada a ver com essas mensagens não entram...
    entra numa fila chamada eventos."

   Mensagem que chega no número do Bob (instância azulmarinho-eventos) só entra na 💬 Central se aquele número
   (com ou sem o 9 e o 55) recebeu um disparo do Bob (convite, pedido de confirmação, lembrete, mensagem do dia da festa,
   agradecimento ou mensagem de tarefa: marcas do KV "zap:estado") de um evento que ainda não passou ou passou há
   no máximo 7 dias. Entra na fila 🎉 Eventos, aguardando uma pessoa, com o evento no resumo da conversa.
   As demais mensagens do Bob são ignoradas (nem são guardadas). Quem decide é o /api/zap/entrada.
   No 🧪 Teste, a resposta do número de teste também entra (para o Farley testar).
   ========================================================= */

import { lerJSON, configPadrao, CHAVE_CONFIG, CHAVE_ESTADO, NOME_MODO, numero as numZap } from "./zap.js";
import { variantes } from "./zap-central.js";

export var BOB_INST = "azulmarinho-eventos";
export var BOB_NUM = "5531999646857";
export var FILA_EVENTOS = "eventos";
export var DIAS_DEPOIS = 7;

/* A instância é a do Bob? (pelo nome, ou pelo número/apelido gravado em ⚙ Gestão › Conexão) */
export function ehInstBob(cfg, inst) {
    inst = String(inst || "");
    if (!inst) return false;
    if (inst === BOB_INST) return true;
    var x = ((cfg && cfg.evo && cfg.evo.nums) || {})[inst] || {};
    var n = String(x.num || "").replace(/\D/g, "");
    if (n && variantes(n.length <= 11 ? "55" + n : n).some(function (v) { return variantes(BOB_NUM).indexOf(v) >= 0; })) return true;
    return /^bob$/i.test(String(x.apelido || "").trim());
}

function diaMenos(dias) { return new Date(Date.now() - 3 * 3600000 - dias * 86400000).toISOString().slice(0, 10); }

/* Mapa { número (todas as variantes): { ev, titulo, modo, em } } de quem recebeu disparo do Bob de evento ainda valendo */
export async function numerosDoBob(kv) {
    var eventos = await lerJSON(kv, "eventos", []) || [];
    var convidados = await lerJSON(kv, "convidados", {}) || {};
    var est = await lerJSON(kv, CHAVE_ESTADO, null) || {};
    var cfg = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    var marcas = est.marcas && typeof est.marcas === "object" ? est.marcas : {};
    var limite = diaMenos(DIAS_DEPOIS), mapa = {};
    var por = function (num, info) {
        if (!num) return;
        variantes(num).forEach(function (v) { var a = mapa[v]; if (!a || (info.em || "") > (a.em || "")) mapa[v] = info; });
    };
    (Array.isArray(eventos) ? eventos : []).forEach(function (e) {
        if (!e || !e.id || !/^\d{4}-\d{2}-\d{2}$/.test(e.data || "") || e.data < limite) return;
        var me = marcas[e.id] || {}, lista = Array.isArray(convidados[e.id]) ? convidados[e.id] : [];
        lista.forEach(function (p) {
            if (!p || !p.c || !me[p.c]) return;
            var ult = "", em = "";
            Object.keys(me[p.c]).forEach(function (k) { var q = String(me[p.c][k] || ""); if (q > em) { em = q; ult = k.split(":")[0]; } });
            if (!em) return;
            por(numZap(p.whats), { ev: e.id, titulo: String(e.titulo || e.id).slice(0, 80), modo: ult, em: em, nome: String(p.nome || "").slice(0, 80) });
        });
        /* 🧪 Teste: o número de teste recebeu um exemplo deste evento → a resposta dele entra */
        if (cfg.modo === "teste" && cfg.numeroTeste) {
            var t = est.teste && typeof est.teste === "object" ? est.teste : {}, emT = "";
            Object.keys(t).forEach(function (k) { if (k.split("|")[0] === e.id && String(t[k]) > emT) emT = String(t[k]); });
            if (emT) por(cfg.numeroTeste, { ev: e.id, titulo: String(e.titulo || e.id).slice(0, 80), modo: "teste", em: emT, nome: "" });
        }
    });
    return mapa;
}

export function resumoEvento(info) {
    var m = info.modo === "teste" ? "🧪 Teste do Bob" : (NOME_MODO[info.modo] || "Mensagem do Bob");
    return "🎉 " + info.titulo + " · última mensagem do Bob: " + m;
}
