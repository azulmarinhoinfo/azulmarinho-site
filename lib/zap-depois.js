/* =========================================================
   🤖 DEPOIS QUE O H4 MANDOU (Farley, 28/dez/2026: "Como essas tarefas agora vai ser automática, assim que enviar as
   mensagens, elas já podem sair da agenda.")
   Chamado pelo /api/zap/feito com os envios de verdade (não teste) que deram certo:
     📬 chegou   → a tarefa "📲 Avisar o cliente que chegou" daquela encomenda (👕 Sports na /agenda/) fica concluída
     🔔 sp_pv    → o pós-venda fica marcado na encomenda (posVenda, igual ao botão da loja), e sai da agenda
   ========================================================= */

import { lerDados, gravar, CH_DADOS } from "./agenda.js";

function lerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }

export async function depoisDoH4(env, ids) {
    var chegou = [], pv = [];
    (ids || []).forEach(function (id) {
        var m = /^jarvis\|real\|a\|sp:([a-z0-9]{4,20})\|chegou$/.exec(id || ""); if (m) chegou.push(m[1]);
        var p = /^jarvis\|real\|a\|sp:([a-z0-9]{4,20}):pv_(semana|mes|tres)\|sp_pv$/.exec(id || ""); if (p) pv.push({ e: p[1], k: p[2] });
    });
    if (chegou.length) {
        var dados = await lerDados(env), mudou = false, agora = Date.now();
        dados.tarefas.forEach(function (t) {
            if (!t || t.feito || !t.origem || t.origem.tipo !== "sports" || chegou.indexOf(t.origem.id) < 0 || t.chSt !== "chegou") return;
            t.feito = true; t.feitoEm = agora; t.feitoPor = "🤖 H4 avisou o cliente que chegou"; mudou = true;
        });
        if (mudou) await gravar(env, CH_DADOS, dados);
    }
    for (var i = 0; i < pv.length; i++) {
        var k = "sports:encomenda:" + pv[i].e, enc = lerJson(await env.DADOS.get(k));
        if (!enc || (enc.posVenda && enc.posVenda[pv[i].k])) continue;
        var antes = enc.posVenda ? JSON.parse(JSON.stringify(enc.posVenda)) : null, agoraI = new Date().toISOString();
        enc.posVenda = Object.assign({}, enc.posVenda || {}); enc.posVenda[pv[i].k] = { em: agoraI, como: "enviado", por: "H4" };
        var h = Array.isArray(enc.historico) ? enc.historico.slice() : [];
        h.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), em: agoraI, antes: { posVenda: antes }, depois: { posVenda: enc.posVenda }, desc: "🔔 Pós-venda enviado ✓ (pelo H4)" });
        enc.historico = h.slice(0, 80); enc.mudouEm = agoraI;
        await env.DADOS.put(k, JSON.stringify(enc));
        try { await env.DADOS.delete("agenda:cache:sports"); } catch (e) {}
    }
    return { chegou: chegou.length, pv: pv.length };
}
