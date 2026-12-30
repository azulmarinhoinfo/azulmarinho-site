/* =========================================================
   📺 TAREFAS DAS ASSINATURAS (Farley, 30/dez/2026)
   Chamado ao abrir a agenda (functions/api/agenda.js, só o administrador). Tudo vira tarefa normal no grupo
   📺 Assinaturas: dá para editar, arrastar, concluir ou apagar. O que já existia não é apagado.

   1) 🔄 Renovação <assinatura> (uma por assinatura; a família Office 365 tem uma só): "uma tarefa única...
      renovação Netflix, renovação YouTube, renovação 365... nessas renovações vai ter esses passos... todo ano".
      Passos com dia e hora (ocupam a agenda): última semana de nov (continuar no anual?), 5/12 confirmar,
      10/12 aviso "confirmação até 15", 15/12 fechar o grupo, 2/01 e 5/01 lembrar o pagamento, 10/01 vencimento,
      15/01 cobrar atraso, 20/01 renovar links e senhas. Repete todo ano (os passos andam juntos).
      Criada uma vez por assinatura (dados.feitos.renovAs[chave]); apagou, não volta. Os passos que já passaram
      no ciclo de agora nascem marcados (o ciclo inteiro começa em novembro do ano que vem).
   2) 🔔 Antes do anual: na tarefa 💳 Pagar de uma assinatura anual (lib/agenda.js sincronizarVencAssin), um passo
      1 mês antes ("Marcar lembretes para pagar antes do anual"); no Office 365 "procurar promoção" 1 mês antes
      e "comprar" 7 dias antes. Só entra quando o dia ainda não passou.
   3) 📣 Assinaturas pendentes (uma vez, 30/12/2026): as assinaturas sem o time fechado, um passo por assinatura,
      com ideias de divulgação. Mais Brasil Paralelo e Crunchyroll, se ainda não estão no site.
   4) 📝 11/01/2027: atualizar o cadastro das pessoas nas assinaturas (uma vez; passos refeitos sozinhos até o dia,
      com quem está sem WhatsApp ou sem o e-mail do convite, e o que falta de cada um).
   Nada é enviado a ninguém daqui: são tarefas para o Farley.
   ========================================================= */

import { limparTarefa, novoId } from "./agenda.js";

function ch(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }
function slug(x) { return ch(x).replace(/[^a-z0-9]+/g, "").slice(0, 30); }
function d2(n) { return String(n).padStart(2, "0"); }
function maisDias(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000).toISOString().slice(0, 10); }
function hm(min) { min = Math.max(0, Math.min(1439, min)); return d2(Math.floor(min / 60)) + ":" + d2(min % 60); }

/* Mesmas regras da página /assinaturas/ */
export function porEmail(s) { return typeof s.porEmail === "boolean" ? s.porEmail : /^(youtube|apple|office)/.test(s.id || ""); }
function semGrupo(s) { return typeof s.semGrupo === "boolean" ? s.semGrupo : /^office/.test(s.id || ""); }
function porLicenca(s) { return semGrupo(s) && porEmail(s); }
export function famDe(s) { return (s && s.familia) || (/^office/.test((s && s.id) || "") ? "Office 365" : ""); }
function incluida(s) { return !!(s.pg && s.pg.ativo !== false && s.pg.forma === "incluida"); }
function ehOffice(s) { return /^office/.test(s.id || "") || /office|365/.test(ch(s.nome + " " + (s.familia || ""))); }
function emailOk(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || "").trim()); }
function qtdDe(m, c, s) {
    if (m.emails > 0) return m.emails;
    var x = /(\d+)\s*e-?mails?/i.exec(m.obs || ""); if (x) return Math.max(1, Number(x[1]));
    if (c && c.membros.length === 1) return Math.max(1, s.vagas || 1);
    return 1;
}
function nomeS(s) { return ((s.icone ? s.icone + " " : "") + s.nome).trim(); }

