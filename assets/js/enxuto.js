/* =========================================================
   ✂️ ENXUTO — telas simples à primeira vista, com tudo a um toque (22/dez, Farley:
   "quero tudo bem simples mas com opção de deixar bem detalhado... como na agenda e tarefa").
   Vale para qualquer página que carregar este arquivo. Duas peças:

   1) Campos opcionais atrás de botões
      Num formulário (ou qualquer caixa) com  data-enxuto , todo elemento com
      data-opc="📝 Observação" fica escondido enquanto estiver vazio e vira o botão "＋ 📝 Observação".
      Tocar no botão mostra o campo (e ele fica à vista até fechar a janela).
      Campo que já tem algo escrito aparece sempre. Vários elementos com o mesmo data-opc = um botão só.
      Os botões ficam onde estiver  <div data-opc-bar></div>  (ou antes dos botões Salvar/Cancelar).
      Valor que é só o padrão não conta como preenchido: data-padrao="90" no campo
      (vários: data-padrao="0|0,00"; ou o value que já vem escrito no HTML). Select na 1ª opção também conta como vazio.
      Campo que a própria página esconde (hidden) não ganha botão.
      Atualiza sozinho ao abrir a janela (showModal); a página pode chamar Enxuto.atualizar(caixa).

   2) Blocos que abrem e fecham
      Elemento com  data-recolhe="aberto"  ou  data-recolhe="fechado"  (o começo):
      o 1º título dele (h2/h3/h4) vira o botão de abrir e fechar. O aparelho lembra a escolha
      (data-recolhe-id dá um nome fixo; sem ele vale o texto do título).
      Botões e links dentro do título continuam funcionando normalmente.
   ========================================================= */
