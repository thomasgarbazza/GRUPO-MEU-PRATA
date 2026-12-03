# Portal de Vendas (Dashboard de Vendas e Margens)

Web app em Google Apps Script, ligado a uma planilha do Google Sheets. Diferente dos outros projetos deste repositório, **não abre direto no navegador**: precisa ser instalado no Apps Script.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `Code.gs` | Servidor: login, permissões e leitura dos dados |
| `Index.html` | Telas do dashboard |
| `ImportarBase.gs` | Importa o relatório de vendas recebido por e-mail |
| `VendaHoje.gs` | Venda do dia, atualizada ao longo das horas |
| `TicketMedio.gs` | Clientes e ticket médio |
| `VendaPorDia.gs` | Análise por dia e hora |
| `CarregaMetasCompleto.gs` | Preenche a meta diária |
| `CarregaMetasTotal.gs` | Preenche a meta total do mês |
| `OnOpen.gs` | Menu de automações na planilha |
| `Medicao.gs` | Mede o tempo das leituras (uso temporário) |

## O que foi retirado desta cópia

Antes de usar, preencha no `Code.gs`:

- `ID_IMPLANTACAO`: ID da implantação do próprio web app;
- `PLANILHA_PORTAL_ID`: ID da planilha central de usuários;
- `DONOS_CONFIG`: e-mail de quem pode configurar o painel.

A chave `SSO_CHAVE` fica somente nas Propriedades do script e nunca deve ser colocada no código.

Os nomes de pessoas nos dados de demonstração são genéricos. Nenhuma planilha ou dado de venda faz parte deste repositório.

**Atenção:** não copie esta versão por cima do projeto em produção sem antes preencher os itens acima.

## Botão "Atualizar tudo" (administrador)

Busca os relatórios no e-mail, recalcula a meta diária e a meta total, atualiza a venda de hoje e o ticket médio e renova os dados das telas de todos. O servidor confere pelo passe se quem pediu é administrador.
