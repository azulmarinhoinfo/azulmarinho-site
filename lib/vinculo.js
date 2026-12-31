/* =========================================================
   🔗 Vincular um item em aberto a um movimento que já veio do banco (Farley, 28/dez/2026):
   "eu já paguei os refrigerantes na padaria e esse valor já entrou como lançamento. Se ... eu clicar que eu paguei lá,
    ele vai entrar 2 vezes no meu caixa... Teria que ter como eu vincular a uma transação."
   SÓ O ADMINISTRADOR. API /api/fin-vinculo (functions/api/fin-vinculo.js). Tela: /assets/js/vinculo.js.

   Cada movimento do lib/financeiro.js ganha uma chave "k" (de onde ele vem):
     cx:<lançamento>                 caixa geral, lançado à mão ou pela tarefa (não veio do banco)
     tf:<tarefa>:<passo ou -1>       💰 da tarefa (-1 = o pagamento da tarefa) ainda em aberto
     ev:<evento>:<item>              item do 💰 Caixa do evento     evf:<evento>:<fornecedor>~<tipo>  fornecedor do evento
     sp:<encomenda>:<parcela>        parcela a receber da loja Sports    spp:<encomenda>:<pagamento>  pagamento recebido lá
     spc:<lançamento>                caixa da loja Sports
     atc:<empresa>:<chamado>         chamado pronto a receber (Informática, Volt, Vigia)   atl:<empresa>:<lançamento>  caixa da oficina
   📺 Assinaturas: desde 29/dez/2026 quem deve tem conta a receber no caixa geral (origem asr:, lib/assinaturas-fin.js), que é um
      "cx" como qualquer outro: vinculou, a classificação dela (Assinaturas › <nome>) fica e a pessoa fica paga nas assinaturas.

   Vincular (o movimento do banco é a verdade: o dinheiro de verdade fica só uma vez; o valor do item vira o do banco
   em cx, tf, ev e evf, e volta ao desvincular; pode vincular com valores diferentes):
     cx   o lançamento de cá passa a ser o do banco (bco, conta e dia do banco, como o 🔄 Puxar faz quando acha o igual),
          e o lançamento que veio do banco fica escondido (junto = id do de cá; não conta em nada, volta ao desvincular).
     tf   o pagamento da tarefa fica feito, ligado ao lançamento do banco (lanc = id dele, vincB), sem lançar outro.
          👕 camisas a receber: dá a baixa na loja Sports como o ✓ Recebi, e esse pagamento de lá não conta (está no banco).
     ev / evf  fica pago no evento (KV "tarefas"/"fornecedores"; muda "versao" para o painel dos eventos juntar sozinho).
     sp   dá a baixa da parcela na loja (como o ✓ Recebi da agenda).   atc  lança o recebido no caixa da oficina.
     Já pago à mão (spp, spc, atl, ev/evf pagos): só deixa de contar, porque o banco já conta.
   O que fica guardado: KV "fin:vinc" = { l: { <k>: { b (lançamento do banco), t (tipo), d (descrição), v, em, por,
     cob: [chaves que deixam de contar], antes: {...} para desfazer } }, nao: ["<lançamento do banco>|<k>"] (✕ Não é) }.
   O lib/financeiro.js (juntarTudo) tira das contas o que está em "cob" (se o lançamento do banco ainda existe)
   e os lançamentos com "junto". Antes de mudar, guarda cópia (lib/backup.js, backups/antes/ no R2).
   ========================================================= */

import { lerCaixa, gravarCaixa, slug, valor as valorCx, receberSports, desfazerSports, receberCamisa, receberEncomenda, desfazerCamisa, hoje } from "./caixa.js";
import { lerDados, gravar, CH_DADOS } from "./agenda.js";
import { chaves as chavesAt, EMPRESAS, limparLanc as limparLancAt, novoId as novoIdAt } from "./atendimentos.js";
import { backupAntes } from "./backup.js";

export var CH_VINC = "fin:vinc";
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
function r2(v) { return Math.round(v * 100) / 100; }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function lerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
async function lerK(env, ch, padrao) { var t = await env.DADOS.get(ch); var d = t ? lerJson(t) : null; return d == null ? padrao : d; }
function difDias(a, b) { return Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000; }
export function doBanco(l) { return !!l && /^banco:/.test(l.origem || ""); }

export async function lerV(env) {
    var d = await lerK(env, CH_VINC, null);
    if (!d || typeof d !== "object") d = {};
    if (!d.l || typeof d.l !== "object" || Array.isArray(d.l)) d.l = {};
    if (!Array.isArray(d.nao)) d.nao = [];
    return d;
}
export async function gravarV(env, v) { v.nao = v.nao.slice(-2000); await env.DADOS.put(CH_VINC, JSON.stringify(v)); }

/* Para o lib/financeiro.js: o que não conta mais (o banco já conta) e o que está ligado a cada lançamento do banco */
export function cobertura(v, lanc) {
    var existe = {}, cob = {}, porB = {}, porX = {};
    (lanc || []).forEach(function (l) { existe[l.id] = 1; });
    Object.keys(v.l).forEach(function (k) {
        var e = v.l[k]; if (!e) return;
        if (e.antigo) { (e.cob || []).forEach(function (c) { cob[c] = "antigo"; }); return; }   // ✓ Já pago antes: não conta em nada
        if (!existe[e.b]) return;
        (e.cob || []).forEach(function (c) { cob[c] = e.b; });
        if (e.x) porX[e.x] = k;      // cx: o lançado à mão virou o do banco
        else (porB[e.b] = porB[e.b] || []).push({ k: k, d: e.d || "", v: e.v || 0 });
    });
    return { cob: cob, porB: porB, porX: porX };
}

