/* =========================================================
   /api/fin-pessoas — 👨‍👩‍👧‍👦 para quem é cada movimento e 📊 dashboard do Financeiro (Farley, 28/dez/2026). Só o administrador.
     GET                 pessoas, grupos, regras e sugestões (lançamentos do caixa geral ainda sem marca)
     GET ?dash=1         + todos os movimentos já feitos do site (compacto) para o dashboard
     POST { acao: "marcar", id, pes, modo: "so"|"sugerir"|"sempre" }   marca um lançamento; sugerir/sempre criam a regra
          (sempre: faz backup do caixa e marca também os parecidos que estavam sem marca)
     POST { acao: "confirmar", ids }       aceita as sugestões desses lançamentos
     POST { acao: "modoRegra", id, modo }  /  { acao: "apagarRegra", id }
   Regras e campos: lib/fin-pessoas.js.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerCaixa, gravarCaixa, hoje } from "../../lib/caixa.js";
import { lerDados } from "../../lib/agenda.js";
import { juntarTudo, movsAssinaturas } from "../../lib/financeiro.js";
import { backupAntes } from "../../lib/backup.js";
import { PESSOAS, GRUPOS, limparPes, chaveMov, lerP, gravarP, sugestoes } from "../../lib/fin-pessoas.js";

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }

async function movsDash(env) {
    var dados = await lerDados(env), hj = hoje(), j = await juntarTudo(env, dados, hj.slice(0, 4)), todos = j.todos;
    /* as assinaturas vêm por ano: junta os anos de antes que têm movimento */
    var anos = {};
    todos.forEach(function (x) { if (x.dia) anos[x.dia.slice(0, 4)] = 1; });
    var lista = Object.keys(anos).filter(function (a) { return a < hj.slice(0, 4) && a >= String(+hj.slice(0, 4) - 5); });
    for (var i = 0; i < lista.length; i++) {
        try { todos = todos.concat((await movsAssinaturas(env, lista[i])).movs.filter(function (x) { return x.pago; })); } catch (e) {}
    }
    var cx = await lerCaixa(env), pesDe = {};
    cx.lanc.forEach(function (l) { if (l.pes && l.pes.length) pesDe[l.id] = l.pes.join(","); });
    /* [dia, tipo (1 = saída), valor, conta, pessoas, categoria, empresa, área, fonte, descrição, id] */
    return todos.filter(function (x) { return x.pago && x.dia && x.dia <= hj && x.v > 0; }).map(function (x) {
        return [x.dia, x.tipo === "saida" ? 1 : 0, x.v, x.conta || "", x.fonte === "caixa" ? (pesDe[x.id] || "") : "", x.cat || "", x.empresa || "", x.area || "",
            x.fonte || "", linha(x.desc || x.quem || "", 70), x.fonte === "caixa" ? x.id : ""];
    });
}

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O Financeiro é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    async function resposta(extra) {
        var p = await lerP(env), cx = await lerCaixa(env);
        var r = { ok: true, pessoas: PESSOAS, grupos: GRUPOS, regras: p.regras, sug: sugestoes(p.regras, cx.lanc), hoje: hoje() };
        return json(Object.assign(r, extra || {}));
    }

    if (request.method === "GET") {
        var extra = {};
        if (url.searchParams.get("dash")) { try { extra.movs = await movsDash(env); } catch (e) { extra.movs = []; extra.erroDash = "Não consegui juntar os movimentos agora."; } }
        return resposta(extra);
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var por = linha(acesso.nome || "Farley", 40);

    if (c.acao === "marcar") {
        var cx = await lerCaixa(env), l = cx.lanc.filter(function (x) { return x.id === c.id; })[0];
        if (!l) return json({ erro: "Esse lançamento não existe mais (só dá para marcar o que está no caixa do Financeiro)." }, 404);
        var pes = limparPes(c.pes), modo = c.modo === "sempre" || c.modo === "sugerir" ? c.modo : "so", n = 0;
        if (pes.length) l.pes = pes; else delete l.pes;
        if (modo !== "so") {
            if (!pes.length) return json({ erro: "Escolha para quem é." }, 400);
            var k = chaveMov(l);
            if (!k) return json({ erro: "Esse movimento não tem nome de loja ou pessoa para eu reconhecer os próximos. Marquei só este." }, 400);
            var p = await lerP(env), r = p.regras.filter(function (x) { return x.chave === k; })[0];
            if (!r) { r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), chave: k }; p.regras.push(r); }
            r.pes = pes; r.modo = modo; r.ex = linha(l.cli || l.desc, 60); r.em = Date.now(); r.por = por;
            if (modo === "sempre") {
                var outros = cx.lanc.filter(function (x) { return x !== l && !(x.pes && x.pes.length) && chaveMov(x) === k; });
                if (outros.length) {
                    await backupAntes(env, "pessoasSempre", cx, "caixa:geral");
                    outros.forEach(function (x) { x.pes = pes.slice(); }); n = outros.length;
                }
            }
            await gravarP(env, p);
        }
        await gravarCaixa(env, cx);
        return resposta({ marcados: n });
    }
    if (c.acao === "confirmar") {
        var ids = Array.isArray(c.ids) ? c.ids.slice(0, 2000) : [], cx2 = await lerCaixa(env), p2 = await lerP(env), sg = sugestoes(p2.regras, cx2.lanc), n2 = 0;
        cx2.lanc.forEach(function (x) { if (ids.indexOf(x.id) >= 0 && sg[x.id]) { x.pes = sg[x.id].pes.slice(); n2++; } });
        if (n2) await gravarCaixa(env, cx2);
        return resposta({ marcados: n2 });
    }
    if (c.acao === "modoRegra" || c.acao === "apagarRegra") {
        var p3 = await lerP(env), r3 = p3.regras.filter(function (x) { return x.id === c.id; })[0];
        if (!r3) return json({ erro: "Essa regra não existe mais." }, 404);
        if (c.acao === "apagarRegra") p3.regras = p3.regras.filter(function (x) { return x !== r3; });
        else r3.modo = c.modo === "sempre" ? "sempre" : "sugerir";
        var n3 = 0;
        if (c.acao === "modoRegra" && r3.modo === "sempre") {
            /* passou para "sempre": os parecidos que estavam sem marca também ficam marcados */
            var cx3 = await lerCaixa(env), sem = cx3.lanc.filter(function (x) { return !(x.pes && x.pes.length) && chaveMov(x) === r3.chave; });
            if (sem.length) { await backupAntes(env, "pessoasSempre", cx3, "caixa:geral"); sem.forEach(function (x) { x.pes = r3.pes.slice(); }); n3 = sem.length; await gravarCaixa(env, cx3); }
        }
        await gravarP(env, p3);
        return resposta({ marcados: n3 });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
