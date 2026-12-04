/**
 * VISÃO DO COMPRADOR — site de pedidos das lojas
 *
 * Quem é comprador: na aba ACESSO SITE, coluna F (TIPO) = VISAO_COMPRADOR. Loja = LOJA ou vazio.
 * Coluna G (opcional): as abas que o comprador pode ver/editar, separadas por ; (ex.: BRENO; FLV - CEASA).
 *                      Vazia ou TODAS = todas as abas de comprador.
 * Produto novo (ainda sem código): o comprador marca "produto novo" e digita a descrição. O site grava a palavra NOVO
 * na coluna do código — assim a linha é um produto (as lojas pedem, entra no histórico) e não uma observação.
 *
 * O que o comprador faz pelo site:
 *  - muda o nome da oferta (D2) e o período (D3) e bloqueia/libera o pedido para as lojas (cadeado da I3);
 *  - cadastra/edita produtos (fornecedor, código, qtd na caixa, custo, preço de venda, pedido mínimo);
 *    a descrição e o código de barras vêm sozinhos da aba BASE ENTRADA; a margem continua sendo a fórmula da planilha;
 *  - escreve observações (linha com texto na descrição e sem código);
 *  - acompanha quais lojas já pediram;
 *  - imprime o espelho do pedido por fornecedor.
 *
 * Funções terminadas em "_" não podem ser chamadas pelo navegador.
 */
const VISAO_COMPRADOR = {
  ABA_BASE: 'BASE ENTRADA',     // A = código interno | B = código de barras | C = descrição
  ABA_LISTA_CD: 'DIAS DE ESTOQUE',   // lista de produtos para escolher nas abas dos compradores
  ABA_LISTA_FLV: 'LISTA FLV',        // lista de produtos para escolher nas abas FLV
  LISTA_CD_COLUNAS: { cod: 4, desc: 5 },    // DIAS DE ESTOQUE: código na coluna D, descrição na E
  LISTA_FLV_COLUNAS: { cod: 2, desc: 3 },   // LISTA FLV: código na coluna B, descrição na C
  PRIMEIRA_LINHA: 6,            // primeira linha de produto quando a aba ainda está vazia
  COL_TOTAL: 11,                // coluna L (total pedido)
  PRIMEIRA_LOJA: 12             // coluna M (primeira coluna de loja)
};

// ---------------- ACESSO ----------------
function validarComprador_(login, senha, aba) {
  const a = validarAcesso_(login, senha);
  if (a.perfil !== 'comprador') throw new Error('Este acesso não é de comprador.');
  if (aba != null && !podeAba_(a, aba)) throw new Error('Você não tem acesso à aba ' + aba + '.');
  return a;
}

/** Administrador: TIPO com ADM, ou comprador sem lista de abas (vazia / TODAS) — vê tudo e pode excluir produto dos pedidos fixos. */
function ehAdm_(acesso) {
  if (!acesso || acesso.perfil !== 'comprador') return false;
  if (acesso.adm) return true;
  const lista = String(acesso.abas || '').split(/[;,\n]/).map(function (s) { return norm_(s); }).filter(String);
  return !lista.length || lista.indexOf('TODAS') >= 0 || lista.indexOf('TODOS') >= 0;
}

function podeAba_(acesso, aba) {
  if (acesso && acesso.adm) return true;   // administrador vê todos os pedidos
  const limpa = function (s) { return norm_(s).replace(/^[^A-Z0-9]+/, ''); };
  const lista = String(acesso.abas || '').split(/[;,\n]/).map(limpa).filter(String);
  if (!lista.length || lista.indexOf('TODAS') >= 0 || lista.indexOf('TODOS') >= 0) return true;
  const nome = limpa(aba);
  return lista.some(function (x) { return nome === x || nome.indexOf(x) >= 0; });
}

// ---------------- TELA INICIAL DO COMPRADOR ----------------
/** Abas do comprador com o resumo: produtos e quantas lojas já concluíram. */
function compradorIniciar(login, senha, forcar) {
  const a = validarComprador_(login, senha);
  const r = forcar ? retratoAgora_() : retrato_();   // forcar = botão "Atualizar"
  const abas = nomesAbasComprador_(SpreadsheetApp.getActive())
    .filter(function (n) { return podeAba_(a, n); })
    .map(function (n) { return resumoAba_(n, r.abas[n]); });
  return { nome: a.nome, abas: abas, adm: ehAdm_(a) };
}

/**
 * ADMINISTRADOR: "Atualizar tudo". Apaga tudo o que o site guarda (acessos, lista de pedidos, retrato das abas),
 * relê a planilha AGORA e deixa uma "ordem" que as telas abertas das lojas recebem na próxima consulta (até ~30 s):
 * cada uma baixa todos os pedidos de novo, mesmo os que ela achava que já tinha.
 */
