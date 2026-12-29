/* =========================================================
   🎬 Grupo de cinema (Farley, 28/dez/2026): "a gente tem um grupo com várias pessoas que compram ingressos.
   Se a gente comprar 16 ingressos de uma vez no pacote, eles ficam mais baratos... as pessoas fazem Pix e já vai
   direto para esse caixa de cinema... vai ficando no sistema como pago dessas pessoas... aí a gente adquire um pacote.
   À medida que essas pessoas forem utilizando os ingressos, eu vou selecionando... e o pacote vai reduzindo até acabar."
   Página /assinaturas/cinema/ (aba 🎬 Cinema das Assinaturas), só o administrador.

   ⚠️ Repositório PÚBLICO: nenhum nome ou valor fica no código. Tudo fica no KV "DADOS", chave "cinema:dados"
   (+ "cinema:rev"; a versão anterior fica em "cinema:dados:antes" para voltar um passo).

   Formato:
   {
     preco: 0,                         R$ que cobra de cada ingresso (sugere o valor do pedido)
     tam: 16,                          ingressos por pacote
     saldoIni: 0,                      dinheiro que já estava no caixa do cinema antes de usar a página
     pessoas: [ { id, nome, tel } ],
     pedidos: [ { id, pes, q, v, dia, pago: "AAAA-MM-DD" | "", bco (id do lançamento do banco no caixa:geral), pac (pacote) } ]
                 pedido sem pac = está na fila do próximo pacote; pago = verde
     pacotes: [ { id, nome, dia, q, v, obs, ings: [ { id, pes ("" = livre), usado: "AAAA-MM-DD" | "", ped } ] } ]
     ign: [ id do lançamento do banco que "não é do cinema" ]
   }
   O dinheiro NÃO entra de novo no caixa geral: o Pix já vem do banco (Open Finance). Ligar o Pix a um pedido
   só marca o pedido como pago e põe o lançamento do banco em 🏢 AM Assinaturas (se ele ainda não tinha "Para quem").
   ========================================================= */

export var CH = "cinema:dados";
var ID = /^[a-z0-9]{1,40}$/, DIA = /^\d{4}-\d{2}-\d{2}$/;

