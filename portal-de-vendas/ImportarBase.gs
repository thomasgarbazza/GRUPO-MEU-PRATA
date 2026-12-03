/**
 * IMPORTAR BASE (v2) — lê direto o RELATÓRIO QUE CHEGA NO E-MAIL, sem passar pela planilha "03. MARGEM PERECÍVEIS".
 *
 * E-mail procurado:  assunto "INTEL MERCADO - RELATORIO DE VENDA POR DIVISAO - MANHA"  (anexo "10561 - VENDAS POR DIVISAO - ....xlsx").
 * O relatório traz os últimos dias fechados (hoje, que ainda está rolando, não vem).
 *
 * O que a importação faz:
 *   1. Acha o e-mail mais recente com esse assunto e abre o anexo .xlsx.
 *   2. Monta as 15 colunas (A..O) no mesmo formato da aba BASE DE VENDA (mês, ano, nº da loja, encarregado, % lucro, divisão, dia da semana)
 *      e cola tudo na aba  BASE EMAIL  (apaga o que tinha antes: ela sempre mostra o último relatório recebido).
 *   3. Na aba  BASE DE VENDA  troca só os dias que vieram no e-mail: apaga essas datas e coloca as linhas novas no lugar
 *      (as outras datas ficam intocadas; as colunas P, Q e R — loja final e metas — não são mexidas).
 *   4. Atualiza o cache do dashboard.
 *
 * COMO USAR: apague o script antigo "importarBaseExterna" e cole este arquivo no lugar (mesmo nome de função, então os gatilhos que já existem continuam valendo).
 *   - Na 1ª vez, rode  importarBaseExterna  no editor e aceite as permissões (agora ele também lê o Gmail).
 *   - Se o e-mail já foi importado, a função só avisa e sai (rápido). Para refazer mesmo assim: rode  importarBaseExternaForcar.
 */

var IMP = {
  ASSUNTO: 'INTEL MERCADO - RELATORIO DE VENDA POR DIVISAO - MANHA',
  ABA_EMAIL: 'BASE EMAIL',
  ABA_VENDA: 'BASE DE VENDA',
  ABA_DADOS: 'DADOS',          // lista de lojas e encarregados (de onde sai o ENCARREDADO)
  NCOLS: 15,                   // colunas A..O
  DIAS_BUSCA: 6,               // procura e-mails dos últimos N dias
  JANELA_LINHAS: 6000,         // quantas linhas do fim da BASE DE VENDA são conferidas para achar as datas a trocar
  CABECALHO: ['LOJA', 'DESCRICAO', 'DT MOV', 'VALOR', 'LUCRO', 'TT CANC', 'MÊS', 'ANO', 'LOJA', 'ENCARREDADO', '% LUCRO', 'DIVISÃO', 'VERIFICAÇÃO', 'DIA DA SEMANA', 'STATUS']
};

