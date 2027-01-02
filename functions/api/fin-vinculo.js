/* =========================================================
   /api/fin-vinculo — 🔗 vincular item em aberto ↔ movimento do banco (Farley, 28/dez/2026). Só o administrador.
     GET ?k=<chave do item>        o item e os movimentos do banco que podem ser ele (valor e data parecidos primeiro)
     GET ?b=<lançamento do banco>  o movimento do banco, o que já está ligado nele e os itens que podem ser ele
     GET ?sug=1                    💡 "É isto?": movimentos do banco com um item de mesmo valor (em aberto ou pago à mão)
     GET ?pend=1                   🔗 Pendentes de vínculo: tudo do site com valor (em aberto ou pago à mão) ainda sem movimento do banco
     GET ?unirSug=1                💡 Pix que pagou várias contas da mesma pessoa (soma bate): sugestão para 🔗 Unir
     GET ?unirOp=1&tipo=&v=&dia=   movimentos do banco sem vínculo para unir itens escolhidos (soma v)
     POST { acao: "unir", b, ks: [...] }  🔗 Unir pagamentos: vários itens num movimento do banco, cada um com seu valor
     GET ?antigos=1                os itens marcados "✓ Já pago antes" (para desfazer)
     POST { acao: "vincular", k, b }    POST { acao: "desvincular", k } (também desfaz o "Já pago antes")
     POST { acao: "antigo", k }    ✓ Já pago antes (não lançar): sai do em aberto, sem lançar nada    POST { acao: "naoE", k, b } (✕ Não é: não sugere mais)
   Regras e o que muda em cada lugar: lib/vinculo.js.
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { sincronizarAssinKV } from "../../lib/assinaturas-fin.js";   /* 📺 conta a receber de assinatura vinculada: a pessoa fica paga na hora */
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerCaixa, lerCaixaLeitura, gravarCaixa, hoje } from "../../lib/caixa.js";
import { dividirLanc, juntarLanc } from "../../lib/dividir.js";
import { backupAntes } from "../../lib/backup.js";
import { lerDados } from "../../lib/agenda.js";
import { lerFin } from "../../lib/fin-config.js";
import { juntarTudo } from "../../lib/financeiro.js";
import { atualizarAvisos, abertos as avisosAbertos } from "../../lib/vinc-avisos.js";   /* 📲 pergunta no WhatsApp */
import { lerV, gravarV, vincular, desvincular, cobertura, opcoesDoItem, opcoesDoBanco, sugestoes, resumoItem, doBanco, marcarAntigo, listaAntigos, unir, sugestoesUnir, opcoesUnir } from "../../lib/vinculo.js";

var K_OK = /^(cx|tf|ev|evf|sp|spp|spc|atc|atl):[a-z0-9:~_-]{1,200}$/;
var ID_OK = /^[a-z0-9]{3,40}$/;
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }

