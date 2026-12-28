/* =========================================================
   👥 Cadastro único de clientes (Farley, 28/dez/2026)
   "a tela principal do cadastro de clientes... onde está azul marinho, que está o Roma, que está o Betinho,
    que está os outros clientes Célio que eu fiz lá. Não vai perder nada daquilo lá não, né?
    Aquilo para mim é importante ter todos aqueles detalhes."

   - O cadastro OFICIAL é o da tela principal de Clientes (KV clientes:dados). Nada dele é apagado ou trocado:
     daqui só ACRESCENTA o que falta (telefone, e-mail, CPF/CNPJ, endereço, anotação vazios) e mais um segmento.
   - Cada cliente dos 🎫 Atendimentos (Informática atend:clientes, Volt atend:volt:clientes, Vigia atend:vigia:clientes)
     ganha cliId = id do cliente da tela principal. O cliente principal guarda atId (o primeiro, como antes)
     e atIds (todos os ligados, de todas as empresas): chamados e caixa de todos aparecem na tela dele.
   - Mesma pessoa = mesmo telefone (com ou sem 55 e o 9, chaveTel de lib/contatos.js); sem telefone igual,
     o mesmo nome (sem acento) e sem telefone diferente.
   - Sem par claro (dois clientes com o mesmo telefone ou nome, ou mesmo nome com telefone diferente):
     não liga nada, fica como está (aparece em "dos Atendimentos" na tela de Clientes para trazer com um toque).
   - Cliente dos Atendimentos que não existe na tela principal entra nela (cadastro novo, com os dados de lá).
   - Junta uma vez (juntarTudo, marca clientes:dados.unicoV1), com cópia de segurança antes no KV
     (clientes:backup:unico) e no R2 (backups/antes/). Depois, cada cliente novo ou editado nos Atendimentos
     liga sozinho (ligarUm, chamado pelo /api/atendimentos).
   ========================================================= */

import { lerClientes, gravarClientes, limparCliente, novoId, chave, ehCelular, VER_PADRAO } from "./clientes.js";
import { EMPRESAS, EMP_IDS, chaves } from "./atendimentos.js";
import { chaveTel } from "./contatos.js";

var MAX_CLI = 2000;

async function lerJ(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}

/* Todos os ids dos Atendimentos ligados a um cliente da tela principal */
export function idsAt(c) {
    var r = [];
    if (c && c.atId) r.push(c.atId);
    (c && Array.isArray(c.atIds) ? c.atIds : []).forEach(function (x) { if (x && r.indexOf(x) < 0) r.push(x); });
    return r;
}

function endDe(a) { return [a.end, a.bairro, a.cidade].filter(Boolean).join(", "); }
function telsDe(a) { return [a.tel, a.tel2].map(chaveTel).filter(Boolean); }

function indice(lista) {
    var porTel = {}, porNome = {}, porAt = {}, porId = {};
    lista.forEach(function (c) {
        if (c.id) porId[c.id] = c;
        var kt = chaveTel(c.tel); if (kt) (porTel[kt] = porTel[kt] || []).push(c);
        var kn = chave(c.nome); if (kn) (porNome[kn] = porNome[kn] || []).push(c);
        idsAt(c).forEach(function (x) { porAt[x] = c; });
    });
    return { porTel: porTel, porNome: porNome, porAt: porAt, porId: porId };
}
function poe(ix, c) {
    if (c.id) ix.porId[c.id] = c;
    var kt = chaveTel(c.tel); if (kt && (ix.porTel[kt] = ix.porTel[kt] || []).indexOf(c) < 0) ix.porTel[kt].push(c);
    var kn = chave(c.nome); if (kn && (ix.porNome[kn] = ix.porNome[kn] || []).indexOf(c) < 0) ix.porNome[kn].push(c);
    idsAt(c).forEach(function (x) { ix.porAt[x] = c; });
}