/* ---------- o lançamento do banco ---------- */
function achaBanco(cx, id) {
    var b = cx.lanc.filter(function (l) { return l.id === id; })[0];
    if (!b) throw new Error("Esse movimento do banco não existe mais. Atualize a página.");
    if (!doBanco(b)) throw new Error("Esse lançamento não veio do banco.");
    if (b.junto) throw new Error("Esse movimento do banco já está junto com outro lançamento.");
    return b;
}
/* 💲 O valor certo é o do banco (Farley: "o valor certo está no Mercado Pago"): o item passa a valer o que o banco mostra */
function txtV(v) { return String(r2(v).toFixed(2)).replace(".", ","); }
function areaPara(b, area, antes) {
    if (!area || b.area === area) return;
    antes.area = b.area || "outro"; b.area = area;
}

/* ---------- Vincular ---------- */
/* item = o movimento do lib/financeiro.js com essa chave (tipo, v, dia, desc, area), achado pela API */
/* 🔗 op.grupo (Farley, 31/dez/2026, "Unir pagamentos": um Pix só para várias contas, ex.: Breno pagou internet + Crunchyroll
   juntos, R$ 83,40): cada item fica com o próprio valor (não vira o do banco), fica pago e deixa de contar; o banco conta uma vez. */
export async function vincular(env, k, idBanco, item, por, op) {
    var grupo = !!(op && op.grupo);
    var v = await lerV(env);
    if (v.l[k]) throw new Error("Esse item já está vinculado a um movimento do banco. Desvincule antes de trocar.");
    var cx = await lerCaixa(env), b = achaBanco(cx, idBanco);
    if (item && item.tipo && (item.tipo === "saida") !== (b.tipo === "saida")) throw new Error(b.tipo === "saida" ? "Esse movimento do banco é uma saída e o item é uma entrada." : "Esse movimento do banco é uma entrada e o item é uma saída.");
    await backupAntes(env, "vincular", cx, "caixa:geral");
    var p = k.split(":"), t = p[0], dia = b.dia, e = { b: b.id, t: t, d: linha(item && (item.desc || item.quem) || "", 100), v: item ? item.v || 0 : 0, em: Date.now(), por: linha(por, 40), cob: [k], antes: {} };
    var gravarCx = false;
    if (grupo) e.g = 1;

    if (t === "cx" && grupo) {
        var xg = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (!xg) throw new Error("Esse lançamento não existe mais.");
        if (doBanco(xg) || xg.bco) throw new Error("Esse lançamento já está ligado ao banco.");
        e.antes = { pago: xg.pago === false ? false : true };
        delete xg.pago; xg.vincG = b.id; gravarCx = true;
    } else if (t === "cx") {
        var x = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (!x) throw new Error("Esse lançamento não existe mais.");
        if (doBanco(x) || x.bco) throw new Error("Esse lançamento já está ligado ao banco.");
        if (x.junto) throw new Error("Esse lançamento está escondido (já junto com outro).");
        e.antes = { pago: x.pago === false ? false : true, dia: x.dia, conta: x.conta || "", v: x.v };
        x.v = b.v;
        ["cat", "subcat", "empresa"].forEach(function (c) { if (!x[c] && b[c]) { x[c] = b[c]; (e.antes.copiou = e.antes.copiou || []).push(c); } });
        if (!(x.pes && x.pes.length) && b.pes && b.pes.length) { x.pes = b.pes.slice(); (e.antes.copiou = e.antes.copiou || []).push("pes"); }
        x.bco = b.origem.slice(6); x.conta = b.conta || x.conta; x.dia = dia; delete x.pago;
        b.junto = x.id; e.cob = []; e.x = x.id;
        gravarCx = true;
    } else if (t === "tf") {
        var dados = await lerDados(env), tr = dados.tarefas.filter(function (z) { return z.id === p[1]; })[0];
        if (!tr) throw new Error("Essa tarefa não existe mais.");
        var i = parseInt(p[2], 10), it = i < 0 ? tr.pag : (tr.sub || [])[i];
        if (!it) throw new Error("Esse pagamento não existe mais na tarefa.");
        if (it.pg) {
            /* já marcado pago à mão: se foi lançado no caixa, vincula aquele lançamento */
            var lx = it.lanc && cx.lanc.filter(function (l) { return l.id === it.lanc; })[0];
            if (lx && !doBanco(lx) && !lx.bco) return vincular(env, "cx:" + lx.id, idBanco, item, por);
            if (it.desf && it.desf.spm) { e.cob = it.desf.spm.map(function (s) { return "spp:" + s.sp + ":" + s.pag; }); e.antes.soCobre = 1; }
            else if (it.desf && it.desf.sp) { e.cob = ["spp:" + it.desf.sp + ":" + it.desf.pag]; e.antes.soCobre = 1; }
            else throw new Error("Esse pagamento já está marcado como feito.");
        } else {
            var pg = tr.pag || {}, paga = pg.tipo === "pagar", area = it.area || pg.area || "outro";
            e.antes = { f: !!it.f, v: it.v };
            if (b.v > 0 && !grupo) it.v = b.v;
            var encT = tr.origem && tr.origem.tipo === "sports" ? String(tr.origem.id || "") : "", rc = { nada: true }, vv = grupo ? it.v || 0 : b.v || it.v || 0;
            if (!paga && (encT || area === "camisas")) {
                if (encT) { rc = await receberEncomenda(env, encT, vv, dia, pg.forma); if (rc.erro) rc = { nada: true }; }
                if (rc.nada) rc = await receberCamisa(env, vv, it.tel || pg.tel || "", it.cli || pg.cli || "", dia);
            }
            if (!rc.nada) { it.desf = rc.desf; e.cob = rc.desf.spm.map(function (s) { return "spp:" + s.sp + ":" + s.pag; }); area = "camisas"; }
            it.pg = dia; it.lanc = b.id; it.vincB = 1; if (i >= 0) it.f = true;
            tr.editadoPor = linha(por, 40); tr.editadoEm = Date.now();
            areaPara(b, area, e.antes); gravarCx = !!e.antes.area;
            await gravar(env, CH_DADOS, dados);
        }
    } else if (t === "ev" || t === "evf") {
        var evId = p[1];
        if (t === "ev") {
            var tarefas = await lerK(env, "tarefas", {}), c = tarefas && tarefas[evId], its = c && c.caixa && Array.isArray(c.caixa.itens) ? c.caixa.itens : [];
            var xi = its.filter(function (z) { return z && z.id === p[2]; })[0];
            if (!xi) throw new Error("Esse item não está mais no caixa do evento.");
            e.antes.pago = !!xi.pago; e.antes.vEv = { v: xi.v, vu: xi.vu };
            if (!xi.e) xi.pago = true;
            if (!grupo) xi.v = txtV(b.v); if (!grupo && +String(xi.q || "").replace(",", ".") > 0) xi.vu = txtV(b.v / +String(xi.q).replace(",", "."));
            await env.DADOS.put("tarefas", JSON.stringify(tarefas)); await env.DADOS.put("versao", Date.now().toString(36));
        } else {
            var forn = await lerK(env, "fornecedores", {}), lf = Array.isArray(forn && forn[evId]) ? forn[evId] : [];
            var fi = lf.filter(function (f) { return f && slug(f.nome) + "~" + slug(f.tipo) === p.slice(2).join(":"); })[0];
            if (!fi) throw new Error("Esse fornecedor não está mais no evento.");
            e.antes.pago = !!fi.pago; e.antes.vEv = { v: fi.valor };
            fi.pago = true; if (!grupo) fi.valor = "R$ " + txtV(b.v);
            await env.DADOS.put("fornecedores", JSON.stringify(forn)); await env.DADOS.put("versao", Date.now().toString(36));
        }
        areaPara(b, "eventos", e.antes); gravarCx = !!e.antes.area;
    } else if (t === "sp") {
        var rs = await receberSports(env, k, dia);
        if (rs.erro) throw new Error(rs.erro);
        if (rs.ja) throw new Error("Essa parcela já estava recebida na loja Sports.");
        e.antes.desf = rs.desf; e.cob = ["spp:" + rs.desf.sp + ":" + rs.desf.pag];
        areaPara(b, "camisas", e.antes); gravarCx = !!e.antes.area;
    } else if (t === "atc") {
        var emp = EMPRESAS[p[1]] ? p[1] : "", K = emp && chavesAt(emp);
        if (!K) throw new Error("Empresa inválida.");
        var chs = await lerK(env, K.CHAMADOS, []), ch = (Array.isArray(chs) ? chs : []).filter(function (z) { return z && z.id === p[2]; })[0];
        if (!ch) throw new Error("Esse chamado não existe mais.");
        var caixaAt = await lerK(env, K.CAIXA, null); if (!caixaAt || !Array.isArray(caixaAt.lancs)) caixaAt = Object.assign(caixaAt || {}, { lancs: [] });
        var vf = grupo ? (item && item.v) || 0 : b.v || (item && item.v) || 0; if (!(vf > 0)) throw new Error("Não achei quanto falta receber desse chamado.");
        var nl = limparLancAt({ tipo: "entrada", valor: vf, forma: "pix", data: dia, cat: "Serviços", chamadoId: ch.id, clienteId: ch.clienteId });
        nl.desc = "Chamado Nº " + String(ch.num || "").padStart(4, "0") + " · vinculado ao banco";
        nl.id = novoIdAt(); nl.criadoEm = Date.now(); nl.criadoPor = "admin"; nl.autor = linha(por, 40);
        caixaAt.lancs.push(nl);
        await env.DADOS.put(K.CAIXA, JSON.stringify(caixaAt));
        e.antes.lancAt = nl.id; e.cob = ["atl:" + emp + ":" + nl.id];
        areaPara(b, EMPRESAS[emp].area, e.antes); gravarCx = !!e.antes.area;
    } else if (t === "spp" || t === "spc" || t === "atl") {
        var ar = t === "atl" ? (EMPRESAS[p[1]] || {}).area : "camisas";
        areaPara(b, ar, e.antes); gravarCx = !!e.antes.area;
    } else throw new Error("Esse item não dá para vincular.");

    if (gravarCx) await gravarCaixa(env, cx);
    v = await lerV(env);
    v.l[k] = e;
    await gravarV(env, v);
    return e;
}

