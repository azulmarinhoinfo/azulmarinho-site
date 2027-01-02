/* =========================================================
   💰 Financeiro geral (Farley, 16/dez/2026): tudo o que o site tem a pagar e a receber, num lugar só.
   SÓ O ADMINISTRADOR vê (aba 💰 Caixa da /agenda/, GET /api/agenda?caixa=AAAA-MM).

   Nada é copiado: cada parte do site continua guardando o seu dinheiro, e aqui só se junta tudo
   num "movimento" igual para todos:
     { fonte, area, tipo: "entrada"|"saida", v (R$), dia "AAAA-MM-DD" ("" = sem data),
       pago (true = já aconteceu; false = a receber/a pagar), desc, quem, link, id? (lançamento do caixa geral), tarefa? }

   De onde vem cada coisa:
     caixa      KV "caixa:geral" (lib/caixa.js): recebido/pago pelas tarefas e lançamentos à mão
                (lançamento com pago:false = conta a pagar/receber marcada para um dia)
     tarefa     KV "agenda:dados": pagamento da tarefa (pag, tipo "pagar" ou a receber) e passos com valor ainda em aberto
     sports     loja Sports (mesmo KV, "sports:…"): pagamentos dos clientes, parcelas a receber e o caixa da loja
                (contas a pagar, gastos e outras entradas)
     informatica KV "atend:caixa" (entradas e saídas da oficina) e o que falta receber dos chamados prontos/entregues
     eventos    KV "tarefas" → caixa de cada evento (gastos, pagos ou não, e entradas) e KV "fornecedores"
                (valor do fornecedor que não foi detalhado em itens). Sem data própria: vale o dia do evento.
     assinaturas KV "assinaturas": recebido dos membros (lib/caixa.js) e quem ainda deve

   🏦 Bancos (para depois): cada conta do banco vira um nome em "conta" no lançamento do caixa geral, e cada
   transação importada entra como lançamento com origem "banco:<conta>:<id da transação>" (pago:true).
   A conciliação liga a transação a um movimento em aberto daqui (mesmo valor, data perto) em vez de lançar de novo.
   ========================================================= */

import { EMPRESAS, chaves, paginaEmp } from "./atendimentos.js";
import { lerCaixa, lerCaixaLeitura, txtParcela, valor, AREAS, recebidoAssinMeses, devedoresAssin, encomendasSports, slug } from "./caixa.js";
import { lerV, cobertura, CH_VINC } from "./vinculo.js";
import { lerJSONLeitura, derivado, congelarSe } from "./memo.js";
import { lerFin } from "./fin-config.js";
import { resumoEmp, emListaFin, temParcelas } from "./emprestimos.js";

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
function r2(v) { return Math.round(v * 100) / 100; }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function lerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
async function ler(env, chave, padrao) { var t = await env.DADOS.get(chave); var d = t ? lerJson(t) : null; return d == null ? padrao : d; }
function diaDe(ms) {
    if (typeof ms === "string" && DIA_OK.test(ms.slice(0, 10))) return ms.slice(0, 10);
    var d = new Date(+ms - 3 * 3600000); return ms && !isNaN(d) ? d.toISOString().slice(0, 10) : "";
}

/* ---------- Tarefas da agenda ---------- */
export function movsTarefas(dados) {
    var r = [];
    (dados.tarefas || []).forEach(function (t) {
        if (t.naoFez || (t.origem && t.origem.tipo === "pagamentos")) return;   // a de Pagamentos pendentes só repete as outras
        var pg = t.pag || {}, tipo = pg.tipo === "pagar" ? "saida" : "entrada";
        var emPartes = (t.sub || []).some(function (s) { return s.v > 0; });
        var diaT = t.prazo || (t.ag && t.ag.dia) || "";
        var base = { fonte: "tarefa", tarefa: t.id, tipo: tipo, link: "/agenda/?seg=financeiro&tf=" + encodeURIComponent(t.id) + "#tarefas" };
        if (pg.v > 0 && !pg.pg && !emPartes)
            r.push(Object.assign({}, base, { k: "tf:" + t.id + ":-1", area: pg.area || "outro", v: pg.v, dia: diaT, pago: false, desc: linha(t.t, 100), quem: pg.cli || "" }));
        (t.sub || []).forEach(function (s, i) {
            if (!(s.v > 0) || s.pg || (t.feito && s.f)) return;
            r.push(Object.assign({}, base, { k: "tf:" + t.id + ":" + i, area: s.area || pg.area || "outro", v: s.v, dia: s.dia || diaT, pago: false, desc: linha(t.t, 60) + " · " + linha(s.t, 60), quem: s.cli || pg.cli || "" }));
        });
    });
    return r;
}

