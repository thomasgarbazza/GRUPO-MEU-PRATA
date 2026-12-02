// =====================================================================
// PESQUISA DE PREÇOS (segunda-feira)
// - A página salva a lista FICA da ABC categoria (aba PESQUISA LISTA FICA). Fica até gerar outra; sem histórico.
// - Toda segunda: as curvas fixas (A1, A2, A3, B1) + uma parte do restante, para dar ~925 itens.
//   O restante é dividido em rodízio pelas segundas seguintes (aba PESQUISA SEMANAS, que não se perde).
// - Link do pesquisador (?pesquisa=...): aceita a pesquisa e preenche Não trabalha / Preço / Obs
//   (aba PESQUISA RESPOSTAS; aceite e conclusão na aba PESQUISA ACEITES).
// - Código de barras: aba PESQUISA EAN (A = código, B = EAN), colada uma vez pelo usuário.
// Abas ficam na planilha da Curva ABC (ou na propriedade PLANILHA_PESQUISA_ID).
// =====================================================================
var ABA_P_LISTA = 'PESQUISA LISTA FICA';
var ABA_P_SEMANAS = 'PESQUISA SEMANAS';
var ABA_P_RESP = 'PESQUISA RESPOSTAS';
var ABA_P_ACEITE = 'PESQUISA ACEITES';
var ABA_P_EAN = 'PESQUISA EAN';
var P_FIXAS_PADRAO = ['A1', 'A2', 'A3', 'B1'];
var P_ALVO_PADRAO = 925;
var P_LINK_DIAS = 14; // o link do pesquisador vale até 14 dias depois da segunda

var CAB_P_LISTA = ['CÓD', 'CÓD ITEM', 'EAN', 'DESCRIÇÃO', 'DIVISÃO', 'SEÇÃO', 'GRUPO', 'SUBGRUPO', 'CURVA', 'CURVA DET', 'VENDA', 'TIPO', 'SEMANA DO RODÍZIO'];
var CAB_P_SEMANAS = ['SEGUNDA', 'SEMANA DO RODÍZIO', 'ORDEM', 'CÓD', 'EAN', 'DESCRIÇÃO', 'GRUPO', 'CURVA DET', 'TIPO'];
var CAB_P_RESP = ['SEGUNDA', 'CONCORRENTE', 'CÓD', 'EAN', 'DESCRIÇÃO', 'GRUPO', 'NÃO TRABALHA', 'PREÇO', 'OBS', 'ATUALIZADO EM'];
var CAB_P_ACEITE = ['SEGUNDA', 'CONCORRENTE', 'ACEITO EM', 'CONCLUÍDO EM'];

// ---------------- planilha e abas ----------------
function planilhaPesquisa_() {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_PESQUISA_ID');
  if (id) return SpreadsheetApp.openById(String(id).trim());
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Propriedade 'PLANILHA_PESQUISA_ID' não configurada neste projeto.");
  return ss;
}

function abaPesquisa_(nome, cab) {
  var ss = planilhaPesquisa_();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}

// linhas de dados (sem o cabeçalho), sempre como texto exibido para datas e códigos não virarem número/data
function linhasAba_(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, sh.getLastColumn()).getDisplayValues();
}

// reescreve a aba inteira (cabeçalho + linhas); colunas em `numericas` ficam como número, o resto como texto
function gravarAbaPesquisa_(sh, cab, linhas, numericas) {
  var antigas = sh.getLastRow();
  if (antigas > 1) sh.getRange(2, 1, antigas - 1, Math.max(sh.getLastColumn(), cab.length)).clearContent();
  sh.getRange(1, 1, 1, cab.length).setValues([cab]);
  if (!linhas.length) return;
  var rg = sh.getRange(2, 1, linhas.length, cab.length);
  rg.setNumberFormat('@');
  (numericas || []).forEach(function (c) { sh.getRange(2, c + 1, linhas.length, 1).setNumberFormat('#,##0.00'); });
  rg.setValues(linhas);
}

// ---------------- datas (texto aaaa-mm-dd, no fuso do script) ----------------
function hojeTxt_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function somarDias_(txt, n) {
  var p = txt.split('-');
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10);
}
function diaDaSemana_(txt) { var p = txt.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); } // 1 = segunda
function proximaSegunda_(txt) { var d = diaDaSemana_(txt); return somarDias_(txt, d === 1 ? 0 : (8 - d) % 7); }
function semanasEntre_(a, b) {
  var pa = a.split('-'), pb = b.split('-');
  return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / (7 * 864e5));
}
function validarSegunda_(seg) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(seg || '')) || diaDaSemana_(seg) !== 1) throw new Error('Escolha uma segunda-feira.');
  return seg;
}
function agoraPesquisa_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'); }

// ordem do pesquisador: Grupo, depois descrição (sem acento e sem diferença de maiúsculas)
function chaveOrdem_(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); }
function compararItens_(a, b) {
  var ga = chaveOrdem_(a.grupo), gb = chaveOrdem_(b.grupo);
  if (ga !== gb) return ga < gb ? -1 : 1;
  var da = chaveOrdem_(a.desc), db = chaveOrdem_(b.desc);
  return da < db ? -1 : da > db ? 1 : 0;
}

// ---------------- EAN (aba PESQUISA EAN: A = código, B = EAN) ----------------
function mapaEan_() {
  var sh = abaPesquisa_(ABA_P_EAN, ['CÓD', 'EAN']);
  var mapa = {};
  // base: aba PRODUTOS DA REDE; a aba PESQUISA EAN (colada à mão) tem prioridade
  lerRede_().forEach(function (p) { if (p.ean) mapa[p.cod] = p.ean; });
  linhasAba_(sh).forEach(function (l) {
    var cod = String(l[0]).trim(), ean = String(l[1]).replace(/\D/g, '');
    if (cod && ean) mapa[cod] = ean;
  });
  return mapa;
}

// ---------------- metadados da lista salva ----------------
function metaPesquisa_() {
  var s = PropertiesService.getScriptProperties().getProperty('PESQUISA_META');
  return s ? JSON.parse(s) : null;
}

// =====================================================================
// Chamadas da página (com login)
// =====================================================================

