// =====================================================================
// PEDIDO DE SUPRIMENTOS — GRUPO MEU PRATA / REDE FRUTI
// Planilha de dados: 01 BD_Pedido_Suprimentos
//
// Abas da planilha de dados:
//   BASE PRODUTOS  A PRODUTO · B UNIDADE DE MEDIDA · C TIPO · D FORNECEDOR · E TIPO LOJA · F VALOR
//                  TIPO LOJA = AMBOS, PONTO QUENTE, PRODUÇÃO ou o NÚMERO da loja ("2" = só a loja 2; "2, 5" = lojas 2 e 5)
//   USUARIOS       A E-MAIL (copiado da aba LOGIN) · B PERFIL (LOJA / ADM / EDITOR / LEITOR) · C NOME (opcional, só para mostrar)
//   LOJAS          A LOJA (e-mail igual ao login) · B TIPO LOJA (PONTO QUENTE / PRODUÇÃO) · C Nº LOJA (vazio = número do e-mail)
//   PEDIDOS        criada sozinha — cada linha é um item de um pedido
//
// Cada pedido é de UMA loja e de UM fornecedor.
//   DEPROL: a loja vê todos os produtos marcados AMBOS.
//   SELLPACK (e qualquer outro): a loja vê os produtos AMBOS + os do tipo dela (aba LOJAS).
//
// Perfis:
//   LOJA   faz pedidos e acompanha os da própria loja
//   LEITOR vê os pedidos de todas as lojas, o relatório e imprime
//   EDITOR o mesmo + muda o status (EM ATENDIMENTO, ATENDIDO, CANCELADO) + faz pedido em nome de uma loja
//          + gera links de fornecedor e valida cotações
//   ADM    tudo pelo site: status (inclusive reabrir), itens de qualquer pedido, produtos e valores,
//          perfis dos usuários e tipo das lojas
//
// Login: aba LOGIN da planilha padrão de logins (A usuário · B senha em hash SHA-256).
// Precisa da propriedade de script SSO_CHAVE (a mesma de todos os portais).
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================

var CONFIG = {
  PLANILHA_DADOS: '1zm1zdOK31Ox5EbJN8GKtw1M8md6o-k5HVhC3uH2qG08',
  PLANILHA_LOGIN: '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y',
  ABA_LOGIN: 'LOGIN',
  ABA_PRODUTOS: 'BASE PRODUTOS',
  ABA_PEDIDOS: 'PEDIDOS',
  ABA_LOJAS: 'LOJAS',
  ABA_USUARIOS: 'USUARIOS',
  DIAS_HISTORICO: 60,          // quantos dias de pedidos aparecem nas consultas
  STATUS_NOVO: 'ENVIADO',      // só pedidos com este status podem ser alterados/cancelados pela loja
  // ENVIADO = a loja enviou · PEDIDO AO FORNECEDOR = a equipe já mandou ao fornecedor (e-mail) · ATENDIDO = entregue
  STATUS_LISTA: ['ENVIADO', 'EM ATENDIMENTO', 'PEDIDO AO FORNECEDOR', 'ATENDIDO', 'CANCELADO'],
  PERFIS: ['LOJA', 'ADM', 'EDITOR', 'LEITOR'],
  VERSAO: '27/11 · 52ª versão'
};

var SETOR_PQ = 'PONTO QUENTE';
var SETOR_PROD = 'PRODUÇÃO';
var SETOR_AMBOS = 'AMBOS';
var SSO_VALIDADE_HORAS = 8;

// Sugestão de pedido
var SUGESTAO_MIN_PEDIDOS = 6;   // a sugestão aparece a partir deste nº de pedidos da loja para o fornecedor
var SUGESTAO_JANELA = 12;       // usa no máximo os últimos N pedidos para calcular
var DIAS_FREQUENTE = 60;        // pedido nos últimos N dias = "Pedidos frequentes"

// Colunas da aba PEDIDOS (0 = A)
var CAB_PEDIDOS = ['Nº PEDIDO', 'DATA', 'LOJA', 'TIPO LOJA', 'FORNECEDOR', 'TIPO', 'PRODUTO', 'UNIDADE',
  'QUANTIDADE', 'OBSERVAÇÃO', 'STATUS', 'ATUALIZADO EM', 'ATUALIZADO POR', 'ID PRODUTO', 'ESTOQUE', 'VALOR UNIT.', 'VALOR TOTAL',
  'ENVIADO AO FORNECEDOR EM', 'ENTREGA DESEJADA', 'RECEBIDO EM', 'QTD RECEBIDA', 'RECEBIDO POR'];
var P = { NUM: 0, DATA: 1, LOJA: 2, SETOR: 3, FORN: 4, TIPO: 5, PROD: 6, UN: 7, QTD: 8, OBS: 9, STATUS: 10, ATUAL: 11, POR: 12, ID: 13, EST: 14, VU: 15, VT: 16, FEM: 17, ENTREGA: 18,
  REC: 19, QREC: 20, RPOR: 21 };

// =====================================================================
// PARÂMETROS (aba PARAMETROS) — editados pelo site (ADM e EDITOR), sem mexer na planilha
// =====================================================================
var ABA_PARAMETROS = 'PARAMETROS';
var PARAMETROS_PADRAO = [
  ['DIAS_FREQUENTE', 60, 'Produto pedido nos últimos N dias = "Pedidos frequentes" (o resto vai para "Não pedidos")'],
  ['SUGESTAO_MIN_PEDIDOS', 6, 'A sugestão de pedido aparece a partir deste nº de pedidos da loja para o fornecedor'],
  ['FREQUENTES_MIN_PEDIDOS', 6, 'A separação "Pedidos frequentes" × "Não pedidos" (na tela e na ficha) só começa a partir deste nº de pedidos da loja para o fornecedor. Antes disso aparece a lista completa'],
  ['DIAS_HISTORICO', 60, 'Quantos dias de pedidos aparecem nas consultas, no consolidado e no painel da semana'],
  ['DIAS_CONTAGEM_ANTIGA', 15, 'Contagem de estoque com mais de N dias recebe o aviso "contagem antiga"'],
  ['PLANILHA_ANTIGA_ID', '1BtNLS_n4h6cN_DCfJlGyH8gjkALgu6llbYOlxa6sl5s', 'Planilha antiga "PEDIDO DE EMBALAGEM DA SEMANA" usada em "Importar planilha antiga" (pode colar o link inteiro)'],
  ['DIAS_DE_PEDIDO', 'SEXTA, SÁBADO', 'Dias da semana em que as lojas fazem o pedido (ex.: SEXTA, SÁBADO). Aparece como lembrete para a loja e no painel da semana'],
  ['LOJA_DIAS_LIBERADOS', 'TODOS', 'Dias da semana em que a LOJA consegue digitar/alterar pedido (ex.: SEXTA, SÁBADO). TODOS = qualquer dia. ADM e EDITOR sempre conseguem'],
  ['LOJA_DIAS_BLOQUEADOS', '', 'Dias da semana em que a LOJA NÃO consegue digitar/alterar pedido (ex.: DOMINGO, SEGUNDA). Vale por cima dos liberados. Vazio = nenhum bloqueio extra'],
  ['CICLO_COMECA_NA', 'QUARTA', 'Dia da semana em que começa o PEDIDO DA SEMANA (o ciclo vai desse dia até a véspera dele na semana seguinte). Ex.: QUARTA = de quarta a terça. O painel da semana e o Consolidado trabalham com 1 ciclo por vez'],
  ['LOJA_DIAS_ATRASO', 'DOMINGO, SEGUNDA, TERÇA', 'Dias em que o pedido digitado pela LOJA entra como ATRASADO: vira um chamado aberto e só vale depois que ADM ou EDITOR validar. Vazio ou NÃO = não usa atraso'],
  ['FINALIZAR_QUANDO', 'SEXTA 20', 'Dia e hora em que os pedidos que estão com o fornecedor (prazo de entrega vencido) viram ATENDIDO sozinhos, se a loja não apontou que nada chegou (ex.: SEXTA 20). Escreva NÃO para desligar'],
  ['EMAIL_REMETENTE_NOME', 'Grupo Meu Prata — Compras', 'Nome que aparece como remetente no e-mail ao fornecedor'],
  ['EMAIL_COPIA_PADRAO', '', 'E-mail(s) que recebem cópia de todo pedido enviado ao fornecedor (separe por vírgula)'],
  ['ENTREGA_DIA_SEMANA', 'SEXTA', 'Prazo de entrega do fornecedor: até que dia da semana (SEGUNDA, TERÇA, QUARTA, QUINTA, SEXTA ou SÁBADO). Vem preenchido no envio ao fornecedor e dá para mudar lá'],
  ['ENTREGA_SEMANAS_DEPOIS', 1, 'Prazo de entrega: quantas semanas depois do envio (1 = semana seguinte). Ex.: SEXTA + 1 = sexta-feira da semana seguinte'],
  ['URL_ENVIO_SUPRIMENTOS', '', 'Endereço (/exec) do app "Envio Suprimentos". Preenchido: o e-mail ao fornecedor sai da conta do chefe de Suprimentos (na 1ª vez o Google pede a permissão dele). Vazio: sai pela conta que publicou o sistema'],
  ['EMAIL_REMETENTE','suprimentos@grupomeuprata.com.br', 'E-mail que ENVIA o pedido ao fornecedor e recebe as respostas. A conta que publicou o sistema precisa ser este e-mail ou tê-lo em Gmail › Configurações › Contas › "Enviar e-mail como"'],
  ['EMPRESA_NOME', 'Grupo Meu Prata', 'Nome (ou razão social) no cabeçalho do PDF do pedido'],
  ['EMPRESA_CNPJ', '', 'CNPJ no cabeçalho do PDF do pedido (deixe vazio para não mostrar)'],
  ['EMPRESA_ENDERECO', '', 'Endereço no cabeçalho do PDF do pedido (deixe vazio para não mostrar)'],
  ['EMPRESA_TELEFONE', '', 'Telefone/WhatsApp de Suprimentos no PDF do pedido (deixe vazio para não mostrar)'],
  ['LOGO_PDF_URL', 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=480,fit=crop/A3QEzL24VrhovZWw/logo-colorida-dOqlRrGy4rUyV32P.png', 'Endereço da imagem da logo usada no PDF do pedido (PNG ou JPG)'],
  ['PDF_LOJAS_POR_FOLHA', 12, 'No PDF do pedido, quantas lojas (colunas) cabem em cada folha da "Distribuição por loja". Mais lojas que isso = mais folhas'],
  ['ARQUIVAR_APOS_DIAS', 180, 'Pedidos com mais de N dias vão sozinhos para a aba PEDIDOS ARQUIVO (mantém o site rápido). O relatório continua enxergando o arquivo'],
  ['BACKUP_MANTER', 10, 'Quantas cópias de segurança (backups diários da planilha) ficam guardadas no Drive; as mais antigas são apagadas'],
  ['LEMBRETE_PEDIDO_QUANDO', 'SÁBADO 11', 'Dia e hora do e-mail automático para as lojas que ainda NÃO fizeram o pedido da semana (ex.: SÁBADO 11). Escreva NÃO para desligar'],
  ['LEMBRETE_RECEBIMENTO_QUANDO', 'SEGUNDA 9', 'Dia e hora do e-mail automático para as lojas com pedido entregue SEM confirmação de recebimento (ex.: SEGUNDA 9). Escreva NÃO para desligar'],
  ['LEMBRETE_RESUMO_PARA', '', 'E-mail(s) que recebem o resumo dos lembretes (quem pediu / quem falta). Vazio = o e-mail de Suprimentos (EMAIL_REMETENTE)'],
  ['EMAIL_ASSUNTO', 'Pedido de suprimentos — {FORNECEDOR} — {DATA}', 'Assunto do e-mail. Pode usar {FORNECEDOR}, {DATA}, {LOJAS}, {ENTREGA}'],
  ['EMAIL_MENSAGEM', 'Olá!\n\nSegue em anexo o pedido de suprimentos do Grupo Meu Prata ({LOJAS} loja(s)).\nEntrega desejada até: {ENTREGA}.\n\nPor favor, confirme o recebimento deste pedido e o prazo de entrega.\n\nObrigado,\n{REMETENTE}',
    'Texto do e-mail. Pode usar {FORNECEDOR}, {DATA}, {LOJAS}, {ENTREGA}, {REMETENTE}']
];
var _paramCache = null;

function abaParametros_() { return _abas.parametros || (_abas.parametros = abaParametrosAbrir_()); }
function abaParametrosAbrir_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(ABA_PARAMETROS);
  if (aba && estruturaOk_('parametros')) return aba;
  marcarEstrutura_('parametros');
  if (!aba) {
    aba = ss.insertSheet(ABA_PARAMETROS);
    cabecalhoAzul_(aba, ['PARÂMETRO', 'VALOR', 'PARA QUE SERVE']);
    aba.getRange(2, 1, PARAMETROS_PADRAO.length, 3).setValues(PARAMETROS_PADRAO);
    aba.setColumnWidth(1, 220); aba.setColumnWidth(2, 420); aba.setColumnWidth(3, 560);
  } else {
    // parâmetro novo de uma versão mais nova: acrescenta com o valor padrão
    var tem = {};
    aba.getDataRange().getValues().slice(1).forEach(function (r) { if (r[0]) tem[String(r[0]).trim()] = true; });
    var faltam = PARAMETROS_PADRAO.filter(function (p) { return !tem[p[0]]; });
    if (faltam.length) aba.getRange(aba.getLastRow() + 1, 1, faltam.length, 3).setValues(faltam);
  }
  return aba;
}

function lerParametros_() {
  if (_paramCache) return _paramCache;
  // VELOCIDADE (48ª versão): fora de uma gravação, os parâmetros vêm da memória rápida (2 min)
  if (_memo) { var rapido = memLer_('parametros'); if (rapido) return (_paramCache = rapido); }
  var mapa = lerParametrosPlanilha_();
  if (!Object.keys(mapa).some(function (k) { return mapa[k] instanceof Date; })) memGravar_('parametros', mapa);
  return (_paramCache = mapa);
}
function lerParametrosPlanilha_() {
  var mapa = {};
  PARAMETROS_PADRAO.forEach(function (p) { mapa[p[0]] = p[1]; });
  abaParametros_().getDataRange().getValues().slice(1).forEach(function (r) {
    var k = String(r[0] || '').trim();
    if (k && r[1] !== '' && r[1] !== null) mapa[k] = r[1];
  });
  return mapa;
}

// ---------------------------------------------------------------------
// VELOCIDADE (48ª versão): MEMÓRIA RÁPIDA (CacheService), compartilhada entre os usuários
// Guarda por pouco tempo o que muda pouco e custa uma leitura de planilha a cada chamada:
//   produtos e parâmetros (2 min) · resumo dos rascunhos (45 s) · lista de logins SEM senha (5 min).
// Toda gravação feita pelo próprio sistema limpa a memória (comTrava_), e o botão "Atualizar" da tela também.
// Nada aqui decide o que a pessoa pode ver: o perfil é sempre lido da aba USUARIOS, na hora.
// ---------------------------------------------------------------------
var MEM_SEGUNDOS = 120;
function memChave_(k) { return 'mem48:' + k; }
function memLer_(k) { try { var t = CacheService.getScriptCache().get(memChave_(k)); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
function memGravar_(k, v, seg) { try { var t = JSON.stringify(v); if (t.length < 95000) CacheService.getScriptCache().put(memChave_(k), t, seg || MEM_SEGUNDOS); } catch (e) {} }
/** Limpa o que o próprio sistema pode ter mudado (a lista de logins não: ela vem de outra planilha e vence sozinha em 5 min). */
function memLimpar_() { try { CacheService.getScriptCache().removeAll([memChave_('produtos'), memChave_('parametros'), memChave_('rasc')]); } catch (e) {} }
function paramNum_(k) { var n = Number(lerParametros_()[k]); return isFinite(n) && n > 0 ? n : Number((PARAMETROS_PADRAO.filter(function (p) { return p[0] === k; })[0] || [0, 0])[1]); }
function paramTxt_(k) { var v = lerParametros_()[k]; return v === null || v === undefined ? '' : String(v); }

// =====================================================================
// FORNECEDORES (aba FORNECEDORES) — e-mails e prazo de entrega, editados pelo site
// =====================================================================
var ABA_FORNECEDORES = 'FORNECEDORES';
var CAB_FORN = ['FORNECEDOR', 'E-MAILS (PARA)', 'CÓPIA (CC)', 'PRAZO DE ENTREGA (DIAS)', 'CONTATO', 'OBSERVAÇÃO'];
var FORNECEDORES_PADRAO = [
  ['DEPROL', 'vendas@fornecedor-limpeza.example', '', 3, 'Contato do fornecedor de limpeza', ''],
  ['SELLPACK', 'vendas@fornecedor-embalagens.example', '', 3, 'Contato do fornecedor de embalagens', '']
];

function abaFornecedores_() { return _abas.fornecedores || (_abas.fornecedores = abaFornecedoresAbrir_()); }
function abaFornecedoresAbrir_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(ABA_FORNECEDORES);
  if (!aba) {
    aba = ss.insertSheet(ABA_FORNECEDORES);
    cabecalhoAzul_(aba, CAB_FORN);
    aba.getRange(2, 1, FORNECEDORES_PADRAO.length, CAB_FORN.length).setValues(FORNECEDORES_PADRAO);
    aba.setColumnWidth(1, 140); aba.setColumnWidth(2, 460); aba.setColumnWidth(3, 260); aba.setColumnWidth(4, 110); aba.setColumnWidth(5, 260); aba.setColumnWidth(6, 260);
  }
  return aba;
}

/** Configuração de cada fornecedor (inclui os que estão na BASE PRODUTOS e ainda não foram cadastrados). */
function lerFornecedoresCfg_() {
  var mapa = {}, lista = [];
  valoresAba_('fornecedores', abaFornecedores_).slice(1).forEach(function (r, i) {
    var f = String(r[0] || '').trim().toUpperCase();
    if (!f || mapa[f]) return;
    mapa[f] = { fornecedor: f, para: String(r[1] || ''), cc: String(r[2] || ''), prazo: Number(r[3]) || '', contato: String(r[4] || ''), obs: String(r[5] || ''), linha: i + 2 };
    lista.push(mapa[f]);
  });
  lerProdutos_().forEach(function (p) {
    if (!mapa[p.fornecedor]) { mapa[p.fornecedor] = { fornecedor: p.fornecedor, para: '', cc: '', prazo: '', contato: '', obs: '', linha: 0 }; lista.push(mapa[p.fornecedor]); }
  });
  return { mapa: mapa, lista: lista };
}

/** Tela de Parâmetros (ADM e EDITOR). */
function admParametros(passe) {
  exigirEquipe_(passe);
  var aba = abaParametros_(), lista = [];
  aba.getDataRange().getValues().slice(1).forEach(function (r) { if (r[0]) lista.push({ chave: String(r[0]).trim(), valor: r[1] === null ? '' : String(r[1]), descricao: String(r[2] || '') }); });
  return comMemo_(function () { return { parametros: lista, fornecedores: lerFornecedoresCfg_().lista, lojasExtras: listarLojasExtras_() }; });
}

function salvarParametro(passe, chave, valor) {
  var u = exigirEquipe_(passe);
  chave = String(chave || '').trim();
  var padrao = PARAMETROS_PADRAO.filter(function (p) { return p[0] === chave; })[0];
  if (!padrao) throw new Error('Parâmetro desconhecido: ' + chave);
  if (typeof padrao[1] === 'number') {
    var n = Number(String(valor).replace(',', '.'));
    if (!isFinite(n) || n <= 0 || n > 3650) throw new Error('Valor inválido para ' + chave + ': use um número maior que zero.');
    valor = Math.round(n);
  } else valor = textoSeguro_(String(valor || '').substring(0, 3000));
  comTrava_(function () {
    var aba = abaParametros_(), dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) if (String(dados[i][0]).trim() === chave) { aba.getRange(i + 1, 2).setValue(valor); return; }
    aba.appendRow([chave, valor, padrao[2]]);
  });
  _paramCache = null;
  return admParametros(passe);
}

function salvarFornecedorCfg(passe, f) {
  exigirEquipe_(passe);
  f = f || {};
  var forn = String(f.fornecedor || '').trim().toUpperCase();
  if (!forn) throw new Error('Fornecedor inválido.');
  var lista = function (s) {
    var emails = String(s || '').split(/[,;\s]+/).map(function (e) { return e.trim(); }).filter(Boolean);
    emails.forEach(function (e) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('E-mail inválido: ' + e); });
    return emails.join(', ');
  };
  var linha = [forn, lista(f.para), lista(f.cc), f.prazo === '' || f.prazo === null || f.prazo === undefined ? '' : Math.max(0, Math.round(Number(f.prazo) || 0)),
    textoSeguro_(String(f.contato || '').substring(0, 200)), textoSeguro_(String(f.obs || '').substring(0, 500))];
  comTrava_(function () {
    var aba = abaFornecedores_(), dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) if (String(dados[i][0]).trim().toUpperCase() === forn) { aba.getRange(i + 1, 1, 1, CAB_FORN.length).setValues([linha]); return; }
    aba.appendRow(linha);
  });
  return admParametros(passe);
}
// BASE PRODUTOS: F = VALOR (preço unitário, lançado pelo ADM no site ou direto na planilha)
var COL_VALOR = 6;

// =====================================================================
// WEB APP
// =====================================================================
function doGet(e) {
  // conversa com o app "Envio Suprimentos" (o e-mail ao fornecedor sai da conta do chefe de Suprimentos)
  if (e && e.parameter && e.parameter.envioCarga) return envioCargaJson_(e.parameter.envioCarga, e.parameter.semPdf === '1');
  if (e && e.parameter && e.parameter.envioFeito) return envioFeitoJson_(e.parameter.envioFeito, e.parameter.quem);

  var template = HtmlService.createTemplateFromFile('Index');

  // Link do fornecedor (?fornecedor=...): abre a tela de valores, sem login
  var linkForn = e && e.parameter ? e.parameter.fornecedor : null;
  if (linkForn) {
    template.sessaoJson = JSON.stringify({ linkFornecedor: String(linkForn).replace(/[^A-Za-z0-9]/g, '').substring(0, 80) }).replace(/</g, '\\u003c');
    template.versao = CONFIG.VERSAO;
    var paginaForn = template.evaluate()
      .setTitle('Tabela de preços - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    definirIcone_(paginaForn);
    return paginaForn;
  }

  // Veio do Portal com ?token=... → entra direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) {
    try {
      var usuario = validarTokenSSO_(token);
      var linha = usuario ? buscarUsuarioLogin_(usuario) : null;
      if (linha) sessao = montarSessao_(linha);
    } catch (erro) { sessao = { sucesso: false, erro: erro.message }; }
    // aberto de dentro do Portal: o site esconde a barra do topo e o rodapé (o Portal já tem os dele)
    if (sessao) sessao.viaPortal = true;
  }
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  template.versao = CONFIG.VERSAO;

  var pagina = template.evaluate()
    .setTitle('Pedido de Suprimentos - Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon) — bloco padrão
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

function definirIcone_(pagina) {
  var opcoes = [
    'https://lh3.googleusercontent.com/d/' + ICONE_ID_DRIVE + '=w64',
    'https://drive.google.com/uc?export=download&id=' + ICONE_ID_DRIVE + '&format=png',
    ICONE_RESERVA
  ];
  for (var i = 0; i < opcoes.length; i++) {
    try { pagina.setFaviconUrl(opcoes[i]); return opcoes[i]; } catch (erro) {}
  }
  return '';
}

function conferirIcone() {
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN (aba LOGIN da planilha padrão) + LOGIN ÚNICO (SSO)
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto (Configurações do projeto → Propriedades do script).");
  return chave;
}

function gerarHashSHA256_(texto) {
  if (!texto) return '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  var txt = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i]; if (b < 0) b += 256;
    var s = b.toString(16); if (s.length == 1) s = '0' + s;
    txt += s;
  }
  return txt.toLowerCase();
}

function pareceHash_(valor) { return /^[0-9a-f]{64}$/i.test(valor); }

function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return gerarHashSHA256_(digitada) === salva.toLowerCase();
  return salva === digitada;
}

function gerarTokenSSO_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  var assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, getChaveSSO_()));
  return dadosB64 + '.' + assinatura;
}

function validarTokenSSO_(token) {
  try {
    var partes = token.toString().split('.');
    if (partes.length !== 2) return null;
    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// ---- Manter conectado (senha 1x por dia) ----
function assinarDia_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSSO_() + '|manter-conectado'));
}

function marcaDaSenha_(senha) {
  return assinarDia_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim()).substring(0, 16);
}

function gerarTokenDia_(linha) {
  var agora = new Date();
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), 'HH:mm:ss').split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

/** Chamada pelo navegador ao abrir com "Manter conectado" marcado. */
function retomarSessao(tokenDia, lojaId, comDados) {
  var s = retomarSessao_(tokenDia);
  return comDados === true ? comDados_(s, lojaId) : s;
}
function retomarSessao_(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || assinarDia_(partes[0]) !== partes[1]) return { sucesso: false };
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };
    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false };
    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

/** Login com usuário e senha. */
function entrar(usuario, senha, lojaId, comDados) {
  var linha = buscarUsuarioLogin_(usuario || '');
  if (!linha || !senhaConfere_(senha, linha.senha)) throw new Error('E-mail ou senha inválidos.');
  var s = montarSessao_(linha);
  return comDados === true ? comDados_(s, lojaId) : s;
}

function normalizarUsuario_(usuario) {
  return (usuario || '').toString().trim().toLowerCase().replace(/\s+/g, '');
}

// A planilha central de login é aberta no máximo UMA vez por chamada; cada aba dela é lida UMA vez.
var _ssLogin = null, _loginDados = null, _externosDados = null;
function planilhaLogin_() { return _ssLogin || (_ssLogin = SpreadsheetApp.openById(CONFIG.PLANILHA_LOGIN)); }

function lerLogin_() {
  if (_loginDados) return _loginDados;
  var aba = planilhaLogin_().getSheetByName(CONFIG.ABA_LOGIN);
  if (!aba) throw new Error('Aba "' + CONFIG.ABA_LOGIN + '" não encontrada na planilha de logins.');
  return (_loginDados = aba.getDataRange().getValues());
}

/** Procura SÓ na aba LOGIN (usuários padrão). */
function buscarNaLogin_(usuario) {
  var dados = lerLogin_();
  var alvo = normalizarUsuario_(usuario);
  if (!alvo) return null;
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] && normalizarUsuario_(dados[i][0]) === alvo) {
      return { nome: dados[i][0].toString().trim(), senha: dados[i][1] };
    }
  }
  return null;
}

/**
 * Quem é o usuário: primeiro a aba LOGIN (usuário padrão); se não estiver lá, a aba USUARIOS EXTERNOS
 * (criados pelo ADM no Portal de Links). Se o mesmo login existir nas duas, vale o da LOGIN.
 * O externo só é devolvido se estiver ATIVO e com ESTE projeto liberado — senão é como se não existisse.
 */
function buscarUsuarioLogin_(usuario) {
  var padrao = buscarNaLogin_(usuario);
  if (padrao) return padrao;
  var ex = buscarExterno_(usuario);
  return ex && ex.entra ? { nome: ex.usuario, senha: ex.senha, externo: true, nomePessoa: ex.nome } : null;
}

// =====================================================================
// USUÁRIOS EXTERNOS (47ª versão) — aba USUARIOS EXTERNOS da planilha central de login
// A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO) · E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS
// Este projeto SÓ LÊ essa aba. O externo entra se ATIVO = SIM e a coluna G tiver o ID deste projeto.
// Aqui dentro o externo é SEMPRE LEITOR (só consulta) e NUNCA ADM — não importa o que esteja escrito em planilha.
// =====================================================================
// Cole aqui o link publicado deste projeto (o que termina em /exec), igual ao cadastrado no Portal de Links.
// Pode colar o link inteiro ou só o trecho entre /s/ e /exec. Vazio = usa o endereço que o Google informar (reserva).
var LINK_DESTE_PROJETO = '';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
var PERFIL_EXTERNO = 'LEITOR';

