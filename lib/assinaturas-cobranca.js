/* =========================================================
   💰🤖 Cobrança automática das ASSINATURAS + divulgação de vagas (Farley, 30/dez/2026)

   O que o Farley pediu (resumo):
     • Padrão de cobrança: dia 5 lembra que vence dia 10, dia 10 cobra quem não pagou, dia 15 cobra em atraso.
       Depois disso: tarefa para ele (ou, na Sky e na Sky+, o robô continua no particular: a cada 2 dias e,
       passados mais 10 dias, todo dia). Mensal: todo mês. Anual: só em janeiro (e 02/01 lembra também).
     • Assinatura COM grupo do WhatsApp: os lembretes dos dias 5, 10 e 15 vão NO GRUPO (sem nome de ninguém).
       SEM grupo (ex.: Office 365): vão para cada pessoa, no particular.
     • Anuais: lembretes da renovação (última semana de novembro, 05/12, 10/12 "confirmação até dia 15", 15/12 último dia),
       só para quem ainda não confirmou nem desistiu no rascunho do ano que vem.
     • Resposta do cliente a uma cobrança: a conversa vai para o Painel (Central do WhatsApp, esperando atendimento, o robô
       de IA não responde), vira tarefa na agenda dele e avisa no celular. Ao finalizar a conversa, a Central pergunta se
       conclui a tarefa. Toda segunda: aviso + tarefa das conversas paradas no Painel.
     • Pagamento que cai no banco e bate com UMA pessoa (nome do Pix + valor): o site liga sozinho ao pagamento dela,
       ela sai da cobrança e ele recebe um aviso. Na véspera do vencimento: resumo de quem pagou e de quem não pagou.
     • Divulgação de vagas: posts diferentes a cada N dias no status do WhatsApp (H4 e/ou Bob), com a quantidade de vagas.

   TRAVAS (nada vai para cliente sem ele ligar):
     • Cobrança: chave própria cob.cfg.modo (não mexe no modo do H4, que segue com os outros avisos):
       🧪 "teste" (aprovado por ele em 30/12/2026): todas as assinaturas, UMA mensagem de exemplo por assinatura e passo,
       SÓ para o número do Farley (NUMERO_FARLEY), sem tarefa e sem gastar a mensagem de verdade;
       ✅ "ligado" (pede LIGAR): de verdade, só nas assinaturas com "🤖 O robô cobra" ligado (ou a pessoa marcada as.h4cob);
       ⏸️ "desligado": nada.
     • Divulgação: chave própria (cfg.div.ligado, pede LIGAR) + a assinatura com divulgação ligada. Começa DESLIGADA.
     • Só no horário do H4 (zap:jarvis:config dias/de/ate). No máximo POR_VEZ mensagens a cada rodada.
     • Envio direto pelo Evolution (lib/zap-central.js enviarEvo), do número do robô: individual pelo H4 (empresa);
       grupo pelo robô dono do grupo (💼 H4 ou 🎉 Bob em WhatsApp › ⚙ Gestão › 👥 Grupos). 🚫 Não mexer: não manda.
   Quem roda: /api/bancos-agendado (GitHub, 10h, 12h, 18h e 22h) chama rodarCobAssin depois de puxar os bancos.
   A página /assinaturas/ mostra a prévia (o que sai e quando) em /api/assinaturas-cob.

   ⚠️ Repositório PÚBLICO: nenhum nome, telefone ou valor aqui. Tudo no KV.
   KV "assinaturas:cob" = {
     cfg:  { autoVinc (true), resumo (true), semanal (true), avisoZap (false: avisar também no WhatsApp do Farley pelo H4),
             div: { ligado (false), em } },
     serv: { <sid>: { robo, modo: "auto"|"grupo"|"individual", depois: "auto"|"tarefa"|"continuar", intervalo, diarioApos,
                      dia, renov, div: { ligado, robos: ["h4"|"bob"], cada } } },
     est:  { marcas: { id: ms }, log: [...], resp: { <ddd|8 dígitos>: { sid, serv, nome, em, tarefa } }, tarefas: { chave: id },
             autov: [...], autovDesde, resumo: { chave: ms }, semanal: "AAAA-MM-DD", div: { sid: { dia, i } } } }
   ========================================================= */

import { pausado } from "./pausa-geral.js";
import { bloqueioExcecoes } from "./zap-excecoes.js";
import { lerDados as lerAssin, gravarDados as gravarAssin } from "./assinaturas.js";
import { anoAssin, faltaAssinatura, slug as slugCx, lerCaixa, gravarCaixa } from "./caixa.js";
import { lerFin, gravarFin } from "./fin-config.js";
import { catsAssin, sincronizarTudo, registrarPag, faltaAno } from "./assinaturas-fin.js";
import { lerV, cobertura } from "./vinculo.js";
import { CH_JCFG, configJarvis } from "./zap-jarvis.js";
import { lerJSON } from "./zap.js";
import { lerGrupos, donoDe, instDoRobo } from "./zap-grupos.js";
import { lerCfg, enviarEvo, banco } from "./zap-central.js";
import { lerDados as lerAgenda, gravar, CH_DADOS, limparTarefa, novoId } from "./agenda.js";
import { proximoLivre } from "./retorno-agenda.js";
import { avisar } from "./avisos.js";

