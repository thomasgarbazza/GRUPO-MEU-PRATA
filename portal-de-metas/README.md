# Portal de Metas — Grupo Meu Prata

Web app em Google Apps Script para montar a meta mensal das lojas, em 4 etapas:

1. **Lançar meta do mês** — diretoria, compradores e ADM registram a meta de cada loja (externos e o link da loja só como referência).
2. **Meta oficial** — o ADM compara os lançamentos e fecha o valor oficial de cada loja.
3. **Sugestão por seção** — o comercial divide a oficial entre as seções (referência: mês anterior × crescimento do ano anterior, em milhar), com rascunho automático.
4. **Diarizar metas** — o gerente da loja divide cada seção pelos dias (datas especiais, feriados e loja fechada), com rascunho automático e META GERAL DIARIZADA.

Tem também Acompanhamento (com exportação para o Portal de Vendas), Resumo, Links temporários, Cadastros e o link "Meta da loja" para o celular.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor: login (aba LOGIN e login único do Portal), perfis, usuários externos (só leitura), leitura e gravação das metas, vendas, projeção e rascunhos |
| `Index.html` | Tela: menu, as 4 etapas, acompanhamento, resumo, cadastros e o modo painel (`?painel=1`) |
| `appsscript.json` | Configuração do projeto (fuso, permissões, web app) |

## Configuração (não fica no código)

- **Propriedades do script:** `SSO_CHAVE` (a mesma do Portal de Links). Nunca colocar o valor no código nem neste repositório.
- `ID_IMPLANTACAO_PORTAL` no `Codigo.gs`: preencher com o trecho do endereço da implantação.

## Publicar

Substituir os arquivos no editor do Apps Script › Implantar › Gerenciar implantações › Nova versão › Ctrl+F5 e conferir o rodapé do menu ("Versão dd/mm · …").
