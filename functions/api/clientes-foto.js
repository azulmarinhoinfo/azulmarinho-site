/* =========================================================
   /api/clientes-foto — 📷 fotos do espaço do cliente (só o administrador)
     GET    ?f=<id>                      a foto
     POST   ?id=<cliente>&cat=&leg=      corpo = a foto (JPG/PNG/WebP, já reduzida no aparelho) → { foto }
     DELETE ?id=<cliente>&f=<id>         apaga
   Fica no KV DADOS como cli:foto:<id>; a lista (categoria e legenda) fica em clientes:espaco:<cliente> (lib/clientes.js).
   ========================================================= */
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerClientes, lerEspaco, gravarEspaco, chaveFoto, catFoto, novoId, MAX_FOTOS } from "../../lib/clientes.js";

var MAX = 5 * 1024 * 1024;

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 Só o Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var f = String(url.searchParams.get("f") || "");

    if (request.method === "GET") {
        if (!/^[a-z0-9]{3,40}$/.test(f)) return json({ erro: "Foto inválida." }, 400);
        var r = await env.DADOS.getWithMetadata(chaveFoto(f), "arrayBuffer");
        if (!r || !r.value) return json({ erro: "Essa foto não existe mais." }, 404);
        return new Response(r.value, { headers: { "Content-Type": (r.metadata && r.metadata.tipo) || "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Robots-Tag": "noindex" } });
    }

    var id = String(url.searchParams.get("id") || "");
    var d = await lerClientes(env);
    if (!d.lista.some(function (c) { return c.id === id; })) return json({ erro: "Esse cliente não existe mais." }, 404);
    var esp = await lerEspaco(env, id);

    if (request.method === "POST") {
        var tipo = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        if (!/^image\/(jpeg|png|webp)$/.test(tipo)) return json({ erro: "Só dá para enviar fotos (JPG, PNG ou WebP)." }, 400);
        if (esp.fotos.length >= MAX_FOTOS) return json({ erro: "Chegou no máximo de fotos deste cliente." }, 400);
        var b = await request.arrayBuffer();
        if (!b.byteLength) return json({ erro: "A foto chegou vazia. Tente de novo." }, 400);
        if (b.byteLength > MAX) return json({ erro: "Foto grande demais. Tente outra." }, 413);
        var fo = { id: novoId(), cat: catFoto(url.searchParams.get("cat")), leg: String(url.searchParams.get("leg") || "").replace(/\s+/g, " ").trim().slice(0, 160), tipo: tipo, em: Date.now(), tam: b.byteLength };
        if (!fo.leg) delete fo.leg;
        await env.DADOS.put(chaveFoto(fo.id), b, { metadata: { tipo: tipo, cli: id } });
        esp.fotos.push(fo);
        await gravarEspaco(env, id, esp);
        return json({ ok: true, foto: fo });
    }
    if (request.method === "DELETE") {
        var antes = esp.fotos.length;
        esp.fotos = esp.fotos.filter(function (x) { return x.id !== f; });
        if (esp.fotos.length === antes) return json({ erro: "Essa foto não existe mais." }, 404);
        await env.DADOS.delete(chaveFoto(f));
        await gravarEspaco(env, id, esp);
        return json({ ok: true });
    }
    return json({ erro: "Método não permitido." }, 405);
}