/** ID da implantação deste projeto (trecho do link entre /s/ e /exec). */
function idDesteProjeto_() {
  var doLink = function (t) { t = String(t || '').trim(); var m = t.match(/\/s\/([^\/\s?#]+)/); return m ? m[1] : (/^[A-Za-z0-9_-]{20,}$/.test(t) ? t : ''); };
  var id = doLink(LINK_DESTE_PROJETO);
  if (id) return { id: id, origem: 'constante LINK_DESTE_PROJETO' };
  try { id = doLink(ScriptApp.getService().getUrl()); } catch (e) { id = ''; }
  return { id: id, origem: id ? 'endereço informado pelo Google (reserva)' : 'não encontrado' };
}

/** Lê a aba USUARIOS EXTERNOS uma vez por chamada. Aba inexistente ou planilha fora do ar = lista vazia (ninguém externo entra; os padrão seguem normais). */
function lerExternos_() {
  if (_externosDados) return _externosDados;
  var linhas = [];
  try {
    var aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS);
    if (aba && aba.getLastRow() > 1) linhas = aba.getRange(2, 1, aba.getLastRow() - 1, 7).getValues();
  } catch (e) { linhas = []; }
  var meu = idDesteProjeto_().id;
  _externosDados = linhas.filter(function (r) { return String(r[0] || '').trim(); }).map(function (r) {
    var ativo = semAcento_(r[3]).trim() === 'SIM';
    var projetos = String(r[6] || '').split(/\s+/).filter(String);
    var liberado = !!meu && projetos.indexOf(meu) !== -1;
    var senhaOk = pareceHash_(String(r[1] || '').trim());
    return {
      usuario: String(r[0]).trim(), senha: String(r[1] || '').trim(), nome: String(r[2] || '').trim(),
      ativo: ativo, liberado: liberado, entra: ativo && liberado && senhaOk,
      motivo: !ativo ? 'ATIVO não é SIM' : !meu ? 'este projeto não sabe o próprio ID (preencha LINK_DESTE_PROJETO)' : !liberado ? 'este projeto não está na coluna PROJETOS LIBERADOS'
        : !senhaOk ? 'a coluna SENHA não tem um hash válido' : 'ativo e com este projeto liberado'
    };
  });
  return _externosDados;
}

function buscarExterno_(usuario) {
  var alvo = normalizarUsuario_(usuario);
  if (!alvo) return null;
  var lista = lerExternos_();
  for (var i = 0; i < lista.length; i++) if (normalizarUsuario_(lista[i].usuario) === alvo) return lista[i];
  return null;
}

/** RODE NO EDITOR: lista os usuários externos e diz, para cada um, se entra neste projeto e por quê. */
function conferirExternos() {
  var p = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (p.id || '(vazio)') + ' — ' + p.origem);
  if (!String(LINK_DESTE_PROJETO).trim()) Logger.log('⚠ LINK_DESTE_PROJETO está vazio: cole o link publicado no topo do bloco USUÁRIOS EXTERNOS para não depender da reserva.');
  var aba = null;
  try { aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS); } catch (e) { Logger.log('✖ Não consegui abrir a planilha central de login: ' + e.message); return; }
  if (!aba) { Logger.log('A aba "' + ABA_EXTERNOS + '" não existe na planilha central: nenhum externo entra (os usuários padrão seguem normais).'); return; }
  var lista = lerExternos_();
  if (!lista.length) { Logger.log('A aba "' + ABA_EXTERNOS + '" está vazia.'); return; }
  lista.forEach(function (x) {
    var repetido = false; try { repetido = !!buscarNaLogin_(x.usuario); } catch (e) {}
    Logger.log((x.entra && !repetido ? '✔ ENTRA (como ' + PERFIL_EXTERNO + ')' : '✖ NÃO ENTRA como externo') + ' · ' + x.usuario + (x.nome ? ' (' + x.nome + ')' : '') + ' — '
      + (repetido ? 'o mesmo login existe na aba LOGIN: vale o da LOGIN, com o perfil da aba USUARIOS' : x.motivo));
  });
  Logger.log(lista.filter(function (x) { return x.entra; }).length + ' de ' + lista.length + ' externo(s) liberado(s) para este projeto.');
}

/**
 * RODE NO EDITOR (preparação da Frente 2 — desempenho): mede quanto tempo o servidor leva em cada consulta,
 * como se fosse um ADM abrindo as telas. Não grava nada. Copie o resultado do registro e mande para o Claude.
 */
function medirDesempenho() {
  var zerar = function () { _ss = null; _abas = {}; _memo = null; _ssLogin = null; _loginDados = null; _externosDados = null; };
  var medir = function (nome, fn) {
    zerar();
    var a = Date.now(), r = null;
    try { r = fn(); Logger.log(nome + ': ' + (Date.now() - a) + ' ms' + (r && typeof r === 'object' ? ' · resposta ' + Math.round(JSON.stringify(r).length / 1024) + ' KB' : '')); }
    catch (e) { Logger.log(nome + ': ERRO — ' + e.message); }
    return r;
  };
  var adm = '';
  medir('Abrir a planilha de dados e ler USUARIOS', function () { var p = lerPerfis_(); Object.keys(p).forEach(function (k) { if (!adm && p[k] === 'ADM') adm = k; }); return null; });
  medir('Abrir a planilha central e ler LOGIN', function () { lerLogin_(); return null; });
  medir('Ler USUARIOS EXTERNOS', function () { planilhaLogin_(); var a = Date.now(); lerExternos_(); Logger.log('   (só a aba, com a planilha já aberta: ' + (Date.now() - a) + ' ms)'); return null; });
  if (!adm) { Logger.log('Não achei um ADM na aba USUARIOS para simular as telas.'); return; }
  var linha = buscarNaLogin_(adm);
  if (!linha) { Logger.log('O ADM "' + adm + '" não está na aba LOGIN.'); return; }
  var passe = gerarTokenSSO_(linha.nome);
  medir('Entrada (montar a sessão: perfil, nome, foto)', function () { return montarSessao_(linha); });
  medir('Conferir o passe (1ª vez, abre a planilha central)', function () { try { CacheService.getScriptCache().remove(memChave_('login')); } catch (e) {} usuarioDoPasse_(passe); return null; });
  medir('Conferir o passe (com a memória de 5 min)', function () { usuarioDoPasse_(passe); return null; });
  medir('carregar (abrir o sistema / botão Atualizar)', function () { return carregar(passe, ''); });
  medir('estoqueLojas (tela Estoque das lojas)', function () { return estoqueLojas(passe, ''); });
  medir('relatorio (tela Relatório, 90 dias)', function () { return relatorio(passe, '', '', ''); });
  medir('admListas (tela Usuários e lojas)', function () { return admListas(passe); });
  medir('admParametros (tela Parâmetros)', function () { return admParametros(passe); });
  medir('automacoesStatus', function () { return automacoesStatus(passe); });
  Logger.log('Fim. Os tempos são só do servidor; o transporte do Google até o navegador soma mais um pouco.');
}

/**
 * O login é o e-mail: "meuprata08@...", "meu.prata.08@...", "redefruti02@..." contam como loja.
 * Só olha o que vem antes do @ e ignora "grupomeuprata" (senão joao.silva.grupomeuprata@gmail.com
 * ou qualquer pessoa@grupomeuprata.com.br virariam loja).
 */
function pareceLoja_(nome) {
  var local = (nome || '').toString().toLowerCase().split('@')[0];
  var m = local.replace(/grupo[\s._\-]*meu[\s._\-]*prata/g, '').replace(/[\s._\-]/g, '');
  // SÓ o e-mail que é exatamente "meuprata08", "redefruti02" ou "loja1" / "loja01" (ex.: loja1.grupomeuprata@gmail.com).
  // Assim "gerenteloja102..." e "meuprata.almoxarifado.erp..." NÃO viram loja (pessoa precisa de PERFIL na aba USUARIOS).
  return /^(meuprata|redefruti|loja)\d+$/.test(m);
}

/**
 * Nome para mostrar na tela: coluna NOME da aba USUARIOS.
 * Sem nome: loja vira "Loja 1" (número da loja); pessoa vira o começo do e-mail.
 */
function nomeExibicao_(email, nomes) {
  nomes = nomes || lerNomes_();
  var n = nomes[normalizarUsuario_(email)];
  if (n) return n;
  if (ehLojaExtra_(email)) return String(email || '').trim(); // loja extra: o próprio nome (ex.: LOJA 13 - PRODUÇÃO NOTURNA)
  var auto = nomeAutoLoja_(email);
  return auto || String(email || '').split('@')[0];
}

/** "loja1.grupomeuprata@gmail.com" → "Loja 1" (usa o Nº LOJA da aba LOJAS, ou o número do e-mail). */
function nomeAutoLoja_(email, info) {
  if (!pareceLoja_(email)) return '';
  info = info || lerLojasInfo_();
  var dl = info[normalizarUsuario_(email)] || {};
  var num = numeroDaLoja_(email, dl.num);
  return num ? 'Loja ' + num : '';
}

/** Mapa e-mail → nome para a tela: coluna NOME e, para lojas sem nome, "Loja N". */
function nomesParaTela_() {
  var nomes = lerNomes_(), info = lerLojasInfo_(), mapa = {};
  Object.keys(nomes).forEach(function (k) { mapa[k] = nomes[k]; });
  var add = function (email) {
    var k = normalizarUsuario_(email);
    if (!k || mapa[k]) return;
    if (ehLojaExtra_(email)) { mapa[k] = String(email).trim(); return; } // loja extra: o próprio nome
    var auto = nomeAutoLoja_(email, info);
    if (auto) mapa[k] = auto;
  };
  valoresAba_('usuarios', abaUsuarios_).slice(1).forEach(function (r) { if (r[0]) add(r[0]); });
  valoresAba_('lojas', abaLojas_).slice(1).forEach(function (r) { if (r[0]) add(r[0]); });
  return mapa;
}

/** Nome da pessoa: coluna NOME ou o e-mail limpo ("joao.silva.grupomeuprata@gmail.com" → "joao silva"). */
function nomePessoa_(email, nomes) {
  nomes = nomes || lerNomes_();
  var n = nomes[normalizarUsuario_(email)];
  if (n) return n;
  var local = String(email || '').split('@')[0];
  var limpo = local.replace(/grupomeuprata|redegerais|redefruti|meuprata/gi, ' ').replace(/[._\-\d]+/g, ' ').replace(/\s+/g, ' ').trim();
  return limpo || local;
}

/** Topo da tela: loja mostra o nome inteiro; pessoa mostra só o 1º nome e a foto do organograma. */
function identidade_(email, ehLoja) {
  var nomes = lerNomes_();
  if (ehLoja) {
    var ap = apelidosLoja_()[normalizarUsuario_(email)];
    return { apelido: nomeExibicao_(email, nomes) + (ap ? ' · ' + ap : ''), foto: '' };
  }
  var pessoa = nomePessoa_(email, nomes);
  return { apelido: pessoa.split(' ')[0], foto: fotoDoUsuario_(pessoa) };
}

// ---------------- FOTO (mesma pasta de fotos do organograma do Portal) ----------------
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

function lerFotosOrganograma_() {
  // cache do Google pode falhar ("DEADLINE_EXCEEDED"): sem ele, só lê a pasta de novo — nunca derruba o login
  var cache = null, salvo = null;
  try { cache = CacheService.getScriptCache(); salvo = cache.get('fotos_organograma'); } catch (e) {}
  if (salvo) { try { return JSON.parse(salvo); } catch (e) {} }
  var fotos = [];
  try {
    var arquivos = DriveApp.getFolderById(PASTA_FOTOS_ORGANOGRAMA).getFiles();
    while (arquivos.hasNext()) {
      var arq = arquivos.next();
      if (arq.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normalizarNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId() });
    }
  } catch (erro) {
    Logger.log('❌ Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos; // não guarda vazio: quando o acesso for corrigido, as fotos já aparecem
  }
  try { if (cache) cache.put('fotos_organograma', JSON.stringify(fotos), 21600); } catch (e) {} // 6 h: a pasta de fotos quase não muda
  return fotos;
}

function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 1º nome igual e demais partes do arquivo = início dos sobrenomes; senão, 1º nome se houver UMA só foto com ele. */
function fotoDoUsuario_(nomePessoa) {
  try {
    var fotos = lerFotosOrganograma_();
    var pessoa = normalizarNomeFoto_(nomePessoa).split(' ');
    var melhor = '', melhorTam = 0;
    fotos.forEach(function (f) {
      var partes = f.chave.split(' ');
      if (!partes[0] || partes[0] !== pessoa[0]) return;
      var p = 1;
      for (var i = 1; i < partes.length; i++) {
        while (p < pessoa.length && pessoa[p].indexOf(partes[i]) !== 0) p++;
        if (p >= pessoa.length) return;
        p++;
      }
      if (f.chave.length > melhorTam) { melhor = f.id; melhorTam = f.chave.length; }
    });
    if (!melhor) {
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === pessoa[0]; });
      if (pessoa[0] && candidatas.length === 1) melhor = candidatas[0].id;
    }
    return melhor ? 'https://lh3.googleusercontent.com/d/' + melhor + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

/** Rode no editor para autorizar o Drive e ver qual foto cada usuário da aba USUARIOS recebe. */
function testarFotos() {
  var nomes = lerNomes_();
  abaUsuarios_().getDataRange().getValues().slice(1).forEach(function (r) {
    if (!r[0] || pareceLoja_(r[0])) return;
    var pessoa = nomePessoa_(r[0], nomes);
    Logger.log(r[0] + ' → "' + pessoa + '" → ' + (fotoDoUsuario_(pessoa) || 'sem foto'));
  });
}

function lerPerfil_(valor) {
  var t = semAcento_(valor).trim();
  if (!t) return '';
  if (t.indexOf('ADM') === 0) return 'ADM';
  if (t.indexOf('EDIT') === 0) return 'EDITOR';
  if (t.indexOf('LEIT') === 0) return 'LEITOR';
  if (t.indexOf('LOJA') === 0) return 'LOJA';
  return '';
}

/** Perfil, tipo da loja e o que a pessoa pode fazer. */
function infoUsuario_(nome, externo) {
  // usuário EXTERNO: sempre LEITOR (só consulta), nunca loja, nunca EDITOR/ADM — a aba USUARIOS nem é consultada
  if (externo) return { perfil: PERFIL_EXTERNO, ehLoja: false, tipoLoja: '', numLoja: null, lojas: [], podeStatus: false, ehAdm: false, externo: true };
  var chave = normalizarUsuario_(nome);
  var perfis = lerPerfis_();
  // sem perfil na aba USUARIOS: quem tem "Meu Prata"/"Rede Fruti" no nome entra como LOJA
  var perfil = perfis[chave] || (pareceLoja_(nome) ? 'LOJA' : '');
  var info = perfil === 'LOJA' ? lerLojasInfo_() : {};
  var dl = info[chave] || {};
  var numLoja = perfil === 'LOJA' ? numeroDaLoja_(nome, dl.num) : null;
  return {
    perfil: perfil,
    ehLoja: perfil === 'LOJA',
    tipoLoja: dl.tipo || '',
    numLoja: numLoja,
    // lojas para as quais este login pode pedir: a própria + as "lojas extras" ligadas a ele (aba LOJAS, coluna PEDE PELO LOGIN)
    lojas: perfil === 'LOJA' ? lojasDoLogin_(nome, numLoja, dl.tipo || '', info) : [],
    podeStatus: perfil === 'ADM' || perfil === 'EDITOR',
    ehAdm: perfil === 'ADM'
  };
}

// =====================================================================
// LOJAS EXTRAS (sem login próprio): ex. "LOJA 13 - PRODUÇÃO NOTURNA", que pede pelo login da loja 4.
// Na aba LOJAS: A = nome da loja (sem @) · B = tipo · C = Nº · E = PEDE PELO LOGIN (e-mail ou nº da loja dona do login)
// =====================================================================
function ehLojaExtra_(id) { return String(id || '').indexOf('@') === -1; }

function lojasDoLogin_(email, numLoja, tipoLoja, info) {
  info = info || lerLojasInfo_();
  var lista = [{ id: String(email).trim(), nome: nomeExibicao_(email), tipoLoja: tipoLoja, numLoja: numLoja }];
  listarLojasExtras_(info).forEach(function (x) {
    var via = String(x.via || '').trim();
    if (!via) return;
    var ok = via.indexOf('@') !== -1 ? normalizarUsuario_(via) === normalizarUsuario_(email) : (Number(via.replace(/\D/g, '')) === Number(numLoja));
    if (ok) lista.push({ id: x.loja, nome: x.loja, tipoLoja: x.tipo, numLoja: x.num });
  });
  return lista;
}

function listarLojasExtras_(info) {
  info = info || lerLojasInfo_();
  return Object.keys(info).filter(function (k) { return ehLojaExtra_(info[k].id); }).map(function (k) {
    var x = info[k];
    return { loja: x.id, tipo: x.tipo, num: numeroDaLoja_(x.id, x.num), via: x.via };
  });
}

/** Loja ativa de um login de loja (a própria ou uma extra ligada a ele). Nunca aceita loja de outro login. */
function contextoLoja_(u, lojaId) {
  var lojas = u.lojas || [];
  if (!lojas.length) throw new Error('Este usuário não é de loja.');
  if (!lojaId) return lojas[0];
  var alvo = normalizarUsuario_(lojaId);
  for (var i = 0; i < lojas.length; i++) if (normalizarUsuario_(lojas[i].id) === alvo) return lojas[i];
  throw new Error('Seu login não pode fazer pedido para "' + lojaId + '".');
}

/** ADM: cria/altera uma loja extra (sem login). */
function admSalvarLojaExtra(passe, l) {
  exigirAdm_(passe);
  l = l || {};
  var nome = String(l.loja || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!nome || nome.indexOf('@') !== -1) throw new Error('Informe o nome da loja (sem e-mail), ex.: LOJA 13 - PRODUÇÃO NOTURNA.');
  var via = String(l.via || '').trim();
  if (!via) throw new Error('Informe por qual login ela pede (e-mail ou nº da loja).');
  var t = setorDoTexto_(l.tipo), tipo = t === SETOR_AMBOS ? '' : t;
  var num = String(l.num || '').replace(/\D/g, '');
  var linha = [textoSeguro_(nome), tipo, num === '' ? '' : Number(num), 'Loja sem login próprio', textoSeguro_(via)];
  return comTrava_(function () {
    var aba = abaLojas_(), dados = aba.getDataRange().getValues(), antes = normalizarUsuario_(l.lojaAntes || nome);
    for (var i = 1; i < dados.length; i++) if (normalizarUsuario_(dados[i][0]) === antes) { aba.getRange(i + 1, 1, 1, 5).setValues([linha]); return admListasSemChecar_(); }
    aba.appendRow(linha);
    return admListasSemChecar_();
  });
}

function montarSessao_(linha) { return comMemo_(function () { return montarSessaoMemo_(linha); }); }
function montarSessaoMemo_(linha) {
  var info = infoUsuario_(linha.nome, linha.externo);
  if (!info.perfil) throw new Error('O e-mail "' + linha.nome + '" não tem perfil no Pedido de Suprimentos. Peça ao administrador para preencher a coluna PERFIL na aba USUARIOS.');
  var passeDia = '';
  try { passeDia = gerarTokenDia_(linha); } catch (erro) {}
  var id = identidade_(linha.nome, info.ehLoja);
  // externo: o "Olá" usa o NOME da aba USUARIOS EXTERNOS (1º nome)
  if (linha.externo && linha.nomePessoa) {
    var pn = String(linha.nomePessoa).trim().split(/\s+/)[0].toLowerCase();
    id.apelido = pn.charAt(0).toUpperCase() + pn.slice(1);
    if (!id.foto) { try { id.foto = fotoDoUsuario_(linha.nomePessoa) || ''; } catch (e) {} }
  }
  return {
    sucesso: true,
    externo: !!linha.externo,
    nome: linha.nome,        // e-mail (identifica a pessoa/loja)
    apelido: id.apelido,     // 1º nome (pessoa) ou nome da loja
    foto: id.foto,
    perfil: info.perfil,
    tipoLoja: info.tipoLoja,
    numLoja: info.numLoja,
    lojas: info.lojas,       // lojas para as quais este login pede (a própria + extras, ex.: Loja 13)
    passe: gerarTokenSSO_(linha.nome),
    passeDia: passeDia
  };
}

/** Toda chamada do navegador traz o passe assinado: é por ele que o servidor sabe quem é a pessoa. */
function usuarioDoPasse_(passe) {
  var usuario = validarTokenSSO_(passe || '');
  if (!usuario) throw new Error('Sua sessão expirou. Entre novamente com usuário e senha.');
  // VELOCIDADE: a planilha central de login só é aberta 1x a cada 5 min por usuário.
  // Passados os 5 min, o usuário é conferido de novo: externo desativado (ou sem este projeto liberado) perde o acesso
  // mesmo já estando dentro. A memória guarda só o login e se é externo — nunca a senha.
  // 48ª versão: a lista é UMA para todos (antes cada usuário abria a planilha central a cada 5 min).
  var k = normalizarUsuario_(usuario), nome = null, externo = false;
  var t = memLer_('login');
  if (t && t.p && t.p[k]) nome = t.p[k];
  else if (t && t.x && t.x[k]) { nome = t.x[k]; externo = true; }
  else {
    // sem memória, ou usuário que não está nela (ex.: criado há pouco): confere direto na planilha central e refaz a lista
    var linha = buscarUsuarioLogin_(usuario);
    if (!linha) throw new Error('Usuário não encontrado. Entre novamente.');
    nome = linha.nome; externo = !!linha.externo;
    try {
      var nova = { p: {}, x: {} };
      lerLogin_().forEach(function (r, n) { if (n && r[0]) nova.p[normalizarUsuario_(r[0])] = String(r[0]).trim(); });
      lerExternos_().forEach(function (x) { var kx = normalizarUsuario_(x.usuario); if (x.entra && !nova.p[kx]) nova.x[kx] = x.usuario; });
      memGravar_('login', nova, 300);
    } catch (e) {}
  }
  return comMemo_(function () {
    var info = infoUsuario_(nome, externo);
    if (!info.perfil) throw new Error('Seu usuário está sem perfil na aba USUARIOS. Sua sessão expirou.');
    info.nome = nome;
    return info;
  });
}

// =====================================================================
// DADOS
// =====================================================================
// ---------------------------------------------------------------------
// VELOCIDADE: memória da execução
// Cada chamada do site é uma execução nova do Apps Script. Dentro dela:
//   - a planilha e as abas são abertas UMA vez (_ss, _abas);
//   - nas consultas (comMemo_), cada aba é lida UMA vez (memo_), mesmo que várias funções precisem dela.
// Toda gravação (comTrava_) desliga a memória, e a leitura seguinte busca os dados novos.
// ---------------------------------------------------------------------
var _ss = null, _abas = {}, _memo = null;
function planilha_() { return _ss || (_ss = SpreadsheetApp.openById(CONFIG.PLANILHA_DADOS)); }
function memo_(chave, fn) {
  if (!_memo) return fn();
  if (!_memo.hasOwnProperty(chave)) _memo[chave] = fn();
  return _memo[chave];
}
function comMemo_(fn) {
  var antes = _memo;
  _memo = antes || {};
  try { return fn(); } finally { _memo = antes; }
}
/** Valores de uma aba inteira (somente leitura — não altere o array devolvido). */
function valoresAba_(chave, abaFn) { return memo_('aba:' + chave, function () { return abaFn().getDataRange().getValues(); }); }
/** Linhas da aba PEDIDOS (sem o cabeçalho). */
function valoresPedidos_(ultima) {
  return memo_('pedidos', function () { return abaPedidos_().getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues(); });
}

/**
 * Carrega tudo o que a tela precisa. Devolve também um passe renovado.
 * lojaId: para login de loja que pede por mais de uma loja (ex.: loja 4 + LOJA 13), qual está ativa.
 */
function carregar(passe, lojaId, forcar) {
  // botão "Atualizar" da tela (forcar): esquece a memória rápida e lê tudo da planilha (ex.: depois de mexer direto na planilha)
  if (forcar === true) { memLimpar_(); _paramCache = null; }
  return comMemo_(function () { return carregarMemo_(passe, lojaId); });
}
/** Entrada + dados numa chamada só (antes eram duas idas ao servidor). Se os dados falharem, a sessão volta sozinha e a tela busca depois. */
function comDados_(sessao, lojaId) {
  if (sessao && sessao.sucesso) { try { sessao.dados = carregar(sessao.passe, lojaId || ''); } catch (e) { sessao.dados = null; } }
  return sessao;
}
function carregarMemo_(passe, lojaId) {
  var u = usuarioDoPasse_(passe);
  // ADM/EDITOR abrindo o sistema: se a finalização da sexta está atrasada (rotina desligada ou falhou), ela roda agora
  if (u.podeStatus) { try { finalizarSeJaPassou_(); } catch (e) {} }
  var ctx = u.ehLoja ? contextoLoja_(u, lojaId) : null;
  var produtos = ctx ? lerProdutos_().filter(function (p) { return visivelPara_(p, ctx.tipoLoja, ctx.numLoja); }) : lerProdutos_();
  var fornecedores = [];
  produtos.forEach(function (p) { if (fornecedores.indexOf(p.fornecedor) === -1) fornecedores.push(p.fornecedor); });
  return {
    produtos: produtos,
    fornecedores: fornecedores,
    pedidos: pedidosParaSite_(ctx ? ctx.id : null),
    estat: ctx ? estatisticas_(ctx.id) : null,
    lojas: u.lojas,                        // loja: lojas que este login pode pedir
    lojaAtiva: ctx ? ctx.id : '',
    lojasPainel: u.ehLoja ? [] : listaLojas_(), // equipe: todas as lojas (painel da semana)
    fornCfg: u.ehLoja ? {} : lerFornecedoresCfg_().mapa,
    regras: { minPedidos: paramNum_('SUGESTAO_MIN_PEDIDOS'), minFrequentes: paramNum_('FREQUENTES_MIN_PEDIDOS'), diasFrequente: paramNum_('DIAS_FREQUENTE'), dias: paramNum_('DIAS_HISTORICO'), contagemAntiga: paramNum_('DIAS_CONTAGEM_ANTIGA'), diasPedido: paramTxt_('DIAS_DE_PEDIDO'),
      lojaPode: lojaPodePedir_().pode, lojaDias: lojaPodePedir_().texto, // dias em que a loja consegue digitar pedido
      cicloDia: cicloDia_(), diasAtraso: diasAtraso_() }, // dia em que começa o ciclo de pedido (0 = domingo) · dias em que o pedido da loja é "atrasado"
    // rascunhos gravados enquanto a loja digita: a loja recebe o dela (continua em outro aparelho); a equipe vê quem está fazendo
    rascunhos: ctx ? rascunhosDaLoja_(ctx.id) : rascunhosResumo_(),
    apelidos: apelidosLoja_(), // e-mail/loja → NOME DA LOJA (aba LOJAS, coluna F)
    nomes: nomesParaTela_(), // e-mail (minúsculo, sem espaços) → nome para mostrar ("Loja 1" quando a loja não tem NOME)
    perfil: u.perfil,
    tipoLoja: ctx ? ctx.tipoLoja : '',
    numLoja: ctx ? ctx.numLoja : null,
    passe: gerarTokenSSO_(u.nome),
    hora: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm')
  };
}

/** Loja: AMBOS + o tipo dela + os produtos exclusivos do número dela. Demais perfis: todos os produtos. */
function produtosVisiveis_(u) {
  var todos = lerProdutos_();
  if (!u.ehLoja) return todos;
  return todos.filter(function (p) { return visivelPara_(p, u.tipoLoja, u.numLoja); });
}

function visivelPara_(p, tipoLoja, numLoja) {
  if (p.tipoLoja === SETOR_AMBOS) return true;
  if (tipoLoja && p.tipoLoja === tipoLoja) return true;
  return numLoja !== null && numLoja !== undefined && (p.lojas || []).indexOf(Number(numLoja)) !== -1;
}

/**
 * TIPO LOJA com número = produto exclusivo dessas lojas: "2" → só a loja 2; "2, 5" ou "2 e 5" → lojas 2 e 5.
 * Com PONTO QUENTE / PRODUÇÃO / AMBOS escrito não é número de loja.
 */
var SETOR_LOJA = 'LOJA';
function lojasDoTexto_(valor) {
  var t = semAcento_(valor);
  if (/PONTO|PRODU|AMBOS/.test(t)) return [];
  var nums = t.match(/\d+/g) || [];
  var r = [];
  nums.forEach(function (n) { n = parseInt(n, 10); if (n > 0 && r.indexOf(n) === -1) r.push(n); });
  return r;
}

/** Nº da loja: coluna Nº LOJA da aba LOJAS; vazio → número do e-mail ("meuprata08@..." → 8). */
function numeroDaLoja_(email, numPlanilha) {
  var n = parseInt(String(numPlanilha === null || numPlanilha === undefined ? '' : numPlanilha).replace(/\D/g, ''), 10);
  if (n > 0) return n;
  var local = String(email || '').toLowerCase().split('@')[0].replace(/grupo[\s._\-]*meu[\s._\-]*prata/g, '');
  var m = local.match(/\d+/g);
  return m ? parseInt(m[m.length - 1], 10) || null : null;
}

function semAcento_(s) {
  return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

function setorDoTexto_(valor) {
  var t = semAcento_(valor);
  if (t.indexOf('PONTO') !== -1) return SETOR_PQ;
  if (t.indexOf('PRODU') !== -1) return SETOR_PROD;
  return SETOR_AMBOS; // AMBOS ou vazio = aparece para os dois
}

// Chaves para reconhecer o mesmo produto escrito de jeitos diferentes
function chaveCompleta_(nome) {
  return semAcento_(nome).replace(/\bP\//g, 'PARA ').replace(/[^A-Z0-9]/g, '');
}
function chaveCurta_(nome) {
  return semAcento_(nome).replace(/\([^)]*\)?/g, ' ').replace(/\bP\//g, 'PARA ').replace(/[^A-Z0-9]/g, '');
}

/**
 * Lê a BASE PRODUTOS. O mesmo produto do mesmo fornecedor cadastrado para
 * PONTO QUENTE e para PRODUÇÃO vira um item só, marcado como AMBOS
 * (vale mesmo antes de rodar consolidarBaseProdutos).
 */
function lerProdutos_() {
  // durante uma gravação (memória desligada) lê sempre a planilha; nas consultas usa a memória rápida (2 min)
  if (!_memo) return lerProdutosLer_();
  return memo_('produtos', function () {
    var rapido = memLer_('produtos');
    if (rapido) return rapido;
    var lista = lerProdutosLer_();
    memGravar_('produtos', lista);
    return lista;
  });
}
function lerProdutosLer_() {
  var aba = planilha_().getSheetByName(CONFIG.ABA_PRODUTOS);
  if (!aba) throw new Error('Aba "' + CONFIG.ABA_PRODUTOS + '" não encontrada na planilha.');
  var dados = aba.getDataRange().getDisplayValues();
  var brutos = aba.getRange(1, COL_VALOR, dados.length, 1).getValues();
  var lista = [], porChave = {}, ids = {};
  for (var i = 1; i < dados.length; i++) {
    var nome = (dados[i][0] || '').toString().replace(/\s+/g, ' ').trim();
    if (!nome) continue;
    var forn = (dados[i][3] || '').toString().trim().toUpperCase() || 'SEM FORNECEDOR';
    var lojasRow = lojasDoTexto_(dados[i][4]);
    var setor = lojasRow.length ? SETOR_LOJA : setorDoTexto_(dados[i][4]);
    var valor = valorDe_(brutos[i][0]);
    var k1 = forn + '|' + chaveCompleta_(nome), k2 = forn + '|' + chaveCurta_(nome);
    var existente = porChave[k1] || porChave[k2];
    if (existente) {
      juntarVisibilidade_(existente, setor, lojasRow);
      if (existente.valor === null && valor !== null) existente.valor = valor;
      existente.linhas.push(i + 1);
      porChave[k1] = porChave[k2] = existente;
      continue;
    }
    var id = k2, n = 2;
    while (ids[id]) id = k2 + '#' + (n++);
    ids[id] = true;
    var p = {
      id: id,
      produto: nome,
      unidade: (dados[i][1] || '').toString().trim(),
      tipo: (dados[i][2] || '').toString().trim(),
      fornecedor: forn,
      tipoLoja: setor,     // AMBOS, PONTO QUENTE, PRODUÇÃO ou LOJA (só as lojas da lista)
      lojas: lojasRow,     // números das lojas que veem este produto além do tipo (ex.: [2])
      valor: valor,
      linhas: [i + 1]      // linhas da planilha deste produto (para o ADM editar pelo site)
    };
    porChave[k1] = porChave[k2] = p;
    lista.push(p);
  }
  // Nº do produto dentro do fornecedor (1, 2, 3...), na ordem da BASE PRODUTOS.
  // É o mesmo para todas as lojas e aparece no site e nas impressões para a loja achar o item.
  var cont = {};
  lista.forEach(function (p) { p.num = (cont[p.fornecedor] = (cont[p.fornecedor] || 0) + 1); });
  return lista;
}

/**
 * Mesmo produto repetido na base com visibilidades diferentes:
 * AMBOS ganha de tudo; PONTO QUENTE + PRODUÇÃO = AMBOS; números de loja somam (loja 2 + loja 5 = lojas 2 e 5);
 * PONTO QUENTE + loja 7 = todas do Ponto Quente e também a loja 7.
 */
function juntarVisibilidade_(ex, setor, lojas) {
  ex.lojas = ex.lojas || [];
  lojas.forEach(function (n) { if (ex.lojas.indexOf(n) === -1) ex.lojas.push(n); });
  if (ex.tipoLoja === SETOR_AMBOS || setor === SETOR_AMBOS) { ex.tipoLoja = SETOR_AMBOS; ex.lojas = []; return; }
  if (setor === SETOR_LOJA || setor === ex.tipoLoja) return;
  if (ex.tipoLoja === SETOR_LOJA) { ex.tipoLoja = setor; return; }
  ex.tipoLoja = SETOR_AMBOS; ex.lojas = []; // PONTO QUENTE + PRODUÇÃO
}

/** 12,5 · "R$ 1.234,56" · 3 → número; vazio/inválido → null */
function valorDe_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = (v || '').toString().replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.indexOf(',') !== -1) s = s.replace(/\./g, '').replace(',', '.');
  var n = Number(s);
  return isFinite(n) && n >= 0 ? n : null;
}

// ---------------- abas de cadastro ----------------
function cabecalhoAzul_(aba, titulos) {
  aba.getRange(1, 1, 1, titulos.length).setValues([titulos])
    .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
  aba.setFrozenRows(1);
}

// VELOCIDADE: a conferência/ajuste dos cabeçalhos das abas roda UMA vez por versão publicada (e não em toda chamada do site).
// Fica anotado nas Propriedades do script ("ESTRUTURA_OK"); numa versão nova, confere de novo.
var _estrutura = null;
function estruturaOk_(nome) {
  if (!_estrutura) { try { _estrutura = JSON.parse(PropertiesService.getScriptProperties().getProperty('ESTRUTURA_OK') || '{}'); } catch (e) { _estrutura = {}; } }
  return _estrutura.v === CONFIG.VERSAO && !!(_estrutura.abas || {})[nome];
}
function marcarEstrutura_(nome) {
  try {
    if (!_estrutura || _estrutura.v !== CONFIG.VERSAO) _estrutura = { v: CONFIG.VERSAO, abas: {} };
    _estrutura.abas[nome] = 1;
    PropertiesService.getScriptProperties().setProperty('ESTRUTURA_OK', JSON.stringify(_estrutura));
  } catch (e) {}
}

function abaUsuarios_() { return _abas.usuarios || (_abas.usuarios = abaUsuariosAbrir_()); }
function abaUsuariosAbrir_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(CONFIG.ABA_USUARIOS);
  if (aba && estruturaOk_('usuarios')) return aba;
  marcarEstrutura_('usuarios');
  var nota = 'LOJA = faz pedidos · LEITOR = vê pedidos e relatório · EDITOR = também muda o status · ADM = tudo pelo site. Vazio = sem acesso. NOME é só para mostrar na tela.';
  if (!aba) {
    aba = ss.insertSheet(CONFIG.ABA_USUARIOS);
    cabecalhoAzul_(aba, ['E-MAIL (igual ao login)', 'PERFIL', 'NOME (opcional)', 'COMO PREENCHER']);
    aba.getRange(2, 4).setValue(nota);
    aba.getRange('B2:B1000').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(CONFIG.PERFIS, true).setAllowInvalid(true).build());
    aba.setColumnWidth(1, 280); aba.setColumnWidth(2, 120); aba.setColumnWidth(3, 200); aba.setColumnWidth(4, 600);
  } else if (/^COMO PREENCHER/i.test(String(aba.getRange(1, 3).getValue()))) {
    // aba criada pela versão anterior (C era "COMO PREENCHER"): C vira NOME e a explicação vai para D
    cabecalhoAzul_(aba, ['E-MAIL (igual ao login)', 'PERFIL', 'NOME (opcional)', 'COMO PREENCHER']);
    if (/^LOJA = faz pedidos/.test(String(aba.getRange(2, 3).getValue()))) aba.getRange(2, 3).clearContent();
    aba.getRange(2, 4).setValue(nota);
    aba.setColumnWidth(3, 200); aba.setColumnWidth(4, 600);
  }
  return aba;
}

