/* =========================================================
   📆 Projeção do mês (Farley, 30/dez/2026): "eu quero saber já tudo que eu vou receber em janeiro e tudo que eu vou pagar
   em janeiro... talvez você crie até uma tela nova de projeções e coloca tudo que tem para me receber e tem para me pagar".

   Só lê: não grava nada. Usa os mesmos movimentos do Financeiro (lib/financeiro.js juntarTudo), então o que está em aberto
   no site inteiro entra sozinho:
     a receber  assinaturas (contas pré-lançadas "asr:" e quem deve), parcelas da loja Sports, chamados prontos da
                Informática/Volt/Vigia, tarefas com 💵, lançamentos em aberto, empréstimos que ele fez
     a pagar    lançamentos em aberto (contas, parcelas de empréstimo, custo das assinaturas "ass:"), tarefas com 💸,
                caixa dos eventos em aberto
   E acrescenta:
     🔁 as próximas vezes das tarefas que repetem e têm dinheiro (ex.: CEMIG todo mês): a vez de agora já está no
        Financeiro; aqui entram as outras vezes até o fim do mês da projeção
     💳 a fatura de cada cartão que vence no mês (cartão ligado ao banco: a próxima fatura que o banco manda;
        cartão sem banco: a fatura fechada e as compras do ciclo, que vencem no mês seguinte ao da fechada)
     🛠️ chamados ainda em andamento com orçamento (ficam em "pode entrar, sem data": não entram no saldo)
   Saldo: começa no total em caixa de hoje (bancos, cofrinhos e dinheiro, igual ao painel), soma o que entra e tira o que
   sai antes do mês e depois dia a dia dentro do mês. O que não tem data aparece à parte e NÃO entra no saldo.
   ⚠️ O que já passou da data e não apareceu no banco ("não identificados", 02/jan/2027) também fica à parte e NÃO entra. Compra no cartão em aberto num cartão ligado ao banco não conta de novo (já está na fatura).
   ========================================================= */

import { ocorrencias } from "./agenda.js";
import { EMPRESAS, chaves, paginaEmp } from "./atendimentos.js";

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
function r2(v) { return Math.round(v * 100) / 100; }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function fimDoMes(ym) { return ym + "-" + String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate()).padStart(2, "0"); }
function maisMesDia(dia, n) {
    var a = +dia.slice(0, 4), m = +dia.slice(5, 7) - 1 + n, d = +dia.slice(8, 10);
    a += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var ult = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
    return a + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(d, ult)).padStart(2, "0");
}

/* De que grupo é cada item (para os totais da tela) */
var GR_REC = { assinaturas: "📺 Assinaturas", camisas: "👕 Camisas (Sports)", servicos: "💻 Informática, Volt e Vigia", eventos: "🎉 Eventos", emprestimo: "🤝 Empréstimos", outro: "📥 Outros" };
var GR_PAG = { fatura: "💳 Faturas dos cartões", recorrente: "🔁 Contas que repetem", emprestimo: "🏦 Empréstimos", assinaturas: "📺 Custo das assinaturas", eventos: "🎉 Eventos", conta: "🧾 Outras contas em aberto" };
function grupoDe(x) {
    if (x.tipo === "entrada") {
        if (x.fonte === "emprestimo" || /^emp:/.test(x.origem || "")) return "emprestimo";
        if (x.area === "assinaturas" || /^as[rp]:/.test(x.origem || "")) return "assinaturas";
        if (x.area === "camisas") return "camisas";
        if (x.area === "informatica" || x.area === "eletrica" || x.area === "seguranca") return "servicos";
        if (x.area === "eventos") return "eventos";
        return "outro";
    }
    if (x.fatura) return "fatura";
    if (x.rec) return "recorrente";
    if (x.fonte === "emprestimo" || /^emp:/.test(x.origem || "")) return "emprestimo";
    if (/^ass:/.test(x.origem || "") || x.area === "assinaturas") return "assinaturas";
    if (x.fonte === "eventos") return "eventos";
    return "conta";
}

