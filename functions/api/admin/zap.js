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
   🎄 Lista avulsa para todos os contatos (lib/zap-avulsa.js; GET devolve "avulsa"):
     POST { acao: "avulsa-montar" }        monta de novo a lista parada (não envia nada; o GET já monta na 1ª vez)
     POST { acao: "avulsa-textos", textos } grava as 5 mensagens ({nome} = primeiro nome)
     POST { acao: "avulsa-tirar", k, tirar } tira ou põe de volta um contato
     POST { acao: "avulsa-liberar", liberar } inicia (com { confirmar: true }) ou pausa
     POST { acao: "avulsa-apagar" }
   💼 Jarvis (empresas, lib/zap-jarvis.js):
     GET devolve também jarvis: { config, plano (o que vai sair nos próximos 35 dias), log, exemplos, falhas, testou }
     POST { acao: "jarvis-config", ... }   modo, numeroTeste, de, ate, dias, porVez, porDia, tipos
                                           (✅ ligado só com { confirmar: "LIGAR" } e depois de um teste que chegou)
     POST { acao: "jarvis-exemplo" }       manda agora as 4 mensagens de exemplo (dados de mentira) para o número de teste
     POST { acao: "jarvis-testar-de-novo" } / { acao: "jarvis-tirar-falhas" }
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../../lib/acesso.js";
import { CH_JCFG, CH_JEST, NUMERO_AGENTE, configJarvis, estadoJarvis, planoJarvis, exemplosJarvis, COBRANCAS_H4 } from "../../../lib/zap-jarvis.js";
import { lerDados as lerAssin } from "../../../lib/assinaturas.js";
import { lerContatos, atualizarContatos, tudoQueExiste } from "../../../lib/contatos.js";
import { CH_AV, avulsaPadrao, montarAvulsa, refazerTextos } from "../../../lib/zap-avulsa.js";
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
            var c = txt(it.c, 24), texto = txt(it.texto, 4000), tid = it.modo === "tarefa" ? txt(it.tid, 24) : "";
            if (!/^[A-Za-z0-9_-]+$/.test(c) || !texto.trim()) return;
            if (it.modo === "tarefa" && !/^[A-Za-z0-9_-]+$/.test(tid)) return;
            var novoIt = { c: c, nome: txt(it.nome, 80), modo: it.modo, dia: it.dia || "", quando: it.quando, ate: it.ate, texto: texto };
            if (tid) { novoIt.tid = tid; if (it.so === "conf") novoIt.so = "conf"; }
            /* ⏰ horário próprio da tarefa com o Bob (vale no lugar do horário do Bob) */
            if (/^([01]\d|2[0-3]):[0-5]\d$/.test(it.hd || "")) {
                novoIt.hd = it.hd; if (/^([01]\d|2[0-3]):[0-5]\d$/.test(it.ha || "") && it.ha > it.hd) novoIt.ha = it.ha;
                if (/^([01]\d|2[0-3]):[0-5]\d$/.test(it.lim || "")) novoIt.lim = it.lim;     // ⏰ até que horas no mesmo dia (padrão 22:00)
            }
            itens.push(novoIt);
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
    resp.numeros = NUMERO_AGENTE;
    resp.avulsa = avulsaPadrao(await lerJSON(p.kv, CH_AV, null));
    /* 🎄 A campanha de Natal já fica criada (parada) na primeira vez que a página abre */
    if (!resp.avulsa && !(await p.kv.get(CH_AV + ":apagada"))) {
        try { resp.avulsa = (await montarLista(p.kv, cfg, null)).lista; } catch (e) {}
    }
    try {
        var cj = configJarvis(await lerJSON(p.kv, CH_JCFG, null)), ej = estadoJarvis(await lerJSON(p.kv, CH_JEST, null));
        var hoje = resp.agora.slice(0, 10), ate = new Date(Date.now() - 3 * 3600000 + 35 * 86400000).toISOString().slice(0, 10);
        /* Só os tipos marcados (Farley, 24/dez/2026: tipo desmarcado não aparece na lista) */
        var plano = (await planoJarvis(context.env, hoje, ate, cj)).filter(function (x) { return !cj.tipos || cj.tipos[x.tipo]; }).map(function (x) {
            return { id: x.id, tipo: x.tipo, quando: x.quando, ate: x.ate, nome: x.nome, num: x.num, v: x.v, oque: x.oque, venc: x.venc, empresa: x.empresa,
                texto: x.texto, semNumero: !!x.semNumero, feito: ej.marcas[x.id] || "" };
        });
        resp.jarvis = { cobrancas: COBRANCAS_H4, cobAssin: !!cj.cobAssin, config: cj, plano: plano.slice(0, 300), total: plano.length, log: ej.log.slice(-150).reverse(), exemplos: ej.extra.length,
            falhas: Object.keys(ej.falhas).filter(function (k) { return ej.falhas[k] >= 3; }).length,
            testou: ej.log.some(function (l) { return l.teste && l.ok; }) };
    } catch (e) { resp.jarvis = { erro: "Não consegui montar a lista do H4: " + String(e && e.message || e).slice(0, 120) }; }
    return json(resp);
}

