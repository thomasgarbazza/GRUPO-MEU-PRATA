# Portal Controle de Promotores — Grupo Meu Prata

Web app em Google Apps Script para o registro de entrada e saída de promotores nas lojas,
com painel da loja e do administrador.

Versão do código: 26/11 · usuários externos e passe de sessão.

## Arquivos

| Arquivo aqui | Nome no editor do Apps Script |
|---|---|
| `Codigo.gs` | Código (`.gs`) |
| `Index.html` | arquivo HTML chamado `Index` |

## ATENÇÃO: valores removidos desta cópia

Esta cópia é pública, por isso alguns valores foram retirados. **Não cole estes arquivos por cima
do projeto publicado sem preencher os valores abaixo**, senão partes do sistema param.

| Onde | O que preencher |
|---|---|
| `Codigo.gs` → `ID_PROJETO` | trecho do link do web app entre `/s/` e `/exec` |
| `Codigo.gs` → `PLANILHA_CENTRAL_ID` | ID da planilha central de login |
| `Codigo.gs` → `REMETENTE_ALIAS_EMAIL` | e-mail remetente (opcional) |
| `Index.html` → link do Termo de Aceite (`ID_DO_TERMO_DE_ACEITE`) | ID do documento no Drive |

A chave `SSO_CHAVE` fica somente nas Propriedades do script e nunca vai para o repositório.

## Abas da planilha usadas

`LOGIN`, `DADOS`, `BASE PROMOTORES`, `BASE REGISTRO`, `HISTORICO DE ACESSO`, `CONFIG PRESENCA`,
`OBSERVACOES LOJA`, `AUDITORIA ADM` e, na planilha central, `USUARIOS EXTERNOS` (somente leitura).
Nenhum dado dessas abas está neste repositório.

## Publicação

1. Copiar os arquivos para o editor do Apps Script, preenchendo os valores acima.
2. No editor, executar `listarExternosDesteProjeto` uma vez e autorizar o acesso.
3. Implantar › Gerenciar implantações › Nova versão (não criar uma implantação nova).
