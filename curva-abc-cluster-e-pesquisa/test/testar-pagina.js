// Abre a página gerada pelo doGet (test/saida/pagina.html) no Chromium, carrega os arquivos reais,
// gera as curvas e testa "Baixar Excel" e "Salvar no Drive" (google.script.run simulado).
// Rode antes: node test/simular-apps-script.js
const fs = require('fs'), path = require('path');
const lib = require('./lib');

(async () => {
  if (!lib.fixturesDisponiveis()) return;
  const pagina = path.join(__dirname, 'saida', 'pagina.html');
  if (!fs.existsSync(pagina)) { console.log('✗ test/saida/pagina.html não existe; rode node test/simular-apps-script.js'); process.exit(1); }
  let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('⚠ Playwright não instalado (npm i). Teste da página ignorado.'); return; }

  const M = lib.carregarMotor(['Xlsx']);
  const fx = await lib.lerFixtures(M);
  const ref = M.ABC.run(fx.tabelas, fx.cadeia, M.ABC.DEFAULTS);

  const browser = await chromium.launch();
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const erros = []; page.on('pageerror', e => erros.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.addInitScript(() => {
    window.__salvo = null;
    function R() { this.ok = null; this.fail = null; }
    R.prototype.withSuccessHandler = function (h) { this.ok = h; return this; };
    R.prototype.withFailureHandler = function (h) { this.fail = h; return this; };
    R.prototype.salvarExcelNoDrive = function (b64, nome) { window.__salvo = { tamanho: b64.length, nome, zip: atob(b64.slice(0, 4)).startsWith('PK') }; const ok = this.ok; setTimeout(() => ok('https://drive.google.com/file/d/TESTE/view'), 20); };
    window.google = { script: { get run() { return new R(); } } };
  });
  await page.goto('file://' + pagina);

  const arquivos = [...lib.arquivosVenda(), '482- cadeia de preço.txt'].map(n => ({ name: n, mimeType: /\.txt$/.test(n) ? 'text/plain' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: fs.readFileSync(path.join(lib.FIX, n)) }));
  await page.locator('#fileInput').setInputFiles(arquivos);
  await page.waitForFunction(() => !document.querySelector('#btnRun').disabled, null, { timeout: 120000 });
  await page.click('#btnRun');
  await page.waitForFunction(() => /Pronto|Erro/.test(document.querySelector('#status').textContent), null, { timeout: 120000 });
  const status = await page.textContent('#status');
  const r = await page.evaluate(() => { const x = window.__abc.res; return { total: x.lista.total, n: x.lista.rows.length, cl: x.clusters.map(c => c.rows.length), fica: x.categoria.resumo.reduce((s, y) => s + y.fica, 0) }; });
  let falhas = 0;
  const check = (ok, msg) => { console.log(`  ${ok ? '✓' : '✗'} ${msg}`); if (!ok) falhas++; };
  console.log('Página (Chromium): ' + status);
  check(Math.abs(r.total - ref.lista.total) < 1e-6 && r.n === ref.lista.rows.length, `lista ${r.n} itens, total ${r.total.toFixed(2)}`);
  check(JSON.stringify(r.cl) === JSON.stringify(ref.clusters.map(c => c.rows.length)), `clusters ${r.cl.join(' / ')}`);
  check(r.fica === ref.categoria.resumo.reduce((s, y) => s + y.fica, 0), `categoria FICA ${r.fica}`);

  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnDownload')]);
  const destino = path.join(__dirname, 'saida', 'CURVA_ABC_teste.xlsx'); await dl.saveAs(destino);
  check(fs.readFileSync(destino).subarray(0, 2).toString() === 'PK', `Baixar Excel gerou ${dl.suggestedFilename()} (${(fs.statSync(destino).size / 1e6).toFixed(1)} MB)`);

  check(await page.isVisible('#btnDrive'), 'botão Salvar no Drive visível dentro do Apps Script');
  await page.click('#btnDrive');
  await page.waitForFunction(() => document.querySelector('#status a'), null, { timeout: 60000 });
  const salvo = await page.evaluate(() => window.__salvo);
  check(salvo && salvo.zip, `Salvar no Drive enviou ${salvo && salvo.nome}`);

  await page.setViewportSize({ width: 400, height: 900 });
  check(await page.evaluate(() => document.documentElement.scrollWidth) <= 400, 'sem rolagem horizontal no celular (400px)');
  check(!erros.length, 'sem erros de JavaScript' + (erros.length ? ': ' + erros.join(' | ') : ''));
  await browser.close();
  if (falhas) { console.log('✗ falhas: ' + falhas); process.exit(1); }
  console.log('✓ Página OK');
})().catch(e => { console.error(e); process.exit(1); });
