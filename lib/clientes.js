/* =========================================================
   👥 Clientes (Farley, 22/dez/2026) — área do cliente dentro do site (só o administrador).
   "Quando eu finalizar todas essas tarefas, eu vou fechar essa tarefa e não vai ter um histórico
    do que eu já fiz para o Roma."

   KV "DADOS":
     clientes:dados  { lista: [ { id, nome, tel, email, doc, end, nota, seg (segmento principal: informatica, eventos...), segs (todos os segmentos),
                                  criadoEm, editadoEm,
                                  acesso: { ligado (false = o link não abre), cod (código do link),
                                            ver: { passos, datas, tempo, precos, pendentes } } } ] }
     clientes:hist   { "<id do cliente>": [ { id, em (ms), tipo, tid (id da tarefa), t (título da tarefa na hora),
                                              p (texto do passo), seg (segundos do ▶ Começar), v (valor), min (tempo gasto
                                              que o Farley anotou), x (texto), antes (já estava feito quando ligou), quem } ] }
         tipos: "criada" · "ligada" · "passo" · "feita" · "naoFez" · "tempo" · "pago" · "apagada" · "nota"
                · "status" (🚦 de → para, com dur = quanto tempo ficou no status anterior, em ms)

   A tarefa da agenda (agenda:dados) ganha o campo cliId. O histórico é escrito pelo /api/agenda sozinho
   (registrar), comparando as tarefas antes e depois de cada mudança. Por isso o histórico fica mesmo
   depois que a tarefa é concluída, repete ou é apagada.

   🔗 Acesso do cliente: link /cliente/#<cod> (sem senha, como o /acesso/ das assinaturas).
   Começa DESLIGADO. Só abre com acesso.ligado = true, e mostra só o que estiver marcado em "ver"
   (preços escondidos por padrão). Trocar o link desliga o antigo.
   ========================================================= */

import { statusDe } from "./agenda.js";

export var CH_CLI = "clientes:dados";
export var CH_HIST = "clientes:hist";
var ID_OK = /^[a-z0-9]{3,40}$/;
var MAX_CLI = 2000, MAX_HIST = 3000;
export var VER_PADRAO = { passos: true, datas: true, tempo: false, precos: false, pendentes: true, projetos: false, equip: false, fotos: false };

function txt(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max); }
function linha(v, max) { return txt(v, max).replace(/\s+/g, " "); }
export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function novoCod() {
    var b = new Uint8Array(24); crypto.getRandomValues(b);
    return Array.from(b, function (x) { return (x % 36).toString(36); }).join("");
}
export function chave(x) { return String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }

async function ler(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}
export async function lerClientes(env) {
    var d = await ler(env, CH_CLI, null);
    if (!d || typeof d !== "object" || !Array.isArray(d.lista)) d = { lista: [] };
    return d;
}
export async function gravarClientes(env, d) { await env.DADOS.put(CH_CLI, JSON.stringify(d)); }
export async function lerHist(env) {
    var h = await ler(env, CH_HIST, {});
    return h && typeof h === "object" && !Array.isArray(h) ? h : {};
}
export async function gravarHist(env, h) { await env.DADOS.put(CH_HIST, JSON.stringify(h)); }

