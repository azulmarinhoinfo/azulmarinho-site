/* =========================================================
   💬 CENTRAL DO WHATSAPP — ATENDIMENTO PELO SITE (Farley, 24/dez/2026)
   "eu respondo no meu site e ele manda para o WhatsApp, e no meu site recebe também o retorno dos clientes"
   "central de WhatsApp com 3 painéis, de monitoramento, de atendimento e de gestão... filas de atendimento...
    nessa fila eu consigo definir se eu ou a Nayane pode atender, ou se os 2"

   Caminho das mensagens:
     cliente → WhatsApp → Evolution (VPS) → POST /api/zap/entrada?k=<chave de entrada>   (webhook "messages.upsert")
     site    → POST <Evolution>/message/sendText/<instância> (cabeçalho apikey)            (resposta de quem atende)
     n8n/IA  → POST /api/zap/atendimento (x-ia-chave)  marca a fila pelo assunto que o cliente escolheu, ou pede um humano
               GET  /api/zap/atendimento?numero=...    "tem humano nessa conversa?" — se humano = true, a IA NÃO responde

   Onde fica cada coisa (nada disso vai para o GitHub):
     D1 (binding ZAPDB, banco azulmarinho-whatsapp)   conversas, mensagens, eventos (quem assumiu/finalizou) e presença
     KV DADOS → whats:central   { filas:[{id, nome, ic, quem:["admin","<id do operador>"], seg}],
                                  evo:{ url, chave, insts:[nomes das instâncias] }, entrada (chave do webhook) }
   Situação da conversa: "ia" (a IA está atendendo) → "aguardando" (pediu humano / caiu na fila) → "humano" (alguém assumiu)
                         → "finalizada". Mensagem nova depois de finalizada abre uma conversa nova.
   ========================================================= */

export var CH_WCFG = "whats:central";
export var STATUS_C = ["ia", "aguardando", "humano", "finalizada"];
var FILA_OK = /^[a-z0-9-]{2,30}$/;

export var FILAS_PADRAO = [
    { id: "informatica", nome: "Informática", ic: "💻", quem: ["admin"], seg: "informatica" },
    { id: "vigia", nome: "Vigia", ic: "🛡️", quem: ["admin"], seg: "seguranca" },
    { id: "volt", nome: "Volt", ic: "⚡", quem: ["admin"], seg: "automacao" },
    { id: "sports", nome: "Sports", ic: "👕", quem: ["admin"], seg: "sports" },
    { id: "assinaturas", nome: "Assinaturas", ic: "📺", quem: ["admin"], seg: "assinaturas" },
    { id: "geral", nome: "Geral", ic: "💬", quem: ["admin"], seg: "" },
    { id: "nao-identificados", nome: "Não identificados", ic: "❓", quem: ["admin"], seg: "" }
];
/* ❓ Fila "Não identificados" (Farley, 27/dez/2026): o robô insistiu e não descobriu o assunto → vai para cá.
   Sempre existe, mesmo nas filas já salvas em ⚙ Gestão (lerCfg põe no fim se faltar). */
export var FILA_NAO_ID = "nao-identificados";

/* 🤖 Assunto que o robô (H4) manda ao encaminhar → fila. Aceita os nomes antigos e os do segmento.
   Cada assunto aponta para o id da fila ou o segmento dela (a fila pode ter sido renomeada em ⚙ Gestão). */
