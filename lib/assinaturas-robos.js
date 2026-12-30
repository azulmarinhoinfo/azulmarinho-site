/* =========================================================
   🤖 Robôs das Assinaturas (29/dez/2026) — usado por /api/assinaturas
   Duas chaves de liga/desliga, as duas começam DESLIGADAS e só o Farley liga (pede escrever LIGAR):
   1) 💰 Cobrança das assinaturas pelo H4 (separada das outras cobranças do H4, COBRANCAS_H4 em lib/zap-jarvis.js):
      fica na config do H4 (zap:jarvis:config, campo cobAssin). Ligada, o H4 cobra só quem está marcado com
      "🤖 O H4 cobra sozinho" (as.h4cob). Ainda depende do H4 estar em 🧪 Teste ou ✅ Ligado (página WhatsApp › Robôs).
   2) 💬 Robô manda no grupo do WhatsApp da assinatura (H4 ou Bob, o escolhido em ⚙️ Dados do grupo):
      KV "assinaturas:gruporobo" { ligado, em }. Desligado, o botão só 🧪 simula (o n8n confere tudo e não manda nada).
   O envio chama o n8n PELO SERVIDOR (nunca pelo navegador), com a chave do robô (x-zap-chave) que já fica no KV
   (zap:config, a mesma da prévia da cobrança), nunca no GitHub:
     POST URL_GRUPO { robo: "h4"|"bob", grupo: id "...@g.us", link: convite do grupo (pode vir vazio), texto, simular }
   🧭 29/dez/2026 (lib/zap-grupos.js): o grupo tem que ser escolhido na lista da Central (servico.zap.grupo) e estar
   marcado 💼 H4 ou 🎉 Bob em ⚙ Gestão › 👥 Grupos; o robô que manda é o dono do grupo. 🚫 Não mexer não recebe nada.
     → 200 { ok, grupo, enviado }   ou 400/404/409/502 { erro }
   ========================================================= */

import { bloqueioExcecoes } from "./zap-excecoes.js";
import { CH_JCFG, configJarvis } from "./zap-jarvis.js";
import { CHAVE_CONFIG as ZAP_CFG, lerJSON, configPadrao as zapPadrao, agoraBR } from "./zap.js";
import { lerGrupos, donoDe, instDoRobo } from "./zap-grupos.js";
import { lerCfg, enviarEvo } from "./zap-central.js";
import { lerContatos, chaveNome, chaveTel } from "./contatos.js";

export var URL_GRUPO = "https://n8n.77-216-234-158.sslip.io/webhook/bob-h4-grupo";
export var CH_GRUPO = "assinaturas:gruporobo";
var LINK_OK = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{6,40}$/;

export async function estadoRobos(env) {
    var kv = env.DADOS, r = { cob: { ligado: false, em: "", h4: "desligado" }, grupo: { ligado: false, em: "" } };
    try {
        var raw = await lerJSON(kv, CH_JCFG, null), cj = configJarvis(raw);
        r.cob = { ligado: !!cj.cobAssin, em: cj.cobAssinEm || "", h4: cj.modo };
    } catch (e) {}
    try {
        var g = await lerJSON(kv, CH_GRUPO, null) || {};
        r.grupo = { ligado: g.ligado === true, em: typeof g.em === "string" ? g.em : "" };
    } catch (e) {}
    return r;
}

/* Liga/desliga. qual: "cob" ou "grupo". Ligar pede confirma = "LIGAR". */
export async function mudarRobo(env, qual, ligar, confirma) {
    var kv = env.DADOS;
    if (qual !== "cob" && qual !== "grupo") return { erro: "Escolha qual robô." };
    if (ligar === true && String(confirma || "").trim().toUpperCase() !== "LIGAR") return { erro: "Para ligar, escreva LIGAR." };
    var em = ligar === true ? agoraBR() : "";
    if (qual === "cob") {
        /* Mexe só no campo da assinatura; o resto da config do H4 fica como está */
        var raw = await lerJSON(kv, CH_JCFG, null);
        raw = raw && typeof raw === "object" ? raw : {};
        raw.cobAssin = ligar === true; raw.cobAssinEm = em;
        await kv.put(CH_JCFG, JSON.stringify(raw));
    } else {
        await kv.put(CH_GRUPO, JSON.stringify({ ligado: ligar === true, em: em }));
    }
    return { ok: true, robos: await estadoRobos(env) };
}

