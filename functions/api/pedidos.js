/* =========================================================
   /api/pedidos — 📥 Pedidos de atendimento da IA (💬 Central do WhatsApp (/whatsapp/), só o administrador). lib/pedidos.js explica tudo.

     GET   { pedidos, config, servicos, segs, regioes, base, clientes, geo }
     POST  { acao, ... }  (toda resposta devolve o estado inteiro, igual ao GET; "horarios" devolve só os horários)
       "horarios" {id}                 horários livres do Farley para o pedido (agenda do site) + região/taxa/distância
       "status"   {id, status, ag?, msg?}   novo | respondido | agendado | arquivado (ag = {dia, ini} escolhido)
       "novo"     {pedido}             pedido feito à mão (ex.: cliente ligou)
       "editar"   {pedido}             corrige o que a IA colheu
       "cliente"  {id, cliId}          liga (ou desliga, cliId "") o pedido a um cliente do 👥 Clientes
       "apagar"   {id}                 só pedido arquivado
       "config"   {config}             mensagem pronta, duração, taxas por região, custo por km, mínimo
       "chave"                         cria (ou troca) a chave da IA; a antiga para de funcionar
       "servicos" {seg, lista}         serviços e preços de uma empresa
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import {
    SEGS, REGIOES, STATUS_PED, ID_OK, lerPedidos, gravarPedidos, lerConfig, limparConfig, lerServicos, limparServicos,
    limparPedido, regiaoDe, km, horariosLivres, novaChave, gravar, CH_PCFG, CH_SERV, hojeBR, maisDias, aplicarSugestoes, precosAssinaturas, precosSports
} from "../../lib/pedidos.js";
import { lerDados as lerAssin } from "../../lib/assinaturas.js";
import { migrarTaxas, custosAtuais, ler as lerP } from "../../lib/pedidos.js";
import { buscarGasolina } from "../../lib/gasolina.js";

/* ⛽ Busca a gasolina na ANP e guarda (com histórico curto do que mudou) */
async function atualizarGas(env) {
    var r = await buscarGasolina({ municipio: "IPATINGA", estado: "MINAS GERAIS" });
    var raw = await lerP(env, CH_PCFG, {}) || {};
    raw.gasTentou = Date.now();
    if (r.v) {
        var antes = raw.gas && raw.gas.v;
        if (antes !== r.v) { raw.hist = (raw.hist || []).concat([{ em: Date.now(), t: "⛽ Gasolina " + (antes ? "de R$ " + String(antes).replace(".", ",") + " " : "") + "para R$ " + String(r.v).replace(".", ",") + " (ANP, " + (r.local === "IPATINGA" ? "Ipatinga" : "média de MG") + ", semana de " + r.semana.slice(8, 10) + "/" + r.semana.slice(5, 7) + ")" }]).slice(-12); }
        raw.gas = r; delete raw.gasErro;
    } else raw.gasErro = r.erro;
    await gravar(env, CH_PCFG, raw);
    return r;
}
import { lerDados, itensDasTarefas, itensExternos, ler as lerA, CH_CONFIG, RESERVAS_PADRAO } from "../../lib/agenda.js";
import { lerRotas, chaveEnd } from "../../lib/rotas.js";
import { lerClientes } from "../../lib/clientes.js";

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/, HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;

