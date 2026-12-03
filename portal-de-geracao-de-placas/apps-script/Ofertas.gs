// =====================================================================
// OFERTAS: leitura da aba OFERTAS e todos os cálculos da placa
// (usado pelo portal e pelo menu da planilha: a placa impressa e a planilha mostram sempre a mesma conta)
// =====================================================================

// ---------------------------------------------------------------------
// RAPIDEZ: o que já foi lido da planilha nesta chamada fica guardado (MEMO_) e não é lido de novo.
// Cada chamada do site começa com o MEMO_ vazio; depois de gravar, esquecer_() apaga o que mudou.
// ---------------------------------------------------------------------
var MEMO_ = {};
function memo_(chave, fn) {
  if (!(chave in MEMO_)) MEMO_[chave] = fn();
  return MEMO_[chave];
}
function esquecer_() {
  for (var i = 0; i < arguments.length; i++) delete MEMO_[arguments[i]];
}

function planilhaPlacas_() {
  return memo_('planilha', function () { return SpreadsheetApp.getActiveSpreadsheet(); });
}

// Acha a aba pelo nome, sem ligar para emoji, acento ou espaço sobrando
function abaPorPrefixo_(planilha, prefixo) {
  var exata = planilha.getSheetByName(prefixo);
  if (exata) return exata;
  var alvo = chaveTexto_(prefixo);
  var abas = memo_('abas', function () { return planilha.getSheets(); });
  for (var i = 0; i < abas.length; i++) {
    if (chaveTexto_(abas[i].getName()).indexOf(alvo) === 0) return abas[i];
  }
  return null;
}

// "DESCRIÇÕES 🟢" -> "DESCRICOES"
function chaveTexto_(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Lê todas as ofertas já calculadas. Linhas vazias são puladas (não viram placa em branco).
function lerOfertas_() {
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_OFERTAS);
  if (!aba) throw new Error('Não achei a aba "' + CONFIG.ABA_OFERTAS + '". Use o menu 🚀 MEU PRATA › Preparar a planilha.');

  var ultima = aba.getLastRow();
  if (ultima < 2) return [];
  // planilha criada antes da coluna LIMITE pode ter menos colunas: completa com vazio
  var largura = Math.min(TOTAL_COLUNAS_OFERTAS, aba.getMaxColumns());
  var dados = aba.getRange(2, 1, ultima - 1, largura).getValues();
  dados.forEach(function (l) { while (l.length < TOTAL_COLUNAS_OFERTAS) l.push(''); });
  // EXCETO é texto: "100%" digitado na planilha vira o número 1; lê como aparece na célula
  if (largura > COL.EXCETO && dados.some(function (l) { return typeof l[COL.EXCETO] === 'number'; })) {
    var excetoTexto = aba.getRange(2, COL.EXCETO + 1, ultima - 1, 1).getDisplayValues();
    dados.forEach(function (l, i) { if (typeof l[COL.EXCETO] === 'number') l[COL.EXCETO] = excetoTexto[i][0]; });
  }

  var ctx = {
    produtos: lerProdutos_(ss),
    descricoes: lerDescricoes_(ss),
    modelos: lerNomesModelos_(ss),
    hoje: inicioDoDia_(new Date())
  };
  ctx.amanha = new Date(ctx.hoje.getFullYear(), ctx.hoje.getMonth(), ctx.hoje.getDate() + 1);
  var lista = [];
  for (var i = 0; i < dados.length; i++) {
    var oferta = montarOferta_(dados[i], i + 2, ctx);
    if (oferta) lista.push(oferta);
  }
  return lista;
}

