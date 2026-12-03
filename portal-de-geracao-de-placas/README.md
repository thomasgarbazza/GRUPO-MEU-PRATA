# Portal de Geração de Placas — Grupo Meu Prata

Portal (Google Apps Script + planilha) para cadastrar ofertas e gerar as placas promocionais (A4, A5 e A6) das lojas.

## O que tem aqui

| Pasta / arquivo | O que é |
|---|---|
| `apps-script/` | Código do projeto do Apps Script (arquivos `.gs` e a tela `Index.html`). |
| `teste/` | Simulador para testar a tela sem o Google: `node teste/montar-teste.js` gera `teste/teste.html` e `node teste/servidor.js` abre em `http://localhost:8766/teste/teste.html` (login de teste: `thiago` / `1234`). |
| `COMO INSTALAR.md` | Passo a passo de instalação e de uso de cada recurso. |

## Principais recursos

- Cadastro de ofertas pelo portal (uma a uma, colando várias, importando planilha).
- Importação da base de folhetos: Folheto (ACOES/PROMOCOES), Mercafácil e Scanntech (por fornecedor e por cluster), avisando o que já foi importado e oferecendo substituir.
- Gerar placas com ajuste de nome, peso/litragem na última linha, preço, observação (faixa amarela), limite por cliente e preços DE/POR direto na placa.
- Placa avulsa, controle de placas impressas por loja e tela de conferência das ofertas (com destaque para o mesmo produto em mais de uma placa no mesmo período).
- Login único com o Portal (SSO) e permissões por usuário.

## Antes de publicar

Os IDs das planilhas foram trocados por textos de exemplo. Preencha antes de publicar:

- `apps-script/Config.gs` → `PLANILHA_LOGIN_ID` (planilha de LOGIN do Portal) e `PLANILHA_ANTIGA_ID` (só para a migração).
- `apps-script/Folhetos.gs` → `FOLHETOS_ID` (base "01. NOVO FOLHETO DE PROMOÇÕES").
- Em **Configurações do projeto → Propriedades do script**, crie `SSO_CHAVE` com a mesma chave do Portal (nunca coloque a chave no código).

Publicação: **Implantar → Gerenciar implantações → ✏️ → Nova versão** (assim o endereço do portal não muda).