// Salva a lista FICA e monta o rodízio das segundas a partir da próxima segunda.
// dados = { itens: [{cod, codItem, desc, div, sec, gru, sub, curva, curvaDet, venda}], alvo, fixas: ['A1', ...] }
function salvarListaPesquisa(token, dados) {
  var usuario = admDoPasse_(token); // Login.gs
  var itens = (dados && dados.itens) || [];
  if (!itens.length) throw new Error('A lista está vazia: gere as curvas antes de salvar.');
  var alvo = Math.max(1, Math.round(Number(dados.alvo) || P_ALVO_PADRAO));
  var fixas = (dados.fixas && dados.fixas.length ? dados.fixas : P_FIXAS_PADRAO).map(function (c) { return String(c).trim().toUpperCase(); });

  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    // EAN: aba PESQUISA EAN; se não tiver lá, aproveita o que já estava na lista anterior
    var ean = mapaEan_();
    var shLista = abaPesquisa_(ABA_P_LISTA, CAB_P_LISTA);
    linhasAba_(shLista).forEach(function (l) { if (l[2] && !ean[l[0]]) ean[l[0]] = String(l[2]); });

    var fix = [], resto = [];
    itens.forEach(function (it) {
      var o = {
        cod: String(it.cod), codItem: String(it.codItem == null ? '' : it.codItem), desc: String(it.desc || ''),
        div: String(it.div || ''), sec: String(it.sec || ''), grupo: String(it.gru || ''), sub: String(it.sub || ''),
        curva: String(it.curva || ''), curvaDet: String(it.curvaDet || ''), venda: Number(it.venda) || 0
      };
      // EAN: o que veio do EAN.txt (pela página) > aba PESQUISA EAN > lista anterior
      o.ean = String(it.ean || '').replace(/\D/g, '') || ean[o.codItem] || ean[o.cod] || '';
      (fixas.indexOf(o.curvaDet.toUpperCase()) >= 0 ? fix : resto).push(o);
    });
    // rodízio equilibrado: maior venda primeiro, distribuída uma a uma pelas semanas
    resto.sort(function (a, b) { return b.venda - a.venda; });
    var porSegunda = alvo - fix.length;
    var nSemanas = porSegunda > 0 ? Math.max(1, Math.ceil(resto.length / porSegunda)) : 1;
    resto.forEach(function (o, i) { o.semana = (i % nSemanas) + 1; });

    gravarAbaPesquisa_(shLista, CAB_P_LISTA, fix.concat(resto).map(function (o) {
      return [o.cod, o.codItem, o.ean, o.desc, o.div, o.sec, o.grupo, o.sub, o.curva, o.curvaDet, o.venda,
        o.semana ? 'RODÍZIO' : 'TODA SEGUNDA', o.semana ? String(o.semana) : ''];
    }), [10]);

    var inicio = proximaSegunda_(hojeTxt_());
    var meta = {
      geradaEm: agoraPesquisa_(), usuario: usuario, alvo: alvo, fixas: fixas, inicio: inicio, nSemanas: nSemanas,
      total: itens.length, nFixos: fix.length, nRodizio: resto.length, semEan: fix.concat(resto).filter(function (o) { return !o.ean; }).length
    };
    PropertiesService.getScriptProperties().setProperty('PESQUISA_META', JSON.stringify(meta));

    // segundas: as que já passaram ficam; da próxima em diante, refaz o ciclo
    var shSem = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS);
    var mantidas = linhasAba_(shSem).filter(function (l) { return l[0] < inicio; });
    var novas = [];
    for (var w = 1; w <= nSemanas; w++) {
      novas = novas.concat(linhasDaSemana_(somarDias_(inicio, 7 * (w - 1)), w, fix, resto));
    }
    gravarAbaPesquisa_(shSem, CAB_P_SEMANAS, mantidas.concat(novas), []);
    if (porSegunda <= 0 && resto.length) meta.aviso = 'As curvas fixas já passam de ' + alvo + ' itens: o rodízio ficou todo numa segunda só.';
    return meta;
  } finally { lock.releaseLock(); }
}

function linhasDaSemana_(seg, w, fix, resto) {
  var lista = fix.concat(resto.filter(function (o) { return o.semana === w; })).sort(compararItens_);
  return lista.map(function (o, i) { return [seg, String(w), String(i + 1), o.cod, o.ean, o.desc, o.grupo, o.curvaDet, o.semana ? 'RODÍZIO' : 'TODA SEGUNDA']; });
}

// Itens de uma segunda. Se for depois do ciclo salvo, continua o rodízio e grava (assim a segunda não se perde).
// linhasSem (opcional) = aba PESQUISA SEMANAS já lida nesta chamada (evita ler de novo).
function itensDaSegunda_(seg, linhasSem) {
  var shSem = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS);
  var linhas = (linhasSem || linhasAba_(shSem)).filter(function (l) { return l[0] === seg; });
  if (!linhas.length) {
    var meta = metaPesquisa_();
    if (!meta) throw new Error('Ainda não há lista salva para a pesquisa.');
    if (seg < meta.inicio) throw new Error('Não há pesquisa registrada para essa segunda.');
    var w = (semanasEntre_(meta.inicio, seg) % meta.nSemanas) + 1;
    var fix = [], resto = [];
    linhasAba_(abaPesquisa_(ABA_P_LISTA, CAB_P_LISTA)).forEach(function (l) {
      var o = { cod: l[0], ean: l[2], desc: l[3], grupo: l[6], curvaDet: l[9], semana: l[12] ? Number(l[12]) : 0 };
      (o.semana ? resto : fix).push(o);
    });
    linhas = linhasDaSemana_(seg, w, fix, resto);
    if (linhas.length) shSem.getRange(shSem.getLastRow() + 1, 1, linhas.length, CAB_P_SEMANAS.length).setNumberFormat('@').setValues(linhas);
  }
  return linhas.map(function (l) {
    return { ordem: Number(l[2]), cod: l[3], ean: l[4], desc: l[5], grupo: l[6], curvaDet: l[7], tipo: l[8], semana: Number(l[1]) };
  }).sort(function (a, b) { return a.ordem - b.ordem; });
}

function respostasDaSegunda_(seg, concorrente, linhasResp) {
  var out = {};
  (linhasResp || linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP))).forEach(function (l) {
    if (l[0] !== seg || (concorrente && l[1] !== concorrente)) return;
    var c = out[l[1]] || (out[l[1]] = {});
    c[l[2]] = { nt: l[6] === 'SIM', preco: l[7], obs: l[8], em: l[9] };
  });
  return out;
}

function aceitesDaSegunda_(seg, linhasAce) {
  var out = {};
  (linhasAce || linhasAba_(abaPesquisa_(ABA_P_ACEITE, CAB_P_ACEITE))).forEach(function (l) {
    if (l[0] === seg) out[l[1]] = { aceitoEm: l[2], concluidoEm: l[3] };
  });
  return out;
}

// Resumo para a tela "Pesquisa de preços"
function obterPesquisa(token) {
  usuarioDoPasse_(token);
  return resumoPesquisa_(linhasAba_(abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS)), linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP)), linhasAba_(abaPesquisa_(ABA_P_ACEITE, CAB_P_ACEITE)));
}

// Tela das segundas numa chamada só (ao abrir uma segunda e na atualização ao vivo a cada 15 s):
// lê SEMANAS, RESPOSTAS e ACEITES uma vez cada e devolve o resumo de todas as segundas + o detalhe da escolhida.
// O lock só entra quando a segunda ainda não existe e precisa ser gravada (rodízio).
function painelSegunda(token, seg) {
  usuarioDoPasse_(token);
  validarSegunda_(seg);
  var sem = linhasAba_(abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS));
  if (!sem.some(function (l) { return l[0] === seg; })) {
    var lock = LockService.getScriptLock(); lock.waitLock(30000);
    try { itensDaSegunda_(seg); } finally { lock.releaseLock(); }
    sem = linhasAba_(abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS));
  }
  var resp = linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP)), ace = linhasAba_(abaPesquisa_(ABA_P_ACEITE, CAB_P_ACEITE));
  return {
    resumo: resumoPesquisa_(sem, resp, ace),
    det: { seg: seg, itens: itensDaSegunda_(seg, sem), respostas: respostasDaSegunda_(seg, null, resp), aceites: aceitesDaSegunda_(seg, ace) }
  };
}

function resumoPesquisa_(linhasSem, linhasResp, linhasAce) {
  var meta = metaPesquisa_();
  var semanas = {};
  linhasSem.forEach(function (l) {
    var s = semanas[l[0]] || (semanas[l[0]] = { seg: l[0], semana: Number(l[1]), itens: 0, fixos: 0 });
    s.itens++; if (l[8] === 'TODA SEGUNDA') s.fixos++;
  });
  var resp = {};
  linhasResp.forEach(function (l) {
    var s = resp[l[0]] || (resp[l[0]] = {}); var c = s[l[1]] || (s[l[1]] = { preenchidos: 0, naoTrabalha: 0 });
    if (l[6] === 'SIM') c.naoTrabalha++; else if (l[7] !== '') c.preenchidos++;
  });
  linhasAce.forEach(function (l) {
    var s = resp[l[0]] || (resp[l[0]] = {}); var c = s[l[1]] || (s[l[1]] = { preenchidos: 0, naoTrabalha: 0 });
    c.aceitoEm = l[2]; c.concluidoEm = l[3];
  });
  var lista = Object.keys(semanas).sort().map(function (k) { var s = semanas[k]; s.concorrentes = resp[k] || {}; return s; });
  return { meta: meta, hoje: hojeTxt_(), proxima: proximaSegunda_(hojeTxt_()), semanas: lista };
}

