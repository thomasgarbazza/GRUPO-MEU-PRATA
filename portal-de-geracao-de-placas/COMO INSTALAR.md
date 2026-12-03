# Gerador de Placas Meu Prata — como instalar

Planilha nova (já criada no Drive, na mesma pasta da BASE PLACAS CANVAS):
**BASE PLACAS PROMOCIONAIS** — https://docs.google.com/spreadsheets/d/COLE_AQUI_O_ID_DA_PLANILHA_BASE_PLACAS/edit

**Tudo é feito pelo portal**: ofertas, nomes dos produtos, base de produtos e modelos de placa.
A planilha só guarda os dados (ninguém precisa abri-la no dia a dia).
A planilha antiga (BASE PLACAS CANVAS) **não é alterada**: o processo atual com o Canva continua funcionando até a troca.

## Atualizar uma versão já instalada
1. No Apps Script, substitua **todos** os arquivos pelo conteúdo novo da pasta `apps-script` (e crie os que faltarem).
2. Na planilha: menu **🚀 MEU PRATA › ⚙️ Preparar / formatar a planilha**. Ele cria a aba ACESSOS e acrescenta as colunas novas, sem apagar dados. A aba **PRODUTOS** só é mexida se não existir ou se o título estiver errado, e mesmo assim só a linha do título; a mensagem do fim diz o que aconteceu com ela.
3. **Implantar › Gerenciar implantações › Editar › Nova versão** e Ctrl+F5 no site. O rodapé do menu deve mostrar **"Versão 26/10 (lojas)"**.

### Importar da base de folhetos (versão 17/11)
- **Arquivo novo:** crie o arquivo de script **`Folhetos`** e cole o conteúdo de `Folhetos.gs`. A conta que publica o portal precisa ter acesso à planilha **"01. NOVO FOLHETO DE PROMOÇÕES"** (ID `COLE_AQUI_O_ID_DA_BASE_DE_FOLHETOS`, fica no começo do `Folhetos.gs`).
- Em 📋 Ofertas › **📥 Importar**, a janela tem 4 origens:
  - **📄 Planilha**: a planilha modelo, como antes.
  - **📰 Folheto**: escolhe a ação da aba **ACOES** (já vem marcada a que está valendo ou a próxima). Os produtos vêm da aba **PROMOCOES**, com código interno, DE, POR (Meu Prata; em ação só da Rede Fruti, o preço RF) e CLUBE. Opção de usar a **descrição do encarte** como nome na placa dos produtos que ainda não têm nome salvo.
  - **🛒 Mercafácil**: aba **MERCAFACIL**, agrupada pelo período. O preço promocional entra como **CLUBE** (pode trocar para POR). "Leve X pague Y" e cashback vão para a observação, e o máximo por cliente vira o limite.
  - **📊 Scanntech**: aba **SCANNTECH**, agrupada pelo período. Cada código interno da promoção vira uma oferta, com DE = preço antigo e POR = preço novo. "Leve X pague Y" vai para a observação.
- Em todas: o portal mostra o **código e a descrição da aba PRODUTOS**. Cada linha tem uma caixinha para tirar o que não quer. A Campanha (nome da oferta) e o Modelo da placa já vêm preenchidos e podem ser trocados. Avisa o que já está cadastrado, o código que não está na base e o item cancelado. No fim, mostra o mesmo "Está correto?" da planilha. A base de folhetos não é alterada.
- Mostra só o que ainda vale ou terminou há até 3 dias.

### Placa avulsa (versão 26/10)
- **Arquivo novo no Apps Script:** crie **＋ › Script** com o nome `Avulsas` e cole o `Avulsas.gs`.
- **Tela ✍️ Placa avulsa** (lojas e escritório):
  - a pessoa busca o produto (ou digita o nome), coloca DE / POR / CLUBE, validade, limite, tamanho e cópias, vê a prévia e clica em **Imprimir e registrar**;
  - o preço por L/kg sai do produto da base ou do nome (ex.: `PAO FRANCES KG`).
