/* =========================================================
   POST /api/zap/entrada?k=<chave de entrada> — o Evolution (VPS) entrega aqui cada mensagem do WhatsApp
   (webhook, evento "messages.upsert"). lib/zap-central.js explica tudo.
   Desde 25/dez/2026 quem chama é o n8n (H4): o webhook do Evolution continua indo ao n8n, que repassa uma cópia aqui.
   A chave fica em 💬 Central do WhatsApp › ⚙ Gestão › Conexão (KV whats:central.entrada), nunca no GitHub.
   Guarda no banco D1 (ZAPDB):
     mensagem do cliente (fromMe = false)         → de "cliente"; abre a conversa se não houver uma aberta
     mensagem do próprio número (fromMe = true)   → de "ia" (a IA pelo n8n, ou alguém digitando no celular);
                                                    a que o site mandou já está guardada (mesmo id) e não repete
   Status (stories) são ignorados. Responde sempre 200 rápido (o Evolution não precisa tentar de novo).
   🙋 A resposta diz ao n8n se o H4 pode responder (26/dez/2026): { humano, nao_responder } da conversa da última
   mensagem do cliente: true = uma pessoa está atendendo pela Central (ou o cliente espera uma) → o H4 fica quieto.
   Número com ou sem o 9 cai na mesma conversa (lib/zap-central.js variantes).
   📎 Foto, vídeo, áudio, documento e figurinha (26/dez/2026): depois de responder, baixa o arquivo do Evolution e guarda
   no R2 FOTOS (lib/zap-midia.js). Se o corpo já trouxer a mídia (message.base64), usa direto.
   📝 Áudio (28/dez/2026): logo depois de guardar, transcreve com o Gemini grátis (lib/zap-midia.js transcreverAudio).
   🎉 Bob (28/dez/2026, lib/zap-eventos.js): mensagem que chega na instância do Bob (azulmarinho-eventos; o n8n do Bob manda
   "instance" no corpo ou ?inst= no endereço) só entra se o número recebeu disparo do Bob de um evento ainda valendo;
   entra na fila 🎉 Eventos aguardando uma pessoa. O resto do Bob não é guardado.
   🚫 Exceções (29/dez/2026, lib/zap-excecoes.js): se a última mensagem do cliente veio de um número da lista de exceções,
   a resposta traz excecao { modo, nome, prompt } e nao_responder = true (salvo o modo "prompt" para este robô).
   No modo "avisar" o Farley recebe o aviso no celular daqui (no máximo 1 a cada 10 min por número).
   👥 Grupos (29/dez/2026): antes eram descartados; agora ficam guardados numa conversa do grupo (numero = id do grupo
   "...@g.us", status "grupo"), só para ler na Central (só o Farley vê). Nada de resposta automática: com mensagem de grupo
   a resposta traz grupo = true e nao_responder = true. Não avisa no celular, não passa pelas exceções nem pelo filtro do Bob,
   e a mídia só baixa quando alguém abre a conversa (o R2 não enche com grupos). O nome do grupo vem do Evolution.
   🧭 Dono do grupo (29/dez/2026, lib/zap-grupos.js): só grupo marcado 💼 H4 ou 🎉 Bob em ⚙ Gestão › 👥 Grupos é guardado;
   🚫 Não mexer (o padrão, também para grupo que ainda não foi buscado) é ignorado. A resposta traz grupo_robo.
   ========================================================= */

