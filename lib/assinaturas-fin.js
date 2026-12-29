/* =========================================================
   📺 ↔ 💰 Assinaturas sincronizadas com o Financeiro (Farley, 29/dez/2026):
   "deveria ter aquelas mesmas opções que a gente definiu ontem no financeiro... e também puxar ele de alguma
    transação que já foi feita pelos bancos... deveria estar tudo sincronizado"
   "automaticamente eles já vão estar inseridos nas classificações... de assinatura e Netflix... subcategorias quer
    dizer o nome"   "Você já cria essas subcategorias, já deixa eles pré-lançados lá... sempre preserva a
    classificação de subcategoria Netflix"

   1) 📂 Classificação: categoria de ENTRADA "Assinaturas" e de SAÍDA "Custo das assinaturas" (lib/fin-config.js), cada uma
      com uma subcategoria por assinatura (o nome dela; as contas do Office 365 ficam todas em "Office 365").
      Entram nela: o que as pessoas pagam (abaixo), as contas a pagar de cada serviço (ass:, lib/assinaturas-custo.js) e o que
      veio do banco com o nome do serviço na descrição (ex.: "NETFLIX.COM"), só se ainda não tinha categoria.
   2) ⏳ Pré-lançado: cada pessoa que deve vira uma CONTA A RECEBER no caixa geral (lib/caixa.js):
        origem "asr:<ano>:<assinatura>:<pessoa>" (anual, dia 10/01) ou "asr:<ano>:<assinatura>:<pessoa>:<mês 0-11>" (mensal, dia 10)
        pago:false, empresa Assinaturas, Assinaturas › <nome>, semAuto (o 🔄 Puxar do banco NÃO liga sozinho: várias pessoas
        pagam o mesmo valor; quem liga é ele, pelo 🔗 do Financeiro ou pelo 💵 Pagar agora da página).
      Só dos anos de dados.caixaDesde (2027) em diante, até o ano que vem.
      Pagou (✓ Recebi, ou 🔗 vinculou ao banco no Financeiro): na próxima sincronização vira pagamento da pessoa
      (membro.pags[].lanc = o lançamento) e a origem passa a "asp:…"; o que faltar vira outra conta a receber.
   3) 💵 Pagar agora (página da assinatura): o pagamento vira um lançamento de entrada com as mesmas opções do Financeiro
      (onde está o dinheiro, para quem, categoria e subcategoria, forma) ou é ligado a um movimento que já veio do banco
      (o movimento ganha a classificação; o dinheiro conta uma vez só). origem "asp:<ano>:<assinatura>:<pessoa>:<n>".
   O que tem lançamento (pags[].lanc, membro.mlanc[mês]) sai da soma "Assinaturas recebidas no mês" (lib/caixa.js) e
   quem tem conta a receber sai do "Assinaturas: …" em aberto (lib/financeiro.js), para não contar duas vezes.
   ========================================================= */

import { novoLanc, hoje as hojeCx, lerCaixa, gravarCaixa } from "./caixa.js";
import { lerDados as lerAs, gravarDados as gravarAs } from "./assinaturas.js";
import { lerFin, gravarFin } from "./fin-config.js";
import { sincronizarCusto } from "./assinaturas-custo.js";
import { dividirLanc } from "./dividir.js";

function r2(v) { return Math.round(v * 100) / 100; }
function slugF(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "x"; }
function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
var DIA_PG = 10;

/* ---------- as mesmas contas da página (valorMes/valorCob) ---------- */
function temDesc(m, i) { if (!(m.desconto > 0)) return false; if (m.cobranca !== "mensal") return true; var ini = m.descIni || 0; return i >= ini && (!m.descMeses || i < ini + m.descMeses); }
function acertoDe(m, i) { var a = Number(m.acerto) || 0; if (!a) return 0; return m.cobranca === "mensal" ? (i === (m.acertoMes | 0) ? a : 0) : a; }
function valorMes(m, i) { return r2(Math.max(0, m.valor - (temDesc(m, i) ? m.desconto : 0) + acertoDe(m, i))); }
function valorAno(m) { return r2(Math.max(0, m.valor - (m.desconto > 0 ? m.desconto : 0) + acertoDe(m))); }
export function faltaAno(m) { return r2(Math.max(0, valorAno(m) - (m.recebido || 0))); }

