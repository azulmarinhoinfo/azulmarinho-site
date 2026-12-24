/* =========================================================
   Atendimentos da Informática (/atendimentos/) — funções comuns
   "Sistema de oficina" do Farley: chamados numerados, clientes e agenda.
   Tudo no KV "DADOS":
     atend:clientes  [ { id, tipo:"pf"|"pj", nome, contato, doc, tel, tel2, email,
                         end, bairro, cidade, obs, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:chamados  [ { id, num, clienteId, equip:{tipo,marca,modelo,serie,acess,senha},
                         defeito, onde:"bancada"|"cliente"|"remoto", remoto:{prog,id,senha} (🖥️ AnyDesk, TeamViewer...),
                         status, prev, garantia,
                         diag, servico, itens:[{desc,qtd,valor}], maoObra, desconto,
                         etapas:[{s,em,quem}], notas:[{t,em,quem,por,s (etapa em que foi anotada)}],
                         criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:contador  último número de chamado usado (Nº 0001, 0002...)
     atend:agenda    [ { id, dia, ini, fim, titulo, clienteId, chamadoId, end, obs,
                         feito, feitoEm, quem, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:config    { ics, tipos:[equipamentos novos que o Farley escreveu] }  ics = código secreto do link do calendário (Google Agenda / iPhone)
     atend:aviso:<id> marca "dia hora" de quando o aviso no celular (ntfy) já foi agendado
   criadoPor = "admin" (Farley) ou o id do operador(a). O operador só ADICIONA:
   cria clientes, chamados, anotações e atendimentos na agenda, muda a etapa do
   chamado (fica guardado quem mudou) e só edita o que ele mesmo criou. Nunca apaga.
   ========================================================= */

/* 🏢 EMPRESAS com o mesmo sistema de atendimentos (Farley, 24/dez/2026: "replica isso da Azul Marinho Informática
   no Volt e no Vigia... vou registrar chamado, vou ter cliente, vou ter caixa, vou ter agenda da mesma forma").
   É a MESMA página (/atendimentos/) e a MESMA API; muda só a empresa (?emp=volt, ?emp=vigia) e o começo das chaves do KV.
   A Informática continua com as chaves de sempre (atend:...), para não perder nada.
     seg   = id do segmento (assets/js/segmentos.js): grupo das tarefas, 🗺️ Rotas, 👥 Clientes
     area  = área do 💰 Financeiro
     tipos = botões de "o que é" do chamado (a mesma lista está em atendimentos/index.html, EMPRESAS)
   EMPRESA NOVA: uma linha aqui e uma em atendimentos/index.html (EMPRESAS). */
