/* =========================================================
   /api/clientes — página /clientes/ (👥 Clientes, só o administrador). Regras em lib/clientes.js.
     GET                    { clientes: [ {…cliente, resumo} ], atend: [ sugestões dos Atendimentos ainda não trazidas ] }
     GET ?id=<id>           { cliente, hist, tarefas (as da agenda ligadas a ele), resumo, chamados (dos Atendimentos) }
     POST { acao, ... }
       "novo"    {cliente, atId?}     cadastra (atId = trazer do cadastro dos Atendimentos)
       "editar"  {cliente}            muda nome, telefone, e-mail, documento, endereço, anotação, segmento
       "addSeg"  {id, seg}            põe o cliente em mais um segmento (achado na busca de outro segmento)
       "apagar"  {id}                 apaga o cliente e o histórico (as tarefas ficam, sem cliente)
       "nota"    {id, x, dia?}        anotação no histórico ("liguei", "levei o micro")
       "gasto"   {id, ev, min}        ⏱ tempo gasto num item do histórico (min = 0 tira)
       "tirarEv" {id, ev}             apaga um item do histórico
       "acesso"  {id, ligado, ver}    🔗 acesso do cliente: liga/desliga e o que ele vê
       "link"    {id}                 cria (ou troca) o código do link; o antigo para de abrir
   ========================================================= */

import { conferirAcesso, json, soAdmin, lerUsuarios, nomeAdmin } from "../../lib/acesso.js";
import { AGENTES } from "../../lib/zap-jarvis.js";
import { sincronizarTudo as sincronizarSports } from "../../lib/sports.js";
import { lerDados as lerAgenda, ler as lerAg, CH_CONFIG as CH_AG_CFG, usarStatus } from "../../lib/agenda.js";
import { EMPRESAS, EMP_IDS, chaves } from "../../lib/atendimentos.js";
/* 🏢 Atendimentos de cada empresa (Informática, Volt, Vigia: lib/atendimentos.js EMPRESAS). atId = id do cliente lá (único entre as empresas). */
function empDoSeg(seg) { return EMP_IDS.filter(function (e) { return EMPRESAS[e].seg === seg; })[0] || ""; }
async function deTodas(env, qual) {
    var r = [];
    for (var i = 0; i < EMP_IDS.length; i++) {
        var v = await lerJ(env, chaves(EMP_IDS[i])[qual], qual === "CAIXA" ? null : []);
        if (qual === "CAIXA") r.push({ emp: EMP_IDS[i], cx: v }); else (Array.isArray(v) ? v : []).forEach(function (x) { if (x) { x._emp = EMP_IDS[i]; r.push(x); } });
    }
    return r;
}
import { juntarTudo, idsAt } from "../../lib/clientes-unico.js";
import { lerClientes, gravarClientes, lerHist, gravarHist, limparCliente, limparVer, podeCriar, novoId, novoCod, chave, resumo, VER_PADRAO,
    lerEspaco, gravarEspaco, chaveEspaco, chaveFoto, limparProjeto, limparEquip, catFoto } from "../../lib/clientes.js";

var ID_OK = /^[a-z0-9]{3,40}$/;
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;

async function lerJ(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}

/* 💰 Entradas do caixa da Informática ligadas a um cliente dos Atendimentos (direto pelo cliente ou pelo
   chamado dele) viram "💵 Recebido" no histórico e nos pagamentos do cliente aqui. { atId: [ eventos ] } */
async function pagosDoCaixa(env) {
    var cxs = await deTodas(env, "CAIXA"), ch = await deTodas(env, "CHAMADOS"), doCh = {}, r = {};
    ch.forEach(function (x) { if (x && x.id) doCh[x.id] = x; });
    cxs.forEach(function (o) { var cx = o.cx, nomeCx = "Caixa da " + EMPRESAS[o.emp].nome; ((cx && Array.isArray(cx.lancs)) ? cx.lancs : []).forEach(function (l) {
        if (!l || l.tipo !== "entrada" || !(l.valor > 0)) return;
        var chm = l.chamadoId && doCh[l.chamadoId], cli = l.clienteId || (chm && chm.clienteId);
        if (!cli) return;
        var em = DIA_OK.test(l.data || "") ? Date.parse(l.data + "T12:00:00-03:00") : (l.criadoEm || 0);
        if (l.criadoEm && new Date(l.criadoEm - 3 * 3600000).toISOString().slice(0, 10) === l.data) em = l.criadoEm;
        (r[cli] = r[cli] || []).push({ id: "cx" + l.id, tipo: "pago", v: l.valor, em: em, caixa: 1,
            t: chm ? "Chamado Nº " + String(chm.num || "").padStart(4, "0") : (l.desc || l.cat || nomeCx),
            p: [l.cat, l.forma].filter(Boolean).join(" · ") });
    }); });
    return r;
}

