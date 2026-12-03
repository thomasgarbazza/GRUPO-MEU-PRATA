/**
 * PORTAL DE PEDIDOS DAS LOJAS - MEU PRATA / REDEFRUTI
 * Web App ligado à planilha "01. MEU PRATA / REDEFRUTI - PEDIDO DE LOJAS".
 *
 * Como fica rápido e sempre atualizado:
 *  - todas as abas de comprador são lidas de UMA vez (1 consulta à planilha) e esse
 *    "retrato" é compartilhado por todas as lojas durante 10 s;
 *  - depois de 10 s, o próximo acesso lê de novo: produtos, oferta, período, 🔓/🔒,
 *    estoque e pedidos aparecem sozinhos no site em até ~25 s;
 *  - o salvamento grava só as células alteradas e já corrige o retrato na hora.
 *
 * Mais rápido ainda: ative o serviço avançado "Google Sheets API"
 * (Apps Script > Serviços > + > Google Sheets API > Adicionar). Sem ele o site funciona igual,
 * só que um pouco mais lento a cada leitura.
 */

// ---------------- CONFIGURAÇÃO ----------------
const CONFIG = {
  ABA_ACESSOS: 'LOGIN',
  ABA_ACESSOS_ANTIGA: 'ACESSO SITE',
  ABA_REGISTRO: '✍🏽Registro de Alterações',
  ABA_BASE_DADOS: 'BASE DADOS',
  COL_COMPRADORES: 'R',       // BASE DADOS!R2:R = nomes das abas de comprador
  ABA_HISTORICO: 'HISTORICO PEDIDOS',
  LINHA_NUM_LOJA: 1,          // número da loja (1, 2, ... 101, 102)
  LINHA_NOME_LOJA: 2,         // "RAFAEL 01 MANACÁS"
  LINHA_CABECALHO: 4,         // SQ | FORN | COD INTERNO ...
  RETRATO_SEG: 30,             // de quanto em quanto tempo relê as abas de comprador
  FOLGA_LINHAS: 15,           // lê 15 linhas além da última com dados (produtos novos aparecem sozinhos)
  CACHE_ACESSOS_SEG: 300,     // senhas: 5 min
  CACHE_ABAS_SEG: 300,        // lista de compradores (BASE DADOS!R): 5 min
  CACHE_HIST_SEG: 600,
  HIST_MAX_PEDIDOS: 60,       // quantos pedidos antigos mostrar no histórico
  LOJAS_OPCIONAIS: ['13']     // lojas SEM obrigatoriedade de pedido: não contam como pendentes nem seguram o bloqueio automático
};

// ---------------- WEB APP ----------------
// (doGet e validarAcesso_ ficam no arquivo SSO.gs — login pelo Portal)
// doGet: fica no SSO.gs

/** Login + todos os compradores com produtos, estoque e pedido da loja (1 chamada). */
function iniciar(login, senha) {
  const acesso = validarAcesso_(login, senha);
  // comprador (coluna E = COMPRADOR na aba ACESSO SITE): abre a visão do comprador (arquivo Comprador.gs)
  // comprador entra na hora: os pedidos da loja dele (se tiver) são carregados só quando ele escolhe "pedido da loja"
  if (acesso.perfil === 'comprador') return { login: acesso.login, loja: acesso.loja, nome: acesso.nome, perfil: 'comprador', temLoja: !!acesso.temLoja, compradores: [] };
  const r = retrato_();
  const compradores = [];
  r.ordem.forEach(function (aba) {
    const c = paraLoja_(aba, r.abas[aba], acesso.loja, acesso.perfil === 'comprador');
    if (c) compradores.push(c);
  });
  return { login: acesso.login, loja: acesso.loja, nome: acesso.nome, perfil: acesso.perfil || 'loja', temLoja: !!acesso.temLoja, compradores: compradores };
}

/**
 * Atualização automática: o site manda a assinatura (v) de cada comprador que já tem
 * e recebe de volta SÓ os compradores que mudaram. Se nada mudou, a resposta vem vazia.
 */
function atualizar(login, senha, versoes, forcar, versao, onde, tempos) {
  const acesso = validarAcesso_(login, senha);
  // aviso de "online" + tempos medidos no navegador (vem a cada ~30 s junto com a atualização; arquivo Online.gs)
  if ((onde || tempos) && typeof registrarOnline_ === 'function') registrarOnline_(acesso, onde, tempos);
  let r = null;
  // caminho rápido: a loja já tem a versão atual do retrato -> responde "nada mudou" sem baixar o retrato inteiro
  if (!forcar && versao) {
    const meta = metaRetrato_();
    if (meta && String(meta.ver) === String(versao)) {
      const sujo = Number(CacheService.getScriptCache().get('retrato_sujo') || 0);
      if (Date.now() - meta.t < CONFIG.RETRATO_SEG * 1000 && meta.t >= sujo) return { semMudanca: true, ver: meta.ver, ord: meta.ord || '' };
      // retrato vencido: só UMA execução relê a planilha; as outras respondem "nada mudou" na hora
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(0)) return { semMudanca: true, ver: meta.ver };
      try { r = lerRetrato_(); } catch (e) { return { semMudanca: true, ver: meta.ver }; } finally { lock.releaseLock(); }
    }
  }
  if (!r) r = forcar ? retratoAgora_() : retrato_();   // forcar = botão "Atualizar"
  versoes = versoes || {};
  const mudaram = [];
  r.ordem.forEach(function (aba) {
    const c = paraLoja_(aba, r.abas[aba], acesso.loja, acesso.perfil === 'comprador');
    if (c && versoes[aba] !== c.v) mudaram.push(c);
  });
  const abas = r.ordem.filter(function (aba) { return r.abas[aba].lojas[acesso.loja]; });
  return { abas: abas, compradores: mudaram, ver: r.ver || r.t, ord: r.ord || '' };
}

/** Um comprador só. */
function carregarComprador(login, senha, aba) {
  const acesso = validarAcesso_(login, senha);
  const r = retrato_();
  if (!r.abas[aba]) throw new Error('Comprador não encontrado: ' + aba);
  const c = paraLoja_(aba, r.abas[aba], acesso.loja, acesso.perfil === 'comprador');
  if (!c) throw new Error('Loja sem coluna de pedido nesta aba.');
  return c;
}

/**
 * Salva pedidos alterados: itens = [{ linha: 6, pedido: '10', anterior: '5' }, ...]
 * Rápido: não trava a planilha nem relê as abas. Todas as células do lote são gravadas de UMA vez
 * (mesmo quando a loja conclui o pedido e dezenas de produtos viram 0) e o log entra em bloco.
 */
