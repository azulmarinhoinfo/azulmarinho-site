/* =========================================================
   /api/campanhas — 📣 Campanhas do WhatsApp (só o administrador; lib/zap-campanhas.js explica tudo)
     GET                       { ligado, r2, modos, testes, campanhas:[...com contagem], cobranca, uso }
     GET ?v=contatos           contatos do cadastro único + clientes: [ { nome, tel, de, segs } ]
     GET ?v=itens&id=<id>      quem está na campanha e como ficou (últimos 500)
     POST ?acao=midia          corpo = o arquivo (foto JPG/PNG/WebP até 5 MB, vídeo MP4 ou PDF até 16 MB), cabeçalho x-nome
     POST { acao, ... }
       "salvar"    { id?, titulo, agente: sexta|jarvis, textos:[1 a 5], midia: id|null, publico: todos|lista, lista:[{nome,tel}], de, ate }
       "disparar"  { id, confirmar: true }   monta a fila (quem já está não entra de novo) e começa
       "pausar" | "retomar" | "apagar"  { id }
       "teste"     { id }                    uma mensagem só para o número de teste do agente, com "TESTE" no começo
       "cobranca"  { ligada, modo: manual|auto, etapas:[{id, textos}], confirmar }   (ligar pede confirmar: true)
       "cobranca-disparar" { etapa: d5|d10, confirmar: true }   monta agora a etapa para quem ainda deve
       "midia-apagar" { id }
   NADA é enviado aqui: a fila só anda quando o n8n chama /api/zap/proximo e o agente está ✅ Ligado.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerContatos } from "../../lib/contatos.js";
import { lerClientes } from "../../lib/clientes.js";
import { chaveTel } from "../../lib/contatos.js";
import { agoraBR } from "../../lib/zap.js";
import { COBRANCAS_H4 } from "../../lib/zap-jarvis.js";
import { textoDe } from "../../lib/zap-avulsa.js";
import { bancoC, novoIdC, limparTextos, limparLista, linhaParaPagina, horaOk, montarItens, garantirCobranca, COBRANCA_ID, limparCobranca,
    devedoresPorTel, montarRodada, etapaDeHoje, textoCobranca, numeroTesteDe, modoDe, r2De, usoR2, somaUso, tipoMidia,
    LIMITE_R2, LIMITE_KV, MAX_MIDIA, ID_CAMP, AGENTES_C, midiasDe } from "../../lib/zap-campanhas.js";

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function js(t, p) { try { var v = JSON.parse(t || "null"); return v == null ? p : v; } catch (e) { return p; } }

async function todosContatos(env) {
    var r = [], cs = (await lerContatos(env.DADOS)) || [], cl = (await lerClientes(env)).lista || [];
    cs.forEach(function (c) { r.push({ nome: c.nome || "", tel: c.tel || "", de: "contatos", segs: [] }); });
    cl.forEach(function (c) { if (c && c.tel && c.wa !== false) r.push({ nome: c.nome || "", tel: c.tel, de: "clientes", segs: Array.isArray(c.segs) ? c.segs : (c.seg ? [c.seg] : []) }); });
    /* Mesmo telefone nos dois: fica um só (junta os segmentos) */
    var por = {}, out = [];
    r.forEach(function (c) {
        var k = chaveTel(c.tel); if (!k) return;
        if (por[k]) { por[k].segs = por[k].segs.concat(c.segs).filter(function (x, i, a) { return a.indexOf(x) === i; }); if (c.de === "clientes") por[k].de = "clientes"; return; }
        por[k] = c; out.push(c);
    });
    return out.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
}

