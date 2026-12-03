// =====================================================================
// IMPORTAÇÃO DO RELATÓRIO DE PERDAS (e-mail -> aba PERDAS)
// Precisa do serviço avançado "Drive API" ativado em Serviços.
//
//   importarRelatorioDePerdas  -> rotina de sempre: e-mails NÃO LIDOS; acrescenta na aba PERDAS
//   reconstruirBase            -> relê TODOS os e-mails e monta a aba PERDAS_NOVA, sem mexer na PERDAS
//   ativarBaseNova             -> só depois de conferir: PERDAS vira PERDAS_ANTIGA e PERDAS_NOVA vira PERDAS
// =====================================================================
var ASSUNTO_EMAIL = 'RELATORIO DE PERDAS V1';
var ABA_REGISTRO = 'IMPORTACOES';
var ABA_NOVA = 'PERDAS_NOVA';
var TEMPO_MAXIMO_MS = 4.5 * 60 * 1000; // o Google encerra a execução em 6 minutos

// Número vindo do Excel: número de verdade fica como está.
// Texto: com vírgula é formato brasileiro ("1.234,56"); só com ponto, o ponto é a casa decimal ("9.065" = 9,065).
function numeroDoRelatorio_(valor) {
  if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
  var texto = String(valor == null ? '' : valor).replace(/[R$\s]/g, '');
  if (!texto) return 0;
  if (texto.indexOf(',') !== -1) texto = texto.replace(/\./g, '').replace(',', '.');
  var n = Number(texto);
  return isFinite(n) ? n : 0;
}

// Devolve a data como Date ao meio-dia (assim o fuso nunca muda o dia), ou null.
function dataDoRelatorio_(valor, fuso) {
  var iso = dataISO_(valor, fuso);
  if (!iso) return null;
  var p = iso.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12);
}

function chaveRegistro_(empresa, data, codigo, quantidade, total, usuario, fuso) {
  return [
    String(empresa).trim(), dataISO_(data, fuso), String(codigo).trim(),
    numeroPlanilha_(quantidade).toFixed(3), numeroPlanilha_(total).toFixed(2), String(usuario).trim()
  ].join('|');
}

// Lê a planilha temporária com os valores reais, sem passar por texto.
function lerAnexo_(anexo) {
  var convertido = Drive.Files.create(
    { name: 'TEMP_IMPORTACAO_RELATORIO_PERDAS', mimeType: 'application/vnd.google-apps.spreadsheet' },
    anexo.copyBlob(),
    { fields: 'id' }
  );
  try {
    var temp = SpreadsheetApp.openById(convertido.id);
    var fuso = temp.getSpreadsheetTimeZone();
    var valores = temp.getSheets()[0].getDataRange().getValues();
    var cab = localizarCabecalho_(valores);
    if (!cab) throw new Error('Cabeçalhos não encontrados no anexo ' + anexo.getName() + '. Nada foi importado.');

    var m = cab.mapa, dados = [];
    for (var i = cab.linha + 1; i < valores.length; i++) {
      var v = valores[i];
      if (!/^\d+$/.test(String(v[m.EMPRESA]).trim())) continue; // vazias, títulos de loja, cabeçalhos repetidos e paginação
      var data = dataDoRelatorio_(v[m.DATA_MOVIMENTO], fuso);
      if (!data) continue;
      dados.push([
        v[m.EMPRESA], data, v[m.CODIGO_SUBPRODUTO], v[m.DESCRICAO_PRODUTO], v[m.SECAO], v[m.DIVISAO], v[m.GRUPO], v[m.SUBGRUPO],
        numeroDoRelatorio_(v[m.QUANTIDADE]), numeroDoRelatorio_(v[m.VLUNITARIO]), numeroDoRelatorio_(v[m.VLTOTAL]), v[m.USUARIO]
      ]);
    }
    return dados;
  } finally {
    DriveApp.getFileById(convertido.id).setTrashed(true);
  }
}

function anexoExcel_(mensagem) {
  var anexos = mensagem.getAttachments({ includeInlineImages: false, includeAttachments: true });
  for (var i = 0; i < anexos.length; i++) {
    if (/\.(xlsx|xls)$/i.test(anexos[i].getName())) return anexos[i];
  }
  return null;
}

