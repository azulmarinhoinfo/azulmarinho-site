/* =========================================================
   🏦 Empréstimos (/financeiro/#emprest, Farley, 23/dez/2026): os empréstimos que ele está pagando.
   SÓ O ADMINISTRADOR. Ficam no KV "fin:config" (lib/fin-config.js), lista "emprestimos":
     { id, tipo: "banco" | "pessoa", lado: "devo" (peguei emprestado) | "receber" (emprestei para alguém; só pessoa, 23/dez),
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
   💵 Emprestei (lado "receber"): as parcelas viram contas a receber (entrada) e o avulso é "Recebi".
   📋 Sem parcelas ("quando der"): vira uma tarefa no grupo Financeiro da agenda (origem { tipo: "emprestimo" }, campo tarefa
   do empréstimo = id da tarefa), sem data, ou com o prazo como data. Quitado → a tarefa fica feita; apagado → some.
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
    var tipo = x.tipo === "pessoa" || x.lado === "receber" ? "pessoa" : "banco";
    /* id novo sempre com um pedaço aleatório: um empréstimo apagado deixa as parcelas pagas no histórico, e um novo com o mesmo nome não pode herdar elas */
    var id = antes ? antes.id : slug(x.nome || x.credor).slice(0, 30) + "-" + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4);
    var n = Math.min(480, Math.max(0, parseInt(x.n, 10) || 0)), parcela = num(x.parcela);
    var o = { id: id, tipo: tipo, lado: tipo === "pessoa" && x.lado === "receber" ? "receber" : "devo", nome: linha(x.nome, 60), credor: linha(x.credor, 60),
        modalidade: tipo === "banco" && MODALIDADES.indexOf(x.modalidade) >= 0 ? x.modalidade : tipo === "banco" ? "pessoal" : "",
        valor: num(x.valor), pegou: DIA_OK.test(x.pegou || "") ? x.pegou : "",
        n: parcela ? n : 0, parcela: n ? parcela : 0, ini: DIA_OK.test(x.ini || "") ? x.ini : "",
        jaPagas: 0, juros: Math.min(num(x.juros), 100), cet: Math.min(num(x.cet), 1000),
        forma: FORMAS.indexOf(x.forma) >= 0 ? x.forma : "",
        conta: (cfg.contas || []).some(function (c) { return c.id === x.conta; }) ? x.conta : "",
        empresa: (cfg.empresas || []).some(function (c) { return c.id === x.empresa; }) ? x.empresa : ((cfg.empresas || []).some(function (c) { return c.id === "pessoal"; }) ? "pessoal" : ""),
        devolver: tipo === "pessoa" ? num(x.devolver) : 0, prazo: tipo === "pessoa" && DIA_OK.test(x.prazo || "") ? x.prazo : "",
        obs: String(x.obs == null ? "" : x.obs).replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000), quitado: antes ? antes.quitado || "" : "", criado: antes ? antes.criado : hojeE(), tarefa: antes ? antes.tarefa || "" : "" };
    if (o.n) o.jaPagas = Math.min(o.n, Math.max(0, parseInt(x.jaPagas, 10) || 0));
    if (o.n && !o.ini) o.ini = hojeE();
    if (!o.nome) o.nome = o.credor ? (o.lado === "receber" ? "Emprestei para " : "Empréstimo ") + o.credor : (tipo === "pessoa" ? "Empréstimo com pessoa" : "Empréstimo");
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
    var rec = e.lado === "receber", ic = rec ? "💵 " : e.tipo === "pessoa" ? "🤝 " : "🏦 ";
    var base = { tipo: rec ? "entrada" : "saida", area: areaDaEmpresa(cfg, e.empresa), empresa: e.empresa, conta: e.conta, cat: rec ? "" : CAT_EMP.id, cli: e.credor, forma: FORMA_TXT[e.forma] || "" };
    /* tira as em aberto que não fazem mais parte (empréstimo quitado, menos parcelas, mais parcelas pagas antes) */
    cx.lanc = cx.lanc.filter(function (l) {
        if ((l.origem || "").indexOf(pre) !== 0) return true;
        var k = l.origem.slice(pre.length);
        return !(/^\d+$/.test(k) && !quer[k] && eAberto(l));
    });
    Object.keys(quer).forEach(function (k) {
        var dia = diaParcela(e.ini, +k), desc = ic + e.nome + " · parcela " + k + "/" + e.n, l = meus[k];
        if (l && !eAberto(l)) return;                     // já paga (ou ligada ao banco): fica como está
        if (l) {
            Object.assign(l, { v: e.parcela, dia: dia, desc: desc.slice(0, 120), cli: base.cli, area: base.area, forma: base.forma });
            if (rec) delete l.tipo; else l.tipo = "saida";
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
    var rec = e.lado === "receber";
    return novoLanc({ tipo: rec ? "entrada" : "saida", v: v, dia: DIA_OK.test(x.dia || "") ? x.dia : hojeE(), area: areaDaEmpresa(cfg, e.empresa), empresa: e.empresa,
        conta: (cfg.contas || []).some(function (c) { return c.id === x.conta; }) ? x.conta : e.conta, cat: rec ? "" : CAT_EMP.id, cli: e.credor,
        desc: (rec ? "💵 " : "🏦 ") + e.nome + (rec ? " · recebi" : " · pagamento") + (x.obs ? " · " + linha(x.obs, 60) : ""), origem: prefixo(e.id) + "a" + Date.now().toString(36) }, por);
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
    var ladoDe = {}; lista.forEach(function (e) { ladoDe[e.id] = e.lado === "receber" ? "receber" : "devo"; });
    itens.forEach(function (r) { if (ladoDe[r.id] === "devo") (porId[r.id].parc || []).forEach(function (p) { if (p.dia && p.dia.slice(0, 7) === mes) noMes += p.v; }); });
    return { itens: itens, ativos: ativos.length,
        devo: r2(itens.reduce(function (s, r) { return s + (ladoDe[r.id] === "devo" ? r.falta || 0 : 0); }, 0)),
        aReceber: r2(itens.reduce(function (s, r) { return s + (ladoDe[r.id] === "receber" ? r.falta || 0 : 0); }, 0)),
        porMes: r2(ativos.reduce(function (s, e) { return s + (temParcelas(e) && e.lado !== "receber" ? e.parcela : 0); }, 0)),
        noMes: r2(noMes) };
}

/* ---------- 📋 Tarefa do empréstimo sem parcelas (na agenda, grupo Financeiro) ---------- */
function oid(id) { var s = String(id || "").replace(/[^a-z0-9]/g, "").slice(-40); return s.length >= 3 ? s : (s + "emp").slice(0, 3); }
function normG(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
function rs(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
/* Cria ou acerta a tarefa (dados = agenda:dados já lido; novaTarefa = limparTarefa da lib/agenda.js). Diz se mudou algo. */
export function tarefaEmp(dados, e, r, novaTarefa, novoIdT, autor, apagar) {
    var o = oid(e.id), mudou = false;
    var t = dados.tarefas.filter(function (x) { return x.origem && x.origem.tipo === "emprestimo" && x.origem.id === o; })[0];
    if (apagar) {
        if (t && !t.feito) { dados.tarefas = dados.tarefas.filter(function (x) { return x !== t; }); return true; }
        return false;
    }
    var rec = e.lado === "receber", quer = !temParcelas(e) && !e.quitado;
    var titulo = (rec ? "💵 Receber de " : "🤝 Devolver para ") + (e.credor || e.nome) + " (empréstimo)";
    var nota = (rec ? "Emprestei " : "Peguei ") + rs(e.valor) + (e.devolver && e.devolver !== e.valor ? " · combinado " + rs(e.devolver) : "") +
        (r ? " · " + (rec ? "já recebi " : "já paguei ") + rs(r.pago) + " · falta " + rs(r.falta) : "") +
        ". Lance cada " + (rec ? "recebimento" : "pagamento") + " no Financeiro › 🏦 Empréstimos (/financeiro/#emprest)." + (e.obs ? "\n📝 " + e.obs : "");
    /* 🗂️ Subcategoria Empréstimos (Farley, 26/dez/2026: "a tarefa vai para Financeiro mas sem a subcategoria; tive que pôr à mão") */
    function grupoFin() {
        var g = dados.listas.filter(function (l) { return l.id === "financeiro"; })[0] || dados.listas.filter(function (l) { return normG(l.nome) === "financeiro"; })[0];
        if (!g) { g = { id: dados.listas.some(function (l) { return l.id === "financeiro"; }) ? novoIdT() : "financeiro", nome: "Financeiro", icone: "💰", cor: "#16A34A", subs: [], criadoPor: "admin" }; dados.listas.push(g); }
        if (!Array.isArray(g.subs)) g.subs = [];
        var sb = g.subs.filter(function (x) { return /^emprestimo/.test(normG(x.nome)); })[0];
        if (!sb) { sb = { id: novoIdT(), nome: "Empréstimos" }; g.subs.push(sb); }
        return { g: g, sb: sb };
    }
    if (t && !t.feito) {
        var gs = grupoFin(), lg = dados.listas.filter(function (l) { return l.id === t.lista; })[0];
        var temSub = lg && (lg.subs || []).some(function (x) { return x.id === t.subcat; }) && /^emprestimo/.test(normG(((lg.subs || []).filter(function (x) { return x.id === t.subcat; })[0] || {}).nome));
        var temOutra = (t.outras || []).some(function (x) { return x.lista === gs.g.id && x.subcat === gs.sb.id; });
        if (!temSub && !temOutra) {
            if (t.lista === gs.g.id && !t.subcat) t.subcat = gs.sb.id;
            else if (t.lista !== gs.g.id || t.subcat !== gs.sb.id) { t.outras = (t.outras || []).filter(function (x) { return x.lista !== gs.g.id; }).concat([{ lista: gs.g.id, subcat: gs.sb.id }]).slice(0, 6); }
            mudou = true;
        }
    }
    if (!t) {
        if (!quer || e.tarefa) return false;           // já teve tarefa (feita ou apagada por ele): não cria de novo
        var gf = grupoFin(), g = gf.g;
        t = novaTarefa({ t: titulo, nota: nota, lista: g.id, subcat: gf.sb.id, resp: "admin", prazo: e.prazo || "", origem: { tipo: "emprestimo", id: o } });
        t.id = novoIdT(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
        dados.tarefas.push(t); e.tarefa = t.id;
        return true;
    }
    e.tarefa = t.id;
    if (t.feito) { if (!(quer && t.feitoEmp)) return false; t.feito = false; delete t.feitoEm; delete t.feitoEmp; mudou = true; }   // reaberto
    if (!quer) { t.feito = true; t.feitoEm = Date.now(); t.feitoEmp = true; return true; }
    if (t.t !== titulo) { t.t = titulo; mudou = true; }
    if (t.nota !== nota) { t.nota = nota; mudou = true; }
    if ((t.prazo || "") !== (e.prazo || "") && (e.prazo || t.prazo)) { t.prazo = e.prazo || ""; if (!t.prazo) t.prazoHora = ""; mudou = true; }
    return mudou;
}