/** e-mail (minúsculo, sem espaços) → NOME da aba USUARIOS */
function lerNomes_() { return memo_('nomes', lerNomesLer_); }
function lerNomesLer_() {
  var dados = valoresAba_('usuarios', abaUsuarios_), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var n = String(dados[i][2] || '').trim();
    if (dados[i][0] && n) mapa[normalizarUsuario_(dados[i][0])] = n;
  }
  return mapa;
}

function abaLojas_() { return _abas.lojas || (_abas.lojas = abaLojasAbrir_()); }
function abaLojasAbrir_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(CONFIG.ABA_LOJAS);
  if (aba && estruturaOk_('lojas')) return aba;
  marcarEstrutura_('lojas');
  var nota = 'TIPO LOJA: PONTO QUENTE ou PRODUÇÃO (quais produtos da SELLPACK a loja vê além dos AMBOS). Nº LOJA: número usado na BASE PRODUTOS para produto exclusivo (vazio = número do e-mail).';
  if (!aba) {
    aba = ss.insertSheet(CONFIG.ABA_LOJAS);
    cabecalhoAzul_(aba, ['LOJA (e-mail igual ao login)', 'TIPO LOJA', 'Nº LOJA', 'COMO PREENCHER']);
    aba.getRange(2, 4).setValue(nota);
    aba.getRange('B2:B500').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList([SETOR_PQ, SETOR_PROD], true).setAllowInvalid(true).build());
    aba.setColumnWidth(1, 280); aba.setColumnWidth(2, 160); aba.setColumnWidth(3, 90); aba.setColumnWidth(4, 620);
  } else if (/^COMO PREENCHER/i.test(String(aba.getRange(1, 3).getValue()))) {
    // aba da versão anterior (C era "COMO PREENCHER"): C vira Nº LOJA e a explicação vai para D
    cabecalhoAzul_(aba, ['LOJA (e-mail igual ao login)', 'TIPO LOJA', 'Nº LOJA', 'COMO PREENCHER']);
    if (/^PONTO QUENTE ou/i.test(String(aba.getRange(2, 3).getValue()))) aba.getRange(2, 3).clearContent();
    aba.getRange(2, 4).setValue(nota);
    aba.setColumnWidth(3, 90); aba.setColumnWidth(4, 620);
  }
  // coluna E: loja extra (sem login próprio) pede pelo login de outra loja
  if (!String(aba.getRange(1, 5).getValue()).trim()) {
    cabecalhoAzul_(aba, ['LOJA (e-mail igual ao login)', 'TIPO LOJA', 'Nº LOJA', 'COMO PREENCHER', 'PEDE PELO LOGIN (só loja extra)']);
    aba.setColumnWidth(5, 240);
  }
  // coluna F: nome da loja (aparece abaixo do "Loja N")
  if (!String(aba.getRange(1, 6).getValue()).trim()) {
    cabecalhoAzul_(aba, ['LOJA (e-mail igual ao login)', 'TIPO LOJA', 'Nº LOJA', 'COMO PREENCHER', 'PEDE PELO LOGIN (só loja extra)', 'NOME DA LOJA']);
    aba.setColumnWidth(6, 220);
  }
  semearLoja13_(aba);
  return aba;
}

/**
 * Pedido do usuário (05/11): "LOJA 13 - PRODUÇÃO NOTURNA" pede junto com a loja 04 (pelo login dela).
 * Cria a linha UMA vez; se o ADM apagar depois, não volta.
 */
function semearLoja13_(aba) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SEED_LOJA13')) return;
  var existe = aba.getDataRange().getValues().slice(1).some(function (r) { return /LOJA\s*13/i.test(String(r[0])); });
  if (!existe) aba.appendRow(['LOJA 13 - PRODUÇÃO NOTURNA', SETOR_PROD, 13, 'Loja sem login próprio — pede pelo login da loja 4', '4']);
  props.setProperty('SEED_LOJA13', '1');
}

/** loja (e-mail ou nome da loja extra) → { id, tipo, num, via } da aba LOJAS */
function lerLojasInfo_() { return memo_('lojasInfo', lerLojasInfoLer_); }
function lerLojasInfoLer_() {
  var dados = valoresAba_('lojas', abaLojas_), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0]) continue;
    var t = semAcento_(dados[i][1]);
    var k = normalizarUsuario_(dados[i][0]);
    if (mapa[k]) continue;
    mapa[k] = { id: String(dados[i][0]).trim(), tipo: t.indexOf('PONTO') !== -1 ? SETOR_PQ : t.indexOf('PRODU') !== -1 ? SETOR_PROD : '', num: dados[i][2], via: dados[i][4] === undefined ? '' : String(dados[i][4]).trim(),
      apelido: dados[i][5] === undefined ? '' : String(dados[i][5]).replace(/\s+/g, ' ').trim() };
  }
  return mapa;
}

/** Coluna F da aba LOJAS (NOME DA LOJA): aparece abaixo do "Loja N" em todas as telas e impressões. Mapa e-mail/loja → nome. */
function apelidosLoja_(info) {
  info = info || lerLojasInfo_();
  var mapa = {};
  Object.keys(info).forEach(function (k) { if (info[k].apelido) mapa[k] = info[k].apelido; });
  return mapa;
}

function lerPerfis_() {
  var dados = valoresAba_('usuarios', abaUsuarios_), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0]) mapa[normalizarUsuario_(dados[i][0])] = lerPerfil_(dados[i][1]);
  }
  return mapa;
}

function lerTiposLoja_() {
  var info = lerLojasInfo_(), mapa = {};
  Object.keys(info).forEach(function (k) { mapa[k] = info[k].tipo; });
  return mapa;
}

/**
 * Copia os usuários da aba LOGIN (só o nome, NUNCA a senha) para a aba USUARIOS.
 * - Quem já está na aba continua com o perfil que você escreveu.
 * - Usuário novo com "Meu Prata"/"Rede Fruti" no nome já entra como LOJA; os outros ficam sem perfil (sem acesso).
 * - Toda LOJA que ainda não está na aba LOJAS é acrescentada lá, com o TIPO LOJA em branco para você preencher.
 * Pode rodar quantas vezes quiser.
 */
function copiarUsuarios() {
  var r = copiarUsuarios_();
  Logger.log('USUARIOS: ' + r.novosUsuarios + ' usuário(s) novo(s) (total ' + r.totalUsuarios + '). LOJAS: ' + r.novasLojas + ' loja(s) nova(s) para preencher o TIPO LOJA.');
}

function copiarUsuarios_() {
  var login = lerLogin_();
  var abaU = abaUsuarios_(), abaL = abaLojas_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existentes = {}, du = abaU.getDataRange().getValues();
    for (var i = 1; i < du.length; i++) if (du[i][0]) existentes[normalizarUsuario_(du[i][0])] = lerPerfil_(du[i][1]);
    var novos = [];
    for (var j = 1; j < login.length; j++) {
      var nome = (login[j][0] || '').toString().trim();
      var k = normalizarUsuario_(nome);
      if (!nome || existentes.hasOwnProperty(k)) continue;
      existentes[k] = pareceLoja_(nome) ? 'LOJA' : '';
      novos.push([textoSeguro_(nome), existentes[k]]);
    }
    if (novos.length) abaU.getRange(abaU.getLastRow() + 1, 1, novos.length, 2).setValues(novos);

    var lojas = {}, dl = abaL.getDataRange().getValues();
    for (var m = 1; m < dl.length; m++) if (dl[m][0]) lojas[normalizarUsuario_(dl[m][0])] = true;
    var nomes = {}, du2 = abaU.getDataRange().getValues(), novasLojas = [];
    for (var n = 1; n < du2.length; n++) {
      var kk = normalizarUsuario_(du2[n][0]);
      if (!kk || lerPerfil_(du2[n][1]) !== 'LOJA' || lojas[kk] || nomes[kk]) continue;
      nomes[kk] = true;
      novasLojas.push([du2[n][0], '']);
    }
    if (novasLojas.length) abaL.getRange(abaL.getLastRow() + 1, 1, novasLojas.length, 2).setValues(novasLojas);
    SpreadsheetApp.flush();
    return { novosUsuarios: novos.length, totalUsuarios: Object.keys(existentes).length, novasLojas: novasLojas.length };
  } finally {
    lock.releaseLock();
  }
}

/** Botão "Atualizar usuários" na tela (só ADM). */
function sincronizarUsuarios(passe) {
  var u = usuarioDoPasse_(passe);
  if (!u.ehAdm) throw new Error('Somente ADM pode atualizar a lista de usuários.');
  return copiarUsuarios_();
}

function abaPedidos_() { return _abas.pedidos || (_abas.pedidos = abaPedidosAbrir_()); }
function abaPedidosAbrir_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(CONFIG.ABA_PEDIDOS);
  if (aba && estruturaOk_('pedidos')) return aba;
  marcarEstrutura_('pedidos');
  if (!aba) {
    aba = ss.insertSheet(CONFIG.ABA_PEDIDOS);
    cabecalhoAzul_(aba, CAB_PEDIDOS);
    aba.getRange(2, P.STATUS + 1, aba.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(CONFIG.STATUS_LISTA, true).setAllowInvalid(true).build());
    aba.setColumnWidth(P.PROD + 1, 380);
  } else if (aba.getLastColumn() < CAB_PEDIDOS.length) {
    cabecalhoAzul_(aba, CAB_PEDIDOS); // aba de versão anterior: completa o cabeçalho
  }
  return aba;
}

/** Rode uma vez no editor: cria as abas e copia os usuários. */
function configurarPlanilha() {
  abaPedidos_(); abaLojas_(); abaUsuarios_(); abaLinks_(); abaCotacoes_(); abaParametros_(); abaFornecedores_();
  copiarUsuarios();
  Logger.log('Abas PEDIDOS, LOJAS, USUARIOS, LINKS FORNECEDOR e COTAÇÕES prontas. Preencha PERFIL e NOME (USUARIOS) e TIPO LOJA (LOJAS).');
}

// ---------------- pedidos ----------------
function dataTexto_(d) {
  if (!(d instanceof Date)) return (d || '').toString();
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
}

function numeroOuNulo_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(String(v).replace(',', '.'));
  return isFinite(n) && n >= 0 ? n : null;
}

/**
 * VELOCIDADE: pedidos para o SITE em formato compacto. Textos que se repetem (produto, loja, status, datas...)
 * vão UMA vez numa lista (s) e os pedidos levam só o índice. O site remonta tudo igual (expandirPedidos, no Index.html).
 * Corta o tamanho da resposta e o tempo de transporte do Google (que é lento para respostas grandes).
 */
function pedidosParaSite_(loja) { return compactarPedidos_(lerPedidos_(loja)); }
function compactarPedidos_(lista) {
  var s = [], idx = {};
  var k = function (v) { v = v === null || v === undefined ? '' : String(v); if (!idx.hasOwnProperty(v)) { idx[v] = s.length; s.push(v); } return idx[v]; };
  var p = lista.map(function (x) {
    return [x.numero, x.ts, k(x.data), k(x.loja), k(x.tipoLoja), k(x.fornecedor), k(x.obs), k(x.status), k(x.atualizado), k(x.por),
      k(x.enviadoFornEm), k(x.entrega), k(x.recebidoEm), x.recebidoTs || 0, k(x.recebidoPor),
      x.itens.map(function (i) { return [k(i.id), k(i.produto), k(i.unidade), k(i.fornecedor), k(i.tipo), i.qtd, i.estoque, i.vu, i.vt, i.qrec]; }),
      x.atraso || ''];
  });
  return { __c: 1, s: s, p: p };
}

/** Pedidos dos últimos dias, agrupados pelo número. loja = null traz de todas as lojas. */
function lerPedidos_(loja) {
  var aba = abaPedidos_();
  var ultima = aba.getLastRow();
  if (ultima < 2) return [];
  var dados = valoresPedidos_(ultima);
  var limite = Date.now() - paramNum_('DIAS_HISTORICO') * 86400000;
  var alvo = loja ? normalizarUsuario_(loja) : null;
  var mapa = {}, lista = [], atrasos = lerAtrasos_();
  for (var i = 0; i < dados.length; i++) {
    var r = dados[i];
    var num = r[P.NUM];
    if (num === '' || num === null) continue;
    if (alvo && normalizarUsuario_(r[P.LOJA]) !== alvo) continue;
    var data = r[P.DATA] instanceof Date ? r[P.DATA] : null;
    if (data && data.getTime() < limite) continue;
    var chave = String(num);
    var ped = mapa[chave];
    if (!ped) {
      ped = mapa[chave] = {
        numero: chave, ts: data ? data.getTime() : 0, data: dataTexto_(r[P.DATA]),
        loja: String(r[P.LOJA]), tipoLoja: String(r[P.SETOR] || ''), fornecedor: String(r[P.FORN] || '').toUpperCase(),
        obs: String(r[P.OBS] || ''), status: String(r[P.STATUS] || '').trim().toUpperCase() || CONFIG.STATUS_NOVO,
        atualizado: dataTexto_(r[P.ATUAL]), por: String(r[P.POR] || ''),
        enviadoFornEm: dataTexto_(r[P.FEM]), entrega: r[P.ENTREGA] instanceof Date ? Utilities.formatDate(r[P.ENTREGA], Session.getScriptTimeZone(), 'dd/MM/yyyy') : String(r[P.ENTREGA] || ''),
        recebidoEm: r[P.REC] instanceof Date ? dataTexto_(r[P.REC]) : '', recebidoTs: r[P.REC] instanceof Date ? r[P.REC].getTime() : 0, recebidoPor: String(r[P.RPOR] || ''),
        atraso: atrasos[chave] || '', // 'P' = digitado em atraso, aguardando validação · 'V' = atraso validado
        itens: []
      };
      lista.push(ped);
    }
    ped.itens.push({
      id: String(r[P.ID] || ''), produto: String(r[P.PROD]), unidade: String(r[P.UN]),
      fornecedor: String(r[P.FORN]), tipo: String(r[P.TIPO]), qtd: r[P.QTD],
      estoque: r[P.EST] === '' || r[P.EST] === null ? '' : r[P.EST],
      vu: valorDe_(r[P.VU]), vt: valorDe_(r[P.VT]),
      qrec: r[P.QREC] === '' || r[P.QREC] === null || r[P.QREC] === undefined ? '' : r[P.QREC]
    });
  }
  lista.sort(function (a, b) { return (Number(b.numero) || 0) - (Number(a.numero) || 0) || b.ts - a.ts; });
  return lista;
}

// =====================================================================
// RECEBIMENTO E CONTAS DE ESTOQUE
// A contagem da loja (ESTOQUE do pedido) vale como INVENTÁRIO: é o estoque daquele dia.
// Entre uma contagem e a seguinte entram os RECEBIMENTOS:
//   - pedido com recebimento confirmado: entra a QTD RECEBIDA na data em que chegou (RECEBIDO EM);
//   - pedido sem confirmação: considera que chegou tudo logo depois do pedido (como antes).
// Consumo do período = contagem anterior + entradas do período − contagem atual.
// Estoque atual = última contagem + recebimentos confirmados DEPOIS dela.
// =====================================================================
function itemConta_(r) {
  var q = numeroOuNulo_(r[P.QTD]) || 0;
  var qr = null;
  if (r[P.REC] instanceof Date) { qr = numeroOuNulo_(r[P.QREC]); if (qr === null) qr = q; }
  return { q: q, e: numeroOuNulo_(r[P.EST]), qr: qr };
}

/**
 * COMPLEMENTO: pedidos da mesma loja e do mesmo fornecedor feitos NO MESMO DIA contam como UM pedido só.
 * Recebe os pedidos já em ordem de data ({ ts, n, recTs, itens }) e devolve a lista com os do mesmo dia juntos:
 *   quantidade pedida = soma · estoque = a 1ª contagem informada no dia · recebido = soma do que chegou.
 * Usado na sugestão/consumo, no nº de pedidos da loja e no acompanhamento de estoque.
 */
function juntarMesmoDia_(peds) {
  var tz = Session.getScriptTimeZone(), saida = [], porDia = {};
  peds.forEach(function (p) {
    var dia = p.ts ? Utilities.formatDate(new Date(p.ts), tz, 'yyyyMMdd') : 'sem-data-' + p.n;
    var m = porDia[dia];
    if (!m) { m = porDia[dia] = { ts: p.ts, n: p.n, recTs: 0, itens: {}, partes: [] }; saida.push(m); }
    m.partes.push(p);
    if (p.recTs > m.recTs) m.recTs = p.recTs;
  });
  saida.forEach(function (m) {
    m.partes.forEach(function (p) {
      Object.keys(p.itens).forEach(function (id) {
        var it = p.itens[id], j = m.itens[id];
        // parte ainda sem recebimento confirmado, junto de outra já confirmada: considera que chegou o que foi pedido
        var qr = p.recTs ? it.qr : (m.recTs ? it.q : null);
        if (!j) { m.itens[id] = { q: it.q, e: it.e, qr: qr, prod: it.prod, un: it.un }; return; }
        j.q += it.q;
        if (j.e === null && it.e !== null) j.e = it.e;
        if (qr !== null) j.qr = (j.qr || 0) + qr;
      });
    });
    delete m.partes;
  });
  return saida;
}

/** Entradas de um produto entre duas contagens: depois de "de" e até "ate" (ms). */
function entradasEntre_(peds, id, de, ate) {
  var s = 0;
  peds.forEach(function (p) {
    var it = p.itens[id]; if (!it) return;
    if (p.recTs) { if (p.recTs > de && p.recTs <= ate) s += it.qr || 0; }
    else if (p.ts >= de && p.ts < ate) s += it.q;
  });
  return s;
}

/** Consumos de um produto entre pedidos seguidos da janela (todos os pedidos entram para achar os recebimentos). */
function consumosDoItem_(todos, janela, id) {
  var lista = [];
  for (var j = 1; j < janela.length; j++) {
    var a = janela[j - 1].itens[id], b = janela[j].itens[id];
    if (!a || !b || a.e === null || b.e === null) continue;
    var c = a.e + entradasEntre_(todos, id, janela[j - 1].ts, janela[j].ts) - b.e;
    if (c >= 0) lista.push(Math.round(c * 1000) / 1000);
  }
  return lista;
}

/** Recebimentos confirmados de um produto depois da última contagem (para o estoque atual). */
function recebidoDepois_(peds, id, desde) {
  var s = 0;
  peds.forEach(function (p) { var it = p.itens[id]; if (it && p.recTs && p.recTs > desde) s += it.qr || 0; });
  return s;
}

/**
 * Loja (ou ADM/EDITOR) confirma o que chegou do pedido.
 * itens = [{ id, qr }] (qr = quantidade recebida; sem o item = chegou tudo). nada = true → nada chegou (tudo 0).
 * Pode confirmar de novo para corrigir. Com algo recebido, o pedido vira ATENDIDO.
 */
function confirmarRecebimento(passe, numero, lojaAtiva, itens, nada) {
  var u = usuarioDoPasse_(passe);
  var ctx = u.ehLoja ? contextoLoja_(u, lojaAtiva) : null;
  if (!ctx && !u.podeStatus) throw new Error('Só a loja, ADM ou EDITOR confirmam o recebimento.');
  var mapa = {};
  (itens || []).forEach(function (it) { var q = numeroOuNulo_(it.qr); if (it && it.id && q !== null && q <= 999999) mapa[String(it.id)] = Math.round(q * 1000) / 1000; });
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Pedido não encontrado.');
    var faixa = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length), v = faixa.getValues(), achou = [], algo = false;
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][P.NUM]) !== String(numero)) continue;
      if (ctx && normalizarUsuario_(v[i][P.LOJA]) !== normalizarUsuario_(ctx.id)) throw new Error('Este pedido não é da sua loja.');
      if (String(v[i][P.STATUS]).trim().toUpperCase() === 'CANCELADO') throw new Error('Pedido cancelado não tem recebimento.');
      achou.push(i);
    }
    if (!achou.length) throw new Error('Pedido Nº ' + numero + ' não encontrado.');
    var agora = new Date();
    achou.forEach(function (i) {
      var q = numeroOuNulo_(v[i][P.QTD]) || 0, id = String(v[i][P.ID]);
      var qr = nada ? 0 : (mapa.hasOwnProperty(id) ? mapa[id] : q);
      if (q <= 0 && !mapa.hasOwnProperty(id)) qr = ''; // item só com estoque (não pedido): nada a receber
      if (qr !== '' && qr > 0) algo = true;
      v[i][P.REC] = agora; v[i][P.QREC] = qr; v[i][P.RPOR] = textoSeguro_(u.nome);
      v[i][P.ATUAL] = agora; v[i][P.POR] = textoSeguro_(u.nome);
    });
    if (algo) achou.forEach(function (i) { v[i][P.STATUS] = 'ATENDIDO'; });
    // VELOCIDADE: grava o trecho do pedido de uma vez (antes: 1 gravação por linha)
    var ini = achou[0], fim = achou[achou.length - 1];
    aba.getRange(ini + 2, 1, fim - ini + 1, CAB_PEDIDOS.length).setValues(v.slice(ini, fim + 1));
    aba.getRange(ini + 2, P.REC + 1, fim - ini + 1, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  });
  auditar_(u.nome, nada ? 'RECEBIMENTO: NADA CHEGOU' : 'RECEBIMENTO CONFIRMADO', numero, ctx ? ctx.id : 'pela equipe');
  return comMemo_(function () {
    if (ctx) return { pedidos: pedidosParaSite_(ctx.id), estat: estatisticas_(ctx.id) };
    return { pedidos: pedidosParaSite_(null), estat: null };
  });
}

/**
 * Histórico da loja para a sugestão e para separar "frequentes" × "não pedidos em 60 dias".
 * Por FORNECEDOR: { total: nº de pedidos, prod: { id: { u, n, c, m, e } } }
 *   u = data (ms) do último pedido com quantidade · n = vezes pedido nos últimos 60 dias
 *   c = consumo médio entre um pedido e o seguinte (estoque anterior + pedido anterior − estoque atual)
 *   m = média das quantidades pedidas · e = último estoque informado
 */
function estatisticas_(loja) {
  var aba = abaPedidos_();
  var ultima = aba.getLastRow();
  var res = {};
  if (ultima < 2) return res;
  var dados = valoresPedidos_(ultima);
  var alvo = normalizarUsuario_(loja);
  var porForn = {};
  for (var i = 0; i < dados.length; i++) {
    var r = dados[i];
    if (r[P.NUM] === '' || normalizarUsuario_(r[P.LOJA]) !== alvo || !r[P.ID]) continue;
    if (String(r[P.STATUS]).trim().toUpperCase() === 'CANCELADO') continue;
    var forn = String(r[P.FORN] || '').trim().toUpperCase();
    var ped = (porForn[forn] = porForn[forn] || {});
    var num = String(r[P.NUM]);
    var p = ped[num] = ped[num] || { ts: r[P.DATA] instanceof Date ? r[P.DATA].getTime() : 0, n: Number(num) || 0, recTs: 0, itens: {} };
    if (r[P.REC] instanceof Date) p.recTs = r[P.REC].getTime();
    p.itens[String(r[P.ID])] = itemConta_(r);
  }
  var limite60 = Date.now() - paramNum_('DIAS_FREQUENTE') * 86400000;
  var media = function (l) { return l.length ? Math.round(l.reduce(function (s, x) { return s + x; }, 0) / l.length * 100) / 100 : null; };
  Object.keys(porForn).forEach(function (forn) {
    var pedidos = juntarMesmoDia_(Object.keys(porForn[forn]).map(function (k) { return porForn[forn][k]; })
      .sort(function (a, b) { return a.ts - b.ts || a.n - b.n; })); // pedidos do mesmo dia = 1 só (complemento)
    var est = res[forn] = { total: pedidos.length, prod: {} };
    var janela = pedidos.slice(-SUGESTAO_JANELA);
    var ids = {};
    pedidos.forEach(function (p) { Object.keys(p.itens).forEach(function (id) { ids[id] = true; }); });
    Object.keys(ids).forEach(function (id) {
      var u = 0, n = 0, e = null, consumos = [], qtds = [];
      pedidos.forEach(function (p) {
        var it = p.itens[id];
        if (!it) return;
        if (it.q > 0) { if (p.ts > u) u = p.ts; if (p.ts >= limite60) n++; }
        if (it.e !== null) e = it.e;
      });
      consumos = consumosDoItem_(pedidos, janela, id);
      janela.forEach(function (p) { var it = p.itens[id]; if (it && it.q > 0) qtds.push(it.q); });
      est.prod[id] = { u: u, n: n, c: media(consumos), m: media(qtds.slice(-6)), e: e };
    });
  });
  return res;
}

