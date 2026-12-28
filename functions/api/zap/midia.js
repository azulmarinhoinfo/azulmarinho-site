/* =========================================================
   GET /api/zap/midia?id=<mensagem>            — o arquivo (foto, áudio, vídeo, documento, figurinha) de uma mensagem
                                                 da 💬 Central do WhatsApp, guardado no R2 FOTOS (lib/zap-midia.js).
                                                 Aceita "Range" (o iPhone precisa disso para tocar áudio e vídeo).
   GET /api/zap/midia?id=<mensagem>&preparar=1 — se ainda não baixou (ou falhou), pede de novo ao Evolution; responde
                                                 { st } em JSON. A tela chama isso sozinha.
   GET /api/zap/midia?id=<mensagem>&transcrever=1 — 📝 transcreve o áudio com o Gemini grátis (uma vez; &de_novo=1 refaz);
                                                 responde { st, tr: { st, t, erro } }.
   Só com login do site, e só para quem vê aquela conversa (o Farley, ou quem está na fila dela).
   ========================================================= */

import { conferirAcesso, json } from "../../../lib/acesso.js";
import { lerCfg, banco } from "../../../lib/zap-central.js";
import { baixarMidia, transcreverAudio } from "../../../lib/zap-midia.js";

/* Só estes tipos abrem dentro do site; qualquer outro arquivo (ex.: .html) vem como download, por segurança */
var SEGURO = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|3gpp|quicktime|webm)|audio\/(mp4|mpeg|ogg|aac|amr|webm|wav|x-m4a)(;.*)?|application\/pdf)$/i;

export async function onRequestGet(context) {
    try { return await tratar(context); }
    catch (e) { return json({ erro: "Não deu certo: " + String(e && e.message || e).slice(0, 200) }, 500); }
}

async function tratar(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var db = await banco(env);
    if (!db) return json({ erro: "O banco do WhatsApp (ZAPDB) não está ligado." }, 503);
    var url = new URL(request.url), id = parseInt(url.searchParams.get("id") || "", 10);
    if (!(id > 0)) return json({ erro: "Mensagem inválida." }, 400);
    var row = await db.prepare("SELECT m.id, m.conv, m.midia, c.fila FROM mensagens m JOIN conversas c ON c.id = m.conv WHERE m.id = ?1").bind(id).first();
    if (!row) return json({ erro: "Mensagem não encontrada." }, 404);
    var cfg = await lerCfg(env), ehAdmin = acesso.papel !== "operador", eu = ehAdmin ? "admin" : String(acesso.uid || "");
    if (!ehAdmin) {
        var f = cfg.filas.filter(function (x) { return x.id === (row.fila || "geral"); })[0];
        if (!f || f.quem.indexOf(eu) < 0) return json({ erro: "Essa conversa não é de uma fila sua." }, 403);
    }
    var m = null; try { m = JSON.parse(row.midia || "null"); } catch (e) {}

    /* 📝 Transcrição do áudio (28/dez/2026): faz se ainda não tem; &de_novo=1 refaz */
    if (url.searchParams.get("transcrever")) {
        if (!m || m.st !== "ok") return json({ tr: null, st: m ? m.st : "sem" });
        var mt = await transcreverAudio(env, db, cfg, row.id, !!url.searchParams.get("de_novo"));
        return json({ st: mt ? mt.st : "sem", tr: mt && mt.tr ? { st: mt.tr.st, t: mt.tr.t || "", erro: mt.tr.erro || "" } : null });
    }

    if (url.searchParams.get("preparar")) {
        if (!m || m.st === "pendente" || m.st === "erro") m = await baixarMidia(env, db, cfg, row.id, row.conv, null);
        return json({ st: m ? m.st : "sem", erro: m && m.st === "erro" ? m.erro || "" : "" });
    }

    if (!m || m.st !== "ok" || !m.k || !env.FOTOS) return json({ erro: "A mídia ainda não foi baixada." }, 404);
    var o = await env.FOTOS.get(m.k, { range: request.headers });
    if (!o) return json({ erro: "Arquivo não encontrado." }, 404);
    var mime = String(m.mime || (o.httpMetadata && o.httpMetadata.contentType) || "application/octet-stream");
    var abre = SEGURO.test(mime), nome = String(m.nome || ("whatsapp-" + row.id)).replace(/[\r\n"]/g, "");
    var h = new Headers({
        "Content-Type": abre ? mime : "application/octet-stream",
        "Content-Disposition": (abre ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(nome),
        "Cache-Control": "private, max-age=86400",
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'",
        "X-Robots-Tag": "noindex"
    });
    var total = o.size, status = 200;
    if (o.range && request.headers.get("range")) {
        var ini, fim;
        if (o.range.suffix != null) { ini = Math.max(0, total - o.range.suffix); fim = total - 1; }
        else { ini = o.range.offset || 0; fim = o.range.length != null ? ini + o.range.length - 1 : total - 1; }
        h.set("Content-Range", "bytes " + ini + "-" + fim + "/" + total);
        h.set("Content-Length", String(fim - ini + 1));
        status = 206;
    } else h.set("Content-Length", String(total));
    return new Response(o.body, { status: status, headers: h });
}
