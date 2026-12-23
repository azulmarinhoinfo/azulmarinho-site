/* =========================================================
   /api/automacao — página /automacao/ (🤖 Automação, só o administrador)
   Anotações dos acessos da automação da casa: VPS, Home Assistant, Portainer
   e o que vier depois (um cartão por serviço). Ficam só no KV "automacao:dados",
   nunca em arquivo do site (o repositório é público).
   SENHA NUNCA É GUARDADA: campo do tipo "senha", ou com nome de senha/token,
   vira sempre "Kaspersky" (a senha fica no Kaspersky Password).
     GET                                    { servicos: [...], vazio }
     POST { acao: "salvar", item }          cria ou muda um cartão
     POST { acao: "apagar", id }            apaga um cartão
     POST { acao: "mover", id, dir }        sobe (-1) ou desce (1) um cartão
     POST { acao: "importar", servicos }    primeira vez: grava as anotações trazidas (só com a lista vazia)
     POST { acao: "juntar", lote, servicos } acrescenta um lote novo de anotações (uma vez por lote, 23/dez/2026):
                                            cartão novo entra no fim; se já existe um cartão com o mesmo nome,
                                            nada dele muda, só ganha o "Para que serve" se estava vazio
     POST { acao: "painel", url }           endereço https do painel do Home Assistant ("" tira)
   O endereço do painel (com o IP da VPS) também fica só no KV, nunca no código.
   Cartão: { id, icone, nome, sub, campos: [{ r: rótulo, v: valor, t: "texto"|"link"|"senha"|"codigo" }], notas }
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";

var CHAVE = "automacao:dados";
var TIPOS = { texto: 1, link: 1, senha: 1, codigo: 1 };
var NOME_SENHA = /senha|password|passwd|token|secret/i;

function txt(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0009\u000B-\u001F]/g, "").trim().slice(0, max); }
function linha(s, max) { return txt(s, max).replace(/\s+/g, " "); }

function limpar(it) {
    it = it || {};
    var campos = (Array.isArray(it.campos) ? it.campos : []).slice(0, 40).map(function (c) {
        c = c || {};
        var t = TIPOS[c.t] ? c.t : "texto", r = linha(c.r, 60), v = linha(c.v, 400);
        if (t === "senha" || NOME_SENHA.test(r)) { t = "senha"; v = "Kaspersky"; }
        if (t === "link" && !/^https?:\/\/[^\s]+$/i.test(v)) t = "texto";
        return { r: r, v: v, t: t };
    }).filter(function (c) { return c.r || c.v; });
    return {
        id: /^[a-z0-9-]{3,40}$/.test(it.id || "") ? it.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        icone: linha(it.icone, 8) || "🔧",
        nome: linha(it.nome, 60) || "Serviço",
        sub: linha(it.sub, 160),
        campos: campos,
        notas: txt(it.notas, 3000)
    };
}

async function ler(env) {
    var d = null;
    try { d = await env.DADOS.get(CHAVE, "json"); } catch (e) {}
    if (!d || !Array.isArray(d.servicos)) d = { servicos: [] };
    return d;
}
async function gravar(env, d) {
    d.atualizado = new Date().toISOString();
    await env.DADOS.put(CHAVE, JSON.stringify(d));
}
function resposta(d) { return json({ servicos: d.servicos, vazio: !d.servicos.length, painel: d.painel || "", lotes: d.lotes || [], atualizado: d.atualizado || "" }); }

/* Nome sem acento, sem emoji e em minúsculas, para achar o cartão que já existe. */
function chaveNome(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); }

/* Junta um lote novo sem apagar nem mudar o que já está anotado. */
function juntar(d, lista) {
    var novos = 0, resumos = 0;
    (Array.isArray(lista) ? lista : []).slice(0, 80).forEach(function (bruto) {
        var it = limpar(bruto), ch = chaveNome((bruto && bruto.chave) || it.nome);
        var achou = ch && d.servicos.filter(function (x) { return chaveNome(x.nome).indexOf(ch) === 0; })[0];
        if (achou) { if (!achou.sub && it.sub) { achou.sub = it.sub; resumos++; } return; }
        if (d.servicos.length >= 80) return;
        while (d.servicos.some(function (x) { return x.id === it.id; })) it.id = it.id + "-2";
        d.servicos.push(it); novos++;
    });
    return { novos: novos, resumos: resumos };
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 A Automação é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var d = await ler(env);
    if (request.method === "GET") return resposta(d);
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }

    if (c.acao === "salvar") {
        var it = limpar(c.item), i = d.servicos.map(function (x) { return x.id; }).indexOf(it.id);
        if (i < 0 && d.servicos.length >= 80) return json({ erro: "Chegou no máximo de cartões." }, 400);
        if (i >= 0) d.servicos[i] = it; else d.servicos.push(it);
        await gravar(env, d);
        return resposta(d);
    }
    if (c.acao === "apagar") {
        var antes = d.servicos.length;
        d.servicos = d.servicos.filter(function (x) { return x.id !== c.id; });
        if (d.servicos.length === antes) return json({ erro: "Esse cartão não existe mais." }, 404);
        await gravar(env, d);
        return resposta(d);
    }
    if (c.acao === "mover") {
        var p = d.servicos.map(function (x) { return x.id; }).indexOf(c.id), n = p + (c.dir < 0 ? -1 : 1);
        if (p < 0) return json({ erro: "Esse cartão não existe mais." }, 404);
        if (n >= 0 && n < d.servicos.length) { var tmp = d.servicos[p]; d.servicos[p] = d.servicos[n]; d.servicos[n] = tmp; await gravar(env, d); }
        return resposta(d);
    }
    if (c.acao === "importar") {
        if (d.servicos.length) return json({ erro: "As anotações já estão aqui." }, 409);
        if (!Array.isArray(c.servicos) || !c.servicos.length) return json({ erro: "Nada para trazer." }, 400);
        d.servicos = c.servicos.slice(0, 80).map(limpar);
        await gravar(env, d);
        return resposta(d);
    }
    if (c.acao === "juntar") {
        var lote = linha(c.lote, 20);
        if (!/^[0-9a-z-]{4,20}$/.test(lote)) return json({ erro: "Lote inválido." }, 400);
        d.lotes = Array.isArray(d.lotes) ? d.lotes : [];
        if (d.lotes.indexOf(lote) >= 0) return json({ erro: "Esses acessos já foram trazidos." }, 409);
        if (!Array.isArray(c.servicos) || !c.servicos.length) return json({ erro: "Nada para trazer." }, 400);
        juntar(d, c.servicos);
        d.lotes.push(lote);
        await gravar(env, d);
        return resposta(d);
    }
    if (c.acao === "painel") {
        var u = linha(c.url, 300);
        if (u && !/^https:\/\/[^\s"'<>]+$/i.test(u)) return json({ erro: "O endereço do painel precisa começar com https://" }, 400);
        d.painel = u;
        await gravar(env, d);
        return resposta(d);
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
