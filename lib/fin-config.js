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
   🎯 Metas (21/dez/2026): cada meta também tem grupo ("produto" | "grande" | "reserva" | "servico" | "lazer"; cofrinho fica sem), link,
     feita ("AAAA-MM-DD" quando concluiu: sai do planejado e o guardado deixa de contar como reservado) e
     mudMensal: [ { dia, de, para } ] (quando o valor por mês mudou). O prazo é calculado: falta ÷ valor por mês.
     compras:  [ { id, nome, v (preço que espera pagar), link, obs, prio (1 alta, 2 normal, 3 baixa), criado,
                   mes ("AAAA-MM" = escolhida para as compras daquele mês, "" = só na lista), comprado: { dia, v } | null } ]
               🛒 Compras do mês: a lista de desejos; perto da promoção da Shopee de cada mês (1/1, 2/2 ... 12/12)
               a agenda avisa para escolher o que vai comprar no mês.
     escolhas: { "AAAA-MM": "AAAA-MM-DD" }   quando escolheu as compras daquele mês (o aviso para de aparecer)
     regra:    { pct (quanto do que sobra pode ir para metas e compras, padrão 50), empresas: [ids] (de quais empresas conta
                 o que sobra; vazio = todas), avisoDias (quantos dias antes da data da Shopee avisa, padrão 3),
                 nomeCompras (nome da seção, padrão "Compras do mês") }
               Nunca bloqueia: a página só avisa quando passa do limite.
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
    ["volt", "⚡", "Volt (Elétrica e Automação)", "#CA8A04", ["eletrica"]],
    ["vigia", "🛡️", "Vigia (Segurança e Câmeras)", "#7C3AED", ["seguranca"]],
    ["pessoal", "🏠", "Pessoal e casa", "#16A34A", ["outro", "assinaturas"]]
];

export function regraPadrao() { return { pct: 50, empresas: [], avisoDias: 3, nomeCompras: "Compras do mês" }; }
export function finPadrao() {
    return {
        contas: [{ id: "dinheiro", nome: "Dinheiro (carteira)", tipo: "dinheiro", banco: "", final4: "", saldoIni: 0, dataIni: "", cor: "#16A34A", ativa: true }],
        empresas: EMPRESAS_PADRAO.map(function (e) { return { id: e[0], ic: e[1], nome: e[2], cor: e[3], areas: e[4].slice(), contas: [], cartoes: [] }; }),
        cats: CATS_PADRAO.map(function (c) { var id = slugF(c[2]); return { id: id, tipo: c[0], ic: c[1], nome: c[2], subs: c[3].map(function (s) { return { id: slugF(s), nome: s }; }) }; }),
        metas: [], transf: [], compras: [], escolhas: {}, regra: regraPadrao()
    };
}
export async function lerFin(env) {
    var t = await env.DADOS.get(CH_FIN), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    if (!d || !Array.isArray(d.contas)) d = finPadrao();
    ["contas", "empresas", "cats", "metas", "transf", "compras", "cofreRegras", "naoCofre"].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; });
    if (!d.escolhas || typeof d.escolhas !== "object" || Array.isArray(d.escolhas)) d.escolhas = {};
    d.regra = Object.assign(regraPadrao(), d.regra && typeof d.regra === "object" ? d.regra : {});
    return d;
}
export async function gravarFin(env, d) { await env.DADOS.put(CH_FIN, JSON.stringify(d)); }

/* ---------- O que vem da página, conferido ---------- */
function dia(v) { return DIA_OK.test(v || "") ? v : ""; }
function diaMes(v) { var n = parseInt(v, 10); return n >= 1 && n <= 31 ? n : 0; }
/* 🎨 Cor de cada banco, a mais parecida com a do próprio banco (Farley, 28/dez/2026). Cartão: a cor do cartão daquele banco. */
var CORES_BANCO = [
    [/banco do brasil|\bbb\b|ourocard/i, "#FCDA00", "#0038A8"],
    [/\bc6\b|bandeirado/i, "#242424", "#4A4A4A"],
    [/picpay/i, "#21C25E", "#11A84A"],
    [/mercado ?pago/i, "#00B1EA", "#009EE3"],
    [/infinite ?pay/i, "#00D56B", "#111111"],
    [/\binter\b/i, "#FF7A00", "#FF7A00"],
    [/sicoob/i, "#00AE9D", "#003641"],
    [/nubank|\bnu\b/i, "#820AD1", "#820AD1"],
    [/caixa/i, "#005CA9", "#F39200"],
    [/bradesco/i, "#CC092F", "#CC092F"],
    [/ita[uú]/i, "#EC7000", "#003399"],
    [/santander/i, "#EC0000", "#EC0000"]
];
export function corDoBanco(texto, cartao) {
    var t = String(texto || "");
    for (var i = 0; i < CORES_BANCO.length; i++) if (CORES_BANCO[i][0].test(t)) return CORES_BANCO[i][cartao ? 2 : 1];
    return "";
}
/* Cores padrão dos cofrinhos, uma para cada (ordem fixa) */
export var CORES_COFRE = ["#F97316", "#EC4899", "#8B5CF6", "#14B8A6", "#F59E0B", "#0EA5E9", "#84CC16", "#EF4444", "#6366F1", "#06B6D4"];
/* Uma vez (cfg.coresV1): bancos e cartões ganham a cor do banco; cofrinhos, uma cor da lista cada (Farley, 28/dez/2026) */
export function aplicarCores(cfg) {
    var n = 0;
    (cfg.contas || []).forEach(function (c) {
        if (c.cofre) { c.cor = corAM(c.nome) || CORES_COFRE[n++ % CORES_COFRE.length]; return; }
        if (c.tipo === "dinheiro") return;
        var k = corDoBanco(c.nome + " " + c.banco, c.tipo === "cartao"); if (k) c.cor = k;
    });
    cfg.coresV1 = Date.now();
}
/* 🎨 Os cofrinhos da AM (Azul Marinho) em tons de azul (Farley, 28/dez/2026): AM Informática no azul-marinho do site,
   os outros um pouco mais claros, um de cada vez. Vale uma vez (cfg.coresV2) e para cofrinho novo da AM. */
