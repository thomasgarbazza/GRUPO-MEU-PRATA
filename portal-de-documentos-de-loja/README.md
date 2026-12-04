# Portal de Documentos de Loja — Gestão de Alvarás e Licenças

Web app em **Google Apps Script** (padrão Portal Grupo Meu Prata) para consultar e atualizar a planilha
de legalização das lojas: alvarás de funcionamento, alvarás sanitários e AVCB.

## O que faz
- **Painel**: quantas licenças estão vigentes, para pedir renovação, em andamento, vencidas e pendentes,
  com as listas "Precisa de atenção" e "Próximos vencimentos".
- **Licenças**: tabela com busca, filtros (status, loja, tipo) e ordenação; clicar abre a ficha para alterar.
- **Por loja**: um cartão por unidade, com a cor da pior situação.
- **Incluir, alterar e excluir** licenças direto na aba `LEGALIZAÇÃO`. Colunas com fórmula (alerta, término,
  status, análise) nunca são sobrescritas. Toda alteração fica na aba `HISTORICO DE ALTERACOES`.
- **Modo painel** (`?painel=1`): só o resumo, para uma caixa da tela inicial do Portal de Links.
- **Dentro do Portal** (numa aba do Portal de Links): a barra de cima e o rodapé deste site somem e a busca desce
  para o cabeçalho. Liga sozinho (o site percebe as molduras do Portal) ou com `?portal=1` no link.
- **Documentos das licenças**: coluna "Documentos" ao lado do Status. Cada arquivo vira um ícone (PDF, DOC, PLAN…) que abre
  o arquivo na tela, no leitor do Google Drive; o "+" ao lado inclui outro documento (para quem tem permissão). Fica na aba `DOCUMENTOS LICENCAS`.
- **Usuários e acessos** (só ADM): para cada pessoa, o que ela faz (Só consulta / Consulta + anexa documentos /
  Altera licenças e anexa documentos / Sem acesso / Padrão pelo nível) e quais lojas vê. Fica na aba `ACESSOS ALVARAS`.
- Visual no padrão: barra de cima azul-marinho, menu recolhido com ícones, **ícones SVG e nenhum emoji na tela**.

## Acesso
- Login lido (só leitura) da aba `LOGIN` da planilha central do Portal, com login único (SSO) entre os portais.
- Usuários externos lidos da aba `USUARIOS EXTERNOS` (entram só consultando, quando o projeto está liberado para eles).
- Regra padrão: altera quem tem nível até `NIVEL_MAXIMO_PARA_EDITAR` (hoje: 0 e 1); usuário de loja (`LOJA1…`) vê só a própria loja.
- ADM (nível 0) faz tudo e muda o acesso de cada pessoa na tela **Usuários e acessos**; o que estiver lá vale por cima da regra padrão.

## Onde colar os IDs (o repositório é público: os IDs reais não ficam aqui)
No topo do `Codigo.gs`, troque cada `COLE_AQUI_...`:

| Constante | O que colar |
|---|---|
| `ID_PLANILHA` | ID da planilha de alvarás (o trecho do link entre `/d/` e `/edit`) |
| `ID_PLANILHA_LOGIN` | ID da planilha central de login do Portal |
| `ID_IMPLANTACAO` | ID da implantação deste projeto (o trecho do link do app entre `/s/` e `/exec`) |
| `PASTA_FOTOS_ORGANOGRAMA` | ID da pasta de fotos do organograma (o trecho do link entre `/folders/` e o fim) |

## Arquivos
| Arquivo | O que é |
|---|---|
| `Codigo.gs` | servidor (Apps Script) |
| `Index.html` | a página (HTML + CSS + JavaScript) |
| `appsscript.json` | manifesto: fuso horário, permissões e publicação como app da Web |
| `VERSOES.md` | histórico das versões (cada uma com sua marca no Git) |

## Como publicar
1. Na planilha de alvarás: **Extensões › Apps Script**; cole `Codigo.gs` (com os IDs) e crie o arquivo HTML `Index` com o `Index.html`.
2. **Configurações do projeto › Propriedades do script**: crie `SSO_CHAVE` com a mesma chave do Portal
   (o valor da chave **não** fica no código nem neste repositório).
3. Rode `configurarPortalAlvaras` uma vez no editor (autoriza e confere as planilhas); depois `listarExternos`.
4. **Implantar › Gerenciar implantações › Nova versão** e Ctrl+F5; confira o rótulo "Versão dd/mm · …" no rodapé do menu.
