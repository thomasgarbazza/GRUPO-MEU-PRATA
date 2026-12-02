/**
 * Curva ABC — Cluster e Lista de Pesquisa (Google Apps Script)
 *
 * Substitui o Power Query das planilhas CURVA_ABC_CLUSTER_BATIDA e CURVA_ABC_LISTA_DE_PESQUISA.
 * Lê os arquivos de uma pasta do Google Drive (exportações de venda .xlsx + "482- cadeia de preço.txt"),
 * calcula as curvas e grava as abas: ABC LISTA PESQ, ABC GERAL + ABC CATEGORIA, CL 01, CL 02, ...
 *
 * Dois modos de uso:
 *  1) App da web (doGet): página onde o usuário sobe os arquivos, vê as curvas e baixa/salva o Excel.
 *     Os cálculos rodam no navegador com o mesmo Motor.gs (ver codigoMotor()).
 *  2) Menu da planilha (onOpen): Curva ABC › Atualizar curvas lê a pasta do Drive e grava as abas.
 *     Só funciona quando o projeto está vinculado a uma planilha Google.
 *
 * Arquivos: Code.gs (este), Motor.gs (regras de cálculo), Index.html + Estilo/App/Xlsx/Relatorio.html (página).
 * Requer o serviço avançado "Drive API" (declarado no appsscript.json).
 */

var ABAS = {
  CONFIG: 'CONFIG',
  LOJA: 'LOJA',
  DEP: 'DEPARTAMENTO',
  LISTA: 'ABC LISTA PESQ',
  CAT: 'ABC GERAL + ABC CATEGORIA'
};

var MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
var MIME_GSHEET = 'application/vnd.google-apps.spreadsheet';

// Rótulos da coluna A da aba CONFIG (o script procura pelo texto, então a ordem das linhas pode mudar)
var CFG = {
  PASTA: 'PASTA DOS ARQUIVOS (link ou ID do Google Drive)',
  SUBPASTAS: 'INCLUIR SUBPASTAS (SIM/NÃO)',
  EX_SECOES: 'SEÇÕES EXCLUÍDAS (separe por ;)',
  EX_DIVISOES: 'DIVISÕES EXCLUÍDAS (separe por ;)',
  LISTA_EX_DIVISOES: 'DIVISÕES FORA DA LISTA DE PESQUISA (separe por ;)',
  LISTA_EX_SECOES: 'SEÇÕES FORA DA LISTA DE PESQUISA (separe por ;)',
  LISTA_EX_GRUPOS: 'GRUPOS FORA DA LISTA DE PESQUISA (separe por ;)',
  LISTA_EX_SUBGRUPOS: 'SUBGRUPOS FORA DA LISTA DE PESQUISA (separe por ;)',
  CAT_EX: 'DIVISÕES FORA DA ABC CATEGORIA (separe por ;)',
  CAT_EX_SECOES: 'SEÇÕES FORA DA ABC CATEGORIA (separe por ;)',
  CAT_EX_GRUPOS: 'GRUPOS FORA DA ABC CATEGORIA (separe por ;)',
  CAT_EX_SUBGRUPOS: 'SUBGRUPOS FORA DA ABC CATEGORIA (separe por ;)',
  MIN_B: 'VLR MIN VENDA MÊS - CURVA B',
  MIN_C: 'VLR MIN VENDA MÊS - CURVA C',
  MESES: 'MESES DO PERÍODO',
  ULTIMA: 'ÚLTIMA ATUALIZAÇÃO',
  RESUMO: 'RESUMO DA ÚLTIMA ATUALIZAÇÃO'
};

