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

   🏡 MAIS DE UM CADERNO NA MESMA PÁGINA (24/dez/2026). A página e as perguntas são as mesmas; muda só onde guarda:
     (nada)                  automacao:dados              🤖 Automação da casa (Volt) — a de sempre
     ?casa=informatica       automacao:casa:informatica   🏡 Minha casa da Informática (rede, Wi-Fi, PCs)
     ?casa=vigia             automacao:casa:vigia         🏡 Minha casa do Vigia (câmeras, alarme)
     ?projeto=<id>           automacao:proj:<id>          📐 Projeto de um cliente (Volt), com os dados DO CLIENTE
   Índice dos projetos: automacao:projetos [ { id, emp, clienteId, clienteNome, nome, area, st, n, criadoEm, editadoEm } ]
     GET ?projetos=<emp>                     { projetos } os projetos daquela empresa (atendimentos do cliente)
     GET ?modelo=1                           { modelo } as perguntas do projeto novo = os cartões da casa SEM os valores
                                             (só ícone, nome e o rótulo/tipo de cada informação). Mudou a casa, mudam as perguntas.
     POST { acao: "novoProjeto", emp, clienteId, nome, area, st, desc, servicos }   cria (cliente tem que existir na empresa)
     POST ?projeto=<id> { acao: "projeto", nome, area, st, desc }                   muda o nome/tipo/situação/descrição
     POST ?projeto=<id> { acao: "apagarProjeto" }                                   apaga o projeto todo
   A regra da senha vale igual nos projetos: senha nunca fica no site.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { EMPRESAS, chaves as chavesAt } from "../../lib/atendimentos.js";

var CHAVE = "automacao:dados";
var CASAS = { informatica: 1, vigia: 1 };
var CH_PROJS = "automacao:projetos";
var ID_P = /^[a-z0-9]{3,40}$/;
var AREAS = { eletrica: 1, automacao: 1, ambos: 1 };
var STS = { ideia: 1, andamento: 1, pausado: 1, feito: 1 };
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

