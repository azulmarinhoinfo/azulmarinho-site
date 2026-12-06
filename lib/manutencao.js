/* =========================================================
   Manutenção da casa — funções comuns
   A lista fica no KV "DADOS", chave manutencao:lista:
     [ { id, local, oque, comprar, obs, urgente, feito, feitoEm, quem, criadoEm } ]
       local     onde é (Laboratório, Varanda, Piscina...)
       oque      o que precisa ser feito
       comprar   peça ou material a comprar (ex.: "2 lâmpadas LED")
       obs       observação livre
       urgente   true = aparece primeiro, marcado de vermelho
       feito     true quando o serviço foi feito (feitoEm = data, quem = quem marcou)
       prof      { nome, area, tel } profissional/especialista que o Farley ligou à tarefa
                 (só quando ele mesmo escolhe "👷 Chamar profissional"; vazio = ele mesmo faz)
   A lista de COMPRAS para a casa fica na chave manutencao:compras:
     [ { id, nome, qtd, local, links:[{url,preco}], alvo, obs, urgente, comprado, compradoEm,
         quem, tarefaId, criadoPor, autor, criadoEm, editadoPor, editadoEm } ]
       tarefaId  quando o item veio do campo "Precisa comprar?" de uma tarefa
   Se a chave ainda não existe, a lista começa com LISTA_INICIAL
   (os áudios do Farley de 28/nov/2026).
   ========================================================= */

export var CHAVE_LISTA = "manutencao:lista";
export var MAX_ITENS = 500;
export var ID_OK = /^[a-z0-9]{3,40}$/;

var LISTA_INICIAL = [
    ["Laboratório", "Trocar 2 luzes que não estão funcionando", "2 lâmpadas"],
    ["Laboratório", "Ver a luz do troféu", ""],
    ["Laboratório", "Ver a luz da bancada", ""],
    ["Laboratório", "Ver as 2 luzes coloridas perto das decorações, no alto", ""],
    ["Área externa", "Trocar os 4 refletores com defeito", "4 refletores"],
    ["Piscina", "1 luz da piscina com defeito: refazer a instalação", ""],
    ["Casa de máquinas", "As luzes não acendem quando pede para \"ligar todas as luzes\" (ver a automação: Alexa / Google)", ""],
    ["Varanda", "Trocar a lâmpada que não está funcionando", "1 lâmpada"],
    ["Varanda", "Trocar a lâmpada em cima do fogão", "1 lâmpada"],
    ["Sala", "Trocar 1 lâmpada que não está funcionando", "1 lâmpada"],
    ["Quarto", "Trocar 1 lâmpada que não está funcionando", "1 lâmpada"],
    ["Banheiro", "Lâmpada com mau contato: ver o bocal / interruptor", ""]
];

export function listaInicial() {
    var t = Date.UTC(2026, 10, 28, 15, 0, 0);
    return LISTA_INICIAL.map(function (l, i) {
        return { id: "ini" + (i + 1), local: l[0], oque: l[1], comprar: l[2], obs: "", urgente: false, feito: false, feitoEm: 0, quem: "", criadoEm: t + i };
    });
}

/* Serviços que o Farley pediu para o Claude anotar depois que a página já estava no ar.
   Cada um entra uma vez só (a lista de já aplicados fica em manutencao:ajustes), então
   se o Farley apagar ou mudar, não volta.
     novo: serviço a acrescentar
     muda: { id, oque } troca o texto de um serviço da lista inicial, se ele ainda existir e não estiver feito */
var AJUSTES = [
    { id: "aj1-garagem", novo: ["Garagem", "Trocar a lâmpada da garagem", "1 lâmpada"] },
    { id: "aj2-bocal-banheiro", muda: { id: "ini12", oque: "Lâmpada com mau contato: trocar o bocal (ponto do bocal)", comprar: "1 bocal" },
      novo: ["Banheiro", "Trocar o bocal da lâmpada (ponto do bocal)", "1 bocal"] }
];
var CHAVE_AJUSTES = "manutencao:ajustes";

function aplicarAjustes(lista, feitos) {
    var mudou = false;
    AJUSTES.forEach(function (a, i) {
        if (feitos.indexOf(a.id) >= 0) return;
        feitos.push(a.id); mudou = true;
        var alvo = a.muda && lista.find(function (x) { return x.id === a.muda.id && !x.feito; });
        if (alvo) { alvo.oque = a.muda.oque; if (!alvo.comprar) alvo.comprar = a.muda.comprar || ""; return; }
        if (a.novo) lista.push({ id: a.id.replace(/[^a-z0-9]/g, ""), local: a.novo[0], oque: a.novo[1], comprar: a.novo[2] || "", obs: "", urgente: false, feito: false, feitoEm: 0, quem: "", criadoEm: Date.UTC(2026, 10, 30, 18, 0, 0) + i });
    });
    return mudou;
}