function salvarPedidos(login, senha, aba, itens) {
  const acesso = validarAcesso_(login, senha);
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Aba não encontrada: ' + aba);
  // PLANILHA NOVA: confere cada item com a aba lida AGORA (a mesma leitura que a gravação já faz — não custa nada a mais).
  // Antes a conferência usava o "retrato" guardado, que podia estar atrasado: se o comprador tinha finalizado/trocado os
  // produtos nesse meio tempo, a quantidade da loja podia cair no produto que ocupou a mesma linha.
  if (sh.virtual) return salvarPedidosNova_(ss, sh, aba, itens, acesso);
  // usa o retrato que já existe (ou a reserva); sem nenhum, lê SÓ a aba deste pedido (nunca a planilha inteira)
  const r = cacheGet_('retrato') || cacheGet_('retrato_reserva');
  let A = r && r.abas ? r.abas[aba] : null;
  if (!A) {
    A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
    if (!A) throw new Error('Comprador não encontrado: ' + aba);
    A.travadas = lerTravas_()[aba] || [];
  }
  const L = A.lojas[acesso.loja];
  if (!L) throw new Error('Loja sem coluna de pedido nesta aba.');
  // o retrato pode estar alguns segundos atrasado: antes de recusar, confere o cadeado (I3) direto na planilha
  if (acesso.perfil !== 'comprador') {   // comprador digitando pela loja não é barrado pelos bloqueios
    if (!A.liberado && sh.getRange('I3').getDisplayValue().indexOf('🔒') >= 0) throw new Error('A aba ' + aba + ' está BLOQUEADA 🔒. Fale com o comprador.');
    if ((A.travadas || []).indexOf(String(acesso.loja)) >= 0 && (lerTravas_()[aba] || []).indexOf(String(acesso.loja)) >= 0) {
      throw new Error('A aba ' + aba + ' está BLOQUEADA 🔒 para a sua loja. Fale com o comprador.');
    }
  }
  const agora = new Date();
  const logs = [], grava = [], recusados = [];
  // casa cada item com o produto da linha. "ver" = retrato (rápido); o que não casar é conferido direto na planilha.
  const casar = function (G, LG, lista, ultimaChance) {
    const idx = {};
    G.produtos.forEach(function (p, k) { idx[p.linha] = k; });
    const sobra = [];
    lista.forEach(function (novo) {
      const k = idx[novo.linha];
      const p = k == null ? null : G.produtos[k];
      // linha sem produto, ou com OUTRO produto (o comprador mudou a aba): não grava em produto errado
      if (!p || (novo.cod != null && String(novo.cod).trim() !== String(p.cod || '').trim())) {
        if (ultimaChance) recusados.push({ linha: novo.linha, cod: novo.cod, motivo: !p ? 'a linha ' + novo.linha + ' não tem mais esse produto' : 'a linha ' + novo.linha + ' agora é outro produto (' + (p.descricao || p.cod) + ')' });
        else sobra.push(novo);
        return;
      }
      const anterior = novo.anterior != null ? String(novo.anterior) : (LG.ped[k] || '');
      const valor = normalizarPedido_(novo.pedido);
      if (String(valor) === anterior && String(LG.ped[k] == null ? '' : LG.ped[k]) === String(valor)) return;
      grava.push({ linha: novo.linha, valor: valor });
      logs.push([agora, aba, G.oferta, G.periodo, colLetra_(LG.col + 1) + novo.linha, p.cod, p.descricao,
        p.custo, p.preco, p.margem, LG.nome || ('LOJA ' + acesso.loja), anterior, valor, 'SITE - ' + acesso.login]);
    });
    return sobra;
  };
  let sobra = casar(A, L, itens || [], false);
  let colGrava = L.col;
  if (sobra.length) {
    // o retrato pode estar atrasado (produto incluído/mudado agora há pouco): confere na planilha
    const F = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
    const LF = F && F.lojas[acesso.loja];
    if (!F || !LF) sobra.forEach(function (n) { recusados.push({ linha: n.linha, cod: n.cod, motivo: 'a loja não tem coluna de pedido nesta aba' }); });
    else {
      if (LF.col !== L.col && grava.length) {   // a coluna da loja mudou de lugar: grava tudo pela leitura nova
        grava.length = 0; logs.length = 0;
        casar(F, LF, itens || [], true);
      } else casar(F, LF, sobra, true);
      colGrava = LF.col;
    }
    try { CacheService.getScriptCache().put('retrato_sujo', String(Date.now() + 1000), 600); } catch (e) {}
  }

  gravarCelulas_(ss, sh, aba, colGrava + 1, colLetra_(colGrava + 1), grava);
  gravarLog_(ss, logs);
  return { salvos: logs.length, recusados: recusados };
}

/**
 * Salvar pedido da loja na PLANILHA NOVA. Cada item é conferido com a aba lida nesta mesma execução:
 *  - a linha tem o mesmo produto (código; sem código, a descrição) -> grava nela;
 *  - a linha mudou de produto, mas o produto continua no pedido em outra linha -> grava na linha certa (e avisa a tela para reler);
 *  - o produto não está mais no pedido -> NÃO grava e devolve em "recusados" (a tela mostra o aviso).
 * item = { linha, pedido, cod, desc }
 */
