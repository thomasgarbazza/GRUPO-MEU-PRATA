# Portal de Despesas — Grupo Meu Prata

Web app em Google Apps Script para as lojas lançarem notas, cupons, boletos e recibos de despesa, com foto do comprovante, e para o contábil conferir e programar os pagamentos.

- **Lançar nota** em 2 etapas: primeiro a foto (até 5 por nota, ou "não tenho comprovante" com justificativa obrigatória), depois a conferência dos dados que o portal leu.
- **Leitura automática gratuita:** o OCR do Google Drive lê a foto e o portal interpreta o texto. Preenche valor (sempre o total da nota), data, fornecedor, CNPJ, número, chave de acesso, vencimento, forma de pagamento, categoria, o resumo "O que é" e os produtos linha a linha.
  - Formatos testados: cupom NFC-e em colunas, cupom "código nome qtd x preço", DANFE de NF-e e boleto pela linha digitável.
- **QR code da NFC-e**, lido no próprio aparelho com o leitor do navegador ou o jsQR: dá CNPJ, número e chave exatos, e o botão "Ver na SEFAZ". Na SEFAZ-MG a página tem verificação "sou humano", então os produtos vêm da foto.
- **CNPJ das lojas:** o portal confere se a nota foi emitida para a loja escolhida. Se foi para outra, mostra um aviso com o botão "Trocar".
- **Notas, Análise e Resumo por responsável.** As caixas do topo filtram, e há gráfico por mês e pagamentos programados.
- **Conferência (contábil):** situação, observação, prazo ou data programada, A PAGAR / PAGO. A foto abre com zoom (roda do mouse, pinça, girar, tela cheia).
- **Recusa volta para correção:** ao recusar, o contábil escreve o motivo, que é obrigatório. A nota aparece como pendência para quem lançou, com o motivo e o botão "Corrigir". Essa pessoa pode corrigir ou excluir a nota mesmo sem "Pode editar". Ao reenviar, a nota volta a ficar pendente com a marca "Corrigida". Cada recusa e cada reenvio ficam na coluna "HISTÓRICO DE RECUSAS".
- **Acesso todo pelo ADM:** por pessoa, define as lojas, o que vê, as abas, se pode editar e se confere notas. Também há parâmetros de campos obrigatórios e cadastro de categorias e lojas, com CNPJ.
- Dentro do Portal Grupo Meu Prata o portal abre em modo aba, sem rodapé nem dados repetidos. O login é único (SSO).

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor: login (aba LOGIN e login único), acessos, gravação das notas, fotos no Drive, OCR e interpretação do texto (`interpretarTextoNota_`), conferência e pagamentos |
| `Index.html` | Tela: lançamento, notas, análise, resumo, conferência, acessos, categorias e lojas, parâmetros |
| `appsscript.json` | Configuração do projeto: fuso, permissões e o serviço avançado **Drive API v3** (identificador `Drive`) |

## Configuração (não fica no código)

- **Propriedades do script:** `SSO_CHAVE`, a mesma dos outros portais. Nunca colocar o valor no código nem neste repositório.
- **Serviço avançado:** Drive API (v3), usado no OCR.
- `ID_IMPLANTACAO` no `Codigo.gs`: o trecho do endereço da implantação.
- Depois de colar uma versão nova, rodar uma vez no editor:
  - `prepararPortal`, que cria as abas e pede as autorizações;
  - `preencherCnpjsDasNotas`, só para preencher o destinatário das notas antigas.

## Publicar

No editor do Apps Script, substituir os arquivos e ir em Implantar › Gerenciar implantações › Nova versão. Depois recarregar com Ctrl+F5 e conferir o rodapé do menu ("Versão dd/mm · …").
