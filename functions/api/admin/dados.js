/* =========================================================
   /api/admin/dados — leitura e gravação do painel do organizador.
   Só funciona com o login do Cloudflare Access (lib/acesso.js).
   Os dados ficam no KV "DADOS" do Cloudflare, fora do GitHub:
     eventos     lista de eventos (a mesma estrutura de eventos.js)
     convidados  { "id-do-evento": [ { nome, whats, enviado, confirmado, noGrupo (já está no grupo do WhatsApp),
                   naoVai, tipo: "adulto"|"crianca", sexo: "m"|"f", idade,
                   c: código do link de confirmação, respEm: última resposta já aplicada,
                   respPor: primeiro nome de quem respondeu por ele (alguém da família),
                   parc: código do esposo ou da esposa, resp: [ { c: código do responsável, t: "pai"|"mae"|"outro" } ] (na criança) } ] }
     resposta:<evento>:<código>  resposta do convidado pelo link (functions/eventos/confirmar.js),
                 só nos metadados: { r: "sim"|"nao", em, por: código de quem respondeu, se foi alguém da família }
     tarefas     cronograma de cada evento: { "id-do-evento": { base: data do evento quando
                 o cronograma foi montado, itens: [ { id, t, g, dia, ini, fim, feito,
                 resp: a quem está atribuída ("" = administrador; sem resp vale quem criou), nota: anotação deste evento,
                 ed: operador(a) que mudou a tarefa } ],
                 caixa: { itens: [ { id, cat, d, v, pago, forn, e, por } ], meta } (💰 Caixa do evento) } }
     tarefasPadrao  cronograma padrão guardado pelo organizador: [ grupo, nome, dias da festa, início, fim, (a quem está atribuída) ];
     tarefasPadraoSabado  o mesmo, para festas no sábado (sem ele, o painel monta um a partir do padrão do domingo);
                 sem ele, o painel usa o padrão que vem no admin/index.html
     fornecedores  fornecedores de cada evento: { "id-do-evento": [ { tipo, nome, whats, end (endereço), obs, valor, pago, pg (forma de pagamento) } ] }
     agendaFornecedores  agenda fixa de fornecedores, que não some quando um evento é excluído: [ { tipo, nome, whats, end } ]
     ajustes     ajustes do organizador que valem para os próximos eventos:
                 { obs: { "nome-da-tarefa": "observação" }, sucos: [ sabores de suco ], fatores: { item: multiplicador das contas de Compras } }
     contatos    cadastro único de contatos { nome, tel } dos convidados e das assinaturas (lib/contatos.js);
                 o painel só lê (contatosGerais); cada gravação de convidados junta os novos
     usuarios    quem tem acesso de operador (functions/api/admin/usuarios.js; aqui só os nomes)
                 Convidado ou tarefa criado por um operador leva "por": <id dele>;
                 tarefa marcada como feita por ele leva "feitoPor". Regras em lib/operador.js.
     versaoAdmin a versão do administrador de antes da 1ª gravação de um operador (some quando o administrador salva);
                 com ela o painel sabe que foi um operador que salvou no meio (o painel junta sozinho de qualquer jeito)
     versao      marca da última gravação (evita sobrescrever
                 o que foi salvo em outro aparelho)
     backup:...  cópia de antes das gravações, no máximo uma a cada 10 minutos (guardada por 90 dias)
   ========================================================= */

import { conferirAcesso, lerUsuarios, nomeAdmin, json } from "../../../lib/acesso.js";
import { mesclarOperador } from "../../../lib/operador.js";
import { avisarDepois } from "../../../lib/avisos.js";
import { atualizarContatos, dosConvidados, tudoQueExiste, paraPagina, lerContatos } from "../../../lib/contatos.js";

var ID_OK = /^[a-z0-9][a-z0-9-]{0,79}$/;
var DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

async function lerJSON(kv, chave, padrao) {
    var t = await kv.get(chave);
    if (!t) return padrao;
    try { return JSON.parse(t); } catch (e) { return padrao; }
}

function validar(eventos, convidados) {
    if (!Array.isArray(eventos)) return "Lista de eventos inválida.";
    var vistos = {};
    for (var i = 0; i < eventos.length; i++) {
        var ev = eventos[i];
        if (!ev || typeof ev !== "object") return "Evento " + (i + 1) + " inválido.";
        if (!ID_OK.test(ev.id || "")) return "O evento \"" + (ev.titulo || i + 1) + "\" está com o nome curto (id) inválido.";
        if (vistos[ev.id]) return "Tem dois eventos com o mesmo id: " + ev.id;
        vistos[ev.id] = true;
        if (!String(ev.titulo || "").trim()) return "Falta o título de um evento (" + ev.id + ").";
        if (!DATA_OK.test(ev.data || "")) return "Data inválida no evento \"" + ev.titulo + "\".";
    }
    if (!convidados || typeof convidados !== "object" || Array.isArray(convidados)) return "Lista de convidados inválida.";
    for (var k in convidados) {
        if (!Array.isArray(convidados[k])) return "Lista de convidados inválida (" + k + ").";
    }
    return "";
}

