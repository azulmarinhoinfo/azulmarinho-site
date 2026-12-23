/* =========================================================
   🏦 Empréstimos (/financeiro/#emprest, Farley, 23/dez/2026): os empréstimos que ele está pagando.
   SÓ O ADMINISTRADOR. Ficam no KV "fin:config" (lib/fin-config.js), lista "emprestimos":
     { id, tipo: "banco" | "pessoa",
       nome (apelido), credor (banco, financeira ou nome da pessoa), modalidade (só banco: pessoal, consignado,
       financiamento, fgts, cooperativa, outro),
       valor (quanto recebeu), pegou ("AAAA-MM-DD" quando pegou),
       n (nº de parcelas), parcela (R$ de cada uma), ini ("AAAA-MM-DD" vencimento da 1ª parcela),
       jaPagas (parcelas pagas antes de cadastrar aqui: só entram na conta, não viram lançamento),
       juros (% ao mês, opcional: sem ele é calculado pelas parcelas), cet (% ao ano, opcional),
       forma ("debito" | "boleto" | "pix" | "desconto" no pagamento/folha), conta, empresa (caixa; padrão Pessoal),
       devolver (só pessoa sem parcelas: quanto combinou devolver; padrão = valor), prazo (só pessoa: até quando),
       obs, quitado ("AAAA-MM-DD" quando terminou; "" = pagando), criado }
   Pessoa com n e parcela = parcelas combinadas (igual banco). Sem parcelas = "vou pagando quando der" (pagamentos avulsos).

   Cada parcela que falta vira uma conta a pagar no caixa geral (lib/caixa.js), pago:false, no dia do vencimento, com
   origem "emp:<id>:<nº da parcela>", categoria "emprestimos" e a conta do empréstimo. Assim ela aparece em
   ⏳ Em aberto / Próximas contas, na agenda (lib/agenda.js) e o 🏦 Open Finance liga sozinho quando o débito cai
   no banco (mesmo valor, até 3 dias). "✓ Paguei" é o mesmo de qualquer conta. Pagamento avulso = origem "emp:<id>:a<hora>".
   Mudar o empréstimo refaz só as parcelas ainda em aberto; o que já foi pago nunca é mexido.
   ========================================================= */

import { novoLanc } from "./caixa.js";

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var IDF = /^[a-z0-9-]{1,40}$/;
export var MODALIDADES = ["pessoal", "consignado", "financiamento", "fgts", "cooperativa", "outro"];
var FORMAS = ["debito", "boleto", "pix", "desconto"];
export var CAT_EMP = { id: "emprestimos", tipo: "saida", ic: "🏦", nome: "Empréstimos e financiamentos", subs: [] };

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function r2(v) { return Math.round(v * 100) / 100; }
function num(v) {
    var s = String(v == null ? "" : v).trim();
    var n = Number(s.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    return isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1e8) : 0;
}
function slug(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "emprestimo"; }
function fimMes(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); }
/* vencimento da parcela k (1 = a primeira): mesmo dia do mês, ou o último dia se o mês for menor */
export function diaParcela(ini, k) {
    var a = +ini.slice(0, 4), m = +ini.slice(5, 7) + k - 1, d = +ini.slice(8, 10);
    a += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return a + "-" + String(m).padStart(2, "0") + "-" + String(Math.min(d, fimMes(a, m))).padStart(2, "0");
}
export function emListaFin(cfg) { if (!Array.isArray(cfg.emprestimos)) cfg.emprestimos = []; return cfg.emprestimos; }
export function temParcelas(e) { return e.n > 0 && e.parcela > 0 && DIA_OK.test(e.ini || ""); }

