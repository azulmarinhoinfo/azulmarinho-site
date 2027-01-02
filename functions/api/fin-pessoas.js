/* =========================================================
   /api/fin-pessoas — 👨‍👩‍👧‍👦 para quem é cada movimento e 📊 dashboard do Financeiro (Farley, 28/dez/2026). Só o administrador.
     GET                 pessoas, grupos, regras e sugestões (lançamentos do caixa geral ainda sem marca)
     GET ?dash=1         + todos os movimentos já feitos do site (compacto) para o dashboard
     POST { acao: "marcar", id, pes, modo: "so"|"sugerir"|"sempre" }   marca um lançamento; sugerir/sempre criam a regra
          (sempre: faz backup do caixa e marca também os parecidos que estavam sem marca)
     POST { acao: "confirmar", ids }       aceita as sugestões desses lançamentos
     POST { acao: "modoRegra", id, modo }  /  { acao: "apagarRegra", id }
   Regras e campos: lib/fin-pessoas.js.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerCaixa, lerCaixaLeitura, gravarCaixa, hoje } from "../../lib/caixa.js";
import { respostaGuardada, derivado } from "../../lib/memo.js";
import { lerDados } from "../../lib/agenda.js";
import { juntarTudo, movsAssinaturas } from "../../lib/financeiro.js";
import { backupAntes } from "../../lib/backup.js";
import { PESSOAS, GRUPOS, limparPes, chaveMov, lerP, gravarP, sugestoes, marcado, temMarca, aplicarMarca, marcaDaRegra } from "../../lib/fin-pessoas.js";
import { lerFin, gravarFin, slugF } from "../../lib/fin-config.js";

/* 📂 Uma vez (28/dez/2026: "quanto gastei nos produtos da casa, quanto gastei para estudo"): Casa › Produtos da casa e a categoria 🎓 Estudo.
   Só acrescenta o que falta (pelo nome); nunca apaga nem renomeia. */
function semAcento(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
async function semearCatsCasaEstudo(env) {
    var cfg = await lerFin(env); if (cfg.catsCasaEstudoV1) return false;
    function catNome(n) { return cfg.cats.filter(function (c) { return c.tipo === "saida" && semAcento(c.nome) === semAcento(n); })[0]; }
    function novoId(base, l) { var b = slugF(base), id = b, i = 2; while (l.some(function (x) { return x.id === id; })) id = b + "-" + i++; return id; }
    function sub(c, n) { if (!c.subs.some(function (s) { return semAcento(s.nome) === semAcento(n); })) c.subs.push({ id: novoId(n, c.subs), nome: n }); }
    var casa = catNome("Casa");
    if (!casa) { casa = { id: novoId("Casa", cfg.cats), tipo: "saida", ic: "🏠", nome: "Casa", subs: [] }; cfg.cats.push(casa); }
    if (!Array.isArray(casa.subs)) casa.subs = [];
    ["Luz", "Água", "Produtos da casa"].forEach(function (n) { sub(casa, n); });
    var est = catNome("Estudo");
    if (!est) { est = { id: novoId("Estudo", cfg.cats), tipo: "saida", ic: "🎓", nome: "Estudo", subs: [] }; cfg.cats.push(est); }
    if (!Array.isArray(est.subs)) est.subs = [];
    ["Cursos e faculdade", "Livros e material"].forEach(function (n) { sub(est, n); });
    cfg.catsCasaEstudoV1 = Date.now();
    await gravarFin(env, cfg);
    return true;
}

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }

async function movsDash(env) {
    var dados = await lerDados(env), hj = hoje(), j = await juntarTudo(env, dados, hj.slice(0, 4)), todos = j.todos;
    /* as assinaturas vêm por ano: junta os anos de antes que têm movimento */
    var anos = {};
    todos.forEach(function (x) { if (x.dia) anos[x.dia.slice(0, 4)] = 1; });
    var lista = Object.keys(anos).filter(function (a) { return a < hj.slice(0, 4) && a >= String(+hj.slice(0, 4) - 5); });
    for (var i = 0; i < lista.length; i++) {
        try { todos = todos.concat((await movsAssinaturas(env, lista[i])).movs.filter(function (x) { return x.pago; })); } catch (e) {}
    }
    var cx = await lerCaixaLeitura(env), pp = derivado(cx, "pesDe", function () {
        var a = {}, b = {};
        cx.lanc.forEach(function (l) { if (l.pes && l.pes.length) a[l.id] = l.pes.join(","); if (l.pq) b[l.id] = 1; });
        return { pesDe: a, pqDe: b };
    }), pesDe = pp.pesDe, pqDe = pp.pqDe;
    /* [dia, tipo (1 = saída), valor, conta, pessoas, categoria, empresa, área, fonte, descrição, id, subcategoria, quem, origem, forma, parcela, para quem escolhido, veio do banco ou ligado a ele] */
    return todos.filter(function (x) { return x.pago && x.dia && x.dia <= hj && x.v > 0; }).map(function (x) {
        return [x.dia, x.tipo === "saida" ? 1 : 0, x.v, x.conta || "", x.fonte === "caixa" ? (pesDe[x.id] || "") : "", x.cat || "", x.empresa || "", x.area || "",
            x.fonte || "", linha(x.desc || x.quem || "", 70), x.fonte === "caixa" ? x.id : "", x.subcat || "", linha(x.quem || "", 50), x.origem || "", x.forma || "", x.parcela || "", x.fonte === "caixa" && pqDe[x.id] ? 1 : 0, x.bco ? 1 : 0];
    });
}

