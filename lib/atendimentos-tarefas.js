/* =========================================================
   💻 → 📋 Todo chamado dos Atendimentos vira uma tarefa em /agenda/ (Farley, 24/dez/2026:
   "se eu não agendar, ele já fica na tarefa... já classificado da forma certa lá na tarefa,
    para fazer os filtros depois. Mas ficasse também com o botão de eu agendar").

   A tarefa fica no grupo 💻 Informática, subcategoria "Chamados" (criada sozinha se faltar),
   com a etiqueta #chamado e origem { tipo: "atendimento", id: <id do chamado> }.
   Ela NÃO ganha dia na agenda: quando o Farley agenda pelo chamado (📅 Agendar), quem aparece
   na agenda é o atendimento (atend:agenda), como sempre. A tarefa só mostra "📅 agendado dd/mm"
   (campo agCh) para não aparecer duas vezes no mesmo horário.

   O chamado manda no que vem dele: título (nº, cliente, equipamento e etapa), anotação de
   cima e agCh. Grupo, prioridade, passos e o resto o Farley muda à vontade na /agenda/.
   Chamado Entregue/Cancelado conclui a tarefa; reabrir volta ela. Concluir a tarefa na
   /agenda/ não mexe no chamado. chSt guarda a etapa da última vez, para só concluir/reabrir
   quando a etapa muda (assim não desfaz o que ele marcou na /agenda/).
   Chamado apagado: a tarefa aberta dele é apagada junto.
   ========================================================= */

import { lerDados, gravar, CH_DADOS, novoId as novoIdAg } from "./agenda.js";
import { ETAPA_NOME, EMPRESAS } from "./atendimentos.js";

