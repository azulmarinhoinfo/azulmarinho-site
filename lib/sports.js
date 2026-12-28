/* =========================================================
   👕 Gestão da loja Sports dentro do site (Farley, 25/dez/2026, itens 6, 7 e 9 da lista dele):
   "gestão da Sports no site, no padrão da Informática (a loja pública fica)".

   O KV "DADOS" é o mesmo da loja (sports.azulmarinhoinfo.com.br): tudo dela fica em "sports:…".
     sports:encomenda:<id>  { id, numero, em, nome, whats, obs, itens, status, nota, etapas, parcelas, pagamentos,
                              valores, rastreio, paraEstoque, estoqueBaixa, historico, mudouEm }
     sports:estoque         { itens: [{ id, path, title, size, qty, custo?, obs? }], mov: [...] }
   O painel completo da loja continua lá (/sports/admin/): valores, pagamentos, parcelas, lotes, lixeira.
   Aqui o site mexe só em: etapa (andamento), rastreio, anotação e quantidade do estoque, gravando o
   histórico IGUAL ao da loja (e.historico), para o "desfazer" de lá continuar funcionando.
   Os PREÇOS da loja não são mudados aqui (só leitura, /api/precos-loja da loja).

   ⑨ Clientes (sincronizarClientes): cada cliente das encomendas entra no 👥 cadastro único (clientes:dados)
     com o segmento "sports". Quem já existe pelo TELEFONE (DDD + 8 últimos números, com ou sem o 9 e o 55)
     só ganha o segmento; nome igual sem telefone ganha o telefone e o segmento. Ninguém é apagado.

   ⑦ Tarefas (sincronizarTarefas): cada ETAPA de uma encomenda aberta vira uma tarefa no grupo 👕 Sports
     da /agenda/, subcategoria "Encomendas" (criada sozinha), etiqueta #encomenda,
     origem { tipo: "sports", id: <encomenda> } e chSt = etapa. Quando a encomenda muda de etapa (aqui ou no
     painel da loja), a tarefa da etapa anterior é concluída e nasce a da etapa nova (igual ao 🚦 Status).
     Entregue ou cancelada: conclui e não cria outra. Concluir a tarefa na /agenda/ NÃO mexe na encomenda.
     Encomenda que já estava entregue/cancelada quando isto entrou no ar não ganha tarefa.
     O prazo da tarefa é o dia em que a encomenda entrou na etapa, só nas etapas que pedem uma ação
     (fazer o pedido, avisar que chegou, entregar); nas de espera (pedido feito, transporte) fica sem prazo.

   sincronizarTudo roda no máximo 1 vez a cada 2 minutos (chave "sports:site:sync", some sozinha),
   ao abrir a /loja/, a /agenda/ ou os Clientes da Sports.
   ========================================================= */

import { lerDados, gravar, CH_DADOS, novoId as novoIdAg, itensDasTarefas, itensExternos, CH_CONFIG as CH_CFG_AG, RESERVAS_PADRAO, hojeBrasilia, ler as lerAg } from "./agenda.js";
import { horariosLivres } from "./pedidos.js";
import { lerClientes, gravarClientes, novoId as novoIdCli, chave as chaveNome, VER_PADRAO } from "./clientes.js";
import { encomendasSports } from "./caixa.js";

var CH_ENC = "sports:encomenda:";
var CH_EST = "sports:estoque";
var CH_SYNC = "sports:site:sync";
var ID_SP = /^[a-z0-9]{4,20}$/;
export var LINK_PAINEL = "https://sports.azulmarinhoinfo.com.br/admin/";

/* Mesmas etapas do painel da loja (functions/api/admin/encomendas.js de lá). "pago" é antiga. */
export var ETAPAS = [
    { id: "novo", n: "Nova", i: "🆕", acao: "🛒 Fazer o pedido no fornecedor", prazo: true },
    { id: "pago", n: "Paga (antiga)", i: "💵", acao: "🛒 Fazer o pedido no fornecedor", prazo: true },
    { id: "pedido", n: "Pedido feito", i: "📝", acao: "📦 Esperar o fornecedor enviar (pôr o rastreio)" },
    { id: "transporte", n: "Em transporte", i: "🚚", acao: "🚚 Acompanhar a entrega pelo rastreio" },
    { id: "chegou", n: "Chegou", i: "📬", acao: "📲 Avisar o cliente que chegou", prazo: true },
    { id: "aguardando", n: "Aguardando entrega", i: "🤝", acao: "🤝 Entregar ao cliente", prazo: true },
    { id: "entregue", n: "Entregue", i: "🏁", fim: true },
    { id: "cancelado", n: "Cancelada", i: "✖️", fim: true }
];
export function etapaDe(id) { return ETAPAS.filter(function (x) { return x.id === id; })[0] || null; }
var ORDEM = ["novo", "pedido", "transporte", "chegou", "aguardando", "entregue"];
export function proximaEtapa(id) { var i = ORDEM.indexOf(id === "pago" ? "novo" : id); return i >= 0 && i < ORDEM.length - 1 ? ORDEM[i + 1] : ""; }

function lerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
function novoIdSp() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function txt(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max); }
function n4(n) { return String(n || 0).padStart(4, "0"); }
function diaBr(iso) { var d = String(iso || ""); return d.length >= 10 ? d.slice(0, 10) : ""; }
function diaBrasilia(iso) { var t = Date.parse(iso || ""); return isNaN(t) ? "" : new Date(t - 3 * 3600000).toISOString().slice(0, 10); }

/* ---------- Histórico igual ao da loja (lib/historico.js de lá) ---------- */
var FORA_H = ["historico", "mudouEm", "id", "numero", "em"];
function registrar(e, antes, desc) {
    var chaves = {};
    Object.keys(antes).concat(Object.keys(e)).forEach(function (k) { if (FORA_H.indexOf(k) < 0) chaves[k] = true; });
    var a = {}, d = {}, mudou = false;
    Object.keys(chaves).forEach(function (k) {
        var va = antes[k] === undefined ? null : antes[k], vd = e[k] === undefined ? null : e[k];
        if (JSON.stringify(va) !== JSON.stringify(vd)) { a[k] = va; d[k] = vd; mudou = true; }
    });
    if (!mudou) return false;
    var h = Array.isArray(antes.historico) ? antes.historico.slice() : [];
    h.unshift({ id: novoIdSp(), em: new Date().toISOString(), antes: a, depois: d, desc: String(desc || "").slice(0, 140) });
    e.historico = h.slice(0, 80);
    return true;
}

/* ---------- 🏷️ Estoque (igual ao lib/estoque.js da loja) ---------- */
export async function lerEstoque(env) {
    var d = lerJson(await env.DADOS.get(CH_EST) || "null") || {};
    return { itens: Array.isArray(d.itens) ? d.itens : [], mov: Array.isArray(d.mov) ? d.mov : [] };
}
async function gravarEstoque(env, est) {
    est.itens = est.itens.filter(function (x) { return x.qty > 0 || x.manter; });
    est.mov = est.mov.slice(-300);
    await env.DADOS.put(CH_EST, JSON.stringify(est));
}
function mexer(est, it, qtd, motivo, numero) {
    var x = est.itens.filter(function (y) { return y.path === it.path && y.size === it.size; })[0];
    if (!x) {
        if (qtd <= 0) return 0;
        x = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), path: it.path, title: it.title || it.path, size: it.size, qty: 0, em: new Date().toISOString() };
        est.itens.push(x);
    }
    var antes = x.qty;
    x.qty = Math.max(0, x.qty + qtd);
    var feito = x.qty - antes;
    if (feito) {
        var m = { em: new Date().toISOString(), path: x.path, title: x.title, size: x.size, qtd: feito, motivo: String(motivo || "").slice(0, 120) };
        if (numero) m.n = numero;
        est.mov.push(m);
    }
    return feito;
}
/* ➕/➖ no estoque pela /loja/ */
export async function mexerEstoque(env, id, qtd, motivo, quem) {
    var est = await lerEstoque(env), x = est.itens.filter(function (i) { return i.id === id; })[0];
    if (!x) return { erro: "Camisa não encontrada no estoque." };
    var q = Math.round(+qtd);
    if (!q || Math.abs(q) > 500) return { erro: "Quantidade inválida." };
    mexer(est, x, q, txt(motivo, 80) || ((q > 0 ? "Entrada" : "Saída") + " pelo site (" + txt(quem, 30) + ")"));
    await gravarEstoque(env, est);
    return { ok: true, estoque: est };
}

/* Mesma regra do painel da loja (estoqueNaEtapa): compra para o estoque que chegou → peças entram e ela fica
   entregue; encomenda cancelada → peças de pronta entrega voltam; descancelada → saem de novo. */
