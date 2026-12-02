// =====================================================================
// CADASTROS PELO PORTAL: ofertas (incluir, alterar, excluir, colar várias) e base de PRODUTOS
// A planilha continua sendo onde tudo fica guardado; ninguém precisa abrir a planilha no dia a dia.
// =====================================================================
var MAX_OFERTAS_POR_VEZ = 300;

// dados = { produto, ean, codigo, plataforma, de, por, inicio, fim (aaaa-mm-dd), modelo, promo, limite, clube, exceto, lojas (os 4 últimos opcionais) }
// lojas = ['MEU PRATA 08', ...] ou texto "08, 12"; vazio = todas as lojas
// linha + original = alteração de uma oferta que já existe (original = como o portal leu a linha)
function salvarOferta(token, dados, linha, original) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  var registro = linhaDaOferta_(dados);
  if (registro.erro) return { sucesso: false, mensagem: registro.erro };

  return comTrava_(function () {
    var aba = abaOfertas_();
    if (linha) {
      var problema = conferirLinha_(aba, linha, original);
      if (problema) return { sucesso: false, mensagem: problema };
      aba.getRange(linha, 1, 1, COLUNAS_DIGITADAS_OFERTAS).setValues([registro.valores]);
      aba.getRange(linha, COL.DESC_PLACA + 1, 1, 4).clearContent(); // calculadas: refeitas no próximo "Atualizar cálculos"
    } else {
      linha = proximaLinhaVazia_(aba);
      aba.getRange(linha, 1, 1, COLUNAS_DIGITADAS_OFERTAS).setValues([registro.valores]);
      garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
      gravarInclusao_(aba, linha, 1, usuario, 'cadastro');
    }
    garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
    garantirCabecalhoLojas_(aba);
    aba.getRange(linha, COL.EXCETO + 1).setNumberFormat('@'); // exceto fica como texto ("100%" não vira número)
    aba.getRange(linha, COL.LIMITE + 1, 1, 4).setValues([registro.extras]); // O limite · P preço clube · Q exceto · R lojas
    garantirCabecalhoObs_(aba);
    aba.getRange(linha, COL.OBS + 1).setValue(registro.obs);                 // T observação na placa
    SpreadsheetApp.flush();
    return { sucesso: true, ofertas: lerOfertas_() };
  });
}

// Várias ofertas de uma vez (tela "Colar várias"): lista de objetos iguais ao de salvarOferta
// origem = 'folheto' | 'Mercafácil' | 'Scanntech' | 'planilha' | 'colar' (vai para a coluna INCLUÍDO POR)
function salvarVariasOfertas(token, lista, origem) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  lista = lista || [];
  if (!lista.length) return { sucesso: false, mensagem: 'Nenhuma oferta para incluir.' };
  if (lista.length > MAX_OFERTAS_POR_VEZ) return { sucesso: false, mensagem: 'Máximo de ' + MAX_OFERTAS_POR_VEZ + ' ofertas por vez.' };

  var valores = [], limites = [], obs = [], erros = [];
  lista.forEach(function (d, i) {
    var r = linhaDaOferta_(d);
    if (r.erro) erros.push('Linha ' + (i + 1) + ': ' + r.erro); else { valores.push(r.valores); limites.push(r.extras); obs.push([r.obs]); }
  });
  if (erros.length) return { sucesso: false, mensagem: erros.slice(0, 8).join('\n') + (erros.length > 8 ? '\n… e mais ' + (erros.length - 8) : '') };

  return comTrava_(function () {
    var aba = abaOfertas_();
    var inicio = proximaLinhaVazia_(aba);
    if (aba.getMaxRows() < inicio + valores.length) aba.insertRowsAfter(aba.getMaxRows(), inicio + valores.length - aba.getMaxRows());
    aba.getRange(inicio, 1, valores.length, COLUNAS_DIGITADAS_OFERTAS).setValues(valores);
    garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
    garantirCabecalhoLojas_(aba);
    aba.getRange(inicio, COL.EXCETO + 1, limites.length, 1).setNumberFormat('@');
    aba.getRange(inicio, COL.LIMITE + 1, limites.length, 4).setValues(limites);
    garantirCabecalhoObs_(aba);
    aba.getRange(inicio, COL.OBS + 1, obs.length, 1).setValues(obs);
    gravarInclusao_(aba, inicio, valores.length, usuario, texto_(origem).slice(0, 30) || 'importação');
    SpreadsheetApp.flush();
    return { sucesso: true, total: valores.length, ofertas: lerOfertas_() };
  });
}

