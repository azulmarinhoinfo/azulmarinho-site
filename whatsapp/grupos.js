/* =========================================================
   👥 Grupos do WhatsApp (⚙ Gestão › 👥 Grupos, /whatsapp/#zapgrupos) — Farley, 29/dez/2026.
   Lista os grupos dos números do 💼 H4 e do 🎉 Bob; para cada grupo: 🚫 Não mexer (padrão), 💼 H4 ou 🎉 Bob.
   ✏️ Editar nome, descrição, foto e permissões pelo robô dono (só se ele é admin). "Editar grupos pelo site" começa
   desligado: aí tudo é 🧪 simulação. Ligado, cada aplicação pergunta antes. API: /api/zap-grupos (lib/zap-grupos.js).
   ========================================================= */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var app = $("zg-app"); if (!app) return;
  var D = null, Q = "", F = "todos", ED = null, FOTO = "", ini = false;
  var RN = { h4: "💼 H4", bob: "🎉 Bob", nao: "🚫 Não mexer" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function normal(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  var tt; function toast(t) { var el = $("toast"); if (!el) return alert(t); el.textContent = t; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove("on"); }, 3200); }
  function api(corpo, q) {
    return fetch("/api/zap-grupos" + (q || ""), corpo ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : { credentials: "same-origin" })
      .then(function (r) { return r.json().catch(function () { return { erro: "O site respondeu " + r.status + "." }; }).then(function (d) { if (!r.ok || d.erro) { var e = new Error(d.erro || "Não deu certo (" + r.status + ")."); e.d = d; throw e; } return d; }); });
  }
  function quando(ms) { if (!ms) return "nunca"; var d = new Date(ms); return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); }
  function numCurto(n) { n = String(n || ""); return n.length > 9 ? n.slice(-9, -4) + "-" + n.slice(-4) : n; }

  var css = document.createElement("style");
  css.textContent = ".zg-n{margin:0 0 14px}.zg-n h3{margin:0 0 8px;font-size:17px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.zg-n h3 small{font-weight:400;color:var(--muted);font-size:13px}" +
    ".zg-g{display:grid;grid-template-columns:44px 1fr auto;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}.zg-g:first-of-type{border-top:0}" +
    ".zg-f{width:44px;height:44px;border-radius:50%;background:var(--brand-soft);display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:20px}.zg-f img{width:100%;height:100%;object-fit:cover}" +
    ".zg-t b{display:block;font-size:15px;line-height:1.3}.zg-t small{color:var(--muted);font-size:12.5px}.zg-a{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;align-items:center}" +
    ".zg-a select{font:inherit;font-size:14px;padding:5px 8px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink)}" +
    ".zg-chave{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px}.zg-res{margin-top:10px;font-size:14px;padding:8px 10px;border-radius:10px;background:var(--brand-soft)}.zg-res.bad{background:var(--bad);color:var(--bad-ink)}" +
    ".zg-log{font-size:13px;color:var(--muted);margin:6px 0 0;padding-left:18px}.zg-prev{width:96px;height:96px;border-radius:50%;object-fit:cover;display:block;margin:6px 0}" +
    "@media (max-width:600px){.zg-g{grid-template-columns:40px 1fr}.zg-a{grid-column:1/-1;justify-content:flex-start}}";
  document.head.appendChild(css);

  /* janela de editar */
  var dlg = document.createElement("dialog"); dlg.id = "zg-dlg";
  dlg.innerHTML = '<form method="dialog" id="zg-form"><h3 id="zg-tit">✏️ Editar grupo</h3><p class="vazio" id="zg-sub" style="margin-top:-6px"></p>' +
    '<label class="campo">Nome do grupo<input name="nome" maxlength="100" required></label>' +
    '<label class="campo">Descrição<textarea name="desc" rows="4" maxlength="2048"></textarea></label>' +
    '<label class="campo">Foto <small>a tela diminui para 640 px; fica como está se não escolher</small><input name="foto" type="file" accept="image/*"></label><img id="zg-prev" class="zg-prev" alt="" hidden>' +
    '<label style="display:block;font-size:14.5px;margin:4px 0"><input type="checkbox" name="anuncio"> 🔒 Só administradores mandam mensagem</label>' +
    '<label style="display:block;font-size:14.5px;margin:4px 0 12px"><input type="checkbox" name="trancado"> 🔒 Só administradores mudam nome, foto e descrição</label>' +
    '<div id="zg-dres" class="zg-res" hidden></div>' +
    '<div class="barra"><button type="button" class="btn" id="zg-sim">🧪 Simular</button><button type="button" class="btn prim" id="zg-apl">✅ Aplicar no grupo</button><button type="button" class="btn" id="zg-fechar">Fechar</button></div>' +
    '<p class="vazio" style="font-size:13px">Aprovar quem entra pelo link e quem pode adicionar pessoas continuam no seu WhatsApp.</p></form>';
  document.body.appendChild(dlg);

  function carregar() {
    app.innerHTML = '<p class="vazio">Carregando…</p>';
    return api().then(function (d) { D = d; pintar(); }).catch(function (e) { app.innerHTML = '<div class="aviso erro">' + esc(e.message) + "</div>"; });
  }
  window.__gruposIniciar = function () { if (!ini || !D) { ini = true; carregar(); } else pintar(); };

  function pintar() {
    var ed = D.editar || {}, h = "";
    h += '<div class="bloco"><h2 style="margin:0 0 6px">👥 Grupos do WhatsApp <small style="font-weight:400;color:var(--muted);font-size:14px">qual robô cuida de cada grupo</small></h2>' +
      '<p style="font-size:14px;margin:0 0 10px">🚫 <b>Não mexer</b> (o padrão): o grupo não entra na Central e os robôs não mandam nada nele. 💼 <b>H4</b> ou 🎉 <b>Bob</b>: as mensagens do grupo aparecem em 💬 Atendimento › 👥 Grupos (só para ler), o grupo pode ser escolhido nas 📺 Assinaturas e dá para ✏️ editar o grupo por aqui. Os robôs nunca respondem sozinhos em grupo.</p>' +
      '<div class="barra" style="margin:0 0 8px"><button type="button" class="btn prim" id="zg-buscar">🔄 Buscar grupos dos números</button></div>' +
      (D.evoOk ? "" : '<div class="aviso">Falta o endereço e a chave do Evolution em <a href="#conexao">🔌 Conexão</a>.</div>') +
      '<div class="zg-chave">✏️ <b>Editar grupos pelo site:</b> ' + (ed.ligado ? '<span>✅ Ligado' + (ed.em ? " desde " + esc(ed.em) : "") + '</span><button type="button" class="btn peq" id="zg-chv">⏸️ Desligar</button>' : '<span>⏸️ Desligado: ✏️ só 🧪 simula, nada muda nos grupos</span><button type="button" class="btn peq" id="zg-chv">Ligar</button>') + "</div></div>";
    h += '<div class="filtros"><input id="zg-q" type="search" placeholder="🔎 Nome do grupo" value="' + esc(Q) + '" style="flex:1;min-width:150px">' +
      [["todos", "Todos"], ["h4", "💼 H4"], ["bob", "🎉 Bob"], ["nao", "🚫 Não mexer"]].map(function (x) {
        var n = D.grupos.filter(function (g) { return x[0] === "todos" || g.dono === x[0]; }).length;
        return '<button type="button" data-zf="' + x[0] + '" aria-pressed="' + (F === x[0]) + '">' + x[1] + " " + n + "</button>";
      }).join("") + "</div>";
    var q = normal(Q);
    D.insts.forEach(function (i) {
      var l = D.grupos.filter(function (g) { return g.em[i.inst] && (F === "todos" || g.dono === F) && (!q || normal(g.nome).indexOf(q) >= 0); });
      var tot = D.grupos.filter(function (g) { return g.em[i.inst]; }).length;
      h += '<section class="bloco zg-n"><h3>' + RN[i.robo] + " · " + esc(numCurto(i.num) || i.inst) + (i.apelido ? " · " + esc(i.apelido) : "") + " <small>" + tot + " grupo" + (tot === 1 ? "" : "s") + " · buscado " + esc(quando(i.buscado)) + "</small></h3>";
      if (!i.buscado) h += '<p class="vazio">Ainda não busquei os grupos deste número. Toque em 🔄 Buscar grupos.</p>';
      else if (!l.length) h += '<p class="vazio">' + (tot ? "Nenhum grupo com esse filtro." : "Este número não está em nenhum grupo.") + "</p>";
      l.forEach(function (g) {
        var ad = g.em[i.inst].admin, outros = Object.keys(g.em).filter(function (x) { return x !== i.inst; });
        var tem = { h4: false, bob: false }; D.insts.forEach(function (x) { if (g.em[x.inst]) tem[x.robo] = true; });
        var info = [g.tam ? g.tam + " pessoas" : "", ad === true ? "⭐ robô é admin" : ad === false ? "robô não é admin" : "admin: não deu para saber",
          g.anuncio ? "🔒 só admins mandam" : "", g.trancado ? "🔒 só admins editam" : "", outros.length ? "também no " + outros.map(function (o) { var x = D.insts.filter(function (y) { return y.inst === o; })[0]; return x ? RN[x.robo] : o; }).join(", ") : "",
          g.donoAntes ? "⚠️ era do " + RN[g.donoAntes] + " (o robô saiu)" : ""].filter(Boolean).join(" · ");
        h += '<div class="zg-g"><div class="zg-f">' + (g.foto ? '<img src="' + esc(g.foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "👥") + '</div>' +
          '<div class="zg-t"><b>' + esc(g.nome || "(sem nome)") + "</b><small>" + esc(info) + "</small></div>" +
          '<div class="zg-a"><select data-zd="' + esc(g.id) + '" aria-label="Quem cuida do grupo">' + ["nao", "h4", "bob"].map(function (d) {
            return '<option value="' + d + '"' + (g.dono === d ? " selected" : "") + (d !== "nao" && !tem[d] ? " disabled" : "") + ">" + RN[d] + (d !== "nao" && !tem[d] ? " (não está no grupo)" : "") + "</option>";
          }).join("") + "</select>" +
          (g.dono !== "nao" ? '<button type="button" class="btn peq" data-ze="' + esc(g.id) + '">✏️ Editar</button>' : "") + "</div></div>";
      });
      h += "</section>";
    });
    if (D.log && D.log.length) h += '<details class="bloco"><summary>🧾 Últimas edições e simulações</summary><ul class="zg-log">' + D.log.map(function (x) {
      return "<li>" + esc(x.em) + " · " + (x.sim ? "🧪 " : x.ok ? "✅ " : "⚠️ ") + esc(x.nome) + " (" + esc(RN[x.robo] || "") + "): " + esc(x.o) + (x.erro ? " · " + esc(x.erro) : "") + "</li>"; }).join("") + "</ul></details>";
    h += '<details class="bloco"><summary>🤖 O que o n8n consulta</summary><p style="font-size:14px">O repasse de sempre (<code>POST /api/zap/entrada</code>) só guarda mensagem de grupo marcado 💼 H4 ou 🎉 Bob e responde <code>grupo: true, grupo_robo, nao_responder: true</code>. Para perguntar direto: <code>GET https://azulmarinhoinfo.com.br/api/zap/grupo?grupo=&lt;id&gt;@g.us</code> (ou sem <code>grupo</code> para a lista), cabeçalho <code>x-zap-chave</code> = a chave de entrada da 🔌 Conexão. Responde <code>{ dono, nao_mexer, nao_responder }</code>.</p></details>';
    app.innerHTML = h;
  }

  app.addEventListener("input", function (e) { if (e.target.id === "zg-q") { Q = e.target.value; var p = e.target.selectionStart; pintar(); var c = $("zg-q"); c.focus(); try { c.setSelectionRange(p, p); } catch (x) {} } });
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.zf) { F = b.dataset.zf; pintar(); return; }
    if (b.id === "zg-buscar") {
      b.disabled = true; b.textContent = "⏳ Buscando no WhatsApp…";
      api({ acao: "buscar" }).then(function (d) {
        D = d; pintar();
        var r = (d.busca || []).map(function (x) { return RN[x.robo] + ": " + (x.erro ? "⚠️ " + x.erro : x.qtd + " grupos"); }).join(" · ");
        toast("🔄 " + (r || "Grupos atualizados"));
      }).catch(function (er) { toast("⚠️ " + er.message); b.disabled = false; b.textContent = "🔄 Buscar grupos dos números"; });
      return;
    }
    if (b.id === "zg-chv") {
      var on = D.editar && D.editar.ligado, conf = "";
      if (!on) { conf = prompt("Ligar a edição dos grupos pelo site?\n\nCom ela ligada, ✅ Aplicar muda de verdade o nome, a descrição, a foto e as permissões do grupo pelo robô (cada vez pergunta antes).\n\nPara ligar, escreva LIGAR:"); if (conf == null) return; }
      api({ acao: "editar", ligar: !on, confirma: conf }).then(function (d) { D.editar = d.editar; pintar(); toast(d.editar.ligado ? "✅ Edição ligada" : "⏸️ Edição desligada"); }).catch(function (er) { toast("⚠️ " + er.message); });
      return;
    }
    if (b.dataset.ze) abrirEd(b.dataset.ze);
  });
  app.addEventListener("change", function (e) {
    var s = e.target.closest("select[data-zd]"); if (!s) return;
    var g = grupo(s.dataset.zd), mud = {}; mud[s.dataset.zd] = s.value;
    api({ acao: "dono", mudar: mud }).then(function (d) { D = d; pintar(); toast((g ? g.nome + ": " : "") + RN[s.value]); }).catch(function (er) { toast("⚠️ " + er.message); pintar(); });
  });
  function grupo(id) { return D.grupos.filter(function (g) { return g.id === id; })[0]; }

  /* ---------- ✏️ editar ---------- */
  function abrirEd(id) {
    var g = grupo(id); if (!g) return;
    ED = g; FOTO = "";
    var f = $("zg-form").elements;
    f.nome.value = g.nome || ""; f.desc.value = g.desc || ""; f.foto.value = ""; f.anuncio.checked = !!g.anuncio; f.trancado.checked = !!g.trancado;
    $("zg-prev").hidden = true; $("zg-dres").hidden = true;
    $("zg-tit").textContent = "✏️ " + (g.nome || "Grupo");
    var ad = false; D.insts.forEach(function (i) { if (i.robo === g.dono && g.em[i.inst]) ad = g.em[i.inst].admin; });
    $("zg-sub").textContent = "Pelo " + RN[g.dono] + (ad === false ? " · ⚠️ ele não é admin deste grupo, então não consegue mudar nada" : ad == null ? " · não deu para saber se ele é admin" : " · ⭐ é admin");
    var on = D.editar && D.editar.ligado;
    $("zg-apl").disabled = !on; $("zg-apl").title = on ? "" : "Ligue ✏️ Editar grupos pelo site primeiro";
    $("zg-apl").textContent = on ? "✅ Aplicar no grupo" : "✅ Aplicar (desligado)";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  $("zg-fechar").addEventListener("click", function () { dlg.close(); });
  $("zg-form").elements.foto.addEventListener("change", function () {
    var file = this.files && this.files[0]; FOTO = "";
    if (!file) { $("zg-prev").hidden = true; return; }
    var img = new Image(), u = URL.createObjectURL(file);
    img.onload = function () {
      var lado = Math.min(img.width, img.height), cv = document.createElement("canvas"); cv.width = cv.height = 640;
      cv.getContext("2d").drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 640, 640);
      FOTO = cv.toDataURL("image/jpeg", 0.85); $("zg-prev").src = FOTO; $("zg-prev").hidden = false; URL.revokeObjectURL(u);
    };
    img.onerror = function () { toast("⚠️ Não consegui abrir essa imagem"); };
    img.src = u;
  });
  function mudancas() {
    var f = $("zg-form").elements, o = {};
    if (f.nome.value.trim() !== (ED.nome || "")) o.nome = f.nome.value;
    if (f.desc.value.trim() !== String(ED.desc || "").trim()) o.desc = f.desc.value;
    if (f.anuncio.checked !== !!ED.anuncio) o.anuncio = f.anuncio.checked;
    if (f.trancado.checked !== !!ED.trancado) o.trancado = f.trancado.checked;
    if (FOTO) o.foto = FOTO;
    return o;
  }
  function resumo(o) {
    var l = [];
    if ("nome" in o) l.push("📝 nome: “" + o.nome.trim() + "”");
    if ("desc" in o) l.push(o.desc.trim() ? "📄 descrição nova" : "📄 apagar a descrição");
    if ("anuncio" in o) l.push(o.anuncio ? "🔒 só administradores mandam mensagem" : "💬 todos mandam mensagem");
    if ("trancado" in o) l.push(o.trancado ? "🔒 só administradores mudam os dados" : "✏️ todos mudam os dados");
    if (o.foto) l.push("🖼️ foto nova");
    return l;
  }
  function enviar(simular) {
    var o = mudancas(), l = resumo(o), res = $("zg-dres");
    if (!l.length) { toast("Nada mudou ainda"); return; }
    if (!simular && !confirm("Mudar de verdade o grupo “" + ED.nome + "” pelo " + RN[ED.dono] + "?\n\n" + l.join("\n") + "\n\nTodos do grupo vão ver a mudança.")) return;
    res.hidden = false; res.className = "zg-res"; res.textContent = "⏳ " + (simular ? "Simulando…" : "Aplicando no grupo…");
    api({ acao: "aplicar", id: ED.id, o: o, simular: !!simular }).then(function (d) {
      if (d.simulado) { res.textContent = "🧪 Simulação: o " + RN[d.robo] + " mudaria " + d.mudaria.join(", ") + ". Nada foi mudado no grupo." + (d.ligado ? "" : " (Edição desligada: ligue para aplicar de verdade.)"); }
      else {
        res.className = "zg-res" + (d.falhas && d.falhas.length ? " bad" : "");
        res.textContent = "✅ Mudou: " + d.feitos.join(", ") + "." + (d.falhas && d.falhas.length ? " ⚠️ Não deu: " + d.falhas.join(" | ") : "");
        if (d.grupo) { var g = grupo(ED.id); if (g) { ["nome", "desc", "anuncio", "trancado", "foto"].forEach(function (k) { if (k in d.grupo) g[k] = d.grupo[k]; }); ED = g; } }
        FOTO = ""; $("zg-form").elements.foto.value = ""; pintar(); toast("✅ Grupo atualizado");
      }
      api().then(function (x) { D = x; pintar(); }).catch(function () {});
    }).catch(function (er) { res.className = "zg-res bad"; res.textContent = "⚠️ " + er.message; });
  }
  $("zg-sim").addEventListener("click", function () { enviar(true); });
  $("zg-apl").addEventListener("click", function () { enviar(false); });
})();
