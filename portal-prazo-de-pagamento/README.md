# Portal Prazo de Pagamento — Grupo Meu Prata

Dashboard web (Google Apps Script + Google Planilhas) com o prazo médio de pagamento aos fornecedores, ponderado pelo valor comprado, no visual padrão dos portais do Grupo Meu Prata.

## O que tem aqui

| Arquivo | O que faz |
| --- | --- |
| `Codigo.gs` | Lê a planilha "01. PRAZO DE PAGAMENTO - GERAL" (abas DASHBOARD, DASHBOARD SEMANA, FORNECEDORES e Contas a Pagar), separa por rede, guarda o resultado pronto (cache) e entrega ao site (`getDashboardData`) |
| `Page.html` | O site inteiro (telas, estilos e scripts) |

## Telas

- **Visão mensal**: indicadores, prazo médio por mês com linha de média, total comprado com linha de média, tabela mês a mês e oportunidades de negociação.
- **Visão semanal**: escolha dos meses, prazo médio e total comprado por semana, com rótulos.
- **Por fornecedor**: lista com busca, Top 5, modo somado ou comparação lado a lado e tabela ordenável.
- Filtros globais de **Rede** (Meu Prata = lojas 1 a 25 · Redefruti = lojas 101 e 102) e **Comprador**.

## Como publicar

1. No projeto Apps Script ligado à planilha, copie `Codigo.gs` para o arquivo de código e `Page.html` para o arquivo HTML chamado **Page**.
2. Implantar → Gerenciar implantações → lápis → Nova versão.
3. Abra o site e aperte Ctrl+F5; confira a versão no rodapé do menu.
4. Opcional: no editor, rode `ativarAtualizacaoAutomatica` uma vez para o servidor deixar os dados prontos a cada 10 minutos.

## Segurança

Nenhuma senha, chave ou token está no código. Os dados reais ficam nas planilhas do Google, que não fazem parte deste repositório.
