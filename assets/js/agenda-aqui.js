/* 📅 Agenda aqui mesmo (Farley, 23/dez/2026): "se estou cadastrando uma agenda dentro de Clientes ou de Eventos,
   cadastra ali mesmo, sem sair para a Rotina".
   Os links e botões que abriam o formulário da tarefa em /agenda/ (nova tarefa, nova agenda, abrir uma tarefa,
   📅 Agendar...) agora abrem o MESMO formulário por cima da página, numa janela. Salvou ou fechou: a janela some
   e a pessoa continua onde estava. Como é o mesmo formulário e a mesma /api/agenda, tudo entra na Rotina sozinho.
   Uso: window.agendaAqui(endereco, depoisDeFechar)  ou qualquer <a href="/agenda/?...cli=|tf=|nova=|t=|ag=1">
   (o clique é pego sozinho). A página que quiser atualizar depois ouve o evento "agenda-aqui-fechou". */
(function () {
  if (window.agendaAqui || location.pathname.indexOf("/agenda/") === 0) return;
  var aberto = null, ultimoAviso = "";
  function aviso(t) {
    if (!t) return;
    var el = document.createElement("div");
    el.textContent = t;
    el.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:10001;background:#0F1F47;color:#fff;padding:10px 16px;border-radius:12px;font:600 14px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:90vw;text-align:center";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2800);
  }
  function fechar() {
    if (!aberto) return;
    var a = aberto; aberto = null;
    a.caixa.remove();
    document.documentElement.style.overflow = a.ov;
    aviso(ultimoAviso); ultimoAviso = "";
    try { if (a.depois) a.depois(); } catch (e) {}
    window.dispatchEvent(new Event("agenda-aqui-fechou"));
  }
  window.agendaAqui = function (endereco, depois) {
    if (aberto) fechar();
    var u = new URL(endereco, location.href);
    u.searchParams.set("aqui", "1");
    var caixa = document.createElement("div");
    caixa.id = "agenda-aqui";
    caixa.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(15,31,71,.45)";
    caixa.innerHTML = '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;color:#0F1F47;padding:14px 20px;border-radius:14px;font:600 15px system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25)">⏳ Abrindo…</div>';
    var f = document.createElement("iframe");
    f.src = u.pathname + u.search + (u.hash || "#tarefas");
    f.title = "Tarefa e agenda";
    f.setAttribute("allowtransparency", "true");
    f.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;opacity:0;transition:opacity .15s";
    caixa.appendChild(f);
    document.body.appendChild(caixa);
    aberto = { caixa: caixa, f: f, depois: depois, ov: document.documentElement.style.overflow };
    document.documentElement.style.overflow = "hidden";
    /* Segurança: se o formulário não responder, um toque fora fecha */
    caixa.addEventListener("click", function (e) { if (e.target === caixa) fechar(); });
  };
  window.addEventListener("message", function (e) {
    if (!aberto || e.origin !== location.origin || e.source !== aberto.f.contentWindow) return;
    var d = e.data || {};
    if (d.agendaAqui === "aberto") { aberto.f.style.opacity = "1"; aberto.caixa.style.background = "transparent"; }
    else if (d.agendaAqui === "aviso") ultimoAviso = String(d.t || "");
    else if (d.agendaAqui === "fechou") fechar();
  });
  /* Pega sozinho o clique nos links que abrem o formulário da tarefa (não os que só abrem a lista ou a agenda) */
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("data-sair")) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || u.pathname !== "/agenda/") return;
    var q = u.searchParams;
    if (!(q.get("cli") || q.get("tf") || q.get("nova") || q.get("t") || q.get("ag"))) return;
    e.preventDefault();
    window.agendaAqui(u.pathname + u.search + u.hash);
  }, true);
})();
