# Portal de Acordos Comerciais

Web app em **Google Apps Script** do Grupo Meu Prata para acompanhar os acordos comerciais com fornecedores, no padrão visual dos portais do grupo (azul-marinho, Inter + Lora).

## Telas

| Aba | O que mostra |
|---|---|
| 📋 Acordos | Lista dos acordos com filtros (loja, fornecedor, datas, forma de pagamento, ano, mês, situação), ordenação por coluna, impressão, Excel e PDF por fornecedor |
| 📊 Resumo | Situação da carteira, prazos do saldo (vencidos e a vencer) e totais por fornecedor, loja, forma de pagamento, ano e mês |
| 📈 Gráficos | Recebido × saldo por mês e por ano, prazos do saldo, maiores fornecedores, lojas e formas de pagamento |
| 📁 Documentos | Pastas e arquivos do Drive no estilo Explorador do Windows (árvore, endereço, ← → ↑, detalhes/ícones), com visualização, impressão e download pelo portal |
| 👥 Acessos | Só administradores: quem pode VER, GERENCIAR ou ser ADMIN dos documentos |

## Arquivos

| Arquivo | Para quê |
|---|---|
| `Codigo.gs` | Servidor (Apps Script): login, login único (SSO), leitura e cache dos acordos, indicadores, exportações, documentos e acessos |
| `index.html` | Tela do portal (HTML, CSS e JavaScript) |

O projeto original tem também um arquivo `importaremail.gs` (importação automática diária), que **não está aqui**.

## Antes de usar

Por segurança, os IDs reais foram trocados por marcadores. No `Codigo.gs`, preencha:

| Marcador | O que colocar |
|---|---|
| `COLE_AQUI_O_ID_DA_IMPLANTACAO` | Trecho do link publicado do web app entre `/s/` e `/exec` |
| `COLE_AQUI_O_ID_DA_PLANILHA_DE_ACORDOS` | ID da planilha com a aba `Folha1` dos acordos |
| `COLE_AQUI_O_ID_DA_PLANILHA_DE_LOGIN` | ID da planilha central de login (aba `LOGIN` e, se houver, `USUARIOS EXTERNOS`) |
| `COLE_AQUI_O_ID_DA_PASTA_DE_DOCUMENTOS` | ID da pasta do Drive mostrada na aba Documentos |
| `COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS` | ID da pasta com as fotos das pessoas |

A chave do login único **não fica no código**: ela é lida da propriedade de script `SSO_CHAVE` (Configurações do projeto › Propriedades do script).

## Como publicar

1. No editor do Apps Script, crie os arquivos `Código.gs` e `index.html` com o conteúdo desta pasta.
2. Preencha os marcadores acima e configure a propriedade `SSO_CHAVE`.
3. Rode uma vez no editor: `conferirAbaLogin`, `conferirColunas`, `conferirDocumentos` e `conferirExternos`.
4. Opcional, recomendado: rode `instalarAquecimento` para manter o cache dos acordos sempre pronto.
5. Implantar › Nova implantação (ou Gerenciar implantações › Nova versão) como **App da Web**.

## Usuários externos

Além da aba `LOGIN`, o portal reconhece os usuários externos criados no Portal de Links (aba `USUARIOS EXTERNOS` da planilha central). Eles entram só para consulta (Acordos, Resumo e Gráficos), nunca veem Documentos e nunca são administradores. O projeto só lê essa aba.