- **Histórico:** cada impressão fica na aba **AVULSAS**, criada sozinha na primeira vez. Ela anota data e hora, usuário, loja, nome, produto, EAN, código, campanha, tamanho, cópias, preços, validade e limite.
  - Na tela, a loja vê só o histórico dela e o escritório vê o de todas.
  - **↻ Usar de novo** preenche a placa com os mesmos dados. Se a validade já passou, ela vem com a data de hoje.
- **A placa avulsa não vira oferta:** as outras lojas não a veem.
- **Vários produtos:** **＋ Adicionar à impressão** coloca a placa na lista e limpa o produto e os preços (campanha, datas e tamanho continuam). **🖨️ Imprimir e registrar** imprime a lista inteira, mais o que estiver no formulário, e anota uma linha por produto no histórico.

### Placas pendentes e impressas (versão 26/10)
- **Em 🖨️ Gerar / Imprimir placas**, as abas **⏳ Pendentes · ✔ Já impressas · Todas** mostram o que cada **loja** já imprimiu. No escritório, conta cada usuário. A loja abre direto nas pendentes.
- **Depois de imprimir**, o site pergunta se as placas saíram certo. OK marca como impressas e Cancelar deixa pendentes. No cartão, **✔ Já imprimi** e **↺ Voltar para pendente** marcam na mão.
- **Se o escritório mudar o produto, a validade, o preço ou a campanha** da oferta, a placa volta para Pendentes, porque precisa de placa nova.
- **Campanha e Modelo da placa (versão 26/10):**
  - **Campanha** é o nome da promoção (ex.: `FOLHETO 15/10 A 28/10`). A loja escolhe por ele para imprimir, e ele fica na coluna J da aba OFERTAS.
  - **Modelo da placa** é a arte (QUARTA VERDE, MEU CLUBE PRATA…) e fica na coluna I.
  - Na **planilha modelo**, a coluna **MODELO DA PLACA** tem uma lista suspensa com os modelos cadastrados no site (aba MODELOS da planilha). Planilhas modelo antigas, com CAMPANHA e NOME DA OFERTA, continuam sendo lidas.
- **🎨 Modelos › 🏪 Liberado para as lojas:** cada modelo tem a opção marcada ou desmarcada, e ela vale para o A4, o A5 e o A6 dele. Fica na coluna R · LIBERADO P/ LOJAS da aba MODELOS; vazio = SIM.
  - Só os modelos liberados aparecem para as lojas na **✍️ Placa avulsa**, e o servidor também recusa um modelo bloqueado.
  - As **placas das ofertas** saem sempre com o modelo que o escritório salvou, liberado ou não.
  - Os modelos que já existem começam liberados. Rode **⚙️ Preparar / formatar** para criar o título da coluna; se você não rodar, o site cria a coluna na primeira vez que alguém mexer na opção.
- **🎨 Modelos › Estilo do limite por cliente:** **Texto simples** (LIMITADO A 3 UNIDADES POR CLIENTE., embaixo) ou **Faixa amarela** (`*Limitado a 3un por cupom.`, entre o nome e o preço, como no Canva).
  - O número vem do limite de cada produto (oferta, planilha ou placa avulsa). Sem limite no produto, a faixa mostra o Aviso do modelo; sem nenhum dos dois, não aparece nada.
  - A escolha vale para o A4, o A5 e o A6 do modelo, e a prévia da janela mostra como fica.
  - Fica na coluna S · ESTILO DO LIMITE da aba MODELOS (rode **⚙️ Preparar / formatar**).
- **Tamanho e posição do preço:**
  - **Por placa:** em 🖨️ Gerar placas, o cartão de quem cadastra ofertas tem **Preço − + ↑ ↓ ← → ↺**. Cada clique muda o tamanho em 5% ou move o preço cerca de 1% da largura. Fica gravado na coluna **S · AJUSTE DO PREÇO** da aba OFERTAS, vale para todas as ofertas daquela placa (família) e **as lojas imprimem igual** (elas não têm o controle).
  - **Por modelo:** na janela do modelo (🎨 Modelos › ✏️ Editar), o mesmo controle ajusta a posição padrão do preço daquele modelo e tamanho, vendo a prévia. Fica na coluna **T · AJUSTE DO PREÇO** da aba MODELOS.
  - A segunda linha do controle, **Preço por kg/L/un ↑ ↓ ← →**, move o preço por kg/L/un, também por placa e por modelo.
  - Na janela do modelo, esses controles ficam **logo abaixo da prévia**, junto do Estilo do limite e do Aviso na placa.
  - Os dois somam: modelo + placa.
