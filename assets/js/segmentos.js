/* =========================================================
   📋 SEGMENTOS DO SITE — cada um tem a sua agenda e as suas tarefas
   (Farley, 21/dez/2026: "toda vez que fizer um segmento novo, já coloca tarefa e agenda").

   As tarefas e a agenda de cada segmento são a MESMA agenda principal (/agenda/),
   aberta em /agenda/?seg=<id> mostrando só o que é daquele segmento. Por isso:
     - o que muda num lado muda no outro (é o mesmo dado, no KV agenda:dados);
     - dá para fazer as mesmas alterações nos dois lugares (é a mesma página).

   O que é de um segmento:
     - tarefas do grupo dele (ou que "também aparecem" nele), as da subcategoria com o nome dele
       (ex.: 🏠 Casa › Piscina) e as que têm 💰 com a área dele;
     - na agenda, também o que vem das páginas dele (fontes: evento, atendimento, piscina, assinatura, sports, financeiro).

   SEGMENTO NOVO: acrescente uma linha aqui. Ele já nasce com agenda e tarefas:
     o grupo é criado sozinho na primeira vez que abrir /agenda/?seg=<id>, e a página do segmento
     (a que tem <body data-pagina="..."> igual a uma das "paginas") ganha os botões ✅ Tarefas e 📅 Agenda.
       id      = endereço (/agenda/?seg=id) e id do grupo das tarefas
       nome    = nome do grupo (se já existir um grupo com esse nome, usa ele)
       titulo  = como aparece no botão e no topo
       paginas = data-pagina das páginas do segmento
       fontes  = o que vem de outras páginas para a agenda dele
       areas   = área do 💰 Financeiro da tarefa
       admin   = true: só o administrador vê
       dinheiro = true: toda tarefa com 💰 valor também é do segmento (Financeiro)
       vende   = true: vende peças/serviços → botão 🧾 Nota (emissores oficiais, /nota/)
       volta   = página do segmento (botão ← Voltar)
   ========================================================= */
window.SEGMENTOS = [
    { id: "informatica", vende: true, nome: "Informática", titulo: "Azul Marinho Informática", icone: "💻", cor: "#0F1F47", paginas: ["informatica", "atendimentos", "clientes"], fontes: ["atendimento"], areas: ["informatica"], volta: "/informatica/" },
    { id: "eventos", nome: "Eventos", titulo: "Eventos", icone: "🎉", cor: "#DB2777", paginas: ["eventos"], fontes: ["evento"], areas: ["eventos"], volta: "/eventos/" },
    { id: "sports", vende: true, nome: "Sports", titulo: "Azul Marinho Sports", icone: "👕", cor: "#EA580C", paginas: ["sports"], fontes: ["sports"], areas: ["camisas"], volta: "/sports/" },
    { id: "piscina", nome: "Piscina", titulo: "Piscina", icone: "🌊", cor: "#0891B2", paginas: ["piscina"], fontes: ["piscina"], areas: ["piscinas"], volta: "/piscina/" },
    { id: "assinaturas", nome: "Assinaturas", titulo: "Azul Marinho Assinaturas", icone: "📺", cor: "#0F766E", paginas: ["assinaturas"], fontes: ["assinatura"], areas: ["assinaturas"], admin: true, volta: "/assinaturas/" },
    { id: "financeiro", nome: "Financeiro", titulo: "Financeiro", icone: "💰", cor: "#16A34A", paginas: ["financeiro"], fontes: ["financeiro"], areas: [], dinheiro: true, admin: true, volta: "/financeiro/" },
    /* ⚡ Azul Marinho Volt = Elétrica e Automação (22/dez/2026). Continua com o id "automacao" para não perder o grupo de tarefas que já existia;
       a 🤖 Automação da casa (/automacao/, só o administrador) é uma parte dele. */
    { id: "automacao", vende: true, nome: "Automação", titulo: "Azul Marinho Volt", icone: "⚡", cor: "#CA8A04", paginas: ["eletrica", "automacao"], fontes: ["atendimento"], areas: ["eletrica"], volta: "/eletrica/" },
    /* 🏠 Casa (22/dez/2026): o que é da casa do Farley (não de clientes). Usa o grupo 🏠 Casa que já existia (id "casa"). */
    { id: "casa", nome: "Casa", titulo: "Casa", icone: "🏠", cor: "#16A34A", paginas: ["casa"], fontes: ["piscina"], areas: [], admin: true, volta: "/casa/" },
    /* 🛡️ Azul Marinho Vigia = Segurança e Câmeras (22/dez/2026) */
    { id: "seguranca", vende: true, nome: "Segurança", titulo: "Azul Marinho Vigia", icone: "🛡️", cor: "#7C3AED", paginas: ["seguranca"], fontes: ["atendimento"], areas: ["seguranca"], volta: "/seguranca/" }
];

