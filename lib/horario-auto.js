/* =========================================================
   🕒 HORÁRIO VAGO PARA TUDO QUE FICARIA "DIA TODO" (Farley, 29/dez/2026)
   "esses itens reservados na agenda não ficariam como o dia todo, e sim pegariam horários da agenda para ser ocupados"
   "Já corrige para qualquer outro item que tiver registrado assim ... azul marinho, informática, Volt, vigia, eventos, esporte"

   A mesma regra das tarefas de encomenda da Sports (lib/sports.js horarioVago, 28/dez/2026):
   - primeiro horário vago a partir do dia do item, fora dos ⏰ horários reservados (Futurotec, dormir, missa)
     e sem cair em cima de outra coisa da agenda dele;
   - de segunda a sexta só depois das 20h (20:00 ou 21:00); sem vaga, vai para o dia seguinte;
   - põe uma vez só (marca agAuto/auto); se ele mudar depois, o site não mexe de novo.
   Vale para o que é do Farley (ou dos dois): tarefas sem horário (com prazo ou na agenda sem hora), passos com dia
   sem hora, 🔔 pós-venda e 💸 parcelas da Sports, tarefas dos 🎉 eventos e atendimentos (Informática, Volt, Vigia).
   Não mexe: tarefas que repetem, o que já passou, o que é dos robôs (H4/Bob) ou de outra pessoa,
   vencimentos do Financeiro (são datas de vencimento).
   Antes da primeira mudança guarda uma cópia de tudo em "backup:agenda:antes-horario-auto" (uma vez só).
   ========================================================= */

import { ler, gravar, hojeBrasilia, itensDasTarefas, itensExternos, CH_CONFIG, CH_EXT_AJ, CH_SPORTS, RESERVAS_PADRAO } from "./agenda.js";
import { horariosLivres } from "./pedidos.js";
import { EMP_IDS, chaves } from "./atendimentos.js";

var DIA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
var CH_VEZ = "agenda:horaauto:em", BACKUP = "backup:agenda:antes-horario-auto";

