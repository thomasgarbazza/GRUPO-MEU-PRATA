// =====================================================================
// NOME DA PLACA POR PRODUTO (aba DESCRIÇÕES)
// O nome fica salvo pelo EAN (ou pelo código interno, quando não há EAN) e vale para todas as ofertas
// daquele produto. Sabores/aromas/fragrâncias da mesma família podem receber o mesmo nome de uma vez.
// =====================================================================
var MAX_RESULTADOS_BUSCA = 60;

// Busca na aba PRODUTOS por código interno, EAN ou pedaço da descrição (todas as palavras precisam aparecer)
function buscarProdutos(token, termo) {
  usuarioDaSessao_(token);
  var ss = planilhaPlacas_();
  var produtos = lerProdutos_(ss).lista;
  var descricoes = lerDescricoes_(ss);
  var t = texto_(termo).toUpperCase();
  if (t.length < 2) return { produtos: [], total: 0 };

  // só números: código interno ou EAN (EAN também pelo começo, com 4 dígitos ou mais)
  var soNumeros = /^\d+$/.test(t);
  var numero = t.replace(/^0+/, '');
  var palavras = t.normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean);
  var achados = [];
  for (var i = 0; i < produtos.length; i++) {
    var p = produtos[i];
    var ok;
    if (soNumeros) ok = p.ean === numero || p.codigo === numero || (numero.length >= 4 && p.ean.indexOf(numero) === 0);
    else {
      var desc = p.desc.normalize('NFD').replace(/[̀-ͯ]/g, '');
      ok = palavras.every(function (w) { return desc.indexOf(w) !== -1; });
    }
    if (ok) achados.push(p);
  }
  // código/EAN exato primeiro
  achados.sort(function (a, b) { return (b.codigo === numero || b.ean === numero ? 1 : 0) - (a.codigo === numero || a.ean === numero ? 1 : 0); });
  return {
    total: achados.length,
    produtos: achados.slice(0, MAX_RESULTADOS_BUSCA).map(function (p) { return produtoParaTela_(p, descricoes); })
  };
}

// Nomes de placa já cadastrados (aba DESCRIÇÕES), os mais recentes primeiro
var MAX_DESCRICOES_LISTA = 3000;
function listarDescricoesSalvas(token) {
  usuarioDaSessao_(token);
  var aba = abaPorPrefixo_(planilhaPlacas_(), CONFIG.ABA_DESCRICOES);
  if (!aba || aba.getLastRow() < 2) return { total: 0, lista: [] };
  var lista = [];
  var produtos = lerProdutos_(planilhaPlacas_()); // código, EAN e descrição vêm da base atual (aba PRODUTOS)
  aba.getRange(2, 1, aba.getLastRow() - 1, 7).getValues().forEach(function (l, i) {
    var ean = normalizarEan_(l[COL_DESC.EAN]), codigo = normalizarCodigo_(l[COL_DESC.CODIGO]);
    var nome = texto_(l[COL_DESC.NOME_PLACA]);
    if (!nome || (!ean && !codigo)) return;
    var chave = chaveProduto_(ean, codigo);
    var p = (ean && produtos.porEan[ean]) || (codigo && produtos.porCodigo[codigo]) || null;
    lista.push({ chave: chave, ean: p ? p.ean || ean : ean, codigo: p ? p.codigo || codigo : codigo,
      produto: p ? p.desc : texto_(l[COL_DESC.PRODUTO]).toUpperCase(), naBase: !!p, nome: nome,
      familia: texto_(l[COL_DESC.FAMILIA]).toUpperCase(), atualizado: dataHoraTexto_(l[COL_DESC.ATUALIZADO]), por: texto_(l[COL_DESC.POR]), linha: i + 2 });
  });
  lista.reverse(); // as últimas linhas da aba são as mais recentes
  return { total: lista.length, lista: lista.slice(0, MAX_DESCRICOES_LISTA) };
}

function produtoParaTela_(p, descricoes) {
  var chave = chaveProduto_(p.ean, p.codigo);
  var salva = descricoes[chave];
  return {
    chave: chave, ean: p.ean, codigo: p.codigo, desc: p.desc, estoque: p.estoque,
    nomeSalvo: salva ? salva.nome : '',
    nomeAutomatico: descricaoParaPlaca_(p.desc),
    familia: familiaDoProduto_(p.desc)
  };
}

