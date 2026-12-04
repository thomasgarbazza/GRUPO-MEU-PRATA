# Portal Plano de Ação 5W2H

Portal de acompanhamento do plano de ação (matriz 5W2H) das lojas do Grupo Meu Prata, feito em Google Apps Script e ligado à planilha do plano.

## O que faz

- **Resumo** com os números do plano (conclusão, em andamento, atrasadas, críticas) e gráficos de evolução.
- **Ações**: lista completa com busca e filtros; quem pode editar altera pelo site (uma ação ou várias de uma vez), cria ação nova em 3 passos e exclui.
- **Por loja**, **Relatórios** (andamento, o que mudou no período, loja × processo, pendências) e **Histórico** de alterações.
- **Permissões**: a Diretoria libera outros usuários para editar.
- "Copiar resumo" (texto pronto para WhatsApp/e-mail), impressão/PDF e exportação para Excel.
- Funciona no computador e no celular.

## Acesso

- Login pela aba **LOGIN** (hierarquia na coluna C): **DIRETORIA** e **ADM** veem e editam; quem a Diretoria liberar (aba `EDITORES 5W2H`) também edita; os demais só consultam (login de loja já abre filtrado na loja dele); **SEM ACESSO** não entra.
- **Usuários externos** (aba `USUARIOS EXTERNOS` da planilha central de login): entram só para consulta, se estiverem ativos e liberados para este projeto. Este portal só lê essa aba.
- Login único: aberto pelo Portal Grupo Meu Prata, entra sem pedir senha de novo.
- **Dentro do Portal** (numa aba do Portal Grupo Meu Prata, ou com `?portal=1` no endereço): a barra de cima, o rodapé e a foto do menu somem, porque o Portal já mostra; a busca desce para o cabeçalho da página.
- **Modo painel** (`?painel=1`): só o conteúdo, para caber numa caixa da tela inicial do Portal.

## Onde colar os IDs (o repositório é público, por isso os IDs de verdade não ficam aqui)

Tudo no arquivo `Codigo.gs`:

| Constante | O que colar |
|---|---|
| `PLANILHA_LOGIN_ID` | ID da planilha central de login (onde fica a aba `USUARIOS EXTERNOS`) |
| `LINK_DESTE_PROJETO` | Link publicado deste projeto (o que termina em `/exec`) |
| `PASTA_FOTOS_ORGANOGRAMA` | ID da pasta do Drive com as fotos do organograma |
| `EDITORES_INICIAIS` | Login de quem já começa liberado para editar (pode deixar a lista vazia: `[]`) |

As chaves `CHAVE_SESSAO_5W2H` e `SSO_CHAVE` ficam só nas Propriedades do script, nunca no código.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `Codigo.gs` | Servidor: login, permissões, leitura e gravação na planilha, relatórios |
| `Index.html` | A página do portal (telas, estilo e funcionamento) |
| `appsscript.json` | Configuração do projeto (fuso horário e permissões) |
| `VERSOES.md` | Lista das versões entregues |

## Como publicar

1. Na planilha do plano: **Extensões › Apps Script**.
2. Cole o conteúdo de `Codigo.gs` e de `Index.html` nos arquivos de mesmo nome (e os IDs da tabela acima).
3. **Implantar › Gerenciar implantações › lápis › Versão: Nova versão › Implantar**.
4. Abra o portal e confira no rodapé do menu o texto "Versão dd/mm · …".