/* ⚡ 02/jan/2027: o que só mostra (GET) fica guardado enquanto nada mudar no KV (lib/memo.js, plano grátis da Cloudflare) */
export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}
async function calcular(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O Financeiro é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    /* todos os movimentos do site (sem tirar os vinculados: o item vinculado também precisa ser achado) */
    async function base() {
        var soLer = request.method === "GET";   /* ⚡ 02/jan/2027: só mostrar → caixa já lido (lib/memo.js) */
        var dados = await lerDados(env), cx = soLer ? await lerCaixaLeitura(env) : await lerCaixa(env), v = await lerV(env);
        var j = await juntarTudo(env, dados, hoje().slice(0, 4));
        return { cx: cx, v: v, todos: j.todos, cv: cobertura(v, cx.lanc) };
    }
    function itemDe(B, k) {
        var m = B.todos.filter(function (x) { return x.k === k || x.vk === k; })[0];
        if (m) return m;
        var e = B.v.l[k];   // já vinculado (não aparece mais nos movimentos): mostra o que foi guardado
        return e ? { k: k, desc: e.d, v: e.v, tipo: "", pago: true } : null;
    }
    function lancPub(l) { return { id: l.id, dia: l.dia, v: l.v, tipo: l.tipo === "saida" ? "saida" : "entrada", desc: l.desc || "", cli: l.cli || "", conta: l.conta || "", forma: l.forma || "" }; }

    /* nome das contas (o id não diz nada para quem lê) */
    async function comNomes(r) {
        var nomes = {}; try { (await lerFin(env)).contas.forEach(function (c) { nomes[c.id] = c.nome + (c.final4 ? " ••" + c.final4 : ""); }); } catch (e) {}
        (function pinta(o) {
            if (Array.isArray(o)) o.forEach(pinta);
            else if (o && typeof o === "object") { if (typeof o.conta === "string" && o.conta) o.contaNome = nomes[o.conta] || ""; Object.keys(o).forEach(function (x) { if (o[x] && typeof o[x] === "object") pinta(o[x]); }); }
        })(r);
        return json(r);
    }

    if (request.method === "GET") {
        var B = await base(), k = String(url.searchParams.get("k") || ""), b = String(url.searchParams.get("b") || "");
        /* 🔗 Pendentes de vínculo (página /financeiro/vincular.html): tudo do site com valor que não está ligado a um movimento do banco */
        if (url.searchParams.get("pend")) {
            var pend = B.todos.filter(function (x) { return x.k && !x.bco && !x.resumoMes && x.v > 0 && !B.cv.cob[x.k] && !B.v.l[x.k]; }).map(function (x) {
                var r = resumoItem(x); r.link = x.fonte === "tarefa" && x.tarefa ? "/agenda/?seg=financeiro&tf=" + encodeURIComponent(x.tarefa) + "#tarefas" : x.link || ""; return r;
            }).sort(function (a, z) { var da = a.dia || "0", dz = z.dia || "0"; return da < dz ? 1 : da > dz ? -1 : 0; });
            var semBanco = B.cx.lanc.filter(function (l) { return doBanco(l) && !l.junto && !B.cv.porB[l.id]; }).length;
            var sgU = []; try { sgU = sugestoesUnir(B.cx.lanc, B.todos, B.v, B.cv.cob); } catch (e) {}
            return comNomes({ ok: true, pend: pend, bancoSemItem: semBanco, unirSug: sgU });   // ⚡ junto: uma conta pesada só
        }
        if (url.searchParams.get("unirSug")) return comNomes({ ok: true, sug: sugestoesUnir(B.cx.lanc, B.todos, B.v, B.cv.cob) });
        if (url.searchParams.get("unirOp")) {
            var sm = Number(url.searchParams.get("v")) || 0, dU = String(url.searchParams.get("dia") || "");
            return comNomes({ ok: true, opcoes: opcoesUnir(B.cx.lanc, B.v, url.searchParams.get("tipo") === "saida" ? "saida" : "entrada", sm, /^\d{4}-\d{2}-\d{2}$/.test(dU) ? dU : "") });
        }
        if (url.searchParams.get("antigos")) return json({ ok: true, antigos: listaAntigos(B.v), evAntigos: B.v.evAntigos || null });
        if (url.searchParams.get("sug")) {
            var sg = sugestoes(B.cx.lanc, B.todos, B.v, B.cv.cob);
            /* 📲 o que já foi (ou vai ser) perguntado no WhatsApp ganha a marca; aproveita para fechar o resolvido e criar a tarefa do sem resposta */
            try { var av = await atualizarAvisos(env, B); sg.forEach(function (s) { var x = av.itens[s.b.id + "|" + s.item.k]; if (x && !x.fim) s.zap = { cod: x.cod, enviado: x.enviado || 0, tarefa: !!x.tarefa }; }); } catch (e) {}
            return comNomes({ ok: true, sug: sg });
        }
        if (url.searchParams.get("avisos")) { try { return json({ ok: true, avisos: avisosAbertos(await atualizarAvisos(env, B)) }); } catch (e) { return json({ erro: e.message }, 500); } }
        if (k) {
            if (!K_OK.test(k)) return json({ erro: "Item inválido." }, 400);
            var it = itemDe(B, k);
            if (!it) return json({ erro: "Não achei esse item. Atualize a página." }, 404);
            var e = B.v.l[k], lb = e && B.cx.lanc.filter(function (l) { return l.id === e.b; })[0];
            return comNomes({ ok: true, item: resumoItem(it), antigo: !!(e && e.antigo), vinculo: e && !e.antigo ? { b: lb ? lancPub(lb) : null, em: e.em } : null, opcoes: e ? [] : opcoesDoItem(Object.assign({}, it, { k: k }), B.cx.lanc, B.v) });
        }
        if (b) {
            if (!ID_OK.test(b)) return json({ erro: "Movimento inválido." }, 400);
            var lb2 = B.cx.lanc.filter(function (l) { return l.id === b; })[0];
            if (!lb2 || !doBanco(lb2)) return json({ erro: "Esse movimento do banco não existe mais." }, 404);
            var lig = Object.keys(B.v.l).filter(function (x) { return B.v.l[x].b === b; }).map(function (x) { return { k: x, d: B.v.l[x].d, v: B.v.l[x].v }; });
            return comNomes({ ok: true, b: lancPub(lb2), ligados: lig, opcoes: opcoesDoBanco(lb2, B.todos, B.v, B.cv.cob) });
        }
        return json({ erro: "Falta dizer o item ou o movimento." }, 400);
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    /* ✂️ Dividir um movimento do banco em partes / ↩ juntar de novo (lib/dividir.js) */
    if (c.acao === "dividir" || c.acao === "juntar") {
        if (!ID_OK.test(String(c.b || ""))) return json({ erro: "Movimento inválido." }, 400);
        var cxD = await lerCaixa(env);
        await backupAntes(env, c.acao === "dividir" ? "dividir" : "juntar", cxD, "caixa:geral");
        var rD;
        if (c.acao === "dividir") rD = dividirLanc(cxD, String(c.b), c.valores, linha(acesso.nome || acesso.email || "Farley", 40));
        else { var vv = await lerV(env), usadas = {}; Object.keys(vv.l).forEach(function (k) { var e = vv.l[k]; if (e && e.b) usadas[e.b] = 1; }); rD = juntarLanc(cxD, String(c.b), usadas); }
        if (rD.erro) return json({ erro: rD.erro }, 400);
        await gravarCaixa(env, cxD);
        return json({ ok: true, partes: (rD.partes || []).map(function (p) { return { id: p.id, v: p.v }; }) });
    }
    if (c.acao === "unir") {
        if (!ID_OK.test(String(c.b || ""))) return json({ erro: "Escolha o movimento do banco." }, 400);
        var ks = Array.isArray(c.ks) ? c.ks.map(String).filter(function (x, i, l) { return K_OK.test(x) && l.indexOf(x) === i; }).slice(0, 12) : [];
        if (ks.length < 1) return json({ erro: "Escolha os itens para unir." }, 400);
        try {
            var BU = await base(), its = [];
            for (var iU = 0; iU < ks.length; iU++) {
                var lsU = BU.todos.filter(function (x) { return x.k === ks[iU]; }), itU = lsU.filter(function (x) { return !x.pago; })[0] || lsU[0];
                if (!itU) return json({ erro: "Não achei um dos itens (já foi pago ou apagado?). Atualize a página." }, 404);
                if (BU.cv.cob[ks[iU]] || BU.v.l[ks[iU]]) return json({ erro: "\"" + linha(itU.desc, 60) + "\" já está vinculado." }, 400);
                its.push({ k: ks[iU], item: itU });
            }
            var nU = await unir(env, String(c.b), its, linha(acesso.nome || "Farley", 40));
            await sincronizarAssinKV(env, "vinculo");
            try { await atualizarAvisos(env); } catch (e) {}
            return json({ ok: true, unidos: nU });
        } catch (e) { return json({ erro: e.message }, 400); }
    }
    var k2 = String(c.k || "");
    if (!K_OK.test(k2)) return json({ erro: "Item inválido." }, 400);
    try {
        if (c.acao === "vincular") {
            if (!ID_OK.test(String(c.b || ""))) return json({ erro: "Escolha o movimento do banco." }, 400);
            var B2 = await base(), its2 = B2.todos.filter(function (x) { return x.k === k2; }), it2 = its2.filter(function (x) { return !x.pago; })[0] || its2[0];
            if (!it2) return json({ erro: "Não achei esse item (já foi pago ou apagado?). Atualize a página." }, 404);
            if (B2.cv.cob[k2]) return json({ erro: "Esse item já está vinculado." }, 400);
            await vincular(env, k2, String(c.b), it2, linha(acesso.nome || "Farley", 40));
            await sincronizarAssinKV(env, "vinculo");
            try { await atualizarAvisos(env); } catch (e) {}   // 📲 fecha a pergunta do WhatsApp e a tarefa
            return json({ ok: true });
        }
        if (c.acao === "antigo") {
            var B3 = await base(), its3 = B3.todos.filter(function (x) { return x.k === k2; }), it3 = its3.filter(function (x) { return !x.pago; })[0] || its3[0];
            if (!it3) return json({ erro: "Não achei esse item. Atualize a página." }, 404);
            await marcarAntigo(env, k2, it3, linha(acesso.nome || "Farley", 40));
            await sincronizarAssinKV(env, "vinculo");
            return json({ ok: true });
        }
        if (c.acao === "desvincular") { await desvincular(env, k2); await sincronizarAssinKV(env, "vinculo"); return json({ ok: true }); }
        if (c.acao === "naoE") {
            if (!ID_OK.test(String(c.b || ""))) return json({ erro: "Movimento inválido." }, 400);
            var v = await lerV(env), par = c.b + "|" + k2;
            if (v.nao.indexOf(par) < 0) { v.nao.push(par); await gravarV(env, v); }
            await sincronizarAssinKV(env, "vinculo");
            try { await atualizarAvisos(env); } catch (e) {}
            return json({ ok: true });
        }
    } catch (e) { return json({ erro: e.message || "Não deu certo." }, 400); }
    return json({ erro: "Ação desconhecida." }, 400);
}