// PRODUTOS -> { porEan: {ean: produto}, porCodigo: {codigo: produto}, lista: [...] }
// A base (15 mil produtos) fica guardada no cache do Apps Script por 6 h: a busca de produto não lê a aba toda vez.
// Quando a base é enviada de novo pelo site, o cache é trocado (ver substituirProdutos).
function lerProdutos_(ss) {
  return memo_('produtos', function () {
    var res = { porEan: {}, porCodigo: {}, lista: [] };
    var linhas = produtosDoCache_();
    if (!linhas) {
      linhas = [];
      var aba = abaPorPrefixo_(ss || planilhaPlacas_(), CONFIG.ABA_PRODUTOS);
      if (aba && aba.getLastRow() >= 2) {
        var dados = aba.getRange(2, 1, aba.getLastRow() - 1, 4).getValues();
        for (var i = 0; i < dados.length; i++) {
          var codigo = normalizarCodigo_(dados[i][COL_PROD.CODIGO]), ean = normalizarEan_(dados[i][COL_PROD.EAN]);
          var desc = texto_(dados[i][COL_PROD.DESCRICAO]).toUpperCase(), estoque = numero_(dados[i][COL_PROD.ESTOQUE]);
          if (!desc || (!ean && !codigo)) continue;
          linhas.push([codigo, ean, desc, estoque === null ? '' : estoque]);
        }
      }
      guardarProdutosNoCache_(linhas);
    }
    for (var j = 0; j < linhas.length; j++) {
      var l = linhas[j];
      var p = { codigo: String(l[0]), ean: String(l[1]), desc: String(l[2]), estoque: l[3] === '' || l[3] === null ? null : Number(l[3]) };
      res.lista.push(p);
      if (p.ean && !res.porEan[p.ean]) res.porEan[p.ean] = p;
      if (p.codigo && !res.porCodigo[p.codigo]) res.porCodigo[p.codigo] = p;
    }
    return res;
  });
}

// O cache guarda no máximo 100 KB por item: a base vai em pedaços ("codigo\tean\tdesc\testoque" por linha)
var CACHE_PRODUTOS_HORAS = 6;
function versaoProdutos_() {
  return PropertiesService.getScriptProperties().getProperty('PRODUTOS_VERSAO') || '0';
}
function produtosDoCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var prefixo = 'prod_' + versaoProdutos_() + '_';
    var nTexto = cache.get(prefixo + 'n');
    if (nTexto === null) return null;
    var n = Number(nTexto);
    var chaves = [];
    for (var i = 0; i < n; i++) chaves.push(prefixo + i);
    var partes = n ? cache.getAll(chaves) : {};
    var texto = '';
    for (var k = 0; k < n; k++) {
      if (partes[prefixo + k] === undefined || partes[prefixo + k] === null) return null; // um pedaço saiu do cache: lê a aba
      texto += partes[prefixo + k];
    }
    return texto ? texto.split('\n').map(function (l) { return l.split('\t'); }) : [];
  } catch (erro) {
    return null;
  }
}
function guardarProdutosNoCache_(linhas) {
  try {
    var prefixo = 'prod_' + versaoProdutos_() + '_';
    var texto = linhas.map(function (l) { return l.map(function (v) { return String(v).replace(/[\t\n]/g, ' '); }).join('\t'); }).join('\n');
    var itens = {}, n = 0, TAM = 80000; // letras com acento ocupam 2 bytes: 80 mil letras ficam abaixo dos 100 KB
    for (var i = 0; i < texto.length; i += TAM) itens[prefixo + (n++)] = texto.substring(i, i + TAM);
    itens[prefixo + 'n'] = String(n);
    CacheService.getScriptCache().putAll(itens, CACHE_PRODUTOS_HORAS * 3600);
  } catch (erro) {
    // sem cache só fica mais lento
  }
}
// chamado quando a base de produtos muda: a próxima leitura vem da aba (e regrava o cache)
function produtosMudaram_() {
  PropertiesService.getScriptProperties().setProperty('PRODUTOS_VERSAO', String(Date.now()));
  esquecer_('produtos');
}

// DESCRIÇÕES -> { ean: { nome, familia, linha } }
function lerDescricoes_(ss) {
  return memo_('descricoes', function () { return lerDescricoesDaAba_(ss || planilhaPlacas_()); });
}
function lerDescricoesDaAba_(ss) {
  var mapa = {};
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_DESCRICOES);
  if (!aba || aba.getLastRow() < 2) return mapa;
  var dados = aba.getRange(2, 1, aba.getLastRow() - 1, 7).getValues();
  for (var i = 0; i < dados.length; i++) {
    var ean = normalizarEan_(dados[i][COL_DESC.EAN]) || ('C' + normalizarCodigo_(dados[i][COL_DESC.CODIGO]));
    var nome = texto_(dados[i][COL_DESC.NOME_PLACA]); // como foi digitado (aceita minúsculas)
    if (ean === 'C' || !nome) continue;
    mapa[ean] = { nome: nome, familia: texto_(dados[i][COL_DESC.FAMILIA]).toUpperCase(), linha: i + 2 };
  }
  return mapa;
}

