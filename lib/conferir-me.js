/* =========================================================
   🧮 Conferir com o Minhas Economias (Farley, 30/dez/2026): "você vai me mostrar assim... registro no site, registro no
   Pluggy e registro no Minhas Economias. Todos os valores que os 3 são iguais e você acha que é a mesma transação, deixa
   esses 3 itens e com a opção de eu marcar qual dos 3 vai valer no site... E os que não entrar... não entrou no site, não
   entrou no Pluggy... e aí eu posso marcar: colocar no site."  Só o item 11 Farley Mercado Pago do Minhas Economias.

   KV "fin:me": { conta (id da conta do Financeiro = Mercado Pago do Farley), em, itens: [ { id, dia, desc, cat, v (R$, > 0),
     tipo "entrada"|"saida", rec "mes"|"ano"|"" (repete no Minhas Economias), cons (consolidada lá), fut (vez futura de uma
     recorrência: só serve para a projeção) } ], feitos: { <id do item>: { acao "site"|"pluggy"|"me"|"colocar"|"ignorar", em, lanc?, tarefa? } } }
   Os itens chegam pelo POST "importar" (lidos da tela do Minhas Economias no Chrome dele); nada vai para o GitHub.

   Comparar (só lê): para cada item do Minhas Economias, procura
     🏦 Pluggy  movimento do banco (origem "banco:") na conta escolhida, mesmo tipo e mesmo valor, até 4 dias de diferença
     🌐 Site    o que o site tem fora do banco (lançado à mão, tarefas, loja, assinaturas, eventos...): mesmo tipo e mesmo valor
                até 4 dias, ou o mesmo nome (palavra de 4+ letras ou o nome entre *asteriscos*) até 5 dias com valor diferente
   Cada movimento do site/Pluggy só serve para um item.
   ========================================================= */

export var CH_ME = "fin:me";
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
function r2(v) { return Math.round(v * 100) / 100; }
function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function sem(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

export async function lerMe(env) {
    var d = null; try { d = JSON.parse((await env.DADOS.get(CH_ME)) || "null"); } catch (e) {}
    if (!d || typeof d !== "object") d = {};
    if (!Array.isArray(d.itens)) d.itens = [];
    if (!d.feitos || typeof d.feitos !== "object") d.feitos = {};
    return d;
}
export async function gravarMe(env, d) { await env.DADOS.put(CH_ME, JSON.stringify(d)); }

/* item vindo da tela do Minhas Economias */
export function limparItemMe(x, i) {
    if (!x || typeof x !== "object") return null;
    var v = r2(Math.abs(Number(x.v) || 0)); if (!(v > 0) || v > 1e7 || !DIA_OK.test(x.dia || "")) return null;
    var desc = linha(x.desc, 140); if (!desc) return null;
    var tipo = x.tipo === "saida" || Number(x.v) < 0 ? "saida" : "entrada";
    /* id estável: dia + tipo + valor + nome (o mesmo item importado de novo não duplica) */
    var base = x.dia + "|" + tipo + "|" + v.toFixed(2) + "|" + sem(desc).replace(/[^a-z0-9]+/g, "").slice(0, 40);
    var h = 0; for (var k = 0; k < base.length; k++) h = (h * 31 + base.charCodeAt(k)) >>> 0;
    return { id: "me" + h.toString(36) + "-" + (x.n || 0), dia: x.dia, desc: desc, cat: linha(x.cat, 60), v: v, tipo: tipo,
        rec: x.rec === "mes" || x.rec === "ano" ? x.rec : "", cada: x.rec === "mes" && +x.cada > 1 ? Math.min(12, +x.cada | 0) : 0, cons: !!x.cons, fut: !!x.fut };
}

/* palavras que identificam: o nome entre *asteriscos* e as de 4+ letras (sem as comuns) */
var COMUNS = { mensal: 1, anual: 1, pagamento: 1, pagamentos: 1, vencimento: 1, valor: 1, entradas: 1, saidas: 1, receita: 1, receitas: 1, para: 1, farley: 1, plano: 1, mercado: 1, pago: 1,
    /* nomes dos serviços: não dizem de quem é (várias pessoas pagam o mesmo serviço) */
    disney: 1, netflix: 1, premier: 1, premiere: 1, paramount: 1, office: 1, youtube: 1, premium: 1, amazon: 1, prime: 1, icloud: 1, apple: 1, music: 1, assinaturas: 1, assinatura: 1,
    internet: 1, mensalidade: 1, recebido: 1, enviado: 1, transferencia: 1, plus: 1, slim: 1 };
function palavras(t) {
    var s = sem(t), r = {}, m = s.match(/\*([^*]{2,40})\*/);
    if (m) m[1].split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 3) r[w] = 2; });
    s.split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 4 && !COMUNS[w] && !r[w]) r[w] = 1; });
    return r;
}
/* qual serviço o texto cita (para não casar "Amazon do Alan" com "Netflix do Alan") */
var SERV = [["disney", /disney/], ["netflix", /netflix/], ["premiere", /premier/], ["paramount", /paramount/], ["office", /office|\b365\b/], ["youtube", /youtube/],
    ["amazon", /amazon|prime video/], ["apple", /apple|icloud/], ["hbo", /\bhbo\b|\bmax\b/], ["crunchyroll", /crunchy/], ["sky", /\bsky\b/], ["globo", /globo/]];