/* 🔁 Valor de uma próxima vez da tarefa (a próxima vez recomeça: o pagamento inteiro, ou a soma dos passos com valor) */
function valorDaVez(t) {
    var pg = t.pag || {}, subs = (t.sub || []).filter(function (s) { return s.v > 0; });
    if (subs.length) return r2(subs.reduce(function (s, x) { return s + x.v; }, 0));
    return pg.v > 0 ? r2(pg.v) : 0;
}

/* 🛠️ chamados ainda em andamento com orçamento: podem entrar, mas ainda sem data */
async function chamadosAndamento(env) {
    var r = [];
    for (var emp in EMPRESAS) {
        try {
            var K = chaves(emp), ch = JSON.parse((await env.DADOS.get(K.CHAMADOS)) || "[]"), cl = JSON.parse((await env.DADOS.get(K.CLIENTES)) || "[]"), nomes = {};
            (Array.isArray(cl) ? cl : []).forEach(function (c) { if (c && c.id) nomes[c.id] = c.nome; });
            (Array.isArray(ch) ? ch : []).forEach(function (c) {
                if (!c || ["pronto", "entregue", "cancelado"].indexOf(c.status) >= 0) return;
                var tot = (c.itens || []).reduce(function (a, i) { return a + (i.qtd || 1) * (i.valor || 0); }, 0) + (c.maoObra || 0) - (c.desconto || 0);
                if (!(tot > 0.009)) return;
                r.push({ fonte: emp, area: EMPRESAS[emp].area, tipo: "entrada", v: r2(tot), dia: "", pago: false, previsto: true,
                    desc: EMPRESAS[emp].icone + " Chamado Nº " + String(c.num || "").padStart(4, "0") + " (em andamento)", quem: linha(nomes[c.clienteId] || "", 60), link: paginaEmp(emp) + "#ch-" + c.id });
            });
        } catch (e) {}
    }
    return r;
}

