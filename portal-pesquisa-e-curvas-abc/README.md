# Portal Pesquisa e Curvas ABC

Web app em **Google Apps Script** da Inteligência Comercial do Grupo Meu Prata, no padrão dos portais
(login único, menu lateral, modo painel). Junta duas frentes:

- **Curvas ABC**: recebe as exportações de venda e a cadeia de preço (ou busca na pasta APOIO do Drive) e gera,
  no navegador, a lista de pesquisa, os produtos por cluster (CL 01–04) e a ABC por categoria com o critério
  FICA/SAI, com download em Excel ou "Salvar no Drive". Substitui o Power Query das planilhas
  `CURVA_ABC_CLUSTER_BATIDA` e `CURVA_ABC_LISTA_DE_PESQUISA`.
- **Pesquisa de preços**: lista FICA salva, pesquisa das segundas-feiras (curvas fixas + rodízio), link do
  pesquisador (carrossel com código de barras, sem login), impressão A4 e Excel, lançamento de preços pelo portal,
  pesquisa independente do parceiro Mazargão (cruzamento por descrição e tamanho, de-para), variação semana x
  semana, **PRICING** (todos os produtos pesquisados com o histórico) e cadastro de produtos da rede.

Assim como os outros portais deste repositório, **não é uma página que abre sozinha no navegador**:
os arquivos vão para dentro de um projeto do Apps Script.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Code.gs` | `doGet`, `include`, Salvar no Drive, busca na pasta APOIO, menu da planilha e leitura do Drive |
| `Motor.gs` | Regras de cálculo das curvas (o mesmo código roda no servidor e no navegador) |
| `Login.gs` | Login do Portal: aba LOGIN, usuários externos, login único (SSO), "manter conectado", ADM x consulta |
| `Pesquisa.gs` | Pesquisa de preços: lista FICA, segundas, link do pesquisador, Mazargão, PRICING, variação, produtos da rede |
| `Icone.gs` | Ícone da aba do navegador (padrão dos portais) |
| `Index.html` | Tela do portal (marcação) |
| `Estilo.html` | Visual (CSS) no padrão do Portal |
| `App.html` | JavaScript da tela |
| `Xlsx.html` | Leitor/gravador de Excel sem dependências |
| `Relatorio.html` | Layout das abas do Excel de saída |
| `Barras.html` | Código de barras (EAN-13/EAN-8 e Code 128) em SVG |
| `Pesquisador.html`, `PesquisadorApp.html`, `PesquisadorEstilo.html` | Página do pesquisador (link `?pesquisa=`) |
| `appsscript.json` | Manifesto (V8, Drive API, app da web) |

## Como instalar

1. Crie um projeto do Apps Script com estes arquivos (no editor, `Code.gs` pode se chamar `Código.gs`).
2. Troque os textos `COLE_AQUI_...` pelos IDs reais (ficam de fora deste repositório porque ele é público):
   - `Login.gs` › `ID_IMPLANTACAO`: o trecho do link publicado entre `/s/` e `/exec` (aceita o link inteiro);
   - `Login.gs` › `PASTA_FOTOS_ORGANOGRAMA`: pasta do Drive com as fotos das pessoas;
   - `Code.gs` › `PASTA_APOIO_PADRAO`: pasta CURVA ABC › APOIO (ou a propriedade `PASTA_APOIO_ID`);
   - `Pesquisa.gs` › `P_PLANILHA_ANTIGA_ID`: planilha antiga de de-para do Mazargão (só para a importação).
3. Em **Configurações do projeto › Propriedades do script**, crie:
   - `SSO_CHAVE`: a mesma chave dos outros portais (login único). **Nunca coloque essa chave no código nem aqui;**
   - `PLANILHA_LOGIN_ID`: ID da planilha central de login (abas LOGIN e USUARIOS EXTERNOS; só é lida);
   - `PLANILHA_PESQUISA_ID`: planilha onde ficam as abas da pesquisa (se o projeto não estiver vinculado a ela).
4. Em **Serviços**, ative o serviço avançado **Drive API**.
5. **Implantar › Nova implantação › App da Web**, executando como **Eu** e com acesso para **Qualquer pessoa**.
   Para atualizar: **Gerenciar implantações › Nova versão** e confira no rodapé do menu a "Versão dd/mm".

## Quem faz o quê

- **ADM** (nível 0 na aba LOGIN): consulta, exporta e altera (lista, segundas, preços, parceiro, produtos da rede, logos).
- **Demais usuários e externos liberados**: só consultam e exportam.
- **Pesquisador**: entra só pelo link da pesquisa, sem login.

## Funções para rodar no editor

- `conferirLogin`: confere a chave do login único e a aba LOGIN.
- `conferirExternos`: lista os usuários externos e diz se cada um entra neste portal e por quê.

## Atenção ao editar

Ao servir a página, o Apps Script corta tudo depois de `//` numa linha de script, inclusive dentro de texto.
Não escreva endereços como `https://…` direto no JavaScript: monte com `'https:' + '/' + '/'`
(como em `App.html` e `Xlsx.html`).
