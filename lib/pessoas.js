/* =========================================================
   👥 PESSOAS: UM CADASTRO SÓ, COM GRUPOS (Farley, 31/dez/2026, liberado 02/jan/2027)
   "o botão vai ser pessoas porque as pessoas elas podem ser clientes elas podem ser convidados... eu quero ter opção de
    inserir ela nos grupos... posso criar novos grupos tipo a pessoa pode ser convidada mas ela também pode ser amiga...
    um grupo chamado elite... quando eu for disparar a campanha eu vou selecionar qual grupo"

   Página: /pessoas/ (só o administrador)   API: /api/pessoas
   NADA dos cadastros que já existem é apagado ou trocado. A lista de Pessoas é montada na hora, juntando:
     👥 Clientes     = a tela principal de Clientes (KV clientes:dados). Cadastro oficial, não muda aqui.
     🎉 Convidados   = os convidados dos eventos (KV convidados) + quem ele marcou como convidado aqui.
     📺 Assinantes   = as pessoas das Assinaturas (KV assinaturas), só para ver e filtrar.
     📇 Contatos     = o cadastro único de contatos (KV contatos), de onde vêm telefone e e-mail que faltam.
   Mesma pessoa = mesmo telefone (DDD + 8 últimos números, com ou sem 55 e 9); sem telefone, o mesmo nome.

   Grupos que ele cria (Amigos, Colegas, Conhecidos, Família, Faculdade, ⭐ Elite e os novos) ficam no KV pessoas:grupos:
     { v: 1, grupos: [ { id, nome, ic } ], membros: { "<chave>": [ids] }, novas: { "<chave>": { nome, tel, email, em } } }
     chave = "t" + telefone (chaveTel) ou "n" + nome (chaveNome).
   Pôr no 👥 Clientes cria o cliente na tela principal (se ainda não existe pelo telefone ou nome); tirar de Clientes só
   pela própria tela de Clientes (lá tem histórico, projetos e pagamentos). Pôr no 🎉 Convidados também põe no cadastro
   de contatos (aparece nas sugestões dos eventos).
   ========================================================= */

import { chaveTel, chaveNome, lerContatos, juntar as juntarContatos } from "./contatos.js";
import { lerClientes, gravarClientes, limparCliente, novoId, podeCriar, chave as chaveCli, VER_PADRAO } from "./clientes.js";
import { lerJSONLeitura } from "./memo.js";

export var CH_PES = "pessoas:grupos";
export var AUTO = [
    { id: "clientes", nome: "Clientes", ic: "👥", auto: true },
    { id: "convidados", nome: "Convidados", ic: "🎉", auto: true },
    { id: "assinantes", nome: "Assinantes", ic: "📺", auto: true }
];
export var PADRAO = [
    { id: "amigos", nome: "Amigos", ic: "🤝" },
    { id: "colegas", nome: "Colegas", ic: "🧑‍💼" },
    { id: "conhecidos", nome: "Conhecidos", ic: "👋" },
    { id: "familia", nome: "Família", ic: "🏠" },
    { id: "faculdade", nome: "Faculdade", ic: "🎓" },
    { id: "elite", nome: "Elite", ic: "⭐" }
];
var ID_G = /^[a-z0-9]{2,30}$/;
var MAX_G = 60, MAX_NOVAS = 3000;

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function dig(t) { return String(t || "").replace(/\D/g, "").slice(0, 15); }
export function chaveP(nome, tel) { var t = chaveTel(tel); if (t) return "t" + t; var n = chaveNome(nome); return n ? "n" + n : ""; }
export function idGrupo(nome) {
    var b = chaveNome(nome).replace(/[^a-z0-9]+/g, "").slice(0, 24);
    return b.length >= 2 ? b : "g" + Date.now().toString(36);
}

