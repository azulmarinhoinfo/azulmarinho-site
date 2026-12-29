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
    if (key.participant) raw.key.participant = String(key.participant).slice(0, 80);   /* 👥 mensagem de grupo (29/dez/2026) */
    raw.message[m.campo] = m.sub;
    var st = m.tam > MAX_MIDIA_ZAP ? "grande" : "pendente";
    return { st: st, tipo: m.tipo, mime: m.mime, nome: m.nome, tam: m.tam, seg: m.seg, inst: inst || "", raw: raw, tent: 0 };
}

/* Para a tela: sem os dados de download */
export function midiaPublica(txt) {
    if (!txt) return null;
    try { var m = JSON.parse(txt); } catch (e) { return null; }
    var p = { st: m.st, mime: m.mime || "", nome: m.nome || "", tam: m.tam || 0, seg: m.seg || 0 };
    if (m.tr) p.tr = { st: m.tr.st, t: m.tr.t || "", erro: m.tr.erro || "" };
    return p;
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
        m.st = "ok"; m.k = k; m.mime = mime; m.nome = nome; m.tam = bytes.byteLength; delete m.erro;
        /* Áudio guarda os dados do WhatsApp (pequenos): se o Gemini não aceitar o MP4, a 📝 transcrição pede o .ogg original */
        if (m.tipo !== "audio") delete m.raw;
    } catch (e) {
        m.st = "erro"; m.erro = String(e && e.message || e).slice(0, 200);
    }
    return salvar();
}

/* ---------- 📝 TRANSCRIÇÃO DOS ÁUDIOS (Farley, 28/dez/2026: "quero poder ouvir o áudio e que ele também seja transcrito") ----------
   O áudio continua tocando no player (acima) e o texto aparece embaixo dele na Central.
   Quem transcreve: Gemini, com a cota grátis do Google (variável GEMINI_API_KEY do Cloudflare Pages, a mesma da 🏊 Piscina;
   GEMINI_MODEL troca o modelo). Nada de Claude API. Nada vai para o GitHub.
   Quando: logo depois de baixar o áudio (/api/zap/entrada, waitUntil). Se não deu tempo, ou é um áudio antigo, a tela pede
   ao abrir a conversa (GET /api/zap/midia?id=&transcrever=1; &de_novo=1 refaz). Cada áudio é transcrito uma vez só.
   Fica na coluna midia da mensagem: midia.tr = { st: "fazendo" | "ok" | "vazio" | "erro", t: texto, erro, em }.
   Áudio até 14 MB (o Gemini aceita até ~20 MB num pedido; um áudio de voz de 10 min tem ~1 MB). */
export var MAX_TRANSC = 14 * 1024 * 1024;
var MODELO_TR = "gemini-3.5-flash", MODELO_TR_LEVE = "gemini-3.5-flash-lite";
var PEDIDO_TR = "Transcreva este áudio de WhatsApp, em português do Brasil, palavra por palavra, do jeito que a pessoa falou. Não resuma, não traduza e não comente. " +
    "Separe em parágrafos quando a pessoa mudar de assunto. Se tiver trecho que não dá para entender, escreva [inaudível]. Se não houver fala nenhuma, responda só: [sem fala]. Responda só com a transcrição.";

/* Tempo: o pedido do navegador cai em ~100 s, então tudo (os dois modelos) cabe em ~70 s; o pensamento do modelo fica baixo,
   porque transcrever não precisa pensar e é isso que demorava (28/dez/2026: áudio da Anna ficou "transcrevendo" para sempre) */
