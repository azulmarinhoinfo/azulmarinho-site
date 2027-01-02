/* =========================================================
   /api/agenda — 📋 Tarefas e agenda (página /agenda/)
   Precisa do login do site (🔑 Entrar). Admin (Farley) e operador(a) (Nayane).

     GET  ?de=AAAA-MM-DD&ate=AAAA-MM-DD   (padrão: 7 dias para trás até 70 para a frente)
          { listas, tarefas, externos, pessoas, papel, eu, ics }
     GET  ?resumo=1   só os números de hoje (faixa da página inicial)
     POST { acao, ... }
       "nova"   {tarefa}            cria (operador: só para ele mesmo ou 👥 os dois)
       "editar" {tarefa}            muda (admin: todas; operador: as que criou e as atribuídas a ele / aos dois)
       "feito"  {id, feito}         marca/desmarca (quem pode editar). Se repete, cria a próxima.
       "sub"    {id, i, f}          marca um passo
       "agenda" {id, ag | null}     📅 põe na agenda (dia, início, fim) ou tira
       "apagar" {id}                admin: todas; operador: só as que criou
       "novaLista" {lista}  "editarLista" {lista}  "apagarLista" {id}  (as tarefas vão para 📥 Geral)
                 lista.subs = subcategorias [{id, nome}]; tirar uma subcategoria deixa as tarefas dela sem subcategoria
       "novaSub" {lista, nome}      ＋ nova subcategoria de dentro da tarefa (qualquer um que entra; criar nunca apaga nada).
                                    Se já existe uma com o mesmo nome, devolve a que existe.
       "ocultarLista" {id, oculta}  esconde/mostra o grupo SÓ para quem pediu (cada pessoa tem os seus ocultos)
       lista.particular (só admin)  🔒 grupo particular: os outros não veem o grupo e as tarefas dele viram "🔒 Ocupado"
       "coresListas" {cores: {id: "#rrggbb"}}  🎨 muda só a cor de um ou mais grupos
       "feriados" {locais | padrao}  🎉 feriados de Ipatinga (lista editável; os nacionais vêm sozinhos) — só admin
       "ordemListas" {ids}          muda a ordem dos grupos (só admin)
       "juntarListas" {de, para}    🔀 passa TUDO de um grupo para outro (tarefas e subcategorias; subcategoria com
                                    o mesmo nome é reaproveitada) e apaga o grupo que ficou vazio — só admin
       "importar" {grupos:[{nome, icone, cor, subs:[nome], tarefas:[{...tarefa, subNome}]}]}
                                    traz tarefas de fora (ex.: Microsoft To Do) — só admin. Grupo e subcategoria
                                    com o mesmo nome são reaproveitados; tarefa aberta com o mesmo nome no mesmo grupo não repete.
       "icsNovo" {quem}             troca o código do link de calendário (desliga o antigo)
     💰 Pagamentos (só admin; regras em lib/caixa.js):
       "receber" {id, i, v, dia, desfazer}  recebeu o pagamento da tarefa (i = -1) ou do passo i → entra no Caixa
                                    (assinatura: marca pago em /assinaturas/; dívida de outra tarefa: marca lá também;
                                     parcela da loja Sports: dá a baixa na encomenda de lá)
       "lancar" {lanc}  "apagarLanc" {id}   lançamento à mão no caixa (entrada ou saída; pago:false = conta para o dia) / apagar
       "pagoLanc" {id, pago, dia, mes}      conta do caixa geral que aconteceu (ou volta a ficar em aberto)
                                    tarefa com pag.tipo "pagar": ✓ Paguei lança uma saída
       GET ?caixa=AAAA-MM            o financeiro geral do mês (lib/financeiro.js): entradas e saídas de todo o site,
                                    por área, os 12 meses do ano e o que está em aberto a receber e a pagar
       "ext" {item, op, ...}        mexe, sem sair da agenda, no que vem de outras páginas:
                                    item "evt-<evento>-<tarefa>" (tarefa de evento), "pis-<dia>" (Piscina, só admin),
                                    "at-<id>" (atendimento, só admin)
                                    op "feito" {feito, naoFez} · "nota" {nota} · "mover" {dia, ini, fim} · "passo" {i, f} (Piscina)
                                    Operador(a) nas tarefas de evento segue as mesmas regras do painel (lib/operador.js).
   Regras: lib/agenda.js. Tarefa 🔒 particular do Farley aparece para os outros só como "Ocupado".
   ========================================================= */

import { respostaGuardada } from "../../lib/memo.js";
import { tarefasAssinaturas } from "../../lib/assinaturas-tarefas.js";
import { sincronizarAssinKV } from "../../lib/assinaturas-fin.js";
import { conferirAcesso, json, lerUsuarios, nomeAdmin } from "../../lib/acesso.js";
import { responsavel } from "../../lib/operador.js";
import {
    CH_DADOS, CH_CONFIG, CH_PISCINA, ID_OK, semearAssinaturas, migrarManutencao, MAX_TAREFAS, novoId, novoCodigo, ler, gravar, lerDados,
    limparLista, limparTarefa, semearVendas, limparPasso, proximaVez, serie, hojeBrasilia, itensExternos, esconderPrivada, ehParticular, CAMPOS_PG, acertarPiscinaEventos,
    tempoLimpo, tempoMudar, statusDe, piscinaNoEvento, tarefaParaEvento, eventoPorNome, RESERVAS_PADRAO, limparReservas, semearMissa, semearPiscina, proximaForaDoMes, sincronizarVencAssin, tarefasDosEventos,
    dia15Renovacao, adiarSenhasAssin, usarFeriados, ajustarUtil, chaveHora, usarStatus, statusAtuais, listaStatus, setFundo, CH_EXT_AJ, CH_SPORTS, lerDatasSports, limparAg
} from "../../lib/agenda.js";
import { feriadosDe, anosPara, limparLocais, FERIADOS_LOCAIS_PADRAO } from "../../lib/feriados.js";
import { fluxo } from "../../lib/financeiro.js";
import { esquecer as esquecerVinc } from "../../lib/vinculo.js";
import { iniciarMetasDoMes, chaveMetaTarefa, metaDaTarefa } from "../../lib/metas-tarefas.js";
import { lerFin, gravarFin } from "../../lib/fin-config.js";
import { backupDiario, backupAntes, listarBackups, tarefasDoBackup } from "../../lib/backup.js";
import { chaves as chavesAt } from "../../lib/atendimentos.js";
import { lerLista as lerListaManut, lerCompras as lerComprasManut } from "../../lib/manutencao.js";
import { lerCaixa, gravarCaixa, novoLanc, valor as valorR, AREAS, pagarAssin, desfazerAssin, recebidoAssinMeses, passosPendentes, devedoresAssin, combinarAssin, slug as slugCx, receberSports, desfazerSports, receberCamisa, receberEncomenda, desfazerCamisa, recebidoSports } from "../../lib/caixa.js";
import { lerDados as lerAssin, gravarDados as gravarAssin } from "../../lib/assinaturas.js";
import { fotoCli, registrar as registrarCli } from "../../lib/clientes.js";
import { AGENTES, itensAgentes, CH_JCFG as CH_JCFG_R, configJarvis as configJarvisR } from "../../lib/zap-jarvis.js";
import { robosNaAgenda } from "../../lib/retorno-agenda.js";
import { sincronizarTudo as sincronizarSports } from "../../lib/sports.js";
import { horariosAuto } from "../../lib/horario-auto.js";
import { CH_RCFG, ROBOS as ROBOS_R, configRetorno, lerJ as lerJR, lerEstado as lerEstadoR, gravarEstado as gravarEstadoR, URL_PREVIA, assinAprov, tokenAprov, contexto as contextoR, situacao as situacaoR, aprovValida as aprovValidaR, retornosDe as retornosDeR, regraH4 as regraH4R, agoraBRT as agoraBRTR } from "../../lib/zap-retorno.js";
import { CHAVE_CONFIG as ZAP_CFG, lerJSON as lerJSONZ, configPadrao as zapPadrao } from "../../lib/zap.js";

function fotoMetas(tarefas) { var f = {}; (tarefas || []).forEach(function (t) { var k = chaveMetaTarefa(t); if (k) f[t.id] = k; }); return f; }
var DIA_OK = /^\d{4}-\d{2}-\d{2}$/;
var SO_ADMIN = { erro: "🔒 Só o administrador (Farley) pode fazer isso.", codigo: "operador" };
var NAO_SUA = { erro: "🔒 Essa tarefa é do Farley. Você muda as tarefas que criou e as que estão com você (ou com os dois).", codigo: "operador" };
var SUMIU = { erro: "Essa tarefa não existe mais. Atualize a página." };

/* A piscina dentro do cronograma dos eventos acompanha o que foi mudado pela agenda (17/dez/2026) */
/* ⏱️ Cronômetro de uma tarefa de evento no KV "tempos" (o mesmo do ▶ Começar do painel dos eventos) */
async function tempoNoEvento(env, evId, t, op, agora) {
    var tt = await ler(env, "tempos", {});
    if (!tt || typeof tt !== "object" || Array.isArray(tt)) tt = {};
    var m = tt[evId] = tt[evId] || {}, antes = m[t.id] || {};
    if (op === "pausar" && !antes.rodando) return false;
    var nx = tempoMudar(antes, op, agora);
    if (nx) { nx.t = String(t.t || "").slice(0, 160); if (antes.plan != null) nx.plan = antes.plan; nx.em = agora; m[t.id] = nx; }
    else delete m[t.id];
    if (!Object.keys(m).length) delete tt[evId];
    await env.DADOS.put("tempos", JSON.stringify(tt));
    return true;
}
/* 🎉 "Colocar em um evento?": grava a tarefa no cronograma do evento. Devolve { ev, item } ou { erro } */
async function moverParaEvento(env, t, evId) {
    var evs = await ler(env, "eventos", []), ev = (Array.isArray(evs) ? evs : []).filter(function (e) { return e && e.id === evId; })[0];
    var r = tarefaParaEvento(t, ev);
    if (r.erro) return r;
    var tEv = await ler(env, "tarefas", {});
    if (!tEv || typeof tEv !== "object" || Array.isArray(tEv)) tEv = {};
    var c = tEv[evId];
    if (!c || !Array.isArray(c.itens)) return { erro: "As tarefas desse evento ainda não foram montadas. Abra o evento no painel, aba Tarefas, e salve uma vez." };
    if (c.itens.some(function (x) { return x && !x.feito && chaveT(x.t) === chaveT(r.item.t) && x.dia === r.item.dia; })) return { ev: ev, item: null, ja: true };
    c.itens.push(r.item);
    c.itens.sort(function (a, b) { return String(a.dia + (a.ini || "")).localeCompare(String(b.dia + (b.ini || ""))); });
    await gravar(env, "tarefas", tEv);
    await env.DADOS.put("versao", Date.now().toString(36));     // o painel dos eventos aberto junta sozinho
    return { ev: ev, item: r.item };
}
function chaveT(x) { return String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
async function piscinaNosEventos(env, pm) {
    try {
        var pc = await ler(env, "piscina:config", {}), evs = await ler(env, "eventos", []), tEv = await ler(env, "tarefas", {});
        if (!tEv || typeof tEv !== "object") return 0;
        if (pm === undefined) pm = await ler(env, CH_PISCINA, {});
        var n = acertarPiscinaEventos(evs, tEv, pm || {}, (pc && pc.inicioSemana1) || "", hojeBrasilia());
        if (n) {
            await gravar(env, "tarefas", tEv);
            await env.DADOS.put("versao", Date.now().toString(36));     // o painel dos eventos aberto junta sozinho
        }
        return n;
    } catch (e) { return 0; }
}

/* Pessoas das assinaturas ainda em aberto em alguma tarefa 💰 Pagamentos pendentes (ref "as:<nome>") */
function refsAssinAbertas(dados) {
    var r = {};
    (dados.tarefas || []).forEach(function (t) {
        if (t.feito || !t.origem || t.origem.tipo !== "pagamentos") return;
        (t.sub || []).forEach(function (st) { if (!st.f && !st.pg && /^as:/.test(st.ref || "")) r[st.ref] = 1; });
    });
    return r;
}
function somaDias(dia, n) { var p = dia.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000).toISOString().slice(0, 10); }

