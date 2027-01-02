/* =========================================================
   /api/assinaturas-cob — 💰🤖 cobrança automática e 📣 divulgação das assinaturas (lib/assinaturas-cobranca.js)
   Só o Farley. Fica numa chave separada (KV "assinaturas:cob"): não briga com o 💾 salvar da página.
     GET                                   { cfg, serv: { sid: cfg com padrões }, previa, log, autov, robos, h4, vagas }
     POST { acao: "serv", sid, cfg }       grava a configuração de uma assinatura (robô cobra, grupo/particular, depois do 15…)
     POST { acao: "modo", modo: "desligado"|"teste"|"ligado", confirma }   🧪 teste = só para o número do Farley; ligado pede LIGAR
     POST { acao: "cfg", autoVinc, resumo, semanal, avisoZap }   opções gerais
     POST { acao: "div", ligar, confirma: "LIGAR" }               chave geral da divulgação automática (começa desligada)
     POST { acao: "status", sid, texto, robo: "h4"|"bob" }        📲 posta AGORA no status do WhatsApp do robô (clique dele)
     POST { acao: "rodar", simular }                              roda a rodada agora (simular: só conta, não manda)
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados } from "../../lib/assinaturas.js";
import { estadoRobos } from "../../lib/assinaturas-robos.js";
import { CH_JCFG, configJarvis } from "../../lib/zap-jarvis.js";
import { lerJSON, agoraBR } from "../../lib/zap.js";
import { lerCfg } from "../../lib/zap-central.js";
import { instDoRobo } from "../../lib/zap-grupos.js";
import { lerDados as lerAgenda, gravar as gravarAg, CH_DADOS as CH_AG } from "../../lib/agenda.js";
import { porLicencaS, textosPadrao, limparTextos, NOME_TIPO, sincronizarTarefaSky, ehSky, lerCob, gravarCob, cfgServ, limparCfgServ, previa, hojeBR, vagasDe, textoDiv, postarStatus, rodarCobAssin, dentroHorario } from "../../lib/assinaturas-cobranca.js";

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var as = await lerDados(env), cob = await lerCob(env), hoje = hojeBR();

    async function estado() {
        var cj = configJarvis(await lerJSON(env.DADOS, CH_JCFG, null)), serv = {}, vagas = {}, textos = {}, porEmail = {};
        ((as && as.servicos) || []).forEach(function (s) {
            serv[s.id] = cfgServ(s, cob.serv[s.id]); vagas[s.id] = vagasDe(as, s); porEmail[s.id] = porLicencaS(s);
            if (vagas[s.id] > 0) textos[s.id] = textoDiv(as, s, vagas[s.id], (cob.est.div[s.id] || {}).i || 0);
        });
        return { ok: true, cfg: { modo: cob.cfg.modo, modoEm: cob.cfg.modoEm || "", numeroTeste: "31 99964-6857", autoVinc: cob.cfg.autoVinc !== false, resumo: cob.cfg.resumo !== false, semanal: cob.cfg.semanal !== false, avisoZap: cob.cfg.avisoZap === true, div: cob.cfg.div, textos: cob.cfg.textos || {} },
            padroes: textosPadrao(), nomesTipo: NOME_TIPO,
            serv: serv, vagas: vagas, porEmail: porEmail, textosDiv: textos, previa: as ? previa(as, cob, hoje, 45) : { itens: [], resumos: [] },
            log: cob.est.log.slice(-60).reverse(), autov: cob.est.autov.slice(-30).reverse(), div: cob.est.div, ultima: cob.est.ultima || 0, res: cob.est.res || null,
            robos: await estadoRobos(env), h4: { modo: cj.modo, dias: cj.dias, de: cj.de, ate: cj.ate, agora: dentroHorario(cj) } };
    }
    if (request.method === "GET") {
        /* 📡 tarefa da Sky/Sky+ com os passos (uma vez por assinatura; apagou, não volta) */
        if (as && (as.servicos || []).some(function (x) { return ehSky(x) && !(cob.est.skyT || {})[x.id]; })) {
            try { var dG = await lerAgenda(env); if (sincronizarTarefaSky(dG, as, cob, hoje)) { await gravarAg(env, CH_AG, dG); await gravarCob(env, cob); } } catch (e) {}
        }
        return json(await estado());
    }
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo = {}; try { corpo = await request.json(); } catch (e) {}
    var acao = String(corpo.acao || "");

    if (acao === "serv") {
        var s = as && (as.servicos || []).filter(function (x) { return x.id === String(corpo.sid || ""); })[0];
        if (!s) return json({ erro: "Assinatura não encontrada." }, 404);
        cob.serv[s.id] = limparCfgServ(corpo.cfg || {});
        /* 📡 Sky/Sky+: a tarefa com os passos já aparece na agenda */
        if (ehSky(s)) { try { var dA = await lerAgenda(env); if (sincronizarTarefaSky(dA, as, cob, hoje)) await gravarAg(env, CH_AG, dA); } catch (e) {} }
        await gravarCob(env, cob);
        return json(await estado());
    }
    if (acao === "cfg") {
        ["autoVinc", "resumo", "semanal", "avisoZap"].forEach(function (k) { if (typeof corpo[k] === "boolean") cob.cfg[k] = corpo[k]; });
        await gravarCob(env, cob);
        return json(await estado());
    }
    if (acao === "modo") {
        var md = String(corpo.modo || "");
        if (["desligado", "teste", "ligado"].indexOf(md) < 0) return json({ erro: "Escolha desligado, teste ou ligado." }, 400);
        if (md === "ligado" && String(corpo.confirma || "").trim().toUpperCase() !== "LIGAR") return json({ erro: "Para cobrar de verdade, escreva LIGAR." }, 400);
        cob.cfg.modo = md; cob.cfg.modoEm = agoraBR();
        await gravarCob(env, cob);
        return json(await estado());
    }
    if (acao === "div") {
        if (corpo.ligar === true && String(corpo.confirma || "").trim().toUpperCase() !== "LIGAR") return json({ erro: "Para ligar, escreva LIGAR." }, 400);
        cob.cfg.div = { ligado: corpo.ligar === true, em: corpo.ligar === true ? agoraBR() : "" };
        await gravarCob(env, cob);
        return json(await estado());
    }
    if (acao === "status") {
        var s2 = as && (as.servicos || []).filter(function (x) { return x.id === String(corpo.sid || ""); })[0];
        if (!s2) return json({ erro: "Assinatura não encontrada." }, 404);
        var texto = String(corpo.texto || "").replace(/\r/g, "").trim().slice(0, 700);
        if (!texto) return json({ erro: "Escreva o texto do status." }, 400);
        var robo = corpo.robo === "bob" ? "bob" : "h4";
        try {
            var zc = await lerCfg(env), ir = instDoRobo(zc, robo);
            if (!ir) return json({ erro: "Falta o número do " + (robo === "bob" ? "Bob" : "H4") + " em WhatsApp › ⚙ Gestão › 🔌 Conexão." }, 400);
            await postarStatus(zc, ir.inst, texto, corpo.cor);
        } catch (e) { return json({ erro: String(e && e.message || e).slice(0, 200) }, 502); }
        cob.est.log.push({ em: Date.now(), sid: s2.id, tipo: "status", robos: robo, manual: true });
        await gravarCob(env, cob);
        return json({ ok: true, robo: robo });
    }
    /* ✏️ textos dele para os passos (vale para todas as assinaturas; vazio = volta o padrão) */
    if (acao === "textos") {
        cob.cfg.textos = limparTextos(corpo.textos);
        await gravarCob(env, cob);
        return json(await estado());
    }
    /* ✨ a IA (Gemini) reescreve um texto de cobrança do jeito que ele pedir; só devolve a sugestão, não grava */
    if (acao === "iaTexto") {
        var base = String(corpo.texto || "").slice(0, 900), pedido = String(corpo.pedido || "").slice(0, 400);
        if (!env.GEMINI_API_KEY) return json({ erro: "A IA (Gemini) não está ligada no site." }, 400);
        var prompt = corpo.tipo === "post" ? "Você escreve posts curtos para o status do WhatsApp de uma pequena empresa (Azul Marinho) que divide assinaturas de streaming com clientes.\n" +
            "Reescreva o post abaixo em português do Brasil, atraente e curto (até 6 linhas), com alguns emojis. Não invente preços, datas ou número de vagas: use só o que está no texto. " +
            (pedido ? "Pedido do dono: " + pedido + ". " : "") + "Responda só com JSON: {\"texto\": \"...\"}\n\nPost:\n" + base :
            "Você escreve mensagens curtas de WhatsApp para uma pequena empresa (Azul Marinho) que divide assinaturas de streaming com clientes.\n" +
            "Reescreva a mensagem abaixo em português do Brasil, educada, clara e curta, com no máximo 2 emojis. " + (corpo.alvo === "grupo" ? "Ela vai NUM GRUPO: nunca cite nomes nem valores de ninguém. " : "Ela vai no particular para uma pessoa. ") +
            "Mantenha exatamente as marcas entre chaves que aparecem ({nome}, {servico}, {valor}, {venc}, {pix}, {ano}) e não invente datas, valores ou dados. " +
            (pedido ? "Pedido do dono: " + pedido + ". " : "") + "Responda só com JSON: {\"texto\": \"...\"}\n\nMensagem:\n" + base;
        var modelos = [env.GEMINI_MODEL || "gemini-3.5-flash"]; if (modelos[0] !== "gemini-3.5-flash-lite") modelos.push("gemini-3.5-flash-lite");
        var aviso = "";
        for (var mi = 0; mi < modelos.length; mi++) {
            try {
                var rg = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modelos[mi] + ":generateContent", {
                    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
                    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 1024, responseMimeType: "application/json" } }) });
                var dg = await rg.json().catch(function () { return {}; });
                if (!rg.ok) { aviso = rg.status === 429 ? "A IA grátis do Google recebeu muitos pedidos; espere um minuto." : "A IA não respondeu agora."; continue; }
                var tx = ((((dg.candidates || [])[0] || {}).content || {}).parts || []).map(function (q) { return q.text || ""; }).join("");
                var jg = {}; try { jg = JSON.parse(tx.replace(/^```json|```$/g, "").trim()); } catch (e) {}
                if (jg.texto) return json({ ok: true, texto: String(jg.texto).slice(0, 900) });
            } catch (e) { aviso = "A IA demorou para responder."; }
        }
        return json({ erro: aviso || "A IA não respondeu agora." }, 502);
    }
    if (acao === "rodar") {
        var r = await rodarCobAssin(env, { simular: corpo.simular !== false });
        cob = await lerCob(env);
        return json(Object.assign(await estado(), { rodada: r }));
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
