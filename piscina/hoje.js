/* =========================================================
   /piscina/ — abas ☀️ Hoje, 📊 Painel e 📋 Rotina (Farley, 25/dez/2026)
   Hoje: o que fazer no dia, resumido; tocar num passo abre o "como fazer".
         ✓ de cada passo grava na agenda do site (KV agenda:piscina, a mesma marcação
         da /agenda/, do aviso no celular e do calendário). Sem permissão, fica só no aparelho.
   Painel: última medição (Diário), próximos dias, filtro, 📦 estoque dos produtos
         (piscina:config.estoque), doses de sempre e equipamentos.
   Rotina: a semana (piscina/agenda.js) com o "como fazer" (piscina/como.js).
   ========================================================= */
import { DIAS, tarefasDoDia, hojeBrasilia, INICIO_PADRAO, passosDoDia, semanaDe, PASSO_ALGICIDA } from "/piscina/agenda.js";
import { comoFazer } from "/piscina/como.js";

var SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
var CHAVE_DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
var COR = { 0: "c-dom", 3: "c-qua", 5: "c-sex", 6: "c-sab" };
var ORDEM = [5, 6, 0, 3];                     // a semana começa no geral da sexta
var PRODUTOS = [
    ["cloro-gr", "Cloro granulado (Genclor)"],
    ["pastilha", "Pastilha de cloro (Genclor T-200)"],
    ["ph-mais", "pH+ (elevador de pH)"],
    ["ph-menos", "Redutor de pH"],
    ["ph-certo", "pH Certo (elevador de alcalinidade)"],
    ["alc-menos", "Redutor de alcalinidade"],
    ["clarif", "Clarificante"],
    ["alg-man", "Algicida de manutenção"],
    ["alg-choque", "Algicida de choque"],
    ["borda", "Limpa borda"],
    ["fitas", "Fitas de teste"]
];
var ESTADOS = [["tem", "✅ Tem"], ["pouco", "⚠️ Pouco"], ["acabou", "❌ Acabou"]];

var hoje = hojeBrasilia(), sel = hoje;
var cfg = { inicioSemana1: "", avisos: true, logado: false, mudancas: {}, estoque: {} };
var carregou = false;

