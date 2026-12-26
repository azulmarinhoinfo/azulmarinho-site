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

/* =========================================================
   🌊→📋 26/dez/2026: a rotina virou tarefas da agenda (grupo 🌊 Piscina). Com cfg.tarefas, tudo aqui
   (Hoje, Painel e Rotina) lê essas tarefas (cfg.rotina, de /api/piscina/config): dia, horário, repetição e
   passos são os da tarefa, mudados em ✏️ Editar (a mesma tela de todas as tarefas). ✓ de um passo e ✓ Terminei
   gravam na própria tarefa (/api/agenda "sub" e "feito"; repete → a próxima vez aparece sozinha).
   ========================================================= */
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
function modoTarefas() { return !!(cfg.tarefas && Array.isArray(cfg.rotina)); }
function ultDiaMes(dt) { return new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate(); }
function somarT(dia, rep, dias, cada) {
    dias = (dias || []).map(Number);
    if (cada > 1 && !dias.length) { var y = dia; for (var k = 0; k < Math.min(cada, 12); k++) y = somarT(y, rep); return y; }
    var x = D(dia);
    if (dias.length && (rep === "semana" || rep === "mes")) {
        for (var i = 0; i < 400; i++) {
            x = new Date(x.getTime() + 864e5);
            if (rep === "semana" ? dias.indexOf(x.getUTCDay()) >= 0 : dias.some(function (n) { return Math.min(n, ultDiaMes(x)) === x.getUTCDate(); })) return x.toISOString().slice(0, 10);
        }
        return dia;
    }
    if (rep === "dia") return mais(dia, 1);
    if (rep === "semana") return mais(dia, 7);
    if (rep === "mes") { x.setUTCMonth(x.getUTCMonth() + 1); return x.toISOString().slice(0, 10); }
    if (rep === "ano") { x.setUTCFullYear(x.getUTCFullYear() + 1); return x.toISOString().slice(0, 10); }
    return dia;
}
function utilT(d, modo) { if (modo !== "antes" && modo !== "depois") return d; for (var i = 0; i < 6 && (dow(d) === 0 || dow(d) === 6); i++) d = mais(d, modo === "antes" ? -1 : 1); return d; }
function serieAg(t) { return t.agBase ? (t.agBase.sem ? null : t.agBase) : (t.ag || null); }
/* As vezes da tarefa até "ate": a vez atual (a que se marca) e as próximas da repetição */
function vezesT(t, ate) {
    var r = [], cur = t.ag ? t.ag.dia : t.prazo;
    if (t.feito) return DIA_OK.test(cur || "") ? [{ dia: cur, feita: true, ini: t.ag && t.ag.ini, fim: t.ag && t.ag.fim }] : [];
    if (DIA_OK.test(cur || "")) r.push({ dia: cur, atual: true, ini: t.ag && t.ag.ini, fim: t.ag && t.ag.fim });
    if (!t.repete) return r;
    var sa = serieAg(t), base = sa ? sa.dia : (t.prazoBase ? t.prazoBase.prazo : t.prazo), d = base;
    if (!DIA_OK.test(base || "")) return r;
    for (var i = 0; i < 400; i++) {
        var n = t.repete === "datas" ? ((t.repDatas || []).filter(function (x) { return x > d; })[0] || "") : somarT(d, t.repete, t.repDias, t.repCada);
        if (!n || n <= d || n > ate || (t.repAte && n > t.repAte)) break;
        d = n;
        var du = utilT(d, t.repUtil);
        if (du > cur) r.push({ dia: du, ini: sa && sa.ini, fim: sa && sa.fim });
    }
    return r;
}
function minDe(h) { var p = String(h || "").split(":"); return +p[0] * 60 + +p[1]; }
function semPrefixo(x) { return String(x || "").replace(/^🌊\s*Piscina:\s*/i, ""); }
function doDiaT(d) {
    var partes = [];
    (cfg.rotina || []).forEach(function (t) {
        vezesT(t, d).forEach(function (v) { if (v.dia === d) partes.push({ t: t, v: v }); });
    });
    if (!partes.length) return null;
    partes.sort(function (a, b) { return String(a.v.ini || "99").localeCompare(String(b.v.ini || "99")); });
    var passos = [], mapa = [], f = [], ini = "", fim = "";
    partes.forEach(function (p, k) {
        if (p.v.ini && (!ini || p.v.ini < ini)) ini = p.v.ini;
        if (p.v.fim && (!fim || p.v.fim > fim)) fim = p.v.fim;
        (p.t.sub || []).forEach(function (s, si) {
            if ((p.v.atual || p.v.feita) && s.f) f.push(passos.length);
            mapa.push([k, si]); passos.push(s.t);
        });
    });
    var minutos = ini && fim ? Math.max(minDe(fim) - minDe(ini), 0) : partes.reduce(function (a, p) { return a + (p.t.min || 0); }, 0);
    var tt = { dia: dow(d), nome: partes.map(function (p) { return semPrefixo(p.t.t); }).join(" + "), curto: partes.map(function (p) { return semPrefixo(p.t.t); }).join(" + "),
        hora: ini || "", minutos: minutos, semana: semanaDe(d, inicio()), tarefas: passos };
    var feito = partes.every(function (p) { return p.v.feita; });
    return { t: tt, base: d, o: { f: f, feito: feito, naoFez: feito && partes.some(function (p) { return p.t.naoFez; }), ini: ini }, partes: partes, mapa: mapa };
}