/* 🚦 Status das tarefas de atendimento/serviço (Farley, 22/dez/2026). A MESMA lista está em lib/agenda.js (STATUS): mude nos dois. Status novos: tela 🚦 Status da agenda (sem mexer no código).
   Trocar o status na tarefa conclui ela e cria outra igual com o status novo (Finalizado só conclui). */
window.STATUS = [
    { id: "orc", n: "Orçamento", i: "📝" },
    { id: "atend", n: "Em atendimento", i: "🛠️" },
    { id: "peca", n: "Aguardando peça/compra", i: "📦" },
    { id: "cliente", n: "Aguardando o cliente", i: "⏳" },
    { id: "entregue", n: "Entregue", i: "📤" },
    { id: "nota", n: "Emitir nota fiscal", i: "🧾" },
    { id: "pagto", n: "Aguardando pagamento", i: "💵" },
    { id: "fim", n: "Finalizado", i: "🏁", fim: true }
];
/* Os status cadastrados na tela 🚦 Status da agenda (agenda:config.status) chegam pelo /api/agenda e ficam guardados no aparelho */
try { var stGuard = JSON.parse(localStorage.getItem("am:status") || "null"); if (Array.isArray(stGuard) && stGuard.length) window.STATUS = stGuard; } catch (eSt) {}

/* 🔐 Partes só da equipe de cada segmento (Farley, 22/dez/2026: "quando eu fizer login na Azul Marinho, no eventos, no esportes,
   em qualquer lugar, acessar as partes que só eu tenho acesso ou a Nayane tem acesso").
   [endereço, ícone, nome, só o administrador?]. Aparecem no botão 🔐 flutuante, ao lado de ✅ Tarefas e 📅 Agenda. */
window.SEG_RESTRITO = {
    /* 👥 Clientes de cada segmento (Farley, 24/dez/2026): /clientes/?seg=<id> mostra só os clientes daquele segmento.
       Eventos não têm clientes, têm convidados (ficam no painel do organizador). */
    informatica: [["/atendimentos/", "💻", "Atendimentos"], ["/clientes/?seg=informatica", "👥", "Clientes da Informática", true], ["/atendimentos/#casa", "🏡", "Minha casa (redes)", true]],
    /* 🎫 Atendimentos do Volt e do Vigia = a mesma tela da Informática (24/dez/2026), cada um com os seus dados; 🏡 Minha casa é a última guia */
    seguranca: [["/atendimentos/?emp=vigia", "🛡️", "Atendimentos do Vigia"], ["/clientes/?seg=seguranca", "👥", "Clientes do Vigia", true], ["/atendimentos/?emp=vigia#casa", "🏡", "Minha casa (Vigia)", true]],
    eventos: [["/admin/", "🎉", "Área do organizador"], ["/admin/#padrao", "🗓️", "Padronização do evento", true], ["/admin/tempos/", "⏱️", "Tempo das tarefas"], ["/whatsapp/#robos", "🤖", "Robôs do WhatsApp (Bob)", true]],
    sports: [["/loja/", "👕", "Gestão da loja", true], ["/clientes/?seg=sports", "👥", "Clientes da Sports", true], ["/sports/admin/", "🛒", "Painel completo da loja"]],
    assinaturas: [["/clientes/?seg=assinaturas", "👥", "Clientes das Assinaturas", true], ["/assinaturas/#pessoas", "👥", "Pessoas", true], ["/assinaturas/#falta", "⚠️", "Falta pagar", true],
        ["/assinaturas/#acessos", "🔑", "Acessos (logins)", true], ["/assinaturas/#caixa", "📊", "Caixa das assinaturas", true]],
    piscina: [["/casa/", "🏠", "Casa", true]],
    financeiro: [["/financeiro/#lanc", "💳", "Lançamentos"], ["/financeiro/#contas", "🏦", "Contas"], ["/financeiro/#empresas", "🏢", "Empresas"], ["/financeiro/#metas", "🎯", "Metas"],
        ["/financeiro/bancos.html", "🏦", "Bancos"], ["/financeiro/#emprest", "💸", "Empréstimos"]],
    automacao: [["/atendimentos/?emp=volt", "⚡", "Atendimentos do Volt"], ["/clientes/?seg=automacao", "👥", "Clientes do Volt", true], ["/atendimentos/?emp=volt#casa", "🤖", "Automação da casa", true]],
    /* 🏠 Casa, na ordem pedida pelo Farley (25/dez/2026): Redes, Volt, Automação, Vigia, Piscina (o 💰 Financeiro fica no topo do menu) */
    casa: [["/atendimentos/#casa", "🌐", "Redes da casa", true], ["/atendimentos/?emp=volt#casa", "⚡", "Volt (minha casa)", true], ["/automacao/", "🤖", "Automação da casa", true], ["/atendimentos/?emp=vigia#casa", "🛡️", "Vigia (minha casa)", true], ["/piscina/", "🌊", "Piscina", true]]
};
/* Atalhos que valem em qualquer página (os só-admin não aparecem para o operador) */
window.SEG_GERAL = [
    ["/agenda/", "📋", "Rotina"],
    ["/financeiro/", "💰", "Financeiro", true],
    ["/assinaturas/", "📺", "Assinaturas", true],
    ["/casa/", "🏠", "Casa", true]
];

