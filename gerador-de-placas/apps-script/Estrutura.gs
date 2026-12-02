// =====================================================================
// PLANILHA: menu 🚀 MEU PRATA, montagem/formatação das abas e importação da planilha antiga
// =====================================================================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🚀 MEU PRATA')
    .addItem('🖨️ Abrir o gerador de placas', 'abrirGeradorPlacas')
    .addItem('🔄 Atualizar cálculos da aba OFERTAS', 'atualizarCalculos')
    .addSeparator()
    .addItem('⚙️ Preparar / formatar a planilha', 'prepararPlanilha')
    .addItem('📥 Importar tudo da planilha antiga', 'importarDaPlanilhaAntiga')
    .addItem('📥 Atualizar só PRODUTOS da planilha antiga', 'importarSoProdutos')
    .addToUi();
}

// Alguém mexeu na aba PRODUTOS direto na planilha: o site deixa de usar a cópia guardada e lê a aba de novo
function onEdit(e) {
  try {
    if (e && e.range && chaveTexto_(e.range.getSheet().getName()).indexOf(chaveTexto_(CONFIG.ABA_PRODUTOS)) === 0) produtosMudaram_();
  } catch (erro) {}
}

function abrirGeradorPlacas() {
  var url = ScriptApp.getService().getUrl();
  var html = url
    ? '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5"><p>O gerador abre numa nova aba do navegador.</p>' +
      '<p><a href="' + url + '" target="_blank" style="display:inline-block;background:#0B2545;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o gerador de placas ↗</a></p></div>'
    : '<p style="font-family:Arial,sans-serif">O site ainda não foi publicado. No editor do Apps Script: Implantar › Nova implantação › App da Web.</p>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(360).setHeight(150), 'Gerador de placas');
}

