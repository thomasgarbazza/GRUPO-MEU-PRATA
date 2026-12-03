/**
 * ==========================================================================
 * DASHBOARD FINANCEIRO - PRAZO DE PAGAMENTO
 * Back-end (Google Apps Script)
 * ==========================================================================
 */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Page')
      .setTitle('Prazo de Pagamento - Grupo Meu Prata')
      .setFaviconUrl('https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

const CONFIG_MENSAL = {
  colInicio: 4,         // Coluna E
  colFim: 15,           // Coluna P
  colMediaAno: 16,
  colValor: 18,
  temNumeroSemana: false
};

const CONFIG_SEMANAL = {
  colInicio: 4,         // Coluna E
  colFim: 58,           // Coluna BG
  colMediaAno: 59,
  colValor: 61,
  temNumeroSemana: true
};

// Base título a título (aba "Contas a Pagar"), usada para separar por rede.
// Números de coluna começam em 1 (A = 1).
const CONFIG_BASE = {
  aba: 'Contas a Pagar',
  primeiraLinha: 4,     // linha 2 = cabeçalho, linha 3 = linha auxiliar, dados a partir da 4
  colLoja: 11,          // K  - IDEMPRESA
  colCodForn: 12,       // L  - IDCLIFOR
  colValor: 19,         // S  - VALTITULO
  colNome: 28,          // AB - NOME
  colFantasia: 51,      // AY - NOMEFANTASIA
  colValorXPrazo: 53,   // BA - BOLETO x PRAZO
  colMes: 54,           // BB - mês
  colSemana: 55         // BC - semana
};

// Os dados prontos ficam guardados no servidor para o dashboard abrir rápido.
const CONFIG_CACHE = {
  chave: 'dash_v2',
  validadeMinutos: 5,           // sem a atualização automática: recalcula quando passar disso
  validadeComGatilhoMinutos: 25,// com a atualização automática ligada (ela roda a cada 10 min)
  minimoEntreForcadosSeg: 30    // botão ↻ Atualizar: não recalcula mais de 1 vez a cada 30 s
};

// Lojas de cada rede
function redeDaLoja_(loja) {
  const n = parseInt(loja, 10);
  if (n >= 1 && n <= 25) return 'MEU PRATA';
  if (n === 101 || n === 102) return 'REDEFRUTI';
  return null;
}

/* ==========================================================================
 * ENTRADA DO SITE
 * Devolve { assinatura, geradoEm, json } ou, se o navegador já tem a mesma
 * versão dos dados, só { assinatura, geradoEm, semMudanca: true }.
 * ========================================================================== */
function getDashboardData(assinaturaCliente, forcar) {
  let meta = lerMeta_();
  const idadeSeg = meta ? (Date.now() - meta.geradoEm) / 1000 : Infinity;

  let pacote = null;
  if (!meta || vencido_(meta) || (forcar && idadeSeg > CONFIG_CACHE.minimoEntreForcadosSeg)) {
    pacote = reconstruir_(!!forcar);
    meta = pacote;
  }

  if (assinaturaCliente && assinaturaCliente === meta.assinatura) {
    return { assinatura: meta.assinatura, geradoEm: meta.geradoEm, semMudanca: true };
  }
  if (!pacote) pacote = lerPacote_(meta) || reconstruir_(true);
  return { assinatura: pacote.assinatura, geradoEm: pacote.geradoEm, json: pacote.json };
}

/* ==========================================================================
 * ATUALIZAÇÃO AUTOMÁTICA (opcional, recomendada)
 * Rode "ativarAtualizacaoAutomatica" UMA vez pelo editor: a cada 10 minutos o
 * servidor deixa os dados prontos, e ninguém mais espera o cálculo ao abrir.
 * ========================================================================== */
function ativarAtualizacaoAutomatica() {
  desativarAtualizacaoAutomatica();
  ScriptApp.newTrigger('atualizarCacheDashboard').timeBased().everyMinutes(10).create();
  PropertiesService.getScriptProperties().setProperty('ATUALIZACAO_AUTOMATICA', '1');
  atualizarCacheDashboard();
}

function desativarAtualizacaoAutomatica() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'atualizarCacheDashboard') ScriptApp.deleteTrigger(t);
  });
  PropertiesService.getScriptProperties().deleteProperty('ATUALIZACAO_AUTOMATICA');
}

