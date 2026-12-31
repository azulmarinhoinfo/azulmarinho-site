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
function dif(a, b) { return Math.abs(Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000)); }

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
        rec: x.rec === "mes" || x.rec === "ano" ? x.rec : "", cons: !!x.cons, fut: !!x.fut };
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

export function comparar(me, todos, contaId) {
    var usados = {}, linhas = [];
    var banco = todos.filter(function (x) { return x.fonte === "caixa" && x.bco && x.conta === contaId; });
    var site = todos.filter(function (x) { return !(x.fonte === "caixa" && x.bco) && x.dia; });
    function chave(x) { return (x.fonte === "caixa" ? "cx:" + x.id : x.k || (x.fonte + ":" + x.dia + ":" + x.v + ":" + x.desc)); }
    function nomeDe(x) { return (x.desc || "") + " " + (x.quem || ""); }
    /* passo: "vn" valor e nome, "n" só o nome (até 5 dias), "v" só o valor (até 4 dias, se não é coisa de várias pessoas) */
    function melhor(lista, m, passo) {
        var best = null, bs = 1e9, temNomeMe = /\*[^*]{2,40}\*/.test(m.desc);
        lista.forEach(function (x) {
            if (usados[chave(x)] || x.tipo !== m.tipo || !x.dia) return;
            var d = dif(x.dia, m.dia), vq = Math.abs(x.v - m.v) < 0.01, nm = mesmoNome(m.desc, nomeDe(x)), ok;
            var sm = servico(m.desc), sx = servico(nomeDe(x)); if (sm && sx && sm !== sx) return;
            if (passo === "vn") ok = vq && nm && d <= 5;
            else if (passo === "n") ok = nm && d <= 5;
            else ok = vq && d <= 4 && !temNomeMe && !/^as[rp]:/.test(x.origem || "");
            if (ok && d < bs) { best = x; bs = d; }
        });
        if (best) usados[chave(best)] = 1;
        return best;
    }
    var itens = me.itens.slice().sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0; });
    var achP = {}, achS = {};
    ["vn", "v"].forEach(function (ps) { itens.forEach(function (m) { if (!achP[m.id]) achP[m.id] = melhor(banco, m, ps); }); });
    ["vn", "n", "v"].forEach(function (ps) { itens.forEach(function (m) { if (!achS[m.id]) achS[m.id] = melhor(site, m, ps); }); });
    itens.forEach(function (m) {
        var p = achP[m.id], s = achS[m.id], f = me.feitos[m.id] || null;
        var falta = !p && !s ? "nenhum" : !p ? "pluggy" : !s ? "site" : "";
        var iguais = !!(s && Math.abs(s.v - m.v) < 0.01 && (!p || sem(p.desc) === sem(s.desc)) && sem(s.desc) === sem(m.desc));
        linhas.push({ me: m, site: s ? resumoMov(s) : null, pluggy: p ? resumoMov(p) : null, falta: falta, iguais: iguais, valorDif: !!(s && Math.abs(s.v - m.v) >= 0.01), feito: f });
    });
    return linhas;
}