// ---------------------------------------------------------------------
// ESTRUTURA DAS ABAS
// tipo: 'texto' (EAN/código não viram 7,89E+12) · 'preco' · 'data' · 'calc' (preenchida pelo script)
// ---------------------------------------------------------------------
// (é uma função, e não uma variável, porque usa o CONFIG de outro arquivo)
function estrutura_() { return [
  { aba: CONFIG.ABA_OFERTAS, cor: '#0B2545', colunas: [
    ['PRODUTO', 300, 'texto', 'Pode ficar vazio: o nome vem da aba PRODUTOS pelo EAN ou código.'],
    ['EAN', 125, 'texto', 'Código de barras.'],
    ['CÓD. INTERNO', 95, 'texto', 'Opcional. Serve no lugar do EAN.'],
    ['PLATAFORMA', 120, 'texto', 'Opcional. Fornecedor; se preenchida, aparece pequena, em pé, no canto da placa.'],
    ['PREÇO DE', 85, 'preco', 'Preço normal. Vazio = a placa sai sem o "DE".'],
    ['PREÇO POR', 85, 'preco', 'Preço da oferta.'],
    ['INÍCIO', 90, 'data', 'Data de início da oferta.'],
    ['FIM', 90, 'data', 'Data de fim da oferta.'],
    ['MODELO', 150, 'texto', 'Nome do modelo (aba MODELOS). Vazio = modelo padrão.'],
    ['NOME DA PROMO', 160, 'texto', 'Observação livre (não sai na placa).'],
    ['NOME NA PLACA', 280, 'calc', 'Calculado. Para mudar, use a tela Descrições do site.'],
    ['PREÇO POR L/KG', 110, 'calc', 'Calculado pela gramatura da descrição.'],
    ['VALIDADE NA PLACA', 330, 'calc', 'Calculado pelas datas.'],
    ['CONFERÊNCIA', 380, 'calc', 'Calculado: ✅ OK · ⚠ aviso · ⛔ erro.'],
    ['LIMITE POR CLIENTE', 110, 'numero', 'Opcional. Ex.: 3 = sai "LIMITADO A 3 UNIDADES POR CLIENTE." na placa.'],
    ['PREÇO CLUBE', 95, 'preco', 'Opcional. Preço do Clube: vira o preço destacado da placa; o PREÇO DE sai em cinza como preço normal (sem DE, o POR). Com preço clube, o POR pode ficar vazio.'],
    ['EXCETO', 200, 'texto', 'Opcional. Ex.: ULTRA PARADISE = sai "(exceto ultra paradise)" embaixo do nome.'],
    ['LOJAS', 220, 'texto', 'Opcional. Vazio ou TODAS = todas as lojas. Ou só algumas: MEU PRATA 08, MEU PRATA 12 (ou 08, 12). Só essas lojas veem a oferta para imprimir.'],
    ['AJUSTE DO PREÇO', 120, 'texto', 'O site preenche (🖨️ Gerar placas › tamanho e posição do preço): tamanho %; horizontal; vertical. Ex.: 110;0;-2. Vazio = automático.'],
    ['OBSERVAÇÃO NA PLACA', 240, 'texto', 'Opcional. Texto que sai na faixa amarela entre o nome e o preço. Ex.: *Válido para pagamento no Pix.'],
    ['INCLUÍDO EM', 140, 'texto', 'O site preenche: data e hora em que a oferta foi cadastrada ou importada.'],
    ['INCLUÍDO POR', 170, 'texto', 'O site preenche: quem incluiu e de onde (folheto, Mercafácil, Scanntech, planilha).']
  ]},
  { aba: CONFIG.ABA_PRODUTOS, cor: '#1E7145', colunas: [
    ['CÓD. INTERNO', 100, 'texto', ''], ['EAN', 130, 'texto', ''], ['DESCRIÇÃO DO PRODUTO', 380, 'texto', ''],
    ['ESTOQUE', 90, 'numero', ''], ['PREÇO VENDA', 95, 'preco', ''], ['CUSTO', 90, 'preco', '']
  ]},
  { aba: CONFIG.ABA_DESCRICOES, cor: '#B8934A', colunas: [
    ['EAN', 130, 'texto', ''], ['CÓD. INTERNO', 100, 'texto', ''], ['DESCRIÇÃO DO PRODUTO', 330, 'texto', 'Como está no sistema (só para conferência).'],
    ['NOME NA PLACA', 330, 'texto', 'O que sai escrito na placa.'], ['FAMÍLIA', 220, 'texto', 'Sabores/aromas/fragrâncias com o mesmo nome.'],
    ['ATUALIZADO EM', 140, 'texto', ''], ['ATUALIZADO POR', 160, 'texto', '']
  ]},
  { aba: CONFIG.ABA_MODELOS, cor: '#5B6B82', colunas: [
    ['NOME DO MODELO', 200, 'texto', ''], ['ID IMAGEM TOPO', 260, 'texto', 'Arquivo na pasta MODELOS DE PLACAS (o site preenche).'],
    ['ID IMAGEM RODAPÉ', 260, 'texto', ''], ['COR DO NOME', 100, 'texto', 'Ex.: #213A73'], ['COR DO PREÇO', 100, 'texto', 'Ex.: #BA1C22'],
    ['CHAMADA', 200, 'texto', 'Ex.: PREÇO PROMOCIONAL:'], ['PADRÃO', 80, 'texto', 'SIM em um só modelo.'], ['ATIVO', 70, 'texto', ''],
    ['CRIADO EM', 140, 'texto', ''], ['CRIADO POR', 160, 'texto', ''],
    ['ESTILO', 130, 'texto', 'DE/POR, PREÇO ÚNICO, NORMAL + CARTÃO ou CLUBE.'], ['(antigo) TOPO DEITADA', 200, 'texto', 'Não é mais usado: cada tamanho é um modelo.'],
    ['(antigo) RODAPÉ DEITADA', 200, 'texto', ''], ['VALIDADE', 110, 'texto', 'MAIÚSCULAS ou FRASE ("Ofertas válidas no dia...").'],
    ['TAMANHO', 90, 'texto', 'A4 (em pé), A5 ou A6 (deitadas). O nome do modelo começa com o tamanho: "A5 - QUARTA VERDE".'],
    ['AVISO NA PLACA', 260, 'texto', 'Opcional, vale para a campanha toda. Ex.: LIMITADO A 3 UNIDADES POR CLIENTE.'],
    ['ID IMAGEM ABA (CARTÃO)', 220, 'texto', 'Estilo cartão: a aba "Preço elo Crédito" recortada do PDF (o site preenche).'],
    ['LIBERADO P/ LOJAS', 120, 'texto', 'SIM = as lojas podem usar este modelo na placa avulsa (vazio = SIM). As placas das ofertas usam sempre o modelo que o escritório salvou.'],
    ['ESTILO DO LIMITE', 120, 'texto', 'TEXTO = LIMITADO A 3 UNIDADES POR CLIENTE. · FAIXA = faixa amarela *Limitado a 3un por cupom. (o número vem do limite de cada oferta).'],
    ['AJUSTE DO PREÇO', 120, 'texto', 'Posição/tamanho padrão do preço neste modelo (o site preenche na janela do modelo). Ex.: 100;0;-2.']
  ]},
  { aba: CONFIG.ABA_HISTORICO, cor: '#071A33', colunas: [
    ['DATA', 95, 'texto', ''], ['HORA', 80, 'texto', ''], ['USUÁRIO', 170, 'texto', ''], ['TAMANHO', 80, 'texto', ''],
    ['MODELO', 160, 'texto', ''], ['PLACAS', 70, 'numero', ''], ['PRODUTOS', 600, 'texto', '']
  ]}
]; }

