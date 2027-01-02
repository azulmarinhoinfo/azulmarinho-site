/* =========================================================
   /api/contas-casa — 🏠 Contas da casa (página /assinaturas/contas.html; explicação em lib/contas-casa.js). Só o Farley.
     GET                                        { contas, achados: { id: [ {dia, v, desc} até 6 ] }, info: { id: {ultimo, media3, prox, div} }, hoje }
     POST { acao: "salvar", conta }             cria ou troca uma conta (e acerta a tarefa da recarga, se for pré-pago)
     POST { acao: "apagar", id }                tira a conta (e a tarefa de recarga ABERTA; as feitas ficam)
     POST { acao: "recarreguei", id, dia }      marca a recarga (dia = hoje, se não vier) e move o prazo da tarefa
     POST { acao: "comecar" }                   lista vazia → as contas sugeridas (sem valores)
   O GET só lê (caixa pela leitura compartilhada de lib/memo.js e resposta guardada enquanto nada muda).
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { respostaGuardada, lerJSONLeitura, derivado } from "../../lib/memo.js";
import { lerCaixaLeitura } from "../../lib/caixa.js";
import { lerDados as lerAgenda, gravar as gravarAg, CH_DADOS as CH_AG } from "../../lib/agenda.js";
import { CH_CASA, MAX_CONTAS, limparCasa, limparConta, contasSugeridas, saidasNorm, achadosDe, infoConta, tarefaRecarga, tirarTarefaRecarga, hojeBR, difDias } from "../../lib/contas-casa.js";

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;

export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}

async function lerCasa(env) {
    var t = await env.DADOS.get(CH_CASA), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    return limparCasa(d);
}

async function montar(env, casa) {
    var hoje = hojeBR(), cx = await lerCaixaLeitura(env);
    var saidas = derivado(cx, "casaSaidas", function () { return saidasNorm(cx.lanc); });
    var achados = achadosDe(casa.contas, saidas, 6), info = {};
    casa.contas.forEach(function (c) { info[c.id] = infoConta(c, achados[c.id], hoje); });
    return { ok: true, contas: casa.contas, achados: achados, info: info, hoje: hoje };
}

async function calcular(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    if (request.method === "GET") {
        var d0 = limparCasa(await lerJSONLeitura(env, CH_CASA, null));
        return json(await montar(env, d0));
    }
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo = {}; try { corpo = await request.json(); } catch (e) {}
    if (!corpo || typeof corpo !== "object") corpo = {};
    var acao = String(corpo.acao || ""), casa = await lerCasa(env), hoje = hojeBR();
    var achar = function (id) { return casa.contas.filter(function (c) { return c.id === String(id || ""); })[0]; };

    /* a agenda só é lida e gravada quando a conta tem (ou tinha) recarga */
    async function acertarAgenda(fn) {
        try { var dA = await lerAgenda(env); if (fn(dA)) await gravarAg(env, CH_AG, dA); } catch (e) {}
    }
    async function gravar() { casa.em = Date.now(); await env.DADOS.put(CH_CASA, JSON.stringify(casa)); }

    if (acao === "comecar") {
        if (casa.contas.length) return json({ erro: "A lista já tem contas." }, 400);
        casa.contas = contasSugeridas();
        await gravar();
        var comPre = casa.contas.filter(function (c) { return c.pre && c.pre.ligado; });
        if (comPre.length) await acertarAgenda(function (dA) { return comPre.map(function (c) { return tarefaRecarga(dA, c, hoje); }).some(Boolean); });
        return json(await montar(env, casa));
    }
    if (acao === "salvar") {
        var veio = corpo.conta && typeof corpo.conta === "object" ? corpo.conta : null;
        if (!veio) return json({ erro: "Faltou a conta." }, 400);
        var antiga = veio.id ? achar(veio.id) : null;
        if (!antiga && casa.contas.length >= MAX_CONTAS) return json({ erro: "Chegou ao limite de " + MAX_CONTAS + " contas." }, 400);
        var nova = limparConta(antiga ? veio : Object.assign({}, veio, { id: "" }), antiga);
        if (antiga) casa.contas[casa.contas.indexOf(antiga)] = nova; else casa.contas.push(nova);
        await gravar();
        if (nova.pre || (antiga && antiga.pre)) await acertarAgenda(function (dA) { return tarefaRecarga(dA, nova, hoje); });
        var r = await montar(env, casa); r.salvou = nova.id;
        return json(r);
    }
    if (acao === "apagar") {
        var ap = achar(corpo.id);
        if (!ap) return json({ erro: "Conta não encontrada. Atualize a página." }, 404);
        casa.contas = casa.contas.filter(function (c) { return c !== ap; });
        await gravar();
        if (ap.pre) await acertarAgenda(function (dA) { return tirarTarefaRecarga(dA, ap.id); });
        return json(await montar(env, casa));
    }
    if (acao === "recarreguei") {
        var rc = achar(corpo.id);
        if (!rc || !rc.pre) return json({ erro: "Essa conta não é pré-pago." }, 400);
        var dia = DIA_OK.test(corpo.dia || "") ? corpo.dia : hoje;
        if (difDias(dia, hoje) > 1 || difDias(hoje, dia) > 400) return json({ erro: "Data da recarga fora do normal." }, 400);
        rc.pre.ultima = dia; rc.em = Date.now();
        await gravar();
        await acertarAgenda(function (dA) { return tarefaRecarga(dA, rc, hoje); });
        return json(await montar(env, casa));
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