// ===================================================================================
// App da web
// ===================================================================================
function doGet(e) {
  // Link do pesquisador (?pesquisa=...): página própria, sem login no portal (Pesquisa.gs)
  if (e && e.parameter && e.parameter.pesquisa) {
    var tp = HtmlService.createTemplateFromFile('Pesquisador');
    tp.linkJson = JSON.stringify(String(e.parameter.pesquisa)).replace(/</g, '\\u003c');
    var pp = tp.evaluate()
      .setTitle('Pesquisa de preços — Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    definirIcone_(pp);
    return pp;
  }
  var template = HtmlService.createTemplateFromFile('Index');
  // Se veio do Portal com ?token=..., entra direto (Login.gs)
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) { try { sessao = entrarPorToken_(token); } catch (erro) { sessao = null; } }
  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  var pagina = template.evaluate()
    .setTitle('Curva ABC Cluster e Lista — Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // pode ser aberto dentro do Portal
  definirIcone_(pagina); // Icone.gs
  return pagina;
}

// Inclui outro arquivo .html do projeto exatamente como está no editor (usado no Index.html).
// Não usar createHtmlOutputFromFile: ele apaga o que parece comentário "//" e corta textos como
// "http://schemas..." do Xlsx.html, quebrando o leitor de Excel (erro "XLSXIO is not defined").
function include(nome) {
  return HtmlService.createTemplateFromFile(nome).getRawContent();
}

// Envia ao navegador o mesmo código de Motor.gs (uma única fonte para as regras de cálculo)
function codigoMotor() {
  return 'var ABC = (' + criarMotor.toString() + ')();';
}

// Botão "Salvar no Drive": só com login válido. Como o app roda com a conta de quem publicou,
// o Excel vai para a pasta "CURVA ABC - ARQUIVOS GERADOS" dessa conta, com link de leitura para o domínio.
var PASTA_SAIDA_NOME = 'CURVA ABC - ARQUIVOS GERADOS';
function salvarExcelNoDrive(base64, nome, token) {
  var usuario = usuarioDoPasse_(token); // Login.gs
  var pastas = DriveApp.getFoldersByName(PASTA_SAIDA_NOME);
  var pasta = pastas.hasNext() ? pastas.next() : DriveApp.createFolder(PASTA_SAIDA_NOME);
  var nomeFinal = String(nome || 'CURVA_ABC.xlsx').replace(/[\\/:*?"<>|]/g, '_').replace(/\.xlsx$/i, '') + ' - ' + usuario + '.xlsx';
  var arquivo = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(base64), MIME_XLSX, nomeFinal));
  try { arquivo.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (erro) {}
  return arquivo.getUrl();
}

// Botão "Buscar da pasta APOIO": a página pede a lista e depois baixa um arquivo por vez
// (o cálculo continua no navegador). Para trocar a pasta: propriedade do script PASTA_APOIO_ID.
var PASTA_APOIO_PADRAO = '1Hw785RomsBUlEP30ok3LBhGiUfJ8H_Lb'; // CURVA ABC › APOIO
function pastaApoio_() {
  var id = PropertiesService.getScriptProperties().getProperty('PASTA_APOIO_ID') || PASTA_APOIO_PADRAO;
  return DriveApp.getFolderById(extrairId_(id));
}
// só as exportações de venda (.xlsx) e a cadeia de preço (.txt); inclui subpastas, como o Folder.Files do PQ
function arquivosApoio_() {
  return listarArquivos_(pastaApoio_(), true).filter(function (f) {
    var n = f.getName();
    return /\.(xlsx|txt)$/i.test(n) && !/^~\$/.test(n) && !/^CURVA_ABC/i.test(n);
  });
}
function listarArquivosApoio(token) {
  usuarioDoPasse_(token); // Login.gs
  var pasta = pastaApoio_();
  return {
    pasta: pasta.getName(),
    url: pasta.getUrl(),
    arquivos: arquivosApoio_().map(function (f) {
      return { id: f.getId(), nome: f.getName(), tamanho: f.getSize(), modificado: f.getLastUpdated().getTime() };
    })
  };
}
function baixarArquivoApoio(token, id) {
  usuarioDoPasse_(token);
  // só entrega arquivo que está na pasta APOIO (não serve para baixar outro arquivo do Drive)
  var arquivo = arquivosApoio_().filter(function (f) { return f.getId() === id; })[0];
  if (!arquivo) throw new Error('Esse arquivo não está mais na pasta APOIO. Clique em Buscar de novo.');
  return Utilities.base64Encode(arquivo.getBlob().getBytes());
}

// ===================================================================================
// Menu da planilha
// ===================================================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Curva ABC')
    .addItem('Atualizar curvas', 'atualizarCurvas')
    .addSeparator()
    .addItem('Criar abas de configuração', 'criarConfiguracao')
    .addToUi();
}

// ===================================================================================
// Configuração (CONFIG, LOJA, DEPARTAMENTO)
// ===================================================================================
function criarConfiguracao() {
  var ss = SpreadsheetApp.getActive();
  var d = ABC.DEFAULTS;
  var criadas = [];

  if (!ss.getSheetByName(ABAS.CONFIG)) {
    var sh = ss.insertSheet(ABAS.CONFIG, 0);
    var linhas = [
      ['PARÂMETRO', 'VALOR'],
      [CFG.PASTA, ''],
      [CFG.SUBPASTAS, 'SIM'],
      [CFG.EX_SECOES, d.excluirSecoes.join('; ')],
      [CFG.EX_DIVISOES, d.excluirDivisoes.join('; ')],
      [CFG.LISTA_EX_DIVISOES, ''],
      [CFG.LISTA_EX_SECOES, ''],
      [CFG.LISTA_EX_GRUPOS, ''],
      [CFG.LISTA_EX_SUBGRUPOS, ''],
      [CFG.CAT_EX, d.categoria.excluirDivisoes.join('; ')],
      [CFG.CAT_EX_SECOES, ''],
      [CFG.CAT_EX_GRUPOS, ''],
      [CFG.CAT_EX_SUBGRUPOS, ''],
      [CFG.MIN_B, d.categoria.minVendaMesB],
      [CFG.MIN_C, d.categoria.minVendaMesC],
      [CFG.MESES, d.categoria.meses],
      ['', ''],
      [CFG.ULTIMA, ''],
      [CFG.RESUMO, '']
    ];
    sh.getRange(1, 1, linhas.length, 2).setValues(linhas);
    var det = [['CURVA DET', 'FATOR']].concat(d.curvaDet.map(function (x) { return [x[0], x[1]]; }));
    sh.getRange(1, 4, det.length, 2).setValues(det);
    sh.getRange(2, 5, det.length - 1, 1).setNumberFormat('0%');
    var cur = [['CURVA', 'FATOR']].concat(d.curva.map(function (x) { return [x[0], x[1]]; }));
    sh.getRange(1, 7, cur.length, 2).setValues(cur);
    sh.getRange(2, 8, cur.length - 1, 1).setNumberFormat('0%');
    estiloCabecalho_(sh.getRange(1, 1, 1, 2)); estiloCabecalho_(sh.getRange(1, 4, 1, 2)); estiloCabecalho_(sh.getRange(1, 7, 1, 2));
    sh.setColumnWidth(1, 360); sh.setColumnWidth(2, 420);
    sh.getRange(2, 2).setBackground('#fff4cc').setNote('Cole aqui o link da pasta do Google Drive onde ficam as exportações de venda (.xlsx) e o arquivo "482- cadeia de preço.txt".');
    sh.setFrozenRows(1);
    criadas.push(ABAS.CONFIG);
  }

  if (!ss.getSheetByName(ABAS.LOJA)) {
    var sl = ss.insertSheet(ABAS.LOJA);
    var lj = [['EMPRESA', 'CLUSTER', 'NOME EMPRESA']].concat(d.lojas.map(function (l) { return [l.empresa, l.cluster, l.nome]; }));
    sl.getRange(1, 1, lj.length, 3).setValues(lj);
    estiloCabecalho_(sl.getRange(1, 1, 1, 3));
    sl.setFrozenRows(1);
    criadas.push(ABAS.LOJA);
  }

  if (!ss.getSheetByName(ABAS.DEP)) {
    var sd = ss.insertSheet(ABAS.DEP);
    var dp = [['DEPARTAMENTO', 'CURVA B', 'CURVA C']].concat(d.categoria.limites.map(function (l) { return [l.dep, l.b, l.c]; }));
    sd.getRange(1, 1, dp.length, 3).setValues(dp);
    estiloCabecalho_(sd.getRange(1, 1, 1, 3));
    sd.setColumnWidth(1, 300);
    sd.setFrozenRows(1);
    criadas.push(ABAS.DEP);
  }

  var msg = criadas.length
    ? 'Abas criadas: ' + criadas.join(', ') + '. Preencha o link da pasta na aba CONFIG e use Curva ABC › Atualizar curvas.'
    : 'As abas CONFIG, LOJA e DEPARTAMENTO já existem; nada foi alterado.';
  avisar_(msg);
}

function lerConfiguracao_(ss) {
  var sh = ss.getSheetByName(ABAS.CONFIG);
  if (!sh) throw new Error('Aba CONFIG não encontrada. Use Curva ABC › Criar abas de configuração.');
  var vals = sh.getDataRange().getValues();
  var get = function (rotulo) {
    for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim().toUpperCase() === rotulo.toUpperCase()) return vals[i][1];
    return null;
  };
  var lista = function (v) { return String(v == null ? '' : v).split(/[;\n]/).map(function (x) { return x.trim(); }).filter(String); };
  var numero = function (v, padrao) { var n = Number(v); return v === '' || v == null || isNaN(n) ? padrao : n; };
  var tabela = function (col) { // pares (curva, fator) a partir da linha 2
    var out = [];
    for (var i = 1; i < vals.length; i++) {
      var c = vals[i][col], f = vals[i][col + 1];
      if (c === '' || c == null) break;
      out.push([String(c).trim(), Number(f)]);
    }
    return out;
  };
  var d = ABC.DEFAULTS;
  var cfg = {
    pasta: String(get(CFG.PASTA) || '').trim(),
    subpastas: ['NÃO', 'NAO', 'N', 'FALSE', 'FALSO'].indexOf(String(get(CFG.SUBPASTAS) == null ? 'SIM' : get(CFG.SUBPASTAS)).trim().toUpperCase()) < 0,
    excluirSecoes: get(CFG.EX_SECOES) == null ? d.excluirSecoes : lista(get(CFG.EX_SECOES)),
    excluirDivisoes: get(CFG.EX_DIVISOES) == null ? d.excluirDivisoes : lista(get(CFG.EX_DIVISOES)),
    lista: {
      excluirDivisoes: get(CFG.LISTA_EX_DIVISOES) == null ? [] : lista(get(CFG.LISTA_EX_DIVISOES)),
      excluirSecoes: get(CFG.LISTA_EX_SECOES) == null ? [] : lista(get(CFG.LISTA_EX_SECOES)),
      excluirGrupos: get(CFG.LISTA_EX_GRUPOS) == null ? [] : lista(get(CFG.LISTA_EX_GRUPOS)),
      excluirSubgrupos: get(CFG.LISTA_EX_SUBGRUPOS) == null ? [] : lista(get(CFG.LISTA_EX_SUBGRUPOS))
    },
    curvaDet: tabela(3),
    curva: tabela(6),
    categoria: {
      excluirDivisoes: get(CFG.CAT_EX) == null ? d.categoria.excluirDivisoes : lista(get(CFG.CAT_EX)),
      excluirSecoes: get(CFG.CAT_EX_SECOES) == null ? [] : lista(get(CFG.CAT_EX_SECOES)),
      excluirGrupos: get(CFG.CAT_EX_GRUPOS) == null ? [] : lista(get(CFG.CAT_EX_GRUPOS)),
      excluirSubgrupos: get(CFG.CAT_EX_SUBGRUPOS) == null ? [] : lista(get(CFG.CAT_EX_SUBGRUPOS)),
      minVendaMesB: numero(get(CFG.MIN_B), d.categoria.minVendaMesB),
      minVendaMesC: numero(get(CFG.MIN_C), d.categoria.minVendaMesC),
      meses: numero(get(CFG.MESES), d.categoria.meses),
      limites: []
    },
    lojas: []
  };
  if (!cfg.curvaDet.length) cfg.curvaDet = d.curvaDet;
  if (!cfg.curva.length) cfg.curva = d.curva;
  validarFaixas_(cfg.curvaDet, 'CURVA DET'); validarFaixas_(cfg.curva, 'CURVA');

  var sl = ss.getSheetByName(ABAS.LOJA);
  if (!sl) throw new Error('Aba LOJA não encontrada. Use Curva ABC › Criar abas de configuração.');
  var lv = sl.getDataRange().getValues();
  var h = lv[0].map(function (x) { return String(x).trim().toUpperCase(); });
  var iE = h.indexOf('EMPRESA'), iC = h.indexOf('CLUSTER'), iN = h.indexOf('NOME EMPRESA');
  if (iE < 0 || iC < 0) throw new Error('A aba LOJA precisa das colunas EMPRESA e CLUSTER na linha 1.');
  for (var i = 1; i < lv.length; i++) {
    if (lv[i][iE] === '' || lv[i][iC] === '') continue;
    cfg.lojas.push({ empresa: Number(lv[i][iE]), cluster: String(lv[i][iC]).trim(), nome: iN >= 0 ? lv[i][iN] : '' });
  }

  var sd = ss.getSheetByName(ABAS.DEP);
  if (sd) {
    var dv = sd.getDataRange().getValues();
    for (var j = 1; j < dv.length; j++) {
      if (dv[j][0] === '') continue;
      cfg.categoria.limites.push({ dep: String(dv[j][0]).trim(), b: Number(dv[j][1]), c: Number(dv[j][2]) });
    }
  } else cfg.categoria.limites = d.categoria.limites;
  return cfg;
}

