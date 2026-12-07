/* =========================================================
   Pesquisa de preços das assinaturas (Brasil) — usada na
   "🔄 Renovação anual" e no "✏️ Editar" de /assinaturas/.
   Só preços públicos (nada pessoal). Atualizar quando pesquisar de novo.
   chave = começo do id da assinatura (netflix, disney..., office365...)
     plano     plano que cabe o grupo
     mes / ano preço oficial por mês / por ano (null = não tem)
     custo     custo sugerido no ano (a opção mais barata que serve)
     onde      onde comprar por esse custo
     outras    outras opções encontradas
   ========================================================= */
window.PRECOS_ASSINATURAS = {
    data: "06/12/2026",
    itens: {
        netflix: { plano: "Premium (4 telas, 4K)", mes: 71.90, ano: null, custo: 862.80,
            onde: "Netflix.com. Não existe plano anual. O Premium subiu de R$ 59,90 para R$ 71,90 (out/2026).",
            outras: ["Padrão R$ 51,90/mês, só 2 telas (+ membro extra R$ 14,90/mês)", "Meli+ Mega (Mercado Livre) R$ 74,90/mês: Netflix só COM anúncios + Disney+, HBO Max e Apple TV"] },
        premiere: { plano: "Premiere anual", mes: 59.90, ano: 358.80, custo: 358.80,
            onde: "Globoplay: anual 12× R$ 29,90 (o mensal avulso é R$ 59,90).",
            outras: ["Globoplay Premium + Premiere anual: 12× R$ 39,90 = R$ 478,80 (baixou em out/2026 e já vem o Globoplay)", "Amazon Prime + Premiere: R$ 63,90/mês"] },
        youtube: { plano: "Família (até 6 pessoas)", mes: 53.90, ano: null, custo: 646.80,
            onde: "YouTube. O Família não tem plano anual (só o Individual: R$ 269,00/ano).",
            outras: [] },
        disney: { plano: "Premium (4 telas, 4K)", mes: 69.90, ano: 588.00, custo: 588.00,
            onde: "Disney+ anual R$ 588,00 (ou 12× R$ 48,99). Subiu de R$ 561,90 em jun/2026.",
            outras: ["Mercado Livre Meli+ Total com Disney+ Premium: R$ 59,90/mês = R$ 718,80/ano (mais caro, mas vem frete grátis e cashback)", "Padrão anual R$ 408,00 (só 2 telas)"] },
        paramount: { plano: "Premium (4 telas)", mes: 44.90, ano: 399.90, custo: 399.90,
            onde: "Paramount+ anual Premium R$ 399,90 (o mensal sai R$ 538,80 no ano).",
            outras: ["Padrão anual R$ 309,90 (só 2 telas)"] },
        hbo: { plano: "Platinum (4 telas, 4K)", mes: 55.90, ano: 538.80, custo: 538.80,
            onde: "HBO Max anual Platinum: 12× R$ 44,90.",
            outras: ["Standard anual R$ 418,80 (só 2 telas)", "Cliente Nubank+/Ultravioleta: Básico com anúncios sem custo"] },
        amazon: { plano: "Amazon Prime anual", mes: 19.90, ano: 166.80, custo: 166.80,
            onde: "Amazon. Sem reajuste desde abr/2025.",
            outras: ["Prime Video sem anúncios: + R$ 9,90/mês"] },
        apple: { plano: "Apple One Premium", mes: 104.90, ano: null, custo: 1258.80,
            onde: "Apple. Subiu de R$ 99,90 para R$ 104,90 em jul/2026. Não tem plano anual.",
            outras: [] },
        skymais: { plano: "SKY+", mes: 99.90, ano: null, custo: 1198.80,
            onde: "SKY+ preço cheio. Cliente novo tem promoção a partir de R$ 49,95/mês.",
            outras: [] },
        sky: { plano: "SKY (TV por assinatura)", mes: null, ano: null, custo: 0,
            onde: "Não tem preço público do seu plano. Confira na fatura da SKY.",
            outras: [] },
        office365: { plano: "Microsoft 365 Family 12 meses (6 pessoas)", mes: null, ano: 599.00, custo: 417.99,
            onde: "KaBuM, chave digital 12 meses: R$ 417,99 no Pix. No site da Microsoft custa R$ 599/ano.",
            outras: ["Ofertas vistas em 2026: R$ 341 a R$ 379 (Pelando/Promobit). Vale esperar uma promoção", "Kalunga: R$ 549,90 (ou R$ 569,90 com Kaspersky ou McAfee)"] }
    }
};