function grupoAssin(dados, subNome) {
    var l = dados.listas.filter(function (x) { return ch(x.nome) === "assinaturas"; })[0];
    if (!l) { l = { id: "assinaturas", nome: "Assinaturas", icone: "📺", cor: "#0F766E", subs: [], criadoPor: "admin" }; if (dados.listas.some(function (x) { return x.id === l.id; })) l.id = novoId(); dados.listas.push(l); }
    if (!Array.isArray(l.subs)) l.subs = [];
    var sb = null;
    if (subNome) {
        sb = l.subs.filter(function (x) { return ch(x.nome) === ch(subNome); })[0];
        if (!sb) { sb = { id: novoId(), nome: subNome }; l.subs.push(sb); }
    }
    return { l: l, sb: sb };
}
function nova(dados, campos, autor) {
    var t = limparTarefa(campos);
    t.id = novoId(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    return t;
}
function marcar(dados, k, v) { var f = Object.assign({}, dados.feitos); f[k] = v; dados.feitos = f; }

/* As assinaturas que contam: ativas e que não vêm incluídas em outra */
function ativas(as) { return (as && Array.isArray(as.servicos) ? as.servicos : []).filter(function (s) { return s && s.ativo !== false && /^[a-z0-9]{1,40}$/.test(String(s.id || "")) && !incluida(s); }); }

/* ---------- 1) 🔄 Renovação ---------- */
export var PASSOS_RENOV = [
    { md: "11-24", t: "📣 Perguntar se vai continuar no plano anual (grupo e no privado)" },
    { md: "12-05", t: "✅ Confirmar quem continua na assinatura" },
    { md: "12-10", t: "📲 Mandar o aviso: a confirmação vai até dia 15" },
    { md: "12-15", t: "🚪 Último dia para confirmar: fechar o grupo (tirar quem não respondeu, ver as vagas)" },
    { md: "01-02", t: "💰 Lembrar o pagamento de quem continuou (vence dia 10)" },
    { md: "01-05", t: "💰 Lembrar o pagamento: vence dia 10" },
    { md: "01-10", t: "💰 Lembrar o pagamento: vence hoje" },
    { md: "01-15", t: "⚠️ Cobrar quem está em atraso" },
    { md: "01-20", t: "🔑 Renovar links de acesso e senhas e dar os novos acessos (depois que todos pagaram)" }
];
/* Ano em que começa o ciclo de agora: até 20/01 ainda é o ciclo que começou em novembro do ano passado */
export function cicloDe(hoje) { var y = +hoje.slice(0, 4); return hoje.slice(5) <= "01-20" ? y - 1 : y; }
function diaPasso(md, cy) { return (md >= "07-01" ? cy : cy + 1) + "-" + md; }

/* Uma entrada por renovação: assinatura sozinha ou a família (Office 365) */
export function gruposRenov(as) {
    var r = [], fam = {}, a = anoMaisNovo(as), y = ((as.anos || {})[a]) || {}, ras = as.rascunhos || {};
    /* só as que estão no ano (ou na renovação em rascunho): as que são só suas, fora do ano, não têm renovação de grupo */
    function noAno(sid) { return !!y[sid] || Object.keys(ras).some(function (k) { return !!((ras[k] || {}).servs || {})[sid]; }); }
    ativas(as).filter(function (s) { return noAno(s.id); }).forEach(function (s) {
        var f = famDe(s);
        if (f) {
            var k = "f" + slug(f);
            if (!fam[k]) { fam[k] = { chave: k, nome: f, icone: s.icone || "", servs: [] }; r.push(fam[k]); }
            fam[k].servs.push(s); return;
        }
        r.push({ chave: "s" + s.id, nome: s.nome, icone: s.icone || "", servs: [s] });
    });
    return r.sort(function (a, b) { return ch(a.nome) < ch(b.nome) ? -1 : 1; });
}

export function sincronizarRenovAssin(dados, as, autor, hoje) {
    var gs = gruposRenov(as); if (!gs.length) return false;
    var feitos = Object.assign({}, (dados.feitos || {}).renovAs), mudou = false, cy = cicloDe(hoje);
    var g = null, n = Object.keys(feitos).length;
    gs.forEach(function (x) {
        var oid = ("renov" + x.chave).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
        if (feitos[x.chave]) return;
        /* já existe (outra sessão criou antes de marcar)? só marca */
        if (dados.tarefas.some(function (t) { return t.origem && t.origem.tipo === "assinatura" && t.origem.id === oid; })) { feitos[x.chave] = Date.now(); mudou = true; return; }
        g = g || grupoAssin(dados, "Renovações");
        /* horário: depois das 20h, uma assinatura a cada 10 min para não cair tudo junto */
        var ini = hm(20 * 60 + (n % 18) * 10); n++;
        var sub = PASSOS_RENOV.map(function (p) { var dia = diaPasso(p.md, cy); return { t: p.t, dia: dia, ini: ini, min: 10, f: dia < hoje }; });
        var contas = x.servs.length > 1 ? "\nContas: " + x.servs.map(function (s) { return s.nome; }).join(", ") + "." : "";
        var nota = "Renovação anual de " + x.nome + ". Repete todo ano com os mesmos passos (cada passo ocupa 10 min na agenda, a partir das 20h)." + contas +
            "\nAo concluir, escolha \"Recomeçar\": os passos voltam desmarcados no ano seguinte." +
            (sub.some(function (p) { return p.f; }) ? "\nOs passos de nov/dez de " + cy + " já tinham passado e nasceram marcados; o ciclo completo começa em novembro de " + (cy + 1) + "." : "") +
            "\nOs lembretes antigos do grupo Assinaturas continuam lá (você apaga quando quiser)." +
            "\nAbrir a assinatura: /assinaturas/#servicos/" + (x.servs.length > 1 ? "g-" + ch(x.nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) : x.servs[0].id);
        nova(dados, { t: ("🔄 Renovação " + (x.icone ? x.icone + " " : "") + x.nome).slice(0, 200), nota: nota, lista: g.l.id, subcat: g.sb.id, prio: 2, resp: "admin",
            tags: x.servs.map(function (s) { return s.nome.slice(0, 24); }), repete: "ano", prazo: diaPasso("01-20", cy), sub: sub,
            origem: { tipo: "assinatura", id: oid } }, autor);
        feitos[x.chave] = Date.now(); mudou = true;
    });
    if (mudou) marcar(dados, "renovAs", feitos);
    return mudou;
}

/* ---------- 2) 🔔 Lembrete antes do pagamento anual (na tarefa 💳 Pagar) ---------- */
function passosAntes(s) {
    var n = s.nome;
    if (ehOffice(s)) return [
        { dias: 30, t: "🔎 Procurar promoção do " + n + " (vence em 1 mês)" },
        { dias: 7, t: "🛒 Comprar o " + n + " com o melhor preço achado (vence em 7 dias)" }
    ];
    return [{ dias: 30, t: "🔔 O anual do " + n + " vence em 1 mês: separar o dinheiro e conferir o cartão" }];
}
export function lembretesAntesAnual(dados, as, hoje) {
    var porId = {}, mudou = false;
    ativas(as).forEach(function (s) { porId[("venc" + s.id).slice(0, 40)] = s; });
    dados.tarefas.forEach(function (t) {
        if (t.feito || t.naoFez || t.repete !== "ano" || !t.origem || t.origem.tipo !== "assinatura") return;
        var s = porId[t.origem.id]; if (!s) return;
        var base = (t.ag && t.ag.dia) || t.prazo; if (!/^\d{4}-\d{2}-\d{2}$/.test(base || "")) return;
        if (!Array.isArray(t.sub)) t.sub = [];
        var ps = passosAntes(s);
        /* no ciclo de agora, só entra se ainda dá o prazo inteiro (1 mês): o que vence em menos de 1 mês fica como está */
        var temAlgum = t.sub.some(function (x) { return ps.some(function (p) { return x.t === p.t; }); });
        if (!temAlgum && maisDias(base, -ps[0].dias) < hoje) return;
        var novos = [];
        ps.forEach(function (p) {
            var dia = maisDias(base, -p.dias), ja = t.sub.filter(function (x) { return x.t === p.t; })[0];
            if (ja) { if (!ja.f && ja.dia !== dia && dia >= hoje) { ja.dia = dia; mudou = true; } return; }
            if (dia < hoje) return;   /* esse ano já passou: entra na próxima vez */
            novos.push({ t: p.t, f: false, dia: dia, ini: "20:30", min: 15 }); mudou = true;
        });
        if (novos.length) t.sub = novos.concat(t.sub);
    });
    return mudou;
}

/* ---------- membros de agora (ano mais novo criado; se o do ano que vem ainda é rascunho, as pessoas dele também) ---------- */
function anoMaisNovo(as) { var a = Object.keys(as.anos || {}).filter(function (x) { return /^20\d\d$/.test(x); }).sort(); return a[a.length - 1] || ""; }
export function semTime(as) {
    var a = anoMaisNovo(as), y = (as.anos || {})[a] || {}, r = [];
    ativas(as).forEach(function (s) {
        var c = y[s.id], ms = c && Array.isArray(c.membros) ? c.membros : [];
        var oc = porLicenca(s) ? ms.reduce(function (t, m) { return t + qtdDe(m, c, s); }, 0) : ms.length;
        if (!c) return;   /* fora do ano: não conta (pode ser só sua) */
        if (!ms.length) r.push({ s: s, oc: 0, vagas: s.vagas || 0, livre: s.vagas || 0 });
        else if (s.vagas && oc < s.vagas) r.push({ s: s, oc: oc, vagas: s.vagas, livre: s.vagas - oc });
    });
    return r;
}

/* ---------- 3) 📣 Assinaturas pendentes (uma vez) ---------- */
var IDEIAS = "Ideias para divulgar (mande só quando quiser; nada sai sozinho):" +
    "\n• 📣 Post de vagas da assinatura (botão 📣 Post na página): status do seu WhatsApp e no da Azul Marinho." +
    "\n• Instagram e Facebook da Azul Marinho: story com a caixinha \"quero uma vaga\" e post no feed." +
    "\n• Grupos de WhatsApp onde você já está (família, igreja, clientes), com o valor por pessoa e quantas vagas." +
    "\n• Quem já está nas outras assinaturas: oferecer no privado (já confia em você)." +
    "\n• Marketplace do Facebook e grupos de compra e venda da região." +
    "\n• Mudar a arte e o texto a cada 2 dias para não cansar (o mesmo post todo dia esfria)." +
    "\n• Robôs: o H4 (WhatsApp da Azul Marinho) e o Bob (seu WhatsApp) podem mandar o post em horários marcados, e um 3º robô poderia postar no Instagram/Facebook: essa parte precisa do n8n e ainda está desligada.";
export function semearPendentesAssin(dados, as, autor, hoje) {
    if ((dados.feitos || {}).assinPend3012 || hoje > "2027-01-31") return false;
    var l = semTime(as), nomes = (as && as.servicos || []).map(function (s) { return ch(s.nome); });
    var sub = l.map(function (x) { return { t: ("📣 Divulgar " + nomeS(x.s) + (x.oc ? ": " + x.livre + " vaga" + (x.livre > 1 ? "s" : "") + " sobrando (" + x.oc + " de " + x.vagas + ")" : ": ainda sem ninguém")).slice(0, 120), f: false }; });
    [["Brasil Paralelo", "🇧🇷"], ["Crunchyroll", "🍥"]].forEach(function (x) {
        if (!nomes.some(function (n) { return n.indexOf(ch(x[0])) >= 0; })) sub.push({ t: x[1] + " " + x[0] + ": criar no site, montar o grupo e divulgar", f: false });
    });
    var g = grupoAssin(dados, "");
    nova(dados, { t: "📣 Assinaturas pendentes: divulgar para fechar os grupos", prio: 3, flag: true, resp: "admin", lista: g.l.id,
        ag: { dia: hoje < "2026-12-30" ? "2026-12-30" : hoje, ini: "20:00", fim: "21:00" },
        nota: "Assinaturas que ainda não fecharam o time (vagas sobrando ou ninguém). Depois de fechar, lançar o Financeiro e os detalhes de cada uma.\n\n" + IDEIAS +
            "\n\nA lista também aparece no topo de /assinaturas/ (🚩 Sem time fechado).", sub: sub, origem: { tipo: "assinatura", id: "pendtime" } }, autor);
    marcar(dados, "assinPend3012", Date.now());
    return true;
}

/* ---------- 4) 📝 Atualizar o cadastro (11/01/2027) ---------- */
export function faltaCadastro(as, hoje) {
    var pess = (as && as.pessoas) || {}, telDe = {}, r = {}, ordem = [], y = +hoje.slice(0, 4);
    Object.keys(pess).forEach(function (n) { if (pess[n] && pess[n].tel) telDe[ch(n)] = 1; });
    var servs = {}; ativas(as).forEach(function (s) { servs[s.id] = s; });
    function add(nome, s, falta) {
        var k = ch(nome); if (!k) return;
        if (!r[k]) { r[k] = { nome: nome, itens: {}, tel: !!telDe[k] }; ordem.push(k); }
        if (falta) { var it = r[k].itens[s.nome] = r[k].itens[s.nome] || {}; it[falta] = 1; }
        else r[k].itens[s.nome] = r[k].itens[s.nome] || {};
    }
    var anos = as.anos || {};
    [String(y), String(y + 1)].forEach(function (a) {
        Object.keys(anos[a] || {}).forEach(function (sid) {
            var s = servs[sid]; if (!s) return;
            (anos[a][sid].membros || []).forEach(function (m) { add(m.nome, s, faltaEmail(s, m)); });
        });
    });
    Object.keys(as.rascunhos || {}).filter(function (a) { return !anos[a] && +a >= y; }).forEach(function (a) {
        var sv = as.rascunhos[a].servs || {};
        Object.keys(sv).forEach(function (sid) {
            var s = servs[sid]; if (!s || sv[sid].incluir === false) return;
            (sv[sid].pessoas || []).forEach(function (p) { if (p.fica === false) return; if (p.tel) telDe[ch(p.nome)] = 1; add(p.nome, s, porEmail(s) && !emailOk(p.email) ? "e-mail do convite" : ""); });
        });
    });
    return ordem.map(function (k) {
        var x = r[k], tel = x.tel || !!telDe[k], comFalta = Object.keys(x.itens).filter(function (n) { return Object.keys(x.itens[n]).length; });
        if (tel && !comFalta.length) return null;
        var partes = comFalta.map(function (n) { return n + " (" + Object.keys(x.itens[n]).join(", ") + ")"; });
        if (!tel) partes.push("WhatsApp");
        return { nome: x.nome, txt: "👤 " + x.nome + ": " + partes.join(" · ") };
    }).filter(Boolean);
}
/* E-mails do convite: o do membro e os dos 🔑 acessos (vários acessos por pessoa); precisa de um por e-mail contratado */
function faltaEmail(s, m) {
    if (!porEmail(s)) return "";
    var vis = {}, tem = 0, quer = m.emails > 0 ? m.emails : 1;
    [m.email].concat((m.acessos || []).map(function (a) { return a && a.email; })).forEach(function (e) { e = String(e || "").trim().toLowerCase(); if (emailOk(e) && !vis[e]) { vis[e] = 1; tem++; } });
    if (tem >= quer) return "";
    return quer > 1 ? "e-mails do convite: " + tem + " de " + quer : "e-mail do convite";
}
var DIA_CAD = "2027-01-11";
export function sincronizarCadastroAssin(dados, as, autor, hoje) {
    var mudou = false, oid = "cadastro2701";
    var t = dados.tarefas.filter(function (x) { return x.origem && x.origem.tipo === "assinatura" && x.origem.id === oid; })[0];
    if (!t && !(dados.feitos || {}).assinCad2701 && hoje <= DIA_CAD) {
        var g = grupoAssin(dados, "");
        t = nova(dados, { t: "📝 Atualizar o cadastro das pessoas nas assinaturas", prio: 2, flag: true, resp: "admin", lista: g.l.id,
            ag: { dia: DIA_CAD, ini: "20:00", fim: "21:00" },
            nota: "Pedir a cada pessoa abaixo o que falta (WhatsApp e o e-mail do convite) e atualizar em /assinaturas/." +
                "\nA lista é refeita sozinha até o dia 11 com o que ainda falta; quem completou sai." +
                "\nDepois, fazer os próximos passos das 📋 Pendências no início de /assinaturas/.",
            sub: [], origem: { tipo: "assinatura", id: oid } }, autor);
        marcar(dados, "assinCad2701", Date.now()); mudou = true;
    }
    if (!t || t.feito || hoje > DIA_CAD) return mudou;
    var falta = faltaCadastro(as, hoje), novos = {}, sub = [];
    falta.forEach(function (x) { novos[x.txt.slice(0, 120)] = 1; });
    var fixo = "📋 Fazer os próximos passos das Pendências no início de /assinaturas/";
    (t.sub || []).forEach(function (p) {
        /* passo de pessoa: fica se marcado ou se ainda falta igual; os passos que ele escreveu ficam */
        if (/^👤 /.test(p.t) && !p.f && !novos[p.t]) return;
        if (p.t !== fixo) sub.push(p);
        delete novos[p.t];
    });
    falta.forEach(function (x) { var tx = x.txt.slice(0, 120); if (novos[tx]) sub.push({ t: tx, f: false }); });
    var fx = (t.sub || []).filter(function (p) { return p.t === fixo; })[0];
    sub.push(fx || { t: fixo, f: false });
    if (JSON.stringify(sub) !== JSON.stringify(t.sub || [])) { t.sub = sub; mudou = true; }
    return mudou;
}

/* Tudo de uma vez (functions/api/agenda.js) */
export function tarefasAssinaturas(dados, as, autor, hoje) {
    if (!as || !Array.isArray(as.servicos) || !dados || !Array.isArray(dados.tarefas)) return false;
    var m = false;
    if (sincronizarRenovAssin(dados, as, autor, hoje)) m = true;
    if (lembretesAntesAnual(dados, as, hoje)) m = true;
    if (semearPendentesAssin(dados, as, autor, hoje)) m = true;
    if (sincronizarCadastroAssin(dados, as, autor, hoje)) m = true;
    return m;
}