/* 💳 dia em que vence a fatura em que cai uma compra feita no dia "dia" (fecha no diaFecha; sem dia de fechar, vale o mês) */
function venceDaCompra(c, dia) {
    var a = +dia.slice(0, 4), m = +dia.slice(5, 7), d = +dia.slice(8, 10), f = c.diaFecha || 0, v = c.diaVence || 0;
    function dm(a2, m2, d2) { while (m2 > 12) { m2 -= 12; a2++; } var fm = new Date(Date.UTC(a2, m2, 0)).getUTCDate(); return a2 + "-" + String(m2).padStart(2, "0") + "-" + String(Math.min(d2, fm)).padStart(2, "0"); }
    if (!v) return dia;
    if (f) { var mf = d >= f ? m + 1 : m; return dm(a, v > f ? mf : mf + 1, v); }
    return d <= v ? dm(a, m, v) : dm(a, m + 1, v);
}
/* mes = "AAAA-MM"; todos = juntarTudo().todos; pn = painel() de hoje; cartBco = cartoesDoBanco() */
export async function projecaoMes(env, opc) {
    var mes = opc.mes, hoje = opc.hoje, cfg = opc.cfg, todos = opc.todos, dados = opc.dados || {}, pn = opc.painel || {}, cartBco = opc.cartBco || {};
    var ini = mes + "-01", fim = fimDoMes(mes), itens = [], semData = [];
    var cartoes = {}; (cfg.contas || []).forEach(function (c) { if (c.tipo === "cartao") cartoes[c.id] = c; });
    function contaCartaoBanco(x) { var c = x.conta && cartoes[x.conta]; return !!(c && cartBco[c.id]); }

    /* 1) o que está em aberto no site */
    todos.forEach(function (x) {
        if (x.pago) return;
        /* compra no cartão ligado ao banco: já vem na fatura que o banco manda. Mas uma cobrança que ainda vai acontecer
           (ex.: 📺 Netflix no cartão, dia 07/01; Farley, 31/dez/2026: "não está saindo nenhum valor da assinatura para janeiro")
           ainda não está na fatura do banco: entra no dia em que vence a fatura em que ela vai cair. */
        if (x.tipo === "saida" && contaCartaoBanco(x)) {
            if (!x.dia || x.dia < hoje || x.bco) return;
            var cc = cartoes[x.conta], venc = venceDaCompra(cc, x.dia);
            /* Farley, 31/dez/2026: "tem várias assinaturas que eu tenho que pagar anual em janeiro... por que elas não estão aí?":
               fica no dia da cobrança (o mês em que ele paga), com o dia da fatura no nome */
            x = Object.assign({}, x, { desc: (x.desc || x.quem || "") + " · no " + cc.nome + (cc.final4 ? " ••" + cc.final4 : "") + " (fatura de " + venc.slice(8) + "/" + venc.slice(5, 7) + ")" });
        }
        var it = { tipo: x.tipo === "saida" ? "saida" : "entrada", v: r2(x.v || 0), dia: x.dia || "", desc: linha(x.desc || x.quem || "", 110), quem: linha(x.desc ? x.quem : "", 60),
            fonte: x.fonte, area: x.area || "outro", origem: x.origem || "", link: x.link || (x.fonte === "caixa" ? "/financeiro/#lanc" : ""), id: x.fonte === "caixa" ? x.id : "", tarefa: x.tarefa || "", parcela: x.parcela || "" };
        if (!(it.v > 0)) return;
        if (!it.dia) semData.push(it);
        else if (it.dia <= fim) itens.push(it);
    });

    /* 2) 🔁 próximas vezes das tarefas que repetem (a vez de agora já entrou acima) */
    (dados.tarefas || []).forEach(function (t) {
        if (!t || !t.repete || t.feito || t.naoFez || (t.origem && t.origem.tipo === "pagamentos")) return;
        var v = valorDaVez(t); if (!(v > 0)) return;
        var tipo = (t.pag || {}).tipo === "pagar" ? "saida" : "entrada", pg = t.pag || {};
        ocorrencias(t, fim, hoje).forEach(function (d) {
            itens.push({ tipo: tipo, v: v, dia: d, desc: linha(t.t, 110), quem: linha(pg.cli || "", 60), fonte: "tarefa", area: pg.area || "outro", rec: true, origem: "",
                link: "/agenda/?seg=financeiro&tf=" + encodeURIComponent(t.id) + "#tarefas" });
        });
    });
    /* a vez de agora de uma tarefa que repete também é "que repete" */
    var repete = {}; (dados.tarefas || []).forEach(function (t) { if (t && t.repete) repete[t.id] = 1; });
    itens.forEach(function (it) { if (it.fonte === "tarefa" && it.tarefa && repete[it.tarefa]) it.rec = true; });

    /* 3) 💳 faturas que vencem até o fim do mês */
    var pc = {}; (pn.contas || []).forEach(function (c) { pc[c.id] = c; });
    Object.keys(cartoes).forEach(function (id) {
        var c = cartoes[id]; if (c.ativa === false) return;
        var k = cartBco[id], nome = c.nome + (c.final4 ? " ••" + c.final4 : "");
        if (k) {
            var pr = k.prox;
            if (pr && pr.v > 0 && DIA_OK.test(pr.venc || "") && pr.venc >= hoje && pr.venc <= fim)
                itens.push({ tipo: "saida", v: r2(pr.v), dia: pr.venc, desc: "💳 Fatura do " + nome + (pr.estimado ? " (estimativa)" : ""), fonte: "fatura", fatura: true, estimado: !!pr.estimado, area: "outro", link: "/financeiro/#contas" });
            return;
        }
        var C = pc[id] || {};
        if (C.fechada > 0.009 && DIA_OK.test(C.vence || "") && C.vence <= fim)
            itens.push({ tipo: "saida", v: r2(C.fechada), dia: C.vence < hoje ? hoje : C.vence, desc: "💳 Fatura do " + nome + (C.vence < hoje ? " (venceu " + C.vence.slice(8) + "/" + C.vence.slice(5, 7) + ")" : ""), fonte: "fatura", fatura: true, area: "outro", link: "/financeiro/#contas" });
        if (C.ciclo > 0.009 && DIA_OK.test(C.vence || "")) {
            var vc = maisMesDia(C.vence, 1);
            if (vc <= fim) itens.push({ tipo: "saida", v: r2(C.ciclo), dia: vc < hoje ? hoje : vc, desc: "💳 Fatura do " + nome + " (compras depois do fechamento, estimativa)", fonte: "fatura", fatura: true, estimado: true, area: "outro", link: "/financeiro/#contas" });
        }
    });

    /* 4) 🛠️ chamados em andamento com orçamento */
    try { semData = semData.concat(await chamadosAndamento(env)); } catch (e) {}

    itens.forEach(function (it) { it.grupo = grupoDe(it); it.atrasado = it.dia < hoje; });
    /* ⚠️ Farley, 31/dez/2026: "o meu caixa certo sempre vai ser o que você está puxando do Pluggy... quando não achar vínculo,
       você me mostra quando chegar a data". O que já passou da data e não foi achado no banco (nem marcado como pago) fica
       numa lista à parte, "não identificados", e NÃO entra no saldo: o saldo é só o que os bancos mostram + o que ainda vai vencer. */
    var naoIdent = itens.filter(function (it) { return it.atrasado; });
    itens = itens.filter(function (it) { return !it.atrasado; });
    naoIdent.sort(function (a, b) { return a.dia < b.dia ? 1 : -1; });
    semData.forEach(function (it) { it.grupo = grupoDe(it); });

    /* saldo: hoje → começo do mês → dia a dia */
    var saldoHoje = r2(pn.patrimonio || 0), antes = { ent: 0, sai: 0, n: 0, atr: 0 }, dias = {}, tot = { ent: 0, sai: 0 }, porGr = { entrada: {}, saida: {} };
    itens.sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : a.tipo === b.tipo ? b.v - a.v : a.tipo === "entrada" ? -1 : 1; });
    var noMes = [], antesL = [];
    itens.forEach(function (it) {
        if (it.dia < ini) { antes[it.tipo === "saida" ? "sai" : "ent"] += it.v; antes.n++; if (it.atrasado) antes.atr++; antesL.push(it); return; }
        noMes.push(it);
        var d = dias[it.dia] = dias[it.dia] || { dia: it.dia, ent: 0, sai: 0 };
        if (it.tipo === "saida") { d.sai += it.v; tot.sai += it.v; } else { d.ent += it.v; tot.ent += it.v; }
        var g = porGr[it.tipo][it.grupo] = porGr[it.tipo][it.grupo] || { v: 0, n: 0 }; g.v += it.v; g.n++;
    });
    var saldoIni = r2(saldoHoje + antes.ent - antes.sai), s = saldoIni, menor = { v: saldoIni, dia: ini };
    var diasL = Object.keys(dias).sort().map(function (k) {
        var d = dias[k]; d.ent = r2(d.ent); d.sai = r2(d.sai); s = r2(s + d.ent - d.sai); d.saldo = s;
        if (s < menor.v) menor = { v: s, dia: k };
        return d;
    });
    function grupos(tipo, nomes) { return Object.keys(porGr[tipo]).map(function (k) { return { id: k, nome: nomes[k] || k, v: r2(porGr[tipo][k].v), n: porGr[tipo][k].n }; }).sort(function (a, b) { return b.v - a.v; }); }
    var semEnt = r2(semData.filter(function (x) { return x.tipo === "entrada"; }).reduce(function (a, x) { return a + x.v; }, 0));
    var semSai = r2(semData.filter(function (x) { return x.tipo === "saida"; }).reduce(function (a, x) { return a + x.v; }, 0));
    return {
        ok: true, mes: mes, ini: ini, fim: fim, hoje: hoje,
        saldoHoje: saldoHoje, antes: { ent: r2(antes.ent), sai: r2(antes.sai), n: antes.n, atr: antes.atr }, saldoIni: saldoIni,
        receber: r2(tot.ent), pagar: r2(tot.sai), saldoFim: r2(saldoIni + tot.ent - tot.sai), menor: menor,
        gruposRec: grupos("entrada", GR_REC), gruposPag: grupos("saida", GR_PAG),
        dias: diasL, itens: noMes.slice(0, 600), antesItens: antesL.slice(0, 300),
        semData: semData.sort(function (a, b) { return b.v - a.v; }).slice(0, 200), semEnt: semEnt, semSai: semSai,
        naoIdent: naoIdent.slice(0, 300), naoN: naoIdent.length,
        naoEnt: r2(naoIdent.filter(function (x) { return x.tipo === "entrada"; }).reduce(function (a, x) { return a + x.v; }, 0)),
        naoSai: r2(naoIdent.filter(function (x) { return x.tipo === "saida"; }).reduce(function (a, x) { return a + x.v; }, 0))
    };
}
