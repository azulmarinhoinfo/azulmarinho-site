/* =========================================================
   ✂️ Dividir um movimento do banco em partes (Farley, 29/dez/2026):
   "o Farley pagou o valor da Netflix com outros streams junto... 420... Como eu poderia ajustar no site de uma forma que
    eu conseguiria definir que 200 do valor de 420 é só da Netflix?"

   Um movimento que veio do banco (origem "banco:<conta>:<id>") vira 2 ou mais PARTES, cada uma com o seu valor:
     parte = cópia do movimento (dia, conta, descrição, quem, forma, classificação), com
             origem "banco:<conta>:<id>#<n>" (continua sendo "do banco": dá para vincular, classificar e ligar a uma
             assinatura como qualquer movimento do banco), parteDe = id do movimento, parte = "1/2".
     o movimento inteiro fica escondido (junto = "div", partes = [ids]): não conta em nada; as partes somam o mesmo valor.
   O que sobra depois das partes escritas vira mais uma parte, livre para outro vínculo (aparece de novo nas buscas).
   ↩ Juntar de novo: só se nenhuma parte estiver vinculada (🔗 Financeiro, 💵 assinatura, 🎬 cinema); volta o movimento inteiro.
   Usado pelo 💵 Pagar agora das assinaturas (lib/assinaturas-fin.js: pagou menos que o Pix → divide sozinho)
   e pelo Financeiro (✂️ no movimento; 🔗 com valor maior que o item pergunta se usa só a parte): /api/fin-vinculo.
   ========================================================= */

function r2(v) { return Math.round(v * 100) / 100; }
function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
export function doBancoL(l) { return !!l && /^banco:/.test(l.origem || ""); }

/* valores = as partes escritas (R$); devolve { partes: [lançamentos novos, na ordem], resto } ou { erro } */
export function dividirLanc(cx, bId, valores, por) {
    var B = cx.lanc.filter(function (l) { return l.id === bId; })[0];
    if (!B || !doBancoL(B)) return { erro: "Esse movimento do banco não existe mais. Atualize a página." };
    if (B.junto) return { erro: "Esse movimento já está junto com outro lançamento (ou já foi dividido)." };
    if (B.pendBco) return { erro: "Esse movimento ainda está pendente no banco. Espere ele cair para dividir." };
    if (B.assinPag || B.cinema) return { erro: "Esse movimento já está ligado a um pagamento. Desfaça lá antes de dividir." };
    var tot = r2(Number(B.v) || 0);
    var vals = (Array.isArray(valores) ? valores : []).map(function (v) { return r2(Number(String(v).replace(",", ".")) || 0); }).filter(function (v) { return v > 0; }).slice(0, 20);
    if (!vals.length) return { erro: "Escreva o valor de pelo menos uma parte." };
    var soma = r2(vals.reduce(function (a, v) { return a + v; }, 0)), resto = r2(tot - soma);
    if (resto < -0.009) return { erro: "As partes passam do valor do movimento (R$ " + tot.toFixed(2).replace(".", ",") + ")." };
    if (resto > 0.009) vals.push(resto);
    if (vals.length < 2) return { erro: "Para dividir, a parte tem que ser menor que o movimento (R$ " + tot.toFixed(2).replace(".", ",") + ")." };
    var tira = { id: 1, junto: 1, partes: 1, bco: 1, assinPag: 1, assinAntes: 1, assin: 1, cinema: 1, divEm: 1, divPor: 1 };
    var partes = vals.map(function (v, i) {
        var p = {};
        Object.keys(B).forEach(function (k) { if (!tira[k]) p[k] = B[k]; });
        p.id = novoId() + i; p.v = v; p.origem = B.origem + "#" + (i + 1) + Math.random().toString(36).slice(2, 5);
        p.parteDe = B.id; p.parte = (i + 1) + "/" + vals.length; p.em = Date.now(); if (por) p.por = String(por).slice(0, 40);
        return p;
    });
    B.junto = "div"; B.partes = partes.map(function (p) { return p.id; }); B.divEm = Date.now(); if (por) B.divPor = String(por).slice(0, 40);
    var i = cx.lanc.indexOf(B);
    cx.lanc.splice.apply(cx.lanc, [i + 1, 0].concat(partes));
    return { partes: partes, resto: resto > 0.009 ? resto : 0 };
}

/* ↩ Juntar de novo. vinculadas = ids de lançamentos que o fin:vinc usa (lib/vinculo.js) */
export function juntarLanc(cx, bId, vinculadas) {
    var B = cx.lanc.filter(function (l) { return l.id === bId; })[0];
    if (!B || B.junto !== "div") return { erro: "Esse movimento não está dividido." };
    var partes = cx.lanc.filter(function (l) { return l.parteDe === B.id; });
    var presa = partes.filter(function (p) { return p.junto || p.assinPag || p.cinema || (vinculadas && vinculadas[p.id]) || cx.lanc.some(function (x) { return x.bco && x.bco === p.origem.slice(6); }); })[0];
    if (presa) return { erro: "A parte de R$ " + presa.v.toFixed(2).replace(".", ",") + " está ligada a um item ou pagamento. Desvincule antes de juntar." };
    var ids = {}; partes.forEach(function (p) { ids[p.id] = 1; });
    cx.lanc = cx.lanc.filter(function (l) { return !ids[l.id]; });
    delete B.junto; delete B.partes; delete B.divEm; delete B.divPor;
    return { ok: true };
}
