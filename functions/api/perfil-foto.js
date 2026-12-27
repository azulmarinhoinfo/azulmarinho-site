/* =========================================================
   /api/perfil-foto — 🖼️ foto de perfil de quem faz as tarefas (Farley, 26/dez/2026: "substituir esse ícone por uma fotinha
   de perfil minha, da Nayane... e uma fotinha também para os robôs", como no WhatsApp)
     GET    ?id=<pessoa>        a foto (quem entrou no site)
     POST   ?id=<pessoa>        corpo = a foto já reduzida no aparelho (JPG/PNG/WebP, até 600 KB) — só o Farley
     DELETE ?id=<pessoa>        tira a foto (volta o emoji) — só o Farley
   A foto fica no R2 FOTOS em perfil/<pessoa>; a lista de quem tem foto (com a versão) fica no KV DADOS em perfil:fotos.
   Nada vai para o GitHub.
   ========================================================= */
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";

var MAX = 600 * 1024, ID_OK = /^[a-zA-Z0-9_-]{1,40}$/;
export var CH_FOTOS = "perfil:fotos";

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.FOTOS) return json({ erro: "O R2 FOTOS não está ligado ao site." }, 503);
    var id = String(url.searchParams.get("id") || "");
    if (!ID_OK.test(id)) return json({ erro: "Pessoa inválida." }, 400);
    var chave = "perfil/" + id;

    if (request.method === "GET") {
        var o = await env.FOTOS.get(chave);
        if (!o) return json({ erro: "Sem foto." }, 404);
        return new Response(o.body, { headers: { "Content-Type": (o.httpMetadata && o.httpMetadata.contentType) || "image/jpeg", "Cache-Control": "private, max-age=604800", "X-Robots-Tag": "noindex" } });
    }
    var nega = soAdmin(acesso); if (nega) return json({ erro: nega.erro, codigo: nega.codigo }, nega.status);
    var lista = {};
    try { lista = JSON.parse((await env.DADOS.get(CH_FOTOS)) || "{}") || {}; } catch (e) { lista = {}; }
    if (request.method === "POST") {
        var tipo = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        if (!/^image\/(jpeg|png|webp)$/.test(tipo)) return json({ erro: "Só dá para enviar foto (JPG, PNG ou WebP)." }, 400);
        var b = await request.arrayBuffer();
        if (!b.byteLength) return json({ erro: "A foto chegou vazia. Tente de novo." }, 400);
        if (b.byteLength > MAX) return json({ erro: "Foto grande demais." }, 413);
        await env.FOTOS.put(chave, b, { httpMetadata: { contentType: tipo } });
        lista[id] = Date.now();
        await env.DADOS.put(CH_FOTOS, JSON.stringify(lista));
        return json({ ok: true, fotos: lista });
    }
    if (request.method === "DELETE") {
        await env.FOTOS.delete(chave);
        delete lista[id];
        await env.DADOS.put(CH_FOTOS, JSON.stringify(lista));
        return json({ ok: true, fotos: lista });
    }
    return json({ erro: "Método não permitido." }, 405);
}
