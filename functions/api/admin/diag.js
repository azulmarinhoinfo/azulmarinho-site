/* =========================================================
   /api/admin/diag — TEMPORÁRIO (02/jan/2027): medir o que pesa no site (erros 1102 da Cloudflare).
   Só o administrador. GET ?lista=1 → nomes das chaves; GET ?k=<chave> → o texto da chave,
   sem campos de senha/segredo/token/chave. Nada é gravado. Sai do site depois da medição.
   ========================================================= */
import { conferirAcesso, json } from "../../../lib/acesso.js";

var SEGREDO = /secret|senha|token|apikey|api_key|password|pass$/i;
function limpar(o) {
    if (Array.isArray(o)) return o.map(limpar);
    if (o && typeof o === "object") { var r = {}; Object.keys(o).forEach(function (k) { r[k] = SEGREDO.test(k) ? "" : limpar(o[k]); }); return r; }
    return o;
}

export async function onRequestGet(context) {
    var a = await conferirAcesso(context.request, context.env);
    if (a.erro || (a.papel && a.papel !== "admin")) return json({ erro: "Só o administrador." }, 403);
    var url = new URL(context.request.url), env = context.env;
    if (url.searchParams.get("lista")) {
        var nomes = [], cursor;
        do { var l = await env.DADOS.list(cursor ? { cursor: cursor } : {}); l.keys.forEach(function (k) { nomes.push(k.name); }); cursor = l.list_complete ? null : l.cursor; } while (cursor && nomes.length < 5000);
        return json({ ok: true, nomes: nomes });
    }
    var k = url.searchParams.get("k") || "";
    if (/^(usuarios|sessao|sess:)/.test(k)) return json({ erro: "fora" }, 403);
    var t = await env.DADOS.get(k);
    if (t == null) return new Response("", { status: 404 });
    var out = t;
    try { out = JSON.stringify(limpar(JSON.parse(t))); } catch (e) {}
    return new Response(out, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