async function ler(env, chave) {
    var d = null;
    try { d = await env.DADOS.get(chave || CHAVE, "json"); } catch (e) {}
    if (!d || !Array.isArray(d.servicos)) d = { servicos: [] };
    return d;
}
async function gravar(env, d, chave) {
    d.atualizado = new Date().toISOString();
    await env.DADOS.put(chave || CHAVE, JSON.stringify(d));
}
function resposta(d) {
    /* vazio = "use a guia 📥 Trazer": só a Automação da casa de sempre tem o que trazer */
    return json({ servicos: d.servicos, vazio: !d.proj && !d.casa && !d.servicos.length, painel: d.painel || "", lotes: d.lotes || [], atualizado: d.atualizado || "", proj: d.proj || null, casa: d.casa || "" });
}
async function lerJ(env, k, padrao) { try { var v = await env.DADOS.get(k, "json"); return v == null ? padrao : v; } catch (e) { return padrao; } }
function limparMeta(m) {
    m = m || {};
    return { nome: linha(m.nome, 80) || "Projeto", area: AREAS[m.area] ? m.area : "", st: STS[m.st] ? m.st : "ideia", desc: txt(m.desc, 3000) };
}
/* Atualiza a linha do projeto no índice (n = quantos cartões) */
async function indice(env, p, n, tirar) {
    var l = await lerJ(env, CH_PROJS, []);
    if (!Array.isArray(l)) l = [];
    l = l.filter(function (x) { return x && x.id !== p.id; });
    if (!tirar) l.push({ id: p.id, emp: p.emp, clienteId: p.clienteId, clienteNome: p.clienteNome, nome: p.nome, area: p.area, st: p.st, n: n, criadoEm: p.criadoEm, editadoEm: p.editadoEm || 0 });
    await env.DADOS.put(CH_PROJS, JSON.stringify(l));
}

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
    var url = new URL(request.url), qCasa = url.searchParams.get("casa") || "", qProj = url.searchParams.get("projeto") || "";

    /* 📐 lista dos projetos de uma empresa e as perguntas do projeto novo */
    if (request.method === "GET" && url.searchParams.get("projetos")) {
        var emp = url.searchParams.get("projetos"), lp = await lerJ(env, CH_PROJS, []);
        return json({ projetos: (Array.isArray(lp) ? lp : []).filter(function (x) { return x && x.emp === emp; }) });
    }
    if (request.method === "GET" && url.searchParams.get("modelo")) {
        var casa = await ler(env);
        return json({ modelo: casa.servicos.map(function (s) { return { icone: s.icone, nome: s.nome, campos: s.campos.map(function (c) { return { r: c.r, t: c.t }; }) }; }) });
    }

    var chave = CHAVE;
    if (qCasa) { if (!CASAS[qCasa]) return json({ erro: "Essa casa não existe." }, 404); chave = "automacao:casa:" + qCasa; }
    if (qProj) { if (!ID_P.test(qProj)) return json({ erro: "Projeto inválido." }, 400); chave = "automacao:proj:" + qProj; }
    var d = await ler(env, chave);
    if (qProj && !d.proj) return json({ erro: "Esse projeto não existe mais.", codigo: "sumiu" }, 404);
    if (qCasa) d.casa = qCasa;
    async function guardar() {
        await gravar(env, d, chave);
        if (d.proj) await indice(env, d.proj, d.servicos.length);
    }
    if (request.method === "GET") return resposta(d);
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }

    if (c.acao === "novoProjeto") {
        var em = EMPRESAS[c.emp] ? c.emp : "";
        if (!em) return json({ erro: "Empresa inválida." }, 400);
        var cls = await lerJ(env, chavesAt(em).CLIENTES, []);
        var cl = (Array.isArray(cls) ? cls : []).filter(function (x) { return x && x.id === c.clienteId; })[0];
        if (!cl) return json({ erro: "Esse cliente não existe mais nos Atendimentos." }, 404);
        var meta = limparMeta(c), agora = Date.now();
        var p = Object.assign({ id: agora.toString(36) + Math.random().toString(36).slice(2, 6), emp: em, clienteId: cl.id, clienteNome: linha(cl.nome, 80), criadoEm: agora }, meta);
        var nd = { servicos: (Array.isArray(c.servicos) ? c.servicos : []).slice(0, 80).map(limpar), proj: p, painel: "" };
        var pu = linha(c.painel, 300);
        if (pu && /^https:\/\/[^\s"'<>]+$/i.test(pu)) nd.painel = pu;
        await gravar(env, nd, "automacao:proj:" + p.id);
        await indice(env, p, nd.servicos.length);
        return json({ ok: true, id: p.id });
    }
    if (c.acao === "projeto" || c.acao === "apagarProjeto") {
        if (!d.proj) return json({ erro: "Abra um projeto primeiro." }, 400);
        if (c.acao === "apagarProjeto") {
            await env.DADOS.delete(chave);
            await indice(env, d.proj, 0, true);
            return json({ ok: true, apagado: true });
        }
        Object.assign(d.proj, limparMeta(c), { editadoEm: Date.now() });
        await guardar();
        return resposta(d);
    }

    if (c.acao === "salvar") {
        var it = limpar(c.item), i = d.servicos.map(function (x) { return x.id; }).indexOf(it.id);
        if (i < 0 && d.servicos.length >= 80) return json({ erro: "Chegou no máximo de cartões." }, 400);
        if (i >= 0) d.servicos[i] = it; else d.servicos.push(it);
        await guardar();
        return resposta(d);
    }
    if (c.acao === "apagar") {
        var antes = d.servicos.length;
        d.servicos = d.servicos.filter(function (x) { return x.id !== c.id; });
        if (d.servicos.length === antes) return json({ erro: "Esse cartão não existe mais." }, 404);
        await guardar();
        return resposta(d);
    }
    if (c.acao === "mover") {
        var p = d.servicos.map(function (x) { return x.id; }).indexOf(c.id), n = p + (c.dir < 0 ? -1 : 1);
        if (p < 0) return json({ erro: "Esse cartão não existe mais." }, 404);
        if (n >= 0 && n < d.servicos.length) { var tmp = d.servicos[p]; d.servicos[p] = d.servicos[n]; d.servicos[n] = tmp; await guardar(); }
        return resposta(d);
    }
    if ((c.acao === "importar" || c.acao === "juntar") && chave !== CHAVE) return json({ erro: "Isso é só da Automação da casa." }, 400);
    if (c.acao === "importar") {
        if (d.servicos.length) return json({ erro: "As anotações já estão aqui." }, 409);
        if (!Array.isArray(c.servicos) || !c.servicos.length) return json({ erro: "Nada para trazer." }, 400);
        d.servicos = c.servicos.slice(0, 80).map(limpar);
        await guardar();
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
        await guardar();
        return resposta(d);
    }
    if (c.acao === "painel") {
        var u = linha(c.url, 300);
        if (u && !/^https:\/\/[^\s"'<>]+$/i.test(u)) return json({ erro: "O endereço do painel precisa começar com https://" }, 400);
        d.painel = u;
        await guardar();
        return resposta(d);
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
