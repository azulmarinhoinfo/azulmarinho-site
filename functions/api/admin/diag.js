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

/* POST { fix: "crunchyBreno" } — uma vez (02/jan/2027): o Crunchyroll do Breno (R$ 33,40) veio no Pix de 30/12 junto com a
   internet (R$ 83,40 = 50 + 33,40) e estava contando duas vezes (o Pix no banco + "Assinaturas recebidas no mês").
   Liga o pagamento dele a esse Pix (pags[].lanc), como o site faz quando a cobrança é vinculada ao banco. Cópia antes no R2. */
import { backupAntes } from "../../../lib/backup.js";
export async function onRequestPost(context) {
    var a = await conferirAcesso(context.request, context.env);
    if (a.erro || (a.papel && a.papel !== "admin")) return json({ erro: "Só o administrador." }, 403);
    var env = context.env, c = {}; try { c = await context.request.json(); } catch (e) {}
    if (c.fix !== "crunchyBreno") return json({ erro: "fix desconhecido" }, 400);
    var as = JSON.parse((await env.DADOS.get("assinaturas")) || "null");
    var cx = JSON.parse((await env.DADOS.get("caixa:geral")) || "null");
    var pix = cx && cx.lanc.filter(function (l) { return l.id === "myavwhn6hx8b"; })[0];
    var sv = as && as.anos && as.anos["2027"] && as.anos["2027"].crunchyroll;
    var m = sv && (sv.membros || []).filter(function (x) { return x.id === "mmyaqcdg4edpx"; })[0];
    if (!pix || !m) return json({ erro: "não achei o Pix ou a pessoa", pix: !!pix, m: !!m }, 404);
    if (Array.isArray(m.pags) && m.pags.some(function (p) { return p.lanc === pix.id; })) return json({ ok: true, ja: true });
    await backupAntes(env, "crunchyBreno", as, "assinaturas");
    m.pags = [{ v: m.recebido || 33.4, dia: pix.dia, em: m.pagoEm || Date.now(), forma: "banco", lanc: pix.id }];
    await env.DADOS.put("assinaturas", JSON.stringify(as));
    return json({ ok: true, membro: m.nome, pags: m.pags });
}
