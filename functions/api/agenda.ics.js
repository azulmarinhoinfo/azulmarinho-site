/* =========================================================
   /api/agenda.ics?k=<código> — a agenda do site no formato de calendário
   (iPhone, Google Agenda, Outlook). Assinar com webcal://azulmarinhoinfo.com.br/api/agenda.ics?k=...
   e o calendário do celular atualiza sozinho.
   Cada pessoa tem o seu código (KV agenda:config.ics): o do Farley ("admin") mostra a agenda dele,
   o da Nayane a dela (tarefas 👥 dos dois aparecem nas duas) e o "geral" (só o Farley vê) mostra tudo.
   Trocar o código na página /agenda/ desliga o link antigo. Sem o código certo, não mostra nada.
   ========================================================= */

import { CH_CONFIG, ler, lerDados, hojeBrasilia, itensExternos, itensDasTarefas, usarFeriados } from "../../lib/agenda.js";
import { feriadosDe, anosPara, FERIADOS_LOCAIS_PADRAO } from "../../lib/feriados.js";
import { lerUsuarios } from "../../lib/acesso.js";

function carimbo(ms) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z"); }
function esc(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
function dobrar(linha) {
    var enc = new TextEncoder();
    if (enc.encode(linha).length <= 75) return linha;
    var out = [], atual = "", tam = 0;
    for (var ch of linha) {
        var n = enc.encode(ch).length;
        if (tam + n > (out.length ? 74 : 75)) { out.push(atual); atual = ""; tam = 0; }
        atual += ch; tam += n;
    }
    out.push(atual);
    return out.join("\r\n ");
}
/* Hora de Brasília = UTC-3 */
function momento(dia, hora) {
    var p = dia.split("-"), h = String(hora || "08:00").split(":");
    return Date.UTC(+p[0], +p[1] - 1, +p[2], +h[0] + 3, +h[1]);
}
function diaMais(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000).toISOString().slice(0, 10); }
var FONTE = { tarefa: "📋 ", evento: "🎉 ", atendimento: "💻 ", piscina: "", assinatura: "", sports: "👕 " };

export async function onRequestGet(context) {
    var env = context.env, url = new URL(context.request.url);
    if (!env.DADOS) return new Response("KV não ligado", { status: 503 });
    var config = await ler(env, CH_CONFIG, {});
    var k = url.searchParams.get("k") || "", quem = "";
    Object.keys((config && config.ics) || {}).forEach(function (p) { if (k && config.ics[p] === k) quem = p; });
    if (!quem) return new Response("Link inválido. Pegue o link novo na página Tarefas e agenda do site.", { status: 404 });

    var usuarios = await lerUsuarios(env), nomes = { admin: "Farley", ambos: "Farley e Nayane" };
    usuarios.forEach(function (u) { nomes[u.id] = u.nome || u.id; });
    var ehAdmin = quem === "admin" || quem === "geral";
    var hoje = hojeBrasilia(), de = diaMais(hoje, -30), ate = diaMais(hoje, 180);
    var dados = await lerDados(env);
    /* 🎉 Feriados: a tarefa com "dia útil" ligado aparece no dia certo também no calendário */
    try { usarFeriados(await feriadosDe(env, anosPara(de, ate, hoje), Array.isArray(config.feriados) ? config.feriados : FERIADOS_LOCAIS_PADRAO)); } catch (e) {}
    var itens = itensDasTarefas(dados.tarefas, de, ate, dados.listas).concat(await itensExternos(env, de, ate, ehAdmin));
    if (quem !== "geral") itens = itens.filter(function (x) { return x.quem === quem || x.quem === "ambos"; });

    var nomeCal = quem === "geral" ? "Agenda geral Azul Marinho" : "Agenda " + (nomes[quem] || quem) + " (Azul Marinho)";
    var agora = carimbo(Date.now());
    var linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Azul Marinho//Agenda//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
        dobrar("X-WR-CALNAME:" + esc(nomeCal)), "X-WR-TIMEZONE:America/Sao_Paulo", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
    itens.forEach(function (x) {
        var titulo = x.privada && quem !== "admin" && quem !== "geral" ? "🔒 Ocupado" : (x.naoFez ? "✖ " : x.feito ? "✓ " : FONTE[x.fonte] || "") + x.t;
        if (quem === "geral" && x.quem !== "admin") titulo += " [" + (nomes[x.quem] || x.quem) + "]";
        linhas.push("BEGIN:VEVENT", "UID:" + x.id + "@agenda.azulmarinhoinfo.com.br", "DTSTAMP:" + agora);
        if (x.ini) {
            var ini = momento(x.dia, x.ini), fim = x.fim && x.fim > x.ini ? momento(x.dia, x.fim) : ini + (x.prazo ? 1800000 : 3600000);
            linhas.push("DTSTART:" + carimbo(ini), "DTEND:" + carimbo(fim));
        } else {
            linhas.push("DTSTART;VALUE=DATE:" + x.dia.replace(/-/g, ""), "DTEND;VALUE=DATE:" + diaMais(x.dia, 1).replace(/-/g, ""), "TRANSP:TRANSPARENT");
        }
        linhas.push(dobrar("SUMMARY:" + esc(titulo)));
        var desc = [x.sub, x.quem === "ambos" ? "👥 Farley e Nayane juntos" : "", x.link ? (x.link.charAt(0) === "/" ? "https://azulmarinhoinfo.com.br" + x.link : x.link) : ""].filter(Boolean).join("\n");
        if (desc && !(x.privada && quem !== "admin" && quem !== "geral")) linhas.push(dobrar("DESCRIPTION:" + esc(desc)));
        if (!x.feito && x.ini && x.fonte !== "piscina" && !x.repetida) linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc("Lembrete"), "TRIGGER:-PT15M", "END:VALARM");
        linhas.push("END:VEVENT");
    });
    linhas.push("END:VCALENDAR");
    return new Response(linhas.join("\r\n") + "\r\n", {
        headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": "inline; filename=agenda.ics" }
    });
}
