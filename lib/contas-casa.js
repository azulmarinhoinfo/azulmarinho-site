/* =========================================================
   🏠 Contas da casa (Farley, 30/dez/2026: "criar lá nas assinaturas também páginas... da CEMIG, da Copasa, de energia,
   páginas de telefonia"). Página /assinaturas/contas.html, API /api/contas-casa. Só o administrador.

   KV "DADOS", chave "casa:contas":
     { contas: [ { id, nome, icone, empresa, tipo (agua | luz | internet | telefone | outro), dia (vencimento 1-31, 0 = sem),
                   valor (médio/último, digitado), forma, nota, busca: [palavras para achar no extrato],
                   partes: [ { nome, v (R$) ou pct (%) } ] (quem divide a conta com ele),
                   pre: { ligado, cada (dias), valor, ultima "AAAA-MM-DD" } (pré-pago: recarga a cada N dias),
                   em (ms) } ],
       em }
   Nada pessoal fica no código: nomes, valores e números são digitados por ele na página e ficam só no KV.

   📜 Histórico do banco: só LÊ o caixa geral (lib/caixa.js). Para cada conta, as saídas cuja descrição (ou quem recebeu)
   tem uma das palavras da busca: as últimas 6, o último valor e a média dos últimos 3.
   📶 Lembrete de recarga: pré-pago com recarga ligada = UMA tarefa aberta na agenda (grupo 🏠 Casa, senão o padrão),
   "📶 Recarregar <nome>", prazo = próxima recarga, origem { tipo: "contasCasa", id: "rec<id>" }.
   Só quando ele salva ou marca "✓ Recarreguei" (POST), nunca ao abrir a página.
   ========================================================= */

import { limparTarefa, novoId as novoIdTarefa } from "./agenda.js";

