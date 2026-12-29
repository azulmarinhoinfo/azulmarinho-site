/* =========================================================
   🧾 Notas fiscais (Farley, 29/dez/2026): "meu site fica com registro de todas as notas, até para na hora que eu for fazer
   a declaração do MEI, ele me ajudar nisso... tanto nota de serviços como de peças".
   KV "fin:notas":
     notas:  [ { id, tipo: "servico"|"produto", num, serie, chave (44 ou 50 números, vazio se lançada à mão), dia (competência,
                 AAAA-MM-DD), emi (data de emissão), v (valor da nota), toma: { nome, doc }, desc, emit (CNPJ de quem emitiu),
                 origem: "xml"|"mao"|"adn"|"site", xml (true = o XML está guardado no R2 FOTOS em notas/<id>.xml),
                 canc (true = cancelada, não soma), rasc (id do rascunho que virou esta nota), em } ]
     rasc:   [ rascunhos do 🧾 Preparar nota: { id, dia, toma: { nome, doc, email, tel, end }, texto (o que ele escreveu),
                 desc (descrição formal), cod (código de tributação nacional), v, st: "rascunho"|"emitida", nota (id da nota), em } ]
     cfg:    { cnpj (o CNPJ da empresa, preenchido pela 1ª nota importada), empresas (ids do 💰 Financeiro cujas entradas contam
                 para a comparação "sem nota"), limite (teto do MEI no ano, padrão 81000), codigos: [ { c: "010701", n } ],
                 emissao: { mun (código IBGE de 7 números), amb: "restrita"|"producao", nDPS (último número usado), serie } }
     adn:    { nsu (último NSU lido da API do ADN), ultima, erro }   (busca automática: só com o certificado A1, pela ponte)
   O certificado A1 e a senha NUNCA ficam aqui nem no GitHub: ficam na ponte (VPS, pasta ponte-nfse/) e o site só guarda
   o endereço e o token da ponte nos segredos do Cloudflare (NFSE_PONTE_URL, NFSE_PONTE_TOKEN).
   ========================================================= */

export var CH_NOTAS = "fin:notas";
export var LIMITE_MEI = 81000;   // teto do MEI em vigor (gov.br/memp, conferido em 29/dez/2026; PLP 186/2026 de R$ 110 mil não aprovado)
export var EMISSOR_SERVICO = "https://www.nfse.gov.br/EmissorNacional";

/* Códigos de tributação nacional sugeridos (itens da LC 116/2003). Ele confere no emissor na 1ª vez e pode mudar. */
export var CODIGOS_PADRAO = [
    { c: "010701", n: "Suporte técnico em informática (instalação, configuração e manutenção de programas)" },
    { c: "140101", n: "Conserto, manutenção e limpeza de máquinas, aparelhos e equipamentos" },
    { c: "140601", n: "Instalação e montagem de aparelhos, máquinas e equipamentos" }
];

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
export function r2(n) { return Math.round((+n || 0) * 100) / 100; }
export function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
export function texto(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, max); }
export function soNum(v, max) { return String(v == null ? "" : v).replace(/\D/g, "").slice(0, max || 20); }
export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
export function valorBR(v) {
    if (typeof v === "number") return r2(v);
    var s = String(v == null ? "" : v).replace(/[^\d,.-]/g, "");
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    var n = Number(s); return isFinite(n) && n > 0 ? r2(n) : 0;
}

export function cfgPadrao() { return { cnpj: "", empresas: ["informatica", "volt", "vigia", "sports"], limite: LIMITE_MEI, codigos: CODIGOS_PADRAO.slice(), emissao: { mun: "", amb: "restrita", nDPS: 0, serie: "900" } }; }
export async function lerNotas(env) {
    var d = null; try { d = JSON.parse((await env.DADOS.get(CH_NOTAS)) || "null"); } catch (e) {}
    if (!d || typeof d !== "object") d = {};
    if (!Array.isArray(d.notas)) d.notas = [];
    if (!Array.isArray(d.rasc)) d.rasc = [];
    var p = cfgPadrao();
    d.cfg = Object.assign(p, d.cfg || {});
    d.cfg.emissao = Object.assign(p.emissao, (d.cfg && d.cfg.emissao) || {});
    if (!Array.isArray(d.cfg.codigos) || !d.cfg.codigos.length) d.cfg.codigos = CODIGOS_PADRAO.slice();
    if (!d.adn || typeof d.adn !== "object") d.adn = { nsu: 0 };
    return d;
}
export async function gravarNotas(env, d) { await env.DADOS.put(CH_NOTAS, JSON.stringify(d)); }