// Muda só os preços (DE, POR e CLUBE) direto na placa, em Gerar placas. Só quem tem a permissão de Usuários (acessos).
// itens = [{ linha, original }] (mais de um quando é 1 placa para a família) · precos = { de, por, clube } em texto "12,90" ou vazio
function alterarPrecosOferta(token, itens, precos) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'acessos');
  itens = (itens || []).filter(function (x) { return x && x.linha >= 2; });
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma oferta escolhida.' };
  precos = precos || {};
  var de = numero_(precos.de), por = numero_(precos.por), clube = numero_(precos.clube);
  if (!(por > 0) && !(clube > 0)) return { sucesso: false, mensagem: 'Informe o preço POR (ou o CLUBE).' };
  if (texto_(precos.de) && !(de > 0)) return { sucesso: false, mensagem: 'Preço DE inválido.' };
  if (texto_(precos.clube) && !(clube > 0)) return { sucesso: false, mensagem: 'Preço CLUBE inválido.' };
  if (de > 0 && por > 0 && de <= por) return { sucesso: false, mensagem: 'O DE precisa ser maior que o POR.' };
  return comTrava_(function () {
    var aba = abaOfertas_();
    for (var i = 0; i < itens.length; i++) {
      var problema = conferirLinha_(aba, itens[i].linha, itens[i].original);
      if (problema) return { sucesso: false, mensagem: problema };
    }
    garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
    itens.forEach(function (x) {
      var l = Number(x.linha);
      aba.getRange(l, COL.PRECO_DE + 1, 1, 2).setValues([[de > 0 ? de : '', por > 0 ? por : '']]);
      aba.getRange(l, COL.CLUBE + 1).setValue(clube > 0 ? clube : '');
      aba.getRange(l, COL.DESC_PLACA + 1, 1, 4).clearContent(); // calculadas: refeitas no próximo "Atualizar cálculos"
    });
    SpreadsheetApp.flush();
    return { sucesso: true, total: itens.length, ofertas: lerOfertas_() };
  });
}

// itens = [{ linha, original }] — as linhas são apagadas da aba OFERTAS
function excluirOfertas(token, itens) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  itens = (itens || []).filter(function (x) { return x && x.linha >= 2; });
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma oferta escolhida.' };

  return comTrava_(function () {
    var aba = abaOfertas_();
    for (var i = 0; i < itens.length; i++) {
      var problema = conferirLinha_(aba, itens[i].linha, itens[i].original);
      if (problema) return { sucesso: false, mensagem: problema };
    }
    // de baixo para cima, para a numeração das linhas não mudar no meio
    itens.map(function (x) { return Number(x.linha); }).sort(function (a, b) { return b - a; })
      .forEach(function (l) { aba.deleteRow(l); });
    SpreadsheetApp.flush();
    return { sucesso: true, total: itens.length, ofertas: lerOfertas_() };
  });
}

// Confere e monta a linha A:J da aba OFERTAS
function linhaDaOferta_(d) {
  d = d || {};
  var ean = normalizarEan_(d.ean), codigo = normalizarCodigo_(d.codigo);
  // só o EAN ou só o código: o outro vem da aba PRODUTOS (e o código digitado na coluna do EAN também é achado)
  if (ean || codigo) {
    var p = produtoDoId_(lerProdutos_(planilhaPlacas_()), ean, codigo);
    if (p) { ean = p.ean || ''; codigo = p.codigo || ''; }
  }
  var produto = texto_(d.produto).toUpperCase();
  var de = numero_(d.de), por = numero_(d.por);
  var inicio = data_(d.inicio), fim = data_(d.fim);
  if (!ean && !codigo && !produto) return { erro: 'Informe o código, o EAN ou o nome do produto.' };
  var clubeInformado = numero_(d.clube);
  if (!(por > 0) && !(clubeInformado > 0)) return { erro: 'Informe o preço POR (ou o preço CLUBE).' }; // no Clube o POR pode ficar vazio
  if (de !== null && de !== undefined && de !== '' && !(de > 0)) return { erro: 'Preço DE inválido.' };
  if (!inicio || !fim) return { erro: 'Informe as datas de início e fim.' };
  if (fim < inicio) return { erro: 'A data de fim é antes da data de início.' };
  var clube = numero_(d.clube);
  if (clube !== null && !(clube > 0)) return { erro: 'Preço CLUBE inválido.' };
  var limite = limiteDaCelula_(d.limite);
  var lojas = lojasDaCelula_(Array.isArray(d.lojas) ? d.lojas.join(', ') : d.lojas, true);
  if (lojas.erro) return { erro: lojas.erro };
  return { limite: limite, obs: textoSeguro_(textoObs_(d.obs)), extras: [limite || '', clube > 0 ? clube : '', textoSeguro_(texto_(d.exceto).replace(/^EXCETO\s*:?\s*/i, '').toUpperCase()), lojas.lojas.join(', ')], valores: [
    textoSeguro_(produto), ean, codigo, textoSeguro_(texto_(d.plataforma).toUpperCase()),
    de > 0 ? de : '', por > 0 ? por : '', inicio, fim,
    textoSeguro_(separarNomeModelo_(d.modelo).campanha), textoSeguro_(texto_(d.promo).toUpperCase())
  ] };
}