function salvarPedidosNova_(ss, sh, aba, itens, acesso) {
  const A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
  if (!A) throw new Error('Comprador não encontrado: ' + aba);
  const L = A.lojas[acesso.loja];
  if (!L) throw new Error('Loja sem coluna de pedido nesta aba.');
  if (acesso.perfil !== 'comprador') {   // comprador digitando pela loja não é barrado pelos bloqueios
    if (!A.liberado) throw new Error('A aba ' + aba + ' está BLOQUEADA 🔒. Fale com o comprador.');
    if ((lerTravas_()[aba] || []).indexOf(String(acesso.loja)) >= 0) throw new Error('A aba ' + aba + ' está BLOQUEADA 🔒 para a sua loja. Fale com o comprador.');
  }
  const txt = function (v) { return String(v == null ? '' : v).trim(); };
  const semCod = function (c) { return !c || norm_(c) === 'NOVO'; };
  const porLinha = {}, porCod = {}, porDesc = {};   // -1 = repetido no pedido (não dá para saber qual é)
  A.produtos.forEach(function (p, k) {
    porLinha[p.linha] = k;
    const c = txt(p.cod), d = norm_(p.descricao);
    if (!semCod(c)) porCod[c] = porCod[c] === undefined ? k : -1;
    porDesc[d] = porDesc[d] === undefined ? k : -1;
  });
  const agora = new Date(), logs = [], grava = [], recusados = [], remapeados = [], jaVai = {};
  (itens || []).forEach(function (novo) {
    if (!novo) return;
    const cod = novo.cod == null ? null : txt(novo.cod);
    const desc = novo.desc == null ? null : norm_(novo.desc);
    const mesmo = function (k) {
      if (k == null || k < 0) return false;
      const p = A.produtos[k];
      if (cod === null) return desc === null || desc === norm_(p.descricao);       // tela antiga (sem código): confia na linha
      if (cod !== txt(p.cod)) return false;
      return !semCod(cod) || desc === null || desc === norm_(p.descricao);          // sem código de verdade: confere a descrição
    };
    let k = porLinha[Number(novo.linha)];
    if (!mesmo(k)) {
      // a linha não tem mais esse produto: procura o produto no pedido (código; sem código, descrição)
      const k2 = cod !== null && !semCod(cod) ? porCod[cod] : (desc ? porDesc[desc] : undefined);
      if (mesmo(k2)) { k = k2; remapeados.push(Number(novo.linha)); }
      else {
        const p = k == null ? null : A.produtos[k];
        recusados.push({ linha: novo.linha, cod: novo.cod, motivo: p ? 'a linha ' + (novo.linha - 5) + ' agora é outro produto (' + (p.descricao || p.cod) + ')' : 'esse produto não está mais no pedido' });
        return;
      }
    }
    const p = A.produtos[k];
    const naPlanilha = L.ped[k] == null ? '' : String(L.ped[k]);
    const valor = normalizarPedido_(novo.pedido);
    if (String(valor).replace('.', ',') === naPlanilha.replace('.', ',')) return;   // a planilha já está com esse valor
    if (jaVai[p.linha] != null) { grava[jaVai[p.linha]].valor = valor; logs[jaVai[p.linha]][12] = valor; return; }
    jaVai[p.linha] = grava.length;
    grava.push({ linha: p.linha, valor: valor });
    logs.push([agora, aba, A.oferta, A.periodo, colLetra_(L.col + 1) + p.linha, p.cod, p.descricao,
      p.custo, p.preco, p.margem, L.nome || ('LOJA ' + acesso.loja), naPlanilha, valor, 'SITE - ' + acesso.login]);
  });
  gravarCelulas_(ss, sh, aba, L.col + 1, colLetra_(L.col + 1), grava);
  gravarLog_(ss, logs);
  if (remapeados.length || recusados.length) { try { CacheService.getScriptCache().put('retrato_sujo', String(Date.now() + 1000), 600); } catch (e) {} }
  return { salvos: logs.length, recusados: recusados, remapeados: remapeados };
}

/** Grava as células do pedido de uma vez só. */
function gravarCelulas_(ss, sh, aba, col, letra, grava) {
  if (!grava.length) return;
  if (sh.virtual) { sh.gravarCelulas(grava.map(function (g) { return { r: g.linha, c: col, v: g.valor }; })); return; }   // planilha nova: uma gravação só
  if (grava.length === 1) { sh.getRange(grava[0].linha, col).setValue(grava[0].valor); return; }
  if (typeof Sheets !== 'undefined' && !sh.virtual) {
    try {
      const ref = "'" + aba.replace(/'/g, "''") + "'!" + letra;
      Sheets.Spreadsheets.Values.batchUpdate({
        valueInputOption: 'RAW',
        data: grava.map(function (g) { return { range: ref + g.linha, values: [[g.valor]] }; })
      }, ss.getId());
      return;
    } catch (e) { /* sem o serviço avançado (ou falhou): grava pelo caminho normal, abaixo */ }
  }
  // linhas seguidas viram um bloco só
  grava.sort(function (a, b) { return a.linha - b.linha; });
  let i = 0;
  while (i < grava.length) {
    let j = i;
    while (j + 1 < grava.length && grava[j + 1].linha === grava[j].linha + 1) j++;
    sh.getRange(grava[i].linha, col, j - i + 1, 1).setValues(grava.slice(i, j + 1).map(function (g) { return [g.valor]; }));
    i = j + 1;
  }
}

/** Registra as alterações no log. Com várias linhas, entra tudo em bloco (uma loja por vez, para não sobrescrever). */
function gravarLog_(ss, logs) {
  if (!logs.length) return;
  const reg = ss.getSheetByName(CONFIG.ABA_REGISTRO);
  if (!reg) return;
  if (logs.length > 2) {
    const jaTem = typeof VT_TRAVA !== 'undefined' && VT_TRAVA > 0;   // esta execução já está com a trava (ex.: finalizando)
    const lock = jaTem ? null : LockService.getDocumentLock();
    let travou = jaTem;
    if (!jaTem) { try { travou = lock.tryLock(4000); } catch (e) {} }
    if (travou) {
      try {
        const ult = reg.getLastRow();
        const falta = ult + logs.length - reg.getMaxRows();
        if (falta > 0) reg.insertRowsAfter(reg.getMaxRows(), falta);
        reg.getRange(ult + 1, 1, logs.length, logs[0].length).setValues(logs);
        SpreadsheetApp.flush();
        return;
      } catch (e) { /* cai no caminho linha a linha */ } finally { if (lock) lock.releaseLock(); }
    }
  }
  logs.forEach(function (l) { reg.appendRow(l); });   // appendRow não sobrescreve o log de outra loja
}

/** Dados para a impressão (colunas C, D, F, G, I, J, K + estoque e pedido da loja). */
function dadosImpressao(login, senha, aba) {
  const acesso = validarAcesso_(login, senha);
  const r = retrato_();   // reserva: a impressão normal é montada no navegador com o que já está na tela
  const A = r.abas[aba];
  if (!A) throw new Error('Comprador não encontrado: ' + aba);
  const L = A.lojas[acesso.loja];
  if (!L) throw new Error('Loja sem coluna nesta aba.');
  return {
    cabecalhos: A.titulos,
    itens: A.produtos.map(function (p, k) {
      const q = L.est[k] || '';
      return { codigo: p.cod, descricao: p.descricao, colF: p.qtdCx, colG: p.custo, colI: p.preco,
        colJ: p.margem, colK: p.minimo, encarte: p.encarte || '', qtd: (q === '' || q === '0') ? '0' : q, pedido: L.ped[k] || '' };
    }),
    observacoes: A.observacoes || [],
    celulaD2: A.oferta,
    celulaD3: A.periodo,
    loja: L.nome || acesso.nome,
    comprador: aba
  };
}

// ---------------- RETRATO DAS ABAS (compartilhado entre lojas) ----------------
/**
 * Lê todas as abas de comprador de uma vez e guarda por RETRATO_SEG segundos.
 * Formato: { t, ordem: [abas], abas: { BRENO: { oferta, periodo, liberado, titulos, produtos: [...],
 *            lojas: { '8': { nome, col, est: [...], ped: [...] } } } } }
 */
function retrato_() {
  const c = cacheGet_('retrato');
  // "retrato_sujo": o comprador mexeu na aba pelo site -> relê antes do prazo normal
  const sujo = c ? Number(CacheService.getScriptCache().get('retrato_sujo') || 0) : 0;
  if (c && Date.now() - c.t < CONFIG.RETRATO_SEG * 1000 && c.t >= sujo) return c;
  const lock = LockService.getScriptLock();
  if (c) {
    // só UMA execução relê a planilha; as outras respondem na hora com o retrato anterior
    if (!lock.tryLock(0)) return c;
    try { return lerRetrato_(); } catch (e) { return c; } finally { lock.releaseLock(); }
  }
  // SEM retrato na memória (o Google descarta quando quer): antes, CADA loja relia a planilha inteira ao mesmo tempo
  // e a planilha travava para todo mundo. Agora: uma lê; as outras usam a cópia reserva ou esperam essa leitura terminar.
  const reserva = cacheGet_('retrato_reserva');
  if (!lock.tryLock(0)) {
    if (reserva) return reserva;
    let travou = false;
    try { travou = lock.tryLock(30000); } catch (e) {}
    if (!travou) throw new Error('O site está atualizando os pedidos. Tente de novo em alguns segundos.');
    lock.releaseLock();
    const pronto = cacheGet_('retrato');
    if (pronto) return pronto;
    if (!lock.tryLock(30000)) throw new Error('O site está atualizando os pedidos. Tente de novo em alguns segundos.');
  }
  try {
    const pronto = cacheGet_('retrato');   // alguém pode ter acabado de ler enquanto esperávamos
    if (pronto) return pronto;
    try { return lerRetrato_(); } catch (e) { if (reserva) return reserva; throw e; }
  } finally { lock.releaseLock(); }
}

/** Botão "Atualizar" do site: relê a planilha agora — mas só uma execução por vez (as outras recebem o que já existe). */
function retratoAgora_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return retrato_();
  try { return lerRetrato_(); } catch (e) { lock.releaseLock(); return retrato_(); } finally { try { lock.releaseLock(); } catch (e) {} }
}

