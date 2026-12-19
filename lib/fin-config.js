/* =========================================================
   💰 Financeiro (/financeiro/, Farley, 17/dez/2026): o cadastro do dinheiro.
   SÓ O ADMINISTRADOR. KV "DADOS", chave "fin:config":
     contas:   [ { id, nome, tipo: "banco"|"cartao"|"dinheiro", banco (nome do banco), final4 (só os 4 últimos dígitos, nunca o número todo),
                   saldoIni (R$), dataIni ("AAAA-MM-DD": o saldo é contado a partir daqui), limite, diaFecha, diaVence (cartão), cor, ativa } ]
     empresas: [ { id, nome, ic, cor, areas: [áreas do caixa], contas: [ids de banco/dinheiro], cartoes: [ids de cartão] } ]
               O caixa de cada empresa: o que vem das áreas dela (Informática, Eventos, Sports...) e os lançamentos com empresa = ela.
               O que não diz a conta entra na primeira conta da empresa.
     cats:     [ { id, nome, ic, tipo: "saida"|"entrada", subs: [ { id, nome } ] } ]
     metas:    [ { id, nome, ic, tipo: "meta"|"cofrinho", alvo, mensal (quanto reservar por mês), prazo, conta, obs,
                   diaGuardar (dia do mês do lembrete na agenda, 0 = sem lembrete), hist: [ { id, dia, v (negativo = tirou), obs } ] } ]
     transf:   [ { id, dia, de (conta de onde saiu, nunca cartão), para (conta ou cartão), v, obs } ]   (19/dez/2026)
               Dinheiro que só muda de lugar: não é entrada nem saída. Para um cartão = pagar a fatura.
   💳 Cartão (19/dez/2026): saldoIni do cartão = quanto já devia no dia dataIni. Dívida = saldoIni + compras até hoje
   (saídas com conta = o cartão) − estornos − pagamentos (transf para ele). A fatura fechada (a pagar) = dívida − compras
   depois do último fechamento (diaFecha); vence no diaVence seguinte.
   🏦 Bancos (para depois): cada conta tem "banco" e "final4". A transação importada do banco (OFX/CSV ou API)
   entra no caixa geral com conta = id da conta e origem "banco:<conta>:<id da transação>", e a conciliação
   liga com o que já está em aberto (mesmo valor, data perto) em vez de lançar de novo.
   ========================================================= */

import { AREAS } from "./caixa.js";