// A linha ainda é a mesma oferta que o portal mostrou? (alguém pode ter mexido na planilha nesse meio tempo)
function conferirLinha_(aba, linha, original) {
  linha = parseInt(linha, 10);
  if (!(linha >= 2) || linha > aba.getLastRow()) return 'Oferta não encontrada. Clique em ↻ Atualizar.';
  var l = aba.getRange(linha, 1, 1, COLUNAS_DIGITADAS_OFERTAS).getValues()[0];
  original = original || {};
  var igual = normalizarEan_(l[COL.EAN]) === (original.ean || '') &&
              normalizarCodigo_(l[COL.CODIGO]) === (original.codigo || '') &&
              texto_(l[COL.PRODUTO]).toUpperCase() === (original.produto || '');
  return igual ? '' : 'A planilha mudou desde que você abriu. Clique em ↻ Atualizar e tente de novo.';
}

function proximaLinhaVazia_(aba) {
  var ultima = aba.getLastRow();
  if (ultima < 2) return 2;
  // a última linha com algo digitado nas colunas A:J (as calculadas não contam)
  var dados = aba.getRange(2, 1, ultima - 1, COLUNAS_DIGITADAS_OFERTAS).getValues();
  for (var i = dados.length - 1; i >= 0; i--) {
    if (dados[i].some(function (v) { return texto_(v) !== ''; })) return i + 3;
  }
  return 2;
}

// 🖨️ Gerar placas › tamanho e posição do preço: grava na coluna S das ofertas da placa (as lojas imprimem igual)
// itens = [{ linha, original }] · ajuste = { escala, dx, dy }
function salvarAjustePreco(token, itens, ajuste) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  itens = (itens || []).filter(function (x) { return x && x.linha >= 2; });
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma oferta.' };
  var valor = textoDoAjuste_(ajuste);
  return comTrava_(function () {
    var aba = abaOfertas_();
    for (var i = 0; i < itens.length; i++) {
      var problema = conferirLinha_(aba, itens[i].linha, itens[i].original);
      if (problema) return { sucesso: false, mensagem: problema };
    }
    garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
    var c = aba.getRange(1, COL.AJUSTE + 1);
    if (!texto_(c.getValue())) c.setValue('AJUSTE DO PREÇO');
    itens.forEach(function (x) { aba.getRange(Number(x.linha), COL.AJUSTE + 1).setValue(valor); });
    SpreadsheetApp.flush();
    return { sucesso: true, ajuste: ajusteDaCelula_(valor) };
  });
}

// 🖨️ Gerar placas › Observação na placa (coluna T) e Limite por cliente (coluna O) das ofertas da placa
// campos = { obs, limite } (só grava o que vier). Devolve o novo ID de cada placa (mudou a placa: volta a ficar pendente para as lojas)
function salvarObsOfertas(token, itens, campos) {
  campos = (campos && typeof campos === 'object') ? campos : { obs: campos };
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  itens = (itens || []).filter(function (x) { return x && x.linha >= 2; });
  if (!itens.length) return { sucesso: false, mensagem: 'Nenhuma oferta.' };
  var valor = campos.obs !== undefined ? textoObs_(campos.obs) : null;
  var limite = campos.limite !== undefined ? limiteDaCelula_(campos.limite) : null;
  var r = comTrava_(function () {
    var aba = abaOfertas_();
    for (var i = 0; i < itens.length; i++) {
      var problema = conferirLinha_(aba, itens[i].linha, itens[i].original);
      if (problema) return { sucesso: false, mensagem: problema };
    }
    garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
    garantirCabecalhoObs_(aba);
    itens.forEach(function (x) {
      if (valor !== null) aba.getRange(Number(x.linha), COL.OBS + 1).setValue(textoSeguro_(valor));
      if (limite !== null) aba.getRange(Number(x.linha), COL.LIMITE + 1).setValue(limite || '');
    });
    SpreadsheetApp.flush();
    return { sucesso: true };
  });
  if (!r.sucesso) return r;
  var linhas = {}, ids = {};
  itens.forEach(function (x) { linhas[Number(x.linha)] = true; });
  lerOfertas_().forEach(function (o) { if (linhas[o.linha]) ids[o.linha] = o.idPlaca; });
  return { sucesso: true, obs: valor, limite: limite, ids: ids };
}