// A lista FICA salva (para a tela "Lista salva")
function obterListaSalva(token) {
  usuarioDoPasse_(token);
  return {
    meta: metaPesquisa_(),
    itens: linhasAba_(abaPesquisa_(ABA_P_LISTA, CAB_P_LISTA)).map(function (l) {
      return { cod: l[0], codItem: l[1], ean: l[2], desc: l[3], div: l[4], sec: l[5], grupo: l[6], sub: l[7], curva: l[8], curvaDet: l[9], venda: l[10], tipo: l[11], semana: l[12] };
    })
  };
}

// Itens de uma segunda + respostas de todos os concorrentes (tela, impressão e Excel)
function detalheSegunda(token, seg) {
  usuarioDoPasse_(token);
  validarSegunda_(seg);
  var sem = linhasAba_(abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS)), itens;
  if (sem.some(function (l) { return l[0] === seg; })) itens = itensDaSegunda_(seg, sem);
  else { var lock = LockService.getScriptLock(); lock.waitLock(30000); try { itens = itensDaSegunda_(seg); } finally { lock.releaseLock(); } }
  return { seg: seg, itens: itens, respostas: respostasDaSegunda_(seg), aceites: aceitesDaSegunda_(seg) };
}

// Produto colocado à mão numa segunda (entra no fim da lista, tipo MANUAL). prod = { cod, ean, desc, grupo }
function adicionarProdutoSegunda(token, seg, prod) {
  admDoPasse_(token);
  validarSegunda_(seg);
  var ean = String(prod && prod.ean || '').replace(/\D/g, '');
  var cod = String(prod && prod.cod || '').trim() || ean;
  var desc = String(prod && prod.desc || '').trim().toUpperCase().replace(/^[=+\-@]+/, '');
  var grupo = String(prod && prod.grupo || '').trim().toUpperCase().replace(/^[=+\-@]+/, '') || 'MANUAL';
  if (!cod) throw new Error('Informe o código ou o EAN do produto.');
  if (!desc) throw new Error('Informe a descrição do produto.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var itens = itensDaSegunda_(seg);
    var repetido = itens.filter(function (i) { return i.cod === cod || (ean && i.ean === ean); })[0];
    if (repetido) throw new Error('Esse produto já está na pesquisa desta segunda (Nº ' + repetido.ordem + ').');
    var ordem = itens.reduce(function (m, i) { return Math.max(m, i.ordem); }, 0) + 1;
    var semana = itens.length ? String(itens[0].semana) : '';
    var sh = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS);
    sh.getRange(sh.getLastRow() + 1, 1, 1, CAB_P_SEMANAS.length).setNumberFormat('@')
      .setValues([[seg, semana, String(ordem), cod, ean, desc, grupo, '', 'MANUAL']]);
    return itensDaSegunda_(seg);
  } finally { lock.releaseLock(); }
}

// Vários produtos de uma vez (lista montada na tela). prods = [{ cod, ean, desc, grupo }]. Os que já estão na segunda são ignorados.
function adicionarProdutosSegunda(token, seg, prods) {
  admDoPasse_(token);
  validarSegunda_(seg);
  var limpa = function (t) { return String(t == null ? '' : t).trim().toUpperCase().replace(/^[=+\-@]+/, ''); };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var itens = itensDaSegunda_(seg), tem = {}, repetidos = [], novas = [];
    itens.forEach(function (i) { tem[i.cod] = true; if (i.ean) tem['E' + i.ean] = true; });
    var ordem = itens.reduce(function (m, i) { return Math.max(m, i.ordem); }, 0), semana = itens.length ? String(itens[0].semana) : '';
    (prods || []).slice(0, 500).forEach(function (p) {
      var ean = String(p && p.ean || '').replace(/\D/g, ''), cod = String(p && p.cod || '').trim() || ean, desc = limpa(p && p.desc), grupo = limpa(p && p.grupo) || 'MANUAL';
      if (!cod || !desc) return;
      if (tem[cod] || (ean && tem['E' + ean])) { repetidos.push(cod); return; }
      tem[cod] = true; if (ean) tem['E' + ean] = true;
      novas.push([seg, semana, String(++ordem), cod, ean, desc, grupo, '', 'MANUAL']);
    });
    if (novas.length) {
      var sh = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS);
      sh.getRange(sh.getLastRow() + 1, 1, novas.length, CAB_P_SEMANAS.length).setNumberFormat('@').setValues(novas);
    }
    return { itens: itensDaSegunda_(seg), adicionados: novas.length, repetidos: repetidos };
  } finally { lock.releaseLock(); }
}

// Tira da segunda um produto que foi colocado à mão (os da lista FICA não saem por aqui)
function removerProdutoSegunda(token, seg, cod) {
  admDoPasse_(token);
  validarSegunda_(seg);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS);
    var linhas = linhasAba_(sh);
    for (var i = linhas.length - 1; i >= 0; i--) {
      if (linhas[i][0] === seg && linhas[i][3] === String(cod) && linhas[i][8] === 'MANUAL') { sh.deleteRow(i + 2); break; }
    }
    return itensDaSegunda_(seg);
  } finally { lock.releaseLock(); }
}

// Link para o pesquisador (sem login no portal; vale até P_LINK_DIAS depois da segunda)
function gerarLinkPesquisa(token, seg, concorrente) {
  admDoPasse_(token);
  validarSegunda_(seg);
  var conc = String(concorrente || '').trim().toUpperCase();
  if (!conc) throw new Error('Informe o concorrente.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { itensDaSegunda_(seg); } finally { lock.releaseLock(); }
  var p = seg.split('-');
  var dados = JSON.stringify({ s: seg, c: conc, exp: Date.UTC(+p[0], +p[1] - 1, +p[2] + P_LINK_DIAS + 1) });
  var b64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return ScriptApp.getService().getUrl() + '?pesquisa=' + encodeURIComponent(b64 + '.' + assinarPesquisa_(b64));
}

// =====================================================================
// Chamadas da página do pesquisador (com o link)
// =====================================================================
function assinarPesquisa_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSSO_() + '|pesquisa'));
}

function lerLinkPesquisa_(link) {
  var partes = String(link || '').split('.');
  if (partes.length !== 2 || assinarPesquisa_(partes[0]) !== partes[1]) throw new Error('Link de pesquisa inválido. Peça um novo link.');
  var d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
  if (!d.s || !d.c || Date.now() > d.exp) throw new Error('Este link de pesquisa venceu. Peça um novo link.');
  return { seg: d.s, conc: d.c };
}

function abrirPesquisa(link) {
  var p = lerLinkPesquisa_(link);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var itens = itensDaSegunda_(p.seg), resp = linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP));
    return {
      seg: p.seg, concorrente: p.conc, total: itens.length,
      itens: itens.map(function (i) { return { cod: i.cod, ean: i.ean, desc: i.desc, grupo: i.grupo }; }),
      respostas: respostasDaSegunda_(p.seg, p.conc, resp)[p.conc] || {},
      anteriores: precosAnteriores_(p.seg, p.conc, itens, resp),
      aceite: aceitesDaSegunda_(p.seg)[p.conc] || null
    };
  } finally { lock.releaseLock(); }
}

