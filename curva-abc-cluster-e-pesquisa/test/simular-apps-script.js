// Simula o Google Apps Script (planilha, Drive, HtmlService) e roda src/Code.gs + src/Motor.gs com os arquivos reais.
// Verifica: menu "Atualizar curvas" grava as abas iguais ao motor; doGet monta a página (salva em test/saida/pagina.html).
const fs = require('fs'), vm = require('vm'), path = require('path');
const lib = require('./lib');
if (!lib.fixturesDisponiveis()) process.exit(0);
const M = lib.carregarMotor(['Xlsx']);
const XLSXIO = M.XLSXIO, ENGINE = M.ABC;
const SRC = lib.FIX;
const DRIVE = path.join(__dirname, 'saida', 'drive');
let falhas = 0;

const log = [];
class Range {
  constructor(sh, r, c, nr, nc) { if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error(`Range inválido ${r},${c},${nr},${nc}`); Object.assign(this, { sh, r, c, nr, nc }); }
  setValues(v) {
    if (!Array.isArray(v) || v.length !== this.nr) throw new Error(`setValues: ${v.length} linhas, range tem ${this.nr}`);
    v.forEach((row, i) => { if (row.length !== this.nc) throw new Error(`setValues: linha ${i} tem ${row.length} colunas, range tem ${this.nc}`);
      row.forEach((x, j) => { if (x === undefined || (typeof x === 'object' && x !== null && !(x instanceof Date))) throw new Error('valor inválido ' + JSON.stringify(x)); this.sh.set(this.r + i, this.c + j, x); }); });
    if (this.r + this.nr - 1 > this.sh.maxRows || this.c + this.nc - 1 > this.sh.maxCols) throw new Error(`fora dos limites da aba ${this.sh.name}: ${this.r + this.nr - 1}x${this.c + this.nc - 1} > ${this.sh.maxRows}x${this.sh.maxCols}`);
    return this;
  }
  setValue(v) { this.sh.set(this.r, this.c, v); return this; }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j)); o.push(row); } return o; }
  setNumberFormat(f) { this.sh.formats.push([this.r, this.c, this.nr, this.nc, f]); return this; }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; } setNote() { return this; }
  createFilter() { this.sh.filter = { remove: () => { this.sh.filter = null; } }; return this.sh.filter; }
}
class Sheet {
  constructor(name, data) { this.name = name; this.rows = []; this.maxRows = 1000; this.maxCols = 26; this.formats = []; this.filter = null; if (data) { this.rows = data.map(r => r.slice()); this.maxRows = Math.max(1000, data.length); this.maxCols = data.reduce((m, r) => Math.max(m, r.length), 26); } }
  set(r, c, v) { (this.rows[r - 1] ||= [])[c - 1] = v; }
  get(r, c) { const v = (this.rows[r - 1] || [])[c - 1]; return v === undefined || v === null ? '' : v; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getLastRow() { for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i] && this.rows[i].some(x => x !== '' && x != null)) return i + 1; return 0; }
  getLastColumn() { let m = 0; this.rows.forEach(r => { if (r) for (let j = r.length - 1; j >= 0; j--) if (r[j] !== '' && r[j] != null) { m = Math.max(m, j + 1); break; } }); return m; }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getMaxRows() { return this.maxRows; } getMaxColumns() { return this.maxCols; }
  insertRowsAfter(a, n) { this.maxRows += n; } insertColumnsAfter(a, n) { this.maxCols += n; }
  clear() { this.rows = []; this.formats = []; return this; }
  getFilter() { return this.filter; }
  setFrozenRows() {} setColumnWidth() {}
}
class SS {
  constructor(id) { this.id = id; this.sheets = []; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n, idx) { if (this.getSheetByName(n)) throw new Error('aba já existe ' + n); const s = new Sheet(n); if (idx === undefined) this.sheets.push(s); else this.sheets.splice(idx, 0, s); return s; }
  getSheets() { return this.sheets; }
  toast(m) { if (m) log.push('toast: ' + m); }
}
const active = new SS('ativa');
const opened = new Map();
const files = new Map(); let nextId = 1;
class Blob { constructor(buf, name) { this.buf = buf; this.name = name; } getDataAsString(cs) { return new TextDecoder(cs || 'utf-8').decode(this.buf); } getBytes() { return [...this.buf]; } }
class File {
  constructor(p, id) { this.p = p; this.id = id; this.trashed = false; files.set(id, this); }
  getName() { return path.basename(this.p); } getId() { return this.id; }
  getMimeType() { const n = this.getName(); return /\.xlsx$/i.test(n) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : /\.txt$/i.test(n) ? 'text/plain' : 'application/octet-stream'; }
  getBlob() { return new Blob(fs.readFileSync(this.p), this.getName()); }
  isTrashed() { return this.trashed; } setTrashed(t) { this.trashed = t; log.push('lixeira: ' + this.getName()); return this; }
}
const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
class Folder {
  constructor(p) { this.p = p; }
  getName() { return path.basename(this.p); }
  getFiles() { return iter(fs.readdirSync(this.p).filter(n => fs.statSync(this.p + '/' + n).isFile()).map(n => new File(this.p + '/' + n, 'f' + (nextId++)))); }
  getFolders() { return iter(fs.readdirSync(this.p).filter(n => fs.statSync(this.p + '/' + n).isDirectory()).map(n => new Folder(this.p + '/' + n))); }
}
const converted = {}; // pré-conversão (Google converte xlsx em planilha)
const ctx = {
  console, Logger: { log: (m) => log.push('log: ' + m) },
  SpreadsheetApp: {
    getActive: () => active, getUi: () => ({ alert: (m) => log.push('ALERTA: ' + m), createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }) }),
    openById: (id) => { const s = opened.get(id); if (!s) throw new Error('openById ' + id); return s; }
  },
  DriveApp: {
    getFolderById: (id) => { if (id !== 'FOLDERID1234567890abcdefghijk') throw new Error('pasta não encontrada ' + id); return new Folder(DRIVE); },
    getFileById: (id) => files.get(id)
  },
  Drive: { Files: { create: (meta, blob, opt) => {
    if (meta.mimeType !== 'application/vnd.google-apps.spreadsheet') throw new Error('mime');
    const id = 'g' + (nextId++); const ss = new SS(id); ss.sheets.push(new Sheet('Sheet1', converted[blob.name])); opened.set(id, ss);
    new File('/dev/null/' + meta.name, id); log.push('convertido: ' + blob.name); return { id };
  } } },
  HtmlService: {
    createHtmlOutputFromFile: (n) => ({ getContent: () => fs.readFileSync(path.join(lib.SRC, n + '.html'), 'utf8') }),
    createTemplateFromFile: (n) => ({ evaluate: () => {
      const src = fs.readFileSync(path.join(lib.SRC, n + '.html'), 'utf8');
      const html = src.replace(/<\?!=([\s\S]*?)\?>/g, (m, expr) => String(vm.runInContext(expr, ctx)));
      const out = { html, setTitle() { return out; }, addMetaTag() { return out; } }; return out;
    } })
  },
  LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Date, Math, JSON, Number, String, Array, Object, Map, Set, Symbol, Error, isNaN, isFinite, RegExp
};

