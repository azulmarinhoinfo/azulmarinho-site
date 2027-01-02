/* =========================================================
   Endereços próprios das páginas, sem o menu do portal (assets/js/site.js):
     informatica.azulmarinhoinfo.com.br → /informatica/
     eventos.azulmarinhoinfo.com.br     → /eventos/
     piscina.azulmarinhoinfo.com.br     → /piscina/
   O endereço continua o mesmo na barra; por baixo, o Cloudflare entrega
   a página. Os links internos (/eventos/evento?id=...) funcionam no
   mesmo endereço. Qualquer outro endereço segue normal.

   A Piscina (/piscina/ e piscina.azulmarinhoinfo.com.br) é particular:
   página, fotos e scripts só abrem com a senha do painel (ADMIN_SENHA,
   a mesma do /admin/). Sem login, aparece a tela de senha.
   Fica aberto só o passo a passo (/piscina/passo-a-passo/) e as fotos
   dele: as da válvula e os recortes do equipamento (fotos/r-*.jpg).

   A Manutenção da casa (/manutencao/) virou tarefas em 17/dez/2026: o endereço leva para /agenda/ (grupo Casa).
   Os Atendimentos da Informática (/atendimentos/) também (admin e operador).
   📋 Tarefas e agenda (/agenda/) também (admin e operador).
   🧾 Notas fiscais (/nota/) também (admin e operador).
   Minhas assinaturas (/assinaturas/), o 💰 Financeiro (/financeiro/), a 🤖 Automação (/automacao/), os 🔑 Acessos (/acessos/), os 👥 Clientes (/clientes/), as 👥 Pessoas (/pessoas/), a 👕 Gestão da Sports (/loja/), a 🏠 Casa (/casa/) e a ⛪ Igreja (/igreja/) só abrem para o ADMINISTRADOR (Farley).
   A página do cliente (/cliente/#código) é aberta: ela só mostra algo se o Farley ligou o acesso daquele cliente.
   ========================================================= */

import { conferirAcesso } from "../lib/acesso.js";
import { paginaSenha } from "../lib/piscina-trava.js";
import { talvezGas } from "../lib/gasolina.js";

/* ⛽ Gasolina da ANP toda semana, sem precisar abrir as Taxas (24/dez/2026): no máximo 1 olhada por hora em cada
   instância, em qualquer acesso; a busca roda depois da resposta (waitUntil) e não atrasa nada. */
var olhouGas = 0;