export var CH_FIN = "fin:config";
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var IDF = /^[a-z0-9-]{1,40}$/;
var COR_OK = /^#[0-9a-fA-F]{6}$/;

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function r2(v) { return Math.round(v * 100) / 100; }
export function valorF(v, neg) {
    var s = String(v == null ? "" : v).trim(), menos = /^-/.test(s);
    var n = Number(s.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    if (!isFinite(n)) return 0;
    n = Math.min(Math.round(n * 100) / 100, 1e8);
    return menos && neg ? -n : n;
}
export function slugF(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "x"; }
function novoIdF(base, lista) { var b = slugF(base), id = b, i = 2; while ((lista || []).some(function (x) { return x.id === id; })) id = b + "-" + i++; return id; }
function ic(v, pad) { var s = linha(v, 8); return s || pad; }

var CATS_PADRAO = [
    ["saida", "🏠", "Casa", ["Aluguel e condomínio", "Luz", "Água", "Internet e telefone", "Gás", "Manutenção", "Móveis e utensílios"]],
    ["saida", "🛒", "Alimentação", ["Mercado", "Restaurante e lanche", "Delivery"]],
    ["saida", "🚗", "Transporte", ["Combustível", "Manutenção do carro", "Uber e ônibus", "Estacionamento e pedágio"]],
    ["saida", "👨‍👩‍👧‍👦", "Família", ["Escola", "Roupas", "Brinquedos e presentes", "Festas"]],
    ["saida", "🩺", "Saúde", ["Farmácia", "Consultas e exames", "Plano de saúde"]],
    ["saida", "🎈", "Lazer", ["Passeios", "Viagens"]],
    ["saida", "🔧", "Material e peças", ["Peças de informática", "Produtos da piscina", "Material de eventos", "Camisas e estampas"]],
    ["saida", "🤝", "Fornecedores", []],
    ["saida", "🧾", "Impostos e taxas", ["MEI e impostos", "Tarifas do banco", "Taxas de cartão"]],
    ["saida", "📺", "Assinaturas e serviços", []],
    ["saida", "📣", "Marketing", ["Anúncios", "Gráfica"]],
    ["saida", "📦", "Outros gastos", []],
    ["entrada", "🛠️", "Serviços", []],
    ["entrada", "🛍️", "Vendas", []],
    ["entrada", "📺", "Assinaturas", []],
    ["entrada", "💵", "Outras entradas", []]
];
var EMPRESAS_PADRAO = [
    ["informatica", "💻", "Informática", "#24376B", ["informatica"]],
    ["eventos", "🎉", "Eventos", "#DB2777", ["eventos"]],
    ["sports", "👕", "Sports (camisas)", "#EA580C", ["camisas"]],
    ["piscinas", "🌊", "Piscinas", "#0891B2", ["piscinas"]],
    ["pessoal", "🏠", "Pessoal e casa", "#16A34A", ["outro", "assinaturas"]]
];

export function finPadrao() {
    return {
        contas: [{ id: "dinheiro", nome: "Dinheiro (carteira)", tipo: "dinheiro", banco: "", final4: "", saldoIni: 0, dataIni: "", cor: "#16A34A", ativa: true }],
        empresas: EMPRESAS_PADRAO.map(function (e) { return { id: e[0], ic: e[1], nome: e[2], cor: e[3], areas: e[4].slice(), contas: [], cartoes: [] }; }),
        cats: CATS_PADRAO.map(function (c) { var id = slugF(c[2]); return { id: id, tipo: c[0], ic: c[1], nome: c[2], subs: c[3].map(function (s) { return { id: slugF(s), nome: s }; }) }; }),
        metas: [], transf: []
    };
}
export async function lerFin(env) {
    var t = await env.DADOS.get(CH_FIN), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    if (!d || !Array.isArray(d.contas)) d = finPadrao();
    ["contas", "empresas", "cats", "metas", "transf"].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; });
    return d;
}
export async function gravarFin(env, d) { await env.DADOS.put(CH_FIN, JSON.stringify(d)); }

