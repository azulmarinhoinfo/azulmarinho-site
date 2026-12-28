/* =========================================================
   📲 WhatsApp automático dos eventos (Farley, 23/dez/2026)
   As mensagens que o painel /admin/ já monta (convite, pedido de confirmação,
   lembrete e agradecimento) saem sozinhas por um número de WhatsApp próprio,
   pelo n8n + Evolution API na VPS. O site só guarda a fila e diz o que mandar;
   quem manda é o n8n (nenhum endereço da VPS fica neste repositório, que é público).

   Como funciona:
   1. O painel (admin/index.html, bloco "WhatsApp automático") monta os textos de cada
      convidado e grava a fila: POST /api/admin/zap { acao: "fila" }  → KV "zap:fila".
      Cada item tem a hora de sair (a da tarefa do evento: Enviar o convite,
      Confirmar presenças, Lembrete, Agradecer) e até quando ainda vale.
   2. O n8n chama POST /api/zap/proximo a cada 10 minutos (cabeçalho x-zap-chave).
      O site confere de novo cada pessoa (já recebeu? respondeu pelo link?) e devolve
      no máximo "porVez" mensagens.
   3. O n8n manda cada uma pela Evolution, com uma pausa entre elas, e avisa
      POST /api/zap/feito { id, ok, erro } → KV "zap:estado" (marcas e registro).
   4. Ao abrir, o painel marca os convidados (Convidado, pedido, lembrado, agradecido).

   Modos (KV "zap:config"):
     desligado  nada sai (começa assim)
     teste      tudo vai só para o número de teste do Farley, com "TESTE" no começo
     ligado     vai para os convidados
   ========================================================= */

export var CHAVE_CONFIG = "zap:config";
export var CHAVE_FILA = "zap:fila";
export var CHAVE_ESTADO = "zap:estado";
export var CHAVE_EXEMPLO = "zap:exemplo";      // textos de exemplo (convidado de mentira) para o botão de teste
/* "tarefa" (Farley, 27/dez/2026): tarefa do evento com 🤖 Bob em "Quem faz" e "📲 Mandar para os convidados":
   o Bob manda o texto escrito na tarefa, uma vez para cada convidado (marca "tarefa:<id da tarefa>"). O item leva tid e so ("conf" = só confirmados). */
/* "festa" (28/dez/2026): mensagem do dia da festa, só para os confirmados, uma vez (marca "festa") */
export var MODOS = ["convite", "cobrar", "lembrete", "agradecer", "tarefa", "festa"];
export var NOME_MODO = { convite: "Convite", cobrar: "Pedido de confirmação", lembrete: "Lembrete", agradecer: "Agradecimento", tarefa: "Mensagem de tarefa", festa: "Mensagem do dia da festa" };

export async function lerJSON(kv, chave, padrao) {
    var t = await kv.get(chave);
    if (!t) return padrao;
    try { return JSON.parse(t); } catch (e) { return padrao; }
}

export function configPadrao(c) {
    c = c && typeof c === "object" ? c : {};
    var tipos = c.tipos && typeof c.tipos === "object" ? c.tipos : {};
    var t = {};
    MODOS.forEach(function (m) { t[m] = tipos[m] !== false; });
    var hora = function (h, p) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(h || "") ? h : p; };
    return {
        modo: c.modo === "teste" || c.modo === "ligado" ? c.modo : "desligado",
        numeroTeste: numero(c.numeroTeste),
        /* 🎉 Sexta-feira manda à noite, quando os amigos estão em casa (Farley, 24/dez/2026): 18h às 20h30, todos os dias.
           Configuração gravada antes disso (8h às 20h30) passa a valer o horário novo; depois o Farley muda na página. */
        de: c.horarioV === 2 ? hora(c.de, "18:00") : "18:00",
        ate: c.horarioV === 2 ? hora(c.ate, "20:30") : "20:30",
        horarioV: 2,
        porVez: Math.max(1, Math.min(10, parseInt(c.porVez, 10) || 4)),
        tipos: t,
        chave: typeof c.chave === "string" ? c.chave : ""
    };
}

/* Mesmo jeito do painel: só os números; com 11 ou menos, põe o 55 do Brasil */
export function numero(w) {
    var d = String(w || "").replace(/\D/g, "");
    if (!d) return "";
    return d.length <= 11 ? "55" + d : d;
}

/* Hora de Brasília (sem horário de verão desde 2019): "AAAA-MM-DDTHH:MM" */
export function agoraBR() {
    return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 16);
}

/* Confere a chave do n8n sem vazar tempo */
export function chaveConfere(dada, certa) {
    dada = String(dada || ""); certa = String(certa || "");
    if (!certa || certa.length < 24 || dada.length !== certa.length) return false;
    var dif = 0;
    for (var i = 0; i < certa.length; i++) dif |= dada.charCodeAt(i) ^ certa.charCodeAt(i);
    return dif === 0;
}

export function novaChave() {
    var b = new Uint8Array(24);
    crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
}

export function estadoPadrao(e) {
    e = e && typeof e === "object" ? e : {};
    return {
        marcas: e.marcas && typeof e.marcas === "object" ? e.marcas : {},     // { evento: { código: { "convite": quando, "lembrete:2026-12-26": quando, ... } } }
        teste: e.teste && typeof e.teste === "object" ? e.teste : {},         // { id: quando } (o que já foi no teste)
        falhas: e.falhas && typeof e.falhas === "object" ? e.falhas : {},     // { id: tentativas }
        extra: Array.isArray(e.extra) ? e.extra : [],                         // exemplos pedidos na página (só para o número de teste)
        log: Array.isArray(e.log) ? e.log : []
    };
}

/* id de um item: evento|código|modo|dia */
export function idItem(ev, it) { return [ev, it.c, it.modo, it.dia || ""].concat(it.tid ? [it.tid] : []).join("|"); }
/* No modo teste: um exemplo por evento, tipo e dia */
export function chaveTeste(ev, it) { return [ev, it.modo, it.dia || ""].concat(it.tid ? [it.tid] : []).join("|"); }
export function chaveMarca(modo, dia, tid) { return modo === "lembrete" ? "lembrete:" + (dia || "") : modo === "tarefa" ? "tarefa:" + (tid || "") : modo; }
export var MAX_FALHAS = 3;
/* ⏰ Até que horas a tarefa com o Bob continua mandando no mesmo dia (Farley, 28/dez/2026: "pode mandar no mesmo dia,
   a menos que não ultrapasse as 22 horas... que eu possa mudar manual, em algum caso excepcional"). Padrão 22:00;
   cada evento pode ter o seu (ev.bobAte → item "lim"). Começa em hd (início da tarefa); o que não couber até o limite
   continua no dia seguinte a partir de hd, enquanto o item valer (ate). */
export var LIMITE_BOB = "22:00";
export function limiteBob(it) {
    var l = /^([01]\d|2[0-3]):[0-5]\d$/.test(it && it.lim || "") ? it.lim : LIMITE_BOB;
    return it && it.ha && it.ha > l ? it.ha : l;
}
