/* =========================================================
   /api/pessoas — 👥 Pessoas com grupos (só o administrador). Regras em lib/pessoas.js.
     GET                      { grupos: [ { id, nome, ic, auto?, n } ], pessoas: [ { k, nome, tel, email, gs, cli?, ev? } ] }
     POST { acao, ... }
       "grupo"       { id?, nome, ic }            cria ou muda o nome/ícone de um grupo dele (os 3 automáticos não mudam)
       "apagarGrupo" { id }                       apaga um grupo dele (as pessoas continuam; só sai a marca do grupo)
       "por"         { ks: [chaves], g, tirar?, seg? }  põe (ou tira) várias pessoas num grupo
                       g = "clientes": cria o cliente na tela principal (tirar não pode: é pela tela de Clientes)
                       g = "convidados": marca e põe no cadastro de contatos (tirar só tira a marca daqui)
       "nova"        { nome, tel, email, gs: [ids], seg? }  pessoa nova (se já existe pelo telefone/nome, só ganha os grupos)
   Nada é enviado a ninguém daqui.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { respostaGuardada } from "../../lib/memo.js";
import { lerPessoasCfg, gravarPessoasCfg, montarPessoas, gruposParaTela, garantirCliente, garantirContatos, chaveP, idGrupo, AUTO } from "../../lib/pessoas.js";

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }

async function calcular(context) {
    var env = context.env;
    var cfg = await lerPessoasCfg(env), lista = await montarPessoas(env, cfg);
    return json({ grupos: gruposParaTela(cfg, lista), pessoas: lista });
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var so = soAdmin(acesso); if (so) return json({ erro: so.erro, codigo: so.codigo }, so.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    if (request.method === "GET") return respostaGuardada(context, calcular);
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    var acao = String(corpo.acao || ""), cfg = await lerPessoasCfg(env);
    var auto = {}; AUTO.forEach(function (a) { auto[a.id] = 1; });

    if (acao === "grupo") {
        var nome = linha(corpo.nome, 40), ic = linha(corpo.ic, 8) || "🏷️";
        if (!nome) return json({ erro: "Escreva o nome do grupo." }, 400);
        var g = corpo.id ? cfg.grupos.filter(function (x) { return x.id === corpo.id; })[0] : null;
        if (corpo.id && auto[corpo.id]) return json({ erro: "Esse grupo é automático e não muda." }, 400);
        if (corpo.id && !g) return json({ erro: "Esse grupo não existe mais." }, 404);
        if (!g) {
            if (cfg.grupos.length >= 60) return json({ erro: "Chegou no máximo de 60 grupos." }, 400);
            var id = idGrupo(nome);
            while (auto[id] || cfg.grupos.some(function (x) { return x.id === id; })) id = id.slice(0, 22) + Math.random().toString(36).slice(2, 5);
            g = { id: id, nome: nome, ic: ic }; cfg.grupos.push(g);
        } else { g.nome = nome; g.ic = ic; }
        await gravarPessoasCfg(env, cfg);
        return json({ ok: true, grupo: g });
    }
    if (acao === "apagarGrupo") {
        if (auto[corpo.id]) return json({ erro: "Esse grupo é automático e não se apaga." }, 400);
        var antes = cfg.grupos.length;
        cfg.grupos = cfg.grupos.filter(function (x) { return x.id !== corpo.id; });
        if (antes === cfg.grupos.length) return json({ erro: "Esse grupo não existe mais." }, 404);
        Object.keys(cfg.membros).forEach(function (k) { cfg.membros[k] = cfg.membros[k].filter(function (x) { return x !== corpo.id; }); });
        await gravarPessoasCfg(env, cfg);
        return json({ ok: true });
    }

    var lista = await montarPessoas(env, cfg), por = {};
    lista.forEach(function (p) { por[p.k] = p; });

    async function porEm(pessoas, g, tirar, seg) {
        var r = { n: 0, clientes: 0, erros: [] };
        if (g === "assinantes") { r.erros.push("Assinantes vêm das Assinaturas: mude lá."); return r; }
        if (g === "clientes") {
            if (tirar) { r.erros.push("Para tirar alguém dos Clientes, use a tela de Clientes (lá ficam o histórico e os pagamentos)."); return r; }
            for (var i = 0; i < pessoas.length && i < 200; i++) {
                if (pessoas[i].gs.indexOf("clientes") >= 0) continue;
                var c = await garantirCliente(env, pessoas[i], seg);
                if (c.erro) { r.erros.push(pessoas[i].nome + ": " + c.erro); continue; }
                r.clientes++; r.n++;
            }
            return r;
        }
        if (g !== "convidados" && !cfg.grupos.some(function (x) { return x.id === g; })) { r.erros.push("Esse grupo não existe mais."); return r; }
        pessoas.forEach(function (p) {
            var l = cfg.membros[p.k] || [];
            if (tirar) { if (l.indexOf(g) >= 0) { cfg.membros[p.k] = l.filter(function (x) { return x !== g; }); r.n++; } }
            else if (l.indexOf(g) < 0) { l.push(g); cfg.membros[p.k] = l; r.n++; }
        });
        if (tirar && g === "convidados") {
            var ev = pessoas.filter(function (p) { return p.ev; }).length;
            if (ev) r.erros.push(ev + " continuam como convidados porque estão na lista de algum evento.");
        }
        if (!tirar && g === "convidados") await garantirContatos(env, pessoas.filter(function (p) { return p.tel; }));
        return r;
    }

    if (acao === "por") {
        var ks = (Array.isArray(corpo.ks) ? corpo.ks : []).slice(0, 3000).map(String);
        var ps = ks.map(function (k) { return por[k]; }).filter(Boolean);
        if (!ps.length) return json({ erro: "Escolha pelo menos uma pessoa." }, 400);
        var res = await porEm(ps, String(corpo.g || ""), corpo.tirar === true, String(corpo.seg || ""));
        if (corpo.g !== "clientes") await gravarPessoasCfg(env, cfg);
        if (!res.n && res.erros.length) return json({ erro: res.erros[0] }, 400);
        return json({ ok: true, n: res.n, clientes: res.clientes, avisos: res.erros });
    }
    if (acao === "nova") {
        var nm = linha(corpo.nome, 60), tel = String(corpo.tel || "").replace(/\D/g, "").slice(0, 15), em = linha(corpo.email, 120).toLowerCase();
        if (!nm) return json({ erro: "Escreva o nome." }, 400);
        if (tel && tel.length < 10) return json({ erro: "O WhatsApp precisa do DDD (ex.: 31 99999-9999)." }, 400);
        var k = chaveP(nm, tel), p = por[k];
        if (!p && !tel) p = lista.filter(function (x) { return x.k === k; })[0];
        if (!p) {
            p = { k: k, nome: nm, tel: tel, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? em : "", gs: [] };
            cfg.novas[k] = { nome: p.nome, tel: p.tel, email: p.email, em: Date.now() };
        }
        var gs = (Array.isArray(corpo.gs) ? corpo.gs : []).map(String), avisos = [];
        for (var j = 0; j < gs.length; j++) {
            if (gs[j] === "clientes") continue;
            var rr = await porEm([p], gs[j], false); avisos = avisos.concat(rr.erros);
        }
        await gravarPessoasCfg(env, cfg);
        if (gs.indexOf("clientes") >= 0) { var rc = await porEm([p], "clientes", false, String(corpo.seg || "")); avisos = avisos.concat(rc.erros); }
        return json({ ok: true, k: p.k, ja: !!por[k], avisos: avisos });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