function servico(t) { var x = sem(t); for (var i = 0; i < SERV.length; i++) if (SERV[i][1].test(x)) return SERV[i][0]; return ""; }
function mesmoNome(a, b) { var pa = palavras(a), pb = palavras(b); return Object.keys(pa).some(function (w) { return pb[w] && (pa[w] === 2 || pb[w] === 2 || w.length >= 5); }); }

/* origens do caixa geral que pertencem a outra página: o nome e o valor mudam lá, não aqui */
export function travado(x) { return /^(as[rp]|ass|emp):/.test(x.origem || "") ? (/^emp:/.test(x.origem) ? "Empréstimos" : "Assinaturas") : x.fonte !== "caixa" ? "a origem (" + x.fonte + ")" : ""; }

function resumoMov(x) {
    return { k: x.k || "", id: x.fonte === "caixa" ? x.id : "", fonte: x.fonte, dia: x.dia || "", desc: linha(x.desc || x.quem || "", 140), quem: x.desc ? linha(x.quem, 60) : "",
        v: r2(x.v || 0), tipo: x.tipo, pago: !!x.pago, link: x.link || "", trava: travado(x), origem: x.origem || "" };
}

/* contas Mercado Pago (conta de banco, sem os cofrinhos) para escolher; a do Farley primeiro */
export function contasMP(cfg) {
    return (cfg.contas || []).filter(function (c) { return c.tipo === "banco" && !c.cofre && /mercado\s*pago/i.test(c.nome || ""); })
        .sort(function (a, b) { return (/farley/i.test(b.nome) ? 1 : 0) - (/farley/i.test(a.nome) ? 1 : 0); })
        .map(function (c) { return { id: c.id, nome: c.nome }; });
}

function diaN(d) { var p = String(d || "").split("-"); return p.length === 3 ? Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000) : NaN; }
/* 👤 Pix da mesma pessoa, com valor diferente (Farley, 31/dez/2026: parte do Breno na CEMIG foi R$ 60, o item é R$ 80; no Pix vem
   "FARDILEY BRENO") — aparece na lista "Trocar por outro do banco" */