export var CH_COB = "assinaturas:cob";
export var NUMERO_FARLEY = "5531999646857";
var POR_VEZ = 10, DIA_MS = 86400000, RESP_DIAS = 10, MAX_CONTINUA = 60;
var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/* ---------- utilidades ---------- */
function r2(v) { return Math.round((+v || 0) * 100) / 100; }
function reais(v) { return "R$ " + r2(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function d2(n) { return String(n).padStart(2, "0"); }
function dm(d) { return d ? d.slice(8, 10) + "/" + d.slice(5, 7) : ""; }
export function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
export function somaDias(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * DIA_MS).toISOString().slice(0, 10); }
function difDias(a, b) { return Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / DIA_MS); }
function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function primeiro(n) { var s = String(n || "").trim().split(/[\s(]/)[0]; return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
function hash(t) { var h = 0; t = String(t || ""); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return Math.abs(h).toString(36); }
/* número com 55 na frente */
export function num55(t) { var n = String(t || "").replace(/\D/g, ""); if (!n) return ""; if (n.length <= 11) n = "55" + n; return n.length >= 12 && n.length <= 13 ? n : ""; }
/* chave do número (DDD + 8 últimos): com e sem o 9 dá a mesma */
export function chaveNum(t) { var n = String(t || "").replace(/\D/g, ""); if (n.indexOf("55") === 0 && n.length >= 12) n = n.slice(2); return n.length >= 10 ? n.slice(0, 2) + "|" + n.slice(-8) : ""; }
function telPessoa(as, nome) {
    var k = norm(nome).trim(), p = (as && as.pessoas) || {};
    var n = Object.keys(p).filter(function (x) { return norm(x).trim() === k; })[0];
    return n && p[n].tel ? p[n].tel : "";
}

/* ---------- KV ---------- */
export async function lerCob(env) {
    var c = await lerJSON(env.DADOS, CH_COB, null) || {};
    c.cfg = c.cfg && typeof c.cfg === "object" ? c.cfg : {};
    c.cfg.div = c.cfg.div && typeof c.cfg.div === "object" ? c.cfg.div : { ligado: false, em: "" };
    /* 🧪 30/dez/2026 01:13 BRT o Farley aprovou ligar em teste ("posso ligar em Teste (só para o seu número)? pode") */
    if (c.cfg.modo !== "desligado" && c.cfg.modo !== "teste" && c.cfg.modo !== "ligado") { c.cfg.modo = "teste"; c.cfg.modoEm = c.cfg.modoEm || "30/12/2026 01:13"; }
    c.serv = c.serv && typeof c.serv === "object" ? c.serv : {};
    var e = c.est = c.est && typeof c.est === "object" ? c.est : {};
    ["marcas", "resp", "tarefas", "resumo", "div"].forEach(function (k) { if (!e[k] || typeof e[k] !== "object" || Array.isArray(e[k])) e[k] = {}; });
    ["log", "autov"].forEach(function (k) { if (!Array.isArray(e[k])) e[k] = []; });
    return c;
}
export async function gravarCob(env, c) {
    var e = c.est, lim = Date.now() - 150 * DIA_MS;
    Object.keys(e.marcas).forEach(function (k) { if (e.marcas[k] < lim) delete e.marcas[k]; });
    Object.keys(e.resumo).forEach(function (k) { if (e.resumo[k] < lim) delete e.resumo[k]; });
    Object.keys(e.resp).forEach(function (k) { if ((e.resp[k].em || 0) < Date.now() - 40 * DIA_MS) delete e.resp[k]; });
    e.log = e.log.slice(-200); e.autov = e.autov.slice(-100);
    await env.DADOS.put(CH_COB, JSON.stringify(c));
}

/* ---------- configuração de uma assinatura (com os padrões) ---------- */
var DEPOIS_OK = ["tarefa", "continuar", "ambos"];
export function continuaDepois(cs) { return cs.depois === "continuar" || cs.depois === "ambos"; }
export function tarefaDepois(cs) { return cs.depois === "tarefa" || cs.depois === "ambos"; }
export function temGrupo(s) { return !!(s && s.zap && /^[\d-]{6,60}@g\.us$/.test(String(s.zap.grupo || ""))); }
export function cfgServ(s, c) {
    c = c || {};
    var ehSky = /sky/.test(norm((s && s.nome) + " " + (s && s.id)));
    var n = function (v, a, b, p) { v = Math.floor(Number(v)); return v >= a && v <= b ? v : p; };
    var div = c.div && typeof c.div === "object" ? c.div : {};
    return {
        robo: c.robo === true,
        modoEsc: c.modo === "grupo" || c.modo === "individual" ? c.modo : "auto",
        modo: c.modo === "grupo" || c.modo === "individual" ? c.modo : (temGrupo(s) ? "grupo" : "individual"),
        /* 02/jan/2027 (Farley, 30/12: "além de 2 em 2 dias cobrando por pessoa, depois do dia 15... manda pra mim também uma
           tarefa"): "ambos" = o H4 continua no particular E vira tarefa para ele acompanhar (padrão de todas) */
        depoisEsc: DEPOIS_OK.indexOf(c.depois) >= 0 ? c.depois : "auto",
        depois: DEPOIS_OK.indexOf(c.depois) >= 0 ? c.depois : "ambos",
        intervalo: n(c.intervalo, 1, 7, 2),
        diarioApos: n(c.diarioApos, 1, 45, 10),
        dia: n(c.dia, 1, 28, 10),
        renov: c.renov !== false,
        div: { ligado: div.ligado === true, robos: (Array.isArray(div.robos) ? div.robos : ["h4"]).filter(function (r) { return r === "h4" || r === "bob"; }), cada: n(div.cada, 1, 31, 2) }
    };
}
export function limparCfgServ(c) {
    c = c || {};
    var o = cfgServ({}, c);
    return { robo: o.robo, modo: o.modoEsc, depois: o.depoisEsc, intervalo: o.intervalo, diarioApos: o.diarioApos, dia: o.dia, renov: o.renov,
        div: { ligado: o.div.ligado, robos: o.div.robos.length ? o.div.robos : ["h4"], cada: o.div.cada } };
}

/* ---------- textos ---------- */
function pixTxt(as) { var p = as && as.pix; return p && p.chave ? "\n\n💠 Pix: " + linha(p.chave, 80) + (p.nome ? " (" + linha(p.nome, 60) + ")" : "") : ""; }
function nomeS(s) { return (s.icone ? s.icone + " " : "") + s.nome; }
/* ✏️ textos que ele escreveu (ou pediu à IA) para cada passo, no grupo e no particular: cob.cfg.textos[tipo][grupo|pessoa]
   Marcas: {nome} {servico} {valor} {venc} {pix} {ano}. Sem texto dele, vale o padrão. */
export var MARCAS_TXT = ["{nome}", "{servico}", "{valor}", "{venc}", "{pix}", "{ano}"];
export function textoCobCfg(tipo, x, as, textos) {
    var t = textos && textos[tipo] && textos[tipo][x.grupo ? "grupo" : "pessoa"];
    if (!t) return textoCob(tipo, x, as);
    var p = as && as.pix;
    return String(t).split("{nome}").join(primeiro(x.nome) || "").split("{servico}").join(nomeS(x.s)).split("{valor}").join(x.v ? reais(x.v) : "")
        .split("{venc}").join(dm(x.venc)).split("{ano}").join(String(x.anoNovo || "")).split("{pix}").join(p && p.chave ? "💠 Pix: " + linha(p.chave, 80) + (p.nome ? " (" + linha(p.nome, 60) + ")" : "") : "").trim();
}
export function limparTextos(o) {
    var r = {}; o = o && typeof o === "object" ? o : {};
    Object.keys(NOME_TIPO).forEach(function (k) { var v = o[k] || {}, g = String(v.grupo || "").replace(/\r/g, "").trim().slice(0, 900), pe = String(v.pessoa || "").replace(/\r/g, "").trim().slice(0, 900);
        if (g || pe) r[k] = { grupo: g, pessoa: pe }; });
    return r;
}
/* os textos padrão com as marcas, para ele ver e mudar */
export function textosPadrao() {
    var r = {}, as = { pix: { chave: "PIXCHAVE" } }, s = { nome: "{servico}" };
    Object.keys(NOME_TIPO).forEach(function (k) {
        r[k] = {};
        [true, false].forEach(function (g) {
            [false, true].forEach(function (an) {
                var t = textoCob(k, { s: s, nome: "{nome}", v: 12345.67, venc: "2099-12-31", anual: an, grupo: g, anoNovo: "{ano}", id: "x" }, as);
                t = t.split("R$ 12.345,67").join("{valor}").split("31/12").join("{venc}").split("💠 Pix: PIXCHAVE").join("{pix}");
                if (!an || !r[k][g ? "grupo" : "pessoa"]) r[k][g ? "grupo" : "pessoa"] = t;
            });
        });
    });
    return r;
}
export function textoCob(tipo, x, as) {
    var s = x.s, nm = primeiro(x.nome), v = x.v ? " (" + reais(x.v) + ")" : "", venc = dm(x.venc), per = x.anual ? "a anuidade" : "a mensalidade";
    var pix = pixTxt(as), i = parseInt(hash(x.id || tipo), 36) % 2;
    if (x.grupo) {
        if (tipo === "lembrete2" || tipo === "lembrete") return ["Oi, pessoal! 👋 Passando para lembrar que " + per + " do " + nomeS(s) + " vence dia " + venc + ".", "Bom dia, grupo! 🔔 Lembrete: " + per + " do " + nomeS(s) + " vence no dia " + venc + "."][i] + pix + "\n\nQuem já pagou, obrigado! 💙";
        /* 02/jan/2027 (Farley, 31/12): dia 10 é o dia do vencimento, a pessoa ainda está em dia (só aviso); o "não
           identificamos o pagamento" é a do dia 15, um pouco mais firme */
        if (tipo === "vencimento") return "Oi, pessoal! 📅 Hoje (" + venc + ") é o dia do vencimento d" + per.slice(0, 1) + " " + per.slice(2) + " do " + nomeS(s) + "." + pix + "\n\nQuem já pagou, obrigado! 💙";
        if (tipo === "atraso") return "Oi, pessoal! ⚠️ Ainda não identificamos todos os pagamentos d" + per.slice(0, 1) + " " + per.slice(2) + " do " + nomeS(s) + ", que venceu dia " + venc + ". Quem ainda não pagou, por favor regularize hoje para não perder o acesso." + pix + "\n\nQuem já pagou, obrigado e pode desconsiderar! 💙";
        if (tipo === "ren1") return "Oi, pessoal! 📆 O " + nomeS(s) + " renova em janeiro. Quem vai continuar em " + x.anoNovo + "? Me respondam aqui ou no particular. 💙";
        if (tipo === "ren2") return "Oi, pessoal! ✅ Preciso confirmar quem continua no " + nomeS(s) + " em " + x.anoNovo + ". Quem ainda não respondeu, me fala por favor!";
        if (tipo === "ren3") return "Oi, pessoal! ⏳ A confirmação para continuar no " + nomeS(s) + " em " + x.anoNovo + " vai até dia 15/12. Depois disso as vagas abertas vão para quem está esperando.";
        if (tipo === "ren4") return "Oi, pessoal! 🚨 Hoje (15/12) é o último dia para confirmar quem continua no " + nomeS(s) + " em " + x.anoNovo + ". Quem não confirmar, a vaga fica livre.";
    }
    var oi = nm ? "Oi, " + nm + "! " : "Oi! ";
    if (tipo === "lembrete2" || tipo === "lembrete") return [oi + "🔔 Passando para lembrar que " + per + " do " + nomeS(s) + v + " vence dia " + venc + ".", oi + "Tudo bem? Só um lembrete: " + per + " do " + nomeS(s) + v + " vence no dia " + venc + "."][i] + pix + "\n\nSe já pagou, pode desconsiderar. Obrigado! 💙";
    if (tipo === "vencimento") return oi + "📅 Hoje (" + venc + ") é o dia do vencimento d" + per.slice(0, 1) + " " + per.slice(2) + " do " + nomeS(s) + v + "." + pix + "\n\nSe já pagou, obrigado e pode desconsiderar! 💙";
    if (tipo === "atraso") return oi + "⚠️ Não identificamos o pagamento d" + per.slice(0, 1) + " " + per.slice(2) + " do " + nomeS(s) + v + ", que venceu dia " + venc + ". Consegue regularizar hoje para não perder o acesso?" + pix + "\n\nSe já pagou, me manda o comprovante, por favor. Obrigado!";
    if (tipo === "continua") return oi + "⚠️ " + (x.anual ? "A anuidade" : "A mensalidade") + " do " + nomeS(s) + v + " venceu dia " + venc + " e ainda está em aberto. Consegue regularizar hoje para não perder o acesso?" + pix + "\n\nSe já pagou, me manda o comprovante. Obrigado!";
    if (tipo === "ren1") return oi + "📆 O " + nomeS(s) + " renova em janeiro. Você vai continuar em " + x.anoNovo + "? 💙";
    if (tipo === "ren2") return oi + "✅ Preciso confirmar: você continua no " + nomeS(s) + " em " + x.anoNovo + "?";
    if (tipo === "ren3") return oi + "⏳ A confirmação para continuar no " + nomeS(s) + " em " + x.anoNovo + " vai até dia 15/12. Você continua?";
    if (tipo === "ren4") return oi + "🚨 Hoje (15/12) é o último dia para confirmar se você continua no " + nomeS(s) + " em " + x.anoNovo + ". Me responde, por favor?";
    return "";
}
export var NOME_TIPO = { lembrete2: "🔔 Lembrete (02/01)", lembrete: "🔔 Lembrete (5 dias antes)", vencimento: "📅 Vencimento", atraso: "⚠️ Em atraso", continua: "🔁 Cobrança no particular",
    ren1: "📆 Renovação: vai continuar?", ren2: "✅ Renovação: confirmar", ren3: "⏳ Renovação: até dia 15", ren4: "🚨 Renovação: último dia" };

/* ---------- 🗓️ o plano (função pura: dá para testar com dados de exemplo) ----------
   Devolve { itens: [ { id, tipo, alvo: "grupo"|"pessoa", sid, s, nome, tel, grupo, dia, venc, v, texto } ],
             tarefas: [ { chave, sid, mid, nome, serv, falta, venc } ], resumos: [ { chave, sid, venc, pagaram, faltam } ] }
   ate = até que dia olhar (para a prévia); só entra o passo cujo dia é <= hoje e o próximo passo ainda não chegou
   (quem pula um dia, como o fim de semana, manda no próximo dia de envio). Na prévia, os passos futuros entram também. */
export function planoCob(as, cob, hoje, opt) {
    opt = opt || {};
    var r = { itens: [], tarefas: [], resumos: [] };
    var ano = opt.ano || anoAssin(as); if (!ano || !(as.anos && as.anos[ano])) return r;
    var y = +hoje.slice(0, 4), mesH = +hoje.slice(5, 7), ate = opt.ate || hoje, h4cob = (as && as.h4cob) || {};
    var serv = (cob && cob.serv) || {}, TX = (cob && cob.cfg && cob.cfg.textos) || {};
    function vale(dia, prox) { return opt.previa ? dia >= hoje && dia <= ate : dia <= hoje && hoje < prox; }
    (as.servicos || []).forEach(function (s) {
        var c = as.anos && as.anos[ano] && as.anos[ano][s.id];
        if (!s || s.ativo === false || !c) return;
        var cs = cfgServ(s, serv[s.id]), ms = (c.membros || []).filter(function (m) { return m && m.nome; });
        var cobre = function (m) { return opt.todos || cs.robo || h4cob[slugCx(m.nome)] === true; };
        var grupoOk = cs.modo === "grupo" && temGrupo(s);
        var gruposFeitos = {};
        /* os ciclos de cobrança da pessoa: anual = janeiro; mensal = o mês atual (e, na prévia, os meses seguintes que cabem
           na janela: em dezembro a prévia já mostra janeiro do ano novo) */
        function ciclos(m) {
            if (m.cobranca !== "mensal") return [{ venc: ano + "-01-" + d2(cs.dia), deve: faltaAssinatura(m, ano), atual: true }];
            var out = [], mIni = +ano === y ? mesH : (+ano > y ? 1 : 0); if (!mIni) return out;
            for (var mi = mIni; mi <= 12; mi++) {
                var v = ano + "-" + d2(mi) + "-" + d2(cs.dia), pago = !!(m.meses || [])[mi - 1];
                if (mi === mIni) out.push({ venc: v, deve: +ano === y ? faltaAssinatura(m, ano) : (pago ? 0 : r2(+m.valor || 0)), atual: true });
                else { if (!opt.previa || somaDias(v, -5) > ate) break; out.push({ venc: v, deve: pago ? 0 : r2(+m.valor || 0) }); }
            }
            return out;
        }
        /* quanto a pessoa deve DESTE ciclo (mensal: o mês do vencimento e os anteriores; anual: o que falta do ano) */
        /* quanto a pessoa deve agora (mensal: os meses até o atual; anual: o que falta do ano) */
        function deveCiclo(m) { return faltaAssinatura(m, ano); }
        var porVenc = {};
        ms.forEach(function (m) { ciclos(m).forEach(function (cc) {
            var venc = cc.venc, deve = cc.deve, anual = m.cobranca !== "mensal";
            (porVenc[venc] = porVenc[venc] || { venc: venc, anual: anual, pagaram: [], faltam: [] })[deve > 0 ? "faltam" : "pagaram"].push(m.nome);
            if (!(deve > 0) || !cobre(m)) return;
            var tel = telPessoa(as, m.nome);
            var passos = [];
            if (anual) passos.push(["lembrete2", somaDias(venc, -8)]);
            passos.push(["lembrete", somaDias(venc, -5)], ["vencimento", venc], ["atraso", somaDias(venc, 5)]);
            var fimAtraso = continuaDepois(cs) ? somaDias(venc, 5 + cs.intervalo) : somaDias(venc, 6);
            passos.forEach(function (p, i) {
                var prox = i < passos.length - 1 ? passos[i + 1][1] : fimAtraso;
                if (!vale(p[1], prox)) return;
                if (grupoOk) {
                    var gk = s.id + "|" + venc + "|" + p[0];
                    if (gruposFeitos[gk]) return; gruposFeitos[gk] = 1;
                    var xg = { id: "g|" + gk, tipo: p[0], alvo: "grupo", sid: s.id, s: s, nome: "", grupo: s.zap.grupo, dia: p[1], venc: venc, anual: anual, v: 0 };
                    xg.texto = textoCobCfg(p[0], Object.assign({ grupo: true }, xg), as, TX); r.itens.push(xg); return;
                }
                var x = { id: "p|" + s.id + "|" + m.id + "|" + venc + "|" + p[0], tipo: p[0], alvo: "pessoa", sid: s.id, s: s, mid: m.id, nome: m.nome, tel: tel, dia: p[1], venc: venc, anual: anual, v: deve };
                x.texto = textoCobCfg(p[0], x, as, TX); r.itens.push(x);
            });
            if (!cc.atual) return;   // meses seguintes (só na prévia): só os lembretes dos dias 5, 10 e 15
            /* mensal com mês antigo em aberto: a cobrança depois do 15 conta do mês mais antigo (não recomeça a cada mês) */
            var vRef = venc;
            if (!anual) { for (var mi0 = 0; mi0 < +venc.slice(5, 7) - 1; mi0++) if (!(m.meses || [])[mi0]) { vRef = ano + "-" + d2(mi0 + 1) + "-" + d2(cs.dia); break; } }
            var dAtraso = somaDias(vRef, 5), nCont = 0;
            if (continuaDepois(cs)) {
                /* 🔁 depois do dia 15, no particular: a cada N dias; passados mais X dias, todo dia (até 60 dias) */
                var dias = [], d = somaDias(dAtraso, cs.intervalo), virada = somaDias(dAtraso, cs.diarioApos);
                while (d <= somaDias(dAtraso, MAX_CONTINUA)) { dias.push(d); d = somaDias(d, d < virada ? cs.intervalo : 1); if (d > virada && dias[dias.length - 1] < virada) d = virada; }
                dias.forEach(function (dd, i) {
                    var prox = dias[i + 1] || somaDias(dd, 1);
                    if (!vale(dd, prox) || (opt.previa && nCont >= 3)) return;
                    nCont++;
                    var x = { id: "p|" + s.id + "|" + m.id + "|" + vRef + "|continua|" + dd, tipo: "continua", alvo: "pessoa", sid: s.id, s: s, mid: m.id, nome: m.nome, tel: tel, dia: dd, venc: vRef, anual: anual, v: deve };
                    x.texto = textoCobCfg("continua", x, as, TX); r.itens.push(x);
                });
            }
            /* 📋 depois do dia 15: tarefa para ele acompanhar (uma por assinatura e vencimento, um passo por pessoa) */
            if (tarefaDepois(cs) && !opt.previa && hoje > dAtraso && difDias(hoje, dAtraso) <= 120) {
                r.tarefas.push({ chave: s.id + "|" + m.id + "|" + vRef, grupo: "G|" + s.id + "|" + vRef, sid: s.id, mid: m.id, nome: m.nome, serv: s.nome, icone: s.icone || "", falta: deve, venc: vRef, anual: anual,
                    continua: continuaDepois(cs), intervalo: cs.intervalo });
            }
        }); });
        /* 🔎 véspera do vencimento: quem pagou e quem não pagou (só aviso, sem tarefa) */
        if (cs.robo) Object.keys(porVenc).forEach(function (v) {
            var pv = porVenc[v], dia = somaDias(v, -1);
            if (opt.previa ? (dia >= hoje && dia <= ate) : dia === hoje) r.resumos.push({ chave: s.id + "|" + v, sid: s.id, serv: s.nome, icone: s.icone || "", venc: v, dia: dia, pagaram: pv.pagaram, faltam: pv.faltam });
            /* 📋 dia 15 (5 dias depois do vencimento): de novo quem pagou e quem não pagou (Farley, 30/12) */
            var d15 = somaDias(v, 5);
            if (opt.previa ? (d15 >= hoje && d15 <= ate) : d15 === hoje) r.resumos.push({ chave: s.id + "|" + v + "|d15", d15: true, sid: s.id, serv: s.nome, icone: s.icone || "", venc: v, dia: d15, pagaram: pv.pagaram, faltam: pv.faltam });
        });
        /* 📆 renovação anual: novembro/dezembro, para quem ainda não confirmou nem desistiu */
        if (cs.robo && cs.renov && +ano === y && ms.some(function (m) { return m.cobranca !== "mensal"; })) {
            var anoNovo = y + 1, ras = (((as.rascunhos || {})[anoNovo] || {}).servs || {})[s.id] || null;
            if (ras && ras.incluir === false) return;
            var resolvido = {};
            ((ras && ras.pessoas) || []).forEach(function (p) { if (p.confirmado || p.desistiu || p.fica === false) resolvido[norm(p.nome).trim()] = 1; });
            var datas = [["ren1", y + "-11-24"], ["ren2", y + "-12-05"], ["ren3", y + "-12-10"], ["ren4", y + "-12-15"]];
            var abertos = ms.filter(function (m) { return m.cobranca !== "mensal" && !resolvido[norm(m.nome).trim()]; });
            if (!abertos.length) return;
            datas.forEach(function (p, i) {
                var prox = i < 3 ? datas[i + 1][1] : y + "-12-16";
                if (!vale(p[1], prox)) return;
                if (grupoOk) {
                    var xg = { id: "g|" + s.id + "|ren" + anoNovo + "|" + p[0], tipo: p[0], alvo: "grupo", sid: s.id, s: s, nome: "", grupo: s.zap.grupo, dia: p[1], venc: "", anoNovo: anoNovo };
                    xg.texto = textoCobCfg(p[0], Object.assign({ grupo: true }, xg), as, TX); r.itens.push(xg); return;
                }
                abertos.forEach(function (m) {
                    var x = { id: "p|" + s.id + "|" + m.id + "|ren" + anoNovo + "|" + p[0], tipo: p[0], alvo: "pessoa", sid: s.id, s: s, mid: m.id, nome: m.nome, tel: telPessoa(as, m.nome), dia: p[1], venc: "", anoNovo: anoNovo };
                    x.texto = textoCobCfg(p[0], x, as, TX); r.itens.push(x);
                });
            });
        }
    });
    r.itens.sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : (a.nome || "").localeCompare(b.nome || ""); });
    return r;
}