var TONS_AM = ["#0F1F47", "#1A3366", "#24467F", "#2E5A99", "#3A6EB3", "#4A82C7", "#5C95D6"];
var ORDEM_AM = ["informatica", "volt", "vigia", "esporte", "assinatura"];
function semAcento(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
export function corAM(nome, ja) {
    var n = semAcento(nome); if (!/^am\b/.test(n)) return "";
    for (var i = 0; i < ORDEM_AM.length; i++) if (n.indexOf(ORDEM_AM[i]) >= 0) return TONS_AM[i];
    return TONS_AM[Math.min(ORDEM_AM.length + (ja || 0), TONS_AM.length - 1)];
}
export function aplicarCoresAM(cfg) {
    var extra = 0;
    (cfg.contas || []).forEach(function (c) {
        if (!c.cofre) return;
        var k = corAM(c.nome, extra); if (!k) return;
        if (TONS_AM.indexOf(k) >= ORDEM_AM.length) extra++;
        c.cor = k;
    });
    cfg.coresV2 = Date.now();
}

export function limparConta(x, cfg) {
    x = x || {};
    var tipo = ["banco", "cartao", "dinheiro"].indexOf(x.tipo) >= 0 ? x.tipo : "banco";
    var o = { id: IDF.test(x.id || "") && cfg.contas.some(function (c) { return c.id === x.id; }) ? x.id : novoIdF(x.nome || tipo, cfg.contas),
        nome: linha(x.nome, 40), tipo: tipo, banco: linha(x.banco, 40),
        /* só os 4 últimos dígitos: o número inteiro do cartão ou da conta nunca fica guardado */
        final4: String(x.final4 || "").replace(/\D/g, "").slice(-4),
        saldoIni: tipo === "cartao" ? valorF(x.saldoIni) : valorF(x.saldoIni, true), dataIni: dia(x.dataIni), cor: COR_OK.test(x.cor || "") ? x.cor : "#0B7FB0", ativa: x.ativa !== false };
    if (tipo === "cartao") {
        o.limite = valorF(x.limite); o.diaFecha = diaMes(x.diaFecha); o.diaVence = diaMes(x.diaVence);
        /* 🔔 lembrar N dias antes do vencimento e de qual conta ele paga (Farley, 31/dez/2026: Inter vence dia 25, paga pelo
           Mercado Pago, lembrete no dia 24 com o valor da fatura do momento) */
        var ld = parseInt(x.lembrarDias, 10); if (ld > 0 && ld <= 10) o.lembrarDias = ld;
        if (cfg.contas.some(function (c) { return c.id === x.pagaDe && c.tipo === "banco"; })) o.pagaDe = x.pagaDe;
    }
    /* 🐷 Cofrinho (28/dez/2026): conta de banco que o Open Finance não mostra (ex.: cofrinho do Mercado Pago).
       mae = a conta do banco onde ele fica; palavras = o que aparece no extrato quando o dinheiro vai ou volta dele. */
    if (tipo === "banco" && x.cofre) {
        o.cofre = true;
        o.mae = cfg.contas.some(function (c) { return c.id === x.mae && c.tipo === "banco" && !c.cofre && c.id !== o.id; }) ? x.mae : "";
        o.palavras = linha(x.palavras, 120);
    }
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
        var sp = paraOk(s.para, cfg);
        if (subs.length < 40) subs.push(sp.length ? { id: id, nome: nome, para: sp } : { id: id, nome: nome });
    });
    var o = { id: antes ? antes.id : novoIdF(x.nome || "categoria", cfg.cats), nome: linha(x.nome, 40) || "Categoria", ic: ic(x.ic, "📂"),
        tipo: x.tipo === "entrada" ? "entrada" : "saida", subs: subs };
    /* 📍 onde aparece no lançamento (28/dez/2026): "pessoas", "casa", "eventos" e ids das empresas; vazio = em todos */
    var pa = x.para === undefined && antes ? antes.para || [] : paraOk(x.para, cfg);
    if (pa.length) o.para = pa;
    return o;
}
var GRUPOS = ["produto", "grande", "reserva", "servico", "lazer"];   // servico (curso, autoescola) e lazer (viagem, passeio): 23/dez/2026
export function limparMeta(x, cfg) {
    x = x || {};
    var antes = cfg.metas.filter(function (m) { return m.id === x.id; })[0];
    var tipo = x.tipo === "cofrinho" ? "cofrinho" : "meta", grupo = tipo === "cofrinho" ? "" : GRUPOS.indexOf(x.grupo) >= 0 ? x.grupo : antes && antes.grupo || "produto";
    var o = { id: antes ? antes.id : novoIdF(x.nome || "meta", cfg.metas), nome: linha(x.nome, 60) || "Meta",
        ic: ic(x.ic, tipo === "cofrinho" ? "🐷" : grupo === "reserva" ? "🛟" : grupo === "grande" ? "🏠" : grupo === "servico" ? "🎓" : grupo === "lazer" ? "✈️" : "🛍️"),
        tipo: tipo, grupo: grupo, alvo: valorF(x.alvo), mensal: valorF(x.mensal), prazo: dia(x.prazo), link: linkOk(x.link),
        conta: cfg.contas.some(function (c) { return c.id === x.conta && c.tipo !== "cartao"; }) ? x.conta : "", obs: linha(x.obs, 300),
        diaGuardar: x.diaGuardar === undefined && antes ? antes.diaGuardar || 0 : Math.min(diaMes(x.diaGuardar), 28),
        feita: x.feita === undefined ? (antes && antes.feita) || "" : dia(x.feita),
        mudMensal: antes ? (antes.mudMensal || []).slice(-30) : [],
        hist: antes ? antes.hist || [] : [] };
    /* 26/dez/2026 (Farley): ⭐ prioridade (1 alta, 2 normal, 3 baixa), 📂 para onde vai na agenda (grupo e subcategoria:
       ex. som do laboratório → 💻 Informática › Laboratório), 👥 de quem é (eu, ela ou os dois) e 🧩 kit (vários itens numa meta).
       A meta pode ter só o nome (sem valor e sem data): vira tarefa sem data e vai para a agenda quando ganhar data. */
    /* 26/dez/2026 (Farley: "a prioridade da meta igual à da tarefa, e a estrela de importante"): pr = 0 nenhuma, 1 🔵 baixa,
       2 🟠 média, 3 🔴 alta (a mesma das tarefas) e ⭐ flag. "prio" (1 alta, 2 normal, 3 baixa) era o jeito antigo do mesmo dia. */
    var prV = parseInt(x.pr, 10), velha = +x.prio || (antes && +antes.prio) || 0;
    o.pr = prV >= 0 && prV <= 3 ? prV : antes && antes.pr != null ? antes.pr : velha === 1 ? 3 : velha === 3 ? 1 : 0;
    o.flag = x.flag !== undefined ? x.flag === true : !!(antes && antes.flag);
    o.dest = (Array.isArray(x.dest) ? x.dest : antes && x.dest === undefined ? antes.dest || [] : []).slice(0, 4).map(function (d) {
        return { lista: /^[a-z0-9]{3,40}$/.test(d && d.lista || "") ? d.lista : "", subcat: /^[a-z0-9]{3,40}$/.test(d && d.subcat || "") ? d.subcat : "" };
    }).filter(function (d) { return d.lista; });
    o.quem = ["eu", "ela", "ambos"].indexOf(x.quem) >= 0 ? x.quem : antes && antes.quem || "eu";
    /* 26/dez/2026 (Farley): meta "minha" pode ser 🔒 só dele (a Nayane vê "Ocupado" na agenda) ou ela vê, igual às tarefas.
       particular: false = ela vê; qualquer outro valor = só ele (era o jeito de antes). */
    o.particular = x.particular !== undefined ? x.particular !== false : !(antes && antes.particular === false);
    /* 🧩 kit: cada item tem id (para ir sozinho para as compras do mês) e prioridade pr (0 nenhuma, 1 baixa, 2 média, 3 alta) */
    var usados = {};
    o.itens = (Array.isArray(x.itens) ? x.itens : antes && x.itens === undefined ? antes.itens || [] : []).slice(0, 30).map(function (i) {
        var id = /^[a-z0-9]{3,20}$/.test(i && i.id || "") && !usados[i.id] ? i.id : "";
        while (!id || usados[id]) id = Math.random().toString(36).slice(2, 8) + "i";
        usados[id] = 1;
        var pr = parseInt(i && i.pr, 10);
        return { id: id, nome: linha(i && i.nome, 80), v: valorF(i && i.v), link: linkOk(i && i.link), ok: !!(i && i.ok), pr: pr >= 0 && pr <= 3 ? pr : 0 };
    }).filter(function (i) { return i.nome; });
    if (o.itens.length && !o.alvo) o.alvo = Math.round(o.itens.reduce(function (s, i) { return s + i.v; }, 0) * 100) / 100;
    if (antes && antes.tarefa) o.tarefa = antes.tarefa;
    if (antes && antes.comprasMes) o.comprasMes = true;   // 🛒 a meta do cofrinho das compras do mês
    /* 📈 o valor por mês mudou: fica anotado (o prazo é recalculado sozinho) */
    if (antes && (antes.mensal || 0) !== o.mensal) o.mudMensal.push({ dia: hojeF(), de: antes.mensal || 0, para: o.mensal });
    return o;
}
function linkOk(v) { var s = String(v || "").trim().slice(0, 400); return /^https:\/\/[^\s<>"']+$/i.test(s) ? s : ""; }
/* 🛒 Item da lista de compras do mês */
export function limparCompra(x, cfg) {
    x = x || {};
    var antes = cfg.compras.filter(function (c) { return c.id === x.id; })[0];
    var mes = /^\d{4}-\d{2}$/.test(x.mes || "") ? x.mes : x.mes === undefined && antes ? antes.mes || "" : "";
    return { id: antes ? antes.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nome: linha(x.nome, 80) || "Item",
        v: valorF(x.v), link: linkOk(x.link), obs: linha(x.obs, 200), prio: [1, 2, 3].indexOf(+x.prio) >= 0 ? +x.prio : 2,
        criado: antes ? antes.criado : hojeF(), mes: mes, comprado: antes ? antes.comprado || null : null,
        /* 🎯 item que veio de uma meta (escolhido em 📝 Escolher as compras): comprar conclui a meta */
        metaId: x.metaId !== undefined ? (cfg.metas.some(function (m) { return m.id === x.metaId; }) ? x.metaId : "") : antes && antes.metaId || "",
        /* 🧩 só um item do kit da meta (26/dez/2026): comprar marca o item, a meta continua aberta */
        itemId: (function () {
            var mid = x.metaId !== undefined ? x.metaId : antes && antes.metaId, iid = x.itemId !== undefined ? x.itemId : antes && antes.itemId;
            var mt = mid && cfg.metas.filter(function (m) { return m.id === mid; })[0];
            return mt && iid && (mt.itens || []).some(function (i) { return i.id === iid; }) ? iid : "";
        })() };
}
export function limparRegra(x, cfg) {
    x = x || {};
    var p = parseInt(x.pct, 10), a = parseInt(x.avisoDias, 10);
    return { pct: p >= 0 && p <= 100 ? p : 50, avisoDias: a >= 0 && a <= 15 ? a : 3,
        empresas: (Array.isArray(x.empresas) ? x.empresas : []).filter(function (id, i, l) { return cfg.empresas.some(function (e) { return e.id === id; }) && l.indexOf(id) === i; }),
        nomeCompras: linha(x.nomeCompras, 40) || "Compras do mês" };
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
    /* 🐷 o cofrinho nunca é "a primeira conta da empresa": o dinheiro só chega nele por transferência */
    var ids = (e && e.contas || []).filter(function (id) { return !cfg.contas.some(function (c) { return c.id === id && c.cofre; }); });
    return ids[0] || "";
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
    var reservado = {}, mesHoje = hojeDia.slice(0, 7);
    var metas = cfg.metas.map(function (mt) {
        var guardado = 0, noMes = 0, noMesHoje = 0, m3 = 0, de3 = maisMesF(mesHoje, -3);
        (mt.hist || []).forEach(function (h) {
            var hm = h.dia.slice(0, 7); guardado += h.v;
            if (hm === mes) noMes += h.v;
            if (hm === mesHoje) noMesHoje += h.v;
            if (h.v > 0 && hm >= de3 && hm < mesHoje) m3 += h.v;
        });
        guardado = r2(guardado); noMes = r2(noMes);
        if (mt.conta && !mt.feita) reservado[mt.conta] = r2((reservado[mt.conta] || 0) + guardado);
        var falta = mt.alvo ? r2(Math.max(0, mt.alvo - guardado)) : 0, mesesAte = 0;
        if (mt.prazo && mt.prazo > hojeDia) mesesAte = Math.max(1, (+mt.prazo.slice(0, 4) - +hojeDia.slice(0, 4)) * 12 + (+mt.prazo.slice(5, 7) - +hojeDia.slice(5, 7)));
        return Object.assign({ id: mt.id, guardado: guardado, noMes: noMes, falta: falta, pct: mt.alvo ? Math.min(100, Math.round(guardado / mt.alvo * 100)) : 0,
            porMesPrazo: mesesAte && falta ? r2(falta / mesesAte) : 0, faltaMes: mt.mensal && !mt.feita ? r2(Math.max(0, mt.mensal - noMes)) : 0, media3: r2(m3 / 3), feita: mt.feita || "" },
            mt.feita ? {} : previsaoMeta(falta, mt.mensal, r2(noMesHoje), mesHoje));
    });
    var lc = Object.keys(contas).map(function (k) {
        var c = contas[k]; ["saldo", "entMes", "saiMes", "aberto", "trMes"].forEach(function (x) { c[x] = r2(c[x]); });
        c.reservado = reservado[k] || 0; c.livre = r2(c.saldo - c.reservado); return c;
    });
    var le = Object.keys(empresas).map(function (k) {
        var e = empresas[k], cf = cfg.empresas.filter(function (x) { return x.id === k; })[0];
        ["entMes", "saiMes", "aReceber", "aPagar", "entAno", "saiAno"].forEach(function (x) { e[x] = r2(e[x]); });
        e.saldo = r2((cf.contas || []).reduce(function (s, id) { var c = contas[id]; return s + (c ? c.saldo : 0); }, 0));
        e.cofre = r2((cf.contas || []).reduce(function (s, id) { var c = contas[id], k = cfg.contas.filter(function (x) { return x.id === id; })[0]; return s + (c && k && k.cofre ? c.saldo : 0); }, 0));
        e.fatura = r2((cf.cartoes || []).reduce(function (s, id) { var c = contas[id]; return s + (c ? c.saldo : 0); }, 0));
        return e;
    });
    var lcat = Object.keys(cats).map(function (k) { var c = cats[k]; c.v = r2(c.v); return c; }).sort(function (a, b) { return b.v - a.v; });
    var tot = lc.reduce(function (s, c) { var cf = cfg.contas.filter(function (x) { return x.id === c.id; })[0]; return s + (cf.tipo === "cartao" || cf.ativa === false ? 0 : c.saldo); }, 0);   /* ⏸️ conta inativa não entra no total */
    var res = metas.reduce(function (s, m) { return s + (m.feita ? 0 : m.guardado); }, 0);
    return { contas: lc, empresas: le, cats: lcat, metas: metas, faturas: faturas, aPagarFaturas: r2(faturas.reduce(function (s, f) { return s + f.v; }, 0)),
        dividaCartoes: r2(cfg.contas.reduce(function (s, c) { return s + (c.tipo === "cartao" && c.ativa !== false ? Math.max(0, contas[c.id].divida) : 0); }, 0)), semEmpresa: { ent: r2(semEmp.ent), sai: r2(semEmp.sai) },
        patrimonio: r2(tot), reservado: r2(res), livre: r2(tot - res),
        reservarMes: r2(cfg.metas.reduce(function (s, m) { return s + (ativaMeta(m, metas) ? m.mensal || 0 : 0); }, 0)) };
}

/* ---------- 🎯 Metas: prazo calculado e o que sobra no mês ---------- */
export function maisMesF(m, n) { var a = +m.slice(0, 4), mm = +m.slice(5, 7) - 1 + n; a += Math.floor(mm / 12); mm = ((mm % 12) + 12) % 12; return a + "-" + String(mm + 1).padStart(2, "0"); }
function difMes(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }
/* Quando chega guardando o valor por mês: se ainda falta guardar este mês, conta este mês como o primeiro */
export function previsaoMeta(falta, mensal, noMesHoje, mesHoje) {
    if (!(falta > 0.009)) return { meses: 0, previsao: mesHoje, chegou: true };
    if (!(mensal > 0)) return { meses: 0, previsao: "" };
    var esteMes = Math.max(0, mensal - Math.max(0, noMesHoje)), resto = Math.max(0, falta - esteMes);
    var n = Math.ceil(r2(resto / mensal) - 1e-9), prev = maisMesF(mesHoje, n);
    return { meses: difMes(mesHoje, prev) + (esteMes > 0 ? 1 : 0), previsao: prev };
}
/* Meta que ainda pede dinheiro todo mês: não concluída e (cofrinho ou ainda falta) */
function ativaMeta(m, calc) {
    if (m.feita) return false;
    var c = (calc || []).filter(function (x) { return x.id === m.id; })[0];
    return m.tipo === "cofrinho" || !m.alvo || !c || c.falta > 0.009;
}
/* O que sobrou (entrou − saiu) nos 3 meses completos antes do mês escolhido, só das empresas escolhidas na regra.
   Limite para metas e compras = pct% da média. Nunca bloqueia nada: a página só avisa. */
export function sobraMetas(cfg, todos, mes, hojeDia, calcMetas) {
    var R = cfg.regra || regraPadrao(), emps = R.empresas || [], mesHoje = hojeDia.slice(0, 7), lista = [], porMes = {};
    for (var i = 3; i >= 1; i--) { var mm = maisMesF(mes, -i); if (mm < mesHoje) { porMes[mm] = { mes: mm, ent: 0, sai: 0, n: 0 }; lista.push(porMes[mm]); } }
    var atual = { mes: mes, ent: 0, sai: 0, n: 0 };
    todos.forEach(function (x) {
        if (!x.pago || !x.dia) return;
        var mm = x.dia.slice(0, 7), M = porMes[mm] || (mm === mes ? atual : null); if (!M) return;
        if (emps.length && emps.indexOf(empresaDe(x, cfg)) < 0) return;
        if (x.tipo === "saida") M.sai += x.v || 0; else M.ent += x.v || 0;
        M.n++;
    });
    var comHist = lista.filter(function (m) { return m.n > 0; });
    lista.concat([atual]).forEach(function (m) { m.ent = r2(m.ent); m.sai = r2(m.sai); m.sobra = r2(m.ent - m.sai); });
    var base = comHist.length ? r2(comHist.reduce(function (s, m) { return s + m.sobra; }, 0) / comHist.length) : 0;
    var saiMedia = comHist.length ? r2(comHist.reduce(function (s, m) { return s + m.sai; }, 0) / comHist.length) : 0;
    var limite = base > 0 ? r2(base * (R.pct || 0) / 100) : 0;
    var metasMes = 0, depositos = 0, comprasMes = 0, comprasFeitas = 0;
    (cfg.metas || []).forEach(function (m) {
        if (ativaMeta(m, calcMetas)) metasMes += m.mensal || 0;
        (m.hist || []).forEach(function (h) { if (h.v > 0 && h.dia.slice(0, 7) === mes) depositos += h.v; });
    });
    (cfg.compras || []).forEach(function (c) {
        if (c.mes === mes) comprasMes += c.comprado ? c.comprado.v || 0 : c.v || 0;
        if (c.comprado && (c.comprado.dia || "").slice(0, 7) === mes) comprasFeitas += c.comprado.v || 0;
    });
    var reserva = (cfg.metas || []).filter(function (m) { return m.grupo === "reserva" && !m.feita; })[0], rc = null;
    if (reserva) { var cr = (calcMetas || []).filter(function (x) { return x.id === reserva.id; })[0] || {}; rc = { id: reserva.id, pct: cr.pct || 0, completa: !!reserva.alvo && (cr.falta || 0) <= 0.009 }; }
    return { meses: lista, atual: atual, base: base, temHist: comHist.length, saiMedia: saiMedia, pct: R.pct, limite: limite,
        metasMes: r2(metasMes), comprasMes: r2(comprasMes), planejado: r2(metasMes + comprasMes),
        depositos: r2(depositos), comprasFeitas: r2(comprasFeitas), feito: r2(depositos + comprasFeitas),
        reservaSug: saiMedia > 0 ? Math.ceil(saiMedia * 3 / 100) * 100 : 0, reserva: rc };
}

/* ---------- 📅 Lembretes na agenda (só o admin): guardar nas metas e pagar a fatura do cartão ---------- */
export function lembretesFin(cfg, de, ate, hojeDia, faturasBco) {
    var r = [], mesHoje = hojeDia.slice(0, 7);
    var a = +de.slice(0, 4), m = +de.slice(5, 7), meses = [];
    for (var i = 0; i < 14; i++) { var mm = diaNoMes(a, m + i, 1).slice(0, 7); if (mm > ate.slice(0, 7)) break; if (mm >= mesHoje) meses.push(mm); }
    function dentro(d) { return d >= de && d <= ate; }
    function rs(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ","); }
    (cfg.metas || []).forEach(function (mt) {
        if (!(mt.mensal > 0) || !(mt.diaGuardar > 0) || mt.feita) return;
        meses.forEach(function (mm) {
            var d = diaNoMes(+mm.slice(0, 4), +mm.slice(5, 7), mt.diaGuardar); if (!dentro(d)) return;
            var noMes = (mt.hist || []).reduce(function (s, h) { return s + (h.dia.slice(0, 7) === mm ? h.v : 0); }, 0), falta = r2(mt.mensal - noMes);
            if (falta <= 0.009) return;
            r.push({ id: "finmeta-" + mt.id + "-" + mm, fonte: "financeiro", t: (mt.ic || "🐷") + " Guardar " + rs(falta) + " — " + String(mt.nome).slice(0, 60),
                sub: "Financeiro: " + (mt.tipo === "cofrinho" ? "cofrinho" : "meta") + " (reservar " + rs(mt.mensal) + " por mês)", dia: d, ini: "", fim: "", quem: "admin", link: "/financeiro/#metas" });
        });
    });
    /* 🛒 Compras do mês: N dias antes da promoção da Shopee (1/1, 2/2 ... 12/12), escolher o que comprar; no dia, lembrar do que escolheu */
    var R = cfg.regra || regraPadrao(), nomeC = R.nomeCompras || "Compras do mês", naLista = (cfg.compras || []).filter(function (c) { return !c.comprado; });
    for (var k = 0; k < 15; k++) {
        var pm = maisMesF(mesHoje, k); if (pm > maisMesF(ate.slice(0, 7), 1)) break;
        var mesN = +pm.slice(5, 7), promo = pm + "-" + String(mesN).padStart(2, "0"), dd = mesN + "/" + mesN;
        var aviso = new Date(Date.parse(promo + "T12:00:00Z") - (R.avisoDias || 0) * 86400000).toISOString().slice(0, 10);
        if (naLista.length && !(cfg.escolhas || {})[pm] && aviso >= hojeDia && dentro(aviso))
            r.push({ id: "fincompras-" + pm, fonte: "financeiro", t: "🛒 Escolher as compras do mês — Shopee " + dd, sub: "Financeiro: " + nomeC + " · " + naLista.length + " na lista para escolher",
                dia: aviso, ini: "08:00", fim: "08:05", quem: "admin", link: "/financeiro/#metas" });
        var esc = naLista.filter(function (c) { return c.mes === pm; });
        if (esc.length && dentro(promo) && promo >= hojeDia)
            r.push({ id: "fincomprar-" + pm, fonte: "financeiro", t: "🛒 Hoje é " + dd + " na Shopee: " + esc.length + (esc.length > 1 ? " compras escolhidas" : " compra escolhida"),
                sub: "Financeiro: " + nomeC + " · " + rs(esc.reduce(function (s, c) { return s + (c.v || 0); }, 0)), dia: promo, ini: "08:00", fim: "08:05", quem: "admin", link: "/financeiro/#metas" });
    }
    (cfg.contas || []).forEach(function (c) {
        if (c.tipo !== "cartao" || c.ativa === false || !(c.diaVence > 0)) return;
        meses.forEach(function (mm) {
            var dv = diaNoMes(+mm.slice(0, 4), +mm.slice(5, 7), c.diaVence), ant = c.lembrarDias || 0;
            var d = ant ? new Date(Date.parse(dv + "T12:00:00Z") - ant * 86400000).toISOString().slice(0, 10) : dv;
            if (!dentro(d) || d < hojeDia) return;
            var ini = new Date(Date.parse(dv + "T12:00:00Z") - 20 * 86400000).toISOString().slice(0, 10);
            if ((cfg.transf || []).some(function (t) { return t.para === c.id && t.dia > ini && t.dia <= dv; })) return;   // já pagou
            /* 💳 valor do momento: a fatura que o banco manda (aberta = soma das compras até agora; fechada = valor final) */
            var fb = faturasBco && faturasBco[c.id], vt = fb && fb.v > 0 && (!fb.venc || fb.venc.slice(0, 7) === mm) ? " · " + rs(fb.v) + (fb.estimado ? " até agora" : "") : "";
            var pg = c.pagaDe && (cfg.contas || []).filter(function (x) { return x.id === c.pagaDe; })[0];
            r.push({ id: "finfat-" + c.id + "-" + mm, fonte: "financeiro", t: "💳 Pagar a fatura — " + String(c.nome).slice(0, 40) + (c.final4 ? " ••" + c.final4 : "") + (pg ? " (pelo " + String(pg.nome).slice(0, 30) + ")" : "") + vt,
                sub: "Financeiro: " + (ant ? "vence " + (ant === 1 ? "amanhã" : "em " + ant + " dias") + ", dia " + dv.slice(8) : "vence hoje") + " · o valor muda com as compras até a fatura fechar (aba Contas)", dia: d, ini: "", fim: "", quem: "admin", link: "/financeiro/#contas" });
        });
    });
    return r;
}

/* =========================================================
   🐷 Cofrinhos e caixa de cada empresa (Farley, 28/dez/2026): "fazer um cofrinho para cada empresa... quando eu fizer
   uma transferência no Mercado Pago da minha conta principal para o cofrinho informática, você entende que está indo
   para a informática e deixa esse dinheiro no caixa da informática."
   - Cada cofrinho é uma conta (tipo banco, cofre: true, mae = conta do banco onde ele fica) ligada à empresa (empresa.contas).
     O caixa da empresa = o que está nas contas dela, o cofrinho junto.
   - Movimento do banco (Open Finance) na conta mãe que vai para um cofrinho ou volta dele vira ⇄ transferência
     (não é entrada nem saída):
       · sozinho, quando o extrato tem cara de cofrinho (reserva, cofrinho, caixinha...) E o nome do cofrinho (palavras);
       · sozinho, quando ele já marcou "sempre" para esse mesmo texto (cofreRegras modo "sempre");
       · senão, aparece em "🐷 Foi para um cofrinho?" no Financeiro, com a sugestão (palavras ou regra "sugerir").
   - cofreRegras: [ { txt (texto do extrato, simplificado), cofre (id da conta), modo: "sempre" | "sugerir" } ]
   - naoCofre:    [ "banco:<conta>:<transação>" ] que ele disse que não é cofrinho
   ========================================================= */
export var PARECE_COFRE = /cofrinho|caixinha|reserv|guardad|retirad|resgat|cofre|porquinho|poupanc|savings|investiment/i;   // "Dinheiro retirado Automóveis" (28/dez/2026)
export function txtCofre(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120); }
export function cofresDe(cfg, mae) { return (cfg.contas || []).filter(function (c) { return c.cofre && c.ativa !== false && (!mae || c.mae === mae); }); }
/* Qual cofrinho é este movimento da conta mãe. modo "sempre" = pode virar transferência sozinho; "sugerir" = só sugere. */
export function acharCofre(cfg, mae, desc, extra) {
    var cofres = cofresDe(cfg, mae); if (!cofres.length) return null;
    var t = txtCofre(desc), generico = PARECE_COFRE.test(t) || PARECE_COFRE.test(String(extra || ""));
    var r = (cfg.cofreRegras || []).filter(function (x) { return x.txt === t && cofres.some(function (c) { return c.id === x.cofre; }); })[0];
    if (r && r.modo === "sempre") return { id: r.cofre, modo: "sempre" };
    /* nome exato do cofrinho no banco (2 palavras ou mais, ex. "AM Informática"): certeza, mesmo sem cara de cofrinho */
    var frase = cofres.filter(function (c) { var f = txtCofre(c.palavras || ""); return f.indexOf(" ") > 0 && f.length >= 7 && (" " + t + " ").indexOf(" " + f + " ") >= 0; });
    if (frase.length) return { id: frase.sort(function (a, z) { return txtCofre(z.palavras).length - txtCofre(a.palavras).length; })[0].id, modo: "sempre" };
    var porNome = cofres.filter(function (c) {
        return txtCofre(c.palavras || "").split(" ").some(function (p) { return p.length >= 3 && !PARECE_COFRE.test(p) && ["meta", "metas", "da", "de", "do"].indexOf(p) < 0 && (" " + t + " ").indexOf(" " + p) >= 0; });
    });
    if (r) return { id: r.cofre, modo: "sugerir" };
    if (!generico) return null;   // só o nome da empresa (ex.: Pix de cliente que cita "informática") não é cofrinho
    if (porNome.length === 1) return { id: porNome[0].id, modo: "sempre" };
    return { id: cofres.length === 1 ? cofres[0].id : "", modo: "sugerir" };
}
/* Movimentos do banco nas contas mães que parecem ir ou voltar de um cofrinho e ainda não foram decididos */
export function pendentesCofre(cfg, lanc) {
    var maes = {}, desde = "9999";
    cofresDe(cfg).forEach(function (c) { if (c.mae) { maes[c.mae] = 1; var d = c.dataIni || "2000-01-01"; if (d < desde) desde = d; } });
    var nao = {}; (cfg.naoCofre || []).forEach(function (k) { nao[k] = 1; });
    var r = [];
    (lanc || []).forEach(function (l) {
        if (!/^banco:/.test(l.origem || "") || l.junto || !maes[l.conta] || nao[l.origem] || !l.dia || l.dia < desde) return;
        var a = acharCofre(cfg, l.conta, l.desc + " " + (l.cli || ""));
        if (!a) return;
        r.push({ id: l.id, dia: l.dia, v: l.v, tipo: l.tipo === "saida" ? "saida" : "entrada", desc: l.desc || "", cli: l.cli || "", conta: l.conta, sug: a.id });
    });
    return r.sort(function (a, z) { return a.dia < z.dia ? 1 : -1; }).slice(0, 50);
}
/* Lançamento do banco → transferência com o cofrinho (guarda o lançamento em t.lanc para dar para desfazer) */
export function lancParaCofre(cfg, l, cofre) {
    var sai = l.tipo === "saida";
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: l.dia, de: sai ? l.conta : cofre.id, para: sai ? cofre.id : l.conta, v: l.v,
        obs: linha("🐷 " + (sai ? "Guardou no " : "Tirou do ") + cofre.nome, 80), bco: [String(l.origem || "").slice(6)], lanc: l };
}

