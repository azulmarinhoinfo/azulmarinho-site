/* =========================================================
   📥 PEDIDOS DE ATENDIMENTO DA IA + 💲 SERVIÇOS E PREÇOS + 🚚 TAXAS DE ENTREGA (Farley, 24/dez/2026)

   "A IA atende 24 horas... os atendimentos são agendados, a ia colhe as informações... vc pode me ajudar no site
    com as resposta do cliente e ja me trazer horarios que eu estou disponivel para atender esse cliente mais nunca
    fala com ele os meus horario, isso eu falo... eu clico nela e ja prenche na variavel da mensagem e ja envio."
   "coloca uma lista de serviços na minha página... com preços, eu defino os preços, você busca esses preços e passa para o cliente."

   Quem fala com o cliente é a IA (n8n + Evolution na VPS). O site só:
     1. RECEBE o pedido que a IA colheu   POST /api/ia/pedido      (cabeçalho x-ia-chave)
     2. MOSTRA os pedidos ao Farley        /whatsapp/ (💬 Central do WhatsApp, só o administrador) e /api/pedidos
        com os horários livres DELE (calculados aqui, a partir da agenda do site) e a mensagem pronta.
        A IA nunca recebe os horários: nenhuma rota com a chave devolve agenda.
     3. ENTREGA à IA os serviços com preço GET /api/ia/servicos   (cabeçalho x-ia-chave) — só os que o Farley preencheu o preço.

   KV "DADOS":
     pedidos:lista    [ pedido ]  (mais novos primeiro; no máximo MAX_PED; arquivados antigos saem primeiro)
       pedido = { id, em, origem:"ia"|"manual", ext?, seg, nome, tel, servico, tipo:"casa"|"empresa", end, bairro, cidade,
                  dias (texto do cliente), wd:[0-6], datas:["AAAA-MM-DD"], turno:"manha"|"tarde"|"noite"|"",
                  obs, status:"novo"|"respondido"|"agendado"|"arquivado", cliId?, ag?:{dia, ini}, msg?, mudou }
     pedidos:config   { chave, modelo, custoKm, minimo, taxas:{ <id da região>: número|null }, extras:[{id,nome,v}], dur }
     servicos:precos  { <seg>: [ { id, n, p (número|null), obs } ] }
   ========================================================= */

export var CH_PED = "pedidos:lista";
export var CH_PCFG = "pedidos:config";
export var CH_SERV = "servicos:precos";
export var MAX_PED = 600;
export var ID_OK = /^[a-z0-9]{3,40}$/;
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;

/* 🏢 Empresas que recebem pedidos (id = o do segmento em assets/js/segmentos.js) */
export var SEGS = {
    informatica: { nome: "Azul Marinho Informática", curto: "Informática", ic: "💻", grupo: "Informática" },
    seguranca: { nome: "Azul Marinho Vigia", curto: "Vigia", ic: "🛡️", grupo: "Segurança" },
    automacao: { nome: "Azul Marinho Volt", curto: "Volt", ic: "⚡", grupo: "Automação" },
    sports: { nome: "Azul Marinho Sports", curto: "Sports", ic: "👕", grupo: "Sports" },
    assinaturas: { nome: "Azul Marinho Assinaturas", curto: "Assinaturas", ic: "📺", grupo: "Assinaturas" }
    /* 🎉 Eventos saiu (Farley, 24/dez/2026): "Eventos não é uma venda, é um evento que eu organizo com meus amigos" */
};
export var SEG_IDS = Object.keys(SEGS);
/* A IA pode mandar o nome do jeito que o cliente falou */
var APELIDOS = { informatica: "informatica", computador: "informatica", ti: "informatica", vigia: "seguranca", seguranca: "seguranca", cameras: "seguranca", camera: "seguranca",
    volt: "automacao", eletrica: "automacao", automacao: "automacao", eletricista: "automacao", sports: "sports", esporte: "sports", esportes: "sports", camisas: "sports", camisa: "sports",
    assinaturas: "assinaturas", assinatura: "assinaturas", iptv: "assinaturas" };
