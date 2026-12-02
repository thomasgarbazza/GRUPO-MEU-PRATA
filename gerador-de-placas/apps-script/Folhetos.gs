// =====================================================================
// IMPORTAR DA BASE DE FOLHETOS (planilha "01. NOVO FOLHETO DE PROMOÇÕES")
// Três fontes, cada uma na sua aba:
//   FOLHETO    = aba ACOES (uma linha por folheto/ação) + aba PROMOCOES (um código interno por linha)
//   MERCAFACIL = aba MERCAFACIL (um produto por linha)
//   SCANNTECH  = aba SCANNTECH (uma promoção por linha, com vários códigos internos)
// O portal mostra os códigos com a descrição da aba PRODUTOS; quem cadastra escolhe e inclui (mesma
// conferência da importação por planilha). Nada é gravado na base de folhetos.
// =====================================================================
var FOLHETOS_ID = 'COLE_AQUI_O_ID_DA_BASE_DE_FOLHETOS';
var FOLHETOS_DIAS_PASSADOS = 0; // só o que está valendo hoje e o que ainda vai começar

// fonte = 'FOLHETO' | 'MERCAFACIL' | 'SCANNTECH'
// Devolve { grupos: [{ id, nome, inicio, fim, status, lojas, itens: [...] }] } — do mais novo para o mais antigo
var FOLHETOS_CACHE_MIN = 10; // guarda a leitura por 10 min (abrir de novo fica instantâneo); "Ler de novo" ignora
var RE_ITEM_FORA = /CANCEL|EXCLU|REPROV|INATIV|RECUS|REJEIT|ENCERR/i;

function importacaoFolhetos(token, fonte, lerDeNovo) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'ofertas');
  fonte = texto_(fonte).toUpperCase();
  if (['FOLHETO', 'MERCAFACIL', 'SCANNTECH'].indexOf(fonte) === -1) fonte = 'FOLHETO';
  var chave = 'folh4_' + fonte + '_' + versaoProdutos_() + '_' + dataIso_(new Date());
  if (!lerDeNovo) {
    var guardado = cacheGrandeLer_(chave);
    if (guardado) { try { return JSON.parse(guardado); } catch (e) { /* lê de novo */ } }
  }
  var r = lerImportacaoFolhetos_(fonte);
  cacheGrandeGuardar_(chave, JSON.stringify(r), FOLHETOS_CACHE_MIN * 60);
  return r;
}

function lerImportacaoFolhetos_(fonte) {
  var ss;
  try { ss = SpreadsheetApp.openById(FOLHETOS_ID); }
  catch (erro) { throw new Error('Não consegui abrir a base de folhetos. Confira se a conta que publicou o portal tem acesso à planilha "01. NOVO FOLHETO DE PROMOÇÕES".'); }
  var hoje = inicioDoDia_(new Date());
  var corte = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - FOLHETOS_DIAS_PASSADOS);
  var grupos;
  if (fonte === 'MERCAFACIL') grupos = gruposMercafacil_(ss, corte);
  else if (fonte === 'SCANNTECH') grupos = gruposScanntech_(ss, corte);
  else grupos = gruposFolheto_(ss, corte);

  // descrição e EAN de cada código pela aba PRODUTOS
  var produtos = lerProdutos_(planilhaPlacas_());
  grupos.forEach(function (g) {
    g.itens.forEach(function (it) {
      var p = produtoDoId_(produtos, it.ean, it.codigo);
      it.naBase = !!p;
      if (p) { it.codigo = p.codigo || it.codigo; it.ean = p.ean || it.ean; it.descBase = p.desc; }
    });
  });
  grupos = grupos.filter(function (g) { return g.itens.length; });
  grupos.sort(function (a, b) { return (b.inicio || '').localeCompare(a.inicio || '') || a.nome.localeCompare(b.nome); });
  return { fonte: fonte, grupos: grupos, lidoEm: agoraTexto_() };
}

// ---------- cache em pedaços (o CacheService aceita até 100 KB por item) ----------
function cacheGrandeLer_(chave) {
  try {
    var cache = CacheService.getScriptCache(), n = cache.get(chave + '_n');
    if (n === null) return null;
    var chaves = [];
    for (var i = 0; i < Number(n); i++) chaves.push(chave + '_' + i);
    var partes = cache.getAll(chaves), texto = '';
    for (var k = 0; k < chaves.length; k++) {
      if (partes[chaves[k]] === undefined || partes[chaves[k]] === null) return null;
      texto += partes[chaves[k]];
    }
    return texto;
  } catch (e) { return null; }
}
function cacheGrandeGuardar_(chave, texto, segundos) {
  try {
    var itens = {}, n = 0, TAM = 45000; // JSON com acento vira \uXXXX ou 2 bytes: 45 mil letras ficam abaixo de 100 KB
    for (var i = 0; i < texto.length; i += TAM) itens[chave + '_' + (n++)] = texto.substring(i, i + TAM);
    itens[chave + '_n'] = String(n);
    CacheService.getScriptCache().putAll(itens, segundos);
  } catch (e) { /* sem cache só fica mais lento */ }
}

