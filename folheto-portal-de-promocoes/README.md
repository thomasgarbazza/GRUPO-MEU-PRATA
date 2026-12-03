# Folheto - Portal de Promoções — Grupo Meu Prata

Portal interno (Google Apps Script + planilha) para montar as ações promocionais: folheto impresso, digital, especiais, Scanntech e Mercafácil.
O comprador lança os produtos, o gerente aprova e monta a boneca do folheto, e o marketing acompanha.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor (Apps Script): login, login único entre portais, perfis de acesso, ações, itens, conflitos, boneca do folheto, fotos e histórico. |
| `Index.html` | Tela do portal (HTML, CSS e JavaScript em um arquivo só). |

## Principais recursos

- Ações com período, bandeira e status; painel com o que está no ar e o que vem a seguir.
- Lançamento de itens um a um, em grade ou pela família do relatório 482; produtos da mesma família ocupam uma posição no folheto.
- Aprovação, cancelamento com motivo e troca de status direto na lista.
- Conflitos: o mesmo produto em mais de uma ação no mesmo período.
- Boneca do folheto (frente e verso), com a quantidade de produtos definida linha a linha.
- Fotos dos produtos buscadas pela internet (Open Food Facts) ou enviadas pelo portal.
- Exportar a lista da ação em Excel ou copiar para a área de transferência.
- Histórico do produto, dashboard comercial e canais Scanntech e Mercafácil.
- Perfis ADM, GERENTE, COMPRADOR, MARKETING e CONSULTA; usuários externos entram sempre só para consulta.

## Como publicar

1. Na planilha do portal, abra **Extensões › Apps Script**.
2. Cole o conteúdo de `Codigo.gs` no arquivo `Código.gs` e o de `Index.html` no arquivo `Index.html`.
3. No `appsscript.json`, o projeto precisa das permissões de planilhas, Drive, e-mail do usuário e acesso a endereços externos (`script.external_request`).
4. **Implantar › Gerenciar implantações › Nova versão › Implantar** (assim o endereço do portal não muda).

## O que NÃO está neste repositório

- A chave do login único (`SSO_CHAVE`) e a chave opcional do Cosmos (`COSMOS_TOKEN`): ficam só nas **Propriedades do script**.
- Os IDs das planilhas e das pastas do Drive: no `Codigo.gs` daqui eles estão com textos de exemplo (`COLE_AQUI_...`). No projeto de verdade, preencha `ID_PLANILHA_DADOS`, `ID_PLANILHA_LOGIN`, a planilha do Gerador de Placas, `PASTA_FOTOS_ORGANOGRAMA` e a pasta do `RELATORIO_482`.
- As planilhas e os dados (usuários, senhas, ações, produtos e preços).
- O `appsscript.json` e os arquivos de teste.
- Nomes de pessoas: os exemplos dos comentários usam nomes fictícios.
