/* =========================================================
   /api/meu-acesso?c=<código>  — página pública /acesso/#código
   Cada membro tem um link pessoal: mostra login e senha só das
   assinaturas em que ele está no ano atual ou no próximo.
   Saiu do grupo (não está mais na lista) = para de ver sozinho.
   Trocar o link (na página do Farley) desliga o link antigo.
   ========================================================= */
import { lerAcessos, acessosDaPessoa } from "../../lib/assinaturas-acessos.js";
import { lerDados } from "../../lib/assinaturas.js";

function resp(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

export async function onRequestGet(context) {
    var env = context.env, c = new URL(context.request.url).searchParams.get("c") || "";
    if (!/^[a-z0-9]{16}$/.test(c) || !env.DADOS) return resp({ erro: "Link inválido. Peça um link novo ao Farley." }, 404);
    var a = await lerAcessos(env), chave = a.links[c];
    if (!chave) return resp({ erro: "Este link não vale mais. Peça um link novo ao Farley." }, 404);
    var dados = await lerDados(env);
    var r = acessosDaPessoa(dados || {}, a, chave);
    if (!r.itens.length) return resp({ erro: "Você não está em nenhuma assinatura agora. Fale com o Farley." }, 404);
    return resp({ ok: true, nome: String(r.nome || "").split(/[\s(]/)[0], itens: r.itens });
}