function validarTarefas(tarefas, padrao) {
    if (tarefas !== undefined && (!tarefas || typeof tarefas !== "object" || Array.isArray(tarefas))) return "Cronograma de tarefas inválido.";
    for (var k in tarefas || {}) {
        if (!tarefas[k] || !Array.isArray(tarefas[k].itens)) return "Cronograma de tarefas inválido (" + k + ").";
    }
    if (padrao !== undefined && padrao !== null && !Array.isArray(padrao)) return "Cronograma padrão inválido.";
    return "";
}

function validarFornecedores(f) {
    if (f === undefined) return "";
    if (!f || typeof f !== "object" || Array.isArray(f)) return "Lista de fornecedores inválida.";
    for (var k in f) {
        if (!Array.isArray(f[k])) return "Lista de fornecedores inválida (" + k + ").";
    }
    return "";
}

function validarAjustes(a) {
    if (a === undefined || a === null) return "";
    if (typeof a !== "object" || Array.isArray(a)) return "Ajustes inválidos.";
    return "";
}

function validarAgenda(a) {
    if (a === undefined) return "";
    if (!Array.isArray(a)) return "Agenda de fornecedores inválida.";
    return "";
}

/* Respostas dos convidados pelo link: { evento: { código: { r, em } } } */
async function lerRespostas(kv) {
    var respostas = {}, cursor;
    do {
        var l = await kv.list({ prefix: "resposta:", cursor: cursor });
        l.keys.forEach(function (k) {
            var partes = k.name.split(":");
            if (partes.length !== 3 || !k.metadata) return;
            (respostas[partes[1]] = respostas[partes[1]] || {})[partes[2]] = k.metadata;
        });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor);
    return respostas;
}

async function preparar(context) {
    var acesso = await conferirAcesso(context.request, context.env);
    if (acesso.erro) return { resposta: json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status) };
    if (!context.env.DADOS) return { resposta: json({ erro: "O armazenamento ainda não foi ligado (falta o KV \"DADOS\").", codigo: "sem-kv" }, 503) };
    return { acesso: acesso, kv: context.env.DADOS };
}

export async function onRequestGet(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;
    var pessoas = {};
    (await lerUsuarios(context.env)).forEach(function (u) { pessoas[u.id] = u.nome; });
    return json({
        email: p.acesso.email,
        modo: p.acesso.modo,
        papel: p.acesso.papel || "admin",
        nome: p.acesso.nome || "",
        uid: p.acesso.uid || "",
        nomeAdmin: nomeAdmin(context.env),
        pessoas: pessoas,
        eventos: await lerJSON(p.kv, "eventos", null),
        convidados: await lerJSON(p.kv, "convidados", {}),
        respostas: await lerRespostas(p.kv),
        tarefas: await lerJSON(p.kv, "tarefas", {}),
        tarefasPadrao: await lerJSON(p.kv, "tarefasPadrao", null),
        tarefasPadraoSabado: await lerJSON(p.kv, "tarefasPadraoSabado", null),
        fornecedores: await lerJSON(p.kv, "fornecedores", {}),
        agendaFornecedores: await lerJSON(p.kv, "agendaFornecedores", null),
        ajustes: await lerJSON(p.kv, "ajustes", null),
        /* Cadastro único (convidados + assinaturas): só nome e telefone, nunca de onde veio */
        contatosGerais: paraPagina((await lerContatos(p.kv)) || await atualizarContatos(p.kv, [], function () { return tudoQueExiste(p.kv); })),
        versao: (await p.kv.get("versao")) || ""
    });
}

