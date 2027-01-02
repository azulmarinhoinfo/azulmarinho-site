/* =========================================================
   📣 CAMPANHAS DO WHATSAPP (Farley, 25/dez/2026)
   "um lugar no site que eu crio campanhas... definir se eu quero todos os meus contatos, ou se eu seleciono alguns
    contatos, até uma parte que eu consigo importar os meus contatos por CSV ou por bloco de notas... Eu crio a campanha
    lá e já disparo manualmente. Com a opção de mídias"
   "cobrança assinatura... no dia 5 faz esse lembrete. Depois vai ter uma cobrança de novo no dia 10 para aqueles que
    ainda não pagou... Deixar o Jarvis como o responsável... opção de fazer isso automático, ou a opção de eu ativar"

   Página: /whatsapp/campanhas/   API: /api/campanhas (só o administrador)   Mídia aberta: /api/campanha-midia?id=
   Saída: a MESMA fila que o n8n já lê (POST /api/zap/proximo e /api/zap/feito):
     cada campanha escolhe o agente: 🎉 Sexta-feira (31 99964-6857) ou 💼 Jarvis (31 98883-6857).
     item: { id: "camp|<campanha>|<rodada>|<k>", numero, texto, nome, tipo: "campanha", midia?: { url, tipo, mimetype, nome } }
       midia.tipo = "image" | "video" | "document"; com mídia, "texto" vai como legenda (caption).
   TRAVAS:
     - nada sai sem o Farley apertar 🚀 Disparar na página (a campanha nasce como rascunho);
     - só sai com o agente da campanha no ✅ Ligado em /whatsapp/#robos (no 🧪 Teste só o botão de teste, só para o número de teste);
     - item entregue ao n8n fica reservado 30 min (não volta enquanto o n8n manda); com /api/zap/feito ok, nunca mais volta;
     - 3 falhas → desiste daquele contato; mesmo número só uma vez por campanha; números dos agentes ficam de fora.
   💰 Cobrança de assinatura (tipo "cobranca", Jarvis): etapas no dia 5 (lembrete) e 10 (cobrança), só para quem ainda deve
     nas Assinaturas (lib/caixa.js devedoresAssin). Nasce DESLIGADA. Modo "manual": no dia aparece pronta e ele aperta;
     modo "auto": o Jarvis monta sozinho no dia. Antes de cada envio confere de novo: pagou, sai da fila.
   Onde fica: D1 ZAPDB (tabelas camp, camp_itens, camp_midia; criadas sozinhas). Fotos/vídeos: R2 (binding FOTOS,
   bucket azulmarinho-fotos, pasta campanhas/), com trava para o bucket inteiro nunca passar de 10 GB; sem o binding,
   ficam no KV (cmidia:<id>), no máximo 200 MB. Nada disso vai para o GitHub.
   ========================================================= */

import { numero, agoraBR, lerJSON } from "./zap.js";
import { chaveTel } from "./contatos.js";
import { textoDe, primeiroNome } from "./zap-avulsa.js";
import { NUMERO_AGENTE, configJarvis, CH_JCFG, COBRANCAS_H4 } from "./zap-jarvis.js";
import { devedoresAssin } from "./caixa.js";
import { lerDados as lerAssin } from "./assinaturas.js";
import { lerGrupos, donoDe } from "./zap-grupos.js";

export var AGENTES_C = { sexta: "🎉 Bob (31 99964-6857)", jarvis: "💼 H4 (31 98883-6857)" };
export var MAX_CONTATOS = 3000;
export var MAX_FALHAS_C = 3;
var RESERVA_MIN = 30;
export var LIMITE_R2 = Math.floor(9.5 * 1024 * 1024 * 1024);   // o bucket todo para antes de 10 GB (margem de 0,5 GB)
export var LIMITE_KV = 200 * 1024 * 1024;
export var MAX_MIDIA = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024, document: 16 * 1024 * 1024 };
export var ID_CAMP = /^[a-z0-9]{4,40}$/;
var HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ---------- Banco ---------- */
var PRONTO = false;
export async function bancoC(env) {
    var db = env.ZAPDB;
    if (!db) return null;
    if (!PRONTO) {
        await db.batch([
            db.prepare("CREATE TABLE IF NOT EXISTS camp (id TEXT PRIMARY KEY, titulo TEXT, agente TEXT, tipo TEXT, status TEXT, textos TEXT, midia TEXT, publico TEXT, lista TEXT, de TEXT, ate TEXT, cobranca TEXT, criada INTEGER, atualizada INTEGER, disparada INTEGER)"),
            db.prepare("CREATE TABLE IF NOT EXISTS camp_itens (camp TEXT, rodada TEXT, k TEXT, nome TEXT, numero TEXT, texto TEXT, msg INTEGER, ordem INTEGER, status TEXT, entregue INTEGER, enviado INTEGER, falhas INTEGER DEFAULT 0, erro TEXT, PRIMARY KEY (camp, rodada, k))"),
            db.prepare("CREATE INDEX IF NOT EXISTS camp_itens_st ON camp_itens (camp, status)"),
            db.prepare("CREATE TABLE IF NOT EXISTS camp_midia (id TEXT PRIMARY KEY, nome TEXT, tipo TEXT, mime TEXT, bytes INTEGER, onde TEXT, criada INTEGER)")
        ]);
        PRONTO = true;
    }
    return db;
}

