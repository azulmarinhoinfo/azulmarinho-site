/* =========================================================
   📋 Tarefas e agenda (página /agenda/) — funções comuns
   A lista de tarefas pessoal do Farley e da(s) operadora(s) (Nayane), no estilo
   Lembretes da Apple / Microsoft To Do, e a AGENDA GERAL que junta tudo o que
   tem dia e hora no site.

   KV "DADOS":
     agenda:dados   { listas: [ { id, nome, icone, cor, subs: [ { id, nome } ] (subcategorias), criadoPor } ],
                      ocultas: { "<admin|id do operador>": [ ids dos grupos que essa pessoa escondeu ] },
                      tarefas: [ { id, t, nota, lista, subcat (id da subcategoria do grupo), prio (0 nenhuma, 1 baixa, 2 média, 3 alta), flag (⭐),
                                   tags: [..], prazo "AAAA-MM-DD", prazoHora "HH:MM",
                                   ag: { dia, ini, fim } (📅 está na agenda: bloqueia o horário),
                                   resp: "admin" | <id do operador> | "ambos",
                                   privada (só o Farley vê; para os outros aparece "🔒 Ocupado"),
                                   sub: [ { t, f, dia, ini, min } ] (passos; dia/ini = quando fazer ou cobrar o passo, min = quanto tempo leva),
                                   min (tempo da tarefa em minutos, quando não tem passos com tempo),
                                   outras: [ { lista, subcat } ] (a tarefa aparece também nesses grupos),
                                   repete: "" | "dia" | "semana" | "mes" | "ano" | "datas",
                                   repDatas: ["AAAA-MM-DD", ..] (com "datas": só nesses dias, sem ser todo mês),
                                   repAte "AAAA-MM-DD" (opcional): repete só até esse dia,
                                   repPassos "continuar" (opcional): ao repetir, os passos ficam como estão (marcados continuam marcados);
                                            sem ele, recomeçam desmarcados. Os textos dos passos ficam sempre.
                                   naoFez (✖ Não fiz: saiu da lista sem ser feita; conta na efetividade),
                                   repDias: [..] (opcional) com "semana": dias da semana 0 dom … 6 sáb (ex.: [1,4] = seg e qui);
                                            com "mes": dias do mês 1…31 (ex.: [5,20]; 31 num mês curto = último dia),
                                   origem: { tipo: "manutencao", id } (de onde veio),
                                   cliId (👥 cliente da área Clientes; o histórico fica em clientes:hist, lib/clientes.js),
                                   st (🚦 status, lista STATUS), stDesde (ms), stPara (status para o qual mudou: concluída por troca),
                                   stProxId / stDe (a tarefa criada pela troca de status e a de onde ela veio),
                                   feito, feitoEm, feitoPor, criadoPor, autor, criadoEm, editadoPor, editadoEm } ] }
     agenda:config  { ics: { "<admin|id do operador|geral>": código } }  links de calendário (iPhone/Google)
     agenda:cache:sports  datas da loja Sports (guardado 10 min, para não ler todas as encomendas a cada vez)

   A agenda junta (só leitura, cada uma continua sendo mudada na página dela):
     🎉 tarefas dos eventos (KV tarefas, com "quem faz": Farley, Nayane ou os dois) e o dia da festa
     💻 atendimentos da Informática (KV atend:agenda)
     (eventos, Piscina e atendimentos vêm com editavel: a agenda mexe neles pela ação "ext" de /api/agenda)
     🌊 rotina da Piscina (piscina/agenda.js)
     📺 assinaturas: prazo de resposta e renovação (só o Farley vê)
     👕 loja Sports: parcelas a receber e pós-venda (KV sports:encomenda:*, mesmo KV)
   ========================================================= */

import { tarefasDoDia, INICIO_PADRAO, piscinaComMudanca, passosDoDia, DIAS as PIS_DIAS, semanaDe } from "../piscina/agenda.js";
import { lembretesFin, lerFin } from "./fin-config.js";
import { EMPRESAS, EMP_IDS, chaves, paginaEmp } from "./atendimentos.js";
import { assinAprov } from "./zap-retorno.js";

export var CH_DADOS = "agenda:dados";
export var CH_CONFIG = "agenda:config";
export var CH_PISCINA = "agenda:piscina";   // { "AAAA-MM-DD": { feito, naoFez, nota, f:[passos feitos], ini, para } } mudanças feitas pela agenda
var CH_SPORTS = "agenda:cache:sports";
export var CH_EXT_AJ = "agenda:ext:ajustes";
export { CH_SPORTS };
export var ID_OK = /^[a-z0-9]{3,40}$/;
export var PESSOA_OK = /^(admin|ambos|[a-z0-9][a-z0-9-]{0,39})$/;
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
export var REPETE = ["", "dia", "semana", "mes", "ano", "datas"];
export var MAX_TAREFAS = 3000;
/* 🚦 Status da tarefa de atendimento/serviço (Farley, 22/dez/2026): "quando eu mudo o status, ele já conclui aquela
   tarefa, cria uma outra tarefa com o próximo passo". Mudar o status (ação "status" do /api/agenda) conclui a tarefa
   e cria outra igual com o status novo; o histórico do cliente guarda a troca e quanto tempo ficou em cada um.
   "fim" (Finalizado) só conclui. A MESMA lista está em assets/js/segmentos.js (window.STATUS): mude nos dois. */
export var STATUS = [
    { id: "orc", n: "Orçamento", i: "📝" },
    { id: "atend", n: "Em atendimento", i: "🛠️" },
    { id: "peca", n: "Aguardando peça/compra", i: "📦" },
    { id: "cliente", n: "Aguardando o cliente", i: "⏳" },
    { id: "entregue", n: "Entregue", i: "📤" },
    { id: "nota", n: "Emitir nota fiscal", i: "🧾" },
    { id: "pagto", n: "Aguardando pagamento", i: "💵" },
    { id: "resp", n: "Aguardando resposta", i: "💬" },     // 28/dez/2026: o robô (Bob/H4) mandou e espera a pessoa responder
    { id: "fim", n: "Finalizado", i: "🏁", fim: true }
];
/* 🚦 Status cadastrados (Farley, 26/dez/2026: "precisa em um lugar poder cadastrar os status... na informática, no Vigia,
   no Volt, no Esportes, ou fazer um status para todos"). Ficam em agenda:config.status (tela 🚦 Status da /agenda/):
   [{ id, n, i, cor, segs: [ids de assets/js/segmentos.js] (vazio = todos), off: true (escondido/apagado), fim: true (só conclui) }].
   Os de cima (STATUS) são a base: dá para renomear, mudar ícone, cor, ordem, segmento e esconder, mas o id fica
   (ex.: "pagto" abre o 💰). Os novos têm id "x..."; apagado e sem tarefa usando some de vez; com tarefa fica escondido. */
var ST_CUSTOM = /^x[a-z0-9]{3,12}$/;
var STATUS_ATUAL = STATUS.slice();
function limparUmStatus(x, base) {
    if (!x || typeof x !== "object") return null;
    var n = String(x.n || "").replace(/\s+/g, " ").trim().slice(0, 40);
    var i = String(x.i || "").trim().slice(0, 8);
    var o = { id: base ? base.id : String(x.id || ""), n: n || (base ? base.n : ""), i: i || (base ? base.i : "🔹") };
    if (!o.n) return null;
    if (/^#[0-9a-fA-F]{6}$/.test(x.cor || "")) o.cor = String(x.cor);
    var sg = Array.isArray(x.segs) ? x.segs.filter(function (z, k, a) { return /^[a-z0-9-]{2,30}$/.test(z) && a.indexOf(z) === k; }).slice(0, 20) : [];
    if (sg.length) o.segs = sg;
    if (x.off === true) o.off = true;
    if (base ? base.fim : x.fim === true) o.fim = true;
    if (base) o.base = true;
    return o;
}
export function listaStatus(cfg) {
    var out = [], visto = {};
    (Array.isArray(cfg) ? cfg : []).forEach(function (x) {
        if (!x || visto[x.id] || out.length >= 40) return;
        var base = STATUS.filter(function (b) { return b.id === x.id; })[0];
        if (!base && !ST_CUSTOM.test(x.id || "")) return;
        var o = limparUmStatus(x, base);
        if (o) { out.push(o); visto[o.id] = 1; }
    });
    STATUS.forEach(function (b) { if (!visto[b.id]) out.push(Object.assign({ base: true }, b)); });
    return out;
}
/* Antes de usar statusDe com os cadastrados: o /api/agenda e o /api/clientes chamam com agenda:config.status */
export function usarStatus(cfg) { STATUS_ATUAL = listaStatus(cfg); return STATUS_ATUAL; }
export function statusAtuais() { return STATUS_ATUAL; }
export function statusDe(id) { return STATUS_ATUAL.filter(function (x) { return x.id === id; })[0] || null; }

export var LISTAS_PADRAO = [
    { id: "geral", nome: "Geral", icone: "📥", cor: "#00ADEF" },
    { id: "pessoal", nome: "Pessoal", icone: "👤", cor: "#7C3AED" },
    { id: "casa", nome: "Casa", icone: "🏠", cor: "#16A34A" },
    { id: "informatica", nome: "Informática", icone: "💻", cor: "#0F1F47" },
    { id: "sports", nome: "Sports", icone: "👕", cor: "#EA580C" },
    { id: "eventos", nome: "Eventos", icone: "🎉", cor: "#DB2777" }
    /* 🛒 O grupo Compras saiu (Farley, 27/dez/2026): o que precisa comprar fica em 💰 Financeiro › 🎯 Metas */
];

export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function novoCodigo() {
    var b = new Uint8Array(14); crypto.getRandomValues(b);
    return Array.from(b, function (x) { return (x % 36).toString(36); }).join("");
}
function txt(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max); }
function linha(v, max) { return txt(v, max).replace(/\s+/g, " "); }

export async function ler(env, chave, padrao) {
    var t = await env.DADOS.get(chave);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}
export async function gravar(env, chave, v) { await env.DADOS.put(chave, JSON.stringify(v)); }

export async function lerDados(env) {
    var d = await ler(env, CH_DADOS, null);
    if (!d || typeof d !== "object") d = {};
    if (!Array.isArray(d.listas) || !d.listas.length) d.listas = LISTAS_PADRAO.map(function (l) { return Object.assign({ criadoPor: "admin" }, l); });
    if (!Array.isArray(d.tarefas)) d.tarefas = [];
    if (!d.ocultas || typeof d.ocultas !== "object") d.ocultas = {};
    d.listas.forEach(function (l) { if (!Array.isArray(l.subs)) l.subs = []; });
    return d;
}

export function limparLista(l) {
    l = l || {};
    var cor = /^#[0-9a-fA-F]{6}$/.test(l.cor || "") ? l.cor : "#00ADEF";
    /* Subcategorias do grupo (ex.: Casa → Elétrica, Jardim, Piscina) */
    var subs = (Array.isArray(l.subs) ? l.subs : []).slice(0, 30).map(function (x) {
        return { id: ID_OK.test((x && x.id) || "") ? x.id : novoId() + Math.random().toString(36).slice(2, 4), nome: linha(x && x.nome, 40) };
    }).filter(function (x) { return x.nome; });
    return { nome: linha(l.nome, 40), icone: linha(l.icone, 8) || "📋", cor: cor, subs: subs, particular: l.particular === true };
}

/* 🔒 Grupo particular do Farley: o grupo some para os outros e TODAS as tarefas dele contam como particulares
   (para os outros aparecem só como "🔒 Ocupado" na agenda). Tirar o 🔒 do grupo volta tudo ao normal. */
export function ehParticular(t, listas) {
    if (t.resp === "ambos") return false;   // 👥 dos dois: a Nayane sempre vê (Farley, 16/dez/2026)
    if (t.privada) return true;
    if (t.publica) return false;            // 👁️ desmarcou 🔒 Particular num grupo particular: a Nayane vê (Farley, 26/dez/2026)
    return (listas || []).some(function (l) { return l.id === t.lista && l.particular; });
}

/* O que vem da página, conferido. Não mexe em id, quem criou, feito... (isso é do servidor) */
/* 🤖 A parte de um robô na tarefa: o que ele faz, instruções e (📞 cobrar retorno) quem, quando e até quando.
   "cobrar" (cobrança do H4 pelo 💰) só quando o H4 é o responsável principal, como antes. */
