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
export var TIPOS_J = ["lembrete", "vencimento", "atraso", "visita", "chegou", "sp_novo", "sp_pedido", "sp_transporte", "sp_entregue", "sp_cancelado", "sp_pv", "os"];
export var NOME_J = { lembrete: "🔔 Lembrete (5 dias antes)", vencimento: "📅 Vencimento (no dia)", atraso: "⚠️ Em atraso (5 dias depois)", visita: "🗓️ Confirmar a visita (véspera)", chegou: "📬 Chegou a encomenda (Sports)",
    sp_novo: "🆕 Pedido recebido (Sports)", sp_pedido: "📝 Encomenda feita no fornecedor (Sports)", sp_transporte: "🚚 Em transporte (Sports)", sp_entregue: "🏁 Entregue (Sports)",
    sp_cancelado: "✖️ Cancelada (Sports)", sp_pv: "🔔 Pós-venda (Sports)", os: "🎫 Ordem de serviço (Informática, Vigia e Volt)" };
/* 🤖 TUDO AUTOMÁTICO PELO H4 (Farley, 27/dez/2026, liberado 28/dez: "todas as mensagens que forem disparadas também nas outras opções
   do site de informática, do vigia, da parte elétrica... já deve enviar automático"): Sports (pedido, encomenda feita, transporte,
   chegou, entregue, cancelado, pós-venda) e as etapas dos chamados (ordem de serviço). Só o que mudou DEPOIS disto entrar no ar
   (nada antigo sai em massa) e só a etapa em que está agora (mudou de novo antes de sair: vai só a nova). Sem Pix e sem valor a pagar
   (cobrança continua desligada). */
export var AUTO_DESDE = "2026-12-28T04:16:00Z";
/* 💰 Cobranças de pagamento FORA da fila do H4 (Farley, 27/dez/2026: "Cobranças de pagamento ficam de fora, desligadas").
   Com false: lembrete, vencimento, atraso e a 💰 cobrança de assinatura (campanha) não saem, nem no teste.
   Os avisos (📬 chegou, 🗓️ visita) continuam. Para ligar de novo um dia: true aqui. */
export var COBRANCAS_H4 = false;
export var TIPOS_COBRANCA = ["lembrete", "vencimento", "atraso"];
/* 📺 Cobrança das ASSINATURAS separada (29/dez/2026): chave própria, gravada na config do H4 (zap:jarvis:config, campo cobAssin),
   liga/desliga na página /assinaturas/ (pede LIGAR). Começa DESLIGADA. Ligada, só entram as pessoas marcadas com
   "🤖 O H4 cobra sozinho" (as.h4cob); as outras cobranças (tarefas, parcelas da Sports) continuam seguindo COBRANCAS_H4.
   E o H4 ainda precisa estar em 🧪 Teste (vai só para o número de teste) ou ✅ Ligado na página WhatsApp › Robôs. */
