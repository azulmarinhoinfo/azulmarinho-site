/* =========================================================
   /api/tarefas/lembrete — aviso no celular (app ntfy) na hora de cada tarefa
   dos eventos (aba Tarefas do painel /admin/).

     POST            chamado a cada 30 minutos pelo agendamento do GitHub
                     (.github/workflows/tarefas-lembrete.yml). Pega as tarefas
                     não concluídas que começam na próxima hora (ou que
                     começaram há pouco e ainda não avisaram) e deixa o aviso
                     agendado no ntfy para a hora exata em que a tarefa começa.
                     Tarefas no mesmo evento e no mesmo horário vão juntas num aviso só.
                     Cada tarefa avisa uma vez só (KV tarefas:aviso:<evento>:<id>).
     GET  ?ver=1     com o login do painel: mostra o que vai avisar nas próximas 24 h
     GET             com o login do painel: { avisos, topico }
     POST ?config=1  com o login do painel: grava { avisos: true|false }
     POST ?teste=1   com o login do painel: manda um aviso de teste agora

   Também avisa os atendimentos da agenda da Informática (/atendimentos/, KV atend:agenda;
   cada um avisa uma vez só: KV atend:aviso:<id>).

   As tarefas da Piscina (que o painel copia da /piscina/) ficam de fora,
   porque a piscina já tem o aviso dela (functions/api/piscina/lembrete.js).
   ========================================================= */

import { conferirAcesso, soAdmin, json } from "../../../lib/acesso.js";
import { EMPRESAS, EMP_IDS, chaves as chavesAt, paginaEmp } from "../../../lib/atendimentos.js";
import { avisar, lerLigados, gravarLigados, topicoDe } from "../../../lib/avisos.js";
import { lerDados, itensDasTarefas, itensExternos, hojeBrasilia } from "../../../lib/agenda.js";
import { migrarPadroes } from "../../../lib/padrao-sabado.js";

/* Tópico do app ntfy (funciona como senha: não divulgar). Fica SÓ na variável NTFY_TOPICO_TAREFAS do Cloudflare
   (25/dez/2026: saiu do GitHub). Sem ela, nada quebra: o aviso só não sai. lib/avisos.js explica. */
var CHAVE_CONFIG = "tarefas:avisos";
var PAINEL = "https://azulmarinhoinfo.com.br/admin/";

var ANTES_MIN = 60;     // agenda o aviso das tarefas que começam até 60 min depois desta chamada
var ATRASO_MIN = 45;    // se o agendamento atrasou, ainda avisa tarefa que começou há até 45 min

export function topico(env) {
    return topicoDe(env, "agenda");
}

async function lerJSON(kv, chave, padrao) {
    var t = await kv.get(chave);
    if (!t) return padrao;
    try { return JSON.parse(t); } catch (e) { return padrao; }
}

async function lerConfig(env) {
    var c = await lerJSON(env.DADOS, CHAVE_CONFIG, {}) || {};
    return { avisos: c.avisos !== false };
}

/* Hora de Brasília = UTC-3 (sem horário de verão desde 2019) */
function momento(dia, hora) {
    var p = dia.split("-"), h = String(hora).split(":");
    return Date.UTC(+p[0], +p[1] - 1, +p[2], +h[0] + 3, +h[1]);
}
function diaCurto(dia) { var p = dia.split("-"); return p[2] + "/" + p[1]; }
var DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function diaSemana(dia) { var p = dia.split("-"); return DIAS_SEMANA[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()]; }
function difDias(a, b) {
    var x = a.split("-"), y = b.split("-");
    return Math.round((Date.UTC(+x[0], +x[1] - 1, +x[2]) - Date.UTC(+y[0], +y[1] - 1, +y[2])) / 86400000);
}
function quando(dia, data) {
    var n = difDias(dia, data);
    if (n === 0) return "dia da festa";
    if (n === -1) return "véspera";
    if (n < 0) return -n + " dias antes";
    return n === 1 ? "dia seguinte" : n + " dias depois";
}