function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function D(iso) { var p = iso.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
function mais(iso, n) { var d = D(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dow(iso) { return D(iso).getUTCDay(); }
function br(iso) { return iso.slice(8) + "/" + iso.slice(5, 7); }
function nomeDia(iso) { return SEMANA[dow(iso)] + ", " + br(iso); }
function inicio() { return cfg.inicioSemana1 || INICIO_PADRAO; }
function mud() { return cfg.mudancas || {}; }
function duracao(m) { if (!m) return ""; var h = Math.floor(m / 60), r = m % 60; return h ? h + "h" + (r ? String(r).padStart(2, "0") : "") : r + " min"; }
function toast(t) {
    var x = document.getElementById("pis-toast");
    if (!x) { x = el("div"); x.id = "pis-toast"; x.setAttribute("role", "status"); document.body.appendChild(x); }
    x.textContent = t; x.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(function () { x.hidden = true; }, 2600);
}

/* O que acontece no dia d: a tarefa do plano, uma que a agenda passou para d, ou a de d que foi para outro dia */
function doDia(d) {
    var m = mud(), o = m[d] || {}, t = tarefasDoDia(d, inicio());
    if (t && !(o.para && o.para !== d)) return { t: t, base: d, o: o };
    var r = null;
    Object.keys(m).some(function (k) {
        if (k !== d && (m[k] || {}).para === d) { var tk = tarefasDoDia(k, inicio()); if (tk) { r = { t: tk, base: k, o: m[k], veio: true }; return true; } }
        return false;
    });
    return r || (t ? { t: t, base: d, o: o, saiu: o.para } : null);
}
function feitosDe(x) {
    if (cfg.logado && !cfg.semPermissao) return (x.o && x.o.f) || [];
    try { return JSON.parse(localStorage.getItem("piscina:feitos:" + x.base) || "[]") || []; } catch (e) { return []; }
}
function proximos(de, n) {
    var r = [];
    for (var i = 0; i < 21 && r.length < n; i++) { var d = mais(de, i), x = doDia(d); if (x && !x.saiu) r.push({ dia: d, x: x }); }
    return r;
}

async function apiAgenda(corpo) {
    var r = await fetch("/api/agenda?de=" + hoje + "&ate=" + hoje, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok || d.erro) { var e = new Error(d.erro || "Erro " + r.status); e.status = r.status; throw e; }
    return d;
}
function guardarLocal(x, lista) { try { localStorage.setItem("piscina:feitos:" + x.base, JSON.stringify(lista)); } catch (e) {} }

async function marcarPasso(x, i, f) {
    var lista = feitosDe(x).filter(function (k) { return k !== i; });
    if (f) lista.push(i);
    lista.sort(function (a, b) { return a - b; });
    if (!cfg.logado || cfg.semPermissao) { guardarLocal(x, lista); return; }
    x.o = x.o || {}; x.o.f = lista;
    var m = mud(); m[x.base] = Object.assign(m[x.base] || {}, { f: lista }); cfg.mudancas = m;
    try { await apiAgenda({ acao: "ext", item: "pis-" + x.base, op: "passo", i: i, f: f }); }
    catch (e) {
        if (e.status === 403) { cfg.semPermissao = true; guardarLocal(x, lista); toast("Guardado só neste aparelho (a agenda da piscina é do Farley)."); }
        else toast("⚠️ Não salvou: " + e.message);
    }
}
async function marcarTudo(x, feito) {
    if (!cfg.logado || cfg.semPermissao) { guardarLocal(x, feito ? x.t.tarefas.map(function (_, i) { return i; }) : []); desenharHoje(); return; }
    try {
        await apiAgenda({ acao: "ext", item: "pis-" + x.base, op: "feito", feito: !!feito });
        var m = mud(), o = Object.assign(m[x.base] || {}); if (feito) o.feito = true; else { delete o.feito; delete o.naoFez; }
        m[x.base] = o; x.o = o; cfg.mudancas = m;
        toast(feito ? "✓ Piscina de hoje feita! Já aparece na agenda." : "↩ Desmarcado");
    } catch (e) { toast("⚠️ " + e.message); }
    desenharHoje(); desenharPainel();
}

/* ---------- lista de passos (Hoje e Rotina) ---------- */
function linhaPasso(texto, i, opcoes) {
    var li = el("li", "ps"), como = comoFazer(texto);
    if (opcoes && opcoes.marcavel) {
        var cb = el("input"); cb.type = "checkbox"; cb.className = "ps-ck"; cb.checked = !!opcoes.feito;
        cb.setAttribute("aria-label", "Feito: " + texto);
        li.classList.toggle("done", cb.checked);
        cb.addEventListener("change", function () { li.classList.toggle("done", cb.checked); opcoes.aoMarcar(i, cb.checked); });
        li.appendChild(cb);
    } else li.appendChild(el("span", "ps-n", String(i + 1)));
    if (como) {
        var det = el("details", "ps-det"), sm = el("summary", null, (opcoes && opcoes.rotulo) || texto), inn = el("div", "how-in");
        inn.innerHTML = como; det.appendChild(sm); det.appendChild(inn); li.appendChild(det);
    } else li.appendChild(el("span", "ps-t", (opcoes && opcoes.rotulo) || texto));
    return li;
}

/* ---------- ☀️ Hoje ---------- */
function desenharHoje() {
    var box = document.getElementById("hoje"); if (!box) return;
    box.textContent = "";
    var x = doDia(sel), t = x && !x.saiu ? x.t : null;

    var nav = el("div", "hj-nav");
    var bAnt = el("button", "btn-sm", "‹ Anterior"), bHoje = el("button", "btn-sm", "Hoje"), bProx = el("button", "btn-sm", "Próximo ›");
    [bAnt, bHoje, bProx].forEach(function (b) { b.type = "button"; });
    bAnt.onclick = function () { for (var i = 1; i < 15; i++) { var d = mais(sel, -i), y = doDia(d); if (y && !y.saiu) { sel = d; break; } } desenharHoje(); };
    bProx.onclick = function () { for (var i = 1; i < 15; i++) { var d = mais(sel, i), y = doDia(d); if (y && !y.saiu) { sel = d; break; } } desenharHoje(); };
    bHoje.onclick = function () { sel = hoje; desenharHoje(); };
    bHoje.disabled = sel === hoje;
    nav.appendChild(bAnt); nav.appendChild(el("b", null, sel === hoje ? "Hoje, " + nomeDia(sel).toLowerCase() : nomeDia(sel))); nav.appendChild(bHoje); nav.appendChild(bProx);
    box.appendChild(nav);

    if (!t) {
        var c = el("div", "hj-card hj-livre");
        c.appendChild(el("h2", null, x && x.saiu ? "Passada para " + br(x.saiu) + " pela agenda" : (sel === hoje ? "Hoje não tem tarefa da piscina" : "Dia sem tarefa da piscina")));
        var px = proximos(mais(sel, 1), 1)[0];
        if (px) {
            var p = el("p", null, "Próxima: "); p.appendChild(el("b", null, nomeDia(px.dia) + " às " + ((px.x.o && px.x.o.ini) || px.x.t.hora))); p.appendChild(document.createTextNode(" · " + px.x.t.curto));
            c.appendChild(p);
            var bv = el("button", "btn", "Ver os passos de " + SEMANA[dow(px.dia)].toLowerCase()); bv.type = "button";
            bv.onclick = function () { sel = px.dia; desenharHoje(); };
            c.appendChild(bv);
        }
        box.appendChild(c);
        box.appendChild(todoDia(sel));
        box.appendChild(extras());
        return;
    }

    var feitos = feitosDe(x), passos = passosDoDia(t, x.o), feitoDia = !!(x.o && x.o.feito) && cfg.logado && !cfg.semPermissao;
    var card = el("div", "hj-card " + (COR[t.dia] || ""));
    var top = el("div", "hj-top");
    top.appendChild(el("span", "selo", "Semana " + t.semana));
    if (feitoDia) top.appendChild(el("span", "selo ok", x.o.naoFez ? "✖ Não fiz" : "✓ Feito"));
    if (x.veio) top.appendChild(el("span", "selo warn", "veio de " + br(x.base)));
    card.appendChild(top);
    card.appendChild(el("h2", null, t.curto));
    card.appendChild(el("p", "mut", t.nome + " · " + ((x.o && x.o.ini) || t.hora) + " · cerca de " + duracao(t.minutos) + " · " + passos.length + " passos"));
    var n = passos.filter(function (_, i) { return feitos.indexOf(i) >= 0; }).length;
    var prog = el("div", "hj-prog"), bar = el("div", "bar"), bi = el("i");
    bi.style.width = (passos.length ? n / passos.length * 100 : 0) + "%"; bar.appendChild(bi);
    var cont = el("span", null, n + " de " + passos.length + " feitos");
    prog.appendChild(cont); prog.appendChild(bar); card.appendChild(prog);
    box.appendChild(card);

    var ol = el("ol", "hj-passos");
    passos.forEach(function (s, i) {
        ol.appendChild(linhaPasso(s, i, { marcavel: true, feito: feitos.indexOf(i) >= 0, aoMarcar: function (k, f) {
            marcarPasso(x, k, f).then(function () {
                var m2 = feitosDe(x), q = passos.filter(function (_, j) { return m2.indexOf(j) >= 0; }).length;
                cont.textContent = q + " de " + passos.length + " feitos"; bi.style.width = (q / passos.length * 100) + "%";
                if (q === passos.length && !(x.o && x.o.feito)) toast("Todos os passos marcados. Toque em ✓ Terminei para fechar o dia.");
            });
        } }));
    });
    box.appendChild(ol);
    if (x.o && x.o.nota) box.appendChild(el("p", "hj-nota", "📝 " + x.o.nota));

    var ac = el("div", "acoes");
    var bF = el("button", "btn", feitoDia ? "↩ Desmarcar o dia" : "✓ Terminei"); bF.type = "button";
    bF.onclick = function () { marcarTudo(x, !feitoDia); };
    ac.appendChild(bF);
    var aAg = el("a", "btn-sm", "📅 Mudar dia ou horário"); aAg.href = "/agenda/?seg=piscina#agenda"; ac.appendChild(aAg);
    var aD = el("a", "btn-sm", "📓 Anotar a medição"); aD.href = "#diario"; ac.appendChild(aD);
    box.appendChild(ac);
    if (!cfg.logado || cfg.semPermissao) box.appendChild(el("p", "mut", "As marcações ficam só neste aparelho."));
    box.appendChild(extras());
}

/* Lembretes de todo dia (dia sem tarefa) */
function todoDia(d) {
    var w = el("div", "daily hj-daily");
    var h = horasFiltro(d);
    [["⚙️ Filtro hoje", h ? h + " h na automação" : "conferir a automação"], ["🧊 Pastilha", "flutuador com pastilha na água (tirar antes de entrar)"], ["🍃 Folhas", "peneirar se tiver"]].forEach(function (p) {
        var x = el("div"); x.appendChild(el("b", null, p[0])); x.appendChild(document.createTextNode(p[1])); w.appendChild(x);
    });
    return w;
}
/* Água agora + o que comprar (aparece no Hoje) */
function extras() {
    var w = el("div", "hj-extras");
    var m = ultimaMedicao();
    if (m && (Date.now() - D(m.data).getTime()) < 8 * 86400000) {
        var l = el("p", "hj-agua"); l.appendChild(el("b", null, "Água em " + br(m.data) + ": "));
        m.itens.forEach(function (it) { l.appendChild(el("span", "selo " + it.cls, it.nome + " " + it.txt)); });
        w.appendChild(l);
    }
    var falta = PRODUTOS.filter(function (p) { var e = (cfg.estoque || {})[p[0]]; return e === "pouco" || e === "acabou"; });
    if (falta.length) {
        var c = el("p", "hj-agua"); c.appendChild(el("b", null, "🛒 Comprar: "));
        c.appendChild(document.createTextNode(falta.map(function (p) { return p[1] + ((cfg.estoque[p[0]] === "acabou") ? " (acabou)" : ""); }).join(", ")));
        w.appendChild(c);
    }
    return w;
}

/* ---------- medições do Diário ---------- */
function num(v) { v = String(v == null ? "" : v).replace(",", ".").replace(/[^\d.]/g, ""); var n = parseFloat(v); return isFinite(n) ? n : null; }
function ultimaMedicao() {
    var docs = window.__diarioDocs || [];
    for (var i = 0; i < docs.length; i++) {
        var l = docs[i].leituras || {}, itens = [];
        var c = num(l.cloro), ph = num(l.ph), a = num(l.alcalinidade), cu = num(l.cobre);
        if (c != null) itens.push({ nome: "Cloro", txt: String(l.cloro), cls: c < 1 ? "warn" : c > 3 ? "bad" : "ok", dica: c < 1 ? "baixo: repor" : c > 3 ? "alto: esperar para entrar" : "na faixa" });
        if (ph != null) itens.push({ nome: "pH", txt: String(l.ph), cls: ph < 7.2 || ph > 7.6 ? "warn" : "ok", dica: ph < 7.2 ? "baixo: pH+" : ph > 7.6 ? "alto: redutor" : "na faixa" });
        if (a != null) { var g = a > 30 ? a / 10 : a; itens.push({ nome: "Alcalinidade", txt: a > 30 ? String(l.alcalinidade) : l.alcalinidade + " gotas", cls: g < 10 || g > 12 ? "warn" : "ok", dica: g < 10 ? "baixa: pH Certo" : g > 12 ? "alta: esperar" : "na faixa" }); }
        if (cu != null) itens.push({ nome: "Cobre", txt: String(l.cobre), cls: cu > 0.5 ? "bad" : "ok", dica: cu > 0.5 ? "alto: tirar o ionizador solar" : cu < 0.3 ? "normal (algicida liberado)" : "na faixa" });
        if (itens.length) return { data: docs[i].data, itens: itens, analise: docs[i].analise || null };
    }
    return null;
}

/* ---------- filtro ---------- */
function horasFiltro(d) {
    var k = CHAVE_DIA[dow(d)], st = window.__cfgFiltro ? window.__cfgFiltro() : null;
    if (st && st.horas && st.horas[k] != null) return String(st.horas[k]).replace(".", ",");
    var id = window.__filtroIdeal || {};
    return id[k] != null ? String(id[k]) : "";
}

/* ---------- 📊 Painel ---------- */
function cartao(titulo, sub) {
    var c = el("section", "pn"); var h = el("h3", null, titulo); c.appendChild(h);
    if (sub) c.appendChild(el("p", "mut", sub));
    return c;
}
function desenharPainel() {
    var box = document.getElementById("painel"); if (!box) return;
    box.textContent = "";

    /* 🧪 Água */
    var m = ultimaMedicao();
    var cA = cartao("🧪 Água", m ? "Última medição: " + nomeDia(m.data) : "");
    if (m) {
        var g = el("div", "pn-med");
        m.itens.forEach(function (it) { var t = el("div", "pn-v " + it.cls); t.appendChild(el("span", null, it.nome)); t.appendChild(el("b", null, it.txt)); t.appendChild(el("small", null, it.dica)); g.appendChild(t); });
        cA.appendChild(g);
        if (m.analise && m.analise.resumo) { var dt = el("details", "pn-det"); dt.appendChild(el("summary", null, "Análise da IA")); dt.appendChild(el("p", null, m.analise.resumo)); cA.appendChild(dt); }
    } else cA.appendChild(el("p", "mut", window.__diarioSemLogin ? "Entre no 📓 Diário para ver as medições." : "Nenhuma medição no Diário ainda."));
    var aDi = el("a", "btn-sm", "📓 Nova medição"); aDi.href = "#diario"; cA.appendChild(aDi);
    box.appendChild(cA);

    /* 📅 Próximos dias */
    var cP = cartao("📅 Próximos dias");
    var ul = el("ul", "pn-lista");
    proximos(hoje, 5).forEach(function (p) {
        var li = el("li"), o = p.x.o || {};
        var b = el("button", "pn-dia " + (COR[p.x.t.dia] || "")); b.type = "button";
        b.appendChild(el("b", null, (p.dia === hoje ? "Hoje" : SEMANA[dow(p.dia)]) + " " + br(p.dia)));
        b.appendChild(el("span", null, ((o.ini) || p.x.t.hora) + " · " + p.x.t.curto));
        if (o.feito) b.appendChild(el("span", "selo ok", o.naoFez ? "✖" : "✓"));
        b.onclick = function () { sel = p.dia; window.__abrirAba("hoje", true); desenharHoje(); };
        li.appendChild(b); ul.appendChild(li);
    });
    cP.appendChild(ul);
    box.appendChild(cP);

    /* ⚙️ Filtro */
    var cF = cartao("⚙️ Filtro");
    var hh = horasFiltro(hoje);
    var big = el("p", "pn-big"); big.appendChild(el("b", null, hh ? hh + " h" : "—")); big.appendChild(el("span", null, " hoje (" + SEMANA[dow(hoje)].toLowerCase() + ")"));
    cF.appendChild(big);
    var semana = el("p", "mut", CHAVE_DIA.map(function (k, i) { var st = window.__cfgFiltro ? window.__cfgFiltro() : null; var v = st && st.horas && st.horas[k] != null ? st.horas[k] : (window.__filtroIdeal || {})[k]; return SEMANA[i].slice(0, 3) + " " + (v == null ? "—" : String(v).replace(".", ",")) + "h"; }).join(" · "));
    cF.appendChild(semana);
    cF.appendChild(el("p", "mut", "Válvula Epex sempre em FILTRAR no dia a dia. Manômetro no vermelho: fazer o LAVAR."));
    var aF = el("a", "btn-sm", "Ajustar horas"); aF.href = "#automacao"; cF.appendChild(aF);
    box.appendChild(cF);

    /* 📦 Produtos */
    var cE = cartao("📦 Produtos e estoque", cfg.estoqueEm ? "Conferido em " + new Date(cfg.estoqueEm).toLocaleDateString("pt-BR") + ". Conferir toda sexta." : "Conferir toda sexta, no geral.");
    var falta = PRODUTOS.filter(function (p) { var e = (cfg.estoque || {})[p[0]]; return e === "pouco" || e === "acabou"; });
    cE.appendChild(el("p", "pn-resumo " + (falta.length ? "warn" : "ok"), falta.length ? "🛒 Comprar: " + falta.map(function (p) { return p[1]; }).join(", ") : "Nada marcado como acabando."));
    var det = el("details", "pn-det"); det.appendChild(el("summary", null, "Marcar o que tem"));
    var tb = el("div", "pn-est");
    PRODUTOS.forEach(function (p) {
        var row = el("div", "pn-er"); row.appendChild(el("span", null, p[1]));
        var gp = el("div", "seg");
        ESTADOS.forEach(function (e) {
            var b = el("button", null, e[1]); b.type = "button";
            b.setAttribute("aria-pressed", (cfg.estoque || {})[p[0]] === e[0] ? "true" : "false");
            b.onclick = function () { salvarEstoque(p[0], (cfg.estoque || {})[p[0]] === e[0] ? "" : e[0]); };
            gp.appendChild(b);
        });
        row.appendChild(gp); tb.appendChild(row);
    });
    det.appendChild(tb);
    if (abertoEstoque) det.open = true;
    det.addEventListener("toggle", function () { abertoEstoque = det.open; });
    cE.appendChild(det);
    box.appendChild(cE);

    /* 💧 Doses de sempre */
    var cD = cartao("💧 Doses de sempre", "27 mil litros · só Genco");
    var ud = el("ul", "pn-doses");
    [["Choque (domingo)", "300 g de cloro granulado com cloro 1; 400 g com 0,5 ou menos, turva ou chuva"],
     ["Repor cloro", "70 g com cloro abaixo de 1"],
     ["Clarificante (domingo)", "40 ml (80 ml se turva)"],
     ["Algicida de manutenção", "65 ml na quarta da Semana 1 (a cada 15 dias)"],
     ["pH Certo", "500 g por gota abaixo de 10 (100)"],
     ["pH+ / redutor", "dose do rótulo, aos poucos"]].forEach(function (d) {
        var li = el("li"); li.appendChild(el("b", null, d[0] + ": ")); li.appendChild(document.createTextNode(d[1])); ud.appendChild(li);
    });
    cD.appendChild(ud);
    var aDo = el("a", "btn-sm", "Tabela completa"); aDo.href = "#doses"; cD.appendChild(aDo);
    box.appendChild(cD);

    /* 🔧 Equipamentos */
    var cQ = cartao("🔧 Equipamentos");
    var uq = el("ul", "pn-doses");
    if (hoje <= "2027-01-06") uq.appendChild(el("li", "destaque", "🆕 Bomba nova Dancor PF-17 (1/2 cv) chega por volta de 28 a 30/12."));
    ["Filtro de areia Epex AV 3 (40 kg de areia, até 40 m³)", "Válvula: FILTRAR, LAVAR, FILTRAR AO ESGOTO, ASPIRAR AO ESGOTO / DRENAR, RECIRCULAR, FECHAR", "2 ionizadores: solar flutuante e na tubulação depois do filtro", "Sem skimmer: peneira para o que boia"].forEach(function (s) { uq.appendChild(el("li", null, s)); });
    cQ.appendChild(uq);
    var a3 = el("a", "btn-sm", "🧊 Ver a casa de máquinas"); a3.href = "#casa"; cQ.appendChild(a3);
    box.appendChild(cQ);
}
var abertoEstoque = false;
async function salvarEstoque(id, valor) {
    var novo = Object.assign({}, cfg.estoque || {});
    if (valor) novo[id] = valor; else delete novo[id];
    var antes = cfg.estoque; cfg.estoque = novo; abertoEstoque = true; desenharPainel();
    try {
        var r = await fetch("/api/piscina/config", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "estoque", estoque: novo }) });
        var d = await r.json().catch(function () { return {}; });
        if (!d.ok) throw new Error(d.erro || "Erro " + r.status);
        cfg.estoque = d.config.estoque; cfg.estoqueEm = d.config.estoqueEm;
    } catch (e) { cfg.estoque = antes; toast("⚠️ Não salvou: " + e.message); }
    desenharPainel(); desenharHoje();
}

