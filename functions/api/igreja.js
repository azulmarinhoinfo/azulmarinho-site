/* =========================================================
   /api/igreja — ⛪ Igreja: marcar e comentar em família (Farley, 31/dez/2026, liberado 02/jan/2027).
   Só quem entrou como administrador (a página /igreja/ também é só dele, pelo middleware).
   Os textos da Bíblia, das leituras, da homilia e do Catecismo NÃO ficam no site (direitos autorais): a página abre
   os sites de lá. Aqui fica só o que a família escreve: qual trecho (referência), quem, o comentário e a ⭐ marca.
   KV "DADOS", chave "igreja:notas": [ { id, ref, dia, tipo, quem, txt, marca, em } ]  (até 2.000, as mais novas ficam)
     GET                          { notas }
     POST { acao: "nova", ref, dia?, tipo, quem, txt, marca }
     POST { acao: "apagar", id }
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";

var CH = "igreja:notas", MAX = 2000;
var TIPOS = { leitura: 1, biblia: 1, catecismo: 1, oracao: 1, homilia: 1, outro: 1 };
function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function texto(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").replace(/[\u0000-\u0009\u000B-\u001F]/g, "").trim().slice(0, max); }

async function ler(env) {
    try { var l = JSON.parse((await env.DADOS.get(CH)) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var so = soAdmin(acesso); if (so) return json({ erro: so.erro, codigo: so.codigo }, so.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    if (request.method === "GET") return json({ notas: await ler(env) });
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    var l = await ler(env);
    if (corpo.acao === "nova") {
        var n = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            ref: linha(corpo.ref, 120), dia: /^\d{4}-\d{2}-\d{2}$/.test(corpo.dia || "") ? corpo.dia : "",
            tipo: TIPOS[corpo.tipo] ? corpo.tipo : "outro", quem: linha(corpo.quem, 40) || "Família",
            txt: texto(corpo.txt, 3000), marca: corpo.marca === true, em: Date.now()
        };
        if (!n.ref) return json({ erro: "Diga qual é o trecho (ex.: Jo 3,16 ou Leituras de hoje)." }, 400);
        if (!n.txt && !n.marca) return json({ erro: "Escreva o comentário ou marque com ⭐." }, 400);
        l.unshift(n); if (l.length > MAX) l.length = MAX;
        await env.DADOS.put(CH, JSON.stringify(l));
        return json({ ok: true, notas: l });
    }
    if (corpo.acao === "apagar") {
        var antes = l.length; l = l.filter(function (x) { return x && x.id !== corpo.id; });
        if (antes !== l.length) await env.DADOS.put(CH, JSON.stringify(l));
        return json({ ok: true, notas: l });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