/* ---------- Desvincular (volta como estava) ---------- */
export async function desvincular(env, k) {
    var v = await lerV(env), e = v.l[k];
    if (!e) throw new Error("Esse item não está vinculado.");
    if (e.antigo) return desfazerAntigo(env, k, e);
    var p = k.split(":"), t = e.t || p[0], cx = await lerCaixa(env), a = e.antes || {}, gravarCx = false;
    var b = cx.lanc.filter(function (l) { return l.id === e.b; })[0];
    await backupAntes(env, "desvincular", cx, "caixa:geral");
    if (t === "cx" && e.g) {
        var xg = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (xg) { if (a.pago === false) xg.pago = false; delete xg.vincG; }
        gravarCx = true;
    } else if (t === "cx") {
        var x = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (x) {
            delete x.bco; x.dia = a.dia || x.dia; if (a.conta) x.conta = a.conta; else delete x.conta;
            if (a.pago === false) x.pago = false;
            if (a.v > 0) x.v = a.v;
            (a.copiou || []).forEach(function (c) { delete x[c]; });
        }
        if (b && b.junto === p[1]) delete b.junto;
        gravarCx = true;
    } else if (t === "tf") {
        if (!a.soCobre) {
            var dados = await lerDados(env), tr = dados.tarefas.filter(function (z) { return z.id === p[1]; })[0];
            var i = parseInt(p[2], 10), it = tr && (i < 0 ? tr.pag : (tr.sub || [])[i]);
            if (it && it.vincB) {
                if (it.desf && it.desf.spm) await desfazerCamisa(env, it.desf);
                delete it.pg; delete it.lanc; delete it.vincB; delete it.desf; if (i >= 0) it.f = !!a.f;
                if (a.v > 0) it.v = a.v;
                await gravar(env, CH_DADOS, dados);
            }
        }
    } else if (t === "ev") {
        var tarefas = await lerK(env, "tarefas", {}), c = tarefas && tarefas[p[1]], xi = c && c.caixa && (c.caixa.itens || []).filter(function (z) { return z && z.id === p[2]; })[0];
        if (xi) {
            if (a.pago === false) delete xi.pago;
            if (a.vEv) { xi.v = a.vEv.v; if (a.vEv.vu != null) xi.vu = a.vEv.vu; else delete xi.vu; }
            await env.DADOS.put("tarefas", JSON.stringify(tarefas)); await env.DADOS.put("versao", Date.now().toString(36));
        }
    } else if (t === "evf") {
        var forn = await lerK(env, "fornecedores", {}), fi = (Array.isArray(forn && forn[p[1]]) ? forn[p[1]] : []).filter(function (f) { return f && slug(f.nome) + "~" + slug(f.tipo) === p.slice(2).join(":"); })[0];
        if (fi) {
            if (a.pago === false) delete fi.pago;
            if (a.vEv) { if (a.vEv.v != null) fi.valor = a.vEv.v; else delete fi.valor; }
            await env.DADOS.put("fornecedores", JSON.stringify(forn)); await env.DADOS.put("versao", Date.now().toString(36));
        }
    } else if (t === "sp" && a.desf) {
        await desfazerSports(env, a.desf);
    } else if (t === "atc" && a.lancAt) {
        var K = chavesAt(p[1]), caixaAt = await lerK(env, K.CAIXA, null);
        if (caixaAt && Array.isArray(caixaAt.lancs)) { caixaAt.lancs = caixaAt.lancs.filter(function (l) { return l.id !== a.lancAt; }); await env.DADOS.put(K.CAIXA, JSON.stringify(caixaAt)); }
    }
    if (b && a.area) { b.area = a.area; gravarCx = true; }
    if (gravarCx) await gravarCaixa(env, cx);
    v = await lerV(env); delete v.l[k];
    if (e.g) { var cxN = await lerCaixa(env); if (nomeDoGrupo(v, cxN, e.b)) await gravarCaixa(env, cxN); }
    await gravarV(env, v);
}

