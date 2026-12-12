/* =========================================================
   Atendimentos da Informática (/atendimentos/) — funções comuns
   "Sistema de oficina" do Farley: chamados numerados, clientes e agenda.
   Tudo no KV "DADOS":
     atend:clientes  [ { id, tipo:"pf"|"pj", nome, contato, doc, tel, tel2, email,
                         end, bairro, cidade, obs, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:chamados  [ { id, num, clienteId, equip:{tipo,marca,modelo,serie,acess,senha},
                         defeito, onde:"bancada"|"cliente"|"remoto", status, prev, garantia,
                         diag, servico, itens:[{desc,qtd,valor}], maoObra, desconto,
                         etapas:[{s,em,quem}], notas:[{t,em,quem,por}],
                         criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:contador  último número de chamado usado (Nº 0001, 0002...)
     atend:agenda    [ { id, dia, ini, fim, titulo, clienteId, chamadoId, end, obs,
                         feito, feitoEm, quem, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:config    { ics }  código secreto do link do calendário (Google Agenda / iPhone)
     atend:aviso:<id> marca "dia hora" de quando o aviso no celular (ntfy) já foi agendado
   criadoPor = "admin" (Farley) ou o id do operador(a). O operador só ADICIONA:
   cria clientes, chamados, anotações e atendimentos na agenda, muda a etapa do
   chamado (fica guardado quem mudou) e só edita o que ele mesmo criou. Nunca apaga.
   ========================================================= */

export var CH_CLIENTES = "atend:clientes";
export var CH_CHAMADOS = "atend:chamados";
export var CH_CONTADOR = "atend:contador";
export var CH_AGENDA = "atend:agenda";
export var CH_CONFIG = "atend:config";
export var ID_OK = /^[a-z0-9]{3,40}$/;
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;

export var ETAPAS = ["aberto", "analise", "aprovacao", "peca", "andamento", "pronto", "entregue", "cancelado"];
export var ETAPA_NOME = {
    aberto: "📥 Aberto", analise: "🔍 Em análise", aprovacao: "💬 Aguardando aprovação", peca: "📦 Aguardando peça",
    andamento: "🛠️ Em andamento", pronto: "✅ Pronto", entregue: "🤝 Entregue", cancelado: "✖ Cancelado"
};

