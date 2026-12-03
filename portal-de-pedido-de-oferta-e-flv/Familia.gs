/**
 * GRADE DE LANÇAMENTO DO COMPRADOR (igual à do Portal de Promoções / folheto)
 * O comprador digita vários códigos, como numa planilha. Para cada código o site traz a descrição,
 * o código de barras, a quantidade na caixa (EMB da ESTOQUE BASE) e a FAMÍLIA do produto.
 *
 * FAMÍLIA = cadeia de preço do relatório 482 (o mesmo arquivo que o Portal de Promoções usa).
 * O site lê o arquivo mais recente da pasta do Drive cujo nome começa com "482" (texto separado por tabulação,
 * com as colunas idsubproduto, descricao, valprecovarejo, idcadeiapreco e descrcadeiapreco).
 * Produtos com a mesma cadeia de preço são da mesma família. Para atualizar, basta salvar um 482 novo na pasta.
 */
var RELATORIO_482 = { pasta: '1hXVNpv6U60hTN4VpRALzPtqICef__xy4', nomeComeca: '482' };

/**
 * Dados de vários códigos de uma vez (a grade manda todos juntos).
 * Devolve { "25109": { achou, descricao, ean, emb, preco, familia: { id, nome, membros: [{ cod, ciss, preco }] } | null }, ... }
 */
function compradorProdutosGrade(login, senha, cods, flv, comFamilia) {
  validarComprador_(login, senha);
  const ss = SpreadsheetApp.getActive(), out = {};
  (cods || []).slice(0, 120).forEach(function (c) {
    c = String(c == null ? '' : c).trim();
    if (!/^\d+$/.test(c) || out[c]) return;
    let p = null;
    try { p = vcBuscarProduto_(ss, !!flv, c); } catch (e) {}
    const o = { achou: !!p, descricao: p ? p.descricao : '', ean: p ? (p.ean || '') : '', emb: null, preco: '' };
    try { if (typeof vtEstoqueDe_ === 'function') { const e = vtEstoqueDe_(c); if (e && e.emb) o.emb = e.emb; } } catch (e) {}
    if (comFamilia) {
      try { o.familia = familia482_(c); } catch (e) { o.erroFamilia = e.message; }
      // código fora da lista do site, mas presente no 482: usa a descrição do 482
      if (o.familia) o.familia.membros.forEach(function (m) {
        if (m.cod !== c) return;
        if (!o.descricao) { o.descricao = m.ciss; o.achou = true; }
        o.preco = m.preco;
      });
    }
    out[c] = o;
  });
  return out;
}

/** { id, nome, arquivo, membros: [{ cod, ciss, preco }] } da família do código, ou null se ele não tem cadeia. */
function familia482_(cod) {
  const cache = CacheService.getScriptCache(), chave = 'fam482_' + cod;
  const salvo = cache.get(chave);
  if (salvo) return salvo === '-' ? null : JSON.parse(salvo);

  const arquivos = DriveApp.getFolderById(RELATORIO_482.pasta).getFiles();
  let escolhido = null;
  while (arquivos.hasNext()) {
    const a = arquivos.next();
    if (a.getName().indexOf(RELATORIO_482.nomeComeca) !== 0) continue;
    if (!escolhido || a.getLastUpdated() > escolhido.getLastUpdated()) escolhido = a;
  }
  if (!escolhido) throw new Error('Não achei o relatório 482 na pasta do Drive (arquivo com nome começando por "482").');
  const linhas = escolhido.getBlob().getDataAsString('ISO-8859-1').split(/\r?\n/);
  const cab = linhas[0].split('\t').map(function (h) { return h.trim().toLowerCase(); });
  const cSub = cab.indexOf('idsubproduto'), cDesc = cab.indexOf('descricao'), cPreco = cab.indexOf('valprecovarejo'),
    cCad = cab.indexOf('idcadeiapreco'), cNome = cab.indexOf('descrcadeiapreco');
  if (cSub === -1 || cCad === -1) throw new Error('O relatório 482 não tem as colunas idsubproduto e idcadeiapreco.');

  // 1ª passada: acha a cadeia do código
  let minha = '', nome = '';
  for (let i = 1; i < linhas.length; i++) {
    const c = linhas[i].split('\t');
    if ((c[cSub] || '').trim() === cod) { minha = (c[cCad] || '').trim(); nome = cNome === -1 ? '' : (c[cNome] || '').trim(); break; }
  }
  if (!minha) { try { cache.put(chave, '-', 3600); } catch (e) {} return null; }
  // 2ª passada: todos os produtos da mesma cadeia
  const membros = [];
  for (let j = 1; j < linhas.length; j++) {
    const d = linhas[j].split('\t');
    if ((d[cCad] || '').trim() !== minha) continue;
    membros.push({ cod: (d[cSub] || '').trim(), ciss: cDesc === -1 ? '' : (d[cDesc] || '').replace(/\s+/g, ' ').trim(),
      preco: cPreco === -1 ? '' : fam482Numero_((d[cPreco] || '').trim()) });
  }
  membros.sort(function (x, y) { return x.ciss.localeCompare(y.ciss); });
  const fam = { id: minha, nome: nome, arquivo: escolhido.getName(), membros: membros };
  // guarda por 1 hora para todos os códigos da família (o próximo sabor digitado não lê o arquivo de novo)
  try {
    const json = JSON.stringify(fam), lote = {};
    if (json.length < 90000) { membros.forEach(function (m) { lote['fam482_' + m.cod] = json; }); cache.putAll(lote, 3600); }
  } catch (e) {}
  return fam;
}

function fam482Numero_(s) {
  s = String(s || '').replace(/[R$\s]/g, '');
  if (!s) return '';
  const n = Number(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s);
  return isNaN(n) ? '' : n;
}

/** Rode no editor para conferir se o site acha e lê o relatório 482 (troque os códigos se quiser). */
function conferirRelatorio482() {
  ['104440', '25109'].forEach(function (cod) {
    CacheService.getScriptCache().remove('fam482_' + cod);
    try {
      const f = familia482_(cod);
      Logger.log(f ? cod + ': arquivo "' + f.arquivo + '" · família ' + f.id + ' (' + f.nome + ') com ' + f.membros.length + ' produtos.' : cod + ': sem cadeia de preço no 482.');
    } catch (e) { Logger.log(cod + ': ERRO ao ler o 482 → ' + e.message); }
  });
}
