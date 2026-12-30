/* =========================================================
   👥 GRUPOS DO WHATSAPP: QUAL ROBÔ CUIDA DE CADA UM (Farley, 29/dez/2026)
   "em algum lugar do painel do WhatsApp você lista todos os grupos e listando eu posso definir qual grupo fica com o H4,
    qual grupo fica com o Bob ... E qual grupo não deve mexer."
   "você consegue assumir o comando do grupo, tipo, fazer todas as configurações de editar as descrições, o nome, foto,
    as permissões"

   Página: 💬 Central do WhatsApp › ⚙ Gestão › 👥 Grupos (/whatsapp/#zapgrupos). Código da tela: /whatsapp/grupos.js.
   API da página (login do site, só o administrador): /api/zap-grupos. Para o n8n: GET /api/zap/grupo (chave de entrada).

   🔄 Buscar grupos: o SITE pergunta direto ao Evolution (o mesmo endereço e chave da ⚙ Gestão › 🔌 Conexão, que nunca
      vão para a página nem para o GitHub), só leitura: GET <Evolution>/group/fetchAllGroups/<instância>?getParticipants=true,
      uma vez por número (💼 H4 = azulmarinho-empresas, 🎉 Bob = azulmarinho-eventos; quem é quem vem de lib/zap-eventos.js).
      Guarda nome, descrição, foto (endereço do WhatsApp, que expira), quantas pessoas, as permissões e se o robô é admin.
   🧭 Dono de cada grupo: "nao" (🚫 Não mexer, o padrão, também para grupo que ainda não foi buscado), "h4" ou "bob"
      (só um robô que está no grupo). Efeitos:
        • /api/zap/entrada: mensagem de grupo "nao" nem é guardada; grupo do H4/Bob vai para o filtro 👥 Grupos da Central.
          Robô nunca responde sozinho em grupo (nao_responder = true sempre); a resposta traz grupo_robo.
        • /api/conversas: conversa de grupo "nao" some da Central.
        • Assinaturas (lib/assinaturas-robos.js): o grupo da assinatura é escolhido desta lista (servico.zap.grupo = id) e
          o robô que manda é o dono; grupo "nao" (ou sem escolher) não recebe nada.
   ✏️ Editar o grupo (nome, descrição, foto, só admins mandam, só admins mudam os dados): pelo robô dono, só se ele é admin.
      Chave "Editar grupos pelo site" começa DESLIGADA (ligar pede escrever LIGAR). Desligada, tudo é 🧪 simulação:
      mostra o que mudaria e não chama nada que mude o grupo. Ligada, cada aplicação pede confirmação na tela.
      Chamadas (Evolution v2, pelo servidor):
        POST /group/updateGroupSubject/<inst>?groupJid=     { subject }
        POST /group/updateGroupDescription/<inst>?groupJid= { description }
        POST /group/updateSetting/<inst>?groupJid=          { action: announcement | not_announcement | locked | unlocked }
        POST /group/updateGroupPicture/<inst>?groupJid=     { image: base64 do JPEG }
        GET  /group/inviteCode/<inst>?groupJid=             (link de convite, para as Assinaturas; só leitura)
   Onde fica: D1 ZAPDB tabela cfg, chave "zap:grupos" (leitura sempre nova; sem D1, KV DADOS com a mesma chave).
     { grupos: { "<id>@g.us": { nome, desc, foto, tam, anuncio, trancado, dono, em: { <inst>: { admin, visto } }, mudou } },
       buscado: { <inst>: ms }, editar: { ligado, em }, log: [ { em, jid, nome, robo, o, sim, ok, erro } ] }
   ========================================================= */

import { banco, jidGrupo, variantes } from "./zap-central.js";
import { ehInstBob, BOB_INST, BOB_NUM } from "./zap-eventos.js";

export var CH_GRUPOS = "zap:grupos";
export var H4_INST = "azulmarinho-empresas";
export var H4_NUM = "5531988836857";
export var DONOS = { nao: "🚫 Não mexer", h4: "💼 H4", bob: "🎉 Bob" };

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function agoraBR() { var d = new Date(Date.now() - 3 * 3600000); return d.toISOString().slice(0, 16).replace("T", " "); }
function digitos(n) { var d = String(n || "").replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d; }

