// Valida o Motor.gs contra o gabarito extraído das planilhas Excel originais (test/fixtures/esperado.json)
//
// Diferenças conhecidas e aceitas (documentadas no CLAUDE.md):
//  - VENDA ACUM pode diferir entre itens com venda exatamente igual (o Power Query desempata de forma aleatória);
//    por isso a lista e o cluster são comparados por Cód Ajustado, e a VENDA ACUM não entra na comparação.
//  - Na aba de categoria, a planilha original só tinha a fórmula CONTAR até a linha 6724; CONTAR/CRITERIO
//    abaixo disso não são comparados.
const fs = require('fs'), path = require('path');
const { carregarMotor, fixturesDisponiveis, lerFixtures, FIX } = require('./lib');

(async () => {
  if (!fixturesDisponiveis()) return;
  const ctx = carregarMotor(['Xlsx']);
  const { tabelas, cadeia } = await lerFixtures(ctx);
  const t0 = Date.now();
  const res = ctx.ABC.run(tabelas, cadeia, ctx.ABC.DEFAULTS);
  console.log(`Motor: ${tabelas.length} arquivo(s), ${tabelas.reduce((s, t) => s + t.rows.length, 0)} linhas, ${Date.now() - t0} ms`);
  console.log(`  lista ${res.lista.rows.length} itens, total ${res.lista.total.toFixed(2)}; ` + res.clusters.map(c => `${c.name} ${c.rows.length}`).join(', '));

  const espPath = path.join(FIX, 'esperado.json');
  if (!fs.existsSync(espPath)) { console.log('⚠ test/fixtures/esperado.json não existe (rode python3 test/gerar-esperado.py). Comparação ignorada.'); return; }
  const E = JSON.parse(fs.readFileSync(espPath, 'utf8'));
  let falhas = 0;
  const igual = (a, b) => (typeof b === 'number' ? typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)) : (a ?? null) == (b ?? null));
  function porChave(nome, got, exp, iChave, mapa) {
    const em = new Map(exp.map(r => [r[iChave], r])); let d = 0;
    if (got.length !== exp.length) { console.log(`  ✗ ${nome}: ${got.length} linhas, esperado ${exp.length}`); falhas++; }
    for (const g of got) {
      const e = em.get(g.CodAjustado); if (!e) { d++; continue; }
      for (const [k, i] of Object.entries(mapa)) if (!igual(g[k], e[i])) { if (d < 3) console.log(`    ${nome} cód ${g.CodAjustado} ${k}: ${g[k]} ≠ ${e[i]}`); d++; }
    }
    console.log(`  ${d ? '✗' : '✓'} ${nome}: ${got.length} itens, ${d} diferenças`); if (d) falhas++;
  }
  const L = { Divisao: 0, Secao: 1, Grupo: 2, Subgrupo: 3, CodProduto: 4, Descricao: 6, Venda: 7, Qtd: 8, CurvaDet: 10, Curva: 11 };
  porChave('Lista de pesquisa', res.lista.rows, E.lista, 5, L);
  if (E.clusterAtual) {
    const nome = E.clusterAtual.nome; const c = res.clusters.find(x => x.name === nome);
    const C = Object.fromEntries(Object.entries(L).map(([k, i]) => [k, i + 1]));
    porChave(`Cluster ${nome} (aba ABC CLUSTER)`, c.rows, E.clusterAtual.linhas, 6, C);
  }
  // categoria: posição a posição até a linha onde a planilha tinha CONTAR
  const K = { CHAVE2: 1, N2: 3, N3: 4, N4: 5, N5: 6, Venda: 11, CurvaDet: 13, Curva: 14, CurvaCat: 17, CurvaGrupoDet: 20, Contar: 21, Criterio: 22 };
  const rows = res.categoria.rows; let d = 0;
  const empate = new Set(); for (let i = 1; i < rows.length; i++) if (rows[i].CHAVE2 === rows[i - 1].CHAVE2 && rows[i].N5 === rows[i - 1].N5 && rows[i].Venda === rows[i - 1].Venda) empate.add(rows[i].CHAVE2);
  const em = new Map(E.categoria.map((r, i) => [r[9], { r, i }]));
  for (const g of rows) {
    const x = em.get(g.CodFam); if (!x) { d++; continue; }
    if (empate.has(g.CHAVE2)) continue; // categorias com empate de venda: ordem do PQ é aleatória
    for (const [k, i] of Object.entries(K)) {
      if ((k === 'Contar' || k === 'Criterio') && x.i >= E.categoriaLinhasComContar) continue;
      const v = g[k] && g[k].err ? g[k].err : g[k];
      if (!igual(v, x.r[i])) { if (d < 3) console.log(`    categoria cód ${g.CodFam} ${k}: ${v} ≠ ${x.r[i]}`); d++; }
    }
  }
  console.log(`  ${d ? '✗' : '✓'} ABC categoria: ${rows.length} itens, ${d} diferenças`); if (d) falhas++;
  if (falhas) { console.log(`✗ ${falhas} verificação(ões) falharam`); process.exit(1); }
  console.log('✓ Motor confere com as planilhas originais');
})().catch(e => { console.error(e); process.exit(1); });