export function novoIdC() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function texto(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u0009\u000B-\u001F]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, max); }
function js(t, p) { try { var v = JSON.parse(t || "null"); return v == null ? p : v; } catch (e) { return p; } }
function reais(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
var FORA = {};
Object.keys(NUMERO_AGENTE).forEach(function (a) { FORA[chaveTel(NUMERO_AGENTE[a])] = 1; });

/* ---------- Campanha ---------- */
export function limparTextos(l) {
    return (Array.isArray(l) ? l : [l]).map(function (t) { return texto(t, 2000); }).filter(Boolean).slice(0, 5);
}
/* Lista de contatos (escolhidos ou importados): só telefone válido, sem repetidos e sem os números dos agentes */
export var JID_GRUPO = /^[\d-]{6,60}@g\.us$/;
export function limparLista(l) {
    var vistos = {}, r = [];
    (Array.isArray(l) ? l : []).forEach(function (c) {
        if (r.length >= MAX_CONTATOS || !c) return;
        /* 💬 Grupo do WhatsApp (02/jan/2027): { nome, grupo: "<id>@g.us" } — vai uma vez para o grupo, pelo robô dono dele */
        if (c.grupo) { var j = String(c.grupo); if (JID_GRUPO.test(j) && !vistos["g" + j]) { vistos["g" + j] = 1; r.push({ nome: linha(c.nome, 80), grupo: j }); } return; }
        var d = String(c.tel || c.numero || "").replace(/\D/g, ""), k = chaveTel(d);
        if (!k || d.length < 10 || vistos[k] || FORA[k]) return;
        vistos[k] = 1;
        r.push({ nome: linha(c.nome, 60), tel: d.slice(0, 15) });
    });
    return r;
}
/* 📎 Mídias da campanha (02/jan/2027: "enviar mais de uma imagem aleatória"): a coluna midia guarda uma (antigo) ou uma lista */
export function midiasDe(v) {
    var m = typeof v === "string" ? js(v, null) : v;
    return (Array.isArray(m) ? m : m ? [m] : []).filter(function (x) { return x && x.id; }).slice(0, 5);
}
/* Cada pessoa recebe UMA das mídias, sorteada pelo número dela (a mesma pessoa sempre a mesma; pessoas diferentes, fotos diferentes) */
export function midiaDaPessoa(ms, k, extra) {
    if (!ms.length) return null;
    var s = String(k || "") + "|" + (extra || ""), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return ms[h % ms.length];
}
export function linhaParaPagina(c) {
    var ms = midiasDe(c.midia);
    var o = {
        id: c.id, titulo: c.titulo, agente: c.agente, tipo: c.tipo, status: c.status, textos: js(c.textos, []), midia: ms[0] || null, midias: ms,
        publico: c.publico, de: c.de, ate: c.ate, criada: c.criada, atualizada: c.atualizada, disparada: c.disparada
    };
    if (c.tipo === "cobranca") o.cobranca = js(c.cobranca, null);
    else o.lista = js(c.lista, []);
    return o;
}
export function horaOk(h, p) { return HORA.test(h || "") ? h : p; }

/* ---------- 💰 Cobrança de assinatura (pronta, desligada) ---------- */
export var COBRANCA_ID = "cobrancaassin";
export var COBRANCA_PADRAO = {
    ligada: false,
    modo: "manual",                         // "manual": no dia aparece pronta e o Farley aperta | "auto": o Jarvis dispara sozinho no dia
    etapas: [
        { id: "d5", dia: 5, nome: "🔔 Lembrete (dia 5)", textos: [
            "Olá, {nome}! Aqui é o H4, assistente virtual da Azul Marinho. 🤖\n\nPassando para lembrar que o pagamento da sua assinatura ({servicos}), no valor de *{valor}*, vence no dia *10*.{pix}\n\nSe já pagou, pode desconsiderar. Qualquer dúvida, é só responder aqui. Obrigado!"
        ] },
        { id: "d10", dia: 10, nome: "💰 Cobrança (dia 10)", textos: [
            "Olá, {nome}! Aqui é o H4, assistente virtual da Azul Marinho. 🤖\n\nO pagamento da sua assinatura ({servicos}), no valor de *{valor}*, venceu no dia *10* e ainda não encontrei o seu pagamento aqui.{pix}\n\nSe já pagou, me mande o comprovante por aqui que eu aviso a equipe. Se precisar combinar outra data, é só responder. Obrigado!"
        ] }
    ]
};
export function limparCobranca(c, antes) {
    c = c && typeof c === "object" ? c : {};
    var b = antes || COBRANCA_PADRAO;
    var et = b.etapas.map(function (e) {
        var n = (Array.isArray(c.etapas) ? c.etapas : []).filter(function (x) { return x && x.id === e.id; })[0] || {};
        var tx = limparTextos(n.textos);
        return { id: e.id, dia: e.dia, nome: e.nome, textos: tx.length ? tx : e.textos.slice() };
    });
    return { ligada: c.ligada === true, modo: c.modo === "auto" ? "auto" : "manual", etapas: et, ligadaEm: c.ligada === true ? (c.ligadaEm || agoraBR()) : "" };
}
export async function garantirCobranca(db) {
    var c = await db.prepare("SELECT id FROM camp WHERE id = ?1").bind(COBRANCA_ID).first();
    if (c) return;
    var t = Date.now();
    await db.prepare("INSERT OR IGNORE INTO camp (id, titulo, agente, tipo, status, textos, midia, publico, lista, de, ate, cobranca, criada, atualizada) VALUES (?1,?2,'jarvis','cobranca','pausada','[]','null','devedores','[]','09:00','18:00',?3,?4,?4)")
        .bind(COBRANCA_ID, "💰 Cobrança de assinatura", JSON.stringify(COBRANCA_PADRAO), t).run();
}

/* Quem deve agora nas Assinaturas, por telefone: { k: { nome, numero, total, servicos } } */
export async function devedoresPorTel(env) {
    var as = null; try { as = await lerAssin(env); } catch (e) {}
    var r = {}, pix = as && as.pix && as.pix.chave ? as.pix : null;
    (as ? devedoresAssin(as) : []).forEach(function (p) {
        var k = chaveTel(p.tel), num = numero(p.tel);
        if (!k || FORA[k] || String(p.tel || "").replace(/\D/g, "").length < 10) return;
        var s = p.itens.map(function (x) { return x.nome; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", ");
        if (r[k]) { r[k].total = Math.round((r[k].total + p.total) * 100) / 100; r[k].servicos += ", " + s; return; }
        r[k] = { nome: p.nome, numero: num, total: p.total, servicos: s };
    });
    return { por: r, pix: pix, semTel: as ? devedoresAssin(as).filter(function (p) { return !chaveTel(p.tel); }).map(function (p) { return p.nome; }) : [] };
}
export function textoCobranca(modelo, d, pix) {
    var t = textoDe(modelo, d.nome);
    return t.split("{valor}").join(reais(d.total)).split("{servicos}").join(d.servicos || "assinaturas")
        .split("{pix}").join(pix ? "\n\nPix: " + pix.chave + (pix.nome ? " (" + pix.nome + ")" : "") : "");
}
/* Rodada de uma etapa: "AAAA-MM-d5" */
export function rodadaDe(mes, etapa) { return mes + "-" + etapa.id; }
/* Qual etapa vale hoje (a mais nova que já chegou), ou null. Depois do dia 20 nada sai (fica na tarefa 💰 Pagamentos pendentes). */
export function etapaDeHoje(cob, hoje) {
    var dia = +hoje.slice(8, 10), e = null;
    if (dia > 20) return null;
    cob.etapas.forEach(function (x) { if (dia >= x.dia) e = x; });
    return e;
}
/* Monta a rodada de uma etapa (só quem deve, com telefone). Tira da fila o que sobrou da etapa anterior. */
export async function montarRodada(env, db, etapa, mes) {
    var dv = await devedoresPorTel(env), rod = rodadaDe(mes, etapa), ks = Object.keys(dv.por);
    var ja = await db.prepare("SELECT COUNT(*) AS n FROM camp_itens WHERE camp = ?1 AND rodada = ?2").bind(COBRANCA_ID, rod).first();
    if (ja && ja.n) return { rodada: rod, criados: 0, jaExistia: true };
    var st = [db.prepare("UPDATE camp_itens SET status = 'tirado', erro = 'passou para a etapa seguinte' WHERE camp = ?1 AND rodada LIKE ?2 AND rodada != ?3 AND status IN ('fila','entregue')").bind(COBRANCA_ID, mes + "-%", rod)];
    ks.forEach(function (k, i) {
        var d = dv.por[k];
        st.push(db.prepare("INSERT OR IGNORE INTO camp_itens (camp, rodada, k, nome, numero, texto, msg, ordem, status, falhas) VALUES (?1,?2,?3,?4,?5,'',?6,?7,'fila',0)")
            .bind(COBRANCA_ID, rod, k, d.nome, d.numero, (i % etapa.textos.length) + 1, i));
    });
    for (var i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    await db.prepare("UPDATE camp SET status = 'disparando', disparada = ?2, atualizada = ?2 WHERE id = ?1").bind(COBRANCA_ID, Date.now()).run();
    return { rodada: rod, criados: ks.length, semTel: dv.semTel };
}

/* ---------- Itens de uma campanha comum ---------- */
export async function montarItens(db, c, contatos, rodada) {
    var textos = js(c.textos, []);
    if (!textos.length) return 0;
    var st = [];
    contatos.forEach(function (x, i) {
        var m = (i % textos.length) + 1;
        if (x.grupo) {
            st.push(db.prepare("INSERT OR IGNORE INTO camp_itens (camp, rodada, k, nome, numero, texto, msg, ordem, status, falhas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'fila',0)")
                .bind(c.id, rodada, "g" + x.grupo.replace(/\D/g, ""), x.nome || "Grupo", x.grupo, textoDe(textos[m - 1], ""), m, i));
            return;
        }
        var k = chaveTel(x.tel);
        st.push(db.prepare("INSERT OR IGNORE INTO camp_itens (camp, rodada, k, nome, numero, texto, msg, ordem, status, falhas) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'fila',0)")
            .bind(c.id, rodada, k, x.nome, numero(x.tel), textoDe(textos[m - 1], x.nome), m, i));
    });
    for (var i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    return st.length;
}

/* ---------- O que sai agora (chamado pelo /api/zap/proximo) ----------
   opts: { cabe, cfg (config do agente: modo, numeroTeste), url (do pedido, para o endereço da mídia), porDia?, feitas? } */
export async function pegarCampanhas(env, agente, opts) {
    var db = await bancoC(env);
    var cabe = opts.cabe | 0, modo = opts.cfg && opts.cfg.modo;
    if (!db || cabe <= 0 || modo === "desligado" || !modo) return [];
    var agora = Date.now(), limite = agora - RESERVA_MIN * 60000, hora = agoraBR().slice(11), hoje = agoraBR().slice(0, 10);
    var origem = ""; try { origem = new URL(opts.url).origin; } catch (e) {}
    var camps = (await db.prepare("SELECT * FROM camp WHERE agente = ?1").bind(agente).all()).results || [];
    if (!camps.length) return [];
    var porId = {}; camps.forEach(function (c) { porId[c.id] = c; });

    /* 💼 Jarvis: o limite por dia conta também o que as campanhas mandaram hoje */
    if (opts.porDia) {
        var ini = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10), 3);
        var nh = await db.prepare("SELECT COUNT(*) AS n FROM camp_itens i JOIN camp c ON c.id = i.camp WHERE c.agente = ?1 AND i.status = 'enviado' AND i.enviado >= ?2 AND i.rodada NOT LIKE 't%'").bind(agente, ini).first();
        cabe = Math.min(cabe, opts.porDia - (opts.feitas || 0) - ((nh && nh.n) || 0));
        if (cabe <= 0) return [];
    }

    /* 💰 Cobrança automática: monta a rodada do dia (uma vez por etapa e por mês) */
    var cobC = porId[COBRANCA_ID], cob = cobC ? limparCobranca(js(cobC.cobranca, null)) : null;
    /* 💰 Cobranças fora da fila do H4 (27/dez/2026, COBRANCAS_H4 em lib/zap-jarvis.js): nem monta, nem manda, nem o teste */
    var semCob = agente === "jarvis" && !COBRANCAS_H4;
    if (!semCob && cob && cob.ligada && cob.modo === "auto" && modo === "ligado") {
        var et = etapaDeHoje(cob, hoje);
        if (et) { try { await montarRodada(env, db, et, hoje.slice(0, 7)); cobC.status = "disparando"; } catch (e) {} }
    }

    /* Quem pode sair: testes (rodada "t...") no 🧪 Teste e no ✅ Ligado; o resto só no ✅ Ligado, campanha disparando e no horário dela */
    var vivas = camps.filter(function (c) {
        if (modo !== "ligado" || c.status !== "disparando") return false;
        if (c.tipo === "cobranca" && (semCob || !(cob && cob.ligada))) return false;
        return hora >= horaOk(c.de, "08:00") && hora < horaOk(c.ate, "20:30");
    }).map(function (c) { return c.id; });
    var sql = "SELECT * FROM camp_itens WHERE falhas < " + MAX_FALHAS_C + " AND (status = 'fila' OR (status = 'entregue' AND entregue < ?1)) AND (rodada LIKE 't%'" +
        (vivas.length ? " OR camp IN (" + vivas.map(function (_, i) { return "?" + (i + 2); }).join(",") + ")" : "") + ") ORDER BY rodada LIKE 't%' DESC, ordem LIMIT " + Math.min(50, cabe * 4);
    var stmt = db.prepare(sql);
    var cand = (await stmt.bind.apply(stmt, [limite].concat(vivas)).all()).results || [];
    cand = cand.filter(function (it) { return porId[it.camp] && !(semCob && porId[it.camp].tipo === "cobranca"); });
    if (!cand.length) return [];

    var dv = null, saida = [], marcar = [], vistos = {}, gz = null;
    for (var i = 0; i < cand.length && saida.length < cabe; i++) {
        var it = cand[i], c = porId[it.camp], teste = it.rodada.charAt(0) === "t";
        if (!teste && vistos[it.numero]) continue;            // mesmo número, uma por vez
        var tx = it.texto;
        if (c.tipo === "cobranca" && !teste) {
            if (!dv) dv = await devedoresPorTel(env);
            var d = dv.por[it.k];
            if (!d) { marcar.push(db.prepare("UPDATE camp_itens SET status = 'pago' WHERE camp = ?1 AND rodada = ?2 AND k = ?3").bind(it.camp, it.rodada, it.k)); continue; }
            var et2 = cob.etapas.filter(function (e) { return it.rodada.slice(-e.id.length - 1) === "-" + e.id; })[0] || cob.etapas[0];
            tx = textoCobranca(et2.textos[(it.msg - 1) % et2.textos.length], d, dv.pix);
            it.numero = d.numero;
        }
        if (!tx || !it.numero) continue;
        /* 💬 Grupo do WhatsApp: só sai pelo robô dono do grupo (⚙ Gestão › 👥 Grupos); 🚫 Não mexer ou outro dono = não manda */
        if (JID_GRUPO.test(it.numero)) {
            if (!gz) { try { gz = await lerGrupos(env); } catch (e) { gz = { grupos: {} }; } }
            var dono = donoDe(gz, it.numero), certo = agente === "jarvis" ? "h4" : "bob";
            if (dono !== certo) { marcar.push(db.prepare("UPDATE camp_itens SET status = 'tirado', erro = ?4 WHERE camp = ?1 AND rodada = ?2 AND k = ?3").bind(it.camp, it.rodada, it.k, dono === "nao" ? "grupo está como Não mexer" : "o grupo é do outro robô")); continue; }
        }
        vistos[it.numero] = 1;
        marcar.push(db.prepare("UPDATE camp_itens SET status = 'entregue', entregue = ?4 WHERE camp = ?1 AND rodada = ?2 AND k = ?3").bind(it.camp, it.rodada, it.k, agora));
        var o = { id: "camp|" + it.camp + "|" + it.rodada + "|" + it.k, numero: it.numero, texto: tx, nome: it.nome || "", tipo: "campanha", campanha: c.titulo || "" };
        if (JID_GRUPO.test(it.numero)) o.grupo = true;
        var m = midiaDaPessoa(midiasDe(c.midia), it.k, teste ? it.msg : "");
        if (m && m.id && origem) o.midia = { url: origem + "/api/campanha-midia?id=" + m.id, tipo: m.tipo, mimetype: m.mime, nome: m.nome || "arquivo" };
        saida.push(o);
    }
    if (marcar.length) await db.batch(marcar);
    return saida;
}

/* ---------- /api/zap/feito para ids "camp|..." ---------- */
export async function marcarCampanhas(env, lista) {
    var db = await bancoC(env);
    if (!db) return 0;
    var st = [], agora = Date.now();
    lista.slice(0, 50).forEach(function (r) {
        var p = String(r.id).split("|");
        if (p.length !== 4 || !ID_CAMP.test(p[1])) return;
        var ok = r.ok === true || r.ok === "true";
        if (ok) st.push(db.prepare("UPDATE camp_itens SET status = 'enviado', enviado = ?4, erro = NULL WHERE camp = ?1 AND rodada = ?2 AND k = ?3").bind(p[1], p[2], p[3], agora));
        else st.push(db.prepare("UPDATE camp_itens SET status = CASE WHEN falhas + 1 >= " + MAX_FALHAS_C + " THEN 'falhou' ELSE 'fila' END, falhas = falhas + 1, erro = ?4 WHERE camp = ?1 AND rodada = ?2 AND k = ?3")
            .bind(p[1], p[2], p[3], linha(r.erro, 200) || "falhou"));
    });
    if (st.length) await db.batch(st);
    return st.length;
}

/* ---------- 🧪 Teste: uma mensagem só para o número de teste do agente ---------- */
export async function numeroTesteDe(env, agente) {
    if (agente === "jarvis") return configJarvis(await lerJSON(env.DADOS, CH_JCFG, null)).numeroTeste;
    var c = await lerJSON(env.DADOS, "zap:config", null) || {};
    return numero(c.numeroTeste);
}
export async function modoDe(env, agente) {
    if (agente === "jarvis") return configJarvis(await lerJSON(env.DADOS, CH_JCFG, null)).modo;
    var c = await lerJSON(env.DADOS, "zap:config", null) || {};
    return c.modo === "teste" || c.modo === "ligado" ? c.modo : "desligado";
}

/* ---------- Mídia: R2 (binding FOTOS) ou, sem ele, KV ---------- */
export function r2De(env) { return env.FOTOS || env.MIDIA || null; }
/* Quanto o bucket inteiro ocupa (conta tudo, não só as campanhas; guarda a conta por 1 hora) */
/* ⚡ 02/jan/2027: contar o R2 inteiro levava até 29 s e estourava o limite do plano grátis ao abrir as Campanhas.
   Com "fundo" (o waitUntil da página), a tela usa o número guardado e a conta nova roda por trás (no máximo 1 vez a cada 6 h). */
export async function usoR2(env, forcar, fundo) {
    var r2 = r2De(env); if (!r2) return null;
    var c = await lerJSON(env.DADOS, "cmidia:r2uso", null);
    if (!forcar && c && Date.now() - c.em < 3600000) return c.bytes;
    if (!forcar && c && fundo) {
        if (Date.now() - c.em > 6 * 3600000 && !(await env.DADOS.get("cmidia:r2uso:contando"))) {
            try { await env.DADOS.put("cmidia:r2uso:contando", "1", { expirationTtl: 600 }); fundo(usoR2(env, true).catch(function () {})); } catch (e) {}
        }
        return c.bytes;
    }
    var total = 0, cursor, voltas = 0;
    do {
        var l = await r2.list({ cursor: cursor, limit: 1000 });
        (l.objects || []).forEach(function (o) { total += o.size || 0; });
        cursor = l.truncated ? l.cursor : null;
    } while (cursor && ++voltas < 200);
    if (cursor) total = Math.max(total, LIMITE_R2);   // grande demais para contar: trata como cheio
    await env.DADOS.put("cmidia:r2uso", JSON.stringify({ bytes: total, em: Date.now() }));
    return total;
}
export async function somaUso(env, bytes) {
    var c = await lerJSON(env.DADOS, "cmidia:r2uso", null);
    if (c) { c.bytes = Math.max(0, (c.bytes || 0) + bytes); await env.DADOS.put("cmidia:r2uso", JSON.stringify(c)); }
}
export function tipoMidia(mime) {
    if (/^image\/(jpeg|png|webp)$/.test(mime)) return "image";
    if (/^video\/(mp4|3gpp)$/.test(mime)) return "video";
    if (mime === "application/pdf") return "document";
    return "";
}