/* ---------- guardar / ler ---------- */
export async function lerGrupos(env) {
    var g = null, db = null;
    try { db = await banco(env); } catch (e) {}
    if (db) { try { var r = await db.prepare("SELECT valor FROM cfg WHERE chave = ?1").bind(CH_GRUPOS).first(); if (r) g = JSON.parse(r.valor || "null"); } catch (e) {} }
    if (!g && env.DADOS) { try { g = JSON.parse((await env.DADOS.get(CH_GRUPOS)) || "null"); } catch (e) {} }
    g = g && typeof g === "object" ? g : {};
    if (!g.grupos || typeof g.grupos !== "object") g.grupos = {};
    if (!g.buscado || typeof g.buscado !== "object") g.buscado = {};
    if (!g.editar || typeof g.editar !== "object") g.editar = { ligado: false, em: "" };
    g.editar.ligado = g.editar.ligado === true;
    if (!Array.isArray(g.log)) g.log = [];
    return g;
}
export async function gravarGrupos(env, g) {
    g.log = (g.log || []).slice(-40);
    var t = JSON.stringify(g), db = null;
    try { db = await banco(env); } catch (e) {}
    if (db) await db.prepare("INSERT INTO cfg (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?2").bind(CH_GRUPOS, t).run();
    if (env.DADOS) await env.DADOS.put(CH_GRUPOS, t);
}
/* Dono do grupo ("nao" se não está na lista) */
export function donoDe(g, jid) { var x = g && g.grupos && g.grupos[jid]; return x && (x.dono === "h4" || x.dono === "bob") ? x.dono : "nao"; }

/* ---------- números dos robôs ---------- */
export function roboDaInst(cfg, inst) { return ehInstBob(cfg, inst) ? "bob" : "h4"; }
/* As instâncias dos dois robôs (as da 🔌 Conexão; se faltar, os nomes de sempre) */
export function instsRobos(cfg) {
    var l = ((cfg && cfg.evo && cfg.evo.insts) || []).slice(0, 6);
    if (!l.length) l = [H4_INST, BOB_INST];
    return l.map(function (i) {
        var x = ((cfg.evo && cfg.evo.nums) || {})[i] || {}, robo = roboDaInst(cfg, i);
        var num = digitos(x.num) || (i === H4_INST ? H4_NUM : i === BOB_INST ? BOB_NUM : "");
        return { inst: i, robo: robo, num: num, apelido: linha(x.apelido, 30) };
    });
}
/* Instância do robô (a primeira daquele robô) */
export function instDoRobo(cfg, robo) { return instsRobos(cfg).filter(function (x) { return x.robo === robo; })[0] || null; }

/* ---------- Evolution (pelo servidor) ---------- */
async function evo(cfg, metodo, caminho, corpo, ms) {
    var e = cfg.evo || {};
    if (!e.url || !e.chave) throw new Error("Falta ligar o Evolution em ⚙ Gestão › 🔌 Conexão (endereço e chave).");
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, ms || 25000), r, d = null, bruto = "";
    try {
        r = await fetch(String(e.url).replace(/\/+$/, "") + caminho, { method: metodo, headers: Object.assign({ apikey: e.chave }, corpo ? { "Content-Type": "application/json" } : {}), body: corpo ? JSON.stringify(corpo) : undefined, signal: ctl.signal });
        bruto = await r.text();
        try { d = JSON.parse(bruto); } catch (x) { d = null; }
    } catch (x) {
        throw new Error(x && x.name === "AbortError" ? "O Evolution não respondeu a tempo." : "Não consegui falar com o Evolution (" + String(x && x.message || x).slice(0, 80) + ").");
    } finally { clearTimeout(tm); }
    if (r.status === 401 || r.status === 403) throw new Error("O Evolution recusou a chave (" + r.status + "). Confira em ⚙ Gestão › 🔌 Conexão.");
    if (!r.ok) {
        var m = d && (d.message || d.error || (d.response && d.response.message));
        if (Array.isArray(m)) m = m.join(" ");
        var er = new Error("O Evolution respondeu " + r.status + (m ? ": " + String(m).slice(0, 180) : bruto ? ": " + bruto.slice(0, 120) : "") + ".");
        er.status = r.status; throw er;
    }
    return d;
}
function ehAdmin(p) { var a = p && (p.admin || p.isAdmin || p.isSuperAdmin); return a === true || a === "admin" || a === "superadmin"; }
function numsDoParticipante(p) {
    return [p && p.id, p && p.jid, p && p.phoneNumber, p && p.pn].map(function (x) { var s = String(x || ""); return /@lid$/.test(s) ? "" : digitos(s.split("@")[0].split(":")[0]); }).filter(function (x) { return x.length >= 12; });
}
/* O robô é admin? true / false / null (não deu para saber: WhatsApp mostrou os participantes só pelo código interno) */
function roboAdmin(parts, num) {
    if (!Array.isArray(parts) || !parts.length || !num) return null;
    var v = variantes(num);
    var eu = parts.filter(function (p) { return numsDoParticipante(p).some(function (n) { return v.indexOf(n) >= 0; }); })[0];
    if (eu) return ehAdmin(eu);
    return parts.some(function (p) { return numsDoParticipante(p).length; }) ? false : null;
}

