/* =========================================================
   🤖 Robôs da Central do WhatsApp (/whatsapp/#robos; 💼 H4 = /whatsapp/#jarvis), só o administrador.
   Farley, 27/dez/2026: "junta numa só". É a antiga página /admin/whatsapp/ (WhatsApp automático: 🎉 Bob dos eventos,
   💼 H4 das empresas, modo teste, exemplo, fila e o que saiu), agora como o painel 🤖 Robôs da Central.
   O endereço antigo /admin/whatsapp/ leva para cá (functions/_middleware.js).
   Funciona igual a antes: mesma API /api/admin/zap e mesmas configurações (KV zap:config, zap:fila, zap:estado,
   zap:jarvis:*); as rotas que o n8n chama (/api/zap/*, /api/ia/*) não mudaram. Explicação completa em lib/zap.js.
   Os estilos ficam presos dentro de #p-robos (ver o <style> da whatsapp/index.html).
   ========================================================= */
(function () {
    "use strict";
    var app = document.getElementById("rb-app"), D = null, CHAVE_NOVA = "";
    var NOMES = { convite: "💌 Convite", cobrar: "🙋 Pedido de confirmação", lembrete: "🔔 Lembrete (véspera)", agradecer: "💙 Agradecimento", festa: "🎉 Mensagem do dia da festa", tarefa: "🤖 Mensagem de tarefa", avulsa: "🎄 Natal" };
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function quando(q) { if (!q) return ""; var p = q.split("T"), d = p[0].split("-"); return d[2] + "/" + d[1] + (p[1] ? " às " + p[1] : ""); }
    function aviso(t, erro) {
        var m = document.getElementById("rb-msg");
        m.textContent = t; m.className = "rb-msg" + (erro ? " erro" : ""); m.style.display = "block";
        clearTimeout(aviso.t); aviso.t = setTimeout(function () { m.style.display = "none"; }, erro ? 6000 : 3000);
    }
    function api(corpo) {
        return fetch("/api/admin/zap", { method: corpo ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
            headers: corpo ? { "Content-Type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
    }
    function carregar() {
        api().then(function (d) {
            if (d._status === 401 || d.codigo === "senha" || d.codigo === "sem-login") {
                app.innerHTML = '<div class="cartao"><p>Entre primeiro pelo <a href="/entrar/">🔑 Entrar</a> e depois volte aqui.</p></div>'; return;
            }
            if (d._status !== 200) { app.innerHTML = '<div class="cartao erro">' + esc(d.erro || "Erro " + d._status) + '</div>'; return; }
            D = d; desenhar();
        }).catch(function () { app.innerHTML = '<div class="cartao erro">Sem internet. Tente de novo.</div>'; });
    }
    function cabemNoite(c) {
        var m = function (h) { var p = String(h || "0:0").split(":"); return +p[0] * 60 + +p[1]; };
        return Math.max(0, Math.floor((m(c.ate) - m(c.de)) / 10) * (c.porVez || 4));
    }
    var ABA = location.hash === "#jarvis" ? "jarvis" : "sexta";
    function abas() {
        return '<div class="rb-abas">' +
            '<button type="button" data-acao="aba" data-aba="sexta" class="' + (ABA === "sexta" ? "on" : "") + '">🎉 Bob<small>Eventos · 31 99964-6857</small></button>' +
            '<button type="button" data-acao="aba" data-aba="jarvis" class="' + (ABA === "jarvis" ? "on" : "") + '">💼 H4<small>Empresas e assinaturas · 31 98883-6857</small></button></div>';
    }
    function desenhar() {
        if (ABA === "jarvis") return desenharJarvis();
        var c = D.config, tem = D.temChave;
        var temFila = Object.keys(D.fila || {}).some(function (k) { return Object.keys(D.fila[k].porModo || {}).length; });
        var testou = (D.log || []).some(function (l) { return l.teste && l.ok; });
        var podeExemplo = temFila || D.temExemplo;
        var passos = [
            [testou, "Conectar o número dos eventos na Evolution (ler o QR code no celular desse número)."],
            [tem, "Gravar a chave do n8n aqui embaixo."],
            [!!c.numeroTeste, "Gravar um número de teste diferente do número dos eventos."],
            [testou, "Pôr no 🧪 Teste e mandar um exemplo: chega só no número de teste."],
            [c.modo === "ligado", "Ligar: aí as mensagens vão para os convidados."]
        ];
        var h = abas();
        h += '<div class="cartao"><p class="ajuda" style="margin:0">🎉 O <b>Bob</b> cuida dos eventos: convites, pedido de confirmação, lembrete e agradecimento. Sai pelo seu número pessoal (31 99964-6857).</p></div>';
        h += cartaoAvulsa();
        h += '<div class="cartao"><h2>Como está</h2><div class="modos">' +
            ['desligado', 'teste', 'ligado'].map(function (m) {
                return '<button type="button" data-acao="modo" data-m="' + m + '" class="' + (c.modo === m ? "on" : "") + '">' +
                    (m === "desligado" ? "⏸️ Desligado" : m === "teste" ? "🧪 Teste" : "✅ Ligado") + '</button>';
            }).join("") + '</div>' +
            '<p class="ajuda">' + (c.modo === "desligado" ? "Nada sai para ninguém." :
                c.modo === "teste" ? "Tudo vai <b>só para o seu número</b>, com TESTE no começo, um exemplo de cada tipo por evento." :
                "As mensagens saem sozinhas para os convidados, na hora de cada tarefa do evento.") + '</p>' +
            '<p class="ajuda">As mensagens são as mesmas que o painel já monta. Cada uma sai na hora da tarefa do evento: <b>Enviar o convite</b>, <b>Confirmar presenças</b>, <b>Lembrete</b> e <b>Agradecer</b>. Quem já recebeu ou já respondeu pelo link fica de fora.</p></div>';

        h += '<div class="cartao"><h2>Para ligar</h2><ol class="passos">' + passos.map(function (p) { return '<li class="' + (p[0] ? "feito" : "") + '">' + p[1] + '</li>'; }).join("") + '</ol></div>';

        h += '<div class="cartao"><h2>🧪 Teste</h2>' +
            '<label for="rb-num">Seu número de WhatsApp (recebe os testes)</label>' +
            '<div class="linha"><input id="rb-num" type="tel" inputmode="tel" placeholder="31 9 9999-9999" value="' + esc(c.numeroTeste) + '"><button class="bt" data-acao="salvar-num">Gravar</button></div>' +
            '<div class="linha" style="margin-top:10px"><button class="bt" data-acao="exemplo"' + (podeExemplo ? "" : " disabled") + '>Mandar um exemplo agora</button>' +
            '<button class="bt leve" data-acao="testar-de-novo">Testar de novo</button></div>' +
            (podeExemplo ? '' : '<p class="erro">Ainda não tem exemplo montado. Abra o <a href="/admin/">painel dos eventos</a> uma vez e volte aqui.</p>') +
            (D.exemplos ? '<p class="ok">⏳ ' + D.exemplos + ' exemplo(s) esperando o n8n (ele passa a cada 10 minutos).</p>' : '') +
            '<p class="ajuda">O exemplo manda as 4 mensagens (convite, pedido de confirmação, lembrete e agradecimento) para o seu número de teste, com o nome "Farley". ' +
            (temFila ? 'Usa o próximo evento.' : 'Como não tem evento futuro com convidados, usa o último evento só para mostrar os textos.') + ' Vem uma por minuto, depois que o n8n passa (a cada 10 minutos).</p></div>';

        h += '<div class="cartao"><h2>Quando e o quê</h2>' +
            '<div class="linha"><div style="flex:1"><label for="rb-de">Começa às</label><input id="rb-de" type="time" value="' + esc(c.de) + '"></div>' +
            '<div style="flex:1"><label for="rb-ate">Para às</label><input id="rb-ate" type="time" value="' + esc(c.ate) + '"></div>' +
            '<div style="flex:1"><label for="rb-vez">Por vez (a cada 10 min)</label><input id="rb-vez" type="number" min="1" max="10" value="' + esc(c.porVez) + '"></div></div>' +
            '<div class="tipos">' + Object.keys(NOMES).map(function (m) {
                return '<label><input type="checkbox" data-tipo="' + m + '"' + (c.tipos[m] !== false ? " checked" : "") + '> ' + NOMES[m] + '</label>';
            }).join("") + '</div>' +
            '<p class="ajuda">Com uma pausa de quase 1 minuto entre uma mensagem e outra, para o WhatsApp não bloquear o número. ' +
            'Nesse horário cabem umas <b>' + cabemNoite(c) + ' mensagens por noite</b>. O lembrete da véspera passa na frente das outras; o convite que não couber vai na noite seguinte (ele vale até o dia da festa).</p>' +
            '<button class="bt" data-acao="salvar-cfg">Gravar</button></div>';

        h += '<div class="cartao"><h2>🔑 Chave do n8n</h2>' +
            '<p>' + (tem ? '<span class="ok">✅ Chave gravada.</span>' : '<span class="erro">Falta a chave.</span>') + ' É o que deixa só o seu n8n pegar as mensagens.</p>' +
            (CHAVE_NOVA ? '<div class="chave">' + esc(CHAVE_NOVA) + '</div><button class="bt leve" data-acao="copiar">Copiar</button>' : '') +
            '<label for="rb-ch">Colar a chave (está no arquivo de credenciais da VPS)</label>' +
            '<div class="linha"><input id="rb-ch" type="password" autocomplete="off"><button class="bt" data-acao="gravar-chave">Gravar</button></div>' +
            '<div class="linha" style="margin-top:8px">' + (tem ? '<button class="bt leve" data-acao="ver-chave">Mostrar a chave</button>' : '') +
            '<button class="bt leve" data-acao="nova-chave">' + (tem ? "Trocar por uma nova" : "Criar uma chave") + '</button></div></div>';

        var fila = D.fila || {}, evs = Object.keys(fila).filter(function (k) { return Object.keys(fila[k].porModo || {}).length; }).sort(function (a, b) { return (fila[a].data || "").localeCompare(fila[b].data || ""); });
        h += '<div class="cartao"><h2>📋 Na fila</h2>' + (evs.length ? evs.map(function (ev) {
            var f = fila[ev], ms = Object.keys(f.porModo || {});
            return '<p><b>' + esc(f.titulo) + '</b>' + (f.data ? ' · ' + quando(f.data) : '') + '</p>' +
                (ms.length ? '<table>' + ms.map(function (m) { var x = f.porModo[m]; return '<tr><td>' + (NOMES[m] || m) + '</td><td>' + x.n + (x.n === 1 ? ' pessoa' : ' pessoas') + '</td><td>a partir de ' + quando(x.quando) + '</td></tr>'; }).join("") + '</table>'
                    : '<p class="ajuda">Nada para mandar.</p>');
        }).join("") : '<p class="ajuda">Nada na fila: não tem evento futuro com convidados que tenham WhatsApp. Quando você criar um evento e cadastrar convidados, as mensagens aparecem aqui.</p>') + '</div>';

        var log = D.log || [];
        h += '<div class="cartao"><h2>📜 O que saiu</h2>' + (D.falhas ? '<p class="erro">' + D.falhas + ' mensagem(ns) falharam 3 vezes. <button class="bt leve" data-acao="tirar-falhas">Tentar de novo</button></p>' : '') +
            (log.length ? '<table>' + log.map(function (l) {
                return '<tr><td>' + quando(l.em) + '</td><td>' + (NOMES[l.tipo] || esc(l.tipo)) + (l.teste ? '<span class="selo">teste</span>' : '') + '</td><td>' + esc(l.nome) + '</td><td>' +
                    (l.ok ? '<span class="ok">✓</span>' : '<span class="erro">✗ ' + esc(l.erro || "") + '</span>') + '</td></tr>';
            }).join("") + '</table>' : '<p class="ajuda">Nada ainda.</p>') + '</div>';
        app.innerHTML = h;
    }

    /* ---------- 💼 Jarvis (empresas) ---------- */
    var NOMES_J = { lembrete: "🔔 Lembrete (5 dias antes, dia 5)", vencimento: "📅 Vencimento (no dia, dia 10)", atraso: "⚠️ Em atraso (5 dias depois, dia 15)", visita: "🗓️ Confirmar a visita (véspera)", chegou: "📬 Chegou a encomenda da Sports (avisa o cliente uma vez)",
        sp_novo: "🆕 Sports: pedido recebido", sp_pedido: "📝 Sports: encomenda feita no fornecedor", sp_transporte: "🚚 Sports: em transporte", sp_entregue: "🏁 Sports: entregue",
        sp_cancelado: "✖️ Sports: cancelada", sp_pv: "🔔 Sports: pós-venda (1 semana, 1 mês, 3 meses)", os: "🎫 Ordem de serviço: cada etapa do chamado (Informática, Vigia e Volt)" };
    var COB_J = ["lembrete", "vencimento", "atraso"];
    var SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
    function cartaoAvulsa() {
        var a = D.avulsa, c = D.config;
        var h = '<div class="cartao"><h2>🎄 Campanha Feliz Natal (Bob)</h2>';
        if (!a) return h + '<p class="ajuda">A campanha foi apagada.</p><button class="bt" data-acao="av-montar">Criar de novo</button></div>';
        var vivos = a.itens.filter(function (x) { return !x.tirado; });
        var foram = vivos.filter(function (x) { return a.enviados[x.k]; }).length;
        var falta = vivos.length - foram;
        var horas = Math.ceil(falta / Math.max(1, c.porVez) / 6 * 10) / 10;
        h += '<p><b>' + vivos.length + '</b> contatos' + (foram ? ' · <span class="ok">' + foram + ' já receberam</span>' : '') + ' · faltam ' + falta + '</p>';
        h += a.liberado
            ? (c.modo === "ligado" ? '<p class="ok">🚀 Disparos iniciados: começam ' + (D.agora < a.inicio ? 'às ' + quando(a.inicio) : 'agora') + ', ' + c.porVez + ' a cada 10 minutos com pausa entre elas (cerca de ' + horas + ' h para todos), até ' + quando(a.valeAte) + '.</p>'
                : '<p class="trava">Disparos iniciados, mas o Bob não está no ✅ Ligado: nada sai.</p>')
            : '<p class="trava">⏸ Parada: nada sai até você apertar 🚀 Iniciar disparos. Depois do clique, começa a sair às ' + quando(a.inicio) + '.</p>';
        h += '<div class="linha">' + (a.liberado ? '<button class="bt" data-acao="av-pausar">⏸ Pausar disparos</button>'
            : '<button class="bt" data-acao="av-liberar">🚀 Iniciar disparos</button><button class="bt leve" data-acao="av-montar">Atualizar contatos</button>') + '</div>';
        h += '<details style="margin-top:10px"' + (a.liberado ? '' : ' open') + '><summary style="cursor:pointer;color:var(--ciano)">✏️ As 5 mensagens</summary>' +
            '<p class="ajuda">Cada contato recebe uma delas. <b>{nome}</b> vira o primeiro nome; quem não tem nome recebe sem a saudação com nome.</p>' +
            a.textos.map(function (t, i) { return '<label>Mensagem ' + (i + 1) + '</label><textarea data-avtx="' + i + '" rows="3" style="width:100%;font:inherit;padding:8px;border-radius:10px;border:1px solid var(--linha);background:var(--fundo);color:var(--texto)"' + (a.liberado ? ' disabled' : '') + '>' + esc(t) + '</textarea>'; }).join("") +
            (a.liberado ? '<p class="ajuda">Pause para editar.</p>' : '<p><button class="bt" data-acao="av-textos">Gravar mensagens</button></p>') + '</details>';
        h += '<details style="margin-top:6px"><summary style="cursor:pointer;color:var(--ciano)">👥 Contatos da campanha</summary><ul class="plano">' + a.itens.map(function (x) {
            var st = a.enviados[x.k] ? ' <span class="ok">✓ enviada</span>' : (a.falhas[x.k] >= 3 ? ' <span class="erro">falhou</span>' : '');
            return '<li' + (x.tirado ? ' style="opacity:.45"' : '') + '><b>' + esc(x.nome || "(sem nome)") + '</b> · ' + esc(x.numero) + ' · mensagem ' + x.msg + st +
                (a.enviados[x.k] ? '' : ' <button class="bt leve" style="padding:2px 8px;font-size:13px" data-acao="av-tirar" data-k="' + esc(x.k) + '" data-t="' + (x.tirado ? 0 : 1) + '">' + (x.tirado ? "Pôr de volta" : "Tirar") + '</button>') +
                '<details><summary>Ver texto</summary><pre>' + esc(x.texto) + '</pre></details></li>';
        }).join("") + '</ul></details></div>';
        return h;
    }
    function reais(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function desenharJarvis() {
        var J = D.jarvis || {}, h = abas();
        if (J.erro) { app.innerHTML = h + '<div class="cartao erro">' + esc(J.erro) + '</div>'; return; }
        var c = J.config, tem = D.temChave;
        h += '<div class="cartao"><p class="ajuda" style="margin:0">💼 O <b>H4</b> cuida dos clientes da Informática, Vigia, Volt, Sports e Assinaturas. Sai pelo número da empresa (31 98883-6857). ' +
            'Ele manda sozinho (28/dez/2026): 👕 cada etapa da encomenda da Sports (pedido recebido, feito no fornecedor, em transporte, chegou, entregue, cancelada) e o pós-venda; 🎫 cada etapa da ordem de serviço da Informática, Vigia e Volt; e a 🗓️ confirmação da visita na véspera. Só o que muda depois de ligado, uma vez por etapa, sem Pix. ' +
            (J.cobrancas ? 'E as cobranças (dia 5 lembrete, dia 10 vencimento, dia 15 atraso). ' : J.cobAssin ? '💰 Das cobranças, só as das 📺 Assinaturas estão ligadas (só quem tem 🤖 H4 cobra, na página Assinaturas); as outras estão desligadas. ' : '💰 As cobranças de pagamento estão <b>desligadas</b>: não entram na fila do H4 (as das 📺 Assinaturas ligam na página Assinaturas). ') +
            'Os botões de mandar à mão continuam todos onde estão.</p></div>';
        h += '<div class="cartao"><h2>Como está</h2><div class="modos">' +
            ['desligado', 'teste', 'ligado'].map(function (m) {
                return '<button type="button" data-acao="j-modo" data-m="' + m + '" class="' + (c.modo === m ? "on" : "") + '">' +
                    (m === "desligado" ? "⏸️ Desligado" : m === "teste" ? "🧪 Teste" : "✅ Ligado") + '</button>';
            }).join("") + '</div>' +
            '<p class="ajuda">' + (c.modo === "desligado" ? "Nada sai para ninguém." :
                c.modo === "teste" ? "Tudo vai só para o seu número <b>" + esc(c.numeroTeste) + "</b>, com TESTE no começo: um exemplo de cada tipo." :
                "As mensagens saem sozinhas para os clientes" + (c.ligadoEm ? " (ligado em " + esc(quando(c.ligadoEm)) + ")" : "") + ".") + '</p>' +
            '<div class="trava">🔒 Para ligar de verdade: primeiro um teste tem que chegar no seu número, e depois você escreve <b>LIGAR</b>. ' + (J.testou ? "✓ Já teve teste que chegou." : "Ainda não teve teste que chegou.") + '</div></div>';
        h += '<div class="cartao"><h2>🧪 Teste</h2>' +
            '<label for="rb-jnum">Seu número de WhatsApp (recebe os testes)</label><div class="linha"><input id="rb-jnum" type="tel" value="' + esc(c.numeroTeste) + '" placeholder="31 9...">' +
            '<button class="bt" type="button" data-acao="j-num">Gravar</button></div>' +
            '<p class="linha" style="margin-top:10px"><button class="bt" type="button" data-acao="j-exemplo"' + (c.modo === "desligado" || !c.numeroTeste ? " disabled" : "") + '>📤 Mandar um exemplo agora</button>' +
            '<button class="bt leve" type="button" data-acao="j-testar">Testar de novo</button></p>' +
            (J.exemplos ? '<p class="ajuda">⏳ ' + J.exemplos + ' exemplo(s) esperando o n8n (ele passa a cada 10 minutos).</p>' : '') +
            '<p class="ajuda">O exemplo manda uma mensagem de cada tipo ligado (' + (J.cobrancas ? 'lembrete, vencimento, atraso, ' : '') + 'visita e chegou a encomenda) para o seu número, com o nome "Farley" e dados de mentira. Dá para mandar quantas vezes quiser.</p></div>';
        h += '<div class="cartao"><h2>Quando e o quê</h2>' +
            '<div class="linha"><div style="flex:1"><label for="rb-jde">Começa às</label><input id="rb-jde" type="time" value="' + esc(c.de) + '"></div>' +
            '<div style="flex:1"><label for="rb-jate">Para às</label><input id="rb-jate" type="time" value="' + esc(c.ate) + '"></div></div>' +
            '<label>Dias da semana</label><div class="dias">' + SEM.map(function (n, i) {
                return '<label><input type="checkbox" data-jdia="' + i + '"' + (c.dias.indexOf(i) >= 0 ? " checked" : "") + '> ' + n + '</label>';
            }).join("") + '</div>' +
            '<div class="linha"><div style="flex:1"><label for="rb-jvez">Por vez (a cada 10 min)</label><input id="rb-jvez" type="number" min="1" max="5" value="' + c.porVez + '"></div>' +
            '<div style="flex:1"><label for="rb-jdia">No máximo por dia</label><input id="rb-jdia" type="number" min="1" max="80" value="' + c.porDia + '"></div></div>' +
            '<div class="tipos">' + Object.keys(NOMES_J).map(function (m) {
                var off = !J.cobrancas && COB_J.indexOf(m) >= 0;   /* com as das assinaturas ligadas, os 3 tipos valem só para elas */
                return '<label' + (off ? ' style="opacity:.5"' : '') + '><input type="checkbox" data-jtipo="' + m + '"' + (c.tipos[m] ? " checked" : "") + (off ? " disabled" : "") + '> ' + NOMES_J[m] + (off ? (J.cobAssin ? ' (💰 só assinaturas)' : ' (💰 desligada)') : '') + '</label>';
            }).join("") + '</div>' +
            '<p class="ajuda">Entre uma mensagem e outra, o n8n espera de 1 a 3 minutos (cada vez um tempo diferente), para o WhatsApp não bloquear o número. A mesma pessoa recebe no máximo uma cobrança por dia.</p>' +
            '<button class="bt" type="button" data-acao="j-cfg">Gravar</button></div>';
        var pl = J.plano || [], porDia = {};
        var hojeD = String(D.agora || "").slice(0, 10);
        pl.forEach(function (x) { var d = x.quando.slice(0, 10); if (d < hojeD) d = hojeD; (porDia[d] = porDia[d] || []).push(x); });
        h += '<div class="cartao"><h2>📋 O que o H4 vai mandar (próximos 35 dias)</h2>' +
            '<p class="ajuda">Esta lista é refeita sozinha: quem pagar sai na hora. Toque em "ver a mensagem" para ler o texto exato.</p>' +
            (pl.length ? Object.keys(porDia).sort().map(function (d) {
                return '<h3 style="font-size:15px;margin:14px 0 2px">' + (d === hojeD ? "Hoje (" + esc(quando(d)) + ")" : esc(quando(d))) + '</h3><ul class="plano">' + porDia[d].map(function (x) {
                    return '<li><b>' + esc(NOMES_J[x.tipo] || x.tipo) + '</b> · ' + esc(x.nome || "sem nome") + (x.v ? ' · ' + reais(x.v) : '') +
                        (x.semNumero ? ' <span class="erro">· sem WhatsApp, não vai</span>' : ' · ' + esc(x.num)) +
                        (x.feito ? ' <span class="ok">· ✓ mandado ' + esc(quando(x.feito)) + '</span>' : '') +
                        '<br><small class="ajuda">' + esc(x.empresa || "") + (x.oque ? ' · ' + esc(x.oque) : '') + '</small>' +
                        '<details><summary>ver a mensagem</summary><pre>' + esc(x.texto) + '</pre></details></li>';
                }).join("") + '</ul>';
            }).join("") + (J.total > pl.length ? '<p class="ajuda">… e mais ' + (J.total - pl.length) + '.</p>' : '') : '<p class="ajuda">Nada para mandar nos próximos 35 dias.</p>') + '</div>';
        var log = J.log || [];
        h += '<div class="cartao"><h2>📜 O que já saiu</h2>' + (J.falhas ? '<p class="erro">' + J.falhas + ' não foram depois de 3 tentativas. <button class="bt leve" type="button" data-acao="j-falhas">Tentar de novo</button></p>' : '') +
            (log.length ? '<table><tr><th>Quando</th><th>Para</th><th>O quê</th><th></th></tr>' + log.map(function (l) {
                return '<tr><td>' + esc(quando(l.em)) + '</td><td>' + esc(l.nome || "") + (l.teste ? ' <span class="selo">teste</span>' : '') + '</td><td>' + esc(NOMES_J[l.tipo] || l.tipo || "") + '</td><td>' +
                    (l.ok ? '<span class="ok">✓</span>' : '<span class="erro">✗ ' + esc(l.erro || "") + '</span>') + '</td></tr>';
            }).join("") + '</table>' : '<p class="ajuda">Nada ainda.</p>') + '</div>';
        h += '<div class="cartao"><h2>🔑 Chave do n8n</h2><p class="ajuda">' + (tem ? '<span class="ok">✅ A mesma chave do Bob serve para o H4.</span>' : '<span class="erro">Falta a chave: grave na aba 🎉 Bob.</span>') +
            ' O fluxo do H4 no n8n pede as mensagens com <b>?agente=jarvis</b> e manda pela conexão do número 31 98883-6857.</p></div>';
        app.innerHTML = h;
    }
    function gravar(corpo, ok) {
        return api(corpo).then(function (d) {
            if (d._status !== 200) { aviso(d.erro || "Erro " + d._status, true); return null; }
            if (ok) aviso(ok);
            return d;
        }).catch(function () { aviso("Sem internet. Tente de novo.", true); });
    }
    app.addEventListener("click", function (e) {
        var b = e.target.closest("[data-acao]");
        if (!b || !D) return;
        var a = b.getAttribute("data-acao");
        if (a === "aba") {
            ABA = b.getAttribute("data-aba");
            history.replaceState(null, "", location.pathname + location.search + (ABA === "jarvis" ? "#jarvis" : "#robos"));
            desenhar();
        } else if (a === "j-modo") {
            var jm = b.getAttribute("data-m"), corpoJ = { acao: "jarvis-config", modo: jm };
            if (jm === "ligado") {
                var conf = prompt("Ligar de verdade? As mensagens vão sair sozinhas para os CLIENTES pelo número 31 98883-6857.\n\nPara ligar, escreva LIGAR:");
                if (conf === null) return;
                corpoJ.confirmar = conf;
            }
            gravar(corpoJ, jm === "desligado" ? "H4 desligado ✓" : jm === "teste" ? "H4 no teste ✓" : "H4 ligado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "j-num") {
            gravar({ acao: "jarvis-config", numeroTeste: document.getElementById("rb-jnum").value }, "Número gravado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "j-cfg") {
            var jt = {}, jd = [];
            app.querySelectorAll("[data-jtipo]").forEach(function (x) { jt[x.getAttribute("data-jtipo")] = x.checked; });
            app.querySelectorAll("[data-jdia]").forEach(function (x) { if (x.checked) jd.push(+x.getAttribute("data-jdia")); });
            gravar({ acao: "jarvis-config", de: document.getElementById("rb-jde").value, ate: document.getElementById("rb-jate").value, dias: jd,
                porVez: +document.getElementById("rb-jvez").value, porDia: +document.getElementById("rb-jdia").value, tipos: jt }, "Gravado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "j-exemplo") {
            gravar({ acao: "jarvis-exemplo" }).then(function (d) { if (d) { aviso("📤 " + d.n + " exemplos vão para o seu número em até 10 minutos."); carregar(); } });
        } else if (a === "j-testar") {
            gravar({ acao: "jarvis-testar-de-novo" }, "Pronto: o teste recomeça ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "j-falhas") {
            gravar({ acao: "jarvis-tirar-falhas" }, "Vou tentar de novo ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "modo") {
            var m = b.getAttribute("data-m");
            if (m === "ligado" && !confirm("Ligar de verdade? As mensagens vão sair sozinhas para os convidados.")) return;
            gravar({ acao: "config", modo: m }, m === "desligado" ? "Desligado ✓" : m === "teste" ? "Modo teste ✓" : "Ligado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "av-montar") {
            gravar({ acao: "avulsa-montar" }).then(function (d) { if (d) { var r = d.resumo || {}; aviso("Contatos atualizados: " + r.total + " (" + (r.semTel || 0) + " sem telefone e " + (r.repetidos || 0) + " repetidos ficaram de fora)."); carregar(); } });
        } else if (a === "av-tirar") {
            gravar({ acao: "avulsa-tirar", k: b.getAttribute("data-k"), tirar: b.getAttribute("data-t") === "1" }).then(function (d) { if (d) carregar(); });
        } else if (a === "av-textos") {
            var tx = []; app.querySelectorAll("[data-avtx]").forEach(function (x) { tx[+x.getAttribute("data-avtx")] = x.value; });
            gravar({ acao: "avulsa-textos", textos: tx }, "Mensagens gravadas ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "av-liberar") {
            if (!confirm("Iniciar os disparos de Natal pelo Bob? Começam a sair às " + quando(D.avulsa.inicio) + " para " + D.avulsa.itens.filter(function (x) { return !x.tirado; }).length + " contatos.")) return;
            gravar({ acao: "avulsa-liberar", liberar: true, confirmar: true }, "Disparos iniciados ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "av-pausar") {
            gravar({ acao: "avulsa-liberar", liberar: false }, "Pausada ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "salvar-num") {
            gravar({ acao: "config", numeroTeste: document.getElementById("rb-num").value }, "Número gravado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "salvar-cfg") {
            var tipos = {};
            app.querySelectorAll("[data-tipo]").forEach(function (x) { tipos[x.getAttribute("data-tipo")] = x.checked; });
            gravar({ acao: "config", de: document.getElementById("rb-de").value, ate: document.getElementById("rb-ate").value,
                porVez: +document.getElementById("rb-vez").value, tipos: tipos }, "Gravado ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "gravar-chave") {
            var v = document.getElementById("rb-ch").value.trim();
            if (!v) return aviso("Cole a chave no campo.", true);
            gravar({ acao: "chave", chave: v }, "Chave gravada ✓").then(function (d) { if (d) { CHAVE_NOVA = ""; carregar(); } });
        } else if (a === "nova-chave") {
            if (D.temChave && !confirm("Trocar a chave? O n8n para de funcionar até receber a nova.")) return;
            gravar({ acao: "chave" }, "Chave criada ✓").then(function (d) { if (d && d.chave) { CHAVE_NOVA = d.chave; carregar(); } });
        } else if (a === "ver-chave") {
            fetch("/api/admin/zap?chave=1", { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); })
                .then(function (d) { CHAVE_NOVA = d.chave || ""; desenhar(); });
        } else if (a === "copiar") {
            (navigator.clipboard ? navigator.clipboard.writeText(CHAVE_NOVA) : Promise.reject()).then(function () { aviso("Copiada ✓"); }, function () { aviso("Segure o dedo na chave para copiar.", true); });
        } else if (a === "exemplo") {
            gravar({ acao: "exemplo" }).then(function (d) { if (d) { aviso("📤 " + d.n + " exemplo(s) de " + d.titulo + " vão para o seu número em até 10 minutos."); carregar(); } });
        } else if (a === "testar-de-novo") {
            gravar({ acao: "testar-de-novo" }, "Pronto: o teste recomeça ✓").then(function (d) { if (d) carregar(); });
        } else if (a === "tirar-falhas") {
            gravar({ acao: "tirar-falhas" }, "Vou tentar de novo ✓").then(function (d) { if (d) carregar(); });
        }
    });
    /* Chamado pela Central quando abre o painel 🤖 Robôs (aba "jarvis" = 💼 H4; qualquer outra = 🎉 Bob) */
    window.__robosIniciar = function (aba) {
        if (aba) ABA = aba === "jarvis" ? "jarvis" : "sexta";
        if (!D) carregar(); else desenhar();
    };
})();