/* ---------- 🔗 Unir pagamentos (Farley, 31/dez/2026) ----------
   "Clico nos pagamentos que eu quero unir, ele vai somando os valores... entra como um pagamento só, mas todos aqueles itens."
   Liga vários itens a um movimento do banco (vincular com op.grupo). O nome do movimento do banco vira "item 1 + item 2"
   (volta o do banco quando sobra um só). Aprende quem paga por quem (v.pag: palavra do nome de quem mandou o Pix → nomes dos itens),
   para sugerir sozinho da próxima vez (nunca une sem ele confirmar). */
var COMUNS_U = { pix: 1, recebido: 1, enviado: 1, pagamento: 1, transferencia: 1, mensal: 1, internet: 1, plano: 1, saude: 1, telefonia: 1, assinatura: 1,
    anual: 1, parte: 1, conta: 1, valor: 1, vencimento: 1, para: 1, entrada: 1, saida: 1, silva: 1, souza: 1, santos: 1, oliveira: 1, madeira: 1, farley: 1,
    /* serviços: o nome do serviço não diz quem pagou (o Pix do Juarez com "Amazon" no nome não é a Amazon da Wilsimara) */
    amazon: 1, prime: 1, netflix: 1, globo: 1, globoplay: 1, disney: 1, crunchyroll: 1, paramount: 1, premiere: 1, office: 1, apple: 1, icloud: 1, music: 1,
    youtube: 1, spotify: 1, vivo: 1, easy: 1, claro: 1, tim: 1, chacara: 1, cemig: 1, copasa: 1, agua: 1, triade: 1, supranet: 1, giganet: 1, mensalidade: 1,
    usisaude: 1, unimed: 1, seguro: 1, fatura: 1, cartao: 1, recebida: 1, enviada: 1, parcela: 1, aluguel: 1 };
export function palavrasU(t) {
    var r = {}; String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 4 && !COMUNS_U[w] && !/^\d+$/.test(w)) r[w] = 1; });
    return r;
}
/* apelidos que ele ensinou: Fardiley (como vem no Pix) = Breno; Pix da Nilza (mãe) paga as contas do Juarez */
var APELIDOS = { fardiley: ["breno", "fardley", "fardiley"], fardley: ["breno", "fardiley"], breno: ["fardley", "fardiley"], nilza: ["juarez"] };
export function nomeDoGrupo(v, cx, bid) {
    var b = cx.lanc.filter(function (l) { return l.id === bid; })[0]; if (!b) return false;
    v.descB = v.descB || {};
    var g = Object.keys(v.l).filter(function (k) { var e = v.l[k]; return e && e.b === bid && e.g && !e.antigo; });
    if (g.length >= 2) {
        if (v.descB[bid] == null) v.descB[bid] = b.desc || "";
        var nd = linha(g.map(function (k) { return String(v.l[k].d || "").replace(/^[^A-Za-zÀ-ÿ0-9]+/, ""); }).join(" + "), 120);
        if (b.desc !== nd) { b.desc = nd; return true; }
        return false;
    }
    if (v.descB[bid] != null) { b.desc = v.descB[bid]; delete v.descB[bid]; return true; }
    return false;
}
export async function unir(env, idBanco, itens, por) {
    if (!itens.length) throw new Error("Escolha os itens para unir.");
    var cx0 = await lerCaixa(env), b0 = achaBanco(cx0, idBanco), quem = linha(b0.desc || b0.cli || "", 100);
    var feitos = [];
    for (var i = 0; i < itens.length; i++) {
        try { await vincular(env, itens[i].k, idBanco, itens[i].item, por, { grupo: true }); feitos.push(itens[i]); }
        catch (er) { throw new Error((feitos.length ? feitos.length + " já foram unidos. " : "") + "Parou em \"" + linha(itens[i].item && itens[i].item.desc, 60) + "\": " + er.message); }
    }
    var v = await lerV(env), cx = await lerCaixa(env);
    if (nomeDoGrupo(v, cx, idBanco)) await gravarCaixa(env, cx);
    /* aprende: quem mandou o Pix → nomes dos itens */
    v.pag = v.pag || {};
    var pw = Object.keys(palavrasU(quem)), iw = {}; feitos.forEach(function (x) { Object.keys(palavrasU(x.item && (x.item.desc + " " + (x.item.quem || "")))).forEach(function (w) { iw[w] = 1; }); });
    pw.forEach(function (w) { var o = v.pag[w] = v.pag[w] || {}; Object.keys(iw).forEach(function (x) { o[x] = 1; }); var ks = Object.keys(o); if (ks.length > 30) ks.slice(0, ks.length - 30).forEach(function (x) { delete o[x]; }); });
    var pk = Object.keys(v.pag); if (pk.length > 300) pk.slice(0, pk.length - 300).forEach(function (x) { delete v.pag[x]; });
    await gravarV(env, v);
    return feitos.length;
}
/* 💡 sugestões de união: Pix sem vínculo cujo valor bate (até R$ 0,10) com a soma de 2 a 4 itens da mesma pessoa
   (pelo nome de quem mandou, pelos apelidos e pelo que ele já uniu antes), perto da data */
