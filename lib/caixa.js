/* =========================================================
   💰 Caixa geral (Farley, 16/dez/2026): o que os clientes pagaram, de qualquer lugar do site.
   SÓ O ADMINISTRADOR vê e mexe (aba 💰 Caixa da /agenda/).

   KV "DADOS", chave "caixa:geral":
     { lanc: [ { id, dia "AAAA-MM-DD", v (R$), tipo ("entrada" | "saida"; sem tipo = entrada), pago (false = conta marcada
                 para o dia, ainda em aberto; sem = já aconteceu), conta (banco/carteira, para ligar os bancos depois),
                 area, desc, cli (de quem recebeu ou a quem pagou), forma, origem ("tf:<id da tarefa>:<passo ou -1>" | "sp:<encomenda>:<parcela>" | "" lançado à mão), em, por } ] }
   Áreas: eventos, camisas, assinaturas, informatica, piscinas, eletrica (Volt), seguranca (Vigia), outro.
   Campos do 💰 Financeiro (/financeiro/, 17/dez/2026): conta (id da conta/cartão do fin:config, ou um nome antigo), cat, subcat, empresa.
   📺 Assinaturas NÃO entram como lançamento: o recebido fica nas próprias assinaturas (KV "assinaturas") e o caixa soma de lá,
   para não contar duas vezes. Receber uma assinatura pela tarefa marca o pago lá.
   👕 Camisas (ligado à loja Sports em 16/dez/2026): o mesmo KV guarda as encomendas da loja ("sports:encomenda:<id>").
   O caixa soma de lá o que os clientes pagaram (e.pagamentos) e as entradas pagas do caixa da loja ("sports:caixa"),
   sem lançar aqui. Receber uma parcela pela tarefa dá a baixa na loja: a parcela sai de e.parcelas e vira um
   pagamento (como o botão "Receber parcela" do painel), com histórico que dá para desfazer lá ou aqui.

   venc (só para o 🤖 Jarvis, lib/zap-jarvis.js; não é gravado no passo): o dia combinado de cada cobrança (prazo/dia do passo, vencimento da parcela).
   Tarefa automática "💰 Pagamentos pendentes" (todo mês, a partir do dia 10): um passo por pessoa devendo,
   com valor, WhatsApp e de onde vem (passo.ref: "as:<nome>" assinaturas · "tf:<id>" pagamento de outra tarefa · "sp:<enc>:<id da parcela>" parcela da Sports).
   ========================================================= */

import { limparPes } from "./fin-pessoas.js";

import { lerJSONLeitura } from "./memo.js";
export var CH_CAIXA = "caixa:geral";
export var AREAS = ["eventos", "camisas", "assinaturas", "informatica", "piscinas", "eletrica", "seguranca", "outro"];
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
/* ⚡ Só para LER (02/jan/2027, lib/memo.js): o mesmo texto do caixa não é lido de novo. Nunca mude o que volta daqui;
   para mudar e gravar, use lerCaixa. */