function validarFaixas_(t, nome) {
  for (var i = 0; i < t.length; i++) {
    if (isNaN(t[i][1])) throw new Error('Fator inválido na tabela ' + nome + ' da aba CONFIG (curva ' + t[i][0] + ').');
    if (i && t[i][1] < t[i - 1][1]) throw new Error('Os fatores da tabela ' + nome + ' precisam estar em ordem crescente.');
  }
}

// ===================================================================================
// Execução principal
// ===================================================================================
function atualizarCurvas() {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) { avisar_('Já existe uma atualização em andamento. Aguarde ela terminar.'); return; }
  var ss = SpreadsheetApp.getActive();
  var t0 = Date.now(), tempos = [];
  var marca = function (etapa) { tempos.push(etapa + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's'); };
  try {
    var cfg = lerConfiguracao_(ss);
    if (!cfg.pasta) throw new Error('Informe o link da pasta do Google Drive na aba CONFIG.');
    var pasta = DriveApp.getFolderById(extrairId_(cfg.pasta));

    ss.toast('Procurando arquivos na pasta "' + pasta.getName() + '"…', 'Curva ABC', -1);
    var arquivos = listarArquivos_(pasta, cfg.subpastas);
    arquivos.sort(function (a, b) { var x = a.getName(), y = b.getName(); return x < y ? -1 : x > y ? 1 : 0; });

    var cadeia = null, nomeCadeia = '', tabelas = [], ignorados = [];
    arquivos.forEach(function (f) {
      var nome = f.getName(), mime = f.getMimeType();
      if (/\.txt$/i.test(nome) || mime === 'text/plain') {
        var texto = f.getBlob().getDataAsString('windows-1252');
        if (/idcadeiapreco/.test(texto.slice(0, 500))) {
          if (cadeia) throw new Error('Há mais de um arquivo de cadeia de preço na pasta: "' + nomeCadeia + '" e "' + nome + '". Deixe só um.');
          cadeia = ABC.parseCadeia(texto); nomeCadeia = nome;
        } else ignorados.push(nome);
      }
    });
    if (!cadeia) throw new Error('Não encontrei o arquivo de cadeia de preço (.txt com a coluna idcadeiapreco) na pasta.');
    marca('cadeia');

    arquivos.forEach(function (f) {
      var nome = f.getName(), mime = f.getMimeType();
      if (mime === MIME_XLSX || /\.xlsx$/i.test(nome)) {
        ss.toast('Lendo "' + nome + '"…', 'Curva ABC', -1);
        tabelas.push({ fileName: nome, rows: lerVendasXlsx_(f) });
      } else if (mime === MIME_GSHEET) {
        ss.toast('Lendo "' + nome + '"…', 'Curva ABC', -1);
        var r = lerVendasPlanilha_(SpreadsheetApp.openById(f.getId()));
        if (r) tabelas.push({ fileName: nome, rows: r }); else ignorados.push(nome);
      } else if (!(/\.txt$/i.test(nome) || mime === 'text/plain')) ignorados.push(nome);
    });
    if (!tabelas.length) throw new Error('Não encontrei nenhuma planilha de venda (.xlsx) na pasta.');
    marca('leitura');

    ss.toast('Calculando as curvas…', 'Curva ABC', -1);
    var res = ABC.run(tabelas, cadeia, cfg);
    marca('cálculo');

    ss.toast('Gravando os resultados…', 'Curva ABC', -1);
    gravarResultados_(ss, res);
    marca('gravação');

    var lidas = tabelas.reduce(function (s, t) { return s + t.rows.length; }, 0);
    var semCluster = [];
    res.semCluster.forEach(function (n, emp) { semCluster.push(emp + ' (' + n + ' linhas)'); });
    var fica = res.categoria.resumo.reduce(function (s, x) { return s + x.fica; }, 0);
    var resumo = [
      tabelas.length + ' planilha(s) de venda, ' + lidas + ' linhas lidas; cadeia: ' + nomeCadeia,
      'Lista: ' + res.lista.rows.length + ' itens, venda total ' + res.lista.total.toFixed(2),
      res.clusters.map(function (c) { return c.name + ': ' + c.rows.length; }).join(' · '),
      'Categoria: ' + fica + ' FICA de ' + res.categoria.rows.length,
      semCluster.length ? 'Lojas sem cluster (só entram na lista): ' + semCluster.join(', ') : '',
      ignorados.length ? 'Arquivos ignorados: ' + ignorados.join(', ') : '',
      'Tempos: ' + tempos.join(' · ')
    ].filter(String).join('\n');
    escreverConfig_(ss, CFG.ULTIMA, new Date());
    escreverConfig_(ss, CFG.RESUMO, resumo);
    ss.toast('Curvas atualizadas em ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s.', 'Curva ABC', 8);
  } catch (e) {
    ss.toast('', 'Curva ABC', 1);
    avisar_('Erro ao atualizar: ' + (e && e.message ? e.message : e));
    throw e;
  } finally {
    lock.releaseLock();
  }
}

