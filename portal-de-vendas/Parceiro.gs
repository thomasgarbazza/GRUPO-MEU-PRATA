/**
 * LINK DO PARCEIRO — pedidos de VERDURAS DE CHÃO (diário e de segunda)
 *
 * Como funciona:
 *  - O parceiro abre o link (sem senha, sem prazo de vencimento), digita o e-mail autorizado e vê o pedido EM TEMPO REAL
 *    (diário ou de segunda): só as lojas e os produtos que têm pedido. Ele só pode ver, baixar Excel/PDF e confirmar
 *    que pegou: não altera nada.
 *  - Se o pedido mudar depois da confirmação, o parceiro e o comprador veem o aviso "mudou depois da confirmação".
 *  - Gestão (só comprador com acesso ao pedido de verduras de chão): e-mails autorizados e "gerar link novo"
 *    (o link antigo para de funcionar na hora).
 *
 * Propriedades do script (criadas sozinhas): PARCEIRO_CHAVE (parte secreta do link), PARCEIRO_EMAILS,
 * PARCEIRO_CONF_diario e PARCEIRO_CONF_segunda (última confirmação).
 * Funções terminadas em "_" não podem ser chamadas pelo navegador.
 */
const PARCEIRO = {
  EMAIL_PADRAO: 'hortijr.hortalicas@gmail.com',
  PALAVRA: 'VERDURAS DE CHAO'       // nome do pedido (sem acento) que entra no link
};

// ---------------- qual pedido é qual ----------------
function parceiroTipo_(aba) {
  const s = norm_(aba);
  if (s.indexOf(PARCEIRO.PALAVRA) < 0) return '';
  return s.indexOf('SEGUNDA') >= 0 ? 'segunda' : 'diario';
}

/** { diario: 'nome do pedido', segunda: 'nome do pedido' } */
function parceiroAbas_() {
  const r = { diario: '', segunda: '' };
  nomesAbasComprador_(SpreadsheetApp.getActive()).forEach(function (n) {
    const t = parceiroTipo_(n);
    if (t && !r[t]) r[t] = n;
  });
  return r;
}

function parceiroValidarComprador_(login, senha, aba) {
  const a = validarComprador_(login, senha, aba);
  if (!parceiroTipo_(aba)) throw new Error('O link do parceiro é só para os pedidos de VERDURAS DE CHÃO.');
  return a;
}

// ---------------- chave do link e e-mails ----------------
function parceiroChave_() {
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty('PARCEIRO_CHAVE');
  if (!k) { k = Utilities.getUuid().replace(/-/g, ''); p.setProperty('PARCEIRO_CHAVE', k); }
  return k;
}

function parceiroEmails_() {
  const v = PropertiesService.getScriptProperties().getProperty('PARCEIRO_EMAILS');
  return String(v == null ? PARCEIRO.EMAIL_PADRAO : v).split(/[;,\s]+/).map(function (e) { return e.trim().toLowerCase(); }).filter(String);
}

function parceiroLink_() {
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  return url ? url + '?parceiro=' + parceiroChave_() : '';
}

/** Confere chave do link + e-mail. Espera um pouco no erro para dificultar tentativas. */
function parceiroConferir_(chave, email) {
  const k = PropertiesService.getScriptProperties().getProperty('PARCEIRO_CHAVE');
  if (!k || String(chave || '') !== k) { Utilities.sleep(800); throw new Error('Este link não vale mais. Peça o link novo ao comprador.'); }
  const e = String(email || '').trim().toLowerCase();
  if (!e || parceiroEmails_().indexOf(e) < 0) { Utilities.sleep(800); throw new Error('E-mail não autorizado. Confira o e-mail digitado.'); }
  return e;
}

// ---------------- página do parceiro (chamada pelo doGet) ----------------
function parceiroPagina_(chave) {
  const t = HtmlService.createTemplateFromFile('Parceiro');
  t.chaveJson = JSON.stringify(String(chave || '')).replace(/</g, '\\u003c');
  const pagina = t.evaluate()
    .setTitle('Pedido Verduras de Chão - Meu Prata / Redefruti')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  try { definirIcone_(pagina); } catch (e) {}
  return pagina;
}

// ---------------- o pedido agora: só o que foi pedido ----------------
function parceiroPediu_(v) {
  const s = String(v == null ? '' : v).trim();
  return s !== '' && !/^0+([.,]0+)?$/.test(s) && vcTemValor_(s);
}

