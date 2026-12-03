/**
 * TICKET MÉDIO — lê o relatório de CLIENTES que chega POR E-MAIL DE HORA EM HORA e guarda, por loja, quantos clientes (cupons) e quanto vendeu até cada hora.
 *
 * E-mail procurado:  assunto "INTEL MERCADO - RELATORIO DE CLIENTES - HOJE"  (anexo "INTEL.COMERCIAL - VENDAS POR CLIENTE E CUPOM - 18_11_2026 09_56_41.xlsx").
 * O anexo tem uma linha por cupom (NUM_LOJA, NOME_CLIENTE, NUM_NOTA_CUPOM, VALOR_NOTA) e é ACUMULADO do dia até a hora em que foi gerado.
 * O nome do cliente é ignorado: a rotina só CONTA os cupons (= clientes) e SOMA o valor, por loja.
 *
 * O que a rotina faz (atualizarTicketMedio), só no mesmo horário da venda hoje (VH.HORA_INI às VH.HORA_FIM):
 *   1. Procura os e-mails desse assunto. Se não há nenhum, termina.
 *   2. Para cada e-mail, do mais antigo ao mais novo, ACRESCENTA no fim da aba  TICKET MEDIO  uma linha por loja:
 *        DATA | HORA | LOJA | CLIENTES (acumulado) | VENDA (acumulada) | TICKET MEDIO (venda ÷ clientes)
 *   3. LIMPA a aba no primeiro relatório do dia seguinte (igual à aba VENDA HOJE). Antes disso, cada relatório também é guardado na aba
 *      TICKET MEDIO HISTORICO (DATA | HORA | LOJA | CLIENTES ACUMULADOS | VENDA ACUMULADA), que mantém os últimos VH.DIAS_GUARDAR dias
 *      para comparar com o mesmo horário da semana passada e calcular a média por hora.
 *   4. Só depois de gravar com sucesso, manda para a LIXEIRA o e-mail lido. E-mails de outros assuntos nunca são tocados.
 *
 * Depende de  ImportarBase.gs  (leitura do .xlsx)  e de  VendaHoje.gs  (horário, nome da loja, configuração VH) — os dois já estão no projeto.
 *
 * COMO ATIVAR (uma vez): rode  configurarGatilhoTicketMedio  e aceite as permissões. Para testar na hora (inclusive fora do horário): atualizarTicketMedioAgora.
 * Se algum relatório já foi para a lixeira: recuperarTicketMedioDaLixeira.
 */

var TM = {
  ASSUNTO: 'INTEL MERCADO - RELATORIO DE CLIENTES - HOJE',
  ABA: 'TICKET MEDIO',
  ABA_HIST: 'TICKET MEDIO HISTORICO',
  DIAS_BUSCA: 2,
  CABECALHO: ['DATA', 'HORA', 'LOJA', 'CLIENTES', 'VENDA', 'TICKET MEDIO']
};

/** Confere se este arquivo e os que ele usa estão inteiros (uma cópia antiga esquecida no projeto causa erros estranhos). */
function tmVerificarCopia_() {
  if (typeof VH === 'undefined' || typeof vhHoraDoArquivo_ !== 'function' || typeof vhNomeLoja_ !== 'function' || typeof vhSlot_ !== 'function') {
    throw new Error('Falta o arquivo VendaHoje.gs (atualizado) no projeto: o Ticket Médio usa funções dele.');
  }
  if (typeof impLerXlsx_ !== 'function' || typeof impNum_ !== 'function') throw new Error('Falta o arquivo ImportarBase.gs no projeto.');
  if (!TM.CABECALHO || TM.CABECALHO.length !== 6) throw new Error('Há uma cópia ANTIGA do TicketMedio.gs no projeto. Apague TUDO do arquivo (Ctrl+A, Delete) e cole só o arquivo novo, uma vez.');
}

function atualizarTicketMedioAgora(e) { exigirEditorOuGatilho_(e); atualizarTicketMedio_(true); }