/* 🔄 Busca os grupos de cada número no Evolution e junta com o que já está guardado (o dono escolhido nunca muda aqui) */
export async function buscarGrupos(env, cfg, soInst) {
    var g = await lerGrupos(env), res = [], agora = Date.now();
    var alvos = instsRobos(cfg).filter(function (x) { return !soInst || x.inst === soInst; });
    if (!alvos.length) throw new Error("Nenhum número na ⚙ Gestão › 🔌 Conexão.");
    for (var i = 0; i < alvos.length; i++) {
        var a = alvos[i], lista;
        try {
            lista = await evo(cfg, "GET", "/group/fetchAllGroups/" + encodeURIComponent(a.inst) + "?getParticipants=true", null, 28000);
        } catch (e) {
            /* sem nenhum grupo, algumas versões do Evolution respondem 400/404 */
            if (e.status === 404 || e.status === 400) lista = [];
            else { res.push({ inst: a.inst, robo: a.robo, erro: e.message }); continue; }
        }
        if (lista && !Array.isArray(lista)) lista = Array.isArray(lista.groups) ? lista.groups : Array.isArray(lista.data) ? lista.data : [];
        var vistos = {};
        (lista || []).slice(0, 500).forEach(function (x) {
            var jid = jidGrupo(x && (x.id || x.jid || x.groupJid)); if (!jid) return;
            vistos[jid] = 1;
            var o = g.grupos[jid] || { dono: "nao", em: {}, novo: agora };
            o.nome = linha(x.subject || x.name, 100) || o.nome || "";
            o.desc = String(x.desc == null ? (o.desc || "") : (typeof x.desc === "object" ? x.desc.desc || "" : x.desc)).replace(/\r/g, "").slice(0, 2048);
            o.foto = /^https:\/\//.test(String(x.pictureUrl || "")) ? String(x.pictureUrl).slice(0, 600) : (x.pictureUrl === null ? "" : o.foto || "");
            o.tam = +x.size || (Array.isArray(x.participants) ? x.participants.length : 0) || o.tam || 0;
            if (typeof x.announce === "boolean") o.anuncio = x.announce;
            if (typeof x.restrict === "boolean") o.trancado = x.restrict;
            o.comunidade = !!(x.isCommunity || x.isCommunityAnnounce) || undefined;
            o.em = o.em && typeof o.em === "object" ? o.em : {};
            o.em[a.inst] = { admin: roboAdmin(x.participants, a.num), visto: agora };
            /* 👥 29/dez/2026 (Assinaturas: cruzar quem está no grupo com quem paga): os números dos participantes (até 300);
               quem o WhatsApp mostra só pelo código interno (@lid) não tem número e só entra na conta "lids" */
            if (Array.isArray(x.participants) && x.participants.length) {
                var pn = {}, nl = 0;
                x.participants.slice(0, 1024).forEach(function (pp) { var ns = numsDoParticipante(pp); if (ns.length) pn[ns[0]] = 1; else nl++; });
                o.parts = Object.keys(pn).slice(0, 300); o.lids = nl;
            }
            if (o.dono !== "h4" && o.dono !== "bob") o.dono = "nao";
            g.grupos[jid] = o;
        });
        /* grupo que não veio mais nesse número: o robô saiu dele */
        Object.keys(g.grupos).forEach(function (j) { var o = g.grupos[j]; if (o.em && o.em[a.inst] && !vistos[j]) { delete o.em[a.inst]; o.saiu = agora; } });
        g.buscado[a.inst] = agora;
        res.push({ inst: a.inst, robo: a.robo, qtd: Object.keys(vistos).length });
    }
    /* dono que não está mais no grupo volta a 🚫 Não mexer; grupo sem nenhum robô e sem dono sai da lista */
    Object.keys(g.grupos).forEach(function (j) {
        var o = g.grupos[j], ins = Object.keys(o.em || {});
        if (o.dono !== "nao" && !ins.some(function (i) { return roboDaInst(cfg, i) === o.dono; })) { o.donoAntes = o.dono; o.dono = "nao"; }
        if (!ins.length && o.dono === "nao") delete g.grupos[j];
    });
    await gravarGrupos(env, g);
    return { g: g, res: res };
}

