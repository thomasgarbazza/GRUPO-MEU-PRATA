/**
 * COPIAR O HISTÓRICO DA PLANILHA ANTIGA PARA A NOVA
 *
 * Rode copiarHistoricoAntigo no projeto da PLANILHA NOVA. Só LÊ a planilha antiga (aba HISTORICO PEDIDOS).
 * - As linhas antigas entram na aba HISTÓRICO logo abaixo dos títulos (linha 5 em diante); o que já estava lá desce.
 * - As colunas são casadas pelo título. Coluna que não existir na nova é criada no fim (nada se perde).
 *   Títulos com a loja 101/102 casam com 27/26.
 * - Se passar do tempo do Google (6 min), a função para sozinha e avisa: é só rodar de novo que ela continua de onde parou.
 * - Pode rodar de novo quando quiser: só traz as linhas que entraram no histórico antigo depois da última cópia
 *   (elas entram logo depois das antigas já copiadas). Nada é duplicado.
 */
const HIST = {
  ANTIGA: '1Blm_IMTuURBg2GotwPyY6oWUXexDBB-eeDaYgEKNvlk',
  ABA_ANTIGA: 'HISTORICO PEDIDOS',
  ABA_NOVA: 'HISTÓRICO',
  CAB: 4,            // linha dos títulos nas duas planilhas
  LOTE: 4000,        // linhas por vez
  LIMITE_MS: 270000  // para com folga antes dos 6 minutos
};

