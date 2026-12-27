/* =========================================================
   🤖 JARVIS — o assistente das EMPRESAS no WhatsApp (Farley, 24/dez/2026)
   "Javes é o meu assistente do número 98883-6857 ... fala com os meus clientes. Sexta-feira é o assistente do
    meu número 99964-6857, que é o de eventos." (os dois são uma alusão ao Homem de Ferro)

   Dois agentes, dois números, NUNCA um manda pelo outro:
     🎉 Sexta-feira  31 99964-6857 (pessoal do Farley)  convites e lembretes dos eventos (lib/zap.js, já existia)
     💼 Jarvis       31 98883-6857 (Azul Marinho)        Informática, Vigia, Volt, Sports e Assinaturas (este arquivo)

   O que o Jarvis manda sozinho (só o que já tem data; os botões manuais continuam todos onde estão):
     💰 Cobrança (todo cliente paga no dia 10; quem combinou outro dia ou valor segue o combinado; 📅 data combinada da tarefa vale):
        SÓ tarefas com o H4 como responsável (26/dez/2026) e parcelas da loja de encomenda com tarefa do H4; assinaturas como antes.
        🔔 lembrete      5 dias antes do vencimento   (dia 5)
        📅 vencimento    no dia                       (dia 10)
        ⚠️ atraso        5 dias depois, texto próprio (dia 15). Depois disso para: fica na tarefa
                         "💰 Pagamentos pendentes" do Farley (a mesma de sempre).
        Quem deve vem da MESMA conta da tarefa 💰 Pagamentos pendentes (lib/caixa.js passosPendentes):
        assinaturas, tarefas com 💰 a receber e parcelas da loja Sports. Pagou? Sai na hora (a conta é refeita a cada vez).
     🗓️ Confirmação de visita: na véspera, para o cliente de cada atendimento marcado na agenda
        da Informática, Volt e Vigia (KV <empresa>:agenda).

   TRAVAS (Farley, 24/dez: "nenhum disparo ainda... antes disso a gente vai testar pro meu número várias vezes"):
     - começa ⏸️ Desligado;
     - 🧪 Teste: tudo vai SÓ para o número de teste, com "TESTE" no começo;
     - ✅ Ligado só depois de um teste que chegou e escrevendo LIGAR na página (o servidor confere);
     - só de segunda a sexta, das 9h às 18h (muda na página); dia 5 ou 10 no fim de semana ou feriado → vai no dia útil antes;
       atraso (dia 15) no fim de semana → vai na segunda depois; visita de segunda → confirma na sexta, poucas por vez, no máximo N por dia,
       e uma pausa diferente entre uma e outra (campo "pausa", em segundos, para o n8n esperar).
     - o n8n do Jarvis pede com ?agente=jarvis. Sem isso, o /api/zap/proximo só devolve a Sexta-feira
       (o fluxo que já existe continua igual e nunca recebe mensagem de cliente).

   KV "DADOS":
     zap:jarvis:config  { modo, numeroTeste, de, ate, dias:[0-6], porVez, porDia, tipos:{lembrete,vencimento,atraso,visita}, ligadoEm }
     zap:jarvis:estado  { marcas:{ id: quando }, teste:{ tipo: quando }, falhas:{ id: n }, extra:[exemplos], log:[...] }
   A chave do n8n é a mesma da Sexta-feira (zap:config, painel 🤖 Robôs da Central, /whatsapp/#robos).
   ========================================================= */

import { lerJSON, numero, agoraBR, MAX_FALHAS } from "./zap.js";
import { lerDados as lerAgenda } from "./agenda.js";
import { lerDados as lerAssin } from "./assinaturas.js";
import { passosPendentes, encomendasSports } from "./caixa.js";
import { EMPRESAS, EMP_IDS, chaves as chavesAt } from "./atendimentos.js";
import { nacionaisCalc, locaisDoAno, FERIADOS_LOCAIS_PADRAO } from "./feriados.js";

