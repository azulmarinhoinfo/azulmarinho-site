/* =========================================================
   ⏸️ PAUSA GERAL DOS ENVIOS AUTOMÁTICOS (Farley, 02/jan/2027: "coloca uma opção aqui para mim, falar com você
   para ligar e desligar tudo"). Uma chave só, no KV "zap:pausaGeral" = { pausado, em, por, motivo }.

   Pausado = nenhum robô manda nada sozinho para cliente, convidado ou grupo:
     • /api/zap/proximo (filas do H4 e do Bob, campanhas e avisos automáticos) devolve a fila vazia;
     • /api/zap/retorno (📞 cobrar retorno) não dá próximo envio;
     • cobrança e divulgação das assinaturas (lib/assinaturas-cobranca.js) não mandam;
     • a IA não responde (/api/zap/atendimento, /api/zap/entrada e /api/zap/grupo dizem nao_responder).
   Continua: o que ele manda à mão pela Central, os avisos para o próprio número dele e tudo que não é WhatsApp.
   Nada é apagado: ao tirar a pausa, tudo volta como estava (as chaves de cada robô não mudam).
   Liga e desliga: 💬 Central do WhatsApp › botão ⏸️ no topo, ou pedindo ao Claude (POST /api/admin/pausa).
   ========================================================= */
export var CH_PAUSA = "zap:pausaGeral";

export async function lerPausa(env) {
    try { var t = await env.DADOS.get(CH_PAUSA); var d = t ? JSON.parse(t) : null; return d && typeof d === "object" ? d : { pausado: false }; }
    catch (e) { return { pausado: false }; }
}
export async function pausado(env) { return (await lerPausa(env)).pausado === true; }
export async function gravarPausa(env, pausar, por, motivo) {
    var d = { pausado: pausar === true, em: new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 16), por: String(por || "").slice(0, 40), motivo: String(motivo || "").slice(0, 200) };
    await env.DADOS.put(CH_PAUSA, JSON.stringify(d));
    return d;
}