/* ---------- 🐷 Uma vez (28/dez/2026): caixas por empresa, cofrinhos no Mercado Pago e as classificações ---------- */
var CATS_NOVAS = [
    ["entrada", "🛠️", "Serviços", ["Informática", "Volt (elétrica e automação)", "Vigia (câmeras e segurança)"]],
    ["entrada", "🛍️", "Vendas", ["Camisas (Sports)", "Peças e equipamentos", "Vendas variadas"]],
    ["entrada", "📺", "Assinaturas", []],
    ["entrada", "🎉", "Eventos", []],
    ["entrada", "💼", "Salário (cooperativa)", []],
    ["entrada", "📈", "Rendimentos", ["Cofrinhos", "Conta"]],
    ["entrada", "🏦", "Empréstimos recebidos", []],
    ["entrada", "💵", "Outras entradas", []],
    ["saida", "🏦", "Empréstimos e financiamentos", []],
    ["saida", "📺", "Custo das assinaturas", []]
];
var COFRES_NOVOS = [["informatica", "Informática", "informatica"], ["volt", "Volt", "volt"], ["vigia", "Vigia", "vigia"], ["sports", "Sports", "sports, esporte"], ["assinaturas", "Assinaturas", "assinatura"]];
export function semearCaixas(cfg, hojeDia) {
    var mudou = false;
    if (!cfg.caixasV1) {
        /* 📺 Assinaturas vira empresa própria (antes ficava no Pessoal e casa) */
        if (!cfg.empresas.some(function (e) { return e.id === "assinaturas"; })) {
            cfg.empresas.forEach(function (e) { e.areas = (e.areas || []).filter(function (a) { return a !== "assinaturas"; }); });
            cfg.empresas.push({ id: "assinaturas", nome: "Assinaturas", ic: "📺", cor: "#0F766E", areas: ["assinaturas"], contas: [], cartoes: [] });
        }
        /* 🏢 as empresas que ele quer com cofrinho, se faltarem */
        EMPRESAS_PADRAO.forEach(function (p) {
            if (["informatica", "volt", "vigia", "sports"].indexOf(p[0]) < 0 || cfg.empresas.some(function (e) { return e.id === p[0]; })) return;
            var areas = p[4].filter(function (a) { return a !== "assinaturas" && !cfg.empresas.some(function (e) { return (e.areas || []).indexOf(a) >= 0; }); });
            cfg.empresas.push({ id: p[0], ic: p[1], nome: p[2], cor: p[3], areas: areas, contas: [], cartoes: [] });
        });
        /* 📂 classificações: acrescenta as que faltam (pelo nome), nunca apaga */
        CATS_NOVAS.forEach(function (n) {
            var c = cfg.cats.filter(function (x) { return x.tipo === n[0] && txtCofre(x.nome) === txtCofre(n[2]); })[0];
            if (!c) { c = { id: novoIdF(n[2], cfg.cats), tipo: n[0], ic: n[1], nome: n[2], subs: [] }; if (n[2] === "Empréstimos e financiamentos" && !cfg.cats.some(function (x) { return x.id === "emprestimos"; })) c.id = "emprestimos"; cfg.cats.push(c); }
            n[3].forEach(function (s) { if (!c.subs.some(function (y) { return txtCofre(y.nome) === txtCofre(s); })) c.subs.push({ id: novoIdF(s, c.subs), nome: s }); });
        });
        cfg.caixasV1 = Date.now(); mudou = true;
    }
    if (!cfg.cofresV1) {
        /* 🐷 um cofrinho por empresa, dentro da conta principal do Mercado Pago (a que veio do Open Finance) */
        var mps = cfg.contas.filter(function (c) { return c.tipo === "banco" && !c.cofre && c.ativa !== false && /mercado ?pago/i.test(c.nome + " " + c.banco); });
        var mae = mps.filter(function (c) { return !/nayane/i.test(c.nome); })[0] || mps[0];
        if (mae) {
            COFRES_NOVOS.forEach(function (n) {
                var emp = cfg.empresas.filter(function (e) { return e.id === n[0]; })[0]; if (!emp) return;
                if (cfg.contas.some(function (c) { return c.cofre && (emp.contas || []).indexOf(c.id) >= 0; })) return;
                var c = { id: novoIdF("cofrinho " + n[1], cfg.contas), nome: "Cofrinho " + n[1], tipo: "banco", banco: "Mercado Pago", final4: "", saldoIni: 0, dataIni: hojeDia,
                    cor: emp.cor || "#0B7FB0", ativa: true, cofre: true, mae: mae.id, palavras: n[2] };
                cfg.contas.push(c);
                emp.contas = (emp.contas || []).concat([c.id]);
            });
            cfg.cofresV1 = Date.now(); mudou = true;
        }
    }
    return mudou;
}