/* ---------- 📣 divulgação de vagas ---------- */
var FRASES_DIV = ["Assinatura dividida, preço de verdade 💙", "Pague só a sua parte e aproveite tudo", "Vaga aberta: entra quem chamar primeiro 🚀",
    "Grupo organizado, acesso garantido o ano todo", "Sobrou vaga! Bora dividir? 😉", "Economize dividindo comigo 💸"];
var CORES = ["#0F1F47", "#00ADEF", "#0F766E", "#7C3AED", "#B91C1C", "#C2410C"];
/* 02/jan/2027 (Farley, 30/12: "o 365 ele é contado por e-mail e não por pessoas"): a mesma conta da página (assinaturas/index.html ocupadas/qtdDe):
   Office (sem grupo, por e-mail) conta e-mails; quem tem a conta sozinho ocupa todas; as outras contam pessoas. */
export function porEmailS(s) { return typeof s.porEmail === "boolean" ? s.porEmail : /^(youtube|apple|office)/.test(s.id || ""); }
export function semGrupoS(s) { return typeof s.semGrupo === "boolean" ? s.semGrupo : /^office/.test(s.id || ""); }
export function porLicencaS(s) { return semGrupoS(s) && porEmailS(s); }
function qtdDeS(m, c, s) {
    if (m.emails > 0) return Math.floor(m.emails);
    if (Array.isArray(m.acessos) && m.acessos.length) return m.acessos.length;
    var x = /(\d+)\s*e-?mails?/i.exec(m.obs || ""); if (x) return Math.max(1, Number(x[1]));
    if (c && (c.membros || []).length === 1) return Math.max(1, +s.vagas || 1);
    return 1;
}
export function ocupadasDe(as, s) {
    var ano = anoAssin(as), c = ano && as.anos[ano] && as.anos[ano][s.id]; if (!c) return 0;
    var ms = (c.membros || []).filter(function (m) { return m && m.nome; });
    /* Office com mais de uma pessoa: a conta tem um dono, que fica com 1 e-mail dele */
    return porLicencaS(s) ? ms.reduce(function (t, m) { return t + qtdDeS(m, c, s); }, 0) + (ms.length > 1 ? 1 : 0) : ms.length;
}
export function vagasDe(as, s) {
    if (!(+s.vagas > 0) || s.ativo === false || (s.pg && s.pg.forma === "incluida")) return 0;
    return Math.max(0, (+s.vagas || 0) - ocupadasDe(as, s));
}
export function textoDiv(as, s, vagas, i) {
    var fr = (as.frases || {})[s.id], lista = (fr ? [fr] : []).concat(FRASES_DIV), f = lista[i % lista.length];
    var ano = anoAssin(as), c = ano && as.anos[ano] && as.anos[ano][s.id], ms = c ? c.membros || [] : [];
    var mens = s.cobranca === "mensal", vals = ms.map(function (m) { return +m.valor || 0; }).filter(Boolean).sort(function (a, b) { return a - b; });
    var preco = vals.length ? vals[Math.floor(vals.length / 2)] : 0;
    return "📣 VAGA ABERTA: " + nomeS(s) + "\n\n" + f + "\n\n🎟️ " + vagas + (vagas > 1 ? " vagas disponíveis" : " vaga disponível") +
        (preco ? "\n💰 " + reais(preco) + (mens ? " por mês" : " por ano") : "") + "\n\nQuer entrar? Me chama! 😉";
}
export async function postarStatus(cfg, inst, texto, cor) {
    var e = cfg.evo || {};
    if (!e.url || !e.chave) throw new Error("Falta ligar o Evolution em ⚙ Gestão › Conexão.");
    var url = String(e.url).replace(/\/+$/, "") + "/message/sendStatus/" + encodeURIComponent(inst);
    var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", apikey: e.chave },
        body: JSON.stringify({ type: "text", content: texto, backgroundColor: cor || "#0F1F47", font: 1, allContacts: true }) });
    if (!r.ok) { var t = ""; try { t = (await r.text()).slice(0, 160); } catch (x) {} throw new Error("O Evolution não aceitou o status (" + r.status + ")" + (t ? ": " + t : "")); }
    return true;
}

