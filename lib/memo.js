/* =========================================================
   ⚡ SITE MAIS LEVE NO PLANO GRÁTIS DA CLOUDFLARE (Farley, 02/jan/2027: "o site tá dando muito erro e travando...
   quero ver a possibilidade de continuar com ele grátis").

   O erro 1102 ("Worker exceeded resource limits") vem do limite de tempo de processador do plano grátis (10 ms por
   acesso). Medido em 02/jan com os dados de verdade: abrir o Financeiro gastava ~55-90 ms, o dashboard ~80 ms, as
   Assinaturas ~50-65 ms, a Agenda ~30-50 ms. Boa parte disso era ler o caixa geral (1 MB, 3.500 movimentos) de novo
   várias vezes no mesmo acesso e refazer as mesmas contas a cada clique.

   Duas ajudas, as duas só guardam na memória do próprio servidor (nada muda no KV):

   1) lerJSONLeitura(env, chave): a mesma chave lida de novo com o mesmo texto devolve o que já foi lido, sem ler
      tudo outra vez. É SÓ PARA LER: quem vai mudar e gravar continua usando a leitura normal (lerCaixa etc.).

   2) respostaGuardada(context, calcular): para as telas que só mostram (GET). Guarda a resposta e quais chaves do KV
      ela leu. No próximo acesso igual (mesma pessoa, mesmo endereço, mesmo dia), relê só essas chaves: se nenhuma
      mudou, devolve a mesma resposta sem refazer as contas. Mudou qualquer coisa (ou passaram 10 minutos) → faz de
      novo. Se a tela usar outra coisa além do KV (banco do WhatsApp, fotos), não guarda.
   ========================================================= */

import { conferirAcesso } from "./acesso.js";

/* ---------- 1) leitura compartilhada ---------- */
var LIDOS = {};   // chave → { t, d }
export async function lerJSONLeitura(env, chave, padrao) {
    var t = await env.DADOS.get(chave);
    if (t == null) return padrao;
    var m = LIDOS[chave];
    if (m && m.t === t) return m.d;
    var d; try { d = JSON.parse(t); } catch (e) { return padrao; }
    if (env.__CONGELAR) congelar(d);   /* só nos testes: acusa quem tenta mudar o que é só para ler */
    LIDOS[chave] = { t: t, d: d };
    return d;
}

export function congelarSe(env, o) { return env && env.__CONGELAR ? congelar(o) : o; }
function congelar(o) { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { congelar(o[k]); }); } return o; }

/* Contas feitas em cima de um objeto lido (ex.: os movimentos do caixa): refeitas só quando o objeto muda */
var DERIV = new WeakMap();
export function derivado(obj, nome, fazer) {
    if (!obj || typeof obj !== "object") return fazer();
    var m = DERIV.get(obj); if (!m) { m = {}; DERIV.set(obj, m); }
    if (!(nome in m)) m[nome] = fazer();
    return m[nome];
}

/* ---------- 2) resposta guardada ---------- */
var GUARDADAS = [];          // [{ chave, lidas: {k: texto}, em, status, headers, corpo }]
var MAX = 8, VALE_MS = 10 * 60000, MAX_CORPO = 1500000;
var TEXTOS = {};             // último texto visto de cada chave (o mesmo texto fica uma vez só na memória)

function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
function unico(k, t) { var v = TEXTOS[k]; if (v === t) return v; TEXTOS[k] = t; return t; }

/* A lista de chaves (ex.: as encomendas da Sports) fica guardada 60 s: o próprio KV já pode levar até 60 s para mostrar
   uma chave nova na lista, e o plano grátis só dá 1.000 listas por dia. */
var LISTAS = {};
function listar(kv, o) {
    var k = JSON.stringify(o || {}), m = LISTAS[k];
    if (m && Date.now() - m.em < 60000) return m.p;
    var p = kv.list(o).then(function (l) { return { keys: l.keys, list_complete: l.list_complete, cursor: l.cursor }; });
    LISTAS[k] = { em: Date.now(), p: p };
    p.catch(function () { delete LISTAS[k]; });
    return p;
}
function assinaturaLista(l) { return (l.list_complete ? "1" : "0") + "|" + (l.cursor || "") + "|" + l.keys.map(function (x) { return x.name; }).join(","); }

/* Marcas de "já rodei agora há pouco" (mudam a cada acesso e não mudam o que a tela mostra): não contam para conferir */
var MARCAS = /^(agenda:horaauto:em|sports:site:sync|agenda:cache:sports:lendo|cmidia:r2uso:contando)$/;