/** Roda a cada 10 min (gatilho): acrescenta na aba TICKET MEDIO os relatórios novos e apaga os e-mails já usados. */
function atualizarTicketMedio(e) {
  exigirEditorOuGatilho_(e);
  atualizarTicketMedio_(false);
}
function atualizarTicketMedio_(forcar) {
  tmVerificarCopia_();
  if (forcar !== true && !vhDentroDoHorario_()) { Logger.log('Fora do horário (' + VH.HORA_INI + 'h às ' + VH.HORA_FIM + 'h): nada a fazer. Para testar agora, rode atualizarTicketMedioAgora.'); return; }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { Logger.log('Já existe uma atualização em andamento.'); return; }
  try {
    var achados = tmBuscarRelatorios_('caixa', TM.DIAS_BUSCA);
    tmApagarAvisos_(achados.avisos);
    if (!achados.itens.length) { Logger.log('Nenhum relatório "' + TM.ASSUNTO + '" novo na caixa. ' + tmResumoDiag_(achados.diag)); return; }
    tmProcessarItens_(achados.itens, true);
  } finally {
    trava.releaseLock();
  }
}

/** Lê de novo os relatórios dos últimos dias (4 por padrão), na caixa ou na lixeira, e completa a aba e o histórico. Não apaga nada. */
function recuperarTicketMedioDaLixeira(dias) {
  exigirEditorOuGatilho_(dias);
  tmVerificarCopia_();
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { Logger.log('Já existe uma atualização em andamento.'); return; }
  try {
    var achados = tmBuscarRelatorios_('tudo', (typeof dias === 'number' && dias > 0) ? dias : 4);
    Logger.log(tmResumoDiag_(achados.diag));
    if (!achados.itens.length) { Logger.log('Nenhum relatório "' + TM.ASSUNTO + '" encontrado nesse período.'); return; }
    tmProcessarItens_(achados.itens, false);
  } finally {
    trava.releaseLock();
  }
}

function tmResumoDiag_(d) {
  return 'Conversas encontradas: ' + d.threads + ' · mensagens olhadas: ' + d.msgs + ' · de outro assunto: ' + d.outroAssunto + ' · sem anexo .xlsx: ' + d.semAnexo + ' · relatórios com anexo: ' + d.relatorios;
}

function tmApagarAvisos_(avisos) {
  if (!VH.APAGAR_AVISOS || !avisos || !avisos.length) return;
  var n = 0;
  avisos.forEach(function (m) { try { m.moveToTrash(); n++; } catch (e) {} });
  if (n) Logger.log('Avisos de "nova geração programada" enviados para a lixeira: ' + n);
}

/** Rode UMA vez: cria o gatilho que confere o e-mail a cada 10 minutos. */
function configurarGatilhoTicketMedio(e) {
  exigirEditorOuGatilho_(e);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'atualizarTicketMedio') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('atualizarTicketMedio').timeBased().everyMinutes(10).create();
  Logger.log('Gatilho criado: atualizarTicketMedio a cada 10 minutos.');
}

/** Procura os e-mails do assunto CLIENTES (cada mensagem é olhada sozinha). modo 'caixa': fora da lixeira · 'tudo': inclusive a lixeira. */
function tmBuscarRelatorios_(modo, dias) {
  var alvo = impSemAcento_(TM.ASSUNTO);
  var consulta = (modo === 'tudo' ? 'in:anywhere ' : '') + 'subject:"' + TM.ASSUNTO + '" newer_than:' + dias + 'd';
  var threads = GmailApp.search(consulta, 0, 100);
  var itens = [], avisos = [], diag = { threads: threads.length, msgs: 0, outroAssunto: 0, semAnexo: 0, relatorios: 0 };
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      diag.msgs++;
      if (impSemAcento_(m.getSubject()) !== alvo) { diag.outroAssunto++; return; }
      if (modo !== 'tudo' && m.isInTrash()) return;
      var anexos = [];
      try { anexos = m.getAttachments({ includeInlineImages: false, includeAttachments: true }).filter(function (a) { return /\.xlsx$/i.test(a.getName()); }); } catch (e) {}
      if (!anexos.length) {
        diag.semAnexo++;
        if (modo !== 'tudo') { try { if (impSemAcento_(m.getPlainBody()).indexOf('GERACAO ESTA PROGRAMADA') >= 0) avisos.push(m); } catch (e) {} }
        return;
      }
      diag.relatorios++;
      itens.push({ msg: m, data: m.getDate().getTime(), anexo: anexos[0], nome: anexos[0].getName() });
    });
  });
  itens.sort(function (a, b) { return a.data - b.data; });
  return { itens: itens, avisos: avisos, diag: diag };
}

