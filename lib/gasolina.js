/* =========================================================
   ⛽ PREÇO DA GASOLINA (Farley, 24/dez/2026: "buscar valores de gasolina... alterou, altera automaticamente
   a minha taxa de entrega").
   Fonte: Levantamento de Preços de Combustíveis da ANP (gov.br/anp), resumo semanal (domingo a sábado),
   planilha "resumo_semanal_lpc_<domingo>_<sábado>.xlsx" com os preços médios do Brasil, regiões, estados e municípios.
   Procura GASOLINA COMUM em IPATINGA (MG); se Ipatinga não estiver na semana, usa a média de MINAS GERAIS.
   O .xlsx é um zip: aqui ele é aberto à mão (DecompressionStream "deflate-raw", que o Cloudflare tem), sem biblioteca.
   Guarda em pedidos:config.gas = { v, local, semana, fonte, em }.
   Sozinho toda semana (Farley, 24/dez/2026: "pode fazer"): o _middleware confere no máximo 1 vez por hora, em
   qualquer acesso ao site (páginas, robô do WhatsApp, n8n), se já devia existir uma semana mais nova que a guardada;
   se sim, busca (no máximo 1 tentativa a cada 12 h). As taxas não fixas são contas feitas na hora com esse preço.
   ========================================================= */

import { ler, gravar, CH_PCFG } from "./pedidos.js";

var BASE = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/arquivos-lpc/";

function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim(); }
function dia(d) { return d.toISOString().slice(0, 10); }

/* Semanas (domingo a sábado) já encerradas, da mais nova para a mais velha */
export function semanas(n, agora) {
    var hoje = new Date((agora || Date.now()) - 3 * 3600000), d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
    d.setUTCDate(d.getUTCDate() - d.getUTCDay() - 7);   // domingo da semana passada
    var l = [];
    for (var i = 0; i < n; i++) { var ini = new Date(d), fim = new Date(d); fim.setUTCDate(fim.getUTCDate() + 6); l.push([dia(ini), dia(fim)]); d.setUTCDate(d.getUTCDate() - 7); }
    return l;
}
export function urlSemana(s) { return BASE + s[0].slice(0, 4) + "/resumo_semanal_lpc_" + s[0] + "_" + s[1] + ".xlsx"; }

/* ---------- zip ---------- */
async function inflar(bytes) {
    var ds = new DecompressionStream("deflate-raw");
    var r = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await r.arrayBuffer());
}
export async function abrirZip(buf) {
    var b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), arquivos = {};
    var fim = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new Error("não é um zip");
    var n = dv.getUint16(fim + 10, true), p = dv.getUint32(fim + 16, true);
    for (var k = 0; k < n; k++) {
        if (dv.getUint32(p, true) !== 0x02014b50) break;
        var met = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true), ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), loc = dv.getUint32(p + 42, true);
        var nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + ln));
        arquivos[nome] = { met: met, tam: tam, loc: loc };
        p += 46 + ln + le + lc;
    }
    return {
        nomes: Object.keys(arquivos),
        texto: async function (nome) {
            var a = arquivos[nome]; if (!a) return null;
            var ln2 = dv.getUint16(a.loc + 26, true), le2 = dv.getUint16(a.loc + 28, true), ini = a.loc + 30 + ln2 + le2;
            var dados = b.subarray(ini, ini + a.tam);
            var out = a.met === 8 ? await inflar(dados) : dados;
            return new TextDecoder().decode(out);
        }
    };
}

/* ---------- xlsx (só o necessário: textos compartilhados, nomes das planilhas e células) ---------- */
function desescapar(s) { return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, c) { return String.fromCharCode(+c); }).replace(/&amp;/g, "&"); }
function textosCompartilhados(xml) {
    var l = [], re = /<si>([\s\S]*?)<\/si>/g, m;
    while ((m = re.exec(xml || ""))) { var t = "", r2 = /<t[^>]*>([\s\S]*?)<\/t>/g, x; while ((x = r2.exec(m[1]))) t += x[1]; l.push(desescapar(t)); }
    return l;
}
function colNum(ref) { var c = ref.replace(/\d+/g, ""), n = 0; for (var i = 0; i < c.length; i++) n = n * 26 + (c.charCodeAt(i) - 64); return n - 1; }
function linhas(xml, ss) {
    var out = [], re = /<row[^>]*>([\s\S]*?)<\/row>/g, m;
    while ((m = re.exec(xml))) {
        var cel = [], rc = /<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c;
        while ((c = rc.exec(m[1]))) {
            var at = c[1], corpo = c[2] || "", ref = (/r="([A-Z]+\d+)"/.exec(at) || [])[1], t = (/t="(\w+)"/.exec(at) || [])[1];
            var v = (/<v>([\s\S]*?)<\/v>/.exec(corpo) || [])[1], val;
            if (t === "s") val = ss[+v]; else if (t === "inlineStr") val = desescapar(((/<t[^>]*>([\s\S]*?)<\/t>/.exec(corpo) || [])[1]) || ""); else if (t === "str") val = v != null ? desescapar(v) : ""; else val = v != null ? +v : "";
            if (ref) cel[colNum(ref)] = val; else cel.push(val);
        }
        out.push(cel);
    }
    return out;
}
export async function lerPlanilhas(buf) {
    var z = await abrirZip(buf), ss = textosCompartilhados(await z.texto("xl/sharedStrings.xml"));
    var wb = (await z.texto("xl/workbook.xml")) || "", rels = (await z.texto("xl/_rels/workbook.xml.rels")) || "", folhas = [];
    var rs = {}, rr = /<Relationship\b([^>]*)>/g, m;
    function attr(t, n) { var x = new RegExp("\\b" + n + '="([^"]*)"').exec(t); return x ? x[1] : ""; }
    while ((m = rr.exec(rels))) rs[attr(m[1], "Id")] = attr(m[1], "Target").replace(/^\/?xl\//, "").replace(/^\//, "");
    var rf = /<sheet\b([^>]*)\/?>/g;
    while ((m = rf.exec(wb))) { var nm = attr(m[1], "name"), id = attr(m[1], "r:id"); if (nm && rs[id]) folhas.push({ nome: desescapar(nm), arq: "xl/" + rs[id] }); }
    if (!folhas.length) z.nomes.filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).forEach(function (n) { folhas.push({ nome: n, arq: n }); });
    var res = [];
    for (var i = 0; i < folhas.length; i++) { var x = await z.texto(folhas[i].arq); if (x) res.push({ nome: folhas[i].nome, linhas: linhas(x, ss) }); }
    return res;
}