/** Chamada pelo gatilho; também pode ser rodada pelo editor para recalcular na hora. */
function atualizarCacheDashboard() {
  reconstruir_(true);
}

function vencido_(meta) {
  const comGatilho = PropertiesService.getScriptProperties().getProperty('ATUALIZACAO_AUTOMATICA') === '1';
  const limiteMin = comGatilho ? CONFIG_CACHE.validadeComGatilhoMinutos : CONFIG_CACHE.validadeMinutos;
  return Date.now() - meta.geradoEm > limiteMin * 60 * 1000;
}

/** Lê a planilha, monta tudo e guarda. Só uma execução por vez faz o cálculo. */
function reconstruir_(forcar) {
  const trava = LockService.getScriptLock();
  let travou = false;
  try { travou = trava.tryLock(40000); } catch (e) {}
  try {
    if (!forcar) {
      // outra execução pode ter acabado de calcular enquanto esta esperava
      const meta = lerMeta_();
      if (meta && !vencido_(meta)) {
        const pronto = lerPacote_(meta);
        if (pronto) return pronto;
      }
    }
    const json = JSON.stringify(montarDados_());
    const pacote = { assinatura: md5_(json), geradoEm: Date.now(), json: json };
    gravarPacote_(pacote);
    return pacote;
  } finally {
    if (travou) trava.releaseLock();
  }
}

function montarDados_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const sheetMensal = ss.getSheetByName("DASHBOARD") || ss.getSheets()[0];
  const sheetSemanal = ss.getSheetByName("DASHBOARD SEMANA") || ss.getSheets()[1];
  const sheetFornecedores = ss.getSheetByName("FORNECEDORES") || ss.getSheetByName("01. PRAZO DE PAGAMENTO - GERAL");

  const geral = {
    mensal: extrairDadosConsolidados_(sheetMensal, CONFIG_MENSAL),
    semanal: extrairDadosConsolidados_(sheetSemanal, CONFIG_SEMANAL),
    fornecedoresAba: extrairAbaFornecedores_(sheetFornecedores)
  };

  // Mesmos dados, separados por rede. Se der erro aqui, o dashboard geral continua funcionando.
  let redes = {}, redesErro = '';
  try {
    redes = calcularRedes_(ss, geral);
  } catch (e) {
    redesErro = String(e && e.message ? e.message : e);
  }

  // formato enxuto para trafegar mais rápido (o site desmonta de volta)
  const resposta = {
    mensal: geral.mensal,
    semanal: geral.semanal,
    fornecedoresAba: compactarFornecedores_(geral.fornecedoresAba),
    redes: {}
  };
  Object.keys(redes).forEach(r => {
    resposta.redes[r] = { mensal: redes[r].mensal, semanal: redes[r].semanal, fornecedoresAba: compactarFornecedores_(redes[r].fornecedoresAba) };
  });
  if (redesErro) resposta.redesErro = redesErro;
  return resposta;
}

// cada fornecedor vira uma linha: [código, nome, nº do comprador, prazo negociado, total, [valores], [prazos]]
function compactarFornecedores_(fa) {
  const nomes = [], posicao = {};
  const lista = fa.fornecedores.map(f => {
    if (posicao[f.comprador] === undefined) { posicao[f.comprador] = nomes.length; nomes.push(f.comprador); }
    return [f.codigo, f.fornecedor, posicao[f.comprador], f.prazoNegociado, f.totalValor,
            f.dadosMensais.map(d => d.valor), f.dadosMensais.map(d => d.prazo)];
  });
  return { meses: fa.meses, compradores: fa.compradores, nomes: nomes, lista: lista };
}

function arred_(x, casas) { const m = Math.pow(10, casas); return Math.round(x * m) / m; }

function extrairDadosConsolidados_(sheet, cfg) {
  if (!sheet) return { periodos: [] };
  // só o cabeçalho (6 primeiras linhas): o resto da aba não é usado aqui
  const colunas = Math.min(sheet.getLastColumn(), cfg.colFim + 1);
  const linhas = Math.min(sheet.getLastRow(), 6);
  if (colunas < 1 || linhas < 1) return { periodos: [] };
  const dados = sheet.getRange(1, 1, linhas, colunas).getValues();

  const linhaResultado = dados[1] || [];
  const linhaQuantidade = dados[2] || [];
  const linhaValor = dados[3] || [];
  const linhaPeriodo = dados[4] || [];
  const linhaSemana = cfg.temNumeroSemana ? (dados[5] || []) : [];

  const periodos = extrairPeriodos_(cfg, linhaResultado, linhaQuantidade, linhaValor, linhaPeriodo, linhaSemana)
    .filter(p => p.quantidade > 0 || p.resultado > 0 || p.valor > 0);   // meses/semanas que ainda não aconteceram ficam de fora

  return { periodos: periodos };
}

