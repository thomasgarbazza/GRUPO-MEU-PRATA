# Portal de Organograma — Grupo Meu Prata

Web app em Google Apps Script ligado à planilha **RH - ORGANOGRAMA**. Mostra o organograma de cada loja e do escritório, com férias, afastamentos, aniversariantes, experiência (45/90 dias), observações dos gerentes e uma visão geral das lojas.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor: login (aba LOGIN e login único do Portal), usuários externos e níveis por projeto (planilha central de login, só leitura), leitura e gravação da BASE, férias/afastamentos, histórico, parâmetros |
| `Index.html` | Tela: organograma, menu, editor do quadro, janelas, impressão e o resumo para a tela inicial do Portal (`?painel=1`) |
| `appsscript.json` | Configuração do projeto (fuso, permissões, web app) |

## Configuração (não fica no código)

- **Propriedades do script:** `SSO_CHAVE` (a mesma do Portal de Links). Nunca colocar o valor no código nem neste repositório.
- A chave de sessão (`SESSAO_CHAVE`) é criada sozinha nas Propriedades do script.

## Publicar

Substituir os arquivos no editor do Apps Script › Implantar › Gerenciar implantações › Nova versão › Ctrl+F5 e conferir o rodapé do menu ("Versão dd/mm · …").

## Funções para rodar no editor

`listarExternos`, `listarNiveis`, `medirDesempenho`, `testarFotos`.