/* ---------- O que vem da página, conferido ---------- */
function dia(v) { return DIA_OK.test(v || "") ? v : ""; }
function diaMes(v) { var n = parseInt(v, 10); return n >= 1 && n <= 31 ? n : 0; }
export function limparConta(x, cfg) {
    x = x || {};
    var tipo = ["banco", "cartao", "dinheiro"].indexOf(x.tipo) >= 0 ? x.tipo : "banco";
    var o = { id: IDF.test(x.id || "") && cfg.contas.some(function (c) { return c.id === x.id; }) ? x.id : novoIdF(x.nome || tipo, cfg.contas),
        nome: linha(x.nome, 40), tipo: tipo, banco: linha(x.banco, 40),
        /* só os 4 últimos dígitos: o número inteiro do cartão ou da conta nunca fica guardado */
        final4: String(x.final4 || "").replace(/\D/g, "").slice(-4),
        saldoIni: tipo === "cartao" ? valorF(x.saldoIni) : valorF(x.saldoIni, true), dataIni: dia(x.dataIni), cor: COR_OK.test(x.cor || "") ? x.cor : "#0B7FB0", ativa: x.ativa !== false };
    if (tipo === "cartao") { o.limite = valorF(x.limite); o.diaFecha = diaMes(x.diaFecha); o.diaVence = diaMes(x.diaVence); }
    if (!o.nome) o.nome = tipo === "cartao" ? "Cartão" : tipo === "dinheiro" ? "Dinheiro" : "Banco";
    return o;
}
export function limparEmpresa(x, cfg) {
    x = x || {};
    var ids = {}; cfg.contas.forEach(function (c) { ids[c.id] = c.tipo; });
    var lista = function (v, cartao) { return (Array.isArray(v) ? v : []).filter(function (id, i, a) { return ids[id] && (ids[id] === "cartao") === cartao && a.indexOf(id) === i; }).slice(0, 10); };
    return { id: IDF.test(x.id || "") && cfg.empresas.some(function (e) { return e.id === x.id; }) ? x.id : novoIdF(x.nome || "empresa", cfg.empresas),
        nome: linha(x.nome, 40) || "Empresa", ic: ic(x.ic, "🏢"), cor: COR_OK.test(x.cor || "") ? x.cor : "#0B7FB0",
        areas: (Array.isArray(x.areas) ? x.areas : []).filter(function (a, i, l) { return AREAS.indexOf(a) >= 0 && l.indexOf(a) === i; }),
        contas: lista(x.contas, false), cartoes: lista(x.cartoes, true) };
}
export function limparCat(x, cfg) {
    x = x || {};
    var antes = cfg.cats.filter(function (c) { return c.id === x.id; })[0];
    var subs = [];
    (Array.isArray(x.subs) ? x.subs : []).forEach(function (s) {
        var nome = linha(s && s.nome, 40); if (!nome) return;
        var id = s.id && IDF.test(s.id) && !subs.some(function (y) { return y.id === s.id; }) ? s.id : novoIdF(nome, subs);
        if (subs.length < 40) subs.push({ id: id, nome: nome });
    });
    return { id: antes ? antes.id : novoIdF(x.nome || "categoria", cfg.cats), nome: linha(x.nome, 40) || "Categoria", ic: ic(x.ic, "📂"),
        tipo: x.tipo === "entrada" ? "entrada" : "saida", subs: subs };
}
export function limparMeta(x, cfg) {
    x = x || {};
    var antes = cfg.metas.filter(function (m) { return m.id === x.id; })[0];
    return { id: antes ? antes.id : novoIdF(x.nome || "meta", cfg.metas), nome: linha(x.nome, 60) || "Meta", ic: ic(x.ic, x.tipo === "cofrinho" ? "🐷" : "🎯"),
        tipo: x.tipo === "cofrinho" ? "cofrinho" : "meta", alvo: valorF(x.alvo), mensal: valorF(x.mensal), prazo: dia(x.prazo),
        conta: cfg.contas.some(function (c) { return c.id === x.conta && c.tipo !== "cartao"; }) ? x.conta : "", obs: linha(x.obs, 300),
        diaGuardar: x.diaGuardar === undefined && antes ? antes.diaGuardar || 0 : Math.min(diaMes(x.diaGuardar), 28),
        hist: antes ? antes.hist || [] : [] };
}
export function limparTransf(x, cfg) {
    x = x || {};
    var de = cfg.contas.filter(function (c) { return c.id === x.de; })[0], para = cfg.contas.filter(function (c) { return c.id === x.para; })[0];
    if (!de || !para) return { erro: "Escolha de onde sai e para onde vai." };
    if (de.tipo === "cartao") return { erro: "Do cartão não dá para transferir: escolha um banco ou o dinheiro." };
    if (de.id === para.id) return { erro: "Escolha duas contas diferentes." };
    var v = valorF(x.v); if (!v) return { erro: "Escreva o valor." };
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: dia(x.dia) || hojeF(), de: de.id, para: para.id, v: v, obs: linha(x.obs, 80) };
}
function hojeF() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

/* ---------- 💳 Cartão: datas da fatura ---------- */
function fimMes(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); }           // m = 1..12
function diaNoMes(a, m, d) { while (m < 1) { m += 12; a--; } while (m > 12) { m -= 12; a++; } return a + "-" + String(m).padStart(2, "0") + "-" + String(Math.min(d, fimMes(a, m))).padStart(2, "0"); }
/* último fechamento até hoje (compras depois dele vão para a próxima fatura) e o vencimento da fatura fechada */
export function cicloCartao(c, hojeDia) {
    var a = +hojeDia.slice(0, 4), m = +hojeDia.slice(5, 7), d = +hojeDia.slice(8, 10), f = c.diaFecha || 0, v = c.diaVence || 0, fecha, vence = "";
    if (f) {
        fecha = d >= Math.min(f, fimMes(a, m)) ? diaNoMes(a, m, f) : diaNoMes(a, m - 1, f);
        if (v) { var fa = +fecha.slice(0, 4), fm = +fecha.slice(5, 7); vence = diaNoMes(fa, v > f ? fm : fm + 1, v); }
    } else {
        fecha = diaNoMes(a, m - 1, 31);   // sem dia de fechar: vale o mês
        if (v) vence = d <= v ? diaNoMes(a, m, v) : diaNoMes(a, m + 1, v);
    }
    return { fecha: fecha, vence: vence };
}

