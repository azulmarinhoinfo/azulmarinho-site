/* =========================================================
   /api/conversas — 💬 Atendimento e 📊 Monitoramento da Central do WhatsApp (login do site: o Farley e quem ele
   pôs em cada fila, ex.: a Nayane). lib/zap-central.js explica tudo.

     GET ?v=lista            { eu, nome, papel, ligado, evoOk, filas, usuarios, presenca, conversas }
     GET ?v=conv&id=<id>     { conv, msgs, eventos }   (abre a conversa; zera as não lidas de quem está nela)
     GET ?v=monitor          { filas:[...por fila], agentes:[...por pessoa], hoje }
     GET ?v=config           (só admin) { filas, evo:{url, insts, temChave}, entrada }
     POST { acao, ... }
       "presenca"  {status: disponivel|pausa|offline}
       "assumir"   {id}           pega a conversa (a IA para de responder: status "humano")
       "responder" {id, texto}    manda pelo Evolution e guarda (quem respondeu e quando)
       "finalizar" {id}           encerra (mensagem nova do cliente abre outra conversa)
       "devolver"  {id}           volta para a IA
       "fila"      {id, fila}     passa para outra fila (fica aguardando quem atende lá)
       "nova"      {numero, nome?, fila, texto}  começa uma conversa
       "abrir"     {numero, nome?, seg?}  abre a conversa daquele número SEM enviar nada (Farley, 26/dez/2026: os botões de
                   WhatsApp do site vêm para cá). Já tem conversa aberta: devolve ela. Não tem: cria uma, com você atendendo,
                   na fila do segmento de onde veio (seg = id do segmento ou área: informatica, sports, seguranca, automacao...)
       "config"    (só admin) {filas?, evo?:{url, chave?, insts}}   "entrada" (só admin) cria/troca a chave do webhook
     👥 Grupos (29/dez/2026, lib/zap-central.js ehGrupo): conversas de grupo (status "grupo") só o Farley vê, só as dos grupos
        marcados 💼 H4 ou 🎉 Bob em ⚙ Gestão › 👥 Grupos (lib/zap-grupos.js), e são só para ler:
        assumir, responder, finalizar, devolver e passar de fila não valem nelas (nada sai para o grupo pela Central).
     🚫 Exceções (29/dez/2026, só admin; lib/zap-excecoes.js): GET ?v=excecoes { lista }   POST { acao: "excecoes", lista }
   ========================================================= */

import { tarefaAbertaResp } from "../../lib/assinaturas-cobranca.js";
import { lerDados as lerAgenda, gravar as gravarAg, CH_DADOS as CH_AG } from "../../lib/agenda.js";
import { conferirAcesso, json, lerUsuarios, nomeAdmin } from "../../lib/acesso.js";
import { lerCfg, gravarCfg, limparFilas, filaDe, variantes, banco, convAberta, novaConv, evento, guardarMsg, enviarEvo, podeAtender, soNumero, agora, STATUS_C, ehGrupo } from "../../lib/zap-central.js";
import { novaChave } from "../../lib/pedidos.js";
import { midiaPublica } from "../../lib/zap-midia.js";
import { lerExcecoes, gravarExcecoes, limparExcecoes } from "../../lib/zap-excecoes.js";
import { lerGrupos, donoDe } from "../../lib/zap-grupos.js";

function inicioHoje() { var b = new Date(Date.now() - 3 * 3600000); return Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), 3); }

/* Qualquer erro volta como JSON (antes, um erro sem tratamento virava a página de erro da Cloudflare, em HTML,
   e a tela mostrava "Unexpected token '<'") */
export async function onRequest(context) {
    try { return await tratar(context); }
    catch (e) { return json({ erro: "Não deu certo: " + String(e && e.message || e).slice(0, 200) }, 500); }
}

