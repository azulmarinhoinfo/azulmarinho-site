/* =========================================================
   💾 BACKUP DOS DADOS (Farley, 26/dez/2026: apagou a tarefa Saúde sem querer e não tinha como voltar)
   - Diário: uma vez por dia (no primeiro acesso do Farley à agenda), copia as chaves de texto do KV DADOS
     (agenda:dados, agenda:config, financeiro, clientes, assinaturas, eventos...) para o R2 FOTOS em
     backups/diario/AAAA-MM-DD.json.gz. Fica os últimos 30 dias.
   - Antes de mudança grande (importar, juntar grupos, apagar grupo): copia agenda:dados em
     backups/antes/<data-hora>-<motivo>.json.gz. Fica os últimos 40.
   - Não copia fotos nem arquivos (valores com metadados de arquivo ou maiores que 2 MB) nem caches.
   Tudo compactado (gzip): cada backup tem poucos MB, bem longe do limite de 10 GB do R2.
   ========================================================= */
/* ⚡ 02/jan/2027: as fotos guardadas como texto (capas dos eventos, fotos da piscina) também ficam de fora: pesavam ~6 MB
   e o backup passava do limite de processamento do plano grátis */
var PULAR = /^(cli:foto:|agenda:cache|backup:|cache:|zap:midia|midia:|camp:midia|cmidia:|capa:|piscina:foto)/;
var MAX_VALOR = 2 * 1024 * 1024, MAX_TOTAL = 60 * 1024 * 1024;

function r2(env) { return env.FOTOS || null; }
async function gz(texto) { return await new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(); }
async function ungz(buf) { return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text(); }
function agoraBR() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString(); }

export async function backupDiario(env, hoje) {
    if (!env.DADOS) return false;
    try {
        /* ⚡ olha o dia primeiro: só mexe no R2 quando vai mesmo fazer o backup (lib/memo.js não guarda telas que usam o R2) */
        if ((await env.DADOS.get("backup:ultimo")) === hoje) return false;
        var b = r2(env); if (!b) return false;
        await env.DADOS.put("backup:ultimo", hoje);
        var chaves = {}, total = 0, cursor, n = 0;
        do {
            var l = await env.DADOS.list(cursor ? { cursor: cursor } : {});
            for (var i = 0; i < l.keys.length && n < 3000; i++) {
                var k = l.keys[i];
                if (PULAR.test(k.name) || (k.metadata && (k.metadata.tipo || k.metadata.arquivo))) continue;
                var v = await env.DADOS.get(k.name);
                if (v == null || v.length > MAX_VALOR || total + v.length > MAX_TOTAL) continue;
                chaves[k.name] = v; total += v.length; n++;
            }
            cursor = l.list_complete ? null : l.cursor;
        } while (cursor && n < 3000);
        var corpo = await gz(JSON.stringify({ em: Date.now(), dia: hoje, chaves: chaves }));
        await b.put("backups/diario/" + hoje + ".json.gz", corpo, { httpMetadata: { contentType: "application/gzip" }, customMetadata: { n: String(n), dia: hoje } });
        /* só os últimos 30 dias */
        var lim = new Date(Date.parse(hoje + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10);
        var lb = await b.list({ prefix: "backups/diario/" });
        for (var j = 0; j < lb.objects.length; j++) { var d = lb.objects[j].key.slice(15, 25); if (d < lim) await b.delete(lb.objects[j].key); }
        return true;
    } catch (e) { return false; }
}

/* chave (opcional, 28/dez/2026): qual chave do KV vai no backup (padrão agenda:dados), ex. "caixa:geral" */
export async function backupAntes(env, motivo, dados, chave) {
    var b = r2(env); if (!b) return false;
    try {
        var ts = agoraBR().slice(0, 19).replace(/[:T]/g, "-");
        var corpo = await gz(JSON.stringify({ em: Date.now(), motivo: motivo, chaves: { [chave || "agenda:dados"]: JSON.stringify(dados) } }));
        await b.put("backups/antes/" + ts + "-" + String(motivo || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) + ".json.gz", corpo, { httpMetadata: { contentType: "application/gzip" } });
        var la = await b.list({ prefix: "backups/antes/" });
        var ks = la.objects.map(function (o) { return o.key; }).sort();
        for (var i = 0; i < ks.length - 40; i++) await b.delete(ks[i]);
        return true;
    } catch (e) { return false; }
}

/* Lista os backups (mais novos primeiro) */
export async function listarBackups(env) {
    var b = r2(env); if (!b) return null;
    var r = [];
    for (var p of ["backups/diario/", "backups/antes/"]) {
        var cursor;
        do {
            var l = await b.list(cursor ? { prefix: p, cursor: cursor } : { prefix: p });
            l.objects.forEach(function (o) { r.push({ chave: o.key, tam: o.size, em: o.uploaded ? new Date(o.uploaded).getTime() : 0, tipo: p.indexOf("diario") >= 0 ? "diario" : "antes" }); });
            cursor = l.truncated ? l.cursor : null;
        } while (cursor);
    }
    return r.sort(function (a, z) { return z.em - a.em; });
}

/* As tarefas de dentro de um backup */
export async function tarefasDoBackup(env, chave) {
    var b = r2(env); if (!b || !/^backups\/(diario|antes)\/[A-Za-z0-9._-]+\.json\.gz$/.test(chave || "")) return null;
    var o = await b.get(chave); if (!o) return null;
    var j = JSON.parse(await ungz(await o.arrayBuffer()));
    var d = j && j.chaves && j.chaves["agenda:dados"] ? JSON.parse(j.chaves["agenda:dados"]) : null;
    return d && Array.isArray(d.tarefas) ? { em: j.em, tarefas: d.tarefas, listas: d.listas || [] } : { em: j.em, tarefas: [], listas: [] };
}
