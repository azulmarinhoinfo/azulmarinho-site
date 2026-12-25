/* =========================================================
   Como fazer cada passo da rotina da piscina (piscina/agenda.js).
   A chave é o texto do passo, igual ao da agenda.js. Passo sem texto aqui
   aparece sem o "como fazer". Usado pelas abas Hoje e Rotina da /piscina/.
   Só produtos Genco. Válvula Epex: FILTRAR, LAVAR, FILTRAR AO ESGOTO,
   ASPIRAR AO ESGOTO / DRENAR, RECIRCULAR e FECHAR.
   ========================================================= */

function pos(img, n, nome) {
    return '<a class="pos" href="/piscina/valvula-filtro-legenda.jpg" target="_blank" rel="noopener"><img src="/piscina/' + img + '" width="150" height="120" loading="lazy" alt="Posição ' + nome + ' na válvula"><span>Nº ' + n + ' na válvula<b>' + nome + '</b></span></a>';
}
var FILTRAR = pos("valvula-1-filtrar.jpg", 1, "FILTRAR");
var LAVAR = pos("valvula-2-lavar.jpg", 2, "LAVAR");
var ESGOTO = pos("valvula-3-filtrar-ao-esgoto.jpg", 3, "FILTRAR AO ESGOTO");
var ASPIRAR = pos("valvula-4-aspirar-ao-esgoto.jpg", 4, "ASPIRAR AO ESGOTO / DRENAR");

var MEDIR = '<ol><li>Molhar a fita a uns 30 cm abaixo da superfície, longe do retorno, e tirar logo.</li><li>Não sacudir. Esperar o tempo do frasco e comparar as cores com a escala do frasco, na luz do dia.</li><li>Anotar no 📓 Diário (dá para pôr foto da fita).</li></ol>' +
    '<p><b>Faixas:</b> cloro 1 a 3 · pH 7,2 a 7,6 · alcalinidade 100 a 120 (10 a 12 gotas no kit) · cobre 0,3 a 0,5.</p><p>Fita vencida ou úmida não serve. Guardar bem fechada.</p>';

var BORDA = '<p>Esponja macia com limpa borda na faixa da linha da água, a volta toda. Nada abrasivo, para não riscar a fibra. É sempre a última coisa antes de entrar.</p>';
var FLUT_TIRAR = '<p>Tirar o flutuador com a pastilha de cloro da água e deixar num balde só dele, à sombra. Ninguém entra com ele na piscina. Devolver quando acabar o uso do dia.</p>';
var PRE = '<ol><li>Desligar a bomba.</li><li>Fechar os registros de aspiração, abrir a tampa transparente e tirar o cesto.</li><li>Lavar o cesto com mangueira e recolocar.</li><li>Encher o pré-filtro de água, fechar bem a tampa e abrir os registros.</li><li>Ligar a bomba. Ver se a água enche o visor sem bolhas.</li></ol><p class="how-warn">Nunca ligar a bomba com o pré-filtro vazio ou os registros fechados.</p>';
var ESCOVAR = '<p>Escova de cerdas macias (nunca de aço na fibra). Paredes, depois degraus, depois fundo, empurrando a sujeira para o ralo de fundo. Com o filtro ligado.</p>';
var PENEIRAR = '<p>Passar a peneira na superfície. A piscina não tem skimmer (coadeira), então a peneira é o que tira o que boia antes de afundar.</p>';

