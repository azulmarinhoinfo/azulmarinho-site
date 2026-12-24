/* =========================================================
   /api/rotas — 🗺️ Rotas do dia (página /rotas/). Precisa do login do site (🔑 Entrar).
   Regras e dados em lib/rotas.js.

     GET  ?dia=AAAA-MM-DD  { dia, paradas, ordem, base, cidade, proximos, clientes, papel, eu }
     POST { acao, dia, ... }
       "add"     {parada:{tipo, ref, nome, end, seg, hora, obs}}   põe na rota do dia (todos)
       "tirar"   {id}      parada posta à mão: apaga (admin; operador só a que pôs)
                           parada que vem de outra página: sai só da rota deste dia (dá para voltar)
       "voltar"  {id}      volta para a rota uma parada tirada
       "feito"   {id, feito}  ✓ Visitei (atendimento da agenda: marca feito lá também)
       "ordem"   {ordem:[ids]}  ordem feita à mão (vazia = volta para a melhor ordem)
       "mover"   {id, para}  passa uma parada posta à mão para outro dia
       "geo"     {itens:[{end, lat, lon, q?}]}  guarda a posição dos endereços (achada pelo navegador)
       "base"    {end, lat, lon, cidade}   ponto de partida e cidade padrão (só admin)
   Toda resposta devolve o estado do dia, igual ao GET.
   ========================================================= */

import { conferirAcesso, json } from "../../lib/acesso.js";
import { chaves as chavesAt } from "../../lib/atendimentos.js";
import {
    lerRotas, gravarRotas, diaDe, limparExtra, idOk, chaveEnd, novoId, hojeBR, DIA_OK, MAX_EXTRA,
    lerFontes, paradasDoDia, contarDias, clientesParaRota
} from "../../lib/rotas.js";

var SO_ADMIN = { erro: "🔒 Só o administrador (Farley) pode fazer isso.", codigo: "operador" };

function numero(v, min, max) { var n = Number(v); return isFinite(n) && n >= min && n <= max ? Math.round(n * 1e6) / 1e6 : null; }

