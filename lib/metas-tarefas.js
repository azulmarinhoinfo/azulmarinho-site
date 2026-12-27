/* =========================================================
   🎯→📋 Metas do Financeiro viram tarefas da agenda (Farley, 26/dez/2026)
   "Eu cadastrei metas, deve aparecer como um grupo Metas lá nas tarefas: aí eu vou na Rotina, filtro por Metas,
    vejo as mais importantes e defino uma data se eu quiser."
   Cada meta aberta tem UMA tarefa (origem { tipo: "meta", id }):
     - grupo 💰 Financeiro › subcategoria 🎯 Metas, e também nos grupos de destino da meta (meta.dest: ex. 💻 Informática ›
       Laboratório), então aparece no filtro de cada um e dentro de cada segmento;
     - de quem é: meta.quem "eu" (Farley: 🔒 a Nayane vê só "Ocupado", ou ela vê se meta.particular === false), "ela" (Nayane) ou "ambos" (👥);
     - prioridade e ⭐ importante: as mesmas da meta (m.pr de 0 a 3, igual às tarefas, e m.flag);
     - sem data, até a meta ganhar "Quero até" (prazo) ou ele pôr uma data na própria tarefa (a data dele fica);
     - kit (meta.itens): cada item vira um passo.
   Meta concluída → tarefa concluída; meta reaberta → tarefa reaberta; meta apagada → tarefa (aberta) sai.
   Se ele apagar a tarefa na agenda, ela não volta sozinha (meta.tarefa guarda que já teve), a não ser que mude a meta.
   E uma vez só: a tarefa "🎯 Revisar as metas" (Farley e Nayane), todo 1º domingo do mês.
   E uma vez só (Farley, 26/dez/2026): "🎯 Iniciar metas do mês", no domingo antes de cada promoção da Shopee
   (domingo antes de 1/1, de 2/2 ... de 12/12; se o N/N cair num domingo, o domingo anterior). Repete em "📆 datas escolhidas" (60 datas, 5 anos).
   ========================================================= */

