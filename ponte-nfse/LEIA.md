# 🔐 Ponte NFS-e (certificado A1)

Pronta em 29/dez/2026, **desligada** até o Farley ter o certificado digital A1 (e-CNPJ) da empresa.

## O que faz

O site (Cloudflare) não guarda o certificado. Esta ponte roda na VPS, guarda o certificado e fala com o
Sistema Nacional NFS-e por ele:

- `GET /dfe?nsu=N`: puxa as notas que a empresa emitiu (Ambiente Nacional, ADN). O botão 🔄 Buscar notas agora da página `/nota/` usa isto.
- `POST /emitir`: monta a DPS, assina com o A1 e envia ao SEFIN Nacional. O botão 🧾 Emitir pelo site usa isto.

## Como ligar (quando tiver o A1)

1. Na VPS: copiar esta pasta, `npm install`, guardar o `.pfx` fora dela (ex. `/root/certificado/a1.pfx`, `chmod 600`).
2. Criar `.env` nesta pasta (nunca vai para o GitHub, está no `.gitignore`):
   ```
   PONTE_TOKEN=<texto aleatório com 40+ caracteres>
   PFX_PATH=/root/certificado/a1.pfx
   PFX_SENHA=<senha do certificado>
   ```
3. `npm run teste` monta e assina uma DPS de exemplo (não envia nada).
4. Rodar como serviço (systemd) e publicar pelo Caddy em https (ex. `nfse.<domínio>` → `127.0.0.1:8787`).
5. No Cloudflare Pages (projeto azulmarinho-site), em segredos: `NFSE_PONTE_URL` (o endereço https) e `NFSE_PONTE_TOKEN` (o mesmo token).
6. Na página `/nota/` › 🔐 Certificado A1: preencher CNPJ, código IBGE do município e deixar o ambiente em 🧪 Testes.
7. Emitir uma nota de teste. Só depois de dar certo, trocar para ✅ Para valer (com o sim do Farley).

## A conferir no primeiro teste

Montado pela documentação pública, ainda sem teste contra o governo:

- Endereços (padrões em `server.js`): conferir no Swagger oficial (`adn.producaorestrita.nfse.gov.br/contribuintes/docs`).
- Nomes dos campos da emissão (`dpsXmlGZipB64`, `nfseXmlGZipB64`) e da distribuição (`LoteDFe`, `ArquivoXml`, `NSU`).
- Algoritmo da assinatura (padrão SHA-1; `ASSINATURA=sha256` troca).
- Campos de tributação do MEI na DPS (`opSimpNac` = 2, `totTrib`).
