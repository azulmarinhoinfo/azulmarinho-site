/* =========================================================
   Minhas assinaturas (página /assinaturas/) — funções comuns.
   SÓ O ADMINISTRADOR (Farley) vê e mexe. A operadora (Nayane) não entra.

   ⚠️ Este repositório é PÚBLICO: nenhum nome, valor ou e-mail das
   assinaturas fica no código. Tudo fica só no KV "DADOS", chave
   "assinaturas" (o Farley importa o arquivo .json uma vez pela página).
   Senhas NÃO são guardadas aqui (de propósito).

   Formato:
   {
     pix:      { chave, nome }                         usado na mensagem de cobrança
     servicos: [ { id, nome, icone, grupo, cobranca: "anual"|"mensal", plano,
                   custoMensal, vencimento, login, site, vagas, obs, ativo } ]
     anos: { "2026": { "<id do serviço>": { custo, membros: [
                 { id, nome, valor, cobranca: "anual"|"mensal", confirmado,
                   recebido (anual: quanto já pagou), pagoEm (ms, quando marcou pago), meses: [12 × true/false] (mensal),
                   email, obs } ] } } }
     pessoas:  { "<nome>": { tel, nota } }             WhatsApp e 🔒 anotação de cada pessoa (opcionais).
                                                       A nota é só para o Farley: nunca vai em mensagem,
                                                       no link pessoal (/acesso/) nem nos "contatos".
     caixaDesde: 2027                                  o 📊 Caixa só conta deste ano em diante
     rascunhos: { "2027": {...} }                      renovação sendo preenchida aos poucos (grava sozinha)
     cobEnv: { "2027": { antes|dia10|atraso: { nome: ms } } }  📲 cobrança em sequência: quem já recebeu cada etapa
     pendAgenda: { chave: "2027" }                     📋 pendências que já viraram tarefa na agenda
     frases: { "<id>": "frase" }                       📣 frase do post de vagas
     h4cob: { "<nome em slug>": true }                 🤖 quem o H4 pode cobrar sozinho (29/dez/2026; a cobrança
                                                       do H4 segue DESLIGADA em lib/zap-jarvis.js COBRANCAS_H4)
   }
   29/dez/2026 (Farley, página de cada assinatura):
     membro.pags  [ { v, dia "AAAA-MM-DD", em, forma } ]  cada pagamento (anual), também parcial; recebido = a soma
     membro.noGrupo  true | false                       se já está no grupo de WhatsApp da assinatura
     servico.familia  "Office 365"                      várias contas numa página só (Office: Farley, Marinho...)
     servico.pg  { freq, forma, conta, rec, dia, ativo, mes }  como EU pago o serviço (vira conta a pagar no
                                                       💰 Financeiro, lib/assinaturas-custo.js)
     servico.zap { nome, desc, link, grupo (id @g.us da lista da Central), robo, soAdmMsg, soAdmEdit, aprovar, extras:[nomes], obs }  grupo do WhatsApp
   ========================================================= */

export var CHAVE = "assinaturas";
var ID_OK = /^[a-z0-9]{1,40}$/;
var ANO_OK = /^20\d\d$/;