/* O que acontece no dia d: a tarefa do plano, uma que a agenda passou para d, ou a de d que foi para outro dia */
function doDia(d) {
    if (modoTarefas()) return doDiaT(d);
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
    if (modoTarefas() && x.partes && cfg.logado && !cfg.semPermissao) {
        var mp = x.mapa[i], pt = mp && x.partes[mp[0]];
        if (!pt) return;
        if (!pt.v.atual && !pt.v.feita) { toast("Essa vez ainda não chegou. Marque os passos no dia dela."); desenharHoje(); return; }
        try {
            await apiAgenda({ acao: "sub", id: pt.t.id, i: mp[1], f: !!f });
            if (pt.t.sub[mp[1]]) pt.t.sub[mp[1]].f = !!f;
            x.o.f = (x.o.f || []).filter(function (k) { return k !== i; }); if (f) x.o.f.push(i);
        } catch (e) { toast("⚠️ Não salvou: " + e.message); }
        return;
    }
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
    if (modoTarefas() && x.partes && cfg.logado && !cfg.semPermissao) {
        var alvo = x.partes.filter(function (p) { return feito ? p.v.atual : p.v.feita; });
        if (!alvo.length) { toast(feito ? "Essa vez ainda não chegou. Marque no dia dela." : "Nada para desmarcar."); return; }
        try {
            for (var k = 0; k < alvo.length; k++) await apiAgenda({ acao: "feito", id: alvo[k].t.id, feito: !!feito, passos: "recomecar" });
            toast(feito ? "✓ Piscina feita! A próxima vez já está na agenda." : "↩ Desmarcado");
        } catch (e) { toast("⚠️ " + e.message); }
        await carregar();
        return;
    }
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
    if (modoTarefas() && x.partes) x.partes.forEach(function (p) {
        var aE = el("a", "btn-sm", "✏️ Editar" + (x.partes.length > 1 ? ": " + semPrefixo(p.t.t) : " (dia, horário, repetição, passos)"));
        aE.href = "/agenda/?seg=piscina&tf=" + encodeURIComponent(p.t.id) + "#tarefas"; ac.appendChild(aE);
    });
    else { var aAg = el("a", "btn-sm", "📅 Mudar dia ou horário"); aAg.href = "/agenda/?seg=piscina#agenda"; ac.appendChild(aAg); }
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
var SEM_C = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
function textoRepT(t) {
    var d = t.repDias || [], c = t.repCada > 1 ? t.repCada : 0;
    if (t.repete === "semana") return d.length ? "toda " + d.map(function (x) { return SEM_C[x]; }).join(", ") : c ? "a cada " + c + " semanas" : "toda semana";
    if (t.repete === "mes") return d.length ? "dias " + d.join(", ") + " do mês" : c ? "a cada " + c + " meses" : "todo mês";
    if (t.repete === "dia") return c ? "a cada " + c + " dias" : "todo dia";
    if (t.repete === "ano") return "todo ano";
    if (t.repete === "datas") return "em datas escolhidas";
    return "não repete";
}
function desenharRotinaT(box) {
    box.appendChild(el("p", "mut", "Estas são as tarefas da piscina na agenda. Toque em ✏️ Editar para mudar o dia, o horário, a repetição ou os passos: muda aqui, na agenda e no aviso do celular."));
    var l = (cfg.rotina || []).filter(function (t) { return !t.feito; }).map(function (t) { return { t: t, prox: (vezesT(t, mais(hoje, 120))[0] || {}).dia || "9999" }; })
        .sort(function (a, b) { return a.prox < b.prox ? -1 : a.prox > b.prox ? 1 : 0; });
    if (!l.length) box.appendChild(el("p", "mut", "Nenhuma tarefa da piscina aberta."));
    l.forEach(function (o) {
        var t = o.t, sa = serieAg(t) || t.ag || {}, art = el("article", "day rt-dia " + (COR[dow(o.prox !== "9999" ? o.prox : hoje)] || ""));
        var h = el("div", "day-h"); h.appendChild(el("h3", null, semPrefixo(t.t)));
        h.appendChild(el("small", null, "🔁 " + textoRepT(t) + (sa.ini ? " · " + sa.ini + (sa.fim ? "–" + sa.fim : "") : "") + (o.prox !== "9999" ? " · próxima " + nomeDia(o.prox).toLowerCase() : "")));
        art.appendChild(h);
        var ol = el("ol", "hj-passos rt-passos");
        (t.sub || []).forEach(function (s, i) { ol.appendChild(linhaPasso(s.t, i)); });
        art.appendChild(ol);
        var a = el("a", "btn-sm", "✏️ Editar"); a.href = "/agenda/?seg=piscina&tf=" + encodeURIComponent(t.id) + "#tarefas"; art.appendChild(a);
        box.appendChild(art);
    });
    var an = el("a", "btn-sm", "➕ Nova tarefa da piscina"); an.href = "/agenda/?seg=piscina#tarefas"; box.appendChild(an);
}
function desenharRotina() {
    var box = document.getElementById("rotina"); if (!box) return;
    box.textContent = "";
    if (modoTarefas()) { desenharRotinaT(box); return; }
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
    window.__pisDoDia = function (d) { var x = doDia(d); return x && !x.saiu ? x : null; };
    desenharHoje(); desenharPainel(); desenharRotina();
    window.dispatchEvent(new Event("piscina-rotina"));
}
window.addEventListener("diario-atualizado", function () { if (carregou) { desenharPainel(); desenharHoje(); } });
window.addEventListener("diario-sem-login", function () { if (carregou) desenharPainel(); });
window.addEventListener("piscina-cfg", carregar);
window.addEventListener("diario-login", carregar);
desenharRotina();
carregar();