export async function lerCaixaLeitura(env) {
    var d = await lerJSONLeitura(env, CH_CAIXA, null);
    return d && Array.isArray(d.lanc) ? d : { lanc: [] };
}
export async function gravarCaixa(env, d) {
    d.lanc = d.lanc.slice(-5000);
    await env.DADOS.put(CH_CAIXA, JSON.stringify(d));
}
export function novoLanc(l, por) {
    var n = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dia: DIA_OK.test(l.dia || "") ? l.dia : hoje(), v: valor(l.v),
        area: area(l.area) || "outro", desc: linha(l.desc, 120), cli: linha(l.cli, 60), forma: linha(l.forma, 20), origem: linha(l.origem, 100), em: Date.now(), por: linha(por, 40) };
    if (l.tipo === "saida") n.tipo = "saida";
    if (l.pago === false) n.pago = false;
    var ct = linha(l.conta, 40); if (ct) n.conta = ct;
    /* 💰 Financeiro (17/dez/2026): categoria, subcategoria e empresa (ids da página /financeiro/) */
    ["cat", "subcat", "empresa"].forEach(function (k) { var x = linha(l[k], 40).toLowerCase(); if (/^[a-z0-9-]{1,40}$/.test(x)) n[k] = x; });
    /* 👨‍👩‍👧‍👦 para quem é (28/dez/2026, lib/fin-pessoas.js) */
    var ps = limparPes(l.pes); if (ps.length) n.pes = ps;
    if (l.pq || ps.length) n.pq = 1;   // 👥 o Para quem foi escolhido (Pessoas, Empresas, Eventos ou Casa)
    /* 🎉 de qual evento (28/dez/2026: "Para quem" → Eventos); id do evento do KV "eventos" */
    var ev = linha(l.evt, 60); if (/^[A-Za-z0-9_-]{1,60}$/.test(ev)) n.evt = ev;
    return n;
}
/* 💳 compra parcelada que veio do banco (Farley, 28/dez/2026): "parcela 3 de 4 · compra de R$ 821,00 em 02/10/26" */
export function txtParcela(l) {
    if (!l || !(l.parc > 0 && l.parcDe > 1)) return "";
    var t = "parcela " + l.parc + " de " + l.parcDe;
    /* o Meu Pluggy nem sempre manda o valor total: aí é a parcela × o número de parcelas (cerca de) */
    var vt = l.vCompra > 0 ? Number(l.vCompra) : l.v > 0 ? l.v * l.parcDe : 0;
    if (vt) t += " · compra de " + (l.vCompra > 0 ? "" : "cerca de ") + "R$ " + vt.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    if (/^\d{4}-\d{2}-\d{2}$/.test(l.diaCompra || "")) t += " em " + l.diaCompra.slice(8, 10) + "/" + l.diaCompra.slice(5, 7) + "/" + l.diaCompra.slice(2, 4);
    return t;
}
export function hoje() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

/* ---------- 📺 Assinaturas: as mesmas contas da página /assinaturas/ ---------- */
export function slug(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60); }
var chaveNome = slug;
function mesesVencidos(ano) { var h = hoje(), a = +h.slice(0, 4); return +ano < a ? 12 : +ano > a ? 0 : +h.slice(5, 7); }
function temDesc(m, i) { if (!(m.desconto > 0)) return false; if (m.cobranca !== "mensal") return true; var ini = m.descIni || 0; return i >= ini && (!m.descMeses || i < ini + m.descMeses); }
function r2(v) { return Math.round(v * 100) / 100; }
/* 💬 Valor combinado de UMA cobrança (Farley, 24/dez/2026: "pede para recalcular"): m.acerto = R$ a mais (+) ou a menos (−)
   só nessa cobrança (anual: o ano; mensal: o mês m.acertoMes). m.acertoOrig guarda o valor de antes. A MESMA conta está
   em assinaturas/index.html (valorMes/valorCob) e em lib/assinaturas-acessos.js: mude nos três. */
export function acertoDe(m, i) { var a = Number(m.acerto) || 0; if (!a) return 0; return m.cobranca === "mensal" ? (i === (m.acertoMes | 0) ? a : 0) : a; }
function valorMes(m, i) { return r2(Math.max(0, m.valor - (temDesc(m, i) ? m.desconto : 0) + acertoDe(m, i))); }
function valorAno(m) { return r2(Math.max(0, m.valor - (m.desconto > 0 ? m.desconto : 0) + acertoDe(m))); }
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
/* 💬 Combinou outro valor com a pessoa (mudou o valor do passo na tarefa 💰 Pagamentos pendentes): o que ela deve passa
   a ser "novo". A diferença vai para as assinaturas em aberto dela (proporcional), como acerto SÓ dessa cobrança.
   Nunca mexe no que já foi pago: anual só se ainda não pagou nada a mais que o novo valor; mensal só no mês em aberto.
   Devolve quanto ficou valendo (o total que ela deve agora). */