// produto da base pelo EAN ou pelo código interno (aceita o código na coluna do EAN e o contrário)
function produtoDoId_(produtos, ean, codigo) {
  return (ean && (produtos.porEan[ean] || produtos.porCodigo[normalizarCodigo_(ean)])) ||
    (codigo && (produtos.porCodigo[codigo] || produtos.porEan[normalizarEan_(codigo)])) || null;
}

// chave usada na aba DESCRIÇÕES: o EAN, ou "C" + código interno quando o produto não tem EAN
function chaveProduto_(ean, codigo) {
  return ean || (codigo ? 'C' + codigo : '');
}

// Uma linha da aba OFERTAS -> oferta pronta para a placa (ou null se a linha estiver vazia)
function montarOferta_(l, linha, ctx) {
  var descA = texto_(l[COL.PRODUTO]).toUpperCase();
  var ean = normalizarEan_(l[COL.EAN]);
  var codigo = normalizarCodigo_(l[COL.CODIGO]);
  var de = numero_(l[COL.PRECO_DE]);
  var por = numero_(l[COL.PRECO_POR]);
  var clube = numero_(l[COL.CLUBE]);
  if (!descA && !ean && !codigo && !por && !clube) return null;

  var prod = produtoDoId_(ctx.produtos, ean, codigo);
  if (prod) { ean = ean || prod.ean; codigo = codigo || prod.codigo; }
  var descProduto = (prod && prod.desc) || descA;
  var chaveProd = chaveProduto_(ean, codigo);
  var salva = chaveProd ? ctx.descricoes[chaveProd] : null;
  var descAutomatica = descricaoParaPlaca_(descProduto);

  var medida = extrairMedida_(descProduto) || (salva && extrairMedida_(salva.nome));
  var precoMedida = calcularPrecoMedida_(por, medida);
  var precoMedidaClube = clube ? calcularPrecoMedida_(clube, medida) : null; // a placa destaca o preço clube

  var inicio = data_(l[COL.INICIO]);
  var fim = data_(l[COL.FIM]);
  var situacao = 'sem data';
  if (fim && fim < ctx.hoje) situacao = 'vencida';
  else if (inicio && inicio > ctx.hoje) situacao = 'futura';
  else if (inicio || fim) situacao = 'vigente';

  var modelo = separarNomeModelo_(l[COL.MODELO]).campanha; // coluna MODELO = campanha ("A4 - X" também vale)
  var nome = salva ? salva.nome : descAutomatica;

  var alertas = [];
  // CLUBE: o preço grande é o do Clube e o cinza é o DE (o POR pode ficar vazio)
  if (!por && !clube) alertas.push({ tipo: 'erro', texto: 'Sem preço POR (coluna F).' });
  if (de && por && por >= de) alertas.push({ tipo: 'erro', texto: 'O preço POR não é menor que o DE.' });
  if (clube && de && clube >= de) alertas.push({ tipo: 'erro', texto: 'O preço CLUBE não é menor que o DE.' });
  else if (clube && !de && por && clube >= por) alertas.push({ tipo: 'erro', texto: 'O preço CLUBE não é menor que o POR.' });
  if (!ean && !codigo) alertas.push({ tipo: 'aviso', texto: 'Sem EAN e sem código: o nome não fica salvo para o produto.' });
  else if (!prod) alertas.push({ tipo: 'aviso', texto: 'Produto não encontrado na aba PRODUTOS.' });
  if (prod && prod.estoque !== null && prod.estoque <= 0) alertas.push({ tipo: 'aviso', texto: 'Produto sem estoque na aba PRODUTOS.' });
  if (!descProduto) alertas.push({ tipo: 'erro', texto: 'Sem descrição do produto.' });
  if (!medida) alertas.push({ tipo: 'aviso', texto: 'Gramatura não encontrada na descrição: a placa sai sem o preço por L/kg.' });
  if (!inicio || !fim) alertas.push({ tipo: 'aviso', texto: 'Falta a data de início ou de fim.' });
  if (situacao === 'vencida') alertas.push({ tipo: 'aviso', texto: 'Oferta vencida em ' + dataCurta_(fim) + '.' });
  if (modelo && !ctx.modelos[chaveTexto_(modelo)]) alertas.push({ tipo: 'aviso', texto: 'Modelo da placa "' + modelo + '" não está cadastrado: usa o modelo padrão.' });
  if (nome.length > 48) alertas.push({ tipo: 'aviso', texto: 'Nome longo: confira na prévia.' });

  return {
    linha: linha,
    chave: (chaveProd || 'L' + linha) + '|' + linha,
    // como a linha está na planilha (o portal manda de volta para conferir antes de alterar/excluir)
    original: { ean: normalizarEan_(l[COL.EAN]), codigo: normalizarCodigo_(l[COL.CODIGO]), produto: descA },
    produtoDigitado: descA,
    limite: limiteDaCelula_(l[COL.LIMITE]),
    lojas: lojasDaCelula_(l[COL.LOJAS]).lojas,   // [] = todas as lojas
    ajuste: ajusteDaCelula_(l[COL.AJUSTE]),       // tamanho e posição do preço nesta placa
    obs: textoObs_(l[COL.OBS]),                    // observação na faixa amarela (até 3 linhas)
    comecaAmanha: !!(inicio && inicio.getTime() === ctx.amanha.getTime()),
    clube: clube ? dinheiro_(clube) : '', clubeNum: clube,
    precoMedidaClube: precoMedidaClube,
    exceto: texto_(l[COL.EXCETO]).replace(/^EXCETO\s*:?\s*/i, ''), // "EXCETO ULTRA PARADISE" ou só "ULTRA PARADISE"
    deNum: de, porNum: por,
    incluidoEm: dataHoraTexto_(l[COL.INCLUIDO]), incluidoPor: texto_(l[COL.INCLUIDO_POR]),
    inicioIso: inicio ? dataIso_(inicio) : '',
    fimIso: fim ? dataIso_(fim) : '',
    chaveProduto: chaveProd,      // EAN (ou C+código): é por ela que o nome fica salvo na aba DESCRIÇÕES
    // a mesma placa: se mudar produto, validade, preço ou campanha, a placa volta a ficar pendente para as lojas
    idPlaca: [chaveProd || descA, inicio ? dataIso_(inicio) : '', fim ? dataIso_(fim) : '', de || '', por || '', clube || '', chaveTexto_(modelo)].join('|') + (texto_(l[COL.OBS]) ? '|' + chaveTexto_(l[COL.OBS]) : '') + (limiteDaCelula_(l[COL.LIMITE]) ? '|L' + limiteDaCelula_(l[COL.LIMITE]) : ''),
    ean: ean,
    codigo: codigo,
    plataforma: texto_(l[COL.PLATAFORMA]).toUpperCase(),
    promo: texto_(l[COL.PROMO]),
    modelo: modelo && ctx.modelos[chaveTexto_(modelo)] ? ctx.modelos[chaveTexto_(modelo)] : '',
    descProduto: descProduto,
    descSalva: salva ? salva.nome : '',   // nome salvo na aba DESCRIÇÕES (vazio = automático)
    familia: salva ? salva.familia : '',
    descAutomatica: descAutomatica,
    de: de ? dinheiro_(de) : '',
    por: por ? dinheiro_(por) : '',
    temDe: !!(de && por && de > por),
    inicio: inicio ? dataCurta_(inicio) : '',
    fim: fim ? dataCurta_(fim) : '',
    validade: textoValidade_(inicio, fim),
    medida: medida || null,
    precoMedida: precoMedida,
    situacao: situacao,
    estoque: prod ? prod.estoque : null,
    alertas: alertas
  };
}