export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function txt(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max); }
function linha(v, max) { return txt(v, max).replace(/\s+/g, " "); }
function num(v, max) {
    var n = typeof v === "number" ? v : parseFloat(String(v || "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(Math.round(n * 100) / 100, max || 1e7);
}

export async function ler(env, chave, padrao) {
    var t = await env.DADOS.get(chave);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}
export async function gravar(env, chave, v) { await env.DADOS.put(chave, JSON.stringify(v)); }

export function limparCliente(c) {
    c = c || {};
    return {
        tipo: c.tipo === "pj" ? "pj" : "pf",
        nome: linha(c.nome, 80),
        contato: linha(c.contato, 60),          // empresa: com quem falar
        doc: linha(c.doc, 20),                  // CPF ou CNPJ
        tel: linha(c.tel, 20).replace(/[^\d()+\- ]/g, ""),
        tel2: linha(c.tel2, 20).replace(/[^\d()+\- ]/g, ""),
        email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linha(c.email, 120)) ? linha(c.email, 120).toLowerCase() : "",
        end: linha(c.end, 160),
        bairro: linha(c.bairro, 60),
        cidade: linha(c.cidade, 60),
        obs: txt(c.obs, 1500)
    };
}

export function limparChamado(c) {
    c = c || {};
    var e = c.equip || {};
    var itens = (Array.isArray(c.itens) ? c.itens : []).slice(0, 40).map(function (i) {
        return { desc: linha(i && i.desc, 120), qtd: Math.max(1, Math.min(999, Math.round(num(i && i.qtd, 999)) || 1)), valor: num(i && i.valor) };
    }).filter(function (i) { return i.desc; });
    var g = parseInt(c.garantia, 10);
    return {
        clienteId: ID_OK.test(c.clienteId || "") ? c.clienteId : "",
        equip: {
            tipo: linha(e.tipo, 40), marca: linha(e.marca, 40), modelo: linha(e.modelo, 60),
            serie: linha(e.serie, 60), acess: linha(e.acess, 200), senha: linha(e.senha, 60)
        },
        defeito: txt(c.defeito, 2000),
        onde: ["bancada", "cliente", "remoto"].indexOf(c.onde) >= 0 ? c.onde : "bancada",
        prev: DIA_OK.test(c.prev || "") ? c.prev : "",
        garantia: g >= 0 && g <= 730 ? g : 90,
        diag: txt(c.diag, 3000),
        servico: txt(c.servico, 3000),
        itens: itens,
        maoObra: num(c.maoObra),
        desconto: num(c.desconto)
    };
}

export function totalChamado(c) {
    var s = (c.itens || []).reduce(function (a, i) { return a + (i.qtd || 1) * (i.valor || 0); }, 0) + (c.maoObra || 0) - (c.desconto || 0);
    return Math.max(0, Math.round(s * 100) / 100);
}

export function limparAgenda(a) {
    a = a || {};
    return {
        dia: DIA_OK.test(a.dia || "") ? a.dia : "",
        ini: HORA_OK.test(a.ini || "") ? a.ini : "",
        fim: HORA_OK.test(a.fim || "") ? a.fim : "",
        titulo: linha(a.titulo, 120),
        clienteId: ID_OK.test(a.clienteId || "") ? a.clienteId : "",
        chamadoId: ID_OK.test(a.chamadoId || "") ? a.chamadoId : "",
        end: linha(a.end, 160),
        obs: txt(a.obs, 1500)
    };
}

/* Mesma conta das tarefas: sem fim (ou fim antes do início) conta 1 hora */
function minutos(h) { var m = /^(\d{1,2}):(\d{2})/.exec(h || ""); return m ? +m[1] * 60 + +m[2] : null; }
export function seCruzam(a, b) {
    if (!a || !b || a.dia !== b.dia || minutos(a.ini) == null || minutos(b.ini) == null) return false;
    function f(x) { var i = minutos(x.ini), e = minutos(x.fim); if (e == null || e <= i) e = Math.min(i + 60, 1440); return [i, e]; }
    var x = f(a), y = f(b);
    return x[0] < y[1] && y[0] < x[1];
}

/* Tarefas dos eventos (aba Tarefas do /admin/) que ainda não foram feitas, para a agenda
   mostrar tudo junto (só leitura). De hoje-7 até hoje+90 dias. */
export async function tarefasDosEventos(env, hoje) {
    var eventos = await ler(env, "eventos", []), tarefas = await ler(env, "tarefas", {});
    var p = hoje.split("-"), base = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    var de = new Date(base - 7 * 86400000).toISOString().slice(0, 10), ate = new Date(base + 90 * 86400000).toISOString().slice(0, 10);
    var r = [];
    (Array.isArray(eventos) ? eventos : []).forEach(function (ev) {
        var c = ev && tarefas && tarefas[ev.id];
        if (!c || !Array.isArray(c.itens)) return;
        c.itens.forEach(function (t) {
            if (!t || t.feito || !DIA_OK.test(t.dia || "") || t.dia < de || t.dia > ate) return;
            r.push({ dia: t.dia, ini: t.ini || "", fim: t.fim || "", t: String(t.t || "").slice(0, 120), ev: String(ev.titulo || ev.id).slice(0, 80) });
        });
    });
    return r.slice(0, 600);
}

export function hojeBrasilia() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }

/* Hora de Brasília = UTC-3 */
export function momento(dia, hora) {
    var p = dia.split("-"), h = String(hora || "08:00").split(":");
    return Date.UTC(+p[0], +p[1] - 1, +p[2], +h[0] + 3, +h[1]);
}