export function combinarAssin(as, nome, novo) {
    var ano = anoAssin(as), k = chaveNome(nome), itens = [];
    if (!ano || !(novo >= 0)) return null;
    Object.keys(as.anos[ano] || {}).forEach(function (sid) {
        (as.anos[ano][sid].membros || []).forEach(function (m) {
            if (chaveNome(m.nome) !== k) return;
            var f = faltaAssinatura(m, ano); if (!(f > 0)) return;
            if (m.cobranca === "mensal") {
                var n = mesesVencidos(ano), alvo = -1;
                if (m.acerto && !(m.meses || [])[m.acertoMes | 0]) alvo = m.acertoMes | 0;
                else if (m.acerto) return;                                   // o acerto antigo já foi pago: esse fica como está
                else for (var i = n - 1; i >= 0; i--) if (!(m.meses || [])[i]) { alvo = i; break; }
                if (alvo < 0) return;
                itens.push({ m: m, f: f, mes: alvo, min: -valorMes(m, alvo) });
            } else itens.push({ m: m, f: f, min: -f });
        });
    });
    var tot = r2(itens.reduce(function (a, x) { return a + x.f; }, 0)), delta = r2(novo - tot);
    if (!itens.length || Math.abs(delta) < 0.01) return tot;
    var resto = delta;
    itens.forEach(function (x, j) {
        var d = j === itens.length - 1 ? resto : r2(delta * x.f / tot);
        d = Math.max(d, x.min); resto = r2(resto - d);
        var m = x.m, base = m.cobranca === "mensal" ? valorMes(m, x.mes) - acertoDe(m, x.mes) : valorAno(m) - acertoDe(m);
        var a = r2((Number(m.acerto) || 0) + d);
        if (Math.abs(a) < 0.01) { delete m.acerto; delete m.acertoMes; delete m.acertoOrig; delete m.acertoEm; return; }
        if (!m.acerto) m.acertoOrig = r2(base);
        m.acerto = a; m.acertoEm = Date.now(); if (m.cobranca === "mensal") m.acertoMes = x.mes;
    });
    return r2(devedoresAssin(as).filter(function (p) { return chaveNome(p.nome) === k; }).reduce(function (a, p) { return a + p.total; }, 0));
}
/* Marca como pago tudo o que essa pessoa devia (até o mês atual). Devolve o que mudou, para desfazer. */
export function pagarAssin(as, nome) {
    var ano = anoAssin(as), k = chaveNome(nome), antes = [];
    if (!ano) return antes;
    Object.keys(as.anos[ano] || {}).forEach(function (sid) {
        (as.anos[ano][sid].membros || []).forEach(function (m) {
            if (chaveNome(m.nome) !== k || !(faltaAssinatura(m, ano) > 0)) return;
            antes.push({ ano: ano, sid: sid, mid: m.id, recebido: m.recebido || 0, pagoEm: m.pagoEm || 0, meses: (m.meses || []).slice(), pags: Array.isArray(m.pags) ? m.pags.slice() : null });
            if (m.cobranca === "mensal") { var n = mesesVencidos(ano); m.meses = m.meses || []; for (var i = 0; i < 12; i++) m.meses[i] = !!m.meses[i] || i < n; }
            else {
                /* 💵 histórico de pagamentos (29/dez/2026): o que faltava entra como um pagamento de hoje */
                var dif = r2(valorAno(m) - (m.recebido || 0));
                if (dif > 0 && !Array.isArray(m.pags) && m.recebido > 0 && m.pagoEm) m.pags = [{ v: r2(m.recebido), dia: new Date(m.pagoEm - 3 * 3600000).toISOString().slice(0, 10), em: m.pagoEm }];
                if (dif > 0) { m.pags = (Array.isArray(m.pags) ? m.pags : []).concat([{ v: dif, dia: hoje(), em: Date.now(), forma: "tarefa" }]).slice(-60); }
                m.recebido = valorAno(m); m.pagoEm = Date.now();
            }
        });
    });
    return antes;
}
export function desfazerAssin(as, antes) {
    (antes || []).forEach(function (a) {
        var c = as.anos && as.anos[a.ano] && as.anos[a.ano][a.sid], m = c && (c.membros || []).filter(function (x) { return x.id === a.mid; })[0];
        if (!m) return;
        if (m.cobranca === "mensal") m.meses = a.meses;
        else { m.recebido = a.recebido; m.pagoEm = a.pagoEm; if (a.pags) m.pags = a.pags; else if ("pags" in a) delete m.pags; }
    });
}
/* Recebido das assinaturas em cada mês de um ano: anual pelo dia em que marcou pago, mensal pelo mês da mensalidade */
export function recebidoAssinMeses(as, ano, soSid) {
    var r = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    Object.keys((as && as.anos) || {}).forEach(function (a) {
        Object.keys(as.anos[a]).forEach(function (sid) {
            if (soSid && sid !== soSid) return;
            (as.anos[a][sid].membros || []).forEach(function (m) {
                /* 💰 o que tem lançamento no caixa geral (lib/assinaturas-fin.js) já conta por lá: aqui não soma de novo */
                if (m.cobranca === "mensal") { if (a === ano) (m.meses || []).forEach(function (ok, i) { if (ok && !(m.mlanc && m.mlanc[i])) r[i] += valorMes(m, i); }); }
                else if (Array.isArray(m.pags) && m.pags.length && m.recebido > 0) {
                    /* 💵 pagamentos em partes (29/dez/2026): cada um no mês em que foi pago, sem passar do valor do ano */
                    var teto = Math.min(m.recebido, valorAno(m) || m.recebido), soma = 0;
                    m.pags.slice().sort(function (x, y) { return (x.dia || "") < (y.dia || "") ? -1 : 1; }).forEach(function (pg) {
                        var v = Number(pg.v) || 0, cabe = v > 0 ? Math.max(0, Math.min(v, teto - soma)) : v;
                        soma += cabe;
                        if (pg.lanc) return;
                        var dd = /^\d{4}-\d{2}-\d{2}$/.test(pg.dia || "") ? pg.dia : pg.em ? new Date(pg.em - 3 * 3600000).toISOString().slice(0, 10) : "";
                        if (dd.slice(0, 4) === ano) r[+dd.slice(5, 7) - 1] += cabe;
                    });
                    /* marcado no ✏️ sem histórico (o resto, se houver): no dia do último pagamento */
                    var resto = r2(teto - soma);
                    if (resto > 0.009 && m.pagoEm) { var d0 = new Date(m.pagoEm - 3 * 3600000).toISOString(); if (d0.slice(0, 4) === ano) r[+d0.slice(5, 7) - 1] += resto; }
                }
                else if (m.pagoEm && m.recebido > 0) {
                    var d = new Date(m.pagoEm - 3 * 3600000).toISOString();
                    if (d.slice(0, 4) === ano) r[+d.slice(5, 7) - 1] += Math.min(m.recebido, valorAno(m) || m.recebido);
                }
            });
        });
    });
    return r.map(r2);
}