export async function onRequestPut(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;

    var corpo;
    try { corpo = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }

    var erro = validar(corpo.eventos, corpo.convidados || {}) || validarTarefas(corpo.tarefas, corpo.tarefasPadrao) || validarTarefas(undefined, corpo.tarefasPadraoSabado) || validarFornecedores(corpo.fornecedores) || validarAgenda(corpo.agendaFornecedores) || validarAjustes(corpo.ajustes);
    if (erro) return json({ erro: erro }, 400);

    var atual = (await p.kv.get("versao")) || "";
    var operador = p.acesso.papel === "operador";
    /* O operador só acrescenta e preenche o que está vazio (lib/operador.js), comparado com o que está salvo agora:
       não precisa recarregar quando o administrador salvou antes. */
    if (!operador && (corpo.versao || "") !== atual) {
        /* Só um operador salvou depois que o administrador abriu: o painel dele traz as novidades e salva de novo sozinho */
        var doAdmin = (await p.kv.get("versaoAdmin")) || "";
        if (doAdmin && corpo.versao === doAdmin) return json({ erro: "Um operador salvou novidades. Juntando...", codigo: "conflito-operador" }, 409);
        return json({ erro: "Os dados foram alterados em outro aparelho. Recarregue a página antes de salvar.", codigo: "conflito" }, 409);
    }

    var antes = { eventos: await lerJSON(p.kv, "eventos", null), convidados: await lerJSON(p.kv, "convidados", {}),
        tarefas: await lerJSON(p.kv, "tarefas", {}), tarefasPadrao: await lerJSON(p.kv, "tarefasPadrao", null),
        tarefasPadraoSabado: await lerJSON(p.kv, "tarefasPadraoSabado", null),
        fornecedores: await lerJSON(p.kv, "fornecedores", {}), agendaFornecedores: await lerJSON(p.kv, "agendaFornecedores", null),
        ajustes: await lerJSON(p.kv, "ajustes", null) };

    /* O painel salva sozinho a cada clique: para não gastar o limite grátis de gravações do KV (1.000 por dia),
       só grava o que mudou, e a cópia de segurança é no máximo uma a cada 10 minutos (a de antes da 1ª mudança). */
    var mudou = {};
    function trocar(chave, valor) {          // valor null = apagar
        var antigo = antes[chave];
        if (valor === undefined) return;     // painel antigo não manda: não mexe
        if (JSON.stringify(valor === null ? null : valor) === JSON.stringify(antigo === undefined ? null : antigo)) return;
        mudou[chave] = valor;
    }
    trocar("eventos", corpo.eventos);
    trocar("convidados", corpo.convidados || {});
    trocar("tarefas", corpo.tarefas);
    trocar("tarefasPadrao", corpo.tarefasPadrao === undefined ? undefined : corpo.tarefasPadrao || null);
    trocar("tarefasPadraoSabado", corpo.tarefasPadraoSabado === undefined ? undefined : corpo.tarefasPadraoSabado || null);
    trocar("fornecedores", corpo.fornecedores);
    trocar("agendaFornecedores", corpo.agendaFornecedores);
    trocar("ajustes", corpo.ajustes === undefined ? undefined : corpo.ajustes || null);
    var chaves = Object.keys(mudou);
    if (!chaves.length) return json({ ok: true, versao: atual, nada: true });

    if (antes.eventos) {
        var bloco = "backup:" + new Date().toISOString().slice(0, 15);     // ex.: backup:2026-11-30T14:2 (10 minutos)
        if (!(await p.kv.get(bloco))) await p.kv.put(bloco, JSON.stringify(antes), { expirationTtl: 60 * 60 * 24 * 90 });
    }

    /* Operador: só entra o que as regras deixam (lib/operador.js); o resto fica como estava */
    if (operador) {
        var m = mesclarOperador(antes, corpo, p.acesso);
        if (m.erro) return json({ erro: m.erro, codigo: m.codigo || "operador" }, 403);
        if (!m.mudou) return json({ ok: true, versao: atual, nada: true });
        var vo = Date.now().toString(36);
        /* Guarda a versão do administrador de antes (para o painel dele juntar as novidades sozinho) */
        if (!(await p.kv.get("versaoAdmin")) && atual) await p.kv.put("versaoAdmin", atual);
        /* Só grava o que mudou (limite grátis de gravações do KV) */
        if (JSON.stringify(m.convidados) !== JSON.stringify(antes.convidados)) await p.kv.put("convidados", JSON.stringify(m.convidados));
        if (JSON.stringify(m.tarefas) !== JSON.stringify(antes.tarefas)) await p.kv.put("tarefas", JSON.stringify(m.tarefas));
        if (antes.eventos && JSON.stringify(m.eventos) !== JSON.stringify(antes.eventos)) { await p.kv.put("eventos", JSON.stringify(m.eventos)); avisarEventosNovos(context, antes.eventos, m.eventos); }
        if (JSON.stringify(m.fornecedores) !== JSON.stringify(antes.fornecedores)) await p.kv.put("fornecedores", JSON.stringify(m.fornecedores));
        if (m.agendaFornecedores && JSON.stringify(m.agendaFornecedores) !== JSON.stringify(antes.agendaFornecedores)) await p.kv.put("agendaFornecedores", JSON.stringify(m.agendaFornecedores));
        await p.kv.put("versao", vo);
        await atualizarContatos(p.kv, dosConvidados(m.convidados), function () { return tudoQueExiste(p.kv); });
        return json({ ok: true, versao: vo, recarregar: true });
    }

    /* 🔔 Evento novo (12/dez): aviso no celular pelo mesmo ntfy das tarefas. Conta só eventos com título:
       o evento novo nasce sem título (não avisa ainda) e avisa quando ganha um; mudar o título troca o id,
       mas o número de eventos com título não cresce, então não avisa de novo. */
    avisarEventosNovos(context, antes.eventos, mudou.eventos);

    /* 🕑 Registro de quem tirou convidados (19/dez: Cíntia e Mônica sumiram e ninguém sabia como): só grava quando alguém sai */
    if (mudou.convidados && antes.convidados) {
        var saiu = [];
        var ch = function (x) { return x && x.c ? "c:" + x.c : "n:" + String((x && x.nome) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); };
        Object.keys(antes.convidados).forEach(function (id) {
            var agora = {}; ((mudou.convidados || {})[id] || []).forEach(function (x) { agora[ch(x)] = 1; });
            var nomes = (antes.convidados[id] || []).filter(function (x) { return x && String(x.nome || "").trim() && !agora[ch(x)]; }).map(function (x) { return String(x.nome).trim() + (x.confirmado ? " (confirmado)" : ""); });
            if (nomes.length && (mudou.convidados || {})[id]) saiu.push({ em: new Date().toISOString(), quem: p.acesso.nome || p.acesso.email || "", papel: p.acesso.papel || "admin", ev: id, nomes: nomes.slice(0, 50), ua: String(context.request.headers.get("user-agent") || "").slice(0, 120) });
        });
        if (saiu.length) {
            var logC = await lerJSON(p.kv, "log:convidados", []);
            if (!Array.isArray(logC)) logC = [];
            await p.kv.put("log:convidados", JSON.stringify(logC.concat(saiu).slice(-300)));
        }
    }

    var versao = Date.now().toString(36);
    for (var i = 0; i < chaves.length; i++) {
        var k = chaves[i];
        if (mudou[k] === null) await p.kv.delete(k);
        else await p.kv.put(k, JSON.stringify(mudou[k]));
    }
    await p.kv.put("versao", versao);
    /* O administrador salvou: não tem mais novidade de operador para juntar (apaga só se existir, para não gastar gravação) */
    if (await p.kv.get("versaoAdmin")) await p.kv.delete("versaoAdmin");
    /* Convidado novo ou com WhatsApp novo entra no cadastro único de contatos */
    if (mudou.convidados) await atualizarContatos(p.kv, dosConvidados(mudou.convidados), function () { return tudoQueExiste(p.kv); });
    return json({ ok: true, versao: versao });
}

