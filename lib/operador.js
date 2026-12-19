/* =========================================================
   REGRAS DO OPERADOR(A) — conferidas no servidor (functions/api/admin/dados.js),
   não só escondendo botões no painel.

   Regra geral do Farley (14/dez/2026): a operadora EDITA e CRIA, mas NUNCA EXCLUI nada.
     - O que o administrador já preencheu fica como está (não muda nem apaga).
     - O que ainda está vazio ela pode preencher ("o que eu ainda não configurei, a gente edita junto").
       O que ela preencheu ela pode corrigir depois, enquanto ninguém mudar (campo "opv": marca do valor que ela pôs).
     - Ela pode ADICIONAR coisas novas (convidados, fornecedores no evento e na agenda, gastos do caixa,
       itens das compras, tarefas). O que ela criou leva "por": <id dela> e ela edita por inteiro.
     - Nada some: item que não veio na lista dela continua salvo.

   Por parte do evento:
     - Detalhes (eventos): só preenche campo vazio; nunca muda id, título, rascunho (publicar) nem foto de capa; não cria nem apaga evento.
     - Convidados: adiciona; nos do administrador preenche o que está vazio (WhatsApp, idade...) e muda as marcas
       (convite enviado, confirmado, não vai, está no grupo, cobrado, agradecido, lembrado); família continua só com o administrador.
     - Fornecedores do evento e agenda de fornecedores: adiciona; nos do administrador só preenche o vazio
       (valor só se não tiver valor; "pago" ela pode marcar). "Não vai ter neste evento" é só do administrador.
     - Caixa: lança gastos (os dela ela muda); nos do administrador marca pago e preenche o vazio (valor definido não muda).
     - Compras: cria itens; nos do administrador não muda o nome (ex.: "Arroz"), mas muda quantidade e preço;
       🛒 lista de mercado: marca o que comprou, quanto, valor, onde e forma de pagamento.
     - Tarefas: não remove nenhuma (nem as dela).
         * Pode PEGAR para ela (ou para os dois) uma tarefa que está com o administrador ("pegou": <id dela>)
           e devolver a que ela pegou. Tarefa que o administrador passou para ela, ela não devolve.
         * Na tarefa que é dela (ou dos dois): muda dia e horários, marca feita e escreve a anotação
           (anotação que o administrador escreveu não muda: "notaPor").
         * Nome e grupo (o escopo) só mudam nas tarefas que ela mesma criou.
         * Nas outras só marca como feita (e desmarca o que ela marcou: "feitoPor").
         * Tarefa nova ou com dia/horário mudado não pode cair num horário em que já existe outra tarefa,
           em qualquer evento: o salvamento é recusado com o aviso.
     - Padrões de tarefas e ajustes gerais: só o administrador.
   Devolve { eventos, convidados, tarefas, fornecedores, agendaFornecedores, mudou } ou { erro }.
   ========================================================= */

var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
var CODIGO_OK = /^[a-z0-9]{8,20}$/;
var ID_TAREFA_OK = /^[a-z0-9]{1,30}$/i;
var SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function copia(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
function minutos(h) { var m = /^(\d{1,2}):(\d{2})/.exec(h || ""); return m ? +m[1] * 60 + +m[2] : null; }
function ehObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }

/* Mesma conta do painel (faixa): sem fim, ou fim antes do início, conta meia hora */
function faixa(t) {
    var i = minutos(t.ini), f = minutos(t.fim);
    if (f == null || f <= i) f = Math.min(i + 30, 24 * 60);
    return { i: i, f: f };
}
export function seCruzam(a, b) {
    if (!a || !b || a.dia !== b.dia || minutos(a.ini) == null || minutos(b.ini) == null) return false;
    var fa = faixa(a), fb = faixa(b);
    return fa.i < fb.f && fb.i < fa.f;
}
function diaCurto(s) {
    var p = s.split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return SEMANA[d.getUTCDay()] + ", " + p[2] + "/" + p[1];
}
function quando(t) { return diaCurto(t.dia) + " das " + t.ini + (t.fim ? " às " + t.fim : ""); }

/* ---------------- Peças da regra geral ---------------- */