function copiarHistoricoAntigo() {
  if (typeof Sheets === 'undefined') throw new Error('Ligue o serviço Google Sheets API (Serviços +).');
  const t0 = Date.now(), P = PropertiesService.getScriptProperties();
  const log = function (s) { Logger.log(Math.round((Date.now() - t0) / 1000) + 's · ' + s); };
  const est = JSON.parse(P.getProperty('HIST_COPIA') || 'null');

  const ss = SpreadsheetApp.getActive(), idN = ss.getId();
  const sh = ss.getSheetByName(HIST.ABA_NOVA);
  if (!sh) throw new Error('A planilha nova não tem a aba ' + HIST.ABA_NOVA + '.');
  const qA = "'" + HIST.ABA_ANTIGA + "'!", qN = "'" + HIST.ABA_NOVA + "'!";
  const letra = function (i) { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
  const chave = function (t) { return norm_(t).replace(/\b0*101\b/g, '27').replace(/\b0*102\b/g, '26').replace(/\s+/g, ' ').trim(); };

  // tamanho da aba antiga e títulos das duas
  const props = Sheets.Spreadsheets.get(HIST.ANTIGA, { fields: 'sheets(properties(title,gridProperties))' }).sheets
    .map(function (s) { return s.properties; }).filter(function (p) { return p.title === HIST.ABA_ANTIGA; })[0];
  if (!props) throw new Error('Não achei a aba ' + HIST.ABA_ANTIGA + ' na planilha antiga.');
  const larg = props.gridProperties.columnCount;
  const titA = ((Sheets.Spreadsheets.Values.get(HIST.ANTIGA, qA + 'A' + HIST.CAB + ':' + letra(larg - 1) + HIST.CAB).values || [[]])[0] || []).map(String);
  let titN = ((Sheets.Spreadsheets.Values.get(idN, qN + 'A' + HIST.CAB + ':ZZ' + HIST.CAB).values || [[]])[0] || []).map(String);
  while (titN.length && !String(titN[titN.length - 1]).trim()) titN.pop();

  // coluna antiga -> coluna nova (pelo título); o que não existir na nova vai para o fim
  const mapa = [], novas = [];
  const usado = {};
  titA.forEach(function (t, i) {
    if (!String(t).trim()) { mapa[i] = -1; return; }
    let j = -1;
    for (let k = 0; k < titN.length; k++) if (!usado[k] && chave(titN[k]) === chave(t)) { j = k; break; }
    if (j < 0) { j = titN.length + novas.length; novas.push(String(t).replace(/\b0*101\b/, '27').replace(/\b0*102\b/, '26')); }
    usado[j] = 1; mapa[i] = j;
  });
  const largN = titN.length + novas.length;
  if (sh.getMaxColumns() < largN) sh.insertColumnsAfter(sh.getMaxColumns(), largN - sh.getMaxColumns());
  if (novas.length) Sheets.Spreadsheets.Values.update({ values: [novas] }, idN, qN + letra(titN.length) + HIST.CAB, { valueInputOption: 'RAW' });

  // quantas linhas a aba antiga tem agora
  const contar = function () {
    const colA = Sheets.Spreadsheets.Values.get(HIST.ANTIGA, qA + 'A' + (HIST.CAB + 1) + ':' + letra(Math.min(larg, 8) - 1)).values || [];
    let total = colA.length;
    while (total > 0 && !(colA[total - 1] || []).some(function (v) { return String(v).trim(); })) total--;
    return total;
  };
  let s = est;
  if (!s || s.fim) {
    const total = contar(), ja = s ? s.total : 0;
    if (s && total < ja) { log('⚠ A aba antiga tem ' + total + ' linhas, menos que as ' + ja + ' já copiadas (alguém apagou linhas lá?). Não copiei nada.'); return; }
    if (total === ja) { prepararTopoHistorico(); log(ja ? '✔ Nada novo: as ' + ja + ' linhas do histórico antigo já estão na planilha nova.' : 'A aba antiga não tem linhas de histórico.'); return; }
    // abre espaço logo depois das linhas antigas já copiadas (o que o site novo gravou continua depois)
    sh.insertRowsBefore(HIST.CAB + 1 + ja, total - ja);
    s = { total: total, feito: ja };
    P.setProperty('HIST_COPIA', JSON.stringify(s));
    log((ja ? 'Linhas novas no histórico antigo: ' + (total - ja) + ' (já tinha copiado ' + ja + ').' : 'Histórico antigo: ' + total + ' linhas, ' + titA.length + ' colunas.') +
      (novas.length ? ' Colunas criadas no fim: ' + novas.join(', ') : ''));
  }

  // copia em lotes (datas e números continuam datas e números)
  while (s.feito < s.total) {
    if (Date.now() - t0 > HIST.LIMITE_MS) {
      log('⏸ Parei por tempo em ' + s.feito + ' de ' + s.total + ' linhas. Rode copiarHistoricoAntigo de novo para continuar.');
      return;
    }
    const n = Math.min(HIST.LOTE, s.total - s.feito);
    const de = HIST.CAB + 1 + s.feito;
    const lido = Sheets.Spreadsheets.Values.get(HIST.ANTIGA, qA + 'A' + de + ':' + letra(larg - 1) + (de + n - 1),
      { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' }).values || [];
    const linhas = [];
    for (let i = 0; i < n; i++) {
      const o = lido[i] || [], d = new Array(largN).fill('');
      o.forEach(function (v, c) {
        if (mapa[c] == null || mapa[c] < 0 || v === '' || v == null) return;
        // texto que começa com = ou + não vira fórmula; código com zero na frente continua texto
        d[mapa[c]] = typeof v === 'string' && (/^[=+]/.test(v) || /^0\d+$/.test(v)) ? "'" + v : v;
      });
      linhas.push(d);
    }
    Sheets.Spreadsheets.Values.update({ values: linhas }, idN, qN + 'A' + de, { valueInputOption: 'USER_ENTERED' });
    s.feito += n;
    P.setProperty('HIST_COPIA', JSON.stringify(s));
    log('Copiadas ' + s.feito + ' de ' + s.total + ' linhas');
  }
  s.fim = true;
  P.setProperty('HIST_COPIA', JSON.stringify(s));
  log('✔ Histórico antigo copiado: ' + s.total + ' linhas na aba ' + HIST.ABA_NOVA + ' (linhas ' + (HIST.CAB + 1) + ' a ' + (HIST.CAB + s.total) + ').');
  prepararTopoHistorico();
}

/**
 * PRODUTOS FIXOS DO FLV: copia os produtos das abas FLV da planilha antiga para a aba FLV da nova
 * (só os produtos: fornecedor, código, descrição, caixa, custo, preço, mínimo — sem os pedidos das lojas).
 * O estoque de cada loja é preenchido na hora, como num lançamento. Pedido que já tem produto na nova é pulado (não duplica).
 * Para incluir outro pedido FLV, acrescente o nome exato (igual à CONFIG PEDIDOS) na lista abaixo.
 */
// PEDIDOS COM PRODUTOS FIXOS (FLV ou comprador): finalizar só zera os pedidos das lojas, o site não deixa excluir produto,
// e o estoque/dias é refeito todo dia às 7h. Nome exato, igual à CONFIG PEDIDOS.
const FLV_FIXOS = ['🟢FLV - HIDROSABOR (12h)', '🟢FLV - VERDURAS DE CHÃO (15h)',
  '🟢FLV - HIDROSABOR (12h) SEGUNDA', '🟢FLV - VERDURAS DE CHÃO (15h) SEGUNDA', '🟢FLV - ADIANTAMENTO EXÓTICOS',
  'MAIS BARATO'];

function copiarProdutosFlvFixos() {
  if (typeof Sheets === 'undefined') throw new Error('Ligue o serviço Google Sheets API (Serviços +).');
  const ss = SpreadsheetApp.getActive(), out = [];
  FLV_FIXOS.forEach(function (nome) {
    vtEsquecer_();
    const v = abaPedido_(ss, nome);
    if (!v) { out.push(nome + ': não está na CONFIG PEDIDOS da planilha nova'); return; }
    if (v.getLastRow() >= VT.PRIMEIRA) { out.push(nome + ': já tem ' + (v.getLastRow() - VT.PRIMEIRA + 1) + ' produtos na nova — pulei'); return; }
    let lido;
    try {
      lido = Sheets.Spreadsheets.Values.get(HIST.ANTIGA, "'" + nome.replace(/'/g, "''") + "'!A6:K300", { valueRenderOption: 'UNFORMATTED_VALUE' }).values || [];
    } catch (e) { out.push(nome + ': não achei essa aba na planilha antiga (' + e.message + ')'); return; }
    // A SQ | B FORN | C COD | D DESCRIÇÃO | E COD BARRAS | F QTD CX | G CUSTO | H DE: | I PREÇO | (J margem é calculada) | K MÍNIMO
    const cols = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11];
    const cel = [];
    let n = 0;
    lido.forEach(function (l) {
      if (!String(l[2] == null ? '' : l[2]).trim() && !String(l[3] == null ? '' : l[3]).trim()) return;   // sem código e sem descrição
      const r = VT.PRIMEIRA + n;
      cols.forEach(function (c) { const x = l[c - 1]; if (x !== '' && x != null) cel.push({ r: r, c: c, v: x }); });
      n++;
    });
    if (!n) { out.push(nome + ': a aba antiga não tem produtos'); return; }
    v.gravarCelulas(cel);
    out.push(nome + ': ' + n + ' produtos copiados');
  });
  vtEsquecer_();
  try { limparCache(); } catch (e) {}
  Logger.log('✔ Produtos fixos:\n' + out.join('\n'));
}
function copiarProdutosFixos() { copiarProdutosFlvFixos(); }

/**
 * Linhas 1 e 2 da aba HISTÓRICO: nº da loja em cima de cada coluna PEDIDO e nome da loja em cima da coluna ESTOQUE.
 * É assim que a tela "Histórico de pedidos" da loja acha a coluna dela. Segue a mesma ordem de colunas que o site
 * grava ao finalizar (DATA, COMPRADOR, OFERTA + as colunas do pedido). Pode rodar quantas vezes quiser.
 */
function prepararTopoHistorico() {
  const ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(HIST.ABA_NOVA);
  if (!sh) throw new Error('A planilha nova não tem a aba ' + HIST.ABA_NOVA + '.');
  const lista = vtConfig_().lista;
  if (!lista.length) throw new Error('Nenhum pedido ativo na CONFIG PEDIDOS para servir de modelo.');
  const v = vtAba_(lista[0]);
  const larg = v.getLastColumn();
  const topo = v.getRange(1, 1, 4, larg).getValues();   // linha 1 = nº da loja, 2 = nome, 4 = títulos
  const W = larg + 3;
  if (sh.getMaxColumns() < W) sh.insertColumnsAfter(sh.getMaxColumns(), W - sh.getMaxColumns());
  const daLoja = function (i) { const a = norm_(topo[3][i]); return a === 'PEDIDO' || a.indexOf('ESTOQUE') === 0; };   // colunas ESTOQUE/PEDIDO das lojas
  const l1 = ['HISTÓRICO DE PEDIDOS', '', ''].concat(topo[0].map(function (x, i) { return daLoja(i) && x !== '' ? String(x) : ''; }));
  const l2 = ['', '', ''].concat(topo[1].map(function (x, i) { return daLoja(i) ? String(x) : ''; }));
  sh.getRange(1, 1, 2, W).setNumberFormat('@').setValues([l1, l2]);
  // linha 4: título vazio nas colunas das lojas é preenchido; título diferente só é avisado (o histórico antigo pode estar deslocado)
  const f4 = sh.getRange(HIST.CAB, 1, 1, W), t4 = f4.getDisplayValues()[0], dif = [];
  let mudou = false;
  topo[3].forEach(function (t, i) {
    if (!daLoja(i)) return;
    const b = norm_(t4[i + 3]);
    if (!b) { t4[i + 3] = t; mudou = true; return; }
    if (norm_(t).split(' ')[0] !== b.split(' ')[0]) dif.push(colLetra_(i + 4) + ' (esperado "' + t + '", está "' + t4[i + 3] + '")');
  });
  if (mudou) f4.setValues([t4]);
  Logger.log('✔ Topo do HISTÓRICO preparado: ' + topo[0].filter(String).length + ' lojas.' +
    (dif.length ? ' ⚠ Títulos fora da ordem: ' + dif.slice(0, 8).join('; ') : ' Títulos da linha 4 conferem.'));
}