/**
 * Lê o anexo (matriz do xlsx) e CONTA os cupons e SOMA o valor por loja. Ignora o nome do cliente.
 * Cada cupom (loja + número) conta uma vez; cupom com valor zero ou negativo não conta como cliente.
 * Devolve { lojas: { "Meu Prata 14": { n, v } }, cupons, total }.
 */
function tmResumirGrade_(grade) {
  var cab = -1, ix = {};
  for (var r = 0; r < Math.min(grade.length, 10) && cab < 0; r++) {
    var t = (grade[r] || []).map(impSemAcento_);
    var iL = t.indexOf('NUM_LOJA'), iV = t.indexOf('VALOR_NOTA');
    if (iL >= 0 && iV >= 0) { cab = r; ix = { l: iL, v: iV, c: t.indexOf('NUM_NOTA_CUPOM') }; }
  }
  if (cab < 0) throw new Error('o anexo não tem as colunas NUM_LOJA e VALOR_NOTA (veja se é o relatório certo)');
  var lojas = {}, vistos = {}, cupons = 0, total = 0;
  for (var i = cab + 1; i < grade.length; i++) {
    var l = grade[i];
    if (!l) continue;
    var nome = vhNomeLoja_(l[ix.l]);
    var valor = impNum_(l[ix.v]);
    if (!nome || !(valor > 0)) continue;
    if (ix.c >= 0 && l[ix.c] !== undefined && l[ix.c] !== '') {
      var chave = nome + '|' + l[ix.c];
      if (vistos[chave]) continue;
      vistos[chave] = true;
    }
    var o = lojas[nome] = lojas[nome] || { n: 0, v: 0 };
    o.n++; o.v += valor; cupons++; total += valor;
  }
  return { lojas: lojas, cupons: cupons, total: Math.round(total * 100) / 100 };
}

/** Lê cada e-mail (do mais antigo ao mais novo), grava na aba do dia e no histórico e, se pedido, manda o e-mail para a lixeira. */
function tmProcessarItens_(itens, apagar) {
  var t0 = Date.now(), LIMITE_MS = 4.5 * 60 * 1000;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = tmPrepararAba_(ss), hist = tmPrepararHist_(ss), chaves = tmChavesHist_(hist);
  var tz = Session.getScriptTimeZone();
  var anexados = 0, repetidos = 0, apagados = 0, falhas = 0, guardados = 0, restantes = 0, ultimo = '';

  itens.forEach(function (it) {
    if (Date.now() - t0 > LIMITE_MS) { restantes++; return; }
    try {
      var quando = vhHoraDoArquivo_(it.nome);
      var chaveArq = quando ? vhChaveDoQuando_(quando) : '';
      if (chaveArq && chaves[chaveArq]) {                                // esta hora já está no histórico
        repetidos++;
        if (apagar) { try { it.msg.moveToTrash(); apagados++; } catch (e) {} }
        return;
      }
      var res = tmResumirGrade_(impLerXlsx_(it.anexo));
      if (!res.cupons) throw new Error('o anexo não trouxe nenhum cupom');
      quando = quando || Utilities.formatDate(new Date(it.data), tz, 'dd/MM/yyyy HH:mm');
      var linhas = tmLinhas_(res, quando);
      if (tmAnexarDia_(aba, linhas) === 'anexado') { anexados++; ultimo = quando; } else { repetidos++; }
      if (tmGuardarHist_(hist, linhas, chaves) === 'guardado') guardados++;
      if (apagar) { try { it.msg.moveToTrash(); apagados++; } catch (e) { Logger.log('Não consegui apagar um e-mail: ' + e); } }
    } catch (erroItem) {
      falhas++;
      Logger.log('Não consegui ler "' + it.nome + '": ' + erroItem + (apagar ? ' (o e-mail foi mantido na caixa)' : ''));
    }
  });

  if (guardados) tmPodarHist_(hist);
  try { CacheService.getScriptCache().remove('tm_payload'); } catch (e) {}
  SpreadsheetApp.flush();
  Logger.log('Ticket médio: ' + anexados + ' relatório(s) na aba do dia' + (ultimo ? ' (último: ' + ultimo + ')' : '') + ' · ' + guardados + ' no histórico · já existentes: ' + repetidos +
    (apagar ? ' · e-mails para a lixeira: ' + apagados : '') + (falhas ? ' · com falha: ' + falhas : ''));
  if (restantes) Logger.log('ATENÇÃO: acabou o tempo antes de ler ' + restantes + ' relatório(s). Rode de novo para continuar (o que já foi lido é pulado).');
}