/* O que vem da página, conferido (id, datas e acesso são do servidor) */
/* Celular brasileiro (DDD + 9 + 8 números, com ou sem 55): quase sempre é WhatsApp */
export function ehCelular(t) { var d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.slice(0, 2) === "55") d = d.slice(2); return d.length === 11 && d[2] === "9"; }
export function limparCliente(c) {
    c = c || {};
    var o = {
        nome: linha(c.nome, 80),
        tel: String(c.tel || "").replace(/\D/g, "").slice(0, 15),
        email: linha(c.email, 120).toLowerCase(),
        doc: linha(c.doc, 30),
        end: linha(c.end, 160),
        nota: txt(c.nota, 3000),
        seg: ID_OK.test(c.seg || "") ? c.seg : "informatica"
    };
    /* 🏷 Vários segmentos (23/dez/2026): segs = todos os segmentos do cliente; seg = o primeiro (o principal, usado na nova tarefa).
       Cliente antigo (só seg) continua com o segmento que tinha. */
    var ss = (Array.isArray(c.segs) && c.segs.length ? c.segs : [o.seg]).filter(function (x, i, a) { return ID_OK.test(x || "") && a.indexOf(x) === i; }).slice(0, 12);
    if (!ss.length) ss = [o.seg];
    o.seg = ss[0]; o.segs = ss;
    if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) o.email = "";
    /* 📲 O telefone é WhatsApp? (o Farley marca; sem marcar, celular com 9 conta como WhatsApp) */
    if (o.tel) o.wa = typeof c.wa === "boolean" ? c.wa : ehCelular(o.tel);
    ["tel", "email", "doc", "end", "nota"].forEach(function (k) { if (!o[k]) delete o[k]; });
    if (!o.tel) delete o.wa;
    /* 🏢 Empresa (22/dez/2026): pessoa (pf) ou empresa (pj); empresa tem responsáveis, cada um com nome, cargo e telefone (WhatsApp?) */
    if (c.tipo === "pj") {
        o.tipo = "pj";
        var rs = (Array.isArray(c.resp) ? c.resp : []).slice(0, 10).map(function (r) {
            r = r || {};
            var x = { nome: linha(r.nome, 60), cargo: linha(r.cargo, 40), tel: String(r.tel || "").replace(/\D/g, "").slice(0, 15) };
            if (x.tel) x.wa = typeof r.wa === "boolean" ? r.wa : ehCelular(x.tel);
            /* O que pode pedir: todos os serviços (padrão) ou só alguns (lista escrita por ele, ex.: "Impressora, Suporte") */
            var so = linha(r.so, 200);
            if (r.pode === "alguns" && so) { x.pode = "alguns"; x.so = so; }
            if (!x.cargo) delete x.cargo; if (!x.tel) delete x.tel;
            return x;
        }).filter(function (r) { return r.nome || r.tel; });
        if (rs.length) o.resp = rs;
    }
    return o;
}
export function limparVer(v) {
    var o = {};
    Object.keys(VER_PADRAO).forEach(function (k) { o[k] = v && typeof v[k] === "boolean" ? v[k] : VER_PADRAO[k]; });
    return o;
}
export function podeCriar(d) { return d.lista.length < MAX_CLI; }