export var CH_CASA = "casa:contas";
export var TIPOS = ["agua", "luz", "internet", "telefone", "outro"];
export var MAX_CONTAS = 40;
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var ID_OK = /^[a-z0-9]{3,30}$/;

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function texto(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, max); }
export function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function r2(n) { return Math.round(n * 100) / 100; }
/* "1.234,56", "89,9", 89.9 → número; vazio, negativo ou absurdo → 0 */
export function numero(v, max) {
    if (typeof v === "number") return isFinite(v) && v > 0 ? Math.min(r2(v), max) : 0;
    var s = String(v == null ? "" : v);
    if (/^\s*-/.test(s)) return 0;
    s = s.replace(/[^\d,.]/g, "");
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    var n = Number(s);
    return isFinite(n) && n > 0 ? Math.min(r2(n), max) : 0;
}
function inteiro(v, min, max) { var n = parseInt(v, 10); return isFinite(n) ? Math.max(min, Math.min(max, n)) : 0; }
export function novoIdConta() { return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
export function somaDias(dia, n) { var d = new Date(dia + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function difDias(a, b) { return Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000); }

/* palavras da busca: minúsculas, sem acento, sem repetir (ex.: "Tríade" e "triade" viram uma só) */
export function limparBusca(l) {
    var lista = Array.isArray(l) ? l : String(l == null ? "" : l).split(/[,;\n]+/);
    var out = [];
    lista.forEach(function (p) {
        var w = norm(linha(p, 30)).replace(/[^a-z0-9 .&-]/g, "").trim();
        if (w.length >= 2 && out.indexOf(w) < 0 && out.length < 6) out.push(w);
    });
    return out;
}

export function limparConta(c, antiga) {
    c = c && typeof c === "object" ? c : {};
    var o = {
        id: ID_OK.test(String(c.id || "")) ? String(c.id) : novoIdConta(),
        nome: linha(c.nome, 60) || "Conta",
        icone: linha(c.icone, 8) || "🏠",
        empresa: linha(c.empresa, 60),
        tipo: TIPOS.indexOf(c.tipo) >= 0 ? c.tipo : "outro",
        dia: inteiro(c.dia, 0, 31),
        valor: numero(c.valor, 100000),
        forma: linha(c.forma, 40),
        nota: texto(c.nota, 1000),
        busca: limparBusca(c.busca),
        partes: [],
        em: Date.now()
    };
    (Array.isArray(c.partes) ? c.partes : []).slice(0, 8).forEach(function (p) {
        if (!p || typeof p !== "object") return;
        var x = { nome: linha(p.nome, 40) }, pct = numero(p.pct, 100), v = numero(p.v, 100000);
        if (pct) x.pct = pct; else if (v) x.v = v;
        if (x.nome || x.pct || x.v) o.partes.push(x);
    });
    var p = c.pre && typeof c.pre === "object" ? c.pre : null;
    if (p && (p.ligado === true || p.cada || p.valor || p.ultima)) {
        o.pre = { ligado: p.ligado === true, cada: inteiro(p.cada, 1, 365) || 30, valor: numero(p.valor, 10000), ultima: DIA_OK.test(p.ultima || "") ? p.ultima : "" };
        /* o "✓ Recarreguei" é do servidor: salvar com a data vazia não apaga a que já estava */
        if (!o.pre.ultima && antiga && antiga.pre && antiga.pre.ultima && p.ultima == null) o.pre.ultima = antiga.pre.ultima;
    }
    return o;
}

export function limparCasa(d) {
    d = d && typeof d === "object" ? d : {};
    var vistos = {}, contas = [];
    (Array.isArray(d.contas) ? d.contas : []).forEach(function (c) {
        if (contas.length >= MAX_CONTAS || !c || typeof c !== "object") return;
        var x = limparConta(c);
        if (vistos[x.id]) return;
        if (c.em) x.em = +c.em || x.em;
        vistos[x.id] = 1; contas.push(x);
    });
    return { contas: contas, em: +d.em || 0 };
}

/* ---------- 📶 pré-pago ---------- */
/* { dia, faltam, alerta (passou ou faltam ≤ 7 dias) } ou null (sem recarga ligada ou sem a data da última) */
export function proximaRecarga(conta, hoje) {
    var p = conta && conta.pre;
    if (!p || !p.ligado || !DIA_OK.test(p.ultima || "")) return null;
    var dia = somaDias(p.ultima, p.cada || 30), faltam = difDias(dia, hoje || hojeBR());
    return { dia: dia, faltam: faltam, alerta: faltam <= 7 };
}

/* ---------- 🔎 histórico do banco ---------- */
/* As saídas do caixa, já com o texto normalizado (faça uma vez por caixa: lib/memo.js derivado) */
export function saidasNorm(lanc) {
    var out = [];
    (lanc || []).forEach(function (l) {
        if (!l || l.tipo !== "saida" || l.pago === false || l.junto || !(Number(l.v) > 0) || !DIA_OK.test(l.dia || "")) return;
        out.push({ dia: l.dia, v: r2(Number(l.v)), desc: linha(l.desc || l.cli, 80), n: norm((l.desc || "") + " " + (l.cli || "")) });
    });
    out.sort(function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0; });   // mais novas primeiro
    return out;
}
/* { id: [ {dia, v, desc} até max ] }, do mais novo para o mais velho */
export function achadosDe(contas, saidas, max) {
    max = max || 6;
    var res = {}, ativos = [];
    (contas || []).forEach(function (c) { res[c.id] = []; if (c.busca && c.busca.length) ativos.push(c); });
    if (!ativos.length) return res;
    for (var i = 0; i < saidas.length; i++) {
        var s = saidas[i], todosCheios = true;
        for (var j = 0; j < ativos.length; j++) {
            var c = ativos[j], lst = res[c.id];
            if (lst.length >= max) continue;
            todosCheios = false;
            if (c.busca.some(function (w) { return s.n.indexOf(w) >= 0; })) lst.push({ dia: s.dia, v: s.v, desc: s.desc });
        }
        if (todosCheios) break;
    }
    return res;
}
export function resumoAchados(lst) {
    lst = lst || [];
    var tres = lst.slice(0, 3), soma = tres.reduce(function (a, x) { return a + x.v; }, 0);
    return { ultimo: lst.length ? lst[0].v : 0, ultimoDia: lst.length ? lst[0].dia : "", media3: tres.length ? r2(soma / tres.length) : 0 };
}

/* ---------- 👥 quem divide ---------- */
/* base = o valor digitado; sem ele, o último que veio do banco */
export function divisao(conta, base) {
    var b = conta.valor || base || 0, rec = 0;
    var partes = (conta.partes || []).map(function (p) {
        var v = p.pct ? r2(b * p.pct / 100) : (p.v || 0);
        rec += v;
        return { nome: p.nome, v: r2(v), pct: p.pct || 0 };
    });
    return { base: r2(b), partes: partes, receber: r2(rec), sua: r2(Math.max(0, b - rec)) };
}

export function infoConta(conta, achados, hoje) {
    var r = resumoAchados(achados);
    return Object.assign(r, { prox: proximaRecarga(conta, hoje), div: divisao(conta, r.ultimo) });
}

/* ---------- ➕ contas sugeridas (sem valores e sem números: ele preenche) ---------- */
export function contasSugeridas() {
    return [
        { nome: "Água", icone: "💧", empresa: "Copasa", tipo: "agua", busca: ["copasa"] },
        { nome: "Luz", icone: "⚡", empresa: "CEMIG", tipo: "luz", busca: ["cemig"] },
        { nome: "Internet", icone: "🌐", empresa: "Tríade", tipo: "internet", busca: ["triade"] },
        { nome: "Vivo", icone: "📱", empresa: "Vivo", tipo: "telefone", busca: ["vivo"] },
        { nome: "Claro pré-pago", icone: "📶", empresa: "Claro", tipo: "telefone", busca: ["claro"], pre: { ligado: false, cada: 30 } },
        { nome: "Claro Prezão", icone: "📶", empresa: "Claro", tipo: "telefone", busca: ["claro"], pre: { ligado: true, cada: 90 },
            nota: "Número só para o WhatsApp: recarregar a cada 90 dias para não perder o número." }
    ].map(function (c, i) { c.id = "c" + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5); return limparConta(c); });
}

