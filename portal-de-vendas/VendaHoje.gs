/**
 * VENDA HOJE — lê o relatório que chega POR E-MAIL DE HORA EM HORA e mostra a venda do dia, hora a hora.
 *
 * E-mail procurado:  assunto "INTEL MERCADO - RELATORIO DE VENDA POR DIVISAO - HOJE"  (anexo "10561 - VENDAS POR DIVISAO - ....xlsx"),
 * o mesmo formato do relatório da manhã, mas só com o dia de hoje (venda ACUMULADA até a hora em que o relatório foi gerado).
 *
 * O que a rotina faz (atualizarVendaHoje), só das 07h às 22h:
 *   1. Procura os e-mails desse assunto. Se não há nenhum, termina (não gasta nada).
 *   2. Para cada e-mail, do mais antigo ao mais novo, ACRESCENTA o relatório no fim da aba  VENDA HOJE  (mesmas colunas A..O da BASE DE VENDA,
 *      mais P = loja final e Q = HORA do relatório). A aba vai guardando uma "foto" por hora; a última foto é a venda de agora e o conjunto
 *      das fotos é a evolução hora a hora.
 *   3. LIMPA a aba no primeiro relatório do dia seguinte (quando chega um relatório de data nova, o dia anterior é apagado e começa um novo).
 *      Antes de limpar, cada relatório também é guardado de forma resumida (loja x setor x hora) na aba  VENDA HOJE HISTORICO, que mantém
 *      os últimos dias (VH.DIAS_GUARDAR) para comparar a venda de hoje com o MESMO HORÁRIO do mesmo dia da semana passada.
 *   4. Só depois de gravar com sucesso, manda para a LIXEIRA o e-mail que foi lido (para não encher a caixa).
 *      A lixeira do Gmail se esvazia sozinha em 30 dias. E-mails de outros assuntos nunca são tocados.
 *
 * A tela "Venda Hoje" do dashboard e o carrossel da tela inicial do Portal leem essa aba pela função getVendaHoje_().
 *
 * COMO ATIVAR (uma vez):
 *   - Este arquivo depende do  ImportarBase.gs  (já está no projeto).
 *   - Rode  configurarGatilhoVendaHoje  no editor e aceite as permissões (o script também apaga e-mails): ele cria a verificação a cada 10 minutos.
 *   - Para testar na hora (inclusive fora do horário): rode  atualizarVendaHojeAgora.
 *   - Se algum relatório já foi para a lixeira antes (ex.: versão antiga que só guardava o último), rode  recuperarVendaHojeDaLixeira  uma vez:
 *     ela lê de novo os e-mails da lixeira (a lixeira guarda por 30 dias) e completa a aba e o histórico.
 */

var VH = {
  HORA_INI: 7,     // a venda de hoje só é atualizada a partir das 07:00...
  HORA_FIM: 22,    // ...até as 22:59 (a última hora cheia é a das 22h). Fora disso a rotina não faz nada.
  ASSUNTO: 'INTEL MERCADO - RELATORIO DE VENDA POR DIVISAO - HOJE',
  ABA: 'VENDA HOJE',
  ABA_HIST: 'VENDA HOJE HISTORICO',   // resumo por loja x setor x hora, guarda vários dias
  DIAS_GUARDAR: 70,                   // quantos dias o histórico mantém (precisa de 8 ou mais para comparar com a semana passada)
  DIAS_BUSCA: 2,
  APAGAR_AVISOS: true,                // também manda para a lixeira os avisos "Uma nova geração está programada para..." (mesmo assunto, sem anexo)
  COL_HORA: 17,    // coluna Q: hora do relatório ("17:37")
  CABECALHO: ['LOJA', 'DESCRICAO', 'DT MOV', 'VALOR', 'LUCRO', 'TT CANC', 'MÊS', 'ANO', 'LOJA', 'ENCARREDADO', '% LUCRO', 'DIVISÃO', 'VERIFICAÇÃO', 'DIA DA SEMANA', 'STATUS', 'LOJA FINAL', 'HORA']
};

/** Confere se o arquivo foi colado inteiro e sozinho: uma cópia antiga esquecida no projeto deixa a configuração VH incompleta. */
function vhVerificarCopia_() {
  if (typeof VH === 'undefined' || VH.COL_HORA !== 17 || !VH.ABA_HIST || !VH.CABECALHO || VH.CABECALHO.length !== 17) {
    throw new Error('Há uma cópia ANTIGA do VendaHoje.gs no projeto (a configuração VH está incompleta). Abra o arquivo, apague TUDO (Ctrl+A, Delete) e cole só o arquivo novo, uma vez. Se houver outro arquivo de venda hoje na lista da esquerda, apague-o.');
  }
}