/* 📁 família (Office 365...) = a subcategoria de todas as contas dela */
export function famDe(s) { return (s && s.familia) || (/^office/.test((s && s.id) || "") ? "Office 365" : ""); }
export function nomeSub(s) { return famDe(s) || s.nome; }

/* ---------- 📂 categorias e subcategorias ---------- */
function acharCat(cfg, tipo, re) { return (cfg.cats || []).filter(function (c) { return c.tipo === tipo && re.test(slugF(c.nome)); })[0]; }
export function catsAssin(cfg, servicos) {
    if (!Array.isArray(cfg.cats)) cfg.cats = [];
    var mudou = false;
    function garantir(tipo, nome, re, idPref) {
        var c = acharCat(cfg, tipo, re);
        if (!c) {
            var id = idPref; for (var i = 2; cfg.cats.some(function (x) { return x.id === id; }); i++) id = idPref + "-" + i;
            c = { id: id, tipo: tipo, ic: "📺", nome: nome, subs: [] }; cfg.cats.push(c); mudou = true;
        }
        if (!Array.isArray(c.subs)) { c.subs = []; mudou = true; }
        return c;
    }
    var ent = garantir("entrada", "Assinaturas", /^assinaturas$/, "assinaturas"), sai = garantir("saida", "Custo das assinaturas", /custo-das-assinaturas/, "custo-das-assinaturas");
    var subs = {};
    (servicos || []).forEach(function (s) {
        if (!s || !s.id || !s.nome) return;
        var n = nomeSub(s); if (subs[n]) return; subs[n] = 1;
        [ent, sai].forEach(function (c) {
            if (c.subs.some(function (x) { return slugF(x.nome) === slugF(n); })) return;
            var id = slugF(n); for (var i = 2; c.subs.some(function (x) { return x.id === id; }); i++) id = slugF(n) + "-" + i;
            c.subs.push({ id: id, nome: n }); mudou = true;
        });
    });
    function subId(c, s) { var n = slugF(nomeSub(s)), x = c.subs.filter(function (y) { return slugF(y.nome) === n; })[0]; return x ? x.id : ""; }
    return { mudou: mudou, ent: ent.id, sai: sai.id, subEnt: function (s) { return subId(ent, s); }, subSai: function (s) { return subId(sai, s); } };
}
function empAssin(cfg) { return (cfg.empresas || []).some(function (e) { return e.id === "assinaturas"; }) ? "assinaturas" : ""; }

/* ---------- 🏦 o que veio do banco com o nome do serviço (só saída, sem categoria ainda) ---------- */
var BANCO_SERV = [["netflix", /netflix/], ["youtube", /youtube/], ["disney", /disney/], ["paramount", /paramount/], ["hbo", /\bhbo/],
    ["premiere", /globoplay|premiere/], ["amazon", /prime\s*video|amazon\s*prime|amazonprime/], ["apple", /apple\.com|apple\s*one|applecombill/],
    ["office", /office\s*365|microsoft\s*365|ms\s*365|microsoft\*(365|office)/], ["spotify", /spotify/]];
function servDoBanco(l, servicos) {
    var t = norm((l.desc || "") + " " + (l.cli || ""));
    for (var i = 0; i < BANCO_SERV.length; i++) if (BANCO_SERV[i][1].test(t)) {
        var k = BANCO_SERV[i][0], s = servicos.filter(function (x) { return x.ativo !== false && x.id.indexOf(k) === 0; })[0];
        if (s) return s;
    }
    return null;
}

/* ---------- ⏳ contas a receber (pré-lançadas) e o que já foi pago por elas ---------- */
function anosReceber(as, hojeDia) {
    var y = +hojeDia.slice(0, 4), desde = Math.floor(Number(as.caixaDesde) || 2027);
    return Object.keys(as.anos || {}).filter(function (a) { return +a >= desde && +a <= y + 1; });
}
function chaveAsr(a, sid, mid, i) { return "asr:" + a + ":" + sid + ":" + mid + (i == null ? "" : ":" + i); }
function eAberto(l) { return l.pago === false && !l.bco; }

