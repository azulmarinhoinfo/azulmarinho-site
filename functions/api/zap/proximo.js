/* =========================================================
   POST /api/zap/proximo — o n8n pergunta o que mandar agora (lib/zap.js explica tudo).
   Cabeçalho x-zap-chave: a chave gravada na página /whatsapp/#robos.
   Resposta: { modo, itens: [ { id, numero, texto, nome, tipo } ], motivo }
   Não grava nada: quem marca é o /api/zap/feito, depois de cada envio.

   🤖 DOIS AGENTES, DOIS NÚMEROS (24/dez/2026): cada item vem com "agente" e "pausa" (segundos para esperar antes
   da próxima, diferente a cada vez).
     sem nada            🎉 Sexta-feira (eventos, 31 99964-6857) — o fluxo que já existia continua igual
     ?agente=jarvis      💼 Jarvis (empresas, 31 98883-6857) — lib/zap-jarvis.js
   O n8n do Jarvis TEM que mandar pela conexão (instância) do número 31 98883-6857 na Evolution.

   📦 ENTREGUE NÃO VOLTA (25/dez/2026): cada item devolvido fica anotado em KV "zap:entregues" { id: quando } e não sai de novo,
   mesmo que o n8n não avise o /api/zap/feito. Só volta se o /api/zap/feito disser que falhou (ok = false). Anotação some em 7 dias.
   ========================================================= */

import { pausado } from "../../../lib/pausa-geral.js";
import { bloqueioExcecoes } from "../../../lib/zap-excecoes.js";
import { json as jsonBase } from "../../../lib/acesso.js";
import { CH_JCFG, CH_JEST, NOME_J, configJarvis, estadoJarvis, planoJarvis, mandadasHoje, pausa, diaDaSemana, ehFeriado } from "../../../lib/zap-jarvis.js";
import { CHAVE_CONFIG, CHAVE_FILA, CHAVE_ESTADO, NOME_MODO, MAX_FALHAS, lerJSON, configPadrao, estadoPadrao,
    numero, agoraBR, chaveConfere, idItem, chaveMarca, chaveTeste, limiteBob } from "../../../lib/zap.js";
import { CH_AV, avulsaPadrao, pegarAvulsa } from "../../../lib/zap-avulsa.js";
import { pegarCampanhas } from "../../../lib/zap-campanhas.js";

async function respostasDo(kv, ev) {
    var r = {}, cursor;
    do {
        var l = await kv.list({ prefix: "resposta:" + ev + ":", cursor: cursor });
        l.keys.forEach(function (k) { var c = k.name.split(":")[2]; if (c && k.metadata) r[c] = k.metadata; });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor);
    return r;
}

/* A pessoa ainda precisa desta mensagem? (confere com o que está salvo agora, não com a fila) */
function precisa(it, p, resp, marcas, doisDiasAtras) {
    var m = marcas || {};
    var vai = (p.confirmado || (resp && resp.r === "sim")) && !p.naoVai && !(resp && resp.r === "nao");
    var respondeu = p.confirmado || p.naoVai || !!resp;
    if (it.modo === "convite") return !p.enviado && !respondeu && !m.convite;
    /* Quem acabou de receber o convite sozinho (convidado tarde) não recebe o pedido logo em seguida: espera 2 dias */
    if (it.modo === "cobrar") return (p.enviado || m.convite) && !(m.convite && m.convite > doisDiasAtras) && !respondeu && !p.cobrado && !m.cobrar;
    if (it.modo === "lembrete") return vai && !(p.lembrado && p.lembrado >= it.dia) && !m[chaveMarca("lembrete", it.dia)];
    if (it.modo === "agradecer") return vai && !p.agradecido && !m.agradecer;
    /* 🎉 Mensagem do dia da festa: só quem confirmou, uma vez */
    if (it.modo === "festa") return vai && !p.festaMsg && !m.festa;
    /* 🤖 Tarefa do evento com o Bob: uma vez por convidado; "conf" = só quem confirmou, senão todos menos quem disse que não vai */
    if (it.modo === "tarefa") return (it.so === "conf" ? vai : !(p.naoVai || (resp && resp.r === "nao"))) && !m[chaveMarca("tarefa", it.dia, it.tid)];
    return false;
}

export var CH_ENT = "zap:entregues";
async function lerEntregues(kv) {
    var e = await lerJSON(kv, CH_ENT, {}) || {}, lim = Date.now() - 7 * 86400000, l = {};
    Object.keys(e).forEach(function (k) { if (e[k] > lim) l[k] = e[k]; });
    return l;
}
/* Tira o que já foi entregue e anota o resto como entregue */
async function soNovos(kv, itens) {
    var ent = await lerEntregues(kv), t = Date.now();
    var novos = itens.filter(function (it) { return it && it.id && !ent[it.id]; });
    if (novos.length) { novos.forEach(function (it) { ent[it.id] = t; }); await kv.put(CH_ENT, JSON.stringify(ent)); }
    return novos;
}