/* ---------- O que vem da página, conferido ---------- */
export function limparEmp(x, cfg) {
    x = x || {};
    var lista = emListaFin(cfg), antes = lista.filter(function (e) { return e.id === x.id; })[0];
    var tipo = x.tipo === "pessoa" ? "pessoa" : "banco";
    /* id novo sempre com um pedaço aleatório: um empréstimo apagado deixa as parcelas pagas no histórico, e um novo com o mesmo nome não pode herdar elas */
    var id = antes ? antes.id : slug(x.nome || x.credor).slice(0, 30) + "-" + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
    var n = Math.min(480, Math.max(0, parseInt(x.n, 10) || 0)), parcela = num(x.parcela);
    var o = { id: id, tipo: tipo, nome: linha(x.nome, 60), credor: linha(x.credor, 60),
        modalidade: tipo === "banco" && MODALIDADES.indexOf(x.modalidade) >= 0 ? x.modalidade : tipo === "banco" ? "pessoal" : "",
        valor: num(x.valor), pegou: DIA_OK.test(x.pegou || "") ? x.pegou : "",
        n: parcela ? n : 0, parcela: n ? parcela : 0, ini: DIA_OK.test(x.ini || "") ? x.ini : "",
        jaPagas: 0, juros: Math.min(num(x.juros), 100), cet: Math.min(num(x.cet), 1000),
        forma: FORMAS.indexOf(x.forma) >= 0 ? x.forma : "",
        conta: (cfg.contas || []).some(function (c) { return c.id === x.conta; }) ? x.conta : "",
        empresa: (cfg.empresas || []).some(function (c) { return c.id === x.empresa; }) ? x.empresa : ((cfg.empresas || []).some(function (c) { return c.id === "pessoal"; }) ? "pessoal" : ""),
        devolver: tipo === "pessoa" ? num(x.devolver) : 0, prazo: tipo === "pessoa" && DIA_OK.test(x.prazo || "") ? x.prazo : "",
        obs: linha(x.obs, 300), quitado: antes ? antes.quitado || "" : "", criado: antes ? antes.criado : hojeE() };
    if (o.n) o.jaPagas = Math.min(o.n, Math.max(0, parseInt(x.jaPagas, 10) || 0));
    if (o.n && !o.ini) o.ini = hojeE();
    if (!o.nome) o.nome = o.credor || (tipo === "pessoa" ? "Empréstimo com pessoa" : "Empréstimo");
    if (!o.valor && !o.n) return { erro: "Escreva quanto pegou emprestado ou as parcelas." };
    return o;
}
function hojeE() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

/* A categoria 🏦 Empréstimos (para "Para onde foi o dinheiro") */
export function garantirCatEmp(cfg) {
    if (!Array.isArray(cfg.cats)) cfg.cats = [];
    if (!cfg.cats.some(function (c) { return c.id === CAT_EMP.id; })) cfg.cats.push(JSON.parse(JSON.stringify(CAT_EMP)));
}

/* ---------- As parcelas no caixa geral ---------- */
function prefixo(id) { return "emp:" + id + ":"; }
function eAberto(l) { return l.pago === false && !l.bco; }
function areaDaEmpresa(cfg, emp) { var e = (cfg.empresas || []).filter(function (x) { return x.id === emp; })[0]; return e && e.areas && e.areas[0] || "outro"; }
var FORMA_TXT = { debito: "Débito", boleto: "Boleto", pix: "Pix", desconto: "Desconto" };

