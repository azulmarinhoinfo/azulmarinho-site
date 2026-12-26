/* =========================================================
   /api/piscina/config — agenda e avisos da piscina
     GET   aberto: { inicioSemana1, quarta, avisos, logado } (+ topico e mudancas feitas pela agenda, se logado)
     POST  com o login do painel: grava { inicioSemana1, quarta, avisos }
           ou { acao: "estoque", estoque: { produto: "tem"|"pouco"|"acabou" } } (📦 Painel, 25/dez/2026)
   ========================================================= */

import { tempoLimpo } from "../../../lib/agenda.js";
import { conferirAcesso, soAdmin, json } from "../../../lib/acesso.js";
import { lerConfig, CHAVE_CONFIG, topico, limparEstoque } from "../../../lib/piscina.js";

var DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

export async function onRequest(context) {
    var env = context.env, request = context.request;
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var acesso = await conferirAcesso(request, env);
    var logado = !acesso.erro;

    if (request.method === "GET") {
        var c = await lerConfig(env);
        c.logado = logado;
        if (logado) {
            c.topico = topico(env);
            /* O que foi mudado pela agenda (/agenda/): outro dia, outro horário, feito */
            try { c.mudancas = JSON.parse((await env.DADOS.get("agenda:piscina")) || "{}") || {}; } catch (e) { c.mudancas = {}; }
            /* ⏱️ Tempo das tarefas da piscina que estão num evento (fica registrado no evento) */
            c.tempos = {};
            try {
                var tEv = JSON.parse((await env.DADOS.get("tarefas")) || "{}") || {}, tps = JSON.parse((await env.DADOS.get("tempos")) || "{}") || {};
                Object.keys(tEv).forEach(function (ev) {
                    ((tEv[ev] && tEv[ev].itens) || []).forEach(function (t) {
                        var x = t && t.pis ? tempoLimpo((tps[ev] || {})[t.id]) : null;
                        if (x && !c.tempos[t.pis]) c.tempos[t.pis] = x;
                    });
                });
            } catch (e) {}
        }
        /* 26/dez/2026: a rotina virou tarefas da agenda (grupo 🌊 Piscina). A página /piscina/ lê elas daqui:
           as abertas e as concluídas dos últimos 14 dias (para mostrar ✓ e desfazer). */
        if (logado && c.tarefas) {
            try {
                var dd = JSON.parse((await env.DADOS.get("agenda:dados")) || "{}") || {}, ls = Array.isArray(dd.listas) ? dd.listas : [];
                var gp = ls.filter(function (l) { return l.id === "piscina" || String(l.nome || "").toLowerCase() === "piscina"; }).map(function (l) { return l.id; });
                var corte = Date.now() - 14 * 86400000;
                c.rotina = (Array.isArray(dd.tarefas) ? dd.tarefas : []).filter(function (t) {
                    if (!t || !(gp.indexOf(t.lista) >= 0 || (t.origem && t.origem.tipo === "piscina"))) return false;
                    return !t.feito || (t.feitoEm || 0) > corte;
                }).slice(0, 60).map(function (t) {
                    var o = {};
                    ["id", "t", "nota", "ag", "agBase", "prazo", "prazoBase", "repete", "repDias", "repDatas", "repCada", "repAte", "repUtil", "feito", "naoFez", "feitoEm", "min", "proxId", "resp"].forEach(function (k) { if (t[k] !== undefined) o[k] = t[k]; });
                    o.sub = (t.sub || []).map(function (x) { return { t: x.t, f: !!x.f }; });
                    return o;
                });
            } catch (e) { c.rotina = []; }
        }
        return json(c);
    }

    if (request.method === "POST") {
        if (!logado) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
        var proibido = soAdmin(acesso);
        if (proibido) return json(proibido, proibido.status);
        var corpo = {};
        try { corpo = await request.json(); } catch (e) {}
        var atual = await lerConfig(env);
        if (corpo.acao === "estoque") {
            atual.estoque = limparEstoque(corpo.estoque); atual.estoqueEm = Date.now();
            await env.DADOS.put(CHAVE_CONFIG, JSON.stringify(atual));
            return json({ ok: true, config: atual });
        }
        var inicio = String(corpo.inicioSemana1 || "");
        if (!DATA_OK.test(inicio)) return json({ erro: "Data inválida." }, 400);
        var p = inicio.split("-");
        if (new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay() !== 0) return json({ erro: "Escolha um domingo para começar a Semana 1." }, 400);
        var nova = { inicioSemana1: inicio, quarta: !!corpo.quarta, avisos: corpo.avisos !== false, estoque: atual.estoque, estoqueEm: atual.estoqueEm, tarefas: atual.tarefas };
        await env.DADOS.put(CHAVE_CONFIG, JSON.stringify(nova));
        return json({ ok: true, config: nova });
    }

    return json({ erro: "Método não permitido." }, 405);
}
