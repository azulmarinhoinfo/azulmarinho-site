/* =========================================================
   🔗 Vincular ao banco (Farley, 28/dez/2026): janela usada no 💰 Financeiro, nas tarefas (/agenda/) e no caixa dos eventos (/admin/).
   API /api/fin-vinculo (só o administrador). Regras: lib/vinculo.js.
     AMVinc.item(k, feito)      item em aberto (ou pago à mão) → escolher o movimento do banco que já pagou/recebeu
     AMVinc.banco(id, feito)    movimento do banco → escolher o item em aberto que ele é
     AMVinc.sugestoes(el, feito) 💡 "É isto?" (movimentos do banco com um item do mesmo valor)
   "feito" é chamado depois de vincular/desvincular (a página recarrega o que precisa).
   ========================================================= */
(function () {
  if (window.AMVinc) return;
  var FONTES = { caixa: "💰 lançado à mão", tarefa: "📋 tarefa", eventos: "🎉 evento", sports: "👕 Sports", informatica: "💻 Informática", volt: "⚡ Volt", vigia: "🛡️ Vigia" };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function reais(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function dm(d) { return d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "sem data"; }
  function sem(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function get(q) { return fetch("/api/fin-vinculo?" + q, { credentials: "same-origin", cache: "no-store" }).then(ler); }
  function post(c) { return fetch("/api/fin-vinculo", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).then(ler); }
  function ler(r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.erro) throw new Error(d.erro || "Não deu certo (" + r.status + ")."); return d; }); }

  var css = document.createElement("style");
  css.textContent =
    ".vk-dlg{border:0;border-radius:16px;padding:0;width:min(560px,94vw);max-height:88vh;background:var(--card,#fff);color:var(--ink,#0f172a);box-shadow:0 20px 60px rgba(0,0,0,.3)}" +
    ".vk-dlg::backdrop{background:rgba(15,23,42,.45)}.vk-in{padding:16px 18px;display:flex;flex-direction:column;gap:10px;max-height:88vh;box-sizing:border-box}" +
    ".vk-top{display:flex;justify-content:space-between;align-items:center;gap:8px}.vk-top h3{margin:0;font-size:17px}" +
    ".vk-x{font:inherit;border:0;background:transparent;font-size:20px;cursor:pointer;color:inherit}" +
    ".vk-ref{border:1px solid var(--line,#e2e8f0);border-radius:12px;padding:10px 12px;background:var(--bg,#f8fafc)}" +
    ".vk-ref b{font-size:15px}.vk-ref small,.vk-li small{display:block;color:var(--muted,#64748b);font-size:12.5px;margin-top:2px}" +
    ".vk-busca{font:inherit;font-size:15px;padding:8px 10px;border:1px solid var(--line,#cbd5e1);border-radius:10px;background:var(--card,#fff);color:inherit;width:100%;box-sizing:border-box}" +
    ".vk-lista{overflow:auto;display:flex;flex-direction:column;gap:6px;min-height:60px}" +
    ".vk-li{display:flex;gap:10px;align-items:center;border:1px solid var(--line,#e2e8f0);border-radius:12px;padding:8px 10px}" +
    ".vk-li .vk-v{font-weight:700;white-space:nowrap}.vk-li .vk-v.s{color:#dc2626}.vk-li .vk-v.e{color:#16a34a}.vk-li>div{flex:1;min-width:0}" +
    ".vk-li.ig{border-color:#16a34a;background:rgba(22,163,74,.07)}.vk-tag{display:inline-block;font-size:11.5px;font-weight:700;color:#15803d;margin-left:4px}" +
    ".vk-b{font:inherit;font-size:13.5px;font-weight:600;border:1px solid var(--brand,#0b5fa5);background:var(--brand,#0b5fa5);color:#fff;padding:6px 11px;border-radius:999px;cursor:pointer;white-space:nowrap}" +
    ".vk-b.cl{background:transparent;color:var(--ink,#0f172a);border-color:var(--line,#cbd5e1)}.vk-b:disabled{opacity:.55;cursor:wait}" +
    ".vk-dica{font-size:13px;color:var(--muted,#64748b);margin:0}.vk-msg{font-size:14px;color:#b91c1c;margin:0}" +
    ".vk-sug{border:1px solid #f59e0b;background:rgba(245,158,11,.08);border-radius:14px;padding:12px 14px;margin:0 0 14px}" +
    ".vk-sug h2{font-size:16px;margin:0 0 4px}.vk-sug .vk-li{background:var(--card,#fff);flex-wrap:wrap}.vk-sug .vk-ac{display:flex;gap:6px;flex-wrap:wrap}" +
    ".vk-dia{position:sticky;top:0;z-index:1;background:var(--card,#fff);font-size:12.5px;font-weight:700;color:var(--muted,#64748b);padding:6px 2px 2px;text-transform:capitalize}" +
    ".vk-top-h{color:var(--ink,#0f172a);font-size:13px;text-transform:none;position:static}.vk-pisca{background:rgba(245,158,11,.25)}" +
    ".vk-barra{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.vk-barra .vk-busca{flex:1 1 200px;width:auto}" +
    ".vk-ir{font-size:13px;display:flex;gap:6px;align-items:center;white-space:nowrap}.vk-ir input{font:inherit;font-size:14px;padding:6px 8px;border:1px solid var(--line,#cbd5e1);border-radius:10px;background:var(--card,#fff);color:inherit}" +
    ".vk-rodape{display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--line,#e2e8f0);padding-top:10px}" +
    ".vk-chip{font:inherit;font-size:12.5px;font-weight:600;border:1px dashed var(--line,#cbd5e1);background:transparent;color:inherit;padding:3px 8px;border-radius:999px;cursor:pointer;white-space:nowrap}" +
    ".vk-chip.ok{border-style:solid;border-color:#16a34a;background:rgba(22,163,74,.1)}";
  document.head.appendChild(css);

  var dlg = document.createElement("dialog"); dlg.className = "vk-dlg";
  dlg.innerHTML = '<div class="vk-in"><div class="vk-top"><h3 id="vk-tit">🔗 Vincular ao banco</h3><button type="button" class="vk-x" aria-label="Fechar">✕</button></div><div id="vk-corpo"></div></div>';
  function montar() { if (!dlg.isConnected) document.body.appendChild(dlg); }
  dlg.querySelector(".vk-x").addEventListener("click", function () { dlg.close(); });
  var feitoAtual = null, aberto = null;

  function linhaBanco(b) { return (/cart/.test(b.forma || "") ? "💳 " : "🏦 ") + [dm(b.dia), b.contaNome || "", b.cli && b.cli !== b.desc ? b.cli : ""].filter(Boolean).join(" · "); }
  function linhaItem(m) { return [FONTES[m.fonte] || "", m.pago ? "✓ marcado pago à mão" : "⏳ em aberto", m.dia ? dm(m.dia) : "", m.quem && m.quem !== m.desc ? m.quem : ""].filter(Boolean).join(" · "); }
  function valor(x) { var s = x.tipo === "saida"; return '<span class="vk-v ' + (s ? "s" : "e") + '">' + (s ? "− " : "+ ") + esc(reais(x.v)) + "</span>"; }

  function mostrar(tit, html) { montar(); dlg.querySelector("#vk-tit").textContent = tit; dlg.querySelector("#vk-corpo").innerHTML = html; if (!dlg.open) dlg.showModal(); }
  function carregando(tit) { mostrar(tit, '<p class="vk-dica">Procurando…</p>'); }
  function erro(msg) { var c = dlg.querySelector("#vk-corpo"); c.insertAdjacentHTML("afterbegin", '<p class="vk-msg">⚠️ ' + esc(msg) + "</p>"); }
  function terminou(txt) { dlg.close(); try { if (window.FinApp && FinApp.toast) FinApp.toast(txt); } catch (e) {} if (feitoAtual) feitoAtual(txt); }

  function filtrar(inp, lista) {
    inp.addEventListener("input", function () {
      var q = sem(inp.value.trim()).replace(/^r\$\s*/, "");
      [].forEach.call(lista.querySelectorAll(".vk-li"), function (li) { li.hidden = !!q && sem(li.getAttribute("data-txt")).indexOf(q) < 0; });
      [].forEach.call(lista.querySelectorAll(".vk-dia"), function (h) { var n = h.nextElementSibling, vis = false; while (n && !n.classList.contains("vk-dia")) { if (!n.hidden) vis = true; n = n.nextElementSibling; } h.hidden = !vis; });
    });
  }
  /* 📅 Por data (Farley, 28/dez/2026: "vou lá na data que eu fiz o pagamento"): grupos por dia, mais novo primeiro, e ⭐ os mais parecidos no topo */
  var SEM = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  function nomeDia(d) { if (!d) return "Sem data"; var x = new Date(d + "T12:00:00"); return dm(d) + "/" + d.slice(0, 4) + " · " + SEM[x.getDay()]; }
  function txtValor(v) { var n = Number(v || 0); return [reais(n), n.toFixed(2).replace(".", ","), n.toFixed(2), String(n)].join(" "); }
  function listaPorDia(ops, linha) {
    var top = ops.filter(function (o) { return o.top; }), h = "", dia = null;
    if (top.length) h += '<div class="vk-dia vk-top-h">⭐ Mais parecidos</div>' + top.map(linha).join("");
    h += '<div class="vk-dia vk-top-h">📅 Todos, por data</div>';
    ops.forEach(function (o) { var d = o.dia || ""; if (d !== dia) { dia = d; h += '<div class="vk-dia" data-dia="' + esc(d) + '">' + esc(nomeDia(d)) + "</div>"; } h += linha(o); });
    return h;
  }
  function irData(inp, lista) {
    inp.addEventListener("change", function () {
      var d = inp.value; if (!d) return;
      var hs = [].filter.call(lista.querySelectorAll(".vk-dia[data-dia]"), function (x) { return x.getAttribute("data-dia") && x.getAttribute("data-dia") <= d; });
      var alvo = hs[0] || lista.querySelector(".vk-dia[data-dia]:last-of-type");
      if (alvo) { lista.scrollTop = alvo.offsetTop - lista.offsetTop; alvo.classList.add("vk-pisca"); setTimeout(function () { alvo.classList.remove("vk-pisca"); }, 1500); }
    });
  }
  function barra(ph) { return '<div class="vk-barra"><input class="vk-busca" type="search" placeholder="' + esc(ph) + '" aria-label="Procurar"><label class="vk-ir">📅 Ir para o dia <input type="date" class="vk-data"></label></div>'; }

  /* ---------- item → movimento do banco ---------- */
  function item(k, feito) {
    feitoAtual = feito || null; aberto = { k: k };
    carregando("🔗 Vincular ao banco");
    get("k=" + encodeURIComponent(k)).then(function (d) {
      var it = d.item, ref = '<div class="vk-ref">' + valor(it) + " <b>" + esc(it.desc || it.quem || "Item") + "</b><small>" + esc(linhaItem(it)) + "</small></div>";
      if (d.antigo) {
        mostrar("✓ Já pago antes", ref + '<p class="vk-dica">Está marcado como já pago antes: não aparece em aberto e não conta no caixa.</p><div><button type="button" class="vk-b cl" id="vk-desv">↩️ Desfazer</button></div>');
        dlg.querySelector("#vk-desv").onclick = function () { desv(k, this, true); };
        return;
      }
      if (d.vinculo) {
        var b = d.vinculo.b;
        mostrar("🔗 Vinculado ao banco", ref + '<p class="vk-dica">Está ligado a este movimento do banco (conta uma vez só):</p>' +
          (b ? '<div class="vk-ref">' + valor(b) + " <b>" + esc(b.desc || "Movimento do banco") + "</b><small>" + esc(linhaBanco(b)) + "</small></div>" : '<p class="vk-dica">O movimento do banco não está mais no caixa.</p>') +
          '<div><button type="button" class="vk-b cl" id="vk-desv">↩️ Desvincular</button></div><p class="vk-dica">Desvincular volta o item como estava antes.</p>');
        dlg.querySelector("#vk-desv").onclick = function () { desv(k, this); };
        return;
      }
      var ops = d.opcoes || [];
      mostrar("🔗 Vincular ao banco", ref +
        '<p class="vk-dica">Escolha o movimento que já veio do banco. O item fica ' + (it.tipo === "saida" ? "pago" : "recebido") + " usando ele, sem lançar outro.</p>" +
        barra("🔎 Procurar (loja, valor, ex.: 45,90)") +
        '<div class="vk-lista">' + (ops.length ? listaPorDia(ops, function (b) {
          return '<div class="vk-li' + (b.igual ? " ig" : "") + '" data-txt="' + esc([b.desc, b.cli, b.contaNome, txtValor(b.v), dm(b.dia)].join(" ")) + '"><div>' + valor(b) + (b.igual ? '<span class="vk-tag">mesmo valor</span>' : "") +
            " <b>" + esc(b.desc || "Movimento do banco") + "</b><small>" + esc(linhaBanco(b)) + (b.ligados.length ? " · já ligado a: " + esc(b.ligados.join(", ")) : "") + '</small></div><button type="button" class="vk-b" data-vk-b="' + esc(b.id) + '">Vincular</button></div>';
        }) : '<p class="vk-dica">Nenhum movimento do banco ' + (it.tipo === "saida" ? "de saída" : "de entrada") + " ainda. Se pagou em dinheiro ou num banco que não está ligado, use o ✓ de sempre.</p>") + "</div>" +
        '<div class="vk-rodape"><button type="button" class="vk-b cl" id="vk-antigo">✓ Já pago antes (não lançar)</button><span class="vk-dica">Pago em conta antiga ou fora do site: sai do em aberto sem entrar no caixa.</span></div>');
      filtrar(dlg.querySelector(".vk-busca"), dlg.querySelector(".vk-lista"));
      irData(dlg.querySelector(".vk-data"), dlg.querySelector(".vk-lista"));
      dlg.querySelector("#vk-antigo").onclick = function () {
        if (!confirm("Marcar como já pago antes?\n\nSai do em aberto e não lança nada no caixa. Dá para desfazer.")) return;
        var bt = this; bt.disabled = true;
        post({ acao: "antigo", k: k }).then(function () { terminou("✓ Marcado como pago antes"); }).catch(function (e) { bt.disabled = false; erro(e.message); });
      };
      dlg.querySelector(".vk-lista").onclick = function (e) {
        var bt = e.target.closest("[data-vk-b]"); if (!bt) return;
        var bb = ops.filter(function (o) { return o.id === bt.getAttribute("data-vk-b"); })[0];
        vincOuDividir(k, bt.getAttribute("data-vk-b"), bb ? bb.v : 0, it.v, bt);
      };
    }).catch(function (e) { mostrar("🔗 Vincular ao banco", ""); erro(e.message); });
  }

  /* ---------- movimento do banco → item ---------- */
  function banco(id, feito) {
    feitoAtual = feito || null; aberto = { b: id };
    carregando("🔗 De qual item é?");
    get("b=" + encodeURIComponent(id)).then(function (d) {
      var b = d.b, ref = '<div class="vk-ref">' + valor(b) + " <b>" + esc(b.desc || "Movimento do banco") + "</b><small>" + esc(linhaBanco(b)) + "</small></div>";
      var lig = (d.ligados || []).length ? '<p class="vk-dica">Já ligado a:</p>' + d.ligados.map(function (x) {
        return '<div class="vk-li"><div><b>' + esc(x.d || "Item") + "</b><small>" + esc(reais(x.v)) + '</small></div><button type="button" class="vk-b cl" data-vk-desv="' + esc(x.k) + '">↩️ Desvincular</button></div>';
      }).join("") : "";
      var ops = d.opcoes || [];
      mostrar("🔗 De qual item é?", ref + lig +
        '<p class="vk-dica">Escolha o item em aberto (ou já marcado pago à mão) que é este movimento. Ele fica ' + (b.tipo === "saida" ? "pago" : "recebido") + " e conta uma vez só.</p>" +
        barra("🔎 Procurar (evento, tarefa, cliente, valor)") +
        '<div class="vk-lista">' + (ops.length ? listaPorDia(ops, function (m) {
          return '<div class="vk-li' + (m.igual ? " ig" : "") + '" data-txt="' + esc([m.desc, m.quem, FONTES[m.fonte], txtValor(m.v), dm(m.dia)].join(" ")) + '"><div>' + valor(m) + (m.igual ? '<span class="vk-tag">mesmo valor</span>' : "") +
            " <b>" + esc(m.desc || m.quem || "Item") + "</b><small>" + esc(linhaItem(m)) + '</small></div><button type="button" class="vk-b" data-vk-k="' + esc(m.k) + '">É este</button></div>';
        }) : '<p class="vk-dica">Nenhum item ' + (b.tipo === "saida" ? "a pagar" : "a receber") + " parecido.</p>") + "</div>");
      filtrar(dlg.querySelector(".vk-busca"), dlg.querySelector(".vk-lista"));
      irData(dlg.querySelector(".vk-data"), dlg.querySelector(".vk-lista"));
      dlg.querySelector("#vk-corpo").onclick = function (e) {
        var bt = e.target.closest("[data-vk-k]"); if (bt) { var mm = ops.filter(function (o) { return o.k === bt.getAttribute("data-vk-k"); })[0]; return vincOuDividir(bt.getAttribute("data-vk-k"), id, b.v, mm ? mm.v : 0, bt); }
        var bd = e.target.closest("[data-vk-desv]"); if (bd) return desv(bd.getAttribute("data-vk-desv"), bd);
      };
    }).catch(function (e) { mostrar("🔗 De qual item é?", ""); erro(e.message); });
  }

  /* ✂️ O movimento do banco é maior que o item (ex.: Pix de 420 que pagou Netflix 200 + outros): usa só a parte do item
     e o resto fica livre para outro vínculo (lib/dividir.js, 29/dez/2026) */
  function vincOuDividir(k, b, vB, vI, bt) {
    if (!(vB > vI + 0.009 && vI > 0)) return vinc(k, b, bt);
    var sobra = Math.round((vB - vI) * 100) / 100;
    if (!confirm("✂️ Este movimento do banco é de " + reais(vB) + " e o item é de " + reais(vI) + ".\n\nOK = usar só " + reais(vI) + " dele; o resto (" + reais(sobra) + ") fica livre para vincular a outra coisa.\nCancelar = vincular o movimento inteiro.")) return vinc(k, b, bt);
    if (bt) { bt.disabled = true; bt.textContent = "Dividindo…"; }
    return post({ acao: "dividir", b: b, valores: [vI] }).then(function (d) { return vinc(k, d.partes[0].id, bt); })
      .catch(function (e) { if (bt) { bt.disabled = false; bt.textContent = "Vincular"; } erro(e.message); });
  }
  function vinc(k, b, bt) {
    if (bt) { bt.disabled = true; bt.textContent = "Ligando…"; }
    return post({ acao: "vincular", k: k, b: b }).then(function () { terminou("🔗 Vinculado ao banco"); })
      .catch(function (e) { if (bt) { bt.disabled = false; bt.textContent = "Vincular"; } erro(e.message); });
  }
  function desv(k, bt, antigo) {
    if (!confirm(antigo ? "Desfazer o \"já pago antes\"?\n\nO item volta como estava (em aberto, se estava em aberto)." : "Desvincular?\n\nO item volta como estava antes (em aberto, se estava em aberto) e o movimento do banco fica sozinho.")) return;
    if (bt) bt.disabled = true;
    post({ acao: "desvincular", k: k }).then(function () { terminou(antigo ? "↩️ Voltou para o em aberto" : "↩️ Desvinculado"); }).catch(function (e) { if (bt) bt.disabled = false; erro(e.message); });
  }

  /* ---------- 💡 É isto? ---------- */
  var sugCache = null, sugMostrar = 4;
  function sugestoes(el, feito, recarregar) {
    if (!el) return;
    function desenha() {
      var l = sugCache || [];
      if (!l.length) { el.innerHTML = ""; el.hidden = true; return; }
      el.hidden = false;
      el.innerHTML = '<div class="vk-sug"><h2>🔗 É isto? (' + l.length + ') <a href="/financeiro/vincular.html" style="font-size:13px;font-weight:600;margin-left:6px">Ver todos os pendentes</a></h2>' +
        '<p class="vk-dica" style="margin-bottom:8px">Movimentos do banco com o mesmo valor de um item em aberto ou marcado pago à mão. Confirme para não contar duas vezes.</p>' +
        '<div class="vk-lista">' + l.slice(0, sugMostrar).map(function (s, i) {
          var b = s.b, m = s.item;
          return '<div class="vk-li"><div>' + valor(b) + " <b>" + esc(b.desc || "Movimento do banco") + "</b><small>" + esc(linhaBanco(b)) + "</small>" +
            "<small>parece ser: <b>" + esc(m.desc || m.quem || "Item") + "</b> · " + esc(linhaItem(m)) + (s.outros > 0 ? " · mais " + s.outros + " com o mesmo valor" : "") + (s.zap ? " · " + (s.zap.tarefa ? "📋 está na sua agenda" : s.zap.enviado ? "📲 perguntei no WhatsApp" : "📲 vou perguntar no WhatsApp") : "") + "</small></div>" +
            '<div class="vk-ac"><button type="button" class="vk-b" data-sg-ok="' + i + '">✓ É isto</button><button type="button" class="vk-b cl" data-sg-nao="' + i + '">✕ Não é</button>' +
            (s.outros > 0 ? '<button type="button" class="vk-b cl" data-sg-out="' + i + '">🔍 Outro</button>' : "") + "</div></div>";
        }).join("") + "</div>" + (l.length > sugMostrar ? '<p style="margin:8px 0 0"><button type="button" class="vk-b cl" data-sg-mais="1">Ver mais ' + (l.length - sugMostrar) + "</button></p>" : "") + "</div>";
    }
    el.onclick = function (e) {
      var l = sugCache || [], t;
      if ((t = e.target.closest("[data-sg-mais]"))) { sugMostrar += 10; desenha(); return; }
      if ((t = e.target.closest("[data-sg-ok]"))) { var s = l[+t.getAttribute("data-sg-ok")]; feitoAtual = function (x) { sugCache = null; if (feito) feito(x); }; t.disabled = true; post({ acao: "vincular", k: s.item.k, b: s.b.id }).then(function () { sugCache = l.filter(function (z) { return z !== s; }); desenha(); try { FinApp.toast("🔗 Vinculado"); } catch (er) {} if (feito) feito("🔗 Vinculado"); }).catch(function (er) { t.disabled = false; alert(er.message); }); return; }
      if ((t = e.target.closest("[data-sg-nao]"))) { var s2 = l[+t.getAttribute("data-sg-nao")]; t.disabled = true; post({ acao: "naoE", k: s2.item.k, b: s2.b.id }).then(function () { sugCache = null; carregar(); }).catch(function (er) { t.disabled = false; alert(er.message); }); return; }
      if ((t = e.target.closest("[data-sg-out]"))) { var s3 = l[+t.getAttribute("data-sg-out")]; banco(s3.b.id, function (x) { sugCache = null; if (feito) feito(x); }); }
    };
    function carregar() { get("sug=1").then(function (d) { sugCache = d.sug || []; desenha(); }).catch(function () { el.hidden = true; }); }
    if (sugCache && !recarregar) desenha(); else carregar();
  }

  /* ✓ Já pago antes direto da linha do ⏳ Em aberto (sem abrir a janela) */
  function antigo(k, desc, feito) {
    if (!confirm("Já pago antes?" + (desc ? "\n\n" + desc : "") + "\n\nSai do em aberto e não lança nada no caixa. Dá para desfazer em ↩️ Já pagos antes.")) return Promise.resolve(false);
    return post({ acao: "antigo", k: k }).then(function () { try { if (window.FinApp && FinApp.toast) FinApp.toast("✓ Tirado da lista (já pago antes)"); } catch (e) {} if (feito) feito(); return true; })
      .catch(function (e) { alert(e.message); return false; });
  }
  /* ↩️ Os marcados "Já pago antes" (para desfazer) */
  function antigos(feito) {
    feitoAtual = feito || null;
    carregando("✓ Já pagos antes");
    get("antigos=1").then(function (d) {
      var l = d.antigos || [];
      var ea = d.evAntigos && d.evAntigos.n ? '<p class="vk-dica">🎉 Eventos até ' + esc(dm(d.evAntigos.ate)) + " tirados do Financeiro: " + esc(d.evAntigos.n) + " itens · " + esc((d.evAntigos.eventos || []).join(", ")) + "</p>" : "";
      mostrar("✓ Já pagos antes", '<p class="vk-dica">Itens tirados do Financeiro sem lançar no caixa (continuam no lugar deles).</p>' + ea + '<div class="vk-lista">' + (l.length ? l.map(function (x) {
        return '<div class="vk-li"><div><b>' + esc(x.d || "Item") + "</b><small>" + esc(reais(x.v)) + '</small></div><button type="button" class="vk-b cl" data-vk-volta="' + esc(x.k) + '">↩️ Desfazer</button></div>';
      }).join("") : '<p class="vk-dica">Nenhum.</p>') + "</div>");
      dlg.querySelector(".vk-lista").onclick = function (e) { var b = e.target.closest("[data-vk-volta]"); if (b) desv(b.getAttribute("data-vk-volta"), b, true); };
    }).catch(function (e) { mostrar("✓ Já pagos antes", ""); erro(e.message); });
  }

  window.AMVinc = { item: item, banco: banco, sugestoes: sugestoes, antigos: antigos, antigo: antigo, limparCache: function () { sugCache = null; } };
})();
