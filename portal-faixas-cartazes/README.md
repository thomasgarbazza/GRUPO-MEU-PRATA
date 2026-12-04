# Portal Faixas & Cartazes (Apps Script)

As lojas pedem faixas e cartazes dos produtos do folheto; o Marketing confere, gera o arquivo do fornecedor e controla envio, notas e pagamentos.

Arquivos: `Codigo.gs` (servidor) e `Index.html` (tela). Histórico de versões: [VERSOES.md](VERSOES.md).

## Antes de colar: troque os `COLE_AQUI_…`
O repositório é público, então os IDs reais não ficam aqui. No topo e no meio do `Codigo.gs`, troque:

| No código | O que colar |
|---|---|
| `COLE_AQUI_ID_PLANILHA_LOGIN` | ID da planilha central de login (aba LOGIN) |
| `COLE_AQUI_ID_DA_IMPLANTACAO` | Trecho do link do app entre `/s/` e `/exec` (só informativo) |
| `COLE_AQUI_ID_PASTA_FOTOS` | ID da pasta de fotos do organograma |
| `COLE_AQUI_ID_PLANILHA_PLACAS` | ID da planilha do Gerador de Placas (BASE PLACAS PROMOCIONAIS) |
| `COLE_AQUI_ID_PLANILHA_NOVO_FOLHETO` | ID da planilha 01. NOVO FOLHETO DE PROMOÇÕES |

O ID é o trecho do link da planilha/pasta entre `/d/` (ou `/folders/`) e a próxima `/`.
A chave `SSO_CHAVE` fica só em **Configurações do projeto › Propriedades do script** (nunca no código).


## 1. Criar
1. Crie uma **planilha nova** no Google Drive (ex.: "Faixas e Cartazes - Portal"). Ela guarda os folhetos, os pedidos e as configurações.
2. Na planilha: **Extensões › Apps Script**.
3. Apague o conteúdo do `Código.gs` e cole o arquivo **Codigo.gs** inteiro.
4. Clique em **＋ › HTML**, dê o nome **Index** e cole o arquivo **Index.html** inteiro.
5. **Configurações do projeto** (engrenagem) › **Propriedades do script** › adicione `SSO_CHAVE` com **a mesma chave dos outros portais**.
6. No editor, escolha a função **prepararPlanilha** e clique em **Executar** (autorize). As abas são criadas com as lojas, os tamanhos e os valores já preenchidos.

## 2. Publicar
**Implantar › Nova implantação › App da Web**
- Executar como: **Eu**
- Quem pode acessar: **Qualquer pessoa**

Para atualizar depois: **Implantar › Gerenciar implantações › ✏️ › Nova versão** e, no navegador, **Ctrl+F5**. Confira o rodapé do menu: "Versão 04/12 · clube sem preço de venda".

## Usuários externos (Portal de Links)
- O portal lê (só lê) a aba **USUARIOS EXTERNOS** da planilha central de login e, enquanto ela não existir, a aba **USUARIOS PORTAL** dessa mesma planilha (onde o Portal de Links guarda os externos hoje). O mesmo login nas duas: vale a USUARIOS EXTERNOS.
- **Decisão de 26/11:** o externo entra se a coluna D for SIM e a senha da coluna B for hash. A coluna G (PROJETOS LIBERADOS) **não é exigida**: quem decide o que ele faz aqui é o ADM, na tela **Usuários do portal**.
- O externo entra como **Consulta** (só vê folhetos, produtos e o andamento dos pedidos, sem valores). O ADM pode mudar o papel em **Usuários do portal** (filtro "Externos") ou tirar o acesso (Sem acesso / desmarcar Ativo); nunca ADM.
- `PROJETO_ID_IMPLANTACAO` (topo do Codigo.gs) ficou só informativo.
- Se o mesmo login estiver na LOGIN e nos externos, vale o da LOGIN. Desativar no Portal de Links passa a valer em até 5 minutos.
- No editor: rode **conferirExternos** para ver quem entra e por quê.

## Ligação com o NOVO FOLHETO DE PROMOÇÕES
O portal abre a planilha **01. NOVO FOLHETO DE PROMOÇÕES** pelo ID (`PLANILHA_NOVO_FOLHETO_ID` no Codigo.gs; a conta que publica o portal precisa ter acesso a ela) e lê as abas **ACOES** e **PROMOCOES** (só leitura, nada é alterado nelas). Em **Folhetos › 📥 Puxar do NOVO FOLHETO** escolha a ação: nome, período, lojas e produtos (descrição do encarte, preço clube, preço promo/venda da bandeira) vêm prontos. Cada família (mesmo GRUPO_FOLHETO ou, sem grupo, mesma descrição do encarte) vira **1 linha**. A aba FOLHETOS ganhou as colunas **AÇÃO NOVO FOLHETO** (K) e **EXCLUÍDOS DA AÇÃO** (L, produtos que você tirou e que o "Atualizar" não traz de volta), criadas sozinhas.

## 3. Antes de liberar para as lojas
- Entre como ADM (nível 0 na aba LOGIN) › **Usuários do portal** › inclua as pessoas do **Marketing**.
- Confira em **Lojas, tamanhos e valores**: valor do cartaz 00/01 da Rede Fruti (deixei R$ 5,00, igual ao cartaz comum) e o tamanho padrão de faixa de cada loja (tirado do histórico da planilha CONTROLE FAIXA E CARTAZES).
- Cole o **cadastro de produtos** (código interno + descrição) para a loja ver o exemplo ao incluir produto fora do folheto.

## Abas criadas na planilha
FOLHETOS · PRODUTOS DO FOLHETO · CADASTRO PRODUTOS · LOJAS · TAMANHOS FAIXA (com ATIVO) · CONFIGURAÇÕES · USUARIOS PORTAL · PEDIDOS · PEDIDOS ITENS · CONTROLE ENTREGA · FINANCEIRO PEDIDOS (envio de faixas e de cartazes de cada pedido + exceções da loja) · NOTAS MENSAIS (uma nota por mês para faixas e outra para cartazes) · VALORES AVULSOS (lançamentos fora dos pedidos) · PEDIDOS RH e TEXTOS FAIXA RH (faixas do RH) · MENU PORTAL (menu editado pelo ADM) · HISTORICO DE ACESSO

Tudo isso pode ser mantido pelo portal (menu **Gestão** e **Usuários do portal**); não precisa editar a planilha à mão.

## Modelo para importar produtos
Colunas da planilha para importar (o portal oferece o modelo para baixar):

| COD INTERNO | DESCRICAO | PRECO MEU CLUBE | PRECO VENDA |
|---|---|---|---|
| 12345 | ARROZ BRANCO VASCONCELOS 5kg | 25,90 | |
| 67890 | ACÉM BOVINO kg | | 38,99 |

- A **ordem (01, 02…) é criada sozinha** na ordem das linhas.
- Preencha Meu Clube, Venda ou os dois. Código interno é opcional.
- Também dá para colar direto da aba "Base" atual (ORDEM | nome do folheto | PREÇO M.CLUBE | PREÇO VENDA): a coluna ORDEM é ignorada.