- **Tamanho, quebra e posição do nome (descrição) na placa:** no mesmo controle, a linha **Nome − + ↑ ↓ ← →** muda o tamanho e a posição do nome, e **Linhas Auto · 1 · 2 · 3 · 4** escolhe em quantas linhas o nome é quebrado (as linhas ficam do tamanho mais parecido possível; Auto = como antes). Vale por placa, por modelo e na placa avulsa, e fica gravado na mesma coluna do ajuste.
  - **Peso/litragem na última linha (automático):** o peso ou volume do nome (500g, 1L, 1,5L, 2x500ml, 12un, "186g ou 200g") vai sozinho para a última linha: "CAFÉ PILÃO 500g TRADICIONAL" sai "CAFÉ PILÃO TRADICIONAL / 500g". Se, com o peso embaixo, a letra do nome tiver que ficar bem menor (mais de 15%) ou não couber, ele fica junto, do jeito que foi digitado. A linha **Peso/L Auto · Embaixo · Junto** do mesmo controle troca isso por placa, por modelo e na placa avulsa (gravado na mesma coluna do ajuste). Com **Linhas** escolhidas, o peso conta como a última linha.
  - Em 🖨️ Gerar placas, os controles ficam no painel **🎛 Ajustar nome e preço na placa**, logo abaixo da placa (clique para abrir). Ele mostra "ajustado" quando a placa foi mexida, e **↺ Zerar** volta tudo ao automático.
  - Na ✍️ Placa avulsa, os controles ficam embaixo da prévia. O ajuste fica guardado no histórico (coluna **R · AJUSTE DA PLACA** da aba AVULSAS) e volta junto no **↻ Usar de novo**.
  - O cartão da oferta ficou mais compacto: nome, observação, limite e cópias juntos, para a placa continuar à vista enquanto você edita.
  - O ajuste antigo, que ficava só no computador, deixou de valer. Quem tinha mexido precisa ajustar de novo.
- **Observação na placa (faixa amarela):** campo novo por produto. Está no cadastro da oferta, na planilha modelo (coluna OBSERVAÇÃO NA PLACA) e na placa avulsa, e fica na coluna **T** da aba OFERTAS.
  - Sai na faixa amarela entre o nome e o preço, em **qualquer modelo**. Ex.: `*Válido para pagamento no Pix.`
  - **Até 3 linhas.** No site, o Enter cria a linha, e na 4ª o Enter para de funcionar. Na célula do Excel, use Alt+Enter. A faixa cresce conforme o número de linhas.
  - Se o modelo usa o limite em faixa e o produto tem limite, a faixa mostra os dois, um embaixo do outro.
  - Também dá para incluir ou mudar a **observação** e o **limite por cliente** direto no cartão de 🖨️ Gerar placas (quem cadastra ofertas). A placa muda na hora, e o texto é gravado na planilha sozinho em seguida, para todas as ofertas daquela placa.
  - Mudar a observação ou o limite faz a placa voltar a Pendentes para as lojas.
- **A6 usa o modelo do A5:** basta importar o A4 e o A5 de cada modelo. Na impressão em A6, o site usa a arte do A5 (mesmo formato deitado), e a impressão continua em A4, A5 e A6.
  - Em 🎨 Modelos, a vaga do A6 mostra **usa o A5**. O botão **＋ A6 próprio** existe só para o caso de um A6 com arte diferente.
