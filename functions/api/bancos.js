/* =========================================================
   /api/bancos — 🏦 Bancos pelo Open Finance (Meu Pluggy), página /financeiro/bancos.html (só o administrador)
     GET                                   situação (sem o Client Secret), contas do site e os últimos lançamentos que vieram do banco
     POST { acao: "chaves", cid, sec }     guarda o Client ID e o Client Secret (sec vazio = mantém o que já está)
     POST { acao: "item", id, dono }       liga um banco (Item ID do Meu Pluggy; dono = de quem é: Farley, Nayane...) e já puxa
     POST { acao: "tirarItem", id }        desliga um banco (os lançamentos que já vieram ficam)
     POST { acao: "ligar", conta, liga }   conta do Pluggy → conta do Financeiro ("-" = não puxar)
     POST { acao: "puxar" }                puxa agora (lê o que já está no Pluggy)
     POST { acao: "atualizar" }            pede ao Pluggy que busque nos bancos agora (no máximo 1 vez a cada 15 min)
     POST { acao: "fatura", conta }        🧾 faturas do cartão mês a mês (conta = id da conta do Financeiro ou do Pluggy)
     POST { acao: "conferir" }             { atualizando: quantos bancos o Pluggy ainda está atualizando }
     POST { acao: "ignorar", id }          tira um lançamento que veio do banco e não puxa mais
   Regras em lib/bancos.js.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerCaixa } from "../../lib/caixa.js";
import { lerFin } from "../../lib/fin-config.js";
import { lerB, gravarB, publico, puxar, ignorar, idValido, pedirAtualizacao, itensAtualizando, faturasDoCartao, revisarNomes } from "../../lib/bancos.js";

async function situacao(env) {
    var b = await lerB(env), cfg = await lerFin(env), cx = await lerCaixa(env);
    var recentes = cx.lanc.filter(function (l) { return /^banco:/.test(l.origem || "") || l.bco; })
        .sort(function (a, z) { return a.dia < z.dia ? 1 : a.dia > z.dia ? -1 : 0; }).slice(0, 60)
        .map(function (l) { return { id: l.id, dia: l.dia, v: l.v, tipo: l.tipo === "saida" ? "saida" : "entrada", desc: l.desc, cli: l.cli, conta: l.conta || "", ligado: !/^banco:/.test(l.origem || "") }; });
    return json({ b: publico(env, b), contasSite: cfg.contas.filter(function (c) { return !c.cofre; }).map(function (c) { return { id: c.id, nome: c.nome, tipo: c.tipo, final4: c.final4 }; }), recentes: recentes });
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 Os bancos são só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    if (request.method === "GET") return situacao(env);
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var b = await lerB(env);

    if (c.acao === "chaves") {
        var cid = String(c.cid || "").trim(), sec = String(c.sec || "").trim();
        if (!idValido(cid)) return json({ erro: "O Client ID tem esse formato: 8-4-4-4-12 letras e números (copie do painel do Pluggy)." }, 400);
        if (sec && !/^[A-Za-z0-9._~-]{8,200}$/.test(sec)) return json({ erro: "O Client Secret não parece certo. Copie de novo do painel do Pluggy." }, 400);
        if (!sec && !b.sec) return json({ erro: "Cole também o Client Secret." }, 400);
        b.cid = cid; if (sec) b.sec = sec;
        b.erro = ""; await gravarB(env, b);
        if (b.itens.length) await puxar(env);
        return situacao(env);
    }
    if (c.acao === "item") {
        var id = String(c.id || "").trim();
        if (!idValido(id)) return json({ erro: "O Item ID tem esse formato: 8-4-4-4-12 letras e números (copie do Demo do Pluggy)." }, 400);
        if (b.itens.some(function (x) { return x.id === id; })) return json({ erro: "Esse banco já está ligado." }, 400);
        if (b.itens.length >= 30) return json({ erro: "Chegou no máximo de bancos." }, 400);
        var dono = String(c.dono || "").replace(/[\u0000-\u001f<>]+/g, "").replace(/\s+/g, " ").trim().slice(0, 20) || "Farley";
        b.itens.push({ id: id, nome: "Banco", dono: dono, status: "", atualizado: "" });
        await gravarB(env, b);
        await puxar(env);
        return situacao(env);
    }
    if (c.acao === "tirarItem") {
        b.itens = b.itens.filter(function (x) { return x.id !== c.id; });
        b.contas = b.contas.filter(function (x) { return x.item !== c.id; });
        await gravarB(env, b);
        return situacao(env);
    }
    if (c.acao === "ligar") {
        var ct = b.contas.filter(function (x) { return x.id === c.conta; })[0];
        if (!ct) return json({ erro: "Essa conta do banco não existe mais." }, 404);
        var cfg = await lerFin(env);
        if (c.liga !== "-" && !cfg.contas.some(function (x) { return x.id === c.liga; })) return json({ erro: "Essa conta do Financeiro não existe mais." }, 404);
        if (c.liga !== "-" && b.contas.some(function (x) { return x !== ct && x.liga === c.liga; })) return json({ erro: "Essa conta do Financeiro já recebe outra conta do banco." }, 400);
        ct.liga = c.liga;
        if (ct.liga !== "-") delete b.desde[ct.id];   // começa a puxar de novo
        await gravarB(env, b);
        return situacao(env);
    }
    if (c.acao === "puxar") { await puxar(env); return situacao(env); }
    if (c.acao === "nomes") return json({ ok: true, contas: await revisarNomes(env, !!c.aplicar) });
    if (c.acao === "historico") { var rh = await puxar(env, { hist: true, simular: !!c.simular, item: idValido(String(c.item || "")) ? String(c.item) : "" }); if (c.simular) return json({ ok: true, sim: rh }); var bh = await lerB(env); return json({ ok: !bh.erro, erro: bh.erro, res: bh.res }); }
    if (c.acao === "atualizar") {
        try { var r = await pedirAtualizacao(env, true); return json({ ok: true, pulou: r.pulou, falhas: r.falhas }); }
        catch (e) { return json({ erro: e.message }, 400); }
    }
    if (c.acao === "fatura") {
        try { return json(Object.assign({ ok: true }, await faturasDoCartao(env, String(c.conta || "")))); }
        catch (e) { return json({ erro: e.message }, 400); }
    }
    if (c.acao === "conferir") {
        try { return json({ ok: true, atualizando: await itensAtualizando(env) }); }
        catch (e) { return json({ erro: e.message }, 400); }
    }
    if (c.acao === "ignorar") {
        try { await ignorar(env, String(c.id || "")); } catch (e) { return json({ erro: e.message }, 400); }
        return situacao(env);
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
