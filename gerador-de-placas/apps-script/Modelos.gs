// =====================================================================
// MODELOS DE PLACA (aba MODELOS + pasta "MODELOS DE PLACAS" no Drive)
// Cada modelo é de UM tamanho e tem a sua própria arte, importada do PDF do Canva daquele tamanho:
//   "A4 - QUARTA VERDE" (placa em pé) · "A5 - QUARTA VERDE" e "A6 - QUARTA VERDE" (placas deitadas)
// A CAMPANHA é o nome sem o tamanho ("QUARTA VERDE"). Na hora de imprimir, o portal usa o modelo
// da campanha escolhida no tamanho escolhido.
// Um modelo tem ainda:
//   - ESTILO: "DE/POR" (preço DE + chamada + preço POR, como OFERTAS MEU PRATA)
//             "PREÇO ÚNICO" (só o preço, centavos pequenos no alto, como QUARTA VERDE)
//             "NORMAL + CARTÃO" (caixa "PREÇO NORMAL" + caixa do preço com a aba "Preço elo Crédito", como SCANNTECH)
//             "CLUBE" (preço normal cinza + selo "meu Clube PRATA" + faixa "PREÇO MEU CLUBE PRATA:" + preço clube vermelho)
//   - cores do nome e do preço, texto da chamada e jeito de escrever a validade
// =====================================================================
var COR_PADRAO_NOME = '#213A73';
var COR_PADRAO_PRECO = '#BA1C22';
var CHAMADA_PADRAO = 'PREÇO PROMOCIONAL:';
var ESTILOS_ = { DEPOR: 'DE/POR', UNICO: 'PREÇO ÚNICO', CARTAO: 'NORMAL + CARTÃO', CLUBE: 'CLUBE' };
var VALIDADES_ = { MAIUSCULAS: 'MAIÚSCULAS', FRASE: 'FRASE' };
var TAMANHOS_ = ['A4', 'A5', 'A6'];

// "A5 - QUARTA VERDE" -> { tamanho: 'A5', campanha: 'QUARTA VERDE' }
function separarNomeModelo_(nome) {
  var t = texto_(nome).toUpperCase();
  var m = t.match(/^A\s*([456])\s*[-–—:]?\s*(.*)$/);
  return m ? { tamanho: 'A' + m[1], campanha: texto_(m[2]) || t } : { tamanho: '', campanha: t };
}