/** Está dentro do horário em que a venda de hoje é atualizada (07h às 22h)? */
function vhDentroDoHorario_() {
  var h = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'H'));
  return h >= VH.HORA_INI && h <= VH.HORA_FIM;
}

/** Para testar fora do horário: atualiza agora, ignorando a janela das 07h às 22h. */
function atualizarVendaHojeAgora(e) { exigirEditorOuGatilho_(e); atualizarVendaHoje_(true); }

/** Roda a cada 10 min (gatilho): acrescenta na aba VENDA HOJE os relatórios novos e apaga os e-mails já usados. Só das 07h às 22h. */
function atualizarVendaHoje(e) {
  exigirEditorOuGatilho_(e);
  atualizarVendaHoje_(false);
}
function atualizarVendaHoje_(forcar) {
  if (forcar !== true && !vhDentroDoHorario_()) { Logger.log('Fora do horário (' + VH.HORA_INI + 'h às ' + VH.HORA_FIM + 'h): nada a fazer. Para testar agora, rode atualizarVendaHojeAgora.'); return; }
  vhVerificarCopia_();
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { Logger.log('Já existe uma atualização em andamento.'); return; }
  try {
    var achados = vhBuscarRelatorios_('caixa', VH.DIAS_BUSCA);
    vhApagarAvisos_(achados.avisos);
    if (!achados.itens.length) { Logger.log('Nenhum relatório "' + VH.ASSUNTO + '" novo na caixa. ' + vhResumoDiag_(achados.diag)); return; }
    vhProcessarItens_(achados.itens, true);
  } finally {
    trava.releaseLock();
  }
}

/**
 * Rode uma vez se faltarem horas: lê de novo os relatórios HOJE dos últimos dias (4 por padrão, ou o número que você passar),
 * estejam na lixeira ou na caixa, e completa a aba e o histórico. Não apaga nada e não repete hora que já existe.
 * Se o tempo do Apps Script acabar antes de ler tudo, rode de novo: o que já foi lido é pulado.
 */
function recuperarVendaHojeDaLixeira(dias) {
  exigirEditorOuGatilho_(dias);
  vhVerificarCopia_();
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) { Logger.log('Já existe uma atualização em andamento.'); return; }
  try {
    var achados = vhBuscarRelatorios_('tudo', (typeof dias === 'number' && dias > 0) ? dias : 4);
    Logger.log(vhResumoDiag_(achados.diag));
    if (!achados.itens.length) { Logger.log('Nenhum relatório "' + VH.ASSUNTO + '" encontrado (nem na lixeira, nem na caixa) nesse período.'); return; }
    vhProcessarItens_(achados.itens, false);
  } finally {
    trava.releaseLock();
  }
}

function vhResumoDiag_(d) {
  if (!d) return '(sem diagnóstico: o projeto tem OUTRA cópia antiga do VendaHoje.gs; apague a cópia velha e deixe só uma)';
  return 'Conversas encontradas: ' + d.threads + ' · mensagens olhadas: ' + d.msgs + ' · de outro assunto: ' + d.outroAssunto + ' · sem anexo .xlsx: ' + d.semAnexo + ' · relatórios com anexo: ' + d.relatorios;
}

/** Manda para a lixeira os avisos "Uma nova geração está programada..." (mesmo assunto, sem relatório): só atrapalham a caixa. */
function vhApagarAvisos_(avisos) {
  if (!VH.APAGAR_AVISOS || !avisos || !avisos.length) return;
  var n = 0;
  avisos.forEach(function (m) { try { m.moveToTrash(); n++; } catch (e) {} });
  if (n) Logger.log('Avisos de "nova geração programada" enviados para a lixeira: ' + n);
}

/** "14/11/2026 17:37" -> "20261114|17:37" (mesma chave do histórico) */
function vhChaveDoQuando_(quando) {
  var m = String(quando).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  return m ? parseInt(m[3] + m[2] + m[1], 10) + '|' + m[4] + ':' + m[5] : '';
}