// ===================================================================================
// Leitura do Drive
// ===================================================================================
function extrairId_(texto) {
  var m = String(texto).match(/[-\w]{25,}/);
  if (!m) throw new Error('Não reconheci o link/ID da pasta na aba CONFIG: ' + texto);
  return m[0];
}

// Folder.Files do Power Query inclui as subpastas
function listarArquivos_(pasta, subpastas) {
  var out = [];
  var it = pasta.getFiles();
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) out.push(f); }
  if (subpastas) {
    var sub = pasta.getFolders();
    while (sub.hasNext()) out = out.concat(listarArquivos_(sub.next(), true));
  }
  return out;
}

// Converte o .xlsx numa planilha Google temporária, lê os dados e apaga a cópia
function lerVendasXlsx_(arquivo) {
  var id = null;
  try {
    var blob = arquivo.getBlob();
    if (Drive.Files.create) { // Drive API v3
      id = Drive.Files.create({ name: '[temp curva abc] ' + arquivo.getName(), mimeType: MIME_GSHEET }, blob, { supportsAllDrives: true }).id;
    } else { // Drive API v2
      id = Drive.Files.insert({ title: '[temp curva abc] ' + arquivo.getName(), mimeType: MIME_GSHEET }, blob, { convert: true, supportsAllDrives: true }).id;
    }
    var rows = lerVendasPlanilha_(SpreadsheetApp.openById(id));
    if (!rows) throw new Error('Não encontrei as colunas Empresa / Cód. Produto / Venda Líquida em "' + arquivo.getName() + '".');
    return rows;
  } finally {
    if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* ignora */ } }
  }
}