/* ---------- Caixa geral (lançamentos) ---------- */
export function movsCaixa(cx) {
    /* 🔗 junto = lançamento do banco que ficou dentro de um lançado à mão (lib/vinculo.js): não conta */
    return cx.lanc.filter(function (l) { return !l.junto; }).map(function (l) {
        var bco = !!l.bco || /^banco:/.test(l.origem || "");
        return { fonte: "caixa", id: l.id, k: bco ? "" : "cx:" + l.id, bco: bco, area: l.area, tipo: l.tipo === "saida" ? "saida" : "entrada", v: l.v, dia: l.dia, pago: l.pago !== false,
            desc: l.desc || "", quem: l.cli || "", forma: l.forma || "", conta: l.conta || "", origem: l.origem || "", cat: l.cat || "", subcat: l.subcat || "", empresa: l.empresa || "", pes: Array.isArray(l.pes) ? l.pes : [], evt: l.evt || "", pq: l.pq ? 1 : 0, parcela: txtParcela(l), parteDe: l.parteDe || "", parte: l.parte || "" };
    });
}

/* ---------- Loja Sports ---------- */
async function movsSports(env) {
    var r = [], link = "https://sports.azulmarinhoinfo.com.br/admin/";
    (await encomendasSports(env)).forEach(function (e) {
        var nome = linha(e.nome, 60), n = e.numero ? "Encomenda nº " + e.numero : "Encomenda";
        (e.pagamentos || []).forEach(function (p) {
            if (p.valor > 0 && DIA_OK.test(p.data || "")) r.push({ k: p.id ? "spp:" + e.id + ":" + p.id : "", fonte: "sports", area: "camisas", tipo: "entrada", v: r2(p.valor), dia: p.data, pago: true, desc: n + (p.obs ? " · " + linha(p.obs, 60) : ""), quem: nome, forma: p.forma || "", link: link });
        });
        if (e.status === "cancelado" || e.paraEstoque) return;
        (e.parcelas || []).forEach(function (p) {
            if (p.valor > 0) r.push({ k: p.id ? "sp:" + e.id + ":" + p.id : "", fonte: "sports", area: "camisas", tipo: "entrada", v: r2(p.valor), dia: DIA_OK.test(p.vence || "") ? p.vence : "", pago: false, desc: n + " · parcela", quem: nome, link: link });
        });
    });
    var cxs = await ler(env, "sports:caixa", null);
    ((cxs && cxs.lancamentos) || []).forEach(function (l) {
        if (!(l.valor > 0)) return;
        r.push({ k: l.id ? "spc:" + l.id : "", fonte: "sports", area: "camisas", tipo: l.tipo === "saida" ? "saida" : "entrada", v: r2(l.valor), dia: DIA_OK.test(l.data || "") ? l.data : "", pago: !!l.pago,
            desc: linha(l.desc, 80) + (l.cat ? " · " + linha(l.cat, 40) : ""), quem: "", link: link });
    });
    return r;
}