function lerModelos_(ss) {
  return memo_('modelos', function () { return lerModelosDaAba_(ss || planilhaPlacas_()); });
}
function lerModelosDaAba_(ss) {
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
  if (!aba || aba.getLastRow() < 2) return [];
  var largura = Math.min(TOTAL_COLUNAS_MODELOS, aba.getMaxColumns()); // planilha antiga pode ter menos colunas
  return aba.getRange(2, 1, aba.getLastRow() - 1, largura).getValues().map(function (l, i) {
    while (l.length < TOTAL_COLUNAS_MODELOS) l.push('');
    var nome = texto_(l[COL_MOD.NOME]).toUpperCase();
    var partes = separarNomeModelo_(nome);
    var tamanho = texto_(l[COL_MOD.TAMANHO]).toUpperCase();
    if (TAMANHOS_.indexOf(tamanho) === -1) tamanho = partes.tamanho || 'A4';
    return {
      linha: i + 2,
      nome: nome,
      campanha: partes.campanha,
      tamanho: tamanho,
      // modelos antigos podem ter a arte só nas colunas "deitada"
      topo: texto_(l[COL_MOD.TOPO]) || texto_(l[COL_MOD.TOPO_DEITADA]),
      rodape: texto_(l[COL_MOD.RODAPE]) || texto_(l[COL_MOD.RODAPE_DEITADA]),
      selo: texto_(l[COL_MOD.SELO]), // aba "Preço elo Crédito" do Canva (só estilo cartão)
      corNome: corValida_(l[COL_MOD.COR_NOME], COR_PADRAO_NOME),
      corPreco: corValida_(l[COL_MOD.COR_PRECO], COR_PADRAO_PRECO),
      chamada: texto_(l[COL_MOD.CHAMADA]) || CHAMADA_PADRAO,
      aviso: texto_(l[COL_MOD.AVISO]), // texto pequeno abaixo do preço (ex.: "LIMITADO A 3 UNIDADES POR CLIENTE.")
      estilo: /CLUBE/.test(chaveTexto_(l[COL_MOD.ESTILO])) ? 'CLUBE' : /CARTAO/.test(chaveTexto_(l[COL_MOD.ESTILO])) ? 'CARTAO' : /UNICO/.test(chaveTexto_(l[COL_MOD.ESTILO])) ? 'UNICO' : 'DEPOR',
      validade: /FRASE/.test(chaveTexto_(l[COL_MOD.VALIDADE])) ? 'FRASE' : 'MAIUSCULAS',
      padrao: simNao_(l[COL_MOD.PADRAO]),
      ativo: texto_(l[COL_MOD.ATIVO]) === '' ? true : simNao_(l[COL_MOD.ATIVO]),
      liberadoLojas: texto_(l[COL_MOD.LOJAS]) === '' ? true : simNao_(l[COL_MOD.LOJAS]), // a loja pode usar na placa avulsa
      estiloLimite: /FAIXA/.test(chaveTexto_(l[COL_MOD.LIMITE])) ? 'FAIXA' : 'TEXTO',
      ajustePreco: ajusteDaCelula_(l[COL_MOD.AJUSTE]),
      criado: dataHoraTexto_(l[COL_MOD.CRIADO]),
      por: texto_(l[COL_MOD.POR])
    };
  }).filter(function (m) { return m.nome; });
}

// a planilha às vezes transforma "23/10/2026 11:29" em data: volta para texto
function dataHoraTexto_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  }
  return texto_(v);
}

// { "QUARTAVERDE": "QUARTA VERDE", ... } — campanhas que têm pelo menos um modelo ativo
function lerNomesModelos_(ss) {
  var mapa = {};
  lerModelos_(ss).forEach(function (m) { if (m.ativo) mapa[chaveTexto_(m.campanha)] = m.campanha; });
  return mapa;
}

// Lista enviada ao portal (sem as imagens; elas vêm por getImagensModelo, uma vez por modelo)
function modelosParaTela_(ss) {
  var lista = lerModelos_(ss).filter(function (m) { return m.ativo; });
  // campanha padrão: a do primeiro modelo marcado como padrão (ou a primeira cadastrada)
  var padrao = lista.filter(function (m) { return m.padrao; })[0] || lista[0];
  return lista.map(function (m) {
    return {
      nome: m.nome, campanha: m.campanha, tamanho: m.tamanho,
      corNome: m.corNome, corPreco: m.corPreco, chamada: m.chamada, aviso: m.aviso, estilo: m.estilo, validade: m.validade,
      padrao: !!padrao && chaveTexto_(m.campanha) === chaveTexto_(padrao.campanha),
      criado: m.criado, por: m.por, temArte: !!(m.topo && m.rodape), temSelo: !!m.selo, liberadoLojas: m.liberadoLojas, estiloLimite: m.estiloLimite, ajustePreco: m.ajustePreco,
      // muda sempre que a arte é trocada: o navegador guarda as imagens e só pede de novo quando isto mudar
      versaoArte: [m.topo, m.rodape, m.selo].join('|')
    };
  });
}

function getImagensModelo(token, nome) {
  return getImagensModelos(token, [nome])[chaveTexto_(nome)] || {};
}

