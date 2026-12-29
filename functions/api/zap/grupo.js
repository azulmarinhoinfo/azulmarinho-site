/* =========================================================
   GET /api/zap/grupo — 👥 o n8n pergunta qual robô cuida de um grupo (lib/zap-grupos.js explica tudo).
   Cabeçalho x-zap-chave = a chave de entrada da Central (a mesma do /api/zap/entrada).
     GET ?grupo=1203...@g.us   → { grupo, dono: "h4"|"bob"|"nao", nao_mexer, nao_responder: true }
     GET (sem grupo)           → { itens: [ { grupo, dono } ] }  só os do 💼 H4 e do 🎉 Bob; os outros são 🚫 Não mexer
   O robô nunca responde sozinho em grupo (nao_responder é sempre true). Grupo "nao": nem repassar ao site.
   Nunca devolve nome, descrição nem pessoas do grupo.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { lerCfg, chaveConfere, jidGrupo } from "../../../lib/zap-central.js";
import { lerGrupos, donoDe } from "../../../lib/zap-grupos.js";

export async function onRequestGet(context) {
    var env = context.env, url = new URL(context.request.url);
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    if (!chaveConfere(context.request.headers.get("x-zap-chave") || url.searchParams.get("k"), (await lerCfg(env)).entrada)) return json({ erro: "Chave errada." }, 401);
    var g = await lerGrupos(env), q = url.searchParams.get("grupo");
    if (q) {
        var jid = jidGrupo(q);
        if (!jid) return json({ erro: "Id de grupo inválido (termina em @g.us)." }, 400);
        var d = donoDe(g, jid);
        return json({ grupo: jid, dono: d, nao_mexer: d === "nao", nao_responder: true });
    }
    return json({ itens: Object.keys(g.grupos).filter(function (j) { return donoDe(g, j) !== "nao"; }).map(function (j) { return { grupo: j, dono: donoDe(g, j) }; }) });
}