export function sugestoesUnir(lanc, todos, v, cob) {
    var ligado = {}; Object.keys(v.l).forEach(function (k) { ligado[v.l[k].b] = 1; });
    var nao = {}; v.nao.forEach(function (x) { nao[x] = 1; });
    var desde = new Date(Date.now() - 3 * 3600000 - 60 * 86400000).toISOString().slice(0, 10);
    var cand = todos.filter(function (m) { return m.k && !v.l[m.k] && !cob[m.k] && !m.bco && !m.resumoMes && m.v > 0; }).map(function (m) { return { m: m, w: palavrasU(m.desc + " " + (m.quem || "")) }; });
    var r = [], usado = {}, pag = v.pag || {};
    lanc.filter(function (l) { return doBanco(l) && !l.junto && !ligado[l.id] && l.dia >= desde && l.v > 0; }).sort(function (a, z) { return a.dia < z.dia ? 1 : -1; }).slice(0, 200).forEach(function (l) {
        var sai = l.tipo === "saida", quer = {};
        Object.keys(palavrasU(l.desc + " " + (l.cli || ""))).forEach(function (w) { quer[w] = 1; (APELIDOS[w] || []).forEach(function (x) { quer[x] = 1; }); Object.keys(pag[w] || {}).forEach(function (x) { quer[x] = 1; }); });
        if (!Object.keys(quer).length) return;
        var cs = cand.filter(function (c) {
            var m = c.m; if (usado[m.k] || (m.tipo === "saida") !== sai || m.v > l.v + 0.1 || nao[l.id + "|" + m.k]) return false;
            if (m.dia && (difDias(m.dia, l.dia) > (m.pago ? 5 : 15))) return false;   // perto do Pix (a de janeiro não é paga por um Pix de 08/12)
            for (var w in c.w) if (quer[w]) return true; return false;
        }).sort(function (a, z) { return (a.m.dia ? difDias(a.m.dia, l.dia) : 30) - (z.m.dia ? difDias(z.m.dia, l.dia) : 30); }).slice(0, 12);
        if (cs.length < 2) return;
        var best = null;
        (function busca(i, esc, soma) {
            if (best) return;
            if (esc.length >= 2 && Math.abs(soma - l.v) <= 0.1) { best = esc.slice(); return; }
            if (esc.length >= 4 || soma > l.v + 0.1) return;
            for (var j = i; j < cs.length && !best; j++) { esc.push(cs[j]); busca(j + 1, esc, soma + cs[j].m.v); esc.pop(); }
        })(0, [], 0);
        if (!best) return;
        best.forEach(function (c) { usado[c.m.k] = 1; });
        r.push({ b: { id: l.id, dia: l.dia, v: l.v, tipo: sai ? "saida" : "entrada", desc: l.desc || "", conta: l.conta || "" }, itens: best.map(function (c) { return resumoItem(c.m); }), soma: r2(best.reduce(function (s, c) { return s + c.m.v; }, 0)) });
    });
    return r.slice(0, 20);
}
/* movimentos do banco sem vínculo para unir os itens escolhidos (valor perto da soma e data perto primeiro) */
export function opcoesUnir(lanc, v, tipo, soma, dia) {
    var ligado = {}; Object.keys(v.l).forEach(function (k) { ligado[v.l[k].b] = 1; });
    var sai = tipo === "saida", ref = dia || hoje();
    return lanc.filter(function (l) { return doBanco(l) && !l.junto && !ligado[l.id] && (l.tipo === "saida") === sai && l.v > 0 && difDias(l.dia, ref) <= 60; }).map(function (l) {
        var dv = Math.abs(l.v - soma); return { l: l, s: (dv <= 0.1 ? 0 : 10 + Math.min(80, dv / Math.max(1, soma) * 100)) + difDias(l.dia, ref) / 3 };
    }).sort(function (a, z) { return a.s - z.s; }).slice(0, 40).map(function (o) { var l = o.l; return { id: l.id, dia: l.dia, v: l.v, desc: l.desc || "", conta: l.conta || "", bate: Math.abs(l.v - soma) <= 0.1 }; });
}

/* A tarefa desfez o ✓ ou o lançamento do banco foi apagado: tira o vínculo sem mexer em mais nada */
export async function esquecer(env, filtro) {
    var v = await lerV(env), mudou = false;
    Object.keys(v.l).forEach(function (k) { if (filtro(k, v.l[k])) { delete v.l[k]; mudou = true; } });
    if (mudou) await gravarV(env, v);
}

