/* =========================================================
   Cadastro único de contatos (nome + telefone), usado pelos convidados
   dos eventos (/admin/) e pelas assinaturas (/assinaturas/).
   KV "DADOS", chave "contatos": [ { nome, tel, email, em } ]
   - Só guarda NOME, TELEFONE e E-MAIL (o e-mail é pedido para as assinaturas por convite: YouTube, iCloud, Office). Nunca guarda de qual evento ou assinatura a
     pessoa é (a operadora vê esta lista, e as assinaturas são só do Farley).
   - Mesma pessoa = mesmo telefone (com ou sem 55, com ou sem o 9 da frente);
     sem telefone, junta pelo nome (sem acento, maiúscula ou espaço a mais).
   - Grava no KV só quando alguma coisa mudou (limite grátis de gravações).
   ========================================================= */

var CHAVE = "contatos";
var MAX = 3000;

export function chaveNome(n) {
    return String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/* 5531988887777, 31988887777 e (31) 8888-7777 dão a mesma chave (sem 55 e sem o 9 da frente) */
export function chaveTel(t) {
    var d = String(t || "").replace(/\D/g, "");
    if (d.length >= 12 && d.slice(0, 2) === "55") d = d.slice(2);
    if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
    return d.length >= 8 ? d : "";
}

function limpo(c) {
    var em = String(c.email || "").trim().toLowerCase().slice(0, 120);
    return { nome: String(c.nome || "").replace(/\s+/g, " ").trim().slice(0, 60), tel: String(c.tel || "").replace(/\D/g, "").slice(0, 15), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? em : "" };
}

/* Junta "novos" ({ nome, tel }) na lista. Devolve true se mudou alguma coisa. */
export function juntar(lista, novos) {
    var porTel = {}, porNome = {}, mudou = false;
    lista.forEach(function (c) {
        var kt = chaveTel(c.tel); if (kt) porTel[kt] = c;
        var kn = chaveNome(c.nome); if (kn && !porNome[kn]) porNome[kn] = c;
    });
    (novos || []).forEach(function (n) {
        n = limpo(n || {});
        var kn = chaveNome(n.nome), kt = chaveTel(n.tel);
        if (!kn) return;
        var c = kt && porTel[kt];
        if (c) {                                          // telefone já cadastrado: é a mesma pessoa
            if (n.email && !c.email) { c.email = n.email; mudou = true; }
            return;
        }
        c = porNome[kn];
        if (c) {
            if (kt && !chaveTel(c.tel)) { c.tel = n.tel; c.em = Date.now(); porTel[kt] = c; mudou = true; }   // ganhou telefone
            if (n.email && !c.email) { c.email = n.email; mudou = true; }                                     // ganhou e-mail
            return;                                       // mesmo nome com outro telefone: não duplica nem troca
        }
        if (lista.length >= MAX) return;
        c = { nome: n.nome, tel: n.tel, email: n.email, em: Date.now() };
        lista.push(c); porNome[kn] = c; if (kt) porTel[kt] = c; mudou = true;
    });
    return mudou;
}

export async function lerContatos(kv) {
    var t = await kv.get(CHAVE);
    if (!t) return null;
    try { var l = JSON.parse(t); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

/* Lista para as páginas: só nome e telefone, em ordem alfabética */
export function paraPagina(lista) {
    return (lista || []).map(function (c) { return { nome: c.nome, tel: c.tel || "", email: c.email || "" }; })
        .sort(function (a, b) { return chaveNome(a.nome).localeCompare(chaveNome(b.nome)); });
}

/* Contatos que estão nos convidados de todos os eventos */
export function dosConvidados(convidados) {
    var r = [];
    Object.keys(convidados || {}).forEach(function (ev) {
        (convidados[ev] || []).forEach(function (p) { if (p && p.nome) r.push({ nome: p.nome, tel: p.whats || "" }); });
    });
    return r;
}

/* Contatos que estão nas assinaturas (nomes de todos os anos, rascunhos e telefones guardados) */
export function dasAssinaturas(d) {
    var r = [];
    if (!d) return r;
    var tels = d.pessoas || {};
    function tel(nome) {
        if (tels[nome]) return tels[nome].tel || "";
        var k = Object.keys(tels).find(function (x) { return chaveNome(x) === chaveNome(nome); });
        return k ? tels[k].tel || "" : "";
    }
    Object.keys(d.pessoas || {}).forEach(function (n) { r.push({ nome: n, tel: tel(n) }); });
    Object.keys(d.rascunhos || {}).forEach(function (a) {
        var s = (d.rascunhos[a] || {}).servs || {};
        Object.keys(s).forEach(function (sid) { (s[sid].pessoas || []).forEach(function (p) { r.push({ nome: p.nome, tel: p.tel || tel(p.nome), email: p.email || "" }); }); });
    });
    Object.keys(d.anos || {}).sort().reverse().forEach(function (a) {
        var ano = d.anos[a] || {};
        Object.keys(ano).forEach(function (sid) { ((ano[sid] || {}).membros || []).forEach(function (m) { r.push({ nome: m.nome, tel: tel(m.nome), email: m.email || "" }); }); });
    });
    return r;
}

/* Lê, junta e grava (só se mudou). Na 1ª vez, começa com os convidados E as assinaturas,
   para ninguém ficar de fora. Devolve a lista. Erro aqui nunca impede a gravação principal. */
/* Farley editou o cadastro de alguém (aba 👥 Pessoas): troca nome/telefone/e-mail de verdade (não só completa) */
export async function editarContato(kv, antes, novo) {
    try {
        var lista = (await lerContatos(kv)) || [], n = limpo(novo || {});
        if (!chaveNome(n.nome)) return lista;
        var ka = chaveNome(antes || n.nome), kt = chaveTel(n.tel);
        var kn = chaveNome(n.nome);
        var c = lista.find(function (x) { return chaveNome(x.nome) === ka; });
        var alvo = kn !== ka ? lista.find(function (x) { return x !== c && chaveNome(x.nome) === kn; }) : null;
        if (alvo) {                                   /* trocou por um contato que já existe: junta os dois num só */
            if (c) lista.splice(lista.indexOf(c), 1);
            c = alvo;
        }
        if (!c) c = kt && lista.find(function (x) { return chaveTel(x.tel) === kt; });
        if (!c) { c = { em: Date.now() }; lista.push(c); }
        lista.forEach(function (x, i) { if (x !== c && kt && chaveTel(x.tel) === kt && chaveNome(x.nome) === ka) lista.splice(i, 1); });
        c.nome = n.nome; c.tel = n.tel; c.email = n.email || (novo && novo.email === "" ? "" : c.email || ""); c.em = Date.now();
        await kv.put(CHAVE, JSON.stringify(lista));
        return lista;
    } catch (e) { return []; }
}
export async function atualizarContatos(kv, novos, extra) {
    try {
        var lista = await lerContatos(kv), primeira = lista === null;
        if (primeira) {
            lista = [];
            novos = (novos || []).concat(await extra());
        }
        if (juntar(lista, novos) || primeira) await kv.put(CHAVE, JSON.stringify(lista));
        return lista;
    } catch (e) { return []; }
}

/* Para a 1ª vez: o que estiver no KV dos dois lados */
export async function tudoQueExiste(kv) {
    var conv = {}, ass = null;
    try { conv = JSON.parse((await kv.get("convidados")) || "{}") || {}; } catch (e) {}
    try { ass = JSON.parse((await kv.get("assinaturas")) || "null"); } catch (e) {}
    return dosConvidados(conv).concat(dasAssinaturas(ass));
}
