# Curva ABC — Cluster e Lista de Pesquisa (Google Apps Script)

Aplicação da Inteligência Comercial do Grupo Meu Prata que substitui o Power Query de duas planilhas Excel:
`CURVA_ABC_CLUSTER_BATIDA.xlsx` e `CURVA_ABC_LISTA_DE_PESQUISA.xlsx`. Responda e escreva textos de interface em **português do Brasil**.

## Como roda
Projeto Google Apps Script (runtime V8), publicado com `clasp` a partir de `src/`.

- **App da web** (`doGet` → `Index.html`): o usuário sobe as exportações de venda (.xlsx) e o `482- cadeia de preço.txt`,
  vê as curvas em abas, baixa o Excel ou salva no Drive (`salvarExcelNoDrive`). **Os cálculos rodam no navegador**
  (evita o limite de 6 min do Apps Script; ~190 mil linhas processam em < 1 s).
- **Menu da planilha** (`onOpen` → Curva ABC › Atualizar curvas): só quando o projeto está vinculado a uma planilha Google.
  Lê a pasta do Drive configurada na aba CONFIG (inclui subpastas, como o `Folder.Files` do PQ), converte cada .xlsx
  numa planilha Google temporária (Drive API v3, serviço avançado) para ler, e grava as abas de resultado.

## Arquivos (`src/`)
| Arquivo | Papel |
|---|---|
| `Code.gs` | `doGet`, `include`, `codigoMotor`, `salvarExcelNoDrive`, menu, leitura de CONFIG/LOJA/DEPARTAMENTO, leitura do Drive, gravação das abas |
| `Motor.gs` | **Única fonte das regras de cálculo.** `function criarMotor(){…}` + `var ABC = criarMotor()`. O navegador recebe o mesmo código via `codigoMotor()` (`criarMotor.toString()`) |
| `Index.html` | Template da página (marcação). Usa `<?!= include('X') ?>` e `<?!= codigoMotor() ?>` |
| `Estilo.html` | CSS (tokens claro/escuro em `:root`) |
| `App.html` | JS da página: upload, parâmetros (localStorage), abas, tabela paginada, download, Salvar no Drive |
| `Xlsx.html` | Leitor/gravador de .xlsx sem dependências (DecompressionStream/CompressionStream). Contém `<?xml` e `http://` em strings. `include()` usa `createTemplateFromFile(nome).getRawContent()` (texto cru). **Nunca** use `createHtmlOutputFromFile` (no Apps Script real ele apaga o que parece comentário `//` e corta `http://…` dentro de template strings → "XLSXIO is not defined") nem avalie como template |
| `Relatorio.html` | Layout das abas do Excel de saída (colunas, formatos, blocos de parâmetros à direita) |
| `Login.gs` | Login do Portal (padrão Meu Prata): aba LOGIN da planilha do Portal (`PLANILHA_LOGIN_ID`), senhas SHA-256, SSO `?token=` (`SSO_CHAVE`), manter conectado, troca de senha por solicitação, foto. `usuarioDoPasse_` protege `salvarExcelNoDrive` |
| `Icone.gs` | Favicon padrão (`definirIcone_` no `doGet`) |
| `appsscript.json` | V8, Drive API v3, webapp `USER_DEPLOYING` / `ANYONE_ANONYMOUS` (o acesso é controlado pelo login do Portal) |

Visual no **padrão do Portal Grupo Meu Prata** (menu lateral azul, barra de cima com usuário, cabeçalho fixo, rodapé fixo).
Telas: Arquivos · Parâmetros · Resultado (Lista de pesquisa, CL 01–04, ABC categoria). Funções auxiliares do servidor terminam em `_`
(não chamáveis pelo navegador). Aberto como arquivo local (sem `google.script.run`) a página funciona sem login.

## Regras de negócio (replicadas do Power Query + fórmulas das planilhas)
**b_Geral** (base): lê a `Table1` de cada .xlsx (colunas Empresa, Divisão, Seção, Grupo, Subgrupo, Cód. Produto, Descrição Produto,
Visualização Nennhum, Venda Líquida, Quantidade Total), em ordem alfabética de nome de arquivo.
- Divisão/Seção/Grupo/Subgrupo: texto depois do primeiro `" - "` (`"12 - BAZAR"` → `"BAZAR"`).
- Cadeia de preço (`c_familia`): txt tab-separado, Windows-1252, ordena por idproduto, idsubproduto e remove duplicatas de idsubproduto.
  `Cód Ajustado = idcadeiapreco` se existir, senão `Cód. Produto`.