function lerRetrato_() {
  const inicio = Date.now();
  const ss = SpreadsheetApp.getActive();
  const nomes = nomesAbasComprador_(ss);
  if (vtAtiva_()) {   // planilha nova: todos os pedidos saem das abas PEDIDOS/FLV numa leitura só
    const gv = vtGrades_(), rv = { t: inicio, ordem: [], abas: {} }, tv = lerTravas_(), dv = lerDiasAbas_();
    nomes.forEach(function (n) {
      const a = lerGrade_(gv[n] || [], n);
      if (a && a.produtos.length) { a.travadas = tv[n] || []; a.dias = dv[n] || null; rv.ordem.push(n); rv.abas[n] = a; }
    });
    autoTravar_(ss, rv);
    guardarRetrato_(rv);
    return rv;
  }
  const api = typeof Sheets !== 'undefined' && nomes.length > 0;
  const ref = function (n) { return "'" + n.replace(/'/g, "''") + "'!"; };
  const lote = function (ranges) {
    return Sheets.Spreadsheets.Values.batchGet(ss.getId(), { ranges: ranges, valueRenderOption: 'FORMATTED_VALUE', majorDimension: 'ROWS' })
      .valueRanges.map(function (v) { return v.values || []; });
  };

  // última linha com texto na coluna D de uma grade (produtos + observações)
  const ultimaD = function (linhas) {
    let u = CONFIG.LINHA_CABECALHO;
    linhas.forEach(function (r, i) { if (r && String(r[3] == null ? '' : r[3]).trim()) u = Math.max(u, i + 1); });
    return u;
  };

  // 1) onde cada aba termina: guardado; só procura de novo (coluna D) quando não sabe
  let fim = cacheGet_('fim_abas') || {};
  const faltam = nomes.filter(function (n) { return !fim[n]; });
  if (faltam.length) {
    const colD = api ? lote(faltam.map(function (n) { return ref(n) + 'D1:D'; }))
      : faltam.map(function (n) { const sh = ss.getSheetByName(n); const u = sh ? sh.getLastRow() : 0; return u ? sh.getRange(1, 4, u, 1).getDisplayValues() : []; });
    faltam.forEach(function (n, i) { fim[n] = ultimaD(colD[i].map(function (r) { return [null, null, null, r[0]]; })); });
  }

  // 2) UMA consulta: lê só até a última linha com dados + folga (produto novo aparece sozinho)
  const FOLGA = CONFIG.FOLGA_LINHAS;
  const ate = function (n) { return fim[n] + FOLGA; };
  const grades = api ? lote(nomes.map(function (n) { return ref(n) + 'A1:ZZ' + ate(n); }))
    : nomes.map(function (n) { const sh = ss.getSheetByName(n); return sh ? sh.getRange(1, 1, ate(n), Math.max(sh.getLastColumn(), 1)).getDisplayValues() : []; });

  // t = quando a leitura COMEÇOU: tudo o que foi salvo antes disso já está aqui dentro
  const r = { t: inicio, ordem: [], abas: {} };
  const travas = lerTravas_();   // lojas bloqueadas individualmente pelo comprador
  const diasCfg = lerDiasAbas_();   // dias da semana em que cada aba aparece para as lojas
  nomes.forEach(function (n, i) {
    const real = ultimaD(grades[i]);
    // se os dados encostaram no fim da folga, na próxima leitura procura o fim de novo
    fim[n] = real >= ate(n) ? null : real;
    const a = lerGrade_(grades[i], n);
    if (a && a.produtos.length) { a.travadas = travas[n] || []; a.dias = diasCfg[n] || null; r.ordem.push(n); r.abas[n] = a; }
  });
  autoTravar_(ss, r);
  guardarRetrato_(r);
  try { cachePut_('fim_abas', fim, 600); } catch (e) {}
  return r;
}

/**
 * Guarda o retrato no cache + uma "meta" pequena ({ t: quando leu a planilha, ver: versão }) que as lojas consultam
 * para saber se mudou algo. Se o cache falhar (retrato grande demais), apaga o antigo: nunca deixa as lojas presas num retrato velho.
 */
function guardarRetrato_(r) {
  const cache = CacheService.getScriptCache();
  // a versão só muda quando o conteúdo muda: releitura sem novidade não faz as lojas baixarem tudo de novo
  const sig = assinatura_(JSON.stringify(r.ordem) + JSON.stringify(r.abas));
  const antes = metaRetrato_();
  r.ver = antes && antes.sig === sig ? antes.ver : Date.now();
  // "ordem de atualizar tudo" do administrador (Comprador.gs): viaja junto com o retrato, sem consulta a mais para as lojas
  try { r.ord = cache.get('ord_tudo') || ''; } catch (e) { r.ord = ''; }
  try {
    cachePut_('retrato', r, 300);
    cache.put('retrato_meta', JSON.stringify({ t: r.t, ver: r.ver, sig: sig, ord: r.ord }), 300);
  } catch (e) {
    try { cache.removeAll(['retrato', 'retrato_meta']); } catch (e2) {}
    try { PropertiesService.getScriptProperties().setProperty('RETRATO_ERRO', new Date().toISOString() + ' ' + e.message); } catch (e3) {}
  }
  // cópia reserva: se o Google descartar a principal, as lojas continuam sendo atendidas sem reler a planilha
  try { cachePut_('retrato_reserva', r, 21600); } catch (e) {}
}

function metaRetrato_() {
  try { return JSON.parse(CacheService.getScriptCache().get('retrato_meta') || 'null'); } catch (e) { return null; }
}

/**
 * O comprador mexeu numa aba pelo site: relê SÓ essa aba e troca no retrato na hora (as lojas recebem na próxima consulta,
 * sem esperar a releitura de todas as abas). Se não der, marca o retrato como vencido (relê tudo na próxima consulta).
 */
function retratoAtualizarAba_(aba) {
  const cache = CacheService.getScriptCache();
  cache.put('retrato_sujo', String(Date.now() + 1000), 600);   // a próxima leitura que COMEÇAR depois disso já traz a mudança
  if (!aba) return;
  const lock = LockService.getScriptLock();
  let travou = false;
  try { travou = lock.tryLock(4000); } catch (e) {}
  if (!travou) return;
  try {
    const c = cacheGet_('retrato');
    if (!c || !c.abas) return;   // sem retrato guardado: a próxima consulta já lê tudo
    const ss = SpreadsheetApp.getActive();
    const sh = abaPedido_(ss, aba);
    if (!sh) return;
    let g;
    if (typeof Sheets !== 'undefined' && !sh.virtual) {
      try { g = Sheets.Spreadsheets.Values.get(ss.getId(), "'" + aba.replace(/'/g, "''") + "'!A1:ZZ", { valueRenderOption: 'FORMATTED_VALUE' }).values || []; } catch (e) { g = null; }
    }
    if (!g) g = sh.getRange(1, 1, Math.max(sh.getLastRow(), CONFIG.LINHA_CABECALHO), Math.max(sh.getLastColumn(), 1)).getDisplayValues();
    const a = lerGrade_(g, aba);
    const ordem = (c.ordem || []).filter(function (x) { return x !== aba; });
    if (a && a.produtos.length) {
      a.travadas = lerTravas_()[aba] || [];
      a.dias = lerDiasAbas_()[aba] || null;
      c.abas[aba] = a;
      ordem.push(aba);
      ordem.sort();
      autoTravar_(ss, { ordem: [aba], abas: c.abas });
    } else {
      delete c.abas[aba];
    }
    c.ordem = ordem;
    guardarRetrato_(c);   // versão nova (o conteúdo mudou): as lojas recebem; "t" continua o da última leitura completa
  } catch (e) {
    /* não conseguiu: fica a marca de vencido, a próxima consulta relê tudo */
  } finally { lock.releaseLock(); }
}
// ---------------- BLOQUEIO POR LOJA E BLOQUEIO AUTOMÁTICO ----------------
/** { 'ABA': ['8', '12'] } = lojas que o comprador bloqueou naquela aba (guardado nas propriedades do script). */
function lerTravas_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('TRAVAS_LOJAS') || '{}') || {}; } catch (e) { return {}; }
}

/**
 * { 'ABA': [1, 2, 3, 4, 5] } = dias da semana (0 = domingo ... 6 = sábado) em que a aba aparece para as lojas.
 * Definido pelo comprador na tela ("📅 Dias"). Aba sem configuração segue a regra padrão do site.
 */
function lerDiasAbas_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('DIAS_ABAS') || '{}') || {}; } catch (e) { return {}; }
}

