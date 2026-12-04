# Portal de Pedido de Oferta e FLV (site de pedidos das lojas)

Web app em Google Apps Script ligado à planilha "01. NOVA PEDIDO DE OFERTA / FLV".
As lojas digitam os pedidos, os compradores cadastram produtos e acompanham, e o parceiro de verduras de chão vê o pedido por um link próprio.

## Arquivos

| Arquivo | O que faz |
| --- | --- |
| `Code.gs` | Lojas: login, leitura dos pedidos ("retrato"), salvar pedido, histórico |
| `Comprador.gs` | Área do comprador: produtos, bloqueios, finalizar, estoque no CD, exclusão em massa, "Atualizar tudo" do administrador |
| `Virtual.gs` | Traduz as abas PEDIDOS / FLV / CONFIG PEDIDOS para o formato do site; estoque das lojas (aba ESTOQUE BASE) |
| `Historico.gs` | Histórico e produtos fixos do FLV |
| `SSO.gs` | `doGet`, login único com o Portal e senhas em hash |
| `Parceiro.gs` + `Parceiro.html` | Link do parceiro (só leitura, baixa Excel/PDF e confirma que pegou) |
| `Online.gs` | Quem está online e desempenho |
| `Fotos.gs`, `Familia.gs` | Fotos dos compradores e família de produtos |
| `Index.html` | Tela do site (lojas e compradores) |

## Como publicar

1. No editor do Apps Script da planilha nova, substitua o conteúdo de cada arquivo (Ctrl+A › Delete › colar › salvar).
   O arquivo `Parceiro.gs` se chama `Parceiro2` no projeto; `Parceiro.html` se chama `Parceiro`.
2. Implantar › Gerenciar implantações › **Nova versão**.
3. Abra o site com Ctrl+F5 e confira o rodapé "Versão".

## Configuração (fica fora do código)

Propriedades do script: `FONTE=NOVA`, `SSO_CHAVE`, `PORTAL_URL`. Senhas ficam na aba LOGIN da planilha, nunca aqui.

## IDs (o repositório é público)

Os IDs reais do Drive foram trocados por `COLE_AQUI_...`. Ao copiar daqui para o Apps Script, cole os IDs de verdade nestes lugares:

| Marcador | Arquivo | O que é |
| --- | --- | --- |
| `COLE_AQUI_ID_PASTA_ESTOQUE_LOJAS` | `Virtual.gs` (EST.PASTA) | Pasta das planilhas de estoque das lojas |
| `COLE_AQUI_ID_PLANILHA_VENDAS` | `Virtual.gs` (EST.VENDAS) | Planilha de vendas |
| `COLE_AQUI_ID_PLANILHA_ANTIGA` | `Historico.gs` | Planilha antiga de pedidos (histórico) |
| `COLE_AQUI_ID_PASTA_RELATORIO_482` | `Familia.gs` | Pasta do relatório 482 (família de produtos) |
| `COLE_AQUI_ID_PASTA_FOTOS_COMPRADORES` | `Fotos.gs` | Pasta das fotos dos compradores |
| `COLE_AQUI_ID_PASTA_LOGOS_FORNECEDORES` | `Fotos.gs` | Pasta dos logos dos fornecedores |
| `COLE_AQUI_ID_ICONE_DRIVE` | `SSO.gs` | Ícone do site |
| `COLE_AQUI_ID_LOGO_REDEFRUTI` | `Index.html` | Logo Rede Fruti |

Versões guardadas: veja [VERSOES.md](VERSOES.md).

Versão atual: **04/12 · 1**