/* ---------- Ler o XML (sem DOM: o Worker não tem DOMParser) ---------- */
function des(s) { return String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, "&").trim(); }
/* conteúdo do 1º <nome>…</nome> (com ou sem prefixo de namespace) */
export function bloco(xml, nome) {
    var re = new RegExp("<(?:[A-Za-z0-9_]+:)?" + nome + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_]+:)?" + nome + ">");
    var m = re.exec(xml || ""); return m ? m[1] : "";
}
export function tag(xml, nome) { var b = bloco(xml, nome); return b && b.indexOf("<") < 0 ? des(b) : (b ? des(b.replace(/<[^>]+>/g, " ")) : ""); }
function atrib(xml, nome, at) {
    var re = new RegExp("<(?:[A-Za-z0-9_]+:)?" + nome + "\\s[^>]*\\b" + at + "=\"([^\"]*)\""); var m = re.exec(xml || ""); return m ? m[1] : "";
}
function diaDe(s) { s = String(s || ""); return DIA_OK.test(s.slice(0, 10)) ? s.slice(0, 10) : ""; }
function docDe(b) { return soNum(tag(b, "CNPJ") || tag(b, "CPF") || tag(b, "NIF"), 14); }

/* Uma nota (ou um evento de cancelamento) a partir do XML. Devolve { nota } ou { canc: chave } ou { erro } */
export function lerXml(xml) {
    xml = String(xml || "").replace(/^\uFEFF/, "");
    if (!/</.test(xml)) return { erro: "não é um arquivo XML" };
    /* ❌ eventos de cancelamento */
    if (/<(?:\w+:)?(e101101|e105102)[\s>]/.test(xml)) { var ch = soNum(tag(xml, "chNFSe"), 50); return ch ? { canc: ch, tipo: "servico" } : { erro: "evento sem a chave da nota" }; }
    if (/<(?:\w+:)?tpEvento>\s*110111\s*</.test(xml)) { var chn = soNum(tag(xml, "chNFe"), 44); return chn ? { canc: chn, tipo: "produto" } : { erro: "evento sem a chave da nota" }; }
    /* 🛠️ NFS-e do padrão nacional */
    var inf = bloco(xml, "infNFSe");
    if (inf) {
        var chave = soNum(atrib(xml, "infNFSe", "Id"), 50), dps = bloco(inf, "infDPS") || inf, toma = bloco(dps, "toma"), emit = bloco(inf, "emit"), serv = bloco(dps, "serv");
        var v = valorBR(tag(bloco(dps, "vServPrest"), "vServ") || tag(dps, "vServ")) || valorBR(tag(bloco(inf, "valores"), "vLiq"));
        return { nota: { tipo: "servico", num: soNum(tag(inf, "nNFSe"), 15), serie: soNum(tag(dps, "serie"), 5), chave: chave,
            dia: diaDe(tag(dps, "dCompet")) || diaDe(tag(dps, "dhEmi")) || diaDe(tag(inf, "dhProc")), emi: diaDe(tag(dps, "dhEmi")) || diaDe(tag(inf, "dhProc")),
            v: v, toma: { nome: linha(tag(toma, "xNome"), 100), doc: docDe(toma) }, desc: linha(tag(serv, "xDescServ"), 300),
            emit: docDe(emit) || docDe(bloco(dps, "prest")), cod: soNum(tag(serv, "cTribNac"), 6) } };
    }
    /* 📦 NF-e (modelo 55, inclui a NFA-e de Minas) ou NFC-e (65) */
    var infe = bloco(xml, "infNFe");
    if (infe) {
        var ide = bloco(infe, "ide"), dest = bloco(infe, "dest"), prods = [], re = /<(?:\w+:)?xProd>([\s\S]*?)<\/(?:\w+:)?xProd>/g, m;
        while ((m = re.exec(infe)) && prods.length < 5) prods.push(des(m[1]));
        var chv = soNum(atrib(xml, "infNFe", "Id"), 44) || soNum(tag(xml, "chNFe"), 44);
        return { nota: { tipo: "produto", num: soNum(tag(ide, "nNF"), 15), serie: soNum(tag(ide, "serie"), 5), chave: chv,
            dia: diaDe(tag(ide, "dhEmi")) || diaDe(tag(ide, "dEmi")), emi: diaDe(tag(ide, "dhEmi")) || diaDe(tag(ide, "dEmi")),
            v: valorBR(tag(bloco(infe, "ICMSTot"), "vNF")), toma: { nome: linha(tag(dest, "xNome"), 100), doc: docDe(dest) },
            desc: linha(prods.join("; "), 300), emit: docDe(bloco(infe, "emit")), mod: soNum(tag(ide, "mod"), 2) } };
    }
    return { erro: "não reconheci como NFS-e nem NF-e" };
}

