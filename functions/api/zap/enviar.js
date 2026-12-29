/* =========================================================
   POST /api/zap/enviar  (FormData: id = conversa, arquivo, legenda?, voz? = "1" para áudio gravado na hora)
   📤 Manda foto, vídeo, documento ou áudio pela 💬 Central do WhatsApp (lib/zap-midia.js explica o caminho).
   Login do site, só quem vê a conversa (como "responder" em /api/conversas). Quem envia assume a conversa (a IA para).
   Só sai quando a pessoa aperta Enviar na tela; nada é mandado sozinho.
   ========================================================= */

import { conferirAcesso, json, nomeAdmin } from "../../../lib/acesso.js";
import { lerCfg, banco, novaConv, evento, guardarMsg, enviarEvo, agora } from "../../../lib/zap-central.js";
import { MAX_MIDIA_ZAP, paraB64, enviarMidiaEvo } from "../../../lib/zap-midia.js";
import { r2De, usoR2, somaUso, LIMITE_R2 } from "../../../lib/zap-campanhas.js";

var ROTULO = { foto: "📷 Foto", video: "🎬 Vídeo", audio: "🎤 Áudio", doc: "📄 " };

export async function onRequestPost(context) {
    try { return await tratar(context); }
    catch (e) { return json({ erro: "Não deu certo: " + String(e && e.message || e).slice(0, 200) }, 500); }
}

async function tratar(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var db = await banco(env);
    if (!db) return json({ erro: "O banco do WhatsApp (ZAPDB) não está ligado." }, 503);
    var r2 = r2De(env);
    if (!r2) return json({ erro: "O R2 FOTOS não está ligado ao site." }, 503);
    var ehAdmin = acesso.papel !== "operador", eu = ehAdmin ? "admin" : String(acesso.uid || ""), nome = String(acesso.nome || (ehAdmin ? nomeAdmin(env) : "Equipe")).slice(0, 40);
    var cfg = await lerCfg(env);

    var fd; try { fd = await request.formData(); } catch (e) { return json({ erro: "Arquivo não chegou." }, 400); }
    var arq = fd.get("arquivo"), legenda = String(fd.get("legenda") || "").trim().slice(0, 1000), voz = fd.get("voz") === "1";
    if (!arq || typeof arq === "string") return json({ erro: "Escolha um arquivo." }, 400);
    if (arq.size > MAX_MIDIA_ZAP) return json({ erro: "Arquivo grande demais: até 25 MB." }, 413);
    if (!arq.size) return json({ erro: "Arquivo vazio." }, 400);

    var c = await db.prepare("SELECT * FROM conversas WHERE id = ?1").bind(String(fd.get("id") || "")).first();
    if (!c) return json({ erro: "Conversa não encontrada." }, 404);
    if (c.status === "grupo" || /@g\.us$/.test(String(c.numero || ""))) return json({ erro: "👥 Conversa de grupo: na Central é só para ler." }, 400);
    if (!ehAdmin) {
        var f = cfg.filas.filter(function (x) { return x.id === (c.fila || "geral"); })[0];
        if (!f || f.quem.indexOf(eu) < 0) return json({ erro: "Essa conversa não é de uma fila sua." }, 403);
    }
    var outro = c.status === "humano" && c.agente && c.agente !== eu;
    if (outro && !ehAdmin) return json({ erro: "Outra pessoa está atendendo esta conversa." }, 409);

    var usado = await usoR2(env);
    if (usado + arq.size > LIMITE_R2) return json({ erro: "📦 O espaço de fotos do site (R2) está perto de 10 GB. Apague mídias antigas antes de enviar." }, 507);

    var mime = String(arq.type || "application/octet-stream").slice(0, 100), nomeArq = String(arq.name || "arquivo").replace(/[\r\n"\\/]/g, "").slice(0, 120);
    var bytes = new Uint8Array(await arq.arrayBuffer());
    var envio;
    try { envio = await enviarMidiaEvo(cfg, c.inst, c.numero, { b64: paraB64(bytes), mime: mime, nome: nomeArq, legenda: legenda, voz: voz }); }
    catch (e) { return json({ erro: e.message }, 502); }
    /* Áudio de voz não tem legenda no WhatsApp: o texto vai logo depois, como mensagem normal */
    var t2 = agora(), tipo = envio.tipo;
    if (c.status === "finalizada") { c = await novaConv(db, { inst: envio.inst, numero: c.numero, nome: c.nome, fila: c.fila, status: "humano", agente: eu }); await evento(db, c.id, "iniciou", nome, c.fila); }
    else if (c.status !== "humano" || c.agente !== eu) {
        await db.prepare("UPDATE conversas SET status = 'humano', agente = ?2, assumida_em = COALESCE(assumida_em, ?3) WHERE id = ?1").bind(c.id, eu, t2).run();
        await evento(db, c.id, outro ? "puxou" : "assumiu", nome, outro ? c.agente : "");
    }
    var k = "zap/" + c.id + "/env-" + t2.toString(36) + Math.random().toString(36).slice(2, 8);
    await r2.put(k, bytes, { httpMetadata: { contentType: mime } });
    await somaUso(env, bytes.byteLength);
    var md = { st: "ok", tipo: tipo, k: k, mime: mime, nome: nomeArq, tam: bytes.byteLength };
    var texto = (tipo === "doc" ? ROTULO.doc + nomeArq : ROTULO[tipo]) + (legenda && tipo !== "audio" ? ": " + legenda : "");
    var ext = envio.ext ? envio.inst + ":" + envio.ext : "";
    var gid = await guardarMsg(db, c, { ext: ext, de: "agente", autor: nome, texto: texto, tipo: tipo, em: t2, midia: md });
    if (!gid && envio.ext) {
        /* O Evolution já tinha devolvido a cópia pelo n8n (guardada como "IA / celular"): marca como desta pessoa, com o arquivo */
        await db.prepare("UPDATE mensagens SET de = 'agente', autor = ?2, midia = ?3, tipo = ?4 WHERE ext = ?1 OR ext LIKE ?5").bind(ext, nome, JSON.stringify(md), tipo, "%:" + envio.ext).run();
    }
    if (legenda && tipo === "audio") {
        try {
            var e2 = await enviarEvo(cfg, envio.inst, c.numero, legenda);
            await guardarMsg(db, c, { ext: e2.ext ? e2.inst + ":" + e2.ext : "", de: "agente", autor: nome, texto: legenda, em: agora() });
        } catch (e) {}
    }
    await db.prepare("UPDATE conversas SET primeira_resp = COALESCE(primeira_resp, ?2), nao_lidas = 0 WHERE id = ?1").bind(c.id, t2).run();
    return json({ ok: true, id: c.id, tipo: tipo });
}