export function normal(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
export function segDe(v) {
    var n = normal(v).replace(/^azul marinho\s*/, "").replace(/[^a-z ]/g, " ").trim();
    if (SEGS[n]) return n;
    var p = n.split(/\s+/);
    for (var i = 0; i < p.length; i++) if (APELIDOS[p[i]]) return APELIDOS[p[i]];
    return "informatica";
}

/* 🚚 Regiões do Vale do Aço. lat/lon = centro aproximado da cidade (dado público), só para a SUGESTÃO por distância.
   Os valores das taxas ficam em branco até o Farley preencher (pedidos:config.taxas). */
export var REGIOES = [
    /* Ipatinga é grande (Farley, 24/dez/2026): regiões com valor próprio; bairro que não estiver aqui usa "Ipatinga" */
    { id: "ipa-centro", nome: "Ipatinga - Centro", cidade: "Ipatinga", bairro: "Centro" },
    { id: "ipa-nobre", nome: "Ipatinga - Cidade Nobre", cidade: "Ipatinga", bairro: "Cidade Nobre" },
    { id: "ipa-bomretiro", nome: "Ipatinga - Bom Retiro", cidade: "Ipatinga", bairro: "Bom Retiro" },
    { id: "ipa-canaa", nome: "Ipatinga - Canaã", cidade: "Ipatinga", bairro: "Canaã" },
    { id: "ipa-veneza", nome: "Ipatinga - Veneza", cidade: "Ipatinga", bairro: "Veneza" },
    { id: "ipa-bethania", nome: "Ipatinga - Bethânia", cidade: "Ipatinga", bairro: "Bethânia" },
    { id: "ipa-horto", nome: "Ipatinga - Horto", cidade: "Ipatinga", bairro: "Horto" },
    { id: "ipa-iguacu", nome: "Ipatinga - Iguaçu", cidade: "Ipatinga", bairro: "Iguaçu" },
    { id: "ipatinga", nome: "Ipatinga", lat: -19.4683, lon: -42.5367 },
    { id: "santana", nome: "Santana do Paraíso", lat: -19.3664, lon: -42.5694 },
    { id: "fabriciano", nome: "Coronel Fabriciano", lat: -19.5186, lon: -42.6289, alt: ["fabriciano"] },
    { id: "timoteo", nome: "Timóteo", lat: -19.5811, lon: -42.6442 },
    { id: "ipaba", nome: "Ipaba", lat: -19.4158, lon: -42.4139 },
    { id: "belooriente", nome: "Belo Oriente", lat: -19.2197, lon: -42.4844 },
    { id: "jaguaracu", nome: "Jaguaraçu", lat: -19.6469, lon: -42.7497 },
    { id: "marlieria", nome: "Marliéria", lat: -19.7092, lon: -42.7333 },
    { id: "antoniodias", nome: "Antônio Dias", lat: -19.6522, lon: -42.8722 },
    { id: "mesquita", nome: "Mesquita", lat: -19.2236, lon: -42.6072 },
    { id: "iapu", nome: "Iapu", lat: -19.4378, lon: -42.2147 },
    { id: "naque", nome: "Naque", lat: -19.2292, lon: -42.3311 }
];
/* Região do endereço: cidade escrita pela IA (ou dentro do endereço); regiões extras do Farley primeiro (ex.: "Ipatinga - Cidade Nobre") */
export function regiaoDe(cfg, cidade, end, bairro) {
    var tudo = normal([cidade, bairro, end].join(" "));
    var extras = (cfg && cfg.extras) || [];
    for (var i = 0; i < extras.length; i++) {
        var pe = normal(extras[i].nome).split(/\s*[-–,]\s*/).filter(Boolean);
        if (pe.length && pe.every(function (x) { return tudo.indexOf(x) >= 0; })) return { id: extras[i].id, nome: extras[i].nome, v: taxaDe(cfg, extras[i].id, false, extras[i].v), vm: taxaDe(cfg, extras[i].id, true, extras[i].vm) };
    }
    /* 🏠 O bairro do Farley: taxa mínima */
    if (cfg && cfg.meuBairro && normal(bairro || end) && normal([bairro, end].join(" ")).indexOf(normal(cfg.meuBairro)) >= 0
        && (!cfg.minhaCidade || tudo.indexOf(normal(cfg.minhaCidade)) >= 0)) return { id: "meubairro", nome: cfg.meuBairro + " (seu bairro)", v: cfg.minimo, vm: cfg.minimo };
    var c = normal(cidade) ? normal(cidade) : tudo;
    for (var j = 0; j < REGIOES.length; j++) {
        var r = REGIOES[j], nomes = [normal(r.nome)].concat(r.alt || []);
        if (r.bairro) {
            if (c.indexOf(normal(r.cidade)) >= 0 && normal([bairro, end].join(" ")).indexOf(normal(r.bairro)) >= 0) return { id: r.id, nome: r.nome, v: taxaDe(cfg, r.id, false, cfg.taxas ? cfg.taxas[r.id] : null), vm: taxaDe(cfg, r.id, true, cfg.taxasMoto ? cfg.taxasMoto[r.id] : null) };
            continue;
        }
        if (nomes.some(function (n) { return c.indexOf(n) >= 0; })) return { id: r.id, nome: r.nome, v: taxaDe(cfg, r.id, false, cfg.taxas ? cfg.taxas[r.id] : null), vm: taxaDe(cfg, r.id, true, cfg.taxasMoto ? cfg.taxasMoto[r.id] : null) };
    }
    return null;
}
export function km(a, b) {
    if (!a || !b || a.lat == null || b.lat == null) return null;
    var R = 6371, rad = Math.PI / 180, dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
}

function txt(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max); }
function linha(v, max) { return txt(v, max).replace(/\s+/g, " "); }
function num(v) {
    if (v === "" || v == null) return null;
    var n = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    return isFinite(n) && n >= 0 && n < 1e7 ? Math.round(n * 100) / 100 : null;
}
export function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function agoraISO() { return new Date().toISOString(); }
export function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
export function maisDias(s, n) { var d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function diaSemana(s) { return new Date(s + "T12:00:00Z").getUTCDay(); }

/* "segunda e quarta de manhã", "dia 28/12", "qualquer dia", "fim de semana" → { wd, datas, turno } */
var DIAS_N = [["domingo", 0], ["segunda", 1], ["terca", 2], ["quarta", 3], ["quinta", 4], ["sexta", 5], ["sabado", 6]];
export function lerDias(texto, turno, hoje) {
    var t = normal(Array.isArray(texto) ? texto.join(", ") : texto), wd = [], datas = [];
    function poe(d) { if (wd.indexOf(d) < 0) wd.push(d); }
    DIAS_N.forEach(function (x) { if (t.indexOf(x[0]) >= 0 || new RegExp("\\b" + x[0].slice(0, 3) + "\\b").test(t)) poe(x[1]); });
    if (/dias? ute|semana toda|durante a semana|dia de semana|seg(unda)? a sex/.test(t)) [1, 2, 3, 4, 5].forEach(poe);
    if (/fim de semana|final de semana/.test(t)) [0, 6].forEach(poe);
    hoje = hoje || hojeBR();
    if (/\bhoje\b/.test(t)) datas.push(hoje);
    if (/depois de amanha/.test(t)) datas.push(maisDias(hoje, 2));
    if (/amanha/.test(t.replace(/depois de amanha/g, ""))) datas.push(maisDias(hoje, 1));
    var re = /(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/g, m;
    while ((m = re.exec(t)) && datas.length < 10) {
        var a = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : hoje.slice(0, 4);
        var d = a + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
        if (!m[3] && d < hoje) d = (+a + 1) + d.slice(4);
        if (DIA_OK.test(d) && !isNaN(Date.parse(d + "T12:00:00Z"))) datas.push(d);
    }
    re = /\bdia (\d{1,2})\b(?!\s*\/)/g;
    while ((m = re.exec(t)) && datas.length < 10) {
        var dd = +m[1]; if (dd < 1 || dd > 31) continue;
        var x = hoje.slice(0, 8) + ("0" + dd).slice(-2); if (x < hoje) { var y = new Date(hoje.slice(0, 7) + "-15T12:00:00Z"); y.setUTCMonth(y.getUTCMonth() + 1); x = y.toISOString().slice(0, 8) + ("0" + dd).slice(-2); }
        if (!isNaN(Date.parse(x + "T12:00:00Z"))) datas.push(x);
    }
    var tu = normal(turno || "") + " " + t, tr = "";
    if (/manha/.test(tu)) tr = "manha"; else if (/tarde/.test(tu)) tr = "tarde"; else if (/noite/.test(tu)) tr = "noite";
    if (/manha/.test(tu) && /tarde/.test(tu)) tr = "";
    return { wd: wd.sort(), datas: datas.filter(function (d, i, a) { return a.indexOf(d) === i; }).sort(), turno: tr };
}

/* Pedido que chega da IA (ou feito à mão na página) */
export function limparPedido(p, antes) {
    p = p || {};
    var o = antes ? Object.assign({}, antes) : { id: novoId(), em: agoraISO(), origem: p.origem === "manual" ? "manual" : "ia", status: "novo" };
    o.seg = SEGS[p.seg] ? p.seg : segDe(p.seg || p.segmento || p.empresa);
    o.nome = linha(p.nome, 80);
    o.tel = String(p.tel || p.telefone || p.whatsapp || "").replace(/\D/g, "").slice(0, 15);
    o.servico = txt(p.servico, 400);
    o.tipo = /empresa|pj|comerc|loja|escrit/.test(normal(p.tipo)) ? "empresa" : "casa";
    o.empresa = linha(p.empresa_nome || p.nomeEmpresa || "", 80);
    o.end = linha(p.end || p.endereco, 200);
    o.bairro = linha(p.bairro, 80);
    o.cidade = linha(p.cidade, 60);
    o.dias = linha(Array.isArray(p.dias) ? p.dias.join(", ") : p.dias, 200);
    o.turno = linha(p.turno, 40);
    o.obs = txt(p.obs || p.observacoes, 2000);
    if (p.ext || p.id_externo) o.ext = linha(p.ext || p.id_externo, 80);
    if (p.cliId && ID_OK.test(p.cliId)) o.cliId = p.cliId;
    var ld = lerDias(o.dias, o.turno);
    o.wd = ld.wd; o.datas = ld.datas; o.turnoId = ld.turno;
    ["empresa", "end", "bairro", "cidade", "dias", "turno", "obs"].forEach(function (k) { if (!o[k]) delete o[k]; });
    o.mudou = agoraISO();
    return o;
}

export var STATUS_PED = ["novo", "respondido", "agendado", "arquivado"];

export var MODELO_PADRAO = "Olá, {nome}! Aqui é o Farley, da {empresa}. Sobre o seu pedido ({servico}): posso atender {data}, às {hora}. Fica bom para você?{taxa}";
export function limparConfig(c, antes) {
    c = c || {}; antes = antes || {};
    var o = { chave: antes.chave || "" };
    o.modelo = txt(c.modelo != null ? c.modelo : antes.modelo, 1500) || MODELO_PADRAO;
    o.custoKm = num(c.custoKm !== undefined ? c.custoKm : antes.custoKm);
    o.minimo = num(c.minimo !== undefined ? c.minimo : antes.minimo);
    o.custoMin = num(c.custoMin !== undefined ? c.custoMin : antes.custoMin);
    /* 🏍️ Moto (Farley, 24/dez/2026: "pode ser carro ou moto"): custos e taxas próprios; o caminho é o mesmo */
    o.custoKmMoto = num(c.custoKmMoto !== undefined ? c.custoKmMoto : antes.custoKmMoto);
    o.custoMinMoto = num(c.custoMinMoto !== undefined ? c.custoMinMoto : antes.custoMinMoto);
    var txm = c.taxasMoto || antes.taxasMoto || {};
    o.taxasMoto = {};
    REGIOES.forEach(function (r) { var v = num(txm[r.id]); if (v != null) o.taxasMoto[r.id] = v; });
    o.meuBairro = linha(c.meuBairro !== undefined ? c.meuBairro : antes.meuBairro, 60);
    o.minhaCidade = linha(c.minhaCidade !== undefined ? c.minhaCidade : antes.minhaCidade, 60);
    /* 🧮 Conta de cada região (ponto mais longe, de carro): { <id>: { km, min, em } } — só a distância e o tempo; o valor é refeito na página */
    var cc = c.calc !== undefined ? c.calc : antes.calc, ok = {};
    REGIOES.forEach(function (r) { ok[r.id] = 1; }); (o.extras || []).forEach(function (x) { ok[x.id] = 1; });
    o.dur = [30, 60, 90, 120, 180, 240].indexOf(+(c.dur || antes.dur)) >= 0 ? +(c.dur || antes.dur) : 60;
    var tx = c.taxas || antes.taxas || {};
    o.taxas = {};
    REGIOES.forEach(function (r) { var v = num(tx[r.id]); if (v != null) o.taxas[r.id] = v; });
    o.extras = (Array.isArray(c.extras) ? c.extras : antes.extras || []).slice(0, 40).map(function (x) {
        x = x || {}; var n = linha(x.nome, 60); if (!n) return null;
        return { id: ID_OK.test(x.id || "") ? x.id : novoId(), nome: n, v: num(x.v), vm: num(x.vm) };
    }).filter(Boolean);
    o.calc = {};
    (o.extras || []).forEach(function (x) { ok[x.id] = 1; });
    Object.keys(cc && typeof cc === "object" ? cc : {}).slice(0, 80).forEach(function (k) {
        var x = cc[k] || {}, k2 = num(x.km), m2 = num(x.min);
        if ((ok[k] || k === "meubairro") && k2 != null && m2 != null) o.calc[k] = { km: Math.round(k2 * 10) / 10, min: Math.round(m2), em: +x.em || Date.now() };
    });
    /* ⛽ Taxas que se atualizam sozinhas (Farley, 24/dez/2026): custo por km = gasolina ÷ consumo (km/l) + desgaste (R$/km);
       custo por minuto = valor da hora ÷ 60. Gasolina: a da ANP (gas, posta só pelo servidor, lib/gasolina.js) ou a digitada (gasManual).
       autoTaxas: a taxa de cada região com conta (calc) é refeita sozinha; fixos = regiões em que ele quer o valor dele. */
    function pega(k) { return c[k] !== undefined ? c[k] : antes[k]; }
    ["consumoCarro", "consumoMoto", "desgasteCarro", "desgasteMoto", "valorHora", "gasManual"].forEach(function (k) { o[k] = num(pega(k)); });
    if (o.consumoCarro === 0) o.consumoCarro = null; if (o.consumoMoto === 0) o.consumoMoto = null;
    o.autoTaxas = pega("autoTaxas") !== false;
    var fx = pega("fixos") || {}; o.fixos = {};
    Object.keys(fx).forEach(function (k) { if (fx[k] && (ok[k])) o.fixos[k] = 1; });
    if (antes.gas && antes.gas.v > 0) o.gas = antes.gas;   // só o servidor muda (gravarGas)
    if (antes.gasErro) o.gasErro = antes.gasErro;
    if (antes.gasTentou) o.gasTentou = antes.gasTentou;
    o.hist = Array.isArray(antes.hist) ? antes.hist.slice(-12) : [];
    o.v = antes.v || 0;
    return o;
}

/* Custos de agora: { gas, kmC, kmM, minC, minM } (sem consumo preenchido, vale o custo por km antigo) */
export function custosAtuais(cfg) {
    var gas = cfg.gasManual != null ? cfg.gasManual : cfg.gas && cfg.gas.v > 0 ? cfg.gas.v : null;
    function km(cons, desg, antigo) { return gas != null && cons > 0 ? gas / cons + (desg || 0) : antigo; }
    var minH = cfg.valorHora != null ? cfg.valorHora / 60 : null;
    return { gas: gas, kmC: km(cfg.consumoCarro, cfg.desgasteCarro, cfg.custoKm), kmM: km(cfg.consumoMoto, cfg.desgasteMoto, cfg.custoKmMoto),
        minC: minH != null ? minH : cfg.custoMin, minM: minH != null ? minH : cfg.custoMinMoto };
}
/* Taxa da conta (ida e volta), nunca menor que o mínimo, de 5 em 5 */
export function taxaConta(cfg, id, moto) {
    var k = cfg.calc && cfg.calc[id]; if (!k) return null;
    var c = custosAtuais(cfg), ck = moto ? c.kmM : c.kmC, cm = moto ? c.minM : c.minC;
    if (ck == null && cm == null) return null;
    var bruto = 2 * k.km * (ck || 0) + 2 * k.min * (cm || 0);
    return Math.ceil(Math.max(cfg.minimo || 0, bruto) / 5) * 5;
}
/* Valor que vale agora para uma região: o automático (conta) ou o que ele fixou */
export function taxaDe(cfg, id, moto, fixo) {
    if (cfg.autoTaxas !== false && !(cfg.fixos && cfg.fixos[id]) && cfg.calc && cfg.calc[id]) { var t = taxaConta(cfg, id, moto); if (t != null) return t; }
    return fixo == null ? null : fixo;
}
/* Primeira vez com o modelo novo: regiões com valor diferente da conta viram 📌 fixas (nada muda sozinho sem ele saber),
   e o custo por km/minuto que ele já tinha passa para desgaste e valor da hora. */
export function migrarTaxas(cfg) {
    if (cfg.v >= 2) return false;
    var fix = {};
    REGIOES.forEach(function (r) {
        [[cfg.taxas, false], [cfg.taxasMoto, true]].forEach(function (x) { var v = x[0] && x[0][r.id]; if (v != null && taxaConta(cfg, r.id, x[1]) !== v) fix[r.id] = 1; });
    });
    (cfg.extras || []).forEach(function (x) { if ((x.v != null && taxaConta(cfg, x.id, false) !== x.v) || (x.vm != null && taxaConta(cfg, x.id, true) !== x.vm)) fix[x.id] = 1; });
    cfg.fixos = Object.assign(fix, cfg.fixos || {});
    if (cfg.valorHora == null && cfg.custoMin != null) cfg.valorHora = Math.round(cfg.custoMin * 60 * 100) / 100;
    cfg.v = 2;
    return true;
}

/* 💲 Serviços comuns de cada empresa: exemplos SEM preço (o Farley põe o preço; sem preço a IA não fala valor) */
export var SERV_EXEMPLOS = {
    informatica: ["Formatação de computador ou notebook (com backup)", "Limpeza interna e troca de pasta térmica", "Instalação de programas", "Remoção de vírus", "Configuração de roteador / Wi-Fi", "Instalação de impressora", "Visita técnica (diagnóstico)", "Troca de SSD / upgrade de memória"],
    seguranca: ["Instalação de câmera (por câmera)", "Kit de câmeras instalado", "Manutenção de câmeras / DVR", "Configurar câmeras no celular", "Instalação de alarme", "Instalação de cerca elétrica", "Instalação de interfone / vídeo porteiro", "Visita técnica (orçamento)"],
    automacao: ["Instalação de tomada ou interruptor", "Instalação de chuveiro", "Troca de disjuntor / quadro de energia", "Instalação de luminária / ponto de luz", "Interruptor inteligente (Smart Life)", "Automação de portão", "Instalação de ventilador de teto", "Visita técnica (orçamento)"],
    sports: ["Camisa de time (torcedor)", "Camisa personalizada (nome e número)", "Uniforme de time (kit)", "Entrega"],
    assinaturas: ["Assinatura mensal", "Assinatura anual", "Tela extra"]
};
export function servicosPadrao() {
    var o = {};
    SEG_IDS.forEach(function (s) { o[s] = (SERV_EXEMPLOS[s] || []).map(function (n, i) { return { id: s.slice(0, 3) + i + "x", n: n, p: null, obs: "" }; }); });
    return o;
}
export function limparServicos(lista) {
    return (Array.isArray(lista) ? lista : []).slice(0, 80).map(function (x) {
        x = x || {}; var n = linha(x.n, 120); if (!n) return null;
        var o = { id: ID_OK.test(x.id || "") ? x.id : novoId(), n: n, p: num(x.p), obs: linha(x.obs, 160) };
        if (x.ia === false) o.ia = false;
        if (x.sug && o.p != null) o.sug = true;   // 💡 preço sugerido, aguardando o Farley aprovar (a IA não fala)
        return o;
    }).filter(Boolean);
}

export async function ler(env, k, padrao) {
    var t = await env.DADOS.get(k);
    if (!t) return padrao;
    try { var v = JSON.parse(t); return v == null ? padrao : v; } catch (e) { return padrao; }
}
export async function gravar(env, k, v) { await env.DADOS.put(k, JSON.stringify(v)); }
export async function lerPedidos(env) { var l = await ler(env, CH_PED, []); return Array.isArray(l) ? l : []; }
export async function gravarPedidos(env, l) {
    if (l.length > MAX_PED) {
        /* Sai primeiro o arquivado mais antigo; só depois o mais antigo de todos */
        var arq = l.map(function (p, i) { return p.status === "arquivado" ? i : -1; }).filter(function (i) { return i >= 0; }).reverse();
        while (l.length > MAX_PED && arq.length) l.splice(arq.shift(), 1);
        if (l.length > MAX_PED) l.length = MAX_PED;
    }
    await gravar(env, CH_PED, l);
}
export async function lerConfig(env) { return limparConfig({}, await ler(env, CH_PCFG, {})); }
export async function lerServicos(env) {
    var s = await ler(env, CH_SERV, null);
    if (!s || typeof s !== "object") return servicosPadrao();
    var p = servicosPadrao();
    SEG_IDS.forEach(function (k) { if (!Array.isArray(s[k])) s[k] = p[k]; });
    return s;
}

/* 💡 PREÇOS SUGERIDOS de Vigia e Volt (Farley, 24/dez/2026: "Vigia, Volt, eu não sei... coloca preços sugeridos, depois eu só avalio").
   Mão de obra, sem material, no começo das faixas da tabela de referência 2026 de eletricista da Engehall
   (engehall.com.br, PDF de 09/02/2026) e da Cronoshare (câmeras), por ser interior de MG.
   Entram UMA vez, só nos serviços que ainda estão sem preço, marcados 💡 sugerido: a IA não fala até ele tocar em ✓ Aprovar. */
export var SUGESTOES = {
    /* Informática (24/dez/2026, ele pediu também): Cronoshare (formatação com backup 100–150, remoção de vírus 80–100,
       atendimento a domicílio +50–150, hora técnica 40–150); os sem faixa própria são estimativa por 1 hora de trabalho */
    informatica: {
        "Formatação de computador ou notebook (com backup)": [120, "com backup e programas básicos"],
        "Limpeza interna e troca de pasta térmica": [80, "mão de obra, pasta inclusa"],
        "Instalação de programas": [50, "até 1 hora"],
        "Remoção de vírus": [80, "limpeza e proteção"],
        "Configuração de roteador / Wi-Fi": [80, "1 roteador"],
        "Instalação de impressora": [60, "1 computador"],
        "Visita técnica (diagnóstico)": [50, "descontado se fizer o serviço"],
        "Troca de SSD / upgrade de memória": [80, "mão de obra, sem a peça"]
    },
    seguranca: {
        "Instalação de câmera (por câmera)": [150, "mão de obra, sem a câmera"],
        "Kit de câmeras instalado": [500, "mão de obra de 4 câmeras, sem o kit"],
        "Manutenção de câmeras / DVR": [120, "por visita"],
        "Configurar câmeras no celular": [80, "por aparelho"],
        "Instalação de alarme": [900, "mão de obra, alarme residencial"],
        "Instalação de cerca elétrica": [70, "por metro, mão de obra"],
        "Instalação de interfone / vídeo porteiro": [170, "1 ponto, mão de obra"]
    },
    automacao: {
        "Instalação de tomada ou interruptor": [50, "por ponto, mão de obra"],
        "Instalação de chuveiro": [110, "mão de obra"],
        "Troca de disjuntor / quadro de energia": [70, "disjuntor; quadro sob orçamento"],
        "Instalação de luminária / ponto de luz": [90, "por ponto, mão de obra"],
        "Interruptor inteligente (Smart Life)": [150, "mão de obra, sem o interruptor"],
        "Automação de portão": [300, "portão deslizante; basculante sob orçamento"],
        "Instalação de ventilador de teto": [160, "mão de obra"]
    }
};
export function aplicarSugestoes(serv) {
    var mudou = false;
    serv._sug = serv._sug && typeof serv._sug === "object" ? serv._sug : {};
    Object.keys(SUGESTOES).forEach(function (seg) {
        if (serv._sug[seg]) return;
        (serv[seg] || []).forEach(function (x) {
            var s = SUGESTOES[seg][x.n];
            if (!s || x.p != null) return;
            x.p = s[0]; if (!x.obs) x.obs = s[1]; x.sug = true;
        });
        serv._sug[seg] = 1; mudou = true;
    });
    return mudou;
}

/* 📺 Assinaturas: os preços vêm das próprias Assinaturas do site (KV "assinaturas"), sem copiar nem mudar nada lá.
   Para cada assinatura ativa, no ano mais novo que tem pessoas: o valor que mais se repete por vaga
   (valor ÷ nº de e-mails/vagas da pessoa), separado em anual e mensal; quem tem desconto ou valor combinado não conta. */
export function precosAssinaturas(d) {
    if (!d || !Array.isArray(d.servicos) || !d.anos) return [];
    var anos = Object.keys(d.anos).filter(function (a) { return /^20\d\d$/.test(a); }).sort().reverse();
    var out = [];
    d.servicos.forEach(function (s) {
        if (!s || s.ativo === false || !s.id) return;
        var ano = anos.filter(function (a) { var x = d.anos[a] && d.anos[a][s.id]; return x && Array.isArray(x.membros) && x.membros.length; })[0];
        if (!ano) return;
        var grupos = { anual: {}, mensal: {} };
        d.anos[ano][s.id].membros.forEach(function (m) {
            if (!m || !(m.valor > 0) || m.desconto > 0 || m.acerto) return;
            var v = Math.round(m.valor / Math.max(1, m.emails || 1) * 100) / 100, g = grupos[m.cobranca === "mensal" ? "mensal" : "anual"];
            g[v] = (g[v] || 0) + 1;
        });
        ["anual", "mensal"].forEach(function (cob) {
            var g = grupos[cob], vs = Object.keys(g); if (!vs.length) return;
            vs.sort(function (a, b) { return g[b] - g[a] || b - a; });
            out.push({ id: "as-" + s.id + "-" + cob, n: s.nome + (cob === "mensal" ? " (mensal)" : " (anual)"), p: +vs[0], obs: cob === "mensal" ? "por vaga, por mês" : "por vaga, por ano", auto: true, ano: ano });
        });
    });
    return out;
}

/* 👕 Sports: os preços de venda ficam na loja (sports.azulmarinhoinfo.com.br/api/precos-loja, público, só o preço final).
   Lidos de lá, sem mudar nada na loja. */
export async function precosSports() {
    try {
        var r = await fetch("https://sports.azulmarinhoinfo.com.br/api/precos-loja", { cf: { cacheTtl: 300 } });
        if (!r.ok) return { erro: "a loja não respondeu (" + r.status + ")", itens: [] };
        var d = await r.json();
        if (!d || d.mostrar === false) return { erro: "os preços estão desligados no painel da loja", itens: [] };
        var it = [];
        (d.produtos || []).forEach(function (x, i) { if (x && x.nome && x.preco > 0) it.push({ id: "sp-p" + i, n: x.nome, p: Math.round(x.preco * 100) / 100, obs: "camisa/peça", auto: true }); });
        (d.adicionais || []).forEach(function (x, i) { if (x && x.nome && x.preco > 0) it.push({ id: "sp-a" + i, n: x.nome, p: Math.round(x.preco * 100) / 100, obs: "adicional", auto: true }); });
        return { itens: it };
    } catch (e) { return { erro: "a loja não respondeu", itens: [] }; }
}

/* Confere a chave da IA sem vazar tempo (igual à do WhatsApp dos eventos) */
export function chaveConfere(dada, certa) {
    dada = String(dada || ""); certa = String(certa || "");
    if (!certa || certa.length < 24 || dada.length !== certa.length) return false;
    var dif = 0;
    for (var i = 0; i < certa.length; i++) dif |= dada.charCodeAt(i) ^ certa.charCodeAt(i);
    return dif === 0;
}
export function novaChave() {
    var b = new Uint8Array(24); crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
}

/* 🕒 HORÁRIOS LIVRES do Farley para um pedido — o mesmo jeito do "🕒 Horários livres" da agenda
   (blocos de 1 hora das 8h às 22h; o que já tem na agenda dele ou dos dois ocupa; hora reservada para OUTRO grupo
   — Futurotec, dormir, missa... — não conta como livre; reservada para o grupo da empresa do pedido conta).
   itens = itensDasTarefas + itensExternos (lib/agenda.js); reservas = agenda:config.reservas */
function minDe(h) { if (!h) return null; var p = String(h).split(":"); return +p[0] * 60 + +(p[1] || 0); }
export function hhmm(m) { return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); }
export function horariosLivres(ped, itens, reservas, opc) {
    opc = opc || {};
    var hoje = opc.hoje || hojeBR(), agoraMin = opc.agoraMin != null ? opc.agoraMin : (function () { var a = new Date(Date.now() - 3 * 3600000); return a.getUTCHours() * 60 + a.getUTCMinutes(); })();
    var dur = opc.dur || 60, nDias = opc.dias || 14, maxDias = opc.maxDias || 6;
    var grupo = normal((SEGS[ped.seg] || {}).grupo || "");
    var ocup = {};
    (itens || []).forEach(function (x) {
        if (!x || x.feito || x.prazo || !x.ini || !(x.quem === "admin" || x.quem === "ambos")) return;
        var i = minDe(x.ini), f = minDe(x.fim); if (f == null || f <= i) f = Math.min(i + (x.fonte === "atendimento" ? 60 : 30), 1440);
        (ocup[x.dia] = ocup[x.dia] || []).push([i, f]);
    });
    var res = (reservas || []).filter(function (r) { var g = normal(r.grupo); return !(g && grupo && (g.indexOf(grupo) >= 0 || grupo.indexOf(g) >= 0)); });
    var turnos = { manha: [8 * 60, 12 * 60], tarde: [12 * 60, 18 * 60], noite: [18 * 60, 22 * 60] };
    var tf = turnos[ped.turnoId] || [8 * 60, 22 * 60];
    var lista = [];
    var dias = [];
    if (ped.datas && ped.datas.length) dias = ped.datas.filter(function (d) { return d >= hoje; });
    if (!dias.length) for (var k = 0; k < nDias; k++) { var d = maisDias(hoje, k); if (!ped.wd || !ped.wd.length || ped.wd.indexOf(diaSemana(d)) >= 0) dias.push(d); }
    dias.forEach(function (d) {
        if (lista.length >= maxDias) return;
        var w = diaSemana(d), hs = [];
        var rs = res.filter(function (r) { return (r.dias || []).indexOf(w) >= 0; });
        for (var h = Math.max(8 * 60, tf[0]); h + dur <= Math.min(22 * 60, tf[1]); h += 60) {
            if (d === hoje && h < agoraMin + 60) continue;
            if ((ocup[d] || []).some(function (f) { return f[0] < h + dur && h < f[1]; })) continue;
            if (rs.some(function (r) { return (r.faixas || []).some(function (fx) { var a = minDe(fx[0]), b = fx[1] === "24:00" ? 1440 : minDe(fx[1]); return a < h + dur && h < b; }); })) continue;
            hs.push({ ini: hhmm(h), fim: hhmm(h + dur) });
        }
        if (hs.length) lista.push({ dia: d, wd: w, horas: hs });
    });
    return lista;
}

/* Para a IA: só os serviços com preço que o Farley preencheu (e não marcou "não falar") */
export function servicosParaIA(serv, seg, auto) {
    var out = [];
    auto = auto || {};
    SEG_IDS.forEach(function (s) {
        if (seg && s !== seg) return;
        /* Assinaturas e Sports vêm das páginas delas (auto); o resto, da lista que o Farley preenche */
        (auto[s] || serv[s] || []).forEach(function (x) {
            if (x.p == null || x.ia === false || x.sug) return;
            out.push({ empresa: SEGS[s].nome, segmento: s, servico: x.n, preco: x.p, obs: x.obs || "" });
        });
    });
    return out;
}