// ---------- leitura por nome de coluna (a ordem das colunas pode mudar) ----------
// Lê só as colunas pedidas. Com filtro { coluna, ok(valor) }: primeiro lê só essa coluna e depois só o trecho
// de linhas que interessa (as ações antigas ficam de fora, o que deixa a leitura bem mais rápida).
function tabelaFolhetos_(ss, nomeAba, nomes, filtro) {
  var aba = ss.getSheetByName(nomeAba);
  if (!aba) throw new Error('Não achei a aba ' + nomeAba + ' na base de folhetos.');
  var ultima = aba.getLastRow(), ultimaCol = aba.getLastColumn();
  if (ultima < 2 || ultimaCol < 1) return [];
  // compara sem acento, espaço, "_" ou maiúscula: "INDÚSTRIA", "Industria " e "INDUSTRIA" são a mesma coluna
  var cab = aba.getRange(1, 1, 1, ultimaCol).getValues()[0].map(function (c) { return chaveTexto_(c); });
  var APELIDOS = { INDUSTRIA: ['FORNECEDOR', 'FABRICANTE'] };
  var idx = {};
  nomes.forEach(function (n) {
    var opcoes = [n].concat(APELIDOS[n] || []);
    for (var k = 0; k < opcoes.length; k++) { var i = cab.indexOf(chaveTexto_(opcoes[k])); if (i !== -1) { idx[n] = i; return; } }
  });
  var usados = Object.keys(idx).map(function (n) { return idx[n]; });
  if (!usados.length) return [];
  var c1 = Math.min.apply(null, usados), c2 = Math.max.apply(null, usados);
  var l1 = 2, l2 = ultima, quais = null;
  if (filtro && idx[filtro.coluna] !== undefined) {
    var col = aba.getRange(2, idx[filtro.coluna] + 1, ultima - 1, 1).getValues();
    quais = {}; l1 = 0; l2 = 0;
    for (var i = 0; i < col.length; i++) {
      if (!filtro.ok(col[i][0])) continue;
      quais[i + 2] = true;
      if (!l1) l1 = i + 2;
      l2 = i + 2;
    }
    if (!l1) return [];
  }
  var valores = aba.getRange(l1, c1 + 1, l2 - l1 + 1, c2 - c1 + 1).getValues(), res = [];
  for (var j = 0; j < valores.length; j++) {
    if (quais && !quais[l1 + j]) continue;
    var r = {};
    for (var n in idx) r[n] = valores[j][idx[n] - c1];
    res.push(r);
  }
  return res;
}
function fimValendo_(corte) { return function (v) { var d = data_(v); return !!d && d >= corte; }; }
function isoFolheto_(v) { var d = data_(v); return d ? dataIso_(d) : ''; }
function dinheiroFolheto_(v) { var n = numero_(v); return n > 0 ? dinheiro_(n) : ''; }
function listaFolheto_(v) {
  return (typeof v === 'number' ? v.toFixed(0) : texto_(v)).split(/[,;\s]+/).map(function (x) { return x.replace(/\D/g, ''); }).filter(Boolean);
}
// "01, 02, ... RF101" / "TODAS" / "LJ08" -> "" (todas) ou "08, 12"
function lojasFolheto_(v) {
  var t = texto_(v).toUpperCase();
  if (!t || /TODAS/.test(t)) return '';
  var nums = t.split(/[,;\/\s]+/).map(function (x) { return x.replace(/^LJ/, ''); }).filter(function (x) { return /^\d{1,2}$/.test(x); });
  return nums.length >= 20 ? '' : nums.join(', '); // quase todas = todas
}

