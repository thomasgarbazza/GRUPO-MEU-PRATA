# Portal de Perdas

Web app em **Google Apps Script** que mostra as perdas das lojas do Grupo Meu Prata, lidas da planilha
BASE PERDAS: visão geral, lojas (com a venda para comparar e o % de perda sobre a venda), produtos,
as divisões Mercearia, FLV, Açougue e Padaria, e os valores para conferir. A diretoria ajusta os
parâmetros dos valores para conferir na própria tela.

Diferente dos outros projetos deste repositório, **não é uma página que abre sozinha no navegador**:
os três arquivos vão para dentro de um projeto do Apps Script.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor: login (padrão e usuários externos), leitura da base de perdas e da venda, cache e parâmetros |
| `Importacao.gs` | Importação do relatório de perdas que chega por e-mail (anexo Excel) para a aba PERDAS |
| `Index.html` | A tela do portal (HTML, CSS e JavaScript) |

## Como instalar

1. Crie um projeto do Apps Script e os arquivos `Codigo.gs`, `Importacao.gs` e `Index.html` com o conteúdo destes.
2. No topo do `Codigo.gs`, troque os textos `COLE_AQUI_...` pelos IDs reais
   (ficam de fora deste repositório porque ele é público):
   - `ID_PLANILHA`: planilha BASE PERDAS (aba PERDAS);
   - `ID_PLANILHA_LOGIN`: planilha central de login (abas LOGIN e USUARIOS EXTERNOS; só é lida);
   - `PASTA_FOTOS_ORGANOGRAMA`: pasta do Drive com as fotos das pessoas;
   - `ID_PLANILHA_VENDAS`: planilha "05. VENDAS POR DIA DA SEMANA" (abas 2025 e BASE DE VENDA);
   - `ID_IMPLANTACAO`: o trecho do link publicado entre `/s/` e `/exec` (preencha depois da 1ª implantação).
3. Em **Serviços**, ative o serviço avançado **Drive API** (usado pela importação).
4. Em **Configurações do projeto › Propriedades do script**, crie `SSO_CHAVE` com a mesma chave dos outros
   portais (login único). **Nunca coloque essa chave no código nem neste repositório.**
5. **Implantar › Nova implantação › App da Web**, executando como **Eu** e com acesso para **Qualquer pessoa**.
   Para atualizar: **Gerenciar implantações › Nova versão** e confira no rodapé do menu a "Versão dd/mm".
6. Crie os acionadores: `importarRelatorioDePerdas` (baseado no tempo, a cada 15 minutos ou mais) e
   rode `criarGatilhoCache` uma vez no editor.

## Funções para rodar no editor

- `conferirInstalacao`: confere a chave do login único, a aba LOGIN, o ID deste painel e a leitura da base.
- `conferirExternos`: lista os usuários externos e diz se cada um entra neste painel e por quê.
- `medirCarregamento`: mostra quanto tempo cada parte da abertura do painel leva.
- `diagnosticarBase`: conta os valores fora do normal na aba PERDAS e as divisões encontradas.
- `conferirVendas`: confere a leitura da planilha de vendas.
- `criarGatilhoCache` / `aquecerCache`: deixam a base pronta no cache e numa cópia permanente.
- `reconstruirBase` e `ativarBaseNova`: refazem a base a partir de todos os e-mails, sem apagar a antiga.

## Acesso

- Usuários padrão vêm da aba LOGIN (nível até 1 = diretoria, que edita os parâmetros; os demais só consultam).
- Usuários externos vêm da aba USUARIOS EXTERNOS: entram só para consulta, se estiverem ativos e com o ID
  deste painel liberado.
- Toda chamada confere o passe do login único no servidor; quem perde o acesso sai em até 5 minutos.

## Modos de abertura

- `?painel=1`: dentro de uma caixa da tela inicial do Portal de Links (barra de cima e rodapé invisíveis, sem menu).
- `?embutido=1` (ou aberto numa aba do Portal): sem barra de cima e rodapé, com busca e "Atualizar dados" no cabeçalho.