/** Protege texto digitado para não virar fórmula na planilha. */
function textoSeguro_(t) {
  var s = (t === null || t === undefined ? '' : t).toString().replace(/\s+$/g, '').substring(0, 1000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/**
 * Grava (ou altera) o pedido da loja para UM fornecedor.
 * dados = { fornecedor, numero (só ao alterar), obs, itens: [{ id, qtd, estoque }] }
 * Todo item pedido precisa ter o estoque informado. Itens só com estoque também são gravados (alimentam a sugestão).
 */
function enviarPedido(passe, dados) {
  var u = usuarioDoPasse_(passe);
  dados = dados || {};
  // ADM pode editar qualquer pedido já existente (de qualquer loja e em qualquer status)
  // ADM e EDITOR podem FAZER UM PEDIDO NOVO em nome de uma loja (dados.lojaAlvo = e-mail da loja)
  // ADM e EDITOR editam/acrescentam itens em QUALQUER pedido já enviado, em qualquer status (ex.: problema com o fornecedor)
  var modoAdm = u.podeStatus && !!dados.numero;
  // login de loja: qual loja está pedindo (a própria ou uma extra ligada a ele, ex.: LOJA 13)
  var ctx = u.ehLoja ? contextoLoja_(u, dados.lojaAtiva) : null;
  var lojaAlvo = u.podeStatus && !dados.numero && dados.lojaAlvo ? lojaParaAdm_(dados.lojaAlvo) : null;
  if (!u.ehLoja && !modoAdm && !lojaAlvo) throw new Error('Somente LOJA, ou ADM/EDITOR escolhendo a loja, podem fazer pedido.');
  var forn = String(dados.fornecedor || '').trim().toUpperCase();
  // LOJA só digita/altera pedido nos dias liberados (parâmetros LOJA_DIAS_LIBERADOS / LOJA_DIAS_BLOQUEADOS); ADM e EDITOR, sempre
  if (u.ehLoja) {
    var lp = lojaPodePedir_();
    if (!lp.pode) throw new Error('Hoje a digitação de pedidos está fechada para as lojas. Dias liberados: ' + lp.texto + '. Se for urgente, fale com Suprimentos.');
  }

  // monta os itens com os dados do servidor (do navegador só vêm id, quantidade e estoque)
  var produtos = {};
  var base = modoAdm ? lerProdutos_()
    : lojaAlvo ? lerProdutos_().filter(function (p) { return visivelPara_(p, lojaAlvo.tipoLoja, lojaAlvo.numLoja); })
    : lerProdutos_().filter(function (p) { return ctx && visivelPara_(p, ctx.tipoLoja, ctx.numLoja); });
  base.forEach(function (p) { if (p.fornecedor === forn) produtos[p.id] = p; });
  if (!Object.keys(produtos).length) throw new Error('Fornecedor inválido para esta loja.');
  var itens = [], semEstoque = 0;
  (dados.itens || []).forEach(function (it) {
    var p = produtos[it.id];
    var q = numeroOuNulo_(it.qtd), e = numeroOuNulo_(it.estoque);
    if (!p || (q === null && e === null)) return;
    if ((q || 0) > 99999 || (e || 0) > 999999) return;
    if (q > 0 && e === null) semEstoque++;
    itens.push({ p: p, q: Math.round((q || 0) * 1000) / 1000, e: e === null ? '' : Math.round(e * 1000) / 1000 });
  });
  if (!itens.some(function (it) { return it.q > 0; })) throw new Error('Nenhum item com quantidade para pedir.');
  if (semEstoque && !modoAdm && !lojaAlvo) throw new Error('Informe o estoque de todos os itens pedidos (falta em ' + semEstoque + ' item(ns)).');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var numero;
  var lojaPedido = lojaAlvo ? lojaAlvo.email : ctx ? ctx.id : u.nome;
  var tipoPedido = lojaAlvo ? lojaAlvo.tipoLoja : ctx ? (ctx.tipoLoja || '') : '';
  var statusPedido = CONFIG.STATUS_NOVO, valoresAntigos = {}, extrasAntigos = null, atrasado = false, repetido = 0;
  try {
    var aba = abaPedidos_();
    var agora = new Date();
    var dataPedido = agora;
    var ultima = aba.getLastRow();
    var valores = ultima > 1 ? aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues() : [];

    if (dados.numero) {
      // alteração: só da própria loja, do mesmo fornecedor e enquanto o comprador não mexeu no status
      numero = Number(dados.numero);
      var linhasDoPedido = [];
      for (var i = 0; i < valores.length; i++) {
        if (String(valores[i][P.NUM]) !== String(numero)) continue;
        if (String(valores[i][P.FORN]).trim().toUpperCase() !== forn) throw new Error('Este pedido é de outro fornecedor.');
        var st = String(valores[i][P.STATUS] || '').trim().toUpperCase() || CONFIG.STATUS_NOVO;
        if (modoAdm) {
          // ADM/EDITOR: mantém a loja, o tipo, o status, o preço já gravado e a data de envio ao fornecedor
          lojaPedido = String(valores[i][P.LOJA]); tipoPedido = String(valores[i][P.SETOR] || ''); statusPedido = st;
          if (valorDe_(valores[i][P.VU]) !== null) valoresAntigos[String(valores[i][P.ID])] = valorDe_(valores[i][P.VU]);
          if (!extrasAntigos) extrasAntigos = { fem: valores[i][P.FEM], entrega: valores[i][P.ENTREGA], rec: valores[i][P.REC], rpor: valores[i][P.RPOR], qrec: {} };
          extrasAntigos.qrec[String(valores[i][P.ID])] = valores[i][P.QREC]; // recebimento já confirmado continua valendo
        } else {
          if (normalizarUsuario_(valores[i][P.LOJA]) !== normalizarUsuario_(ctx ? ctx.id : u.nome)) throw new Error('Este pedido não é da sua loja.');
          // a loja altera enquanto o pedido NÃO foi ao fornecedor (Enviado ou Em atendimento); o status é mantido
          if (st !== CONFIG.STATUS_NOVO && st !== 'EM ATENDIMENTO') throw new Error('O pedido Nº ' + numero + ' já está "' + st + '" e não pode mais ser alterado.');
          statusPedido = st;
        }
        if (valores[i][P.DATA] instanceof Date) dataPedido = valores[i][P.DATA];
        linhasDoPedido.push(i + 2);
      }
      if (!linhasDoPedido.length) throw new Error('Pedido Nº ' + numero + ' não encontrado.');
      apagarLinhas_(aba, linhasDoPedido); // VELOCIDADE: apaga em blocos (as linhas de um pedido ficam juntas) e não uma por uma
    } else {
      if (!u.ehLoja && !lojaAlvo) throw new Error('Somente usuários com perfil LOJA podem fazer pedido novo.');
      var maior = 0;
      for (var k = 0; k < valores.length; k++) {
        var n = Number(valores[k][P.NUM]);
        if (n > maior) maior = n;
      }
      // 52ª versão — PEDIDO REPETIDO: a mesma loja mandou, há menos de 10 minutos, um pedido IGUAL (mesmo fornecedor,
      // mesmos itens e quantidades)? É clique duplo ou reenvio por internet lenta: não grava outro, devolve o que já existe.
      var chaveItens = itens.filter(function (it) { return it.q > 0; }).map(function (it) { return it.p.id + '=' + it.q; }).sort().join('|');
      var lojaNorm = normalizarUsuario_(lojaPedido), recentes = {};
      for (var d2 = valores.length - 1; d2 >= 0 && d2 >= valores.length - 400; d2--) {
        var rr = valores[d2];
        if (!(rr[P.DATA] instanceof Date) || agora.getTime() - rr[P.DATA].getTime() > 10 * 60000) continue;
        if (normalizarUsuario_(rr[P.LOJA]) !== lojaNorm || String(rr[P.FORN]).trim().toUpperCase() !== forn) continue;
        if (String(rr[P.STATUS]).trim().toUpperCase() === 'CANCELADO') continue;
        var qq = numeroOuNulo_(rr[P.QTD]) || 0;
        (recentes[String(rr[P.NUM])] = recentes[String(rr[P.NUM])] || []).push(qq > 0 ? String(rr[P.ID]) + '=' + qq : '');
      }
      Object.keys(recentes).forEach(function (n2) { if (!repetido && recentes[n2].filter(String).sort().join('|') === chaveItens) repetido = Number(n2); });
      if (repetido) numero = repetido;
      else {
        // o maior número já usado fica guardado: mesmo com pedidos antigos no ARQUIVO, a numeração nunca volta nem repete
        numero = Math.max(maior, ultimoNumeroGuardado_()) + 1;
        guardarUltimoNumero_(numero);
      }
    }

    if (!repetido) {
    var obs = textoSeguro_(dados.obs);
    var linhas = itens.map(function (it) {
      var l = [];
      var vu = valoresAntigos.hasOwnProperty(it.p.id) ? valoresAntigos[it.p.id] : it.p.valor;
      l[P.NUM] = numero; l[P.DATA] = dataPedido; l[P.LOJA] = textoSeguro_(lojaPedido); l[P.SETOR] = tipoPedido;
      l[P.FORN] = textoSeguro_(it.p.fornecedor); l[P.TIPO] = textoSeguro_(it.p.tipo); l[P.PROD] = textoSeguro_(it.p.produto);
      l[P.UN] = textoSeguro_(it.p.unidade); l[P.QTD] = it.q; l[P.OBS] = obs; l[P.STATUS] = statusPedido;
      l[P.ATUAL] = agora; l[P.POR] = textoSeguro_(u.nome); l[P.ID] = it.p.id; l[P.EST] = it.e;
      l[P.VU] = vu === null || vu === undefined ? '' : vu;
      l[P.VT] = vu === null || vu === undefined ? '' : Math.round(vu * it.q * 100) / 100;
      l[P.FEM] = extrasAntigos && extrasAntigos.fem !== undefined ? extrasAntigos.fem : '';
      l[P.ENTREGA] = extrasAntigos && extrasAntigos.entrega !== undefined ? extrasAntigos.entrega : '';
      if (extrasAntigos && extrasAntigos.rec instanceof Date) {
        l[P.REC] = extrasAntigos.rec; l[P.RPOR] = extrasAntigos.rpor;
        l[P.QREC] = extrasAntigos.qrec.hasOwnProperty(it.p.id) ? extrasAntigos.qrec[it.p.id] : '';
      }
      for (var c = 0; c < CAB_PEDIDOS.length; c++) if (l[c] === undefined) l[c] = ''; // linha sempre com todas as colunas
      return l;
    });
    var inicio = aba.getLastRow() + 1;
    aba.getRange(inicio, 1, linhas.length, CAB_PEDIDOS.length).setValues(linhas);
    aba.getRange(inicio, P.DATA + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, P.ATUAL + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, P.VU + 1, linhas.length, 2).setNumberFormat('"R$" #,##0.00');
    aba.getRange(inicio, P.FEM + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, P.ENTREGA + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy');
    SpreadsheetApp.flush();
    // LOJA digitou (ou alterou) fora dos dias de pedido: entra como ATRASADO — chamado aberto até ADM/EDITOR validar
    if (u.ehLoja && ehDiaDeAtraso_(agora)) { marcarAtraso_(numero, 'P'); atrasado = true; }
    } // fim de "if (!repetido)"
  } finally {
    lock.releaseLock();
  }
  if (atrasado) auditar_(u.nome, 'PEDIDO ATRASADO (AGUARDA VALIDAÇÃO)', numero, forn + ' · ' + lojaPedido);
  // pedido da loja gravado: o rascunho dela deste fornecedor sai do painel da equipe
  if (ctx) { try { apagarRascunho_(ctx.id, forn); } catch (e) {} }
  auditar_(u.nome, repetido ? 'PEDIDO REPETIDO IGNORADO (igual ao enviado há menos de 10 min)' : dados.numero ? (modoAdm ? 'PEDIDO EDITADO (EQUIPE)' : 'PEDIDO ALTERADO (LOJA)') : (lojaAlvo ? 'PEDIDO NOVO (PELA EQUIPE)' : 'PEDIDO NOVO'),
    numero, forn + ' · ' + lojaPedido + ' · ' + itens.filter(function (it) { return it.q > 0; }).length + ' itens');
  return comMemo_(function () {
    if (modoAdm || lojaAlvo) return { numero: String(numero), pedidos: pedidosParaSite_(null), estat: null };
    return { numero: String(numero), pedidos: pedidosParaSite_(ctx.id), estat: estatisticas_(ctx.id), atrasado: atrasado };
  });
}

// ---------------------------------------------------------------------
// CICLO DE PEDIDO E PEDIDO ATRASADO (45ª versão)
// As lojas pedem de quarta a sábado; domingo, segunda e terça o ADM/EDITOR valida e manda ao fornecedor.
// Pedido digitado pela LOJA num dia de atraso vira um CHAMADO ABERTO: não entra no Consolidado nem no envio
// ao fornecedor enquanto ADM ou EDITOR não validar. A marca fica nas Propriedades do script (ATRASOS):
// { "nº do pedido": "P" (pendente) | "V" (validado) } — e cada passo é anotado na aba AUDITORIA.
// ---------------------------------------------------------------------
/** Dia da semana em que começa o ciclo de pedido (0 = domingo ... 6 = sábado). Padrão: quarta. */
function cicloDia_() { var d = diasDoTexto_(paramTxt_('CICLO_COMECA_NA')); return d.length ? d[0] : 3; }
/** Dias em que o pedido da loja é "atrasado" ([] = não usa). */
function diasAtraso_() { var t = paramTxt_('LOJA_DIAS_ATRASO'); return /^\s*NAO/.test(semAcento_(t)) ? [] : diasDoTexto_(t); }
function ehDiaDeAtraso_(quando) {
  var hoje = Number(Utilities.formatDate(quando || new Date(), Session.getScriptTimeZone(), 'u')) % 7;
  return diasAtraso_().indexOf(hoje) !== -1;
}
var _atrasos = null;
function lerAtrasos_() {
  if (_atrasos) return _atrasos;
  var m = {};
  try { m = JSON.parse(lerProp_('ATRASOS') || '{}') || {}; } catch (e) { m = {}; }
  return (_atrasos = m);
}
function marcarAtraso_(numero, valor) {
  _atrasos = null;
  var m = lerAtrasos_();
  if (valor) m[String(numero)] = valor; else delete m[String(numero)];
  // guarda só os 400 pedidos mais novos (a propriedade tem limite de tamanho)
  var chaves = Object.keys(m).sort(function (a, b) { return Number(b) - Number(a); });
  if (chaves.length > 400) { var novo = {}; chaves.slice(0, 400).forEach(function (k) { novo[k] = m[k]; }); m = novo; }
  gravarProp_('ATRASOS', JSON.stringify(m));
  _atrasos = m;
}

/**
 * ADM/EDITOR resolve o chamado de pedido atrasado.
 * aceitar = true: o pedido passa a valer (entra no Consolidado e no envio ao fornecedor).
 * aceitar = false: o pedido é CANCELADO (a loja refaz no próximo dia de pedido).
 */
function validarAtraso(passe, numeros, aceitar, motivo) {
  var u = exigirEquipe_(passe);
  var lista = (Array.isArray(numeros) ? numeros : [numeros]).map(function (n) { return String(n || '').trim(); }).filter(String);
  if (!lista.length) throw new Error('Escolha o(s) pedido(s).');
  if (lista.length > 300) throw new Error('Muitos pedidos de uma vez.');
  var feitos = [];
  lista.forEach(function (n) {
    if (lerAtrasos_()[n] !== 'P') return; // já resolvido por outra pessoa
    if (!aceitar) gravarStatus_(n, 'CANCELADO', u.nome, null);
    comTrava_(function () { marcarAtraso_(n, aceitar ? 'V' : ''); });
    feitos.push(n);
  });
  if (feitos.length) auditar_(u.nome, aceitar ? 'ATRASO VALIDADO' : 'ATRASO RECUSADO (PEDIDO CANCELADO)', feitos.join(', '), motivo || '');
  return comMemo_(function () { return { pedidos: pedidosParaSite_(null), feitos: feitos.length }; });
}

/**
 * ROTINA DA SEXTA: pedido que está com o fornecedor (PEDIDO AO FORNECEDOR), com o prazo de entrega vencido
 * e sem a loja ter apontado problema, vira ATENDIDO sozinho. Fica de fora: pedido em que a loja marcou
 * "não chegou nada" e pedido com entrega ainda por vencer. (Recebido com falta já vira ATENDIDO com o aviso ⚠️.)
 * Sem data de entrega gravada: vale para quem foi ao fornecedor há 3 dias ou mais.
 */
function finalizarEntregues_(simular, ate) {
  var res = [], pulados = 0, parados = 0;
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) return;
    var v = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues();
    // "ate": dia de referência (padrão: hoje). Usado quando a rotina roda atrasada (ex.: sábado, valendo a sexta).
    var fimHoje = ate instanceof Date ? new Date(ate.getTime()) : new Date(); fimHoje.setHours(23, 59, 59, 999);
    var corte = fimHoje.getTime() - 4 * 86400000 + 1, ini = -1, fim = -1, alvo = {}, visto = {};
    var atrasos = lerAtrasos_();
    v.forEach(function (r, i) {
      var st = String(r[P.STATUS]).trim().toUpperCase();
      // 51ª versão: pedido que ficou PARADO em "Enviado"/"Em atendimento" (ninguém marcou o envio ao fornecedor) também
      // é finalizado quando o prazo de entrega da semana DELE já venceu (ex.: pedido de 13/11 → sexta 20/11).
      var parado = st === 'ENVIADO' || st === 'EM ATENDIMENTO' || st === '';
      if ((st !== 'PEDIDO AO FORNECEDOR' && !parado) || r[P.NUM] === '') return;
      var num = String(r[P.NUM]);
      if (!visto.hasOwnProperty(num)) {
        var vence;
        if (r[P.REC] instanceof Date) vence = false; // a loja apontou que nada chegou: continua aberto
        else if (parado) {
          vence = false;
          // chamado de atraso ainda sem validação não é finalizado; os outros valem pela regra de entrega aplicada à data do pedido
          if (atrasos[num] !== 'P' && r[P.DATA] instanceof Date) { try { vence = entregaPadrao_(r[P.DATA]).data.getTime() <= fimHoje.getTime(); } catch (e) { vence = false; } }
          if (vence) parados++;
        }
        else if (r[P.ENTREGA] instanceof Date) vence = r[P.ENTREGA].getTime() <= fimHoje.getTime();
        else { var ref = r[P.FEM] instanceof Date ? r[P.FEM] : r[P.ATUAL]; vence = ref instanceof Date && ref.getTime() <= corte; }
        visto[num] = vence;
        if (vence) res.push('Nº ' + num + ' (' + String(r[P.FORN]).toUpperCase() + ' · ' + r[P.LOJA] + ')'); else if (!parado) pulados++;
      }
      if (visto[num]) { alvo[i] = true; if (ini < 0) ini = i; fim = i; }
    });
    if (simular || ini < 0) return;
    var agora = new Date(), bloco = [];
    for (var i = ini; i <= fim; i++) bloco.push(alvo[i] ? ['ATENDIDO', agora, 'AUTOMÁTICO (prazo de entrega vencido sem falta apontada)'] : [v[i][P.STATUS], v[i][P.ATUAL], v[i][P.POR]]);
    aba.getRange(ini + 2, P.STATUS + 1, bloco.length, 3).setValues(bloco);
    aba.getRange(ini + 2, P.ATUAL + 1, bloco.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  });
  if (!simular && res.length) auditar_('AUTOMÁTICO', 'PEDIDOS FINALIZADOS (ATENDIDO)', res.length + ' pedido(s)', res.join(' | '));
  return (simular ? '[SIMULAÇÃO] ' : '') + res.length + ' pedido(s) ' + (simular ? 'virariam' : 'viraram') + ' ATENDIDO' + (parados ? ' (' + parados + ' deles estavam parados em Enviado/Em atendimento, de semanas com o prazo vencido)' : '')
    + ' · ' + pulados + ' continuam com o fornecedor (prazo não venceu ou a loja apontou que não chegou)'
    + (res.length ? ' → ' + res.slice(0, 60).join(' | ') : '');
}
/** RODE NO EDITOR para finalizar agora (sem esperar a sexta) os pedidos com prazo vencido e sem falta apontada. */
function finalizarEntreguesAgora() { Logger.log(finalizarEntregues_(false)); }

/**
 * 50ª versão: a finalização da sexta NÃO depende mais do gatilho (instalarAutomacoes).
 * Se já passou o último "dia e hora" combinado (FINALIZAR_QUANDO, ex.: SEXTA 20) e a rotina ainda não rodou desde então,
 * ela roda agora — chamada pelo gatilho de hora em hora (se estiver ligado) OU quando ADM/EDITOR abre o sistema.
 * Vale a data combinada: rodando no sábado, finaliza o que venceu até a sexta.
 */
function finalizarSeJaPassou_() {
  var q = quandoParam_('FINALIZAR_QUANDO');
  if (!q) return '';
  var tz = Session.getScriptTimeZone(), agora = new Date();
  var diaHoje = Number(Utilities.formatDate(agora, tz, 'u')), horaHoje = Number(Utilities.formatDate(agora, tz, 'H'));
  var atras = (diaHoje - q.dia + 7) % 7;
  if (atras === 0 && horaHoje < q.hora) atras = 7; // hoje é o dia, mas ainda não deu a hora: vale a semana passada
  var alvo = new Date(agora.getTime() - atras * 86400000);
  var alvoTxt = Utilities.formatDate(alvo, tz, 'yyyy-MM-dd');
  if ((lerProp_('ROTINA_FINALIZAR') || '') >= alvoTxt) return ''; // já rodou depois do último horário combinado
  gravarProp_('ROTINA_FINALIZAR', alvoTxt); // anota QUAL horário combinado foi atendido (não o dia em que rodou)
  var txt = '';
  try { txt = finalizarEntregues_(false, alvo); registrarRotina_('Finalizar pedidos entregues sem falta apontada', txt, true); }
  catch (e) { registrarRotina_('Finalizar pedidos entregues sem falta apontada', e.message, false); }
  return txt;
}

/** Site (ADM/EDITOR): ver o que seria finalizado (simular = true) ou finalizar agora, sem esperar a sexta. */
function finalizarEntreguesSite(passe, simular) {
  var u = exigirEquipe_(passe);
  var txt = finalizarEntregues_(simular === true);
  if (simular !== true) { auditar_(u.nome, 'FINALIZAR ENTREGUES (BOTÃO DO SITE)', '', txt.substring(0, 300)); registrarRotina_('Finalizar pedidos entregues (botão do site, por ' + u.nome + ')', txt, true); }
  return comMemo_(function () { return { texto: txt, pedidos: simular === true ? null : pedidosParaSite_(null) }; });
}

/** Troca o status de todas as linhas de um pedido. */
function gravarStatus_(numero, novoStatus, quem, conferir) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaPedidos_();
    var ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Pedido não encontrado.');
    var valores = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues();
    var achou = [];
    for (var i = 0; i < valores.length; i++) {
      if (String(valores[i][P.NUM]) !== String(numero)) continue;
      if (conferir) conferir(valores[i]);
      achou.push(i + 2);
    }
    if (!achou.length) throw new Error('Pedido não encontrado.');
    // VELOCIDADE: grava STATUS + ATUALIZADO EM + ATUALIZADO POR (K:M) de uma vez no trecho do pedido (antes: 3 gravações por linha)
    var agora = new Date(), quemTxt = textoSeguro_(quem), ini = achou[0], fim = achou[achou.length - 1], marcados = {};
    achou.forEach(function (l) { marcados[l] = true; });
    var bloco = [];
    for (var l = ini; l <= fim; l++) {
      var r = valores[l - 2];
      bloco.push(marcados[l] ? [novoStatus, agora, quemTxt] : [r[P.STATUS], r[P.ATUAL], r[P.POR]]);
    }
    aba.getRange(ini, P.STATUS + 1, bloco.length, 3).setValues(bloco);
    aba.getRange(ini, P.ATUAL + 1, bloco.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/** A loja cancela um pedido que ainda está ENVIADO. */
function cancelarPedido(passe, numero, lojaAtiva) {
  var u = usuarioDoPasse_(passe);
  if (!u.ehLoja) throw new Error('Use a troca de status para cancelar pedidos de loja.');
  var ctx = contextoLoja_(u, lojaAtiva);
  gravarStatus_(numero, 'CANCELADO', u.nome, function (r) {
    if (normalizarUsuario_(r[P.LOJA]) !== normalizarUsuario_(ctx.id)) throw new Error('Este pedido não é da sua loja.');
    var st = String(r[P.STATUS] || '').trim().toUpperCase() || CONFIG.STATUS_NOVO;
    if (st !== CONFIG.STATUS_NOVO && st !== 'EM ATENDIMENTO') throw new Error('O pedido já está "' + st + '" e não pode ser cancelado.');
  });
  auditar_(u.nome, 'PEDIDO CANCELADO (LOJA)', numero, ctx.id);
  return comMemo_(function () { return { pedidos: pedidosParaSite_(ctx.id), estat: estatisticas_(ctx.id) }; });
}

// ---------------------------------------------------------------------
// DIAS EM QUE A LOJA CONSEGUE DIGITAR PEDIDO (parâmetros LOJA_DIAS_LIBERADOS e LOJA_DIAS_BLOQUEADOS)
// ---------------------------------------------------------------------
/** "SEXTA, SÁBADO" → [5, 6] (domingo = 0 ... sábado = 6). Aceita nome inteiro ou abreviado (SEG, TER...). */
function diasDoTexto_(txt) {
  var t = semAcento_(txt), nomes = ['DOMINGO', 'SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO'], r = [];
  // só a palavra inteira: o nome do dia (SEXTA, SEXTA-FEIRA, SÁBADOS) ou a abreviação de 3 letras (SEX) — "QUALQUER" não vira quarta
  nomes.forEach(function (n, i) { if (new RegExp('(^|[^A-Z])(' + n + '|' + n.substring(0, 3) + ')S?(?![A-Z])').test(t)) r.push(i); });
  return r;
}
/** A loja pode digitar pedido agora? { pode, dias: [0..6], texto: "sexta e sábado" } */
function lojaPodePedir_(quando) {
  var nomes = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var lib = paramTxt_('LOJA_DIAS_LIBERADOS'), bloq = paramTxt_('LOJA_DIAS_BLOQUEADOS');
  var liberados = !lib.trim() || /TODOS/.test(semAcento_(lib)) ? [0, 1, 2, 3, 4, 5, 6] : diasDoTexto_(lib);
  if (!liberados.length) liberados = [0, 1, 2, 3, 4, 5, 6]; // texto que não deu para entender: não tranca ninguém
  var bloqueados = diasDoTexto_(bloq);
  var dias = liberados.filter(function (d) { return bloqueados.indexOf(d) === -1; });
  var hoje = Number(Utilities.formatDate(quando || new Date(), Session.getScriptTimeZone(), 'u')) % 7; // 'u': 1 = segunda ... 7 = domingo
  var lista = dias.map(function (d) { return nomes[d]; });
  var texto = dias.length === 7 ? 'todos os dias' : !dias.length ? 'nenhum dia' : lista.length === 1 ? lista[0] : lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1];
  return { pode: dias.indexOf(hoje) !== -1, dias: dias, texto: texto };
}

/**
 * ADM/EDITOR: muda a DATA do pedido (ex.: a loja digitou hoje, em atraso, o pedido da semana passada).
 * O pedido passa a contar na semana da nova data (painel da semana, relatório, sugestão). A hora original é mantida.
 */
function admMudarDataPedido(passe, numero, dataIso) {
  var u = exigirEquipe_(passe);
  numero = String(numero || '').trim();
  var m = String(dataIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!numero || !m) throw new Error('Informe o pedido e a nova data.');
  var nova = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  if (nova.getTime() > Date.now() + 86400000) throw new Error('A data não pode ser no futuro.');
  if (nova.getTime() < Date.now() - 370 * 86400000) throw new Error('A data não pode ser de mais de 1 ano atrás.');
  var antesTxt = '', depoisTxt = '';
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Pedido não encontrado.');
    var v = aba.getRange(2, 1, ultima - 1, P.POR + 1).getValues(), ini = -1, fim = -1;
    v.forEach(function (r, i) { if (String(r[P.NUM]) === numero) { if (ini < 0) ini = i; fim = i; } });
    if (ini < 0) throw new Error('Pedido Nº ' + numero + ' não encontrado.');
    var agora = new Date(), quem = textoSeguro_(u.nome), datas = [], bloco = [];
    for (var i = ini; i <= fim; i++) {
      var r = v[i];
      if (String(r[P.NUM]) !== numero) { datas.push([r[P.DATA]]); bloco.push([r[P.STATUS], r[P.ATUAL], r[P.POR]]); continue; }
      var d = new Date(nova.getTime());
      if (r[P.DATA] instanceof Date) { d.setHours(r[P.DATA].getHours(), r[P.DATA].getMinutes(), 0, 0); if (!antesTxt) antesTxt = dataTexto_(r[P.DATA]); }
      if (!depoisTxt) depoisTxt = dataTexto_(d);
      datas.push([d]); bloco.push([r[P.STATUS], agora, quem]);
    }
    aba.getRange(ini + 2, P.DATA + 1, datas.length, 1).setValues(datas).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(ini + 2, P.STATUS + 1, bloco.length, 3).setValues(bloco);
    aba.getRange(ini + 2, P.ATUAL + 1, bloco.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  });
  auditar_(u.nome, 'DATA DO PEDIDO ALTERADA', numero, 'de ' + antesTxt + ' para ' + depoisTxt);
  return comMemo_(function () { return { pedidos: pedidosParaSite_(null), data: depoisTxt }; });
}

/** EDITOR e ADM mudam o status. Voltar para ENVIADO (reabrir) só ADM. */
function mudarStatus(passe, numero, status) {
  var u = usuarioDoPasse_(passe);
  if (!u.podeStatus) throw new Error('Seu perfil (' + u.perfil + ') não pode mudar o status dos pedidos.');
  status = String(status || '').toUpperCase();
  if (CONFIG.STATUS_LISTA.indexOf(status) === -1) throw new Error('Status inválido.');
  if (status === CONFIG.STATUS_NOVO && !u.ehAdm) throw new Error('Somente ADM pode reabrir um pedido.');
  gravarStatus_(numero, status, u.nome, null);
  auditar_(u.nome, 'STATUS', numero, '→ ' + status);
  return comMemo_(function () { return { pedidos: pedidosParaSite_(null) }; });
}

/**
 * Troca o status de VÁRIOS pedidos de uma vez (ADM e EDITOR) — mesmas regras da troca de um pedido.
 * Lê a aba uma vez e grava só a coluna de status/atualização das linhas desses pedidos.
 */
function mudarStatusEmMassa(passe, numeros, status) {
  var u = usuarioDoPasse_(passe);
  if (!u.podeStatus) throw new Error('Seu perfil (' + u.perfil + ') não pode mudar o status dos pedidos.');
  status = String(status || '').toUpperCase();
  if (CONFIG.STATUS_LISTA.indexOf(status) === -1) throw new Error('Status inválido.');
  if (status === CONFIG.STATUS_NOVO && !u.ehAdm) throw new Error('Somente ADM pode voltar pedidos para ENVIADO.');
  var quer = {};
  (numeros || []).forEach(function (n) { quer[String(n)] = true; });
  var qtd = Object.keys(quer).length;
  if (!qtd) throw new Error('Nenhum pedido escolhido.');
  if (qtd > 500) throw new Error('Escolha no máximo 500 pedidos por vez.');
  var mudou = {};
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Nenhum pedido encontrado.');
    var st = aba.getRange(2, 1, ultima - 1, P.POR + 1).getValues(), agora = new Date(), quem = textoSeguro_(u.nome);
    // grava em blocos: STATUS (col K), ATUALIZADO EM (L) e ATUALIZADO POR (M) são vizinhas
    var bloco = st.map(function (r) { return [r[P.STATUS], r[P.ATUAL], r[P.POR]]; }), alterou = false;
    st.forEach(function (r, i) {
      if (!quer[String(r[P.NUM])]) return;
      if (String(r[P.STATUS]).trim().toUpperCase() === status) return;
      bloco[i] = [status, agora, quem]; mudou[String(r[P.NUM])] = true; alterou = true;
    });
    if (alterou) {
      aba.getRange(2, P.STATUS + 1, bloco.length, 3).setValues(bloco);
      aba.getRange(2, P.ATUAL + 1, bloco.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    }
  });
  if (Object.keys(mudou).length) auditar_(u.nome, 'STATUS EM MASSA', Object.keys(mudou).join(', '), '→ ' + status);
  return comMemo_(function () { return { alterados: Object.keys(mudou).length, pedidos: pedidosParaSite_(null) }; });
}

// =====================================================================
// ADMINISTRAÇÃO PELO SITE (só perfil ADM)
// =====================================================================
function exigirAdm_(passe) {
  var u = usuarioDoPasse_(passe);
  if (!u.ehAdm) throw new Error('Somente ADM pode fazer esta alteração.');
  return u;
}

function comTrava_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  // durante a gravação a memória fica desligada; depois dela começa vazia (próxima leitura busca o dado novo)
  var antes = _memo;
  _memo = null;
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { _memo = antes ? {} : null; _paramCache = null; memLimpar_(); lock.releaseLock(); }
}

/** Dados de uma loja para o ADM pedir em nome dela. Confere se o e-mail é mesmo de uma LOJA. */
function lojaParaAdm_(email) {
  var k = normalizarUsuario_(email);
  if (!k) throw new Error('Escolha a loja.');
  var info = lerLojasInfo_();
  if (ehLojaExtra_(email)) {
    // loja extra (sem login): precisa estar na aba LOJAS
    if (!info[k]) throw new Error('Loja "' + email + '" não está na aba LOJAS.');
  } else {
    var perfil = lerPerfis_()[k] || (pareceLoja_(email) ? 'LOJA' : '');
    if (perfil !== 'LOJA') throw new Error('"' + email + '" não é uma loja (perfil LOJA na aba USUARIOS).');
  }
  var dl = info[k] || {};
  return { email: dl.id || String(email).trim(), tipoLoja: dl.tipo || '', numLoja: numeroDaLoja_(email, dl.num) };
}

/** Tudo o que a tela precisa para o ADM montar o pedido de uma loja: produtos que ela vê, histórico (sugestão) etc. */
function admDadosLoja(passe, email) { return comMemo_(function () { return admDadosLojaMemo_(passe, email); }); }
function admDadosLojaMemo_(passe, email) {
  exigirEquipe_(passe); // ADM ou EDITOR
  var l = lojaParaAdm_(email);
  var produtos = lerProdutos_().filter(function (p) { return visivelPara_(p, l.tipoLoja, l.numLoja); });
  var fornecedores = [];
  produtos.forEach(function (p) { if (fornecedores.indexOf(p.fornecedor) === -1) fornecedores.push(p.fornecedor); });
  return { loja: l.email, nome: nomeExibicao_(l.email), tipoLoja: l.tipoLoja, numLoja: l.numLoja,
    produtos: produtos, fornecedores: fornecedores, estat: estatisticas_(l.email) };
}

/** Lista das lojas (perfil LOJA) para o ADM escolher. */
function admListaLojas(passe) {
  exigirEquipe_(passe); // ADM ou EDITOR
  return listaLojas_();
}

/** Todas as lojas: com login (perfil LOJA) e as extras sem login (ex.: LOJA 13 - PRODUÇÃO NOTURNA). */
function listaLojas_() {
  var perfis = lerPerfis_(), info = lerLojasInfo_(), nomes = lerNomes_(), vistas = {}, lista = [];
  var add = function (email) {
    var k = normalizarUsuario_(email);
    if (!k || vistas[k]) return;
    var extra = ehLojaExtra_(email);
    if (!extra && (perfis[k] || (pareceLoja_(email) ? 'LOJA' : '')) !== 'LOJA') return;
    if (extra && !info[k]) return;
    vistas[k] = true;
    var dl = info[k] || {};
    lista.push({ loja: String(email).trim(), nome: nomeExibicao_(email, nomes), tipoLoja: dl.tipo || '', numLoja: numeroDaLoja_(email, dl.num), extra: extra, via: dl.via || '' });
  };
  valoresAba_('usuarios', abaUsuarios_).slice(1).forEach(function (r) { if (r[0]) add(r[0]); });
  valoresAba_('lojas', abaLojas_).slice(1).forEach(function (r) { if (r[0]) add(r[0]); });
  lista.sort(function (a, b) { return (a.numLoja || 999) - (b.numLoja || 999) || a.nome.localeCompare(b.nome); });
  return lista;
}

/** Usuários (perfil) e lojas (tipo) para a tela de cadastro. */
function admListas(passe) {
  exigirAdm_(passe);
  return comMemo_(admListasSemChecar_);
}

/** Grava o PERFIL de um usuário (cria a linha se ainda não existir). Loja nova também entra na aba LOJAS. */
function admSalvarPerfil(passe, usuario, perfil) {
  var u = exigirAdm_(passe);
  perfil = lerPerfil_(perfil);
  if (normalizarUsuario_(usuario) === normalizarUsuario_(u.nome) && perfil !== 'ADM') throw new Error('Você não pode tirar o seu próprio perfil de ADM.');
  return comTrava_(function () {
    var aba = abaUsuarios_(), dados = aba.getDataRange().getValues(), alvo = normalizarUsuario_(usuario), achou = false;
    for (var i = 1; i < dados.length; i++) {
      if (normalizarUsuario_(dados[i][0]) === alvo) { aba.getRange(i + 1, 2).setValue(perfil); achou = true; }
    }
    if (!achou) {
      if (!buscarNaLogin_(usuario)) throw new Error('Usuário "' + usuario + '" não existe na aba LOGIN.' + (buscarExterno_(usuario) ? ' Ele é um usuário EXTERNO: entra sempre como ' + PERFIL_EXTERNO + ' e não recebe outro perfil.' : ''));
      aba.appendRow([textoSeguro_(usuario), perfil]);
    }
    if (perfil === 'LOJA' && !lerTiposLoja_().hasOwnProperty(alvo)) abaLojas_().appendRow([textoSeguro_(usuario), '']);
    return admListasSemChecar_();
  });
}

/** Grava o TIPO LOJA (PONTO QUENTE / PRODUÇÃO). */
function admSalvarTipoLoja(passe, loja, tipo) {
  exigirAdm_(passe);
  var t = setorDoTexto_(tipo);
  var valor = t === SETOR_AMBOS ? '' : t;
  return comTrava_(function () {
    var aba = abaLojas_(), dados = aba.getDataRange().getValues(), alvo = normalizarUsuario_(loja), achou = false;
    for (var i = 1; i < dados.length; i++) {
      if (normalizarUsuario_(dados[i][0]) === alvo) { aba.getRange(i + 1, 2).setValue(valor); achou = true; }
    }
    if (!achou) aba.appendRow([textoSeguro_(loja), valor]);
    return admListasSemChecar_();
  });
}

/** Grava o NOME de exibição (coluna C da aba USUARIOS). */
function admSalvarNome(passe, usuario, nome) {
  exigirAdm_(passe);
  return comTrava_(function () {
    var aba = abaUsuarios_(), dados = aba.getDataRange().getValues(), alvo = normalizarUsuario_(usuario), achou = false;
    for (var i = 1; i < dados.length; i++) {
      if (normalizarUsuario_(dados[i][0]) === alvo) { aba.getRange(i + 1, 3).setValue(textoSeguro_(String(nome || '').trim())); achou = true; }
    }
    if (!achou) throw new Error('E-mail "' + usuario + '" não está na aba USUARIOS.');
    return admListasSemChecar_();
  });
}

