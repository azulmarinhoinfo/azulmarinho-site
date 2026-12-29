/* =========================================================
   /api/notas — 🧾 Notas fiscais (página /nota/, Farley, 29/dez/2026). Só o administrador. Regras e campos: lib/notas.js.
     GET [?ano=2026]        notas, rascunhos, ajustes, 📊 total do ano (serviços e peças) e as entradas do 💰 Financeiro do ano
     GET ?cli=1             lista curta do cadastro único de clientes (nome, CPF/CNPJ, e-mail, WhatsApp, endereço) para o 🧾 Preparar nota
     GET ?xml=<id>          baixa o XML guardado da nota
     POST { acao: "importar", arqs: [ { nome, xml } ] }   guarda as notas dos arquivos XML (NFS-e, NF-e e eventos de cancelamento)
     POST { acao: "manual", nota }  /  { acao: "cancelar", id, canc }  /  { acao: "apagar", id }
     POST { acao: "formalizar", texto }       ✨ descrição com cara de nota fiscal (+ código sugerido)
     POST { acao: "rasc", rasc }  /  { acao: "apagarRasc", id }  /  { acao: "rascSt", id, st, nota? }
     POST { acao: "cfg", cfg }
     POST { acao: "buscar" }      🔄 busca automática no Ambiente Nacional (ADN) — só com o certificado A1 (ponte na VPS)
     POST { acao: "emitir", id }  🧾 emitir pelo site — só com o certificado A1 (ponte na VPS); nunca sozinho
   ========================================================= */

import { conferirAcesso, json, soAdmin } from "../../lib/acesso.js";
import { lerDados } from "../../lib/agenda.js";
import { juntarTudo } from "../../lib/financeiro.js";
import { lerFin, empresaDe } from "../../lib/fin-config.js";
import { lerClientes } from "../../lib/clientes.js";
import { backupAntes } from "../../lib/backup.js";
import { lerNotas, gravarNotas, lerXml, juntarNota, porAno, anos, notaManual, limparRasc, formalizar, ponteLigada, chamarPonte,
    abrirGzipB64, r2, linha, soNum, valorBR, hojeBR, EMISSOR_SERVICO, LIMITE_MEI, CH_NOTAS } from "../../lib/notas.js";

var ID_OK = /^[a-z0-9]{3,60}$/;

async function guardarXml(env, id, xml) {
    if (!env.FOTOS) return false;
    try { await env.FOTOS.put("notas/" + id + ".xml", xml, { httpMetadata: { contentType: "application/xml; charset=utf-8" } }); return true; } catch (e) { return false; }
}

/* entradas já recebidas no ano, das empresas escolhidas (para comparar com as notas: "sem nota") */
async function entradasDoAno(env, ano, empresas) {
    try {
        var cfg = await lerFin(env), j = await juntarTudo(env, await lerDados(env), ano), por = {}, tot = 0;
        empresas.forEach(function (e) { por[e] = 0; });
        j.todos.forEach(function (x) {
            if (!x.pago || x.tipo !== "entrada" || !x.dia || x.dia.slice(0, 4) !== ano || x.cat === "emprestimos") return;
            var e = empresaDe(x, cfg); if (empresas.indexOf(e) < 0) return;
            por[e] = r2(por[e] + x.v); tot = r2(tot + x.v);
        });
        return { tot: tot, por: por, empresas: cfg.empresas.map(function (e) { return { id: e.id, nome: e.nome, ic: e.ic }; }) };
    } catch (e) { return { erro: "Não consegui somar as entradas do Financeiro." }; }
}

