/* =========================================================
   💰 Caixa geral (Farley, 16/dez/2026): o que os clientes pagaram, de qualquer lugar do site.
   SÓ O ADMINISTRADOR vê e mexe (aba 💰 Caixa da /agenda/).

   KV "DADOS", chave "caixa:geral":
     { lanc: [ { id, dia "AAAA-MM-DD", v (R$), area, desc, cli, forma, origem ("tf:<id da tarefa>:<passo ou -1>" | "sp:<encomenda>:<parcela>" | "" lançado à mão), em, por } ] }
   Áreas: eventos, camisas, assinaturas, informatica, outro.
   📺 Assinaturas NÃO entram como lançamento: o recebido fica nas próprias assinaturas (KV "assinaturas") e o caixa soma de lá,
   para não contar duas vezes. Receber uma assinatura pela tarefa marca o pago lá.
   👕 Camisas: a loja Sports é outro site; a parcela recebida aqui fica lançada aqui (e não volta em "Pagamentos pendentes"),
   mas a baixa na loja continua sendo feita lá.

   Tarefa automática "💰 Pagamentos pendentes" (todo mês, a partir do dia 10): um passo por pessoa devendo,
   com valor, WhatsApp e de onde vem (passo.ref: "as:<nome>" assinaturas · "tf:<id>" pagamento de outra tarefa · "sp:<enc>:<i>" parcela da Sports).
   ========================================================= */