async function estoqueNaEtapa(env, e, antes) {
    var mudou = false, est = null;
    async function abrir() { if (!est) est = await lerEstoque(env); return est; }
    if (e.paraEstoque && !e.estoqueEntrou && ["chegou", "aguardando", "entregue"].indexOf(e.status) >= 0) {
        await abrir();
        (e.itens || []).forEach(function (it) { mexer(est, it, it.qty, "Chegou da compra para o estoque nº " + e.numero, e.numero); });
        e.estoqueEntrou = new Date().toISOString();
        e.status = "entregue";
        e.etapas = e.etapas || {};
        e.etapas.entregue = Object.assign({}, e.etapas.entregue, { em: e.estoqueEntrou, obs: "🏷️ Peças colocadas no estoque" });
        mudou = true;
    }
    if (e.estoqueBaixa && e.estoqueBaixa.length) {
        if (e.status === "cancelado" && antes.status !== "cancelado" && !e.estoqueDevolvido) {
            await abrir();
            e.estoqueBaixa.forEach(function (it) { mexer(est, it, it.qty, "Voltou: encomenda nº " + e.numero + " cancelada", e.numero); });
            e.estoqueDevolvido = true; mudou = true;
        } else if (e.status !== "cancelado" && antes.status === "cancelado" && e.estoqueDevolvido) {
            await abrir();
            e.estoqueBaixa.forEach(function (it) { mexer(est, it, -it.qty, "Saiu de novo: encomenda nº " + e.numero + " reaberta", e.numero); });
            delete e.estoqueDevolvido; mudou = true;
        }
    }
    if (mudou) await gravarEstoque(env, est);
}

/* ---------- 📦 Mudar uma encomenda pela /loja/ (etapa, rastreio, anotação) ---------- */
export async function mudarEncomenda(env, id, o, quem) {
    if (!ID_SP.test(id || "")) return { erro: "Encomenda inválida." };
    var e = lerJson(await env.DADOS.get(CH_ENC + id));
    if (!e) return { erro: "Encomenda não encontrada (talvez já apagada)." };
    var antes = copia(e), desc = [];
    if (o.status !== undefined) {
        var et = etapaDe(o.status);
        if (!et) return { erro: "Etapa inválida." };
        if (e.status !== o.status) {
            e.etapas = e.etapas && typeof e.etapas === "object" ? e.etapas : {};
            e.etapas[o.status] = Object.assign({}, e.etapas[o.status], { em: new Date().toISOString() });
            desc.push("Etapa: " + ((etapaDe(antes.status) || {}).n || antes.status) + " → " + et.n);
        }
        e.status = o.status;
    }
    if (o.rastreio !== undefined) {
        var rs = txt(o.rastreio, 60);
        if (rs) e.rastreio = rs; else delete e.rastreio;
        desc.push("Rastreio");
    }
    if (o.nota !== undefined) { e.nota = String(o.nota || "").slice(0, 1000); desc.push("Anotação"); }
    if (o.status !== undefined) await estoqueNaEtapa(env, e, antes);
    if (!registrar(e, antes, "🌐 Pelo site (" + txt(quem, 30) + "): " + desc.join(", "))) return { ok: true, encomenda: e, igual: true };
    e.mudouEm = new Date().toISOString();
    await env.DADOS.put(CH_ENC + e.id, JSON.stringify(e));
    try { await env.DADOS.delete(CH_SYNC); await env.DADOS.delete("agenda:cache:sports"); } catch (x) {}
    return { ok: true, encomenda: e };
}