function importarLista(d, lista, origem) {
    var res = [], cancs = [];
    lista.forEach(function (a) {
        var r = lerXml(a.xml), nome = linha(a.nome, 80) || "arquivo";
        if (r.erro) { res.push({ nome: nome, st: "erro", msg: r.erro }); return; }
        if (r.canc) { cancs.push({ nome: nome, ch: r.canc }); return; }
        r.nota.xml = !!a.guardado;
        var st = juntarNota(d, r.nota, origem);
        res.push({ nome: nome, st: st === "nova" ? "nova" : st === "igual" ? "igual" : "erro", msg: st === "nova" || st === "igual" ? "" : st, id: r.nota.chave, num: r.nota.num, v: r.nota.v, tipo: r.nota.tipo });
    });
    /* evento de cancelamento: depois das notas (o arquivo do evento pode vir antes do da nota) */
    cancs.forEach(function (c) {
        var n = d.notas.filter(function (x) { return x.chave === c.ch; })[0];
        if (n) { n.canc = true; res.push({ nome: c.nome, st: "canc", msg: "nota nº " + (n.num || "?") + " marcada como cancelada" }); }
        else { d.cancPend = (d.cancPend || []).concat([c.ch]).slice(-200); res.push({ nome: c.nome, st: "canc", msg: "cancelamento guardado; a nota ainda não foi importada" }); }
    });
    /* cancelamentos que chegaram antes da nota */
    if (d.cancPend && d.cancPend.length) d.cancPend = d.cancPend.filter(function (ch) { var n = d.notas.filter(function (x) { return x.chave === ch; })[0]; if (n) n.canc = true; return !n; });
    return res;
}

