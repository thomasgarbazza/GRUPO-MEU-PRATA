# Acompanhamento de Reembolsos — Grupo Meu Prata

Portal web (Google Apps Script + Google Planilhas) que mostra os reembolsos da planilha **03. REVALORIZAÇÃO**. Cada aba da planilha vira uma aba do portal, e **cada loja vê só as próprias informações**: o filtro é feito no servidor, então os dados das outras lojas nem chegam ao navegador.

## O que tem aqui

| Arquivo | O que faz |
| --- | --- |
| `Codigo.gs` | Porta de entrada (`doGet`), login (aba LOGIN da planilha central, senha em hash, login único entre portais, "manter conectado"), leitura das abas já filtradas por loja e por mês/ano, resumo da tela inicial e memória rápida dos resultados |
| `Index.html` | A tela inteira no padrão visual Meu Prata: entrada com "Verificando seu acesso…", tela inicial com o resumo e o quadro por loja (escritório), abas Revalorização, Scanntech e Acordos Comerciais, filtros e busca |
| `appsscript.json` | Fuso horário, permissões e configuração do app da web |

## Quem vê o quê

- **Loja** (login LOJAnn / GERENTELOJAnn ou nome terminado em "- LJnn"): só a própria loja.
- **Escritório** (quem não é loja e tem nível de 1 a 6): todas as lojas, com filtro.
- Demais: não entram.

## Como publicar

1. Copie os arquivos para o projeto Apps Script (o HTML precisa se chamar `Index`; o `appsscript.json` aparece em Configurações do projeto › "Mostrar appsscript.json").
2. Em **Propriedades do script**, crie `SSO_CHAVE` com a mesma chave dos outros portais (o valor não está neste repositório).
3. Rode `conferirPortal` no editor para autorizar e conferir quantas linhas cada loja recebe.
4. **Implantar → Gerenciar implantações → Nova versão**, depois **Ctrl+F5** no navegador, e confira a **Versão** no rodapé do menu.

## Segurança

Nenhuma senha, chave ou token está no código: a chave do login único fica só nas Propriedades do script. Os dados reais ficam nas planilhas do Google, que não fazem parte deste repositório.