/* ---------- 📋 tarefa de recarga na agenda ---------- */
export function oidRecarga(id) { return ("rec" + id).slice(0, 40); }
export function listaCasa(dados) {
    var ls = (dados && dados.listas) || [];
    var l = ls.filter(function (x) { return norm(x.nome).trim() === "casa"; })[0] || ls.filter(function (x) { return x.id === "casa"; })[0]
        || ls.filter(function (x) { return x.id === "geral"; })[0] || ls[0];
    return l ? l.id : "geral";
}
function abertasDe(dados, id) {
    var oid = oidRecarga(id);
    return (dados.tarefas || []).filter(function (t) { return t && !t.feito && t.origem && t.origem.tipo === "contasCasa" && t.origem.id === oid; });
}
/* Cria, acerta ou tira a tarefa aberta da recarga. Devolve true se mudou algo em dados. Tarefa feita nunca é mexida. */
export function tarefaRecarga(dados, conta, hoje, autor) {
    if (!dados || !Array.isArray(dados.tarefas)) return false;
    var abertas = abertasDe(dados, conta.id), prox = proximaRecarga(conta, hoje), mudou = false;
    if (!prox) {
        if (abertas.length) { dados.tarefas = dados.tarefas.filter(function (t) { return abertas.indexOf(t) < 0; }); mudou = true; }
        return mudou;
    }
    var titulo = ("📶 Recarregar " + conta.nome).slice(0, 200);
    var nota = "Recarga a cada " + conta.pre.cada + " dias" + (conta.pre.valor ? " (R$ " + conta.pre.valor.toFixed(2).replace(".", ",") + ")" : "") +
        ". Depois de recarregar, aperte ✓ Recarreguei hoje em /assinaturas/contas.html (a próxima data anda sozinha).";
    var t = abertas[0];
    if (abertas.length > 1) { dados.tarefas = dados.tarefas.filter(function (x) { return abertas.indexOf(x) < 1; }); mudou = true; }
    if (!t) {
        t = limparTarefa({ t: titulo, nota: nota, lista: listaCasa(dados), resp: "admin", prio: 2, prazo: prox.dia });
        t.origem = { tipo: "contasCasa", id: oidRecarga(conta.id) };
        t.id = novoIdTarefa(); t.criadoPor = "admin"; t.autor = autor || "🏠 Contas da casa"; t.criadoEm = Date.now(); t.feito = false;
        dados.tarefas.push(t);
        return true;
    }
    if (t.t !== titulo) { t.t = titulo; mudou = true; }
    if (t.prazo !== prox.dia) { t.prazo = prox.dia; mudou = true; }
    if (t.nota !== nota) { t.nota = nota; mudou = true; }
    if (mudou) { t.editadoEm = Date.now(); t.editadoPor = "admin"; }
    return mudou;
}
/* Conta apagada: sai a tarefa aberta (as feitas ficam) */
export function tirarTarefaRecarga(dados, id) {
    var abertas = abertasDe(dados, id);
    if (!abertas.length) return false;
    dados.tarefas = dados.tarefas.filter(function (t) { return abertas.indexOf(t) < 0; });
    return true;
}
