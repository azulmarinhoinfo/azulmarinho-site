/* 🩺 Tamanho das chaves principais do KV (só o admin, sem o conteúdo). 31/dez/2026: conferir o erro 1102. */
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
var CHAVES = ["caixa:geral", "fin:config", "fin:bancos", "agenda:dados", "fin:me", "fin:pessoas", "fin:vinculos", "agenda:config"];
export async function onRequest(context) {
    var env = context.env, acesso = await conferirAcesso(context.request, env);
    if (acesso.erro) return json({ erro: acesso.erro }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "só admin" }, 403);
    var r = {};
    for (var k of CHAVES) { var t = await env.DADOS.get(k); r[k] = t ? t.length : 0; }
    return json({ ok: true, tam: r });
}