/* ---------- 👕 Loja Sports (mesmo KV, chaves "sports:…") ---------- */
var CH_ENC = "sports:encomenda:";
var ID_SP = /^[a-z0-9]{4,20}$/;
function novoIdSp() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function lerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
export async function encomendasSports(env) {
    var chaves = [], cursor = null;
    do {
        var l = await env.DADOS.list({ prefix: CH_ENC, cursor: cursor, limit: 1000 });
        l.keys.forEach(function (k) { chaves.push(k.name); });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor && chaves.length < 3000);
    return (await Promise.all(chaves.map(function (k) { return env.DADOS.get(k).then(lerJson); }))).filter(function (e) { return e && e.id; });
}
function brDiaSp(d) { return d.slice(8) + "/" + d.slice(5, 7); }

/* Parcelas a receber que vencem até "ate" (a parcela paga sai da lista da loja, então não volta) */
export async function parcelasSports(env, ate) {
    var r = [];
    (await encomendasSports(env)).forEach(function (e) {
        if (e.status === "cancelado" || e.paraEstoque || !ID_SP.test(e.id)) return;
        var ps = (e.parcelas || []).slice().sort(function (a, b) { return a.vence < b.vence ? -1 : 1; });
        ps.forEach(function (p, i) {
            if (!p || !ID_SP.test(p.id || "") || !DIA_OK.test(p.vence || "") || p.vence > ate || !(p.valor > 0)) return;
            r.push({ t: "👕 " + linha(e.nome || "Cliente", 50) + " — camisas, parcela " + (i + 1) + (ps.length > 1 ? " de " + ps.length : "") + (e.numero ? " (encomenda nº " + e.numero + ")" : "") + " · vence " + brDiaSp(p.vence),
                v: valor(p.valor), tel: tel(e.whats), cli: linha(e.nome, 60), area: "camisas", ref: "sp:" + e.id + ":" + p.id, venc: p.vence });
        });
    });
    return r;
}