export async function lerLista(env) {
    var t = await env.DADOS.get(CHAVE_LISTA), lista;
    if (t === null) lista = listaInicial();
    else { try { lista = JSON.parse(t); if (!Array.isArray(lista)) lista = []; } catch (e) { lista = []; } }
    var feitos = [];
    try { feitos = JSON.parse((await env.DADOS.get(CHAVE_AJUSTES)) || "[]"); if (!Array.isArray(feitos)) feitos = []; } catch (e) { feitos = []; }
    if (aplicarAjustes(lista, feitos)) {
        await gravarLista(env, lista);
        await env.DADOS.put(CHAVE_AJUSTES, JSON.stringify(feitos));
    }
    return lista;
}

export async function gravarLista(env, lista) {
    await env.DADOS.put(CHAVE_LISTA, JSON.stringify(lista.slice(0, MAX_ITENS)));
}

function texto(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }

function limparProf(p) {
    if (!p || typeof p !== "object") return null;
    var nome = texto(p.nome, 60);
    if (!nome) return null;
    return { nome: nome, area: texto(p.area, 60), tel: String(p.tel == null ? "" : p.tel).replace(/\D/g, "").slice(0, 15) };
}

/* Só os campos que a pessoa escreve, já limpos */
export function limparItem(it) {
    return {
        local: texto(it.local, 60) || "Outros",
        oque: texto(it.oque, 300),
        comprar: texto(it.comprar, 200),
        obs: String(it.obs == null ? "" : it.obs).trim().slice(0, 1000),
        urgente: !!it.urgente,
        prof: limparProf(it.prof)
    };
}

/* ---------- Compras para a casa ---------- */
export var CHAVE_COMPRAS = "manutencao:compras";
export var MAX_LINKS = 8;

function limparUrl(u) {
    u = String(u == null ? "" : u).trim().slice(0, 800);
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try { var x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.indexOf(".") > 0 ? x.href : ""; } catch (e) { return ""; }
}

export function limparCompra(it) {
    var links = (Array.isArray(it.links) ? it.links : []).map(function (l) {
        return { url: limparUrl(l && l.url), preco: texto(l && l.preco, 30) };
    }).filter(function (l) { return l.url; }).slice(0, MAX_LINKS);
    return {
        nome: texto(it.nome, 200),
        qtd: texto(it.qtd, 40),
        local: texto(it.local, 60) || "Casa",
        links: links,
        alvo: texto(it.alvo, 30),
        obs: String(it.obs == null ? "" : it.obs).trim().slice(0, 1000),
        urgente: !!it.urgente
    };
}

function compraDaTarefa(t) {
    return {
        id: "c" + String(t.id).slice(0, 38), tarefaId: t.id, nome: t.comprar, qtd: "", local: t.local || "Casa",
        links: [], alvo: "", obs: "", urgente: !!t.urgente, comprado: false, compradoEm: 0, quem: "",
        criadoPor: t.criadoPor || "admin", autor: t.autor || "", criadoEm: Date.now()
    };
}

/* Se a lista de compras ainda não existe, começa com o "Precisa comprar?" das tarefas que faltam fazer */
export async function lerCompras(env, tarefas) {
    var t = await env.DADOS.get(CHAVE_COMPRAS);
    if (t === null) {
        var c = (tarefas || []).filter(function (x) { return !x.feito && x.comprar; }).map(compraDaTarefa);
        await gravarCompras(env, c);
        return c;
    }
    try { var l = JSON.parse(t); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

export async function gravarCompras(env, compras) {
    await env.DADOS.put(CHAVE_COMPRAS, JSON.stringify(compras.slice(0, MAX_ITENS)));
}

/* Mantém o item de compra ligado a uma tarefa igual ao "Precisa comprar?" dela.
   apagada = a tarefa foi apagada. Item já comprado não é mexido. Devolve true se mudou. */
export function sincronizarCompra(tarefa, compras, apagada) {
    var pos = compras.findIndex(function (c) { return c.tarefaId === tarefa.id; });
    var c = pos >= 0 ? compras[pos] : null;
    if (c && c.comprado) return false;
    if (apagada || !tarefa.comprar) {
        if (c) { compras.splice(pos, 1); return true; }
        return false;
    }
    if (!c) { compras.push(compraDaTarefa(tarefa)); return true; }
    if (c.nome === tarefa.comprar && c.local === tarefa.local) return false;
    c.nome = tarefa.comprar; c.local = tarefa.local || c.local;
    return true;
}

export function novoId() {
    var b = crypto.getRandomValues(new Uint8Array(8));
    return Date.now().toString(36) + Array.prototype.map.call(b, function (x) { return (x % 36).toString(36); }).join("");
}
