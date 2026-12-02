// Utilitários de teste: carregam os arquivos do Apps Script (src/) dentro do Node
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = path.join(__dirname, '..', 'src');
const FIX = path.join(__dirname, 'fixtures');

// Extrai o conteúdo do <script> de um arquivo .html do projeto (Xlsx.html, Relatorio.html…)
function scriptDoHtml(nome) {
  const h = fs.readFileSync(path.join(SRC, nome + '.html'), 'utf8');
  const m = h.match(/<script>([\s\S]*)<\/script>/);
  if (!m) throw new Error('sem <script> em ' + nome);
  return m[1];
}

// Contexto com Motor.gs (+ opcionalmente Xlsx/Relatorio) — igual ao que o navegador recebe
function carregarMotor(extras = []) {
  const ctx = { console, TextDecoder, TextEncoder, Blob, Response, DecompressionStream, CompressionStream, DataView, Uint8Array, Uint32Array, ArrayBuffer };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(SRC, 'Motor.gs'), 'utf8') + '\n;globalThis.ABC = ABC;', ctx, { filename: 'Motor.gs' });
  for (const e of extras) vm.runInContext(scriptDoHtml(e) + `\n;globalThis.${e === 'Xlsx' ? 'XLSXIO = XLSXIO' : 'REPORT = REPORT'};`, ctx, { filename: e + '.html' });
  return ctx;
}

function fixturesDisponiveis() {
  const need = ['482- cadeia de preço.txt'];
  const ok = need.every(n => fs.existsSync(path.join(FIX, n))) && arquivosVenda().length > 0;
  if (!ok) { console.log('⚠ Coloque os arquivos reais em test/fixtures (veja test/fixtures/LEIA-ME.md). Teste ignorado.'); }
  return ok;
}
function arquivosVenda() {
  if (!fs.existsSync(FIX)) return [];
  return fs.readdirSync(FIX).filter(n => /\.xlsx$/i.test(n) && !/^CURVA_ABC/i.test(n)).sort();
}

// Lê as fixtures com o mesmo leitor de .xlsx da página
async function lerFixtures(ctx) {
  const tabelas = [];
  for (const n of arquivosVenda()) {
    const b = fs.readFileSync(path.join(FIX, n));
    const wb = await ctx.XLSXIO.openWorkbook(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const t = await ctx.XLSXIO.readTable(wb, 'Table1');
    if (!t) throw new Error('Table1 não encontrada em ' + n);
    tabelas.push({ fileName: n, rows: t.rows });
  }
  const texto = new TextDecoder('windows-1252').decode(fs.readFileSync(path.join(FIX, '482- cadeia de preço.txt')));
  return { tabelas, cadeia: ctx.ABC.parseCadeia(texto) };
}

module.exports = { SRC, FIX, scriptDoHtml, carregarMotor, fixturesDisponiveis, arquivosVenda, lerFixtures };