export function sincronizarReceber(cx, as, cfg, cats, hojeDia, por) {
    var mudouCx = false, mudouAs = false, sv = {}, emp = empAssin(cfg);
    (as.servicos || []).forEach(function (s) { sv[s.id] = s; });
    var anos = anosReceber(as, hojeDia), quer = {}, porId = {};
    cx.lanc.forEach(function (l) { porId[l.id] = l; });
    /* A0) pagamento desfeito no Financeiro (desvinculou, ou voltou para em aberto): sai da pessoa e a conta volta a ser a receber */
    Object.keys(as.anos || {}).forEach(function (a) {
        Object.keys(as.anos[a] || {}).forEach(function (sid) {
            (as.anos[a][sid].membros || []).forEach(function (m) {
                if (Array.isArray(m.pags)) m.pags = m.pags.filter(function (p) {
                    var L = p.lanc && porId[p.lanc]; if (!L || !eAberto(L)) return true;
                    m.recebido = r2(Math.max(0, (m.recebido || 0) - p.v)); L.origem = chaveAsr(a, sid, m.id); mudouAs = true; mudouCx = true; return false;
                });
                if (m.pags && !m.pags.length) delete m.pags;
                Object.keys(m.mlanc || {}).forEach(function (k) {
                    var L = porId[m.mlanc[k]]; if (!L || !eAberto(L)) return;
                    (m.meses || [])[+k] = false; delete m.mlanc[k]; L.origem = chaveAsr(a, sid, m.id, k); mudouAs = true; mudouCx = true;
                });
                if (m.mlanc && !Object.keys(m.mlanc).length) delete m.mlanc;
            });
        });
    });
    /* A) contas a receber que já foram pagas (✓ Recebi ou 🔗 banco no Financeiro): viram pagamento da pessoa */
    cx.lanc.forEach(function (l) {
        var mo = /^asr:(\d{4}):([a-z0-9]{1,40}):([a-z0-9]{1,40})(?::(\d{1,2}))?$/.exec(l.origem || "");
        if (!mo || eAberto(l)) return;
        var c = as.anos[mo[1]] && as.anos[mo[1]][mo[2]], m = c && (c.membros || []).filter(function (x) { return x.id === mo[3]; })[0];
        if (m) {
            if (mo[4] != null && m.cobranca === "mensal") { m.meses = m.meses || []; m.meses[+mo[4]] = true; m.mlanc = Object.assign({}, m.mlanc || {}); m.mlanc[mo[4]] = l.id; }
            else if (m.cobranca !== "mensal") {
                if (!Array.isArray(m.pags) && m.recebido > 0) m.pags = [{ v: r2(m.recebido), dia: m.pagoEm ? new Date(m.pagoEm - 3 * 3600000).toISOString().slice(0, 10) : "", em: m.pagoEm || 0 }];
                var v = r2(Math.min(l.v, faltaAno(m) || l.v));
                m.pags = (m.pags || []).concat([{ v: v, dia: l.dia, em: Date.now(), forma: l.forma || (l.bco ? "banco" : ""), lanc: l.id }]).slice(-60);
                m.recebido = r2((m.recebido || 0) + v); m.pagoEm = Date.now();
            }
            mudouAs = true;
        }
        l.origem = "asp:" + mo[1] + ":" + mo[2] + ":" + mo[3] + ":" + (mo[4] != null ? "m" + mo[4] : "r" + Date.now().toString(36));
        /* pago à mão (✓ Recebi) sem banco ainda: o 🔄 Puxar pode ligar sozinho quando o Pix cair (mesmo valor, até 3 dias) */
        if (!l.bco) delete l.semAuto;
        mudouCx = true;
    });
    /* B) o que deve existir agora */
    anos.forEach(function (a) {
        Object.keys(as.anos[a] || {}).forEach(function (sid) {
            var s = sv[sid]; if (!s || s.ativo === false) return;
            (as.anos[a][sid].membros || []).forEach(function (m) {
                var base = { cli: m.nome, desc: "📺 " + nomeSub(s) + (famDe(s) ? " (" + s.nome + ")" : "") + " · " + m.nome };
                if (m.cobranca === "mensal") {
                    for (var i = 0; i < 12; i++) if (!(m.meses || [])[i] && valorMes(m, i) > 0)
                        quer[chaveAsr(a, sid, m.id, i)] = Object.assign({ v: valorMes(m, i), dia: a + "-" + String(i + 1).padStart(2, "0") + "-" + String(DIA_PG).padStart(2, "0"), s: s }, base, { desc: base.desc + " · " + ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][i] });
                } else if (faltaAno(m) > 0) quer[chaveAsr(a, sid, m.id)] = Object.assign({ v: faltaAno(m), dia: a + "-01-" + String(DIA_PG).padStart(2, "0"), s: s }, base);
            });
        });
    });
    /* C) tira as em aberto que não devem mais existir; acerta as que ficam; cria as que faltam */
    var tem = {};
    cx.lanc = cx.lanc.filter(function (l) {
        if (!/^asr:/.test(l.origem || "") || !eAberto(l)) return true;
        var q = quer[l.origem];
        if (!q || tem[l.origem]) { mudouCx = true; return false; }
        tem[l.origem] = 1;
        var ant = JSON.stringify([l.v, l.desc, l.cli, l.cat, l.subcat, l.empresa]);
        l.v = q.v; l.desc = linha(q.desc, 120); l.cli = linha(q.cli, 60); l.area = "assinaturas"; l.semAuto = 1;
        if (!l.cat) { l.cat = cats.ent; l.subcat = cats.subEnt(q.s); }
        if (!l.empresa && emp) l.empresa = emp;
        if (ant !== JSON.stringify([l.v, l.desc, l.cli, l.cat, l.subcat, l.empresa])) mudouCx = true;
        return true;
    });
    Object.keys(quer).forEach(function (k) {
        if (tem[k]) return;
        var q = quer[k], n = novoLanc({ tipo: "entrada", v: q.v, dia: q.dia, desc: q.desc, cli: q.cli, pago: false, origem: k, area: "assinaturas", empresa: emp, cat: cats.ent, subcat: cats.subEnt(q.s), pq: 1 }, por);
        n.semAuto = 1; cx.lanc.push(n); mudouCx = true;
    });
    return { cx: mudouCx, as: mudouAs };
}