- **Plataforma:** não é mais usada (saiu do cadastro, da planilha modelo, dos filtros e da placa).
- **Confirmação ao salvar:** no cadastro, o site mostra o resumo (produto, preços, validade, campanha, modelo, lojas) e pergunta **Está correto?**. Na importação pela planilha, mostra quantas ofertas há por campanha e por modelo antes de incluir.
- **📝 Descrições:** o código interno, o EAN e a descrição do produto da lista vêm da **aba PRODUTOS** (a base atual). Um produto que não está mais na base aparece com ⚠.
- **📝 Descrições:** embaixo da busca aparece a lista dos **nomes já cadastrados**, com filtro, ✏️ para mudar e ↺ para voltar ao automático.
- **📰 Nome da oferta (agora chamado Campanha):** o campo **Nome da oferta** do cadastro (coluna J da aba OFERTAS; na planilha modelo, a coluna NOME DA OFERTA) agrupa as placas de um folheto, ex.: `FOLHETO 15/10 A 28/10`. Na tela de imprimir, a loja escolhe a oferta por esse nome nas abas de cima. Ofertas sem nome ficam na aba da campanha.
- **📊 Impressão nas lojas** (menu do escritório; a loja não vê). Mostra só lojas de verdade: um login marcado como **NÃO** na tela 🔐 Acessos não entra.
  - **🏪 Por loja:** lista das lojas com as placas impressas (ex.: 3 de 9), as pendentes, a barra de andamento e a última impressão. Clicar numa loja mostra as placas dela.
  - **📰 Por oferta:** cada oferta (pelo nome) com a validade, quantas placas tem, quantas lojas já terminaram e quais ainda faltam. Clicar numa oferta filtra as placas.
  - um cartão por loja com a barra de progresso, quantas impressas e quantas pendentes. As mais atrasadas aparecem primeiro, e clicar numa loja mostra só ela, com data e tamanho;
  - a tabela de placas que valem hoje (e as de amanhã) × lojas: ✔ impressa, ⏳ pendente, — a oferta não é daquela loja;
  - filtros por produto, campanha e **só com pendência**.
- **Aba IMPRESSAS** (criada sozinha, no arquivo `Avulsas`): uma linha a cada marcação, com data e hora, loja, quem marcou, status, tamanho, produto, validade e o ID da placa.

### Lojas (versão 26/10)
- Rode de novo **⚙️ Preparar / formatar a planilha**: ela cria a coluna **R · LOJAS** na aba OFERTAS. Se você não rodar, o site escreve o título da coluna na primeira oferta salva.
- **Escritório:** no cadastro da oferta, escolha **Todas as lojas** ou **Só algumas lojas**. Na planilha modelo, a coluna LOJAS aceita `TODAS`, `MEU PRATA 08, MEU PRATA 12` ou só os números `08, 12`.
- **Loja:** entra com o login dela do Portal (ex.: **MEU PRATA 08**, **REDE FRUTI 03**), que tem o número da loja. Ela vê só a tela **🖨️ Imprimir placas**, com abas por promoção, e só as ofertas dela ou de todas as lojas.
- **O que a loja vê:** as ofertas que valem hoje e as que começam **amanhã**, com o aviso "começa amanhã: só coloque a placa no dia". Ofertas com erro, vencidas ou que começam mais tarde não aparecem.
- **O que a loja não altera:** nome, preço, tamanho do preço e modelo. Ela só marca as placas, as cópias e o tamanho (A4/A5/A6).
- **🔐 Acessos:** a coluna **🏪 Loja** (coluna J · LOJA da aba ACESSOS) define quem é loja:
  - vazio = automático pelo login (MEU PRATA 08 = loja 08);
  - **NÃO** = não é loja (escritório);
  - ou o nome da loja (**MEU PRATA 08**), para logins sem número.
  O usuário de loja só imprime, mesmo que tenha outras permissões marcadas.
- **Placa do Clube:** o preço grande é o **PREÇO CLUBE** e o cinza é o **PREÇO DE** (sem DE, sai o POR). Com preço clube, o **PREÇO POR pode ficar vazio**.
- **Selo do Clube:** o selo é recortado sem o fundo branco e sem as letras da faixa. Importe de novo os modelos do Clube (A4, A5 e A6).
- **📋 Ofertas:** marque várias linhas (ou o quadradinho do título para marcar a lista toda) e clique em **🗑 Excluir marcadas**.