// ---------------------------------------------------------------------
// GRAMATURA E PREÇO POR UNIDADE DE MEDIDA
// Entende: 510ML · 1L · 2L · 395GR · 90G · 1,5KG · 2X2L · 12X350ML · 500ML C/12 · C/100 · KG (granel) · 30M
//          folhas: 60 FOLHAS · 2X60FLS · 2 ROLOS 60 FOLHAS (papel toalha, guardanapo) · rolos: 12 ROLOS 30M
// ---------------------------------------------------------------------
var UNIDADES_ = {
  ML: { base: 'ml', fator: 1 }, L: { base: 'ml', fator: 1000 },
  G: { base: 'g', fator: 1 }, GR: { base: 'g', fator: 1 }, GRS: { base: 'g', fator: 1 }, KG: { base: 'g', fator: 1000 },
  UN: { base: 'un', fator: 1 }, UND: { base: 'un', fator: 1 }, UNID: { base: 'un', fator: 1 },
  M: { base: 'm', fator: 1 }, MT: { base: 'm', fator: 1 }, MTS: { base: 'm', fator: 1 },
  FL: { base: 'fl', fator: 1 }, FLS: { base: 'fl', fator: 1 }, FOLHA: { base: 'fl', fator: 1 }, FOLHAS: { base: 'fl', fator: 1 }
};
var REGEX_UNIDADE_ = '(ML|L|KG|GRS|GR|G|UNID|UND|UN|MTS|MT|M|FOLHAS|FOLHA|FLS|FL)';

