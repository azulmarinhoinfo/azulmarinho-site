/* =========================================================
   💳 O que EU pago a cada assinatura (Farley, 29/dez/2026: "o valor que eu pago tem que ter opção qual banco que eu
   pago... se é recorrente ou se é só esse mês... e ele já vai tudo registrando no financeiro").

   Na página de cada assinatura (/assinaturas/#servicos/<id>), bloco "💳 Meu pagamento": servico.pg =
     { ativo, freq: "mensal" | "anual", forma: cartao|debito|pix|boleto|dinheiro, conta (id da conta ou cartão do
       💰 Financeiro, fin:config), rec (true = todo mês/ano; false = só uma vez, no mês "mes"), dia (dia em que lança no cartão/banco),
       mesV (anual: mês em que lança, 1 a 12),
       desde ("AAAA-MM": primeiro mês que entra; o que é de antes não é criado. A página põe o mês de agora se o dia do
       vencimento ainda não passou, senão o próximo: o que já foi cobrado no banco já está no Financeiro pelo Open Finance) }

   Cada cobrança vira uma CONTA A PAGAR no caixa geral (lib/caixa.js), igual às parcelas dos empréstimos:
     origem "ass:<id da assinatura>:<AAAA-MM>" (mensal) ou "ass:<id>:<AAAA>" (anual), pago:false, no dia do vencimento,
     empresa "assinaturas", categoria 📺 Custo das assinaturas, área assinaturas, com a conta/cartão escolhido.
   Assim aparece em ⏳ Em aberto / Próximas contas e na agenda, e o 🏦 Open Finance pode ligar quando o débito cai.
   ✓ Paguei (na página da assinatura) é o mesmo "pago" de qualquer conta. Recorrente: sempre o mês de agora e os
   próximos 11 (mensal) ou este ano e o próximo (anual). Mudar a forma ou a conta muda só as que estão em aberto;
   o que já foi pago (ou ligado ao banco) nunca é mexido. Desligar (ativo false) tira só as em aberto.
   ========================================================= */

import { novoLanc } from "./caixa.js";

function r2(v) { return Math.round(v * 100) / 100; }
function slugF(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
var FORMA_TXT = { cartao: "Cartão", debito: "Débito", pix: "Pix", boleto: "Boleto", dinheiro: "Dinheiro" };
export function prefixoCusto(sid) { return "ass:" + sid + ":"; }
function eAberto(l) { return l.pago === false && !l.bco; }
function maisMes(ym, n) { var a = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; a += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return a + "-" + String(m + 1).padStart(2, "0"); }
function fimMes(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); }

/* A categoria 📺 Custo das assinaturas (lib/fin-config.js semearCaixas) */
export function catCusto(cfg) {
    var cats = (cfg && cfg.cats) || [];
    var c = cats.filter(function (x) { return x.tipo === "saida" && /custo-das-assinaturas/.test(slugF(x.nome)); })[0]
        || cats.filter(function (x) { return x.tipo === "saida" && /assinatura/.test(slugF(x.nome)); })[0];
    return c ? c.id : "";
}
/* Dia do vencimento: o que ele escolheu, ou o do campo "Vencimento" ("10" ou "10/01") */
function diaDe(s) {
    if (s.pg && s.pg.dia) return s.pg.dia;
    var m = /^(\d{1,2})/.exec(String(s.vencimento || "")); var d = m ? +m[1] : 0;
    return d >= 1 && d <= 31 ? d : 10;
}
/* 📅 Mês em que a anual lança (Farley, 29/dez/2026: "o anual, eu devo colocar um mês"): o do 💳 Meu pagamento (pg.mesV),
   senão o do campo "Vencimento" ("19/03"), senão janeiro */
function mesAnual(s) { if (s.pg && s.pg.mesV >= 1 && s.pg.mesV <= 12) return s.pg.mesV; var m = /^\d{1,2}\/(\d{1,2})/.exec(String(s.vencimento || "")); var x = m ? +m[1] : 1; return x >= 1 && x <= 12 ? x : 1; }
/* Quanto eu pago: mensal = custo por mês (ou o do ano ÷ 12); anual = o custo do ano */
export function valorCusto(s, custoAno) {
    if (s.pg && s.pg.freq === "anual") return r2(custoAno || (s.custoMensal || 0) * 12);
    return r2(s.custoMensal || (custoAno || 0) / 12);
}
/* As cobranças que devem existir agora: { chave: dia } */
function querCustos(s, hojeDia, custoAno) {
    var q = {}, pg = s.pg;
    if (!pg || pg.ativo === false || s.ativo === false || !(valorCusto(s, custoAno) > 0)) return q;
    if (pg.forma === "incluida") return q;   /* 🔗 incluída em outra assinatura (Farley, 29/dez/2026: "o Paramount eu não pago nada, porque eu pago a Sky+"): não lança nada */
    var mesHoje = hojeDia.slice(0, 7), desde = pg.desde || mesHoje;
    if (pg.freq === "anual") {
        var mm = String(mesAnual(s)).padStart(2, "0"), a = +hojeDia.slice(0, 4);
        var anos = pg.rec ? [a, a + 1] : [+(pg.mes || mesHoje).slice(0, 4)];
        anos.forEach(function (y) { var ym = y + "-" + mm; if (ym < desde) return; q[String(y)] = ym + "-" + String(Math.min(diaDe(s), fimMes(ym))).padStart(2, "0"); });
    } else {
        var meses = pg.rec ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (n) { return maisMes(mesHoje, n); }) : [pg.mes || mesHoje];
        meses.forEach(function (ym) { if (ym < desde) return; q[ym] = ym + "-" + String(Math.min(diaDe(s), fimMes(ym))).padStart(2, "0"); });
    }
    return q;
}