function envGravando(env, reg) {
    var kv = env.DADOS;
    var dados = {
        get: async function (k, o) {
            var tipo = typeof o === "string" ? o : (o && o.type) || "text";
            if (tipo !== "text" && tipo !== "json") { reg.naoGuardar = true; return kv.get(k, o); }
            var t = await kv.get(k);
            if (!(k in reg.lidas) && !MARCAS.test(k)) reg.lidas[k] = t == null ? null : unico(k, t);
            if (t == null || tipo === "text") return t;
            return JSON.parse(t);
        },
        getWithMetadata: function (k, o) { reg.naoGuardar = true; return kv.getWithMetadata(k, o); },
        list: async function (o) {
            var l = await listar(kv, o), k = JSON.stringify(o || {});
            if (!(k in reg.listas)) reg.listas[k] = assinaturaLista(l);
            return l;
        },
        put: function (k, v, o) { reg.gravou = true; return kv.put(k, v, o); },
        delete: function (k) { reg.gravou = true; return kv.delete(k); }
    };
    return new Proxy(env, {
        get: function (alvo, p) {
            if (p === "DADOS") return dados;
            var v = alvo[p];
            /* outra ligação (D1, R2, serviço): a resposta depende de algo que não dá para conferir → não guarda */
            if (v && typeof v === "object" && p !== "ASSETS") reg.naoGuardar = true;
            return v;
        }
    });
}

async function aindaVale(env, g) {
    if (Date.now() - g.em > VALE_MS) return false;
    var ls = Object.keys(g.listas);
    var lr = await Promise.all(ls.map(function (k) { return listar(env.DADOS, JSON.parse(k)); }));
    for (var j = 0; j < ls.length; j++) if (assinaturaLista(lr[j]) !== g.listas[ls[j]]) return false;
    var ks = Object.keys(g.lidas);
    var ts = await Promise.all(ks.map(function (k) { return env.DADOS.get(k); }));
    for (var i = 0; i < ks.length; i++) {
        var t = ts[i] == null ? null : unico(ks[i], ts[i]);
        if (t !== g.lidas[ks[i]]) return false;
    }
    return true;
}

export async function respostaGuardada(context, calcular) {
    var env = context.env, req = context.request;
    if (!env || !env.DADOS || req.method !== "GET") return calcular(context);
    var acesso = null;
    try { acesso = await conferirAcesso(req, env); } catch (e) {}
    if (!acesso || acesso.erro) return calcular(context);
    var u = new URL(req.url);
    var chave = (acesso.papel || "admin") + "|" + (acesso.nome || acesso.email || "") + "|" + hojeBR() + "|" + u.pathname + u.search;
    for (var i = 0; i < GUARDADAS.length; i++) {
        var g = GUARDADAS[i];
        if (g.chave !== chave) continue;
        var ok = false; try { ok = await aindaVale(env, g); } catch (e) {}
        if (ok) {
            GUARDADAS.splice(i, 1); GUARDADAS.unshift(g);
            var h = new Headers(g.headers); h.set("x-guardada", "1");
            return new Response(g.corpo, { status: g.status, headers: h });
        }
        GUARDADAS.splice(i, 1);
        break;
    }
    var reg = { lidas: {}, listas: {}, naoGuardar: false, gravou: false }, em = Date.now();
    var ctx2 = Object.assign({}, context, { env: envGravando(env, reg) });
    var res = await calcular(ctx2);
    if (!res || res.status !== 200 || reg.naoGuardar || res.headers.has("Set-Cookie")) return res;
    var corpo = await res.text();
    if (corpo.length <= MAX_CORPO && (Object.keys(reg.lidas).length || Object.keys(reg.listas).length)) {
        GUARDADAS = GUARDADAS.filter(function (x) { return x.chave !== chave; });
        GUARDADAS.unshift({ chave: chave, lidas: reg.lidas, listas: reg.listas, em: em, status: res.status, headers: Array.from(res.headers.entries()), corpo: corpo });
        if (GUARDADAS.length > MAX) GUARDADAS.length = MAX;
    }
    return new Response(corpo, { status: res.status, headers: res.headers });
}

/* Depois de gravar algo, as respostas guardadas deste servidor são conferidas de novo no próximo acesso de qualquer
   jeito (o texto no KV mudou). Esta função só serve para limpar tudo na hora, se precisar. */
export function esquecerRespostas() { GUARDADAS = []; }
