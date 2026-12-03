# Portal Grupo Meu Prata

Portal interno do Grupo Meu Prata: um web app em Google Apps Script ligado a uma planilha Google.
Reúne os links de cada setor, abre planilhas e outros portais em abas dentro dele e controla quem vê o quê.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor (Apps Script): login, login único entre portais, leitura da planilha, perfis de acesso, favoritos, chamados. |
| `Index.html` | Tela do portal (HTML, CSS e JavaScript em um arquivo só). |
| `modo-painel-para-outros-portais.html` | Trecho para colar em outros portais, para abrirem sem cabeçalho e rodapé dentro das caixas da tela inicial (`?painel=1`). |

## Como publicar

1. Na planilha do portal, abra **Extensões › Apps Script**.
2. Cole o conteúdo de `Codigo.gs` no arquivo `Código.gs` e o de `Index.html` no arquivo `Index.html`.
3. **Implantar › Gerenciar implantações › Nova versão › Implantar**.

## O que NÃO está neste repositório

- A chave do login único (`SSO_CHAVE`) e o ID da planilha central de login (`PLANILHA_LOGIN_ID`): ficam só nas **Propriedades do script**.
- O ID da pasta de fotos do organograma: no `Codigo.gs` daqui a constante `PASTA_FOTOS_ORGANOGRAMA` está com um texto de exemplo; no projeto de verdade ela tem o ID da pasta. O mesmo vale para `ICONE_ID_DRIVE` (ícone da aba do navegador).
- As planilhas e os dados (usuários, senhas, links, organograma).
- Nomes de pessoas: os exemplos dos comentários usam nomes fictícios.