/* ---------- 📂 classifica o que for das assinaturas e ainda não tem classificação ---------- */
export function classificar(cx, as, cfg, cats) {
    var mudou = false, sv = {}, emp = empAssin(cfg);
    (as.servicos || []).forEach(function (s) { sv[s.id] = s; });
    cx.lanc.forEach(function (l) {
        var o = l.origem || "", s = null, ent = false;
        var m1 = /^ass:([a-z0-9]{1,40}):/.exec(o), m2 = /^as[pr]:\d{4}:([a-z0-9]{1,40}):/.exec(o);
        if (m1) s = sv[m1[1]];
        else if (m2) { s = sv[m2[1]]; ent = true; }
        else if (l.assin && sv[l.assin]) { s = sv[l.assin]; ent = l.tipo !== "saida"; }
        else if (/^banco:/.test(o) && l.tipo === "saida" && !l.cat && !l.junto) s = servDoBanco(l, as.servicos || []);
        if (!s) return;
        /* 📌 "sempre preserva a classificação": entra na de assinaturas se não tem categoria, ou se já está nela sem a subcategoria */
        var cid = ent ? cats.ent : cats.sai, sub = ent ? cats.subEnt(s) : cats.subSai(s);
        if (!l.cat) { l.cat = cid; l.subcat = sub; mudou = true; }
        else if (l.cat === cid && !l.subcat && sub) { l.subcat = sub; mudou = true; }
        if (!l.empresa && emp) { l.empresa = emp; l.area = "assinaturas"; mudou = true; }
    });
    return mudou;
}

