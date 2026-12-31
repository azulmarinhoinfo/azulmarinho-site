/* =========================================================
   👨‍👩‍👧‍👦 Para quem é + 📊 Dashboard do Financeiro (Farley, 28/dez/2026)
   Carregado pela /financeiro/ depois do script principal (que expõe window.FinApp).
   API: /api/fin-pessoas (functions/api/fin-pessoas.js, regras em lib/fin-pessoas.js).
   - Marcar cada lançamento: Farley, Nayane, cada filho, ou Casal / Filhos / Família (conjuntos).
     Botões: Só esta · 💡 Sugerir nas próximas (vem pré-marcada para confirmar) · ⚡ Aplicar sempre (já entra marcada).
   - Dashboard no topo do 📊 Painel: período (dia, semana, mês, ano ou tudo, com vários escolhidos ou De/Até),
     pessoa ou grupo, conta ou cartão, empresa, gastos/entradas. Gráfico no tempo, por pessoa, por marcação,
     por categoria, por conta e os maiores gastos. Filtros guardados no aparelho ("fin:dash").
   ========================================================= */
(function () {
  var A = window.FinApp; if (!A) return;
  var esc = A.esc, reais = A.reais;
  var D = null, carregandoD = false, velho = false;
  var MES3 = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  var PES = [
    { id: "farley", nome: "Farley", ic: "👨" }, { id: "nayane", nome: "Nayane", ic: "👩" }, { id: "helena", nome: "Helena", ic: "👧" },
    { id: "henrique", nome: "Henrique", ic: "👦" }, { id: "heloisa", nome: "Heloísa", ic: "👧" }, { id: "heitor", nome: "Heitor", ic: "👶" }];
  var GRU = [
    { id: "familia", nome: "Família", ic: "👨‍👩‍👧‍👦", ids: ["farley", "nayane", "helena", "henrique", "heloisa", "heitor"] },
    { id: "casal", nome: "Casal", ic: "💑", ids: ["farley", "nayane"] },
    { id: "filhos", nome: "Filhos", ic: "🧒", ids: ["helena", "henrique", "heloisa", "heitor"] }];

  /* ---------- estilo (só desta parte) ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".pz-chip{font:inherit;font-size:13px;font-weight:600;border:1px dashed var(--line);background:var(--bg);color:var(--ink);padding:4px 9px;border-radius:999px;cursor:pointer;white-space:nowrap}" +
    ".pz-chip.ok{border-style:solid;border-color:var(--brand);background:var(--brand-soft)}.pz-chip.sug{border-style:solid;border-color:#f59e0b;background:rgba(245,158,11,.12)}" +
    ".pz-pes{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}.pz-pes button{font:inherit;font-size:14.5px;font-weight:600;border:2px solid var(--line);background:var(--bg);color:var(--ink);padding:7px 12px;border-radius:999px;cursor:pointer}" +
    ".pz-pes button[aria-pressed=\"true\"]{border-color:var(--brand);background:var(--brand);color:#fff}.pz-pes.g button{font-size:13.5px;padding:4px 10px;border-width:1px}" +
    ".pz-acoes{display:grid;gap:8px;margin-top:12px}.pz-acoes button{text-align:left;justify-content:flex-start}.pz-acoes small{display:block;font-weight:400;color:var(--muted);font-size:12.5px}" +
    ".dz-f{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}.dz-f select,.dz-f input{font:inherit;font-size:14px;padding:6px 9px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink)}" +
    ".dz-seg{display:inline-flex;border:1px solid var(--line);border-radius:999px;overflow:hidden}.dz-seg button{font:inherit;font-size:13.5px;font-weight:600;border:0;background:var(--card);color:var(--ink);padding:6px 12px;cursor:pointer}" +
    ".dz-seg button[aria-pressed=\"true\"]{background:var(--brand);color:#fff}" +
    ".dz-per{display:flex;gap:6px;overflow-x:auto;padding:2px 0 8px;scrollbar-width:thin}.dz-per button{flex:0 0 auto;font:inherit;font-size:13px;font-weight:600;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:4px 10px;border-radius:999px;cursor:pointer}" +
    ".dz-per button[aria-pressed=\"true\"]{background:var(--brand-soft);border-color:var(--brand)}" +
    ".dz-graf{display:flex;align-items:flex-end;gap:4px;height:150px;overflow-x:auto;padding:4px 0 0;border-bottom:1px solid var(--line)}" +
    ".dz-graf button{all:unset;cursor:pointer;flex:1 0 22px;max-width:64px;height:100%;display:flex;gap:2px;align-items:flex-end;justify-content:center;border-radius:6px}" +
    ".dz-graf button:hover,.dz-graf button:focus-visible{background:var(--brand-soft)}.dz-graf i{display:block;width:42%;max-width:18px;background:#16a34a;border-radius:4px 4px 0 0}.dz-graf i.s{background:#dc2626}" +
    ".dz-rot{display:flex;gap:4px;overflow:hidden;font-size:11px;color:var(--muted)}.dz-rot span{flex:1 0 22px;max-width:64px;text-align:center;white-space:nowrap;overflow:hidden}" +
    ".dz-leg{font-size:12.5px;color:var(--muted);display:flex;gap:12px;margin:6px 0}.dz-leg b{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}" +
    ".dz-hb{all:unset;display:block;width:100%;cursor:pointer;border-radius:8px;padding:3px 4px;box-sizing:border-box}.dz-hb:hover,.dz-hb:focus-visible{background:var(--brand-soft)}" +
    ".dz-tab{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:8px}.dz-tab td,.dz-tab th{padding:4px 6px;border-top:1px solid var(--line);text-align:right}.dz-tab td:first-child,.dz-tab th:first-child{text-align:left}" +
    ".dz-ativos{font-size:13px;color:var(--muted);margin:0 0 6px}" +
    ".tz{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.tz>div{background:var(--bg);border:1px solid var(--line);border-left:5px solid var(--cor,var(--line));border-radius:14px;padding:12px 14px}" +
    ".tz b{display:block;font-size:22px;line-height:1.2}.tz span{color:var(--muted);font-size:13.5px}.tz .proj{grid-column:1/-1;border-left-width:8px;padding:14px 16px}.tz .proj b{font-size:32px}" +
    ".tz .pos{color:#15803d}.tz .neg{color:#b91c1c}.tz small{display:block;color:var(--muted);font-size:12.5px;margin-top:4px}" +
    ".cz{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;margin:14px 0}.cz .bloco{margin:0;border-top:5px solid var(--cor)}" +
    ".cz .tot{font-size:26px;font-weight:800;margin:2px 0 8px}.cz p{margin:4px 0;font-size:14.5px;display:flex;justify-content:space-between;align-items:baseline;gap:10px}.cz p span{color:var(--muted);flex:1;min-width:0}.cz p b{white-space:nowrap;flex-shrink:0}.cz p small{display:block;font-size:12.5px}" +
    "@media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]) .tz .pos{color:#86efac}:root:not([data-theme=\"light\"]) .tz .neg{color:#fca5a5}}";
  document.head.appendChild(css);

  /* ---------- pessoas ---------- */
  function pessoa(id) { return PES.filter(function (p) { return p.id === id; })[0]; }
  function lista(v) { return Array.isArray(v) ? v : v ? String(v).split(",") : []; }
  function igual(a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
  function rotulo(pes) {
    pes = lista(pes); if (!pes.length) return "";
    var g = GRU.filter(function (x) { return igual(x.ids, pes); })[0];
    if (g) return g.ic + " " + g.nome;
    if (pes.length === 1) { var p = pessoa(pes[0]); return p ? p.ic + " " + p.nome : pes[0]; }
    return "👥 " + pes.map(function (id) { var p = pessoa(id); return p ? p.nome : id; }).join(" + ");
  }
  function ordenar(l) { return PES.map(function (p) { return p.id; }).filter(function (id) { return l.indexOf(id) >= 0; }); }

  /* ---------- dados ---------- */
  function receber(d) { if (d.erro) throw new Error(d.erro); var mv = D && D.movs; D = d; if (!d.movs && mv) D.movs = mv; return d; }
  function carregar(dash) {
    if (carregandoD) return Promise.resolve(D);
    carregandoD = true;
    return fetch("/api/fin-pessoas" + (dash ? "?dash=1" : ""), { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      receber(d); if (dash) velho = false; carregandoD = false;
      if (d.catsMudou && A.recarregar) A.recarregar(); else A.desenhar();   // categorias novas: puxa o Financeiro de novo
      return d;
    }).catch(function (e) { carregandoD = false; if (!D) D = { erroCarga: e.message, sug: {}, regras: [] }; A.desenhar(); });
  }
  function post(corpo) {
    return fetch("/api/fin-pessoas", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json(); }).then(receber);
  }
  /* depois de marcar: muda na tela sem recarregar o Financeiro inteiro */
  /* marca = { pes, emp, evt } (👥 Para quem: Pessoas, Empresas, Eventos ou Casa) */
  function aplicarLocal(ids, marca, todosSug) {
    var F = A.F(), por = {};
    ids.forEach(function (id) { var m = todosSug ? todosSug[id] : marca; if (m) por[id] = m; });
    function ap(x) {
      var m = por[x.id]; if (!m) return;
      var emp = m.emp || "", pes = lista(m.pes);
      if (emp && emp !== "pessoal") { x.empresa = emp; x.pes = []; x.evt = emp === "eventos" ? m.evt || "" : ""; x.pq = 1; }
      else if (pes.length) { x.pes = pes; x.empresa = "pessoal"; x.evt = ""; x.pq = 1; }
      else { x.pes = []; x.pq = 0; x.evt = ""; }
    }
    [F.movs || [], F.abertos || []].forEach(function (l) { l.forEach(function (x) { if (x.fonte === "caixa") ap(x); }); });
    if (D && D.movs) D.movs.forEach(function (m) { if (m[10] && por[m[10]]) { var x = { id: m[10] }; ap(x); m[4] = (x.pes || []).join(","); if (x.empresa) m[6] = x.empresa; m[16] = x.pq ? 1 : 0; } });
  }
  function nomeQuem(emp, evt) {
    var e = A.empresa(emp); if (!e) return "";
    var ev = evt && (A.F().eventosLista || []).filter(function (v) { return v.id === evt; })[0];
    return e.ic + " " + (emp === "pessoal" ? "Família" : e.nome) + (ev ? " · " + ev.t : "");
  }
  function sugDe(id) { return D && D.sug && D.sug[id]; }

  /* ---------- 🏷️ chip em cada lançamento ---------- */
  function chip(x) {
    if (!x || x.fonte !== "caixa" || !x.id) return "";
    var p = lista(x.pes), ok = p.length || x.pq, s = !ok && sugDe(x.id);
    var t = p.length ? rotulo(p) : x.pq ? nomeQuem(x.empresa, x.evt) || "👥 Para quem?" : s ? "💡 " + (lista(s.pes).length ? rotulo(s.pes).replace(/^\S+\s/, "") : nomeQuem(s.emp, s.evt)) + "?" : "👥 Para quem?";
    return '<button class="pz-chip' + (ok ? " ok" : s ? " sug" : "") + '" type="button" data-pes-lanc="' + esc(x.id) + '" title="Para quem é">' + esc(t) + "</button>";
  }
  function acharMov(id) {
    var F = A.F(), x = (F.movs || []).concat(F.abertos || []).filter(function (m) { return m.fonte === "caixa" && m.id === id; })[0];
    if (x) return x;
    var m = D && D.movs && D.movs.filter(function (y) { return y[10] === id; })[0];
    return m ? { id: id, fonte: "caixa", dia: m[0], tipo: m[1] ? "saida" : "entrada", v: m[2], desc: m[9], pes: lista(m[4]), empresa: m[6], pq: m[16] } : null;
  }

  /* ---------- janela "Para quem é?" ---------- */
  var dlg = document.createElement("dialog");
  dlg.innerHTML = '<form method="dialog" style="padding:20px"><h3 style="margin:0 0 4px;font-size:20px">👥 Para quem é?</h3><p id="pz-o" style="margin:0 0 8px;color:var(--muted);font-size:14px"></p>' +
    '<div class="dz-seg" id="pz-abas" style="margin:4px 0 8px"><button type="button" data-pz-k="pessoas">👨‍👩‍👧‍👦 Pessoas</button><button type="button" data-pz-k="empresas">💼 Empresas</button><button type="button" data-pz-k="eventos">🎉 Eventos</button><button type="button" data-pz-k="casa">🏠 Casa</button></div>' +
    '<div id="pz-kp"><div class="pz-pes" id="pz-p"></div><div class="pz-pes g" id="pz-g"></div></div><div class="pz-pes" id="pz-ke"></div><div class="pz-pes" id="pz-kv"></div>' +
    '<p id="pz-kc" style="margin:4px 0 8px;font-size:14px;color:var(--muted)">🏠 É da casa (água, luz, manutenção, piscina...).</p><p id="pz-msg" style="color:var(--bad-ink);font-size:14px;min-height:1em;margin:4px 0"></p>' +
    '<div class="pz-acoes"><button class="btn prim" type="button" data-pz="so">✓ Só esta<small>Marca só este movimento.</small></button>' +
    '<button class="btn" type="button" data-pz="sugerir">💡 Sugerir nas próximas<small id="pz-sug-t"></small></button>' +
    '<button class="btn" type="button" data-pz="sempre">⚡ Aplicar sempre<small id="pz-sem-t"></small></button></div>' +
    '<div class="dlg-bts" style="margin-top:12px"><button class="btn perigo esq" type="button" data-pz="tirar" id="pz-tirar">Tirar a marca</button><button class="btn" type="button" data-pz="x">Fechar</button></div></form>';
  document.body.appendChild(dlg);
  var atual = null, escolha = [], aba = "pessoas", empE = "", evtE = "";
  function empresasAM() { return ((A.F().cfg || {}).empresas || []).filter(function (e) { return ["pessoal", "eventos", "casa"].indexOf(e.id) < 0; }); }
  function abaDe(emp) { return !emp || emp === "pessoal" ? "pessoas" : emp === "eventos" ? "eventos" : emp === "casa" ? "casa" : "empresas"; }
  function desenharEscolha() {
    [].forEach.call(dlg.querySelector("#pz-abas").children, function (b) { b.setAttribute("aria-pressed", b.dataset.pzK === aba); });
    dlg.querySelector("#pz-kp").style.display = aba === "pessoas" ? "" : "none";
    dlg.querySelector("#pz-ke").style.display = aba === "empresas" ? "" : "none";
    dlg.querySelector("#pz-kv").style.display = aba === "eventos" ? "" : "none";
    dlg.querySelector("#pz-kc").style.display = aba === "casa" ? "" : "none";
    dlg.querySelector("#pz-ke").innerHTML = empresasAM().map(function (e) { return '<button type="button" data-pz-e="' + esc(e.id) + '" aria-pressed="' + (empE === e.id) + '">' + esc(e.ic + " " + e.nome) + "</button>"; }).join("");
    var evs = A.F().eventosLista || [];
    dlg.querySelector("#pz-kv").innerHTML = evs.slice(0, 12).map(function (v) { return '<button type="button" data-pz-v="' + esc(v.id) + '" aria-pressed="' + (evtE === v.id) + '">' + esc("🎉 " + v.t + (v.d ? " · " + A.dm(v.d) : "")) + "</button>"; }).join("") +
      '<button type="button" data-pz-v="" aria-pressed="' + (!evtE) + '">' + (evs.length ? "Geral (sem evento)" : "🎉 Eventos") + "</button>";
    dlg.querySelector("#pz-p").innerHTML = PES.map(function (p) { return '<button type="button" data-pz-p="' + p.id + '" aria-pressed="' + (escolha.indexOf(p.id) >= 0) + '">' + p.ic + " " + esc(p.nome) + "</button>"; }).join("");
    dlg.querySelector("#pz-g").innerHTML = GRU.map(function (g) { return '<button type="button" data-pz-g="' + g.id + '" aria-pressed="' + igual(g.ids, escolha) + '">' + g.ic + " " + esc(g.nome) + "</button>"; }).join("");
  }
  function abrir(id) {
    var x = acharMov(id); if (!x) { A.toast("Não achei esse movimento."); return; }
    atual = x; var s = sugDe(id);
    escolha = lista(x.pes).length ? lista(x.pes).slice() : s ? lista(s.pes).slice() : [];
    var empIni = lista(x.pes).length ? "pessoal" : x.pq ? x.empresa : s ? s.emp || "" : "";
    aba = abaDe(empIni); empE = aba === "empresas" ? empIni : ""; evtE = aba === "eventos" ? (x.pq ? x.evt : s && s.evt) || "" : "";
    var onde = x.quem || x.desc || "esse lugar";
    dlg.querySelector("#pz-o").textContent = (x.tipo === "saida" ? "− " : "+ ") + reais(x.v) + " · " + (x.desc || x.quem || "") + (x.dia ? " · " + A.dm(x.dia) : "");
    dlg.querySelector("#pz-sug-t").textContent = "As próximas de “" + onde.slice(0, 40) + "” vêm com essa sugestão para você confirmar.";
    dlg.querySelector("#pz-sem-t").textContent = "As próximas de “" + onde.slice(0, 40) + "” já entram marcadas (as parecidas sem marca também). Dá para trocar depois.";
    dlg.querySelector("#pz-tirar").hidden = !lista(x.pes).length && !x.pq;
    dlg.querySelector("#pz-msg").textContent = "";
    desenharEscolha(); dlg.showModal();
  }
  dlg.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.pzP) { var i = escolha.indexOf(b.dataset.pzP); if (i >= 0) escolha.splice(i, 1); else escolha.push(b.dataset.pzP); escolha = ordenar(escolha); desenharEscolha(); return; }
    if (b.dataset.pzG) { var g = GRU.filter(function (x) { return x.id === b.dataset.pzG; })[0]; escolha = igual(g.ids, escolha) ? [] : g.ids.slice(); desenharEscolha(); return; }
    if (b.dataset.pzK) { aba = b.dataset.pzK; if (aba === "empresas" && !empE) empE = (empresasAM()[0] || {}).id || ""; desenharEscolha(); return; }
    if (b.dataset.pzE) { empE = b.dataset.pzE; desenharEscolha(); return; }
    if (b.dataset.pzV !== undefined) { evtE = b.dataset.pzV; desenharEscolha(); return; }
    var modo = b.dataset.pz; if (!modo) return;
    if (modo === "x") { dlg.close(); return; }
    var marca = modo === "tirar" ? { pes: [], emp: "", evt: "" } : aba === "pessoas" ? { pes: escolha.slice(), emp: "", evt: "" } : aba === "empresas" ? { pes: [], emp: empE, evt: "" } : aba === "eventos" ? { pes: [], emp: "eventos", evt: evtE } : { pes: [], emp: "casa", evt: "" };
    var pes = marca.pes;
    if (modo !== "tirar" && aba === "pessoas" && !pes.length) { dlg.querySelector("#pz-msg").textContent = "Escolha uma pessoa ou um grupo."; return; }
    if (modo !== "tirar" && aba === "empresas" && !empE) { dlg.querySelector("#pz-msg").textContent = "Escolha a empresa."; return; }
    b.disabled = true; b.setAttribute("aria-busy", "true");
    var id = atual.id;
    post({ acao: "marcar", id: id, pes: pes, emp: marca.emp, evt: marca.evt, modo: modo === "tirar" ? "so" : modo }).then(function (d) {
      aplicarLocal([id], marca);
      if (d.marcados) velho = true;   // marcou outros: o dashboard puxa de novo
      dlg.close(); A.desenhar();
      A.toast(modo === "tirar" ? "Marca tirada" : "✓ " + (pes.length ? rotulo(pes) : nomeQuem(marca.emp, marca.evt)) + (modo === "sempre" ? " · sempre" + (d.marcados ? " (+" + d.marcados + " parecidos)" : "") : modo === "sugerir" ? " · vou sugerir nas próximas" : ""));
      if (d.marcados) carregar(true);
    }).catch(function (er) { dlg.querySelector("#pz-msg").textContent = "⚠️ " + er.message; }).then(function () { b.disabled = false; b.removeAttribute("aria-busy"); });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-pes-lanc]"); if (b) { e.preventDefault(); abrir(b.dataset.pesLanc); return; }
    var c = e.target.closest("[data-pes-conf]");
    if (c) {
      var ids = c.dataset.pesConf === "todas" ? movsSemMarca().filter(function (x) { return sugDe(x.id); }).map(function (x) { return x.id; }) : [c.dataset.pesConf];
      if (!ids.length) return;
      var sug = D.sug; c.disabled = true;
      post({ acao: "confirmar", ids: ids }).then(function (d) { aplicarLocal(ids, null, sug); velho = true; A.desenhar(); A.toast("✓ " + (d.marcados || 0) + " confirmado" + (d.marcados === 1 ? "" : "s")); })
        .catch(function (er) { A.toast("⚠️ " + er.message); c.disabled = false; });
    }
  });

  /* ---------- 💳 Lançamentos: o que falta marcar no mês + filtro ---------- */
  function movsSemMarca() { return (A.F().movs || []).filter(function (x) { return x.fonte === "caixa" && x.id && !lista(x.pes).length && !x.pq; }); }
  var mvPes = "";
  function opsPessoa(sel, todos) {
    return '<option value="">' + todos + "</option>" + PES.map(function (p) { return '<option value="p:' + p.id + '"' + ("p:" + p.id === sel ? " selected" : "") + ">" + p.ic + " " + esc(p.nome) + " (inclui divididos)</option>"; }).join("") +
      GRU.map(function (g) { return '<option value="g:' + g.id + '"' + ("g:" + g.id === sel ? " selected" : "") + ">" + g.ic + " Só " + esc(g.nome) + "</option>"; }).join("") +
      '<option value="sem"' + (sel === "sem" ? " selected" : "") + ">❔ Sem marcar</option>";
  }
  function passaPes(pes, fonte, f, pq) {
    if (!f) return true;
    pes = lista(pes);
    if (f === "sem") return fonte === "caixa" && !pes.length && !pq;
    if (f.slice(0, 2) === "p:") return pes.indexOf(f.slice(2)) >= 0;
    var g = GRU.filter(function (x) { return "g:" + x.id === f; })[0];
    return !!g && igual(g.ids, pes);
  }
  function lanc() {
    var el = document.getElementById("pz-marcar");
    if (!el) return;
    if (!D) carregar(false);
    var sem = movsSemMarca(), comSug = sem.filter(function (x) { return sugDe(x.id); });
    el.innerHTML = !sem.length ? "" : '<div class="aviso" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;background:var(--brand-soft);color:var(--ink)"><span>👥 ' + sem.length +
      (sem.length === 1 ? " movimento" : " movimentos") + " do mês sem dizer para quem é" + (comSug.length ? " · " + comSug.length + " com sugestão" : "") + ". Toque em “👥 Para quem?” em cada um.</span>" +
      (comSug.length ? '<button class="btn peq" type="button" data-pes-conf="todas">✓ Confirmar ' + (comSug.length === 1 ? "a sugestão" : "as " + comSug.length + " sugestões") + "</button>" : "") +
      '<button class="btn peq" type="button" data-pz-sem>Ver só os sem marcar</button></div>';
    var sel = document.getElementById("mv-pes");
    if (sel) sel.innerHTML = opsPessoa(mvPes, "Todas as pessoas");
  }
  document.addEventListener("change", function (e) { if (e.target.id === "mv-pes") { mvPes = e.target.value; A.desenhar(); } });
  document.addEventListener("click", function (e) { if (e.target.closest("[data-pz-sem]")) { mvPes = "sem"; A.desenhar(); var s = document.getElementById("mv-pes"); if (s) s.scrollIntoView({ block: "center", behavior: "smooth" }); } });
  function passa(x) { return passaPes(x.pes, x.fonte, mvPes, x.pq); }

  /* ---------- ✍️ Lançar: para quem ---------- */
  var formPes = [];
  function form() {
    var el = document.getElementById("l-pes"); if (!el) return;
    el.innerHTML = '<span style="font-size:14px;font-weight:600">Para quem <small style="font-weight:400;color:var(--muted)">(opcional)</small></span><div class="pz-pes">' +
      PES.map(function (p) { return '<button type="button" data-lp="' + p.id + '" aria-pressed="' + (formPes.indexOf(p.id) >= 0) + '">' + p.ic + " " + esc(p.nome) + "</button>"; }).join("") +
      GRU.map(function (g) { return '<button type="button" data-lg="' + g.id + '" aria-pressed="' + igual(g.ids, formPes) + '" style="font-size:13.5px;padding:5px 10px;border-width:1px">' + g.ic + " " + esc(g.nome) + "</button>"; }).join("") + "</div>";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-lp],[data-lg]"); if (!b || !b.closest("#l-pes")) return;
    if (b.dataset.lp) { var i = formPes.indexOf(b.dataset.lp); if (i >= 0) formPes.splice(i, 1); else formPes.push(b.dataset.lp); formPes = ordenar(formPes); }
    else { var g = GRU.filter(function (x) { return x.id === b.dataset.lg; })[0]; formPes = igual(g.ids, formPes) ? [] : g.ids.slice(); }
    form();
  });

  /* =========================================================
     📊 Dashboard
     ========================================================= */
  var Z = { tipo: "mes", sel: [], pes: "", conta: "", emp: "", lado: "", tab: false };
  try { var zs = JSON.parse(localStorage.getItem("fin:dash") || "{}"); Object.keys(Z).forEach(function (k) { if (zs[k] != null) Z[k] = zs[k]; }); } catch (e) {}
  function guardarZ() { try { localStorage.setItem("fin:dash", JSON.stringify(Z)); } catch (e) {} }
  var TIPOS = [["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["ano", "Ano"], ["tudo", "Tudo"]];

  function hoje() { return (D && D.hoje) || new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
  function maisDias(d, n) { var x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function segunda(d) { var x = new Date(d + "T12:00:00Z"); return maisDias(d, -((x.getUTCDay() + 6) % 7)); }
  function maisMes(m, n) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); }
  function chaveDe(dia, t) { return t === "dia" ? dia : t === "semana" ? segunda(dia) : t === "mes" ? dia.slice(0, 7) : t === "ano" ? dia.slice(0, 4) : "tudo"; }
  function proxima(k, t) { return t === "dia" ? maisDias(k, 1) : t === "semana" ? maisDias(k, 7) : t === "mes" ? maisMes(k, 1) : String(+k + 1); }
  function nomeP(k, t, curto) {
    if (t === "dia") return k.slice(8) + "/" + k.slice(5, 7) + (curto ? "" : "/" + k.slice(2, 4));
    if (t === "semana") { var f = maisDias(k, 6); return curto ? k.slice(8) + "/" + k.slice(5, 7) : k.slice(8) + "/" + k.slice(5, 7) + " a " + f.slice(8) + "/" + f.slice(5, 7); }
    if (t === "mes") return MES3[+k.slice(5, 7) - 1] + "/" + k.slice(2, 4);
    return k;
  }
  function entre(a, b, t) { var r = [], k = a, n = 0; while (k <= b && n < 800) { r.push(k); k = proxima(k, t); n++; } return r; }
  function primeiroDia() { var m = D && D.movs || [], p = hoje(); m.forEach(function (x) { if (x[0] < p) p = x[0]; }); return p; }
  function recentes(t) {
    var h = chaveDe(hoje(), t), ini;
    if (t === "dia") ini = maisDias(h, -20);
    else if (t === "semana") ini = maisDias(h, -7 * 11);
    else if (t === "mes") { ini = chaveDe(primeiroDia(), t); if (ini > maisMes(h, -11)) ini = maisMes(h, -11); if (ini < maisMes(h, -35)) ini = maisMes(h, -35); }
    else { ini = chaveDe(primeiroDia(), t); if (ini > String(+h - 2)) ini = String(+h - 2); }
    return entre(ini, h, t).reverse();
  }
  function selecao() {
    if (Z.tipo === "tudo") return null;
    var s = (Z.sel || []).filter(function (k) { return chaveDe(k.length === 10 ? k : k.length === 7 ? k + "-01" : k + "-01-01", Z.tipo) === k; });
    return s.length ? s : [chaveDe(hoje(), Z.tipo)];
  }
  function empDe(m) { return A.empDe({ empresa: m[6], area: m[7] }); }
  function filtrados() {
    var sel = selecao(), set = {};
    (sel || []).forEach(function (k) { set[k] = 1; });
    return (D.movs || []).filter(function (m) {
      if (sel && !set[chaveDe(m[0], Z.tipo)]) return false;
      if (Z.lado === "s" && !m[1]) return false;
      if (Z.lado === "e" && m[1]) return false;
      if (Z.conta && m[3] !== Z.conta) return false;
      if (Z.emp && empDe(m) !== Z.emp) return false;
      return passaPes(m[4], m[8], Z.pes, m[16]);
    });
  }
  function hb(nome, v, tot, extra, dado, cor) {
    var pct = tot > 0 ? Math.round(v / tot * 100) : 0;
    return '<button class="dz-hb" type="button"' + (dado || "") + ' title="' + esc(nome + ": " + reais(v)) + '"><div class="hb" style="margin:0"><div class="l"><span>' + esc(nome) + "</span><b>" + esc(reais(v)) +
      " <small>" + pct + '%</small></b></div><div class="t"><i style="width:' + Math.max(pct, v > 0 ? 1 : 0) + "%;--cor:" + (cor || "#0b7fb0") + '"></i></div>' + (extra ? "<small>" + esc(extra) + "</small>" : "") + "</div></button>";
  }
  /* 💰 Topo do dashboard (28/dez/2026: "o valor total atual, o que entrou até agora no mês, o que vai entrar, o que vai sair e o projetado"):
     total em caixa = saldo das contas, cofrinhos e dinheiro em uso (sem cartões); vai entrar / vai sair = o que está em aberto até o fim do mês
     de hoje (atrasados também) + as faturas de cartão que vencem até lá; projeção = total + vai entrar − vai sair. */
  /* 💳 Fatura que vence ATÉ O FIM DO MÊS DE HOJE (Farley, 28/dez/2026: "esse valor é o que eu estou devendo total da fatura, não é o que
     eu tenho que pagar esse mês... o vencimento da minha fatura é só em janeiro"). Nunca o total usado no cartão.
     Cartão ligado ao banco: a próxima fatura que o banco manda (F.cartBco[id].prox: a fechada que ainda não venceu, ou a aberta, estimada);
     só conta se vence até o fim do mês. Cartão sem banco: a fatura fechada do site, só se tem dia de vencimento até o fim do mês. */
  function faturasDoMes() {
    var F = A.F(), P = F.painel || {}, hj = hoje(), fim = hj.slice(0, 7) + "-31", itens = [], prox = [];
    F.cfg.contas.forEach(function (c) {
      if (c.tipo !== "cartao" || c.ativa === false) return;
      var k = F.cartBco && F.cartBco[c.id], pr = k && k.prox;
      if (k) {
        if (pr && pr.v > 0) { var it = { id: c.id, nome: c.nome, v: pr.v, venc: pr.venc || "", estimado: !!pr.estimado }; if (pr.venc && pr.venc <= fim) itens.push(it); else prox.push(it); }
        return;
      }
      var f = (P.faturas || []).filter(function (x) { return x.id === c.id; })[0];
      if (f && f.v > 0) { var it2 = { id: c.id, nome: c.nome, v: f.v, venc: f.vence || "", estimado: false }; if (f.vence && f.vence <= fim) itens.push(it2); else prox.push(it2); }
    });
    return { total: Math.round(itens.reduce(function (s, x) { return s + x.v; }, 0) * 100) / 100, itens: itens, prox: prox };
  }
  function contaDoMes() {
    var F = A.F(), P = F.painel || {}, hj = hoje(), mh = hj.slice(0, 7), fim = mh + "-31";
    var mesH = (F.meses || []).filter(function (x) { return x.mes === mh; })[0], entrou = mesH ? mesH.ent : 0;
    if (!mesH && D && D.movs) D.movs.forEach(function (m) { if (!m[1] && m[0].slice(0, 7) === mh) entrou += m[2]; });
    var ent = 0, sai = 0, nAtr = 0;
    (F.abertos || []).forEach(function (x) { if (!x.dia || x.dia > fim) return; if (x.dia < hj) nAtr++; if (x.tipo === "saida") sai += x.v; else ent += x.v; });
    var fs = faturasDoMes(), fat = fs.total;
    var total = P.patrimonio || 0, proj = Math.round((total + ent - sai - fat) * 100) / 100;
    return { total: total, entrou: entrou, ent: ent, sai: sai, fat: fat, fs: fs, proj: proj, nAtr: nAtr, mh: mh, incompleto: (F.mes || mh) < mh, reservado: P.reservado || 0 };
  }
  /* 📈 Projeções (Farley, 30/dez/2026: "fim do próximo mês, 3 meses, 6 meses, 12... já contando com os valores parcelados"):
     projeção do fim deste mês + o que está em aberto para entrar e sair até o mês alvo − as faturas dos cartões ligados ao banco
     que vencem até lá (fechadas a vencer, aberta e as próximas com as parcelas). Não conta salário nem gasto que ainda não foi lançado. */
  function maisMesP(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0"); }
  function projecoes() {
    var F = A.F(), c = contaDoMes(), fimH = c.mh + "-31", fut = F.aberFut || {}, out = [{ k: 0, mes: c.mh, v: c.proj, fat: 0, ent: 0, sai: 0 }];
    [1, 3, 6, 12].forEach(function (n) {
      var alvo = maisMesP(c.mh, n), fimA = alvo + "-31", ent = 0, sai = 0, fat = 0;
      Object.keys(fut).forEach(function (k) { if (k > c.mh && k <= alvo) { ent += fut[k].ent || 0; sai += fut[k].sai || 0; } });
      F.cfg.contas.forEach(function (x) {
        if (x.tipo !== "cartao" || x.ativa === false) return;
        var kb = F.cartBco && F.cartBco[x.id]; if (!kb) return;
        (kb.futuras || []).forEach(function (f) { if (f.venc > fimH && f.venc <= fimA) fat += f.v; });
      });
      out.push({ k: n, mes: alvo, v: Math.round((c.proj + ent - sai - fat) * 100) / 100, fat: Math.round(fat * 100) / 100, ent: ent, sai: sai });
    });
    return out;
  }
  function projHtml(titulo) {
    var ps = projecoes();
    var nome = function (p) { var m = MES3[+p.mes.slice(5, 7) - 1] + "/" + p.mes.slice(2, 4); return p.k === 0 ? "Fim deste mês (" + m + ")" : p.k === 1 ? "Fim do próximo mês (" + m + ")" : "Em " + p.k + " meses (" + m + ")"; };
    return '<div class="bloco"><h2>' + titulo + '</h2><div class="tz">' + ps.map(function (p) {
      return '<div style="--cor:' + (p.v < 0 ? "#dc2626" : "#16a34a") + '"><b class="' + (p.v < 0 ? "neg" : "pos") + '">' + esc(reais(p.v)) + "</b><span>📈 " + esc(nome(p)) + "</span>" +
        (p.k ? "<small>faturas dos cartões até lá " + esc(reais(p.fat)) + ((p.ent || p.sai) ? " · contas em aberto " + esc(reais(p.ent - p.sai)) : "") + "</small>" : "<small>com o que vence até o fim do mês</small>") + "</div>";
    }).join("") + '</div><p class="dica" style="margin:8px 0 0">Conta o dinheiro de hoje, o que está lançado em aberto para entrar e sair e as faturas dos cartões com as parcelas que faltam. Salário e gastos que ainda não foram lançados não entram.</p></div>';
  }
  function topoHtml() {
    var c = contaDoMes(), mn = MES3[+c.mh.slice(5, 7) - 1];
    return '<div class="bloco"><h2>💰 Seu dinheiro agora e no fim de ' + mn + "</h2>" +
      '<div class="tz"><div class="proj" style="--cor:' + (c.proj < 0 ? "#dc2626" : "#16a34a") + '"><b class="' + (c.proj < 0 ? "neg" : "pos") + '">' + esc(reais(c.proj)) + "</b><span>📈 Projeção para o fim de " + mn + "</span>" +
      "<small>= total em caixa + o que vai entrar − o que vai sair (contas em aberto até o fim do mês" + (c.nAtr ? ", com " + c.nAtr + " atrasadas" : "") + ", e só as faturas de cartão que vencem até lá)</small></div>" +
      '<div style="--cor:#0F1F47"><b>' + esc(reais(c.total)) + "</b><span>🏦 Total em caixa agora</span><small>bancos, cofrinhos e dinheiro</small></div>" +
      '<div style="--cor:#16a34a"><b class="pos">' + esc(reais(c.entrou)) + "</b><span>💵 Entrou em " + mn + " até agora</span></div>" +
      '<div style="--cor:#0b7fb0"><b class="pos">' + esc(reais(c.ent)) + "</b><span>⏳ Ainda vai entrar</span></div>" +
      '<div style="--cor:#dc2626"><b class="neg">' + esc(reais(c.sai + c.fat)) + "</b><span>⏳ Ainda vai sair</span>" + (c.fat ? "<small>contas " + esc(reais(c.sai)) + " · faturas deste mês " + esc(reais(c.fat)) + "</small>" : "") +
        (c.fs.prox.length ? "<small>fica para depois: " + c.fs.prox.map(function (x) { return "fatura " + esc(x.nome) + " " + esc(reais(x.v)) + (x.venc ? " vence " + esc(A.dm(x.venc)) : ""); }).join(" · ") + "</small>" : "") + "</div></div>" +
      (c.incompleto ? '<p class="aviso" style="margin-bottom:0">O mês do topo está antes de ' + mn + ': toque em Hoje para ver as contas deste mês completas.</p>' : "") + "</div>" +
      projHtml("📈 Projeção dos próximos meses");
  }
  /* 🏦 Painel da aba Contas (28/dez/2026: "um dashboard com bancos, outro com cofrinhos e o outro cartões") */
  function contas() {
    var el = document.getElementById("ct-dash"); if (!el) return;
    var F = A.F(), P = F.painel || {}, pc = {}, c = contaDoMes();
    (P.contas || []).forEach(function (x) { pc[x.id] = x; });
    var at = F.cfg.contas.filter(function (x) { return x.ativa !== false; });
    var bancos = at.filter(function (x) { return x.tipo === "banco" && !x.cofre; }), cofres = at.filter(function (x) { return x.cofre; }), din = at.filter(function (x) { return x.tipo === "dinheiro"; }), carts = at.filter(function (x) { return x.tipo === "cartao"; });
    function soma(l, k) { return Math.round(l.reduce(function (s, x) { return s + ((pc[x.id] || {})[k] || 0); }, 0) * 100) / 100; }
    function linhas(l, k) { return l.slice().sort(function (a, b) { return ((pc[b.id] || {})[k] || 0) - ((pc[a.id] || {})[k] || 0); }).map(function (x) { return "<p><span>" + esc(x.nome) + "</span><b>" + esc(reais((pc[x.id] || {})[k] || 0)) + "</b></p>"; }).join(""); }
    var sB = soma(bancos, "saldo"), sC = soma(cofres, "saldo"), sD = soma(din, "saldo");
    var usado = soma(carts, "divida"), lim = Math.round(carts.reduce(function (s, x) { return s + (+x.limite || 0); }, 0) * 100) / 100, disp = soma(carts.filter(function (x) { return x.limite; }), "disponivel");
    var fsm = c.fs, fatT = fsm.total, proxL = fsm.itens.concat(fsm.prox).filter(function (x) { return x.venc; }).sort(function (a, b) { return a.venc < b.venc ? -1 : 1; }), proxF = proxL[0];
    var livre = Math.round((c.proj - c.reservado) * 100) / 100;
    el.innerHTML = '<div class="bloco" style="margin-top:14px"><h2>💰 O que você tem</h2><div class="tz">' +
      '<div class="proj" style="--cor:#0F1F47"><b>' + esc(reais(P.patrimonio || 0)) + "</b><span>🏦 Total disponível agora</span><small>bancos + cofrinhos + dinheiro (cartões e contas inativas não entram)</small></div>" +
      '<div style="--cor:' + (livre < 0 ? "#dc2626" : "#16a34a") + '"><b class="' + (livre < 0 ? "neg" : "pos") + '">' + esc(reais(livre)) + "</b><span>✅ Livre para usar até o fim do mês</span><small>projeção do mês menos o que está guardado nas metas</small></div>" +
      '<div style="--cor:#7C3AED"><b class="neg">' + esc(reais(fatT)) + "</b><span>💳 Fatura a pagar este mês</span>" + (proxF ? "<small>próxima: " + esc(reais(proxF.v)) + " vence " + esc(A.dm(proxF.venc)) + (proxF.estimado ? " (estimativa)" : "") + "</small>" : "") + "</div>" +
      '<div style="--cor:' + (c.proj < 0 ? "#dc2626" : "#16a34a") + '"><b class="' + (c.proj < 0 ? "neg" : "pos") + '">' + esc(reais(c.proj)) + "</b><span>📈 Projeção para o fim do mês</span></div></div></div>" +
      projHtml("📈 Projeção: este mês, o próximo, 3, 6 e 12 meses") +
      '<div class="cz">' +
      '<div class="bloco" style="--cor:#0B7FB0"><h2>🏦 Bancos</h2><div class="tot">' + esc(reais(sB)) + "</div>" + (linhas(bancos, "saldo") || '<div class="vazio">Nenhum banco.</div>') + (din.length ? "<p><span>💵 Dinheiro</span><b>" + esc(reais(sD)) + "</b></p>" : "") + "</div>" +
      '<div class="bloco" style="--cor:#16a34a"><h2>🐷 Cofrinhos</h2><div class="tot">' + esc(reais(sC)) + "</div>" + (linhas(cofres.filter(function (x) { return Math.abs((pc[x.id] || {}).saldo || 0) > 0.004; }), "saldo") || '<div class="vazio">Nenhum cofrinho com dinheiro.</div>') +
        (function () { var z = cofres.filter(function (x) { return Math.abs((pc[x.id] || {}).saldo || 0) <= 0.004; }).length; return z ? '<p><span>+ ' + z + (z === 1 ? " cofrinho" : " cofrinhos") + " com R$ 0,00</span></p>" : ""; })() + "</div>" +
      '<div class="bloco" style="--cor:#7C3AED"><h2>💳 Cartões</h2><div class="tot">' + esc(reais(usado)) + ' <small style="font-size:13px;font-weight:500;color:var(--muted)">usado</small></div>' +
      (lim ? "<p><span>Limite somado</span><b>" + esc(reais(lim)) + "</b></p><p><span>Disponível</span><b>" + esc(reais(disp)) + "</b></p>" : "") +
      "<p><span>Fatura a pagar este mês</span><b>" + esc(reais(fatT)) + "</b></p>" +
      /* Farley, 28/dez/2026 ("ficou espremido"): uma linha por cartão com a fatura; vencimento e total usado embaixo, menor */
      (function () {
        var fs = fsm.itens.concat(fsm.prox), usadas = [];
        var lin = carts.map(function (x) {
          var p = pc[x.id] || {}, f = fs.filter(function (k) { return k.nome === x.nome; })[0]; if (f) usadas.push(f);
          var det = [f && f.venc ? "fatura vence " + A.dm(f.venc) + (f.estimado ? " (estimativa)" : "") : "", "total usado " + reais(p.divida || 0)].filter(Boolean).join(" · ");
          return "<p><span>" + esc(x.nome) + "<small>" + esc(det) + "</small></span><b>" + esc(reais(f ? f.v : p.divida || 0)) + "</b></p>";
        }).join("");
        return lin + fs.filter(function (k) { return usadas.indexOf(k) < 0; }).map(function (k) { return "<p><span>🧾 " + esc(k.nome) + "<small>" + (k.venc ? "vence " + esc(A.dm(k.venc)) : "") + (k.estimado ? " (estimativa)" : "") + "</small></span><b>" + esc(reais(k.v)) + "</b></p>"; }).join("");
      })() + "</div>" +
      "</div>";
  }
  function painel() {
    var el = document.getElementById("dash"); if (!el) return;
    if (!D || !D.movs) {
      if (!carregandoD) carregar(true);
      el.innerHTML = topoHtml() + '<div class="bloco"><h2>📊 Dashboard</h2><div class="vazio">' + (D && D.erroCarga ? "⚠️ Não consegui abrir: " + esc(D.erroCarga) : "Juntando os movimentos…") + "</div></div>";
      return;
    }
    if (velho && !carregandoD) carregar(true);
    var F = A.F(), cfg = F.cfg, sel = selecao(), l = filtrados();
    var ent = 0, sai = 0; l.forEach(function (m) { if (m[1]) sai += m[2]; else ent += m[2]; });
    var res = Math.round((ent - sai) * 100) / 100;
    /* unidade do gráfico: um período só → o de baixo (um mês → dias; um ano → meses) */
    var uni = Z.tipo, baldes;
    if (Z.tipo === "tudo") {
      var p0 = chaveDe(primeiroDia(), "mes"), mh = chaveDe(hoje(), "mes");
      uni = entre(p0, mh, "mes").length > 36 ? "ano" : "mes";
      baldes = entre(chaveDe(primeiroDia(), uni), chaveDe(hoje(), uni), uni);
    } else if (sel.length === 1 && Z.tipo !== "dia") {
      uni = Z.tipo === "ano" ? "mes" : "dia";
      var ini = Z.tipo === "semana" ? sel[0] : Z.tipo === "mes" ? sel[0] + "-01" : sel[0] + "-01";
      var fim = Z.tipo === "semana" ? maisDias(sel[0], 6) : Z.tipo === "mes" ? maisDias(maisMes(sel[0], 1) + "-01", -1) : sel[0] + "-12-31";
      if (uni === "mes") { ini = ini.slice(0, 7); fim = fim.slice(0, 7); }
      baldes = entre(ini, fim, uni);
    } else baldes = sel.slice().sort();
    var bx = {}; baldes.forEach(function (k) { bx[k] = { e: 0, s: 0 }; });
    l.forEach(function (m) { var b = bx[chaveDe(m[0], uni)]; if (b) { if (m[1]) b.s += m[2]; else b.e += m[2]; } });
    var mx = 1; baldes.forEach(function (k) { mx = Math.max(mx, bx[k].e, bx[k].s); });
    var passo = Math.ceil(baldes.length / 16);
    var graf = '<div class="dz-graf" role="img" aria-label="Entradas e saídas por período">' + baldes.map(function (k) {
      var b = bx[k], t = nomeP(k, uni) + ": entrou " + reais(b.e) + ", saiu " + reais(b.s);
      return '<button type="button" data-dz-ir="' + uni + "|" + k + '" title="' + esc(t) + '" aria-label="' + esc(t) + '"><i style="height:' + (b.e > 0 ? Math.max(2, Math.round(b.e / mx * 100)) : 0) + '%"></i><i class="s" style="height:' + (b.s > 0 ? Math.max(2, Math.round(b.s / mx * 100)) : 0) + '%"></i></button>';
    }).join("") + '</div><div class="dz-rot">' + baldes.map(function (k, i) { return "<span>" + (i % passo === 0 ? esc(nomeP(k, uni, true)) : "") + "</span>"; }).join("") + "</div>" +
      '<div class="dz-leg"><span><b style="background:#16a34a"></b>Entrou</span><span><b style="background:#dc2626"></b>Saiu</span><span>Toque numa barra para ver só aquele período.</span></div>' +
      (Z.tab ? '<table class="dz-tab"><thead><tr><th>Período</th><th>Entrou</th><th>Saiu</th><th>Resultado</th></tr></thead><tbody>' + baldes.map(function (k) { var b = bx[k]; return "<tr><td>" + esc(nomeP(k, uni)) + "</td><td>" + esc(reais(b.e)) + "</td><td>" + esc(reais(b.s)) + "</td><td>" + esc(reais(b.e - b.s)) + "</td></tr>"; }).join("") + "</tbody></table>" : "");

    /* por pessoa (o que é de mais de um é dividido igual), por marcação, por categoria, por conta, maiores gastos */
    var saidas = l.filter(function (m) { return m[1]; }), porP = {}, semM = 0, fora = 0, porG = {}, porC = {}, porK = {};
    saidas.forEach(function (m) {
      var p = lista(m[4]);
      if (p.length) { p.forEach(function (id) { porP[id] = (porP[id] || 0) + m[2] / p.length; }); var r = rotulo(p); porG[r] = porG[r] || { v: 0, f: "" }; porG[r].v += m[2]; porG[r].f = p.length === 1 ? "p:" + p[0] : (GRU.filter(function (g) { return igual(g.ids, p); })[0] ? "g:" + GRU.filter(function (g) { return igual(g.ids, p); })[0].id : ""); }
      else if (m[8] === "caixa") semM += m[2]; else fora += m[2];
      porC[m[5] || "-"] = (porC[m[5] || "-"] || 0) + m[2];
    });
    l.forEach(function (m) { var k = m[3] || "-"; porK[k] = porK[k] || { s: 0, e: 0 }; porK[k][m[1] ? "s" : "e"] += m[2]; });
    var htmlP = PES.map(function (p) { return hb(p.ic + " " + p.nome, porP[p.id] || 0, sai, "", ' data-dz-pes="p:' + p.id + '"', "#7C3AED"); }).join("") +
      (semM ? hb("❔ Sem marcar", semM, sai, "lançamentos do caixa que ainda não têm pessoa", ' data-dz-pes="sem"', "#94a3b8") : "") +
      (fora ? hb("🏢 Das empresas (loja, eventos, tarefas)", fora, sai, "não se marca por pessoa", "", "#94a3b8") : "");
    var gl = Object.keys(porG).sort(function (a, b) { return porG[b].v - porG[a].v; });
    var htmlG = gl.length ? gl.map(function (k) { return hb(k, porG[k].v, sai, "", porG[k].f ? ' data-dz-pes="' + porG[k].f + '"' : "", "#0b7fb0"); }).join("") : '<div class="vazio">Nada marcado nesse filtro ainda.</div>';
    var cl = Object.keys(porC).sort(function (a, b) { return porC[b] - porC[a]; }).slice(0, 8);
    var htmlC = cl.length ? cl.map(function (k) { var c = A.cat(k); return hb(c ? c.ic + " " + c.nome : "❔ Sem categoria", porC[k], sai, "", "", "#dc2626"); }).join("") : '<div class="vazio">Nenhum gasto nesse filtro.</div>';
    var kl = Object.keys(porK).sort(function (a, b) { return (porK[b].s + porK[b].e) - (porK[a].s + porK[a].e); });
    var htmlK = kl.length ? kl.map(function (k) { var c = A.conta(k); return hb(c ? A.nomeConta(c) : k === "-" ? "Sem conta (loja, eventos, tarefas...)" : k, porK[k].s, sai, "saiu " + reais(porK[k].s) + " · entrou " + reais(porK[k].e), c ? ' data-dz-conta="' + esc(k) + '"' : "", "#0F1F47"); }).join("") : '<div class="vazio">Nada nesse filtro.</div>';
    var top = saidas.slice().sort(function (a, b) { return b[2] - a[2]; }).slice(0, 8);
    var htmlT = top.length ? '<ul class="lst">' + top.map(function (m) {
      var c = A.conta(m[3]), x = { fonte: m[8], id: m[10], pes: lista(m[4]) };
      return '<li><span class="v s">− ' + esc(reais(m[2])) + '</span><span class="d">' + esc(m[9] || "—") + "<small>" + esc([A.dm(m[0]) + "/" + m[0].slice(2, 4), m[15] || "", c ? A.nomeConta(c) : "", rotulo(m[4])].filter(Boolean).join(" · ")) + "</small></span>" +
        (m[8] === "caixa" && m[10] ? '<span class="acoes">' + chip(x) + "</span>" : "") + "</li>";
    }).join("") + "</ul>" : '<div class="vazio">Nenhum gasto nesse filtro.</div>';

    var nPer = Z.tipo === "tudo" ? baldes.length : sel.length, uniNome = { dia: "dia", semana: "semana", mes: "mês", ano: "ano" }[Z.tipo === "tudo" ? uni : Z.tipo];
    var cards = '<div class="cards" style="margin-top:0">' + A.card("#16a34a", ent, "💵 Entrou", "e") + A.card("#dc2626", sai, "💸 Saiu", "s") + A.card(res < 0 ? "#dc2626" : "#16a34a", res, "📊 Resultado", res < 0 ? "s" : "e") +
      (nPer > 1 ? A.card("#0b7fb0", sai / nPer, "💸 Gasto médio por " + uniNome) : "") + '<div style="--cor:#64748b"><b>' + l.length + "</b><span>🧾 Movimentos</span></div></div>";

    /* filtros */
    var rec = Z.tipo === "tudo" ? [] : recentes(Z.tipo), selSet = {};
    (sel || []).forEach(function (k) { selSet[k] = 1; });
    var extra = (sel || []).filter(function (k) { return rec.indexOf(k) < 0; }).length;
    var contas = cfg.contas.filter(function (c) { return c.ativa !== false || c.id === Z.conta; });
    var ativos = [Z.tipo === "tudo" ? "todos os períodos" : sel.length === 1 ? nomeP(sel[0], Z.tipo) : sel.length + " " + ({ dia: "dias", semana: "semanas", mes: "meses", ano: "anos" })[Z.tipo],
      Z.pes ? (Z.pes === "sem" ? "sem marcar" : Z.pes.slice(0, 2) === "p:" ? rotulo([Z.pes.slice(2)]) : rotulo(GRU.filter(function (g) { return "g:" + g.id === Z.pes; })[0].ids)) : "",
      Z.conta && A.conta(Z.conta) ? A.nomeConta(A.conta(Z.conta)) : "", Z.emp && A.empresa(Z.emp) ? A.empresa(Z.emp).nome : "", Z.lado === "s" ? "só gastos" : Z.lado === "e" ? "só entradas" : ""].filter(Boolean);
    var filtros = '<div class="dz-f"><span class="dz-seg" role="group" aria-label="Período">' + TIPOS.map(function (t) { return '<button type="button" data-dz-tipo="' + t[0] + '" aria-pressed="' + (Z.tipo === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</span>" +
      '<span class="dz-seg" role="group" aria-label="Gastos ou entradas"><button type="button" data-dz-lado="" aria-pressed="' + !Z.lado + '">Tudo</button><button type="button" data-dz-lado="s" aria-pressed="' + (Z.lado === "s") + '">💸 Gastos</button><button type="button" data-dz-lado="e" aria-pressed="' + (Z.lado === "e") + '">💵 Entradas</button></span></div>' +
      (Z.tipo === "tudo" ? "" : '<div class="dz-per" role="group" aria-label="Escolha um ou mais períodos">' + rec.map(function (k) { return '<button type="button" data-dz-k="' + k + '" aria-pressed="' + !!selSet[k] + '">' + esc(nomeP(k, Z.tipo, Z.tipo === "dia")) + "</button>"; }).join("") + "</div>" +
        '<div class="dz-f"><label style="font-size:13.5px">De <input type="date" id="dz-de"></label><label style="font-size:13.5px">até <input type="date" id="dz-ate"></label><button class="btn peq" type="button" data-dz-faixa>Escolher</button>' +
        '<button class="btn peq" type="button" data-dz-atual>Só o atual</button>' + (Z.tipo !== "ano" ? '<button class="btn peq" type="button" data-dz-ult="3">Últimos 3</button><button class="btn peq" type="button" data-dz-ult="12">Últimos 12</button>' : "") +
        (extra ? '<small style="color:var(--muted)">+ ' + extra + " fora da lista</small>" : "") + "</div>") +
      '<div class="dz-f"><select id="dz-pes" aria-label="Pessoa ou grupo">' + opsPessoa(Z.pes, "👥 Todas as pessoas") + "</select>" +
      '<select id="dz-conta" aria-label="Conta ou cartão"><option value="">🏦 Todas as contas</option>' + contas.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === Z.conta ? " selected" : "") + ">" + esc(A.nomeConta(c)) + "</option>"; }).join("") + "</select>" +
      '<select id="dz-emp" aria-label="Empresa"><option value="">🏢 Todas as empresas</option>' + cfg.empresas.map(function (e) { return '<option value="' + esc(e.id) + '"' + (e.id === Z.emp ? " selected" : "") + ">" + esc(e.ic + " " + e.nome) + "</option>"; }).join("") + "</select>" +
      (Z.pes || Z.conta || Z.emp || Z.lado ? '<button class="btn peq" type="button" data-dz-limpar>✕ Limpar filtros</button>' : "") + "</div>";

    el.innerHTML = topoHtml() + '<div class="bloco"><h2>📊 Dashboard <small>' + (carregandoD ? "atualizando… " : "") + '<button class="btn peq" type="button" data-dz-tab>' + (Z.tab ? "📈 Só o gráfico" : "📋 Ver em tabela") + "</button></small></h2>" + filtros +
      '<p class="dz-ativos">Mostrando: ' + esc(ativos.join(" · ")) + "</p>" + cards + graf + (D.erroDash ? '<p class="aviso">' + esc(D.erroDash) + "</p>" : "") + "</div>" +
      '<div class="duasc"><div class="bloco"><h2>👨‍👩‍👧‍👦 Gastos por pessoa <small>o que é de mais de um é dividido igual · toque para filtrar</small></h2>' + htmlP + "</div>" +
      '<div class="bloco"><h2>🏷️ Gastos por marcação <small>como você marcou</small></h2>' + htmlG + "</div></div>" +
      '<div class="duasc"><div class="bloco"><h2>📂 Gastos por categoria</h2>' + htmlC + '</div><div class="bloco"><h2>🏦 Por conta ou cartão <small>barra = gastos · toque para filtrar</small></h2>' + htmlK + "</div></div>" +
      '<div class="bloco"><h2>🔝 Maiores gastos</h2>' + htmlT + "</div>";
  }
  function mudou() { guardarZ(); painel(); }
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#dash")) return;
    var b = e.target.closest("button"); if (!b) return;
    var ds = b.dataset;
    if (ds.dzTipo) { if (Z.tipo !== ds.dzTipo) { Z.tipo = ds.dzTipo; Z.sel = []; } return mudou(); }
    if (ds.dzLado !== undefined) { Z.lado = ds.dzLado; return mudou(); }
    if (ds.dzK) { var s = selecao().slice(), i = s.indexOf(ds.dzK); if (i >= 0) { if (s.length > 1) s.splice(i, 1); } else s.push(ds.dzK); Z.sel = s; return mudou(); }
    if (ds.dzAtual !== undefined) { Z.sel = [chaveDe(hoje(), Z.tipo)]; return mudou(); }
    if (ds.dzUlt) { Z.sel = recentes(Z.tipo).slice(0, +ds.dzUlt); return mudou(); }
    if (ds.dzFaixa !== undefined) {
      var de = document.getElementById("dz-de").value, ate = document.getElementById("dz-ate").value;
      if (!de || !ate) { A.toast("Escolha o primeiro e o último dia."); return; }
      if (de > ate) { var t = de; de = ate; ate = t; }
      Z.sel = entre(chaveDe(de, Z.tipo), chaveDe(ate, Z.tipo), Z.tipo); return mudou();
    }
    if (ds.dzIr) { var p = ds.dzIr.split("|"); Z.tipo = p[0]; Z.sel = [p[1]]; return mudou(); }
    if (ds.dzPes !== undefined) { Z.pes = Z.pes === ds.dzPes ? "" : ds.dzPes; return mudou(); }
    if (ds.dzConta !== undefined) { Z.conta = Z.conta === ds.dzConta ? "" : ds.dzConta; return mudou(); }
    if (ds.dzLimpar !== undefined) { Z.pes = Z.conta = Z.emp = Z.lado = ""; return mudou(); }
    if (ds.dzTab !== undefined) { Z.tab = !Z.tab; return mudou(); }
  });
  document.addEventListener("change", function (e) {
    var id = e.target.id;
    if (id === "dz-pes") { Z.pes = e.target.value; mudou(); }
    else if (id === "dz-conta") { Z.conta = e.target.value; mudou(); }
    else if (id === "dz-emp") { Z.emp = e.target.value; mudou(); }
  });

  window.FinPes = {
    painel: painel, lanc: lanc, contas: contas, chip: chip, passa: passa, form: form,
    escolhidos: function () { return formPes.slice(); },
    limparForm: function () { formPes = []; form(); },
    atualizou: function () { velho = true; },
    /* 🔎 todos os movimentos já feitos (para o filtro dos Lançamentos fora do mês do topo); null enquanto carrega */
    todosMovs: function () {
      if (!D || !D.movs) { if (!carregandoD) carregar(true); return null; }
      return D.movs.map(function (m) {
        return { dia: m[0], tipo: m[1] ? "saida" : "entrada", v: m[2], conta: m[3], pes: lista(m[4]), cat: m[5], empresa: m[6], area: m[7], fonte: m[8], desc: m[9], id: m[10] || undefined,
          subcat: m[11] || "", quem: m[12] || "", origem: m[13] || "", forma: m[14] || "", parcela: m[15] || "", bco: !!m[17] || /^banco:/.test(m[13] || ""), pq: m[16] || 0, pago: true };
      });
    }
  };
  carregar(true);
})();