/* ---------- ⑨ Clientes da loja no cadastro único ---------- */
/* Chave do telefone: DDD + 8 últimos números (assim 31 9 8888-7777, 3188887777 e +55… são o mesmo) */
export function chaveTel(t) {
    var d = String(t || "").replace(/\D/g, "");
    if (d.length >= 12 && d.slice(0, 2) === "55") d = d.slice(2);
    if (d.length === 11) d = d.slice(0, 2) + d.slice(3);
    return d.length === 10 ? d : "";
}
export async function sincronizarClientes(env, encs) {
    var d = await lerClientes(env), mudou = false, novos = 0, ligados = 0, agora = Date.now();
    var porTel = {}, porNome = {};
    d.lista.forEach(function (c) {
        var k = chaveTel(c.tel); if (k && !porTel[k]) porTel[k] = c;
        (c.resp || []).forEach(function (r) { var kr = chaveTel(r.tel); if (kr && !porTel[kr]) porTel[kr] = c; });
        var kn = chaveNome(c.nome); if (kn && !porNome[kn]) porNome[kn] = c;
    });
    function comSports(c) {
        var ss = Array.isArray(c.segs) && c.segs.length ? c.segs.slice() : [c.seg || "informatica"];
        if (ss.indexOf("sports") >= 0 || ss.length >= 12) return false;
        ss.push("sports"); c.segs = ss; c.seg = ss[0]; c.editadoEm = agora;
        return true;
    }
    /* o nome mais novo de cada telefone */
    var vistos = {};
    (encs || []).slice().sort(function (a, b) { return String(b.em || "") < String(a.em || "") ? -1 : 1; }).forEach(function (e) {
        if (!e || e.paraEstoque || e.status === "cancelado" && !(e.pagamentos || []).length) return;
        var k = chaveTel(e.whats), nome = txt(e.nome, 80);
        if (!k || nome.length < 2 || vistos[k]) return;
        vistos[k] = 1;
        var c = porTel[k];
        if (!c) {
            var pn = porNome[chaveNome(nome)];
            if (pn && !pn.tel) { pn.tel = String(e.whats).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); pn.wa = true; pn.editadoEm = agora; c = pn; porTel[k] = pn; mudou = true; }
        }
        if (c) { if (comSports(c)) { ligados++; mudou = true; } return; }
        if (d.lista.length >= 2000) return;
        c = { id: novoIdCli(), nome: nome, tel: String(e.whats).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""), wa: true,
              seg: "sports", segs: ["sports"], criadoEm: agora, origem: "sports",
              acesso: { ligado: false, cod: "", ver: Object.assign({}, VER_PADRAO) } };
        d.lista.push(c); porTel[k] = c; porNome[chaveNome(nome)] = porNome[chaveNome(nome)] || c;
        novos++; mudou = true;
    });
    if (mudou) await gravarClientes(env, d);
    return { novos: novos, ligados: ligados, porTel: porTel };
}