function prepararPlanilha() {
  var ss = planilhaPlacas_();
  var produtos = '';
  estrutura_().forEach(function (def) {
    if (def.aba === CONFIG.ABA_PRODUTOS) produtos = prepararAbaProdutos_(ss, def); // a base de produtos só é mexida se precisar
    else formatarAba_(ss, def);
  });
  montarLeiaMe_(ss);
  regrasDaAbaOfertas_(ss);
  formatarAbaAcessos_(abaAcessos_(false) || abaAcessos_(true));

  // apaga a "Página1" vazia que vem em toda planilha nova
  ['Página1', 'Sheet1', 'Planilha1'].forEach(function (n) {
    var a = ss.getSheetByName(n);
    if (a && a.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(a);
  });
  ss.setActiveSheet(abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS));
  SpreadsheetApp.flush();
  try { SpreadsheetApp.getUi().alert('Planilha pronta', 'Abas criadas e formatadas: OFERTAS, DESCRIÇÕES, MODELOS, HISTÓRICO, ACESSOS e LEIA-ME.\n\nPRODUTOS: ' + produtos, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) {}
}

// PRODUTOS (15 mil linhas): não reformata a base toda vez.
//  · aba não existe -> cria e formata · faltam colunas ou o título está errado -> corrige só a linha 1 · está certa -> não mexe
function prepararAbaProdutos_(ss, def) {
  var aba = abaPorPrefixo_(ss, def.aba);
  if (!aba) { formatarAba_(ss, def); return 'aba criada e formatada.'; }
  var n = def.colunas.length, certos = def.colunas.map(function (c) { return c[0]; });
  var faltam = aba.getMaxColumns() < n;
  var cab = aba.getRange(1, 1, 1, Math.min(n, aba.getMaxColumns())).getValues()[0];
  var errado = faltam || certos.some(function (t, i) { return texto_(cab[i]) !== t; });
  if (!errado) return 'já estava certa (não foi mexida).';
  if (faltam) aba.insertColumnsAfter(aba.getMaxColumns(), n - aba.getMaxColumns());
  aba.getRange(1, 1, 1, n).setValues([certos]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(def.cor)
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrap(true);
  aba.setFrozenRows(1);
  return 'só a linha do título foi corrigida (os produtos não foram mexidos).';
}

function formatarAba_(ss, def) {
  var aba = abaPorPrefixo_(ss, def.aba) || ss.insertSheet(def.aba);
  var n = def.colunas.length;
  if (aba.getMaxColumns() < n) aba.insertColumnsAfter(aba.getMaxColumns(), n - aba.getMaxColumns());
  // colunas sobrando só são removidas em aba nova (nunca apaga coluna com dados)
  if (aba.getMaxColumns() > n && aba.getLastRow() === 0) aba.deleteColumns(n + 1, aba.getMaxColumns() - n);
  if (aba.getMaxRows() < 500) aba.insertRowsAfter(aba.getMaxRows(), 500 - aba.getMaxRows());

  var cab = aba.getRange(1, 1, 1, n);
  cab.setValues([def.colunas.map(function (c) { return c[0]; })])
    .setFontWeight('bold').setFontColor('#FFFFFF').setBackground(def.cor)
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrap(true);
  aba.setRowHeight(1, 36);
  aba.setFrozenRows(1);

  var linhas = aba.getMaxRows() - 1;
  def.colunas.forEach(function (c, i) {
    aba.setColumnWidth(i + 1, c[1]);
    var col = aba.getRange(2, i + 1, linhas, 1);
    if (c[2] === 'texto' || c[2] === 'calc') col.setNumberFormat('@');
    if (c[2] === 'preco') col.setNumberFormat('#,##0.00');
    if (c[2] === 'numero') col.setNumberFormat('#,##0.##');
    if (c[2] === 'data') col.setNumberFormat('dd/mm/yyyy');
    if (c[2] === 'calc') {
      aba.getRange(1, i + 1).setBackground('#8B96A5');
      col.setBackground('#F5F6F8').setFontColor('#5B6B82');
    }
    aba.getRange(1, i + 1).setNote(c[3] || null);
  });
  aba.getRange(2, 1, linhas, n).setVerticalAlignment('middle').setFontFamily('Arial').setFontSize(10);
  aba.setTabColor(def.cor);
  if (!aba.getFilter()) aba.getRange(1, 1, aba.getMaxRows(), n).createFilter();
  return aba;
}

// Lista de modelos na coluna I, datas válidas e cores na CONFERÊNCIA
function regrasDaAbaOfertas_(ss) {
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS);
  var modelos = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
  var linhas = aba.getMaxRows() - 1;
  aba.getRange(2, COL.MODELO + 1, linhas, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(modelos.getRange('A2:A'), true).setAllowInvalid(true).build());
  [COL.INICIO, COL.FIM].forEach(function (c) {
    aba.getRange(2, c + 1, linhas, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).setHelpText('Digite uma data, ex.: 21/10/2026').build());
  });
  [COL.PRECO_DE, COL.PRECO_POR].forEach(function (c) {
    aba.getRange(2, c + 1, linhas, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberGreaterThan(0).setAllowInvalid(false).setHelpText('Digite só o número, ex.: 2,99').build());
  });
  var conf = aba.getRange(2, COL.CONFERENCIA + 1, linhas, 1);
  aba.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⛔').setBackground('#FBEAE8').setFontColor('#A3241C').setRanges([conf]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⚠').setBackground('#FFF4DB').setFontColor('#8A5A00').setRanges([conf]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✅').setBackground('#E8F4EC').setFontColor('#1E7145').setRanges([conf]).build()
  ]);
  var modelosAba = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
  [COL_MOD.PADRAO, COL_MOD.ATIVO].forEach(function (c) {
    modelosAba.getRange(2, c + 1, modelosAba.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO'], true).build());
  });
  [[COL_MOD.ESTILO, ['DE/POR', 'PREÇO ÚNICO', 'NORMAL + CARTÃO', 'CLUBE']], [COL_MOD.VALIDADE, ['MAIÚSCULAS', 'FRASE']], [COL_MOD.TAMANHO, ['A4', 'A5', 'A6']]].forEach(function (r) {
    modelosAba.getRange(2, r[0] + 1, modelosAba.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(r[1], true).build());
  });
}