/* 🎯 Cofrinho de meta (28/dez/2026): o que vai para o cofrinho de uma meta (meta.conta = o cofrinho) entra como depósito nela
   (hist com tr = id da transferência); o que sai, como retirada. Só quando uma única meta aberta usa esse cofrinho. */
export function metaDoCofre(cfg, cofreId) {
    var l = (cfg.metas || []).filter(function (m) { return m.conta === cofreId && !m.feita; });
    return l.length === 1 ? l[0] : null;
}
export function histDaTransf(cfg, t) {
    [[t.para, 1], [t.de, -1]].forEach(function (x) {
        var c = cfg.contas.filter(function (k) { return k.id === x[0] && k.cofre; })[0]; if (!c) return;
        var m = metaDoCofre(cfg, c.id); if (!m) return;
        m.hist = (m.hist || []).concat([{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: t.dia, v: r2(x[1] * t.v), obs: linha("🐷 " + (x[1] > 0 ? "Guardou no " : "Tirou do ") + c.nome, 80), tr: t.id }]);
    });
}
export function tirarHistDaTransf(cfg, tid) {
    (cfg.metas || []).forEach(function (m) { if ((m.hist || []).some(function (h) { return h.tr === tid; })) m.hist = m.hist.filter(function (h) { return h.tr !== tid; }); });
}