/* Refaz as parcelas em aberto do empréstimo (cx = caixa geral já lido). Nunca mexe no que já foi pago. */
export function sincronizarEmp(cx, e, cfg, por) {
    var pre = prefixo(e.id), meus = {}, quer = {};
    cx.lanc.forEach(function (l) { if ((l.origem || "").indexOf(pre) === 0) { var k = l.origem.slice(pre.length); if (/^\d+$/.test(k)) meus[k] = l; } });
    if (!e.quitado && temParcelas(e)) for (var k = e.jaPagas + 1; k <= e.n; k++) quer[k] = 1;
    var base = { tipo: "saida", area: areaDaEmpresa(cfg, e.empresa), empresa: e.empresa, conta: e.conta, cat: CAT_EMP.id, cli: e.credor, forma: FORMA_TXT[e.forma] || "" };
    /* tira as em aberto que não fazem mais parte (empréstimo quitado, menos parcelas, mais parcelas pagas antes) */
    cx.lanc = cx.lanc.filter(function (l) {
        if ((l.origem || "").indexOf(pre) !== 0) return true;
        var k = l.origem.slice(pre.length);
        return !(/^\d+$/.test(k) && !quer[k] && eAberto(l));
    });
    Object.keys(quer).forEach(function (k) {
        var dia = diaParcela(e.ini, +k), desc = "🏦 " + e.nome + " · parcela " + k + "/" + e.n, l = meus[k];
        if (l && !eAberto(l)) return;                     // já paga (ou ligada ao banco): fica como está
        if (l) {
            Object.assign(l, { v: e.parcela, dia: dia, desc: desc.slice(0, 120), cli: base.cli, area: base.area, forma: base.forma });
            ["conta", "empresa", "cat"].forEach(function (c) { if (base[c]) l[c] = base[c]; else delete l[c]; });
        } else cx.lanc.push(novoLanc(Object.assign({}, base, { v: e.parcela, dia: dia, desc: desc, pago: false, origem: pre + k }), por));
    });
}
/* Empréstimo apagado: some com as parcelas em aberto; o que já foi pago fica no histórico */
export function tirarAbertasEmp(cx, id) {
    var pre = prefixo(id);
    cx.lanc = cx.lanc.filter(function (l) { return !((l.origem || "").indexOf(pre) === 0 && eAberto(l)); });
}
/* Pagamento avulso (pessoa sem parcelas, ou adiantar/amortizar) */
export function lancAvulsoEmp(e, cfg, x, por) {
    var v = num(x.v); if (!v) return null;
    return novoLanc({ tipo: "saida", v: v, dia: DIA_OK.test(x.dia || "") ? x.dia : hojeE(), area: areaDaEmpresa(cfg, e.empresa), empresa: e.empresa,
        conta: (cfg.contas || []).some(function (c) { return c.id === x.conta; }) ? x.conta : e.conta, cat: CAT_EMP.id, cli: e.credor,
        desc: "🏦 " + e.nome + " · pagamento" + (x.obs ? " · " + linha(x.obs, 60) : ""), origem: prefixo(e.id) + "a" + Date.now().toString(36) }, por);
}

/* ---------- Juros: taxa ao mês pelas parcelas (tabela Price) ---------- */
export function taxaPrice(pv, pmt, n) {
    if (!(pv > 0 && pmt > 0 && n > 0) || pmt * n <= pv + 0.01) return 0;
    var lo = 0, hi = 1;
    for (var it = 0; it < 100; it++) {
        var i = (lo + hi) / 2, v = pmt * (1 - Math.pow(1 + i, -n)) / i;
        if (v > pv) lo = i; else hi = i;
    }
    return Math.round((lo + hi) / 2 * 100000) / 1000;   // em %, 3 casas
}
function valorPresente(pmt, n, iPct) { if (!(n > 0)) return 0; var i = iPct / 100; return i > 0 ? pmt * (1 - Math.pow(1 + i, -n)) / i : pmt * n; }