/* ---------- Informática (oficina) ---------- */
/* ⚡ Volt e 🛡️ Vigia usam o mesmo sistema (24/dez/2026): fonte "volt"/"vigia", área do 💰 da empresa (lib/atendimentos.js EMPRESAS) */
async function movsInformatica(env, emp) {
    emp = EMPRESAS[emp] ? emp : "informatica";
    var K = chaves(emp), fonte = emp, area = EMPRESAS[emp].area, pg = paginaEmp(emp);
    var r = [], cx = await ler(env, K.CAIXA, null), lancs = (cx && Array.isArray(cx.lancs)) ? cx.lancs : [], pagos = {};
    var chamados = await ler(env, K.CHAMADOS, []), clientes = await ler(env, K.CLIENTES, []), nomes = {}, cliDoCh = {};
    (Array.isArray(clientes) ? clientes : []).forEach(function (c) { if (c && c.id) nomes[c.id] = c.nome; });
    (Array.isArray(chamados) ? chamados : []).forEach(function (c) { if (c && c.id) cliDoCh[c.id] = c.clienteId; });
    lancs.forEach(function (l) {
        if (!(l.valor > 0)) return;
        if (l.tipo === "entrada" && l.chamadoId) pagos[l.chamadoId] = (pagos[l.chamadoId] || 0) + l.valor;
        r.push({ k: l.id ? "atl:" + emp + ":" + l.id : "", fonte: fonte, area: area, tipo: l.tipo === "saida" ? "saida" : "entrada", v: r2(l.valor), dia: DIA_OK.test(l.data || "") ? l.data : "", pago: true,
            desc: linha(l.desc || l.cat || "Oficina", 80), quem: linha(nomes[l.clienteId || cliDoCh[l.chamadoId]] || "", 60), forma: l.forma || "", cat: l.cat || "", link: pg + "#caixa" });
    });
    (Array.isArray(chamados) ? chamados : []).forEach(function (c) {
        if (!c || (c.status !== "pronto" && c.status !== "entregue")) return;
        var tot = (c.itens || []).reduce(function (a, i) { return a + (i.qtd || 1) * (i.valor || 0); }, 0) + (c.maoObra || 0) - (c.desconto || 0);
        var falta = r2(Math.max(0, tot) - (pagos[c.id] || 0));
        if (!(falta > 0.009)) return;
        var et = (c.etapas || []).filter(function (x) { return x.s === c.status; }).pop();
        r.push({ k: "atc:" + emp + ":" + c.id, fonte: fonte, area: area, tipo: "entrada", v: falta, dia: et ? diaDe(et.em) : diaDe(c.criadoEm), pago: false,
            desc: "Chamado Nº " + String(c.num || "").padStart(4, "0"), quem: linha(nomes[c.clienteId] || "", 60), link: pg + "#ch-" + c.id });
    });
    return r;
}