async function rotear(context) {
    var url = new URL(context.request.url);
    var m = url.hostname.match(/^(informatica|eventos|piscina)\./);
    var raiz = url.pathname === "/" || url.pathname === "/index.html";
    var caminho = url.pathname;
    try { caminho = decodeURIComponent(caminho); } catch (e) {}
    caminho = caminho.toLowerCase().replace(/\/{2,}/g, "/");
    var aberto = /^\/piscina\/(passo-a-passo(\/(index\.html)?)?|valvula-[a-z0-9-]+\.jpg|fotos\/r-[a-z0-9-]+\.jpg)$/.test(caminho);
    if (!aberto && (caminho === "/piscina" || caminho.indexOf("/piscina/") === 0 || (m && m[1] === "piscina" && raiz))) {
        var acesso = await conferirAcesso(context.request, context.env);
        if (acesso.erro) return paginaSenha(acesso.codigo === "sem-login");
    }
    /* 🔐 ponte-nfse/ é o programa da VPS (certificado A1, 29/dez/2026): não é página do site */
    if (caminho === "/ponte-nfse" || caminho.indexOf("/ponte-nfse/") === 0) return new Response("Não encontrado", { status: 404 });
    /* 🔧 A Manutenção da casa virou tarefas (17/dez/2026): o endereço antigo abre o grupo 🏠 Casa */
    if (caminho === "/manutencao" || caminho.indexOf("/manutencao/") === 0) {
        return Response.redirect(new URL("/agenda/?grupo=casa#tarefas", url).toString(), 302);
    }
    if (caminho === "/atendimentos" || caminho.indexOf("/atendimentos/") === 0) {
        var acessoT = await conferirAcesso(context.request, context.env);
        if (acessoT.erro) return paginaSenha(acessoT.codigo === "sem-login", { titulo: "Atendimentos da Informática", icone: "💻", aberto: "" });
    }
    /* 🗺️ Rotas do dia: endereços de clientes, só para quem entrou */
    if (caminho === "/rotas" || caminho.indexOf("/rotas/") === 0) {
        var acessoR = await conferirAcesso(context.request, context.env);
        if (acessoR.erro) return paginaSenha(acessoR.codigo === "sem-login", { titulo: "Rotas do dia", icone: "🗺️", aberto: "" });
    }
    if (caminho === "/agenda" || caminho.indexOf("/agenda/") === 0) {
        var acessoG = await conferirAcesso(context.request, context.env);
        if (acessoG.erro) return paginaSenha(acessoG.codigo === "sem-login", { titulo: "Tarefas e agenda", icone: "📋", aberto: "" });
    }
    /* 🧾 Notas fiscais (Farley, 24/dez/2026: "fecha ela também, no futuro vai ter mais coisa aí"): só quem entrou (admin e operador), como a Agenda */
    if (caminho === "/nota" || caminho.indexOf("/nota/") === 0) {
        var acessoN = await conferirAcesso(context.request, context.env);
        if (acessoN.erro) return paginaSenha(acessoN.codigo === "sem-login", { titulo: "Notas fiscais", icone: "🧾", aberto: "" });
    }
    if (caminho === "/assinaturas" || caminho.indexOf("/assinaturas/") === 0) {
        var acessoA = await conferirAcesso(context.request, context.env);
        if (acessoA.erro) return paginaSenha(acessoA.codigo === "sem-login", { titulo: "Minhas assinaturas", icone: "📺", aberto: "" });
        if (acessoA.papel === "operador") return paginaSenha(false, { titulo: "Minhas assinaturas", icone: "📺", aberto: "", soAdmin: true });
    }
    if (caminho === "/financeiro" || caminho.indexOf("/financeiro/") === 0) {
        var acessoF = await conferirAcesso(context.request, context.env);
        if (acessoF.erro) return paginaSenha(acessoF.codigo === "sem-login", { titulo: "Financeiro", icone: "💰", aberto: "" });
        if (acessoF.papel === "operador") return paginaSenha(false, { titulo: "Financeiro", icone: "💰", aberto: "", soAdmin: true });
    }
    /* 🏠 Casa (piscina e automação da casa): só o administrador, como a Automação */
    if (caminho === "/casa" || caminho.indexOf("/casa/") === 0) {
        var acessoCasa = await conferirAcesso(context.request, context.env);
        if (acessoCasa.erro) return paginaSenha(acessoCasa.codigo === "sem-login", { titulo: "Casa", icone: "🏠", aberto: "" });
        if (acessoCasa.papel === "operador") return paginaSenha(false, { titulo: "Casa", icone: "🏠", aberto: "", soAdmin: true });
    }
    /* ⛪ Igreja (25/dez/2026): só o administrador por enquanto ("só para mim por enquanto") */
    if (caminho === "/igreja" || caminho.indexOf("/igreja/") === 0) {
        var acessoIg = await conferirAcesso(context.request, context.env);
        if (acessoIg.erro) return paginaSenha(acessoIg.codigo === "sem-login", { titulo: "Igreja", icone: "⛪", aberto: "" });
        if (acessoIg.papel === "operador") return paginaSenha(false, { titulo: "Igreja", icone: "⛪", aberto: "", soAdmin: true });
    }
    /* 🔑 Acessos (Farley, 28/dez/2026: "vai ter uma página de acesso... e uma outra página de automação"): só o administrador.
       É a mesma página da Automação (automacao/index.html), que vê o endereço /acessos/ e mostra só os acessos e o guia. */
    if (caminho === "/acessos" || caminho.indexOf("/acessos/") === 0) {
        var acessoAc = await conferirAcesso(context.request, context.env);
        if (acessoAc.erro) return paginaSenha(acessoAc.codigo === "sem-login", { titulo: "Acessos", icone: "🔑", aberto: "" });
        if (acessoAc.papel === "operador") return paginaSenha(false, { titulo: "Acessos", icone: "🔑", aberto: "", soAdmin: true });
        if (caminho !== "/acessos/" && caminho !== "/acessos/index.html") return Response.redirect(new URL("/acessos/" + url.search, url).toString(), 302);
        return context.env.ASSETS.fetch(new Request(new URL("/automacao/" + url.search, url), context.request));
    }
    if (caminho === "/automacao" || caminho.indexOf("/automacao/") === 0) {
        var acessoX = await conferirAcesso(context.request, context.env);
        if (acessoX.erro) return paginaSenha(acessoX.codigo === "sem-login", { titulo: "Automação", icone: "🤖", aberto: "" });
        if (acessoX.papel === "operador") return paginaSenha(false, { titulo: "Automação", icone: "🤖", aberto: "", soAdmin: true });
    }
    /* 🤖 O WhatsApp automático (/admin/whatsapp/) virou o painel 🤖 Robôs da Central (Farley, 27/dez/2026: "junta numa só") */
    if (caminho === "/admin/whatsapp" || caminho.indexOf("/admin/whatsapp/") === 0) {
        return Response.redirect(new URL("/whatsapp/#robos", url).toString(), 302);
    }
    /* 💬 Central do WhatsApp (24/dez/2026): só o administrador, como os Clientes. O endereço antigo /pedidos/ vem para cá. */
    if (caminho === "/pedidos" || caminho.indexOf("/pedidos/") === 0) {
        return Response.redirect(new URL("/whatsapp/" + url.search, url).toString(), 302);
    }
    if (caminho === "/whatsapp" || caminho.indexOf("/whatsapp/") === 0) {
        var acessoP = await conferirAcesso(context.request, context.env);
        if (acessoP.erro) return paginaSenha(acessoP.codigo === "sem-login", { titulo: "Central do WhatsApp", icone: "💬", aberto: "" });
        /* A Nayane (operador) entra para atender as filas dela; a Gestão só aparece para o administrador (a API confere) */
    }
    /* 👕 Gestão da Sports (/loja/, 25/dez/2026): só o administrador, como os Clientes */
    if (caminho === "/loja" || caminho.indexOf("/loja/") === 0) {
        var acessoL = await conferirAcesso(context.request, context.env);
        if (acessoL.erro) return paginaSenha(acessoL.codigo === "sem-login", { titulo: "Gestão da Sports", icone: "👕", aberto: "" });
        if (acessoL.papel === "operador") return paginaSenha(false, { titulo: "Gestão da Sports", icone: "👕", aberto: "", soAdmin: true });
    }
    /* 👥 Pessoas (02/jan/2027): o cadastro de todo mundo com grupos; só o administrador, como os Clientes */
    if (caminho === "/pessoas" || caminho.indexOf("/pessoas/") === 0) {
        var acessoPe = await conferirAcesso(context.request, context.env);
        if (acessoPe.erro) return paginaSenha(acessoPe.codigo === "sem-login", { titulo: "Pessoas", icone: "👥", aberto: "" });
        if (acessoPe.papel === "operador") return paginaSenha(false, { titulo: "Pessoas", icone: "👥", aberto: "", soAdmin: true });
    }
    if (caminho === "/clientes" || caminho.indexOf("/clientes/") === 0) {
        var acessoC = await conferirAcesso(context.request, context.env);
        if (acessoC.erro) return paginaSenha(acessoC.codigo === "sem-login", { titulo: "Clientes", icone: "👥", aberto: "" });
        if (acessoC.papel === "operador") return paginaSenha(false, { titulo: "Clientes", icone: "👥", aberto: "", soAdmin: true });
    }
    if (m && raiz) {
        return context.env.ASSETS.fetch(new Request(new URL("/" + m[1] + "/" + url.search, url), context.request));
    }
    return context.next();
}