// colunas U/V: quando e por quem a oferta entrou (texto, para a planilha não mudar o formato)
function gravarInclusao_(aba, linha, n, usuario, origem) {
  garantirColunas_(aba, TOTAL_COLUNAS_OFERTAS);
  var cab = aba.getRange(1, COL.INCLUIDO + 1, 1, 2);
  var titulos = cab.getValues()[0];
  if (!texto_(titulos[0]) || !texto_(titulos[1])) cab.setValues([['INCLUÍDO EM', 'INCLUÍDO POR']]);
  var agora = agoraTexto_().slice(0, 16), quem = textoSeguro_(usuario.nome + (origem ? ' · ' + origem : '')), linhas = [];
  for (var i = 0; i < n; i++) linhas.push([agora, quem]);
  aba.getRange(linha, COL.INCLUIDO + 1, n, 2).setNumberFormat('@').setValues(linhas);
}

function garantirCabecalhoObs_(aba) {
  var c = aba.getRange(1, COL.OBS + 1);
  if (!texto_(c.getValue())) c.setValue('OBSERVAÇÃO NA PLACA');
}

// planilha preparada antes da coluna LOJAS: escreve o título da coluna R
function garantirCabecalhoLojas_(aba) {
  var c = aba.getRange(1, COL.LOJAS + 1);
  if (!texto_(c.getValue())) c.setValue('LOJAS');
}

function abaOfertas_() {
  var aba = abaPorPrefixo_(planilhaPlacas_(), CONFIG.ABA_OFERTAS);
  if (!aba) throw new Error('Aba OFERTAS não existe. Use o menu ⚙️ Preparar a planilha.');
  return aba;
}

function comTrava_(fn) {
  var trava = LockService.getScriptLock();
  try { trava.waitLock(15000); } catch (erro) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo em instantes.' }; }
  try { return fn(); } finally { trava.releaseLock(); }
}

// ---------------------------------------------------------------------
// BASE DE PRODUTOS (exportação do sistema enviada pelo portal, em partes)
// linhas = [[cód. interno, EAN, descrição, estoque, preço venda, custo], ...]
// parte 0 apaga a base antiga; as seguintes continuam de onde parou (inicio = nº da 1ª linha da parte)
// ---------------------------------------------------------------------
function substituirProdutos(token, linhas, inicio, ultimaParte, total) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'produtos');
  linhas = linhas || [];
  inicio = Number(inicio) || 0;
  return comTrava_(function () {
    var aba = abaPorPrefixo_(planilhaPlacas_(), CONFIG.ABA_PRODUTOS);
    if (!aba) return { sucesso: false, mensagem: 'Aba PRODUTOS não existe. Use o menu ⚙️ Preparar a planilha.' };
    if (inicio === 0 && aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 6).clearContent();
    var valores = linhas.map(function (l) {
      return [normalizarCodigo_(l[0]), normalizarEan_(l[1]), textoSeguro_(texto_(l[2]).toUpperCase()), numero_(l[3]), numero_(l[4]), numero_(l[5])]
        .map(function (v) { return v === null ? '' : v; });
    }).filter(function (l) { return (l[0] || l[1]) && l[2]; });
    var primeira = inicio + 2;
    if (valores.length) {
      if (aba.getMaxRows() < primeira + valores.length) aba.insertRowsAfter(aba.getMaxRows(), primeira + valores.length - aba.getMaxRows());
      aba.getRange(primeira, 1, valores.length, 2).setNumberFormat('@');
      aba.getRange(primeira, 1, valores.length, 6).setValues(valores);
    }
    if (ultimaParte) {
      PropertiesService.getScriptProperties().setProperty('PRODUTOS_ATUALIZADOS', agoraTexto_() + ' por ' + usuario.nome);
    }
    SpreadsheetApp.flush();
    produtosMudaram_(); // a cópia guardada da base é refeita na próxima leitura
    return { sucesso: true, gravados: valores.length, proximo: inicio + valores.length, info: ultimaParte ? infoProdutos_() : null };
  });
}

function infoProdutos_() {
  var aba = abaPorPrefixo_(planilhaPlacas_(), CONFIG.ABA_PRODUTOS);
  return {
    total: aba ? Math.max(0, aba.getLastRow() - 1) : 0,
    atualizado: PropertiesService.getScriptProperties().getProperty('PRODUTOS_ATUALIZADOS') || ''
  };
}
