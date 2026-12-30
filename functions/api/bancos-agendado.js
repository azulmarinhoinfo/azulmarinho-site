/* =========================================================
   /api/bancos-agendado — 🏦 atualiza os bancos sozinho 4 vezes por dia (Farley, 28/dez/2026)

     POST   chamado pelo agendamento do GitHub (.github/workflows/bancos-atualizar.yml)
            às 10h, 12h, 18h e 22h de Brasília (Farley, 28/dez: 10h porque o Meu Pluggy atualiza por volta de 9h30), várias vezes em cada horário:
              1ª chamada: pede ao Pluggy que busque nos bancos agora (lib/bancos.js pedirAtualizacao)
              2ª chamada (uns 3 minutos depois): puxa os movimentos para o Financeiro (puxar)
            Não precisa de login, mas só age dentro de 2 horas depois de cada horário e uma vez
            por horário (b.agendado no KV fin:bancos): chamar de fora não gasta a cota do Open Finance.
   ========================================================= */

import { json } from "../../lib/acesso.js";
import { lerB, gravarB, publico, puxar, pedirAtualizacao } from "../../lib/bancos.js";
import { atualizarAvisos } from "../../lib/vinc-avisos.js";
/* 💰🤖 30/dez/2026: depois de puxar, a cobrança e a divulgação das assinaturas (lib/assinaturas-cobranca.js; tudo começa desligado) */
import { rodarCobAssin } from "../../lib/assinaturas-cobranca.js";
async function cobAssin(env) { try { return await rodarCobAssin(env); } catch (e) { return { erro: String(e && e.message || e).slice(0, 160) }; } }

var HORAS = [10, 12, 18, 22];   // horário de Brasília
var JANELA_MIN = 120;          // o GitHub pode atrasar: vale até 2 horas depois do horário
var ESPERA_MS = 90000;         // entre pedir e puxar

function horarioAgora() {
    var br = new Date(Date.now() - 3 * 3600000), h = br.getUTCHours(), m = br.getUTCMinutes(), dia = br.toISOString().slice(0, 10), slot = "";
    HORAS.forEach(function (H) { var dif = (h - H) * 60 + m; if (dif >= 0 && dif < JANELA_MIN) slot = dia + " " + H + "h"; });
    return slot;
}

export async function onRequestPost(context) {
    var env = context.env;
    if (!env.DADOS) return json({ ok: false, erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var slot = horarioAgora();
    if (!slot) return json({ ok: true, motivo: "fora do horário" });
    try {
        var b = await lerB(env), p = publico(env, b);
        if (!p.temChaves || !b.itens.length) return json({ ok: true, motivo: "sem chaves ou sem banco ligado" });
        var ag = b.agendado || {};
        if (ag.slot !== slot) {
            var r = await pedirAtualizacao(env, false);
            b = await lerB(env); b.agendado = { slot: slot, fase: "pedido", em: Date.now() }; await gravarB(env, b);
            return json({ ok: true, slot: slot, fase: "pedido", falhas: r.falhas });
        }
        if (ag.fase === "pedido") {
            if (Date.now() - (ag.em || 0) < ESPERA_MS) return json({ ok: false, slot: slot, erro: "cedo demais para puxar" });
            await puxar(env);
            try { await atualizarAvisos(env); } catch (eA) {}   // 📲 pergunta ao Farley no WhatsApp o que caiu e parece um pagamento registrado à mão
            b = await lerB(env); b.agendado = { slot: slot, fase: "puxado", em: Date.now() }; await gravarB(env, b);
            var ca = await cobAssin(env);
            return json({ ok: true, slot: slot, fase: "puxado", res: b.res || null, erroBanco: b.erro || "", cobAssin: ca });
        }
        return json({ ok: true, slot: slot, motivo: "já feito neste horário", cobAssin: await cobAssin(env) });
    } catch (e) {
        return json({ ok: false, erro: String(e && e.message || e).slice(0, 200) }, 500);
    }
}