function admListasSemChecar_() {
  var usuarios = [], lojas = [], tipos = lerTiposLoja_(), vistas = {};
  var du = abaUsuarios_().getDataRange().getValues();
  for (var i = 1; i < du.length; i++) if (du[i][0]) usuarios.push({ usuario: String(du[i][0]), perfil: lerPerfil_(du[i][1]), nome: String(du[i][2] || '') });
  var dl = abaLojas_().getDataRange().getValues();
  for (var j = 1; j < dl.length; j++) {
    var k = normalizarUsuario_(dl[j][0]);
    if (!k || vistas[k]) continue;
    vistas[k] = true;
    lojas.push({ loja: String(dl[j][0]), tipo: tipos[k] || '', num: dl[j][2] === '' ? '' : String(dl[j][2]), numAuto: numeroDaLoja_(dl[j][0], '') });
  }
  // usuários EXTERNOS (aba USUARIOS EXTERNOS da planilha central): só para mostrar, com a etiqueta "externo" — nada é gravado
  var externos = [];
  try {
    var jaPadrao = {};
    lerLogin_().forEach(function (r, n) { if (n && r[0]) jaPadrao[normalizarUsuario_(r[0])] = true; });
    externos = lerExternos_().filter(function (x) { return !jaPadrao[normalizarUsuario_(x.usuario)]; })
      .map(function (x) { return { usuario: x.usuario, nome: x.nome, entra: x.entra, motivo: x.motivo, perfil: PERFIL_EXTERNO }; });
  } catch (e) { externos = []; }
  return { usuarios: usuarios, lojas: lojas, perfis: CONFIG.PERFIS, nomes: nomesParaTela_(), externos: externos };
}

/** Grava o Nº LOJA (coluna C da aba LOJAS). Vazio = usa o número do e-mail. */
function admSalvarNumLoja(passe, loja, num) {
  exigirAdm_(passe);
  var n = String(num || '').replace(/\D/g, '');
  return comTrava_(function () {
    var aba = abaLojas_(), dados = aba.getDataRange().getValues(), alvo = normalizarUsuario_(loja), achou = false;
    for (var i = 1; i < dados.length; i++) {
      if (normalizarUsuario_(dados[i][0]) === alvo) { aba.getRange(i + 1, 3).setValue(n === '' ? '' : Number(n)); achou = true; }
    }
    if (!achou) throw new Error('Loja não encontrada na aba LOJAS.');
    return admListasSemChecar_();
  });
}

/**
 * Cria ou altera um produto da BASE PRODUTOS.
 * p = { linhas (vazio = novo), nomeAntes, produto, unidade, tipo, fornecedor, tipoLoja, valor }
 * Confere se a linha ainda tem o mesmo produto antes de gravar (a planilha pode ter mudado).
 */
function admSalvarProduto(passe, p) {
  var u = exigirEquipe_(passe); // ADM e EDITOR editam a lista de produtos
  p = p || {};
  var nome = (p.produto || '').toString().replace(/\s+/g, ' ').trim();
  var forn = (p.fornecedor || '').toString().trim().toUpperCase();
  if (!nome || !forn) throw new Error('Informe o nome do produto e o fornecedor.');
  // número(s) de loja ("2" ou "2, 5") = produto exclusivo; senão AMBOS / PONTO QUENTE / PRODUÇÃO
  var lojasNum = lojasDoTexto_(p.tipoLoja);
  var tipoLoja = lojasNum.length ? lojasNum.join(', ') : setorDoTexto_(p.tipoLoja);
  var valor = p.valor === '' || p.valor === null || p.valor === undefined ? '' : valorDe_(p.valor);
  if (valor === null) throw new Error('Valor inválido.');
  return comTrava_(function () {
    var aba = planilha_().getSheetByName(CONFIG.ABA_PRODUTOS);
    if (!String(aba.getRange(1, COL_VALOR).getValue()).trim()) aba.getRange(1, COL_VALOR).setValue('VALOR');
    var linha = [textoSeguro_(nome), textoSeguro_(p.unidade || ''), textoSeguro_(p.tipo || ''), textoSeguro_(forn), tipoLoja, valor];
    var linhas = (p.linhas || []).map(Number).filter(function (n) { return n >= 2; });
    if (linhas.length) {
      var antes = semAcento_(aba.getRange(linhas[0], 1).getValue()).replace(/\s+/g, ' ').trim();
      if (antes !== semAcento_(p.nomeAntes).replace(/\s+/g, ' ').trim()) throw new Error('A planilha mudou desde que você abriu este produto. Atualize a página e tente de novo.');
      var valorAntes = valorDe_(aba.getRange(linhas[0], COL_VALOR).getValue());
      if (valorAntes !== (valor === '' ? null : valor)) registrarValores_([{ forn: forn, prod: nome, antes: valorAntes, depois: valor, por: u.nome + ' (' + u.perfil + ')' }]);
      aba.getRange(linhas[0], 1, 1, 6).setValues([linha]);
      // linhas repetidas do mesmo produto (antes de consolidar): mantém só o tipo AMBOS e o valor iguais
      for (var i = 1; i < linhas.length; i++) aba.getRange(linhas[i], COL_VALOR).setValue(valor);
    } else {
      aba.appendRow(linha);
    }
    aba.getRange(2, COL_VALOR, Math.max(aba.getLastRow() - 1, 1), 1).setNumberFormat('"R$" #,##0.00');
    return { produtos: lerProdutos_() };
  });
}

/** Lança só o valor (edição rápida na lista de produtos). */
function admSalvarValor(passe, linhas, nomeAntes, valor) {
  var u = exigirEquipe_(passe);
  var v = valor === '' || valor === null ? '' : valorDe_(valor);
  if (v === null) throw new Error('Valor inválido.');
  return comTrava_(function () {
    var aba = planilha_().getSheetByName(CONFIG.ABA_PRODUTOS);
    if (!String(aba.getRange(1, COL_VALOR).getValue()).trim()) aba.getRange(1, COL_VALOR).setValue('VALOR');
    var ls = (linhas || []).map(Number).filter(function (n) { return n >= 2; });
    if (!ls.length) throw new Error('Produto não encontrado.');
    // VELOCIDADE: lê a linha do produto UMA vez (nome, fornecedor e valor) em vez de 4 leituras de célula
    var lin = aba.getRange(ls[0], 1, 1, COL_VALOR).getValues()[0];
    if (semAcento_(lin[0]).replace(/\s+/g, ' ').trim() !== semAcento_(nomeAntes).replace(/\s+/g, ' ').trim()) throw new Error('A planilha mudou. Atualize a página e tente de novo.');
    var antes = valorDe_(lin[COL_VALOR - 1]);
    ls.forEach(function (l) { aba.getRange(l, COL_VALOR).setValue(v).setNumberFormat('"R$" #,##0.00'); });
    if (antes !== (v === '' ? null : v)) registrarValores_([{ forn: lin[3], prod: lin[0], antes: antes, depois: v, por: u.nome + ' (' + u.perfil + ')' }]);
    return { ok: true };
  });
}

/** Exclui o produto (todas as linhas dele) da BASE PRODUTOS. Pedidos antigos continuam com o nome gravado. */
function admExcluirProduto(passe, linhas, nomeAntes) {
  exigirAdm_(passe);
  return comTrava_(function () {
    var aba = planilha_().getSheetByName(CONFIG.ABA_PRODUTOS);
    var ls = (linhas || []).map(Number).filter(function (n) { return n >= 2; }).sort(function (a, b) { return b - a; });
    if (!ls.length) throw new Error('Produto não encontrado.');
    var antes = semAcento_(aba.getRange(ls[ls.length - 1], 1).getValue()).replace(/\s+/g, ' ').trim();
    if (antes !== semAcento_(nomeAntes).replace(/\s+/g, ' ').trim()) throw new Error('A planilha mudou. Atualize a página e tente de novo.');
    apagarLinhas_(aba, ls); // apaga em blocos
    return { produtos: lerProdutos_() };
  });
}

// =====================================================================
// HISTÓRICO DE VALORES (toda mudança de preço fica registrada)
// =====================================================================
var ABA_HIST_VALORES = 'HISTÓRICO VALORES';

function registrarValores_(linhas) {
  if (!linhas.length) return;
  var ss = planilha_();
  var aba = ss.getSheetByName(ABA_HIST_VALORES);
  if (!aba) {
    aba = ss.insertSheet(ABA_HIST_VALORES);
    cabecalhoAzul_(aba, ['DATA', 'FORNECEDOR', 'PRODUTO', 'VALOR ANTERIOR', 'VALOR NOVO', 'ALTERADO POR']);
    aba.setColumnWidth(3, 380);
  }
  var inicio = aba.getLastRow() + 1;
  aba.getRange(inicio, 1, linhas.length, 6).setValues(linhas.map(function (l) {
    return [l.data || new Date(), textoSeguro_(l.forn), textoSeguro_(l.prod), l.antes === null || l.antes === undefined ? '' : l.antes,
      l.depois === null || l.depois === undefined || l.depois === '' ? '' : l.depois, textoSeguro_(l.por)];
  }));
  aba.getRange(inicio, 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  aba.getRange(inicio, 4, linhas.length, 2).setNumberFormat('"R$" #,##0.00');
}

// =====================================================================
// LINK PARA O FORNECEDOR PREENCHER OS VALORES (sem senha, uso único)
// ADM ou EDITOR gera → fornecedor abre, digita, salva → o link deixa de funcionar.
// Aba LINKS FORNECEDOR: A TOKEN · B FORNECEDOR · C CRIADO EM · D CRIADO POR · E VÁLIDO ATÉ · F STATUS · G USADO EM · H VALORES ALTERADOS · I CONTATO/OBS · J QUEM PREENCHEU
// =====================================================================
var ABA_LINKS = 'LINKS FORNECEDOR';
var L = { TOKEN: 0, FORN: 1, CRIADO: 2, POR: 3, VALIDO: 4, STATUS: 5, USADO: 6, QTD: 7, OBS: 8, QUEM: 9 };

function abaLinks_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(ABA_LINKS);
  if (!aba) {
    aba = ss.insertSheet(ABA_LINKS);
    cabecalhoAzul_(aba, ['TOKEN', 'FORNECEDOR', 'CRIADO EM', 'CRIADO POR', 'VÁLIDO ATÉ', 'STATUS', 'USADO EM', 'VALORES ALTERADOS', 'CONTATO / OBS', 'QUEM PREENCHEU']);
    aba.setColumnWidth(1, 120);
  }
  return aba;
}

function exigirEquipe_(passe) {
  var u = usuarioDoPasse_(passe);
  if (!u.podeStatus) throw new Error('Somente ADM ou EDITOR pode fazer isto.');
  return u;
}

function urlDoSistema_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function listarLinks_() {
  var aba = abaLinks_(), ultima = aba.getLastRow();
  if (ultima < 2) return [];
  var dados = aba.getRange(2, 1, ultima - 1, 10).getValues(), url = urlDoSistema_(), agora = Date.now();
  var lista = dados.filter(function (r) { return r[L.TOKEN]; }).map(function (r) {
    var st = String(r[L.STATUS] || 'ABERTO').toUpperCase();
    if (st === 'ABERTO' && r[L.VALIDO] instanceof Date && r[L.VALIDO].getTime() < agora) st = 'VENCIDO';
    return {
      token: String(r[L.TOKEN]), fornecedor: String(r[L.FORN]), criado: dataTexto_(r[L.CRIADO]), por: String(r[L.POR]),
      valido: dataTexto_(r[L.VALIDO]), status: st, usado: dataTexto_(r[L.USADO]), qtd: r[L.QTD], obs: String(r[L.OBS] || ''),
      quem: String(r[L.QUEM] || ''), url: url + '?fornecedor=' + r[L.TOKEN], ts: r[L.CRIADO] instanceof Date ? r[L.CRIADO].getTime() : 0
    };
  });
  lista.sort(function (a, b) { return b.ts - a.ts; });
  return lista.slice(0, 60);
}

function listarLinksFornecedor(passe) {
  exigirEquipe_(passe);
  return { links: listarLinks_(), temUrl: !!urlDoSistema_() };
}

