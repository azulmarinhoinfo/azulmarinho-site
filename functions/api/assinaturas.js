/* =========================================================
   /api/assinaturas — página particular /assinaturas/ (só o administrador)
     GET                          { dados (ou null se ainda não importou), rev }
     POST { acao: "salvar", dados, rev }   grava tudo (a página manda a lista inteira)
          rev = número da versão que a página tinha; se outro aparelho gravou
          antes, responde 409 com os dados novos (nada se perde).
     POST { acao: "importar", dados, substituir }   primeira carga (arquivo .json);
          se já existe e substituir não for true, recusa.
   Fica no KV "DADOS", chave "assinaturas" (+ "assinaturas:rev").
   Nomes e telefones também vão para o cadastro único "contatos" (lib/contatos.js),
   sem dizer de qual assinatura a pessoa é.
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, gravarDados, limparDados } from "../../lib/assinaturas.js";
import { atualizarContatos, dasAssinaturas, tudoQueExiste, paraPagina } from "../../lib/contatos.js";

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var bloqueio = soAdmin(acesso);
    if (bloqueio) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var dados = await lerDados(env);
    var rev = Number(await env.DADOS.get("assinaturas:rev")) || 0;
    if (request.method === "GET") {
        /* Cadastro único de contatos (só nome e telefone): a página usa para completar o telefone */
        var cts = await atualizarContatos(env.DADOS, dados ? dasAssinaturas(dados) : [], function () { return tudoQueExiste(env.DADOS); });
        return json({ ok: true, dados: dados, rev: rev, contatos: paraPagina(cts) });
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");
    if (acao !== "salvar" && acao !== "importar") return json({ erro: "Ação desconhecida." }, 400);

    if (acao === "importar" && dados && corpo.substituir !== true) {
        return json({ erro: "Já existem assinaturas gravadas. Para trocar tudo pelo arquivo, confirme a substituição.", codigo: "ja-existe", dados: dados, rev: rev }, 409);
    }
    if (acao === "salvar" && Number(corpo.rev) !== rev) {
        return json({ erro: "As assinaturas mudaram em outro aparelho. Recarreguei a versão mais nova: confira e faça de novo.", codigo: "conflito", dados: dados, rev: rev }, 409);
    }
    var novo = limparDados(corpo.dados);
    if (!novo.servicos.length) return json({ erro: "O arquivo não tem nenhuma assinatura." }, 400);
    novo.atualizadoEm = Date.now();
    await gravarDados(env, novo);
    await env.DADOS.put("assinaturas:rev", String(rev + 1));
    /* Quem foi salvo aqui entra no cadastro único de contatos (só nome e telefone) */
    var lista = await atualizarContatos(env.DADOS, dasAssinaturas(novo), function () { return tudoQueExiste(env.DADOS); });
    return json({ ok: true, dados: novo, rev: rev + 1, contatos: paraPagina(lista) });
}
