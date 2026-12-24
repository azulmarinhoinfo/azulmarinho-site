/* =========================================================
   /api/atendimentos-agenda.ics?k=<código> — a agenda de atendimentos da Informática
   no formato de calendário (Google Agenda, iPhone, Outlook). Atualiza sozinho.
   O código fica em atend:config.ics (o Farley vê o link na aba 📅 Agenda e pode trocar,
   o que desliga o link antigo). Sem o código certo, não mostra nada.
   ========================================================= */

import { EMPRESAS, empDe, chaves, ler, momento } from "../../lib/atendimentos.js";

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

export async function onRequestGet(context) {
    var env = context.env, url = new URL(context.request.url);
    if (!env.DADOS) return new Response("KV não ligado", { status: 503 });
    /* ⚡ ?emp=volt / 🛡️ ?emp=vigia: a agenda de cada empresa tem o seu link (24/dez/2026) */
    var emp = empDe(url.searchParams.get("emp")), K = chaves(emp);
    var CH_AGENDA = K.AGENDA, CH_CLIENTES = K.CLIENTES, CH_CHAMADOS = K.CHAMADOS, CH_CONFIG = K.CONFIG;
    var config = await ler(env, CH_CONFIG, {});
    var k = url.searchParams.get("k") || "";
    if (!config.ics || k !== config.ics) return new Response("Link inválido. Pegue o link novo na aba Agenda dos Atendimentos.", { status: 404 });

    var agenda = await ler(env, CH_AGENDA, []), clientes = await ler(env, CH_CLIENTES, []), chamados = await ler(env, CH_CHAMADOS, []);
    var cli = {}, cha = {};
    clientes.forEach(function (c) { cli[c.id] = c; });
    chamados.forEach(function (c) { cha[c.id] = c; });
    var agora = carimbo(Date.now()), limite = Date.now() - 60 * 86400000;
    var linhas = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Azul Marinho//Atendimentos//PT-BR", "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH", "X-WR-CALNAME:Atendimentos " + EMPRESAS[emp].nome, "X-WR-TIMEZONE:America/Sao_Paulo",
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"
    ];
    agenda.forEach(function (a) {
        if (!a.dia || !a.ini) return;
        var ini = momento(a.dia, a.ini);
        if (ini < limite) return;
        var fim = a.fim && a.fim > a.ini ? momento(a.dia, a.fim) : ini + 3600000;
        var c = cli[a.clienteId], k2 = cha[a.chamadoId];
        var titulo = (a.feito ? "✓ " : "💻 ") + (a.titulo || "Atendimento") + (c ? " — " + c.nome : "");
        var end = a.end || (c ? [c.end, c.bairro, c.cidade].filter(Boolean).join(", ") : "");
        var desc = [k2 ? "Chamado Nº " + String(k2.num).padStart(4, "0") : "", c && c.tel ? "Tel: " + c.tel : "", a.obs || ""].filter(Boolean).join("\n");
        linhas.push("BEGIN:VEVENT", "UID:atend-" + a.id + "@azulmarinhoinfo.com.br", "DTSTAMP:" + agora,
            "DTSTART:" + carimbo(ini), "DTEND:" + carimbo(fim), dobrar("SUMMARY:" + esc(titulo)));
        if (end) linhas.push(dobrar("LOCATION:" + esc(end)));
        if (desc) linhas.push(dobrar("DESCRIPTION:" + esc(desc)));
        if (!a.feito) linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc("Atendimento"), "TRIGGER:-PT30M", "END:VALARM");
        linhas.push("END:VEVENT");
    });
    linhas.push("END:VCALENDAR");
    return new Response(linhas.join("\r\n") + "\r\n", {
        headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": "inline; filename=atendimentos.ics" }
    });
}
