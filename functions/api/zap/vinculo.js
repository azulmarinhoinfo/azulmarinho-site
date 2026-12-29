/* =========================================================
   /api/zap/vinculo — 📲 o robô pergunta ao Farley no WhatsApp se o Pix que caiu é o pagamento registrado à mão
   (Farley, 29/dez/2026; regras em lib/vinc-avisos.js). Cabeçalho x-zap-chave (a mesma do /api/zap/proximo).
     GET  [?agente=sexta|jarvis]           { itens: [ { id, numero, texto, agente, tipo } ] } só no horário do Bob; cada pergunta sai uma vez
     POST { op: "falhou", id }             o envio deu errado: a pergunta volta para a fila
     POST { op: "resposta", numero, texto } a resposta do Farley ("SIM 1234" / "NAO 1234"); de outro número é ignorada.
                                           Devolve { ok, texto } — "texto" é a confirmação curta para mandar de volta a ele.
   O número é sempre o do Farley (fin:avisosVinc cfg.numero): nada vai para clientes.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { CHAVE_CONFIG, lerJSON, configPadrao, chaveConfere } from "../../../lib/zap.js";
import { paraEnviar, envioFalhou, resposta } from "../../../lib/vinc-avisos.js";

async function autorizado(context) {
    var cfg = configPadrao(await lerJSON(context.env.DADOS, CHAVE_CONFIG, null));
    return chaveConfere(context.request.headers.get("x-zap-chave"), cfg.chave);
}

export async function onRequestGet(context) {
    if (!context.env.DADOS) return json({ erro: "sem KV" }, 503);
    if (!(await autorizado(context))) return json({ erro: "Chave errada." }, 401);
    try { return json(await paraEnviar(context.env, new URL(context.request.url).searchParams.get("agente") || "")); }
    catch (e) { return json({ itens: [], erro: String(e.message || e).slice(0, 200) }, 500); }
}

export async function onRequestPost(context) {
    if (!context.env.DADOS) return json({ erro: "sem KV" }, 503);
    if (!(await autorizado(context))) return json({ erro: "Chave errada." }, 401);
    var c;
    try { c = await context.request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
    c = c || {};
    try {
        if (c.op === "falhou") {
            var cod = String(c.id || "").replace(/^vinc\|/, "");
            if (!/^\d{4}$/.test(cod)) return json({ erro: "id inválido" }, 400);
            return json({ ok: await envioFalhou(context.env, cod) });
        }
        if (c.op === "resposta") return json(await resposta(context.env, c.numero, String(c.texto || "").slice(0, 200)));
    } catch (e) { return json({ ok: false, erro: String(e.message || e).slice(0, 200) }, 500); }
    return json({ erro: "op desconhecida: use falhou ou resposta" }, 400);
}
