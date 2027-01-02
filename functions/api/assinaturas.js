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
   📺↔💰 29/dez/2026 (lib/assinaturas-fin.js): contas a receber pré-lançadas e classificação Assinaturas › <nome>.
     POST { acao: "pagar", rev, ano, sid, mid, v ou meses, dia, forma, conta, empresa, cat, subcat, bco }   💵 Pagar agora
     POST { acao: "desfazerPag", rev, ano, sid, mid, mes }   ↩ desfaz o último pagamento (mensal: o mês)
     POST { acao: "bancoEntradas", nome, v }   entradas que vieram do banco, as mais parecidas primeiro
   🤖 29/dez/2026 (lib/assinaturas-robos.js): o GET devolve robos { cob, grupo } (as duas chaves, começam desligadas)
     POST { acao: "robos", qual: "cob"|"grupo", ligar, confirma: "LIGAR" }   liga/desliga
     POST { acao: "grupoRobo", sid, texto, simular }   o H4/Bob manda (ou só simula) no grupo da assinatura, pelo n8n
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados, gravarDados, limparDados } from "../../lib/assinaturas.js";
import { lerAcessos, gravarAcessos, limparSegredo, novoCodigo, codigoDe, chaveNome } from "../../lib/assinaturas-acessos.js";
import { atualizarContatos, dasAssinaturas, tudoQueExiste, paraPagina, editarContato } from "../../lib/contatos.js";
import { lerCaixa, gravarCaixa, hoje, slug as slugCx } from "../../lib/caixa.js";
import { lerFin, gravarFin } from "../../lib/fin-config.js";
import { catsAssin, sincronizarTudo, registrarPag, desfazerPag, entradasBanco } from "../../lib/assinaturas-fin.js";
import { sincronizarCusto, custosParaPagina } from "../../lib/assinaturas-custo.js";
import { lerClientes } from "../../lib/clientes.js";
import { estadoRobos, mudarRobo, mandarNoGrupo, mandarPessoaH4 } from "../../lib/assinaturas-robos.js";

/* 💳 Contas a pagar das assinaturas, ⏳ contas a receber pré-lançadas e 📂 classificação no caixa geral
   (lib/assinaturas-custo.js, lib/assinaturas-fin.js) + o que a página mostra do 💰 Financeiro.
   d = dados das assinaturas (pode mudar: pagamentos que vieram do Financeiro). extra(cx, cfg, cats) = mudança pedida pela página.
   Devolve { custos, fin, mudouDados, ret (o que o extra devolveu) }. */