/* Mesma regra do painel (admin/index.html, itensDesligados): tarefa de um item
   desmarcado em "Vai ter na festa" (aba Compras) fica escondida e não avisa. */
var ITENS_DA_TAREFA = [[/\bbolo\b|topo/, "bolo"], [/salgad/, "salgados"], [/doce/, "doces"], [/lembrancinha/, "lembrancinhas"], [/personalizad/, "personalizados"],
    [/refri/, "refri"], [/\bsuco\b/, "suco"], [/carne|carvao|churras/, "churrasco"], [/almoco|supermercado/, "almoco"],
    [/\bgelo\b|bebida/, "refri"], [/\bgelo\b|bebida/, "suco"]];
var TEM_PADRAO = { refri: true, suco: true, bolo: true, salgados: true, almoco: false, churrasco: true, doces: true, lembrancinhas: true, personalizados: true };
function chaveNome(n) { return String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
function escondida(t, tem) {
    var k = chaveNome(t.t), usa = ITENS_DA_TAREFA.filter(function (x) { return x[0].test(k); }).map(function (x) { return x[1]; });
    return usa.length > 0 && usa.every(function (i) { return !tem[i]; });
}

/* Tarefas que começam entre "de" e "ate" (ms), agrupadas por evento + dia + hora */
async function tarefasEntre(env, de, ate) {
    var eventos = await lerJSON(env.DADOS, "eventos", []) || [];
    var tarefas = await lerJSON(env.DADOS, "tarefas", {}) || {};
    var grupos = {}, lista = [];
    eventos.forEach(function (ev) {
        var c = ev && tarefas[ev.id];
        if (!c || !Array.isArray(c.itens)) return;
        var tem = Object.assign({}, TEM_PADRAO, c.tem || {});
        c.itens.forEach(function (t) {
            if (!t || t.fora || t.feito || t.pis || t.g === "Piscina" || !t.ini || !/^\d{4}-\d{2}-\d{2}$/.test(t.dia || "") || !/^\d{1,2}:\d{2}$/.test(t.ini)) return;
            if (escondida(t, tem)) return;
            var m = momento(t.dia, t.ini);
            if (m < de || m > ate) return;
            var k = ev.id + "|" + t.dia + "|" + t.ini;
            if (!grupos[k]) { grupos[k] = { ev: ev, dia: t.dia, ini: t.ini, em: m, itens: [] }; lista.push(grupos[k]); }
            grupos[k].itens.push(t);
        });
    });
    lista.sort(function (a, b) { return a.em - b.em; });
    return lista;
}

/* Tarefa atribuída a um operador(a) (campo "resp", ou quem criou): o aviso diz de quem é. "nayane" -> "👤 Nayane" */
function quemFaz(t) {
    var r = typeof t.resp === "string" ? t.resp : t.por || "";
    if (r === "ambos") return " 👥 Os dois";
    if (r === "sexta" || r === "jarvis") return " 🤖 " + (r === "sexta" ? "Bob" : "H4");
    return r ? " 👤 " + r.charAt(0).toUpperCase() + r.slice(1) : "";
}
function aviso(g) {
    var um = g.itens.length === 1, t0 = g.itens[0];
    return {
        title: "⏰ " + g.ini + " — " + (um ? t0.t + quemFaz(t0) : g.itens.length + " tarefas agora"),
        message: (g.ev.titulo || g.ev.id) + "\n" + diaSemana(g.dia) + " " + diaCurto(g.dia) + " · " + quando(g.dia, g.ev.data) + "\n" +
            (um ? (t0.fim ? "Das " + t0.ini + " às " + t0.fim : "Começa às " + t0.ini)
                : g.itens.map(function (t) { return "• " + t.t + quemFaz(t) + (t.fim ? " (até " + t.fim + ")" : ""); }).join("\n")),
        tags: ["bell"],
        priority: 4,
        click: PAINEL + "?aba=tarefas#" + encodeURIComponent(g.ev.id)
    };
}

/* Manda já (quem chama decide se pode). Fica com este nome porque outras partes do site usam. */
export async function enviar(env, msg, tipo) {
    return avisar(env, tipo || "tarefasEvento", msg, { forcar: true });
}

function chaveAviso(ev, t) { return "tarefas:aviso:" + ev.id + ":" + t.id; }

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var c = await lerConfig(env);
    var agora = Date.now();
    var precisaLogin = request.method === "GET" || url.searchParams.get("teste") || url.searchParams.get("config");

    if (precisaLogin) {
        var acesso = await conferirAcesso(request, env);
        if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    }

    if (request.method === "GET") {
        var r = { avisos: c.avisos, topico: topico(env) };
        if (url.searchParams.get("ver")) {
            r.proximas = (await tarefasEntre(env, agora, agora + 86400000)).map(function (g) {
                return { evento: g.ev.titulo, dia: g.dia, ini: g.ini, tarefas: g.itens.map(function (t) { return t.t; }) };
            });
        }
        return json(r);
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    if (url.searchParams.get("config")) {
        var proibido = soAdmin(acesso);
        if (proibido) return json(proibido, proibido.status);
        var corpo = {};
        try { corpo = await request.json(); } catch (e) {}
        var nova = { avisos: corpo.avisos !== false };
        await env.DADOS.put(CHAVE_CONFIG, JSON.stringify(nova));
        await gravarLigados(env, { tarefasEvento: nova.avisos, atendimentos: nova.avisos });
        return json({ ok: true, avisos: nova.avisos, topico: topico(env) });
    }

    if (url.searchParams.get("teste")) {
        var prox = await tarefasEntre(env, agora, agora + 30 * 86400000);
        var ex = prox[0] || { ev: { id: "", titulo: "Evento de exemplo", data: new Date(agora - 3 * 3600000).toISOString().slice(0, 10) },
            dia: new Date(agora - 3 * 3600000).toISOString().slice(0, 10), ini: "19:00", itens: [{ t: "Tarefa de exemplo", ini: "19:00", fim: "20:00" }] };
        var m = aviso(ex);
        m.title = "✅ Teste: " + m.title;
        m.message = "Assim vai chegar na hora da tarefa (esta é a próxima da lista).\n" + m.message;
        /* a mensagem volta junto para o painel poder mandar direto do navegador se o ntfy recusar */
        return json({ enviado: await enviar(env, m), mensagem: Object.assign({ topic: topico(env) }, m) });
    }

    /* 🗓️ Uma vez só (28/dez/2026, lib/padrao-sabado.js): padrão do sábado refeito a partir do domingo e a tarefa
       "Mensagem do dia da festa" nos dois padrões. Depois disso, não faz mais nada aqui. */
    var migr = null;
    try { migr = await migrarPadroes(env); } catch (e) { migr = { erro: String(e && e.message || e).slice(0, 120) }; }

    /* Chamada do agendamento (a cada 30 min). Cada tipo obedece ao liga/desliga da página /avisos/ */
    if (!topico(env)) return json({ ok: true, motivo: "falta o tópico NTFY_TOPICO_TAREFAS no Cloudflare (nada foi avisado)" });
    var lig = await lerLigados(env);
    var feitos = [], falhas = [], ja = 0;
    async function mandar(tipo, msg, em, chaves, marca, resumo) {
        if (em && em - Date.now() > 15000) msg.delay = String(Math.floor(em / 1000));
        var res = await avisar(env, tipo, msg, { forcar: true });
        resumo.status = res.status || res.erro;
        if (res.ok) {
            for (var k = 0; k < chaves.length; k++) await env.DADOS.put(chaves[k], marca, { expirationTtl: 30 * 86400 });
            feitos.push(resumo);
        } else falhas.push(resumo);
    }

    /* ⏰ Tarefas dos eventos */
    if (lig.tarefasEvento) {
        var grupos = await tarefasEntre(env, agora - ATRASO_MIN * 60000, agora + ANTES_MIN * 60000);
        for (var i = 0; i < grupos.length; i++) {
            var g = grupos[i], marca = g.dia + " " + g.ini, faltam = [];
            for (var j = 0; j < g.itens.length; j++) {
                if ((await env.DADOS.get(chaveAviso(g.ev, g.itens[j]))) !== marca) faltam.push(g.itens[j]);
            }
            if (!faltam.length) { ja++; continue; }
            g.itens = faltam;
            await mandar("tarefasEvento", aviso(g), g.em, faltam.map(function (t) { return chaveAviso(g.ev, t); }), marca,
                { evento: g.ev.id, quando: marca, tarefas: faltam.length });
        }
    }

    /* 💻 Atendimentos da Informática, do ⚡ Volt e do 🛡️ Vigia (/atendimentos/, aba 📅 Agenda): mesmo aviso, mesmo app */
    if (lig.atendimentos) {
        var at = [];
        for (var ei = 0; ei < EMP_IDS.length; ei++) at = at.concat(await atendimentosEntre(env, agora - ATRASO_MIN * 60000, agora + ANTES_MIN * 60000, EMP_IDS[ei]));
        for (var a = 0; a < at.length; a++) {
            var it = at[a], marcaA = it.dia + " " + it.ini, chAv = chavesAt(it._emp).AVISO + it.id;
            if ((await env.DADOS.get(chAv)) === marcaA) { ja++; continue; }
            await mandar("atendimentos", avisoAtendimento(it), it.em, [chAv], marcaA, { atendimento: it.id, quando: marcaA });
        }
    }

    /* 📋 Tarefas e passos com horário da Rotina (/agenda/), do Farley ou dos dois */
    if (lig.agenda) {
        try {
            var ag = await agendaEntre(env, agora - ATRASO_MIN * 60000, agora + ANTES_MIN * 60000);
            for (var b = 0; b < ag.length; b++) {
                var x = ag[b], marcaG = x.dia + " " + x.ini, chG = "agenda:aviso:" + x.id;
                if ((await env.DADOS.get(chG)) === marcaG) { ja++; continue; }
                await mandar("agenda", avisoAgenda(x), x.em, [chG], marcaG, { agenda: x.id, quando: marcaG });
            }
        } catch (e) { falhas.push({ agenda: "erro", status: String(e && e.message || e) }); }
    }

    /* 👕 Encomenda nova na loja Sports */
    if (lig.sports) {
        try { await sportsNovas(env, mandar); } catch (e) { falhas.push({ sports: "erro", status: String(e && e.message || e) }); }
    }

    /* 🤖 Tarefas do H4 e do Bob com "Só conferir" ou "Só me lembrar" (26/dez/2026): avisa o Farley às 8h do dia */
    if (lig.agentes) {
        try { await agentesDoDia(env, mandar); } catch (e) { falhas.push({ agentes: "erro", status: String(e && e.message || e) }); }
    }

    /* 🔒 Convite ainda não pronto (28/dez/2026): aviso um dia antes do Bob mandar o convite */
    if (lig.tarefasEvento) {
        try { await conviteNaoPronto(env, mandar); } catch (e) { falhas.push({ convite: "erro", status: String(e && e.message || e) }); }
    }

    /* ☀️ Resumo do dia: sai uma vez por dia, para chegar às 8h */
    if (lig.resumo) {
        try { await resumoDoDia(env, mandar); } catch (e) { falhas.push({ resumo: "erro", status: String(e && e.message || e) }); }
    }

    return json({ ok: !falhas.length, agendados: feitos, falharam: falhas, jaAvisados: ja, padroes: migr && Object.keys(migr).length ? migr : undefined });
}

/* ---------- 📋 Rotina (/agenda/) ---------- */
async function agendaEntre(env, de, ate) {
    var d = await lerDados(env);
    var dia0 = new Date(de - 3 * 3600000).toISOString().slice(0, 10), dia1 = new Date(ate - 3 * 3600000).toISOString().slice(0, 10);
    return itensDasTarefas(d.tarefas, dia0, dia1, d.listas).filter(function (x) {
        if (!x || x.feito || !x.ini || !/^\d{1,2}:\d{2}$/.test(x.ini)) return false;
        if (x.quem && x.quem !== "admin" && x.quem !== "ambos") return false;   // só as do Farley (e dos dois)
        x.em = momento(x.dia, x.ini);
        return x.em >= de && x.em <= ate;
    });
}
function avisoAgenda(x) {
    return {
        title: "📋 " + x.ini + " — " + String(x.t || "Tarefa").slice(0, 120) + (x.quem === "ambos" ? " 👥" : ""),
        message: diaSemana(x.dia) + " " + diaCurto(x.dia) + (x.fim ? " · das " + x.ini + " às " + x.fim : x.prazo ? " · prazo" : "") +
            (x.sub && x.sub !== "Prazo" ? "\n" + String(x.sub).slice(0, 200) : ""),
        tags: ["clipboard"],
        priority: 4,
        click: "https://azulmarinhoinfo.com.br/agenda/#agenda"
    };
}

/* ---------- 👕 Loja Sports: encomenda nova ----------
   Olha as chaves sports:encomenda:* e compara com as que já viu (avisos:sports:vistos).
   Na primeira vez só guarda a lista (não avisa as antigas). */
async function sportsNovas(env, mandar) {
    var nomes = [], cursor;
    do {
        var l = await env.DADOS.list({ prefix: "sports:encomenda:", cursor: cursor, limit: 1000 });
        l.keys.forEach(function (k) { nomes.push(k.name); });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor && nomes.length < 5000);
    var vistos = await lerJSON(env.DADOS, "avisos:sports:vistos", null);
    if (!Array.isArray(vistos)) { await env.DADOS.put("avisos:sports:vistos", JSON.stringify(nomes)); return; }
    var ja = {}; vistos.forEach(function (n) { ja[n] = 1; });
    var novas = nomes.filter(function (n) { return !ja[n]; });
    if (!novas.length) return;
    for (var i = 0; i < novas.length && i < 5; i++) {
        var e = await lerJSON(env.DADOS, novas[i], null) || {};
        if (e.status === "cancelado") continue;
        var total = Number(e.total || e.valor || 0);
        await mandar("sports", {
            title: "👕 Encomenda nova" + (e.numero ? " nº " + e.numero : "") + (e.nome ? " — " + String(e.nome).slice(0, 60) : ""),
            message: (Array.isArray(e.itens) && e.itens.length ? e.itens.length + (e.itens.length > 1 ? " itens" : " item") : "Loja Sports") +
                (total > 0 ? " · R$ " + total.toFixed(2).replace(".", ",") : "") + (e.paraEstoque ? " · para o estoque" : ""),
            tags: ["shirt"], priority: 4, click: "https://sports.azulmarinhoinfo.com.br/admin/"
        }, 0, [], "", { sports: novas[i].slice(17) });
    }
    if (novas.length > 5) await mandar("sports", { title: "👕 " + novas.length + " encomendas novas na loja Sports", message: "Toque para abrir a loja.", tags: ["shirt"], priority: 3, click: "https://sports.azulmarinhoinfo.com.br/admin/" }, 0, [], "", { sports: "mais" });
    /* guarda a lista nova (mesmo se o aviso falhar, para não repetir a cada 30 min) */
    await env.DADOS.put("avisos:sports:vistos", JSON.stringify(nomes));
}

/* ---------- 🤖 Tarefas do H4 e do Bob (Farley, 26/dez/2026) ----------
   "Esse pagamento eu não quero cobrar minha avó, mas eu quero que verifique se foi pago na data... Se não, ele me manda
    para mim fazer a cobrança." Na tarefa com o H4 ou o Bob em Quem faz:
     🔎 Só conferir (agFaz "conferir"): no dia (📅 data combinada do 💰, senão o prazo, a agenda ou a vez da repetição),
        se o 💰 ainda não tem recebido, avisa o Farley. Pago antes ou no dia = não avisa. Nunca manda nada ao cliente.
        (Conferir pelo banco ainda não existe: vale o que está marcado como recebido no site.)
     🔔 Só me lembrar (agFaz "lembrar", o padrão): no dia, avisa o Farley.
     💬 Cobrar: é o H4 no WhatsApp (lib/zap-jarvis.js), não entra aqui.
   Sai uma vez por dia (KV avisos:agentes = dia), na mesma janela do resumo, agendado para as 8h. */
/* 🔒 Convite pronto (Farley, 28/dez/2026: "colocar também um aviso no celular se o convite ainda não estiver pronto").
   Um dia antes do envio do convite pelo Bob (dia da tarefa "Enviar convite", ou 21 dias antes da festa), a partir das 8h,
   se o evento ainda não tem ✅ Convite pronto (ev.convitePronto) e ninguém recebeu convite: um aviso, uma vez por evento
   (KV zap:avisoConvite:<evento>). Se o Bob só avisa nessa tarefa (🔔), não precisa. Mesma regra do painel (admin, convitePronto). */
async function conviteNaoPronto(env, mandar) {
    var hoje = hojeBrasilia(), hora = new Date(Date.now() - 3 * 3600000).getUTCHours();
    if (hora < 8) return;
    var eventos = await lerJSON(env.DADOS, "eventos", []) || [];
    var tarefas = await lerJSON(env.DADOS, "tarefas", {}) || {};
    var convidados = await lerJSON(env.DADOS, "convidados", {}) || {};
    var est = await lerJSON(env.DADOS, "zap:estado", {}) || {};
    var marcas = est.marcas || {};
    for (var i = 0; i < eventos.length; i++) {
        var ev = eventos[i];
        if (!ev || !ev.id || ev.rascunho || ev.convitePronto || !/^\d{4}-\d{2}-\d{2}$/.test(ev.data || "") || ev.data < hoje) continue;
        var lista = Array.isArray(convidados[ev.id]) ? convidados[ev.id] : [];
        if (!lista.length || lista.some(function (p) { return p && p.enviado; })) continue;
        var me = marcas[ev.id] || {};
        if (Object.keys(me).some(function (c) { return me[c] && me[c].convite; })) continue;
        var itens = (tarefas[ev.id] && Array.isArray(tarefas[ev.id].itens)) ? tarefas[ev.id].itens : [];
        var t = itens.filter(function (x) { return x && /^\d{4}-\d{2}-\d{2}$/.test(x.dia || "") && /enviar (o )?convite/.test(chaveNome(x.t)); })[0];
        if (t && (t.feito || t.resp === "jarvis" || (t.resp === "sexta" && t.ag && t.ag.faz === "avisar"))) continue;
        var dia = t ? t.dia : somarDiasISO(ev.data, -21);
        if (difDias(dia, hoje) !== 1 && dia !== hoje) continue;
        var ch = "zap:avisoConvite:" + ev.id;
        if (await env.DADOS.get(ch)) continue;
        await mandar("tarefasEvento", {
            title: "🔒 Convite ainda não está pronto",
            message: (ev.titulo || ev.id) + "\nO Bob vai mandar o convite " + (dia === hoje ? "hoje" : "amanhã") + " (" + diaCurto(dia) + (t && t.ini ? " às " + t.ini : "") + "), mas o evento ainda não tem ✅ Convite pronto. Enquanto não marcar, o Bob não manda.",
            tags: ["lock"], priority: 4, click: PAINEL + "?aba=convidados#" + encodeURIComponent(ev.id)
        }, 0, [ch], hoje, { conviteNaoPronto: ev.id });
    }
}
function somarDiasISO(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10); }

