# Portal de Pontuação BEES — Grupo Meu Prata

Portal web (Google Apps Script + Google Planilhas) que mostra os pontos BEES disponíveis por loja, a evolução nas últimas datas, a última nota de entrada e a situação de cada loja (Aumento de Pontos, Sem Movimento, Pontos Utilizados).

## O que tem aqui

| Arquivo | O que faz |
| --- | --- |
| `Codigo.gs` | Porta de entrada do site (`doGet`) com o ícone da aba, leitura da aba **ENVIO** (`obterDadosPainel`) e o preenchimento automático da aba **HISTÓRICO** (`preencherAbaHistorico`, só às terças e sextas) |
| `Painel.html` | O painel inteiro (tela, estilos e scripts) no padrão visual Meu Prata: atualização automática a cada 10 min e botão **Exportar** que baixa o painel como imagem |

## Como publicar

1. Copie os dois arquivos para o projeto Apps Script ligado à planilha do BEES (o HTML precisa se chamar `Painel`).
2. **Implantar → Gerenciar implantações → lápis → Nova versão**, depois **Ctrl+F5** no navegador.
3. Confira no rodapé do painel a **Versão** publicada.

O painel pode ser aberto dentro do Portal Grupo Meu Prata (o `doGet` já libera isso).

## Segurança

Nenhuma senha, chave ou token está no código. Os dados reais ficam na planilha do Google, que não faz parte deste repositório.