/** Lê cada e-mail (do mais antigo ao mais novo), acrescenta na aba do dia e no histórico, e (se pedido) manda o e-mail para a lixeira. */
function vhProcessarItens_(itens, apagar) {
  var t0 = Date.now(), LIMITE_MS = 4.5 * 60 * 1000;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var divisoes = vhMapaDivisoes_(ss);
  var aba = vhPrepararAba_(ss);
  var hist = vhPrepararHist_(ss);
  var chaves = vhChavesHist_(hist);
  var tz = Session.getScriptTimeZone();
  var anexados = 0, repetidos = 0, apagados = 0, falhas = 0, guardados = 0, restantes = 0, ultimo = '', avisos = [];

  itens.forEach(function (it) {
    if (Date.now() - t0 > LIMITE_MS) { restantes++; return; }          // evita estourar o limite de tempo do Apps Script
    try {
      var quando = vhHoraDoArquivo_(it.nome);
      var chaveArq = quando ? vhChaveDoQuando_(quando) : '';
      if (chaveArq && chaves[chaveArq]) {                                // esta hora já está no histórico: não precisa abrir o anexo de novo
        repetidos++;
        if (apagar) { try { it.msg.moveToTrash(); apagados++; } catch (e) {} }
        return;
      }
      var res = impMontarLinhas_(impLerXlsx_(it.anexo), { encarregados: {}, divisoes: divisoes });
      if (!res.linhas.length) throw new Error('o anexo não trouxe nenhuma linha de venda');
      quando = quando || Utilities.formatDate(new Date(it.data), tz, 'dd/MM/yyyy HH:mm');
      var linhas = res.linhas.map(function (l) { return l.concat([vhNomeLoja_(l[8])]); });
      if (vhAnexarRelatorio_(aba, linhas, quando) === 'anexado') { anexados++; ultimo = quando; } else { repetidos++; }
      if (vhGuardarHistorico_(hist, linhas, quando, chaves) === 'guardado') guardados++;
      res.avisos.forEach(function (a) { if (avisos.indexOf(a) < 0) avisos.push(a); });
      if (apagar) { try { it.msg.moveToTrash(); apagados++; } catch (e) { Logger.log('Não consegui apagar um e-mail: ' + e); } }
    } catch (erroItem) {
      falhas++;
      Logger.log('Não consegui ler "' + it.nome + '": ' + erroItem + (apagar ? ' (o e-mail foi mantido na caixa)' : ''));
    }
  });

  if (guardados) vhPodarHistorico_(hist);
  try { CacheService.getScriptCache().remove('vh_payload'); } catch (e) {}
  SpreadsheetApp.flush();
  Logger.log('Venda hoje: ' + anexados + ' relatório(s) na aba do dia' + (ultimo ? ' (último: ' + ultimo + ')' : '') + ' · ' + guardados + ' no histórico · já existentes/antigos: ' + repetidos +
    (apagar ? ' · e-mails para a lixeira: ' + apagados : '') + (falhas ? ' · com falha: ' + falhas : ''));
  if (restantes) Logger.log('ATENÇÃO: acabou o tempo antes de ler ' + restantes + ' relatório(s). Rode de novo para continuar (o que já foi lido é pulado).');
  if (avisos.length) Logger.log('ATENÇÃO: ' + avisos.join(' | '));
}

/** Rode UMA vez: cria o gatilho que confere o e-mail a cada 10 minutos (e remove gatilhos antigos desta rotina). */
function configurarGatilhoVendaHoje(e) {
  exigirEditorOuGatilho_(e);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'atualizarVendaHoje') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('atualizarVendaHoje').timeBased().everyMinutes(10).create();
  Logger.log('Gatilho criado: atualizarVendaHoje a cada 10 minutos.');
}

/**
 * Procura os e-mails do assunto HOJE (as mensagens do mesmo assunto ficam juntas numa "conversa" do Gmail: aqui cada mensagem é olhada sozinha).
 *   modo 'caixa': só o que NÃO está na lixeira · modo 'tudo': tudo, inclusive a lixeira.
 * Devolve { itens: relatórios com anexo .xlsx do mais antigo para o mais novo [{ msg, data, anexo, nome }],
 *           avisos: mensagens "nova geração programada" (sem anexo), diag: contagens para o Log }
 */