/* ---------- Opções ---------- */
/* Movimentos do banco que podem ser esse item (mesmo tipo; valor e data parecidos primeiro) */
export function opcoesDoItem(item, lanc, v) {
    var usados = {}; Object.keys(v.l).forEach(function (k) { var e = v.l[k]; (usados[e.b] = usados[e.b] || []).push(e.d || k); });
    var nao = {}; v.nao.forEach(function (x) { nao[x] = 1; });
    var ref = item.dia || hoje(), sai = item.tipo === "saida";
    return lanc.filter(function (l) { return doBanco(l) && !l.junto && (l.tipo === "saida") === sai && l.v > 0; }).map(function (l) {
        var dv = Math.abs(l.v - item.v), dd = difDias(l.dia, ref);
        return { l: l, s: (dv < 0.005 ? 0 : 10 + Math.min(80, dv / Math.max(1, item.v) * 100)) + Math.min(60, dd) / 3 + (nao[l.id + "|" + item.k] ? 50 : 0) + (usados[l.id] ? 20 : 0) };
    }).filter(function (o) { return difDias(o.l.dia, ref) <= 150; }).sort(function (a, z) { return a.s - z.s; }).slice(0, 300).map(function (o, i) {
        var l = o.l; return { id: l.id, dia: l.dia, v: l.v, tipo: l.tipo === "saida" ? "saida" : "entrada", desc: l.desc || "", cli: l.cli || "", conta: l.conta || "", forma: l.forma || "", igual: Math.abs(l.v - item.v) < 0.005, ligados: usados[l.id] || [], top: i < 3 && o.s < 25 };
    }).sort(function (a, z) { return a.dia < z.dia ? 1 : a.dia > z.dia ? -1 : 0; });   // 📅 por data (Farley: "vou lá na data que eu fiz o pagamento")
}
/* Itens (em aberto ou pagos à mão) que podem ser esse movimento do banco */
export function opcoesDoBanco(b, todos, v, cob) {
    var nao = {}; v.nao.forEach(function (x) { nao[x] = 1; });
    var sai = b.tipo === "saida";
    return todos.filter(function (m) { return m.k && !v.l[m.k] && !cob[m.k] && m.tipo === (sai ? "saida" : "entrada") && m.v > 0 && !m.bco && !m.resumoMes; })
        .filter(function (m) { return !m.pago || (m.dia && difDias(m.dia, b.dia) <= 20); })
        .map(function (m) {
            var dv = Math.abs(m.v - b.v), dd = m.dia ? difDias(m.dia, b.dia) : 15;
            return { m: m, s: (dv < 0.005 ? 0 : 10 + Math.min(80, dv / Math.max(1, b.v) * 100)) + Math.min(60, dd) / 3 + (m.pago ? 4 : 0) + (nao[b.id + "|" + m.k] ? 50 : 0) };
        }).sort(function (a, z) { return a.s - z.s; }).slice(0, 300).map(function (o, i) { var r = resumoItem(o.m, b.v); r.top = i < 3 && o.s < 25; return r; })
        .sort(function (a, z) { var da = a.dia || "0", dz = z.dia || "0"; return da < dz ? 1 : da > dz ? -1 : 0; });
}
export function resumoItem(m, vRef) {
    return { k: m.k, fonte: m.fonte, tipo: m.tipo, v: m.v, dia: m.dia || "", pago: !!m.pago, desc: m.desc || "", quem: m.quem || "", area: m.area || "", igual: vRef != null && Math.abs(m.v - vRef) < 0.005 };
}

/* 💡 "É isto?": movimento do banco sem vínculo e item com o mesmo valor (em aberto perto da data, ou pago à mão quase no mesmo dia) */
export function sugestoes(lanc, todos, v, cob) {
    var nao = {}; v.nao.forEach(function (x) { nao[x] = 1; });
    var ligado = {}; Object.keys(v.l).forEach(function (k) { ligado[v.l[k].b] = 1; });
    var desde = new Date(Date.now() - 3 * 3600000 - 60 * 86400000).toISOString().slice(0, 10);
    var cand = todos.filter(function (m) { return m.k && !v.l[m.k] && !cob[m.k] && !m.bco && !m.resumoMes && m.v > 0; });
    var r = [], usado = {};
    lanc.filter(function (l) { return doBanco(l) && !l.junto && !ligado[l.id] && l.dia >= desde && l.v > 0; })
        .sort(function (a, z) { return a.dia < z.dia ? 1 : -1; }).forEach(function (l) {
            var sai = l.tipo === "saida", melhor = null, ms = 99, n = 0;
            cand.forEach(function (m) {
                if (usado[m.k] || (m.tipo === "saida") !== sai || Math.abs(m.v - l.v) > 0.005 || nao[l.id + "|" + m.k]) return;
                var dd = m.dia ? (m.dia > l.dia ? difDias(m.dia, l.dia) : -difDias(m.dia, l.dia)) : 0;   // + = item marcado para depois do banco
                var ok = m.pago ? Math.abs(dd) <= 5 : (!m.dia || (dd >= -45 && dd <= 20));
                if (!ok) return;
                n++; var s = Math.abs(dd) + (m.pago ? 1 : 0);
                if (s < ms) { ms = s; melhor = m; }
            });
            if (!melhor) return;
            usado[melhor.k] = 1;
            r.push({ b: { id: l.id, dia: l.dia, v: l.v, tipo: sai ? "saida" : "entrada", desc: l.desc || "", cli: l.cli || "", conta: l.conta || "", forma: l.forma || "" }, item: resumoItem(melhor, l.v), outros: n - 1 });
        });
    return r.slice(0, 30);
}

/* ---------- ✓ Já pago antes (não lançar) (Farley, 28/dez/2026: "já foi pago em contas antigas, eu não quero registrar elas") ----------
   O item sai do ⏳ Em aberto sem lançar nada no caixa e não conta em nenhum total (fin:vinc, antigo: 1, cob = [k]).
   No lugar dele: evento/fornecedor ficam "pago"; tarefa fica recebida/paga sem lançamento (pg, antigo); lançamento em aberto
   fica feito. Parcela da Sports e chamado só saem da conta do Financeiro (na loja e na oficina continuam como estão).
   ↩️ Desfazer volta como estava. */