/* ---------- 🏦 movimentos de entrada que vieram do banco (para ligar ao pagamento) ---------- */
export function entradasBanco(cx, nome, v, hojeDia) {
    var lim = new Date(Date.parse(hojeDia + "T12:00:00Z") - 120 * 86400000).toISOString().slice(0, 10);
    var ligados = {};
    cx.lanc.forEach(function (l) { if (l.bco) ligados[l.bco] = 1; });
    var nn = norm(nome).split(/\s+/).filter(function (p) { return p.length >= 3; });
    return cx.lanc.filter(function (l) {
        return /^banco:/.test(l.origem || "") && l.tipo !== "saida" && !l.junto && l.dia >= lim && !l.assinPag && !l.cinema && !ligados[l.id];
    }).map(function (l) {
        var t = norm((l.desc || "") + " " + (l.cli || "")), pts = 0;
        if (v && Math.abs(l.v - v) < 0.01) pts += 3;
        nn.forEach(function (p, i) { if (t.indexOf(p) >= 0) pts += i === 0 ? 3 : 1; });
        var B = l.parteDe && cx.lanc.filter(function (z) { return z.id === l.parteDe; })[0];
        return { id: l.id, dia: l.dia, v: l.v, desc: linha(l.desc, 80), cli: linha(l.cli, 60), conta: l.conta || "", pts: pts, parte: l.parte || "", total: B ? B.v : 0 };
    }).sort(function (a, b) { return b.pts - a.pts || (a.dia < b.dia ? 1 : -1); }).slice(0, 60);
}