function txt(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 80); }
function num(v) { var n = Number(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; }
function int(v, min, max) { var n = Math.floor(Number(v) || 0); return Math.max(min, Math.min(max, n)); }
function id(v) { v = String(v || ""); return ID.test(v) ? v : ""; }
function dia(v) { v = String(v || ""); return DIA.test(v) ? v : ""; }
export function novoIdC(p) { return (p || "c") + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

export function vazio() { return { preco: 0, tam: 16, saldoIni: 0, pessoas: [], pedidos: [], pacotes: [], ign: [] }; }

export function limpar(d) {
    d = d && typeof d === "object" ? d : {};
    var r = { preco: num(d.preco), tam: int(d.tam || 16, 1, 100), saldoIni: Math.round((Number(d.saldoIni) || 0) * 100) / 100 };
    var vistos = {};
    r.pessoas = (Array.isArray(d.pessoas) ? d.pessoas : []).map(function (p) {
        p = p || {}; return { id: id(p.id), nome: txt(p.nome, 60), tel: String(p.tel || "").replace(/\D/g, "").slice(0, 15) };
    }).filter(function (p) { if (!p.id || !p.nome || vistos[p.id]) return false; vistos[p.id] = 1; return true; }).slice(0, 500);
    var pacIds = {};
    r.pacotes = (Array.isArray(d.pacotes) ? d.pacotes : []).map(function (k) {
        k = k || {};
        var o = { id: id(k.id), nome: txt(k.nome, 40), dia: dia(k.dia), q: int(k.q, 1, 100), v: num(k.v), obs: txt(k.obs, 200) };
        o.ings = (Array.isArray(k.ings) ? k.ings : []).map(function (i) {
            i = i || {}; var x = { id: id(i.id), pes: id(i.pes), usado: dia(i.usado) };
            var pd = id(i.ped); if (pd) x.ped = pd;
            return x;
        }).filter(function (i) { return i.id; }).slice(0, 100);
        if (k.fim) o.fim = dia(k.fim);
        return o;
    }).filter(function (k) { if (!k.id || pacIds[k.id]) return false; pacIds[k.id] = 1; return true; }).slice(-300);
    r.pedidos = (Array.isArray(d.pedidos) ? d.pedidos : []).map(function (p) {
        p = p || {};
        var o = { id: id(p.id), pes: id(p.pes), q: int(p.q, 1, 50), v: num(p.v), dia: dia(p.dia), pago: dia(p.pago) };
        var b = txt(p.bco, 40); if (b && p.pago) o.bco = b;
        if (p.empAntes != null && o.bco) o.empAntes = txt(p.empAntes, 40);
        var pc = id(p.pac); if (pc && pacIds[pc]) o.pac = pc;
        return o;
    }).filter(function (p) { return p.id && p.pes; }).slice(-2000);
    r.ign = (Array.isArray(d.ign) ? d.ign : []).map(function (x) { return txt(x, 40); }).filter(Boolean).slice(-500);
    if (d.bkCaixa) r.bkCaixa = Number(d.bkCaixa) || 1;
    return r;
}

export async function lerCinema(env) {
    var t = await env.DADOS.get(CH), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    return d ? limpar(d) : vazio();
}
export async function gravarCinema(env, d, rev) {
    var antes = await env.DADOS.get(CH);
    if (antes) await env.DADOS.put(CH + ":antes", antes);
    await env.DADOS.put(CH, JSON.stringify(limpar(d)));
    await env.DADOS.put("cinema:rev", String(rev));
}

/* ---------- 💵 Pix que chegaram do banco e podem ser do cinema ---------- */
function chave(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim(); }
var LIXO = /^(de|da|do|dos|das|e|pix|transferencia|recebida|recebido|ted|doc)$/;
function pals(t) { return chave(t).split(" ").filter(function (p) { return p.length > 1 && !LIXO.test(p); }); }
/* A pessoa do grupo que mais parece com quem mandou o Pix: o primeiro nome igual e mais um nome igual (ou nome de uma palavra só) */
export function acharPessoa(pessoas, texto) {
    var tp = pals(texto); if (!tp.length) return null;
    var melhor = null, pts = 0;
    pessoas.forEach(function (p) {
        var pp = pals(p.nome); if (!pp.length || tp.indexOf(pp[0]) < 0) return;
        var n = pp.filter(function (x) { return tp.indexOf(x) >= 0; }).length;
        var ok = pp.length === 1 || n >= 2;
        if (ok && n > pts) { melhor = p; pts = n; }
    });
    return melhor;
}
/* Entradas do banco dos últimos 90 dias, ainda não ligadas a um pedido e não marcadas "não é do cinema" */
export function pixDoBanco(cx, cin, hoje) {
    var usados = {}; cin.pedidos.forEach(function (p) { if (p.bco) usados[p.bco] = 1; });
    var ign = {}; cin.ign.forEach(function (x) { ign[x] = 1; });
    var de = new Date(Date.parse(hoje + "T12:00:00Z") - 90 * 864e5).toISOString().slice(0, 10);
    return (cx.lanc || []).filter(function (l) {
        return /^banco:/.test(l.origem || "") && l.tipo !== "saida" && l.pago !== false && !l.junto && (l.dia || "") >= de && (l.v || 0) > 0 && (l.v || 0) <= 2000 && !usados[l.id] && !ign[l.id];
    }).map(function (l) {
        var p = acharPessoa(cin.pessoas, (l.cli || "") + " " + (l.desc || ""));
        return { id: l.id, dia: l.dia, v: l.v, quem: txt(l.cli || l.desc, 60), desc: txt(l.desc, 80), conta: l.conta || "", pes: p ? p.id : "" };
    }).sort(function (a, b) { return (b.pes ? 1 : 0) - (a.pes ? 1 : 0) || (b.dia || "").localeCompare(a.dia || ""); }).slice(0, 150);
}

/* ---------- 🐷 Quanto tem no cofrinho "Cinema" (Financeiro): saldo inicial + transferências + lançamentos nele ---------- */
export function saldoCofre(cfg, cx) {
    var c = (cfg.contas || []).filter(function (k) { return k.cofre && (chave(k.nome) === "cinema" || chave(k.palavras) === "cinema"); })[0];
    if (!c) return null;
    var s = c.saldoIni || 0, ini = c.dataIni || "";
    (cfg.transf || []).forEach(function (t) {
        if (ini && t.dia < ini) return;
        if (t.para === c.id) s += t.v || 0;
        if (t.de === c.id) s -= t.v || 0;
    });
    (cx.lanc || []).forEach(function (l) {
        if (l.conta !== c.id || l.pago === false || l.junto || (ini && (l.dia || "") < ini)) return;
        s += l.tipo === "saida" ? -(l.v || 0) : (l.v || 0);
    });
    return { id: c.id, nome: c.nome, saldo: Math.round(s * 100) / 100 };
}