/** Monta as linhas [data, hora, loja, clientes, venda, ticket] de um relatório (uma por loja). */
function tmLinhas_(res, quando) {
  var m = String(quando).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) throw new Error('hora do relatório não reconhecida: ' + quando);
  var data = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10)), hora = m[4] + ':' + m[5];
  return Object.keys(res.lojas).sort().map(function (loja) {
    var o = res.lojas[loja], v = Math.round(o.v * 100) / 100;
    return [data, hora, loja, o.n, v, o.n > 0 ? Math.round((v / o.n) * 100) / 100 : 0];
  });
}

// ---- aba do dia ----
function tmPrepararAba_(ss) {
  var aba = ss.getSheetByName(TM.ABA) || ss.insertSheet(TM.ABA);
  var cab = aba.getLastRow() >= 1 ? String(aba.getRange(1, 6).getValue()) : '';
  if (cab !== 'TICKET MEDIO') {
    aba.clearContents();
    aba.getRange(1, 1, 1, TM.CABECALHO.length).setValues([TM.CABECALHO]);
    aba.setFrozenRows(1);
  }
  return aba;
}

/** Acrescenta as linhas de UM relatório no fim da aba. Data nova = limpa o dia anterior. Hora repetida/antiga = ignora. */
function tmAnexarDia_(aba, linhas) {
  var w = TM.CABECALHO.length, dn = impDataNum_(linhas[0][0]), hora = String(linhas[0][1]);
  var ult = aba.getLastRow();
  if (ult >= 2) {
    var u = aba.getRange(ult, 1, 1, w).getValues()[0];
    var dUlt = impDataNum_(u[0]), hUlt = String(u[1] || '');
    if (dn < dUlt) return 'ignorado';
    if (dn === dUlt && hora <= hUlt) return 'ignorado';
    if (dn > dUlt) {                                    // 1º relatório do dia seguinte: limpa o dia anterior
      aba.getRange(2, 1, Math.max(aba.getMaxRows() - 1, 1), w).clearContent();
      ult = 1;
    }
  }
  var n = linhas.length, ini = ult + 1;
  if (aba.getMaxRows() < ini + n - 1) aba.insertRowsAfter(aba.getMaxRows(), ini + n - 1 - aba.getMaxRows());
  aba.getRange(ini, 1, n, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(ini, 2, n, 1).setNumberFormat('@');
  aba.getRange(ini, 4, n, 1).setNumberFormat('#,##0');
  aba.getRange(ini, 5, n, 2).setNumberFormat('#,##0.00');
  aba.getRange(ini, 1, n, w).setValues(linhas);
  return 'anexado';
}

// ---- histórico ----
function tmPrepararHist_(ss) {
  var aba = ss.getSheetByName(TM.ABA_HIST) || ss.insertSheet(TM.ABA_HIST);
  if (aba.getLastRow() < 1) {
    aba.getRange(1, 1, 1, 5).setValues([['DATA', 'HORA', 'LOJA', 'CLIENTES ACUMULADOS', 'VENDA ACUMULADA']]);
    aba.setFrozenRows(1);
  }
  return aba;
}
function tmChavesHist_(aba) {
  var chaves = {}, ult = aba.getLastRow();
  if (ult < 2) return chaves;
  var ini = Math.max(2, ult - 6000 + 1);
  aba.getRange(ini, 1, ult - ini + 1, 2).getValues().forEach(function (l) { chaves[impDataNum_(l[0]) + '|' + String(l[1])] = true; });
  return chaves;
}
function tmGuardarHist_(aba, linhas, chaves) {
  var chave = impDataNum_(linhas[0][0]) + '|' + String(linhas[0][1]);
  if (chaves[chave]) return 'repetido';
  var rows = linhas.map(function (l) { return [l[0], l[1], l[2], l[3], l[4]]; });
  var ini = aba.getLastRow() + 1;
  if (aba.getMaxRows() < ini + rows.length - 1) aba.insertRowsAfter(aba.getMaxRows(), ini + rows.length - 1 - aba.getMaxRows());
  aba.getRange(ini, 1, rows.length, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(ini, 2, rows.length, 1).setNumberFormat('@');
  aba.getRange(ini, 4, rows.length, 1).setNumberFormat('#,##0');
  aba.getRange(ini, 5, rows.length, 1).setNumberFormat('#,##0.00');
  aba.getRange(ini, 1, rows.length, 5).setValues(rows);
  chaves[chave] = true;
  return 'guardado';
}
/** Apaga do histórico os dias mais antigos que VH.DIAS_GUARDAR (uma vez por dia). */
function tmPodarHist_(aba) {
  var ult = aba.getLastRow();
  if (ult < 2) return;
  var props = PropertiesService.getScriptProperties();
  var hojeNum = String(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd'));
  if (props.getProperty('TM_PODA_DIA') === hojeNum) return;
  var datas = aba.getRange(2, 1, ult - 1, 1).getValues(), maior = 0;
  datas.forEach(function (l) { var d = impDataNum_(l[0]); if (d > maior) maior = d; });
  var corte = vhDataNumMenos_(maior, VH.DIAS_GUARDAR), n = 0;
  while (n < datas.length && impDataNum_(datas[n][0]) < corte) n++;
  if (n > 0) aba.deleteRows(2, n);
  props.setProperty('TM_PODA_DIA', hojeNum);
}
/** Histórico de hoje e do mesmo dia da semana passada: [hora, loja, clientes, venda]. */
function tmLerHistorico_(ss, dataNum) {
  var out = { hist: [], histSp: [] };
  var aba = ss.getSheetByName(TM.ABA_HIST);
  if (!aba || aba.getLastRow() < 2 || !dataNum) return out;
  var sp = vhDataNumMenos_(dataNum, 7), ult = aba.getLastRow(), tam = 6000, ini = 2;
  while (true) {
    ini = Math.max(2, ult - tam + 1);
    if (ini === 2 || impDataNum_(aba.getRange(ini, 1).getValue()) < sp) break;
    tam *= 2;
  }
  aba.getRange(ini, 1, ult - ini + 1, 5).getValues().forEach(function (l) {
    var dn = impDataNum_(l[0]);
    if (dn !== dataNum && dn !== sp) return;
    var linha = [String(l[1]), String(l[2]), Number(l[3]) || 0, Number(l[4]) || 0];
    (dn === dataNum ? out.hist : out.histSp).push(linha);
  });
  return out;
}

/**
 * Devolve para o dashboard os clientes e a venda dos cupons de hoje:
 *   hist:   [hora, loja, clientes acumulados, venda acumulada] de cada relatório de hoje
 *   histSp: o mesmo do mesmo dia da semana passada
 */
function getTicketMedio_() {
  try {
    var cache = CacheService.getScriptCache();
    try { var c = cache.get('tm_payload'); if (c) return JSON.parse(c); } catch (e) {}
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var aba = ss.getSheetByName(TM.ABA);
    if (!aba || aba.getLastRow() < 2) return { existe: false, hist: [], histSp: [] };
    var v = aba.getRange(2, 1, aba.getLastRow() - 1, 6).getValues(), dataNum = 0, ultimaHora = '';
    v.forEach(function (l) { var dn = impDataNum_(l[0]); if (dn > dataNum) dataNum = dn; });
    var hist = [];
    v.forEach(function (l) {
      if (impDataNum_(l[0]) !== dataNum) return;
      var h = String(l[1] || ''); if (h > ultimaHora) ultimaHora = h;
      hist.push([h, String(l[2]), Number(l[3]) || 0, Number(l[4]) || 0]);
    });
    var histSp = [];
    try {
      var h = tmLerHistorico_(ss, dataNum);
      if (h.hist.length) hist = h.hist;
      histSp = h.histSp;
    } catch (e) { Logger.log('Histórico de clientes não lido: ' + e); }
    var d = String(dataNum);
    var payload = { existe: true, dataNum: dataNum, atualizadoEm: d.substr(6, 2) + '/' + d.substr(4, 2) + '/' + d.substr(0, 4) + ' ' + ultimaHora, hist: hist, histSp: histSp };
    try { cache.put('tm_payload', JSON.stringify(payload), 45); } catch (e) {}
    return payload;
  } catch (erro) {
    throw new Error('Erro ao ler a aba TICKET MEDIO: ' + erro.message);
  }
}

/**
 * Média por hora de clientes e venda dos cupons, por loja, nos dias COMPLETOS do histórico (último relatório do dia às 21h ou depois).
 * diaSemana: 0 = domingo ... 6 = sábado; -1 (ou vazio) = todos os dias.
 * Devolve { dia, nDias, dias, slots, lojas, linhas: [[hora, iLoja, média de clientes NA hora, média de clientes acumulada, média de venda NA hora, média de venda acumulada]] }
 */
function getPerfilTicket_(diaSemana) {
  try {
    var dia = (diaSemana === null || diaSemana === undefined || diaSemana === '') ? -1 : Number(diaSemana);
    if (isNaN(dia) || dia < -1 || dia > 6) dia = -1;
    var cache = CacheService.getScriptCache(), chave = 'tm_perfil_' + dia;
    try { var c = cache.get(chave); if (c) return JSON.parse(c); } catch (e) {}
    var vazio = { ok: true, dia: dia, nDias: 0, dias: [], slots: [], lojas: [], linhas: [] };
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TM.ABA_HIST);
    if (!aba || aba.getLastRow() < 2) return vazio;

    var dias = {}, lojasSet = {};
    aba.getRange(2, 1, aba.getLastRow() - 1, 5).getValues().forEach(function (l) {
      var dn = impDataNum_(l[0]), slot = vhSlot_(l[1]);
      if (!dn || slot < 0) return;
      var loja = String(l[2]); lojasSet[loja] = true;
      var d = dias[dn] = dias[dn] || { slots: {}, max: 0 };
      (d.slots[slot] = d.slots[slot] || {})[loja] = [Number(l[3]) || 0, Number(l[4]) || 0];
      if (slot > d.max) d.max = slot;
    });
    var usados = Object.keys(dias).map(Number).sort(function (a, b) { return a - b; }).filter(function (dn) {
      if (dias[dn].max < 21) return false;
      if (dia < 0) return true;
      var s = String(dn);
      return new Date(parseInt(s.substr(0, 4), 10), parseInt(s.substr(4, 2), 10) - 1, parseInt(s.substr(6, 2), 10)).getDay() === dia;
    });
    if (!usados.length) { try { cache.put(chave, JSON.stringify(vazio), 600); } catch (e) {} return vazio; }

    var lojas = Object.keys(lojasSet).sort(), todos = {};
    usados.forEach(function (dn) { Object.keys(dias[dn].slots).forEach(function (s) { todos[s] = true; }); });
    var slots = Object.keys(todos).map(Number).sort(function (a, b) { return a - b; });
    var soma = {};                                          // chave slot|loja -> [clientes na hora, clientes acum, venda na hora, venda acum]
    usados.forEach(function (dn) {
      var prev = {};
      lojas.forEach(function (lj) { prev[lj] = [0, 0]; });
      slots.forEach(function (sl) {
        var s = dias[dn].slots[sl];
        lojas.forEach(function (lj) {
          var a = (s && s[lj]) ? s[lj] : prev[lj], c = Math.max(a[0], prev[lj][0]), vv = Math.max(a[1], prev[lj][1]);
          var k = sl + '|' + lj, z = soma[k] = soma[k] || [0, 0, 0, 0];
          z[0] += c - prev[lj][0]; z[1] += c; z[2] += vv - prev[lj][1]; z[3] += vv;
          prev[lj] = [c, vv];
        });
      });
    });
    var n = usados.length, linhas = [];
    slots.forEach(function (sl) {
      lojas.forEach(function (lj, i) {
        var z = soma[sl + '|' + lj];
        linhas.push([sl, i, Math.round((z[0] / n) * 10) / 10, Math.round((z[1] / n) * 10) / 10, Math.round(z[2] / n), Math.round(z[3] / n)]);
      });
    });
    var payload = { ok: true, dia: dia, nDias: n, dias: usados, slots: slots, lojas: lojas, linhas: linhas };
    try { cache.put(chave, JSON.stringify(payload), 1800); } catch (e) {}
    return payload;
  } catch (erro) {
    throw new Error('Erro ao calcular o perfil de clientes: ' + erro.message);
  }
}