/** Entrada principal (a que o gatilho já chama). Com um e-mail já importado, só avisa e sai. */
function importarBaseExterna(e) {
  exigirEditorOuGatilho_(e);
  importarBaseExterna_(false);
}
function importarBaseExterna_(forcar) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(60000)) { Logger.log('Já existe uma importação em andamento. Nada feito.'); return; }
  try {
    var t0 = Date.now();
    var email = impAcharEmail_();
    if (!email) { Logger.log('Nenhum e-mail "' + IMP.ASSUNTO + '" com anexo .xlsx nos últimos ' + IMP.DIAS_BUSCA + ' dias.'); return; }

    var props = PropertiesService.getScriptProperties();
    if (forcar !== true && props.getProperty('IMP_ULTIMO_EMAIL') === email.id) {
      Logger.log('O e-mail mais recente (' + email.nome + ') já foi importado. Para refazer mesmo assim, rode importarBaseExternaForcar.');
      return;
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var abaVenda = ss.getSheetByName(IMP.ABA_VENDA);
    if (!abaVenda) throw new Error('Aba "' + IMP.ABA_VENDA + '" não encontrada.');
    var ult = impUltimaLinhaA_(abaVenda);

    // 1) lê o anexo
    var grade = impLerXlsx_(email.anexo);
    var ctx = {
      encarregados: impMapaEncarregados_(ss),
      divisoes: impMapaDivisoes_(abaVenda, ult)
    };
    var res = impMontarLinhas_(grade, ctx);
    var linhas = res.linhas;
    if (!linhas.length) throw new Error('O anexo ' + email.nome + ' não trouxe nenhuma linha de venda.');

    // 2) cola na BASE EMAIL
    impGravarBaseEmail_(ss, linhas, email);

    // 3) troca as mesmas datas na BASE DE VENDA
    var r = impSubstituirNaBase_(abaVenda, linhas, ult);

    props.setProperty('IMP_ULTIMO_EMAIL', email.id);
    SpreadsheetApp.flush();

    Logger.log('Importação concluída em ' + Math.round((Date.now() - t0) / 100) / 10 + ' s.');
    Logger.log('E-mail: ' + email.nome + ' (' + Utilities.formatDate(new Date(email.data), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') + ')');
    Logger.log('Dias trocados: ' + r.datas.join(', ') + ' · linhas novas: ' + linhas.length + ' · linhas antigas removidas: ' + r.removidas + ' · linhas de outras datas mantidas no trecho: ' + r.mantidas);
    if (res.avisos.length) Logger.log('ATENÇÃO: ' + res.avisos.join(' | '));
    if (r.avisoPQR) Logger.log('ATENÇÃO: ' + r.avisoPQR);

    try { if (typeof atualizarCacheDashboard_ === 'function') atualizarCacheDashboard_(); } catch (e) { Logger.log('Cache do dashboard não atualizado: ' + e); }
  } finally {
    trava.releaseLock();
  }
}

/** Refaz a importação do e-mail mais recente mesmo que ele já tenha sido importado. */
function importarBaseExternaForcar(e) { exigirEditorOuGatilho_(e); importarBaseExterna_(true); }

// ============================================================
// E-MAIL
// ============================================================

/** Acha o e-mail mais recente com o assunto certo e um anexo .xlsx. */
function impAcharEmail_() {
  var alvo = impSemAcento_(IMP.ASSUNTO);
  var threads = GmailApp.search('subject:"' + IMP.ASSUNTO + '" has:attachment newer_than:' + IMP.DIAS_BUSCA + 'd', 0, 20);
  var melhor = null;
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (impSemAcento_(m.getSubject()).indexOf(alvo) < 0) return;
      var data = m.getDate().getTime();
      if (melhor && data <= melhor.data) return;
      var anexos = m.getAttachments({ includeInlineImages: false, includeAttachments: true }).filter(function (a) { return /\.xlsx$/i.test(a.getName()); });
      if (anexos.length) melhor = { id: m.getId(), data: data, anexo: anexos[0], nome: anexos[0].getName() };
    });
  });
  return melhor;
}

// ============================================================
// LEITURA DO .XLSX (sem precisar de nenhum serviço extra: o .xlsx é um zip de XMLs)
// ============================================================

function impLerXlsx_(blob) {
  var arquivos = Utilities.unzip(blob.copyBlob().setContentType('application/zip'));
  var porNome = {};
  arquivos.forEach(function (f) { porNome[f.getName()] = f; });
  var nomeAba = 'xl/worksheets/sheet1.xml';
  if (!porNome[nomeAba]) {
    var achados = Object.keys(porNome).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort();
    if (!achados.length) throw new Error('Não achei a planilha dentro do anexo .xlsx.');
    nomeAba = achados[0];
  }
  var compartilhadas = porNome['xl/sharedStrings.xml'] ? impParseStringsXml_(porNome['xl/sharedStrings.xml'].getDataAsString('UTF-8')) : [];
  return impParseSheetXml_(porNome[nomeAba].getDataAsString('UTF-8'), compartilhadas);
}

function impDecodificarXml_(s) {
  return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&amp;/g, '&');
}

function impParseStringsXml_(xml) {
  var lista = [], re = /<si>([\s\S]*?)<\/si>/g, m;
  while ((m = re.exec(xml)) !== null) {
    var txt = '', re2 = /<t[^>]*>([\s\S]*?)<\/t>/g, m2;
    while ((m2 = re2.exec(m[1])) !== null) txt += m2[1];
    lista.push(impDecodificarXml_(txt));
  }
  return lista;
}