var APEL = { breno: ["fardiley", "fardley"], fardley: ["fardiley", "breno"], fardiley: ["breno", "fardley"], juarez: ["nilza"] };
function mesmaPessoa(it, y) { for (var w in it.pw) { if (y.pw[w] && w.length >= 4) return true; var a = APEL[w] || []; for (var i = 0; i < a.length; i++) if (y.pw[a[i]]) return true; } return false; }
function casaPw(pa, pb) { for (var w in pa) if (pb[w] && (pa[w] === 2 || pb[w] === 2 || w.length >= 5)) return true; return false; }
export function comparar(me, todos, contaId, vendas, transfs) {
    /* ⚡ só o que está perto das datas do Minhas Economias, e as palavras calculadas uma vez (o Worker tem pouco tempo de CPU) */
    var dmin = 1e9, dmax = -1e9;
    var itens = me.itens.slice().sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0; }).map(function (m) {
        var n = diaN(m.dia); if (n < dmin) dmin = n; if (n > dmax) dmax = n;
        return { m: m, n: n, pw: palavras(m.desc), sv: servico(m.desc), nomeMe: /\*[^*]{2,40}\*/.test(m.desc) };
    });
    var usados = {}, linhas = [], perto = [];
    todos.forEach(function (x) {
        if (!x.dia) return; var n = diaN(x.dia); if (!(n >= dmin - 32 && n <= dmax + 32)) return;
        var nome = (x.desc || "") + " " + (x.quem || "");
        perto.push({ x: x, n: n, pw: palavras(nome), sv: servico(nome), bco: x.fonte === "caixa" && !!x.bco, ch: x.fonte === "caixa" ? "cx:" + x.id : x.k || (x.fonte + ":" + x.dia + ":" + x.v + ":" + x.desc) });
    });
    var banco = perto.filter(function (y) { return y.bco && y.x.conta === contaId; }), site = perto.filter(function (y) { return !y.bco; });
    /* passo: "vn" valor e nome, "n" só o nome (até 5 dias), "v" só o valor (até 4 dias, se não é coisa de várias pessoas) */
    function melhor(lista, it, passo) {
        var m = it.m, best = null, bs = 1e9;
        lista.forEach(function (y) {
            var x = y.x; if (usados[y.ch] || x.tipo !== m.tipo) return;
            var d = Math.abs(y.n - it.n); if (d > 5) return;
            if (it.sv && y.sv && it.sv !== y.sv) return;
            var vq = Math.abs(x.v - m.v) < 0.01, ok;
            if (passo === "vn") ok = vq && casaPw(it.pw, y.pw) && !outroCasaMais(y, it);
            /* 📺 custo de uma assinatura (💳 Meu pagamento, origem ass:): basta ser o mesmo serviço (ex.: "Pagamento mensal SKY" = "📺 SKY (assinatura)") */
            else if (passo === "n") ok = casaPw(it.pw, y.pw) || (!!it.sv && it.sv === y.sv && /^ass:/.test(x.origem || ""));
            /* só o valor: não serve um movimento com o nome de outra pessoa do Minhas Economias (ex.: Pix do Breno ≠ "Juarez") */
            else ok = vq && d <= 4 && !it.nomeMe && !/^as[rps]:/.test(x.origem || "") && !nomeDeOutro(y, it);   // assinatura (ass:) só casa pelo serviço: a Tríade de 99,90 não é a SKY+ de 99,90
            var sc = d + Math.abs(x.v - m.v) / Math.max(1, m.v) * 10;   // perto no dia e no valor
            if (ok && sc < bs) { best = y; bs = sc; }
        });
        if (best) { usados[best.ch] = 1; return best.x; }
        return null;
    }
    /* 👥 o movimento combina mais com outro item do Minhas Economias (Farley, 31/dez/2026: "Internet Tríade - Lúcia" casava com a
       tarefa "Internet Tríade - Vó Lair", mesmo valor e a palavra "Tríade" em comum) */
    function nPw(pa, pb) { var n = 0; for (var w in pa) if (pb[w]) n++; return n; }
    function outroCasaMais(y, it) { var meu = nPw(it.pw, y.pw); return itens.some(function (o) { return o !== it && Math.abs(o.m.v - y.x.v) < 0.01 && nPw(o.pw, y.pw) > meu; }); }
    function nomeDeOutro(y, it) { return itens.some(function (o) { return o !== it && casaPw(o.pw, y.pw); }); }
    var achP = {}, achS = {};
    /* 🔗 par escolhido por ele (feitos[id].parP = id do lançamento do banco; "-" = nenhum) vale antes de tudo */
    itens.forEach(function (it) {
        var f = me.feitos[it.m.id]; if (!f || !f.parP) return;
        if (f.parP === "-") { achP[it.m.id] = null; it.semP = true; return; }
        var y = banco.filter(function (b) { return b.x.id === f.parP; })[0];
        if (y) { usados[y.ch] = 1; achP[it.m.id] = y.x; }
    });
    ["vn", "v"].forEach(function (ps) { itens.forEach(function (it) { if (!achP[it.m.id] && !it.semP) achP[it.m.id] = melhor(banco, it, ps); }); });
    ["vn", "n", "v"].forEach(function (ps) { itens.forEach(function (it) { if (!achS[it.m.id]) achS[it.m.id] = melhor(site, it, ps); }); });
    /* 💳 um Pix para várias contas: o que ele marcou numa vale para as outras do mesmo Pix */
    var porPar = {};
    itens.forEach(function (it) { var f = me.feitos[it.m.id]; if (f && f.parP && f.parP !== "-") (porPar[f.parP] = porPar[f.parP] || []).push(it.m); });
    /* 👕 vendas da loja Sports já pagas (o Financeiro conta o Pix; a venda fica ligada a ele): { numero, nome, v, dia } */
    var vendasP = (vendas || []).map(function (v) { return { v: v, n: diaN(v.dia), pw: palavras(v.nome) }; }), vendaUsada = {};
    function vendaDe(it, p) {
        if (it.m.tipo !== "entrada") return null;
        var best = null, bd = 99;
        vendasP.forEach(function (y, i) {
            if (vendaUsada[i] || Math.abs(y.v.v - it.m.v) >= 0.01) return;
            var d = Math.abs(y.n - it.n); if (d > 4) return;
            if (!casaPw(y.pw, it.pw) && !(p && casaPw(y.pw, palavras(p.desc)))) return;
            if (d < bd) { best = i; bd = d; }
        });
        if (best == null) return null;
        vendaUsada[best] = 1; return vendasP[best].v;
    }
    /* ⇄ transferências entre as contas dele que já estão no site (Farley, 31/dez/2026: "Sobras PicPay" = PicPay → Mercado Pago,
       R$ 39,30; não aparecia para ligar). { dia, v, tipo (entrada = chegou nesta conta), desc } */
    var trP = (transfs || []).map(function (t) { return { t: t, n: diaN(t.dia) }; }), trUsada = {};
    function transfDe(it) {
        var best = null, bd = 99;
        trP.forEach(function (y, i) { if (trUsada[i] || y.t.tipo !== it.m.tipo || Math.abs(y.t.v - it.m.v) >= 0.01) return; var d = Math.abs(y.n - it.n); if (d <= 3 && d < bd) { best = i; bd = d; } });
        if (best == null) return null; trUsada[best] = 1; return trP[best].t;
    }
    /* ⚠️ "Você já tem" (Farley, 31/dez/2026): o que não achou par perto da data, mas o site já tem algo com o mesmo nome
       (em outra data ou outro valor, ex.: uma tarefa que repete): aviso antes de ➕ Colocar, para não duplicar */
    var siteTodo = null;
    function jaTemDe(it) {
        if (!siteTodo) siteTodo = todos.filter(function (x) { return !(x.fonte === "caixa" && x.bco) && x.v > 0; }).map(function (x) { var nome = (x.desc || "") + " " + (x.quem || ""); return { x: x, pw: palavras(nome), sv: servico(nome), n: x.dia ? diaN(x.dia) : null }; });
        var r = [];
        siteTodo.forEach(function (y) {
            if (y.x.tipo !== it.m.tipo) return;
            if (it.sv && y.sv && it.sv !== y.sv) return;
            var ok = casaPw(it.pw, y.pw) || (!!it.sv && it.sv === y.sv && /^ass:/.test(y.x.origem || ""));
            if (!ok) return;
            if (y.n != null && Math.abs(y.n - it.n) > 60) return;
            r.push({ desc: linha(y.x.desc || y.x.quem, 90), dia: y.x.dia || "", v: r2(y.x.v), link: y.x.link || "", d: y.n == null ? 99 : Math.abs(y.n - it.n) });
        });
        return r.sort(function (a, b) { return a.d - b.d; }).slice(0, 2).map(function (x) { delete x.d; return x; });
    }
    itens.forEach(function (it) {
        var m = it.m, p = achP[m.id], s = achS[m.id], f = me.feitos[m.id] || null;
        var venda = !s ? vendaDe(it, p) : null;
        var tr = !s && !venda ? transfDe(it) : null;
        if (tr) s = { fonte: "transf", id: "", k: "", dia: tr.dia, desc: tr.desc, quem: "", v: tr.v, tipo: tr.tipo, pago: true, link: "/financeiro/#contas", origem: "" };
        if (venda) s = { fonte: "sports", id: "", k: "", dia: venda.dia, desc: "👕 Encomenda Nº " + String(venda.numero || "").padStart(4, "0") + " · " + venda.nome, quem: "", v: venda.v, tipo: "entrada", pago: true, link: "/loja/", origem: "" };
        var falta = !p && !s ? "nenhum" : !p ? "pluggy" : !s ? "site" : "";
        var iguais = !!(s && Math.abs(s.v - m.v) < 0.01 && (!p || sem(p.desc) === sem(s.desc)) && sem(s.desc) === sem(m.desc));
        /* outros movimentos do banco com o mesmo valor (até 31 dias), para ele trocar o par */
        /* e também um pagamento maior perto do dia (até 5 dias): pode ser uma pessoa pagando duas contas juntas (ex.: René, R$ 170 = 120 + 50) */
        var opP = banco.filter(function (y) { var d = Math.abs(y.n - it.n); return y.x.tipo === m.tipo && (!p || y.x.id !== p.id) && (Math.abs(y.x.v - m.v) < 0.01 ? d <= 31 : (y.x.v > m.v && d <= 5) || (d <= 31 && mesmaPessoa(it, y))); })
            .sort(function (a, b) { var ea = Math.abs(a.x.v - m.v) < 0.01 ? 0 : 1, eb = Math.abs(b.x.v - m.v) < 0.01 ? 0 : 1; return ea - eb || Math.abs(a.n - it.n) - Math.abs(b.n - it.n); })
            .slice(0, 12).map(function (y) { return { id: y.x.id, dia: y.x.dia, desc: linha(y.x.desc, 80), v: r2(y.x.v), usado: !!usados[y.ch] }; });
        /* 📺 cobrança das Assinaturas: vale sempre o nome da assinatura (Farley, 31/dez/2026: "o nome correto é o da assinatura, eu quero manter com ele") */
        var fv = f && f.acao ? f : null;
        if (!fv && s && /^(as[rp]|ass):/.test(s.origem || "")) fv = { acao: "site", auto: true, assin: true };
        if (!fv && venda) fv = { acao: "site", auto: true, venda: true };
        if (!fv && tr) fv = { acao: "site", auto: true, transf: true };
        var grupoPar = f && f.parP && porPar[f.parP] && porPar[f.parP].length > 1 ? porPar[f.parP].filter(function (x) { return x.id !== m.id; }).map(function (x) { return x.nome || x.desc; }) : [];
        if (!fv && grupoPar.length) { var outro = porPar[f.parP].filter(function (x) { var q = me.feitos[x.id]; return q && q.acao; })[0]; if (outro) fv = Object.assign({}, me.feitos[outro.id], { grupo: true, antes: [] }); }
        var jaTem = !s && !fv ? jaTemDe(it) : [];
        linhas.push({ me: m, site: s ? resumoMov(s) : null, pluggy: p ? resumoMov(p) : null, falta: falta, iguais: iguais, valorDif: !!(s && Math.abs(s.v - m.v) >= 0.01), feito: fv, parManual: !!(f && f.parP), grupoPar: grupoPar, opP: opP,
            parId: grupoPar.length ? f.parP : "", jaTem: jaTem });
    });
    return linhas;
}
