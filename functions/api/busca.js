/* =========================================================
   /api/busca?q=… — 🔎 Busca geral do site (Farley, 26/dez/2026: "Todo lugar que puder colocar uma pesquisa, você coloca;
   à medida que eu vou alimentando o site, fica muito difícil usar sem as pesquisas").
   Precisa do login do site. Procura, sem acento e em qualquer ordem das palavras (igual a assets/js/busca.js):
     📋 tarefas da agenda (título, anotação, etiquetas, passos, grupo e subcategoria) e os grupos/subcategorias
     🎉 eventos · e, só o administrador: 👥 clientes, 🎯 metas e compras do mês, 🏦 empréstimos, 💰 lançamentos do caixa,
     🤖 cartões da Automação (só o nome e o "para que serve", nunca o conteúdo).
   Tarefa 🔒 particular do Farley não aparece para o operador. Devolve no máximo 60 resultados, com o link de cada um.
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import { lerDados, ehParticular } from "../../lib/agenda.js";

function norm(t) {
    if (Array.isArray(t)) t = t.join(" ");
    return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9@.]+/g, " ").replace(/\s+/g, " ").trim();
}
var PARADAS = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, em: 1, na: 1, no: 1, para: 1, pra: 1, com: 1 };
function palavras(q) { var l = norm(q).split(" ").filter(Boolean), sem = l.filter(function (w) { return !PARADAS[w]; }); return sem.length ? sem : l; }
function soNum(t) { return String(t || "").replace(/\D/g, ""); }
async function ler(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}

export async function onRequestGet(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var admin = acesso.papel !== "operador", eu = admin ? "admin" : String(acesso.uid || "");
    var q = String(url.searchParams.get("q") || "").slice(0, 80), ws = palavras(q), num = soNum(q);
    if (!ws.length) return json({ q: q, itens: [] });
    var r = [];
    /* pontos: título que contém tudo vale mais que só no resto do texto */
    function achou(titulo, resto) {
        var nt = norm(titulo), nr = nt + " " + norm(resto);
        if (!ws.every(function (w) { return nr.indexOf(w) >= 0; }) && !(num.length >= 4 && soNum(resto).indexOf(num) >= 0)) return 0;
        return ws.every(function (w) { return nt.indexOf(w) >= 0; }) ? 2 : 1;
    }
    function por(tipo, ic, titulo, sub, link, p, extra) { if (p) r.push(Object.assign({ tipo: tipo, ic: ic, t: String(titulo || "").slice(0, 140), sub: String(sub || "").slice(0, 140), link: link, p: p }, extra || {})); }

    /* 📋 Tarefas e grupos */
    try {
        var d = await lerDados(env), L = {};
        d.listas.forEach(function (l) {
            L[l.id] = l;
            if (l.particular && !admin) return;
            por("grupo", l.icone || "📋", l.nome, "Grupo da agenda", "/agenda/#tarefas", achou(l.nome, ""), { grupo: l.id });
            (l.subs || []).forEach(function (s) { por("grupo", "🗂️", l.nome + " › " + s.nome, "Subcategoria", "/agenda/#tarefas", achou(s.nome, l.nome), { grupo: l.id }); });
        });
        d.tarefas.forEach(function (t) {
            if (!t || t.oculta) return;
            if (!admin && ehParticular(t, d.listas)) return;
            var l = L[t.lista] || {}, sb = (l.subs || []).filter(function (x) { return x.id === t.subcat; })[0];
            var onde = (l.icone ? l.icone + " " : "") + (l.nome || "Geral") + (sb ? " › " + sb.nome : "");
            var outras = (t.outras || []).map(function (o) { var lo = L[o.lista] || {}, so = (lo.subs || []).filter(function (x) { return x.id === o.subcat; })[0]; return (lo.nome || "") + (so ? " " + so.nome : ""); }).join(" ");
            var resto = [t.nota, (t.tags || []).join(" "), (t.sub || []).map(function (s) { return s.t + " " + (s.cli || ""); }).join(" "), onde, outras, t.local, t.end, t.pag && t.pag.cli, t.pag && t.pag.tel].join(" ");
            var dia = t.ag ? t.ag.dia : t.prazo || "";
            por("tarefa", t.feito ? "✅" : "📋", t.t, onde + (dia ? " · " + dia.slice(8) + "/" + dia.slice(5, 7) : "") + (t.feito ? " · concluída" : ""), "/agenda/?tf=" + encodeURIComponent(t.id) + "#tarefas", achou(t.t, resto), { feito: !!t.feito });
        });
    } catch (e) {}

    /* 🎉 Eventos */
    try {
        var evs = await ler(env, "eventos", []);
        (Array.isArray(evs) ? evs : []).forEach(function (ev) {
            if (!ev || !ev.id) return;
            por("evento", "🎉", ev.titulo || ev.nome || "Evento", (ev.data ? ev.data.split("-").reverse().join("/") : "") + (ev.local ? " · " + ev.local : ""), "/eventos/evento.html?id=" + encodeURIComponent(ev.id), achou(ev.titulo || ev.nome, [ev.local, ev.tema, ev.aniversariante].join(" ")));
        });
    } catch (e) {}

    if (admin) {
        /* 👥 Clientes */
        try {
            var cl = await ler(env, "clientes:dados", { lista: [] });
            ((cl && cl.lista) || []).forEach(function (c) {
                por("cliente", "👥", c.nome, [c.tel, c.end && (typeof c.end === "string" ? c.end : [c.end.bairro, c.end.cidade].join(" "))].filter(Boolean).join(" · "), "/clientes/#c=" + encodeURIComponent(c.id),
                    achou(c.nome, [c.tel, c.email, c.doc, typeof c.end === "string" ? c.end : JSON.stringify(c.end || ""), c.nota].join(" ")));
            });
        } catch (e) {}
        /* 🎯 Metas, compras e 🏦 empréstimos */
        try {
            var fin = await ler(env, "fin:config", {});
            (fin.metas || []).forEach(function (m) {
                por("meta", m.ic || "🎯", m.nome, "Meta do Financeiro" + (m.feita ? " · concluída" : "") + (m.alvo ? " · R$ " + Number(m.alvo).toFixed(2).replace(".", ",") : ""), "/financeiro/#metas",
                    achou(m.nome, [m.obs, (m.itens || []).map(function (i) { return i.nome; }).join(" "), "meta"].join(" ")));
            });
            (fin.compras || []).forEach(function (c) { por("compra", "🛒", c.nome, "Compras do mês" + (c.comprado ? " · comprado" : ""), "/financeiro/#metas", achou(c.nome, c.obs)); });
            (fin.emprestimos || []).forEach(function (e) { por("emprestimo", "🏦", e.nome || e.credor, "Empréstimo" + (e.quitado ? " · quitado" : ""), "/financeiro/#emprest", achou(e.nome || e.credor, [e.credor, e.obs].join(" "))); });
        } catch (e) {}
        /* 💰 Lançamentos do caixa (os 2.000 mais novos) */
        try {
            var cx = await ler(env, "caixa:geral", { lanc: [] });
            ((cx && cx.lanc) || []).slice(-2000).forEach(function (l) {
                var v = "R$ " + Number(l.v || 0).toFixed(2).replace(".", ",");
                por("lancamento", l.tipo === "entrada" ? "💵" : "💸", l.desc || l.cli || "Lançamento", v + (l.dia ? " · " + String(l.dia).split("-").reverse().join("/") : "") + (l.pago === false ? " · em aberto" : ""), "/financeiro/#lanc",
                    achou(l.desc || l.cli, [l.cli, l.obs, l.cat, l.sub, String(l.v || "")].join(" ")));
            });
        } catch (e) {}
        /* 🤖 Automação: só o nome do cartão e para que serve */
        try {
            var au = await ler(env, "automacao:dados", {});
            ((au && au.servicos) || (au && au.cartoes) || []).forEach(function (c) { if (c && c.nome) por("automacao", "🤖", c.nome, "Automação da casa", "/automacao/", achou(c.nome, c.serve || c.para || "")); });
        } catch (e) {}
    }
    r.sort(function (a, b) { return b.p - a.p || (a.feito ? 1 : 0) - (b.feito ? 1 : 0); });
    return json({ q: q, total: r.length, itens: r.slice(0, 60).map(function (x) { delete x.p; return x; }) });
}