/* 🤖 Manda (ou só simula) a mensagem no grupo da assinatura. Desligado = sempre simula, mesmo se pedirem envio. */
export async function mandarNoGrupo(env, servico, texto, simular) {
    var z = (servico && servico.zap) || {};
    var link = String(z.link || "").trim();
    if (!LINK_OK.test(link)) link = "";
    var gid = String(z.grupo || "");
    if (!/^[\d-]{6,60}@g\.us$/.test(gid)) return { status: 400, corpo: { erro: "Escolha o grupo na lista (⚙️ Dados do grupo › Grupo na Central). Só grupo marcado 💼 H4 ou 🎉 Bob em WhatsApp › ⚙ Gestão › 👥 Grupos recebe mensagem do robô." } };
    var dono = donoDe(await lerGrupos(env), gid);
    if (dono === "nao") return { status: 409, corpo: { erro: "Esse grupo está como 🚫 Não mexer em WhatsApp › ⚙ Gestão › 👥 Grupos. Marque 💼 H4 ou 🎉 Bob lá para o robô poder mandar." } };
    texto = String(texto || "").replace(/\r/g, "").trim();
    if (!texto) return { status: 400, corpo: { erro: "Escreva a mensagem primeiro." } };
    if (texto.length > 3000) return { status: 400, corpo: { erro: "Mensagem grande demais (até 3.000 letras)." } };
    var est = await estadoRobos(env);
    var sim = simular !== false || !est.grupo.ligado;
    var robo = dono;
    var zc = zapPadrao(await lerJSON(env.DADOS, ZAP_CFG, null));
    if (!zc.chave) return { status: 400, corpo: { erro: "O robô ainda não tem chave (página WhatsApp › Robôs › 🔑 Chave do n8n)." } };
    var corpo = JSON.stringify({ robo: robo, grupo: gid, link: link, texto: texto, simular: sim });
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 25000), r = null, d = {}, bruto = "";
    try {
        r = await fetch(env.N8N_GRUPO_URL || URL_GRUPO, { method: "POST", headers: { "Content-Type": "application/json", "x-zap-chave": zc.chave }, body: corpo, signal: ctl.signal });
        bruto = await r.text();
        try { d = JSON.parse(bruto); } catch (e) { d = { erro: bruto.slice(0, 200), texto: true }; }
    } catch (e) {
        clearTimeout(tm);
        return { status: 502, corpo: { erro: "O robô (n8n) não respondeu" + (e && e.name === "AbortError" ? " em 25 segundos" : "") + ". Tente de novo daqui a pouco.", simulado: sim } };
    }
    clearTimeout(tm);
    if (Array.isArray(d)) d = d[0] || {};
    d = d && typeof d === "object" ? d : {};
    var nomeR = robo === "bob" ? "Bob" : "H4";
    if (!r.ok || d.erro || d.ok === false) {
        var msg = d.erro ? String(d.erro).slice(0, 240) : "";
        var por = r.status === 403 ? "o n8n recusou a chave do robô (403)."
            : r.status === 404 ? (msg && !d.texto ? msg : "o fluxo \"Assinaturas: enviar ao grupo\" no n8n não está ativo (404). Ele precisa ser ligado no n8n.")
            : r.status === 409 ? (msg || "o " + nomeR + " não está no grupo (ou o link mudou).")
            : r.status === 400 ? (msg || "o n8n não aceitou o pedido (400).")
            : r.status >= 500 ? "o robô falhou (" + r.status + ")" + (msg ? ": " + msg : "") + ". Tente de novo."
            : msg || "o n8n respondeu " + r.status + ".";
        return { status: r.ok ? 502 : r.status, corpo: { erro: "🤖 Não deu: " + por, codigo: r.status, simulado: sim } };
    }
    var g = d.grupo, gNome = g && typeof g === "object" ? String(g.nome || g.subject || g.name || g.id || "") : String(g || "");
    return { status: 200, corpo: { ok: true, simulado: sim, enviado: d.enviado === true && !sim, grupo: gNome.slice(0, 120), robo: robo, ligado: est.grupo.ligado } };
}

