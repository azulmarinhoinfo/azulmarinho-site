# Site Azul Marinho (azulmarinhoinfo.com.br)

Site 100% estático (HTML, CSS e JavaScript puro), publicado pelo **Cloudflare Pages**
(projeto `azulmarinho-site`). Cada alteração salva na branch `main` do GitHub vai
para o ar sozinha em cerca de 1 minuto.

## Páginas

| Endereço | O que é | Arquivo |
|---|---|---|
| `/` | Página principal: destaque rotativo (próximo evento, camisas da Sports, serviços) e os 3 caminhos | `index.html` |
| `/informatica/` | Cartela de serviços da Azul Marinho Informática e contatos | `informatica/index.html` |
| `/eventos/` | Próximo evento no topo e, abaixo, os que já aconteceram | `eventos/index.html` |
| `/eventos/evento.html?id=...` | Página de cada evento, com o tema (cores) do mês | `eventos/evento.html` |
| `/manutencao/` | Desativada (dez/2026): o endereço leva para 📋 Tarefas › 🏠 Casa. Na primeira abertura da agenda, `migrarManutencao` (lib/agenda.js) copia os serviços para o grupo 🏠 Casa (subcategoria = tipo de serviço: Elétrica, Hidráulica, Alvenaria, Pintura...; campo 📍 cômodo) e a lista de compras para 🛒 Compras › Casa. Os dados antigos ficam no KV `manutencao:lista` e `manutencao:compras` como cópia. |
| `/atendimentos/` | Atendimentos da Informática (particular, login do 🔑 Entrar; admin e operador): 🎫 chamados numerados com etapas, orçamento, anotações, WhatsApp pronto por etapa e comprovante; 👥 clientes (nome/telefone também vão para o cadastro único `contatos`); 📅 agenda com aviso no celular (ntfy) e link de calendário; 📦 estoque (peça usada em chamado sai sozinha); 💰 caixa da Informática (só admin; 💵 Recebi do chamado entra sozinho). KV `atend:*` (`functions/api/atendimentos.js`, `lib/atendimentos.js`, `functions/api/atendimentos-agenda.ics.js`). Operador só adiciona, muda etapa e anota; edita só o que criou (na agenda, edita todos e vê o link do calendário); não apaga e não mexe em valores | `atendimentos/index.html` |
| `/agenda/` | 📋 Tarefas e agenda (particular, login do 🔑 Entrar; admin e operador): ✅ tarefas no estilo Lembretes/To Do (grupos com subcategorias, 📍 cômodo da tarefa com filtro por cômodo, ⚙️ Grupos para criar/editar/ocultar só para si/excluir/ordenar, prioridade, ⭐ importante, #etiquetas, passos (cada passo pode ter 📅 dia/hora e ⏱ tempo; passo com dia aparece na agenda; o tempo soma no total da tarefa), repetir (todo dia, semana, mês ou ano, ou em dias escolhidos: ex. seg e qui, ou dias 5 e 20 do mês; 📆 só em datas escolhidas sem ser todo mês; "repetir até" um dia; na agenda a tarefa que repete aparece 🔁 em todas as próximas vezes, ocupando o horário, mas continua sendo uma tarefa só: clicar abre ela e não dá para arrastar uma vez só), "Também aparece em" outros grupos/subgrupos, ✖ Não fiz (sai da lista sem apagar e conta na 🎯 efetividade do painel; o botão "✖ Não fiz: mostrando / 🙈 escondidas" ao lado de "Mostrar concluídas" mostra ou esconde essas tarefas nas listas e na pesquisa, e a escolha fica guardada no aparelho), ➕ Nova tarefa abre o formulário completo (a pesquisa fica sempre à vista), ⭐ Importantes mostra só as marcadas com ⭐, ❗ Prioridade alta mostra só as de prioridade 🔴 Alta, prazo, quem faz: Farley, Nayane ou 👥 os dois), botão 📅 Adicionar à agenda (mostra o que já tem no dia, choques e horários livres), 📅 agenda geral / de cada pessoa juntando tarefas dos eventos, atendimentos, piscina, assinaturas (só admin) e loja Sports (parcelas e pós-venda), vista por ☀️ Dia, Semana ou Mês, cada uma em 📃 Lista ou 🗓️ Grade (◀ ▶ anda um dia, uma semana ou um mês; Hoje volta para hoje; no celular a grade da semana cabe na tela inteira; tocar num dia da semana ou do mês abre aquele dia; a escolha fica guardada no aparelho), com aviso de choque de horário (uma linha só; tocar em "ver" mostra quais); tocar num item de evento, piscina ou atendimento abre uma janelinha para marcar feito/✖ não fiz, mudar dia e hora, anotar e (piscina) marcar os passos, sem sair da agenda (KV `agenda:piscina` guarda as mudanças da piscina, que valem também na /piscina/, no aviso do celular e no calendário do iPhone); ↔️ arrastar na semana muda dia e hora (computador: arrastar; celular: segurar o dedo na tarefa e arrastar, sem atrapalhar a rolagem); botões "✓ Concluídas" e "✖ Não fiz" na agenda mostram ou escondem o que já foi feito ou não feito (a tarefa ✖ Não fiz aparece na agenda com ✖; a escolha fica guardada no aparelho); 🔎 procurar em tudo que a agenda mostra; 📺 grupo Assinaturas com os lembretes do ano (renovação em 1/nov, prazo 15/dez, cobranças de 5, 10 e 13/jan, links, senhas e grupos em 15/jan, depois que o pagamento cai), criados uma vez e repetindo todo ano, e as 📋 pendências da página /assinaturas/ viram tarefa sozinhas (uma vez por ano cada; as de senhas, links, e-mails e troca de senha criadas em dezembro ou até 14/jan nascem com prazo 15/jan; em 23/dez/2026 as que já existiam foram passadas para 15/01/2027, com cópia de antes no KV `agenda:backup:assinJan15`); botão 💰 Financeiro na tarefa (só aparece aberto quando a tarefa tem dinheiro): 💵 a receber (quem paga, WhatsApp, valor, área; ✓ Recebi e 📲 cobrar no WhatsApp com o Pix) ou 💸 a pagar (a quem pagar, valor; ✓ Paguei tira do caixa), inteiro ou em partes nos passos; todo mês a partir do dia 10 a tarefa "💰 Pagamentos pendentes" (um passo por pessoa devendo: assinaturas, pagamentos de tarefas e parcelas da loja Sports); aba 💰 Caixa (só admin) = fluxo de caixa de todo o site (`lib/financeiro.js`): entrou, saiu, resultado, a receber e a pagar no mês, tabela por área (eventos, camisas, assinaturas, informática, outro), barras de entradas e saídas do ano, ⏳ contas em aberto (tarefas, lançamentos marcados para o dia, contas dos eventos, chamados da Informática prontos e não pagos, parcelas da loja Sports) com filtro a receber/a pagar, e o que entrou e saiu no mês juntando tarefas, caixa geral, loja Sports, caixa da Informática (`atend:caixa`), caixa dos eventos e assinaturas; lançar entrada ou saída, já feita ou em aberto para um dia, com conta/banco (campo `conta`, pronto para ligar os bancos no futuro), ✓ marcar como feito e apagar só os lançados aqui (KV `caixa:geral`, `lib/caixa.js`; assinaturas recebidas vêm das próprias assinaturas, sem lançar duas vezes; 👕 camisas vêm da loja Sports: os pagamentos das encomendas e as entradas pagas do caixa de lá; receber uma parcela da loja por uma tarefa dá a baixa na encomenda, com histórico que dá para desfazer; ✓ Recebi de qualquer tarefa ou passo da área camisas também dá a baixa na loja: acha o cliente pelo WhatsApp ou nome, paga as parcelas mais antigas primeiro e o resto vira pagamento da encomenda que ele deve, sem lançar no caixa geral para não contar duas vezes; ↩ Desfazer volta tudo lá); 📊 painel, e link de calendário por pessoa para o iPhone/Google (`/api/agenda.ics?k=`). Faixa "hoje" na página inicial para quem entrou. KV `agenda:dados`, `agenda:config` (`functions/api/agenda.js`, `lib/agenda.js`, `functions/api/agenda.ics.js`). Operador cria para ele ou para os dois, muda as dele e as dos dois, apaga só as que criou; tarefa 🔒 particular do Farley aparece para ele só como "Ocupado" (tarefa 👥 dos dois nunca é particular) | `agenda/index.html` |
| `/financeiro/` | 💰 Financeiro (só o administrador; middleware como as Assinaturas): painel (saldo nas contas, livre fora das metas, entrou/saiu, resultado, 12 meses, caixa de cada empresa, gastos por categoria, próximas contas), lançamentos (lançar com empresa, conta/cartão, categoria e subcategoria; em aberto; movimentos com filtros; ✏️ mudar), 🏦 contas (bancos, cartões, dinheiro; só os 4 últimos números), 🏢 empresas (áreas, bancos e cartões de cada uma), 🎯 metas (aba 🎯 Metas, 21/dez/2026: 🛍️ produto, 🎓 serviço ou curso e ✈️ viagem e lazer (23/dez, grupos `servico` e `lazer`), 🏠 meta grande, 🛟 reserva de emergência e 🐷 cofrinho; valor por mês → o prazo é calculado e recalculado a cada depósito ou mudança do valor; 💡 avaliação de cada meta (boa, dá mas, repensar); 🛒 Compras do mês: lista de desejos, escolher o que comprar no mês, aviso na agenda N dias antes da promoção da Shopee M/M e no dia; limite para metas e compras = % (padrão 50) da sobra média dos 3 meses antes, das empresas escolhidas em ⚙️ Regra do limite; passar do limite só pergunta "tem certeza?", nunca bloqueia; `fin:config` campos `compras`, `escolhas`, `regra`; `sobraMetas` em `lib/fin-config.js`) 🏦 empréstimos (aba 🏦 Empréstimos, 23/dez/2026: dois tipos, 🏦 banco ou financeira com parcelas fixas (pessoal, consignado, financiamento, FGTS, cooperativa) e 🤝 pessoa (parcelas combinadas ou "vou pagando quando der", com prazo); campos: credor, quanto recebeu, nº e valor das parcelas, 1º vencimento, parcelas já pagas antes, juros (% ao mês; vazio = calculado pela tabela Price), CET, como paga, conta e empresa; cada parcela que falta vira conta a pagar no caixa geral (origem `emp:<id>:<nº>`, categoria `emprestimos`), aparece em ⏳ Em aberto e na agenda e o Open Finance liga quando o débito cai; mudar o empréstimo refaz só as em aberto; pagamento avulso `emp:<id>:a…`; ✓ Quitado tira as em aberto; 💵 Emprestei para alguém (lado `receber`: parcelas viram contas a receber, avulso = Recebi); empréstimo sem parcelas vira tarefa no grupo Financeiro da agenda (origem `emprestimo`, sem data ou com o prazo; quitado = feita; apagado = some); `fin:config` campo `emprestimos`, `lib/emprestimos.js`) e 📂 categorias; ⇄ transferências entre contas (não contam como entrada nem saída) e 💳 pagar a fatura; cartão com dívida, fatura fechada (pelo dia de fechar e vencer), próxima fatura e limite disponível; compra em várias vezes (uma parcela por mês); lembretes na agenda para guardar nas metas (dia escolhido) e para pagar a fatura no vencimento. Cadastro no KV `fin:config` (`lib/fin-config.js`), movimentos de `lib/financeiro.js`, API `functions/api/financeiro.js` (lançar, pagar e apagar continuam em `/api/agenda`). A aba 💰 da agenda leva para cá, e a conta em aberto lançada à mão aparece na agenda (fonte 💰 Financeiro). 🏦 Bancos pelo Open Finance (`/financeiro/bancos.html`, aba 🏦 Contas › 🔄 Puxar dos bancos): Meu Pluggy (grátis para uso próprio); guarda Client ID/Secret e o Item ID de cada banco (de quem é: Farley ou Nayane) no KV `fin:bancos`, puxa os movimentos para o caixa geral (origem `banco:<conta>:<id>`, ou liga ao que já estava lançado), fatura paga e transferência entre contas ligadas viram ⇄ transferência; puxa sozinho ao abrir o Financeiro (no máximo a cada 6 h). `lib/bancos.js`, `functions/api/bancos.js`. |
| `/automacao/` | 🤖 Automação (só o administrador; middleware como o Financeiro; link 🤖 no menu de quem entrou): um cartão por serviço da automação da casa (endereços, VPS, Home Assistant, Portainer, Claude Code na VPS, próximos passos), com informações (texto, 🔗 link, ⌨️ código com Copiar, 🔑 senha) e anotações; ＋ Novo serviço, ✏️ editar, ▲▼ ordenar. **Nenhuma senha**: campo de senha (ou com nome de senha/token) vira sempre "Kaspersky" no servidor. Os dados ficam só no KV `automacao:dados` (`functions/api/automacao.js`), nunca em arquivo do repositório (ele é público). As primeiras anotações (19/dez/2026) vêm trancadas na página e só abrem com o código que o Claude mandou no chat (botão 📥 Trazer, só com a lista vazia). 🏠 Painel da casa no topo: o Home Assistant dentro da página (iframe), com ↻ Recarregar, ↗ Abrir em outra aba e ✏️ Endereço; o endereço https (Caddy na VPS, nome grátis do sslip.io) fica só no KV, campo `painel` (`acao: "painel"`); a página sugere o endereço a partir do http://IP:8123 anotado num cartão. No HA: `http: use_x_frame_options: false` e `trusted_proxies` do Caddy. **📘 Guia** (23/dez/2026, texto fixo na página, sem IP nem usuário): cada acesso em uma frase, o que o site faz e dicas de segurança. **📥 Trazer os acessos novos**: segundo lote trancado (`TRANCADO2`, lote `2026-12-23`, código novo mandado no chat) que entra pela `acao: "juntar"`: acrescenta os cartões que faltam (Contabo, SSH, arquivo de credenciais, Evolution, n8n, Caddy, site, loja Sports, Cloudflare, GitHub, Registro.br, Meu Pluggy, Kaspersky); cartão com o mesmo nome não muda, só ganha o "Para que serve" se estava vazio; o KV guarda `lotes` para não trazer duas vezes. | `automacao/index.html` |
| 🎉 Feriados, 🗓️ dia útil e 🎨 cores (agenda) | 24/dez/2026 (Farley). **Feriados**: nacionais calculados para qualquer ano e conferidos com a BrasilAPI (KV `feriados:nac:<ano>`, 30 dias) + os de Ipatinga, editáveis em 📅 Agenda › 🎉 Feriados (só admin; `agenda:config.feriados`; padrão: 29/04 Emancipação, Corpus Christi e 15/08 Assunção, pela Portaria Conjunta TJMG 1.798/2026). Na agenda o dia fica vermelho com o nome (Carnaval = ponto facultativo, amarelo, conta como dia útil); horário reservado só de dias de semana (ex.: 💼 Futurotec) não aparece em feriado. **Dia útil**: na tarefa que repete, "🗓️ Se cair no sábado, domingo ou feriado" → Fica no dia / ↩ Dia útil antes / ↪ Dia útil depois (`repUtil`); a vez vai para o dia útil e o dia de sempre fica em `agBase`/`prazoBase` com `utilAj` (as próximas contam do dia certo, ex.: timesheet do último dia do mês). Regras em `lib/agenda.js` (`usarFeriados`, `diaUtil`, `ajustarUtil`) e `lib/feriados.js`. **Cores**: cada tarefa sai na cor do seu grupo; em ⚙️ Grupos, o quadradinho colorido de cada grupo muda a cor (ação `coresListas`), aviso de cor repetida e botão "🎨 Dar uma cor diferente para cada um"; no ✏️ do grupo, 18 cores ou 🎨 Outra cor. | `agenda/index.html`, `lib/feriados.js` |
| 25/dez/2026 (Farley): agenda, eventos e painel | **Agenda de segmento** mostra em cinza o que é das outras agendas (botão 👀 Outras agendas). **Filtros**: tarefa do grupo Assinaturas, Eventos, Piscina, Sports ou Financeiro obedece ao botão daquela página (`chaveFiltro`). **Tarefa**: 🚦 Status, 🗺️ Endereço e 👤 Cliente só em grupo de cliente (`grupoDeCliente`), 💰 some do Geral/Pessoal/Igreja/Futurotec; ⏭ Próximo dia (primeiro horário vago do dia seguinte); 📋 O que tem no dia dentro de cada passo; status 🧾 Emitir nota fiscal. **⛪ Missa**: tarefa ou horário reservado com "missa" mostra a liturgia do dia (`assets/js/liturgia.js`, calculada sem outro site; leituras pelo link do Vatican News). **/igreja/** (só admin): liturgia, terço, orações, catecismo, canais. **Caixa do evento**: quantidade × valor de cada (`q`, `vu`; `v` continua sendo o total). **Padronização**: 🤖 Jarvis como responsável (`resp: "jarvis"`), ＋ Novo grupo (`ajustes.grupos`), detalhes e ⏱️ tempo maior/médio (`statsTempo`), 🔍 zoom, 🔁 a mesma tarefa em mais de um dia (padrão: 7ª posição `[{d,ini,fim}]`; evento: `t.mais = [{dia,ini,fim}]`, na agenda como `evtx-…`, somem ao concluir). **🔐 Menu**: topo com Tarefas, Agenda, Financeiro, Rotas do dia e Central do WhatsApp; Casa na ordem Redes, Volt, Automação, Vigia, Piscina. | `agenda/index.html`, `admin/index.html`, `lib/agenda.js`, `assets/js/segmentos.js`, `assets/js/liturgia.js`, `igreja/index.html` |
| 26/dez/2026 (Farley): tarefas num padrão só | **🌊 Piscina vira tarefas**: uma vez só (`dados.feitos.pisTarefas`, `semearPiscina` em `lib/agenda.js`) a rotina de `piscina/agenda.js` virou 5 tarefas do grupo 🌊 Piscina (sexta, sábado, domingo, quarta e o algicida a cada 2 semanas), `origem.tipo = "piscina"`; `piscina:config.tarefas = true` desliga a rotina antiga na agenda, no aviso da piscina, no calendário da piscina e no cronograma dos eventos; a /piscina/ (Hoje, Painel, Rotina e Calendário) lê as tarefas (`rotina` no GET `/api/piscina/config`) e marca nelas (`sub`, `feito`). **🔁 A cada N** (`repCada`, 2 a 12; só sem dias escolhidos). **Data da lista = próxima ação**: passo que falta com dia antes do dia da tarefa (`dataTf`). **🎨** o que vem das páginas sai na cor do grupo daquela página (`corExterno`); cartão levemente pintado. **👥 Os dois** = Farley e Nayane, nunca 🤖 H4/Bob (`daPessoa`). Repetir + 📅 horário: o horário vale para todas as vezes (aviso no formulário com as próximas datas). | `agenda/index.html`, `lib/agenda.js`, `piscina/hoje.js` |
| 26/dez/2026 (Farley): 🎯 metas | **Metas** (`lib/fin-config.js` limparMeta): prioridade `pr` (0 a 3, igual às tarefas: nenhuma, 🔵 baixa, 🟠 média, 🔴 alta) e ⭐ `flag` importante, 📂 `dest` [{lista, subcat}] (grupos da agenda para onde vai), 👥 `quem` (eu, ela, ambos), 🧩 `itens` (kit: id, nome, v, link, ok, `pr` prioridade 0 a 3; valor da meta = soma se vazio; no cartão, cada item tem 🛒 Comprar em <mês> e no 📝 Escolher as compras aparece um por um: compra com `metaId` + `itemId`, ✓ Comprei marca só o item e a meta continua aberta), `particular` (meta "minha": 🔒 só eu, padrão, ou `false` = a Nayane vê a tarefa da meta na agenda). Na aba 🎯 Metas: 🔎 pesquisa, filtros por tipo, prioridade, de quem e destino; 📝 Escolher as compras também lista as metas (compra com `metaId`; ✓ Comprei conclui a meta). **Metas → tarefas** (`lib/metas-tarefas.js`, chamado pelo `/api/financeiro`): cada meta aberta = uma tarefa em 💰 Financeiro › Metas + os destinos (origem `meta`), sem data até ganhar "Quero até" ou data na agenda; e uma vez a tarefa "🎯 Revisar as metas" (👥, todo 1º domingo do mês). **📅 Todo mês num dia da semana** (`repSem` = [n, dia], n 5 = último) nas tarefas. | `financeiro/index.html`, `lib/metas-tarefas.js`, `functions/api/financeiro.js` |
| 26/dez/2026 (Farley): 📲 WhatsApp pela Central | "Todos os lugares que tem esse botão de enviar uma mensagem para o WhatsApp... ele vai para o painel do atendimento." Nas páginas de dentro (Clientes e responsáveis de empresa, Atendimentos, cobrança da tarefa na agenda, Assinaturas, Gestão da Sports /loja/, painel dos Eventos, Rotas e os pedidos da própria Central) o botão do telefone abre `/whatsapp/?tel=<número>&de=<segmento ou área>&nome=&texto=#atendimento`: a Central abre a conversa aberta daquele número ou cria uma (ação `abrir` do `/api/conversas`, você atendendo, **nada é enviado**) na fila do segmento (`f.seg`/código; eletrica→automacao, camisas→sports; eventos e sem fila → 💬 Geral) e põe a mensagem pronta na caixa. Ao lado do Enviar, **📲 Abrir no WhatsApp** abre o número no WhatsApp com o texto da caixa (reserva se a Central falhar); se a conversa nem abrir, aparece um aviso com o mesmo botão. Sem número (escolher conversa ou grupo) continua indo ao WhatsApp. Convite de evento com foto continua indo direto ao WhatsApp (a foto é colada lá). Os botões públicos (clientes falando com a Azul Marinho) não mudaram. **Mesmo número com e sem o 9** (`variantes` em `lib/zap-central.js`) é uma conversa só; conversa com pessoa atendendo (ou cliente esperando) vale em qualquer instância e o `/api/zap/atendimento` (GET) e o `/api/zap/entrada` devolvem `humano`/`nao_responder` = true: o H4 não responde; volta sozinho ao H4 24 h depois da última mensagem de quem atende. | `whatsapp/index.html`, `functions/api/conversas.js` |
| 27/dez/2026 (Farley): 📋 Organização com tudo | "Se eu for dentro de organização, eu devo achar todos os lugares do site." Na 🏠 Casa (`/casa/`), a 📋 Organização tem Tarefas, Agenda e Financeiro, depois **Para todas as empresas** (💬 WhatsApp, 📣 Campanhas, 👥 Clientes, 🎫 Atendimentos, 🗺️ Rotas, 🧾 Nota, 🔔 Avisos, 👤 Quem entra, 🔎 Procurar, ⛪ Igreja) e **Cada empresa** (Informática, Vigia, Volt, Sports, Eventos, Assinaturas). Página nova: acrescente um cartão ali. Na tela, os robôs se chamam só **Bob** e **H4** (ids internos `sexta` e `jarvis` continuam). | `casa/index.html` |
| 27/dez/2026 (Farley): 🛒 grupo Compras saiu | O grupo 🛒 Compras das tarefas foi apagado: o que precisa comprar fica nas 🎯 Metas do Financeiro. As 8 compras de Compras › Casa (lâmpadas, bocal, refletores, vindas da antiga Manutenção) viraram a meta "Material elétrico da casa" (destino 🏠 Casa › Elétrica); as tarefas originais estão na 🗑️ Lixeira da agenda. "Divulgar vendas (Variadas)" foi para 📥 Geral › Vendas Variadas. Nada no código criava tarefas nesse grupo (a migração da Manutenção roda uma vez só e já rodou). | `lib/agenda.js` |
| 26/dez/2026 (Farley): 🚦 cadastro dos status | "precisa em um lugar poder cadastrar os status... na informática, no Vigia, no Volt, no Esportes, ou fazer um status para todos". Tela **🚦 Status** (só admin): botão na 📅 Agenda (ao lado de 🎉 Feriados), "⚙️ Cadastrar status" ao lado do 🚦 Status na tarefa, ou `/agenda/#status`. Criar, renomear, ícone, cor, ⬆️⬇️ ordem, 🌐 Todos ou só alguns segmentos (vale nas tarefas do grupo do segmento, `grupoDoSeg`), 🏁 Encerra (só conclui) e 🗑️ (esconde; apagado sem tarefa usando some de vez). Guardado em `agenda:config.status` (ação `statusCfg` do `/api/agenda`); `listaStatus`/`usarStatus`/`statusDe` em `lib/agenda.js` juntam com a base `STATUS` (os 8 de sempre continuam com o mesmo id, ex. `pagto` abre o 💰); status novo tem id `x…`. O `/api/agenda` e o `/api/clientes` mandam `status` e a página guarda no aparelho (`am:status`, lido por `assets/js/segmentos.js`). As etapas dos chamados (/atendimentos/) e das encomendas da Sports continuam fixas. | `agenda/index.html`, `lib/agenda.js`, `functions/api/agenda.js`, `functions/api/clientes.js` |
| 27/dez/2026 (Farley): 🟠 registros da piscina | Os 8 registros laranja da casa de máquinas (fotos de 20/dez) ganharam nome e lugar: 1 Escada, 2 Cascata, 3 Aspiração lateral, 4 Aspiração fundo (canos com etiqueta), 5 Entrada do ionizador, 6 Desvio do ionizador, 7 Saída do ionizador, 8 Esgoto (sem etiqueta; nomes pelo caminho das setas FLUXO). Números desenhados em `piscina/fotos/cm-registros.jpg` (1-4) e `cm-visao-geral.jpg` (5-8), com legenda na aba Casa de máquinas. No 3D (`piscina/modelo-3d/`) cada registro é um item com pino próprio (ids `regEscada`, `regCascata`, `regLateral`, `regFundo`, `regEntIon`, `regDesvio`, `regSaiIon`, `regEsgoto`); o retorno sobe pelo ionizador e desce (canos `sobeIon`, `desvio`, `principal`) e o esgoto corre encostado no muro com o visor. | `piscina/index.html`, `piscina/modelo-3d/index.html` |
| 27/dez/2026 (Farley): 📋→🎯 tarefa manda na meta | Mudou o nome ou os passos da tarefa de uma meta na agenda (qualquer ação que salva), a meta do Financeiro fica igual: nome = nome da tarefa sem o 🎯, itens do kit = passos (feito = ✓; "Nome · R$ 12,50" vira o valor; item de mesmo nome guarda id, link e prioridade). `chaveMetaTarefa`/`metaDaTarefa` em `lib/metas-tarefas.js`, chamados no `salvar()` do `/api/agenda`. Uma vez (`dados.feitos.metaEspelho`) juntou o que já estava diferente sem tirar item (ex.: meta Refletores → Iluminação com os 8 passos). | `lib/metas-tarefas.js`, `functions/api/agenda.js` |
| 26/dez/2026 (Farley): 🔎 busca geral | Para quem entrou: 🔎 Procurar no menu (atalho Ctrl+K ou "/"), `assets/js/busca-geral.js` (carregado pelo `site.js`): "Nesta página" (o que está na tela e bate; tocar leva até lá) e "No site todo" pelo `GET /api/busca?q=` (`functions/api/busca.js`): tarefas, grupos e subcategorias, eventos e, só o administrador, clientes, metas, compras, empréstimos, lançamentos e nomes dos cartões da Automação. Tarefa 🔒 particular não aparece para o operador. | `assets/js/busca-geral.js`, `functions/api/busca.js` |
| 26/dez/2026 (Farley): ⏭ não repetir mais este mês | Na tarefa que repete mais de uma vez no mês (ex.: cobrar dias 1, 10 e 15), o botão "✓ Concluir e não repetir mais este mês" conclui e a próxima vez já é no mês seguinte (`pularMes` na ação "feito", `proximaForaDoMes` em `lib/agenda.js`). Só aparece quando a próxima vez cai no mesmo mês. Sem pergunta ao concluir. | `agenda/index.html`, `lib/agenda.js` |
| 26/dez/2026 (Farley): 📺 vencimentos viram tarefas | `sincronizarVencAssin` (`lib/agenda.js`), ao abrir a agenda (admin): cada assinatura ativa com vencimento vira tarefa em 📺 Assinaturas › Vencimentos (origem `assinatura`, id `venc<sid>`), repete todo mês ou todo ano; arrastar, editar e concluir como as outras. `vencKey` guarda o vencimento: mudou em /assinaturas/, a tarefa vai para a nova data. A do dia da renovação (10/01) fica só no texto da renovação. `agenda:config.vencTarefas` tira o item antigo "📺 Vence". | `lib/agenda.js`, `functions/api/agenda.js` |
| 27/dez/2026 (Farley): 💼 H4 | Para o cliente o agente se chama **H4** (antes "Jarvis"; o id interno continua `jarvis`, e o `/api/zap/proximo?agente=jarvis` troca "Jarvis" por "H4" em texto antigo gravado). **📬 Chegou a encomenda**: encomenda da Sports marcada como Chegou (na /loja/ ou no painel da loja, a partir de 27/dez) entra sozinha na fila do H4, uma vez por encomenda (marca `a|sp:<id>|chegou` em `zap:jarvis:estado`; no 🧪 Teste vai uma vez por encomenda para o número de teste), sem cobrança no texto; o botão manual continua. **💰 Cobranças fora do H4**: `COBRANCAS_H4 = false` em `lib/zap-jarvis.js` desliga lembrete/vencimento/atraso e a campanha 💰 cobrança de assinatura (nem teste). |
| 27/dez/2026 (Farley): 🤖 Bob nas tarefas dos eventos | **Quem faz** das tarefas do evento e do padrão tem 🤖 **Bob** (`sexta`) e 🤖 H4 (`jarvis`); filtros do padrão com os dois (foto de ⚙️ 🖼️ Fotos). Escolhendo o Bob aparece **O que o Bob faz**: 🔔 Só me avisar no celular ou 📲 Mandar para os convidados (`ag = {faz, msg, para}`; no padrão, 8ª posição da linha; o evento novo herda). Tarefa de convite, confirmação, lembrete ou agradecimento manda a mensagem pronta (com robô em Quem faz, só se for Bob + 📲; agradecimento sem link das fotos não sai e avisa). Outra tarefa manda o texto escrito ([nome], [link], [fotos]) pela fila do Bob, modo `tarefa` (`tid`, `so: "conf"`), uma vez por convidado (marca `tarefa:<tid>`), no horário do Bob; no 🧪 Teste vai só para o número de teste. H4 só avisa. Na agenda (/agenda/), a chave do robô só aparece como aviso quando ele está desligado ou em teste. | `admin/index.html`, `lib/zap.js`, `functions/api/zap/*.js`, `agenda/index.html` |
| 27/dez/2026 (Farley): 🟢 livres no padrão | No editor da tarefa padrão (dia principal e cada 🔁 outro dia), botões com os **horários livres** daquele dia (toque = começa ali, mantendo a duração) e aviso "⚠️ cruza com" quando o horário escolhido bate. Ocupado = horários reservados da Rotina no dia da semana (💼 Futurotec, missa...), 😴 00:00 às 07:00 e as outras tarefas do padrão no mesmo dia, de qualquer pessoa ou robô. Só sugere: qualquer horário continua valendo (`padOcupados`, `padLivresHTML`). | `admin/index.html` |
| 27/dez/2026 (Farley): ⏰ horário da tarefa e 🔒 convite pronto | Tarefa do evento com o Bob em "📲 Mandar": vale o horário da tarefa (item da fila com `hd`/`ha` = começa/termina; sem fim, 2 h) no lugar do horário do Bob; o resto da fila continua no horário do Bob. **🔒 Convite pronto** (`ev.convitePronto`): o convite automático só sai depois de marcado (na tarefa do convite ou no aviso da aba Convidados); evento que já mandou convite para alguém conta como pronto. Confirmação, lembrete e agradecimento sem trava. | `admin/index.html`, `functions/api/zap/proximo.js`, `functions/api/admin/zap.js` |
| `/agenda/?seg=<id>` | 📋 Tarefas e agenda de **um segmento** (Farley, 21/dez/2026): a mesma agenda principal, mostrando só o que é daquele segmento (tarefas do grupo dele, das que "também aparecem" nele, da subcategoria com o nome dele, ex. 🏠 Casa › Piscina, e das que têm 💰 com a área dele; na agenda, também o que vem das páginas dele, ex. as tarefas de cada evento no segmento Eventos). Como é o mesmo dado (KV `agenda:dados`), o que muda num lado muda no outro, e dá para fazer as mesmas alterações nos dois. Nova tarefa feita ali já vai para o grupo do segmento. Botões ← Voltar e "Ir para a Rotina". A agenda principal se chama **📋 Rotina** (no menu e no topo da /agenda/): um botão só que leva às tarefas e à agenda de tudo. Toda página de segmento mostra, para quem entrou, dois botões flutuantes, **✅ Tarefas** e **📅 Agenda** (canto de baixo, à esquerda; abrem `?seg=<id>#tarefas` e `#agenda`; a loja Sports em /sports/ também, pelo `functions/sports/[[path]].js`). Os segmentos de hoje: Informática (/informatica/ e /atendimentos/), Eventos (/eventos/ e /admin/), Sports, Piscina, Assinaturas, Financeiro e Automação (os três últimos só o administrador). **Segmento novo: acrescente uma linha em `assets/js/segmentos.js`** e ele já nasce com agenda e tarefas (o grupo é criado sozinho na primeira vez que abrir). | `assets/js/segmentos.js`, `agenda/index.html` |
| `/rotas/` 🏠 Ponto de partida | 24/dez/2026: no diálogo 🏠 Ponto de partida, mapa (Leaflet + OpenStreetMap) para marcar o lugar exato de saída tocando no mapa ou arrastando o 📍; 🔎 Procurar no mapa e 📱 Onde estou agora ajudam. O que vale é o ponto (lat/lon, só no KV `rotas:dados.base`); o endereço escrito é só o nome. Usado nas rotas e nas 🚚 Taxas da Central do WhatsApp. | `rotas/index.html` |
| `/clientes/` | 👥 Clientes (só o administrador; middleware como o Financeiro). **24/dez/2026: cada segmento tem os seus clientes** em `/clientes/?seg=<id>` (Informática, Vigia `seguranca`, Volt `automacao`, Sports, Assinaturas; botão 👥 Clientes dentro da página do segmento e no 🔐; o ícone 👥 saiu do menu). Com `?seg`, a lista mostra só os clientes daquele segmento; procurar um nome também mostra 🔁 os de outros segmentos com ➕ para pôr neste (ação `addSeg` do `/api/clientes`); 🎉 Buscar convidado procura nos convidados dos eventos e cadastra como cliente. Eventos não têm clientes: têm convidados (no painel, a busca e as sugestões do nome procuram só convidados; o botão 👤 Inserir cliente como convidado mostra os clientes). — 22/dez/2026: cadastro (nome, WhatsApp, e-mail, CPF/CNPJ, endereço, segmentos — 23/dez: pode marcar vários, `segs`; `seg` = o primeiro, o principal, usado na nova tarefa; o cliente aparece no filtro de cada segmento marcado; cliente antigo fica com o segmento que tinha) e a página de cada cliente com painel (pendentes, concluídas, passos feitos, tempo, recebido, a receber), ⏳ pendente (tarefas abertas e passos que faltam), 📜 histórico por dia, 💰 pagamentos, 💻 chamados dos Atendimentos (cliente trazido de lá), ➕ Nova tarefa e 📅 Nova agenda (abrem a agenda já com grupo, subcategoria "Em atendimento" e cliente), 📝 Anotar e ⏱ tempo gasto em cada passo. Na tarefa, o campo **👤 Cliente** aparece sozinho em subcategoria com "atendimento" ou "cliente" no nome (ou pelo botão 👤 Cliente); escolhe ou cadastra ali mesmo. O **histórico é automático**: o `/api/agenda` compara as tarefas antes e depois de cada mudança (`fotoCli`/`registrar` em `lib/clientes.js`) e grava no KV `clientes:hist` passo concluído (com data), ▶ Começar/pausar (tempo), concluída/não fiz, recebido e tarefa apagada; desfazer tira o item. Fica mesmo depois que a tarefa é fechada. Tarefa guarda `cliId`. 🔗 Acesso do cliente: link `/cliente/#<código>` (página aberta, `functions/api/cliente-ver.js`), **desligado até ligar**; mostra só o que estiver marcado (passos, datas, pendentes, tempo, valores, projetos, equipamentos sem IP/série, fotos menos as da rede; valores, tempo, projetos, equipamentos e fotos desmarcados no começo; fotos pelo `/api/cliente-ver?c=&f=`); 🔁 Trocar link desliga o antigo. KV `clientes:dados`. **🚦 Status** (22/dez/2026, lista `STATUS` em `lib/agenda.js` e `assets/js/segmentos.js`, mude nos dois): Orçamento, Em atendimento, Aguardando peça/compra, Aguardando o cliente, Entregue, Aguardando pagamento, Finalizado. Aparece sozinho na tarefa com cliente ou em subcategoria de atendimento/cliente (em qualquer outra, pelo botão 🚦 Status). Na tarefa que já tem status, tocar em outro conclui esta e cria outra igual com o status novo (ação `status` do `/api/agenda`; o 💰 a receber vai junto para a nova; ↩ Desfazer tira a nova e devolve o 💰); Finalizado só conclui. O histórico do cliente guarda cada troca e quanto tempo ficou em cada status. **💰 Quem paga** (22/dez) busca na lista de clientes: escolher liga a tarefa e o pagamento ao cliente e puxa o WhatsApp do cadastro; nome novo mostra ➕ Cadastrar como cliente. **🧾 Itens** do pagamento (`pag.itens: [{d, v}]`, `limparPagto` em `lib/agenda.js`): descrição de cada valor; o Valor vira a soma e a cobrança no WhatsApp lista os itens. **💳** forma de pagamento (`pag.forma`: pix, dinheiro, debito, credito, boleto, transf, outro; `pag.parc` no crédito) e nº da nota (`pag.nf`). Cliente tem 📲 `wa` (é WhatsApp? celular com 9 vem como Sim; ele pode trocar). 🏢 Cliente pessoa ou empresa (`tipo: "pj"`): empresa tem `resp` (responsáveis: nome, cargo, telefone, `wa`, e `pode: "alguns"` + `so` = o que pode pedir; sem isso pode pedir tudo). Na tarefa: 🙋 Quem pediu (`pedPor`, aviso se a pessoa só pode pedir outros serviços) e, no 💰, Cobrar em (telefone da empresa ou de um responsável). 🗂️ **Espaço do cliente** (na página dele): ⏳ tarefa sem data (vira tarefa da agenda com cliId e sem dia; 📅 Agendar abre a tarefa com "Reservar um horário"), 📁 projetos, 🖥️ equipamentos e inventário, 🌐 rede interna (texto, sem senha) e 📷 fotos com categoria e legenda. KV `clientes:espaco:<id>`; fotos no KV `cli:foto:<id>` (reduzidas no aparelho, 1600 px) por `functions/api/clientes-foto.js`. Na tarefa, ➕ Adicionar cliente mostra a lista dos clientes e filtra ao digitar. **🧾 Emitir nota**: página `/nota/` (aberta) com os emissores oficiais — NFS-e Emissor Nacional (serviço) e NFA-e da Fazenda de MG (produto), conferidos em 22/dez/2026; abre do 💰 Financeiro da tarefa, do passo com "emitir nota" e do botão 🧾 Nota nas páginas dos segmentos que vendem (`vende: true` em `segmentos.js`). | `clientes/index.html`, `cliente/index.html`, `functions/api/clientes.js`, `lib/clientes.js` |
| 💵 Pagamento pela tarefa (26/dez/2026) | Farley: "quando eu colocasse aguardar pagamento, já era para abrir... data do pagamento, forma de pagamento e a mensagem". 🚦 **Aguardando pagamento** abre sozinho o 💰 a receber com 📅 **Data combinada** (`pag.venc`), 💳 forma e ✉️ **Mensagem de cobrança** (`pag.msg`, aceita {nome} {valor} {data} {pix}); na tarefa de encomenda da Sports o valor que falta vem da encomenda (parcelas em aberto ou venda − pago). ✓ Recebi na tarefa de uma encomenda (`origem.tipo = "sports"`) dá a baixa **direto naquela encomenda** (`receberEncomenda` em `lib/caixa.js`: paga as parcelas dela, o resto vira pagamento; ↩ Desfazer é o mesmo do `receberCamisa`). Enquanto a tarefa tem 💰 em aberto, as parcelas da loja dessa encomenda não entram de novo nas cobranças (`passosPendentes`). 🤖 H4 (Jarvis) usa `pag.venc` como vencimento (antes: prazo ou dia 10) e manda `pag.msg` no dia combinado no lugar do texto padrão (`msgPropria` em `lib/zap-jarvis.js`); lembrete 5 dias antes e atraso 5 dias depois continuam. O H4 cobra (quando ligado em /admin/whatsapp/) **só tarefas com o H4 como responsável** (Farley, 26/dez/2026) e as parcelas da loja de encomenda cuja tarefa tem o H4; assinaturas continuam como antes. 🤖 **O que o agente faz + instruções** (26/dez/2026, Farley: "deveria ter um campo de instruções"): na tarefa com o H4 ou o Bob em Quem faz, `agFaz` = 🔔 Só me lembrar (padrão), 🔎 Só conferir se foi pago e me avisar, ou 💬 Cobrar o cliente (só o H4); `agInstr` = instruções livres. O H4 só cobra com `agFaz: "cobrar"` (as instruções vão no item do `/api/zap/proximo`, campo `instrucoes`). Conferir e lembrar avisam **só o Farley** pelo ntfy às 8h do dia (tipo "agentes" em /avisos/, `agentesDoDia` em `functions/api/tarefas/lembrete.js`); conferir só avisa se o 💰 não estiver marcado como recebido (pelo banco ainda não). Tarefa que repete usa o dia de cada vez. 👕 **Etapa da encomenda na tarefa** (26/dez/2026): a tarefa de encomenda da Sports mostra as etapas da loja (Nova, Pedido feito, 🚚 Em transporte, Chegou, Aguardando entrega, Entregue, Cancelada); tocar muda a encomenda pelo `/api/sports` (acao enc) e a tarefa da etapa nova nasce herdando quem faz, o que o agente faz, instruções, 🚦 status, cliente e o 💰 ainda não recebido (`sincronizarTarefas` em `lib/sports.js`). | `agenda/index.html`, `lib/caixa.js`, `lib/zap-jarvis.js`, `functions/api/agenda.js` |
| 27/dez/2026 (Farley): 👥 tela do cliente em todo lugar | Clicar num cliente abre sempre a tela completa de `/clientes/` (⏳ Pendente, Projetos, Equipamentos, Rede, Fotos, Histórico, Pagamentos, Acesso). `/clientes/?seg=<id>#at=<id dos Atendimentos>` acha o cliente pelo `atId` (traz na hora se ainda não estava; liga o `atId` a um cliente de mesmo nome); `#abrir=<nome>&tel=<tel>` acha pelo telefone ou nome e, se não existe, cadastra no segmento; depois troca para `#c=<id>`. Usado em: 🎫 Atendimentos (Informática, Volt, Vigia: lista de clientes e o nome do cliente no chamado; o quadro pequeno ficou só para o operador), 👕 /loja/ (nome nas encomendas e em quem deve) e 📺 Assinaturas (nome em 👥 Pessoas). Botão "✏️ Editar nos chamados" na tela do cliente abre o Editar dos Atendimentos (`/atendimentos/#editcl-<id>`, volta para a tela ao salvar). **⏳ Pendente** igual às Tarefas: faixa na cor da prioridade, selo 🔴/🟠/🔵, ⭐, 📅 dia e horário, ⏰ prazo, ➡️ próximo passo, quem faz (`pessoas` no GET `/api/clientes?id=`), status e passos; ordem: prioridade, ⭐, data e hora. | `clientes/index.html`, `functions/api/clientes.js`, `atendimentos/index.html`, `loja/index.html`, `assinaturas/index.html` |
| `/loja/` | 👕 **Gestão da Sports** (só o administrador, 25/dez/2026; middleware como os Clientes; link 👕 Gestão da loja no 🔐 da Sports): a loja pública continua em /sports/. Abas 🏠 Início (abertas, peças, estoque, a receber, contagem por etapa), 📦 Encomendas (filtro por etapa, busca, ➡️ próxima etapa, mudar etapa, 🚚 rastreio, 📝 anotar, 📲 WhatsApp; `/loja/#enc=<id>` abre uma), 🏷️ Estoque (➕/➖; cadastrar camisa nova continua no painel da loja), 💲 Preços (só leitura, `/api/precos-loja` da loja: **preços não mudam aqui**) e 💸 Quem deve (parcelas em aberto). Grava nas mesmas chaves `sports:encomenda:*` e `sports:estoque` do KV, com o histórico igual ao da loja (o desfazer de lá funciona). Valores, pagamentos, parcelas, lotes e lixeira continuam no 🛒 Painel completo da loja. **Clientes** (item 9): cada cliente das encomendas entra no 👥 cadastro único com o segmento sports; quem já existe pelo telefone (DDD + 8 últimos números, com ou sem 9 e 55) só ganha o segmento; ninguém é apagado. **Tarefas** (item 7): cada etapa de uma encomenda aberta vira tarefa no grupo 👕 Sports › Encomendas (`origem: {tipo: "sports", id}`, `chSt` = etapa, #encomenda, com 👤 cliente); mudou de etapa (aqui ou no painel da loja) → a tarefa anterior é concluída e nasce a da nova; entregue/cancelada só conclui; concluir a tarefa na agenda não mexe na encomenda; prazo = dia em que entrou na etapa, só nas que pedem ação (fazer o pedido, avisar que chegou, entregar). A sincronização roda no máximo 1 vez a cada 2 min (`sports:site:sync`), ao abrir a /loja/, a /agenda/ ou os Clientes da Sports, e no botão 🔄. | `loja/index.html`, `functions/api/sports.js`, `lib/sports.js` |
| `/whatsapp/` | 💬 **Central do WhatsApp** (só o administrador, 24/dez/2026; 27/dez: painéis 📊 Monitoramento, 💬 Atendimento, ⚙ Gestão e 🤖 Robôs (o antigo WhatsApp automático, só admin); middleware como os Clientes; o endereço antigo `/pedidos/` leva para cá): tudo do atendimento pelo WhatsApp num lugar só — 📥 Pedidos, 💲 Serviços e preços, 🚚 Taxas de entrega e ⚙️ Ajustes, com atalho para o 🤖 WhatsApp automático (`/admin/whatsapp/`). Botão 💬 WhatsApp (só admin) dentro de Informática, Vigia, Volt e Assinaturas abre a central filtrada (`?seg=`); atalho no painel `/admin/` e no 🔐. **Pedidos de atendimento da IA**: A IA do WhatsApp (n8n + Evolution na VPS) colhe nome, serviço, casa/empresa, endereço, dias e turno preferidos e manda para `POST /api/ia/pedido` (cabeçalho `x-ia-chave`; mesmo `id_externo`, ou mesmo telefone pedindo o mesmo serviço em 12 h, atualiza o pedido; telefone de cliente cadastrado liga sozinho ao 👥 cliente). Na página, cada pedido tem **🕒 Horários livres**: calculados no servidor com a agenda do site (tarefas e o que vem das outras páginas, do Farley ou dos dois; horas reservadas de outro grupo, como Futurotec e dormir, não contam), nos dias e turno que o cliente pediu (se estão cheios, mostra os próximos livres); tocar num horário preenche a **✉️ mensagem pronta** (modelo em ⚙️ Ajustes: {nome} {empresa} {servico} {data} {hora} {regiao} {taxa}) com 📋 Copiar, 📲 Abrir no WhatsApp (ele toca em enviar) e 📅 Pôr na agenda (abre a nova tarefa no segmento já com dia, hora, endereço e cliente: parâmetros `dia`, `ini`, `fim`, `end` da /agenda/). **A IA nunca recebe os horários**: nenhuma rota com a chave devolve agenda. Situação: novo, respondido, agendado, arquivado (apagar só arquivado). **💲 Serviços e preços** por empresa (exemplos sem preço; ele preenche; Vigia e Volt ganharam uma vez 💡 preços sugeridos — `SUGESTOES` em `lib/pedidos.js`, mão de obra, referência Engehall 2026 e Cronoshare — que a IA só fala depois do ✓ Aprovar; 📺 Assinaturas vêm das próprias Assinaturas, o valor por vaga que mais se repete no ano mais novo, e 👕 Sports do `/api/precos-loja` da loja, só leitura; Eventos saiu) e `GET /api/ia/servicos?segmento=` (mesma chave) devolve só os com preço e 🤖 marcado. **🚚 Taxas de entrega** por região do Vale do Aço (em branco até ele preencher) + regiões dele ("Cidade - Bairro"); Ipatinga dividida em regiões (Centro, Cidade Nobre, Bom Retiro, Canaã, Veneza, Bethânia, Horto, Iguaçu; outros bairros = "Ipatinga") e o bairro do Farley com a taxa mínima (`meuBairro`, `minhaCidade`). 🧮 Calcular pelo caminho de carro (24/dez/2026): no navegador, o limite de cada cidade/região no OpenStreetMap (Nominatim, 1 consulta por segundo) → o ponto mais longe do ponto de partida das 🗺️ Rotas → rota de carro pelo OSRM público; guarda só km e minutos (`calc`); 💡 sugestão = ida e volta: km × custo por km + min × custo por minuto (`custoMin`), mínimo, de 5 em 5; vira taxa só com ✓ Usar + 💾 Salvar. 🏍️ Carro e moto (24/dez): o mesmo caminho, custos por km e por minuto de cada um (`custoKmMoto`, `custoMinMoto`), taxa de cada um (`taxasMoto`, `extras[].vm`), cada ✓ Usar à parte; na mensagem pronta ele escolhe 🚗 ou 🏍️. Botão 📍 Marcar ponto de partida na própria aba (o mesmo ponto das Rotas, `POST /api/rotas` acao base). Informática também ganhou 💡 preços sugeridos (Cronoshare). Em 🔌 Conexão cada número tem número, apelido e o nome técnico da instância (`evo.nums`); nas 🧭 Filas escolhe-se o número pelo apelido. ⛽ **Taxas que se atualizam sozinhas** (24/dez/2026): custo por km = preço da gasolina ÷ consumo (km/l) + desgaste (R$/km), para carro e moto (`consumoCarro`, `desgasteCarro`, `consumoMoto`, `desgasteMoto`); custo por minuto = valor da hora ÷ 60 (`valorHora`). Gasolina: Levantamento de Preços de Combustíveis da ANP (planilha `resumo_semanal_lpc_<domingo>_<sábado>.xlsx` em gov.br/anp, lida no servidor por `lib/gasolina.js`), preço médio de revenda da gasolina comum em Ipatinga, ou a média de MG quando Ipatinga não sai; busca sozinha toda semana: o `_middleware` confere no máximo 1 vez por hora, em qualquer acesso ao site (páginas, robô do WhatsApp, n8n), se já devia existir uma semana mais nova que a guardada e então busca depois da resposta (`waitUntil`, no máximo 1 tentativa a cada 12 h; `talvezGas` em `lib/gasolina.js`); também no botão 🔄; `gasManual` digitado vale por cima. Com `autoTaxas` ligado, cada região com km/min calculados tem a taxa refeita na hora (`taxaDe`: ida e volta, mínimo, de 5 em 5); 📌 fixo (`fixos`) mantém o valor digitado. Na troca para esse modelo (`v` 2), regiões já salvas com valor diferente da conta viraram 📌 fixas. Histórico curto (`hist`, 12 últimas: gasolina, hora). KV `pedidos:lista`, `pedidos:config` (chave, modelo, taxas), `servicos:precos`. Links no 🔐 de cada empresa. | `whatsapp/index.html`, `functions/api/pedidos.js`, `functions/api/ia/`, `lib/pedidos.js` |
| `/whatsapp/` (painéis) | 💬 **Central do WhatsApp em 3 painéis** (24/dez/2026): **📊 Monitoramento** (por fila: logados, disponíveis, com a IA, aguardando, em atendimento, atendidas e sem atendimento hoje, maior espera, tempo médio de espera, até a 1ª resposta e de atendimento; um cartão por atendente), **💬 Atendimento** (lista de conversas à esquerda, conversa ao meio; 🙋 Assumir/Puxar, ↪ passar para outra fila, 🤖 Devolver à IA, ✓ Finalizar, ➕ Nova conversa; Disponível/Em pausa/Fora) e **⚙ Gestão** (só o administrador: Pedidos, Serviços e preços, Taxas, Ajustes, 🧭 Filas e 🔌 Conexão). A Nayane (operador) entra e vê só as filas em que está marcada. Mensagens no banco **D1** (binding `ZAPDB`, banco `azulmarinho-whatsapp`; tabelas criadas sozinhas: conversas, mensagens, eventos, presenca), nunca no GitHub. Configuração no KV `whats:central` (filas com quem atende e instância; Evolution: endereço, apikey — nunca devolvida à página —, instâncias; chave de entrada). Evolution → `POST /api/zap/entrada?k=<chave>` (webhook MESSAGES_UPSERT; grupos ignorados; mensagem que o site mandou não repete). Respostas saem por `POST <Evolution>/message/sendText/<instância>`. n8n: `GET /api/zap/atendimento?numero=` (x-ia-chave) → `humano` = true quando alguém assumiu ou o cliente aguarda uma pessoa: a IA não responde; `POST /api/zap/atendimento {numero, fila, humano?}` marca a fila pelo assunto. `functions/api/conversas.js`, `lib/zap-central.js`. | `whatsapp/index.html` |
| `/whatsapp/` (mídia) | 📎 **Foto, áudio, vídeo, documento e figurinha dos clientes** (26/dez/2026): `/api/zap/entrada` guarda na coluna `midia` da mensagem (D1) só o necessário para baixar (sem miniatura) e, depois de responder (`waitUntil`), pede o arquivo ao Evolution (`POST <Evolution>/chat/getBase64FromMediaMessage/<instância>`, com a mensagem inteira e, se falhar, só pelo id; áudio pedido em MP4 para tocar no iPhone) ou usa `message.base64` se o webhook já trouxer. Guarda no R2 FOTOS em `zap/<conversa>/<mensagem>`, até 25 MB por arquivo, com a mesma trava de 9,5 GB do bucket das Campanhas (`usoR2`). A tela mostra a foto, toca áudio e vídeo e abre o documento por `GET /api/zap/midia?id=` (login + fila; aceita Range; tipo fora da lista segura vem como download); se ainda não baixou, chama `?preparar=1` (também serve para mensagens antigas, só pelo id). Não muda nada no n8n. | `lib/zap-midia.js`, `functions/api/zap/midia.js`, `functions/api/zap/entrada.js`, `whatsapp/index.html` |
| `/whatsapp/` (enviar mídia) | 📤 **Enviar foto, vídeo, documento e áudio pela Central** (26/dez/2026): na conversa, 📎 escolhe o arquivo e 🎤 grava áudio (⏹ Parar, ouve, ✕ Tirar); o anexo espera até apertar **Enviar** (o texto da caixa vira legenda). `POST /api/zap/enviar` (FormData id, arquivo, legenda, voz; login + fila; quem envia assume a conversa): guarda no R2 FOTOS (`zap/<conversa>/env-…`, 25 MB, trava 9,5 GB) e manda pelo Evolution da Conexão — `sendMedia` (foto/vídeo/documento; vídeo ou foto recusados vão como documento) ou `sendWhatsAppAudio` com `encoding:true` (chega como áudio de voz; legenda vai como texto à parte). Não muda nada no n8n. | `functions/api/zap/enviar.js`, `lib/zap-midia.js`, `whatsapp/index.html` |
| `/whatsapp/campanhas/` | 📣 **Campanhas do WhatsApp** (só o administrador, 25/dez/2026): criar campanha (nome, agente 🎉 Bob/Sexta-feira ou 💼 H4/Jarvis, 1 a 5 versões da mensagem com {nome}, horário), público = todos os contatos (cadastro único + clientes com WhatsApp, sem repetir número) ou escolhidos/📥 importados de CSV ou bloco de notas; 📎 foto (reduzida no aparelho, até 5 MB), vídeo MP4 ou PDF (até 16 MB) no R2 (binding `FOTOS`, bucket azulmarinho-fotos, pasta `campanhas/`; trava antes de 9,5 GB no bucket todo) ou, sem o binding, no KV `cmidia:<id>` (até 200 MB); endereço aberto `/api/campanha-midia?id=`. 🚀 Disparar monta a fila (nada sai antes); ⏸ Pausar/▶ Retomar; 🧪 Teste vai só para o número de teste do agente. Sai pela mesma fila do n8n (`/api/zap/proximo` e `/feito`, ids `camp|campanha|rodada|contato`), só com o agente ✅ Ligado; item entregue fica reservado 30 min. Com mídia, o item traz `midia: { url, tipo: image|video|document, mimetype, nome }` e o texto vai como legenda. **💰 Cobrança de assinatura** (pronta, nasce desligada): Jarvis, dia 5 lembrete e dia 10 cobrança só para quem ainda deve nas Assinaturas (`devedoresAssin`), confere de novo antes de cada envio (pagou = sai), nada depois do dia 20; modo 👆 manual (botão ▶ Disparar) ou 🤖 automático. Banco D1 `ZAPDB`, tabelas `camp`, `camp_itens`, `camp_midia`. `functions/api/campanhas.js`, `lib/zap-campanhas.js`. | `whatsapp/campanhas/index.html` |
| `/eletrica/` | ⚡ **Azul Marinho Volt** (Elétrica e Automação, 22/dez/2026): página para clientes com os serviços (lista `SERVICOS` no fim da página) e, só para o administrador, atalho para a 🤖 Automação. Logo: `assets/img/logo-eletrica.png`. Segmento `automacao` em `segmentos.js` (mesmo id de antes, para manter o grupo de tarefas). | `eletrica/index.html` |
| `/seguranca/` | 🛡️ **Azul Marinho Vigia** (Segurança e Câmeras, 22/dez/2026): página para clientes com os serviços. Logo: `assets/img/logo-seguranca.png`. Segmento `seguranca`. | `seguranca/index.html` |
| `/casa/` | 🏠 **Casa** (só o administrador, 22/dez/2026): o que é da casa e não de clientes: atalhos para a Piscina, a 🤖 Automação e as tarefas e a agenda do grupo 🏠 Casa (segmento `casa`). | `casa/index.html` |
| `/piscina/` | 🌊 **Piscina** (repaginada em 25/dez/2026, Farley; login do painel): abas no padrão da /loja/: **☀️ Hoje** (o que fazer no dia, resumido: cada passo tem ✓ e abre o "como fazer" ao tocar; ‹ › anda entre os dias da rotina; ✓ Terminei; o ✓ de cada passo grava na mesma marcação da agenda, KV `agenda:piscina` pela ação `ext` de `/api/agenda`; operador sem permissão guarda só no aparelho), **📊 Painel** (última medição do Diário com cores pela faixa, próximos dias, filtro de hoje, 📦 estoque dos produtos Genco em `piscina:config.estoque` tem/pouco/acabou pela ação `estoque` de `/api/piscina/config`, doses de sempre, equipamentos), **📋 Rotina** (a semana), **📚 Guia** (medição, faixas, doses, como fazer, casa de máquinas, mapa e segurança, que abrem pelo título), **📓 Diário** e **⚙️ Ajustes** (calendário, avisos e automação do filtro). `#painel`, `#rotina`, `#guia`, `#diario`, `#ajustes` ou o id de uma parte abrem a aba certa. **Rotina nova** (`piscina/agenda.js`, vale para a agenda do site, eventos, aviso ntfy e calendário do iPhone): sexta 18:30 o geral antes de usar (inclui conferir produtos/estoque), sábado 09:00 manter, domingo 20:00 limpeza pós-uso com choque e clarificante, quarta 18:30 conferir com a fita (algicida de manutenção na quarta da Semana 1, a cada 15 dias); a segunda saiu. "Como fazer" de cada passo em `piscina/como.js` (chave = texto do passo). Filtro ideal: dom e sáb 6 h, sex 4 h, qua 2 h, demais 1 h. **3D** (`piscina/modelo-3d/`, refeito em 25/dez/2026): 20 equipamentos numerados (casa de máquinas e piscina), cor do número = pode olhar / só quem cuida / não mexer; tocar leva a câmera até ele com para que serve e dica; ▶ Passeio guiado (um a cada 5 s); aba Válvula com a água correndo em cada posição; quadro "Vai usar a piscina?" para visitantes. | `piscina/index.html`, `piscina/hoje.js`, `piscina/como.js`, `piscina/agenda.js` |
| Botão 🔐 Área da equipe | 22/dez/2026 (Farley): em todas as páginas do portal, para quem entrou pelo 🔑 Entrar (o login vale para o site todo), um botão redondo 🔐 flutuante ao lado de ✅ Tarefas e 📅 Agenda (canto de baixo, à esquerda). Abre: as partes só da equipe daquela página (`SEG_RESTRITO` em `assets/js/segmentos.js`, ex.: Eventos → Área do organizador; Informática → Atendimentos e Clientes; Sports → Painel da loja; Volt → Automação da casa), os atalhos de sempre (`SEG_GERAL`: Rotina, Clientes, Financeiro, Assinaturas, Casa), Minha conta e 🚪 Sair. Os marcados como só-admin não aparecem para o operador. Quem não entrou não vê nenhum botão (entra pelo 🔑 Entrar do menu). Não aparece na /agenda/, na /entrar/ nem nos endereços próprios dos clientes (informatica., eventos. ...). | `assets/js/segmentos.js` |
| Telas enxutas (`assets/js/enxuto.js`) | 22/dez/2026: tudo simples à primeira vista e detalhado ao tocar, no mesmo jeito da tarefa e agenda. **Campos opcionais atrás de botões**: num formulário com `data-enxuto`, cada elemento com `data-opc="📝 Nome"` fica escondido enquanto vazio e vira o botão "＋ 📝 Nome" (campo preenchido aparece sempre; `data-padrao="90"` = valor que conta como vazio; os botões ficam em `<div data-opc-bar>`). **Blocos que abrem e fecham**: `data-recolhe="aberto"` ou `"fechado"` num bloco faz o 1º título dele abrir e fechar (o aparelho lembra). Usado em 💻 Atendimentos (formulários de chamado, cliente, agenda e estoque; o chamado aberto mostra o principal e o resto em partes que abrem: Mais do aparelho, Orçamento, Recebimentos, Outras mensagens, Anotações, Histórico), 💰 Financeiro (blocos do Painel e dos Lançamentos; Forma e parcelas atrás de botão) e 📺 Assinaturas (cada assinatura abre ao tocar, com ⚠️ pendentes no título e ▾ Abrir todas; o aparelho lembra quais ficaram abertas). | `assets/js/enxuto.js` |
| Menu do topo | Ordem desde 24/dez/2026: Informática, Vigia, Volt, Sports, Assinaturas (só o administrador) e Eventos (a mesma ordem nos cartões da página inicial). Desde 22/dez/2026: no portal os selos das empresas mostram só o ícone do O e o nome; a marca inteira continua dentro de cada página. Ícones pequenos = consultas pessoais: 📋 Rotina, 💰 Financeiro, 🏠 Casa. Os 💻 Atendimentos ficam no botão dentro da Informática. Logo de Assinaturas: `assets/img/logo-assinaturas.png`. | `assets/js/site.js` |
| `/admin/whatsapp/` → `/whatsapp/#robos` | **27/dez/2026: virou o painel 🤖 Robôs da Central do WhatsApp** (Farley: "junta numa só"; código em `whatsapp/robos.js`, a mesma API `/api/admin/zap`; `/whatsapp/#jarvis` abre o 💼 H4; o endereço antigo leva para lá pelo `functions/_middleware.js`). Abaixo, como era: 📲 **WhatsApp automático dos eventos** (só o administrador, 23/dez/2026): as mensagens que o painel já monta (💌 convite, 🙋 pedido de confirmação, 🔔 lembrete e 💙 agradecimento) saem sozinhas por um número próprio, pelo n8n + Evolution API na VPS, na hora de cada tarefa do evento (Enviar o convite, Confirmar presenças, Lembrete, Agradecer; sem a tarefa: 21, 5 e 1 dia antes e 1 dia depois). O painel monta a fila com os textos (bloco "WhatsApp automático" no `admin/index.html`) e grava em `/api/admin/zap` (KV `zap:fila`, só quando muda); o n8n chama `/api/zap/proximo` a cada 10 minutos com o cabeçalho `x-zap-chave` (o site confere de novo quem já recebeu ou respondeu pelo link) e avisa `/api/zap/feito` (KV `zap:estado`: marcas, falhas e registro); ao abrir, o painel marca os convidados. Modos: ⏸️ desligado (começa assim), 🧪 teste (só para o número do Farley, um exemplo de cada tipo por evento) e ✅ ligado. Cartão 📲 na tela inicial do painel. Grupos e fornecedores continuam à mão. Tudo explicado em `lib/zap.js`. | `admin/whatsapp/index.html`, `functions/api/admin/zap.js`, `functions/api/zap/`, `lib/zap.js` |
| Azul Marinho Sports | Loja, em outro site | https://sports.azulmarinhoinfo.com.br |

## Arquivos que você edita

| Quer mudar... | Edite |
|---|---|
| Eventos e convidados | **Painel do organizador**: `azulmarinhoinfo.com.br/admin/` |
| Serviços de informática | `assets/data/servicos.js` |
| WhatsApp, telefone, e-mail, Facebook | `assets/js/site.js` (bloco `window.AZUL`) |
| Camisas que aparecem na página principal | `assets/data/camisas.js` |
| Temas (cores) dos eventos | `assets/js/eventos-comum.js` (bloco `window.TEMAS`) |

---

## Painel do organizador (`/admin/`)

O jeito fácil de cuidar dos eventos. Abra `azulmarinhoinfo.com.br/admin/` no PC ou no celular.
O painel pede a sua senha; só quem tem a senha entra.

**Tela inicial (22/dez/2026):** cartões simples que abrem o detalhe no 🔎 Detalhar: 📌 Hoje e atrasadas,
🎉 Eventos atuais, 🗓️ Padronização do evento, 📅 Agenda e tarefas (7 dias), 👥 Quem faz o quê, ⏱️ Tempo das tarefas
e 📜 Eventos que já aconteceram. O código fica em `inicioHTML()` no `admin/index.html`.

**🗓️ Padronização do evento** (`/admin/#padrao`, só o administrador): é o cronograma padrão de sempre
(`tarefasPadrao` e `tarefasPadraoSabado`) mostrado do **Dia 1** ao **Dia 26** (Dia 26 = dia do evento). Agenda com
arrastar (segurando o ⠿), lista por dia, visão de cada pessoa, juntos ou lado a lado. Todo evento novo nasce com ele.
Tarefas antigas com mais de 25 dias antes aparecem em "Antes do Dia 1" até serem arrastadas para um dia.

No painel você:
- cria um evento (**Novo evento**), edita todos os detalhes ou duplica um evento antigo;
- escolhe o tema, ou cores próprias, e vê uma amostra de como fica;
- marca **Rascunho** para esconder o evento do site enquanto prepara;
- cadastra convidados (um por um, ou vários de uma vez colando a lista);
- reaproveita convidados de outros eventos: em **Escolher dos convidados já salvos**, busque
  pelo nome ou filtre "Quem foi em" um evento, marque e clique em **Adicionar marcados**
  (o WhatsApp vem junto);
- tira alguém de todos os eventos de uma vez: na mesma lista, clique na 🗑 ao lado do nome;
- clica em **Enviar convite**: abre o WhatsApp do convidado com o convite pronto,
  e o painel guarda que aquele convite já foi enviado.
- marca em cada convidado: **Convidado** (convite enviado), **Confirmado** (confirmou presença),
  **Adulto/Criança** (criança ganha o campo de idade) e **Masculino/Feminino**; clicar de novo desmarca.
  Embaixo da lista aparece a conta (convidados, confirmados, adultos, crianças, homens e mulheres).
  Ao escolher alguém dos convidados já salvos, adulto/criança, sexo e idade vêm junto.
- **confirmação pelo link**: cada convidado tem um link só dele no convite
  (`evento.html?id=...&c=<código>`). Na página do evento aparece "Vou / Não vou"; a resposta
  fica no KV (`resposta:<evento>:<código>`, via `functions/eventos/confirmar.js`) e, ao abrir o
  painel, o convidado já aparece como **Confirmado** ou **Não vai** ("📩 respondeu pelo link").
  Convites enviados antes desta função não têm o link pessoal: reenvie se quiser a confirmação.
- **família no convite**: em cada convidado, o botão **👨‍👩‍👧 Vincular família** abre uma caixa para
  ligar a criança ao pai, à mãe ou a outro responsável, e o adulto ao esposo ou à esposa e aos filhos
  (dá para escolher alguém da lista ou cadastrar uma pessoa nova ali mesmo). Campos: `resp` na criança
  (`[{ c, t: "pai"|"mae"|"outro" }]`) e `parc` no adulto (código do outro, gravado nos dois).
  A família de alguém = esposo(a) + crianças dele ou do esposo(a). O convite cita os nomes
  ("O convite também vale para sua esposa Nayane e seus filhos Heitor e Helena") e, no link,
  a pessoa marca **Vai / Não vai** para cada um. Quem já respondeu aparece respondido para os outros
  da família ("Nayane já respondeu"); a resposta guarda quem respondeu (`por`) e o painel mostra
  "📩 respondido por Nayane pelo link". No convite editado à mão, `[família]` marca onde entra a frase
  (sem ela, a frase entra antes do parágrafo do link). Ao enviar o convite para um adulto, as crianças
  da família sem WhatsApp ficam marcadas como **Convidado**. Convidados trazidos de outro evento vêm
  com a família já vinculada, se os parentes também estiverem na lista. Sem família vinculada, nada muda.
- aba **Respostas** (em cada evento): totais de quem **vai**, **não vai** e **não respondeu**
  (com % e uma tabela por adultos, crianças, homens e mulheres) e as três listas com nomes,
  com filtro Homens/Mulheres e Adultos/Crianças. Só no painel.
- na **página pública do evento** aparecem só as **quantidades** (vão / não vão / não responderam),
  sem nenhum nome: vêm de `/eventos/totais?e=<evento>` (`functions/eventos/totais.js`), que conta
  também as respostas pelo link ainda não vistas no painel. Sem convidados, o quadro não aparece.

- aba **Tarefas** (em cada evento): cronograma com dia, hora de começar e de terminar.
  Todo evento já começa com as tarefas padrão (definir tema, convites, encomendas, compras,
  limpeza, montagem, churrasqueira...) em dias e horários sugeridos em relação à data da festa;
  no dia da festa, bolo, salgadinhos e churrasqueira acompanham o horário do evento.
  Marque a caixinha quando fizer; dá para mudar dia/horário, apagar e criar tarefas.
  Três jeitos de ver: **Lista** (por dia), **Andamento** (feitas, pendentes, atrasadas, por grupo)
  e **Calendário** (semana com os horários ocupados, ou mês). Se a data do evento mudar,
  o painel oferece mover as tarefas junto. **⭐ Usar esta lista como padrão** guarda a lista
  do evento como padrão dos próximos (chave `tarefasPadrao` no KV; o padrão sugerido fica
  em `TAREFAS_PADRAO` no `admin/index.html`). As tarefas ficam na chave `tarefas` do KV,
  nunca no site público.
- **tarefas ligadas** (`ligacoes()` no `admin/index.html`): a tarefa é reconhecida pelo nome e ganha
  um botão que abre um quadro com o que já existe no painel. "Definir tema" tem o campo do tema
  (aplica cores, emoji e fundo do tema pronto; apelidos em `APELIDOS_TEMA`); "Definir data, horário
  e local" e "Fazer novo convite" têm os campos do evento (preencher ali já muda o evento e o texto
  do convite); "Enviar o convite"/"grupo de WhatsApp" mostram o convite para copiar e o Enviar em
  sequência; "Lembrete" tem o texto e um botão por confirmado; "Confirmar presenças" tem
  **Pedir confirmação em sequência** (mensagem própria para quem recebeu o convite e não respondeu;
  marca `cobrado` com a data); tarefas de compra mostram as quantidades da aba Compras
  (supermercado do almoço, descartáveis, refri, suco, carne, gelo, carvão, bolo, salgados, cadeiras e mesas) em duas colunas: só confirmados e com quem não respondeu.
- **✏️ Editar o convite** (tarefas "Enviar o convite" e "Fazer novo convite", e aba Detalhes): o texto
  vem pronto e pode ser mudado à mão (campo `conviteTexto`). `[nome]` vira o primeiro nome do convidado e
  `[link]` o link de confirmação dele (sem `[link]`, o link entra no final). "↩️ Voltar ao texto automático"
  desfaz. Texto mudado à mão não acompanha mais data, local e itens.
- **frase da festa** (`fraseFesta()`): o convite e a descrição citam só o que está marcado em Compras, no
  diminutivo. Só bolo: "Vai ser só um bolinho, feito com muito carinho."; com mais itens: "Vai ser uma festa
  simples, com bolinho, salgadinho e docinho, feita com muito carinho." A frase na descrição troca sozinha
  ao abrir o evento ou ao marcar/desmarcar em Compras (depois, Salvar alterações).
- aba **Compras** tem também **🍖 Churrasco** (carne crua 400/250/150 g e carvão 1 kg por kg de carne).
  E **🍬 Doces** (6/5/3 por pessoa, encomenda de 25 em 25) e **🎁 Lembrancinhas** (uma por pessoa + 10%, ou só crianças).
  Também ligadas: topo do bolo (texto com tema), crianças na piscina (lista com idade), TV e som (playlist),
  congelador (gelo e refri), churrasqueira (carne e carvão), devolver emprestados (fornecedores) e Pago nas tarefas de buscar/pagar.
- **tarefas em cada aba** (`TAREFAS_DA_ABA` / `faixaTarefasHTML`): no topo de Detalhes, Convidados, Respostas,
  Compras e Fornecedores aparece a faixa "📋 Tarefas ..." com as tarefas daquela parte; marcar ali conclui a tarefa
  na aba Tarefas (é a mesma tarefa). Em Convidados e Respostas cada tarefa abre o mesmo quadro da aba Tarefas
  (convite, lembrete, pedido de confirmação). Convidados tem também a faixa amarela **Pedir confirmação**.
- **itens desmarcados somem das tarefas** (`ITENS_DA_TAREFA` / `tarefasVisiveis`): desmarcar Bolo, Salgados, Doces, Personalizados,
  Lembrancinhas, Refri, Suco, Churrasco ou Almoço em "Vai ter na festa" (aba Compras) esconde as tarefas que dependem
  só desse item (em Tarefas, nas faixas das abas e no Copiar pendentes); marcando de novo elas voltam. As caixinhas agora
  ficam no KV junto das tarefas do evento (`tarefas[evento].tem`), valendo em todos os aparelhos.
  As compras são tarefas separadas (Comprar refri, Comprar suco, Comprar carne, Comprar gelo, Comprar descartáveis e
  "Compras supermercado (almoço)") para cada uma sumir com o seu item; a antiga "Comprar refri e carne" é dividida
  sozinha ao abrir o painel (`separarRefriCarne` / `SEPARAR_TAREFAS`); o mesmo vale para lembrancinhas, personalizados e topo do bolo, que viraram tarefas separadas. Toda "Buscar e pagar X" vira "Pagar X" e "Buscar X" (`nomesSeparados`), para pagar adiantado e buscar depois. "Comprar gelo" só some com Refri e Suco desmarcados (e o gelo da aba Compras zera).
- **filtros da lista de tarefas** (`FILTROS_TAREFA` / `filtroTarefas`): a lista abre em **Pendentes** (só o que falta);
  marcar uma tarefa tira ela da tela, com a faixa "foi para Concluídas" e **Desfazer**. Botões Atrasadas, Concluídas e Todas para conferir.
- aba **Fornecedores** (em cada evento): tipo, nome, WhatsApp, o que pediu, valor e pago, com total.
  Os fornecedores aparecem sozinhos nas tarefas do mesmo tipo (`TIPOS_FORNECEDOR`). Ficam na
  chave `fornecedores` do KV, nunca no site público.

Depois de mexer, clique em **Salvar alterações** (barra azul embaixo). O site atualiza em até 1 minuto.
O painel salva sozinho (ao clicar ou ao sair de um campo) e, se outro aparelho salvou no meio, junta as duas versões. Para não gastar o limite grátis do KV, só grava o que mudou, e guarda uma cópia da versão anterior no máximo a cada 10 minutos, por 90 dias (no KV, chaves `backup:...`).

Como funciona por dentro:
- `admin/index.html` é o painel; `functions/api/admin/dados.js` lê e grava os dados;
  `lib/acesso.js` confere o login (senha ou Cloudflare Access);
  `functions/api/admin/login.js` e `sair.js` entram e saem com a senha.
- Os dados ficam no **KV** do Cloudflare (ligado ao site com o nome `DADOS`).
- As páginas públicas leem os eventos de `/eventos/dados` (`functions/eventos/dados.js`),
  que nunca entrega convidados nem rascunhos. Enquanto o painel não salvar pela primeira vez,
  esse endereço usa o arquivo `eventos/eventos.js`.

### Pedidos dos áudios (30/nov/2026)
- **📝 Observação em cada tarefa**: botão 📝 Anotar na tarefa (lista e modo tempo). Fica guardada pelo nome da tarefa
  (`ajustes.obs`) e aparece de novo na mesma tarefa dos próximos eventos.
- **Cronômetro com pausa**: ⏸ Pausar / ▶ Continuar não zeram; os segundos somados ficam em `seg` (chave `tempos`).
- **Lixeiras**: só 4 (2 banheiros com saco, 1 grande na varanda perto da churrasqueira, 1 menor perto dos convidados).
  Véspera: "Esvaziar e limpar as 4 lixeiras"; no dia: "Conferir sacos nas lixeiras e papel higiênico".
  Novas tarefas no padrão: "Separar os litros e encher de água" (logo depois de ligar o congelador) e "Registrar sobras" (dia seguinte).
- **Mensagens pessoais**: pelo título o painel reconhece mesversário, aniversário e batizado e escreve
  "o 3º mesversário do Heitor (tema Super Mario)" no convite, lembrete, pedido de confirmação, agradecimento e grupo (`festaDe`).
- **📣 Mandar no grupo**: abre o WhatsApp com o texto pronto (convite, lembrete, agradecimento, mensagem do grupo); você escolhe o grupo.
- **Suco por sabor** (Compras): laranja, acerola, maracujá, abacaxi e + Novo sabor. O suco é dividido entre os sabores marcados,
  com litros, kg e unidades de cada fruta, valor e "Pago" por fruta (`tarefas[id].sucos`). Médias por litro em "⚙️ Médias dos sabores" (`ajustes.sucos`).
- **Sobras e médias**: tarefa "Registrar sobras" (comprou x sobrou, `tarefas[id].sobras`). Em Compras → 📊 Sobras e médias,
  Reajustar (um ou todos) sugere o novo tamanho da conta em % e Confirmar passa a valer nos próximos eventos (`ajustes.fatores`).
- **Tempos pela média**: em ⚙️ Ajustar tempos do padrão aparece a média de todos os eventos cronometrados ("Usar a média" / "Usar todas as médias").
  Ao guardar, as tarefas seguintes do mesmo dia são empurradas (ou puxadas) para não bater, com a lista antes de confirmar.
- **Realocar ao mudar horário**: mudou o começo ou o fim de uma tarefa, aparece o que vai bater e a sugestão de novos horários
  ("Ajustar todas", "Ajustar" uma por uma ou "Deixar como está"). Nada muda sem confirmar.

### Configurar o painel no Cloudflare (uma vez só)

**1. Criar o armazenamento**
Em **Workers & Pages → KV** (ou **Storage & Databases → KV**) → **Create namespace**, nome `azulmarinho-dados`.

**2. Ligar o armazenamento e a senha ao site**
Em **Workers & Pages → azulmarinho-site → Settings**:
- **Bindings → Add → KV namespace**: nome da variável `DADOS`, namespace `azulmarinho-dados`.
- **Variables and Secrets → Add**: tipo **Secret**, nome `ADMIN_SENHA`, valor = a senha do painel
  (use uma senha forte, só sua). Para trocar a senha depois, é só editar aqui: todos os aparelhos saem.
- Faça isso em **Production** e em **Preview**.

**3. Publicar de novo**
Em **Deployments**, no último deploy, clique em **⋯ → Retry deployment** (ou salve qualquer
alteração no GitHub). Pronto: abra `/admin/`, digite a senha e clique em
**Salvar alterações** uma vez para levar os eventos atuais para o painel.

Segurança: depois de 8 senhas erradas, aquele endereço fica bloqueado por 15 minutos.
O login fica guardado no aparelho por 30 dias (botão **Sair do painel** encerra).

**Opcional: login por código no e-mail (Cloudflare Access)**
Em vez da senha, dá para usar o Cloudflare Access (o Cloudflare manda um código para o seu e-mail).
Exige ativar o **Zero Trust** (plano Free, mas pede cartão ou PayPal para validar). Depois:
crie um aplicativo **Self-hosted** protegendo `admin` e `api/admin` em `azulmarinhoinfo.com.br`,
`azulmarinho-site.pages.dev` e `*.azulmarinho-site.pages.dev`, com a regra **Emails** = o seu e-mail,
e adicione as variáveis `ACCESS_TEAM` (nome da equipe) e `ADMIN_EMAIL` (seu e-mail).
Com `ACCESS_TEAM` preenchido, o painel passa a usar o Access e ignora a senha.

---

## Como postar um evento pelo arquivo (sem o painel)

Só funciona enquanto o painel ainda não foi usado. Depois do primeiro **Salvar** no painel,
os eventos passam a vir de lá e o arquivo `eventos/eventos.js` fica só como reserva.


### 1. Escolha um nome curto para o evento (o "id")
Sem espaço, sem acento, só letras minúsculas, números e hífen.
Exemplo: `natal-2026`. Ele vira o link: `azulmarinhoinfo.com.br/eventos/evento.html?id=natal-2026`.

### 2. Envie as fotos (pode fazer depois do evento)
1. No GitHub, abra o repositório **azulmarinho-site** e entre na pasta `eventos` → `fotos`.
2. Clique em **Add file → Upload files**.
3. Arraste as fotos. **Importante:** antes de soltar, renomeie no PC para `01.jpg`, `02.jpg`, `03.jpg`...
   e, no campo de nome do arquivo do GitHub, coloque a pasta na frente: `natal-2026/01.jpg`.
   (Mais fácil: no PC, crie uma pasta `natal-2026` com as fotos dentro e arraste a **pasta** inteira.)
4. Clique em **Commit changes**.

Dica: fotos de celular são grandes. Diminua para uns 1600 px de largura antes de enviar
(o site carrega mais rápido). O limite do Cloudflare é 25 MB por arquivo.

### 3. Cadastre o evento
1. Abra o arquivo `eventos/eventos.js` e clique no **lápis** (Edit).
2. Copie um bloco inteiro de evento, de `{` até `},`.
3. Cole logo abaixo da linha `window.EVENTOS = [`.
4. Troque os dados:

```js
    {
        id: "natal-2026",
        titulo: "Natal Azul Marinho",
        data: "2026-12-19",            // ANO-MÊS-DIA
        hora: "20:00",
        local: "Salão da Igreja",
        endereco: "Rua Exemplo, 123, Bairro, Ipatinga - MG",
        cidade: "Ipatinga",           // para a previsão do tempo
        tema: "natal",                 // veja a lista de temas abaixo
        descricao: "Primeiro parágrafo.\n\nSegundo parágrafo.",
        playlist: "https://open.spotify.com/playlist/...",
        fotos: [
            "fotos/natal-2026/01.jpg",
            "fotos/natal-2026/02.jpg"
        ],
        album: ""                      // opcional: link do Google Fotos com todas as fotos
    },
```

5. Clique em **Commit changes**. Em 1 minuto o evento está no ar.

> Atenção às vírgulas e aspas: cada campo termina com vírgula, e todo texto fica entre aspas `"..."`.
> Se a página de eventos ficar em branco, quase sempre é uma vírgula ou aspa faltando.

### Como o site organiza os eventos
- O evento com a data mais próxima (hoje ou depois) aparece como **Próximo evento**, no topo
  da página de eventos e no destaque rotativo da página principal.
- Os outros futuros aparecem em **Também vem aí**.
- Depois do dia do evento, ele passa sozinho para **Eventos que já aconteceram**,
  do mais recente para o mais antigo. Não precisa mudar nada.

### Previsão do tempo
- Vem do Open-Meteo (gratuito, sem cadastro), pela `cidade` do evento.
- Aparece a partir de **15 dias antes** do evento (antes disso, a página avisa a data).
- Depois do evento, mostra como foi o tempo naquele dia.
- Se a cidade tiver nome repetido, use `lat` e `lon` no lugar de `cidade`
  (pegue no Google Maps: botão direito no local → os dois números que aparecem).

### Mapa
O botão **Abrir no mapa** usa o `endereco`. Se quiser um ponto exato, abra o local no
Google Maps, clique em **Compartilhar → Copiar link** e coloque em `mapa: "https://maps.app.goo.gl/..."`.

### Playlist
Cole o link do Spotify (playlist, álbum ou música) ou de uma playlist do YouTube
(link com `list=`). Spotify e YouTube aparecem tocando direto na página.

### Lista de convidados e convites pelo WhatsApp
Ficam no **Painel do organizador** (veja abaixo). A lista **não** aparece na página do
evento e **não** fica no GitHub: fica guardada no Cloudflare, só para você.

### Temas prontos

| tema | Para | | tema | Para |
|---|---|---|---|---|
| `padrao` | Azul Marinho | | `outubro-rosa` | Outubro Rosa |
| `verao` | Janeiro / verão | | `halloween` | Halloween |
| `carnaval` | Carnaval | | `natal` | Natal |
| `pascoa` | Páscoa | | `reveillon` | Ano-novo |
| `festa-junina` | Junho / julho | | `rock` | Show de rock |
| `dia-dos-pais` | Agosto | | `sertanejo` | Sertanejo |
| `primavera` | Setembro | | `neon` | Balada |
| `futebol` | Jogo, Copa | | `aniversario` | Aniversário |

Quer cores próprias? Use `cores` no evento (o tema vira só a base):

```js
        tema: "padrao",
        cores: { fundo1: "#1B1B3A", fundo2: "#693668", destaque: "#F7B32B", texto: "#EEE", titulo: "#FFF" },
        emoji: "🎤",
```

Só a página de cada evento muda de cor. A página principal e a lista de eventos
continuam sempre com as cores da Azul Marinho.

---

## Camisas da página principal
`assets/data/camisas.js` tem uma lista de camisas 2026/27 copiada do catálogo da
Azul Marinho Sports. A página sorteia algumas a cada visita. As fotos vêm direto do
site da Sports. Se uma camisa sair da loja, apague a linha dela aqui.

---

## App instalável (o site no celular, grátis)

O site inteiro pode ser instalado como app no celular (iPhone pelo Safari: Compartilhar →
**Adicionar à Tela de Início**; Android pelo Chrome: ⋮ → **Instalar app**). Abre em tela cheia
no portal, com o menu para Informática, Eventos, Piscina e Sports, e sempre mostra o site atual.

| Arquivo | O que faz |
|---|---|
| `manifest.webmanifest` | Nome, cores, ícones e atalhos do app |
| `assets/app/` | Ícones (feitos do símbolo do logo) |
| `sw.js` | Guarda cópias das páginas abertas para abrir sem internet. Sempre busca a versão nova primeiro; painel, `/api/`, convidados e pedidos nunca são guardados |
| `offline.html` | Aviso de "sem internet" para página nunca aberta |
| `assets/js/site.js` (final) | Liga o `sw.js` em todas as páginas |
| `functions/sports/[[path]].js` | Põe o app também nas páginas da loja vistas em `/sports/` |

Mudou o `sw.js`? Troque a `VERSAO` no topo dele para limpar as cópias antigas nos celulares.

## Aviso no celular na hora de cada tarefa dos eventos
- `functions/api/tarefas/lembrete.js` + `.github/workflows/tarefas-lembrete.yml` (roda a cada 30 min).
- Pega as tarefas não concluídas que começam na próxima hora e agenda o aviso no app **ntfy** (campo `delay`) para a hora exata.
  Cada tarefa avisa uma vez (KV `tarefas:aviso:<evento>:<id>`, guarda dia+hora: mudou o horário, avisa de novo).
- Tópico SÓ na variável `NTFY_TOPICO_TAREFAS` do Cloudflare (desde 25/dez/2026 não fica mais no código; sem ela, nada quebra e o aviso não sai). Ligar/desligar e teste: página 🔔 `/avisos/` (e a caixa 🔔 da aba Tarefas).
- Tarefas da Piscina ficam de fora (a /piscina/ já avisa). O toque abre `/admin/?aba=tarefas#<evento>`.

---

## Login único e acesso de operador(a) (`/entrar/`)

- No menu do site tem o botão **🔑 Entrar**. Usuário e senha; depois de entrar, o aparelho fica
  liberado por 30 dias para o painel de eventos (`/admin/`) e para a Piscina (`/piscina/`), sem
  pedir senha de novo. No domínio oficial o login vale também em `eventos.`, `piscina.` e
  `informatica.azulmarinhoinfo.com.br`. Entrou, o botão mostra o nome (ex.: **👤 Farley**).
- **Administrador**: usuário `farley` + a senha `ADMIN_SENHA` (o mesmo de antes). Pode tudo.
  (Para trocar o usuário ou o nome mostrado: `ADMIN_USUARIO` / `ADMIN_NOME` no Cloudflare.)
- **Operador(a)**: o administrador cadastra no painel, em **👤 Acessos** (no alto, ao lado de Sair).
  O usuário é o nome em minúsculas e sem acento (Nayane → `nayane`). Fica no KV `usuarios`,
  só com o resumo da senha. Trocar a senha ou tirar o acesso desconecta a pessoa na hora.
- O que o operador pode (conferido no servidor, em `lib/operador.js`):
  - vê tudo (eventos, convidados, compras, tarefas, fornecedores, piscina);
  - adiciona convidados e tarefas; só muda os convidados e as tarefas que ele mesmo criou;
  - marca tarefas como feitas (e só desmarca o que ele marcou);
  - não remove nada, não muda evento, fornecedores, Compras, padrões, capa, piscina, nem as
    tarefas do administrador/padrão (nome, dia e horário);
  - tarefa nova não pode cair num dia e horário em que já existe outra tarefa (de qualquer
    evento): o painel avisa e não deixa, e o servidor recusa também.
- No painel do administrador aparece quem fez: "✍️ criada por Nayane", "✅ marcada por Nayane",
  "✍️ Nayane adicionou". Se a Nayane salvar enquanto o painel do administrador está aberto,
  ao salvar ele junta as novidades dela sozinho (não precisa recarregar).

## 🔔 Avisos no celular (app ntfy) — 25/dez/2026

Tudo em `lib/avisos.js`; tela `/avisos/` (só o administrador, `functions/api/avisos.js`) liga, desliga e testa cada tipo (KV `avisos:config`).

- **Tópicos só no Cloudflare** (Pages › Configurações › Variáveis), nunca no GitHub: `NTFY_TOPICO_TAREFAS` (tudo, menos a piscina) e `NTFY_TOPICO_PISCINA`. Opcionais, para separar: `NTFY_TOPICO_EVENTOS`, `NTFY_TOPICO_PEDIDOS`, `NTFY_TOPICO_WHATSAPP`. Sem a variável o aviso não sai e nada quebra.
- **Na hora:** 🎉 evento novo (`functions/api/admin/dados.js`, também quando a Nayane cria), 🤖 pedido novo da IA (`/api/ia/pedido`), 🙋 cliente pediu uma pessoa (`/api/zap/atendimento`), 💬 cliente respondeu em conversa esperando ou assumida (`/api/zap/entrada`, no máximo 1 a cada 10 min por conversa, KV `avisos:zap:<conversa>`).
- **De 30 em 30 min** (`/api/tarefas/lembrete`, workflow `tarefas-lembrete.yml`): ⏰ tarefas dos eventos, 💻 atendimentos, 📋 tarefas e passos com horário da Rotina do Farley ou dos dois (KV `agenda:aviso:<id>`), 👕 encomenda nova da Sports (KV `avisos:sports:vistos`), ☀️ resumo do dia para as 8h (prazos sem hora, assinaturas vencendo hoje e nos 3 dias seguintes, contas, parcelas e pós-venda, festa do dia; KV `avisos:resumo`).
- 🌊 Piscina segue no `/api/piscina/lembrete` (liga/desliga em `piscina:config.avisos`, a mesma chave que a tela `/avisos/` muda).
- Os avisos não levam telefone de cliente.
