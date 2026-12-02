// =====================================================================
// PLACA AVULSA (tela ✍️ Placa avulsa do site) e, no fim do arquivo, o CONTROLE DE PLACAS IMPRESSAS
// A loja (ou o escritório) digita os dados de uma placa que não está nas ofertas e imprime na hora.
// A placa NÃO vira oferta para as outras lojas: só fica registrada na aba AVULSAS (quem, quando, loja, preços...).
// A conta (preço por L/kg, validade, nome do produto pela base) é a mesma das ofertas (montarOferta_).
// =====================================================================
var ABA_AVULSAS = 'AVULSAS';
var CABECALHO_AVULSAS = ['DATA E HORA', 'USUÁRIO', 'LOJA', 'NOME NA PLACA', 'PRODUTO (BASE)', 'EAN', 'CÓD. INTERNO', 'CAMPANHA',
  'TAMANHO', 'CÓPIAS', 'PREÇO DE', 'PREÇO POR', 'PREÇO CLUBE', 'INÍCIO', 'FIM', 'LIMITE POR CLIENTE', 'OBSERVAÇÃO NA PLACA', 'AJUSTE DA PLACA'];
var MAX_HISTORICO_AVULSAS = 60;

// dados = { nome, produto, ean, codigo, modelo (campanha), de, por, clube, inicio, fim (aaaa-mm-dd), limite, obs, ajuste }
// Devolve a placa pronta para a prévia (nada é gravado)
function prepararAvulsa(token, dados) {
  usuarioDaSessao_(token);
  var r = conferirAvulsa_(dados);
  return r.erro ? { sucesso: false, mensagem: r.erro, oferta: r.oferta || null } : { sucesso: true, oferta: r.oferta };
}

// Grava no histórico e devolve a placa para imprimir
function imprimirAvulsa(token, dados, tamanho, copias) {
  var r = imprimirAvulsas(token, [{ dados: dados, copias: copias }], tamanho);
  return r.sucesso ? { sucesso: true, oferta: r.ofertas[0], historico: r.historico } : r;
}

// Vários produtos na mesma impressão: itens = [{ dados, copias }] (uma linha no histórico para cada produto)
function imprimirAvulsas(token, itens, tamanho) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'imprimir');
  itens = (itens || []).filter(Boolean);
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma placa para imprimir.' };
  if (itens.length > 100) return { sucesso: false, mensagem: 'Máximo de 100 produtos por impressão.' };
  tamanho = TAMANHOS_.indexOf(texto_(tamanho).toUpperCase()) !== -1 ? texto_(tamanho).toUpperCase() : 'A4';
  var ofertas = [], linhas = [], quando = agoraTexto_(), loja = lojaDoUsuario_(usuario);
  for (var i = 0; i < itens.length; i++) {
    var d = itens[i].dados || {};
    if (loja) { // a loja só usa os modelos que o escritório liberou em 🎨 Modelos
      var campanhaUsada = texto_(d.modelo) || (modelosParaTela_(planilhaPlacas_()).filter(function (m) { return m.padrao; })[0] || {}).campanha || '';
      if (campanhaUsada && !modeloLiberadoParaLoja_(campanhaUsada)) return { sucesso: false, mensagem: 'O modelo ' + campanhaUsada + ' não está liberado para as lojas. Escolha outro modelo da placa.' };
    }
    var r = conferirAvulsa_(d);
    if (r.erro) return { sucesso: false, mensagem: (itens.length > 1 ? 'Produto ' + (i + 1) + ' (' + (texto_(d.nome) || texto_(d.produto) || 'sem nome') + '): ' : '') + r.erro };
    var o = r.oferta, copias = Math.max(1, Math.min(50, parseInt(itens[i].copias, 10) || 1));
    o.copias = copias;
    ofertas.push(o);
    linhas.push([quando, usuario.nome, loja, texto_(d.nome) || o.descSalva || o.descAutomatica, o.descProduto, o.ean, o.codigo,
      o.modelo || texto_(d.modelo), tamanho, copias, o.de, o.por, o.clube, o.inicio ? dataBr_(o.inicioIso) : '', o.fim ? dataBr_(o.fimIso) : '',
      o.limite ? o.limite + (o.limiteUnidade !== 'UN' ? ' ' + o.limiteUnidade : '') : '', o.obs || '', textoDoAjuste_(o.ajuste)].map(textoSeguro_));
  }
  var gravou = comTrava_(function () {
    var aba = abaAvulsas_();
    var cab = aba.getRange(1, 1, 1, CABECALHO_AVULSAS.length).getValues()[0]; // aba de antes das colunas novas
    for (var c = 0; c < CABECALHO_AVULSAS.length; c++) if (!texto_(cab[c])) aba.getRange(1, c + 1).setValue(CABECALHO_AVULSAS[c]);
    var primeira = aba.getLastRow() + 1;
    if (aba.getMaxRows() < primeira + linhas.length) aba.insertRowsAfter(aba.getMaxRows(), primeira + linhas.length - aba.getMaxRows());
    aba.getRange(primeira, 1, linhas.length, CABECALHO_AVULSAS.length).setNumberFormat('@').setValues(linhas);
    return true;
  });
  if (gravou !== true) return gravou; // planilha ocupada: nada foi impresso nem gravado
  return { sucesso: true, ofertas: ofertas, historico: historicoAvulsas_(usuario) };
}

