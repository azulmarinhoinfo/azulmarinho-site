/* =========================================================
   /api/admin/backups — 🕑 achar convidados que saíram da lista (19/dez: Cíntia e Mônica sumiram).
   Só o administrador. Lê as cópias de segurança "backup:..." que o /api/admin/dados guarda
   (no máximo uma a cada 10 minutos, por 90 dias) e o registro "log:convidados" de quem tirou alguém.
     GET ?dia=AAAA-MM-DD          -> { chaves: [ "backup:2026-12-19T14:2", ... ] } (mais nova primeiro)
     GET ?chave=backup:...&ev=ID  -> { convidados: [ ...os convidados do evento naquela cópia ] }
     GET ?log=1&ev=ID             -> { log: [ { em, quem, papel, ev, nomes } ] }
   ========================================================= */

import { conferirAcesso, json } from "../../../lib/acesso.js";

export async function onRequestGet(context) {
    var a = await conferirAcesso(context.request, context.env);
    if (a.erro) return json({ erro: a.erro, codigo: a.codigo }, a.status);
    if (a.papel === "operador") return json({ erro: "Só o administrador." }, 403);
    var kv = context.env.DADOS;
    if (!kv) return json({ erro: "Sem KV." }, 503);
    var u = new URL(context.request.url), dia = u.searchParams.get("dia"), chave = u.searchParams.get("chave"), ev = u.searchParams.get("ev") || "";
    if (u.searchParams.get("log")) {
        var l = [];
        try { l = JSON.parse((await kv.get("log:convidados")) || "[]"); } catch (e) { l = []; }
        return json({ log: l.filter(function (x) { return !ev || x.ev === ev; }) });
    }
    if (dia) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return json({ erro: "Dia inválido." }, 400);
        var chaves = [], cursor;
        do {
            var r = await kv.list({ prefix: "backup:" + dia, cursor: cursor });
            r.keys.forEach(function (k) { chaves.push(k.name); });
            cursor = r.list_complete ? null : r.cursor;
        } while (cursor);
        chaves.sort().reverse();
        return json({ chaves: chaves });
    }
    if (chave) {
        if (!/^backup:[0-9T:-]{1,20}$/.test(chave)) return json({ erro: "Cópia inválida." }, 400);
        var t = await kv.get(chave);
        if (!t) return json({ convidados: [] });
        var b; try { b = JSON.parse(t); } catch (e) { return json({ convidados: [] }); }
        var c = [];      /* ev pode ter vários ids separados por vírgula (o id muda quando o título muda) */
        ev.split(",").forEach(function (id) { var l2 = (b.convidados || {})[id]; if (Array.isArray(l2)) c = c.concat(l2); });
        return json({ convidados: c });
    }
    return json({ erro: "Faltou dia, chave ou log." }, 400);
}
