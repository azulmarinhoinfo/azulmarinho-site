/* =========================================================
   📦 RESUMIR — quadros de explicação/aviso vêm recolhidos, só com o título (19/dez, Farley:
   "esse monte de informação deveria estar tudo minimizado só com um título... pelo celular fica muito ruim").
   Vale para o site todo: todo quadro de explicação comprido (nota, dica, faixa de aviso, conta) vira
   "▸ título curto" e abre ao tocar. Lembra o que você abriu enquanto a aba estiver aberta.
   Para um quadro NÃO ser resumido: data-sem-resumo. Quadros com botões ou campos não são mexidos.
   ========================================================= */
(function () {
    var SEL = ".nota-info, .faixa-aviso, p.conta, .dica, .dica-cx, .nota-compras, .seq-dica, .ajuda-texto";
    var MIN = 110;      // menos letras que isso já é curto: fica como está
    var abertos = {};
    try { abertos = JSON.parse(sessionStorage.getItem("am:resumir") || "{}"); } catch (e) { abertos = {}; }
    function guardar() { try { sessionStorage.setItem("am:resumir", JSON.stringify(abertos)); } catch (e) {} }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function css() {
        if (document.getElementById("resumir-css")) return;
        var st = document.createElement("style"); st.id = "resumir-css";
        st.textContent = "details.resumido{display:block}details.resumido>summary{cursor:pointer;list-style:none;font-weight:600}details.resumido>summary::-webkit-details-marker{display:none}" +
            "details.resumido>summary::before{content:'▸ ';opacity:.6}details.resumido[open]>summary::before{content:'▾ '}details.resumido>summary small{font-weight:400;opacity:.7}" +
            "details.resumido:not([open]){padding-top:6px!important;padding-bottom:6px!important}details.resumido>.resumido-corpo{margin-top:6px}";
        document.head.appendChild(st);
    }
    /* Título curto: o começo até o fim da 1ª parte em negrito (ex.: "🙈 6 tarefas escondidas"); sem negrito no começo, "ℹ️ Como funciona" + começo da frase */
    function titulo(el) {
        var txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        var b = el.querySelector("b, strong");
        if (b) {
            var r = document.createRange(); r.setStart(el, 0); r.setEndAfter(b);
            var ate = r.toString().replace(/\s+/g, " ").trim();
            var antesB = ate.length - (b.textContent || "").replace(/\s+/g, " ").trim().length;
            if (antesB <= 4 && ate.length >= 3 && ate.length <= 70) return esc(ate);      // começa com o negrito (ou emoji + negrito)
        }
        if (el.classList.contains("conta")) return "🧮 Como é a conta";
        var m = /^.*?[.!?:](\s|$)/.exec(txt), frase = (m ? m[0] : txt).trim();
        if (frase.length > 55) frase = frase.slice(0, 50).replace(/\s+\S*$/, "") + "…";
        if (frase.length < 22) return "ℹ️ Ver a explicação";
        return (/^[\u2600-\u27BF\uD83C-\uDBFF]/.test(frase) ? "" : "ℹ️ ") + esc(frase);
    }
    function temControle(el) { return !!el.querySelector("button, input, select, textarea, [data-acao], a.b, a.convite, a.seq-enviar"); }
    function resumir(el) {
        if (el.hasAttribute("data-sem-resumo") || el.closest("details.resumido, .seq, dialog[open] form, label, summary, [data-sem-resumo]")) return;
        if (!/^(P|DIV)$/.test(el.tagName)) return;
        var txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (txt.length < MIN || temControle(el)) return;
        var d = document.createElement("details"), k = el.className + "|" + txt.slice(0, 60);
        d.className = el.className + " resumido";
        Array.prototype.forEach.call(el.attributes, function (a) { if (a.name !== "class") d.setAttribute(a.name, a.value); });
        d.innerHTML = "<summary>" + titulo(el) + "</summary><div class=\"resumido-corpo\"></div>";
        var corpo = d.lastChild;
        while (el.firstChild) corpo.appendChild(el.firstChild);
        if (abertos[k]) d.open = true;
        d.addEventListener("toggle", function () { if (d.open) abertos[k] = 1; else delete abertos[k]; guardar(); });
        el.parentNode.replaceChild(d, el);
    }
    var pend = false;
    function varrer() { pend = false; document.querySelectorAll(SEL).forEach(resumir); }
    function agendar() { if (!pend) { pend = true; (window.requestAnimationFrame || setTimeout)(varrer); } }
    function iniciar() {
        css(); varrer();
        new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { agendar(); return; } }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
})();