/* Recebidos do caixa de todos os clientes dos Atendimentos ligados a este (Informática, Volt, Vigia) */
function dosIds(cx, c) { var r = []; idsAt(c).forEach(function (x) { r = r.concat(cx[x] || []); }); return r; }

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 A área de clientes é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var autor = String(acesso.nome || "Farley").slice(0, 40);

    /* 👕 Clientes das encomendas da Sports entram no cadastro único sem duplicar pelo telefone (lib/sports.js; antes de ler a lista) */
    if (request.method === "GET" && url.searchParams.get("seg") === "sports") { try { await sincronizarSports(env, false); } catch (e) {} }
    /* 🚦 Status cadastrados na agenda (nomes no histórico e na página do cliente) */
    var stCad = [];
    try { stCad = usarStatus(((await lerAg(env, CH_AG_CFG, {})) || {}).status); } catch (e) {}
    var d = await lerClientes(env);
    /* 👥 Cadastro único (28/dez/2026, lib/clientes-unico.js): na primeira vez, liga os clientes dos Atendimentos a esta lista
       (com cópia de segurança antes). Esta lista é a oficial: só acrescenta o que falta. */
    if (!d.unicoV1 && request.method === "GET") { try { if (await juntarTudo(env)) d = await lerClientes(env); } catch (e) {} }
    function achar(id) { return d.lista.filter(function (c) { return c.id === id; })[0] || null; }

    async function lista() {
        var h = await lerHist(env), ag = await lerAgenda(env), at = await lerJ(env, chaves(empDoSeg(url.searchParams.get("seg")) || "informatica").CLIENTES, []), cx = await pagosDoCaixa(env);
        var porCli = {};
        (ag.tarefas || []).forEach(function (t) { if (t.cliId) (porCli[t.cliId] = porCli[t.cliId] || []).push(t); });
        var ja = {};
        d.lista.forEach(function (c) { idsAt(c).forEach(function (x) { ja[x] = 1; }); ja["n:" + chave(c.nome)] = 1; });
        return json({
            status: stCad, unico: d.unicoV1 || null,
            clientes: d.lista.map(function (c) { return Object.assign({}, c, { resumo: resumo((h[c.id] || []).concat(dosIds(cx, c)), porCli[c.id]) }); })
                .sort(function (a, b) { return chave(a.nome).localeCompare(chave(b.nome)); }),
            atend: (Array.isArray(at) ? at : []).filter(function (a) { return a && a.id && !ja[a.id] && !ja["n:" + chave(a.nome)]; })
                .map(function (a) { return { id: a.id, nome: a.nome, tel: a.tel || "" }; }).slice(0, 500)
        });
    }
    async function um(id) {
        var c = achar(id);
        if (!c) return json({ erro: "Esse cliente não existe mais." }, 404);
        var h = await lerHist(env), ag = await lerAgenda(env);
        var tar = (ag.tarefas || []).filter(function (t) { return t.cliId === id; });
        var chamados = [];
        var ids = idsAt(c);
        if (ids.length) {
            var ch = await deTodas(env, "CHAMADOS");
            chamados = ch.filter(function (x) { return x && ids.indexOf(x.clienteId) >= 0; }).map(function (x) {
                var eq = x.equip || {};
                return { id: x.id, emp: x._emp, num: x.num, status: x.status, em: x.criadoEm, equip: [eq.tipo, eq.marca, eq.modelo].filter(Boolean).join(" "), defeito: String(x.defeito || "").slice(0, 160) };
            }).sort(function (a, b) { return (b.em || 0) - (a.em || 0); });
        }
        var esp = await lerEspaco(env, id);
        var hist = (h[id] || []).concat(ids.length ? dosIds(await pagosDoCaixa(env), c) : []);
        /* 👤 Quem faz cada pendência (aba ⏳ Pendente igual às Tarefas, 27/dez/2026): os mesmos nomes da agenda */
        var us = []; try { us = await lerUsuarios(env); } catch (e) {}
        var pessoas = [{ id: "admin", nome: nomeAdmin(env) }].concat((us || []).map(function (u) { return { id: u.id, nome: u.nome || u.id }; }))
            .concat(AGENTES.filter(function (a) { return !(us || []).some(function (u) { return u.id === a.id; }); }).map(function (a) { return { id: a.id, nome: a.nome, agente: true }; }));
        return json({ status: stCad, cliente: c, espaco: esp, hist: hist, tarefas: tar, resumo: resumo(hist, tar), chamados: chamados, pessoas: pessoas, listas: (ag.listas || []).map(function (l) { return { id: l.id, nome: l.nome, icone: l.icone, subs: l.subs || [] }; }) });
    }

    if (request.method === "GET") {
        var gid = url.searchParams.get("id");
        return gid ? um(gid) : lista();
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || ""), agora = Date.now();

    if (acao === "novo") {
        var n = limparCliente(corpo.cliente);
        if (corpo.atId && ID_OK.test(corpo.atId)) {
            var at = await deTodas(env, "CLIENTES"), a = at.filter(function (x) { return x && x.id === corpo.atId; })[0];
            if (a) {
                n = limparCliente(Object.assign({ nome: a.nome, tel: a.tel, email: a.email, doc: a.doc, end: [a.end, a.bairro, a.cidade].filter(Boolean).join(", "), nota: a.obs }, corpo.cliente || {}, { nome: (corpo.cliente && corpo.cliente.nome) || a.nome }));
                n.atId = a.id;
            }
        }
        if (!n.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        /* Já trazido dos Atendimentos: abre o mesmo (o clique no cliente lá abre a tela completa aqui, 27/dez/2026) */
        var jaAt = n.atId ? d.lista.filter(function (c) { return idsAt(c).indexOf(n.atId) >= 0; })[0] : null;
        if (jaAt) return json({ ok: true, id: jaAt.id, ja: true, cliente: jaAt });
        var igual = d.lista.filter(function (c) { return chave(c.nome) === chave(n.nome); })[0];
        if (igual) {
            if (n.atId && idsAt(igual).indexOf(n.atId) < 0) { var li = idsAt(igual); li.push(n.atId); if (!igual.atId) igual.atId = n.atId; igual.atIds = li; await gravarClientes(env, d); }   // liga ao cadastro dos Atendimentos (chamados e caixa aparecem aqui)
            return json({ ok: true, id: igual.id, ja: true, cliente: igual });
        }
        if (!podeCriar(d)) return json({ erro: "Chegou no máximo de clientes." }, 400);
        n.id = novoId(); n.criadoEm = agora;
        n.acesso = { ligado: false, cod: "", ver: Object.assign({}, VER_PADRAO) };
        d.lista.push(n);
        await gravarClientes(env, d);
        return json({ ok: true, id: n.id, cliente: n });
    }

    var c = achar(String(corpo.id || (corpo.cliente && corpo.cliente.id) || ""));
    if (!c) return json({ erro: "Esse cliente não existe mais. Atualize a página." }, 404);

    /* ➕ Pôr o cliente em mais um segmento (24/dez/2026): achou na busca de outro segmento e adicionou a este. Não muda nada mais. */
    if (acao === "addSeg") {
        var sg = String(corpo.seg || "");
        if (!ID_OK.test(sg)) return json({ erro: "Segmento inválido." }, 400);
        var ss = Array.isArray(c.segs) && c.segs.length ? c.segs.slice() : [c.seg || "informatica"];
        if (ss.indexOf(sg) < 0 && ss.length < 12) { ss.push(sg); c.segs = ss; c.seg = ss[0]; c.editadoEm = agora; await gravarClientes(env, d); }
        return json({ ok: true, cliente: c });
    }
    if (acao === "editar") {
        var e = limparCliente(corpo.cliente);
        if (!e.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        ["tel", "email", "doc", "end", "nota", "wa", "tipo", "resp"].forEach(function (k) { delete c[k]; });
        Object.assign(c, e, { editadoEm: agora });
        await gravarClientes(env, d);
        return um(c.id);
    }
    if (acao === "apagar") {
        d.lista = d.lista.filter(function (x) { return x !== c; });
        await gravarClientes(env, d);
        var h0 = await lerHist(env);
        if (h0[c.id]) { delete h0[c.id]; await gravarHist(env, h0); }
        var e0 = await lerEspaco(env, c.id);
        for (var fi = 0; fi < e0.fotos.length; fi++) await env.DADOS.delete(chaveFoto(e0.fotos[fi].id));
        await env.DADOS.delete(chaveEspaco(c.id));
        return json({ ok: true });
    }
    if (acao === "nota" || acao === "gasto" || acao === "tirarEv") {
        var h = await lerHist(env), l = h[c.id] = h[c.id] || [];
        if (acao === "nota") {
            var x = String(corpo.x || "").replace(/\r/g, "").trim().slice(0, 1000);
            if (!x) return json({ erro: "Escreva a anotação." }, 400);
            var em = agora;
            if (DIA_OK.test(corpo.dia || "") && corpo.dia !== new Date(agora - 3 * 3600000).toISOString().slice(0, 10)) em = Date.parse(corpo.dia + "T12:00:00-03:00");
            var ev = { id: novoId(), em: em, tipo: "nota", x: x, quem: autor };
            var mn = parseInt(corpo.min, 10); if (mn > 0) ev.min = Math.min(mn, 24 * 60);
            l.push(ev);
            l.sort(function (a, b) { return a.em - b.em; });
        } else {
            var i = l.findIndex(function (y) { return y.id === corpo.ev; });
            if (i < 0) return json({ erro: "Esse item do histórico não existe mais." }, 404);
            if (acao === "tirarEv") l.splice(i, 1);
            else { var m = parseInt(corpo.min, 10); if (m > 0) l[i].min = Math.min(m, 24 * 60); else delete l[i].min; }
        }
        await gravarHist(env, h);
        return um(c.id);
    }
    /* 🗂️ Espaço do cliente: projetos, equipamentos/inventário, rede interna e legenda/categoria das fotos */
    if (acao === "projeto" || acao === "equip" || acao === "rede" || acao === "fotoInfo" || acao === "tirarItem") {
        var esp = await lerEspaco(env, c.id);
        if (acao === "rede") esp.rede = { txt: String(corpo.txt || "").replace(/\r/g, "").slice(0, 6000), em: agora };
        else if (acao === "fotoInfo") {
            var fo = esp.fotos.filter(function (x) { return x.id === corpo.f; })[0];
            if (!fo) return json({ erro: "Essa foto não existe mais." }, 404);
            fo.leg = String(corpo.leg || "").replace(/\s+/g, " ").trim().slice(0, 160); fo.cat = catFoto(corpo.cat);
        } else if (acao === "tirarItem") {
            var parte = corpo.parte === "equip" ? "equip" : "projetos";
            esp[parte] = esp[parte].filter(function (x) { return x.id !== corpo.item; });
        } else {
            var lim = acao === "projeto" ? limparProjeto(corpo.item) : limparEquip(corpo.item), lp = acao === "projeto" ? "projetos" : "equip";
            if (acao === "projeto" && !lim.nome) return json({ erro: "Escreva o nome do projeto." }, 400);
            if (acao === "equip" && !lim.tipo && !lim.modelo && !lim.marca) return json({ erro: "Escreva o tipo ou o modelo do equipamento." }, 400);
            var ix = esp[lp].findIndex(function (x) { return x.id === lim.id; });
            if (ix >= 0) { lim.em = esp[lp][ix].em; esp[lp][ix] = lim; }
            else { if (esp[lp].length >= 500) return json({ erro: "Chegou no máximo." }, 400); lim.em = agora; esp[lp].push(lim); }
        }
        await gravarEspaco(env, c.id, esp);
        return um(c.id);
    }
    if (acao === "acesso") {
        c.acesso = c.acesso || {};
        c.acesso.ver = limparVer(corpo.ver || c.acesso.ver);
        if (typeof corpo.ligado === "boolean") {
            if (corpo.ligado && !c.acesso.cod) c.acesso.cod = novoCod();
            c.acesso.ligado = corpo.ligado;
        }
        await gravarClientes(env, d);
        return um(c.id);
    }
    if (acao === "link") {
        c.acesso = c.acesso || { ligado: false, ver: Object.assign({}, VER_PADRAO) };
        c.acesso.cod = novoCod();
        await gravarClientes(env, d);
        return um(c.id);
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
