/* =========================================================
   POST /api/zap/feito — o n8n avisa como foi cada envio (lib/zap.js explica tudo).
   Cabeçalho x-zap-chave. Corpo: { id, ok, erro, nome, tipo }  ou  { resultados: [ ... ] }
   Grava numa chave só (KV "zap:estado"): marca de enviado, falhas e o registro.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { CH_JEST, estadoJarvis, marcaFeito } from "../../../lib/zap-jarvis.js";
import { CH_AV, avulsaPadrao, marcarAvulsa } from "../../../lib/zap-avulsa.js";
import { depoisDoH4 } from "../../../lib/zap-depois.js";
import { marcarCampanhas } from "../../../lib/zap-campanhas.js";
import { CHAVE_CONFIG, CHAVE_ESTADO, MAX_FALHAS, lerJSON, configPadrao, estadoPadrao, agoraBR, chaveConfere, chaveMarca, chaveTeste } from "../../../lib/zap.js";

function txt(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001F]/g, " ").trim().slice(0, max); }

export async function onRequestPost(context) {
    var kv = context.env.DADOS;
    if (!kv) return json({ erro: "sem KV" }, 503);
    var cfg = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    if (!chaveConfere(context.request.headers.get("x-zap-chave"), cfg.chave)) return json({ erro: "Chave errada." }, 401);
    var corpo;
    try { corpo = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    var lista = Array.isArray(corpo && corpo.resultados) ? corpo.resultados : [corpo];

    /* 📦 O que falhou pode voltar no /api/zap/proximo (tira a anotação de "entregue"); o que deu certo nunca volta */
    var falhou = lista.filter(function (r) { return r && typeof r.id === "string" && !(r.ok === true || r.ok === "true"); });
    if (falhou.length) {
        var ent = await lerJSON(kv, "zap:entregues", {}) || {}, mudou = false;
        falhou.forEach(function (r) { if (ent[r.id]) { delete ent[r.id]; mudou = true; } });
        if (mudou) await kv.put("zap:entregues", JSON.stringify(ent));
    }

    /* 📣 Campanhas (id "camp|campanha|rodada|contato"): marcadas no D1 (lib/zap-campanhas.js) */
    var doCamp = lista.filter(function (r) { return r && typeof r.id === "string" && r.id.indexOf("camp|") === 0; });
    if (doCamp.length) {
        lista = lista.filter(function (r) { return doCamp.indexOf(r) < 0; });
        var gravC = 0; try { gravC = await marcarCampanhas(context.env, doCamp); } catch (e) {}
        if (!lista.length) return json({ ok: true, gravados: gravC });
    }

    /* 💼 Jarvis (id "jarvis|..."): estado próprio, para não misturar com a Sexta-feira */
    var doJarvis = lista.filter(function (r) { return r && typeof r.id === "string" && r.id.indexOf("jarvis|") === 0; });
    lista = lista.filter(function (r) { return doJarvis.indexOf(r) < 0; });
    var gravadosJ = 0;
    if (doJarvis.length) {
        var estJ = estadoJarvis(await lerJSON(kv, CH_JEST, null));
        doJarvis.slice(0, 50).forEach(function (r) {
            if (marcaFeito(estJ, r.id, r.ok === true || r.ok === "true", r.erro, { nome: txt(r.nome, 60), tipo: txt(r.tipo, 20) })) gravadosJ++;
        });
        if (gravadosJ) { estJ.log = estJ.log.slice(-300); await kv.put(CH_JEST, JSON.stringify(estJ)); }
        /* 🤖 28/dez/2026: o que o H4 mandou de verdade sai da agenda (tarefa "avisar que chegou", pós-venda) — lib/zap-depois.js */
        var okJ = doJarvis.filter(function (r) { return r.ok === true || r.ok === "true"; }).map(function (r) { return r.id; });
        if (okJ.length) { try { await depoisDoH4(context.env, okJ); } catch (eD) {} }
        if (!lista.length) return json({ ok: true, gravados: gravadosJ });
    }

    /* 🎄 Lista avulsa (id "avulsa|lista|contato"): marca na própria lista e registra no log da Sexta-feira */
    var doAv = lista.filter(function (r) { return r && typeof r.id === "string" && r.id.indexOf("avulsa|") === 0; });
    lista = lista.filter(function (r) { return doAv.indexOf(r) < 0; });
    var regAv = [];
    if (doAv.length) {
        var av = avulsaPadrao(await lerJSON(kv, CH_AV, null));
        doAv.slice(0, 50).forEach(function (r) {
            var ok = r.ok === true || r.ok === "true";
            var m = marcarAvulsa(av, r.id, ok, r.erro);
            if (!m) return;
            var reg = { em: agoraBR(), nome: m.nome, tipo: "avulsa", ok: ok, teste: false };
            if (!ok) reg.erro = txt(r.erro, 200) || "falhou";
            regAv.push(reg);
        });
        if (regAv.length) await kv.put(CH_AV, JSON.stringify(av));
    }

    var est = estadoPadrao(await lerJSON(kv, CHAVE_ESTADO, null));
    var agora = agoraBR(), feitos = 0;
    regAv.forEach(function (reg) { est.log.push(reg); feitos++; });
    lista.slice(0, 50).forEach(function (r) {
        if (!r || typeof r.id !== "string") return;
        var ok = r.ok === true || r.ok === "true";
        var partes = r.id.split("|"), tipo = "real";
        if (partes[0] === "extra" || partes[0] === "teste") { tipo = partes[0]; partes = partes.slice(1); }
        var reg = { em: agora, nome: txt(r.nome, 60), tipo: txt(r.tipo, 20), ok: ok, teste: tipo !== "real" };
        if (!ok) reg.erro = txt(r.erro, 200) || "falhou";

        if (tipo === "extra") {
            var i = est.extra.findIndex(function (x) { return x.id === partes.join("|"); });
            if (i >= 0) {
                var x = est.extra[i];
                reg.ev = x.ev; reg.nome = reg.nome || x.nome; reg.tipo = reg.tipo || x.modo;
                x.tent = (x.tent || 0) + 1;
                if (ok || x.tent >= MAX_FALHAS) est.extra.splice(i, 1);
            }
        } else {
            if (partes.length !== 4 && !(partes.length === 5 && partes[2] === "tarefa")) return;
            var ev = partes[0], c = partes[1], modo = partes[2], dia = partes[3], tid = partes[4] || "";
            reg.ev = ev; reg.tipo = reg.tipo || modo;
            var idReal = partes.join("|");
            if (ok) {
                delete est.falhas[r.id];
                if (tipo === "teste") est.teste[chaveTeste(ev, { modo: modo, dia: dia, tid: tid })] = agora;
                else ((est.marcas[ev] = est.marcas[ev] || {})[c] = est.marcas[ev][c] || {})[chaveMarca(modo, dia, tid)] = agora;
            } else {
                var chaveF = tipo === "teste" ? r.id : idReal;
                est.falhas[chaveF] = (est.falhas[chaveF] || 0) + 1;
                if (est.falhas[chaveF] >= MAX_FALHAS) reg.erro += " (desisti depois de " + MAX_FALHAS + " tentativas)";
            }
        }
        est.log.push(reg);
        feitos++;
    });
    if (!feitos) return json(gravadosJ ? { ok: true, gravados: gravadosJ } : { ok: true, nada: true });
    est.log = est.log.slice(-300);
    await kv.put(CHAVE_ESTADO, JSON.stringify(est));
    return json({ ok: true, gravados: feitos + gravadosJ });
}
