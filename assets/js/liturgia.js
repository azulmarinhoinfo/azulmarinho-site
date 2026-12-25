/* =========================================================
   ⛪ LITURGIA DO DIA (Farley, 25/dez/2026: "a tarefa da missa puxar a liturgia diária" e a página ⛪ Igreja)
   Calculada aqui mesmo, sem depender de outro site: tempo litúrgico, semana, nome do domingo ou da festa,
   cor e o ano (A, B ou C) do domingo. As leituras ficam no link da Palavra do Dia do Vatican News
   (endereço com a data) e na liturgia diária da Canção Nova: aqui só o nome do dia, sem copiar os textos.
   Regras do Brasil: Epifania no domingo entre 2 e 8/jan e Ascensão no domingo (7º da Páscoa).
   Festas que no Brasil mudam para o domingo (São Pedro e São Paulo, Assunção, Todos os Santos) não estão aqui:
   confira no link da liturgia completa.
   Uso: Liturgia.dia("2026-12-27") → { dia, nome, tempo, cor, corHex, ano, semana, domingo, link, linkCN }
   ========================================================= */
(function () {
    function D(s) { var p = s.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
    function iso(d) { return d.toISOString().slice(0, 10); }
    function mais(s, n) { var d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
    function dif(a, b) { return Math.round((D(a) - D(b)) / 864e5); }
    function semanaDe(s) { return D(s).getUTCDay(); }
    /* Domingo de Páscoa (calendário gregoriano) */
    function pascoa(y) {
        var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
            h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
            mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
        return y + "-" + String(mes).padStart(2, "0") + "-" + String(dia).padStart(2, "0");
    }
    /* 1º domingo do Advento: o 4º domingo antes do Natal (entre 27/nov e 3/dez) */
    function advento(y) { var n = y + "-12-25", w = semanaDe(n); return mais(n, -(w === 0 ? 7 : w) - 21); }
    /* Epifania no Brasil: domingo entre 2 e 8 de janeiro */
    function epifania(y) { var d = y + "-01-02"; while (semanaDe(d) !== 0) d = mais(d, 1); return d; }
    /* Batismo do Senhor: domingo depois da Epifania; se a Epifania cai em 7 ou 8/jan, na segunda-feira seguinte */
    function batismo(y) { var e = epifania(y); return +e.slice(8) >= 7 ? mais(e, 1) : mais(e, 7); }
    var DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
    var CORES = { branco: "#E5E7EB", verde: "#16A34A", roxo: "#7C3AED", vermelho: "#DC2626", rosa: "#F472B6" };
    function ord(n) { return n + "º"; }
    function orda(n) { return n + "ª"; }
    function fixas(s) {
        var md = s.slice(5);
        return {
            "01-01": ["Santa Maria, Mãe de Deus", "branco"], "03-19": ["São José, esposo da Virgem Maria", "branco"], "03-25": ["Anunciação do Senhor", "branco"],
            "08-06": ["Transfiguração do Senhor", "branco"], "09-14": ["Exaltação da Santa Cruz", "vermelho"], "10-12": ["Nossa Senhora da Conceição Aparecida", "branco"],
            "11-02": ["Comemoração de todos os fiéis defuntos (Finados)", "roxo"], "12-08": ["Imaculada Conceição de Nossa Senhora", "branco"], "12-25": ["Natal do Senhor", "branco"]
        }[md] || null;
    }
    function dia(s) {
        var y = +s.slice(0, 4), w = semanaDe(s), P = pascoa(y), r = { dia: s, domingo: w === 0, semana: 0 };
        var adv = advento(y), advAnt = advento(y - 1);
        var anoLit = s >= adv ? y + 1 : y;                               // o ano litúrgico começa no Advento
        r.ano = ["C", "A", "B"][anoLit % 3];                             // 2026 (de Advento/2025 a Advento/2026) = Ano A
        r.par = anoLit % 2 === 0 ? "par" : "ímpar";
        var cinzas = mais(P, -46), pent = mais(P, 49), bat = batismo(y), epi = epifania(y);
        function f(nome, cor, tempo) { r.nome = nome; r.cor = cor; r.tempo = tempo; }
        var dd = dif(s, P);
        /* Datas móveis (vêm antes das fixas, menos o Natal) */
        if (dd === -7) f("Domingo de Ramos e da Paixão do Senhor", "vermelho", "Semana Santa");
        else if (dd === -3) f("Quinta-feira Santa (Ceia do Senhor)", "branco", "Tríduo Pascal");
        else if (dd === -2) f("Sexta-feira da Paixão do Senhor", "vermelho", "Tríduo Pascal");
        else if (dd === -1) f("Sábado Santo (Vigília Pascal à noite)", "branco", "Tríduo Pascal");
        else if (dd === 0) f("Domingo de Páscoa da Ressurreição do Senhor", "branco", "Páscoa");
        else if (dd === 42) f("Ascensão do Senhor", "branco", "Páscoa");
        else if (dd === 49) f("Domingo de Pentecostes", "vermelho", "Páscoa");
        else if (dd === 56) f("Santíssima Trindade", "branco", "Comum");
        else if (dd === 60) f("Santíssimo Corpo e Sangue de Cristo (Corpus Christi)", "branco", "Comum");
        else if (dd === 68) f("Sagrado Coração de Jesus", "branco", "Comum");
        else if (s === cinzas) f("Quarta-feira de Cinzas", "roxo", "Quaresma");
        else if (s === epi) f("Epifania do Senhor", "branco", "Natal");
        else if (s === bat) f("Batismo do Senhor", "branco", "Natal");
        else if (s === mais(adv, -7)) f("Nosso Senhor Jesus Cristo, Rei do Universo", "branco", "Comum");
        if (!r.nome) {
            var fx = fixas(s);
            /* Sagrada Família: domingo entre 26 e 31/dez; sem domingo, 30/dez */
            var sf = null; for (var k = 26; k <= 31; k++) if (semanaDe(y + "-12-" + k) === 0) sf = y + "-12-" + k; if (!sf) sf = y + "-12-30";
            if (s === sf) f("Sagrada Família de Jesus, Maria e José", "branco", "Natal");
            else if (fx && !(w === 0 && (s > cinzas && s < P || s >= adv && s < y + "-12-25") && s.slice(5) !== "12-25")) f(fx[0], fx[1], s >= adv || s < bat ? "Natal" : "");
        }
        /* Tempo e semana */
        if (s >= adv && s < y + "-12-25") { r.tempo = r.tempo || "Advento"; r.semana = Math.floor(dif(s, adv) / 7) + 1; }
        else if (s >= y + "-12-25" || s <= bat) { r.tempo = r.tempo || "Natal"; }
        else if (s >= cinzas && s < mais(P, -7)) { r.tempo = r.tempo || "Quaresma"; r.semana = s < mais(cinzas, 4) ? 0 : Math.floor(dif(s, mais(cinzas, 4)) / 7) + 1; }
        else if (s > mais(P, -7) && s < P) { r.tempo = r.tempo || "Semana Santa"; }
        else if (s > P && s <= pent) { r.tempo = r.tempo || "Páscoa"; r.semana = Math.floor(dd / 7) + 1; }
        else if (s > bat && s < cinzas) { r.tempo = r.tempo || "Comum"; r.semana = Math.floor(dif(s, mais(bat, -semanaDe(bat))) / 7) + 1; }
        else { r.tempo = r.tempo || "Comum"; r.semana = 34 - Math.floor(dif(mais(adv, -1), s) / 7); if (w === 0) r.semana = 34 - Math.floor(dif(mais(adv, -7), s) / 7); }
        if (!r.nome) {
            var T = r.tempo;
            if (w === 0) {
                if (T === "Advento") f(ord(r.semana) + " Domingo do Advento", r.semana === 3 ? "rosa" : "roxo", T);
                else if (T === "Quaresma") f(ord(r.semana) + " Domingo da Quaresma", r.semana === 4 ? "rosa" : "roxo", T);
                else if (T === "Páscoa") f(ord(r.semana) + " Domingo da Páscoa" + (r.semana === 2 ? " (da Divina Misericórdia)" : ""), "branco", T);
                else if (T === "Natal") f(ord(Math.floor(dif(s, y + "-01-01") / 7) + 2) + " Domingo depois do Natal", "branco", T);
                else f(ord(r.semana) + " Domingo do Tempo Comum", "verde", T);
            } else {
                var nm = DIAS[w];
                if (T === "Advento") f(nm + " da " + orda(r.semana) + " Semana do Advento", "roxo", T);
                else if (T === "Quaresma") f(r.semana ? nm + " da " + orda(r.semana) + " Semana da Quaresma" : nm + " depois das Cinzas", "roxo", T);
                else if (T === "Semana Santa") f(nm + " da Semana Santa", "roxo", T);
                else if (T === "Páscoa") f(dd < 7 ? nm + " da Oitava da Páscoa" : nm + " da " + orda(r.semana) + " Semana da Páscoa", "branco", T);
                else if (T === "Natal") f(s > y + "-12-25" && s <= y + "-12-31" ? nm + " da Oitava do Natal" : nm + " do Tempo do Natal", "branco", T);
                else f(nm + " da " + orda(r.semana) + " Semana do Tempo Comum", "verde", T);
            }
        }
        r.corHex = CORES[r.cor] || "#64748B";
        r.link = "https://www.vaticannews.va/pt/palavra-do-dia/" + s.slice(0, 4) + "/" + s.slice(5, 7) + "/" + s.slice(8, 10) + ".html";
        r.linkCN = "https://liturgia.cancaonova.com/pb/";
        r.texto = r.nome + " · " + r.cor + (r.domingo ? " · Ano " + r.ano : "");
        return r;
    }
    /* ⛪ Terço: mistérios de cada dia (segunda e sábado gozosos, terça e sexta dolorosos, quarta e domingo gloriosos, quinta luminosos) */
    var MISTERIOS = {
        gozosos: ["A anunciação do Anjo a Maria", "A visita de Maria a Isabel", "O nascimento de Jesus em Belém", "A apresentação de Jesus no Templo", "Jesus perdido e encontrado no Templo"],
        luminosos: ["O batismo de Jesus no Jordão", "As bodas de Caná", "O anúncio do Reino de Deus", "A transfiguração de Jesus", "A instituição da Eucaristia"],
        dolorosos: ["A agonia de Jesus no Horto", "A flagelação de Jesus", "A coroação de espinhos", "Jesus carrega a cruz até o Calvário", "A crucifixão e morte de Jesus"],
        gloriosos: ["A ressurreição de Jesus", "A ascensão de Jesus ao Céu", "A vinda do Espírito Santo", "A assunção de Maria ao Céu", "A coroação de Maria como Rainha do Céu e da Terra"]
    };
    function misteriosDe(s) { var w = semanaDe(s), k = w === 1 || w === 6 ? "gozosos" : w === 2 || w === 5 ? "dolorosos" : w === 4 ? "luminosos" : "gloriosos"; return { tipo: k, lista: MISTERIOS[k] }; }
    var api = { dia: dia, pascoa: pascoa, advento: advento, misteriosDe: misteriosDe, MISTERIOS: MISTERIOS, mais: mais };
    if (typeof window !== "undefined") window.Liturgia = api;
    if (typeof module !== "undefined") module.exports = api;
})();