// Procura a linha de cabeçalho da Table1 (Empresa, Divisão, ..., Venda Líquida, Quantidade Total)
function lerVendasPlanilha_(planilha) {
  var sheets = planilha.getSheets();
  for (var s = 0; s < sheets.length; s++) {
    var vals = sheets[s].getDataRange().getValues();
    var lim = Math.min(vals.length, 30);
    for (var r = 0; r < lim; r++) {
      var h = vals[r].map(function (x) { return String(x).trim(); });
      if (h.indexOf('Empresa') < 0 || h.indexOf('Cód. Produto') < 0 || h.indexOf('Venda Líquida') < 0) continue;
      var idx = ABC.SALES_COLS.map(function (c) { return h.indexOf(c); });
      var out = [];
      for (var i = r + 1; i < vals.length; i++) {
        var row = vals[i], vazio = true, o = {};
        for (var k = 0; k < idx.length; k++) {
          var v = idx[k] < 0 ? null : row[idx[k]];
          if (v === '' || v === undefined) v = null;
          if (v !== null) vazio = false;
          o[ABC.SALES_COLS[k]] = v;
        }
        if (!vazio) out.push(o);
      }
      return out;
    }
  }
  return null;
}

// ===================================================================================
// Gravação dos resultados (mesmo layout das planilhas Excel)
// ===================================================================================
var COLS_LISTA = [
  ['Divisão', 'Divisao'], ['Seção', 'Secao'], ['Grupo', 'Grupo'], ['Subgrupo', 'Subgrupo'], ['Cód. Produto', 'CodProduto', 'int'],
  ['Cód Ajustado', 'CodAjustado', 'int'], ['Descrição Produto', 'Descricao'], ['Venda Liquida', 'Venda', 'money'], ['Quantidade', 'Qtd', 'num'],
  ['VENDA ACUM', 'VendaAcum', 'money'], ['CURVA DET', 'CurvaDet'], ['CURVA', 'Curva']
];
var COLS_CLUSTER = [['CLUSTER', 'CLUSTER']].concat(COLS_LISTA);
var COLS_CAT = [
  ['CHAVE', 'CHAVE', 'int'], ['CHAVE2', 'CHAVE2'], ['NIVEL 01', 'N1'], ['NIVEL 02', 'N2'], ['NIVEL 03', 'N3'], ['NIVEL 04', 'N4'], ['NIVEL 05', 'N5'],
  ['COMPRADOR', 'COMPRADOR'], ['CÓD ITEM', 'CodItem', 'int'], ['COD FAM', 'CodFam', 'int'], ['DESC FAMILIA', 'Desc'], ['VENDA', 'Venda', 'money'],
  ['VENDA ACUM', 'VendaAcum', 'money'], ['CURVA DET', 'CurvaDet'], ['CURVA', 'Curva'], ['PART % CATEG', 'Part', 'pct'], ['PART % CATEG ACUM', 'PartAcum', 'pct'],
  ['CURVA CATEG', 'CurvaCat'], ['PART POR CURVA', 'PartCurva', 'pct'], ['PART POR CURVA ACUMUL', 'PartCurvaAcum', 'pct'], ['CURVA GRUPO DETAL', 'CurvaGrupoDet'],
  ['CONTAR', 'Contar', 'int'], ['CRITERIO', 'Criterio']
];
var FORMATOS = { money: '"R$" #,##0.00', pct: '0.00%', num: '#,##0.000', int: '0' };

