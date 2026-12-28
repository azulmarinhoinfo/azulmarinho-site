/* =========================================================
   👨‍👩‍👧‍👦 Para quem é cada movimento (Farley, 28/dez/2026)
   "cada compra pode ser para mim, para os 2, para os 3, para a família inteira, ou para um separado"

   Cada lançamento do caixa geral (KV "caixa:geral", lib/caixa.js) pode ganhar o campo
     pes: ["farley", "nayane", ...]   (as pessoas da casa; vazio/sem = ainda não marcado)
   Casal = Farley + Nayane, Filhos = os 4 filhos, Família = os 6 (é só um nome para o conjunto).

   Regras (KV "fin:pessoas", separado do fin:config para não brigar com as outras partes do Financeiro):
     { regras: [ { id, chave, pes, modo: "sugerir" | "sempre", ex (exemplo), em, por } ] }
   chave = o "lugar" da compra (quem recebeu ou a loja; se não tiver, a descrição), sem números nem acentos,
   com "s:" (saída) ou "e:" (entrada) na frente. Ex.: "s:posto shell".
     sugerir → a compra parecida que chegar vem com a sugestão, e ele confirma
     sempre  → a compra parecida já entra marcada (lib/bancos.js puxar); ao criar, marca também as que estavam sem marca
   ========================================================= */

export var CH_PESSOAS = "fin:pessoas";

export var PESSOAS = [
    { id: "farley", nome: "Farley", ic: "👨" },
    { id: "nayane", nome: "Nayane", ic: "👩" },
    { id: "helena", nome: "Helena", ic: "👧" },
    { id: "henrique", nome: "Henrique", ic: "👦" },
    { id: "heloisa", nome: "Heloísa", ic: "👧" },
    { id: "heitor", nome: "Heitor", ic: "👶" }
];
var IDS = PESSOAS.map(function (p) { return p.id; });
export var GRUPOS = [
    { id: "familia", nome: "Família", ic: "👨‍👩‍👧‍👦", ids: IDS.slice() },
    { id: "casal", nome: "Casal", ic: "💑", ids: ["farley", "nayane"] },
    { id: "filhos", nome: "Filhos", ic: "🧒", ids: ["helena", "henrique", "heloisa", "heitor"] }
];

function linha(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }

/* Lista de pessoas limpa, sem repetir, sempre na mesma ordem */
export function limparPes(v) {
    var l = Array.isArray(v) ? v : typeof v === "string" && v ? v.split(",") : [];
    return IDS.filter(function (id) { return l.indexOf(id) >= 0; });
}

/* Palavras que não dizem a loja (o banco põe em quase tudo) */
var GENERICAS = /^(pix|compra|compras|pagamento|pagto|pag|pgto|enviado|enviada|recebido|recebida|transferencia|transf|ted|doc|debito|credito|cartao|de|do|da|dos|das|em|no|na|para|por|com|e|o|a|os|as|ltda|me|eireli|sa|s|mp|ec|br|com|www|parcela|parc|estorno|qr|code|codigo|boleto|conta|via|app|online)$/;
export function chaveMov(l) {
    var base = linha(l && (l.cli || l.quem) || "", 80) || linha(l && l.desc || "", 120);
    var t = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^estorno:\s*/, "").replace(/[^a-z]+/g, " ");
    var pal = t.split(" ").filter(function (p) { return p.length > 1 && !GENERICAS.test(p); }).slice(0, 3);
    if (!pal.length) return "";
    return (l.tipo === "saida" ? "s:" : "e:") + pal.join(" ");
}

export async function lerP(env) {
    var t = await env.DADOS.get(CH_PESSOAS), d = null;
    try { d = t ? JSON.parse(t) : null; } catch (e) {}
    if (!d || typeof d !== "object") d = {};
    if (!Array.isArray(d.regras)) d.regras = [];
    return d;
}
export async function gravarP(env, d) { d.regras = d.regras.slice(-1000); await env.DADOS.put(CH_PESSOAS, JSON.stringify(d)); }

export function regraDe(regras, l) {
    var k = chaveMov(l); if (!k) return null;
    return regras.filter(function (r) { return r.chave === k; })[0] || null;
}

/* Na hora de puxar do banco: regra "sempre" → o lançamento novo já entra marcado. Devolve true se marcou. */
export function aplicarSempre(regras, lanc) {
    if (!lanc || (lanc.pes && lanc.pes.length)) return false;
    var r = regraDe(regras || [], lanc);
    if (!r || r.modo !== "sempre" || !r.pes.length) return false;
    lanc.pes = r.pes.slice(); return true;
}

/* Sugestões para os lançamentos ainda sem marca: { idDoLancamento: { pes, regra, modo } } */
export function sugestoes(regras, lancs) {
    var por = {}, r = {};
    regras.forEach(function (x) { por[x.chave] = x; });
    lancs.forEach(function (l) {
        if (l.pes && l.pes.length) return;
        var k = chaveMov(l), x = k && por[k];
        if (x && x.pes.length) r[l.id] = { pes: x.pes, regra: x.id, modo: x.modo };
    });
    return r;
}