function listarAvulsas(token) {
  return historicoAvulsas_(usuarioDaSessao_(token));
}

function conferirAvulsa_(d) {
  d = d || {};
  var nome = texto_(d.nome), produto = texto_(d.produto);
  var de = numero_(d.de), por = numero_(d.por), clube = numero_(d.clube);
  if (!nome && !produto && !normalizarEan_(d.ean) && !normalizarCodigo_(d.codigo)) return { erro: 'Escolha o produto ou digite o nome que sai na placa.' };
  if (nome.length > 90) return { erro: 'Nome muito longo (máximo 90 letras).' };
  var oferta = ofertaAvulsa_(d);
  if (!oferta) return { erro: 'Preencha os dados da placa.' };
  if (!(por > 0) && !(clube > 0)) return { erro: 'Informe o preço POR (no Clube, basta o preço CLUBE).', oferta: oferta };
  if (de !== null && !(de > 0)) return { erro: 'Preço DE inválido.', oferta: oferta };
  var inicio = data_(d.inicio), fim = data_(d.fim);
  if (!inicio || !fim) return { erro: 'Informe as datas de início e fim.', oferta: oferta };
  if (fim < inicio) return { erro: 'A data de fim é antes da data de início.', oferta: oferta };
  return { oferta: oferta };
}

// monta a placa com a mesma conta das ofertas; o nome digitado vale só para esta placa
function ofertaAvulsa_(d) {
  var l = [];
  for (var i = 0; i < TOTAL_COLUNAS_OFERTAS; i++) l.push('');
  l[COL.PRODUTO] = texto_(d.produto).toUpperCase();
  l[COL.EAN] = normalizarEan_(d.ean);
  l[COL.CODIGO] = normalizarCodigo_(d.codigo);
  l[COL.PRECO_DE] = numero_(d.de) || '';
  l[COL.PRECO_POR] = numero_(d.por) || '';
  l[COL.INICIO] = data_(d.inicio) || '';
  l[COL.FIM] = data_(d.fim) || '';
  l[COL.MODELO] = texto_(d.modelo);
  l[COL.LIMITE] = limiteDaCelula_(d.limite) || '';
  l[COL.CLUBE] = numero_(d.clube) || '';
  l[COL.OBS] = textoObs_(d.obs);
  l[COL.AJUSTE] = textoDoAjuste_(d.ajuste); // tamanho e posição do nome e do preço (só nesta placa)
  var nome = texto_(d.nome);
  if (!l[COL.PRODUTO] && !l[COL.EAN] && !l[COL.CODIGO]) l[COL.PRODUTO] = nome.toUpperCase(); // sem produto da base: a gramatura vem do nome
  var ss = planilhaPlacas_(), hoje = inicioDoDia_(new Date());
  var ctx = { produtos: lerProdutos_(ss), descricoes: lerDescricoes_(ss), modelos: lerNomesModelos_(ss), hoje: hoje,
    amanha: new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1) };
  var o = montarOferta_(l, 0, ctx);
  if (!o) return null;
  if (nome) o.descSalva = nome;
  if (!o.medida && nome) { // gramatura escrita só no nome ("CAFE 500G")
    o.medida = extrairMedida_(nome);
    o.precoMedida = calcularPrecoMedida_(o.porNum, o.medida);
    o.precoMedidaClube = o.clubeNum ? calcularPrecoMedida_(o.clubeNum, o.medida) : null;
  }
  o.chave = 'avulsa';
  o.avulsa = true;
  o.limiteUnidade = unidadeLimite_(d.limiteUnidade); // limite por cliente em unidades (padrão), kg ou litros
  // na avulsa só importam os avisos que mudam a placa
  o.alertas = o.alertas.filter(function (a) { return (a.tipo === 'erro' && !/Sem preço POR|Sem descrição/.test(a.texto)) || /Gramatura|Nome longo|Campanha/.test(a.texto); }); // falta de preço já tem a mensagem própria
  return o;
}