export async function onRequest(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (soAdmin(acesso)) return json({ erro: "🔒 O registro das notas é só do Farley.", codigo: "operador" }, 403);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    async function tudo(d, extra) {
        var ano = /^\d{4}$/.test(url.searchParams.get("ano") || "") ? url.searchParams.get("ano") : hojeBR().slice(0, 4);
        if (extra && extra.ano) ano = extra.ano;
        var notas = d.notas.slice().sort(function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : (b.em || 0) - (a.em || 0); });
        var rasc = d.rasc.slice().sort(function (a, b) { return (b.em || 0) - (a.em || 0); });
        return json(Object.assign({ ok: true, notas: notas, rasc: rasc, cfg: d.cfg, anos: anos(d), resumo: porAno(d, ano), entradas: await entradasDoAno(env, ano, d.cfg.empresas || []),
            emissor: EMISSOR_SERVICO, ponte: ponteLigada(env), ia: !!env.GEMINI_API_KEY, adn: d.adn, r2: !!env.FOTOS }, extra || {}));
    }

    if (request.method === "GET") {
        var xid = url.searchParams.get("xml");
        if (xid) {
            if (!ID_OK.test(xid) || !env.FOTOS) return json({ erro: "XML não encontrado." }, 404);
            var o = await env.FOTOS.get("notas/" + xid + ".xml");
            if (!o) return json({ erro: "XML não encontrado." }, 404);
            return new Response(o.body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": 'attachment; filename="nota-' + xid + '.xml"', "Cache-Control": "no-store" } });
        }
        if (url.searchParams.get("cli")) {
            var cl = await lerClientes(env);
            return json({ ok: true, clientes: (cl.lista || []).map(function (c) { return { nome: c.nome, doc: c.doc || "", email: c.email || "", tel: c.tel || "", end: c.end || "" }; }) });
        }
        return tudo(await lerNotas(env));
    }
    if (request.method !== "POST") return json({ erro: "Método não aceito." }, 405);
    var b = await request.json().catch(function () { return {}; }), d = await lerNotas(env);

    if (b.acao === "importar") {
        var arqs = (Array.isArray(b.arqs) ? b.arqs : []).slice(0, 60).filter(function (a) { return a && typeof a.xml === "string" && a.xml.length < 600000; });
        if (!arqs.length) return json({ erro: "Escolha um ou mais arquivos XML." }, 400);
        for (var i = 0; i < arqs.length; i++) {
            var r = lerXml(arqs[i].xml);
            if (r.nota && r.nota.chave && !d.notas.some(function (x) { return x.chave === r.nota.chave && x.xml; })) arqs[i].guardado = await guardarXml(env, r.nota.chave, arqs[i].xml);
        }
        var res = importarLista(d, arqs, "xml");
        await gravarNotas(env, d);
        return tudo(d, { res: res });
    }
    if (b.acao === "manual") {
        var n = notaManual(b.nota || {});
        if (!n.v) return json({ erro: "Coloque o valor da nota." }, 400);
        if (!n.dia) return json({ erro: "Coloque a data da nota." }, 400);
        var st = juntarNota(d, n, "mao");
        if (st !== "nova") return json({ erro: st === "igual" ? "Essa nota (mesma chave) já está guardada." : "Não guardei: " + st }, 400);
        await gravarNotas(env, d);
        return tudo(d);
    }
    if (b.acao === "cancelar" || b.acao === "apagar") {
        var nt = d.notas.filter(function (x) { return x.id === b.id; })[0];
        if (!nt) return json({ erro: "Essa nota não existe mais. Atualize a página." }, 404);
        if (b.acao === "cancelar") nt.canc = !!b.canc;
        else {
            await backupAntes(env, "apagarNota", d, CH_NOTAS);
            d.notas = d.notas.filter(function (x) { return x.id !== b.id; });
            d.rasc.forEach(function (x) { if (x.nota === b.id) { x.st = "rascunho"; x.nota = ""; } });
            if (nt.xml && env.FOTOS) { try { await env.FOTOS.delete("notas/" + nt.id + ".xml"); } catch (e) {} }
        }
        await gravarNotas(env, d);
        return tudo(d);
    }
    if (b.acao === "formalizar") {
        var f = await formalizar(env, b.texto, d.cfg.codigos);
        return f.erro ? json({ erro: f.erro }, 400) : json(Object.assign({ ok: true }, f));
    }
    if (b.acao === "rasc") {
        var x = b.rasc || {}, ant = x.id ? d.rasc.filter(function (y) { return y.id === x.id; })[0] : null;
        var nr = limparRasc(x, ant);
        if (!nr.texto && !nr.desc) return json({ erro: "Escreva o que você fez." }, 400);
        if (ant) d.rasc[d.rasc.indexOf(ant)] = nr; else d.rasc.unshift(nr);
        d.rasc = d.rasc.slice(0, 300);
        await gravarNotas(env, d);
        return tudo(d, { salvo: nr.id });
    }
    if (b.acao === "apagarRasc") {
        d.rasc = d.rasc.filter(function (y) { return y.id !== b.id; });
        d.notas.forEach(function (n) { if (n.rasc === b.id) delete n.rasc; });
        await gravarNotas(env, d);
        return tudo(d);
    }
    if (b.acao === "rascSt") {
        var rs = d.rasc.filter(function (y) { return y.id === b.id; })[0];
        if (!rs) return json({ erro: "Esse rascunho não existe mais." }, 404);
        d.notas.forEach(function (n) { if (n.rasc === rs.id) delete n.rasc; });
        rs.st = b.st === "emitida" ? "emitida" : "rascunho"; rs.nota = "";
        if (rs.st === "emitida" && b.nota) { var nn = d.notas.filter(function (n) { return n.id === b.nota; })[0]; if (nn) { rs.nota = nn.id; nn.rasc = rs.id; } }
        await gravarNotas(env, d);
        return tudo(d);
    }
    if (b.acao === "cfg") {
        var c = b.cfg || {}, cfgFin = await lerFin(env);
        if (Array.isArray(c.empresas)) d.cfg.empresas = c.empresas.filter(function (id) { return cfgFin.empresas.some(function (e) { return e.id === id; }); });
        if (c.limite !== undefined) d.cfg.limite = valorBR(c.limite) || LIMITE_MEI;
        if (Array.isArray(c.codigos)) d.cfg.codigos = c.codigos.map(function (k) { return { c: soNum(k.c, 6), n: linha(k.n, 140) }; }).filter(function (k) { return k.c.length === 6 && k.n; }).slice(0, 30);
        if (c.cnpj !== undefined) d.cfg.cnpj = soNum(c.cnpj, 14);
        if (c.emissao) {
            if (c.emissao.mun !== undefined) d.cfg.emissao.mun = soNum(c.emissao.mun, 7);
            if (c.emissao.amb) d.cfg.emissao.amb = c.emissao.amb === "producao" ? "producao" : "restrita";
            if (c.emissao.serie !== undefined) d.cfg.emissao.serie = soNum(c.emissao.serie, 5) || "900";
        }
        await gravarNotas(env, d);
        return tudo(d);
    }

    /* ---------- 🔐 só com o certificado A1 (ponte na VPS) ---------- */
    if (b.acao === "buscar") {
        if (!ponteLigada(env)) return json({ erro: "A busca automática liga quando houver o certificado digital A1 (veja 🔐 Certificado A1)." }, 400);
        var novas = 0, voltas = 0, res2 = [];
        try {
            while (voltas++ < 10) {
                var p = await chamarPonte(env, "/dfe?nsu=" + (+d.adn.nsu || 0));
                if (p.erro) { d.adn.erro = linha(p.erro, 200); break; }
                var lote = Array.isArray(p.LoteDFe) ? p.LoteDFe : [];
                if (!lote.length) break;
                var arqs2 = [];
                for (var k = 0; k < lote.length; k++) {
                    var it = lote[k], xml = it.ArquivoXml ? await abrirGzipB64(it.ArquivoXml) : "";
                    if (+it.NSU > (+d.adn.nsu || 0)) d.adn.nsu = +it.NSU;
                    if (!xml) continue;
                    var lx = lerXml(xml);
                    var g = lx.nota && lx.nota.chave ? await guardarXml(env, lx.nota.chave, xml) : false;
                    arqs2.push({ nome: "NSU " + it.NSU, xml: xml, guardado: g });
                }
                var rr = importarLista(d, arqs2, "adn"); res2 = res2.concat(rr);
                novas += rr.filter(function (z) { return z.st === "nova"; }).length;
                if (lote.length < 50) break;
            }
            if (novas || !d.adn.erro) d.adn.erro = "";
        } catch (e) { d.adn.erro = "Não consegui falar com a ponte."; }
        d.adn.ultima = Date.now();
        await gravarNotas(env, d);
        return tudo(d, { res: res2, novas: novas });
    }
    if (b.acao === "emitir") {
        if (!ponteLigada(env)) return json({ erro: "A emissão pelo site liga quando houver o certificado digital A1." }, 400);
        var ra = d.rasc.filter(function (y) { return y.id === b.id; })[0];
        if (!ra) return json({ erro: "Esse rascunho não existe mais." }, 404);
        if (ra.st === "emitida") return json({ erro: "Esse rascunho já virou nota." }, 400);
        var E = d.cfg.emissao;
        if (!d.cfg.cnpj || !E.mun) return json({ erro: "Falta o CNPJ e o código do município nos ajustes de emissão." }, 400);
        if (!ra.v || !ra.desc || !ra.cod || !ra.toma.doc) return json({ erro: "Falta valor, descrição, código do serviço ou CPF/CNPJ do cliente." }, 400);
        if (b.confirmo !== true) return json({ erro: "Confirme a emissão." }, 400);
        E.nDPS = (+E.nDPS || 0) + 1;
        await gravarNotas(env, d);   // o número não volta atrás, mesmo se der erro (o governo não aceita número repetido)
        var pe = await chamarPonte(env, "/emitir", { amb: E.amb, cnpj: d.cfg.cnpj, mun: E.mun, serie: E.serie, nDPS: E.nDPS, dCompet: ra.dia,
            toma: ra.toma, cod: ra.cod, desc: ra.desc, v: ra.v });
        if (pe.erro || !pe.nfseXmlGZipB64) return json({ erro: "O emissor não aceitou: " + linha(pe.erro || JSON.stringify(pe.erros || pe).slice(0, 300), 400) }, 400);
        var xn = await abrirGzipB64(pe.nfseXmlGZipB64), ln = lerXml(xn);
        if (!ln.nota) return json({ erro: "A nota saiu, mas não consegui ler o XML. Importe o XML pelo emissor." }, 500);
        /* 🧪 ambiente de testes (produção restrita): a nota de teste não vale e não entra no registro */
        if (E.amb !== "producao") return tudo(await lerNotas(env), { teste: true, chaveTeste: ln.nota.chave });
        ln.nota.xml = await guardarXml(env, ln.nota.chave, xn);
        d = await lerNotas(env);
        juntarNota(d, ln.nota, "site");
        var rb = d.rasc.filter(function (y) { return y.id === ra.id; })[0], nv = d.notas.filter(function (y) { return y.chave === ln.nota.chave; })[0];
        if (rb && nv) { rb.st = "emitida"; rb.nota = nv.id; nv.rasc = rb.id; }
        await gravarNotas(env, d);
        return tudo(d, { emitida: nv ? nv.id : "" });
    }
    return json({ erro: "Ação desconhecida." }, 400);
}