export function limparAg(c, rb, ehPrincipal) {
    c = c && typeof c === "object" ? c : {};
    var fz = String(c.faz || "");
    var a = { faz: /^(conferir|lembrar|retorno)$/.test(fz) || (fz === "cobrar" && rb === "jarvis" && ehPrincipal) ? fz : "lembrar" };
    var ins = txt(c.instr, 1000); if (ins) a.instr = ins;
    if (a.faz === "retorno") {
        var sg = c.seg && typeof c.seg === "object" ? c.seg : {}, wz = String(sg.whats || "").replace(/\D/g, "").slice(0, 15);
        var seg = { nome: linha(sg.nome, 60), whats: wz.length >= 10 ? wz : "", freq: /^(1|2|7|dias)$/.test(String(sg.freq)) ? String(sg.freq) : "1",
            hora: HORA_OK.test(sg.hora || "") ? sg.hora : "10:00", ate: DIA_OK.test(sg.ate || "") ? sg.ate : "", de: DIA_OK.test(sg.de || "") ? sg.de : "", pararResp: sg.pararResp !== false };
        if (seg.freq === "dias") { seg.dias = (Array.isArray(sg.dias) ? sg.dias : []).map(Number).filter(function (d) { return d >= 0 && d <= 6; }).filter(function (d, i, x) { return x.indexOf(d) === i; }).sort(); if (!seg.dias.length) seg.dias = [1, 2, 3, 4, 5]; }
        a.seg = seg;
        /* ✅ 1ª mensagem aprovada na prévia (lib/zap-retorno.js): fica só se a pessoa e as instruções são as mesmas da aprovação */
        var ap = c.aprov && typeof c.aprov === "object" ? c.aprov : null;
        if (ap && typeof ap.texto === "string" && ap.texto.trim() && ap.texto.length <= 2000 && /^[0-9a-f]{16}$/.test(ap.sig || "") && /^[0-9a-f]{64}$/.test(ap.tk || "") && ap.sig === assinAprov(rb, a))
            a.aprov = { texto: ap.texto, sig: ap.sig, tk: ap.tk, em: +ap.em || 0 };
    }
    return a;
}
export function limparTarefa(t) {
    t = t || {};
    var o = {
        t: linha(t.t, 200),
        nota: txt(t.nota, 6000),
        lista: ID_OK.test(t.lista || "") ? t.lista : "geral",
        subcat: ID_OK.test(t.subcat || "") ? t.subcat : "",
        local: linha(t.local, 40),
        prio: Math.max(0, Math.min(3, parseInt(t.prio, 10) || 0)),
        flag: t.flag === true,
        tags: (Array.isArray(t.tags) ? t.tags : []).map(function (x) { return linha(x, 24).replace(/^#+/, ""); }).filter(Boolean).slice(0, 10),
        prazo: DIA_OK.test(t.prazo || "") ? t.prazo : "",
        prazoHora: HORA_OK.test(t.prazoHora || "") ? t.prazoHora : "",
        resp: PESSOA_OK.test(t.resp || "") ? t.resp : "admin",
        privada: t.privada === true && t.resp !== "ambos",
        sub: (Array.isArray(t.sub) ? t.sub : []).slice(0, 200).map(limparPasso).filter(function (s) { return s.t; }),
        repete: REPETE.indexOf(t.repete) >= 0 ? t.repete : ""
    };
    if (!o.local) delete o.local;
    /* 👁️ publica: tarefa do Farley num grupo 🔒 particular que a Nayane pode ver (ele desmarcou 🔒 Particular) */
    if (t.publica === true && !o.privada && o.resp !== "ambos") o.publica = true;
    /* 🗺️ Endereço da tarefa (Farley, 24/dez/2026): com endereço, ela entra nas Rotas do dia (/rotas/), no dia dela
       (📅 agenda ou prazo; sem dia, na rota de hoje até ser feita). rota:false = tem endereço mas fica fora da rota. */
    var endT = linha(t.end, 200);
    if (endT) { o.end = endT; if (t.rota === false) o.rota = false; }
    var rd = limparRepDias(o.repete, t.repDias);
    if (rd.length) o.repDias = rd;
    /* 🕒 Horário de cada dia da repetição (Farley, 26/dez/2026): repHoras { "w3": {ini, fim} (quarta), "d11": {...} (dia 11 do mês) } */
    if (rd.length && (o.repete === "semana" || o.repete === "mes") && t.repHoras && typeof t.repHoras === "object") {
        var rh = {};
        rd.forEach(function (v) {
            var k = (o.repete === "semana" ? "w" : "d") + v, h = t.repHoras[k];
            if (h && HORA_OK.test(h.ini || "")) rh[k] = { ini: h.ini, fim: HORA_OK.test(h.fim || "") && h.fim > h.ini ? h.fim : "" };
        });
        if (Object.keys(rh).length) o.repHoras = rh;
    }
    if (o.repete === "datas") {
        var ds = (Array.isArray(t.repDatas) ? t.repDatas : []).filter(function (d) { return DIA_OK.test(d || ""); });
        ds = ds.filter(function (d, i) { return ds.indexOf(d) === i; }).sort().slice(0, 60);
        if (ds.length) o.repDatas = ds; else o.repete = "";
    }
    if (o.repete && o.repete !== "datas" && DIA_OK.test(t.repAte || "")) o.repAte = t.repAte;
    /* 🔁 Horário só de uma vez futura (Farley, 26/dez/2026): repExc { "AAAA-MM-DD": {ini, fim} } */
    if (o.repete && t.repExc && typeof t.repExc === "object") {
        var rx = {};
        Object.keys(t.repExc).filter(function (k) { return DIA_OK.test(k); }).sort().slice(-60).forEach(function (k) { var h = t.repExc[k]; if (h && HORA_OK.test(h.ini || "")) rx[k] = { ini: h.ini, fim: HORA_OK.test(h.fim || "") && h.fim > h.ini ? h.fim : "" }; });
        if (Object.keys(rx).length) o.repExc = rx;
    }
    if (o.repete && t.repPassos === "continuar") o.repPassos = "continuar";
    if (o.repete && (t.repUtil === "antes" || t.repUtil === "depois")) o.repUtil = t.repUtil;
    /* 🔁 A cada N (Farley, 26/dez/2026: algicida da piscina a cada 15 dias): N dias, semanas ou meses. Só sem dias escolhidos. */
    /* 📅 Todo mês num dia da semana (Farley, 26/dez/2026: "Revisar metas" no 1º domingo do mês): repSem = [n, dia] (n 1 a 4, 5 = o último; dia 0 = domingo) */
    if (o.repete === "mes" && !rd.length && Array.isArray(t.repSem)) { var nS = parseInt(t.repSem[0], 10), wS = parseInt(t.repSem[1], 10); if (nS >= 1 && nS <= 5 && wS >= 0 && wS <= 6) o.repSem = [nS, wS]; }
    var rc = parseInt(t.repCada, 10);
    if (rc > 1 && /^(dia|semana|mes)$/.test(o.repete) && !rd.length && !o.repSem) o.repCada = Math.min(rc, 12);
    var mn = parseInt(t.min, 10);
    if (mn > 0) o.min = Math.min(mn, 100 * 60);
    /* Outros grupos onde a tarefa também aparece (ex.: tablet da Informática + camisas da Sports) */
    var outras = [];
    (Array.isArray(t.outras) ? t.outras : []).forEach(function (x) {
        if (!x || !ID_OK.test(x.lista || "") || x.lista === o.lista && (x.subcat || "") === o.subcat) return;
        var sc = ID_OK.test(x.subcat || "") ? x.subcat : "";
        if (!outras.some(function (y) { return y.lista === x.lista && y.subcat === sc; }) && outras.length < 6) outras.push({ lista: x.lista, subcat: sc });
    });
    if (outras.length) o.outras = outras;
    o.tags = o.tags.filter(function (x, i) { return o.tags.indexOf(x) === i; });
    if (!o.prazo) o.prazoHora = "";
    if (t.agAuto) o.agAuto = typeof t.agAuto === "string" ? linha(t.agAuto, 20) : 1;   // 🕒 horário vago já posto pelo site (lib/sports.js horarioVago): não põe de novo
    var a = t.ag;
    if (a && DIA_OK.test(a.dia || "")) {
        o.ag = { dia: a.dia, ini: HORA_OK.test(a.ini || "") ? a.ini : "", fim: HORA_OK.test(a.fim || "") ? a.fim : "" };
        if (!o.ag.ini) o.ag.fim = "";
    }
    if (t.origem && /^(manutencao|atendimento|evento|assinatura|sports|pagamentos|reserva|emprestimo|piscina|meta|pedido|contasCasa)$/.test(t.origem.tipo || "") && ID_OK.test(t.origem.id || ""))
        o.origem = { tipo: t.origem.tipo, id: t.origem.id };
    /* 💰 Pagamento do cliente (só o admin mexe): quem paga, WhatsApp, valor e de que área. pg/lanc são do servidor. */
    var pg = limparPagto(t.pag);
    if (pg && (pg.v || pg.cli)) o.pag = pg;
    /* 👥 Cliente da tarefa (área Clientes, lib/clientes.js): tudo o que acontece nela vai para o histórico dele */
    if (ID_OK.test(t.cliId || "")) o.cliId = t.cliId;
    if (statusDe(t.st) || ST_CUSTOM.test(t.st || "")) o.st = t.st;
    /* 🤖 Tarefa do H4 ou do Bob (Farley, 26/dez/2026: "deveria ter um campo de instruções"): o que o agente faz
       (agFaz: cobrar = o H4 cobra o cliente no WhatsApp; conferir = na data, vê se foi pago e avisa o Farley, sem cobrar;
       lembrar = só lembra o Farley; padrão) e as instruções livres (agInstr), que vão junto para o agente.
       Cobrar só existe no H4 (o Bob é dos eventos). */
    /* 👥 Vários responsáveis (Farley, 26/dez/2026): pessoas e robôs além do principal, cada um com a sua parte.
       A tarefa aparece no filtro de cada um. resp continua sendo o principal (o que já existia segue igual). */
    if (Array.isArray(t.resps)) {
        var vistosR = {}; vistosR[o.resp] = 1;
        var rs = t.resps.filter(function (r) { return r && PESSOA_OK.test(r.q || "") && r.q !== "ambos" && !vistosR[r.q] && (vistosR[r.q] = 1); })
            .slice(0, 6).map(function (r) {
                var x = { q: r.q }, pt = linha(r.parte, 300); if (pt) x.parte = pt;
                /* 📅 parte da pessoa com dia e hora próprios na agenda (28/dez/2026); robô usa o horário do bloco dele */
                if (r.q !== "jarvis" && r.q !== "sexta" && DIA_OK.test(r.dia || "")) { x.dia = r.dia; if (HORA_OK.test(r.ini || "")) x.ini = r.ini; }
                return x;
            });
        if (rs.length) o.resps = rs;
    }
    var ptP = linha(t.respParte, 300); if (ptP && o.resps) o.respParte = ptP;
    var robos = [o.resp].concat((o.resps || []).map(function (r) { return r.q; })).filter(function (q) { return q === "jarvis" || q === "sexta"; });
    if (robos.length) {
        /* 🤖 Cada robô da tarefa com a sua ação e a sua configuração (Farley, 27/dez/2026: "o Bob pode fazer uma confirmação e o H4
           cobrar um retorno"): o.ags = { sexta: {faz, instr, seg}, jarvis: {...} }. agFaz/agInstr continuam = os do robô principal
           (o responsável, se for robô; senão o primeiro), para o que já existia (lembretes, cobrança do H4) seguir igual.
           Página antiga (sem ags): a configuração que veio vale para o robô de seg.robo ou para o principal. */
        var principal = robos.indexOf(o.resp) >= 0 ? o.resp : robos[0];
        var fonteA = t.ags && typeof t.ags === "object" && !Array.isArray(t.ags) ? t.ags : null;
        var donoVelho = t.seg && robos.indexOf(t.seg.robo) >= 0 ? t.seg.robo : principal;
        var ags = {};
        robos.forEach(function (rb) {
            var c = fonteA ? (fonteA[rb] || {}) : rb === donoVelho ? { faz: t.agFaz, instr: t.agInstr, seg: t.seg } : {};
            ags[rb] = limparAg(c, rb, rb === o.resp);
        });
        o.ags = ags;
        o.agFaz = ags[principal].faz;
        if (ags[principal].instr) o.agInstr = ags[principal].instr;
    }
    if (o.cliId && linha(t.pedPor, 60)) o.pedPor = linha(t.pedPor, 60);   // 🏢 quem da empresa cliente pediu          // 🚦 status (stDesde, stPara, stDe, stProxId são do servidor)
    /* 🛒 Venda ligada a uma empresa (Farley, 28/dez/2026): id do segmento (assets/js/segmentos.js); sem emp = pessoal / nenhuma */
    if (EMP_VENDA.indexOf(t.emp) >= 0) o.emp = t.emp;
    return o;
}
var REF_OK = /^(as|tf|sp):[A-Za-z0-9:_-]{1,110}$/;
var AREAS_OK = /^(eventos|camisas|assinaturas|informatica|piscinas|eletrica|seguranca|outro)$/;
function valorR(v) { var n = Number(String(v == null ? "" : v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1e7) : 0; }
function limparPagto(x) {
    if (!x || typeof x !== "object") return null;
    var o = {}, v = valorR(x.v), tl = String(x.tel || "").replace(/\D/g, "").slice(0, 15), cl = linha(x.cli, 60);
    if (v) o.v = v; if (tl) o.tel = tl; if (cl) o.cli = cl;
    if (AREAS_OK.test(x.area || "")) o.area = x.area;
    if (REF_OK.test(x.ref || "")) o.ref = x.ref;
    if (x.tipo === "pagar") o.tipo = "pagar";      // 💸 conta a pagar (sem tipo = a receber); os passos seguem o tipo da tarefa
    /* 💳 Forma de pagamento, parcelas (cartão de crédito) e nº da nota fiscal (22/dez/2026) */
    if (/^(pix|dinheiro|debito|credito|boleto|transf|outro)$/.test(x.forma || "")) o.forma = x.forma;
    var pa = parseInt(x.parc, 10); if (o.forma === "credito" && pa > 1) o.parc = Math.min(pa, 24);
    var nf = linha(x.nf, 30); if (nf) o.nf = nf;
    /* 📅 Data combinada com o cliente e ✉️ mensagem de cobrança própria (26/dez/2026, Farley: "quando eu colocasse
       aguardar pagamento, já era para abrir... data do pagamento, forma de pagamento e a mensagem que vai enviar").
       venc: o 🤖 H4 cobra por esta data (lib/zap-jarvis.js); msg: o texto do dia (aceita {nome} {valor} {data} {pix}). */
    if (DIA_OK.test(x.venc || "")) o.venc = x.venc;
    var msg = txt(x.msg, 600); if (msg) o.msg = msg;
    /* 🧾 Itens (22/dez/2026): descrição de cada valor (ex.: 2 serviços); o valor da tarefa é a soma */
    if (Array.isArray(x.itens)) {
        var its = x.itens.slice(0, 30).map(function (i) { return { d: linha(i && i.d, 80), v: valorR(i && i.v) }; }).filter(function (i) { return i.d || i.v; });
        if (its.length) {
            o.itens = its;
            var soma = its.reduce(function (a, i) { return a + i.v; }, 0);
            if (soma) o.v = Math.round(soma * 100) / 100;
        }
    }
    return o;
}
/* Campos do servidor (recebido em, lançamento no caixa, como desfazer): só ele põe e tira */
export var CAMPOS_PG = ["pg", "lanc", "desf", "vincB", "antigo"];   // vincB: 🔗 o lanc é o movimento do banco (lib/vinculo.js)

/* Um passo: texto, feito, e se quiser o dia/hora de fazer (ou cobrar) e quanto tempo leva */
export function limparPasso(s) {
    s = s || {};
    var p = { t: linha(s.t, 120), f: !!s.f };
    if (DIA_OK.test(s.dia || "")) { p.dia = s.dia; if (HORA_OK.test(s.ini || "")) p.ini = s.ini; if (s.agAuto) p.agAuto = linha(s.agAuto, 20); }   // 🕒 horário vago posto pelo site (lib/horario-auto.js)
    var m = parseInt(s.min, 10); if (m > 0) p.min = Math.min(m, 24 * 60);
    if (typeof s.mid === "string" && /^[\w-]{1,40}$/.test(s.mid)) p.mid = s.mid;   // 💰 passo de uma pessoa da cobrança das assinaturas
    /* 💰 Passo que é um pagamento: valor, WhatsApp, quem, área e de onde vem a dívida */
    var pg = limparPagto(s);
    if (pg) Object.assign(p, pg);
    return p;
}
/* Tempo da tarefa em minutos: a soma dos passos (se algum tem tempo) ou o tempo da própria tarefa */
export function tempoTarefa(t) {
    var soma = 0, falta = 0, tem = false;
    (t.sub || []).forEach(function (s) { if (s.min > 0) { tem = true; soma += s.min; if (!s.f) falta += s.min; } });
    if (!tem) { soma = t.min > 0 ? t.min : 0; falta = t.feito ? 0 : soma; }
    return { total: soma, falta: falta, dosPassos: tem };
}

/* Dias escolhidos para repetir: semana → 0 (dom) a 6 (sáb); mês → 1 a 31. Outros tipos não usam. */
export function limparRepDias(repete, v) {
    var max = repete === "semana" ? 6 : repete === "mes" ? 31 : -1, min = repete === "mes" ? 1 : 0;
    if (max < 0 || !Array.isArray(v)) return [];
    var o = [];
    v.forEach(function (x) { x = parseInt(x, 10); if (x >= min && x <= max && o.indexOf(x) < 0) o.push(x); });
    return o.sort(function (a, b) { return a - b; });
}

/* Próxima vez de uma tarefa que se repete */
function ultimoDiaMes(d) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); }
/* O n-ésimo dia da semana w do mês (n = 5: o último). m0 = mês de 0 a 11. */
export function diaDaSemanaNoMes(y, m0, n, w) {
    if (n >= 5) { var u = new Date(Date.UTC(y, m0 + 1, 0)); u.setUTCDate(u.getUTCDate() - ((u.getUTCDay() - w + 7) % 7)); return u.toISOString().slice(0, 10); }
    var p = new Date(Date.UTC(y, m0, 1)); p.setUTCDate(1 + ((w - p.getUTCDay() + 7) % 7) + (n - 1) * 7); return p.toISOString().slice(0, 10);
}
export function somar(dia, repete, repDias, cada, repSem) {
    if (!DIA_OK.test(dia || "")) return dia;
    if (repete === "mes" && Array.isArray(repSem) && repSem.length === 2) {
        var ps = dia.split("-"), y = +ps[0], m0 = +ps[1] - 1, c = diaDaSemanaNoMes(y, m0, repSem[0], repSem[1]);
        if (c > dia) return c;
        return diaDaSemanaNoMes(m0 === 11 ? y + 1 : y, (m0 + 1) % 12, repSem[0], repSem[1]);
    }
    if (cada > 1 && !(repDias && repDias.length)) { var x = dia; for (var k = 0; k < Math.min(cada, 12); k++) x = somar(x, repete); return x; }
    var p = dia.split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    var dias = limparRepDias(repete, repDias);
    if (dias.length) {
        /* Próximo dia (depois deste) que está entre os escolhidos */
        for (var i = 0; i < 400; i++) {
            d.setUTCDate(d.getUTCDate() + 1);
            if (repete === "semana" ? dias.indexOf(d.getUTCDay()) >= 0
                : dias.some(function (x) { return Math.min(x, ultimoDiaMes(d)) === d.getUTCDate(); })) return d.toISOString().slice(0, 10);
        }
        return dia;
    }
    if (repete === "dia") d.setUTCDate(d.getUTCDate() + 1);
    else if (repete === "semana") d.setUTCDate(d.getUTCDate() + 7);
    else if (repete === "mes") d.setUTCMonth(d.getUTCMonth() + 1);
    else if (repete === "ano") d.setUTCFullYear(d.getUTCFullYear() + 1);
    return d.toISOString().slice(0, 10);
}
/* 🔁 Mudou só esta vez (Farley, 21/dez/2026): arrastou a vez de hoje para outro horário/dia e escolheu "Só esta".
   O dia/horário de sempre fica guardado em agBase / prazoBase; as próximas vezes seguem ele, não o de hoje. */
export function serie(t) {
    var ag = t.agBase ? (t.agBase.sem ? null : t.agBase) : (t.ag || null);
    var pz = t.prazoBase ? t.prazoBase.prazo || "" : t.prazo || "";
    var ph = t.prazoBase ? t.prazoBase.prazoHora || "" : t.prazoHora || "";
    return { ag: ag, prazo: pz, prazoHora: ph };
}
export function proximaVez(t, passos) {
    var n = JSON.parse(JSON.stringify(t));
    n.id = novoId(); n.feito = false; delete n.feitoEm; delete n.feitoPor; delete n.naoFez; delete n.tempo;
    /* 🤖 02/jan/2027 (Farley: o Bob cobrou o Sérgio de novo sozinho quando a "SKY Mensal" repetiu): a vez nova leva o robô
       configurado, mas NÃO a 1ª mensagem aprovada. Nada sai até ele aprovar a prévia de novo nesta vez. */
    if (n.ags && typeof n.ags === "object") Object.keys(n.ags).forEach(function (r) { if (n.ags[r] && n.ags[r].aprov) delete n.ags[r].aprov; });
    var sr = serie(n);
    if (n.agBase) { if (sr.ag) n.ag = JSON.parse(JSON.stringify(sr.ag)); else delete n.ag; delete n.agBase; }
    if (n.prazoBase) { if (sr.prazo) n.prazo = sr.prazo; else delete n.prazo; if (sr.prazoHora) n.prazoHora = sr.prazoHora; else delete n.prazoHora; delete n.prazoBase; }
    n.criadoEm = Date.now();
    /* Com dias escolhidos, o prazo e o dia da agenda andam juntos (mesma distância entre eles) */
    var base = n.ag ? n.ag.dia : n.prazo, antes = base;
    if (n.repete === "datas") {
        /* 📆 Só nas datas escolhidas: vai para a próxima da lista; acabou a lista, não cria mais */
        var ref = DIA_OK.test(base || "") ? base : hojeBrasilia();
        var prx = (n.repDatas || []).filter(function (d) { return d > ref; })[0];
        if (!prx) return null;
        var pl = DIA_OK.test(base || "") ? dif(base, prx) : 0;
        if (n.ag) n.ag.dia = prx;
        if (n.prazo) n.prazo = pl ? maisDias(n.prazo, pl) : prx;
        if (!n.ag && !n.prazo) n.prazo = prx;
    } else if (n.repDias && n.repDias.length && DIA_OK.test(base || "")) {
        var prox = somar(base, n.repete, n.repDias), pulo = dif(base, prox);
        if (n.ag) n.ag.dia = prox;
        if (n.prazo) n.prazo = maisDias(n.prazo, pulo);
    } else {
        if (n.prazo) n.prazo = somar(n.prazo, n.repete, n.repDias, n.repCada, n.repSem);
        if (n.ag) n.ag.dia = somar(n.ag.dia, n.repete, n.repDias, n.repCada, n.repSem);
        if (!n.prazo && !n.ag) n.prazo = somar(hojeBrasilia(), n.repete, n.repDias, n.repCada, n.repSem);
    }
    /* 🕒 a próxima vez fica com o horário do dia dela (repHoras) */
    /* "só esta vez" marcada para a vez que chegou: o horário de sempre fica em agBase (as próximas seguem ele) */
    var exN = n.ag && n.repExc && n.repExc[n.ag.dia];
    if (exN && exN.ini) { n.agBase = JSON.parse(JSON.stringify(n.ag)); n.ag.ini = exN.ini; n.ag.fim = exN.fim || ""; }
    /* 🔁 "só esta vez" de vezes futuras: a que chegou já foi usada; as que passaram saem */
    if (n.repExc) { var dN = n.ag ? n.ag.dia : n.prazo || ""; Object.keys(n.repExc).forEach(function (k) { if (k <= dN) delete n.repExc[k]; }); if (!Object.keys(n.repExc).length) delete n.repExc; }
    /* "Até quando": passou do último dia, não repete mais */
    var nova = n.ag ? n.ag.dia : n.prazo;
    if (n.repAte && nova && nova > n.repAte) return null;
    /* Passos com dia andam junto com a tarefa */
    var pulo = DIA_OK.test(antes || "") && DIA_OK.test(nova || "") ? dif(antes, nova) : 0;
    /* Passos (Farley, 21/dez/2026): os textos ficam sempre. "Recomeçar" (padrão) desmarca todos; "Continuar de onde parou"
       deixa como está (o feito fica feito, o que falta continua para cobrar) e só os que faltam andam de dia. */
    /* Farley, 24/dez/2026: a página pergunta ao concluir ("manter" ou "recomecar"); sem resposta vale a caixinha antiga */
    var continua = passos === "manter" ? true : passos === "recomecar" ? false : n.repPassos === "continuar";
    (n.sub || []).forEach(function (s) {
        if (continua && s.f) return;
        s.f = false; if (s.dia && pulo) s.dia = maisDias(s.dia, pulo);
        if (!continua) CAMPOS_PG.forEach(function (k) { delete s[k]; });
    });
    if (n.pag && !continua) CAMPOS_PG.forEach(function (k) { delete n.pag[k]; });
    delete n.utilAj;
    return ajustarUtil(n);
}

/* ⏭ Não repetir mais este mês (Farley, 26/dez/2026: "cobro a mesma pessoa dias 1, 10 e 15; se pagou dia 10, não quero repetir mais
   esse mês"): a próxima vez pula as que ainda caem no mesmo mês e volta no mês seguinte, normal. */
export function proximaForaDoMes(t, passos) {
    var mes = String((t.ag && t.ag.dia) || t.prazo || hojeBrasilia()).slice(0, 7), px = proximaVez(t, passos);
    for (var i = 0; i < 40 && px && String((px.ag && px.ag.dia) || px.prazo || "").slice(0, 7) === mes; i++) px = proximaVez(px, passos);
    return px;
}

/* 🗓️ Dia útil (Farley, 24/dez/2026, timesheet da Futurotec): na tarefa que repete, a opção "Se cair no sábado, domingo
   ou feriado" (repUtil) passa a vez para o dia útil anterior ("antes") ou o próximo ("depois"). Ele escolhe na tarefa:
   nada muda sozinho nas outras. A data de sempre fica em agBase/prazoBase (como no "Só esta vez") com utilAj = true,
   então as próximas vezes continuam contando do dia certo (ex.: último dia do mês). Feriados: lib/feriados.js
   (o /api/agenda e o calendário chamam usarFeriados antes). Ponto facultativo conta como dia útil. */
var FER = {};
export function usarFeriados(lista) { FER = {}; (lista || []).forEach(function (x) { if (x && x.tipo !== "facultativo") FER[x.d] = x.n || 1; }); }
export function ehDiaUtil(dia) { var w = new Date(dia + "T12:00:00Z").getUTCDay(); return w !== 0 && w !== 6 && !FER[dia]; }
export function diaUtil(dia, modo) {
    if (!DIA_OK.test(dia || "") || (modo !== "antes" && modo !== "depois")) return dia;
    var d = dia;
    for (var i = 0; i < 15 && !ehDiaUtil(d); i++) d = maisDias(d, modo === "antes" ? -1 : 1);
    return d;
}
export function ajustarUtil(t) {
    if (!t) return t;
    if (t.utilAj) {
        if (t.agBase) { if (t.agBase.sem) delete t.ag; else t.ag = JSON.parse(JSON.stringify(t.agBase)); }
        if (t.prazoBase) { if (t.prazoBase.prazo) t.prazo = t.prazoBase.prazo; else delete t.prazo; if (t.prazoBase.prazoHora) t.prazoHora = t.prazoBase.prazoHora; else delete t.prazoHora; }
        delete t.agBase; delete t.prazoBase; delete t.utilAj;
    }
    if (!t.repete || !t.repUtil || t.feito || t.agBase || t.prazoBase) return t;   // mudou "só esta vez" à mão: fica como ele pôs
    var a = t.ag && t.ag.dia ? diaUtil(t.ag.dia, t.repUtil) : "", p = t.prazo ? diaUtil(t.prazo, t.repUtil) : "";
    if ((a && a !== t.ag.dia) || (p && p !== t.prazo)) {
        t.agBase = t.ag ? JSON.parse(JSON.stringify(t.ag)) : { sem: true };
        t.prazoBase = { prazo: t.prazo || "", prazoHora: t.prazoHora || "" };
        if (a) t.ag.dia = a;
        if (p) t.prazo = p;
        t.utilAj = true;
    }
    return t;
}

export function hojeBrasilia() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
function dif(a, b) { var p = a.split("-"), q = b.split("-"); return Math.round((Date.UTC(+q[0], +q[1] - 1, +q[2]) - Date.UTC(+p[0], +p[1] - 1, +p[2])) / 86400000); }
function maisDias(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000).toISOString().slice(0, 10); }
function hhmm(min) { min = Math.max(0, Math.min(1439, min)); return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); }

