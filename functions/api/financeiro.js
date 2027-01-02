/* =========================================================
   /api/financeiro — página /financeiro/ (só o administrador)
     GET ?mes=AAAA-MM      tudo do mês: o fluxo do site todo (lib/financeiro.js) + cadastro (fin:config) + painel
     POST { acao: "salvar", tipo: "conta"|"empresa"|"cat"|"meta", item }   cria ou muda um item do cadastro
     POST { acao: "apagar", tipo, id }                                      apaga um item do cadastro
     POST { acao: "guardar", id, v, dia, obs }   cofrinho/meta: guarda (v > 0) ou tira (v < 0) dinheiro
     POST { acao: "desguardar", id, h }           apaga um registro do cofrinho/meta
     POST { acao: "editarLanc", lanc }            muda um lançamento à mão do caixa geral (valor, dia, conta, categoria...)
     POST { acao: "transferir", item: { de, para, v, dia, obs } }   ⇄ dinheiro que muda de conta (para um cartão = pagar a fatura)
     POST { acao: "apagarTransf", id }
     POST { acao: "lancarParcelas", lanc, n }     compra em n vezes: um lançamento por mês, "(1/n)", "(2/n)"...
   🎯 Metas (21/dez/2026):
     POST { acao: "salvar"|"apagar", tipo: "compra", ... }   item da lista 🛒 Compras do mês
     POST { acao: "escolherCompras", mes, ids }    escolhe o que vai comprar no mês (o resto volta para a lista; o aviso da agenda para)
     POST { acao: "comprei", id, v, dia } / { acao: "descomprar", id }
     POST { acao: "concluirMeta", id, feita: true|false }
     POST { acao: "regra", item: { pct, empresas, avisoDias, nomeCompras } }
   🏦 Empréstimos (23/dez/2026, lib/emprestimos.js):
     POST { acao: "salvarEmp", item }   cria ou muda (refaz as parcelas em aberto no caixa geral)
     POST { acao: "apagarEmp", id }     apaga (parcelas em aberto somem; as pagas ficam)
     POST { acao: "pagarEmp", id, v, dia, conta, obs }   pagamento avulso (empréstimo com pessoa ou adiantar)
     POST { acao: "quitarEmp", id, quitado: true|false }
     Empréstimo sem parcelas ganha uma tarefa no grupo Financeiro da agenda (sem data ou com o prazo); quitado → feita.
   O GET também manda "emprestimos": o resumo de cada um (pagas, faltam, próxima parcela, juros...).
   🐷 Cofrinhos e caixa de cada empresa (28/dez/2026, lib/fin-config.js):
     POST { acao: "paraCofre", id, cofre, modo: "so"|"sempre"|"sugerir" }   lançamento do banco → ⇄ transferência com o cofrinho
     POST { acao: "naoCofre", id }      "não é cofrinho": sai da lista "🐷 Foi para um cofrinho?"
     O GET manda "cofrPend" (essa lista). Apagar a transferência de cofrinho devolve o lançamento.
   O GET também manda "sobra": o que sobrou nos 3 meses antes e o limite para metas e compras (lib/fin-config.js sobraMetas).
   Lançar, marcar pago e apagar lançamentos continuam em /api/agenda (lancar, pagoLanc, apagarLanc),
   que também cuida das tarefas ligadas a eles. Responde sempre o mês inteiro de novo.
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { conferirAcesso, json, soAdmin, lerUsuarios, nomeAdmin } from "../../lib/acesso.js";
import { sincronizarMetas, grupoMetas } from "../../lib/metas-tarefas.js";
import { lerDados, hojeBrasilia, gravar, CH_DADOS, limparTarefa, novoId } from "../../lib/agenda.js";
import { lerCaixaLeitura, lerCaixa, gravarCaixa, valor, AREAS, novoLanc } from "../../lib/caixa.js";
import { juntarTudo, resumir, movsAssinaturas } from "../../lib/financeiro.js";
import { puxarSeVelho, cartoesDoBanco } from "../../lib/bancos.js";
import { semearHeitor3, semearEventosAntigos } from "../../lib/vinculo.js";
import { limparEmp, garantirCatEmp, sincronizarEmp, tirarAbertasEmp, lancAvulsoEmp, resumoEmp, emListaFin, tarefaEmp, temParcelas } from "../../lib/emprestimos.js";
import { lerFin, gravarFin, limparConta, limparEmpresa, limparCat, limparMeta, limparTransf, limparCompra, limparRegra, painel, sobraMetas, maisMesF, valorF, semearCaixas, semearCofresMP, semearComprasMensais, padronizarNomes, caixasSemPiscina, caixaCasa, semearParaCats, reconhecerCofrinhos, metaDoCofre, aplicarCores, aplicarCoresAM, histDaTransf, tirarHistDaTransf, pendentesCofre, lancParaCofre, txtCofre } from "../../lib/fin-config.js";

var MES_OK = /^\d{4}-\d{2}$/, DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var LISTA = { conta: "contas", empresa: "empresas", cat: "cats", meta: "metas", compra: "compras" };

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
    var hoje = hojeBrasilia(), cfg = await lerFin(env);
    /* 📋 Empréstimo sem parcelas → tarefa no grupo Financeiro da agenda (lib/emprestimos.js tarefaEmp) */
    async function tarefasEmp(lista, cx, apagar) {
        var todosC = cx.lanc.map(function (l) { return { fonte: "caixa", origem: l.origem || "", id: l.id, v: l.v, dia: l.dia, pago: l.pago !== false }; });
        var rs = resumoEmp(cfg, todosC, hoje), dados = await lerDados(env), mudou = false;
        lista.forEach(function (e) {
            var r = rs.itens.filter(function (x) { return x.id === e.id; })[0];
            if (tarefaEmp(dados, e, r, limparTarefa, novoId, acesso.nome || "Farley", apagar)) mudou = true;
        });
        if (mudou) await gravar(env, CH_DADOS, dados);
        return mudou;
    }

    /* 🎯 Metas → tarefas da agenda (lib/metas-tarefas.js). soId = só a meta que mudou; sem soId = todas. */
    async function tarefasMetas(soId) {
        try {
            var dados = await lerDados(env), us = [];
            try { us = await lerUsuarios(env); } catch (e) {}
            var pes = [{ id: "admin", nome: nomeAdmin(env) }].concat(us.map(function (u) { return { id: u.id, nome: u.nome || u.id }; }));
            if (sincronizarMetas(dados, cfg, limparTarefa, novoId, acesso.nome || "Farley", hoje, pes, soId)) await gravar(env, CH_DADOS, dados);
            return true;
        } catch (e) { return false; }
    }
    async function tudo(mes) {
        if (!MES_OK.test(mes || "")) mes = hoje.slice(0, 7);
        var dados = await lerDados(env), j = await juntarTudo(env, dados, mes.slice(0, 4));
        var r = resumir(j, mes, hoje), pn = painel(cfg, j.todos, mes, hoje), todosS = j.todos;
        /* 🎯 o que sobrou nos 3 meses antes: em janeiro a março, as assinaturas recebidas do ano anterior também contam */
        var anoAnt = maisMesF(mes, -3).slice(0, 4);
        if (anoAnt !== mes.slice(0, 4)) try { todosS = todosS.concat((await movsAssinaturas(env, anoAnt)).movs.filter(function (x) { return x.resumoMes; })); } catch (e) {}
        emListaFin(cfg);
        /* 📂 grupos da agenda (para escolher para onde vai cada meta) */
        var listasAg = (dados.listas || []).map(function (l) { return { id: l.id, nome: l.nome, icone: l.icone, cor: l.cor, subs: (l.subs || []).map(function (x) { return { id: x.id, nome: x.nome }; }) }; });
        var cartBco = {}; try { cartBco = await cartoesDoBanco(env); } catch (e) {}
        /* 🎉 eventos do site, para o "Para quem" → Eventos */
        var eventosLista = [];
        try { var evs = JSON.parse((await env.DADOS.get("eventos")) || "[]"); if (Array.isArray(evs)) eventosLista = evs.filter(function (e) { return e && e.id; }).map(function (e) { return { id: String(e.id).slice(0, 60), t: String(e.titulo || e.id).slice(0, 60), d: /^\d{4}-\d{2}-\d{2}$/.test(e.data || "") ? e.data : "" }; }).sort(function (a, z) { return a.d < z.d ? 1 : -1; }).slice(0, 40); } catch (e) {}
        var cofrPend = [];
        try { cofrPend = pendentesCofre(cfg, (await lerCaixaLeitura(env)).lanc); } catch (e) {}
        return json(Object.assign(r, { eventosLista: eventosLista, cofrPend: cofrPend, listasAg: listasAg, cartBco: cartBco, cfg: cfg, painel: pn, sobra: sobraMetas(cfg, todosS, mes, hoje, pn.metas), hoje: hoje, areasTodas: AREAS, emprestimos: resumoEmp(cfg, j.todos, hoje) }));
    }
    if (request.method === "GET") {
        /* 🐷 uma vez (28/dez/2026): caixa de cada empresa com cofrinho no Mercado Pago e as classificações (lib/fin-config.js semearCaixas).
           Antes, guarda uma cópia do cadastro como estava (KV "backup:fin:config:antes-caixas"). */
        if (!cfg.caixasV1 || !cfg.cofresV1) try {
            if (!(await env.DADOS.get("backup:fin:config:antes-caixas"))) await env.DADOS.put("backup:fin:config:antes-caixas", JSON.stringify(cfg));
            if (semearCaixas(cfg, hoje)) await gravarFin(env, cfg);
        } catch (e) {}
        /* 🐷 2ª parte: os cofrinhos com os nomes que ele criou no Mercado Pago (caixas, reservas da família e metas) */
        if (!cfg.cofresV2) try {
            if (!(await env.DADOS.get("backup:fin:config:antes-cofresmp"))) await env.DADOS.put("backup:fin:config:antes-cofresmp", JSON.stringify(cfg));
            var sv2 = semearCofresMP(cfg, hoje);
            if (sv2) { await gravarFin(env, cfg); if (sv2 === "metas") await tarefasMetas(); }
        } catch (e) {}
        /* 🏷️ nomes das contas e cartões do banco num padrão só (uma vez) */
        if (!cfg.nomesV1) try {
            if (!(await env.DADOS.get("backup:fin:config:antes-nomes"))) await env.DADOS.put("backup:fin:config:antes-nomes", JSON.stringify(cfg));
            if (padronizarNomes(cfg)) await gravarFin(env, cfg);
        } catch (e) {}
        /* 💰 Empresas viram Caixas; a Piscina sai e vai para Pessoal/Família (uma vez; cópia de antes do cadastro e do caixa geral) */
        if (!cfg.caixasV2) try {
            var cxP = await lerCaixa(env);
            if (!(await env.DADOS.get("backup:fin:config:antes-caixasv2"))) await env.DADOS.put("backup:fin:config:antes-caixasv2", JSON.stringify(cfg));
            if (!(await env.DADOS.get("backup:caixa:geral:antes-caixasv2"))) await env.DADOS.put("backup:caixa:geral:antes-caixasv2", JSON.stringify(cxP));
            if (caixasSemPiscina(cfg)) {
                var mudouP = false;
                cxP.lanc.forEach(function (l) { if (l.empresa === "piscinas") { l.empresa = "pessoal"; mudouP = true; } });
                if (mudouP) await gravarCaixa(env, cxP);
                await gravarFin(env, cfg);
            }
        } catch (e) {}
        /* 🏠 Para quem = Pessoas, Empresas, Eventos ou Casa: a Casa vira caixa próprio (uma vez; cópias de antes) */
        if (cfg.caixasV2 && !cfg.casaV1) try {
            var cxK = await lerCaixa(env);
            if (!(await env.DADOS.get("backup:fin:config:antes-casa"))) await env.DADOS.put("backup:fin:config:antes-casa", JSON.stringify(cfg));
            if (!(await env.DADOS.get("backup:caixa:geral:antes-casa"))) await env.DADOS.put("backup:caixa:geral:antes-casa", JSON.stringify(cxK));
            if (caixaCasa(cfg)) {
                var mudouK = false;
                cxK.lanc.forEach(function (l) { if (l.area === "piscinas" && (l.empresa === "pessoal" || l.empresa === "piscinas")) { l.empresa = "casa"; mudouK = true; } });
                if (mudouK) await gravarCaixa(env, cxK);
                await gravarFin(env, cfg);
            }
        } catch (e) {}
        /* 📍 onde cada categoria aparece no "Para quem" (uma vez, depois da Casa) */
        if (cfg.casaV1 && !cfg.paraV1) try {
            if (!(await env.DADOS.get("backup:fin:config:antes-para"))) await env.DADOS.put("backup:fin:config:antes-para", JSON.stringify(cfg));
            if (semearParaCats(cfg)) await gravarFin(env, cfg);
        } catch (e) {}
        /* 🐷 uma vez (28/dez/2026): "Dinheiro retirado <cofrinho>" que já tinha entrado como entrada vira transferência (cópia do caixa antes) */
        if (!cfg.retiradoV1) try {
            var cxR = await lerCaixa(env);
            if (!(await env.DADOS.get("backup:caixa:geral:antes-retirado"))) await env.DADOS.put("backup:caixa:geral:antes-retirado", JSON.stringify(cxR));
            var fR = reconhecerCofrinhos(cfg, cxR);
            if (fR.length) await gravarCaixa(env, cxR);
            cfg.retiradoV1 = Date.now(); await gravarFin(env, cfg);
        } catch (e) {}
        /* 🛒 3ª parte: Cofrinho Mercado Livre = meta Compras mensais */
        if (!cfg.cofresV3) try {
            if (!(await env.DADOS.get("backup:fin:config:antes-compras"))) await env.DADOS.put("backup:fin:config:antes-compras", JSON.stringify(cfg));
            if (semearComprasMensais(cfg, hoje)) { await gravarFin(env, cfg); await tarefasMetas(); }
        } catch (e) {}
        /* 🎨 uma vez (28/dez/2026): cores dos bancos e dos cofrinhos */
        if (cfg.cofresV2 && !cfg.coresV1) try { aplicarCores(cfg); await gravarFin(env, cfg); } catch (e) {}
        if (cfg.coresV1 && !cfg.coresV2) try { aplicarCoresAM(cfg); await gravarFin(env, cfg); } catch (e) {}
        /* ✓ uma vez (28/dez/2026): os itens em aberto do evento Heitor 3 meses já foram pagos antes (lib/vinculo.js semearHeitor3) */
        try { await semearHeitor3(env); } catch (e) {}
        /* ✓ uma vez (28/dez/2026): tudo dos eventos que já aconteceram sai do Financeiro (lib/vinculo.js semearEventosAntigos) */
        try { await semearEventosAntigos(env); } catch (e) {}
        /* empréstimo sem parcelas que ainda não ganhou a tarefa (ex.: lançado antes de 23/dez) */
        /* 26/dez/2026: uma vez, as tarefas de empréstimo que já existiam ganham a subcategoria 💰 Financeiro › Empréstimos */
        var semT = emListaFin(cfg).filter(function (e) { return !e.quitado && (!e.tarefa || !cfg.subEmp) && !temParcelas(e); });
        if (!cfg.subEmp) { cfg.subEmp = Date.now(); if (!semT.length) try { await gravarFin(env, cfg); } catch (e) {} }
        if (semT.length) try { await tarefasEmp(semT, await lerCaixa(env)); await gravarFin(env, cfg); } catch (e) {}
        /* 🎯 uma vez (26/dez/2026): as metas que já existiam viram tarefas; depois, a cada mudança de meta */
        if (!cfg.metasTf) { if (await tarefasMetas()) { cfg.metasTf = Date.now(); try { await gravarFin(env, cfg); } catch (e) {} } }
        /* 🏦 Bancos (lib/bancos.js): puxa os movimentos de novo por trás se o último puxão tem mais de 6 horas */
        if (context.waitUntil) context.waitUntil(puxarSeVelho(env));
        return tudo(url.searchParams.get("mes"));
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var c = {};
    try { c = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var mes = c.mes;
    /* ⚡ Resposta leve (Farley, 26/dez/2026: "clico em salvar e demora muito"): o tudo() lê o site inteiro (caixa, loja, Informática,
       eventos, assinaturas, bancos...). Com {leve: true} volta só o cadastro (cfg) e a página atualiza os números por trás. */
    var leveR = c.leve === true;
    function porTras(pr) { if (context.waitUntil) context.waitUntil(pr); else return pr; }
    function fimPost() { return leveR ? json({ ok: true, leve: true, cfg: cfg, mes: MES_OK.test(mes || "") ? mes : hoje.slice(0, 7) }) : tudo(mes); }

    if (c.acao === "salvar" && LISTA[c.tipo]) {
        var l = cfg[LISTA[c.tipo]], f = { conta: limparConta, empresa: limparEmpresa, cat: limparCat, meta: limparMeta, compra: limparCompra }[c.tipo];
        var it = f(c.item, cfg), i = l.map(function (x) { return x.id; }).indexOf(it.id);
        if (i < 0 && l.length >= (c.tipo === "compra" ? 300 : c.tipo === "meta" ? 200 : 60)) return json({ erro: "Chegou no máximo de itens." }, 400);
        if (i >= 0) l[i] = it; else l.push(it);
        if (c.tipo === "meta") await porTras(tarefasMetas(it.id));
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "apagar" && LISTA[c.tipo]) {
        var la = cfg[LISTA[c.tipo]], antes = la.length;
        cfg[LISTA[c.tipo]] = la.filter(function (x) { return x.id !== c.id; });
        if (cfg[LISTA[c.tipo]].length === antes) return json({ erro: "Esse item não existe mais." }, 404);
        if (c.tipo === "conta") {
            cfg.empresas.forEach(function (e) { e.contas = (e.contas || []).filter(function (x) { return x !== c.id; }); e.cartoes = (e.cartoes || []).filter(function (x) { return x !== c.id; }); });
            cfg.metas.forEach(function (m) { if (m.conta === c.id) m.conta = ""; });
        }
        if (c.tipo === "meta") { await porTras(tarefasMetas("-")); cfg.compras.forEach(function (x) { if (x.metaId === c.id) x.metaId = ""; }); }
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "guardar" || c.acao === "desguardar") {
        var mt = cfg.metas.filter(function (x) { return x.id === c.id; })[0];
        if (!mt) return json({ erro: "Esse cofrinho não existe mais." }, 404);
        mt.hist = mt.hist || [];
        if (c.acao === "desguardar") mt.hist = mt.hist.filter(function (h) { return h.id !== c.h; });
        else {
            var v = valorF(c.v, true);
            if (!v) return json({ erro: "Escreva o valor." }, 400);
            mt.hist.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: DIA_OK.test(c.dia || "") ? c.dia : hoje, v: v,
                obs: String(c.obs || "").replace(/\s+/g, " ").trim().slice(0, 80) });
            mt.hist = mt.hist.slice(-600);
        }
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "escolherCompras") {
        if (!MES_OK.test(c.mes || "")) return json({ erro: "Mês inválido." }, 400);
        var ids = Array.isArray(c.ids) ? c.ids : [];
        cfg.compras.forEach(function (it) {
            if (it.comprado) return;
            if (ids.indexOf(it.id) >= 0) it.mes = c.mes;
            else if (it.mes === c.mes) it.mes = "";
        });
        cfg.escolhas[c.mes] = hoje;
        Object.keys(cfg.escolhas).forEach(function (k) { if (k < maisMesF(hoje.slice(0, 7), -24)) delete cfg.escolhas[k]; });
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "comprei" || c.acao === "descomprar") {
        var itc = cfg.compras.filter(function (x) { return x.id === c.id; })[0];
        if (!itc) return json({ erro: "Esse item não existe mais." }, 404);
        /* 🐷 Paguei do cofrinho (28/dez/2026): pagou no Mercado Livre direto do Cofrinho Mercado Livre, que o banco não mostra.
           Vira uma saída no caixa geral com conta = o cofrinho (origem "cp:<compra>") e uma retirada na meta Compras mensais
           (hist com cp = id da compra). Desfazer a compra tira os dois. */
        var cxCp = await lerCaixa(env), mudouCp = false, origCp = "cp:" + itc.id;
        var antesN = cxCp.lanc.length;
        cxCp.lanc = cxCp.lanc.filter(function (l) { return l.origem !== origCp; });
        if (cxCp.lanc.length !== antesN) mudouCp = true;
        cfg.metas.forEach(function (m) { if ((m.hist || []).some(function (h) { return h.cp === itc.id; })) m.hist = m.hist.filter(function (h) { return h.cp !== itc.id; }); });
        if (c.acao === "descomprar") itc.comprado = null;
        else {
            var dc = DIA_OK.test(c.dia || "") ? c.dia : hoje;
            itc.comprado = { dia: dc, v: valorF(c.v) || itc.v || 0 };
            if (!itc.mes) itc.mes = dc.slice(0, 7);
            var mCp = c.cofre ? cfg.metas.filter(function (m) { return m.comprasMes && !m.feita; })[0] : null;
            var cofCp = mCp && cfg.contas.filter(function (k) { return k.id === mCp.conta && k.cofre; })[0];
            if (c.cofre && !cofCp) return json({ erro: "Não achei o cofrinho das Compras mensais." }, 400);
            if (cofCp && itc.comprado.v > 0) {
                itc.comprado.cofre = cofCp.id;
                cxCp.lanc.push(novoLanc({ tipo: "saida", v: itc.comprado.v, dia: dc, desc: "🛒 " + itc.nome, conta: cofCp.id, empresa: "pessoal", area: "outro",
                    forma: "Cofrinho", origem: origCp }, acesso.nome || "Farley"));
                mCp.hist = (mCp.hist || []).concat([{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: dc, v: -itc.comprado.v, obs: ("🛒 Paguei do cofrinho: " + itc.nome).slice(0, 80), cp: itc.id }]);
                mudouCp = true;
            }
        }
        if (mudouCp) await gravarCaixa(env, cxCp);
        /* 🎯 item que veio de uma meta: comprou → a meta fica concluída (desfazer reabre).
           🧩 Se é só um item do kit (itemId), marca só esse item e a meta continua aberta (26/dez/2026). */
        var mtc = itc.metaId && cfg.metas.filter(function (x) { return x.id === itc.metaId; })[0];
        if (mtc && itc.itemId) {
            (mtc.itens || []).forEach(function (i) { if (i.id === itc.itemId) i.ok = c.acao === "comprei" && !!itc.comprado; });
            await tarefasMetas(mtc.id);
        } else if (mtc) { mtc.feita = c.acao === "comprei" && itc.comprado ? (itc.comprado.dia || hoje) : ""; await porTras(tarefasMetas(mtc.id)); }
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "concluirMeta") {
        var mc = cfg.metas.filter(function (x) { return x.id === c.id; })[0];
        if (!mc) return json({ erro: "Essa meta não existe mais." }, 404);
        mc.feita = c.feita ? hoje : "";
        await porTras(tarefasMetas(mc.id));
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "regra") {
        cfg.regra = limparRegra(c.item, cfg);
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "transferir") {
        var t = limparTransf(c.item, cfg);
        if (t.erro) return json({ erro: t.erro }, 400);
        cfg.transf.push(t); cfg.transf = cfg.transf.slice(-3000);
        histDaTransf(cfg, t);   // 🎯 para o cofrinho de uma meta = depósito na meta
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "apagarTransf") {
        var tA = cfg.transf.filter(function (x) { return x.id === c.id; })[0];
        if (!tA) return json({ erro: "Essa transferência não existe mais." }, 404);
        cfg.transf = cfg.transf.filter(function (x) { return x !== tA; });
        tirarHistDaTransf(cfg, tA.id);
        /* 🐷 era um lançamento do banco que virou cofrinho: o lançamento volta (e aparece de novo para decidir) */
        if (tA.lanc && tA.lanc.id) {
            var cxT = await lerCaixa(env);
            if (!cxT.lanc.some(function (l) { return l.id === tA.lanc.id; })) { cxT.lanc.push(tA.lanc); await gravarCaixa(env, cxT); }
        }
        await gravarFin(env, cfg);
        return fimPost();
    }
    /* 🐷 Lançamento do banco que foi para um cofrinho (ou voltou dele) → ⇄ transferência com o cofrinho.
       modo "so" = só este; "sempre" = este, os outros iguais já puxados e os próximos viram sozinhos; "sugerir" = só sugere nas próximas. */
    if (c.acao === "paraCofre") {
        var cofreC = cfg.contas.filter(function (x) { return x.id === c.cofre && x.cofre; })[0];
        if (!cofreC) return json({ erro: "Escolha o cofrinho." }, 400);
        var cxC = await lerCaixa(env), lC = cxC.lanc.filter(function (l) { return l.id === c.id; })[0];
        if (!lC) return json({ erro: "Esse lançamento não existe mais." }, 404);
        if (!/^banco:/.test(lC.origem || "") || !lC.conta) return json({ erro: "Só dá para mandar para o cofrinho o que veio do banco." }, 400);
        if (lC.pago === false) return json({ erro: "Esse lançamento ainda está em aberto." }, 400);
        var modo = ["so", "sempre", "sugerir"].indexOf(c.modo) >= 0 ? c.modo : "so", txt = txtCofre(lC.desc + " " + (lC.cli || ""));
        var levar = [lC];
        if (modo === "sempre") cxC.lanc.forEach(function (l) {
            if (l !== lC && /^banco:/.test(l.origem || "") && l.conta === lC.conta && l.pago !== false && txtCofre(l.desc + " " + (l.cli || "")) === txt && (!cofreC.dataIni || l.dia >= cofreC.dataIni)) levar.push(l);
        });
        levar.forEach(function (l) { var tl = lancParaCofre(cfg, l, cofreC); cfg.transf.push(tl); histDaTransf(cfg, tl); });
        cxC.lanc = cxC.lanc.filter(function (l) { return levar.indexOf(l) < 0; });
        cfg.transf = cfg.transf.slice(-3000);
        if (modo !== "so" && txt) {
            cfg.cofreRegras = (cfg.cofreRegras || []).filter(function (r) { return r.txt !== txt; });
            cfg.cofreRegras.push({ txt: txt, cofre: cofreC.id, modo: modo });
            cfg.cofreRegras = cfg.cofreRegras.slice(-200);
        }
        await gravarCaixa(env, cxC); await gravarFin(env, cfg);
        return fimPost();
    }
    /* 🎯 Saldo de hoje (28/dez/2026: "eu posso te falar como estão eles agora e você deixa corrigido"): acerta o saldo inicial
       da conta para o saldo do site ficar igual ao que o banco ou o app mostra hoje. */
    if (c.acao === "ajustarSaldo") {
        var cA = cfg.contas.filter(function (x) { return x.id === c.id; })[0];
        if (!cA) return json({ erro: "Essa conta não existe mais." }, 404);
        if (cA.tipo === "cartao") return json({ erro: "No cartão, mude a dívida inicial." }, 400);
        var alvo = valorF(c.saldo, true);
        var dadosA = await lerDados(env), jA = await juntarTudo(env, dadosA, hoje.slice(0, 4)), pA = painel(cfg, jA.todos, hoje.slice(0, 7), hoje);
        var atualA = (pA.contas.filter(function (x) { return x.id === cA.id; })[0] || {}).saldo || 0;
        cA.saldoIni = Math.round(((cA.saldoIni || 0) + alvo - atualA) * 100) / 100;
        if (!cA.dataIni) cA.dataIni = hoje;
        /* 🎯 cofrinho de uma meta: o guardado da meta também fica igual ao saldo de hoje */
        var mA = cA.cofre ? metaDoCofre(cfg, cA.id) : null;
        if (mA) {
            var gA = (mA.hist || []).reduce(function (t, h) { return t + (h.v || 0); }, 0), dif = Math.round((alvo - gA) * 100) / 100;
            if (Math.abs(dif) > 0.004) mA.hist = (mA.hist || []).concat([{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), dia: hoje, v: dif, obs: "🎯 Acerto: saldo de hoje no cofrinho" }]);
        }
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "naoCofre") {
        var cxN = await lerCaixa(env), lN = cxN.lanc.filter(function (l) { return l.id === c.id; })[0];
        if (!lN || !lN.origem) return json({ erro: "Esse lançamento não existe mais." }, 404);
        if ((cfg.naoCofre || []).indexOf(lN.origem) < 0) cfg.naoCofre = (cfg.naoCofre || []).concat([lN.origem]).slice(-2000);
        await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "lancarParcelas") {
        var n = Math.min(48, Math.max(2, parseInt(c.n, 10) || 2)), base = c.lanc || {}, tot = valor(base.v);
        if (!tot) return json({ erro: "Escreva o valor." }, 400);
        if (!String(base.desc || base.cli || "").trim()) return json({ erro: "Escreva o que foi." }, 400);
        var d0 = DIA_OK.test(base.dia || "") ? base.dia : hoje, parte = Math.floor(tot / n * 100) / 100, cxp = await lerCaixa(env);
        for (var i = 0; i < n; i++) {
            var dt = new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 1 + i, 1)), fim = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
            var di = dt.toISOString().slice(0, 8) + String(Math.min(+d0.slice(8, 10), fim)).padStart(2, "0");
            var vi = i === 0 ? Math.round((tot - parte * (n - 1)) * 100) / 100 : parte;
            cxp.lanc.push(novoLanc(Object.assign({}, base, { v: vi, dia: di, desc: String(base.desc || "").slice(0, 110) + " (" + (i + 1) + "/" + n + ")" }), acesso.nome || "Farley"));
        }
        await gravarCaixa(env, cxp);
        return fimPost();
    }
    /* 🏦 Empréstimos */
    if (c.acao === "salvarEmp") {
        var le = emListaFin(cfg), em = limparEmp(c.item, cfg);
        if (em.erro) return json({ erro: em.erro }, 400);
        var ie = le.map(function (x) { return x.id; }).indexOf(em.id);
        if (ie < 0 && le.length >= 40) return json({ erro: "Chegou no máximo de empréstimos." }, 400);
        if (ie >= 0) le[ie] = em; else le.push(em);
        garantirCatEmp(cfg);
        var cxe = await lerCaixa(env); sincronizarEmp(cxe, em, cfg, acesso.nome || "Farley");
        await gravarCaixa(env, cxe); await tarefasEmp([em], cxe); await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "apagarEmp" || c.acao === "quitarEmp" || c.acao === "pagarEmp") {
        var lq = emListaFin(cfg), eq = lq.filter(function (x) { return x.id === c.id; })[0];
        if (!eq) return json({ erro: "Esse empréstimo não existe mais." }, 404);
        var cxq = await lerCaixa(env);
        if (c.acao === "apagarEmp") { cfg.emprestimos = lq.filter(function (x) { return x !== eq; }); tirarAbertasEmp(cxq, eq.id); }
        else if (c.acao === "quitarEmp") { eq.quitado = c.quitado ? hoje : ""; sincronizarEmp(cxq, eq, cfg, acesso.nome || "Farley"); }
        else {
            var la = lancAvulsoEmp(eq, cfg, c, acesso.nome || "Farley");
            if (!la) return json({ erro: "Escreva o valor." }, 400);
            garantirCatEmp(cfg); cxq.lanc.push(la);
        }
        await gravarCaixa(env, cxq); await tarefasEmp([eq], cxq, c.acao === "apagarEmp"); await gravarFin(env, cfg);
        return fimPost();
    }
    if (c.acao === "editarLanc") {
        var x = c.lanc || {}, cx = await lerCaixa(env), lc = cx.lanc.filter(function (l) { return l.id === x.id; })[0];
        if (!lc) return json({ erro: "Esse lançamento não existe mais." }, 404);
        if (lc.origem && x.v !== undefined && valor(x.v) !== lc.v) return json({ erro: /^emp:/.test(lc.origem) ? "Esse valor vem do empréstimo: mude pela aba 🏦 Empréstimos." : "Esse valor veio de uma tarefa: mude por ela." }, 400);
        if (x.v !== undefined && valor(x.v)) lc.v = valor(x.v);
        if (DIA_OK.test(x.dia || "")) lc.dia = x.dia;
        ["desc", "cli", "forma"].forEach(function (k) { if (x[k] !== undefined) lc[k] = String(x[k]).replace(/\s+/g, " ").trim().slice(k === "desc" ? 120 : 60); });
        if (x.area !== undefined && AREAS.indexOf(x.area) >= 0) lc.area = x.area;
        if (x.empresa && x.empresa !== "pessoal" && x.empresa !== lc.empresa) { lc.pq = 1; delete lc.pes; }
        if (x.evt !== undefined) { var evx = String(x.evt || ""); if (/^[A-Za-z0-9_-]{1,60}$/.test(evx)) lc.evt = evx; else delete lc.evt; }
        ["conta", "cat", "subcat", "empresa"].forEach(function (k) {
            if (x[k] === undefined) return;
            var s = String(x[k] || "").toLowerCase();
            if (/^[a-z0-9-]{1,40}$/.test(s)) lc[k] = s; else delete lc[k];
        });
        await gravarCaixa(env, cx);
        return fimPost();
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