async function estado(env, extra) {
    var r = await Promise.all([lerPedidos(env), lerConfig(env), lerServicos(env), lerRotas(env), lerClientes(env), lerAssin(env).catch(function () { return null; }), precosSports()]);
    var rot = r[3], geo = {};
    if (migrarTaxas(r[1])) await gravar(env, CH_PCFG, r[1]);
    /* 💡 preços sugeridos de Vigia e Volt entram uma vez (lib/pedidos.js SUGESTOES) */
    if (aplicarSugestoes(r[2])) await gravar(env, CH_SERV, r[2]);
    r[0].forEach(function (p) { var g = p.end && rot.geo[chaveEnd([p.end, p.bairro, p.cidade].filter(Boolean).join(", "))]; if (g) geo[p.id] = { lat: g.lat, lon: g.lon }; });
    return json(Object.assign({
        pedidos: r[0], config: r[1], custos: custosAtuais(r[1]), servicos: r[2], segs: SEGS, regioes: REGIOES,
        auto: { assinaturas: precosAssinaturas(r[5]), sports: r[6].itens, sportsErro: r[6].erro || "" },
        base: rot.base && rot.base.lat != null ? rot.base : rot.base ? { end: rot.base.end } : null, geo: geo,
        clientes: r[4].lista.map(function (c) { return { id: c.id, nome: c.nome, tel: c.tel || "", segs: c.segs || [c.seg], end: c.end || "" }; })
    }, extra || {}));
}

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    var so = soAdmin(acesso); if (so) return json({ erro: so.erro, codigo: so.codigo }, so.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);
    if (request.method === "GET") {
        /* ⛽ gasolina com mais de 7 dias: busca de novo (no máximo uma tentativa por dia), sem a página esperar */
        var cg = await lerConfig(env);
        if ((!cg.gas || Date.now() - (cg.gas.em || 0) > 7 * 86400000) && Date.now() - (cg.gasTentou || 0) > 86400000 && context.waitUntil) context.waitUntil(atualizarGas(env).catch(function () {}));
        return estado(env);
    }
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);

    var corpo; try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    var acao = String(corpo.acao || "");

    if (acao === "config") {
        var antes = await lerConfig(env), novo = limparConfig(corpo.config || {}, antes);
        /* histórico curto: o que muda a taxa sozinho */
        function br(v) { return v == null ? "—" : "R$ " + String(v).replace(".", ","); }
        if (antes.valorHora !== novo.valorHora && antes.v >= 2) novo.hist = novo.hist.concat([{ em: Date.now(), t: antes.valorHora == null ? "⏱️ Valor da hora: " + br(novo.valorHora) : "⏱️ Valor da hora de " + br(antes.valorHora) + " para " + br(novo.valorHora) }]).slice(-12);
        if (antes.gasManual !== novo.gasManual) novo.hist = novo.hist.concat([{ em: Date.now(), t: novo.gasManual != null ? "⛽ Gasolina digitada: " + br(novo.gasManual) : "⛽ Gasolina volta a vir da ANP" }]).slice(-12);
        await gravar(env, CH_PCFG, novo);
        return estado(env);
    }
    if (acao === "gasolina") {
        var rg = await atualizarGas(env);
        return estado(env, rg.erro ? { aviso: "Não consegui buscar na ANP agora (" + rg.erro + "). Pode digitar o preço à mão." } : {});
    }
    if (acao === "chave") {
        var c0 = await lerConfig(env); c0.chave = novaChave();
        await gravar(env, CH_PCFG, c0);
        return estado(env);
    }
    if (acao === "aprovar") {
        var sa = await lerServicos(env), it = (sa[corpo.seg] || []).filter(function (x) { return x.id === corpo.id; })[0];
        if (!it) return json({ erro: "Esse serviço não existe mais. Atualize a página." }, 404);
        delete it.sug;
        await gravar(env, CH_SERV, sa);
        return estado(env);
    }
    if (acao === "servicos") {
        if (!SEGS[corpo.seg]) return json({ erro: "Empresa desconhecida." }, 400);
        if (corpo.seg === "assinaturas" || corpo.seg === "sports") return json({ erro: "Os preços dessa empresa vêm da página dela." }, 400);
        var sv = await lerServicos(env);
        aplicarSugestoes(sv);
        sv[corpo.seg] = limparServicos(corpo.lista);
        await gravar(env, CH_SERV, sv);
        return estado(env);
    }

    var lista = await lerPedidos(env);
    if (acao === "novo") {
        var n = limparPedido(Object.assign({}, corpo.pedido || {}, { origem: "manual" }));
        if (!n.servico || !(n.nome || n.tel)) return json({ erro: "Escreva o serviço e o nome ou o telefone." }, 400);
        lista.unshift(n);
        await gravarPedidos(env, lista);
        return estado(env, { id: n.id });
    }
    var id = String(corpo.id || (corpo.pedido && corpo.pedido.id) || "");
    var p = lista.filter(function (x) { return x.id === id; })[0];
    if (!p) return json({ erro: "Esse pedido não existe mais. Atualize a página." }, 404);

    if (acao === "horarios") {
        var cfg = await lerConfig(env), hoje = hojeBR(), ate = maisDias(hoje, 45);
        var dados = await lerDados(env), conf = await lerA(env, CH_CONFIG, {}) || {};
        var itens = itensDasTarefas(dados.tarefas, hoje, ate, dados.listas);
        try { itens = itens.concat(await itensExternos(env, hoje, ate, true)); } catch (e) {}
        var livres = horariosLivres(p, itens, Array.isArray(conf.reservas) ? conf.reservas : RESERVAS_PADRAO, { dur: cfg.dur, dias: 21, maxDias: 8 });
        /* Se os dias que o cliente pediu estão cheios, mostra os próximos livres de qualquer dia (marcados "outro dia") */
        var outros = [];
        if (!livres.length && ((p.wd && p.wd.length) || (p.datas && p.datas.length) || p.turnoId))
            outros = horariosLivres({ seg: p.seg }, itens, Array.isArray(conf.reservas) ? conf.reservas : RESERVAS_PADRAO, { dur: cfg.dur, dias: 14, maxDias: 5 });
        var rot = await lerRotas(env), reg = regiaoDe(cfg, p.cidade, p.end, p.bairro);
        var g = p.end ? rot.geo[chaveEnd([p.end, p.bairro, p.cidade].filter(Boolean).join(", "))] : null;
        var rg = reg && REGIOES.filter(function (x) { return x.id === reg.id; })[0];
        var dist = rot.base && rot.base.lat != null ? km(rot.base, g || rg || null) : null;
        return json({ id: p.id, livres: livres, outros: outros, regiao: reg, km: dist == null ? null : Math.round(dist * 10) / 10, kmDe: g ? "endereco" : rg ? "cidade" : "" });
    }
    if (acao === "status") {
        if (STATUS_PED.indexOf(corpo.status) < 0) return json({ erro: "Situação desconhecida." }, 400);
        p.status = corpo.status;
        if (corpo.ag && DIA_OK.test(corpo.ag.dia || "") && HORA_OK.test(corpo.ag.ini || "")) p.ag = { dia: corpo.ag.dia, ini: corpo.ag.ini };
        else if (corpo.ag === null) delete p.ag;
        if (typeof corpo.msg === "string") p.msg = corpo.msg.slice(0, 2000);
        p.mudou = new Date().toISOString();
    } else if (acao === "editar") {
        var e = limparPedido(Object.assign({}, corpo.pedido || {}), p);
        ["cliId", "status", "ag", "msg", "origem", "ext", "em", "id"].forEach(function (k) { if (p[k] !== undefined) e[k] = p[k]; });
        if (!e.servico || !(e.nome || e.tel)) return json({ erro: "Escreva o serviço e o nome ou o telefone." }, 400);
        lista[lista.indexOf(p)] = e;
    } else if (acao === "cliente") {
        if (corpo.cliId && ID_OK.test(corpo.cliId)) p.cliId = corpo.cliId; else delete p.cliId;
    } else if (acao === "apagar") {
        if (p.status !== "arquivado") return json({ erro: "Arquive o pedido antes de apagar." }, 400);
        lista.splice(lista.indexOf(p), 1);
    } else return json({ erro: "Ação desconhecida." }, 400);

    await gravarPedidos(env, lista);
    return estado(env);
}
