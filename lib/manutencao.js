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

/* Só os campos que a pessoa escreve, já limpos */
export function limparItem(it) {
    return {
        local: texto(it.local, 60) || "Outros",
        oque: texto(it.oque, 300),
        comprar: texto(it.comprar, 200),
        obs: String(it.obs == null ? "" : it.obs).trim().slice(0, 1000),
        urgente: !!it.urgente
    };
}

export function novoId() {
    var b = crypto.getRandomValues(new Uint8Array(8));
    return Date.now().toString(36) + Array.prototype.map.call(b, function (x) { return (x % 36).toString(36); }).join("");
}