function extrairMedida_(descricao) {
  var t = ' ' + String(descricao || '').toUpperCase()
    // "1,150GR" / "1.150ML" = 1150 g / 1150 ml (separador de milhar), e não 1,15 g
    .replace(/(\d)[.,](\d{3})(?=\s*(?:GRAMAS?|GRS|GR|G|ML)(?![A-Z]))/g, '$1$2')
    .replace(/(\d),(\d)/g, '$1.$2') + ' ';

  // 1) multipack: 2X2L · 12X350ML · 3 X 90G
  var m = t.match(new RegExp('(\\d+)\\s*X\\s*(\\d+(?:\\.\\d+)?)\\s*' + REGEX_UNIDADE_ + '(?![A-Z])'));
  if (m) return montarMedida_(parseInt(m[1], 10) * parseFloat(m[2]), m[3]);

  // 2) medida simples, multiplicada pelo pacote quando houver (500ML C/12 · 90G PACK 6)
  m = t.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + REGEX_UNIDADE_ + '(?![A-Z])'));
  var pacote = t.match(/(?:\bC\/|\bCOM\s+|\bPACK\s*C?\/?\s*|\bLEVE\s+)(\d+)\b/) || t.match(/\b(\d+)\s*(?:ROLOS?|RLS?)\b/); // C/12 · 2 ROLOS
  if (m) {
    var qtd = parseFloat(m[1]);
    if (pacote && UNIDADES_[m[2]].base !== 'un') qtd = qtd * parseInt(pacote[1], 10);
    return montarMedida_(qtd, m[2]);
  }

  // 3) só a quantidade de itens: ALGODAO C/100 · APARELHO C/2
  if (pacote) return montarMedida_(parseInt(pacote[1], 10), 'UN');

  // 4) vendido por quilo: "F PEPINO PRETO KG"
  if (/\bKG\b/.test(t)) return montarMedida_(1, 'KG');
  return null;
}

function montarMedida_(quantidade, unidade) {
  var u = UNIDADES_[unidade];
  if (!u || !(quantidade > 0)) return null;
  var q = Math.round(quantidade * u.fator * 1000) / 1000;
  var texto;
  if (u.base === 'ml') texto = q >= 1000 ? numeroCurto_(q / 1000) + ' L' : numeroCurto_(q) + ' ml';
  else if (u.base === 'g') texto = q >= 1000 ? numeroCurto_(q / 1000) + ' kg' : numeroCurto_(q) + ' g';
  else if (u.base === 'un') texto = numeroCurto_(q) + ' un';
  else if (u.base === 'fl') texto = numeroCurto_(q) + ' folhas';
  else texto = numeroCurto_(q) + ' m';
  return { quantidade: q, base: u.base, texto: texto };
}