/* 🧭 Muda o dono de um ou mais grupos: mudar = { "<id>@g.us": "nao"|"h4"|"bob" } */
export async function mudarDonos(env, cfg, mudar) {
    var g = await lerGrupos(env), erros = [], n = 0;
    Object.keys(mudar || {}).slice(0, 200).forEach(function (jid) {
        var o = g.grupos[jid], d = mudar[jid];
        if (!o) { erros.push("Grupo não está na lista (busque de novo)."); return; }
        if (d !== "nao" && d !== "h4" && d !== "bob") return;
        if (d !== "nao" && !Object.keys(o.em || {}).some(function (i) { return roboDaInst(cfg, i) === d; })) { erros.push("O " + (d === "bob" ? "Bob" : "H4") + " não está no grupo " + (o.nome || "") + "."); return; }
        if (o.dono !== d) { o.dono = d; o.mudou = Date.now(); delete o.donoAntes; n++; }
    });
    if (n) await gravarGrupos(env, g);
    return { g: g, n: n, erros: erros };
}

/* ✏️ Liga/desliga "Editar grupos pelo site" (ligar pede LIGAR) */
export async function chaveEditar(env, ligar, confirma) {
    if (ligar === true && String(confirma || "").trim().toUpperCase() !== "LIGAR") return { erro: "Para ligar, escreva LIGAR." };
    var g = await lerGrupos(env);
    g.editar = { ligado: ligar === true, em: ligar === true ? agoraBR() : "" };
    await gravarGrupos(env, g);
    return { ok: true, editar: g.editar };
}

/* O que muda no grupo (só o que veio diferente do guardado). o = { nome?, desc?, foto? (base64/dataURL JPEG), anuncio?, trancado? } */
export function oQueMuda(atual, o) {
    var m = {}, lista = [];
    o = o || {};
    if (typeof o.nome === "string") { var nm = linha(o.nome, 100); if (!nm) return { erro: "O nome do grupo não pode ficar vazio." }; if (nm !== atual.nome) { m.nome = nm; lista.push("📝 nome: “" + nm + "”"); } }
    if (typeof o.desc === "string") { var ds = o.desc.replace(/\r/g, "").trim().slice(0, 2048); if (ds !== String(atual.desc || "").trim()) { m.desc = ds; lista.push(ds ? "📄 descrição nova (" + ds.length + " letras)" : "📄 descrição apagada"); } }
    if (typeof o.anuncio === "boolean" && o.anuncio !== !!atual.anuncio) { m.anuncio = o.anuncio; lista.push(o.anuncio ? "🔒 só administradores mandam mensagem" : "💬 todos mandam mensagem"); }
    if (typeof o.trancado === "boolean" && o.trancado !== !!atual.trancado) { m.trancado = o.trancado; lista.push(o.trancado ? "🔒 só administradores mudam nome, foto e descrição" : "✏️ todos mudam nome, foto e descrição"); }
    if (typeof o.foto === "string" && o.foto) {
        var b = o.foto.replace(/^data:image\/[a-z]+;base64,/, "");
        if (!/^[A-Za-z0-9+/=]+$/.test(b) || b.length < 200) return { erro: "A foto não veio certa. Escolha a imagem de novo." };
        if (b.length > 1400000) return { erro: "Foto grande demais. Escolha outra (a tela já diminui para 640 px)." };
        m.foto = b; lista.push("🖼️ foto nova");
    }
    return { m: m, lista: lista };
}

