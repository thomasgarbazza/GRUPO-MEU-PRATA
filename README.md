# Grupo Meu Prata

Ferramentas e páginas internas desenvolvidas com o Claude.

Cada projeto fica em sua própria pasta e é uma página HTML autônoma: basta abrir o `index.html` no navegador (não precisa instalar nada).

## Projetos

| Pasta | O que faz |
|---|---|
| [`autonotas/fila-automatica`](autonotas/fila-automatica/index.html) | Prévia do Autonotas em modo fila: a loja digita NOTA e COPAG na planilha e o robô de plantão lança sozinho, devolvendo o status na própria linha. |
| [`autonotas/antes-e-agora`](autonotas/antes-e-agora/index.html) | Comparação interativa do robô Autonotas e do painel antes e depois das mudanças de 26 e 27/11: tempo por tela, começo de cada nota, tributação e comunicação com o painel. |
| [`portal-pesquisa-e-curvas-abc`](portal-pesquisa-e-curvas-abc/) | Portal (Apps Script) da curva ABC (lista de pesquisa, clusters CL 01–04 e categoria FICA/SAI) e da pesquisa de preços (segundas, pesquisador, parceiro, PRICING). Veja o README da pasta para instalar. |
| [`batida-de-preco`](batida-de-preco/README.md) | Site dos compradores (Google Apps Script) para a batida de preço semanal: revisar o preço simulado de cada produto por cluster, acatar ou ajustar, travar preços, ver promoções e pesquisa BH, finalizar a análise e gerar as alterações e etiquetas. |
| [`portal-grupo-meu-prata`](portal-grupo-meu-prata/README.md) | Portal interno (Google Apps Script) que reúne os links de cada setor, abre planilhas e outros portais em abas dentro dele e controla quem vê o quê por perfil. |
| [`folheto-portal-de-promocoes`](folheto-portal-de-promocoes/README.md) | Folheto - Portal de Promoções (Google Apps Script): montagem das ações promocionais, com lançamento pelos compradores, aprovação do gerente, conflitos, boneca do folheto e fotos dos produtos. |
| [`portal-de-pontuacao-bees`](portal-de-pontuacao-bees/README.md) | Portal de Pontuação BEES (Google Apps Script): pontos BEES disponíveis por loja, evolução nas últimas datas, última nota de entrada e situação de cada loja, com exportação do painel em imagem. |
| [`portal-de-inventarios`](portal-de-inventarios/README.md) | Portal de Inventários (Google Apps Script): resultado da Mercearia por loja, gráficos, programação e fechamento dos inventários, análise dos relatórios do sistema, perecíveis (açougue, padaria e FLV) com lançamento mensal e acesso de usuários externos só para consulta. |
| [`portal-de-perdas`](portal-de-perdas/README.md) | Portal de Perdas (Google Apps Script): perdas por loja, produto e divisão lidas da BASE PERDAS, comparação com a venda por loja, valores para conferir com parâmetros da diretoria, importação do relatório por e-mail e acesso de usuários externos só para consulta. |
| [`portal-de-documentos-de-loja`](portal-de-documentos-de-loja/README.md) | Portal de Documentos de Loja (Google Apps Script): alvarás de funcionamento, sanitários e AVCB de cada loja, com painel de vencimentos, consulta por loja (a loja vê só a dela), inclusão e alteração na planilha com histórico, e acesso de usuários externos só para consulta. |
| [`portal-pedido-de-suprimentos`](portal-pedido-de-suprimentos/README.md) | Portal Pedido de Suprimentos (Google Apps Script): pedido semanal de limpeza e embalagens das lojas, com sugestão pelo consumo, painel da semana, chamados de pedidos atrasados, consolidado e envio em PDF ao fornecedor, rotinas automáticas e acesso de usuários externos só para consulta. |
| [`portal-controle-de-promotores`](portal-controle-de-promotores/README.md) | Portal Controle de Promotores (Google Apps Script): registro de entrada e saída de promotores nas lojas com cadastro e termo de aceite, código de presença, painel e resumo da loja e do administrador, gestão de visitas e promotores e acesso de usuários externos só para consulta. |
| [`portal-plano-de-acao-5w2h`](portal-plano-de-acao-5w2h/README.md) | Portal Plano de Ação 5W2H (Google Apps Script): acompanhamento do plano de ação das lojas, com resumo e gráficos de evolução, edição pelo site para quem a Diretoria liberar, relatórios, histórico e acesso de usuários externos só para consulta. |

## Como usar

1. Baixe ou clone o repositório:
   ```bash
   git clone https://github.com/thomasgarbazza/GRUPO-MEU-PRATA.git
   ```
2. Abra o `index.html` da pasta do projeto no navegador.

## Estrutura

```
.
├── autonotas/
│   ├── antes-e-agora/index.html
│   └── fila-automatica/index.html
├── portal-pesquisa-e-curvas-abc/   (Apps Script)
└── portal-plano-de-acao-5w2h/   (Apps Script)
```
