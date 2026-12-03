// =====================================================================
// ENVIO SUPRIMENTOS — Grupo Meu Prata
// App pequeno que só ENVIA o pedido ao fornecedor pela conta de QUEM ABRE (o chefe de Suprimentos).
//
// COMO PUBLICAR (uma vez):
//   1. Cole abaixo, em URL_SISTEMA, o endereço /exec do "Pedido de Suprimentos".
//   2. Implantar › Nova implantação › App da Web:
//        Executar como ............ USUÁRIO QUE ACESSA O APP DA WEB   (importante!)
//        Quem pode acessar ........ Qualquer pessoa do Grupo Meu Prata (ou "Qualquer pessoa com Conta do Google")
//   3. Copie o endereço /exec deste app e cole no parâmetro URL_ENVIO_SUPRIMENTOS do Pedido de Suprimentos.
//
// Na 1ª vez que o chefe enviar, o Google mostra "Envio Suprimentos quer enviar e-mail como você" → Permitir.
// Depois disso, envia direto. O e-mail sai DA CAIXA DELE (fica em "Enviados" dele).
// =====================================================================
// ↓↓↓ TROQUE O TEXTO ENTRE ASPAS PELO ENDEREÇO /exec DO PEDIDO DE SUPRIMENTOS (mantenha as aspas) ↓↓↓
var URL_SISTEMA = 'COLE_AQUI_O_ENDERECO_EXEC_DO_PEDIDO_DE_SUPRIMENTOS';
var VERSAO_ENVIO = '12/11 · 5ª versão';

function doGet(e) {
  var t = String((e && e.parameter && e.parameter.t) || '').replace(/[^a-zA-Z0-9]/g, '').substring(0, 80);
  var tpl = HtmlService.createTemplateFromFile('Envio');
  tpl.token = t;
  tpl.versao = VERSAO_ENVIO;
  return tpl.evaluate()
    .setTitle('Envio ao fornecedor - Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Busca no sistema o pacote do envio (destinatários, texto e PDF), pelo código secreto do link. */
function carga_(t, semPdf) {
  if (URL_SISTEMA.indexOf('http') !== 0) throw new Error('Este app ainda não foi configurado: falta colar o endereço do Pedido de Suprimentos em URL_SISTEMA.');
  // semPdf: só o resumo (abre a janela rápido); o PDF é buscado só na hora de enviar
  var r = UrlFetchApp.fetch(URL_SISTEMA + (URL_SISTEMA.indexOf('?') === -1 ? '?' : '&') + 'envioCarga=' + encodeURIComponent(t) + (semPdf ? '&semPdf=1' : ''), { muteHttpExceptions: true, followRedirects: true });
  var txt = r.getContentText();
  try { return JSON.parse(txt); }
  catch (e) { throw new Error('Não consegui falar com o Pedido de Suprimentos. Confira o endereço em URL_SISTEMA e se ele está publicado para "Qualquer pessoa".'); }
}

function euSou_() { try { return String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { return ''; } }

/** Tela: resumo do que vai ser enviado (antes de clicar em Enviar). */
function resumoEnvio(t) {
  var c = carga_(t, true);
  if (c.erro) return { erro: c.erro, jaEnviado: !!c.jaEnviado };
  var eu = euSou_(), rem = String(c.remetente || '').toLowerCase();
  return {
    forn: c.forn, para: c.para, cc: c.cc, assunto: c.assunto, corpo: c.corpo, pdfNome: c.pdfNome,
    lojas: c.lojas, pedidos: (c.numeros || []).length, entrega: c.entrega, por: c.por,
    remetente: rem, eu: eu, contaCerta: !rem || eu === rem
  };
}

/** Envia o e-mail PELA CONTA DE QUEM ABRIU e avisa o sistema para marcar os pedidos. */
function enviarAgora(t) {
  var c = carga_(t);
  if (c.erro) throw new Error(c.erro);
  var eu = euSou_(), rem = String(c.remetente || '').toLowerCase();
  if (rem && eu !== rem) throw new Error('Você está conectado como ' + (eu || '(conta desconhecida)') + '. Para enviar, entre com a conta ' + rem + '.');
  var pdf = Utilities.newBlob(Utilities.base64Decode(c.pdfB64), 'application/pdf', c.pdfNome);
  var op = { to: c.para, subject: c.assunto, body: c.corpo, attachments: [pdf], name: c.nomeDe };
  if (c.cc) op.cc = c.cc;
  MailApp.sendEmail(op);
  var aviso = '';
  try {
    aviso = UrlFetchApp.fetch(URL_SISTEMA + (URL_SISTEMA.indexOf('?') === -1 ? '?' : '&') + 'envioFeito=' + encodeURIComponent(t) + '&quem=' + encodeURIComponent(eu),
      { muteHttpExceptions: true, followRedirects: true }).getContentText();
  } catch (e) {}
  return { ok: true, registrado: aviso.indexOf('"ok":true') !== -1, para: c.para, forn: c.forn };
}

/** Rode no editor uma vez para conferir a configuração (e já autorizar). */
function conferir() {
  Logger.log('Conta: ' + euSou_());
  Logger.log('URL_SISTEMA: ' + URL_SISTEMA);
  Logger.log('Cota de e-mails hoje: ' + MailApp.getRemainingDailyQuota());
}