var ASSUNTOS = {
    informatica: ["informatica"], computador: ["informatica"], notebook: ["informatica"], pc: ["informatica"], ti: ["informatica"], suporte: ["informatica"],
    vigia: ["vigia", "seguranca"], seguranca: ["vigia", "seguranca"], camera: ["vigia", "seguranca"], cameras: ["vigia", "seguranca"], cftv: ["vigia", "seguranca"], alarme: ["vigia", "seguranca"],
    volt: ["volt", "automacao"], eletrica: ["volt", "automacao"], automacao: ["volt", "automacao"], eletricista: ["volt", "automacao"],
    sports: ["sports"], camisa: ["sports"], camisas: ["sports"], loja: ["sports"],
    assinaturas: ["assinaturas"], assinatura: ["assinaturas"], sky: ["assinaturas"], tv: ["assinaturas"],
    geral: ["geral"], farley: ["geral"], eventos: ["eventos"], evento: ["eventos"], festa: ["eventos"],
    nao_identificado: [FILA_NAO_ID], nao_identificados: [FILA_NAO_ID], naoidentificado: [FILA_NAO_ID], nao: [FILA_NAO_ID], outros: [FILA_NAO_ID], outro: [FILA_NAO_ID],
    excecao: [FILA_NAO_ID], indefinido: [FILA_NAO_ID], desconhecido: [FILA_NAO_ID]
};

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
export function normal(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
export function agora() { return Date.now(); }
export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function soNumero(t) { var d = String(t || "").split("@")[0].replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d.slice(0, 15); }

/* ⚙ A configuração da Central fica no D1 (ZAPDB, tabela cfg) desde 25/dez/2026: o KV pode devolver a versão antiga por
   até 1 minuto depois de gravar, e um "Salvar" em seguida (ex.: Filas logo depois da Conexão) gravava por cima e apagava
   o endereço e a chave do Evolution. No D1 a leitura é sempre a mais nova. Sem D1, segue no KV como antes. */
async function cfgDb(env) { try { return await banco(env); } catch (e) { return null; } }
export async function lerCfg(env) {
    var c = null, db = await cfgDb(env);
    if (db) { try { var r = await db.prepare("SELECT valor FROM cfg WHERE chave = ?1").bind(CH_WCFG).first(); if (r) c = JSON.parse(r.valor || "null"); } catch (e) {} }
    if (!c) { try { c = JSON.parse((await env.DADOS.get(CH_WCFG)) || "null"); } catch (e) {} }
    c = c && typeof c === "object" ? c : {};
    if (!Array.isArray(c.filas) || !c.filas.length) c.filas = FILAS_PADRAO.map(function (f) { return Object.assign({}, f, { quem: f.quem.slice() }); });
    /* 🎉 Fila "Eventos" do Bob (28/dez/2026, lib/zap-eventos.js): sempre existe, como a dos não identificados */
    if (!c.filas.some(function (f) { return f.id === "eventos"; })) c.filas.push({ id: "eventos", nome: "Eventos", ic: "🎉", quem: ["admin"], seg: "eventos", inst: "azulmarinho-eventos" });
    if (!c.filas.some(function (f) { return f.id === FILA_NAO_ID; })) c.filas.push({ id: FILA_NAO_ID, nome: "Não identificados", ic: "❓", quem: ["admin"], seg: "" });
    if (!c.evo || typeof c.evo !== "object") c.evo = {};
    if (!Array.isArray(c.evo.insts)) c.evo.insts = [];
    return c;
}
export async function gravarCfg(env, c) {
    var db = await cfgDb(env), t = JSON.stringify(c);
    if (db) await db.prepare("INSERT INTO cfg (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?2").bind(CH_WCFG, t).run();
    await env.DADOS.put(CH_WCFG, t);
}
export function limparFilas(l) {
    var vistos = {};
    return (Array.isArray(l) ? l : []).slice(0, 30).map(function (f) {
        f = f || {}; var nome = linha(f.nome, 40); if (!nome) return null;
        var id = FILA_OK.test(f.id || "") ? f.id : normal(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || novoId();
        if (vistos[id]) return null; vistos[id] = 1;
        return { id: id, nome: nome, ic: linha(f.ic, 4) || "💬", quem: (Array.isArray(f.quem) ? f.quem : []).map(String).filter(function (x, i, a) { return /^[a-z0-9-]{1,40}$/.test(x) && a.indexOf(x) === i; }).slice(0, 10),
            seg: linha(f.seg, 20), inst: linha(f.inst, 60) };
    }).filter(Boolean);
}
/* Fila pelo nome que a IA mandou ("informática", "assinatura", "Volt"...) */
export function filaDe(cfg, v) {
    var n = normal(v); if (!n) return "";
    var k = n.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), alvo = ASSUNTOS[k] || ASSUNTOS[k.split("_")[0]];
    if (alvo) {
        var fa = cfg.filas.filter(function (x) { return x.id === alvo[0]; })[0] || (alvo[1] && cfg.filas.filter(function (x) { return x.seg === alvo[1]; })[0]);
        if (fa) return fa.id;
    }
    var f = cfg.filas.filter(function (x) { return x.id === n || normal(x.nome) === n; })[0]
        || cfg.filas.filter(function (x) { var a = normal(x.nome); return a && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0); })[0];
    return f ? f.id : "";
}
export function podeAtender(cfg, fila, eu) {
    if (eu === "admin") return true;
    var f = cfg.filas.filter(function (x) { return x.id === fila; })[0];
    return !!(f && f.quem.indexOf(eu) >= 0);
}

