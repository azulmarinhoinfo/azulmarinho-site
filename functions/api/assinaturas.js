/* =========================================================
   /api/assinaturas — página particular /assinaturas/ (só o administrador)
     GET                          { dados (ou null se ainda não importou), rev }
     POST { acao: "salvar", dados, rev }   grava tudo (a página manda a lista inteira)
          rev = número da versão que a página tinha; se outro aparelho gravou
          antes, responde 409 com os dados novos (nada se perde).
     POST { acao: "importar", dados, substituir }   primeira carga (arquivo .json);
          se já existe e substituir não for true, recusa.
   Fica no KV "DADOS", chave "assinaturas" (+ "assinaturas:rev").
   Nomes e telefones também vão para o cadastro único "contatos" (lib/contatos.js),
   sem dizer de qual assinatura a pessoa é.
   💳 29/dez/2026: o GET e o salvar também refazem as contas a pagar de cada assinatura (o que EU pago ao serviço,
   lib/assinaturas-custo.js) e devolvem { custos, fin: { contas } }.
     POST { acao: "custoPago", id, pago (true/false), dia }   ✓ Paguei / ↩ desfazer de uma dessas contas
   🤖 29/dez/2026 (lib/assinaturas-robos.js): o GET devolve robos { cob, grupo } (as duas chaves, começam desligadas)
     POST { acao: "robos", qual: "cob"|"grupo", ligar, confirma: "LIGAR" }   liga/desliga
     POST { acao: "grupoRobo", sid, texto, simular }   o H4/Bob manda (ou só simula) no grupo da assinatura, pelo n8n
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, gravarDados, limparDados } from "../../lib/assinaturas.js";
import { lerAcessos, gravarAcessos, limparSegredo, novoCodigo, codigoDe, chaveNome } from "../../lib/assinaturas-acessos.js";
import { atualizarContatos, dasAssinaturas, tudoQueExiste, paraPagina, editarContato } from "../../lib/contatos.js";
import { lerCaixa, gravarCaixa, hoje } from "../../lib/caixa.js";
import { lerFin } from "../../lib/fin-config.js";
import { sincronizarCusto, custosParaPagina } from "../../lib/assinaturas-custo.js";
import { estadoRobos, mudarRobo, mandarNoGrupo } from "../../lib/assinaturas-robos.js";

/* 💳 Contas a pagar das assinaturas no caixa geral + o que a página mostra (contas e cartões do 💰 Financeiro) */
async function custos(env, d, por, extra) {
    try {
        var cx = await lerCaixa(env), cfg = await lerFin(env), hj = hoje(), mudou = false;
        if (extra) mudou = extra(cx) || mudou;
        if (d) {
            var anos = Object.keys(d.anos || {}).sort(), a = d.anos && d.anos[hj.slice(0, 4)] ? hj.slice(0, 4) : anos.filter(function (x) { return x <= hj.slice(0, 4); }).pop() || anos[anos.length - 1];
            (d.servicos || []).forEach(function (s) {
                var c = a && d.anos[a] && d.anos[a][s.id], custo = c ? c.custo || 0 : 0;
                if (s.pg || cx.lanc.some(function (l) { return (l.origem || "").indexOf("ass:" + s.id + ":") === 0; })) mudou = sincronizarCusto(cx, s, custo, cfg, hj, por) || mudou;
            });
        }
        if (mudou) await gravarCaixa(env, cx);
        return { custos: d ? custosParaPagina(cx, d.servicos) : {}, fin: { contas: (cfg.contas || []).filter(function (c) { return c.ativa !== false; }).map(function (c) { return { id: c.id, nome: c.nome, tipo: c.tipo, cofre: !!c.cofre, final4: c.final4 || "" }; }) } };
    } catch (e) { return { custos: {}, fin: { contas: [] }, erroCustos: String(e && e.message || e).slice(0, 120) }; }
}