/* ---------- O resumo de cada empréstimo (para a página), a partir dos movimentos do caixa ---------- */
export function resumoEmp(cfg, todos, hojeDia) {
    var lista = emListaFin(cfg), porId = {};
    lista.forEach(function (e) { porId[e.id] = { parc: [], avulso: [] }; });
    (todos || []).forEach(function (m) {
        if (m.fonte !== "caixa" || !/^emp:/.test(m.origem || "")) return;
        var p = m.origem.split(":"), g = porId[p[1]]; if (!g) return;
        if (/^\d+$/.test(p[2] || "")) g.parc.push({ k: +p[2], id: m.id, v: m.v, dia: m.dia, pago: m.pago });
        else g.avulso.push({ id: m.id, v: m.v, dia: m.dia, pago: m.pago });
    });
    var itens = lista.map(function (e) {
        var g = porId[e.id], parc = g.parc.sort(function (a, b) { return a.k - b.k; }), r = { id: e.id };
        var pagasL = parc.filter(function (p) { return p.pago && p.k > (e.jaPagas || 0); }), abertas = parc.filter(function (p) { return !p.pago; });
        var avPago = g.avulso.filter(function (p) { return p.pago; }).reduce(function (s, p) { return s + p.v; }, 0);
        r.pagoAvulso = r2(avPago);
        r.historico = parc.filter(function (p) { return p.pago; }).map(function (p) { return { k: p.k, v: p.v, dia: p.dia, id: p.id }; })
            .concat(g.avulso.filter(function (p) { return p.pago; }).map(function (p) { return { k: 0, v: p.v, dia: p.dia, id: p.id }; }))
            .sort(function (a, b) { return a.dia < b.dia ? 1 : -1; }).slice(0, 12);
        if (temParcelas(e)) {
            r.parcelado = true;
            r.total = r2(e.n * e.parcela);
            r.pagas = Math.min(e.n, e.jaPagas + pagasL.length);
            r.restantes = e.quitado ? 0 : Math.max(0, e.n - r.pagas);
            r.pago = r2(e.jaPagas * e.parcela + pagasL.reduce(function (s, p) { return s + p.v; }, 0) + avPago);
            r.falta = e.quitado ? 0 : r2(abertas.reduce(function (s, p) { return s + p.v; }, 0));
            r.fim = diaParcela(e.ini, e.n);
            r.juros = e.juros || taxaPrice(e.valor, e.parcela, e.n);
            r.jurosCalc = !e.juros && r.juros > 0;
            r.custo = e.valor ? r2(r.total - e.valor) : 0;
            r.quitarHoje = e.quitado || !r.restantes ? 0 : r2(valorPresente(e.parcela, r.restantes, r.juros));
            var prox = abertas[0];
            r.proxima = prox ? { k: prox.k, dia: prox.dia, v: prox.v, id: prox.id } : null;
            r.atrasadas = abertas.filter(function (p) { return p.dia && p.dia < hojeDia; }).map(function (p) { return { k: p.k, dia: p.dia, v: p.v, id: p.id }; });
            r.pct = e.n ? Math.round(r.pagas / e.n * 100) : 0;
        } else {
            var dev = e.devolver || e.valor;
            r.parcelado = false; r.total = r2(dev); r.pago = r2(avPago);
            r.falta = e.quitado ? 0 : r2(Math.max(0, dev - avPago));
            r.pct = dev ? Math.min(100, Math.round(avPago / dev * 100)) : 0;
            r.atrasado = !e.quitado && !!e.prazo && e.prazo < hojeDia && r.falta > 0.009;
        }
        return r;
    });
    var ativos = lista.filter(function (e) { return !e.quitado; }), mes = hojeDia.slice(0, 7);
    var noMes = 0;
    itens.forEach(function (r) { (porId[r.id].parc || []).forEach(function (p) { if (p.dia && p.dia.slice(0, 7) === mes) noMes += p.v; }); });
    return { itens: itens, ativos: ativos.length,
        devo: r2(itens.reduce(function (s, r) { return s + (r.falta || 0); }, 0)),
        porMes: r2(ativos.reduce(function (s, e) { return s + (temParcelas(e) ? e.parcela : 0); }, 0)),
        noMes: r2(noMes) };
}

/* ---------- 📅 Agenda: prazo do empréstimo com pessoa (as parcelas já aparecem como conta a pagar) ---------- */
export function lembretesEmp(cfg, de, ate) {
    var r = [];
    emListaFin(cfg).forEach(function (e) {
        if (e.quitado || temParcelas(e) || !e.prazo || e.prazo < de || e.prazo > ate) return;
        r.push({ id: "finemp-" + e.id, fonte: "financeiro", t: "🤝 Prazo para devolver — " + String(e.nome).slice(0, 60),
            sub: "Financeiro: empréstimo com " + String(e.credor || "pessoa").slice(0, 40), dia: e.prazo, ini: "", fim: "", quem: "admin", link: "/financeiro/#emprest" });
    });
    return r;
}