/* ---------- 🔔 aviso para o Farley (celular; e WhatsApp, se ele ligou) ---------- */
export async function avisarFarley(env, cob, titulo, msg, zapCfg) {
    var res = { push: false, zap: false };
    try { var a = await avisar(env, "cobAssin", { title: titulo, message: String(msg || "").slice(0, 400), tags: ["moneybag"], priority: 3, click: "https://azulmarinhoinfo.com.br/assinaturas/" }); res.push = !!(a && a.ok); } catch (e) {}
    if (cob && cob.cfg && cob.cfg.avisoZap === true) {
        try { var cfg = zapCfg || await lerCfg(env), ih = instDoRobo(cfg, "h4"); if (ih) { await enviarEvo(cfg, ih.inst, NUMERO_FARLEY, "🤖 " + titulo + "\n\n" + msg); res.zap = true; } } catch (e) {}
    }
    return res;
}

/* ---------- 📋 tarefas na agenda (grupo 📺 Assinaturas › Cobranças) ---------- */
function listaAssin(dados) {
    var ch = function (x) { return norm(x).trim(); };
    var l = dados.listas.filter(function (x) { return ch(x.nome) === "assinaturas"; })[0];
    if (!l) { l = { id: "assinaturas", nome: "Assinaturas", icone: "📺", cor: "#0F766E", subs: [], criadoPor: "admin" }; if (dados.listas.some(function (x) { return x.id === l.id; })) l.id = novoId(); dados.listas.push(l); }
    if (!Array.isArray(l.subs)) l.subs = [];
    var sb = l.subs.filter(function (x) { return /^cobrancas?$/.test(ch(x.nome)); })[0];
    if (!sb) { sb = { id: novoId(), nome: "Cobranças" }; l.subs.push(sb); }
    return { l: l, sb: sb };
}
export function oidResp(numero) { return ("rsp" + hash(chaveNum(numero))).slice(0, 40); }
export async function criarTarefa(env, dados, o) {
    var ls = listaAssin(dados), slot = null;
    if (!o.semHorario) { try { slot = await proximoLivre(env, dados); } catch (e) {} }
    var t = limparTarefa({ t: o.t, nota: o.nota, lista: ls.l.id, subcat: ls.sb.id, resp: "admin", prio: o.prio || 2,
        ag: slot ? { dia: slot.dia, ini: slot.ini, fim: slot.fim } : null, prazo: slot ? "" : hojeBR(), origem: { tipo: "assinatura", id: o.oid } });
    t.id = novoId(); t.criadoPor = "admin"; t.autor = o.autor || "🤖 Cobrança"; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    return t;
}
export function tarefaAbertaResp(dados, numero) {
    var oid = oidResp(numero);
    return (dados.tarefas || []).filter(function (t) { return t && !t.feito && t.origem && t.origem.tipo === "assinatura" && t.origem.id === oid; })[0] || null;
}