async function tratar(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    var ehAdmin = acesso.papel !== "operador", eu = ehAdmin ? "admin" : String(acesso.uid || ""), nome = String(acesso.nome || (ehAdmin ? nomeAdmin(env) : "Equipe")).slice(0, 40);
    var cfg = await lerCfg(env);
    var minhas = cfg.filas.filter(function (f) { return ehAdmin || f.quem.indexOf(eu) >= 0; }).map(function (f) { return f.id; });
    if (!ehAdmin && !minhas.length) return json({ erro: "🔒 Você ainda não está em nenhuma fila de atendimento. O Farley põe você em ⚙ Gestão › Filas." }, 403);
    var url = new URL(request.url), db = await banco(env);
    function vejo(c) { return ehAdmin || (!ehGrupo(c) && minhas.indexOf(c.fila || "geral") >= 0); }

    if (request.method === "GET") {
        var v = url.searchParams.get("v") || "lista";
        if (v === "config") {
            if (!ehAdmin) return json({ erro: "🔒 Só o administrador." }, 403);
            return json({ filas: cfg.filas, evo: { url: cfg.evo.url || "", insts: cfg.evo.insts, nums: cfg.evo.nums || {}, temChave: !!cfg.evo.chave }, entrada: cfg.entrada || "", ligado: !!db,
                usuarios: [{ id: "admin", nome: nomeAdmin(env) }].concat((await lerUsuarios(env)).map(function (u) { return { id: u.id, nome: u.nome || u.id }; })) });
        }
        if (v === "excecoes") {
            if (!ehAdmin) return json({ erro: "🔒 Só o administrador." }, 403);
            return json({ lista: await lerExcecoes(env) });
        }
        if (!db) return json({ ligado: false, eu: eu, nome: nome, papel: ehAdmin ? "admin" : "operador", filas: cfg.filas.filter(function (f) { return minhas.indexOf(f.id) >= 0; }), conversas: [] });
        if (v === "conv") {
            var c = await db.prepare("SELECT * FROM conversas WHERE id = ?1").bind(String(url.searchParams.get("id") || "")).first();
            if (!c || !vejo(c)) return json({ erro: "Essa conversa não existe ou não é de uma fila sua." }, 404);
            var msgs = (await db.prepare("SELECT id, de, autor, texto, tipo, em, midia FROM mensagens WHERE conv = ?1 ORDER BY id DESC LIMIT 300").bind(c.id).all()).results.reverse();
            /* 📎 mídia: só o que a tela precisa (situação, tipo do arquivo, nome, tamanho) — lib/zap-midia.js */
            msgs.forEach(function (m) { m.midia = midiaPublica(m.midia); });
            var evs = (await db.prepare("SELECT tipo, autor, em, info FROM eventos WHERE conv = ?1 ORDER BY id").bind(c.id).all()).results;
            /* Conversas anteriores do mesmo número (histórico) */
            var antes = (await db.prepare("SELECT id, criada, finalizada_em, fila FROM conversas WHERE numero IN (?1, ?3) AND id != ?2 ORDER BY criada DESC LIMIT 10").bind(c.numero, c.id, variantes(c.numero).slice(-1)[0]).all()).results;
            if (c.nao_lidas && (c.agente === eu || (!c.agente && ehAdmin))) { await db.prepare("UPDATE conversas SET nao_lidas = 0 WHERE id = ?1").bind(c.id).run(); c.nao_lidas = 0; }
            return json({ conv: c, msgs: msgs, eventos: evs, antes: antes });
        }
        /* presença: quem está com a página aberta (marca no máximo a cada 30 s) */
        var t = agora();
        var pr = await db.prepare("SELECT * FROM presenca WHERE usuario = ?1").bind(eu).first();
        if (!pr) await db.prepare("INSERT INTO presenca (usuario, nome, status, visto) VALUES (?1,?2,'disponivel',?3)").bind(eu, nome, t).run();
        else if (t - (pr.visto || 0) > 30000) await db.prepare("UPDATE presenca SET visto = ?2, nome = ?3 WHERE usuario = ?1").bind(eu, t, nome).run();
        var pres = (await db.prepare("SELECT * FROM presenca").all()).results;
        if (v === "monitor") {
            var h0 = inicioHoje();
            var rs = (await db.prepare("SELECT fila, status, agente, aguardando_desde, assumida_em, primeira_resp, finalizada_em, criada FROM conversas WHERE (status != 'finalizada' OR finalizada_em >= ?1 OR criada >= ?1) AND status != 'grupo'").bind(h0).all()).results.filter(vejo);
            function media(l) { return l.length ? Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length / 1000) : null; }
            var on = function (p) { return p.status !== "offline" && t - (p.visto || 0) < 120000; };
            var filas = cfg.filas.filter(function (f) { return minhas.indexOf(f.id) >= 0; }).map(function (f) {
                var l = rs.filter(function (c) { return (c.fila || "geral") === f.id; }), hj = l.filter(function (c) { return c.criada >= h0 || (c.finalizada_em || 0) >= h0; });
                var quem = pres.filter(function (p) { return p.usuario === "admin" || f.quem.indexOf(p.usuario) >= 0; });
                var esp = l.filter(function (c) { return c.status === "aguardando" && c.aguardando_desde; }).map(function (c) { return t - c.aguardando_desde; });
                return { id: f.id, nome: f.nome, ic: f.ic, logados: quem.filter(on).length, disponiveis: quem.filter(function (p) { return on(p) && p.status === "disponivel"; }).length,
                    ia: l.filter(function (c) { return c.status === "ia"; }).length, aguardando: esp.length, emAtendimento: l.filter(function (c) { return c.status === "humano"; }).length,
                    atendidas: hj.filter(function (c) { return c.status === "finalizada" && c.assumida_em; }).length,
                    semAtendimento: hj.filter(function (c) { return c.status === "finalizada" && c.aguardando_desde && !c.assumida_em; }).length,
                    maiorEspera: esp.length ? Math.round(Math.max.apply(null, esp) / 1000) : null,
                    tmEspera: media(hj.filter(function (c) { return c.aguardando_desde && c.assumida_em; }).map(function (c) { return c.assumida_em - c.aguardando_desde; })),
                    tmResposta: media(hj.filter(function (c) { return c.assumida_em && c.primeira_resp; }).map(function (c) { return c.primeira_resp - c.assumida_em; })),
                    tmAtendimento: media(hj.filter(function (c) { return c.assumida_em && c.finalizada_em; }).map(function (c) { return c.finalizada_em - c.assumida_em; })) };
            });
            var usuarios = [{ id: "admin", nome: nomeAdmin(env) }].concat((await lerUsuarios(env)).map(function (u) { return { id: u.id, nome: u.nome || u.id }; }));
            var agentes = usuarios.filter(function (u) { return u.id === "admin" || cfg.filas.some(function (f) { return f.quem.indexOf(u.id) >= 0; }); }).map(function (u) {
                var p = pres.filter(function (x) { return x.usuario === u.id; })[0], meus = rs.filter(function (c) { return c.agente === u.id; });
                return { id: u.id, nome: u.nome, status: p && on(p) ? p.status : "offline", visto: p ? p.visto : null, abertas: meus.filter(function (c) { return c.status === "humano"; }).length,
                    finalizadas: meus.filter(function (c) { return c.status === "finalizada" && (c.finalizada_em || 0) >= h0; }).length,
                    tmAtendimento: media(meus.filter(function (c) { return c.assumida_em && c.finalizada_em && c.finalizada_em >= h0; }).map(function (c) { return c.finalizada_em - c.assumida_em; })),
                    filas: cfg.filas.filter(function (f) { return u.id === "admin" || f.quem.indexOf(u.id) >= 0; }).map(function (f) { return f.ic + " " + f.nome; }) };
            });
            return json({ filas: filas, agentes: agentes, hoje: h0, agora: t });
        }
        var conv = (await db.prepare("SELECT id, inst, numero, nome, fila, status, agente, ult_msg, ult_de, ult_em, nao_lidas, aguardando_desde, criada, finalizada_em, resumo FROM conversas WHERE (status != 'finalizada' OR finalizada_em >= ?1) AND status != 'grupo' ORDER BY atualizada DESC LIMIT 300")
            .bind(t - 24 * 3600000).all()).results.filter(vejo);
        /* 👥 Grupos à parte (não tiram lugar das conversas de clientes); só o Farley */
        /* 🧭 só os grupos marcados 💼 H4 ou 🎉 Bob em ⚙ Gestão › 👥 Grupos (lib/zap-grupos.js); 🚫 Não mexer some daqui */
        if (ehAdmin) {
            var GRP = await lerGrupos(env).catch(function () { return { grupos: {} }; });
            conv = conv.concat((await db.prepare("SELECT id, inst, numero, nome, fila, status, agente, ult_msg, ult_de, ult_em, nao_lidas, aguardando_desde, criada, finalizada_em, resumo FROM conversas WHERE status = 'grupo' ORDER BY atualizada DESC LIMIT 120").all()).results
                .filter(function (c) { var d = donoDe(GRP, c.numero); c.robo = d; return d !== "nao"; }).slice(0, 80));
        }
        var usu = [{ id: "admin", nome: nomeAdmin(env) }].concat((await lerUsuarios(env)).map(function (u) { return { id: u.id, nome: u.nome || u.id }; }));
        return json({ ligado: true, evoOk: !!(cfg.evo.url && cfg.evo.chave), eu: eu, nome: nome, papel: ehAdmin ? "admin" : "operador", filas: cfg.filas.filter(function (f) { return minhas.indexOf(f.id) >= 0; }),
            todasFilas: cfg.filas.map(function (f) { return { id: f.id, nome: f.nome, ic: f.ic }; }), usuarios: usu, presenca: pres.filter(function (p) { return p.usuario === eu; })[0] || null, conversas: conv, agora: t });
    }

    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    var acao = String(corpo.acao || "");
    if (acao === "excecoes") {
        if (!ehAdmin) return json({ erro: "🔒 Só o administrador." }, 403);
        var lx = limparExcecoes(corpo.lista);
        await gravarExcecoes(env, lx);
        return json({ ok: true, lista: lx });
    }
    if (acao === "config" || acao === "entrada") {
        if (!ehAdmin) return json({ erro: "🔒 Só o administrador." }, 403);
        if (acao === "entrada") cfg.entrada = novaChave();
        else {
            if (corpo.filas) { var fl = limparFilas(corpo.filas); if (!fl.length) return json({ erro: "Deixe pelo menos uma fila." }, 400); cfg.filas = fl; }
            if (corpo.evo) {
                var u2 = String(corpo.evo.url || "").trim().replace(/\/+$/, "").slice(0, 200);
                if (u2 && !/^https?:\/\/[^\s]+$/.test(u2)) return json({ erro: "O endereço do Evolution precisa começar com https:// (ou http://)." }, 400);
                cfg.evo.url = u2;
                if (typeof corpo.evo.chave === "string" && corpo.evo.chave.trim()) cfg.evo.chave = corpo.evo.chave.trim().slice(0, 200);
                if (corpo.evo.tirarChave) delete cfg.evo.chave;
                cfg.evo.insts = (Array.isArray(corpo.evo.insts) ? corpo.evo.insts : String(corpo.evo.insts || "").split(",")).map(function (x) { return String(x).trim().slice(0, 60); }).filter(Boolean).slice(0, 6);
                /* 📱 Número e apelido de cada instância (Farley: "talvez o número seria melhor, porque eu não entendi essa instância") */
                var nm = corpo.evo.nums && typeof corpo.evo.nums === "object" ? corpo.evo.nums : {}, nums = {};
                cfg.evo.insts.forEach(function (i) { var x = nm[i] || {}; nums[i] = { num: String(x.num || "").replace(/\D/g, "").slice(0, 15), apelido: String(x.apelido || "").replace(/\s+/g, " ").trim().slice(0, 30) }; });
                cfg.evo.nums = nums;
            }
        }
        await gravarCfg(env, cfg);
        return json({ ok: true, filas: cfg.filas, evo: { url: cfg.evo.url || "", insts: cfg.evo.insts, nums: cfg.evo.nums || {}, temChave: !!cfg.evo.chave }, entrada: cfg.entrada || "" });
    }
    if (!db) return json({ erro: "O banco do WhatsApp ainda não está ligado ao site (falta o passo na Cloudflare)." }, 503);
    var t2 = agora();
    if (acao === "presenca") {
        var st = ["disponivel", "pausa", "offline"].indexOf(corpo.status) >= 0 ? corpo.status : "disponivel";
        await db.prepare("INSERT INTO presenca (usuario, nome, status, visto) VALUES (?1,?2,?3,?4) ON CONFLICT(usuario) DO UPDATE SET status = ?3, visto = ?4, nome = ?2").bind(eu, nome, st, t2).run();
        return json({ ok: true, status: st });
    }
    if (acao === "nova") {
        var num = soNumero(corpo.numero), txt0 = String(corpo.texto || "").trim().slice(0, 4000);
        var fila0 = cfg.filas.filter(function (f) { return f.id === corpo.fila; })[0];
        if (!num || num.length < 12) return json({ erro: "Escreva o WhatsApp com DDD." }, 400);
        if (!fila0 || !podeAtender(cfg, fila0.id, eu)) return json({ erro: "Escolha uma fila sua." }, 400);
        if (!txt0) return json({ erro: "Escreva a mensagem." }, 400);
        var env0 = await enviarEvo(cfg, fila0.inst, num, txt0).catch(function (e) { return { erro: e.message }; });
        if (env0.erro) return json({ erro: env0.erro }, 502);
        var cn = await convAberta(db, num, env0.inst);
        if (!cn) cn = await novaConv(db, { inst: env0.inst, numero: num, nome: String(corpo.nome || "").slice(0, 80), fila: fila0.id, status: "humano", agente: eu });
        else await db.prepare("UPDATE conversas SET status = 'humano', agente = ?2, fila = ?3, assumida_em = COALESCE(assumida_em, ?4) WHERE id = ?1").bind(cn.id, eu, fila0.id, t2).run();
        await evento(db, cn.id, "iniciou", nome, fila0.id);
        await guardarMsg(db, cn, { ext: env0.ext ? env0.inst + ":" + env0.ext : "", de: "agente", autor: nome, texto: txt0, em: t2 });
        await db.prepare("UPDATE conversas SET primeira_resp = COALESCE(primeira_resp, ?2) WHERE id = ?1").bind(cn.id, t2).run();
        return json({ ok: true, id: cn.id });
    }
    if (acao === "abrir") {
        var numA = soNumero(corpo.numero);
        if (!numA || numA.length < 12) return json({ erro: "Esse telefone está sem DDD ou incompleto." }, 400);
        /* Fila do lugar de onde veio: segmento da fila (f.seg), código da fila ou nome parecido; senão Geral; senão uma fila sua */
        var APEL = { eletrica: "automacao", volt: "automacao", vigia: "seguranca", camisas: "sports", piscinas: "piscina" };
        var sgA = String(corpo.seg || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30); sgA = APEL[sgA] || sgA;
        var fA = (sgA && cfg.filas.filter(function (f) { return f.seg === sgA || f.id === sgA; })[0]) || (sgA && cfg.filas.filter(function (f) { return f.id === filaDe(cfg, sgA); })[0]) || null;
        if (!fA || !podeAtender(cfg, fA.id, eu)) fA = cfg.filas.filter(function (f) { return f.id === "geral" && podeAtender(cfg, f.id, eu); })[0] || cfg.filas.filter(function (f) { return podeAtender(cfg, f.id, eu); })[0];
        if (!fA) return json({ erro: "Você não está em nenhuma fila." }, 403);
        var ca = await convAberta(db, numA);
        if (ca) {
            if (!vejo(ca)) return json({ erro: "Esse número já está em atendimento numa fila que não é sua." }, 409);
            return json({ ok: true, id: ca.id, ja: true });
        }
        var ultA = await db.prepare("SELECT nome FROM conversas WHERE numero = ?1 AND nome != '' ORDER BY criada DESC LIMIT 1").bind(numA).first();
        var cA = await novaConv(db, { inst: fA.inst || (cfg.evo.insts || [])[0] || "", numero: numA, nome: String(corpo.nome || (ultA && ultA.nome) || "").replace(/\s+/g, " ").trim().slice(0, 80), fila: fA.id, status: "humano", agente: eu });
        await evento(db, cA.id, "abriu", nome, fA.id);
        return json({ ok: true, id: cA.id, nova: true, fila: fA.id });
    }
    var c2 = await db.prepare("SELECT * FROM conversas WHERE id = ?1").bind(String(corpo.id || "")).first();
    if (!c2 || !vejo(c2)) return json({ erro: "Essa conversa não existe ou não é de uma fila sua." }, 404);
    if (ehGrupo(c2)) return json({ erro: "👥 Conversa de grupo: na Central é só para ler. Para escrever no grupo, use o seu WhatsApp (ou o 🤖 da página Assinaturas)." }, 400);
    if (c2.status === "finalizada" && acao !== "responder" && acao !== "tarefaFeita") return json({ erro: "Essa conversa já foi finalizada." }, 400);
    var outro = c2.status === "humano" && c2.agente && c2.agente !== eu;
    if (acao === "assumir") {
        if (outro && !ehAdmin) return json({ erro: "Outra pessoa já está atendendo esta conversa." }, 409);
        await db.prepare("UPDATE conversas SET status = 'humano', agente = ?2, assumida_em = COALESCE(assumida_em, ?3), nao_lidas = 0, atualizada = ?3 WHERE id = ?1").bind(c2.id, eu, t2).run();
        await evento(db, c2.id, outro ? "puxou" : "assumiu", nome, outro ? c2.agente : "");
    } else if (acao === "responder") {
        var txt = String(corpo.texto || "").trim().slice(0, 4000);
        if (!txt) return json({ erro: "Escreva a mensagem." }, 400);
        if (outro && !ehAdmin) return json({ erro: "Outra pessoa está atendendo esta conversa." }, 409);
        var envio = await enviarEvo(cfg, c2.inst, c2.numero, txt).catch(function (e) { return { erro: e.message }; });
        if (envio.erro) return json({ erro: envio.erro }, 502);
        if (c2.status === "finalizada") { c2 = await novaConv(db, { inst: envio.inst, numero: c2.numero, nome: c2.nome, fila: c2.fila, status: "humano", agente: eu }); await evento(db, c2.id, "iniciou", nome, c2.fila); }
        else if (c2.status !== "humano" || c2.agente !== eu) {
            await db.prepare("UPDATE conversas SET status = 'humano', agente = ?2, assumida_em = COALESCE(assumida_em, ?3) WHERE id = ?1").bind(c2.id, eu, t2).run();
            await evento(db, c2.id, outro ? "puxou" : "assumiu", nome, outro ? c2.agente : "");
        }
        await guardarMsg(db, c2, { ext: envio.ext ? envio.inst + ":" + envio.ext : "", de: "agente", autor: nome, texto: txt, em: t2 });
        await db.prepare("UPDATE conversas SET primeira_resp = COALESCE(primeira_resp, ?2), nao_lidas = 0 WHERE id = ?1").bind(c2.id, t2).run();
        return json({ ok: true, id: c2.id });
    } else if (acao === "finalizar") {
        if (outro && !ehAdmin) return json({ erro: "Outra pessoa está atendendo esta conversa." }, 409);
        await db.prepare("UPDATE conversas SET status = 'finalizada', finalizada_em = ?2, finalizou = ?3, nao_lidas = 0, atualizada = ?2 WHERE id = ?1").bind(c2.id, t2, nome).run();
        await evento(db, c2.id, "finalizou", nome, "");
        /* 💰 30/dez/2026: conversa com tarefa ligada (cliente respondeu à cobrança): a tela pergunta se conclui a tarefa */
        try { var dA = await lerAgenda(env), tA = tarefaAbertaResp(dA, c2.numero); if (tA) return json({ ok: true, id: c2.id, tarefa: { id: tA.id, t: tA.t } }); } catch (eT) {}
    } else if (acao === "tarefaFeita") {
        /* ✓ conclui a tarefa ligada à conversa (só as tarefas de resposta à cobrança) */
        var dB = await lerAgenda(env), tB = (dB.tarefas || []).filter(function (x) { return x && x.id === String(corpo.tarefa || "") && x.origem && x.origem.tipo === "assinatura" && /^rsp/.test(x.origem.id || ""); })[0];
        if (!tB) return json({ erro: "Essa tarefa não existe mais." }, 404);
        if (!tB.feito) { tB.feito = true; tB.feitoEm = Date.now(); tB.feitoPor = nome || "Central"; await gravarAg(env, CH_AG, dB); }
        return json({ ok: true, id: c2.id, tarefaFeita: tB.id });
    } else if (acao === "devolver") {
        if (outro && !ehAdmin) return json({ erro: "Outra pessoa está atendendo esta conversa." }, 409);
        await db.prepare("UPDATE conversas SET status = 'ia', agente = '', atualizada = ?2 WHERE id = ?1").bind(c2.id, t2).run();
        await evento(db, c2.id, "devolveu", nome, "IA");
    } else if (acao === "fila") {
        var f2 = cfg.filas.filter(function (f) { return f.id === corpo.fila; })[0];
        if (!f2) return json({ erro: "Fila desconhecida." }, 400);
        await db.prepare("UPDATE conversas SET fila = ?2, status = 'aguardando', agente = '', aguardando_desde = ?3, atualizada = ?3 WHERE id = ?1").bind(c2.id, f2.id, t2).run();
        await evento(db, c2.id, "fila", nome, f2.id);
    } else return json({ erro: "Ação desconhecida." }, 400);
    return json({ ok: true, id: c2.id });
}