- Empresa `"20 - 20 MEU PRATA GÔIANIA"` → split por `-` → `Empresa.1 = 20` → cluster pela aba LOJA.
- Exclui Seção `TABACARIA` e Divisões `ALMOXARIFADO E USO GERAL`, `FORA DE LINHA` (fora da base: lista, clusters e categoria).
- **Fora da lista de pesquisa** (`cfg.lista.excluirDivisoes/Secoes/Grupos/Subgrupos`, `foraDaLista`): sai só da lista (e da categoria,
  que nasce da lista); clusters não mudam. **Fora da aba de categoria**: além das divisões, `categoria.excluirSecoes/Grupos/Subgrupos`.
  Esses campos novos comparam sem caixa e sem espaços nas pontas; vazios por padrão.
- Página: botão "Buscar da pasta APOIO" (`listarArquivosApoio`/`baixarArquivoApoio`, pasta padrão CURVA ABC › APOIO ou propriedade `PASTA_APOIO_ID`).

**Lista de pesquisa** (`b_Conc_List`) e **clusters** (`b_Conc_Cluster`, um por cluster da aba LOJA): soma venda e quantidade por
Cód Ajustado (venda arredondada a 4 casas = `Currency.Type`), ordena por venda desc.
- ⚠ O produto que representa cada Cód Ajustado (Divisão…Descrição, Cód. Produto) é a **1ª ocorrência na ordem original dos arquivos**,
  não o de maior venda: no PQ, `Table.Distinct` depois de `Table.Sort` ignora a classificação. Validado 1318/1318 grupos.

**Curva** (fórmulas das abas): VENDA ACUM = soma acumulada; CURVA DET = 1ª faixa com `acum <= fator × total`
(A1 25%, A2 45%, A3 50%, B1 70%, B2 86%, B3 90%, C1 95%, C2 99%, C3 100%); CURVA = A 50%, B 90%, C 100%.

**ABC GERAL + ABC CATEGORIA** (a partir da lista): exclui divisões FLV, ACOUGUE (CARNES E AVES), PADARIA; ordena por
Nível 02..05 (Divisão, Seção, Grupo, Subgrupo) crescente mantendo a ordem da lista dentro; categoria (CHAVE2) = Divisão+Seção+Grupo.
Colunas P..W replicam as fórmulas: PART % CATEG, acumulado, CURVA CATEG (50%/90%), PART POR CURVA, acumulado,
CURVA GRUPO DETAL (A1…C3), CONTAR (`IF(R<>Rant,1,Vant+1)`), CRITERIO:
`A geral → FICA; categoria B e venda ≥ mín×meses e CONTAR ≤ limite B do departamento → FICA; idem C; senão SAI`
(departamento ausente na aba DEPARTAMENTO → SAI, como o IFERROR(VLOOKUP) da planilha).

**Detalhes de fidelidade ao Excel** (não remover):
- Comparações numéricas com 15 dígitos significativos (`X()` em Motor.gs): `0,9999999999999999 >= 1` é VERDADEIRO no Excel.
- Linha anterior à primeira é o cabeçalho (texto > número no Excel) → símbolo `HDR`.
- Erros `#DIV/0!` propagam como `ERR` e o CRITERIO vira SAI.
- Ordenação de texto própria (`cmpTxt`): sem acento, sem caixa, espaço < pontuação < dígitos < letras (igual ao Excel nos dados reais;
  não usar `Intl`, que pode faltar no Apps Script).

## Pesquisa de preços (segunda-feira) — `Pesquisa.gs`, `Pesquisador*.html`, `Barras.html`
- **Lista FICA salva** (aba `PESQUISA LISTA FICA`): a página manda os itens FICA da ABC categoria (`salvarListaPesquisa`); fica até salvar outra.
- **Segundas** (aba `PESQUISA SEMANAS`, não se perde): curvas fixas (padrão A1, A2, A3, B1) toda segunda + rodízio do restante
  (maior venda primeiro, distribuído um a um) para dar ~`alvo` itens (padrão 925). O ciclo começa na próxima segunda; uma segunda
  depois do ciclo continua o rodízio (`itensDaSegunda_`) e é gravada. Ordem do pesquisador: Grupo, depois descrição.