/* 🔔 Evento novo (12/dez; 25/dez também quando a Nayane cria): aviso no celular do Farley */
function avisarEventosNovos(context, antesEventos, depoisEventos) {
    var mudou = { eventos: depoisEventos }, antes = { eventos: antesEventos };
    if (mudou.eventos && Array.isArray(mudou.eventos) && Array.isArray(antes.eventos)) {
        var comTitulo = function (e) { return e && String(e.titulo || "").trim(); };
        var antesIds = {}, qtdAntes = antes.eventos.filter(comTitulo).length;
        antes.eventos.forEach(function (e) { if (comTitulo(e)) antesIds[e.id] = true; });
        var agora = mudou.eventos.filter(comTitulo), novos = agora.filter(function (e) { return !antesIds[e.id]; });
        var cresceu = agora.length - qtdAntes;
        if (cresceu > 0 && novos.length) {
            novos.slice(0, cresceu).forEach(function (e) {
                var p2 = String(e.data || "").split("-");
                /* 🔔 liga/desliga em /avisos/ (tipo "evento") */
                avisarDepois(context, "evento", { title: "🎉 Evento novo criado: " + e.titulo,
                    message: (p2.length === 3 ? p2[2] + "/" + p2[1] + "/" + p2[0] : "") + (e.hora ? " · " + e.hora : "") + (e.local ? " · " + e.local : "") + "\nOs avisos das tarefas dele chegam na hora de cada uma. Toque para abrir o painel.",
                    tags: ["tada"], priority: 4, click: "https://azulmarinhoinfo.com.br/admin/#" + encodeURIComponent(e.id) });
            });
        }
    }
}
