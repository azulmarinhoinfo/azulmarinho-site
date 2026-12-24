/* =========================================================
   🎉 Feriados na agenda (Farley, 24/dez/2026)
   "O meu calendário não tem feriados... sincronização com o calendário de feriados de Ipatinga e os nacionais."

   - Nacionais: calculados aqui para qualquer ano (fixos + os que dependem da Páscoa) e conferidos com a
     BrasilAPI (https://brasilapi.com.br/api/feriados/v1/<ano>), guardada no KV "feriados:nac:<ano>" por 30 dias.
     Se a BrasilAPI não responder, vale a conta daqui. Minas Gerais não tem feriado estadual além dos nacionais.
   - Ipatinga (municipais): lista editável na agenda (⚙️ → 🎉 Feriados), guardada em agenda:config.feriados.
     Padrão conferido na Portaria Conjunta TJMG 1.798/2026 (feriados municipais de 2027): Paixão de Cristo
     (já é nacional), 29/04 Emancipação, Corpus Christi e 15/08 Assunção de Nossa Senhora.
   - Carnaval (segunda e terça) entra como ponto facultativo: aparece na agenda, mas conta como dia útil.

   Item: { d: "AAAA-MM-DD", n: "nome", tipo: "nacional" | "municipal" | "facultativo" }
   Local (config): { d: "MM-DD" (todo ano) | "AAAA-MM-DD" (só nesse dia) | "corpus" | "carnaval" | "sexta-santa", n }
   ========================================================= */

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;

export var FERIADOS_LOCAIS_PADRAO = [
    { d: "04-29", n: "Emancipação de Ipatinga" },
    { d: "corpus", n: "Corpus Christi (Ipatinga)" },
    { d: "08-15", n: "Assunção de Nossa Senhora (Ipatinga)" }
];

function iso(dt) { return dt.toISOString().slice(0, 10); }
function maisDias(dia, n) { var p = dia.split("-"); return iso(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 864e5)); }

/* Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher) */
export function pascoa(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
        g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
        l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
        mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return iso(new Date(Date.UTC(ano, mes - 1, dia)));
}
function moveis(ano) {
    var p = pascoa(ano);
    return { carnaval: [maisDias(p, -48), maisDias(p, -47)], "sexta-santa": maisDias(p, -2), corpus: maisDias(p, 60) };
}

/* Nacionais calculados (sem a BrasilAPI) */
export function nacionaisCalc(ano) {
    var y = String(ano), mv = moveis(ano);
    var r = [
        [y + "-01-01", "Confraternização Universal"], [mv["sexta-santa"], "Sexta-feira Santa"], [y + "-04-21", "Tiradentes"],
        [y + "-05-01", "Dia do Trabalho"], [y + "-09-07", "Independência do Brasil"], [y + "-10-12", "Nossa Senhora Aparecida"],
        [y + "-11-02", "Finados"], [y + "-11-15", "Proclamação da República"], [y + "-12-25", "Natal"]
    ].map(function (x) { return { d: x[0], n: x[1], tipo: "nacional" }; });
    if (ano >= 2024) r.push({ d: y + "-11-20", n: "Dia da Consciência Negra", tipo: "nacional" });
    r.push({ d: mv.carnaval[0], n: "Carnaval (ponto facultativo)", tipo: "facultativo" }, { d: mv.carnaval[1], n: "Carnaval (ponto facultativo)", tipo: "facultativo" });
    return r;
}

export function limparLocais(l) {
    if (!Array.isArray(l)) return null;
    var out = [];
    l.slice(0, 40).forEach(function (x) {
        if (!x) return;
        var d = String(x.d || "").trim(), n = String(x.n || "").replace(/\s+/g, " ").trim().slice(0, 60);
        if (!(/^\d{2}-\d{2}$/.test(d) || DIA_OK.test(d) || d === "corpus" || d === "carnaval" || d === "sexta-santa")) return;
        if (/^\d{2}-\d{2}$/.test(d)) { var m = +d.slice(0, 2), dd = +d.slice(3); if (m < 1 || m > 12 || dd < 1 || dd > 31) return; }
        if (!n) n = "Feriado";
        if (!out.some(function (y) { return y.d === d; })) out.push({ d: d, n: n });
    });
    return out;
}

