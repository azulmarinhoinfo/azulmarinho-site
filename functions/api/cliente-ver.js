/* =========================================================
   /api/cliente-ver?c=<código> — página pública /cliente/#código (🔗 acesso do cliente)
   Abre só se o Farley LIGOU o acesso daquele cliente na área 👥 Clientes, e mostra só o que ele
   liberou (lib/clientes.js, visaoCliente). Preços escondidos por padrão. Trocar o link desliga o antigo.
   ========================================================= */
import { lerClientes, lerHist, visaoCliente, espacoCliente, lerEspaco, limparVer, fotoDoCliente, chaveFoto } from "../../lib/clientes.js";
import { lerDados as lerAgenda } from "../../lib/agenda.js";

function resp(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

export async function onRequestGet(context) {
    var env = context.env, c = new URL(context.request.url).searchParams.get("c") || "";
    if (!/^[a-z0-9]{24}$/.test(c) || !env.DADOS) return resp({ erro: "Link inválido." }, 404);
    var d = await lerClientes(env);
    var cli = d.lista.filter(function (x) { return x.acesso && x.acesso.cod === c; })[0];
    if (!cli || !cli.acesso.ligado) return resp({ erro: "Este link não está disponível. Fale com a Azul Marinho." }, 404);
    var esp = await lerEspaco(env, cli.id);
    /* ?f=<foto>: a foto, só se ele liberou as fotos e não é da rede interna */
    var f = new URL(context.request.url).searchParams.get("f") || "";
    if (f) {
        var fo = (esp.fotos || []).filter(function (x) { return x.id === f; })[0];
        if (!limparVer(cli.acesso.ver).fotos || !fotoDoCliente(fo)) return resp({ erro: "Foto não disponível." }, 404);
        var r = await env.DADOS.getWithMetadata(chaveFoto(f), "arrayBuffer");
        if (!r || !r.value) return resp({ erro: "Foto não disponível." }, 404);
        return new Response(r.value, { headers: { "Content-Type": (r.metadata && r.metadata.tipo) || "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" } });
    }
    var h = await lerHist(env), ag = await lerAgenda(env);
    var tar = (ag.tarefas || []).filter(function (t) { return t.cliId === cli.id && !t.privada; });
    return resp(Object.assign({ ok: true }, visaoCliente(cli, h[cli.id] || [], tar), espacoCliente(cli, esp)));
}
