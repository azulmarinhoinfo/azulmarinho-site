/* =========================================================
   📆 Projeções do Financeiro (Farley, 30/dez/2026): "eu quero saber já tudo que eu vou receber em janeiro e tudo que eu vou
   pagar em janeiro... eu quero me planejar antes". Aba 📆 Projeções + resumo no topo do 📊 Painel.
   Os números vêm do /api/fin-projecao (lib/projecao.js), que só lê. Usa as partes do /financeiro/index.html (window.FinApp).
   ========================================================= */
(function () {
  "use strict";
  var A = null, cache = {}, mesP = "", carregando = {}, filtro = "tudo", verSem = false, verAntes = false, verNao = false;
  var MESES_L = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  var SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  function esc(s) { return A.esc(s); }
  function reais(v) { return A.reais(v); }
  function hoje() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
  function maisMes(m, n) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); }
  function nomeMes(m) { return MESES_L[+m.slice(5, 7) - 1] + " de " + m.slice(0, 4); }
  function nomeMesC(m) { var n = MESES_L[+m.slice(5, 7) - 1]; return n.charAt(0).toUpperCase() + n.slice(1); }
  function diaTxt(d) { var w = new Date(d + "T12:00:00Z").getUTCDay(); return SEM[w] + " " + d.slice(8) + "/" + d.slice(5, 7); }
  function padrao() { return maisMes(hoje().slice(0, 7), 1); }

  function buscar(m, forcar) {
    if (cache[m] && !forcar) return Promise.resolve(cache[m]);
    if (carregando[m]) return carregando[m];
    carregando[m] = fetch("/api/fin-projecao?mes=" + m, { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      delete carregando[m]; if (d.erro) throw new Error(d.erro); cache[m] = d; return d;
    }, function (e) { delete carregando[m]; throw e; });
    return carregando[m];
  }
  function cor(v) { return v < 0 ? "#dc2626" : "#16a34a"; }
  function card(c, v, t, cl, sub) { return '<div style="--cor:' + c + '"><b' + (cl ? ' class="' + cl + '"' : "") + ">" + esc(reais(v)) + "</b><span>" + t + "</span>" + (sub ? '<small style="display:block;color:var(--muted);font-size:12px;margin-top:2px">' + sub + "</small>" : "") + "</div>"; }

  /* ---------- 📊 resumo no Painel ---------- */
  var pediu = false;
  function resumo() {
    A = window.FinApp; var el = document.getElementById("pn-proj"); if (!el || !A) return;
    var m = padrao(), d = cache[m];
    /* ⚡ 31/dez/2026: no painel só calcula quando ele pede (a Cloudflare grátis tem pouco tempo de CPU por acesso; o site caiu com muitas contas pesadas juntas) */
    if (!d && !pediu) {
      el.innerHTML = '<div class="bloco"><h2>📆 Projeção de ' + esc(nomeMes(m)) + ' <button class="btn peq" type="button" id="proj-ver">Calcular</button></h2></div>';
      document.getElementById("proj-ver").onclick = function () { pediu = true; resumo(); };
      return;
    }
    if (!d) {
      el.innerHTML = '<div class="bloco"><h2>📆 Projeção de ' + esc(nomeMes(m)) + '</h2><div class="vazio">Calculando…</div></div>';
      buscar(m).then(resumo).catch(function (e) { el.innerHTML = '<div class="bloco"><h2>📆 Projeção de ' + esc(nomeMes(m)) + '</h2><div class="vazio">⚠️ ' + esc(e.message) + "</div></div>"; });
      return;
    }
    el.innerHTML = '<div class="bloco"><h2>📆 Projeção de ' + esc(nomeMes(m)) + ' <button class="btn peq" type="button" data-ir="proj">Ver dia a dia</button></h2>' +
      '<div class="cards" style="margin:8px 0 4px">' +
      card("#16a34a", d.receber, "💵 Vai entrar em " + esc(nomeMesC(m)), "e") +
      card("#dc2626", d.pagar, "💸 Vai sair em " + esc(nomeMesC(m)), "s") +
      card(cor(d.saldoFim), d.saldoFim, "📈 Saldo no fim de " + esc(nomeMesC(m)), d.saldoFim < 0 ? "s" : "e") +
      (d.menor && d.menor.v < 0 ? card("#dc2626", d.menor.v, "⚠️ Mais baixo no dia " + esc(d.menor.dia.slice(8)), "s") : "") +
      "</div>" + (d.naoN ? '<p class="aviso">⚠️ ' + d.naoN + (d.naoN > 1 ? " pagamentos previstos já passaram da data e não apareceram" : " pagamento previsto já passou da data e não apareceu") + " no banco (fora do saldo). " +
        '<button class="btn peq" type="button" data-ir="proj">Ver quais</button></p>' : "") + "</div>";
  }

  /* ---------- 📆 aba Projeções ---------- */
  function linha(x) {
    var sai = x.tipo === "saida";
    var info = [x.atrasado ? "⚠️ atrasado (" + x.dia.slice(8) + "/" + x.dia.slice(5, 7) + ")" : "", x.rec ? "🔁 repete" : "", x.estimado ? "estimativa" : "", x.quem || "", x.parcela || "", x.previsto ? "pode entrar, sem data" : ""].filter(Boolean).join(" · ");
    var abrir = x.link ? '<a class="btn peq" href="' + esc(x.link) + '">Abrir</a>' : "";
    return '<li' + (x.atrasado ? ' class="atr"' : "") + '><span class="v ' + (sai ? "s" : "e") + '">' + (sai ? "− " : "+ ") + esc(reais(x.v)) + '</span><span class="d">' + esc(x.desc) +
      (info ? "<small>" + esc(info) + "</small>" : "") + "</span>" + (abrir ? '<span class="acoes">' + abrir + "</span>" : "") + "</li>";
  }
  function passa(x) { return filtro === "tudo" || (filtro === "entrada" ? x.tipo === "entrada" : x.tipo === "saida"); }
  /* 👆 Farley, 31/dez/2026: "eu queria clicar para onde vai e de onde vem... eu quero saber essas contas que repetem 1.002,05,
     o que elas são. E talvez até ajustar elas": tocar no grupo abre a lista dos itens dele, cada um com Abrir (onde muda). */
  var grSel = "";
  function grupos(l, tot, c, tipo) {
    if (!l.length) return '<div class="vazio">Nada.</div>';
    return l.map(function (g) {
      var p = tot ? Math.round(g.v / tot * 100) : 0, k = tipo + ":" + g.id, on = grSel === k;
      return '<div class="hb" role="button" tabindex="0" data-pj-g="' + esc(k) + '" style="cursor:pointer' + (on ? ";outline:2px solid " + c + ";border-radius:8px" : "") + '" title="Ver os itens"><div class="l"><span>' + (on ? "▼ " : "▶ ") + esc(g.nome) + " <small>(" + g.n + ")</small></span><b>" + esc(reais(g.v)) + '</b></div><div class="t"><i style="width:' + p + "%;--cor:" + c + '"></i></div></div>';
    }).join("");
  }
  function itensDoGrupo(d) {
    if (!grSel) return "";
    var tp = grSel.split(":")[0], gid = grSel.slice(tp.length + 1);
    var l = d.itens.filter(function (x) { return x.tipo === tp && x.grupo === gid; });
    if (!l.length) return "";
    var nomes = (tp === "entrada" ? d.gruposRec : d.gruposPag).filter(function (g) { return g.id === gid; })[0];
    var tot = l.reduce(function (a, x) { return a + x.v; }, 0);
    return '<div class="bloco" id="pj-grupo"><h2>' + (tp === "entrada" ? "💵 " : "💸 ") + esc(nomes ? nomes.nome : gid) + " <small>" + l.length + " itens · " + esc(reais(tot)) +
      '</small> <button class="btn peq" type="button" data-pj-g="">Fechar</button></h2><ul class="lst">' + l.map(linha).join("") +
      '</ul><p class="dica">Para ajustar, toque em Abrir: leva para onde o item nasceu (a tarefa, o lançamento, a assinatura ou a loja).</p></div>';
  }
  function desenhar() {
    A = window.FinApp; var el = document.getElementById("proj"); if (!el || !A) return;
    mesP = mesP || padrao();
    var d = cache[mesP], nav = '<div class="barra" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:14px 0 4px">' +
      '<button class="btn peq" type="button" data-pj-m="-1" aria-label="Mês anterior"' + (mesP <= hoje().slice(0, 7) ? " disabled" : "") + '>◀</button><b style="font-size:19px">📆 ' + esc(nomeMesC(mesP)) + " de " + mesP.slice(0, 4) + "</b>" +
      '<button class="btn peq" type="button" data-pj-m="1" aria-label="Próximo mês">▶</button><button class="btn peq" type="button" data-pj-m="0">Mês que vem</button>' +
      '<button class="btn peq" type="button" data-pj-rec>🔄 Atualizar</button></div>';
    if (!d) {
      el.innerHTML = nav + '<div class="vazio">Juntando tudo que vai entrar e sair…</div>';
      var m0 = mesP; buscar(m0).then(function () { if (mesP === m0) desenhar(); }).catch(function (e) { el.innerHTML = nav + '<div class="aviso erro">⚠️ Não consegui montar a projeção: ' + esc(e.message) + "</div>"; });
      return;
    }
    var nm = nomeMesC(mesP);
    var topo = '<div class="cards">' +
      card("#0F1F47", d.saldoHoje, "🏦 Total em caixa hoje", "", "bancos, cofrinhos e dinheiro") +
      (d.antes.n ? card(cor(d.saldoIni), d.saldoIni, "🗓️ No começo de " + esc(nm), d.saldoIni < 0 ? "s" : "", "+ " + esc(reais(d.antes.ent)) + " − " + esc(reais(d.antes.sai)) + " antes do mês" + (d.antes.atr ? " (" + d.antes.atr + " atrasados)" : "")) : "") +
      card("#16a34a", d.receber, "💵 Vai entrar em " + esc(nm), "e") +
      card("#dc2626", d.pagar, "💸 Vai sair em " + esc(nm), "s") +
      card(cor(d.saldoFim), d.saldoFim, "📈 Saldo no fim de " + esc(nm), d.saldoFim < 0 ? "s" : "e") +
      card(d.menor.v < 0 ? "#dc2626" : "#0b7fb0", d.menor.v, "📉 Mais baixo do mês", d.menor.v < 0 ? "s" : "", "no dia " + esc(d.menor.dia.slice(8) + "/" + d.menor.dia.slice(5, 7))) +
      "</div>" +
      (d.menor.v < 0 ? '<p class="aviso erro">⚠️ O saldo fica negativo no dia ' + esc(d.menor.dia.slice(8)) + ": " + esc(reais(d.menor.v)) + ". Veja o que dá para receber antes ou pagar depois.</p>" : "") +
      ((d.falhas || []).length ? '<p class="aviso">Não consegui ler: ' + esc(d.falhas.join(", ")) + ". Esses valores podem estar faltando.</p>" : "");
    var duas = '<div class="duasc"><div class="bloco"><h2>💵 De onde vem <small>' + esc(reais(d.receber)) + "</small></h2>" + grupos(d.gruposRec, d.receber, "#16a34a", "entrada") + "</div>" +
      '<div class="bloco"><h2>💸 Para onde vai <small>' + esc(reais(d.pagar)) + "</small></h2>" + grupos(d.gruposPag, d.pagar, "#dc2626", "saida") + "</div></div>" + itensDoGrupo(d);
    /* dia a dia */
    var porDia = {}; d.itens.forEach(function (x) { (porDia[x.dia] = porDia[x.dia] || []).push(x); });
    var tipoB = '<div class="mvf-tipo" role="group" aria-label="Mostrar">' + [["tudo", "💸💵 Tudo"], ["entrada", "💵 Vai entrar"], ["saida", "💸 Vai sair"]].map(function (b) { return '<button type="button" data-pj-f="' + b[0] + '" aria-pressed="' + (filtro === b[0]) + '">' + b[1] + "</button>"; }).join("") + "</div>";
    var lista = d.dias.map(function (dd) {
      var it = (porDia[dd.dia] || []).filter(passa); if (!it.length) return "";
      return '<li class="sep"><b>' + esc(diaTxt(dd.dia)) + "</b> · " + (dd.ent ? '<span class="e">+ ' + esc(reais(dd.ent)) + "</span> " : "") + (dd.sai ? '<span class="s">− ' + esc(reais(dd.sai)) + "</span> " : "") +
        '· saldo <b class="' + (dd.saldo < 0 ? "s" : "e") + '">' + esc(reais(dd.saldo)) + "</b></li>" + it.map(linha).join("");
    }).join("");
    var diaria = '<div class="bloco"><h2>📅 Dia a dia <small>' + d.itens.length + " itens</small></h2>" + tipoB + '<ul class="lst">' + (lista || '<li><span class="vazio">Nada com data neste mês.</span></li>') + "</ul></div>";
    var antes = d.antesItens.length ? '<div class="bloco"><h2>⏮️ Antes do mês <small>atrasados e o que vence até lá · já contado no começo do mês</small> <button class="btn peq" type="button" data-pj-antes>' + (verAntes ? "Esconder" : "Ver " + d.antesItens.length) + "</button></h2>" +
      (verAntes ? '<ul class="lst">' + d.antesItens.filter(passa).map(linha).join("") + "</ul>" : "") + "</div>" : "";
    var sem = d.semData.length ? '<div class="bloco"><h2>❔ Sem data <small>não entra no saldo · a receber ' + esc(reais(d.semEnt)) + (d.semSai ? " · a pagar " + esc(reais(d.semSai)) : "") + '</small> <button class="btn peq" type="button" data-pj-sem>' + (verSem ? "Esconder" : "Ver " + d.semData.length) + "</button></h2>" +
      (verSem ? '<ul class="lst">' + d.semData.filter(passa).map(linha).join("") + "</ul><p class=\"dica\">Ponha uma data nesses itens (na tarefa, na loja ou no lançamento) para eles entrarem no dia certo.</p>" : "") + "</div>" : "";
    var nao = d.naoN ? '<div class="bloco" style="border:2px solid #f59e0b"><h2>⚠️ Não identificados no banco <small>' + d.naoN + " · já passou da data e não apareceu no Pluggy · fora do saldo" +
      (d.naoSai ? " · a pagar " + esc(reais(d.naoSai)) : "") + (d.naoEnt ? " · a receber " + esc(reais(d.naoEnt)) : "") + '</small> <button class="btn peq" type="button" data-pj-nao>' + (verNao ? "Esconder" : "Ver") + "</button></h2>" +
      (verNao ? '<ul class="lst">' + d.naoIdent.filter(passa).map(linha).join("") + '</ul><p class="dica">Se já pagou ou recebeu, ligue ao movimento do banco em <a href="/financeiro/vincular.html">🔗 Vincular</a> (ou marque como pago). Se não vai mais acontecer, apague ou mude a data no lugar de origem (Abrir).</p>' : "") + "</div>" : "";
    el.innerHTML = nav + topo + nao + duas + diaria + antes + sem +
      '<p class="dica">📆 Começa no total em caixa de hoje e soma o que está em aberto no site inteiro: assinaturas, loja Sports, chamados prontos, tarefas com dinheiro (🔁 as que repetem entram em cada vez), lançamentos em aberto, empréstimos e as faturas dos cartões que vencem no mês. Compra no cartão ligado ao banco não conta duas vezes: ela já está na fatura.</p>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-pj-m],[data-pj-rec],[data-pj-f],[data-pj-sem],[data-pj-antes],[data-pj-nao],[data-pj-g]"); if (!b) return;
    if (b.hasAttribute("data-pj-g")) { var kg = b.getAttribute("data-pj-g"); grSel = grSel === kg ? "" : kg; desenhar(); if (grSel) { var eg = document.getElementById("pj-grupo"); if (eg) eg.scrollIntoView({ behavior: "smooth", block: "start" }); } return; }
    if (b.dataset.pjM != null) { grSel = ""; var n = +b.dataset.pjM; mesP = n ? maisMes(mesP || padrao(), n) : padrao(); if (mesP < hoje().slice(0, 7)) mesP = hoje().slice(0, 7); }
    else if (b.hasAttribute("data-pj-rec")) { cache = {}; }
    else if (b.dataset.pjF) filtro = b.dataset.pjF;
    else if (b.hasAttribute("data-pj-sem")) verSem = !verSem;
    else if (b.hasAttribute("data-pj-antes")) verAntes = !verAntes;
    else if (b.hasAttribute("data-pj-nao")) verNao = !verNao;
    desenhar();
  });
  /* depois de lançar, pagar ou mudar algo no Financeiro, a projeção recalcula na próxima vez que abrir */
  window.FinProj = { desenhar: desenhar, resumo: resumo, limpar: function () { cache = {}; } };
})();
