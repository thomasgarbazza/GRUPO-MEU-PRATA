/**
 * PLANILHA NOVA — "abas virtuais"
 *
 * Na planilha nova os pedidos não têm uma aba cada: todos os compradores ficam na aba PEDIDOS e todos os FLV na aba FLV
 * (coluna B = nome do pedido), e oferta/período/cadeado ficam na aba CONFIG PEDIDOS.
 * Para o resto do site continuar igual, cada pedido aparece aqui como uma "aba virtual" com o MESMO desenho da aba antiga:
 *   linha 1 = nº da loja (na coluna PEDIDO) | linha 2 = A2 nome do pedido, D2 oferta, nome da loja (na coluna ESTOQUE)
 *   linha 3 = D3 período, I3 cadeado 🔒/🔓 | linha 4 = títulos | linha 5 vazia | linha 6 em diante = produtos
 *   colunas: A SQ, B FORN, C COD INTERNO, D DESCRIÇÃO, E COD BARRAS, F QTD CX, G CUSTO FINAL, H DE:, I PREÇO VENDA,
 *            J MARGEM (calculada), K PEDIDO MINIMO, L TOTAL (calculado), M em diante ESTOQUE/PEDIDO de cada loja,
 *            e no fim ENCARTE, SALDO CD e OBSERVAÇÃO.
 * Leitura e gravação nessas abas virtuais são traduzidas para a linha/coluna verdadeira da aba PEDIDOS/FLV e da CONFIG PEDIDOS.
 *
 * Liga sozinho quando a propriedade do script FONTE = NOVA (só no projeto da planilha nova). Sem ela, nada aqui é usado.
 */
const VT = {
  CD: 'PEDIDOS', FLV: 'FLV', CONFIG: 'CONFIG PEDIDOS', LOJAS: 'LOJAS',
  PRIMEIRA: 6,     // primeira linha de produto na aba virtual (igual à aba antiga)
  CAB: 4           // linha dos títulos na aba virtual
};

/**
 * TRAVA DA PLANILHA (uma execução por vez em gravações e exclusões de linhas da PEDIDOS/FLV).
 * VT_TRAVA > 0 = esta execução já está com a trava: não pega de novo e, principalmente, não solta antes da hora.
 */
var VT_TRAVA = 0;
function vtTravar_(fn, ms) {
  if (VT_TRAVA > 0) return fn();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(ms || 30000)) throw new Error('A planilha está ocupada. Tente de novo em instantes.');
  VT_TRAVA++;
  try { return fn(); } finally { VT_TRAVA--; lock.releaseLock(); }
}
/** Marca "linhas foram apagadas nesta aba real": quem leu a aba antes confere a linha (pelo ID) antes de gravar. */
function vtMarcaApagou_(nomeAba) { try { CacheService.getScriptCache().put('vt_del_' + nomeAba, Utilities.getUuid(), 21600); } catch (e) {} }

function vtAtiva_() {
  if (vtAtiva_.v === undefined) {
    try { vtAtiva_.v = PropertiesService.getScriptProperties().getProperty('FONTE') === 'NOVA'; } catch (e) { vtAtiva_.v = false; }
  }
  return vtAtiva_.v;
}

/** No lugar de ss.getSheetByName(aba) nas abas de pedido: aba virtual (planilha nova) ou a aba de verdade (planilha atual). */
function abaPedido_(ss, nome) {
  if (!vtAtiva_()) return ss.getSheetByName(nome);
  const cfg = vtConfig_();
  return cfg.porNome[String(nome)] ? vtAba_(String(nome)) : null;
}

// ---------------- leitura das abas reais (uma vez por execução) ----------------
let VT_MEM = null;   // { CD: {vals, disp, cab, cols}, FLV: {...}, cfg, lojas }
function vtEsquecer_() { VT_MEM = null; VT_EST = null; }

function vtSS_() { return SpreadsheetApp.getActive(); }

/**
 * As abas reais só são lidas quando alguém precisa delas (salvar um FLV não lê a PEDIDOS, e vice-versa), e com o
 * serviço Sheets API cada leitura é UMA chamada para todas as abas pedidas juntas (valores + texto formatado).
 */
const VT_ABAS = { CD: VT.CD, FLV: VT.FLV, cfgAba: VT.CONFIG, lojasAba: VT.LOJAS };
const VT_JUNTO = { cfgAba: ['cfgAba', 'lojasAba'], lojasAba: ['cfgAba', 'lojasAba'], CD: ['CD'], FLV: ['FLV'] };