function gerarLinkFornecedor(passe, fornecedor, dias, obs) {
  var u = exigirEquipe_(passe);
  var forn = String(fornecedor || '').trim().toUpperCase();
  var qtd = lerProdutos_().filter(function (p) { return p.fornecedor === forn; }).length;
  if (!qtd) throw new Error('Fornecedor sem produtos na BASE PRODUTOS.');
  dias = Math.min(Math.max(Number(dias) || 7, 1), 60);
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var validade = new Date(Date.now() + dias * 86400000);
  comTrava_(function () {
    var aba = abaLinks_();
    aba.appendRow([token, forn, new Date(), textoSeguro_(u.nome), validade, 'ABERTO', '', '', textoSeguro_(String(obs || '').substring(0, 200)), '']);
    aba.getRange(aba.getLastRow(), 3, 1, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(aba.getLastRow(), 5, 1, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  });
  if (!urlDoSistema_()) throw new Error('Link criado, mas o endereço do site não foi encontrado: publique o projeto como app da Web (Implantar).');
  return { url: urlDoSistema_() + '?fornecedor=' + token, links: listarLinks_() };
}

function cancelarLinkFornecedor(passe, token) {
  exigirEquipe_(passe);
  comTrava_(function () {
    var achado = acharLink_(token);
    if (!achado) throw new Error('Link não encontrado.');
    achado.aba.getRange(achado.linha, L.STATUS + 1).setValue('CANCELADO');
  });
  return { links: listarLinks_() };
}

function acharLink_(token) {
  token = String(token || '').replace(/[^A-Za-z0-9]/g, '');
  if (token.length < 40) return null;
  var aba = abaLinks_(), ultima = aba.getLastRow();
  if (ultima < 2) return null;
  var dados = aba.getRange(2, 1, ultima - 1, 10).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (String(dados[i][L.TOKEN]) === token) return { aba: aba, linha: i + 2, r: dados[i] };
  }
  return null;
}

/** Confere se o link ainda pode ser usado; devolve o registro ou lança o motivo. */
function linkValido_(token) {
  var achado = acharLink_(token);
  if (!achado) throw new Error('Link inválido. Peça um novo link ao Grupo Meu Prata.');
  var st = String(achado.r[L.STATUS] || 'ABERTO').toUpperCase();
  if (st === 'USADO') throw new Error('Este link já foi utilizado em ' + dataTexto_(achado.r[L.USADO]) + '. Os valores foram recebidos. Para alterar, peça um novo link.');
  if (st === 'CANCELADO') throw new Error('Este link foi cancelado. Peça um novo link ao Grupo Meu Prata.');
  if (achado.r[L.VALIDO] instanceof Date && achado.r[L.VALIDO].getTime() < Date.now()) throw new Error('Este link venceu em ' + dataTexto_(achado.r[L.VALIDO]) + '. Peça um novo link.');
  return achado;
}

/** Chamada pela página do fornecedor (sem login): lista os produtos dele. */
function linkFornecedorAbrir(token) {
  var achado = linkValido_(token);
  var forn = String(achado.r[L.FORN]).toUpperCase();
  var produtos = lerProdutos_().filter(function (p) { return p.fornecedor === forn; }).map(function (p) {
    return { id: p.id, produto: p.produto, unidade: p.unidade, tipo: p.tipo, valor: p.valor };
  });
  return { fornecedor: forn, validoAte: dataTexto_(achado.r[L.VALIDO]), produtos: produtos };
}

/**
 * O fornecedor salva a cotação (valores = { id: número }) e o link é encerrado.
 * Os valores NÃO passam a valer na hora: ficam PENDENTES na aba COTAÇÕES até ADM/EDITOR validar.
 */
function linkFornecedorSalvar(token, valores, quem) {
  return comTrava_(function () {
    var achado = linkValido_(token);
    var forn = String(achado.r[L.FORN]).toUpperCase();
    var agora = new Date(), linhas = [];
    lerProdutos_().forEach(function (p) {
      if (p.fornecedor !== forn || !valores || !valores.hasOwnProperty(p.id)) return;
      var v = valorDe_(valores[p.id]);
      if (v === null || v > 999999) return;
      v = Math.round(v * 100) / 100;
      var c = [];
      c[C.TOKEN] = String(achado.r[L.TOKEN]); c[C.DATA] = agora; c[C.FORN] = forn; c[C.QUEM] = textoSeguro_(String(quem || '').substring(0, 80));
      c[C.ID] = p.id; c[C.PROD] = textoSeguro_(p.produto); c[C.UN] = textoSeguro_(p.unidade);
      c[C.ATUAL] = p.valor === null ? '' : p.valor; c[C.COTADO] = v; c[C.STATUS] = 'PENDENTE'; c[C.VALPOR] = ''; c[C.VALEM] = '';
      linhas.push(c);
    });
    if (!linhas.length) throw new Error('Nenhum valor preenchido. Digite pelo menos um valor antes de salvar.');
    var aba = abaCotacoes_(), inicio = aba.getLastRow() + 1;
    aba.getRange(inicio, 1, linhas.length, CAB_COT.length).setValues(linhas);
    aba.getRange(inicio, C.DATA + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, C.ATUAL + 1, linhas.length, 2).setNumberFormat('"R$" #,##0.00');
    var la = achado.aba;
    la.getRange(achado.linha, L.STATUS + 1).setValue('USADO');
    la.getRange(achado.linha, L.USADO + 1).setValue(agora).setNumberFormat('dd/MM/yyyy HH:mm');
    la.getRange(achado.linha, L.QTD + 1).setValue(linhas.length);
    la.getRange(achado.linha, L.QUEM + 1).setValue(textoSeguro_(String(quem || '').substring(0, 80)));
    return { recebidos: linhas.length, fornecedor: forn };
  });
}

// =====================================================================
// COTAÇÕES DOS FORNECEDORES (validadas por ADM ou EDITOR)
// Aba COTAÇÕES: uma linha por produto cotado. Ao APROVAR, o valor cotado passa a valer na BASE PRODUTOS
// (a última cotação aprovada é sempre a que vale) e vai para o HISTÓRICO VALORES.
// =====================================================================
var ABA_COT = 'COTAÇÕES';
var CAB_COT = ['TOKEN DO LINK', 'RECEBIDA EM', 'FORNECEDOR', 'PREENCHIDA POR', 'ID PRODUTO', 'PRODUTO', 'UNIDADE',
  'VALOR NA ÉPOCA', 'VALOR COTADO', 'STATUS', 'VALIDADO POR', 'VALIDADO EM'];
var C = { TOKEN: 0, DATA: 1, FORN: 2, QUEM: 3, ID: 4, PROD: 5, UN: 6, ATUAL: 7, COTADO: 8, STATUS: 9, VALPOR: 10, VALEM: 11 };

function abaCotacoes_() {
  var ss = planilha_();
  var aba = ss.getSheetByName(ABA_COT);
  if (!aba) {
    aba = ss.insertSheet(ABA_COT);
    cabecalhoAzul_(aba, CAB_COT);
    aba.setColumnWidth(C.PROD + 1, 360);
  }
  return aba;
}

/** Cotações recebidas (as mais recentes primeiro), com o valor que vale hoje para comparar. */
function listarCotacoes(passe) {
  exigirEquipe_(passe);
  var aba = abaCotacoes_(), ultima = aba.getLastRow();
  var atuais = {};
  lerProdutos_().forEach(function (p) { atuais[p.id] = p.valor; });
  var mapa = {}, lista = [];
  if (ultima >= 2) {
    aba.getRange(2, 1, ultima - 1, CAB_COT.length).getValues().forEach(function (r) {
      if (!r[C.TOKEN]) return;
      var k = String(r[C.TOKEN]);
      var cot = mapa[k];
      if (!cot) {
        cot = mapa[k] = { token: k, fornecedor: String(r[C.FORN]), data: dataTexto_(r[C.DATA]), ts: r[C.DATA] instanceof Date ? r[C.DATA].getTime() : 0,
          quem: String(r[C.QUEM] || ''), status: '', validadoPor: String(r[C.VALPOR] || ''), validadoEm: dataTexto_(r[C.VALEM]), itens: [] };
        lista.push(cot);
      }
      var st = String(r[C.STATUS] || 'PENDENTE').toUpperCase();
      cot.itens.push({ id: String(r[C.ID]), produto: String(r[C.PROD]), unidade: String(r[C.UN]), epoca: valorDe_(r[C.ATUAL]),
        cotado: valorDe_(r[C.COTADO]), atual: atuais.hasOwnProperty(String(r[C.ID])) ? atuais[String(r[C.ID])] : null, status: st });
    });
  }
  lista.forEach(function (c) {
    var sts = {};
    c.itens.forEach(function (i) { sts[i.status] = true; });
    c.status = sts.PENDENTE ? 'PENDENTE' : sts.APROVADO ? 'APROVADA' : 'RECUSADA';
  });
  lista.sort(function (a, b) { return (a.status === 'PENDENTE' ? 0 : 1) - (b.status === 'PENDENTE' ? 0 : 1) || b.ts - a.ts; });
  return { cotacoes: lista.slice(0, 40), pendentes: lista.filter(function (c) { return c.status === 'PENDENTE'; }).length };
}

/**
 * ADM/EDITOR valida a cotação.
 * idsAprovados = itens marcados (os demais ficam RECUSADO). aprovar=false recusa a cotação inteira.
 */
function validarCotacao(passe, token, aprovar, idsAprovados) {
  var u = exigirEquipe_(passe);
  comTrava_(function () {
    var aba = abaCotacoes_(), ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Cotação não encontrada.');
    var dados = aba.getRange(2, 1, ultima - 1, CAB_COT.length).getValues();
    var ok = {};
    (idsAprovados || []).forEach(function (id) { ok[String(id)] = true; });
    var agora = new Date(), aplicar = {}, achou = false;
    dados.forEach(function (r, i) {
      if (String(r[C.TOKEN]) !== String(token)) return;
      achou = true;
      if (String(r[C.STATUS] || 'PENDENTE').toUpperCase() !== 'PENDENTE') return;
      var aprova = !!aprovar && ok[String(r[C.ID])];
      r[C.STATUS] = aprova ? 'APROVADO' : 'RECUSADO'; r[C.VALPOR] = textoSeguro_(u.nome); r[C.VALEM] = agora;
      if (aprova) aplicar[String(r[C.ID])] = { v: valorDe_(r[C.COTADO]), forn: String(r[C.FORN]), quem: String(r[C.QUEM] || '') };
    });
    if (!achou) throw new Error('Cotação não encontrada.');
    aba.getRange(2, 1, dados.length, CAB_COT.length).setValues(dados);
    aba.getRange(2, C.VALEM + 1, dados.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');

    var ids = Object.keys(aplicar);
    if (ids.length) {
      var base = planilha_().getSheetByName(CONFIG.ABA_PRODUTOS);
      if (!String(base.getRange(1, COL_VALOR).getValue()).trim()) base.getRange(1, COL_VALOR).setValue('VALOR');
      var total = base.getLastRow(), col = base.getRange(1, COL_VALOR, total, 1).getValues(), hist = [];
      lerProdutos_().forEach(function (p) {
        var a = aplicar[p.id];
        if (!a || a.v === null) return;
        if (p.valor !== null && Math.abs(p.valor - a.v) < 0.005) return; // mesmo valor: nada muda, nada vai pro histórico
        p.linhas.forEach(function (l) { col[l - 1][0] = a.v; });
        hist.push({ forn: p.fornecedor, prod: p.produto, antes: p.valor, depois: a.v,
          por: 'Cotação ' + p.fornecedor + (a.quem ? ' (' + a.quem + ')' : '') + ' aprovada por ' + u.nome });
      });
      if (hist.length) {
        base.getRange(2, COL_VALOR, total - 1, 1).setValues(col.slice(1)).setNumberFormat('"R$" #,##0.00');
        registrarValores_(hist);
      }
    }
  });
  var r = listarCotacoes(passe);
  r.produtos = lerProdutos_();
  return r;
}

/** Histórico de preços (aba HISTÓRICO VALORES), mais recentes primeiro. */
function historicoPrecos(passe, fornecedor) {
  exigirEquipe_(passe);
  var aba = planilha_().getSheetByName(ABA_HIST_VALORES);
  if (!aba || aba.getLastRow() < 2) return { linhas: [] };
  var forn = String(fornecedor || '').toUpperCase();
  var linhas = aba.getRange(2, 1, aba.getLastRow() - 1, 6).getValues()
    .filter(function (r) { return r[2] && (!forn || String(r[1]).toUpperCase() === forn); })
    .map(function (r) { return { ts: r[0] instanceof Date ? r[0].getTime() : 0, data: dataTexto_(r[0]), forn: String(r[1]), prod: String(r[2]), antes: valorDe_(r[3]), depois: valorDe_(r[4]), por: String(r[5]) }; });
  linhas.sort(function (a, b) { return b.ts - a.ts; });
  return { linhas: linhas.slice(0, 1500) };
}

// =====================================================================
// ACOMPANHAMENTO DE ESTOQUE DAS LOJAS (ADM, EDITOR e LEITOR)
// Usa o estoque informado em cada pedido. Para cada loja × produto devolve:
//   e = último estoque informado · ts = data dessa contagem
//   c = consumo médio entre um pedido e o seguinte (estoque anterior + pedido anterior − estoque atual)
//   dias = intervalo médio (em dias) entre os pedidos daquela loja para aquele fornecedor
//   uq / uts = última quantidade pedida e quando · n = nº de pedidos com o item
// A tela calcula a cobertura (quantos dias o estoque dura) e a situação (Baixo / Atenção / OK).
// =====================================================================
function estoqueLojas(passe, lojaAtiva) { return comMemo_(function () { return estoqueLojasMemo_(passe, lojaAtiva); }); }
function estoqueLojasMemo_(passe, lojaAtiva) {
  var u = usuarioDoPasse_(passe);
  // loja vê só o próprio estoque (ou o da loja extra ligada ao login dela)
  var soLoja = u.ehLoja ? normalizarUsuario_(contextoLoja_(u, lojaAtiva).id) : null;
  var aba = abaPedidos_(), ultima = aba.getLastRow();
  var produtos = {};
  lerProdutos_().forEach(function (p) { produtos[p.id] = p; });
  var res = { linhas: [], lojas: [], nomes: nomesParaTela_(), hoje: Date.now() };
  if (ultima < 2) return res;
  var dados = valoresPedidos_(ultima);

  // loja → fornecedor → pedido (nº) → itens
  var arv = {}, lojasVistas = {};
  dados.forEach(function (r) {
    if (r[P.NUM] === '' || !r[P.ID] || !(r[P.DATA] instanceof Date)) return;
    if (String(r[P.STATUS]).trim().toUpperCase() === 'CANCELADO') return;
    var loja = String(r[P.LOJA]).trim(), k = normalizarUsuario_(loja), forn = String(r[P.FORN]).trim().toUpperCase();
    if (soLoja && k !== soLoja) return;
    lojasVistas[k] = loja;
    var porForn = (arv[k] = arv[k] || {});
    var peds = (porForn[forn] = porForn[forn] || {});
    var num = String(r[P.NUM]);
    var ped = peds[num] = peds[num] || { ts: r[P.DATA].getTime(), n: Number(num) || 0, recTs: 0, itens: {} };
    if (r[P.REC] instanceof Date) ped.recTs = r[P.REC].getTime();
    var it = itemConta_(r);
    it.prod = String(r[P.PROD]); it.un = String(r[P.UN]);
    ped.itens[String(r[P.ID])] = it;
  });

  var media = function (l) { return l.length ? Math.round(l.reduce(function (s, x) { return s + x; }, 0) / l.length * 100) / 100 : null; };
  Object.keys(arv).forEach(function (k) {
    var loja = lojasVistas[k];
    Object.keys(arv[k]).forEach(function (forn) {
      var peds = juntarMesmoDia_(Object.keys(arv[k][forn]).map(function (n) { return arv[k][forn][n]; }).sort(function (a, b) { return a.ts - b.ts || a.n - b.n; })); // mesmo dia = 1 pedido (complemento)
      // intervalo médio entre pedidos (dias), usando os últimos 12
      var janela = peds.slice(-SUGESTAO_JANELA), intervalos = [];
      for (var i = 1; i < janela.length; i++) intervalos.push((janela[i].ts - janela[i - 1].ts) / 86400000);
      var dias = media(intervalos.filter(function (d) { return d > 0; }));
      var ids = {};
      peds.forEach(function (p) { Object.keys(p.itens).forEach(function (id) { ids[id] = true; }); });
      Object.keys(ids).forEach(function (id) {
        var e = null, ts = 0, uq = 0, uts = 0, n = 0, nome = '', un = '', consumos = [];
        peds.forEach(function (p) {
          var it = p.itens[id];
          if (!it) return;
          nome = it.prod; un = it.un;
          if (it.e !== null) { e = it.e; ts = p.ts; }
          if (it.q > 0) { uq = it.q; uts = p.ts; n++; }
        });
        consumos = consumosDoItem_(peds, janela, id);
        if (e === null && !n) return;
        var p = produtos[id];
        // estoque atual = última contagem (inventário) + o que chegou depois dela (recebimento confirmado)
        var rec = e === null ? 0 : recebidoDepois_(peds, id, ts);
        res.linhas.push({ loja: loja, forn: forn, id: id, produto: p ? p.produto : nome, unidade: p ? p.unidade : un, tipo: p ? p.tipo : '',
          e: e === null ? null : Math.round((e + rec) * 1000) / 1000, eCont: e, rec: rec, ts: ts, c: media(consumos), dias: dias, uq: uq, uts: uts, n: n });
      });
    });
  });
  res.lojas = Object.keys(lojasVistas).map(function (k) { return lojasVistas[k]; });
  return res;
}

// =====================================================================
// PEDIDO AO FORNECEDOR: PDF + E-MAIL (ADM e EDITOR)
// O PDF é montado aqui no servidor a partir da aba PEDIDOS (produtos × lojas), nunca com texto vindo do navegador.
// Ao enviar (ou marcar como enviado), os pedidos passam para "PEDIDO AO FORNECEDOR" com a data do envio.
// =====================================================================
var ABA_ENVIOS = 'ENVIOS FORNECEDOR';

function pedidosDoEnvio_(forn, numeros) {
  forn = String(forn || '').trim().toUpperCase();
  var quer = {};
  (numeros || []).forEach(function (n) { quer[String(n)] = true; });
  var peds = lerPedidos_(null).filter(function (p) { return p.fornecedor === forn && quer[p.numero] && p.status !== 'CANCELADO'; });
  if (!peds.length) throw new Error('Nenhum pedido da ' + forn + ' para enviar.');
  return peds;
}

function escHtml_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function fmtNum_(n) { return n === '' || n === null || n === undefined ? '' : String(Math.round(Number(n) * 1000) / 1000).replace('.', ','); }

/**
 * Logo do PDF (o conversor de PDF do Google não busca imagens da internet: a logo vai embutida em base64).
 * Fica guardada por 6 h para não baixar a cada PDF.
 */
var _logoPdf = null;
function logoPdf_() {
  var url = paramTxt_('LOGO_PDF_URL').trim();
  if (!url) return '';
  // memória da execução → cache do Google (em partes; se o cache falhar, só baixa de novo) → internet
  if (_logoPdf && _logoPdf.url === url) return _logoPdf.dado;
  var cache = CacheService.getScriptCache(), chave = 'logoPdf2:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url)).replace(/=/g, '');
  try {
    var n = Number(cache.get(chave + ':n'));
    if (n) {
      var ks = []; for (var i = 0; i < n; i++) ks.push(chave + ':' + i);
      var m = cache.getAll(ks), s = '';
      for (var j = 0; j < n && s !== null; j++) s = m[ks[j]] ? s + m[ks[j]] : null;
      if (s) { _logoPdf = { url: url, dado: s }; return s; }
    }
  } catch (e) {}
  try {
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() !== 200) return '';
    var blob = r.getBlob(), tipo = blob.getContentType() || 'image/png';
    if (!/^image\//.test(tipo)) return '';
    var dado = 'data:' + tipo + ';base64,' + Utilities.base64Encode(blob.getBytes());
    _logoPdf = { url: url, dado: dado };
    try {
      var partes = Math.ceil(dado.length / 90000), mp = {};
      for (var k = 0; k < partes; k++) mp[chave + ':' + k] = dado.substr(k * 90000, 90000);
      mp[chave + ':n'] = String(partes);
      cache.putAll(mp, 21600);
    } catch (e) {}
    return dado;
  } catch (e) { return ''; }
}

/**
 * HTML do pedido ao fornecedor (vira PDF), com logo e dados do Grupo Meu Prata.
 * FORMATO (14/11): UMA tabela — produtos nas linhas, TODAS as lojas nas colunas (pelo Nº da loja) e o TOTAL.
 * Letra grande em 2 folhas: o sistema calcula a MAIOR letra que cabe em 2 folhas A4 deitadas.
 * Se não couber em 2 folhas com letra legível (mínimo 10), mantém a letra legível e usa mais folhas.
 * No fim: legenda "Nº = nome da loja", observações das lojas e pedido de confirmação.
 */
function htmlPedidoFornecedor_(forn, peds, entregaTxt) {
  var nomes = nomesParaTela_(), apelidos = apelidosLoja_(), numsProd = {};
  lerProdutos_().forEach(function (p) { numsProd[p.id] = p.num; });
  var cfgForn = lerFornecedoresCfg_().mapa[String(forn).toUpperCase()] || {};
  var tz = Session.getScriptTimeZone(), agora = new Date();
  var emp = {
    nome: paramTxt_('EMPRESA_NOME') || 'Grupo Meu Prata', cnpj: paramTxt_('EMPRESA_CNPJ'), end: paramTxt_('EMPRESA_ENDERECO'),
    tel: paramTxt_('EMPRESA_TELEFONE'), email: paramTxt_('EMAIL_REMETENTE') || 'suprimentos@grupomeuprata.com.br'
  };

  // lojas (em ordem numérica) e produtos (por TIPO e Nº). Pedidos da mesma loja (ex.: complemento no mesmo dia) somam.
  var lojas = [], vistas = {}, pedsLoja = {};
  peds.forEach(function (p) {
    if (!vistas[p.loja]) { vistas[p.loja] = true; lojas.push(p.loja); }
    (pedsLoja[p.loja] = pedsLoja[p.loja] || []).push(p);
  });
  var nomeLoja = function (l) { return nomes[normalizarUsuario_(l)] || nomeExibicao_(l, nomes); };
  var apLoja = function (l) { return apelidos[normalizarUsuario_(l)] || ''; };
  // rótulo curto da coluna: o número da loja ("Loja 12" → 12); sem número → 3 primeiras letras
  var rotLoja = function (l) { var m = String(nomeLoja(l)).match(/(\d+)/); return m ? m[1] : String(nomeLoja(l)).substring(0, 3).toUpperCase(); };
  lojas.sort(function (a, b) { return nomeLoja(a).localeCompare(nomeLoja(b), 'pt-BR', { numeric: true }); });
  var prods = {};
  peds.forEach(function (p) {
    p.itens.forEach(function (i) {
      var q = numeroOuNulo_(i.qtd) || 0; if (q <= 0) return;
      var k = i.id || i.produto;
      var x = prods[k] || (prods[k] = { num: numsProd[i.id] || '', produto: i.produto, unidade: i.unidade, tipo: i.tipo || '', q: {}, total: 0, vt: 0, temValor: false });
      x.q[p.loja] = (x.q[p.loja] || 0) + q; x.total += q;
      if (i.vu !== null && i.vu !== undefined) { x.temValor = true; x.vt += i.vt !== null && i.vt !== undefined ? i.vt : i.vu * q; }
    });
  });
  var linhas = Object.keys(prods).map(function (k) { return prods[k]; })
    .sort(function (a, b) { return a.tipo.localeCompare(b.tipo) || (Number(a.num) || 9999) - (Number(b.num) || 9999); });
  var comValor = linhas.some(function (x) { return x.temValor; });
  var totalGeral = linhas.reduce(function (s, x) { return s + x.vt; }, 0);
  var brl = function (v) { return 'R$ ' + (Math.round(v * 100) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  var numeros = peds.map(function (p) { return Number(p.numero) || 0; }).sort(function (a, b) { return a - b; });

  // ---------- medidas da folha A4 deitada (px) ----------
  var LARG = 1040, ALT_LINHAS = 620, ALT_FIM = 85; // área das linhas por folha · espaço da legenda na última
  var W_NUM = 34, W_UN = 52, W_TOT = 46;
  // muitas lojas: divide as colunas em blocos (cada bloco repete os produtos) — até 34 lojas por bloco
  var MAX_LOJAS = 34, blocos = [];
  for (var bi = 0; bi < lojas.length; bi += MAX_LOJAS) blocos.push(lojas.slice(bi, bi + MAX_LOJAS));
  var maiorBloco = blocos.reduce(function (m, b) { return Math.max(m, b.length); }, 1);
  var W_LOJA = Math.max(19, Math.min(40, Math.floor((LARG - W_NUM - W_UN - W_TOT - 300) / maiorBloco)));
  var W_PROD = LARG - W_NUM - W_UN - W_TOT - W_LOJA * maiorBloco;

  // linhas a imprimir (grupo + produto), por bloco de lojas
  var itensDoBloco = function (bloco) {
    var out = [], g = null;
    linhas.forEach(function (x) {
      if (blocos.length > 1 && !bloco.some(function (l) { return x.q[l]; })) return;
      if (x.tipo !== g) { g = x.tipo; if (g) out.push({ grupo: g }); }
      out.push({ x: x });
    });
    return out;
  };
  // altura estimada de cada linha para uma letra f (nome comprido quebra em 2+ linhas)
  var altura = function (it, f) {
    if (it.grupo) return (f - 1.5) * 1.22 + 6;
    var porLinha = Math.max(8, Math.floor((W_PROD - 12) / (f * 0.6)));
    return Math.ceil(String(it.x.produto).length / porLinha) * f * 1.22 + 6;
  };
  // reparte as linhas em folhas para a letra f; devolve as folhas (cada uma = { bloco, itens })
  var repartir = function (f) {
    var folhas = [];
    blocos.forEach(function (bloco) {
      var atual = { bloco: bloco, itens: [] }, usado = 0;
      itensDoBloco(bloco).forEach(function (it) {
        var h = altura(it, f);
        if (usado + h > ALT_LINHAS && atual.itens.length) {
          // título de grupo nunca fica sozinho no fim da folha: desce junto com o 1º produto dele
          var orfao = atual.itens[atual.itens.length - 1].grupo ? atual.itens.pop() : null;
          folhas.push(atual); atual = { bloco: bloco, itens: [] }; usado = 0;
          if (orfao) { atual.itens.push(orfao); usado += altura(orfao, f); }
        }
        atual.itens.push(it); usado += h;
      });
      atual.usado = usado;
      folhas.push(atual);
    });
    var ultima = folhas[folhas.length - 1];
    ultima.cabeFim = ultima.usado + ALT_FIM <= ALT_LINHAS; // legenda cabe na última folha?
    return folhas;
  };
  // a MAIOR letra (14 → 10) que deixa tudo em 2 folhas; se nenhuma couber, letra 10 e quantas folhas precisar
  var META_FOLHAS = 2, fonte = 10, folhas = null;
  for (var f = 14; f >= 10; f -= 0.5) {
    var tent = repartir(f);
    if (tent.length + (tent[tent.length - 1].cabeFim ? 0 : 1) <= Math.max(META_FOLHAS, blocos.length)) { fonte = f; folhas = tent; break; }
  }
  if (!folhas) folhas = repartir(fonte);
  var totalFolhas = folhas.length + (folhas[folhas.length - 1].cabeFim ? 0 : 1);

  // ---------- estilos (o conversor do Google entende bem tabelas e estilos simples) ----------
  var NAVY = '#0B2545', OURO = '#C9A227', CINZA = '#5B6B82';
  var fQ = Math.min(fonte + 1.5, W_LOJA * 0.62 + 2); // quantidades: um pouco maiores que o texto, sem estourar a coluna
  var th = 'background:' + NAVY + ';color:#fff;padding:5px 2px;font-size:' + Math.max(9.5, fonte - 2) + 'px;border:1px solid ' + NAVY + ';text-align:center;font-weight:bold;';
  var td = 'border:1px solid #C3CAD5;padding:2px 5px;font-size:' + fonte + 'px;';
  var tdG = td + 'background:#E6EAF0;font-weight:bold;color:' + NAVY + ';font-size:' + (fonte - 1.5) + 'px;letter-spacing:.3px;';
  var logo = logoPdf_();

  var info = [['Fornecedor', forn + (cfgForn.contato ? ' — ' + cfgForn.contato : '')], ['Emissão', Utilities.formatDate(agora, tz, 'dd/MM/yyyy')],
    ['Entrega até', entregaTxt || 'a combinar'], ['Lojas', String(lojas.length)], ['Produtos', String(linhas.length)]];
  if (comValor) info.push(['Valor total', brl(totalGeral)]);
  var cabecalho = function (n) {
    return '<table style="width:100%;border-collapse:collapse;margin-bottom:4px"><tr>'
      + '<td style="width:24%;vertical-align:middle;padding:0">' + (logo ? '<img src="' + logo + '" style="height:38px">' : '<div style="font-size:18px;font-weight:bold;color:' + NAVY + '">' + escHtml_(emp.nome) + '</div>') + '</td>'
      + '<td style="width:44%;text-align:center;vertical-align:middle;padding:0">'
      + '<div style="font-size:9px;letter-spacing:2px;color:' + CINZA + ';font-weight:bold">PEDIDO DE COMPRA · SUPRIMENTOS</div>'
      + '<div style="font-size:19px;font-weight:bold;color:' + NAVY + ';margin-top:1px">' + escHtml_(forn) + '</div></td>'
      + '<td style="width:32%;text-align:right;vertical-align:middle;padding:0;font-size:8.5px;line-height:1.4;color:#333">'
      + '<b style="font-size:10.5px;color:' + NAVY + '">' + escHtml_(emp.nome) + '</b>'
      + (emp.cnpj ? '<br>CNPJ ' + escHtml_(emp.cnpj) : '') + (emp.end ? '<br>' + escHtml_(emp.end) : '')
      + '<br>' + escHtml_(emp.email) + (emp.tel ? ' · ' + escHtml_(emp.tel) : '') + '</td></tr></table>'
      + '<div style="height:3px;background:' + NAVY + ';margin-bottom:1px"></div><div style="height:2px;background:' + OURO + ';margin-bottom:5px"></div>'
      + '<table style="width:100%;border-collapse:collapse;margin-bottom:6px"><tr>' + info.map(function (x) {
        return '<td style="border:1px solid #C3CAD5;background:#F3F5F9;padding:3px 7px"><span style="font-size:7.5px;color:' + CINZA + ';font-weight:bold;letter-spacing:.5px">' + escHtml_(x[0].toUpperCase()) + '</span> '
          + '<span style="font-size:11px;font-weight:bold;color:' + NAVY + '">' + escHtml_(x[1]) + '</span></td>';
      }).join('') + '<td style="border:1px solid #C3CAD5;background:#F3F5F9;padding:3px 7px;text-align:center;font-size:9px;color:' + CINZA + ';white-space:nowrap">Folha <b>' + n + '</b> de ' + totalFolhas + '</td></tr></table>';
  };
  var rodape = '<div style="margin-top:6px;font-size:8px;color:' + CINZA + '">' + escHtml_(emp.nome) + ' · Dúvidas: <b>' + escHtml_(emp.email) + '</b>' + (emp.tel ? ' · ' + escHtml_(emp.tel) : '')
    + ' · Pedido(s) Nº ' + (numeros.length > 8 ? numeros[0] + ' a ' + numeros[numeros.length - 1] : numeros.join(', ')) + ' · Emitido em ' + Utilities.formatDate(agora, tz, 'dd/MM/yyyy HH:mm') + ' pelo Portal de Suprimentos</div>';

  // legenda das lojas + observações + confirmação (vai no fim)
  var legenda = '<div style="margin-top:8px;border:1px solid #C3CAD5;padding:5px 7px;font-size:' + Math.max(9, fonte - 3) + 'px;line-height:1.55">'
    + '<b style="color:' + NAVY + '">LOJAS (número da coluna = loja):</b> '
    + lojas.map(function (l) { return '<b>' + escHtml_(rotLoja(l)) + '</b> ' + escHtml_(apLoja(l) || nomeLoja(l)); }).join(' &nbsp;·&nbsp; ') + '</div>';
  var obsList = peds.filter(function (p) { return String(p.obs || '').trim() && String(p.obs).indexOf('IMPORTADO DA PLANILHA') !== 0; });
  if (obsList.length) legenda += '<div style="margin-top:5px;font-size:9px;line-height:1.45"><b style="color:' + NAVY + '">OBSERVAÇÕES DAS LOJAS:</b> '
    + obsList.map(function (p) { return '<b>' + escHtml_(nomeLoja(p.loja)) + ':</b> ' + escHtml_(p.obs); }).join(' &nbsp;|&nbsp; ') + '</div>';
  legenda += '<div style="font-size:9px;color:#333;margin-top:5px;padding:4px 7px;background:#FFF8E1;border:1px solid #F0D98A">Por favor, confirme o recebimento deste pedido e o prazo de entrega respondendo para <b>' + escHtml_(emp.email) + '</b>.</div>';

  var h = '<html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:8mm 9mm 7mm 9mm} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0} tr{page-break-inside:avoid}</style></head><body>';
  folhas.forEach(function (fl, n) {
    var bloco = fl.bloco, ultima = n === folhas.length - 1;
    if (n) h += '<div style="page-break-before:always"></div>';
    h += cabecalho(n + 1);
    h += '<table style="width:100%;border-collapse:collapse;table-layout:fixed"><thead><tr><th style="' + th + 'width:' + W_NUM + 'px">Nº</th><th style="' + th + 'text-align:left;padding-left:6px;width:' + W_PROD + 'px">PRODUTO</th><th style="' + th + 'width:' + W_UN + 'px">UN.</th>';
    bloco.forEach(function (l) { h += '<th style="' + th + 'width:' + W_LOJA + 'px;font-size:' + Math.min(fonte, W_LOJA * 0.55) + 'px">' + escHtml_(rotLoja(l)) + '</th>'; });
    h += '<th style="' + th + 'background:' + CINZA + ';border-color:' + CINZA + ';width:' + W_TOT + 'px">TOTAL</th></tr></thead><tbody>';
    var z = 0;
    fl.itens.forEach(function (it) {
      if (it.grupo) { h += '<tr><td colspan="' + (bloco.length + 4) + '" style="' + tdG + '">' + escHtml_(it.grupo) + '</td></tr>'; return; }
      var x = it.x, bg = (z++ % 2) ? 'background:#F3F6FA;' : '', tot = 0;
      h += '<tr><td style="' + td + bg + 'text-align:center;font-weight:bold;color:' + NAVY + ';font-size:' + (fonte + 0.5) + 'px;padding:3px 2px">' + escHtml_(x.num) + '</td>'
        + '<td style="' + td + bg + '">' + escHtml_(x.produto) + '</td>'
        + '<td style="' + td + bg + 'text-align:center;font-size:' + Math.max(8.5, fonte - 2) + 'px;padding:3px 2px">' + escHtml_(x.unidade) + '</td>';
      bloco.forEach(function (l) {
        var q = x.q[l] || 0; tot += q;
        h += '<td style="' + td + bg + 'text-align:center;font-weight:bold;font-size:' + fQ + 'px;padding:3px 0">' + (q ? fmtNum_(q) : '') + '</td>';
      });
      h += '<td style="' + td + 'text-align:center;font-weight:bold;background:#D9E1EC;font-size:' + (fonte + 1.5) + 'px;padding:3px 2px">' + fmtNum_(blocos.length > 1 ? tot : x.total) + '</td></tr>';
    });
    h += '</tbody></table>';
    if (ultima && fl.cabeFim) h += legenda;
    h += rodape;
  });
  if (!folhas[folhas.length - 1].cabeFim) h += '<div style="page-break-before:always"></div>' + cabecalho(totalFolhas) + legenda + rodape;
  h += '</body></html>';
  return { html: h, lojas: lojas.length, folhas: totalFolhas, fonte: fonte };
}

function pdfFornecedor_(forn, peds, entregaTxt) {
  var r = htmlPedidoFornecedor_(forn, peds, entregaTxt);
  var nome = 'Pedido ' + String(forn).toUpperCase() + ' ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy') + ' - Grupo Meu Prata.pdf';
  var blob = Utilities.newBlob(r.html, 'text/html', 'pedido.html').getAs('application/pdf').setName(nome);
  return { blob: blob, nome: nome, lojas: r.lojas };
}

// ---------------------------------------------------------------------
// REMETENTE: o pedido ao fornecedor sai pelo e-mail de Suprimentos (parâmetro EMAIL_REMETENTE).
// O Apps Script envia pela conta que PUBLICOU o sistema. Dá certo de dois jeitos:
//   1) o sistema é publicado pela própria conta suprimentos@ (envio direto); ou
//   2) a conta que publicou tem suprimentos@ em Gmail › Configurações › Contas › "Enviar e-mail como" (envio "como").
// Para conferir: no editor do Apps Script, escolha a função conferirRemetente e clique em Executar (veja o Registro).
// ---------------------------------------------------------------------
function remetenteEmail_() { return (paramTxt_('EMAIL_REMETENTE') || 'suprimentos@grupomeuprata.com.br').trim().toLowerCase(); }

function contaDoSistema_() { try { return String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { return ''; } }

/** 'proprio' (a conta do sistema é o remetente) ou 'alias' (envia "como"); senão explica o que fazer. */
function modoEnvio_(de) {
  var conta = contaDoSistema_();
  if (conta && conta === de) return 'proprio';
  var aliases = [];
  try { aliases = GmailApp.getAliases().map(function (a) { return String(a).toLowerCase(); }); }
  catch (e) { throw new Error('O e-mail não foi enviado: falta autorizar o Gmail. No editor do Apps Script, execute a função "conferirRemetente" e aceite a permissão. Enquanto isso, use "Baixar PDF + abrir Gmail".'); }
  if (aliases.indexOf(de) !== -1) return 'alias';
  throw new Error('O e-mail não foi enviado: o sistema está publicado pela conta ' + (conta || '(desconhecida)') + ', que ainda não pode enviar como ' + de
    + '. Adicione ' + de + ' no Gmail dessa conta em Configurações › Contas e importação › "Enviar e-mail como" (ou publique o sistema pela conta ' + de
    + '). Enquanto isso, use "Baixar PDF + abrir Gmail" entrando no Gmail de ' + de + '.');
}

/** Rode no editor: autoriza o Gmail e mostra se o envio por suprimentos@ já funciona. */
function conferirRemetente() {
  var de = remetenteEmail_(), conta = contaDoSistema_();
  Logger.log('Conta que publica o sistema: ' + (conta || '(desconhecida)'));
  Logger.log('Remetente desejado (parâmetro EMAIL_REMETENTE): ' + de);
  Logger.log('"Enviar e-mail como" desta conta: ' + (GmailApp.getAliases().join(', ') || '(nenhum)'));
  try { Logger.log('✔ OK — os pedidos vão sair por ' + de + ' (' + (modoEnvio_(de) === 'proprio' ? 'envio direto' : 'enviar como') + ').'); }
  catch (e) { Logger.log('✖ ' + e.message); }
  Logger.log('Logo do PDF: ' + (logoPdf_() ? 'carregada' : 'NÃO carregou — confira o parâmetro LOGO_PDF_URL'));
}

/** Rode no editor: gera um PDF de exemplo (pedidos da semana do 1º fornecedor) no seu Google Drive, para conferir o visual. */
function pdfDeExemplo() {
  var peds = lerPedidos_(null).filter(function (p) { return p.status !== 'CANCELADO'; });
  if (!peds.length) { Logger.log('Nenhum pedido.'); return; }
  var forn = peds[0].fornecedor, limite = peds[0].ts - 7 * 86400000;
  var doForn = peds.filter(function (p) { return p.fornecedor === forn && p.ts >= limite; });
  var arq = DriveApp.createFile(pdfFornecedor_(forn, doForn, '').blob);
  Logger.log('PDF de exemplo criado no seu Drive: ' + arq.getUrl());
}

// ---------------------------------------------------------------------
// ENVIO PELA CONTA DO CHEFE DE SUPRIMENTOS (app à parte "Envio Suprimentos")
// 1) O site monta o pacote (destinatários, texto e PDF) e guarda por 1 hora com um código secreto de uso único.
// 2) Abre o app "Envio Suprimentos" (publicado como "usuário que acessa"): ele roda com a CONTA DE QUEM ABRE.
//    Na 1ª vez o Google pede ao chefe a permissão para enviar e-mail por ele; o e-mail sai da caixa dele.
// 3) Depois de enviar, o app avisa este sistema, que marca os pedidos como enviados ao fornecedor.
// ---------------------------------------------------------------------
// --- armazenamento firme (o cache do Google às vezes falha com "DEADLINE_EXCEEDED" na leitura) ---
// PDF do envio: arquivo no Drive (pasta automática). Pacote do envio: registro pequeno nas Propriedades do script.
function tentar_(fn, vezes) {
  var erro;
  for (var i = 0; i < (vezes || 3); i++) { try { return fn(); } catch (e) { erro = e; Utilities.sleep(300 * (i + 1)); } }
  throw erro;
}
function props_() { return PropertiesService.getScriptProperties(); }
function lerProp_(k) { return tentar_(function () { return props_().getProperty(k); }); }
function gravarProp_(k, v) { return tentar_(function () { props_().setProperty(k, v); }); }

/** Pasta do Drive onde ficam os PDFs de envio (criada sozinha na 1ª vez). */
function pastaEnvios_() {
  var id = lerProp_('PASTA_ENVIOS_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var nova = DriveApp.createFolder('Suprimentos — PDFs de envio ao fornecedor (automático)');
  gravarProp_('PASTA_ENVIOS_ID', nova.getId());
  return nova;
}

/** Apaga PDFs e pacotes de envio com mais de 1 dia (roda junto com cada envio, rápido). */
function limparEnvios_() {
  try {
    var todas = props_().getProperties(), limite = Date.now() - 86400000;
    Object.keys(todas).forEach(function (k) {
      if (k.indexOf('pdf:') !== 0 && k.indexOf('envio:') !== 0) return;
      var o = {}; try { o = JSON.parse(todas[k]); } catch (e) {}
      if ((o.ts || 0) >= limite) return;
      if (k.indexOf('pdf:') === 0 && o.id) { try { DriveApp.getFileById(o.id).setTrashed(true); } catch (e) {} }
      try { props_().deleteProperty(k); } catch (e) {}
    });
  } catch (e) {}
}

/**
 * PDF do pedido ao fornecedor, reaproveitado: se já foi gerado (mesmos pedidos, mesma versão e mesma entrega), usa o arquivo pronto.
 * Assim o site pode gerar o PDF ADIANTADO (ao abrir a tela de envio) e o clique em "Enviar" fica rápido.
 */
function pdfEnvio_(forn, peds, entregaIso) {
  var assinatura = String(forn).toUpperCase() + '|' + peds.map(function (p) {
    return p.numero + '@' + p.atualizado + '@' + p.itens.reduce(function (s, i) { return s + (Number(i.qtd) || 0); }, 0);
  }).sort().join(',') + '|' + (entregaIso || '') + '|' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  var chave = 'pdf:' + Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, assinatura).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  var salvo = null;
  try { salvo = JSON.parse(lerProp_(chave) || 'null'); } catch (e) {}
  if (salvo && salvo.id) {
    try { var arq = DriveApp.getFileById(salvo.id); if (!arq.isTrashed()) return { id: salvo.id, nome: salvo.nome, lojas: salvo.lojas, blob: arq.getBlob().setName(salvo.nome) }; } catch (e) {}
  }
  var pdf = pdfFornecedor_(forn, peds, dataBr_(entregaIso));
  var novo = pastaEnvios_().createFile(pdf.blob);
  gravarProp_(chave, JSON.stringify({ id: novo.getId(), nome: pdf.nome, lojas: pdf.lojas, ts: Date.now() }));
  return { id: novo.getId(), nome: pdf.nome, lojas: pdf.lojas, blob: pdf.blob };
}

/**
 * RODE NO EDITOR UMA VEZ (dono do sistema): autoriza o Drive (pasta dos PDFs de envio) e confere o envio pelo chefe.
 * Sem isso, depois da 35ª versão, o preparo do envio ao fornecedor falha por falta de permissão.
 */
function autorizarEnvio() {
  var pasta = pastaEnvios_();
  Logger.log('✔ Pasta dos PDFs de envio: ' + pasta.getName() + ' — ' + pasta.getUrl());
  var url = paramTxt_('URL_ENVIO_SUPRIMENTOS').trim();
  Logger.log(url ? '✔ App "Envio Suprimentos": ' + url : '⚠ Parâmetro URL_ENVIO_SUPRIMENTOS vazio (o envio sai pela conta que publicou o sistema).');
  Logger.log('Logo do PDF: ' + (logoPdf_() ? 'carregada' : 'NÃO carregou — confira LOGO_PDF_URL'));
}

/** Site: gera o PDF adiantado assim que a tela de envio abre (o usuário confere os e-mails enquanto isso). */
function prepararPdfEnvio(passe, forn, numeros, entrega) {
  exigirEquipe_(passe);
  return comMemo_(function () { var p = pdfEnvio_(forn, pedidosDoEnvio_(forn, numeros), entrega); return { ok: true, nome: p.nome }; });
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function lerEnvio_(token) { try { return JSON.parse(lerProp_('envio:' + token) || 'null'); } catch (e) { return null; } }

/** Site (ADM/EDITOR): prepara o envio e devolve o endereço do app "Envio Suprimentos" para abrir. */
function prepararEnvioChefe(passe, d) {
  var u = exigirEquipe_(passe);
  d = d || {};
  var url = paramTxt_('URL_ENVIO_SUPRIMENTOS').trim();
  if (!url) throw new Error('Falta o parâmetro URL_ENVIO_SUPRIMENTOS (endereço do app "Envio Suprimentos").');
  var para = listaEmails_(d.para), cc = listaEmails_(d.cc);
  if (!para.length) throw new Error('Informe o e-mail do fornecedor (Para).');
  limparEnvios_();
  return comMemo_(function () {
    var peds = pedidosDoEnvio_(d.fornecedor, d.numeros);
    var pdf = pdfEnvio_(d.fornecedor, peds, d.entrega);
    var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    var carga = {
      forn: String(d.fornecedor).toUpperCase(), numeros: peds.map(function (p) { return p.numero; }), entrega: String(d.entrega || ''),
      marcarStatus: d.marcarStatus !== false, para: para.join(','), cc: cc.join(','),
      assunto: String(d.assunto || 'Pedido de suprimentos').substring(0, 250), corpo: String(d.mensagem || '').substring(0, 4000),
      nomeDe: paramTxt_('EMAIL_REMETENTE_NOME') || 'Grupo Meu Prata', remetente: remetenteEmail_(),
      pdfId: pdf.id, pdfNome: pdf.nome, lojas: pdf.lojas, por: u.nome, ts: Date.now(), st: 'AGUARDANDO'
    };
    gravarProp_('envio:' + token, JSON.stringify(carga));
    return { url: url + (url.indexOf('?') === -1 ? '?' : '&') + 't=' + token, token: token, remetente: carga.remetente };
  });
}

/** Site: o envio pelo chefe já saiu? (o site pergunta de tempos em tempos enquanto a janela está aberta) */
function statusEnvioChefe(passe, token) {
  exigirEquipe_(passe);
  var c = lerEnvio_(String(token || '').replace(/[^a-zA-Z0-9]/g, ''));
  if (c && c.st === 'ENVIADO') return comMemo_(function () { return { enviado: true, quem: c.quem || '', pedidos: pedidosParaSite_(null) }; });
  return { enviado: false, expirado: !c || Date.now() - (c.ts || 0) > 3600000 };
}

/** App "Envio Suprimentos" busca o pacote (só com o código secreto, válido por 1 hora). */
function envioCargaJson_(token, semPdf) {
  token = String(token || '').replace(/[^a-zA-Z0-9]/g, '');
  var c = lerEnvio_(token);
  if (c && c.st === 'ENVIADO') return json_({ erro: 'Este pedido já foi enviado ao fornecedor' + (c.quem ? ' por ' + c.quem : '') + '.', jaEnviado: true });
  if (!c || Date.now() - (c.ts || 0) > 3600000) return json_({ erro: 'Este link de envio expirou (vale 1 hora). Volte ao sistema e clique em enviar de novo.' });
  if (semPdf) return json_(c); // só o resumo (para mostrar na janela): rápido, sem baixar o PDF
  try { c.pdfB64 = Utilities.base64Encode(DriveApp.getFileById(c.pdfId).getBlob().getBytes()); }
  catch (e) { return json_({ erro: 'Não achei o PDF deste envio. Volte ao sistema e clique em enviar de novo.' }); }
  return json_(c);
}

/** App "Envio Suprimentos" avisa que o e-mail saiu: marca os pedidos como enviados ao fornecedor. */
function envioFeitoJson_(token, quem) {
  token = String(token || '').replace(/[^a-zA-Z0-9]/g, '');
  var c = lerEnvio_(token);
  if (!c) return json_({ ok: false, erro: 'Link expirado.' });
  if (c.st === 'ENVIADO') return json_({ ok: true });
  var de = String(quem || c.remetente || '').toLowerCase();
  try {
    var peds = comMemo_(function () { return pedidosDoEnvio_(c.forn, c.numeros); });
    marcarEnvio_({ nome: de }, c.forn, peds, c.entrega, c.para + (c.cc ? ', ' + c.cc : ''), 'E-mail da conta ' + de + ' (pedido por ' + c.por + ')', c.marcarStatus, true);
  } catch (e) { return json_({ ok: false, erro: e.message }); }
  c.st = 'ENVIADO'; c.quem = de;
  try { gravarProp_('envio:' + token, JSON.stringify(c)); } catch (e) {}
  return json_({ ok: true });
}

/**
 * Prazo de entrega padrão (parâmetros ENTREGA_DIA_SEMANA + ENTREGA_SEMANAS_DEPOIS):
 * ex.: SEXTA + 1 → enviado no sábado 08/11 (ou em qualquer dia de 03 a 09/11) = entrega até sexta 14/11.
 */
function entregaPadrao_(hoje) {
  var dias = { SEGUNDA: 0, TERCA: 1, QUARTA: 2, QUINTA: 3, SEXTA: 4, SABADO: 5, DOMINGO: 6 };
  var nomes = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  var t = semAcento_(paramTxt_('ENTREGA_DIA_SEMANA')).replace(/[^A-Z]/g, '').replace(/FEIRA$/, '');
  var dia = dias.hasOwnProperty(t) ? dias[t] : 4;
  var semanas = paramNum_('ENTREGA_SEMANAS_DEPOIS');
  var seg = inicioSemanaServ_(hoje || new Date());
  var d = new Date(seg.getTime()); d.setDate(d.getDate() + 7 * semanas + dia); d.setHours(12, 0, 0, 0);
  return { data: d, texto: 'até ' + nomes[dia] + '-feira da ' + (semanas === 1 ? 'semana seguinte' : semanas + 'ª semana depois') };
}

function dataBr_(iso) {
  if (!iso) return '';
  var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso);
}

/** Dados para a tela de envio: e-mails do fornecedor, prazo, assunto e texto (com {CAMPOS}). */
function prepararEnvioFornecedor(passe, forn, numeros) {
  exigirEquipe_(passe);
  var peds = pedidosDoEnvio_(forn, numeros);
  var cfg = lerFornecedoresCfg_().mapa[String(forn).toUpperCase()] || {};
  var prazo = Number(cfg.prazo) || 0;
  var lojas = {};
  peds.forEach(function (p) { lojas[p.loja] = true; });
  var ccPadrao = paramTxt_('EMAIL_COPIA_PADRAO');
  var regra = entregaPadrao_();
  return {
    para: cfg.para || '', cc: [cfg.cc, ccPadrao].filter(Boolean).join(', '), prazo: prazo, contato: cfg.contato || '',
    entrega: Utilities.formatDate(regra.data, Session.getScriptTimeZone(), 'yyyy-MM-dd'), regraEntrega: regra.texto,
    assunto: paramTxt_('EMAIL_ASSUNTO'), mensagem: paramTxt_('EMAIL_MENSAGEM'), remetente: paramTxt_('EMAIL_REMETENTE_NOME'), remetenteEmail: remetenteEmail_(),
    envioChefe: !!paramTxt_('URL_ENVIO_SUPRIMENTOS').trim(),
    lojas: Object.keys(lojas).length, pedidos: peds.length,
    hoje: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy')
  };
}

/** Só o PDF (para baixar e anexar no Gmail à mão). */
function baixarPdfFornecedor(passe, forn, numeros, entrega) {
  exigirEquipe_(passe);
  return comMemo_(function () {
    var r = pdfEnvio_(forn, pedidosDoEnvio_(forn, numeros), entrega); // usa o PDF já gerado, se houver
    return { nome: r.nome, base64: Utilities.base64Encode(r.blob.getBytes()) };
  });
}

function listaEmails_(s) {
  var lista = String(s || '').split(/[,;\s]+/).map(function (e) { return e.trim(); }).filter(Boolean);
  lista.forEach(function (e) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('E-mail inválido: ' + e); });
  return lista;
}

/** Envia o pedido ao fornecedor pelo Gmail (com o PDF anexado) e atualiza o status. */
function enviarPedidoFornecedor(passe, d) {
  var u = exigirEquipe_(passe);
  d = d || {};
  var peds = pedidosDoEnvio_(d.fornecedor, d.numeros);
  var para = listaEmails_(d.para), cc = listaEmails_(d.cc);
  if (!para.length) throw new Error('Informe o e-mail do fornecedor (Para).');
  if (MailApp.getRemainingDailyQuota() < para.length + cc.length) throw new Error('A cota diária de e-mails do Google acabou. Use "Baixar PDF + abrir Gmail" ou tente amanhã.');
  // o e-mail sai SEMPRE pelo remetente de Suprimentos (parâmetro EMAIL_REMETENTE): confere antes de gerar o PDF
  var de = remetenteEmail_(), modo = modoEnvio_(de);
  var pdf = comMemo_(function () { return pdfEnvio_(d.fornecedor, peds, d.entrega); }); // usa o PDF já gerado, se houver
  var corpo = String(d.mensagem || '').substring(0, 5000);
  var assunto = String(d.assunto || 'Pedido de suprimentos').substring(0, 250), nomeDe = paramTxt_('EMAIL_REMETENTE_NOME') || 'Grupo Meu Prata';
  var opcoes = { attachments: [pdf.blob], name: nomeDe, replyTo: de }; // resposta do fornecedor vai para Suprimentos
  if (cc.length) opcoes.cc = cc.join(',');
  if (modo === 'alias') {
    opcoes.from = de; opcoes.bcc = de; // cópia na caixa de Suprimentos (o enviado fica na conta que publicou o sistema)
    GmailApp.sendEmail(para.join(','), assunto, corpo, opcoes);
  } else {
    opcoes.to = para.join(','); opcoes.subject = assunto; opcoes.body = corpo;
    MailApp.sendEmail(opcoes);
  }
  var r = marcarEnvio_(u, d.fornecedor, peds, d.entrega, para.concat(cc).join(', '), 'E-mail automático (de ' + de + ')', d.marcarStatus !== false);
  r.enviadoPara = para.join(', ');
  return r;
}

/** Quando a pessoa mandou pelo Gmail dela (PDF baixado): só marca os pedidos como enviados ao fornecedor. */
function marcarEnviadoFornecedor(passe, forn, numeros, entrega) {
  var u = exigirEquipe_(passe);
  return marcarEnvio_(u, forn, pedidosDoEnvio_(forn, numeros), entrega, '', 'Gmail (manual)', true);
}

/**
 * Marca os pedidos como enviados ao fornecedor (status, data do envio, entrega, quem).
 * VELOCIDADE: lê só as colunas necessárias e grava em 2 blocos (antes era 1 gravação por célula — centenas no envio de uma semana).
 * semRetorno = true: não relê a lista de pedidos no fim (o app de envio não precisa dela).
 */
function marcarEnvio_(u, forn, peds, entregaIso, destino, como, mudarStatus, semRetorno) {
  var m = String(entregaIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var entrega = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : '';
  var nums = {};
  peds.forEach(function (p) { nums[p.numero] = true; });
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) return;
    var dados = aba.getRange(2, 1, ultima - 1, P.ENTREGA + 1).getValues(), agora = new Date(), quem = textoSeguro_(u.nome);
    var ini = -1, fim = -1;
    dados.forEach(function (r, i) { if (nums[String(r[P.NUM])]) { if (ini < 0) ini = i; fim = i; } });
    if (ini >= 0) {
      var trecho = dados.slice(ini, fim + 1);
      // bloco A = STATUS, ATUALIZADO EM, ATUALIZADO POR (K:M) · bloco B = ENVIADO AO FORNECEDOR EM, ENTREGA DESEJADA (R:S)
      var blocoA = trecho.map(function (r) { return [r[P.STATUS], r[P.ATUAL], r[P.POR]]; });
      var blocoB = trecho.map(function (r) { return [r[P.FEM], r[P.ENTREGA]]; });
      trecho.forEach(function (r, k) {
        if (!nums[String(r[P.NUM])]) return;
        var st = String(r[P.STATUS] || '').trim().toUpperCase() || CONFIG.STATUS_NOVO;
        blocoA[k] = [mudarStatus && (st === CONFIG.STATUS_NOVO || st === 'EM ATENDIMENTO') ? 'PEDIDO AO FORNECEDOR' : r[P.STATUS], agora, quem];
        blocoB[k] = [agora, entrega ? entrega : r[P.ENTREGA]];
      });
      var linha = ini + 2, n = trecho.length;
      aba.getRange(linha, P.STATUS + 1, n, 3).setValues(blocoA);
      aba.getRange(linha, P.FEM + 1, n, 2).setValues(blocoB);
      aba.getRange(linha, P.ATUAL + 1, n, 1).setNumberFormat('dd/MM/yyyy HH:mm');
      aba.getRange(linha, P.FEM + 1, n, 1).setNumberFormat('dd/MM/yyyy HH:mm');
      aba.getRange(linha, P.ENTREGA + 1, n, 1).setNumberFormat('dd/MM/yyyy');
    }
    var log = planilha_().getSheetByName(ABA_ENVIOS);
    if (!log) { log = planilha_().insertSheet(ABA_ENVIOS); cabecalhoAzul_(log, ['DATA', 'FORNECEDOR', 'PEDIDOS', 'PARA / CC', 'ENTREGA DESEJADA', 'COMO', 'ENVIADO POR']); }
    log.appendRow([agora, textoSeguro_(String(forn).toUpperCase()), Object.keys(nums).join(', '), textoSeguro_(destino), entrega, como, quem]);
  });
  if (semRetorno) return { ok: true };
  return comMemo_(function () { return { pedidos: pedidosParaSite_(null) }; });
}

// =====================================================================
// RELATÓRIO (ADM, EDITOR e LEITOR)
// Devolve as linhas dos pedidos do período em formato compacto; a tela faz as contas.
// Itens sem valor gravado usam o valor atual da BASE PRODUTOS (marcado como estimado).
// =====================================================================
function relatorio(passe, deTxt, ateTxt, lojaAtiva) { return comMemo_(function () { return relatorioMemo_(passe, deTxt, ateTxt, lojaAtiva); }); }
function relatorioMemo_(passe, deTxt, ateTxt, lojaAtiva) {
  var u = usuarioDoPasse_(passe);
  // LOJA vê só o relatório dela (a loja ativa do login: a própria ou uma extra ligada a ele, ex.: LOJA 13)
  var soLoja = u.ehLoja ? normalizarUsuario_(contextoLoja_(u, lojaAtiva).id) : '';
  var de = deTxt ? new Date(deTxt + 'T00:00:00') : new Date(Date.now() - 90 * 86400000);
  var ate = ateTxt ? new Date(ateTxt + 'T23:59:59') : new Date();
  var precos = {};
  lerProdutos_().forEach(function (p) { precos[p.id] = p.valor; });
  var aba = abaPedidos_();
  var ultima = aba.getLastRow();
  var linhas = [];
  // período antigo: junta os pedidos que já foram para a aba PEDIDOS ARQUIVO
  var blocos = [ultima >= 2 ? valoresPedidos_(ultima) : []];
  if (de.getTime() < Date.now() - diasArquivo_() * 86400000) blocos.push(valoresArquivo_());
  for (var b = 0; b < blocos.length; b++) {
    var dados = blocos[b];
    for (var i = 0; i < dados.length; i++) {
      var r = dados[i];
      if (r[P.NUM] === '' || !(r[P.DATA] instanceof Date)) continue;
      if (soLoja && normalizarUsuario_(r[P.LOJA]) !== soLoja) continue;
      var t = r[P.DATA].getTime();
      if (t < de.getTime() || t > ate.getTime()) continue;
      var q = numeroOuNulo_(r[P.QTD]) || 0;
      var vu = valorDe_(r[P.VU]), estimado = 0;
      if (vu === null && precos[String(r[P.ID])] !== undefined && precos[String(r[P.ID])] !== null) { vu = precos[String(r[P.ID])]; estimado = 1; }
      // [nº, data ms, loja, fornecedor, status, id, produto, unidade, qtd, estoque, valor unit., estimado, tipo loja,
      //  qtd recebida (null = não confirmado), recebido em ms, enviado ao fornecedor em ms]
      var rc = itemConta_(r);
      linhas.push([String(r[P.NUM]), t, String(r[P.LOJA]), String(r[P.FORN]).toUpperCase(), String(r[P.STATUS] || CONFIG.STATUS_NOVO).toUpperCase(),
        String(r[P.ID]), String(r[P.PROD]), String(r[P.UN]), q, numeroOuNulo_(r[P.EST]), vu, estimado, String(r[P.SETOR] || ''),
        rc.qr, r[P.REC] instanceof Date ? r[P.REC].getTime() : 0, r[P.FEM] instanceof Date ? r[P.FEM].getTime() : 0]);
    }
  }
  return {
    de: Utilities.formatDate(de, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    ate: Utilities.formatDate(ate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    linhas: linhas
  };
}

// =====================================================================
// ARRUMAR A BASE: PONTO QUENTE + PRODUÇÃO → 1 linha "AMBOS"
// Rode UMA VEZ no editor (selecione consolidarBaseProdutos e clique em Executar).
// - Faz antes uma cópia da aba (BASE PRODUTOS BACKUP dd-MM HHmm).
// - Mantém a 1ª linha (a do PONTO QUENTE), troca o TIPO LOJA para AMBOS e apaga a linha repetida da PRODUÇÃO.
// - Cria a aba "LOG CONSOLIDAÇÃO" com o que foi juntado e as UNIDADES DIFERENTES para conferir.
// =====================================================================
function consolidarBaseProdutos() {
  var ss = planilha_();
  var aba = ss.getSheetByName(CONFIG.ABA_PRODUTOS);
  if (!aba) throw new Error('Aba "' + CONFIG.ABA_PRODUTOS + '" não encontrada.');

  var carimbo = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM HHmm');
  aba.copyTo(ss).setName(CONFIG.ABA_PRODUTOS + ' BACKUP ' + carimbo);

  var dados = aba.getDataRange().getValues();
  var porChave = {}, apagar = [], log = [];
  var mudarParaAmbos = {};
  for (var i = 1; i < dados.length; i++) {
    var nome = (dados[i][0] || '').toString().replace(/\s+/g, ' ').trim();
    if (!nome) continue;
    var forn = (dados[i][3] || '').toString().trim().toUpperCase();
    if (lojasDoTexto_(dados[i][4]).length) continue; // produto exclusivo de loja (número): não é juntado nem vira AMBOS
    var setor = setorDoTexto_(dados[i][4]);
    var k1 = forn + '|' + chaveCompleta_(nome), k2 = forn + '|' + chaveCurta_(nome);
    var ex = porChave[k1] || porChave[k2];
    if (ex && ex.setor !== setor) {
      var unA = String(dados[ex.linha - 1][1]).replace(/\s+/g, '').toUpperCase();
      var unB = String(dados[i][1]).replace(/\s+/g, '').toUpperCase();
      mudarParaAmbos[ex.linha] = true;
      ex.setor = SETOR_AMBOS;
      apagar.push(i + 1);
      log.push([dados[ex.linha - 1][0], dados[i][0], forn, dados[ex.linha - 1][1], dados[i][1],
        unA === unB ? 'OK' : 'UNIDADE DIFERENTE — CONFERIR']);
      porChave[k1] = porChave[k2] = ex;
      continue;
    }
    if (!ex) porChave[k1] = porChave[k2] = { linha: i + 1, setor: setor };
  }

  Object.keys(mudarParaAmbos).forEach(function (l) { aba.getRange(Number(l), 5).setValue(SETOR_AMBOS); });
  apagar.sort(function (a, b) { return b - a; }).forEach(function (l) { aba.deleteRow(l); });

  var abaLog = ss.getSheetByName('LOG CONSOLIDAÇÃO') || ss.insertSheet('LOG CONSOLIDAÇÃO');
  abaLog.clear();
  abaLog.getRange(1, 1, 1, 6).setValues([['PRODUTO MANTIDO (agora AMBOS)', 'LINHA APAGADA (PRODUÇÃO)', 'FORNECEDOR',
    'UNIDADE MANTIDA', 'UNIDADE DA LINHA APAGADA', 'CONFERIR']])
    .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
  if (log.length) abaLog.getRange(2, 1, log.length, 6).setValues(log);
  abaLog.setFrozenRows(1);
  abaLog.autoResizeColumns(1, 6);

  var diferentes = log.filter(function (l) { return l[5] !== 'OK'; }).length;
  Logger.log('Juntados: ' + log.length + ' produtos (agora AMBOS). Linhas apagadas: ' + apagar.length +
    '. Com unidade diferente para conferir: ' + diferentes + ' (veja a aba LOG CONSOLIDAÇÃO).');
}

// =====================================================================
// IMPORTAR DA PLANILHA ANTIGA ("PEDIDO DE EMBALAGEM DA SEMANA") — pelo site (ADM e EDITOR)
// Para as lojas que ainda fazem o pedido na planilha e não no portal.
//  - Conferir: lê a planilha e mostra o que vai entrar (nada é gravado).
//  - Importar: grava os pedidos na aba PEDIDOS com a DATA escolhida no site.
//    A loja que JÁ FEZ o pedido daquele fornecedor PELO PORTAL na mesma semana é pulada.
//  - Cada importação fica registrada na aba IMPORTAÇÕES; o ADM pode desfazer.
// O endereço da planilha antiga fica no parâmetro PLANILHA_ANTIGA_ID (tela Parâmetros).
// =====================================================================
var IMPORT_ORIGEM_ID = '1BtNLS_n4h6cN_DCfJlGyH8gjkALgu6llbYOlxa6sl5s';
var IMPORT_ABAS = [
  { palavras: ['DEPROL', 'ESTOQUE'], fornecedor: 'DEPROL', tipo: '' },
  { palavras: ['SELLPACK', 'PRODU'], fornecedor: 'SELLPACK', tipo: 'PRODUÇÃO' },
  { palavras: ['SELLPACK', 'QUENTE'], fornecedor: 'SELLPACK', tipo: 'PONTO QUENTE' }
];
var ABA_IMPORTACOES = 'IMPORTAÇÕES';
var CAB_IMPORT = ['IMPORTADO EM', 'DATA DOS PEDIDOS', 'POR', 'PEDIDOS', 'ITENS', 'VALOR (R$)', 'STATUS GRAVADO', 'PULADAS (JÁ PEDIRAM NO PORTAL)', 'AVISOS', 'SITUAÇÃO', 'DESFEITO EM', 'DESFEITO POR', 'MARCA'];
var MARCA_IMPORT_INICIO = 'IMPORTADO DA PLANILHA ANTIGA (';

function marcaImport_(data) { return MARCA_IMPORT_INICIO + Utilities.formatDate(data, Session.getScriptTimeZone(), 'dd/MM/yyyy') + ')'; }

/** "2026-10-30" → 30/10/2026 12:00 (meio-dia: não muda de dia com fuso). */
function dataImport_(iso) {
  var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error('Informe a data dos pedidos.');
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  if (d.getTime() > Date.now() + 7 * 86400000) throw new Error('A data não pode ser mais de 7 dias no futuro.');
  return d;
}
function origemImportId_() {
  var t = paramTxt_('PLANILHA_ANTIGA_ID').trim();
  var m = t.match(/\/d\/([a-zA-Z0-9_-]{20,})/); // aceita o link inteiro
  return m ? m[1] : (t || IMPORT_ORIGEM_ID);
}
function inicioSemanaServ_(d) { var x = new Date(d.getTime()); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

function abaImportacoes_() {
  var ss = planilha_(), aba = ss.getSheetByName(ABA_IMPORTACOES);
  if (!aba) { aba = ss.insertSheet(ABA_IMPORTACOES); cabecalhoAzul_(aba, CAB_IMPORT); aba.setColumnWidth(9, 380); }
  return aba;
}

/** Lê a planilha antiga e monta os pedidos (não grava). */
function lerImportacao_(data) {
  var origem;
  try { origem = SpreadsheetApp.openById(origemImportId_()); }
  catch (e) { throw new Error('Não consegui abrir a planilha antiga. Confira o parâmetro PLANILHA_ANTIGA_ID e se você tem acesso a ela.'); }
  var produtos = lerProdutos_(), lojas = listaLojas_(), porNum = {};
  // "LOJA 101" na planilha: primeiro o Nº LOJA do sistema; se não houver, o número do e-mail (loja101 → 101, mesmo com Nº 26 na aba LOJAS)
  lojas.forEach(function (l) { if (l.numLoja && !porNum[l.numLoja]) porNum[l.numLoja] = l; });
  lojas.forEach(function (l) { var n = ehLojaExtra_(l.loja) ? null : numeroDaLoja_(l.loja, null); if (n && !porNum[n]) porNum[n] = l; });
  var marca = marcaImport_(data), tz = Session.getScriptTimeZone();

  // pedidos que já existem no portal na mesma semana (loja × fornecedor) e se esta data já foi importada
  var ini = inicioSemanaServ_(data).getTime(), fim = ini + 7 * 86400000;
  // e quais loja × fornecedor JÁ VIERAM numa importação desta semana: na nova importação só entram as que faltaram
  var noPortal = {}, jaImportadas = {}, marcasDaData = {}, jaImportado = false, abaP = abaPedidos_(), ult = abaP.getLastRow();
  (ult > 1 ? valoresPedidos_(ult) : []).forEach(function (r) {
    var obs = String(r[P.OBS] || '');
    if (obs === marca || obs.indexOf(marca + ' · COMPLEMENTO') === 0) marcasDaData[obs] = true;
    if (!(r[P.DATA] instanceof Date) || String(r[P.STATUS]).trim().toUpperCase() === 'CANCELADO') return;
    var t = r[P.DATA].getTime();
    if (t < ini || t >= fim) return;
    var chave = normalizarUsuario_(r[P.LOJA]) + '|' + String(r[P.FORN]).trim().toUpperCase();
    if (obs.indexOf(MARCA_IMPORT_INICIO) === 0) { jaImportadas[chave] = String(r[P.NUM]); jaImportado = true; }
    else noPortal[chave] = String(r[P.NUM]);
  });
  // 2ª importação da mesma data: marca própria ("· COMPLEMENTO 2"), para poder desfazer só ela
  var nMarcas = Object.keys(marcasDaData).length;
  if (nMarcas) marca = marca + ' · COMPLEMENTO ' + (nMarcas + 1);

  var avisos = [], pedidos = {}, ordem = [], datasPlanilha = [];
  IMPORT_ABAS.forEach(function (cfg) {
    var aba = origem.getSheets().filter(function (s) {
      var n = semAcento_(s.getName());
      return cfg.palavras.every(function (p) { return n.indexOf(p) !== -1; }) && n.indexOf('HISTORICO') === -1 && n.indexOf('COPIA') === -1;
    })[0];
    if (!aba) { avisos.push({ aba: cfg.palavras.join(' '), loja: '', produto: '', sistema: '', aviso: 'Aba não encontrada na planilha antiga' }); return; }
    var v = aba.getDataRange().getValues();
    if (v.length < 3) return;
    var cab = v[0], sub = v[1];
    // data escrita na planilha (célula ao lado de "DATA" na linha 1)
    for (var c0 = 0; c0 < cab.length - 1; c0++) if (semAcento_(cab[c0]).trim() === 'DATA') {
      var dv = cab[c0 + 1];
      datasPlanilha.push({ aba: aba.getName(), fornecedor: cfg.fornecedor, data: dv instanceof Date ? Utilities.formatDate(dv, tz, 'dd/MM/yyyy') : String(dv || ''), ts: dv instanceof Date ? dv.getTime() : 0 });
      break;
    }
    var colPreco = -1, colUn = -1;
    sub.forEach(function (x, c) {
      var t = semAcento_(x).trim();
      if (t === 'PRECO' && colPreco === -1) colPreco = c;
      if (t === 'CX' && colUn === -1) colUn = c;
    });
    if (colPreco === -1 || colUn === -1) { avisos.push({ aba: aba.getName(), loja: '', produto: '', sistema: '', aviso: 'Não achei as colunas PREÇO / CX' }); return; }
    var colNome = Math.min(colPreco, colUn) - 1;
    var colsLoja = [];
    cab.forEach(function (x, c) {
      var m = semAcento_(x).match(/LOJA\s*(\d+)/);
      if (!m || semAcento_(sub[c]).indexOf('ESTOQUE') === -1) return;
      var num = parseInt(m[1], 10), loja = porNum[num];
      if (!loja) { avisos.push({ aba: aba.getName(), loja: 'LOJA ' + num, produto: '', sistema: '', aviso: 'Loja não encontrada no sistema — ficou de fora' }); return; }
      colsLoja.push({ c: c, num: num, loja: loja });
    });
    for (var r = 2; r < v.length; r++) {
      var nome = String(v[r][colNome] || '').replace(/\s+/g, ' ').trim();
      if (!nome) continue;
      var temAlgo = colsLoja.some(function (L) { return (numeroOuNulo_(v[r][L.c + 1]) || 0) > 0 || (numeroOuNulo_(v[r][L.c]) || 0) > 0; });
      var achado = acharProdutoImport_(produtos, cfg.fornecedor, nome);
      if (!achado) { if (temAlgo) avisos.push({ aba: aba.getName(), loja: '', produto: nome, sistema: '', aviso: 'Produto não encontrado na BASE PRODUTOS — ficou de fora' }); continue; }
      if (achado.aprox && temAlgo) avisos.push({ aba: aba.getName(), loja: '', produto: nome, sistema: achado.p.produto, aviso: 'Ligado por nome parecido — confira' });
      var preco = valorDe_(v[r][colPreco]);
      colsLoja.forEach(function (L) {
        var q = numeroOuNulo_(v[r][L.c + 1]), e = numeroOuNulo_(v[r][L.c]);
        if (!((q || 0) > 0 || (e || 0) > 0)) return;
        var chave = L.loja.loja + '|' + cfg.fornecedor;
        if (!pedidos[chave]) { pedidos[chave] = { loja: L.loja, num: L.num, forn: cfg.fornecedor, tipo: L.loja.tipoLoja || cfg.tipo, itens: {} }; ordem.push(chave); }
        var it = pedidos[chave].itens[achado.p.id];
        if (!it) it = pedidos[chave].itens[achado.p.id] = { p: achado.p, q: 0, e: null, vu: preco > 0 ? preco : achado.p.valor };
        it.q += q || 0;
        if (e !== null) it.e = it.e === null ? e : Math.max(it.e, e);
      });
    }
  });

  var puladas = [], jaVieram = [];
  var validos = ordem.filter(function (k) {
    var pd = pedidos[k];
    if (!Object.keys(pd.itens).some(function (id) { return pd.itens[id].q > 0; })) {
      avisos.push({ aba: pd.forn, loja: 'LOJA ' + pd.num, produto: '', sistema: '', aviso: 'Só tinha estoque, sem pedido — não entrou' });
      return false;
    }
    var chave = normalizarUsuario_(pd.loja.loja) + '|' + pd.forn;
    var noP = noPortal[chave];
    if (noP) { puladas.push({ forn: pd.forn, loja: 'LOJA ' + pd.num, nome: nomeExibicao_(pd.loja.loja), numero: noP }); return false; }
    if (jaImportadas[chave]) { jaVieram.push({ forn: pd.forn, loja: 'LOJA ' + pd.num, nome: nomeExibicao_(pd.loja.loja), numero: jaImportadas[chave] }); return false; }
    return true;
  }).sort(function (a, b) { return pedidos[a].forn.localeCompare(pedidos[b].forn) || pedidos[a].num - pedidos[b].num; });

  var resumo = [], totalItens = 0, totalValor = 0;
  validos.forEach(function (k) {
    var pd = pedidos[k], n = 0, val = 0;
    Object.keys(pd.itens).forEach(function (id) { var it = pd.itens[id]; if (it.q > 0) { n++; if (it.vu) val += it.vu * it.q; } });
    totalItens += n; totalValor += val;
    resumo.push({ forn: pd.forn, loja: pd.loja.loja, num: pd.num, nome: nomeExibicao_(pd.loja.loja), itens: n, valor: Math.round(val * 100) / 100 });
  });
  return {
    marca: marca, data: Utilities.formatDate(data, tz, 'dd/MM/yyyy'), jaImportado: jaImportado, complemento: nMarcas > 0 || jaImportado,
    resumo: resumo, puladas: puladas, jaVieram: jaVieram, avisos: avisos, datasPlanilha: datasPlanilha,
    totais: { pedidos: resumo.length, itens: totalItens, valor: Math.round(totalValor * 100) / 100 },
    _validos: validos, _pedidos: pedidos
  };
}

function semInternos_(r) { var o = {}; Object.keys(r).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = r[k]; }); return o; }

/** Site: confere o que vai entrar (não grava nada). */
function importacaoConferir(passe, dataIso) {
  exigirEquipe_(passe);
  var data = dataImport_(dataIso);
  return comMemo_(function () { return semInternos_(lerImportacao_(data)); });
}

/** Site: importa de verdade. status = ENVIADO (ainda vai ao fornecedor) ou ATENDIDO (já resolvido). */
function importacaoGravar(passe, dataIso, status) {
  var u = exigirEquipe_(passe);
  var data = dataImport_(dataIso);
  status = String(status || '').toUpperCase() === 'ATENDIDO' ? 'ATENDIDO' : CONFIG.STATUS_NOVO;
  var r = comMemo_(function () { return lerImportacao_(data); });
  // data já importada: entram só as lojas × fornecedor que ainda não vieram (nem pelo portal, nem por importação)
  if (!r.resumo.length) throw new Error('Não há pedidos novos para importar' + (r.puladas.length || r.jaVieram.length ? ' — todas as lojas da planilha já estão no portal nesta semana (pedido pelo portal ou importação anterior).' : '.'));
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    var valores = ultima > 1 ? aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues() : [];
    var maior = 0;
    for (var i = 0; i < valores.length; i++) {
      if (String(valores[i][P.OBS]) === r.marca) throw new Error('Os pedidos de ' + r.data + ' acabaram de ser importados por outra pessoa. Clique em Conferir de novo.');
      var n = Number(valores[i][P.NUM]); if (n > maior) maior = n;
    }
    maior = Math.max(maior, ultimoNumeroGuardado_()); // numeração nunca repete, mesmo com pedidos no arquivo
    var agora = new Date(), linhas = [];
    r._validos.forEach(function (k) {
      var pd = r._pedidos[k], numero = ++maior;
      Object.keys(pd.itens).forEach(function (id) {
        var it = pd.itens[id], l = [];
        var vu = it.vu === null || it.vu === undefined ? '' : it.vu;
        l[P.NUM] = numero; l[P.DATA] = data; l[P.LOJA] = textoSeguro_(pd.loja.loja); l[P.SETOR] = pd.tipo;
        l[P.FORN] = textoSeguro_(it.p.fornecedor); l[P.TIPO] = textoSeguro_(it.p.tipo); l[P.PROD] = textoSeguro_(it.p.produto);
        l[P.UN] = textoSeguro_(it.p.unidade); l[P.QTD] = Math.round(it.q * 1000) / 1000; l[P.OBS] = r.marca; l[P.STATUS] = status;
        l[P.ATUAL] = agora; l[P.POR] = textoSeguro_(u.nome); l[P.ID] = it.p.id; l[P.EST] = it.e === null ? '' : it.e;
        l[P.VU] = vu; l[P.VT] = vu === '' ? '' : Math.round(vu * it.q * 100) / 100;
        for (var c = 0; c < CAB_PEDIDOS.length; c++) if (l[c] === undefined) l[c] = '';
        linhas.push(l);
      });
    });
    guardarUltimoNumero_(maior);
    var inicio = aba.getLastRow() + 1;
    aba.getRange(inicio, 1, linhas.length, CAB_PEDIDOS.length).setValues(linhas);
    aba.getRange(inicio, P.DATA + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, P.ATUAL + 1, linhas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(inicio, P.VU + 1, linhas.length, 2).setNumberFormat('"R$" #,##0.00');
    var avisosTxt = r.avisos.map(function (a) { return [a.loja, a.produto, a.aviso].filter(String).join(' · '); }).join(' | ').substring(0, 4000);
    abaImportacoes_().appendRow([agora, data, textoSeguro_(u.nome), r.totais.pedidos, r.totais.itens, r.totais.valor, status,
      r.puladas.map(function (p) { return p.forn + ' ' + p.loja; }).join(', ') + (r.jaVieram.length ? (r.puladas.length ? ' | ' : '') + 'complementar: ' + r.jaVieram.length + ' já importadas antes' : ''), textoSeguro_(avisosTxt), 'IMPORTADA', '', '', r.marca]);
  });
  return comMemo_(function () { return { resultado: semInternos_(r), historico: listaImportacoes_(), pedidos: pedidosParaSite_(null) }; });
}

/** Histórico de importações (aba IMPORTAÇÕES + as feitas pelo editor antes desta tela, achadas na aba PEDIDOS). */
function listaImportacoes_() {
  var tz = Session.getScriptTimeZone(), lista = [], vistas = {};
  var fmt = function (d, f) { return d instanceof Date ? Utilities.formatDate(d, tz, f) : String(d || ''); };
  var aba = planilha_().getSheetByName(ABA_IMPORTACOES);
  if (aba && aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, CAB_IMPORT.length).getValues().forEach(function (r) {
    if (!r[12]) return;
    if (String(r[9]) !== 'DESFEITA') vistas[String(r[12])] = true;
    lista.push({ em: fmt(r[0], 'dd/MM/yyyy HH:mm'), ts: r[0] instanceof Date ? r[0].getTime() : 0, data: fmt(r[1], 'dd/MM/yyyy'), dataIso: fmt(r[1], 'yyyy-MM-dd'),
      por: String(r[2] || ''), pedidos: r[3], itens: r[4], valor: r[5], status: String(r[6] || ''), puladas: String(r[7] || ''), avisos: String(r[8] || ''),
      situacao: String(r[9] || ''), desfeito: r[10] ? fmt(r[10], 'dd/MM/yyyy HH:mm') + ' por ' + String(r[11] || '') : '', marca: String(r[12]) });
  });
  // importações antigas (feitas pelo editor do Apps Script), sem linha na aba IMPORTAÇÕES
  var abaP = abaPedidos_(), ult = abaP.getLastRow(), extra = {};
  (ult > 1 ? valoresPedidos_(ult) : []).forEach(function (r) {
    var obs = String(r[P.OBS] || '');
    if (obs.indexOf(MARCA_IMPORT_INICIO) !== 0 || vistas[obs]) return;
    var x = extra[obs] || (extra[obs] = { nums: {}, itens: 0, valor: 0, data: r[P.DATA], em: r[P.ATUAL] });
    x.nums[String(r[P.NUM])] = true;
    if ((numeroOuNulo_(r[P.QTD]) || 0) > 0) { x.itens++; x.valor += valorDe_(r[P.VT]) || 0; }
  });
  Object.keys(extra).forEach(function (m) {
    var x = extra[m];
    lista.push({ em: fmt(x.em, 'dd/MM/yyyy HH:mm'), ts: x.em instanceof Date ? x.em.getTime() : 0, data: fmt(x.data, 'dd/MM/yyyy'), dataIso: fmt(x.data, 'yyyy-MM-dd'),
      por: 'pelo editor', pedidos: Object.keys(x.nums).length, itens: x.itens, valor: Math.round(x.valor * 100) / 100, status: '', puladas: '', avisos: '',
      situacao: 'IMPORTADA', desfeito: '', marca: m });
  });
  lista.sort(function (a, b) { return b.ts - a.ts; });
  return lista;
}

function importacoesListar(passe) {
  exigirEquipe_(passe);
  return comMemo_(listaImportacoes_);
}

/** ADM: desfaz uma importação (apaga da aba PEDIDOS os pedidos que vieram dela). */
function importacaoDesfazer(passe, marca) {
  var u = exigirAdm_(passe);
  marca = String(marca || '');
  if (marca.indexOf(MARCA_IMPORT_INICIO) !== 0) throw new Error('Importação inválida.');
  var apagados = 0;
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima > 1) {
      var v = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues(), linhas = [];
      v.forEach(function (r, i) { if (String(r[P.OBS]) === marca) linhas.push(i + 2); });
      apagados = apagarLinhas_(aba, linhas);
    }
    var log = planilha_().getSheetByName(ABA_IMPORTACOES);
    if (log && log.getLastRow() > 1) {
      var lv = log.getRange(2, 1, log.getLastRow() - 1, CAB_IMPORT.length).getValues();
      lv.forEach(function (r, i) { if (String(r[12]) === marca && String(r[9]) !== 'DESFEITA') log.getRange(i + 2, 10, 1, 3).setValues([['DESFEITA', new Date(), textoSeguro_(u.nome)]]); });
    }
  });
  return comMemo_(function () { return { apagadas: apagados, historico: listaImportacoes_(), pedidos: pedidosParaSite_(null) }; });
}

