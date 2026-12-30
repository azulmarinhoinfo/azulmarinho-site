/* =========================================================
   🔔 AVISOS NO CELULAR (app ntfy) — tudo num lugar só (Farley, 25/dez/2026)
   "Eu preciso que gere notificação toda vez que eu criar um evento, gere a notificação de todas as tarefas
    do meu evento e dá uma vista no meu site aí, tudo que eu preciso de notificação, coloca para gerar para mim."

   Os avisos vão SÓ para o celular do Farley (app ntfy). Nunca para clientes.

   Tópicos (funcionam como senha: quem sabe o nome recebe os avisos). Ficam SÓ nas variáveis do Cloudflare
   (Pages › azulmarinho-site › Configurações › Variáveis), NUNCA no GitHub:
     NTFY_TOPICO_TAREFAS   obrigatório: recebe tudo (menos a piscina)
     NTFY_TOPICO_PISCINA   obrigatório para os avisos da piscina
     NTFY_TOPICO_EVENTOS / NTFY_TOPICO_PEDIDOS / NTFY_TOPICO_WHATSAPP   opcionais: se existirem, separam esses
                           avisos num tópico próprio; se não, vão para o NTFY_TOPICO_TAREFAS.
   Sem a variável, nada quebra: o aviso só não sai (a resposta diz "falta o tópico").

   Ligar e desligar cada tipo: página /avisos/ (KV avisos:config = { <tipo>: true|false }; sem nada = ligado).
   ========================================================= */

export var TIPOS = [
    { id: "evento", ic: "🎉", nome: "Evento novo criado", sub: "Na hora em que um evento ganha nome no painel." , topico: "EVENTOS" },
    { id: "tarefasEvento", ic: "⏰", nome: "Tarefas dos eventos", sub: "Na hora de cada tarefa da festa (aba Tarefas do painel).", topico: "EVENTOS" },
    { id: "agenda", ic: "📋", nome: "Tarefas da agenda", sub: "Na hora de cada tarefa ou passo com horário na Rotina (/agenda/), suas e dos dois.", topico: "" },
    { id: "atendimentos", ic: "💻", nome: "Atendimentos agendados", sub: "Na hora de cada atendimento da Informática, do Volt e do Vigia.", topico: "" },
    { id: "resumo", ic: "☀️", nome: "Resumo do dia às 8h", sub: "Prazos do dia, assinaturas vencendo, contas a pagar e receber, parcelas e pós-venda da Sports, festa do dia.", topico: "" },
    { id: "agentes", ic: "🤖", nome: "Tarefas do H4 e do Bob", sub: "Às 8h, no dia da tarefa: \"Só conferir\" (se ainda não está pago) e \"Só me lembrar\", com as instruções.", topico: "" },
    { id: "pedidoIA", ic: "🤖", nome: "Pedido novo da IA", sub: "Quando a IA do WhatsApp entrega um pedido em /pedidos/.", topico: "PEDIDOS" },
    { id: "sports", ic: "👕", nome: "Encomenda nova na loja Sports", sub: "Confere a cada 30 minutos.", topico: "PEDIDOS" },
    { id: "whatsFila", ic: "🙋", nome: "Cliente pediu uma pessoa no WhatsApp", sub: "Conversa nova esperando na Central do WhatsApp.", topico: "WHATSAPP" },
    { id: "whatsMsg", ic: "💬", nome: "Cliente respondeu na conversa com você", sub: "Mensagem nova numa conversa esperando ou assumida (no máximo 1 aviso a cada 10 minutos por conversa).", topico: "WHATSAPP" },
    { id: "cobAssin", ic: "💰", nome: "Cobrança das assinaturas", sub: "Pagamento ligado sozinho, resumo na véspera do vencimento, quem não pagou depois do dia 15, cliente respondeu à cobrança e conversas paradas no Painel (toda segunda).", topico: "" },
    { id: "grupoDuvida", ic: "👥", nome: "Dúvida no grupo de assinatura", sub: "Alguém perguntou no grupo e o robô não soube responder: você responde lá.", topico: "WHATSAPP" },
    { id: "whatsExcecao", ic: "🚫", nome: "Mensagem de um número das exceções", sub: "Número em 🚫 Exceções da Central do WhatsApp (modo 🔔 Só me avisar): os robôs não respondem (no máximo 1 aviso a cada 10 minutos por número).", topico: "WHATSAPP" },
    { id: "piscina", ic: "🌊", nome: "Piscina", sub: "Nos dias da rotina da piscina (quarta e sexta 18:30, sábado 09:00, domingo 20:00).", topico: "PISCINA" }
];
var POR_ID = {};
TIPOS.forEach(function (t) { POR_ID[t.id] = t; });

export var CH_AVISOS = "avisos:config";
var TOPICO_OK = /^[A-Za-z0-9_-]{1,64}$/;

function varTopico(env, nome) {
    var v = String((env && env["NTFY_TOPICO_" + nome]) || "").trim();
    return TOPICO_OK.test(v) ? v : "";
}