export var COMO = {
    /* ---------- Sexta ---------- */
    "Conferir os produtos e o estoque (anotar o que está acabando)":
        '<p>Abrir o armário e marcar no 📊 Painel › 📦 Produtos o que <b>tem</b>, está <b>acabando</b> ou <b>acabou</b>. Assim dá tempo de comprar antes do domingo.</p><p>Conferir também a validade das fitas e se as embalagens estão bem fechadas e secas.</p>',
    "Limpar o cesto do pré-filtro": PRE,
    "Escovar paredes, degraus e fundo": ESCOVAR,
    "Aspirar o fundo":
        '<ol><li>Desligar a bomba. Afundar a mangueira inteira até sair todo o ar e encaixar no bocal de aspiração.</li><li>Pouca sujeira: válvula em <b>FILTRAR</b>.</li><li>Muita sujeira ou flocos do clarificante de domingo: válvula em <b>ASPIRAR AO ESGOTO / DRENAR</b>, para a sujeira não voltar para a piscina (a água baixa: completar depois).</li><li>Ligar e passar o aspirador devagar, sem levantar a sujeira.</li></ol>' +
        '<p class="pos-row">' + FILTRAR + ASPIRAR + '</p><p class="how-warn">Nunca girar a válvula com a bomba ligada.</p>',
    "LAVAR o filtro, depois FILTRAR AO ESGOTO e voltar para FILTRAR":
        '<ol><li>Desligar a bomba. Válvula em <b>LAVAR</b>.</li><li>Ligar 2 a 3 minutos, até a água no visor sair limpa.</li><li>Desligar. Válvula em <b>FILTRAR AO ESGOTO</b> e ligar 30 segundos (assenta a areia).</li><li>Desligar. Válvula de volta em <b>FILTRAR</b> e ligar.</li></ol>' +
        '<p class="pos-row">' + LAVAR + ESGOTO + FILTRAR + '</p><p>Manômetro no vermelho no meio da semana? Fazer o LAVAR mesmo fora da sexta.</p><p class="how-warn">Nunca girar a válvula com a bomba ligada.</p>',
    "Completar a água até o nível de sempre":
        '<p>Abrir os registros amarelos do <b>POÇO</b> até a água ficar alguns centímetros acima dos bocais de retorno e de aspiração. Se baixar até os bocais, a bomba puxa ar e pode estragar.</p><p>Completar antes de medir: a água do poço muda o pH e pode trazer metal (água amarelada depois do cloro).</p>',
    "Medir com a fita: cloro, pH e alcalinidade": MEDIR,
    "Corrigir: alcalinidade, depois pH, depois cloro":
        '<ol><li><b>Alcalinidade abaixo de 100:</b> pH Certo (elevador de alcalinidade), 500 g para cada 10 que faltam. Nesse caso o pH fica para o sábado (24 h depois).</li><li><b>pH abaixo de 7,2:</b> pH+ (elevador de pH). <b>Acima de 7,6:</b> redutor de pH. Dose do rótulo, aos poucos, e medir de novo.</li><li><b>Cloro abaixo de 1:</b> 70 g de cloro granulado (Genclor) dissolvido no balde.</li></ol>' +
        '<p>Cada produto num balde, em lados diferentes, com uns 15 min entre um e outro e o filtro ligado. Só entrar com cloro em 3 ou menos e pH entre 7,2 e 7,6.</p>',
    "Tirar o flutuador com a pastilha antes de entrar": FLUT_TIRAR,
    "Por último, limpa borda na linha da água": BORDA,

    /* ---------- Sábado ---------- */
    "Peneirar as folhas e o que boia": PENEIRAR,
    "Medir com a fita: cloro e pH": MEDIR,
    "Corrigir se precisar e esperar antes de entrar":
        '<p><b>pH fora de 7,2 a 7,6:</b> pH+ ou redutor de pH. <b>Cloro abaixo de 1:</b> 70 g de cloro granulado (Genclor), 15 min depois do pH.</p><p>Com produto, filtro ligado e esperar pelo menos 1 hora para entrar. Só entrar com cloro em 3 ou menos.</p>',

    /* ---------- Domingo ---------- */
    "Tirar e escovar os eletrodos dos dois ionizadores":
        '<ol><li><b>Solar:</b> tirar da água, desrosquear e escovar o eletrodo com a escova do refil até sair a crosta. Enxaguar e voltar para a água.</li><li><b>Tubulação</b> (no cano, depois do filtro): desligar a bomba, abrir, escovar o eletrodo, fechar bem e religar.</li></ol><p>Com cobre acima de 0,5, deixar o solar fora da água até o domingo seguinte.</p>',
    "Medir com a fita: cloro, pH, alcalinidade e cobre": MEDIR,
    "Choque conforme o cloro":
        '<ul><li><b>2 ou mais, água cristalina:</b> sem choque.</li><li><b>1:</b> choque leve, 300 g de cloro granulado (Genclor).</li><li><b>0,5 ou menos, água turva, esverdeada ou depois de chuva:</b> 400 g.</li></ul>' +
        '<p>Dissolver no balde e jogar só a parte dissolvida (grânulo no fundo mancha a fibra). Esperar 15 min antes do próximo produto. Água esverdeada que não melhora: algicida de choque (dose do rótulo) no dia seguinte, 12 h depois do cloro.</p>',
    "Alcalinidade baixa: pH Certo (o pH fica para quarta)":
        '<p>Só se a alcalinidade deu abaixo de 100 (10 gotas): pH Certo, 500 g para cada 10 que faltam. Dissolver no balde (pode dividir em 2 ou 3) e espalhar.</p><p>Alcalinidade boa: corrigir o pH agora, se precisar (pH+ ou redutor de pH).</p>',
    "Por último, clarificante espalhado pela superfície":
        '<p>Água limpa: <b>40 ml</b>. Turva: <b>80 ml</b>. Agitar a garrafa, medir e espalhar num filete fino andando em volta da piscina. Os flocos descem e saem no aspirar da sexta.</p><p>Não usar sulfato de alumínio: deixa a água turva por dias.</p>',
    "Devolver o flutuador com a pastilha":
        '<p>1 pastilha Genclor T-200 no flutuador. Trocar quando acabar. Balde da pastilha só para ela (nunca misturar com o cloro granulado concentrado).</p>',
    "Filtro ligado 6 horas a partir de agora":
        '<p>O choque e o clarificante precisam de filtro longo: 6 horas seguidas. Conferir na automação do filtro (⚙️ Ajustes).</p>',

    /* ---------- Quarta ---------- */
    "Ajustar só o que estiver fora (pH, ou cloro abaixo de 1)":
        '<p><b>pH fora de 7,2 a 7,6:</b> pH+ ou redutor de pH (se pôs pH Certo no domingo, já passaram as 24 h). <b>Cloro abaixo de 1:</b> 70 g de cloro granulado (Genclor) dissolvido no balde.</p><p>Tudo na faixa: não colocar nada.</p>',
    "Conferir a pastilha no flutuador e o ionizador solar":
        '<p>Pastilha no fim? Trocar. Ionizador solar boiando e com a placa limpa. Folhas na água: peneirar.</p>',
    "Algicida de manutenção (65 ml), 30 min depois do pH":
        '<p>A cada 15 dias, em dose menor por causa dos dois ionizadores. Só se o cobre de domingo deu abaixo de 0,3.</p><p>Diluir no balde e espalhar com o pH entre 7,2 e 7,6. <b>Se colocou cloro granulado hoje, deixar o algicida para amanhã</b> (12 horas entre um e outro).</p>'
};

/* Texto de "como fazer" de um passo (ou "" se não tiver) */
export function comoFazer(passo) {
    return COMO[String(passo || "")] || "";
}