/**
 * Quando TODAS as lojas concluíram a digitação (todos os itens preenchidos), a aba é bloqueada sozinha (cadeado da I3).
 * Loja bloqueada individualmente pelo comprador conta como concluída (use para a loja que não vai pedir).
 * Bloqueia uma vez a cada rodada: se o comprador liberar de novo com tudo concluído, o site respeita. Assim que alguma
 * loja volta a ter item em branco (pedido novo, produto novo, aba limpa pelo menu), a marca é apagada e o próximo
 * "todas concluíram" bloqueia de novo.
 * Se não conseguir bloquear, guarda o motivo na propriedade AUTOTRAVA_ERRO (a função diagnosticoBloqueio mostra).
 */
function situacaoAutoTrava_(A) {
  const lojas = Object.keys(A.lojas || {});
  const travadas = A.travadas || [];
  const faltando = [];
  let concluidas = 0;
  lojas.forEach(function (n) {
    if (travadas.indexOf(n) >= 0 || (CONFIG.LOJAS_OPCIONAIS || []).indexOf(n) >= 0) return;   // bloqueada ou sem obrigatoriedade
    const ped = A.lojas[n].ped;
    let vazios = 0;
    for (let k = 0; k < A.produtos.length; k++) if (String(ped[k] == null ? '' : ped[k]).trim() === '') vazios++;
    if (vazios) faltando.push({ loja: n, vazios: vazios }); else concluidas++;
  });
  return { todas: lojas.length > 0 && A.produtos.length > 0 && !faltando.length && concluidas > 0, faltando: faltando, concluidas: concluidas };
}

function autoTravar_(ss, r) {
  let props, guardadas;
  try { props = PropertiesService.getScriptProperties(); guardadas = props.getProperties(); } catch (e) { return; }
  r.ordem.forEach(function (aba) {
    try {
      const A = r.abas[aba];
      const chave = 'AUTOTRAVA_' + aba;
      const s = situacaoAutoTrava_(A);
      if (!s.todas) { if (guardadas[chave]) props.deleteProperty(chave); return; }   // nova rodada: pode bloquear de novo
      if (!A.liberado || guardadas[chave]) return;   // já bloqueada, ou o comprador liberou depois do bloqueio automático
      const sh = abaPedido_(ss, aba);
      if (!sh) return;
      const cel = sh.getRange('I3');
      if (cel.getFormula()) throw new Error('a célula I3 tem fórmula; o site não troca fórmula');
      cel.setValue(valorCadeado_(cel, true));
      props.setProperty(chave, new Date().toISOString());
      A.liberado = false;
    } catch (e) {
      // bloqueio automático nunca pode derrubar a leitura: só anota o motivo
      try { props.setProperty('AUTOTRAVA_ERRO', aba + ' — ' + e.message + ' — ' + new Date().toLocaleString('pt-BR')); } catch (e2) {}
    }
  });
}

