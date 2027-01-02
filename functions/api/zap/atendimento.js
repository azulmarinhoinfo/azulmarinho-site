/* =========================================================
   /api/zap/atendimento — o n8n (IA do WhatsApp) conversa com a Central. Cabeçalho x-ia-chave
   (a mesma chave do /api/ia/pedido, em 💬 Central do WhatsApp › ⚙ Gestão › Ajustes).

   GET  ?numero=5531999998888[&instancia=jarvis]
        → { humano, nao_responder, motivo, ate, status, fila, agente }
          humano = nao_responder = true: alguém do site está atendendo (ou o cliente está na fila esperando uma pessoa)
          → o H4 NÃO responde nem manda menu. Sem conversa aberta: false. ate = até quando vale (ms), 24 h depois da
          última mensagem de quem atende; passou disso volta sozinho para o H4. Número com ou sem o 9 dá no mesmo.
   POST { numero, instancia?, nome?, fila: "informatica" | "vigia" | "volt" | "sports" | "assinaturas" (ou o assunto como o cliente disse),
          humano?: true }
        → marca a fila da conversa pelo assunto que o cliente escolheu; humano: true = "quero falar com uma pessoa":
          a conversa vai para a fila como "aguardando" e aparece no painel de Atendimento.
          humano: false = devolve a conversa ao H4 (a IA volta a responder).
   🤖 ENCAMINHAR (Farley, 27/dez/2026: "o robô identificou o assunto, já pegou todas as informações, aí manda para a fila"):
   POST { numero, instancia?, nome?, assunto, resumo, encaminhar: true }
        assunto: "informatica" | "vigia" (ou "seguranca") | "volt" (ou "eletrica"/"automacao") | "sports" (ou "camisas")
                 | "assinaturas" | "nao_identificado" (insistiu e não descobriu). Assunto que não bate com nenhuma fila
                 vai para ❓ Não identificados.
        resumo:  o que a pessoa quer, em poucas linhas (até 600 letras) — aparece no topo da conversa na Central.
        → a conversa vai para a fila do assunto como "aguardando" (o H4 para de responder) e o Farley recebe o aviso.
        Mandar resumo já conta como encaminhar. Responde { ok, status, fila, humano, resumo }.
   Nunca devolve horários nem mensagens.
   ========================================================= */

import { pausado } from "../../../lib/pausa-geral.js";
import { json } from "../../../lib/acesso.js";
import { lerConfig } from "../../../lib/pedidos.js";
import { avisarDepois } from "../../../lib/avisos.js";
import { lerCfg, banco, convAberta, novaConv, evento, filaDe, soNumero, chaveConfere, agora, fimHumano, FILA_NAO_ID } from "../../../lib/zap-central.js";

async function base(context) {
    var env = context.env;
    if (!env.DADOS) return { r: json({ erro: "sem KV" }, 503) };
    var pc = await lerConfig(env);
    if (!chaveConfere(context.request.headers.get("x-ia-chave"), pc.chave)) return { r: json({ erro: "Chave errada." }, 401) };
    var db = await banco(env);
    if (!db) return { r: json({ erro: "O banco do WhatsApp (ZAPDB) ainda não está ligado ao site." }, 503) };
    return { env: env, db: db };
}

export async function onRequestGet(context) {
    var b = await base(context); if (b.r) return b.r;
    var u = new URL(context.request.url), numero = soNumero(u.searchParams.get("numero"));
    if (!numero) return json({ erro: "Falta o número." }, 400);
    if (await pausado(context.env)) return json({ humano: false, nao_responder: true, motivo: "⏸️ pausa geral dos envios automáticos", ate: 0, status: "", fila: "", agente: "" });
    var c = await convAberta(b.db, numero, (u.searchParams.get("instancia") || "").slice(0, 60));
    if (!c) return json({ humano: false, nao_responder: false, motivo: "", ate: 0, status: "", fila: "", agente: "" });
    var h = c.status === "humano" || c.status === "aguardando";
    return json({ humano: h, nao_responder: h, motivo: c.status === "humano" ? "pessoa atendendo pela Central" : c.status === "aguardando" ? "cliente esperando uma pessoa" : "",
        ate: h ? await fimHumano(b.db, c) : 0, status: c.status, fila: c.fila || "", agente: c.agente ? "pessoa" : "" });
}