/* ---------- Contas: de qual empresa e de qual conta é cada movimento ---------- */
export function empresaDe(m, cfg) {
    if (m.empresa && cfg.empresas.some(function (e) { return e.id === m.empresa; })) return m.empresa;
    var e = cfg.empresas.filter(function (x) { return (x.areas || []).indexOf(m.area) >= 0; })[0];
    return e ? e.id : "";
}
export function contaDe(m, cfg, emp) {
    if (m.conta && cfg.contas.some(function (c) { return c.id === m.conta; })) return m.conta;
    if (m.conta) { var pn = cfg.contas.filter(function (c) { return c.nome.toLowerCase() === String(m.conta).toLowerCase(); })[0]; if (pn) return pn.id; }
    var e = cfg.empresas.filter(function (x) { return x.id === emp; })[0];
    return e && e.contas && e.contas[0] || "";
}

/* O painel: saldos das contas, caixa de cada empresa, categorias do mês, cartões e metas */
export function painel(cfg, todos, mes, hojeDia) {
    var contas = {}, empresas = {}, cats = {}, semEmp = { ent: 0, sai: 0 };
    cfg.contas.forEach(function (c) {
        contas[c.id] = { id: c.id, saldo: c.tipo === "cartao" ? 0 : c.saldoIni || 0, entMes: 0, saiMes: 0, aberto: 0, trMes: 0 };
        if (c.tipo === "cartao") { var cc = cicloCartao(c, hojeDia); Object.assign(contas[c.id], { divida: c.saldoIni || 0, ciclo: 0, fecha: cc.fecha, vence: cc.vence }); }
    });
    cfg.empresas.forEach(function (e) { empresas[e.id] = { id: e.id, entMes: 0, saiMes: 0, aReceber: 0, aPagar: 0, saldo: 0, entAno: 0, saiAno: 0 }; });
    var ano = mes.slice(0, 4), fim = mes + "-31";
    todos.forEach(function (m) {
        var emp = empresaDe(m, cfg), ct = contaDe(m, cfg, emp), C = contas[ct], E = empresas[emp], sai = m.tipo === "saida", v = m.v || 0;
        if (m.pago) {
            if (C && m.dia) {
                var conta = cfg.contas.filter(function (c) { return c.id === ct; })[0];
                if (!conta.dataIni || m.dia >= conta.dataIni) {
                    if (conta.tipo === "cartao") {
                        if (sai && m.dia.slice(0, 7) === mes) C.saldo += v;
                        if (m.dia <= hojeDia) { C.divida += sai ? v : -v; if (m.dia > C.fecha) C.ciclo += sai ? v : -v; }
                    } else C.saldo += sai ? -v : v;
                }
                if (m.dia.slice(0, 7) === mes) { if (sai) C.saiMes += v; else C.entMes += v; }
            }
            if (m.dia && m.dia.slice(0, 7) === mes) {
                if (E) { if (sai) E.saiMes += v; else E.entMes += v; } else if (sai) semEmp.sai += v; else semEmp.ent += v;
                var k = (m.cat || "") + "|" + (sai ? "s" : "e");
                if (!m.resumoMes) { var cx = cats[k] = cats[k] || { cat: m.cat || "", tipo: sai ? "saida" : "entrada", v: 0, n: 0, subs: {}, areas: {} }; cx.v += v; cx.n++; if (m.subcat) cx.subs[m.subcat] = r2((cx.subs[m.subcat] || 0) + v); if (!m.cat) cx.areas[m.area || "outro"] = r2((cx.areas[m.area || "outro"] || 0) + v); }
                else { var ka = "|e", ca = cats[ka] = cats[ka] || { cat: "", tipo: "entrada", v: 0, n: 0, subs: {}, areas: {} }; ca.v += v; ca.n++; ca.areas.assinaturas = r2((ca.areas.assinaturas || 0) + v); }
            }
            if (E && m.dia && m.dia.slice(0, 4) === ano) { if (sai) E.saiAno += v; else E.entAno += v; }
        } else if (!m.dia || m.dia <= fim) {
            if (E) { if (sai) E.aPagar += v; else E.aReceber += v; }
            if (C && sai) C.aberto += v;
        }
    });
    /* ⇄ Transferências: só mudam o dinheiro de lugar (pagar a fatura do cartão também) */
    (cfg.transf || []).forEach(function (t) {
        var cd = cfg.contas.filter(function (c) { return c.id === t.de; })[0], cp = cfg.contas.filter(function (c) { return c.id === t.para; })[0];
        if (cd && contas[cd.id] && (!cd.dataIni || t.dia >= cd.dataIni)) contas[cd.id].saldo -= t.v;
        if (cp && contas[cp.id] && (!cp.dataIni || t.dia >= cp.dataIni)) { if (cp.tipo === "cartao") { if (t.dia <= hojeDia) contas[cp.id].divida -= t.v; } else contas[cp.id].saldo += t.v; }
        if (t.dia.slice(0, 7) === mes) { if (contas[t.de]) contas[t.de].trMes -= t.v; if (contas[t.para]) contas[t.para].trMes += t.v; }
    });
    var faturas = [];
    cfg.contas.forEach(function (c) {
        if (c.tipo !== "cartao") return;
        var C = contas[c.id]; C.divida = r2(C.divida); C.ciclo = r2(Math.max(0, C.ciclo));
        C.fechada = r2(Math.max(0, C.divida - C.ciclo)); C.disponivel = c.limite ? r2(c.limite - C.divida) : 0;
        if (C.fechada > 0.009 && c.ativa !== false) faturas.push({ id: c.id, v: C.fechada, vence: C.vence, atrasada: !!C.vence && C.vence < hojeDia });
    });
    var reservado = {};
    var metas = cfg.metas.map(function (mt) {
        var guardado = 0, noMes = 0;
        (mt.hist || []).forEach(function (h) { guardado += h.v; if (h.dia.slice(0, 7) === mes) noMes += h.v; });
        guardado = r2(guardado); noMes = r2(noMes);
        if (mt.conta) reservado[mt.conta] = r2((reservado[mt.conta] || 0) + guardado);
        var falta = mt.alvo ? r2(Math.max(0, mt.alvo - guardado)) : 0, mesesAte = 0;
        if (mt.prazo && mt.prazo > hojeDia) mesesAte = Math.max(1, (+mt.prazo.slice(0, 4) - +hojeDia.slice(0, 4)) * 12 + (+mt.prazo.slice(5, 7) - +hojeDia.slice(5, 7)));
        return { id: mt.id, guardado: guardado, noMes: noMes, falta: falta, pct: mt.alvo ? Math.min(100, Math.round(guardado / mt.alvo * 100)) : 0,
            porMesPrazo: mesesAte && falta ? r2(falta / mesesAte) : 0, faltaMes: mt.mensal ? r2(Math.max(0, mt.mensal - noMes)) : 0 };
    });
    var lc = Object.keys(contas).map(function (k) {
        var c = contas[k]; ["saldo", "entMes", "saiMes", "aberto", "trMes"].forEach(function (x) { c[x] = r2(c[x]); });
        c.reservado = reservado[k] || 0; c.livre = r2(c.saldo - c.reservado); return c;
    });
    var le = Object.keys(empresas).map(function (k) {
        var e = empresas[k], cf = cfg.empresas.filter(function (x) { return x.id === k; })[0];
        ["entMes", "saiMes", "aReceber", "aPagar", "entAno", "saiAno"].forEach(function (x) { e[x] = r2(e[x]); });
        e.saldo = r2((cf.contas || []).reduce(function (s, id) { var c = contas[id]; return s + (c ? c.saldo : 0); }, 0));
        e.fatura = r2((cf.cartoes || []).reduce(function (s, id) { var c = contas[id]; return s + (c ? c.saldo : 0); }, 0));
        return e;
    });
    var lcat = Object.keys(cats).map(function (k) { var c = cats[k]; c.v = r2(c.v); return c; }).sort(function (a, b) { return b.v - a.v; });
    var tot = lc.reduce(function (s, c) { var cf = cfg.contas.filter(function (x) { return x.id === c.id; })[0]; return s + (cf.tipo === "cartao" ? 0 : c.saldo); }, 0);
    var res = metas.reduce(function (s, m) { return s + m.guardado; }, 0);
    return { contas: lc, empresas: le, cats: lcat, metas: metas, faturas: faturas, aPagarFaturas: r2(faturas.reduce(function (s, f) { return s + f.v; }, 0)),
        dividaCartoes: r2(cfg.contas.reduce(function (s, c) { return s + (c.tipo === "cartao" ? Math.max(0, contas[c.id].divida) : 0); }, 0)), semEmpresa: { ent: r2(semEmp.ent), sai: r2(semEmp.sai) },
        patrimonio: r2(tot), reservado: r2(res), livre: r2(tot - res),
        reservarMes: r2(cfg.metas.reduce(function (s, m) { return s + (m.mensal || 0); }, 0)) };
}