/* Histórico igual ao do painel da loja (lib/historico.js de lá), para o "desfazer" de lá funcionar */
var FORA_H = ["historico", "mudouEm", "id", "numero", "em"];
function registrarSp(e, antes, desc) {
    var chaves = {};
    Object.keys(antes).concat(Object.keys(e)).forEach(function (k) { if (FORA_H.indexOf(k) < 0) chaves[k] = true; });
    var a = {}, d = {}, mudou = false;
    Object.keys(chaves).forEach(function (k) {
        var va = antes[k] === undefined ? null : antes[k], vd = e[k] === undefined ? null : e[k];
        if (JSON.stringify(va) !== JSON.stringify(vd)) { a[k] = va; d[k] = vd; mudou = true; }
    });
    if (!mudou) return;
    var h = Array.isArray(antes.historico) ? antes.historico.slice() : [];
    h.unshift({ id: novoIdSp(), em: new Date().toISOString(), antes: a, depois: d, desc: String(desc).slice(0, 140) });
    e.historico = h.slice(0, 80);
}
function reaisSp(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ","); }

/* ref "sp:<encomenda>:<parcela>" (ou o número da parcela, das tarefas antigas).
   Devolve { desf } para desfazer, { ja: true } se a parcela já tinha sido recebida, ou { erro }. */
export async function receberSports(env, ref, dia) {
    var m = /^sp:([a-z0-9]{4,20}):([a-z0-9]{1,20})$/.exec(ref || "");
    if (!m) return { erro: "Parcela da loja inválida." };
    var e = lerJson(await env.DADOS.get(CH_ENC + m[1]));
    if (!e) return { erro: "Essa encomenda não está mais na loja Sports." };
    var ps = e.parcelas || [], p = ps.filter(function (x) { return x.id === m[2]; })[0];
    if (!p && /^\d{1,2}$/.test(m[2])) p = ps[+m[2]];
    if (!p) return { ja: true };
    var antes = JSON.parse(JSON.stringify(e));
    var pag = { id: novoIdSp(), valor: p.valor, data: DIA_OK.test(dia || "") ? dia : hoje(), forma: "pix", obs: "Parcela de " + brDiaSp(p.vence) + " · recebida pela agenda" };
    e.pagamentos = (e.pagamentos || []).concat([pag]);
    e.parcelas = ps.filter(function (x) { return x !== p; });
    registrarSp(e, antes, "💰 Parcela recebida pela agenda: " + reaisSp(p.valor));
    e.mudouEm = new Date().toISOString();
    await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
    return { desf: { sp: e.id, pag: pag.id, parc: { id: p.id, valor: p.valor, vence: p.vence } }, valor: p.valor };
}
export async function desfazerSports(env, d) {
    if (!d || !ID_SP.test(d.sp || "")) return;
    var e = lerJson(await env.DADOS.get(CH_ENC + d.sp));
    if (!e) return;
    var antes = JSON.parse(JSON.stringify(e));
    e.pagamentos = (e.pagamentos || []).filter(function (x) { return x.id !== d.pag; });
    if (d.parc && !(e.parcelas || []).some(function (x) { return x.id === d.parc.id; })) e.parcelas = (e.parcelas || []).concat([d.parc]);
    registrarSp(e, antes, "↩️ Desfeito pela agenda: parcela de " + reaisSp(d.parc && d.parc.valor));
    e.mudouEm = new Date().toISOString();
    await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
}