/* ---------- Eventos ---------- */
async function movsEventos(env) {
    var r = [], eventos = await ler(env, "eventos", []), tarefas = await ler(env, "tarefas", {}), forn = await ler(env, "fornecedores", {});
    (Array.isArray(eventos) ? eventos : []).forEach(function (ev) {
        if (!ev || !ev.id) return;
        var nomeEv = linha(ev.titulo || ev.id, 60), dia = DIA_OK.test(ev.data || "") ? ev.data : "";
        var c = tarefas && tarefas[ev.id], itens = c && c.caixa && Array.isArray(c.caixa.itens) ? c.caixa.itens : [], detalhados = {};
        /* 💵 Pagou só uma parte (pg.parte) ou algumas parcelas: o que já pagou conta como pago, o resto fica em aberto (17/dez) */
        function partes(base, v, pago, pg) {
            if (pago || !pg || pg.f === "doacao") return [Object.assign({}, base, { v: v, pago: pago })];
            var pt = Math.max(0, Math.min(+pg.parte || 0, v)), n = pg.f === "parcelado" ? Math.max(2, +pg.n || 2) : Math.max(1, +pg.n || 1);
            var ja = pt + (n > 1 ? (v - pt) / n * Math.min(n, +pg.pagas || 0) : 0);
            ja = Math.round(ja * 100) / 100;
            if (ja <= 0) return [Object.assign({}, base, { v: v, pago: false })];
            var out = [Object.assign({}, base, { v: ja, pago: true, dia: DIA_OK.test(pg.parteEm || "") ? pg.parteEm : base.dia, desc: base.desc + " (parte paga)" })];
            if (v - ja > 0.004) out.push(Object.assign({}, base, { v: Math.round((v - ja) * 100) / 100, pago: false, desc: base.desc + " (falta)" }));
            return out;
        }
        itens.forEach(function (x) {
            var v = valor(x && x.v); if (!v) return;
            if (x.forn) detalhados[String(x.forn).toLowerCase()] = 1;
            r = r.concat(partes({ k: x.id ? "ev:" + ev.id + ":" + x.id : "", fonte: "eventos", area: "eventos", tipo: x.e ? "entrada" : "saida", dia: dia,
                desc: nomeEv + " · " + linha(x.d || x.cat || "Gasto", 60), quem: linha(x.forn, 60), link: "/admin/" }, v, x.e ? true : !!x.pago, x.pg));
        });
        (Array.isArray(forn && forn[ev.id]) ? forn[ev.id] : []).forEach(function (f) {
            var v = valor(f && f.valor); if (!v || detalhados[String(f.nome || "").toLowerCase()]) return;
            r = r.concat(partes({ k: "evf:" + ev.id + ":" + slug(f.nome) + "~" + slug(f.tipo), fonte: "eventos", area: "eventos", tipo: "saida", dia: dia, desc: nomeEv + " · " + linha(f.tipo || "Fornecedor", 40), quem: linha(f.nome, 60), link: "/admin/" }, v, !!f.pago, f.pg));
        });
    });
    return r;
}

/* ---------- Assinaturas ---------- */
export async function movsAssinaturas(env, ano) {
    var r = [], as = await ler(env, "assinaturas", null);
    if (!as) return { movs: r, custo: 0 };
    /* 📂 29/dez/2026: cada assinatura na classificação Assinaturas › <nome> (lib/assinaturas-fin.js); só lê, não cria nada */
    var cfgA = null; try { cfgA = await lerFin(env); } catch (e) {}
    var cEnt = ((cfgA && cfgA.cats) || []).filter(function (c) { return c.tipo === "entrada" && slug(c.nome) === "assinaturas"; })[0];
    function subDe(s) { var n = slug((s && s.familia) || (/^office/.test((s && s.id) || "") ? "Office 365" : (s && s.nome) || "")), x = cEnt && (cEnt.subs || []).filter(function (y) { return slug(y.nome) === n; })[0]; return x ? x.id : ""; }
    (as.servicos || []).forEach(function (s) {
        recebidoAssinMeses(as, ano, s.id).forEach(function (v, i) {
            if (v > 0) r.push({ fonte: "assinaturas", area: "assinaturas", tipo: "entrada", v: r2(v), dia: ano + "-" + String(i + 1).padStart(2, "0") + "-01", pago: true, resumoMes: true,
                desc: "Assinaturas recebidas no mês · " + s.nome, quem: "", link: "/assinaturas/#servicos/" + s.id, empresa: "assinaturas", cat: cEnt ? cEnt.id : "", subcat: subDe(s) });
        });
    });
    /* quem já tem conta a receber pré-lançada no caixa geral (origem asr:) não entra de novo aqui */
    var cx0 = null; try { cx0 = await lerCaixaLeitura(env); } catch (e) {}
    var temAsr = cx0 ? derivado(cx0, "temAsr", function () {
        var r0 = {};
        cx0.lanc.forEach(function (l) { var mo = /^asr:\d{4}:([a-z0-9]+):([a-z0-9]+)/.exec(l.origem || ""); if (mo && l.pago === false) r0[mo[1] + ":" + mo[2]] = 1; });
        return r0;
    }) : {};
    devedoresAssin(as).forEach(function (p) {
        var itens = p.itens.filter(function (x) { return !temAsr[x.sid + ":" + x.mid]; }); if (!itens.length) return;
        var tot = r2(itens.reduce(function (t, x) { return t + x.falta; }, 0));
        r.push({ fonte: "assinaturas", area: "assinaturas", tipo: "entrada", v: tot, dia: "", pago: false, desc: "Assinaturas: " + itens.map(function (x) { return x.nome; }).join(", "), quem: p.nome, link: "/assinaturas/", empresa: "assinaturas", cat: cEnt ? cEnt.id : "" });
    });
    var custo = 0, doAno = (as.anos && as.anos[ano]) || {};
    Object.keys(doAno).forEach(function (sid) { custo += +doAno[sid].custo || 0; });
    return { movs: r, custo: r2(custo) };
}