/* ---------- 🐷 Uma vez (28/dez/2026, 2ª parte): os cofrinhos com os nomes que ele criou no Mercado Pago ----------
   [nome no site, nome no Mercado Pago, empresa (caixa), id antigo da 1ª parte, meta (grupo, palavras para achar a meta que já existe)] */
var COFRES_MP = [
    ["AM Informática", "AM Informática", "informatica", "cofrinho-informatica"],
    ["AM Volt", "AM Volt", "volt", "cofrinho-volt"],
    ["AM Vigia", "AM Vigia", "vigia", "cofrinho-vigia"],
    ["AM Esporte", "AM Esporte", "sports", "cofrinho-sports"],
    ["AM Assinaturas", "AM Assinaturas", "assinaturas", "cofrinho-assinaturas"],
    ["Cinema", "Cinema", "assinaturas"],
    ["Vendas ML, Shopee, Facebook", "Vendas ML, Shopee, Facebook", "vendas"],
    ["Eventos", "Eventos", "eventos"],
    ["Pessoal/Família", "Pessoal/Familia", "pessoal"],
    ["Emergência", "Emergência", "pessoal"],
    ["Manutenção da Casa", "Manutenção da Casa", "pessoal"],
    ["Reserva de emergência (virada)", "Cofrinho da virada", "pessoal"],
    ["Meta Automóveis", "Meta Automóveis", "", "", ["grande", /carro|automov|moto|veicul/]],
    ["Metas MAC - Watch - Fone", "Metas MAC - Watch - Fone", "", "", ["produto", /\bmac|macbook|watch|fone|airpod/]],
    ["Metas Viagens", "Metas Viagens", "", "", ["lazer", /viage/]]
];
export function semearCofresMP(cfg, hojeDia) {
    if (cfg.cofresV2) return false;
    var mae = (cfg.contas.filter(function (c) { return c.cofre && c.mae; })[0] || {}).mae;
    if (!mae) { var mps = cfg.contas.filter(function (c) { return c.tipo === "banco" && !c.cofre && c.ativa !== false && /mercado ?pago/i.test(c.nome + " " + c.banco); }); mae = ((mps.filter(function (c) { return !/nayane/i.test(c.nome); })[0] || mps[0]) || {}).id; }
    if (!mae) return false;
    /* 🛍️ Vendas (Mercado Livre, Shopee, Facebook) vira caixa próprio; Pessoal e casa passa a se chamar Pessoal/Família */
    if (!cfg.empresas.some(function (e) { return e.id === "vendas"; })) cfg.empresas.push({ id: "vendas", nome: "Vendas ML, Shopee, Facebook", ic: "🛍️", cor: "#F59E0B", areas: [], contas: [], cartoes: [] });
    var pes = cfg.empresas.filter(function (e) { return e.id === "pessoal"; })[0];
    if (pes && /^pessoal e casa$/i.test(pes.nome)) pes.nome = "Pessoal/Família";
    var criouMeta = false;
    COFRES_MP.forEach(function (n) {
        var c = cfg.contas.filter(function (k) { return k.cofre && ((n[3] && k.id === n[3]) || txtCofre(k.palavras) === txtCofre(n[1])); })[0];
        if (!c) { c = { id: novoIdF(n[0], cfg.contas), tipo: "banco", banco: "Mercado Pago", final4: "", saldoIni: 0, dataIni: hojeDia, cor: "#0B7FB0", ativa: true, cofre: true }; cfg.contas.push(c); }
        c.nome = n[0]; c.palavras = n[1]; if (!c.mae) c.mae = mae;
        if (n[2]) {
            var emp = cfg.empresas.filter(function (e) { return e.id === n[2]; })[0];
            if (emp) { if ((emp.contas || []).indexOf(c.id) < 0) emp.contas = (emp.contas || []).concat([c.id]); c.cor = emp.cor || c.cor; }
        }
        if (n[4]) {
            /* 🎯 liga com a meta que já existe (sem conta ainda) ou cria a meta com o nome do cofrinho */
            var achadas = cfg.metas.filter(function (m) { return !m.feita && m.tipo !== "cofrinho" && n[4][1].test(txtCofre(m.nome)); });
            var livres = achadas.filter(function (m) { return !m.conta; });
            if (livres.length) livres.forEach(function (m) { m.conta = c.id; });
            else if (!achadas.length) {
                cfg.metas.push(limparMeta({ nome: n[0], tipo: "meta", grupo: n[4][0], conta: c.id, ic: n[4][0] === "grande" ? "🚗" : n[4][0] === "lazer" ? "✈️" : "💻" }, cfg));
                criouMeta = true;
            }
        }
    });
    cfg.cofresV2 = Date.now();
    return criouMeta ? "metas" : true;
}