/* Acha o preço médio de revenda da GASOLINA COMUM no município (ou, sem ele, no estado) */
export function acharPreco(folhas, municipio, estado) {
    var mun = norm(municipio), est = norm(estado), achouEst = null;
    for (var f = 0; f < folhas.length; f++) {
        var L = folhas[f].linhas, cab = -1, col = {};
        for (var i = 0; i < Math.min(L.length, 40); i++) {
            var r = (L[i] || []).map(norm);
            var ip = r.findIndex(function (x) { return /PRECO MEDIO REVENDA/.test(x); }), iprod = r.findIndex(function (x) { return x === "PRODUTO"; });
            if (ip >= 0 && iprod >= 0) { cab = i; col = { preco: ip, prod: iprod, mun: r.findIndex(function (x) { return /^MUNICIPIO/.test(x); }), est: r.findIndex(function (x) { return /^ESTADO/.test(x); }) }; break; }
        }
        if (cab < 0) continue;
        for (var j = cab + 1; j < L.length; j++) {
            var l = L[j] || [];
            if (!/^GASOLINA COMUM/.test(norm(l[col.prod]))) continue;
            var v = typeof l[col.preco] === "number" ? l[col.preco] : parseFloat(String(l[col.preco] || "").replace(",", "."));
            if (!(v > 1 && v < 20)) continue;
            if (col.mun >= 0 && norm(l[col.mun]) === mun && (col.est < 0 || norm(l[col.est]) === est || norm(l[col.est]) === "MG")) return { v: Math.round(v * 1000) / 1000, local: municipio };
            if (col.mun < 0 && col.est >= 0 && (norm(l[col.est]) === est) && !achouEst) achouEst = { v: Math.round(v * 1000) / 1000, local: estado };
        }
    }
    return achouEst;
}

/* Busca na ANP (a semana mais nova que já saiu, até 4 semanas para trás) */
export async function buscarGasolina(opc) {
    opc = opc || {};
    var ss = semanas(4), ultimoErro = "";
    for (var i = 0; i < ss.length; i++) {
        try {
            var r = await fetch(urlSemana(ss[i]), { cf: { cacheTtl: 21600 } });
            if (!r.ok) { ultimoErro = "ANP " + r.status; continue; }
            var folhas = await lerPlanilhas(await r.arrayBuffer());
            var p = acharPreco(folhas, opc.municipio || "IPATINGA", opc.estado || "MINAS GERAIS");
            if (p) return { v: p.v, local: p.local, semana: ss[i][0] + "/" + ss[i][1], fonte: "ANP", em: Date.now() };
            ultimoErro = "gasolina não achada na planilha";
        } catch (e) { ultimoErro = String(e && e.message || e).slice(0, 80); }
    }
    return { erro: ultimoErro || "não consegui buscar" };
}

/* ⛽ Busca a gasolina na ANP e guarda (com histórico curto do que mudou) */
export async function atualizarGas(env) {
    var r = await buscarGasolina({ municipio: "IPATINGA", estado: "MINAS GERAIS" });
    var raw = await ler(env, CH_PCFG, {}) || {};
    raw.gasTentou = Date.now();
    if (r.v) {
        var antes = raw.gas && raw.gas.v;
        if (antes !== r.v) raw.hist = (raw.hist || []).concat([{ em: Date.now(), t: "⛽ Gasolina " + (antes ? "de R$ " + String(antes).replace(".", ",") + " " : "") + "para R$ " + String(r.v).replace(".", ",") + " (ANP, " + (r.local === "IPATINGA" ? "Ipatinga" : "média de MG") + ", semana de " + r.semana.slice(8, 10) + "/" + r.semana.slice(5, 7) + ")" }]).slice(-12);
        raw.gas = r; delete raw.gasErro;
    } else raw.gasErro = r.erro;
    await gravar(env, CH_PCFG, raw);
    return r;
}

/* Precisa buscar? Sem preço, ou a semana guardada não é a mais nova que já devia ter saído; 1 tentativa a cada 12 h */
export function precisaGas(raw, agora) {
    agora = agora || Date.now();
    if (agora - ((raw && raw.gasTentou) || 0) < 12 * 3600000) return false;
    var g = raw && raw.gas;
    return !g || !g.semana || g.semana !== semanas(1, agora)[0].join("/");
}
export async function talvezGas(env) {
    var raw = await ler(env, CH_PCFG, {}) || {};
    if (precisaGas(raw)) return atualizarGas(env);
    return null;
}