export async function onRequestPost(context) {
    var b = await base(context); if (b.r) return b.r;
    var corpo; try { corpo = await context.request.json(); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    var numero = soNumero(corpo.numero || corpo.telefone), inst = String(corpo.instancia || "").slice(0, 60);
    if (!numero) return json({ erro: "Falta o número." }, 400);
    var cfg = await lerCfg(b.env), pedido = corpo.assunto || corpo.fila || corpo.segmento, fila = filaDe(cfg, pedido);
    var resumo = String(corpo.resumo || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 600);
    var sim = function (v) { return v === true || v === "true" || v === 1 || v === "1"; };
    var encaminhar = sim(corpo.encaminhar) || !!resumo;
    /* Encaminhando sem assunto conhecido: ❓ Não identificados */
    if (encaminhar && !fila) fila = filaDe(cfg, FILA_NAO_ID) || FILA_NAO_ID;
    var c = await convAberta(b.db, numero, inst);
    if (!c) c = await novaConv(b.db, { inst: inst, numero: numero, nome: String(corpo.nome || "").slice(0, 80), fila: fila, status: "ia" });
    var sets = [], vals = [c.id], t = agora();
    /* Uma pessoa já está atendendo: o robô não troca a fila dela */
    if (fila && fila !== c.fila && !(encaminhar && c.status === "humano")) { sets.push("fila = ?" + (vals.push(fila))); await evento(b.db, c.id, "fila", "IA", fila); }
    if (corpo.nome && !c.nome) sets.push("nome = ?" + (vals.push(String(corpo.nome).slice(0, 80))));
    if (resumo && resumo !== c.resumo) { sets.push("resumo = ?" + (vals.push(resumo))); await evento(b.db, c.id, "resumo", "IA", resumo); }
    if ((sim(corpo.humano) || encaminhar) && c.status === "ia") {
        sets.push("status = 'aguardando'", "aguardando_desde = ?" + (vals.push(t))); await evento(b.db, c.id, encaminhar ? "encaminhou" : "pediu_humano", "IA", encaminhar ? (fila || c.fila || "") : "");
        /* 🔔 Aviso no celular do Farley: conversa esperando na Central (liga/desliga em /avisos/) */
        var fq = (cfg.filas || []).filter(function (x) { return x.id === (fila || c.fila); })[0];
        avisarDepois(context, "whatsFila", { title: "🙋 " + (corpo.nome || c.nome || "Cliente") + (encaminhar ? " · " + (fq ? fq.ic + " " + fq.nome : "Central") : " quer falar com uma pessoa"),
            message: resumo ? resumo.slice(0, 140) : (fq ? fq.ic + " " + fq.nome : "Central do WhatsApp") + " · esperando atendimento", tags: ["raising_hand"], priority: 5,
            click: "https://azulmarinhoinfo.com.br/whatsapp/" });
    }
    /* humano: false = devolve ao H4 (ex.: comando "fim" no n8n): a IA volta a responder */
    else if ((corpo.humano === false || corpo.humano === "false") && (c.status === "aguardando" || c.status === "humano")) { sets.push("status = 'ia'", "agente = ''"); await evento(b.db, c.id, "devolveu", "IA", "H4"); }
    if (sets.length) { sets.push("atualizada = ?" + (vals.push(t))); await b.db.prepare("UPDATE conversas SET " + sets.join(", ") + " WHERE id = ?1").bind(...vals).run(); }
    var d = await b.db.prepare("SELECT status, fila, resumo FROM conversas WHERE id = ?1").bind(c.id).first();
    return json({ ok: true, status: d.status, fila: d.fila || "", humano: d.status === "humano" || d.status === "aguardando", resumo: d.resumo || "" });
}
