// Motor.gs — o mesmo código roda no servidor (menu da planilha) e no navegador (app da web, via codigoMotor()).
// Replica as consultas do Power Query (b_Geral, c_familia, b_Conc_List, b_Conc_Cluster, b_somases_*)
// e as fórmulas das abas (VENDA ACUM, CURVA DET, CURVA, ABC CATEGORIA / FICA-SAI)
function criarMotor() {
  const SALES_COLS = ['Empresa', 'Divisão', 'Seção', 'Grupo', 'Subgrupo', 'Cód. Produto', 'Descrição Produto', 'Visualização Nennhum', 'Venda Líquida', 'Quantidade Total'];

  const DEFAULTS = {
    lojas: [
      [1,'CL 01','MANACÁS'],[3,'CL 01','SERRANO'],[14,'CL 01','CASTELO'],[16,'CL 01','ENGENHEIROS'],
      [2,'CL 02','STA INÊS'],[4,'CL 02','PD EUSTAQUIO'],[5,'CL 02','CAIÇARAS'],[7,'CL 02','RIACHO'],[8,'CL 02','CARLOS PRATES'],
      [9,'CL 02','BOA VISTA'],[12,'CL 02','CALIFÓRNIA'],[17,'CL 02','INCONFIDENTES'],[18,'CL 02','BURITIS'],[19,'CL 02','GLÓRIA'],
      [20,'CL 02','GOIÂNIA'],[21,'CL 02','JOÃO PINHEIRO'],[22,'CL 02','STA AMÉLIA'],[23,'CL 02','IPIRANGA'],[24,'CL 02','BETÂNIA'],
      [25,'CL 02','CIDADE NOVA'],[10,'CL 03','TUPI'],[15,'CL 03','HELIÓPOLIS'],[6,'CL 04','STA LUZIA'],[11,'CL 04','BETIM']
    ].map(([empresa, cluster, nome]) => ({ empresa, cluster, nome })),
    curvaDet: [['A1',0.25],['A2',0.45],['A3',0.5],['B1',0.7],['B2',0.86],['B3',0.9],['C1',0.95],['C2',0.99],['C3',1]],
    curva: [['A',0.5],['B',0.9],['C',1]],
    excluirSecoes: ['TABACARIA'],
    excluirDivisoes: ['ALMOXARIFADO E USO GERAL', 'FORA DE LINHA'],
    lista: { excluirDivisoes: [], excluirSecoes: [], excluirGrupos: [], excluirSubgrupos: [] },
    categoria: {
      excluirDivisoes: ['FLV', 'ACOUGUE (CARNES E AVES)', 'PADARIA'],
      excluirSecoes: [], excluirGrupos: [], excluirSubgrupos: [],
      minVendaMesB: 25, minVendaMesC: 25, meses: 4,
      limites: [
        ['BAZAR',8,4],['ELETRO-ELETRONICOS',0,0],['F.L.C (FRIOS, LATICINIOS E CONGELADOS)',10,5],['LIMPEZA',10,5],['LIQUIDA',10,5],
        ['PEIXARIA',10,5],['PERFUMARIA',10,5],['PET SHOP',5,3],['SECA COMMODITIES',10,5],['SECA DOCE',10,5],['SECA SALGADA',10,5],['TEXTIL',3,2]
      ].map(([dep, b, c]) => ({ dep, b, c }))
    }
  };

  // ---------- conversões no estilo Power Query ----------
  const toNum = (v) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const s = String(v).trim();
    if (s === '') return null;
    let n = Number(s);
    if (isNaN(n)) n = Number(s.replace(/\./g, '').replace(',', '.')); // formato pt-BR
    return isNaN(n) ? null : n;
  };
  const toInt = (v) => { const n = toNum(v); return n === null ? null : Math.round(n); };
  const afterDelim = (v, d) => { if (v === null || v === undefined) return null; const s = String(v); const i = s.indexOf(d); return i < 0 ? '' : s.slice(i + d.length); };
  const stableSort = (arr, cmp) => arr.map((v, i) => [v, i]).sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]).map(x => x[0]);
  // ordem descendente do PQ: null fica por último
  const descNum = (k) => (a, b) => { const x = a[k], y = b[k]; if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return y - x; };
  const toCurrency = (n) => n === null ? null : Math.round(n * 10000) / 10000; // Currency.Type = 4 casas

  // ---------- c_familia: arquivo "482- cadeia de preço.txt" ----------
  function parseCadeia(text) {
    const lines = text.split(/\r\n|\n|\r/);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const rows = lines.map(l => { const p = l.split('\t'); p.length = 8; return p; });
    const hdr = rows.shift().map(h => h == null ? '' : h);
    const ix = (n) => hdr.indexOf(n);
    const iP = ix('idproduto'), iS = ix('idsubproduto'), iC = ix('idcadeiapreco');
    if (iS < 0 || iC < 0) throw new Error('Arquivo de cadeia de preço sem as colunas idsubproduto / idcadeiapreco');
    let recs = rows.map(r => ({ idproduto: toInt(r[iP]), idsubproduto: toInt(r[iS]), idcadeiapreco: r[iC] == null ? null : r[iC] }));
    const ascNull = (k) => (a, b) => { const x = a[k], y = b[k]; if (x === y) return 0; if (x === null) return -1; if (y === null) return 1; return x - y; };
    recs = stableSort(recs, (a, b) => ascNull('idproduto')(a, b) || ascNull('idsubproduto')(a, b));
    const map = new Map();
    for (const r of recs) if (!map.has(r.idsubproduto)) map.set(r.idsubproduto, r.idcadeiapreco);
    return map;
  }

  // ---------- b_Geral ----------
  // salesTables: [{fileName, rows:[{coluna: valor}]}] (já ordenados por nome do arquivo, como o Folder.Files)
  function buildGeral(salesTables, cadeia, cfg) {
    let rows = [];
    for (const t of salesTables) for (const r of t.rows) {
      const o = {};
      for (const c of SALES_COLS) o[c] = r[c] === undefined ? null : r[c];
      rows.push(o);
    }
    rows = rows.map(o => ({
      Empresa: o['Empresa'] === null ? null : String(o['Empresa']),
      Divisao: afterDelim(o['Divisão'], ' - '), Secao: afterDelim(o['Seção'], ' - '),
      Grupo: afterDelim(o['Grupo'], ' - '), Subgrupo: afterDelim(o['Subgrupo'], ' - '),
      CodProduto: toNum(o['Cód. Produto']), Descricao: o['Descrição Produto'] === null ? null : String(o['Descrição Produto']),
      Venda: toNum(o['Venda Líquida']), Qtd: toNum(o['Quantidade Total'])
    }));
    // Obs.: o Power Query classifica por venda aqui, mas o "Remover Duplicatas" posterior ignora a classificação
    // e mantém a 1ª ocorrência na ordem original dos arquivos. Por isso a ordem original é preservada.
    const lojaMap = new Map(); for (const l of cfg.lojas) if (!lojaMap.has(+l.empresa)) lojaMap.set(+l.empresa, l.cluster);
    const exSec = new Set(cfg.excluirSecoes), exDiv = new Set(cfg.excluirDivisoes);
    const out = [];
    for (const r of rows) {
      const cad = cadeia.has(r.CodProduto) ? toNum(cadeia.get(r.CodProduto)) : null;
      const codAj = toInt(cad === null ? r.CodProduto : cad);
      const parts = r.Empresa === null ? [null, null] : r.Empresa.split('-');
      const emp1 = toInt(parts[0]);
      const g = {
        CLUSTER: emp1 !== null && lojaMap.has(emp1) ? lojaMap.get(emp1) : null,
        Empresa1: emp1, Empresa2: parts[1] == null ? null : parts[1],
        Divisao: r.Divisao, Secao: r.Secao, Grupo: r.Grupo, Subgrupo: r.Subgrupo,
        CodProduto: r.CodProduto, idcadeiapreco: cad === null ? null : Math.round(cad), CodAjustado: codAj,
        Descricao: r.Descricao, Venda: r.Venda, Qtd: r.Qtd
      };
      if (exSec.has(g.Secao) || exDiv.has(g.Divisao)) continue;
      out.push(g);
    }
    return out;
  }

  // ---------- b_Conc_List / b_Conc_Cluster ----------
  // Exclusões digitadas na página (lista de pesquisa, ABC categoria): nome sem diferença de maiúsculas,
  // o texto depois do " - " (ex.: "TABACARIA")
  const nomeEx = (v) => v === null || v === undefined ? '' : String(v).trim().toUpperCase();
  const conjNomes = (l) => new Set((l || []).map(nomeEx).filter(Boolean));

  // Fora da lista de pesquisa (os clusters não mudam; a ABC categoria sai da lista, então também fica sem esses itens)
  function foraDaLista(geral, cfg) {
    const cl = cfg.lista || {};
    const d = conjNomes(cl.excluirDivisoes), s = conjNomes(cl.excluirSecoes), g = conjNomes(cl.excluirGrupos), sg = conjNomes(cl.excluirSubgrupos);
    if (!d.size && !s.size && !g.size && !sg.size) return geral;
    return geral.filter(r => !d.has(nomeEx(r.Divisao)) && !s.has(nomeEx(r.Secao)) && !g.has(nomeEx(r.Grupo)) && !sg.has(nomeEx(r.Subgrupo)));
  }

  function concat(geral, withCluster) {
    const sorted = geral; // ordem original (ver obs. em buildGeral)
    // b_somases: Table.Group por Cód Ajustado (ordem de primeira aparição em b_Geral)
    const sums = new Map();
    for (const r of geral) {
      let s = sums.get(r.CodAjustado);
      if (!s) { s = { v: null, q: null }; sums.set(r.CodAjustado, s); }
      if (r.Venda !== null) s.v = (s.v === null ? 0 : s.v) + r.Venda;
      if (r.Qtd !== null) s.q = (s.q === null ? 0 : s.q) + r.Qtd;
    }
    const seen = new Set(); const out = [];
    for (const r of sorted) {
      if (seen.has(r.CodAjustado)) continue; seen.add(r.CodAjustado);
      const s = sums.get(r.CodAjustado);
      const o = { Divisao: r.Divisao, Secao: r.Secao, Grupo: r.Grupo, Subgrupo: r.Subgrupo, CodProduto: r.CodProduto,
        CodAjustado: r.CodAjustado, Descricao: r.Descricao, Venda: toCurrency(s.v), Qtd: s.q };
      if (withCluster) o.CLUSTER = r.CLUSTER;
      out.push(o);
    }
    return stableSort(out, descNum('Venda'));
  }

  // ---------- fórmulas VENDA ACUM / CURVA DET / CURVA ----------
  function applyCurve(rows, cfg) {
    let total = 0; for (const r of rows) total += r.Venda || 0;
    const det = cfg.curvaDet.map(([c, f]) => [c, f * total]);
    const cur = cfg.curva.map(([c, f]) => [c, f * total]);
    let acum = null;
    for (const r of rows) {
      acum = acum === null ? (r.Venda || 0) : (r.Venda || 0) + acum;
      r.VendaAcum = acum;
      let d = det[det.length - 1][0]; for (let i = 0; i < det.length - 1; i++) if (X(acum) <= X(det[i][1])) { d = det[i][0]; break; }
      let c = cur[cur.length - 1][0]; for (let i = 0; i < cur.length - 1; i++) if (X(acum) <= X(cur[i][1])) { c = cur[i][0]; break; }
      r.CurvaDet = d; r.Curva = c;
    }
    const resumoDet = det.map(([c, lim], i) => ({ curva: c, fator: cfg.curvaDet[i][1], ate: lim, qtd: rows.filter(r => r.CurvaDet === c).length }));
    const resumo = cur.map(([c, lim], i) => ({ curva: c, fator: cfg.curva[i][1], ate: lim, qtd: rows.filter(r => r.Curva === c).length }));
    return { rows, total, resumoDet, resumo };
  }

  // ---------- aba ABC GERAL + ABC CATEGORIA ----------
  const ERR = { err: '#DIV/0!' };
  // O Excel compara números com 15 dígitos significativos (0,9999999999999999 >= 1 é VERDADEIRO)
  const X = (x) => (typeof x === 'number' && x !== 0 && isFinite(x)) ? Number(x.toPrecision(15)) : x;
  const isErr = (v) => v && v.err;
  // Ordenação de texto como o Excel (sem acento, sem diferenciar maiúsculas; espaço < pontuação < números < letras)
  const nz = (v) => v == null ? '' : v;
  const txtKey = (s) => String(nz(s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const rank = (ch) => { const c = ch.charCodeAt(0); if (ch === ' ') return 1; if (c >= 48 && c <= 57) return 1000 + c; if (c >= 65 && c <= 90) return 2000 + c; return 100 + c; };
  const cmpTxt = (a, b) => { a = txtKey(a); b = txtKey(b); const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return rank(a[i]) - rank(b[i]); return a.length - b.length; };

  function buildCategoria(lista, cfg) {
    const cc = cfg.categoria;
    const ex = new Set(cc.excluirDivisoes);
    // Seção / Grupo / Subgrupo fora da aba de categoria
    const exSec = conjNomes(cc.excluirSecoes), exGru = conjNomes(cc.excluirGrupos), exSub = conjNomes(cc.excluirSubgrupos);
    let rows = lista.filter(r => !ex.has(r.Divisao) && !exSec.has(nomeEx(r.Secao)) && !exGru.has(nomeEx(r.Grupo)) && !exSub.has(nomeEx(r.Subgrupo))).map(r => ({
      CHAVE: r.CodAjustado, CHAVE2: '' + nz(r.Divisao) + nz(r.Secao) + nz(r.Grupo),
      N1: null, N2: r.Divisao, N3: r.Secao, N4: r.Grupo, N5: r.Subgrupo, COMPRADOR: null,
      CodItem: r.CodProduto, CodFam: r.CodAjustado, Desc: r.Descricao, Venda: r.Venda || 0,
      VendaAcum: r.VendaAcum, CurvaDet: r.CurvaDet, Curva: r.Curva
    }));
    // "classificar coluna C até O": níveis 01..05 crescente; dentro, mantém a ordem da lista (venda decrescente)
    rows = stableSort(rows, (a, b) => cmpTxt(a.N1, b.N1) || cmpTxt(a.N2, b.N2) || cmpTxt(a.N3, b.N3) || cmpTxt(a.N4, b.N4) || cmpTxt(a.N5, b.N5));

    const sumCat = new Map(); for (const r of rows) sumCat.set(r.CHAVE2, (sumCat.get(r.CHAVE2) || 0) + r.Venda);
    const HDR = Symbol('header'); // linha de cabeçalho: texto > número no Excel
    const ge = (x, y) => x === HDR ? true : X(x) >= y;
    const lt = (x, y) => x === HDR ? false : X(x) < y;
    const curvaFrom = (q, qp, prefix) => {
      if (isErr(q) || isErr(qp)) return ERR;
      q = X(q);
      if (q <= 0.5 || ge(qp, 1)) return prefix + (prefix ? '1' : 'A');
      if (lt(qp, 0.5) && q > 0.5) return prefix + (prefix ? '1' : 'A');
      if (lt(qp, 0.9) && q > 0.9) return prefix + (prefix ? '2' : 'B');
      if (q <= 0.9) return prefix + (prefix ? '2' : 'B');
      return prefix + (prefix ? '3' : 'C');
    };
    // P, Q, R
    let prev = null;
    for (const r of rows) {
      const s = sumCat.get(r.CHAVE2);
      r.Part = s === 0 ? ERR : r.Venda / s;
      if (!prev) r.PartAcum = r.Part;
      else r.PartAcum = (r.CHAVE2 !== prev.CHAVE2) ? r.Part : (isErr(r.Part) || isErr(prev.PartAcum) ? ERR : r.Part + prev.PartAcum);
      r.CurvaCat = curvaFrom(r.PartAcum, prev ? prev.PartAcum : HDR, '');
      prev = r;
    }
    // S: participação dentro de (categoria, curva categoria)
    const sumCC = new Map();
    for (const r of rows) if (!isErr(r.CurvaCat)) { const k = r.CHAVE2 + '\u0001' + r.CurvaCat; sumCC.set(k, (sumCC.get(k) || 0) + r.Venda); }
    const limMap = new Map(cc.limites.map(l => [String(l.dep).toUpperCase(), l]));
    const minB = cc.minVendaMesB * cc.meses, minC = cc.minVendaMesC * cc.meses;
    prev = null;
    for (const r of rows) {
      if (isErr(r.CurvaCat)) r.PartCurva = ERR;
      else { const s = sumCC.get(r.CHAVE2 + '\u0001' + r.CurvaCat); r.PartCurva = s === 0 ? ERR : r.Venda / s; }
      // T
      if (!prev) r.PartCurvaAcum = r.PartCurva;
      else if (isErr(r.CurvaCat) || isErr(prev.CurvaCat)) r.PartCurvaAcum = ERR;
      else if (r.CurvaCat !== prev.CurvaCat || r.CHAVE2 !== prev.CHAVE2) r.PartCurvaAcum = r.PartCurva;
      else r.PartCurvaAcum = isErr(r.PartCurva) || isErr(prev.PartCurvaAcum) ? ERR : r.PartCurva + prev.PartCurvaAcum;
      // U
      r.CurvaGrupoDet = isErr(r.CurvaCat) ? ERR : curvaFrom(r.PartCurvaAcum, prev ? prev.PartCurvaAcum : HDR, r.CurvaCat);
      // V: CONTAR = IF(R<>Rant, 1, Vant+1)
      if (!prev) r.Contar = isErr(r.CurvaCat) ? ERR : 1;
      else if (isErr(r.CurvaCat) || isErr(prev.CurvaCat)) r.Contar = ERR;
      else r.Contar = r.CurvaCat !== prev.CurvaCat ? 1 : (isErr(prev.Contar) ? ERR : prev.Contar + 1);
      // W: CRITERIO
      let w;
      if (r.Curva === 'A') w = 'FICA';
      else {
        const lim = limMap.get(String(nz(r.N2)).toUpperCase());
        const R = r.CurvaCat;
        if (isErr(R)) w = 'SAI';
        else if (R === 'B') w = (isErr(r.Contar) || !lim) ? 'SAI' : (X(r.Venda) >= minB && r.Contar <= lim.b ? 'FICA' : 'SAI');
        else if (R === 'C') w = (isErr(r.Contar) || !lim) ? 'SAI' : (X(r.Venda) >= minC && r.Contar <= lim.c ? 'FICA' : 'SAI');
        else w = 'SAI';
        // obs: na planilha, se a divisão não está na aba DEPARTAMENTO o VLOOKUP dá #N/D -> IFERROR -> SAI
      }
      r.Criterio = w;
      prev = r;
    }
    const resumo = cfg.curva.map(([c]) => ({ curva: c, fica: rows.filter(r => r.Curva === c && r.Criterio === 'FICA').length, sai: rows.filter(r => r.Curva === c && r.Criterio === 'SAI').length }));
    return { rows, resumo, minB, minC, meses: cc.meses };
  }

  function run(salesTables, cadeia, cfg) {
    const geral = buildGeral(salesTables, cadeia, cfg);
    const lista = applyCurve(concat(foraDaLista(geral, cfg), false), cfg);
    const clusterNames = [...new Set(cfg.lojas.map(l => l.cluster))].sort(cmpTxt);
    const clusters = clusterNames.map(name => ({ name, ...applyCurve(concat(geral.filter(r => r.CLUSTER === name), true), cfg) }));
    const categoria = buildCategoria(lista.rows, cfg);
    const semCluster = new Map();
    for (const r of geral) if (r.CLUSTER === null) semCluster.set(r.Empresa1, (semCluster.get(r.Empresa1) || 0) + 1);
    return { geral, lista, clusters, categoria, semCluster };
  }

  return { DEFAULTS, SALES_COLS, parseCadeia, buildGeral, foraDaLista, concat, applyCurve, buildCategoria, run, ERR, cmpTxt };
}

var ABC = criarMotor();
