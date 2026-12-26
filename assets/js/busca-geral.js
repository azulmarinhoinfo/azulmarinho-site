/* =========================================================
   🔎 BUSCA GERAL (Farley, 26/dez/2026: "quero pesquisar em todos os lugares visíveis; já faz uma busca no site").
   Para quem entrou: botão 🔎 no menu (e atalho Ctrl+K ou "/"). Abre uma janela com:
     - "Nesta página": o que está na tela agora e bate com a pesquisa (tocar leva até lá e pisca);
     - "No site todo": tarefas, grupos, eventos, clientes, metas, compras, empréstimos e lançamentos (/api/busca).
   A pesquisa é a mesma do site (sem acento, qualquer ordem das palavras): assets/js/busca.js quando a página tem.
   ========================================================= */
(function () {
    if (window.amBuscaGeral) return;
    function norm(t) { return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function bate(txt, q) {
        if (window.Busca && Busca.bate) return Busca.bate(txt, q);
        var n = norm(txt); return norm(q).split(" ").filter(Boolean).every(function (w) { return n.indexOf(w) >= 0; });
    }
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

    var css = document.createElement("style");
    css.textContent = "#bg-dlg{border:0;border-radius:16px;padding:0;width:min(640px,94vw);max-height:88vh;box-shadow:0 20px 60px rgba(0,0,0,.35);background:var(--card,#fff);color:var(--ink,#0f172a)}" +
        "#bg-dlg::backdrop{background:rgba(15,23,42,.45)}#bg-dlg .bg-top{display:flex;gap:8px;padding:12px;border-bottom:1px solid var(--line,#e2e8f0);position:sticky;top:0;background:inherit}" +
        "#bg-dlg input{flex:1;font:inherit;font-size:17px;padding:10px 12px;border:1px solid var(--line,#cbd5e1);border-radius:12px;background:var(--bg,#fff);color:inherit}" +
        "#bg-dlg .bg-x{font:inherit;border:0;background:none;font-size:20px;cursor:pointer;color:inherit}#bg-dlg .bg-res{overflow:auto;max-height:calc(88vh - 70px);padding:6px 12px 14px}" +
        "#bg-dlg h4{margin:12px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted,#64748b)}#bg-dlg a,#bg-dlg button.bg-it{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;" +
        "font:inherit;background:none;border:0;border-radius:10px;padding:8px;color:inherit;text-decoration:none;cursor:pointer}#bg-dlg a:hover,#bg-dlg button.bg-it:hover,#bg-dlg a:focus,#bg-dlg button.bg-it:focus{background:var(--brand-soft,#e0f2fe)}" +
        "#bg-dlg .bg-ic{flex:none;width:24px;text-align:center}#bg-dlg small{display:block;color:var(--muted,#64748b);font-size:13px}#bg-dlg .bg-v{color:var(--muted,#64748b);padding:8px}" +
        ".bg-pisca{outline:3px solid #f59e0b!important;outline-offset:3px;transition:outline-color 1.5s}";
    document.head.appendChild(css);

    var dlg = document.createElement("dialog"); dlg.id = "bg-dlg"; dlg.setAttribute("aria-label", "Procurar no site");
    dlg.innerHTML = '<div class="bg-top"><input id="bg-q" type="search" placeholder="🔎 Procurar em tudo (tarefa, cliente, meta, evento…)" autocomplete="off" aria-label="Procurar"><button type="button" class="bg-x" aria-label="Fechar">✖</button></div><div class="bg-res" id="bg-res"><p class="bg-v">Escreva o que procura. Sem acento e em qualquer ordem: "nelson emprestimo" acha "Empréstimo do Nelson".</p></div>';
    document.body.appendChild(dlg);
    var q = dlg.querySelector("#bg-q"), res = dlg.querySelector("#bg-res"), tm = null, seq = 0, achadosPag = [];
    dlg.querySelector(".bg-x").onclick = function () { dlg.close(); };
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });

    /* O que está visível na página e bate (cartões, linhas de lista, tabelas) */
    var SEL = "li, tr, article, details, .tf, .ag, .meta-c, .card, .cli, .item, [data-abrir], .linha-tarefa";
    function visivel(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && !el.closest("#bg-dlg"); }
    function naPagina(txt) {
        var raiz = document.querySelector("main") || document.body;
        var vis = [].slice.call(raiz.querySelectorAll(SEL)).filter(function (el) {
            if (!visivel(el) || el.closest("header, nav, footer, .menu")) return false;
            var t = el.innerText || el.textContent || ""; return t.length <= 600 && bate(t, txt);
        });
        /* fica o mais de dentro (ex.: o cartão, não a lista inteira) */
        vis = vis.filter(function (el) { return !vis.some(function (o) { return o !== el && el.contains(o); }); });
        return vis.slice(0, 15);
    }
    function desenhar(itens, txt, carregando) {
        achadosPag = naPagina(txt);
        var h = "";
        if (achadosPag.length) h += "<h4>Nesta página</h4>" + achadosPag.map(function (el, i) { var t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim(); return '<button type="button" class="bg-it" data-pg="' + i + '"><span class="bg-ic">📍</span><span>' + esc(t.slice(0, 110)) + (t.length > 110 ? "…" : "") + "</span></button>"; }).join("");
        h += "<h4>No site todo</h4>";
        if (carregando) h += '<p class="bg-v">Procurando…</p>';
        else if (!itens.length) h += '<p class="bg-v">Nada encontrado no site para "' + esc(txt) + '".</p>';
        else h += itens.map(function (x) { return '<a href="' + esc(x.link) + '"><span class="bg-ic">' + esc(x.ic) + "</span><span>" + esc(x.t) + (x.sub ? "<small>" + esc(x.sub) + "</small>" : "") + "</span></a>"; }).join("");
        res.innerHTML = h;
    }
    res.addEventListener("click", function (e) {
        var b = e.target.closest("[data-pg]"); if (!b) return;
        var el = achadosPag[+b.dataset.pg]; dlg.close(); if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("bg-pisca"); setTimeout(function () { el.classList.remove("bg-pisca"); }, 2200);
    });
    q.addEventListener("input", function () {
        clearTimeout(tm); var txt = q.value.trim();
        if (txt.length < 2) { res.innerHTML = '<p class="bg-v">Escreva pelo menos 2 letras.</p>'; return; }
        desenhar([], txt, true);
        var n = ++seq;
        tm = setTimeout(function () {
            fetch("/api/busca?q=" + encodeURIComponent(txt), { credentials: "same-origin", cache: "no-store" })
                .then(function (r) { return r.ok ? r.json() : { itens: [] }; })
                .then(function (d) { if (n === seq) desenhar(d.itens || [], txt, false); })
                .catch(function () { if (n === seq) desenhar([], txt, false); });
        }, 300);
    });
    function abrir() { if (!dlg.open) { dlg.showModal(); q.focus(); q.select(); } }
    window.amBuscaGeral = abrir;
    document.addEventListener("keydown", function (e) {
        var alvo = e.target, digitando = alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable);
        if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); abrir(); }
        else if (e.key === "/" && !digitando) { e.preventDefault(); abrir(); }
    });
})();