/* 🚫 Número nas Exceções do WhatsApp não recebe (30/dez/2026). Fica marcado como entregue: não volta depois. */
async function semExcecoes(env, itens) {
    if (!itens.length) return itens;
    var bloq = await bloqueioExcecoes(env);
    return itens.filter(function (it) { return !bloq(it.numero); });
}

export async function onRequestPost(context) {
    var kv = context.env.DADOS;
    if (!kv) return jsonBase({ erro: "sem KV" }, 503);
    var cfg = configPadrao(await lerJSON(kv, CHAVE_CONFIG, null));
    if (!chaveConfere(context.request.headers.get("x-zap-chave"), cfg.chave)) return jsonBase({ erro: "Chave errada." }, 401);
    var pedido = new URL(context.request.url).searchParams.get("agente") || "";
    if (!pedido) { try { var cp = await context.request.clone().json(); pedido = (cp && cp.agente) || ""; } catch (e) {} }
    /* ⏸️ pausa geral (lib/pausa-geral.js): nenhum robô manda nada sozinho */
    if (await pausado(context.env)) { var agP = String(pedido).toLowerCase() === "jarvis" ? "jarvis" : "sexta"; return jsonBase({ agente: agP, modo: agP === "jarvis" ? "pausado" : cfg.modo, itens: [], motivo: "⏸️ pausa geral dos envios automáticos" }); }
    if (String(pedido).toLowerCase() === "jarvis") return jarvis(context, kv);
    if (pedido && String(pedido).toLowerCase() !== "sexta") return jsonBase({ erro: "Agente desconhecido: use sexta ou jarvis." }, 400);
    var resp = await sexta(context, kv, cfg);
    return resp;
}

