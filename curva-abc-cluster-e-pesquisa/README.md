# Curva ABC Cluster e Lista

App Google Apps Script que substitui o Power Query das planilhas `CURVA_ABC_CLUSTER_BATIDA` e `CURVA_ABC_LISTA_DE_PESQUISA`.

- **App da web**: sobe as exportações de venda + `482- cadeia de preço.txt`, gera a lista de pesquisa, os clusters CL 01–04
  e a ABC por categoria (FICA/SAI), com download em Excel ou "Salvar no Drive".
- **Menu na planilha** (opcional): Curva ABC › Atualizar curvas lê a pasta do Drive e grava as abas.

Detalhes de regras, validação e comandos: veja [CLAUDE.md](CLAUDE.md).

```bash
npm install && npm test     # com os arquivos reais em test/fixtures
npx clasp login && npm run push
```