function montarLeiaMe_(ss) {
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_LEIAME) || ss.insertSheet(CONFIG.ABA_LEIAME, 0);
  aba.clear();
  var texto = [
    ['BASE PLACAS PROMOCIONAIS — GRUPO MEU PRATA'],
    [''],
    ['COMO FUNCIONA — tudo é feito pelo site do Gerador de Placas; esta planilha só guarda os dados'],
    ['1. OFERTAS: cadastradas no site (📋 Ofertas: nova, alterar, duplicar, excluir, colar várias). Uma linha por oferta.'],
    ['2. PRODUTOS: base de produtos do sistema (código, EAN, descrição, estoque, preço, custo). Atualizada pelo site (📦 Produtos) com a exportação do sistema.'],
    ['3. DESCRIÇÕES: o nome que sai na placa de cada produto, salvo pelo código. É preenchida pelo site (📝 Descrições). Sabores da mesma família podem usar o mesmo nome.'],
    ['4. MODELOS: um modelo por tamanho e campanha (A4 - QUARTA VERDE, A5 - QUARTA VERDE, A6 - QUARTA VERDE). Importados pelo site (🎨 Modelos) a partir do PDF do Canva de cada tamanho.'],
    ['5. HISTÓRICO: cada impressão feita pelo site fica anotada aqui.'],
    ['6. ACESSOS: quem pode imprimir, cadastrar ofertas, nomes, produtos, modelos e mexer nos acessos (tela 🔐 Acessos do site). Quem não está na lista só imprime.'],
    [''],
    ['COLUNAS CINZA = calculadas pelo script (menu 🚀 MEU PRATA › Atualizar cálculos). Não precisa digitar nelas.'],
    ['O site calcula tudo de novo na hora de imprimir: gramatura, preço por L/kg, validade e conferência.'],
    [''],
    ['MENU 🚀 MEU PRATA'],
    ['• Abrir o gerador de placas: link do site.'],
    ['• Atualizar cálculos: preenche as colunas cinza da aba OFERTAS.'],
    ['• Preparar / formatar: refaz cabeçalhos, larguras, formatos e regras (não apaga dados).'],
    ['• Importar da planilha antiga: copia ofertas, produtos e descrições da BASE PLACAS CANVAS.']
  ];
  aba.getRange(1, 1, texto.length, 1).setValues(texto).setWrap(true).setVerticalAlignment('top').setFontFamily('Arial').setFontSize(11);
  aba.setColumnWidth(1, 900);
  aba.getRange('A1').setFontSize(16).setFontWeight('bold').setFontColor('#0B2545');
  ['A3', 'A13'].forEach(function (c) { aba.getRange(c).setFontWeight('bold').setFontColor('#B8934A'); });
  aba.setTabColor('#B8934A');
}

