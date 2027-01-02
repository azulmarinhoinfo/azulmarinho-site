/* =========================================================
   POST /api/ia/pedido — a IA do WhatsApp (n8n na VPS) entrega aqui o pedido de atendimento que colheu.
   Cabeçalho x-ia-chave: a chave da 💬 Central do WhatsApp (/whatsapp/) (⚙️ Ajustes › Chave da IA). Sem a chave certa, nada.
   Corpo (JSON; só "nome" ou "telefone" e "servico" são obrigatórios):
     { segmento: "informatica" | "volt" | "vigia" | "sports" | "assinaturas"  (ou como o cliente falou),
       nome, telefone, servico, tipo: "casa" | "empresa", empresa_nome?, endereco, bairro, cidade,
       dias: "segunda ou quarta" (texto ou lista), turno: "manhã" | "tarde" | "noite", obs, id_externo? }
   Resposta: { ok, id, novo }  — NUNCA devolve horários do Farley: quem marca o horário é ele, pela 💬 Central do WhatsApp (/whatsapp/).
   O mesmo id_externo (ou o mesmo telefone pedindo o mesmo serviço em 12 horas) atualiza o pedido em vez de criar outro.
   lib/pedidos.js explica tudo.
   ========================================================= */

import { json } from "../../../lib/acesso.js";
import { lerConfig, lerPedidos, gravarPedidos, limparPedido, chaveConfere, normal } from "../../../lib/pedidos.js";
import { lerClientes } from "../../../lib/clientes.js";
import { avisarDepois } from "../../../lib/avisos.js";
import { tarefaDoPedido } from "../../../lib/pedidos-tarefa.js";

function fimTel(t) { var d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.slice(0, 2) === "55") d = d.slice(2); return d.slice(-10); }

export async function onRequestPost(context) {
    var env = context.env;
    if (!env.DADOS) return json({ erro: "sem KV" }, 503);
    var cfg = await lerConfig(env);
    if (!chaveConfere(context.request.headers.get("x-ia-chave"), cfg.chave)) return json({ erro: "Chave errada." }, 401);
    var texto = await context.request.text();
    if (texto.length > 20000) return json({ erro: "Pedido grande demais." }, 413);
    var corpo; try { corpo = JSON.parse(texto || "{}"); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    if (Array.isArray(corpo)) corpo = corpo[0] || {};
    var lista = await lerPedidos(env);
    var p = limparPedido(Object.assign({}, corpo, { origem: "ia", cliId: "" }));
    if (!p.servico || !(p.nome || p.tel)) return json({ erro: "Faltou o serviço e o nome ou telefone do cliente." }, 400);

    /* Mesmo pedido de novo? atualiza (a IA às vezes manda duas vezes ou completa depois) */
    var limite = new Date(Date.now() - 12 * 3600000).toISOString();
    var igual = lista.filter(function (x) {
        if (x.status === "arquivado") return false;
        if (p.ext && x.ext) return x.ext === p.ext;
        return p.tel && fimTel(x.tel) === fimTel(p.tel) && x.em > limite && normal(x.servico) === normal(p.servico);
    })[0];
    if (igual) {
        var at = limparPedido(Object.assign({}, igual, corpo, { seg: corpo.segmento || corpo.seg ? (corpo.segmento || corpo.seg) : igual.seg, origem: "ia" }), igual);
        ["cliId", "status", "ag", "msg"].forEach(function (k) { if (igual[k] !== undefined) at[k] = igual[k]; });
        lista[lista.indexOf(igual)] = at;
        await gravarPedidos(env, lista);
        return json({ ok: true, id: at.id, novo: false });
    }

    /* Cliente já cadastrado (mesmo telefone)? liga sozinho; não muda o cadastro */
    if (p.tel) {
        var cl = await lerClientes(env), ft = fimTel(p.tel);
        var c = cl.lista.filter(function (x) { return x.tel && fimTel(x.tel) === ft; })[0];
        if (c) p.cliId = c.id;
    }
    if (!p.cliId) delete p.cliId;
    lista.unshift(p);
    await gravarPedidos(env, lista);
    /* 📥 vira tarefa na agenda dele (02/jan/2027), para o pedido não ficar perdido */
    try { await tarefaDoPedido(env, p); } catch (e) {}
    /* 🔔 Aviso no celular do Farley (só para ele; sem telefone do cliente). Liga/desliga em /avisos/ */
    avisarDepois(context, "pedidoIA", { title: "🤖 Pedido novo" + (p.nome ? " — " + p.nome : ""),
        message: String(p.servico || "").slice(0, 200) + (p.cidade ? "\n📍 " + p.cidade : "") + (p.dias || p.turno ? "\n🗓️ " + [p.dias, p.turno].filter(Boolean).join(" · ") : ""),
        tags: ["robot"], priority: 4, click: "https://azulmarinhoinfo.com.br/pedidos/" });
    return json({ ok: true, id: p.id, novo: true });
}
