/* =========================================================
   🗓️ PADRÃO DO SÁBADO REFEITO A PARTIR DO DOMINGO (Farley, 28/dez/2026) — roda UMA vez, no servidor
   "Você vai pegar todas as tarefas padrões que já estão configuradas na padronização do evento de domingo e colocar
    para a padronização do evento de sábado. Você vai limpar o que já tem de sábado... trazer as tarefas que estão para
    o dia de domingo para trás e as tarefas que estão para o dia de sábado... para trás também... encaixado nos meus
    horários disponíveis... As tarefas que estão com datas duplicadas, você pode remover as últimas tarefas e deixar as
    penúltimas... se tem uma tarefa para domingo ou para sábado, mas também tem essa tarefa em algum dos outros dias
    anteriores, você tira essa tarefa de domingo e de sábado".

   O que faz (refazerPadraoSabado):
   1. Cópia de segurança dos dois padrões no KV "backup:padroes:2026-12-28" (e o relatório em "padrao:sabado:relatorio").
   2. O padrão do sábado (KV tarefasPadraoSabado) vira uma cópia do padrão do domingo (KV tarefasPadrao), na MESMA posição
      em relação à festa (Dia N continua Dia N): como a festa passa de domingo para sábado, tudo anda um dia para trás no
      calendário. Quem faz, grupo, nome, ações do robô e duração continuam iguais.
   3. Tarefa em vários dias (🔁 outros dias, ou duas linhas com o mesmo nome): se ela já aparece num dia antes da festa,
      as vezes no dia da festa (sábado) e no dia seguinte (domingo) saem.
   4. Encaixe (ver montarSabado): nenhuma tarefa pode cruzar 😴 00:00 às 07:00, os horários reservados da Rotina naquele dia da semana
      (💼 Futurotec seg a sex 08:30-12:30 e 14:00-18:00, missa...), o horário da festa (15h às 19h no padrão) nem outra
      tarefa do padrão no mesmo dia (de qualquer pessoa ou robô). A que cruza vai para o horário livre mais perto, no
      mesmo dia (07:00 às 24:00), com a mesma duração; sem lugar no dia, vai para o dia anterior (mais tarde possível).
      Tarefa que já era durante a festa (ex.: receber os convidados) fica onde está.
   O padrão do domingo não muda. Grava "versao" nova: o painel aberto recarrega antes de salvar por cima.

   📲 MENSAGEM DO DIA DA FESTA (Farley, 28/dez/2026, colocarMensagemFesta): a tarefa padrão "Mensagem do dia da festa"
   (💌 Convites, Dia da festa, 09:00 às 09:30 ou o horário livre mais perto, Quem faz = 🤖 Bob, 📲 só os confirmados)
   entra nos dois padrões, uma vez (KV "migr:festaMsgV1"). O texto sai do painel (admin/index.html, textoFesta).
   ========================================================= */

import { RESERVAS_PADRAO } from "./agenda.js";

var FLAG = "migr:padraoSabadoV1", FLAG_FESTA = "migr:festaMsgV1";
var BACKUP = "backup:padroes:2026-12-28", RELATORIO = "padrao:sabado:relatorio";
var FESTA_INI = 15 * 60, FESTA_FIM = 19 * 60, DIA_INI = 7 * 60, DIA_FIM = 24 * 60;
var FUTUROTEC = { dias: [1, 2, 3, 4, 5], faixas: [["08:30", "12:30"], ["14:00", "18:00"]], nome: "Futurotec" };

