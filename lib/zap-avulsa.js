/* =========================================================
   🎄 Mensagem para todos os contatos pelo Bob / Sexta-feira (Farley, 24/dez/2026)
   Uma lista avulsa (ex.: Feliz Natal) para o cadastro único de contatos (lib/contatos.js).
   KV "DADOS", chave "zap:avulsa":
     { id, criado, liberado, inicio, valeAte, textos: [5 modelos com {nome}], itens: [ { k, nome, numero, msg, texto, tirado } ],
       enviados: { k: quando }, entregues: { k: quando }, falhas: { k: tentativas } }
   - A campanha já nasce montada (o GET de /api/admin/zap monta se não existir) e NÃO envia nada:
     fica parada até o Farley apertar "🚀 Iniciar disparos" em /admin/whatsapp/. Depois do clique, sai a partir de
     "inicio" (00:00 de 25/12) até "valeAte", a qualquer hora (não segue o horário 18h–20h30 dos eventos).
   - Só sai com a Sexta-feira no modo ✅ Ligado (no 🧪 Teste e no Desligado nada da lista sai).
   - Cada item entregue ao n8n fica reservado por 30 minutos (não volta enquanto o n8n manda);
     depois do /api/zap/feito com ok, nunca mais volta.
   - Sem telefones, senhas ou chaves no repositório: tudo fica no KV.
   ========================================================= */

import { chaveTel } from "./contatos.js";
import { numero, agoraBR } from "./zap.js";

export var CH_AV = "zap:avulsa";
export var MAX_FALHAS_AV = 3;
var RESERVA_MIN = 30;

/* As 5 mensagens aprovadas pelo Farley (24/dez/2026); ele pode editar na página antes de iniciar.
   {nome} vira o primeiro nome; sem nome, sai a saudação com nome ("Feliz Natal, {nome}!" → "Feliz Natal!"). */
export var TEXTOS_PADRAO = [
    "Feliz Natal, {nome}! Que o nascimento de Jesus traga paz, saúde e alegria para você e sua família. Um abraço, Farley e família.",
    "{nome}, passando para desejar um Natal abençoado e cheio de amor na sua casa. Um forte abraço, Farley e família.",
    "Feliz Natal, {nome}! Que essa noite seja de união e muita alegria com quem você ama. Abraço do Farley e família.",
    "Oi, {nome}! Desejo a você e à sua família um Natal de paz e um 2027 cheio de conquistas. Abraço, Farley.",
    "{nome}, que o Menino Jesus abençoe seu lar neste Natal. Um abraço carinhoso, Farley e família."
];