function compradorAtualizarTudo(login, senha) {
  const a = validarComprador_(login, senha);
  if (!ehAdm_(a)) throw new Error('Só o administrador pode atualizar tudo.');
  limparCache();
  const cache = CacheService.getScriptCache();
  try { cache.removeAll(['retrato_sujo', 'fim_abas']); } catch (e) {}
  cache.put('ord_tudo', String(Date.now()), 21600);
  if (typeof vtEsquecer_ === 'function') vtEsquecer_();
  const lock = LockService.getScriptLock();
  let travou = false;
  try { travou = lock.tryLock(15000); } catch (e) {}
  let r;
  try { r = lerRetrato_(); } finally { if (travou) { try { lock.releaseLock(); } catch (e) {} } }
  const abas = nomesAbasComprador_(SpreadsheetApp.getActive())
    .filter(function (n) { return podeAba_(a, n); })
    .map(function (n) { return resumoAba_(n, r.abas[n]); });
  return { nome: a.nome, abas: abas, adm: true, pedidos: r.ordem.length,
    quando: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm:ss') };
}

function resumoAba_(aba, A) {
  if (!A) return { aba: aba, oferta: '', periodo: '', liberado: true, produtos: 0, lojas: 0, concluidas: 0, andamento: 0 };
  const p = progressoLojas_(A).filter(function (x) { return !x.opcional; });   // loja sem obrigatoriedade não entra na conta
  return { aba: aba, oferta: A.oferta, periodo: A.periodo, liberado: A.liberado, produtos: A.produtos.length, lojas: p.length,
    concluidas: p.filter(function (x) { return x.status === 'ok'; }).length,
    andamento: p.filter(function (x) { return x.status === 'parcial'; }).length,
    completo: situacaoAutoTrava_(A).todas };   // todas as lojas obrigatórias concluíram (bloqueadas contam como concluídas)
}

/** Situação de cada loja: ok = digitou tudo | parcial = começou | nada = não digitou. */
function progressoLojas_(A) {
  const total = A.produtos.length;
  return Object.keys(A.lojas).map(function (n) {
    const L = A.lojas[n];
    let feitos = 0;
    for (let k = 0; k < total; k++) if (String(L.ped[k] == null ? '' : L.ped[k]) !== '') feitos++;
    return { loja: n, nome: L.nome || ('LOJA ' + n), feitos: feitos, total: total, travada: (A.travadas || []).indexOf(n) >= 0, opcional: (CONFIG.LOJAS_OPCIONAIS || []).indexOf(n) >= 0,
      status: total && feitos === total ? 'ok' : (feitos > 0 ? 'parcial' : 'nada') };
  }).sort(function (x, y) { return Number(x.loja) - Number(y.loja); });
}

// ---------------- UMA ABA: PRODUTOS + LOJAS ----------------
function compradorAbrir(login, senha, aba, forcar) {
  validarComprador_(login, senha, aba);
  return montarAbaComprador_(SpreadsheetApp.getActive(), aba, !!forcar);
}

/**
 * Caminho rápido: usa o "retrato" das abas que já fica guardado e é compartilhado com as lojas (relido a cada poucos segundos),
 * em vez de ler a aba inteira de novo a cada abertura/atualização. Devolve null quando é preciso ler direto da planilha:
 * aba sem produtos, retrato em formato antigo, ou comprador acabou de mexer (retrato ainda não foi relido).
 */
function vcAbaRapida_(aba) {
  try {
    const r = retrato_();
    const A = r.abas[aba];
    if (!A || !A.obsLinhas) return null;
    const sujo = Number(CacheService.getScriptCache().get('retrato_sujo') || 0);
    return r.t >= sujo ? A : null;
  } catch (e) { return null; }
}

/** direto = true: lê a planilha na hora (botão Atualizar). Senão usa o retrato quando ele está em dia. */
function montarAbaComprador_(ss, aba, direto) {
  const A = direto ? null : vcAbaRapida_(aba);
  if (!A) return montarAbaDireto_(ss, aba);
  const nums = Object.keys(A.lojas);
  const linhas = A.produtos.map(function (p, k) {
    let pediram = 0;
    nums.forEach(function (n) { const v = A.lojas[n].ped[k]; if (v != null && v !== '' && v !== '0') pediram++; });
    return { linha: p.linha, tipo: 'produto', forn: p.forn, cod: p.cod, descricao: p.descricao, ean: p.ean, qtdCx: p.qtdCx, custo: p.custo, preco: p.preco,
      margem: p.margem, minimo: p.minimo, encarte: p.encarte || '', total: p.total || '', novo: norm_(p.cod) === 'NOVO', pediram: pediram };
  });
  A.obsLinhas.forEach(function (o) {
    linhas.push({ linha: o.linha, tipo: 'obs', forn: '', cod: '', descricao: o.texto, ean: '', qtdCx: '', custo: '', preco: '', margem: '', minimo: '', encarte: '', total: '', novo: false, pediram: 0 });
  });
  linhas.sort(function (x, y) { return x.linha - y.linha; });
  vcAnexarCd_(linhas, A, aba);
  return { aba: aba, comprador: A.comprador || '', oferta: A.oferta, periodo: A.periodo, liberado: A.liberado, temLojaCd: !!A.lojas[LOJA_CD], extraCd: vcEhExtraCd_(aba),
    flv: abaEhFlv_(A.comprador, aba), dias: A.dias || null, linhas: linhas, lojas: progressoLojas_(A) };
}

function colunasComprador_(cab) {
  const achar = function (teste) { for (let i = 0; i < cab.length; i++) if (teste(cab[i])) return i; return -1; };
  const C = {
    forn: achar(function (h) { return h === 'FORN'; }),
    cod: achar(function (h) { return h.indexOf('COD INTERNO') >= 0; }),
    desc: achar(function (h) { return h.indexOf('DESCRI') === 0; }),
    ean: achar(function (h) { return h.indexOf('COD BARRAS') >= 0; }),
    cx: achar(function (h) { return h.indexOf('QTD CX') >= 0; }),
    custo: achar(function (h) { return h.indexOf('CUSTO') >= 0; }),
    preco: achar(function (h) { return h.indexOf('PRECO VENDA') >= 0; }),
    margem: achar(function (h) { return h === 'MARGEM'; }),
    minimo: achar(function (h) { return h.indexOf('PEDIDO MINIMO') >= 0; }),
    total: cab.length > VISAO_COMPRADOR.COL_TOTAL ? VISAO_COMPRADOR.COL_TOTAL : -1
  };
  C.encarte = colEncarte_(cab, C);   // coluna H: FÍSICO / DIGITAL / AMBOS
  return C;
}

/** Lê a aba inteira de uma vez (pela Google Sheets API quando o serviço está ativado: 1 chamada só). */
function vcLerGrade_(ss, sh, aba) {
  if (sh && sh.virtual) return sh.grade();   // planilha nova (Virtual.gs)
  if (typeof Sheets !== 'undefined') {
    try {
      const r = Sheets.Spreadsheets.Values.get(ss.getId(), "'" + aba.replace(/'/g, "''") + "'!A1:ZZ", { valueRenderOption: 'FORMATTED_VALUE' });
      return r.values || [];
    } catch (e) { /* cai no caminho normal */ }
  }
  return sh.getRange(1, 1, Math.max(sh.getLastRow(), CONFIG.LINHA_CABECALHO), Math.max(sh.getLastColumn(), 1)).getDisplayValues();
}

function vcLinhaObj_(v, linha, C, tipo) {
  const cel = function (c) { return c >= 0 && v[c] != null ? String(v[c]).trim() : ''; };
  const cod = cel(C.cod);
  return { linha: linha, tipo: tipo, forn: cel(C.forn), cod: cod, descricao: cel(C.desc), ean: cel(C.ean), qtdCx: cel(C.cx), custo: cel(C.custo),
    preco: cel(C.preco), margem: cel(C.margem), minimo: cel(C.minimo), encarte: encarte_(cel(C.encarte)), total: cel(C.total), novo: norm_(cod) === 'NOVO' };
}

/** Lê a aba na hora (sem cache): linhas de produto/observação + situação das lojas. */
function montarAbaDireto_(ss, aba) {
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const H = CONFIG.LINHA_CABECALHO;
  const g = vcLerGrade_(ss, sh, aba);
  const A = lerGrade_(g, aba);
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão (DESCRIÇÃO) na linha ' + H + '.');
  A.travadas = lerTravas_()[aba] || [];
  const C = colunasComprador_((g[H - 1] || []).map(norm_));
  const cel = function (r, c) { return c >= 0 && g[r] && g[r][c] != null ? String(g[r][c]).trim() : ''; };
  const flv = abaEhFlv_(cel(1, 0), aba);
  const colsPed = Object.keys(A.lojas).map(function (n) { return A.lojas[n].col; });
  const linhas = [];
  for (let r = H; r < g.length; r++) {
    const cod = cel(r, C.cod), desc = cel(r, C.desc);
    if (!cod && !desc) continue;
    const o = vcLinhaObj_(g[r], r + 1, C, (cod || flv) ? 'produto' : 'obs');
    o.pediram = 0;
    colsPed.forEach(function (c) { const v = cel(r, c); if (v !== '' && v !== '0') o.pediram++; });
    linhas.push(o);
  }
  vcAnexarCd_(linhas, A, aba);
  return { aba: aba, comprador: cel(1, 0), oferta: A.oferta, periodo: A.periodo, liberado: A.liberado, flv: flv, temLojaCd: !!A.lojas[LOJA_CD], extraCd: vcEhExtraCd_(aba),
    dias: lerDiasAbas_()[aba] || null, linhas: linhas, lojas: progressoLojas_(A) };
}

// ---------------- DESCRIÇÃO AUTOMÁTICA (BASE ENTRADA) ----------------
function compradorBuscarProduto(login, senha, cod, flv) {
  validarComprador_(login, senha);
  return vcBuscarProduto_(SpreadsheetApp.getActive(), !!flv, cod);
}

/** Procura o código interno na coluna A da BASE ENTRADA; devolve { descricao, ean } ou null. (Guarda o que achou por 6 h.) */
function vcBuscarProdutoBase_(ss, cod) {
  const c = String(cod == null ? '' : cod).trim();
  if (!c) return null;
  const cache = CacheService.getScriptCache(), chave = 'vcprod_' + c;
  const guardado = cache.get(chave);
  if (guardado) { try { return JSON.parse(guardado); } catch (e) {} }
  const base = ss.getSheetByName(VISAO_COMPRADOR.ABA_BASE);
  if (!base || base.getLastRow() < 2) return null;
  const achou = base.getRange(1, 1, base.getLastRow(), 1).createTextFinder(c).matchEntireCell(true).findNext();
  if (!achou) return null;
  const v = base.getRange(achou.getRow(), 1, 1, 3).getDisplayValues()[0];
  const p = { descricao: String(v[2]).trim(), ean: String(v[1]).trim() };
  cache.put(chave, JSON.stringify(p), 21600);
  return p;
}

/** Grava várias células de uma linha de uma vez (Sheets API). Devolve true se usou a API. */
function vcGravarCelulas_(ss, sh, aba, linha, escritas) {
  if (!escritas.length) return false;
  if (sh.virtual) { sh.gravarCelulas(escritas.map(function (e) { return { r: linha, c: e.c + 1, v: e.v }; })); return false; }   // planilha nova: tudo de uma vez
  if (typeof Sheets !== 'undefined' && !sh.virtual) {
    try {
      SpreadsheetApp.flush();
      const ref = "'" + aba.replace(/'/g, "''") + "'!";
      Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW',
        data: escritas.map(function (e) { return { range: ref + colLetra_(e.c + 1) + linha, values: [[e.v]] }; }) }, ss.getId());
      return true;
    } catch (e) { /* cai no caminho normal */ }
  }
  escritas.forEach(function (e) { sh.getRange(linha, e.c + 1).setValue(e.v); });
  SpreadsheetApp.flush();
  return false;
}

/** Lê uma linha depois de gravar (pelo mesmo caminho da gravação, para já vir com a margem calculada). */
function vcLerLinha_(ss, sh, aba, linha, ultCol, pelaApi) {
  if (pelaApi) {
    try {
      const r = Sheets.Spreadsheets.Values.get(ss.getId(), "'" + aba.replace(/'/g, "''") + "'!A" + linha + ':' + colLetra_(ultCol) + linha, { valueRenderOption: 'FORMATTED_VALUE' });
      return (r.values && r.values[0]) || [];
    } catch (e) {}
  }
  return sh.getRange(linha, 1, 1, ultCol).getDisplayValues()[0];
}

// ---------------- LISTA DE PRODUTOS PARA O COMPRADOR ESCOLHER ----------------
/**
 * Lista usada no cadastro de produto (o comprador digita o código ou a descrição e escolhe):
 *  - abas FLV  -> aba LISTA FLV
 *  - as demais -> aba DIAS DE ESTOQUE
 *  - abas FLV  -> LISTA FLV: código na coluna B, descrição na C
 *  - as demais -> DIAS DE ESTOQUE: código na coluna D, descrição na E
 * Devolve { origem, itens: [[código, descrição, código de barras], ...] }. Se a aba não existir, usa a BASE ENTRADA.
 */
function compradorListaProdutos(login, senha, flv) {
  validarComprador_(login, senha);
  return vcListaProdutos_(SpreadsheetApp.getActive(), !!flv);
}

function vcListaProdutos_(ss, flv) {
  const chave = flv ? 'vclista_flv' : 'vclista_cd';
  const guardada = cacheGet_(chave);
  if (guardada) return guardada;
  const alvo = norm_(flv ? VISAO_COMPRADOR.ABA_LISTA_FLV : VISAO_COMPRADOR.ABA_LISTA_CD);
  const limpa = function (s) { return norm_(s).replace(/^[^A-Z0-9]+/, ''); };
  let sh = null;
  ss.getSheets().forEach(function (x) { if (!sh && limpa(x.getName()) === alvo) sh = x; });
  let r = sh ? vcLerLista_(sh, flv ? VISAO_COMPRADOR.LISTA_FLV_COLUNAS : VISAO_COMPRADOR.LISTA_CD_COLUNAS, flv) : null;
  if (!r || !r.itens.length) {
    // sem a aba (ou sem cabeçalho reconhecível): usa a BASE ENTRADA (A = código, B = código de barras, C = descrição)
    const base = ss.getSheetByName(VISAO_COMPRADOR.ABA_BASE);
    const itens = [];
    if (base && base.getLastRow() >= 2) {
      base.getRange(2, 1, base.getLastRow() - 1, 3).getDisplayValues().forEach(function (l) {
        const d = String(l[2]).trim();
        if (d) itens.push([String(l[0]).trim(), d, String(l[1]).trim()]);
      });
    }
    r = { origem: VISAO_COMPRADOR.ABA_BASE, itens: itens };
  }
  // tira repetidos e limita o tamanho
  const visto = {}, unicos = [];
  r.itens.forEach(function (x) { const k = x[0] + '|' + x[1]; if (!visto[k]) { visto[k] = 1; unicos.push(x); } });
  r.itens = unicos.slice(0, 30000);
  try { cachePut_(chave, r, 3600); } catch (e) {}   // a lista de produtos fica guardada 1 h no servidor
  return r;
}

/**
 * Lê a lista pelas colunas combinadas (cols = { cod, desc }, 1 = coluna A). Pula títulos e linhas com erro de fórmula.
 * Nas abas comuns só entra linha com código; na LISTA FLV entra também produto sem código.
 */
function vcLerLista_(sh, cols, aceitaSemCodigo) {
  const ult = sh.getLastRow();
  if (ult < 1 || sh.getLastColumn() < Math.max(cols.cod, cols.desc)) return null;
  const vc = sh.getRange(1, cols.cod, ult, 1).getDisplayValues(), vd = sh.getRange(1, cols.desc, ult, 1).getDisplayValues();
  const itens = [];
  for (let i = 0; i < ult; i++) {
    const cod = String(vc[i][0]).trim(), d = String(vd[i][0]).trim();
    if (!d || /^#(REF|N\/A|NAME|NOME|VALUE|VALOR|DIV|NUM|NULL|ERRO)/i.test(d) || /^#/.test(cod)) continue;
    const nd = norm_(d), nc = norm_(cod);
    if (nd.indexOf('DESCRI') === 0 || nd === 'PRODUTO' || nd === 'PRODUTOS' || nc.indexOf('COD') === 0 || nc.indexOf('ID ') === 0) continue;   // linha de título
    if (!cod && !aceitaSemCodigo) continue;
    itens.push([cod, d, '']);
  }
  return { origem: sh.getName(), itens: itens };
}

/** Descrição e código de barras de um código: primeiro na lista da aba (LISTA FLV / DIAS DE ESTOQUE), depois na BASE ENTRADA. */
function vcBuscarProduto_(ss, flv, cod) {
  const c = String(cod == null ? '' : cod).trim();
  if (!c) return null;
  try {
    const itens = vcListaProdutos_(ss, flv).itens;
    for (let i = 0; i < itens.length; i++) {
      if (itens[i][0] !== c) continue;
      let ean = itens[i][2] || '';
      if (!ean) { const b = vcBuscarProdutoBase_(ss, c); if (b) ean = b.ean; }   // a lista não tem código de barras: pega da BASE ENTRADA
      return { descricao: itens[i][1], ean: ean };
    }
  } catch (e) {}
  return vcBuscarProdutoBase_(ss, c);
}

// ---------------- SALVAR PRODUTOS / OBSERVAÇÕES (vários de uma vez) ----------------
function vcMoeda_(v) { return typeof v === 'number' ? 'R$ ' + v.toFixed(2).replace('.', ',') : String(v == null ? '' : v); }

/** Um item só (mantido para compatibilidade): usa o mesmo caminho do lote. */
function compradorSalvarLinha(login, senha, aba, item) {
  const r = compradorSalvarLinhas(login, senha, aba, [item])[0];
  if (!r.ok) throw new Error(r.erro);
  return { linhaSalva: r.linhaSalva, linha: r.linha };
}

/**
 * Salva vários produtos/observações em UMA chamada (o comprador cadastra rápido e o site manda em lote).
 * item = { linha (0 = nova), tipo: 'produto' | 'obs', forn, cod, qtdCx, custo, preco, minimo, encarte, texto, novo, descricao, ean }
 * Só escreve nas colunas de digitação do comprador; onde a planilha tem fórmula (margem, total, estoque), não mexe.
 * Devolve, na mesma ordem: { ok: true, linhaSalva, linha: {...} } ou { ok: false, erro }.
 */
function compradorSalvarLinhas(login, senha, aba, itens) {
  const acesso = validarComprador_(login, senha, aba);
  itens = itens || [];
  const ss = SpreadsheetApp.getActive();
  const antesCd = vcCdLer_()[aba] || [];
  // "buscar o estoque de novo": primeiro traz AGORA o estoque das planilhas de base originais para a aba ESTOQUE BASE
  // (se a última cópia tiver mais de 5 min); depois o produto pega o estoque dessa cópia nova
  let erroBase = '';
  if (itens.some(function (it) { return it && it.refazerEstoque; }) && typeof vtBaseEstoqueAgora_ === 'function' && typeof vtAtiva_ === 'function' && vtAtiva_()) {
    try { vtBaseEstoqueAgora_(5); } catch (e) { erroBase = e.message; }
    if (typeof vtEsquecer_ === 'function') vtEsquecer_();
  }
  const res = vcSalvarLinhas_(ss, aba, itens);
  // avisa de quando é a base usada
  res.forEach(function (r) {
    if (!r || !r.ok || !r.linha || !r.linha.estoqueRefeito) return;
    const quando = PropertiesService.getScriptProperties().getProperty('ESTOQUE_ATUALIZADO') || '';
    r.estAviso = erroBase
      ? '📦 Não consegui atualizar a base de estoque agora (' + erroBase + '). Usei a última cópia' + (quando ? ', de ' + quando : '') + '.'
      : '📦 Estoque das lojas atualizado' + (quando ? ' (base copiada em ' + quando + ')' : '') + '.';
    r.estOk = !erroBase;
  });
  // "estoque no CD": guardado por código (só produto com código de verdade)
  const mud = [];
  itens.forEach(function (it, i) {
    const r = res[i];
    if (!r || !r.ok || !it || it.tipo === 'obs' || it.cd === undefined) return;
    const cod = String(r.linha.cod || '').trim();
    const pode = cod && norm_(cod) !== 'NOVO';
    r.linha.cd = !!it.cd && pode;
    if (pode) mud.push({ cod: cod, cd: !!it.cd });
  });
  if (mud.length) {
    vcCdMarcar_(aba, mud);
    // produto que ACABOU de ser marcado "Estoque no CD": já vai na hora para a PEDIDO EXTRA CD (com o que as lojas pediram até agora).
    // Antes ele só ia pelo botão "Enviar"; quem finalizava sem apertar perdia o pedido desses produtos.
    const novosCd = mud.filter(function (x) { return x.cd && antesCd.indexOf(x.cod) < 0; }).map(function (x) { return x.cod; });
    if (novosCd.length && !vcEhExtraCd_(aba)) {
      let aviso = '', ok = true;
      try {
        if (typeof vtEsquecer_ === 'function') vtEsquecer_();   // relê a aba com o produto que acabou de ser salvo
        const e = vcEnviarCd_(ss, aba, acesso.login, false, novosCd);
        ok = !e.erros.length;
        aviso = ok ? '🏬 ' + (novosCd.length === 1 ? 'Produto colocado' : novosCd.length + ' produtos colocados') + ' na PEDIDO EXTRA CD.'
          : '🏬 Não entrou na PEDIDO EXTRA CD: ' + e.erros.join('; ') + '. Use o botão "Enviar para PEDIDO EXTRA CD" depois de corrigir.';
      } catch (e) {
        ok = false;
        aviso = '🏬 Marcado como estoque no CD, mas não consegui colocar na PEDIDO EXTRA CD agora (' + e.message + '). Ele vai ao finalizar ou pelo botão "Enviar para PEDIDO EXTRA CD".';
      }
      itens.forEach(function (it, i) {
        const r = res[i];
        if (r && r.ok && novosCd.indexOf(String(r.linha.cod || '').trim()) >= 0) { r.cdAviso = aviso; r.cdOk = ok; }
      });
    }
  }
  return res;
}

function vcSalvarLinhas_(ss, aba, itens) {
  itens = itens || [];
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const H = CONFIG.LINHA_CABECALHO;
  const flv = norm_(aba).replace(/^[^A-Z0-9]+/, '').indexOf('FLV') === 0;
  // Sem trava geral: editar produto que já existe grava direto nas células dele (não atrapalha ninguém).
  // Só a RESERVA da linha nova usa a trava, por menos de 1 segundo (veja abaixo).
  const res = [];
  {
    const ultCol = Math.max(sh.getLastColumn(), 1);
    const C = colunasComprador_(sh.getRange(H, 1, 1, ultCol).getDisplayValues()[0].map(norm_));
    if (C.cod < 0 || C.desc < 0) throw new Error('A aba ' + aba + ' não tem as colunas COD INTERNO e DESCRIÇÃO na linha ' + H + '.');

    // produto novo com "senha de envio" já gravada (o mesmo envio chegou de novo: internet caiu, "Corrigir"...):
    // vira atualização da linha que já foi criada, em vez de criar outra
    const cacheTk = CacheService.getScriptCache();
    const chaveTk = function (tk) { return 'vctk_' + aba + '|' + tk; };
    itens.forEach(function (it) {
      if (!it || Number(it.linha) > 0 || !it.token) return;
      const ja = cacheTk.get(chaveTk(it.token));
      if (ja) it.linha = Number(ja);
    });

    // linhas novas: logo depois da última com código ou descrição (calculado uma vez para o lote todo)
    const qtdNovas = itens.filter(function (i) { return !(Number(i && i.linha) > 0); }).length;
    let fim = H, primeira = 0, proxima = 0, formulasNovas = [], herdar = false;
    const codNaAba = {};   // código -> linha (para não cadastrar o mesmo produto duas vezes)
    if (qtdNovas) {
      // vcComTrava_: se esta execução já está com a planilha travada (ex.: finalizando e incluindo na PEDIDO EXTRA CD), não solta a trava antes da hora
      vcComTrava_(function () {
        const ult = sh.getLastRow();
        if (ult > H) {
          const v = sh.getRange(H + 1, 1, ult - H, Math.max(C.cod, C.desc) + 1).getDisplayValues();
          v.forEach(function (r, i) {
            const c = String(r[C.cod]).trim();
            if (c || String(r[C.desc]).trim()) fim = H + 1 + i;
            if (c && norm_(c) !== 'NOVO' && codNaAba[c] == null) codNaAba[c] = H + 1 + i;
          });
        }
        // linhas reservadas há pouco por outro salvamento desta aba que ainda não terminou de gravar
        const chaveRes = 'vcres_' + aba;
        let res0 = null;
        try { res0 = JSON.parse(cacheTk.get(chaveRes) || 'null'); } catch (e) {}
        const reservadaAte = res0 && Date.now() - res0.t < 30000 && res0.ate > fim ? res0.ate : fim;
        primeira = proxima = Math.max(reservadaAte + 1, VISAO_COMPRADOR.PRIMEIRA_LINHA);
        cacheTk.put(chaveRes, JSON.stringify({ ate: primeira + qtdNovas - 1, t: Date.now() }), 120);
        const falta = primeira + qtdNovas - 1 - sh.getMaxRows();
        if (falta > 0) sh.insertRowsAfter(sh.getMaxRows(), falta);
      }, 30000);
      herdar = fim > H && sh.getRange(fim, 1, 1, ultCol).getFormulasR1C1()[0].some(String);
      formulasNovas = sh.getRange(primeira, 1, qtdNovas, ultCol).getFormulas();   // a linha pode já ter fórmulas arrastadas
    }

    const escritas = [];
    itens.forEach(function (item) {
      try {
        item = item || {};
        let linha = Number(item.linha) || 0;
        const nova = !(linha > 0);
        let formulas = [], atual = [];
        if (!nova) {
          if (linha <= H) throw new Error('Linha inválida.');
          const faixa = sh.getRange(linha, 1, 1, ultCol);
          formulas = faixa.getFormulas()[0]; atual = faixa.getDisplayValues()[0];
        }
        const era = function (c) { return c >= 0 && atual[c] != null ? String(atual[c]).trim() : ''; };
        const w = {};   // coluna -> valor a gravar
        let obj;
        if (item.tipo === 'obs') {
          const texto = String(item.texto || '').trim();
          if (!texto) throw new Error('Escreva a observação.');
          w[C.cod] = ''; w[C.desc] = texto;
          if (C.encarte >= 0 && era(C.encarte)) w[C.encarte] = '';
          obj = { tipo: 'obs', forn: '', cod: '', descricao: texto, ean: '', qtdCx: '', custo: '', preco: '', margem: '', minimo: '', encarte: '', total: '', novo: false };
        } else {
          const novo = !!item.novo;                                  // produto novo: ainda sem código
          const cod = novo ? 'NOVO' : String(item.cod || '').trim();
          const descItem = String(item.descricao || '').trim().toUpperCase();
          let desc = null, ean = null;                               // null = não mexe na célula
          if (novo) {
            if (!descItem) throw new Error('Escreva a descrição do produto novo.');
            desc = descItem;
            if (era(C.cod).toUpperCase() !== 'NOVO') ean = '';
          } else if (cod) {
            if ((nova || era(C.cod) !== cod || !era(C.desc)) && descItem) {
              desc = descItem;   // escolhido na lista da tela: não precisa baixar a lista inteira de novo
              ean = String(item.ean || '').trim() || ((vcBuscarProdutoBase_(ss, cod) || {}).ean || '');
            } else if (nova || era(C.cod) !== cod || !era(C.desc)) {
              const p = vcBuscarProduto_(ss, flv, cod);
              if (!p) throw new Error('Código ' + cod + ' não encontrado (' + (flv ? VISAO_COMPRADOR.ABA_LISTA_FLV : VISAO_COMPRADOR.ABA_LISTA_CD) + ' / ' + VISAO_COMPRADOR.ABA_BASE + '). Confira o código.');
              desc = p.descricao; ean = p.ean;
            }
          } else if (flv && descItem) {
            desc = descItem; ean = String(item.ean || '').trim();    // FLV: produto da lista sem código
          } else {
            throw new Error('Informe o código interno do produto.');
          }
          const forn = String(item.forn || '').trim().toUpperCase(), minimo = String(item.minimo || '').trim().toUpperCase();
          const cx = vcNumero_(item.qtdCx), custo = vcNumero_(item.custo), preco = vcNumero_(item.preco);
          if (desc !== null) w[C.desc] = desc;
          if (ean !== null) w[C.ean] = ean;
          w[C.cod] = /^\d+$/.test(cod) ? Number(cod) : cod;
          w[C.forn] = forn; w[C.cx] = cx; w[C.custo] = custo; w[C.preco] = preco; w[C.minimo] = minimo;
          // encarte: só mexe na célula quando o site mandou o campo (versão antiga do site não apaga o que está na planilha)
          const encarte = item.encarte === undefined ? encarte_(era(C.encarte)) : encarte_(item.encarte);
          if (item.encarte !== undefined && C.encarte >= 0) w[C.encarte] = encarteTexto_(encarte);
          obj = { tipo: 'produto', forn: forn, cod: cod, descricao: desc !== null ? desc : era(C.desc), ean: ean !== null ? ean : era(C.ean),
            qtdCx: String(cx), custo: vcMoeda_(custo), preco: vcMoeda_(preco), minimo: minimo, encarte: encarte, novo: novo,
            margem: (typeof custo === 'number' && typeof preco === 'number' && preco > 0) ? ((preco - custo) / preco * 100).toFixed(1).replace('.', ',') + '%' : '',
            total: nova ? '0' : era(C.total) };
        }
        // produto que já está no pedido: não cria outra linha
        const codNovo = item.tipo === 'obs' ? '' : String(obj.cod || '').trim();
        if (nova && codNovo && norm_(codNovo) !== 'NOVO' && codNaAba[codNovo] != null) {
          throw new Error('Este produto já está neste pedido (sequência ' + (codNaAba[codNovo] - 5) + '). Use "Editar" nele.');
        }
        // só agora (item válido) reserva a linha nova
        if (nova) {
          linha = proxima++;
          if (codNovo && norm_(codNovo) !== 'NOVO') codNaAba[codNovo] = linha;
          if (item.token) cacheTk.put(chaveTk(item.token), String(linha), 21600);
          formulas = formulasNovas[linha - primeira] || [];
          if (herdar) { vcHerdarLinha_(sh, fim, linha, ultCol); formulas = sh.getRange(linha, 1, 1, ultCol).getFormulas()[0]; }
        }
        // refaz = o comprador pediu para buscar de novo o estoque das lojas (base de hoje); vai junto com a gravação do código
        const refaz = item.tipo !== 'obs' && !!item.refazerEstoque && !!sh.virtual && /^\d+$/.test(String(obj.cod || ''));
        Object.keys(w).forEach(function (k) { const c = Number(k); if (c >= 0 && !formulas[c]) escritas.push({ linha: linha, c: c, v: w[k], refaz: refaz && c === C.cod }); });
        if (refaz) obj.estoqueRefeito = true;
        obj.linha = linha;
        res.push({ ok: true, linhaSalva: linha, linha: obj });
      } catch (e) {
        res.push({ ok: false, erro: e.message });
      }
    });
    vcGravarLote_(ss, sh, aba, escritas);
    // devolve as linhas reservadas e não usadas (produto recusado): o próximo cadastro não pula linha
    if (qtdNovas && proxima < primeira + qtdNovas) {
      try {
        const chaveRes = 'vcres_' + aba, r0 = JSON.parse(cacheTk.get(chaveRes) || 'null');
        if (r0 && r0.ate === primeira + qtdNovas - 1) cacheTk.put(chaveRes, JSON.stringify({ ate: Math.max(proxima - 1, fim), t: r0.t }), 120);
      } catch (e) {}
    }
  }
  vcEsquecerRetrato_(aba);
  return res;
}

/** Grava todas as células do lote de uma vez (Sheets API); sem a API, em blocos de células vizinhas. */
function vcGravarLote_(ss, sh, aba, escritas) {
  if (!escritas.length) return false;
  if (sh.virtual) { sh.gravarCelulas(escritas.map(function (e) { return { r: e.linha, c: e.c + 1, v: e.v, refaz: !!e.refaz }; })); return false; }   // planilha nova: tudo de uma vez
  if (typeof Sheets !== 'undefined' && !sh.virtual) {
    try {
      SpreadsheetApp.flush();
      const ref = "'" + aba.replace(/'/g, "''") + "'!";
      Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW',
        data: escritas.map(function (e) { return { range: ref + colLetra_(e.c + 1) + e.linha, values: [[e.v]] }; }) }, ss.getId());
      return true;
    } catch (e) { /* cai no caminho normal */ }
  }
  const ord = escritas.slice().sort(function (a, b) { return a.linha - b.linha || a.c - b.c; });
  let i = 0;
  while (i < ord.length) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1].linha === ord[i].linha && ord[j + 1].c === ord[j].c + 1) j++;
    sh.getRange(ord[i].linha, ord[i].c + 1, 1, j - i + 1).setValues([ord.slice(i, j + 1).map(function (e) { return e.v; })]);
    i = j + 1;
  }
  SpreadsheetApp.flush();
  return false;
}

/** Linha nova "puxa" da linha de cima o formato e as fórmulas (margem, total, estoque das lojas), como arrastar para baixo. */
function vcHerdarLinha_(sh, de, para, ultCol) {
  const origem = sh.getRange(de, 1, 1, ultCol), destino = sh.getRange(para, 1, 1, ultCol);
  const fo = origem.getFormulasR1C1()[0];
  if (!fo.some(String)) return;   // a linha de cima não tem fórmula própria (fórmulas de coluna inteira): nada a puxar
  const fd = destino.getFormulasR1C1()[0], vd = destino.getDisplayValues()[0];
  const grupos = {};   // fórmula -> células (a mesma fórmula relativa entra de uma vez)
  for (let c = 0; c < ultCol; c++) {
    if (fo[c] && !fd[c] && vd[c] === '') (grupos[fo[c]] = grupos[fo[c]] || []).push(colLetra_(c + 1) + para);
  }
  const chaves = Object.keys(grupos);
  if (!chaves.length) return;   // a linha já veio pronta (fórmulas arrastadas): não mexe
  origem.copyTo(destino, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  // monta a linha inteira e grava em poucos blocos: cada bloco vai da 1ª à última célula a preencher e só
  // é interrompido por célula que já tem valor digitado (essa não é tocada)
  const alvo = [];
  for (let c = 0; c < ultCol; c++) alvo.push(fo[c] && !fd[c] && vd[c] === '' ? fo[c] : (fd[c] || null));
  let c = 0;
  while (c < ultCol) {
    if (!(fo[c] && !fd[c] && vd[c] === '')) { c++; continue; }
    let fim = c;
    for (let k = c + 1; k < ultCol; k++) {
      if (vd[k] !== '' && !fd[k]) break;   // valor digitado: o bloco para antes dele
      if (fo[k] && !fd[k] && vd[k] === '') fim = k;
    }
    const bloco = [];
    for (let k = c; k <= fim; k++) bloco.push(alvo[k] == null ? '' : alvo[k]);
    sh.getRange(para, c + 1, 1, fim - c + 1).setFormulasR1C1([bloco]);
    c = fim + 1;
  }
}

/** Apaga um produto/observação (só as colunas de digitação do comprador). Se alguma loja já pediu, não apaga. */
function compradorExcluirLinha(login, senha, aba, linha) {
  const acesso = validarComprador_(login, senha, aba);
  // pedidos com produtos fixos (FLV): só o administrador exclui
  if (typeof FLV_FIXOS !== 'undefined' && FLV_FIXOS.indexOf(String(aba)) >= 0 && !ehAdm_(acesso))
    throw new Error('Os produtos de ' + aba + ' são fixos: só o administrador pode excluir.');
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const H = CONFIG.LINHA_CABECALHO;
  linha = Number(linha) || 0;
  if (linha <= H) throw new Error('Linha inválida.');
  const ultCol = Math.max(sh.getLastColumn(), 1);
  const topo = sh.getRange(1, 1, H, ultCol).getDisplayValues();
  const cab = topo[H - 1].map(norm_), C = colunasComprador_(cab);
  const faixa = sh.getRange(linha, 1, 1, ultCol);
  const formulas = faixa.getFormulas()[0], atual = faixa.getDisplayValues()[0];
  if (!String(atual[C.cod]).trim() && !String(atual[C.desc]).trim()) throw new Error('Essa linha já está vazia.');
  let pediram = 0;
  for (let c = 1; c < cab.length; c++) {
    const n = String(topo[CONFIG.LINHA_NUM_LOJA - 1][c]).trim();
    if (cab[c] !== 'PEDIDO' || n === '' || isNaN(Number(n))) continue;
    const v = String(atual[c]).trim();
    if (v !== '' && v !== '0') pediram++;
  }
  if (pediram > 0) throw new Error(pediram + (pediram === 1 ? ' loja já pediu' : ' lojas já pediram') + ' este produto. Não é possível excluir pelo site.');
  const escritas = [];
  ['forn', 'cod', 'desc', 'ean', 'cx', 'custo', 'preco', 'minimo', 'encarte'].forEach(function (k) { if (C[k] >= 0 && !formulas[C[k]]) escritas.push({ c: C[k], v: '' }); });
  vcGravarCelulas_(ss, sh, aba, linha, escritas);
  vcEsquecerRetrato_(aba);
  return { linhaExcluida: linha };
}

/**
 * EXCLUIR VÁRIOS de uma vez (o comprador marca os produtos na lista). itens = [{ linha, cod, desc }]
 * Uma leitura e uma gravação para todos. Cada linha é conferida: tem de ser o mesmo produto (código; sem código, descrição)
 * e nenhuma loja pode ter pedido. Devolve { excluidas: [linhas], recusadas: [{ linha, descricao, motivo }] }.
 */
function compradorExcluirLinhas(login, senha, aba, itens) {
  const acesso = validarComprador_(login, senha, aba);
  if (typeof FLV_FIXOS !== 'undefined' && FLV_FIXOS.indexOf(String(aba)) >= 0 && !ehAdm_(acesso))
    throw new Error('Os produtos de ' + aba + ' são fixos: só o administrador pode excluir.');
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const H = CONFIG.LINHA_CABECALHO;
  const ultCol = Math.max(sh.getLastColumn(), 1), ult = Math.max(sh.getLastRow(), H);
  const faixa = sh.getRange(1, 1, ult, ultCol);
  const g = faixa.getDisplayValues(), fm = sh.virtual ? null : faixa.getFormulas();
  const cab = g[H - 1].map(norm_), C = colunasComprador_(cab);
  const colsPed = [];
  for (let c = 1; c < cab.length; c++) {
    const n = String(g[CONFIG.LINHA_NUM_LOJA - 1][c]).trim();
    if (cab[c] === 'PEDIDO' && n !== '' && !isNaN(Number(n))) colsPed.push(c);
  }
  const txt = function (v) { return String(v == null ? '' : v).trim(); };
  const excluidas = [], recusadas = [], escritas = [], feitas = {};
  (itens || []).forEach(function (it) {
    const linha = Number(it && it.linha) || 0;
    if (feitas[linha]) return;
    const atual = linha > H && linha <= ult ? g[linha - 1] : null;
    const rec = function (m) { recusadas.push({ linha: linha, descricao: txt(it && it.desc) || (atual ? txt(atual[C.desc]) : ''), motivo: m }); };
    if (!atual || (!txt(atual[C.cod]) && !txt(atual[C.desc]))) { rec('a linha já está vazia'); return; }
    // a linha tem de ser o produto que o comprador marcou (a tela pode estar atrasada)
    if (it.cod != null && txt(it.cod) !== txt(atual[C.cod])) { rec('a linha mudou de produto: atualize a tela'); return; }
    if (it.desc != null && (!txt(it.cod) || norm_(it.cod) === 'NOVO') && norm_(it.desc) !== norm_(atual[C.desc])) { rec('a linha mudou de produto: atualize a tela'); return; }
    const pediram = colsPed.filter(function (c) { const v = txt(atual[c]); return v !== '' && v !== '0'; }).length;
    if (pediram > 0) { rec(pediram + (pediram === 1 ? ' loja já pediu' : ' lojas já pediram')); return; }
    ['forn', 'cod', 'desc', 'ean', 'cx', 'custo', 'preco', 'minimo', 'encarte'].forEach(function (k) {
      if (C[k] >= 0 && !(fm && fm[linha - 1][C[k]])) escritas.push({ linha: linha, c: C[k], v: '' });
    });
    feitas[linha] = true; excluidas.push(linha);
  });
  vcGravarLote_(ss, sh, aba, escritas);
  // tira a marca "Estoque no CD" dos códigos excluídos
  try {
    const cods = excluidas.map(function (l) { return txt(g[l - 1][C.cod]); }).filter(function (c) { return c && norm_(c) !== 'NOVO'; });
    if (cods.length) vcCdMarcar_(aba, cods.map(function (c) { return { cod: c, cd: false }; }));
  } catch (e) {}
  vcEsquecerRetrato_(aba);
  return { excluidas: excluidas, recusadas: recusadas };
}

// ---------------- NOME DA OFERTA (D2) E PERÍODO (D3) ----------------
function compradorSalvarCabecalho(login, senha, aba, oferta, periodo) {
  validarComprador_(login, senha, aba);
  const sh = abaPedido_(SpreadsheetApp.getActive(), aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const faixa = sh.getRange('D2:D3');
  const f = faixa.getFormulas();
  if (!f[0][0]) sh.getRange('D2').setValue(String(oferta == null ? '' : oferta).trim());
  if (!f[1][0]) sh.getRange('D3').setValue(String(periodo == null ? '' : periodo).trim());
  SpreadsheetApp.flush();
  const v = sh.getRange('D2:D3').getDisplayValues();
  vcEsquecerRetrato_(aba);
  return { oferta: String(v[0][0]).trim(), periodo: String(v[1][0]).trim() };
}

// ---------------- BLOQUEAR / LIBERAR PARA AS LOJAS (I3) ----------------
/** Troca o cadeado da célula I3 (lista 🔒 / 🔓 da planilha). */
function compradorBloquear(login, senha, aba, bloquear) {
  validarComprador_(login, senha, aba);
  const sh = abaPedido_(SpreadsheetApp.getActive(), aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const cel = sh.getRange('I3');
  if (cel.getFormula()) throw new Error('A célula I3 desta aba tem fórmula: bloqueie pela planilha.');
  const alvo = bloquear ? '🔒' : '🔓';
  let valor = alvo;
  try {
    // usa exatamente o texto que está na lista suspensa da célula
    const regra = cel.getDataValidation();
    const lista = regra && regra.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST ? regra.getCriteriaValues()[0] : [];
    for (let i = 0; i < lista.length; i++) if (String(lista[i]).indexOf(alvo) >= 0) { valor = lista[i]; break; }
  } catch (e) {}
  cel.setValue(valor);
  SpreadsheetApp.flush();
  // já corrige o retrato que as lojas recebem: a próxima atualização delas (segundos) vem com o cadeado novo
  try {
    const r = cacheGet_('retrato');
    if (r && r.abas && r.abas[aba]) { r.abas[aba].liberado = !bloquear; cachePut_('retrato', r, 300); }
  } catch (e) {}
  vcEsquecerRetrato_(aba);
  return { liberado: !bloquear };
}

/**
 * Avisa que a aba mudou: a próxima atualização das lojas relê a planilha (uma leitura só, as outras lojas
 * continuam respondendo na hora com o retrato anterior — não trava o site das lojas enquanto o comprador cadastra).
 */
function vcEsquecerRetrato_(aba) {
  // rápido: só marca o retrato como vencido. Quem entrega a mudança às lojas na hora é "compradorPublicar",
  // que o site chama sozinho logo depois de salvar (por trás, sem o comprador esperar).
  CacheService.getScriptCache().put('retrato_sujo', String(Date.now() + 1000), 600);
}

/** Chamada pelo site logo depois que o comprador salva algo: relê só as abas mexidas e entrega às lojas. */
function compradorPublicar(login, senha, abas) {
  validarComprador_(login, senha);
  (abas || []).slice(0, 5).forEach(function (aba) { if (aba) retratoAtualizarAba_(String(aba)); });
  return true;
}

/** "R$ 9,49" -> 9.49 | "12" -> 12 | "" -> "" | texto que não é número fica como texto */
function vcNumero_(v) {
  const s = String(v == null ? '' : v).replace(/R\$/gi, '').replace(/%/g, '').trim();
  if (s === '') return '';
  const n = s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : s;
}

// ---------------- ESPELHO DE PEDIDO POR FORNECEDOR (mesma regra do menu da planilha) ----------------
function vcTemValor_(valor) {
  if (valor === '' || valor === 0 || valor === '0' || valor === undefined || valor === null) return false;
  const s = valor.toString().toLowerCase();
  return s.indexOf('0 un') === -1 && s !== '0';
}

/** Fornecedores da aba que têm PEDIDO (ou ESTOQUE) maior que zero em alguma loja. */
function compradorFornecedores(login, senha, aba, tipoDado) {
  validarComprador_(login, senha, aba);
  const tipo = String(tipoDado || 'PEDIDO').toUpperCase().trim();
  const sh = abaPedido_(SpreadsheetApp.getActive(), aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const d = sh.getDataRange().getValues();
  if (d.length < 5) return [];
  const lista = [];
  for (let r = 4; r < d.length; r++) {
    const cod = d[r][2] ? d[r][2].toString().trim() : '', desc = d[r][3] ? d[r][3].toString().trim() : '';
    if (cod === '' && desc === '') continue;
    const forn = d[r][1] ? d[r][1].toString().trim() : '';
    if (!forn || lista.indexOf(forn) >= 0) continue;
    for (let c = VISAO_COMPRADOR.PRIMEIRA_LOJA; c < d[r].length; c++) {
      const cab = d[3][c] ? d[3][c].toString().toUpperCase().trim() : '';
      if (cab.indexOf(tipo) === -1) continue;
      if (vcTemValor_(d[r][c])) { lista.push(forn); break; }
    }
  }
  return lista.sort();
}

/** Cabeçalhos (código, descrição, EAN, qtd cx, custo, total + lojas) e itens do fornecedor. */
function compradorEspelho(login, senha, aba, fornecedorNome, tipoDado) {
  validarComprador_(login, senha, aba);
  const tipo = String(tipoDado || 'PEDIDO').toUpperCase().trim();
  const sh = abaPedido_(SpreadsheetApp.getActive(), aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const range = sh.getDataRange();
  const d = range.getValues(), x = range.getDisplayValues();
  if (d.length < 5) return null;
  const P = VISAO_COMPRADOR.PRIMEIRA_LOJA, T = VISAO_COMPRADOR.COL_TOTAL;

  const colsLojas = [];
  for (let c = P; c < d[3].length; c++) {
    const cab = d[3][c] ? d[3][c].toString().toUpperCase().trim() : '';
    if (cab.indexOf(tipo) !== -1) colsLojas.push(c);
  }
  const cabecalhos = [x[3][2] || 'Código', x[3][3] || 'Descrição', x[3][4] || 'Cod Barras', x[3][5] || 'Qtd Cx', x[3][6] || 'Custo Final', x[3][T] || 'Ped. Total'];
  colsLojas.forEach(function (col) {
    let nome = '';
    for (let k = col; k >= P; k--) {
      const p = x[1][k].toString().trim();
      if (p !== '') { nome = p.replace('\n', ' ').replace(/^[^\s]+\s+/, ''); break; }   // tira o primeiro nome (gerente)
    }
    cabecalhos.push(nome || ('Loja Col ' + col));
  });

  const itens = [];
  for (let r = 4; r < d.length; r++) {
    const forn = d[r][1] ? d[r][1].toString().trim() : '';
    if (forn.toUpperCase() !== String(fornecedorNome).toUpperCase()) continue;
    let tem = colsLojas.some(function (c) { return vcTemValor_(d[r][c]); });
    if (!tem && tipo === 'PEDIDO') tem = vcTemValor_(d[r][T]);
    if (!tem) continue;
    const linha = [x[r][2], x[r][3], x[r][4], x[r][5], x[r][6], x[r][T]];
    colsLojas.forEach(function (c) { linha.push(x[r][c] == null ? '' : x[r][c]); });
    itens.push(linha);
  }
  return { cabecalhos: cabecalhos, itens: itens,
    comprador: sh.getRange('A2').getDisplayValue().trim() || aba.toUpperCase(),
    emissao: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') };
}

// ---------------- FINALIZAR PEDIDO: salva no histórico e limpa a aba ----------------
/** Roda fn com a trava da planilha (sem pegar de novo se esta execução já está com ela). */
function vcComTrava_(fn, ms) {
  if (typeof vtTravar_ === 'function') return vtTravar_(fn, ms);
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(ms || 30000)) throw new Error('A planilha está ocupada. Tente de novo em instantes.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/**
 * Mesma regra dos itens "SALVAR Pedidos no Histórico" e "LIMPAR Dados de Pedidos" do menu da planilha:
 *  1) copia as linhas com código (coluna C), da linha 6 em diante, para a aba do histórico
 *     (data | comprador de A2 | D2 - D3 | linha inteira), depois da última linha preenchida;
 *  2) só depois de conferir que o histórico recebeu tudo, limpa a aba (FLV e produtos fixos: só os pedidos das lojas).
 * Proteções para nenhuma informação se perder:
 *  - tudo acontece com a planilha TRAVADA e com os dados relidos já dentro da trava: o que uma loja gravou até o
 *    último instante entra no histórico, e ninguém grava no meio da limpeza;
 *  - planilha nova: TODAS as colunas (todas as lojas, ENCARTE, SALDO CD, OBSERVAÇÃO) e TODAS as linhas, cada loja
 *    na coluna dela no histórico (pelo nº da loja na linha 1; loja que ainda não tem coluna ganha uma no fim);
 *  - se o salvamento falhar, a aba NÃO é limpa; se a limpeza falhar depois de salvar, finalizar de novo NÃO
 *    duplica o histórico (o site lembra o que já salvou e só termina a limpeza).
 */
function compradorFinalizar(login, senha, aba) {
  const acesso = validarComprador_(login, senha, aba);
  const ss = SpreadsheetApp.getActive();
  if (nomesAbasComprador_(ss).indexOf(aba) < 0) throw new Error('A aba ' + aba + ' não é uma aba de pedido.');
  const hist = ss.getSheetByName(CONFIG.ABA_HISTORICO);
  if (!hist) throw new Error('A aba ' + CONFIG.ABA_HISTORICO + ' não foi encontrada.');
  const PRIMEIRA = 6, MAX_LINHAS = 195, MAX_COLUNAS = 66;   // planilha antiga: linhas 6 a 200, colunas A até BN
  const props = PropertiesService.getScriptProperties(), chaveFin = 'FINALIZANDO_' + aba;
  let salvos = 0, destino = 0, cdFora = 0, cd = null, jaSalvo = false;

  vcComTrava_(function () {
    // relê tudo agora, já com a trava (o que estava na memória pode ter alguns segundos)
    if (typeof vtEsquecer_ === 'function') vtEsquecer_();
    vcEsquecerRetrato_(aba);
    // produtos com estoque no CD: o pedido deles é da PEDIDO EXTRA CD. Antes de limpar, atualiza lá as quantidades finais
    // (só dos que ainda estão lá) e eles NÃO entram no histórico por esta aba (entram quando a PEDIDO EXTRA CD for finalizada).
    const marcadosCd = vcEhExtraCd_(aba) ? [] : (vcCdLer_()[aba] || []);
    if (marcadosCd.length && abaPedido_(ss, ABA_EXTRA_CD)) {
      try { cd = vcEnviarCd_(ss, aba, acesso.login, true); }
      catch (e) { throw new Error('Não consegui atualizar a ' + ABA_EXTRA_CD + ' (' + e.message + '). A aba NÃO foi finalizada.'); }
      // produto do CD que não conseguiu entrar na extra: não finaliza (senão ele sairia do histórico E da extra)
      if (cd.erros.length) throw new Error('Estes produtos do CD não entraram na ' + ABA_EXTRA_CD + ': ' + cd.erros.join('; ') + '. Corrija (ou desmarque "Estoque no CD") e finalize de novo. A aba NÃO foi finalizada.');
      if (typeof vtEsquecer_ === 'function') vtEsquecer_();
    }
    const sh = abaPedido_(ss, aba);
    if (!sh) throw new Error('Aba não encontrada: ' + aba);
    const virtual = !!sh.virtual;
    const nLin = virtual ? sh.getLastRow() - PRIMEIRA + 1 : Math.min(MAX_LINHAS, sh.getMaxRows() - PRIMEIRA + 1);
    const nCol = virtual ? sh.getLastColumn() : Math.min(MAX_COLUNAS, sh.getMaxColumns());
    if (nLin <= 0) throw new Error('Nenhum produto nesta aba: não há o que salvar no histórico.');
    // entram as linhas com código (coluna C). Nas abas FLV o produto pode não ter código: entra também quem tem descrição (coluna D).
    const ehFlv = aba.toUpperCase().indexOf('FLV') !== -1;
    const fixo = typeof FLV_FIXOS !== 'undefined' && FLV_FIXOS.indexOf(String(aba)) >= 0;
    const ficaProduto = (ehFlv || fixo) && virtual;   // produtos ficam; só os pedidos das lojas são apagados
    const preenchido = function (v) { return v !== '' && v !== null && typeof v !== 'undefined'; };
    const topo = sh.getRange(1, 1, 1, nCol).getValues()[0];
    const colsPed = [];   // colunas PEDIDO das lojas (nº da loja na linha 1)
    topo.forEach(function (v, i) { if (i >= 12 && /^\d+$/.test(String(v).trim())) colsPed.push(i); });
    const todos = sh.getRange(PRIMEIRA, 1, nLin, nCol).getValues().filter(function (l) { return preenchido(l[2]) || (ehFlv && preenchido(l[3])); });
    if (!todos.length) throw new Error('Nenhum produto nesta aba: não há o que salvar no histórico.');
    if (ficaProduto && !todos.some(function (l) { return colsPed.some(function (c) { return preenchido(l[c]) && String(l[c]).trim() !== ''; }); }))
      throw new Error('Nenhuma loja fez pedido em ' + aba + ': não há o que salvar no histórico. Nada foi alterado.');
    const valores = todos.filter(function (l) { return marcadosCd.indexOf(String(l[2]).trim()) < 0; });   // os do CD ficam fora do histórico
    cdFora = todos.length - valores.length;
    salvos = valores.length;

    if (salvos) {
      // já salvo numa tentativa anterior que não terminou a limpeza? (mesmos dados) -> não salva de novo
      const assinatura = vcAssinatura_(valores);
      let ant = null;
      try { ant = JSON.parse(props.getProperty(chaveFin) || 'null'); } catch (e) {}
      if (ant && ant.ass === assinatura && Date.now() - ant.t < 24 * 3600 * 1000) {
        jaSalvo = true; destino = ant.destino;
      } else {
        const comprador = sh.getRange('A2').getValue();
        const info = sh.getRange('D2').getValue() + ' - ' + sh.getRange('D3').getValue();
        const agora = new Date();
        // planilha nova: cada coluna vai para a coluna certa do histórico; antiga: na mesma posição
        const M = virtual ? vcMapaHistorico_(hist, sh, nCol) : null;
        const bloco = valores.map(function (l) {
          if (!M) return [agora, comprador, info].concat(l);
          const out = new Array(M.largura).fill('');
          out[0] = agora; out[1] = comprador; out[2] = info;
          l.forEach(function (v, c) { if (M.mapa[c] >= 0) out[M.mapa[c]] = v; });
          return out;
        });

        // destino = depois da última linha do histórico que tem ALGUMA coisa nas colunas A até G (data, comprador, oferta, produto...).
        // Olhar só a coluna A era perigoso: se uma gravação ficasse sem data, a seguinte escreveria por cima dela.
        const maxH = hist.getMaxRows();
        destino = 5;
        if (maxH >= 5) {
          const topoH = hist.getRange(5, 1, maxH - 4, Math.min(7, hist.getMaxColumns())).getDisplayValues();
          for (let i = topoH.length - 1; i >= 0; i--) if (topoH[i].join('').trim() !== '') { destino = 5 + i + 1; break; }
        }
        const faltaL = destino + salvos - 1 - maxH;
        if (faltaL > 0) hist.insertRowsAfter(maxH, faltaL);
        const faltaC = bloco[0].length - hist.getMaxColumns();
        if (faltaC > 0) hist.insertColumnsAfter(hist.getMaxColumns(), faltaC);
        // loja (ou coluna extra) que o histórico ainda não tinha: título nas linhas 1, 2 e 4
        if (M) M.novas.forEach(function (n) {
          hist.getRange(1, n.c + 1, 2, 1).setNumberFormat('@').setValues([[n.l1], [n.l2]]);
          hist.getRange(4, n.c + 1).setValue(n.l4);
        });
        hist.getRange(destino, 1, salvos, bloco[0].length).setValues(bloco);

        // DATA (coluna A): garante que ela fica gravada e visível.
        const colData = hist.getRange(destino, 1, salvos, 1);
        let formato = 'dd/MM/yyyy';
        try {
          if (destino > 5) { const f = hist.getRange(destino - 1, 1).getNumberFormat(); if (/[dy]/i.test(f) && /\//.test(f)) formato = f; }
          colData.setNumberFormat(formato);
        } catch (e) {}
        SpreadsheetApp.flush();
        const semData = colData.getDisplayValues().some(function (l) { return String(l[0]).trim() === ''; });
        if (semData) {
          const texto = Utilities.formatDate(agora, Session.getScriptTimeZone(), 'dd/MM/yyyy');
          colData.setNumberFormat('@');
          colData.setValues(valores.map(function () { return [texto]; }));
        }
        SpreadsheetApp.flush();

        // confere antes de limpar: o histórico tem de ter recebido todas as linhas (código na coluna F, descrição na G)
        const conf = hist.getRange(destino, 6, salvos, 2).getValues().filter(function (l) { return preenchido(l[0]) || preenchido(l[1]); }).length;
        if (conf !== salvos) throw new Error('O histórico não confirmou as ' + salvos + ' linhas (achou ' + conf + '). A aba NÃO foi limpa.');
        try { props.setProperty(chaveFin, JSON.stringify({ ass: assinatura, t: Date.now(), destino: destino })); } catch (e) {}
      }
    }

    // limpeza
    const ultCol = sh.getLastColumn();
    if (ficaProduto) {
      const cel = [];
      for (let r = 0; r < nLin; r++) colsPed.forEach(function (c) { cel.push({ r: PRIMEIRA + r, c: c + 1, v: '' }); });
      if (cel.length) sh.gravarCelulas(cel);
    } else if (ehFlv) {
      if (ultCol >= 13) sh.getRange(PRIMEIRA, 13, nLin, ultCol - 12).clearContent();
    } else if (ultCol > 0) {
      sh.getRange(PRIMEIRA, 1, nLin, ultCol).clearContent();
    }
    SpreadsheetApp.flush();
    try { props.deleteProperty(chaveFin); } catch (e) {}   // terminou: a próxima finalização é um pedido novo
  });

  // pedido novo começa sem loja bloqueada e pode bloquear sozinho de novo
  vcMudarTravas_(function (t) { delete t[aba]; });
  try { props.deleteProperty('AUTOTRAVA_' + aba); } catch (e) {}
  try { vcCdLimpar_(aba); } catch (e) {}
  try { CacheService.getScriptCache().remove('vcres_' + aba); } catch (e) {}
  vcEsquecerRetrato_(aba);
  let dataGravada = '';
  try { if (salvos) dataGravada = hist.getRange(destino, 1).getDisplayValue(); } catch (e) {}
  return { aba: aba, salvos: salvos, linhaHistorico: destino, dataGravada: dataGravada, jaEstavaSalvo: jaSalvo,
    cdFora: cdFora, cdAtualizados: cd ? cd.produtos - cd.foraDaExtra - cd.novos : 0, cdNovos: cd ? cd.novos : 0, cdForaDaExtra: cd ? cd.foraDaExtra : 0 };
}

/** "Impressão digital" das linhas que vão para o histórico (para não salvar duas vezes o mesmo pedido). */
function vcAssinatura_(valores) {
  const txt = JSON.stringify(valores.map(function (l) { return l.map(function (v) { return v instanceof Date ? v.getTime() : v; }); }));
  try { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, txt, Utilities.Charset.UTF_8)) + '|' + txt.length; }
  catch (e) { return String(txt.length) + '|' + txt.slice(0, 200); }
}

/**
 * Planilha nova: em que coluna do histórico entra cada coluna da aba (0 = A).
 * A..L (SQ até PEDIDO TOTAL) = mesma posição, 3 colunas para a direita. Lojas: pelo nº da loja na linha 1 do histórico
 * (coluna PEDIDO; a ESTOQUE é a da esquerda). ENCARTE / SALDO CD / OBSERVAÇÃO: pelo título da linha 4.
 * O que o histórico ainda não tem ganha coluna nova no fim (nada é descartado).
 */
function vcMapaHistorico_(hist, sh, nCol) {
  const topoV = sh.getRange(1, 1, 4, nCol).getValues();
  const W = Math.max(hist.getMaxColumns(), 1);
  const topoH = hist.getRange(1, 1, 4, W).getDisplayValues();
  let largura = 15;   // até a última coluna com título (linhas 1, 2 ou 4)
  for (let i = W - 1; i >= 15; i--) if (topoH[0][i] !== '' || topoH[1][i] !== '' || topoH[3][i] !== '') { largura = i + 1; break; }
  const mapa = new Array(nCol).fill(-1), novas = [], porLoja = {};
  for (let c = 0; c < Math.min(12, nCol); c++) mapa[c] = c + 3;
  topoH[0].forEach(function (v, i) { const n = String(v).trim(); if (i >= 15 && /^\d+$/.test(n) && porLoja[String(Number(n))] == null) porLoja[String(Number(n))] = i; });
  const porTitulo = function (t) { for (let i = 15; i < W; i++) if (norm_(topoH[3][i]).indexOf(t) === 0 && !/^\d+$/.test(String(topoH[0][i]).trim())) return i; return -1; };
  for (let c = 12; c < nCol; c++) {
    const n = String(topoV[0][c]).trim(), tit = norm_(topoV[3][c]);
    if (/^\d+$/.test(n)) {                       // coluna PEDIDO da loja n
      let hp = porLoja[String(Number(n))];
      if (hp == null) {
        hp = largura + 1;
        novas.push({ c: largura, l1: '', l2: String(topoV[1][c - 1] || ''), l4: String(topoV[3][c - 1] || 'ESTOQUE') }, { c: largura + 1, l1: String(Number(n)), l2: '', l4: String(topoV[3][c] || 'PEDIDO') });
        largura += 2;
        porLoja[String(Number(n))] = hp;
      }
      mapa[c] = hp;
      if (c - 1 >= 12 && /^ESTOQUE/.test(norm_(topoV[3][c - 1]))) mapa[c - 1] = hp - 1;
    } else if (/^ESTOQUE/.test(tit) || !tit) {
      // ESTOQUE: tratada junto com a PEDIDO da loja (coluna seguinte)
    } else {
      let h = porTitulo(tit.split(' ')[0]);
      if (h < 0) { h = largura; novas.push({ c: largura, l1: '', l2: '', l4: String(topoV[3][c]) }); largura++; }
      mapa[c] = h;
    }
  }
  return { mapa: mapa, novas: novas, largura: largura };
}


/**
 * CONSERTO: preenche a DATA (coluna A) das linhas do HISTORICO PEDIDOS que ficaram sem data.
 * Troque a data abaixo pela data em que o pedido foi salvo, escolha "preencherDatasHistorico" e clique em Executar.
 * Só mexe em linha que tem comprador ou produto e está com a coluna A vazia. O registro mostra quais linhas foram preenchidas.
 */
function preencherDatasHistorico() {
  const DATA = 'dd/mm/aaaa';   // exemplo: '08/10/2026'

  const m = String(DATA).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) { Logger.log('Troque DATA pela data certa, no formato dd/mm/aaaa (ex.: 08/10/2026). Nada foi alterado.'); return; }
  const data = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const hist = SpreadsheetApp.getActive().getSheetByName(CONFIG.ABA_HISTORICO);
  if (!hist) { Logger.log('Aba ' + CONFIG.ABA_HISTORICO + ' não encontrada.'); return; }
  const ult = hist.getLastRow();
  if (ult < 5) { Logger.log('O histórico está vazio.'); return; }
  const v = hist.getRange(5, 1, ult - 4, Math.min(7, hist.getMaxColumns())).getDisplayValues();
  const linhas = [];
  v.forEach(function (l, i) { if (String(l[0]).trim() === '' && l.slice(1).join('').trim() !== '') linhas.push(5 + i); });
  if (!linhas.length) { Logger.log('Nenhuma linha sem data: não havia o que consertar.'); return; }
  linhas.forEach(function (n) { hist.getRange(n, 1).setValue(data).setNumberFormat('dd/MM/yyyy'); });
  Logger.log(linhas.length + ' linha(s) preenchida(s) com ' + DATA + ': da ' + linhas[0] + ' até a ' + linhas[linhas.length - 1]
    + ' | compradores: ' + linhas.map(function (n) { return v[n - 5][1]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', '));
}

// ---------------- PEDIDO DE UMA LOJA (o comprador clica na loja, na aba "Lojas") ----------------
/** Lê na hora o que a loja digitou nesta aba: produto, estoque e pedido. Só consulta. */
function compradorPedidoLoja(login, senha, aba, loja) {
  validarComprador_(login, senha, aba);
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const A = vcAbaRapida_(aba) || lerGrade_(vcLerGrade_(ss, sh, aba), aba);   // retrato em dia = não relê a aba
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão.');
  const L = A.lojas[String(loja)];
  if (!L) throw new Error('A loja ' + loja + ' não tem coluna de pedido nesta aba.');
  return { aba: aba, loja: String(loja), nome: L.nome || ('LOJA ' + loja), liberado: A.liberado, travada: (lerTravas_()[aba] || []).indexOf(String(loja)) >= 0,
    itens: A.produtos.map(function (p, k) {
      return { linha: p.linha, cod: p.cod, descricao: p.descricao, forn: p.forn, qtdCx: p.qtdCx, minimo: p.minimo, encarte: p.encarte || '', estoque: L.est[k] || '', pedido: L.ped[k] == null ? '' : String(L.ped[k]) };
    }) };
}

// ---------------- LOJAS QUE O COMPRADOR PODE ESCOLHER PARA DIGITAR O PEDIDO ----------------
/** Todas as lojas que têm coluna de pedido em alguma aba (número + nome da linha 2). */
function compradorLojas(login, senha) {
  validarComprador_(login, senha);
  const r = retrato_(), m = {};
  r.ordem.forEach(function (aba) {
    const L = r.abas[aba].lojas;
    Object.keys(L).forEach(function (n) { if (!m[n] || !m[n].nome) m[n] = { loja: n, nome: L[n].nome || '' }; });
  });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (x, y) { return Number(x.loja) - Number(y.loja); });
}

// ---------------- BLOQUEAR / LIBERAR UMA LOJA SÓ ----------------
function vcMudarTravas_(mudar) {
  const lock = LockService.getDocumentLock();
  let travou = false;
  try { travou = lock.tryLock(5000); } catch (e) {}
  try {
    const t = lerTravas_();
    mudar(t);
    PropertiesService.getScriptProperties().setProperty('TRAVAS_LOJAS', JSON.stringify(t));
    return t;
  } finally { if (travou) lock.releaseLock(); }
}

/**
 * Bloqueia (ou libera) a digitação de UMA loja nesta aba. A loja vê o pedido como bloqueado.
 * Loja bloqueada conta como "concluída" para o bloqueio automático da aba.
 */
function compradorBloquearLoja(login, senha, aba, loja, bloquear) {
  validarComprador_(login, senha, aba);
  loja = String(Number(loja));
  const t = vcMudarTravas_(function (m) {
    const lista = (m[aba] || []).filter(function (x) { return x !== loja; });
    if (bloquear) lista.push(loja);
    if (lista.length) m[aba] = lista; else delete m[aba];
  });
  // já corrige o retrato que as lojas recebem
  try {
    const r = cacheGet_('retrato');
    if (r && r.abas && r.abas[aba]) { r.abas[aba].travadas = t[aba] || []; cachePut_('retrato', r, 300); }
  } catch (e) {}
  vcEsquecerRetrato_(aba);
  return { loja: loja, travada: !!bloquear, travadas: t[aba] || [] };
}

/**
 * Bloqueia ou libera TODAS as lojas desta aba de uma vez (pedido só para algumas lojas: bloqueia todas e libera as que vão pedir).
 * lojas = números das lojas da aba (a tela manda); liberar apaga todos os bloqueios da aba.
 */
function compradorBloquearLojas(login, senha, aba, lojas, bloquear) {
  validarComprador_(login, senha, aba);
  const lista = [];
  (lojas || []).forEach(function (x) { const n = Number(x); if (n > 0 && lista.indexOf(String(n)) < 0) lista.push(String(n)); });
  if (bloquear && !lista.length) throw new Error('Nenhuma loja para bloquear.');
  const t = vcMudarTravas_(function (m) {
    if (bloquear) m[aba] = lista; else delete m[aba];
  });
  try {
    const r = cacheGet_('retrato');
    if (r && r.abas && r.abas[aba]) { r.abas[aba].travadas = t[aba] || []; cachePut_('retrato', r, 300); }
  } catch (e) {}
  vcEsquecerRetrato_(aba);
  return { travadas: t[aba] || [] };
}

// ---------------- HISTÓRICO DE PEDIDOS (visão do comprador) ----------------
/**
 * Pedidos já finalizados (aba HISTORICO PEDIDOS), agrupados por data + comprador + oferta, do mais novo para o mais antigo.
 * Mostra o total pedido de cada produto. Comprador com abas limitadas vê só o histórico dessas abas.
 */
function compradorHistorico(login, senha) {
  const a = validarComprador_(login, senha);
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.ABA_HISTORICO);
  const H = CONFIG.LINHA_CABECALHO;
  if (!sh) return [];
  const ult = sh.getLastRow();
  if (ult <= H) return [];
  const chave = 'vchist_' + ult;   // muda sozinho quando entra histórico novo
  let todos = cacheGet_(chave);
  if (!todos) {
    const N = Math.min(sh.getLastColumn(), 15);   // A até O: data, comprador, oferta + colunas A..L da aba
    const cab = sh.getRange(H, 1, 1, N).getDisplayValues()[0].map(norm_);
    const achar = function (teste, padrao) { for (let i = 0; i < cab.length; i++) if (teste(cab[i])) return i; return padrao; };
    const C = {
      data: achar(function (x) { return x.indexOf('DATA') === 0; }, 0),
      comp: achar(function (x) { return x === 'COMPRADOR'; }, 1),
      oferta: achar(function (x) { return x.indexOf('PERIODO') >= 0 || x.indexOf('OFERTA') >= 0; }, 2),
      forn: achar(function (x) { return x === 'FORN'; }, 4),
      cod: achar(function (x) { return x.indexOf('COD INTERNO') >= 0; }, 5),
      desc: achar(function (x) { return x.indexOf('DESCRI') === 0; }, 6),
      custo: achar(function (x) { return x.indexOf('CUSTO') >= 0; }, 9),
      preco: achar(function (x) { return x.indexOf('PRECO VENDA') >= 0; }, 11),
      total: N > 14 ? 14 : -1                       // coluna L da aba (total pedido) = coluna O do histórico
    };
    const v = sh.getRange(H + 1, 1, ult - H, N).getDisplayValues();
    const pega = function (l, i) { return i >= 0 && l[i] != null ? String(l[i]).trim() : ''; };
    const grupos = {};
    v.forEach(function (l, idx) {
      if (!pega(l, C.desc) && !pega(l, C.cod)) return;
      const k = pega(l, C.data) + '|' + pega(l, C.comp) + '|' + pega(l, C.oferta);
      if (!grupos[k]) grupos[k] = { data: pega(l, C.data), comprador: pega(l, C.comp), oferta: pega(l, C.oferta), itens: [], ult: 0 };
      grupos[k].ult = idx;
      grupos[k].itens.push({ cod: pega(l, C.cod), descricao: pega(l, C.desc), forn: pega(l, C.forn), custo: pega(l, C.custo), estoque: pega(l, C.preco), pedido: pega(l, C.total) });
    });
    todos = Object.keys(grupos).map(function (k) { return grupos[k]; })
      .sort(function (x, y) { return y.ult - x.ult; }).slice(0, CONFIG.HIST_MAX_PEDIDOS);
    try { cachePut_(chave, todos, CONFIG.CACHE_HIST_SEG); } catch (e) {}
  }
  return todos.filter(function (gr) { return podeAba_(a, gr.comprador); });
}

/**
 * Um pedido do histórico, aberto por loja: para cada produto, quanto cada loja pediu.
 * (data, comprador e oferta = exatamente como vieram do compradorHistorico)
 */
function compradorHistoricoLojas(login, senha, data, comprador, oferta) {
  const a = validarComprador_(login, senha);
  if (!podeAba_(a, comprador)) throw new Error('Você não tem acesso ao histórico de ' + comprador + '.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.ABA_HISTORICO);
  const H = CONFIG.LINHA_CABECALHO;
  if (!sh || sh.getLastRow() <= H) return { lojas: [], itens: [] };
  const ult = sh.getLastRow(), ultCol = sh.getLastColumn();
  const igual = function (l) { return String(l[0]).trim() === String(data).trim() && String(l[1]).trim() === String(comprador).trim() && String(l[2]).trim() === String(oferta).trim(); };
  // acha as linhas desse pedido olhando só as 3 primeiras colunas (rápido); depois lê só esse bloco inteiro
  const chaves = sh.getRange(H + 1, 1, ult - H, 3).getDisplayValues();
  let ini = -1, fim = -1;
  chaves.forEach(function (l, i) { if (igual(l)) { if (ini < 0) ini = i; fim = i; } });
  if (ini < 0) return { lojas: [], itens: [] };
  const topo = sh.getRange(1, 1, H, ultCol).getDisplayValues();
  const cab = topo[H - 1].map(norm_), num = topo[CONFIG.LINHA_NUM_LOJA - 1], nomes = topo[CONFIG.LINHA_NOME_LOJA - 1];
  const achar = function (teste, padrao) { for (let i = 0; i < cab.length; i++) if (teste(cab[i])) return i; return padrao; };
  const cCod = achar(function (x) { return x.indexOf('COD INTERNO') >= 0; }, 5), cDesc = achar(function (x) { return x.indexOf('DESCRI') === 0; }, 6), cTotal = 14;
  const lojas = [];
  for (let c = 1; c < cab.length; c++) {
    const n = String(num[c] == null ? '' : num[c]).trim();
    if (cab[c] !== 'PEDIDO' || n === '' || isNaN(Number(n))) continue;
    lojas.push({ col: c, loja: String(Number(n)), nome: String(nomes[c - 1] || nomes[c] || '').trim() });
  }
  const bloco = sh.getRange(H + 1 + ini, 1, fim - ini + 1, ultCol).getDisplayValues();
  const itens = [];
  bloco.forEach(function (l) {
    if (!igual(l)) return;
    const cod = String(l[cCod] || '').trim(), desc = String(l[cDesc] || '').trim();
    if (!cod && !desc) return;
    itens.push({ cod: cod, descricao: desc, total: String(l[cTotal] == null ? '' : l[cTotal]).trim(), ped: lojas.map(function (x) { return String(l[x.col] == null ? '' : l[x.col]).trim(); }) });
  });
  return { lojas: lojas.map(function (x) { return { loja: x.loja, nome: x.nome }; }), itens: itens };
}

// ---------------- DIAS DA SEMANA EM QUE O PEDIDO APARECE PARA AS LOJAS ----------------
/** dias = lista de 0 (domingo) a 6 (sábado). Vale só para a tela das lojas; o comprador sempre vê as abas dele. */
function compradorSalvarDias(login, senha, aba, dias) {
  validarComprador_(login, senha, aba);
  const lista = [];
  (dias || []).forEach(function (d) { d = Number(d); if (d >= 0 && d <= 6 && d === Math.floor(d) && lista.indexOf(d) < 0) lista.push(d); });
  lista.sort();
  if (!lista.length) throw new Error('Marque pelo menos um dia da semana.');
  const lock = LockService.getDocumentLock();
  let travou = false;
  try { travou = lock.tryLock(5000); } catch (e) {}
  try {
    const m = lerDiasAbas_();
    m[aba] = lista;
    PropertiesService.getScriptProperties().setProperty('DIAS_ABAS', JSON.stringify(m));
  } finally { if (travou) lock.releaseLock(); }
  try {
    const r = cacheGet_('retrato');
    if (r && r.abas && r.abas[aba]) { r.abas[aba].dias = lista; cachePut_('retrato', r, 300); }
  } catch (e) {}
  vcEsquecerRetrato_(aba);
  return { dias: lista };
}

// ---------------- PEDIDO DE TODAS AS LOJAS NA MESMA TELA (produto x loja) ----------------
/** Lê na hora: lojas da aba e, para cada produto, o pedido de cada loja. */
function compradorMatriz(login, senha, aba) {
  validarComprador_(login, senha, aba);
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const A = vcAbaRapida_(aba) || lerGrade_(vcLerGrade_(ss, sh, aba), aba);   // retrato em dia = não relê a aba
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão.');
  const nums = Object.keys(A.lojas).sort(function (x, y) { return Number(x) - Number(y); });
  const infoCd = vcInfoCd_(A, aba);
  return { aba: aba, liberado: A.liberado,
    lojas: nums.map(function (n) { return { loja: n, nome: A.lojas[n].nome || ('LOJA ' + n) }; }),
    itens: A.produtos.map(function (p, k) {
      const cdi = infoCd[p.linha] || {};
      return { linha: p.linha, cod: p.cod, descricao: p.descricao, forn: p.forn, qtdCx: p.qtdCx, encarte: p.encarte || '',
        cd: !!cdi.cd, cdEstoque: cdi.est || '', cdCx: cdi.cx == null ? null : cdi.cx,
        ped: nums.map(function (n) { const v = A.lojas[n].ped[k]; return v == null ? '' : String(v); }) };
    }) };
}

/**
 * Grava o que o comprador digitou para várias lojas de uma vez.
 * mudancas = [{ linha, loja, pedido, cod }]  (cod = código do produto daquela linha, para não gravar em produto errado)
 * Cada alteração entra no Registro de Alterações com o login do comprador.
 */
function compradorSalvarMatriz(login, senha, aba, mudancas) {
  const acesso = validarComprador_(login, senha, aba);
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão.');
  const idx = {};
  A.produtos.forEach(function (p, k) { idx[p.linha] = k; });
  const agora = new Date(), escritas = [], logs = [];
  let ignorados = 0;
  (mudancas || []).forEach(function (m) {
    const k = idx[Number(m.linha)], L = A.lojas[String(Number(m.loja))];
    if (k == null || !L) { ignorados++; return; }
    const p = A.produtos[k];
    if (m.cod != null && String(m.cod).trim() !== String(p.cod || '').trim()) { ignorados++; return; }   // a linha mudou de produto
    const anterior = L.ped[k] == null ? '' : String(L.ped[k]);
    const valor = normalizarPedido_(m.pedido);
    if (String(valor) === anterior) return;
    escritas.push({ linha: p.linha, c: L.col, v: valor });
    logs.push([agora, aba, A.oferta, A.periodo, colLetra_(L.col + 1) + p.linha, p.cod, p.descricao, p.custo, p.preco, p.margem,
      L.nome || ('LOJA ' + m.loja), anterior, valor, 'SITE - ' + acesso.login + ' (comprador)']);
  });
  vcGravarLote_(ss, sh, aba, escritas);
  gravarLog_(ss, logs);
  vcEsquecerRetrato_(aba);
  return { salvos: escritas.length, ignorados: ignorados };
}

// ---------------- PRODUTOS COM ESTOQUE NO CD (vão para a aba PEDIDO EXTRA CD) ----------------
/**
 * O comprador marca no cadastro do produto "Estoque no CD". As lojas continuam pedindo na aba do comprador.
 * O site mostra ao comprador o estoque do CD (coluna ESTOQUE da loja 13) e o total pedido pelas lojas, com alerta
 * quando o pedido passa do estoque (a loja NÃO é impedida de pedir).
 * O botão "Enviar para PEDIDO EXTRA CD" copia esses produtos, com as quantidades das lojas, para a aba PEDIDO EXTRA CD.
 * Marcas guardadas nas propriedades do script: CD_PRODUTOS = { 'ABA': ['codigo', ...] }. Finalizar a aba apaga.
 */
const ABA_EXTRA_CD = 'PEDIDO EXTRA CD';
const LOJA_CD = '13';

function vcEhExtraCd_(aba) { return norm_(aba).replace(/^[^A-Z0-9]+/, '') === ABA_EXTRA_CD; }

function vcCdLer_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CD_PRODUTOS') || '{}') || {}; } catch (e) { return {}; }
}

function vcCdMarcar_(aba, mud) {
  // nada mudou (o caso comum ao editar um produto): não grava nada
  const atual = vcCdLer_()[aba] || [];
  if (mud.every(function (x) { return (atual.indexOf(x.cod) >= 0) === !!x.cd; })) return;
  const lock = LockService.getDocumentLock();
  let travou = false;
  try { travou = lock.tryLock(5000); } catch (e) {}
  try {
    const m = vcCdLer_(), lista = m[aba] || [];
    mud.forEach(function (x) {
      const i = lista.indexOf(x.cod);
      if (x.cd && i < 0) lista.push(x.cod);
      if (!x.cd && i >= 0) lista.splice(i, 1);
    });
    if (lista.length) m[aba] = lista; else delete m[aba];
    PropertiesService.getScriptProperties().setProperty('CD_PRODUTOS', JSON.stringify(m));
  } finally { if (travou) lock.releaseLock(); }
}

function vcCdLimpar_(aba) {
  const m = vcCdLer_();
  if (m[aba]) { delete m[aba]; PropertiesService.getScriptProperties().setProperty('CD_PRODUTOS', JSON.stringify(m)); }
  const e = vcCdEnviadosLer_();
  if (e[aba]) { delete e[aba]; PropertiesService.getScriptProperties().setProperty('CD_ENVIADOS', JSON.stringify(e)); }
}

/** Códigos de cada aba que JÁ foram para a PEDIDO EXTRA CD alguma vez (para saber, ao finalizar, se sumiu de lá ou se nunca foi). */
function vcCdEnviadosLer_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CD_ENVIADOS') || '{}') || {}; } catch (e) { return {}; }
}
function vcCdEnviadosMarcar_(aba, cods) {
  if (!cods.length) return;
  const e = vcCdEnviadosLer_(), lista = e[aba] || [];
  let mudou = false;
  cods.forEach(function (c) { if (lista.indexOf(c) < 0) { lista.push(c); mudou = true; } });
  if (!mudou) return;
  e[aba] = lista;
  PropertiesService.getScriptProperties().setProperty('CD_ENVIADOS', JSON.stringify(e));
}

/** "6 CX (180 Un_Kg) 12 Dias" -> 6 | "4" -> 4 | "2,5 CX" -> 2.5 | vazio/texto -> null */
function vcCaixas_(t) {
  const s = String(t == null ? '' : t).toUpperCase().trim();
  if (!s) return null;
  const m = s.match(/(-?\d+(?:[.,]\d+)?)\s*CX/) || s.match(/^(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return isFinite(n) ? n : null;
}

/** linha -> { cd: marcado?, est: texto do estoque da loja 13, cx: caixas no CD, pedido: soma do pedido das lojas (sem a 13) } */
function vcInfoCd_(A, aba) {
  const marcados = vcCdLer_()[aba] || [], L13 = A.lojas[LOJA_CD], out = {};
  A.produtos.forEach(function (p, k) {
    let pedido = 0;
    Object.keys(A.lojas).forEach(function (n) {
      if (n === LOJA_CD) return;
      const v = vcCaixas_(A.lojas[n].ped[k]);
      if (v) pedido += v;
    });
    out[p.linha] = { cd: marcados.indexOf(String(p.cod || '').trim()) >= 0, est: L13 ? String(L13.est[k] || '') : '',
      cx: L13 ? vcCaixas_(L13.est[k]) : null, pedido: Math.round(pedido * 100) / 100 };
  });
  return out;
}

function vcAnexarCd_(linhas, A, aba) {
  const info = vcInfoCd_(A, aba);
  linhas.forEach(function (l) {
    if (l.tipo !== 'produto') return;
    const i = info[l.linha];
    if (!i) return;
    l.cd = i.cd; l.cdEstoque = i.est; l.cdCx = i.cx; l.cdPedido = i.pedido;
  });
}

/** Botão "Enviar para PEDIDO EXTRA CD": copia os produtos marcados e as quantidades das lojas. Pode apertar de novo: atualiza. */
function compradorEnviarCd(login, senha, aba) {
  const acesso = validarComprador_(login, senha, aba);
  return vcEnviarCd_(SpreadsheetApp.getActive(), aba, acesso.login, false);
}

/**
 * soExistentes = true (usado ao FINALIZAR a aba do comprador): atualiza as quantidades dos produtos que estão na PEDIDO EXTRA CD
 * e INCLUI lá os marcados que nunca foram enviados (antes eles se perdiam: ficavam fora do histórico e não iam para a extra).
 * Quem já foi enviado e não está mais lá (a PEDIDO EXTRA CD já foi finalizada ou o produto foi tirado de lá) não volta.
 * soCods (opcional): só esses códigos (usado quando o produto acabou de ser marcado).
 */
function vcEnviarCd_(ss, aba, quem, soExistentes, soCods) {
  if (vcEhExtraCd_(aba)) throw new Error('Esta já é a aba ' + ABA_EXTRA_CD + '.');
  const sh = abaPedido_(ss, aba), shX = abaPedido_(ss, ABA_EXTRA_CD);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  if (!shX) throw new Error('A aba ' + ABA_EXTRA_CD + ' não existe na planilha.');
  const A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão.');
  const marcados = (vcCdLer_()[aba] || []).filter(function (c) { return !soCods || soCods.indexOf(c) >= 0; });
  const enviados = vcCdEnviadosLer_()[aba] || [];
  const prods = [];
  A.produtos.forEach(function (p, k) { if (marcados.indexOf(String(p.cod || '').trim()) >= 0) prods.push({ p: p, k: k }); });
  if (!prods.length) {
    if (soExistentes) return { produtos: 0, novos: 0, celulas: 0, substituidos: 0, semColuna: [], erros: [], foraDaExtra: 0 };
    throw new Error('Nenhum produto desta aba está marcado como "Estoque no CD".');
  }

  const lerX = function () {
    const X = lerGrade_(vcLerGrade_(ss, shX, ABA_EXTRA_CD), ABA_EXTRA_CD);
    if (!X) throw new Error('A aba ' + ABA_EXTRA_CD + ' não tem o cabeçalho padrão na linha ' + CONFIG.LINHA_CABECALHO + '.');
    const porCod = {};
    X.produtos.forEach(function (p, k) { const c = String(p.cod || '').trim(); if (c && porCod[c] == null) porCod[c] = k; });
    return { X: X, porCod: porCod };
  };
  let g = lerX();

  // 1) produto que ainda não está na PEDIDO EXTRA CD: entra numa linha nova (com fornecedor, custo, preço...)
  const faltando = prods.filter(function (x) { return g.porCod[String(x.p.cod).trim()] == null; });
  const jaFoi = function (x) { return enviados.indexOf(String(x.p.cod).trim()) >= 0; };
  const novos = soExistentes ? faltando.filter(function (x) { return !jaFoi(x); }) : faltando;
  const foraDaExtra = soExistentes ? faltando.filter(jaFoi).length : 0;
  const erros = [];
  if (novos.length) {
    const r = vcSalvarLinhas_(ss, ABA_EXTRA_CD, novos.map(function (x) {
      return { linha: 0, tipo: 'produto', cod: x.p.cod, forn: x.p.forn, qtdCx: x.p.qtdCx, custo: x.p.custo, preco: x.p.preco, minimo: x.p.minimo, encarte: x.p.encarte || '' };
    }));
    r.forEach(function (x, i) { if (!x.ok) erros.push(novos[i].p.descricao + ': ' + x.erro); });
    g = lerX();
  }

  // 2) quantidades das lojas (só onde a loja pediu algo; o que já está na EXTRA CD para as outras lojas não é apagado)
  const X = g.X, escritas = [], logs = [], semColuna = {}, agora = new Date();
  let substituidos = 0, celulas = 0;
  prods.forEach(function (x) {
    const k = g.porCod[String(x.p.cod).trim()];
    if (k == null) return;
    const px = X.produtos[k];
    Object.keys(A.lojas).forEach(function (n) {
      if (n === LOJA_CD) return;
      const v = A.lojas[n].ped[x.k], valor = v == null ? '' : String(v).trim();
      if (valor === '') return;
      const LX = X.lojas[n];
      if (!LX) { semColuna[n] = true; return; }
      const anterior = LX.ped[k] == null ? '' : String(LX.ped[k]).trim();
      const novo = normalizarPedido_(valor);
      if (String(novo) === anterior) return;
      if (anterior !== '' && anterior !== '0') substituidos++;
      escritas.push({ linha: px.linha, c: LX.col, v: novo });
      logs.push([agora, ABA_EXTRA_CD, X.oferta, X.periodo, colLetra_(LX.col + 1) + px.linha, px.cod, px.descricao, px.custo, px.preco, px.margem,
        LX.nome || ('LOJA ' + n), anterior, novo, 'SITE - ' + quem + (soExistentes ? ' (ao finalizar a aba ' : ' (enviado da aba ') + aba + ')']);
      celulas++;
    });
  });
  vcComTrava_(function () { vcGravarLote_(ss, shX, ABA_EXTRA_CD, escritas); }, 20000);
  gravarLog_(ss, logs);
  vcEsquecerRetrato_(ABA_EXTRA_CD);
  vcCdEnviadosMarcar_(aba, prods.filter(function (x) { return g.porCod[String(x.p.cod).trim()] != null; }).map(function (x) { return String(x.p.cod).trim(); }));
  return { produtos: prods.length, novos: novos.length - erros.length, celulas: celulas, substituidos: substituidos,
    semColuna: Object.keys(semColuna).sort(function (a, b) { return Number(a) - Number(b); }), erros: erros, foraDaExtra: foraDaExtra };
}

// ---------------- EXPORTAR O PEDIDO PARA EXCEL ----------------
/** Tudo o que o comprador precisa do pedido, lido direto da planilha (o navegador monta o arquivo .xlsx). */
function compradorExportar(login, senha, aba) {
  validarComprador_(login, senha, aba);
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  const A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
  if (!A) throw new Error('A aba ' + aba + ' não tem o cabeçalho padrão na linha ' + CONFIG.LINHA_CABECALHO + '.');
  A.travadas = lerTravas_()[aba] || [];
  const info = vcInfoCd_(A, aba);
  const nums = Object.keys(A.lojas).sort(function (x, y) { return Number(x) - Number(y); });
  return {
    aba: aba, comprador: A.comprador, oferta: A.oferta, periodo: A.periodo, liberado: A.liberado,
    lojas: nums.map(function (n) { return { loja: n, nome: A.lojas[n].nome || ('LOJA ' + n) }; }),
    produtos: A.produtos.map(function (p, k) {
      const cd = info[p.linha] || {};
      return { seq: p.linha - 5, forn: p.forn, cod: p.cod, descricao: p.descricao, ean: p.ean, qtdCx: p.qtdCx, custo: p.custo, preco: p.preco,
        margem: p.margem, minimo: p.minimo, encarte: p.encarte || '', total: p.total, cd: !!cd.cd, cdEstoque: cd.est || '',
        est: nums.map(function (n) { const v = A.lojas[n].est[k]; return v == null ? '' : String(v); }),
        ped: nums.map(function (n) { const v = A.lojas[n].ped[k]; return v == null ? '' : String(v); }) };
    }),
    observacoes: A.observacoes || [],
    progresso: progressoLojas_(A)
  };
}

// planilha nova: produtos e listas vêm da aba PRODUTOS (A código, B código de barras, C descrição)
(function () {
  try {
    if (PropertiesService.getScriptProperties().getProperty('FONTE') === 'NOVA') {
      VISAO_COMPRADOR.ABA_BASE = 'PRODUTOS';
      VISAO_COMPRADOR.ABA_LISTA_CD = 'PRODUTOS'; VISAO_COMPRADOR.LISTA_CD_COLUNAS = { cod: 1, desc: 3 };
      VISAO_COMPRADOR.ABA_LISTA_FLV = 'PRODUTOS'; VISAO_COMPRADOR.LISTA_FLV_COLUNAS = { cod: 1, desc: 3 };
    }
  } catch (e) {}
})();