/* Refaz as contas a pagar de UMA assinatura (cx = caixa geral já lido). Devolve se mudou. */
export function sincronizarCusto(cx, s, custoAno, cfg, hojeDia, por, catId, subId) {
    var pre = prefixoCusto(s.id), meus = {}, quer = querCustos(s, hojeDia, custoAno), mudou = false;
    cx.lanc.forEach(function (l) { if ((l.origem || "").indexOf(pre) === 0) meus[l.origem.slice(pre.length)] = l; });
    var v = valorCusto(s, custoAno), pg = s.pg || {};
    var conta = (cfg.contas || []).some(function (c) { return c.id === pg.conta; }) ? pg.conta : "";
    var emp = (cfg.empresas || []).some(function (e) { return e.id === "assinaturas"; }) ? "assinaturas" : "";
    var cat = catId || catCusto(cfg), sub = subId || "", forma = FORMA_TXT[pg.forma] || "", desc = "📺 " + s.nome + " (assinatura" + (pg.freq === "anual" ? " anual" : "") + ")";
    var antes = cx.lanc.length;
    /* tira as em aberto que não devem mais existir (desligou, virou "só este mês"...) e as em aberto de meses que já passaram
       NÃO são tiradas: continuam em aberto até ele marcar ✓ Paguei (ou ligar ao banco) */
    cx.lanc = cx.lanc.filter(function (l) {
        if ((l.origem || "").indexOf(pre) !== 0 || !eAberto(l)) return true;
        var k = l.origem.slice(pre.length);
        if (quer[k]) return true;
        return (pg.ativo !== false && pg.rec && k < hojeDia.slice(0, k.length));   // passou e ainda está em aberto: fica
    });
    if (cx.lanc.length !== antes) mudou = true;
    Object.keys(quer).forEach(function (k) {
        var l = meus[k], dia = quer[k];
        if (l && !eAberto(l)) return;                                   // já paga ou ligada ao banco: fica como está
        if (l && cx.lanc.indexOf(l) >= 0) {
            var ant = JSON.stringify([l.v, l.dia, l.conta, l.forma, l.desc, l.cat, l.empresa]);
            l.v = v; l.dia = dia; l.forma = forma; l.desc = desc.slice(0, 120); l.tipo = "saida"; l.area = "assinaturas";
            if (conta) l.conta = conta; else delete l.conta;
            if (cat && (!l.cat || l.cat === cat)) { l.cat = cat; if (sub) l.subcat = sub; } if (emp) l.empresa = emp;
            if (ant !== JSON.stringify([l.v, l.dia, l.conta, l.forma, l.desc, l.cat, l.empresa])) mudou = true;
        } else {
            cx.lanc.push(novoLanc({ tipo: "saida", v: v, dia: dia, desc: desc, pago: false, origem: pre + k, area: "assinaturas", conta: conta, cat: cat, subcat: sub, empresa: emp, forma: forma, cli: s.nome }, por));
            mudou = true;
        }
    });
    return mudou;
}

/* As contas de cada assinatura, para a página: { sid: [ { id, k, dia, v, pago, banco, conta } ] } (as mais novas primeiro) */
export function custosParaPagina(cx, servicos) {
    var r = {}, ids = {};
    (servicos || []).forEach(function (s) { ids[s.id] = 1; });
    cx.lanc.forEach(function (l) {
        var m = /^ass:([a-z0-9]{1,40}):(\d{4}(-\d{2})?)$/.exec(l.origem || ""); if (!m || !ids[m[1]] || l.junto) return;
        (r[m[1]] = r[m[1]] || []).push({ id: l.id, k: m[2], dia: l.dia, v: l.v, pago: l.pago !== false || !!l.bco, banco: !!l.bco, conta: l.conta || "" });
    });
    Object.keys(r).forEach(function (k) { r[k].sort(function (a, b) { return a.k < b.k ? 1 : -1; }); r[k] = r[k].slice(0, 40); });
    return r;
}