/* ---------------- Histórico automático (chamado pelo /api/agenda) ---------------- */
function nomeSt(id) { var s = statusDe(id); return s ? s.i + " " + s.n : ""; }
function passosDe(t) {
    var m = {};
    (t.sub || []).forEach(function (s, i) { var k = chave(s.t) || "#" + i; if (!m[k]) m[k] = { t: s.t, f: !!s.f, pg: s.pg || "", v: s.v || 0 }; });
    return m;
}
function foto1(t) {
    return { cli: t.cliId, t: t.t, feito: !!t.feito, naoFez: !!t.naoFez, st: t.st || "", stDesde: t.stDesde || 0, stPara: t.stPara || "", stDe: t.stDe || "", seg: (t.tempo && t.tempo.seg) || 0, pg: (t.pag && t.pag.pg) || "", v: (t.pag && t.pag.v) || 0,
        it: ((t.pag && t.pag.itens) || []).map(function (i) { return i.d; }).filter(Boolean).join(" + "), passos: passosDe(t) };
}
/* Fotografia das tarefas antes da mudança (as sem cliente só com o id, para saber quando ganham um) */
export function fotoCli(tarefas) {
    var f = {};
    (tarefas || []).forEach(function (t) { if (t && t.id) f[t.id] = ID_OK.test(t.cliId || "") ? foto1(t) : { cli: "" }; });
    return f;
}
/* Compara antes e depois e devolve os eventos novos e os que devem sair (desfez um passo, desfez "concluída"...) */
export function diferencas(antes, tarefas, agora, quem, acao) {
    var novos = [], tirar = [];
    function ev(cli, o) { novos.push(Object.assign({ cli: cli, id: novoId(), em: agora, quem: quem || "" }, o)); }
    var vistos = {};
    (tarefas || []).forEach(function (t) {
        if (!t || !t.id) return;
        var cli = ID_OK.test(t.cliId || "") ? t.cliId : "";
        var a = antes[t.id];
        if (!cli) return;
        vistos[t.id] = 1;
        var d = foto1(t), base = { tid: t.id, t: t.t };
        if (t.pedPor) base.ped = String(t.pedPor).slice(0, 60);      /* 🏢 quem da empresa pediu */
        if (!a || a.cli !== cli) {
            /* Tarefa nova com cliente (a próxima de uma que repete não conta: é a mesma tarefa) */
            if (!a && (acao === "feito" || acao === "status")) return;
            ev(cli, Object.assign({ tipo: a ? "ligada" : "criada" }, base));
            if (d.st) ev(cli, Object.assign({ tipo: "status", para: nomeSt(d.st) }, base));
            /* O que já estava feito quando ligou ao cliente também entra (marcado "antes") */
            Object.keys(d.passos).forEach(function (k) { if (d.passos[k].f) ev(cli, Object.assign({ tipo: "passo", p: d.passos[k].t, antes: true }, base)); });
            if (d.seg) ev(cli, Object.assign({ tipo: "tempo", seg: d.seg, antes: true }, base));
            if (d.feito) ev(cli, Object.assign({ tipo: d.naoFez ? "naoFez" : "feita", antes: true }, base));
            return;
        }
        Object.keys(d.passos).forEach(function (k) {
            var pa = a.passos[k], pd = d.passos[k];
            if (pd.f && !(pa && pa.f)) ev(cli, Object.assign({ tipo: "passo", p: pd.t }, base));
            if (pd.pg && !(pa && pa.pg)) ev(cli, Object.assign({ tipo: "pago", p: pd.t, v: pd.v }, base));
        });
        Object.keys(a.passos).forEach(function (k) {
            var pa = a.passos[k], pd = d.passos[k];
            if (pa.f && pd && !pd.f) tirar.push({ cli: cli, tid: t.id, tipo: "passo", p: pa.t });
            if (pa.pg && pd && !pd.pg) tirar.push({ cli: cli, tid: t.id, tipo: "pago", p: pa.t });
        });
        /* 🚦 Trocou o status: conclui esta e outra nasce com o novo (a nova não conta como "criada") */
        if (d.feito && !a.feito && d.stPara) ev(cli, Object.assign({ tipo: "status", de: nomeSt(a.st), para: nomeSt(d.stPara), dur: a.stDesde ? agora - a.stDesde : 0 }, base));
        else if (d.feito && !a.feito) ev(cli, Object.assign({ tipo: d.naoFez ? "naoFez" : "feita" }, base));
        if (!d.feito && a.feito) tirar.push({ cli: cli, tid: t.id, tipo: a.stPara ? "status" : a.naoFez ? "naoFez" : "feita" });
        if (!d.feito && !a.feito && d.st !== a.st && d.st) ev(cli, Object.assign({ tipo: "status", de: nomeSt(a.st), para: nomeSt(d.st), dur: a.stDesde ? agora - a.stDesde : 0 }, base));
        if (d.seg > a.seg) ev(cli, Object.assign({ tipo: "tempo", seg: d.seg - a.seg }, base));
        if (d.pg && !a.pg) ev(cli, Object.assign({ tipo: "pago", v: d.v, p: d.it }, base));
        if (!d.pg && a.pg) tirar.push({ cli: cli, tid: t.id, tipo: "pago", p: a.it || "" });
    });
    /* Tarefa com cliente que sumiu (apagada): o histórico fica, com um aviso */
    Object.keys(antes).forEach(function (id) {
        var a = antes[id];
        if (vistos[id] || !a.cli) return;
        if (a.stDe && acao === "feito") return;     /* ↩ desfez a troca de status: a tarefa nova sai sem aviso */
        if (!(tarefas || []).some(function (t) { return t && t.id === id; })) ev(a.cli, { tipo: "apagada", tid: id, t: a.t });
        else tirar.push({ cli: a.cli, tid: id, tipo: "desligada" });   /* tirou o cliente da tarefa: fica o que já aconteceu */
    });
    return { novos: novos, tirar: tirar.filter(function (x) { return x.tipo !== "desligada"; }) };
}
export function aplicar(h, dif) {
    var mudou = false;
    dif.tirar.forEach(function (x) {
        var l = h[x.cli]; if (!l) return;
        for (var i = l.length - 1; i >= 0; i--) {
            var e = l[i];
            if (e.tid === x.tid && e.tipo === x.tipo && !e.antes && (x.p === undefined || chave(e.p) === chave(x.p))) { l.splice(i, 1); mudou = true; break; }
        }
    });
    dif.novos.forEach(function (e) {
        var cli = e.cli; delete e.cli;
        if (e.t) e.t = String(e.t).slice(0, 200);
        if (e.p) e.p = String(e.p).slice(0, 120);
        if (!e.p) delete e.p; if (!e.seg) delete e.seg; if (!e.de) delete e.de; if (!e.dur) delete e.dur; if (!e.para) delete e.para; if (!e.v) delete e.v; if (!e.antes) delete e.antes;
        var l = h[cli] = h[cli] || [];
        l.push(e);
        if (l.length > MAX_HIST) l.splice(0, l.length - MAX_HIST);
        mudou = true;
    });
    return mudou;
}
/* Usado pelo /api/agenda depois de gravar: escreve no KV só se mudou alguma coisa (erro aqui nunca atrapalha a agenda) */
export async function registrar(env, antes, tarefas, agora, quem, acao) {
    try {
        var dif = diferencas(antes || {}, tarefas, agora, quem, acao);
        if (!dif.novos.length && !dif.tirar.length) return false;
        var h = await lerHist(env);
        if (aplicar(h, dif)) { await gravarHist(env, h); return true; }
    } catch (e) {}
    return false;
}