export function cobAssinLigada(c) { return !!(c && c.cobAssin === true); }
function cobrancaOn(c) { return COBRANCAS_H4 || cobAssinLigada(c); }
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
    /* Só as assinaturas ligadas: os 3 tipos de cobrança valem (a escolha é por pessoa, no 🤖 H4 cobra) */
    if (!COBRANCAS_H4) TIPOS_COBRANCA.forEach(function (m) { t[m] = cobAssinLigada(c); });
    var hora = function (h, p) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(h || "") ? h : p; };
    var dias = Array.isArray(c.dias) ? c.dias.map(Number).filter(function (d) { return d >= 0 && d <= 6; }) : [1, 2, 3, 4, 5];
    /* 📅 v2 (Farley, 27/dez/2026: "tira o dia de domingo... foi feito hoje só para teste. Tem que estar de segunda a sexta, de 9 às 18"):
       a configuração gravada antes disto (domingo a quinta) passa a ser segunda a sexta, 9h às 18h. Ao salvar de novo, vale o que ele marcar. */
    var velho = (+c.v || 0) < 2;
    if (velho) { dias = [1, 2, 3, 4, 5]; c = Object.assign({}, c, { de: "09:00", ate: "18:00" }); }
    return {
        modo: c.modo === "teste" || c.modo === "ligado" ? c.modo : "desligado",
        numeroTeste: numero(c.numeroTeste),
        de: hora(c.de, "09:00"),
        ate: hora(c.ate, "18:00"),
        dias: dias.filter(function (d, i) { return dias.indexOf(d) === i; }).sort(),
        porVez: Math.max(1, Math.min(5, parseInt(c.porVez, 10) || 3)),
        porDia: Math.max(1, Math.min(80, parseInt(c.porDia, 10) || 30)),
        tipos: t,
        ligadoEm: typeof c.ligadoEm === "string" ? c.ligadoEm : "",
        cobAssin: cobAssinLigada(c),
        cobAssinEm: typeof c.cobAssinEm === "string" ? c.cobAssinEm : "",
        v: 2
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
/* 🎲 Mensagens que mudam (29/dez/2026, Farley: "com mensagens aleatórias"): a versão sai pelo id da cobrança,
   sempre a mesma para a mesma pessoa e o mesmo dia (a prévia mostra o que vai sair). A versão 0 é o texto de antes. */
function versao(x, n) { var t = String((x && x.ref) || "") + "|" + String((x && x.venc) || ""), h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return Math.abs(h) % n; }
export function textoJarvis(tipo, x, pix) {
    var oi = "Olá" + (x.nome ? ", " + primeiro(x.nome) : "") + "! Aqui é o H4, assistente virtual da " + (x.empresa || "Azul Marinho") + ". 🤖\n\n";
    var pg = pix && pix.chave ? "\n\nPix: " + pix.chave + (pix.nome ? " (" + pix.nome + ")" : "") : "";
    var oque = x.oque ? " (" + x.oque + ")" : "";
    var vr = versao(x, 3);
    if (vr === 1 && tipo === "lembrete") return oi + "Só um lembrete amigo: o pagamento de *" + reais(x.v) + "*" + oque + " é no dia *" + diaBR(x.venc) + "*. 🗓️" + pg + "\n\nSe já fez, obrigado e pode ignorar esta mensagem!";
    if (vr === 2 && tipo === "lembrete") return oi + "Tudo bem? Em poucos dias, no dia *" + diaBR(x.venc) + "*, vence o pagamento de *" + reais(x.v) + "*" + oque + "." + pg + "\n\nQualquer dúvida, é só responder aqui. Obrigado!";
    if (vr === 1 && tipo === "vencimento") return oi + "Hoje (*" + diaBR(x.venc) + "*) vence o pagamento de *" + reais(x.v) + "*" + oque + ". 💙" + pg + "\n\nSe já pagou, pode desconsiderar. Obrigado!";
    if (vr === 2 && tipo === "vencimento") return oi + "Passando para lembrar que o pagamento de *" + reais(x.v) + "*" + oque + " vence hoje, dia *" + diaBR(x.venc) + "*." + pg + "\n\nSe já pagou, obrigado e pode ignorar!";
    if (vr === 1 && tipo === "atraso") return oi + "Aqui ainda aparece em aberto o pagamento de *" + reais(x.v) + "*" + oque + ", que era para o dia *" + diaBR(x.venc) + "*." + pg + "\n\nSe já pagou, me mande o comprovante por aqui, por favor. Se precisar de outra data, é só responder. Obrigado!";
    if (vr === 2 && tipo === "atraso") return oi + "Tudo bem? O pagamento de *" + reais(x.v) + "*" + oque + " venceu no dia *" + diaBR(x.venc) + "* e ainda não consta aqui." + pg + "\n\nSe já pagou, é só mandar o comprovante. Se quiser combinar outra data, me responda. Obrigado!";
    if (tipo === "lembrete") return oi + "Passando para lembrar que o pagamento de *" + reais(x.v) + "*" + oque + " vence no dia *" + diaBR(x.venc) + "*." + pg +
        "\n\nSe já pagou, pode desconsiderar. Qualquer dúvida, é só responder aqui. Obrigado!";
    if (tipo === "vencimento") return oi + "Hoje, dia *" + diaBR(x.venc) + "*, é o dia do pagamento de *" + reais(x.v) + "*" + oque + "." + pg +
        "\n\nSe já pagou, pode desconsiderar. Obrigado!";
    if (tipo === "atraso") return oi + "O pagamento de *" + reais(x.v) + "*" + oque + ", que venceu no dia *" + diaBR(x.venc) + "*, ainda está em aberto aqui com a gente." + pg +
        "\n\nSe já pagou, me mande o comprovante por aqui que eu aviso " + (x.robo === "bob" || x.robo === "sexta" ? "o Farley" : "a equipe") + ". Se precisar combinar outra data, é só responder. Obrigado!";
    if (tipo === "visita") return oi + "Confirmando o atendimento de " + (x.amanha ? "amanhã, " : "") + semana(x.dia) + ", " + diaBR(x.dia) + (x.ini ? ", às " + x.ini : "") + (x.end ? ", em " + x.end : "") + ". Pode ser?" +
        "\n\nSe precisar mudar, é só responder aqui.";
    if (tipo === "chegou") return oi + "Boa notícia: a sua encomenda" + (x.n ? " nº " + x.n : "") + " chegou! 📬👕" + (x.oque ? "\n\n" + x.oque : "") +
        "\n\nQual o melhor dia e horário para combinarmos a entrega? É só responder aqui.";
    /* 👕 Etapas da encomenda da Sports (os mesmos textos do painel da loja, sem a parte do Pagamento: cobrança desligada) */
    var nn = x.n ? " nº " + x.n : "";
    if (tipo === "sp_novo") return oi + "Recebemos a sua encomenda" + nn + " na *Azul Marinho Sports*! ⚽🏟️" + (x.oque ? "\n\n" + x.oque : "") +
        "\n\nJá estamos no aquecimento para fazer o pedido. Te aviso em cada lance até a camisa chegar. 💙";
    if (tipo === "sp_pedido") return oi + "Boa notícia: a encomenda" + nn + " foi feita com o fornecedor! 📦 A sua camisa já está a caminho do vestiário. Assim que ela embarcar, te aviso!";
    if (tipo === "sp_transporte") return oi + "A sua encomenda" + nn + " está em transporte! 🚚✈️ O prazo da importação pode variar um pouco, mas estamos acompanhando de perto." +
        (x.rastreio ? "\n\n📮 Código de rastreio: *" + x.rastreio + "*" : "");
    if (tipo === "sp_entregue") return oi + "Missão cumprida! 🏆 A encomenda" + nn + " foi entregue. Obrigado por jogar no nosso time! Veste com orgulho e manda uma foto para a gente. 💙";
    if (tipo === "sp_cancelado") return oi + "A encomenda" + nn + " foi cancelada, como combinado. Quando quiser escalar outra camisa, a *Azul Marinho Sports* está em campo! ⚽💙";
    if (tipo === "sp_pv") {
        if (x.pv === "semana") return oi + "Já faz uma semana que a camisa da encomenda" + nn + " entrou em campo com você. ⚽ E aí, o que achou? Serviu certinho? Sua opinião vale mais que gol aos 45 do segundo tempo! 💙";
        if (x.pv === "mes") return oi + "A *Azul Marinho Sports* segue em campo com camisas novas toda semana: times brasileiros, seleções, retrô, NBA e F1. Bora renovar o elenco? 👕\n\n👉 " + LOJA_SP;
        return oi + "Já são 3 meses jogando junto com a *Azul Marinho Sports*. 💙 Que tal escalar uma camisa nova para a próxima rodada? 👕\n\n👉 " + LOJA_SP;
    }
    /* 🎫 Etapa do chamado (ordem de serviço): os mesmos textos dos botões da página /atendimentos/ */
    if (tipo === "os") return oi + String(x.corpo || "");
    return "";
}
var LOJA_SP = "https://sports.azulmarinhoinfo.com.br";

/* 🎫 Texto de cada etapa do chamado (igual ao mensagens() de atendimentos/index.html). Devolve "" na etapa sem mensagem. */
function n4j(n) { return String(n || 0).padStart(4, "0"); }
function equipJ(c) { var e = c.equip || {}; return [e.tipo, e.marca, e.modelo].filter(Boolean).join(" ") || "equipamento"; }
function totalJ(c) { var s = (c.itens || []).reduce(function (a, i) { return a + (i.qtd || 1) * (i.valor || 0); }, 0) + (c.maoObra || 0) - (c.desconto || 0); return Math.max(0, Math.round(s * 100) / 100); }
export function corpoOS(c, s) {
    var eq = equipJ(c), nn = "*Nº " + n4j(c.num) + "*", tot = totalJ(c);
    var prev = c.prev ? "Previsão: " + diaBR(c.prev) + "." : "";
    var linhas = (c.itens || []).map(function (i) { return "• " + i.desc + (i.qtd > 1 ? " (" + i.qtd + "x)" : "") + " — " + reais(i.qtd * i.valor); });
    if (c.maoObra) linhas.push("• Mão de obra — " + reais(c.maoObra));
    if (c.desconto) linhas.push("• Desconto — −" + reais(c.desconto));
    var ate = c.garantia ? new Date(Date.now() - 3 * 3600000 + c.garantia * 86400000).toISOString().slice(0, 10) : "";
    if (s === "aberto" || s === "analise") {
        var rec = c.onde === "bancada"
            ? "Recebemos o seu " + eq + " e abrimos o chamado " + nn + "." + (c.equip && c.equip.acess ? "\nVeio junto: " + c.equip.acess + "." : "")
            : "Registramos o seu chamado " + nn + " (" + eq + ")" + (c.onde === "remoto" ? ", para atendimento remoto." : ", para atendimento no local.");
        return rec + (c.defeito ? "\nDefeito informado: " + c.defeito : "") + "\n\nAssim que tivermos o diagnóstico, avisamos por aqui. 😊";
    }
    if (s === "aprovacao") return "O orçamento do chamado " + nn + " (" + eq + ") ficou assim:\n" + (c.diag ? "\n" + c.diag + "\n" : "") + (linhas.length ? "\n" + linhas.join("\n") + "\n" : "") + "\n*Total: " + reais(tot) + "*\n\nPodemos fazer o serviço? É só responder *SIM* por aqui.";
    if (s === "peca") return "Estamos aguardando a peça chegar para continuar o serviço do seu " + eq + " (chamado " + nn + "). " + prev + "\nAvisamos assim que chegar.";
    if (s === "andamento") return "O serviço do seu " + eq + " (chamado " + nn + ") já está em andamento. 🛠️ " + (c.prev ? "Previsão de ficar pronto: " + diaBR(c.prev) + "." : "Avisamos assim que ficar pronto.");
    if (s === "pronto") return "Boa notícia: o seu " + eq + " está pronto! ✅\nChamado " + nn + (c.servico ? "\n\nO que foi feito: " + c.servico : "") + (tot ? "\n\nValor: *" + reais(tot) + "*" : "") + "\n\n" + (c.onde === "bancada" ? "Pode vir buscar quando quiser. Se preferir, combinamos a entrega." : "Qualquer dúvida, é só chamar aqui.");
    if (s === "entregue") return "Obrigado pela confiança! 🙏\nO serviço do chamado " + nn + (c.garantia ? " tem garantia de " + c.garantia + " dias, até " + diaBR(ate) + "/" + ate.slice(0, 4) + "." : " foi concluído.") + "\nQualquer coisa, é só chamar aqui.";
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
        /* 📺 Assinaturas (29/dez/2026, Farley: "a opção que o próprio H4 faça a cobrança para mim"): só quem foi marcado
           com 🤖 H4 cobra na página /assinaturas/ (as.h4cob). Continua tudo desligado enquanto COBRANCAS_H4 for false. */
        /* 💰 30/dez/2026: a cobrança das assinaturas saiu desta fila. Quem manda agora é lib/assinaturas-cobranca.js (por assinatura:
           no grupo ou no particular, dias 5/10/15, depois do 15 e renovação), para nunca sair a mesma cobrança duas vezes. */
        var ma = /^as:(.+)$/.exec(x.ref || ""); if (ma) return false;
        return COBRANCAS_H4;
    }
    function instrDe(x) {
        var mt = /^tf:([^:]+):/.exec(x.ref || ""), ms = /^sp:([^:]+):/.exec(x.ref || "");
        return mt ? doH4[mt[1]] || "" : ms ? encH4[ms[1]] || "" : "";
    }
    var vistos = {};
    /* 30/dez/2026: as assinaturas saíram desta fila (lib/assinaturas-cobranca.js), então só COBRANCAS_H4 liga as cobranças daqui
       (antes a chave das assinaturas também ligava, sem querer, a cobrança das tarefas do H4) */
    if (!COBRANCAS_H4) pend = [];   // 💰 cobranças desligadas no H4 (27/dez/2026); 📺 as das assinaturas têm chave própria (29/dez/2026)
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
    /* 👕 As outras etapas da Sports e o pós-venda (28/dez/2026): só a etapa atual, que entrou depois de AUTO_DESDE */
    var ate0 = (cfg && cfg.ate) || "18:00";
    function diaDaMudanca(iso, folga) {
        var br = new Date(Date.parse(iso) - 3 * 3600000).toISOString(), d = br.slice(0, 10);
        if (br.slice(11, 16) >= ate0) d = somaDias(d, 1);          // mudou depois do horário: vai no próximo dia
        var dia = diaDeMandar(d < hoje ? hoje : d, 1, dias);
        return { dia: dia, ate: somaDias(dia, folga) };
    }
    var porCli = {};
    encs.forEach(function (e) {
        if (!e || !e.id || e.paraEstoque) return;
        var num = numero(e.whats); if (!num) return;
        (porCli[num] = porCli[num] || []).push(e);
        var k = e.status === "pago" ? "novo" : e.status;
        if (["novo", "pedido", "transporte", "entregue", "cancelado"].indexOf(k) < 0) return;
        var em = ((e.etapas || {})[e.status] || {}).em || (k === "novo" ? e.em : "");
        if (!em || em < AUTO_DESDE) return;
        var dd = diaDaMudanca(em, 7);
        if (dd.ate <= hoje || dd.dia > ateDia) return;
        var itensE = (e.itens || []).map(function (it) { return "• " + String(it.title || it.path || "Camisa").slice(0, 70) + (it.size ? " (" + it.size + ")" : "") + (it.qty > 1 ? " x" + it.qty : ""); }).slice(0, 8).join("\n");
        var base = { nome: e.nome || "", num: num, n: e.numero || "", oque: k === "novo" ? itensE : "", rastreio: e.rastreio || "", empresa: "Azul Marinho Sports" };
        var tp = "sp_" + k;
        itens.push(Object.assign({}, base, { id: "a|sp:" + e.id + "|" + tp, tipo: tp, dia: dd.dia, quando: dd.dia + "T" + de, ate: dd.ate + "T00:00",
            ref: "sp:" + e.id, texto: textoJarvis(tp, base, null), semNumero: false }));
    });
    /* 🔔 Pós-venda: 1 semana, 1 mês e 3 meses depois da entrega (a mesma conta da agenda, lib/agenda.js lerDatasSports),
       só de entregas a partir de agora. Enviado: fica marcado na encomenda (posVenda), como o botão da loja. */
    var PV = [{ k: "semana", d: 7 }, { k: "mes", d: 30 }, { k: "tres", d: 90 }];
    Object.keys(porCli).forEach(function (num) {
        var l = porCli[num];
        var conc = l.filter(function (e) { return e.status === "entregue" && !(e.parcelas || []).length && (((e.etapas || {}).entregue || {}).em || "") >= AUTO_DESDE; })
            .sort(function (a, b) { return String(b.etapas.entregue.em) < String(a.etapas.entregue.em) ? -1 : 1; });
        if (!conc.length) return;
        var u = conc[0];
        if (l.some(function (x) { return x !== u && x.status !== "entregue" && x.status !== "cancelado" && String(x.em || "") > String(u.em || ""); })) return;   // comprou de novo: pausa
        var feitos = u.posVenda || {}, p = PV.filter(function (x) { return !feitos[x.k]; })[0];
        if (!p) return;
        var entD = new Date(Date.parse(u.etapas.entregue.em) - 3 * 3600000).toISOString().slice(0, 10);
        var dia = diaDeMandar(somaDias(entD, p.d), 1, dias); if (dia < hoje) dia = diaDeMandar(hoje, 1, dias);
        var ate = somaDias(dia, 14);
        if (dia > ateDia || ate <= hoje) return;
        var base = { nome: u.nome || "", num: num, n: u.numero || "", pv: p.k, empresa: "Azul Marinho Sports" };
        itens.push(Object.assign({}, base, { id: "a|sp:" + u.id + ":pv_" + p.k + "|sp_pv", tipo: "sp_pv", dia: dia, quando: dia + "T" + de, ate: ate + "T00:00",
            ref: "sp:" + u.id, texto: textoJarvis("sp_pv", base, null), semNumero: false }));
    });

    /* 🎫 Ordem de serviço (Informática, Volt, Vigia): a mensagem da etapa em que o chamado está, se entrou nela depois de AUTO_DESDE.
       "Aberto" e "Em análise" têm a mesma mensagem (Recebemos): vai uma vez só. */
    var desdeMs = Date.parse(AUTO_DESDE);
    for (var j = 0; j < EMP_IDS.length; j++) {
        var empJ = EMP_IDS[j], KJ = chavesAt(empJ);
        var chs = await lerJSON(kv, KJ.CHAMADOS, []) || [];
        if (!Array.isArray(chs) || !chs.length) continue;
        var clsJ = null;
        for (var q = 0; q < chs.length; q++) {
            var c = chs[q];
            if (!c || !c.id || !c.status) continue;
            var ets = Array.isArray(c.etapas) ? c.etapas : [], ult = ets[ets.length - 1];
            if (!ult || ult.s !== c.status || !(+ult.em >= desdeMs)) continue;
            var corpo = corpoOS(c, c.status); if (!corpo) continue;
            if (!clsJ) { clsJ = {}; ((await lerJSON(kv, KJ.CLIENTES, [])) || []).forEach(function (x) { if (x && x.id) clsJ[x.id] = x; }); }
            var cl = clsJ[c.clienteId]; if (!cl) continue;
            var numC = numero(cl.tel) || numero(cl.tel2); if (!numC) continue;
            var dC = diaDaMudanca(new Date(+ult.em).toISOString(), 3);
            if (dC.ate <= hoje || dC.dia > ateDia) continue;
            var grupo = c.status === "analise" ? "aberto" : c.status;
            var baseC = { nome: (cl.tipo === "pj" && cl.contato) ? cl.contato : cl.nome, num: numC, corpo: corpo, empresa: EMPRESAS[empJ].titulo };
            itens.push(Object.assign({}, baseC, { id: "a|at:" + empJ + ":" + c.id + ":" + grupo + "|os", tipo: "os", dia: dC.dia, quando: dC.dia + "T" + de, ate: dC.ate + "T00:00",
                ref: "at:" + empJ + ":" + c.id, texto: textoJarvis("os", baseC, null), semNumero: false, titulo: "Chamado Nº " + n4j(c.num) }));
        }
    }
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
        var estJ = estadoJarvis(await lerJSON(kv, CH_JEST, null));
        pl.forEach(function (x) {
            /* 28/dez/2026: o que o H4 já mandou sai da agenda */
            if (estJ.marcas[x.id]) return;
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