/* ⚡ 02/jan/2027: a tela só mostra (GET) → resposta guardada enquanto nada mudar (lib/memo.js) */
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

    async function resposta(extra) {
        var p = await lerP(env), cx = await lerCaixaLeitura(env);
        var r = { ok: true, pessoas: PESSOAS, grupos: GRUPOS, regras: p.regras, sug: sugestoes(p.regras, cx.lanc), hoje: hoje() };
        return json(Object.assign(r, extra || {}));
    }

    if (request.method === "GET") {
        var extra = {};
        try { if (await semearCatsCasaEstudo(env)) extra.catsMudou = true; } catch (e) {}
        if (url.searchParams.get("dash")) { try { extra.movs = await movsDash(env); } catch (e) { extra.movs = []; extra.erroDash = "Não consegui juntar os movimentos agora."; } }
        return resposta(extra);
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);
    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var por = linha(acesso.nome || "Farley", 40);

    if (c.acao === "marcar") {
        var cx = await lerCaixa(env), l = cx.lanc.filter(function (x) { return x.id === c.id; })[0];
        if (!l) return json({ erro: "Esse lançamento não existe mais (só dá para marcar o que está no caixa do Financeiro)." }, 404);
        var pes = limparPes(c.pes), modo = c.modo === "sempre" || c.modo === "sugerir" ? c.modo : "so", n = 0;
        var cfgP = await lerFin(env), emp = String(c.emp || "");
        if (emp && !cfgP.empresas.some(function (e) { return e.id === emp; })) return json({ erro: "Esse Para quem não existe mais." }, 400);
        var marca = { pes: emp && emp !== "pessoal" ? [] : pes, emp: emp, evt: emp === "eventos" ? String(c.evt || "") : "" };
        aplicarMarca(l, marca);
        if (modo !== "so") {
            if (!temMarca(marca)) return json({ erro: "Escolha para quem é." }, 400);
            var k = chaveMov(l);
            if (!k) return json({ erro: "Esse movimento não tem nome de loja ou pessoa para eu reconhecer os próximos. Marquei só este." }, 400);
            var p = await lerP(env), r = p.regras.filter(function (x) { return x.chave === k; })[0];
            if (!r) { r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), chave: k }; p.regras.push(r); }
            r.pes = marca.pes; r.emp = marca.emp; r.evt = marca.evt; r.modo = modo; r.ex = linha(l.cli || l.desc, 60); r.em = Date.now(); r.por = por;
            if (modo === "sempre") {
                var outros = cx.lanc.filter(function (x) { return x !== l && !marcado(x) && chaveMov(x) === k; });
                if (outros.length) {
                    await backupAntes(env, "pessoasSempre", cx, "caixa:geral");
                    outros.forEach(function (x) { aplicarMarca(x, marca); }); n = outros.length;
                }
            }
            await gravarP(env, p);
        }
        await gravarCaixa(env, cx);
        return resposta({ marcados: n });
    }
    if (c.acao === "confirmar") {
        var ids = Array.isArray(c.ids) ? c.ids.slice(0, 2000) : [], cx2 = await lerCaixa(env), p2 = await lerP(env), sg = sugestoes(p2.regras, cx2.lanc), n2 = 0;
        cx2.lanc.forEach(function (x) { if (ids.indexOf(x.id) >= 0 && sg[x.id]) { aplicarMarca(x, sg[x.id]); n2++; } });
        if (n2) await gravarCaixa(env, cx2);
        return resposta({ marcados: n2 });
    }
    if (c.acao === "modoRegra" || c.acao === "apagarRegra") {
        var p3 = await lerP(env), r3 = p3.regras.filter(function (x) { return x.id === c.id; })[0];
        if (!r3) return json({ erro: "Essa regra não existe mais." }, 404);
        if (c.acao === "apagarRegra") p3.regras = p3.regras.filter(function (x) { return x !== r3; });
        else r3.modo = c.modo === "sempre" ? "sempre" : "sugerir";
        var n3 = 0;
        if (c.acao === "modoRegra" && r3.modo === "sempre") {
            /* passou para "sempre": os parecidos que estavam sem marca também ficam marcados */
            var cx3 = await lerCaixa(env), sem = cx3.lanc.filter(function (x) { return !marcado(x) && chaveMov(x) === r3.chave; });
            if (sem.length) { await backupAntes(env, "pessoasSempre", cx3, "caixa:geral"); sem.forEach(function (x) { aplicarMarca(x, marcaDaRegra(r3)); }); n3 = sem.length; await gravarCaixa(env, cx3); }
        }
        await gravarP(env, p3);
        return resposta({ marcados: n3 });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
