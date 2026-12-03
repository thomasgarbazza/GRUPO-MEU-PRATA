function onOpen() {
  var ui = SpreadsheetApp.getUi();
  
  ui.createMenu('🛒 Meu Prata | Automações')
      .addItem('📈 Importar META DIÁRIA', 'preencherMetasUnicasCompleto')
      .addItem('📈 Importar VENDAS', 'importarBaseExterna')
      .addItem('📈 Importar META TOTAL', 'preencherMetasTotaisMes')
      .addToUi();
}