export var CH_JCFG = "zap:jarvis:config";
export var CH_JEST = "zap:jarvis:estado";
export var TIPOS_J = ["lembrete", "vencimento", "atraso", "visita", "chegou"];
export var NOME_J = { lembrete: "🔔 Lembrete (5 dias antes)", vencimento: "📅 Vencimento (no dia)", atraso: "⚠️ Em atraso (5 dias depois)", visita: "🗓️ Confirmar a visita (véspera)", chegou: "📬 Chegou a encomenda (Sports)" };
/* 💰 Cobranças de pagamento FORA da fila do H4 (Farley, 27/dez/2026: "Cobranças de pagamento ficam de fora, desligadas").
   Com false: lembrete, vencimento, atraso e a 💰 cobrança de assinatura (campanha) não saem, nem no teste.
   Os avisos (📬 chegou, 🗓️ visita) continuam. Para ligar de novo um dia: true aqui. */
export var COBRANCAS_H4 = false;
export var TIPOS_COBRANCA = ["lembrete", "vencimento", "atraso"];
/* 📬 Aviso "chegou a camisa" (27/dez/2026): só encomendas marcadas como Chegou depois disto entrar no ar (as antigas já foram avisadas à mão) */
var CHEGOU_DESDE = "2026-12-27T17:08:00Z";
/* Número de cada agente (o teste nunca pode ir para o próprio número do agente) */
export var NUMERO_AGENTE = { sexta: "5531999646857", jarvis: "5531988836857" };
export var DIA_PAGAMENTO = 10;
var ANTES = 5, DEPOIS = 5, ATRASO_VALE = 10;

export function configJarvis(c) {
    c = c && typeof c === "object" ? c : {};
    var tipos = c.tipos && typeof c.tipos === "object" ? c.tipos : {};
    var t = {};
    TIPOS_J.forEach(function (m) { t[m] = tipos[m] !== false; });
    if (!COBRANCAS_H4) TIPOS_COBRANCA.forEach(function (m) { t[m] = false; });
    var hora = function (h, p) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(h || "") ? h : p; };
    var dias = Array.isArray(c.dias) ? c.dias.map(Number).filter(function (d) { return d >= 0 && d <= 6; }) : [1, 2, 3, 4, 5];
    return {
        modo: c.modo === "teste" || c.modo === "ligado" ? c.modo : "desligado",
        numeroTeste: numero(c.numeroTeste),
        de: hora(c.de, "09:00"),
        ate: hora(c.ate, "18:00"),
        dias: dias.filter(function (d, i) { return dias.indexOf(d) === i; }).sort(),
        porVez: Math.max(1, Math.min(5, parseInt(c.porVez, 10) || 3)),
        porDia: Math.max(1, Math.min(80, parseInt(c.porDia, 10) || 30)),
        tipos: t,
        ligadoEm: typeof c.ligadoEm === "string" ? c.ligadoEm : ""
    };
}

export function estadoJarvis(e) {
    e = e && typeof e === "object" ? e : {};
    var o = function (x) { return x && typeof x === "object" && !Array.isArray(x) ? x : {}; };
    return { marcas: o(e.marcas), teste: o(e.teste), falhas: o(e.falhas), extra: Array.isArray(e.extra) ? e.extra : [], log: Array.isArray(e.log) ? e.log : [] };
}

