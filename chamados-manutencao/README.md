# Chamados de Manutenção — Grupo Meu Prata

Sistema web (Google Apps Script + Google Planilhas) para abrir, programar, executar e fechar chamados de manutenção das lojas do Grupo Meu Prata.

## O que tem aqui

| Arquivo | O que faz |
|---|---|
| `Code.gs` | Estrutura da planilha, login, sessões, usuários, parâmetros, sincronizações, menu da planilha e a porta de entrada do site (`doGet`/`api`) |
| `Portal.gs` | Login pelo Portal Meu Prata (aba LOGIN), entrada direta (login único), usuários externos e a tela de hierarquia |
| `Chamados.gs` | Abertura, ciclo de vida, fotos, links para o celular, ordem de serviço (PDF), assinaturas, agenda |
| `Sla.gs` | Prazos (SLA), alertas, resumo diário e calendário |
| `Equipes.gs` | Equipes, agenda das equipes (sequência de lojas), ausências, horas de contrato |
| `Custos.gs` | Orçamentos, aprovação de custo e pagamentos a terceiros |
| `Preventivas.gs` | Equipamentos, QR Codes/etiquetas, checklists e preventivas |
| `Mapa.gs` | Mapa das lojas |
| `Seed.gs` | Dados iniciais (categorias, prazos, feriados…) |
| `Index.html` | O site inteiro (telas, estilos e scripts) |
| `appsscript.json` | Configuração do projeto Apps Script |
| `CLAUDE.md` | Documentação técnica detalhada (regras de negócio e decisões) |

## Como publicar

1. Copie cada arquivo para o projeto Apps Script ligado à planilha do sistema.
2. Na planilha, menu **⚙ Sistema de Chamados → 1. Instalar / atualizar estrutura**.
3. **Implantar → Gerenciar implantações → lápis → Nova versão**.

## Segurança

- Nenhuma senha, chave ou token está no código. A chave do login único (`SSO_CHAVE`) fica só nas **Propriedades do script**.
- Senhas são guardadas em hash; os dados reais ficam nas planilhas do Google, que não fazem parte deste repositório.