function assuntoConfere_(mensagem) {
  return normalizarCabecalho_(mensagem.getSubject()) === normalizarCabecalho_(ASSUNTO_EMAIL);
}

function abaRegistro_() {
  var planilha = planilhaPerdas_();
  var aba = planilha.getSheetByName(ABA_REGISTRO);
  if (!aba) {
    aba = planilha.insertSheet(ABA_REGISTRO);
    aba.appendRow(['DATA', 'ID DO E-MAIL', 'ARQUIVO', 'LINHAS NO ARQUIVO', 'LINHAS NOVAS', 'JÁ EXISTIAM', 'ABA']);
    aba.setFrozenRows(1);
  }
  return aba;
}

// E-mails já gravados em uma aba, para não gravar duas vezes.
function emailsRegistrados_(nomeAba) {
  var dados = abaRegistro_().getDataRange().getValues(), ids = {};
  for (var i = 1; i < dados.length; i++) if (dados[i][6] === nomeAba) ids[dados[i][1]] = true;
  return ids;
}

// Chaves das linhas que já estão na aba
function chavesExistentes_(aba) {
  var chaves = {}, fuso = aba.getParent().getSpreadsheetTimeZone();
  if (aba.getLastRow() < 2) return chaves;
  var valores = aba.getDataRange().getValues();
  var cab = localizarCabecalho_(valores);
  if (!cab) throw new Error('Cabeçalhos não encontrados na aba ' + aba.getName() + '.');
  var m = cab.mapa;
  for (var i = cab.linha + 1; i < valores.length; i++) {
    var v = valores[i];
    chaves[chaveRegistro_(v[m.EMPRESA], v[m.DATA_MOVIMENTO], v[m.CODIGO_SUBPRODUTO], v[m.QUANTIDADE], v[m.VLTOTAL], v[m.USUARIO], fuso)] = true;
  }
  return chaves;
}

// Grava um arquivo inteiro. A comparação é só contra o que já estava na aba:
// duas linhas iguais DENTRO do mesmo relatório são perdas diferentes e as duas ficam.
function gravarLinhas_(aba, dados, chaves) {
  var fuso = aba.getParent().getSpreadsheetTimeZone();
  var novas = dados.filter(function (d) {
    return !chaves[chaveRegistro_(d[0], d[1], d[2], d[8], d[10], d[11], fuso)];
  });
  novas.forEach(function (d) { chaves[chaveRegistro_(d[0], d[1], d[2], d[8], d[10], d[11], fuso)] = true; });
  if (!novas.length) return 0;

  var inicio = aba.getLastRow() + 1;
  aba.getRange(inicio, 1, novas.length, CABECALHOS.length).setValues(novas);
  aba.getRange(inicio, 2, novas.length, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(inicio, 9, novas.length, 3).setNumberFormat('#,##0.00##');
  return novas.length;
}

function avisarPortal_() {
  PropertiesService.getScriptProperties().setProperty('PERDAS_MARCA', String(Date.now()));
  limparVersoes_(); // quem está com o painel aberto vê a novidade na próxima conferência
}

// ROTINA DE SEMPRE: importa todos os e-mails não lidos com o assunto do relatório
function importarRelatorioDePerdas() {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log('Outra importação está em andamento.'); return; }
  try {
    var inicio = Date.now();
    var destino = abaPerdas_();
    var conversas = GmailApp.search('is:unread subject:"' + ASSUNTO_EMAIL + '"', 0, 100);
    var jaGravados = emailsRegistrados_(NOME_ABA);
    var chaves = null, arquivos = 0;

    for (var c = 0; c < conversas.length; c++) {
      var mensagens = conversas[c].getMessages();
      for (var i = 0; i < mensagens.length; i++) {
        var mensagem = mensagens[i];
        if (!mensagem.isUnread() || !assuntoConfere_(mensagem)) continue;
        var anexo = anexoExcel_(mensagem);
        if (!anexo) continue;
        if (jaGravados[mensagem.getId()]) { mensagem.markRead(); continue; }
        if (Date.now() - inicio > TEMPO_MAXIMO_MS) { Logger.log('Tempo no limite: o restante entra na próxima execução.'); return; }

        var dados = lerAnexo_(anexo);
        if (!chaves) chaves = chavesExistentes_(destino);
        var novas = gravarLinhas_(destino, dados, chaves);
        SpreadsheetApp.flush();
        abaRegistro_().appendRow([new Date(), mensagem.getId(), anexo.getName(), dados.length, novas, dados.length - novas, NOME_ABA]);
        mensagem.markRead(); // só depois de gravar
        avisarPortal_();
        arquivos++;
        Logger.log(anexo.getName() + ': ' + novas + ' linhas novas de ' + dados.length + '.');
      }
    }
    if (arquivos) aquecerCache(); else Logger.log('Nenhum relatório novo.');
  } finally {
    trava.releaseLock();
  }
}

