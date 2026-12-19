/* =========================================================
   /api/financeiro — página /financeiro/ (só o administrador)
     GET ?mes=AAAA-MM      tudo do mês: o fluxo do site todo (lib/financeiro.js) + cadastro (fin:config) + painel
     POST { acao: "salvar", tipo: "conta"|"empresa"|"cat"|"meta", item }   cria ou muda um item do cadastro
     POST { acao: "apagar", tipo, id }                                      apaga um item do cadastro
     POST { acao: "guardar", id, v, dia, obs }   cofrinho/meta: guarda (v > 0) ou tira (v < 0) dinheiro
     POST { acao: "desguardar", id, h }           apaga um registro do cofrinho/meta
     POST { acao: "editarLanc", lanc }            muda um lançamento à mão do caixa geral (valor, dia, conta, categoria...)
     POST { acao: "transferir", item: { de, para, v, dia, obs } }   ⇄ dinheiro que muda de conta (para um cartão = pagar a fatura)
     POST { acao: "apagarTransf", id }
     POST { acao: "lancarParcelas", lanc, n }     compra em n vezes: um lançamento por mês, "(1/n)", "(2/n)"...
   Lançar, marcar pago e apagar lançamentos continuam em /api/agenda (lancar, pagoLanc, apagarLanc),
   que também cuida das tarefas ligadas a eles. Responde sempre o mês inteiro de novo.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, hojeBrasilia } from "../../lib/agenda.js";
import { lerCaixa, gravarCaixa, valor, AREAS, novoLanc } from "../../lib/caixa.js";
import { juntarTudo, resumir } from "../../lib/financeiro.js";
import { puxarSeVelho } from "../../lib/bancos.js";
import { lerFin, gravarFin, limparConta, limparEmpresa, limparCat, limparMeta, limparTransf, painel, valorF } from "../../lib/fin-config.js";

var MES_OK = /^\d{4}-\d{2}$/, DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var LISTA = { conta: "contas", empresa: "empresas", cat: "cats", meta: "metas" };

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O Financeiro é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var hoje = hojeBrasilia(), cfg = await lerFin(env);

    async function tudo(mes) {
        if (!MES_OK.test(mes || "")) mes = hoje.slice(0, 7);
        var dados = await lerDados(env), j = await juntarTudo(env, dados, mes.slice(0, 4));
        var r = resumir(j, mes, hoje);
        return json(Object.assign(r, { cfg: cfg, painel: painel(cfg, j.todos, mes, hoje), hoje: hoje, areasTodas: AREAS }));
    }
    if (request.method === "GET") {
        /* 🏦 Bancos (lib/bancos.js): puxa os movimentos de novo por trás se o último puxão tem mais de 6 horas */
        if (context.waitUntil) context.waitUntil(puxarSeVelho(env));
        return tudo(url.searchParams.get("mes"));
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var mes = c.mes;

    if (c.acao === "salvar" && LISTA[c.tipo]) {
        var l = cfg[LISTA[c.tipo]], f = { conta: limparConta, empresa: limparEmpresa, cat: limparCat, meta: limparMeta }[c.tipo];
        var it = f(c.item, cfg), i = l.map(function (x) { return x.id; }).indexOf(it.id);
        if (i < 0 && l.length >= 60) return json({ erro: "Chegou no máximo de itens." }, 400);
        if (i >= 0) l[i] = it; else l.push(it);
        await gravarFin(env, cfg);
        return tudo(mes);
    }
    if (c.acao === "apagar" && LISTA[c.tipo]) {
        var la = cfg[LISTA[c.tipo]], antes = la.length;
        cfg[LISTA[c.tipo]] = la.filter(function (x) { return x.id !== c.id; });
        if (cfg[LISTA[c.tipo]].length === antes) return json({ erro: "Esse item não existe mais." }, 404);
        if (c.tipo === "conta") {
            cfg.empresas.forEach(function (e) { e.contas = (e.contas || []).filter(function (x) { return x !== c.id; }); e.cartoes = (e.cartoes || []).filter(function (x) { return x !== c.id; }); });
            cfg.metas.forEach(function (m) { if (m.conta === c.id) m.conta = ""; });
        }
        await gravarFin(env, cfg);
        return tudo(mes);
    }
    if (c.acao === "guardar" || c.acao === "desguardar") {
        var mt = cfg.metas.filter(function (x) { return x.id === c.id; })[0];
        if (!mt) return json({ erro: "Esse cofrinho não existe mais." }, 404);
        mt.hist = mt.hist || [];
        if (c.acao === "desguardar") mt.hist = mt.hist.filter(function (h) { return h.id !== c.h; });
        else {
            var v = valorF(c.v, true);
            if (!v) return json({ erro: "Escreva o valor." }, 400);
            mt.hist.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: DIA_OK.test(c.dia || "") ? c.dia : hoje, v: v,
                obs: String(c.obs || "").replace(/\s+/g, " ").trim().slice(0, 80) });
            mt.hist = mt.hist.slice(-600);
        }
        await gravarFin(env, cfg);
        return tudo(mes);
    }
    if (c.acao === "transferir") {
        var t = limparTransf(c.item, cfg);
        if (t.erro) return json({ erro: t.erro }, 400);
        cfg.transf.push(t); cfg.transf = cfg.transf.slice(-3000);
        await gravarFin(env, cfg);
        return tudo(mes);
    }
    if (c.acao === "apagarTransf") {
        var nt = cfg.transf.length;
        cfg.transf = cfg.transf.filter(function (x) { return x.id !== c.id; });
        if (cfg.transf.length === nt) return json({ erro: "Essa transferência não existe mais." }, 404);
        await gravarFin(env, cfg);
        return tudo(mes);
    }
    if (c.acao === "lancarParcelas") {
        var n = Math.min(48, Math.max(2, parseInt(c.n, 10) || 2)), base = c.lanc || {}, tot = valor(base.v);
        if (!tot) return json({ erro: "Escreva o valor." }, 400);
        if (!String(base.desc || base.cli || "").trim()) return json({ erro: "Escreva o que foi." }, 400);
        var d0 = DIA_OK.test(base.dia || "") ? base.dia : hoje, parte = Math.floor(tot / n * 100) / 100, cxp = await lerCaixa(env);
        for (var i = 0; i < n; i++) {
            var dt = new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 1 + i, 1)), fim = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
            var di = dt.toISOString().slice(0, 8) + String(Math.min(+d0.slice(8, 10), fim)).padStart(2, "0");
            var vi = i === 0 ? Math.round((tot - parte * (n - 1)) * 100) / 100 : parte;
            cxp.lanc.push(novoLanc(Object.assign({}, base, { v: vi, dia: di, desc: String(base.desc || "").slice(0, 110) + " (" + (i + 1) + "/" + n + ")" }), acesso.nome || "Farley"));
        }
        await gravarCaixa(env, cxp);
        return tudo(mes);
    }
    if (c.acao === "editarLanc") {
        var x = c.lanc || {}, cx = await lerCaixa(env), lc = cx.lanc.filter(function (l) { return l.id === x.id; })[0];
        if (!lc) return json({ erro: "Esse lançamento não existe mais." }, 404);
        if (lc.origem && x.v !== undefined && valor(x.v) !== lc.v) return json({ erro: "Esse valor veio de uma tarefa: mude por ela." }, 400);
        if (x.v !== undefined && valor(x.v)) lc.v = valor(x.v);
        if (DIA_OK.test(x.dia || "")) lc.dia = x.dia;
        ["desc", "cli", "forma"].forEach(function (k) { if (x[k] !== undefined) lc[k] = String(x[k]).replace(/\s+/g, " ").trim().slice(k === "desc" ? 120 : 60); });
        if (x.area !== undefined && AREAS.indexOf(x.area) >= 0) lc.area = x.area;
        ["conta", "cat", "subcat", "empresa"].forEach(function (k) {
            if (x[k] === undefined) return;
            var s = String(x[k] || "").toLowerCase();
            if (/^[a-z0-9-]{1,40}$/.test(s)) lc[k] = s; else delete lc[k];
        });
        await gravarCaixa(env, cx);
        return tudo(mes);
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
