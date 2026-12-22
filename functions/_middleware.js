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
   Minhas assinaturas (/assinaturas/), o 💰 Financeiro (/financeiro/), a 🤖 Automação (/automacao/), os 👥 Clientes (/clientes/) e a 🏠 Casa (/casa/) só abrem para o ADMINISTRADOR (Farley).
   A página do cliente (/cliente/#código) é aberta: ela só mostra algo se o Farley ligou o acesso daquele cliente.
   ========================================================= */

import { conferirAcesso } from "../lib/acesso.js";
import { paginaSenha } from "../lib/piscina-trava.js";

export async function onRequest(context) {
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
    /* 🔧 A Manutenção da casa virou tarefas (17/dez/2026): o endereço antigo abre o grupo 🏠 Casa */
    if (caminho === "/manutencao" || caminho.indexOf("/manutencao/") === 0) {
        return Response.redirect(new URL("/agenda/?grupo=casa#tarefas", url).toString(), 302);
    }
    if (caminho === "/atendimentos" || caminho.indexOf("/atendimentos/") === 0) {
        var acessoT = await conferirAcesso(context.request, context.env);
        if (acessoT.erro) return paginaSenha(acessoT.codigo === "sem-login", { titulo: "Atendimentos da Informática", icone: "💻", aberto: "" });
    }
    if (caminho === "/agenda" || caminho.indexOf("/agenda/") === 0) {
        var acessoG = await conferirAcesso(context.request, context.env);
        if (acessoG.erro) return paginaSenha(acessoG.codigo === "sem-login", { titulo: "Tarefas e agenda", icone: "📋", aberto: "" });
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
    if (caminho === "/automacao" || caminho.indexOf("/automacao/") === 0) {
        var acessoX = await conferirAcesso(context.request, context.env);
        if (acessoX.erro) return paginaSenha(acessoX.codigo === "sem-login", { titulo: "Automação", icone: "🤖", aberto: "" });
        if (acessoX.papel === "operador") return paginaSenha(false, { titulo: "Automação", icone: "🤖", aberto: "", soAdmin: true });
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