/* =========================================================
   Tarefas de evento escondidas no cronograma do evento (/admin/): quando o item é desmarcado em Compras
   (ex.: Personalizados), "Pagar personalizados" e "Buscar personalizados" somem de lá. Mesma regra do admin
   (ITENS_DA_TAREFA), para a agenda e os avisos também não mostrarem o que o evento não tem.
   ========================================================= */
var TEM_PADRAO = { refri: true, suco: true, bolo: true, salgados: true, almoco: false, jantar: false, churrasco: true, doces: true, lembrancinhas: true, personalizados: true };
var ITENS_DA_TAREFA = [[/\bbolo\b|topo/, "bolo"], [/salgad/, "salgados"], [/doce/, "doces"], [/lembrancinha/, "lembrancinhas"], [/personalizad/, "personalizados"],
    [/refri/, "refri"], [/\bsuco\b/, "suco"], [/carne|carvao|churras/, "churrasco"], [/almoco|supermercado/, "almoco"],
    [/\bgelo\b|bebida/, "refri"], [/\bgelo\b|bebida/, "suco"]];
function chaveNome(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
export function temDoEvento(c) {
    var tem = Object.assign({}, TEM_PADRAO), s = c && c.tem;
    if (s && typeof s === "object") Object.keys(tem).forEach(function (k) { if (typeof s[k] === "boolean") tem[k] = s[k]; });
    return tem;
}
export function tarefaEscondida(t, tem) {
    if (t && t.fora) return true;      // 🚫 Não vai ter neste evento (só neste evento; o padrão continua igual)
    var k = chaveNome(t && t.t), usa = ITENS_DA_TAREFA.filter(function (x) { return x[0].test(k); }).map(function (x) { return x[1]; });
    return usa.length > 0 && usa.every(function (i) { return !tem[i]; });
}

/* As tarefas da piscina copiadas no cronograma de cada evento (t.pis = dia do plano) seguem o que foi mudado
   pela agenda: outro dia, outro horário, ✓ feito. Devolve quantas mudaram (0 = nada a gravar).
   Só mexe em eventos de 7 dias atrás para frente (as mudanças antigas são apagadas depois de 120 dias). */
export function acertarPiscinaEventos(eventos, tarefas, pm, inicio, hoje) {
    var n = 0, corte = maisDias(hoje, -7), dataEv = {};
    (Array.isArray(eventos) ? eventos : []).forEach(function (ev) { if (ev && ev.id) dataEv[ev.id] = ev.data || ""; });
    Object.keys(tarefas || {}).forEach(function (id) {
        var c = tarefas[id];
        if (!c || !Array.isArray(c.itens) || !(dataEv[id] >= corte)) return;
        c.itens.forEach(function (t) {
            if (!t || !DIA_OK.test(t.pis || "")) return;
            var p = piscinaComMudanca(t.pis, inicio || INICIO_PADRAO, pm && pm[t.pis]);
            if (!p) return;
            if (t.dia === p.dia && t.ini === p.ini && t.fim === p.fim && !!t.feito === p.feito && !!t.naoFez === p.naoFez && String(t.nota || "") === p.nota) return;
            t.dia = p.dia; t.ini = p.ini; t.fim = p.fim;
            if (p.nota) t.nota = p.nota; else delete t.nota;
            if (p.feito) { t.feito = true; if (p.naoFez) t.naoFez = true; else delete t.naoFez; } else { delete t.feito; delete t.naoFez; delete t.feitoPor; }
            n++;
        });
    });
    return n;
}

/* =========================================================
   Itens da agenda que vêm das outras partes do site.
   Cada item: { id, fonte, t, sub, dia, ini, fim, quem: "admin"|<uid>|"ambos", feito, link, opcional }
   ========================================================= */
/* ⏱️ Cronômetro (17/dez/2026): o mesmo do "▶ Começar" dos eventos, agora em todas as tarefas.
   { seg (segundos somados; pausar e continuar não zeram), min, rodando (hora em ms em que foi ligado) }
   Onde fica: tarefa de evento (e piscina que está num evento) no KV "tempos" do evento;
   piscina sem evento em agenda:piscina[dia].tempo; tarefa da agenda em tarefa.tempo; atendimento em atendimento.tempo */
export function tempoLimpo(x) {
    if (!x || typeof x !== "object") return null;
    var o = {}, s = x.seg != null && x.seg !== "" ? Math.round(+x.seg) : (+x.min > 0 ? Math.round(+x.min * 60) : NaN);
    if (s >= 0 && s <= 600000) o.seg = s;
    var r = +x.rodando; if (r > 0) o.rodando = r;
    if (o.seg == null && !o.rodando) return null;
    if (o.seg != null) o.min = Math.max(1, Math.round(o.seg / 60));
    return o;
}
export function tempoMudar(x, op, agora) {
    var o = tempoLimpo(x) || {};
    if (op === "comecar") { if (!o.rodando) o.rodando = agora; }
    else if (op === "pausar") {
        if (o.rodando) { o.seg = (o.seg || 0) + Math.max(1, Math.round((agora - o.rodando) / 1000)); delete o.rodando; }
    } else if (op === "zerar") return null;
    return tempoLimpo(o);
}
/* A tarefa de piscina daquele dia do plano que está dentro de um evento (o tempo fica registrado no evento) */
export function piscinaNoEvento(tarefas, base) {
    if (!tarefas || typeof tarefas !== "object") return null;
    var ids = Object.keys(tarefas);
    for (var i = 0; i < ids.length; i++) {
        var c = tarefas[ids[i]], l = c && Array.isArray(c.itens) ? c.itens : [];
        for (var j = 0; j < l.length; j++) if (l[j] && l[j].pis === base && String(l[j].t || "").trim()) return { ev: ids[i], t: l[j] };
    }
    return null;
}

/* ⏰ Horários reservados (Farley, 17/dez/2026): não bloqueiam; a agenda pinta o período e avisa quando uma tarefa
   de outro grupo cai nele. grupo/sub = parte do nome do grupo/subcategoria ("" = nenhuma tarefa é do período). */
export var RESERVAS_PADRAO = [
    { id: "futurotec", nome: "Futurotec", ic: "💼", cor: "#1d4ed8", dias: [1, 2, 3, 4, 5], faixas: [["08:30", "12:30"], ["14:00", "18:00"]], grupo: "futurotec", sub: "" },
    { id: "dormir", nome: "Hora de dormir", ic: "😴", cor: "#6d28d9", dias: [0, 1, 2, 3, 4, 5, 6], faixas: [["00:00", "07:00"]], grupo: "", sub: "" },
    { id: "missa", nome: "Igreja · Missa", ic: "⛪", cor: "#b45309", dias: [0], faixas: [["09:00", "10:30"]], grupo: "igreja", sub: "missa" }
];
export function limparReservas(l) {
    if (!Array.isArray(l)) return null;
    var COR = /^#[0-9a-f]{6}$/i, out = [];
    l.slice(0, 12).forEach(function (r, i) {
        if (!r || typeof r !== "object") return;
        var nome = String(r.nome || "").trim().slice(0, 40); if (!nome) return;
        var dias = (Array.isArray(r.dias) ? r.dias : []).map(Number).filter(function (d, k, a) { return d >= 0 && d <= 6 && a.indexOf(d) === k; }).sort();
        var fx = (Array.isArray(r.faixas) ? r.faixas : []).filter(function (f) { return Array.isArray(f) && HORA_OK.test(f[0] || "") && (HORA_OK.test(f[1] || "") || f[1] === "24:00") && f[1] > f[0]; })
            .slice(0, 6).map(function (f) { return [f[0], f[1]]; });
        if (!dias.length || !fx.length) return;
        out.push({ id: String(r.id || "r" + i).replace(/[^a-z0-9_-]/gi, "").slice(0, 20) || "r" + i, nome: nome, ic: String(r.ic || "⏰").slice(0, 4), cor: COR.test(r.cor || "") ? r.cor : "#64748b",
            dias: dias, faixas: fx, grupo: String(r.grupo || "").trim().slice(0, 40), sub: String(r.sub || "").trim().slice(0, 40) });
    });
    return out;
}

/* 🎉 "Colocar em um evento?" (Farley, 17/dez/2026): a tarefa da agenda vira uma tarefa do cronograma do evento.
   Devolve { item } ou { erro }. O item segue o formato do painel dos eventos (id t…, t, g, dia, ini, fim, nota, resp). */
export function tarefaParaEvento(t, ev) {
    if (!t || !ev) return { erro: "Esse evento não existe mais. Atualize a página." };
    if (t.repete) return { erro: "Tarefa que repete não vai para um evento. Tire o \"Repetir\" primeiro." };
    if (t.pag && (t.pag.v || t.pag.cli)) return { erro: "Tarefa com 💰 Financeiro fica na agenda. Lance o valor no Caixa do evento." };
    var dia = t.ag && DIA_OK.test(t.ag.dia || "") ? t.ag.dia : DIA_OK.test(t.prazo || "") ? t.prazo : "";
    if (!dia) return { erro: "Escolha o dia da tarefa (reserve um horário na agenda) antes de pôr no evento." };
    var ini = t.ag && HORA_OK.test(t.ag.ini || "") ? t.ag.ini : HORA_OK.test(t.prazoHora || "") ? t.prazoHora : "";
    var fim = t.ag && HORA_OK.test(t.ag.fim || "") && t.ag.fim > ini ? t.ag.fim : "";
    if (ini && !fim) { var m = Math.min(+ini.slice(0, 2) * 60 + +ini.slice(3) + 60, 23 * 60 + 59); fim = hhmm(m); }
    var nota = String(t.nota || "").trim();
    var ps = (Array.isArray(t.sub) ? t.sub : []).filter(function (p) { return p && String(p.t || "").trim(); })
        .map(function (p) { return (p.f ? "✓ " : "• ") + String(p.t).trim(); });
    if (ps.length) nota = (nota ? nota + "\n" : "") + "Passos:\n" + ps.join("\n");
    var it = { id: "t" + novoId().slice(-8), t: String(t.t || "").trim().slice(0, 200), g: "Outras", dia: dia, ini: ini, fim: fim };
    if (nota) it.nota = nota.slice(0, 1000);
    if (t.resp && t.resp !== "admin") it.resp = t.resp;
    if (t.feito) it.feito = true;
    return { item: it };
}
/* O evento "mesversário" que vem primeiro (de hoje em diante; se não houver, o mais recente) */
export function eventoPorNome(eventos, re, hoje) {
    var l = (Array.isArray(eventos) ? eventos : []).filter(function (e) { return e && e.id && re.test(chaveNome(e.titulo)); });
    var prox = l.filter(function (e) { return (e.data || "") >= hoje; }).sort(function (a, b) { return String(a.data).localeCompare(String(b.data)); })[0];
    return prox || l.sort(function (a, b) { return String(b.data || "").localeCompare(String(a.data || "")); })[0] || null;
}

/* 🎉 Todas as tarefas de dentro dos eventos, com ou sem dia, para a lista geral de Eventos (/agenda/?seg=eventos).
   Farley, 22/dez/2026: "as tarefas que eu criei lá dentro do evento deveriam aparecer nessa forma geral".
   Vale para os eventos que ainda não aconteceram e os da última semana. Mesmo id da agenda ("evt-<evento>-<tarefa>"),
   então concluir ou mudar por aqui grava no próprio evento (ação "ext"). */
export async function tarefasDosEventos(env, hoje) {
    var r = [], desde = maisDias(hoje, -7);
    var eventos = await ler(env, "eventos", []), tarefas = await ler(env, "tarefas", {}), tempos = await ler(env, "tempos", {}) || {};
    (Array.isArray(eventos) ? eventos : []).forEach(function (ev) {
        if (!ev || !ev.id || (DIA_OK.test(ev.data || "") && ev.data < desde)) return;
        var c = tarefas && tarefas[ev.id];
        if (!c || !Array.isArray(c.itens)) return;
        var tem = temDoEvento(c), nomeEv = String(ev.titulo || ev.id).slice(0, 80);
        c.itens.forEach(function (t) {
            if (!t || t.pis || !t.id || !String(t.t || "").trim() || tarefaEscondida(t, tem)) return;
            var resp = typeof t.resp === "string" ? t.resp : (t.por ? String(t.por) : "");
            r.push({ id: "evt-" + ev.id + "-" + t.id, fonte: "evento", t: String(t.t || "").slice(0, 160), sub: nomeEv, ev: ev.id, evData: DIA_OK.test(ev.data || "") ? ev.data : "",
                dia: DIA_OK.test(t.dia || "") ? t.dia : "", ini: HORA_OK.test(t.ini || "") ? t.ini : "", fim: HORA_OK.test(t.fim || "") ? t.fim : "",
                quem: resp || "admin", feito: !!t.feito, naoFez: !!t.naoFez, nota: String(t.nota || "").slice(0, 2000),
                grupo: String(t.g || "").slice(0, 40), editavel: true, link: "/admin/", tempo: tempoLimpo((tempos[ev.id] || {})[t.id]) });
        });
    });
    return r;
}

export async function itensExternos(env, de, ate, ehAdmin) {
    var r = [], tarefas = {}, tempos = {};
    function dentro(d) { return DIA_OK.test(d || "") && d >= de && d <= ate; }
    /* ⚡ 27/dez/2026 (lentidão: ~20 leituras do KV uma depois da outra; depois de um tempo parado cada uma leva 0,2 a 0,5 s):
       começa todas juntas e cada parte usa a sua quando chegar */
    var PL = {};
    function lerP(k, p) { if (!PL[k]) PL[k] = ler(env, k, undefined).catch(function () { return undefined; }); return PL[k].then(function (v) { return v == null ? p : v; }); }
    ["eventos", "tarefas", "tempos", "piscina:config", CH_PISCINA, CH_EXT_AJ].concat(ehAdmin ? ["assinaturas", CH_CONFIG, "caixa:geral"] : []).forEach(function (k) { lerP(k); });
    EMP_IDS.forEach(function (emp) { var K = chaves(emp); [K.AGENDA, K.CLIENTES, K.CHAMADOS].forEach(function (k) { lerP(k); }); });
    var pSports = datasSports(env), pFin = ehAdmin ? lerFin(env) : Promise.resolve(null);
    pSports.catch(function () {}); pFin.catch(function () {});

    /* 🎉 Eventos: as tarefas de cada festa e o dia da festa */
    try {
        var eventos = await lerP("eventos", []); tarefas = await lerP("tarefas", {}); tempos = await lerP("tempos", {}) || {};
        (Array.isArray(eventos) ? eventos : []).forEach(function (ev) {
            if (!ev || !ev.id) return;
            var nomeEv = String(ev.titulo || ev.id).slice(0, 80);
            if (dentro(ev.data)) {
                var h = [], m, re = /(\d{1,2})\s*[:h]\s*(\d{2})?/g;
                while ((m = re.exec(ev.hora || "")) && h.length < 2) h.push(+m[1] * 60 + +(m[2] || 0));
                var i = h.length ? h[0] : 15 * 60, f = h[1] > i ? h[1] : Math.min(i + 240, 1439);
                /* Festa que já passou (dia anterior, ou hoje depois do horário de fim) fica concluída sozinha
                   (Farley, 23/dez/2026): some com as concluídas, igual "Eventos que já aconteceram" do /admin/. */
                var agoraBR = new Date(Date.now() - 3 * 3600000).toISOString(), hojeBR = agoraBR.slice(0, 10);
                var passou = ev.data < hojeBR || (ev.data === hojeBR && agoraBR.slice(11, 16) >= hhmm(f));
                r.push({ id: "ev-" + ev.id, fonte: "evento", t: "Festa: " + nomeEv, sub: ev.local ? String(ev.local).slice(0, 120) : "Dia da festa",
                    dia: ev.data, ini: hhmm(i), fim: hhmm(f), quem: "ambos", link: "/admin/", festa: true, feito: passou });
            }
            var c = tarefas && tarefas[ev.id];
            if (!c || !Array.isArray(c.itens)) return;
            var tem = temDoEvento(c);
            c.itens.forEach(function (t) {
                /* 🔁 A mesma tarefa em outros dias (t.mais, Farley 25/dez/2026): ocupa o horário lá enquanto não for concluída */
                if (t && !t.pis && !t.feito && !t.naoFez && Array.isArray(t.mais) && String(t.t || "").trim() && !tarefaEscondida(t, tem)) t.mais.slice(0, 10).forEach(function (m, k) {
                    if (!m || !dentro(m.dia)) return;
                    var respM = typeof t.resp === "string" ? t.resp : (t.por ? String(t.por) : "");
                    r.push({ id: "evtx-" + ev.id + "-" + t.id + "-" + k, fonte: "evento", t: "🔁 " + String(t.t || "").slice(0, 160), sub: nomeEv + " · a mesma tarefa em mais de um dia",
                        dia: m.dia, ini: HORA_OK.test(m.ini || "") ? m.ini : "", fim: HORA_OK.test(m.fim || "") ? m.fim : "", quem: respM || "admin", feito: false,
                        grupo: String(t.g || "").slice(0, 40), editavel: false, link: "/admin/" });
                });
                if (!t || t.pis || !dentro(t.dia)) return;          // as da Piscina já vêm da própria Piscina
                if (!String(t.t || "").trim() || tarefaEscondida(t, tem)) return;   // escondida no evento (item desmarcado em Compras)
                var resp = typeof t.resp === "string" ? t.resp : (t.por ? String(t.por) : "");
                r.push({ id: "evt-" + ev.id + "-" + t.id, fonte: "evento", t: String(t.t || "").slice(0, 160), sub: nomeEv,
                    dia: t.dia, ini: HORA_OK.test(t.ini || "") ? t.ini : "", fim: HORA_OK.test(t.fim || "") ? t.fim : "",
                    quem: resp || "admin", feito: !!t.feito, naoFez: !!t.naoFez, nota: String(t.nota || "").slice(0, 2000),
                    grupo: String(t.g || "").slice(0, 40), editavel: true, link: "/admin/", tempo: tempoLimpo((tempos[ev.id] || {})[t.id]) });
            });
        });
    } catch (e) { r.push({ id: "erro-ev", fonte: "evento", t: "⚠️ Não consegui ler as tarefas dos eventos", dia: de, ini: "", fim: "", quem: "admin" }); }

    /* 💻 Atendimentos da Informática, ⚡ Volt e 🛡️ Vigia (mesmo sistema, lib/atendimentos.js EMPRESAS) */
    for (var ei = 0; ei < EMP_IDS.length; ei++) {
        var emp = EMP_IDS[ei], E = EMPRESAS[emp], K = chaves(emp), pre = emp === "informatica" ? "at-" : "at-" + emp + "-", pg = paginaEmp(emp);
        try {
            var agenda = await lerP(K.AGENDA, []), clientes = await lerP(K.CLIENTES, []), chamados = await lerP(K.CHAMADOS, []);
            var cli = {}; (clientes || []).forEach(function (c) { cli[c.id] = c; });
            var chs = {}; (chamados || []).forEach(function (c) { if (c) chs[c.id] = c; });
            (agenda || []).forEach(function (a) {
                if (!a || !dentro(a.dia)) return;
                var c = cli[a.clienteId], ch = a.chamadoId && chs[a.chamadoId];
                r.push({ id: pre + a.id, fonte: "atendimento", seg: E.seg, t: (ch ? E.icone + " Nº " + String(ch.num || 0).padStart(4, "0") + " · " : (emp === "informatica" ? "" : E.icone + " ")) + (a.titulo || "Atendimento") + (c ? " — " + c.nome : ""),
                    sub: a.end || (c ? [c.bairro, c.cidade].filter(Boolean).join(", ") : ""),
                    dia: a.dia, ini: a.ini || "", fim: a.fim || "", quem: "admin", feito: !!a.feito, editavel: !!ehAdmin, link: ch ? pg + "#ch-" + ch.id : pg, tempo: tempoLimpo(a.tempo) });
            });
        } catch (e) {}
    }

    /* 🌊 Piscina (rotina da semana) */
    try {
        var pc = await lerP("piscina:config", {}), pmud = await lerP(CH_PISCINA, {});
        var inicio = (pc && pc.inicioSemana1) || INICIO_PADRAO;
        if (!pmud || typeof pmud !== "object") pmud = {};
        /* 26/dez/2026: a rotina virou tarefas do grupo 🌊 Piscina (semearPiscina); a antiga não entra mais */
        if (pc && pc.tarefas) throw 0;
        for (var d = maisDias(de, -7); d <= maisDias(ate, 7); d = maisDias(d, 1)) {
            var td = tarefasDoDia(d, inicio), o = pmud[d] || {};
            if (!td || (td.opcional && !(td.dia === 3 && pc && pc.quarta))) continue;
            var diaF = DIA_OK.test(o.para || "") ? o.para : d;
            if (!dentro(diaF)) continue;
            var pisEv = piscinaNoEvento(tarefas, d);
            var hi = String(HORA_OK.test(o.ini || "") ? o.ini : (td.hora || "20:00")).split(":"), ini = +hi[0] * 60 + +hi[1];
            var fimP = HORA_OK.test(o.fim || "") && o.fim > hhmm(ini) ? o.fim : hhmm(Math.min(ini + (td.minutos || 60), 1439));
            r.push({ id: "pis-" + d, fonte: "piscina", t: "🌊 Piscina: " + td.curto, sub: td.nome, dia: diaF, ini: hhmm(ini), fim: fimP,
                quem: "admin", link: "/piscina/", base: d, feito: !!o.feito, naoFez: !!o.naoFez, nota: String(o.nota || "").slice(0, 2000),
                passos: passosDoDia(td, o).map(function (x, i) { return { t: String(x || "").slice(0, 200), f: (o.f || []).indexOf(i) >= 0 }; }),
                passosEditados: Array.isArray(o.passos) && o.passos.length > 0, editavel: !!ehAdmin,
                tempo: pisEv ? tempoLimpo((tempos[pisEv.ev] || {})[pisEv.t.id]) : tempoLimpo(o.tempo), tempoEvento: pisEv ? pisEv.ev : "" });
        }
    } catch (e) {}

    /* 📺 Assinaturas (só o Farley) */
    if (ehAdmin) {
        try {
            var as = await lerP("assinaturas", null);
            var ras = (as && as.rascunhos) || {}, anos = Object.keys(ras);
            var proximo = String(+de.slice(0, 4) + (de.slice(5) > "01-10" ? 1 : 0));
            if (anos.indexOf(proximo) < 0 && !(as && as.anos && as.anos[proximo])) anos.push(proximo);
            /* 📅 Vencimento de cada assinatura (Farley, 24/dez/2026: "sincronizar ao máximo"). As que vencem no mesmo dia
               da renovação (10/01) NÃO viram outro item: entram no texto da própria renovação, para não repetir. */
            var renovaDias = {};
            anos.forEach(function (a) { renovaDias[(ras[a] || {}).renovaEm || a + "-01-10"] = []; });
            /* Várias no mesmo dia (ex.: 10/01) viram UM item só, com os nomes */
            var porDia = {};
            var semVenc = !!((await lerP(CH_CONFIG, {})) || {}).vencTarefas;   /* 26/dez/2026: viraram tarefas (sincronizarVencAssin) */
            vencimentosAssin(as, de, ate).forEach(function (v) {
                if (renovaDias[v.dia]) { renovaDias[v.dia].push(v.nome); return; }
                if (semVenc) return;
                if (dentro(v.dia)) (porDia[v.dia] = porDia[v.dia] || []).push(v);
            });
            Object.keys(porDia).forEach(function (dia) {
                var vs = porDia[dia], um = vs.length === 1;
                r.push({ id: "as-venc-" + (um ? vs[0].sid + "-" : "") + dia, fonte: "assinatura", dia: dia, ini: "", fim: "", quem: "admin",
                    t: um ? "📺 Vence: " + vs[0].icone + vs[0].nome : "📺 Vencem " + vs.length + " assinaturas",
                    sub: um ? vs[0].sub : vs.map(function (v) { return v.nome; }).join(", "),
                    link: "/assinaturas/#agenda" + (um ? "/" + vs[0].sid : ""), sids: vs.map(function (v) { return v.sid; }) });
            });
            anos.forEach(function (a) {
                var g = ras[a] || {}, prazo = g.prazo || (+a - 1) + "-12-15", renova = g.renovaEm || a + "-01-10", juntas = renovaDias[renova] || [];
                if (ras[a] && dentro(prazo)) r.push({ id: "as-prazo-" + a, fonte: "assinatura", t: "📺 Prazo para responderem a renovação " + a, sub: "Minhas assinaturas", dia: prazo, ini: "", fim: "", quem: "admin", link: "/assinaturas/#agenda" });
                if (dentro(renova)) r.push({ id: "as-renova-" + a, fonte: "assinatura", t: "📺 Renovação das assinaturas " + a, sub: "Pagamento e troca das senhas dos grupos que fecharam" + (juntas.length ? " · vencem neste dia: " + juntas.join(", ") : ""), dia: renova, ini: "", fim: "", quem: "admin", link: "/assinaturas/#agenda", vencem: juntas });
            });
        } catch (e) {}
    }

    /* 👕 Loja Sports */
    try {
        /* 🗓️ 27/dez/2026 (Farley: "o pós-venda aparece no topo sem horário e não dá para clicar, dar horário nem arrastar"):
           dia/horário que ele escolheu na agenda ficam em agenda:ext:ajustes; o admin abre, arrasta e conclui como tarefa */
        var ajS = (await lerP(CH_EXT_AJ, {})) || {};
        (await pSports).forEach(function (x) {
            var a = ajS[x.id];
            if (a && DIA_OK.test(a.dia || "")) { x = Object.assign({}, x, { dia: a.dia, ini: a.ini || "", fim: a.ini ? a.fim || "" : "", base: x.dia }); if (a.nota) x.nota = a.nota; }
            if (ehAdmin) x = Object.assign({}, x, { editavel: true, semFeito: /^sp-p-/.test(x.id) });
            if (dentro(x.dia)) r.push(x);
        });
    } catch (e) {}

    /* 💰 Financeiro (17/dez/2026): conta a pagar ou a receber lançada à mão para um dia (só o admin) */
    if (ehAdmin) try {
        var cxg = await lerP("caixa:geral", null);
        ((cxg && cxg.lanc) || []).forEach(function (l) {
            if (l.pago !== false || !dentro(l.dia) || (l.origem && !/^emp:/.test(l.origem))) return;   // 🏦 parcela de empréstimo também aparece
            var sai = l.tipo === "saida", v = "R$ " + Number(l.v || 0).toFixed(2).replace(".", ",");
            r.push({ id: "fin-" + String(l.id).slice(0, 30), fonte: "financeiro", t: (sai ? "💸 Pagar " : "💵 Receber ") + v + " — " + String(l.desc || l.cli || "").slice(0, 80),
                sub: (/^emp:/.test(l.origem || "") ? "Financeiro: parcela do empréstimo" : "Financeiro: conta " + (sai ? "a pagar" : "a receber")) + (l.cli && l.desc ? " · " + String(l.cli).slice(0, 60) : ""), dia: l.dia, ini: "", fim: "", quem: "admin", link: /^emp:/.test(l.origem || "") ? "/financeiro/#emprest" : "/financeiro/#lanc" });
        });
    } catch (e) {}
    /* 💰 Financeiro (19/dez/2026): lembrete de guardar nas metas e de pagar a fatura do cartão (só o admin) */
    if (ehAdmin) try {
        /* 💳 a fatura de agora de cada cartão ligado ao banco (KV fin:bancos, lib/bancos.js), para o lembrete mostrar o valor */
        var fatB = {}; try { var bco = await lerP("fin:bancos", null); ((bco && bco.contas) || []).forEach(function (k) { if (k && k.tipo === "CREDIT" && k.liga && k.prox) fatB[k.liga] = k.prox; }); } catch (e) {}
        lembretesFin(await pFin, de, ate, hojeBrasilia(), fatB).forEach(function (x) { r.push(x); });
    } catch (e) {}

    return r;
}

/* Loja Sports: parcelas a receber e o próximo pós-venda de cada cliente (1 semana, 1 mês, 3 meses depois de concluída).
   Fica guardado 10 minutos (agenda:cache:sports). */
var POS = [{ k: "semana", dias: 7, nome: "1 semana" }, { k: "mes", dias: 30, nome: "1 mês" }, { k: "tres", dias: 90, nome: "3 meses" }];
/* ⚡ 27/dez/2026 (lentidão: a cada 10 min a agenda levava ~6 s lendo todas as encomendas): com a cópia vencida, devolve a cópia
   na hora e atualiza por trás (setFundo recebe o waitUntil da página que chamou). Cópia guardada por até 1 dia. */
var FUNDO = null;
export function setFundo(fn) { FUNDO = typeof fn === "function" ? fn : null; }
async function datasSports(env) {
    var cache = await ler(env, CH_SPORTS, null);
    if (cache && cache.em > Date.now() - 600000 && Array.isArray(cache.itens)) return cache.itens;
    if (cache && Array.isArray(cache.itens) && FUNDO) {
        if (!(await env.DADOS.get("agenda:cache:sports:lendo"))) {
            await env.DADOS.put("agenda:cache:sports:lendo", "1", { expirationTtl: 60 });
            try { FUNDO(lerDatasSports(env).catch(function () {})); } catch (eF) {}
        }
        return cache.itens;
    }
    return lerDatasSports(env);
}
export async function lerDatasSports(env) {
    var chaves = [], cursor;
    do {
        var l = await env.DADOS.list({ prefix: "sports:encomenda:", cursor: cursor, limit: 1000 });
        l.keys.forEach(function (k) { chaves.push(k.name); });
        cursor = l.list_complete ? null : l.cursor;
    } while (cursor && chaves.length < 2000);
    var encs = (await Promise.all(chaves.slice(-600).map(function (k) { return ler(env, k, null); }))).filter(Boolean);
    var itens = [], porCliente = {};
    encs.forEach(function (e) {
        if (!e || e.status === "cancelado") return;
        var nome = String(e.nome || "Cliente").slice(0, 60), num = e.numero ? " (nº " + e.numero + ")" : "";
        (e.parcelas || []).forEach(function (p, i) {
            if (!p || !DIA_OK.test(p.vence || "")) return;
            itens.push({ id: "sp-p-" + e.id + "-" + i, fonte: "sports", t: "💸 Receber R$ " + Number(p.valor || 0).toFixed(2).replace(".", ",") + " — " + nome + num,
                sub: "Loja Sports: parcela a receber", dia: p.vence, ini: "", fim: "", quem: "admin", link: "https://sports.azulmarinhoinfo.com.br/admin/" });
        });
        if (!e.paraEstoque && e.whats) (porCliente[e.whats] = porCliente[e.whats] || []).push(e);
    });
    Object.keys(porCliente).forEach(function (w) {
        var l = porCliente[w];
        var conc = l.filter(function (e) { return e.status === "entregue" && !(e.parcelas || []).length; })
            .map(function (e) { return { e: e, d: String(((e.etapas || {}).entregue || {}).em || e.em || "").slice(0, 10) }; })
            .filter(function (x) { return DIA_OK.test(x.d); }).sort(function (a, b) { return a.d < b.d ? 1 : -1; });
        if (!conc.length) return;
        var u = conc[0];
        if (l.some(function (x) { return x !== u.e && x.status !== "entregue" && String(x.em || "") > String(u.e.em || ""); })) return;   // comprou de novo: pausa
        var feitos = u.e.posVenda || {}, p = POS.filter(function (x) { return !feitos[x.k]; })[0];
        if (!p) return;
        itens.push({ id: "sp-pv-" + u.e.id + "-" + p.k, fonte: "sports", t: "🔔 Pós-venda " + p.nome + " — " + String(u.e.nome || "").slice(0, 60),
            sub: "Loja Sports: mandar mensagem ao cliente", dia: maisDias(u.d, p.dias), ini: "", fim: "", quem: "admin", link: "https://sports.azulmarinhoinfo.com.br/admin/" });
    });
    try { await env.DADOS.put(CH_SPORTS, JSON.stringify({ em: Date.now(), itens: itens }), { expirationTtl: 86400 }); } catch (e) {}
    return itens;
}

/* 🔁 Próximas vezes de uma tarefa que repete (Farley, 16/dez/2026): a agenda fica ocupada em todos os dias
   e horários em que ela repete, e não só na primeira. Começa depois do dia da tarefa e nunca antes de hoje;
   para no "repetir até", no fim das datas escolhidas ou em "ate". A tarefa de verdade continua uma só. */
/* 🕒 Horário de uma vez da repetição: o do dia (repHoras), se tem; senão o de sempre (ag) */
export function chaveHora(t, dia) {
    if (!t || !DIA_OK.test(dia || "") || !(t.repDias || []).length) return "";
    if (t.repete === "semana") return "w" + new Date(dia + "T12:00:00Z").getUTCDay();
    if (t.repete === "mes") return "d" + (+dia.slice(8));
    return "";
}
/* diaOrig: o dia "de verdade" antes do ajuste de dia útil (ex.: dia 10 no domingo vira sexta 8; o horário é o do dia 10) */
export function horaDe(t, dia, ag, diaOrig) {
    var ex = t.repExc && t.repExc[dia];
    if (ex && ex.ini) return { ini: ex.ini, fim: ex.fim || "" };   // 🔁 "só esta vez" numa vez futura
    var k = chaveHora(t, diaOrig || dia), h = k && t.repHoras && t.repHoras[k];
    return h && h.ini ? { ini: h.ini, fim: h.fim || "" } : { ini: ag ? ag.ini || "" : "", fim: ag ? ag.fim || "" : "" };
}
export function ocorrencias(t, ate, hoje) {
    var sr = serie(t), r = [], base = sr.ag ? sr.ag.dia : sr.prazo;
    r.orig = {};
    if (!t.repete || t.feito || t.naoFez || !DIA_OK.test(base || "")) return r;
    var d = base;
    for (var i = 0; i < 400; i++) {
        var n = t.repete === "datas" ? ((t.repDatas || []).filter(function (x) { return x > d; })[0] || "") : somar(d, t.repete, t.repDias, t.repCada, t.repSem);
        if (!DIA_OK.test(n || "") || n <= d || n > ate || (t.repAte && n > t.repAte)) break;
        d = n;
        /* 🗓️ com "dia útil antes/depois", dois dias podem cair no mesmo dia útil (ex.: 9 e 10 no fim de semana → sexta 8): conta uma vez só */
        var dU = t.repUtil ? diaUtil(d, t.repUtil) : d, jaA = t.ag ? t.ag.dia : t.prazo;
        if (d >= hoje && r.indexOf(dU) < 0 && dU !== jaA) { r.push(dU); r.orig[dU] = d; }
    }
    return r;
}

/* As tarefas da lista que estão na agenda (📅) ou têm prazo, como itens da agenda */
export function itensDasTarefas(tarefas, de, ate, listas) {
    var r = [], hoje = hojeBrasilia();
    tarefas.forEach(function (t) {
        var sr = serie(t);
        var oc = ocorrencias(t, ate, hoje);
        oc.forEach(function (d) {
            if (d < de) return;
            var hR = sr.ag ? horaDe(t, d, sr.ag, oc.orig[d]) : null;
            if (sr.ag) r.push({ id: "tr-" + t.id + "-" + d, tid: t.id, fonte: "tarefa", repetida: true, t: t.t, sub: "🔁 repete", dia: d, ini: hR.ini || "", fim: hR.fim || "", quem: t.resp || "admin", feito: false, lista: t.lista, prio: t.prio, flag: t.flag, privada: ehParticular(t, listas) });
            else r.push({ id: "trp-" + t.id + "-" + d, tid: t.id, fonte: "tarefa", repetida: true, prazo: true, t: t.t, sub: "Prazo · 🔁 repete", dia: d, ini: sr.prazoHora || "", fim: "", quem: t.resp || "admin", feito: false, lista: t.lista, prio: t.prio, flag: t.flag, privada: ehParticular(t, listas) });
        });
        /* 🕒 a vez de agora também segue o horário do dia (repHoras), a não ser que tenha sido mudada "só esta vez" */
        var hA = t.ag ? (t.repete && (!t.agBase || t.utilAj) ? horaDe(t, t.ag.dia, t.ag, t.utilAj && t.agBase && t.agBase.dia) : { ini: t.ag.ini || "", fim: t.ag.fim || "" }) : null;
        if (t.ag && t.ag.dia >= de && t.ag.dia <= ate)
            r.push({ id: "tf-" + t.id, tid: t.id, fonte: "tarefa", t: t.t, sub: "", dia: t.ag.dia, ini: hA.ini || "", fim: hA.fim || "", quem: t.resp || "admin", feito: !!t.feito, lista: t.lista, prio: t.prio, flag: t.flag, privada: ehParticular(t, listas) });
        else if (!t.ag && t.prazo && t.prazo >= de && t.prazo <= ate)
            r.push({ id: "tp-" + t.id, tid: t.id, fonte: "tarefa", prazo: true, t: t.t, sub: "Prazo", dia: t.prazo, ini: t.prazoHora || "", fim: "", quem: t.resp || "admin", feito: !!t.feito, lista: t.lista, prio: t.prio, flag: t.flag, privada: ehParticular(t, listas) });
        itensDosPassos(t).forEach(function (x) { if (x.dia >= de && x.dia <= ate) { x.privada = ehParticular(t, listas); r.push(x); } });
        /* 👤 parte de outra pessoa com dia próprio (28/dez/2026) */
        if (!t.feito) (t.resps || []).forEach(function (q, i) {
            if (!q || !q.dia || q.q === "jarvis" || q.q === "sexta" || q.dia < de || q.dia > ate) return;
            r.push({ id: "tq-" + t.id + "-" + i, tid: t.id, fonte: "tarefa", parte: true, t: "👤 " + (q.parte || t.t), sub: q.parte ? t.t : "", dia: q.dia, ini: q.ini || "", fim: "", quem: q.q, feito: false, lista: t.lista, prio: t.prio, privada: ehParticular(t, listas) });
        });
    });
    return r;
}

/* Passos com dia marcado viram itens da agenda (ex.: cobrar a 1ª parcela dia 5, a 2ª dia 8) */
export function itensDosPassos(t) {
    var r = [];
    if (t.feito) return r;
    (t.sub || []).forEach(function (s, i) {
        if (!s.dia || s.f) return;
        var ini = s.ini || "", fim = ini && s.min > 0 ? hhmm(+ini.slice(0, 2) * 60 + +ini.slice(3) + s.min) : "";
        r.push({ id: "ps-" + t.id + "-" + i, tid: t.id, passo: i, fonte: "tarefa", t: "✔️ " + s.t, sub: t.t, dia: s.dia, ini: ini, fim: fim, quem: t.resp || "admin", feito: false, lista: t.lista, prio: t.prio });
    });
    return r;
}

/* 📅 Vencimentos das assinaturas entre de e ate (Farley, 24/dez/2026).
   Anual: vencimento "dd/mm" (uma vez por ano). Mensal: "dd" (todo mês). Só as ativas e que estão no ano
   (ou no ano anterior, enquanto o ano novo ainda não foi criado). */
export function vencimentosAssin(as, de, ate) {
    var r = [];
    if (!as || !Array.isArray(as.servicos)) return r;
    var anosD = as.anos || {}, y0 = +de.slice(0, 4), y1 = +ate.slice(0, 4);
    function no(sid, y) { return !!((anosD[y] && anosD[y][sid]) || (!anosD[y] && anosD[y - 1] && anosD[y - 1][sid])); }
    function d2(n) { return String(n).padStart(2, "0"); }
    as.servicos.forEach(function (s) {
        if (!s || s.ativo === false || !ID_OK.test(s.id || "")) return;
        var m = String(s.vencimento || "").match(/^\s*(\d{1,2})(?:\s*\/\s*(\d{1,2}))?/);
        if (!m) return;
        var dd = +m[1], mm = m[2] ? +m[2] : 0, mensal = s.cobranca === "mensal" || !mm;
        if (dd < 1 || dd > 31 || mm > 12) return;
        var base = { sid: s.id, nome: linha(s.nome, 60), icone: s.icone ? linha(s.icone, 8) + " " : "",
            sub: (mensal ? "Todo mês, dia " + dd : "Uma vez por ano") + (s.plano ? " · " + linha(s.plano, 80) : "") };
        for (var y = y0; y <= y1; y++) {
            if (!no(s.id, y)) continue;
            (mensal ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [mm]).forEach(function (mes) {
                var ult = new Date(Date.UTC(y, mes, 0)).getUTCDate();
                var dia = y + "-" + d2(mes) + "-" + d2(Math.min(dd, ult));
                if (dia >= de && dia <= ate) r.push(Object.assign({ dia: dia }, base));
            });
        }
    });
    return r;
}

/* O que a pessoa pode ver: tarefa particular do Farley aparece só como "🔒 Ocupado" */
export function esconderPrivada(t) {
    return { id: t.id, t: "🔒 Ocupado (Farley)", lista: "", prio: 0, flag: false, tags: [], prazo: t.prazo, prazoHora: t.prazoHora,
        ag: t.ag, resp: t.resp, privada: true, sub: [], repete: "", feito: !!t.feito, criadoPor: "admin", oculta: true };
}

/* 📺 Lembretes do ano das assinaturas (Farley, 16/dez/2026): viram tarefas que se repetem todo ano no grupo 📺 Assinaturas.
   Criadas UMA vez (dados.feitos.assinAnuais). Dá para editar, mudar o dia ou apagar na agenda: não voltam. */
export var ASSIN_ANUAIS = [
    { id: "assinnov", md: "11-01", ini: "10:00", t: "📣 Mandar a mensagem da renovação das assinaturas",
      sub: ["Abrir 🔄 Renovação em /assinaturas/", "Definir os valores do ano que vem", "Avisar os grupos do WhatsApp", "Perguntar no privado quem continua (prazo dia 15/12)"] },
    { id: "assintirar", md: "12-15", ini: "18:00", t: "🚪 Prazo da renovação: tirar quem não respondeu",
      sub: ["Ver em 🔄 Renovação quem ainda não confirmou", "Marcar ❌ Sai em quem não respondeu", "Ver as vagas que sobraram e postar o 📣 Post de vagas"] },
    { id: "assinjan5", md: "01-05", ini: "10:00", t: "📲 Cobrança das assinaturas: lembrete antes do dia 10",
      sub: ["Abrir ⚠️ Falta pagar em /assinaturas/", "Cobrança em sequência: Antes do dia 10"] },
    { id: "assinjan10", md: "01-10", ini: "10:00", t: "📲 Cobrança das assinaturas: dia 10",
      sub: ["Abrir ⚠️ Falta pagar em /assinaturas/", "Cobrança em sequência: Dia 10 (quem já pagou fica de fora)"] },
    { id: "assinjan11", md: "01-15", ini: "10:00", t: "🔑 Grupos fechados: organizar o WhatsApp e mandar links e senhas",
      sub: ["Tirar dos grupos do WhatsApp quem saiu e pôr quem entrou", "Trocar a senha onde alguém saiu (aba 🔑 Acessos)", "Mandar o 🔗 link pessoal para quem ainda não tem"] },
    { id: "assinjan13", md: "01-13", ini: "10:00", t: "📲 Cobrar quem está atrasado nas assinaturas",
      sub: ["Abrir ⚠️ Falta pagar em /assinaturas/", "Cobrança em sequência: Atrasados"] }
];
/* 🔑 Senhas, links e e-mails das assinaturas só depois do pagamento (Farley, 23/dez/2026: "as pessoas só pagam depois
   do dia 10... coloca essas verificações para um dia 15"). Em dezembro e até 14/jan essas pendências nascem com prazo 15/jan. */
export var PEND_DEPOIS_PAGTO = ["senhas", "links", "emails", "troca"];
export function dia15Renovacao(hoje) {
    var y = +hoje.slice(0, 4), m = +hoje.slice(5, 7), d = +hoje.slice(8, 10);
    if (m === 12) return (y + 1) + "-01-15";
    if (m === 1 && d < 15) return y + "-01-15";
    return "";
}
/* Uma vez: passa para 15/jan as tarefas abertas dessas pendências e o lembrete anual "mandar links e senhas" (era 11/jan).
   Só mexe na data. Devolve a cópia de como cada tarefa estava (para guardar antes de gravar). */
export function adiarSenhasAssin(dados, alvo) {
    var copias = [];
    if (!alvo) return copias;
    dados.tarefas.forEach(function (t) {
        if (t.feito || !t.origem || t.origem.tipo !== "assinatura") return;
        var pend = PEND_DEPOIS_PAGTO.some(function (k) { return t.origem.id === "pend" + k; });
        var anual = t.origem.id === "assinjan11" && t.ag && t.ag.dia === alvo.slice(0, 4) + "-01-11";
        if (!pend && !anual) return;
        var antes = JSON.parse(JSON.stringify(t)), mudou = false;
        if (anual) { t.ag.dia = alvo; mudou = true; }
        if (pend) {
            if (t.ag && t.ag.dia && t.ag.dia < alvo) { t.ag.dia = alvo; mudou = true; }
            if (!t.ag && (!t.prazo || t.prazo < alvo)) { t.prazo = alvo; mudou = true; }
        }
        if (mudou) copias.push(antes);
    });
    return copias;
}
function proximoDia(md, hoje) { var a = +hoje.slice(0, 4); return hoje.slice(5) <= md ? a + "-" + md : (a + 1) + "-" + md; }
export function semearAssinaturas(dados, autor) {
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); };
    var l = dados.listas.filter(function (x) { return ch(x.nome) === "assinaturas"; })[0];
    if (!l) { l = { id: "assinaturas", nome: "Assinaturas", icone: "📺", cor: "#0F766E", subs: [], criadoPor: "admin" }; if (dados.listas.some(function (x) { return x.id === l.id; })) l.id = novoId(); dados.listas.push(l); }
    var hoje = hojeBrasilia(), n = 0;
    ASSIN_ANUAIS.forEach(function (a) {
        if (dados.tarefas.some(function (t) { return t.origem && t.origem.tipo === "assinatura" && t.origem.id === a.id; })) return;
        var t = limparTarefa({ t: a.t, lista: l.id, prio: 2, resp: "admin", repete: "ano", ag: { dia: proximoDia(a.md, hoje), ini: a.ini, fim: a.ini.replace(/^(\d\d)/, function (h) { return String(+h + 1).padStart(2, "0"); }) },
            nota: "Minhas assinaturas: /assinaturas/", sub: a.sub.map(function (s) { return { t: s }; }), origem: { tipo: "assinatura", id: a.id } });
        t.id = novoId() + n; t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
        dados.tarefas.push(t); n++;
    });
    return n;
}

