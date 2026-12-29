/* =========================================================
   🔐 Ponte NFS-e (Farley, 29/dez/2026: "deixa preparado").
   Roda na VPS (não no Cloudflare). Só ela tem o certificado digital A1 da empresa: o site chama esta ponte
   com um token, e a ponte fala com o Sistema Nacional NFS-e usando o certificado (conexão mTLS).
     GET  /saude                  ok + se o certificado abriu (sem mostrar nada dele)
     GET  /dfe?nsu=N              distribuição de documentos do ADN a partir do NSU N (as notas que a empresa emitiu)
     POST /emitir { amb, cnpj, mun, serie, nDPS, dCompet, toma:{nome,doc,email}, cod, desc, v }
                                  monta a DPS, assina com o A1 e envia ao SEFIN Nacional; devolve a resposta do governo
   Configuração só por variáveis de ambiente (arquivo .env fora do GitHub ou no serviço do systemd):
     PONTE_TOKEN   token comprido que o site manda (o mesmo de NFSE_PONTE_TOKEN no Cloudflare)
     PFX_PATH      caminho do arquivo .pfx do certificado A1 (ex.: /root/certificado/a1.pfx, permissão 600)
     PFX_SENHA     senha do .pfx
     PORT          porta local (padrão 8787; o Caddy publica em https)
     ADN_URL, ADN_URL_TESTE, SEFIN_URL, SEFIN_URL_TESTE   (padrões abaixo; conferir no Swagger oficial antes de ligar)
     ASSINATURA    "sha1" (padrão) ou "sha256"
   Nada aqui foi testado contra o governo ainda: o 1º passo, com o certificado em mãos, é testar no ambiente de testes
   (produção restrita) com  npm run teste  e uma emissão com o ambiente "🧪 Testes" na página /nota/.
   ========================================================= */
"use strict";
const http = require("http"), https = require("https"), fs = require("fs"), zlib = require("zlib"), crypto = require("crypto");

/* .env simples (CHAVE=valor), se existir ao lado */
try { fs.readFileSync(__dirname + "/.env", "utf8").split("\n").forEach(function (l) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }); } catch (e) {}

const E = process.env;
const URLS = {
    adn: { producao: E.ADN_URL || "https://adn.nfse.gov.br/contribuintes", restrita: E.ADN_URL_TESTE || "https://adn.producaorestrita.nfse.gov.br/contribuintes" },
    sefin: { producao: E.SEFIN_URL || "https://sefin.nfse.gov.br/SefinNacional", restrita: E.SEFIN_URL_TESTE || "https://sefin.producaorestrita.nfse.gov.br/SefinNacional" }
};
const NS = "http://www.sped.fazenda.gov.br/nfse";

/* ---------- certificado A1 (.pfx) ---------- */
let CERT = null;
function abrirCertificado() {
    if (CERT) return CERT;
    if (!E.PFX_PATH || !fs.existsSync(E.PFX_PATH)) throw new Error("Certificado não encontrado (PFX_PATH).");
    const forge = require("node-forge"), pfx = fs.readFileSync(E.PFX_PATH);
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), E.PFX_SENHA || "");
    const chave = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0]
        || (p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])[0];
    const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
    if (!chave || !certs.length) throw new Error("O .pfx não tem a chave ou o certificado.");
    const certPem = forge.pki.certificateToPem(certs[0].cert);
    CERT = { pfx: pfx, chavePem: forge.pki.privateKeyToPem(chave.key), certPem: certPem, vence: certs[0].cert.validity.notAfter };
    return CERT;
}
function agente() { const c = abrirCertificado(); return new https.Agent({ pfx: c.pfx, passphrase: E.PFX_SENHA || "", keepAlive: true }); }

function pedir(url, metodo, corpo) {
    return new Promise(function (ok, falha) {
        const u = new URL(url), dados = corpo ? Buffer.from(JSON.stringify(corpo)) : null;
        const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: metodo, agent: agente(), timeout: 60000,
            headers: Object.assign({ "Accept": "application/json" }, dados ? { "Content-Type": "application/json", "Content-Length": dados.length } : {}) }, function (res) {
            const partes = []; res.on("data", function (p) { partes.push(p); });
            res.on("end", function () { const t = Buffer.concat(partes).toString("utf8"); let j; try { j = JSON.parse(t); } catch (e) { j = { texto: t.slice(0, 2000) }; } j.httpStatus = res.statusCode; ok(j); });
        });
        req.on("timeout", function () { req.destroy(new Error("O governo demorou demais.")); });
        req.on("error", falha);
        if (dados) req.write(dados);
        req.end();
    });
}

