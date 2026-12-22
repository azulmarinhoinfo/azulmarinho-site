/* /api/admin/sair — encerra o login por senha
     POST                    sai só deste aparelho
     POST { todos: true }    🔒 o administrador sai de TODOS os aparelhos (celular perdido, computador emprestado).
                             Este aparelho continua entrado (recebe um login novo); os outros pedem a senha de novo.
                             Os acessos da Nayane (operadores) não mudam: para eles, use 👤 Acessos → Trocar a senha. */

import { cookieSair, cookieSessao, conferirAcesso, sairDeTodos, json } from "../../../lib/acesso.js";

export async function onRequestPost(context) {
    var env = context.env, request = context.request, corpo = {};
    try { corpo = await request.json(); } catch (e) {}
    if (corpo && corpo.todos) {
        var a = await conferirAcesso(request, env);
        if (a.erro) return json({ erro: a.erro, codigo: a.codigo }, a.status);
        if (a.papel !== "admin" || a.modo !== "senha") return json({ erro: "Só o administrador." }, 403);
        if (!(await sairDeTodos(env))) return json({ erro: "Não deu para salvar agora. Tente de novo." }, 503);
        var r1 = json({ ok: true, todos: true });
        cookieSair(request).forEach(function (c) { r1.headers.append("Set-Cookie", c); });
        r1.headers.append("Set-Cookie", await cookieSessao(env, request));
        return r1;
    }
    var r = json({ ok: true });
    cookieSair(request).forEach(function (c) { r.headers.append("Set-Cookie", c); });
    return r;
}