/** Texto do cadeado exatamente como está na lista suspensa da célula I3. */
function valorCadeado_(cel, bloquear) {
  const alvo = bloquear ? '🔒' : '🔓';
  try {
    const regra = cel.getDataValidation();
    const lista = regra && regra.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST ? regra.getCriteriaValues()[0] : [];
    for (let i = 0; i < lista.length; i++) if (String(lista[i]).indexOf(alvo) >= 0) return lista[i];
  } catch (e) {}
  return alvo;
}

/** Interpreta a grade de uma aba de comprador (linha 1 = nº loja, linha 4 = cabeçalho). */
function lerGrade_(g, nomeAba) {
  const H = CONFIG.LINHA_CABECALHO;
  if (!g || g.length < H) return null;
  const cel = function (r, c) { return g[r] && g[r][c] != null ? String(g[r][c]).trim() : ''; };
  const numLoja = g[CONFIG.LINHA_NUM_LOJA - 1] || [];
  const cabRaw = g[H - 1] || [];
  const cab = cabRaw.map(norm_);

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
    minimo: achar(function (h) { return h.indexOf('PEDIDO MINIMO') >= 0; })
  };
  if (C.desc < 0) return null;
  const colEnc = colEncarte_(cab, C);

  const lojas = {};
  for (let c = 1; c < cab.length; c++) {
    const n = String(numLoja[c] == null ? '' : numLoja[c]).trim();
    if (cab[c] !== 'PEDIDO' || n === '' || isNaN(Number(n))) continue;
    lojas[String(Number(n))] = { nome: cel(CONFIG.LINHA_NOME_LOJA - 1, c - 1) || cel(CONFIG.LINHA_NOME_LOJA - 1, c), col: c, est: [], ped: [] };
  }

  const produtos = [], observacoes = [], obsLinhas = [];   // obsLinhas = observações com a linha (área do comprador)
  for (let r = H; r < g.length; r++) {
    if (!cel(r, C.desc)) continue;
    // texto na coluna D sem código = observação do comprador (vai para o site e para a impressão)
    if (C.cod >= 0 && !cel(r, C.cod) && !abaEhFlv_(cel(1, 0), nomeAba)) { observacoes.push(cel(r, C.desc)); obsLinhas.push({ linha: r + 1, texto: cel(r, C.desc) }); continue; }
    const p = { linha: r + 1 };
    Object.keys(C).forEach(function (k) { p[k === 'desc' ? 'descricao' : (k === 'cx' ? 'qtdCx' : k)] = C[k] >= 0 ? cel(r, C[k]) : ''; });
    p.total = cel(r, 11);   // coluna L (total pedido)
    p.encarte = colEnc >= 0 ? encarte_(cel(r, colEnc)) : '';   // FISICO / DIGITAL / AMBOS
    produtos.push(p);
    Object.keys(lojas).forEach(function (l) {
      lojas[l].est.push(cel(r, lojas[l].col - 1));
      lojas[l].ped.push(cel(r, lojas[l].col));
    });
  }

  const tit = function (i, padrao) { return i >= 0 && cabRaw[i] ? String(cabRaw[i]).trim() : padrao; };
  const algumaLoja = lojas[Object.keys(lojas)[0]];
  return {
    oferta: cel(1, 3),                              // D2
    periodo: cel(2, 3),                             // D3
    liberado: cel(2, 8).indexOf('🔒') < 0,          // I3
    titulos: { codigo: tit(2, 'Código'), descricao: tit(3, 'Descrição'), colF: tit(5, 'Qtd Cx'), colG: tit(6, 'Custo'),
      colI: tit(8, 'Preço venda'), colJ: tit(9, 'Margem'), colK: tit(10, 'Pedido mínimo'),
      estoque: algumaLoja ? tit(algumaLoja.col - 1, 'Estoque') : 'Estoque', pedido: 'PEDIDO' },
    produtos: produtos,
    observacoes: observacoes,
    obsLinhas: obsLinhas,
    comprador: cel(1, 0),                           // A2
    lojas: lojas
  };
}

/** O que vai para o navegador da loja. */
/** comprador = true: comprador digitando o pedido da loja (os bloqueios não valem para ele). */
function paraLoja_(aba, A, loja, comprador) {
  const L = A && A.lojas[loja];
  if (!L) return null;
  let preenchidos = 0;
  const itens = A.produtos.map(function (p, k) {
    const ped = L.ped[k] || '';
    if (ped !== '') preenchidos++;
    return { linha: p.linha, forn: p.forn, cod: p.cod, descricao: p.descricao, ean: p.ean,
      qtdCx: p.qtdCx, custo: p.custo, preco: p.preco, margem: p.margem, minimo: p.minimo, encarte: p.encarte || '', estoque: L.est[k] || '', pedido: ped };
  });
  // bloqueado para a loja = cadeado da aba (I3) OU loja bloqueada individualmente pelo comprador
  const liberado = comprador ? true : (A.liberado && (A.travadas || []).indexOf(String(loja)) < 0);
  const paraLoja = A.liberado && (A.travadas || []).indexOf(String(loja)) < 0;   // como a LOJA enxerga (o comprador vê como aviso)
  const c = { aba: aba, oferta: A.oferta, periodo: A.periodo, liberado: liberado, bloqueadoParaLoja: !paraLoja, dias: A.dias || null,
    titulos: A.titulos, lojaNome: L.nome || '',   // para a impressão sair na hora, sem nova consulta
    total: itens.length, preenchidos: preenchidos, itens: itens, observacoes: A.observacoes || [] };
  c.v = assinatura_(JSON.stringify(c));
  return c;
}

/** Abas de comprador = nomes em BASE DADOS!R2:R que existem como aba (BASE PEDIDOS fica de fora). */
function nomesAbasComprador_(ss) {
  if (vtAtiva_()) return vtConfig_().lista.slice();   // planilha nova: aba CONFIG PEDIDOS
  const c = cacheGet_('abas');
  if (c) return c;
  let nomes = [];
  const base = ss.getSheetByName(CONFIG.ABA_BASE_DADOS);
  if (base && base.getLastRow() >= 2) {
    const col = CONFIG.COL_COMPRADORES;
    const lista = base.getRange(col + '2:' + col + base.getLastRow()).getDisplayValues()
      .map(function (r) { return String(r[0]).trim(); }).filter(String);
    nomes = ss.getSheets().map(function (sh) { return sh.getName(); })
      .filter(function (n) { return lista.indexOf(n) >= 0; }).sort();
  }
  cachePut_('abas', nomes, CONFIG.CACHE_ABAS_SEG);
  return nomes;
}

/** Rode no editor para o site reler tudo na hora (senhas, lista de compradores, histórico). */
function limparCache() {
  const cache = CacheService.getScriptCache();
  ['retrato', 'retrato_meta', 'retrato_reserva', 'abas', 'acessos', 'acessos_v3', 'acessos_v4', 'acessos_v5', 'fim_abas'].forEach(function (k) {
    const meta = cache.get(k);
    cache.remove(k);
    if (meta && meta.indexOf('__partes:') === 0) {
      const m = meta.split(':');
      const n = Number(m[1]), id = m[2] ? m[2] + '_' : '';
      for (let i = 0; i < n; i++) cache.remove(k + '_' + id + i);
    }
  });
}

