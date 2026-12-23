/* =========================================================
   /api/admin/zap — 📲 WhatsApp automático dos eventos (só o administrador; lib/zap.js explica tudo)
     GET                                   { config (sem a chave), temChave, fila (resumo), estado (marcas, registro) }
     GET ?chave=1                          também devolve a chave do n8n (para copiar)
     POST { acao: "config", ... }          modo (desligado | teste | ligado), numeroTeste, de, ate, porVez, tipos
     POST { acao: "chave", chave }         grava a chave colada; sem chave, cria uma nova
     POST { acao: "fila", fila, exemplo }  o painel grava a fila montada e o exemplo (só grava se mudou)
     POST { acao: "exemplo", ev }          manda agora um exemplo de cada tipo para o número de teste
     POST { acao: "testar-de-novo" }       esquece os exemplos já mandados no modo teste
     POST { acao: "tirar-falhas" }         tenta de novo o que falhou 3 vezes
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../../lib/acesso.js";
import { CHAVE_CONFIG, CHAVE_FILA, CHAVE_ESTADO, CHAVE_EXEMPLO, MODOS, lerJSON, configPadrao, estadoPadrao, novaChave, agoraBR } from "../../../lib/zap.js";

var ID_EV = /^[a-z0-9][a-z0-9-]{0,79}$/;
var QUANDO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
var DIA = /^(\d{4}-\d{2}-\d{2})?$/;

function txt(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0009\u000B-\u001F]/g, "").slice(0, max); }

async function preparar(context) {
    var acesso = await conferirAcesso(context.request, context.env);
    if (acesso.erro) return { resposta: json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status) };
    if (soAdmin(acesso)) return { resposta: json({ erro: "🔒 O WhatsApp automático é só do Farley.", codigo: "operador" }, 403) };
    if (!context.env.DADOS) return { resposta: json({ erro: "Falta o KV \"DADOS\".", codigo: "sem-kv" }, 503) };
    return { kv: context.env.DADOS };
}

function semChave(cfg) {
    var c = Object.assign({}, cfg);
    delete c.chave;
    return c;
}

function resumoFila(fila) {
    var r = {};
    Object.keys(fila || {}).forEach(function (ev) {
        var f = fila[ev] || {}, por = {};
        (f.itens || []).forEach(function (it) {
            var m = por[it.modo] = por[it.modo] || { n: 0, quando: it.quando, ate: it.ate };
            m.n++;
            if (it.quando < m.quando) m.quando = it.quando;
        });
        r[ev] = { titulo: f.titulo || ev, data: f.data || "", em: f.em || "", porModo: por };
    });
    return r;
}

function limparFila(f) {
    var saida = {}, total = 0;
    if (!f || typeof f !== "object" || Array.isArray(f)) return null;
    Object.keys(f).slice(0, 60).forEach(function (ev) {
        if (!ID_EV.test(ev) || !f[ev] || !Array.isArray(f[ev].itens)) return;
        var itens = [];
        f[ev].itens.forEach(function (it) {
            if (total >= 3000 || !it || MODOS.indexOf(it.modo) < 0) return;
            if (!QUANDO.test(it.quando || "") || !QUANDO.test(it.ate || "") || !DIA.test(it.dia || "")) return;
            var c = txt(it.c, 24), texto = txt(it.texto, 4000);
            if (!/^[A-Za-z0-9_-]+$/.test(c) || !texto.trim()) return;
            itens.push({ c: c, nome: txt(it.nome, 80), modo: it.modo, dia: it.dia || "", quando: it.quando, ate: it.ate, texto: texto });
            total++;
        });
        saida[ev] = { titulo: txt(f[ev].titulo, 120), data: txt(f[ev].data, 10), itens: itens };
    });
    return saida;
}

export async function onRequestGet(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;
    var url = new URL(context.request.url);
    var cfg = configPadrao(await lerJSON(p.kv, CHAVE_CONFIG, null));
    var est = estadoPadrao(await lerJSON(p.kv, CHAVE_ESTADO, null));
    var resp = {
        config: semChave(cfg), temChave: !!cfg.chave,
        fila: resumoFila(await lerJSON(p.kv, CHAVE_FILA, {})),
        marcas: est.marcas,
        log: est.log.slice(-150).reverse(),
        exemplos: est.extra.length,
        temExemplo: !!(await p.kv.get(CHAVE_EXEMPLO)),
        falhas: Object.keys(est.falhas).filter(function (k) { return est.falhas[k] >= 3; }).length,
        agora: agoraBR()
    };
    if (url.searchParams.get("chave") === "1") resp.chave = cfg.chave;
    return json(resp);
}

export async function onRequestPost(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;
    var corpo;
    try { corpo = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    var acao = corpo && corpo.acao;
    var cfg = configPadrao(await lerJSON(p.kv, CHAVE_CONFIG, null));

    if (acao === "config") {
        var novo = configPadrao(Object.assign({}, cfg, {
            modo: corpo.modo !== undefined ? corpo.modo : cfg.modo,
            numeroTeste: corpo.numeroTeste !== undefined ? corpo.numeroTeste : cfg.numeroTeste,
            de: corpo.de || cfg.de, ate: corpo.ate || cfg.ate,
            porVez: corpo.porVez || cfg.porVez,
            tipos: corpo.tipos && typeof corpo.tipos === "object" ? corpo.tipos : cfg.tipos
        }));
        novo.chave = cfg.chave;
        if (novo.modo !== "desligado" && !novo.chave) return json({ erro: "Primeiro grave a chave do n8n." }, 400);
        if (novo.modo === "teste" && !novo.numeroTeste) return json({ erro: "Para o modo Teste, coloque o seu número de WhatsApp." }, 400);
        if (novo.de >= novo.ate) return json({ erro: "O horário de começar tem que ser antes do de parar." }, 400);
        await p.kv.put(CHAVE_CONFIG, JSON.stringify(novo));
        return json({ ok: true, config: semChave(novo) });
    }

    if (acao === "chave") {
        var dada = String(corpo.chave || "").trim(), gerada = !dada;
        if (dada && !/^[A-Za-z0-9_-]{24,128}$/.test(dada)) return json({ erro: "Essa chave não parece certa: ela tem pelo menos 24 letras e números, sem espaços." }, 400);
        cfg.chave = dada || novaChave();
        await p.kv.put(CHAVE_CONFIG, JSON.stringify(cfg));
        return json({ ok: true, chave: gerada ? cfg.chave : undefined });
    }

    if (acao === "fila") {
        var fila = limparFila(corpo.fila);
        if (!fila) return json({ erro: "Fila inválida." }, 400);
        /* Exemplo (textos com um convidado de mentira, para o teste funcionar mesmo sem evento futuro) */
        var ex = corpo.exemplo && typeof corpo.exemplo === "object" && Array.isArray(corpo.exemplo.itens) ? {
            titulo: txt(corpo.exemplo.titulo, 120), data: txt(corpo.exemplo.data, 10),
            itens: corpo.exemplo.itens.filter(function (it) { return it && MODOS.indexOf(it.modo) >= 0 && String(it.texto || "").trim(); })
                .slice(0, 4).map(function (it) { return { modo: it.modo, nome: txt(it.nome, 80), texto: txt(it.texto, 4000) }; })
        } : null;
        if (ex && ex.itens.length) {
            var exAntes = await p.kv.get(CHAVE_EXEMPLO);
            if (exAntes !== JSON.stringify(ex)) await p.kv.put(CHAVE_EXEMPLO, JSON.stringify(ex));
        }
        var em = agoraBR();
        var antes = await lerJSON(p.kv, CHAVE_FILA, {}) || {};
        var igual = function (a, b) { return JSON.stringify((a || {}).itens || []) === JSON.stringify((b || {}).itens || []) && (a || {}).titulo === (b || {}).titulo; };
        var mudou = Object.keys(fila).length !== Object.keys(antes).length;
        Object.keys(fila).forEach(function (ev) {
            if (igual(fila[ev], antes[ev])) fila[ev].em = antes[ev].em || em;
            else { fila[ev].em = em; mudou = true; }
        });
        if (!mudou) return json({ ok: true, nada: true });
        await p.kv.put(CHAVE_FILA, JSON.stringify(fila));
        return json({ ok: true });
    }

    var est = estadoPadrao(await lerJSON(p.kv, CHAVE_ESTADO, null));

    if (acao === "exemplo") {
        if (cfg.modo === "desligado") return json({ erro: "Ponha no modo Teste primeiro." }, 400);
        if (!cfg.numeroTeste) return json({ erro: "Falta o seu número de teste." }, 400);
        var f = await lerJSON(p.kv, CHAVE_FILA, {}) || {};
        var ev = ID_EV.test(corpo.ev || "") && f[corpo.ev] ? corpo.ev : Object.keys(f).filter(function (k) { return (f[k].itens || []).length; })
            .sort(function (a, b) { return (f[a].data || "").localeCompare(f[b].data || ""); })[0];
        var fonte = ev ? f[ev] : await lerJSON(p.kv, CHAVE_EXEMPLO, null);
        if (!fonte || !(fonte.itens || []).length) return json({ erro: "Ainda não tem exemplo montado. Abra o painel dos eventos uma vez e volte aqui." }, 400);
        var vistos = {}, n = 0;
        (fonte.itens || []).forEach(function (it) {
            if (vistos[it.modo]) return;
            vistos[it.modo] = 1; n++;
            est.extra.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ev: ev || "exemplo", modo: it.modo, nome: it.nome, texto: it.texto });
        });
        est.extra = est.extra.slice(-12);
        await p.kv.put(CHAVE_ESTADO, JSON.stringify(est));
        return json({ ok: true, n: n, titulo: fonte.titulo || ev || "evento" });
    }

    if (acao === "testar-de-novo") {
        est.teste = {};
        Object.keys(est.falhas).forEach(function (k) { if (/^teste\|/.test(k)) delete est.falhas[k]; });
        await p.kv.put(CHAVE_ESTADO, JSON.stringify(est));
        return json({ ok: true });
    }

    if (acao === "tirar-falhas") {
        est.falhas = {};
        await p.kv.put(CHAVE_ESTADO, JSON.stringify(est));
        return json({ ok: true });
    }

    return json({ erro: "Ação desconhecida." }, 400);
}
