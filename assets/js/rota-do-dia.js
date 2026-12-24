/* =========================================================
   🗺️ "Pôr na rota do dia" — botão que qualquer página pode usar (Farley, 24/dez/2026:
   "talvez até um botão assim, inserir rota do dia").
   Uso: RotaDia.escolher({ tipo: "chamado"|"cliente"|"livre", ref, nome, end, seg }, botao)
   Abre uma janelinha com Hoje / Amanhã / outro dia e grava em /api/rotas (página /rotas/).
   ========================================================= */
(function () {
    if (window.RotaDia) return;
    function dia(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function br(s) { var p = s.split("-"); return p[2] + "/" + p[1]; }
    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    var dlg = null, atual = null;
    function montar() {
        dlg = document.createElement("dialog");
        dlg.id = "dlg-rota-dia";
        dlg.style.cssText = "border:0;border-radius:18px;padding:20px;width:min(420px,calc(100% - 20px));background:var(--card,#fff);color:var(--ink,#0F1F47);box-shadow:0 20px 60px rgba(0,0,0,.35);font:16px/1.5 Inter,system-ui,sans-serif";
        document.body.appendChild(dlg);
        dlg.addEventListener("click", function (e) {
            var b = e.target.closest("button"); if (!b) return;
            if (b.hasAttribute("data-fechar")) return dlg.close();
            var d = b.getAttribute("data-d");
            if (d === "outro") d = dlg.querySelector("#rd-outro").value;
            if (!d) { dlg.querySelector("#rd-outro").focus(); return; }
            porNaRota(d, b);
        });
    }
    function porNaRota(d, b) {
        var msg = dlg.querySelector("#rd-msg");
        b.disabled = true; msg.textContent = "Pondo na rota…"; msg.style.color = "";
        fetch("/api/rotas", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ acao: "add", dia: d, parada: atual }) })
            .then(function (r) { return r.json().catch(function () { return { erro: "Erro " + r.status }; }); })
            .then(function (r) {
                b.disabled = false;
                if (r.erro) { msg.textContent = r.erro; msg.style.color = "#9b1c1c"; return; }
                msg.innerHTML = "✅ " + esc(r.aviso || "Na rota de " + br(d) + ".") + ' <a href="/rotas/' + (d === dia(0) ? "" : "?dia=" + d) + '">🗺️ Abrir as rotas</a>';
            })
            .catch(function () { b.disabled = false; msg.textContent = "Sem internet. Tente de novo."; msg.style.color = "#9b1c1c"; });
    }
    window.RotaDia = {
        escolher: function (parada) {
            if (!dlg) montar();
            atual = parada || {};
            var bt = "font:inherit;font-weight:600;font-size:15px;border:1px solid #dbe4ee;background:#F4F7FC;color:#0F1F47;padding:10px 14px;border-radius:12px;cursor:pointer";
            dlg.innerHTML = '<h3 style="margin:0 0 6px;font-size:19px">🗺️ Pôr na rota do dia</h3>' +
                '<p style="margin:0 0 12px;color:#5b6b82;font-size:14px">' + esc(atual.nome || "") + (atual.end ? "<br>📍 " + esc(atual.end) : "") + '</p>' +
                '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
                '<button type="button" data-d="' + dia(0) + '" style="' + bt + ';background:#0F1F47;color:#fff;border-color:#0F1F47">Hoje</button>' +
                '<button type="button" data-d="' + dia(1) + '" style="' + bt + '">Amanhã</button>' +
                '<input type="date" id="rd-outro" min="' + dia(0) + '" aria-label="Outro dia" style="font:inherit;font-size:15px;padding:8px 10px;border:1px solid #dbe4ee;border-radius:12px">' +
                '<button type="button" data-d="outro" style="' + bt + '">Neste dia</button></div>' +
                '<p id="rd-msg" role="status" style="min-height:1.4em;font-size:14px;margin:12px 0 8px"></p>' +
                '<div style="text-align:right"><button type="button" data-fechar style="' + bt + '">Fechar</button></div>';
            dlg.showModal();
        }
    };
})();