/* 📺→📋 Vencimento de cada assinatura vira tarefa normal (Farley, 26/dez/2026: "o 📺 Vence: Apple One eu não consigo arrastar,
   só abrir a assinatura; deixa no padrão das outras"). Grupo 📺 Assinaturas › Vencimentos, origem { tipo: "assinatura", id: "venc<sid>" },
   repete todo mês (cobrança mensal, dia do vencimento) ou todo ano (dd/mm). Arrastar, editar e concluir como qualquer tarefa;
   concluir vai para a próxima vez. Mudou o vencimento em /assinaturas/: a tarefa acompanha. Assinatura desligada ou fora do ano:
   a tarefa aberta sai. A que vence no dia da renovação (10/01) continua só no texto da renovação, para não repetir.
   Com isto (agenda:config.vencTarefas) o item antigo "📺 Vence" sai da agenda. */
export function sincronizarVencAssin(dados, as, autor, hoje) {
    if (!as || !Array.isArray(as.servicos)) return false;
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); };
    var l = dados.listas.filter(function (x) { return ch(x.nome) === "assinaturas"; })[0];
    if (!l) { l = { id: "assinaturas", nome: "Assinaturas", icone: "📺", cor: "#0F766E", subs: [], criadoPor: "admin" }; if (dados.listas.some(function (x) { return x.id === l.id; })) l.id = novoId(); dados.listas.push(l); }
    if (!Array.isArray(l.subs)) l.subs = [];
    var sb = l.subs.filter(function (x) { return /^vencimentos?$/.test(ch(x.nome)); })[0];
    var y = +hoje.slice(0, 4), anosD = as.anos || {}, renovas = {}, vivos = {}, mudou = false;
    [y, y + 1].forEach(function (a) { renovas[((as.rascunhos || {})[a] || {}).renovaEm || a + "-01-10"] = 1; });
    function no(sid) { return [y, y + 1].some(function (a) { return !!((anosD[a] && anosD[a][sid]) || (!anosD[a] && anosD[a - 1] && anosD[a - 1][sid])); }); }
    function d2(n) { return String(n).padStart(2, "0"); }
    as.servicos.forEach(function (sv) {
        if (!sv || sv.ativo === false || !ID_OK.test(sv.id || "") || !no(sv.id)) return;
        /* 💳 29/dez/2026 (Farley: "uma tarefa para todas as datas de vencimento da assinatura... me notifica no dia que eu tenho
           pagamento para fazer"): a tarefa é o MEU pagamento. Vale o 💳 Meu pagamento (dia que lança, mensal/anual e o mês da anual);
           sem ele, o campo Vencimento ("10" ou "19/03"). 🔗 Incluída em outra assinatura (ou tarefa desligada) não tem tarefa. */
        var pg = sv.pg && sv.pg.ativo !== false ? sv.pg : null;
        if (pg && (pg.forma === "incluida" || pg.tarefa === false)) return;
        var m = String(sv.vencimento || "").match(/^\s*(\d{1,2})(?:\s*\/\s*(\d{1,2}))?/);
        var dd = pg && pg.dia ? +pg.dia : m ? +m[1] : 0, mm = m && m[2] ? +m[2] : 0, mensal;
        if (pg) { mensal = pg.freq !== "anual"; if (!mensal) mm = pg.mesV || mm || 1; }
        else { if (!m) return; mensal = sv.cobranca === "mensal" || !mm; }
        if (dd < 1 || dd > 31 || mm > 12) return;
        var prox = "";
        for (var k = 0; k < 26 && !prox; k++) {
            var yy = y + Math.floor((+hoje.slice(5, 7) - 1 + k) / 12), mo = (+hoje.slice(5, 7) - 1 + k) % 12 + 1;
            if (!mensal && mo !== mm) continue;
            var ult = new Date(Date.UTC(yy, mo, 0)).getUTCDate(), dia = yy + "-" + d2(mo) + "-" + d2(Math.min(dd, ult));
            if (dia >= hoje && !(pg && pg.desde && dia.slice(0, 7) < pg.desde)) prox = dia;   /* 📅 próximo pagamento escolhido no Meu pagamento */
        }
        if (!prox || (!pg && !mensal && renovas[prox])) return;
        var oid = ("venc" + sv.id).slice(0, 40); vivos[oid] = 1;
        if (!sb) { sb = { id: novoId(), nome: "Vencimentos" }; l.subs.push(sb); }
        var cA = (anosD[y] && anosD[y][sv.id]) || (anosD[y + 1] && anosD[y + 1][sv.id]) || null, cAno = cA ? +cA.custo || 0 : 0;
        var vP = mensal ? (+sv.custoMensal || cAno / 12) : (cAno || (+sv.custoMensal || 0) * 12);
        var vTxt = vP > 0 ? " · R$ " + (Math.round(vP * 100) / 100).toFixed(2).replace(".", ",") : "";
        var titulo = ("💳 Pagar " + (sv.icone ? linha(sv.icone, 8) + " " : "") + linha(sv.nome, 60) + vTxt).slice(0, 200);
        var chave = (mensal ? "m" : "a") + dd + "/" + mm;
        var FT = { cartao: "cartão", debito: "débito", pix: "Pix", boleto: "boleto", dinheiro: "dinheiro" };
        var nota = (mensal ? "Todo mês, dia " + dd : "Uma vez por ano, " + d2(dd) + "/" + d2(mm)) + (pg && FT[pg.forma] ? " · no " + FT[pg.forma] : "") + (sv.plano ? " · " + linha(sv.plano, 80) : "") +
            "\nO seu pagamento da assinatura (o que as pessoas pagam a você fica nas cobranças). Avisa no celular às 9h do dia." +
            "\nAbrir a assinatura: /assinaturas/#servicos/" + sv.id;
        var t = dados.tarefas.filter(function (x) { return x.origem && x.origem.tipo === "assinatura" && x.origem.id === oid && !x.feito; })[0];
        if (!t) {
            t = limparTarefa({ t: titulo, nota: nota, lista: l.id, subcat: sb.id, resp: "admin", prazo: prox, prazoHora: "09:00", repete: mensal ? "mes" : "ano", repDias: mensal ? [dd] : [], origem: { tipo: "assinatura", id: oid } });
            t.id = novoId(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false; t.vencKey = chave; t.pgV = 1;
            dados.tarefas.push(t); mudou = true; return;
        }
        if (t.t !== titulo) { t.t = titulo; mudou = true; }
        /* tarefa "Vence: …" de antes vira a de pagamento: nota nova e aviso às 9h (uma vez; depois ele muda como quiser) */
        if (!t.pgV) { t.pgV = 1; t.nota = nota; if (!t.ag && !t.prazoHora) t.prazoHora = "09:00"; mudou = true; }
        if (t.vencKey !== chave) {      // mudou o vencimento lá: a tarefa vai para a nova data
            t.vencKey = chave; t.repete = mensal ? "mes" : "ano"; if (mensal) t.repDias = [dd]; else delete t.repDias;
            if (t.ag) t.ag.dia = prox; else t.prazo = prox;
            delete t.agBase; delete t.prazoBase; mudou = true;
        }
    });
    var antes = dados.tarefas.length;
    dados.tarefas = dados.tarefas.filter(function (x) { return !(x.origem && x.origem.tipo === "assinatura" && /^venc/.test(x.origem.id || "") && !x.feito && !vivos[x.origem.id]); });
    return mudou || dados.tarefas.length !== antes;
}