/* ---------- 🛒 Uma vez (28/dez/2026, 3ª parte): cofrinho das compras do mês ----------
   No Mercado Pago ele se chama "Cofrinho Mercado Livre" (só pelo rendimento maior); no site é a meta "Compras mensais"
   (tipo cofrinho, comprasMes: true): o dinheiro das 🛒 Compras do mês (promoções 1/1, 2/2, 3/3...). Tudo que vai para
   esse cofrinho ou sai dele entra na meta (histDaTransf). A seção 🛒 Compras do mês mostra quanto tem nele. */
export function semearComprasMensais(cfg, hojeDia) {
    if (cfg.cofresV3) return false;
    var mae = (cfg.contas.filter(function (c) { return c.cofre && c.mae; })[0] || {}).mae;
    if (!mae) return false;
    var c = cfg.contas.filter(function (k) { return k.cofre && txtCofre(k.palavras) === "cofrinho mercado livre"; })[0];
    if (!c) { c = { id: novoIdF("compras mensais", cfg.contas), tipo: "banco", banco: "Mercado Pago", final4: "", saldoIni: 0, dataIni: hojeDia, cor: "#F59E0B", ativa: true, cofre: true }; cfg.contas.push(c); }
    c.nome = "Compras mensais"; c.palavras = "Cofrinho Mercado Livre"; if (!c.mae) c.mae = mae;
    var m = cfg.metas.filter(function (x) { return x.comprasMes; })[0];
    if (!m) { m = limparMeta({ nome: "Compras mensais", tipo: "cofrinho", ic: "🛒", conta: c.id, obs: "Dinheiro das compras do mês (promoções da Shopee 1/1, 2/2, 3/3...). No Mercado Pago: Cofrinho Mercado Livre." }, cfg); m.comprasMes = true; cfg.metas.push(m); }
    else m.conta = c.id;
    cfg.metas.forEach(function (x) { if (x !== m && x.conta === c.id) x.conta = ""; });
    cfg.cofresV3 = Date.now();
    return "metas";
}