function extrairPeriodos_(cfg, linhaResultado, linhaQuantidade, linhaValor, linhaPeriodo, linhaSemana) {
  const periodos = [];

  for (let c = cfg.colInicio; c <= cfg.colFim; c++) {
    const rotuloPeriodo = String(linhaPeriodo[c] || "").trim();
    if (rotuloPeriodo === "") continue;

    let rotuloEixo = rotuloPeriodo;
    let semana = 0;
    if (cfg.temNumeroSemana) {
      const numSemana = String(linhaSemana[c] || "").trim();
      rotuloEixo = numSemana ? `Sem ${numSemana} (${rotuloPeriodo})` : rotuloPeriodo;
      // número da semana: o da planilha; se não houver, a posição da coluna (E = semana 1)
      semana = parseInt(numSemana, 10) || (c - cfg.colInicio + 1);
    }

    let mes = "";
    const matchMes = rotuloPeriodo.match(/\/(\d{2})/);
    if (matchMes) {
      const numMes = matchMes[1];
      const mesesNome = {
        "01": "Janeiro", "02": "Fevereiro", "03": "Março", "04": "Abril",
        "05": "Maio", "06": "Junho", "07": "Julho", "08": "Agosto",
        "09": "Setembro", "10": "Outubro", "11": "Novembro", "12": "Dezembro"
      };
      mes = mesesNome[numMes] || numMes;
    } else {
      mes = rotuloPeriodo;
    }

    periodos.push({
      rotulo: rotuloEixo,
      periodo: rotuloPeriodo,
      semana: semana,
      resultado: arred_(parseFloat(linhaResultado[c]) || 0, 2),
      quantidade: parseFloat(linhaQuantidade[c]) || 0,
      valor: arred_(parseFloat(linhaValor[c]) || 0, 2),
      mes: mes
    });
  }

  return periodos;
}

function extrairAbaFornecedores_(sheet) {
  if (!sheet) return { meses: [], fornecedores: [], compradores: [] };
  const dados = sheet.getDataRange().getValues();

  const linhaMeses = dados[4] || [];
  const meses = [];

  for (let c = 4; c < linhaMeses.length; c += 2) {
    const nomeMes = String(linhaMeses[c] || "").trim();
    const nomeLower = nomeMes.toLowerCase();

    if (
      nomeMes !== "" &&
      !nomeLower.includes("média") &&
      !nomeLower.includes("media") &&
      !nomeLower.includes("total") &&
      !nomeLower.includes("acumulado")
    ) {
      meses.push({
        nome: nomeMes,
        colValor: c,
        colPrazo: c + 1
      });
    }
  }

  let fornecedores = [];
  const compradoresSet = new Set();
  const mesComCompra = meses.map(() => false);

  for (let i = 6; i < dados.length; i++) {
    const codigo = String(dados[i][0] || "").trim();
    const fornecedor = String(dados[i][1] || "").trim();
    const comprador = String(dados[i][2] || "").trim();
    const prazoNegociado = parseFloat(dados[i][3]) || 0;

    if (!codigo && !fornecedor && !comprador) continue;

    let totalValorComprado = 0;
    const dadosMensais = meses.map((m, k) => {
      const val = parseFloat(dados[i][m.colValor]) || 0;
      const prazo = parseFloat(dados[i][m.colPrazo]) || 0;
      totalValorComprado += val;
      if (val > 0) mesComCompra[k] = true;
      return { valor: arred_(val, 2), prazo: arred_(prazo, 2) };
    });

    // fornecedor sem nenhuma compra no ano não entra (deixa o dashboard mais leve)
    if (totalValorComprado <= 0) continue;

    if (comprador && comprador !== 'N/A') {
      compradoresSet.add(comprador);
    }

    fornecedores.push({
      codigo: codigo || 'N/A',
      fornecedor: fornecedor || 'N/A',
      comprador: comprador || 'N/A',
      prazoNegociado: prazoNegociado,
      totalValor: arred_(totalValorComprado, 2),
      dadosMensais: dadosMensais
    });
  }

  // meses sem nenhuma compra (os que ainda não aconteceram) também ficam de fora
  fornecedores.forEach(f => { f.dadosMensais = f.dadosMensais.filter((_, k) => mesComCompra[k]); });
  fornecedores.sort((a, b) => b.totalValor - a.totalValor);

  return {
    meses: meses.filter((_, k) => mesComCompra[k]).map(m => m.nome),
    fornecedores: fornecedores,
    compradores: Array.from(compradoresSet).sort()
  };
}