async function ler(kv, k, p) { var t = await kv.get(k); if (!t) return p; try { return JSON.parse(t); } catch (e) { return p; } }
function minutos(h) { var m = /^(\d{1,2}):(\d{2})/.exec(String(h || "")); return m ? +m[1] * 60 + +m[2] : null; }
function hhmm(m) { m = Math.max(0, Math.min(23 * 60 + 59, Math.round(m))); return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + m % 60).slice(-2); }
export function chaveNome(n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
var SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function semanaDe(d, festaDia) { return ((festaDia + d) % 7 + 7) % 7; }
export function nomeDia(d) { return d === 0 ? "dia da festa" : d === -1 ? "véspera" : d < 0 ? -d + " dias antes" : d === 1 ? "dia seguinte" : d + " dias depois"; }

/* Início e fim em minutos de uma vez da tarefa (número = conta do horário da festa, 15h no padrão; fim número = duração) */
function faixaDe(ini, fim) {
    var i = typeof ini === "number" ? FESTA_INI + ini : minutos(ini);
    if (i == null) return null;
    var f = typeof fim === "number" ? i + fim : minutos(fim);
    if (f == null || f <= i) f = i + 30;
    return { i: i, f: Math.min(f, DIA_FIM) };
}
function bloqueiosFixos(d, festaDia, reservas, robo) {
    var w = semanaDe(d, festaDia), l = [{ i: 0, f: DIA_INI, nome: "😴 Dormir" }];
    /* 🤖 Tarefa do Bob ou do H4: o robô manda sozinho, então a Rotina (Futurotec, missa) não atrapalha; só não manda
       de madrugada nem depois das 22h (limite do Bob) */
    if (robo) { l.push({ i: 22 * 60, f: DIA_FIM, nome: "🤖 depois das 22h" }); reservas = []; }
    (robo ? [] : reservas.concat([FUTUROTEC])).forEach(function (r) {
        if (!r || (r.dias || []).indexOf(w) < 0) return;
        (r.faixas || []).forEach(function (fx) { var a = minutos(fx[0]), b = fx[1] === "24:00" ? DIA_FIM : minutos(fx[1]); if (a != null && b > a) l.push({ i: a, f: b, nome: (r.ic ? r.ic + " " : "") + r.nome }); });
    });
    if (d === 0) l.push({ i: FESTA_INI, f: FESTA_FIM, nome: "🎉 Festa", festa: true });
    return l;
}
function cruza(a, l) { return l.filter(function (x) { return x.i < a.f && a.i < x.f; }); }
/* Horário livre mais perto de "i0" no dia, com "dur" minutos (passos de 5 min; empate = mais cedo) */
function maisPerto(i0, dur, oc, de, ate) {
    de = de == null ? DIA_INI : de; ate = ate == null ? DIA_FIM : ate;
    for (var k = 0; k <= (DIA_FIM - DIA_INI) / 5; k++) {
        var cands = k ? [i0 - 5 * k, i0 + 5 * k] : [i0];
        for (var c = 0; c < cands.length; c++) {
            var s = cands[c];
            if (s < de || s + dur > ate) continue;
            if (!cruza({ i: s, f: s + dur }, oc).length) return s;
        }
    }
    return null;
}
/* Em dia de semana, antes do trabalho (07:00-08:30) e o almoço (12:30-14:00) só são usados se não houver outro lugar */
function brandos(d, festaDia) {
    var w = semanaDe(d, festaDia);
    return w >= 1 && w <= 5 ? [{ i: DIA_INI, f: 8 * 60 + 30, nome: "antes do trabalho" }, { i: 12 * 60 + 30, f: 14 * 60, nome: "almoço" }] : [];
}
/* O mais tarde possível no dia (para quando a tarefa vai para o dia anterior) */
function maisTarde(dur, oc, ate) {
    for (var s = Math.min(ate || DIA_FIM, DIA_FIM) - dur; s >= DIA_INI; s -= 5) if (!cruza({ i: s, f: s + dur }, oc).length) return s;
    return null;
}

async function reservasDaRotina(kv) {
    var c = await ler(kv, "agenda:config", {}) || {};
    return Array.isArray(c.reservas) ? c.reservas : RESERVAS_PADRAO;
}

/* Monta o padrão do sábado a partir do domingo (sem gravar). Devolve { lista, relatorio } */
export function montarSabado(dom, reservas) {
    var linhas = dom.map(function (x) { return Array.isArray(x) ? x.slice() : null; }).filter(Boolean);
    linhas.forEach(function (x) { x[6] = Array.isArray(x[6]) ? x[6].map(function (m) { return Object.assign({}, m); }) : x[6]; });
    var rel = { total: 0, mudaram: [], repetidas: [], semLugar: [], durante: [] };

    /* Todas as vezes de cada tarefa: a principal (j = -1) e as 🔁 dos outros dias */
    var vezes = [];
    linhas.forEach(function (x, k) {
        vezes.push({ k: k, j: -1, d: +x[2] || 0, ini: x[3], fim: x[4] });
        (Array.isArray(x[6]) ? x[6] : []).forEach(function (m, j) { vezes.push({ k: k, j: j, d: +m.d || 0, ini: m.ini, fim: m.fim }); });
    });
    /* 3. Repetidas: já aparece antes da festa → sai do dia da festa e do dia seguinte */
    var porNome = {};
    vezes.forEach(function (v) { var n = chaveNome(linhas[v.k][1]); (porNome[n] = porNome[n] || []).push(v); });
    Object.keys(porNome).forEach(function (n) {
        var l = porNome[n];
        if (l.length < 2 || !l.some(function (v) { return v.d < 0; })) return;
        l.forEach(function (v) { if (v.d === 0 || v.d === 1) { v.sai = true; rel.repetidas.push({ t: linhas[v.k][1], d: v.d }); } });
    });
    vezes = vezes.filter(function (v) { return !v.sai; });

    /* 4. Encaixe nos horários livres. 1ª passada: as que não cruzam horário fixo (dormir, Rotina, festa) ficam onde estão
       (se cruzam outra tarefa, vão para o livre mais perto). 2ª passada: as que cruzam horário fixo, na ordem em que eram,
       uma depois da outra no mesmo dia (a ordem não se inverte, ex.: pagar antes de buscar); sem lugar no dia, vão para o
       dia anterior (antes da festa) ou o seguinte (depois da festa), a partir das 18h. */
    var colocadas = {}, festaDia = 6, cursor = {};
    function ehRobo(v) { return linhas[v.k][5] === "sexta" || linhas[v.k][5] === "jarvis"; }
    function ocupados(d, robo) { return bloqueiosFixos(d, festaDia, reservas, robo).concat(colocadas[d] || []); }
    function por(d, a) { (colocadas[d] = colocadas[d] || []).push(a); }
    var comHora = vezes.filter(function (v) { v.fx = faixaDe(v.ini, v.fim); return !!v.fx; });
    comHora.sort(function (a, b) { return a.d - b.d || a.fx.i - b.fx.i; });
    var segunda = [];
    function mover(v, novoD, s, dur, bate) {
        var nome = linhas[v.k][1];
        if (!v.de0) v.de0 = nomeDia(v.d) + " (" + SEMANA[semanaDe(v.d, festaDia)] + ") " + hhmm(v.fx.i);
        rel.mudaram.push({ t: nome, de: v.de0, para: nomeDia(novoD) + " (" + SEMANA[semanaDe(novoD, festaDia)] + ") " + hhmm(s) + "–" + (s + dur >= DIA_FIM ? "24:00" : hhmm(s + dur)), cruzava: bate });
        v.d = novoD; v.ini = hhmm(s); v.fim = s + dur >= DIA_FIM ? "23:59" : hhmm(s + dur); v.fx = { i: s, f: s + dur };
    }
    function nomesBate(fx, oc) { return cruza(fx, oc).map(function (x) { return x.nome; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", "); }
    comHora.forEach(function (v) {
        var nome = linhas[v.k][1], dur = v.fx.f - v.fx.i;
        /* Já era durante a festa (no domingo também): fica, e ocupa */
        if (v.d === 0 && v.fx.i < FESTA_FIM && FESTA_INI < v.fx.f) { rel.durante.push({ t: nome }); por(0, { i: v.fx.i, f: v.fx.f, nome: nome }); return; }
        var robo = ehRobo(v), fixos = bloqueiosFixos(v.d, festaDia, reservas, robo);
        if (cruza(v.fx, fixos).length) { segunda.push(v); return; }
        var oc = ocupados(v.d, robo);
        if (cruza(v.fx, oc).length) {
            var bate = nomesBate(v.fx, oc), s = maisPerto(v.fx.i, dur, oc.concat(brandos(v.d, festaDia)));
            if (s == null) s = maisPerto(v.fx.i, dur, oc);
            if (s == null) { segunda.push(v); return; }
            mover(v, v.d, s, dur, bate);
        }
        por(v.d, { i: v.fx.i, f: v.fx.f, nome: nome });
    });
    segunda.forEach(function (v) {
        var robo = ehRobo(v), nome = linhas[v.k][1], dur = v.fx.f - v.fx.i, d = v.d, oc = ocupados(d, robo), bate = nomesBate(v.fx, oc);
        var c = cursor[d] || 0, br = robo ? [] : brandos(d, festaDia);
        var s = maisPerto(Math.max(v.fx.i, c), dur, oc.concat(br), Math.max(c, DIA_INI));
        if (s == null) s = maisPerto(Math.max(v.fx.i, c), dur, oc, Math.max(c, DIA_INI));
        if (s == null && !c) s = maisPerto(v.fx.i, dur, oc);
        var novoD = d;
        if (s == null) {
            var passo = d > 0 ? 1 : -1;
            for (var dd = d + passo; Math.abs(dd - d) <= 3 && s == null; dd += passo) {
                if (passo < 0 && dd > 0) continue;
                var o2 = ocupados(dd, robo), c2 = Math.max(cursor[dd] || 0, 18 * 60), b2 = robo ? [] : brandos(dd, festaDia);
                s = maisPerto(c2, dur, o2.concat(b2), c2);
                if (s == null) s = maisPerto(18 * 60, dur, o2.concat(b2));
                if (s == null) s = maisPerto(18 * 60, dur, o2);
                if (s != null) novoD = dd;
            }
        }
        if (s == null) { rel.semLugar.push({ t: nome, d: d, h: hhmm(v.fx.i) }); por(d, { i: v.fx.i, f: v.fx.f, nome: nome }); return; }
        mover(v, novoD, s, dur, bate);
        if (novoD === d) cursor[d] = s + dur;
        por(v.d, { i: v.fx.i, f: v.fx.f, nome: nome });
    });

    /* "Pagar X" nunca depois de "Buscar X": se inverteu, o pagar vai para logo antes do buscar (se tiver lugar) */
    vezes.forEach(function (b) {
        var nb = chaveNome(linhas[b.k][1]); if (nb.indexOf("buscar ") !== 0 || !b.fx) return;
        vezes.forEach(function (a) {
            if (!a.fx || chaveNome(linhas[a.k][1]) !== "pagar " + nb.slice(7)) return;
            if (a.d < b.d || (a.d === b.d && a.fx.f <= b.fx.i)) return;
            var dur = a.fx.f - a.fx.i, s = b.fx.i - dur;
            colocadas[a.d] = (colocadas[a.d] || []).filter(function (x) { return !(x.i === a.fx.i && x.f === a.fx.f && x.nome === linhas[a.k][1]); });
            if (s >= DIA_INI && !cruza({ i: s, f: b.fx.i }, ocupados(b.d)).length) {
                var m = rel.mudaram.filter(function (x) { return x.t === linhas[a.k][1]; })[0];
                if (m) rel.mudaram.splice(rel.mudaram.indexOf(m), 1);
                mover(a, b.d, s, dur, "ficar antes de " + linhas[b.k][1]);
            } else rel.ordem = (rel.ordem || []).concat([linhas[a.k][1] + " ficou depois de " + linhas[b.k][1]]);
            por(a.d, { i: a.fx.i, f: a.fx.f, nome: linhas[a.k][1] });
        });
    });

    /* Remonta as linhas: a principal é a primeira vez que sobrou (a mais cedo, se a principal saiu) */
    var saida = [];
    linhas.forEach(function (x, k) {
        var minhas = vezes.filter(function (v) { return v.k === k; });
        if (!minhas.length) return;
        var princ = minhas.filter(function (v) { return v.j === -1; })[0];
        var outras = minhas.filter(function (v) { return v.j !== -1; });
        if (!princ) { outras.sort(function (a, b) { return a.d - b.d; }); princ = outras.shift(); }
        var y = x.slice();
        y[2] = princ.d; y[3] = princ.ini; y[4] = princ.fim;
        if (Array.isArray(x[6]) || outras.length) y[6] = outras.map(function (v) { var m = v.j >= 0 ? Object.assign({}, x[6][v.j]) : {}; m.d = v.d; m.ini = v.ini; m.fim = v.fim; return m; });
        while (y.length > 5 && (y[y.length - 1] === undefined)) y.pop();
        saida.push(y);
    });
    rel.total = saida.length;
    return { lista: saida, relatorio: rel };
}

/* 📲 Coloca a tarefa "Mensagem do dia da festa" num padrão (se ainda não tem), às 09:00 ou no horário livre mais perto */
export function comMensagemFesta(pd, festaDia, reservas) {
    pd = (Array.isArray(pd) ? pd : []).slice();
    if (pd.some(function (x) { return Array.isArray(x) && /mensagem do dia da festa/.test(chaveNome(x[1])); })) return { lista: pd, ja: true };
    var oc = bloqueiosFixos(0, festaDia, reservas);
    pd.forEach(function (x) {
        if (!Array.isArray(x)) return;
        if ((+x[2] || 0) === 0) { var f = faixaDe(x[3], x[4]); if (f) oc.push(f); }
        (Array.isArray(x[6]) ? x[6] : []).forEach(function (m) { if ((+m.d || 0) === 0) { var g = faixaDe(m.ini, m.fim); if (g) oc.push(g); } });
    });
    /* O Bob manda sozinho: de manhã (08:00 às 11:30), perto das 9h; sem lugar livre, 9h mesmo (não ocupa ninguém) */
    var s = maisPerto(9 * 60, 30, oc, 8 * 60, 11 * 60 + 30);
    if (s == null) s = 9 * 60;
    pd.push(["Convites", "Mensagem do dia da festa", 0, hhmm(s), hhmm(s + 30), "sexta", [], { faz: "enviar", msg: "", para: "conf" }]);
    return { lista: pd, hora: hhmm(s) };
}

/* Roda uma vez (no agendamento de 30 em 30 min, functions/api/tarefas/lembrete.js) */
export async function migrarPadroes(env) {
    var kv = env.DADOS, out = {};
    if (!(await kv.get(FLAG))) {
        var dom = await ler(kv, "tarefasPadrao", null), sab = await ler(kv, "tarefasPadraoSabado", null);
        if (!Array.isArray(dom) || !dom.length) {
            out.sabado = "sem padrão do domingo salvo";
        } else {
            var reservas = await reservasDaRotina(kv);
            await kv.put(BACKUP, JSON.stringify({ em: new Date().toISOString(), tarefasPadrao: dom, tarefasPadraoSabado: sab }), { expirationTtl: 365 * 86400 });
            var r = montarSabado(dom, reservas);
            r.relatorio.antesSabado = Array.isArray(sab) ? sab.length : null;
            r.relatorio.domingo = dom.length;
            r.relatorio.em = new Date().toISOString();
            await kv.put("tarefasPadraoSabado", JSON.stringify(r.lista));
            await kv.put(RELATORIO, JSON.stringify(r.relatorio));
            await kv.put(FLAG, new Date().toISOString());
            await kv.put("versao", Date.now().toString(36));
            out.sabado = { total: r.lista.length, mudaram: r.relatorio.mudaram.length, repetidas: r.relatorio.repetidas.length, semLugar: r.relatorio.semLugar.length };
            await gravarNoBanco(env, "relatorio:padraoSabado", r.relatorio);
        }
    }
    if ((await kv.get(FLAG)) && !(await kv.get(FLAG_FESTA))) {
        var reservas2 = await reservasDaRotina(kv), res = {};
        var d2 = await ler(kv, "tarefasPadrao", null), s2 = await ler(kv, "tarefasPadraoSabado", null);
        if (Array.isArray(d2)) { var a = comMensagemFesta(d2, 0, reservas2); if (!a.ja) await kv.put("tarefasPadrao", JSON.stringify(a.lista)); res.domingo = a.ja ? "já tinha" : a.hora; }
        if (Array.isArray(s2)) { var b = comMensagemFesta(s2, 6, reservas2); if (!b.ja) await kv.put("tarefasPadraoSabado", JSON.stringify(b.lista)); res.sabado = b.ja ? "já tinha" : b.hora; }
        await kv.put(FLAG_FESTA, JSON.stringify(res));
        await kv.put("versao", Date.now().toString(36));
        out.festa = res;
        await gravarNoBanco(env, "relatorio:mensagemFesta", res);
    }
    return out;
}
/* Cópia do relatório no D1 do WhatsApp (só para conferência; nada de cliente) */
async function gravarNoBanco(env, chave, v) {
    try { if (env.ZAPDB) await env.ZAPDB.prepare("INSERT INTO cfg (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?2").bind(chave, JSON.stringify(v)).run(); } catch (e) {}
}