- **Link do pesquisador** (`?pesquisa=` → `doGet` serve `Pesquisador.html`, sem login): passe assinado com `SSO_CHAVE|pesquisa`,
  vale até 14 dias depois da segunda. Respostas em `PESQUISA RESPOSTAS` (upsert por segunda+concorrente+código), aceite/conclusão
  em `PESQUISA ACEITES`. A página salva sozinha (lote com nova tentativa) e guarda rascunho no aparelho.
  Página do pesquisador = **carrossel** (um produto por vez): abas Pendentes / Coletados, campo de bipar (EAN abre o produto),
  preço + Enter salva e passa; "Não trabalha" passa sozinho; arrastar para o lado; coletor que bipa dentro do preço é tratado.
- Impressão: A4, 16 produtos por folha, cabeçalho centralizado e sem marca Meu Prata; EAN com zona de silêncio (11/7 módulos).
- `Barras.html`: EAN-13/EAN-8 (completa zeros perdidos se o dígito verificador conferir: "82184000328" → 0082184000328);
  qualquer outro código de 1 a 13 dígitos sai em Code 128 (lê o número exato). 14 dígitos (DUN) fica só o número.
- **EAN**: `EAN.txt` (IDSUBPRODUTO / IDCODBARPROD, tab, Windows-1252) na pasta APOIO ou enviado; prefere EAN-13/EAN-8 válido.
  Reserva: aba `PESQUISA EAN` (A código, B EAN). `Barras.html` desenha EAN-13/EAN-8 em SVG (outros códigos: só o número).
- Telas: Pesquisa de preços › Lista FICA salva · Segundas-feiras (link, impressão A4 no layout da planilha, Excel).
- **Pesquisa do parceiro (MAZARGÃO)** — tela Pesquisa de preços › Pesquisa do parceiro. TXT de largura fixa sem código nosso nem EAN
  (data 0-7, código 19-28, loja 29-36, preço = 2º número em 37-54, marca 55-62, tamanho 63-70, descrição 71-101). Lojas: Econo=ECONOMART,
  VFor SB=VILLEFORT, MartSJ=MARTMINAS, ApoioBA=APOIO, V.MarSI=VERDEMAR, BH PE=BH (`PARCEIRO.LOJAS` no App.html). Itens "(+Barato)" mudam de
  marca por loja (é só o preço do mais barato da categoria) → chave = código|marca e cruza pela marca; "+Barato" sem marca fica no fim,
  sem código, e não é lançado. Cruzamento na página (`PARCEIRO`: palavras com abreviações expandidas + tamanho) contra itens da
  segunda + lista FICA + curvas abertas; SEGURO entra sozinho, CONFERIR/SEM PAR o usuário confirma. `importarParceiro` grava o de-para
  (aba `DE-PARA MAZARGAO`: CÓD MAZARGÃO, MARCA, …, CÓD MEU PRATA, SITUAÇÃO CONFIRMADO/NÃO USAR, CHAVE; reaproveitado na próxima importação;
  painel 03 da tela lista e permite desfazer — `listarDeParaParceiro`/`removerDeParaParceiro`) e os preços em lote em `PESQUISA RESPOSTAS` (OBS "PARCEIRO · arquivo");
  nunca substitui preço lançado pelo pesquisador/portal; pode incluir na segunda (tipo PARCEIRO) produtos fora da lista dela.
- **Mazargão é pesquisa INDEPENDENTE** (pedido de 18/11/2026): NÃO grava em PESQUISA RESPOSTAS nem inclui itens na segunda.
  `salvarPesquisaParceiro` grava o arquivo bruto na aba `PESQUISA MAZARGAO` (uma data por arquivo; subir de novo substitui a data;
  pode subir vários de uma vez) e recalcula `MAZARGAO VARIAÇÃO SEMANAL` (`calcularVariacao_`: por data x concorrente + TODOS; em comum,
  subiram/caíram/iguais, variação média %). Nas segundas, `parceiroDaSegunda` COMPLETA só os produtos sem preço/sem "não trabalha"
  com o preço mais atual (arquivo com data ≤ domingo da semana) via de-para; tela/Excel mostram "Mazargão dd/mm" e coluna Fonte.
  `tirarParceiroDasSegundas` limpa o que a versão anterior (importarParceiro, removida) lançou com OBS "PARCEIRO".
