/* =========================================================
   /api/atendimentos — sistema de atendimentos da Informática (página /atendimentos/)
   Precisa do login do site (🔑 Entrar). Admin (Farley) faz tudo; operador(a) só adiciona.

     GET   { clientes, chamados, agenda, eventos, contatos, papel, eu, ics }  (ics: código do link do calendário, admin e operador)
     POST  { acao, ... }
       Clientes:   "novoCliente" {cliente}   "editarCliente" {cliente}   "apagarCliente" {id} (só admin, sem chamados)
       Chamados:   "novoChamado" {chamado, cliente?}  (cliente = cadastro novo na mesma hora)
                   "editarChamado" {chamado}  (admin: todos; operador: só os que criou)
                   "etapa" {id, status}       (todos; só o admin reabre um entregue/cancelado)
                   "nota" {id, t}             (todos: anotação com quem e quando)
                   "apagarChamado" {id}       (só admin)
       Agenda:     "novoAgenda" {item}   "editarAgenda" {item} (admin e operador: todos — a Nayane ajuda a organizar a agenda)
                   "feitoAgenda" {id, feito} (todos)   "apagarAgenda" {id} (só admin)
       Calendário: "icsNovo"  troca o código do link do calendário (só admin)
   Nome, telefone e e-mail dos clientes também vão para o cadastro único "contatos" (lib/contatos.js).
   Toda resposta devolve o estado inteiro, igual ao GET.
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import {
    CH_CLIENTES, CH_CHAMADOS, CH_CONTADOR, CH_AGENDA, CH_CONFIG, ID_OK, ETAPAS,
    novoId, ler, gravar, limparCliente, limparChamado, limparAgenda, tarefasDosEventos, hojeBrasilia
} from "../../lib/atendimentos.js";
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

    var clientes = await ler(env, CH_CLIENTES, []);
    var chamados = await ler(env, CH_CHAMADOS, []);
    var agenda = await ler(env, CH_AGENDA, []);
    var config = await ler(env, CH_CONFIG, {});

    async function resposta(extra) {
        var cts = (await lerContatos(env.DADOS)) || [];
        if (!config.ics) { config.ics = novoCodigo(); await gravar(env, CH_CONFIG, config); }
        return json(Object.assign({
            ok: true, clientes: clientes, chamados: chamados, agenda: agenda,
            eventos: await tarefasDosEventos(env, hojeBrasilia()),
            contatos: paraPagina(cts), papel: papel, eu: eu,
            ics: config.ics || ""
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
    async function contato(c) {
        if (c && c.nome) await atualizarContatos(env.DADOS, [{ nome: c.nome, tel: c.tel, email: c.email }], function () { return tudoQueExiste(env.DADOS); });
    }
    function achar(lista, id) {
        id = String(id || "");
        return ID_OK.test(id) ? lista.findIndex(function (x) { return x.id === id; }) : -1;
    }
    var SUMIU = { erro: "Isso não existe mais. Atualize a página." };

    /* ---------------- Clientes ---------------- */
    if (acao === "novoCliente") {
        var nc = limparCliente(corpo.cliente);
        if (!nc.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        if (clientes.length >= MAX) return json({ erro: "Limite de clientes atingido." }, 400);
        carimboNovo(nc); clientes.push(nc);
        await gravar(env, CH_CLIENTES, clientes); await contato(nc);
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
            await gravar(env, CH_CLIENTES, clientes); await gravar(env, CH_AGENDA, agenda);
            return resposta();
        }
        if (!meu(clientes[pc])) return json(SO_DELE, 403);
        var ec = limparCliente(corpo.cliente);
        if (!ec.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
        Object.assign(clientes[pc], ec); carimboEdit(clientes[pc]);
        await gravar(env, CH_CLIENTES, clientes); await contato(ec);
        return resposta();
    }

    /* ---------------- Chamados ---------------- */
    if (acao === "novoChamado") {
        var ch = limparChamado(corpo.chamado);
        if (corpo.cliente && !ch.clienteId) {
            var cn = limparCliente(corpo.cliente);
            if (!cn.nome) return json({ erro: "Escreva o nome do cliente." }, 400);
            carimboNovo(cn); clientes.push(cn);
            await gravar(env, CH_CLIENTES, clientes); await contato(cn);
            ch.clienteId = cn.id;
        }
        if (!ch.clienteId || !clientes.some(function (c) { return c.id === ch.clienteId; })) return json({ erro: "Escolha o cliente do chamado." }, 400);
        if (!ch.defeito && !ch.equip.tipo) return json({ erro: "Escreva o defeito ou o serviço pedido." }, 400);
        if (!ehAdmin) { ch.itens = []; ch.maoObra = 0; ch.desconto = 0; }
        var n = (parseInt(await env.DADOS.get(CH_CONTADOR), 10) || 0) + 1;
        n = Math.max(n, chamados.reduce(function (m, c) { return Math.max(m, c.num || 0); }, 0) + 1);
        await env.DADOS.put(CH_CONTADOR, String(n));
        carimboNovo(ch); ch.num = n; ch.status = "aberto";
        ch.etapas = [{ s: "aberto", em: agora, quem: autor }]; ch.notas = [];
        chamados.push(ch);
        await gravar(env, CH_CHAMADOS, chamados);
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
            (c.notas = c.notas || []).push({ t: t, em: agora, quem: autor, por: eu });
            if (c.notas.length > 200) c.notas = c.notas.slice(-200);
        } else {
            if (!meu(c)) return json(SO_DELE, 403);
            var ed = limparChamado(corpo.chamado);
            if (!ed.clienteId || !clientes.some(function (x) { return x.id === ed.clienteId; })) return json({ erro: "Escolha o cliente do chamado." }, 400);
            /* Operador(a) não mexe em valores (peças, mão de obra e desconto ficam como estavam) */
            if (!ehAdmin) { delete ed.itens; delete ed.maoObra; delete ed.desconto; }
            Object.assign(c, ed); carimboEdit(c);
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

    if (acao === "icsNovo") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        config.ics = novoCodigo(); await gravar(env, CH_CONFIG, config);
        return resposta();
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