// ---------------- HISTÓRICO (somente leitura) ----------------
/** Pedidos anteriores da loja (aba HISTORICO PEDIDOS), agrupados por data + comprador + oferta. */
function historico(login, senha) {
  const acesso = validarAcesso_(login, senha);
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.ABA_HISTORICO);
  if (!sh) return [];
  const ultimaLinha = sh.getLastRow();
  const chave = 'hist_' + acesso.loja + '_' + ultimaLinha;   // muda sozinho quando entra histórico novo
  const c = cacheGet_(chave);
  if (c) return c;

  const topo = sh.getRange(1, 1, CONFIG.LINHA_CABECALHO, sh.getLastColumn()).getDisplayValues();
  const num = topo[CONFIG.LINHA_NUM_LOJA - 1];
  const cab = topo[CONFIG.LINHA_CABECALHO - 1].map(norm_);
  let col = -1;
  for (let i = 1; i < cab.length; i++) {
    if (cab[i] === 'PEDIDO' && num[i] !== '' && String(Number(num[i])) === acesso.loja) { col = i + 1; break; }
  }
  const primeira = CONFIG.LINHA_CABECALHO + 1;
  if (col < 0 || ultimaLinha < primeira) return [];

  const achar = function (teste) { for (let i = 0; i < cab.length; i++) if (teste(cab[i])) return i; return -1; };
  const C = {
    data: achar(function (h) { return h.indexOf('DATA') === 0; }),
    comp: achar(function (h) { return h === 'COMPRADOR'; }),
    oferta: achar(function (h) { return h.indexOf('PERIODO') >= 0 || h.indexOf('OFERTA') >= 0; }),
    forn: achar(function (h) { return h === 'FORN'; }),
    cod: achar(function (h) { return h.indexOf('COD INTERNO') >= 0; }),
    desc: achar(function (h) { return h.indexOf('DESCRI') === 0; }),
    cx: achar(function (h) { return h.indexOf('QTD CX') >= 0; }),
    custo: achar(function (h) { return h.indexOf('CUSTO') >= 0; }),
    preco: achar(function (h) { return h.indexOf('PRECO VENDA') >= 0; })
  };
  const larg = Math.max.apply(null, Object.keys(C).map(function (k) { return C[k]; })) + 1;
  const n = ultimaLinha - primeira + 1;
  const base = sh.getRange(primeira, 1, n, larg).getDisplayValues();
  const loja = sh.getRange(primeira, col - 1, n, 2).getDisplayValues();   // ESTOQUE | PEDIDO

  const pega = function (l, i) { return i >= 0 ? String(l[i]).trim() : ''; };
  const grupos = {};
  base.forEach(function (l, idx) {
    const pedido = String(loja[idx][1]).trim();
    if (pedido === '' || !pega(l, C.desc)) return;
    const k = pega(l, C.data) + '|' + pega(l, C.comp) + '|' + pega(l, C.oferta);
    if (!grupos[k]) grupos[k] = { data: pega(l, C.data), comprador: pega(l, C.comp), oferta: pega(l, C.oferta), itens: [] };
    grupos[k].itens.push({ cod: pega(l, C.cod), descricao: pega(l, C.desc), forn: pega(l, C.forn),
      qtdCx: pega(l, C.cx), custo: pega(l, C.custo), preco: pega(l, C.preco), estoque: String(loja[idx][0]).trim(), pedido: pedido });
  });

  const ordem = function (d) { const p = String(d).split('/'); return p.length === 3 ? p[2] + p[1] + p[0] : ''; };
  const res = Object.keys(grupos).map(function (k) { return grupos[k]; })
    .sort(function (a, b) { return ordem(b.data).localeCompare(ordem(a.data)); })
    .slice(0, CONFIG.HIST_MAX_PEDIDOS);
  cachePut_(chave, res, CONFIG.CACHE_HIST_SEG);
  return res;
}

// ---------------- ACESSO ----------------
// validarAcesso_: fica no SSO.gs

/**
 * Aba ACESSO SITE: A = login | B = nome | C = senha (hash ou texto) | D = ativo | E = LOJA | F = TIPO | G = abas do comprador.
 * TIPO (coluna F): LOJA ou COMPRADOR. Vazio = loja. (Também vale escrever COMPRADOR na coluna E.)
 * Comprador COM número de loja na coluna E: ao entrar, escolhe entre cadastrar produtos (comprador) e fazer o pedido da loja.
 * Abas do comprador (coluna G): as abas que ele pode ver, separadas por ; — vazia ou TODAS = todas.
 * A loja vem da coluna E (pode ser "8", "08" ou "LOJA 08"). Se a coluna E estiver vazia,
 * usa o número que aparece no nome (coluna B) ou no login, como era antes.
 */
function lerAcessos_() {
  // chave própria desta versão: a versão antiga do site (ainda publicada) guarda a lista SEM o tipo comprador na chave 'acessos'
  const c = cacheGet_('acessos_v5');
  if (c) return c;
  // os acessos ficam na aba LOGIN; se ela não existir, usa a aba antiga (ACESSO SITE)
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(CONFIG.ABA_ACESSOS) || ss.getSheetByName(CONFIG.ABA_ACESSOS_ANTIGA);
  if (!sh) throw new Error('Aba "' + CONFIG.ABA_ACESSOS + '" não existe.');
  const mapa = {};
  sh.getDataRange().getDisplayValues().slice(1).forEach(function (l) {
    const login = String(l[0] || '').trim().toLowerCase();
    if (!login) return;
    // TIPO = COMPRADOR pode estar em qualquer coluna de D a I; as abas dele ficam na coluna seguinte
    let colTipo = -1;
    // ADM / ADMIN / ADMINISTRADOR no TIPO = comprador que vê TODOS os pedidos e pode excluir produto dos pedidos fixos (FLV)
    const ehAdmTxt = function (t) { return /(^|[^A-Z])ADM(IN(ISTRADOR)?)?([^A-Z]|$)/.test(norm_(t)); };
    for (let k = 3; k <= 8 && colTipo < 0; k++) if (norm_(l[k]).indexOf('COMPRADOR') >= 0 || (k >= 5 && ehAdmTxt(l[k]))) colTipo = k;
    const comprador = colTipo >= 0;
    const adm = comprador && ehAdmTxt(l[colTipo]);
    // comprador só tem loja se o número estiver escrito na coluna E (não adivinha pelo nome nem pelo login)
    const num = comprador ? (colTipo === 4 ? '' : (String(l[4] || '').match(/\d+/) || [''])[0])
      : (String(l[4] || '').match(/\d+/) || String(l[1]).match(/\d+/) || String(login).match(/\d+/) || [''])[0];
    const repetido = mapa[login];   // mesmo login em duas linhas: junta (comprador vale; a loja é a que tiver número)
    mapa[login] = {
      login: login,
      loja: num ? String(Number(num)) : (comprador ? 'COMPRADOR' : ''),
      temLoja: comprador && !!num,          // comprador que também digita o pedido de uma loja
      perfil: comprador ? 'comprador' : 'loja',
      adm: adm,
      abas: comprador ? String(l[colTipo + 1] || '').trim() : '',
      nome: String(l[1] || '').trim(),
      senha: String(l[2] || '').trim().toLowerCase(),
      ativo: norm_(l[3]) !== 'NAO' && norm_(l[3]) !== 'INATIVO'
    };
    if (repetido) {
      const n = mapa[login];
      const numLoja = /^\d+$/.test(n.loja) ? n.loja : (/^\d+$/.test(repetido.loja) ? repetido.loja : '');
      if (repetido.perfil === 'comprador' && n.perfil !== 'comprador') { n.perfil = 'comprador'; n.abas = repetido.abas; }
      if (repetido.adm) n.adm = true;
      n.loja = numLoja || (n.perfil === 'comprador' ? 'COMPRADOR' : '');
      n.temLoja = n.perfil === 'comprador' && !!numLoja;
      if (!n.senha) n.senha = repetido.senha;
      if (!n.nome) n.nome = repetido.nome;
    }
  });
  cachePut_('acessos_v5', mapa, CONFIG.CACHE_ACESSOS_SEG);
  return mapa;
}