- **PRICING** (tela, 25/11/2026): `obterPricing` junta PESQUISA RESPOSTAS (sem OBS "PARCEIRO") + PESQUISA MAZARGAO pelo de-para
  (código de item → produto da lista pelo "cód item"); por produto: preço mais atual de cada fonte (data mais recente, menor preço do dia),
  setor = seção da lista FICA (ou divisão dos Produtos da rede), busca por código/EAN/descrição/preço, linha aberta mostra último preço
  por concorrente e todo o histórico; Excel com abas PRICING e HISTÓRICO. Aba PESQUISA MAZARGAO ganhou K–L (CÓD/DESCRIÇÃO MEU PRATA,
  `atualizarCodigosMazargao_`, refeitas a cada arquivo e na importação da planilha antiga).
- **Usuários externos** (26/11/2026, Login.gs): aba USUARIOS EXTERNOS da planilha central (A login, B hash, C nome, D ATIVO SIM/NÃO,
  G projetos liberados = IDs de implantação). Entra se D=SIM e G tem `idEsteProjeto_()` (constante `ID_IMPLANTACAO`, reserva = getUrl);
  mesmo login na LOGIN vale a LOGIN; externo nunca é ADM (só consulta); só LEITURA nas abas da central. LOGIN e externos em
  CacheService 5 min (`tabelaLogin_`/`tabelaExternos_`, `limparCacheLogin_` ao aplicar troca de senha). `conferirExternos()` no editor.
  Teste: scratchpad testar-login.js (22 casos).
- **Desempenho** (26/11/2026): `painelSegunda` (resumo + detalhe numa chamada, cada aba lida 1x; usado ao abrir e no ao vivo de 15 s);
  lock só quando a segunda precisa ser gravada; `gravarRespostas_` grava as linhas alteradas num bloco; link do pesquisador lê
  RESPOSTAS 1x; `listarDeParaParceiro` não relê o cadastro. Página: `chamar` tenta de novo (2x) só leituras com erro passageiro;
  `erroComTentar` põe "↻ Tentar de novo"; ao vivo só redesenha se mudou.