/** Devolve a planilha como matriz (linhas x colunas): textos como texto, números como número. */
function impParseSheetXml_(xml, compartilhadas) {
  var grade = [], reLinha = /<row [^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g, mL;
  while ((mL = reLinha.exec(xml)) !== null) {
    var linha = [];
    if (mL[1]) {
      var reCel = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, mC;
      while ((mC = reCel.exec(mL[1])) !== null) {
        var col = 0, letras = mC[1];
        for (var i = 0; i < letras.length; i++) col = col * 26 + (letras.charCodeAt(i) - 64);
        col -= 1;
        var attrs = mC[2], corpo = mC[3] || '', valor = '';
        var mV = corpo.match(/<v>([\s\S]*?)<\/v>/);
        if (/t="inlineStr"/.test(attrs)) {
          var mT = corpo.match(/<t[^>]*>([\s\S]*?)<\/t>/);
          valor = mT ? impDecodificarXml_(mT[1]) : '';
        } else if (mV) {
          if (/t="s"/.test(attrs)) valor = compartilhadas[parseInt(mV[1], 10)] || '';
          else if (/t="(str|e)"/.test(attrs)) valor = impDecodificarXml_(mV[1]);
          else valor = Number(mV[1]);
        }
        linha[col] = valor;
      }
    }
    grade.push(linha);
  }
  return grade;
}

// ============================================================
// MONTAGEM DAS 15 COLUNAS
// ============================================================

var IMP_MESES = ['JAN.', 'FEV.', 'MAR.', 'ABR.', 'MAI.', 'JUN.', 'JUL.', 'AGO.', 'SET.', 'OUT.', 'NOV.', 'DEZ.'];
var IMP_DIAS = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];