/* ---------- Banco (D1) ---------- */
var PRONTO = false;
export async function banco(env) {
    var db = env.ZAPDB;
    if (!db) return null;
    if (!PRONTO) {
        await db.batch([
            db.prepare("CREATE TABLE IF NOT EXISTS conversas (id TEXT PRIMARY KEY, inst TEXT, numero TEXT, nome TEXT, fila TEXT, status TEXT, agente TEXT, criada INTEGER, atualizada INTEGER, ult_msg TEXT, ult_de TEXT, ult_em INTEGER, nao_lidas INTEGER DEFAULT 0, aguardando_desde INTEGER, assumida_em INTEGER, primeira_resp INTEGER, finalizada_em INTEGER, finalizou TEXT)"),
            db.prepare("CREATE INDEX IF NOT EXISTS conv_num ON conversas (numero, status)"),
            db.prepare("CREATE INDEX IF NOT EXISTS conv_st ON conversas (status, atualizada)"),
            db.prepare("CREATE TABLE IF NOT EXISTS mensagens (id INTEGER PRIMARY KEY AUTOINCREMENT, conv TEXT, ext TEXT, de TEXT, autor TEXT, texto TEXT, tipo TEXT, em INTEGER)"),
            db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS msg_ext ON mensagens (ext)"),
            db.prepare("CREATE INDEX IF NOT EXISTS msg_conv ON mensagens (conv, id)"),
            db.prepare("CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, conv TEXT, tipo TEXT, autor TEXT, em INTEGER, info TEXT)"),
            db.prepare("CREATE INDEX IF NOT EXISTS ev_conv ON eventos (conv, id)"),
            db.prepare("CREATE TABLE IF NOT EXISTS presenca (usuario TEXT PRIMARY KEY, nome TEXT, status TEXT, visto INTEGER)"),
            db.prepare("CREATE TABLE IF NOT EXISTS cfg (chave TEXT PRIMARY KEY, valor TEXT)")
        ]);
        /* 📎 26/dez/2026: coluna da mídia (foto, áudio, vídeo, documento) — lib/zap-midia.js. Já existindo, dá erro e segue. */
        try { await db.prepare("ALTER TABLE mensagens ADD COLUMN midia TEXT").run(); } catch (e) {}
        /* 🤖 27/dez/2026: resumo do que a pessoa quer, que o robô manda ao encaminhar para a fila (/api/zap/atendimento) */
        try { await db.prepare("ALTER TABLE conversas ADD COLUMN resumo TEXT").run(); } catch (e) {}
        PRONTO = true;
    }
    return db;
}
/* 📱 O mesmo celular com e sem o 9 (Farley, 26/dez/2026: chamou a Nayane pela Central com o 9 e a resposta dela chegou
   do WhatsApp sem o 9: virou outra conversa e o H4 respondeu). 55 + DDD + 9 + 8 dígitos = 55 + DDD + 8 dígitos. */
export function variantes(n) {
    n = String(n || "");
    if (/^55\d{11}$/.test(n) && n.charAt(4) === "9") return [n, n.slice(0, 4) + n.slice(5)];
    if (/^55\d{10}$/.test(n) && /[6-9]/.test(n.charAt(4))) return [n, n.slice(0, 4) + "9" + n.slice(4)];
    return [n];
}
/* ⏱ Atendimento por pessoa vale até 24 h depois da última mensagem de quem atende (ou de quando assumiu / entrou na fila).
   Passou disso, a conversa volta para o H4 sozinha (igual à regra do H4). */
export var HUMANO_MS = 24 * 3600000;
export async function fimHumano(db, c) {
    if (!c || (c.status !== "humano" && c.status !== "aguardando")) return 0;
    var r = await db.prepare("SELECT MAX(em) AS em FROM mensagens WHERE conv = ?1 AND de = 'agente'").bind(c.id).first();
    return Math.max((r && r.em) || 0, c.assumida_em || 0, c.aguardando_desde || 0, c.criada || 0) + HUMANO_MS;
}
/* Conversa aberta do número. Se uma pessoa está atendendo (ou o cliente espera uma pessoa), é essa, em qualquer instância:
   o H4 não pode entrar. Senão, a da mesma instância (como antes). */
