/* =========================================================
   /api/atendimentos — sistema de atendimentos da Informática (página /atendimentos/)
   🏢 ?emp=volt / ?emp=vigia = o MESMO sistema para a Azul Marinho Volt e a Vigia (24/dez/2026),
   cada empresa com os seus clientes, chamados, agenda, estoque e caixa (chaves do KV em lib/atendimentos.js, EMPRESAS).
   Sem ?emp = Informática (chaves atend:... de sempre).
   Precisa do login do site (🔑 Entrar). Admin (Farley) faz tudo; operador(a) só adiciona.

     GET   { clientes, chamados, agenda, eventos, contatos, papel, eu, ics, tipos }  (ics: código do link do calendário, admin e operador)
     POST  { acao, ... }
       Clientes:   "novoCliente" {cliente}   "editarCliente" {cliente}   "apagarCliente" {id} (só admin, sem chamados)
       Chamados:   "novoChamado" {chamado, cliente?}  (cliente = cadastro novo na mesma hora)
                   "editarChamado" {chamado}  (admin: todos; operador: só os que criou)
                   "etapa" {id, status}       (todos; só o admin reabre um entregue/cancelado)
                   "nota" {id, t}             (todos: anotação com quem, quando e em qual etapa)
                   Todo chamado vira tarefa em /agenda/ (💻 Informática › Chamados, lib/atendimentos-tarefas.js).
                   "apagarChamado" {id}       (só admin)
       Agenda:     "novoAgenda" {item}   "editarAgenda" {item} (admin e operador: todos — a Nayane ajuda a organizar a agenda)
                   "feitoAgenda" {id, feito} (todos)   "apagarAgenda" {id} (só admin)
       Calendário: "icsNovo"  troca o código do link do calendário (só admin)
       Estoque:    "novoEstoque" {item}  "editarEstoque"/"apagarEstoque" (só admin)
                   "movEstoque" {id, tipo:"entrada"|"saida", qtd, obs, custo?, noCaixa?} (todos; custo/caixa só admin)
                   Peças do estoque nos chamados (itens com estId) saem e voltam sozinhas.
       Caixa:      "receber" {id(chamado), valor, forma, data} (todos: 💵 Recebi do cliente)
                   "novoLanc"/"editarLanc"/"apagarLanc" {lanc}, "saldoInicial" {valor} (só admin)
                   lanc.clienteId = cliente ligado (opcional, mesmo sem chamado). Categoria nova escrita no lançamento
                   entra sozinha na lista. "cats" {tipo, lista, renomear?:[{de,para}]} muda a lista de categorias (só admin)
       O operador (Nayane) VÊ tudo, custos e caixa inclusive (Farley 24/dez), mas não muda valores nem o caixa.
   Nome, telefone e e-mail dos clientes também vão para o cadastro único "contatos" (lib/contatos.js).
   Toda resposta devolve o estado inteiro, igual ao GET.
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import {
    ID_OK, ETAPAS,
    novoId, ler, gravar, limparCliente, limparChamado, limparAgenda, tarefasDosEventos, hojeBrasilia,
    limparEstoque, limparLanc, baixarEstoque, totalChamado, guardarTipo, catsDoCaixa,
    empDe, chaves
} from "../../lib/atendimentos.js";
import { sincronizarTarefas } from "../../lib/atendimentos-tarefas.js";
import { ligarUm } from "../../lib/clientes-unico.js";
import { atualizarContatos, tudoQueExiste, paraPagina, lerContatos } from "../../lib/contatos.js";

var MAX = 5000;
var SO_ADMIN = { erro: "🔒 Só o administrador (Farley) pode fazer isso.", codigo: "operador" };
var SO_DELE = { erro: "🔒 Isso foi cadastrado pelo Farley. Você pode adicionar anotações e mudar a etapa, mas só edita o que você mesmo criou.", codigo: "operador" };

function novoCodigo() {
    var b = new Uint8Array(12); crypto.getRandomValues(b);
    return Array.from(b, function (x) { return (x % 36).toString(36); }).join("");
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var papel = acesso.papel === "operador" ? "operador" : "admin";
    var eu = papel === "admin" ? "admin" : String(acesso.uid || "");
    var autor = String(acesso.nome || (papel === "admin" ? "Farley" : "")).slice(0, 40);
    var ehAdmin = papel === "admin";
    var emp = empDe(new URL(request.url).searchParams.get("emp"));
    var K = chaves(emp);
    var CH_CLIENTES = K.CLIENTES, CH_CHAMADOS = K.CHAMADOS, CH_CONTADOR = K.CONTADOR, CH_AGENDA = K.AGENDA, CH_CONFIG = K.CONFIG,
        CH_ESTOQUE = K.ESTOQUE, CH_MOVS = K.MOVS, CH_CAIXA = K.CAIXA;

    var clientes = await ler(env, CH_CLIENTES, []);
    var chamados = await ler(env, CH_CHAMADOS, []);
    var agenda = await ler(env, CH_AGENDA, []);
    var config = await ler(env, CH_CONFIG, {});
    var estoque = await ler(env, CH_ESTOQUE, []);
    var movs = await ler(env, CH_MOVS, []);
    var caixa = await ler(env, CH_CAIXA, { saldoInicial: 0, lancs: [] });
    if (!Array.isArray(caixa.lancs)) caixa.lancs = [];

    async function resposta(extra, apagado) {
        /* 📋 todo chamado vira tarefa na /agenda/ (grava só se mudou; erro aqui não atrapalha os atendimentos) */
        try { await sincronizarTarefas(env, chamados, clientes, agenda, apagado, emp); } catch (e) {}
        var cts = (await lerContatos(env.DADOS)) || [];
        if (!config.ics) { config.ics = novoCodigo(); await gravar(env, CH_CONFIG, config); }
        /* Quanto cada chamado já recebeu (todos veem); o caixa e o custo das peças, só o admin */
        var pagos = {};
        caixa.lancs.forEach(function (l) { if (l.tipo === "entrada" && l.chamadoId) pagos[l.chamadoId] = Math.round(((pagos[l.chamadoId] || 0) + l.valor) * 100) / 100; });
        var recebidos = {};
        caixa.lancs.forEach(function (l) { if (l.tipo === "entrada" && l.chamadoId) (recebidos[l.chamadoId] = recebidos[l.chamadoId] || []).push({ id: l.id, valor: l.valor, data: l.data, forma: l.forma, autor: l.autor }); });
        var est = estoque;   /* 24/dez: a Nayane VÊ os valores (custos e caixa); só não edita (Farley) */
        var chs = chamados;
        return json(Object.assign({
            ok: true, emp: emp, clientes: clientes, chamados: chs, agenda: agenda,
            estoque: est, movs: movs.slice(-400), pagos: pagos, recebidos: recebidos,
            caixa: Object.assign({}, caixa, { cats: catsDoCaixa(caixa) }),
            eventos: await tarefasDosEventos(env, hojeBrasilia()),
            contatos: paraPagina(cts), papel: papel, eu: eu,
            ics: config.ics || "", tipos: Array.isArray(config.tipos) ? config.tipos : []
        }, extra || {}));
    }
    if (request.method === "GET") return resposta();
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");
    var agora = Date.now();
    function meu(x) { return ehAdmin || (eu && x.criadoPor === eu); }
    function carimboNovo(x) { x.id = novoId(); x.criadoEm = agora; x.criadoPor = eu; x.autor = autor; return x; }
    function carimboEdit(x) { x.editadoPor = autor; x.editadoEm = agora; }
    /* 👥 Cadastro único (28/dez/2026): o cliente dos Atendimentos liga ao cliente da tela principal de Clientes
       (só acrescenta o que falta lá; sem par claro, não liga). x = o cliente como ficou na lista desta empresa. */
    async function unico(x) {
        try { if (x && await ligarUm(env, emp, x)) await gravar(env, CH_CLIENTES, clientes); } catch (e) {}
    }
    async function contato(c) {
        if (c && c.nome) await atualizarContatos(env.DADOS, [{ nome: c.nome, tel: c.tel, email: c.email }], function () { return tudoQueExiste(env.DADOS); });
    }
    function achar(lista, id) {
        id = String(id || "");
        return ID_OK.test(id) ? lista.findIndex(function (x) { return x.id === id; }) : -1;
    }
    var SUMIU = { erro: "Isso não existe mais. Atualize a página." };
    /* Peça do estoque: guarda o custo do dia (para o lucro) e confere se ainda existe */
    function custos(c) {
        (c.itens || []).forEach(function (i) {
            if (!i.estId) return;
            var e = estoque.find(function (x) { return x.id === i.estId; });
            if (!e) { delete i.estId; return; }
            if (i.custo == null) i.custo = e.custo || 0;
        });
    }
    async function baixa(antes, depois, ch) {
        if (baixarEstoque(estoque, movs, antes, depois, autor, ch)) { await gravar(env, CH_ESTOQUE, estoque); await gravar(env, CH_MOVS, movs); }
    }

    /* ---------------- Clientes ---------------- */
    if (acao === "novoCliente") {
        var nc = limparCliente(corpo.cliente);
        if (!nc.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        if (clientes.length >= MAX) return json({ erro: "Limite de clientes atingido." }, 400);
        carimboNovo(nc); clientes.push(nc);
        await gravar(env, CH_CLIENTES, clientes); await contato(nc); await unico(nc);
        return resposta({ novoId: nc.id });
    }
    if (acao === "editarCliente" || acao === "apagarCliente") {
        var pc = achar(clientes, acao === "apagarCliente" ? corpo.id : corpo.cliente && corpo.cliente.id);
        if (pc < 0) return json(SUMIU, 404);
        if (acao === "apagarCliente") {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            var cid = clientes[pc].id;
            if (chamados.some(function (c) { return c.clienteId === cid; })) return json({ erro: "Esse cliente tem chamados. Apague os chamados dele antes (ou deixe o cadastro)." }, 400);
            clientes.splice(pc, 1);
            agenda.forEach(function (a) { if (a.clienteId === cid) a.clienteId = ""; });
            /* Lançamentos do caixa ligados a ele continuam no caixa, só sem o cliente */
            var mudouCx = false;
            caixa.lancs.forEach(function (l) { if (l.clienteId === cid) { l.clienteId = ""; mudouCx = true; } });
            await gravar(env, CH_CLIENTES, clientes); await gravar(env, CH_AGENDA, agenda);
            if (mudouCx) await gravar(env, CH_CAIXA, caixa);
            return resposta();
        }
        if (!meu(clientes[pc])) return json(SO_DELE, 403);
        var ec = limparCliente(corpo.cliente);
        if (!ec.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        Object.assign(clientes[pc], ec); carimboEdit(clientes[pc]);
        await gravar(env, CH_CLIENTES, clientes); await contato(ec); await unico(clientes[pc]);
        return resposta();
    }

    /* ---------------- Chamados ---------------- */
    if (acao === "novoChamado") {
        var ch = limparChamado(corpo.chamado);
        if (corpo.cliente && !ch.clienteId) {
            var cn = limparCliente(corpo.cliente);
            if (!cn.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
            carimboNovo(cn); clientes.push(cn);
            await gravar(env, CH_CLIENTES, clientes); await contato(cn); await unico(cn);
            ch.clienteId = cn.id;
        }
        if (!ch.clienteId || !clientes.some(function (c) { return c.id === ch.clienteId; })) return json({ erro: "Escolha o cliente do chamado." }, 400);
        if (!ch.defeito && !ch.equip.tipo) return json({ erro: "Escreva o defeito ou o serviço pedido." }, 400);
        if (!ehAdmin) { ch.itens = []; ch.maoObra = 0; ch.desconto = 0; }
        var n = (parseInt(await env.DADOS.get(CH_CONTADOR), 10) || 0) + 1;
        n = Math.max(n, chamados.reduce(function (m, c) { return Math.max(m, c.num || 0); }, 0) + 1);
        await env.DADOS.put(CH_CONTADOR, String(n));
        if (guardarTipo(config, ch.equip.tipo, emp)) await gravar(env, CH_CONFIG, config);
        carimboNovo(ch); ch.num = n; ch.status = "aberto";
        ch.etapas = [{ s: "aberto", em: agora, quem: autor }]; ch.notas = [];
        custos(ch);
        chamados.push(ch);
        await gravar(env, CH_CHAMADOS, chamados);
        await baixa(null, ch, ch);
        return resposta({ novoId: ch.id, novoNum: n });
    }
    if (["editarChamado", "etapa", "nota", "apagarChamado"].indexOf(acao) >= 0) {
        var pk = achar(chamados, acao === "editarChamado" ? corpo.chamado && corpo.chamado.id : corpo.id);
        if (pk < 0) return json(SUMIU, 404);
        var c = chamados[pk];
        if (acao === "apagarChamado") {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            chamados.splice(pk, 1);
            agenda.forEach(function (a) { if (a.chamadoId === c.id) a.chamadoId = ""; });
            await gravar(env, CH_AGENDA, agenda);
            await baixa(c, null, c);          /* as peças voltam para o estoque */
            await gravar(env, CH_CHAMADOS, chamados);
            return resposta(null, c.id);      /* a tarefa aberta dele na /agenda/ sai junto */
        } else if (acao === "etapa") {
            var s = String(corpo.status || "");
            if (ETAPAS.indexOf(s) < 0) return json({ erro: "Etapa inválida." }, 400);
            if (!ehAdmin && (c.status === "entregue" || c.status === "cancelado")) return json({ erro: "🔒 Esse chamado já foi fechado. Só o Farley reabre.", codigo: "operador" }, 403);
            if (s !== c.status) {
                c.status = s;
                (c.etapas = c.etapas || []).push({ s: s, em: agora, quem: autor });
                if (c.etapas.length > 60) c.etapas = c.etapas.slice(-60);
            }
        } else if (acao === "nota") {
            var t = String(corpo.t || "").replace(/\r/g, "").trim().slice(0, 2000);
            if (!t) return json({ erro: "Escreva a anotação." }, 400);
            (c.notas = c.notas || []).push({ t: t, em: agora, quem: autor, por: eu, s: c.status });
            if (c.notas.length > 200) c.notas = c.notas.slice(-200);
        } else {
            if (!meu(c)) return json(SO_DELE, 403);
            var ed = limparChamado(corpo.chamado);
            if (!ed.clienteId || !clientes.some(function (x) { return x.id === ed.clienteId; })) return json({ erro: "Escolha o cliente do chamado." }, 400);
            /* Operador(a) não mexe em valores (peças, mão de obra e desconto ficam como estavam) */
            if (!ehAdmin) { delete ed.itens; delete ed.maoObra; delete ed.desconto; }
            var antesItens = { itens: (c.itens || []).slice() };
            if (ed.itens) ed.itens.forEach(function (i) {   /* mantém o custo já guardado da mesma peça */
                var v = i.estId && (c.itens || []).find(function (x) { return x.estId === i.estId && x.custo != null; });
                if (v) i.custo = v.custo;
            });
            Object.assign(c, ed); carimboEdit(c);
            if (guardarTipo(config, ed.equip.tipo, emp)) await gravar(env, CH_CONFIG, config);
            custos(c);
            if (ed.itens) await baixa(antesItens, c, c);
        }
        await gravar(env, CH_CHAMADOS, chamados);
        return resposta();
    }

    /* ---------------- Agenda ---------------- */
    if (acao === "novoAgenda") {
        var na = limparAgenda(corpo.item);
        if (!na.dia || !na.ini) return json({ erro: "Escolha o dia e a hora do atendimento." }, 400);
        if (!na.titulo && !na.clienteId) return json({ erro: "Escreva o que vai ser feito ou escolha o cliente." }, 400);
        if (agenda.length >= MAX) return json({ erro: "Limite da agenda atingido." }, 400);
        carimboNovo(na); na.feito = false;
        agenda.push(na);
        await gravar(env, CH_AGENDA, agenda);
        return resposta({ novoId: na.id });
    }
    if (["editarAgenda", "feitoAgenda", "apagarAgenda"].indexOf(acao) >= 0) {
        var pa = achar(agenda, acao === "editarAgenda" ? corpo.item && corpo.item.id : corpo.id);
        if (pa < 0) return json(SUMIU, 404);
        var a = agenda[pa];
        if (acao === "apagarAgenda") {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            agenda.splice(pa, 1);
        } else if (acao === "feitoAgenda") {
            a.feito = !!corpo.feito; a.feitoEm = a.feito ? agora : 0; a.quem = a.feito ? autor : "";
        } else {
            /* A agenda é de todos: o operador(a) também ajuda a organizar os horários do Farley */
            var ea = limparAgenda(corpo.item);
            if (!ea.dia || !ea.ini) return json({ erro: "Escolha o dia e a hora do atendimento." }, 400);
            if (!ea.titulo && !ea.clienteId) return json({ erro: "Escreva o que vai ser feito ou escolha o cliente." }, 400);
            Object.assign(a, ea); carimboEdit(a);
        }
        await gravar(env, CH_AGENDA, agenda);
        return resposta();
    }

    /* ---------------- 📦 Estoque ---------------- */
    if (acao === "novoEstoque") {
        var ne = limparEstoque(corpo.item);
        if (!ne.nome) return json({ erro: "Escreva o nome da peça ou produto." }, 400);
        if (estoque.length >= MAX) return json({ erro: "Limite do estoque atingido." }, 400);
        if (!ehAdmin) { ne.custo = 0; ne.preco = 0; ne.min = 0; }
        carimboNovo(ne); estoque.push(ne);
        if (ne.qtd) movs.push({ id: novoId(), itemId: ne.id, nome: ne.nome, tipo: "entrada", qtd: ne.qtd, em: agora, quem: autor, chamadoId: "", obs: "Cadastro" });
        await gravar(env, CH_ESTOQUE, estoque); await gravar(env, CH_MOVS, movs);
        return resposta({ novoId: ne.id });
    }
    if (acao === "editarEstoque" || acao === "apagarEstoque") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var pe = achar(estoque, acao === "apagarEstoque" ? corpo.id : corpo.item && corpo.item.id);
        if (pe < 0) return json(SUMIU, 404);
        if (acao === "apagarEstoque") estoque.splice(pe, 1);
        else {
            var ee = limparEstoque(corpo.item);
            if (!ee.nome) return json({ erro: "Escreva o nome da peça ou produto." }, 400);
            var qAntes = estoque[pe].qtd || 0;
            Object.assign(estoque[pe], ee); carimboEdit(estoque[pe]);
            if (ee.qtd !== qAntes) movs.push({ id: novoId(), itemId: estoque[pe].id, nome: ee.nome, tipo: "ajuste", qtd: ee.qtd - qAntes, em: agora, quem: autor, chamadoId: "", obs: "Ajuste: era " + qAntes + ", ficou " + ee.qtd });
        }
        await gravar(env, CH_ESTOQUE, estoque); await gravar(env, CH_MOVS, movs);
        return resposta();
    }
    if (acao === "movEstoque") {
        var pm = achar(estoque, corpo.id);
        if (pm < 0) return json(SUMIU, 404);
        var tipo = corpo.tipo === "saida" ? "saida" : "entrada", q = parseInt(corpo.qtd, 10);
        if (!(q > 0 && q < 100000)) return json({ erro: "Escreva a quantidade." }, 400);
        var it = estoque[pm];
        it.qtd = (it.qtd || 0) + (tipo === "entrada" ? q : -q);
        var obs = String(corpo.obs || "").trim().slice(0, 200);
        movs.push({ id: novoId(), itemId: it.id, nome: it.nome, tipo: tipo, qtd: q, em: agora, quem: autor, chamadoId: "", obs: obs });
        if (movs.length > 3000) movs.splice(0, movs.length - 3000);
        /* Compra de estoque: o admin pode atualizar o custo e lançar a despesa no caixa */
        var cu = parseFloat(String(corpo.custo || "").replace(",", "."));
        if (ehAdmin && tipo === "entrada" && cu > 0) {
            it.custo = Math.round(cu * 100) / 100;
            if (corpo.noCaixa) {
                var lc = limparLanc({ tipo: "saida", valor: it.custo * q, cat: "Peças / estoque", desc: q + "x " + it.nome + (obs ? " — " + obs : ""), data: hojeBrasilia() });
                carimboNovo(lc); caixa.lancs.push(lc); await gravar(env, CH_CAIXA, caixa);
            }
        }
        await gravar(env, CH_ESTOQUE, estoque); await gravar(env, CH_MOVS, movs);
        return resposta();
    }

    /* ---------------- 💰 Caixa ---------------- */
    if (acao === "receber") {             /* 💵 Recebi do cliente (admin e operador) */
        var pr = achar(chamados, corpo.id);
        if (pr < 0) return json(SUMIU, 404);
        var rc = limparLanc({ tipo: "entrada", valor: corpo.valor, forma: corpo.forma, data: corpo.data, cat: "Serviços", chamadoId: chamados[pr].id, clienteId: chamados[pr].clienteId });
        if (!rc.valor) return json({ erro: "Escreva o valor recebido." }, 400);
        var cl = clientes.find(function (x) { return x.id === chamados[pr].clienteId; });
        rc.desc = "Chamado Nº " + String(chamados[pr].num).padStart(4, "0") + (cl ? " — " + cl.nome : "");
        carimboNovo(rc); caixa.lancs.push(rc);
        (chamados[pr].notas = chamados[pr].notas || []).push({ t: "💵 Recebido " + rc.valor.toFixed(2).replace(".", ",") + (rc.forma ? " (" + rc.forma + ")" : ""), em: agora, quem: autor, por: eu, s: chamados[pr].status });
        await gravar(env, CH_CAIXA, caixa); await gravar(env, CH_CHAMADOS, chamados);
        return resposta();
    }
    if (["novoLanc", "editarLanc", "apagarLanc", "saldoInicial", "cats"].indexOf(acao) >= 0) {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var cats = catsDoCaixa(caixa);
        /* Cliente ligado: só vale se existir; categoria escrita que ainda não está na lista entra nela */
        var conferirLanc = function (l) {
            if (l.clienteId && !clientes.some(function (x) { return x.id === l.clienteId; })) l.clienteId = "";
            if (l.cat && !cats[l.tipo].some(function (c) { return c.toLowerCase() === l.cat.toLowerCase(); })) { cats[l.tipo].push(l.cat); caixa.cats = cats; }
        };
        if (acao === "saldoInicial") {
            caixa.saldoInicial = parseFloat(String(corpo.valor || "0").replace(/\./g, "").replace(",", ".")) || 0;
        } else if (acao === "cats") {
            var tp = corpo.tipo === "saida" ? "saida" : "entrada";
            var nova = catsDoCaixa({ cats: { entrada: tp === "entrada" ? corpo.lista : [], saida: tp === "saida" ? corpo.lista : [] } })[tp];
            if (!nova.length) return json({ erro: "Deixe pelo menos uma categoria." }, 400);
            cats[tp] = nova; caixa.cats = cats;
            /* Renomear: os lançamentos com o nome antigo passam para o novo */
            (Array.isArray(corpo.renomear) ? corpo.renomear : []).slice(0, 60).forEach(function (r) {
                var de = String(r && r.de || "").trim().toLowerCase(), para = String(r && r.para || "").replace(/\s+/g, " ").trim().slice(0, 40);
                if (!de || !para) return;
                caixa.lancs.forEach(function (l) { if (l.tipo === tp && String(l.cat || "").toLowerCase() === de) l.cat = para; });
            });
        } else if (acao === "novoLanc") {
            var nl = limparLanc(corpo.lanc);
            if (!nl.valor) return json({ erro: "Escreva o valor." }, 400);
            if (!nl.desc && !nl.cat) return json({ erro: "Escreva a descrição." }, 400);
            conferirLanc(nl);
            carimboNovo(nl); caixa.lancs.push(nl);
        } else {
            var pl = achar(caixa.lancs, acao === "apagarLanc" ? corpo.id : corpo.lanc && corpo.lanc.id);
            if (pl < 0) return json(SUMIU, 404);
            if (acao === "apagarLanc") caixa.lancs.splice(pl, 1);
            else {
                var el = limparLanc(corpo.lanc);
                if (!el.valor) return json({ erro: "Escreva o valor." }, 400);
                el.chamadoId = caixa.lancs[pl].chamadoId;
                /* Recebimento de chamado: o cliente é sempre o do chamado */
                var chl = el.chamadoId && chamados.find(function (x) { return x.id === el.chamadoId; });
                if (chl) el.clienteId = chl.clienteId || "";
                conferirLanc(el);
                Object.assign(caixa.lancs[pl], el); carimboEdit(caixa.lancs[pl]);
            }
        }
        await gravar(env, CH_CAIXA, caixa);
        return resposta();
    }

    if (acao === "icsNovo") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        config.ics = novoCodigo(); await gravar(env, CH_CONFIG, config);
        return resposta();
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