/* ==========================================================================
 * SEPARAÇÃO POR REDE (Meu Prata = lojas 1 a 25 · Redefruti = lojas 101 e 102)
 * Lê a aba "Contas a Pagar" e monta, para cada rede, os mesmos três blocos
 * do dashboard geral (mensal, semanal e fornecedores).
 * Prazo médio = soma de (BOLETO x PRAZO) ÷ soma de (VALTITULO).
 * ========================================================================== */
function calcularRedes_(ss, geral) {
  const sheet = ss.getSheetByName(CONFIG_BASE.aba);
  if (!sheet) throw new Error('Aba "' + CONFIG_BASE.aba + '" não encontrada.');

  const cfg = CONFIG_BASE;
  const n = sheet.getLastRow() - cfg.primeiraLinha + 1;
  if (n <= 0) return {};

  // lê só as colunas necessárias (a aba tem mais de 100 mil linhas)
  const coluna = (col, largura) => sheet.getRange(cfg.primeiraLinha, col, n, largura || 1).getValues();
  const lojaForn = coluna(cfg.colLoja, 2);            // K, L
  const valores = coluna(cfg.colValor);               // S
  const nomes = coluna(cfg.colNome);                  // AB
  const fantasias = coluna(cfg.colFantasia);          // AY
  const extras = coluna(cfg.colValorXPrazo, 3);       // BA, BB, BC

  // posição de cada mês / semana nos blocos do dashboard geral
  const perMensal = geral.mensal.periodos;
  const perSemanal = geral.semanal.periodos;
  const mesesForn = geral.fornecedoresAba.meses;
  const idxMensal = {}, idxSemanal = {}, idxMesForn = {};
  perMensal.forEach((p, i) => { idxMensal[chaveTexto_(p.periodo)] = i; });
  perSemanal.forEach((p, i) => { idxSemanal[p.semana] = i; });
  mesesForn.forEach((m, i) => { idxMesForn[chaveTexto_(m)] = i; });

  // comprador e nome de cada fornecedor (da aba FORNECEDORES)
  const porCodigo = {}, porNome = {};
  geral.fornecedoresAba.fornecedores.forEach(f => {
    porCodigo[String(f.codigo)] = f;
    porNome[chaveTexto_(f.fornecedor)] = f;
  });

  const acum = {};
  const novaRede = () => ({
    mensal: perMensal.map(() => [0, 0, 0]),      // [valor, valor x prazo, notas]
    semanal: perSemanal.map(() => [0, 0, 0]),
    forn: {}
  });
  const chaveMes = {};   // "JANEIRO" aparece 100 mil vezes: normaliza uma vez só

  for (let i = 0; i < n; i++) {
    const rede = redeDaLoja_(lojaForn[i][0]);
    if (!rede) continue;
    const valor = numero_(valores[i][0]);
    if (!valor) continue;
    const valorPrazo = numero_(extras[i][0]);
    const r = acum[rede] || (acum[rede] = novaRede());

    const mesBruto = extras[i][1];
    const mes = chaveMes[mesBruto] !== undefined ? chaveMes[mesBruto] : (chaveMes[mesBruto] = chaveTexto_(mesBruto));

    const im = idxMensal[mes];
    if (im !== undefined) { const a = r.mensal[im]; a[0] += valor; a[1] += valorPrazo; a[2]++; }

    const is = idxSemanal[parseInt(extras[i][2], 10)];
    if (is !== undefined) { const a = r.semanal[is]; a[0] += valor; a[1] += valorPrazo; a[2]++; }

    const imf = idxMesForn[mes];
    if (imf !== undefined) {
      const cod = String(lojaForn[i][1]).trim();
      const f = r.forn[cod] || (r.forn[cod] = {
        nome: String(nomes[i][0] || '').trim(), fantasia: String(fantasias[i][0] || '').trim(),
        v: mesesForn.map(() => 0), vp: mesesForn.map(() => 0)
      });
      f.v[imf] += valor; f.vp[imf] += valorPrazo;
    }
  }

  const montarPeriodos = (lista, somas) => lista.map((p, i) => ({
    rotulo: p.rotulo, periodo: p.periodo, mes: p.mes, semana: p.semana,
    resultado: somas[i][0] > 0 ? arred_(somas[i][1] / somas[i][0], 2) : 0,
    quantidade: somas[i][2],
    valor: arred_(somas[i][0], 2)
  })).filter(p => p.valor > 0);

  const redes = {};
  Object.keys(acum).sort().forEach(rede => {
    const r = acum[rede];
    const compradores = new Set();
    const fornecedores = Object.keys(r.forn).map(cod => {
      const f = r.forn[cod];
      const cadastro = porCodigo[cod] || porNome[chaveTexto_(f.fantasia)] || porNome[chaveTexto_(f.nome)] || null;
      const comprador = cadastro ? cadastro.comprador : 'N/A';
      if (comprador && comprador !== 'N/A') compradores.add(comprador);
      let total = 0;
      const dadosMensais = f.v.map((v, i) => { total += v; return { valor: arred_(v, 2), prazo: v > 0 ? arred_(f.vp[i] / v, 2) : 0 }; });
      return {
        codigo: cod || 'N/A',
        fornecedor: (cadastro && cadastro.fornecedor) || f.fantasia || f.nome || 'N/A',
        comprador: comprador || 'N/A',
        prazoNegociado: cadastro ? cadastro.prazoNegociado : 0,
        totalValor: arred_(total, 2),
        dadosMensais: dadosMensais
      };
    }).sort((a, b) => b.totalValor - a.totalValor);

    redes[rede] = {
      mensal: { periodos: montarPeriodos(perMensal, r.mensal) },
      semanal: { periodos: montarPeriodos(perSemanal, r.semanal) },
      fornecedoresAba: { meses: mesesForn, fornecedores: fornecedores, compradores: Array.from(compradores).sort() }
    };
  });
  return redes;
}

