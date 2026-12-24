/* =========================================================
   🗺️ Rotas do dia (Farley, 24/dez/2026): "eu defino os chamados da Azul Marinho, ou de todos do dia,
   clico em rotas e vejo quais clientes eu tenho que ir no endereço deles, e já traça uma rota melhor".

   Uma página só (/rotas/) que junta, para cada dia, os lugares onde é preciso ir, de todas as empresas:
     💻 Informática, ⚡ Volt e 🛡️ Vigia  atendimentos da agenda de cada empresa (atend:agenda, atend:volt:agenda...) com endereço (o do atendimento ou o do cliente)
                     + chamados postos na rota pelo botão "🗺️ Rota do dia" do chamado
     🎉 Eventos      o local da festa no dia da festa
     📋 Rotina       tarefas agendadas (📅) ou com prazo no dia que têm 👥 cliente com endereço (só o administrador)
     ＋ Paradas      postas à mão na própria página: um cliente de qualquer empresa ou um endereço qualquer
   /rotas/?seg=<id> mostra só uma empresa (a parte de rotas de cada uma); sem ?seg, todas juntas.

   KV "DADOS" → rotas:dados
     { base:   { end, lat, lon }              ponto de partida (casa/escritório) quando o celular não diz onde está
       cidade: "Belo Horizonte, MG"           cidade padrão (endereço sem cidade procura nela)
       geo:    { "<endereço sem acento>": { lat, lon, q? } }   posição de cada endereço (achada uma vez pelo
               navegador no OpenStreetMap e guardada aqui; q = endereço corrigido à mão)
       dias:   { "AAAA-MM-DD": { extra: [ { id, tipo:"livre"|"cliente"|"chamado", ref, nome, end, seg, hora, obs,
                                            criadoPor, autor, em } ],
                                 feito: { "<id da parada>": { em, quem } },
                                 fora:  { "<id da parada>": 1 }      (tirada da rota deste dia; dá para voltar)
                                 ordem: [ "<id da parada>" ] } } }   (ordem feita à mão; vazia = melhor ordem)
   Endereços de clientes são dados particulares: ficam só no KV e só aparecem para quem entrou.
   ========================================================= */

import { ehParticular } from "./agenda.js";
import { EMPRESAS, EMP_IDS, chaves, paginaEmp } from "./atendimentos.js";

export var CH_ROTAS = "rotas:dados";
export var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
var ID_OK = /^[a-z0-9]{3,40}$/;
var PARADA_OK = /^[a-z]{1,3}-[a-z0-9-]{3,90}$/;
export var SEGS_OK = /^(informatica|eventos|sports|piscina|assinaturas|financeiro|automacao|casa|seguranca|outro)$/;
var MAX_EXTRA = 60, MAX_GEO = 3000, DIAS_GUARDA = 90;