/* 👕 Recebi de camisa numa tarefa comum (área "camisas", sem ser parcela da loja), Farley 19/dez/2026:
   acha o cliente na loja pelo WhatsApp (ou pelo nome) e dá a baixa nas encomendas que ele deve.
   O valor paga as parcelas mais antigas primeiro (parcela paga em parte fica com o resto);
   o que sobrar vira pagamento da encomenda mais antiga que ele deve sem parcela marcada (lista 💸 Quem deve da loja).
   Devolve { desf: { spm: [...] }, n } ou { nada: true } se ele não deve nada na loja. */
function fone(v) { var n = String(v || "").replace(/\D/g, ""); if (n.length === 10 || n.length === 11) n = "55" + n; return n; }
function nomeIgual(a, b) { return linha(a, 80).toLowerCase() === linha(b, 80).toLowerCase() && !!linha(a, 80); }
export async function receberCamisa(env, v, telefone, nome, dia) {
    if (!(v > 0)) return { nada: true };
    var w = fone(telefone);
    var todas = (await encomendasSports(env)).filter(function (e) { return e.status !== "cancelado" && !e.paraEstoque && ID_SP.test(e.id); });
    var dele = todas.filter(function (e) { return w ? fone(e.whats) === w : nomeIgual(e.nome, nome); });
    if (!dele.length && w) dele = todas.filter(function (e) { return nomeIgual(e.nome, nome); });
    if (!dele.length) return { nada: true };
    var cob = lerJson(await env.DADOS.get("sports:cobranca")) || {}, deve = {};
    (cob.resumo || []).forEach(function (c) { if (fone(c.whats) === fone(dele[0].whats) && c.falta > 0) (c.encs || []).forEach(function (n) { deve[n] = 1; }); });
    var abertas = dele.filter(function (e) { return deve[e.numero] || (e.parcelas || []).length; })
        .sort(function (a, b) { return (a.numero || 0) - (b.numero || 0); });
    if (!abertas.length) return { nada: true };
    var resto = r2(v), parcs = [];
    abertas.forEach(function (e) { (e.parcelas || []).forEach(function (p) { if (p && p.valor > 0) parcs.push({ e: e, p: p }); }); });
    parcs.sort(function (a, b) { return a.p.vence < b.p.vence ? -1 : a.p.vence > b.p.vence ? 1 : 0; });
    var porEnc = {};
    function parte(e) { return porEnc[e.id] = porEnc[e.id] || { e: e, valor: 0, antes: JSON.parse(JSON.stringify(e)), fora: [] }; }
    parcs.forEach(function (x) {
        if (resto <= 0.009) return;
        var usa = Math.min(resto, x.p.valor), pe = parte(x.e);
        pe.valor = r2(pe.valor + usa); resto = r2(resto - usa);
        if (usa >= x.p.valor - 0.009) pe.fora.push(x.p.id);
        else x.p.valor = r2(x.p.valor - usa);
    });
    /* sobra: vai para a encomenda que deve sem parcela marcada (a mais antiga), senão a primeira */
    var semParc = abertas.filter(function (e) { return !(e.parcelas || []).length; })[0];
    if (resto > 0.009) { var pe0 = parte(semParc || abertas[0]); pe0.valor = r2(pe0.valor + resto); }
    var spm = [];
    for (var id in porEnc) {
        var q = porEnc[id], e = q.e;
        var pag = { id: novoIdSp(), valor: q.valor, data: DIA_OK.test(dia || "") ? dia : hoje(), forma: "pix", obs: "Recebido pela agenda" };
        e.pagamentos = (e.pagamentos || []).concat([pag]);
        e.parcelas = (e.parcelas || []).filter(function (p) { return q.fora.indexOf(p.id) < 0; });
        registrarSp(e, q.antes, "💰 Recebido pela agenda: " + reaisSp(q.valor));
        e.mudouEm = new Date().toISOString();
        await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
        spm.push({ sp: e.id, n: e.numero || "", pag: pag.id, parc: q.antes.parcelas || [] });
    }
    return { desf: { spm: spm }, n: spm.map(function (x) { return x.n; }) };
}
/* 👕 Recebi na tarefa de UMA encomenda (origem sports, 26/dez/2026): a baixa vai direto nessa encomenda,
   sem procurar pelo telefone. Paga as parcelas dela (as mais antigas primeiro); o que sobrar vira pagamento dela.
   Devolve o mesmo { desf: { spm } } do receberCamisa (o ↩ Desfazer é o mesmo), ou { erro }. */