function txt(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max || 120); }
function txtLongo(v, max) { return String(v == null ? "" : v).replace(/\r/g, "").slice(0, max || 600); }
function num(v) { var n = Number(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; }
function url(v) { v = txt(v, 300); return /^https:\/\//i.test(v) ? v : ""; }

function limparMembro(m) {
    m = m || {};
    var cob = m.cobranca === "mensal" ? "mensal" : "anual";
    var r = {
        id: ID_OK.test(String(m.id || "")) ? String(m.id) : "",
        nome: txt(m.nome, 60), valor: num(m.valor), cobranca: cob,
        confirmado: !!m.confirmado, email: txt(m.email, 120), obs: txtLongo(m.obs, 300)
    };
    var q = Math.floor(num(m.emails)); if (q > 0) r.emails = Math.min(50, q);
    /* 🔑 vários acessos por pessoa (e-mail, responsável, telefone); no máximo 10 aqui (a página limita a 365 a 5, ou 6 no Roma) */
    if (Array.isArray(m.acessos)) { var ac = m.acessos.slice(0, 10).map(function (a) { a = a || {}; return { email: txt(a.email, 120), nome: txt(a.nome, 60), tel: String(a.tel || "").replace(/\D/g, "").slice(0, 15) }; }).filter(function (a) { return a.email || a.nome || a.tel; }); if (ac.length) r.acessos = ac; }
    /* 🏷️ desconto na fatura: R$, por quantos meses (0 = sempre; anual: 1 = só este ano) e mês de início */
    var dsc = num(m.desconto); if (dsc > 0) { r.desconto = Math.min(dsc, r.valor || dsc); r.descMeses = Math.min(12, Math.floor(num(m.descMeses))); r.descIni = Math.min(11, Math.floor(num(m.descIni))); }
    /* 💬 valor combinado de uma cobrança (ver lib/caixa.js combinarAssin): R$ a mais/menos, guardando o valor de antes */
    var ac = Math.round((Number(m.acerto) || 0) * 100) / 100;
    if (ac && Math.abs(ac) <= 100000) {
        r.acerto = ac; r.acertoOrig = num(m.acertoOrig); r.acertoEm = Math.max(0, Math.floor(Number(m.acertoEm) || 0));
        if (cob === "mensal") r.acertoMes = Math.min(11, Math.max(0, Math.floor(Number(m.acertoMes) || 0)));
    }
    if (typeof m.noGrupo === "boolean") r.noGrupo = m.noGrupo;
    if (cob === "mensal") {
        var meses = Array.isArray(m.meses) ? m.meses : [];
        r.meses = []; for (var i = 0; i < 12; i++) r.meses.push(!!meses[i]);
        /* 💰 mês pago com lançamento no caixa geral { "<mês 0-11>": id } (lib/assinaturas-fin.js) */
        if (m.mlanc && typeof m.mlanc === "object") { var ml = {}; Object.keys(m.mlanc).forEach(function (k) { if (/^\d{1,2}$/.test(k) && +k < 12 && r.meses[+k] && /^[A-Za-z0-9_-]{1,40}$/.test(String(m.mlanc[k]))) ml[k] = String(m.mlanc[k]); }); if (Object.keys(ml).length) r.mlanc = ml; }
        r.recebido = 0;
    } else {
        r.recebido = num(m.recebido);
        r.pagoEm = Math.max(0, Math.floor(Number(m.pagoEm) || 0));
        /* 💵 cada pagamento (pode ser parcial); v negativo = ajuste feito no ✏️ "Já pagou" */
        if (Array.isArray(m.pags)) {
            var pg = [];
            m.pags.slice(-60).forEach(function (x) {
                x = x || {};
                var v = Math.round((Number(x.v) || 0) * 100) / 100;
                if (!v || Math.abs(v) > 100000) return;
                var d = /^\d{4}-\d{2}-\d{2}$/.test(x.dia || "") ? x.dia : "";
                var o = { v: v, dia: d, em: Math.max(0, Math.floor(Number(x.em) || 0)) };
                var f = txt(x.forma, 20); if (f) o.forma = f;
                if (/^[A-Za-z0-9_-]{1,40}$/.test(String(x.lanc || ""))) o.lanc = String(x.lanc);   /* 💰 lançamento no caixa geral (lib/assinaturas-fin.js) */
                pg.push(o);
            });
            if (pg.length) r.pags = pg;
        }
    }
    return r;
}

var FORMAS_PG = ["cartao", "debito", "pix", "boleto", "dinheiro", "incluida"];   /* 🔗 incluida: vem junto de outra assinatura (pg.dentro = id dela; ex.: Paramount na Sky+) */
function limparPg(p) {
    if (!p || typeof p !== "object") return undefined;
    var dia = Math.floor(Number(p.dia) || 0);
    return { ativo: p.ativo !== false, freq: p.freq === "anual" ? "anual" : "mensal", forma: FORMAS_PG.indexOf(p.forma) >= 0 ? p.forma : "",
        conta: /^[a-z0-9-]{1,40}$/.test(String(p.conta || "")) ? String(p.conta) : "", rec: p.rec !== false,
        dia: dia >= 1 && dia <= 31 ? dia : 0, mes: /^\d{4}-\d{2}$/.test(String(p.mes || "")) ? String(p.mes) : "", mesV: (Math.floor(Number(p.mesV) || 0) >= 1 && Math.floor(Number(p.mesV) || 0) <= 12) ? Math.floor(Number(p.mesV)) : 0, desde: /^\d{4}-\d{2}$/.test(String(p.desde || "")) ? String(p.desde) : "",
        dentro: p.forma === "incluida" && /^[a-z0-9-]{1,40}$/.test(String(p.dentro || "")) ? String(p.dentro) : "" };
}
function limparZap(z) {
    if (!z || typeof z !== "object") return undefined;
    var link = txt(z.link, 200);
    /* grupo: id do grupo escolhido na lista da Central (⚙ Gestão › 👥 Grupos, lib/zap-grupos.js) */
    var gid = String(z.grupo || "").trim();
    var o = { nome: txt(z.nome, 80), desc: txtLongo(z.desc, 2048), link: /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{6,40}$/.test(link) ? link : "",
        grupo: /^[\d-]{6,60}@g\.us$/.test(gid) ? gid : "",
        robo: z.robo === "bob" ? "bob" : "h4", soAdmMsg: !!z.soAdmMsg, soAdmEdit: !!z.soAdmEdit, aprovar: !!z.aprovar, obs: txtLongo(z.obs, 300),
        /* 🤖 o robô responde dúvidas no grupo (se não souber, avisa o Farley) e o que ele pode usar para responder */
        responder: z.responder === true, faq: txtLongo(z.faq, 2000),
        extras: (Array.isArray(z.extras) ? z.extras : []).map(function (n) { return txt(n, 60); }).filter(Boolean).slice(0, 30) };
    return o;
}

function limparServico(s) {
    s = s || {};
    return {
        id: ID_OK.test(String(s.id || "")) ? String(s.id) : "",
        nome: txt(s.nome, 60), icone: txt(s.icone, 8), grupo: txt(s.grupo, 40),
        cobranca: s.cobranca === "mensal" ? "mensal" : "anual",
        plano: txt(s.plano, 120), custoMensal: num(s.custoMensal), vencimento: txt(s.vencimento, 20),
        login: txt(s.login, 120), site: url(s.site), vagas: Math.min(50, Math.floor(num(s.vagas))),
        obs: txtLongo(s.obs, 600), ativo: s.ativo !== false,
        /* Acesso por convite no e-mail de cada pessoa (YouTube, iCloud, Office: sem senha) e assinatura sem grupo de WhatsApp.
           Sem valor = a página decide pelo nome (youtube/apple/office). */
        porEmail: typeof s.porEmail === "boolean" ? s.porEmail : undefined,
        semGrupo: typeof s.semGrupo === "boolean" ? s.semGrupo : undefined,
        familia: txt(s.familia, 40) || undefined,
        valorPessoa: num(s.valorPessoa) > 0 ? num(s.valorPessoa) : undefined,   /* 💲 quanto cada pessoa paga (por ano ou por mês, conforme cobranca) */
        pg: limparPg(s.pg),
        zap: limparZap(s.zap)
    };
}

/* Confere e limpa tudo o que vem da página antes de gravar */
export function limparDados(d) {
    d = d && typeof d === "object" ? d : {};
    var desde = Math.floor(Number(d.caixaDesde) || 0);
    var r = { versao: 1, caixaDesde: desde >= 2000 && desde <= 2100 ? desde : 2027, pix: { chave: txt(d.pix && d.pix.chave, 80), nome: txt(d.pix && d.pix.nome, 80) }, servicos: [], anos: {}, pessoas: {} };
    /* Lembrete anual "trocar as senhas em 10/jan": { "2027": quando marcou feito } */
    r.trocaSenhas = {};
    Object.keys(d.trocaSenhas || {}).filter(function (a) { return /^\d{4}$/.test(a); }).slice(-10).forEach(function (a) { r.trocaSenhas[a] = Math.floor(Number(d.trocaSenhas[a]) || 0); });
    /* 📲 Cobrança em sequência: quem já recebeu a mensagem de cada etapa { "2027": { antes: { "<nome sem acento>": ms }, dia10: {..}, atraso: {..} } } */
    r.cobEnv = {};
    Object.keys(d.cobEnv || {}).filter(function (a) { return ANO_OK.test(a); }).sort().slice(-3).forEach(function (a) {
        var e = d.cobEnv[a] || {}, o = {};
        ["antes", "dia10", "atraso"].forEach(function (k) {
            var m = e[k] && typeof e[k] === "object" ? e[k] : {}, x = {};
            Object.keys(m).slice(0, 300).forEach(function (n) { var nn = txt(n, 60); if (nn) x[nn] = Math.floor(Number(m[n]) || 0); });
            if (Object.keys(x).length) o[k] = x;
        });
        if (Object.keys(o).length) r.cobEnv[a] = o;
    });
    /* 📋 Pendências que já viraram tarefa na agenda { "<chave>": "2027" } (cria uma vez por ano) */
    r.pendAgenda = {};
    Object.keys(d.pendAgenda || {}).slice(0, 20).forEach(function (k) { if (/^[a-z0-9]{1,20}$/.test(k) && ANO_OK.test(String(d.pendAgenda[k]))) r.pendAgenda[k] = String(d.pendAgenda[k]); });
    /* 📣 Frase escolhida no post de vagas de cada assinatura { "<id>": "frase" } */
    r.frases = {};
    Object.keys(d.frases || {}).slice(0, 100).forEach(function (k) { if (ID_OK.test(k)) { var f = txt(d.frases[k], 140); if (f) r.frases[k] = f; } });
    /* 🤖 quem o H4 pode cobrar sozinho (a chave é o nome em slug, igual ao "as:<nome>" de lib/caixa.js) */
    r.h4cob = {};
    Object.keys(d.h4cob || {}).slice(0, 300).forEach(function (k) { if (/^[a-z0-9-]{1,60}$/.test(k) && d.h4cob[k] === true) r.h4cob[k] = true; });
    var ids = {};
    (Array.isArray(d.servicos) ? d.servicos : []).slice(0, 100).forEach(function (s) {
        var l = limparServico(s);
        if (!l.id || !l.nome || ids[l.id]) return;
        ids[l.id] = 1; r.servicos.push(l);
    });
    var anos = d.anos && typeof d.anos === "object" ? d.anos : {};
    Object.keys(anos).filter(function (a) { return ANO_OK.test(a); }).slice(0, 30).forEach(function (a) {
        var ano = anos[a] || {}, novo = {};
        Object.keys(ano).forEach(function (sid) {
            if (!ids[sid]) return;
            var c = ano[sid] || {}, mids = {};
            novo[sid] = { custo: num(c.custo), membros: [] };
            (Array.isArray(c.membros) ? c.membros : []).slice(0, 60).forEach(function (m) {
                var lm = limparMembro(m);
                if (!lm.id || !lm.nome || mids[lm.id]) return;
                mids[lm.id] = 1; novo[sid].membros.push(lm);
            });
        });
        r.anos[a] = novo;
    });
    /* Rascunho da renovação (preenchida aos poucos): { "2027": { base, em, servs: { id: { incluir, custo, n, padrao, pessoas } } } } */
    r.rascunhos = {};
    var ras = d.rascunhos && typeof d.rascunhos === "object" ? d.rascunhos : {};
    Object.keys(ras).filter(function (a) { return ANO_OK.test(a) && !r.anos[a]; }).slice(0, 3).forEach(function (a) {
        var g = ras[a] || {}, servs = {};
        Object.keys(g.servs || {}).forEach(function (sid) {
            if (!ids[sid]) return;
            var x = g.servs[sid] || {};
            servs[sid] = { cob: x.cob === "mensal" || x.cob === "anual" ? x.cob : "", incluir: x.incluir !== false, custo: num(x.custo), n: Math.min(50, Math.floor(num(x.n))), padrao: num(x.padrao),
                pessoas: Array.isArray(x.pessoas) ? x.pessoas.slice(0, 60).map(function (p) {
                    p = p || {};
                    return { qtd: Math.min(50, Math.floor(num(p.qtd))) || undefined, nome: txt(p.nome, 60), tel: String(p.tel || "").replace(/\D/g, "").slice(0, 15), valor: num(p.valor), valorAntes: num(p.valorAntes),
                        diferente: !!p.diferente, cobranca: p.cobranca === "mensal" ? "mensal" : "anual", email: txt(p.email, 120),
                        fica: p.fica !== false, novo: !!p.novo, confirmado: !!p.confirmado && p.fica !== false, desistiu: !!p.desistiu && p.fica === false, avisado: !!p.avisado, unit: num(p.unit), desconto: num(p.desconto), descMeses: Math.min(12, Math.floor(num(p.descMeses))), pago: !!p.pago && p.fica !== false };
                }).filter(function (p) { return p.nome; }) : null,
                pronto: !!x.pronto, novidades: txtLongo(x.novidades, 600), grupoAvisado: !!x.grupoAvisado, msgGrupo: txtLongo(x.msgGrupo, 3000), msgInd: txtLongo(x.msgInd, 3000) };
        });
        var DIA = /^\d{4}-\d{2}-\d{2}$/;
        r.rascunhos[a] = { base: ANO_OK.test(String(g.base)) ? String(g.base) : "", em: Math.floor(Number(g.em) || 0), servs: servs,
            prazo: DIA.test(String(g.prazo)) ? String(g.prazo) : "", renovaEm: DIA.test(String(g.renovaEm)) ? String(g.renovaEm) : "" };
    });
    var p = d.pessoas && typeof d.pessoas === "object" ? d.pessoas : {};
    Object.keys(p).slice(0, 500).forEach(function (n) {
        var nome = txt(n, 60), tel = String((p[n] && p[n].tel) || "").replace(/\D/g, "").slice(0, 15), nota = txtLongo(p[n] && p[n].nota, 1000).trim();
        if (!nome || (!tel && !nota)) return;
        r.pessoas[nome] = {};
        if (tel) r.pessoas[nome].tel = tel;
        if (nota) r.pessoas[nome].nota = nota;
    });
    return r;
}

export async function lerDados(env) {
    var t = await env.DADOS.get(CHAVE);
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
}

export async function gravarDados(env, d) {
    await env.DADOS.put(CHAVE, JSON.stringify(d));
}