export async function marcarAntigo(env, k, item, por, semGravarV) {
    var v = await lerV(env);
    if (v.l[k]) throw new Error("Esse item já está vinculado ou marcado.");
    var p = k.split(":"), t = p[0], e = { b: "", t: t, antigo: 1, d: linha(item && (item.desc || item.quem) || "", 100), v: item ? item.v || 0 : 0, em: Date.now(), por: linha(por, 40), cob: [k], antes: {} };
    if (t === "ev") {
        var tarefas = await lerK(env, "tarefas", {}), c = tarefas && tarefas[p[1]], xi = c && c.caixa && (c.caixa.itens || []).filter(function (z) { return z && z.id === p[2]; })[0];
        if (!xi) throw new Error("Esse item não está mais no caixa do evento.");
        e.antes.pago = !!xi.pago;
        if (!xi.e && !xi.pago) { xi.pago = true; await env.DADOS.put("tarefas", JSON.stringify(tarefas)); await env.DADOS.put("versao", Date.now().toString(36)); }
    } else if (t === "evf") {
        var forn = await lerK(env, "fornecedores", {}), fi = (Array.isArray(forn && forn[p[1]]) ? forn[p[1]] : []).filter(function (f) { return f && slug(f.nome) + "~" + slug(f.tipo) === p.slice(2).join(":"); })[0];
        if (!fi) throw new Error("Esse fornecedor não está mais no evento.");
        e.antes.pago = !!fi.pago;
        if (!fi.pago) { fi.pago = true; await env.DADOS.put("fornecedores", JSON.stringify(forn)); await env.DADOS.put("versao", Date.now().toString(36)); }
    } else if (t === "tf") {
        var dados = await lerDados(env), tr = dados.tarefas.filter(function (z) { return z.id === p[1]; })[0];
        var i = parseInt(p[2], 10), it = tr && (i < 0 ? tr.pag : (tr.sub || [])[i]);
        if (!it) throw new Error("Esse pagamento não existe mais na tarefa.");
        if (it.pg) throw new Error("Esse pagamento já está marcado como feito.");
        e.antes.f = !!it.f;
        it.pg = hoje(); it.antigo = 1; if (i >= 0) it.f = true;
        await gravar(env, CH_DADOS, dados);
    } else if (t === "cx") {
        var cx = await lerCaixa(env), x = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (!x) throw new Error("Esse lançamento não existe mais.");
        e.antes.pago = x.pago === false ? false : true;
        if (x.pago === false) { await backupAntes(env, "jaPagoAntes", cx, "caixa:geral"); delete x.pago; await gravarCaixa(env, cx); }
    } else if (["sp", "spp", "spc", "atc", "atl"].indexOf(t) < 0) throw new Error("Esse item não dá para marcar.");
    if (semGravarV) return e;
    v = await lerV(env); v.l[k] = e; await gravarV(env, v);
    return e;
}
async function desfazerAntigo(env, k, e) {
    var p = k.split(":"), t = e.t || p[0], a = e.antes || {};
    if (t === "ev" && a.pago === false) {
        var tarefas = await lerK(env, "tarefas", {}), c = tarefas && tarefas[p[1]], xi = c && c.caixa && (c.caixa.itens || []).filter(function (z) { return z && z.id === p[2]; })[0];
        if (xi && xi.pago) { delete xi.pago; await env.DADOS.put("tarefas", JSON.stringify(tarefas)); await env.DADOS.put("versao", Date.now().toString(36)); }
    } else if (t === "evf" && a.pago === false) {
        var forn = await lerK(env, "fornecedores", {}), fi = (Array.isArray(forn && forn[p[1]]) ? forn[p[1]] : []).filter(function (f) { return f && slug(f.nome) + "~" + slug(f.tipo) === p.slice(2).join(":"); })[0];
        if (fi && fi.pago) { delete fi.pago; await env.DADOS.put("fornecedores", JSON.stringify(forn)); await env.DADOS.put("versao", Date.now().toString(36)); }
    } else if (t === "tf") {
        var dados = await lerDados(env), tr = dados.tarefas.filter(function (z) { return z.id === p[1]; })[0];
        var i = parseInt(p[2], 10), it = tr && (i < 0 ? tr.pag : (tr.sub || [])[i]);
        if (it && it.antigo) { delete it.pg; delete it.antigo; if (i >= 0) it.f = !!a.f; await gravar(env, CH_DADOS, dados); }
    } else if (t === "cx" && a.pago === false) {
        var cx = await lerCaixa(env), x = cx.lanc.filter(function (l) { return l.id === p[1]; })[0];
        if (x) { x.pago = false; await gravarCaixa(env, cx); }
    }
    var v = await lerV(env); delete v.l[k]; await gravarV(env, v);
}
export function listaAntigos(v) {
    return Object.keys(v.l).filter(function (k) { return v.l[k].antigo; }).map(function (k) { var e = v.l[k]; return { k: k, d: e.d, v: e.v, em: e.em }; })
        .sort(function (a, z) { return z.em - a.em; });
}

/* Uma vez (pedido de 28/dez/2026): os itens em aberto do evento "Heitor 3 meses" (já pagos em contas antigas) saem do em aberto, sem lançar.
   Só eventos com "heitor" e "3 meses" no nome; só itens e fornecedores ainda não pagos; nada é apagado. Guarda cópia antes (R2). */