/* ---------- Tudo junto (todos os movimentos, de todas as partes do site) ---------- */
export async function juntarTudo(env, dados, ano) {
    /* ⚡ 26/dez/2026: as partes são lidas ao mesmo tempo (antes, uma depois da outra), na mesma ordem no resultado */
    /* ⚡ 02/jan/2027: o caixa é lido uma vez só (lib/memo.js) e os movimentos dele são refeitos só quando ele muda.
       Os movimentos são compartilhados entre os acessos: NÃO mude nenhum deles (quem precisa mudar faz uma cópia, como o vinc/vk aqui embaixo). */
    var cx = await lerCaixaLeitura(env), todos = derivado(cx, "movs", function () { return congelarSe(env, movsCaixa(cx)); }).concat(movsTarefas(dados)), custoAssin = 0, falhas = [];
    function junta(nome, f) { return Promise.resolve().then(f).catch(function () { falhas.push(nome); return []; }); }
    var partes = await Promise.all([
        junta("sports", function () { return movsSports(env); }),
        junta("informatica", function () { return movsInformatica(env, "informatica"); }),
        junta("volt", function () { return movsInformatica(env, "volt"); }),
        junta("vigia", function () { return movsInformatica(env, "vigia"); }),
        junta("eventos", function () { return movsEventos(env); }),
        junta("assinaturas", async function () { var a = await movsAssinaturas(env, ano); custoAssin = a.custo; return a.movs; })
    ]);
    partes.forEach(function (x) { todos = todos.concat(x || []); });
    /* 🤝 Empréstimo "vou pagando quando der" (sem parcelas): o que falta entra no ⏳ Em aberto (Farley, 28/dez/2026: "por que o
       da minha mãe entra e o do Damon não?" — só aparecia quando a tarefa dele tinha 💰 preenchido à mão). A tarefa do empréstimo
       não entra de novo. Com parcelas, cada parcela já é uma conta em aberto no caixa geral. */
    try {
        var cfgE = await lerFin(env), hjE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10), rsE = resumoEmp(cfgE, todos, hjE), tfEmp = {};
        emListaFin(cfgE).forEach(function (e) {
            if (e.tarefa) tfEmp[e.tarefa] = 1;
            if (temParcelas(e) || e.quitado) return;
            var r = rsE.itens.filter(function (x) { return x.id === e.id; })[0]; if (!r || !(r.falta > 0.009)) return;
            var rec = e.lado === "receber", quem = linha(e.credor || e.nome, 60);
            todos.push({ fonte: "emprestimo", area: "outro", tipo: rec ? "entrada" : "saida", v: r.falta, dia: DIA_OK.test(e.prazo || "") ? e.prazo : "", pago: false,
                desc: (rec ? "💵 Receber de " : "🤝 Devolver para ") + quem + " (empréstimo)", quem: quem, cat: "emprestimos", empresa: e.empresa || "", conta: e.conta || "", link: "/financeiro/#emprest" });
        });
        todos = todos.filter(function (x) { return !(x.fonte === "tarefa" && tfEmp[x.tarefa]); });
    } catch (e) {}
    /* 🔗 Vinculado a um movimento do banco (lib/vinculo.js): o item não conta de novo, e o movimento do banco mostra a que está ligado */
    try {
        var vRaw = await lerJSONLeitura(env, CH_VINC, null);
        var vc = vRaw ? derivado(vRaw, "cob", function () { return new WeakMap(); }) : null, vcx = vc && vc.get(cx);
        if (!vcx) { vcx = cobertura(await lerV(env), cx.lanc); if (vc) vc.set(cx, vcx); }
        vc = vcx;
        todos = todos.filter(function (x) { return !(x.k && vc.cob[x.k]); });
        todos = todos.map(function (x) {
            if (x.fonte !== "caixa" || !(vc.porB[x.id] || vc.porX[x.id])) return x;
            var y = Object.assign({}, x); if (vc.porB[x.id]) y.vinc = vc.porB[x.id]; if (vc.porX[x.id]) y.vk = vc.porX[x.id]; return y;
        });
    } catch (e) {}
    return { todos: todos, custoAssin: custoAssin, falhas: falhas };
}