function gravarResultados_(ss, res) {
  gravarAba_(ss, ABAS.LISTA, 4, COLS_LISTA, res.lista.rows, blocosCurva_(res.lista, COLS_LISTA.length + 2));
  var c = res.categoria;
  var blocoCat = {
    linha: 4, coluna: COLS_CAT.length + 1,
    dados: [['CURVAS >', 'B', 'C'], ['VLR MIN VENDA MÊS', c.minB / c.meses, c.minC / c.meses], ['VLR MIN VD ACUM ' + c.meses + ' MESES', c.minB, c.minC], ['', '', ''],
      ['CURVA', 'FICA', 'SAI']].concat(c.resumo.map(function (x) { return [x.curva, x.fica, x.sai]; }))
      .concat([['TOTAL', c.resumo.reduce(function (s, x) { return s + x.fica; }, 0), c.resumo.reduce(function (s, x) { return s + x.sai; }, 0)]]),
    formatos: [[1, 1, 2, 2, FORMATOS.money]]
  };
  gravarAba_(ss, ABAS.CAT, 1, COLS_CAT, c.rows, [blocoCat]);
  res.clusters.forEach(function (cl) {
    gravarAba_(ss, cl.name, 4, COLS_CLUSTER, cl.rows, blocosCurva_(cl, COLS_CLUSTER.length + 2));
  });
}