// RECONSTRUÇÃO: relê todos os e-mails do relatório, lidos ou não, e monta a aba PERDAS_NOVA.
// Não altera a aba PERDAS nem o status dos e-mails. Se o tempo acabar, rode de novo: continua de onde parou.
function reconstruirBase() {
  somenteDono_();
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) { Logger.log('Outra importação está em andamento.'); return; }
  try {
    var inicio = Date.now();
    var planilha = planilhaPerdas_();
    var destino = planilha.getSheetByName(ABA_NOVA);
    if (!destino) {
      destino = planilha.insertSheet(ABA_NOVA);
      destino.appendRow(CABECALHOS);
      destino.setFrozenRows(1);
    }
    var jaGravados = emailsRegistrados_(ABA_NOVA);
    var chaves = chavesExistentes_(destino);
    var pagina = 0, conversas;

    do {
      conversas = GmailApp.search('subject:"' + ASSUNTO_EMAIL + '" has:attachment', pagina, 100);
      for (var c = 0; c < conversas.length; c++) {
        var mensagens = conversas[c].getMessages();
        for (var i = 0; i < mensagens.length; i++) {
          var mensagem = mensagens[i];
          if (jaGravados[mensagem.getId()] || !assuntoConfere_(mensagem)) continue;
          var anexo = anexoExcel_(mensagem);
          if (!anexo) continue;
          if (Date.now() - inicio > TEMPO_MAXIMO_MS) {
            Logger.log('Tempo no limite. Rode reconstruirBase de novo para continuar.');
            return;
          }
          var dados = lerAnexo_(anexo);
          var novas = gravarLinhas_(destino, dados, chaves);
          SpreadsheetApp.flush();
          abaRegistro_().appendRow([new Date(), mensagem.getId(), anexo.getName(), dados.length, novas, dados.length - novas, ABA_NOVA]);
          Logger.log(anexo.getName() + ': ' + novas + ' linhas novas.');
        }
      }
      pagina += conversas.length;
    } while (conversas.length === 100);

    Logger.log('Concluído. ' + ABA_NOVA + ' tem ' + (destino.getLastRow() - 1) + ' linhas. Compare com a aba ' + NOME_ABA + ' antes de rodar ativarBaseNova.');
  } finally {
    trava.releaseLock();
  }
}

// Troca as abas pelo nome. Nada é apagado: para desfazer, renomeie as abas de volta.
function ativarBaseNova() {
  somenteDono_();
  var planilha = planilhaPerdas_();
  var nova = planilha.getSheetByName(ABA_NOVA);
  if (!nova || nova.getLastRow() < 2) throw new Error('A aba ' + ABA_NOVA + ' não existe ou está vazia. Rode reconstruirBase primeiro.');
  if (planilha.getSheetByName(NOME_ABA + '_ANTIGA')) throw new Error('Já existe a aba ' + NOME_ABA + '_ANTIGA. Renomeie essa aba antes de continuar.');
  abaPerdas_().setName(NOME_ABA + '_ANTIGA');
  nova.setName(NOME_ABA);

  // os e-mails já lidos passam a contar como gravados na base ativa (coluna G regravada de uma vez só)
  var registro = abaRegistro_(), dados = registro.getDataRange().getValues();
  if (dados.length > 1) {
    var colunaG = dados.slice(1).map(function (linha) {
      if (linha[6] === ABA_NOVA) return [NOME_ABA];
      if (linha[6] === NOME_ABA) return [NOME_ABA + '_ANTIGA'];
      return [linha[6]];
    });
    registro.getRange(2, 7, colunaG.length, 1).setValues(colunaG);
  }
  avisarPortal_();
  Logger.log('Pronto: a aba ' + NOME_ABA + ' agora é a base nova.');
}
