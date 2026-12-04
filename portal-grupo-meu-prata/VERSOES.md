# Versões — Portal Grupo Meu Prata

Cada entrega vira uma versão guardada no Git, com uma **marca** (tag) para poder voltar.
Voltar para uma versão anterior cria uma versão **nova** com aqueles arquivos — nada é apagado.

| Versão (marca) | Data | Rótulo do rodapé | O que mudou |
|---|---|---|---|
| `portal-grupo-meu-prata/v2026.12.04-1` | 04/12/2026 | Versão 04/12 · hora do último acesso | Correção: o "Último acesso" da tela Usuários e acessos aparecia com a hora adiantada. A hora agora é lida como está escrita na planilha (sem converter fuso), vale a última linha de cada pessoa, e todas as horas gravadas pelo portal (histórico, chamados, online) usam o horário de Brasília (FUSO_PORTAL), não o fuso do projeto do Apps Script. |
| `portal-grupo-meu-prata/v2026.12.03-3` | 03/12/2026 | Versão 03/12 · chamados por portal | Chamados de todos os portais num lugar só: o chamado ganhou o campo "Sobre qual portal" (os links que a pessoa enxerga) e a linha das abas ganhou o botão "Chamado", que já abre o chamado com o portal da aba marcado. A lista mostra o portal de cada chamado e o ADM filtra por portal. Aba CHAMADOS PORTAL ganhou a coluna J PORTAL (chamados antigos contam como do portal principal). |
| `portal-grupo-meu-prata/v2026.12.03-2` | 03/12/2026 | Versão 03/12 · online, celular e vídeo | Botão "Online" (só ADM) ao lado de "Editar links", com a lista de quem está com o portal aberto. No celular, a página aberta em aba ocupa quase a tela toda (somem a barra de cima e o rodapé). Vídeo do Drive toca sozinho na caixa da tela inicial quando a caixa tem um link só. |
| `portal-grupo-meu-prata/v2026.12.03-1` | 02/12/2026 | Versão 02/12 · salvar sem esperar | Salvar/excluir links e caixas sem esperar o servidor, transições, atalho da busca, avisos com ícone; "Novo departamento" junto das caixas do setor. |
| (sem marca) commit `2b6ef63` | 02/12/2026 | Versão 02/12 · abre na hora | Login e dados em uma viagem só, abertura na hora com "Manter conectado", memória rápida no servidor. |
| (sem marca) commit `73bbcfe` | 02/12/2026 | Versão 27/11 · acessos mais rápidos | Primeira versão no repositório (pasta renomeada no commit `15f0e7a`). |