/* Primeiro nome, com só a primeira letra maiúscula ("MARIA da silva" → "Maria"); sem letras, sem nome */
export function primeiroNome(nome) {
    var p = String(nome || "").trim().split(/\s+/)[0] || "";
    if (!/\p{L}/u.test(p) || p.length < 2) return "";
    p = p.replace(/[^\p{L}'-]/gu, "");
    return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

export function textoDe(modelo, nome) {
    var t = String(modelo || ""), n = primeiroNome(nome);
    if (n) return t.split("{nome}").join(n);
    t = t.replace(/,\s*\{nome\}/g, "").replace(/\{nome\}\s*,\s*/g, "").split("{nome}").join("").replace(/\s{2,}/g, " ").trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
}

/* Refaz o texto de cada contato com os modelos atuais */
export function refazerTextos(a) {
    a.itens.forEach(function (it) { it.texto = textoDe(a.textos[(it.msg - 1) % a.textos.length], it.nome); });
}

export function avulsaPadrao(a) {
    if (!a || typeof a !== "object" || !Array.isArray(a.itens)) return null;
    a.enviados = a.enviados && typeof a.enviados === "object" ? a.enviados : {};
    a.entregues = a.entregues && typeof a.entregues === "object" ? a.entregues : {};
    a.falhas = a.falhas && typeof a.falhas === "object" ? a.falhas : {};
    return a;
}

/* Monta a lista: telefone válido, sem repetidos (mesmo número), sem os números do Farley e dos agentes.
   Quem já recebeu numa lista anterior com o mesmo id continua marcado (não recebe de novo). */
export function montarAvulsa(contatos, fora, antes) {
    var foraK = {};
    (fora || []).forEach(function (n) { var k = chaveTel(n); if (k) foraK[k] = 1; });
    var vistos = {}, itens = [], semTel = 0, repetidos = 0, deFora = 0;
    (contatos || []).forEach(function (c) {
        var k = chaveTel(c && c.tel);
        var d = String(c && c.tel || "").replace(/\D/g, "");
        if (!k || d.length < 10) { semTel++; return; }
        if (foraK[k]) { deFora++; return; }
        if (vistos[k]) { repetidos++; return; }
        vistos[k] = 1;
        itens.push({ k: k, nome: String(c.nome || "").trim().slice(0, 60), numero: numero(d) });
    });
    itens.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
    /* Alterna as 5 mensagens em ordem embaralhada, para vizinhos na lista não receberem a mesma */
    var ordem = [1, 2, 3, 4, 5].sort(function () { return Math.random() - 0.5; });
    itens.forEach(function (it, i) { it.msg = ordem[i % 5]; });
    var a = antes && antes.itens ? antes : null;
    var tirados = {};
    if (a) a.itens.forEach(function (it) { if (it.tirado) tirados[it.k] = 1; });
    itens.forEach(function (it) { if (tirados[it.k]) it.tirado = true; });
    var hoje = agoraBR().slice(0, 10);
    var lista = {
            id: a ? a.id : "natal-" + hoje,
            titulo: "🎄 Feliz Natal",
            criado: agoraBR(),
            liberado: false,
            inicio: a && a.inicio ? a.inicio : hoje.slice(0, 4) + "-12-25T00:00",
            valeAte: a && a.valeAte ? a.valeAte : hoje.slice(0, 4) + "-12-25T23:59",
            textos: a && Array.isArray(a.textos) && a.textos.length === 5 ? a.textos : TEXTOS_PADRAO.slice(),
            itens: itens,
            enviados: a ? a.enviados : {},
            entregues: {},
            falhas: a ? a.falhas : {}
    };
    refazerTextos(lista);
    return { lista: lista, resumo: { total: itens.length, semTel: semTel, repetidos: repetidos, deFora: deFora } };
}

/* O que pode sair agora (até "cabe" itens). Devolve os itens e marca a reserva em "a" (quem chama grava). */
export function pegarAvulsa(a, cabe, agora) {
    if (!a || !a.liberado || cabe <= 0) return [];
    if (agora < a.inicio || agora > a.valeAte) return [];
    var limite = new Date(Date.now() - 3 * 3600000 - RESERVA_MIN * 60000).toISOString().slice(0, 16);
    var saida = [];
    for (var i = 0; i < a.itens.length && saida.length < cabe; i++) {
        var it = a.itens[i];
        if (it.tirado || a.enviados[it.k] || (a.falhas[it.k] || 0) >= MAX_FALHAS_AV) continue;
        if (a.entregues[it.k] && a.entregues[it.k] > limite) continue;
        a.entregues[it.k] = agora;
        saida.push({ id: "avulsa|" + a.id + "|" + it.k, numero: it.numero, texto: it.texto, nome: it.nome, tipo: "avulsa" });
    }
    return saida;
}

/* /api/zap/feito para um id "avulsa|lista|k". Devolve o registro para o log, ou null. */
export function marcarAvulsa(a, id, ok, erro) {
    var p = String(id).split("|");
    if (!a || p.length !== 3 || p[1] !== a.id) return null;
    var k = p[2], it = a.itens.filter(function (x) { return x.k === k; })[0];
    if (!it) return null;
    if (ok) { a.enviados[k] = agoraBR(); delete a.falhas[k]; }
    else { a.falhas[k] = (a.falhas[k] || 0) + 1; delete a.entregues[k]; }
    return { nome: it.nome, tipo: "avulsa" };
}