// ---------------------------------------------------------------------
// CÁLCULOS NA PLANILHA (colunas cinza da OFERTAS; PRODUTO só é preenchido quando está vazio)
// ---------------------------------------------------------------------
function atualizarCalculos() {
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS);
  var ofertas = lerOfertas_();
  if (!ofertas.length) { SpreadsheetApp.getUi().alert('Nenhuma oferta na aba OFERTAS.'); return; }

  var primeira = ofertas[0].linha, ultima = ofertas[ofertas.length - 1].linha, qtd = ultima - primeira + 1;
  var produtos = aba.getRange(primeira, COL.PRODUTO + 1, qtd, 1).getValues();
  var calc = aba.getRange(primeira, COL.DESC_PLACA + 1, qtd, 4).getValues();

  ofertas.forEach(function (o) {
    var i = o.linha - primeira;
    if (!texto_(produtos[i][0]) && o.descProduto) produtos[i][0] = o.descProduto;
    var erros = o.alertas.filter(function (a) { return a.tipo === 'erro'; });
    calc[i] = [
      o.descSalva || o.descAutomatica,
      o.precoMedida ? 'R$ ' + o.precoMedida.valor + o.precoMedida.sufixo : '',
      o.validade,
      erros.length ? '⛔ ' + erros.map(function (a) { return a.texto; }).join(' ')
        : o.alertas.length ? '⚠ ' + o.alertas.map(function (a) { return a.texto; }).join(' ') : '✅ OK'
    ];
  });
  aba.getRange(primeira, COL.PRODUTO + 1, qtd, 1).setValues(produtos);
  aba.getRange(primeira, COL.DESC_PLACA + 1, qtd, 4).setNumberFormat('@').setValues(calc);
  SpreadsheetApp.flush();
  var comErro = ofertas.filter(function (o) { return o.alertas.some(function (a) { return a.tipo === 'erro'; }); }).length;
  SpreadsheetApp.getUi().alert('Concluído', ofertas.length + ' oferta(s) calculada(s)' + (comErro ? ' · ' + comErro + ' com erro (⛔ na coluna CONFERÊNCIA).' : '.'), SpreadsheetApp.getUi().ButtonSet.OK);
}