/* O tópico de um tipo de aviso ("" = falta criar a variável no Cloudflare) */
export function topicoDe(env, tipo) {
    var t = POR_ID[tipo] || {};
    if (t.topico === "PISCINA") return varTopico(env, "PISCINA");
    return (t.topico && varTopico(env, t.topico)) || varTopico(env, "TAREFAS");
}

/* Liga/desliga. Tarefas dos eventos e atendimentos ainda obedecem à caixa 🔔 antiga da aba Tarefas (tarefas:avisos);
   a piscina obedece à caixa dela (piscina:config.avisos). */
export async function lerLigados(env) {
    var c = {}, velha = {}, pis = {};
    try { c = JSON.parse((await env.DADOS.get(CH_AVISOS)) || "{}") || {}; } catch (e) { c = {}; }
    try { velha = JSON.parse((await env.DADOS.get("tarefas:avisos")) || "{}") || {}; } catch (e) { velha = {}; }
    try { pis = JSON.parse((await env.DADOS.get("piscina:config")) || "{}") || {}; } catch (e) { pis = {}; }
    var r = {};
    TIPOS.forEach(function (t) {
        if (t.id === "piscina") r[t.id] = pis.avisos !== false;
        else if (typeof c[t.id] === "boolean") r[t.id] = c[t.id];
        else if (t.id === "tarefasEvento" || t.id === "atendimentos") r[t.id] = velha.avisos !== false;
        else r[t.id] = true;
    });
    return r;
}

export async function gravarLigados(env, novo) {
    var c = {};
    try { c = JSON.parse((await env.DADOS.get(CH_AVISOS)) || "{}") || {}; } catch (e) { c = {}; }
    TIPOS.forEach(function (t) {
        if (typeof novo[t.id] !== "boolean" || t.id === "piscina") return;
        c[t.id] = novo[t.id];
    });
    await env.DADOS.put(CH_AVISOS, JSON.stringify(c));
    /* a piscina guarda o liga/desliga na configuração dela */
    if (typeof novo.piscina === "boolean") {
        var pis = {};
        try { pis = JSON.parse((await env.DADOS.get("piscina:config")) || "{}") || {}; } catch (e) { pis = {}; }
        if ((pis.avisos !== false) !== novo.piscina) { pis.avisos = novo.piscina; await env.DADOS.put("piscina:config", JSON.stringify(pis)); }
    }
    /* a caixa 🔔 antiga da aba Tarefas acompanha as tarefas dos eventos */
    if (typeof novo.tarefasEvento === "boolean") await env.DADOS.put("tarefas:avisos", JSON.stringify({ avisos: novo.tarefasEvento }));
    return lerLigados(env);
}

export async function ligado(env, tipo) {
    try { return !!(await lerLigados(env))[tipo]; } catch (e) { return true; }
}

/* Manda o aviso. opcoes.forcar = manda mesmo desligado (botão de teste).
   Devolve { ok, status } ou { ok:false, desligado } / { ok:false, semTopico } — nunca lança erro. */
export async function avisar(env, tipo, msg, opcoes) {
    opcoes = opcoes || {};
    try {
        if (!opcoes.forcar && !(await ligado(env, tipo))) return { ok: false, desligado: true };
        var topico = topicoDe(env, tipo);
        if (!topico) return { ok: false, semTopico: true, erro: "falta o tópico no Cloudflare" };
        var res;
        /* O ntfy.sh limita por IP, e o IP de saída do Cloudflare é dividido com muita gente:
           às vezes volta 429. Cada nova tentativa costuma sair por outro IP. */
        for (var i = 0; i < 3; i++) {
            if (i) await new Promise(function (ok) { setTimeout(ok, 1500 * i); });
            res = await umaVez(topico, msg);
            if (res.ok || (res.status && res.status !== 429 && res.status < 500)) break;
        }
        return res;
    } catch (e) {
        return { ok: false, erro: String(e && e.message || e) };
    }
}

async function umaVez(topico, msg) {
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 8000);
    try {
        var r = await fetch("https://ntfy.sh/", {
            method: "POST", signal: ctl.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.assign({}, msg, { topic: topico }))
        });
        /* O ntfy devolve a mensagem que guardou ({ id, topic, ... }). Só conta como enviado se ela voltar com o mesmo tópico. */
        var corpo = null;
        try { corpo = await r.json(); } catch (e) {}
        var certo = r.ok && corpo && corpo.id && corpo.topic === topico;
        return { ok: !!certo, status: r.status, id: corpo && corpo.id || "", servidor: "ntfy.sh",
            erro: certo ? undefined : (r.ok ? "o ntfy respondeu sem confirmar a mensagem" : (corpo && corpo.error) || "") };
    } catch (e) {
        return { ok: false, erro: String(e && e.message || e) };
    } finally { clearTimeout(tm); }
}

/* Manda depois da resposta (não atrasa a tela). Para avisos que nascem de uma ação (evento novo, pedido, WhatsApp). */
export function avisarDepois(context, tipo, msg) {
    var p = Promise.resolve().then(function () { return avisar(context.env, tipo, msg); }).catch(function () {});
    if (context.waitUntil) context.waitUntil(p);
    return p;
}