function semAc(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
export async function semearHeitor3(env) {
    var v = await lerV(env); if (v.heitor3b) return 0;   // 2ª vez (28/dez): a 1ª pode ter rodado antes de ele abrir de novo
    var eventos = await lerK(env, "eventos", []), alvo = (Array.isArray(eventos) ? eventos : []).filter(function (ev) { var n = semAc(ev && (ev.titulo || ev.nome || ev.id)); return /heitor/.test(n) && /(^|[^0-9])3\s*m/.test(n); });
    if (!alvo.length) { v.heitor3b = Date.now(); v.heitor3n = 0; await gravarV(env, v); return 0; }
    var tarefas = await lerK(env, "tarefas", {}), forn = await lerK(env, "fornecedores", {}), n = 0, novos = {};
    await backupAntes(env, "heitor3", { tarefas: tarefas, fornecedores: forn }, "eventos:tarefas+fornecedores");
    alvo.forEach(function (ev) {
        var nomeEv = linha(ev.titulo || ev.id, 60), c = tarefas && tarefas[ev.id], its = c && c.caixa && Array.isArray(c.caixa.itens) ? c.caixa.itens : [], detalhados = {};
        its.forEach(function (x) {
            if (!x || !x.id) return;
            if (x.forn) detalhados[String(x.forn).toLowerCase()] = 1;
            if (x.e || x.pago || !valorCx(x.v)) return;
            var k = "ev:" + ev.id + ":" + x.id; if (v.l[k]) return;
            x.pago = true; n++;
            novos[k] = { b: "", t: "ev", antigo: 1, d: linha(nomeEv + " · " + (x.d || x.cat || "Gasto"), 100), v: valorCx(x.v), em: Date.now(), por: "pedido do Farley", cob: [k], antes: { pago: false } };
        });
        (Array.isArray(forn && forn[ev.id]) ? forn[ev.id] : []).forEach(function (f) {
            if (!f || f.pago || !valorCx(f.valor) || detalhados[String(f.nome || "").toLowerCase()]) return;
            var k = "evf:" + ev.id + ":" + slug(f.nome) + "~" + slug(f.tipo); if (v.l[k]) return;
            f.pago = true; n++;
            novos[k] = { b: "", t: "evf", antigo: 1, d: linha(nomeEv + " · " + (f.nome || f.tipo || "Fornecedor"), 100), v: valorCx(f.valor), em: Date.now(), por: "pedido do Farley", cob: [k], antes: { pago: false } };
        });
    });
    if (n) { await env.DADOS.put("tarefas", JSON.stringify(tarefas)); await env.DADOS.put("fornecedores", JSON.stringify(forn)); await env.DADOS.put("versao", Date.now().toString(36)); }
    v = await lerV(env); Object.assign(v.l, novos); v.heitor3b = Date.now(); v.heitor3n = (v.heitor3n || 0) + n; await gravarV(env, v);
    return n;
}

/* Uma vez (Farley, 28/dez/2026: "o que eu paguei de eventos desse mês, do que já tem agora de eventos, você tira... O próximo evento
   já vai ficar, esse não"): tudo dos eventos que já aconteceram (dia do evento até hoje) sai do 💰 Financeiro como "já pago antes":
   itens do caixa do evento (gastos e entradas, pagos ou não) e fornecedores. Fica tudo no evento como registro (os em aberto ficam
   marcados pagos lá). Não mexe no que já está vinculado a um movimento do banco, nem em nada que veio dos bancos, nem nos eventos futuros.
   Guarda cópia antes (R2) e o resumo em fin:vinc.evAntigos = { em, ate, n, eventos: [nomes] } (aparece em ↩️ Já pagos antes). */
export async function semearEventosAntigos(env) {
    var v = await lerV(env); if (v.evAntigos) return 0;
    var hj = hoje(), eventos = await lerK(env, "eventos", []), tarefas = await lerK(env, "tarefas", {}), forn = await lerK(env, "fornecedores", {});
    var alvo = (Array.isArray(eventos) ? eventos : []).filter(function (ev) { return ev && ev.id && DIA_OK.test(ev.data || "") && ev.data <= hj; });
    await backupAntes(env, "eventosAntigos", { tarefas: tarefas, fornecedores: forn }, "eventos:tarefas+fornecedores");
    var n = 0, novos = {}, nomes = [], mudouT = false, mudouF = false;
    alvo.forEach(function (ev) {
        var nomeEv = linha(ev.titulo || ev.id, 60), c = tarefas && tarefas[ev.id], its = c && c.caixa && Array.isArray(c.caixa.itens) ? c.caixa.itens : [], detalhados = {}, nEv = 0;
        its.forEach(function (x) { if (x && x.forn) detalhados[String(x.forn).toLowerCase()] = 1; });
        its.forEach(function (x) {
            if (!x || !x.id || !valorCx(x.v)) return;
            var k = "ev:" + ev.id + ":" + x.id; if (v.l[k]) return;
            var era = !!x.pago; if (!x.e && !x.pago) { x.pago = true; mudouT = true; }
            novos[k] = { b: "", t: "ev", antigo: 1, d: linha(nomeEv + " · " + (x.d || x.cat || (x.e ? "Entrada" : "Gasto")), 100), v: valorCx(x.v), em: Date.now(), por: "pedido do Farley (eventos antigos)", cob: [k], antes: { pago: era } };
            nEv++;
        });
        (Array.isArray(forn && forn[ev.id]) ? forn[ev.id] : []).forEach(function (f) {
            if (!f || !valorCx(f.valor) || detalhados[String(f.nome || "").toLowerCase()]) return;
            var k = "evf:" + ev.id + ":" + slug(f.nome) + "~" + slug(f.tipo); if (v.l[k]) return;
            var era = !!f.pago; if (!f.pago) { f.pago = true; mudouF = true; }
            novos[k] = { b: "", t: "evf", antigo: 1, d: linha(nomeEv + " · " + (f.nome || f.tipo || "Fornecedor"), 100), v: valorCx(f.valor), em: Date.now(), por: "pedido do Farley (eventos antigos)", cob: [k], antes: { pago: era } };
            nEv++;
        });
        if (nEv) { n += nEv; nomes.push(nomeEv + " (" + nEv + ")"); }
    });
    if (mudouT) await env.DADOS.put("tarefas", JSON.stringify(tarefas));
    if (mudouF) await env.DADOS.put("fornecedores", JSON.stringify(forn));
    if (mudouT || mudouF) await env.DADOS.put("versao", Date.now().toString(36));
    v = await lerV(env); Object.keys(novos).forEach(function (k) { if (!v.l[k]) v.l[k] = novos[k]; });
    v.evAntigos = { em: Date.now(), ate: hj, n: n, eventos: nomes }; await gravarV(env, v);
    return n;
}