export async function receberEncomenda(env, idEnc, v, dia, forma) {
    if (!ID_SP.test(idEnc || "") || !(v > 0)) return { erro: "Encomenda inválida." };
    var e = lerJson(await env.DADOS.get(CH_ENC + idEnc));
    if (!e) return { erro: "Essa encomenda não está mais na loja Sports." };
    var antes = JSON.parse(JSON.stringify(e)), resto = r2(v), fora = [];
    (e.parcelas || []).slice().sort(function (a, b) { return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0; }).forEach(function (p) {
        if (resto <= 0.009 || !p || !(p.valor > 0)) return;
        var usa = Math.min(resto, p.valor); resto = r2(resto - usa);
        if (usa >= p.valor - 0.009) fora.push(p.id); else p.valor = r2(p.valor - usa);
    });
    /* formas do painel da loja: pix, dinheiro, cartao, transferencia, outro */
    var FORMAS = { pix: "pix", dinheiro: "dinheiro", debito: "cartao", credito: "cartao", boleto: "outro", transf: "transferencia", outro: "outro" };
    var pag = { id: novoIdSp(), valor: r2(v), data: DIA_OK.test(dia || "") ? dia : hoje(), forma: FORMAS[forma] || "pix", obs: "Recebido pela agenda (tarefa da encomenda)" };
    e.pagamentos = (e.pagamentos || []).concat([pag]);
    e.parcelas = (e.parcelas || []).filter(function (p) { return fora.indexOf(p.id) < 0; });
    registrarSp(e, antes, "💰 Recebido pela agenda: " + reaisSp(v));
    e.mudouEm = new Date().toISOString();
    await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
    return { desf: { spm: [{ sp: e.id, n: e.numero || "", pag: pag.id, parc: antes.parcelas || [] }] }, n: [e.numero || ""] };
}
export async function desfazerCamisa(env, d) {
    var lst = (d && d.spm) || [];
    for (var i = 0; i < lst.length; i++) {
        var x = lst[i];
        if (!x || !ID_SP.test(x.sp || "")) continue;
        var e = lerJson(await env.DADOS.get(CH_ENC + x.sp));
        if (!e) continue;
        var antes = JSON.parse(JSON.stringify(e)), atuais = e.parcelas || [], val = 0;
        (e.pagamentos || []).forEach(function (p) { if (p.id === x.pag) val = p.valor; });
        e.pagamentos = (e.pagamentos || []).filter(function (p) { return p.id !== x.pag; });
        /* as parcelas voltam como eram; as criadas depois ficam */
        var ids = {}; (x.parc || []).forEach(function (p) { ids[p.id] = 1; });
        e.parcelas = (x.parc || []).concat(atuais.filter(function (p) { return !ids[p.id]; }));
        registrarSp(e, antes, "↩️ Desfeito pela agenda: recebido de " + reaisSp(val));
        e.mudouEm = new Date().toISOString();
        await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
    }
}

/* O que entrou na loja: pagamentos dos clientes + entradas pagas do caixa da loja, por mês do ano,
   e a lista do mês "mes" (para mostrar na aba 💰 Caixa) */