export function limparDados(d) {
    d = d && typeof d === "object" ? d : {};
    var gs = Array.isArray(d.grupos) ? d.grupos : PADRAO.slice(), vistos = {};
    AUTO.forEach(function (a) { vistos[a.id] = 1; });
    gs = gs.map(function (g) { return g && ID_G.test(g.id || "") ? { id: g.id, nome: linha(g.nome, 40) || g.id, ic: linha(g.ic, 8) || "🏷️" } : null; })
        .filter(function (g) { if (!g || vistos[g.id]) return false; vistos[g.id] = 1; return true; }).slice(0, MAX_G);
    var ids = {}; gs.forEach(function (g) { ids[g.id] = 1; }); ids.convidados = 1;
    var mb = {}, m0 = d.membros && typeof d.membros === "object" ? d.membros : {};
    Object.keys(m0).forEach(function (k) {
        if (!/^[tn].{2,80}$/.test(k)) return;
        var l = (Array.isArray(m0[k]) ? m0[k] : []).filter(function (g, i, a) { return ids[g] && a.indexOf(g) === i; });
        if (l.length) mb[k] = l;
    });
    var nv = {}, n0 = d.novas && typeof d.novas === "object" ? d.novas : {};
    Object.keys(n0).slice(0, MAX_NOVAS).forEach(function (k) {
        var p = n0[k] || {}, nome = linha(p.nome, 60);
        if (!/^[tn].{2,80}$/.test(k) || !nome) return;
        var em = linha(p.email, 120).toLowerCase();
        nv[k] = { nome: nome, tel: dig(p.tel), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? em : "", em: +p.em || Date.now() };
    });
    return { v: 1, grupos: gs, membros: mb, novas: nv };
}
export async function lerPessoasCfg(env) {
    var t = await env.DADOS.get(CH_PES), d = null;
    try { d = JSON.parse(t || "null"); } catch (e) {}
    return limparDados(d);
}
export async function gravarPessoasCfg(env, d) { await env.DADOS.put(CH_PES, JSON.stringify(limparDados(d))); }

/* Junta todos os cadastros numa lista só. Só lê. */
export async function montarPessoas(env, cfg) {
    var kv = env.DADOS;
    var cli = (await lerJSONLeitura(env, "clientes:dados", null)) || {}, lcli = Array.isArray(cli.lista) ? cli.lista : [];
    var conv = (await lerJSONLeitura(env, "convidados", null)) || {};
    var ass = await lerJSONLeitura(env, "assinaturas", null);
    var cts = (await lerJSONLeitura(env, "contatos", null)) || [];
    cfg = cfg || await lerPessoasCfg(env);
    var por = {}, porNome = {}, lista = [];
    function pegar(nome, tel) {
        nome = linha(nome, 80); tel = dig(tel);
        var kt = chaveTel(tel), kn = chaveNome(nome);
        if (!kt && !kn) return null;
        var p = (kt && por["t" + kt]) || (!kt && kn && porNome[kn]) || null;
        if (!p && kt && kn && porNome[kn] && !porNome[kn].tel) { p = porNome[kn]; delete por[p.k]; p.k = "t" + kt; p.tel = tel; por[p.k] = p; }
        if (!p) { p = { k: kt ? "t" + kt : "n" + kn, nome: nome, tel: tel, email: "", gs: [] }; por[p.k] = p; lista.push(p); }
        if (!p.nome && nome) p.nome = nome;
        if (!p.tel && tel) p.tel = tel;
        if (kn && !porNome[kn]) porNome[kn] = p;
        return p;
    }
    function marcar(p, g) { if (p && p.gs.indexOf(g) < 0) p.gs.push(g); }
    lcli.forEach(function (c) {
        if (!c || !c.nome) return;
        var tel = c.tel || "";
        if (!tel && Array.isArray(c.resp)) { var r = c.resp.filter(function (x) { return x && x.tel; })[0]; if (r) tel = r.tel; }
        var p = pegar(c.nome, tel); if (!p) return;
        marcar(p, "clientes"); p.cli = c.id; if (c.email && !p.email) p.email = c.email;
        if (c.tipo === "pj") p.pj = true;
        if (c.wa === false) p.semZap = true;
    });
    Object.keys(conv || {}).forEach(function (ev) {
        (Array.isArray(conv[ev]) ? conv[ev] : []).forEach(function (x) { if (x && x.nome) { var p = pegar(x.nome, x.whats); marcar(p, "convidados"); if (p) p.ev = (p.ev || 0) + 1; } });
    });
    if (ass && typeof ass === "object") {
        var tels = ass.pessoas || {};
        Object.keys(tels).forEach(function (n) { marcar(pegar(n, (tels[n] || {}).tel), "assinantes"); });
        Object.keys(ass.anos || {}).forEach(function (a) {
            var ano = ass.anos[a] || {};
            Object.keys(ano).forEach(function (sid) { ((ano[sid] || {}).membros || []).forEach(function (m) { if (m && m.nome) { var p = pegar(m.nome, ""); marcar(p, "assinantes"); if (p && m.email && !p.email) p.email = m.email; } }); });
        });
    }
    (Array.isArray(cts) ? cts : []).forEach(function (c) { if (!c) return; var p = pegar(c.nome, c.tel); if (p && c.email && !p.email) p.email = c.email; if (p) p.contato = true; });
    Object.keys(cfg.novas).forEach(function (k) { var n = cfg.novas[k], p = pegar(n.nome, n.tel); if (p) { p.nova = true; if (n.email && !p.email) p.email = n.email; } });
    /* grupos dele (a chave pode ter vindo pelo nome e hoje a pessoa tem telefone: acha pelas duas) */
    Object.keys(cfg.membros).forEach(function (k) {
        var p = por[k] || (k.charAt(0) === "n" ? porNome[k.slice(1)] : null);
        if (!p && cfg.novas[k]) p = pegar(cfg.novas[k].nome, cfg.novas[k].tel);
        if (!p) return;
        cfg.membros[k].forEach(function (g) { marcar(p, g); });
        if (cfg.membros[k].indexOf("convidados") >= 0) p.convMarcado = true;
    });
    lista.forEach(function (p) { if (!p.nome) p.nome = p.tel || "(sem nome)"; });
    return lista.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
}