/* ---------------- Visão do cliente ---------------- */
/* Painel: números do cliente juntando o histórico e as tarefas de agora */
export function resumo(hist, tarefas) {
    var r = { abertas: 0, feitas: 0, passos: 0, seg: 0, minPassos: 0, recebido: 0, aReceber: 0, ultima: 0 };
    (hist || []).forEach(function (e) {
        if (e.tipo === "feita" || (e.tipo === "status" && /Finalizado$/.test(e.para || ""))) r.feitas++;
        if (e.tipo === "passo") r.passos++;
        if (e.tipo === "tempo") r.seg += e.seg || 0;
        if (e.min) r.minPassos += e.min;
        if (e.tipo === "pago") r.recebido += e.v || 0;
        if (e.tipo !== "nota" && e.em > r.ultima) r.ultima = e.em;
    });
    (tarefas || []).forEach(function (t) {
        if (!t.feito) r.abertas++;
        var pag = t.pag || {};
        if (pag.tipo === "pagar") return;
        if (pag.v && !pag.pg) r.aReceber += pag.v;
        (t.sub || []).forEach(function (s) { if (s.v && !s.pg) r.aReceber += s.v; });
        if (t.tempo && t.tempo.rodando) r.rodando = true;
    });
    r.recebido = Math.round(r.recebido * 100) / 100; r.aReceber = Math.round(r.aReceber * 100) / 100;
    return r;
}

/* O que o cliente vê pelo link (só o que o Farley liberou; nada de quem fez, preços se não liberou, anotações) */
/* 🗂️ O que o cliente vê do espaço dele (27/dez/2026), só o que o Farley marcou: projetos, equipamentos (sem IP, série
   nem quem usa) e fotos (nunca as da rede interna). Anotações da rede nunca aparecem. */
export function espacoCliente(c, esp) {
    var ver = limparVer(c.acesso && c.acesso.ver), o = {};
    esp = esp || {};
    if (ver.projetos) o.projetos = (esp.projetos || []).map(function (p) { return { nome: p.nome, st: p.st, desc: p.desc || "" }; });
    if (ver.equip) o.equip = (esp.equip || []).map(function (q) { return { tipo: q.tipo || "", marca: q.marca || "", modelo: q.modelo || "", local: q.local || "", qtd: q.qtd || 1 }; });
    if (ver.fotos) o.fotos = (esp.fotos || []).filter(fotoDoCliente).map(function (f) { return { id: f.id, leg: f.leg || "", cat: f.cat }; });
    return o;
}
export function fotoDoCliente(f) { return f && f.cat !== "rede"; }
export function visaoCliente(c, hist, tarefas) {
    var ver = limparVer(c.acesso && c.acesso.ver);
    var o = { nome: String(c.nome || "").split(" ")[0], ver: ver, feito: [], pendentes: [] };
    var porTarefa = {};
    (hist || []).forEach(function (e) {
        if (e.tipo === "nota" || e.tipo === "apagada" || e.tipo === "ligada" || e.tipo === "criada") return;
        if (e.tipo === "pago" && !ver.precos) return;
        if (e.tipo === "passo" && !ver.passos) return;
        if (e.tipo === "tempo" && !ver.tempo) return;
        var g = porTarefa[e.tid] = porTarefa[e.tid] || { t: e.t, itens: [], ult: 0 };
        g.t = e.t || g.t;
        var it = { tipo: e.tipo };
        if (ver.datas) it.em = e.em;
        if (e.p) it.p = e.p;
        if (e.tipo === "status") it.para = e.para || "";
        if (e.tipo === "tempo") it.min = Math.max(1, Math.round((e.seg || 0) / 60));
        if (e.min && ver.tempo) it.gasto = e.min;
        if (e.tipo === "pago") it.v = e.v || 0;
        g.itens.push(it);
        if (e.em > g.ult) g.ult = e.em;
    });
    o.feito = Object.keys(porTarefa).map(function (k) { return porTarefa[k]; })
        .sort(function (a, b) { return b.ult - a.ult; })
        .map(function (g) { if (!ver.datas) delete g.ult; return g; });
    if (ver.pendentes) {
        o.pendentes = (tarefas || []).filter(function (t) { return !t.feito; }).map(function (t) {
            var sp = statusDe(t.st);
            var p = { t: t.t, st: sp ? sp.i + " " + sp.n : "", passos: ver.passos ? (t.sub || []).filter(function (s) { return !s.f; }).map(function (s) { return s.t; }) : [] };
            if (ver.datas && (t.prazo || (t.ag && t.ag.dia))) p.dia = t.ag && t.ag.dia || t.prazo;
            return p;
        });
    }
    return o;
}