// "Março " -> "MARCO" (compara textos sem acento, espaço ou maiúscula/minúscula)
function chaveTexto_(t) {
  return String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

// aceita número ou texto no formato "1.487,09"
function numero_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const s = String(v == null ? '' : v).replace(/[^\d,.\-]/g, '');
  if (!s) return 0;
  const n = parseFloat(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s);
  return isFinite(n) ? n : 0;
}

function md5_(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, texto, Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

/* ---------- dados prontos guardados no servidor (compactados e em pedaços) ----------
 * Cada chave do cache aceita até 100 KB; o "meta" é pequeno e diz qual é a versão atual. */
function gravarPacote_(pacote) {
  try {
    const zip = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(pacote.json, 'application/json', 'd.json')).getBytes());
    const TAM = 90000, mapa = {};
    let partes = 0;
    for (let i = 0; i < zip.length; i += TAM) mapa[CONFIG_CACHE.chave + '_' + (partes++)] = zip.substr(i, TAM);
    mapa[CONFIG_CACHE.chave + '_meta'] = JSON.stringify({ assinatura: pacote.assinatura, geradoEm: pacote.geradoEm, partes: partes });
    CacheService.getScriptCache().putAll(mapa, 21600);
  } catch (e) { /* sem cache: só recalcula na próxima vez */ }
}

function lerMeta_() {
  try {
    const m = JSON.parse(CacheService.getScriptCache().get(CONFIG_CACHE.chave + '_meta') || 'null');
    return m && m.assinatura && m.partes ? m : null;
  } catch (e) { return null; }
}

function lerPacote_(meta) {
  try {
    const chaves = [];
    for (let i = 0; i < meta.partes; i++) chaves.push(CONFIG_CACHE.chave + '_' + i);
    const mapa = CacheService.getScriptCache().getAll(chaves);
    let zip = '';
    for (let i = 0; i < chaves.length; i++) {
      if (mapa[chaves[i]] == null) return null;
      zip += mapa[chaves[i]];
    }
    const json = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(zip), 'application/x-gzip')).getDataAsString('UTF-8');
    return { assinatura: meta.assinatura, geradoEm: meta.geradoEm, json: json };
  } catch (e) { return null; }
}
