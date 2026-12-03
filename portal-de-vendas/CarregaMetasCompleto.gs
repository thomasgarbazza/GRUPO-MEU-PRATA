/**
 * Lojas que mudaram de número no sistema: número ANTIGO -> número ATUAL.
 * A BASE DE VENDA guarda o número antigo (coluna I) nas vendas de antes da mudança; a aba META usa o número atual.
 * Usada aqui e em CarregaMetasTotal.gs. Se outra loja mudar de número, basta acrescentar nesta lista.
 */
var LOJAS_QUE_MUDARAM_DE_NUMERO = { '101': '27', '102': '26' };

function numeroAtualDaLoja_(numero) {
  return LOJAS_QUE_MUDARAM_DE_NUMERO[numero] || numero;
}

/** Chamada pelo menu da planilha ou pelo editor. A tela do dashboard não chama esta: usa o "Atualizar tudo". */
function preencherMetasUnicasCompleto(e) {
  exigirEditorOuGatilho_(e);
  preencherMetasUnicasCompleto_();
}

function preencherMetasUnicasCompleto_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abaVendas = ss.getSheetByName("BASE DE VENDA");
  var abaMeta = ss.getSheetByName("META");

  var ultLinhaVendas = abaVendas.getLastRow();
  if (ultLinhaVendas < 2) return;
  var dadosVendas = abaVendas.getRange(2, 1, ultLinhaVendas - 1, 17).getValues();

  var ultLinhaMeta = abaMeta.getLastRow();
  if (ultLinhaMeta < 2) return;
  var dadosMeta = abaMeta.getRange(2, 1, ultLinhaMeta - 1, 6).getValues();

  var fusoHorario = Session.getScriptTimeZone();

  // ⚡ OTIMIZAÇÃO: Cache para não formatar a mesma data milhares de vezes
  var cacheDatas = {};
  function formatarData(dt) {
    if (!(dt instanceof Date)) return String(dt).trim();
    var time = dt.getTime();
    if (cacheDatas[time]) return cacheDatas[time];
    var formatada = Utilities.formatDate(dt, fusoHorario, "dd/MM/yyyy");
    cacheDatas[time] = formatada;
    return formatada;
  }

  // Mapeia a aba META considerando DATA, LOJA e SETOR
  var mapMetas = {};
  for (var m = 0; m < dadosMeta.length; m++) {
    var dtMeta = dadosMeta[m][0];
    if (!dtMeta) continue;

    var dataMetaStr = formatarData(dtMeta);
    var lojaMeta = numeroAtualDaLoja_(String(dadosMeta[m][1]).trim().toLowerCase());

    var chaveMeta = dataMetaStr + "|" + lojaMeta;

    mapMetas[chaveMeta + "|AÇOUGUE"] = dadosMeta[m][2];
    mapMetas[chaveMeta + "|FLV"]     = dadosMeta[m][3];
    mapMetas[chaveMeta + "|PADARIA"] = dadosMeta[m][4];
    mapMetas[chaveMeta + "|SECOS"]   = dadosMeta[m][5];
  }

  var metasResultado = [];
  var controleUnico = {};

  for (var i = 0; i < dadosVendas.length; i++) {
    var dataVendaRaw = dadosVendas[i][2]; // Coluna C (Data)
    var valorMeta = ""; // Inicia vazio para resetar e recalcular toda a coluna

    if (dataVendaRaw) {
      var dtObj = dataVendaRaw instanceof Date ? dataVendaRaw : new Date(dataVendaRaw);

      // Coluna I (Índice 8): número antigo vira o atual. No dia da troca, os dois contam como UMA loja (a meta entra uma vez só).
      var lojaVenda  = numeroAtualDaLoja_(String(dadosVendas[i][8]).trim().toLowerCase());
      var setorVenda = String(dadosVendas[i][11]).trim().toUpperCase(); // Coluna L (Índice 11)

      if (lojaVenda && setorVenda) {
        var dataFormatada = formatarData(dtObj);

        // Chave de busca usando os 3 critérios: Data + Loja + Setor
        var chaveBusca = dataFormatada + "|" + lojaVenda + "|" + setorVenda;

        // Coloca a meta apenas na primeira vez que essa combinação de Data+Loja+Setor aparece
        if (!controleUnico[chaveBusca]) {
          if (mapMetas[chaveBusca] !== undefined) {
            valorMeta = mapMetas[chaveBusca];
            controleUnico[chaveBusca] = true;
          }
        }
      }
    }

    metasResultado.push([valorMeta]);
  }

  // Grava o resultado de uma só vez na Coluna Q (17) para todas as linhas
  abaVendas.getRange(2, 17, metasResultado.length, 1).setValues(metasResultado);
}