function calcularPrecoMedida_(preco, medida) {
  if (!preco || !medida || !medida.quantidade) return null;
  var valor, sufixo, rotulo;
  if (medida.base === 'ml') { valor = preco / (medida.quantidade / 1000); sufixo = '/L'; rotulo = 'PREÇO POR LITRO'; }
  else if (medida.base === 'g') { valor = preco / (medida.quantidade / 1000); sufixo = '/kg'; rotulo = 'PREÇO POR KG'; }
  else if (medida.base === 'un') {
    if (medida.quantidade <= 1) return null; // 1 unidade: o preço por unidade é o próprio preço
    valor = preco / medida.quantidade; sufixo = '/un'; rotulo = 'PREÇO POR UNIDADE';
  } else if (medida.base === 'fl') {
    if (medida.quantidade <= 1) return null;
    valor = preco / medida.quantidade; sufixo = '/fl'; rotulo = 'PREÇO POR FOLHA';
  } else { valor = preco / medida.quantidade; sufixo = '/m'; rotulo = 'PREÇO POR METRO'; }
  // valores bem pequenos (folha, unidade de pacotão) ficam com 3 casas: R$ 0,042/fl
  var texto = valor < 0.1 ? (Math.round(valor * 1000) / 1000).toFixed(3).replace('.', ',') : dinheiro_(valor);
  return { valor: texto, sufixo: sufixo, rotulo: rotulo };
}

// ---------------------------------------------------------------------
// TEXTOS DA PLACA
// ---------------------------------------------------------------------

// Nome automático para a placa (quando o produto ainda não tem nome salvo na aba DESCRIÇÕES)
function descricaoParaPlaca_(descricao) {
  return String(descricao || '').toUpperCase()
    .replace(/\b\d+\s*%\s*(DESC|DSC|DESCONTO|GRTS|GRATIS|GRÁTIS|OFF)\b\.?/g, '') // "10% DSC", "20% GRTS"
    .replace(/\bLT\b/g, 'LATA')
    .replace(/\bLN\b/g, 'LONG NECK')
    .replace(/\s+/g, ' ')
    .trim();
}

// Família de um produto = descrição até a gramatura ("ENERG MONSTER 473ML ULTRA VIOLET" -> "ENERG MONSTER 473ML").
// Produtos da mesma família (sabores, aromas, fragrâncias) podem usar o mesmo nome na placa.
function familiaDoProduto_(descricao) {
  var t = String(descricao || '').toUpperCase().replace(/\s+/g, ' ').trim();
  var m = t.match(new RegExp('^(.*?\\d+(?:[.,]\\d+)?\\s*' + REGEX_UNIDADE_ + ')(?![A-Z])'));
  if (m && m[1].split(' ').length >= 2) return m[1].trim();
  return t.split(' ').slice(0, 3).join(' '); // sem gramatura: as 3 primeiras palavras
}

function textoValidade_(inicio, fim) {
  if (inicio && fim) return 'OFERTAS DE ' + dataCurta_(inicio) + ' A ' + dataCurta_(fim) + ' OU ENQUANTO DURAREM OS ESTOQUES';
  if (fim) return 'OFERTAS VÁLIDAS ATÉ ' + dataCurta_(fim) + ' OU ENQUANTO DURAREM OS ESTOQUES';
  return 'OFERTAS VÁLIDAS ENQUANTO DURAREM OS ESTOQUES';
}

// ---------------------------------------------------------------------
// CONVERSÕES (aceitam o que vier da planilha: número, texto "3,39", "R$ 3,39", data ou "21/10/2026")
// ---------------------------------------------------------------------
function texto_(v) {
  return (v === null || v === undefined) ? '' : String(v).replace(/\s+/g, ' ').trim();
}

function numero_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = texto_(v).replace(/R\$/gi, '').replace(/\s/g, '');
  if (!s) return null;
  if (s.indexOf(',') !== -1) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function normalizarEan_(v) {
  var s = (typeof v === 'number') ? v.toFixed(0) : texto_(v);
  return s.replace(/\D/g, '').replace(/^0+/, '');
}

function normalizarCodigo_(v) {
  var s = (typeof v === 'number') ? v.toFixed(0) : texto_(v);
  return s.replace(/\s/g, '').replace(/^0+(?=\w)/, '').toUpperCase();
}