/* 👤 Mensagem individual pelo 💼 H4 (Farley, 29/dez/2026: "Eu ligo o H4, passo a instrução e o H4 manda essas mensagens").
   Só com o "Robô manda" ligado (CH_GRUPO) e no horário do H4 (zap:jarvis:config de/ate/dias). O número tem que ser o da
   pessoa no cadastro (as.pessoas ou o cadastro único de contatos): o site não manda para um número que não conhece.
   Vai direto pelo Evolution, do número da empresa (a mesma conexão da Central). */
export async function mandarPessoaH4(env, as, nome, tel, texto) {
    var est = await estadoRobos(env);
    if (!est.grupo.ligado) return { status: 409, corpo: { erro: "O robô está desligado. Ligue em 🤖 Robôs das assinaturas." } };
    nome = String(nome || "").trim(); texto = String(texto || "").replace(/\r/g, "").trim();
    if (!nome || !texto) return { status: 400, corpo: { erro: "Escolha a pessoa e escreva a mensagem." } };
    if (texto.length > 3000) return { status: 400, corpo: { erro: "Mensagem grande demais (até 3.000 letras)." } };
    var kt = chaveTel(tel), kn = chaveNome(nome), conhecidos = [];
    Object.keys((as && as.pessoas) || {}).forEach(function (n) { if (chaveNome(n) === kn && as.pessoas[n] && as.pessoas[n].tel) conhecidos.push(as.pessoas[n].tel); });
    try { ((await lerContatos(env.DADOS)) || []).forEach(function (c) { if (c && chaveNome(c.nome) === kn && c.tel) conhecidos.push(c.tel); }); } catch (e) {}
    if (!kt || !conhecidos.some(function (t) { return chaveTel(t) === kt; })) return { status: 400, corpo: { erro: "Esse número não é o de " + nome + " no cadastro. Confira em 👥 Pessoas." } };
    var cj = configJarvis(await lerJSON(env.DADOS, CH_JCFG, null));
    var br = new Date(Date.now() - 3 * 3600000), h = br.toISOString().slice(11, 16), w = br.getUTCDay();
    if ((cj.dias || []).indexOf(w) < 0 || h < cj.de || h >= cj.ate) {
        var DS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
        return { status: 409, corpo: { erro: "Fora do horário do H4 (" + (cj.dias || []).map(function (d) { return DS[d]; }).join(", ") + ", " + cj.de + " às " + cj.ate + "). Mande no horário dele ou pelo seu WhatsApp." } };
    }
    var cfg = await lerCfg(env), ih = instDoRobo(cfg, "h4");
    if (!ih) return { status: 400, corpo: { erro: "Falta o número do H4 em WhatsApp › ⚙ Gestão › 🔌 Conexão." } };
    var num = String(tel).replace(/\D/g, ""); if (num.length <= 11) num = "55" + num;
    if ((await bloqueioExcecoes(env))(num)) return { status: 409, corpo: { erro: "Esse número está nas 🚫 Exceções do WhatsApp: o site não manda nada para ele. Tire de lá se quiser mandar." } };
    try { await enviarEvo(cfg, ih.inst, num, texto); }
    catch (e) { return { status: 502, corpo: { erro: String(e && e.message || e).slice(0, 240) } }; }
    return { status: 200, corpo: { ok: true, enviado: true } };
}