async function agentesDoDia(env, mandar) {
    var hoje = hojeBrasilia(), hora = new Date(Date.now() - 3 * 3600000).getUTCHours();
    if (hora < 7 || hora > 11) return;
    if ((await env.DADOS.get("avisos:agentes")) === hoje) return;
    var d = await lerDados(env), dias = {};
    itensDasTarefas(d.tarefas, hoje, hoje, d.listas).forEach(function (x) { if (x.tid && x.dia === hoje && !x.feito) dias[x.tid] = 1; });
    var NOME = { jarvis: "H4", sexta: "Bob" }, linhas = [];
    (d.tarefas || []).forEach(function (t) {
        if (!t || t.feito || t.naoFez || !NOME[t.resp]) return;
        var faz = t.agFaz === "conferir" || t.agFaz === "cobrar" ? t.agFaz : "lembrar";
        if (faz === "cobrar") return;
        var pag = t.pag || {}, venc = /^\d{4}-\d{2}-\d{2}$/.test(pag.venc || "") ? pag.venc : "";
        /* tarefa que repete (ex.: pagamento mensal da vovó): vale o dia de cada vez; as outras, a data combinada */
        if (!(t.repete ? dias[t.id] : venc === hoje || (!venc && dias[t.id]))) return;
        var ins = t.agInstr ? "\n   📝 " + String(t.agInstr).replace(/\s+/g, " ").slice(0, 300) : "";
        if (faz === "conferir") {
            if (pag.pg) return;
            var v = pag.v > 0 ? " de R$ " + Number(pag.v).toFixed(2).replace(".", ",") : "";
            linhas.push("🔎 " + String(t.t || "").slice(0, 90) + ": o pagamento" + v + (pag.cli ? " (" + String(pag.cli).slice(0, 40) + ")" : "") + " era para hoje e ainda não está marcado como recebido. Cobrar você mesmo?" + ins);
        } else linhas.push("🔔 " + String(t.t || "").slice(0, 90) + " (" + NOME[t.resp] + ")" + ins);
    });
    if (!linhas.length) { await env.DADOS.put("avisos:agentes", hoje, { expirationTtl: 3 * 86400 }); return; }
    var p = hoje.split("-"), oito = Date.UTC(+p[0], +p[1] - 1, +p[2], 11, 0);
    await mandar("agentes", { title: "🤖 H4 e Bob: " + linhas.length + (linhas.length > 1 ? " coisas para você hoje" : " coisa para você hoje"),
        message: linhas.slice(0, 12).join("\n") + (linhas.length > 12 ? "\n… e mais " + (linhas.length - 12) : ""), tags: ["robot"], priority: 4,
        click: "https://azulmarinhoinfo.com.br/agenda/" }, oito, ["avisos:agentes"], hoje, { agentes: hoje });
}