async function contagem(db) {
    var r = {}, l = (await db.prepare("SELECT camp, status, COUNT(*) AS n FROM camp_itens WHERE rodada NOT LIKE 't%' GROUP BY camp, status").all()).results || [];
    l.forEach(function (x) { (r[x.camp] = r[x.camp] || {})[x.status] = x.n; });
    return r;
}

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 As campanhas são só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var db = await bancoC(env);

    if (request.method === "GET") {
        var v = url.searchParams.get("v") || "";
        if (v === "contatos") return json({ contatos: await todosContatos(env) });
        if (!db) return json({ ligado: false, campanhas: [] });
        if (v === "itens") {
            var id = String(url.searchParams.get("id") || "");
            var its = (await db.prepare("SELECT rodada, k, nome, numero, status, enviado, falhas, erro FROM camp_itens WHERE camp = ?1 ORDER BY rodada DESC, ordem LIMIT 500").bind(id).all()).results || [];
            return json({ itens: its });
        }
        await garantirCobranca(db);
        var camps = (await db.prepare("SELECT * FROM camp ORDER BY criada DESC").all()).results || [];
        var cont = await contagem(db), lista = [], cob = null;
        camps.forEach(function (c) {
            var o = linhaParaPagina(c); o.conta = cont[c.id] || {};
            if (o.status === "disparando" && !o.conta.fila && !o.conta.entregue && c.tipo !== "cobranca") o.status = "concluida";
            if (c.tipo === "cobranca") cob = o; else lista.push(o);
        });
        if (cob) {
            cob.cobranca = limparCobranca(cob.cobranca);
            try { var dv = await devedoresPorTel(env); cob.devedores = Object.keys(dv.por).length; cob.semTel = dv.semTel; } catch (e) { cob.devedores = null; }
            var et = etapaDeHoje(cob.cobranca, agoraBR().slice(0, 10)); cob.etapaHoje = et ? et.id : "";
            cob.rodadas = (await db.prepare("SELECT rodada, status, COUNT(*) AS n FROM camp_itens WHERE camp = ?1 AND rodada NOT LIKE 't%' GROUP BY rodada, status ORDER BY rodada DESC LIMIT 60").bind(COBRANCA_ID).all()).results || [];
        }
        var uso = { r2: !!r2De(env), limiteR2: LIMITE_R2, limiteKV: LIMITE_KV };
        try { if (uso.r2) uso.r2Bytes = await usoR2(env, false, context.waitUntil ? function (p) { context.waitUntil(p); } : null); } catch (e) {}
        var kvb = await db.prepare("SELECT COALESCE(SUM(bytes),0) AS b FROM camp_midia WHERE onde = 'kv'").first(); uso.kvBytes = (kvb && kvb.b) || 0;
        return json({ ligado: true, agentes: AGENTES_C, modos: { sexta: await modoDe(env, "sexta"), jarvis: await modoDe(env, "jarvis") },
            testes: { sexta: !!(await numeroTesteDe(env, "sexta")), jarvis: !!(await numeroTesteDe(env, "jarvis")) }, campanhas: lista, cobranca: cob, uso: uso, agora: agoraBR() });
    }

    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    if (!db) return json({ erro: "O banco do WhatsApp (D1 ZAPDB) não está ligado ao projeto." }, 503);

    /* 📎 Mídia (foto, vídeo ou PDF) */
    if (url.searchParams.get("acao") === "midia") {
        var mime = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase(), tipo = tipoMidia(mime);
        if (!tipo) return json({ erro: "Dá para mandar foto (JPG, PNG ou WebP), vídeo MP4 ou PDF." }, 400);
        var b = await request.arrayBuffer();
        if (!b.byteLength) return json({ erro: "O arquivo chegou vazio. Tente de novo." }, 400);
        if (b.byteLength > MAX_MIDIA[tipo]) return json({ erro: "Arquivo grande demais para o WhatsApp (" + (tipo === "image" ? "foto até 5 MB" : "até 16 MB") + ")." }, 413);
        var nome = ""; try { nome = decodeURIComponent(request.headers.get("x-nome") || ""); } catch (e) {}
        nome = linha(nome, 80).replace(/[^\p{L}\p{N} ._()-]/gu, "") || "arquivo";
        var mid = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
        var r2 = r2De(env), onde;
        if (r2) {
            var usado = await usoR2(env, true);
            if (usado + b.byteLength > LIMITE_R2) return json({ erro: "📦 O espaço de fotos (R2) chegou perto de 10 GB (" + (usado / 1073741824).toFixed(2) + " GB). Apague mídias antigas antes de enviar outra." }, 507);
            await r2.put("campanhas/" + mid, b, { httpMetadata: { contentType: mime } });
            await somaUso(env, b.byteLength);
            onde = "r2";
        } else {
            var kvb2 = await db.prepare("SELECT COALESCE(SUM(bytes),0) AS b FROM camp_midia WHERE onde = 'kv'").first();
            if (((kvb2 && kvb2.b) || 0) + b.byteLength > LIMITE_KV) return json({ erro: "📦 As mídias das campanhas chegaram a 200 MB. Apague alguma antes de enviar outra." }, 507);
            await env.DADOS.put("cmidia:" + mid, b, { metadata: { tipo: mime } });
            onde = "kv";
        }
        var m = { id: mid, nome: nome, tipo: tipo, mime: mime, bytes: b.byteLength };
        await db.prepare("INSERT INTO camp_midia (id, nome, tipo, mime, bytes, onde, criada) VALUES (?1,?2,?3,?4,?5,?6,?7)").bind(mid, nome, tipo, mime, b.byteLength, onde, Date.now()).run();
        return json({ ok: true, midia: m });
    }

    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    var acao = corpo && corpo.acao, t = Date.now();

    if (acao === "midia-apagar") return json({ ok: await apagarMidia(env, db, String(corpo.id || ""), "") });
    /* ✨ A IA (Gemini) cria as 5 versões da mensagem a partir da instrução dele. Só devolve para a tela; não grava nem envia. */
    if (acao === "ia") return json.apply(null, await criarComIA(env, corpo));

    if (!COBRANCAS_H4 && (acao === "cobranca-disparar" || (acao === "cobranca" && corpo.ligada === true)))
        return json({ erro: "💰 As cobranças de pagamento estão desligadas no H4 por enquanto (fora da fila dele)." }, 400);
    if (acao === "cobranca" || acao === "cobranca-disparar") {
        await garantirCobranca(db);
        var row = await db.prepare("SELECT * FROM camp WHERE id = ?1").bind(COBRANCA_ID).first();
        var atual = limparCobranca(js(row.cobranca, null));
        if (acao === "cobranca") {
            var nova = limparCobranca(Object.assign({}, atual, { ligada: corpo.ligada === undefined ? atual.ligada : corpo.ligada === true, modo: corpo.modo || atual.modo, etapas: corpo.etapas || atual.etapas, ligadaEm: atual.ligadaEm }));
            if (nova.ligada && !atual.ligada && corpo.confirmar !== true) return json({ erro: "Para ligar, confirme na página." }, 400);
            var st = nova.ligada ? row.status : "pausada";
            await db.prepare("UPDATE camp SET cobranca = ?2, status = ?3, de = ?4, ate = ?5, atualizada = ?6 WHERE id = ?1")
                .bind(COBRANCA_ID, JSON.stringify(nova), st, horaOk(corpo.de, row.de || "09:00"), horaOk(corpo.ate, row.ate || "18:00"), t).run();
            return json({ ok: true, cobranca: nova });
        }
        if (!atual.ligada) return json({ erro: "Ligue a campanha de cobrança primeiro." }, 400);
        if (corpo.confirmar !== true) return json({ erro: "Confirme na página." }, 400);
        var et = atual.etapas.filter(function (e) { return e.id === corpo.etapa; })[0];
        if (!et) return json({ erro: "Etapa inválida." }, 400);
        var r = await montarRodada(env, db, et, agoraBR().slice(0, 7));
        return json({ ok: true, rodada: r });
    }

    if (acao === "salvar") {
        var id = String(corpo.id || "");
        var antes = id ? await db.prepare("SELECT * FROM camp WHERE id = ?1").bind(id).first() : null;
        if (id && (!antes || antes.tipo === "cobranca")) return json({ erro: "Essa campanha não existe mais." }, 404);
        var textos = limparTextos(corpo.textos);
        if (!textos.length) return json({ erro: "Escreva a mensagem." }, 400);
        var agente = corpo.agente === "jarvis" ? "jarvis" : "sexta";
        var publico = corpo.publico === "todos" ? "todos" : "lista";
        /* 💬 Grupos do WhatsApp (02/jan/2027) ficam na lista também no "todos" */
        var lista = limparLista(corpo.lista).filter(function (x) { return publico === "lista" || x.grupo; });
        if (publico === "lista" && !lista.length) return json({ erro: "Escolha ou importe pelo menos um contato com WhatsApp (ou um grupo)." }, 400);
        /* 📎 Até 5 mídias: cada pessoa recebe uma, sorteada */
        var ids = (Array.isArray(corpo.midias) ? corpo.midias : corpo.midia ? [corpo.midia] : []).map(String).filter(function (x, i, a) { return /^[a-f0-9]{32}$/.test(x) && a.indexOf(x) === i; }).slice(0, 5);
        var ms = [];
        for (var mi2 = 0; mi2 < ids.length; mi2++) {
            var mm = await db.prepare("SELECT id, nome, tipo, mime, bytes FROM camp_midia WHERE id = ?1").bind(ids[mi2]).first();
            if (mm) ms.push(mm);
        }
        var midia = ms.length > 1 ? ms : ms[0] || null;
        var tit = linha(corpo.titulo, 80) || "Campanha de " + agoraBR().slice(8, 10) + "/" + agoraBR().slice(5, 7);
        var de = horaOk(corpo.de, "08:00"), ate = horaOk(corpo.ate, "20:30");
        if (!antes) {
            id = novoIdC();
            await db.prepare("INSERT INTO camp (id, titulo, agente, tipo, status, textos, midia, publico, lista, de, ate, cobranca, criada, atualizada) VALUES (?1,?2,?3,'manual','rascunho',?4,?5,?6,?7,?8,?9,'null',?10,?10)")
                .bind(id, tit, agente, JSON.stringify(textos), JSON.stringify(midia), publico, JSON.stringify(lista), de, ate, t).run();
        } else {
            var velhas = midiasDe(antes.midia);
            await db.prepare("UPDATE camp SET titulo = ?2, agente = ?3, textos = ?4, midia = ?5, publico = ?6, lista = ?7, de = ?8, ate = ?9, atualizada = ?10 WHERE id = ?1")
                .bind(id, tit, agente, JSON.stringify(textos), JSON.stringify(midia), publico, JSON.stringify(lista), de, ate, t).run();
            /* Quem ainda não recebeu fica com o texto novo */
            var pend = (await db.prepare("SELECT rodada, k, nome, msg FROM camp_itens WHERE camp = ?1 AND status = 'fila' AND rodada NOT LIKE 't%'").bind(id).all()).results || [];
            var up = pend.map(function (it) { return db.prepare("UPDATE camp_itens SET texto = ?4 WHERE camp = ?1 AND rodada = ?2 AND k = ?3").bind(id, it.rodada, it.k, textoDe(textos[(it.msg - 1) % textos.length], it.k.charAt(0) === "g" ? "" : it.nome)); });
            for (var i = 0; i < up.length; i += 50) await db.batch(up.slice(i, i + 50));
            for (var vi = 0; vi < velhas.length; vi++) if (ids.indexOf(velhas[vi].id) < 0) await apagarMidia(env, db, velhas[vi].id, id);
        }
        return json({ ok: true, id: id });
    }

    var cid = String(corpo.id || "");
    if (!ID_CAMP.test(cid)) return json({ erro: "Campanha inválida." }, 400);
    var c = await db.prepare("SELECT * FROM camp WHERE id = ?1").bind(cid).first();
    if (!c) return json({ erro: "Essa campanha não existe mais." }, 404);

    if (acao === "teste" && c.tipo === "cobranca" && !COBRANCAS_H4) return json({ erro: "💰 As cobranças de pagamento estão desligadas no H4 por enquanto." }, 400);
    if (acao === "teste") {
        var num = await numeroTesteDe(env, c.agente);
        if (!num) return json({ erro: "Grave o número de teste do " + (c.agente === "jarvis" ? "H4" : "Bob") + " na Central do WhatsApp › 🤖 Robôs primeiro." }, 400);
        var modo = await modoDe(env, c.agente);
        var rod = "t" + t.toString(36), st2 = [];
        var cab = function (x) { return "🧪 *TESTE* · Campanha “" + c.titulo + "”" + (x ? " · " + x : "") + "\n\n"; };
        if (c.tipo === "cobranca") {
            var cb = limparCobranca(js(c.cobranca, null)), ex = { nome: "Farley", total: 25, servicos: "YouTube Premium" }, dv2 = await devedoresPorTel(env);
            cb.etapas.forEach(function (e, i) {
                st2.push(db.prepare("INSERT INTO camp_itens (camp, rodada, k, nome, numero, texto, msg, ordem, status, falhas) VALUES (?1,?2,?3,'Teste',?4,?5,1,?6,'fila',0)")
                    .bind(c.id, rod + e.id, chaveTel(num), num, cab(e.nome + " (exemplo)") + textoCobranca(e.textos[0], ex, dv2.pix), i));
            });
        } else {
            var tx = js(c.textos, []);
            tx.forEach(function (m, i) {
                st2.push(db.prepare("INSERT INTO camp_itens (camp, rodada, k, nome, numero, texto, msg, ordem, status, falhas) VALUES (?1,?2,?3,'Teste',?4,?5,?6,?6,'fila',0)")
                    .bind(c.id, rod + "m" + (i + 1), chaveTel(num), num, cab(tx.length > 1 ? "versão " + (i + 1) : "") + textoDe(m, "Farley"), i + 1));
            });
        }
        if (st2.length) await db.batch(st2);
        return json({ ok: true, n: st2.length, modo: modo });
    }
    if (c.tipo === "cobranca" && acao === "apagar") return json({ erro: "A cobrança de assinatura não se apaga; dá para desligar." }, 400);

    if (acao === "disparar") {
        if (corpo.confirmar !== true) return json({ erro: "Confirme na página." }, 400);
        var contatos = c.publico === "todos" ? limparLista((await todosContatos(env)).concat(js(c.lista, []).filter(function (x) { return x && x.grupo; }))) : limparLista(js(c.lista, []));
        if (!contatos.length) return json({ erro: "Nenhum contato com WhatsApp nesta campanha." }, 400);
        var n = await montarItens(db, c, contatos, "manual");
        await db.prepare("UPDATE camp SET status = 'disparando', disparada = ?2, atualizada = ?2 WHERE id = ?1").bind(cid, t).run();
        return json({ ok: true, n: n, modo: await modoDe(env, c.agente) });
    }
    if (acao === "pausar" || acao === "retomar") {
        await db.prepare("UPDATE camp SET status = ?2, atualizada = ?3 WHERE id = ?1").bind(cid, acao === "pausar" ? "pausada" : "disparando", t).run();
        return json({ ok: true });
    }
    if (acao === "apagar") {
        var mis = midiasDe(c.midia);
        await db.batch([db.prepare("DELETE FROM camp_itens WHERE camp = ?1").bind(cid), db.prepare("DELETE FROM camp WHERE id = ?1").bind(cid)]);
        for (var ai = 0; ai < mis.length; ai++) await apagarMidia(env, db, mis[ai].id, cid);
        return json({ ok: true });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}

