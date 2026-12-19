/* =========================================================
   🔎 PESQUISA INTELIGENTE — a MESMA em todo o site (19/dez, Farley: "deixa a pesquisa mais inteligente possível").
   - Acha no MEIO do texto (não só no começo): "silva" acha "João da Silva".
   - Sem acento e sem maiúscula: "joao" acha "João".
   - Várias palavras, em qualquer ordem: "maria festa" acha "Festa da Maria".
   - Telefone com ou sem traço/espaço/parênteses: "988836857" acha "(31) 98883-6857".
   - Tolera um errinho de digitação (1 letra trocada/faltando/sobrando em palavras de 4+ letras): "fraudinha" acha "Fraldinha".
   - As listas de sugestões (os campos que sugerem nomes enquanto digita) também usam esta busca,
     porque no iPhone a sugestão do navegador só achava pelo começo.
   Uso: Busca.bate(textoOuLista, consulta) -> true/false;  Busca.pontos(...) -> número (maior = melhor).
   ========================================================= */
(function () {
    var PARADAS = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, em: 1, na: 1, no: 1, para: 1, pra: 1, com: 1 };
    function norm(t) {
        if (Array.isArray(t)) t = t.join(" ");
        return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
            .replace(/ç/g, "c").replace(/[^a-z0-9@.]+/g, " ").replace(/\s+/g, " ").trim();
    }
    function palavras(q) {
        var l = norm(q).split(" ").filter(Boolean);
        var sem = l.filter(function (w) { return !PARADAS[w]; });
        return sem.length ? sem : l;
    }
    /* distância de edição pequena (até "max"), rápida */
    function perto(a, b, max) {
        if (Math.abs(a.length - b.length) > max) return false;
        var prev = [], cur, i, j;
        for (j = 0; j <= b.length; j++) prev[j] = j;
        for (i = 1; i <= a.length; i++) {
            cur = [i]; var menor = i;
            for (j = 1; j <= b.length; j++) {
                cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (cur[j] < menor) menor = cur[j];
            }
            if (menor > max) return false;
            prev = cur;
        }
        return prev[b.length] <= max;
    }
    /* pontos de UMA palavra da busca no texto: 0 = não achou */
    function pontoPalavra(w, alvo, ws, digitos) {
        if (/^\d{3,}$/.test(w) && digitos.indexOf(w) >= 0) return 3;            // telefone, nº do chamado...
        var i = alvo.indexOf(w);
        if (i >= 0) return i === 0 ? 5 : alvo.charAt(i - 1) === " " ? 4 : 2;     // começo do texto > começo de palavra > meio
        if (w.length < 4) return 0;
        var max = w.length >= 8 ? 2 : 1;
        for (var k = 0; k < ws.length; k++) {
            var p = ws[k];
            if (p.length >= w.length - max && (perto(w, p, max) || perto(w, p.slice(0, w.length), max))) return 1;
        }
        return 0;
    }
    function pontos(alvo, q) {
        var ws0 = palavras(q);
        if (!ws0.length) return 1;
        var a = norm(alvo), ws = a.split(" "), dig = String(Array.isArray(alvo) ? alvo.join(" ") : alvo == null ? "" : alvo).replace(/\D+/g, " ") + " " + a.replace(/\D+/g, "");
        var tot = 0;
        for (var i = 0; i < ws0.length; i++) { var p = pontoPalavra(ws0[i], a, ws, dig); if (!p) return 0; tot += p; }
        if (a.indexOf(norm(q)) >= 0) tot += 3;                                  // a frase inteira junta vale mais
        return tot;
    }
    function bate(alvo, q) { return !String(q || "").trim() || pontos(alvo, q) > 0; }
    window.Busca = { norm: norm, bate: bate, pontos: pontos };

    /* ---------- Sugestões (input com list="..."): troca a lista do navegador por uma que acha no meio ---------- */
    var caixa = null, campoAt = null, itens = [], sel = -1;
    function css() {
        if (document.getElementById("busca-css")) return;
        var st = document.createElement("style"); st.id = "busca-css";
        st.textContent = ".busca-sug{position:absolute;z-index:99999;background:#fff;border:1px solid #CBD5E1;border-radius:10px;box-shadow:0 8px 24px rgba(15,31,71,.18);max-height:260px;overflow:auto;padding:4px 0;font:inherit;font-size:15px}" +
            ".busca-sug div{padding:8px 12px;cursor:pointer;color:#0F1F47;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.busca-sug div.at,.busca-sug div:hover{background:#E0F2FE}.busca-sug small{color:#64748B;margin-left:6px}";
        document.head.appendChild(st);
    }
    function fechar() { if (caixa) caixa.remove(); caixa = null; itens = []; sel = -1; }
    function opcoes(el) {
        var id = el.getAttribute("data-busca-list"), dl = id && document.getElementById(id);
        if (!dl) return [];
        return Array.prototype.map.call(dl.querySelectorAll("option"), function (o) { return { v: o.value, r: o.label && o.label !== o.value ? o.label : (o.textContent && o.textContent !== o.value ? o.textContent : "") }; }).filter(function (o) { return o.v; });
    }
    function abrir(el) {
        var q = el.value, l = opcoes(el);
        var r = l.map(function (o, i) { return { o: o, p: q.trim() ? pontos(o.v + " " + o.r, q) : 1, i: i }; })
            .filter(function (x) { return x.p > 0 && !(q.trim() && norm(x.o.v) === norm(q)); })
            .sort(function (a, b) { return b.p - a.p || a.i - b.i; }).slice(0, 40);
        if (!r.length) { fechar(); return; }
        css();
        if (!caixa) { caixa = document.createElement("div"); caixa.className = "busca-sug"; caixa.setAttribute("role", "listbox"); document.body.appendChild(caixa);
            caixa.addEventListener("mousedown", function (e) { e.preventDefault(); });
            caixa.addEventListener("click", function (e) { var d = e.target.closest("[data-i]"); if (d) escolher(+d.getAttribute("data-i")); }); }
        campoAt = el; itens = r.map(function (x) { return x.o; }); sel = -1;
        caixa.innerHTML = itens.map(function (o, i) { return '<div role="option" data-i="' + i + '">' + esc(o.v) + (o.r ? '<small>' + esc(o.r) + '</small>' : '') + '</div>'; }).join("");
        var b = el.getBoundingClientRect();
        caixa.style.left = (b.left + window.scrollX) + "px"; caixa.style.top = (b.bottom + window.scrollY + 2) + "px"; caixa.style.minWidth = b.width + "px"; caixa.style.maxWidth = Math.max(b.width, Math.min(420, window.innerWidth - b.left - 8)) + "px";
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function escolher(i) {
        var el = campoAt, o = itens[i]; if (!el || !o) return;
        el.value = o.v; fechar();
        el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function preparar(el) {
        if (!el || el.tagName !== "INPUT") return false;
        if (!el.hasAttribute("data-busca-list")) { var l = el.getAttribute("list"); if (!l) return false; el.setAttribute("data-busca-list", l); el.removeAttribute("list"); el.setAttribute("autocomplete", "off"); }
        return true;
    }
    /* já tira a lista do navegador ao tocar (antes de ele abrir a dele) */
    ["pointerdown", "focusin"].forEach(function (t) {
        document.addEventListener(t, function (e) { var el = e.target; if (el && el.tagName === "INPUT" && (el.getAttribute("list") || el.hasAttribute("data-busca-list"))) { preparar(el); if (t === "focusin") abrir(el); } }, true);
    });
    document.addEventListener("input", function (e) { var el = e.target; if (el && el.hasAttribute && el.hasAttribute("data-busca-list")) abrir(el); }, true);
    document.addEventListener("keydown", function (e) {
        if (!caixa || e.target !== campoAt) return;
        var n = itens.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n; Array.prototype.forEach.call(caixa.children, function (d, i) { d.classList.toggle("at", i === sel); if (i === sel) d.scrollIntoView({ block: "nearest" }); }); }
        else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); e.stopPropagation(); escolher(sel); }
        else if (e.key === "Escape") fechar();
    }, true);
    document.addEventListener("focusout", function (e) { if (e.target === campoAt) setTimeout(function () { if (document.activeElement !== campoAt) fechar(); }, 150); }, true);
    window.addEventListener("resize", fechar);

    /* ---------- Listas de escolher (<select>) ---------- */
    /* No computador, digitar com a lista em foco escolhia só pelo COMEÇO do nome: agora acha no meio ("maria" acha "Mesversário da Maria") */
    var tBuf = "", tTimer = 0;
    document.addEventListener("keydown", function (e) {
        var el = e.target;
        if (!el || el.tagName !== "SELECT" || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || (e.key === " " && !tBuf)) return;
        clearTimeout(tTimer); tBuf += e.key; tTimer = setTimeout(function () { tBuf = ""; }, 1000);
        var melhor = null, mp = 0;
        Array.prototype.forEach.call(el.options, function (o) { if (o.disabled || !o.value) return; var p = pontos(o.textContent, tBuf); if (p > mp) { mp = p; melhor = o; } });
        e.preventDefault();
        if (melhor && el.value !== melhor.value) { el.value = melhor.value; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }
    }, true);
    /* <select data-busca>: ganha um campo 🔎 em cima que filtra as opções (no celular também) */
    function prepSelect(sel) {
        if (sel.hasAttribute("data-busca-ok")) return;
        sel.setAttribute("data-busca-ok", "1");
        var inp = document.createElement("input");
        inp.type = "search"; inp.className = "busca-sel"; inp.placeholder = sel.getAttribute("data-busca") || "🔎 Procurar"; inp.setAttribute("autocomplete", "off"); inp.setAttribute("aria-label", "Procurar na lista");
        inp.setAttribute("data-busca-de", "1");
        sel.parentNode.insertBefore(inp, sel);
        var orig = null;
        inp.addEventListener("focus", function () { if (!inp.value) orig = null; });      // a página pode ter trocado as opções
        inp.addEventListener("input", function (e) {
            e.stopPropagation();
            if (!orig) orig = Array.prototype.map.call(sel.options, function (o) { return o.cloneNode(true); });
            var q = inp.value, val = sel.value, achou = null;
            sel.innerHTML = "";
            orig.forEach(function (o) {
                var ok = !q.trim() || !o.value || o.value === val || pontos(o.textContent, q) > 0;
                if (ok) { var c = o.cloneNode(true); sel.appendChild(c); if (!achou && q.trim() && o.value && pontos(o.textContent, q) > 0) achou = c; }
            });
            sel.value = val;
        }, true);
        inp.addEventListener("change", function (e) { e.stopPropagation(); }, true);
    }
    function varrer(raiz) { (raiz.querySelectorAll ? raiz : document).querySelectorAll("select[data-busca]:not([data-busca-ok])").forEach(prepSelect); }
    function iniciar() {
        if (!document.getElementById("busca-css2")) { var st = document.createElement("style"); st.id = "busca-css2"; st.textContent = ".busca-sel{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:6px 9px;margin:4px 0;border:1px solid #CBD5E1;border-radius:8px}"; document.head.appendChild(st); }
        varrer(document);
        new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { varrer(document); break; } }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
})();
