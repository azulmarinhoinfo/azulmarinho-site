/* =========================================================
   Senhas das assinaturas e links pessoais dos membros.
   KV "DADOS", chave "assinaturas:acessos" (separada dos outros dados:
   não vai no "Baixar cópia" nem aparece fora da área do Farley):
     segredos { idDaAssinatura: { senha, emailConta, emailSenha, emailSite, em } }
     links    { codigo: chaveDoNome }   (link pessoal: /acesso/#codigo)
   Nada disso fica no GitHub (o repositório é público).
   ========================================================= */

var CHAVE = "assinaturas:acessos";

export function chaveNome(n) {
    return String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function txt(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max || 120); }

export async function lerAcessos(env) {
    var t = await env.DADOS.get(CHAVE), a = null;
    try { a = JSON.parse(t || "null"); } catch (e) {}
    a = a && typeof a === "object" ? a : {};
    a.segredos = a.segredos && typeof a.segredos === "object" ? a.segredos : {};
    a.links = a.links && typeof a.links === "object" ? a.links : {};
    return a;
}
export async function gravarAcessos(env, a) { await env.DADOS.put(CHAVE, JSON.stringify(a)); }

export function limparSegredo(x) {
    x = x || {};
    var site = txt(x.emailSite, 300);
    return { senha: txt(x.senha, 200), emailConta: txt(x.emailConta, 120), emailSenha: txt(x.emailSenha, 200),
        emailSite: /^https:\/\//i.test(site) ? site : "", em: Date.now(), membros: [], trocadaAno: "" };
}

/* Código aleatório de 16 letras/números (impossível de adivinhar) */
export function novoCodigo() {
    var abc = "abcdefghjkmnpqrstuvwxyz23456789", b = new Uint8Array(16), s = "";
    crypto.getRandomValues(b);
    for (var i = 0; i < b.length; i++) s += abc[b[i] % abc.length];
    return s;
}
export function codigoDe(a, nome) {
    var k = chaveNome(nome);
    return Object.keys(a.links).find(function (c) { return a.links[c] === k; }) || "";
}

/* Em dia? Anual: pagou, ou ainda está dentro de 15 dias depois do vencimento daquele ano.
   Mensal: no máximo 1 mês já passado sem pagar. */
function emDia(s, m, ano, hoje) {
    if (m.cobranca === "mensal") {
        var mes = hoje.getFullYear() === Number(ano) ? hoje.getMonth() : hoje.getFullYear() > Number(ano) ? 12 : 0, atras = 0;
        for (var i = 0; i < mes; i++) if (!(m.meses || [])[i]) atras++;
        return atras <= 1;
    }
    var devido = Math.max(0, (Number(m.valor) || 0) - (m.desconto > 0 ? m.desconto : 0) + (Number(m.acerto) || 0));   /* com desconto e 💬 valor combinado */
    if ((Number(m.recebido) || 0) >= devido) return true;
    var v = String(s.vencimento || "10/01").match(/(\d{1,2})\D+(\d{1,2})/), dia = v ? Number(v[1]) : 10, mesV = v ? Number(v[2]) - 1 : 0;
    var limite = new Date(Number(ano), mesV, dia + 15, 23, 59);
    return hoje <= limite;
}

/* O que a pessoa do link pode ver: as assinaturas em que ela está no ano atual (ou no próximo, se é nova);
   a senha só aparece se estiver em dia */
export function acessosDaPessoa(dados, a, chave, hoje) {
    hoje = hoje || new Date();
    var anoAt = hoje.getFullYear(), anos = [String(anoAt), String(anoAt + 1)], itens = [], nome = "";
    (dados.servicos || []).forEach(function (s) {
        if (s.ativo === false) return;
        var achou = null;
        anos.some(function (y) {
            var c = dados.anos && dados.anos[y] && dados.anos[y][s.id];
            var m = c && (c.membros || []).find(function (x) { return chaveNome(x.nome) === chave; });
            if (m) achou = { m: m, ano: y };
            return !!m;
        });
        if (!achou) return;
        if (!nome) nome = achou.m.nome;
        var g = a.segredos[s.id] || {}, ok = emDia(s, achou.m, achou.ano, hoje);
        var porEmail = typeof s.porEmail === "boolean" ? s.porEmail : /^(youtube|apple|office)/.test(s.id);
        if (porEmail) {
            var em = achou.m.email || "";
            anos.forEach(function (y) { var c = dados.anos && dados.anos[y] && dados.anos[y][s.id]; (c ? c.membros || [] : []).forEach(function (x) { if (x.email && chaveNome(x.nome) === chave) em = x.email; }); });
            itens.push({ nome: s.nome, icone: s.icone || "📺", porEmail: true, email: em, site: s.site || "", pendente: !ok }); return;
        }
        itens.push(ok ? { nome: s.nome, icone: s.icone || "📺", login: s.login || "", senha: g.senha || "", site: s.site || "",
            emailConta: g.emailConta || s.login || "", emailSenha: g.emailSenha || "", emailSite: g.emailSite || "" }
            : { nome: s.nome, icone: s.icone || "📺", pendente: true });
    });
    return { nome: nome, itens: itens };
}