/* O mês escolhido e os 12 meses do ano */
export function resumir(tudo, mes, hojeDia) {
    var ano = mes.slice(0, 4), fim = mes + "-31", todos = tudo.todos;
    var meses = [];
    for (var i = 0; i < 12; i++) {
        var mm = ano + "-" + String(i + 1).padStart(2, "0"), m = { mes: mm, ent: 0, sai: 0, porArea: {} };
        AREAS.forEach(function (a) { m.porArea[a] = { ent: 0, sai: 0 }; });
        meses.push(m);
    }
    todos.forEach(function (x) {
        if (!x.pago || !x.dia || x.dia.slice(0, 4) !== ano) return;
        var m = meses[+x.dia.slice(5, 7) - 1], k = x.tipo === "saida" ? "sai" : "ent", a = m.porArea[x.area] || m.porArea.outro;
        m[k] += x.v; a[k] += x.v;
    });
    meses.forEach(function (m) {
        m.ent = r2(m.ent); m.sai = r2(m.sai); m.total = m.ent;   // total = entradas (como antes)
        AREAS.forEach(function (a) { m.porArea[a].ent = r2(m.porArea[a].ent); m.porArea[a].sai = r2(m.porArea[a].sai); });
    });
    var ord = function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0; };
    /* O que aconteceu no mês (para a lista) */
    var movs = todos.filter(function (x) { return x.pago && x.dia.slice(0, 7) === mes; }).sort(ord);
    /* Em aberto: atrasado + até o fim do mês escolhido + sem data */
    var abertos = todos.filter(function (x) { return !x.pago && (!x.dia || x.dia <= fim); })
        .map(function (x) { return Object.assign({ atrasado: !!x.dia && x.dia < hojeDia }, x); })
        .sort(function (a, b) { return (a.dia || "9") < (b.dia || "9") ? -1 : 1; });
    var soma = function (l, t) { return r2(l.filter(function (x) { return x.tipo === t; }).reduce(function (s, x) { return s + x.v; }, 0)); };
    /* 📈 em aberto dos próximos 12 meses, somado por mês (Farley, 30/dez/2026: projeção para o próximo mês, 3, 6 e 12 meses) */
    var fimHoje = hojeDia.slice(0, 7) + "-31", aberFut = {};
    todos.forEach(function (x) {
        if (x.pago || !x.dia || x.dia <= fimHoje) return;
        var k = x.dia.slice(0, 7), a = aberFut[k] = aberFut[k] || { ent: 0, sai: 0 };
        if (x.tipo === "saida") a.sai = r2(a.sai + x.v); else a.ent = r2(a.ent + x.v);
    });
    return { ok: true, mes: mes, meses: meses, movs: movs.slice(0, 400), abertos: abertos.slice(0, 300), aberFut: aberFut,
        aReceber: soma(abertos, "entrada"), aPagar: soma(abertos, "saida"), custoAssin: tudo.custoAssin, areas: AREAS, falhas: tudo.falhas };
}

export async function fluxo(env, dados, mes, hojeDia) {
    return resumir(await juntarTudo(env, dados, mes.slice(0, 4)), mes, hojeDia);
}