/** Apaga linhas da aba (números de linha), juntando as seguidas em blocos — mais rápido e sem mexer no resto. */
function apagarLinhas_(aba, linhas) {
  linhas = linhas.slice().sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < linhas.length) {
    var fim = linhas[i], ini = fim;
    while (i + 1 < linhas.length && linhas[i + 1] === ini - 1) { i++; ini = linhas[i]; }
    aba.deleteRows(ini, fim - ini + 1);
    i++;
  }
  return linhas.length;
}

/** Acha o produto da planilha antiga na BASE PRODUTOS (mesmo fornecedor): nome igual, ou parecido. */
function acharProdutoImport_(produtos, forn, nome) {
  var c1 = chaveCompleta_(nome), c2 = chaveCurta_(nome), lista = produtos.filter(function (p) { return p.fornecedor === forn; });
  for (var i = 0; i < lista.length; i++) if (chaveCompleta_(lista[i].produto) === c1) return { p: lista[i] };
  for (i = 0; i < lista.length; i++) if (chaveCurta_(lista[i].produto) === c2) return { p: lista[i] };
  if (c2.length >= 8) {
    var cand = lista.filter(function (p) { var k = chaveCurta_(p.produto); return k.length >= 8 && (k.indexOf(c2) === 0 || c2.indexOf(k) === 0); });
    if (cand.length === 1) return { p: cand[0], aprox: true };
  }
  return null;
}