- **Layout padrão** (26/11/2026): menu recolhido 76px no computador (só ícones, abre por cima no hover), foto + "Olá" no alto do
  menu (#usuarioChip dentro de .brand), busca na barra de cima espelhando a busca da tela (`buscaDaTela`), cabeçalho com altura fixa
  (subtítulo 2 linhas, head-row 96px), `scrollbar-gutter:stable`; modo painel `?painel=1` (html.modo-painel: topbar/rodapé
  visibility:hidden mantendo espaço, sem menu; vence o via-portal). Logos dos concorrentes: colados na tela Parâmetros (quadro
  "Logos dos concorrentes", só ADM salva) e guardados na propriedade do script `LOGOS_CONC` (JSON nome → link; SEM aba na planilha,
  pedido do usuário); link do Drive vira lh3 (`linkDeImagem_`); reserva pasta Drive "LOGOS CONCORRENTES"; cache 2 min, limpo ao salvar.
- **Acesso**: todos da aba LOGIN entram (consulta e exporta); gravar/alterar só ADM = nível 0 (`admDoPasse_` no servidor,
  `html.so-leitura` + classe `so-adm` na tela). Link do pesquisador continua livre.
- De-para aceita **vários códigos Meu Prata por produto Mazargão** (sabores com o mesmo preço): uma linha por código, mesma CHAVE.
  Na página `r.cod` + `r.extras`; preço vai para todos (código de item é levado ao produto da segunda pelo "cód item" da lista FICA).
  Botão "Importar da planilha antiga" (`importarDeParaPlanilhaAntiga`, planilha `P_PLANILHA_ANTIGA_ID` "MARZAGAO - GRAVAR PREÇO
  CONCORRENTE", abas BASE CODIGOS/PREÇOS A/B/D e BASE PREÇOS A/C/J): só par com código nos PRODUTOS DA REDE e tamanho igual; Mazargão
  sem código (não "+Barato") = NÃO USAR; não sobrescreve o já confirmado. Teste em 13/11/2026: 547 produtos / 1.277 códigos, 65 não usar,
  97 códigos descartados por tamanho; no TXT de 10/11 os achados sozinhos foram de 144 para 638 de 999.
- **Produtos da rede** (tela Pesquisa de preços › Produtos da rede, aba `PRODUTOS DA REDE`: CÓD MEU PRATA, DESCRIÇÃO MEU PRATA, EAN,
  OUTROS EANS, DIVISÃO; metadados em `REDE_META`): sobe o cadastro do sistema (.xlsx 1ª aba, ex. "201118 loja 15.xlsx" ~35 mil
  produtos, ou EAN.txt) e substitui a aba. Usado no cruzamento do parceiro (menos CONTABIL/USO E CONSUMO; item cujo código é "cód item"
  da lista FICA não repete), na DESCRIÇÃO MEU PRATA do de-para e como reserva de EAN em `mapaEan_`.
- Teste local: `montar-html.js --simulado` + `sim-gas.js` (planilha simulada no localStorage) roda o `Pesquisa.gs` real no navegador.

## Validação (resultado atual)
Com os arquivos reais de out/2026 (189.767 linhas): lista 8.501 itens, total R$ 172.593.597,25 — **0 diferenças** com a planilha
(por Cód Ajustado); CL 04 5.458 itens — 0 diferenças; categoria — 0 diferenças. Diferenças conhecidas e aceitas:
1. VENDA ACUM entre itens com venda idêntica (o PQ desempata aleatoriamente; a curva não muda).
2. A planilha original só tinha CONTAR até a linha 6724; o app calcula todas as linhas → 165 itens passam de FICA para SAI
   (FICA total 2.389 vs 2.554 na planilha). O usuário foi avisado.
3. Lojas 13, 101, 102 não estão na aba LOJA → entram só na lista (a página mostra aviso).

## Comandos
```bash
npm install                      # clasp + playwright (npx playwright install chromium, se preciso)
python3 test/gerar-esperado.py   # 1x: gabarito a partir das planilhas originais em test/fixtures
npm test                         # motor x gabarito, Apps Script simulado (menu + doGet), página no Chromium
npx clasp login                  # 1x
cp .clasp.json.example .clasp.json   # e cole o scriptId (ou: npx clasp create --type standalone --rootDir src)
npm run push                     # envia src/ para o Apps Script
npm run deploy                   # nova versão implantada
```
Os arquivos reais ficam em `test/fixtures/` (fora do Git — ver `test/fixtures/LEIA-ME.md`).
**Sempre rode `npm test` depois de mexer em Motor.gs, Code.gs ou na página.** Mudança de regra que altere resultado precisa ser
explicada ao usuário com o número de itens afetados.

## ⚠ Armadilha do Apps Script real (quebrou a página em 26/11/2026)
Ao servir a página, o Apps Script **corta tudo depois de `//` numa linha de script**, inclusive dentro de texto (`'https://…'`,
`` `https://…` ``). Resultado: "SyntaxError: Failed to execute 'write' on 'Document'" e a tela parada em "Verificando seu acesso…".
Nunca escreva `//` dentro de texto em App.html/PesquisadorApp.html/Xlsx/Barras/Relatorio/Motor: monte com `'https:' + '/' + '/'`
(`HTTPS_` no App.html, `HTTP` no Xlsx.html). Conferir com `scratchpad/barras-duplas.js` antes de entregar. A simulação local NÃO pega isso.
App.html começa com uma "rede de segurança" (script separado) que mostra o erro e o formulário em vez de travar.

## Convenções
- `.gs`: evite `??`, `?.`, `||=` e `matchAll` (compatibilidade com o V8 do Apps Script); use `var`/funções no topo dos arquivos.
- Motor.gs não pode depender de nada do navegador nem do Apps Script (roda nos dois e no Node dos testes).
- Página: tokens de cor em `:root` com modo escuro; números com `tabular-nums`; textos curtos e diretos em pt-BR.
- Parâmetros editáveis: na página ficam no localStorage do navegador; no menu da planilha, nas abas CONFIG/LOJA/DEPARTAMENTO.

## Próximos passos
O usuário tem **mais ações para automatizar depois da curva ABC** (ainda não descritas). Pergunte quais são, entenda a planilha/
processo atual (peça os arquivos), replique no Motor (ou num novo arquivo `.gs` puro), valide contra o resultado do Excel e
adicione a etapa na página e no menu.