### O que deixa o site rápido (versão 23/10 rápida)
- **Ao entrar**, a tela aparece na hora com a última leitura guardada no aparelho, e as ofertas atuais chegam em seguida. Enquanto elas não chegam, aparece "lendo a planilha…" e o botão de imprimir fica travado.
- **Artes dos modelos** ficam guardadas no navegador. Cada computador baixa a arte do Drive uma vez só, e de novo só quando o modelo ganha uma arte nova.
- **Base de produtos** fica guardada no servidor por 6 h, então a busca de produto não lê os 15 mil produtos toda vez. Ela é refeita sozinha quando a base é enviada pelo site, importada pelo menu ou alterada à mão na aba PRODUTOS.
- **Login**: cada clique deixa de abrir a planilha do Portal (o usuário fica guardado por 10 min).
- **Placas na tela**: o ajuste da letra ficou bem mais rápido e só é feito nas placas que aparecem na tela.
- **Ctrl+P** imprime as placas marcadas, e a busca de **📝 Descrições** funciona enquanto você digita.

## 1. Colar o código
1. Abra a planilha nova › **Extensões › Apps Script**.
2. Apague o conteúdo do `Código.gs` e renomeie para `Config`.
3. Crie os arquivos (botão **＋ › Script**) e cole o conteúdo de cada um, da pasta `apps-script`:
   `Config` · `Ofertas` · `Cadastros` · `Descricoes` · `Modelos` · `Acessos` · `Avulsas` · `Fotos` · `Estrutura` · `Portal` · `Icone`
4. Crie **＋ › HTML** com o nome `Index` e cole o `Index.html`.
5. Salve (Ctrl+S).

## 2. Configurar
1. **Configurações do projeto** (engrenagem):
   - Fuso horário: **(GMT-03:00) São Paulo**.
   - **Propriedades do script › Adicionar**: `SSO_CHAVE` = a **mesma** chave do Portal Meu Prata (copie de lá). Sem ela o login não funciona.
2. No editor, escolha a função **`prepararPlanilha`** e clique em **Executar**. Autorize o acesso (planilhas e Drive).
   Isso cria e formata as abas: LEIA-ME, OFERTAS, PRODUTOS, DESCRIÇÕES, MODELOS e HISTÓRICO.
3. Volte para a planilha e **recarregue a página** (F5). Aparece o menu **🚀 MEU PRATA**.
4. (Uma vez só) Menu **🚀 MEU PRATA › 📥 Importar tudo da planilha antiga**: copia as ofertas, os 15 mil produtos e as descrições padrão.
5. (Opcional) No editor, execute **`conferirInstalacao`** e veja o *Registro de execução*: tudo deve aparecer com ✅.

## 3. Publicar o site
1. **Implantar › Nova implantação › App da Web** — Executar como: **Eu** · Quem pode acessar: **Qualquer pessoa**.
2. Copie o link (`.../exec`) e cadastre na **BASE DE ACESSOS** do Portal Meu Prata (o login é o mesmo do Portal; vindo do Portal, entra direto).
3. Quando mudar o código depois: **Implantar › Gerenciar implantações › Editar › Nova versão**, Ctrl+F5 no site e confira o rodapé do menu ("Versão …").

## 4. Primeiro uso no site (com um usuário do escritório)
1. **🎨 Modelos de placa**: **um modelo para cada tamanho** de cada campanha, cada um importado do PDF do Canva daquele tamanho.
   Dê aos arquivos o nome **tamanho - campanha**, que o site preenche sozinho (dá para corrigir na janela):
   - `A4 - OFERTAS MEU PRATA.pdf` · `A5 - OFERTAS MEU PRATA.pdf` · `A6 - OFERTAS MEU PRATA.pdf` — estilo **DE / POR**
   - `A4 - QUARTA VERDE.pdf` · `A5 - QUARTA VERDE.pdf` · `A6 - QUARTA VERDE.pdf` — estilo **Preço único**, validade **"Ofertas válidas…"**
   - `A4 - CLUBE MEU PRATA.pdf` — estilo **Clube (selo + faixa)**: preço normal em cinza, selo "meu Clube PRATA" recortado do PDF, faixa "PREÇO MEU CLUBE PRATA:" e o **preço clube** grande em vermelho (use a coluna PREÇO CLUBE nas ofertas).
   - `A4 - FOLHETO SCANNTECH.pdf` · `A5 - …` · `A6 - …` — estilo **Preço normal + cartão**: caixa "PREÇO NORMAL" + a aba "Preço elo Crédito" recortada do próprio PDF (logo original). O campo **Aviso na placa** já vem com "LIMITADO A 3 UNIDADES POR CLIENTE." e vale para A4, A5 e A6 da campanha.
   O site acha o topo, o rodapé e quantas placas há na página (A5 = 2, A6 = 4) e apaga o texto antigo do rodapé. Os tamanhos seguintes da mesma campanha já vêm com o estilo e as cores do primeiro.
   Se uma campanha não tiver o tamanho escolhido, o site avisa ("falta o modelo A6 - …").
   ⚠ O modelo **A5 - OFERTAS MEU PRATA** que você já criou está com a arte em pé: clique em **✏️ Editar** nele e envie o PDF do A5.
