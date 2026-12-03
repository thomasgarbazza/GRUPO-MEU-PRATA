// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Função do Web App
function doGet() {
  var pagina = HtmlService.createTemplateFromFile('Painel')
    .evaluate()
    .setTitle('Portal de Pontuação BEES - Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // permite abrir este painel dentro do Portal Grupo Meu Prata (em aba ou na tela inicial)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba o portal por causa do ícone.
function definirIcone_(pagina) {
  var opcoes = [
    'https://lh3.googleusercontent.com/d/' + ICONE_ID_DRIVE + '=w64',
    'https://drive.google.com/uc?export=download&id=' + ICONE_ID_DRIVE + '&format=png',
    ICONE_RESERVA
  ];
  for (var i = 0; i < opcoes.length; i++) {
    try { pagina.setFaviconUrl(opcoes[i]); return opcoes[i]; } catch (erro) {}
  }
  return '';
}

// Rode no editor para ver qual endereço de ícone o Google aceitou.
function conferirIcone() {
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// // Cria o menu na barra superior
// function onOpen() {
//   var ui = SpreadsheetApp.getUi();
//   ui.createMenu('⚡Preenchimento')
//     .addItem('Preencher Lojas e Data na aba HISTÓRICO', 'preencherAbaHistorico')
//     .addToUi();
// }

function preencherAbaHistorico() {
  var hoje = new Date();
  var diaDaSemana = hoje.getDay(); // 0 = Domingo, 1 = Segunda, 2 = Terça, 3 = Quarta, 4 = Quinta, 5 = Sexta, 6 = Sábado

  // Permite a execução apenas se for Terça-feira (2) ou Sexta-feira (5)
  if (diaDaSemana !== 2 && diaDaSemana !== 5) {
    Logger.log("Execução interrompida: Hoje não é terça-feira nem sexta-feira.");
    return;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abaHistorico = ss.getSheetByName("HISTÓRICO");

  if (!abaHistorico) {
    SpreadsheetApp.getUi().alert("Erro: A aba 'HISTÓRICO' não foi encontrada.");
    return;
  }

  var linhaInicial = 1779;

  // 1. Lê apenas um bloco de linhas (ex: 2000 linhas) A PARTIR da linha 1779 na Coluna B (coluna 2)
  var quantidadeLinhasParaLert = 2000;
  var valoresColunaB = abaHistorico.getRange(linhaInicial, 2, quantidadeLinhasParaLert, 1).getValues();

  // 2. Percorre o bloco carregado procurando a primeira célula vazia
  for (var i = 0; i < valoresColunaB.length; i++) {
    var valorCelula = valoresColunaB[i][0];

    if (valorCelula === "" || valorCelula === null || valorCelula === undefined) {
      linhaInicial = 1779 + i; // A nova linha inicial será a 1779 + a posição no array
      break;
    }

    // Se o bloco inteiro de 2000 estiver preenchido, joga para o final do bloco
    if (i === valoresColunaB.length - 1) {
      linhaInicial = 1779 + valoresColunaB.length;
    }
  }

  var dadosLojas = [];
  var dadosData = [];

  for (var k = 1; k <= 25; k++) {
    var numeroLoja = k < 10 ? "0" + k : k;
    dadosLojas.push(["LOJA " + numeroLoja]);
    dadosData.push([hoje]);
  }

  // 3. Insere os registros na primeira linha disponível encontrada
  abaHistorico.getRange(linhaInicial, 2, 25, 1).setValues(dadosLojas);

  var intervaloData = abaHistorico.getRange(linhaInicial, 5, 25, 1);
  intervaloData.setValues(dadosData);
  intervaloData.setNumberFormat("dd/mm/yyyy");
}

function obterDadosPainel() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abaEnvio = ss.getSheetByName("ENVIO");

  if (!abaEnvio) {
    throw new Error("A aba 'ENVIO' não foi encontrada na planilha.");
  }

  // Obtém os valores formatados como texto puro para evitar problemas com datas
  var dados = abaEnvio.getDataRange().getDisplayValues();

  // Filtra linhas completamente vazias
  var dadosFiltrados = dados.filter(function(linha) {
    return linha.some(function(celula) { return celula !== ""; });
  });

  return dadosFiltrados;
}
