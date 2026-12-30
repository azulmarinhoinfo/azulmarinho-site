/* =========================================================
   💰🤖 Cobrança automática e 📣 divulgação de vagas na página /assinaturas/ (30/dez/2026)
   Fica separado do index.html (outras partes da página mudam ao mesmo tempo) e grava em /api/assinaturas-cob
   (chave própria no KV, não mexe no 💾 salvar das assinaturas). Explicação completa: lib/assinaturas-cobranca.js.
   Aparece:
     • na página de cada assinatura (#servicos/<id>): alerta de vagas, 🤖 Cobrança automática (como cobra, o que sai e quando)
       e 📣 Divulgar sozinho;
     • no painel de todas (#servicos): opções gerais, pagamentos ligados sozinhos e o registro;
     • no 📣 Post de vagas: 📲 postar no status do WhatsApp do H4 ou do Bob.
   ========================================================= */
(function () {
  "use strict";
  var C = null, carregando = null, abertos = {};
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function reais(v) { return "R$ " + (Math.round((+v || 0) * 100) / 100).toFixed(2).replace(".", ","); }
  function dm(d) { return d ? d.slice(8, 10) + "/" + d.slice(5, 7) : ""; }
  function quando(ms) { if (!ms) return ""; var d = new Date(ms - 3 * 3600000).toISOString(); return d.slice(8, 10) + "/" + d.slice(5, 7) + " " + d.slice(11, 16); }
  function aviso(t) { var el = $("toast") || null; if (el) { el.textContent = t; el.classList.add("on"); setTimeout(function () { el.classList.remove("on"); }, 3200); } else alert(t); }
  function api(corpo) {
    return fetch("/api/assinaturas-cob", corpo ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok || d.erro) throw new Error(d.erro || "Não deu certo (" + r.status + ")"); return d; }); });
  }
  function carregar(forcar) {
    if (C && !forcar) return Promise.resolve(C);
    if (carregando && !forcar) return carregando;
    carregando = api().then(function (d) { C = d; carregando = null; pintar(); return d; }).catch(function (e) { carregando = null; throw e; });
    return carregando;
  }
  function sidAtual() { var h = location.hash.slice(1).split("/"); return h[0] === "servicos" && h[1] && !/^g-/.test(h[1]) ? h[1] : ""; }
  function noPainel() { var h = location.hash.slice(1); return h === "servicos" || h === ""; }

  var TIPO_ALVO = { grupo: "👥 no grupo", pessoa: "👤 no particular" };
  function estadoGeral() {
    if (!C) return "";
    var c = C.cfg || {}, h4 = C.h4 || {}, md = c.modo || "teste";
    var txt = md === "ligado" ? "✅ <b>Cobrando de verdade</b> nas assinaturas com 🤖 ligado"
      : md === "teste" ? "🧪 <b>Em teste</b>: uma mensagem de exemplo por assinatura e passo, só para o seu número (" + esc(c.numeroTeste || "") + "). Nada vai para clientes."
      : "⏸️ <b>Desligada</b>: nada sai";
    var bt = function (m, r) { return m === md ? "" : ' <button type="button" class="btn peq" data-cobmodo="' + m + '">' + r + "</button>"; };
    return '<p class="dica">💰 Cobrança das assinaturas: ' + txt + (c.modoEm ? " (desde " + esc(c.modoEm) + ")" : "") + ". Manda só no horário do H4 (" + esc(h4.de || "") + " às " + esc(h4.ate || "") + ")." +
      bt("desligado", "⏸️ Desligar") + bt("teste", "🧪 Teste") + bt("ligado", "✅ Cobrar de verdade") + "</p>";
  }

  /* ---------- 📺 página de uma assinatura ---------- */
  function blocoServ(sid) {
    var cs = C.serv[sid]; if (!cs) return "";
    var vg = C.vagas[sid] || 0, h = "";
    if (vg > 0) {
      h += '<div class="cob-alerta" style="border:2px solid #B91C1C;background:#FEF2F2;color:#7F1D1D;border-radius:12px;padding:10px 14px;margin:10px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
        "<b style=\"font-size:1.05em\">🎟️ Faltam " + vg + (vg > 1 ? " pessoas" : " pessoa") + " no grupo</b>" +
        '<span style="flex:1"></span><button type="button" class="btn peq prim" data-post="' + esc(sid) + '">📣 Post de vagas</button>' +
        '<button type="button" class="btn peq" data-cobdiv="' + esc(sid) + '">' + (cs.div.ligado ? "🤖 Divulgando sozinho ✓" : "🤖 Divulgar sozinho") + "</button></div>";
    }
    var meus = ((C.previa && C.previa.itens) || []).filter(function (x) { return x.sid === sid; });
    var ab = abertos[sid] ? " open" : "";
    h += '<details class="det-g cob-serv"' + ab + ' data-cobdet="' + esc(sid) + '"><summary>🤖 Cobrança automática ' + (cs.robo ? '<span class="tag t-ok">ligada nesta assinatura</span>' : '<span class="tag t-cinza">desligada</span>') + "</summary><div style=\"padding:6px 2px\">";
    h += estadoGeral();
    h += '<form data-cobform="' + esc(sid) + '" style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));align-items:end">' +
      '<label style="grid-column:1/-1"><input type="checkbox" name="robo"' + (cs.robo ? " checked" : "") + "> 🤖 O robô cobra esta assinatura de verdade (dias 5, 10 e 15). No 🧪 teste, todas mandam exemplo só para você.</label>" +
      '<label>Onde cobra<select name="modo"><option value="auto"' + (cs.modoEsc === "auto" ? " selected" : "") + ">Automático: " + (cs.modo === "grupo" ? "no grupo" : "no particular") + '</option><option value="grupo"' + (cs.modoEsc === "grupo" ? " selected" : "") + '>👥 No grupo do WhatsApp</option><option value="individual"' + (cs.modoEsc === "individual" ? " selected" : "") + ">👤 No particular (cada pessoa)</option></select></label>" +
      '<label>Depois do dia 15<select name="depois"><option value="auto"' + (cs.depoisEsc === "auto" ? " selected" : "") + ">Automático: " + (cs.depois === "continuar" ? "continua cobrando" : "tarefa para mim") + '</option><option value="tarefa"' + (cs.depoisEsc === "tarefa" ? " selected" : "") + '>📋 Para e cria tarefa para mim</option><option value="continuar"' + (cs.depoisEsc === "continuar" ? " selected" : "") + ">🔁 Continua cobrando no particular</option></select></label>" +
      '<label>Cobrar a cada (dias)<input name="intervalo" type="number" min="1" max="7" value="' + cs.intervalo + '"></label>' +
      '<label>Todo dia depois de (dias)<input name="diarioApos" type="number" min="1" max="45" value="' + cs.diarioApos + '"></label>' +
      '<label>Dia do vencimento<input name="dia" type="number" min="1" max="28" value="' + cs.dia + '"></label>' +
      '<label style="grid-column:1/-1"><input type="checkbox" name="renov"' + (cs.renov ? " checked" : "") + "> 📆 Anuais: lembrar da renovação (última semana de novembro, 05/12, 10/12 e 15/12) quem ainda não confirmou</label>" +
      '<div style="grid-column:1/-1"><button type="submit" class="btn peq prim">💾 Salvar</button></div></form>';
    h += '<p class="dica">Padrão: dia 5 lembra que vence dia 10, dia 10 cobra quem não pagou, dia 15 avisa do atraso. Anual: só em janeiro (e 02/01 também). Com grupo, os lembretes vão no grupo sem citar ninguém; ' +
      "depois do 15, a cobrança é no particular (" + cs.intervalo + " em " + cs.intervalo + " dias e, passados " + cs.diarioApos + " dias, todo dia) ou vira tarefa para você. Quem pagou sai da cobrança na hora. Na véspera do vencimento você recebe quem pagou e quem não pagou.</p>";
    if (cs.robo || (C.cfg && C.cfg.modo === "teste")) {
      h += "<h4 style=\"margin:10px 0 4px\">📅 O que vai sair (próximos 45 dias)</h4>";
      if (!meus.length) h += '<p class="dica">Nada para mandar: todo mundo em dia ou fora das datas.</p>';
      else h += "<ul style=\"margin:0;padding-left:18px\">" + meus.slice(0, 40).map(function (x) {
        return "<li>" + (x.feito ? "✅ " : "") + "<b>" + dm(x.dia) + "</b> · " + esc(x.nomeTipo) + " · " + (TIPO_ALVO[x.alvo] || "") + (x.nome ? " · " + esc(x.nome) : "") + (x.v ? " · " + reais(x.v) : "") +
          (x.semNumero ? ' <span class="tag t-bad">sem WhatsApp no cadastro</span>' : "") + ' <details style="display:inline"><summary style="display:inline;cursor:pointer">ver texto</summary><pre style="white-space:pre-wrap;font:inherit;background:var(--card,#f8fafc);padding:6px;border-radius:8px">' + esc(x.texto) + "</pre></details></li>";
      }).join("") + "</ul>";
    }
    /* 📣 divulgação desta assinatura */
    h += "<h4 style=\"margin:12px 0 4px\">📣 Divulgar vagas sozinho</h4>" +
      '<form data-cobdivform="' + esc(sid) + '" style="display:flex;flex-wrap:wrap;gap:10px;align-items:end">' +
      '<label><input type="checkbox" name="ligado"' + (cs.div.ligado ? " checked" : "") + "> Postar no status quando sobrar vaga</label>" +
      '<label><input type="checkbox" name="h4"' + (cs.div.robos.indexOf("h4") >= 0 ? " checked" : "") + "> 💼 Status do H4</label>" +
      '<label><input type="checkbox" name="bob"' + (cs.div.robos.indexOf("bob") >= 0 ? " checked" : "") + "> 🎉 Status do Bob</label>" +
      '<label>A cada (dias)<input name="cada" type="number" min="1" max="14" value="' + cs.div.cada + '" style="width:70px"></label>' +
      '<button type="submit" class="btn peq">💾 Salvar</button></form>' +
      '<p class="dica">' + (C.cfg.div && C.cfg.div.ligado ? "✅ Divulgação automática ligada (chave geral)." : "⏸️ A chave geral da divulgação está desligada (no painel de todas as assinaturas). Nada é postado até você ligar.") +
      " Cada post usa uma frase diferente e a quantidade de vagas do dia. Instagram e Facebook ainda não (precisa de uma conta comercial ligada à Meta).</p>";
    if (C.textosDiv && C.textosDiv[sid]) h += '<details><summary>Próximo post</summary><pre style="white-space:pre-wrap;font:inherit">' + esc(C.textosDiv[sid]) + "</pre></details>";
    return h + "</div></details>";
  }

  /* ---------- 📋 painel de todas ---------- */
  function blocoPainel() {
    var c = C.cfg, h = '<details class="det-g cob-painel"' + (abertos._painel ? " open" : "") + ' data-cobdet="_painel"><summary>🤖 Cobrança automática e divulgação</summary><div style="padding:6px 2px">';
    h += estadoGeral();
    var lig = Object.keys(C.serv).filter(function (k) { return C.serv[k].robo; }).length;
    h += '<p class="dica">' + lig + (lig === 1 ? " assinatura com" : " assinaturas com") + " 🤖 cobrança ligada. Ligue em cada assinatura (🔎 Detalhar › 🤖 Cobrança automática).</p>";
    h += '<form data-cobcfg="1" style="display:grid;gap:6px">' +
      '<label><input type="checkbox" name="autoVinc"' + (c.autoVinc ? " checked" : "") + "> 🔗 Pagamento que cai no banco e bate com UMA pessoa (nome do Pix + valor): ligar sozinho e tirar da cobrança</label>" +
      '<label><input type="checkbox" name="resumo"' + (c.resumo ? " checked" : "") + "> 🔎 Véspera do vencimento: me avisar quem pagou e quem não pagou</label>" +
      '<label><input type="checkbox" name="semanal"' + (c.semanal ? " checked" : "") + "> 🧹 Toda segunda: tarefa com as conversas paradas no Painel do WhatsApp</label>" +
      '<label><input type="checkbox" name="avisoZap"' + (c.avisoZap ? " checked" : "") + "> 📲 Mandar esses avisos também no meu WhatsApp (pelo H4)</label>" +
      '<div><button type="submit" class="btn peq prim">💾 Salvar</button></div></form>';
    h += '<p style="margin:10px 0 4px"><b>📣 Divulgação automática (chave geral):</b> ' + (c.div && c.div.ligado ? "✅ ligada" + (c.div.em ? " desde " + esc(c.div.em) : "") + ' <button type="button" class="btn peq" data-cobdivgeral="0">Desligar</button>' : '⏸️ desligada <button type="button" class="btn peq" data-cobdivgeral="1">Ligar</button>') + "</p>";
    h += '<p><button type="button" class="btn peq" data-cobsimular="1">🧪 Simular a rodada agora</button> <small class="dica">Conta o que sairia agora, sem mandar nada.</small></p>';
    if ((C.autov || []).length) h += "<h4 style=\"margin:10px 0 4px\">🔗 Ligados sozinho</h4><ul style=\"margin:0;padding-left:18px\">" + C.autov.slice(0, 15).map(function (x) { return "<li>" + dm(x.dia) + " · " + esc(x.nome) + " · " + esc(x.serv) + " · " + reais(x.v) + "</li>"; }).join("") + "</ul>";
    var log = (C.log || []).slice(0, 15);
    if (log.length) h += "<details><summary>📜 Últimos envios e erros</summary><ul style=\"margin:0;padding-left:18px\">" + log.map(function (x) {
      return "<li>" + quando(x.em) + " · " + esc(x.tipo || "") + (x.alvo ? " · " + (TIPO_ALVO[x.alvo] || "") : "") + (x.nome ? " · " + esc(x.nome) : "") + (x.teste ? " · 🧪 teste" : "") + (x.erro ? ' · <span style="color:#B91C1C">⚠️ ' + esc(x.erro) + "</span>" : "") + "</li>";
    }).join("") + "</ul></details>";
    if (C.ultima) h += '<p class="dica">Última rodada: ' + quando(C.ultima) + " (roda sozinha às 10h, 12h, 18h e 22h, só manda no horário do H4).</p>";
    return h + "</div></details>";
  }

  /* ---------- colocar na tela (a página redesenha tudo a cada mudança: põe de novo) ---------- */
  function pintar() {
    var ct = $("conteudo"); if (!ct || !C) return;
    var velho = ct.querySelector(".cob-raiz"); if (velho) velho.remove();
    var sid = sidAtual(), html = "";
    if (sid && C.serv[sid]) html = blocoServ(sid);
    else if (noPainel()) html = blocoPainel();
    if (!html) return;
    var div = document.createElement("div"); div.className = "cob-raiz"; div.innerHTML = html;
    var cab = ct.querySelector(".pg-cab"), lugar = $("cob-lugar");
    /* 30/dez/2026 (Farley): na página da assinatura fica guardado e abre pelo botão 🤖 Cobrança automática do cartão 🔴 Falta pagar */
    if (sid && lugar) lugar.appendChild(div);
    else if (sid && cab) cab.insertAdjacentElement("afterend", div); else ct.insertBefore(div, ct.firstChild);
  }
  var obs = null;
  function vigiar() {
    var ct = $("conteudo"); if (!ct) { setTimeout(vigiar, 500); return; }
    obs = new MutationObserver(function () { if (!ct.querySelector(".cob-raiz")) { obs.disconnect(); pintar(); obs.observe(ct, { childList: true }); } });
    obs.observe(ct, { childList: true });
    carregar().catch(function () {});
  }
  window.addEventListener("hashchange", function () { setTimeout(pintar, 50); });

  function lerForm(f) { var o = {}; Array.prototype.forEach.call(f.elements, function (el) { if (!el.name) return; o[el.name] = el.type === "checkbox" ? el.checked : el.value; }); return o; }
  document.addEventListener("toggle", function (e) { var d = e.target; if (d && d.dataset && d.dataset.cobdet) abertos[d.dataset.cobdet] = d.open; }, true);
  document.addEventListener("submit", function (e) {
    var f = e.target, sid;
    if ((sid = f.dataset.cobform)) {
      e.preventDefault();
      var o = lerForm(f), atual = C.serv[sid] || {};
      if (o.robo && !atual.robo && !confirm("Ligar a cobrança automática desta assinatura?\n\nSó cobra os clientes quando a cobrança das assinaturas estiver em ✅ Cobrar de verdade.")) return;
      api({ acao: "serv", sid: sid, cfg: { robo: o.robo, modo: o.modo, depois: o.depois, intervalo: +o.intervalo, diarioApos: +o.diarioApos, dia: +o.dia, renov: o.renov, div: atual.div } })
        .then(function (d) { C = d; pintar(); aviso("💾 Cobrança salva"); }).catch(function (er) { aviso("⚠️ " + er.message); });
    } else if ((sid = f.dataset.cobdivform)) {
      e.preventDefault();
      var p = lerForm(f), at = C.serv[sid] || {}, robos = [];
      if (p.h4) robos.push("h4"); if (p.bob) robos.push("bob");
      if (p.ligado && !robos.length) { aviso("Escolha o status do H4, do Bob ou os dois."); return; }
      api({ acao: "serv", sid: sid, cfg: { robo: at.robo, modo: at.modoEsc, depois: at.depoisEsc, intervalo: at.intervalo, diarioApos: at.diarioApos, dia: at.dia, renov: at.renov, div: { ligado: p.ligado, robos: robos, cada: +p.cada } } })
        .then(function (d) { C = d; pintar(); aviso("💾 Divulgação salva"); }).catch(function (er) { aviso("⚠️ " + er.message); });
    } else if (f.dataset.cobcfg) {
      e.preventDefault();
      var g = lerForm(f);
      api({ acao: "cfg", autoVinc: g.autoVinc, resumo: g.resumo, semanal: g.semanal, avisoZap: g.avisoZap }).then(function (d) { C = d; pintar(); aviso("💾 Salvo"); }).catch(function (er) { aviso("⚠️ " + er.message); });
    }
  }, true);
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-cobdiv],[data-cobdivgeral],[data-cobsimular],[data-cobstatus],[data-cobmodo]"); if (!b) return;
    if (b.dataset.cobmodo) {
      var m = b.dataset.cobmodo, cf = "";
      if (m === "ligado") { cf = prompt("Cobrar DE VERDADE os clientes das assinaturas com 🤖 ligado?\n\nEscreva LIGAR para confirmar:"); if (!cf) return; }
      api({ acao: "modo", modo: m, confirma: cf }).then(function (d) { C = d; pintar(); aviso(m === "ligado" ? "✅ Cobrança ligada" : m === "teste" ? "🧪 Cobrança em teste (só o seu número)" : "⏸️ Cobrança desligada"); }).catch(function (er) { aviso("⚠️ " + er.message); });
      return;
    }
    if (b.dataset.cobdiv) {
      var sid = b.dataset.cobdiv; abertos[sid] = true; pintar();
      var f = document.querySelector('[data-cobdivform="' + sid + '"]'); if (f) f.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (b.dataset.cobdivgeral) {
      var ligar = b.dataset.cobdivgeral === "1", conf = "";
      if (ligar) { conf = prompt("Ligar a divulgação automática?\nOs robôs vão postar no status do WhatsApp nas assinaturas em que você ligou \"Divulgar sozinho\".\n\nEscreva LIGAR para confirmar:"); if (!conf) return; }
      api({ acao: "div", ligar: ligar, confirma: conf }).then(function (d) { C = d; pintar(); aviso(ligar ? "✅ Divulgação ligada" : "⏸️ Divulgação desligada"); }).catch(function (er) { aviso("⚠️ " + er.message); });
    } else if (b.dataset.cobsimular) {
      b.disabled = true;
      api({ acao: "rodar", simular: true }).then(function (d) {
        C = d; pintar(); var r = d.rodada || {};
        aviso("🧪 Agora sairiam " + (r.simulados || 0) + " mensagens" + (r.erros ? " · " + r.erros + " com problema (veja o registro)" : "") + (r.motivo ? " · " + r.motivo : ""));
      }).catch(function (er) { aviso("⚠️ " + er.message); b.disabled = false; });
    } else if (b.dataset.cobstatus) {
      postarStatus(b.dataset.cobstatus);
    }
  });

  /* ---------- 📣 Post de vagas: postar no status do WhatsApp ---------- */
  function postarStatus(robo) {
    var txt = ($("po-texto") || {}).value || "";
    var sid = window.__postSid || sidAtual();
    if (!sid) { aviso("Abra o post pela página da assinatura."); return; }
    txt = txt.replace(/\*/g, "").trim();
    if (!txt) { aviso("Escreva o texto do post."); return; }
    if (!confirm("Postar AGORA no status do WhatsApp do " + (robo === "bob" ? "🎉 Bob (seu número)" : "💼 H4 (número da empresa)") + "?\n\n" + txt.slice(0, 300))) return;
    api({ acao: "status", sid: sid, robo: robo, texto: txt }).then(function () { aviso("📲 Postado no status do " + (robo === "bob" ? "Bob" : "H4")); }).catch(function (er) { aviso("⚠️ " + er.message); });
  }
  function botoesPost() {
    var d = $("d-post"); if (!d || d.querySelector("[data-cobstatus]")) return;
    var ac = d.querySelector(".acoes"); if (!ac) return;
    ac.insertAdjacentHTML("beforebegin", '<div class="acoes" style="margin-top:6px"><button class="btn" type="button" data-cobstatus="h4">📲 Status do H4</button><button class="btn" type="button" data-cobstatus="bob">📲 Status do Bob</button></div>');
  }
  /* guarda de qual assinatura é o post (o botão 📣 pode estar no painel de todas) */
  document.addEventListener("click", function (e) { var b = e.target.closest("[data-post],[data-postr]"); if (b) window.__postSid = b.dataset.post || b.dataset.postr; }, true);
  document.addEventListener("DOMContentLoaded", function () { botoesPost(); vigiar(); });
  if (document.readyState !== "loading") { botoesPost(); vigiar(); }
})();