/* ---------- 📡 Tarefa da cobrança da Sky e da Sky+ (Farley, 30/dez/2026: "cria uma tarefa só com os passos... e o robô fique
   encarregado por essas tarefas") ----------
   Uma tarefa por assinatura Sky (ativa no ano), grupo 📺 Assinaturas › Cobranças, repete todo mês com os passos datados
   (ocupam 10 min na agenda às 20h30): dia 5 lembra que vence dia 10, dia 10 cobra quem não pagou, dia 15 avisa do atraso,
   dia 17 começa a cobrança no particular (a cada N dias; passados X dias, todo dia). Os passos seguem a configuração do
   painel 🤖 Cobrança automática da assinatura. O robô marca o passo quando manda a mensagem daquele mês.
   Criada uma vez por assinatura (est.skyT): apagou, não volta. Nada é enviado por esta tarefa. */
export function ehSky(s) { return /sky/.test(norm((s && s.nome) + " " + (s && s.id))); }
function passosSky(s, cs, ano, mes) {
    var b = ano + "-" + d2(mes) + "-", ond = cs.modo === "grupo" ? "no grupo" : "no particular", dd = d2(cs.dia);
    var d5 = somaDias(b + dd, -5), d15 = somaDias(b + dd, 5), d17 = somaDias(d15, cs.intervalo);
    return [
        { k: "lembrete", t: "🤖 Robô lembra " + ond + " que a mensalidade vence dia " + dd, dia: d5 },
        { k: "vencimento", t: "🤖 Robô cobra " + ond + " quem não pagou (vencimento)", dia: b + dd },
        { k: "atraso", t: "🤖 Robô avisa " + ond + " do atraso", dia: d15 },
        { k: "continua", t: cs.depois === "continuar" ? "🤖 Robô cobra no particular quem ainda deve: a cada " + cs.intervalo + " dias e, depois de " + cs.diarioApos + " dias, todo dia" : "📋 Quem ainda deve vira tarefa para você", dia: d17 }
    ];
}
export function sincronizarTarefaSky(dados, as, cob, hoje) {
    var ano = anoAssin(as); if (!ano) return false;
    var mudou = false, y = +hoje.slice(0, 4), m = +hoje.slice(5, 7);
    cob.est.skyT = cob.est.skyT && typeof cob.est.skyT === "object" ? cob.est.skyT : {};
    (as.servicos || []).forEach(function (s) {
        if (!s || s.ativo === false || !ehSky(s) || !(as.anos[ano] && as.anos[ano][s.id])) return;
        if (cob.est.skyT[s.id]) return;
        var oid = ("skycob" + norm(s.id).replace(/[^a-z0-9]/g, "")).slice(0, 40);
        var ja = dados.tarefas.filter(function (t) { return t && t.origem && t.origem.tipo === "assinatura" && t.origem.id === oid; })[0];
        if (ja) { cob.est.skyT[s.id] = ja.id; mudou = true; return; }
        var cs = cfgServ(s, cob.serv[s.id]);
        /* ciclo: este mês, se o passo do dia 15 ainda não passou; senão o mês que vem */
        var cy = y, cm = m;
        if (hoje > somaDias(y + "-" + d2(m) + "-" + d2(cs.dia), 5)) { cm = m + 1; if (cm > 12) { cm = 1; cy++; } }
        var ps = passosSky(s, cs, cy, cm);
        var ls = listaAssin(dados);
        var t = limparTarefa({ t: ("📡 Cobrança " + linha(s.nome, 60) + " (robô)").slice(0, 200), lista: ls.l.id, subcat: ls.sb.id, resp: "admin", prio: 2,
            repete: "mes", prazo: ps[3].dia, tags: [linha(s.nome, 24)],
            nota: "Os passos da cobrança mensal do " + s.nome + ". Quem faz é o robô (painel 🤖 Cobrança automática da assinatura): ele marca cada passo quando manda a mensagem." +
                "\nAnual: só em janeiro. Quem paga sai da cobrança na hora (pagamento que cai no banco liga sozinho)." +
                (cs.robo ? "" : "\n⏸️ A cobrança desta assinatura ainda está desligada: ligue em 🤖 Cobrança automática.") +
                "\nAo concluir, escolha \"Recomeçar\": os passos voltam desmarcados no mês seguinte." +
                "\nAbrir a assinatura: /assinaturas/#servicos/" + s.id,
            sub: ps.map(function (p) { return { t: p.t, dia: p.dia, ini: "20:30", min: 10, f: false }; }),
            origem: { tipo: "assinatura", id: oid } });
        t.id = novoId(); t.criadoPor = "admin"; t.autor = "🤖 Cobrança"; t.criadoEm = Date.now(); t.feito = false;
        dados.tarefas.push(t); cob.est.skyT[s.id] = t.id; mudou = true;
    });
    return mudou;
}
/* o robô mandou: marca o passo daquele mês na tarefa da Sky */
export function marcarPassoSky(dados, cob, it) {
    var tid = cob.est.skyT && cob.est.skyT[it.sid]; if (!tid) return false;
    var t = dados.tarefas.filter(function (x) { return x && x.id === tid && !x.feito; })[0]; if (!t || !Array.isArray(t.sub)) return false;
    var k = it.tipo === "lembrete2" ? "lembrete" : it.tipo, mes = String(it.dia || "").slice(0, 7), mudou = false;
    var idx = { lembrete: 0, vencimento: 1, atraso: 2, continua: 3 }[k]; if (idx == null) return false;
    var p = t.sub[idx]; if (!p || p.f) return false;
    /* o passo é deste ciclo (o dia do passo está no mesmo mês da mensagem, ou a mensagem é dos dias seguintes) */
    if (p.dia && (p.dia.slice(0, 7) === mes || (p.dia <= it.dia && difDias(it.dia, p.dia) <= 10))) { p.f = true; mudou = true; }
    return mudou;
}

/* ---------- 💬 cliente respondeu a uma cobrança (chamado por /api/zap/entrada) ----------
   Devolve { fila } se a conversa deve ir para o Painel (aí o robô de IA não responde). */
