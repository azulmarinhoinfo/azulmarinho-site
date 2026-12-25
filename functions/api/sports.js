/* =========================================================
   /api/sports — 👕 Gestão da loja Sports no site (página /loja/, só o administrador). Ver lib/sports.js.
     GET                     → { encomendas (sem o histórico), estoque, etapas, precos (só leitura), sync }
                               e sincroniza clientes e tarefas (no máximo 1 vez a cada 2 min)
     POST { acao: "enc", id, status?, rastreio?, nota? } → muda a encomenda (histórico igual ao da loja)
     POST { acao: "estoque", id, qtd, motivo? }           → soma (+) ou tira (−) peças do estoque
     POST { acao: "sync" }                                → sincroniza clientes e tarefas agora
   Preços da loja NÃO mudam aqui (são lidos de sports.azulmarinhoinfo.com.br/api/precos-loja).
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { encomendasSports } from "../../lib/caixa.js";
import { precosSports } from "../../lib/pedidos.js";
import { ETAPAS, lerEstoque, mudarEncomenda, mexerEstoque, sincronizarTudo, proximaEtapa, LINK_PAINEL } from "../../lib/sports.js";

function leve(e) {
    var o = {};
    Object.keys(e).forEach(function (k) { if (k !== "historico" && k !== "clienteAntes") o[k] = e[k]; });
    o.prox = proximaEtapa(e.status);
    var h = Array.isArray(e.historico) ? e.historico : [];
    o.hist = h.slice(0, 6).map(function (x) { return { em: x.em, desc: x.desc || "" }; });
    return o;
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 A gestão da loja é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var quem = String(acesso.nome || "Farley").slice(0, 30);

    if (request.method === "GET") {
        var encs = await encomendasSports(env), sync = null;
        try { sync = await sincronizarTudo(env, false, encs); } catch (e) { sync = { erro: String(e && e.message || e).slice(0, 120) }; }
        var est = await lerEstoque(env), pr = await precosSports();
        encs.sort(function (a, b) { return String(a.em || "") < String(b.em || "") ? 1 : -1; });
        return json({ encomendas: encs.map(leve), estoque: { itens: est.itens, mov: est.mov.slice(-60).reverse() }, etapas: ETAPAS, precos: pr, sync: sync, painel: LINK_PAINEL });
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    if (c.acao === "enc") {
        var o = {};
        ["status", "rastreio", "nota"].forEach(function (k) { if (c[k] !== undefined) o[k] = c[k]; });
        if (!Object.keys(o).length) return json({ erro: "Nada para mudar." }, 400);
        var r = await mudarEncomenda(env, String(c.id || ""), o, quem);
        if (r.erro) return json({ erro: r.erro }, 400);
        try { await sincronizarTudo(env, true); } catch (e) {}
        return json({ ok: true, encomenda: leve(r.encomenda) });
    }
    if (c.acao === "estoque") {
        var s = await mexerEstoque(env, String(c.id || ""), c.qtd, c.motivo, quem);
        if (s.erro) return json({ erro: s.erro }, 400);
        return json({ ok: true, estoque: { itens: s.estoque.itens, mov: s.estoque.mov.slice(-60).reverse() } });
    }
    if (c.acao === "sync") {
        var x = await sincronizarTudo(env, true);
        return json({ ok: true, sync: x });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