export async function recebidoSports(env, ano, mes) {
    var r = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], lista = [];
    function soma(dia, v, item) {
        if (!DIA_OK.test(dia || "") || !(v > 0)) return;
        if (dia.slice(0, 4) === ano) r[+dia.slice(5, 7) - 1] += v;
        if (dia.slice(0, 7) === mes) lista.push(Object.assign({ dia: dia, v: r2(v) }, item));
    }
    (await encomendasSports(env)).forEach(function (e) {
        (e.pagamentos || []).forEach(function (p) {
            soma(p.data, p.valor, { desc: "Encomenda nº " + (e.numero || "") + (p.obs ? " · " + linha(p.obs, 80) : ""), cli: linha(e.nome, 60), forma: p.forma || "" });
        });
    });
    var cxs = lerJson(await env.DADOS.get("sports:caixa"));
    ((cxs && cxs.lancamentos) || []).forEach(function (l) { if (l.tipo === "entrada" && l.pago) soma(l.data, l.valor, { desc: linha(l.desc, 80) + (l.cat ? " · " + linha(l.cat, 40) : ""), cli: "" }); });
    lista.sort(function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0; });
    return { meses: r.map(r2), lista: lista };
}

/* ---------- 💰 Os passos da tarefa "Pagamentos pendentes" do mês ---------- */
export async function passosPendentes(env, dados, as, ate) {
    var passos = [], daTarefa = {};
    devedoresAssin(as).forEach(function (p) {
        passos.push({ t: "📺 " + p.nome + " — assinaturas: " + p.itens.map(function (x) { return x.nome; }).join(", "), v: p.total, tel: tel(p.tel), cli: linha(p.nome, 60), area: "assinaturas", ref: "as:" + slug(p.nome) });
    });
    (dados.tarefas || []).forEach(function (t) {
        if (t.naoFez || (t.origem && t.origem.tipo === "pagamentos")) return;
        /* Passos com valor são as partes do pagamento: aí entram os passos, não o total da tarefa */
        var emPartes = (t.sub || []).some(function (s) { return s.v > 0; });
        if (t.pag && t.pag.tipo === "pagar") return;          // 💸 conta a pagar não entra na cobrança
        if (t.pag && t.pag.v > 0 && !t.pag.pg && !emPartes) {
            var pT = { t: "📋 " + (t.pag.cli || "Cliente") + " — " + linha(t.t, 80), v: t.pag.v, tel: t.pag.tel || "", cli: t.pag.cli || "", area: t.pag.area || "outro", ref: "tf:" + t.id + ":-1", venc: t.pag.venc || t.prazo || "" };
            if (t.pag.msg) pT.msg = t.pag.msg;
            /* 👕 Tarefa de uma encomenda da Sports com 💰: a cobrança é a da tarefa (data combinada); as parcelas da loja dessa encomenda não entram de novo */
            if (t.origem && t.origem.tipo === "sports" && t.origem.id) { pT.area = "camisas"; daTarefa[t.origem.id] = 1; }
            passos.push(pT);
        }
        if (t.feito) return;
        (t.sub || []).forEach(function (s, i) {
            if (!(s.v > 0) || s.pg || s.f || (s.dia && s.dia > ate)) return;
            passos.push({ t: "📋 " + (s.cli || (t.pag && t.pag.cli) || linha(t.t, 50)) + " — " + linha(s.t, 70), v: s.v, tel: s.tel || (t.pag && t.pag.tel) || "", cli: s.cli || (t.pag && t.pag.cli) || "", area: s.area || (t.pag && t.pag.area) || "outro", ref: "tf:" + t.id + ":" + i, venc: s.dia || t.prazo || "" });
        });
    });
    try { passos = passos.concat((await parcelasSports(env, ate)).filter(function (x) { var m = /^sp:([a-z0-9]{4,20}):/.exec(x.ref || ""); return !(m && daTarefa[m[1]]); })); } catch (e) {}
    return passos;
}