function impSemAcento_(t) {
  return String(t === null || t === undefined ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
}

/** "12.268,24" / "R$ 1.234,5" / 1234.5 -> número */
function impNum_(v) {
  if (typeof v === 'number') return v;
  var s = String(v === null || v === undefined ? '' : v).replace(/[R$\s]/g, '');
  if (s === '' || s === '-') return 0;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

/** "10/11/2026" (ou data serial do Excel) -> Date à meia-noite, ou null */
function impData_(v) {
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === 'number' && v > 30000) { var d0 = new Date(Math.round((v - 25569) * 86400000)); return new Date(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate()); }
  var m = String(v === null || v === undefined ? '' : v).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  var d = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
  return isNaN(d.getTime()) ? null : d;
}
function impDataNum_(v) {
  var d = impData_(v);
  return d ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : 0;
}

function impDivisaoPadrao_(descricao) {
  var d = impSemAcento_(descricao);
  if (d.indexOf('ACOUGUE') === 0) return 'AÇOUGUE';
  if (d === 'FLV') return 'FLV';
  if (d === 'PADARIA') return 'PADARIA';
  return 'SECOS';
}

/**
 * Descobre, olhando as últimas linhas da própria BASE DE VENDA, a DIVISÃO de cada categoria (coluna B -> coluna L).
 * Assim a regra que já vale hoje é mantida; categoria nova (que nunca apareceu) cai na regra padrão e é avisada no Log.
 */
function impMapaDivisoes_(abaVenda, ult) {
  var ini = Math.max(2, ult - 25000 + 1);          // ~2 meses de histórico: categorias raras também aparecem
  var mapa = {};
  if (ult < 2) return mapa;
  var v = abaVenda.getRange(ini, 1, ult - ini + 1, 12).getValues();   // A..L
  var cont = {};
  v.forEach(function (l) {
    var desc = impSemAcento_(l[1]), div = String(l[11] || '').trim();
    if (!desc || !div) return;
    cont[desc] = cont[desc] || {};
    cont[desc][div] = (cont[desc][div] || 0) + 1;
  });
  Object.keys(cont).forEach(function (desc) {
    var melhor = '', max = 0;
    Object.keys(cont[desc]).forEach(function (div) { if (cont[desc][div] > max) { max = cont[desc][div]; melhor = div; } });
    mapa[desc] = melhor;
  });
  return mapa;
}

/** { numeroDaLoja: { 'AÇOUGUE': nome, 'FLV': nome, 'PADARIA': nome, 'SECOS': nome } } a partir da aba DADOS */
function impMapaEncarregados_(ss) {
  var aba = ss.getSheetByName(IMP.ABA_DADOS);
  var mapa = {};
  if (!aba) return mapa;
  var v = aba.getDataRange().getValues();
  var cab = -1, iAc = -1, iFlv = -1, iPad = -1, iMerc = -1;
  for (var r = 0; r < Math.min(8, v.length) && cab < 0; r++) {
    var t = v[r].map(impSemAcento_);
    var a = t.findIndex(function (c) { return c.indexOf('ENC ACOUGUE') === 0; });
    if (a >= 0) {
      cab = r; iAc = a;
      iFlv = t.findIndex(function (c) { return c.indexOf('ENC FLV') === 0; });
      iPad = t.findIndex(function (c) { return c.indexOf('ENC PADARIA') === 0; });     // a primeira (Atendimento) é a usada hoje
      iMerc = t.findIndex(function (c) { return c.indexOf('ENC MERCEARIA') === 0; });
    }
  }
  if (cab < 0) return mapa;
  for (var i = cab + 1; i < v.length; i++) {
    var n = Number(v[i][3]);                  // coluna D: número da loja
    if (!n) continue;
    var nm = function (idx) { return idx >= 0 ? String(v[i][idx] === null || v[i][idx] === undefined ? '' : v[i][idx]).trim() : ''; };
    mapa[n] = { 'AÇOUGUE': nm(iAc), 'FLV': nm(iFlv), 'PADARIA': nm(iPad), 'SECOS': nm(iMerc) };
  }
  return mapa;
}

/** Monta as linhas A..O a partir da matriz lida do anexo. */
function impMontarLinhas_(grade, ctx) {
  var cab = -1, idx = {};
  for (var r = 0; r < Math.min(15, grade.length) && cab < 0; r++) {
    var t = (grade[r] || []).map(impSemAcento_);
    var iN = t.findIndex(function (c) { return c.indexOf('FANTASIA') >= 0; });
    var iD = t.findIndex(function (c) { return c.indexOf('DESCRI') >= 0; });
    var iDt = t.findIndex(function (c) { return c.indexOf('DTMOV') >= 0 || c === 'DATA'; });
    if (iN >= 0 && iD >= 0 && iDt >= 0) {
      cab = r;
      idx = {
        nome: iN, desc: iD, data: iDt,
        venda: t.findIndex(function (c) { return c.indexOf('VALTOT') >= 0 || c.indexOf('VALOR') >= 0; }),
        lucro: t.findIndex(function (c) { return c.indexOf('LUCRO') >= 0; }),
        canc: t.findIndex(function (c) { return c.indexOf('CANCEL') >= 0; })
      };
    }
  }
  if (cab < 0) throw new Error('Não achei o cabeçalho (NOMEFANTASIA, DESCRICAO, DTMOVIMENTO...) no anexo.');

  var linhas = [], avisos = [], novas = {};
  for (var i = cab + 1; i < grade.length; i++) {
    var l = grade[i] || [];
    var nome = String(l[idx.nome] === undefined ? '' : l[idx.nome]).trim();
    var desc = String(l[idx.desc] === undefined ? '' : l[idx.desc]).trim();
    var data = impData_(l[idx.data]);
    if (!nome || !data) continue;

    var venda = impNum_(l[idx.venda]), lucro = impNum_(l[idx.lucro]), canc = idx.canc >= 0 ? impNum_(l[idx.canc]) : 0;
    var mNum = nome.match(/^\s*(\d+)/);
    var loja = mNum ? parseInt(mNum[1], 10) : '';
    var div = ctx.divisoes[impSemAcento_(desc)];
    if (!div) { div = impDivisaoPadrao_(desc); novas[desc] = div; }
    var enc = (loja !== '' && ctx.encarregados[loja]) ? (ctx.encarregados[loja][div] || '') : '';

    linhas.push([
      nome, desc, data, venda, lucro, canc,
      (data.getMonth() < 9 ? '0' : '') + (data.getMonth() + 1) + '. ' + IMP_MESES[data.getMonth()],   // MÊS  ("11. NOV.")
      data.getFullYear(),                                                                              // ANO
      loja,                                                                                            // LOJA (número)
      enc,                                                                                             // ENCARREDADO
      venda > 0 ? lucro / venda : 0,                                                                   // % LUCRO
      div,                                                                                             // DIVISÃO
      '',                                                                                              // VERIFICAÇÃO
      IMP_DIAS[data.getDay()],                                                                         // DIA DA SEMANA
      ''                                                                                               // STATUS
    ]);
  }
  Object.keys(novas).forEach(function (d) { avisos.push('categoria nova sem histórico, divisão assumida: "' + d + '" -> ' + novas[d]); });
  return { linhas: linhas, avisos: avisos };
}

// ============================================================
// GRAVAÇÃO
// ============================================================

/** Última linha com algo na coluna A (a BASE DE VENDA tem fórmulas nas colunas P:R bem mais abaixo, então getLastRow() não serve). */
function impUltimaLinhaA_(aba) {
  var v = aba.getRange(1, 1, aba.getMaxRows(), 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (v[i][0] !== '' && v[i][0] !== null) return i + 1;
  return 0;
}

function impFormatar_(aba, linhaIni, n) {
  if (n <= 0) return;
  aba.getRange(linhaIni, 3, n, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(linhaIni, 4, n, 2).setNumberFormat('#,##0.00');
  aba.getRange(linhaIni, 6, n, 1).setNumberFormat('0');
  aba.getRange(linhaIni, 7, n, 1).setNumberFormat('@');          // MÊS ("11. NOV.") tem que ficar texto, senão o Sheets tenta virar data
  aba.getRange(linhaIni, 11, n, 1).setNumberFormat('0.00%');
}

/** Cola o relatório inteiro na aba BASE EMAIL (cria a aba se não existir). */
function impGravarBaseEmail_(ss, linhas, email) {
  var aba = ss.getSheetByName(IMP.ABA_EMAIL) || ss.insertSheet(IMP.ABA_EMAIL);
  aba.clearContents();
  if (aba.getMaxRows() < linhas.length + 1) aba.insertRowsAfter(aba.getMaxRows(), linhas.length + 1 - aba.getMaxRows());
  aba.getRange(1, 1, 1, IMP.NCOLS).setValues([IMP.CABECALHO]);
  impFormatar_(aba, 2, linhas.length);
  aba.getRange(2, 1, linhas.length, IMP.NCOLS).setValues(linhas);
  aba.getRange(1, 17, 2, 1).setValues([['ORIGEM'], [email.nome + ' · e-mail de ' + Utilities.formatDate(new Date(email.data), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')]]);
  aba.setFrozenRows(1);
}

/**
 * Troca na BASE DE VENDA os dias que vieram no e-mail: apaga as linhas dessas datas e coloca as novas no lugar.
 * Só mexe nas colunas A..O e só no trecho final da aba (onde estão essas datas).
 */
function impSubstituirNaBase_(abaVenda, linhas, ult) {
  var datasEmail = {}, minEmail = 99999999;
  linhas.forEach(function (l) { var d = impDataNum_(l[2]); datasEmail[d] = true; if (d < minEmail) minEmail = d; });

  var tam = IMP.JANELA_LINHAS, ini = 2, bloco = [];
  if (ult >= 2) {
    while (true) {                                   // aumenta a janela até enxergar uma data anterior à do e-mail (ou chegar ao topo)
      ini = Math.max(2, ult - tam + 1);
      bloco = abaVenda.getRange(ini, 1, ult - ini + 1, IMP.NCOLS).getValues();
      if (ini === 2 || impDataNum_(bloco[0][2]) < minEmail) break;
      tam *= 2;
    }
  }

  var primeira = -1;
  for (var i = 0; i < bloco.length; i++) { if (datasEmail[impDataNum_(bloco[i][2])]) { primeira = i; break; } }

  var manter = [], inicioEscrita, removidas = 0;
  if (primeira === -1) {
    inicioEscrita = Math.max(ult + 1, 2);                            // datas novas: entram no fim
  } else {
    inicioEscrita = ini + primeira;
    for (var j = primeira; j < bloco.length; j++) {
      if (datasEmail[impDataNum_(bloco[j][2])]) removidas++;
      else if (bloco[j][0] !== '' && bloco[j][0] !== null) manter.push(bloco[j]);   // de outra data (ex.: dia que não veio no e-mail): fica
    }
  }

  var final = manter.concat(linhas);
  final.sort(function (a, b) { return impDataNum_(a[2]) - impDataNum_(b[2]); });   // por data (o sort do Apps Script é estável)

  var antigas = ult - inicioEscrita + 1;                              // linhas do trecho que serão reescritas
  var precisa = inicioEscrita + final.length - 1;
  if (precisa > abaVenda.getMaxRows()) abaVenda.insertRowsAfter(abaVenda.getMaxRows(), precisa - abaVenda.getMaxRows());
  if (antigas > 0) abaVenda.getRange(inicioEscrita, 1, antigas, IMP.NCOLS).clearContent();
  impFormatar_(abaVenda, inicioEscrita, final.length);
  abaVenda.getRange(inicioEscrita, 1, final.length, IMP.NCOLS).setValues(final);

  // as colunas P (loja final) e Q:R (metas) vêm de fórmulas da própria aba: confere se alcançaram as linhas novas
  var aviso = '';
  var amostra = abaVenda.getRange(inicioEscrita + final.length - 1, 16).getValue();
  if (amostra === '' || amostra === null) aviso = 'a coluna P (LOJA) está vazia nas linhas novas: estenda a fórmula das colunas P:R até a última linha (o dashboard ignora linhas sem P).';

  return {
    datas: Object.keys(datasEmail).sort().map(function (d) { d = String(d); return d.substr(6, 2) + '/' + d.substr(4, 2); }),
    removidas: removidas, mantidas: manter.length, avisoPQR: aviso
  };
}