// Blocos de parâmetros à direita: VENDA / CURVA / FATOR / ACUM. ATÉ / QTD POR CURVA (det. e simples)
function blocosCurva_(r, coluna) {
  var monta = function (resumo) {
    return [['VENDA', r.total, '', ''], ['CURVA', 'FATOR', 'ACUM. ATÉ', 'QTD POR CURVA']]
      .concat(resumo.map(function (x) { return [x.curva, x.fator, x.ate, x.qtd]; }))
      .concat([['', '', 'TOTAL', resumo.reduce(function (s, x) { return s + x.qtd; }, 0)]]);
  };
  var fmt = function (n) { return [[0, 1, 0, 1, FORMATOS.money], [2, 1, n + 1, 1, '0%'], [2, 2, n + 1, 2, FORMATOS.money]]; };
  return [
    { linha: 5, coluna: coluna, dados: monta(r.resumoDet), formatos: fmt(r.resumoDet.length), cab: 1 },
    { linha: 5, coluna: coluna + 5, dados: monta(r.resumo), formatos: fmt(r.resumo.length), cab: 1 }
  ];
}

function gravarAba_(ss, nome, linhaCab, cols, rows, blocos) {
  var sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
  var filtro = sh.getFilter(); if (filtro) filtro.remove();
  sh.clear();
  var nCols = cols.length, n = rows.length;
  var maxCol = nCols;
  (blocos || []).forEach(function (b) { maxCol = Math.max(maxCol, b.coluna + b.dados[0].length - 1); });
  var maxRow = Math.max(linhaCab + n, 2);
  (blocos || []).forEach(function (b) { maxRow = Math.max(maxRow, b.linha + b.dados.length - 1); });
  if (sh.getMaxRows() < maxRow) sh.insertRowsAfter(sh.getMaxRows(), maxRow - sh.getMaxRows());
  if (sh.getMaxColumns() < maxCol) sh.insertColumnsAfter(sh.getMaxColumns(), maxCol - sh.getMaxColumns());

  sh.getRange(linhaCab, 1, 1, nCols).setValues([cols.map(function (c) { return c[0]; })]);
  estiloCabecalho_(sh.getRange(linhaCab, 1, 1, nCols));

  var LOTE = 10000;
  for (var i = 0; i < n; i += LOTE) {
    var parte = rows.slice(i, i + LOTE).map(function (r) {
      return cols.map(function (c) { var v = r[c[1]]; if (v === null || v === undefined) return ''; if (v && v.err) return v.err; return v; });
    });
    sh.getRange(linhaCab + 1 + i, 1, parte.length, nCols).setValues(parte);
  }
  if (n) cols.forEach(function (c, j) { if (c[2]) sh.getRange(linhaCab + 1, j + 1, n, 1).setNumberFormat(FORMATOS[c[2]]); });

  (blocos || []).forEach(function (b) {
    sh.getRange(b.linha, b.coluna, b.dados.length, b.dados[0].length).setValues(b.dados);
    (b.formatos || []).forEach(function (f) { sh.getRange(b.linha + f[0], b.coluna + f[1], f[2] - f[0] + 1, f[3] - f[1] + 1).setNumberFormat(f[4]); });
    if (b.cab) estiloCabecalho_(sh.getRange(b.linha + b.cab, b.coluna, 1, b.dados[0].length));
  });

  sh.setFrozenRows(linhaCab);
  if (n) sh.getRange(linhaCab, 1, n + 1, nCols).createFilter();
}

// ===================================================================================
// Utilitários
// ===================================================================================
function estiloCabecalho_(range) {
  range.setFontWeight('bold').setBackground('#1f4e78').setFontColor('#ffffff');
}

function escreverConfig_(ss, rotulo, valor) {
  var sh = ss.getSheetByName(ABAS.CONFIG); if (!sh) return;
  var vals = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toUpperCase() === rotulo.toUpperCase()) { sh.getRange(i + 1, 2).setValue(valor); return; }
  }
  sh.getRange(sh.getLastRow() + 1, 1, 1, 2).setValues([[rotulo, valor]]);
}

function avisar_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); } // em gatilhos não há interface
}
