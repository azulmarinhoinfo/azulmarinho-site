/* =========================================================
   🏦 Bancos pelo Open Finance (Farley, 19/dez/2026): puxa os movimentos das contas e cartões
   pelo Meu Pluggy (grátis para uso próprio; https://github.com/pluggyai/meu-pluggy).
   SÓ O ADMINISTRADOR. Página /financeiro/bancos.html, API /api/bancos.

   KV "DADOS", chave "fin:bancos":
     { cid, sec  (Client ID e Client Secret do app no painel do Pluggy; o sec NUNCA volta para o navegador),
       itens:  [ { id (Item ID de cada banco ligado no Meu Pluggy), nome, dono (de quem é o banco: "Farley", "Nayane"...), status, atualizado } ],
       contas: [ { id (conta no Pluggy), item, dono, nome, tipo: "BANK"|"CREDIT", final4, saldo, liga (id da conta do fin:config; "-" = não puxar),
                   cartão: limite, disponivel, minimo (pagamento mínimo), vence (AAAA-MM-DD) como o banco mostra } ],
       desde:  { "<conta Pluggy>": "AAAA-MM-DD" do último puxão },
       ign:    [ ids de transação que não entram mais (🗑 na página) ],
       ultima (ms do último puxão que deu certo), tent (ms da última tentativa), erro, res: { novos, ligados, pulados, em } }
   Também aceita as chaves no ambiente do Cloudflare (PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET), que valem antes das do KV.

   Cada transação entra no caixa geral (lib/caixa.js) como lançamento já feito, com conta = conta do fin:config
   e origem "banco:<conta>:<id da transação>". Antes de lançar, procura um lançamento igual que já existe
   (mesmo tipo e valor, até 3 dias de diferença, sem banco ligado, mesma conta ou sem conta): se achar,
   só liga (campo bco = "<conta>:<id>") e, se estava em aberto, marca como feito no dia do banco.
   ⇄ Pagar a fatura (saída do banco + pagamento no cartão) e transferência entre contas ligadas (saída de uma +
   entrada na outra, mesmo valor, até 5 dias) viram transferência do Financeiro (fin:config transf, com bco = as duas
   transações), não entrada nem saída. Estorno no cartão entra como entrada no cartão (abate a fatura).
   Fica de fora: o que ainda não caiu (PENDING) e o pagamento de fatura que chega num cartão sem o banco ligado.
   Conta nova criada sozinha: saldo inicial (banco) ou dívida inicial (cartão) = o que o banco mostra hoje.
   Puxa sozinho quando o Financeiro abre e o último puxão tem mais de 6 horas (functions/api/financeiro.js).

   Atualizar na hora (Farley, 28/dez/2026): o Pluggy só busca nos bancos sozinho 1 vez por dia, e o puxar() só lê
   o que já está no Pluggy. pedirAtualizacao() pede ao Pluggy que busque agora (PATCH /items/<id> em cada banco);
   o botão 🔄 da página pede, espera os bancos (acao "conferir") e então puxa. Agendado: 4 vezes por dia, 7h, 12h,
   18h e 22h de Brasília (functions/api/bancos-agendado.js + .github/workflows/bancos-atualizar.yml).
   Cada atualização gasta a cota do Open Finance (~240 por banco por mês; passou, os movimentos novos param até o
   dia 1º, sem cobrar nada). Por isso o botão pede no máximo 1 vez a cada 15 minutos (depois disso só puxa).
   b.pedido / b.pedidoManual = ms do último pedido; b.agendado = { slot, fase: "pedido"|"puxado", em }.
   ========================================================= */

import { lerCaixa, gravarCaixa, novoLanc, hoje, txtParcela } from "./caixa.js";
import { lerFin, gravarFin, limparConta, acharCofre, histDaTransf, corDoBanco } from "./fin-config.js";
import { movsCaixa } from "./financeiro.js";
import { lerV, cobertura } from "./vinculo.js";
import { lerP, aplicarSempre } from "./fin-pessoas.js";

export var CH_BANCOS = "fin:bancos";
var API = "https://api.pluggy.ai";
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var SEIS_H = 6 * 3600000;

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function r2(v) { return Math.round(v * 100) / 100; }
function maisDias(dia, n) { var d = new Date(dia + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function difDias(a, b) { return Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000; }
/* data do Pluggy (UTC): meia-noite é o próprio dia; com hora, passa para o horário de Brasília */
function diaBR(s) {
    s = String(s || "");
    if (/T00:00:00(\.0+)?Z$/.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 10);
    var t = Date.parse(s); return isNaN(t) ? hoje() : new Date(t - 3 * 3600000).toISOString().slice(0, 10);
}

export function idValido(v) { return UUID.test(String(v || "").trim()); }

export async function lerB(env) {
    var t = await env.DADOS.get(CH_BANCOS), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    d = d && typeof d === "object" ? d : {};
    ["itens", "contas", "ign"].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; });
    if (!d.desde || typeof d.desde !== "object") d.desde = {};
    return d;
}
export async function gravarB(env, b) { b.ign = b.ign.slice(-3000); await env.DADOS.put(CH_BANCOS, JSON.stringify(b)); }

function chaves(env, b) {
    return { cid: env.PLUGGY_CLIENT_ID || b.cid || "", sec: env.PLUGGY_CLIENT_SECRET || b.sec || "" };
}
/* O que a página pode ver: tudo menos o Client Secret */
export function publico(env, b) {
    var k = chaves(env, b);
    return { cid: k.cid ? k.cid.slice(0, 8) + "…" : "", temChaves: !!(k.cid && k.sec), chavesNoAmbiente: !!env.PLUGGY_CLIENT_SECRET,
        itens: b.itens, contas: b.contas, ultima: b.ultima || 0, erro: b.erro || "", res: b.res || null };
}

