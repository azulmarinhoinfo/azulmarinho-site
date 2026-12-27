/* =========================================================
   📎 MÍDIA DOS CLIENTES NA CENTRAL DO WHATSAPP (Farley, 26/dez/2026)
   "Cliente mandou áudio pelo WhatsApp. Eu não consigo ouvir. Se mandar vídeo também, alguma mídia, eu não consigo ver. Foto."

   Como funciona:
     1. /api/zap/entrada recebe a mensagem (corpo do Evolution, repassado pelo n8n). Se for foto, vídeo, áudio, documento
        ou figurinha, guarda na coluna "midia" da mensagem (D1 ZAPDB) só o necessário para baixar depois
        (id, mimetype, mediaKey, directPath/url — sem a miniatura).
     2. Logo depois de responder (waitUntil), o site pede o arquivo ao Evolution:
          POST <Evolution>/chat/getBase64FromMediaMessage/<instância>   { message:{key, message}, convertToMp4 }
        Áudio vem convertido para MP4 (AAC) quando o Evolution consegue, porque o iPhone não toca o .ogg do WhatsApp.
        Se o corpo do webhook já trouxer a mídia (message.base64, opção "Webhook Base64" do Evolution), usa direto.
     3. Guarda no R2 FOTOS em zap/<conversa>/<mensagem>. Trava do bucket inteiro: nunca passa de 9,5 GB (limite 10 GB),
        a mesma conta das 📣 Campanhas (lib/zap-campanhas.js). Cada arquivo até 25 MB.
     4. A tela da Central mostra a foto, toca áudio e vídeo e abre o documento por /api/zap/midia?id=<mensagem> (com login).
        Se ainda não baixou (ou falhou), a tela pede de novo (?preparar=1).
   Situação (midia.st): "pendente" → "ok" | "erro" (tenta de novo ao abrir) | "grande" (> 25 MB) | "cheio" (R2 perto de 10 GB)
   O endereço e a chave do Evolution vêm de ⚙ Gestão › Conexão (nunca no GitHub).
   ========================================================= */

import { r2De, usoR2, somaUso, LIMITE_R2 } from "./zap-campanhas.js";

export var MAX_MIDIA_ZAP = 25 * 1024 * 1024;
var CAMPOS = { imageMessage: "foto", videoMessage: "video", ptvMessage: "video", audioMessage: "audio", documentMessage: "doc", stickerMessage: "figurinha" };
var GUARDA = ["url", "directPath", "mediaKey", "mimetype", "fileLength", "fileName", "fileSha256", "fileEncSha256", "seconds", "ptt", "mediaKeyTimestamp", "width", "height", "isAnimated"];

/* Mensagens que vêm "embrulhadas" (temporárias, visualização única, documento com legenda) */
export function desembrulha(msg) {
    msg = msg || {};
    for (var i = 0; i < 4; i++) {
        var w = msg.ephemeralMessage || msg.viewOnceMessage || msg.viewOnceMessageV2 || msg.viewOnceMessageV2Extension || msg.documentWithCaptionMessage;
        if (w && w.message) msg = w.message; else break;
    }
    return msg;
}

/* A parte de mídia da mensagem do Evolution, ou null */
export function midiaDe(msg) {
    msg = desembrulha(msg);
    for (var campo in CAMPOS) {
        var sub = msg[campo];
        if (sub && typeof sub === "object") {
            var limpo = {};
            GUARDA.forEach(function (k) { if (sub[k] != null) limpo[k] = sub[k]; });
            return { campo: campo, tipo: CAMPOS[campo], sub: limpo, mime: String(sub.mimetype || ""), nome: String(sub.fileName || "").slice(0, 120),
                tam: +sub.fileLength || 0, seg: +sub.seconds || 0 };
        }
    }
    return null;
}

/* O que vai para a coluna midia na hora de guardar a mensagem */
export function midiaInicial(d, inst) {
    var m = midiaDe(d && d.message); if (!m) return null;
    var key = (d && d.key) || {}, raw = { key: { id: key.id, remoteJid: key.remoteJid, fromMe: !!key.fromMe }, message: {} };
    raw.message[m.campo] = m.sub;
    var st = m.tam > MAX_MIDIA_ZAP ? "grande" : "pendente";
    return { st: st, tipo: m.tipo, mime: m.mime, nome: m.nome, tam: m.tam, seg: m.seg, inst: inst || "", raw: raw, tent: 0 };
}

/* Para a tela: sem os dados de download */
export function midiaPublica(txt) {
    if (!txt) return null;
    try { var m = JSON.parse(txt); } catch (e) { return null; }
    return { st: m.st, mime: m.mime || "", nome: m.nome || "", tam: m.tam || 0, seg: m.seg || 0 };
}

