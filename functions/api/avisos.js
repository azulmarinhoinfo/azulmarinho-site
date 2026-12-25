/* =========================================================
   /api/avisos — 🔔 Avisos no celular (página /avisos/). Só o administrador (Farley).
     GET                 { tipos:[{id, ic, nome, sub, ligado, topico}], faltam:["NTFY_TOPICO_..."] }
     POST {ligados:{<tipo>: true|false}}   grava o liga/desliga
     POST ?teste=<tipo>  manda um aviso de teste daquele tipo agora (mesmo desligado)
   lib/avisos.js explica tudo. Os nomes dos tópicos vêm das variáveis do Cloudflare e só aparecem aqui, para quem entrou.
   ========================================================= */

import { conferirAcesso, soAdmin, json } from "../../lib/acesso.js";
import { TIPOS, lerLigados, gravarLigados, topicoDe, avisar } from "../../lib/avisos.js";

function lista(env, lig) {
    return TIPOS.map(function (t) { return { id: t.id, ic: t.ic, nome: t.nome, sub: t.sub, ligado: !!lig[t.id], topico: topicoDe(env, t.id) }; });
}
function faltam(env) {
    var f = [];
    if (!topicoDe(env, "agenda")) f.push("NTFY_TOPICO_TAREFAS");
    if (!topicoDe(env, "piscina")) f.push("NTFY_TOPICO_PISCINA");
    return f;
}

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var proibido = soAdmin(acesso);
    if (proibido) return json(proibido, proibido.status);

    if (request.method === "GET") return json({ tipos: lista(env, await lerLigados(env)), faltam: faltam(env) });
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var teste = url.searchParams.get("teste");
    if (teste) {
        var t = TIPOS.filter(function (x) { return x.id === teste; })[0];
        if (!t) return json({ erro: "Tipo de aviso desconhecido." }, 400);
        var msg = { title: "✅ Teste: " + t.ic + " " + t.nome, message: "Se chegou, este tipo de aviso está funcionando no seu celular.", tags: ["white_check_mark"], priority: 3, click: "https://azulmarinhoinfo.com.br/avisos/" };
        var res = await avisar(env, t.id, msg, { forcar: true });
        var tp = topicoDe(env, t.id);
        /* a mensagem volta junto para a página poder mandar direto do navegador se o ntfy recusar o servidor */
        return json({ enviado: res, topico: tp, servidor: "ntfy.sh", mensagem: tp ? Object.assign({ topic: tp }, msg) : null });
    }

    var corpo = {};
    try { corpo = await request.json(); } catch (e) {}
    var novo = {};
    Object.keys(corpo.ligados || {}).forEach(function (k) { if (typeof corpo.ligados[k] === "boolean") novo[k] = corpo.ligados[k]; });
    var lig = await gravarLigados(env, novo);
    return json({ ok: true, tipos: lista(env, lig), faltam: faltam(env) });
}
