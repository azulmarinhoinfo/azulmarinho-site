/* =========================================================
   POST /api/zap/entrada?k=<chave de entrada> — o Evolution (VPS) entrega aqui cada mensagem do WhatsApp
   (webhook, evento "messages.upsert"). lib/zap-central.js explica tudo.
   Desde 25/dez/2026 quem chama é o n8n (H4): o webhook do Evolution continua indo ao n8n, que repassa uma cópia aqui.
   A chave fica em 💬 Central do WhatsApp › ⚙ Gestão › Conexão (KV whats:central.entrada), nunca no GitHub.
   Guarda no banco D1 (ZAPDB):
     mensagem do cliente (fromMe = false)         → de "cliente"; abre a conversa se não houver uma aberta
     mensagem do próprio número (fromMe = true)   → de "ia" (a IA pelo n8n, ou alguém digitando no celular);
                                                    a que o site mandou já está guardada (mesmo id) e não repete
   Grupos e status são ignorados. Responde sempre 200 rápido (o Evolution não precisa tentar de novo).
   🙋 A resposta diz ao n8n se o H4 pode responder (26/dez/2026): { humano, nao_responder } da conversa da última
   mensagem do cliente: true = uma pessoa está atendendo pela Central (ou o cliente espera uma) → o H4 fica quieto.
   Número com ou sem o 9 cai na mesma conversa (lib/zap-central.js variantes).
   📎 Foto, vídeo, áudio, documento e figurinha (26/dez/2026): depois de responder, baixa o arquivo do Evolution e guarda
   no R2 FOTOS (lib/zap-midia.js). Se o corpo já trouxer a mídia (message.base64), usa direto.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { avisar } from "../../../lib/avisos.js";
import { lerCfg, banco, convAberta, novaConv, guardarMsg, textoEvo, soNumero, chaveConfere } from "../../../lib/zap-central.js";
import { midiaInicial, baixarMidia } from "../../../lib/zap-midia.js";

export async function onRequestPost(context) {
    var env = context.env;
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    var cfg = await lerCfg(env), url = new URL(context.request.url);
    if (!chaveConfere(url.searchParams.get("k") || context.request.headers.get("x-zap-chave"), cfg.entrada)) return json({ erro: "Chave errada." }, 401);
    var db = await banco(env);
    if (!db) return json({ erro: "O banco do WhatsApp (ZAPDB) ainda não está ligado ao site." }, 503);
    var t = await context.request.text();
    /* Com a opção "Webhook Base64" do Evolution a mídia vem dentro do corpo (até ~35 MB em texto) */
    if (t.length > 40000000) return json({ ok: true, ignorado: "grande" });
    var corpo; try { corpo = JSON.parse(t || "{}"); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    /* Repasse do n8n (25/dez/2026): aceita o corpo do Evolution igual chegou, ou embrulhado pelo n8n ({ body: {...} } ou [ {...} ]) */
    if (Array.isArray(corpo)) corpo = corpo[0] || {};
    if (corpo && corpo.body && typeof corpo.body === "object" && !corpo.data) corpo = corpo.body;
    var ev = String(corpo.event || corpo.type || "").toLowerCase().replace(/_/g, ".");
    if (ev && ev !== "messages.upsert" && ev !== "send.message") return json({ ok: true, ignorado: ev });
    var inst = String(corpo.instance || corpo.instanceName || "").slice(0, 60) || String((cfg.evo && cfg.evo.insts || [])[0] || "");
    var lista = Array.isArray(corpo.data) ? corpo.data : corpo.data && Array.isArray(corpo.data.messages) ? corpo.data.messages : [corpo.data || {}];
    var n = 0, avisos = [], baixar = [], ultCli = null;
    for (var i = 0; i < lista.length && i < 20; i++) {
        var d = lista[i] || {}, key = d.key || {}, jid = String(key.remoteJid || "");
        if (!jid || /@g\.us$|@broadcast$|^status@/.test(jid)) continue;
        var tx = textoEvo(d.message); if (!tx) continue;
        var numero = soNumero(jid); if (!numero) continue;
        var meu = !!key.fromMe, em = d.messageTimestamp ? +d.messageTimestamp * (String(d.messageTimestamp).length > 11 ? 1 : 1000) : Date.now();
        var conv = await convAberta(db, numero, inst);
        if (!conv) {
            if (meu) {
                /* Mensagem que saiu do número sem conversa aberta (ex.: cobrança automática): guarda numa conversa da IA */
                conv = await novaConv(db, { inst: inst, numero: numero, status: "ia" });
            } else conv = await novaConv(db, { inst: inst, numero: numero, nome: String(d.pushName || "").slice(0, 80), status: "ia" });
        }
        if (!meu) ultCli = conv;
        var md = midiaInicial(d, inst);
        var gid = await guardarMsg(db, conv, { ext: key.id ? inst + ":" + key.id : "", de: meu ? "ia" : "cliente", autor: meu ? "" : String(d.pushName || "").slice(0, 80), texto: tx.t, tipo: tx.tipo, em: em, nome: meu ? "" : String(d.pushName || "").slice(0, 80), midia: md });
        if (gid) {
            n++;
            if (md && md.st === "pendente" && typeof gid === "number") baixar.push({ id: gid, conv: conv.id, b64: d.message && typeof d.message.base64 === "string" ? d.message.base64 : (typeof d.base64 === "string" ? d.base64 : "") });
            /* 🔔 Cliente respondeu numa conversa esperando ou assumida: aviso no celular do Farley
               (no máximo 1 a cada 10 min por conversa; liga/desliga em /avisos/) */
            if (!meu && (conv.status === "aguardando" || conv.status === "humano")) avisos.push({ conv: conv, nome: String(d.pushName || conv.nome || "Cliente").slice(0, 60), t: tx.t });
        }
    }
    if (avisos.length) {
        var pz = Promise.resolve().then(async function () {
            var vistos = {};
            for (var k = 0; k < avisos.length; k++) {
                var a = avisos[k], ch = "avisos:zap:" + a.conv.id;
                if (vistos[ch] || (await env.DADOS.get(ch))) continue;
                vistos[ch] = 1;
                var r = await avisar(env, "whatsMsg", { title: "💬 " + a.nome + " respondeu", message: String(a.t || "").slice(0, 100),
                    tags: ["speech_balloon"], priority: 4, click: "https://azulmarinhoinfo.com.br/whatsapp/" });
                if (r && r.ok) await env.DADOS.put(ch, "1", { expirationTtl: 600 });
            }
        }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pz);
    }
    if (baixar.length) {
        var pm = Promise.resolve().then(async function () {
            for (var b = 0; b < baixar.length; b++) { try { await baixarMidia(env, db, cfg, baixar[b].id, baixar[b].conv, baixar[b].b64 || null); } catch (e) {} }
        }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pm);
    }
    var hum = !!(ultCli && (ultCli.status === "humano" || ultCli.status === "aguardando"));
    return json({ ok: true, guardadas: n, humano: hum, nao_responder: hum, status: ultCli ? ultCli.status : "" });
}