function deB64(s) {
    s = String(s || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
    if (typeof Uint8Array.fromBase64 === "function") { try { return Uint8Array.fromBase64(s); } catch (e) {} }
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u;
}

async function pedirEvo(cfg, inst, raw, mp4) {
    var e = cfg.evo || {};
    if (!e.url || !e.chave) throw new Error("Falta o endereço e a chave do Evolution em ⚙ Gestão › Conexão.");
    inst = inst || (e.insts || [])[0];
    if (!inst) throw new Error("Falta o nome da instância do Evolution em ⚙ Gestão › Conexão.");
    var url = String(e.url).replace(/\/+$/, "") + "/chat/getBase64FromMediaMessage/" + encodeURIComponent(inst);
    var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", apikey: e.chave }, body: JSON.stringify({ message: raw, convertToMp4: !!mp4 }) });
    var d = null; try { d = await r.json(); } catch (x) {}
    if (!r.ok || !d || !d.base64) throw new Error("Evolution " + r.status + (d && (d.message || d.error) ? ": " + String(JSON.stringify(d.message || d.error)).slice(0, 160) : ""));
    return d;
}

/* Baixa (do corpo ou do Evolution) e guarda no R2. Devolve o novo objeto midia (já gravado no D1). */
export async function baixarMidia(env, db, cfg, msgId, convId, b64) {
    var row = await db.prepare("SELECT id, conv, ext, tipo, midia FROM mensagens WHERE id = ?1").bind(msgId).first();
    if (!row) return null;
    var m = null; try { m = JSON.parse(row.midia || "null"); } catch (e) {}
    if (!m) {
        /* Mensagem guardada antes de 26/dez (sem os dados de download): pede ao Evolution só pelo id */
        var idw = String(row.ext || "").split(":").pop();
        if (!idw || ["foto", "video", "audio", "doc", "figurinha"].indexOf(row.tipo) < 0) return null;
        var c0 = await db.prepare("SELECT inst FROM conversas WHERE id = ?1").bind(row.conv).first();
        m = { st: "pendente", tipo: row.tipo, mime: "", nome: "", tam: 0, inst: (c0 && c0.inst) || String(row.ext || "").split(":").slice(0, -1).join(":"), raw: { key: { id: idw } }, tent: 0 };
    }
    if (m.st === "ok" || m.st === "grande") return m;
    var r2 = r2De(env);
    async function salvar() { await db.prepare("UPDATE mensagens SET midia = ?2 WHERE id = ?1").bind(row.id, JSON.stringify(m)).run(); return m; }
    if (!r2) { m.st = "erro"; m.erro = "O R2 FOTOS não está ligado ao site."; return salvar(); }
    m.tent = (m.tent || 0) + 1;
    try {
        var mime = m.mime, nome = m.nome;
        if (!b64) {
            /* 1º com a mensagem inteira (não depende do banco do Evolution); se não der, só pelo id (o Evolution procura a mensagem) */
            var d = null, soId = { key: { id: m.raw && m.raw.key && m.raw.key.id } }, tentativas = [];
            if (m.tipo === "audio") tentativas.push([m.raw, true]);
            tentativas.push([m.raw, false]);
            if (m.raw && m.raw.message) { if (m.tipo === "audio") tentativas.push([soId, true]); tentativas.push([soId, false]); }
            var ultErro = null;
            for (var ti = 0; ti < tentativas.length && !d; ti++) { try { d = await pedirEvo(cfg, m.inst, tentativas[ti][0], tentativas[ti][1]); } catch (e) { ultErro = e; if (/Falta/.test(e.message)) break; } }
            if (!d) throw ultErro || new Error("O Evolution não devolveu a mídia.");
            b64 = d.base64; mime = String(d.mimetype || mime || ""); if (d.fileName && !nome) nome = String(d.fileName).slice(0, 120);
            if (m.tipo === "audio" && /mp4|m4a|aac/i.test(mime + " " + (d.fileName || ""))) mime = "audio/mp4";
        }
        var bytes = deB64(b64); b64 = null;
        if (bytes.byteLength > MAX_MIDIA_ZAP) { m.st = "grande"; m.tam = bytes.byteLength; return salvar(); }
        var usado = await usoR2(env);
        if (usado + bytes.byteLength > LIMITE_R2) { m.st = "cheio"; return salvar(); }
        var k = "zap/" + (convId || row.conv) + "/" + row.id;
        await r2.put(k, bytes, { httpMetadata: { contentType: mime || "application/octet-stream" } });
        await somaUso(env, bytes.byteLength);
        m.st = "ok"; m.k = k; m.mime = mime; m.nome = nome; m.tam = bytes.byteLength; delete m.raw; delete m.erro;
    } catch (e) {
        m.st = "erro"; m.erro = String(e && e.message || e).slice(0, 200);
    }
    return salvar();
}