/* ---------- 💵 Pagar agora (anual: valor; mensal: meses) ---------- */
export function registrarPag(cx, as, cfg, cats, x, por) {
    var a = String(x.ano || ""), c = as.anos && as.anos[a] && as.anos[a][x.sid], m = c && (c.membros || []).filter(function (y) { return y.id === x.mid; })[0];
    var s = (as.servicos || []).filter(function (y) { return y.id === x.sid; })[0];
    if (!m || !s) return { erro: "Essa pessoa não está mais nessa assinatura. Atualize a página." };
    var dia = /^\d{4}-\d{2}-\d{2}$/.test(x.dia || "") ? x.dia : hojeCx(), mensal = m.cobranca === "mensal";
    var meses = mensal ? (Array.isArray(x.meses) ? x.meses : []).map(Number).filter(function (i) { return i >= 0 && i < 12 && !(m.meses || [])[i]; }) : [];
    var v = mensal ? r2(meses.reduce(function (t, i) { return t + valorMes(m, i); }, 0)) : r2(Number(x.v) || 0);
    if (mensal && !meses.length) return { erro: "Marque pelo menos um mês." };
    if (!(v > 0)) return { erro: "Escreva quanto pagou." };
    if (!mensal && v > faltaAno(m) + 0.009) return { erro: "Passa do que falta (R$ " + faltaAno(m).toFixed(2).replace(".", ",") + ")." };
    var cat = (cfg.cats || []).some(function (y) { return y.id === x.cat; }) ? x.cat : cats.ent;
    var csub = (cfg.cats || []).filter(function (y) { return y.id === cat; })[0], sub = csub && (csub.subs || []).some(function (y) { return y.id === x.subcat; }) ? x.subcat : (cat === cats.ent ? cats.subEnt(s) : "");
    var emp = (cfg.empresas || []).some(function (y) { return y.id === x.empresa; }) ? x.empresa : empAssin(cfg);
    var area = ((cfg.empresas || []).filter(function (y) { return y.id === emp; })[0] || {}).areas; area = area && area[0] || "assinaturas";
    var lanc;
    if (x.bco) {
        /* 🔗 ligado a um movimento que já veio do banco: ele ganha a classificação (o dinheiro conta uma vez só) */
        lanc = cx.lanc.filter(function (l) { return l.id === x.bco && /^banco:/.test(l.origem || "") && l.tipo !== "saida" && !l.junto; })[0];
        if (!lanc) return { erro: "Esse movimento do banco não existe mais. Atualize a página." };
        if (lanc.assinPag) return { erro: "Esse movimento do banco já está ligado a outro pagamento." };
        /* ✂️ pagou só uma parte do Pix (ex.: Pix de 420 com Netflix 200 + outros): divide e usa só a parte desta pessoa;
           o resto fica livre para ligar a outra coisa (lib/dividir.js) */
        var usar = mensal ? v : r2(Math.min(Number(x.v) || lanc.v, faltaAno(m)));
        if (lanc.v > usar + 0.009) {
            var dv = dividirLanc(cx, lanc.id, [usar], por);
            if (dv.erro) return dv;
            lanc = dv.partes[0];
        }
        lanc.assinAntes = { cat: lanc.cat || "", subcat: lanc.subcat || "", empresa: lanc.empresa || "", area: lanc.area || "", cli: lanc.cli || "" };
        lanc.cat = cat; lanc.subcat = sub; if (emp) lanc.empresa = emp; lanc.area = area; if (!lanc.cli) lanc.cli = linha(m.nome, 60);
        lanc.assinPag = a + ":" + s.id + ":" + m.id; lanc.assin = s.id; lanc.pq = 1;
        v = mensal ? v : r2(Math.min(lanc.v, faltaAno(m)));
        dia = lanc.dia;
    } else {
        lanc = novoLanc({ tipo: "entrada", v: v, dia: dia, desc: "📺 " + nomeSub(s) + (famDe(s) ? " (" + s.nome + ")" : "") + " · " + m.nome + (mensal ? " · " + meses.length + (meses.length > 1 ? " meses" : " mês") : ""),
            cli: m.nome, forma: x.forma, conta: x.conta, area: area, empresa: emp, cat: cat, subcat: sub, pes: x.pes, evt: x.evt, pq: 1,
            origem: "asp:" + a + ":" + s.id + ":" + m.id + ":p" + Date.now().toString(36) }, por);
        if (!(cfg.contas || []).some(function (y) { return y.id === lanc.conta; })) delete lanc.conta;
        cx.lanc.push(lanc);
    }
    if (mensal) { m.meses = m.meses || []; m.mlanc = Object.assign({}, m.mlanc || {}); meses.forEach(function (i) { m.meses[i] = true; m.mlanc[String(i)] = lanc.id; }); }
    else {
        if (!Array.isArray(m.pags) && m.recebido > 0) m.pags = [{ v: r2(m.recebido), dia: m.pagoEm ? new Date(m.pagoEm - 3 * 3600000).toISOString().slice(0, 10) : "", em: m.pagoEm || 0 }];
        m.pags = (m.pags || []).concat([{ v: v, dia: dia, em: Date.now(), forma: linha(x.forma || (x.bco ? "banco" : ""), 20), lanc: lanc.id }]).slice(-60);
        m.recebido = r2((m.recebido || 0) + v); m.pagoEm = Date.now();
    }
    return { ok: true, v: v, banco: !!x.bco };
}

