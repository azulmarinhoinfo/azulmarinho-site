/* =========================================================
   GET /api/campanha-midia?id=<32 letras> — a foto, vídeo ou PDF de uma 📣 campanha (lib/zap-campanhas.js).
   Aberto (sem login) porque quem busca é a Evolution, na hora de mandar no WhatsApp; o id é sorteado e não dá para adivinhar.
   ========================================================= */
import { r2De } from "../../lib/zap-campanhas.js";

export async function onRequestGet(context) {
    var env = context.env, id = String(new URL(context.request.url).searchParams.get("id") || "");
    if (!/^[a-f0-9]{32}$/.test(id)) return new Response("Não encontrado.", { status: 404 });
    var cab = { "Cache-Control": "public, max-age=86400", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };
    var r2 = r2De(env);
    if (r2) {
        var o = await r2.get("campanhas/" + id);
        if (o) return new Response(o.body, { headers: Object.assign({ "Content-Type": (o.httpMetadata && o.httpMetadata.contentType) || "application/octet-stream" }, cab) });
    }
    if (env.DADOS) {
        var k = await env.DADOS.getWithMetadata("cmidia:" + id, "arrayBuffer");
        if (k && k.value) return new Response(k.value, { headers: Object.assign({ "Content-Type": (k.metadata && k.metadata.tipo) || "application/octet-stream" }, cab) });
    }
    return new Response("Não encontrado.", { status: 404 });
}
