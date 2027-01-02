/* =========================================================
   GET /api/zap/grupo — 👥 o n8n pergunta qual robô cuida de um grupo (lib/zap-grupos.js explica tudo).
   Cabeçalho x-zap-chave = a chave de entrada da Central (a mesma do /api/zap/entrada).
     GET ?grupo=1203...@g.us   → { grupo, dono: "h4"|"bob"|"nao", nao_mexer, nao_responder: true }
     GET (sem grupo)           → { itens: [ { grupo, dono } ] }  só os do 💼 H4 e do 🎉 Bob; os outros são 🚫 Não mexer
   O robô nunca responde sozinho em grupo (nao_responder é sempre true). Grupo "nao": nem repassar ao site.
   Nunca devolve nome, descrição nem pessoas do grupo.
   ========================================================= */

import { pausado } from "../../../lib/pausa-geral.js";
import { json } from "../../../lib/acesso.js";
import { lerCfg, chaveConfere, jidGrupo } from "../../../lib/zap-central.js";
import { lerGrupos, donoDe } from "../../../lib/zap-grupos.js";
import { lerJSON } from "../../../lib/zap.js";
import { CH_GRUPO } from "../../../lib/assinaturas-robos.js";
import { avisar } from "../../../lib/avisos.js";

/* 📺 29/dez/2026 (Farley: "se alguém mandar mensagem no grupo, o robô tenta responder. Se ele não responder, ele me manda uma
   notificação no meu celular"): grupo de assinatura com 🤖 "o robô responde" marcado (servico.zap.responder) E o 💬 Robô manda
   ligado (assinaturas:gruporobo) → nao_responder false e vem { assinatura: { nome, faq } } para a IA responder só com isso.
   Se a IA não souber: POST { op: "naoSei", grupo, nome, texto } → aviso no celular do Farley (tipo grupoDuvida). */
async function assinDoGrupo(env, jid) {
    var as = await lerJSON(env.DADOS, "assinaturas", null);
    var s = ((as && as.servicos) || []).filter(function (x) { return x && x.ativo !== false && x.zap && x.zap.grupo === jid; })[0];
    if (!s) return null;
    var rob = await lerJSON(env.DADOS, CH_GRUPO, null) || {};
    return { nome: s.nome, responder: !!(s.zap.responder && rob.ligado === true), faq: String(s.zap.faq || "").slice(0, 2000) };
}

export async function onRequestGet(context) {
    var env = context.env, url = new URL(context.request.url);
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    if (!chaveConfere(context.request.headers.get("x-zap-chave") || url.searchParams.get("k"), (await lerCfg(env)).entrada)) return json({ erro: "Chave errada." }, 401);
    var g = await lerGrupos(env), q = url.searchParams.get("grupo");
    if (q) {
        var jid = jidGrupo(q);
        if (!jid) return json({ erro: "Id de grupo inválido (termina em @g.us)." }, 400);
        var d = donoDe(g, jid);
        var asg = d === "nao" ? null : await assinDoGrupo(env, jid);
        if (asg && asg.responder && !(await pausado(env))) return json({ grupo: jid, dono: d, nao_mexer: false, nao_responder: false, assinatura: { nome: asg.nome, faq: asg.faq } });
        return json({ grupo: jid, dono: d, nao_mexer: d === "nao", nao_responder: true });
    }
    return json({ itens: Object.keys(g.grupos).filter(function (j) { return donoDe(g, j) !== "nao"; }).map(function (j) { return { grupo: j, dono: donoDe(g, j) }; }) });
}

/* POST { op: "naoSei", grupo, nome, texto }: o robô não soube responder no grupo de assinatura → aviso no celular do Farley */
export async function onRequestPost(context) {
    var env = context.env, url = new URL(context.request.url);
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    if (!chaveConfere(context.request.headers.get("x-zap-chave") || url.searchParams.get("k"), (await lerCfg(env)).entrada)) return json({ erro: "Chave errada." }, 401);
    var c = {}; try { c = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    if (c.op !== "naoSei") return json({ erro: "op desconhecida: use naoSei" }, 400);
    var jid = jidGrupo(c.grupo); if (!jid) return json({ erro: "Id de grupo inválido." }, 400);
    var asg = await assinDoGrupo(env, jid);
    if (!asg) return json({ erro: "Esse grupo não é de uma assinatura." }, 404);
    var quem = String(c.nome || "Alguém").replace(/[\u0000-\u001f]/g, " ").slice(0, 60), tx = String(c.texto || "").replace(/[\u0000-\u001f]+/g, " ").slice(0, 300);
    var r = await avisar(env, "grupoDuvida", { title: "👥 Dúvida no grupo " + asg.nome, message: quem + ": " + tx + "\nO robô não soube responder. Responda no grupo.", click: "https://azulmarinhoinfo.com.br/assinaturas/" });
    return json({ ok: !!(r && r.ok), aviso: r });
}