/* ---------- ☀️ Resumo do dia ----------
   Sai na primeira chamada depois das 7h (Brasília), agendado para as 8h. Junta o que tem dia mas não tem hora:
   prazos de tarefas, assinaturas vencendo (hoje e nos próximos 3 dias), contas a pagar e receber,
   parcelas e pós-venda da Sports e festa do dia. Dia sem nada não avisa. */
async function resumoDoDia(env, mandar) {
    var hoje = hojeBrasilia(), hora = new Date(Date.now() - 3 * 3600000).getUTCHours();
    if (hora < 7 || hora > 11) return;
    if ((await env.DADOS.get("avisos:resumo")) === hoje) return;
    var p = hoje.split("-"), em3 = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + 3 * 86400000).toISOString().slice(0, 10);
    var d = await lerDados(env), linhas = [], comHora = 0;
    itensDasTarefas(d.tarefas, hoje, hoje, d.listas).forEach(function (x) {
        if (x.feito || (x.quem && x.quem !== "admin" && x.quem !== "ambos")) return;
        if (x.ini) comHora++; else linhas.push("• " + String(x.t || "").slice(0, 90) + (x.prazo ? " (prazo)" : ""));
    });
    var ext = await itensExternos(env, hoje, em3, true), breve = [];
    ext.forEach(function (x) {
        if (!x || x.feito) return;
        if (x.fonte === "assinatura" && x.dia > hoje) { breve.push("• " + x.t + " (" + x.dia.slice(8) + "/" + x.dia.slice(5, 7) + ")"); return; }
        if (x.dia !== hoje) return;
        if (x.fonte === "evento" && /^ev-/.test(x.id || "")) linhas.unshift("🎉 Hoje: " + x.t);
        else if (x.fonte === "evento" || x.fonte === "atendimento") { if (x.ini) comHora++; }
        else if (x.fonte === "assinatura" || x.fonte === "sports" || x.fonte === "financeiro") linhas.push("• " + String(x.t || "").slice(0, 90));
    });
    if (!linhas.length && !breve.length && !comHora) { await env.DADOS.put("avisos:resumo", hoje, { expirationTtl: 3 * 86400 }); return; }
    var msg = (linhas.length ? linhas.slice(0, 15).join("\n") + (linhas.length > 15 ? "\n… e mais " + (linhas.length - 15) : "") : "Nada sem horário para hoje.") +
        (breve.length ? "\n\n📺 Vence em breve:\n" + breve.slice(0, 8).join("\n") : "") +
        (comHora ? "\n\n⏰ " + comHora + (comHora > 1 ? " tarefas com horário hoje (aviso na hora de cada uma)." : " tarefa com horário hoje (aviso na hora).") : "");
    var oito = Date.UTC(+p[0], +p[1] - 1, +p[2], 11, 0);
    await mandar("resumo", { title: "☀️ Seu dia " + diaSemana(hoje) + " " + diaCurto(hoje), message: msg, tags: ["sunny"], priority: 3, click: "https://azulmarinhoinfo.com.br/agenda/#agenda" },
        oito, ["avisos:resumo"], hoje, { resumo: hoje });
}