/* Apaga a mídia se nenhuma outra campanha usa (sem "menos", apaga de qualquer jeito) */
async function apagarMidia(env, db, id, menos) {
    if (!/^[a-f0-9]{32}$/.test(id)) return false;
    if (menos !== undefined) {
        var outras = (await db.prepare("SELECT id FROM camp WHERE midia LIKE ?1 AND id != ?2").bind('%"' + id + '"%', menos).all()).results || [];
        if (outras.length) return false;
    }
    var m = await db.prepare("SELECT onde, bytes FROM camp_midia WHERE id = ?1").bind(id).first();
    if (!m) return false;
    if (m.onde === "r2" && r2De(env)) { await r2De(env).delete("campanhas/" + id); await somaUso(env, -(m.bytes || 0)); }
    if (m.onde === "kv") await env.DADOS.delete("cmidia:" + id);
    await db.prepare("DELETE FROM camp_midia WHERE id = ?1").bind(id).run();
    return true;
}

async function criarComIA(env, corpo) {
    var instr = String(corpo.instrucao || "").slice(0, 1500).trim();
    if (!instr) return [{ erro: "Escreva o que a campanha deve dizer." }, 400];
    if (!env.GEMINI_API_KEY) return [{ erro: "A IA (Gemini) não está ligada no site." }, 400];
    var quem = corpo.agente === "jarvis" ? "o H4, assistente virtual da Azul Marinho (informática, câmeras, elétrica, camisas e assinaturas)" : "o Bob, assistente virtual dos eventos da Azul Marinho";
    var base = String(corpo.exemplo || "").slice(0, 900).trim();
    var prompt = "Você escreve mensagens de WhatsApp para uma campanha de uma pequena empresa. Quem manda é " + quem + ".\n" +
        "Crie 5 versões DIFERENTES da mesma mensagem, em português do Brasil, curtas (até 6 linhas), naturais e educadas, com no máximo 2 emojis cada. " +
        "Cada versão deve começar falando com a pessoa pelo nome usando exatamente a marca {nome} (ela é trocada pelo primeiro nome). " +
        (corpo.grupo ? "Algumas vão para grupos: escreva de um jeito que sirva também sem o nome. " : "") +
        "Não invente preços, datas, links, telefones ou promoções que não estejam na instrução. " +
        "Responda só com JSON: {\"textos\": [\"...\", \"...\", \"...\", \"...\", \"...\"]}\n\nInstrução do dono:\n" + instr + (base ? "\n\nMensagem que ele já tinha escrito (use como base):\n" + base : "");
    var modelos = [env.GEMINI_MODEL || "gemini-3.5-flash"]; if (modelos[0] !== "gemini-3.5-flash-lite") modelos.push("gemini-3.5-flash-lite");
    var aviso = "";
    for (var i = 0; i < modelos.length; i++) {
        try {
            var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 25000);
            var r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modelos[i] + ":generateContent", {
                method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
                body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.8, maxOutputTokens: 2048, responseMimeType: "application/json" } }) });
            clearTimeout(tm);
            var d = await r.json().catch(function () { return {}; });
            if (!r.ok) { aviso = r.status === 429 ? "A IA grátis do Google recebeu muitos pedidos; espere um minuto." : "A IA não respondeu agora."; continue; }
            var s = ((((d.candidates || [])[0] || {}).content || {}).parts || []).map(function (q) { return q.text || ""; }).join("");
            var j = {}; try { j = JSON.parse(s.replace(/^```json|```$/g, "").trim()); } catch (e) {}
            var tx = limparTextos(Array.isArray(j.textos) ? j.textos : []);
            if (tx.length) return [{ ok: true, textos: tx }, 200];
        } catch (e) { aviso = "A IA demorou para responder."; }
    }
    return [{ erro: aviso || "A IA não respondeu agora." }, 502];
}
