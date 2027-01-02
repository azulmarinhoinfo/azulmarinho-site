/* =========================================================
   /api/fin-projecao — 📆 Projeção do mês no Financeiro (Farley, 30/dez/2026). Só o administrador. Só lê.
     GET ?mes=AAAA-MM   tudo que vai entrar e sair no mês, dia a dia, com o saldo projetado (lib/projecao.js).
                        Sem mês: o mês que vem.
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, hojeBrasilia, usarFeriados } from "../../lib/agenda.js";
import { feriadosDe, FERIADOS_LOCAIS_PADRAO } from "../../lib/feriados.js";
import { juntarTudo } from "../../lib/financeiro.js";
import { cartoesDoBanco } from "../../lib/bancos.js";
import { lerFin, painel } from "../../lib/fin-config.js";
import { projecaoMes } from "../../lib/projecao.js";

var MES_OK = /^\d{4}-\d{2}$/;
function maisMes(m, n) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); }

/* ⚡ 02/jan/2027: o que só mostra (GET) fica guardado enquanto nada mudar no KV (lib/memo.js, plano grátis da Cloudflare) */
export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}
async function calcular(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O Financeiro é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    if (request.method !== "GET") return json({ erro: "Método não permitido." }, 405);
    var hoje = hojeBrasilia(), mes = url.searchParams.get("mes") || "";
    if (!MES_OK.test(mes)) mes = maisMes(hoje.slice(0, 7), 1);
    if (mes < hoje.slice(0, 7)) mes = hoje.slice(0, 7);
    if (mes > maisMes(hoje.slice(0, 7), 12)) mes = maisMes(hoje.slice(0, 7), 12);
    try {
        var cfg = await lerFin(env), dados = await lerDados(env);
        /* 🎉 feriados (nacionais + os da agenda), para "cair no dia útil" das tarefas que repetem (ex.: salário dia 10) */
        try { var cfgAg = JSON.parse((await env.DADOS.get("agenda:config")) || "{}"); usarFeriados(await feriadosDe(env, [+hoje.slice(0, 4), +mes.slice(0, 4)].filter(function (x, i, l) { return l.indexOf(x) === i; }), Array.isArray(cfgAg.feriados) ? cfgAg.feriados : FERIADOS_LOCAIS_PADRAO)); } catch (e) {}
        /* o total em caixa de hoje igual ao painel do Financeiro (mesmo ano de hoje) */
        var j = await juntarTudo(env, dados, hoje.slice(0, 4));
        var pn = painel(cfg, j.todos, hoje.slice(0, 7), hoje);
        var cartBco = {}; try { cartBco = await cartoesDoBanco(env); } catch (e) {}
        var r = await projecaoMes(env, { mes: mes, hoje: hoje, cfg: cfg, todos: j.todos, dados: dados, painel: pn, cartBco: cartBco });
        r.falhas = j.falhas || [];
        return json(r);
    } catch (e) {
        return json({ erro: "Não consegui montar a projeção: " + String(e && e.message || e).slice(0, 160) }, 500);
    }
}