// ---------------------------------------------------------------------
// IMPORTAÇÃO DA PLANILHA ANTIGA (BASE PLACAS CANVAS)
// ---------------------------------------------------------------------
function importarDaPlanilhaAntiga() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Importar da planilha antiga',
    'As abas OFERTAS e PRODUTOS desta planilha serão SUBSTITUÍDAS pelos dados da BASE PLACAS CANVAS.\n' +
    'Na aba DESCRIÇÕES só entram produtos que ainda não estão nela.\n\nA planilha antiga não é alterada. Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  prepararSeFaltar_();
  var antiga = SpreadsheetApp.openById(CONFIG.PLANILHA_ANTIGA_ID);
  var nProd = copiarProdutos_(antiga);
  var r = copiarOfertasEDescricoes_(antiga);
  ui.alert('Importação concluída', nProd + ' produto(s), ' + r.ofertas + ' oferta(s) e ' + r.descricoes + ' nome(s) de placa importados.\n\nAgora use: 🚀 MEU PRATA › Atualizar cálculos.', ui.ButtonSet.OK);
}

function importarSoProdutos() {
  prepararSeFaltar_();
  var n = copiarProdutos_(SpreadsheetApp.openById(CONFIG.PLANILHA_ANTIGA_ID));
  SpreadsheetApp.getUi().alert('PRODUTOS atualizada: ' + n + ' produto(s).');
}

function prepararSeFaltar_() {
  var ss = planilhaPlacas_();
  if (!abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS) || !abaPorPrefixo_(ss, CONFIG.ABA_PRODUTOS) || !abaPorPrefixo_(ss, CONFIG.ABA_DESCRICOES) || !abaPorPrefixo_(ss, CONFIG.ABA_MODELOS)) {
    estrutura_().forEach(function (def) { if (def.aba === CONFIG.ABA_PRODUTOS) prepararAbaProdutos_(ss, def); else formatarAba_(ss, def); });
    regrasDaAbaOfertas_(ss);
  }
}