/* ⚡ 02/jan/2027: o que só mostra (GET) fica guardado enquanto nada mudar no KV (lib/memo.js, plano grátis da Cloudflare) */
export async function onRequest(context) {
    if (context.request.method === "GET") return respostaGuardada(context, calcular);
    return calcular(context);
}
async function calcular(context) {
    var env = context.env, request = context.request, url = new URL(request.url);
    setFundo(context.waitUntil ? context.waitUntil.bind(context) : null);
    /* ⏱️ 27/dez/2026: quanto cada parte levou (cabeçalho Server-Timing), para achar o que deixa a agenda lenta */
    var T0 = Date.now(), MARCAS = [];
    function tMarca(n) { MARCAS.push(n + ";dur=" + (Date.now() - T0)); }
    var acesso = await conferirAcesso(request, env);
    tMarca("acesso");
    if (acesso.erro) return json({ erro: acesso.erro, codigo: acesso.codigo }, acesso.status);
    if (!env.DADOS) return json({ erro: "O KV DADOS não está ligado ao projeto." }, 503);

    var ehAdmin = acesso.papel !== "operador";
    var eu = ehAdmin ? "admin" : String(acesso.uid || "");
    var autor = String(acesso.nome || (ehAdmin ? nomeAdmin(env) : "")).slice(0, 40);
    /* 👕 Etapas das encomendas da Sports viram tarefas (lib/sports.js; no máximo 1 vez a cada 2 min, antes de ler as tarefas) */
    /* ⚡ 27/dez/2026 (lentidão: a cada 2 minutos a agenda levava 6 a 7 segundos para abrir esperando a loja): agora roda por trás,
       sem a página esperar; as etapas novas aparecem na próxima vez que a agenda carregar. */
    if (ehAdmin && request.method === "GET" && context.waitUntil) context.waitUntil(sincronizarSports(env, false).catch(function () {}));
    /* ⚡ 27/dez/2026: as leituras do começo saem juntas (antes, uma depois da outra) */
    var pConfig = ler(env, CH_CONFIG, {}), pUsuarios = lerUsuarios(env), pFotos = ler(env, "perfil:fotos", {});
    pConfig.catch(function () {}); pUsuarios.catch(function () {}); pFotos.catch(function () {});
    var dados = await lerDados(env);
    tMarca("dados");
    /* 💾 Backup diário no R2 (lib/backup.js): no primeiro acesso do Farley no dia, por trás */
    if (ehAdmin && request.method === "GET" && context.waitUntil) context.waitUntil(backupDiario(env, hojeBrasilia()));
    /* 🕘 Histórico das tarefas (Farley, 26/dez/2026: "eu tinha pedido um local de histórico"): fotografia de como estava cada tarefa;
       ao gravar, quem mudou ou sumiu vai para agenda:hist com a versão de antes (as últimas 500, até 90 dias). */
    var fotoHist = {};
    dados.tarefas.forEach(function (t) { if (t && t.id) fotoHist[t.id] = JSON.stringify(t); });
    async function gravarHist() {
        try {
            var agoraH = Date.now(), atuais = {}, novos = [];
            dados.tarefas.forEach(function (t) { if (t && t.id) atuais[t.id] = t; });
            Object.keys(fotoHist).forEach(function (id) {
                var cur = atuais[id], antesJ = fotoHist[id];
                if (cur && JSON.stringify(cur) === antesJ) return;
                var an = JSON.parse(antesJ);
                novos.push({ em: agoraH, por: typeof autor !== "undefined" ? autor : "", quem: typeof eu !== "undefined" ? eu : "", acao: typeof acao !== "undefined" && acao ? acao : "automático", tipo: cur ? "mudou" : "apagou", id: id, t: an.t || "", antes: an });
            });
            if (!novos.length) return;
            var hs = (await ler(env, "agenda:hist", [])) || [];
            /* a mesma tarefa mudada de novo em menos de 3 minutos (ex.: arrastando): fica só a primeira versão */
            novos = novos.filter(function (n) { return n.acao !== "tempo" && (n.tipo === "apagou" || !hs.some(function (h) { return h.id === n.id && h.tipo === "mudou" && agoraH - h.em < 3 * 60 * 1000; })); });
            if (!novos.length) return;
            hs = novos.concat(hs).filter(function (h) { return agoraH - h.em < 90 * 864e5; }).slice(0, 500);
            await gravar(env, "agenda:hist", hs);
        } catch (eH) {}
        fotoHist = {};
        dados.tarefas.forEach(function (t) { if (t && t.id) fotoHist[t.id] = JSON.stringify(t); });
    }
    var config = await pConfig;
    /* 🖼️ Fotos de perfil (functions/api/perfil-foto.js): quem tem foto e a versão dela */
    async function lerFotosPerfil() { try { return (await pFotos) || {}; } catch (e) { return {}; } }
    if (!config.ics || typeof config.ics !== "object") config.ics = {};
    /* 🚦 Status cadastrados (tela 🚦 Status da agenda; lib/agenda.js listaStatus) */
    usarStatus(config.status);
    /* 🎉 Feriados (lib/feriados.js): nacionais + Ipatinga (lista em config.feriados; sem ela, o padrão de Ipatinga) */
    var ferLocais = Array.isArray(config.feriados) ? config.feriados : FERIADOS_LOCAIS_PADRAO;
    var feriados = [];
    try { feriados = await feriadosDe(env, anosPara(url.searchParams.get("de"), url.searchParams.get("ate"), hojeBrasilia()), ferLocais); } catch (e) {}
    usarFeriados(feriados);

    var usuarios = await pUsuarios;
    tMarca("usuarios");
    var pessoas = [{ id: "admin", nome: nomeAdmin(env) }].concat(usuarios.map(function (u) { return { id: u.id, nome: u.nome || u.id }; }))
        /* 🤖 Os agentes do WhatsApp automático (24/dez/2026): Sexta-feira (eventos) e Jarvis (empresas). Não entram no site;
           aparecem na agenda com o que vão mandar (lib/zap-jarvis.js itensAgentes) e podem ser responsáveis de uma tarefa. */
        .concat(AGENTES.filter(function (a) { return !usuarios.some(function (u) { return u.id === a.id; }); }));

    function partic(t) { return ehParticular(t, dados.listas); }
    function visivel(t) { return ehAdmin || !partic(t) ? t : esconderPrivada(t); }
    function podeEditar(t) { return ehAdmin || (!partic(t) && (t.criadoPor === eu || t.resp === eu || t.resp === "ambos" || (t.resps || []).some(function (r) { return r && r.q === eu; }))); }
    function podeApagar(t) { return ehAdmin || (!partic(t) && t.criadoPor === eu); }
    function listasDe() { return ehAdmin ? dados.listas : dados.listas.filter(function (l) { return !l.particular; }); }

    /* 🔀 passa tudo de gDe para gPara (tarefas + subcategorias) e apaga gDe */
    function juntar(gDe, gPara) {
        var chJ = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); };
        if (!Array.isArray(gPara.subs)) gPara.subs = [];
        var mapa = {};
        (gDe.subs || []).forEach(function (s) {
            var ja = gPara.subs.filter(function (x) { return chJ(x.nome) === chJ(s.nome); })[0];
            if (!ja && gPara.subs.length < 30) { ja = { id: s.id, nome: s.nome }; gPara.subs.push(ja); }
            mapa[s.id] = ja ? ja.id : "";
        });
        var movidas = 0;
        dados.tarefas.forEach(function (t) {
            if (t.lista !== gDe.id) return;
            t.lista = gPara.id; t.subcat = mapa[t.subcat] || ""; movidas++;
        });
        dados.listas = dados.listas.filter(function (l) { return l !== gDe; });
        Object.keys(dados.ocultas).forEach(function (k) { dados.ocultas[k] = dados.ocultas[k].filter(function (x) { return x !== gDe.id; }); });
        return movidas;
    }
    /* Uma vez só (Farley, 15/dez/2026): o grupo "Azul Marinho" que veio do To Do é todo de Informática → passa tudo para 💻 Informática */
    if (ehAdmin && !(dados.feitos || {}).amInfo) {
        var chM = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); };
        var gAM = dados.listas.filter(function (l) { return chM(l.nome) === "azul marinho"; })[0], gInf = dados.listas.filter(function (l) { return chM(l.nome) === "informatica"; })[0];
        if (gAM && gInf && gAM !== gInf) {
            juntar(gAM, gInf);
            dados.feitos = Object.assign({}, dados.feitos, { amInfo: Date.now() });
            await salvar();
        }
    }

    /* Uma vez só (Farley, 17/dez/2026): a Manutenção da casa vira tarefas (Casa e Compras › Casa) */
    if (!(dados.feitos || {}).manut) {
        try {
            var mServ = await lerListaManut(env), mComp = await lerComprasManut(env, mServ);
            var mN = migrarManutencao(dados, mServ, mComp);
            dados.feitos = Object.assign({}, dados.feitos, { manut: Date.now(), manutN: mN });
            await salvar();
        } catch (e) {}
    }
    /* Uma vez só (Farley, 17/dez/2026): acerta a piscina dos eventos com o que já tinha sido mudado pela agenda */
    if (ehAdmin && !(dados.feitos || {}).pisEv) {
        var nPis = await piscinaNosEventos(env);
        dados.feitos = Object.assign({}, dados.feitos, { pisEv: Date.now(), pisEvN: nPis });
        await salvar();
    }
    /* Uma vez só (Farley, 17/dez/2026): a tarefa "tia, cadeirinha e mesas, criança Lucas" criada na agenda vai para o mesversário */
    var movEv = [];
    if (ehAdmin && !(dados.feitos || {}).tiaEv) {
        var evM = eventoPorNome(await ler(env, "eventos", []), /m[eê]s ?vers|mesvers/, hojeBrasilia()), nMov = 0;
        if (evM) {
            var alvos = dados.tarefas.filter(function (t) { var k = chaveT(t.t); return !t.feito && !t.repete && (/cadeirinh/.test(k) && /mesa|\btia\b/.test(k) || /crianca.*lucas|lucas.*crianca/.test(k)); });
            for (var ia = 0; ia < alvos.length; ia++) {
                var tA = Object.assign({}, alvos[ia]);
                if (!tA.ag && !tA.prazo) tA.prazo = evM.data;
                var rM = await moverParaEvento(env, tA, evM.id);
                if (rM.erro) continue;
                dados.tarefas = dados.tarefas.filter(function (t) { return t !== alvos[ia]; });
                movEv.push({ t: alvos[ia].t, ev: String(evM.titulo || "") }); nMov++;
            }
        }
        dados.feitos = Object.assign({}, dados.feitos, { tiaEv: Date.now(), tiaEvN: nMov });
        await salvar();
    }
    /* Uma vez só (Farley, 28/dez/2026): grupo 🛒 Vendas com os canais (lib/agenda.js semearVendas) */
    if (ehAdmin && !(dados.feitos || {}).vendasV1) {
        semearVendas(dados);
        dados.feitos = Object.assign({}, dados.feitos, { vendasV1: Date.now() });
        await salvar();
    }
    /* Uma vez só (Farley, 17/dez/2026): a missa de domingo vira tarefa que repete toda semana */
    if (ehAdmin && !(dados.feitos || {}).missa) {
        semearMissa(dados, autor);
        dados.feitos = Object.assign({}, dados.feitos, { missa: Date.now() });
        await salvar();
    }
    /* Uma vez só (Farley, 26/dez/2026, "Pagamentos dia 06 ao dia 10" às 13:00 em vez de 13:30): a 1ª versão do horário por dia
       guardava todos os dias com o mesmo horário; quando todos são iguais, o horário por dia sai e vale o horário de cima da tarefa. */
    if (ehAdmin && !(dados.feitos || {}).rhFix1) {
        var nRh = 0;
        dados.tarefas.forEach(function (t) {
            if (!t.repHoras) return;
            var vs = {}; Object.keys(t.repHoras).forEach(function (k) { var h = t.repHoras[k] || {}; vs[(h.ini || "") + "|" + (h.fim || "")] = 1; });
            if (Object.keys(vs).length <= 1 && Object.keys(t.repHoras).length >= (t.repDias || []).length) { delete t.repHoras; nRh++; }
        });
        dados.feitos = Object.assign({}, dados.feitos, { rhFix1: Date.now(), rhFix1N: nRh });
        await salvar();
    }
    /* Uma vez só (Farley, 26/dez/2026): "🎯 Iniciar metas do mês" no domingo antes de cada promoção da Shopee (lib/metas-tarefas.js) */
    if (ehAdmin && !(dados.feitos || {}).iniMetas) {
        iniciarMetasDoMes(dados, limparTarefa, novoId, autor, hojeBrasilia());
        dados.feitos = Object.assign({}, dados.feitos, { iniMetas: Date.now() });
        await salvar();
    }
    /* Uma vez só (Farley, 27/dez/2026): o que ele já tinha mudado nas tarefas de meta (nome e passos) vai para a meta do Financeiro.
       Ex.: a tarefa da meta "Refletores" virou "🎯 Iluminação" com 8 passos. Aqui não tira nenhum item da meta (só junta). */
    if (ehAdmin && !(dados.feitos || {}).metaEspelho) {
        try {
            var cfgE = await lerFin(env), mudouE = false;
            dados.tarefas.forEach(function (t) { if (chaveMetaTarefa(t) && metaDaTarefa(cfgE, t, true)) mudouE = true; });
            if (mudouE) await gravarFin(env, cfgE);
            dados.feitos = Object.assign({}, dados.feitos, { metaEspelho: Date.now() });
            await salvar();
        } catch (e) {}
    }
    /* Uma vez só (Farley, 26/dez/2026): a rotina da Piscina vira tarefas normais (editar dia, horário, passos e repetição) */
    if (ehAdmin && !(dados.feitos || {}).pisTarefas) {
        var pcS = await ler(env, "piscina:config", {}) || {}, nPisT = semearPiscina(dados, autor, pcS.inicioSemana1, await ler(env, CH_PISCINA, {}));
        dados.feitos = Object.assign({}, dados.feitos, { pisTarefas: Date.now(), pisTarefasN: nPisT });
        await salvar();
        pcS.tarefas = true; await gravar(env, "piscina:config", pcS);
    }
    /* Uma vez só (Farley, 16/dez/2026): lembretes do ano das assinaturas viram tarefas anuais no grupo 📺 Assinaturas */
    if (ehAdmin && !(dados.feitos || {}).assinAnuais) {
        semearAssinaturas(dados, autor);
        dados.feitos = Object.assign({}, dados.feitos, { assinAnuais: Date.now() });
        await salvar();
    }
    /* Uma vez só (Farley, 23/dez/2026): senhas, links e e-mails das assinaturas ficam para 15/jan, depois que o pagamento cai.
       Antes de gravar, guarda como as tarefas estavam em "agenda:backup:assinJan15". */
    if (ehAdmin && !(dados.feitos || {}).assinJan15) {
        var alvo15 = dia15Renovacao(hojeBrasilia());
        var copias15 = adiarSenhasAssin(dados, alvo15);
        if (copias15.length) await env.DADOS.put("agenda:backup:assinJan15", JSON.stringify({ em: Date.now(), alvo: alvo15, tarefas: copias15 }));
        dados.feitos = Object.assign({}, dados.feitos, { assinJan15: Date.now(), assinJan15N: copias15.length });
        await salvar();
    }
    /* 💰 Todo mês, a partir do dia 10 (Farley, 16/dez/2026): a tarefa "Pagamentos pendentes" com um passo por pessoa devendo
       (assinaturas, pagamentos de tarefas e parcelas da loja Sports). Criada uma vez por mês (dados.feitos.ppAAAAMM). */
    var hjP = hojeBrasilia(), chPP = "pp" + hjP.slice(0, 4) + hjP.slice(5, 7);
    if (ehAdmin && +hjP.slice(8) >= 10 && !(dados.feitos || {})[chPP]) {
        var marca = {}; marca[chPP] = Date.now();
        if (!dados.tarefas.some(function (t) { return t.origem && t.origem.tipo === "pagamentos" && t.origem.id === chPP; })) {
            var fimMes = new Date(Date.UTC(+hjP.slice(0, 4), +hjP.slice(5, 7), 0)).toISOString().slice(0, 10);
            var asP = null; try { asP = await lerAssin(env); } catch (e) {}
            var psP = await passosPendentes(env, dados, asP || {}, fimMes);
            /* 📅 Cada pessoa das assinaturas vira um item na agenda no dia 10 (Farley, 24/dez/2026): dá para mudar o dia
               de uma pessoa só (pediu outro prazo). Quem ainda está aberta numa tarefa de antes (outro dia combinado)
               NÃO entra de novo, para não ser cobrada em dobro. */
            var jaAbertos = refsAssinAbertas(dados);
            psP = psP.filter(function (x) { return !/^as:/.test(x.ref || "") || !jaAbertos[x.ref]; });
            psP.forEach(function (x) { if (/^as:/.test(x.ref || "") && !x.dia) x.dia = hjP; });
            if (psP.length) {
                var MESES_N = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
                var tot = psP.reduce(function (a, x) { return a + (x.v || 0); }, 0);
                var tp = limparTarefa({ t: "💰 Pagamentos pendentes de " + MESES_N[+hjP.slice(5, 7) - 1], lista: "geral", prio: 3, flag: true, resp: "admin", prazo: hjP,
                    nota: "Criada sozinha todo mês no dia 10. Total: R$ " + tot.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".") + ".\nMarque o passo quando a pessoa pagar: o valor entra no 💰 Caixa (as assinaturas ficam pagas em /assinaturas/). O 📲 abre a cobrança no WhatsApp.",
                    sub: psP, origem: { tipo: "pagamentos", id: chPP } });
                tp.id = novoId(); tp.criadoPor = "admin"; tp.autor = autor; tp.criadoEm = Date.now(); tp.feito = false;
                dados.tarefas.push(tp);
            }
        }
        dados.feitos = Object.assign({}, dados.feitos, marca);
        await salvar();
    }
    /* Uma vez só (Farley, 24/dez/2026): nas tarefas 💰 Pagamentos pendentes abertas, cada pessoa das assinaturas ainda
       em aberto ganha o dia da tarefa, para aparecer sozinha na agenda. Só põe a data; valores e pagamentos não mudam.
       Antes de gravar, guarda como estavam em "agenda:backup:ppDias". */
    if (ehAdmin && !(dados.feitos || {}).ppDias) {
        var copiasPP = [];
        dados.tarefas.forEach(function (t) {
            if (t.feito || !t.origem || t.origem.tipo !== "pagamentos") return;
            var antesPP = JSON.stringify(t), mudouPP = false;
            (t.sub || []).forEach(function (st) { if (!st.f && !st.pg && !st.dia && /^as:/.test(st.ref || "")) { st.dia = t.prazo || hjP; mudouPP = true; } });
            if (mudouPP) copiasPP.push(JSON.parse(antesPP));
        });
        if (copiasPP.length) await env.DADOS.put("agenda:backup:ppDias", JSON.stringify({ em: Date.now(), tarefas: copiasPP }));
        dados.feitos = Object.assign({}, dados.feitos, { ppDias: Date.now(), ppDiasN: copiasPP.length });
        await salvar();
    }
    /* 📺 Vencimento das assinaturas = tarefas normais (26/dez/2026, lib/agenda.js sincronizarVencAssin): acerta ao abrir a agenda */
    if (ehAdmin && request.method === "GET") {
        try {
            var asV = await lerAssin(env);
            if (asV && sincronizarVencAssin(dados, asV, autor, hojeBrasilia())) await salvar();
            /* 🔄 Renovação de cada assinatura, 🔔 lembrete antes do anual, 📣 pendentes e 📝 cadastro (30/dez/2026, lib/assinaturas-tarefas.js) */
            if (asV && tarefasAssinaturas(dados, asV, autor, hojeBrasilia())) await salvar();
            if (!config.vencTarefas) { config.vencTarefas = Date.now(); await gravar(env, CH_CONFIG, config); }
        } catch (e) {}
    }
    /* 🕒 29/dez/2026 (Farley: "esses itens reservados na agenda não ficariam como o dia todo, e sim pegariam horários da agenda";
       "Já corrige para qualquer outro item que tiver registrado assim"): o que é dele e está sem horário ganha o primeiro horário
       vago (seg a sex 20h ou 21h; sem vaga, dia seguinte), uma vez só. Regras em lib/horario-auto.js. */
    if (ehAdmin && request.method === "GET") {
        try { if (await horariosAuto(env, dados)) await salvar(); } catch (e) {}
    }
    /* 🔄 Pagou pela página das assinaturas (💰 Pagou)? A pessoa sai da tarefa e da agenda (passo marcado "pago lá").
       Se voltar a dever lá (desmarcou), o passo volta. Não lança no caixa: o caixa das assinaturas soma de lá. */
    if (ehAdmin && dados.tarefas.some(function (t) { return !t.feito && t.origem && t.origem.tipo === "pagamentos" && (t.sub || []).some(function (st) { return /^as:/.test(st.ref || ""); }); })) {
        var asS = null; try { asS = await lerAssin(env); } catch (e) {}
        if (asS) {
            var devem = {}, mudouS = false;
            devedoresAssin(asS).forEach(function (p) { devem["as:" + slugCx(p.nome)] = p.total; });
            dados.tarefas.forEach(function (t) {
                if (t.feito || !t.origem || t.origem.tipo !== "pagamentos") return;
                (t.sub || []).forEach(function (st) {
                    if (!/^as:/.test(st.ref || "")) return;
                    if (!st.f && !st.pg && !devem[st.ref]) { st.f = true; st.pagoLa = hjP; mudouS = true; }
                    else if (st.f && st.pagoLa && devem[st.ref]) { st.f = false; delete st.pagoLa; mudouS = true; }
                    /* 💬 Valor combinado (ou desconto) mudado em /assinaturas/: o passo passa a cobrar o que ela deve lá */
                    if (!st.f && !st.pg && devem[st.ref] && Math.abs((st.v || 0) - devem[st.ref]) >= 0.01) { st.v = devem[st.ref]; mudouS = true; }
                });
            });
            if (mudouS) await salvar();
        }
    }
    /* 💰 Caixa de um mês: lançamentos, total por área e as assinaturas recebidas no mês */
    async function resumoCaixa(mes) {
        if (!/^\d{4}-\d{2}$/.test(mes)) mes = hojeBrasilia().slice(0, 7);
        return fluxo(env, dados, mes, hojeBrasilia());
    }
    async function resposta(extra) {
        var hoje = hojeBrasilia();
        /* ⚡ Resposta leve (Farley, 26/dez/2026: "salvar e concluir demoram"): depois de salvar/concluir/marcar uma tarefa, a página
           já tem o que vem das outras páginas (eventos, piscina, assinaturas, loja, financeiro...). Com {leve: true} volta só
           tarefas e grupos, sem ler tudo de novo; a página atualiza o resto por trás. */
        if (request.method === "POST" && typeof corpo !== "undefined" && corpo && corpo.leve === true) {
            var raL = {}; if (ehAdmin) { try { raL = await robosNaAgenda(env, dados.tarefas); } catch (eR) {} }
            return json(Object.assign({ ok: true, leve: true, status: statusAtuais(), listas: listasDe(), ocultas: dados.ocultas[eu] || [], tarefas: dados.tarefas.map(visivel), robosAg: raL, hoje: hoje }, movEv.length ? { movEv: movEv } : {}, extra || {}));
        }
        var de = DIA_OK.test(url.searchParams.get("de") || "") ? url.searchParams.get("de") : somaDias(hoje, -7);
        var ate = DIA_OK.test(url.searchParams.get("ate") || "") ? url.searchParams.get("ate") : somaDias(hoje, 70);
        if (ate < de || ate > somaDias(de, 400)) ate = somaDias(de, 70);
        var mudouCfg = false;
        if (!config.ics[eu]) { config.ics[eu] = novoCodigo(); mudouCfg = true; }
        if (ehAdmin && !config.ics.geral) { config.ics.geral = novoCodigo(); mudouCfg = true; }
        if (mudouCfg) await gravar(env, CH_CONFIG, config);
        var ics = {};
        if (ehAdmin) pessoas.forEach(function (p) { if (config.ics[p.id]) ics[p.id] = config.ics[p.id]; });
        else ics[eu] = config.ics[eu];
        if (ehAdmin) ics.geral = config.ics.geral;
        var pix = null;
        if (ehAdmin) { try { var asx = await lerAssin(env); if (asx && asx.pix && asx.pix.chave) pix = asx.pix; } catch (e) {} }
        var eventosL = [];
        if (ehAdmin) { var evsR = await ler(env, "eventos", []); eventosL = (Array.isArray(evsR) ? evsR : []).filter(function (e) { return e && e.id && (e.data || "9") >= hoje; })     // só os que ainda não aconteceram (Farley, 17/dez)
            .sort(function (a, b) { return String(a.data || "").localeCompare(String(b.data || "")); }).slice(0, 40).map(function (e) { return { id: e.id, titulo: String(e.titulo || e.id).slice(0, 80), data: e.data || "" }; }); }
        if (movEv.length) extra = Object.assign({}, extra, { movEv: movEv });
        /* 🎉 Lista geral de Eventos pede também as tarefas de dentro de cada evento (?tev=1) */
        if (url.searchParams.get("tev") === "1") { try { extra = Object.assign({}, extra, { tarefasEv: await tarefasDosEventos(env, hoje) }); } catch (e) { extra = Object.assign({}, extra, { tarefasEv: [] }); } }
        tMarca("antes");
        var juntos = await Promise.all([itensExternos(env, de, ate, ehAdmin), ehAdmin ? itensAgentes(env, de, ate) : [], lerFotosPerfil(), ehAdmin ? robosNaAgenda(env, dados.tarefas).catch(function () { return {}; }) : {}]);
        var extI = juntos[0], extA = juntos[1], fotosP = juntos[2], robosAg = juntos[3]; tMarca("externos");
        var respG = json(Object.assign({ status: statusAtuais(), pix: pix, eventos: eventosL, feriados: feriados, ferLocais: ferLocais, reservas: ehAdmin ? (Array.isArray(config.reservas) ? config.reservas : RESERVAS_PADRAO) : [],
            ok: true, listas: listasDe(), ocultas: dados.ocultas[eu] || [], tarefas: dados.tarefas.map(visivel), robosAg: robosAg,
            externos: extI.concat(extA), de: de, ate: ate, hoje: hoje,
            pessoas: pessoas, papel: ehAdmin ? "admin" : "operador", eu: eu, ics: ics, fotos: fotosP
        }, extra || {}));
        try { respG.headers.set("Server-Timing", MARCAS.join(", ")); } catch (eH) {}
        return respG;
    }

    if (request.method === "GET") {
        if (url.searchParams.get("resumo")) {
            var hj = hojeBrasilia();
            var minhas = dados.tarefas.filter(function (t) { return !t.feito && (t.resp === eu || t.resp === "ambos" || (!t.resp && ehAdmin)); });
            var ext = (await itensExternos(env, hj, hj, ehAdmin)).filter(function (x) { return !x.feito && (x.quem === eu || x.quem === "ambos"); });
            var hojeT = minhas.filter(function (t) { return (t.ag && t.ag.dia === hj) || (!t.ag && t.prazo === hj); });
            var atras = minhas.filter(function (t) { var d = t.ag ? t.ag.dia : t.prazo; return d && d < hj; });
            var prox = hojeT.map(function (t) { return { t: visivel(t).t, ini: (t.ag && t.ag.ini) || t.prazoHora || "" }; })
                .concat(ext.map(function (x) { return { t: x.t, ini: x.ini }; }))
                .sort(function (a, b) { return (a.ini || "99") < (b.ini || "99") ? -1 : 1; }).slice(0, 4);
            return json({ ok: true, nome: autor, hoje: hojeT.length + ext.length, atrasadas: atras.length, abertas: minhas.length, proximos: prox });
        }
        if (url.searchParams.get("caixa")) {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            return json(await resumoCaixa(String(url.searchParams.get("caixa"))));
        }
        return resposta();
    }
    if (request.method !== "POST") return json({ erro: "Método não permitido." }, 405);

    var corpo = {};
    try { corpo = await request.json(); } catch (e) { return json({ erro: "Envio inválido." }, 400); }
    var acao = String(corpo.acao || ""), agora = Date.now();
    /* 💾 antes de mudança grande, uma cópia das tarefas no R2 */
    if (ehAdmin && /^(importar|juntarListas|apagarLista)$/.test(acao)) await backupAntes(env, acao, dados);
    /* 👥 Clientes: fotografia antes da mudança; salvar() escreve no histórico do cliente o que mudou */
    var antesCli = fotoCli(dados.tarefas);
    /* 📋→🎯 fotografia das tarefas de meta (nome e passos): mudou aqui, a meta do Financeiro fica igual (lib/metas-tarefas.js metaDaTarefa) */
    var antesMeta = fotoMetas(dados.tarefas);
    function achar(id) { id = String(id || ""); return ID_OK.test(id) ? dados.tarefas.findIndex(function (t) { return t.id === id; }) : -1; }
    function listaExiste(id) { return listasDe().some(function (l) { return l.id === id; }); }
    function pessoaExiste(id) { return id === "ambos" || pessoas.some(function (p) { return p.id === id; }); }
    async function salvar() {
        await gravar(env, CH_DADOS, dados);
        await gravarHist();
        if (antesCli) { await registrarCli(env, antesCli, dados.tarefas, Date.now(), autor, acao); antesCli = fotoCli(dados.tarefas); }
        if (antesMeta) { await espelharMetas(antesMeta); antesMeta = fotoMetas(dados.tarefas); }
    }
    async function espelharMetas(foto) {
        var mudadas = dados.tarefas.filter(function (t) { var k = chaveMetaTarefa(t); return k && foto[t.id] !== undefined && foto[t.id] !== k; });
        if (!mudadas.length) return;
        try {
            var cfgM = await lerFin(env), mudouM = false;
            mudadas.forEach(function (t) { if (metaDaTarefa(cfgM, t)) mudouM = true; });
            if (mudouM) await gravarFin(env, cfgM);
        } catch (e) {}
    }
    function conferirSub(t) {
        var l = dados.listas.filter(function (x) { return x.id === t.lista; })[0];
        if (!t.subcat || !l || !(l.subs || []).some(function (s) { return s.id === t.subcat; })) t.subcat = "";
        /* Outros grupos: só os que existem (e o subgrupo tem de ser daquele grupo) */
        if (t.outras) {
            t.outras = t.outras.filter(function (o) { return listaExiste(o.lista); }).map(function (o) {
                var lo = dados.listas.filter(function (x) { return x.id === o.lista; })[0];
                return { lista: o.lista, subcat: o.subcat && lo && (lo.subs || []).some(function (s) { return s.id === o.subcat; }) ? o.subcat : "" };
            });
            if (!t.outras.length) delete t.outras;
        }
    }

    /* 💰 O que já foi recebido não se perde ao editar: volta do que estava gravado (pelo texto do passo) */
    function manterPagos(antes, e) {
        if (antes.pag && antes.pag.pg) {
            e.pag = Object.assign({}, e.pag || antes.pag);
            CAMPOS_PG.forEach(function (k) { if (antes.pag[k] !== undefined) e.pag[k] = antes.pag[k]; });
        }
        var usados = {};
        (e.sub || []).forEach(function (s, i) {
            var a = antes.sub && antes.sub[i] && antes.sub[i].t === s.t && antes.sub[i].pg ? i : -1;
            if (a < 0) (antes.sub || []).some(function (x, j) { if (x.pg && x.t === s.t && !usados[j]) { a = j; return true; } });
            if (a < 0 || usados[a]) return;
            usados[a] = 1;
            CAMPOS_PG.forEach(function (k) { if (antes.sub[a][k] !== undefined) s[k] = antes.sub[a][k]; });
            s.f = true;
        });
    }
    function itemPg(t, i) { return i < 0 ? t.pag : (t.sub || [])[i]; }
    /* Tira o "recebido" de tudo que aponta para esse lançamento (a tarefa e o passo do "Pagamentos pendentes") */
    function limparLanc(id) {
        dados.tarefas.forEach(function (t) {
            [t.pag].concat(t.sub || []).forEach(function (x, k) {
                if (!x || x.lanc !== id) return;
                delete x.pg; delete x.lanc; if (/^sp-/.test(id)) delete x.desf; if (k > 0) x.f = false;
            });
        });
    }

    /* 🔗 Apagou um lançamento que estava junto com um do banco (lib/vinculo.js): o do banco volta a aparecer */
    async function soltarJunto(cx, id) {
        var achou = false;
        cx.lanc.forEach(function (l) { if (l.junto === id) { delete l.junto; achou = true; } });
        if (achou) await esquecerVinc(env, function (k) { return k === "cx:" + id; });
    }

    /* ---------------- 💰 Pagamentos e caixa (só o admin) ---------------- */
    if (acao === "receber" || acao === "lancar" || acao === "apagarLanc" || acao === "pagoLanc") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var cx = await lerCaixa(env);
        if (acao === "lancar") {
            var nl0 = novoLanc(corpo.lanc || {}, autor);
            if (!nl0.v) return json({ erro: "Escreva o valor recebido." }, 400);
            if (!nl0.desc && !nl0.cli) return json({ erro: "Escreva de quem ou do que é." }, 400);
            cx.lanc.push(nl0); await gravarCaixa(env, cx);
            return json(Object.assign(await resumoCaixa(nl0.dia.slice(0, 7)), { lancou: nl0.id }));
        }
        if (acao === "pagoLanc") {
            /* conta marcada para um dia (pago:false) → aconteceu (ou volta a ficar em aberto) */
            var pl = cx.lanc.filter(function (l) { return l.id === corpo.id; })[0];
            if (!pl) return json({ erro: "Esse lançamento não existe mais." }, 404);
            if (corpo.pago === false) pl.pago = false;
            else { delete pl.pago; if (DIA_OK.test(corpo.dia || "")) pl.dia = corpo.dia; }
            await gravarCaixa(env, cx);
            if (/^as[pr]:/.test(pl.origem || "")) await sincronizarAssinKV(env, autor);   /* 📺 ✓ Recebi de uma assinatura: a pessoa fica paga lá também */
            return json(await resumoCaixa(String(corpo.mes || pl.dia.slice(0, 7))));
        }
        if (acao === "apagarLanc") {
            var ap = cx.lanc.filter(function (l) { return l.id === corpo.id; })[0];
            if (!ap) return json({ erro: "Esse lançamento não existe mais." }, 404);
            cx.lanc = cx.lanc.filter(function (l) { return l !== ap; }); await soltarJunto(cx, ap.id); await gravarCaixa(env, cx);
            limparLanc(ap.id); await salvar();
            return json(await resumoCaixa(String(corpo.mes || ap.dia.slice(0, 7))));
        }
        /* receber {id, i (-1 = o pagamento da tarefa), v, dia, desfazer} */
        var kr = achar(corpo.id);
        if (kr < 0) return json(SUMIU, 404);
        var tr = dados.tarefas[kr], ir = parseInt(corpo.i, 10); if (!(ir >= -1)) ir = -1;
        var it = itemPg(tr, ir);
        if (!it) return json({ erro: "Esse pagamento não existe mais. Atualize a página." }, 404);
        var dia = DIA_OK.test(corpo.dia || "") ? corpo.dia : hojeBrasilia();
        if (corpo.desfazer === true) {
            if (!it.pg) return resposta();
            if (it.desf && !Array.isArray(it.desf) && it.desf.spm) await desfazerCamisa(env, it.desf);
            else if (it.desf && !Array.isArray(it.desf) && it.desf.sp) await desfazerSports(env, it.desf);
            else if (it.desf) {
                var asD = await lerAssin(env);
                if (asD) { desfazerAssin(asD, it.desf); await gravarAssin(env, asD); await env.DADOS.put("assinaturas:rev", String((Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1)); }
            }
            /* 🔗 vinculado a um movimento do banco (lib/vinculo.js): o lançamento é o do banco, fica; só desliga */
            var lancB = it.lanc && cx.lanc.filter(function (l) { return l.id === it.lanc && /^banco:/.test(l.origem || ""); })[0];
            if (it.vincB || lancB || it.antigo) await esquecerVinc(env, function (k) { return k === "tf:" + tr.id + ":" + ir; });
            else if (it.lanc) { var idL = it.lanc; cx.lanc = cx.lanc.filter(function (l) { return l.id !== idL; }); await soltarJunto(cx, idL); await gravarCaixa(env, cx); limparLanc(idL); }
            delete it.pg; delete it.lanc; delete it.desf; delete it.vincB; delete it.antigo; if (ir >= 0) it.f = false;
            await salvar();
            return resposta({ recebido: false });
        }
        if (it.pg) return resposta({ recebido: true, ja: true });
        var v = valorR(corpo.v) || it.v || 0, ref = it.ref || "", msg = "", lanc = null;
        if (/^as:/.test(ref)) {
            /* 📺 Assinaturas: marca como pago lá (o caixa soma de lá, sem lançar aqui) */
            var asR = await lerAssin(env);
            if (!asR) return json({ erro: "Não achei as assinaturas." }, 404);
            var antesA = pagarAssin(asR, ref.slice(3));
            if (antesA.length) {
                await gravarAssin(env, asR);
                await env.DADOS.put("assinaturas:rev", String((Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1));
                it.desf = antesA;
            } else msg = "Já estava pago nas assinaturas.";
        } else if (/^sp:/.test(ref)) {
            /* 👕 Loja Sports: dá a baixa da parcela lá (o caixa soma de lá, sem lançar aqui) */
            var rs = await receberSports(env, ref, dia);
            if (rs.erro) return json({ erro: rs.erro }, 404);
            if (rs.ja) msg = "Essa parcela já estava recebida na loja Sports.";
            else it.desf = rs.desf;
        } else {
            if (!v) return json({ erro: "Escreva o valor recebido." }, 400);
            var mT = /^tf:([a-z0-9]{3,40}):(-?\d+)$/.exec(ref), fonte = mT ? dados.tarefas.filter(function (x) { return x.id === mT[1]; })[0] : null;
            var fi = fonte ? itemPg(fonte, +mT[2]) : null;
            if (fi && fi.pg) { msg = "Já estava recebido na tarefa \"" + fonte.t + "\"."; }
            else {
                /* 👕 Camisa: dá a baixa nas encomendas do cliente na loja Sports (o caixa soma de lá, sem lançar aqui) */
                var areaR = it.area || (fi && fi.area) || (tr.pag && tr.pag.area) || "outro", paga0 = ((fonte || tr).pag || {}).tipo === "pagar";
                /* 👕 Tarefa de uma encomenda da Sports (26/dez/2026): a baixa vai direto naquela encomenda */
                var donoT = fonte || tr, encT = donoT.origem && donoT.origem.tipo === "sports" ? String(donoT.origem.id || "") : "";
                var rc = { nada: true };
                if (encT && !paga0) { areaR = "camisas"; rc = await receberEncomenda(env, encT, v, dia, (donoT.pag || {}).forma); if (rc.erro) rc = { nada: true }; }
                if (rc.nada && areaR === "camisas" && !paga0) rc = await receberCamisa(env, v, it.tel || (fi && fi.tel) || ((fonte || tr).pag || {}).tel || "",
                    it.cli || (fi && fi.cli) || ((fonte || tr).pag || {}).cli || "", dia);
                if (!rc.nada) {
                    var idSp = "sp-" + Date.now().toString(36);
                    it.desf = rc.desf; it.lanc = idSp;
                    if (fi) { fi.pg = dia; fi.lanc = idSp; fi.desf = rc.desf; if (+mT[2] >= 0) fi.f = true; }
                    msg = "Baixa feita na loja Sports (encomenda nº " + rc.n.join(", nº ") + ").";
                } else {
                if (areaR === "camisas" && !paga0) msg = "Não achei encomenda em aberto desse cliente na loja Sports: lancei só no caixa.";
                var desc = fonte ? fonte.t + (+mT[2] >= 0 ? " · " + fonte.sub[+mT[2]].t : "") : ir >= 0 ? tr.t + " · " + it.t : tr.t;
                var paga = ((fonte || tr).pag || {}).tipo === "pagar";
                lanc = novoLanc({ tipo: paga ? "saida" : "entrada", dia: dia, v: v, area: it.area || (fi && fi.area) || (tr.pag && tr.pag.area) || "outro",
                    desc: String(desc).replace(/^[^\wÀ-ÿ]+/, ""), cli: it.cli || (fi && fi.cli) || (tr.pag && tr.pag.cli) || "", origem: fonte ? "tf:" + fonte.id + ":" + mT[2] : "tf:" + tr.id + ":" + ir }, autor);
                cx.lanc.push(lanc); await gravarCaixa(env, cx);
                it.lanc = lanc.id;
                if (fi) { fi.pg = dia; fi.lanc = lanc.id; if (+mT[2] >= 0) fi.f = true; }
                }
            }
        }
        it.pg = dia; if (ir >= 0) it.f = true;
        tr.editadoPor = autor; tr.editadoEm = agora;
        await salvar();
        return resposta({ recebido: true, msg: msg, lanc: lanc ? lanc.id : "" });
    }

    /* ---------------- Itens de outras páginas (eventos, Piscina, atendimentos) ---------------- */
    /* 📞 Cobrar retorno pelo robô (26/dez/2026, lib/zap-retorno.js): ver a conversa, recomeçar e ligar/desligar (só o Farley liga) */
    /* 📞 Cobrar retorno pelo robô (lib/zap-retorno.js): ver a conversa de cada robô, recomeçar e ligar/desligar cada robô (só o Farley liga) */
    /* ✅ Prévia da 1ª mensagem (27/dez/2026, lib/zap-retorno.js): o n8n escreve, o Farley aprova ou pede outra.
       "retornoPrevia" {robo, instr, seg:{nome, whats}, t, pend:[..]} → {texto, aprov:{texto, sig, tk, em}} (o aprov assinado volta
       na tarefa ao Aprovar). "retornoAprovar" {id, robo, aprov}: grava já na tarefa salva (se a pessoa e as instruções salvas batem). */
    if (acao === "retornoPrevia" || acao === "retornoAprovar") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var rbP = String(corpo.robo || "");
        if (ROBOS_R.indexOf(rbP) < 0) return json({ erro: "Escolha o robô (Bob ou H4)." }, 400);
        var zcP = zapPadrao(await lerJSONZ(env.DADOS, ZAP_CFG, null));
        if (!zcP.chave) return json({ erro: "O robô ainda não tem chave (página WhatsApp, Robôs)." }, 400);
        if (acao === "retornoAprovar") {
            var kA = achar(corpo.id);
            if (kA < 0) return json({ ok: true, salvo: false });
            var tA = dados.tarefas[kA], agA = tA.ags && tA.ags[rbP], apA = corpo.aprov || {};
            if (!agA || agA.faz !== "retorno" || apA.sig !== assinAprov(rbP, agA) || typeof apA.texto !== "string" || apA.tk !== await tokenAprov(zcP.chave, apA.sig, apA.texto))
                return json({ ok: true, salvo: false });
            agA.aprov = { texto: apA.texto, sig: apA.sig, tk: apA.tk, em: agora };
            tA.editadoPor = autor; tA.editadoEm = agora;
            await salvar();
            return json({ ok: true, salvo: true });
        }
        var agP = limparAg({ faz: "retorno", instr: corpo.instr, seg: corpo.seg }, rbP, false);
        if (!agP.seg.nome || !agP.seg.whats) return json({ erro: "Ponha o nome e o WhatsApp (com DDD) da pessoa primeiro." }, 400);
        var tP = { t: String(corpo.t || "").replace(/\s+/g, " ").trim().slice(0, 200), sub: (Array.isArray(corpo.pend) ? corpo.pend : []).slice(0, 30).map(function (x) { return { t: String(x || "").slice(0, 300) }; }) };
        /* Chama o n8n (até 2 tentativas: 502 ou sem resposta = tenta de novo, como o n8n pede). O erro volta com o motivo, para aparecer na prévia. */
        var corpoP = JSON.stringify({ agente: rbP, nome: agP.seg.nome, contexto: contextoR(tP, agP, rbP).slice(0, 8000) });
        var txP = "", erroP = "";
        for (var tent = 0; tent < 2 && !txP; tent++) {
            var ctlP = new AbortController(), tmP = setTimeout(function () { ctlP.abort(); }, 25000), rP = null, dP = {};
            try {
                rP = await fetch(env.N8N_PREVIA_URL || URL_PREVIA, { method: "POST", headers: { "Content-Type": "application/json", "x-zap-chave": zcP.chave }, body: corpoP, signal: ctlP.signal });
                var brutoP = await rP.text();
                try { dP = JSON.parse(brutoP); } catch (eJ) { dP = { erro: brutoP.slice(0, 160) }; }
            } catch (eP) { erroP = "o robô não respondeu (" + String(eP && eP.name === "AbortError" ? "demorou mais de 25 s" : (eP && eP.message) || eP).slice(0, 120) + ")"; }
            clearTimeout(tmP);
            if (!rP) continue;
            if (Array.isArray(dP)) dP = dP[0] || {};
            txP = rP.ok ? String((dP && (dP.texto || dP.text || dP.mensagem)) || "").replace(/\r/g, "").trim().slice(0, 2000) : "";
            if (txP) break;
            erroP = rP.status === 403 ? "o n8n recusou a chave do robô (403)" : rP.status === 404 ? "o fluxo da prévia no n8n não está ativo (404)"
                : "o n8n respondeu " + rP.status + (dP && dP.erro ? ": " + String(dP.erro).slice(0, 160) : rP.ok ? " sem o texto" : "");
            if (rP.status !== 502 && rP.status !== 504 && rP.status !== 500) break;
        }
        if (!txP) return json({ erro: "Não consegui gerar a prévia: " + erroP + "." }, 502);
        var sgP = assinAprov(rbP, agP);
        return json({ ok: true, texto: txP, aprov: { texto: txP, sig: sgP, tk: await tokenAprov(zcP.chave, sgP, txP), em: agora } });
    }
    if (acao === "retornoVer" || acao === "retornoZerar" || acao === "retornoCfg") {
        var cfgsR = (await lerJR(env.DADOS, CH_RCFG, null)) || {};
        var cfgsV = function () { var o = {}; ROBOS_R.forEach(function (rb) { o[rb] = configRetorno(cfgsR, rb); }); return o; };
        if (acao === "retornoCfg") {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            var rbC = String(corpo.robo || "");
            if (ROBOS_R.indexOf(rbC) < 0) return json({ erro: "Escolha o robô (Bob ou H4)." }, 400);
            var cAnt = configRetorno(cfgsR, rbC), tmp = {}; tmp[rbC] = Object.assign({}, cAnt, corpo.cfg || {});
            var cN = configRetorno(tmp, rbC);
            if (cN.modo === "ligado" && cAnt.modo !== "ligado") {
                if (String(corpo.confirma || "").trim().toUpperCase() !== "LIGAR") return json({ erro: "Para ligar de verdade, escreva LIGAR." }, 400);
                cN.ligadoEm = agora;
            }
            if (cN.modo === "teste" && !cN.numeroTeste) return json({ erro: "Ponha o número de teste (o seu WhatsApp)." }, 400);
            cfgsR[rbC] = cN;
            await env.DADOS.put(CH_RCFG, JSON.stringify(cfgsR));
            return json({ ok: true, cfgs: cfgsV() });
        }
        if (!corpo.id) return json({ ok: true, cfgs: cfgsV(), estados: {} });
        var kR = achar(corpo.id);
        if (kR < 0) return json(SUMIU, 404);
        if (!podeEditar(dados.tarefas[kR])) return json(NAO_SUA, 403);
        var estR = await lerEstadoR(env.DADOS);
        if (acao === "retornoZerar") {
            if (!ehAdmin) return json(SO_ADMIN, 403);
            var kZ = corpo.id + "~" + String(corpo.robo || ""), eZ = estR[kZ] || { log: [] };
            delete eZ.parado; delete eZ.comoParou; delete eZ.respondeu; delete eZ.reservado; delete eZ.ultimo;
            eZ.log = (eZ.log || []).concat([{ em: agora, de: "farley", txt: "↺ Recomeçou a cobrar" }]).slice(-60);
            eZ.nova = true;                           // ✅ a próxima é de novo a "1ª mensagem": só sai com uma prévia nova aprovada
            estR[kZ] = eZ; await gravarEstadoR(env.DADOS, estR);
            var agZ = dados.tarefas[kR].ags && dados.tarefas[kR].ags[String(corpo.robo || "")];
            if (agZ && agZ.aprov) { delete agZ.aprov; await salvar(); }
        }
        var estsR = {}; ROBOS_R.forEach(function (rb) { if (estR[corpo.id + "~" + rb]) estsR[rb] = estR[corpo.id + "~" + rb]; });
        /* 🔎 por que saiu ou não saiu (só para o Farley) */
        var sitR = {};
        if (ehAdmin) {
            try {
                var zcS = zapPadrao(await lerJSONZ(env.DADOS, ZAP_CFG, null)), cfgAgS = (await lerJR(env.DADOS, "agenda:config", null)) || {};
                var h4S = regraH4R(configJarvisR(await lerJR(env.DADOS, CH_JCFG_R, null)), Array.isArray(cfgAgS.feriados) ? cfgAgS.feriados : null, +agoraBRTR().dia.slice(0, 4));
                var xsS = retornosDeR(dados.tarefas[kR]);
                for (var iS = 0; iS < xsS.length; iS++) {
                    var xS = xsS[iS];
                    sitR[xS.robo] = situacaoR(xS, estR[xS.id], configRetorno(cfgsR, xS.robo), h4S, await aprovValidaR(xS.robo, xS.ag, zcS.chave), !!dados.tarefas[kR].feito);
                }
            } catch (eS) { }
        }
        return json({ ok: true, cfgs: cfgsV(), estados: estsR, situacoes: sitR });
    }
    if (acao === "ext") {
        var item = String(corpo.item || ""), op = String(corpo.op || "");
        var HR = /^([01]\d|2[0-3]):[0-5]\d$/;
        var nDia = DIA_OK.test(corpo.dia || "") ? corpo.dia : "", nIni = HR.test(corpo.ini || "") ? corpo.ini : "", nFim = HR.test(corpo.fim || "") ? corpo.fim : "";
        var mE = /^evt-(.+)-(t[a-z0-9]{2,20})$/.exec(item);
        if (mE) {
            var tarefasEv = await ler(env, "tarefas", {}), cx = tarefasEv && tarefasEv[mE[1]];
            var it = cx && Array.isArray(cx.itens) ? cx.itens.filter(function (x) { return x && x.id === mE[2]; })[0] : null;
            if (!it) return json({ erro: "Essa tarefa do evento não existe mais. Atualize a página." }, 404);
            var r = responsavel(it), minha = ehAdmin || r === eu || r === "ambos";
            if (op === "feito") {
                if (corpo.feito === true) {
                    if (it.feito && !corpo.naoFez === !it.naoFez) return resposta();
                    if (it.feito && !ehAdmin && it.feitoPor !== eu && !minha) return json(NAO_SUA, 403);
                    it.feito = true;
                    await tempoNoEvento(env, mE[1], it, "pausar", agora);     // cronômetro ligado: para e anota
                    if (ehAdmin) delete it.feitoPor; else it.feitoPor = eu;
                    if (corpo.naoFez === true) it.naoFez = true; else delete it.naoFez;
                } else {
                    if (!it.feito) return resposta();
                    if (!ehAdmin && !(it.feitoPor === eu || (minha && !it.feitoPor))) return json({ erro: "🔒 Quem marcou foi o Farley. Só ele desmarca.", codigo: "operador" }, 403);
                    delete it.feito; delete it.feitoPor; delete it.naoFez;
                }
            } else if (op === "nota") {
                if (!minha) return json(NAO_SUA, 403);
                if (!ehAdmin && String(it.nota || "").trim() && it.notaPor !== eu) return json({ erro: "🔒 Essa anotação é do Farley. Só ele muda.", codigo: "operador" }, 403);
                var nt = String(corpo.nota || "").trim().slice(0, 1000);
                if (nt) { it.nota = nt; if (ehAdmin) delete it.notaPor; else it.notaPor = eu; } else { delete it.nota; delete it.notaPor; }
            } else if (op === "mover") {
                if (it.pis) return json({ erro: "Essa é da Piscina: mude o horário pela Piscina." }, 400);
                if (!minha) return json(NAO_SUA, 403);
                if (!nDia) return json({ erro: "Escolha o dia." }, 400);
                it.dia = nDia;
                if (nIni) { it.ini = nIni; it.fim = nFim && nFim > nIni ? nFim : it.fim && it.fim > nIni ? it.fim : nIni; }
            } else return json({ erro: "Não entendi o que mudar." }, 400);
            if (!ehAdmin) it.ed = eu;
            await gravar(env, "tarefas", tarefasEv);
            await env.DADOS.put("versao", Date.now().toString(36));       // o painel dos eventos aberto junta sozinho ao salvar
            return resposta();
        }
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var mP = /^pis-(\d{4}-\d{2}-\d{2})$/.exec(item);
        if (mP) {
            var pm = await ler(env, CH_PISCINA, {});
            if (!pm || typeof pm !== "object" || Array.isArray(pm)) pm = {};
            var o = pm[mP[1]] || {};
            if (op === "feito") {
                if (corpo.feito === true) {
                    o.feito = true; if (corpo.naoFez === true) o.naoFez = true; else delete o.naoFez;
                    var pEvF = piscinaNoEvento(await ler(env, "tarefas", {}), mP[1]);
                    if (pEvF) await tempoNoEvento(env, pEvF.ev, pEvF.t, "pausar", agora);
                    else if (o.tempo && o.tempo.rodando) o.tempo = tempoMudar(o.tempo, "pausar", agora);
                }
                else { delete o.feito; delete o.naoFez; }
            } else if (op === "nota") {
                var np = String(corpo.nota || "").trim().slice(0, 2000);
                if (np) o.nota = np; else delete o.nota;
            } else if (op === "passo") {
                var ip = Math.floor(+corpo.i);
                if (!(ip >= 0 && ip < 40)) return json({ erro: "Passo inválido." }, 400);
                var lf = (o.f || []).filter(function (x) { return x !== ip; });
                if (corpo.f === true) lf.push(ip);
                if (lf.length) o.f = lf.sort(function (a, b) { return a - b; }); else delete o.f;
            } else if (op === "mover") {
                if (!nDia) return json({ erro: "Escolha o dia." }, 400);
                if (nDia === mP[1]) delete o.para; else o.para = nDia;
                if (nIni) o.ini = nIni;
                if (nFim && nFim > (o.ini || "")) o.fim = nFim; else if (corpo.fim !== undefined) delete o.fim;
            } else if (op === "passos") {
                /* Editar os passos só deste dia (pelo evento ou pela agenda); lista vazia volta aos do plano */
                var lp = Array.isArray(corpo.passos) ? corpo.passos.map(function (x) { return String(x || "").trim().slice(0, 200); }).filter(Boolean).slice(0, 40) : [];
                if (lp.length) o.passos = lp; else delete o.passos;
                delete o.f;          // os passos mudaram: as marcações antigas não valem mais
                if (Array.isArray(corpo.f)) { var fv = corpo.f.map(Number).filter(function (i) { return i >= 0 && i < lp.length; }); if (fv.length) o.f = fv.sort(function (a, b) { return a - b; }); }
            } else return json({ erro: "Não entendi o que mudar." }, 400);
            if (Object.keys(o).length) pm[mP[1]] = o; else delete pm[mP[1]];
            /* Guarda só uns 120 dias para trás */
            var corte = somaDias(hojeBrasilia(), -120);
            Object.keys(pm).forEach(function (k) { if (k < corte) delete pm[k]; });
            await gravar(env, CH_PISCINA, pm);
            await piscinaNosEventos(env, pm);
            return resposta();
        }
        var mA = /^at-(?:(volt|vigia)-)?(.+)$/.exec(item);     /* 💻 at-<id> Informática · ⚡ at-volt-<id> · 🛡️ at-vigia-<id> */
        if (mA) {
            var chAg = chavesAt(mA[1] || "informatica").AGENDA;
            var ag = await ler(env, chAg, []);
            var a = Array.isArray(ag) ? ag.filter(function (x) { return x && String(x.id) === mA[2]; })[0] : null;
            if (!a) return json({ erro: "Esse atendimento não existe mais. Atualize a página." }, 404);
            if (op === "feito") {
                a.feito = corpo.feito === true; a.feitoEm = a.feito ? agora : 0; a.quem = a.feito ? autor : "";
                if (a.feito && a.tempo && a.tempo.rodando) a.tempo = tempoMudar(a.tempo, "pausar", agora);
            }
            else if (op === "mover") {
                if (!nDia) return json({ erro: "Escolha o dia." }, 400);
                a.dia = nDia;
                if (nIni) { a.ini = nIni; a.fim = nFim && nFim > nIni ? nFim : a.fim && a.fim > nIni ? a.fim : nIni; }
            } else return json({ erro: "Não entendi o que mudar." }, 400);
            await gravar(env, chAg, ag);
            return resposta();
        }
        /* 👕 Loja Sports (27/dez/2026): pós-venda e parcela abrem, arrastam e ganham horário na agenda; concluir o pós-venda marca na Sports */
        var mS = /^sp-(pv|p)-(.+)$/.exec(item);
        if (mS) {
            var ajX = await ler(env, CH_EXT_AJ, {});
            if (!ajX || typeof ajX !== "object" || Array.isArray(ajX)) ajX = {};
            var oS = ajX[item] || {};
            if (op === "mover") {
                if (!nDia) return json({ erro: "Escolha o dia." }, 400);
                oS.dia = nDia;
                if (nIni) { var mI = +nIni.slice(0, 2) * 60 + +nIni.slice(3) + 60; oS.ini = nIni; oS.fim = nFim && nFim > nIni ? nFim : (mI >= 1440 ? "23:59" : String(Math.floor(mI / 60)).padStart(2, "0") + ":" + String(mI % 60).padStart(2, "0")); }
                else { delete oS.ini; delete oS.fim; }
            } else if (op === "nota") {
                var ntS = String(corpo.nota || "").trim().slice(0, 1000);
                if (ntS) oS.nota = ntS; else delete oS.nota;
            } else if (op === "feito") {
                if (mS[1] !== "pv") return json({ erro: "Parcela: marque o recebimento pela Loja Sports." }, 400);
                var mK = /^(.+)-(semana|mes|tres)$/.exec(mS[2]);
                if (!mK) return json({ erro: "Não achei esse pós-venda." }, 404);
                var kE = "sports:encomenda:" + mK[1], enc = await ler(env, kE, null);
                if (!enc || typeof enc !== "object") return json({ erro: "Essa encomenda não existe mais na Sports." }, 404);
                var pvA = enc.posVenda ? JSON.parse(JSON.stringify(enc.posVenda)) : null, pvN = Object.assign({}, enc.posVenda || {});
                if (corpo.feito === true) pvN[mK[2]] = { em: new Date(agora).toISOString(), como: corpo.naoFez === true ? "pulado" : "enviado" };
                else delete pvN[mK[2]];
                if (Object.keys(pvN).length) enc.posVenda = pvN; else delete enc.posVenda;
                /* igual à Sports: fica no histórico da encomenda e dá para desfazer lá */
                var hS = Array.isArray(enc.historico) ? enc.historico.slice() : [];
                hS.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), em: new Date(agora).toISOString(), antes: { posVenda: pvA }, depois: { posVenda: enc.posVenda || null },
                    desc: (corpo.feito === true ? (corpo.naoFez === true ? "🔔 Pós-venda pulado" : "🔔 Pós-venda enviado ✓") : "🔔 Pós-venda desmarcado") + " (pela agenda)" });
                enc.historico = hS.slice(0, 80); enc.mudouEm = new Date(agora).toISOString();
                await gravar(env, kE, enc);
                if (corpo.feito === true) {
                    var cS = await ler(env, CH_SPORTS, null);
                    if (cS && Array.isArray(cS.itens)) { cS.itens = cS.itens.filter(function (i) { return i.id !== item; }); await env.DADOS.put(CH_SPORTS, JSON.stringify(cS), { expirationTtl: 86400 }); }
                    if (context.waitUntil) context.waitUntil(lerDatasSports(env).catch(function () {}));     // o próximo passo (1 mês, 3 meses) aparece logo
                } else await lerDatasSports(env);
                delete ajX[item];
                await gravar(env, CH_EXT_AJ, ajX);
                return resposta();
            } else return json({ erro: "Não entendi o que mudar." }, 400);
            if (Object.keys(oS).length) ajX[item] = oS; else delete ajX[item];
            /* guarda só uns 120 dias para trás */
            var corteS = somaDias(hojeBrasilia(), -120);
            Object.keys(ajX).forEach(function (k) { if (!ajX[k] || (ajX[k].dia && ajX[k].dia < corteS)) delete ajX[k]; });
            await gravar(env, CH_EXT_AJ, ajX);
            return resposta();
        }
        return json({ erro: "Esse item não dá para mudar por aqui. Abra a página dele." }, 400);
    }

    /* ---------------- ⏱️ Cronômetro (17/dez): ▶ Começar / ⏸ Pausar em qualquer tarefa da agenda ---------------- */
    if (acao === "tempo") {
        var opT = String(corpo.op || "");
        if (!/^(comecar|pausar)$/.test(opT)) return json({ erro: "Não entendi o que fazer com o tempo." }, 400);
        if (corpo.id) {                                   // tarefa da própria agenda
            var kT = achar(corpo.id);
            if (kT < 0) return json(SUMIU, 404);
            var tT = dados.tarefas[kT];
            if (!podeEditar(tT)) return json(NAO_SUA, 403);
            var nT = tempoMudar(tT.tempo, opT, agora);
            if (nT) tT.tempo = nT; else delete tT.tempo;
            await salvar();
            return resposta();
        }
        var itT = String(corpo.item || "");
        var mTE = /^evt-(.+)-(t[a-z0-9]{2,20})$/.exec(itT);
        if (mTE) {                                        // tarefa de evento: fica registrado no evento
            var tEvT = await ler(env, "tarefas", {}), cT = tEvT && tEvT[mTE[1]];
            var iT = cT && Array.isArray(cT.itens) ? cT.itens.filter(function (x) { return x && x.id === mTE[2]; })[0] : null;
            if (!iT) return json({ erro: "Essa tarefa do evento não existe mais. Atualize a página." }, 404);
            var rT = responsavel(iT);
            if (!(ehAdmin || rT === eu || rT === "ambos")) return json(NAO_SUA, 403);
            await tempoNoEvento(env, mTE[1], iT, opT, agora);
            return resposta();
        }
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var mTP = /^pis-(\d{4}-\d{2}-\d{2})$/.exec(itT);
        if (mTP) {                                        // piscina: no evento, se ela está num evento; senão, só na piscina
            var pEv = piscinaNoEvento(await ler(env, "tarefas", {}), mTP[1]);
            if (pEv) { await tempoNoEvento(env, pEv.ev, pEv.t, opT, agora); return resposta(); }
            var pmT = await ler(env, CH_PISCINA, {});
            if (!pmT || typeof pmT !== "object" || Array.isArray(pmT)) pmT = {};
            var oT = pmT[mTP[1]] || {}, nP = tempoMudar(oT.tempo, opT, agora);
            if (nP) oT.tempo = nP; else delete oT.tempo;
            if (Object.keys(oT).length) pmT[mTP[1]] = oT; else delete pmT[mTP[1]];
            await gravar(env, CH_PISCINA, pmT);
            return resposta();
        }
        var mTA = /^at-(?:(volt|vigia)-)?(.+)$/.exec(itT);
        if (mTA) {                                        // atendimento da Informática, do Volt ou do Vigia
            var chAgT = chavesAt(mTA[1] || "informatica").AGENDA;
            var agT = await ler(env, chAgT, []);
            var aT = Array.isArray(agT) ? agT.filter(function (x) { return x && String(x.id) === mTA[2]; })[0] : null;
            if (!aT) return json({ erro: "Esse atendimento não existe mais. Atualize a página." }, 404);
            var nA = tempoMudar(aT.tempo, opT, agora);
            if (nA) aT.tempo = nA; else delete aT.tempo;
            await gravar(env, chAgT, agT);
            return resposta();
        }
        return json({ erro: "Esse item não tem cronômetro por aqui." }, 400);
    }

    /* ---------------- 🚦 Status (22/dez): trocar conclui a tarefa e cria outra igual com o status novo ---------------- */
    if (acao === "status") {
        var kS = achar(corpo.id);
        if (kS < 0) return json(SUMIU, 404);
        var tS = dados.tarefas[kS], sN = statusDe(corpo.st);
        if (!podeEditar(tS)) return json(NAO_SUA, 403);
        if (!sN) return json({ erro: "Esse status não existe." }, 400);
        if (tS.feito) return json({ erro: "Essa tarefa já foi concluída. Atualize a página." }, 409);
        if (tS.st === sN.id) return resposta();
        if (!tS.st) { tS.st = sN.id; tS.stDesde = agora; tS.editadoPor = autor; tS.editadoEm = agora; await salvar(); return resposta({ novoId: tS.id }); }
        tS.stPara = sN.id; tS.feito = true; tS.feitoEm = agora; tS.feitoPor = autor; delete tS.naoFez;
        if (tS.tempo && tS.tempo.rodando) tS.tempo = tempoMudar(tS.tempo, "pausar", agora);
        var nS = null;
        if (!sN.fim) {
            nS = JSON.parse(JSON.stringify(tS));
            ["feito", "feitoEm", "feitoPor", "naoFez", "tempo", "ag", "agBase", "prazoBase", "proxId", "stPara", "stProxId", "editadoPor", "editadoEm", "pg", "lanc", "desf"].forEach(function (k) { delete nS[k]; });
            nS.id = novoId(); nS.st = sN.id; nS.stDesde = agora; nS.stDe = tS.id;
            /* 💰 Dinheiro não conta duas vezes: o que falta receber vai para a tarefa nova; o já recebido fica na antiga */
            var semPg = function (x) { ["v", "tel", "cli", "area", "ref", "pg", "lanc", "desf"].forEach(function (k) { delete x[k]; }); };
            if (tS.pag && !tS.pag.pg) delete tS.pag; else delete nS.pag;
            (tS.sub || []).forEach(function (sp, iS) { if (!sp.v) return; if (sp.pg) { if (nS.sub && nS.sub[iS]) semPg(nS.sub[iS]); } else semPg(sp); });
            nS.criadoPor = eu; nS.autor = autor; nS.criadoEm = agora; nS.feito = false;
            dados.tarefas.push(nS); tS.stProxId = nS.id;
        }
        await salvar();
        return resposta({ novoId: nS ? nS.id : "" });
    }

    /* ---------------- Tarefas ---------------- */
    if (acao === "nova") {
        var n = limparTarefa(corpo.tarefa);
        if (!n.t) return json({ erro: "Escreva a tarefa." }, 400);
        if (ehAdmin && corpo.evento) {
            var rN = await moverParaEvento(env, n, String(corpo.evento));
            if (rN.erro) return json({ erro: rN.erro }, 400);
            return resposta({ paraEvento: { t: n.t, ev: String(rN.ev.titulo || ""), ja: !!rN.ja } });
        }
        /* Já existe uma tarefa aberta vinda do mesmo lugar (ex.: pendência das assinaturas): não duplica */
        if (n.origem) { var jaT = dados.tarefas.filter(function (t) { return !t.feito && t.origem && t.origem.tipo === n.origem.tipo && t.origem.id === n.origem.id; })[0]; if (jaT) return resposta({ novoId: jaT.id, ja: true }); }
        if (dados.tarefas.length >= MAX_TAREFAS) {
            /* Abre espaço tirando as concluídas mais antigas */
            var feitas = dados.tarefas.filter(function (t) { return t.feito; }).sort(function (a, b) { return (a.feitoEm || 0) - (b.feitoEm || 0); });
            if (!feitas.length) return json({ erro: "Limite de tarefas atingido." }, 400);
            dados.tarefas = dados.tarefas.filter(function (t) { return t !== feitas[0]; });
        }
        if (!listaExiste(n.lista)) {
            /* Pelo nome (ex.: "assinaturas" → o grupo 📺 Assinaturas, qualquer que seja o id dele) */
            var chL = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, ""); };
            var porNome = dados.listas.filter(function (l) { return chL(l.nome) === n.lista; })[0];
            n.lista = porNome ? porNome.id : "geral";
        }
        conferirSub(n);
        if (!pessoaExiste(n.resp)) n.resp = eu;
        if (!ehAdmin) { if (n.resp !== "ambos") n.resp = eu; n.privada = false; }
        if (!ehAdmin) delete n.cliId;
        if (n.st) n.stDesde = agora;
        n.id = novoId(); n.criadoPor = eu; n.autor = autor; n.criadoEm = agora; n.feito = false;
        ajustarUtil(n);
        dados.tarefas.push(n);
        await salvar();
        return resposta({ novoId: n.id });
    }
    if (acao === "editar") {
        var i = achar(corpo.tarefa && corpo.tarefa.id);
        if (i < 0) return json(SUMIU, 404);
        var antes = dados.tarefas[i];
        if (!podeEditar(antes)) return json(NAO_SUA, 403);
        var e = limparTarefa(corpo.tarefa);
        if (!e.t) return json({ erro: "Escreva a tarefa." }, 400);
        if (!listaExiste(e.lista)) e.lista = "geral";
        conferirSub(e);
        if (!pessoaExiste(e.resp)) e.resp = antes.resp || "admin";
        if (!ehAdmin) {
            /* operador(a): só passa entre ele e "os dois" nas que ele mesmo criou; nas do Farley, quem faz não muda */
            if (antes.criadoPor !== eu || (e.resp !== eu && e.resp !== "ambos")) e.resp = antes.resp;
            e.privada = false;
            if (antes.publica) e.publica = true; else delete e.publica;
            /* 👥 tarefa dos dois num grupo 🔒 particular: ela não vê o grupo, então o grupo fica o mesmo */
            var la = dados.listas.filter(function (l) { return l.id === antes.lista; })[0];
            if (la && la.particular) e.lista = antes.lista;
        }
        if (ehAdmin && corpo.evento) {
            var eM = Object.assign({}, e, { feito: !!antes.feito });
            var rE = await moverParaEvento(env, eM, String(corpo.evento));
            if (rE.erro) return json({ erro: rE.erro }, 400);
            dados.tarefas.splice(i, 1);
            await salvar();
            return resposta({ paraEvento: { t: e.t, ev: String(rE.ev.titulo || ""), ja: !!rE.ja } });
        }
        if (!e.origem && antes.origem) e.origem = antes.origem;
        /* 👥 Cliente: só o Farley escolhe; página antiga (sem o campo) não tira o cliente */
        if (!ehAdmin || !Object.prototype.hasOwnProperty.call(corpo.tarefa, "cliId")) { if (antes.cliId) e.cliId = antes.cliId; else delete e.cliId; }
        /* 🗺️ Endereço: página antiga (sem o campo) não tira o endereço da tarefa */
        if (!Object.prototype.hasOwnProperty.call(corpo.tarefa, "end")) { if (antes.end) e.end = antes.end; if (antes.rota === false) e.rota = false; }
        /* 🛒 Empresa da venda: página antiga (sem o campo) não tira a empresa */
        if (!Object.prototype.hasOwnProperty.call(corpo.tarefa, "emp") && antes.emp) e.emp = antes.emp;
        /* 🔁 horários "só esta vez" das vezes futuras: o formulário não manda, então ficam */
        if (!Object.prototype.hasOwnProperty.call(corpo.tarefa, "repExc") && antes.repExc && e.repete) e.repExc = antes.repExc;
        manterPagos(antes, e);
        /* ✅ Prévia aprovada: página que não mandou o "aprov" não derruba a aprovação (se a pessoa e as instruções não mudaram) */
        if (e.ags && antes.ags) Object.keys(e.ags).forEach(function (rb) {
            var nA = e.ags[rb], vA = antes.ags[rb];
            if (nA && !nA.aprov && nA.faz === "retorno" && vA && vA.aprov && vA.aprov.sig === assinAprov(rb, nA)) nA.aprov = vA.aprov;
        });
        ["id", "criadoPor", "autor", "criadoEm", "feito", "feitoEm", "feitoPor", "naoFez", "tempo", "stDesde", "stPara", "stDe", "stProxId", "agCh", "chSt", "vencKey"].forEach(function (k) { if (antes[k] !== undefined) e[k] = antes[k]; });
        if (e.st && e.st !== antes.st) e.stDesde = agora;
        if (!e.st) delete e.stDesde;
        /* Mudou só esta vez pela agenda e salvou sem mexer no dia/horário: as próximas continuam no de sempre */
        if (e.repete && (antes.agBase || antes.prazoBase) && JSON.stringify(e.ag || null) === JSON.stringify(antes.ag || null) && (e.prazo || "") === (antes.prazo || "")) {
            if (antes.agBase) e.agBase = antes.agBase; if (antes.prazoBase) e.prazoBase = antes.prazoBase;
            if (antes.utilAj) e.utilAj = true;
        }
        /* 🗓️ "Se cair no fim de semana ou feriado" ligado, desligado ou com dia novo: acerta a vez de agora */
        ajustarUtil(e);
        /* 💬 Mudou o valor de uma pessoa das assinaturas na 💰 Pagamentos pendentes (combinou outro valor): vale também
           em /assinaturas/ e no Caixa, só para essa pessoa e essa cobrança (lib/caixa.js combinarAssin) */
        if (ehAdmin && antes.origem && antes.origem.tipo === "pagamentos") {
            var vAntes = {}; (antes.sub || []).forEach(function (st) { if (/^as:/.test(st.ref || "") && !st.f && !st.pg) vAntes[st.ref] = st.v || 0; });
            var mudarV = (e.sub || []).filter(function (st) { return vAntes[st.ref] !== undefined && !st.f && !st.pg && Math.abs((st.v || 0) - vAntes[st.ref]) >= 0.01; });
            if (mudarV.length) {
                var asC = null; try { asC = await lerAssin(env); } catch (x) {}
                if (asC) {
                    var mudouC = false;
                    mudarV.forEach(function (st) { var ficou = combinarAssin(asC, st.ref.slice(3), st.v || 0); if (ficou != null) { if (Math.abs(ficou - (st.v || 0)) >= 0.01) st.v = ficou; mudouC = true; } });
                    if (mudouC) { await gravarAssin(env, asC); await env.DADOS.put("assinaturas:rev", String((Number(await env.DADOS.get("assinaturas:rev")) || 0) + 1)); }
                }
            }
        }
        e.editadoPor = autor; e.editadoEm = agora;
        dados.tarefas[i] = e;
        await salvar();
        return resposta();
    }
    if (acao === "feito" || acao === "sub" || acao === "agenda") {
        var k = achar(corpo.id);
        if (k < 0) return json(SUMIU, 404);
        var t = dados.tarefas[k];
        if (!podeEditar(t)) return json(NAO_SUA, 403);
        if (acao === "feito") {
            /* ✖ Não fiz: sai da lista como "não feita" (conta na efetividade) e, se repete, vem a próxima */
            var marcar = corpo.feito === true, naoFez = marcar && corpo.naoFez === true;
            if (marcar && !t.feito) {
                t.feito = true; t.feitoEm = agora; t.feitoPor = autor;
                if (t.tempo && t.tempo.rodando) t.tempo = tempoMudar(t.tempo, "pausar", agora);
                if (naoFez) t.naoFez = true; else delete t.naoFez;
                if (t.repete) { var px = corpo.pularMes === true ? proximaForaDoMes(t, corpo.passos) : proximaVez(t, corpo.passos); if (px) { dados.tarefas.push(px); t.proxId = px.id; } }
            } else if (marcar && t.feito) {
                if (naoFez) t.naoFez = true; else delete t.naoFez;
            } else if (!marcar) {
                t.feito = false; delete t.feitoEm; delete t.feitoPor; delete t.naoFez;
                /* ↩ Desfazer: tira a próxima que a repetição criou, se ninguém mexeu nela ainda */
                if (t.proxId) {
                    var kp = achar(t.proxId), tp2 = kp >= 0 ? dados.tarefas[kp] : null;
                    if (tp2 && !tp2.feito && !tp2.editadoEm && !tp2.tempo) dados.tarefas.splice(kp, 1);
                    delete t.proxId;
                }
                /* ↩ Desfazer a troca de 🚦 status: tira a tarefa nova, se ninguém mexeu nela ainda */
                if (t.stProxId) {
                    var ks2 = achar(t.stProxId), ts2 = ks2 >= 0 ? dados.tarefas[ks2] : null;
                    if (ts2 && !ts2.feito && !ts2.editadoEm && !ts2.tempo) {
                        /* o 💰 que tinha ido para a tarefa nova volta para esta */
                        if (ts2.pag && !t.pag) t.pag = ts2.pag;
                        (ts2.sub || []).forEach(function (sp, iS) { var po = (t.sub || [])[iS]; if (sp.v && po && !po.v) ["v", "tel", "cli", "area", "ref"].forEach(function (k) { if (sp[k] !== undefined) po[k] = sp[k]; }); });
                        dados.tarefas.splice(ks2, 1);
                    }
                    delete t.stProxId;
                }
                delete t.stPara;
            }
        } else if (acao === "sub") {
            var s = (t.sub || [])[parseInt(corpo.i, 10)];
            if (!s) return json({ erro: "Esse passo não existe mais." }, 404);
            s.f = corpo.f === true;
        } else if (corpo.passo !== undefined) {
            /* Arrastou um passo com dia marcado para outro dia/hora */
            var ps = (t.sub || [])[parseInt(corpo.passo, 10)];
            if (!ps) return json({ erro: "Esse passo não existe mais." }, 404);
            var np = limparPasso(Object.assign({}, ps, { dia: corpo.ag && corpo.ag.dia, ini: corpo.ag && corpo.ag.ini }));
            ps.dia = np.dia; if (np.ini) ps.ini = np.ini; else delete ps.ini;
            if (!ps.dia) delete ps.dia;
            t.editadoPor = autor; t.editadoEm = agora;
        } else if (corpo.vez && /^\d{4}-\d{2}-\d{2}$/.test(corpo.vez) && t.repete && corpo.ag && corpo.ag.ini) {
            /* 🔁 Mudou o horário de uma vez FUTURA de quem repete (✏️ no aviso de choque; Farley, 26/dez/2026: "a CEMIG também é recorrente") */
            var lv = limparTarefa(Object.assign({}, t, { ag: { dia: corpo.vez, ini: corpo.ag.ini, fim: corpo.ag.fim || "" } }));
            if (!lv.ag || !lv.ag.ini) return json({ erro: "Horário inválido." }, 400);
            var hv = { ini: lv.ag.ini, fim: lv.ag.fim || "" };
            if (corpo.so === true) {
                t.repExc = Object.assign({}, t.repExc || {}); t.repExc[corpo.vez] = hv;
            } else {
                var kv = chaveHora(t, /^\d{4}-\d{2}-\d{2}$/.test(corpo.vezOrig || "") ? corpo.vezOrig : corpo.vez);
                if (kv && t.repHoras && t.repHoras[kv]) t.repHoras[kv] = hv;
                else if (t.agBase && !t.agBase.sem) { t.agBase.ini = hv.ini; t.agBase.fim = hv.fim; }
                else if (t.ag) { t.ag.ini = hv.ini; t.ag.fim = hv.fim; }
                else if (t.prazoHora !== undefined || t.prazo) t.ag = { dia: t.prazo, ini: hv.ini, fim: hv.fim };
                if (t.repExc) { delete t.repExc[corpo.vez]; if (!Object.keys(t.repExc).length) delete t.repExc; }
            }
            t.editadoPor = autor; t.editadoEm = agora;
        } else {
            /* 🔁 Tarefa que repete: "Só esta" (so: true) guarda o dia/horário de sempre para as próximas vezes;
               "Todas" muda a série inteira (como antes) */
            var soEsta = corpo.so === true && !!t.repete;
            /* a vez de agora mudada pelo dia útil: o horário por dia é o do dia de verdade (agBase) */
            var diaKey = function (d) { return t.utilAj && t.agBase && t.ag && d === t.ag.dia && t.agBase.dia ? t.agBase.dia : d; };
            if (soEsta) {
                if (!t.agBase) t.agBase = t.ag ? JSON.parse(JSON.stringify(t.ag)) : { sem: true };
                if (!t.prazoBase) t.prazoBase = { prazo: t.prazo || "", prazoHora: t.prazoHora || "" };
            }
            if (corpo.prazo !== undefined) {
                /* Arrastou o prazo para outro dia/hora */
                var lp = limparTarefa(Object.assign({}, t, { prazo: corpo.prazo, prazoHora: corpo.prazoHora || "" }));
                t.prazo = lp.prazo; t.prazoHora = lp.prazoHora;
            } else if (!soEsta && t.repHoras && corpo.ag && corpo.deDia && corpo.ag.dia === corpo.deDia && chaveHora(t, diaKey(corpo.deDia)) && t.repHoras[chaveHora(t, diaKey(corpo.deDia))]) {
                /* 🕒 "Todas as vezes" numa repetição com horário por dia: muda o horário daquele dia da semana/mês (Farley, 26/dez/2026) */
                var kH = chaveHora(t, diaKey(corpo.deDia)), lh = limparTarefa(Object.assign({}, t, { ag: { dia: corpo.deDia, ini: corpo.ag.ini, fim: corpo.ag.fim } }));
                if (lh.ag && lh.ag.ini) {
                    t.repHoras[kH] = { ini: lh.ag.ini, fim: lh.ag.fim || "" };
                }
            } else {
                var lt = limparTarefa(Object.assign({}, t, { ag: corpo.ag || null }));
                if (lt.ag) t.ag = lt.ag; else delete t.ag;
            }
            delete t.utilAj;     // mexeu à mão: o dia de sempre (agBase) continua guardado, mas esta vez fica onde ele pôs
            if (!soEsta) { delete t.agBase; delete t.prazoBase; ajustarUtil(t); }
            else if (JSON.stringify(serie(t).ag || null) === JSON.stringify(t.ag || null) && (t.prazoBase.prazo || "") === (t.prazo || "") && (t.prazoBase.prazoHora || "") === (t.prazoHora || "")) { delete t.agBase; delete t.prazoBase; }
            t.editadoPor = autor; t.editadoEm = agora;
        }
        await salvar();
        return resposta();
    }
    if (acao === "apagar") {
        var j = achar(corpo.id);
        if (j < 0) return json(SUMIU, 404);
        if (!podeApagar(dados.tarefas[j])) return json({ erro: "🔒 Você só apaga as tarefas que você mesmo criou.", codigo: "operador" }, 403);
        /* 🗑️ Lixeira (Farley, 26/dez/2026: apagou a tarefa Saúde sem querer): a tarefa apagada fica guardada (as últimas 200) e dá para restaurar */
        try {
            var lix = (await ler(env, "agenda:lixeira", [])) || [];
            lix.unshift({ em: agora, por: autor, quem: eu, t: dados.tarefas[j] });
            await gravar(env, "agenda:lixeira", lix.slice(0, 200));
        } catch (eL) {}
        dados.tarefas.splice(j, 1);
        await salvar();
        return resposta();
    }

    /* 🕘 Histórico: ver as versões de antes e voltar uma tarefa como estava */
    if (acao === "historico" || acao === "voltarVersao") {
        var hl = (await ler(env, "agenda:hist", [])) || [];
        var vis = function (h) { return h && h.antes && (ehAdmin || (!ehParticular(h.antes, dados.listas) && (h.antes.criadoPor === eu || h.antes.resp === eu || h.antes.resp === "ambos"))); };
        if (acao === "historico") {
            var so = corpo.id ? String(corpo.id) : "";
            return json({ ok: true, historico: hl.filter(function (h) { return vis(h) && (!so || h.id === so); }).slice(0, 200).map(function (h) {
                var a = h.antes, cur = dados.tarefas.filter(function (x) { return x.id === h.id; })[0];
                return { em: h.em, id: h.id, t: h.t, por: h.por || "", acao: h.acao, tipo: h.tipo, existe: !!cur, agora: cur ? cur.t : "", lista: a.lista, nSub: (a.sub || []).length, nota: String(a.nota || "").slice(0, 300),
                    quando: a.ag ? a.ag.dia + (a.ag.ini ? " " + a.ag.ini : "") : a.prazo || "", feito: !!a.feito };
            }) });
        }
        var hv2 = hl.filter(function (h) { return vis(h) && h.id === corpo.id && h.em === Number(corpo.em); })[0];
        if (!hv2) return json({ erro: "Essa versão não está mais no histórico." }, 404);
        var vv = JSON.parse(JSON.stringify(hv2.antes)), iv = achar(vv.id);
        if (!dados.listas.some(function (l) { return l.id === vv.lista; })) vv.lista = "geral";
        vv.editadoPor = autor; vv.editadoEm = agora;
        if (iv >= 0) dados.tarefas[iv] = vv; else dados.tarefas.push(vv);
        await salvar();
        return resposta({ restaurada: vv.id });
    }
    /* 💾 Backups (só o Farley): ver os backups, as tarefas de um backup e restaurar uma tarefa dele */
    if (acao === "backups" || acao === "backupVer" || acao === "backupRestaurar") {
        if (!ehAdmin) return json({ erro: "🔒 Só o Farley." }, 403);
        if (!env.FOTOS) return json({ erro: "O R2 FOTOS não está ligado ao site." }, 503);
        if (acao === "backups") {
            var lbk = await listarBackups(env);
            if (!lbk || !lbk.length) { try { await env.DADOS.delete("backup:ultimo"); await backupDiario(env, hojeBrasilia()); lbk = await listarBackups(env); } catch (eB) {} }
            return json({ ok: true, backups: lbk || [] });
        }
        var bk = await tarefasDoBackup(env, String(corpo.chave || ""));
        if (!bk) return json({ erro: "Esse backup não existe mais." }, 404);
        if (acao === "backupVer") return json({ ok: true, em: bk.em, tarefas: bk.tarefas.map(function (t) { var g = bk.listas.filter(function (l) { return l.id === t.lista; })[0]; return { id: t.id, t: t.t, grupo: g ? (g.icone || "") + " " + g.nome : "", feito: !!t.feito, nSub: (t.sub || []).length, temNota: !!t.nota, existe: achar(t.id) >= 0 }; }) });
        var tb = bk.tarefas.filter(function (t) { return t.id === corpo.id; })[0];
        if (!tb) return json({ erro: "Essa tarefa não está nesse backup." }, 404);
        tb = JSON.parse(JSON.stringify(tb));
        if (!dados.listas.some(function (l) { return l.id === tb.lista; })) tb.lista = "geral";
        tb.editadoPor = autor; tb.editadoEm = agora;
        var ib = achar(tb.id);
        if (ib >= 0 && corpo.substituir === true) dados.tarefas[ib] = tb; else { if (ib >= 0) tb.id = novoId(); dados.tarefas.push(tb); }
        await salvar();
        return resposta({ restaurada: tb.id });
    }
    /* 🗑️ Lixeira: ver as tarefas apagadas e restaurar */
    if (acao === "lixeira" || acao === "restaurar") {
        var lx = (await ler(env, "agenda:lixeira", [])) || [];
        var minhas = lx.filter(function (x) { return x && x.t && (ehAdmin || x.quem === eu); });
        if (acao === "lixeira") return json({ ok: true, lixeira: minhas.slice(0, 100).map(function (x) { return { id: x.t.id, t: x.t.t, em: x.em, por: x.por || "", lista: x.t.lista, nSub: (x.t.sub || []).length, temNota: !!x.t.nota }; }) });
        var iL = lx.findIndex(function (x) { return x && x.t && x.t.id === corpo.id && (ehAdmin || x.quem === eu); });
        if (iL < 0) return json({ erro: "Essa tarefa não está mais na lixeira." }, 404);
        var tr = lx[iL].t;
        if (achar(tr.id) >= 0) tr.id = novoId();
        if (!dados.listas.some(function (l) { return l.id === tr.lista; })) tr.lista = "geral";
        tr.editadoPor = autor; tr.editadoEm = agora;
        dados.tarefas.push(tr);
        lx.splice(iL, 1);
        await gravar(env, "agenda:lixeira", lx);
        await salvar();
        return resposta({ restaurada: tr.id });
    }

    /* ---------------- Listas (grupos) ---------------- */
    if (acao === "novaLista") {
        var nl = limparLista(corpo.lista);
        if (!ehAdmin) nl.particular = false;
        if (!nl.nome) return json({ erro: "Escreva o nome do grupo." }, 400);
        if (dados.listas.length >= 40) return json({ erro: "Limite de grupos atingido." }, 400);
        nl.id = novoId(); nl.criadoPor = eu;
        dados.listas.push(nl);
        await salvar();
        return resposta({ novaLista: nl.id });
    }
    if (acao === "novaSub") {
        var gs = listasDe().filter(function (l) { return l.id === corpo.lista; })[0];
        if (!gs) return json({ erro: "Esse grupo não existe mais. Atualize a página." }, 404);
        var sn = limparLista({ nome: "x", subs: [{ nome: corpo.nome }] }).subs[0];
        if (!sn) return json({ erro: "Escreva o nome da subcategoria." }, 400);
        if (!Array.isArray(gs.subs)) gs.subs = [];
        var ch = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); };
        var ja = gs.subs.filter(function (x) { return ch(x.nome) === ch(sn.nome); })[0];
        if (ja) return resposta({ novaSub: ja.id });
        if (gs.subs.length >= 30) return json({ erro: "Esse grupo já tem 30 subcategorias (o máximo)." }, 400);
        gs.subs.push(sn);
        await salvar();
        return resposta({ novaSub: sn.id });
    }
    if (acao === "editarLista" || acao === "apagarLista") {
        var id = acao === "editarLista" ? corpo.lista && corpo.lista.id : corpo.id;
        var li = dados.listas.findIndex(function (l) { return l.id === id; });
        if (li < 0) return json({ erro: "Esse grupo não existe mais." }, 404);
        if (!ehAdmin && dados.listas[li].particular) return json({ erro: "Esse grupo não existe mais." }, 404);
        if (!ehAdmin && dados.listas[li].criadoPor !== eu) return json({ erro: "🔒 Esse grupo foi criado pelo Farley.", codigo: "operador" }, 403);
        if (acao === "editarLista") {
            var el = limparLista(corpo.lista);
            if (!el.nome) return json({ erro: "Escreva o nome do grupo." }, 400);
            if (!ehAdmin) el.particular = false;
            if (id === "geral") el.particular = false;
            Object.assign(dados.listas[li], el);
            dados.tarefas.forEach(function (t) { if (t.lista === id) conferirSub(t); });
        } else {
            if (id === "geral") return json({ erro: "O grupo 📥 Geral não pode ser apagado (é para onde vão as tarefas sem grupo)." }, 400);
            dados.listas.splice(li, 1);
            dados.tarefas.forEach(function (t) { if (t.lista === id) { t.lista = "geral"; t.subcat = ""; } });
            Object.keys(dados.ocultas).forEach(function (k) { dados.ocultas[k] = dados.ocultas[k].filter(function (x) { return x !== id; }); });
        }
        await salvar();
        return resposta();
    }

    /* 🎨 Cores dos grupos (Farley, 24/dez/2026): muda só a cor, de um ou de vários grupos de uma vez */
    if (acao === "coresListas") {
        var cs = corpo.cores && typeof corpo.cores === "object" ? corpo.cores : {}, nC = 0;
        dados.listas.forEach(function (l) {
            var c = cs[l.id];
            if (!/^#[0-9a-fA-F]{6}$/.test(c || "")) return;
            if (!ehAdmin && (l.particular || l.criadoPor !== eu)) return;
            l.cor = c; nC++;
        });
        if (!nC) return json({ erro: "Nenhuma cor mudou." }, 400);
        await salvar();
        return resposta();
    }

    if (acao === "ocultarLista") {
        if (!listaExiste(corpo.id)) return json({ erro: "Esse grupo não existe mais." }, 404);
        var oc = (dados.ocultas[eu] || []).filter(function (x) { return x !== corpo.id && listaExiste(x); });
        if (corpo.oculta === true) oc.push(corpo.id);
        dados.ocultas[eu] = oc;
        await salvar();
        return resposta();
    }
    if (acao === "juntarListas") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var gDe = dados.listas.filter(function (l) { return l.id === corpo.de; })[0], gPara = dados.listas.filter(function (l) { return l.id === corpo.para; })[0];
        if (!gDe || !gPara) return json({ erro: "Esse grupo não existe mais. Atualize a página." }, 404);
        if (gDe === gPara) return json({ erro: "Escolha outro grupo para receber as tarefas." }, 400);
        if (gDe.id === "geral") return json({ erro: "O 📥 Geral não pode ser juntado (é para onde vão as tarefas sem grupo)." }, 400);
        var movidas = juntar(gDe, gPara);
        await salvar();
        return resposta({ movidas: movidas });
    }
    if (acao === "ordemListas") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var ids = Array.isArray(corpo.ids) ? corpo.ids.map(String) : [];
        dados.listas.sort(function (a, b) {
            var ia = ids.indexOf(a.id), ib = ids.indexOf(b.id);
            return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
        });
        await salvar();
        return resposta();
    }

    /* ↕️ Ordem das subcategorias de um grupo (Farley, 27/dez/2026: arrastar em Editar grupos) */
    if (acao === "ordemSubs") {
        var gO = dados.listas.filter(function (l) { return l.id === corpo.lista; })[0];
        if (!gO) return json({ erro: "Esse grupo não existe mais." }, 404);
        if (!ehAdmin && (gO.particular || gO.criadoPor !== eu)) return json({ erro: "🔒 Esse grupo foi criado pelo Farley.", codigo: "operador" }, 403);
        var idsS = Array.isArray(corpo.ids) ? corpo.ids.map(String) : [];
        (gO.subs || []).sort(function (a, b) { var ia = idsS.indexOf(a.id), ib = idsS.indexOf(b.id); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); });
        await salvar();
        return resposta();
    }
    if (acao === "importar") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var grupos = Array.isArray(corpo.grupos) ? corpo.grupos.slice(0, 40) : [];
        var chave = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); };
        var novas = 0, repetidas = 0, gruposNovos = 0;
        for (var gi = 0; gi < grupos.length; gi++) {
            var g = grupos[gi] || {};
            var lg = dados.listas.filter(function (l) { return chave(l.nome) === chave(g.nome); })[0];
            if (!lg) {
                if (dados.listas.length >= 40) continue;
                lg = limparLista({ nome: g.nome, icone: g.icone, cor: g.cor, subs: [] });
                if (!lg.nome) continue;
                lg.id = novoId(); lg.criadoPor = eu; dados.listas.push(lg); gruposNovos++;
            }
            if (!Array.isArray(lg.subs)) lg.subs = [];
            (Array.isArray(g.subs) ? g.subs : []).forEach(function (sn) {
                if (sn && lg.subs.length < 30 && !lg.subs.some(function (x) { return chave(x.nome) === chave(sn); })) lg.subs.push(limparLista({ nome: "x", subs: [{ nome: sn }] }).subs[0]);
            });
            (Array.isArray(g.tarefas) ? g.tarefas : []).slice(0, 1000).forEach(function (bruta) {
                var t = limparTarefa(Object.assign({}, bruta, { lista: lg.id, resp: "admin" }));
                if (!t.t) return;
                var sb = bruta && bruta.subNome ? lg.subs.filter(function (x) { return chave(x.nome) === chave(bruta.subNome); })[0] : null;
                t.subcat = sb ? sb.id : "";
                if (dados.tarefas.some(function (x) { return !x.feito && x.lista === lg.id && (x.subcat || "") === t.subcat && chave(x.t) === chave(t.t); })) { repetidas++; return; }
                if (dados.tarefas.length >= MAX_TAREFAS) return;
                t.id = novoId(); t.criadoPor = eu; t.autor = autor; t.criadoEm = agora; t.feito = false;
                dados.tarefas.push(t); novas++;
            });
        }
        await salvar();
        return resposta({ importou: { novas: novas, repetidas: repetidas, gruposNovos: gruposNovos } });
    }

    /* ---------------- 🎉 Feriados de Ipatinga (lista editável; os nacionais vêm sozinhos) ---------------- */
    if (acao === "feriados") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var fl = corpo.padrao === true ? FERIADOS_LOCAIS_PADRAO : limparLocais(corpo.locais);
        if (!fl) return json({ erro: "Não entendi os feriados." }, 400);
        config.feriados = fl;
        await gravar(env, CH_CONFIG, config);
        ferLocais = fl;
        try { feriados = await feriadosDe(env, anosPara(url.searchParams.get("de"), url.searchParams.get("ate"), hojeBrasilia()), ferLocais); } catch (e) {}
        usarFeriados(feriados);
        return resposta();
    }

    /* ---------------- 🚦 Cadastro dos status (Farley, 26/dez/2026) ---------------- */
    if (acao === "statusCfg") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        if (!Array.isArray(corpo.lista)) return json({ erro: "Não entendi os status." }, 400);
        var usados = {};
        dados.tarefas.forEach(function (t) { if (t && t.st) usados[t.st] = 1; });
        var novosSt = corpo.lista.map(function (x) {
            if (x && x.novo === true && !x.id) x = Object.assign({}, x, { id: "x" + Math.random().toString(36).slice(2, 9).padEnd(7, "0") });
            return x;
        });
        var lsSt = listaStatus(novosSt)
            /* apagado e sem nenhuma tarefa com ele: some de vez (com tarefa, fica escondido para a tarefa continuar mostrando) */
            .filter(function (x) { return x.base || !x.off || usados[x.id]; });
        if (!lsSt.some(function (x) { return !x.off; })) return json({ erro: "Deixe pelo menos um status à vista." }, 400);
        config.status = lsSt.map(function (x) { var y = Object.assign({}, x); delete y.base; return y; });
        await gravar(env, CH_CONFIG, config);
        usarStatus(config.status);
        return resposta();
    }

    /* ---------------- ⏰ Horários reservados ---------------- */
    if (acao === "reservas") {
        if (!ehAdmin) return json(SO_ADMIN, 403);
        var rs = limparReservas(corpo.reservas);
        if (!rs) return json({ erro: "Não entendi os horários." }, 400);
        config.reservas = rs;
        await gravar(env, CH_CONFIG, config);
        return resposta();
    }

    /* ---------------- Link do calendário ---------------- */
    if (acao === "icsNovo") {
        var q = String(corpo.quem || eu);
        if (!ehAdmin && q !== eu) return json(SO_ADMIN, 403);
        if (q !== "geral" && !pessoas.some(function (p) { return p.id === q; })) return json({ erro: "Pessoa não encontrada." }, 400);
        config.ics[q] = novoCodigo();
        await gravar(env, CH_CONFIG, config);
        return resposta();
    }

    return json({ erro: "Ação desconhecida." }, 400);
}