async function atendimentosEntre(env, de, ate, emp) {
    var K = chavesAt(emp);
    var agenda = await lerJSON(env.DADOS, K.AGENDA, []) || [];
    var clientes = await lerJSON(env.DADOS, K.CLIENTES, []) || [];
    var cli = {};
    clientes.forEach(function (c) { cli[c.id] = c; });
    var r = [];
    agenda.forEach(function (x) {
        if (!x || x.feito || !/^\d{4}-\d{2}-\d{2}$/.test(x.dia || "") || !/^\d{1,2}:\d{2}$/.test(x.ini || "")) return;
        var m = momento(x.dia, x.ini);
        if (m < de || m > ate) return;
        r.push(Object.assign({}, x, { em: m, cliente: cli[x.clienteId] || null, _emp: emp }));
    });
    return r;
}
function avisoAtendimento(x) {
    var c = x.cliente, end = x.end || (c ? [c.end, c.bairro, c.cidade].filter(Boolean).join(", ") : "");
    return {
        title: ((EMPRESAS[x._emp] || EMPRESAS.informatica).icone) + " " + x.ini + " — " + (x.titulo || "Atendimento") + (c ? " · " + c.nome : ""),
        message: diaSemana(x.dia) + " " + diaCurto(x.dia) + (x.fim ? " · das " + x.ini + " às " + x.fim : "") +
            (end ? "\n📍 " + end : "") + (c && c.tel ? "\n📞 " + c.tel : "") + (x.obs ? "\n" + x.obs : ""),
        tags: ["computer"],
        priority: 4,
        click: "https://azulmarinhoinfo.com.br" + paginaEmp(x._emp) + "#agenda"
    };
}