export async function convAberta(db, numero, inst) {
    var v = variantes(numero);
    var rs = (await db.prepare("SELECT * FROM conversas WHERE numero IN (" + v.map(function (x, i) { return "?" + (i + 1); }).join(",") + ") AND status != 'finalizada' ORDER BY criada DESC LIMIT 10")
        .bind(...v).all()).results || [];
    if (!rs.length) return null;
    var hum = rs.filter(function (c) { return c.status === "humano" || c.status === "aguardando"; });
    hum.sort(function (a, b) { return (b.inst === inst) - (a.inst === inst); });
    for (var i = 0; i < hum.length; i++) {
        var c = hum[i];
        if (agora() < await fimHumano(db, c)) return c;
        await db.prepare("UPDATE conversas SET status = 'ia', agente = '', atualizada = ?2 WHERE id = ?1").bind(c.id, agora()).run();
        await evento(db, c.id, "devolveu", "24 h sem resposta", "H4");
        c.status = "ia"; c.agente = "";
    }
    if (inst) return rs.filter(function (c) { return c.inst === inst; })[0] || null;
    return rs[0];
}
export async function novaConv(db, o) {
    var t = agora(), c = { id: novoId(), inst: o.inst || "", numero: o.numero, nome: o.nome || "", fila: o.fila || "", status: o.status || "ia", agente: o.agente || "", criada: t, atualizada: t,
        aguardando_desde: o.status === "aguardando" ? t : null, assumida_em: o.status === "humano" ? t : null };
    await db.prepare("INSERT INTO conversas (id, inst, numero, nome, fila, status, agente, criada, atualizada, nao_lidas, aguardando_desde, assumida_em) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,0,?10,?11)")
        .bind(c.id, c.inst, c.numero, c.nome, c.fila, c.status, c.agente, t, t, c.aguardando_desde, c.assumida_em).run();
    return c;
}
export async function evento(db, conv, tipo, autor, info) {
    await db.prepare("INSERT INTO eventos (conv, tipo, autor, em, info) VALUES (?1,?2,?3,?4,?5)").bind(conv, tipo, autor || "", agora(), info || "").run();
}
/* Guarda a mensagem (uma vez só, pelo id do WhatsApp) e atualiza a conversa.
   Devolve o número da mensagem no banco (ou false se ela já estava guardada). m.midia: objeto de lib/zap-midia.js */
export async function guardarMsg(db, conv, m) {
    var t = m.em || agora();
    /* Uma vez só, pelo id do WhatsApp, mesmo se o nome da instância vier diferente (ex.: o n8n repassa sem "instance") */
    if (m.ext) {
        var idw = String(m.ext).split(":").pop();
        var ja = await db.prepare("SELECT id FROM mensagens WHERE ext = ?1 OR ext = ?2 OR ext LIKE ?3").bind(m.ext, idw, "%:" + idw).first();
        if (ja) return false;
    }
    var ins = await db.prepare("INSERT INTO mensagens (conv, ext, de, autor, texto, tipo, em, midia) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)").bind(conv.id, m.ext || null, m.de, m.autor || "", String(m.texto || "").slice(0, 8000), m.tipo || "texto", t, m.midia ? JSON.stringify(m.midia) : null).run();
    var lida = m.de === "cliente" ? 1 : 0;
    await db.prepare("UPDATE conversas SET ult_msg = ?2, ult_de = ?3, ult_em = ?4, atualizada = ?4, nao_lidas = nao_lidas + ?5" + (m.nome ? ", nome = CASE WHEN nome = '' OR nome IS NULL THEN ?6 ELSE nome END" : "") + " WHERE id = ?1")
        .bind(...[conv.id, String(m.texto || "").slice(0, 160), m.de, t, lida].concat(m.nome ? [m.nome] : [])).run();
    return (ins && ins.meta && ins.meta.last_row_id) || true;
}

/* Texto da mensagem do Evolution (webhook messages.upsert) */
export function textoEvo(msg) {
    msg = msg || {};
    /* Temporária, visualização única ou documento com legenda: a mensagem de verdade vem dentro */
    for (var w = 0; w < 4; w++) {
        var emb = msg.ephemeralMessage || msg.viewOnceMessage || msg.viewOnceMessageV2 || msg.viewOnceMessageV2Extension || msg.documentWithCaptionMessage;
        if (emb && emb.message) msg = emb.message; else break;
    }
    if (msg.conversation) return { t: msg.conversation, tipo: "texto" };
    if (msg.extendedTextMessage) return { t: msg.extendedTextMessage.text || "", tipo: "texto" };
    if (msg.imageMessage) return { t: "📷 Foto" + (msg.imageMessage.caption ? ": " + msg.imageMessage.caption : ""), tipo: "foto" };
    if (msg.videoMessage) return { t: "🎬 Vídeo" + (msg.videoMessage.caption ? ": " + msg.videoMessage.caption : ""), tipo: "video" };
    if (msg.ptvMessage) return { t: "🎬 Vídeo", tipo: "video" };
    if (msg.audioMessage) return { t: "🎤 Áudio", tipo: "audio" };
    if (msg.documentMessage) return { t: "📄 " + (msg.documentMessage.fileName || "Documento") + (msg.documentMessage.caption ? ": " + msg.documentMessage.caption : ""), tipo: "doc" };
    if (msg.stickerMessage) return { t: "Figurinha", tipo: "figurinha" };
    if (msg.locationMessage) return { t: "📍 Localização", tipo: "local" };
    if (msg.contactMessage) return { t: "👤 Contato: " + (msg.contactMessage.displayName || ""), tipo: "contato" };
    if (msg.buttonsResponseMessage) return { t: msg.buttonsResponseMessage.selectedDisplayText || "", tipo: "texto" };
    if (msg.listResponseMessage) return { t: msg.listResponseMessage.title || "", tipo: "texto" };
    return null;
}