export var CH_CAIXA = "caixa:geral";
export var AREAS = ["eventos", "camisas", "assinaturas", "informatica", "outro"];
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
export function valor(v) { var n = Number(String(v == null ? "" : v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; }
export function area(v) { return AREAS.indexOf(v) >= 0 ? v : ""; }
export function tel(v) { return String(v || "").replace(/\D/g, "").slice(0, 15); }

export async function lerCaixa(env) {
    var t = await env.DADOS.get(CH_CAIXA), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    if (!d || !Array.isArray(d.lanc)) d = { lanc: [] };
    return d;
}
export async function gravarCaixa(env, d) {
    d.lanc = d.lanc.slice(-5000);
    await env.DADOS.put(CH_CAIXA, JSON.stringify(d));
}
export function novoLanc(l, por) {
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dia: DIA_OK.test(l.dia || "") ? l.dia : hoje(), v: valor(l.v),
        area: area(l.area) || "outro", desc: linha(l.desc, 120), cli: linha(l.cli, 60), forma: linha(l.forma, 20), origem: linha(l.origem, 100), em: Date.now(), por: linha(por, 40) };
}
export function hoje() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

/* ---------- 📺 Assinaturas: as mesmas contas da página /assinaturas/ ---------- */
export function slug(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60); }
var chaveNome = slug;
function mesesVencidos(ano) { var h = hoje(), a = +h.slice(0, 4); return +ano < a ? 12 : +ano > a ? 0 : +h.slice(5, 7); }
function temDesc(m, i) { if (!(m.desconto > 0)) return false; if (m.cobranca !== "mensal") return true; var ini = m.descIni || 0; return i >= ini && (!m.descMeses || i < ini + m.descMeses); }
function r2(v) { return Math.round(v * 100) / 100; }
function valorMes(m, i) { return r2(Math.max(0, m.valor - (temDesc(m, i) ? m.desconto : 0))); }
function valorAno(m) { return r2(Math.max(0, m.valor - (m.desconto > 0 ? m.desconto : 0))); }
export function faltaAssinatura(m, ano) {
    if (m.cobranca === "mensal") { var n = mesesVencidos(ano), f = 0; for (var i = 0; i < n; i++) if (!(m.meses || [])[i]) f += valorMes(m, i); return r2(f); }
    return r2(Math.max(0, valorAno(m) - (m.recebido || 0)));
}
/* Ano das assinaturas que vale agora: o atual, ou o mais novo antes dele */
export function anoAssin(as) {
    var a = hoje().slice(0, 4), anos = Object.keys((as && as.anos) || {}).filter(function (x) { return x <= a; }).sort();
    return as && as.anos && as.anos[a] ? a : anos.pop() || "";
}
/* Quem deve nas assinaturas: [ { nome, tel, itens: [ { sid, mid, nome, falta } ], total } ] */
export function devedoresAssin(as) {
    var ano = anoAssin(as); if (!ano) return [];
    var por = {}, sv = {};
    (as.servicos || []).forEach(function (s) { sv[s.id] = s; });
    Object.keys(as.anos[ano] || {}).forEach(function (sid) {
        if (!sv[sid] || sv[sid].ativo === false) return;
        (as.anos[ano][sid].membros || []).forEach(function (m) {
            var f = faltaAssinatura(m, ano); if (!(f > 0)) return;
            var k = chaveNome(m.nome), p = por[k] = por[k] || { nome: m.nome, itens: [], total: 0 };
            p.itens.push({ sid: sid, mid: m.id, nome: sv[sid].nome, falta: f }); p.total = r2(p.total + f);
        });
    });
    var pes = as.pessoas || {};
    return Object.keys(por).map(function (k) {
        var p = por[k], pk = Object.keys(pes).filter(function (n) { return chaveNome(n) === k; })[0];
        p.tel = pk && pes[pk].tel || ""; p.ano = ano; return p;
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
}
/* Marca como pago tudo o que essa pessoa devia (até o mês atual). Devolve o que mudou, para desfazer. */
export function pagarAssin(as, nome) {
    var ano = anoAssin(as), k = chaveNome(nome), antes = [];
    if (!ano) return antes;
    Object.keys(as.anos[ano] || {}).forEach(function (sid) {
        (as.anos[ano][sid].membros || []).forEach(function (m) {
            if (chaveNome(m.nome) !== k || !(faltaAssinatura(m, ano) > 0)) return;
            antes.push({ ano: ano, sid: sid, mid: m.id, recebido: m.recebido || 0, pagoEm: m.pagoEm || 0, meses: (m.meses || []).slice() });
            if (m.cobranca === "mensal") { var n = mesesVencidos(ano); m.meses = m.meses || []; for (var i = 0; i < 12; i++) m.meses[i] = !!m.meses[i] || i < n; }
            else { m.recebido = valorAno(m); m.pagoEm = Date.now(); }
        });
    });
    return antes;
}
export function desfazerAssin(as, antes) {
    (antes || []).forEach(function (a) {
        var c = as.anos && as.anos[a.ano] && as.anos[a.ano][a.sid], m = c && (c.membros || []).filter(function (x) { return x.id === a.mid; })[0];
        if (!m) return;
        if (m.cobranca === "mensal") m.meses = a.meses; else { m.recebido = a.recebido; m.pagoEm = a.pagoEm; }
    });
}
/* Recebido das assinaturas em cada mês de um ano: anual pelo dia em que marcou pago, mensal pelo mês da mensalidade */
export function recebidoAssinMeses(as, ano) {
    var r = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    Object.keys((as && as.anos) || {}).forEach(function (a) {
        Object.keys(as.anos[a]).forEach(function (sid) {
            (as.anos[a][sid].membros || []).forEach(function (m) {
                if (m.cobranca === "mensal") { if (a === ano) (m.meses || []).forEach(function (ok, i) { if (ok) r[i] += valorMes(m, i); }); }
                else if (m.pagoEm && m.recebido > 0) {
                    var d = new Date(m.pagoEm - 3 * 3600000).toISOString();
                    if (d.slice(0, 4) === ano) r[+d.slice(5, 7) - 1] += Math.min(m.recebido, valorAno(m) || m.recebido);
                }
            });
        });
    });
    return r.map(r2);
}

/* ---------- 👕 Loja Sports: parcelas que vencem até "ate" e ainda não foram lançadas aqui ---------- */
function parcelaPaga(p) { return !!(p.pago || p.paga || p.pagoEm || p.recebido || p.status === "pago"); }
export async function parcelasSports(env, ate, caixa) {
    var chaves = [], cursor = null;
    do {
        var l = await env.DADOS.list({ prefix: "sports:encomenda:", cursor: cursor, limit: 1000 });
        l.keys.forEach(function (k) { chaves.push(k.name); });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor && chaves.length < 2000);
    var lancadas = {};
    (caixa.lanc || []).forEach(function (x) { if (x.origem) lancadas[x.origem] = 1; });
    var r = [];
    var encs = await Promise.all(chaves.slice(-600).map(function (k) { return env.DADOS.get(k).then(function (t) { try { return JSON.parse(t); } catch (e) { return null; } }); }));
    encs.forEach(function (e) {
        if (!e || !e.id || e.status === "cancelado") return;
        var ps = e.parcelas || [];
        ps.forEach(function (p, i) {
            if (!p || !DIA_OK.test(p.vence || "") || p.vence > ate || parcelaPaga(p)) return;
            var ref = "sp:" + String(e.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) + ":" + i;
            if (lancadas[ref]) return;
            r.push({ t: "👕 " + linha(e.nome || "Cliente", 50) + " — camisas, parcela " + (i + 1) + (ps.length > 1 ? " de " + ps.length : "") + (e.numero ? " (pedido nº " + e.numero + ")" : "") + " · venceu " + p.vence.slice(8) + "/" + p.vence.slice(5, 7),
                v: valor(p.valor), tel: tel(e.whats), cli: linha(e.nome, 60), area: "camisas", ref: ref });
        });
    });
    return r;
}

/* ---------- 💰 Os passos da tarefa "Pagamentos pendentes" do mês ---------- */
export async function passosPendentes(env, dados, as, ate) {
    var passos = [];
    devedoresAssin(as).forEach(function (p) {
        passos.push({ t: "📺 " + p.nome + " — assinaturas: " + p.itens.map(function (x) { return x.nome; }).join(", "), v: p.total, tel: tel(p.tel), cli: linha(p.nome, 60), area: "assinaturas", ref: "as:" + slug(p.nome) });
    });
    (dados.tarefas || []).forEach(function (t) {
        if (t.naoFez || (t.origem && t.origem.tipo === "pagamentos")) return;
        /* Passos com valor são as partes do pagamento: aí entram os passos, não o total da tarefa */
        var emPartes = (t.sub || []).some(function (s) { return s.v > 0; });
        if (t.pag && t.pag.v > 0 && !t.pag.pg && !emPartes)
            passos.push({ t: "📋 " + (t.pag.cli || "Cliente") + " — " + linha(t.t, 80), v: t.pag.v, tel: t.pag.tel || "", cli: t.pag.cli || "", area: t.pag.area || "outro", ref: "tf:" + t.id + ":-1" });
        if (t.feito) return;
        (t.sub || []).forEach(function (s, i) {
            if (!(s.v > 0) || s.pg || s.f || (s.dia && s.dia > ate)) return;
            passos.push({ t: "📋 " + (s.cli || (t.pag && t.pag.cli) || linha(t.t, 50)) + " — " + linha(s.t, 70), v: s.v, tel: s.tel || (t.pag && t.pag.tel) || "", cli: s.cli || (t.pag && t.pag.cli) || "", area: s.area || (t.pag && t.pag.area) || "outro", ref: "tf:" + t.id + ":" + i });
        });
    });
    var caixa = await lerCaixa(env);
    try { passos = passos.concat(await parcelasSports(env, ate, caixa)); } catch (e) {}
    return passos;
}