/* Quem está em cada assinatura agora (ano atual + próximo): para o lembrete de trocar a senha */
function ultimoAno(d) { var a = Object.keys((d && d.anos) || {}).sort(); return a[a.length - 1] || ""; }
function membrosAgora(d) {
    var r = {}, y = new Date().getFullYear();
    if (!d) return r;
    (d.servicos || []).forEach(function (s) {
        var l = {};
        [String(y), String(y + 1)].forEach(function (a) { var c = d.anos && d.anos[a] && d.anos[a][s.id]; (c ? c.membros || [] : []).forEach(function (m) { l[chaveNome(m.nome)] = 1; }); });
        r[s.id] = Object.keys(l).sort();
    });
    return r;
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var bloqueio = soAdmin(acesso);
    if (bloqueio) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var dados = await lerDados(env);
    var rev = Number(await env.DADOS.get("assinaturas:rev")) || 0;
    if (request.method === "GET") {
        /* Cadastro único de contatos (só nome e telefone): a página usa para completar o telefone */
        var cts = await atualizarContatos(env.DADOS, dados ? dasAssinaturas(dados) : [], function () { return tudoQueExiste(env.DADOS); });
        return json(Object.assign({ ok: true, dados: dados, rev: rev, contatos: paraPagina(cts), robos: await estadoRobos(env) }, await custos(env, dados, acesso.email || "admin")));
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || "");
    /* 🤖 Robôs: liga/desliga (pede LIGAR) e o envio no grupo (desligado = só simula) */
    if (acao === "robos") {
        var rr = await mudarRobo(env, String(corpo.qual || ""), corpo.ligar === true, corpo.confirma);
        return json(rr, rr.erro ? 400 : 200);
    }
    if (acao === "grupoRobo") {
        var sg = dados && (dados.servicos || []).filter(function (x) { return x.id === String(corpo.sid || ""); })[0];
        if (!sg) return json({ erro: "Assinatura não encontrada." }, 404);
        var rg = await mandarNoGrupo(env, sg, corpo.texto, corpo.simular);
        return json(rg.corpo, rg.status);
    }
    /* 💳 ✓ Paguei (ou ↩ desfazer) uma conta a pagar de assinatura */
    if (acao === "custoPago") {
        var achou = false;
        var r0 = await custos(env, dados, acesso.email || "admin", function (cx) {
            var l = cx.lanc.filter(function (x) { return x.id === corpo.id && /^ass:/.test(x.origem || ""); })[0];
            if (!l || l.bco) return false;
            achou = true;
            if (corpo.pago === false) l.pago = false;
            else { delete l.pago; if (/^\d{4}-\d{2}-\d{2}$/.test(corpo.dia || "")) l.dia = corpo.dia; }
            return true;
        });
        if (!achou) return json({ erro: "Essa conta não existe mais (ou já está ligada ao banco). Atualize a página." }, 404);
        return json(Object.assign({ ok: true }, r0));
    }
    /* Senhas e links pessoais (ficam numa chave separada; ver lib/assinaturas-acessos.js) */
    if (acao === "acessos" || acao === "senhas" || acao === "link") {
        var ac = await lerAcessos(env);
        if (acao === "senhas") {
            var sid = String(corpo.sid || "");
            if (!dados || !(dados.servicos || []).some(function (x) { return x.id === sid; })) return json({ erro: "Assinatura não encontrada." }, 400);
            ac.segredos[sid] = limparSegredo(corpo.segredo);
        }
        if (acao === "link") {
            var k = chaveNome(corpo.nome);
            if (!k) return json({ erro: "Falta o nome." }, 400);
            var cod = codigoDe(ac, corpo.nome);
            if (!cod || corpo.trocar === true) {
                if (cod) delete ac.links[cod];
                cod = novoCodigo(); ac.links[cod] = k;
                await gravarAcessos(env, ac);
            }
            return json({ ok: true, codigo: cod });
        }
        /* ↺ Desfazer o "✓ Já troquei" (apertou sem querer) */
        if (acao === "acessos" && corpo.desfazerTroca) {
            var gd = ac.segredos[String(corpo.desfazerTroca)];
            if (gd && gd.antes) { gd.membros = gd.antes.membros; gd.trocadaAno = gd.antes.trocadaAno; delete gd.antes; await gravarAcessos(env, ac); }
        }
        /* Lembrete de trocar a senha: guarda quem estava na assinatura quando a senha foi gravada (ou a 1ª vez que abriu) */
        var mudouAc = false, agora = membrosAgora(dados);
        Object.keys(agora).forEach(function (sid) {
            var g = ac.segredos[sid] = ac.segredos[sid] || {};
            var trocou = acao === "senhas" && sid === String(corpo.sid) || corpo.jaTroquei === sid;
            /* trocadaAno: o ano (o mais novo da lista) em que a senha foi trocada; tira a tarefa "grupo fechou e todos pagaram" */
            if (trocou && corpo.jaTroquei === sid) g.antes = { membros: (g.membros || []).slice(), trocadaAno: g.trocadaAno || "", em: Date.now() };   /* para ↺ Desfazer */
            if (trocou) g.trocadaAno = ultimoAno(dados);
            if (trocou || !Array.isArray(g.membros)) { g.membros = agora[sid]; mudouAc = true; return; }
            /* Quem ENTROU passa a contar (colocar não pede troca de senha); quem SAIU fica na lista até trocar a senha */
            agora[sid].forEach(function (k) { if (g.membros.indexOf(k) < 0) { g.membros.push(k); mudouAc = true; } });
        });
        if (mudouAc) await gravarAcessos(env, ac);
        var temLink = {};
        Object.keys(ac.links).forEach(function (c) { temLink[ac.links[c]] = 1; });
        return json({ ok: true, segredos: ac.segredos, temLink: temLink });
    }
    if (acao !== "salvar" && acao !== "importar") return json({ erro: "Ação desconhecida." }, 400);

    if (acao === "importar" && dados && corpo.substituir !== true) {
        return json({ erro: "Já existem assinaturas gravadas. Para trocar tudo pelo arquivo, confirme a substituição.", codigo: "ja-existe", dados: dados, rev: rev }, 409);
    }
    if (acao === "salvar" && Number(corpo.rev) !== rev) {
        return json({ erro: "As assinaturas mudaram em outro aparelho. Recarreguei a versão mais nova: confira e faça de novo.", codigo: "conflito", dados: dados, rev: rev }, 409);
    }
    var novo = limparDados(corpo.dados);
    if (!novo.servicos.length) return json({ erro: "O arquivo não tem nenhuma assinatura." }, 400);
    novo.atualizadoEm = Date.now();
    await gravarDados(env, novo);
    await env.DADOS.put("assinaturas:rev", String(rev + 1));
    /* Quem foi salvo aqui entra no cadastro único de contatos (só nome e telefone) */
    var lista = await atualizarContatos(env.DADOS, dasAssinaturas(novo), function () { return tudoQueExiste(env.DADOS); });
    /* Cadastro editado na aba 👥 Pessoas: grava no cadastro único; se trocou o nome, o link pessoal e o lembrete de senha acompanham */
    var ce = corpo.contato;
    if (ce && typeof ce === "object" && String(ce.nome || "").trim()) {
        lista = await editarContato(env.DADOS, String(ce.antes || ""), { nome: ce.nome, tel: ce.tel, email: ce.email });
        var ka = chaveNome(String(ce.antes || "")), kn = chaveNome(String(ce.nome));
        if (ka && kn && ka !== kn) {
            var acx = await lerAcessos(env), mud = false;
            Object.keys(acx.links).forEach(function (c) { if (acx.links[c] === ka) { acx.links[c] = kn; mud = true; } });
            Object.keys(acx.segredos).forEach(function (sid) { var g = acx.segredos[sid]; if (Array.isArray(g.membros)) g.membros = g.membros.map(function (k) { if (k === ka) { mud = true; return kn; } return k; }); });
            if (mud) await gravarAcessos(env, acx);
        }
    }
    return json(Object.assign({ ok: true, dados: novo, rev: rev + 1, contatos: paraPagina(lista) }, await custos(env, novo, acesso.email || "admin")));
}