// Imagens de vários modelos numa chamada só: { "A4QUARTAVERDE": { topo, rodape, selo }, ... }
function getImagensModelos(token, nomes) {
  usuarioDaSessao_(token);
  var pedidos = {};
  (nomes || []).forEach(function (n) { pedidos[chaveTexto_(n)] = true; });
  var resposta = {};
  lerModelos_().forEach(function (m) {
    var k = chaveTexto_(m.nome);
    if (!m.ativo || !pedidos[k] || resposta[k]) return;
    resposta[k] = { topo: imagemDoDrive_(m.topo), rodape: imagemDoDrive_(m.rodape), selo: imagemDoDrive_(m.selo), versaoArte: [m.topo, m.rodape, m.selo].join('|') };
  });
  return resposta;
}

function imagemDoDrive_(id) {
  if (!id) return '';
  try {
    var blob = DriveApp.getFileById(id).getBlob();
    return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  } catch (erro) {
    return '';
  }
}

// Cria ou altera um modelo.
// dados = { tamanho ('A4'|'A5'|'A6'), campanha, nomeOriginal (ao editar), estilo ('DEPOR'|'UNICO'),
//           validade ('MAIUSCULAS'|'FRASE'), corNome, corPreco, chamada, padrao,
//           topo, rodape (data:image/...;base64 — só quando trocar a arte) }
function salvarModelo(token, dados) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'modelos');
  dados = dados || {};
  var tamanho = texto_(dados.tamanho).toUpperCase();
  if (TAMANHOS_.indexOf(tamanho) === -1) return { sucesso: false, mensagem: 'Escolha o tamanho do modelo (A4, A5 ou A6).' };
  var campanha = separarNomeModelo_(dados.campanha).campanha; // se vier "A5 - X", fica só "X"
  if (!campanha) return { sucesso: false, mensagem: 'Dê o nome da campanha (ex.: QUARTA VERDE).' };
  if (campanha.length > 40) return { sucesso: false, mensagem: 'Nome da campanha muito longo (máximo 40 letras).' };
  var nome = tamanho + ' - ' + campanha;

  return comTrava_(function () {
    var ss = planilhaPlacas_();
    var aba = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
    if (!aba) return { sucesso: false, mensagem: 'Aba MODELOS não existe. Use o menu ⚙️ Preparar a planilha.' };
    var modelos = lerModelos_(ss);
    var original = dados.nomeOriginal ? modelos.filter(function (m) { return chaveTexto_(m.nome) === chaveTexto_(dados.nomeOriginal); })[0] : null;
    var repetido = modelos.filter(function (m) { return m.ativo && chaveTexto_(m.nome) === chaveTexto_(nome) && m !== original; })[0];
    if (repetido) return { sucesso: false, mensagem: 'Já existe o modelo "' + repetido.nome + '". Para trocar a arte dele, use ✏️ Editar.' };

    var topo = original ? original.topo : '', rodape = original ? original.rodape : '', selo = original ? original.selo : '';
    if (dados.topo || dados.rodape || dados.selo) {
      var pasta = pastaModelos_();
      if (dados.topo) topo = gravarImagem_(pasta, dados.topo, nome + ' - TOPO');
      if (dados.rodape) rodape = gravarImagem_(pasta, dados.rodape, nome + ' - RODAPE');
      if (dados.selo) selo = gravarImagem_(pasta, dados.selo, nome + ' - ABA CARTAO');
    }
    if (dados.semSelo) selo = ''; // voltou para a aba escrita
    if (!topo || !rodape) return { sucesso: false, mensagem: 'Envie o PDF ou a imagem da placa ' + tamanho + ' do Canva.' };

    var semPadrao = !modelos.some(function (m) { return m.ativo && m.padrao && m !== original; });
    // liberado para as lojas: o que já era; modelo novo segue os outros tamanhos do mesmo modelo (ou SIM)
    var irmao = modelos.filter(function (m) { return m.ativo && m !== original && chaveTexto_(m.campanha) === chaveTexto_(campanha); })[0];
    var liberado = original ? original.liberadoLojas : (irmao ? irmao.liberadoLojas : true);
    var padrao = !!dados.padrao || semPadrao;
    var registro = [nome, topo, rodape,
      corValida_(dados.corNome, COR_PADRAO_NOME), corValida_(dados.corPreco, COR_PADRAO_PRECO),
      (dados.estilo === 'CARTAO' ? texto_(dados.chamada) : texto_(dados.chamada).toUpperCase()) || CHAMADA_PADRAO, // no estilo cartão a aba aceita minúsculas ("Preço *elo* Crédito")
      padrao ? 'SIM' : 'NÃO', 'SIM',
      original ? original.criado : agoraTexto_(), original ? original.por : usuario.nome,
      ESTILOS_[dados.estilo] || ESTILOS_.DEPOR,
      '', '',
      dados.validade === 'FRASE' ? VALIDADES_.FRASE : VALIDADES_.MAIUSCULAS,
      tamanho, texto_(dados.aviso).slice(0, 80), (dados.estilo === 'CARTAO' || dados.estilo === 'CLUBE') ? selo : '', liberado ? 'SIM' : 'NÃO', dados.estiloLimite === 'FAIXA' ? 'FAIXA' : 'TEXTO',
      dados.ajustePreco ? textoDoAjuste_(dados.ajustePreco) : (original ? textoDoAjuste_(original.ajustePreco) : '')].map(textoSeguro_);

    garantirColunasModelos_(aba);
    var linha = original ? original.linha : aba.getLastRow() + 1;
    aba.getRange(linha, 1, 1, TOTAL_COLUNAS_MODELOS).setNumberFormat('@').setValues([registro]);
    esquecer_('modelos');
    if (padrao) marcarCampanhaPadrao_(aba, ss, campanha);
    // o aviso (ex.: "LIMITADO A 3 UNIDADES POR CLIENTE.") vale para a campanha toda: A4, A5 e A6
    var aviso = texto_(dados.aviso).slice(0, 80);
    lerModelos_(ss).forEach(function (m) {
      if (m.ativo && chaveTexto_(m.campanha) === chaveTexto_(campanha) && m.aviso !== aviso) aba.getRange(m.linha, COL_MOD.AVISO + 1).setValue(textoSeguro_(aviso));
      // o estilo do limite também vale para os 3 tamanhos
      if (m.ativo && chaveTexto_(m.campanha) === chaveTexto_(campanha) && m.estiloLimite !== (dados.estiloLimite === 'FAIXA' ? 'FAIXA' : 'TEXTO')) aba.getRange(m.linha, COL_MOD.LIMITE + 1).setValue(dados.estiloLimite === 'FAIXA' ? 'FAIXA' : 'TEXTO');
    });
    esquecer_('modelos');
    SpreadsheetApp.flush();
    return { sucesso: true, modelos: modelosParaTela_(ss) };
  });
}