function somaD(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
function semana(d) { var w = new Date(d + "T12:00:00Z").getUTCDay(); return w >= 1 && w <= 5; }
function hm(m) { m = Math.min(m, 1439); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
function mais(ini, min) { return hm(+ini.slice(0, 2) * 60 + +ini.slice(3) + min); }
function doFarley(r) { return !r || r === "admin" || r === "ambos"; }

/* Devolve true se mudou alguma tarefa em dados (quem chamou grava); o resto (eventos, atendimentos, Sports) grava aqui. */
export async function horariosAuto(env, dados, forcar) {
    if (!env || !env.DADOS || !dados || !Array.isArray(dados.tarefas)) return false;
    var agoraMs = Date.now();
    if (!forcar) {
        var ult = +(await env.DADOS.get(CH_VEZ) || 0);
        if (agoraMs - ult < 20000) return false;
    }
    await env.DADOS.put(CH_VEZ, String(agoraMs));
    var hoje = hojeBrasilia(), ate = somaD(hoje, 40);
    var a = new Date(agoraMs - 3 * 3600000), agoraMin = a.getUTCHours() * 60 + a.getUTCMinutes();

    /* ---- o que está sem horário ---- */
    var cand = [];
    dados.tarefas.forEach(function (t) {
        if (!t || t.feito || t.naoFez || !doFarley(t.resp)) return;
        if (!t.repete && !t.agAuto && !(t.origem && t.origem.tipo === "reserva")) {
            if (t.ag && DIA.test(t.ag.dia || "") && !t.ag.ini && t.ag.dia >= hoje) cand.push({ k: "tarefa", t: t, dia: t.ag.dia, dur: 30 });
            else if (!t.ag && DIA.test(t.prazo || "") && t.prazo >= hoje) cand.push({ k: "tarefa", t: t, dia: t.prazo, dur: 30, hora: HORA.test(t.prazoHora || "") ? t.prazoHora : "" });
        }
        (t.sub || []).forEach(function (s) {
            if (s && !s.f && !s.agAuto && DIA.test(s.dia || "") && !s.ini && s.dia >= hoje) cand.push({ k: "passo", t: t, s: s, dia: s.dia, dur: s.min > 0 && s.min <= 120 ? s.min : 30 });
        });
    });
    /* 👕 Sports: pós-venda e parcelas (ficam em agenda:ext:ajustes, o mesmo de quando ele arrasta) */
    var ajX = await ler(env, CH_EXT_AJ, {}); if (!ajX || typeof ajX !== "object" || Array.isArray(ajX)) ajX = {};
    var cS = await ler(env, CH_SPORTS, null);
    ((cS && cS.itens) || []).forEach(function (x) {
        if (!x || !/^sp-(pv|p)-/.test(x.id || "")) return;
        var o = ajX[x.id];
        if (o && (o.ini || o.auto || o.dia)) return;
        if (DIA.test(x.dia || "") && x.dia >= hoje) cand.push({ k: "sports", id: x.id, dia: x.dia, dur: 30 });
    });
    /* 🎉 Tarefas dos eventos */
    var tEv = await ler(env, "tarefas", {}); if (!tEv || typeof tEv !== "object" || Array.isArray(tEv)) tEv = {};
    var dataEv = {}; ((await ler(env, "eventos", [])) || []).forEach(function (e) { if (e && e.id && DIA.test(e.data || "")) dataEv[e.id] = e.data; });
    Object.keys(tEv).forEach(function (ev) {
        var c = tEv[ev]; if (!c || !Array.isArray(c.itens)) return;
        c.itens.forEach(function (it) {
            if (!it || it.feito || it.naoFez || it.pis || it.agAuto || !String(it.t || "").trim()) return;
            var r = typeof it.resp === "string" ? it.resp : (it.por ? String(it.por) : "");
            if (!doFarley(r) || !DIA.test(it.dia || "") || it.ini || it.dia < hoje) return;
            if (Array.isArray(it.mais) && it.mais.length) return;   // a mesma tarefa em mais de um dia: fica como está
            /* nunca passa do dia da festa (tarefa de antes da festa não vai para depois dela) */
            cand.push({ k: "evento", it: it, dia: it.dia, dur: 30, limite: dataEv[ev] && dataEv[ev] >= it.dia ? dataEv[ev] : it.dia });
        });
    });
    /* 💻⚡🛡️ Atendimentos (Informática, Volt, Vigia) */
    var ags = {};
    for (var i = 0; i < EMP_IDS.length; i++) {
        var K = chaves(EMP_IDS[i]), lista = await ler(env, K.AGENDA, []);
        if (!Array.isArray(lista)) continue;
        ags[K.AGENDA] = lista;
        lista.forEach(function (x) { if (x && !x.feito && !x.agAuto && DIA.test(x.dia || "") && !x.ini && x.dia >= hoje) cand.push({ k: "atend", x: x, ch: K.AGENDA, dia: x.dia, dur: 60 }); });
    }
    if (!cand.length) return false;

    /* ---- cópia de tudo antes da primeira mudança ---- */
    if (!(await env.DADOS.get(BACKUP))) {
        await env.DADOS.put(BACKUP, JSON.stringify({ em: new Date(agoraMs).toISOString(), dados: dados, ajustes: ajX, tarefasEventos: tEv, atendimentos: ags }));
    }

    /* ---- a agenda dele como está, para não cair em cima de nada ---- */
    var itens = itensDasTarefas(dados.tarefas, hoje, ate, dados.listas);
    try { itens = itens.concat(await itensExternos(env, hoje, ate, true)); } catch (e) {}
    var cfg = await ler(env, CH_CONFIG, {}) || {};
    var res = Array.isArray(cfg.reservas) ? cfg.reservas : RESERVAS_PADRAO;
    function vaga(d0, dur) {
        var l = horariosLivres({ seg: "", turnoId: "" }, itens, res, { hoje: d0, agoraMin: d0 === hoje ? agoraMin : -120, dur: dur, dias: 21, maxDias: 21 });
        for (var j = 0; j < l.length; j++) {
            var hs = l[j].horas.filter(function (x) { return !semana(l[j].dia) || x.ini >= "20:00"; });
            if (hs.length) return { dia: l[j].dia, ini: hs[0].ini };
        }
        return null;
    }

    var mudouT = false, mudouAj = false, mudouEv = false, mudouAt = {};
    cand.sort(function (x, y) { return x.dia < y.dia ? -1 : x.dia > y.dia ? 1 : 0; }).forEach(function (c) {
        var h = c.hora ? { dia: c.dia, ini: c.hora } : vaga(c.dia, c.dur);
        if (!h || (c.limite && h.dia > c.limite)) return;
        var fim = mais(h.ini, c.dur), marca = h.dia + " " + h.ini;
        if (c.k === "tarefa") { c.t.ag = { dia: h.dia, ini: h.ini, fim: fim }; c.t.agAuto = marca; mudouT = true; }
        else if (c.k === "passo") { c.s.dia = h.dia; c.s.ini = h.ini; c.s.agAuto = marca; mudouT = true; }
        else if (c.k === "sports") { ajX[c.id] = { dia: h.dia, ini: h.ini, fim: fim, auto: marca }; mudouAj = true; }
        else if (c.k === "evento") { c.it.dia = h.dia; c.it.ini = h.ini; c.it.fim = fim; c.it.agAuto = marca; mudouEv = true; }
        else if (c.k === "atend") { c.x.dia = h.dia; c.x.ini = h.ini; c.x.fim = fim; c.x.agAuto = marca; mudouAt[c.ch] = 1; }
        itens.push({ dia: h.dia, ini: h.ini, fim: fim, quem: "admin" });
    });
    if (mudouAj) await gravar(env, CH_EXT_AJ, ajX);
    if (mudouEv) { await gravar(env, "tarefas", tEv); await env.DADOS.put("versao", Date.now().toString(36)); }
    for (var ch in mudouAt) await gravar(env, ch, ags[ch]);
    return mudouT;
}