/* ---------------- 🗂️ Espaço do cliente (22/dez/2026) ----------------
   "Esse espaço do cliente eu posso colocar projetos deles, foto deles, fotos das especificações da rede interna
    do cliente, equipamentos do cliente, fazer inventário do cliente."
   KV clientes:espaco:<id> = { projetos: [ { id, nome, desc, st: "ideia"|"andamento"|"pausado"|"feito", em } ],
                               equip: [ { id, tipo, marca, modelo, serie, local, ip, user (usuário/quem usa), obs, em } ],
                               rede: { txt (provedor, IPs, roteador, Wi-Fi...; senha fica no Kaspersky), em },
                               fotos: [ { id, cat: "geral"|"rede"|"equip"|"projeto", leg, tipo, em, tam } ] }
   Foto: KV cli:foto:<id> (binário, já reduzida no aparelho), aberta por /api/clientes-foto?f=<id> (só o Farley).
   Tarefas sem data do cliente são tarefas normais da agenda (cliId, sem dia): aparecem em ⏳ Pendente. */
export function chaveEspaco(id) { return "clientes:espaco:" + id; }
export function chaveFoto(fid) { return "cli:foto:" + fid; }
export var MAX_FOTOS = 300;
export async function lerEspaco(env, id) {
    var e = await ler(env, chaveEspaco(id), null);
    if (!e || typeof e !== "object") e = {};
    ["projetos", "equip", "fotos"].forEach(function (k) { if (!Array.isArray(e[k])) e[k] = []; });
    if (!e.rede || typeof e.rede !== "object") e.rede = { txt: "" };
    return e;
}
export async function gravarEspaco(env, id, e) { await env.DADOS.put(chaveEspaco(id), JSON.stringify(e)); }
var ST_PROJ = /^(ideia|andamento|pausado|feito)$/, CAT_FOTO = /^(geral|rede|equip|projeto)$/;
export function limparProjeto(p) {
    p = p || {};
    var o = { id: ID_OK.test(p.id || "") ? p.id : novoId(), nome: linha(p.nome, 100), desc: txt(p.desc, 3000), st: ST_PROJ.test(p.st || "") ? p.st : "andamento" };
    if (!o.desc) delete o.desc;
    return o;
}
export function limparEquip(q) {
    q = q || {};
    var o = { id: ID_OK.test(q.id || "") ? q.id : novoId() };
    [["tipo", 40], ["marca", 40], ["modelo", 60], ["serie", 60], ["local", 60], ["ip", 60], ["user", 60]].forEach(function (k) { var v = linha(q[k[0]], k[1]); if (v) o[k[0]] = v; });
    var ob = txt(q.obs, 1000); if (ob) o.obs = ob;
    var qt = parseInt(q.qtd, 10); if (qt > 1) o.qtd = Math.min(qt, 9999);
    return o;
}
export function catFoto(c) { return CAT_FOTO.test(c || "") ? c : "geral"; }