/* 🎉 Sexta-feira (eventos): o mesmo de antes; cada item ganha agente e pausa */
async function sexta(context, kv, cfg) {
    var json = async function (d, st) {
        if (d && Array.isArray(d.itens)) { d.itens = await semExcecoes(context.env, await soNovos(kv, d.itens)); d.itens.forEach(function (it) { it.agente = "sexta"; it.pausa = pausa(45, 90); }); }
        if (d) { d.agente = "sexta"; if (Array.isArray(d.itens) && !d.itens.length && !d.motivo) d.motivo = "nada para agora"; }
        return jsonBase(d, st);
    };
    var vazio = function (motivo) { return json({ modo: cfg.modo, itens: [], motivo: motivo }); };
    if (cfg.modo === "desligado") return vazio("desligado");
    var teste = cfg.modo === "teste";
    if (teste && !cfg.numeroTeste) return vazio("sem número de teste");

    var agora = agoraBR(), hora = agora.slice(11);
    var est = estadoPadrao(await lerJSON(kv, CHAVE_ESTADO, null));
    var saida = [];
    var paraTeste = function (it, nome, num) {
        return "🧪 *TESTE* · " + (NOME_MODO[it.modo] || "Mensagem") + " que iria para *" + nome + "*" + (num ? " (" + num + ")" : "") + "\n\n" + it.texto;
    };

    /* Exemplos pedidos na página: vão na hora, só para o número de teste, em qualquer modo menos desligado */
    var ent = await lerEntregues(kv);
    est.extra.filter(function (x) { return !ent["extra|" + x.id]; }).slice(0, cfg.porVez).forEach(function (x) {
        saida.push({ id: "extra|" + x.id, numero: cfg.numeroTeste, texto: paraTeste(x, x.nome, x.num), nome: x.nome, tipo: x.modo });
    });

    /* 🎄 Lista avulsa para todos os contatos (lib/zap-avulsa.js): só no ✅ Ligado e depois do Farley liberar; horário próprio */
    if (cfg.modo === "ligado") {
        var av = avulsaPadrao(await lerJSON(kv, CH_AV, null));
        var deAv = pegarAvulsa(av, cfg.porVez - saida.length, agora);
        if (deAv.length) { await kv.put(CH_AV, JSON.stringify(av)); saida = saida.concat(deAv); }
    }

    /* 📣 Campanhas da página /whatsapp/campanhas/ (lib/zap-campanhas.js): só no ✅ Ligado (teste no 🧪 Teste), horário próprio de cada campanha */
    try { saida = saida.concat(await pegarCampanhas(context.env, "sexta", { cabe: cfg.porVez - saida.length, cfg: cfg, url: context.request.url })); } catch (e) {}

    /* ⏰ Fora do horário do Bob só sai o que tem horário próprio (tarefa do evento com o Bob em "Quem faz": hd = começa;
       continua até o limite do evento, lim, padrão 22:00 — lib/zap.js limiteBob) */
    var foraBob = hora < cfg.de || hora >= cfg.ate;

    var fila = await lerJSON(kv, CHAVE_FILA, {}) || {};
    var eventos = await lerJSON(kv, "eventos", []) || [];
    var convidados = await lerJSON(kv, "convidados", {}) || {};
    var vivos = {};
    eventos.forEach(function (e) { if (e && e.id && !e.rascunho) vivos[e.id] = e; });

    var candidatos = [];
    Object.keys(fila).forEach(function (ev) {
        if (!vivos[ev] || !fila[ev] || !Array.isArray(fila[ev].itens)) return;
        fila[ev].itens.forEach(function (it) {
            if (!it || !cfg.tipos[it.modo]) return;
            if (!(it.quando <= agora && agora < it.ate)) return;
            /* ⏰ Tarefa com horário: do começo da tarefa até o limite do evento (padrão 22:00), todo dia enquanto valer */
            if (it.hd ? !(it.hd <= hora && hora < limiteBob(it)) : foraBob) return;
            var id = idItem(ev, it);
            if ((est.falhas[id] || 0) >= MAX_FALHAS) return;
            /* No teste vai um exemplo de cada tipo por evento (e por dia, no lembrete), não a lista inteira */
            if (teste && est.teste[chaveTeste(ev, it)]) return;
            if (ent[(teste ? "teste|" : "") + id]) return;
            candidatos.push({ ev: ev, it: it, id: id });
        });
    });
    /* O que vence antes sai primeiro; no mesmo prazo, o lembrete da véspera passa na frente (tem que caber naquela noite) */
    var PRIO = { festa: 0, lembrete: 0, cobrar: 1, convite: 2, agradecer: 3, tarefa: 3 };
    candidatos.sort(function (a, b) {
        if (a.it.ate !== b.it.ate) return a.it.ate < b.it.ate ? -1 : 1;
        if (PRIO[a.it.modo] !== PRIO[b.it.modo]) return PRIO[a.it.modo] - PRIO[b.it.modo];
        return a.it.quando < b.it.quando ? -1 : a.it.quando > b.it.quando ? 1 : 0;
    });

    var respCache = {}, vistos = {};
    var doisDias = new Date(Date.now() - 3 * 3600 * 1000 - 2 * 86400 * 1000).toISOString().slice(0, 16);
    for (var i = 0; i < candidatos.length && saida.length < cfg.porVez; i++) {
        var x = candidatos[i];
        var p = (convidados[x.ev] || []).filter(function (q) { return q && q.c === x.it.c; })[0];
        if (!p) continue;
        if (teste && vistos[chaveTeste(x.ev, x.it)]) continue;
        var num = numero(p.whats);
        if (!num) continue;
        if (!respCache[x.ev]) respCache[x.ev] = await respostasDo(kv, x.ev);
        var marcas = (est.marcas[x.ev] || {})[x.it.c];
        if (!precisa(x.it, p, respCache[x.ev][x.it.c], marcas, doisDias)) continue;
        var nome = String(p.nome || x.it.nome || "").trim();
        if (teste) vistos[chaveTeste(x.ev, x.it)] = 1;
        saida.push({ id: (teste ? "teste|" : "") + x.id, numero: teste ? cfg.numeroTeste : num, texto: teste ? paraTeste(x.it, nome, num) : x.it.texto, nome: nome, tipo: x.it.modo });
    }
    return json({ modo: cfg.modo, itens: saida, motivo: saida.length ? "" : foraBob ? "fora do horário" : "nada para agora" });
}