// =====================================================================
// EXCLUIR PEDIDO (só ADM)
// O pedido sai da aba PEDIDOS e vai inteiro para a aba PEDIDOS EXCLUÍDOS (com quem, quando e o motivo),
// para poder ser conferido ou recuperado na planilha se precisar.
// =====================================================================
var ABA_EXCLUIDOS = 'PEDIDOS EXCLUÍDOS';

function admExcluirPedido(passe, numero, motivo) {
  var u = exigirAdm_(passe);
  numero = String(numero || '').trim();
  if (!numero) throw new Error('Informe o pedido.');
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) throw new Error('Pedido não encontrado.');
    var v = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues(), linhas = [], copia = [], agora = new Date();
    v.forEach(function (r, i) {
      if (String(r[P.NUM]) !== numero) return;
      linhas.push(i + 2);
      copia.push(r.concat([agora, textoSeguro_(u.nome), textoSeguro_(String(motivo || '').substring(0, 300))]));
    });
    if (!linhas.length) throw new Error('Pedido Nº ' + numero + ' não encontrado.');
    var ss = planilha_(), exc = ss.getSheetByName(ABA_EXCLUIDOS);
    if (!exc) { exc = ss.insertSheet(ABA_EXCLUIDOS); cabecalhoAzul_(exc, CAB_PEDIDOS.concat(['EXCLUÍDO EM', 'EXCLUÍDO POR', 'MOTIVO'])); }
    exc.getRange(exc.getLastRow() + 1, 1, copia.length, copia[0].length).setValues(copia);
    apagarLinhas_(aba, linhas);
  });
  auditar_(u.nome, 'PEDIDO EXCLUÍDO (ADM)', numero, String(motivo || '').substring(0, 200));
  return comMemo_(function () { return { pedidos: pedidosParaSite_(null) }; });
}

// =====================================================================
// RASCUNHO NA NUVEM (a loja digitando)
// Enquanto a loja digita o pedido, o rascunho é gravado na aba RASCUNHOS (alguns segundos depois da última tecla).
// - a loja continua de onde parou, mesmo em outro aparelho;
// - ADM/EDITOR veem em "Pedidos da semana" quem está fazendo o pedido e quantos itens já têm estoque informado.
// Ao enviar o pedido, o rascunho daquele fornecedor é apagado.
// =====================================================================
var ABA_RASCUNHOS = 'RASCUNHOS';
var CAB_RASC = ['LOJA', 'FORNECEDOR', 'INICIADO EM', 'ATUALIZADO EM', 'POR', 'ITENS PARA PEDIR', 'ITENS COM ESTOQUE', 'VALOR', 'ALTERANDO PEDIDO Nº', 'DADOS'];
var RC = { LOJA: 0, FORN: 1, INI: 2, ATU: 3, POR: 4, NQ: 5, NE: 6, VAL: 7, NUM: 8, DADOS: 9 };
var RASC_DIAS_VALIDO = 21; // rascunho parado há mais tempo que isto não aparece mais

function abaRascunhosAbrir_() {
  var ss = planilha_(), aba = ss.getSheetByName(ABA_RASCUNHOS);
  if (!aba) {
    aba = ss.insertSheet(ABA_RASCUNHOS); cabecalhoAzul_(aba, CAB_RASC);
    aba.setColumnWidth(1, 260); aba.setColumnWidth(10, 320);
  }
  return aba;
}

/** Linhas da aba RASCUNHOS (só leitura; sem a aba → nenhum rascunho). */
function lerRascunhos_() {
  return memo_('rascunhos', function () {
    var aba = planilha_().getSheetByName(ABA_RASCUNHOS);
    if (!aba || aba.getLastRow() < 2) return [];
    var limite = Date.now() - RASC_DIAS_VALIDO * 86400000;
    return aba.getRange(2, 1, aba.getLastRow() - 1, CAB_RASC.length).getValues().filter(function (r) {
      return r[RC.LOJA] && r[RC.FORN] && r[RC.ATU] instanceof Date && r[RC.ATU].getTime() >= limite;
    }).map(function (r) {
      return {
        loja: String(r[RC.LOJA]), forn: String(r[RC.FORN]).trim().toUpperCase(),
        ini: r[RC.INI] instanceof Date ? r[RC.INI].getTime() : r[RC.ATU].getTime(), ts: r[RC.ATU].getTime(),
        por: String(r[RC.POR] || ''), nQ: Number(r[RC.NQ]) || 0, nE: Number(r[RC.NE]) || 0, valor: Number(r[RC.VAL]) || 0,
        numero: r[RC.NUM] === '' ? '' : String(r[RC.NUM]), dados: String(r[RC.DADOS] || '')
      };
    });
  });
}

/** Loja: os rascunhos dela (com os itens), para continuar em qualquer aparelho. */
function rascunhosDaLoja_(lojaId) {
  var k = normalizarUsuario_(lojaId);
  return lerRascunhos_().filter(function (r) { return normalizarUsuario_(r.loja) === k; }).map(function (r) {
    var d = {}; try { d = JSON.parse(r.dados || '{}'); } catch (e) {}
    var itens = {};
    Object.keys(d.i || {}).forEach(function (id) { var x = d.i[id]; itens[id] = { q: Number(x[0]) || 0, e: x[1] === null || x[1] === undefined || x[1] === '' ? null : Number(x[1]) }; });
    return { forn: r.forn, ts: r.ts, numero: r.numero, obs: d.o || '', itens: itens };
  });
}

/** Equipe: só o resumo (quem, qual fornecedor, quantos itens, quando). */
function rascunhosResumo_() {
  return lerRascunhos_().map(function (r) {
    return { loja: r.loja, forn: r.forn, ini: r.ini, ts: r.ts, por: r.por, nQ: r.nQ, nE: r.nE, valor: r.valor, numero: r.numero };
  });
}

/**
 * A loja grava o rascunho enquanto digita.
 * d = { fornecedor, lojaAtiva, numero (se estiver alterando um pedido), obs, itens: [{ id, q, e }] }
 * Sem nenhum item → o rascunho é apagado.
 */
function salvarRascunho(passe, d) {
  var u = usuarioDoPasse_(passe);
  if (!u.ehLoja) return { ok: false };
  if (!lojaPodePedir_().pode) return { ok: true, fechado: true }; // dia fechado para a loja: não guarda rascunho
  d = d || {};
  var ctx = contextoLoja_(u, d.lojaAtiva);
  var forn = String(d.fornecedor || '').trim().toUpperCase();
  var produtos = {};
  lerProdutos_().forEach(function (p) { if (p.fornecedor === forn && visivelPara_(p, ctx.tipoLoja, ctx.numLoja)) produtos[p.id] = p; });
  if (!Object.keys(produtos).length) throw new Error('Fornecedor inválido para esta loja.');
  var mapa = {}, nQ = 0, nE = 0, valor = 0;
  (d.itens || []).forEach(function (it) {
    var p = produtos[it.id]; if (!p) return;
    var q = numeroOuNulo_(it.q), e = numeroOuNulo_(it.e);
    if ((q === null || q === 0) && e === null) return;
    if ((q || 0) > 99999 || (e || 0) > 999999) return;
    mapa[p.id] = [q || 0, e];
    if (q > 0) { nQ++; if (p.valor !== null && p.valor !== undefined) valor += p.valor * q; }
    if (e !== null) nE++;
  });
  var obs = textoSeguro_(String(d.obs || '').substring(0, 1000));
  var json = JSON.stringify({ i: mapa, o: obs });
  if (json.length > 45000) throw new Error('Rascunho grande demais.');
  var numero = String(d.numero || '').replace(/\D/g, '');
  var vazio = !nQ && !nE && !obs;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false }; // planilha ocupada: o site tenta de novo na próxima digitação
  var antes = _memo; _memo = null;
  try {
    var aba = abaRascunhosAbrir_(), ultima = aba.getLastRow(), agora = new Date(), alvo = normalizarUsuario_(ctx.id), linha = 0, ini = agora;
    var v = ultima > 1 ? aba.getRange(2, 1, ultima - 1, 2).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (normalizarUsuario_(v[i][0]) === alvo && String(v[i][1]).trim().toUpperCase() === forn) { linha = i + 2; break; }
    }
    if (vazio) { if (linha) aba.deleteRow(linha); SpreadsheetApp.flush(); return { ok: true, ts: agora.getTime(), apagado: true }; }
    if (linha) { var x = aba.getRange(linha, RC.INI + 1).getValue(); if (x instanceof Date) ini = x; }
    else linha = ultima + 1;
    aba.getRange(linha, 1, 1, CAB_RASC.length).setValues([[textoSeguro_(ctx.id), textoSeguro_(forn), ini, agora, textoSeguro_(u.nome), nQ, nE, Math.round(valor * 100) / 100, numero === '' ? '' : Number(numero), json]]);
    aba.getRange(linha, RC.INI + 1, 1, 2).setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange(linha, RC.VAL + 1).setNumberFormat('"R$" #,##0.00');
    SpreadsheetApp.flush();
    return { ok: true, ts: agora.getTime() };
  } finally {
    _memo = antes ? {} : null;
    try { CacheService.getScriptCache().remove(memChave_('rasc')); } catch (e) {} // o painel da equipe vê o rascunho novo na próxima consulta
    lock.releaseLock();
  }
}

/** Apaga o rascunho de uma loja × fornecedor (chamado depois que o pedido é gravado). */
function apagarRascunho_(lojaId, forn) {
  var aba = planilha_().getSheetByName(ABA_RASCUNHOS);
  if (!aba || aba.getLastRow() < 2) return;
  comTrava_(function () {
    var v = aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues(), alvo = normalizarUsuario_(lojaId), f = String(forn).trim().toUpperCase(), linhas = [];
    v.forEach(function (r, i) { if (normalizarUsuario_(r[0]) === alvo && String(r[1]).trim().toUpperCase() === f) linhas.push(i + 2); });
    if (linhas.length) apagarLinhas_(aba, linhas);
  });
}

/** ADM/EDITOR/LEITOR: abre o rascunho de uma loja para ver o que já foi digitado (estoque e quantidades). */
function verRascunho(passe, lojaId, forn) {
  var u = usuarioDoPasse_(passe);
  if (u.ehLoja) throw new Error('Somente a equipe pode ver o rascunho das lojas.');
  return comMemo_(function () {
    var k = normalizarUsuario_(lojaId), f = String(forn || '').trim().toUpperCase();
    var r = lerRascunhos_().filter(function (x) { return normalizarUsuario_(x.loja) === k && x.forn === f; })[0];
    if (!r) throw new Error('A loja não tem rascunho deste fornecedor (talvez já tenha enviado o pedido). Clique em Atualizar.');
    var d = {}; try { d = JSON.parse(r.dados || '{}'); } catch (e) {}
    var prods = {}; lerProdutos_().forEach(function (p) { prods[p.id] = p; });
    var itens = Object.keys(d.i || {}).map(function (id) {
      var p = prods[id] || { produto: id, unidade: '', tipo: '', valor: null, num: '' }, x = d.i[id];
      return { id: id, num: p.num || '', produto: p.produto, unidade: p.unidade, tipo: p.tipo, valor: p.valor, q: Number(x[0]) || 0, e: x[1] === null || x[1] === undefined ? null : Number(x[1]) };
    });
    return { loja: r.loja, forn: r.forn, ini: r.ini, ts: r.ts, por: r.por, numero: r.numero, obs: d.o || '', itens: itens };
  });
}

/** Equipe: só a lista de rascunhos (leve), para o site avisar quem começou a fazer pedido sem recarregar tudo. */
function rascunhosAgora(passe) {
  var u = usuarioDoPasse_(passe);
  if (u.ehLoja) return [];
  // VELOCIDADE: o painel da equipe pergunta a cada 1 min; a resposta fica 45 s na memória rápida (uma leitura serve a todos)
  var rapido = memLer_('rasc');
  if (rapido) return rapido;
  var lista = comMemo_(function () { return rascunhosResumo_(); });
  memGravar_('rasc', lista, 45);
  return lista;
}

// =====================================================================
// ROTINAS AUTOMÁTICAS (rodam sozinhas, sem ninguém abrir o site)
//   • Backup diário da planilha (3h)          • Arquivo dos pedidos antigos (3h)
//   • Lembrete às lojas que não pediram       • Lembrete de recebimento não confirmado
//   • Histórico de alterações (aba AUDITORIA) — este grava na hora, não depende de rotina
//
// COMO LIGAR (uma vez, pelo dono do sistema): no editor do Apps Script, execute a função  instalarAutomacoes
// Para desligar tudo: execute  removerAutomacoes.   Para ver o que os lembretes mandariam, SEM enviar: simularLembretes
// Cada execução fica registrada na aba AUTOMAÇÕES. Dias/horas dos lembretes: tela Parâmetros.
// =====================================================================
var ABA_AUDITORIA = 'AUDITORIA', ABA_AUTOMACOES = 'AUTOMAÇÕES', ABA_ARQUIVO = 'PEDIDOS ARQUIVO';

// ---------- histórico de alterações ----------
/** Registra quem fez o quê (nunca atrapalha a ação principal: se falhar, segue em frente). */
function auditar_(quem, acao, pedido, detalhe) {
  try {
    var ss = planilha_(), aba = ss.getSheetByName(ABA_AUDITORIA);
    if (!aba) { aba = ss.insertSheet(ABA_AUDITORIA); cabecalhoAzul_(aba, ['QUANDO', 'QUEM', 'O QUE FEZ', 'PEDIDO(S)', 'DETALHE']); aba.setColumnWidth(1, 140); aba.setColumnWidth(2, 260); aba.setColumnWidth(3, 220); aba.setColumnWidth(5, 420); }
    aba.appendRow([new Date(), textoSeguro_(quem), acao, String(pedido === null || pedido === undefined ? '' : pedido), textoSeguro_(String(detalhe || '').substring(0, 500))]);
  } catch (e) {}
}

// ---------- numeração protegida ----------
function ultimoNumeroGuardado_() { try { return Number(PropertiesService.getScriptProperties().getProperty('ULTIMO_PEDIDO')) || 0; } catch (e) { return 0; } }
function guardarUltimoNumero_(n) { try { if (Number(n) > ultimoNumeroGuardado_()) PropertiesService.getScriptProperties().setProperty('ULTIMO_PEDIDO', String(Number(n))); } catch (e) {} }

// ---------- pastas automáticas no Drive ----------
function pastaPorProp_(chave, nome) {
  var id = lerProp_(chave);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var nova = DriveApp.createFolder(nome);
  gravarProp_(chave, nova.getId());
  return nova;
}

// ---------- arquivo de pedidos antigos ----------
function diasArquivo_() { return Math.max(paramNum_('ARQUIVAR_APOS_DIAS'), paramNum_('DIAS_HISTORICO') + 30, 90); }
function abaArquivo_(criar) {
  var ss = planilha_(), aba = ss.getSheetByName(ABA_ARQUIVO);
  if (!aba && criar) { aba = ss.insertSheet(ABA_ARQUIVO); cabecalhoAzul_(aba, CAB_PEDIDOS); }
  return aba;
}
/** Linhas da aba PEDIDOS ARQUIVO (sem cabeçalho); vazio se ainda não existe. */
function valoresArquivo_() {
  return memo_('arquivo', function () {
    var aba = abaArquivo_(false);
    return aba && aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, CAB_PEDIDOS.length).getValues() : [];
  });
}
/**
 * Move para PEDIDOS ARQUIVO os pedidos com mais de ARQUIVAR_APOS_DIAS dias.
 * Segurança: primeiro copia para o arquivo e confere; só depois apaga da aba PEDIDOS.
 */
function arquivarPedidosAntigos_() {
  var corte = Date.now() - diasArquivo_() * 86400000, movidas = 0, pedidos = {};
  comTrava_(function () {
    var aba = abaPedidos_(), ultima = aba.getLastRow();
    if (ultima < 2) return;
    var v = aba.getRange(2, 1, ultima - 1, CAB_PEDIDOS.length).getValues(), antigas = [], linhas = [], maior = 0;
    v.forEach(function (r, i) {
      var n = Number(r[P.NUM]); if (n > maior) maior = n;
      if (r[P.NUM] !== '' && r[P.DATA] instanceof Date && r[P.DATA].getTime() < corte) { antigas.push(r); linhas.push(i + 2); pedidos[String(r[P.NUM])] = true; }
    });
    guardarUltimoNumero_(maior);
    if (!antigas.length) return;
    var arq = abaArquivo_(true), inicio = arq.getLastRow() + 1;
    arq.getRange(inicio, 1, antigas.length, CAB_PEDIDOS.length).setValues(antigas);
    arq.getRange(inicio, P.DATA + 1, antigas.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    arq.getRange(inicio, P.VU + 1, antigas.length, 2).setNumberFormat('"R$" #,##0.00');
    SpreadsheetApp.flush();
    if (arq.getLastRow() < inicio + antigas.length - 1) throw new Error('Arquivo não gravou todas as linhas — nada foi apagado.');
    apagarLinhas_(aba, linhas);
    movidas = antigas.length;
  });
  return movidas ? Object.keys(pedidos).length + ' pedido(s) (' + movidas + ' linhas) movidos para ' + ABA_ARQUIVO : 'nenhum pedido antigo para arquivar';
}

// ---------- backup ----------
function backupPlanilha_() {
  var pasta = pastaPorProp_('PASTA_BACKUPS_ID', 'Suprimentos — Backups da planilha (automático)');
  var nome = 'Backup BD_Pedido_Suprimentos ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH\'h\'mm');
  DriveApp.getFileById(CONFIG.PLANILHA_DADOS).makeCopy(nome, pasta);
  var manter = Math.max(2, paramNum_('BACKUP_MANTER')), arqs = [], it = pasta.getFiles();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf('Backup BD_Pedido_Suprimentos') === 0) arqs.push(f); }
  arqs.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  var apagados = 0;
  arqs.slice(manter).forEach(function (f) { try { f.setTrashed(true); apagados++; } catch (e) {} });
  return 'cópia "' + nome + '" criada' + (apagados ? ' · ' + apagados + ' antiga(s) apagada(s)' : '') + ' · guardadas: ' + Math.min(arqs.length, manter);
}

// ---------- lembretes por e-mail ----------
/** E-mail que recebe os avisos de uma loja: o login dela; loja extra (sem login) → o login pelo qual ela pede. */
function emailDaLoja_(l, todas) {
  if (!l.extra) return /@/.test(l.loja) ? String(l.loja).trim().toLowerCase() : '';
  var via = String(l.via || '').trim();
  if (/@/.test(via)) return via.toLowerCase();
  var n = parseInt(via, 10), dona = todas.filter(function (x) { return !x.extra && x.numLoja === n; })[0];
  return dona && /@/.test(dona.loja) ? String(dona.loja).trim().toLowerCase() : '';
}
function enviarAviso_(para, assunto, corpo) {
  MailApp.sendEmail({ to: para, subject: assunto, body: corpo, name: paramTxt_('EMAIL_REMETENTE_NOME') || 'Grupo Meu Prata', replyTo: remetenteEmail_() });
}
function resumoPara_() { return (paramTxt_('LEMBRETE_RESUMO_PARA').trim() || remetenteEmail_()); }

/** Lojas que ainda não fizeram o pedido da semana (por fornecedor). simular = true: só devolve o texto, não envia. */
function lembretePedidos_(simular) {
  return comMemo_(function () {
    var lojas = listaLojas_(), produtos = lerProdutos_(), ini = inicioSemanaServ_(new Date()).getTime();
    var fez = {};
    lerPedidos_(null).forEach(function (p) { if (p.status !== 'CANCELADO' && p.ts >= ini) fez[normalizarUsuario_(p.loja) + '|' + p.fornecedor] = true; });
    var porEmail = {}, faltando = [], emDia = [];
    lojas.forEach(function (l) {
      var forns = {};
      produtos.forEach(function (p) { if (visivelPara_(p, l.tipoLoja, l.numLoja)) forns[p.fornecedor] = true; });
      var faltam = Object.keys(forns).filter(function (f) { return !fez[normalizarUsuario_(l.loja) + '|' + f]; });
      if (!faltam.length) { emDia.push(l.nome); return; }
      faltando.push(l.nome + ': ' + faltam.join(', '));
      var email = emailDaLoja_(l, lojas);
      if (email) (porEmail[email] = porEmail[email] || []).push(l.nome + ' — falta: ' + faltam.join(', '));
    });
    var url = urlDoSistema_(), dest = Object.keys(porEmail);
    if (!simular) {
      if (MailApp.getRemainingDailyQuota() < dest.length + 2) throw new Error('Cota diária de e-mails insuficiente (' + MailApp.getRemainingDailyQuota() + ').');
      dest.forEach(function (email) {
        enviarAviso_(email, 'Lembrete: pedido de suprimentos desta semana',
          'Olá!\n\nAinda não recebemos o pedido de suprimentos desta semana:\n\n• ' + porEmail[email].join('\n• ')
          + '\n\nFaça o pedido pelo portal' + (url ? ': ' + url : '') + '\n\nSe já pediu por outro meio, avise Suprimentos respondendo este e-mail.\n\nObrigado,\n' + (paramTxt_('EMAIL_REMETENTE_NOME') || 'Grupo Meu Prata'));
      });
      enviarAviso_(resumoPara_(), 'Resumo dos pedidos da semana — ' + faltando.length + ' loja(s) com pedido faltando',
        'Lembrete enviado para ' + dest.length + ' e-mail(s) de loja.\n\nFALTANDO (' + faltando.length + '):\n' + (faltando.length ? '• ' + faltando.join('\n• ') : '(nenhuma)')
        + '\n\nEM DIA (' + emDia.length + '):\n' + (emDia.join(', ') || '(nenhuma)') + (url ? '\n\nPainel: ' + url : ''));
    }
    return (simular ? '[SIMULAÇÃO] ' : '') + faltando.length + ' loja(s) com pedido faltando · ' + dest.length + ' e-mail(s)' + (simular ? ' seriam enviados' : ' enviados')
      + (faltando.length ? ' → ' + faltando.slice(0, 40).join(' | ') : '');
  });
}

/** Lojas com pedido já entregue (pela data de entrega) sem confirmação de recebimento. */
function lembreteRecebimento_(simular) {
  return comMemo_(function () {
    var lojas = listaLojas_(), porLoja = {}, hoje = Date.now();
    lojas.forEach(function (l) { porLoja[normalizarUsuario_(l.loja)] = l; });
    var dataBrMs = function (s) { var m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59).getTime() : 0; };
    var porEmail = {}, lista = [];
    lerPedidos_(null).forEach(function (p) {
      if (p.status !== 'PEDIDO AO FORNECEDOR' || p.recebidoEm) return;
      var entrega = dataBrMs(p.entrega), enviado = dataBrMs(p.enviadoFornEm);
      // só cobra depois da data de entrega (ou 7 dias após o envio, se não houver data)
      if (!(entrega ? hoje > entrega : (enviado && hoje > enviado + 7 * 86400000))) return;
      var l = porLoja[normalizarUsuario_(p.loja)]; if (!l) return;
      var txt = l.nome + ' — pedido Nº ' + p.numero + ' (' + p.fornecedor + ')' + (p.entrega ? ', entrega prevista ' + p.entrega : '');
      lista.push(txt);
      var email = emailDaLoja_(l, lojas);
      if (email) (porEmail[email] = porEmail[email] || []).push(txt);
    });
    var url = urlDoSistema_(), dest = Object.keys(porEmail);
    if (!simular && lista.length) {
      if (MailApp.getRemainingDailyQuota() < dest.length + 2) throw new Error('Cota diária de e-mails insuficiente.');
      dest.forEach(function (email) {
        enviarAviso_(email, 'Confirme o recebimento do pedido de suprimentos',
          'Olá!\n\nO(s) pedido(s) abaixo já deveria(m) ter chegado e ainda está(ão) sem confirmação de recebimento:\n\n• ' + porEmail[email].join('\n• ')
          + '\n\nNo portal, abra "Meus pedidos" e clique em "Confirmar recebimento" (informe se chegou tudo, faltou algo ou não chegou)' + (url ? ':\n' + url : '.')
          + '\n\nObrigado,\n' + (paramTxt_('EMAIL_REMETENTE_NOME') || 'Grupo Meu Prata'));
      });
      enviarAviso_(resumoPara_(), 'Recebimentos pendentes — ' + lista.length + ' pedido(s) sem confirmação', 'Lembrete enviado para ' + dest.length + ' e-mail(s) de loja.\n\n• ' + lista.join('\n• ') + (url ? '\n\nPainel: ' + url : ''));
    }
    return (simular ? '[SIMULAÇÃO] ' : '') + lista.length + ' pedido(s) sem confirmação · ' + dest.length + ' e-mail(s)' + (simular ? ' seriam enviados' : ' enviados')
      + (lista.length ? ' → ' + lista.slice(0, 40).join(' | ') : '');
  });
}

// ---------- agenda ----------
/** "SÁBADO 11" → { dia: 6, hora: 11 } (segunda = 1 ... domingo = 7); "NÃO"/vazio → null */
function quandoParam_(chave) {
  var t = semAcento_(paramTxt_(chave));
  if (!t.trim() || /^\s*NAO/.test(t)) return null;
  var dias = ['SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO', 'DOMINGO'], dia = 0;
  dias.forEach(function (d, i) { if (t.indexOf(d) !== -1) dia = i + 1; });
  var h = t.match(/(\d{1,2})\s*(H|:|$)/), hora = h ? Number(h[1]) : 9;
  return dia ? { dia: dia, hora: Math.min(23, Math.max(0, hora)) } : null;
}
function registrarRotina_(tarefa, resultado, ok) {
  try {
    var ss = planilha_(), aba = ss.getSheetByName(ABA_AUTOMACOES);
    if (!aba) { aba = ss.insertSheet(ABA_AUTOMACOES); cabecalhoAzul_(aba, ['QUANDO', 'TAREFA', 'SITUAÇÃO', 'RESULTADO']); aba.setColumnWidth(1, 140); aba.setColumnWidth(2, 220); aba.setColumnWidth(4, 700); }
    aba.appendRow([new Date(), tarefa, ok ? 'OK' : 'ERRO', String(resultado || '').substring(0, 3000)]);
  } catch (e) {}
}
/** Roda a tarefa no máximo 1 vez por dia (anota nas Propriedades) e registra o resultado na aba AUTOMAÇÕES. */
function rodarUmaVezPorDia_(chave, tarefa, fn) {
  var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), prop = 'ROTINA_' + chave;
  if (lerProp_(prop) === hoje) return;
  gravarProp_(prop, hoje);
  try { registrarRotina_(tarefa, fn(), true); } catch (e) { registrarRotina_(tarefa, e.message, false); }
}

/** Chamada pelo gatilho de hora em hora (instalarAutomacoes). Decide o que é para fazer agora. */
function rotinaHora() {
  var agora = new Date(), tz = Session.getScriptTimeZone();
  var dia = Number(Utilities.formatDate(agora, tz, 'u')), hora = Number(Utilities.formatDate(agora, tz, 'H'));
  if (hora === 3) {
    rodarUmaVezPorDia_('BACKUP', 'Backup da planilha', backupPlanilha_);
    rodarUmaVezPorDia_('ARQUIVO', 'Arquivo de pedidos antigos', arquivarPedidosAntigos_);
    rodarUmaVezPorDia_('LIMPEZA', 'Limpeza de PDFs de envio', function () { limparEnvios_(); return 'feita'; });
  }
  var lp = quandoParam_('LEMBRETE_PEDIDO_QUANDO');
  if (lp && lp.dia === dia && lp.hora === hora) rodarUmaVezPorDia_('LEMBRETE_PEDIDO', 'Lembrete: lojas sem pedido', function () { return lembretePedidos_(false); });
  var lr = quandoParam_('LEMBRETE_RECEBIMENTO_QUANDO');
  if (lr && lr.dia === dia && lr.hora === hora) rodarUmaVezPorDia_('LEMBRETE_RECEB', 'Lembrete: recebimento não confirmado', function () { return lembreteRecebimento_(false); });
  // finalização da sexta: roda se já passou do horário combinado e ainda não rodou (não depende de acertar a hora exata)
  try { finalizarSeJaPassou_(); } catch (e) {}
}

// ---------- ligar / desligar / conferir (rodar no editor) ----------
function gatilhosRotina_() { return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'rotinaHora'; }); }

/** RODE NO EDITOR UMA VEZ: liga as rotinas automáticas (e pede as permissões necessárias). */
function instalarAutomacoes() {
  gatilhosRotina_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('rotinaHora').timeBased().everyHours(1).create();
  pastaPorProp_('PASTA_BACKUPS_ID', 'Suprimentos — Backups da planilha (automático)');
  var lp = quandoParam_('LEMBRETE_PEDIDO_QUANDO'), lr = quandoParam_('LEMBRETE_RECEBIMENTO_QUANDO');
  var txt = 'Automações LIGADAS. Backup e arquivo: todo dia às 3h. Lembrete de pedido: ' + (lp ? paramTxt_('LEMBRETE_PEDIDO_QUANDO') + 'h' : 'desligado')
    + '. Lembrete de recebimento: ' + (lr ? paramTxt_('LEMBRETE_RECEBIMENTO_QUANDO') + 'h' : 'desligado')
    + '. Finalizar pedidos entregues: ' + (quandoParam_('FINALIZAR_QUANDO') ? paramTxt_('FINALIZAR_QUANDO') + 'h' : 'desligado') + '. Os e-mails saem da conta ' + contaDoSistema_() + '.';
  registrarRotina_('Instalação das automações', txt, true);
  Logger.log('✔ ' + txt);
}
/** Desliga todas as rotinas automáticas. */
function removerAutomacoes() {
  var g = gatilhosRotina_(); g.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  registrarRotina_('Automações desligadas', g.length + ' gatilho(s) removido(s)', true);
  Logger.log('Automações desligadas (' + g.length + ' gatilho removido).');
}
/** Mostra o que os lembretes mandariam AGORA, sem enviar nada. */
function simularLembretes() {
  Logger.log(lembretePedidos_(true));
  Logger.log(lembreteRecebimento_(true));
  Logger.log('Finalizar na sexta: ' + finalizarEntregues_(true));
}
/** Faz agora um backup e o arquivo dos pedidos antigos (teste manual). */
function rodarBackupEArquivoAgora() {
  Logger.log('Backup: ' + backupPlanilha_());
  Logger.log('Arquivo: ' + arquivarPedidosAntigos_());
}

/** Site (ADM/EDITOR): situação das automações + últimas execuções, para a tela Parâmetros. */
function automacoesStatus(passe) {
  exigirEquipe_(passe);
  var ligado = false; try { ligado = gatilhosRotina_().length > 0; } catch (e) {}
  var aba = planilha_().getSheetByName(ABA_AUTOMACOES), ultimas = [];
  if (aba && aba.getLastRow() > 1) {
    var n = Math.min(12, aba.getLastRow() - 1);
    ultimas = aba.getRange(aba.getLastRow() - n + 1, 1, n, 4).getValues().reverse().map(function (r) {
      return { quando: dataTexto_(r[0]), tarefa: String(r[1]), ok: String(r[2]) === 'OK', resultado: String(r[3]).substring(0, 400) };
    });
  }
  var arq = abaArquivo_(false);
  return { ligado: ligado, ultimas: ultimas, lembretePedido: paramTxt_('LEMBRETE_PEDIDO_QUANDO'), lembreteReceb: paramTxt_('LEMBRETE_RECEBIMENTO_QUANDO'), finalizar: paramTxt_('FINALIZAR_QUANDO'),
    arquivarApos: diasArquivo_(), noArquivo: arq ? Math.max(0, arq.getLastRow() - 1) : 0 };
}
