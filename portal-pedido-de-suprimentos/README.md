# Portal Pedido de Suprimentos

Web app em Google Apps Script do Grupo Meu Prata para o pedido semanal de suprimentos (limpeza e embalagens) das lojas.

## O que faz

- **Loja:** digita o pedido por fornecedor informando o estoque, com sugestão de quantidade pelo consumo; o rascunho é salvo sozinho; confirma o recebimento.
- **Compras (ADM e EDITOR):** acompanha os pedidos da semana por loja, valida pedidos atrasados (chamados), consolida por fornecedor, gera o PDF e envia ao fornecedor, edita produtos e valores.
- **Ciclo de pedido:** de quarta a sábado as lojas pedem; domingo a terça é atraso e precisa de validação. O ciclo leva a data do sábado.
- **Rotinas automáticas:** backup diário da planilha, arquivo dos pedidos antigos, lembretes por e-mail e finalização (ATENDIDO) dos pedidos com prazo de entrega vencido.
- **Acesso:** login único (SSO) com os outros portais; perfis LOJA, LEITOR, EDITOR e ADM; usuários externos entram só como LEITOR.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor (Apps Script): login, pedidos, envio ao fornecedor, rotinas. |
| `Index.html` | Tela do sistema (no formato padrão dos portais). Aberto fora do Apps Script, roda em modo demonstração. |
| `envio-suprimentos/Codigo.gs` e `Envio.html` | App auxiliar "Envio Suprimentos": o e-mail ao fornecedor sai da conta de quem acessa (o responsável do setor). |

## Para funcionar

- Propriedade do script `SSO_CHAVE` (a mesma dos outros portais). **Ela não fica no código.**
- No `Codigo.gs`: os IDs da planilha de dados e da planilha central de login (`CONFIG`) e a constante `LINK_DESTE_PROJETO` (link publicado, para os usuários externos).
- No app de envio: a constante `URL_SISTEMA` com o link publicado deste portal.
- O arquivo `appsscript.json` (manifesto) não está aqui: vale o do projeto no editor do Apps Script.

## Publicar uma versão nova

1. Substituir os arquivos no editor do Apps Script.
2. Implantar › Gerenciar implantações › Nova versão.
3. Ctrl+F5 e conferir a versão no rodapé do menu.