2. **📦 Produtos**: envie a exportação de produtos do sistema (Excel ou CSV) para manter nomes, códigos e estoque em dia.
3. **📋 Ofertas**: **＋ Nova oferta** ou **📥 Importar planilha**:
   clique em **⬇ Planilha modelo**, preencha no Excel (uma oferta por linha), salve e envie. O site mostra a prévia e só inclui as linhas sem problema.
   - **Preço clube** (opcional): vira o preço grande da placa e o PREÇO POR aparece como preço normal. Para a placa do Clube, crie a campanha (ex.: **A4 - CLUBE MEU PRATA**) com o estilo **Preço normal + cartão** e a chamada **Preço *Clube* Meu Prata** (ou importe o PDF da placa do Clube do Canva).
   - **Exceto** (opcional): ex.: ULTRA PARADISE sai "(exceto ultra paradise)" embaixo do nome — o sabor/modelo que não tem o desconto dos demais. Sai como aparece na célula: "100%" continua "100%" (antes virava 1), tanto na planilha modelo importada quanto digitado direto na aba OFERTAS.
   - **Código ou EAN:** basta um dos dois (na planilha, no cadastro ou na placa avulsa). O outro, a descrição e a família vêm da aba PRODUTOS e são gravados na oferta. O código interno digitado na coluna do EAN também é encontrado.
   - **Limite por cliente** (opcional, no formulário e na planilha modelo): 3 → "LIMITADO A 3 UNIDADES POR CLIENTE." na placa (tem prioridade sobre o aviso do modelo).
   - Em 🖨️ Gerar placas, cada cartão tem **Preço − + ↑ ↓ ← →** para o tamanho (60% a 150%) e a posição do preço daquela placa, gravados na planilha.
4. **🖨️ Gerar placas**: escolha o tamanho e clique em **Imprimir / salvar PDF**.
   - **A4**: 1 placa em pé por folha A4.
   - **A5**: 2 placas deitadas por folha A4 (uma embaixo da outra).
   - **A6**: 4 placas deitadas por folha A4 deitada.
   Na janela de impressão: margens **Nenhuma**, escala **100%** e "Gráficos de plano de fundo" ligado.

## Quem pode o quê (aba ACESSOS / tela 🔐 Acessos)
- Na tela **🔐 Acessos** do site, inclua cada pessoa (login do Portal) e marque o que ela pode fazer: **Imprimir · Ofertas · Descrições · Produtos · Modelos · Acessos**.
- **Quem não está na lista só imprime e consulta.**
- Primeira vez: enquanto ninguém tiver a permissão **Acessos**, vale a regra antiga abaixo. Entre com o seu usuário, abra 🔐 Acessos e inclua você mesmo (já vem tudo marcado).
- O sistema não deixa tirar a permissão **Acessos** da última pessoa que a tem.

Regra antiga (só enquanto a aba ACESSOS não tiver administrador):
- **Imprimir e consultar**: qualquer usuário da aba LOGIN do Portal (inclusive lojas).
- **Cadastrar ofertas, nomes, produtos e modelos**: só quem tem nível **6 ou menor** na coluna E da LOGIN e não é login de loja ("meu prata", "rede fruti"). Para mudar, altere `NIVEL_EDITAR` no `Config`.