/* ---------- 📅 Lembretes na agenda (só o admin): guardar nas metas e pagar a fatura do cartão ---------- */
export function lembretesFin(cfg, de, ate, hojeDia) {
    var r = [], mesHoje = hojeDia.slice(0, 7);
    var a = +de.slice(0, 4), m = +de.slice(5, 7), meses = [];
    for (var i = 0; i < 14; i++) { var mm = diaNoMes(a, m + i, 1).slice(0, 7); if (mm > ate.slice(0, 7)) break; if (mm >= mesHoje) meses.push(mm); }
    function dentro(d) { return d >= de && d <= ate; }
    function rs(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ","); }
    (cfg.metas || []).forEach(function (mt) {
        if (!(mt.mensal > 0) || !(mt.diaGuardar > 0)) return;
        meses.forEach(function (mm) {
            var d = diaNoMes(+mm.slice(0, 4), +mm.slice(5, 7), mt.diaGuardar); if (!dentro(d)) return;
            var noMes = (mt.hist || []).reduce(function (s, h) { return s + (h.dia.slice(0, 7) === mm ? h.v : 0); }, 0), falta = r2(mt.mensal - noMes);
            if (falta <= 0.009) return;
            r.push({ id: "finmeta-" + mt.id + "-" + mm, fonte: "financeiro", t: (mt.ic || "🐷") + " Guardar " + rs(falta) + " — " + String(mt.nome).slice(0, 60),
                sub: "Financeiro: " + (mt.tipo === "cofrinho" ? "cofrinho" : "meta") + " (reservar " + rs(mt.mensal) + " por mês)", dia: d, ini: "", fim: "", quem: "admin", link: "/financeiro/#metas" });
        });
    });
    (cfg.contas || []).forEach(function (c) {
        if (c.tipo !== "cartao" || c.ativa === false || !(c.diaVence > 0)) return;
        meses.forEach(function (mm) {
            var d = diaNoMes(+mm.slice(0, 4), +mm.slice(5, 7), c.diaVence); if (!dentro(d)) return;
            var ini = new Date(Date.parse(d + "T12:00:00Z") - 20 * 86400000).toISOString().slice(0, 10);
            if ((cfg.transf || []).some(function (t) { return t.para === c.id && t.dia > ini && t.dia <= d; })) return;   // já pagou
            r.push({ id: "finfat-" + c.id + "-" + mm, fonte: "financeiro", t: "💳 Pagar a fatura — " + String(c.nome).slice(0, 40) + (c.final4 ? " ••" + c.final4 : ""),
                sub: "Financeiro: vence hoje · o valor está na aba Contas", dia: d, ini: "", fim: "", quem: "admin", link: "/financeiro/#contas" });
        });
    });
    return r;
}
