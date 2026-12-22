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
       vende   = true: vende peças/serviços → botão 🧾 Nota (emissores oficiais, /nota/)
       volta   = página do segmento (botão ← Voltar)
   ========================================================= */
window.SEGMENTOS = [
    { id: "informatica", vende: true, nome: "Informática", titulo: "Azul Marinho Informática", icone: "💻", cor: "#0F1F47", paginas: ["informatica", "atendimentos", "clientes"], fontes: ["atendimento"], areas: ["informatica"], volta: "/informatica/" },
    { id: "eventos", nome: "Eventos", titulo: "Eventos", icone: "🎉", cor: "#DB2777", paginas: ["eventos"], fontes: ["evento"], areas: ["eventos"], volta: "/eventos/" },
    { id: "sports", vende: true, nome: "Sports", titulo: "Azul Marinho Sports", icone: "👕", cor: "#EA580C", paginas: ["sports"], fontes: ["sports"], areas: ["camisas"], volta: "/sports/" },
    { id: "piscina", nome: "Piscina", titulo: "Piscina", icone: "🌊", cor: "#0891B2", paginas: ["piscina"], fontes: ["piscina"], areas: ["piscinas"], volta: "/piscina/" },
    { id: "assinaturas", nome: "Assinaturas", titulo: "Azul Marinho Assinaturas", icone: "📺", cor: "#0F766E", paginas: ["assinaturas"], fontes: ["assinatura"], areas: ["assinaturas"], admin: true, volta: "/assinaturas/" },
    { id: "financeiro", nome: "Financeiro", titulo: "Financeiro", icone: "💰", cor: "#16A34A", paginas: ["financeiro"], fontes: ["financeiro"], areas: [], admin: true, volta: "/financeiro/" },
    /* ⚡ Azul Marinho Volt = Elétrica e Automação (22/dez/2026). Continua com o id "automacao" para não perder o grupo de tarefas que já existia;
       a 🤖 Automação da casa (/automacao/, só o administrador) é uma parte dele. */
    { id: "automacao", vende: true, nome: "Automação", titulo: "Azul Marinho Volt", icone: "⚡", cor: "#CA8A04", paginas: ["eletrica", "automacao"], fontes: [], areas: ["eletrica"], volta: "/eletrica/" },
    /* 🏠 Casa (22/dez/2026): o que é da casa do Farley (não de clientes). Usa o grupo 🏠 Casa que já existia (id "casa"). */
    { id: "casa", nome: "Casa", titulo: "Casa", icone: "🏠", cor: "#16A34A", paginas: ["casa"], fontes: ["piscina"], areas: [], admin: true, volta: "/casa/" },
    /* 🛡️ Azul Marinho Vigia = Segurança e Câmeras (22/dez/2026) */
    { id: "seguranca", vende: true, nome: "Segurança", titulo: "Azul Marinho Vigia", icone: "🛡️", cor: "#7C3AED", paginas: ["seguranca"], fontes: [], areas: ["seguranca"], volta: "/seguranca/" }
];

/* 🚦 Status das tarefas de atendimento/serviço (Farley, 22/dez/2026). A MESMA lista está em lib/agenda.js (STATUS): mude nos dois.
   Trocar o status na tarefa conclui ela e cria outra igual com o status novo (Finalizado só conclui). */
window.STATUS = [
    { id: "orc", n: "Orçamento", i: "📝" },
    { id: "atend", n: "Em atendimento", i: "🛠️" },
    { id: "peca", n: "Aguardando peça/compra", i: "📦" },
    { id: "cliente", n: "Aguardando o cliente", i: "⏳" },
    { id: "entregue", n: "Entregue", i: "📤" },
    { id: "pagto", n: "Aguardando pagamento", i: "💵" },
    { id: "fim", n: "Finalizado", i: "🏁", fim: true }
];

/* Botões "✅ Tarefas" e "📅 Agenda" na página de cada segmento (só para quem entrou; os só-admin, só para o Farley) */
(function () {
    var el = document.currentScript, pag = (el && el.getAttribute("data-seg")) || (document.body && document.body.getAttribute("data-pagina")) || "";
    var s = window.SEGMENTOS.filter(function (x) { return x.paginas.indexOf(pag) >= 0; })[0];
    if (!s || !window.fetch || /^(informatica|eventos|piscina|sports)\./.test(location.hostname)) return;
    fetch("/api/admin/eu", { credentials: "same-origin", cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
            if (!d || !d.logado || (s.admin && d.papel === "operador") || document.getElementById("seg-agenda")) return;
            /* Dois botões: ✅ Tarefas e 📅 Agenda do segmento (Farley, 21/dez/2026: "são coisas diferentes") */
            var box = document.createElement("div");
            box.id = "seg-agenda";
            box.style.cssText = "position:fixed;left:16px;bottom:20px;z-index:61;display:flex;gap:8px";
            /* 🧾 Nota: quem vende peças e serviços (vende: true) tem o atalho para os emissores oficiais (/nota/) */
            [["tarefas", "✅", "Tarefas"], ["agenda", "📅", "Agenda"]].concat(s.vende ? [["nota", "🧾", "Nota"]] : []).forEach(function (b) {
                var a = document.createElement("a");
                a.href = b[0] === "nota" ? "/nota/" : "/agenda/?seg=" + s.id + "#" + b[0];
                a.title = b[0] === "nota" ? "Emitir nota fiscal (emissores oficiais)" : b[2] + " de " + s.titulo + " (as mesmas da Rotina)";
                a.setAttribute("aria-label", b[2] + " de " + s.titulo);
                a.innerHTML = b[1] + " <span>" + b[2] + "</span>";
                a.style.cssText = "display:flex;align-items:center;gap:6px;padding:10px 14px;border-radius:999px;" +
                    "background:" + s.cor + ";color:#fff;font:600 14px/1.2 system-ui,-apple-system,Segoe UI,sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.25)";
                box.appendChild(a);
            });
            document.body.appendChild(box);
        })
        .catch(function () {});
})();
