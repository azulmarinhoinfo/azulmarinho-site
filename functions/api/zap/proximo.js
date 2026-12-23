/* =========================================================
   POST /api/zap/proximo — o n8n pergunta o que mandar agora (lib/zap.js explica tudo).
   Cabeçalho x-zap-chave: a chave gravada na página /admin/whatsapp/.
   Resposta: { modo, itens: [ { id, numero, texto, nome, tipo } ], motivo }
   Não grava nada: quem marca é o /api/zap/feito, depois de cada envio.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { CHAVE_CONFIG, CHAVE_FILA, CHAVE_ESTADO, NOME_MODO, MAX_FALHAS, lerJSON, configPadrao, estadoPadrao,
    numero, agoraBR, chaveConfere, idItem, chaveMarca, chaveTeste } from "../../../lib/zap.js";

async function respostasDo(kv, ev) {
    var r = {}, cursor;
    do {
        var l = await kv.list({ prefix: "resposta:" + ev + ":", cursor: cursor });
        l.keys.forEach(function (k) { var c = k.name.split(":")[2]; if (c && k.metadata) r[c] = k.metadata; });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor);
    return r;
}

/* A pessoa ainda precisa desta mensagem? (confere com o que está salvo agora, não com a fila) */
function precisa(it, p, resp, marcas, doisDiasAtras) {
    var m = marcas || {};
    var vai = (p.confirmado || (resp && resp.r === "sim")) && !p.naoVai && !(resp && resp.r === "nao");
    var respondeu = p.confirmado || p.naoVai || !!resp;
    if (it.modo === "convite") return !p.enviado && !respondeu && !m.convite;
    /* Quem acabou de receber o convite sozinho (convidado tarde) não recebe o pedido logo em seguida: espera 2 dias */
    if (it.modo === "cobrar") return (p.enviado || m.convite) && !(m.convite && m.convite > doisDiasAtras) && !respondeu && !p.cobrado && !m.cobrar;
    if (it.modo === "lembrete") return vai && !(p.lembrado && p.lembrado >= it.dia) && !m[chaveMarca("lembrete", it.dia)];
    if (it.modo === "agradecer") return vai && !p.agradecido && !m.agradecer;
    return false;
}

export async function onRequestPost(context) {
    var kv = context.env.DADOS;
    if (!kv) return json({ erro: "sem KV" }, 503);
    var cfg = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    if (!chaveConfere(context.request.headers.get("x-zap-chave"), cfg.chave)) return json({ erro: "Chave errada." }, 401);

    var vazio = function (motivo) { return json({ modo: cfg.modo, itens: [], motivo: motivo }); };
    if (cfg.modo === "desligado") return vazio("desligado");
    var teste = cfg.modo === "teste";
    if (teste && !cfg.numeroTeste) return vazio("sem número de teste");

    var agora = agoraBR(), hora = agora.slice(11);
    var est = estadoPadrao(await lerJSON(kv, CHAVE_ESTADO, null));
    var saida = [];
    var paraTeste = function (it, nome, num) {
        return "🧪 *TESTE* · " + (NOME_MODO[it.modo] || "Mensagem") + " que iria para *" + nome + "*" + (num ? " (" + num + ")" : "") + "\n\n" + it.texto;
    };

    /* Exemplos pedidos na página: vão na hora, só para o número de teste, em qualquer modo menos desligado */
    est.extra.slice(0, cfg.porVez).forEach(function (x) {
        saida.push({ id: "extra|" + x.id, numero: cfg.numeroTeste, texto: paraTeste(x, x.nome, x.num), nome: x.nome, tipo: x.modo });
    });

    if (hora < cfg.de || hora >= cfg.ate) return json({ modo: cfg.modo, itens: saida, motivo: saida.length ? "" : "fora do horário" });

    var fila = await lerJSON(kv, CHAVE_FILA, {}) || {};
    var eventos = await lerJSON(kv, "eventos", []) || [];
    var convidados = await lerJSON(kv, "convidados", {}) || {};
    var vivos = {};
    eventos.forEach(function (e) { if (e && e.id && !e.rascunho) vivos[e.id] = e; });

    var candidatos = [];
    Object.keys(fila).forEach(function (ev) {
        if (!vivos[ev] || !fila[ev] || !Array.isArray(fila[ev].itens)) return;
        fila[ev].itens.forEach(function (it) {
            if (!it || !cfg.tipos[it.modo]) return;
            if (!(it.quando <= agora && agora < it.ate)) return;
            var id = idItem(ev, it);
            if ((est.falhas[id] || 0) >= MAX_FALHAS) return;
            /* No teste vai um exemplo de cada tipo por evento (e por dia, no lembrete), não a lista inteira */
            if (teste && est.teste[chaveTeste(ev, it)]) return;
            candidatos.push({ ev: ev, it: it, id: id });
        });
    });
    candidatos.sort(function (a, b) { return a.it.quando < b.it.quando ? -1 : a.it.quando > b.it.quando ? 1 : 0; });

    var respCache = {}, vistos = {};
    var doisDias = new Date(Date.now() - 3 * 3600 * 1000 - 2 * 86400 * 1000).toISOString().slice(0, 16);
    for (var i = 0; i < candidatos.length && saida.length < cfg.porVez; i++) {
        var x = candidatos[i];
        var p = (convidados[x.ev] || []).filter(function (q) { return q && q.c === x.it.c; })[0];
        if (!p) continue;
        if (teste && vistos[chaveTeste(x.ev, x.it)]) continue;
        var num = numero(p.whats);
        if (!num) continue;
        if (!respCache[x.ev]) respCache[x.ev] = await respostasDo(kv, x.ev);
        var marcas = (est.marcas[x.ev] || {})[x.it.c];
        if (!precisa(x.it, p, respCache[x.ev][x.it.c], marcas, doisDias)) continue;
        var nome = String(p.nome || x.it.nome || "").trim();
        if (teste) vistos[chaveTeste(x.ev, x.it)] = 1;
        saida.push({ id: (teste ? "teste|" : "") + x.id, numero: teste ? cfg.numeroTeste : num, texto: teste ? paraTeste(x.it, nome, num) : x.it.texto, nome: nome, tipo: x.it.modo });
    }
    return json({ modo: cfg.modo, itens: saida, motivo: saida.length ? "" : "nada para agora" });
}
