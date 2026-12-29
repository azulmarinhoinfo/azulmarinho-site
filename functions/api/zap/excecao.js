/* =========================================================
   GET /api/zap/excecao — 🚫 o n8n (H4 ou Bob) pergunta se o número é uma exceção (lib/zap-excecoes.js explica tudo).
   Cabeçalho x-zap-chave = a chave de entrada da Central (a mesma do /api/zap/entrada), ou x-ia-chave.

   GET ?numero=5531999998888&agente=h4|bob
       → { excecao, nao_responder, modo, nome, prompt }
         nao_responder = true: o robô fica quieto (modo "avisar": o site já avisa o Farley; "silencio": ninguém avisa).
         modo "prompt" para este robô: nao_responder = false e prompt = como responder a esse número.
         Número com ou sem o 9 dá no mesmo. Não é exceção: excecao = false.
   GET (sem numero) → { itens: [{ numero, numeros, modo, agente, nome, prompt }] } — a lista toda, para o n8n guardar.
   Nunca devolve observações, horários nem mensagens.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { lerConfig } from "../../../lib/pedidos.js";
import { lerCfg, chaveConfere, variantes, soNumero } from "../../../lib/zap-central.js";
import { lerExcecoes, acharExcecao, decisao } from "../../../lib/zap-excecoes.js";

export async function onRequestGet(context) {
    var env = context.env, h = context.request.headers;
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    var url = new URL(context.request.url);
    var ok = chaveConfere(h.get("x-zap-chave") || url.searchParams.get("k"), (await lerCfg(env)).entrada);
    if (!ok && h.get("x-ia-chave")) ok = chaveConfere(h.get("x-ia-chave"), (await lerConfig(env)).chave);
    if (!ok) return json({ erro: "Chave errada." }, 401);
    var lista = await lerExcecoes(env);
    var ag = String(url.searchParams.get("agente") || "").toLowerCase();
    ag = /bob|sexta|evento/.test(ag) ? "bob" : "h4";
    var numero = url.searchParams.get("numero");
    if (numero) {
        if (!soNumero(numero)) return json({ erro: "Número inválido." }, 400);
        return json(decisao(acharExcecao(lista, numero), ag));
    }
    return json({ itens: lista.map(function (x) {
        return { numero: x.numero, numeros: variantes(x.numero), modo: x.modo, agente: x.agente, nome: x.nome || "", prompt: x.modo === "prompt" ? x.prompt : "" };
    }) });
}