function data_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? null : inicioDoDia_(v);
  var iso = texto_(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); // vindo do portal
  if (iso) return new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
  var m = texto_(v).match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  var ano = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
  if (ano < 100) ano += 2000;
  return new Date(ano, parseInt(m[2], 10) - 1, parseInt(m[1], 10));
}

function inicioDoDia_(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Limite por cliente: 3 / "3" / "3 UN" -> 3 · vazio ou inválido -> 0 (sem limite)
function limiteDaCelula_(v) {
  var n = parseInt(texto_(v).replace(/\D/g, ''), 10);
  return n > 0 && n < 1000 ? n : 0;
}

// ---------------------------------------------------------------------
// LOJAS: o login da loja no Portal tem o número dela ("MEU PRATA 08", "REDE FRUTI 03")
// ---------------------------------------------------------------------
// "MEU PRATA 08" · "meu prata 8" · "MP08" · "Rede Fruti 3" · "RF 03" -> "MEU PRATA 08" / "REDE FRUTI 03" · não é loja -> ''
function lojaDoTexto_(texto) {
  var m = chaveTexto_(texto).match(/^(MEUPRATA|MP|REDEFRUTI|FRUTI|RF)(?:LOJA)?0*(\d{1,3})$/);
  if (!m) return '';
  return (/^(MEUPRATA|MP)$/.test(m[1]) ? 'MEU PRATA ' : 'REDE FRUTI ') + ('0' + parseInt(m[2], 10)).slice(-2);
}

// Lojas que existem: a loja de cada login do Portal, do jeito que a tela 🔐 Acessos define
// (vazio = pelo número do login · NÃO = não é loja, ex.: escritório com número no login · ou a loja escrita)
function lojasDoLogin_() {
  return memo_('lojas', function () {
    var acessos = {};
    try { acessos = lerAcessos_(); } catch (erro) {}
    var lojas = {};
    loginsDoPortal_().forEach(function (nome) {
      var p = acessos[normalizarUsuario(nome)];
      var l = p ? lojaDaLinhaAcesso_(p, nome) : lojaDoTexto_(nome);
      if (l) lojas[l] = true;
    });
    return Object.keys(lojas).sort();
  });
}
// logins da aba LOGIN do Portal (guardado 30 min)
function loginsDoPortal_() {
  return memo_('loginsPortal', function () {
    var cache = CacheService.getScriptCache();
    try { var salvo = cache.get('logins_portal'); if (salvo) return JSON.parse(salvo); } catch (erro) {}
    var lista = [];
    try {
      var aba = planilhaLogin_().getSheetByName('LOGIN');
      if (aba && aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues().forEach(function (l) { var u = texto_(l[0]); if (u) lista.push(u); });
    } catch (erro) { return []; }
    try { cache.put('logins_portal', JSON.stringify(lista), 1800); } catch (erro) {}
    return lista;
  });
}

// célula LOJAS -> { lojas: ['MEU PRATA 08', ...] ([] = todas), erro }
// aceita "TODAS", nomes completos, "MP 08" / "RF 03" ou só o número ("08, 12": Meu Prata; se só existir na Rede Fruti, ela)
function lojasDaCelula_(v, conferir) {
  var t = texto_(v);
  if (!t || /^TODAS?( AS LOJAS)?$/i.test(t)) return { lojas: [] };
  var conhecidas = conferir ? lojasDoLogin_() : null, lojas = [], erros = [];
  t.split(/[,;\/|\n]+/).forEach(function (parte) {
    parte = texto_(parte);
    if (!parte) return;
    var loja = lojaDoTexto_(parte);
    if (!loja && /^\d{1,3}$/.test(parte)) {
      var num = ('0' + parseInt(parte, 10)).slice(-2);
      loja = 'MEU PRATA ' + num;
      if (conhecidas && conhecidas.length && conhecidas.indexOf(loja) === -1 && conhecidas.indexOf('REDE FRUTI ' + num) !== -1) loja = 'REDE FRUTI ' + num;
    }
    if (!loja) { erros.push(parte); return; }
    if (conhecidas && conhecidas.length && conhecidas.indexOf(loja) === -1) { erros.push(parte); return; }
    if (lojas.indexOf(loja) === -1) lojas.push(loja);
  });
  return { lojas: lojas, erro: erros.length ? 'Loja não encontrada: ' + erros.join(', ') + ' (use o nome do login, ex.: MEU PRATA 08).' : '' };
}

// O que a loja vê: ofertas dela (ou de todas as lojas), sem erro, valendo hoje ou começando amanhã
function ofertasDaLoja_(ofertas, loja) {
  return ofertas.filter(function (o) {
    if (o.lojas.length && o.lojas.indexOf(loja) === -1) return false;
    if (o.alertas.some(function (a) { return a.tipo === 'erro'; })) return false;
    return o.situacao === 'vigente' || o.comecaAmanha;
  });
}

// AJUSTE DA PLACA: "110;0;-2;0;1;90;0;3;2;1" -> { escala: 110, dx: 0, dy: -2, ux: 0, uy: 1, te: 90, tx: 0, ty: 3, tl: 2, tm: 1 }
// (tamanho do preço em %; posição do preço; posição do preço por kg/L/un; tamanho do nome em %; posição do nome;
//  linhas do nome: 0 = automático — posições em % da largura da placa;
//  depois a FAIXA amarela: tamanho em %, posição e linhas: 0 = como foi digitado, 1 = tudo numa linha, 2 = quebra em 2)
var CAMPOS_AJUSTE_ = ['escala', 'dx', 'dy', 'ux', 'uy', 'te', 'tx', 'ty', 'tl', 'tm', 'fe', 'fx', 'fy', 'fl'];
var AJUSTE_NEUTRO_ = [100, 0, 0, 0, 0, 100, 0, 0, 0, 0, 100, 0, 0, 0];
function ajusteDaCelula_(v) {
  var p = texto_(v).split(/[;|]/).map(function (x) { return parseFloat(String(x).replace(',', '.')); });
  var pct = function (x) { return x >= 50 && x <= 200 ? x : 100; };
  var lim = function (x) { return isFinite(x) ? Math.max(-40, Math.min(40, x)) : 0; };
  var linhas = p[8] >= 1 && p[8] <= 4 ? Math.round(p[8]) : 0;
  var medida = p[9] === 1 || p[9] === 2 ? p[9] : 0; // peso/litragem do nome: 0 = última linha se couber, 1 = sempre embaixo, 2 = junto
  var linhasFaixa = p[13] === 1 || p[13] === 2 ? p[13] : 0;
  return { escala: pct(p[0]), dx: lim(p[1]), dy: lim(p[2]), ux: lim(p[3]), uy: lim(p[4]), te: pct(p[5]), tx: lim(p[6]), ty: lim(p[7]), tl: linhas, tm: medida,
           fe: pct(p[10]), fx: lim(p[11]), fy: lim(p[12]), fl: linhasFaixa };
}
function textoDoAjuste_(a) {
  a = a || {};
  a = ajusteDaCelula_(CAMPOS_AJUSTE_.map(function (k) { return a[k]; }).join(';'));
  var v = CAMPOS_AJUSTE_.map(function (k) { return a[k]; });
  while (v.length > 5 && v[v.length - 1] === AJUSTE_NEUTRO_[v.length - 1]) v.pop(); // o que não mexeu no fim fica de fora (como antes)
  return v.length === 5 && v.every(function (x, i) { return x === AJUSTE_NEUTRO_[i]; }) ? '' : v.join(';');
}

// OBSERVAÇÃO NA PLACA: até 3 linhas (Enter no site, Alt+Enter na célula do Excel), até 60 letras cada
function textoObs_(v) {
  return String(v === null || v === undefined ? '' : v).split(/\r?\n/).map(texto_).filter(Boolean).slice(0, 3).map(function (l) { return l.slice(0, 60); }).join('\n');
}

// garante que a aba tem pelo menos n colunas (planilhas criadas antes de uma coluna nova)
function garantirColunas_(aba, n) {
  if (aba.getMaxColumns() < n) aba.insertColumnsAfter(aba.getMaxColumns(), n - aba.getMaxColumns());
}

// 2026-10-21 (formato do campo de data do navegador)
function dataIso_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function dataCurta_(d) {
  return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
}

// 2.989999 -> "2,99"
function dinheiro_(n) {
  return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');
}

// 1.5 -> "1,5" · 510 -> "510"
function numeroCurto_(n) {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}