function txt(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max); }
function linha(v, max) { return txt(v, max).replace(/\s+/g, " "); }
export function chaveEnd(e) { return String(e || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 160); }
export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
function maisDias(s, n) { var d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

async function ler(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}
export async function lerRotas(env) {
    var d = await ler(env, CH_ROTAS, null);
    if (!d || typeof d !== "object") d = {};
    if (!d.dias || typeof d.dias !== "object") d.dias = {};
    if (!d.geo || typeof d.geo !== "object") d.geo = {};
    if (!d.cidade) d.cidade = "Belo Horizonte, MG";
    return d;
}
export async function gravarRotas(env, d) {
    /* Dias antigos saem sozinhos (só o que foi posto à mão fica guardado aqui; o resto vem das outras páginas) */
    var limite = maisDias(hojeBR(), -DIAS_GUARDA);
    Object.keys(d.dias).forEach(function (k) { if (k < limite) delete d.dias[k]; });
    var gk = Object.keys(d.geo);
    if (gk.length > MAX_GEO) gk.slice(0, gk.length - MAX_GEO).forEach(function (k) { delete d.geo[k]; });
    await env.DADOS.put(CH_ROTAS, JSON.stringify(d));
}
export function diaDe(d, dia) {
    var x = d.dias[dia];
    if (!x || typeof x !== "object") x = d.dias[dia] = {};
    if (!Array.isArray(x.extra)) x.extra = [];
    if (!x.feito || typeof x.feito !== "object") x.feito = {};
    if (!x.fora || typeof x.fora !== "object") x.fora = {};
    if (!Array.isArray(x.ordem)) x.ordem = [];
    return x;
}
export function limparExtra(p) {
    p = p || {};
    var o = {
        tipo: /^(livre|cliente|chamado)$/.test(p.tipo || "") ? p.tipo : "livre",
        ref: /^([ca]:)?[a-z0-9]{3,40}$/.test(p.ref || "") ? p.ref : "",
        nome: linha(p.nome, 80),
        end: linha(p.end, 200),
        seg: SEGS_OK.test(p.seg || "") ? p.seg : "outro",
        hora: HORA_OK.test(p.hora || "") ? p.hora : "",
        obs: txt(p.obs, 500)
    };
    if (o.tipo !== "livre" && !o.ref) o.tipo = "livre";
    return o;
}
export function idOk(id) { return PARADA_OK.test(id || ""); }
export { ID_OK, HORA_OK, MAX_EXTRA };

function segEmp(emp) { return (EMPRESAS[emp] || EMPRESAS.informatica).seg; }
function idAt(a) { return a._emp && a._emp !== "informatica" ? "at-" + a._emp + "-" + a.id : "at-" + a.id; }
function endCliAtend(c) { return c ? [c.end, c.bairro, c.cidade].filter(Boolean).join(", ") : ""; }
function n4(n) { return String(n || "").padStart(4, "0"); }
function equipTxt(c) { var e = (c && c.equip) || {}; return [e.tipo, e.marca, e.modelo].filter(Boolean).join(" ") || "equipamento"; }

/* Tudo o que as paradas precisam, lido uma vez do KV */
export async function lerFontes(env, ehAdmin) {
    /* 💻 ⚡ 🛡️ Atendimentos das três empresas (mesmo sistema): cada registro ganha _emp (só aqui, não é gravado) */
    var f = { agenda: [], atCli: [], chamados: [], eventos: await ler(env, "eventos", []), tarefas: [], listas: [], clientes: [] };
    for (var i = 0; i < EMP_IDS.length; i++) {
        var K = chaves(EMP_IDS[i]);
        var lAg = await ler(env, K.AGENDA, []), lCl = await ler(env, K.CLIENTES, []), lCh = await ler(env, K.CHAMADOS, []), e = EMP_IDS[i];
        (Array.isArray(lAg) ? lAg : []).forEach(function (x) { if (x) f.agenda.push(Object.assign({}, x, { _emp: e })); });
        (Array.isArray(lCl) ? lCl : []).forEach(function (x) { if (x) f.atCli.push(Object.assign({}, x, { _emp: e })); });
        (Array.isArray(lCh) ? lCh : []).forEach(function (x) { if (x) f.chamados.push(Object.assign({}, x, { _emp: e })); });
    }
    var ag = await ler(env, "agenda:dados", {});
    f.tarefas = ag && Array.isArray(ag.tarefas) ? ag.tarefas : [];
    f.listas = ag && Array.isArray(ag.listas) ? ag.listas : [];
    if (ehAdmin) {
        var cl = await ler(env, "clientes:dados", {});
        f.clientes = cl && Array.isArray(cl.lista) ? cl.lista : [];
    }
    ["agenda", "atCli", "chamados", "eventos"].forEach(function (k) { if (!Array.isArray(f[k])) f[k] = []; });
    return f;
}

/* Um cliente pelo "ref" (c:<id> = 👥 Clientes; a:<id> = clientes dos Atendimentos) */
export function clienteDoRef(f, ref) {
    var m = /^([ca]):(.+)$/.exec(ref || "");
    if (!m) return null;
    if (m[1] === "a") { var a = f.atCli.filter(function (c) { return c.id === m[2]; })[0]; return a ? { nome: a.nome, end: endCliAtend(a), seg: segEmp(a._emp), tel: a.tel || "" } : null; }
    var c = f.clientes.filter(function (x) { return x.id === m[2]; })[0];
    return c ? { nome: c.nome, end: linha(c.end, 200), seg: SEGS_OK.test(c.seg || "") ? c.seg : "outro", tel: c.tel || "" } : null;
}

/* As paradas de um dia (sem a ordem: a página calcula a melhor) */
export function paradasDoDia(f, d, dia, ehAdmin, eu) {
    var x = diaDe(d, dia), r = [], vistos = {};
    var atCli = {}; f.atCli.forEach(function (c) { atCli[c.id] = c; });
    var chs = {}; f.chamados.forEach(function (c) { chs[c.id] = c; });

    /* 💻 Atendimentos agendados no dia */
    f.agenda.forEach(function (a) {
        if (!a || a.dia !== dia) return;
        var c = atCli[a.clienteId], k = chs[a.chamadoId], end = a.end || endCliAtend(c);
        if (k && k.onde !== "cliente") return;                      // na bancada ou remoto: não precisa ir
        if (!end && !k) return;                                     // sem endereço e sem chamado de visita
        if (k) vistos["ch-" + k.id] = 1;
        r.push({ id: idAt(a), fonte: "atendimento", seg: segEmp(a._emp), nome: (c && c.nome) || a.titulo || "Atendimento",
            sub: (a.titulo || "") + (k ? " · Chamado Nº " + n4(k.num) : ""), end: end, hora: a.ini || "", fim: a.fim || "",
            tel: (c && c.tel) || "", link: paginaEmp(a._emp) + "#agenda", feito: !!a.feito, auto: true });
    });

    /* 🎉 Dia da festa: o local */
    f.eventos.forEach(function (ev) {
        if (!ev || ev.data !== dia) return;
        var end = linha(ev.endereco || ev.local, 200);
        if (!end) return;
        var m = /(\d{1,2})\s*[:h]\s*(\d{2})?/.exec(ev.hora || "");
        r.push({ id: "ev-" + ev.id, fonte: "evento", seg: "eventos", nome: "Festa: " + linha(ev.titulo || ev.id, 80), sub: ev.local && ev.endereco ? linha(ev.local, 80) : "Local da festa",
            end: end, hora: m ? ("0" + m[1]).slice(-2) + ":" + (m[2] || "00") : "", link: "/admin/", auto: true });
    });

    /* 📋 Rotina: tarefa no dia com 🗺️ endereço próprio ou com 👥 cliente que tem endereço (os Clientes só o administrador vê).
       Tarefa com endereço e sem dia marcado entra na rota de hoje até ser feita ("fazer no meio do percurso").
       A operadora vê as dela e as dos dois (nunca as particulares do Farley). */
    var cli = {}; f.clientes.forEach(function (c) { cli[c.id] = c; });
    var segIds = /^(informatica|eventos|sports|piscina|assinaturas|automacao|casa|seguranca)$/, hj = hojeBR();
    f.tarefas.forEach(function (t) {
        if (!t || t.naoFez) return;
        if (!ehAdmin && (ehParticular(t, f.listas) || (t.resp !== eu && t.resp !== "ambos"))) return;
        var c = t.cliId ? cli[t.cliId] : null;
        var end = t.end && t.rota !== false ? linha(t.end, 200) : c && c.end ? linha(c.end, 200) : "";
        if (!end) return;
        var diaT = t.ag ? t.ag.dia : t.prazo, semDia = !diaT;
        if (semDia ? !(t.end && dia === hj && !t.feito) : diaT !== dia) return;
        var seg = segIds.test(t.lista || "") ? t.lista : c && SEGS_OK.test(c.seg || "") ? c.seg : "outro";
        r.push({ id: "tf-" + t.id, fonte: "tarefa", seg: seg, nome: c ? c.nome : t.t, sub: (c ? t.t : "📋 Tarefa") + (semDia ? " · sem dia marcado" : ""), end: end,
            hora: semDia ? "" : (t.ag ? t.ag.ini : t.prazoHora) || "", tel: (c && c.tel) || "", link: "/agenda/#tarefas", feito: !!t.feito, auto: true });
    });

    /* ＋ Postas à mão (e chamados postos pelo botão do chamado) */
    x.extra.forEach(function (p) {
        var nome = p.nome, end = p.end, seg = p.seg, tel = "", sub = p.obs || "", link = "";
        if (p.tipo === "chamado") {
            if (vistos["ch-" + p.ref]) return;                        // já está na rota pela agenda
            var k = chs[p.ref];
            if (!k) return;
            var c = atCli[k.clienteId];
            nome = (c && c.nome) || nome; end = endCliAtend(c) || end; tel = (c && c.tel) || "";
            sub = "Chamado Nº " + n4(k.num) + " · " + equipTxt(k) + (p.obs ? " · " + p.obs : ""); seg = segEmp(k._emp); link = paginaEmp(k._emp) + "#ch-" + k.id;
        } else if (p.tipo === "cliente") {
            if (/^c:/.test(p.ref) && !ehAdmin) return;
            var cc = clienteDoRef(f, p.ref);
            if (cc) { nome = cc.nome || nome; end = cc.end || end; tel = cc.tel; }
            var ac = /^a:/.test(p.ref) && f.atCli.filter(function (y) { return "a:" + y.id === p.ref; })[0];
            link = /^a:/.test(p.ref) ? paginaEmp(ac && ac._emp) + "#clientes" : "/clientes/";
        }
        r.push({ id: "x-" + p.id, fonte: "extra", tipo: p.tipo, seg: seg, nome: nome || "Parada", sub: sub, end: end, hora: p.hora || "",
            tel: tel, link: link, extra: true, criadoPor: p.criadoPor, autor: p.autor || "" });
    });

    r.forEach(function (p) {
        if (x.feito[p.id]) { p.feito = true; p.feitoQuem = x.feito[p.id].quem || ""; }
        if (x.fora[p.id]) p.fora = true;
        var g = d.geo[chaveEnd(p.end)];
        if (g && isFinite(g.lat) && isFinite(g.lon)) { p.lat = g.lat; p.lon = g.lon; if (g.q) p.q = g.q; }
        if (!ehAdmin) delete p.tel;
    });
    return r;
}

/* Quantas paradas em cada um dos próximos dias (para os botões de dia) */
export function contarDias(f, d, de, n, ehAdmin, eu) {
    var r = {};
    for (var i = 0; i < n; i++) {
        var dia = maisDias(de, i), l = paradasDoDia(f, d, dia, ehAdmin, eu).filter(function (p) { return !p.fora; });
        if (l.length) r[dia] = { n: l.length, segs: l.map(function (p) { return p.seg; }).filter(function (s, j, a) { return a.indexOf(s) === j; }) };
    }
    return r;
}

/* Clientes de todas as empresas para "＋ Pôr na rota" (nome, endereço, empresa) */
export function clientesParaRota(f, ehAdmin) {
    var r = f.atCli.map(function (c) { return { ref: "a:" + c.id, nome: c.nome, end: endCliAtend(c), seg: segEmp(c._emp) }; });
    if (ehAdmin) f.clientes.forEach(function (c) { r.push({ ref: "c:" + c.id, nome: c.nome, end: linha(c.end, 200), seg: SEGS_OK.test(c.seg || "") ? c.seg : "outro" }); });
    /* Mesmo nome e endereço nos dois cadastros: fica um só */
    var vistos = {};
    return r.filter(function (c) { var k = chaveEnd(c.nome) + "|" + chaveEnd(c.end); if (!c.nome || vistos[k]) return false; vistos[k] = 1; return true; })
        .sort(function (a, b) { return chaveEnd(a.nome).localeCompare(chaveEnd(b.nome)); });
}