function abaAvulsas_() {
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, ABA_AVULSAS);
  if (!aba) {
    aba = ss.insertSheet(ABA_AVULSAS);
    aba.getRange(1, 1, 1, CABECALHO_AVULSAS.length).setValues([CABECALHO_AVULSAS]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#0B2545');
    aba.setFrozenRows(1);
    aba.getRange(2, 1, Math.max(aba.getMaxRows() - 1, 1), CABECALHO_AVULSAS.length).setNumberFormat('@'); // fica tudo como texto (EAN, datas e preços como foram impressos)
    aba.setTabColor('#E07A1F');
  }
  return aba;
}

// últimas placas avulsas: a loja vê só as dela; o escritório vê todas
function historicoAvulsas_(usuario) {
  var aba = abaPorPrefixo_(planilhaPlacas_(), ABA_AVULSAS);
  if (!aba || aba.getLastRow() < 2) return [];
  var loja = lojaDoUsuario_(usuario);
  var n = Math.min(aba.getLastRow() - 1, 2000);
  var linhas = aba.getRange(aba.getLastRow() - n + 1, 1, n, CABECALHO_AVULSAS.length).getValues();
  var lista = [];
  for (var i = linhas.length - 1; i >= 0 && lista.length < MAX_HISTORICO_AVULSAS; i--) {
    var l = linhas[i].map(function (v) { return Object.prototype.toString.call(v) === '[object Date]' ? dataHoraTexto_(v) : texto_(v); });
    if (!l[0]) continue;
    if (loja && l[2] !== loja) continue;
    lista.push({ quando: l[0], usuario: l[1], loja: l[2], nome: l[3], produto: l[4], ean: l[5], codigo: l[6], modelo: l[7], tamanho: l[8],
      copias: l[9], de: l[10], por: l[11], clube: l[12], inicio: dataIsoDeTexto_(l[13]), fim: dataIsoDeTexto_(l[14]), limite: limiteDaCelula_(l[15]) || '', limiteUnidade: unidadeLimite_(String(l[15]).replace(/[\d\s]/g, '')), obs: l[16] || '', ajuste: ajusteDaCelula_(l[17]) });
  }
  return lista;
}

// 'KG' | 'L' | 'UN' (qualquer outra coisa = unidades)
function unidadeLimite_(v) { var u = texto_(v).toUpperCase(); return u === 'KG' ? 'KG' : (u === 'L' || u === 'LT' || u === 'LITRO' || u === 'LITROS') ? 'L' : 'UN'; }

// "2026-10-26" -> "26/10/2026" e o contrário
function dataBr_(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
function dataIsoDeTexto_(t) { var m = String(t || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }

// =====================================================================
// CONTROLE DE PLACAS IMPRESSAS / PENDENTES (tela 🖨️ Imprimir placas)
// Cada loja (ou, no escritório, cada usuário) vê o que já imprimiu e o que falta.
// Aba IMPRESSAS: uma linha a cada marcação (o mais recente vale). Status IMPRESSA ou PENDENTE (desmarcada).
// O "ID DA PLACA" muda quando muda o produto, a validade, o preço ou a campanha: aí a placa volta a ficar pendente.
// =====================================================================
var ABA_IMPRESSAS = 'IMPRESSAS';
var CABECALHO_IMPRESSAS = ['DATA E HORA', 'LOJA / USUÁRIO', 'QUEM MARCOU', 'STATUS', 'TAMANHO', 'PRODUTO', 'VALIDADE', 'ID DA PLACA'];
var LINHAS_LIDAS_IMPRESSAS = 20000; // só as mais recentes (as ofertas antigas já venceram)

// a loja do usuário; no escritório, o próprio usuário
function quemImprime_(usuario) {
  return lojaDoUsuario_(usuario) || texto_(usuario.nome).toUpperCase();
}

// { idPlaca: { status, quando, usuario, tamanho } } de quem imprime
function lerImpressas_(usuario) {
  var mapa = {};
  var aba = abaPorPrefixo_(planilhaPlacas_(), ABA_IMPRESSAS);
  if (!aba || aba.getLastRow() < 2) return mapa;
  var quem = quemImprime_(usuario);
  var n = Math.min(aba.getLastRow() - 1, LINHAS_LIDAS_IMPRESSAS);
  aba.getRange(aba.getLastRow() - n + 1, 1, n, CABECALHO_IMPRESSAS.length).getValues().forEach(function (l) {
    if (texto_(l[1]).toUpperCase() !== quem) return;
    var id = texto_(l[7]);
    if (!id) return;
    if (texto_(l[3]).toUpperCase() === 'IMPRESSA') mapa[id] = { quando: dataHoraTexto_(l[0]), usuario: texto_(l[2]), tamanho: texto_(l[4]) };
    else delete mapa[id];
  });
  return mapa;
}

// itens = [{ id, produto, validade }] · status = 'IMPRESSA' | 'PENDENTE'
function marcarImpressas(token, itens, tamanho, status) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'imprimir');
  itens = (itens || []).filter(function (x) { return x && texto_(x.id); }).slice(0, 500);
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma placa escolhida.' };
  status = texto_(status).toUpperCase() === 'PENDENTE' ? 'PENDENTE' : 'IMPRESSA';
  var quando = agoraTexto_(), quem = quemImprime_(usuario);
  var linhas = itens.map(function (x) {
    return [quando, quem, usuario.nome, status, texto_(tamanho).toUpperCase(), texto_(x.produto).slice(0, 120), texto_(x.validade), texto_(x.id)].map(textoSeguro_);
  });
  var gravou = comTrava_(function () {
    var aba = abaImpressas_();
    var primeira = aba.getLastRow() + 1;
    if (aba.getMaxRows() < primeira + linhas.length) aba.insertRowsAfter(aba.getMaxRows(), primeira + linhas.length - aba.getMaxRows());
    aba.getRange(primeira, 1, linhas.length, CABECALHO_IMPRESSAS.length).setNumberFormat('@').setValues(linhas);
    return true;
  });
  if (gravou !== true) return gravou;
  return { sucesso: true, total: linhas.length, impressas: lerImpressas_(usuario) };
}

