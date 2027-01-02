/* =========================================================
   📥 Pedido da IA vira tarefa na agenda (Farley, 30/dez/2026: "chega uma notificação pra mim, talvez até crie uma tarefa pra
   mim, lá na minha agenda, falando que o [cliente] quer reservar um horário, só pra me ver de alguma forma... E não ficar
   perdido isso"). A IA continua sem ver a agenda: quem escolhe o horário é ele, em /pedidos/.
   • Pedido NOVO da IA → uma tarefa "📥 <nome> quer marcar: <serviço>" no grupo da empresa (Informática, Volt…; sem o grupo,
     o primeiro da agenda), para hoje, sem horário, com os dias e o turno que o cliente pediu e o link do pedido.
   • Pedido agendado ou arquivado em /pedidos/ → a tarefa fecha sozinha (origem { tipo: "pedido", id }).
   Nenhum nome ou telefone aqui: tudo vem do pedido, no KV.
   ========================================================= */
import { lerDados, gravar, CH_DADOS, limparTarefa, novoId } from "./agenda.js";
import { SEGS } from "./pedidos.js";

function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
function hojeBR() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
function listaDe(dados, seg) {
    var alvo = norm((SEGS[seg] || {}).grupo || "");
    var l = (dados.listas || []).filter(function (x) { return alvo && norm(x.nome) === alvo; })[0]
        || (dados.listas || []).filter(function (x) { return alvo && norm(x.nome).indexOf(alvo.slice(0, 6)) >= 0; })[0]
        || (dados.listas || [])[0];
    return l ? l.id : "";
}
export async function tarefaDoPedido(env, p) {
    if (!p || !p.id) return null;
    var dados = await lerDados(env);
    var ja = (dados.tarefas || []).filter(function (t) { return t && t.origem && t.origem.tipo === "pedido" && t.origem.id === p.id; })[0];
    if (ja) return ja;
    var s = SEGS[p.seg] || {}, quando = [Array.isArray(p.dias) ? p.dias.join(", ") : p.dias, p.turno].filter(Boolean).join(" · ");
    var t = limparTarefa({ t: ("📥 " + (p.nome || "Cliente") + " quer marcar: " + (p.servico || "atendimento")).slice(0, 200),
        nota: "Pedido que a IA do WhatsApp colheu" + (s.curto ? " (" + s.curto + ")" : "") + "." + (quando ? "\nO cliente pediu: " + quando + "." : "") +
            (p.cidade ? "\n📍 " + p.cidade : "") + (p.obs ? "\n📝 " + String(p.obs).slice(0, 300) : "") +
            "\n\nEscolha o horário e responda em /pedidos/ (a tela mostra seus horários livres). Agendou ou arquivou o pedido? Esta tarefa fecha sozinha.",
        lista: listaDe(dados, p.seg), resp: "admin", prio: 2, prazo: hojeBR(), origem: { tipo: "pedido", id: p.id } });
    t.id = novoId(); t.criadoPor = "admin"; t.autor = "🤖 IA do WhatsApp"; t.criadoEm = Date.now(); t.feito = false;
    dados.tarefas.push(t);
    await gravar(env, CH_DADOS, dados);
    return t;
}
export async function fecharTarefaPedido(env, p) {
    if (!p || !p.id || (p.status !== "agendado" && p.status !== "arquivado")) return false;
    var dados = await lerDados(env), mudou = false;
    (dados.tarefas || []).forEach(function (t) {
        if (t && !t.feito && t.origem && t.origem.tipo === "pedido" && t.origem.id === p.id) { t.feito = true; t.feitoEm = Date.now(); t.feitoPor = p.status === "agendado" ? "📅 agendado no pedido" : "🗄️ pedido arquivado"; mudou = true; }
    });
    if (mudou) await gravar(env, CH_DADOS, dados);
    return mudou;
}