/* Vazio = ainda não configurado */
export function vazio(v) {
    return v === undefined || v === null || v === false || (typeof v === "string" && !v.trim()) ||
        (Array.isArray(v) && !v.length) || (ehObj(v) && !Object.keys(v).filter(function (k) { return k !== "opv"; }).length);
}
/* Texto estável (mesma ordem de chaves) e a marca curta do valor — a mesma conta está no painel (marcaValor) */
function estavel(x) {
    if (Array.isArray(x)) return "[" + x.map(estavel).join(",") + "]";
    if (ehObj(x)) return "{" + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ":" + estavel(x[k]); }).join(",") + "}";
    return JSON.stringify(x === undefined ? null : x);
}
export function marca(v) {
    var s = estavel(v), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
}
function igual(a, b) { return estavel(a) === estavel(b); }

/* O que vem do painel dela, limpo: textos até 5.000 letras, sem as marcas do sistema (por, opv, _...) */
function limpar(v, prof) {
    prof = prof || 0;
    if (prof > 8) return undefined;
    if (typeof v === "string") return v.slice(0, 5000);
    if (typeof v === "number") return isFinite(v) ? v : undefined;
    if (typeof v === "boolean" || v === null) return v;
    if (Array.isArray(v)) return v.slice(0, 1000).map(function (x) { return limpar(x, prof + 1); }).filter(function (x) { return x !== undefined; });
    if (ehObj(v)) {
        var o = {};
        Object.keys(v).slice(0, 300).forEach(function (k) {
            if (k === "por" || k === "opv" || k.charAt(0) === "_") return;
            var x = limpar(v[k], prof + 1);
            if (x !== undefined) o[k] = x;
        });
        return o;
    }
    return undefined;
}