/* ---------- DPS (Declaração de Prestação de Serviço) ---------- */
function x(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function so(s, n) { return String(s || "").replace(/\D/g, "").slice(0, n); }
function agoraBR() { const d = new Date(Date.now() - 3 * 3600000 - 60000); return d.toISOString().slice(0, 19) + "-03:00"; }
function montarDPS(p) {
    const amb = p.amb === "producao" ? "1" : "2", cnpj = so(p.cnpj, 14), mun = so(p.mun, 7), serie = so(p.serie, 5) || "900", n = String(+p.nDPS || 1);
    const doc = so(p.toma && p.toma.doc, 14);
    if (cnpj.length !== 14 || mun.length !== 7 || !(+p.v > 0) || so(p.cod, 6).length !== 6 || !p.desc || (doc.length !== 11 && doc.length !== 14)) throw new Error("Dados da nota incompletos.");
    const id = "DPS" + mun + "2" + cnpj.padStart(14, "0") + serie.padStart(5, "0") + n.padStart(15, "0");
    const toma = "<toma>" + (doc.length === 14 ? "<CNPJ>" + doc + "</CNPJ>" : "<CPF>" + doc + "</CPF>") + "<xNome>" + x(String(p.toma.nome || "").slice(0, 150)) + "</xNome>" +
        (p.toma.email ? "<email>" + x(String(p.toma.email).slice(0, 80)) + "</email>" : "") + "</toma>";
    return '<DPS xmlns="' + NS + '" versao="1.00"><infDPS Id="' + id + '">' +
        "<tpAmb>" + amb + "</tpAmb><dhEmi>" + agoraBR() + "</dhEmi><verAplic>AzulMarinho-1.0</verAplic><serie>" + serie + "</serie><nDPS>" + n + "</nDPS>" +
        "<dCompet>" + x(p.dCompet) + "</dCompet><tpEmit>1</tpEmit><cLocEmi>" + mun + "</cLocEmi>" +
        "<prest><CNPJ>" + cnpj + "</CNPJ><regTrib><opSimpNac>2</opSimpNac><regEspTrib>0</regEspTrib></regTrib></prest>" + toma +
        "<serv><locPrest><cLocPrestacao>" + mun + "</cLocPrestacao></locPrest><cServ><cTribNac>" + so(p.cod, 6) + "</cTribNac><xDescServ>" + x(String(p.desc).slice(0, 2000)) + "</xDescServ></cServ></serv>" +
        "<valores><vServPrest><vServ>" + (+p.v).toFixed(2) + "</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun>" +
        "<totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores></infDPS></DPS>";
}
function assinar(xml) {
    const { SignedXml } = require("xml-crypto"), c = abrirCertificado(), s256 = E.ASSINATURA === "sha256";
    const sig = new SignedXml({ privateKey: c.chavePem, publicCert: c.certPem,
        signatureAlgorithm: s256 ? "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256" : "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
        canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315" });
    sig.addReference({ xpath: "//*[local-name(.)='infDPS']", digestAlgorithm: s256 ? "http://www.w3.org/2001/04/xmlenc#sha256" : "http://www.w3.org/2000/09/xmldsig#sha1",
        transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"] });
    sig.computeSignature(xml, { location: { reference: "//*[local-name(.)='infDPS']", action: "after" } });
    return sig.getSignedXml();
}

/* ---------- servidor ---------- */
function responder(res, st, j) { res.writeHead(st, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(j)); }
function tokenOk(req) {
    const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""), a = Buffer.from(t), b = Buffer.from(String(E.PONTE_TOKEN || ""));
    return b.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
function lerCorpo(req) { return new Promise(function (ok) { const p = []; req.on("data", function (d) { p.push(d); if (p.length > 200) req.destroy(); }); req.on("end", function () { try { ok(JSON.parse(Buffer.concat(p).toString("utf8") || "{}")); } catch (e) { ok({}); } }); }); }

if (process.argv.indexOf("--teste-dps") >= 0) {
    /* npm run teste: monta e assina uma DPS de exemplo (não envia nada) */
    const xml = assinar(montarDPS({ amb: "restrita", cnpj: E.TESTE_CNPJ || "00000000000000", mun: E.TESTE_MUN || "0000000", serie: "900", nDPS: 1, dCompet: new Date().toISOString().slice(0, 10),
        toma: { nome: "Cliente Teste", doc: "00000000000" }, cod: "010701", desc: "Teste de assinatura", v: 1 }));
    console.log(xml); console.log("\nCertificado vence em:", abrirCertificado().vence.toISOString().slice(0, 10));
    process.exit(0);
}

http.createServer(async function (req, res) {
    const u = new URL(req.url, "http://ponte");
    try {
        if (u.pathname === "/saude") { let cert = false, vence = ""; try { const c = abrirCertificado(); cert = true; vence = c.vence.toISOString().slice(0, 10); } catch (e) {} return responder(res, 200, { ok: true, certificado: cert, vence: vence }); }
        if (!tokenOk(req)) return responder(res, 401, { erro: "Token errado." });
        if (req.method === "GET" && u.pathname === "/dfe") {
            const nsu = Math.max(0, parseInt(u.searchParams.get("nsu") || "0", 10) || 0), amb = u.searchParams.get("amb") === "restrita" ? "restrita" : "producao";
            const r = await pedir(URLS.adn[amb] + "/DFe/" + nsu, "GET");
            return responder(res, r.httpStatus >= 500 ? 502 : 200, r);
        }
        if (req.method === "POST" && u.pathname === "/emitir") {
            const p = await lerCorpo(req), amb = p.amb === "producao" ? "producao" : "restrita";
            const xml = assinar(montarDPS(p)), gz = zlib.gzipSync(Buffer.from('<?xml version="1.0" encoding="UTF-8"?>' + xml, "utf8")).toString("base64");
            const r = await pedir(URLS.sefin[amb] + "/nfse", "POST", { dpsXmlGZipB64: gz });
            if (r.httpStatus >= 400 && !r.erro) r.erro = (r.erros && r.erros.map ? r.erros.map(function (e) { return (e.Codigo || e.codigo || "") + " " + (e.Descricao || e.descricao || ""); }).join("; ") : "") || ("O governo respondeu " + r.httpStatus);
            return responder(res, 200, r);
        }
        responder(res, 404, { erro: "Caminho desconhecido." });
    } catch (e) { responder(res, 500, { erro: String(e && e.message || e).slice(0, 300) }); }
}).listen(+E.PORT || 8787, "127.0.0.1", function () { console.log("Ponte NFS-e ouvindo em 127.0.0.1:" + (+E.PORT || 8787)); });