/* 🛡️ Proteções extras do navegador (22/dez/2026), em todas as respostas do site:
   - Strict-Transport-Security: o navegador sempre usa https (cadeado) por 1 ano, nunca http;
   - X-Content-Type-Options: o navegador não "adivinha" o tipo de um arquivo (um texto não vira script);
   - X-Frame-Options + frame-ancestors: nenhum outro site consegue mostrar estas páginas dentro dele
     (golpe de "clique escondido"); as janelas de prévia do próprio site continuam funcionando;
   - object-src 'none' e base-uri 'self': bloqueiam plugins antigos e a troca do endereço-base das páginas.
   Scripts, fotos, mapas, playlist e o painel do Home Assistant continuam iguais (nada disso é limitado aqui).
   Se a página já mandou um desses cabeçalhos, vale o dela. */
var PROTECOES = {
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'"
};

export async function onRequest(context) {
    if (Date.now() - olhouGas > 3600000 && context.waitUntil && context.env && context.env.DADOS) {
        olhouGas = Date.now();
        try { context.waitUntil(talvezGas(context.env).catch(function () {})); } catch (e) {}
    }
    var res = await rotear(context);
    if (!res || res.status === 101) return res;
    var faltam = Object.keys(PROTECOES).filter(function (k) { return !res.headers.has(k); });
    if (!faltam.length) return res;
    var nova = new Response(res.body, res);
    faltam.forEach(function (k) { nova.headers.set(k, PROTECOES[k]); });
    return nova;
}
