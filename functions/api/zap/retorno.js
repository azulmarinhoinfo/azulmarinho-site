/* =========================================================
   📞 POST /api/zap/retorno — o n8n do Bob (99964) e do H4 (98883) cobra o retorno de uma pessoa (lib/zap-retorno.js)
   Cabeçalho x-zap-chave: a MESMA chave do /api/zap/proximo (página /admin/whatsapp/). Nada novo no GitHub.
   Começa ⏸️ DESLIGADO: enquanto estiver desligado, "proximo" devolve lista vazia e "recebido" responde ignorado.

   O que o n8n faz (um fluxo por robô, ?agente=sexta para o Bob ou ?agente=jarvis para o H4):

   1) De 15 em 15 minutos: POST { "op": "proximo" }
        ← { modo, itens: [ { id, agente, para, nome, tarefa, contexto, conversa:[{de,txt,em}], vez, pausa } ] }
        Para cada item: o agente de IA escreve a mensagem com o "contexto" e a "conversa" (sem repetir o que já foi),
        manda do número do robô para "para" (no teste, "para" já é o número de teste), espera "pausa" segundos e confirma:
      POST { "op": "enviado", "id": "<id>", "texto": "<o que foi mandado>" }   (se falhou: { "op": "falhou", "id", "erro" })
        Item pego e não confirmado volta a aparecer depois de 30 minutos.

   2) Quando chega mensagem no número do robô: POST { "op": "recebido", "numero": "<quem mandou>", "texto": "..." }
        ← { ignorado: true }  → não é de nenhuma cobrança de retorno: segue o fluxo normal do robô.
        ← { id, agente, nome, tarefa, contexto, conversa }  → é resposta de uma cobrança: o agente de IA responde com esse
          contexto e manda do número do robô; depois POST { "op": "enviado", "id", "texto", "resposta": true }.
          Se não entender / pedirem o Farley / mudar de assunto: POST { "op": "passar", "id", "motivo": "..." }
          (para de cobrar e o Farley recebe um aviso no celular).
          Se a pessoa deu o retorno: POST { "op": "resolvido", "id", "resumo": "..." } (para de cobrar e avisa o Farley).

   Tudo o que é mandado e recebido fica na tarefa (📞 Conversa, na própria tarefa em /agenda/).
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { CHAVE_CONFIG, lerJSON, configPadrao, chaveConfere } from "../../../lib/zap.js";
import { lerDados } from "../../../lib/agenda.js";
import { avisar } from "../../../lib/avisos.js";
import { CH_RCFG, configRetorno, lerJ, lerEstado, gravarEstado, anotar, devidas, contexto, agoraBRT, com55, mesmoNumero, NOME_ROBO } from "../../../lib/zap-retorno.js";

function itemDe(t, e, cfg) {
    var seg = t.seg;
    return { id: t.id, agente: seg.robo, para: cfg.modo === "teste" ? com55(cfg.numeroTeste) : com55(seg.whats), nome: seg.nome || "", tarefa: String(t.t || "").slice(0, 200),
        contexto: contexto(t, seg), conversa: ((e && e.log) || []).slice(-20).map(function (x) { return { de: x.de, txt: x.txt, em: new Date(x.em).toISOString() }; }),
        vez: ((e && e.n) || 0) + 1, teste: cfg.modo === "teste", pausa: 20 + Math.floor(Math.random() * 40) };
}

export async function onRequestPost(context) {
    var env = context.env, kv = env.DADOS;
    if (!kv) return json({ erro: "sem KV" }, 503);
    var zc = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    if (!chaveConfere(context.request.headers.get("x-zap-chave"), zc.chave)) return json({ erro: "Chave errada." }, 401);
    var corpo = {}; try { corpo = await context.request.json(); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    if (Array.isArray(corpo)) corpo = corpo[0] || {};
    var agente = String(new URL(context.request.url).searchParams.get("agente") || corpo.agente || "").toLowerCase();
    if (agente && !/^(sexta|jarvis)$/.test(agente)) return json({ erro: "Agente desconhecido: use sexta ou jarvis." }, 400);
    var op = String(corpo.op || "");
    var cfg = configRetorno(await lerJ(kv, CH_RCFG, null));
    if (cfg.modo === "desligado") return json({ ok: true, modo: "desligado", ignorado: true, itens: [] });
    if (cfg.modo === "teste" && !cfg.numeroTeste) return json({ ok: true, modo: "teste", ignorado: true, itens: [], erro: "Falta o número de teste." });
    var dados = await lerDados(env), tarefas = dados.tarefas || [];
    var est = await lerEstado(kv);

    if (op === "proximo") {
        var l = devidas(tarefas, est, cfg, agente).slice(0, 5);
        l.forEach(function (t) { est[t.id] = est[t.id] || { log: [] }; est[t.id].reservado = Date.now(); });
        if (l.length) await gravarEstado(kv, est);
        return json({ ok: true, modo: cfg.modo, itens: l.map(function (t) { return itemDe(t, est[t.id], cfg); }) });
    }

    if (op === "recebido") {
        var num = String(corpo.numero || "");
        /* No teste, a resposta vem do número de teste: vale a última tarefa mandada no teste */
        var cand = tarefas.filter(function (t) {
            if (!t || t.feito || t.agFaz !== "retorno" || !t.seg || (agente && t.seg.robo !== agente)) return false;
            var e = est[t.id]; if (!e || !e.n) return false;        // só quem já recebeu mensagem do robô
            return cfg.modo === "teste" ? mesmoNumero(num, cfg.numeroTeste) : mesmoNumero(num, t.seg.whats);
        }).sort(function (a, b) { return ((est[b.id] || {}).ultimoEm || 0) - ((est[a.id] || {}).ultimoEm || 0); });
        var t = cand[0];
        if (!t) return json({ ok: true, ignorado: true });
        var e = anotar(est, t.id, "contato", corpo.texto);
        var primeira = !e.respondeu;
        e.respondeu = Date.now();
        await gravarEstado(kv, est);
        if (primeira) {
            var p = avisar(env, "agentes", { title: "📞 " + (t.seg.nome || "Contato") + " respondeu", message: String(t.t || "").slice(0, 80) + ": " + String(corpo.texto || "").slice(0, 200), tags: ["telephone_receiver"] }).catch(function () {});
            if (context.waitUntil) context.waitUntil(p);
        }
        return json(Object.assign({ ok: true }, itemDe(t, e, cfg)));
    }

    var tt = tarefas.filter(function (x) { return x && x.id === String(corpo.id || ""); })[0];
    if (!tt || tt.agFaz !== "retorno" || !tt.seg) return json({ erro: "Tarefa não encontrada (ou não é cobrança de retorno)." }, 404);
    var ee;
    if (op === "enviado") {
        ee = anotar(est, tt.id, "robo", corpo.texto, cfg.modo === "teste" ? { teste: true } : null);
        delete ee.reservado;
        if (corpo.resposta !== true) { ee.n = (ee.n || 0) + 1; ee.ultimo = agoraBRT().dia; ee.ultimoEm = Date.now(); }
        else if (!ee.n) ee.n = 1;
    } else if (op === "falhou") {
        ee = anotar(est, tt.id, "erro", corpo.erro || "falhou");
        delete ee.reservado;
    } else if (op === "passar" || op === "resolvido") {
        ee = anotar(est, tt.id, op, corpo.motivo || corpo.resumo || "");
        ee.parado = Date.now(); ee.comoParou = op;
        var robo = NOME_ROBO[tt.seg.robo] || "Robô";
        var pa = avisar(env, "agentes", { title: op === "passar" ? "🙋 " + robo + " passou para você" : "✅ " + robo + ": retorno conseguido",
            message: (tt.seg.nome || "Contato") + " · " + String(tt.t || "").slice(0, 80) + (corpo.motivo || corpo.resumo ? ": " + String(corpo.motivo || corpo.resumo).slice(0, 200) : ""), tags: ["robot"] }).catch(function () {});
        if (context.waitUntil) context.waitUntil(pa);
    } else return json({ erro: "op desconhecida: use proximo, enviado, falhou, recebido, passar ou resolvido." }, 400);
    await gravarEstado(kv, est);
    return json({ ok: true });
}