/* 👥 Grupos (29/dez/2026): o id do grupo ("120363...@g.us" ou "5531...-1612...@g.us") vira o "numero" da conversa */
export function jidGrupo(jid) { jid = String(jid || "").trim(); return /^[\d-]{6,60}@g\.us$/.test(jid) ? jid : ""; }
export function ehGrupo(c) { return !!c && (c.status === "grupo" || /@g\.us$/.test(String(c.numero || ""))); }
/* Nome do grupo no Evolution (só leitura: GET /group/findGroupInfos/<instância>?groupJid=...) */
export async function nomeGrupoEvo(cfg, inst, jid) {
    var e = cfg.evo || {};
    inst = inst || (e.insts || [])[0];
    if (!e.url || !e.chave || !inst || !jidGrupo(jid)) return "";
    var url = String(e.url).replace(/\/+$/, "") + "/group/findGroupInfos/" + encodeURIComponent(inst) + "?groupJid=" + encodeURIComponent(jid);
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 8000);
    try {
        var r = await fetch(url, { headers: { apikey: e.chave }, signal: ctl.signal });
        if (!r.ok) return "";
        var d = await r.json(); if (Array.isArray(d)) d = d[0] || {};
        return String((d && (d.subject || d.name)) || "").replace(/\s+/g, " ").trim().slice(0, 80);
    } catch (x) { return ""; } finally { clearTimeout(tm); }
}

/* Envia pelo Evolution (v2: {number, text}; v1: {number, textMessage:{text}}) */
export async function enviarEvo(cfg, inst, numero, texto) {
    var e = cfg.evo || {};
    if (!e.url || !e.chave) throw new Error("Falta ligar o Evolution em ⚙ Gestão › Conexão (endereço e chave).");
    inst = inst || (e.insts || [])[0];
    if (!inst) throw new Error("Falta o nome da instância do Evolution em ⚙ Gestão › Conexão.");
    var url = String(e.url).replace(/\/+$/, "") + "/message/sendText/" + encodeURIComponent(inst);
    /* Evolution v2: {number, text}; se recusar o formato (400), tenta o da v1: {number, textMessage:{text}} */
    async function manda(corpo) {
        var r0; try { r0 = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", apikey: e.chave }, body: JSON.stringify(corpo) }); }
        catch (x) { throw new Error("Não consegui falar com o Evolution (" + String(x && x.message || x).slice(0, 80) + "). Confira o endereço em ⚙ Gestão › Conexão."); }
        var d0 = null; try { d0 = await r0.json(); } catch (x) {}
        return { r: r0, d: d0 };
    }
    var res = await manda({ number: numero, text: texto });
    if (res.r.status === 400) { var res1 = await manda({ number: numero, textMessage: { text: texto } }); if (res1.r.ok) res = res1; }
    var r = res.r, d = res.d;
    if (r.status === 401 || r.status === 403) throw new Error("O Evolution recusou a chave (" + r.status + "). Confira a chave da API em ⚙ Gestão › Conexão.");
    if (r.status === 404) throw new Error("O Evolution não achou a instância \"" + inst + "\" (404). Confira o nome da instância em ⚙ Gestão › Conexão.");
    if (!r.ok) throw new Error("O Evolution não aceitou o envio (" + r.status + ")" + (d && (d.message || d.error) ? ": " + String(d.message || d.error).slice(0, 160) : "") + ".");
    return { ext: d && d.key && d.key.id ? String(d.key.id) : "", inst: inst };
}

export function chaveConfere(dada, certa) {
    dada = String(dada || ""); certa = String(certa || "");
    if (!certa || certa.length < 24 || dada.length !== certa.length) return false;
    var dif = 0;
    for (var i = 0; i < certa.length; i++) dif |= dada.charCodeAt(i) ^ certa.charCodeAt(i);
    return dif === 0;
}