function vhBuscarRelatorios_(modo, dias) {
  var alvo = impSemAcento_(VH.ASSUNTO);
  var consulta = (modo === 'tudo' ? 'in:anywhere ' : '') + 'subject:"' + VH.ASSUNTO + '" newer_than:' + dias + 'd';
  var threads = GmailApp.search(consulta, 0, 100);
  var itens = [], avisos = [], diag = { threads: threads.length, msgs: 0, outroAssunto: 0, semAnexo: 0, relatorios: 0 };
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      diag.msgs++;
      if (impSemAcento_(m.getSubject()) !== alvo) { diag.outroAssunto++; return; }   // assunto idêntico (a "MANHA" nunca entra aqui)
      if (modo !== 'tudo' && m.isInTrash()) return;
      var anexos = [];
      try { anexos = m.getAttachments({ includeInlineImages: false, includeAttachments: true }).filter(function (a) { return /\.xlsx$/i.test(a.getName()); }); } catch (e) {}
      if (!anexos.length) {
        diag.semAnexo++;
        if (modo !== 'tudo') {
          try { if (impSemAcento_(m.getPlainBody()).indexOf('GERACAO ESTA PROGRAMADA') >= 0) avisos.push(m); } catch (e) {}
        }
        return;
      }
      diag.relatorios++;
      itens.push({ msg: m, data: m.getDate().getTime(), anexo: anexos[0], nome: anexos[0].getName() });
    });
  });
  itens.sort(function (a, b) { return a.data - b.data; });
  return { itens: itens, avisos: avisos, diag: diag };
}

/** "10561 - VENDAS POR DIVISAO - 14_11_2026 17_37_00 .xlsx" -> "14/11/2026 17:37" */
function vhHoraDoArquivo_(nome) {
  var m = String(nome).match(/(\d{2})_(\d{2})_(\d{4})\s+(\d{2})_(\d{2})_(\d{2})/);
  return m ? m[1] + '/' + m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5] : '';
}

function vhNomeLoja_(n) {
  var m = String(n === null || n === undefined ? '' : n).match(/\d+/);
  n = m ? parseInt(m[0], 10) : 0;
  if (!n) return '';
  return n >= 100 ? 'Rede Fruti ' + n : 'Meu Prata ' + (n < 10 ? '0' : '') + n;
}

/** Divisão de cada categoria (a mesma regra da BASE DE VENDA). Fica em cache por 6 h para não reler a base inteira de hora em hora. */
function vhMapaDivisoes_(ss) {
  var cache = CacheService.getScriptCache();
  try { var c = cache.get('vh_divisoes'); if (c) return JSON.parse(c); } catch (e) {}
  var aba = ss.getSheetByName(IMP.ABA_VENDA);
  var mapa = aba ? impMapaDivisoes_(aba, impUltimaLinhaA_(aba)) : {};
  try { cache.put('vh_divisoes', JSON.stringify(mapa), 21600); } catch (e) {}
  return mapa;
}

/** Abre a aba VENDA HOJE; se ela não existe ou ainda está no formato antigo (sem a coluna HORA), recomeça com o cabeçalho novo. */
function vhPrepararAba_(ss) {
  var aba = ss.getSheetByName(VH.ABA) || ss.insertSheet(VH.ABA);
  var cab = aba.getLastRow() >= 1 ? aba.getRange(1, VH.COL_HORA, 1, 1).getValue() : '';
  if (String(cab) !== 'HORA') {
    aba.clearContents();
    aba.getRange(1, 1, 1, VH.CABECALHO.length).setValues([VH.CABECALHO]);
    aba.setFrozenRows(1);
  }
  return aba;
}

/**
 * Acrescenta UM relatório (as linhas de uma hora) no fim da aba.
 * - Data nova (primeiro relatório do dia seguinte): apaga o dia anterior e começa de novo.
 * - Mesma data e hora igual ou anterior à última guardada: já está na aba, não repete.
 * - Data mais antiga que a da aba: ignora.
 * Devolve 'anexado' ou 'ignorado'.
 */