/* 🛒 Grupo Vendas (Farley, 28/dez/2026): "eu vou conseguir criar uma tarefa de vendas que vai ser vinculada, por exemplo,
   na informática ou no Vigia... E crio uma tarefa chamada vendas, que é para Shopee, mas vinculada à informática."
   Uma vez só: grupo 🛒 Vendas com as subcategorias (canais) Mercado Livre, Shopee, Marketplace/Instagram e Variadas.
   Se já existir um grupo "Vendas", só acrescenta os canais que faltam. Não mexe no 📥 Geral › Vendas Variadas.
   A empresa da venda fica na tarefa (emp = id do segmento: informatica, automacao (Volt), seguranca (Vigia), eventos,
   sports, assinaturas; sem emp = pessoal). Na página de cada empresa (/agenda/?seg=<id>) as vendas dela aparecem. */
export var EMP_VENDA = ["informatica", "automacao", "seguranca", "eventos", "sports", "assinaturas"];
export var CANAIS_VENDA = ["Mercado Livre", "Shopee", "Marketplace/Instagram", "Variadas"];
export function semearVendas(dados) {
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); };
    var g = dados.listas.filter(function (l) { return l.id === "vendas"; })[0] || dados.listas.filter(function (l) { return ch(l.nome) === "vendas"; })[0];
    if (!g) { g = { id: dados.listas.some(function (l) { return l.id === "vendas"; }) ? novoId() : "vendas", nome: "Vendas", icone: "🛒", cor: "#EA580C", subs: [], criadoPor: "admin" }; dados.listas.push(g); }
    if (!Array.isArray(g.subs)) g.subs = [];
    var n = 0;
    CANAIS_VENDA.forEach(function (c) {
        if (g.subs.some(function (s) { return ch(s.nome) === ch(c); })) return;
        g.subs.push({ id: novoId(), nome: c }); n++;
    });
    return n;
}