/* ---------- 📋 Rotina ---------- */
function desenharRotina() {
    var box = document.getElementById("rotina"); if (!box) return;
    box.textContent = "";
    var qua = hoje; while (dow(qua) !== 3) qua = mais(qua, 1);
    var sem = semanaDe(qua, inicio());
    box.appendChild(el("p", "mut", "A próxima quarta (" + br(qua) + ") é da Semana " + sem + (sem === 1 ? ": tem algicida." : ": sem algicida.")));
    ORDEM.forEach(function (k) {
        var d = DIAS[k], art = el("article", "day rt-dia " + COR[k]);
        var h = el("div", "day-h"); h.appendChild(el("h3", null, d.nome)); h.appendChild(el("small", null, d.curto + " · " + d.hora + " · cerca de " + duracao(d.minutos)));
        art.appendChild(h);
        var ol = el("ol", "hj-passos rt-passos");
        d.tarefas.forEach(function (s, i) { ol.appendChild(linhaPasso(s, i)); });
        if (k === 3) ol.appendChild(linhaPasso(PASSO_ALGICIDA, d.tarefas.length, { rotulo: PASSO_ALGICIDA + " (só na Semana 1)" }));
        art.appendChild(ol);
        box.appendChild(art);
    });
}

async function carregar() {
    try {
        var r = await fetch("/api/piscina/config", { credentials: "same-origin", cache: "no-store" });
        if (r.ok) cfg = Object.assign(cfg, await r.json());
    } catch (e) {}
    carregou = true;
    desenharHoje(); desenharPainel(); desenharRotina();
}
window.addEventListener("diario-atualizado", function () { if (carregou) { desenharPainel(); desenharHoje(); } });
window.addEventListener("diario-sem-login", function () { if (carregou) desenharPainel(); });
window.addEventListener("piscina-cfg", carregar);
window.addEventListener("diario-login", carregar);
desenharRotina();
carregar();
