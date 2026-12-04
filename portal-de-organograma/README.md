# Portal de Organograma — Grupo Meu Prata

Web app em Google Apps Script ligado à planilha **RH - ORGANOGRAMA**. Mostra o organograma de cada loja e do escritório, com férias, afastamentos, aniversariantes, experiência (45/90 dias), observações dos gerentes, uma visão geral das lojas e a impressão do organograma e da lista de experiência.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor: login (aba LOGIN e login único do Portal), usuários externos e níveis por projeto (planilha central de login, só leitura), leitura e gravação da BASE, férias/afastamentos, histórico, parâmetros |
| `Index.html` | Tela: organograma, menu, editor do quadro, janelas, impressão e o resumo para a tela inicial do Portal (`?painel=1`). Ícones em SVG, sem emoji |
| `appsscript.json` | Configuração do projeto (fuso, permissões, web app) |
| `VERSOES.md` | Lista das versões publicadas aqui |

## Antes de usar: onde colar os códigos

Este repositório é público, então os códigos reais estão trocados por `COLE_AQUI_...`. No `Codigo.gs`, no começo do arquivo:

| Constante | O que colar |
|---|---|
| `PLANILHA_LOGIN_ID` | código da planilha central de login (trecho do link entre `/d/` e `/edit`) |
| `ID_IMPLANTACAO` | código da implantação deste web app (trecho do link entre `/s/` e `/exec`) |
| `PASTA_FOTOS` | código da pasta de fotos no Drive (trecho do link depois de `/folders/`) |

## Configuração (não fica no código)

- **Propriedades do script:** `SSO_CHAVE` (a mesma do Portal de Links). Nunca colocar o valor no código nem neste repositório.
- A chave de sessão (`SESSAO_CHAVE`) é criada sozinha nas Propriedades do script.

## Publicar

Substituir os arquivos no editor do Apps Script › Implantar › Gerenciar implantações › Nova versão › Ctrl+F5 e conferir o rodapé do menu ("Versão dd/mm · …").

## Voltar para uma versão anterior

Cada versão tem uma marca `portal-de-organograma/vAAAA.MM.DD-N` (ver `VERSOES.md`). Voltar é sempre uma versão nova com os arquivos da marca antiga; a versão com problema continua guardada.

## Funções para rodar no editor

`listarExternos`, `listarNiveis`, `medirDesempenho`, `testarFotos`.