/* ↩ Desfazer: o último pagamento (anual) ou o mês i (mensal). O lançamento feito aqui sai; o do banco volta como estava. */
export function desfazerPag(cx, as, x) {
    var a = String(x.ano || ""), c = as.anos && as.anos[a] && as.anos[a][x.sid], m = c && (c.membros || []).filter(function (y) { return y.id === x.mid; })[0];
    if (!m) return { erro: "Essa pessoa não está mais nessa assinatura." };
    /* ligado ao banco pelo 🔗 do Financeiro: desfaz lá (Desvincular), senão o banco marcaria de novo */
    var idP = m.cobranca === "mensal" ? (m.mlanc || {})[String(parseInt(x.mes, 10))] : (Array.isArray(m.pags) && m.pags.length ? m.pags[m.pags.length - 1].lanc : "");
    var LP = idP && cx.lanc.filter(function (z) { return z.id === idP; })[0];
    if (LP && LP.bco) return { erro: "Esse pagamento está ligado a um movimento do banco pelo 🔗 do Financeiro. Para desfazer, use ↩️ Desvincular lá." };
    var idL = "";
    if (m.cobranca === "mensal") {
        var i = String(parseInt(x.mes, 10)); if (!(+i >= 0 && +i < 12)) return { erro: "Mês inválido." };
        idL = (m.mlanc || {})[i] || "";
        var outros = Object.keys(m.mlanc || {}).filter(function (k) { return k !== i && m.mlanc[k] === idL; });
        if (idL && outros.length) return { erro: "Esse pagamento cobriu mais meses (" + (outros.length + 1) + "). Desfaça pelo 💰 Financeiro ou desmarque todos juntos.", meses: outros };
        m.meses = m.meses || []; m.meses[+i] = false; if (m.mlanc) { delete m.mlanc[i]; if (!Object.keys(m.mlanc).length) delete m.mlanc; }
    } else {
        var l = Array.isArray(m.pags) ? m.pags : null, ult = l && l[l.length - 1];
        if (ult) { l.pop(); idL = ult.lanc || ""; m.recebido = r2(Math.max(0, (m.recebido || 0) - ult.v)); if (!l.length) delete m.pags; var pv = l && l[l.length - 1]; m.pagoEm = m.recebido > 0 ? (pv && pv.em) || m.pagoEm : 0; }
        else { m.recebido = 0; m.pagoEm = 0; }
    }
    if (idL) {
        var L = cx.lanc.filter(function (z) { return z.id === idL; })[0];
        if (L && /^banco:/.test(L.origem || "")) {
            var an = L.assinAntes || {};
            /* o movimento do banco continua; a classificação de assinatura fica (Farley: "sempre preserva"), só deixa de ser deste pagamento */
            delete L.assinPag; delete L.assinAntes; if (!an.cli && L.cli === m.nome) L.cli = an.cli;
        } else if (L) cx.lanc = cx.lanc.filter(function (z) { return z !== L; });
    }
    return { ok: true };
}

/* ---------- tudo junto: chamado pelo /api/assinaturas (GET, salvar, pagar) ---------- */
export function sincronizarTudo(cx, as, cfg, hojeDia, por) {
    var r = { cx: false, as: false, cfg: false };
    if (!as) return r;
    var cats = catsAssin(cfg, as.servicos); r.cfg = cats.mudou;
    var anos = Object.keys(as.anos || {}).sort(), a = as.anos && as.anos[hojeDia.slice(0, 4)] ? hojeDia.slice(0, 4) : anos.filter(function (y) { return y <= hojeDia.slice(0, 4); }).pop() || anos[anos.length - 1];
    (as.servicos || []).forEach(function (s) {
        var c = a && as.anos[a] && as.anos[a][s.id], custo = c ? c.custo || 0 : 0;
        if (s.pg || cx.lanc.some(function (l) { return (l.origem || "").indexOf("ass:" + s.id + ":") === 0; })) r.cx = sincronizarCusto(cx, s, custo, cfg, hojeDia, por, cats.sai, cats.subSai(s)) || r.cx;
    });
    var sr = sincronizarReceber(cx, as, cfg, cats, hojeDia, por); r.cx = sr.cx || r.cx; r.as = sr.as;
    r.cx = classificar(cx, as, cfg, cats) || r.cx;
    r.cats = cats;
    return r;
}

/* Depois de uma mudança no 💰 Financeiro (🔗 vincular/desvincular, ✓ Recebi, apagar) que mexeu numa conta de assinatura:
   acerta as assinaturas na hora (quem pagou, quanto falta), sem esperar abrir a página. Nunca derruba quem chamou. */
export async function sincronizarAssinKV(env, por) {
    try {
        var as = await lerAs(env); if (!as) return false;
        var cx = await lerCaixa(env), cfg = await lerFin(env);
        var r = sincronizarTudo(cx, as, cfg, hojeCx(), por || "financeiro");
        if (r.cx) await gravarCaixa(env, cx);
        if (r.cfg) await gravarFin(env, cfg);
        if (r.as) { as.atualizadoEm = Date.now(); await gravarAs(env, as); await env.DADOS.put("assinaturas:rev", String((Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1)); }
        return true;
    } catch (e) { return false; }
}
