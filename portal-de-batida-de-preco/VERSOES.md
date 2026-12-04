# Versões — Portal de Batida de Preço

Versão mais nova em cima. Para voltar a uma versão: `git checkout <marca> -- portal-de-batida-de-preco/`
e enviar como versão nova.

| Versão (marca) | Data | Rótulo do rodapé | O que mudou |
|---|---|---|---|
| `portal-de-batida-de-preco/v2026.12.04-4` | 04/12/2026 | Versão 04/12 · custo c/ impostos + gerencial | Abaixo do custo voltam as duas linhas: "c/ impostos" (custo + impostos da venda no preço atual) e "gerencial" (custo gerencial da BASE LOJA). As duas também no Excel do cluster. |
| `portal-de-batida-de-preco/v2026.12.04-3` | 04/12/2026 | Versão 04/12 · custo gerencial | Abaixo do custo: no lugar do custo com impostos (conta que não batia com o sistema), o CUSTO GERENCIAL da loja ref., lido da aba BASE LOJA (coluna CUSTOGERENCIAL). Também vai no Excel do cluster. |
| `portal-de-batida-de-preco/v2026.12.04-2` | 04/12/2026 | Versão 04/12 · custo com impostos | Tabela do cluster: abaixo do custo aparece o custo com impostos (custo + ICMS, PIS, COFINS e imposto interno da venda no preço atual = preço atual × (1 − MG final)). |
| `portal-de-batida-de-preco/v2026.12.04-1` | 04/12/2026 | Versão 04/12 · promoção sem AN · auxiliar no bloqueio | Produto em promoção não sai mais com o preço simulado (AN): quem foi acatado antes de a promoção começar volta para o preço atual (AJ) sozinho, e acatar durante a promoção é recusado; só muda se o comprador digitar o preço e confirmar. AUXILIAR continua alterando (e entrando) com o site bloqueado, como o ADM. |
| `portal-de-batida-de-preco/v2026.12.03-3` | 03/12/2026 | Versão 03/12h · pricing: cabeçalho fixo | Análise Batida Pricing: os títulos da lista ficam presos logo abaixo das caixinhas fixas enquanto a página rola; a lista ficou mais larga (sem rolagem para o lado). |
| `portal-de-batida-de-preco/v2026.12.03-2` | 03/12/2026 | Versão 03/12g · pricing: outros clusters e mudar preço | Análise Batida Pricing: cada produto mostra o preço que fica nos outros clusters (laranja = diferente) e tem uma caixa para mudar o preço, que grava a AJ na aba do cluster com as mesmas regras do site (travado, promoção, análise finalizada). Coluna nova no Excel. |
| `portal-de-batida-de-preco/v2026.12.03-1` | 03/12/2026 | Versão 03/12f · gestão de acesso | Primeira marca: gestão de acesso pelo site (ADM cadastra, altera papel e remove acessos da aba ACESSO); pasta renomeada para portal-de-batida-de-preco. |