// Último preço encontrado deste concorrente em segundas anteriores (para avisar antes de marcar "Não trabalha")
function precosAnteriores_(seg, conc, itens, linhasResp) {
  var quer = {}; itens.forEach(function (i) { quer[i.cod] = true; });
  var out = {};
  (linhasResp || linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP))).forEach(function (l) {
    if (l[1] !== conc || !(l[0] < seg) || !quer[l[2]] || l[6] === 'SIM' || l[7] === '') return;
    if (!out[l[2]] || out[l[2]].seg < l[0]) out[l[2]] = { seg: l[0], preco: l[7] };
  });
  return out;
}

function marcarAceite_(seg, conc, coluna) {
  var sh = abaPesquisa_(ABA_P_ACEITE, CAB_P_ACEITE);
  var linhas = linhasAba_(sh);
  for (var i = 0; i < linhas.length; i++) {
    if (linhas[i][0] === seg && linhas[i][1] === conc) {
      if (coluna === 2 && linhas[i][2]) return linhas[i][2]; // já aceito: mantém a primeira data
      sh.getRange(i + 2, coluna + 1).setNumberFormat('@').setValue(agoraPesquisa_());
      return agoraPesquisa_();
    }
  }
  var nova = [seg, conc, '', '']; nova[coluna] = agoraPesquisa_();
  sh.getRange(sh.getLastRow() + 1, 1, 1, 4).setNumberFormat('@').setValues([nova]);
  return nova[coluna];
}

function aceitarPesquisa(link) {
  var p = lerLinkPesquisa_(link);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return marcarAceite_(p.seg, p.conc, 2); } finally { lock.releaseLock(); }
}

function concluirPesquisa(link) {
  var p = lerLinkPesquisa_(link);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return marcarAceite_(p.seg, p.conc, 3); } finally { lock.releaseLock(); }
}

// respostas = [{cod, nt, preco, obs}] — grava ou atualiza (uma linha por segunda + concorrente + código)
function salvarRespostasPesquisa(link, respostas) {
  var p = lerLinkPesquisa_(link);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return gravarRespostas_(p, respostas); } finally { lock.releaseLock(); }
}

// Lançamento de preços pelo portal (mesma gravação do pesquisador, para o concorrente escolhido na tela)
function salvarRespostasPortal(token, seg, concorrente, respostas) {
  admDoPasse_(token);
  validarSegunda_(seg);
  var conc = String(concorrente || '').trim().toUpperCase();
  if (!conc) throw new Error('Informe o concorrente.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return gravarRespostas_({ seg: seg, conc: conc }, respostas); } finally { lock.releaseLock(); }
}

// =====================================================================
// Pesquisa do parceiro (MAZARGÃO): TXT só com descrição e tamanho.
// O cruzamento com os nossos produtos é feito na página; aqui fica o DE-PARA confirmado
// (aba PESQUISA DE-PARA PARCEIRO, reaproveitado nas próximas semanas) e a gravação dos preços.
// =====================================================================
// =====================================================================
// PRODUTOS DA REDE: cadastro de todos os produtos (arquivo do sistema, ex.: "201118 loja 15.xlsx" ou EAN.txt,
// colunas IDSUBPRODUTO / DESCRICAO / IDCODBARPROD / DESCRDIVISAO). Uma linha por código; a página escolhe o melhor EAN.
// Serve para a descrição Meu Prata do de-para, para o cruzamento do parceiro e como reserva de EAN.
// =====================================================================
var ABA_P_REDE = 'PRODUTOS DA REDE';
var CAB_P_REDE = ['CÓD MEU PRATA', 'DESCRIÇÃO MEU PRATA', 'EAN', 'OUTROS EANS', 'DIVISÃO'];

function lerRede_() {
  var ss = planilhaPesquisa_(), sh = ss.getSheetByName(ABA_P_REDE);
  if (!sh) return [];
  return linhasAba_(sh).filter(function (l) { return l[0]; }).map(function (l) { return { cod: l[0], desc: l[1], ean: l[2], eans: l[3], div: l[4] }; });
}

// dados = { arquivo, itens: [[cód, descrição, ean, outros eans, divisão]] } — substitui a aba inteira
function salvarProdutosRede(token, dados) {
  var u = admDoPasse_(token);
  var itens = (dados && dados.itens) || [];
  if (itens.length < 100) throw new Error('O arquivo tem poucos produtos (' + itens.length + '). Confira se é o cadastro da rede.');
  var limpa = function (t) { return String(t == null ? '' : t).trim().replace(/^[=+\-@]+/, ''); };
  var linhas = itens.map(function (l) { return [limpa(l[0]), limpa(l[1]).toUpperCase(), String(l[2] || '').replace(/\D/g, ''), String(l[3] || '').replace(/[^\d ]/g, '').slice(0, 300), limpa(l[4]).toUpperCase()]; })
    .filter(function (l) { return l[0]; });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    gravarAbaPesquisa_(abaPesquisa_(ABA_P_REDE, CAB_P_REDE), CAB_P_REDE, linhas);
    var meta = { arquivo: limpa(dados.arquivo).slice(0, 120), em: agoraPesquisa_(), por: String(u || ''), total: linhas.length };
    PropertiesService.getScriptProperties().setProperty('REDE_META', JSON.stringify(meta));
    return meta;
  } finally { lock.releaseLock(); }
}

function obterProdutosRede(token) {
  usuarioDoPasse_(token);
  var s = PropertiesService.getScriptProperties().getProperty('REDE_META');
  return { meta: s ? JSON.parse(s) : null, itens: lerRede_().map(function (p) { return [p.cod, p.desc, p.ean, p.eans, p.div]; }) };
}

// Aba DE-PARA MAZARGAO: um produto do parceiro (código; nos "+Barato", código + marca) → código(s) Meu Prata.
// Uma linha por código Meu Prata: o mesmo produto Mazargão pode ter várias linhas (sabores com o mesmo preço).
// CÓD MEU PRATA vazio = "não usar". A coluna CHAVE é a que o sistema usa para achar o produto na próxima importação.
var ABA_P_DEPARA = 'DE-PARA MAZARGAO';
var CAB_P_DEPARA = ['CÓD MAZARGÃO', 'MARCA (+BARATO)', 'DESCRIÇÃO MAZARGÃO', 'TAMANHO', 'CÓD MEU PRATA', 'DESCRIÇÃO MEU PRATA', 'SITUAÇÃO', 'ATUALIZADO EM', 'POR', 'CHAVE'];
var P_OBS_PARCEIRO = 'PARCEIRO';
var P_PLANILHA_ANTIGA_ID = '1rXnWO17ZcQ2TDffS7vQoKFTAe6S9Ex7RcbPrOMH48xU'; // MARZAGAO - GRAVAR PREÇO CONCORRENTE

function lerDePara_() {
  return linhasAba_(abaPesquisa_(ABA_P_DEPARA, CAB_P_DEPARA)).filter(function (l) { return l[9]; }).map(function (l) {
    return { codP: l[0], marca: l[1], descP: l[2], tam: l[3], cod: l[4], desc: l[5], situacao: l[6], em: l[7], por: l[8], chave: l[9] };
  });
}

// chave do parceiro → { cods: [códigos Meu Prata], desc } (cods vazio = "não usar")
function obterDeParaParceiro(token) {
  usuarioDoPasse_(token);
  var out = {};
  lerDePara_().forEach(function (d) {
    var o = out[d.chave] || (out[d.chave] = { cods: [], desc: d.desc });
    if (d.cod && o.cods.indexOf(d.cod) < 0) o.cods.push(d.cod);
  });
  return out;
}