export var EMPRESAS = {
    informatica: { pre: "atend:", seg: "informatica", area: "informatica", nome: "Informática", titulo: "Azul Marinho Informática", icone: "💻",
        tipos: ["Notebook", "Computador", "Impressora", "Celular", "Tablet", "Rede / Wi-Fi", "Câmeras", "Formatação", "Outro"] },
    volt: { pre: "atend:volt:", seg: "automacao", area: "eletrica", nome: "Volt", titulo: "Azul Marinho Volt", icone: "⚡",
        tipos: ["Tomadas e interruptores", "Quadro de energia", "Iluminação", "Chuveiro", "Automação", "Bomba / portão", "Câmeras e sensores", "Outro"] },
    vigia: { pre: "atend:vigia:", seg: "seguranca", area: "seguranca", nome: "Vigia", titulo: "Azul Marinho Vigia", icone: "🛡️",
        tipos: ["Câmeras", "Gravador (DVR/NVR)", "Alarme", "Cerca elétrica", "Interfone", "Controle de acesso", "Outro"] }
};
export var EMP_IDS = Object.keys(EMPRESAS);
/* Empresa pedida no endereço (?emp=volt); sem nada (ou desconhecida) = Informática */
export function empDe(v) { v = String(v || "").toLowerCase(); return EMPRESAS[v] ? v : "informatica"; }
/* Chaves do KV da empresa */
export function chaves(emp) {
    var p = (EMPRESAS[emp] || EMPRESAS.informatica).pre;
    return { CLIENTES: p + "clientes", CHAMADOS: p + "chamados", CONTADOR: p + "contador", AGENDA: p + "agenda", CONFIG: p + "config",
        ESTOQUE: p + "estoque", MOVS: p + "movs", CAIXA: p + "caixa", AVISO: p + "aviso:" };
}
/* Página da empresa (link de volta, avisos, agenda) */
export function paginaEmp(emp) { return "/atendimentos/" + (emp && emp !== "informatica" ? "?emp=" + emp : ""); }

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
        var o = { desc: linha(i && i.desc, 120), qtd: Math.max(1, Math.min(999, Math.round(num(i && i.qtd, 999)) || 1)), valor: num(i && i.valor) };
        if (i && ID_OK.test(i.estId || "")) o.estId = i.estId;     // peça do 📦 Estoque (sai do estoque sozinha)
        return o;
    }).filter(function (i) { return i.desc; });
    var g = parseInt(c.garantia, 10), r = c.remoto || {};
    var onde = ["bancada", "cliente", "remoto"].indexOf(c.onde) >= 0 ? c.onde : "bancada";
    return {
        clienteId: ID_OK.test(c.clienteId || "") ? c.clienteId : "",
        equip: {
            tipo: linha(e.tipo, 40), marca: linha(e.marca, 40), modelo: linha(e.modelo, 60),
            serie: linha(e.serie, 60), acess: linha(e.acess, 200), senha: linha(e.senha, 60)
        },
        defeito: txt(c.defeito, 2000),
        onde: onde,
        /* ⚡ Volt: o que o serviço tem (Farley 24/dez: "definir se vai ser só parte elétrica, se vai ter algo de automação, ou os dois") */
        area: ["eletrica", "automacao", "ambos"].indexOf(c.area) >= 0 ? c.area : "",
        /* 📐 Projeto do cliente ligado a este chamado (Volt, /automacao/?projeto=) */
        projetoId: /^[a-z0-9]{3,40}$/.test(c.projetoId || "") ? c.projetoId : "",
        /* 🖥️ Acesso remoto do cliente: só no KV (login do site), nunca no repositório */
        remoto: { prog: linha(r.prog, 30), id: linha(r.id, 60), senha: linha(r.senha, 80) },
        prev: DIA_OK.test(c.prev || "") ? c.prev : "",
        garantia: g >= 0 && g <= 730 ? g : 90,
        diag: txt(c.diag, 3000),
        servico: txt(c.servico, 3000),
        itens: itens,
        maoObra: num(c.maoObra),
        desconto: num(c.desconto)
    };
}