/* Põe a nota na lista (sem repetir pela chave). Devolve "nova", "igual" ou um texto de erro. */
export function juntarNota(d, n, origem) {
    if (!n.v || !n.dia) return "sem valor ou sem data";
    if (d.cfg.cnpj && n.emit && n.emit !== d.cfg.cnpj) return "foi emitida por outro CNPJ (não é uma nota sua)";
    if (!d.cfg.cnpj && n.emit && n.emit.length === 14) d.cfg.cnpj = n.emit;
    var ja = n.chave ? d.notas.filter(function (x) { return x.chave === n.chave; })[0] : null;
    if (ja) { if (!ja.xml && n.xml) ja.xml = true; return "igual"; }
    var o = { id: n.chave || novoId(), tipo: n.tipo === "produto" ? "produto" : "servico", num: n.num || "", serie: n.serie || "", chave: n.chave || "",
        dia: n.dia, emi: n.emi || n.dia, v: r2(n.v), toma: { nome: linha(n.toma && n.toma.nome, 100), doc: soNum(n.toma && n.toma.doc, 14) },
        desc: linha(n.desc, 300), emit: n.emit || "", cod: n.cod || "", origem: origem || "xml", xml: !!n.xml, canc: !!n.canc, em: Date.now() };
    d.notas.push(o);
    ligarRascunho(d, o);
    return "nova";
}