// Lista para a tela "Códigos confirmados" (descrição Meu Prata vem da aba PRODUTOS DA REDE, quando o código está lá)
function listarDeParaParceiro(token) {
  usuarioDoPasse_(token);
  var lista = lerDePara_();
  // a descrição já fica gravada no de-para; só lê o cadastro (35 mil linhas) se alguma linha estiver sem descrição
  if (lista.some(function (d) { return d.cod && !d.desc; })) {
    var desc = {}; lerRede_().forEach(function (p) { desc[p.cod] = p.desc; });
    lista.forEach(function (d) { if (d.cod && !d.desc && desc[d.cod]) d.desc = desc[d.cod]; });
  }
  return lista;
}

// Desfaz um de-para (todas as linhas da chave; o produto volta a aparecer para conferir na próxima importação)
function removerDeParaParceiro(token, chave) {
  admDoPasse_(token);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = abaPesquisa_(ABA_P_DEPARA, CAB_P_DEPARA), linhas = linhasAba_(sh);
    var ficam = linhas.filter(function (l) { return l[9] !== String(chave); });
    if (ficam.length !== linhas.length) gravarAbaPesquisa_(sh, CAB_P_DEPARA, ficam);
  } finally { lock.releaseLock(); }
  return listarDeParaParceiro(token);
}

// Grava o DE-PARA. lista = [{chave, codP, marca, descP, tam, cods: [..] (ou cod), desc}]: cada chave enviada troca todas as
// linhas dela. soNovas = true não mexe em chave que já existe (importação da planilha antiga). Chamar dentro do lock.
// descRede (opcional) = { cód: descrição }; sem ele usa a descrição que a página mandou (descs) ou a que já estava gravada.
function gravarDePara_(lista, quem, agora, soNovas, descRede) {
  var limpa = function (t) { return String(t == null ? '' : t).trim().replace(/^[=+\-@]+/, ''); };
  var shD = abaPesquisa_(ABA_P_DEPARA, CAB_P_DEPARA);
  var linD = linhasAba_(shD), existe = {};
  linD.forEach(function (l) { existe[l[9]] = true; });
  descRede = descRede || {};
  var descAntes = {}; linD.forEach(function (l) { if (l[4] && l[5]) descAntes[l[4]] = l[5]; }); // rápido: não lê o cadastro inteiro a cada clique
  var novas = {}, gravadas = 0;
  (lista || []).forEach(function (d) {
    var chave = limpa(d.chave); if (!chave || (soNovas && existe[chave])) return;
    var cods = (d.cods || [d.cod]).map(limpa).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    novas[chave] = (cods.length ? cods : ['']).map(function (cod, k) {
      return [limpa(d.codP), limpa(d.marca), limpa(d.descP), limpa(d.tam), cod, descRede[cod] || limpa((d.descs || [])[k]) || descAntes[cod] || (cods.length === 1 ? limpa(d.desc) : ''), cod ? 'CONFIRMADO' : 'NÃO USAR', agora, quem, chave];
    });
    gravadas++;
  });
  linD = linD.filter(function (l) { return !novas[l[9]]; });
  Object.keys(novas).forEach(function (k) { linD = linD.concat(novas[k]); });
  // confirmados primeiro, depois "não usar"; dentro, pelo código Mazargão
  linD.sort(function (a, b) { return (a[6] === b[6] ? 0 : a[6] === 'CONFIRMADO' ? -1 : 1) || (Number(a[0]) - Number(b[0])) || (a[9] < b[9] ? -1 : a[9] > b[9] ? 1 : 0) || (Number(a[4]) - Number(b[4])); });
  gravarAbaPesquisa_(shD, CAB_P_DEPARA, linD);
  return gravadas;
}

// Salva na hora o que foi confirmado na tela (sem precisar lançar os preços). Devolve a lista para o painel 03.
function salvarDeParaParceiro(token, lista) {
  var u = admDoPasse_(token);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { gravarDePara_(lista, String(u || ''), agoraPesquisa_()); } finally { lock.releaseLock(); }
  return lerDePara_(); // a descrição já vem gravada; não relê o cadastro (fica mais rápido)
}

// tamanho de um texto ("130 G Recheado", "REFR FRISCO 25GR", "1,5 L") → "G130" / "ML1500"; null se não tiver
function tamanhoTxt_(s) {
  var m = String(s || '').toUpperCase().replace(/(\d),(\d)/g, '$1.$2').match(/(\d+(?:\.\d+)?)\s*(KG|GR|G|ML|LT|L)(?![A-Z])/);
  if (!m) return null;
  var v = Number(m[1]), u = m[2];
  if (u === 'KG') { v *= 1000; u = 'G'; } else if (u === 'GR') u = 'G'; else if (u === 'L' || u === 'LT') { v *= 1000; u = 'ML'; }
  return u + Math.round(v);
}

// Importa o de-para da planilha antiga (abas BASE CODIGOS/PREÇOS: A cód Mazargão, B cód interno, D produto;
// BASE PREÇOS: A cód interno, C produto, J cód Mazargão). Só usa o par se o código existir nos PRODUTOS DA REDE e o tamanho
// bater (ou não der para comparar). Mazargão sem código interno (que não seja "+Barato") entra como "não usar".
// Não mexe no que já foi confirmado no sistema.
function importarDeParaPlanilhaAntiga(token, planilhaId) {
  var u = admDoPasse_(token);
  var ss = SpreadsheetApp.openById(String(planilhaId || P_PLANILHA_ANTIGA_ID).trim());
  var aba = function (nome) { var sh = ss.getSheetByName(nome); if (!sh) throw new Error('A planilha não tem a aba "' + nome + '".'); return sh.getDataRange().getDisplayValues(); };
  var rede = {}; lerRede_().forEach(function (p) { rede[p.cod] = p.desc; });
  if (!Object.keys(rede).length) throw new Error('Salve antes os Produtos da rede (o sistema confere o código e o tamanho por eles).');
  var maz = {}; // cód Mazargão → { desc, ints: {} , semCodigo }
  var pega = function (m, desc) { m = String(m).trim(); if (!/^\d+$/.test(m)) return null; return maz[m] || (maz[m] = { desc: String(desc || '').trim(), ints: {}, semCodigo: false }); };
  aba('BASE CODIGOS/PREÇOS').slice(3).forEach(function (l) {
    var o = pega(l[0], l[3]); if (!o) return;
    var i = String(l[1]).trim();
    if (/^\d+$/.test(i)) o.ints[i] = true; else o.semCodigo = true;
  });
  aba('BASE PREÇOS').slice(2).forEach(function (l) {
    var o = pega(l[9], l[2]); if (!o) return;
    var i = String(l[0]).trim(); if (/^\d+$/.test(i)) o.ints[i] = true;
  });
  var lista = [], st = { mazargao: 0, comCodigo: 0, codigos: 0, naoUsar: 0, tamanhoDiferente: 0, foraDoCadastro: 0, barato: 0, exemplosDiferentes: [] };
  Object.keys(maz).forEach(function (m) {
    var o = maz[m], ints = Object.keys(o.ints); st.mazargao++;
    if (/\+\s*BARATO/i.test(o.desc)) { st.barato++; return; } // "+Barato": marca muda por loja, segue a regra da marca
    var tp = tamanhoTxt_(o.desc), bons = [];
    ints.forEach(function (i) {
      if (!rede[i]) { st.foraDoCadastro++; return; }
      var td = tamanhoTxt_(rede[i]);
      if (tp && td && tp !== td) { st.tamanhoDiferente++; if (st.exemplosDiferentes.length < 8) st.exemplosDiferentes.push(m + ' ' + o.desc + ' → ' + i + ' ' + rede[i]); return; }
      bons.push(i);
    });
    var base = { chave: m, codP: m, marca: '', descP: o.desc.replace(/^\s*[\d.,]+\s*(KG|G|ML|L)\s+/i, '').replace(/\s+/g, ' '), tam: (o.desc.match(/^\s*([\d.,]+\s*(?:KG|G|ML|L))\s/i) || [, ''])[1] };
    if (bons.length) { base.cods = bons; lista.push(base); st.comCodigo++; st.codigos += bons.length; }
    else if (!ints.length && o.semCodigo) { base.cods = []; lista.push(base); st.naoUsar++; }
  });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { st.gravados = gravarDePara_(lista, 'PLANILHA ANTIGA · ' + String(u || ''), agoraPesquisa_(), true, rede); atualizarCodigosMazargao_(); } finally { lock.releaseLock(); }
  st.jaExistiam = lista.length - st.gravados;
  st.lista = listarDeParaParceiro(token);
  return st;
}

