/* =========================================================
   /api/cinema — 🎬 Grupo de cinema (página /assinaturas/cinema/, só o administrador). Ver lib/cinema.js.
     GET                                   { dados, rev, pix (entradas do banco que podem ser do cinema), cofre, contatos, pixChave }
     POST { acao: "salvar", dados, rev }   grava tudo (a página manda tudo; rev diferente = 409 com os dados novos)
     POST { acao: "voltar" }               volta a versão anterior (um passo)
     POST { acao: "pix", lanc, pes, nome, q, v, pedido, rev }
           liga o Pix do banco a um pedido (pedido = id de um pedido não pago) ou cria um pedido já pago.
           nome (sem pes) = pessoa nova no grupo. O lançamento do banco vai para 🏢 AM Assinaturas se ainda não tinha "Para quem".
     POST { acao: "despix", pedido, rev }  desfaz a ligação (o pedido volta a "não pago"; o lançamento volta como estava)
     POST { acao: "naoE", lanc, rev } / { acao: "eSim", lanc, rev }   esconde / mostra de novo um Pix que não é do cinema
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerCinema, gravarCinema, limpar, pixDoBanco, saldoCofre, novoIdC } from "../../lib/cinema.js";
import { lerCaixa, gravarCaixa } from "../../lib/caixa.js";
import { lerFin } from "../../lib/fin-config.js";
import { lerContatos, paraPagina } from "../../lib/contatos.js";
import { lerDados as lerAssin } from "../../lib/assinaturas.js";
import { backupAntes } from "../../lib/backup.js";

function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var hoje = hojeBR();
    var cin = await lerCinema(env), rev = Number(await env.DADOS.get("cinema:rev")) || 0;

    async function resposta(extra) {
        var cx = await lerCaixa(env), cfg = null, cofre = null, pixChave = null, contatos = [];
        try { cfg = await lerFin(env); cofre = saldoCofre(cfg, cx); } catch (e) {}
        try { var a = await lerAssin(env); if (a && a.pix && a.pix.chave) pixChave = { chave: a.pix.chave, nome: a.pix.nome || "" }; } catch (e) {}
        try { contatos = paraPagina(await lerContatos(env.DADOS) || []).map(function (c) { return { nome: c.nome, tel: c.tel }; }); } catch (e) {}
        var ign = cx.lanc.filter(function (l) { return cin.ign.indexOf(l.id) >= 0; }).map(function (l) { return { id: l.id, dia: l.dia, v: l.v, quem: String(l.cli || l.desc || "").slice(0, 60) }; });
        return json(Object.assign({ ok: true, dados: cin, rev: rev, pix: pixDoBanco(cx, cin, hoje), ignorados: ign, cofre: cofre, contatos: contatos, pixChave: pixChave, hoje: hoje }, extra || {}));
    }

    if (request.method === "GET") return resposta();
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");

    if (acao === "voltar") {
        var t = await env.DADOS.get("cinema:dados:antes");
        if (!t) return json({ erro: "Não tem versão anterior para voltar." }, 400);
        var at = null; try { at = JSON.parse(t); } catch (e) {}
        if (!at) return json({ erro: "A versão anterior não abriu." }, 400);
        cin = limpar(at); rev++;
        await gravarCinema(env, cin, rev);
        return resposta({ msg: "↩️ Voltei a versão anterior." });
    }

    if (Number(corpo.rev) !== rev) {
        return resposta({ erro: "O cinema mudou em outro aparelho. Recarreguei a versão mais nova: confira e faça de novo.", codigo: "conflito" });
    }

    if (acao === "salvar") {
        cin = limpar(corpo.dados); rev++;
        await gravarCinema(env, cin, rev);
        return resposta();
    }

    if (acao === "naoE" || acao === "eSim") {
        var lid = String(corpo.lanc || "").slice(0, 40);
        cin.ign = cin.ign.filter(function (x) { return x !== lid; });
        if (acao === "naoE" && lid) cin.ign.push(lid);
        rev++; await gravarCinema(env, cin, rev);
        return resposta();
    }

    if (acao === "pix" || acao === "despix") {
        var cx = await lerCaixa(env);
        /* 💾 cópia do caixa geral antes da primeira vez que o cinema mexe nele */
        if (!cin.bkCaixa) { await backupAntes(env, "cinema-pix", cx, "caixa:geral"); cin.bkCaixa = Date.now(); }
        if (acao === "despix") {
            var pd = cin.pedidos.filter(function (p) { return p.id === corpo.pedido; })[0];
            if (!pd || !pd.bco) return resposta({ erro: "Esse pagamento não está ligado a um Pix." });
            var l0 = cx.lanc.filter(function (l) { return l.id === pd.bco; })[0];
            if (l0 && pd.empAntes != null && l0.cinema) {
                if (pd.empAntes) l0.empresa = pd.empAntes; else { delete l0.empresa; delete l0.pq; }
                delete l0.cinema;
                await gravarCaixa(env, cx);
            }
            pd.pago = ""; delete pd.bco; delete pd.empAntes;
            rev++; await gravarCinema(env, cin, rev);
            return resposta({ msg: "↩️ Pix desligado: o pedido voltou a não pago." });
        }
        var lanc = cx.lanc.filter(function (l) { return l.id === corpo.lanc; })[0];
        if (!lanc || !/^banco:/.test(lanc.origem || "")) return resposta({ erro: "Não achei esse Pix no caixa." });
        if (cin.pedidos.some(function (p) { return p.bco === lanc.id; })) return resposta({ erro: "Esse Pix já está ligado a um pagamento." });
        var pes = String(corpo.pes || "");
        if (!pes) {
            var nome = String(corpo.nome || "").replace(/\s+/g, " ").trim().slice(0, 60);
            if (!nome) return resposta({ erro: "Escolha de quem é o Pix." });
            var ja = cin.pessoas.filter(function (p) { return p.nome.toLowerCase() === nome.toLowerCase(); })[0];
            if (ja) pes = ja.id;
            else { pes = novoIdC("p"); cin.pessoas.push({ id: pes, nome: nome, tel: String(corpo.tel || "").replace(/\D/g, "").slice(0, 15) }); }
        }
        if (!cin.pessoas.some(function (p) { return p.id === pes; })) return resposta({ erro: "Pessoa não encontrada." });
        var ped = corpo.pedido ? cin.pedidos.filter(function (p) { return p.id === corpo.pedido && !p.pago; })[0] : null;
        if (!ped) {
            ped = { id: novoIdC("d"), pes: pes, q: Math.max(1, Math.min(50, Math.floor(Number(corpo.q) || 1))), v: lanc.v, dia: lanc.dia, pago: "" };
            cin.pedidos.push(ped);
        }
        ped.pes = pes; ped.pago = lanc.dia || hoje; ped.bco = lanc.id; ped.v = lanc.v;
        if (corpo.q) ped.q = Math.max(1, Math.min(50, Math.floor(Number(corpo.q) || ped.q)));
        /* 🏢 no Financeiro, o Pix passa a ser da AM Assinaturas (só se ele ainda não escolheu "Para quem") */
        if (!lanc.pq && !lanc.pes && !lanc.evt) {
            ped.empAntes = lanc.empresa || "";
            lanc.empresa = "assinaturas"; lanc.pq = 1; lanc.cinema = 1;
            await gravarCaixa(env, cx);
        }
        cin.ign = cin.ign.filter(function (x) { return x !== lanc.id; });
        rev++; await gravarCinema(env, cin, rev);
        return resposta({ msg: "✅ Pago" });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