function vhAnexarRelatorio_(aba, linhas, quando) {
  var m = String(quando).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) throw new Error('hora do relatório não reconhecida: ' + quando);
  var hora = m[4] + ':' + m[5];
  var dn = impDataNum_(linhas[0][2]) || parseInt(m[3] + m[2] + m[1], 10);
  var w = VH.CABECALHO.length;
  var ult = aba.getLastRow();
  if (ult >= 2) {
    var u = aba.getRange(ult, 1, 1, w).getValues()[0];
    var dUlt = impDataNum_(u[2]), hUlt = String(u[VH.COL_HORA - 1] || '');
    if (dn < dUlt) return 'ignorado';
    if (dn === dUlt && hora <= hUlt) return 'ignorado';
    if (dn > dUlt) {                                   // 1º relatório do dia seguinte: limpa o dia anterior
      aba.getRange(2, 1, Math.max(aba.getMaxRows() - 1, 1), w).clearContent();
      ult = 1;
    }
  }
  var n = linhas.length, ini = ult + 1;
  if (aba.getMaxRows() < ini + n - 1) aba.insertRowsAfter(aba.getMaxRows(), ini + n - 1 - aba.getMaxRows());
  aba.getRange(ini, 3, n, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(ini, 4, n, 2).setNumberFormat('#,##0.00');
  aba.getRange(ini, 7, n, 1).setNumberFormat('@');
  aba.getRange(ini, 11, n, 1).setNumberFormat('0.00%');
  aba.getRange(ini, VH.COL_HORA, n, 1).setNumberFormat('@');
  aba.getRange(ini, 1, n, w).setValues(linhas.map(function (l) { return l.concat([hora]); }));
  return 'anexado';
}