// =====================================================================
// PESQUISA DO MAZARGÃO = pesquisa independente. NÃO entra na pesquisa programada das segundas:
// fica na aba PESQUISA MAZARGAO (um arquivo por data) e só COMPLEMENTA a tela/Excel das segundas
// com o preço mais atual dos produtos que a nossa pesquisa não tem. A aba MAZARGAO VARIAÇÃO SEMANAL compara semana x semana.
// =====================================================================
var ABA_P_MAZ = 'PESQUISA MAZARGAO';
var CAB_P_MAZ = ['DATA', 'CHAVE', 'CÓD MAZARGÃO', 'MARCA', 'DESCRIÇÃO', 'TAMANHO', 'CONCORRENTE', 'PREÇO', 'ARQUIVO', 'SALVO EM', 'CÓD MEU PRATA', 'DESCRIÇÃO MEU PRATA'];
var N_MAZ = 10; // colunas gravadas do arquivo (A–J); K–L vêm do de-para (atualizarCodigosMazargao_)
var ABA_P_VAR = 'MAZARGAO VARIAÇÃO SEMANAL';
var CAB_P_VAR = ['DATA', 'DATA ANTERIOR', 'CONCORRENTE', 'PREÇOS', 'COM CÓD. MEU PRATA', 'EM COMUM C/ ANTERIOR', 'SUBIRAM', 'CAÍRAM', 'IGUAIS', 'VARIAÇÃO MÉDIA %', 'NOVOS', 'SAÍRAM'];

function numBR_(t) { if (typeof t === 'number') return t; var s = String(t || '').replace(/\./g, '').replace(',', '.'); return s === '' || isNaN(+s) ? null : +s; }

// dados = { data: 'aaaa-mm-dd', arquivo, linhas: [[chave, cód Mazargão, marca, descrição, tamanho, concorrente, preço]], depara: [...] }
// Substitui o que já existia da mesma data (subir o mesmo arquivo de novo não duplica).
function salvarPesquisaParceiro(token, dados) {
  var u = admDoPasse_(token);
  dados = dados || {};
  var data = String(dados.data || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data da pesquisa inválida.');
  var limpa = function (t) { return String(t == null ? '' : t).trim().replace(/^[=+\-@]+/, ''); };
  var agora = agoraPesquisa_(), arq = limpa(dados.arquivo).slice(0, 80);
  var novas = (dados.linhas || []).map(function (l) {
    var preco = Math.round(Number(l[6]) * 100) / 100;
    return [data, limpa(l[0]), limpa(l[1]), limpa(l[2]), limpa(l[3]), limpa(l[4]), limpa(l[5]).toUpperCase(), preco, arq, agora];
  }).filter(function (l) { return l[1] && l[6] && l[7] > 0; });
  if (!novas.length) throw new Error('O arquivo não tem preços.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (dados.depara && dados.depara.length) gravarDePara_(dados.depara, String(u || ''), agora);
    var sh = abaPesquisa_(ABA_P_MAZ, CAB_P_MAZ), n = sh.getLastRow() - 1;
    var datas = n > 0 ? sh.getRange(2, 1, n, 1).getDisplayValues() : [];
    var jaTinha = datas.some(function (d) { return d[0] === data; });
    if (jaTinha) { // regrava sem as linhas dessa data
      var ficam = sh.getRange(2, 1, n, N_MAZ).getValues().filter(function (l) { return String(l[0]) !== data; })
        .map(function (l) { return l.map(function (v, c) { return c === 7 ? Number(v) : String(v); }); });
      sh.getRange(2, 1, n, CAB_P_MAZ.length).clearContent();
      if (ficam.length) escreverMaz_(sh, 2, ficam);
    }
    escreverMaz_(sh, sh.getLastRow() + 1, novas);
    sh.getRange(1, 1, 1, CAB_P_MAZ.length).setValues([CAB_P_MAZ]).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    atualizarCodigosMazargao_();
    var variacao = calcularVariacao_();
    return { data: data, linhas: novas.length, substituiu: jaTinha, variacao: variacao };
  } finally { lock.releaseLock(); }
}
function escreverMaz_(sh, linha, vals) {
  var rg = sh.getRange(linha, 1, vals.length, N_MAZ);
  rg.setNumberFormat('@'); sh.getRange(linha, 8, vals.length, 1).setNumberFormat('#,##0.00');
  rg.setValues(vals);
}

// Colunas K–L da aba PESQUISA MAZARGAO: código e descrição Meu Prata de cada linha, pelo de-para atual
// (refeito a cada arquivo salvo e na importação da planilha antiga). Chamar dentro do lock.
function atualizarCodigosMazargao_() {
  var sh = planilhaPesquisa_().getSheetByName(ABA_P_MAZ); if (!sh) return;
  var n = sh.getLastRow() - 1; if (n < 1) return;
  var dp = codsDoDePara_(), desc = {};
  lerDePara_().forEach(function (d) { if (d.cod && d.desc && !desc[d.cod]) desc[d.cod] = d.desc; });
  lerRede_().forEach(function (p) { desc[p.cod] = p.desc; });
  var chaves = sh.getRange(2, 2, n, 1).getDisplayValues();
  var vals = chaves.map(function (c) { var cods = dp[c[0]] || []; return [cods.join(' '), cods.length ? (desc[cods[0]] || '') + (cods.length > 1 ? ' (+' + (cods.length - 1) + ')' : '') : '']; });
  sh.getRange(2, N_MAZ + 1, n, 2).setNumberFormat('@').setValues(vals);
}

// =====================================================================
// PRICING: todos os produtos pesquisados (nossa pesquisa das segundas + Mazargão pelo de-para), com o histórico de cada um.
// produtos: { cód: [ean, descrição, setor, grupo, curva det (A1…C3, da lista FICA salva)] } · hist: [[cód, data, fonte 'P'|'M', concorrente, preço|null, nt, obs]]
// O código de item (sabor) vira o código do produto da lista FICA pelo "cód item"; preço lançado pela versão antiga do
// Mazargão dentro das segundas (OBS "PARCEIRO") não entra como pesquisa nossa.
// =====================================================================
function obterPricing(token) {
  usuarioDoPasse_(token);
  var info = {}, doItem = {};
  lerRede_().forEach(function (p) { info[p.cod] = [p.ean, p.desc, p.div, '', '']; });
  linhasAba_(abaPesquisa_(ABA_P_LISTA, CAB_P_LISTA)).forEach(function (l) {
    info[l[0]] = [l[2] || (info[l[0]] || [])[0] || '', l[3], l[5] || l[4], l[6], l[9]];
    if (l[1] && l[1] !== l[0]) doItem[l[1]] = l[0];
  });
  var hist = [], usados = {};
  linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP)).forEach(function (l) {
    if (String(l[8]).indexOf(P_OBS_PARCEIRO) === 0) return;
    var nt = l[6] === 'SIM', p = numBR_(l[7]); if (!nt && !(p > 0)) return;
    if (!info[l[2]]) info[l[2]] = [l[3], l[4], '', l[5], ''];
    usados[l[2]] = true; hist.push([l[2], l[0], 'P', l[1], nt ? null : p, nt, l[8]]);
  });
  var shM = planilhaPesquisa_().getSheetByName(ABA_P_MAZ);
  if (shM) {
    var dp = codsDoDePara_();
    linhasAba_(shM).forEach(function (l) {
      var cods = dp[l[1]], p = numBR_(l[7]); if (!cods || !(p > 0)) return;
      var vistos = {};
      cods.forEach(function (c) {
        var alvo = doItem[c] || c; if (vistos[alvo]) return; vistos[alvo] = true;
        if (!info[alvo]) info[alvo] = ['', l[4], '', '', ''];
        usados[alvo] = true; hist.push([alvo, l[0], 'M', l[6], p, false, l[4] + (l[5] ? ' ' + l[5] : '')]);
      });
    });
  }
  var produtos = {}; Object.keys(usados).forEach(function (c) { produtos[c] = info[c]; });
  return { produtos: produtos, hist: hist, em: agoraPesquisa_() };
}