// planilha criada antes das colunas novas: acrescenta e põe os títulos
function garantirColunasModelos_(aba) {
  if (aba.getMaxColumns() < TOTAL_COLUNAS_MODELOS) aba.insertColumnsAfter(aba.getMaxColumns(), TOTAL_COLUNAS_MODELOS - aba.getMaxColumns());
  var certos = ['TAMANHO', 'AVISO NA PLACA', 'ID IMAGEM ABA (CARTÃO)', 'LIBERADO P/ LOJAS', 'ESTILO DO LIMITE', 'AJUSTE DO PREÇO'];
  var cab = aba.getRange(1, COL_MOD.TAMANHO + 1, 1, certos.length).getValues()[0];
  if (cab.some(function (v, i) { return texto_(v) !== certos[i]; })) aba.getRange(1, COL_MOD.TAMANHO + 1, 1, certos.length).setValues([certos]);
}

// 🏪 Liberado para as lojas (placa avulsa): vale para A4, A5 e A6 do modelo
function liberarModeloLojas(token, campanha, liberado) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'modelos');
  return comTrava_(function () {
    var ss = planilhaPlacas_();
    var aba = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
    garantirColunasModelos_(aba);
    var alvo = chaveTexto_(separarNomeModelo_(campanha).campanha), n = 0;
    lerModelos_(ss).forEach(function (m) {
      if (m.ativo && chaveTexto_(m.campanha) === alvo) { aba.getRange(m.linha, COL_MOD.LOJAS + 1).setValue(liberado ? 'SIM' : 'NÃO'); n++; }
    });
    esquecer_('modelos');
    SpreadsheetApp.flush();
    return n ? { sucesso: true, modelos: modelosParaTela_(ss) } : { sucesso: false, mensagem: 'Modelo não encontrado.' };
  });
}