function parceiroMontar_(aba) {
  const ss = SpreadsheetApp.getActive();
  const sh = abaPedido_(ss, aba);
  if (!sh) throw new Error('Pedido não encontrado: ' + aba);
  const A = lerGrade_(vcLerGrade_(ss, sh, aba), aba);
  if (!A) throw new Error('O pedido ' + aba + ' não tem o cabeçalho padrão.');
  const nums = Object.keys(A.lojas).sort(function (x, y) { return Number(x) - Number(y); });
  const lojasCom = nums.filter(function (n) { return A.lojas[n].ped.some(parceiroPediu_); });
  const itens = [];
  A.produtos.forEach(function (p, k) {
    if (!lojasCom.some(function (n) { return parceiroPediu_(A.lojas[n].ped[k]); })) return;
    let total = 0, soNumero = true;
    const qtd = lojasCom.map(function (n) {
      const v = A.lojas[n].ped[k];
      if (!parceiroPediu_(v)) return '';
      const x = vcNumero_(v);
      if (typeof x === 'number') total += x; else soNumero = false;
      return String(v).trim();
    });
    itens.push({ cod: p.cod || '', descricao: p.descricao || '', emb: p.qtdCx || '', qtd: qtd, total: soNumero ? total : (total ? total + ' +' : '') });
  });
  return { pedido: aba, oferta: A.oferta || '', periodo: A.periodo || '',
    lojas: lojasCom.map(function (n) { return { loja: n, nome: A.lojas[n].nome || ('LOJA ' + n) }; }), itens: itens };
}

function parceiroAgora_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
}

function parceiroConf_(tipo) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PARCEIRO_CONF_' + tipo) || 'null'); } catch (e) { return null; }
}

/** Os dois pedidos agora, com a situação da confirmação. */
function parceiroSituacao_() {
  if (typeof vtEsquecer_ === 'function') vtEsquecer_();   // lê a planilha na hora
  const abas = parceiroAbas_(), agora = parceiroAgora_(), r = {};
  ['diario', 'segunda'].forEach(function (t) {
    if (!abas[t]) { r[t] = null; return; }
    const d = parceiroMontar_(abas[t]);
    const ass = assinatura_(JSON.stringify([d.lojas, d.itens]));
    const c = parceiroConf_(t);
    r[t] = { pedido: abas[t], dados: d, assinatura: ass, atualizadoEm: agora,
      confirmadoEm: c ? c.em : '', confirmadoPor: c ? c.por : '', mudouDepois: !!(c && c.ass !== ass) };
  });
  return r;
}

// ---------------- COMPRADOR: gestão ----------------
function compradorParceiroInfo(login, senha, aba) {
  parceiroValidarComprador_(login, senha, aba);
  const s = parceiroSituacao_();
  const resumo = function (x) { return x ? { produtos: x.dados.itens.length, lojas: x.dados.lojas.length, confirmadoEm: x.confirmadoEm, mudouDepois: x.mudouDepois } : null; };
  return { link: parceiroLink_(), emails: parceiroEmails_(), tipo: parceiroTipo_(aba), situacao: { diario: resumo(s.diario), segunda: resumo(s.segunda) } };
}

function compradorParceiroEmails(login, senha, aba, texto) {
  parceiroValidarComprador_(login, senha, aba);
  const lista = String(texto || '').split(/[;,\s]+/).map(function (e) { return e.trim().toLowerCase(); }).filter(String);
  if (!lista.length) throw new Error('Informe pelo menos um e-mail.');
  const ruim = lista.filter(function (e) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); });
  if (ruim.length) throw new Error('E-mail inválido: ' + ruim.join(', '));
  PropertiesService.getScriptProperties().setProperty('PARCEIRO_EMAILS', lista.join(';'));
  return { emails: lista };
}

function compradorParceiroNovoLink(login, senha, aba) {
  parceiroValidarComprador_(login, senha, aba);
  PropertiesService.getScriptProperties().setProperty('PARCEIRO_CHAVE', Utilities.getUuid().replace(/-/g, ''));
  return { link: parceiroLink_() };
}

// ---------------- PARCEIRO: só ver e confirmar ----------------
function parceiroAbrir(chave, email) {
  parceiroConferir_(chave, email);
  return parceiroSituacao_();
}

/** Guarda quem confirmou, quando e qual versão do pedido estava na tela (assinatura). */
function parceiroConfirmar(chave, email, tipo, assinatura) {
  const e = parceiroConferir_(chave, email);
  if (tipo !== 'diario' && tipo !== 'segunda') throw new Error('Pedido inválido.');
  const c = { em: parceiroAgora_(), por: e, ass: String(assinatura || '') };
  PropertiesService.getScriptProperties().setProperty('PARCEIRO_CONF_' + tipo, JSON.stringify(c));
  return { confirmadoEm: c.em, confirmadoPor: c.por };
}