export async function respostaDeCobranca(env, db, conv, nome, texto) {
    if (!conv || !conv.numero || /@g\.us$/.test(conv.numero)) return null;
    var k = chaveNum(conv.numero); if (!k) return null;
    var cob = await lerJSON(env.DADOS, CH_COB, null);
    var x = cob && cob.est && cob.est.resp && cob.est.resp[k];
    if (!x || Date.now() - (x.em || 0) > RESP_DIAS * DIA_MS) return null;
    cob = await lerCob(env); x = cob.est.resp[k];
    var cfg = await lerCfg(env), filas = cfg.filas || [];
    var f = filas.filter(function (q) { return /assin/i.test(q.id + " " + q.nome); })[0] || filas.filter(function (q) { return q.id === "geral"; })[0] || filas[0];
    var fila = f ? f.id : "geral", agora = Date.now();
    if (conv.status !== "humano" && conv.status !== "aguardando") {
        try {
            await db.prepare("UPDATE conversas SET status = 'aguardando', fila = ?2, aguardando_desde = ?3, atualizada = ?3 WHERE id = ?1").bind(conv.id, fila, agora).run();
            await db.prepare("UPDATE conversas SET resumo = ?2 WHERE id = ?1 AND (resumo = '' OR resumo IS NULL)").bind(conv.id, "💰 Respondeu à cobrança: " + linha(x.serv, 60)).run();
        } catch (e) {}
        conv.status = "aguardando";
    }
    /* tarefa (uma por conversa aberta) + aviso */
    var dados = await lerAgenda(env), t = tarefaAbertaResp(dados, conv.numero), nova = false;
    if (!t) {
        t = await criarTarefa(env, dados, { oid: oidResp(conv.numero), prio: 1, semHorario: true,
            t: "💬 Responder " + linha(nome || x.nome, 50) + " (cobrança " + linha(x.serv, 50) + ")",
            nota: linha(nome || x.nome, 60) + " respondeu à cobrança do " + linha(x.serv, 60) + ":\n“" + linha(texto, 300) + "”\n\nResponda no Painel: /whatsapp/\nAo finalizar a conversa lá, a Central pergunta se conclui esta tarefa." });
        await gravar(env, CH_DADOS, dados); nova = true;
    }
    x.tarefa = t.id; x.respEm = agora; await gravarCob(env, cob);
    if (nova) await avisarFarley(env, cob, "💬 " + linha(nome || x.nome, 50) + " respondeu à cobrança", linha(x.serv, 60) + ": " + linha(texto, 160) + "\nEstá no Painel do WhatsApp esperando você.", cfg);
    return { fila: fila, tarefa: t.id };
}