// ---------- FOLHETO: ACOES + PROMOCOES ----------
function gruposFolheto_(ss, corte) {
  var acoes = {}, grupos = [];
  tabelaFolhetos_(ss, 'ACOES', ['ID_ACAO', 'TIPO_ACAO', 'NOME_TEMA', 'BANDEIRA', 'LOJAS', 'INICIO', 'FIM', 'STATUS']).forEach(function (a) {
    var id = texto_(a.ID_ACAO), fim = data_(a.FIM);
    if (!id || !fim || fim < corte || /CANCEL|EXCLU/i.test(texto_(a.STATUS))) return;
    var g = { id: id, tipo: texto_(a.TIPO_ACAO), nome: texto_(a.NOME_TEMA), bandeira: texto_(a.BANDEIRA).toUpperCase(),
      inicio: isoFolheto_(a.INICIO), fim: dataIso_(fim), status: texto_(a.STATUS).toUpperCase(), lojas: lojasFolheto_(a.LOJAS), itens: [] };
    acoes[id] = g; grupos.push(g);
  });
  if (!grupos.length) return [];
  tabelaFolhetos_(ss, 'PROMOCOES', ['ID_ACAO', 'COD_INTERNO', 'DESCRICAO_CISS', 'DESCRICAO_ENCARTE', 'PRECO_DE', 'PRECO_CLUBE',
    'PRECO_VENDA_MP', 'PRECO_VENDA_RF', 'PRECO_PROMO', 'STATUS_ITEM', 'SABORES_FRAGRANCIAS'],
    { coluna: 'ID_ACAO', ok: function (v) { return !!acoes[texto_(v)]; } }).forEach(function (p) {
    var g = acoes[texto_(p.ID_ACAO)];
    if (!g || RE_ITEM_FORA.test(texto_(p.STATUS_ITEM))) return;
    var soRf = g.bandeira.indexOf('MEU PRATA') === -1 && g.bandeira.indexOf('REDE FRUTI') !== -1;
    var por = numero_(soRf ? p.PRECO_VENDA_RF : p.PRECO_VENDA_MP) || numero_(p.PRECO_PROMO);
    var clube = numero_(p.PRECO_CLUBE);
    g.itens.push({ codigo: normalizarCodigo_(p.COD_INTERNO), ean: '', descricao: texto_(p.DESCRICAO_CISS), encarte: texto_(p.DESCRICAO_ENCARTE),
      de: dinheiroFolheto_(p.PRECO_DE), por: por > 0 ? dinheiro_(por) : '', clube: clube > 0 && clube !== por ? dinheiro_(clube) : '',
      status: texto_(p.STATUS_ITEM).toUpperCase(), sabores: texto_(p.SABORES_FRAGRANCIAS) });
  });
  return grupos;
}

// ---------- MERCAFÁCIL: um produto por linha (agrupado pelo período) ----------
function gruposMercafacil_(ss, corte) {
  var porPeriodo = {}, grupos = [];
  tabelaFolhetos_(ss, 'MERCAFACIL', ['INICIO', 'FIM', 'STATUS', 'PRECO_1', 'PRECO_2', 'LEVE', 'PAGUE', 'CASHBACK', 'CODIGOS_INTERNOS', 'SKU',
    'EAN', 'PRODUTO', 'CAMPANHA', 'MAX_CLIENTE', 'TIPO_OFERTA', 'LOJAS'], { coluna: 'FIM', ok: fimValendo_(corte) }).forEach(function (m) {
    var fim = data_(m.FIM);
    if (!fim || fim < corte) return;
    if (RE_ITEM_FORA.test(texto_(m.STATUS))) return;
    var inicio = isoFolheto_(m.INICIO), k = inicio + '|' + dataIso_(fim);
    var g = porPeriodo[k];
    if (!g) { g = porPeriodo[k] = { id: k, nome: 'Mercafácil', inicio: inicio, fim: dataIso_(fim), status: '', lojas: '', itens: [] }; grupos.push(g); }
    var p1 = numero_(m.PRECO_1), p2 = numero_(m.PRECO_2);
    var normal = p1 && p2 ? Math.max(p1, p2) : 0, promo = p1 && p2 ? Math.min(p1, p2) : (p1 || p2 || 0);
    var leve = parseInt(m.LEVE, 10), pague = parseInt(m.PAGUE, 10);
    var obs = leve > 0 && pague > 0 ? 'LEVE ' + leve + ' PAGUE ' + pague : (numero_(m.CASHBACK) ? 'CASHBACK ' + texto_(m.CASHBACK) : '');
    var codigos = listaFolheto_(m.CODIGOS_INTERNOS);
    if (!codigos.length) codigos = [normalizarCodigo_(m.SKU)];
    codigos.forEach(function (c, i) {
      g.itens.push({ codigo: c, ean: i === 0 ? normalizarEan_(m.EAN) : '', descricao: texto_(m.PRODUTO), encarte: texto_(m.CAMPANHA),
        de: normal ? dinheiro_(normal) : '', promo: promo ? dinheiro_(promo) : '', obs: obs, limite: limiteDaCelula_(m.MAX_CLIENTE) || '',
        tipo: texto_(m.TIPO_OFERTA), lojas: lojasFolheto_(m.LOJAS), status: texto_(m.STATUS).toUpperCase() });
    });
  });
  return grupos;
}