function corpoTr(mime, b64, pensar) {
    var gc = { temperature: 0, maxOutputTokens: 8192 };
    if (pensar) gc.thinkingConfig = { thinkingLevel: "low" };
    return JSON.stringify({ contents: [{ role: "user", parts: [{ inline_data: { mime_type: mime, data: "@@AUDIO@@" } }, { text: PEDIDO_TR }] }],
        generationConfig: gc }).split('"@@AUDIO@@"').join('"' + b64 + '"');
}
async function geminiAudio(env, mime, b64) {
    var modelos = [env.GEMINI_MODEL || MODELO_TR]; if (modelos[0] !== MODELO_TR_LEVE) modelos.push(MODELO_TR_LEVE);
    var ultimo = { erro: "O Gemini não respondeu." }, fim = Date.now() + 70000, pensar = true;
    for (var i = 0; i < modelos.length; i++) {
        var falta = fim - Date.now(); if (falta < 8000) { ultimo = { erro: "O Gemini demorou demais para responder." }; break; }
        var corpo = corpoTr(mime, b64, pensar);
        var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, Math.min(40000, falta)), r, txt = "", d = {};
        try {
            r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modelos[i] + ":generateContent",
                { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: corpo });
            txt = await r.text(); try { d = JSON.parse(txt); } catch (e) {}
        } catch (e) {
            ultimo = { erro: ctl.signal.aborted ? "O Gemini demorou demais para responder." : "Não consegui falar com o Gemini." }; clearTimeout(tm); continue;
        }
        clearTimeout(tm);
        if (r.ok) {
            var c = (d.candidates || [])[0], t = ((c && c.content && c.content.parts) || []).map(function (p) { return p.text || ""; }).join("").trim();
            if (!t && c && c.finishReason && c.finishReason !== "STOP") { ultimo = { erro: "O Gemini não transcreveu (" + c.finishReason + ")." }; continue; }
            return { t: t };
        }
        var det = String((d.error && d.error.message) || txt || "").slice(0, 160);
        if (r.status === 401 || r.status === 403 || (r.status === 400 && /API key/i.test(det))) return { erro: "A chave do Gemini (GEMINI_API_KEY) não foi aceita. Confira no Cloudflare." };
        /* modelo que não aceita o ajuste de pensamento: repete o mesmo modelo sem ele */
        if (r.status === 400 && pensar && /think/i.test(det)) { pensar = false; i--; continue; }
        if (r.status === 400) return { erro: "O Gemini não aceitou o áudio: " + det, formato: true };
        ultimo = { erro: (r.status === 429 ? "Cota grátis do Gemini cheia agora. Tente de novo mais tarde." : "Gemini " + r.status + ": " + det) };
    }
    return ultimo;
}

export async function transcreverAudio(env, db, cfg, msgId, deNovo) {
    var row = await db.prepare("SELECT id, tipo, midia FROM mensagens WHERE id = ?1").bind(msgId).first();
    if (!row || row.tipo !== "audio") return null;
    var m = null; try { m = JSON.parse(row.midia || "null"); } catch (e) {}
    if (!m || m.st !== "ok" || !m.k) return m;
    if (m.tr && (m.tr.st === "ok" || m.tr.st === "vazio") && !deNovo) return m;
    /* "fazendo" há menos de 2 min: outro pedido está transcrevendo, a tela espera. Mais que isso, o pedido morreu:
       tenta sozinho mais uma vez; na 2ª vez mostra o erro com "Transcrever de novo" (nunca fica girando para sempre) */
    var vez = 1;
    if (m.tr && m.tr.st === "fazendo" && !deNovo) {
        if (Date.now() - (m.tr.em || 0) < 120000) return m;
        vez = (m.tr.vez || 1) + 1;
    }
    if (m.tr && m.tr.st === "erro" && !deNovo) return m;
    async function salvar(tr) {
        /* lê de novo antes de gravar: a mídia pode ter mudado enquanto o Gemini trabalhava */
        var atual = await db.prepare("SELECT midia FROM mensagens WHERE id = ?1").bind(row.id).first(), mm = m;
        try { mm = JSON.parse((atual && atual.midia) || "null") || m; } catch (e) {}
        tr.em = Date.now(); mm.tr = tr; m = mm;
        await db.prepare("UPDATE mensagens SET midia = ?2 WHERE id = ?1").bind(row.id, JSON.stringify(mm)).run();
        return mm;
    }
    if (vez > 2) return salvar({ st: "erro", erro: "A transcrição travou duas vezes." });
    if (!env.GEMINI_API_KEY) return salvar({ st: "erro", erro: "Falta a variável GEMINI_API_KEY no Cloudflare Pages." });
    try { return await trabalhoTr(env, cfg, m, salvar, vez); }
    catch (e) { return salvar({ st: "erro", erro: "Erro ao transcrever: " + String(e && e.message || e).slice(0, 160) }); }
}

async function trabalhoTr(env, cfg, m, salvar, vez) {
    if ((m.tam || 0) > MAX_TRANSC) return salvar({ st: "erro", erro: "Áudio grande demais para transcrever (mais de 14 MB)." });
    var r2 = r2De(env); if (!r2) return salvar({ st: "erro", erro: "O R2 FOTOS não está ligado ao site." });
    m = await salvar({ st: "fazendo", vez: vez });
    var o = await r2.get(m.k); if (!o) return salvar({ st: "erro", erro: "Arquivo do áudio não encontrado." });
    var mime = String(m.mime || "audio/ogg").split(";")[0].toLowerCase();
    if (mime === "audio/x-m4a" || mime === "audio/m4a") mime = "audio/mp4";
    var res = await geminiAudio(env, mime, paraB64(new Uint8Array(await o.arrayBuffer())));
    if (res.formato && m.raw && m.raw.message && mime !== "audio/ogg") {
        /* O Gemini não aceitou o MP4: pede ao Evolution o .ogg original do WhatsApp (sem converter) */
        try { var dv = await pedirEvo(cfg, m.inst, m.raw, false); res = await geminiAudio(env, String(dv.mimetype || "audio/ogg").split(";")[0], String(dv.base64).replace(/^data:[^,]*,/, "")); } catch (e) {}
    }
    if (res.erro) return salvar({ st: "erro", erro: String(res.erro).slice(0, 200) });
    var t = String(res.t || "").slice(0, 20000);
    return salvar(/^\[sem fala\]$/i.test(t) || !t ? { st: "vazio", t: "" } : { st: "ok", t: t });
}