/* ---------- Pluggy ---------- */
/* 🧮 o Cloudflare (plano grátis) deixa no máximo 50 chamadas para fora por pedido: conta as do Pluggy e para antes (29/dez/2026, 12 bancos) */
var CHAMADAS = { n: 0 }, LIMITE_CHAMADAS = 44;
function sobra(k) { return CHAMADAS.n + (k || 1) <= LIMITE_CHAMADAS; }
async function entrar(env, b) {
    CHAMADAS.n++;
    var k = chaves(env, b);
    if (!k.cid || !k.sec) throw new Error("Falta guardar o Client ID e o Client Secret do Pluggy.");
    var r = await fetch(API + "/auth", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ clientId: k.cid, clientSecret: k.sec }) });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok || !d.apiKey) throw new Error(r.status === 401 || r.status === 403 ? "O Pluggy não aceitou o Client ID e o Client Secret. Confira e guarde de novo." : "O Pluggy não respondeu (" + r.status + ").");
    return d.apiKey;
}
async function pegar(chave, caminho) {
    CHAMADAS.n++;
    var r = await fetch(API + caminho, { headers: { "X-API-KEY": chave, Accept: "application/json" } });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error((d && d.message) || ("O Pluggy respondeu " + r.status)); e.status = r.status; throw e; }
    return d;
}

/* 💳 Para a página do Financeiro: { <conta do site>: { limite, disponivel, minimo, vence } } dos cartões ligados ao banco */
export async function cartoesDoBanco(env) {
    var b = await lerB(env), r = {};
    b.contas.forEach(function (c) {
        if (c.tipo === "CREDIT" && c.liga && c.liga !== "-" && (c.limite != null || c.disponivel != null || c.minimo != null || (c.faturas && c.faturas.length)))
            r[c.liga] = { limite: c.limite, disponivel: c.disponivel, minimo: c.minimo, vence: c.vence || "", faturas: c.faturas || [], prox: c.prox || null, futuras: c.futuras || [], usado: c.saldo, em: b.ultima || 0 };
    });
    return r;
}

/* 🧾 Faturas de um cartão, mês a mês (Farley, 28/dez/2026: "clico e vejo todos os pagamentos da minha fatura, desse mês,
   do mês passado, do próximo"). Fechadas: o valor e as compras que o banco manda. Aberta (a que ainda não fechou) e próximas:
   somadas das compras e das parcelas que faltam, por isso são estimativa até o banco fechar a fatura. */