// ---------------- CACHE (aceita valores grandes, em partes) ----------------
function cachePut_(chave, obj, seg) {
  const cache = CacheService.getScriptCache();
  let s = JSON.stringify(obj);
  const TAM = 30000;   // limite do cache é 100 KB por item (acentos/emojis ocupam mais de 1 byte)
  if (s.length <= TAM) { cache.put(chave, s, seg); return; }
  // grande: compacta (gzip) antes de guardar; o retrato das abas cai para uma fração do tamanho
  let prefixo = '__partes:';
  try {
    const gz = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(s, 'application/json')).getBytes());
    if (gz.length <= TAM) { cache.put(chave, '__gz:' + gz, seg); return; }
    s = gz; prefixo = '__gzpartes:';
  } catch (e) { /* sem compactar: guarda em partes como antes */ }
  const partes = {};
  const n = Math.ceil(s.length / TAM);
  const id = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  for (let i = 0; i < n; i++) partes[chave + '_' + id + '_' + i] = s.substr(i * TAM, TAM);
  cache.putAll(partes, seg);
  cache.put(chave, prefixo + n + ':' + id, seg);   // o índice entra por último, com as partes já gravadas
}

function cacheGet_(chave) {
  try {
    const cache = CacheService.getScriptCache();
    const v = cache.get(chave);
    if (!v) return null;
    const desgz = function (b64) { return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString('UTF-8'); };
    if (v.indexOf('__gz:') === 0) return JSON.parse(desgz(v.slice(5)));
    const gz = v.indexOf('__gzpartes:') === 0;
    if (!gz && v.indexOf('__partes:') !== 0) return JSON.parse(v);
    const m = v.split(':');
    const n = Number(m[1]), id = m[2] ? m[2] + '_' : '';
    const ks = [];
    for (let i = 0; i < n; i++) ks.push(chave + '_' + id + i);
    const got = cache.getAll(ks);
    let s = '';
    for (let i = 0; i < n; i++) { if (got[ks[i]] == null) return null; s += got[ks[i]]; }
    return JSON.parse(gz ? desgz(s) : s);
  } catch (e) {
    return null;   // cache incompleto: lê da planilha de novo
  }
}

// ---------------- UTIL ----------------
/** Assinatura curta de um texto (muda quando qualquer dado do comprador muda). */
function assinatura_(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '.' + s.length.toString(36);
}

/** 34 -> "AH" */
function colLetra_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/**
 * ENCARTE do produto (físico, digital ou os dois): coluna H das abas de comprador.
 * Se a linha 4 tiver um título com "ENCARTE" em outra coluna, usa essa coluna.
 * Nunca usa uma coluna que já é de outro dado (fornecedor, custo, preço...).
 */
const COL_ENCARTE_PADRAO = 7;   // H
function colEncarte_(cab, C) {
  for (let i = 0; i < cab.length; i++) if (String(cab[i]).indexOf('ENCARTE') >= 0) return i;
  // coluna H só vale se estiver SEM título (ex.: hoje ela se chama "DE:" = preço de/por — não pode ser apagada)
  const ocupada = Object.keys(C).some(function (k) { return C[k] === COL_ENCARTE_PADRAO; }) || String(cab[COL_ENCARTE_PADRAO] || '').trim() !== '';
  return ocupada ? -1 : COL_ENCARTE_PADRAO;
}
/** Texto da célula -> 'FISICO' | 'DIGITAL' | 'AMBOS' | '' */
function encarte_(v) {
  const n = norm_(v);
  if (!n) return '';
  const fis = n.indexOf('FIS') >= 0, dig = n.indexOf('DIG') >= 0;
  if (n.indexOf('AMBOS') >= 0 || (fis && dig)) return 'AMBOS';
  return fis ? 'FISICO' : dig ? 'DIGITAL' : '';
}
/** O que o site grava na planilha */
function encarteTexto_(codigo) {
  return { FISICO: 'FÍSICO', DIGITAL: 'DIGITAL', AMBOS: 'AMBOS' }[encarte_(codigo)] || '';
}

/** Aba de FLV? Olha a célula A2 e o nome da aba ("🟢FLV - HIDROSABOR", "FLV CEASA"...), ignorando emoji/símbolo na frente. */
function abaEhFlv_(a2, nomeAba) {
  return [a2, nomeAba].some(function (s) { return norm_(s).replace(/^[^A-Z0-9]+/, '').indexOf('FLV') === 0; });
}

function norm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** "10" -> 10, "3cx" -> "3CX", "" -> "" */
function normalizarPedido_(v) {
  const s = String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, '');
  if (s === '') return '';
  if (/^-?\d+([.,]\d+)?$/.test(s)) return Number(s.replace(',', '.'));
  return s;
}

// planilha nova: registro e histórico têm outro nome (Virtual.gs)
(function () {
  try { if (PropertiesService.getScriptProperties().getProperty('FONTE') === 'NOVA') { CONFIG.ABA_REGISTRO = 'REGISTRO'; CONFIG.ABA_HISTORICO = 'HISTÓRICO'; } } catch (e) {}
})();
