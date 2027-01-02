/* =========================================================
   /api/fin-me — 🧮 Conferir com o Minhas Economias (Farley, 30/dez/2026). Só o administrador. Regras: lib/conferir-me.js.
     GET                                    itens do Minhas Economias lado a lado com o site e o Pluggy
     POST { acao: "importar", itens, conta } troca a lista do Minhas Economias (o que já foi decidido fica)
     POST { acao: "conta", conta }          qual conta do Financeiro é o Mercado Pago do Farley
     POST { acao: "escolher", id, fonte }   "site" | "pluggy" | "me": o nome (e, no lançado à mão, valor e dia) desse passa
                                            a valer nos outros registros da linha que dá para mudar aqui (backup antes)
     POST { acao: "escolher", id, fonte: "meu", nome }  ✏️ um nome escrito por ele vale nos registros da linha
     POST { acao: "colocar", id, nome? }           põe no site: vez futura que repete = tarefa que repete no grupo 💰 Financeiro
                                            com 💸/💵 (entra nas Projeções todo mês); o resto = lançamento no caixa geral
                                            (já aconteceu e está consolidado lá = pago; senão, em aberto no dia)
     POST { acao: "recorrencia", id, rec, cada } muda de quanto em quanto tempo repete ("mes" + cada 2 = a cada 2 meses)
     POST { acao: "par", id, pluggy }      troca o movimento do banco que faz par com o item (id, "-" = nenhum, "" = automático)
     POST { acao: "sugerir", id }          ✨ 3 nomes sugeridos pela IA (Gemini) no padrão dos nomes que ele já usa; não salva nada
     POST { acao: "dividir", id, partes: [{nome, v}] }  ✂️ separa um item em partes (a soma tem que dar o valor do item)
     POST { acao: "ignorar", id }           some da lista de pendentes sem mudar nada
     POST { acao: "desfazer", id }          volta o que esta tela fez naquele item
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, hojeBrasilia, gravar, CH_DADOS, limparTarefa, novoId, usarFeriados, ajustarUtil } from "../../lib/agenda.js";
import { feriadosDe, FERIADOS_LOCAIS_PADRAO } from "../../lib/feriados.js";
import { lerCaixa, gravarCaixa, novoLanc, CH_CAIXA, encomendasSports } from "../../lib/caixa.js";
import { juntarTudo } from "../../lib/financeiro.js";
import { lerFin } from "../../lib/fin-config.js";
import { backupAntes } from "../../lib/backup.js";
import { lerMe, gravarMe, limparItemMe, comparar, contasMP } from "../../lib/conferir-me.js";

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }

/* ⚡ 02/jan/2027: o que só mostra (GET) fica guardado enquanto nada mudar no KV (lib/memo.js, plano grátis da Cloudflare) */
export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}
async function calcular(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O Financeiro é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var hoje = hojeBrasilia(), autor = acesso.nome || "Farley";
    var me = await lerMe(env), cfg = await lerFin(env), mps = contasMP(cfg);
    if (!me.conta || !mps.some(function (c) { return c.id === me.conta; })) me.conta = mps[0] ? mps[0].id : "";

    async function linhas() {
        var dados = await lerDados(env), j = await juntarTudo(env, dados, hoje.slice(0, 4));
        /* 👕 pagamentos das vendas da Sports perto das datas (para dar a venda como já ligada ao Pix) */
        var vendas = [];
        try { (await encomendasSports(env)).forEach(function (e) { if (e.status === "cancelado" || e.paraEstoque) return; (e.pagamentos || []).forEach(function (pg) { if (pg.valor > 0 && /^\d{4}-\d{2}-\d{2}$/.test(pg.data || "")) vendas.push({ numero: e.numero, nome: linha(e.nome, 60), v: Math.round(pg.valor * 100) / 100, dia: pg.data }); }); }); } catch (e) {}
        /* ⇄ transferências do site que saem ou chegam nesta conta */
        var nomeC = {}; cfg.contas.forEach(function (c) { nomeC[c.id] = c.nome; });
        var curto = function (id) { return String(nomeC[id] || id).replace(/\s*\(.*$/, "").replace(/ Conta.*$/i, "").trim(); };
        var transfs = (cfg.transf || []).filter(function (t) { return t && t.v > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.dia || "") && (t.de === me.conta || t.para === me.conta); })
            .map(function (t) { return { dia: t.dia, v: t.v, tipo: t.para === me.conta ? "entrada" : "saida", desc: "⇄ Transferência " + curto(t.de) + " → " + curto(t.para) }; });
        return comparar(me, j.todos, me.conta, vendas, transfs);
    }
    /* ✏️ o nome que ele já escolheu para um item vale para as outras vezes do mesmo item (Farley, 31/dez/2026: seguro de vida
       de dezembro com o nome dele, o de janeiro veio de novo do Minhas Economias com o nome de lá) */
    function propagarNomes() {
        var por = {}, mudou = false;
        function ch(x) { return String(x.desc || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "") + "|" + x.tipo + "|" + (x.parteDe ? x.v : ""); }
        me.itens.slice().sort(function (a, b) { return a.dia < b.dia ? -1 : 1; }).forEach(function (x) { if (x.nome) por[ch(x)] = x.nome; });
        me.itens.forEach(function (x) { var n = por[ch(x)]; if (!x.nome && n) { x.nome = n; mudou = true; } });
        return mudou;
    }
    if (propagarNomes()) await gravarMe(env, me);
    async function resposta() {
        return json({ ok: true, conta: me.conta, contas: mps, em: me.em || 0, linhas: await linhas(), hoje: hoje });
    }
    if (request.method === "GET") return resposta();
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var c; try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }

    if (c.acao === "importar") {
        if (!Array.isArray(c.itens) || !c.itens.length) return json({ erro: "Nenhum item para importar." }, 400);
        var vistos = {}, lista = [];
        c.itens.slice(0, 800).forEach(function (x, i) {
            var it = limparItemMe(Object.assign({}, x, { n: 0 }), i); if (!it) return;
            /* dois itens iguais no mesmo dia (ex.: duas vezes "Supranet vovo"): numera */
            var base = it.id.replace(/-\d+$/, ""), n = vistos[base] = (vistos[base] || 0) + 1; it.id = base + "-" + n;
            lista.push(it);
        });
        if (!lista.length) return json({ erro: "Nenhum item válido." }, 400);
        var ids = {}, velhos = {}; me.itens.forEach(function (x) { velhos[x.id] = x; });
        lista.forEach(function (x) { ids[x.id] = 1; var o = velhos[x.id]; if (o) { if (o.nome) x.nome = o.nome; if (o.cada && !x.cada) x.cada = o.cada; } });
        Object.keys(me.feitos).forEach(function (k) { if (!ids[k] && me.feitos[k].acao === "ignorar") delete me.feitos[k]; });
        var dv = me.divididos || {};
        lista = [].concat.apply([], lista.map(function (x) { var pts = dv[x.id]; return pts ? pts.map(function (pt, i) { return Object.assign({}, x, { id: x.id + "-p" + (i + 1), v: pt.v, nome: pt.nome, parteDe: x.id }); }) : [x]; }));
        me.itens = lista; me.em = Date.now();
        if (c.conta && mps.some(function (x) { return x.id === c.conta; })) me.conta = c.conta;
        await gravarMe(env, me);
        return json({ ok: true, importados: lista.length });
    }
    if (c.acao === "conta") {
        if (!mps.some(function (x) { return x.id === c.conta; })) return json({ erro: "Conta inválida." }, 400);
        me.conta = c.conta; await gravarMe(env, me); return resposta();
    }

    var item = me.itens.filter(function (x) { return x.id === c.id; })[0];
    if (!item) return json({ erro: "Esse item não existe mais. Atualize a página." }, 404);

    /* 🔁 de quanto em quanto tempo repete (ex.: celular da vó a cada 2 meses) */
    if (c.acao === "recorrencia") {
        var rec = c.rec === "mes" || c.rec === "ano" ? c.rec : "", cada = rec === "mes" && +c.cada > 1 ? Math.min(12, +c.cada | 0) : 0;
        item.rec = rec; item.cada = cada; await gravarMe(env, me); return resposta();
    }
    /* 🔗 trocar o par do banco (Pluggy) deste item: id do lançamento do banco, ou "-" = nenhum, ou "" = automático */
    if (c.acao === "par") {
        var fp = me.feitos[item.id];
        if (fp && fp.acao && fp.acao !== "ignorar") return json({ erro: "Esse item já foi resolvido: use ↩ Desfazer antes de trocar o par." }, 400);
        var par = String(c.pluggy || "").slice(0, 60), antigo = fp && fp.parP;
        if (!par) { if (fp && fp.parP) { delete fp.parP; if (!fp.acao) delete me.feitos[item.id]; } }
        else me.feitos[item.id] = Object.assign(fp || {}, { parP: par });
        /* 💳 um pagamento do banco para mais de uma conta (Farley, 31/dez/2026: "manter um pagamento só, ligado às duas contas, e na
           descrição mostrar as duas"): o nome do movimento do banco vira "conta 1 + conta 2". Conta uma vez só (é um movimento).
           Voltando a ter uma conta só (ou nenhuma), volta o nome que o banco mandou. */
        me.descOrig = me.descOrig || {};
        var cxP = await lerCaixa(env), mudouP = false;
        [antigo, par].filter(function (x, i, l) { return x && x !== "-" && l.indexOf(x) === i; }).forEach(function (bid) {
            var l = cxP.lanc.filter(function (x) { return x.id === bid; })[0]; if (!l) return;
            var grupo = me.itens.filter(function (x) { var q = me.feitos[x.id]; return q && q.parP === bid; });
            if (grupo.length >= 2) {
                if (me.descOrig[bid] == null) me.descOrig[bid] = l.desc || "";
                var nd = linha(grupo.map(function (x) { return (x.nome || x.desc).replace(/\s*R\$[\d.,]+.*$/, "").trim(); }).join(" + "), 120);
                if (l.desc !== nd) { l.desc = nd; mudouP = true; }
            } else if (me.descOrig[bid] != null) { l.desc = me.descOrig[bid]; delete me.descOrig[bid]; mudouP = true; }
        });
        if (mudouP) { await backupAntes(env, "conferirME", await lerCaixa(env), CH_CAIXA); await gravarCaixa(env, cxP); }
        await gravarMe(env, me); return resposta();
    }
    /* ✨ Sugerir nome (Farley, 31/dez/2026: "eu clico e a IA me sugere o nome... para padronizar"): Gemini, com os nomes que
       ele já escolheu como exemplo do padrão. Só sugere: nada é salvo até ele apertar ✓ Vale o meu nome ou ➕ Colocar no site. */
    if (c.acao === "sugerir") {
        var lnS = (await linhas()).filter(function (x) { return x.me.id === item.id; })[0] || {};
        var exemplos = me.itens.filter(function (x) { return x.nome; }).map(function (x) { return x.nome; });
        try { (await lerCaixa(env)).lanc.filter(function (l) { return !l.bco && !/^banco:/.test(l.origem || "") && l.desc && l.dia >= "2026-10-01"; }).slice(-60).forEach(function (l) { exemplos.push(l.desc); }); } catch (e) {}
        exemplos = exemplos.filter(function (x, i, l) { return l.indexOf(x) === i; }).slice(-50);
        var base = item.desc.replace(/\s*R\$[\d.,]+/g, "").replace(/\s*-?\s*Vencimento.*$/i, "").replace(/\s+/g, " ").trim();
        var simples = { sugestoes: [base], simples: true };
        if (!env.GEMINI_API_KEY) return json(simples);
        var pedido = "Você ajuda a padronizar os nomes dos lançamentos do controle financeiro de uma família e de uma pequena empresa (Azul Marinho: informática, assinaturas de streaming, camisas, SKY, contas da casa).\n" +
            "Sugira 3 nomes curtos (no máximo 60 caracteres) para o lançamento abaixo, seguindo o MESMO PADRÃO dos exemplos (ordem das palavras, separadores, maiúsculas). " +
            "Use só o que está nos dados: não invente pessoas, valores ou serviços. Não coloque valor nem data no nome.\n" +
            "Responda só com JSON: {\"sugestoes\": [\"...\", \"...\", \"...\"]}\n\n" +
            "Exemplos de nomes que ele já usa:\n" + (exemplos.join("\n") || "(nenhum ainda)") + "\n\nLançamento:\n" +
            "Minhas Economias: " + item.desc + " (categoria: " + (item.cat || "-") + ")\n" +
            (lnS.site ? "Site: " + lnS.site.desc + (lnS.site.quem ? " (" + lnS.site.quem + ")" : "") + "\n" : "") +
            (lnS.pluggy ? "Banco: " + lnS.pluggy.desc + "\n" : "") +
            (item.tipo === "saida" ? "É um gasto" : "É uma entrada") + (item.rec ? ", que repete " + (item.rec === "ano" ? "todo ano" : item.cada > 1 ? "a cada " + item.cada + " meses" : "todo mês") : "") + ".";
        /* modelo principal e o leve de reserva (como a transcrição dos áudios); cota cheia (429) → espera um pouco e tenta o outro */
        var modelos = [env.GEMINI_MODEL || "gemini-3.5-flash"]; if (modelos[0] !== "gemini-3.5-flash-lite") modelos.push("gemini-3.5-flash-lite");
        modelos.push(modelos[modelos.length - 1]);   // uma última tentativa no leve, depois de esperar
        var aviso = "", fimS = Date.now() + 22000;
        for (var mi = 0; mi < modelos.length && Date.now() < fimS; mi++) {
            if (mi === 2) await new Promise(function (ok) { setTimeout(ok, 4000); });
            try {
                var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, Math.max(3000, fimS - Date.now()));
                var rg = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modelos[mi] + ":generateContent", {
                    method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
                    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: pedido }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 2048, responseMimeType: "application/json" } })
                });
                clearTimeout(tm);
                var dg = await rg.json().catch(function () { return {}; });
                if (!rg.ok) {
                    var det = String((dg.error && dg.error.message) || "");
                    aviso = rg.status === 429 ? (/per ?day|PerDay|daily/i.test(det) ? "A IA grátis do Google (Gemini) já usou tudo que pode hoje; volta amanhã." : "A IA grátis do Google (Gemini) recebeu muitos pedidos seguidos; espere um minuto e aperte de novo.") : "A IA não respondeu agora.";
                    continue;
                }
                var tx = ((((dg.candidates || [])[0] || {}).content || {}).parts || []).map(function (p) { return p.text || ""; }).join("");
                var jg = {}; try { jg = JSON.parse(tx.replace(/^```json|```$/g, "").trim()); } catch (e) {}
                var sg = (Array.isArray(jg.sugestoes) ? jg.sugestoes : []).map(function (x) { return linha(x, 80); }).filter(Boolean).slice(0, 3);
                if (sg.length) return json({ sugestoes: sg });
            } catch (e) { aviso = "A IA demorou para responder."; }
        }
        return json(Object.assign(simples, { aviso: (aviso || "A IA não respondeu agora.") + " Por enquanto, uma sugestão simples." }));
    }
    /* ✏️ só guardar o nome (vale quando ele apertar ➕ Colocar no site, ou já vale nos registros com ✓ Vale o meu nome) */
    if (c.acao === "nome") { item.nome = linha(c.nome, 120); await gravarMe(env, me); return resposta(); }
    /* ✂️ Separar um item do Minhas Economias em partes (Farley, 31/dez/2026: Tríade R$ 249,70 = 3 faturas: a dele R$ 99,90 e
       duas de R$ 74,90). As partes ficam com o mesmo dia, a mesma repetição e o nome de cada uma; numa nova leitura do Minhas
       Economias a separação volta sozinha (me.divididos). */
    if (c.acao === "dividir") {
        var partes = (Array.isArray(c.partes) ? c.partes : []).map(function (x) { return { nome: linha(x && x.nome, 120), v: Math.round(Math.abs(Number(x && x.v) || 0) * 100) / 100 }; }).filter(function (x) { return x.nome && x.v > 0; });
        if (partes.length < 2) return json({ erro: "Escreva pelo menos duas partes." }, 400);
        var soma = Math.round(partes.reduce(function (a, x) { return a + x.v; }, 0) * 100) / 100;
        if (Math.abs(soma - item.v) > 0.01) return json({ erro: "As partes somam R$ " + soma.toFixed(2).replace(".", ",") + ", e o item é de R$ " + item.v.toFixed(2).replace(".", ",") + "." }, 400);
        if (me.feitos[item.id] && me.feitos[item.id].acao) return json({ erro: "Esse item já foi resolvido: use ↩ Desfazer antes." }, 400);
        me.divididos = me.divididos || {};
        me.divididos[item.id] = partes;
        me.itens = me.itens.filter(function (x) { return x.id !== item.id; }).concat(partes.map(function (pt, i) { return Object.assign({}, item, { id: item.id + "-p" + (i + 1), v: pt.v, nome: pt.nome, parteDe: item.id }); }));
        delete me.feitos[item.id];
        await gravarMe(env, me); return resposta();
    }
    if (c.acao === "ignorar") { if (linha(c.nome, 120)) item.nome = linha(c.nome, 120); me.feitos[item.id] = Object.assign({}, me.feitos[item.id] && me.feitos[item.id].parP ? { parP: me.feitos[item.id].parP } : {}, { acao: "ignorar", em: Date.now(), motivo: linha(c.motivo, 80) }); await gravarMe(env, me); return resposta(); }

    if (c.acao === "desfazer") {
        var f = me.feitos[item.id]; if (!f || !f.acao) return resposta();
        if (f.antes && f.antes.length) {
            var cxD = await lerCaixa(env);
            await backupAntes(env, "desfazerME", cxD, CH_CAIXA);
            f.antes.forEach(function (a) { var l = cxD.lanc.filter(function (x) { return x.id === a.id; })[0]; if (l) { l.desc = a.desc; l.v = a.v; l.dia = a.dia; } });
            await gravarCaixa(env, cxD);
        }
        if (f.lanc) { var cx2 = await lerCaixa(env), n0 = cx2.lanc.length; cx2.lanc = cx2.lanc.filter(function (x) { return !(x.id === f.lanc && x.origem === "me:" + item.id); }); if (cx2.lanc.length !== n0) await gravarCaixa(env, cx2); }
        if (f.tarefa) { var dd = await lerDados(env), n1 = dd.tarefas.length; dd.tarefas = dd.tarefas.filter(function (t) { return t.id !== f.tarefa; }); if (dd.tarefas.length !== n1) await gravar(env, CH_DADOS, dd); }
        if (f.parP) me.feitos[item.id] = { parP: f.parP }; else delete me.feitos[item.id];
        await gravarMe(env, me); return resposta();
    }

    if (c.acao === "escolher") {
        if (["site", "pluggy", "me", "meu"].indexOf(c.fonte) < 0) return json({ erro: "Escolha site, Pluggy ou Minhas Economias." }, 400);
        /* ✏️ "meu": um nome que ele escreveu (nem o do site, nem o do Pluggy, nem o do Minhas Economias) */
        var meuNome = linha(c.nome, 120);
        if (c.fonte === "meu") { if (!meuNome) return json({ erro: "Escreva o nome." }, 400); item.nome = meuNome; }
        var ln = (await linhas()).filter(function (x) { return x.me.id === item.id; })[0];
        var fonte = c.fonte === "me" ? { desc: item.desc, v: item.v, dia: item.dia } : c.fonte === "meu" ? { desc: meuNome } : ln && ln[c.fonte];
        if (!fonte) return json({ erro: "Esse registro não está nesta linha." }, 400);
        function compartilhado(id) { return me.itens.filter(function (x) { var q = me.feitos[x.id]; return q && q.parP === id; }).length >= 2; }
        var alvos = ["site", "pluggy"].filter(function (k) { return k !== c.fonte && ln && ln[k] && ln[k].id && !ln[k].trava && !(k === "pluggy" && compartilhado(ln[k].id)); }).map(function (k) { return { k: k, r: ln[k] }; });
        var cx = await lerCaixa(env), antes = [];
        if (alvos.length) await backupAntes(env, "conferirME", cx, CH_CAIXA);
        alvos.forEach(function (a) {
            var l = cx.lanc.filter(function (x) { return x.id === a.r.id; })[0]; if (!l) return;
            antes.push({ id: l.id, desc: l.desc || "", v: l.v, dia: l.dia });
            l.desc = linha(fonte.desc, 120);
            var doBanco = /^banco:/.test(l.origem || "") || !!l.bco;
            /* o valor e o dia do banco são os de verdade: só o lançado à mão muda */
            if (!doBanco && c.fonte !== "site" && c.fonte !== "meu") { if (fonte.v > 0) l.v = fonte.v; if (fonte.dia) l.dia = fonte.dia; }
        });
        if (antes.length) await gravarCaixa(env, cx);
        me.feitos[item.id] = Object.assign({}, me.feitos[item.id] && me.feitos[item.id].parP ? { parP: me.feitos[item.id].parP } : {}, { acao: c.fonte, em: Date.now(), antes: antes });
        /* 💳 o mesmo Pix pagando outras contas: elas ficam resolvidas junto */
        var pp = me.feitos[item.id].parP;
        if (pp && pp !== "-") me.itens.forEach(function (x) { var q = me.feitos[x.id]; if (x.id !== item.id && q && q.parP === pp && !q.acao) me.feitos[x.id] = Object.assign(q, { acao: c.fonte, em: Date.now(), antes: [], grupo: item.id }); });
        await gravarMe(env, me);
        return resposta();
    }

    if (c.acao === "colocar") {
        if (me.feitos[item.id] && me.feitos[item.id].acao === "colocar") return json({ erro: "Esse já foi colocado no site." }, 400);
        if (linha(c.nome, 120)) item.nome = linha(c.nome, 120);
        var nome = (item.nome || item.desc).replace(/\s+/g, " ").trim();
        if (item.rec && item.dia > hoje) {
            /* 🔁 repete: tarefa no grupo 💰 Financeiro, com o valor (a projeção conta cada vez) */
            var dados = await lerDados(env);
            await backupAntes(env, "conferirME", dados, CH_DADOS);
            var g = dados.listas.filter(function (l) { return l.id === "financeiro"; })[0] || dados.listas.filter(function (l) { return /financeiro/i.test(l.nome || ""); })[0];
            /* opções (Farley, 31/dez/2026, salário da Futurotec): dia certo do mês (c.dia), cair no dia útil antes/depois se for
               fim de semana ou feriado (c.util) e horário na agenda (c.hora, ex.: "15:00" = conferir o pagamento às 15h) */
            var diaT = /^\d{4}-\d{2}-\d{2}$/.test(c.dia || "") ? c.dia : item.dia, horaT = /^\d{2}:\d{2}$/.test(c.hora || "") ? c.hora : "";
            var fimT = horaT ? (function () { var mn = +horaT.slice(0, 2) * 60 + +horaT.slice(3) + 15; return String(Math.floor(mn / 60) % 24).padStart(2, "0") + ":" + String(mn % 60).padStart(2, "0"); })() : "";
            var t = limparTarefa({ t: nome, lista: g ? g.id : "geral", resp: "admin", repete: item.rec, repCada: item.cada || 0, prazo: diaT, tags: ["minhaseconomias"],
                ag: horaT ? { dia: diaT, ini: horaT, fim: fimT } : null, repUtil: c.util === "antes" || c.util === "depois" ? c.util : "",
                nota: "Veio do Minhas Economias (conta 11 Farley Mercado Pago, categoria " + (item.cat || "—") + "). Repete " + (item.rec === "ano" ? "todo ano" : item.cada > 1 ? "a cada " + item.cada + " meses" : "todo mês") + ".",
                pag: { v: item.v, tipo: item.tipo === "saida" ? "pagar" : "", area: "outro" } });
            t.id = novoId(); t.criadoPor = "admin"; t.autor = autor; t.criadoEm = Date.now(); t.feito = false;
            if (t.repUtil) {
                try { var cfgAg = JSON.parse((await env.DADOS.get("agenda:config")) || "{}"); usarFeriados(await feriadosDe(env, [+diaT.slice(0, 4), +diaT.slice(0, 4) + 1], Array.isArray(cfgAg.feriados) ? cfgAg.feriados : FERIADOS_LOCAIS_PADRAO)); } catch (e) {}
                ajustarUtil(t);
            }
            dados.tarefas.push(t); await gravar(env, CH_DADOS, dados);
            me.feitos[item.id] = { acao: "colocar", em: Date.now(), tarefa: t.id };
        } else {
            var cx3 = await lerCaixa(env);
            await backupAntes(env, "conferirME", cx3, CH_CAIXA);
            var pago = item.dia <= hoje && item.cons;
            var nl = novoLanc({ tipo: item.tipo, v: item.v, dia: item.dia, desc: nome, conta: me.conta, pago: pago ? true : false, origem: "me:" + item.id }, autor);
            nl.verif = "me";   // 🔴 "Verificar itens do Minhas Economias" (até ele conferir)
            cx3.lanc.push(nl); await gravarCaixa(env, cx3);
            me.feitos[item.id] = { acao: "colocar", em: Date.now(), lanc: nl.id };
        }
        await gravarMe(env, me);
        return resposta();
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