export function gruposParaTela(cfg, lista) {
    var n = {};
    lista.forEach(function (p) { p.gs.forEach(function (g) { n[g] = (n[g] || 0) + 1; }); });
    return AUTO.concat(cfg.grupos).map(function (g) { return Object.assign({}, g, { n: n[g.id] || 0 }); });
}

/* Cria o cliente na tela principal (mesma regra do /api/clientes "novo": mesmo nome ou telefone = o que já existe) */
export async function garantirCliente(env, p, seg) {
    var d = await lerClientes(env);
    var kt = chaveTel(p.tel), kn = chaveCli(p.nome);
    var ja = d.lista.filter(function (c) { return c && ((kt && chaveTel(c.tel) === kt) || chaveCli(c.nome) === kn); })[0];
    if (ja) return { id: ja.id, ja: true };
    if (!podeCriar(d)) return { erro: "Chegou no máximo de clientes." };
    var s = /^[a-z0-9]{3,40}$/.test(seg || "") ? seg : "informatica";
    var n = limparCliente({ nome: p.nome, tel: p.tel, email: p.email, seg: s, segs: [s] });
    if (!n.nome) return { erro: "Falta o nome." };
    n.id = novoId(); n.criadoEm = Date.now();
    n.acesso = { ligado: false, cod: "", ver: Object.assign({}, VER_PADRAO) };
    d.lista.push(n);
    await gravarClientes(env, d);
    return { id: n.id, novo: true };
}

/* Põe no cadastro de contatos (sugestões dos convidados dos eventos). Só acrescenta. */
export async function garantirContatos(env, pessoas) {
    var l = (await lerContatos(env.DADOS)) || [];
    if (juntarContatos(l, pessoas.map(function (p) { return { nome: p.nome, tel: p.tel, email: p.email }; }))) await env.DADOS.put("contatos", JSON.stringify(l));
}

/* 📣 Para as campanhas: quem está nos grupos escolhidos, uma vez só cada um, com os grupos dela */
export function doGrupo(lista, gs) {
    var q = {}; (gs || []).forEach(function (g) { q[g] = 1; });
    return lista.filter(function (p) { return p.gs.some(function (g) { return q[g]; }); });
}