/* ---------- datas ---------- */
function somaDias(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000).toISOString().slice(0, 10); }
function diaBR(d) { return d.slice(8, 10) + "/" + d.slice(5, 7); }
var SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function semana(d) { var p = d.split("-"); return SEMANA[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()]; }
/* Dia que não é de mandar (fim de semana): volta (-1) ou avança (+1) até um dia permitido */
/* Feriado (nacional ou de Ipatinga, os mesmos da agenda) também não é dia de mandar */
var FER = {};
function carregarFeriados(ano, locais) {
    [ano, ano + 1].forEach(function (a) {
        nacionaisCalc(a).concat(locaisDoAno(a, locais)).forEach(function (f) { if (f && f.d && f.tipo !== "facultativo") FER[f.d] = f.n || 1; });
    });
}
function diaDeMandar(dia, passo, dias) {
    if (!dias || !dias.length) return dia;
    for (var i = 0; i < 10 && (dias.indexOf(diaDaSemana(dia)) < 0 || FER[dia]); i++) dia = somaDias(dia, passo);
    return dia;
}
export function ehFeriado(dia) { return !!FER[dia]; }
export function diaDaSemana(d) { var p = d.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
function reais(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
function primeiro(n) { var s = String(n || "").trim().split(/[\s(]/)[0]; return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }

/* ---------- textos (tom de trabalho; o Farley pode pedir para mudar) ---------- */
export function textoJarvis(tipo, x, pix) {
    var oi = "Olá" + (x.nome ? ", " + primeiro(x.nome) : "") + "! Aqui é o H4, assistente virtual da " + (x.empresa || "Azul Marinho") + ". 🤖\n\n";
    var pg = pix && pix.chave ? "\n\nPix: " + pix.chave + (pix.nome ? " (" + pix.nome + ")" : "") : "";
    var oque = x.oque ? " (" + x.oque + ")" : "";
    if (tipo === "lembrete") return oi + "Passando para lembrar que o pagamento de *" + reais(x.v) + "*" + oque + " vence no dia *" + diaBR(x.venc) + "*." + pg +
        "\n\nSe já pagou, pode desconsiderar. Qualquer dúvida, é só responder aqui. Obrigado!";
    if (tipo === "vencimento") return oi + "Hoje, dia *" + diaBR(x.venc) + "*, é o dia do pagamento de *" + reais(x.v) + "*" + oque + "." + pg +
        "\n\nSe já pagou, pode desconsiderar. Obrigado!";
    if (tipo === "atraso") return oi + "O pagamento de *" + reais(x.v) + "*" + oque + ", que venceu no dia *" + diaBR(x.venc) + "*, ainda está em aberto aqui com a gente." + pg +
        "\n\nSe já pagou, me mande o comprovante por aqui que eu aviso o Farley. Se precisar combinar outra data, é só responder. Obrigado!";
    if (tipo === "visita") return oi + "Confirmando o atendimento de " + (x.amanha ? "amanhã, " : "") + semana(x.dia) + ", " + diaBR(x.dia) + (x.ini ? ", às " + x.ini : "") + (x.end ? ", em " + x.end : "") + ". Pode ser?" +
        "\n\nSe precisar mudar, é só responder aqui.";
    if (tipo === "chegou") return oi + "Boa notícia: a sua encomenda" + (x.n ? " nº " + x.n : "") + " chegou! 📬👕" + (x.oque ? "\n\n" + x.oque : "") +
        "\n\nQual o melhor dia e horário para combinarmos a entrega? É só responder aqui.";
    return "";
}

/* ✉️ Mensagem escrita na tarefa: troca {nome} {valor} {data} {pix} */
export function msgPropria(m, x, pix) {
    return String(m || "").replace(/\{nome\}/gi, primeiro(x.nome) || "").replace(/\{valor\}/gi, reais(x.v)).replace(/\{data\}/gi, diaBR(x.venc))
        .replace(/\{pix\}/gi, pix && pix.chave ? pix.chave + (pix.nome ? " (" + pix.nome + ")" : "") : "").trim();
}

/* De onde vem a cobrança, sem o nome (o texto do passo é "📺 Nome — assinaturas: Netflix, Disney") */
function oqueDe(p) {
    var t = String(p.t || "").split(" — ").slice(1).join(" — ").replace(/\s·\svence\s\d\d\/\d\d$/, "").trim();
    return t.length > 90 ? t.slice(0, 88) + "…" : t;
}
var EMPRESA_AREA = { informatica: "Azul Marinho Informática", eletrica: "Azul Marinho Volt", seguranca: "Azul Marinho Vigia", camisas: "Azul Marinho Sports", assinaturas: "Azul Marinho" };

/* ---------- o plano: tudo o que o Jarvis mandaria, com a data de cada um ----------
   Cada item: { id, tipo, quando "AAAA-MM-DDTHH:MM", ate, nome, num, texto, v, oque, venc, dia, ref, empresa }
   "hoje" = AAAA-MM-DD de Brasília. "ateDia" = até que dia olhar (prévia na página). */
export async function planoJarvis(env, hoje, ateDia, cfg) {
    var kv = env.DADOS, itens = [];
    var de = (cfg && cfg.de) || "09:00", dias = (cfg && cfg.dias) || [1, 2, 3, 4, 5];
    var agenda = await lerAgenda(env);
    var cfgAg = await lerJSON(kv, "agenda:config", {}) || {};
    FER = {}; carregarFeriados(+hoje.slice(0, 4), Array.isArray(cfgAg.feriados) ? cfgAg.feriados : FERIADOS_LOCAIS_PADRAO);
    var as = null; try { as = await lerAssin(env); } catch (e) {}
    var pix = as && as.pix && as.pix.chave ? as.pix : null;

    /* 💰 Cobranças */
    var p = hoje.split("-"), mesAtual = hoje.slice(0, 7);
    var fimProx = new Date(Date.UTC(+p[0], +p[1] + 1, 0)).toISOString().slice(0, 10);
    var combinado = {};   // dia que o Farley mudou numa pessoa da tarefa 💰 Pagamentos pendentes (pediu outro prazo)
    (agenda.tarefas || []).forEach(function (t) {
        if (t.feito || !t.origem || t.origem.tipo !== "pagamentos") return;
        (t.sub || []).forEach(function (s) { if (!s.f && !s.pg && s.ref && /^\d{4}-\d{2}-\d{2}$/.test(s.dia || "")) combinado[s.ref] = s.dia; });
    });
    var pend = [];
    try { pend = await passosPendentes(env, agenda, as || {}, fimProx); } catch (e) {}
    /* 🤖 Só tarefas com o H4 (Farley, 26/dez/2026: "Só tarefas com o H4"): o que vem de tarefa só é cobrado se o
       responsável da tarefa é o H4 (resp "jarvis"); parcela da loja Sports só se a encomenda tem tarefa com o H4.
       Assinaturas continuam como antes (não são tarefa). */
    /* 🤖 E só com "O que o H4 faz" = 💬 Cobrar o cliente (agFaz "cobrar", 26/dez/2026); "conferir" e "lembrar" avisam
       só o Farley (functions/api/tarefas/lembrete.js), nunca o cliente. As instruções da tarefa vão junto (campo instrucoes). */
    var doH4 = {}, encH4 = {};
    (agenda.tarefas || []).forEach(function (t) {
        if (!t || t.resp !== "jarvis" || t.agFaz !== "cobrar") return;
        doH4[t.id] = t.agInstr || "";
        if (t.origem && t.origem.tipo === "sports" && t.origem.id) encH4[t.origem.id] = t.agInstr || "";
    });
    function cobraH4(x) {
        var mt = /^tf:([^:]+):/.exec(x.ref || ""); if (mt) return mt[1] in doH4;
        var ms = /^sp:([^:]+):/.exec(x.ref || ""); if (ms) return ms[1] in encH4;
        return true;
    }
    function instrDe(x) {
        var mt = /^tf:([^:]+):/.exec(x.ref || ""), ms = /^sp:([^:]+):/.exec(x.ref || "");
        return mt ? doH4[mt[1]] || "" : ms ? encH4[ms[1]] || "" : "";
    }
    var vistos = {};
    if (!COBRANCAS_H4) pend = [];   // 💰 cobranças desligadas no H4 (27/dez/2026)
    pend.forEach(function (x) {
        if (!x || !(x.v > 0) || !x.ref || vistos[x.ref] || !cobraH4(x)) return;
        vistos[x.ref] = 1;
        var num = numero(x.tel);
        var venc = combinado[x.ref] || (/^\d{4}-\d{2}-\d{2}$/.test(x.venc || "") ? x.venc : mesAtual + "-" + ("0" + DIA_PAGAMENTO).slice(-2));
        var base = { nome: x.cli || "", num: num, v: x.v, oque: oqueDe(x), venc: venc, ref: x.ref, empresa: EMPRESA_AREA[x.area] || "Azul Marinho" };
        var instr = instrDe(x); if (instr) base.instrucoes = instr;
        [["lembrete", somaDias(venc, -ANTES), venc, -1], ["vencimento", venc, somaDias(venc, DEPOIS), -1], ["atraso", somaDias(venc, DEPOIS), somaDias(venc, DEPOIS + ATRASO_VALE), 1]].forEach(function (f) {
            var tipo = f[0], dia = diaDeMandar(f[1], f[3], dias), ate = f[2] > dia ? f[2] : somaDias(dia, 1);
            if (ate <= hoje || dia > ateDia) return;
            /* ✉️ Mensagem própria da tarefa (💰 > Mensagem de cobrança, 26/dez/2026): vai no dia combinado no lugar do texto padrão */
            var texto = tipo === "vencimento" && x.msg ? msgPropria(x.msg, base, pix) : textoJarvis(tipo, base, pix);
            itens.push(Object.assign({}, base, { id: "c|" + x.ref + "|" + venc + "|" + tipo, tipo: tipo, dia: dia, quando: dia + "T" + de, ate: ate + "T00:00",
                texto: texto, semNumero: !num, propria: tipo === "vencimento" && !!x.msg }));
        });
    });

    /* 🗓️ Visitas marcadas (Informática, Volt, Vigia): confirma na véspera */
    for (var i = 0; i < EMP_IDS.length; i++) {
        var emp = EMP_IDS[i], K = chavesAt(emp);
        var ag = await lerJSON(kv, K.AGENDA, []) || [];
        if (!Array.isArray(ag) || !ag.length) continue;
        var cls = await lerJSON(kv, K.CLIENTES, []) || [];
        var porId = {};
        (Array.isArray(cls) ? cls : []).forEach(function (c) { if (c && c.id) porId[c.id] = c; });
        ag.forEach(function (a) {
            if (!a || a.feito || !/^\d{4}-\d{2}-\d{2}$/.test(a.dia || "")) return;
            var vesp = diaDeMandar(somaDias(a.dia, -1), -1, dias);
            if (a.dia <= hoje || vesp > ateDia) return;
            var c = porId[a.clienteId] || null;
            var base = { nome: c ? (c.contato || c.nome) : "", num: c ? numero(c.tel) : "", dia: a.dia, amanha: vesp === somaDias(a.dia, -1), ini: a.ini || "", end: a.end || (c && c.end) || "", empresa: EMPRESAS[emp].titulo };
            itens.push(Object.assign({}, base, { id: "v|" + emp + "|" + a.id + "|" + a.dia + (a.ini || "").replace(":", "") + "|visita", tipo: "visita", quando: vesp + "T" + de, ate: a.dia + "T00:00",
                ref: emp + ":" + a.id, texto: textoJarvis("visita", base, null), semNumero: !base.num, titulo: a.titulo || "" }));
        });
    }
    /* 📬 Encomenda da Sports marcada como Chegou (aqui na /loja/ ou no painel da loja): o H4 avisa o cliente uma vez só
       (a marca fica em zap:jarvis:estado pelo id "a|sp:<encomenda>|chegou"). Sem cobrança no texto. O botão manual continua. */
    var encs = []; try { encs = await encomendasSports(env); } catch (e) {}
    encs.forEach(function (e) {
        if (!e || !e.id || e.paraEstoque || ["chegou", "aguardando"].indexOf(e.status) < 0) return;
        var em = ((e.etapas || {}).chegou || {}).em || "";
        if (!em || em < CHEGOU_DESDE) return;
        var entrou = new Date(Date.parse(em) - 3 * 3600000).toISOString().slice(0, 10);
        var dia = diaDeMandar(entrou < hoje ? hoje : entrou, 1, dias), ate = somaDias(dia, 7);
        if (ate <= hoje || dia > ateDia) return;
        var itensE = (e.itens || []).map(function (it) { return "• " + String(it.title || it.path || "Camisa").slice(0, 70) + (it.size ? " (" + it.size + ")" : "") + (it.qty > 1 ? " x" + it.qty : ""); }).slice(0, 8).join("\n");
        var base = { nome: e.nome || "", num: numero(e.whats), n: e.numero || "", oque: itensE, empresa: "Azul Marinho Sports" };
        itens.push(Object.assign({}, base, { id: "a|sp:" + e.id + "|chegou", tipo: "chegou", dia: dia, quando: dia + "T" + de, ate: ate + "T00:00",
            ref: "sp:" + e.id, texto: textoJarvis("chegou", base, null), semNumero: !base.num }));
    });
    itens.sort(function (a, b) { return a.quando < b.quando ? -1 : a.quando > b.quando ? 1 : (a.nome || "").localeCompare(b.nome || ""); });
    return itens;
}

/* Exemplos para o botão "Mandar um exemplo agora": dados de mentira, só para o número de teste */
export function exemplosJarvis(hoje, pix) {
    var venc = hoje.slice(0, 7) + "-" + ("0" + DIA_PAGAMENTO).slice(-2), am = somaDias(hoje, 1);
    var base = { nome: "Farley", v: 25, oque: "assinaturas: YouTube Premium", venc: venc, empresa: "Azul Marinho" };
    var vis = { nome: "Farley", dia: am, amanha: true, ini: "14:00", end: "Rua de Exemplo, 100", empresa: "Azul Marinho Informática" };
    var enc = { nome: "Farley", n: 123, oque: "• Camisa de Exemplo 2026 (G)", empresa: "Azul Marinho Sports" };
    return TIPOS_J.filter(function (t) { return COBRANCAS_H4 || TIPOS_COBRANCA.indexOf(t) < 0; })
        .map(function (t) { return { tipo: t, nome: "Farley", texto: textoJarvis(t, t === "visita" ? vis : t === "chegou" ? enc : base, pix) }; });
}

/* Quantas o Jarvis já mandou hoje (conta para o limite por dia) */
export function mandadasHoje(est, hoje) {
    return est.log.filter(function (l) { return l.ok && String(l.em || "").slice(0, 10) === hoje; }).length;
}

/* Pausa entre uma mensagem e outra, diferente a cada vez (segundos) */
export function pausa(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

export function marcaFeito(est, id, ok, erro, extra) {
    var agora = agoraBR();
    var partes = id.split("|"), modo = partes[1], resto = partes.slice(2).join("|");
    var reg = { em: agora, nome: String((extra && extra.nome) || "").slice(0, 60), tipo: TIPOS_J.indexOf(partes[partes.length - 1]) >= 0 ? partes[partes.length - 1] : String((extra && extra.tipo) || "").slice(0, 20), ok: ok, teste: modo !== "real" };
    if (!ok) reg.erro = String(erro || "falhou").replace(/[\u0000-\u001F]/g, " ").slice(0, 200);
    if (modo === "extra") {
        var i = est.extra.findIndex(function (x) { return x.id === resto; });
        if (i >= 0) { var x = est.extra[i]; reg.nome = reg.nome || x.nome; reg.tipo = reg.tipo || x.tipo; x.tent = (x.tent || 0) + 1; if (ok || x.tent >= MAX_FALHAS) est.extra.splice(i, 1); }
    } else if (modo === "teste" || modo === "real") {
        if (ok) {
            delete est.falhas[id];
            if (modo === "teste") { est.teste[resto.split("|").pop()] = agora; if (/\|chegou$/.test(resto)) est.teste["chegou|" + resto] = agora; }
            else est.marcas[resto] = agora;
        } else {
            est.falhas[id] = (est.falhas[id] || 0) + 1;
            if (est.falhas[id] >= MAX_FALHAS) reg.erro += " (desisti depois de " + MAX_FALHAS + " tentativas)";
        }
    } else return false;
    est.log.push(reg);
    return true;
}

/* ---------- 📋 Na agenda (/agenda/): o que a Sexta-feira e o Jarvis vão mandar, um item por dia e por tipo ----------
   Os dois aparecem como "pessoas" da agenda (sexta, jarvis): dá para ver só o que cada um vai fazer.
   Só o administrador vê. Item de dia inteiro (não ocupa horário). Tocar abre /whatsapp/#robos. */
/* Nas telas: Bob (sexta) e H4 (jarvis); os códigos internos continuam sexta e jarvis (25/dez/2026) */
export var AGENTES = [{ id: "sexta", nome: "Bob", agente: true }, { id: "jarvis", nome: "H4", agente: true }];
var NOME_SEXTA = { convite: "💌 Convite", cobrar: "🙋 Pedido de confirmação", lembrete: "🔔 Lembrete", agradecer: "💙 Agradecimento" };
function modoTxt(m) { return m === "ligado" ? "" : m === "teste" ? " (🧪 teste: só para o seu número)" : " (⏸️ desligado)"; }
export async function itensAgentes(env, de, ate) {
    var kv = env.DADOS, r = [];
    try {
        var cj = configJarvis(await lerJSON(kv, CH_JCFG, null)), hoje = agoraBR().slice(0, 10);
        var pl = await planoJarvis(env, hoje, ate, cj), grupos = {};
        pl.forEach(function (x) {
            var d = x.quando.slice(0, 10); if (d < de || d > ate || x.semNumero || (cj.tipos && !cj.tipos[x.tipo])) return;
            var g = grupos[d + x.tipo] = grupos[d + x.tipo] || { d: d, tipo: x.tipo, nomes: [] };
            g.nomes.push(primeiro(x.nome) || "?");
        });
        Object.keys(grupos).forEach(function (k) {
            var g = grupos[k];
            r.push({ id: "zap-j-" + g.d + "-" + g.tipo, fonte: "zap", dia: g.d, ini: "", fim: "", quem: "jarvis", link: "/whatsapp/#jarvis",
                t: "🤖 H4 · " + (NOME_J[g.tipo] || g.tipo).replace(/\s*\(.*\)$/, "") + " · " + g.nomes.length + (g.nomes.length === 1 ? " cliente" : " clientes") + modoTxt(cj.modo),
                sub: g.nomes.slice(0, 12).join(", ") + (g.nomes.length > 12 ? "…" : "") });
        });
    } catch (e) {}
    try {
        var cs = await lerJSON(kv, "zap:config", null) || {}, fila = await lerJSON(kv, "zap:fila", {}) || {}, gs = {};
        Object.keys(fila).forEach(function (ev) {
            var f = fila[ev] || {};
            (f.itens || []).forEach(function (it) {
                var d = String(it.quando || "").slice(0, 10); if (!d || d < de || d > ate) return;
                var g = gs[ev + d + it.modo] = gs[ev + d + it.modo] || { d: d, modo: it.modo, ev: f.titulo || ev, n: 0 };
                g.n++;
            });
        });
        Object.keys(gs).forEach(function (k) {
            var g = gs[k];
            r.push({ id: "zap-s-" + k.replace(/[^a-z0-9-]/gi, ""), fonte: "zap", dia: g.d, ini: "", fim: "", quem: "sexta", link: "/whatsapp/#robos",
                t: "🤖 Bob · " + (NOME_SEXTA[g.modo] || g.modo) + " · " + g.n + (g.n === 1 ? " convidado" : " convidados") + modoTxt(cs.modo === "teste" || cs.modo === "ligado" ? cs.modo : "desligado"),
                sub: String(g.ev).slice(0, 80) });
        });
    } catch (e) {}
    return r;
}