import { pausado } from "../../../lib/pausa-geral.js";
import { respostaDeCobranca } from "../../../lib/assinaturas-cobranca.js";
import { json } from "../../../lib/acesso.js";
import { avisar } from "../../../lib/avisos.js";
import { lerCfg, banco, convAberta, novaConv, guardarMsg, textoEvo, soNumero, chaveConfere, evento, jidGrupo, nomeGrupoEvo } from "../../../lib/zap-central.js";
import { midiaInicial, baixarMidia, transcreverAudio } from "../../../lib/zap-midia.js";
import { ehInstBob, numerosDoBob, resumoEvento, FILA_EVENTOS } from "../../../lib/zap-eventos.js";
import { lerExcecoes, acharExcecao, decisao } from "../../../lib/zap-excecoes.js";
import { lerGrupos, donoDe } from "../../../lib/zap-grupos.js";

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
    var inst = String(corpo.instance || corpo.instanceName || url.searchParams.get("inst") || "").slice(0, 60) || String((cfg.evo && cfg.evo.insts || [])[0] || "");
    var bob = ehInstBob(cfg, inst), doBob = null, ignoradasBob = 0;
    var lista = Array.isArray(corpo.data) ? corpo.data : corpo.data && Array.isArray(corpo.data.messages) ? corpo.data.messages : [corpo.data || {}];
    var ultCliTx = "", ultCliNome = "";
    var n = 0, avisos = [], baixar = [], ultCli = null, EXC = null, ultExc = null, ultGrupo = false, gruposNovos = [], GRP = null, donoG = "", ignG = 0;
    for (var i = 0; i < lista.length && i < 20; i++) {
        var d = lista[i] || {}, key = d.key || {}, jid = String(key.remoteJid || "");
        if (!jid || /@broadcast$|^status@/.test(jid)) continue;
        var tx = textoEvo(d.message); if (!tx) continue;
        /* 👥 Grupo: guarda para ler na Central e segue (nada de resposta automática, aviso, exceção ou filtro do Bob) */
        var gj = jidGrupo(jid);
        if (/@g\.us$/.test(jid)) {
            if (!gj) continue;
            if (!GRP) { try { GRP = await lerGrupos(env); } catch (e) { GRP = { grupos: {} }; } }
            var dg = donoDe(GRP, gj);
            if (!key.fromMe) { ultGrupo = true; donoG = dg; }
            /* 🚫 Não mexer: nem guarda */
            if (dg === "nao") { ignG++; continue; }
            var emG = d.messageTimestamp ? +d.messageTimestamp * (String(d.messageTimestamp).length > 11 ? 1 : 1000) : Date.now();
            var cg = await convAberta(db, gj, inst);
            if (!cg) { cg = await novaConv(db, { inst: inst, numero: gj, nome: "", status: "grupo" }); gruposNovos.push(cg); }
            var quem = String(d.pushName || "").slice(0, 80) || String(key.participant || "").split("@")[0].slice(-4);
            var mdG = midiaInicial(d, inst);
            if (await guardarMsg(db, cg, { ext: key.id ? inst + ":" + key.id : "", de: key.fromMe ? "ia" : "cliente", autor: key.fromMe ? "" : quem, texto: tx.t, tipo: tx.tipo, em: emG, midia: mdG })) n++;
            continue;
        }
        if (!key.fromMe) ultGrupo = false;
        var numero = soNumero(jid); if (!numero) continue;
        var meu = !!key.fromMe, em = d.messageTimestamp ? +d.messageTimestamp * (String(d.messageTimestamp).length > 11 ? 1 : 1000) : Date.now();
        /* 🚫 Exceção: vale a da última mensagem do cliente (antes do filtro do Bob, para avisar mesmo sem disparo) */
        if (!meu) {
            if (!EXC) { try { EXC = await lerExcecoes(env); } catch (e) { EXC = []; } }
            var exc = acharExcecao(EXC, numero);
            ultExc = exc ? { ex: exc, numero: numero, nome: String(d.pushName || "").slice(0, 60), t: tx.t } : null;
        }
        var conv = await convAberta(db, numero, inst);
        if (bob && !conv) {
            /* 🎉 Bob: só entra quem recebeu disparo de evento; a mensagem que o próprio Bob mandou só fica se a conversa já existe */
            if (meu) { ignoradasBob++; continue; }
            if (!doBob) doBob = await numerosDoBob(env.DADOS);
            var info = doBob[numero];
            if (!info) { ignoradasBob++; continue; }
            conv = await novaConv(db, { inst: inst, numero: numero, nome: String(d.pushName || info.nome || "").slice(0, 80), fila: FILA_EVENTOS, status: "aguardando" });
            try { await db.prepare("UPDATE conversas SET resumo = ?2 WHERE id = ?1").bind(conv.id, resumoEvento(info)).run(); } catch (e) {}
            await evento(db, conv.id, "fila", "Bob", FILA_EVENTOS);
        }
        /* 🎉 Conversa do Bob que voltou para "ia" (24 h sem resposta): o Bob não atende, então volta a esperar uma pessoa */
        if (bob && conv && conv.inst === inst && conv.status === "ia" && !meu) {
            await db.prepare("UPDATE conversas SET status = 'aguardando', fila = CASE WHEN fila = '' OR fila IS NULL THEN ?2 ELSE fila END, aguardando_desde = ?3, atualizada = ?3 WHERE id = ?1").bind(conv.id, FILA_EVENTOS, Date.now()).run();
            conv.status = "aguardando";
        }
        if (!conv) {
            if (meu) {
                /* Mensagem que saiu do número sem conversa aberta (ex.: cobrança automática): guarda numa conversa da IA */
                conv = await novaConv(db, { inst: inst, numero: numero, status: "ia" });
            } else conv = await novaConv(db, { inst: inst, numero: numero, nome: String(d.pushName || "").slice(0, 80), status: "ia" });
        }
        if (!meu) { ultCli = conv; ultCliTx = tx.t; ultCliNome = String(d.pushName || conv.nome || "").slice(0, 60); }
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
    if (ultExc && ultExc.ex.modo === "avisar") {
        var pe = Promise.resolve().then(async function () {
            var ch = "avisos:zapexc:" + ultExc.ex.numero;
            if (await env.DADOS.get(ch)) return;
            var r = await avisar(env, "whatsExcecao", { title: "🚫 " + (ultExc.ex.nome || ultExc.nome || ultExc.numero) + " mandou mensagem" + (bob ? " (Bob)" : " (H4)"),
                message: String(ultExc.t || "").slice(0, 100), tags: ["no_entry_sign"], priority: 3 });
            if (r && r.ok) await env.DADOS.put(ch, "1", { expirationTtl: 600 });
        }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pe);
    }
    /* 👥 Grupo novo: busca o nome no Evolution (só leitura) */
    if (gruposNovos.length) {
        var pg = Promise.resolve().then(async function () {
            for (var g = 0; g < gruposNovos.length && g < 5; g++) { try {
                var nm = await nomeGrupoEvo(cfg, gruposNovos[g].inst, gruposNovos[g].numero);
                if (nm) await db.prepare("UPDATE conversas SET nome = ?2 WHERE id = ?1 AND (nome = '' OR nome IS NULL)").bind(gruposNovos[g].id, nm).run();
            } catch (e) {} }
        }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pg);
    }
    if (baixar.length) {
        var pm = Promise.resolve().then(async function () {
            for (var b = 0; b < baixar.length; b++) { try {
                var mb = await baixarMidia(env, db, cfg, baixar[b].id, baixar[b].conv, baixar[b].b64 || null);
                /* 📝 áudio: já transcreve (lib/zap-midia.js transcreverAudio); se não der tempo, a tela pede ao abrir */
                if (mb && mb.st === "ok" && mb.tipo === "audio") await transcreverAudio(env, db, cfg, baixar[b].id, false);
            } catch (e) {} }
        }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pm);
    }
    /* 💰 30/dez/2026: cliente respondeu a uma cobrança de assinatura (lib/assinaturas-cobranca.js): vai para o Painel esperando
       o Farley (o robô de IA não responde), vira tarefa na agenda e avisa no celular */
    var pausaG = await pausado(env);   /* ⏸️ pausa geral: a mensagem fica guardada, mas ninguém responde sozinho */
    if (ultCli && ultCli.status !== "humano" && ultCli.status !== "aguardando" && !bob && !pausaG) {
        try { await respostaDeCobranca(env, db, ultCli, ultCliNome, ultCliTx); } catch (eC) {}
    }
    var hum = !!(ultCli && (ultCli.status === "humano" || ultCli.status === "aguardando"));
    var dx = ultExc ? decisao(ultExc.ex, bob ? "bob" : "h4") : null;
    return json({ ok: true, guardadas: n, humano: hum, bob: bob || undefined, ignoradas: (ignoradasBob + ignG) || undefined, grupo: ultGrupo || undefined, grupo_robo: ultGrupo ? donoG : undefined,
        nao_responder: pausaG || ultGrupo || hum || !!(dx && dx.nao_responder), status: ultGrupo ? "grupo" : ultCli ? ultCli.status : "",
        excecao: dx ? { modo: dx.modo, nome: dx.nome, prompt: dx.prompt, nao_responder: dx.nao_responder } : undefined });
}