async function custos(env, d, por, extra) {
    try {
        var cx = await lerCaixa(env), cfg = await lerFin(env), hj = hoje(), mudou = false, ret = null;
        var cats = d ? catsAssin(cfg, d.servicos) : null;
        if (extra) { ret = extra(cx, cfg, cats); if (ret && ret.erro) return { erroExtra: ret.erro }; mudou = !!ret; }
        var r = d ? sincronizarTudo(cx, d, cfg, hj, por) : { cx: false, as: false, cfg: false };
        if (mudou || r.cx) await gravarCaixa(env, cx);
        if ((cats && cats.mudou) || r.cfg) await gravarFin(env, cfg);
        return { mudouDados: !!r.as || (!!ret && !!ret.dados), ret: ret, custos: d ? custosParaPagina(cx, d.servicos) : {},
            fin: { contas: (cfg.contas || []).filter(function (c) { return c.ativa !== false; }).map(function (c) { return { id: c.id, nome: c.nome, tipo: c.tipo, cofre: !!c.cofre, final4: c.final4 || "" }; }),
                empresas: (cfg.empresas || []).map(function (e) { return { id: e.id, nome: e.nome, ic: e.ic || "" }; }),
                cats: (cfg.cats || []).map(function (c) { return { id: c.id, tipo: c.tipo, ic: c.ic || "", nome: c.nome, para: c.para || [], subs: (c.subs || []).map(function (x) { return { id: x.id, nome: x.nome }; }) }; }),
                catEnt: r.cats ? r.cats.ent : "" },
            lancs: d ? lancsDasPessoas(cx) : {} };
    } catch (e) { return { custos: {}, fin: { contas: [] }, erroCustos: String(e && e.message || e).slice(0, 160) }; }
}
/* Os lançamentos ligados aos pagamentos (para a página mostrar 🏦 banco / conta e classificação) { id: { banco, conta, dia, v } } */
function lancsDasPessoas(cx) {
    var r = {};
    cx.lanc.forEach(function (l) { if (/^as[pr]:/.test(l.origem || "") || l.assinPag) r[l.id] = { banco: !!l.bco || /^banco:/.test(l.origem || ""), conta: l.conta || "", dia: l.dia, v: l.v, aberto: l.pago === false && !l.bco }; });
    return r;
}
async function gravarComRev(env, d) {
    d.atualizadoEm = Date.now();
    await gravarDados(env, d);
    var rv = (Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1;
    await env.DADOS.put("assinaturas:rev", String(rv));
    return rv;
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

/* ⚡ 02/jan/2027: o que só mostra (GET) fica guardado enquanto nada mudar no KV (lib/memo.js, plano grátis da Cloudflare) */
export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}
async function calcular(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var bloqueio = soAdmin(acesso);
    if (bloqueio) return json({ erro: "🔒 Esta área é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var dados = await lerDados(env);
    var rev = Number(await env.DADOS.get("assinaturas:rev")) || 0;
    if (request.method === "GET") {
        /* 📺 Sky (Farley, 30/dez/2026: "A Sky não se paga dia 10. A Sky se paga no dia 25... Recorrente mensal"): uma vez só, o MEU
           pagamento da Sky e da Sky+ fica no dia 25, mensal. Não mexe no "Vencimento" (é o das pessoas: cobranças dos dias 5/10/15). */
        if (dados && Array.isArray(dados.servicos) && !(await env.DADOS.get("assinaturas:fix:sky25"))) {
            var mudouSky = false;
            dados.servicos.forEach(function (sv) {
                if (!sv || !/^sky/i.test(String(sv.nome || "").trim())) return;
                var pg0 = sv.pg && typeof sv.pg === "object" ? sv.pg : null;
                if (pg0 && pg0.forma === "incluida") return;
                if (pg0) { pg0.dia = 25; pg0.freq = "mensal"; pg0.rec = true; if (pg0.ativo === false) pg0.ativo = true; }
                else {
                    /* começa no próximo dia 25 que ainda não passou: o que já foi pago não vira conta a pagar no Financeiro */
                    var br = new Date(Date.now() - 3 * 3600000), ym = br.toISOString().slice(0, 7);
                    if (br.getUTCDate() > 25) { var a2 = +ym.slice(0, 4), m2 = +ym.slice(5, 7) + 1; if (m2 > 12) { m2 = 1; a2++; } ym = a2 + "-" + String(m2).padStart(2, "0"); }
                    sv.pg = { ativo: true, freq: "mensal", forma: "", conta: "", rec: true, dia: 25, desde: ym };
                }
                mudouSky = true;
            });
            if (mudouSky) rev = await gravarComRev(env, dados);
            await env.DADOS.put("assinaturas:fix:sky25", String(Date.now()));
        }
        /* 🍥 Crunchyroll (Farley, 29/dez/2026: "Criar o crunchirrur tbm"): criada uma vez, vazia, no ano mais novo; se ele apagar, não volta */
        if (dados && Array.isArray(dados.servicos) && !(await env.DADOS.get("assinaturas:seed:crunchyroll"))) {
            if (!dados.servicos.some(function (x) { return /crunchy/i.test(x.nome || "") || x.id === "crunchyroll"; })) {
                var anoN = ultimoAno(dados) || String(new Date().getFullYear());
                dados.servicos.push({ id: "crunchyroll", nome: "Crunchyroll", icone: "🍥", grupo: "Entretenimento", cobranca: "anual", ativo: true });
                dados.anos = dados.anos || {}; dados.anos[anoN] = dados.anos[anoN] || {}; dados.anos[anoN].crunchyroll = { custo: 0, membros: [] };
                rev = await gravarComRev(env, dados);
            }
            await env.DADOS.put("assinaturas:seed:crunchyroll", String(Date.now()));
        }
        /* Cadastro único de contatos (só nome e telefone): a página usa para completar o telefone */
        var cts = await atualizarContatos(env.DADOS, dados ? dasAssinaturas(dados) : [], function () { return tudoQueExiste(env.DADOS); });
        var cg = await custos(env, dados, acesso.email || "admin");
        if (cg.mudouDados && dados) rev = await gravarComRev(env, dados);   /* pagamento que veio do Financeiro (✓ Recebi / 🔗 banco) */
        delete cg.mudouDados; delete cg.ret;
        /* 👤 Uma pessoa só (Farley, 29/dez/2026): os clientes (tela principal de Clientes) para a página ligar cada pessoa ao cliente */
        var clis = []; try { clis = (await lerClientes(env)).lista.slice(0, 2000).map(function (c) { return { id: c.id, nome: c.nome || "", tel: c.tel || "" }; }); } catch (e) {}
        return json(Object.assign({ ok: true, dados: dados, rev: rev, contatos: paraPagina(cts), clientes: clis, robos: await estadoRobos(env) }, cg));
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
    if (acao === "pessoaH4") {
        var rp = await mandarPessoaH4(env, dados, corpo.nome, corpo.tel, corpo.texto);
        return json(rp.corpo, rp.status);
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
        if (r0.mudouDados && dados) r0.rev = await gravarComRev(env, dados), r0.dados = dados;
        delete r0.mudouDados; delete r0.ret;
        return json(Object.assign({ ok: true }, r0));
    }
    /* 🏦 Movimentos de entrada que vieram do banco (para ligar a um pagamento): os mais parecidos primeiro */
    if (acao === "bancoEntradas") {
        var cxB = await lerCaixa(env);
        return json({ ok: true, lista: entradasBanco(cxB, String(corpo.nome || ""), Number(corpo.v) || 0, hoje()) });
    }
    /* 💵 Pagar agora / ↩ desfazer: muda as assinaturas e o caixa geral juntos (o Financeiro fica igual à página) */
    if (acao === "pagar" || acao === "desfazerPag") {
        if (!dados) return json({ erro: "Ainda não tem assinaturas." }, 400);
        if (Number(corpo.rev) !== rev) return json({ erro: "As assinaturas mudaram em outro aparelho. Recarreguei a versão mais nova: confira e faça de novo.", codigo: "conflito", dados: dados, rev: rev }, 409);
        var rp = await custos(env, dados, acesso.email || "admin", function (cx, cfg, cats) {
            var x = acao === "pagar" ? registrarPag(cx, dados, cfg, cats, corpo, acesso.email || "admin") : desfazerPag(cx, dados, corpo);
            return x.erro ? x : Object.assign({ dados: true }, x);
        });
        if (rp.erroExtra) return json({ erro: rp.erroExtra }, 400);
        var rv2 = await gravarComRev(env, dados);
        var info = rp.ret || {}; delete rp.mudouDados; delete rp.ret;
        return json(Object.assign({ ok: true, dados: dados, rev: rv2, info: info }, rp));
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
    /* 💰 antes de gravar: caixa geral sincronizado (contas a pagar e a receber, classificação, o que veio do Financeiro) */
    var cs = await custos(env, novo, acesso.email || "admin");
    delete cs.mudouDados; delete cs.ret;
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
    return json(Object.assign({ ok: true, dados: novo, rev: rev + 1, contatos: paraPagina(lista) }, cs));
}