(function () {
    var CSS = ".opc-esc{display:none!important}" +
        ".opc-bar{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 12px}.opc-bar:empty{display:none}" +
        ".opc-bar button{font:inherit;font-size:13.5px;padding:5px 11px;border-radius:999px;border:1px dashed var(--line,#cbd5e1);background:transparent;color:var(--muted,#64748b);cursor:pointer}" +
        ".opc-bar button:hover{border-style:solid;color:inherit}" +
        "[data-recolhe]>.rc-tit{cursor:pointer;user-select:none}" +
        "[data-recolhe]>.rc-tit .rc-seta{display:inline-block;width:1em;opacity:.55;font-size:.8em;transition:transform .15s}" +
        "[data-recolhe].rc-fechado>.rc-tit .rc-seta{transform:rotate(-90deg)}" +
        "[data-recolhe].rc-fechado>:not(.rc-tit){display:none!important}" +
        "[data-recolhe].rc-fechado>.rc-tit{margin-bottom:0!important}";
    function css() {
        if (document.getElementById("enxuto-css")) return;
        var st = document.createElement("style"); st.id = "enxuto-css"; st.textContent = CSS;
        document.head.appendChild(st);
    }

    /* ---------- 1) campos opcionais ---------- */
    function vazio(c) {
        if (c.type === "checkbox" || c.type === "radio") return !c.checked;
        if (c.tagName === "SELECT") return c.selectedIndex <= 0 || c.value === "" || c.value === c.getAttribute("data-padrao");
        if (c.type === "hidden" || c.type === "button" || c.type === "submit") return true;
        var v = String(c.value || "").trim(), p = c.getAttribute("data-padrao");
        if (!v) return true;
        if (p != null) return p.split("|").indexOf(v) >= 0;
        return c.defaultValue !== "" && v === c.defaultValue;
    }
    function temValor(el) {
        var cs = el.matches("input,select,textarea") ? [el] : el.querySelectorAll("input,select,textarea");
        for (var i = 0; i < cs.length; i++) if (!vazio(cs[i])) return true;
        return false;
    }
    function escondidoPelaPagina(el) { return el.hidden || (el.style && el.style.display === "none"); }
    function atualizar(caixa) {
        if (!caixa) return;
        var aberto = caixa._opcAb || (caixa._opcAb = {});
        var grupos = {}, ordem = [];
        caixa.querySelectorAll("[data-opc]").forEach(function (el) {
            var k = el.getAttribute("data-opc");
            if (!grupos[k]) { grupos[k] = []; ordem.push(k); }
            grupos[k].push(el);
        });
        var bar = caixa.querySelector(".opc-bar");
        if (!bar) {
            bar = document.createElement("div"); bar.className = "opc-bar";
            var lugar = caixa.querySelector("[data-opc-bar]");
            if (lugar) lugar.appendChild(bar);
            else {
                var fim = caixa.querySelector(":scope > .msg, :scope > .acoes, :scope > .dlg-bts");
                if (fim) fim.parentNode.insertBefore(bar, fim); else caixa.appendChild(bar);
            }
        }
        var h = "";
        ordem.forEach(function (k) {
            var els = grupos[k], cheio = els.some(temValor);
            if (cheio) aberto[k] = 1;      // tem algo escrito: fica à vista até fechar a janela
            var mostra = !!aberto[k];
            els.forEach(function (el) { el.classList.toggle("opc-esc", !mostra); });
            var algumVisivel = els.some(function (el) { return !escondidoPelaPagina(el); });
            if (!mostra && algumVisivel) h += '<button type="button" data-opc-abre="' + k.replace(/"/g, "&quot;") + '">＋ ' + k.replace(/</g, "&lt;") + "</button>";
        });
        if (bar.innerHTML !== h) bar.innerHTML = h;
    }
    function zerar(caixa) { if (caixa) { caixa._opcAb = {}; atualizar(caixa); } }
    function caixasDe(raiz) {
        var l = [];
        if (raiz.matches && raiz.matches("[data-enxuto]")) l.push(raiz);
        raiz.querySelectorAll && raiz.querySelectorAll("[data-enxuto]").forEach(function (c) { l.push(c); });
        return l;
    }
    document.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("[data-opc-abre]"); if (!b) return;
        var caixa = b.closest("[data-enxuto]"); if (!caixa) return;
        e.preventDefault();
        var k = b.getAttribute("data-opc-abre");
        (caixa._opcAb || (caixa._opcAb = {}))[k] = 1;
        atualizar(caixa);
        var el = Array.prototype.filter.call(caixa.querySelectorAll("[data-opc]"), function (x) { return x.getAttribute("data-opc") === k; })[0];
        var campo = el && (el.matches("input,select,textarea") ? el : el.querySelector("input:not([type=hidden]),select,textarea"));
        if (campo) try { campo.focus(); } catch (er) {}
    });
    ["input", "change"].forEach(function (ev) {
        document.addEventListener(ev, function (e) {
            var caixa = e.target.closest && e.target.closest("[data-enxuto]");
            if (caixa) setTimeout(function () { atualizar(caixa); }, 0);
        }, true);
    });
    /* janela abrindo: começa enxuta de novo e depois revela o que veio preenchido */
    if (window.HTMLDialogElement && !HTMLDialogElement.prototype._enxuto) {
        var orig = HTMLDialogElement.prototype.showModal;
        HTMLDialogElement.prototype.showModal = function () {
            var d = this, cs = caixasDe(d), jaAberta = d.open;
            if (!jaAberta) cs.forEach(function (c) { c._opcAb = {}; });
            cs.forEach(atualizar);
            var r = orig.apply(d, arguments);
            setTimeout(function () { caixasDe(d).forEach(atualizar); }, 30);
            setTimeout(function () { caixasDe(d).forEach(atualizar); }, 400);
            return r;
        };
        HTMLDialogElement.prototype._enxuto = 1;
    }

    /* ---------- 2) blocos que abrem e fecham ---------- */
    var PREF = "am:recolhe:" + location.pathname + ":";
    function lerPref(k) { try { return localStorage.getItem(PREF + k); } catch (e) { return null; } }
    function gravarPref(k, v) { try { localStorage.setItem(PREF + k, v); } catch (e) {} }
    function prepararBloco(b) {
        if (b._rc) return;
        var tit = b.querySelector(":scope > h2, :scope > h3, :scope > h4, :scope > summary");
        if (!tit) return;
        b._rc = 1;
        tit.classList.add("rc-tit");
        tit.setAttribute("role", "button"); tit.setAttribute("tabindex", "0");
        var seta = document.createElement("span"); seta.className = "rc-seta"; seta.textContent = "▾"; seta.setAttribute("aria-hidden", "true");
        tit.insertBefore(seta, tit.firstChild);
        var k = b.getAttribute("data-recolhe-id") || (tit.textContent || "").replace(/[▾\s]+/g, " ").trim().slice(0, 40);
        var p = lerPref(k), fechado = p ? p === "f" : b.getAttribute("data-recolhe") === "fechado";
        b.classList.toggle("rc-fechado", fechado);
        tit.setAttribute("aria-expanded", String(!fechado));
        function alternar(e) {
            if (e.target.closest("button, a, input, select, label") && e.target.closest("button, a, input, select, label") !== tit) return;
            var f = !b.classList.contains("rc-fechado");
            b.classList.toggle("rc-fechado", f);
            tit.setAttribute("aria-expanded", String(!f));
            gravarPref(k, f ? "f" : "a");
        }
        tit.addEventListener("click", alternar);
        tit.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(e); } });
    }
    function varrer(raiz) { (raiz || document).querySelectorAll("[data-recolhe]").forEach(prepararBloco); }

    function iniciar() {
        css();
        varrer();
        caixasDe(document).forEach(atualizar);
        new MutationObserver(function (ms) {
            for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { varrer(); return; }
        }).observe(document.body, { childList: true, subtree: true });
    }
    window.Enxuto = { atualizar: atualizar, zerar: zerar, varrer: varrer };
    if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
})();
