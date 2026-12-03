# Batida de Preço

Site dos compradores para revisar o preço simulado de cada produto, cluster por cluster, e decidir: **acatar a sugestão (AN)** ou **digitar um ajuste (AJ)**. Feito em Google Apps Script, ligado à planilha da Batida de Preço.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Portal.gs` | Servidor do site: login (padrão e usuários externos), leitura dos clusters, decisões, finalização, preços travados, promoções, chamados e fechamento da semana. |
| `Atualizacao.gs` | Atualização da planilha: abas IMPOSTO, BASE LOJA, 482, PESQ BH (pesquisa BH) e PRODUTOS PROMO (Scanntech, Mercafácil e Folheto). |
| `Index.html` | A tela do site (padrão visual dos portais do Grupo Meu Prata), com a aba **Pricing**: alterações da semana e das anteriores por cluster, comprador e seção, correções e histórico. |

## Como instalar

1. Abra a planilha da Batida de Preço › **Extensões › Apps Script**.
2. Crie os arquivos `Portal.gs`, `Atualizacao.gs` e `Index.html` e cole o conteúdo de cada um.
3. **Troque os marcadores `COLE_AQUI_…`** pelos IDs reais (o trecho entre `/d/` e `/edit` no link de cada planilha, ou depois de `/folders/` no link de cada pasta). Eles foram tirados desta cópia porque o repositório é público.
4. Em **Serviços (+)**, adicione a **Google Sheets API**.
5. Em **Configurações do projeto › Propriedades do script**, crie `SSO_CHAVE` com a mesma chave do Portal (nunca coloque essa chave no código).
6. **Implantar › Nova implantação › App da Web** (Executar como: eu · Quem pode acessar: qualquer pessoa). Copie o trecho entre `/s/` e `/exec` do link para a constante `ID_IMPLANTACAO` no topo do `Portal.gs`.

## O que não está aqui

- Senhas, a chave `SSO_CHAVE` e qualquer token: ficam só nas Propriedades do script.
- Planilhas e arquivos com dados reais.
