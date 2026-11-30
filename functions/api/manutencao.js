/* =========================================================
   /api/manutencao — lista de manutenção da casa (página /manutencao/)
     GET   a lista: { itens, papel }
     POST  { acao, ... } com o login do painel:
             "novo"    { item }              cria um serviço       (admin e operador)
             "feito"   { id, feito: bool }   marca/desmarca feito  (admin e operador)
             "editar"  { item }              muda um serviço       (só admin)
             "apagar"  { id }                apaga um serviço      (só admin)
   Fica no KV "DADOS", chave manutencao:lista. Se ainda não existe,
   começa com a lista dos áudios do Farley (28/nov/2026).
   ========================================================= */

import { conferirAcesso, soAdmin, json } from "../../lib/acesso.js";
import { lerLista, gravarLista, limparItem, novoId, ID_OK } from "../../lib/manutencao.js";

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var lista = await lerLista(env);
    var papel = acesso.papel === "operador" ? "operador" : "admin";
    var quem = acesso.nome || acesso.usuario || (papel === "admin" ? "Farley" : "");

    if (request.method === "GET") return json({ itens: lista, papel: papel });
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");

    if (acao === "editar" || acao === "apagar") {
        var proibido = soAdmin(acesso);
        if (proibido) return json(proibido, proibido.status);
    }

    if (acao === "novo") {
        var novo = limparItem(corpo.item || {});
        if (!novo.oque) return json({ erro: "Escreva o que precisa ser feito." }, 400);
        novo.id = novoId();
        novo.criadoEm = Date.now();
        novo.feito = false;
        novo.feitoEm = 0;
        novo.quem = "";
        lista.push(novo);
        await gravarLista(env, lista);
        return json({ ok: true, itens: lista });
    }

    var id = String(corpo.id || (corpo.item && corpo.item.id) || "");
    if (!ID_OK.test(id)) return json({ erro: "Serviço inválido." }, 400);
    var pos = lista.findIndex(function (x) { return x.id === id; });
    if (pos < 0) return json({ erro: "Esse serviço não existe mais. Atualize a página.", itens: lista }, 404);

    if (acao === "feito") {
        var f = !!corpo.feito;
        lista[pos].feito = f;
        lista[pos].feitoEm = f ? Date.now() : 0;
        lista[pos].quem = f ? String(quem).slice(0, 40) : "";
    } else if (acao === "editar") {
        var ed = limparItem(corpo.item || {});
        if (!ed.oque) return json({ erro: "Escreva o que precisa ser feito." }, 400);
        ["local", "oque", "comprar", "obs", "urgente"].forEach(function (k) { lista[pos][k] = ed[k]; });
    } else if (acao === "apagar") {
        lista.splice(pos, 1);
    } else {
        return json({ erro: "Ação desconhecida." }, 400);
    }
    await gravarLista(env, lista);
    return json({ ok: true, itens: lista });
}