/* 🔗 a nota que chegou é o rascunho preparado? mesmo valor e mesmo documento do tomador (ou mesmo nome), até 40 dias de diferença */
function semAc(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
function dias(a, b) { return Math.abs((Date.parse(a) - Date.parse(b)) / 864e5); }
export function ligarRascunho(d, n) {
    if (n.rasc || n.tipo !== "servico") return;
    var r = d.rasc.filter(function (x) {
        if (x.st === "emitida" || Math.abs(r2(x.v) - n.v) > 0.009) return false;
        var mesmoDoc = x.toma && x.toma.doc && n.toma.doc && soNum(x.toma.doc) === n.toma.doc, mesmoNome = x.toma && x.toma.nome && semAc(x.toma.nome) === semAc(n.toma.nome);
        return (mesmoDoc || mesmoNome) && (!x.dia || dias(x.dia, n.dia) <= 40);
    })[0];
    if (r) { r.st = "emitida"; r.nota = n.id; n.rasc = r.id; }
}

/* ---------- 📊 Por ano (declaração do MEI) ---------- */
export function porAno(d, ano) {
    var meses = [], tot = { servico: 0, produto: 0, qtd: 0, canc: 0 };
    for (var i = 0; i < 12; i++) meses.push({ mes: ano + "-" + String(i + 1).padStart(2, "0"), servico: 0, produto: 0 });
    d.notas.forEach(function (n) {
        if (!n.dia || n.dia.slice(0, 4) !== ano) return;
        if (n.canc) { tot.canc++; return; }
        var m = meses[+n.dia.slice(5, 7) - 1]; m[n.tipo] = r2(m[n.tipo] + n.v); tot[n.tipo] = r2(tot[n.tipo] + n.v); tot.qtd++;
    });
    tot.total = r2(tot.servico + tot.produto);
    return { ano: ano, meses: meses, tot: tot };
}
export function anos(d) {
    var a = {}; a[hojeBR().slice(0, 4)] = 1;
    d.notas.forEach(function (n) { if (n.dia) a[n.dia.slice(0, 4)] = 1; });
    return Object.keys(a).sort().reverse();
}

/* ---------- ✍️ Lançar à mão ---------- */
export function notaManual(x) {
    var n = { tipo: x.tipo === "produto" ? "produto" : "servico", num: soNum(x.num, 15), serie: soNum(x.serie, 5), chave: soNum(x.chave, 50),
        dia: DIA_OK.test(x.dia || "") ? x.dia : "", v: valorBR(x.v), toma: { nome: linha(x.toma && x.toma.nome, 100), doc: soNum(x.toma && x.toma.doc, 14) }, desc: linha(x.desc, 300) };
    if (n.chave && n.chave.length !== 44 && n.chave.length !== 50) n.chave = "";
    n.emi = n.dia; return n;
}

/* ---------- 🧾 Preparar nota (rascunho) ---------- */
export function limparRasc(x, ant) {
    var t = x.toma || {};
    return { id: ant ? ant.id : novoId(), dia: DIA_OK.test(x.dia || "") ? x.dia : hojeBR(),
        toma: { nome: linha(t.nome, 100), doc: soNum(t.doc, 14), email: linha(t.email, 120).toLowerCase(), tel: soNum(t.tel, 15), end: linha(t.end, 200) },
        texto: texto(x.texto, 2000), desc: texto(x.desc, 2000), cod: soNum(x.cod, 6), v: valorBR(x.v),
        st: ant ? ant.st : "rascunho", nota: ant ? ant.nota : "", em: ant ? ant.em : Date.now() };
}

/* ✨ deixar a descrição com cara de nota fiscal: Gemini (a mesma chave da transcrição de áudios); sem chave, um ajuste simples */
var MODELO_TXT = "gemini-3.5-flash";
function arrumarSimples(t) {
    t = texto(t, 2000).replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1");
    if (!t) return "";
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (!/^(presta|servi)/i.test(semAc(t))) t = "Prestação de serviço: " + t.charAt(0).toLowerCase() + t.slice(1);
    return /[.!]$/.test(t) ? t : t + ".";
}
export async function formalizar(env, txt, codigos) {
    txt = texto(txt, 2000);
    if (!txt) return { erro: "Escreva o que você fez." };
    if (!env.GEMINI_API_KEY) return { desc: arrumarSimples(txt), simples: true };
    var lista = (codigos || []).map(function (c) { return c.c + " = " + c.n; }).join("\n");
    var pedido = "Você ajuda um microempreendedor (MEI) de informática, elétrica e câmeras a emitir NFS-e.\n" +
        "Reescreva o texto abaixo como DESCRIÇÃO DO SERVIÇO de uma nota fiscal: português formal, claro e objetivo, em terceira pessoa, " +
        "começando por \"Prestação de serviço de\" ou \"Serviço de\", uma ou duas frases, no máximo 400 caracteres. " +
        "NÃO invente nada que não esteja no texto (nem peças, nem marcas, nem quantidades). NÃO coloque valores, nomes de pessoas, telefones ou endereços. " +
        "Se o texto citar peças trocadas, mencione só como parte do serviço.\n" +
        "Depois escolha, da lista, o código de tributação que melhor serve (ou vazio se nenhum serve).\n" +
        "Responda só com JSON: {\"desc\": \"...\", \"cod\": \"000000\"}\n\nCódigos:\n" + lista + "\n\nTexto:\n" + txt;
    try {
        var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 25000);
        var r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + (env.GEMINI_MODEL || MODELO_TXT) + ":generateContent", {
            method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: pedido }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 4096, responseMimeType: "application/json" } })
        });
        clearTimeout(tm);
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok) return { desc: arrumarSimples(txt), simples: true, aviso: r.status === 429 ? "Cota grátis do Gemini cheia agora; fiz um ajuste simples." : "O Gemini não respondeu; fiz um ajuste simples." };
        var t = (((d.candidates || [])[0] || {}).content || {}).parts || [], s = t.map(function (p) { return p.text || ""; }).join("");
        var j = {}; try { j = JSON.parse(s.replace(/^```json|```$/g, "").trim()); } catch (e) { j = { desc: s }; }
        var desc = texto(j.desc, 2000).replace(/\s+/g, " ");
        var cod = soNum(j.cod, 6); if (!(codigos || []).some(function (c) { return c.c === cod; })) cod = "";
        return desc ? { desc: desc, cod: cod } : { desc: arrumarSimples(txt), simples: true };
    } catch (e) { return { desc: arrumarSimples(txt), simples: true, aviso: "O Gemini demorou; fiz um ajuste simples." }; }
}

/* ---------- 🔐 Certificado A1: busca automática (ADN) e emissão pelo site, pela ponte na VPS ---------- */
export function ponteLigada(env) { return !!(env.NFSE_PONTE_URL && env.NFSE_PONTE_TOKEN && /^https:\/\//.test(env.NFSE_PONTE_URL)); }
export async function chamarPonte(env, caminho, corpo) {
    var url = String(env.NFSE_PONTE_URL).replace(/\/+$/, "") + caminho;
    var r = await fetch(url, { method: corpo ? "POST" : "GET", headers: { "content-type": "application/json", "authorization": "Bearer " + env.NFSE_PONTE_TOKEN }, body: corpo ? JSON.stringify(corpo) : undefined });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok && !d.erro) d.erro = "A ponte respondeu " + r.status + ".";
    return d;
}
/* XML que vem em GZip + Base64 (ArquivoXml do ADN, nfseXmlGZipB64 da emissão) */
export async function abrirGzipB64(b64) {
    var bin = atob(String(b64 || "")), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (u[0] !== 0x1f || u[1] !== 0x8b) return new TextDecoder().decode(u);   // já veio sem compactar
    var s = new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(s).text();
}