export async function onRequestPost(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;
    var corpo;
    try { corpo = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    var acao = corpo && corpo.acao;
    var cfg = configPadrao(await lerJSON(p.kv, CHAVE_CONFIG, null));

    if (/^jarvis-/.test(acao || "")) return jarvisPost(p.kv, corpo, acao, cfg);
    if (/^avulsa-/.test(acao || "")) return avulsaPost(p.kv, corpo, acao, cfg);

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

/* 💼 Jarvis: configurar e testar (nada vai para cliente sem o Farley ligar escrevendo LIGAR) */
async function jarvisPost(kv, corpo, acao, cfgSexta) {
    var cj = configJarvis(await lerJSON(kv, CH_JCFG, null));
    var ej = estadoJarvis(await lerJSON(kv, CH_JEST, null));
    if (acao === "jarvis-config") {
        var novo = configJarvis(Object.assign({}, cj, {
            modo: corpo.modo !== undefined ? corpo.modo : cj.modo,
            numeroTeste: corpo.numeroTeste !== undefined ? corpo.numeroTeste : cj.numeroTeste,
            de: corpo.de || cj.de, ate: corpo.ate || cj.ate,
            dias: Array.isArray(corpo.dias) ? corpo.dias : cj.dias,
            porVez: corpo.porVez || cj.porVez, porDia: corpo.porDia || cj.porDia,
            tipos: corpo.tipos && typeof corpo.tipos === "object" ? corpo.tipos : cj.tipos
        }));
        if (novo.modo !== "desligado" && !cfgSexta.chave) return json({ erro: "Primeiro grave a chave do n8n (embaixo, em 🔑 Chave do n8n)." }, 400);
        if (novo.numeroTeste && novo.numeroTeste === NUMERO_AGENTE.jarvis) return json({ erro: "O número de teste não pode ser o do próprio H4 (31 98883-6857). Use o seu pessoal." }, 400);
        if (novo.modo === "teste" && !novo.numeroTeste) return json({ erro: "Para o modo Teste, coloque o seu número de WhatsApp." }, 400);
        if (novo.de >= novo.ate) return json({ erro: "O horário de começar tem que ser antes do de parar." }, 400);
        if (!novo.dias.length) return json({ erro: "Escolha pelo menos um dia da semana." }, 400);
        if (novo.modo === "ligado" && cj.modo !== "ligado") {
            if (!ej.log.some(function (l) { return l.teste && l.ok; })) return json({ erro: "Antes de ligar, faça pelo menos um teste que chegou no seu número." }, 400);
            if (String(corpo.confirmar || "").trim().toUpperCase() !== "LIGAR") return json({ erro: "Para ligar de verdade, escreva LIGAR." }, 400);
            novo.ligadoEm = agoraBR();
        }
        if (novo.modo !== "ligado") novo.ligadoEm = "";
        await kv.put(CH_JCFG, JSON.stringify(novo));
        return json({ ok: true, config: novo });
    }
    if (acao === "jarvis-exemplo") {
        if (cj.modo === "desligado") return json({ erro: "Ponha o H4 no 🧪 Teste primeiro." }, 400);
        if (!cj.numeroTeste) return json({ erro: "Falta o seu número de teste." }, 400);
        var as = null; try { as = await lerAssin({ DADOS: kv }); } catch (e) {}
        var ex = exemplosJarvis(agoraBR().slice(0, 10), as && as.pix && as.pix.chave ? as.pix : null);
        ex.forEach(function (x) { ej.extra.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo: x.tipo, nome: x.nome, texto: x.texto }); });
        ej.extra = ej.extra.slice(-12);
        await kv.put(CH_JEST, JSON.stringify(ej));
        return json({ ok: true, n: ex.length });
    }
    if (acao === "jarvis-testar-de-novo") {
        ej.teste = {};
        Object.keys(ej.falhas).forEach(function (k) { if (/^jarvis\|teste\|/.test(k)) delete ej.falhas[k]; });
        await kv.put(CH_JEST, JSON.stringify(ej));
        return json({ ok: true });
    }
    if (acao === "jarvis-tirar-falhas") {
        ej.falhas = {};
        await kv.put(CH_JEST, JSON.stringify(ej));
        return json({ ok: true });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}

async function montarLista(kv, cfg, antes) {
    var contatos = (await lerContatos(kv)) || await atualizarContatos(kv, [], function () { return tudoQueExiste(kv); });
    var cj = configJarvis(await lerJSON(kv, CH_JCFG, null));
    var m = montarAvulsa(contatos, [NUMERO_AGENTE.sexta, NUMERO_AGENTE.jarvis, cfg.numeroTeste, cj.numeroTeste], antes);
    await kv.put(CH_AV, JSON.stringify(m.lista));
    await kv.delete(CH_AV + ":apagada");
    return m;
}

/* 🎄 Lista avulsa: conferir, editar e iniciar (nada sai sem o Farley apertar Iniciar disparos) */
async function avulsaPost(kv, corpo, acao, cfg) {
    var a = avulsaPadrao(await lerJSON(kv, CH_AV, null));
    if (acao === "avulsa-montar") {
        if (a && a.liberado) return json({ erro: "Os disparos estão ligados. Pause antes de montar de novo." }, 400);
        var m = await montarLista(kv, cfg, a);
        return json({ ok: true, resumo: m.resumo });
    }
    if (!a) return json({ erro: "Monte a lista primeiro." }, 400);
    if (acao === "avulsa-tirar") {
        var it = a.itens.filter(function (x) { return x.k === String(corpo.k || ""); })[0];
        if (!it) return json({ erro: "Contato não está na lista." }, 400);
        it.tirado = corpo.tirar !== false;
        await kv.put(CH_AV, JSON.stringify(a));
        return json({ ok: true });
    }
    if (acao === "avulsa-textos") {
        if (a.liberado) return json({ erro: "Pause os disparos antes de mudar as mensagens." }, 400);
        var tx = Array.isArray(corpo.textos) ? corpo.textos.map(function (t) { return txt(t, 1000).trim(); }) : [];
        if (tx.length !== 5 || tx.some(function (t) { return !t; })) return json({ erro: "Preencha as 5 mensagens." }, 400);
        a.textos = tx; refazerTextos(a);
        await kv.put(CH_AV, JSON.stringify(a));
        return json({ ok: true });
    }
    if (acao === "avulsa-liberar") {
        if (corpo.liberar) {
            if (corpo.confirmar !== true) return json({ erro: "Confirme para iniciar." }, 400);
            a.liberado = true; a.liberadoEm = agoraBR();
        } else a.liberado = false;
        await kv.put(CH_AV, JSON.stringify(a));
        return json({ ok: true });
    }
    if (acao === "avulsa-apagar") {
        if (a.liberado) return json({ erro: "Pause antes de apagar." }, 400);
        await kv.delete(CH_AV);
        await kv.put(CH_AV + ":apagada", "1");
        return json({ ok: true });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