/* 💼 Jarvis (empresas): cobranças (dia 5, 10 e 15) e confirmação de visita na véspera — lib/zap-jarvis.js */
async function jarvis(context, kv) {
    var cfg = configJarvis(await lerJSON(kv, CH_JCFG, null));
    var resp = async function (itens, motivo) {
        itens = await semExcecoes(context.env, await soNovos(kv, itens));
        /* O nome do agente para o cliente é H4 (27/dez/2026): texto antigo gravado (campanha, mensagem da tarefa) com "Jarvis" sai como H4 */
        itens.forEach(function (it) { it.agente = "jarvis"; it.pausa = pausa(60, 180); if (typeof it.texto === "string") it.texto = it.texto.replace(/\bJarvis\b/g, "H4"); });
        return jsonBase({ agente: "jarvis", modo: cfg.modo, itens: itens, motivo: itens.length ? "" : motivo });
    };
    if (cfg.modo === "desligado") return resp([], "desligado");
    var teste = cfg.modo === "teste";
    if (teste && !cfg.numeroTeste) return resp([], "sem número de teste");
    var agora = agoraBR(), hoje = agora.slice(0, 10), hora = agora.slice(11);
    var est = estadoJarvis(await lerJSON(kv, CH_JEST, null));
    var feitas = mandadasHoje(est, hoje);
    if (feitas >= cfg.porDia) return resp([], "limite do dia (" + cfg.porDia + ")");
    var cabe = Math.min(cfg.porVez, cfg.porDia - feitas);
    var saida = [];
    var paraTeste = function (tipo, nome, num, texto) {
        return "🧪 *TESTE* · " + (NOME_J[tipo] || "Mensagem") + " que iria para *" + (nome || "?") + "*" + (num ? " (" + num + ")" : "") + "\n\n" + texto;
    };
    /* Exemplos pedidos na página: só para o número de teste, a qualquer hora (menos desligado) */
    var ent = await lerEntregues(kv);
    est.extra.filter(function (x) { return !ent["jarvis|extra|" + x.id]; }).slice(0, cabe).forEach(function (x) {
        saida.push({ id: "jarvis|extra|" + x.id, numero: cfg.numeroTeste, texto: paraTeste(x.tipo, x.nome, "", x.texto), nome: x.nome, tipo: x.tipo });
    });
    if (cfg.dias.indexOf(diaDaSemana(hoje)) < 0) return resp(saida, "hoje não é dia de mandar");
    if (hora < cfg.de || hora >= cfg.ate) return resp(saida, "fora do horário");

    var planoTodo = await planoJarvis(context.env, hoje, hoje, cfg);
    if (ehFeriado(hoje)) return resp(saida, "hoje é feriado");
    /* 📣 Campanhas do Jarvis (lib/zap-campanhas.js), inclusive a 💰 cobrança de assinatura; contam no limite por dia */
    try { saida = saida.concat(await pegarCampanhas(context.env, "jarvis", { cabe: cabe - saida.length, cfg: cfg, url: context.request.url, porDia: cfg.porDia, feitas: feitas })); } catch (e) {}
    var plano = planoTodo.filter(function (x) { return x.quando <= agora && agora < x.ate; });
    /* Da mesma cobrança vale só a fase mais nova (ex.: dia 10 no domingo: na sexta vai o vencimento, não o lembrete atrasado) */
    var FASE = { lembrete: 0, vencimento: 1, atraso: 2 }, maior = {};
    plano.forEach(function (x) { if (x.tipo in FASE) { var k = x.ref + "|" + x.venc; maior[k] = Math.max(maior[k] == null ? -1 : maior[k], FASE[x.tipo]); } });
    plano = plano.filter(function (x) { return !(x.tipo in FASE) || FASE[x.tipo] === maior[x.ref + "|" + x.venc]; });
    var vistos = {};
    for (var i = 0; i < plano.length && saida.length < cabe; i++) {
        var x = plano[i];
        if (!cfg.tipos[x.tipo] || x.semNumero || !(x.quando <= agora && agora < x.ate)) continue;
        var idReal = "jarvis|real|" + x.id, idTeste = "jarvis|teste|" + x.id;
        if (ent[teste ? idTeste : idReal]) continue;
        if (teste) {
            /* 📬 Chegou: no teste vai uma vez por encomenda (os outros tipos: um exemplo de cada) */
            if (x.tipo === "chegou" ? est.teste["chegou|" + x.id] : est.teste[x.tipo] || vistos[x.tipo]) continue;
            if ((est.falhas[idTeste] || 0) >= MAX_FALHAS) continue;
            vistos[x.tipo] = 1;
            saida.push({ id: idTeste, numero: cfg.numeroTeste, texto: paraTeste(x.tipo, x.nome, x.num, x.texto), nome: x.nome, tipo: x.tipo });
        } else {
            if (est.marcas[x.id] || (est.falhas[idReal] || 0) >= MAX_FALHAS) continue;
            /* A mesma pessoa não recebe duas cobranças no mesmo dia (ex.: assinatura e parcela da loja): a outra vai amanhã */
            if (vistos["n" + x.num]) continue;
            vistos["n" + x.num] = 1;
            var itR = { id: idReal, numero: x.num, texto: x.texto, nome: x.nome, tipo: x.tipo };
            if (x.instrucoes) itR.instrucoes = x.instrucoes;     // 🤖 instruções da tarefa (26/dez/2026), para o n8n/IA do H4
            saida.push(itR);
        }
    }
    return resp(saida, "nada para agora");
}
