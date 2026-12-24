/* =========================================================
   GET /api/ia/servicos[?segmento=volt] — a IA do WhatsApp (n8n) consulta os serviços e preços para responder o cliente.
   Cabeçalho x-ia-chave: a mesma chave do /api/ia/pedido (💬 Central do WhatsApp (/whatsapp/) › ⚙️ Ajustes).
   Devolve SÓ os serviços que o Farley preencheu o preço na 💬 Central do WhatsApp (/whatsapp/) › 💲 Serviços e preços
   (e não marcou "a IA não fala"); 💡 preço sugerido ainda não aprovado não sai. Assinaturas: os valores das próprias
   Assinaturas do site. Sports: o preço de venda da loja (/api/precos-loja). Serviço sem preço não sai daqui: a IA diz que o Farley passa o valor.
   Resposta: { servicos: [ { empresa, segmento, servico, preco, obs } ] }   (preco em reais, número)
   Nada de agenda nem horários aqui.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { lerConfig, lerServicos, servicosParaIA, chaveConfere, segDe, precosAssinaturas, precosSports } from "../../../lib/pedidos.js";
import { lerDados as lerAssin } from "../../../lib/assinaturas.js";

export async function onRequestGet(context) {
    var env = context.env;
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    var cfg = await lerConfig(env);
    if (!chaveConfere(context.request.headers.get("x-ia-chave"), cfg.chave)) return json({ erro: "Chave errada." }, 401);
    var q = new URL(context.request.url).searchParams.get("segmento") || "";
    var seg = q ? segDe(q) : "", auto = {};
    if (!seg || seg === "assinaturas") auto.assinaturas = precosAssinaturas(await lerAssin(env).catch(function () { return null; }));
    if (!seg || seg === "sports") auto.sports = (await precosSports()).itens;
    return json({ servicos: servicosParaIA(await lerServicos(env), seg, auto) });
}