/* ✏️ Aplica (ou só simula) as mudanças no grupo, pelo robô dono. Desligado = sempre simula. */
export async function aplicarNoGrupo(env, cfg, jid, o, simular) {
    var g = await lerGrupos(env), x = g.grupos[jid];
    if (!x) return { status: 404, corpo: { erro: "Esse grupo não está na lista. Toque em 🔄 Buscar grupos." } };
    if (x.dono !== "h4" && x.dono !== "bob") return { status: 409, corpo: { erro: "Esse grupo está como 🚫 Não mexer. Escolha 💼 H4 ou 🎉 Bob primeiro." } };
    var alvo = instsRobos(cfg).filter(function (i) { return i.robo === x.dono && x.em && x.em[i.inst]; })[0];
    var rn = x.dono === "bob" ? "Bob" : "H4";
    if (!alvo) return { status: 409, corpo: { erro: "O " + rn + " não está mais nesse grupo. Toque em 🔄 Buscar grupos." } };
    if (x.em[alvo.inst].admin === false) return { status: 409, corpo: { erro: "O " + rn + " não é administrador desse grupo, então não pode mudar nada nele. Torne o " + rn + " admin pelo seu WhatsApp e busque os grupos de novo." } };
    var q = oQueMuda(x, o);
    if (q.erro) return { status: 400, corpo: { erro: q.erro } };
    if (!q.lista.length) return { status: 400, corpo: { erro: "Nada mudou em relação ao que está no grupo." } };
    var sim = simular !== false || !g.editar.ligado;
    var reg = { em: agoraBR(), jid: jid, nome: x.nome || "", robo: x.dono, o: q.lista.join(" · ").slice(0, 300), sim: sim };
    if (sim) {
        reg.ok = true; g.log.push(reg); await gravarGrupos(env, g);
        return { status: 200, corpo: { ok: true, simulado: true, ligado: g.editar.ligado, mudaria: q.lista, robo: x.dono, admin: x.em[alvo.inst].admin } };
    }
    var base = "/" + encodeURIComponent(alvo.inst) + "?groupJid=" + encodeURIComponent(jid), feitos = [], falhas = [], m = q.m;
    async function passo(rotulo, fn) { try { await fn(); feitos.push(rotulo); } catch (e) { falhas.push(rotulo + ": " + e.message); } }
    if ("nome" in m) await passo("nome", async function () { await evo(cfg, "POST", "/group/updateGroupSubject" + base, { subject: m.nome }); x.nome = m.nome; });
    if ("desc" in m) await passo("descrição", async function () { await evo(cfg, "POST", "/group/updateGroupDescription" + base, { description: m.desc }); x.desc = m.desc; });
    if ("anuncio" in m) await passo("quem manda mensagem", async function () { await evo(cfg, "POST", "/group/updateSetting" + base, { action: m.anuncio ? "announcement" : "not_announcement" }); x.anuncio = m.anuncio; });
    if ("trancado" in m) await passo("quem muda os dados", async function () { await evo(cfg, "POST", "/group/updateSetting" + base, { action: m.trancado ? "locked" : "unlocked" }); x.trancado = m.trancado; });
    if ("foto" in m) await passo("foto", async function () { await evo(cfg, "POST", "/group/updateGroupPicture" + base, { image: m.foto }, 40000); x.foto = ""; });
    reg.ok = !falhas.length; if (falhas.length) reg.erro = falhas.join(" | ").slice(0, 400);
    g.log.push(reg); await gravarGrupos(env, g);
    return { status: feitos.length ? 200 : 502, corpo: { ok: feitos.length > 0, simulado: false, feitos: feitos, falhas: falhas, grupo: x, robo: x.dono, erro: feitos.length ? undefined : "🤖 Não deu: " + falhas.join(" | ") } };
}

/* 🔗 Link de convite do grupo (só leitura; o robô precisa ser admin). Usado pelas Assinaturas. */
export async function linkConvite(env, cfg, jid) {
    var g = await lerGrupos(env), x = g.grupos[jid];
    if (!x) throw new Error("Esse grupo não está na lista.");
    var ins = instsRobos(cfg).filter(function (i) { return x.em && x.em[i.inst] && x.em[i.inst].admin !== false; });
    ins.sort(function (a, b) { return (b.robo === x.dono) - (a.robo === x.dono); });
    if (!ins.length) throw new Error("Nenhum robô é admin desse grupo, então não dá para ler o link.");
    var d = await evo(cfg, "GET", "/group/inviteCode/" + encodeURIComponent(ins[0].inst) + "?groupJid=" + encodeURIComponent(jid), null, 12000);
    var link = String((d && (d.inviteUrl || d.url)) || "");
    if (!link && d && d.inviteCode) link = "https://chat.whatsapp.com/" + d.inviteCode;
    if (!/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{6,40}$/.test(link)) throw new Error("O Evolution não devolveu o link do grupo.");
    return link;
}

/* Lista para a tela (sem nada de chave) */
export function paraTela(g, cfg) {
    var ins = instsRobos(cfg);
    return {
        insts: ins.map(function (i) { return { inst: i.inst, robo: i.robo, num: i.num, apelido: i.apelido, buscado: g.buscado[i.inst] || 0 }; }),
        grupos: Object.keys(g.grupos).map(function (j) {
            var o = g.grupos[j];
            return { id: j, nome: o.nome || "", desc: o.desc || "", foto: o.foto || "", tam: o.tam || 0, anuncio: !!o.anuncio, trancado: !!o.trancado, dono: o.dono || "nao",
                donoAntes: o.donoAntes || "", comunidade: !!o.comunidade, em: o.em || {} };
        }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); }),
        editar: g.editar, log: g.log.slice(-15).reverse()
    };
}
