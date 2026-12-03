/** Chamada pelo menu da planilha ou pelo editor. A tela do dashboard não chama esta: usa o "Atualizar tudo". */
function preencherMetasTotaisMes(e) {
  exigirEditorOuGatilho_(e);
  preencherMetasTotaisMes_();
}

function preencherMetasTotaisMes_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abaVendas = ss.getSheetByName("BASE DE VENDA");
  var abaMeta = ss.getSheetByName("META");

  var ultLinhaVendas = abaVendas.getLastRow();
  if (ultLinhaVendas < 2) return;
  var dadosVendas = abaVendas.getRange(2, 1, ultLinhaVendas - 1, 13).getValues();

  var ultLinhaMeta = abaMeta.getLastRow();
  if (ultLinhaMeta < 2) return;
  var dadosMeta = abaMeta.getRange(2, 1, ultLinhaMeta - 1, 6).getValues();

  // 1. Acumula a meta total mensal por (Mês/Ano | Loja | Setor)
  var mapMetasTotais = {};
  var diasJaSomados = {};   // evita somar o mesmo dia duas vezes se a META tiver o número antigo e o atual

  for (var m = 0; m < dadosMeta.length; m++) {
    var dtMeta = dadosMeta[m][0];
    if (!dtMeta) continue;

    var dtObj = dtMeta instanceof Date ? dtMeta : new Date(dtMeta);
    if (isNaN(dtObj.getTime())) continue;

    var mesAno = Utilities.formatDate(dtObj, Session.getScriptTimeZone(), "MM/yyyy");

    // Normaliza a loja da aba META extraindo apenas os números
    var lojaMetaRaw = String(dadosMeta[m][1] || "");
    var lojaMeta = lojaMetaRaw.replace(/\D/g, "");
    if (lojaMeta !== "") {
      lojaMeta = String(parseInt(lojaMeta, 10));
    }

    var lojaOriginal = lojaMeta;
    lojaMeta = numeroAtualDaLoja_(lojaMeta);   // lista em CarregaMetasCompleto.gs

    var chaveDia = Utilities.formatDate(dtObj, Session.getScriptTimeZone(), "dd/MM/yyyy") + "|" + lojaMeta;
    if (diasJaSomados[chaveDia] && diasJaSomados[chaveDia] !== lojaOriginal) continue;
    diasJaSomados[chaveDia] = lojaOriginal;

    var chaveMesLoja = mesAno + "|" + lojaMeta;

    // Setores e suas respectivas colunas na aba META
    var setores = [
      { nome: "AÇOUGUE", valor: Number(dadosMeta[m][2]) || 0 },
      { nome: "FLV",     valor: Number(dadosMeta[m][3]) || 0 },
      { nome: "PADARIA", valor: Number(dadosMeta[m][4]) || 0 },
      { nome: "SECOS",   valor: Number(dadosMeta[m][5]) || 0 }
    ];

    setores.forEach(function(s) {
      var chaveTotal = chaveMesLoja + "|" + s.nome;
      mapMetasTotais[chaveTotal] = (mapMetasTotais[chaveTotal] || 0) + s.valor;
    });
  }

  // 2. Mapeia as vendas e insere o total acumulado apenas no dia 02
  var metasTotaisResultado = [];
  var controleUnicoMes = {};

  for (var i = 0; i < dadosVendas.length; i++) {
    var dataVendaRaw = dadosVendas[i][2]; // Coluna C (Data)
    var valorMetaTotal = "";

    if (dataVendaRaw) {
      var dtVenda = dataVendaRaw instanceof Date ? dataVendaRaw : new Date(dataVendaRaw);

      if (!isNaN(dtVenda.getTime())) {
        var dia = dtVenda.getDate();

        // Altera a condição para colar no dia 02
        if (dia === 2) {
          // Normaliza a loja da aba BASE DE VENDA
          var lojaVendaRaw = String(dadosVendas[i][8] || "");
          var lojaVenda = lojaVendaRaw.replace(/\D/g, "");
          if (lojaVenda !== "") {
            lojaVenda = String(parseInt(lojaVenda, 10));
          }
          lojaVenda = numeroAtualDaLoja_(lojaVenda);

          var setorVenda = String(dadosVendas[i][11]).trim().toUpperCase(); // Coluna L

          if (lojaVenda && setorVenda) {
            var mesAnoVenda = Utilities.formatDate(dtVenda, Session.getScriptTimeZone(), "MM/yyyy");
            var chaveBuscaMes = mesAnoVenda + "|" + lojaVenda + "|" + setorVenda;

            // Coloca o total apenas na primeira ocorrência do dia 02 para aquela Loja + Setor
            if (!controleUnicoMes[chaveBuscaMes]) {
              if (mapMetasTotais[chaveBuscaMes] !== undefined) {
                valorMetaTotal = mapMetasTotais[chaveBuscaMes];
                controleUnicoMes[chaveBuscaMes] = true;
              }
            }
          }
        }
      }
    }

    metasTotaisResultado.push([valorMetaTotal]);
  }

  // 3. Grava o resultado na Coluna R (18) de uma só vez
  abaVendas.getRange(2, 18, metasTotaisResultado.length, 1).setValues(metasTotaisResultado);
}