/* 🗺️ Rotas do dia (24/dez/2026): a parte de rotas de cada empresa (/rotas/?seg=<id>) e a geral (/rotas/), na 🔐 Área da equipe */
[["informatica", "Rotas da Informática"], ["seguranca", "Rotas do Vigia"], ["automacao", "Rotas do Volt"], ["sports", "Rotas da Sports"], ["eventos", "Rotas dos eventos"]].forEach(function (x) {
    (window.SEG_RESTRITO[x[0]] = window.SEG_RESTRITO[x[0]] || []).push(["/rotas/?seg=" + x[0], "🗺️", x[1]]);
});
window.SEG_GERAL.splice(1, 0, ["/rotas/", "🗺️", "Rotas do dia"]);

/* 💬 Central do WhatsApp (24/dez/2026, só o administrador): pedidos da IA, serviços e preços, taxas e ajustes; de cada empresa (/whatsapp/?seg=<id>) e de todas (/whatsapp/) */
[["informatica", "WhatsApp da Informática"], ["seguranca", "WhatsApp do Vigia"], ["automacao", "WhatsApp do Volt"], ["sports", "WhatsApp da Sports"], ["assinaturas", "WhatsApp das Assinaturas"]].forEach(function (x) {
    (window.SEG_RESTRITO[x[0]] = window.SEG_RESTRITO[x[0]] || []).push(["/whatsapp/?seg=" + x[0], "💬", x[1], true]);
});
window.SEG_GERAL.splice(2, 0, ["/whatsapp/", "💬", "WhatsApp (conversas e robôs)", true]);
/* 🛒 Vendas de cada empresa (28/dez/2026): tarefas do grupo 🛒 Vendas ligadas a ela (/agenda/?seg=<id>&vendas=1), com 🛒 Nova venda */
[["informatica", "Vendas da Informática"], ["seguranca", "Vendas do Vigia"], ["automacao", "Vendas do Volt"], ["sports", "Vendas da Sports"], ["eventos", "Vendas dos Eventos"], ["assinaturas", "Vendas das Assinaturas"]].forEach(function (x) {
    (window.SEG_RESTRITO[x[0]] = window.SEG_RESTRITO[x[0]] || []).push(["/agenda/?seg=" + x[0] + "&vendas=1#tarefas", "🛒", x[1], true]);
});
/* 👥 Pessoas (02/jan/2027, só o administrador): clientes, convidados, assinantes e os grupos dele num cadastro só */
window.SEG_GERAL.splice(3, 0, ["/pessoas/", "👥", "Pessoas", true]);
/* 📣 Campanhas do WhatsApp (25/dez/2026, só o administrador): criar, escolher ou importar contatos, mídia e disparo manual */
window.SEG_GERAL.splice(3, 0, ["/whatsapp/campanhas/", "📣", "Campanhas do WhatsApp", true]);
/* 🔑 Acessos (28/dez/2026, só o administrador): endereços, usuários e o guia de cada serviço, para todas as empresas */
window.SEG_GERAL.push(["/acessos/", "🔑", "Acessos", true]);

/* ⛪ Igreja (25/dez/2026, só o administrador por enquanto): liturgia do dia, terço e orações, catecismo e canais */
window.SEG_GERAL.push(["/igreja/", "⛪", "Igreja", true]);

/* 🔔 Avisos no celular (25/dez/2026, só o administrador): ligar e desligar cada tipo de aviso do app ntfy e testar */
window.SEG_GERAL.push(["/avisos/", "🔔", "Avisos no celular", true]);