/* ---------- 🏷️ Uma vez (28/dez/2026): nomes das contas e cartões que vieram do banco num padrão só ----------
   "C6 Banck Cartão (Farley)", "PICPAY conta (Farley", "BANCO DO BRASIL Conta (Farley)" → "C6 Bank Cartão (Farley)", "PicPay Conta (Farley)"... */
var BANCOS_NOME = { "banco do brasil": "Banco do Brasil", "c6 bank": "C6 Bank", "c6 banck": "C6 Bank", "c6": "C6 Bank", "picpay": "PicPay", "infinitepay": "InfinitePay",
    "mercado pago": "Mercado Pago", "mercadopago": "Mercado Pago", "nubank": "Nubank", "inter": "Inter", "banco inter": "Inter", "sicoob": "Sicoob", "caixa": "Caixa", "itau": "Itaú", "bradesco": "Bradesco", "santander": "Santander" };
export function nomeBanco(b) {
    var k = String(b || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    if (BANCOS_NOME[k]) return BANCOS_NOME[k];
    var t = linha(b, 30);
    return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)\S/g, function (x) { return x.toUpperCase(); }) : t;
}
export function padronizarNomes(cfg) {
    if (cfg.nomesV1) return false;
    cfg.contas.forEach(function (c) {
        if (c.cofre || (c.tipo !== "banco" && c.tipo !== "cartao")) return;
        var m = String(c.nome || "").match(/^(.*?)\s+(conta|cart[aã]o)\s*(?:\(([^)]*)\)?)?\s*$/i);
        if (!m) return;
        var b = nomeBanco(m[1]), dono = linha(m[3], 20);
        c.nome = (b + " " + (c.tipo === "cartao" ? "Cartão" : "Conta") + (dono ? " (" + dono + ")" : "")).slice(0, 40);
        if (!c.banco || nomeBanco(c.banco) === b || /pluggy/i.test(c.banco)) c.banco = b;
    });
    cfg.nomesV1 = Date.now();
    return true;
}

/* ---------- 💰 Uma vez (28/dez/2026): "em vez de empresas, colocar caixas" e "piscina não é empresa" ----------
   A Piscina sai dos caixas: a área piscinas, as contas e os cartões dela passam para o caixa Pessoal/Família (a piscina é da casa).
   Os nomes padrão viram os nomes dos caixas (AM Informática, AM Esporte...) e a ordem fica a que ele falou.
   Devolve true se mudou; os lançamentos com empresa = piscinas o /api/financeiro passa para pessoal. */
var NOMES_CAIXA = { informatica: [/^informatica$/, "AM Informática"], sports: [/^sports/, "AM Esporte"], volt: [/^volt/, "AM Volt"], vigia: [/^vigia/, "AM Vigia"],
    assinaturas: [/^assinaturas$/, "AM Assinaturas"], vendas: [/^vendas ml/, "Vendas"], pessoal: [/^pessoal/, "Pessoal/Família"] };