/* Acha o par de um cliente dos Atendimentos na tela principal.
   { c } = par claro · { duvida: true } = sem par claro · {} = não existe lá */
function acharPar(ix, a) {
    if (a.cliId && ix.porId[a.cliId]) return { c: ix.porId[a.cliId] };
    if (ix.porAt[a.id]) return { c: ix.porAt[a.id] };
    var tels = telsDe(a), porTel = [];
    tels.forEach(function (kt) { (ix.porTel[kt] || []).forEach(function (c) { if (porTel.indexOf(c) < 0) porTel.push(c); }); });
    if (porTel.length === 1) return { c: porTel[0] };
    if (porTel.length > 1) return { duvida: true };
    var pn = ix.porNome[chave(a.nome)] || [];
    if (pn.length > 1) return { duvida: true };
    if (pn.length === 1) {
        var kc = chaveTel(pn[0].tel);
        if (kc && tels.length && tels.indexOf(kc) < 0) return { duvida: true };   // mesmo nome, telefone diferente: pode ser outra pessoa
        return { c: pn[0] };
    }
    return {};
}

/* Liga o cliente dos Atendimentos (a, da empresa emp) ao cliente principal c: só acrescenta. Devolve true se mudou c. */
function ligar(c, a, emp) {
    var mudou = false;
    var ids = idsAt(c);
    if (ids.indexOf(a.id) < 0) {
        ids.push(a.id); if (!c.atId) c.atId = a.id; c.atIds = ids;
        mudou = true;
    } else if (!Array.isArray(c.atIds) || c.atIds.indexOf(a.id) < 0) { c.atIds = ids; mudou = true; }
    /* Só o que está vazio na tela principal */
    var tel = String(a.tel || a.tel2 || "").replace(/\D/g, "").slice(0, 15);
    if (!c.tel && tel) { c.tel = tel; if (typeof c.wa !== "boolean") c.wa = ehCelular(tel); mudou = true; }
    if (!c.email && a.email) { c.email = String(a.email).toLowerCase().slice(0, 120); mudou = true; }
    if (!c.doc && a.doc) { c.doc = String(a.doc).slice(0, 30); mudou = true; }
    var en = endDe(a);
    if (!c.end && en) { c.end = en.slice(0, 160); mudou = true; }
    if (!c.nota && a.obs) { c.nota = String(a.obs).slice(0, 3000); mudou = true; }
    /* Mais um segmento (o principal, seg, não muda) */
    var sg = (EMPRESAS[emp] || {}).seg;
    if (sg) {
        var ss = Array.isArray(c.segs) && c.segs.length ? c.segs.slice() : [c.seg || sg];
        if (ss.indexOf(sg) < 0 && ss.length < 12) { ss.push(sg); c.segs = ss; if (!c.seg) c.seg = ss[0]; mudou = true; }
    }
    if (mudou) c.editadoEm = Date.now();
    return mudou;
}

/* Cliente novo na tela principal, com os dados do cliente dos Atendimentos */
function novoDe(a, emp) {
    var sg = (EMPRESAS[emp] || {}).seg || "informatica";
    var n = limparCliente({ nome: a.nome, tel: a.tel || a.tel2, email: a.email, doc: a.doc, end: endDe(a), nota: a.obs, seg: sg, segs: [sg],
        tipo: a.tipo === "pj" ? "pj" : "", resp: a.tipo === "pj" && a.contato ? [{ nome: a.contato }] : [] });
    if (!n.nome) return null;
    n.id = novoId(); n.criadoEm = Date.now();
    n.acesso = { ligado: false, cod: "", ver: Object.assign({}, VER_PADRAO) };
    n.atId = a.id; n.atIds = [a.id];
    n.veioDe = "atendimentos";
    return n;
}

function primeiroNome(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }

/* 💾 Cópia de segurança dos dois cadastros (KV, sem prazo, e R2 backups/antes/) */
async function copia(env, d, ats, motivo) {
    var chs = { "clientes:dados": JSON.stringify(d) };
    EMP_IDS.forEach(function (e) { chs[chaves(e).CLIENTES] = JSON.stringify(ats[e] || []); });
    var corpo = JSON.stringify({ em: Date.now(), motivo: motivo, chaves: chs });
    await env.DADOS.put("clientes:backup:unico", corpo);
    if (env.FOTOS) {
        try {
            var gz = await new Response(new Blob([corpo]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
            var ts = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 19).replace(/[:T]/g, "-");
            await env.FOTOS.put("backups/antes/" + ts + "-" + motivo + ".json.gz", gz, { httpMetadata: { contentType: "application/gzip" } });
        } catch (e) {}
    }
}

/* Junta uma vez (só roda se clientes:dados.unicoV1 não existe). Devolve o resumo ou null. */
export async function juntarTudo(env) {
    var d = await lerClientes(env);
    if (d.unicoV1) return null;
    var ats = {};
    for (var i = 0; i < EMP_IDS.length; i++) { var v = await lerJ(env, chaves(EMP_IDS[i]).CLIENTES, []); ats[EMP_IDS[i]] = Array.isArray(v) ? v : []; }
    await copia(env, d, ats, "clientesUnico");
    var r = juntarListas(d, ats);
    d.unicoV1 = { em: Date.now(), ligados: r.ligados, novos: r.novos.length, nomesNovos: r.novos.slice(0, 60), duvida: r.duvida.slice(0, 60) };
    await gravarClientes(env, d);
    for (var j = 0; j < EMP_IDS.length; j++) if (r.mudouAt[EMP_IDS[j]]) await env.DADOS.put(chaves(EMP_IDS[j]).CLIENTES, JSON.stringify(ats[EMP_IDS[j]]));
    return d.unicoV1;
}

/* A parte que não grava (testável): liga, cria e lista as dúvidas */
export function juntarListas(d, ats) {
    var ix = indice(d.lista), r = { ligados: 0, novos: [], duvida: [], mudouAt: {} };
    EMP_IDS.forEach(function (emp) {
        (ats[emp] || []).forEach(function (a) {
            if (!a || !a.id || !a.nome) return;
            var p = acharPar(ix, a);
            if (p.duvida) { r.duvida.push(primeiroNome(a.nome) + " (" + EMPRESAS[emp].nome + ")"); return; }
            var c = p.c;
            if (!c) {
                if (d.lista.length >= MAX_CLI) return;
                c = novoDe(a, emp); if (!c) return;
                d.lista.push(c); r.novos.push(primeiroNome(c.nome) + " (" + EMPRESAS[emp].nome + ")");
            } else {
                ligar(c, a, emp); r.ligados++;
            }
            poe(ix, c);
            if (a.cliId !== c.id) { a.cliId = c.id; r.mudouAt[emp] = true; }
        });
    });
    return r;
}

/* Depois da junção: um cliente novo ou editado nos Atendimentos (emp) liga ao cadastro principal. Grava os dois.
   ats = a lista de clientes da empresa (o /api/atendimentos grava ela depois, se a mudou). Devolve true se mudou a (cliId). */
export async function ligarUm(env, emp, a) {
    if (!a || !a.id || !a.nome) return false;
    var d = await lerClientes(env);
    if (!d.unicoV1) return false;   // antes da junção, quem liga é o juntarTudo
    var ix = indice(d.lista), p = acharPar(ix, a), c = p.c;
    if (p.duvida) return false;
    var mudouD = false;
    if (!c) {
        if (d.lista.length >= MAX_CLI) return false;
        c = novoDe(a, emp); if (!c) return false;
        d.lista.push(c); mudouD = true;
    } else mudouD = ligar(c, a, emp);
    if (mudouD) await gravarClientes(env, d);
    if (a.cliId !== c.id) { a.cliId = c.id; return true; }
    return false;
}