/* ---------- ⑦ Etapas das encomendas viram tarefas na /agenda/ ---------- */
function grupoSports(dados) {
    var g = dados.listas.filter(function (l) { return l.id === "sports"; })[0] ||
        dados.listas.filter(function (l) { return chaveNome(l.nome).indexOf("sports") >= 0; })[0];
    if (!g && dados.listas.length < 40) { g = { id: "sports", nome: "Sports", icone: "👕", cor: "#EA580C", subs: [], particular: false, criadoPor: "admin" }; dados.listas.push(g); }
    if (!g) return { lista: "geral", subcat: "" };
    if (!Array.isArray(g.subs)) g.subs = [];
    var s = g.subs.filter(function (x) { return chaveNome(x.nome) === "encomendas"; })[0];
    if (!s && g.subs.length < 30) { s = { id: novoIdAg(), nome: "Encomendas" }; g.subs.push(s); }
    return { lista: g.id, subcat: s ? s.id : "" };
}
function tituloTarefa(e, et) {
    var quem = e.paraEstoque ? "🏷️ Compra para o estoque" : txt(e.nome, 50) || "Cliente";
    var pecas = (e.itens || []).reduce(function (s, it) { return s + (+it.qty || 0); }, 0);
    return "👕 Encomenda Nº " + n4(e.numero) + " — " + quem + " — " + et.acao + " (" + pecas + (pecas === 1 ? " peça" : " peças") + ")";
}
function notaTarefa(e) {
    var l = (e.itens || []).slice(0, 15).map(function (it) {
        return "• " + (it.qty || 1) + "× " + txt(it.title, 90) + " · " + txt(it.size, 12) + (it.perso ? " · ✍️ " + [it.perso.nome, it.perso.numero].filter(Boolean).join(" ") : "") + (it.pronta ? " · ⚡ pronta entrega" : "");
    });
    if ((e.itens || []).length > 15) l.push("• … e mais " + ((e.itens || []).length - 15));
    if (e.rastreio) l.push("Rastreio: " + txt(e.rastreio, 60));
    if (e.obs) l.push("Obs. do cliente: " + txt(e.obs, 300));
    l.push("Abrir na gestão da loja: /loja/#enc=" + e.id);
    return l.join("\n");
}
export async function sincronizarTarefas(env, encs, porTel) {
    var dados = await lerDados(env), antes = JSON.stringify(dados), agora = Date.now(), gs = null;
    var abertas = {}, todas = {};
    dados.tarefas.forEach(function (t) {
        if (!t.origem || t.origem.tipo !== "sports") return;
        (todas[t.origem.id] = todas[t.origem.id] || []).push(t);
        if (!t.feito && !t.naoFez) abertas[t.origem.id] = t;
    });
    /* 📬 28/dez/2026 ("assim que enviar as mensagens, elas já podem sair da agenda"): a tarefa "📲 Avisar o cliente que chegou"
       fica concluída quando o H4 já avisou (marca a|sp:<id>|chegou em zap:jarvis:estado). Uma vez só: as encomendas 0022, 0024 e 0025,
       avisadas pela Central em 27/12 à noite, também saem. */
    var marcasH4 = {}; try { var estH4 = JSON.parse(await env.DADOS.get("zap:jarvis:estado") || "{}"); marcasH4 = (estH4 && estH4.marcas) || {}; } catch (eM) {}
    dados.feitos = dados.feitos && typeof dados.feitos === "object" ? dados.feitos : {};
    var umaVez = !dados.feitos.chegouCentral2712;
    (encs || []).forEach(function (e) {
        var a = e && abertas[e.id];
        if (!a || a.chSt !== "chegou" || e.status !== "chegou") return;
        if (marcasH4["a|sp:" + e.id + "|chegou"]) { a.feito = true; a.feitoEm = agora; a.feitoPor = "🤖 H4 avisou o cliente que chegou"; delete abertas[e.id]; }
        else if (umaVez && [22, 24, 25].indexOf(+e.numero) >= 0) { a.feito = true; a.feitoEm = agora; a.feitoPor = "📲 Aviso de chegada mandado pela Central (27/12)"; delete abertas[e.id]; }
    });
    dados.feitos.chegouCentral2712 = 1;
    (encs || []).forEach(function (e) {
        if (!e || !ID_SP.test(e.id || "")) return;
        var et = etapaDe(e.status) || etapaDe("novo"), aberta = abertas[e.id], ja = todas[e.id] || [], anterior = null;
        /* a etapa da tarefa aberta é outra: conclui (a encomenda andou) */
        if (aberta && aberta.chSt !== e.status) {
            aberta.feito = true; aberta.feitoEm = agora;
            aberta.feitoPor = "Encomenda: " + et.n;
            anterior = aberta; aberta = null;
        }
        if (aberta) {   /* atualiza só o título e a anotação (o resto ele muda à vontade na /agenda/) */
            aberta.t = tituloTarefa(e, et); aberta.nota = notaTarefa(e);
            if (!aberta.cliId && porTel) { var cA = porTel[chaveTel(e.whats)]; if (cA && !e.paraEstoque) aberta.cliId = cA.id; }
            return;
        }
        if (et.fim) return;
        /* já teve tarefa desta etapa (concluída à mão na /agenda/): não cria de novo */
        if (ja.some(function (t) { return t.chSt === e.status; })) return;
        if (dados.tarefas.length >= 3000) return;
        if (!gs) gs = grupoSports(dados);
        var entrou = diaBrasilia(((e.etapas || {})[e.status] || {}).em || e.mudouEm || e.em) || diaBr(new Date(agora - 3 * 3600000).toISOString());
        var t = { id: novoIdAg(), t: tituloTarefa(e, et), nota: notaTarefa(e), lista: gs.lista, subcat: gs.subcat, prio: 0, flag: false, tags: ["encomenda"],
                  prazo: et.prazo ? entrou : "", prazoHora: "", resp: "admin", privada: false, sub: [], repete: "",
                  origem: { tipo: "sports", id: e.id }, chSt: e.status, criadoPor: "admin", autor: "Loja Sports", criadoEm: agora, feito: false };
        if (!t.subcat) delete t.subcat;
        var c = porTel && !e.paraEstoque ? porTel[chaveTel(e.whats)] : null;
        if (c) t.cliId = c.id;
        /* 26/dez/2026: a tarefa da etapa nova herda o que ele pôs na anterior: quem faz (H4/Bob, o que faz e instruções),
           🚦 status, cliente e o 💰 que ainda não foi recebido (sai da anterior, para não contar duas vezes) */
        if (anterior) {
            ["resp", "agFaz", "agInstr", "st", "stDesde", "cliId", "prio", "flag", "end"].forEach(function (k) { if (anterior[k] !== undefined && anterior[k] !== "") t[k] = copia(anterior[k]); });
            if (anterior.pag && !anterior.pag.pg && anterior.pag.tipo !== "pagar") { t.pag = copia(anterior.pag); delete t.pag.ref; delete anterior.pag; }
        }
        dados.tarefas.push(t);
    });
    /* encomenda apagada na loja: a tarefa aberta dela some (as concluídas ficam no histórico) */
    var existe = {};
    (encs || []).forEach(function (e) { if (e && e.id) existe[e.id] = 1; });
    if ((encs || []).length) dados.tarefas = dados.tarefas.filter(function (t) { return !(t.origem && t.origem.tipo === "sports" && !existe[t.origem.id] && !t.feito); });
    /* 🕒 28/dez/2026 (Farley: "eu gostaria que elas não ficassem lá como o dia todo, e sim colocassem um horário vago na agenda...
       Não pode sobrepor um outro horário que já tem marcado e nem os horários que estão marcados"): a tarefa da encomenda que é dele
       (pedir no fornecedor, entregar...) ganha o primeiro horário vago a partir do dia do prazo, fora dos ⏰ horários reservados
       (Futurotec, dormir, missa) e sem cair em cima de outra coisa da agenda. Mover depois é com ele. */
    await horarioVago(env, dados);
    if (JSON.stringify(dados) !== antes) { await gravar(env, CH_DADOS, dados); return true; }
    return false;
}
function somaDiaSp(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
async function horarioVago(env, dados) {
    var hoje = hojeBrasilia();
    /* 🌙 Seg a sex o horário livre de verdade dele é à noite, depois das 20h. Uma tarefa que o próprio site pôs antes das 20h num
       dia de semana (agAuto = "dia hora" ainda igual ao horário dela, ou seja, ele não mexeu) vai de novo para depois das 20h. */
    var semana = function (d) { var w = new Date(d + "T12:00:00Z").getUTCDay(); return w >= 1 && w <= 5; };
    var falta = dados.tarefas.filter(function (t) {
        if (!t || t.feito || t.naoFez || !t.origem || t.origem.tipo !== "sports" || !t.prazo || t.resp === "jarvis" || t.resp === "sexta") return false;
        if (!t.ag && !t.agAuto) return true;
        return t.ag && (t.agAuto === 1 || t.agAuto === t.ag.dia + " " + t.ag.ini) && semana(t.ag.dia) && t.ag.ini < "20:00" && t.ag.dia >= hoje;
    });
    falta.forEach(function (t) { if (t.ag && t.agAuto) delete t.ag; });
    if (!falta.length) return;
    var ate = somaDiaSp(hoje, 30);
    var itens = itensDasTarefas(dados.tarefas, hoje, ate, dados.listas);
    try { itens = itens.concat(await itensExternos(env, hoje, ate, true)); } catch (e) {}
    var cfg = await lerAg(env, CH_CFG_AG, {}) || {};
    var res = Array.isArray(cfg.reservas) ? cfg.reservas : RESERVAS_PADRAO;
    var a = new Date(Date.now() - 3 * 3600000), agoraMin = a.getUTCHours() * 60 + a.getUTCMinutes();
    falta.sort(function (x, y) { return x.prazo < y.prazo ? -1 : 1; }).forEach(function (t) {
        var d0 = t.prazo > hoje ? t.prazo : hoje;
        var l = horariosLivres({ seg: "", turnoId: "" }, itens, res, { hoje: d0, agoraMin: d0 === hoje ? agoraMin : -120, dur: 30, dias: 21, maxDias: 21 });
        var achou = null;
        l.some(function (d) { var hs = d.horas.filter(function (x) { return !semana(d.dia) || x.ini >= "20:00"; }); if (hs.length) { achou = { dia: d.dia, h: hs[0] }; return true; } return false; });
        if (!achou) return;
        var h = achou.h, fim = h.ini.slice(0, 3) + "30";
        t.ag = { dia: achou.dia, ini: h.ini, fim: fim };
        t.agAuto = achou.dia + " " + h.ini;
        itens.push({ dia: achou.dia, ini: h.ini, fim: fim, quem: "admin" });
    });
}

/* Clientes + tarefas, no máximo 1 vez a cada 2 minutos (forcar = agora) */
export async function sincronizarTudo(env, forcar, encs) {
    if (!env || !env.DADOS) return null;
    if (!forcar && await env.DADOS.get(CH_SYNC)) return null;
    await env.DADOS.put(CH_SYNC, String(Date.now()), { expirationTtl: 120 });
    encs = encs || await encomendasSports(env);
    var cl = await sincronizarClientes(env, encs);
    var tf = await sincronizarTarefas(env, encs, cl.porTel);
    return { clientesNovos: cl.novos, clientesLigados: cl.ligados, tarefas: tf };
}