// Modelos que a loja pode usar na placa avulsa
function modeloLiberadoParaLoja_(campanha) {
  var alvo = chaveTexto_(separarNomeModelo_(campanha).campanha);
  return lerModelos_().some(function (m) { return m.ativo && m.liberadoLojas && chaveTexto_(m.campanha) === alvo; });
}

// A campanha padrão vale para os 3 tamanhos: todos os modelos dela ficam SIM e os outros NÃO
function tornarCampanhaPadrao(token, campanha) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'modelos');
  return comTrava_(function () {
    var ss = planilhaPlacas_();
    marcarCampanhaPadrao_(abaPorPrefixo_(ss, CONFIG.ABA_MODELOS), ss, campanha);
    SpreadsheetApp.flush();
    return { sucesso: true, modelos: modelosParaTela_(ss) };
  });
}

function marcarCampanhaPadrao_(aba, ss, campanha) {
  var alvo = chaveTexto_(separarNomeModelo_(campanha).campanha);
  lerModelos_(ss).forEach(function (m) {
    var deve = m.ativo && chaveTexto_(m.campanha) === alvo;
    if (deve !== m.padrao) aba.getRange(m.linha, COL_MOD.PADRAO + 1).setValue(deve ? 'SIM' : 'NÃO');
  });
  esquecer_('modelos');
}

// "Excluir" no site: o modelo só fica inativo (as imagens continuam na pasta do Drive)
function desativarModelo(token, nome) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'modelos');
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_MODELOS);
  var m = lerModelos_(ss).filter(function (x) { return x.ativo && chaveTexto_(x.nome) === chaveTexto_(nome); })[0];
  if (!m) return { sucesso: false, mensagem: 'Modelo não encontrado.' };
  aba.getRange(m.linha, COL_MOD.PADRAO + 1, 1, 2).setValues([['NÃO', 'NÃO']]);
  esquecer_('modelos');
  SpreadsheetApp.flush();
  return { sucesso: true, modelos: modelosParaTela_(ss) };
}

function pastaModelos_() {
  var arquivo = DriveApp.getFileById(planilhaPlacas_().getId());
  var pais = arquivo.getParents();
  var pai = pais.hasNext() ? pais.next() : DriveApp.getRootFolder();
  var achadas = pai.getFoldersByName(CONFIG.PASTA_MODELOS);
  return achadas.hasNext() ? achadas.next() : pai.createFolder(CONFIG.PASTA_MODELOS);
}

function gravarImagem_(pasta, dataUri, nome) {
  var m = String(dataUri).match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error('Imagem inválida.');
  var extensao = m[1] === 'image/png' ? '.png' : m[1] === 'image/webp' ? '.webp' : '.jpg';
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nome + extensao);
  if (blob.getBytes().length > 8 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 8 MB).');
  return pasta.createFile(blob).getId();
}

function corValida_(valor, padrao) {
  var s = texto_(valor);
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : padrao;
}

function simNao_(valor) {
  return /^(S|SIM|X|TRUE|VERDADEIRO|1)$/i.test(texto_(valor));
}