/* ⛪ Missa de domingo (Farley, 17/dez/2026), uma vez só: tarefa toda semana, domingo 09:00–10:30, grupo Igreja › Missa.
   O horário reservado (RESERVAS_PADRAO) continua pintado mesmo se a tarefa de um domingo for apagada. */
export function semearMissa(dados, autor) {
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); };
    if (dados.tarefas.some(function (t) { return t.origem && t.origem.tipo === "reserva" && t.origem.id === "missa"; })) return 0;
    var g = dados.listas.filter(function (l) { return ch(l.nome).indexOf("igreja") >= 0; })[0];
    if (!g) { g = { id: dados.listas.some(function (l) { return l.id === "igreja"; }) ? novoId() : "igreja", nome: "Igreja", icone: "⛪", cor: "#B45309", subs: [], criadoPor: "admin" }; dados.listas.push(g); }
    if (!Array.isArray(g.subs)) g.subs = [];
    var sb = g.subs.filter(function (s) { return ch(s.nome).indexOf("missa") >= 0; })[0];
    if (!sb) { sb = { id: novoId(), nome: "Missa" }; g.subs.push(sb); }
    var hoje = hojeBrasilia(), p = hoje.split("-"), w = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
    var dom = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + ((7 - w) % 7) * 86400000).toISOString().slice(0, 10);
    var t = limparTarefa({ t: "⛪ Missa", lista: g.id, subcat: sb.id, resp: "admin", repete: "semana", repDias: [0], ag: { dia: dom, ini: "09:00", fim: "10:30" }, origem: { tipo: "reserva", id: "missa" } });
    t.id = novoId(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    return 1;
}