/* Normaliza um nome (sem acento, minúsculo) — o mesmo chaveNome do painel */
function chaveNome(n) { return String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
/* Como reconhecer o mesmo item nas duas listas */
function chaveItem(x) {
    if (!ehObj(x)) return null;
    if (x.id != null && x.id !== "") return "id:" + x.id;
    if (x.c) return "c:" + x.c;
    if (+x.cad) return "cad:" + x.cad;
    if (x.nome && chaveNome(x.nome)) return "n:" + chaveNome(x.nome);
    return null;
}
/* Fornecedor do evento: o mesmo fornecedor pode estar em dois tipos (mesmo "cad") */
function chaveFornEv(x) {
    if (!ehObj(x)) return null;
    if (+x.cad) return "cad:" + x.cad + "|" + (x.tipo || "");
    return x.nome && chaveNome(x.nome) ? "n:" + chaveNome(x.nome) + "|" + (x.tipo || "") : null;
}

/* Junta um objeto do administrador com o que ela mandou.
   regra: { livres: {campo:1} (ela muda à vontade), travadas: {campo:1} (nunca muda), sub: { campo: regra }, chave: fn das listas,
            item: regra dos itens das listas, semNovos: lista não aceita item novo }
   Devolve o objeto novo (ou o mesmo, se nada mudou). */
function mesclarObj(a, n, uid, regra) {
    regra = regra || {};
    if (!ehObj(n)) return a;
    var r = copia(a), opv = ehObj(a.opv) ? copia(a.opv) : {};
    var chaves = Object.keys(n).concat(Object.keys(a).filter(function (k) { return !(k in n); }));
    chaves.forEach(function (k) {
        if (k === "por" || k === "opv" || k.charAt(0) === "_" || (regra.travadas && regra.travadas[k])) return;
        var av = a[k], cru = n[k], nv = limpar(cru);      // "cru" guarda o "por" dos itens novos (a lista confere)
        if (igual(av === undefined ? null : av, nv === undefined ? null : nv)) return;
        if (vazio(av) && vazio(nv)) return;
        var livre = !!(regra.livres && regra.livres[k]), dela = !!opv[k] && opv[k] === marca(av);
        var sub = regra.sub && regra.sub[k];
        /* Objeto ou lista que já tem coisa: entra item por item (não troca o que já estava) */
        if (!livre && !dela && !vazio(av)) {
            if (ehObj(av) && ehObj(cru)) { r[k] = mesclarObj(av, cru, uid, sub); return; }
            if (Array.isArray(av) && Array.isArray(cru)) { r[k] = mesclarLista(av, cru, uid, sub); return; }
            return;      // já configurado: fica como estava
        }
        if (vazio(nv)) {
            if (k in n || livre || dela) { delete r[k]; delete opv[k]; }      // ela tirou o que ela mesma pôs (ex.: desmarcou)
            return;
        }
        /* Campo vazio (ou dela): entra. Em lista vazia, os itens novos já levam "por" */
        r[k] = Array.isArray(cru) && !livre ? mesclarLista([], cru, uid, sub) : ehObj(cru) && !livre && sub ? mesclarObj({}, cru, uid, sub) : nv;
        if (!livre) opv[k] = marca(r[k]); else delete opv[k];
    });
    if (Object.keys(opv).length) r.opv = opv; else delete r.opv;
    return r;
}

/* Lista: nada do que já existe some; o item que ela criou ("por") ela troca por inteiro;
   no do administrador vale mesclarObj; item novo (que o painel dela marcou com "por") entra (se a lista aceitar). */
function mesclarLista(a, n, uid, regra) {
    regra = regra || {};
    a = Array.isArray(a) ? a : [];
    n = Array.isArray(n) ? n : [];
    /* Lista de textos ou números (ex.: tipos do fornecedor): só acrescenta */
    if (!a.concat(n).some(ehObj)) {
        var r0 = a.slice();
        n.forEach(function (x) { x = limpar(x); if (x !== undefined && !vazio(x) && !r0.some(function (y) { return igual(x, y); })) r0.push(x); });
        return r0;
    }
    var chave = regra.chave || chaveItem, nm = {};
    n.forEach(function (x) { var k = chave(x); if (k && !nm[k]) nm[k] = x; });
    var vistos = {}, r = a.map(function (x) {
        var k = chave(x);
        if (!k || !nm[k]) return x;
        vistos[k] = true;
        if (ehObj(x) && x.por === uid) {     // o que ela criou: troca por inteiro (continua dela)
            var o = limpar(nm[k]); o.por = uid;
            return o;
        }
        return ehObj(x) ? mesclarObj(x, nm[k], uid, regra.item) : x;
    });
    if (!regra.semNovos) n.forEach(function (x) {
        var k = chave(x);
        /* Só entra o que o painel dela marcou como novo ("por"): assim, o que o administrador apagou
           não volta de um aparelho dela que ainda estava com a lista antiga */
        if (!k || vistos[k] || !ehObj(x) || x.por !== uid) return;
        vistos[k] = true;
        var o = limpar(x); o.por = uid;
        r.push(o);
    });
    return r;
}

/* ---------------- Regras de cada parte ---------------- */

var REGRA_EVENTO = { travadas: { id: 1, titulo: 1, rascunho: 1, capa: 1, previaImg: 1, previaDe: 1 } };
var REGRA_CONVIDADO = {
    livres: { enviado: 1, confirmado: 1, naoVai: 1, noGrupo: 1, cobrado: 1, agradecido: 1, lembrado: 1 },
    travadas: { c: 1, parc: 1, resp: 1, respPor: 1, respEm: 1 }
};
var REGRA_FORN_EV = { chave: chaveFornEv, item: { travadas: { cad: 1 } } };
var REGRA_AGENDA = { chave: chaveItem, item: { travadas: { cad: 1 } } };
/* Compras: no item do administrador o nome fica; quantidade, preço e o resto ela muda */
var ITEM_COMPRA = { travadas: { id: 1, nome: 1 }, livres: { q: 1, kg: 1, qtd: 1, preco: 1, tipo: 1, un: 1, cat: 1, lug: 1 } };
var REGRA_CRONO = {
    travadas: { itens: 1, base: 1, comprado: 1, naoTera: 1 },
    livres: { marcados: 1 },      // ✔ itens marcados no "Ver o que conferir": os dois marcam e desmarcam (19/dez)
    sub: {
        caixa: { sub: { itens: { item: { travadas: { id: 1, cat: 1, forn: 1, e: 1 } } } } },
        jantar: { item: ITEM_COMPRA }, carnes: { item: ITEM_COMPRA }, extras: { item: ITEM_COMPRA }, mesas: { item: ITEM_COMPRA },
        desc: { livres: { q: 1 }, sub: { extras: { item: ITEM_COMPRA } } },
        conferir: { livres: { carvao: 1, gas: 1 } }
    }
};

/* Forma de pagamento { f, n (parcelas), pagas, em (dia da compra) } */
var FORMAS = /^(pix|dinheiro|debito|credito|parcelado|doacao)$/;
function pagLimpo(pg) {
    if (!pg || typeof pg !== "object" || !FORMAS.test(pg.f || "")) return null;
    var o = { f: pg.f };
    if (pg.f === "parcelado") { o.n = Math.max(2, Math.min(24, parseInt(pg.n, 10) || 2)); o.pagas = Math.max(0, Math.min(o.n, parseInt(pg.pagas, 10) || 0)); }
    else if (pg.f !== "doacao" && parseInt(pg.n, 10) > 1) { o.n = Math.min(24, parseInt(pg.n, 10)); o.pagas = Math.max(0, Math.min(o.n, parseInt(pg.pagas, 10) || 0)); }
    /* 💵 Já paguei uma parte (17/dez) */
    var pt = Math.round((+pg.parte || 0) * 100) / 100;
    if (pg.f !== "doacao" && pt > 0 && pt < 1e7) { o.parte = pt; if (DIA_OK.test(pg.parteEm || "")) o.parteEm = pg.parteEm; }
    if (DIA_OK.test(pg.em || "")) o.em = pg.em;
    return o;
}

/* 🛒 Lista de mercado (tarefas[ev].comprado): a operadora também faz as compras.
   Pode marcar ✓, quanto comprou, valor, onde e forma de pagamento; não apaga a linha de ninguém. */
var CP_K_OK = /^[a-z0-9-]{1,40}$/i;
function mesclarComprado(cAntes, cNovo) {
    var novo = cNovo && cNovo.comprado && typeof cNovo.comprado === "object" ? cNovo.comprado : null;
    if (!novo) return false;
    var cp = cAntes.comprado && typeof cAntes.comprado === "object" ? cAntes.comprado : {}, mudou = false;
    Object.keys(novo).forEach(function (k) {
        var n = novo[k];
        if (!CP_K_OK.test(k) || !n || typeof n !== "object") return;
        var v = Object.assign({}, cp[k] || {});
        if (n.ok === true) v.ok = true; else delete v.ok;
        ["q", "v", "onde"].forEach(function (c) { var x = String(n[c] == null ? "" : n[c]).trim().slice(0, c === "onde" ? 80 : 30); if (x) v[c] = x; else delete v[c]; });
        var pg = pagLimpo(n.pg); if (pg) v.pg = pg; else delete v.pg;
        if (JSON.stringify(v) !== JSON.stringify(cp[k] || {})) { if (Object.keys(v).length) cp[k] = v; else delete cp[k]; mudou = true; }
    });
    if (mudou) cAntes.comprado = cp;
    return mudou;
}

/* ---------------- Tarefas ---------------- */

function tarefaLimpa(t, uid) {
    var o = { id: String(t.id), t: String(t.t || "").trim().slice(0, 200), g: String(t.g || "Outras").slice(0, 40), dia: t.dia, ini: t.ini, fim: t.fim, por: uid, resp: t.resp === "ambos" ? "ambos" : uid };
    if (t.feito === true) { o.feito = true; o.feitoPor = uid; }
    var nota = String(t.nota || "").trim().slice(0, 1000);
    if (nota) { o.nota = nota; o.notaPor = uid; }
    return o;
}

/* A quem a tarefa está atribuída: "resp" (vazio = administrador); sem "resp", quem criou ("por"); sem os dois, o administrador */
export function responsavel(t) {
    if (!t) return "";
    if (typeof t.resp === "string") return t.resp;     // "ambos" = administrador e operador(a) juntos
    return t.por ? String(t.por) : "";
}

/* Uma tarefa que já existe, com o que ela mandou. Devolve { t: tarefa nova, hora: mudou dia/horário } */
function tarefaDaOperadora(t, n, uid) {
    var o = copia(t), r = responsavel(t);
    /* 🙋 Pegar para ela (ou para os dois) a tarefa do administrador; devolver só a que ela pegou */
    if (typeof n.resp === "string" && n.resp !== r) {
        if (r === "" && (n.resp === uid || n.resp === "ambos")) { o.resp = n.resp; o.pegou = uid; }
        else if ((r === uid || r === "ambos") && (n.resp === uid || n.resp === "ambos")) o.resp = n.resp;
        else if ((r === uid || r === "ambos") && n.resp === "" && t.pegou === uid) { o.resp = ""; delete o.pegou; }
    }
    var rn = responsavel(o), minha = rn === uid || rn === "ambos";
    if (minha) {
        if (!t.pis) {
            /* Escopo (nome e grupo): só na tarefa que ela mesma criou */
            if (t.por === uid) {
                o.t = String(n.t || "").trim().slice(0, 200) || t.t;
                o.g = String(n.g || t.g || "Outras").slice(0, 40);
            }
            if (DIA_OK.test(n.dia || "")) o.dia = n.dia;
            o.ini = String(n.ini || ""); o.fim = String(n.fim || "");
        }
        /* Anotação: a que o administrador escreveu fica; a vazia ou a dela, ela escreve */
        var nota = String(n.nota || "").trim().slice(0, 1000);
        if (!String(t.nota || "").trim() || t.notaPor === uid) {
            if (nota) { o.nota = nota; o.notaPor = uid; } else { delete o.nota; delete o.notaPor; }
        }
    }
    if (n.feito === true && !t.feito) { o.feito = true; o.feitoPor = uid; if (n.naoFez === true) o.naoFez = true; else delete o.naoFez; }
    else if (n.feito !== true && t.feito) {
        /* Desmarca o que ela marcou (ou, na tarefa dela, o que ninguém marcou em nome de outro) */
        if (t.feitoPor === uid || (minha && !t.feitoPor)) { delete o.feito; delete o.feitoPor; delete o.naoFez; }
    }
    var mudouAlgo = ["t", "g", "dia", "ini", "fim", "nota", "resp"].some(function (k) { return (o[k] || "") !== (t[k] || ""); });
    if (mudouAlgo) o.ed = uid;
    return { t: o, hora: ["dia", "ini", "fim"].some(function (k) { return (o[k] || "") !== (t[k] || ""); }) };
}

/* Erro em texto, ou "" se a tarefa do operador estiver ok */
function conferirTarefa(t) {
    if (!t.t) return "Falta o nome de uma tarefa.";
    if (!DIA_OK.test(t.dia || "")) return "Falta o dia da tarefa \"" + t.t + "\".";
    if (!HORA_OK.test(t.ini || "") || !HORA_OK.test(t.fim || "")) return "Coloque a hora de começar e de terminar da tarefa \"" + t.t + "\".";
    if (minutos(t.fim) <= minutos(t.ini)) return "A tarefa \"" + t.t + "\" termina antes de começar. Confira os horários.";
    return "";
}

/* ---------------- Junta tudo ---------------- */

export function mesclarOperador(antes, corpo, quem) {
    var uid = quem.uid;
    var eventosAntes = Array.isArray(antes.eventos) ? antes.eventos : [];
    var ids = eventosAntes.map(function (e) { return e.id; });
    var nomeEv = {};
    eventosAntes.forEach(function (e) { nomeEv[e.id] = e.titulo || e.id; });

    /* ---- Detalhes dos eventos: só o que está vazio; não cria nem apaga evento ---- */
    var eventos = Array.isArray(corpo.eventos) ? mesclarLista(eventosAntes, corpo.eventos, uid, { semNovos: true, item: REGRA_EVENTO, chave: function (e) { return ehObj(e) && e.id ? "id:" + e.id : null; } }) : copia(eventosAntes);

    /* ---- Convidados ---- */
    var conv = copia(antes.convidados || {});
    var convNovo = ehObj(corpo.convidados) ? corpo.convidados : {};
    ids.forEach(function (id) {
        if (!Array.isArray(convNovo[id])) return;
        var vindos = convNovo[id].filter(function (p) {
            return ehObj(p) && CODIGO_OK.test(p.c || "") && String(p.nome || "").trim();
        });
        var l = mesclarLista(conv[id] || [], vindos, uid, { item: REGRA_CONVIDADO, chave: function (p) { return ehObj(p) && p.c ? "c:" + p.c : null; } });
        /* O que ela criou: a família continua com o administrador */
        var velhos = {};
        (conv[id] || []).forEach(function (p) { if (p && p.c) velhos[p.c] = p; });
        l = l.map(function (p) {
            if (!p || p.por !== uid) return p;
            var v = velhos[p.c] || {};
            ["parc", "resp", "respPor", "respEm"].forEach(function (k) { if (v[k] !== undefined) p[k] = v[k]; else delete p[k]; });
            p.nome = String(p.nome || "").trim().slice(0, 120);
            return p;
        });
        if (l.length) conv[id] = l;
    });

    /* ---- Fornecedores do evento e agenda ---- */
    var forn = copia(antes.fornecedores || {});
    var fornNovo = ehObj(corpo.fornecedores) ? corpo.fornecedores : {};
    ids.forEach(function (id) {
        if (!Array.isArray(fornNovo[id])) return;
        var vindos = fornNovo[id].filter(function (f) { return ehObj(f) && String(f.nome || "").trim(); });
        var l = mesclarLista(forn[id] || [], vindos, uid, REGRA_FORN_EV);
        if (l.length) forn[id] = l;
    });
    var agenda = Array.isArray(antes.agendaFornecedores) ? copia(antes.agendaFornecedores) : null;
    if (Array.isArray(corpo.agendaFornecedores)) {
        var agVindos = corpo.agendaFornecedores.filter(function (f) { return ehObj(f) && String(f.nome || "").trim(); });
        agenda = mesclarLista(agenda || [], agVindos, uid, REGRA_AGENDA);
    }

    /* ---- Tarefas, compras e caixa ---- */
    var tar = copia(antes.tarefas || {});
    var tarNovo = ehObj(corpo.tarefas) ? corpo.tarefas : {};
    var conferir = [];      // tarefas dela novas ou com dia/horário mudado: { t, ev }
    for (var b = 0; b < ids.length; b++) {
        var ev = ids[b], cAntes = tar[ev], cNovo = tarNovo[ev];
        var vindas = cNovo && Array.isArray(cNovo.itens) ? cNovo.itens.filter(function (t) { return t && ID_TAREFA_OK.test(String(t.id || "")); }) : [];
        var porId = {};
        vindas.forEach(function (t) { porId[t.id] = t; });
        if (!cAntes || !Array.isArray(cAntes.itens)) {
            if (vindas.some(function (t) { return t.por === uid; }))
                return { erro: "As tarefas do evento \"" + nomeEv[ev] + "\" ainda não foram montadas pelo administrador. Peça para ele abrir a aba Tarefas e salvar primeiro." };
            continue;
        }
        var vistos = {};
        for (var i = 0; i < cAntes.itens.length; i++) {
            var t = cAntes.itens[i], n = porId[t.id];
            vistos[t.id] = true;
            if (!n) continue;     // não veio: continua como estava (ela não remove)
            var x = tarefaDaOperadora(t, n, uid);
            if (x.hora) {
                var erroA = conferirTarefa(x.t);
                if (erroA) return { erro: erroA };
                conferir.push({ t: x.t, ev: ev });
            }
            cAntes.itens[i] = x.t;
        }
        vindas.forEach(function (n) {
            if (vistos[n.id] || n.por !== uid) return;
            var limpa = tarefaLimpa(n, uid), erro = conferirTarefa(limpa);
            if (erro) { conferir.erro = conferir.erro || erro; return; }
            cAntes.itens.push(limpa);
            conferir.push({ t: limpa, ev: ev });
        });
        if (conferir.erro) return { erro: conferir.erro };
        if (ehObj(cNovo)) {
            mesclarComprado(cAntes, cNovo);
            var junto = mesclarObj(cAntes, cNovo, uid, REGRA_CRONO);
            tar[ev] = cAntes = junto;
        }
    }

    /* Horário ocupado: compara com todas as tarefas de todos os eventos */
    for (var k = 0; k < conferir.length; k++) {
        var xt = conferir[k].t;
        for (var e2 in tar) {
            var itens = tar[e2] && Array.isArray(tar[e2].itens) ? tar[e2].itens : [];
            for (var j = 0; j < itens.length; j++) {
                var o = itens[j];
                if (o === xt || o.id === xt.id && e2 === conferir[k].ev) continue;
                if (seCruzam(xt, o)) {
                    return { erro: "⛔ Horário ocupado: já existe a tarefa \"" + o.t + "\"" + (e2 !== conferir[k].ev ? " (evento " + (nomeEv[e2] || e2) + ")" : "") +
                        " em " + quando(o) + ". A tarefa \"" + xt.t + "\" não foi salva. Escolha outro dia ou horário.", codigo: "ocupado" };
                }
            }
        }
    }

    var r = { eventos: eventos, convidados: conv, tarefas: tar, fornecedores: forn, agendaFornecedores: agenda };
    r.mudou = !igual(r.eventos, antes.eventos || []) || !igual(conv, antes.convidados || {}) || !igual(tar, antes.tarefas || {}) ||
        !igual(forn, antes.fornecedores || {}) || !igual(agenda, antes.agendaFornecedores === undefined ? null : antes.agendaFornecedores);
    return r;
}
