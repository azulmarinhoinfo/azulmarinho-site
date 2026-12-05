/* =========================================================
   /api/admin/tempos — página /admin/tempos/ (cronometrar as tarefas).
   Mesmo login do painel (lib/acesso.js).

   GET  devolve, só para LEITURA, os eventos e as tarefas de cada um
        (as mesmas chaves "eventos" e "tarefas" do painel) e os tempos anotados.
   PUT  grava o tempo de UMA tarefa: { evento, id, min, rodando, t, plan }
        ou, só o administrador, muda o nome curto do evento: { renomear: { de, para } }
        (o título mudou antes de mandar o convite e o link acompanhou: os tempos vão junto)
        Só mexe na chave "tempos" do KV. Nunca grava em "eventos" nem em "tarefas":
        o evento e as tarefas continuam exatamente como estão no painel.

   KV "tempos": { "id-do-evento": { "id-da-tarefa": { min, rodando, t, plan, em } } }
     min      minutos gastos (número) ou ausente
     seg      segundos somados pelo cronômetro (pausar e continuar não zeram), ou ausente
     rodando  hora (ms) em que o cronômetro foi ligado, ou ausente
     t, plan  nome da tarefa e minutos planejados no momento da anotação (para o comparativo)
   ========================================================= */

import { conferirAcesso, json } from "../../../lib/acesso.js";

var ID_OK = /^[a-z0-9][a-z0-9-]{0,79}$/;
var TAREFA_OK = /^[A-Za-z0-9_-]{1,40}$/;

async function lerJSON(kv, chave, padrao) {
    var t = await kv.get(chave);
    if (!t) return padrao;
    try { return JSON.parse(t); } catch (e) { return padrao; }
}

async function preparar(context) {
    var acesso = await conferirAcesso(context.request, context.env);
    if (acesso.erro) return { resposta: json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status) };
    if (!context.env.DADOS) return { resposta: json({ erro: "O armazenamento ainda não foi ligado (falta o KV \"DADOS\").", codigo: "sem-kv" }, 503) };
    return { kv: context.env.DADOS, papel: acesso.papel || "admin" };
}

export async function onRequestGet(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;
    return json({
        eventos: await lerJSON(p.kv, "eventos", []),
        tarefas: await lerJSON(p.kv, "tarefas", {}),
        tempos: await lerJSON(p.kv, "tempos", {})
    });
}

export async function onRequestPut(context) {
    var p = await preparar(context);
    if (p.resposta) return p.resposta;

    var c;
    try { c = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    if (c && c.renomear) {
        var de = c.renomear.de || "", para = c.renomear.para || "";
        if (p.papel === "operador") return json({ erro: "Só o administrador muda o link do evento." }, 403);
        if (!ID_OK.test(de) || !ID_OK.test(para) || de === para) return json({ erro: "Nome curto inválido." }, 400);
        var tt = await lerJSON(p.kv, "tempos", {});
        if (!tt || typeof tt !== "object" || Array.isArray(tt) || !tt[de]) return json({ ok: true, nada: true });
        tt[para] = Object.assign({}, tt[para] || {}, tt[de]);
        delete tt[de];
        await p.kv.put("tempos", JSON.stringify(tt));
        return json({ ok: true });
    }
    if (!c || !ID_OK.test(c.evento || "") || !TAREFA_OK.test(c.id || "")) return json({ erro: "Tarefa inválida." }, 400);

    var min = c.min === null || c.min === undefined || c.min === "" ? null : Math.round(+c.min);
    if (min !== null && (!isFinite(min) || min < 0 || min > 10000)) return json({ erro: "Minutos inválidos." }, 400);
    var seg = c.seg === null || c.seg === undefined || c.seg === "" ? null : Math.round(+c.seg);
    if (seg !== null && (!isFinite(seg) || seg < 0 || seg > 600000)) seg = null;
    var rodando = c.rodando ? +c.rodando : null;
    if (rodando !== null && (!isFinite(rodando) || rodando <= 0)) return json({ erro: "Cronômetro inválido." }, 400);

    var tempos = await lerJSON(p.kv, "tempos", {});
    if (!tempos || typeof tempos !== "object" || Array.isArray(tempos)) tempos = {};
    var ev = tempos[c.evento] = tempos[c.evento] || {};

    if (min === null && rodando === null) {
        delete ev[c.id];
    } else {
        var x = { em: Date.now() };
        if (min !== null) x.min = min;
        if (min !== null && seg !== null) x.seg = seg;
        if (rodando !== null) x.rodando = rodando;
        if (c.t) x.t = String(c.t).slice(0, 200);
        if (c.plan !== null && c.plan !== undefined && isFinite(+c.plan)) x.plan = Math.round(+c.plan);
        ev[c.id] = x;
    }
    await p.kv.put("tempos", JSON.stringify(tempos));
    return json({ ok: true, item: ev[c.id] || null });
}