/* 🌊→📋 A rotina da Piscina vira tarefas de verdade (Farley, 26/dez/2026: "as tarefas de piscina não têm as mesmas funções
   de edição; eu quero editar a recorrência"). Uma vez só (dados.feitos.pisTarefas): cada dia da rotina (piscina/agenda.js,
   sexta, sábado, domingo e quarta) vira uma tarefa do grupo 🌊 Piscina que repete toda semana, com horário e os passos;
   o algicida de manutenção vira uma tarefa que repete a cada 2 semanas (na quarta da Semana 1). Daí em diante dá para
   mudar dia, horário, passos e repetição como em qualquer tarefa. A rotina antiga deixa de entrar na agenda
   (piscina:config.tarefas = true): a página /piscina/ passa a ler estas tarefas. A primeira vez de cada uma é a próxima
   (hoje conta, a não ser que a piscina de hoje já esteja marcada como feita). */
export function semearPiscina(dados, autor, inicio, pmud) {
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); };
    if (dados.tarefas.some(function (t) { return t.origem && t.origem.tipo === "piscina"; })) return 0;
    var g = dados.listas.filter(function (l) { return l.id === "piscina"; })[0] || dados.listas.filter(function (l) { return ch(l.nome) === "piscina"; })[0];
    if (!g) { g = { id: dados.listas.some(function (l) { return l.id === "piscina"; }) ? novoId() : "piscina", nome: "Piscina", icone: "🌊", cor: "#0891B2", subs: [], criadoPor: "admin" }; dados.listas.push(g); }
    var hoje = hojeBrasilia(), pm = pmud && typeof pmud === "object" ? pmud : {}, n = 0;
    function proxDow(w) {
        for (var i = 0; i < 14; i++) {
            var d = maisDias(hoje, i);
            if (new Date(d + "T12:00:00Z").getUTCDay() !== w) continue;
            if (pm[d] && pm[d].feito) continue;      // a de hoje já foi feita pela rotina antiga: começa na próxima
            return d;
        }
        return maisDias(hoje, 7);
    }
    function fimDe(ini, min) { var h = ini.split(":"), m = Math.min(+h[0] * 60 + +h[1] + (min || 60), 1439); return hhmm(m); }
    function criar(o) {
        var t = limparTarefa(o);
        t.id = novoId(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now() + n; t.feito = false;
        dados.tarefas.push(t); n++;
    }
    [5, 6, 0, 3].forEach(function (w) {
        var d = PIS_DIAS[w]; if (!d) return;
        var dia = proxDow(w);
        criar({ t: "🌊 Piscina: " + d.curto, nota: d.nome + ". Passo a passo e \"como fazer\" de cada passo na página da Piscina (aba ☀️ Hoje).", lista: g.id, resp: "admin",
            repete: "semana", repDias: [w], ag: { dia: dia, ini: d.hora, fim: fimDe(d.hora, d.minutos) },
            sub: d.tarefas.map(function (x) { return { t: x }; }), origem: { tipo: "piscina", id: "dia" + w } });
    });
    /* Algicida de manutenção: quarta da Semana 1, a cada 2 semanas, 30 min depois da conferência */
    var qua = proxDow(3);
    if (semanaDe(qua, inicio || INICIO_PADRAO) !== 1) qua = maisDias(qua, 7);
    var qh = (PIS_DIAS[3] && PIS_DIAS[3].hora) || "18:30", qi = fimDe(qh, 30);
    criar({ t: "🌊 Piscina: Algicida de manutenção (65 ml)", nota: "A cada 15 dias, na quarta da Semana 1, 30 minutos depois de acertar o pH.", lista: g.id, resp: "admin",
        repete: "semana", repCada: 2, ag: { dia: qua, ini: qi, fim: fimDe(qi, 10) }, sub: [{ t: "Algicida de manutenção (65 ml), 30 min depois do pH" }], origem: { tipo: "piscina", id: "algicida" } });
    return n;
}