function abaImpressas_() {
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, ABA_IMPRESSAS);
  if (!aba) {
    aba = ss.insertSheet(ABA_IMPRESSAS);
    aba.getRange(1, 1, 1, CABECALHO_IMPRESSAS.length).setValues([CABECALHO_IMPRESSAS]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#1E7145');
    aba.setFrozenRows(1);
    aba.setTabColor('#1E7145');
  }
  return aba;
}
// ---------------------------------------------------------------------
// ACOMPANHAMENTO (tela 📊 do escritório): como está a impressão das placas vigentes em cada loja
// ---------------------------------------------------------------------
function acompanhamentoImpressoes(token) {
  var usuario = usuarioDaSessao_(token);
  if (lojaDoUsuario_(usuario)) throw new Error('Esta tela é só do escritório.');
  var lojas = lojasDoLogin_();
  // o que vale hoje ou começa amanhã, sem erro (é o que as lojas veem para imprimir)
  var ofertas = lerOfertas_().filter(function (o) {
    return !o.alertas.some(function (a) { return a.tipo === 'erro'; }) && (o.situacao === 'vigente' || o.comecaAmanha);
  });
  // última marcação de cada loja para cada placa
  var porLoja = {}, ultima = {};
  lojas.forEach(function (l) { porLoja[l] = {}; ultima[l] = ''; });
  var aba = abaPorPrefixo_(planilhaPlacas_(), ABA_IMPRESSAS);
  if (aba && aba.getLastRow() > 1) {
    var n = Math.min(aba.getLastRow() - 1, LINHAS_LIDAS_IMPRESSAS);
    aba.getRange(aba.getLastRow() - n + 1, 1, n, CABECALHO_IMPRESSAS.length).getValues().forEach(function (l) {
      var quem = texto_(l[1]).toUpperCase(), id = texto_(l[7]);
      if (!porLoja[quem] || !id) return;
      if (texto_(l[3]).toUpperCase() === 'IMPRESSA') { porLoja[quem][id] = { quando: dataHoraTexto_(l[0]), tamanho: texto_(l[4]), por: texto_(l[2]) }; ultima[quem] = dataHoraTexto_(l[0]); }
      else delete porLoja[quem][id];
    });
  }
  var lista = ofertas.map(function (o) {
    var status = {};
    lojas.forEach(function (l) {
      if (o.lojas.length && o.lojas.indexOf(l) === -1) return; // oferta não é desta loja
      status[l] = porLoja[l][o.idPlaca] || 0;                  // 0 = pendente
    });
    return { id: o.idPlaca, nome: o.descSalva || o.descAutomatica || o.descProduto, produto: o.descProduto, campanha: o.modelo || '', oferta: texto_(o.promo).toUpperCase(),
      validade: (o.inicio || '?') + ' a ' + (o.fim || '?'), comecaAmanha: o.comecaAmanha, de: o.de, por: o.por, clube: o.clube, status: status };
  });
  return { lojas: lojas, ultima: ultima, ofertas: lista, atualizadoEm: agoraTexto_() };
}