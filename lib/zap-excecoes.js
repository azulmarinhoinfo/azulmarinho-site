/* =========================================================
   🚫 EXCEÇÕES DO WHATSAPP (Farley, 28/dez/2026)
   "numeros especificos para sair do bot, so me avisar que recebi mensagem dele, alguns numeros não são clientes e nem
    amigos, outro são ate outros robos, ter um local para amazenar esse numeros e não mandar respostas automaticas para eles,
    deixar um pronpite caso eu queira configurar algum retorno para o h4 ou bob. tavez uma pagina de exceções no whatsapp"

   Tela: 💬 Central do WhatsApp › ⚙ Gestão › 🚫 Exceções (só o administrador, /api/conversas ?v=excecoes e acao "excecoes").
   Guardado no D1 (ZAPDB, tabela cfg, chave "whats:excecoes"), com cópia no KV DADOS. Nunca no GitHub.

   Cada número: { id, numero (55 + DDD + número), nome, obs, modo, agente, prompt, em }
     modo "avisar"   🔔 o H4 e o Bob não respondem; o Farley recebe um aviso no celular (no máximo 1 a cada 10 min por número)
     modo "silencio" 🔕 o H4 e o Bob não respondem e nem avisa (ex.: outro robô)
     modo "prompt"   💬 o robô escolhido (agente "h4", "bob" ou "ambos") responde seguindo o prompt escrito aqui;
                        o outro robô fica quieto. Sem aviso.
   Número com ou sem o 9 e com ou sem o 55 dá no mesmo (lib/zap-central.js variantes).

   Quem consulta:
     /api/zap/entrada (o n8n já repassa cada mensagem): a resposta traz excecao e nao_responder já considerando a exceção,
                      e o aviso do modo "avisar" sai daqui.
     GET /api/zap/excecao?numero=...&agente=h4|bob (x-zap-chave = chave de entrada da Central, ou x-ia-chave)
   ========================================================= */

import { banco, variantes, soNumero } from "./zap-central.js";

export var CH_EXC = "whats:excecoes";
export var MODOS_EXC = ["avisar", "silencio", "prompt"];
export var AGENTES_EXC = ["h4", "bob", "ambos"];

function linha(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }

export async function lerExcecoes(env) {
    var t = null, db = null;
    try { db = await banco(env); } catch (e) {}
    if (db) { try { var r = await db.prepare("SELECT valor FROM cfg WHERE chave = ?1").bind(CH_EXC).first(); if (r) t = r.valor; } catch (e) {} }
    if (!t && env.DADOS) { try { t = await env.DADOS.get(CH_EXC); } catch (e) {} }
    var d = null; try { d = JSON.parse(t || "null"); } catch (e) {}
    return Array.isArray(d && d.lista) ? d.lista : [];
}

export async function gravarExcecoes(env, lista) {
    var t = JSON.stringify({ lista: lista, em: Date.now() }), db = null;
    try { db = await banco(env); } catch (e) {}
    if (db) await db.prepare("INSERT INTO cfg (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?2").bind(CH_EXC, t).run();
    if (env.DADOS) await env.DADOS.put(CH_EXC, t);
}

/* Limpa o que veio da tela. Número repetido (com ou sem o 9) fica só o primeiro. */
export function limparExcecoes(l) {
    var out = [], vistos = {};
    (Array.isArray(l) ? l : []).slice(0, 500).forEach(function (x) {
        x = x && typeof x === "object" ? x : {};
        var n = soNumero(x.numero);
        if (!n || n.length < 12) return;
        var v = variantes(n);
        if (v.some(function (y) { return vistos[y]; })) return;
        v.forEach(function (y) { vistos[y] = 1; });
        var modo = MODOS_EXC.indexOf(x.modo) >= 0 ? x.modo : "avisar";
        out.push({
            id: /^[a-z0-9]{4,20}$/.test(x.id || "") ? x.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            numero: n, nome: linha(x.nome, 60), obs: linha(x.obs, 200), modo: modo,
            agente: AGENTES_EXC.indexOf(x.agente) >= 0 ? x.agente : "ambos",
            prompt: String(x.prompt || "").replace(/\r/g, "").trim().slice(0, 2000),
            em: +x.em || Date.now()
        });
    });
    return out;
}

/* A exceção daquele número (ou null) */
export function acharExcecao(lista, numero) {
    var v = variantes(soNumero(numero));
    if (!v[0]) return null;
    for (var i = 0; i < lista.length; i++) if (v.indexOf(lista[i].numero) >= 0 || variantes(lista[i].numero).indexOf(v[0]) >= 0) return lista[i];
    return null;
}

/* 🚫 Números das Exceções também não recebem nada que o site manda sozinho (Farley, 30/dez/2026: convites, lembretes,
   campanhas, cobranças, cobrar retorno). Devolve uma função numero → true quando o número está nas Exceções.
   Mensagem que o Farley digita na 💬 Central continua saindo. */
export async function bloqueioExcecoes(env) {
    var l = [];
    try { l = await lerExcecoes(env); } catch (e) {}
    return function (numero) { return !!(l.length && numero && acharExcecao(l, numero)); };
}

/* O que o robô (agente "h4" ou "bob") faz com esse número:
   { excecao, nao_responder, modo, nome, prompt } — prompt só vem quando é para este robô responder com ele */
export function decisao(ex, agente) {
    if (!ex) return { excecao: false, nao_responder: false, modo: "", nome: "", prompt: "" };
    var meu = ex.modo === "prompt" && !!ex.prompt && (ex.agente === "ambos" || ex.agente === agente);
    return { excecao: true, nao_responder: !meu, modo: ex.modo, nome: ex.nome || "", prompt: meu ? ex.prompt : "" };
}