function vtCarregar_(chaves) {
  const M = VT_MEM, faltam = chaves.filter(function (k) { return !M._d.hasOwnProperty(k); });
  if (!faltam.length) return;
  const ss = vtSS_(), shs = {};
  // marca de exclusão de linhas, lida ANTES dos dados (se alguém apagar linhas depois disto, a gravação percebe)
  let marcas = {};
  try { marcas = CacheService.getScriptCache().getAll(faltam.map(function (k) { return 'vt_del_' + VT_ABAS[k]; })) || {}; } catch (e) {}
  faltam.forEach(function (k) {
    shs[k] = ss.getSheetByName(VT_ABAS[k]);
    if (!shs[k] && k !== 'lojasAba') throw new Error('A planilha nova não tem a aba ' + VT_ABAS[k] + '.');
  });
  const comAba = faltam.filter(function (k) { return shs[k]; });
  let feito = false;
  if (typeof Sheets !== 'undefined' && comAba.length) {
    try {
      const ranges = comAba.map(function (k) { return "'" + VT_ABAS[k].replace(/'/g, "''") + "'"; });
      const id = ss.getId();
      const fmt = Sheets.Spreadsheets.Values.batchGet(id, { ranges: ranges, valueRenderOption: 'FORMATTED_VALUE' }).valueRanges;
      const crus = Sheets.Spreadsheets.Values.batchGet(id, { ranges: ranges, valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' }).valueRanges;
      comAba.forEach(function (k, i) {
        const d = fmt[i].values || [[]], v = crus[i].values || [[]];
        const larg = Math.max(1, Math.max.apply(null, d.map(function (l) { return l.length; })), Math.max.apply(null, v.map(function (l) { return l.length; })));
        const n = Math.max(d.length, v.length, 1);
        const pad = function (g, txt) {
          const out = [];
          for (let r = 0; r < n; r++) { const l = (g[r] || []).slice(); while (l.length < larg) l.push(''); out.push(txt ? l.map(function (x) { return x == null ? '' : String(x); }) : l); }
          return out;
        };
        M._d[k] = { sh: shs[k], vals: pad(v, false), disp: pad(d, true) };
      });
      feito = true;
    } catch (e) { /* sem o serviço (ou falhou): lê pelo caminho normal */ }
  }
  if (!feito) comAba.forEach(function (k) {
    const sh = shs[k], ult = Math.max(sh.getLastRow(), 1), uc = Math.max(sh.getLastColumn(), 1);
    const faixa = sh.getRange(1, 1, ult, uc);
    M._d[k] = { sh: sh, vals: faixa.getValues(), disp: faixa.getDisplayValues() };
  });
  faltam.forEach(function (k) {
    if (!shs[k]) { M._d[k] = null; return; }
    if (k === 'CD' || k === 'FLV') { M._d[k].cols = vtColunas_(M._d[k].disp[0] || []); M._d[k].marca = marcas['vt_del_' + VT_ABAS[k]] || ''; }
  });
}

function vtLerTudo_() {
  if (VT_MEM) return VT_MEM;
  VT_MEM = { _d: {} };
  Object.keys(VT_ABAS).forEach(function (k) {
    Object.defineProperty(VT_MEM, k, { enumerable: true, get: function () { vtCarregar_(VT_JUNTO[k]); return VT_MEM._d[k]; } });
  });
  return VT_MEM;
}

/** Posição (0 = coluna A) de cada coluna da aba PEDIDOS/FLV, pelo título. Lojas: "01 MANACÁS - ESTOQUE" / "01 MANACÁS - PEDIDO". */
function vtColunas_(tit) {
  const t = tit.map(function (x) { return norm_(x); });
  const achar = function (f) { for (let i = 0; i < t.length; i++) if (f(t[i])) return i; return -1; };
  const c = {
    id: achar(function (h) { return h === 'ID'; }),
    nome: achar(function (h) { return h === 'COMPRADOR' || h === 'PEDIDO FLV' || h === 'PEDIDO'; }),
    seq: achar(function (h) { return h === 'SEQ'; }),
    forn: achar(function (h) { return h.indexOf('FORNECEDOR') === 0 || h === 'FORN'; }),
    cod: achar(function (h) { return h.indexOf('COD INTERNO') >= 0; }),
    desc: achar(function (h) { return h.indexOf('DESCRI') === 0; }),
    ean: achar(function (h) { return h.indexOf('COD BARRAS') >= 0; }),
    cx: achar(function (h) { return h.indexOf('QTD CX') >= 0; }),
    custo: achar(function (h) { return h.indexOf('CUSTO') === 0; }),
    de: achar(function (h) { return h === 'DE' || h === 'DE:'; }),
    preco: achar(function (h) { return h.indexOf('PRECO VENDA') >= 0; }),
    minimo: achar(function (h) { return h.indexOf('PEDIDO MINIMO') >= 0; }),
    encarte: achar(function (h) { return h === 'ENCARTE'; }),
    cd: achar(function (h) { return h === 'ESTOQUE CD' || h === 'SALDO CD'; }),
    obs: achar(function (h) { return h.indexOf('OBSERVA') === 0; }),
    lancado: achar(function (h) { return h.indexOf('LANCADO') === 0; }),
    lojas: []
  };
  for (let i = 0; i < t.length; i++) {
    const m = t[i].match(/^(\d+)\b.*-\s*PEDIDO$/);
    if (!m) continue;
    const e = i > 0 && /-\s*ESTOQUE$/.test(t[i - 1]) ? i - 1 : -1;
    c.lojas.push({ n: String(Number(m[1])), ped: i, est: e, titulo: String(tit[i]).replace(/\s*-\s*PEDIDO\s*$/i, '').trim() });
  }
  return c;
}

/** Pedidos da CONFIG PEDIDOS: { lista: [...nomes ativos em ordem], porNome: { nome: { linha, tipo, oferta, periodo, cadeado } } } */
function vtConfig_() {
  const M = vtLerTudo_();
  if (M.cfg) return M.cfg;
  const d = M.cfgAba.disp, t = (d[0] || []).map(norm_);
  const col = function (n) { return t.indexOf(n); };
  const C = { nome: col('PEDIDO'), tipo: col('TIPO'), oferta: col('OFERTA'), periodo: col('PERIODO'), cadeado: col('CADEADO'), ativo: col('ATIVO'), ordem: col('ORDEM') };
  const lista = [], porNome = {};
  for (let r = 1; r < d.length; r++) {
    const nome = String(d[r][C.nome] || '').trim();
    if (!nome) continue;
    porNome[nome] = { linha: r + 1, tipo: norm_(d[r][C.tipo]) === 'FLV' ? 'FLV' : 'CD', oferta: String(d[r][C.oferta] || ''), periodo: String(d[r][C.periodo] || ''),
      cadeado: norm_(d[r][C.cadeado]) === 'BLOQUEADO' ? '🔒' : '🔓', ativo: norm_(d[r][C.ativo]) !== 'NAO', ordem: Number(d[r][C.ordem]) || 999 };
    if (porNome[nome].ativo) lista.push(nome);
  }
  lista.sort(function (a, b) { return porNome[a].ordem - porNome[b].ordem; });
  M.cfg = { C: C, lista: lista, porNome: porNome };
  return M.cfg;
}

/** Nome da loja (aba LOJAS, coluna NOME) — ex. "RAFAEL 01 MANACÁS"; sem a aba, o título da coluna. */
function vtNomeLoja_(n, titulo) {
  const M = vtLerTudo_();
  if (M.lojasAba) {
    const d = M.lojasAba.disp;
    for (let r = 1; r < d.length; r++) if (String(Number(d[r][0])) === n) return String(d[r][1] || titulo);
  }
  return titulo;
}

// ---------------- a aba virtual ----------------
function vtAba_(nome) {
  const cfg = vtConfig_().porNome[nome];
  const tipo = cfg.tipo;
  const real = function () { return vtLerTudo_()[tipo]; };
  const R = real(), C = R.cols, N = C.lojas.length;
  const E1 = 13 + 2 * N;                       // 1ª coluna extra (ENCARTE) na aba virtual (1 = A)
  const ULT = E1 + 2;                          // última coluna da aba virtual
  // coluna virtual (1 = A) -> coluna real (0 = A) ou nome de coluna calculada
  const mapa = { 1: C.seq, 2: C.forn, 3: C.cod, 4: C.desc, 5: C.ean, 6: C.cx, 7: C.custo, 8: C.de, 9: C.preco, 10: 'MARGEM', 11: C.minimo, 12: 'TOTAL' };
  C.lojas.forEach(function (l, i) { mapa[13 + 2 * i] = l.est; mapa[14 + 2 * i] = l.ped; });
  mapa[E1] = C.encarte; mapa[E1 + 1] = C.cd; mapa[E1 + 2] = C.obs;

  // linhas reais deste pedido, na ordem da planilha (recalculado sempre: outras linhas podem ter sido apagadas/incluídas)
  const linhasReais = function () {
    const r = real(), out = [];
    for (let i = 1; i < r.vals.length; i++) if (String(r.disp[i][C.nome] || '').trim() === nome) out.push(i + 1);
    return out;
  };
  const num = function (v) {
    if (typeof v === 'number') return v;
    const s = String(v == null ? '' : v).replace(/R\$|\s/g, '');
    if (!s) return null;
    const n = Number(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s);
    return isFinite(n) ? n : null;
  };
  const cabecalho = function (r, c, disp) {   // linhas 1 a 5 da aba virtual
    if (r === 1) { const k = (c - 14) / 2; return c >= 14 && c < E1 && k === Math.floor(k) ? Number(C.lojas[k].n) : ''; }
    if (r === 2) {
      if (c === 1) return nome;
      if (c === 4) return cfg.oferta;
      const k = (c - 13) / 2; return c >= 13 && c < E1 && k === Math.floor(k) ? vtNomeLoja_(C.lojas[k].n, C.lojas[k].titulo) : '';
    }
    if (r === 3) { if (c === 4) return cfg.periodo; if (c === 9) return cfg.cadeado; return ''; }
    if (r === 4) {
      const T = { 1: 'SQ', 2: 'FORN', 3: 'COD INTERNO', 4: 'DESCRIÇÃO DO PRODUTO', 5: 'COD BARRAS', 6: 'QTD CX', 7: 'CUSTO FINAL', 8: 'DE:', 9: 'PREÇO VENDA',
        10: 'MARGEM', 11: 'PEDIDO MINIMO', 12: 'PEDIDO TOTAL' };
      if (T[c]) return T[c];
      if (c >= 13 && c < E1) return (c - 13) % 2 === 0 ? 'ESTOQUE INICIO DO DIA' : 'PEDIDO';
      if (c === E1) return 'ENCARTE'; if (c === E1 + 1) return 'SALDO CD'; if (c === E1 + 2) return 'OBSERVAÇÃO';
    }
    return '';
  };
  const valor = function (r, c, disp, linhas) {   // valor de uma célula da aba virtual
    if (r < VT.PRIMEIRA) return cabecalho(r, c, disp);
    const lr = linhas[r - VT.PRIMEIRA];
    if (!lr) return '';
    const x = real(), lin = (disp ? x.disp : x.vals)[lr - 1] || [];
    const m = mapa[c];
    if (m === 'MARGEM') {
      const cu = num(x.vals[lr - 1][C.custo]), pr = num(x.vals[lr - 1][C.preco]);
      if (cu === null || pr === null || !pr) return '';
      const mg = (pr - cu) / pr;
      return disp ? (mg * 100).toFixed(1).replace('.', ',') + '%' : mg;
    }
    if (m === 'TOTAL') {
      let s = 0;
      C.lojas.forEach(function (l) { const v = num(x.vals[lr - 1][l.ped]); if (v) s += v; });
      return disp ? String(s).replace('.', ',') : s;
    }
    if (m == null || m < 0) return '';
    const v = lin[m];
    return v == null ? '' : v;
  };
  const grade = function (r0, c0, nr, nc, disp) {
    const linhas = linhasReais(), out = [];
    for (let i = 0; i < nr; i++) {
      const l = [];
      for (let j = 0; j < nc; j++) l.push(valor(r0 + i, c0 + j, disp, linhas));
      out.push(l);
    }
    return out;
  };

  // ---------- gravação ----------
  // linha virtual -> linha real (linha nova do pedido: inclui no fim da aba real, com o nome do pedido e um ID)
  const linhaReal = function (rv, linhas) {
    const k = rv - VT.PRIMEIRA;
    if (k < linhas.length) return linhas[k];
    vtTravar_(function () {
      const x = real(), sh = x.sh;
      // todas as linhas novas de uma vez, logo depois da última linha usada da aba (lida agora, dentro da trava)
      const qtd = k - linhas.length + 1;
      const primeira = Math.max(sh.getLastRow(), x.vals.length) + 1;
      if (primeira + qtd - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(200, qtd));
      const quando = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
      const bloco = [];
      for (let i = 0; i < qtd; i++) {
        const ini = new Array(x.vals[0].length).fill('');
        ini[C.nome] = nome;
        if (C.id >= 0) ini[C.id] = Utilities.getUuid().slice(0, 8);
        if (C.lancado >= 0) ini[C.lancado] = quando;
        bloco.push(ini);
      }
      sh.getRange(primeira, 1, qtd, bloco[0].length).setValues(bloco);
      // se outra execução incluiu linhas na aba depois da leitura, x.vals fica com buracos: preenche até a primeira nova
      while (x.vals.length < primeira - 1) { x.vals.push(new Array(x.vals[0].length).fill('')); x.disp.push(new Array(x.vals[0].length).fill('')); }
      bloco.forEach(function (ini, i) { x.vals.push(ini.slice()); x.disp.push(ini.map(String)); linhas.push(primeira + i); });
      SpreadsheetApp.flush();
    }, 20000);
    return linhas[k];
  };
  const gravarCfg = function (campo, v) {
    const cf = vtConfig_(), col = cf.C[campo];
    if (col < 0) return;
    const sh = vtLerTudo_().cfgAba.sh;
    sh.getRange(cfg.linha, col + 1).setValue(v);
    cfg[campo === 'cadeado' ? 'cadeado' : campo] = campo === 'cadeado' ? (v === 'BLOQUEADO' ? '🔒' : '🔓') : v;
  };
  const gravar = function (r0, c0, matriz) {
    const cel = [];
    matriz.forEach(function (l, i) { l.forEach(function (v, j) { cel.push({ r: r0 + i, c: c0 + j, v: v }); }); });
    gravarCelulas(cel);
  };
  // várias células (linha/coluna da aba virtual, 1 = A) numa gravação só
  const gravarCelulas = function (cel) {
    const linhas = linhasReais(), x = real(), escritas = [], codNovo = [], cxNovo = [];
    // "identidade" de cada linha real tocada (ID e código como estavam na leitura), para conferir antes de gravar
    const ident = {};
    const marcar = function (lr) {
      if (ident[lr]) return;
      const v = x.vals[lr - 1] || [];
      ident[lr] = { id: C.id >= 0 ? String(v[C.id] == null ? '' : v[C.id]).trim() : '', cod: C.cod >= 0 ? String(v[C.cod] == null ? '' : v[C.cod]).trim() : '' };
    };
    cel.forEach(function (e) {
      const rv = e.r, cv = e.c, v = e.v;
      (function () {
        if (rv === 2 && cv === 4) return gravarCfg('oferta', String(v));
        if (rv === 3 && cv === 4) return gravarCfg('periodo', String(v));
        if (rv === 3 && cv === 9) return gravarCfg('cadeado', String(v).indexOf('🔒') >= 0 ? 'BLOQUEADO' : 'LIBERADO');
        if (rv < VT.PRIMEIRA) return;
        const m = mapa[cv];
        if (m == null || typeof m !== 'number' || m < 0) return;   // margem/total são calculados
        if (v === '' && rv - VT.PRIMEIRA >= linhas.length) return; // apagar linha que nem existe
        const lr = linhaReal(rv, linhas);
        marcar(lr);
        const antes = String(x.vals[lr - 1][m] == null ? '' : x.vals[lr - 1][m]).trim(), agora = String(v == null ? '' : v).trim();
        // código novo na linha (ou o comprador pediu "buscar o estoque de novo"): estoque das lojas da base de hoje
        if (m === C.cod && agora && (agora !== antes || (e.refaz && /^\d+$/.test(agora))) && codNovo.indexOf(lr) < 0) codNovo.push(lr);
        if (m === C.cx && agora !== antes && cxNovo.indexOf(lr) < 0) cxNovo.push(lr);
        escritas.push({ r: lr, c: m, v: v });
        x.vals[lr - 1][m] = v; x.disp[lr - 1][m] = v == null ? '' : String(v);
      })();
    });
    const porEstoque = function (lr, f) {
      C.lojas.forEach(function (l) {
        if (l.est < 0) return;
        const t = f(l);
        if (t === null) return;
        escritas.push({ r: lr, c: l.est, v: t });
        x.vals[lr - 1][l.est] = t; x.disp[lr - 1][l.est] = t;
      });
    };
    // produto lançado (ou trocado) na linha: estoque de cada loja, da aba ESTOQUE BASE (atualizada 1x por dia)
    codNovo.forEach(function (lr) {
      const e = vtEstoqueDe_(x.vals[lr - 1][C.cod]);
      if (!e) return;   // planilha sem a aba ESTOQUE BASE: não mexe no estoque
      const cx = num(x.vals[lr - 1][C.cx]) || e.emb;   // sem QTD CX digitada, usa a embalagem do relatório de venda
      porEstoque(lr, function (l) { return vtTextoEstoque_(e.est[l.n] || 0, cx, e.temVenda ? (e.venda[l.n] || 0) : null); });
    });
    // QTD CX mudou depois: só refaz a conta das caixas (estoque e dias continuam os do lançamento)
    cxNovo.forEach(function (lr) {
      if (codNovo.indexOf(lr) >= 0) return;
      const cx = num(x.vals[lr - 1][C.cx]);
      porEstoque(lr, function (l) {
        const t = x.vals[lr - 1][l.est], u = vtUnidades_(t);
        return u === null ? null : vtTextoEstoque_(u, cx, null, vtDiasTexto_(t));
      });
    });
    vtGravarConferido_(x, C, nome, escritas, ident);
  };
  // apagar o conteúdo: a linha inteira (coluna A em diante) apaga a linha real; só algumas colunas, só as células
  const limpar = function (r0, c0, nr, nc) {
    const linhas = linhasReais(), x = real();
    if (c0 === 1 && nc >= 12 && r0 >= VT.PRIMEIRA) {
      // quem apagar: identificado pelo ID (e pelo código, nas linhas sem ID). Relê a aba DENTRO da trava e só apaga
      // linha deste pedido: se outra execução incluiu ou apagou linhas no meio, nunca apaga a linha errada.
      const alvo = linhas.slice(r0 - VT.PRIMEIRA, r0 - VT.PRIMEIRA + nr).map(function (lr) {
        const v = x.vals[lr - 1] || [];
        return { id: C.id >= 0 ? String(v[C.id] == null ? '' : v[C.id]).trim() : '', cod: C.cod >= 0 ? String(v[C.cod] == null ? '' : v[C.cod]).trim() : '' };
      });
      vtTravar_(function () {
        const sh = x.sh, ult = sh.getLastRow();
        if (ult < 2) return;
        const larg = Math.max(C.id, C.nome, C.cod) + 1;
        const v = sh.getRange(1, 1, ult, larg).getValues();
        const ids = {}, semId = [];
        alvo.forEach(function (a) { if (a.id) ids[a.id] = 1; else semId.push(a.cod); });
        const apagar = [];
        for (let i = 1; i < v.length; i++) {
          if (String(v[i][C.nome] == null ? '' : v[i][C.nome]).trim() !== nome) continue;
          const id = C.id >= 0 ? String(v[i][C.id] == null ? '' : v[i][C.id]).trim() : '';
          if (id) { if (ids[id]) apagar.push(i + 1); continue; }
          const k = semId.indexOf(C.cod >= 0 ? String(v[i][C.cod] == null ? '' : v[i][C.cod]).trim() : '');
          if (k >= 0) { semId.splice(k, 1); apagar.push(i + 1); }
        }
        if (!apagar.length) return;
        // a planilha não deixa apagar todas as linhas de baixo do cabeçalho: garante sobra
        if (sh.getMaxRows() - apagar.length < 2) sh.insertRowsAfter(sh.getMaxRows(), 10);
        // de baixo para cima, em blocos de linhas seguidas (bem mais rápido que uma por uma)
        apagar.sort(function (a, b) { return b - a; });
        let i = 0;
        while (i < apagar.length) {
          let j = i;
          while (j + 1 < apagar.length && apagar[j + 1] === apagar[j] - 1) j++;
          sh.deleteRows(apagar[j], j - i + 1);
          i = j + 1;
        }
        vtMarcaApagou_(sh.getName());
        SpreadsheetApp.flush();
      });
      vtEsquecer_();
      return;
    }
    const m = [];
    for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) l.push(''); m.push(l); }
    gravar(r0, c0, m);
  };

  const faixa = function (r0, c0, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    return {
      getValues: function () { return grade(r0, c0, nr, nc, false); },
      getDisplayValues: function () { return grade(r0, c0, nr, nc, true); },
      getValue: function () { return grade(r0, c0, 1, 1, false)[0][0]; },
      getDisplayValue: function () { return String(grade(r0, c0, 1, 1, true)[0][0]); },
      getFormulas: function () { return grade(r0, c0, nr, nc, true).map(function (l) { return l.map(function () { return ''; }); }); },
      getFormulasR1C1: function () { return this.getFormulas(); },
      getFormula: function () { return ''; },
      getDataValidation: function () { return null; },
      getNumberFormat: function () { return ''; },
      setNumberFormat: function () { return this; },
      setValue: function (v) { gravar(r0, c0, [[v]]); return this; },
      setValues: function (m) { gravar(r0, c0, m); return this; },
      clearContent: function () { limpar(r0, c0, nr, nc); return this; },
      copyTo: function () {}, setFormulaR1C1: function () {}, setFormulasR1C1: function () {},
      getRow: function () { return r0; }, getColumn: function () { return c0; }, getNumRows: function () { return nr; }, getNumColumns: function () { return nc; }
    };
  };
  const a1 = function (s) {
    const m = String(s).toUpperCase().match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
    const col = function (t) { let n = 0; for (let i = 0; i < t.length; i++) n = n * 26 + t.charCodeAt(i) - 64; return n; };
    const r0 = Number(m[2]), c0 = col(m[1]);
    return m[3] ? faixa(r0, c0, Number(m[4]) - r0 + 1, col(m[3]) - c0 + 1) : faixa(r0, c0, 1, 1);
  };
  const ultLinha = function () { return Math.max(VT.CAB, VT.PRIMEIRA - 1 + linhasReais().length); };
  return {
    virtual: true,
    getName: function () { return nome; },
    getSheetName: function () { return nome; },
    grade: function () { return grade(1, 1, ultLinha(), ULT, true); },
    gravarCelulas: function (cel) { gravarCelulas(cel); },   // [{ r, c (1 = A), v }]
    getRange: function (r, c, nr, nc) { return typeof r === 'string' ? a1(r) : faixa(r, c, nr, nc); },
    getDataRange: function () { return faixa(1, 1, ultLinha(), ULT); },
    getLastRow: ultLinha,
    getLastColumn: function () { return ULT; },
    getMaxRows: function () { return Math.max(200, ultLinha() + 100); },
    getMaxColumns: function () { return ULT; },
    insertRowsAfter: function () {}, insertColumnsAfter: function () {},
    getRangeList: function () { return { setFormulaR1C1: function () {} }; },
    getSheetId: function () { return 0; }
  };
}

/**
 * Grava com segurança: dentro da trava, confere se a linha real ainda é a mesma da leitura.
 * Se ninguém apagou linhas da aba desde a leitura (marca igual), grava direto. Se apagaram (ex.: um pedido foi
 * finalizado), acha a linha de novo pelo ID (ou nome do pedido + código) e grava no lugar certo; linha que não
 * existe mais não é gravada — nunca cai em produto de outro pedido.
 */
function vtGravarConferido_(x, C, nome, escritas, ident) {
  if (!escritas.length) return;
  vtTravar_(function () {
    const sh = x.sh;
    let marca = '';
    try { marca = CacheService.getScriptCache().get('vt_del_' + sh.getName()) || ''; } catch (e) { marca = '?'; }
    if (marca === (x.marca || '')) { vtGravarLote_(sh, escritas); return; }
    const ult = sh.getLastRow();
    const col = function (c) { return c < 0 ? null : sh.getRange(1, c + 1, Math.max(ult, 1), 1).getValues().map(function (l) { return String(l[0] == null ? '' : l[0]).trim(); }); };
    const ids = col(C.id), porId = {};
    if (ids) ids.forEach(function (v, i) { if (v && !porId[v]) porId[v] = i + 1; });
    let nomes = null, cods = null;
    const onde = {};
    const achar = function (lr) {
      if (onde[lr] !== undefined) return onde[lr];
      const s = ident[lr] || {};
      let r = 0;
      if (s.id && ids) r = porId[s.id] || 0;
      else {
        if (!nomes) { nomes = col(C.nome); cods = col(C.cod); }
        const ok = function (i) { return nomes[i - 1] === nome && (!cods || cods[i - 1] === (s.cod || '')); };
        if (lr <= ult && ok(lr)) r = lr;
        else if (s.cod) { for (let i = 2; i <= ult; i++) if (ok(i)) { r = i; break; } }
      }
      onde[lr] = r;
      return r;
    };
    const certas = [];
    let perdidas = 0;
    escritas.forEach(function (e) { const r = achar(e.r); if (r) certas.push({ r: r, c: e.c, v: e.v }); else perdidas++; });
    vtGravarLote_(sh, certas);
    if (perdidas) Logger.log(perdidas + ' célula(s) de ' + nome + ' não gravada(s): a linha não existe mais (pedido finalizado ou produto excluído).');
  });
}

/** Grava várias células da aba real de uma vez (Sheets API; sem ela, célula a célula). */
function vtGravarLote_(sh, escritas) {
  if (!escritas.length) return;
  if (typeof Sheets !== 'undefined') {
    try {
      const ref = "'" + sh.getName().replace(/'/g, "''") + "'!";
      Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW',
        data: escritas.map(function (e) { return { range: ref + colLetra_(e.c + 1) + e.r, values: [[e.v]] }; }) }, sh.getParent().getId());
      return;
    } catch (e) { /* cai no caminho normal */ }
  }
  escritas.forEach(function (e) { sh.getRange(e.r, e.c + 1).setValue(e.v); });
  SpreadsheetApp.flush();
}

// ---------------- ESTOQUE DAS LOJAS NO LANÇAMENTO ----------------
// A planilha de base (aba "base": A = área, B = loja, C = código, F = quantidade) é copiada 1x por dia para a aba ESTOQUE BASE
// desta planilha (código + uma coluna por loja, só "AREA DE VENDA"). Quando o comprador lança um produto, o site preenche
// a coluna ESTOQUE de cada loja daquela linha com esse número — e não mexe mais (é o estoque do dia do lançamento).
const EST = { ABA: 'ESTOQUE BASE', PASTA: '1WJxX8z6J0tNdfJiqju71d4W-42vdWOqd', HORA: 7,   // PASTA = pasta das planilhas de estoque das lojas
  NUMERO_NOVO: { '101': '27', '102': '26' },   // lojas que mudaram de número: relatório antigo -> número novo
  // venda por loja (a mesma planilha que a aba DIAS DE ESTOQUE antiga puxava): aba "CISS ..." —
  // IDEMPRESA (loja) | IDSUBPRODUTO | QTDVENDIDA (venda do período) | QTDPRODUTO (embalagem)
  VENDAS: '1p79lPnz_rrinh7K35KHmD2e3eKJKi-UvzQJ0dJD2CGc',
  DIAS_VENDA: 60 };   // a QTDVENDIDA é a venda de quantos dias

/** Texto do estoque como na planilha antiga: "6 CX (180 Un_Kg) 12 Dias"; sem QTD CX, sem o "CX"; sem venda, sem os dias. */
function vtTextoEstoque_(un, cx, venda, diasTxt) {
  const f = function (n) { return String(Math.round(n * 10) / 10).replace('.', ','); };
  un = Number(un) || 0;
  let t = cx && cx > 0 ? f(un / cx) + ' CX (' + f(un) + ' Un_Kg)' : f(un) + ' Un_Kg';
  if (diasTxt) t += ' ' + diasTxt;
  else if (venda > 0) t += ' ' + Math.max(0, Math.round(un / (venda / EST.DIAS_VENDA))) + ' Dias';
  return t;
}
/** "6 CX (180 Un_Kg) 12 Dias" -> "12 Dias" (ou ''). */
function vtDiasTexto_(t) {
  const m = String(t == null ? '' : t).match(/(-?\d+)\s*Dias/i);
  return m ? m[1] + ' Dias' : '';
}
/** Unidades de um texto de estoque ("6 CX (180 Un_Kg)" -> 180); null se não for nesse formato. */
function vtUnidades_(t) {
  const m = String(t == null ? '' : t).match(/(-?\d+(?:[.,]\d+)?)\s*UN_KG/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

let VT_EST = null;
/**
 * Estoque e venda de um código (aba ESTOQUE BASE): { est: { '1': 12, ... }, venda: { '1': 30, ... }, emb: 12, temVenda }
 * null se a aba não existir.
 */
function vtEstoqueDe_(cod) {
  cod = String(cod == null ? '' : cod).trim();
  if (!VT_EST) {
    const sh = vtSS_().getSheetByName(EST.ABA);
    if (!sh) return null;
    const cab = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(function (h) {
      const t = norm_(h), n = t.replace(/\D/g, '');
      if (t === 'EMB') return { tipo: 'emb' };
      if (/^VENDA/.test(t) && n) return { tipo: 'venda', n: String(Number(n)) };
      if (/^LOJA/.test(t) && n) return { tipo: 'est', n: String(Number(n)) };
      return { tipo: '' };
    });
    VT_EST = { sh: sh, cab: cab, temVenda: cab.some(function (c) { return c.tipo === 'venda'; }), memo: {} };
  }
  const out = { est: {}, venda: {}, emb: null, temVenda: VT_EST.temVenda };
  if (!cod) return out;
  if (VT_EST.memo[cod]) return VT_EST.memo[cod];
  const ult = VT_EST.sh.getLastRow();
  if (ult >= 2) {
    const f = VT_EST.sh.getRange(2, 1, ult - 1, 1).createTextFinder(cod).matchEntireCell(true).findNext();
    if (f) {
      const v = VT_EST.sh.getRange(f.getRow(), 1, 1, VT_EST.cab.length).getValues()[0];
      VT_EST.cab.forEach(function (c, i) {
        if (c.tipo === 'est') out.est[c.n] = Number(v[i]) || 0;
        else if (c.tipo === 'venda') out.venda[c.n] = Number(v[i]) || 0;
        else if (c.tipo === 'emb') out.emb = Number(v[i]) || null;
      });
    }
  }
  VT_EST.memo[cod] = out;
  return out;
}

/**
 * Planilhas de estoque: todas as planilhas com "ESTOQUE" no nome dentro da pasta das bases
 * (01. ESTOQUE LOJAS - 01 a 05, ..., 06. ESTOQUE CD - 13, 07. ESTOQUE LOJAS - 101 e 102).
 * Em cada uma, a aba "base" tem: Descr. Local Estoque | Nome Fantasia | Cód. SubProd. | ... | Estoque Atual | ...
 * As colunas são achadas pelo título (cada planilha pode ter uma ordem diferente).
 */
function vtBases_() {
  const pasta = DriveApp.getFolderById(EST.PASTA);
  const it = pasta.getFilesByType(MimeType.GOOGLE_SHEETS), out = [];
  while (it.hasNext()) {
    const f = it.next();
    if (/ESTOQUE/i.test(f.getName())) out.push({ id: f.getId(), nome: f.getName() });
  }
  out.sort(function (a, b) { return a.nome < b.nome ? -1 : 1; });
  if (!out.length) throw new Error('Não achei planilhas de ESTOQUE na pasta das bases.');
  return out;
}

/**
 * "Buscar o estoque de novo" do comprador: antes, copia AGORA as planilhas de estoque originais para a aba ESTOQUE BASE
 * desta planilha — se a última cópia tiver mais de `minutos`. Se outra pessoa já estiver copiando, espera ela terminar.
 * Devolve true se copiou (ou esperou a cópia de outro).
 */
function vtBaseEstoqueAgora_(minutos) {
  const P = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const ultima = function () { return Number(P.getProperty('ESTOQUE_ATUALIZADO_MS') || 0); };
  const antes = ultima();
  if (Date.now() - antes < (minutos || 0) * 60000) return false;
  if (cache.get('est_copiando')) {
    // outra execução está copiando: espera até 2 min ela terminar
    for (let i = 0; i < 40 && cache.get('est_copiando') && ultima() === antes; i++) Utilities.sleep(3000);
    VT_EST = null;
    return ultima() !== antes;
  }
  cache.put('est_copiando', '1', 300);
  try { atualizarEstoqueBase(); } finally { cache.remove('est_copiando'); }
  VT_EST = null;
  return true;
}

/** Copia o estoque das planilhas de base para a aba ESTOQUE BASE (roda sozinho 1x por dia). */
function atualizarEstoqueBase() {
  const t0 = Date.now(), ss = vtSS_(), fontes = vtBases_();
  if (typeof Sheets === 'undefined') throw new Error('Ligue o serviço Google Sheets API (Serviços +).');

  // lojas da aba LOJAS (nº e nome); o nome da loja na base ("01 MEU PRATA MANACÁS") vira o nº pelo nome igual ou pelo número no nome
  const lojas = [], porNome = {};
  const shL = ss.getSheetByName(VT.LOJAS);
  if (!shL) throw new Error('Falta a aba LOJAS.');
  shL.getRange(2, 1, Math.max(shL.getLastRow() - 1, 1), 2).getDisplayValues().forEach(function (l) {
    const n = String(l[0]).trim();
    if (!/^\d+$/.test(n)) return;
    lojas.push(String(Number(n)));
    porNome[norm_(l[1])] = String(Number(n));
  });
  const lojaDe = {}, semLoja = {};
  const qual = function (nome) {
    if (lojaDe[nome] !== undefined) return lojaDe[nome];
    let n = porNome[norm_(nome)] || '';
    if (!n) {
      const m = String(nome).match(/(?:^|\D)0*(\d{1,3})(?=\D|$)/);
      if (m) {
        const velho = String(Number(m[1])), novo = EST.NUMERO_NOVO[velho] || velho;   // relatório com o número antigo (101/102)
        if (lojas.indexOf(novo) >= 0) n = novo; else if (lojas.indexOf(velho) >= 0) n = velho;
      }
    }
    if (!n) semLoja[nome] = 1;
    return (lojaDe[nome] = n);
  };
  const letra = function (i) { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

  const soma = {}, ordem = [], resumo = [];
  fontes.forEach(function (b) {
    try {
      const tit = ((Sheets.Spreadsheets.Values.get(b.id, 'base!1:1').values || [[]])[0] || []).map(norm_);
      const col = function (f) { for (let i = 0; i < tit.length; i++) if (f(tit[i])) return i; return -1; };
      const cA = col(function (h) { return h.indexOf('LOCAL ESTOQUE') >= 0; });
      const cL = col(function (h) { return h.indexOf('NOME FANTASIA') >= 0; });
      const cC = col(function (h) { return h.indexOf('SUBPROD') >= 0; });
      const cQ = col(function (h) { return h.indexOf('ESTOQUE ATUAL') >= 0; });
      if (cL < 0 || cC < 0 || cQ < 0) { resumo.push(b.nome + ': ERRO não achei as colunas Nome Fantasia / Cód. SubProd. / Estoque Atual'); return; }
      const cols = [cC, cL, cQ].concat(cA >= 0 ? [cA] : []);
      const res = Sheets.Spreadsheets.Values.batchGet(b.id, { ranges: cols.map(function (c) { return 'base!' + letra(c) + ':' + letra(c); }), valueRenderOption: 'UNFORMATTED_VALUE' })
        .valueRanges.map(function (v) { return v.values || []; });
      const val = function (j, i) { const l = res[j][i]; return l && l[0] != null ? l[0] : ''; };
      const lojasDaBase = {};
      for (let i = 1; i < res[0].length; i++) {
        // só a área de venda das lojas e o estoque do CD (fica de fora depósito, avaria etc.)
        if (cA >= 0) { const a = norm_(val(3, i)); if (a.indexOf('AREA DE VENDA') < 0 && a.indexOf('AREA CD ESTOQUE') < 0) continue; }
        const cod = String(val(0, i)).trim(), n = qual(String(val(1, i)).trim());
        if (!cod || !n) continue;
        const qt = typeof val(2, i) === 'number' ? val(2, i) : (Number(String(val(2, i)).replace(/\./g, '').replace(',', '.')) || 0);
        if (!soma[cod]) { soma[cod] = {}; ordem.push(cod); }
        soma[cod][n] = (soma[cod][n] || 0) + qt;
        lojasDaBase[n] = 1;
      }
      resumo.push(b.nome + ': lojas ' + (Object.keys(lojasDaBase).sort(function (a, c) { return a - c; }).join(', ') || 'nenhuma'));
    } catch (e) { resumo.push(b.nome + ': ERRO ' + e.message); }
  });

  // venda de cada produto por loja (para os dias de estoque) e embalagem
  const venda = {}, emb = {};
  let resumoVenda = '';
  if (EST.VENDAS) {
    try {
      const titulos = Sheets.Spreadsheets.get(EST.VENDAS, { fields: 'sheets(properties(title))' }).sheets.map(function (s) { return s.properties.title; });
      const aba = titulos.filter(function (t) { return /^CISS/i.test(t.trim()); })[0];
      if (!aba) throw new Error('não achei a aba CISS');
      const q = "'" + aba.replace(/'/g, "''") + "'!";
      const tit = ((Sheets.Spreadsheets.Values.get(EST.VENDAS, q + '1:1').values || [[]])[0] || []).map(norm_);
      const ix = function (n) { return tit.indexOf(n); };
      const cLj = ix('IDEMPRESA'), cCod = ix('IDSUBPRODUTO') >= 0 ? ix('IDSUBPRODUTO') : ix('IDPRODUTO'), cV = ix('QTDVENDIDA'), cE = ix('QTDPRODUTO');
      if (cLj < 0 || cCod < 0 || cV < 0) throw new Error('não achei as colunas IDEMPRESA / IDSUBPRODUTO / QTDVENDIDA');
      // local do estoque (AREA DE VENDA, DEPOSITO...): o mesmo produto aparece uma vez por local — só conta a área de venda
      let cLoc = -1;
      tit.forEach(function (h, i) { if (cLoc < 0 && /^DESCR.*LOCAL/.test(h.replace(/\s/g, ''))) cLoc = i; });
      const cols = [cLj, cCod, cV, cE >= 0 ? cE : cV].concat(cLoc >= 0 ? [cLoc] : []);
      const rv = Sheets.Spreadsheets.Values.batchGet(EST.VENDAS, { ranges: cols.map(function (c) { return q + letra(c) + ':' + letra(c); }), valueRenderOption: 'UNFORMATTED_VALUE' })
        .valueRanges.map(function (v) { return v.values || []; });
      const vv = function (j, i) { const l = rv[j] && rv[j][i]; return l && l[0] != null ? l[0] : ''; };
      const nume = function (x) { return typeof x === 'number' ? x : (Number(String(x).replace(/\./g, '').replace(',', '.')) || 0); };
      const lojasVenda = {};
      let linhasV = 0;
      for (let i = 1; i < rv[0].length; i++) {
        const lj = String(vv(0, i)).trim();
        if (!/^\d+$/.test(lj)) continue;
        if (cLoc >= 0) { const a = norm_(vv(4, i)); if (a.indexOf('AREA DE VENDA') < 0 && a.indexOf('AREA CD') < 0) continue; }
        const velho = String(Number(lj)), n = lojas.indexOf(EST.NUMERO_NOVO[velho] || velho) >= 0 ? (EST.NUMERO_NOVO[velho] || velho) : (lojas.indexOf(velho) >= 0 ? velho : '');
        const cod = String(vv(1, i)).trim();
        if (!n || !cod) continue;
        if (!venda[cod]) venda[cod] = {};
        venda[cod][n] = (venda[cod][n] || 0) + nume(vv(2, i));
        if (cE >= 0) { const e = nume(vv(3, i)); if (e > 0 && !emb[cod]) emb[cod] = e; }
        if (!soma[cod]) { soma[cod] = {}; ordem.push(cod); }
        lojasVenda[n] = 1; linhasV++;
      }
      resumoVenda = 'Venda (' + aba + ', ' + EST.DIAS_VENDA + ' dias): ' + linhasV + ' linhas, lojas ' + Object.keys(lojasVenda).sort(function (a, c) { return a - c; }).join(', ');
    } catch (e) { resumoVenda = 'Venda: ERRO ' + e.message + ' (o estoque foi atualizado, mas sem os dias de estoque)'; }
  }

  const r3 = function (v) { return Math.round((v || 0) * 1000) / 1000; };
  const dados = [['COD INTERNO', 'EMB'].concat(lojas.map(function (n) { return 'LOJA ' + n; }), lojas.map(function (n) { return 'VENDA ' + n; }))];
  ordem.forEach(function (cod) {
    dados.push([cod, emb[cod] || ''].concat(lojas.map(function (n) { return r3(soma[cod][n]); }), lojas.map(function (n) { return r3((venda[cod] || {})[n]); })));
  });

  const sh = ss.getSheetByName(EST.ABA) || ss.insertSheet(EST.ABA);
  const ref = "'" + EST.ABA + "'";
  if (sh.getMaxRows() < dados.length + 10) sh.insertRowsAfter(sh.getMaxRows(), dados.length + 10 - sh.getMaxRows());
  if (sh.getMaxColumns() < dados[0].length) sh.insertColumnsAfter(sh.getMaxColumns(), dados[0].length - sh.getMaxColumns());
  Sheets.Spreadsheets.Values.clear({}, ss.getId(), ref);
  Sheets.Spreadsheets.Values.update({ values: dados }, ss.getId(), ref + '!A1', { valueInputOption: 'RAW' });
  sh.setFrozenRows(1);
  const quando = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  PropertiesService.getScriptProperties().setProperty('ESTOQUE_ATUALIZADO', quando);
  PropertiesService.getScriptProperties().setProperty('ESTOQUE_ATUALIZADO_MS', String(Date.now()));
  VT_EST = null;   // próxima consulta já lê a base nova
  let fixos = '';
  try { fixos = vtAtualizarEstoqueFixos_(); } catch (e) { fixos = 'FLV fixos: ERRO ' + e.message; }
  Logger.log('✔ ESTOQUE BASE atualizada em ' + Math.round((Date.now() - t0) / 1000) + 's: ' + ordem.length + ' produtos, ' + lojas.length + ' lojas. ' + fixos + ' ' +
    fontes.length + ' planilhas de base:\n' + resumo.join('\n') + '\n' + resumoVenda + '.' +
    (Object.keys(semLoja).length ? ' Lojas da base que não achei na aba LOJAS: ' + Object.keys(semLoja).join(' | ') : ''));
}

/**
 * Pedidos FLV fixos (lista FLV_FIXOS, no Historico.gs): os produtos ficam sempre na tela, então o estoque e os dias
 * deles são refeitos todo dia, logo depois da cópia das 7h. Os outros pedidos guardam o estoque do dia do lançamento.
 */
function vtAtualizarEstoqueFixos_() {
  const lista = typeof FLV_FIXOS !== 'undefined' ? FLV_FIXOS : [];
  if (!lista.length || !vtAtiva_()) return '';
  vtEsquecer_();
  const cfg = vtConfig_(), feitos = [];
  ['CD', 'FLV'].forEach(function (k) {
    const R = vtLerTudo_()[k], C = R.cols, escritas = [];
    let n = 0;
    for (let i = 1; i < R.vals.length; i++) {
      const nome = String(R.disp[i][C.nome] || '').trim();
      if (lista.indexOf(nome) < 0 || !cfg.porNome[nome]) continue;
      const cod = String(R.vals[i][C.cod] == null ? '' : R.vals[i][C.cod]).trim();
      if (!cod) continue;   // produto sem código: não tem como achar o estoque
      const e = vtEstoqueDe_(cod);
      if (!e) return;
      const cxv = R.vals[i][C.cx], cxn = typeof cxv === 'number' ? cxv : Number(String(cxv || '').replace(',', '.'));
      const cx = (cxn > 0 ? cxn : null) || e.emb;
      C.lojas.forEach(function (l) {
        if (l.est < 0) return;
        escritas.push({ r: i + 1, c: l.est, v: vtTextoEstoque_(e.est[l.n] || 0, cx, e.temVenda ? (e.venda[l.n] || 0) : null) });
      });
      n++;
    }
    if (escritas.length) vtGravarLote_(R.sh, escritas);
    if (n) feitos.push(n + ' em ' + R.sh.getName());
  });
  vtEsquecer_();
  try { limparCache(); } catch (e) {}
  return 'FLV fixos com estoque do dia: ' + (feitos.join(', ') || 'nenhum produto com código') + '.';
}

/**
 * Rode UMA vez no projeto da planilha nova: acha a planilha de base, cria a aba ESTOQUE BASE
 * e agenda a atualização automática todo dia às 7h.
 */
function configurarEstoque() {
  atualizarEstoqueBase();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'atualizarEstoqueBase') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('atualizarEstoqueBase').timeBased().everyDays(1).atHour(EST.HORA).create();
  Logger.log('✔ Atualização automática agendada: todo dia por volta das ' + EST.HORA + 'h.');
}

/** Grades (formato da aba antiga) de todos os pedidos ativos — usado pela leitura geral do site (retrato). */
function vtGrades_() {
  vtEsquecer_();
  vtLerTudo_();
  vtCarregar_(['cfgAba', 'lojasAba', 'CD', 'FLV']);   // leitura geral: tudo numa chamada só
  const out = {};
  vtConfig_().lista.forEach(function (nome) { out[nome] = vtAba_(nome).grade(); });
  return out;
}

/**
 * Rode UMA vez no projeto da planilha nova (depois de colar os arquivos):
 * liga o modo planilha nova, deixa o HISTÓRICO com os títulos na linha 4 (como a aba antiga) e cria a aba REGISTRO.
 */
function prepararPlanilhaNova() {
  const ss = SpreadsheetApp.getActive();
  ['PEDIDOS', 'FLV', 'CONFIG PEDIDOS', 'LOJAS', 'PRODUTOS', 'LOGIN'].forEach(function (n) {
    if (!ss.getSheetByName(n)) throw new Error('Esta não é a planilha nova: falta a aba ' + n + '.');
  });
  const h = ss.getSheetByName('HISTÓRICO');
  if (h && String(h.getRange(1, 1).getDisplayValue()).trim() !== '' && String(h.getRange(4, 1).getDisplayValue()).trim() === '') {
    h.insertRowsBefore(1, 3);
    h.getRange(1, 1).setValue('HISTÓRICO DE PEDIDOS (títulos na linha 4)');
  }
  if (!ss.getSheetByName('REGISTRO')) {
    const r = ss.insertSheet('REGISTRO');
    r.getRange(1, 1, 1, 14).setValues([['DATA', 'PEDIDO', 'OFERTA', 'PERÍODO', 'CÉLULA', 'CÓDIGO', 'DESCRIÇÃO', 'CUSTO', 'PREÇO', 'MARGEM', 'LOJA', 'ANTES', 'DEPOIS', 'QUEM']]).setFontWeight('bold');
    r.setFrozenRows(1);
    if (r.getMaxColumns() > 14) r.deleteColumns(15, r.getMaxColumns() - 14);
  }
  PropertiesService.getScriptProperties().setProperty('FONTE', 'NOVA');
  Logger.log('✔ Planilha nova preparada. Modo planilha nova LIGADO (propriedade FONTE = NOVA).');
}