function copiarProdutos_(antiga) {
  var origem = abaPorPrefixo_(antiga, 'BASE ESTOQUE PRODUTOS');
  if (!origem || origem.getLastRow() < 2) throw new Error('Aba BASE ESTOQUE PRODUTOS não encontrada na planilha antiga.');
  var dados = origem.getRange(2, 1, origem.getLastRow() - 1, 6).getValues()
    .filter(function (l) { return texto_(l[0]) || texto_(l[1]); })
    .map(function (l) { return [texto_(normalizarCodigo_(l[0])), normalizarEan_(l[1]), texto_(l[2]), l[3], l[4], l[5]]; });

  var destino = abaPorPrefixo_(planilhaPlacas_(), CONFIG.ABA_PRODUTOS);
  if (destino.getLastRow() > 1) destino.getRange(2, 1, destino.getLastRow() - 1, 6).clearContent();
  if (destino.getMaxRows() < dados.length + 1) destino.insertRowsAfter(destino.getMaxRows(), dados.length + 1 - destino.getMaxRows());
  destino.getRange(2, 1, dados.length, 2).setNumberFormat('@');
  if (dados.length) destino.getRange(2, 1, dados.length, 6).setValues(dados);
  SpreadsheetApp.flush();
  produtosMudaram_();
  return dados.length;
}

function copiarOfertasEDescricoes_(antiga) {
  var ss = planilhaPlacas_();
  var resultado = { ofertas: 0, descricoes: 0 };

  // OFERTAS: A4 antiga (A desc · B plataforma · C DE · D POR · E início · F fim · G EAN · L desc placa · P promo)
  var a4 = abaPorPrefixo_(antiga, 'A4 - OFERTAS');
  var linhasOfertas = [], nomesPlaca = {};
  if (a4 && a4.getLastRow() > 1) {
    a4.getRange(2, 1, a4.getLastRow() - 1, 16).getValues().forEach(function (l) {
      var ean = normalizarEan_(l[6]);
      if (!texto_(l[0]) && !ean && !numero_(l[3])) return;
      linhasOfertas.push([texto_(l[0]), ean, '', texto_(l[1]), numero_(l[2]) || '', numero_(l[3]) || '', l[4] || '', l[5] || '', '', texto_(l[15])]);
      var nome = texto_(l[11]).toUpperCase();
      if (ean && nome && nome !== descricaoParaPlaca_(l[0])) nomesPlaca[ean] = { nome: nome, desc: texto_(l[0]).toUpperCase(), familia: '' };
    });
  }
  var abaOfertas = abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS);
  if (abaOfertas.getLastRow() > 1) abaOfertas.getRange(2, 1, abaOfertas.getLastRow() - 1, TOTAL_COLUNAS_OFERTAS).clearContent();
  if (linhasOfertas.length) abaOfertas.getRange(2, 1, linhasOfertas.length, COLUNAS_DIGITADAS_OFERTAS).setValues(linhasOfertas);
  resultado.ofertas = linhasOfertas.length;

  // PADRAO DESCRIÇÃO antiga (A EAN · B descrição · C descrição padrão) -> nome da placa + família
  var padrao = abaPorPrefixo_(antiga, 'PADRAO DESCRICAO');
  if (padrao && padrao.getLastRow() > 1) {
    padrao.getRange(2, 1, padrao.getLastRow() - 1, 3).getValues().forEach(function (l) {
      var ean = normalizarEan_(l[0]), nome = texto_(l[2]).toUpperCase();
      if (ean && nome) nomesPlaca[ean] = { nome: nome, desc: texto_(l[1]).toUpperCase(), familia: nome };
    });
  }

  var abaDesc = abaPorPrefixo_(ss, CONFIG.ABA_DESCRICOES);
  var existentes = lerDescricoes_(ss);
  var agora = agoraTexto_();
  var novas = Object.keys(nomesPlaca).filter(function (ean) { return !existentes[ean]; }).map(function (ean) {
    var n = nomesPlaca[ean];
    return [ean, '', n.desc, n.nome, n.familia, agora, 'IMPORTADO DA PLANILHA ANTIGA'];
  });
  if (novas.length) abaDesc.getRange(abaDesc.getLastRow() + 1, 1, novas.length, 7).setNumberFormat('@').setValues(novas);
  resultado.descricoes = novas.length;
  SpreadsheetApp.flush();
  return resultado;
}