(async () => {
  // pasta simulada do Drive: APOIO com os 3 arquivos
  // pasta simulada do Drive: subpasta APOIO com as exportações e a cadeia (como a pasta real)
  fs.rmSync(DRIVE, { recursive: true, force: true }); fs.mkdirSync(DRIVE + '/APOIO', { recursive: true });
  const vendas = lib.arquivosVenda();
  for (const n of [...vendas, '482- cadeia de preço.txt']) fs.copyFileSync(SRC + '/' + n, DRIVE + '/APOIO/' + n);
  for (const n of vendas) {
    const b = fs.readFileSync(SRC + '/' + n);
    const wb = await XLSXIO.openWorkbook(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const raw = await wb.readSheet(wb.sheets[0]);
    const w = raw.reduce((m, r) => Math.max(m, r ? r.length : 0), 0);
    converted[n] = Array.from({ length: raw.length }, (_, i) => Array.from({ length: w }, (_, j) => { const v = (raw[i] || [])[j]; return v === undefined || v === null ? '' : v; }));
  }
  vm.createContext(ctx);
  for (const f of ['Code.gs', 'Motor.gs']) vm.runInContext(fs.readFileSync(path.join(lib.SRC, f), 'utf8'), ctx, { filename: f });

  vm.runInContext('onOpen(); criarConfiguracao();', ctx);
  // usuário cola o link da pasta
  const cfgSh = active.getSheetByName('CONFIG'); cfgSh.set(2, 2, 'https://drive.google.com/drive/folders/FOLDERID1234567890abcdefghijk');
  const t0 = Date.now();
  vm.runInContext('atualizarCurvas();', ctx);
  console.log(`Menu "Atualizar curvas" (simulado): ${Date.now() - t0} ms`);
  if (log.some(l => l.startsWith('ALERTA: Erro'))) { console.log(log.join('\n')); falhas++; }
  console.log('  abas: ' + active.sheets.map(s => s.name).join(', '));

  // compara com o motor validado
  const fx = await lib.lerFixtures(M);
  const ref = ENGINE.run(fx.tabelas, fx.cadeia, ENGINE.DEFAULTS);
  const cmp = (nome, sheetName, startRow, keys, rows) => {
    const sh = active.getSheetByName(sheetName); let d = 0;
    rows.forEach((r, i) => keys.forEach((k, j) => { let e = r[k]; if (e === null || e === undefined) e = ''; if (e && e.err) e = e.err; const g = sh.get(startRow + 1 + i, j + 1); if (g !== e && !(typeof g === 'number' && Math.abs(g - e) < 1e-9)) { if (d++ < 3) console.log('  dif', nome, i, k, g, e); } }));
    const n = sh.getLastRow() - startRow; if (d || n !== rows.length) falhas++;
    console.log(`  ${d || n !== rows.length ? '✗' : '✓'} aba ${sheetName}: ${n} linhas, ${d} diferenças`);
  };
  const LK = ['Divisao', 'Secao', 'Grupo', 'Subgrupo', 'CodProduto', 'CodAjustado', 'Descricao', 'Venda', 'Qtd', 'VendaAcum', 'CurvaDet', 'Curva'];
  cmp('LISTA', 'ABC LISTA PESQ', 4, LK, ref.lista.rows);
  ref.clusters.forEach(c => cmp(c.name, c.name, 4, ['CLUSTER', ...LK], c.rows));
  cmp('CATEGORIA', 'ABC GERAL + ABC CATEGORIA', 1, ['CHAVE', 'CHAVE2', 'N1', 'N2', 'N3', 'N4', 'N5', 'COMPRADOR', 'CodItem', 'CodFam', 'Desc', 'Venda', 'VendaAcum', 'CurvaDet', 'Curva', 'Part', 'PartAcum', 'CurvaCat', 'PartCurva', 'PartCurvaAcum', 'CurvaGrupoDet', 'Contar', 'Criterio'], ref.categoria.rows);
  // segunda execução (reaproveita abas)
  vm.runInContext('atualizarCurvas();', ctx); console.log('  ✓ segunda execução reaproveita as abas');

  // doGet: monta a página como o HtmlService faria
  const html = vm.runInContext('doGet()', ctx).html;
  if (/<\?/.test(html.replace(/<\?xml/g, ''))) { console.log('  ✗ sobrou scriptlet na página'); falhas++; }
  fs.mkdirSync(path.join(__dirname, 'saida'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'saida', 'pagina.html'), html);
  console.log(`  ✓ doGet gerou a página (${(html.length / 1024).toFixed(0)} KB) em test/saida/pagina.html`);
  if (falhas) { console.log('✗ falhas: ' + falhas); process.exit(1); }
  console.log('✓ Apps Script simulado OK');
})().catch(e => { console.error('FALHOU', e); console.log(log.join('\n')); process.exit(1); });