// ---------- SCANNTECH: uma promoção por linha, vários códigos (agrupado pelo período) ----------
function gruposScanntech_(ss, corte) {
  var porPeriodo = {}, grupos = [];
  tabelaFolhetos_(ss, 'SCANNTECH', ['INICIO', 'FIM', 'STATUS', 'TITULO', 'LIMITE_ITENS', 'CODIGOS_INTERNOS', 'EANS', 'PRECO_ANTIGO',
    'PRECO_NOVO', 'TIPO', 'LOJAS', 'INDUSTRIA'], { coluna: 'FIM', ok: fimValendo_(corte) }).forEach(function (s) {
    var fim = data_(s.FIM);
    if (!fim || fim < corte) return;
    if (RE_ITEM_FORA.test(texto_(s.STATUS))) return;
    var inicio = isoFolheto_(s.INICIO), k = inicio + '|' + dataIso_(fim);
    var g = porPeriodo[k];
    if (!g) { g = porPeriodo[k] = { id: k, nome: 'Scanntech', inicio: inicio, fim: dataIso_(fim), status: '', lojas: '', itens: [] }; grupos.push(g); }
    var titulo = texto_(s.TITULO);
    var leve = titulo.match(/LEVE\s*\d+\s*PAGUE\s*\d+/i);
    var limite = limiteDaCelula_(s.LIMITE_ITENS);
    var codigos = listaFolheto_(s.CODIGOS_INTERNOS), eans = listaFolheto_(s.EANS);
    var lista = codigos.length ? codigos.map(function (c) { return { codigo: c, ean: '' }; }) : eans.map(function (e) { return { codigo: '', ean: e }; });
    lista.forEach(function (x) {
      g.itens.push({ codigo: x.codigo, ean: x.ean, descricao: titulo, encarte: titulo,
        de: dinheiroFolheto_(s.PRECO_ANTIGO), promo: dinheiroFolheto_(s.PRECO_NOVO), obs: leve ? leve[0].toUpperCase() : '',
        limite: limite && limite < 100 ? limite : '', tipo: texto_(s.TIPO), fornecedor: texto_(s.INDUSTRIA).toUpperCase().replace(/\s+/g, ' ') || 'SEM FORNECEDOR', lojas: lojasFolheto_(s.LOJAS), status: texto_(s.STATUS).toUpperCase() });
    });
  });
  return grupos;
}

// Depois de incluir as ofertas do folheto: a DESCRIÇÃO DO ENCARTE vira o nome na placa dos produtos que ainda não têm
// nome salvo (aba DESCRIÇÕES). Produtos que já têm nome não mudam. itens = [{ codigo, ean, nome }]
function nomesDoEncarte(token, itens) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'descricoes');
  return comTrava_(function () {
    var ss = planilhaPlacas_();
    var aba = abaPorPrefixo_(ss, CONFIG.ABA_DESCRICOES);
    if (!aba) return { sucesso: false, mensagem: 'Aba DESCRIÇÕES não existe. Use o menu ⚙️ Preparar a planilha.' };
    var produtos = lerProdutos_(ss), descricoes = lerDescricoes_(ss), agora = agoraTexto_(), novos = [], vistos = {};
    (itens || []).slice(0, 1000).forEach(function (x) {
      var nome = texto_(x.nome).replace(/\s+/g, ' ');
      if (!nome || nome.length > 90) return;
      var p = produtoDoId_(produtos, normalizarEan_(x.ean), normalizarCodigo_(x.codigo));
      if (!p) return;
      var chave = chaveProduto_(p.ean, p.codigo);
      if (!chave || descricoes[chave] || vistos[chave]) return;
      vistos[chave] = true;
      novos.push([p.ean, p.codigo, p.desc, nome, '', agora, usuario.nome].map(textoSeguro_));
    });
    if (novos.length) aba.getRange(aba.getLastRow() + 1, 1, novos.length, 7).setNumberFormat('@').setValues(novos);
    SpreadsheetApp.flush();
    esquecer_('descricoes');
    return { sucesso: true, total: novos.length };
  });
}