/* ---------- 📤 ENVIAR mídia pela Central (Farley, 26/dez/2026: "enviar vídeos... áudios... mídias, pelo painel do WhatsApp") ----------
   A tela manda o arquivo para /api/zap/enviar (só quando a pessoa aperta Enviar). O site guarda no R2 FOTOS (mesmas travas:
   25 MB por arquivo, bucket até 9,5 GB) e manda pelo Evolution da ⚙ Conexão:
     foto, vídeo, documento → POST <Evolution>/message/sendMedia/<instância>        { number, mediatype, mimetype, caption, media(base64), fileName }
     áudio (gravado ou arquivo) → POST <Evolution>/message/sendWhatsAppAudio/<instância> { number, audio(base64), encoding:true }
                                 (o Evolution converte e chega como áudio de voz no WhatsApp do cliente; a legenda vai como texto à parte) */
export function paraB64(u8) {
    if (typeof u8.toBase64 === "function") { try { return u8.toBase64(); } catch (e) {} }
    var s = "", P = 0x8000;
    for (var i = 0; i < u8.length; i += P) s += String.fromCharCode.apply(null, u8.subarray(i, i + P));
    return btoa(s);
}
export function tipoEnvio(mime, voz) {
    mime = String(mime || "").toLowerCase();
    if (voz || /^audio\//.test(mime)) return "audio";
    if (/^image\/(jpeg|png|webp)$/.test(mime)) return "foto";
    if (/^video\//.test(mime)) return "video";   /* .mov do iPhone também; se o Evolution recusar, vai como documento */
    return "doc";
}
export async function enviarMidiaEvo(cfg, inst, numero, a) {
    var e = cfg.evo || {};
    if (!e.url || !e.chave) throw new Error("Falta ligar o Evolution em ⚙ Gestão › Conexão (endereço e chave).");
    inst = inst || (e.insts || [])[0];
    if (!inst) throw new Error("Falta o nome da instância do Evolution em ⚙ Gestão › Conexão.");
    var base = String(e.url).replace(/\/+$/, ""), tipo = tipoEnvio(a.mime, a.voz), url, corpo;
    if (tipo === "audio") {
        url = base + "/message/sendWhatsAppAudio/" + encodeURIComponent(inst);
        corpo = { number: numero, audio: a.b64, encoding: true };
    } else {
        url = base + "/message/sendMedia/" + encodeURIComponent(inst);
        corpo = { number: numero, mediatype: tipo === "foto" ? "image" : tipo === "video" ? "video" : "document", mimetype: a.mime || "application/octet-stream",
            caption: a.legenda || "", media: a.b64, fileName: a.nome || "arquivo" };
    }
    var r; try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", apikey: e.chave }, body: JSON.stringify(corpo) }); }
    catch (x) { throw new Error("Não consegui falar com o Evolution (" + String(x && x.message || x).slice(0, 80) + ")."); }
    var d = null; try { d = await r.json(); } catch (x) {}
    if (r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 403 && r.status !== 404 && (tipo === "video" || tipo === "foto")) {
        /* Formato que o WhatsApp não aceita como foto/vídeo: manda como documento */
        corpo.mediatype = "document"; tipo = "doc";
        try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", apikey: e.chave }, body: JSON.stringify(corpo) }); d = null; try { d = await r.json(); } catch (x) {} } catch (x) {}
    }
    if (r.status === 401 || r.status === 403) throw new Error("O Evolution recusou a chave (" + r.status + "). Confira em ⚙ Gestão › Conexão.");
    if (r.status === 404) throw new Error("O Evolution não achou a instância \"" + inst + "\" (404).");
    if (!r.ok) throw new Error("O Evolution não aceitou o arquivo (" + r.status + ")" + (d && (d.message || d.error) ? ": " + String(JSON.stringify(d.message || d.error)).slice(0, 160) : "") + ".");
    return { ext: d && d.key && d.key.id ? String(d.key.id) : "", inst: inst, tipo: tipo };
}