// Todos os produtos da mesma família de um produto (para usar o mesmo nome em todos os sabores)
function buscarFamilia(token, chaveProd, familiaDigitada) {
  usuarioDaSessao_(token);
  var ss = planilhaPlacas_();
  var produtos = lerProdutos_(ss);
  var descricoes = lerDescricoes_(ss);

  var base = buscarProdutoPorChave_(produtos, chaveProd);
  var familia = texto_(familiaDigitada).toUpperCase() || (base ? familiaDoProduto_(base.desc) : '');
  if (!familia) return { familia: '', produtos: [] };

  var lista = [], vistos = {};
  var incluir = function (p) {
    var c = chaveProduto_(p.ean, p.codigo);
    if (!c || vistos[c]) return;
    vistos[c] = true;
    lista.push(produtoParaTela_(p, descricoes));
  };
  if (base) incluir(base);
  produtos.lista.forEach(function (p) { if (p.desc.indexOf(familia) === 0) incluir(p); });
  // produtos já marcados com essa família na aba DESCRIÇÕES (mesmo que a descrição seja diferente)
  Object.keys(descricoes).forEach(function (c) {
    if (descricoes[c].familia !== familia) return;
    var p = buscarProdutoPorChave_(produtos, c);
    if (p) incluir(p);
  });
  return { familia: familia, produtos: lista.slice(0, 200), total: lista.length };
}

function buscarProdutoPorChave_(produtos, chave) {
  chave = String(chave || '');
  if (!chave) return null;
  if (chave.charAt(0) === 'C') return produtos.porCodigo[chave.slice(1)] || null;
  return produtos.porEan[chave] || null;
}

// Grava o nome da placa para um ou vários produtos (chaves = EAN ou "C"+código).
// nome vazio = volta para o nome automático.
function salvarNomeProduto(token, chaves, nome, familia) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'descricoes');
  nome = texto_(nome); // aceita minúsculas: fica como foi digitado
  familia = texto_(familia).toUpperCase();
  if (!chaves || !chaves.length) return { sucesso: false, mensagem: 'Nenhum produto escolhido.' };
  if (nome.length > 90) return { sucesso: false, mensagem: 'Nome muito longo (máximo 90 letras).' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(15000); } catch (erro) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo em instantes.' }; }
  try {
    var ss = planilhaPlacas_();
    var aba = abaPorPrefixo_(ss, CONFIG.ABA_DESCRICOES);
    if (!aba) return { sucesso: false, mensagem: 'Aba DESCRIÇÕES não existe. Use o menu ⚙️ Preparar a planilha.' };
    var produtos = lerProdutos_(ss);

    // onde cada produto já está na aba
    var linhas = {};
    if (aba.getLastRow() > 1) {
      aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues().forEach(function (l, i) {
        var c = chaveProduto_(normalizarEan_(l[0]), normalizarCodigo_(l[1]));
        if (c && !linhas[c]) linhas[c] = i + 2;
      });
    }

    var agora = agoraTexto_(), novos = [], alterados = 0;
    chaves.forEach(function (chave) {
      chave = String(chave);
      var p = buscarProdutoPorChave_(produtos, chave) || { ean: chave.charAt(0) === 'C' ? '' : chave, codigo: chave.charAt(0) === 'C' ? chave.slice(1) : '', desc: '' };
      var registro = [p.ean, p.codigo, p.desc, nome, familia, agora, usuario.nome].map(textoSeguro_);
      if (linhas[chave]) {
        aba.getRange(linhas[chave], 1, 1, 7).setValues([registro]);
        alterados++;
      } else if (nome) {
        novos.push(registro);
      }
    });
    if (novos.length) aba.getRange(aba.getLastRow() + 1, 1, novos.length, 7).setNumberFormat('@').setValues(novos);
    SpreadsheetApp.flush();
    esquecer_('descricoes');
    return { sucesso: true, total: alterados + novos.length, nome: nome };
  } finally {
    trava.releaseLock();
  }
}