/* 🔧→📋 A Manutenção da casa vira tarefas (Farley, 17/dez/2026), uma vez só (dados.feitos.manut):
     serviços (KV manutencao:lista) → grupo 🏠 Casa, subcategoria = o lugar (Laboratório, Varanda...)
     compras para a casa (KV manutencao:compras, que já tem o "Precisa comprar?" dos serviços) → grupo 🛒 Compras › Casa
   "Casa são as tarefas que eu executo; o que precisa comprar fica em Compras › Casa."
   urgente = prioridade alta; feito continua feito (com a data); obs, profissional, links e preços vão para a nota.
   Os dados da Manutenção continuam no KV como cópia; a página /manutencao/ passa a abrir as tarefas. */
export function migrarManutencao(dados, servicos, compras) {
    var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); };
    function grupo(id, nome, icone, cor) {
        var g = dados.listas.filter(function (l) { return ch(l.nome) === ch(nome); })[0] || dados.listas.filter(function (l) { return l.id === id; })[0];
        if (!g) { g = { id: dados.listas.some(function (l) { return l.id === id; }) ? novoId() : id, nome: nome, icone: icone, cor: cor, subs: [], criadoPor: "admin" }; dados.listas.push(g); }
        if (!Array.isArray(g.subs)) g.subs = [];
        return g;
    }
    function sub(g, nome) {
        nome = linha(nome, 40); if (!nome) return "";
        var s = g.subs.filter(function (x) { return ch(x.nome) === ch(nome); })[0];
        if (!s && g.subs.length < 30) { s = { id: novoId() + Math.random().toString(36).slice(2, 4), nome: nome }; g.subs.push(s); }
        return s ? s.id : "";
    }
    var jaTem = {};
    dados.tarefas.forEach(function (t) { if (t.origem && t.origem.tipo === "manutencao") jaTem[t.origem.id] = 1; });
    var casa = grupo("casa", "Casa", "🏠", "#16A34A"), comp = grupo("compras", "Compras", "🛒", "#CA8A04"), n = { servicos: 0, compras: 0 };
    function base(x, oid) {
        var dono = x.criadoPor && x.criadoPor !== "admin" && PESSOA_OK.test(x.criadoPor) ? x.criadoPor : "admin";
        var t = { id: novoId(), prio: x.urgente ? 3 : 0, flag: false, tags: [], sub: [], resp: dono, criadoPor: dono, autor: linha(x.autor, 40),
            criadoEm: +x.criadoEm || Date.now(), origem: { tipo: "manutencao", id: oid } };
        return t;
    }
    (servicos || []).forEach(function (x) {
        if (!x || !x.oque) return;
        var oid = String(x.id || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
        if (!ID_OK.test(oid) || jaTem[oid]) return;
        var t = base(x, oid), nota = [];
        if (x.obs) nota.push(txt(x.obs, 1000));
        if (x.prof && x.prof.nome) nota.push("👷 Profissional: " + linha(x.prof.nome, 60) + (x.prof.area ? " (" + linha(x.prof.area, 60) + ")" : "") + (x.prof.tel ? " · WhatsApp " + String(x.prof.tel).replace(/\D/g, "").slice(0, 15) : ""));
        if (x.comprar) nota.push("🛒 Material: " + linha(x.comprar, 200) + " (está em Compras › Casa)");
        t.t = linha(x.oque, 200); t.nota = nota.join("\n"); t.lista = casa.id; t.subcat = sub(casa, tipoServico(x)); if (x.local) t.local = linha(x.local, 40);
        if (x.feito) { t.feito = true; t.feitoEm = +x.feitoEm || Date.now(); t.feitoPor = linha(x.quem, 40); }
        dados.tarefas.push(t); jaTem[oid] = 1; n.servicos++;
    });
    var sCasa = sub(comp, "Casa");
    (compras || []).forEach(function (c) {
        if (!c || !c.nome) return;
        var oid = ("cp" + String(c.id || "").toLowerCase().replace(/[^a-z0-9]/g, "")).slice(0, 40);
        if (!ID_OK.test(oid) || jaTem[oid]) return;
        var t = base(c, oid), nota = [];
        if (c.local && ch(c.local) !== "casa") nota.push("📍 Para: " + linha(c.local, 60));
        (Array.isArray(c.links) ? c.links : []).forEach(function (l) { if (l && l.url) nota.push("🔗 " + String(l.url).slice(0, 800) + (l.preco ? " · " + linha(l.preco, 30) : "")); });
        if (c.alvo) nota.push("🎯 Preço que eu quero pagar: " + linha(c.alvo, 30));
        if (c.obs) nota.push(txt(c.obs, 1000));
        var serv = c.tarefaId && (servicos || []).filter(function (s) { return s.id === c.tarefaId; })[0];
        if (serv) nota.push("🔧 Para o serviço: " + linha(serv.oque, 200));
        t.t = linha(c.nome + (c.qtd ? " (" + c.qtd + ")" : ""), 200); t.nota = nota.join("\n"); t.lista = comp.id; t.subcat = sCasa;
        if (c.comprado) { t.feito = true; t.feitoEm = +c.compradoEm || Date.now(); t.feitoPor = linha(c.quem, 40); }
        dados.tarefas.push(t); jaTem[oid] = 1; n.compras++;
    });
    return n;
}

/* Tipo de serviço de uma tarefa da antiga Manutenção, pelo texto e pela área do profissional */
var TIPOS_SERV = [
    ["Pintura", /(pint)/],
    ["Elétrica", /(lampad|luz|refletor|bocal|tomada|interruptor|fio|fiac|disjuntor|automac|alexa|eletric|chuveiro eletr|sensor)/],
    ["Hidráulica", /(vazament|cano|torneira|descarga|registro|chuveiro|encanad|hidraul|ralo|caixa d.agua|bomba|pia|esgoto)/],
    ["Alvenaria", /(parede|reboco|piso|azulej|mofo|pedreir|alvenaria|rachadura|telhad|calha|cimento|reboc)/],
    ["Vidros", /(vidr|janela|espelho)/],
    ["Marcenaria", /(porta|armario|marcen|madeira|gaveta|prateleira)/]
];
export function tipoServico(x) {
    var s = String((x && x.oque) || "") + " " + String((x && x.obs) || "") + " " + String((x && x.prof && x.prof.area) || "");
    s = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (var i = 0; i < TIPOS_SERV.length; i++) if (TIPOS_SERV[i][1].test(s)) return TIPOS_SERV[i][0];
    return "Outros serviços";
}