// Em que data cada produto do parceiro apareceu pela 1ª vez (para a tela separar "veio antes e nunca foi conferido" de "novo")
function chavesVistasParceiro(token) {
  usuarioDoPasse_(token);
  var sh = planilhaPesquisa_().getSheetByName(ABA_P_MAZ), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (l) { if (l[1] && (!out[l[1]] || l[0] < out[l[1]])) out[l[1]] = l[0]; });
  return out;
}

// Logos dos concorrentes (pedido do usuário): o link de cada logo é colado na tela Parâmetros e fica guardado no próprio
// projeto (propriedade LOGOS_CONC), sem aba na planilha. Aceita link do Google Drive (…/file/d/ID/view, open?id=ID) ou link
// direto de imagem (https://…png/jpg/svg). Só ADM grava. Reserva: pasta do Drive "LOGOS CONCORRENTES" (arquivo com o nome
// do concorrente). Sem logo: a tela usa as iniciais.
var PASTA_LOGOS_CONC = 'LOGOS CONCORRENTES';
var CONC_PADRAO = ['APOIO', 'BH', 'ECONOMART', 'MARTMINAS', 'VERDEMAR', 'VILLEFORT'];
function linksLogosSalvos_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('LOGOS_CONC') || '{}') || {}; } catch (e) { return {}; }
}
// Para a tela Parâmetros: os concorrentes conhecidos e o link colado de cada um
function obterLogosConfig(token) {
  usuarioDoPasse_(token);
  var links = linksLogosSalvos_(), nomes = {};
  CONC_PADRAO.forEach(function (c) { nomes[c] = true; });
  Object.keys(links).forEach(function (c) { nomes[c] = true; });
  linhasAba_(abaPesquisa_(ABA_P_RESP, CAB_P_RESP)).forEach(function (l) { if (l[1]) nomes[String(l[1]).trim().toUpperCase()] = true; });
  return { concorrentes: Object.keys(nomes).sort(), links: links };
}
// links = { CONCORRENTE: 'https://…' } — link vazio apaga a logo daquele concorrente
function salvarLogosConcorrentes(token, links) {
  admDoPasse_(token);
  var limpo = {};
  Object.keys(links || {}).forEach(function (c) {
    var nome = String(c).trim().toUpperCase().slice(0, 40), u = String(links[c] || '').trim();
    if (!nome || !u) return;
    if (!/^https:\/\//i.test(u)) throw new Error('O link de ' + nome + ' precisa começar com https://');
    limpo[nome] = u.slice(0, 500);
  });
  PropertiesService.getScriptProperties().setProperty('LOGOS_CONC', JSON.stringify(limpo));
  try { CacheService.getScriptCache().remove('logos_conc_v3'); } catch (e) {}
  return obterLogosConfig(token);
}
var chaveConc_ = function (t) { return chaveOrdem_(t).replace(/[^A-Z0-9]+/g, ' ').trim(); };
// link colado → endereço de imagem que abre na página
function linkDeImagem_(link) {
  var s = String(link || '').trim(); if (!/^https?:\/\//i.test(s)) return '';
  var m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([A-Za-z0-9_-]{20,})/) || s.match(/docs\.google\.com\/[^?]*\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] + '=w128' : s;
}
function logosConcorrentes(token) {
  usuarioDoPasse_(token);
  var cache = CacheService.getScriptCache(), salvo = cache.get('logos_conc_v3');
  if (salvo) { try { return JSON.parse(salvo); } catch (e) {} }
  var out = {}, links = linksLogosSalvos_();
  Object.keys(links).forEach(function (c) { var k = chaveConc_(c), u = linkDeImagem_(links[c]); if (k && u) out[k] = u; });
  try {
    var pastas = DriveApp.getFoldersByName(PASTA_LOGOS_CONC);
    if (pastas.hasNext()) {
      var arqs = pastas.next().getFiles();
      while (arqs.hasNext()) {
        var a = arqs.next();
        if (String(a.getMimeType()).indexOf('image/') !== 0) continue;
        var nome = chaveConc_(a.getName().replace(/\.[a-z0-9]{2,5}$/i, ''));
        if (nome && !out[nome]) out[nome] = 'https://lh3.googleusercontent.com/d/' + a.getId() + '=w128'; // a aba tem prioridade
      }
    }
  } catch (erro) {}
  try { cache.put('logos_conc_v3', JSON.stringify(out), 120); } catch (e) {}
  return out;
}

// chave do parceiro → [códigos Meu Prata] (só os confirmados)
function codsDoDePara_() {
  var m = {};
  lerDePara_().forEach(function (d) { if (d.cod) (m[d.chave] || (m[d.chave] = [])).push(d.cod); });
  return m;
}

// Semana x semana (por data de arquivo e concorrente), gravada na aba MAZARGAO VARIAÇÃO SEMANAL. Chamar dentro do lock.
function calcularVariacao_() {
  var sh = abaPesquisa_(ABA_P_MAZ, CAB_P_MAZ), porData = {};
  var dp = codsDoDePara_();
  linhasAba_(sh).forEach(function (l) {
    var p = numBR_(l[7]); if (!l[0] || !l[1] || !(p > 0)) return;
    var d = porData[l[0]] || (porData[l[0]] = {}), c = d[l[6]] || (d[l[6]] = {});
    c[l[1]] = p;
  });
  var datas = Object.keys(porData).sort(), out = [];
  datas.forEach(function (data, k) {
    var ant = k ? porData[datas[k - 1]] : null, atual = porData[data];
    var concs = Object.keys(atual).sort(); concs.push('TODOS');
    concs.forEach(function (conc) {
      var mapa = function (dd) { if (!dd) return {}; if (conc !== 'TODOS') return dd[conc] || {}; var t = {}; Object.keys(dd).forEach(function (c) { Object.keys(dd[c]).forEach(function (ch) { t[c + '|' + ch] = dd[c][ch]; }); }); return t; };
      var a = mapa(atual), b = mapa(ant), ks = Object.keys(a);
      var comCod = ks.filter(function (ch) { return dp[conc === 'TODOS' ? ch.split('|').slice(1).join('|') : ch]; }).length;
      var comum = 0, sub = 0, cai = 0, igu = 0, soma = 0, novos = 0;
      ks.forEach(function (ch) {
        if (b[ch] === undefined) { novos++; return; }
        comum++; var v = a[ch] / b[ch] - 1; soma += v;
        if (Math.abs(v) < 0.0005) igu++; else if (v > 0) sub++; else cai++;
      });
      var sairam = ant ? Object.keys(b).filter(function (ch) { return a[ch] === undefined; }).length : 0;
      out.push([data, k ? datas[k - 1] : '', conc, ks.length, comCod, ant ? comum : '', ant ? sub : '', ant ? cai : '', ant ? igu : '',
        ant && comum ? Math.round(soma / comum * 10000) / 100 : '', ant ? novos : '', ant ? sairam : '']);
    });
  });
  var shV = abaPesquisa_(ABA_P_VAR, CAB_P_VAR);
  gravarAbaPesquisa_(shV, CAB_P_VAR, out.map(function (l) { return l.map(function (v) { return typeof v === 'number' ? v : String(v); }); }));
  return out;
}

// Limpeza: a versão anterior lançava o Mazargão dentro das segundas (OBS "PARCEIRO · arquivo"). Tira essas linhas
// (e os produtos que entraram na segunda só por causa dele, tipo PARCEIRO). Preço do pesquisador/portal não é tocado.
function tirarParceiroDasSegundas(token) {
  admDoPasse_(token);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = abaPesquisa_(ABA_P_RESP, CAB_P_RESP), n = sh.getLastRow() - 1, tirados = 0, itens = 0;
    if (n > 0) {
      var vals = sh.getRange(2, 1, n, CAB_P_RESP.length).getValues();
      var ficam = vals.filter(function (l) { var p = String(l[8]).indexOf(P_OBS_PARCEIRO) === 0; if (p) tirados++; return !p; });
      if (tirados) {
        sh.getRange(2, 1, n, CAB_P_RESP.length).clearContent();
        if (ficam.length) {
          var rg = sh.getRange(2, 1, ficam.length, CAB_P_RESP.length); rg.setNumberFormat('@'); sh.getRange(2, 8, ficam.length, 1).setNumberFormat('#,##0.00');
          rg.setValues(ficam.map(function (l) { return l.map(function (v, c) { return c === 7 ? (v === '' ? '' : Number(v)) : String(v); }); }));
        }
      }
    }
    var shS = abaPesquisa_(ABA_P_SEMANAS, CAB_P_SEMANAS), ls = linhasAba_(shS);
    var semP = ls.filter(function (l) { return l[8] !== 'PARCEIRO'; }); itens = ls.length - semP.length;
    if (itens) gravarAbaPesquisa_(shS, CAB_P_SEMANAS, semP);
    return { precos: tirados, itens: itens };
  } finally { lock.releaseLock(); }
}

