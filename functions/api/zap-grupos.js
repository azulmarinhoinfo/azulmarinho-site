/* =========================================================
   /api/zap-grupos — 👥 Grupos do WhatsApp na ⚙ Gestão da Central (só o administrador). lib/zap-grupos.js explica tudo.
     GET                                   { insts, grupos, editar, log, evoOk }
     GET ?v=escolha                        { grupos: [{ id, nome, dono }] }  só os do 💼 H4 e do 🎉 Bob (para as Assinaturas)
     POST { acao: "buscar", inst? }        🔄 busca os grupos no Evolution (só leitura) e devolve a lista
     POST { acao: "dono", mudar: { "<id>@g.us": "nao"|"h4"|"bob" } }
     POST { acao: "editar", ligar, confirma: "LIGAR" }      chave "Editar grupos pelo site" (começa desligada)
     POST { acao: "aplicar", id, o: { nome?, desc?, foto?, anuncio?, trancado? }, simular }   desligada = só simula
     POST { acao: "convite", id }          🔗 link de convite do grupo (só leitura)
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import { lerCfg } from "../../lib/zap-central.js";
import { lerGrupos, buscarGrupos, mudarDonos, chaveEditar, aplicarNoGrupo, linkConvite, paraTela } from "../../lib/zap-grupos.js";

export async function onRequest(context) {
    try { return await tratar(context); }
    catch (e) { return json({ erro: "Não deu certo: " + String(e && e.message || e).slice(0, 200) }, 500); }
}

async function tratar(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (acesso.papel === "operador") return json({ erro: "🔒 Só o administrador." }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var cfg = await lerCfg(env), url = new URL(request.url);
    function tela(g, extra) { return json(Object.assign(paraTela(g, cfg), { evoOk: !!(cfg.evo && cfg.evo.url && cfg.evo.chave) }, extra || {})); }

    if (request.method === "GET") {
        var g0 = await lerGrupos(env);
        if (url.searchParams.get("v") === "escolha") {
            return json({ grupos: Object.keys(g0.grupos).filter(function (j) { var d = g0.grupos[j].dono; return d === "h4" || d === "bob"; })
                .map(function (j) { var o = g0.grupos[j]; return { id: j, nome: o.nome || "", dono: o.dono, desc: o.desc || "", tam: o.tam || 0, anuncio: !!o.anuncio, trancado: !!o.trancado, parts: o.parts || null, lids: o.lids || 0 }; })
                .sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); }) });
        }
        return tela(g0);
    }
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    var acao = String(corpo.acao || "");
    if (acao === "buscar") {
        if (!cfg.evo || !cfg.evo.url || !cfg.evo.chave) return json({ erro: "Falta ligar o Evolution em ⚙ Gestão › 🔌 Conexão (endereço e chave)." }, 400);
        var b = await buscarGrupos(env, cfg, corpo.inst ? String(corpo.inst).slice(0, 60) : "");
        return tela(b.g, { busca: b.res });
    }
    if (acao === "dono") {
        var m = await mudarDonos(env, cfg, corpo.mudar && typeof corpo.mudar === "object" ? corpo.mudar : {});
        if (m.erros.length && !m.n) return json({ erro: m.erros[0] }, 400);
        return tela(m.g, { mudados: m.n, avisos: m.erros });
    }
    if (acao === "editar") {
        var r = await chaveEditar(env, corpo.ligar === true, corpo.confirma);
        return json(r, r.erro ? 400 : 200);
    }
    if (acao === "aplicar") {
        var a = await aplicarNoGrupo(env, cfg, String(corpo.id || ""), corpo.o && typeof corpo.o === "object" ? corpo.o : {}, corpo.simular);
        return json(a.corpo, a.status);
    }
    if (acao === "convite") {
        try { return json({ ok: true, link: await linkConvite(env, cfg, String(corpo.id || "")) }); }
        catch (e) { return json({ erro: e.message }, 400); }
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