export async function onRequest(context) {
    var env = context.env, request = context.request;
    var acesso = await conferirAcesso(request, env);
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var ehAdmin = acesso.papel !== "operador";
    var eu = ehAdmin ? "admin" : String(acesso.uid || "");
    var autor = String(acesso.nome || (ehAdmin ? "Farley" : "")).slice(0, 40);
    var url = new URL(request.url);
    var d = await lerRotas(env);
    var f = await lerFontes(env, ehAdmin);

    function resposta(dia, extra) {
        var x = diaDe(d, dia);
        return json(Object.assign({
            ok: true, dia: dia, paradas: paradasDoDia(f, d, dia, ehAdmin, eu), ordem: x.ordem,
            base: d.base || null, cidade: d.cidade, proximos: contarDias(f, d, hojeBR(), 14, ehAdmin, eu),
            clientes: clientesParaRota(f, ehAdmin), papel: ehAdmin ? "admin" : "operador", eu: eu
        }, extra || {}));
    }

    if (request.method === "GET") {
        var diaG = url.searchParams.get("dia");
        return resposta(DIA_OK.test(diaG || "") ? diaG : hojeBR());
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo;
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400); }
    corpo = corpo || {};
    var dia = DIA_OK.test(corpo.dia || "") ? corpo.dia : hojeBR();
    var x = diaDe(d, dia);
    var acao = String(corpo.acao || "");
    var id = String(corpo.id || "");

    if (acao === "add") {
        var p = limparExtra(corpo.parada);
        if (p.tipo === "livre" && !p.end) return json({ erro: "Escreva o endereço." }, 400);
        if (p.tipo === "cliente" && /^c:/.test(p.ref) && !ehAdmin) return json(SO_ADMIN, 403);
        if (x.extra.length >= MAX_EXTRA) return json({ erro: "Este dia já tem paradas demais." }, 400);
        if (p.tipo !== "livre" && x.extra.some(function (y) { return y.tipo === p.tipo && y.ref === p.ref; }))
            return resposta(dia, { aviso: "Já estava na rota deste dia." });
        p.id = novoId(); p.criadoPor = eu; p.autor = autor; p.em = Date.now();
        x.extra.push(p);
    } else if (acao === "tirar" || acao === "voltar") {
        if (!idOk(id)) return json({ erro: "Parada inválida." }, 400);
        if (acao === "voltar") delete x.fora[id];
        else if (/^x-/.test(id)) {
            var e = x.extra.filter(function (y) { return "x-" + y.id === id; })[0];
            if (!e) return resposta(dia);
            if (!ehAdmin && e.criadoPor !== eu) return json({ erro: "🔒 Só quem pôs esta parada (ou o Farley) tira ela da rota." }, 403);
            x.extra = x.extra.filter(function (y) { return y !== e; });
            delete x.feito[id];
        } else x.fora[id] = 1;
        x.ordem = x.ordem.filter(function (k) { return k !== id; });
    } else if (acao === "feito") {
        if (!idOk(id)) return json({ erro: "Parada inválida." }, 400);
        var feito = corpo.feito !== false;
        if (feito) x.feito[id] = { em: Date.now(), quem: autor }; else delete x.feito[id];
        /* 💻 Atendimento da agenda: o ✓ vale lá também (mesmo dado, as duas páginas iguais) */
        var m = /^at-(?:(volt|vigia)-)?([a-z0-9]{3,40})$/.exec(id);
        if (m) {
            var chAg = chavesAt(m[1] || "informatica").AGENDA, ag = JSON.parse((await env.DADOS.get(chAg)) || "[]"), a = (Array.isArray(ag) ? ag : []).filter(function (y) { return y && y.id === m[2]; })[0];
            if (a) {
                a.feito = feito; a.feitoEm = feito ? Date.now() : null; a.quem = feito ? autor : "";
                await env.DADOS.put(chAg, JSON.stringify(ag));
            }
        }
    } else if (acao === "ordem") {
        var l = Array.isArray(corpo.ordem) ? corpo.ordem.filter(idOk).slice(0, 200) : [];
        x.ordem = l.filter(function (k, i) { return l.indexOf(k) === i; });
    } else if (acao === "mover") {
        var para = String(corpo.para || "");
        if (!DIA_OK.test(para) || para === dia) return json({ erro: "Escolha outro dia." }, 400);
        var e2 = x.extra.filter(function (y) { return "x-" + y.id === id; })[0];
        if (!e2) return json({ erro: "Só dá para mudar o dia de uma parada posta aqui. As outras mudam de dia na página delas (agenda, tarefa ou evento)." }, 400);
        if (!ehAdmin && e2.criadoPor !== eu) return json({ erro: "🔒 Só quem pôs esta parada (ou o Farley) muda o dia dela." }, 403);
        x.extra = x.extra.filter(function (y) { return y !== e2; });
        x.ordem = x.ordem.filter(function (k) { return k !== id; });
        diaDe(d, para).extra.push(e2);
    } else if (acao === "geo") {
        (Array.isArray(corpo.itens) ? corpo.itens : []).slice(0, 60).forEach(function (g) {
            var k = chaveEnd(g && g.end), lat = numero(g && g.lat, -35, 6), lon = numero(g && g.lon, -75, -30);   // dentro do Brasil
            if (!k || lat == null || lon == null) return;
            var o = { lat: lat, lon: lon }, q = String((g && g.q) || "").replace(/\s+/g, " ").trim().slice(0, 200);
            if (q) o.q = q;
            delete d.geo[k]; d.geo[k] = o;
        });
    } else if (acao === "base") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var end = String(corpo.end || "").replace(/\s+/g, " ").trim().slice(0, 200);
        var lat2 = numero(corpo.lat, -35, 6), lon2 = numero(corpo.lon, -75, -30);
        d.base = end ? { end: end, lat: lat2, lon: lon2 } : null;
        var cid = String(corpo.cidade || "").replace(/\s+/g, " ").trim().slice(0, 80);
        if (cid) d.cidade = cid;
    } else return json({ erro: "Ação desconhecida." }, 400);

    await gravarRotas(env, d);
    return resposta(dia);
}
