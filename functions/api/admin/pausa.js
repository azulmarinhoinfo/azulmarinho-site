/* /api/admin/pausa — ⏸️ pausa geral dos envios automáticos (lib/pausa-geral.js). Só o administrador.
   GET  { pausado, em, por, motivo }
   POST { pausar: true|false, motivo? } */
import { conferirAcesso, json, soAdmin } from "../../../lib/acesso.js";
import { lerPausa, gravarPausa } from "../../../lib/pausa-geral.js";

export async function onRequest(context) {
    var env = context.env, req = context.request;
    var a = await conferirAcesso(req, env);
    if (a.erro) return json({ erro: a.erro, codigo: a.codigo }, a.status);
    if (soAdmin(a)) return json({ erro: "🔒 Só o Farley." }, 403);
    if (req.method === "GET") return json(Object.assign({ ok: true }, await lerPausa(env)));
    if (req.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var c = {}; try { c = await req.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    if (typeof c.pausar !== "boolean") return json({ erro: "Mande pausar: true ou false." }, 400);
    return json(Object.assign({ ok: true }, await gravarPausa(env, c.pausar, a.nome || "Farley", c.motivo)));
}