/* ---------- 🔗 vínculo automático: pagamento do banco ↔ pessoa da assinatura ---------- */
function partesNome(n) { return norm(n).replace(/[^a-z\s]/g, " ").split(/\s+/).filter(function (p) { return p.length >= 3 && ["dos", "das", "de", "da", "do"].indexOf(p) < 0; }); }
/* candidatos (função pura): para cada entrada do banco, as pessoas que batem em nome e valor */
export function candidatosVinc(cx, as, desde, cobB) {
    var ano = anoAssin(as); if (!ano) return [];
    var sv = {}, pessoas = [], primeiros = {};
    (as.servicos || []).forEach(function (s) { if (s.ativo !== false) sv[s.id] = s; });
    Object.keys(as.anos[ano] || {}).forEach(function (sid) {
        if (!sv[sid]) return;
        (as.anos[ano][sid].membros || []).forEach(function (m) {
            var f = faltaAssinatura(m, ano); if (!(f > 0) || !m.nome) return;
            var ps = partesNome(m.nome); if (!ps.length) return;
            primeiros[ps[0]] = (primeiros[ps[0]] || 0) + 1;
            pessoas.push({ sid: sid, s: sv[sid], m: m, ps: ps, falta: f });
        });
    });
    /* o mesmo nome em várias assinaturas conta uma vez para "primeiro nome único" */
    var unicos = {}; pessoas.forEach(function (p) { (unicos[p.ps[0]] = unicos[p.ps[0]] || {})[norm(p.m.nome).trim()] = 1; });
    var res = [];
    cx.lanc.forEach(function (l) {
        if (!/^banco:/.test(l.origem || "") || l.tipo === "saida" || l.junto || l.assinPag || l.cinema || l.bco) return;
        if (l.dia < desde || (cobB && cobB.porB && cobB.porB[l.id])) return;
        if (l.cat && !/assin/i.test(String(l.cat))) { /* classificado à mão como outra coisa: deixa */ }
        var t = " " + norm((l.cli || "") + " " + (l.desc || "")).replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ") + " ";
        var cands = [];
        pessoas.forEach(function (p) {
            if (t.indexOf(" " + p.ps[0] + " ") < 0) return;
            var outro = p.ps.slice(1).some(function (x) { return t.indexOf(" " + x + " ") >= 0; });
            if (!outro && Object.keys(unicos[p.ps[0]] || {}).length > 1) return;
            var m = p.m, mensal = m.cobranca === "mensal", meses = null, v = 0;
            if (mensal) {
                var abertos = []; for (var i = 0; i < 12; i++) if (!(m.meses || [])[i]) abertos.push(i);
                var soma = 0;
                for (var k = 0; k < Math.min(3, abertos.length); k++) { soma = r2(soma + (+m.valor || 0)); if (Math.abs(soma - l.v) < 0.01) { meses = abertos.slice(0, k + 1); break; } }
                if (!meses) return;
            } else {
                var fa = faltaAno(m); if (!(Math.abs(l.v - fa) < 0.01 || (Math.abs(l.v - (+m.valor || 0)) < 0.01 && l.v <= fa + 0.009))) return;
                v = l.v;
            }
            cands.push({ sid: p.sid, serv: p.s.nome, mid: m.id, nome: m.nome, meses: meses, v: v, mensal: mensal });
        });
        if (cands.length) res.push({ l: { id: l.id, v: l.v, dia: l.dia, cli: l.cli || "", desc: l.desc || "" }, cands: cands });
    });
    /* só o que é certeza: uma pessoa para o movimento e um movimento para a pessoa */
    var usoP = {}; res.forEach(function (r) { if (r.cands.length === 1) { var k = r.cands[0].sid + "|" + r.cands[0].mid; usoP[k] = (usoP[k] || 0) + 1; } });
    return res.map(function (r) { r.certo = r.cands.length === 1 && usoP[r.cands[0].sid + "|" + r.cands[0].mid] === 1; return r; });
}
export async function autoVincular(env, cob, por) {
    var as = await lerAssin(env); if (!as) return [];
    if (!cob.est.autovDesde) cob.est.autovDesde = hojeBR();
    var cx = await lerCaixa(env), cfg = await lerFin(env), v = await lerV(env), cb = cobertura(v, cx.lanc);
    var lst = candidatosVinc(cx, as, cob.est.autovDesde, cb).filter(function (r) { return r.certo; });
    if (!lst.length) return [];
    var cats = catsAssin(cfg, as.servicos), ano = anoAssin(as), feitos = [];
    lst.forEach(function (r) {
        var c = r.cands[0];
        var x = registrarPag(cx, as, cfg, cats, { ano: ano, sid: c.sid, mid: c.mid, v: c.v || undefined, meses: c.meses || undefined, bco: r.l.id, dia: r.l.dia, forma: "banco" }, por || "🤖 automático");
        if (x && x.ok) feitos.push({ em: Date.now(), dia: r.l.dia, v: x.v, nome: c.nome, serv: c.serv, sid: c.sid, mid: c.mid, lanc: r.l.id, meses: c.meses || null });
    });
    if (!feitos.length) return [];
    var sr = sincronizarTudo(cx, as, cfg, hojeBR(), por || "🤖 automático");
    await gravarCaixa(env, cx);
    if ((cats && cats.mudou) || (sr && sr.cfg)) await gravarFin(env, cfg);
    as.atualizadoEm = Date.now(); await gravarAssin(env, as);
    var rv = (Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1; await env.DADOS.put("assinaturas:rev", String(rv));
    cob.est.autov = cob.est.autov.concat(feitos);
    return feitos;
}

/* ---------- ⏰ horário do H4 ---------- */
export function dentroHorario(cj, agora) {
    var br = new Date((agora || Date.now()) - 3 * 3600000), h = br.toISOString().slice(11, 16), w = br.getUTCDay();
    return (cj.dias || []).indexOf(w) >= 0 && h >= (cj.de || "09:00") && h < (cj.ate || "18:00");
}

/* ---------- 🏃 a rodada (chamada pelo agendador) ---------- */
export async function rodarCobAssin(env, opt) {
    opt = opt || {};
    var kv = env.DADOS, res = { enviados: 0, simulados: 0, erros: 0, tarefas: 0, fechadas: 0, vinculados: 0, resumos: 0, div: 0, motivo: "" };
    if (!opt.forcar) {
        if (await kv.get("assinaturas:cob:trava")) { res.motivo = "rodando"; return res; }
        await kv.put("assinaturas:cob:trava", "1", { expirationTtl: 120 });
    }
    try {
        var cob = await lerCob(env), hoje = opt.hoje || hojeBR(), agora = Date.now();
        var as = await lerAssin(env); if (!as) { res.motivo = "sem assinaturas"; return res; }
        var cj = configJarvis(await lerJSON(kv, CH_JCFG, null));
        var zcfg = null; try { zcfg = await lerCfg(env); } catch (e) {}

        /* 1) 🔗 vínculo automático (não manda nada para ninguém) */
        if (cob.cfg.autoVinc !== false) {
            try {
                var fv = await autoVincular(env, cob, "🤖 automático");
                res.vinculados = fv.length;
                if (fv.length) { as = await lerAssin(env); await avisarFarley(env, cob, "🔗 " + fv.length + (fv.length > 1 ? " pagamentos ligados" : " pagamento ligado") + " sozinho",
                    fv.map(function (x) { return x.nome + " · " + x.serv + " · " + reais(x.v) + " (" + dm(x.dia) + ")"; }).join("\n") + "\nSaiu da cobrança. Se algum não for, ↩ desfaça na assinatura.", zcfg); }
            } catch (e) { cob.est.log.push({ em: agora, erro: "vínculo: " + linha(e.message, 120) }); }
        }

        /* 🧪 modo da cobrança das assinaturas (chave própria, cob.cfg.modo; não depende do modo do H4, que segue mandando os
           outros avisos): "teste" = todas as assinaturas, uma mensagem de exemplo por assinatura e passo, SÓ para o número
           do Farley; "ligado" = de verdade, só nas assinaturas com 🤖 ligado (pede LIGAR); "desligado" = nada. */
        var pausaG = await pausado(env);   /* ⏸️ pausa geral (lib/pausa-geral.js): nada sai */
        var modo = cob.cfg.modo, teste = modo === "teste", cobLigada = (modo === "ligado" || teste) && !pausaG;
        var pl = planoCob(as, cob, hoje, { todos: teste });
        var noHorario = opt.ignorarHorario || dentroHorario(cj, agora);

        /* 2) 💰 mensagens */
        var grupos = null, bloqExc = null, envios = 0, mandados = [];
        for (var i = 0; i < pl.itens.length && envios < POR_VEZ; i++) {
            var it = pl.itens[i];
            var mk = teste ? "t|" + it.sid + "|" + it.tipo + "|" + (it.venc || it.anoNovo || "") : it.id;   // 🧪 o teste não gasta a mensagem de verdade
            if (cob.est.marcas[mk]) continue;
            if (!cobLigada || !noHorario) continue;
            var destino = "", inst = "", erro = "";
            try {
                if (!zcfg) throw new Error("Central do WhatsApp sem conexão.");
                var texto = it.texto;
                if (teste) {
                    var iht = instDoRobo(zcfg, "h4"); if (!iht) throw new Error("falta o número do H4 em 🔌 Conexão");
                    inst = iht.inst; destino = NUMERO_FARLEY;
                    texto = "🧪 TESTE da cobrança das assinaturas · iria para " + (it.alvo === "grupo" ? "o grupo do " + it.s.nome : it.nome + (num55(it.tel) ? "" : " (sem WhatsApp no cadastro)")) + " em " + dm(it.dia) + "\n\n" + texto;
                } else if (it.alvo === "grupo") {
                    if (!grupos) grupos = await lerGrupos(env);
                    var dono = donoDe(grupos, it.grupo);
                    if (dono === "nao") throw new Error("grupo como 🚫 Não mexer em 👥 Grupos");
                    var ig = instDoRobo(zcfg, dono); if (!ig) throw new Error("falta o número do robô em 🔌 Conexão");
                    inst = ig.inst; destino = it.grupo;
                } else {
                    destino = num55(it.tel); if (!destino) throw new Error("sem WhatsApp no cadastro de " + it.nome);
                    if (!bloqExc) bloqExc = await bloqueioExcecoes(env);
                    if (bloqExc(destino)) throw new Error("número de " + it.nome + " está nas 🚫 Exceções do WhatsApp");
                    var ih = instDoRobo(zcfg, "h4"); if (!ih) throw new Error("falta o número do H4 em 🔌 Conexão");
                    inst = ih.inst;
                }
                if (opt.simular) { res.simulados++; continue; }
                await enviarEvo(zcfg, inst, destino, texto);
                envios++; res.enviados++; if (!teste) mandados.push(it);
                cob.est.marcas[mk] = agora;
                cob.est.log.push({ em: agora, id: it.id, tipo: it.tipo, alvo: it.alvo, sid: it.sid, nome: it.nome || "", teste: teste || undefined });
                if (it.alvo === "pessoa" && !teste) { var kn = chaveNum(destino); if (kn) cob.est.resp[kn] = { sid: it.sid, serv: it.s.nome, nome: it.nome, em: agora }; }
            } catch (e) {
                erro = linha(e && e.message || e, 160); res.erros++;
                /* sem número/grupo: anota uma vez por dia (não insiste o dia todo) */
                var kErr = "erro|" + it.id + "|" + hoje;
                if (!cob.est.marcas[kErr]) { cob.est.marcas[kErr] = agora; cob.est.log.push({ em: agora, id: it.id, tipo: it.tipo, sid: it.sid, nome: it.nome || "", erro: erro }); }
            }
        }

        /* 3) 📋 depois do dia 15: tarefa para ele; pagou → a tarefa fecha sozinha */
        var dados = await lerAgenda(env), mudouAg = false, vivas = {};
        /* 📡 tarefa da Sky/Sky+ com os passos (uma vez) e os passos que o robô já mandou */
        if (sincronizarTarefaSky(dados, as, cob, hoje)) mudouAg = true;
        mandados.forEach(function (it) { if (marcarPassoSky(dados, cob, it)) mudouAg = true; });
        /* 02/jan/2027: uma tarefa por assinatura e vencimento ("G|sid|venc"), com um passo por pessoa que ainda deve; quem paga,
           o passo marca sozinho; todos pagaram, a tarefa fecha. Ele pode mudar o dia da tarefa (o H4 segue cobrando, se ligado).
           Tarefas antigas, uma por pessoa (chave "sid|mid|venc"), continuam fechando sozinhas quando a pessoa paga. */
        var porG = {}, vivasP = {};
        pl.tarefas.forEach(function (tf) { vivasP[tf.chave] = 1; (porG[tf.grupo] = porG[tf.grupo] || []).push(tf); });
        var gks = Object.keys(porG);
        for (var j = 0; j < gks.length; j++) {
            var gk = gks[j], lst = porG[gk], t0 = lst[0], oid = ("cob" + hash(gk)).slice(0, 40), tid = cob.est.tarefas[gk];
            var tx = tid && dados.tarefas.filter(function (x) { return x && x.id === tid; })[0];
            var total = lst.reduce(function (q, x) { return r2(q + x.falta); }, 0);
            var titulo = "💰 " + linha(t0.serv, 40) + ": " + lst.length + (lst.length > 1 ? " pessoas não pagaram" : " pessoa não pagou") + " (venceu " + dm(t0.venc) + ")";
            var nota = "O robô já mandou os lembretes dos dias 5, 10 e 15 (" + (t0.anual ? "anuidade" : "mensalidade") + " que venceu " + dm(t0.venc) + ")." +
                (t0.continua ? "\n🔁 O H4 continua cobrando no particular a cada " + t0.intervalo + " dias. Esta tarefa é para você acompanhar junto: mude o dia dela quando quiser conferir de novo." : "\nO robô parou de cobrar. Você decide: cobrar de novo, combinar outra data ou tirar da assinatura.") +
                "\nQuem pagar, o passo marca sozinho; todos pagaram, a tarefa fecha.\nAbrir: /assinaturas/#servicos/" + t0.sid;
            if (tx && !tx.feito) {
                /* atualiza os passos: quem ainda deve fica aberto; quem pagou marca */
                var sub = Array.isArray(tx.sub) ? tx.sub : (tx.sub = []), nomes = {};
                lst.forEach(function (x) { nomes[x.mid] = x; var p = sub.filter(function (q) { return q && q.mid === x.mid; })[0] || sub.filter(function (q) { return q && !q.mid && String(q.t || "").indexOf(linha(x.nome, 60) + " · ") === 0; })[0];
                    if (p && !p.mid) p.mid = x.mid;
                    if (!p) { sub.push({ t: linha(x.nome, 60) + " · " + reais(x.falta), mid: x.mid, f: false }); mudouAg = true; }
                    else { var tt = linha(x.nome, 60) + " · " + reais(x.falta); if (p.t !== tt || p.f) { p.t = tt; p.f = false; mudouAg = true; } } });
                sub.forEach(function (q) { if (q && q.mid && !nomes[q.mid] && !q.f) { q.f = true; q.t = q.t.replace(/ · R\$.*$/, "") + " · ✅ pagou"; mudouAg = true; } });
                if (tx.t !== titulo) { tx.t = titulo; mudouAg = true; }
                continue;
            }
            if (tid && !tx) { delete cob.est.tarefas[gk]; }   // apagada à mão: não volta neste ciclo
            if (cob.est.tarefas[gk]) continue;
            if (modo !== "ligado" || opt.simular) continue;   // só depois que o robô já cobrou de verdade (no teste e na simulação não vira tarefa)
            if ((cob.est.tarefasApagadas || {})[gk]) continue;
            var t = await criarTarefa(env, dados, { oid: oid, t: titulo, nota: nota });
            t.sub = lst.map(function (x) { return { t: linha(x.nome, 60) + " · " + reais(x.falta), mid: x.mid, f: false }; });
            cob.est.tarefas[gk] = t.id; mudouAg = true; res.tarefas++;
            await avisarFarley(env, cob, "💰 " + linha(t0.serv, 40) + ": " + lst.length + (lst.length > 1 ? " pessoas não pagaram" : " pessoa não pagou"),
                lst.map(function (x) { return x.nome + " (" + reais(x.falta) + ")"; }).join(", ") + "\nVenceu " + dm(t0.venc) + ". Virou tarefa na sua agenda." + (t0.continua ? " O H4 continua cobrando no particular." : ""), zcfg);
        }
        Object.keys(cob.est.tarefas).forEach(function (ch) {
            var viva = ch.indexOf("G|") === 0 ? !!porG[ch] : !!vivasP[ch]; if (viva) return;
            var t = dados.tarefas.filter(function (x) { return x && x.id === cob.est.tarefas[ch]; })[0];
            if (t && !t.feito) {
                var vch = ch.split("|")[2] || "", velha = /^\d{4}-\d{2}-\d{2}$/.test(vch) && difDias(hoje, vch) > 120;
                if (!velha) (t.sub || []).forEach(function (q) { if (q && q.mid && !q.f) { q.f = true; q.t = q.t.replace(/ · R\$.*$/, "") + " · ✅ pagou"; } });
                if (ch.indexOf("G|") === 0 && !velha) t.t = String(t.t || "").replace(/: \d+ pessoas? não pag\w+/, ": todos pagaram");
                t.feito = true; t.feitoEm = agora; t.feitoPor = velha ? "🤖 passou de 120 dias" : "🤖 pagou"; mudouAg = true; res.fechadas++;
            }
            if (!t && ch.indexOf("G|") === 0) { cob.est.tarefasApagadas = cob.est.tarefasApagadas || {}; cob.est.tarefasApagadas[ch] = agora; }
            delete cob.est.tarefas[ch];
        });

        /* 4) 🔎 véspera do vencimento: resumo (só aviso) */
        for (var k = 0; k < pl.resumos.length; k++) {
            var rs = pl.resumos[k]; if (cob.cfg.resumo === false || cob.est.resumo[rs.chave]) continue;
            cob.est.resumo[rs.chave] = agora; res.resumos++;
            var pagos = (cob.est.autov || []).filter(function (x) { return x.sid === rs.sid; });
            var pTxt = rs.pagaram.map(function (n) { var a = pagos.filter(function (x) { return x.nome === n; }).pop(); return n + (a ? " (" + dm(a.dia) + ", ligado sozinho)" : ""); });
            await avisarFarley(env, cob, rs.d15 ? "📋 " + linha(rs.serv, 40) + ": dia " + dm(rs.dia) + ", quem pagou o vencimento de " + dm(rs.venc) : "🔎 " + linha(rs.serv, 40) + " vence amanhã (" + dm(rs.venc) + ")",
                "✅ Pagaram: " + (pTxt.join(", ") || "ninguém ainda") + "\n⚠️ Não pagaram: " + (rs.faltam.join(", ") || "ninguém") +
                (rs.faltam.length && modo === "ligado" ? (rs.d15 ? "\nQuem não pagou vira uma tarefa para você acompanhar." : "\nAmanhã o robô lembra do vencimento.") : ""), zcfg);
        }

        /* 5) 🧹 toda segunda: conversas paradas no Painel */
        var w = new Date(agora - 3 * 3600000).getUTCDay();
        if (w === 1 && cob.cfg.semanal !== false && cob.est.semanal !== hoje && !opt.simular) {
            cob.est.semanal = hoje;
            try {
                var db = await banco(env);
                if (db) {
                    var lim = agora - 2 * DIA_MS;
                    var rsx = (await db.prepare("SELECT id, nome, numero, status, atualizada FROM conversas WHERE status IN ('aguardando','humano') AND atualizada < ?1 ORDER BY atualizada LIMIT 50").bind(lim).all()).results || [];
                    if (rsx.length) {
                        var nomes = rsx.slice(0, 10).map(function (c) { return linha(c.nome || c.numero, 40); });
                        await criarTarefa(env, dados, { oid: ("painel" + hoje.replace(/-/g, "")).slice(0, 40), prio: 2,
                            t: "🧹 Finalizar " + rsx.length + (rsx.length > 1 ? " conversas paradas" : " conversa parada") + " no Painel do WhatsApp",
                            nota: "Conversas esperando ou em atendimento há mais de 2 dias:\n" + nomes.join("\n") + (rsx.length > 10 ? "\n… e mais " + (rsx.length - 10) : "") + "\n\nFinalize as que já terminaram: /whatsapp/\nSe a conversa tiver uma tarefa ligada, a Central pergunta se conclui." });
                        mudouAg = true;
                        await avisarFarley(env, cob, "🧹 " + rsx.length + (rsx.length > 1 ? " conversas paradas" : " conversa parada") + " no Painel", nomes.slice(0, 5).join(", ") + (rsx.length > 5 ? "…" : "") + "\nVirou tarefa na sua agenda.", zcfg);
                    }
                }
            } catch (e) { cob.est.log.push({ em: agora, erro: "painel: " + linha(e.message, 120) }); }
        }
        if (mudouAg) await gravar(env, CH_DADOS, dados);

        /* 6) 📣 divulgação de vagas no status (chave própria) */
        if (cob.cfg.div.ligado === true && !pausaG && noHorario && zcfg && !opt.simular) {
            var feitosDiv = 0;
            for (var si = 0; si < (as.servicos || []).length && feitosDiv < 2; si++) {
                var s = as.servicos[si]; if (!s || s.ativo === false) continue;
                var cs = cfgServ(s, cob.serv[s.id]); if (!cs.div.ligado) continue;
                var vg = vagasDe(as, s); if (!(vg > 0)) continue;
                var ed = cob.est.div[s.id] || { dia: "", i: 0 };
                if (ed.dia && difDias(hoje, ed.dia) < cs.div.cada) continue;
                var txt = textoDiv(as, s, vg, ed.i || 0), ok = false;
                for (var ri = 0; ri < cs.div.robos.length; ri++) {
                    try { var ir = instDoRobo(zcfg, cs.div.robos[ri]); if (ir) { await postarStatus(zcfg, ir.inst, txt, CORES[(ed.i || 0) % CORES.length]); ok = true; } }
                    catch (e) { cob.est.log.push({ em: agora, sid: s.id, tipo: "div", erro: linha(e.message, 160) }); }
                }
                if (ok) { cob.est.div[s.id] = { dia: hoje, i: (ed.i || 0) + 1 }; res.div++; feitosDiv++; cob.est.log.push({ em: agora, sid: s.id, tipo: "div", robos: cs.div.robos.join(",") }); }
            }
        }
        cob.est.ultima = agora; cob.est.res = res;
        await gravarCob(env, cob);
        return res;
    } finally {
        if (!opt.forcar) { try { await kv.delete("assinaturas:cob:trava"); } catch (e) {} }
    }
}

/* ---------- para a página: prévia dos próximos dias ---------- */
export function previa(as, cob, hoje, dias) {
    var pl = planoCob(as, cob, hoje, { previa: true, ate: somaDias(hoje, dias || 45), todos: !!(cob && cob.cfg && cob.cfg.modo === "teste") });
    var marcas = (cob && cob.est && cob.est.marcas) || {};
    return {
        itens: pl.itens.slice(0, 300).map(function (x) { return { id: x.id, tipo: x.tipo, nomeTipo: NOME_TIPO[x.tipo] || x.tipo, alvo: x.alvo, sid: x.sid, nome: x.nome || "", semNumero: x.alvo === "pessoa" && !num55(x.tel), dia: x.dia, venc: x.venc, v: x.v || 0, texto: x.texto, feito: !!marcas[x.id] }; }),
        resumos: pl.resumos.map(function (r) { return { sid: r.sid, dia: r.dia, venc: r.venc, pagaram: r.pagaram.length, faltam: r.faltam.length }; })
    };
}
export { MESES };