/* Equipamentos/serviços que já vêm nos botões; os novos que o Farley escrever ficam em atend:config.tipos */
export var TIPOS_PADRAO = ["Notebook", "Computador", "Impressora", "Celular", "Tablet", "Rede / Wi-Fi", "Câmeras", "Formatação", "Outro"];
export function guardarTipo(config, tipo, emp) {
    tipo = linha(tipo, 40);
    if (!tipo) return false;
    var k = tipo.toLowerCase();
    var todos = ((EMPRESAS[emp] || {}).tipos || TIPOS_PADRAO).concat(Array.isArray(config.tipos) ? config.tipos : []);
    if (todos.some(function (x) { return String(x).toLowerCase() === k; })) return false;
    config.tipos = (Array.isArray(config.tipos) ? config.tipos : []).concat([tipo]).slice(-30);
    return true;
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

/* =========================================================
   ETAPA 2 — Estoque e Caixa da Informática
     atend:estoque  [ { id, nome, cat, qtd, min, custo, preco, local, obs, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
     atend:movs     [ { id, itemId, nome, tipo:"entrada"|"saida"|"ajuste", qtd, em, quem, chamadoId, obs } ]  (últimos 3000)
     atend:caixa    { saldoInicial, cats:{entrada:[...], saida:[...]},
                     lancs:[ { id, tipo:"entrada"|"saida", valor, data, cat, desc, forma,
                               chamadoId, clienteId, criadoPor, autor, criadoEm, editadoPor, editadoEm } ] }
     cats = categorias do Farley (24/dez): começam com as de CATS_PADRAO e ele cria/renomeia/tira.
     clienteId = cliente ligado à entrada/saída mesmo sem chamado (opcional); no 💵 Recebi vem do chamado.
   Peça do estoque usada num chamado (item com estId) sai do estoque sozinha; se o chamado
   é apagado ou a peça é tirada, volta. O operador(a) vê o estoque sem custo, lança entrada/saída
   e registra o que recebeu do cliente (💵 Recebi), mas não vê o caixa.
   ========================================================= */
export var CH_ESTOQUE = "atend:estoque";
export var CH_MOVS = "atend:movs";
export var CH_CAIXA = "atend:caixa";
export var CATS_PADRAO = {
    entrada: ["Serviços", "Venda de peças", "Contrato mensal", "Outras entradas"],
    saida: ["Peças / estoque", "Combustível", "Ferramentas", "Internet / telefone", "Impostos / MEI", "Alimentação", "Outras despesas"]
};
/* Categorias do caixa: as do Farley (caixa.cats) ou as padrão; sempre listas limpas, sem repetidas */
export function catsDoCaixa(caixa) {
    var c = (caixa && caixa.cats) || {}, r = {};
    ["entrada", "saida"].forEach(function (t) {
        var l = Array.isArray(c[t]) ? c[t] : CATS_PADRAO[t], vistos = {};
        r[t] = l.map(function (x) { return linha(x, 40); }).filter(function (x) {
            var k = x.toLowerCase(); if (!x || vistos[k]) return false; vistos[k] = 1; return true;
        }).slice(0, 60);
    });
    return r;
}
export var FORMAS = ["Pix", "Dinheiro", "Cartão de débito", "Cartão de crédito", "Boleto", "Transferência"];

export function limparEstoque(e) {
    e = e || {};
    var q = parseInt(e.qtd, 10), m = parseInt(e.min, 10);
    return {
        nome: linha(e.nome, 100), cat: linha(e.cat, 40), local: linha(e.local, 60), obs: txt(e.obs, 1000),
        qtd: isFinite(q) ? Math.max(-9999, Math.min(99999, q)) : 0,
        min: isFinite(m) && m >= 0 ? Math.min(9999, m) : 0,
        custo: num(e.custo), preco: num(e.preco)
    };
}

export function limparLanc(l) {
    l = l || {};
    return {
        tipo: l.tipo === "saida" ? "saida" : "entrada",
        valor: num(l.valor),
        data: DIA_OK.test(l.data || "") ? l.data : hojeBrasilia(),
        cat: linha(l.cat, 40), desc: linha(l.desc, 160),
        forma: FORMAS.indexOf(l.forma) >= 0 ? l.forma : "",
        chamadoId: ID_OK.test(l.chamadoId || "") ? l.chamadoId : "",
        clienteId: ID_OK.test(l.clienteId || "") ? l.clienteId : ""
    };
}

/* Quantidade de cada peça do estoque usada num chamado { estId: qtd } */
export function pecasDoChamado(c) {
    var r = {};
    (c && c.itens || []).forEach(function (i) { if (i.estId) r[i.estId] = (r[i.estId] || 0) + (i.qtd || 1); });
    return r;
}

/* Tira/devolve do estoque a diferença entre o chamado antes e depois. Devolve true se mudou. */
export function baixarEstoque(estoque, movs, antes, depois, quem, chamado) {
    var a = pecasDoChamado(antes), d = pecasDoChamado(depois), mudou = false;
    Object.keys(Object.assign({}, a, d)).forEach(function (id) {
        var dif = (d[id] || 0) - (a[id] || 0);
        if (!dif) return;
        var it = estoque.find(function (x) { return x.id === id; });
        if (!it) return;
        it.qtd = (it.qtd || 0) - dif;
        movs.push({ id: novoId(), itemId: id, nome: it.nome, tipo: dif > 0 ? "saida" : "entrada", qtd: Math.abs(dif), em: Date.now(), quem: quem,
            chamadoId: chamado ? chamado.id : "", obs: (dif > 0 ? "Usado no chamado Nº " : "Voltou do chamado Nº ") + String(chamado ? chamado.num : "").padStart(4, "0") });
        mudou = true;
    });
    if (movs.length > 3000) movs.splice(0, movs.length - 3000);
    return mudou;
}
