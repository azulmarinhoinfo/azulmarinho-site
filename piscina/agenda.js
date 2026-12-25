/* =========================================================
   Agenda da piscina — a rotina da semana (Farley, 25/dez/2026).
   Usada pela página (/piscina/: Hoje, Painel, Rotina e Calendário), pela agenda do site,
   pelo cronograma dos eventos, pelo aviso no celular (functions/api/piscina/lembrete.js)
   e pelo Calendário do iPhone. Mudou a rotina? Mude aqui.
   Piscina pronta para uso de sexta à noite a domingo:
     Sexta   = o "geral", antes de usar (pré-uso) + conferir os produtos e o estoque
     Sábado  = manter a água boa durante o uso
     Domingo = limpeza depois do uso (pós-uso), choque e clarificante
     Quarta  = só conferir com a fita e ajustar produto se precisar
   As semanas se alternam: Semana 1 (com algicida de manutenção, na quarta) e Semana 2
   (sem), contadas a partir do domingo que começa a Semana 1.
   hora: horário de Brasília em que a tarefa começa (aviso no celular e
   Calendário da Apple); minutos: duração prevista.
   Os textos de "como fazer" de cada passo ficam em piscina/como.js (mesmo texto do passo).
   ========================================================= */

export var DIAS = {
    5: { nome: "Sexta, antes de usar", curto: "Geral antes de usar", hora: "18:30", minutos: 150, tarefas: [
        "Conferir os produtos e o estoque (anotar o que está acabando)",
        "Limpar o cesto do pré-filtro",
        "Escovar paredes, degraus e fundo",
        "Aspirar o fundo",
        "LAVAR o filtro, depois FILTRAR AO ESGOTO e voltar para FILTRAR",
        "Completar a água até o nível de sempre",
        "Medir com a fita: cloro, pH e alcalinidade",
        "Corrigir: alcalinidade, depois pH, depois cloro",
        "Tirar o flutuador com a pastilha antes de entrar",
        "Por último, limpa borda na linha da água"
    ] },
    6: { nome: "Sábado de manhã", curto: "Manter para o uso", hora: "09:00", minutos: 40, tarefas: [
        "Peneirar as folhas e o que boia",
        "Limpar o cesto do pré-filtro",
        "Medir com a fita: cloro e pH",
        "Corrigir se precisar e esperar antes de entrar",
        "Tirar o flutuador com a pastilha antes de entrar",
        "Por último, limpa borda na linha da água"
    ] },
    0: { nome: "Domingo à noite", curto: "Limpeza pós-uso e choque", hora: "20:00", minutos: 90, tarefas: [
        "Peneirar as folhas e o que boia",
        "Escovar paredes, degraus e fundo",
        "Tirar e escovar os eletrodos dos dois ionizadores",
        "Limpar o cesto do pré-filtro",
        "Medir com a fita: cloro, pH, alcalinidade e cobre",
        "Choque conforme o cloro",
        "Alcalinidade baixa: pH Certo (o pH fica para quarta)",
        "Por último, clarificante espalhado pela superfície",
        "Devolver o flutuador com a pastilha",
        "Filtro ligado 6 horas a partir de agora"
    ] },
    3: { nome: "Quarta à noite", curto: "Conferir com a fita", hora: "18:30", minutos: 30, tarefas: [
        "Medir com a fita: cloro, pH e alcalinidade",
        "Ajustar só o que estiver fora (pH, ou cloro abaixo de 1)",
        "Conferir a pastilha no flutuador e o ionizador solar"
    ] }
};

/* Passo extra da quarta: algicida de manutenção a cada 15 dias (Semana 1) */
export var PASSO_ALGICIDA = "Algicida de manutenção (65 ml), 30 min depois do pH";
export var PASSO_SEM_ALGICIDA = "Sem algicida nesta semana";

export var INICIO_PADRAO = "2026-11-01";

function diaUTC(iso) {
    var p = String(iso || "").split("-");
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}

/* 1 ou 2, contando semanas de domingo a sábado a partir do domingo de início */
export function semanaDe(iso, inicio) {
    var dias = Math.floor((diaUTC(iso) - diaUTC(inicio || INICIO_PADRAO)) / 86400000);
    var semanas = Math.floor(dias / 7);
    return ((semanas % 2) + 2) % 2 === 0 ? 1 : 2;
}

/* As tarefas daquele dia, ou null se for dia livre */
export function tarefasDoDia(iso, inicio) {
    var dow = new Date(diaUTC(iso)).getUTCDay();
    var d = DIAS[dow];
    if (!d) return null;
    var semana = semanaDe(iso, inicio);
    var tarefas = d.tarefas.slice();
    var curto = d.curto;
    if (dow === 3) {
        if (semana === 1) { tarefas.push(PASSO_ALGICIDA); curto += " + algicida"; }
        else tarefas.push(PASSO_SEM_ALGICIDA);
    }
    return { dia: dow, nome: d.nome, curto: curto, opcional: !!d.opcional, hora: d.hora, minutos: d.minutos, semana: semana, tarefas: tarefas };
}

/* Data de hoje em Brasília (sem horário de verão desde 2019) */
export function hojeBrasilia(agora) {
    var d = new Date((agora || Date.now()) - 3 * 3600000);
    return d.toISOString().slice(0, 10);
}

/* Momento (em ms, UTC) em que a tarefa do dia começa: hora de Brasília = UTC-3 */
export function inicioUTC(iso, hora) {
    var p = iso.split("-"), h = String(hora || "00:00").split(":");
    return Date.UTC(+p[0], +p[1] - 1, +p[2], +h[0] + 3, +h[1]);
}

/* Dia, horário e ✓ de uma tarefa da piscina depois do que foi mudado pela agenda (/agenda/, KV agenda:piscina).
   base = dia do plano; mud = { para, ini, feito, naoFez } daquele dia (ou nada). Usado pela agenda, pelo
   cronograma dos eventos (admin) e pelo acerto do servidor, para os três mostrarem sempre a mesma coisa. */
export function piscinaComMudanca(base, inicio, mud) {
    var x = tarefasDoDia(base, inicio);
    if (!x) return null;
    mud = mud && typeof mud === "object" ? mud : {};
    var dia = /^\d{4}-\d{2}-\d{2}$/.test(mud.para || "") ? mud.para : base;
    var ini = /^([01]\d|2[0-3]):[0-5]\d$/.test(mud.ini || "") ? mud.ini : (x.hora || "20:00");
    var h = ini.split(":"), m = Math.min(+h[0] * 60 + +h[1] + (x.minutos || 60), 1439);
    var fim = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(mud.fim || "") && mud.fim > ini) fim = mud.fim;     // fim escolhido na agenda ou no evento
    return { x: x, dia: dia, ini: ini, fim: fim, feito: !!mud.feito, naoFez: !!(mud.feito && mud.naoFez), passos: passosDoDia(x, mud), nota: String(mud.nota || "").trim().slice(0, 2000) };
}

/* Os passos daquele dia: os do plano, ou os que foram editados só para aquele dia (mud.passos, pelo evento ou pela agenda) */
export function passosDoDia(x, mud) {
    var l = mud && Array.isArray(mud.passos) ? mud.passos.map(function (s) { return String(s || "").trim().slice(0, 200); }).filter(Boolean) : null;
    return l && l.length ? l : (x && x.tarefas ? x.tarefas.slice() : []);
}