var ORDEM_CAIXAS = ["informatica", "sports", "volt", "vigia", "assinaturas", "vendas", "eventos", "pessoal"];
export function caixasSemPiscina(cfg) {
    if (cfg.caixasV2) return false;
    var pes = cfg.empresas.filter(function (e) { return e.id === "pessoal"; })[0];
    if (!pes) { pes = { id: "pessoal", ic: "🏠", nome: "Pessoal/Família", cor: "#16A34A", areas: [], contas: [], cartoes: [] }; cfg.empresas.push(pes); }
    var pis = cfg.empresas.filter(function (e) { return e.id === "piscinas"; })[0];
    if (pis) {
        (pis.areas || []).forEach(function (a) { if ((pes.areas || []).indexOf(a) < 0) pes.areas = (pes.areas || []).concat([a]); });
        (pis.contas || []).forEach(function (id) { if ((pes.contas || []).indexOf(id) < 0) pes.contas = (pes.contas || []).concat([id]); });
        (pis.cartoes || []).forEach(function (id) { if ((pes.cartoes || []).indexOf(id) < 0) pes.cartoes = (pes.cartoes || []).concat([id]); });
        cfg.empresas = cfg.empresas.filter(function (e) { return e !== pis; });
        if (cfg.regra && Array.isArray(cfg.regra.empresas)) {
            var tinha = cfg.regra.empresas.indexOf("piscinas") >= 0;
            cfg.regra.empresas = cfg.regra.empresas.filter(function (x) { return x !== "piscinas"; });
            if (tinha && cfg.regra.empresas.indexOf("pessoal") < 0) cfg.regra.empresas.push("pessoal");
        }
        (cfg.emprestimos || []).forEach(function (e) { if (e.empresa === "piscinas") e.empresa = "pessoal"; });
    }
    cfg.empresas.forEach(function (e) { var n = NOMES_CAIXA[e.id]; if (n && n[0].test(txtCofre(e.nome))) e.nome = n[1]; });
    cfg.empresas.sort(function (a, b) { var ia = ORDEM_CAIXAS.indexOf(a.id), ib = ORDEM_CAIXAS.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    cfg.caixasV2 = Date.now();
    return true;
}

/* ---------- 🏠 Uma vez (28/dez/2026): "Para quem" = Pessoas, Empresas, Eventos ou Casa ----------
   Casa vira um caixa próprio (empresa "casa", sem subitens: o detalhe vem das categorias Casa › Água, Luz...).
   A área piscinas e o cofrinho Manutenção da Casa saem do Pessoal/Família e vão para a Casa.
   Os lançamentos da área piscinas que estavam no Pessoal (ou na antiga Piscinas) o /api/financeiro passa para casa. */
export function caixaCasa(cfg) {
    if (cfg.casaV1) return false;
    var pes = cfg.empresas.filter(function (e) { return e.id === "pessoal"; })[0];
    var casa = cfg.empresas.filter(function (e) { return e.id === "casa"; })[0];
    if (!casa) { casa = { id: "casa", ic: "🏠", nome: "Casa", cor: "#65A30D", areas: [], contas: [], cartoes: [] }; cfg.empresas.push(casa); }
    if (pes) {
        if ((pes.areas || []).indexOf("piscinas") >= 0) { pes.areas = pes.areas.filter(function (a) { return a !== "piscinas"; }); casa.areas = (casa.areas || []).concat(["piscinas"]); }
        var man = cfg.contas.filter(function (c) { return c.cofre && txtCofre(c.palavras) === "manutencao da casa"; })[0];
        if (man) { pes.contas = (pes.contas || []).filter(function (id) { return id !== man.id; }); if ((casa.contas || []).indexOf(man.id) < 0) casa.contas = (casa.contas || []).concat([man.id]); }
        if (/^pessoal/i.test(pes.nome)) pes.nome = "Família";
        pes.ic = "👨‍👩‍👧‍👦";
    }
    if (cfg.regra && Array.isArray(cfg.regra.empresas) && cfg.regra.empresas.length && cfg.regra.empresas.indexOf("pessoal") >= 0 && cfg.regra.empresas.indexOf("casa") < 0) cfg.regra.empresas.push("casa");
    var ord = ["informatica", "sports", "volt", "vigia", "assinaturas", "vendas", "eventos", "pessoal", "casa"];
    cfg.empresas.sort(function (a, b) { var ia = ord.indexOf(a.id), ib = ord.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    cfg.casaV1 = Date.now();
    return true;
}

/* ---------- 📍 Para quem → categorias (28/dez/2026): "as categorias e subcategorias vão aparecer dependendo de quem eu selecionar" ----------
   cat.para / sub.para = [ "pessoas" | "casa" | "eventos" | id da empresa ]; vazio = aparece em todos. Ele muda em 📂 Categorias (✏️). */
export function paraOk(v, cfg) {
    var ok = ["pessoas", "casa", "eventos"].concat((cfg.empresas || []).filter(function (e) { return ["pessoal", "eventos", "casa"].indexOf(e.id) < 0; }).map(function (e) { return e.id; }));
    return (Array.isArray(v) ? v : []).filter(function (t, i, l) { return ok.indexOf(t) >= 0 && l.indexOf(t) === i; });
}
var PARA_CATS = [
    // [tipo, nome (simplificado), para]  E = todas as empresas
    ["saida", "casa", ["casa"]], ["saida", "produtos da casa", ["casa"]], ["saida", "alimentacao", ["pessoas", "eventos"]],
    ["saida", "transporte", ["pessoas", "E"]], ["saida", "familia", ["pessoas"]], ["saida", "saude", ["pessoas"]], ["saida", "lazer", ["pessoas"]],
    ["saida", "estudo", ["pessoas"]], ["saida", "material e pecas", ["E", "eventos", "casa"]], ["saida", "fornecedores", ["E", "eventos"]],
    ["saida", "impostos e taxas", ["E", "pessoas"]], ["saida", "assinaturas e servicos", ["pessoas", "casa", "E"]], ["saida", "marketing", ["E", "eventos"]],
    ["saida", "emprestimos e financiamentos", ["pessoas", "E"]], ["saida", "custo das assinaturas", ["assinaturas"]],
    ["entrada", "servicos", ["informatica", "volt", "vigia"]], ["entrada", "vendas", ["sports", "vendas", "informatica", "volt", "vigia"]], ["entrada", "assinaturas", ["assinaturas"]],
    ["entrada", "eventos", ["eventos"]], ["entrada", "salario cooperativa", ["pessoas"]], ["entrada", "emprestimos recebidos", ["pessoas", "E"]]
];
var PARA_SUBS = { "pecas de informatica": ["informatica"], "produtos da piscina": ["casa"], "material de eventos": ["eventos"], "camisas e estampas": ["sports"],
    "mei e impostos": ["E"], "informatica": ["informatica"], "volt eletrica e automacao": ["volt"], "vigia cameras e seguranca": ["vigia"],
    "camisas sports": ["sports"], "pecas e equipamentos": ["informatica", "volt", "vigia"], "vendas variadas": ["vendas"] };
export function semearParaCats(cfg) {
    if (cfg.paraV1) return false;
    var emps = (cfg.empresas || []).filter(function (e) { return ["pessoal", "eventos", "casa"].indexOf(e.id) < 0; }).map(function (e) { return e.id; });
    function exp(l) { return paraOk(l.reduce(function (a, t) { return a.concat(t === "E" ? emps : [t]); }, []), cfg); }
    cfg.cats.forEach(function (c) {
        if (Array.isArray(c.para) && c.para.length) return;
        var r = PARA_CATS.filter(function (x) { return x[0] === c.tipo && x[1] === txtCofre(c.nome); })[0];
        if (r) c.para = exp(r[2]);
        (c.subs || []).forEach(function (s) { var ps = PARA_SUBS[txtCofre(s.nome)]; if (ps && !(s.para && s.para.length)) s.para = exp(ps); });
        /* 🌊 a piscina é da casa: subcategoria Piscina em Casa */
        if (c.tipo === "saida" && txtCofre(c.nome) === "casa" && !(c.subs || []).some(function (x) { return txtCofre(x.nome) === "piscina"; })) c.subs = (c.subs || []).concat([{ id: novoIdF("piscina", c.subs || []), nome: "Piscina" }]);
    });
    cfg.paraV1 = Date.now();
    return true;
}

/* ---------- 🐷 Movimentos do banco que agora dá para reconhecer como cofrinho (ex.: "Dinheiro retirado Automóveis", 28/dez/2026) ----------
   Devolve as transferências criadas; tira esses lançamentos de cx.lanc. Só os que têm certeza (modo "sempre"). */
export function reconhecerCofrinhos(cfg, cx) {
    var maes = {}, desde = "9999", feitas = [];
    cofresDe(cfg).forEach(function (c) { if (c.mae) { maes[c.mae] = 1; var d = c.dataIni || "2000-01-01"; if (d < desde) desde = d; } });
    var nao = {}; (cfg.naoCofre || []).forEach(function (k) { nao[k] = 1; });
    var levar = [];
    cx.lanc.forEach(function (l) {
        if (l.junto || l.pago === false || !/^banco:/.test(l.origem || "") || !maes[l.conta] || nao[l.origem] || !l.dia || l.dia < desde) return;
        var a = acharCofre(cfg, l.conta, l.desc + " " + (l.cli || ""));
        if (!a || a.modo !== "sempre" || !a.id) return;
        var cf = cfg.contas.filter(function (k) { return k.id === a.id; })[0]; if (!cf) return;
        var t = lancParaCofre(cfg, l, cf); cfg.transf.push(t); histDaTransf(cfg, t); feitas.push(t); levar.push(l);
    });
    if (levar.length) cx.lanc = cx.lanc.filter(function (l) { return levar.indexOf(l) < 0; });
    return feitas;
}