export function locaisDoAno(ano, locais) {
    var mv = moveis(ano), r = [];
    (locais || []).forEach(function (x) {
        var d = x.d;
        if (/^\d{2}-\d{2}$/.test(d)) r.push({ d: ano + "-" + d, n: x.n, tipo: "municipal" });
        else if (DIA_OK.test(d)) { if (+d.slice(0, 4) === ano) r.push({ d: d, n: x.n, tipo: "municipal" }); }
        else if (d === "carnaval") mv.carnaval.forEach(function (c) { r.push({ d: c, n: x.n, tipo: "municipal" }); });
        else if (mv[d]) r.push({ d: mv[d], n: x.n, tipo: "municipal" });
    });
    return r;
}

/* Nacionais da BrasilAPI (guardados 30 dias); sem resposta, a conta daqui */
async function nacionais(env, ano) {
    var calc = nacionaisCalc(ano), ch = "feriados:nac:" + ano, cache = null;
    try { cache = await env.DADOS.get(ch, "json"); } catch (e) {}
    var lista = cache && Array.isArray(cache.lista) ? cache.lista : null;
    if (!lista || !(cache.em > Date.now() - 30 * 864e5)) {
        try {
            var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 3000);
            var r = await fetch("https://brasilapi.com.br/api/feriados/v1/" + ano, { signal: ctl.signal, headers: { accept: "application/json" } });
            clearTimeout(tm);
            if (r.ok) {
                var j = await r.json();
                var novos = (Array.isArray(j) ? j : []).filter(function (x) { return x && DIA_OK.test(x.date || "") && +x.date.slice(0, 4) === ano; })
                    .map(function (x) { return { d: x.date, n: String(x.name || "Feriado").slice(0, 60) }; });
                if (novos.length >= 8) { lista = novos; await env.DADOS.put(ch, JSON.stringify({ em: Date.now(), lista: lista })); }
            }
        } catch (e) {}
    }
    if (!lista) return calc;
    /* Junta: o que a BrasilAPI traz é nacional (menos o Carnaval, que é ponto facultativo); o que só a conta tem, entra também */
    var r2 = lista.map(function (x) { return { d: x.d, n: x.n, tipo: /carnaval/i.test(x.n) ? "facultativo" : "nacional" }; });
    calc.forEach(function (x) { if (!r2.some(function (y) { return y.d === x.d; })) r2.push(x); });
    return r2;
}

/* Feriados dos anos pedidos (nacionais + Ipatinga), em ordem; o mesmo dia aparece uma vez só (nacional ganha) */
export async function feriadosDe(env, anos, locais) {
    var r = [];
    for (var i = 0; i < anos.length; i++) {
        var a = anos[i];
        r = r.concat(await nacionais(env, a), locaisDoAno(a, locais));
    }
    var vis = {}, out = [];
    r.forEach(function (x) {
        var j = vis[x.d];
        if (j == null) { vis[x.d] = out.length; out.push(x); }
        else if (out[j].tipo === "facultativo" && x.tipo !== "facultativo") out[j] = x;
    });
    return out.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
}

/* Anos que a agenda precisa (o de hoje e o próximo, mais os da faixa pedida) */
export function anosPara(de, ate, hoje) {
    var s = {}, y0 = +String(hoje).slice(0, 4);
    [y0, y0 + 1, +String(de || hoje).slice(0, 4), +String(ate || hoje).slice(0, 4)].forEach(function (y) { if (y > 2000 && y < 2200) s[y] = 1; });
    return Object.keys(s).map(Number).sort();
}
