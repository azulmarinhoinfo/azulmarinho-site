/* =========================================================
   GET /api/ia/servicos[?segmento=volt] — a IA do WhatsApp (n8n) consulta os serviços e preços para responder o cliente.
   Cabeçalho x-ia-chave: a mesma chave do /api/ia/pedido (💬 Central do WhatsApp (/whatsapp/) › ⚙️ Ajustes).
   Devolve SÓ os serviços que o Farley preencheu o preço na 💬 Central do WhatsApp (/whatsapp/) › 💲 Serviços e preços
   (e não marcou "a IA não fala"). Serviço sem preço não sai daqui: a IA diz que o Farley passa o valor.
   Resposta: { servicos: [ { empresa, segmento, servico, preco, obs } ] }   (preco em reais, número)
   Nada de agenda nem horários aqui.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { lerConfig, lerServicos, servicosParaIA, chaveConfere, segDe } from "../../../lib/pedidos.js";

export async function onRequestGet(context) {
    var env = context.env;
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    var cfg = await lerConfig(env);
    if (!chaveConfere(context.request.headers.get("x-ia-chave"), cfg.chave)) return json({ erro: "Chave errada." }, 401);
    var q = new URL(context.request.url).searchParams.get("segmento") || "";
    return json({ servicos: servicosParaIA(await lerServicos(env), q ? segDe(q) : "") });
}
