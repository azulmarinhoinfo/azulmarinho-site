/* =========================================================
   /api/manutencao — lista de manutenção da casa (página /manutencao/)
     GET   a lista: { itens, papel, eu }
     POST  { acao, ... } com o login do painel:
             "novo"    { item }              cria um serviço       (admin e operador)
             "feito"   { id, feito: bool }   marca/desmarca feito  (admin e operador; ver OPERADOR_MARCA_TODOS)
             "editar"  { item }              muda um serviço       (admin: todos; operador: só os que criou)
             "apagar"  { id }                apaga um serviço      (admin: todos; operador: só os que criou)
   Cada serviço guarda quem criou (criadoPor = id do operador, ou "admin" para o Farley;
   os da lista inicial e os sem esse campo são do Farley), o nome de quem criou (autor),
   quem mudou por último (editadoPor, editadoEm) e quem marcou feito (quem, feitoEm).
   Fica no KV "DADOS", chave manutencao:lista. Se ainda não existe,
   começa com a lista dos áudios do Farley (28/nov/2026).
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import { lerLista, gravarLista, limparItem, novoId, ID_OK } from "../../lib/manutencao.js";

/* true = a operadora (Nayane) marca como feito também os serviços do Farley */
var OPERADOR_MARCA_TODOS = true;
var SO_DO_FARLEY = { erro: "🔒 Esse serviço é do Farley. Você só pode mudar ou apagar os serviços que você criou.", codigo: "operador" };

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var lista = await lerLista(env);
    var papel = acesso.papel === "operador" ? "operador" : "admin";
    var quem = acesso.nome || acesso.usuario || (papel === "admin" ? "Farley" : "");
    var eu = papel === "admin" ? "admin" : String(acesso.uid || "");

    if (request.method === "GET") return json({ itens: lista, papel: papel, eu: eu });
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");

    if (acao === "novo") {
        var novo = limparItem(corpo.item || {});
        if (!novo.oque) return json({ erro: "Escreva o que precisa ser feito." }, 400);
        novo.id = novoId();
        novo.criadoEm = Date.now();
        novo.feito = false;
        novo.feitoEm = 0;
        novo.quem = "";
        novo.criadoPor = eu;
        novo.autor = String(quem).slice(0, 40);
        lista.push(novo);
        await gravarLista(env, lista);
        return json({ ok: true, itens: lista });
    }

    var id = String(corpo.id || (corpo.item && corpo.item.id) || "");
    if (!ID_OK.test(id)) return json({ erro: "Serviço inválido." }, 400);
    var pos = lista.findIndex(function (x) { return x.id === id; });
    if (pos < 0) return json({ erro: "Esse serviço não existe mais. Atualize a página.", itens: lista }, 404);

    /* Operador(a) só mexe nos serviços que criou (marcar feito, conforme OPERADOR_MARCA_TODOS) */
    var meu = papel === "admin" || (eu && lista[pos].criadoPor === eu);
    if (!meu && (acao === "editar" || acao === "apagar" || (acao === "feito" && !OPERADOR_MARCA_TODOS))) {
        return json(SO_DO_FARLEY, 403);
    }

    if (acao === "feito") {
        var f = !!corpo.feito;
        lista[pos].feito = f;
        lista[pos].feitoEm = f ? Date.now() : 0;
        lista[pos].quem = f ? String(quem).slice(0, 40) : "";
    } else if (acao === "editar") {
        var ed = limparItem(corpo.item || {});
        if (!ed.oque) return json({ erro: "Escreva o que precisa ser feito." }, 400);
        ["local", "oque", "comprar", "obs", "urgente"].forEach(function (k) { lista[pos][k] = ed[k]; });
        lista[pos].editadoPor = String(quem).slice(0, 40);
        lista[pos].editadoEm = Date.now();
    } else if (acao === "apagar") {
        lista.splice(pos, 1);
    } else {
        return json({ erro: "Ação desconhecida." }, 400);
    }
    await gravarLista(env, lista);
    return json({ ok: true, itens: lista });
}