// ---- HISTÓRICO (aba VENDA HOJE HISTORICO): venda acumulada por loja x setor em cada hora, de vários dias ----
function vhDataNumMenos_(dn, dias) {
  var s = String(dn), d = new Date(parseInt(s.substr(0, 4), 10), parseInt(s.substr(4, 2), 10) - 1, parseInt(s.substr(6, 2), 10));
  d.setDate(d.getDate() - dias);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
function vhPrepararHist_(ss) {
  var aba = ss.getSheetByName(VH.ABA_HIST) || ss.insertSheet(VH.ABA_HIST);
  if (aba.getLastRow() < 1) {
    aba.getRange(1, 1, 1, 5).setValues([['DATA', 'HORA', 'LOJA', 'SETOR', 'VENDA ACUMULADA']]);
    aba.setFrozenRows(1);
  }
  return aba;
}
/** Chaves "data|hora" já guardadas (olha as últimas linhas) para não repetir um relatório. */
function vhChavesHist_(aba) {
  var chaves = {}, ult = aba.getLastRow();
  if (ult < 2) return chaves;
  var ini = Math.max(2, ult - 6000 + 1);
  aba.getRange(ini, 1, ult - ini + 1, 2).getValues().forEach(function (l) { chaves[impDataNum_(l[0]) + '|' + String(l[1])] = true; });
  return chaves;
}
/** Guarda o resumo (loja x setor) de um relatório. Devolve 'guardado' ou 'repetido'. */
function vhGuardarHistorico_(aba, linhas, quando, chaves) {
  var m = String(quando).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) throw new Error('hora do relatório não reconhecida: ' + quando);
  var hora = m[4] + ':' + m[5];
  var dn = impDataNum_(linhas[0][2]) || parseInt(m[3] + m[2] + m[1], 10);
  var chave = dn + '|' + hora;
  if (chaves[chave]) return 'repetido';
  var soma = {};
  linhas.forEach(function (l) {
    var loja = String(l[15] || '').trim(), setor = String(l[11] || '').trim();
    if (!loja || !setor) return;
    var k = loja + '|' + setor;
    soma[k] = (soma[k] || 0) + (Number(l[3]) || 0);
  });
  var data = linhas[0][2];
  var rows = Object.keys(soma).map(function (k) { var p = k.split('|'); return [data, hora, p[0], p[1], Math.round(soma[k] * 100) / 100]; });
  if (!rows.length) return 'repetido';
  var ini = aba.getLastRow() + 1;
  if (aba.getMaxRows() < ini + rows.length - 1) aba.insertRowsAfter(aba.getMaxRows(), ini + rows.length - 1 - aba.getMaxRows());
  aba.getRange(ini, 1, rows.length, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(ini, 2, rows.length, 1).setNumberFormat('@');
  aba.getRange(ini, 5, rows.length, 1).setNumberFormat('#,##0.00');
  aba.getRange(ini, 1, rows.length, 5).setValues(rows);
  chaves[chave] = true;
  return 'guardado';
}
/** Apaga do histórico os dias mais antigos que VH.DIAS_GUARDAR (as linhas ficam em ordem de data, então são as primeiras). Faz isso uma vez por dia. */
function vhPodarHistorico_(aba) {
  var ult = aba.getLastRow();
  if (ult < 2) return;
  var props = PropertiesService.getScriptProperties();
  var hojeNum = String(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd'));
  if (props.getProperty('VH_PODA_DIA') === hojeNum) return;
  var datas = aba.getRange(2, 1, ult - 1, 1).getValues(), maior = 0;
  datas.forEach(function (l) { var d = impDataNum_(l[0]); if (d > maior) maior = d; });
  var corte = vhDataNumMenos_(maior, VH.DIAS_GUARDAR), n = 0;
  while (n < datas.length && impDataNum_(datas[n][0]) < corte) n++;
  if (n > 0) aba.deleteRows(2, n);
  props.setProperty('VH_PODA_DIA', hojeNum);
}
/** Histórico de hoje e do mesmo dia da semana passada: [hora, loja, setor, venda acumulada]. Lê só o fim da aba (o histórico pode ter 70 dias). */
function vhLerHistorico_(ss, dataNum) {
  var out = { hist: [], histSp: [] };
  var aba = ss.getSheetByName(VH.ABA_HIST);
  if (!aba || aba.getLastRow() < 2 || !dataNum) return out;
  var sp = vhDataNumMenos_(dataNum, 7), ult = aba.getLastRow(), tam = 6000, ini = 2;
  while (true) {                                     // aumenta a janela até enxergar uma data anterior à da semana passada (ou chegar ao topo)
    ini = Math.max(2, ult - tam + 1);
    if (ini === 2 || impDataNum_(aba.getRange(ini, 1).getValue()) < sp) break;
    tam *= 2;
  }
  aba.getRange(ini, 1, ult - ini + 1, 5).getValues().forEach(function (l) {
    var dn = impDataNum_(l[0]);
    if (dn !== dataNum && dn !== sp) return;
    var linha = [String(l[1]), String(l[2]), String(l[3]), Number(l[4]) || 0];
    (dn === dataNum ? out.hist : out.histSp).push(linha);
  });
  return out;
}

/**
 * Meta DO DIA de cada loja e setor, lida da aba META (colunas: Data | Loja | AÇOUGUE | FLV | PADARIA | SECOS ...).
 * Devolve { "Meu Prata 05": { "AÇOUGUE": 11000, "FLV": 6300, "PADARIA": 10000, "SECOS": 35000 }, ... } só do dia pedido.
 */
function vhLerMetas_(ss, dataNum) {
  if (!dataNum) return {};
  var cache = CacheService.getScriptCache(), chave = 'vh_metas_' + dataNum;
  try { var c = cache.get(chave); if (c) return JSON.parse(c); } catch (e) {}
  var aba = ss.getSheetByName('META');
  if (!aba || aba.getLastRow() < 3) return {};
  var topo = aba.getRange(1, 1, Math.min(6, aba.getLastRow()), Math.min(Math.max(aba.getLastColumn(), 1), 12)).getValues();
  var hdr = -1, ix = {};
  for (var r = 0; r < topo.length && hdr < 0; r++) {
    var t = topo[r].map(impSemAcento_);
    var iD = t.indexOf('DATA'), iL = t.indexOf('LOJA');
    if (iD >= 0 && iL >= 0) {
      hdr = r;
      ix = { d: iD, l: iL, 'AÇOUGUE': t.findIndex(function (x) { return x.indexOf('ACOUGUE') === 0; }), 'FLV': t.indexOf('FLV'), 'PADARIA': t.indexOf('PADARIA'), 'SECOS': t.indexOf('SECOS') };
    }
  }
  if (hdr < 0) return {};
  var n = aba.getLastRow() - hdr - 1;
  var datas = aba.getRange(hdr + 2, ix.d + 1, n, 1).getValues();
  var ini = -1, fim = -1;
  for (var i = 0; i < datas.length; i++) { if (impDataNum_(datas[i][0]) === dataNum) { if (ini < 0) ini = i; fim = i; } }
  if (ini < 0) return {};
  var bloco = aba.getRange(hdr + 2 + ini, 1, fim - ini + 1, aba.getLastColumn()).getValues();
  var out = {};
  bloco.forEach(function (l) {
    if (impDataNum_(l[ix.d]) !== dataNum) return;
    var nome = vhNomeLoja_(l[ix.l]);
    if (!nome) return;
    var o = out[nome] = out[nome] || {};
    ['AÇOUGUE', 'FLV', 'PADARIA', 'SECOS'].forEach(function (k) { if (ix[k] >= 0) o[k] = (o[k] || 0) + converterNumeroMeta_(l[ix[k]]); });
  });
  if (Object.keys(out).length) { try { cache.put(chave, JSON.stringify(out), 21600); } catch (e) {} }
  return out;
}

/**
 * Devolve para o dashboard a venda de hoje:
 *   linhas: a ÚLTIMA foto (venda de agora): [loja, categoria (coluna DESCRICAO), divisão (setor), venda, lucro, cancelamento]
 *   hist:   a evolução hora a hora (venda acumulada até cada hora): [hora, loja, setor, venda]
 */
function getVendaHoje_() {
  try {
    var cache = CacheService.getScriptCache();
    try { var c = cache.get('vh_payload'); if (c) return JSON.parse(c); } catch (e) {}
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var aba = ss.getSheetByName(VH.ABA);
    if (!aba || aba.getLastRow() < 2) return { existe: false, linhas: [], hist: [] };
    var w = VH.COL_HORA;
    var v = aba.getRange(2, 1, aba.getLastRow() - 1, w).getValues();
    var dataNum = 0, ultimaHora = '';
    v.forEach(function (l) {
      if (!l[0] && !l[1]) return;
      var dn = impDataNum_(l[2]); if (dn > dataNum) dataNum = dn;
    });
    // abas no formato antigo (sem a coluna HORA): usa a hora que estava no cabeçalho de metadados
    var horaPadrao = '';
    var temHora = v.some(function (l) { return String(l[w - 1] || '') !== ''; });
    if (!temHora) { var mt = String(aba.getRange(2, 18).getValue() || '').match(/(\d{2}):(\d{2})/); horaPadrao = mt ? mt[1] + ':' + mt[2] : ''; }
    v.forEach(function (l) {
      if (!l[0] && !l[1]) return;
      if (impDataNum_(l[2]) !== dataNum) return;
      var h = String(l[w - 1] || '') || horaPadrao;
      if (h > ultimaHora) ultimaHora = h;
    });
    var linhas = [], acum = {}, horas = [];
    v.forEach(function (l) {
      if (!l[0] && !l[1]) return;
      if (impDataNum_(l[2]) !== dataNum) return;
      var loja = String(l[15] || '').trim();
      if (!loja) return;
      var h = String(l[w - 1] || '') || horaPadrao, setor = String(l[11] || '').trim(), venda = Number(l[3]) || 0;
      if (h === ultimaHora) linhas.push([loja, String(l[1] || '').trim(), setor, venda, Number(l[4]) || 0, Number(l[5]) || 0]);
      var k = h + '|' + loja + '|' + setor;
      if (acum[k] === undefined) { acum[k] = 0; if (horas.indexOf(h) < 0) horas.push(h); }
      acum[k] += venda;
    });
    var hist = Object.keys(acum).map(function (k) { var p = k.split('|'); return [p[0], p[1], p[2], Math.round(acum[k] * 100) / 100]; });
    var histSp = [];
    try {
      var h = vhLerHistorico_(ss, dataNum);
      if (h.hist.length) hist = h.hist;            // o histórico tem todas as horas de hoje (inclusive as recuperadas da lixeira)
      histSp = h.histSp;
    } catch (e) { Logger.log('Histórico não lido: ' + e); }
    var d = String(dataNum);
    var metas = {};
    try { metas = vhLerMetas_(ss, dataNum); } catch (e) { Logger.log('Meta do dia não lida: ' + e); }
    var payload = { existe: true, dataNum: dataNum, atualizadoEm: d.substr(6, 2) + '/' + d.substr(4, 2) + '/' + d.substr(0, 4) + ' ' + ultimaHora, linhas: linhas, hist: hist, histSp: histSp, metas: metas, horaIni: VH.HORA_INI, horaFim: VH.HORA_FIM };
    try { cache.put('vh_payload', JSON.stringify(payload), 45); } catch (e) {}
    return payload;
  } catch (erro) {
    throw new Error('Erro ao ler a aba VENDA HOJE: ' + erro.message);
  }
}

// ============================================================
// PERFIL MÉDIO POR HORA (média das fotos guardadas na aba VENDA HOJE HISTORICO)
// ============================================================
/** Hora do relatório -> "hora cheia" mais próxima: 09:00 -> 9 · 09:37 -> 10 (o relatório das 09:37 já mostra quase tudo até as 10h) */
function vhSlot_(hora) {
  var m = String(hora).match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) + (parseInt(m[2], 10) >= 30 ? 1 : 0) : -1;
}

/**
 * Média da venda hora a hora, por loja e setor, dos dias COMPLETOS guardados no histórico (o último relatório do dia é das 21h em diante).
 * diaSemana: 0 = domingo ... 6 = sábado; -1 (ou vazio) = todos os dias.
 * Devolve { dia, nDias, dias: [yyyymmdd...], slots: [7..22], lojas, setores, linhas: [[hora, iLoja, iSetor, média vendida NA hora, média acumulada até a hora]] }
 */
function getPerfilHora_(diaSemana) {
  try {
    var dia = (diaSemana === null || diaSemana === undefined || diaSemana === '') ? -1 : Number(diaSemana);
    if (isNaN(dia) || dia < -1 || dia > 6) dia = -1;
    var cache = CacheService.getScriptCache(), chave = 'vh_perfil_' + dia;
    try { var c = cache.get(chave); if (c) return JSON.parse(c); } catch (e) {}
    var vazio = { ok: true, dia: dia, nDias: 0, dias: [], slots: [], lojas: [], setores: [], linhas: [] };
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VH.ABA_HIST);
    if (!aba || aba.getLastRow() < 2) return vazio;

    var dias = {}, chavesSet = {};
    aba.getRange(2, 1, aba.getLastRow() - 1, 5).getValues().forEach(function (l) {
      var dn = impDataNum_(l[0]), slot = vhSlot_(l[1]);
      if (!dn || slot < 0) return;
      var k = String(l[2]) + '|' + String(l[3]);
      chavesSet[k] = true;
      var d = dias[dn] = dias[dn] || { slots: {}, max: 0 };
      (d.slots[slot] = d.slots[slot] || {})[k] = Number(l[4]) || 0;       // a última foto da mesma hora vale
      if (slot > d.max) d.max = slot;
    });
    var usados = Object.keys(dias).map(Number).sort(function (a, b) { return a - b; }).filter(function (dn) {
      if (dias[dn].max < 21) return false;                                 // dia incompleto (hoje, ou dia sem os relatórios da noite)
      if (dia < 0) return true;
      var s = String(dn);
      return new Date(parseInt(s.substr(0, 4), 10), parseInt(s.substr(4, 2), 10) - 1, parseInt(s.substr(6, 2), 10)).getDay() === dia;
    });
    if (!usados.length) { try { cache.put(chave, JSON.stringify(vazio), 600); } catch (e) {} return vazio; }

    var keys = Object.keys(chavesSet), lojas = [], setores = [], li = {}, si = {};
    keys.forEach(function (k) { var p = k.split('|'); if (li[p[0]] === undefined) { li[p[0]] = lojas.length; lojas.push(p[0]); } if (si[p[1]] === undefined) { si[p[1]] = setores.length; setores.push(p[1]); } });
    var todos = {};
    usados.forEach(function (dn) { Object.keys(dias[dn].slots).forEach(function (s) { todos[s] = true; }); });
    var slots = Object.keys(todos).map(Number).sort(function (a, b) { return a - b; });

    var somaD = {}, somaA = {};
    usados.forEach(function (dn) {
      var prev = {};
      keys.forEach(function (k) { prev[k] = 0; });
      slots.forEach(function (sl) {
        var s = dias[dn].slots[sl];
        keys.forEach(function (k) {
          var acum = (s && s[k] !== undefined) ? s[k] : prev[k];            // hora sem relatório: mantém o acumulado anterior
          if (acum < prev[k]) acum = prev[k];
          var kk = sl + '|' + k;
          somaD[kk] = (somaD[kk] || 0) + (acum - prev[k]);
          somaA[kk] = (somaA[kk] || 0) + acum;
          prev[k] = acum;
        });
      });
    });
    var n = usados.length, linhas = [];
    slots.forEach(function (sl) {
      keys.forEach(function (k) {
        var p = k.split('|'), kk = sl + '|' + k;
        linhas.push([sl, li[p[0]], si[p[1]], Math.round(somaD[kk] / n), Math.round(somaA[kk] / n)]);
      });
    });
    var payload = { ok: true, dia: dia, nDias: n, dias: usados, slots: slots, lojas: lojas, setores: setores, linhas: linhas };
    try { cache.put(chave, JSON.stringify(payload), 1800); } catch (e) {}
    return payload;
  } catch (erro) {
    throw new Error('Erro ao calcular o perfil por hora: ' + erro.message);
  }
}
