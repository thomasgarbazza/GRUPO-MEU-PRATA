// Planilha, Drive e serviços do Google SIMULADOS, só para testar o site no navegador.
// O código real do servidor (Config/Ofertas/Descricoes/Modelos.gs) roda em cima disto.
(function () {
  const D = (d, m, a) => new Date(a || 2026, m - 1, d);
  const abas = {};
  function Aba(nome, linhas) {
    this.nome = nome; this.l = linhas;
  }
  Aba.prototype = {
    getName() { return this.nome; },
    getLastRow() { for (let i = this.l.length; i > 0; i--) if (this.l[i - 1].some(v => v !== '' && v !== null && v !== undefined)) return i; return 0; },
    getMaxRows() { return Math.max(this.l.length, 500); },
    getMaxColumns() { return 26; },
    getLastColumn() { return Math.max(0, ...this.l.map(r => r.length)); },
    insertColumnsAfter() {},
    getRange(r, c, nr, nc) {
      const aba = this; nr = nr || 1; nc = nc || 1;
      let p;
      const g = {
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = aba.l[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] === undefined ? '' : row[c - 1 + j])); } return out; },
        setValues(v) { for (let i = 0; i < nr; i++) { while (aba.l.length < r + i) aba.l.push([]); for (let j = 0; j < nc; j++) aba.l[r - 1 + i][c - 1 + j] = v[i][j]; } return p; },
        setValue(v) { return g.setValues([[v]]); },
        getValue() { return g.getValues()[0][0]; },
        getDisplayValues() { return g.getValues().map(l => l.map(v => typeof v === 'number' && aba.pct ? (v * 100) + '%' : String(v))); }, // célula com formato % (teste)
        setNumberFormat() { return p; },
        insertCheckboxes() { return p; },
        clearContent() { for (let i = 0; i < nr; i++) { const row = aba.l[r - 1 + i]; if (row) for (let j = 0; j < nc; j++) row[c - 1 + j] = ''; } return p; }
      };
      p = new Proxy(g, { get: (o, k) => (k in o ? o[k] : () => p) }); // formatação (cores, negrito...) não faz nada no teste
      return p;
    },
    appendRow(v) { this.l.splice(this.getLastRow(), 0, v.slice()); },
    deleteRow(r) { this.l.splice(r - 1, 1); },
    setFrozenRows() {}, setRowHeight() {}, setColumnWidth() {}, setTabColor() {},
    insertRowsAfter() {}
  };
  window.__abas = abas;
  const planilha = {
    getId() { return 'PLANILHA-TESTE'; },
    getSheetByName(n) { return abas[n] || null; },
    getSheets() { return Object.values(abas); },
    insertSheet(n) { abas[n] = new Aba(n, []); return abas[n]; }
  };
  // base de folhetos (outra planilha): ACOES, PROMOCOES, MERCAFACIL, SCANNTECH
  const DF = (d, m) => new Date(2026, m - 1, d);
  const folhetos = { abas: {
    ACOES: new Aba('ACOES', [['ID_ACAO', 'TIPO_ACAO', 'NUMERO', 'NOME_TEMA', 'BANDEIRA', 'LOJAS', 'INICIO', 'FIM', 'STATUS'],
      ['2026-IMP-25', 'FOLHETO IMPRESSO', 25, 'Semanal', 'MEU PRATA + REDE FRUTI', 'TODAS', DF(12, 11), DF(15, 11), 'ENCERRADA'],
      ['2026-IMP-26', 'FOLHETO IMPRESSO', 26, 'Semanal', 'MEU PRATA + REDE FRUTI', 'TODAS', DF(19, 11), DF(22, 11), 'APROVADA'],
      ['2026-ESP-BF', 'ESPECIAL', 27, 'Black Friday 2026', 'MEU PRATA', 'TODAS', DF(27, 11), DF(29, 11), 'EM MONTAGEM']]),
    PROMOCOES: new Aba('PROMOCOES', [['ID_ITEM', 'ID_ACAO', 'COD_INTERNO', 'DESCRICAO_CISS', 'DESCRICAO_ENCARTE', 'PRECO_DE', 'PRECO_CLUBE', 'PRECO_VENDA_MP', 'PRECO_VENDA_RF', 'PRECO_PROMO', 'STATUS_ITEM'],
      ['P1', '2026-IMP-26', 20001, 'AGUA CRYSTAL SPARKLING 510ML', 'ÁGUA CRYSTAL SPARKLING 510ml', 3.39, '', 2.79, 2.89, 2.79, 'APROVADO'],
      ['P2', '2026-IMP-26', 20002, 'BEB ADES SOJA 1L ORIGINAL', 'ADES 1L', 10.99, 7.99, 8.49, 8.49, 7.99, 'APROVADO'],
      ['P3', '2026-IMP-26', 99999, 'PRODUTO QUE NAO EXISTE', 'TESTE', '', '', 5.99, '', 5.99, 'APROVADO'],
      ['P4', '2026-IMP-26', '', 'PICANHA KG', 'PICANHA kg', '', '', 59.9, '', 59.9, 'APROVADO'],
      ['P5', '2026-ESP-BF', 20003, 'BEB ADES ZERO', 'ADES ZERO 1L', 10.99, '', 6.99, '', 6.99, 'CANCELADO']]),
    MERCAFACIL: new Aba('MERCAFACIL', [['CHAVE', 'PRODUTO', 'SKU', 'EAN', 'CODIGOS_INTERNOS', 'CAMPANHA', 'TIPO_OFERTA', 'PRECO_1', 'PRECO_2', 'DESCONTO_PCT', 'CASHBACK', 'LEVE', 'PAGUE', 'MAX_CLIENTE', 'INICIO', 'FIM', 'STATUS', 'LOJAS'],
      ['k1', 'Agua Crystal 510ml', 20001, '7894900521504', '20001', 'Agua Crystal - Leve 6 Pague 4', 'Leve & pague', '', '', '', '', 6, 4, 4, '16/11/2026', '06/12/2026', 'Ativa', '02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, MATRIZ'],
      ['k2', 'Ades 1L', 20002, '', '20002', 'Ades 1L por 7,49', 'Preço', 10.99, 7.49, '', '', '', '', 5, '16/11/2026', '06/12/2026', 'Ativa', '08, 12']]),
    SCANNTECH: new Aba('SCANNTECH', [['CHAVE', 'TITULO', 'INICIO', 'FIM', 'TIPO', 'Indústria ', 'PRECO_ANTIGO', 'PRECO_NOVO', 'LIMITE_ITENS', 'EANS', 'CODIGOS_INTERNOS', 'STATUS', 'LOJAS'],
      ['s1', 'LEVE 3 PAGUE 2 ADES 1L', '24/11/2026', '30/11/2026', 'Normal', 'Unilever', 32.97, 21.98, 120, '7894900086003, 7894900086027', '20002, 20003', 'Pendente', '01, 02, 03'],
      ['s2', 'POR R$ 2,49 AGUA CRYSTAL', '25/11/2026', '05/12/2026', 'Normal', 'COCA COLA FEMSA', 2.99, 2.49, 12, '7894900521504', '20001', 'Pendente', '01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25']])
  }, getSheetByName(n) { return this.abas[n] || null; } };
  window.SpreadsheetApp = { getActiveSpreadsheet: () => planilha, flush() {}, openById: id => id === FOLHETOS_ID_TESTE ? folhetos : planilha };
  const FOLHETOS_ID_TESTE = 'COLE_AQUI_O_ID_DA_BASE_DE_FOLHETOS';

  // ---- dados de teste ----
  const L = (prod, ean, cod, plat, de, por, ini, fim, modelo, promo) => [prod, ean, cod, plat, de, por, ini, fim, modelo || '', promo || '', '', '', '', ''];
  abas['OFERTAS'] = new Aba('OFERTAS', [['PRODUTO'],
    L('AGUA CRYSTAL SPARKLING 510ML FR VERM', '7894900521504', '', 'COCA COLA', 3.39, 2.99, D(21, 10), D(25, 10)),
    L('', '7894900086003', '', 'COCA COLA', 10.99, 8.49, D(21, 10), D(25, 10)),
    L('', '7894900086027', '', 'COCA COLA', 10.99, 8.49, D(21, 10), D(25, 10)),
    L('NECTAR DEL VALLE 1L CAJU S ACUCAR', '7898341430081', '', 'COCA COLA', 9.99, 8.99, D(21, 10), D(25, 10)),
    L('REFRIG COCA COLA 1L S ACUCAR', '7894900701715', '', 'COCA COLA', 7.69, 6.59, D(21, 10), D(25, 10)),
    L('REFRIG COCA COLA ZERO + SPRITE ZERO 2X2L PET', '7894900069488', '', 'COCA COLA', 19.49, 16.99, D(14, 10), D(25, 10)),
    L('REFRIG FANTA 350ML LARANJA LT', '7894900030013', '', 'COCA COLA', 3.79, 2.99, D(28, 10), D(31, 10)),
    L('', '', '13517', 'MONSTER', 13.99, 9.99, D(21, 10), D(31, 10), '', 'SEMANA MONSTER'),
    L('', '7891150019560', '', 'UNILEVER', 4.99, 3.79, D(21, 10), D(31, 10)),
    ['', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    L('LEITE COND MOCA 395GR INTEG LT', '7891000100103', '', 'NESTLE', 11.99, 9.45, D(1, 10), D(20, 10)),
    L('F PEPINO PRETO KG', '7665', '', 'HORTIFRUTI', 4.99, 3.99, D(21, 10), D(30, 10)),
    L('ALGODAO BONTE C/100', '8480017140371', '', 'BONTE', 12.49, 12.49, D(21, 10), D(30, 10)),
    L('CERV HEINEKEN 12X350ML LN', '', '', 'HEINEKEN', 89.9, 69.9, D(21, 10), D(30, 10), 'NATAL'),
    L('QUEIJO MUSSARELA FATIADO TIROLEZ KG', '', '', 'FRIOS', 59.9, 119.9, D(21, 10), D(30, 10))
  ]);
  const P = (cod, ean, desc, est, preco) => [cod, ean, desc, est, preco, ''];
  const monster = ['ORIGINAL', 'ENERGY ULTRA', 'JUICE MANGO LOCO', 'ABSOLUTELY ZERO', 'ULTRA VIOLET', 'DRAGO ICE TEA LIMAO', 'ULTRA PARADISE', 'JUICE PACIFIC PUNCH', 'DRAGON ICE', 'ULTRA WATERMELON', 'PIPELINE PUNCH', 'KHAOTIC'];
  const cods = [13517, 17086, 17792, 17822, 17824, 22198, 22886, 26669, 27874, 31254, 32670, 32983];
  abas['PRODUTOS'] = new Aba('PRODUTOS', [['CÓD. INTERNO'],
    P('10000', '7891000100103', 'LEITE COND MOCA 395GR INTEG LT', 354, 11.99),
    P('10016', '7665', 'F PEPINO PRETO  KG', 429.48, 4.99),
    P('10053', '8480017140371', 'ALGODAO BONTE C/100', 0, 12.49),
    P('20001', '7894900521504', 'AGUA CRYSTAL SPARKLING 510ML FR VERM', 120, 3.39),
    P('20002', '7894900086003', 'BEB ADES SOJA 1L ORIGINAL', 80, 10.99),
    P('20003', '7894900086027', 'BEB ADES SOJA ZERO ACUC 1L ORIG', 40, 10.99),
    P('20004', '7898341430081', 'NECTAR DEL VALLE 1L CAJU S ACUCAR', 60, 9.99),
    P('20005', '7894900701715', 'REFRIG COCA COLA 1L S ACUCAR', 300, 7.69),
    P('20006', '7894900069488', 'REFRIG COCA COLA ZERO + SPRITE ZERO 2X2L PET', 50, 19.49),
    P('20007', '7894900030013', 'REFRIG FANTA 350ML LARANJA LT', 900, 3.79),
    P('30001', '7898422746759', 'SAB DOVE 90GR ORIGINAL', 300, 4.99),
    P('30002', '7891150019560', 'SAB DOVE 90GR KARITE BAUNILHA', 120, 4.99),
    P('30003', '7891150034075', 'SAB DOVE 90GR LEITE COCO', 90, 4.99),
    P('30004', '7898422746827', 'SAB DOVE 90GR ESFOLIANTE', 60, 4.99)
  ].concat(monster.map((s, i) => P(String(cods[i]), '7898' + String(1000000 + i * 7919).padStart(9, '0'), 'ENERG MONSTER 473ML ' + s, 100 + i * 37, 13.99))));
  abas['DESCRIÇÕES'] = new Aba('DESCRIÇÕES', [['EAN'],
    ['7894900521504', '20001', 'AGUA CRYSTAL SPARKLING 510ML FR VERM', 'AGUA CRYSTAL SPARKLING 510ML', '', '20/10/2026 10:00:00', 'IMPORTADO']
  ]);
  abas['MODELOS'] = new Aba('MODELOS', [['NOME DO MODELO']]);
  abas['HISTÓRICO'] = new Aba('HISTÓRICO', [['DATA']]);
  abas['LOGIN'] = new Aba('LOGIN', [['USUÁRIO'], ['THIAGO', '', '', '', 3], ['MARIA', '', '', '', 6], ['MEU PRATA 08', '', '', '', 7], ['JOAO', '', '', '', 6], ['MEU PRATA 12', '', '', '', 7], ['REDE FRUTI 03', '', '', '', 7]]);

  // ---- Drive simulado ----
  const arquivos = {}; let seq = 1;
  const pasta = { getName: () => 'MODELOS DE PLACAS', createFile(blob) { const id = 'ARQ' + (seq++); arquivos[id] = blob; return { getId: () => id }; }, getFoldersByName: () => ({ hasNext: () => false }), createFolder() { return pasta; } };
  window.DriveApp = {
    getFileById(id) { if (id === 'PLANILHA-TESTE') return { getParents: () => ({ hasNext: () => true, next: () => ({ getFoldersByName: () => ({ hasNext: () => true, next: () => pasta }) }) }) }; if (!arquivos[id]) throw new Error('arquivo não existe'); return { getBlob: () => arquivos[id] }; },
    getRootFolder: () => pasta
  };
  window.__arquivos = arquivos;
  window.Utilities = {
    base64Decode: s => ({ b64: s, length: Math.round(s.length * 0.75) }),
    base64Encode: b => b.b64,
    newBlob: (bytes, tipo) => ({ getContentType: () => tipo, getBytes: () => bytes }),
    formatDate(d, tz, f) { const p = n => ('0' + n).slice(-2); return f.replace('dd', p(d.getDate())).replace('MM', p(d.getMonth() + 1)).replace('yyyy', d.getFullYear()).replace('HH', p(d.getHours())).replace('mm', p(d.getMinutes())).replace('ss', p(d.getSeconds())); }
  };
  window.Session = { getScriptTimeZone: () => 'America/Sao_Paulo' };
  const props = {}; window.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
  // cache simulado (no Apps Script é o CacheService: 100 KB por item)
  const cacheMem = {}; window.__cache = cacheMem;
  window.CacheService = { getScriptCache: () => ({ get: k => (k in cacheMem ? cacheMem[k] : null), getAll: ks => { const o = {}; ks.forEach(k => { if (k in cacheMem) o[k] = cacheMem[k]; }); return o; }, put: (k, v) => { if (String(v).length > 100000) throw new Error('item grande demais'); cacheMem[k] = String(v); }, putAll: o => { Object.keys(o).forEach(k => { if (String(o[k]).length > 100000) throw new Error('item grande demais'); cacheMem[k] = String(o[k]); }); }, remove: k => { delete cacheMem[k]; } }) };
  window.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };

  // ---- login simulado (no Apps Script de verdade é o Portal.gs) ----
  const USUARIOS = { thiago: { nome: 'THIAGO', nivel: 3 }, maria: { nome: 'MARIA', nivel: 6 }, joao: { nome: 'JOAO', nivel: 6 }, 'meu prata 08': { nome: 'MEU PRATA 08', nivel: 7 }, 'meu prata 12': { nome: 'MEU PRATA 12', nivel: 7 } };
  window.normalizarUsuario = u => u.toString().trim().toLowerCase().replace(/\s+/g, '');
  window.buscarUsuarioLogin_ = u => USUARIOS[normalizarUsuario(u).replace('meuprata08', 'meu prata 08').replace('meuprata12', 'meu prata 12')] || null;
  window.planilhaLogin_ = () => planilha;
  window.usuarioDaSessao_ = function (token) { const u = USUARIOS[String(token).replace('tk-', '').replace(/_/g, ' ')]; if (!u) throw new Error('Sua sessão expirou. Saia e entre de novo.'); return u; };
  window.textoSeguro_ = s => { s = s === null || s === undefined ? '' : String(s); return /^[=+\-@]/.test(s) ? "'" + s : s; };
  window.agoraTexto_ = () => Utilities.formatDate(new Date(), '', 'dd/MM/yyyy HH:mm:ss');
  window.lerNivel_ = v => Number(v) || 999;
  const sessao = u => ({ sucesso: true, usuario: u.nome, nivelAcesso: u.nivel, permissoes: permissoesDe_(u), loja: lojaDoUsuario_(u), token: 'tk-' + u.nome.toLowerCase().replace(/ /g, '_'), tokenDia: '' });
  const API = {
    realizarLogin(u, s) { const x = USUARIOS[String(u).trim().toLowerCase()]; return x && s === '1234' ? sessao(x) : { sucesso: false, mensagem: 'Senha incorreta. (teste: thiago / 1234 ou meu prata 08 / 1234)' }; },
    retomarSessao() { return { sucesso: false }; },
    solicitarTrocaSenha() { return { sucesso: true, mensagem: 'Solicitação enviada (teste).' }; },
    getDadosPlacas(token) { const u = usuarioDaSessao_(token); const p = permissoesDe_(u); const loja = lojaDoUsuario_(u); let ofertas = lerOfertas_(); if (loja) ofertas = ofertasDaLoja_(ofertas, loja); return { ofertas, modelos: modelosParaTela_(planilha), permissoes: p, produtos: infoProdutos_(), loja, lojas: p.ofertas ? lojasDoLogin_() : [], impressas: lerImpressas_(u), token }; },
    registrarImpressao(token, tam, mod, n, prod) { usuarioDaSessao_(token); abas['HISTÓRICO'].appendRow(['hoje', 'agora', usuarioDaSessao_(token).nome, tam, mod, n, prod]); return true; }
  };
  ['alterarPrecosOferta', 'buscarProdutos', 'buscarFamilia', 'salvarNomeProduto', 'getImagensModelo', 'getImagensModelos', 'salvarModelo', 'desativarModelo', 'salvarOferta', 'salvarVariasOfertas', 'excluirOfertas', 'substituirProdutos', 'tornarCampanhaPadrao', 'listarAcessos', 'salvarAcesso', 'removerAcesso', 'prepararAvulsa', 'imprimirAvulsa', 'imprimirAvulsas', 'listarAvulsas', 'marcarImpressas', 'acompanhamentoImpressoes', 'listarDescricoesSalvas', 'liberarModeloLojas', 'salvarAjustePreco', 'salvarObsOfertas', 'importacaoFolhetos', 'nomesDoEncarte'].forEach(n => { API[n] = (...a) => window[n](...a); });

  // google.script.run simulado: resposta assíncrona e "serializada" como no Apps Script
  function corredor(ok, falha) {
    return new Proxy({}, { get(_, nome) {
      if (nome === 'withSuccessHandler') return f => corredor(f, falha);
      if (nome === 'withFailureHandler') return f => corredor(ok, f);
      return (...args) => setTimeout(() => {
        try { if (typeof MEMO_ !== 'undefined') MEMO_ = {}; window.__chamadas = (window.__chamadas || 0) + 1; const r = API[nome](...args); window.__ultimaChamada = nome; ok && ok(r === undefined ? null : JSON.parse(JSON.stringify(r))); }
        catch (e) { console.error(nome, e); falha && falha(e); }
      }, 120);
    } });
  }
  window.google = { script: { run: corredor(null, null), history: { replace() {} } } };
})();