function maisMes(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0"); }
/* mesma compra parcelada: começo da descrição + número de parcelas; o valor pode variar uns centavos de um mês para outro */
function chaveCompra(t) { return String(t.desc || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 10) + "|" + t.de; }
function mesmoValor(a, b) { return Math.abs(Math.abs(a) - Math.abs(b)) <= Math.max(0.5, Math.abs(a) * 0.02); }
export async function faturasDoCartao(env, idConta, chaveJa) {
    var b = await lerB(env);
    var c = b.contas.filter(function (x) { return x.tipo === "CREDIT" && (x.liga === idConta || x.id === idConta); })[0];
    if (!c) throw new Error("Esse cartão não está ligado ao banco (página 🏦 Bancos).");
    if (!chaveJa) CHAMADAS.n = 0;
    var chave = chaveJa || await entrar(env, b), hj = hoje();
    var bl = await pegar(chave, "/bills?accountId=" + encodeURIComponent(c.id));
    var bills = (bl.results || []).map(function (f) {
        return { id: f.id, venc: String(f.dueDate || "").slice(0, 10), v: typeof f.totalAmount === "number" ? r2(f.totalAmount) : null, min: typeof f.minimumPaymentAmount === "number" ? r2(f.minimumPaymentAmount) : null };
    }).filter(function (f) { return f.venc; }).sort(function (x, y) { return x.venc < y.venc ? -1 : 1; });
    var txs = await transacoes(chave, c.id, maisDias(hj, -120), maisDias(hj, 3));
    var itens = txs.filter(function (t) { return !t.status || t.status === "POSTED" || t.status === "PENDING"; }).map(function (t) {
        var md = t.creditCardMetadata || {}, amt = Number(t.amount) || 0;
        return { id: t.id, dp: dadosParcela(t), dia: diaBR(t.date), desc: linha(t.description, 70), v: r2(amt), parc: +md.installmentNumber || 0, de: +md.totalInstallments || 0,
            compra: md.purchaseDate ? String(md.purchaseDate).slice(0, 10) : "", bill: md.billId || "", pend: t.status === "PENDING", pag: ehPagFatura(t, true) };
    });
    /* o lançamento do Financeiro de cada compra (para ✏️ editar e 🔗 vincular na tela da fatura) */
    var movDe = {}, lancDe = {};
    try {
        var cx = await lerCaixa(env), porLanc = {}, vc = null;
        try { vc = cobertura(await lerV(env), cx.lanc); } catch (e) {}
        movsCaixa(cx).forEach(function (x) { porLanc[x.id] = x; if (vc) { if (vc.porB[x.id]) x.vinc = vc.porB[x.id]; if (vc.porX[x.id]) x.vk = vc.porX[x.id]; } });
        cx.lanc.forEach(function (l) {
            var ch = /^banco:/.test(l.origem || "") ? l.origem.slice(6) : (l.bco || "");
            if (!ch || ch.indexOf(c.liga + ":") !== 0 || !porLanc[l.id]) return;
            movDe[ch.slice(c.liga.length + 1)] = porLanc[l.id];
            lancDe[ch.slice(c.liga.length + 1)] = l;
        });
        /* compras antigas que entraram antes de guardar a parcela: completa agora (uma vez) */
        var mudou = false;
        itens.forEach(function (t) { var l = lancDe[t.id]; if (l && t.dp && porParcela(l, t.dp)) { mudou = true; if (movDe[t.id]) movDe[t.id].parcela = txtParcela(l); } });
        if (mudou) await gravarCaixa(env, cx);
    } catch (e) { var movErro = linha(e && e.message, 120); }
    var porBill = {}, meses = {}, ultima = bills[bills.length - 1];
    bills.forEach(function (f) { porBill[f.id] = f; });
    /* mês da fatura = mês do vencimento. Sem billId: fecha uns 7 dias antes do vencimento (estimativa) */
    function mesDe(t) {
        if (t.bill && porBill[t.bill]) return porBill[t.bill].venc.slice(0, 7);
        for (var i = 0; i < bills.length; i++) if (t.dia <= maisDias(bills[i].venc, -7)) return bills[i].venc.slice(0, 7);
        return ultima ? maisMes(ultima.venc.slice(0, 7), 1) : maisMes(hj.slice(0, 7), 1);
    }
    function mes(ym) {
        if (!meses[ym]) {
            var f = bills.filter(function (x) { return x.venc.slice(0, 7) === ym; })[0], dv = ultima ? ultima.venc.slice(8, 10) : "10";
            meses[ym] = { mes: ym, venc: f ? f.venc : ym + "-" + dv, banco: f ? f.v : null, min: f ? f.min : null, fechada: !!f, itens: [], soma: 0 };
        }
        return meses[ym];
    }
    var ultimas = {}, reais = {}, ultFechada = ultima ? ultima.venc.slice(0, 7) : "";
    itens.forEach(function (t) {
        var m = mes(mesDe(t)); t.mes = m.mes;
        if (t.de > 1) (reais[m.mes + "|" + chaveCompra(t)] = reais[m.mes + "|" + chaveCompra(t)] || []).push(t.v);
        m.itens.push({ dia: t.dia, desc: t.desc, v: t.v, parc: t.parc, de: t.de, pend: t.pend, pag: t.pag, vCompra: t.dp ? t.dp.vCompra : 0, compra: t.dp ? t.dp.diaCompra : "", mov: movDe[t.id] || null });
        if (!t.pag) m.soma = r2(m.soma + t.v);
        if (t.de > 1 && t.parc && t.parc < t.de && t.v > 0) {
            var l = ultimas[chaveCompra(t)] = ultimas[chaveCompra(t)] || [], e = l.filter(function (x) { return mesmoValor(x.v, t.v); })[0];
            if (!e) l.push(t); else if (e.parc < t.parc) l[l.indexOf(e)] = t;
        }
    });
    /* parcelas que ainda vão cair nas próximas faturas */
    Object.keys(ultimas).forEach(function (k) { ultimas[k].forEach(function (t) {
        for (var n = t.parc + 1, i = 1; n <= t.de && i <= 24; n++, i++) {
            var ym = maisMes(t.mes, i);
            /* fatura já fechada: vale o que o banco mandou; e não repete a parcela que já veio do banco naquele mês */
            if ((ultFechada && ym <= ultFechada) || (reais[ym + "|" + k] || []).some(function (v) { return mesmoValor(v, t.v); })) continue;
            var m = mes(ym);
            m.itens.push({ dia: "", desc: t.desc.replace(/\s*\d+\s*\/\s*\d+\s*$/, ""), v: t.v, parc: n, de: t.de, futura: true, vCompra: t.dp ? t.dp.vCompra : 0, compra: t.dp ? t.dp.diaCompra : "", mov: movDe[t.id] || null, daCompra: !!movDe[t.id] });
            m.soma = r2(m.soma + t.v);
        }
    }); });
    var lista = Object.keys(meses).sort().map(function (k) {
        var m = meses[k]; m.itens.sort(function (a, z) { return (a.dia || "9") < (z.dia || "9") ? -1 : 1; });
        m.total = m.fechada && m.banco != null ? m.banco : m.soma; m.estimado = !m.fechada; return m;
    }).filter(function (m) { return m.mes >= maisMes(hj.slice(0, 7), -3); });
    /* 💳 a fatura que ele tem que pagar agora: a fechada que ainda não venceu; se não tem, a aberta (estimativa) */
    var aVencer = bills.filter(function (f) { return f.venc >= hj && f.v != null; })[0], ab = lista.filter(function (m) { return !m.fechada; })[0];
    var prox = aVencer ? { venc: aVencer.venc, v: aVencer.v, min: aVencer.min, estimado: false } : ab ? { venc: ab.venc, v: ab.total, min: null, estimado: true } : null;
    return { nome: c.nome, final4: c.final4, limite: c.limite, disponivel: c.disponivel, usado: c.saldo, ultima: b.ultima || 0, prox: prox, movErro: movErro || "", nMov: Object.keys(movDe).length,
        semMetadados: !itens.some(function (t) { return t.de || t.bill; }), meses: lista };
}

/* ---------- Pedir ao Pluggy que busque nos bancos agora ---------- */
var ENTRE_PEDIDOS = 15 * 60000;
export async function pedirAtualizacao(env, manual) {
    var b = await lerB(env);
    if (!b.itens.length) throw new Error("Nenhum banco ligado ainda: cole o Item ID de cada banco.");
    if (manual && Date.now() - (b.pedidoManual || 0) < ENTRE_PEDIDOS) return { pulou: true, falhas: 0 };
    CHAMADAS.n = 0;
    var chave = await entrar(env, b), falhas = 0;
    for (var i = 0; i < b.itens.length; i++) {
        if (!sobra()) break;
        CHAMADAS.n++;
        var r = await fetch(API + "/items/" + encodeURIComponent(b.itens[i].id), { method: "PATCH",
            headers: { "X-API-KEY": chave, "Content-Type": "application/json", Accept: "application/json" }, body: "{}" });
        if (!r.ok) falhas++;
    }
    b = await lerB(env);
    b.pedido = Date.now(); if (manual) b.pedidoManual = b.pedido;
    await gravarB(env, b);
    return { pulou: false, falhas: falhas };
}
/* Quantos bancos o Pluggy ainda está atualizando */
export async function itensAtualizando(env) {
    CHAMADAS.n = 0;
    var b = await lerB(env), chave = await entrar(env, b), n = 0;
    for (var i = 0; i < b.itens.length; i++) {
        try {
            var item = await pegar(chave, "/items/" + encodeURIComponent(b.itens[i].id));
            if (/UPDATING|LOGIN_IN_PROGRESS/.test(String(item.status) + " " + String(item.executionStatus))) n++;
        } catch (e) {}
    }
    return n;
}

/* Contas de cada banco ligado; liga sozinho com a conta do site de mesmo tipo e mesmos 4 últimos números,
   ou cria uma conta nova no Financeiro (saldo inicial = saldo de hoje no banco) */
async function atualizarContas(env, b, chave, cfg) {
    var mudouCfg = false, vistas = {}, vistasItem = {}, faltouItem = false;
    for (var i = 0; i < b.itens.length; i++) {
        var it = b.itens[i];
        if (!sobra(2)) { b.itens.forEach(function (x) { if (x.id === it.id) vistasItem[x.id] = 0; }); faltouItem = true; continue; }
        try {
            /* a situação do item no Pluggy: só 1 vez por dia ou quando deu erro (economiza chamadas) */
            if (!it.status || it.erro || Date.now() - (it.itemChec || 0) > 20 * 3600000) {
                var item = await pegar(chave, "/items/" + encodeURIComponent(it.id));
                it.nome = linha((item.connector && item.connector.name) || it.nome || "Banco", 40);
                it.status = linha(item.status, 30); it.atualizado = item.lastUpdatedAt || ""; it.itemChec = Date.now();
            }
            it.erro = "";
            var ac = await pegar(chave, "/accounts?itemId=" + encodeURIComponent(it.id));
            /* banco do item = nome da primeira conta corrente/poupança (o cartão às vezes vem só como "GOLD") */
            var bancoItem = ((ac.results || []).filter(function (a) { return a.type !== "CREDIT"; })[0] || {});
            bancoItem = bancoItem.marketingName || bancoItem.name || "";
            (ac.results || []).forEach(function (a) {
                vistas[a.id] = 1;
                var c = b.contas.filter(function (x) { return x.id === a.id; })[0];
                if (!c) { c = { id: a.id, liga: "" }; b.contas.push(c); }
                c.item = it.id; c.dono = it.dono || ""; c.tipo = a.type === "CREDIT" ? "CREDIT" : "BANK";
                c.nome = linha(a.marketingName || a.name || it.nome, 50);
                c.sub = linha(a.subtype, 30); c.nomeBco = linha(a.name, 60); c.bancoItem = linha(bancoItem, 60);   // tipo da conta no banco (corrente, poupança, cartão)
                c.final4 = String(a.number || "").replace(/\D/g, "").slice(-4);
                c.saldo = typeof a.balance === "number" ? r2(a.balance) : null;
                /* 💳 cartão: o que o banco mostra (Farley, 28/dez/2026: limite, disponível e pagamento mínimo) */
                var cd = a.creditData || null;
                if (c.tipo === "CREDIT" && cd) {
                    c.limite = typeof cd.creditLimit === "number" ? r2(cd.creditLimit) : null;
                    c.disponivel = typeof cd.availableCreditLimit === "number" ? r2(cd.availableCreditLimit) : null;
                    c.minimo = typeof cd.minimumPayment === "number" ? r2(cd.minimumPayment) : null;
                    c.vence = cd.balanceDueDate ? String(cd.balanceDueDate).slice(0, 10) : "";
                } else { delete c.limite; delete c.disponivel; delete c.minimo; delete c.vence; }
                if (!c.liga || (c.liga !== "-" && !cfg.contas.some(function (x) { return x.id === c.liga; }))) {
                    var tipoSite = c.tipo === "CREDIT" ? "cartao" : "banco";
                    var igual = c.final4 && cfg.contas.filter(function (x) {
                        return x.tipo === tipoSite && !x.cofre && x.final4 === c.final4 && !b.contas.some(function (y) { return y !== c && y.liga === x.id; });
                    })[0];
                    /* pelo Meu Pluggy o "banco" do item pode vir como "MeuPluggy": aí vale o nome da conta */
                    var nb = /pluggy/i.test(it.nome) ? linha(a.marketingName || a.name || "Banco", 30) : it.nome;
                    if (igual) c.liga = igual.id;
                    else {
                        var nova = limparConta({ nome: nomeAuto(nb, c, it.dono), tipo: tipoSite, banco: nb,
                            final4: c.final4, saldoIni: c.saldo != null ? String(c.saldo) : 0, dataIni: hoje(),
                            cor: corDoBanco(nb + " " + c.nome, tipoSite === "cartao") || (tipoSite === "cartao" ? "#7C3AED" : "#0B7FB0") }, cfg);
                        cfg.contas.push(nova); c.liga = nova.id; mudouCfg = true;
                    }
                }
            });
            /* 💳 faturas do cartão que o banco manda (Farley, 28/dez/2026: "como eu sei o valor da fatura?"): as 6 mais novas */
            for (var fi = 0; fi < (ac.results || []).length; fi++) {
                var ca = ac.results[fi]; if (ca.type !== "CREDIT" || !sobra(8)) continue;
                var cc = b.contas.filter(function (x) { return x.id === ca.id; })[0]; if (!cc) continue;
                try {
                    var bl = await pegar(chave, "/bills?accountId=" + encodeURIComponent(ca.id));
                    cc.faturas = (bl.results || []).map(function (f) {
                        return { venc: String(f.dueDate || "").slice(0, 10), v: typeof f.totalAmount === "number" ? r2(f.totalAmount) : null,
                            min: typeof f.minimumPaymentAmount === "number" ? r2(f.minimumPaymentAmount) : null };
                    }).filter(function (f) { return f.venc && f.v != null; }).sort(function (x, y) { return x.venc < y.venc ? 1 : -1; }).slice(0, 6);
                    delete cc.faturasErro;
                } catch (e) { cc.faturasErro = linha(e.message, 80); }
            }
        } catch (e) {
            it.erro = e.status === 404 ? "O Pluggy não achou esse Item ID." : linha(e.message, 120);
        }
    }
    /* item que ficou para a próxima (sem chamadas sobrando): mantém as contas dele */
    b.contas = b.contas.filter(function (c) { return vistas[c.id] || b.itens.some(function (it) { return it.id === c.item && (it.erro || vistasItem[it.id] === 0); }); });
    if (mudouCfg) await gravarFin(env, cfg);
}

async function transacoes(chave, conta, de, ate, maxPag) {
    var lista = [], q = "/v2/transactions?accountId=" + encodeURIComponent(conta) + "&dateFrom=" + de + "&dateTo=" + ate;
    for (var p = 0; p < (maxPag || 8) && q && (p === 0 || sobra(2)); p++) {
        var d = await pegar(chave, q);
        lista = lista.concat(d.results || []);
        var nx = d.next;
        if (!nx) q = "";
        else if (/^\//.test(nx)) q = nx;
        else if (/^https:\/\/api\.pluggy\.ai\//.test(nx)) q = nx.slice(API.length);
        else { var m = String(nx).match(/(?:^|[?&])after=([^&]+)/); q = "/v2/transactions?accountId=" + encodeURIComponent(conta) + "&dateFrom=" + de + "&dateTo=" + ate + "&after=" + encodeURIComponent(m ? decodeURIComponent(m[1]) : nx); }
    }
    return lista;
}

/* 🏷️ nome da conta no site pelo tipo que o banco diz (Farley, 29/dez/2026: "ajusta se é conta corrente, se é cartão, se é investimento") */
export function tipoConta(c) {
    var n = String(c.nomeBco || "") + " " + String(c.nome || "");
    if (c.tipo === "CREDIT" || c.sub === "CREDIT_CARD") return "Cartão";
    /* Farley, 29/dez/2026: pré-paga (Mercado Pago, PicPay, Stone) aparece como conta corrente */
    if (c.sub === "SAVINGS_ACCOUNT" || /poupan/i.test(n)) return "Poupança";
    if (/invest/i.test(n)) return "Conta investimento";
    if (c.sub === "CHECKING_ACCOUNT") return "Conta corrente";
    return "Conta";
}
/* nome curto do banco (cabe nos 40 caracteres do nome da conta) */
var CURTOS = [[/bradesco/i, "Bradesco"], [/next/i, "Next"], [/stone/i, "Stone"], [/99\s*pay/i, "99Pay"], [/picpay/i, "PicPay"], [/btg/i, "BTG"], [/ourocard/i, "Ourocard"], [/banco do brasil/i, "Banco do Brasil"], [/bandeirado|\bc6\b/i, "C6 Bank"],
    [/mercado\s*pago/i, "Mercado Pago"], [/infinite\s*pay/i, "InfinitePay"], [/\bxp\b/i, "XP"], [/\binter\b/i, "Inter"], [/sicoob/i, "Sicoob"], [/nubank|nu pagamentos/i, "Nubank"]];
function bancoDe(c, extra) {
    var t = (c.nome || "") + " " + (c.nomeBco || "") + " " + (extra || "");
    if (!CURTOS.some(function (k) { return k[0].test(t); }) && c.bancoItem) t = c.bancoItem;
    return bancoCurto(t);
}
export function bancoCurto(t) {
    t = String(t || "");
    for (var i = 0; i < CURTOS.length; i++) if (CURTOS[i][0].test(t)) return CURTOS[i][1];
    return t.replace(/\s*\(.*$/, "").replace(/\s+(S\.?\s?A\.?|LTDA)\.?$/i, "").trim().slice(0, 22) || "Banco";
}
function nomeAuto(nb, c, dono) {
    return (bancoDe(c, nb) + " " + tipoConta(c) + (dono ? " (" + dono + ")" : "")).slice(0, 40);
}
/* revisão dos nomes das contas ligadas ao banco (Farley, 29/dez/2026: "faz uma review de todas"): banco + tipo + dono */
export async function revisarNomes(env, aplicar) {
    var b = await lerB(env), cfg = await lerFin(env), mud = [], usados = {};
    b.contas.forEach(function (c) {
        if (!c.liga || c.liga === "-") return;
        var x = cfg.contas.filter(function (k) { return k.id === c.liga; })[0]; if (!x || x.cofre) return;
        var it = b.itens.filter(function (i) { return i.id === c.item; })[0], dono = (it && it.dono) || c.dono || "Farley";
        var base = bancoDe(c) + " " + tipoConta(c), novo = base, n = 2;
        while (usados[novo + dono]) novo = base + " " + n++;
        usados[novo + dono] = 1; novo = (novo + " (" + dono + ")").slice(0, 40);
        mud.push({ id: x.id, de: x.nome, para: novo, sub: c.sub || "", nomeBco: c.nomeBco || "" });
        if (aplicar && novo !== x.nome) x.nome = novo;
    });
    if (aplicar && mud.some(function (z) { return z.para !== z.de; })) await gravarFin(env, cfg);
    return mud;
}

/* 🔁 parcela nova de uma compra parcelada: copia Para quem, categoria e empresa da parcela anterior (se ele marcou) */
function chLanc(l) { return String(l.desc || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 10) + "|" + (l.parcDe || 0); }
function herdarMarca(lancs, nl) {
    var k = chLanc(nl), ant = null;
    lancs.forEach(function (l) {
        if (l === nl || l.conta !== nl.conta || !l.parcDe || chLanc(l) !== k || !(l.parc < nl.parc) || Math.abs(Math.abs(l.v) - Math.abs(nl.v)) > Math.max(0.5, Math.abs(nl.v) * 0.02)) return;
        if (!ant || l.parc > ant.parc) ant = l;
    });
    if (!ant) return;
    ["cat", "subcat", "empresa", "evt"].forEach(function (x) { if (ant[x] && !nl[x]) nl[x] = ant[x]; });
    if (ant.area && ant.area !== "outro" && (!nl.area || nl.area === "outro")) nl.area = ant.area;
    if (ant.pes && ant.pes.length && !(nl.pes && nl.pes.length)) nl.pes = ant.pes.slice();
    if (ant.pq && !nl.pq) nl.pq = 1;
}

/* 💳 dados da parcela que o banco manda numa compra no cartão */
function dadosParcela(t) {
    var md = t && t.creditCardMetadata || {}, de = +md.totalInstallments || 0;
    if (de < 2) return null;
    return { parc: +md.installmentNumber || 0, parcDe: de, vCompra: typeof md.totalAmount === "number" ? r2(Math.abs(md.totalAmount)) : 0, diaCompra: md.purchaseDate ? String(md.purchaseDate).slice(0, 10) : "" };
}
function porParcela(l, dp) { var mud = false; ["parc", "parcDe", "vCompra", "diaCompra"].forEach(function (k) { if (dp[k] && l[k] !== dp[k]) { l[k] = dp[k]; mud = true; } }); return mud; }

var CAT_FATURA = /credit card payment|pagamento de (fatura|cart)/i;
/* pagamento da fatura no cartão quando o banco não manda a categoria (Inter: "PAGAMENTO ON LINE", "PAGTO DEBITO AUTOMATICO") */
var DESC_PAG_FATURA = /^(pagto\b|pagamento (on ?line|recebido|efetuado|de fatura|da fatura|fatura|debito)|pag(amento|to)? ?d[eé]bito autom)/i;
function ehPagFatura(t, cartao) {
    /* no cartão, pagamento é sempre valor negativo; um valor positivo com essa categoria é cobrança (ex.: parcelamento da fatura do Inter) */
    if (cartao && !(Number(t.amount) < 0)) return false;
    return CAT_FATURA.test(String(t.category || "")) || (cartao && DESC_PAG_FATURA.test(String(t.description || "").trim()));
}
var CAT_MESMA = /same person|same ownership|mesma titularidade/i;

/* ---------- Puxar ---------- */
/* op.hist: 📜 busca até 12 meses para trás em todas as contas (sem duplicar); op.simular: só conta, não grava nada */
export async function puxar(env, op) {
    op = op || {};
    CHAMADAS.n = 0;
    var b = await lerB(env), cfg = await lerFin(env);
    b.tent = Date.now();
    var res = { novos: 0, ligados: 0, transf: 0, pulados: 0, em: Date.now() }, mudouCfg = false;
    try {
        if (!b.itens.length) throw new Error("Nenhum banco ligado ainda: cole o Item ID de cada banco.");
        var chave = await entrar(env, b);
        await atualizarContas(env, b, chave, cfg);
        var cx = await lerCaixa(env), hj = hoje(), ign = {}, ja = {}, regrasPes = [];
        try { regrasPes = (await lerP(env)).regras; } catch (e) {}
        b.ign.forEach(function (x) { ign[x] = 1; });
        var lancCh = {}, vistos = {}, janela = {};
        cx.lanc.forEach(function (l) { if (l.bco) ja[l.bco] = 1; if (/^banco:/.test(l.origem || "")) { ja[l.origem.slice(6)] = 1; lancCh[l.origem.slice(6)] = l; } });
        (cfg.transf || []).forEach(function (t) { (t.bco || []).forEach(function (k) { ja[k] = 1; }); });
        if (!Array.isArray(cfg.transf)) cfg.transf = [];
        var empDe = {};
        (cfg.empresas || []).forEach(function (e) { (e.contas || []).concat(e.cartoes || []).forEach(function (id) { if (!empDe[id]) empDe[id] = e; }); });

        /* 1) junta os movimentos de todas as contas ligadas */
        var movs = [];
        /* 💤 conta parada (saldo zero e nada novo na última vez) é olhada no máximo 1 vez a cada 20 horas; as que se mexem vêm primeiro */
        var parada = function (c) { return !op.hist && c.saldo === 0 && (c.semMov || 0) >= 1; };
        var ordem = b.contas.slice().sort(function (x, y) { return (parada(x) ? 1 : 0) - (parada(y) ? 1 : 0) || (x.chec || 0) - (y.chec || 0); });
        res.ficou = 0;
        for (var i = 0; i < ordem.length; i++) {
            var c = ordem[i];
            if (!c.liga || c.liga === "-") continue;
            if (op.item && c.item !== op.item) continue;
            var cs = cfg.contas.filter(function (x) { return x.id === c.liga; })[0]; if (!cs) continue;
            if (parada(c) && Date.now() - (c.chec || 0) < 20 * 3600000) continue;
            if (!sobra(op.hist ? 4 : 2)) { res.ficou++; continue; }
            /* cartão: a compra só "cai" quando a fatura fecha, com a data da compra; por isso olha 45 dias para trás */
            var de = b.desde[c.id] ? maisDias(b.desde[c.id], c.tipo === "CREDIT" ? -45 : -10) : maisDias(hj, -60);
            if (!b.desde[c.id] && cs.dataIni && cs.dataIni > de && cs.dataIni <= hj) de = cs.dataIni;
            if (op.hist) de = maisDias(hj, -366);
            var lt = await transacoes(chave, c.id, de, hj, op.hist ? 30 : 8);
            var nNovo = lt.filter(function (t) { return !ja[c.liga + ":" + t.id]; }).length;
            c.chec = Date.now(); c.semMov = nNovo ? 0 : (c.semMov || 0) + 1;
            if (op.simular) { var nv = lt.filter(function (t) { return !ja[c.liga + ":" + t.id] && !ign[t.id]; }), ds = lt.map(function (t) { return diaBR(t.date); }).sort();
                (res.contas = res.contas || []).push({ liga: c.liga, nome: c.nome, tipo: c.tipo, total: lt.length, novos: nv.length, de: ds[0] || "", ate: ds[ds.length - 1] || "",
                    exNovos: nv.slice(0, 40).map(function (t) { return diaBR(t.date) + " " + (t.status || "") + " " + r2(Number(t.amount)) + " " + linha(t.description, 30) + " " + linha(t.category, 25); }) }); continue; }
            if (c.tipo === "CREDIT") janela[c.liga] = de;
            lt.forEach(function (t) {
                var ch = c.liga + ":" + t.id;
                vistos[ch] = 1;
                /* ⏳ cartão: compra que ainda não caiu (fatura aberta) também entra, marcada pendBco, para dar para editar e vincular já */
                var pend = t.status === "PENDING" && c.tipo === "CREDIT";
                if (ja[ch]) { if (!pend && lancCh[ch] && lancCh[ch].pendBco) { delete lancCh[ch].pendBco; lancCh[ch].dia = diaBR(t.date); res.caiu = (res.caiu || 0) + 1; } return; }
                if (ign[t.id]) return;
                if (t.status && t.status !== "POSTED" && !pend) return;
                var amt = Number(t.amount); if (!isFinite(amt) || !amt) return;
                var cat = String(t.category || ""), m = { c: c, t: t, ch: ch, v: r2(Math.abs(amt)), dia: diaBR(t.date) };
                if (c.tipo === "CREDIT") { m.tipo = amt > 0 ? "saida" : "entrada"; if (amt < 0) m.par = "cartao"; }
                else {
                    m.tipo = t.type === "DEBIT" || (!t.type && amt < 0) ? "saida" : "entrada";
                    if (CAT_MESMA.test(cat)) m.par = "mesma";
                    else if (m.tipo === "saida" && CAT_FATURA.test(cat)) m.par = "fatura";
                }
                m.fat = ehPagFatura(t, c.tipo === "CREDIT");
                if (pend) { m.pend = true; m.usado = m.tipo !== "saida"; }   // pendente: só compras; não entra nos pares de transferência
                movs.push(m);
            });
            b.desde[c.id] = hj;
        }
        if (op.simular) return res;
        movs.sort(function (a, z) { return a.dia < z.dia ? -1 : a.dia > z.dia ? 1 : 0; });

        /* 2) ⇄ dinheiro que só mudou de lugar entre contas ligadas (transferência entre as suas contas, pagar a fatura):
              vira transferência do Financeiro (fin:config transf), não entrada nem saída */
        movs.forEach(function (s) {
            if (s.usado || s.tipo !== "saida" || !s.par || s.c.tipo === "CREDIT") return;
            var achou = null, melhor = 99;
            movs.forEach(function (e) {
                if (e.usado || e === s || e.c.liga === s.c.liga || Math.abs(e.v - s.v) > 0.005) return;
                var ok = s.par === "fatura" ? e.par === "cartao" : (e.tipo === "entrada" && e.c.tipo !== "CREDIT" && e.par === "mesma") || e.par === "cartao";
                if (!ok) return;
                var dd = difDias(e.dia, s.dia); if (dd <= 5 && dd < melhor) { melhor = dd; achou = e; }
            });
            if (!achou) return;
            s.usado = achou.usado = true;
            cfg.transf.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: s.dia, de: s.c.liga, para: achou.c.liga, v: s.v,
                obs: linha(achou.c.tipo === "CREDIT" ? "Pagou a fatura (veio do banco)" : "Veio do banco: " + (s.t.description || ""), 80), bco: [s.ch, achou.ch] });
            ja[s.ch] = ja[achou.ch] = 1; res.transf++; mudouCfg = true;
        });

        /* 2b) 🐷 foi para um cofrinho (ou voltou dele), que o banco não mostra: vira transferência só quando tem certeza
              (cara de cofrinho + nome do cofrinho, ou ele marcou "sempre"); o resto entra no caixa e aparece em "🐷 Foi para um cofrinho?" */
        movs.forEach(function (m) {
            if (m.usado || m.c.tipo === "CREDIT") return;
            var t = m.t, pd = t.paymentData || {}, outro = m.tipo === "saida" ? pd.receiver : pd.payer;
            var a = acharCofre(cfg, m.c.liga, (t.description || t.descriptionRaw || "") + " " + ((outro && outro.name) || ""), String(t.category || "") + " " + (t.descriptionRaw || ""));
            if (!a || a.modo !== "sempre" || !a.id) return;
            var cf = cfg.contas.filter(function (x) { return x.id === a.id; })[0]; if (!cf) return;
            var sai = m.tipo === "saida";
            var tc = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: m.dia, de: sai ? m.c.liga : cf.id, para: sai ? cf.id : m.c.liga, v: m.v,
                obs: linha("🐷 " + (sai ? "Guardou no " : "Tirou do ") + cf.nome + " (veio do banco)", 80), bco: [m.ch] };
            cfg.transf.push(tc); if (!(cf.dataIni && m.dia < cf.dataIni)) histDaTransf(cfg, tc);   // 📜 histórico antigo não mexe no progresso da meta
            m.usado = true; ja[m.ch] = 1; res.transf++; mudouCfg = true;
        });

        /* 3) o resto: entrada ou saída no caixa geral */
        movs.forEach(function (m) {
            if (m.usado || ja[m.ch]) return;
            if (m.c.tipo === "CREDIT" && m.tipo === "entrada" && m.fat) { res.pulados++; return; }   // pagamento da fatura feito de um banco que não está ligado
            var tipo = m.tipo, v = m.v, dia = m.dia, c = m.c, t = m.t, ch = m.ch;
            /* ⏳ a compra que estava pendente caiu com outro código no banco: troca o código e mantém o que ele marcou */
            if (!m.pend && c.tipo === "CREDIT") {
                var pa = null, mp = 99;
                cx.lanc.forEach(function (l) {
                    if (!l.pendBco || l.conta !== c.liga || (l.tipo === "saida") !== (tipo === "saida") || Math.abs(l.v - v) > 0.01) return;
                    if (vistos[l.origem.slice(6)] && l.origem.slice(6) !== ch) return;   // essa pendente ainda está lá no banco
                    var dd = difDias(l.dia, dia); if (dd <= 7 && dd < mp) { mp = dd; pa = l; }
                });
                if (pa) { pa.origem = "banco:" + ch; delete pa.pendBco; pa.dia = dia; var dq = dadosParcela(t); if (dq) porParcela(pa, dq); ja[ch] = 1; res.caiu = (res.caiu || 0) + 1; return; }
            }
            /* já lançado à mão ou pela tarefa? então só liga */
            var achou = null, melhor = 99;
            if (!m.pend) cx.lanc.forEach(function (l) {
                if (l.bco || /^banco:/.test(l.origem || "") || l.semAuto) return;   // 📺 conta a receber de assinatura (semAuto): várias pessoas pagam o mesmo valor, quem liga é o Farley
                if (/^asp:/.test(l.origem || "")) return;   // 📲 pagamento de assinatura registrado à mão: o Farley confirma pelo WhatsApp (lib/vinc-avisos.js) ou no 💡 É isto?
                if ((l.tipo === "saida") !== (tipo === "saida") || Math.abs(l.v - v) > 0.005) return;
                if (l.conta && l.conta !== c.liga) return;
                var dd = difDias(l.dia, dia); if (dd <= 3 && dd < melhor) { melhor = dd; achou = l; }
            });
            if (achou) {
                achou.bco = ch; if (!achou.conta) achou.conta = c.liga;
                if (achou.pago === false) { delete achou.pago; achou.dia = dia; }
                res.ligados++; ja[ch] = 1; return;
            }
            var pd = t.paymentData || {}, outro = tipo === "saida" ? pd.receiver : pd.payer;
            var emp = empDe[c.liga];
            var nl = novoLanc({ dia: dia, v: v, tipo: tipo, conta: c.liga, area: emp && emp.areas && emp.areas[0] || "outro", empresa: emp ? emp.id : "",
                desc: linha((c.tipo === "CREDIT" && tipo === "entrada" ? "Estorno: " : "") + (t.description || t.descriptionRaw || "Movimento do banco"), 120),
                cli: linha((outro && outro.name) || (t.merchant && t.merchant.name) || "", 60),
                forma: c.tipo === "CREDIT" ? "cartão" : "banco", origem: "banco:" + ch }, "banco");
            var dp = dadosParcela(t); if (dp) porParcela(nl, dp);
            if (m.pend) nl.pendBco = 1;
            aplicarSempre(regrasPes, nl);
            if (dp && dp.parc > 1) herdarMarca(cx.lanc, nl);   // 🔁 parcela nova segue a marcação da parcela anterior   // 👨‍👩‍👧‍👦 regra "Aplicar sempre" (lib/fin-pessoas.js): já entra marcado
            cx.lanc.push(nl);
            res.novos++; ja[ch] = 1;
        });
        /* ⏳ compra pendente que sumiu do banco (cancelada ou caiu com outro valor): sai do caixa */
        var antes = cx.lanc.length;
        cx.lanc = cx.lanc.filter(function (l) {
            if (!l.pendBco || !/^banco:/.test(l.origem || "")) return true;
            var k = l.origem.slice(6), lg = k.split(":")[0];
            return !janela[lg] || l.dia < janela[lg] || !!vistos[k];
        });
        res.sumiram = antes - cx.lanc.length;
        if (mudouCfg) await gravarFin(env, cfg);
        if (res.novos || res.ligados || res.caiu || res.sumiram) await gravarCaixa(env, cx);
        b.ultima = Date.now(); b.erro = ""; b.res = res;
    } catch (e) {
        b.erro = linha(e.message, 200);
    }
    await gravarB(env, b);
    /* 💳 guarda a fatura a pagar de cada cartão (para o ⏳ Em aberto não precisar perguntar ao banco toda vez) */
    if (chave) {
        var prs = {};
        for (var ci = 0; ci < b.contas.length; ci++) {
            var cc = b.contas[ci]; if (cc.tipo !== "CREDIT" || !cc.liga || cc.liga === "-") continue;
            if (!sobra(3)) continue;
            try {
                var fdc = await faturasDoCartao(env, cc.id, chave);
                /* 📈 faturas que ainda vão vencer (fechada a vencer, aberta e próximas com as parcelas), para a projeção dos próximos meses */
                prs[cc.id] = { prox: fdc.prox, futuras: fdc.meses.filter(function (m) { return m.venc >= hoje() && m.total > 0; }).map(function (m) { return { venc: m.venc, v: m.total, est: !m.fechada }; }) };
            } catch (e) {}
        }
        if (Object.keys(prs).length) { b = await lerB(env); b.contas.forEach(function (x) { if (prs[x.id] !== undefined) { x.prox = prs[x.id].prox; x.futuras = prs[x.id].futuras; } }); await gravarB(env, b); }
    }
    /* 🧹 uma vez: pagamentos de fatura que entraram como "Estorno" no cartão (Inter, 29/dez/2026) saem do caixa, como nos outros cartões */
    if (!b.pagV1 && !b.erro) {
        try {
            var cxp = await lerCaixa(env), cart = {}, antesP = cxp.lanc.length;
            b.contas.forEach(function (x) { if (x.tipo === "CREDIT" && x.liga) cart[x.liga] = 1; });
            cxp.lanc = cxp.lanc.filter(function (l) {
                return !(l.tipo !== "saida" && cart[l.conta] && /^banco:/.test(l.origem || "") && !l.vinc && !l.pes && !l.cat && DESC_PAG_FATURA.test(String(l.desc || "").replace(/^Estorno:\s*/i, "")));
            });
            if (cxp.lanc.length !== antesP) await gravarCaixa(env, cxp);
            b = await lerB(env); b.pagV1 = antesP - cxp.lanc.length || -1; await gravarB(env, b);
        } catch (e) {}
    }
    /* 🏷️ uma vez: nomes das contas sem "pré-paga" (Farley, 29/dez/2026: "onde está pré-pago, troca para conta corrente") */
    if (!b.nomesV2 && !b.erro) { try { await revisarNomes(env, true); b = await lerB(env); b.nomesV2 = 1; await gravarB(env, b); } catch (e) {} }
    return b;
}

/* Quando o Financeiro abre: puxa de novo se já passou de 6 horas (e não tentou nos últimos 30 minutos) */
/* 🕙 horário automático de agora (10h, 12h, 18h e 22h de Brasília, vale até 2 horas depois) */
export var HORAS_AUTO = [10, 12, 18, 22];
export function horarioAuto() {
    var br = new Date(Date.now() - 3 * 3600000), h = br.getUTCHours(), m = br.getUTCMinutes(), dia = br.toISOString().slice(0, 10), slot = "";
    HORAS_AUTO.forEach(function (H) { var dif = (h - H) * 60 + m; if (dif >= 0 && dif < 120) slot = dia + " " + H + "h"; });
    return slot;
}
export async function puxarSeVelho(env) {
    try {
        var b = await lerB(env), k = chaves(env, b);
        if (!k.cid || !k.sec || !b.itens.length) return;
        /* reserva do agendador: se o horário automático de agora ainda não foi feito, puxa já */
        var slot = horarioAuto(), ag = b.agendado || {};
        if (slot && ag.slot !== slot && Date.now() - (b.tent || 0) > 5 * 60000) {
            await puxar(env);
            b = await lerB(env); b.agendado = { slot: slot, fase: "puxado", em: Date.now(), por: "financeiro" }; await gravarB(env, b);
            return;
        }
        if (Date.now() - (b.ultima || 0) < SEIS_H || Date.now() - (b.tent || 0) < 30 * 60000) return;
        await puxar(env);
    } catch (e) {}
}

/* 🗑 Tirar um lançamento que veio do banco e não puxar mais essa transação */
export async function ignorar(env, idLanc) {
    var cx = await lerCaixa(env), b = await lerB(env);
    var l = cx.lanc.filter(function (x) { return x.id === idLanc; })[0];
    if (!l) throw new Error("Esse lançamento não existe mais.");
    var ch = /^banco:/.test(l.origem || "") ? l.origem.slice(6) : l.bco;
    if (!ch) throw new Error("Esse lançamento não veio do banco.");
    var tx = ch.split(":").pop();
    if (b.ign.indexOf(tx) < 0) b.ign.push(tx);
    if (/^banco:/.test(l.origem || "")) cx.lanc = cx.lanc.filter(function (x) { return x !== l; });
    else delete l.bco;   // era lançado à mão: fica, só desliga do banco
    await gravarCaixa(env, cx); await gravarB(env, b);
}