/* Botões flutuantes (canto de baixo, à esquerda), só para quem entrou (o login do 🔑 Entrar vale para o site todo):
     ✅ Tarefas e 📅 Agenda do segmento (nas páginas de segmento) e 🔐 (em todas as páginas do portal),
     que abre as partes só da equipe daquela página, os atalhos de sempre e Sair.
   Quem não entrou não vê nada aqui (entra pelo 🔑 Entrar do menu). */
(function () {
    var el = document.currentScript, pag = (el && el.getAttribute("data-seg")) || (document.body && document.body.getAttribute("data-pagina")) || "";
    if (!window.fetch || /^(informatica|eventos|piscina|sports)\./.test(location.hostname)) return;
    if (pag === "agenda" || pag === "entrar") return;   // a própria Rotina e a tela de entrar já são a área da equipe
    var s = window.SEGMENTOS.filter(function (x) { return x.paginas.indexOf(pag) >= 0; })[0];
    fetch("/api/admin/eu", { credentials: "same-origin", cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
            if (!d || !d.logado || document.getElementById("seg-agenda")) return;
            var op = d.papel === "operador", cor = (s && s.cor) || "#0F1F47";
            /* 👥 Clientes no topo da loja (/sports/), igual ao botão das outras empresas (Farley, 24/dez/2026); só o administrador vê */
            var cta = pag === "sports" && !op && document.querySelector(".hero__cta");
            if (cta && !document.getElementById("seg-cli-sports")) {
                var ac = document.createElement("a");
                ac.id = "seg-cli-sports"; ac.className = "btn btn--ghost"; ac.href = "/clientes/?seg=sports";
                ac.title = "Clientes da Sports: histórico, pendências e pagamentos"; ac.textContent = "👥 Clientes";
                cta.appendChild(ac);
            }
            var box = document.createElement("div");
            box.id = "seg-agenda";
            box.style.cssText = "position:fixed;left:16px;bottom:20px;z-index:61;display:flex;gap:8px;align-items:flex-end";
            /* Celular: com 3 ou mais botões, as pílulas mostram só o ícone (para caber ao lado do WhatsApp) */
            if (!document.getElementById("css-seg-agenda")) {
                var cs = document.createElement("style"); cs.id = "css-seg-agenda";
                cs.textContent = "@media (max-width:560px){#seg-agenda>a{padding:0!important;width:44px;height:44px;justify-content:center;font-size:19px!important}#seg-agenda>a span{display:none}}";
                document.head.appendChild(cs);
            }
            var pilula = "display:flex;align-items:center;gap:6px;padding:10px 14px;border-radius:999px;border:0;cursor:pointer;" +
                "background:" + cor + ";color:#fff;font:600 14px/1.2 system-ui,-apple-system,Segoe UI,sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.25)";
            /* Dois botões: ✅ Tarefas e 📅 Agenda do segmento (Farley, 21/dez/2026: "são coisas diferentes") */
            /* 🧾 Notas fiscais (Farley, 24/dez/2026: nome "Notas fiscais" no lugar de "Nota"): quem vende peças e serviços (vende: true) tem o atalho para os emissores oficiais (/nota/) */
            if (s && !(s.admin && op)) [["tarefas", "✅", "Tarefas"], ["agenda", "📅", "Agenda"]].concat(s.vende ? [["nota", "🧾", "Notas fiscais"]] : []).forEach(function (b) {
                var a = document.createElement("a");
                a.href = b[0] === "nota" ? "/nota/" : "/agenda/?seg=" + s.id + "#" + b[0];
                a.title = b[0] === "nota" ? "Emitir nota fiscal (emissores oficiais)" : b[2] + " de " + s.titulo + " (as mesmas da Rotina)";
                a.setAttribute("aria-label", b[2] + " de " + s.titulo);
                a.innerHTML = b[1] + " <span>" + b[2] + "</span>";
                a.style.cssText = pilula;
                box.appendChild(a);
            });

            /* 🔐 Área da equipe: botão redondo que abre a lista */
            var aqui = location.pathname + location.hash, aquiQ = location.pathname + location.search;
            function pode(x) { return !(x[3] && op) && x[0] !== location.pathname && x[0] !== aqui && x[0] !== aquiQ; }
            var desta = ((s && window.SEG_RESTRITO[s.id]) || []).filter(pode);
            var vistos = {};
            desta.forEach(function (x) { vistos[x[0]] = 1; });
            /* 👤 Topo do menu, ao lado do nome (Farley, 25/dez/2026: "tudo que o Farley consegue administrar"): 5 botões
               ✅ Tarefas, 📅 Agenda, 💰 Financeiro, 🗺️ Rotas do dia e 💬 Central do WhatsApp. Eles saem dos Atalhos; 📺 Assinaturas sai dos Atalhos (já está no menu do site). */
            var base = s && !(s.admin && op) ? "/agenda/?seg=" + s.id : "/agenda/";
            var topo = [[base + "#tarefas", "✅", "Tarefas"], [base + "#agenda", "📅", "Agenda"], ["/financeiro/", "💰", "Financeiro", true], ["/rotas/", "🗺️", "Rotas do dia"], ["/whatsapp/", "💬", "WhatsApp (conversas e robôs)", true]]
                .filter(function (x) { return !(x[3] && op); });
            var noTopo = { "/financeiro/": 1, "/rotas/": 1, "/whatsapp/": 1, "/assinaturas/": 1 };
            desta = desta.filter(function (x) { return !noTopo[x[0]]; });
            var geral = window.SEG_GERAL.filter(function (x) { return pode(x) && !vistos[x[0]] && !noTopo[x[0]]; });
            function bloco(x) {
                return '<a href="' + x[0] + '" title="' + esc(x[2]) + '" style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 2px;border-radius:10px;color:#0F1F47;text-decoration:none;font-weight:600;font-size:11.5px;line-height:1.15;text-align:center;background:#F1F5F9">' +
                    '<span style="font-size:20px">' + x[1] + '</span>' + esc(x[2]) + '</a>';
            }
            function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
            function link(x) {
                return '<a href="' + x[0] + '" style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;color:#0F1F47;text-decoration:none;font-weight:600">' +
                    '<span style="font-size:18px;width:22px;text-align:center">' + x[1] + '</span>' + esc(x[2]) + '</a>';
            }
            var wrap = document.createElement("div");
            wrap.style.cssText = "position:relative";
            var bt = document.createElement("button");
            bt.type = "button";
            bt.id = "seg-restrito";
            bt.title = "Área da equipe (só quem entrou)";
            bt.setAttribute("aria-label", "Área da equipe");
            bt.setAttribute("aria-expanded", "false");
            bt.textContent = "🔐";
            bt.style.cssText = pilula + ";justify-content:center;width:44px;height:44px;padding:0;font-size:19px";
            var menu = document.createElement("div");
            menu.id = "seg-restrito-menu";
            menu.hidden = true;
            menu.style.cssText = "position:absolute;left:0;bottom:54px;min-width:min(320px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:70vh;overflow:auto;background:#fff;border-radius:14px;" +
                "box-shadow:0 10px 30px rgba(15,31,71,.3);padding:8px;font:15px/1.3 system-ui,-apple-system,Segoe UI,sans-serif";
            var tit = "font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.04em;padding:8px 12px 4px";
            menu.innerHTML =
                '<div style="' + tit + ';text-transform:none;letter-spacing:0;font-size:13px;color:#0F1F47">👤 ' + esc(d.nome || "Você") + (op ? " · operador" : "") + '</div>' +
                '<div style="display:grid;grid-template-columns:repeat(' + topo.length + ',1fr);gap:4px;padding:2px 4px 6px">' + topo.map(bloco).join("") + '</div>' +
                (desta.length ? '<div style="' + tit + '">' + esc(s.titulo) + '</div>' + desta.map(link).join("") : "") +
                (geral.length ? '<div style="' + tit + '">Atalhos</div>' + geral.map(link).join("") : "") +
                '<div style="border-top:1px solid #e2e8f0;margin:6px 0 0;padding-top:6px">' + link(["/entrar/", "👤", "Minha conta"]) +
                '<button type="button" id="seg-sair" style="display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:0;background:none;border-radius:10px;color:#B91C1C;font:600 15px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;cursor:pointer;text-align:left">' +
                '<span style="font-size:18px;width:22px;text-align:center">🚪</span>Sair deste aparelho</button></div>';
            function abrir(v) { menu.hidden = !v; bt.setAttribute("aria-expanded", v ? "true" : "false"); }
            bt.addEventListener("click", function (e) { e.stopPropagation(); abrir(menu.hidden); });
            document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) abrir(false); });
            document.addEventListener("keydown", function (e) { if (e.key === "Escape") abrir(false); });
            menu.querySelector("#seg-sair").addEventListener("click", function () {
                if (!confirm("Sair deste aparelho? Para voltar, é só entrar de novo pelo 🔑 Entrar.")) return;
                fetch("/api/admin/sair", { method: "POST", credentials: "same-origin" }).then(function () { location.reload(); }, function () { location.reload(); });
            });
            wrap.appendChild(menu);
            wrap.appendChild(bt);
            box.appendChild(wrap);
            document.body.appendChild(box);
        })
        .catch(function () {});
})();