var FECHADO = { entregue: 1, cancelado: 1 };
function chave(x) { return String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function n4(n) { return String(n || 0).padStart(4, "0"); }

/* Grupo da empresa: 💻 Informática, ⚡ Volt (grupo "automacao") ou 🛡️ Vigia (grupo "seguranca"), subcategoria "Chamados" */
function grupoInformatica(dados, emp) {
    var seg = (EMPRESAS[emp] || EMPRESAS.informatica).seg;
    var nomes = { informatica: ["informatica"], volt: ["automacao", "volt", "eletrica"], vigia: ["seguranca", "vigia"] }[emp] || ["informatica"];
    var g = dados.listas.filter(function (l) { return l.id === seg; })[0] ||
        dados.listas.filter(function (l) { return nomes.some(function (n) { return chave(l.nome).indexOf(n) >= 0; }); })[0];
    /* ⚡ Volt / 🛡️ Vigia sem grupo ainda: cria igual à /agenda/?seg= faria (mesmo nome, ícone e cor de assets/js/segmentos.js) */
    var NOVO = { volt: { nome: "Automação", icone: "⚡", cor: "#CA8A04" }, vigia: { nome: "Segurança", icone: "🛡️", cor: "#7C3AED" } }[emp];
    if (!g && NOVO && dados.listas.length < 40) { g = { id: novoIdAg(), nome: NOVO.nome, icone: NOVO.icone, cor: NOVO.cor, subs: [], particular: false }; dados.listas.push(g); }
    if (!g) return { lista: "geral", subcat: "", mudou: false };
    if (!Array.isArray(g.subs)) g.subs = [];
    var s = g.subs.filter(function (x) { return chave(x.nome) === "chamados"; })[0], mudou = false;
    if (!s && g.subs.length < 30) { s = { id: novoIdAg(), nome: "Chamados" }; g.subs.push(s); mudou = true; }
    return { lista: g.id, subcat: s ? s.id : "", mudou: mudou };
}

function equipTxt(c) { var e = c.equip || {}; return [e.tipo, e.marca, e.modelo].filter(Boolean).join(" ") || "equipamento"; }

/* Sincroniza todos os chamados com as tarefas. Grava só se alguma coisa mudou. */
/* emp = empresa (lib/atendimentos.js, EMPRESAS). A tarefa guarda origem.emp (sem emp = Informática). */
export async function sincronizarTarefas(env, chamados, clientes, agenda, apagado, emp) {
    emp = EMPRESAS[emp] ? emp : "informatica";
    var ic = EMPRESAS[emp].icone;
    function daEmp(t) { return t.origem && t.origem.tipo === "atendimento" && (t.origem.emp || "informatica") === emp; }
    var dados = await lerDados(env);
    var antes = JSON.stringify(dados);
    var cli = {}; (clientes || []).forEach(function (c) { cli[c.id] = c; });
    /* 👥 cliente da área Clientes ligado a este cliente dos Atendimentos (atId) */
    var cliArea = {};
    try {
        var cd = JSON.parse(await env.DADOS.get("clientes:dados") || "{}");
        (cd && Array.isArray(cd.lista) ? cd.lista : []).forEach(function (c) { if (c) [c.atId].concat(Array.isArray(c.atIds) ? c.atIds : []).forEach(function (x) { if (x) cliArea[x] = c.id; }); });
    } catch (e) {}
    var hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    var prox = {};
    (agenda || []).forEach(function (a) {
        if (!a || !a.chamadoId || a.feito || !a.dia || a.dia < hoje) return;
        var p = prox[a.chamadoId];
        if (!p || a.dia + (a.ini || "") < p.dia + (p.ini || "")) prox[a.chamadoId] = { dia: a.dia, ini: a.ini || "" };
    });
    var porCh = {};
    dados.tarefas.forEach(function (t) { if (daEmp(t)) porCh[t.origem.id] = t; });
    var gi = null, agora = Date.now(), existe = {};
    (chamados || []).forEach(function (c) {
        existe[c.id] = 1;
        var cl = cli[c.clienteId] || {};
        var titulo = ic + " Chamado Nº " + n4(c.num) + " — " + (cl.nome || "cliente") + " — " + equipTxt(c) + " (" + (ETAPA_NOME[c.status] || c.status) + ")";
        var nota = c.defeito ? "Defeito / pedido: " + c.defeito : "";
        var t = porCh[c.id];
        if (!t) {
            if (dados.tarefas.length >= 3000) return;
            if (!gi) gi = grupoInformatica(dados, emp);
            t = { id: novoIdAg(), t: titulo, nota: nota, lista: gi.lista, subcat: gi.subcat, prio: 0, flag: false, tags: ["chamado"],
                prazo: "", prazoHora: "", resp: "admin", privada: false, sub: [], repete: "",
                origem: emp === "informatica" ? { tipo: "atendimento", id: c.id } : { tipo: "atendimento", id: c.id, emp: emp }, chSt: c.status,
                criadoPor: c.criadoPor || "admin", autor: c.autor || "Farley", criadoEm: c.criadoEm || agora,
                feito: !!FECHADO[c.status] };
            if (t.feito) { t.feitoEm = agora; t.feitoPor = "Chamado " + (ETAPA_NOME[c.status] || ""); }
            if (!t.subcat) delete t.subcat;
            dados.tarefas.push(t);
            porCh[c.id] = t;
        } else {
            t.t = titulo; t.nota = nota;
            if (!Array.isArray(t.tags)) t.tags = [];
            if (t.tags.indexOf("chamado") < 0 && t.tags.length < 10) t.tags.push("chamado");
            if (t.chSt !== c.status) {
                if (FECHADO[c.status] && !t.feito) { t.feito = true; t.feitoEm = agora; t.feitoPor = "Chamado " + (ETAPA_NOME[c.status] || ""); }
                else if (!FECHADO[c.status] && FECHADO[t.chSt] && t.feito) { t.feito = false; delete t.feitoEm; delete t.feitoPor; }
                t.chSt = c.status;
            }
        }
        if (cliArea[c.clienteId] && !t.cliId) t.cliId = cliArea[c.clienteId];
        if (prox[c.id]) t.agCh = prox[c.id]; else delete t.agCh;
    });
    /* chamado apagado: a tarefa aberta some junto (a concluída fica no histórico) */
    if (apagado) dados.tarefas = dados.tarefas.filter(function (t) { return !(daEmp(t) && t.origem.id === apagado && !existe[apagado] && !t.feito); });
    if (JSON.stringify(dados) !== antes) await gravar(env, CH_DADOS, dados);
}