function normG(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
function oid(id) { var s = String(id || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(-40); return s.length >= 3 ? s : (s + "met").slice(0, 3); }
function rs(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
var MARCA = "🎯 Meta do Financeiro";

export function grupoMetas(dados, novoIdT) {
    var g = dados.listas.filter(function (l) { return l.id === "financeiro"; })[0] || dados.listas.filter(function (l) { return normG(l.nome) === "financeiro"; })[0];
    if (!g) { g = { id: dados.listas.some(function (l) { return l.id === "financeiro"; }) ? novoIdT() : "financeiro", nome: "Financeiro", icone: "💰", cor: "#16A34A", subs: [], criadoPor: "admin" }; dados.listas.push(g); }
    if (!Array.isArray(g.subs)) g.subs = [];
    var sb = g.subs.filter(function (x) { return /^metas?$/.test(normG(x.nome)) || /^metas? financeiras?$/.test(normG(x.nome)); })[0];
    if (!sb) { sb = { id: novoIdT(), nome: "Metas" }; g.subs.push(sb); }
    return { g: g, sb: sb };
}
function primeiroDomingo(hoje) {
    var y = +hoje.slice(0, 4), m = +hoje.slice(5, 7) - 1;
    for (var k = 0; k < 2; k++) {
        var p = new Date(Date.UTC(y, m + k, 1)); p.setUTCDate(1 + ((7 - p.getUTCDay()) % 7));
        var d = p.toISOString().slice(0, 10); if (d >= hoje) return d;
    }
    return hoje;
}
function nayane(pessoas) {
    var l = (pessoas || []).filter(function (p) { return p && p.id && p.id !== "admin" && !p.agente; });
    return (l.filter(function (p) { return /nayane/i.test(p.nome || ""); })[0] || l[0] || {}).id || "";
}

/* 🛒 Os próximos n domingos antes do dia N/N (promoção da Shopee do mês N), a partir de hoje */
export function domingosShopee(hoje, n) {
    var r = [], y = +hoje.slice(0, 4), m0 = +hoje.slice(5, 7) - 1;
    for (var k = 0; r.length < n && k < n + 14; k++) {
        var mm = (m0 + k) % 12, yy = y + Math.floor((m0 + k) / 12);
        var d = new Date(Date.UTC(yy, mm, mm + 1)), w = d.getUTCDay();
        d.setUTCDate(d.getUTCDate() - (w === 0 ? 7 : w));
        var s = d.toISOString().slice(0, 10); if (s >= hoje) r.push(s);
    }
    return r;
}
/* 🎯 Iniciar metas do mês (uma vez; se já existe, não faz nada). Devolve true se criou. */
export function iniciarMetasDoMes(dados, novaTarefa, novoIdT, autor, hoje) {
    if (dados.tarefas.some(function (x) { return x.origem && x.origem.tipo === "meta" && x.origem.id === "iniciar"; })) return false;
    var gs = grupoMetas(dados, novoIdT), ds = domingosShopee(hoje, 60);
    if (!ds.length) return false;
    var t = novaTarefa({ t: "🎯 Iniciar metas do mês", nota: "Domingo antes da promoção da Shopee (1/1, 2/2 ... 12/12): escolher as metas e compras do mês em /financeiro/#metas e pôr data nas que vão para este mês.",
        lista: gs.g.id, subcat: gs.sb.id, resp: "admin", repete: "datas", repDatas: ds, prazo: ds[0], origem: { tipo: "meta", id: "iniciar" } });
    t.id = novoIdT(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    return true;
}

/* Acerta as tarefas de todas as metas (ou só de uma: soId). Devolve true se mudou algo em dados (agenda:dados). */
export function sincronizarMetas(dados, cfg, novaTarefa, novoIdT, autor, hoje, pessoas, soId) {
    var mudou = false, gs = grupoMetas(dados, novoIdT), idsVivos = { revisar: 1, iniciar: 1 };
    var ela = nayane(pessoas), listas = {};
    dados.listas.forEach(function (l) { listas[l.id] = l; });
    (cfg.metas || []).forEach(function (m) {
        var o = oid(m.id); idsVivos[o] = 1;
        if (soId && m.id !== soId) return;
        var t = dados.tarefas.filter(function (x) { return x.origem && x.origem.tipo === "meta" && x.origem.id === o; })[0];
        if (m.feita) {
            if (t && !t.feito) { t.feito = true; t.feitoEm = Date.now(); t.feitoPor = autor || ""; t.feitoMeta = true; mudou = true; }
            return;
        }
        if (!t && m.tarefa && !soId) return;         // ele apagou a tarefa na agenda: só volta se mudar a meta
        var resp = m.quem === "ambos" ? "ambos" : m.quem === "ela" && ela ? ela : "admin";
        var prio = m.pr != null ? Math.max(0, Math.min(3, +m.pr || 0)) : m.prio === 1 ? 3 : m.prio === 3 ? 1 : 0;
        var falta = Math.max(0, (m.alvo || 0) - (m.hist || []).reduce(function (s, h) { return s + h.v; }, 0));
        var nota = MARCA + (m.alvo ? ": custa " + rs(m.alvo) + ", falta " + rs(falta) : "") + (m.mensal ? " · guardando " + rs(m.mensal) + " por mês" : "") +
            ". Mude valor, prioridade e destino em /financeiro/#metas; a data dá para pôr aqui." + (m.obs ? "\n📝 " + m.obs : "");
        var outras = (m.dest || []).filter(function (d) { return listas[d.lista] && !(d.lista === gs.g.id && d.subcat === gs.sb.id); })
            .map(function (d) { return { lista: d.lista, subcat: (listas[d.lista].subs || []).some(function (x) { return x.id === d.subcat; }) ? d.subcat : "" }; }).slice(0, 6);
        var passos = (m.itens || []).map(function (i) { return { t: (i.nome + (i.v ? " · " + rs(i.v) : "")).slice(0, 120), f: !!i.ok }; });
        if (!t) {
            t = novaTarefa({ t: ("🎯 " + m.nome).slice(0, 200), nota: nota, lista: gs.g.id, subcat: gs.sb.id, outras: outras, resp: resp, prio: prio, flag: !!m.flag, prazo: m.prazo || "",
                privada: resp === "admin" && m.particular !== false, sub: passos, origem: { tipo: "meta", id: o } });
            t.id = novoIdT(); t.criadoPor = "admin"; t.autor = autor || ""; t.criadoEm = Date.now(); t.feito = false;
            dados.tarefas.push(t); m.tarefa = t.id; mudou = true;
            return;
        }
        m.tarefa = t.id;
        function muda(k, v) { if (JSON.stringify(t[k]) !== JSON.stringify(v)) { if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete t[k]; else t[k] = v; mudou = true; } }
        if (t.feito && t.feitoMeta) { t.feito = false; delete t.feitoEm; delete t.feitoPor; delete t.feitoMeta; delete t.naoFez; mudou = true; }
        muda("t", ("🎯 " + m.nome).slice(0, 200));
        if (String(t.nota || "").indexOf(MARCA) === 0) muda("nota", nota);
        muda("lista", gs.g.id); muda("subcat", gs.sb.id); muda("outras", outras);
        muda("resp", resp); if (resp === "admin" && m.particular !== false) muda("privada", true); else muda("privada", undefined);
        muda("prio", prio); muda("flag", m.flag ? true : undefined);
        if (m.prazo && !t.ag) muda("prazo", m.prazo);
        if ((m.itens || []).length) muda("sub", passos.map(function (p) { var a = (t.sub || []).filter(function (x) { return x.t === p.t; })[0]; return a ? Object.assign({}, a, { f: p.f || !!a.f }) : p; }));
    });
    /* meta apagada: a tarefa aberta sai */
    var antes = dados.tarefas.length;
    dados.tarefas = dados.tarefas.filter(function (x) { return !(x.origem && x.origem.tipo === "meta" && !idsVivos[x.origem.id] && !x.feito); });
    if (dados.tarefas.length !== antes) mudou = true;
    /* uma vez: 🎯 Revisar as metas, todo 1º domingo do mês, Farley e Nayane */
    if (!(dados.feitos || {}).revMetas) {
        if (!dados.tarefas.some(function (x) { return x.origem && x.origem.tipo === "meta" && x.origem.id === "revisar"; })) {
            var r = novaTarefa({ t: "🎯 Revisar as metas (Farley e Nayane)", nota: "Todo 1º domingo do mês: ver as metas no Financeiro (/financeiro/#metas), o que guardar, o que comprar e as prioridades.",
                lista: gs.g.id, subcat: gs.sb.id, resp: "ambos", repete: "mes", repSem: [1, 0], prazo: primeiroDomingo(hoje), origem: { tipo: "meta", id: "revisar" } });
            r.id = novoIdT(); r.criadoPor = "admin"; r.autor = autor || ""; r.criadoEm = Date.now(); r.feito = false;
            dados.tarefas.push(r);
        }
        dados.feitos = Object.assign({}, dados.feitos, { revMetas: Date.now() });
        mudou = true;
    }
    return mudou;
}

/* =========================================================
   📋→🎯 A tarefa manda na meta (Farley, 27/dez/2026: "quando eu mudei lá na tarefa, não era para estar mudando aqui na meta?")
   Mudou o nome ou os passos da tarefa de uma meta (na agenda), a meta do Financeiro fica igual:
     - nome da meta = nome da tarefa (sem o 🎯 do começo);
     - itens do kit = passos da tarefa, na mesma ordem (passo feito = item ✓). "Nome · R$ 12,50" no passo vira o valor do item.
       Item que já existia com o mesmo nome guarda o id, o link e a prioridade.
   Devolve true se a meta mudou. Não mexe nas rotinas Revisar/Iniciar metas.
   ========================================================= */
export function chaveMetaTarefa(t) {
    if (!t || !t.origem || t.origem.tipo !== "meta" || /^(revisar|iniciar)$/.test(t.origem.id || "")) return "";
    return JSON.stringify([t.t, (t.sub || []).map(function (s) { return [s.t, !!s.f]; })]);
}
function valorRs(s) { var n = parseFloat(String(s || "").replace(/\./g, "").replace(",", ".")); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; }
/* juntar = true (uma vez, 27/dez/2026): não tira item; o que a meta tinha e a tarefa não tem fica no fim */
export function metaDaTarefa(cfg, t, juntar) {
    if (!chaveMetaTarefa(t)) return false;
    var m = (cfg.metas || []).filter(function (x) { return oid(x.id) === t.origem.id; })[0];
    if (!m) return false;
    var antes = JSON.stringify([m.nome, m.itens || []]);
    var nome = String(t.t || "").replace(/^\s*🎯\s*/u, "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (nome) m.nome = nome;
    var velhos = (m.itens || []).slice(), usados = {};
    m.itens = (t.sub || []).slice(0, 30).map(function (s) {
        var txt = String(s.t || "").replace(/\s+/g, " ").trim(), v = 0, mm = txt.match(/^(.*?)\s*·\s*R\$\s*([\d.]+(?:,\d{1,2})?)$/);
        if (mm) { txt = mm[1].trim(); v = valorRs(mm[2]); }
        txt = txt.slice(0, 80);
        if (!txt) return null;
        var a = velhos.filter(function (i) { return !usados[i.id] && normG(i.nome) === normG(txt); })[0];
        var id = a ? a.id : "";
        while (!id || usados[id] || velhos.some(function (i) { return i.id === id && i !== a; })) id = Math.random().toString(36).slice(2, 8) + "i";
        usados[id] = 1;
        return { id: id, nome: txt, v: mm ? v : a ? a.v || 0 : 0, link: a ? a.link || "" : "", ok: !!s.f, pr: a ? a.pr || 0 : 0 };
    }).filter(Boolean);
    if (juntar) velhos.forEach(function (i) { if (!usados[i.id] && m.itens.length < 30) { usados[i.id] = 1; m.itens.push(i); } });
    return JSON.stringify([m.nome, m.itens]) !== antes;
}