function obterVariacaoParceiro(token) {
  usuarioDoPasse_(token);
  var sh = planilhaPesquisa_().getSheetByName(ABA_P_VAR);
  if (!sh) return [];
  return linhasAba_(sh).map(function (l) { return { data: l[0], ant: l[1], conc: l[2], precos: numBR_(l[3]), comCod: numBR_(l[4]), comum: numBR_(l[5]), subiram: numBR_(l[6]), cairam: numBR_(l[7]), iguais: numBR_(l[8]), variacao: numBR_(l[9]), novos: numBR_(l[10]), sairam: numBR_(l[11]) }; });
}

// Complemento das segundas: para cada concorrente, o preço mais atual do Mazargão (arquivo com data até o domingo
// daquela semana) dos produtos da segunda. Só de produtos com de-para confirmado.
// → { concorrente: { cód da segunda: { preco: '24,99', data: 'aaaa-mm-dd', desc } } }
function parceiroDaSegunda(token, seg) {
  usuarioDoPasse_(token);
  validarSegunda_(seg);
  var sh = planilhaPesquisa_().getSheetByName(ABA_P_MAZ);
  if (!sh) return {};
  var ate = somarDias_(seg, 6), itens = itensDaSegunda_(seg), naSeg = {}, doItem = {};
  itens.forEach(function (i) { naSeg[i.cod] = true; });
  linhasAba_(abaPesquisa_(ABA_P_LISTA, CAB_P_LISTA)).forEach(function (l) { if (l[1] && naSeg[l[0]]) doItem[l[1]] = l[0]; });
  var dp = codsDoDePara_(), out = {};
  linhasAba_(sh).forEach(function (l) {
    if (!l[0] || l[0] > ate) return;
    var cods = dp[l[1]]; if (!cods) return;
    var p = numBR_(l[7]); if (!(p > 0)) return;
    cods.forEach(function (c) {
      var alvo = naSeg[c] ? c : doItem[c]; if (!alvo) return;
      var o = out[l[6]] || (out[l[6]] = {}), v = o[alvo];
      if (!v || l[0] > v.data || (l[0] === v.data && p < v.n)) o[alvo] = { n: p, preco: l[7], data: l[0], desc: l[4] };
    });
  });
  return out;
}

function gravarRespostas_(p, respostas) {
  {
    var itens = {}; itensDaSegunda_(p.seg).forEach(function (i) { itens[i.cod] = i; });
    var sh = abaPesquisa_(ABA_P_RESP, CAB_P_RESP);
    var linhas = linhasAba_(sh), indice = {};
    linhas.forEach(function (l, i) { if (l[0] === p.seg && l[1] === p.conc) indice[l[2]] = i; });
    var agora = agoraPesquisa_(), novas = [], posNova = {}, atualizar = {};
    (respostas || []).forEach(function (r) {
      var it = itens[String(r.cod)]; if (!it) return; // só produtos desta segunda
      var preco = r.nt ? '' : (r.preco === '' || r.preco == null || isNaN(Number(r.preco)) ? '' : Math.round(Number(r.preco) * 100) / 100);
      var obs = String(r.obs || '').slice(0, 500).replace(/^[=+\-@]/, "'$&"); // texto nunca vira fórmula
      var linha = [p.seg, p.conc, it.cod, it.ean, it.desc, it.grupo, r.nt ? 'SIM' : '', preco, obs, agora];
      if (indice[it.cod] !== undefined) atualizar[indice[it.cod]] = linha; // grava tudo de uma vez no fim
      else if (posNova[it.cod] !== undefined) novas[posNova[it.cod]] = linha; // mesmo produto duas vezes no envio
      else { posNova[it.cod] = novas.length; novas.push(linha); }
    });
    var idx = Object.keys(atualizar).map(Number).sort(function (a, b) { return a - b; });
    if (idx.length) {
      // um bloco só, da 1ª à última linha alterada; as linhas do meio que não mudaram são regravadas iguais
      var de = idx[0], ate = idx[idx.length - 1], blocoRg = sh.getRange(de + 2, 1, ate - de + 1, CAB_P_RESP.length);
      var bloco = blocoRg.getValues().map(function (l, k) { return atualizar[de + k] || l.map(function (v, c) { return c === 7 ? (v === '' ? '' : Number(v)) : (v instanceof Date ? linhas[de + k][c] : String(v)); }); });
      blocoRg.setNumberFormat('@'); sh.getRange(de + 2, 8, ate - de + 1, 1).setNumberFormat('#,##0.00');
      blocoRg.setValues(bloco);
    }
    if (novas.length) {
      var ini = sh.getLastRow() + 1;
      sh.getRange(ini, 1, novas.length, CAB_P_RESP.length).setNumberFormat('@');
      sh.getRange(ini, 8, novas.length, 1).setNumberFormat('#,##0.00');
      sh.getRange(ini, 1, novas.length, CAB_P_RESP.length).setValues(novas);
    }
    return agora;
  }
}
