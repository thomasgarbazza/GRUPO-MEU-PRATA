// =====================================================================
// PORTAL DE PROMOÇÕES — GRUPO MEU PRATA / REDE FRUTI
// Ações (folheto impresso, digital, especiais, Scanntech, Mercafácil), itens,
// conflitos de preço e placas. Login único (SSO) igual aos demais portais.
//
// Planilhas:
//   DADOS  = 01. NOVO FOLHETO DE PROMOÇÕES (abas ACOES, PROMOCOES, CADASTROS)
//   LOGIN  = planilha central da aba LOGIN (a mesma de todos os portais)
//
// Configuração obrigatória (engrenagem → Propriedades do script):
//   SSO_CHAVE = a mesma chave dos outros portais
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================
var VERSAO_PORTAL = 'Versão 02/12 · nome Folheto';
var ID_PLANILHA_DADOS = 'COLE_AQUI_O_ID_DA_PLANILHA_DE_PROMOCOES';
var ID_PLANILHA_LOGIN = 'COLE_AQUI_O_ID_DA_PLANILHA_DE_LOGIN';

// ACESSOS: o login é o central, mas o que cada pessoa pode fazer NESTE portal fica na aba
// "ACESSOS PORTAL" da planilha de promoções (A USUÁRIO · B PERFIL · C NOME DO COMPRADOR · D ATIVO · E OBSERVAÇÃO).
// Quem não está na aba não entra. Quem tem nível 0 (ADM) na aba LOGIN central entra sempre como ADM.
var ABA_ACESSOS = 'ACESSOS PORTAL';
var PERFIS = ['ADM', 'GERENTE', 'COMPRADOR', 'MARKETING', 'CONSULTA'];
// o que cada perfil pode fazer
var PERMISSOES = {
  ADM:       { acoes: true,  itensTodos: true,  itensProprios: true,  aprovar: true,  placas: true,  dashboard: true },
  GERENTE:   { acoes: true,  itensTodos: true,  itensProprios: true,  aprovar: true,  placas: true,  dashboard: true },
  COMPRADOR: { acoes: false, itensTodos: false, itensProprios: true,  aprovar: false, placas: false, dashboard: false },
  MARKETING: { acoes: false, itensTodos: false, itensProprios: false, aprovar: false, placas: true,  dashboard: false },
  CONSULTA:  { acoes: false, itensTodos: false, itensProprios: false, aprovar: false, placas: false, dashboard: false }
};
// Comprador só lança/edita itens em ações com estes status (ações "em aberto")
var STATUS_ACAO_ABERTA = ['EM MONTAGEM'];

// BASE DE PRODUTOS (opcional): planilha com a descrição padrão de placa por código (gerador de placas).
// Preencha o ID e os nomes das colunas para o código já trazer os dados. Vazio = usa só o histórico de promoções.
// Ligada à planilha BASE PLACAS PROMOCIONAIS (a do Gerador de Placas):
//   aba PRODUTOS   = cadastro do sistema (código, EAN, descrição CISS, preço de venda, custo)
//   aba DESCRIÇÕES = nome que sai na placa, por código interno
var BASE_PRODUTOS = {
  idPlanilha: 'COLE_AQUI_O_ID_DA_PLANILHA_DO_GERADOR_DE_PLACAS',
  abaProdutos: 'PRODUTOS',
  prodCodigo: 'Cód. SubProd.', prodEan: 'Cód. Barras', prodDescricao: 'Descrição Produto', prodPreco: 'R$ VENDA CISS', prodCusto: 'CUSTO GER.',
  abaDescricoes: 'DESCRIÇÕES',
  descCodigo: 'CÓD. INTERNO', descNomePlaca: 'NOME NA PLACA'
};

// Itens carregados na abertura do portal: ações que terminaram há no máximo este número de dias
// (as mais antigas aparecem na tela "Histórico do produto", que busca na planilha toda).
var DIAS_HISTORICO_CARREGADO = 60;

var ABA_ACOES = 'ACOES';
var ABA_ITENS = 'PROMOCOES';
var ABA_CADASTROS = 'CADASTROS';

var SSO_VALIDADE_HORAS = 8;

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  template.versao = VERSAO_PORTAL;

  var pagina = template.evaluate()
      .setTitle('Folheto - Portal de Promoções')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// Abre cada planilha UMA vez por operação e tenta de novo se o Google recusar.
// Com várias pessoas usando ao mesmo tempo, o Google às vezes responde "Você não tem permissão para acessar o
// documento solicitado" ou "Falha no serviço Planilhas" numa abertura e aceita na seguinte: é passageiro.
var PLANILHAS_ABERTAS_ = {};
function abrirPlanilha_(id) {
  if (PLANILHAS_ABERTAS_[id]) return PLANILHAS_ABERTAS_[id];
  var ultimo = null;
  for (var tentativa = 0; tentativa < 4; tentativa++) {
    try { PLANILHAS_ABERTAS_[id] = SpreadsheetApp.openById(id); return PLANILHAS_ABERTAS_[id]; }
    catch (erro) { ultimo = erro; Utilities.sleep(600 * (tentativa + 1)); }
  }
  throw new Error('O Google não deixou abrir a planilha agora (' + (ultimo && ultimo.message ? ultimo.message : ultimo) + '). Tente de novo em instantes.');
}
function planilhaDados_() { return abrirPlanilha_(ID_PLANILHA_DADOS); }
function planilhaLogin_() { return abrirPlanilha_(ID_PLANILHA_LOGIN); }

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon) — padrão de todos os projetos
// =====================================================================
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
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN ÚNICO (SSO) — igual aos demais portais
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarHashSHA256_(texto) {
  if (!texto) return '';
  var rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  var txt = '';
  for (var i = 0; i < rawHash.length; i++) {
    var byte = rawHash[i];
    if (byte < 0) byte += 256;
    var byteStr = byte.toString(16);
    if (byteStr.length == 1) byteStr = '0' + byteStr;
    txt += byteStr;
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
    if (!textosIguais_(esperada, partes[1])) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar). Com "Encode" o login único para de funcionar.
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

function textosIguais_(a, b) {
  a = (a || '').toString(); b = (b || '').toString();
  if (a.length !== b.length) return false;
  var dif = 0;
  for (var i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function ssoConfigurado_() {
  try { getChaveSSO_(); return true; } catch (erro) { return false; }
}

// ---------- proteção contra tentativas de senha ----------
var MAX_TENTATIVAS_SENHA = 5;
var BLOQUEIO_MINUTOS = 15;
var MSG_BLOQUEIO = 'Muitas tentativas com senha errada. Aguarde ' + BLOQUEIO_MINUTOS + ' minutos e tente de novo.';

function chaveTentativas_(usuario) {
  return 'tentativas_' + Utilities.base64EncodeWebSafe(normalizarUsuario(usuario || '')).substring(0, 200);
}
function bloqueadoPorTentativas_(usuario) {
  try { return Number(CacheService.getScriptCache().get(chaveTentativas_(usuario)) || 0) >= MAX_TENTATIVAS_SENHA; }
  catch (erro) { return false; }
}
function registrarErroSenha_(usuario) {
  try {
    var cache = CacheService.getScriptCache(), chave = chaveTentativas_(usuario);
    cache.put(chave, String(Number(cache.get(chave) || 0) + 1), BLOQUEIO_MINUTOS * 60);
  } catch (erro) {}
}
function limparTentativas_(usuario) {
  try { CacheService.getScriptCache().remove(chaveTentativas_(usuario)); } catch (erro) {}
}

function converterSenhaParaHash_(usuario, senhaDigitada) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) return;
  try {
    var aba = planilhaLogin_().getSheetByName('LOGIN');
    if (!aba) return;
    var dados = aba.getDataRange().getValues(), busca = normalizarUsuario(usuario);
    for (var i = 1; i < dados.length; i++) {
      if (!dados[i][COL_LOGIN_USUARIO] || normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) !== busca) continue;
      var salva = (dados[i][COL_LOGIN_SENHA] || '').toString().trim();
      if (salva && !pareceHash_(salva) && salva === senhaDigitada.toString().trim()) {
        aba.getRange(i + 1, COL_LOGIN_SENHA + 1).setValue(gerarHashSHA256_(senhaDigitada));
      }
      return;
    }
  } catch (erro) {
    Logger.log('Senha não convertida para hash: ' + erro.message);
  } finally {
    trava.releaseLock();
  }
}

// ---------- manter conectado (senha 1x por dia) ----------
function assinarDia_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSSO_() + '|manter-conectado'));
}
function marcaDaSenha_(senha) {
  return assinarDia_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim()).substring(0, 16);
}
function gerarTokenDia_(linha) {
  var agora = new Date();
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss").split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

function retomarSessao(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || !textosIguais_(assinarDia_(partes[0]), partes[1])) return { sucesso: false };
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };
    aplicarTrocaAprovada_(dados.u);
    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false };
    return montarSessao_(linha, true);
  } catch (erro) {
    return { sucesso: false };
  }
}

function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null;
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

// ---------- aba LOGIN (planilha central) ----------
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

function normalizarUsuario(usuario) {
  return (usuario === null || usuario === undefined ? '' : usuario).toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Procura primeiro na aba LOGIN (usuários padrão). Se não achar, procura nos USUÁRIOS EXTERNOS.
// Se o mesmo login existir nas duas abas, vale o da LOGIN.
function buscarUsuarioLogin_(usuario) {
  var usuarioBusca = normalizarUsuario(usuario);
  if (!usuarioBusca) return null;
  var aba = planilhaLogin_().getSheetByName("LOGIN");
  if (aba) {
    var dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === usuarioBusca) {
        return { nome: dados[i][COL_LOGIN_USUARIO].toString().trim(), senha: dados[i][COL_LOGIN_SENHA], nivel: dados[i][COL_LOGIN_NIVEL] };
      }
    }
  }
  return buscarExterno_(usuarioBusca);
}

// =====================================================================
// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
// Ficam na aba USUARIOS EXTERNOS da planilha central de login:
//   A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO) · E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS
// Este projeto SÓ LÊ essa aba (nunca grava nela nem na LOGIN).
// O externo entra aqui só se ATIVO = SIM e a coluna G tiver o ID deste projeto; entra sempre como CONSULTA e nunca é ADM.
// =====================================================================
// Cole aqui o link publicado deste projeto (o que termina em /exec), do jeito que está no Portal de Links, ou só o ID
// (o trecho entre /s/ e /exec). Vazio = o portal usa o endereço da própria implantação como reserva.
var ID_IMPLANTACAO_PROJETO = '';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
var PERFIL_DO_EXTERNO = 'CONSULTA';   // decisão de 26/11: o externo entra sempre só como consulta
var CACHE_LOGIN_SEGUNDOS = 300;       // memória rápida de quem é a pessoa do passe: no máximo 5 minutos

function idDesteProjeto_() {
  var texto = (ID_IMPLANTACAO_PROJETO || '').toString().trim();
  var m = /\/s\/([^\/\s]+)/.exec(texto);
  if (m) return m[1];
  if (texto) return texto;
  try { var k = /\/s\/([^\/\s]+)/.exec(ScriptApp.getService().getUrl() || ''); return k ? k[1] : ''; } catch (erro) { return ''; }
}

// Lista dos externos. Se a aba não existir ou a planilha central não responder, devolve lista vazia:
// o portal continua funcionando normalmente para os usuários padrão.
function lerExternos_() {
  try {
    var aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS);
    if (!aba || aba.getLastRow() < 2) return [];
    var v = aba.getDataRange().getValues(), lista = [];
    for (var i = 1; i < v.length; i++) {
      var login = (v[i][0] === null || v[i][0] === undefined ? '' : v[i][0]).toString().trim();
      if (!login) continue;
      lista.push({ usuario: login, senha: (v[i][1] || '').toString().trim(), nome: (v[i][2] || '').toString().trim(),
        ativo: statusPedido_(v[i][3]) === 'SIM', projetos: (v[i][6] || '').toString().split(/\s+/).filter(function (x) { return x; }) });
    }
    return lista;
  } catch (erro) {
    Logger.log('Aba ' + ABA_EXTERNOS + ' não lida: ' + erro.message);
    return [];
  }
}
// { entra: true/false, motivo: 'texto' }
function situacaoExterno_(e, idProjeto) {
  if (!e.ativo) return { entra: false, motivo: 'está desativado (coluna D diferente de SIM)' };
  if (!pareceHash_(e.senha)) return { entra: false, motivo: 'a senha da coluna B não está em hash' };
  if (!idProjeto) return { entra: false, motivo: 'o ID deste projeto não está configurado (constante ID_IMPLANTACAO_PROJETO)' };
  if (e.projetos.indexOf(idProjeto) === -1) return { entra: false, motivo: 'este projeto não está na coluna G (PROJETOS LIBERADOS) dele' };
  return { entra: true, motivo: 'ativo e com este projeto liberado' };
}
function buscarExterno_(usuarioNormalizado) {
  var lista = lerExternos_(), id = idDesteProjeto_();
  for (var i = 0; i < lista.length; i++) {
    if (normalizarUsuario(lista[i].usuario) !== usuarioNormalizado) continue;
    if (!situacaoExterno_(lista[i], id).entra) return null;
    // nível 999 = nunca é ADM, não importa o que estiver escrito na planilha
    return { nome: lista[i].usuario, senha: lista[i].senha, nivel: 999, externo: true, nomeExibicao: lista[i].nome };
  }
  return null;
}

// Rode no editor para MEDIR onde o portal gasta tempo (em milissegundos). Não grava nada.
function medirDesempenho() {
  var t0 = new Date().getTime(), ultimo = t0, linhas = [];
  var passo = function (nome, fn) { var r; try { r = fn(); } catch (erro) { r = 'ERRO: ' + erro.message; } var agora = new Date().getTime(); linhas.push((agora - ultimo) + ' ms · ' + nome + (r !== undefined ? ' · ' + r : '')); ultimo = agora; };
  passo('abrir a planilha central e ler a aba LOGIN', function () { return (planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues().length - 1) + ' usuários'; });
  passo('ler a aba USUARIOS EXTERNOS', function () { return lerExternos_().length + ' externos'; });
  passo('abrir a planilha de promoções e ler ACESSOS PORTAL', function () { var a = abaAcessos_(false); return a ? (a.getLastRow() - 1) + ' acessos' : 'aba não existe'; });
  passo('ler a aba ACOES', function () { return lerAcoes_().length + ' ações'; });
  passo('ler a aba PROMOCOES inteira', function () { var t = lerAba_(ABA_ITENS); return (t.valores.length - 1) + ' itens × ' + t.ncol + ' colunas'; });
  passo('reler 1 linha da PROMOCOES (o que as gravações fazem agora)', function () { var a = planilhaDados_().getSheetByName(ABA_ITENS); relerLinhas_(a, [a.getLastRow()]); });
  passo('ler CADASTROS', function () { lerCadastros_(); });
  passo('ler Scanntech e Mercafácil', function () { return lerCanais_('2000-01-01').length + ' promoções'; });
  passo('abrir a base de produtos (Gerador de Placas) e ler PRODUTOS', function () { var a = abrirPlanilha_(BASE_PRODUTOS.idPlanilha).getSheetByName(BASE_PRODUTOS.abaProdutos); return a ? (a.getDataRange().getValues().length - 1) + ' produtos' : 'aba não existe'; });
  passo('ler as fotos dos usuários (pasta do Drive)', function () { return lerFotosOrganograma_().length + ' fotos'; });
  linhas.forEach(function (l) { Logger.log(l); });
  Logger.log('TOTAL: ' + (new Date().getTime() - t0) + ' ms');
}

// Rode no editor: lista os externos e diz, para cada um, se entra neste projeto e por quê.
function conferirExternos() {
  var id = idDesteProjeto_(), lista = lerExternos_();
  Logger.log('ID deste projeto: ' + (id || 'NÃO ENCONTRADO: preencha a constante ID_IMPLANTACAO_PROJETO') + (ID_IMPLANTACAO_PROJETO ? ' (da constante)' : ' (da própria implantação; preencha a constante para garantir)'));
  var abaLogin = planilhaLogin_().getSheetByName('LOGIN'), padrao = {};
  if (abaLogin) abaLogin.getDataRange().getValues().forEach(function (l, i) { if (i && l[COL_LOGIN_USUARIO]) padrao[normalizarUsuario(l[COL_LOGIN_USUARIO])] = true; });
  if (!lista.length) { Logger.log('Nenhum externo: a aba "' + ABA_EXTERNOS + '" não existe, está vazia ou não pôde ser lida.'); return; }
  Logger.log(lista.length + ' externo(s) na aba ' + ABA_EXTERNOS + ':');
  lista.forEach(function (e) {
    var s = situacaoExterno_(e, id);
    var repetido = padrao[normalizarUsuario(e.usuario)] ? ' ATENÇÃO: o mesmo login existe na aba LOGIN, e vale o da LOGIN.' : '';
    Logger.log((s.entra ? 'ENTRA     ' : 'NÃO ENTRA ') + e.usuario + (e.nome ? ' (' + e.nome + ')' : '') + ': ' + s.motivo + (s.entra ? ' · perfil ' + PERFIL_DO_EXTERNO : '') + '.' + repetido);
  });
}

function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

// ---------- aba ACESSOS PORTAL (perfil de cada pessoa neste portal) ----------
function abaAcessos_(criar) {
  var planilha = planilhaDados_();
  var aba = planilha.getSheetByName(ABA_ACESSOS);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_ACESSOS);
    aba.getRange(1, 1, 1, 5).setValues([['USUÁRIO', 'PERFIL', 'NOME DO COMPRADOR', 'ATIVO', 'OBSERVAÇÃO']])
      .setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#0B2545');
    aba.setFrozenRows(1);
    aba.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PERFIS, true).setAllowInvalid(false).build());
    aba.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO'], true).setAllowInvalid(false).build());
    var regraComprador = planilha.getSheetByName(ABA_CADASTROS);
    if (regraComprador) {
      aba.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInRange(regraComprador.getRange('H2:H200'), true).setAllowInvalid(true).build());
    }
    aba.setColumnWidths(1, 1, 220); aba.setColumnWidths(2, 1, 120); aba.setColumnWidths(3, 1, 170); aba.setColumnWidths(4, 1, 70); aba.setColumnWidths(5, 1, 320);
    aba.getRange('G1:G8').setValues([['COMO USAR'], ['USUÁRIO = igual à coluna A da aba LOGIN central.'], ['ADM e GERENTE: criam ações, editam todos os itens, aprovam e veem o Dashboard.'],
      ['COMPRADOR: lança e edita só os itens com o nome da coluna C, em ações EM MONTAGEM.'], ['MARKETING: vê tudo, imprime placas e marca como impressas.'],
      ['CONSULTA: só vê.'], ['ATIVO = NÃO bloqueia a entrada sem apagar a linha.'], ['Quem não está aqui não entra (ADM do LOGIN central entra sempre).']]);
    aba.getRange('G1').setFontWeight('bold');
  }
  // coluna F (autorização para criar e editar ações): criada também nas abas antigas
  if (aba && !aba.getRange(1, 6).getValue()) {
    try {
      aba.getRange(1, 6).setValue('PODE CRIAR AÇÃO').setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#0B2545');
      aba.getRange('F2:F').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO'], true).setAllowInvalid(false).build());
    } catch (erro) {}
  }
  return aba;
}

// { perfil, comprador, criaAcao } ou null (sem acesso)
function perfilDe_(linhaLogin) {
  if (!linhaLogin) return null;
  // externo: sempre só consulta, mesmo que alguém o inclua na aba ACESSOS PORTAL
  if (linhaLogin.externo) return { perfil: PERFIL_DO_EXTERNO, comprador: '', criaAcao: false, externo: true };
  var aba = abaAcessos_(false);
  if (aba) {
    var dados = aba.getDataRange().getValues(), busca = normalizarUsuario(linhaLogin.nome);
    for (var i = 1; i < dados.length; i++) {
      if (!dados[i][0] || normalizarUsuario(dados[i][0]) !== busca) continue;
      var perfil = statusPedido_(dados[i][1]);
      var ativo = statusPedido_(dados[i][3]);
      if (ativo === 'NAO') return null;
      if (PERFIS.indexOf(perfil) === -1) perfil = 'CONSULTA';
      return { perfil: perfil, comprador: (dados[i][2] || '').toString().trim().toUpperCase(), criaAcao: statusPedido_(dados[i][5]) === 'SIM' };
    }
  }
  if (lerNivel_(linhaLogin.nivel) === 0) return { perfil: 'ADM', comprador: '' };
  return null;
}

// permissões do perfil + autorização individual (coluna F da aba de acessos) para criar e editar ações
function permissoes_(p) {
  if (!p) return null;
  var base = PERMISSOES[p.perfil] || PERMISSOES.CONSULTA, perm = {};
  for (var k in base) perm[k] = base[k];
  if (p.criaAcao) perm.acoes = true;
  return perm;
}

// Quem é a pessoa do passe. A assinatura do passe é conferida em TODA chamada; o que fica guardado por até
// 5 minutos é só a consulta à planilha central (nome, nível e se é externo; a senha nunca vai para a memória).
// Por isso desativar um externo, ou tirar este projeto dele, passa a valer em até 5 minutos, mesmo para quem já está dentro.
function chaveCacheLogin_(usuario) { return 'quem_' + Utilities.base64EncodeWebSafe(normalizarUsuario(usuario)).substring(0, 200); }
function loginDoPasse_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) return null;
  var cache = null, chave = chaveCacheLogin_(usuario);
  try {
    cache = CacheService.getScriptCache();
    var guardado = cache.get(chave);
    if (guardado) { var o = JSON.parse(guardado); return o && o.nome ? o : null; }
  } catch (erro) {}
  var linha = buscarUsuarioLogin_(usuario);
  try {
    if (cache) cache.put(chave, JSON.stringify(linha ? { nome: linha.nome, nivel: lerNivel_(linha.nivel), externo: !!linha.externo, nomeExibicao: linha.nomeExibicao || '' } : {}),
      linha ? CACHE_LOGIN_SEGUNDOS : 60);
  } catch (erro) {}
  return linha;
}

var MSG_SEM_ACESSO = "Seu usuário ainda não tem acesso ao Folheto - Portal de Promoções. Peça ao ADM para incluir você na aba ACESSOS PORTAL.";

// comDados = true: junta os dados da abertura na mesma resposta (login com senha e "manter conectado")
function montarSessao_(linha, comDados) {
  var p = perfilDe_(linha);
  if (!p) return { sucesso: false, semAcesso: true, mensagem: MSG_SEM_ACESSO };
  // o ADM cria a aba de acessos na primeira entrada, já com ele mesmo
  if (p.perfil === 'ADM' && !abaAcessos_(false)) {
    try { abaAcessos_(true).appendRow([textoSeguro_(linha.nome), 'ADM', '', 'SIM', 'Criado automaticamente na 1ª entrada']); } catch (erro) {}
  }
  var token = "", tokenErro = "";
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }
  var tokenDia = "";
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  return {
    sucesso: true,
    usuario: linha.nome,
    nomeReal: linha.nomeExibicao || '',   // externo: o NOME da coluna C, para o "Olá"
    externo: !!linha.externo,
    foto: fotoDoUsuario_(linha.nome), // foto da pasta do Drive (vazio = o portal mostra as iniciais)
    perfil: p.perfil,
    comprador: p.comprador,
    permissoes: permissoes_(p),
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro,
    dados: comDados && token ? dadosSeguros_(linha, p) : null
  };
}
// se os dados falharem, o login não falha: a tela busca os dados de novo sozinha
function dadosSeguros_(linha, p) { try { return dadosPortal_(linha, p); } catch (erro) { return null; } }

// Rode UMA vez no editor para criar a aba ACESSOS PORTAL (o ADM também a cria ao entrar pela 1ª vez).
function criarAbaAcessos() {
  var aba = abaAcessos_(true);
  Logger.log('Aba "' + ABA_ACESSOS + '" pronta: ' + (aba.getLastRow() - 1) + ' usuário(s).');
}

function realizarLogin(usuario, senha) {
  usuario = (usuario || '').toString().trim();
  senha = (senha || '').toString();
  if (!usuario || !senha) return { sucesso: false, mensagem: "Preencha usuário e senha." };
  if (usuario.length > 200 || senha.length > 200) return { sucesso: false, mensagem: "Usuário ou senha incorretos." };
  if (!planilhaLogin_().getSheetByName("LOGIN")) return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };
  aplicarTrocaAprovada_(usuario);
  var linha = buscarUsuarioLogin_(usuario);
  // externo: a senha só vale se a coluna B for um hash (nunca texto puro), e este projeto nunca grava na aba dele
  if (!linha || (linha.externo && !pareceHash_((linha.senha || '').toString().trim())) || !senhaConfere_(senha, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: "Usuário ou senha incorretos." };
  }
  limparTentativas_(usuario);
  try { CacheService.getScriptCache().remove(chaveCacheLogin_(linha.nome)); } catch (erroCache) {}
  if (!linha.externo && !pareceHash_((linha.senha || '').toString().trim())) converterSenhaParaHash_(linha.nome, senha);
  registrarHistorico_(linha.nome);
  return montarSessao_(linha, true);
}

// histórico de acesso fica na planilha de dados deste portal
function registrarHistorico_(usuario) {
  try {
    var planilha = planilhaDados_();
    var abaHist = planilha.getSheetByName("HISTORICO DE ACESSO");
    if (!abaHist) {
      abaHist = planilha.insertSheet("HISTORICO DE ACESSO");
      abaHist.appendRow(["USUÁRIO", "DATA", "HORA"]);
    }
    var agora = new Date();
    abaHist.appendRow([textoSeguro_(usuario), Utilities.formatDate(agora, Session.getScriptTimeZone(), "dd/MM/yyyy"),
      Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss")]);
  } catch (erro) {}
}

// ---------- troca de senha por solicitação (na planilha central do LOGIN) ----------
var ABA_SOLICITACOES_SENHA = 'SOLICITACOES SENHA';

function colunaDataTrocaSenha_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL || c === COL_LOGIN_USUARIO) continue;
    var t = (titulos[c] || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    if (/ALTERA|TROCA|ATUALIZA/.test(t)) return c + 1;
  }
  return 0;
}

function abaSolicitacoesSenha_(criar) {
  var planilha = planilhaLogin_();
  var aba = planilha.getSheetByName(ABA_SOLICITACOES_SENHA);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_SOLICITACOES_SENHA);
    aba.appendRow(['DATA DO PEDIDO', 'USUÁRIO', 'NOVA SENHA (HASH)', 'STATUS', 'DATA DA DECISÃO']);
    aba.getRange('A1:E1').setFontWeight('bold');
    aba.setFrozenRows(1);
    aba.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build());
  }
  return aba;
}

function agoraTexto_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss"); }

function statusPedido_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha || !senhaConfere_(senhaAtual, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: "A senha atual está incorreta." };
  }
  limparTentativas_(usuario);
  if (linha.externo) return { sucesso: false, mensagem: "Seu acesso é externo: a senha é trocada pelo ADM no Portal de Links." };
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 6) return { sucesso: false, mensagem: "A nova senha precisa ter pelo menos 6 caracteres." };
  if (nova.length > 100) return { sucesso: false, mensagem: "A nova senha pode ter até 100 caracteres." };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: "A nova senha é igual à atual." };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = abaSolicitacoesSenha_(true);
    var dados = aba.getDataRange().getValues();
    var usuarioBusca = normalizarUsuario(linha.nome);
    var novoHash = gerarHashSHA256_(nova);
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'PENDENTE') {
        aba.getRange(i + 1, 1, 1, 3).setValues([[agoraTexto_(), textoSeguro_(linha.nome), novoHash]]);
        return { sucesso: true, mensagem: "Solicitação atualizada. A nova senha passa a valer depois de aprovada." };
      }
    }
    aba.appendRow([agoraTexto_(), textoSeguro_(linha.nome), novoHash, 'PENDENTE', '']);
    return { sucesso: true, mensagem: "Solicitação enviada. A nova senha passa a valer depois de aprovada." };
  } finally {
    trava.releaseLock();
  }
}

function aplicarTrocaAprovada_(usuario) {
  try {
    var aba = abaSolicitacoesSenha_(false);
    if (!aba) return;
    var dados = aba.getDataRange().getValues();
    var usuarioBusca = normalizarUsuario(usuario);
    var aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;
    var ultima = aprovadas[aprovadas.length - 1];
    var novoHash = (dados[ultima][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;
    var abaLogin = planilhaLogin_().getSheetByName("LOGIN");
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaLogin.getRange(j + 1, colData).setValue(agoraTexto_());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// =====================================================================
// DADOS DAS PROMOÇÕES
// As colunas são achadas pelo NOME do cabeçalho (linha 1), não pela letra.
// Colunas com fórmula na linha 2 são calculadas: o portal nunca escreve nelas,
// só copia a fórmula para as linhas novas.
// =====================================================================
var CAMPOS_ACAO = {
  id: 'ID_ACAO', tipo: 'TIPO_ACAO', numero: 'NUMERO', nome: 'NOME_TEMA', bandeira: 'BANDEIRA', lojas: 'LOJAS',
  inicio: 'INICIO', fim: 'FIM', status: 'STATUS', obs: 'OBSERVACAO',
  posFrente: 'POSICOES_FRENTE', posVerso: 'POSICOES_VERSO', // quantas posições (fotos) o folheto tem em cada lado
  layFrente: 'LINHAS_FRENTE', layVerso: 'LINHAS_VERSO'      // produtos por linha na boneca, ex.: "4, 5, 5" (vazio = automático)
};
var CAMPOS_ITEM = {
  id: 'ID_ITEM', acao: 'ID_ACAO', cod: 'COD_INTERNO', ciss: 'DESCRICAO_CISS', encarte: 'DESCRICAO_ENCARTE', sabores: 'SABORES_FRAGRANCIAS',
  fornecedor: 'FORNECEDOR', comprador: 'COMPRADOR', tipoNeg: 'TIPO_NEGOCIACAO', detNeg: 'DETALHE_NEGOCIACAO',
  custoNota: 'CUSTO_NOTA', custoImp: 'CUSTO_IMPOSTOS', custoFinal: 'CUSTO_FINAL', precoDe: 'PRECO_DE', precoClube: 'PRECO_CLUBE',
  precoMP: 'PRECO_VENDA_MP', precoRF: 'PRECO_VENDA_RF', posicao: 'POSICAO', linha: 'LINHA', box: 'BOX', disparo: 'DISPARO_MSG',
  dataPedido: 'DATA_PEDIDO', status: 'STATUS_ITEM', placa: 'PLACA', obs: 'OBSERVACAO', vinculo: 'VINCULO', origem: 'ORIGEM',
  posNum: 'POSICAO_NUM', // número da posição no folheto (o lado fica em POSICAO)
  grupo: 'GRUPO_FOLHETO' // vínculo: itens com o mesmo código aqui ocupam 1 posição só no folheto
};
var CAMPOS_NUMERO = ['cod', 'custoNota', 'custoImp', 'custoFinal', 'precoDe', 'precoClube', 'precoMP', 'precoRF', 'numero', 'posFrente', 'posVerso', 'posNum'];
var CAMPOS_DATA = ['inicio', 'fim', 'dataPedido'];

// Depois de gravar, relê SÓ as linhas mexidas (e o cabeçalho), em vez da aba inteira.
// linhasPlanilha = números das linhas na planilha (a linha 2 é o primeiro item). Devolve um "tab" enxuto;
// use t.indice(linhaDaPlanilha) no lugar do índice em linhaParaObjeto_.
function relerLinhas_(aba, linhasPlanilha) {
  var ncol = aba.getLastColumn(), min = Math.min.apply(null, linhasPlanilha), max = Math.max.apply(null, linhasPlanilha);
  var cab = aba.getRange(1, 1, 1, ncol).getValues()[0].map(function (h) { return (h || '').toString().trim().toUpperCase(); });
  var col = {}; cab.forEach(function (h, i) { if (h && !(h in col)) col[h] = i; });
  return { aba: aba, col: col, ncol: ncol, valores: aba.getRange(min, 1, max - min + 1, ncol).getValues(), indice: function (linha) { return linha - min; } };
}

function lerAba_(nome) {
  var aba = planilhaDados_().getSheetByName(nome);
  if (!aba) throw new Error("Aba '" + nome + "' não encontrada na planilha de promoções.");
  var faixa = aba.getDataRange();
  var valores = faixa.getValues();
  var cab = (valores[0] || []).map(function (h) { return (h || '').toString().trim().toUpperCase(); });
  var col = {};
  cab.forEach(function (h, i) { if (h && !(h in col)) col[h] = i; });
  return { aba: aba, valores: valores, col: col, ncol: cab.length };
}

function dataIso_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return '';
}

function celulaParaJs_(campo, v) {
  if (CAMPOS_DATA.indexOf(campo) !== -1) return dataIso_(v);
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return dataIso_(v);
  if (typeof v === 'number') return v;
  return v.toString();
}

function linhaParaObjeto_(tab, r, campos) {
  var o = {};
  for (var k in campos) {
    var c = tab.col[campos[k]];
    o[k] = c === undefined ? '' : celulaParaJs_(k, tab.valores[r][c]);
  }
  return o;
}

function lerAcoes_() {
  var t = lerAba_(ABA_ACOES), lista = [];
  for (var r = 1; r < t.valores.length; r++) {
    var o = linhaParaObjeto_(t, r, CAMPOS_ACAO);
    if (!o.id) continue;
    o.linhaPlanilha = r + 1;
    lista.push(o);
  }
  return lista;
}

function lerCadastros_() {
  var aba = planilhaDados_().getSheetByName(ABA_CADASTROS), res = {};
  if (!aba) return res;
  var v = aba.getDataRange().getValues();
  for (var c = 0; c < (v[0] || []).length; c++) {
    var nome = (v[0][c] || '').toString().trim();
    if (!nome) continue;
    res[nome] = [];
    for (var r = 1; r < v.length; r++) { var x = (v[r][c] || '').toString().trim(); if (x) res[nome].push(x); }
  }
  return res;
}

// Abertura do portal: ações + itens recentes + listas
function getDados(token) {
  var linhaLogin = loginDoPasse_(token);
  if (!linhaLogin) {
    if (ssoConfigurado_()) return { sessaoExpirada: true };
    return { erro: "A SSO_CHAVE não está configurada neste projeto." };
  }
  var perfil = perfilDe_(linhaLogin);
  if (!perfil) return { semAcesso: true, mensagem: MSG_SEM_ACESSO };
  return dadosPortal_(linhaLogin, perfil);
}
// Os dados da abertura. Chamado pelo getDados (com o passe já conferido) e pelo login com senha / manter conectado,
// que assim entregam a sessão e os dados numa chamada só. Só roda depois de a pessoa e o perfil serem conferidos.
function dadosPortal_(linhaLogin, perfil) {
  var acoes = lerAcoes_();
  var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  var limite = new Date(hoje.getTime() - DIAS_HISTORICO_CARREGADO * 86400000);
  var limiteIso = dataIso_(limite);
  var acoesRecentes = {};
  acoes.forEach(function (a) { if (!a.fim || a.fim >= limiteIso || /MONTAGEM|APROVADA|NO AR/.test(a.status)) acoesRecentes[a.id] = true; });

  var t = lerAba_(ABA_ITENS), itens = [];
  var cAcao = t.col[CAMPOS_ITEM.acao];
  for (var r = 1; r < t.valores.length; r++) {
    if (!acoesRecentes[(t.valores[r][cAcao] || '').toString()]) continue;
    var o = linhaParaObjeto_(t, r, CAMPOS_ITEM);
    if (!o.id) continue;
    itens.push(o);
  }

  var resposta = {
    acoes: acoes, itens: itens, cadastros: lerCadastros_(), limiteHistorico: limiteIso, hoje: dataIso_(hoje),
    perfil: perfil.perfil, comprador: perfil.comprador, permissoes: permissoes_(perfil), statusAberta: STATUS_ACAO_ABERTA
  };
  // promoções do Scanntech e do Mercafácil (entram na checagem de conflito)
  try { resposta.externas = lerCanais_(limiteIso); } catch (erro) { resposta.externas = []; }
  resposta.ordemMenu = lerOrdemMenu_();
  // o ADM garante que a aba de usuários existe
  if (perfil.perfil === 'ADM') { try { abaAcessos_(true); } catch (erro) {} }
  try { resposta.token = gerarTokenSSO_(linhaLogin.nome); } catch (erro) {}
  return resposta;
}

// Itens de UMA ação (para abrir ações antigas que não vieram na abertura)
function getItensAcao(token, idAcao) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, itens: [], mensagem: MSG_SEM_ACESSO };
  idAcao = (idAcao || '').toString().trim();
  var t = lerAba_(ABA_ITENS), itens = [];
  var cAcao = t.col[CAMPOS_ITEM.acao];
  for (var r = 1; r < t.valores.length; r++) {
    if ((t.valores[r][cAcao] || '').toString() !== idAcao) continue;
    var o = linhaParaObjeto_(t, r, CAMPOS_ITEM);
    if (o.id) itens.push(o);
  }
  return { sucesso: true, itens: itens };
}

// Histórico de um produto (código exato ou parte da descrição) em TODAS as ações
function buscarHistorico(token, termo) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  termo = (termo || '').toString().trim();
  if (termo.length < 2) return { sucesso: false, mensagem: "Digite pelo menos 2 letras ou o código." };
  var porCodigo = /^\d+$/.test(termo);
  var busca = semAcento_(termo).toUpperCase();
  var palavras = busca.split(/\s+/).filter(function (p) { return p; });
  var acoes = {};
  lerAcoes_().forEach(function (a) { acoes[a.id] = a; });
  var t = lerAba_(ABA_ITENS), achados = [];
  var cCod = t.col[CAMPOS_ITEM.cod], cCiss = t.col[CAMPOS_ITEM.ciss], cEnc = t.col[CAMPOS_ITEM.encarte];
  for (var r = t.valores.length - 1; r >= 1 && achados.length < 300; r--) {
    var v = t.valores[r];
    var ok;
    if (porCodigo) ok = (v[cCod] !== '' && String(v[cCod]) === termo);
    else {
      var texto = semAcento_((v[cCiss] || '') + ' ' + (v[cEnc] || '')).toUpperCase();
      ok = palavras.every(function (p) { return texto.indexOf(p) !== -1; });
    }
    if (!ok) continue;
    var o = linhaParaObjeto_(t, r, CAMPOS_ITEM);
    var a = acoes[o.acao] || {};
    o.acaoNome = a.nome || ''; o.acaoTipo = a.tipo || ''; o.inicio = a.inicio || ''; o.fim = a.fim || ''; o.bandeira = a.bandeira || '';
    achados.push(o);
  }
  achados.sort(function (x, y) { return (y.inicio || '').localeCompare(x.inicio || ''); });
  return { sucesso: true, itens: achados, limitado: achados.length >= 300 };
}

function semAcento_(s) { return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

// ---------------- gravações ----------------
// quem está logado + perfil + permissões; precisa = nome da permissão exigida (ou lista: basta uma)
function editorDoPasse_(token, precisa) {
  var l = loginDoPasse_(token);
  if (!l) return { erro: "Sua sessão expirou. Saia e entre de novo." };
  var p = perfilDe_(l);
  if (!p) return { erro: MSG_SEM_ACESSO };
  var perm = permissoes_(p);
  var lista = [].concat(precisa || []);
  if (lista.length && !lista.some(function (x) { return perm[x]; })) return { erro: "Seu perfil (" + p.perfil + ") não permite essa ação." };
  return { linha: l, perfil: p, perm: perm };
}

function comTrava_(fn) {
  var trava = LockService.getScriptLock();
  try { trava.waitLock(28000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try { return fn(); } finally { trava.releaseLock(); }
}

function paraData_(iso) {
  var m = (iso || '').toString().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : '';
}

function paraNumero_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  var s = v.toString().trim().replace(/^R\$\s*/, '');
  if (/^-?\d{1,3}(\.\d{3})*,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  var n = Number(s);
  return isFinite(n) && s !== '' ? n : '';
}

function valorParaCelula_(campo, v) {
  if (CAMPOS_DATA.indexOf(campo) !== -1) return paraData_(v);
  if (CAMPOS_NUMERO.indexOf(campo) !== -1) return paraNumero_(v);
  var s = (v === null || v === undefined) ? '' : v.toString().trim();
  return textoSeguro_(s.substring(0, 500));
}

// colunas com fórmula na linha 2 = colunas calculadas
function colunasCalculadas_(tab) {
  var f = tab.aba.getRange(2, 1, 1, tab.ncol).getFormulas()[0], lista = [];
  f.forEach(function (x, i) { if (x) lista.push(i); });
  return lista;
}

// grava uma linha: só as colunas dos campos enviados; fórmulas ficam intactas
function gravarLinha_(tab, linhaPlanilha, campos, dados, nova) {
  var calc = colunasCalculadas_(tab);
  var faixa = tab.aba.getRange(linhaPlanilha, 1, 1, tab.ncol);
  var atual = nova ? new Array(tab.ncol).fill('') : faixa.getValues()[0];
  var formulas = nova ? new Array(tab.ncol).fill('') : faixa.getFormulas()[0];
  var linha = atual.map(function (v, i) { return formulas[i] ? formulas[i] : v; });
  for (var k in dados) {
    if (!(k in campos)) continue;
    var c = tab.col[campos[k]];
    if (c === undefined || calc.indexOf(c) !== -1) continue;
    linha[c] = valorParaCelula_(k, dados[k]);
  }
  if (nova) {
    // fórmulas copiadas da linha 2 (o Sheets ajusta o número da linha)
    calc.forEach(function (c) { linha[c] = ''; });
    faixa.setValues([linha]);
    calc.forEach(function (c) { tab.aba.getRange(2, c + 1).copyTo(tab.aba.getRange(linhaPlanilha, c + 1)); });
  } else {
    faixa.setValues([linha]);
  }
}

function acharLinha_(tab, campoChave, valor) {
  var c = tab.col[campoChave];
  for (var r = 1; r < tab.valores.length; r++) if ((tab.valores[r][c] || '').toString() === valor) return r + 1;
  return 0;
}

// NÚMERO DA AÇÃO (26º, 27º…): contagem automática dos folhetos do mesmo tipo, no mesmo ano e na mesma bandeira.
// Rede Fruti tem contagem própria; "MEU PRATA" e "MEU PRATA + REDE FRUTI" contam juntos. Só impresso e digital levam número.
var TIPOS_NUMERADOS = ['FOLHETO IMPRESSO', 'FOLHETO DIGITAL'];
function grupoBandeira_(b) { return (b || '').toString().trim().toUpperCase() === 'REDE FRUTI' ? 'RF' : 'MP'; }
function proximoNumeroAcao_(tab, d) {
  if (TIPOS_NUMERADOS.indexOf((d.tipo || '').toString().trim().toUpperCase()) === -1) return '';
  var ano = (d.inicio || '').toString().substring(0, 4), maior = 0;
  var cT = tab.col[CAMPOS_ACAO.tipo], cB = tab.col[CAMPOS_ACAO.bandeira], cI = tab.col[CAMPOS_ACAO.inicio], cN = tab.col[CAMPOS_ACAO.numero], cS = tab.col[CAMPOS_ACAO.status];
  for (var r = 1; r < tab.valores.length; r++) {
    var v = tab.valores[r];
    if ((v[cT] || '').toString().trim().toUpperCase() !== d.tipo.toString().trim().toUpperCase()) continue;
    if (dataIso_(v[cI]).substring(0, 4) !== ano || grupoBandeira_(v[cB]) !== grupoBandeira_(d.bandeira)) continue;
    if ((v[cS] || '').toString().trim().toUpperCase() === 'CANCELADA') continue;
    var n = paraNumero_(v[cN]);
    if (n !== '' && n > maior) maior = n;
  }
  return maior + 1;
}

var PREFIXO_TIPO = { 'FOLHETO IMPRESSO': 'IMP', 'FOLHETO DIGITAL': 'DIG', 'ESPECIAL': 'ESP', 'SCANNTECH': 'SCAN', 'MERCAFÁCIL': 'MERC' };

function salvarAcao(token, d) {
  var ed = editorDoPasse_(token, 'acoes');
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  d = d || {};
  if (!d.tipo) return { sucesso: false, mensagem: "Escolha o tipo da ação." };
  if (!d.nome) return { sucesso: false, mensagem: "Escreva o nome ou tema da ação." };
  if (!paraData_(d.inicio) || !paraData_(d.fim)) return { sucesso: false, mensagem: "Preencha início e fim." };
  if (d.fim < d.inicio) return { sucesso: false, mensagem: "O fim não pode ser antes do início." };
  var posicoesOk = function (v) { if (v === '' || v === undefined || v === null) return true; var x = paraNumero_(v); return x !== '' && x >= 0 && x <= 200 && Math.floor(x) === x; };
  if (!posicoesOk(d.posFrente) || !posicoesOk(d.posVerso)) return { sucesso: false, mensagem: "A quantidade de posições precisa ser um número inteiro (até 200)." };
  try { garantirColunas_(ABA_ACOES, [CAMPOS_ACAO.posFrente, CAMPOS_ACAO.posVerso]); garantirColunas_(ABA_ITENS, [CAMPOS_ITEM.posNum]); } catch (erro) { return { sucesso: false, mensagem: erro.message }; }

  return comTrava_(function () {
    var tab = lerAba_(ABA_ACOES);
    var id = (d.id || '').toString().trim();
    var linhaPlanilha;
    if (d.editando) {
      linhaPlanilha = acharLinha_(tab, CAMPOS_ACAO.id, id);
      if (!linhaPlanilha) return { sucesso: false, mensagem: "Ação " + id + " não encontrada. Clique em ↻ Atualizar." };
    } else {
      d.numero = proximoNumeroAcao_(tab, d); // ação nova: o número é sempre calculado aqui, não o que veio da tela
      if (!id) {
        var ano = d.inicio.substring(0, 4), pref = (grupoBandeira_(d.bandeira) === 'RF' && d.tipo === 'FOLHETO IMPRESSO') ? 'RF' : (PREFIXO_TIPO[d.tipo] || 'ACAO');
        var sufixo = d.numero ? ('0' + d.numero).slice(-2) : semAcento_(d.nome).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').substring(0, 20);
        id = ano + '-' + pref + '-' + sufixo;
      }
      id = id.toUpperCase().replace(/[^A-Z0-9\-]/g, '');
      var base = id, n = 2;
      while (acharLinha_(tab, CAMPOS_ACAO.id, id)) id = base + '-' + (n++);
      linhaPlanilha = tab.aba.getLastRow() + 1;
    }
    d.id = id;
    if (!d.status) d.status = 'EM MONTAGEM';
    if (!d.lojas) d.lojas = 'TODAS';
    gravarLinha_(tab, linhaPlanilha, CAMPOS_ACAO, d, !d.editando);
    SpreadsheetApp.flush();
    var t2 = lerAba_(ABA_ACOES);
    var obj = linhaParaObjeto_(t2, linhaPlanilha - 1, CAMPOS_ACAO);
    return { sucesso: true, mensagem: d.editando ? "Ação atualizada." : "Ação " + id + " criada.", acao: obj };
  });
}

// Excluir uma ação: ela fica como CANCELADA, com o motivo e quem excluiu na observação.
//   Gerente: só se a ação ainda não começou (status diferente de NO AR / ENCERRADA e data de início no futuro).
//   ADM: a qualquer momento.
// BONECA DO FOLHETO: quantos produtos em cada linha (gerente e ADM). texto = "4, 5, 5" ou "5"; vazio volta ao automático.
function salvarLinhasFolheto(token, idAcao, lado, texto) {
  var ed = editorDoPasse_(token, 'aprovar');
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  lado = statusPedido_(lado);
  if (lado !== 'FRENTE' && lado !== 'VERSO') return { sucesso: false, mensagem: "Lado inválido." };
  var nums = ((texto || '').toString().match(/\d+/g) || []).map(Number).filter(function (n) { return n >= 1; });
  if (nums.some(function (n) { return n > 12; })) return { sucesso: false, mensagem: "No máximo 12 produtos por linha." };
  if (nums.length > 30) nums = nums.slice(0, 30);
  var valor = nums.join(', ');
  return comTrava_(function () {
    garantirColunas_(ABA_ACOES, [CAMPOS_ACAO.layFrente, CAMPOS_ACAO.layVerso]);
    var tab = lerAba_(ABA_ACOES), linha = acharLinha_(tab, CAMPOS_ACAO.id, (idAcao || '').toString().trim());
    if (!linha) return { sucesso: false, mensagem: "A ação " + idAcao + " não existe mais." };
    var c = tab.col[lado === 'FRENTE' ? CAMPOS_ACAO.layFrente : CAMPOS_ACAO.layVerso];
    if (c === undefined) return { sucesso: false, mensagem: "Coluna de linhas do folheto não encontrada na aba ACOES." };
    tab.aba.getRange(linha, c + 1).setNumberFormat('@').setValue(valor); // texto, para "4, 5" não virar número
    SpreadsheetApp.flush();
    return { sucesso: true, valor: valor, mensagem: valor ? "Linhas do folheto salvas: " + valor + "." : "Linhas do folheto voltaram ao automático." };
  });
}

function excluirAcao(token, id, motivo) {
  var ed = editorDoPasse_(token, 'aprovar');
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  id = (id || '').toString().trim();
  motivo = (motivo || '').toString().replace(/\s+/g, ' ').trim();
  if (motivo.length < 5) return { sucesso: false, mensagem: "Escreva o motivo da exclusão." };
  if (motivo.length > 300) motivo = motivo.substring(0, 300);
  return comTrava_(function () {
    var tab = lerAba_(ABA_ACOES), linha = acharLinha_(tab, CAMPOS_ACAO.id, id);
    if (!linha) return { sucesso: false, mensagem: "Ação " + id + " não encontrada. Clique em ↻ Atualizar." };
    var v = tab.valores[linha - 1], cS = tab.col[CAMPOS_ACAO.status], cO = tab.col[CAMPOS_ACAO.obs];
    var status = (v[cS] || '').toString().trim().toUpperCase();
    if (status === 'CANCELADA') return { sucesso: false, mensagem: "Esta ação já estava excluída." };
    if (ed.perfil.perfil !== 'ADM') {
      var inicio = dataIso_(v[tab.col[CAMPOS_ACAO.inicio]]), hoje = dataIso_(new Date());
      if (status === 'NO AR' || status === 'ENCERRADA' || !inicio || inicio <= hoje) return { sucesso: false, mensagem: "Esta ação já começou. Só o ADM pode excluir uma ação iniciada." };
    }
    var obsAntiga = (v[cO] || '').toString().trim();
    var obs = ((obsAntiga ? obsAntiga + ' · ' : '') + 'EXCLUÍDA por ' + ed.linha.nome + ' em ' + agoraTexto_() + ': ' + motivo).substring(0, 1000);
    tab.aba.getRange(linha, cS + 1).setValue('CANCELADA');
    tab.aba.getRange(linha, cO + 1).setValue(textoSeguro_(obs));
    SpreadsheetApp.flush();
    return { sucesso: true, mensagem: "Ação excluída.", obs: obs };
  });
}

function proximoIdItem_(tab) {
  var c = tab.col[CAMPOS_ITEM.id], maior = 0;
  for (var r = 1; r < tab.valores.length; r++) {
    var m = (tab.valores[r][c] || '').toString().match(/^P(\d+)$/);
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return 'P' + ('0000' + (maior + 1)).slice(-Math.max(5, String(maior + 1).length));
}

// d = campos do item; d.id vazio = item novo. Devolve o item gravado.
function salvarItem(token, d) {
  var ed = editorDoPasse_(token, ['itensTodos', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  d = d || {};
  if (!d.acao) return { sucesso: false, mensagem: "Item sem ação." };
  if (!(d.fornecedor || '').toString().trim()) return { sucesso: false, mensagem: "Informe o fornecedor. Ele é obrigatório." };
  var soProprios = !ed.perm.itensTodos;
  if (soProprios) {
    if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
    d.comprador = ed.perfil.comprador;     // comprador sempre lança no próprio nome
    if (!ed.perm.aprovar) { d.status = 'RASCUNHO'; delete d.placa; }
  }
  // sem código interno o item não é válido: é salvo, mas só como rascunho
  var itemSemCodigo = paraNumero_(d.cod) === '';
  if (itemSemCodigo) d.status = 'RASCUNHO';
  if (!d.cod && !d.encarte) return { sucesso: false, mensagem: "Preencha o código interno ou a descrição do encarte." };
  if (d.cod !== '' && d.cod !== undefined && paraNumero_(d.cod) === '') return { sucesso: false, mensagem: "O código interno precisa ser só número." };
  if (paraNumero_(d.precoMP) === '' && paraNumero_(d.precoClube) === '' && paraNumero_(d.precoRF) === '') return { sucesso: false, mensagem: "Preencha pelo menos um preço (venda MP, Rede Fruti ou clube)." };

  return comTrava_(function () {
    var acoes = lerAba_(ABA_ACOES);
    var linhaAcao = acharLinha_(acoes, CAMPOS_ACAO.id, d.acao);
    if (!linhaAcao) return { sucesso: false, mensagem: "A ação " + d.acao + " não existe mais." };
    var tab = lerAba_(ABA_ITENS);
    var linhaPlanilha, nova = !d.id;
    if (soProprios) {
      var statusAcao = (acoes.valores[linhaAcao - 1][acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      // produto novo: só com a ação em montagem.
      // produto que já existe: o comprador altera o dele enquanto o gerente não aprovou o item e a ação não está no ar.
      if (nova && STATUS_ACAO_ABERTA.indexOf(statusAcao) === -1) return { sucesso: false, mensagem: "Esta ação não está mais aberta para lançamento (status " + statusAcao + ")." };
      if (!nova) {
        if (STATUS_ACAO_SEM_EXCLUSAO.indexOf(statusAcao) !== -1) return { sucesso: false, mensagem: "Esta ação já está " + statusAcao + ". Peça ao gerente para alterar o produto." };
        var lp = acharLinha_(tab, CAMPOS_ITEM.id, d.id);
        var dono = lp ? (tab.valores[lp - 1][tab.col[CAMPOS_ITEM.comprador]] || '').toString().trim().toUpperCase() : '';
        if (chaveNome_(dono) !== chaveNome_(ed.perfil.comprador)) return { sucesso: false, mensagem: "Este item é de outro comprador (" + dono + ")." };
        var statusItem = (tab.valores[lp - 1][tab.col[CAMPOS_ITEM.status]] || '').toString().trim().toUpperCase();
        if (statusItem === 'APROVADO') return { sucesso: false, mensagem: "Este produto já foi aprovado pelo gerente. Para alterar, peça a ele que volte o item para rascunho." };
        if (statusItem === 'CANCELADO') return { sucesso: false, mensagem: "Este produto foi excluído da ação." };
      }
    }
    if (nova) {
      d.id = proximoIdItem_(tab);
      d.vinculo = 'PORTAL';
      d.origem = 'Portal · ' + ed.linha.nome + ' · ' + agoraTexto_();
      if (!d.status) d.status = 'RASCUNHO';
      if (!d.placa) d.placa = 'A FAZER';
      linhaPlanilha = tab.aba.getLastRow() + 1;
    } else {
      linhaPlanilha = acharLinha_(tab, CAMPOS_ITEM.id, d.id);
      if (!linhaPlanilha) return { sucesso: false, mensagem: "Item " + d.id + " não encontrado. Clique em ↻ Atualizar." };
      delete d.vinculo; delete d.grupo;
      d.origem = (tab.valores[linhaPlanilha - 1][tab.col[CAMPOS_ITEM.origem]] || '').toString();
      if (d.origem.indexOf('Portal') === 0 || !d.origem) d.origem = 'Portal · ' + ed.linha.nome + ' · ' + agoraTexto_();
    }
    gravarLinha_(tab, linhaPlanilha, CAMPOS_ITEM, d, nova);
    SpreadsheetApp.flush();
    var t2 = relerLinhas_(tab.aba, [linhaPlanilha]);
    return { sucesso: true, semCodigo: itemSemCodigo,
      mensagem: (nova ? "Item incluído." : "Item atualizado.") + (itemSemCodigo ? " Salvo só como RASCUNHO: sem o código interno ele não é válido." : ""),
      item: linhaParaObjeto_(t2, t2.indice(linhaPlanilha), CAMPOS_ITEM) };
  });
}

// Vários itens novos de uma vez (grade de lançamento). lista = [{ cod, ciss, encarte, ... }]
// Devolve { itens: [gravados], erros: [{ i, mensagem }] } — o que tem erro não é gravado, o resto é.
function salvarItens(token, idAcao, lista) {
  var ed = editorDoPasse_(token, ['itensTodos', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (!Array.isArray(lista) || !lista.length) return { sucesso: false, mensagem: "Nenhum item preenchido." };
  if (lista.length > 300) return { sucesso: false, mensagem: "No máximo 300 itens por vez." };
  var soProprios = !ed.perm.itensTodos;
  if (soProprios && !ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };

  return comTrava_(function () {
    var acoes = lerAba_(ABA_ACOES);
    var linhaAcao = acharLinha_(acoes, CAMPOS_ACAO.id, idAcao);
    if (!linhaAcao) return { sucesso: false, mensagem: "A ação " + idAcao + " não existe mais." };
    if (soProprios) {
      var statusAcao = (acoes.valores[linhaAcao - 1][acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      if (STATUS_ACAO_ABERTA.indexOf(statusAcao) === -1) return { sucesso: false, mensagem: "Esta ação não está mais aberta para lançamento (status " + statusAcao + ")." };
    }
    try { garantirColunas_(ABA_ITENS, [CAMPOS_ITEM.posNum, CAMPOS_ITEM.grupo]); } catch (erroCol) {}
    var tab = lerAba_(ABA_ITENS);
    var m = proximoIdItem_(tab).match(/^P(\d+)$/), proximo = Number(m[1]);
    var calc = colunasCalculadas_(tab);
    var primeira = tab.aba.getLastRow() + 1, linhas = [], gravados = [], erros = [], semCodigo = 0;
    var origem = 'Portal · ' + ed.linha.nome + ' · ' + agoraTexto_();

    lista.forEach(function (d, i) {
      d = d || {};
      var erro = '';
      if (!d.cod && !d.encarte) erro = "Preencha o código ou a descrição.";
      else if (d.cod !== '' && d.cod !== undefined && paraNumero_(d.cod) === '') erro = "O código precisa ser só número.";
      else if (paraNumero_(d.precoMP) === '' && paraNumero_(d.precoClube) === '' && paraNumero_(d.precoRF) === '') erro = "Falta o preço de venda (ou o preço do clube).";
      else if (!(d.fornecedor || '').toString().trim()) erro = "Falta o fornecedor (obrigatório).";
      if (erro) { erros.push({ i: i, mensagem: erro }); return; }
      d.acao = idAcao;
      d.id = 'P' + ('0000' + proximo).slice(-Math.max(5, String(proximo).length)); proximo++;
      d.vinculo = 'PORTAL'; d.origem = origem;
      // FAMÍLIA carregada pelo código (cadeia de preço do 482): os códigos já entram juntos, ocupando 1 posição no folheto,
      // mesmo que cada um tenha a sua descrição de placa
      var fam = (d.fam || '').toString().replace(/[^A-Za-z0-9]/g, '');
      d.grupo = fam ? 'FAM' + fam : '';
      if (soProprios) d.comprador = ed.perfil.comprador;
      if (soProprios || !d.status) d.status = 'RASCUNHO';
      if (paraNumero_(d.cod) === '') { d.status = 'RASCUNHO'; semCodigo++; } // sem código: só rascunho, não é válido
      d.placa = 'A FAZER';
      var linha = new Array(tab.ncol).fill('');
      for (var k in CAMPOS_ITEM) {
        var c = tab.col[CAMPOS_ITEM[k]];
        if (c === undefined || calc.indexOf(c) !== -1 || d[k] === undefined) continue;
        linha[c] = valorParaCelula_(k, d[k]);
      }
      linhas.push(linha); gravados.push(i);
    });
    if (!linhas.length) return { sucesso: false, mensagem: "Nenhum item pôde ser gravado.", erros: erros };

    tab.aba.getRange(primeira, 1, linhas.length, tab.ncol).setValues(linhas);
    // fórmulas das colunas calculadas: copia da linha 2 para todas as linhas novas de uma vez
    calc.forEach(function (c) { tab.aba.getRange(2, c + 1).copyTo(tab.aba.getRange(primeira, c + 1, linhas.length, 1)); });
    SpreadsheetApp.flush();
    var novasLinhas = []; for (var q = 0; q < linhas.length; q++) novasLinhas.push(primeira + q);
    var t2 = relerLinhas_(tab.aba, novasLinhas), itens = [];
    for (var r = 0; r < linhas.length; r++) itens.push(linhaParaObjeto_(t2, t2.indice(primeira + r), CAMPOS_ITEM));
    return { sucesso: true, itens: itens, gravados: gravados, erros: erros,
      semCodigo: semCodigo,
      mensagem: itens.length + (itens.length === 1 ? " item incluído." : " itens incluídos.") + (erros.length ? " " + erros.length + " com erro (ficaram na grade)." : "")
        + (semCodigo ? " " + semCodigo + " sem código interno: salvo(s) só como RASCUNHO, não válido(s)." : "") };
  });
}

// Excluir um item (fica como CANCELADO, com o motivo e quem excluiu na observação; sai dos conflitos e das placas).
//   Gerente e ADM: qualquer item. Comprador: só o próprio item, e só enquanto a ação NÃO está no ar
//   (status diferente de NO AR / ENCERRADA / CANCELADA e data de início ainda não chegou).
var STATUS_ACAO_SEM_EXCLUSAO = ['NO AR', 'ENCERRADA', 'CANCELADA'];
function excluirItem(token, id, motivo) {
  var ed = editorDoPasse_(token, ['aprovar', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  id = (id || '').toString().trim();
  motivo = (motivo || '').toString().replace(/\s+/g, ' ').trim();
  if (motivo.length < 5) return { sucesso: false, mensagem: "Escreva o motivo da exclusão." };
  if (motivo.length > 300) motivo = motivo.substring(0, 300);
  return comTrava_(function () {
    var tab = lerAba_(ABA_ITENS);
    var linha = acharLinha_(tab, CAMPOS_ITEM.id, id);
    if (!linha) return { sucesso: false, mensagem: "Item " + id + " não encontrado. Clique em ↻ Atualizar." };
    var v = tab.valores[linha - 1];
    var cStatus = tab.col[CAMPOS_ITEM.status], cObs = tab.col[CAMPOS_ITEM.obs];
    if ((v[cStatus] || '').toString().trim().toUpperCase() === 'CANCELADO') return { sucesso: false, mensagem: "Este item já estava excluído." };
    if (!ed.perm.aprovar) {
      if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
      var dono = nomeComprador_(v[tab.col[CAMPOS_ITEM.comprador]]);
      if (chaveNome_(dono) !== chaveNome_(ed.perfil.comprador)) return { sucesso: false, mensagem: "Este item é de outro comprador (" + dono + ")." };
      var acoes = lerAba_(ABA_ACOES), la = acharLinha_(acoes, CAMPOS_ACAO.id, (v[tab.col[CAMPOS_ITEM.acao]] || '').toString());
      if (!la) return { sucesso: false, mensagem: "A ação deste item não existe mais." };
      var a = acoes.valores[la - 1];
      var status = (a[acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      var inicio = dataIso_(a[acoes.col[CAMPOS_ACAO.inicio]]);
      var hoje = dataIso_(new Date());
      if (STATUS_ACAO_SEM_EXCLUSAO.indexOf(status) !== -1 || (inicio && inicio <= hoje)) {
        return { sucesso: false, mensagem: "A ação já está no ar (ou encerrada). Peça ao gerente para excluir o item." };
      }
    }
    var obsAntiga = (v[cObs] || '').toString().trim();
    var nota = 'EXCLUÍDO por ' + ed.linha.nome + ' em ' + agoraTexto_() + ': ' + motivo;
    tab.aba.getRange(linha, cStatus + 1).setValue('CANCELADO');
    tab.aba.getRange(linha, cObs + 1).setValue(textoSeguro_((obsAntiga ? obsAntiga + ' · ' : '') + nota).substring(0, 1000));
    SpreadsheetApp.flush();
    var t2 = relerLinhas_(tab.aba, [linha]);
    return { sucesso: true, mensagem: "Item excluído.", item: linhaParaObjeto_(t2, t2.indice(linha), CAMPOS_ITEM) };
  });
}

// muda um campo simples (status ou placa) de vários itens de uma vez
function atualizarItens(token, ids, campo, valor, motivo) {
  if (['status', 'placa', 'encarte'].indexOf(campo) === -1) return { sucesso: false, mensagem: "Campo inválido." };
  // descrição do folheto: o gerente edita direto na lista; na família vale para todos os códigos (ocupam 1 posição)
  if (campo === 'encarte') {
    valor = (valor || '').toString().replace(/\s+/g, ' ').trim();
    if (valor.length < 3) return { sucesso: false, mensagem: "Escreva a descrição do folheto." };
    if (valor.length > 150) valor = valor.substring(0, 150);
  }
  // cancelar vários itens de uma vez (seleção ou família inteira): o motivo é obrigatório e fica gravado na observação de cada item.
  // O comprador também pode, mas só os itens dele e enquanto a ação não está no ar (mesma regra de excluirItem).
  var cancelando = campo === 'status' && statusPedido_(valor) === 'CANCELADO';
  var ed = editorDoPasse_(token, campo === 'placa' ? ['placas'] : cancelando ? ['aprovar', 'itensProprios'] : ['aprovar']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (!Array.isArray(ids) || !ids.length || ids.length > 2000) return { sucesso: false, mensagem: "Nenhum item escolhido." };
  motivo = (motivo || '').toString().replace(/\s+/g, ' ').trim();
  if (cancelando && motivo.length < 5) return { sucesso: false, mensagem: "Escreva o motivo do cancelamento." };
  if (motivo.length > 300) motivo = motivo.substring(0, 300);
  return comTrava_(function () {
    var tab = lerAba_(ABA_ITENS);
    var cId = tab.col[CAMPOS_ITEM.id], c = tab.col[CAMPOS_ITEM[campo]];
    var cObs = tab.col[CAMPOS_ITEM.obs], colObs = null, notas = {};
    if (cancelando && cObs !== undefined) colObs = tab.aba.getRange(2, cObs + 1, tab.valores.length - 1, 1).getValues();
    var nota = cancelando ? 'EXCLUÍDO por ' + ed.linha.nome + ' em ' + agoraTexto_() + ': ' + motivo : '';
    if (c === undefined) return { sucesso: false, mensagem: "Coluna " + CAMPOS_ITEM[campo] + " não encontrada." };
    var alvo = {}; ids.forEach(function (x) { alvo[String(x)] = true; });
    if (cancelando && !ed.perm.aprovar) {
      if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
      var acoes = lerAba_(ABA_ACOES), noAr = {}, hoje = dataIso_(new Date());
      for (var q = 1; q < acoes.valores.length; q++) {
        var av = acoes.valores[q], st = (av[acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase(), ini = dataIso_(av[acoes.col[CAMPOS_ACAO.inicio]]);
        noAr[(av[acoes.col[CAMPOS_ACAO.id]] || '').toString()] = STATUS_ACAO_SEM_EXCLUSAO.indexOf(st) !== -1 || (ini && ini <= hoje);
      }
      for (var p = 1; p < tab.valores.length; p++) {
        if (!alvo[(tab.valores[p][cId] || '').toString()]) continue;
        var dono = nomeComprador_(tab.valores[p][tab.col[CAMPOS_ITEM.comprador]]);
        if (chaveNome_(dono) !== chaveNome_(ed.perfil.comprador)) return { sucesso: false, mensagem: "Há item de outro comprador (" + dono + ") nesta família. Peça ao gerente para excluir." };
        if (noAr[(tab.valores[p][tab.col[CAMPOS_ITEM.acao]] || '').toString()] !== false) return { sucesso: false, mensagem: "A ação já está no ar (ou encerrada). Peça ao gerente para excluir." };
      }
    }
    var coluna = tab.aba.getRange(2, c + 1, tab.valores.length - 1, 1).getValues(), n = 0;
    // item sem código interno não pode ser aprovado
    var aprovando = campo === 'status' && statusPedido_(valor) === 'APROVADO', cCod = tab.col[CAMPOS_ITEM.cod], pulados = 0, alterados = [];
    for (var r = 1; r < tab.valores.length; r++) {
      var idItem = (tab.valores[r][cId] || '').toString();
      if (!alvo[idItem]) continue;
      if (aprovando && paraNumero_(tab.valores[r][cCod]) === '') { pulados++; continue; }
      if (cancelando && (tab.valores[r][c] || '').toString().trim().toUpperCase() === 'CANCELADO') continue; // já estava excluído
      coluna[r - 1][0] = textoSeguro_(valor); n++; alterados.push(idItem);
      if (colObs) {
        var antiga = (colObs[r - 1][0] || '').toString().trim();
        colObs[r - 1][0] = textoSeguro_((antiga ? antiga + ' · ' : '') + nota).substring(0, 1000);
        notas[idItem] = colObs[r - 1][0];
      }
    }
    tab.aba.getRange(2, c + 1, coluna.length, 1).setValues(coluna);
    if (colObs) tab.aba.getRange(2, cObs + 1, colObs.length, 1).setValues(colObs);
    SpreadsheetApp.flush();
    return { sucesso: true, qtd: n, ids: alterados, pulados: pulados, notas: notas,
      mensagem: (campo === 'encarte' ? "Descrição do folheto salva" + (n > 1 ? " nos " + n + " códigos da família." : ".") : cancelando ? n + (n === 1 ? " item cancelado." : " itens cancelados.") : n + (n === 1 ? " item atualizado." : " itens atualizados.")) + (pulados ? " " + pulados + " sem código interno não foi(ram) aprovado(s)." : "") };
  });
}

function textoSeguro_(texto) {
  var s = (texto === null || texto === undefined) ? '' : texto.toString();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// =====================================================================
// FOLHETO: posição de cada anúncio (aba "Folheto" da ação)
//   ACOES:     POSICOES_FRENTE e POSICOES_VERSO = quantas fotos o folheto tem em cada lado
//   PROMOCOES: POSICAO (FRENTE/VERSO) e POSICAO_NUM = em qual posição o item sai
// As colunas novas são criadas sozinhas, sempre no fim da aba (não mexem nas fórmulas existentes).
// =====================================================================
function garantirColunas_(nomeAba, nomes) {
  var aba = planilhaDados_().getSheetByName(nomeAba);
  if (!aba) throw new Error("Aba '" + nomeAba + "' não encontrada.");
  var ultima = aba.getLastColumn();
  var cab = aba.getRange(1, 1, 1, ultima).getValues()[0].map(function (h) { return (h || '').toString().trim().toUpperCase(); });
  nomes.forEach(function (n) {
    if (cab.indexOf(n) !== -1) return;
    ultima++;
    if (ultima > aba.getMaxColumns()) aba.insertColumnAfter(aba.getMaxColumns());
    var celula = aba.getRange(1, ultima);
    aba.getRange(1, 1).copyFormatToRange(aba, ultima, ultima, 1, 1);
    celula.setValue(n);
    cab.push(n);
  });
}

// ids = itens do anúncio; lado = 'FRENTE' | 'VERSO' | '' (sem lado); numero = posição dentro do lado ('' = tem lado, mas ainda não foi encaixado)
// Quem define ou muda o LADO é o gerente ou o ADM. O comprador só encaixa os próprios produtos no lado já definido.
function salvarPosicoes(token, idAcao, ids, lado, numero) {
  var ed = editorDoPasse_(token, ['itensTodos', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  lado = statusPedido_(lado);
  if (lado && lado !== 'FRENTE' && lado !== 'VERSO') return { sucesso: false, mensagem: "Lado inválido." };
  var n = lado ? paraNumero_(numero) : '';
  if (n !== '' && (n < 1 || n > 200 || Math.floor(n) !== n)) return { sucesso: false, mensagem: "Posição inválida." };
  if (!Array.isArray(ids) || !ids.length || ids.length > 500) return { sucesso: false, mensagem: "Nenhum item para posicionar." };
  return comTrava_(function () {
    garantirColunas_(ABA_ITENS, [CAMPOS_ITEM.posNum]);
    var acoes = lerAba_(ABA_ACOES), la = acharLinha_(acoes, CAMPOS_ACAO.id, idAcao);
    if (!la) return { sucesso: false, mensagem: "A ação " + idAcao + " não existe mais." };
    var linhaAcao = acoes.valores[la - 1];
    if (lado && n !== '') {
      var cTot = acoes.col[lado === 'FRENTE' ? CAMPOS_ACAO.posFrente : CAMPOS_ACAO.posVerso];
      var total = cTot === undefined ? 0 : (paraNumero_(linhaAcao[cTot]) || 0);
      if (n > total) return { sucesso: false, mensagem: "Este folheto só tem " + total + " posição(ões) " + (lado === 'FRENTE' ? "na frente." : "no verso.") };
    }
    var soProprios = !ed.perm.itensTodos;
    if (soProprios) {
      if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
      var st = (linhaAcao[acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      if (STATUS_ACAO_ABERTA.indexOf(st) === -1) return { sucesso: false, mensagem: "Esta ação não está mais em montagem. Peça ao gerente para mudar a posição." };
    }
    var tab = lerAba_(ABA_ITENS);
    var cId = tab.col[CAMPOS_ITEM.id], cAcao = tab.col[CAMPOS_ITEM.acao], cComp = tab.col[CAMPOS_ITEM.comprador];
    var cLado = tab.col[CAMPOS_ITEM.posicao], cNum = tab.col[CAMPOS_ITEM.posNum];
    if (cLado === undefined || cNum === undefined) return { sucesso: false, mensagem: "Colunas de posição não encontradas na aba PROMOCOES." };
    var alvo = {}; ids.forEach(function (x) { alvo[String(x)] = true; });
    var linhas = [];
    for (var r = 1; r < tab.valores.length; r++) {
      var v = tab.valores[r];
      if (!alvo[(v[cId] || '').toString()] || (v[cAcao] || '').toString() !== idAcao) continue;
      if (soProprios && chaveNome_(v[cComp]) !== chaveNome_(ed.perfil.comprador)) return { sucesso: false, mensagem: "Este anúncio tem produto de outro comprador (" + nomeComprador_(v[cComp]) + "). Peça ao gerente para posicionar." };
      // frente ou verso é decisão do gerente / ADM: os demais só encaixam no lado que já está definido
      if (!ed.perm.aprovar) {
        var ladoAtual = statusPedido_(v[cLado]);
        if (ladoAtual !== 'FRENTE' && ladoAtual !== 'VERSO') return { sucesso: false, mensagem: "O gerente ainda não definiu se este produto vai na frente ou no verso." };
        if (ladoAtual !== lado) return { sucesso: false, mensagem: "Este produto foi definido para " + (ladoAtual === 'FRENTE' ? "a frente" : "o verso") + ". Só o gerente ou o ADM mudam o lado." };
      }
      linhas.push(r + 1);
    }
    if (!linhas.length) return { sucesso: false, mensagem: "Itens não encontrados. Clique em ↻ Atualizar." };
    var colLado = tab.aba.getRange(2, cLado + 1, tab.valores.length - 1, 1).getValues();
    var colNum = tab.aba.getRange(2, cNum + 1, tab.valores.length - 1, 1).getValues();
    linhas.forEach(function (l) { colLado[l - 2][0] = lado; colNum[l - 2][0] = n; });
    tab.aba.getRange(2, cLado + 1, colLado.length, 1).setValues(colLado);
    tab.aba.getRange(2, cNum + 1, colNum.length, 1).setValues(colNum);
    SpreadsheetApp.flush();
    return { sucesso: true, qtd: linhas.length };
  });
}

// FAMÍLIA: o que foi alterado em 1 código vale para os outros códigos da família (mesma posição no folheto).
// campos = só o que mudou na edição, ex.: { precoMP: 7.49, fornecedor: 'COCA' }. Código, descrição do sistema e status não entram.
var CAMPOS_DA_FAMILIA = ['encarte', 'sabores', 'fornecedor', 'comprador', 'tipoNeg', 'detNeg', 'custoNota', 'custoImp', 'custoFinal', 'precoDe', 'precoMP', 'precoRF', 'precoClube', 'dataPedido'];
function salvarCamposFamilia(token, idAcao, ids, campos) {
  var ed = editorDoPasse_(token, ['itensTodos', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  idAcao = (idAcao || '').toString().trim();
  if (!Array.isArray(ids) || !ids.length || ids.length > 300) return { sucesso: false, mensagem: "Nenhum item da família para atualizar." };
  var d = {}, tem = false;
  CAMPOS_DA_FAMILIA.forEach(function (k) { if (campos && campos[k] !== undefined && (k in CAMPOS_ITEM)) { d[k] = campos[k]; tem = true; } });
  if (!tem) return { sucesso: true, itens: [], mensagem: "" };
  if ('fornecedor' in d && !(d.fornecedor || '').toString().trim()) return { sucesso: false, mensagem: "Informe o fornecedor. Ele é obrigatório." };
  var soProprios = !ed.perm.itensTodos;
  if (soProprios) {
    if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
    delete d.comprador; // comprador não troca o dono do item
  }
  return comTrava_(function () {
    var tab = lerAba_(ABA_ITENS);
    var cId = tab.col[CAMPOS_ITEM.id], cAcao = tab.col[CAMPOS_ITEM.acao], cComp = tab.col[CAMPOS_ITEM.comprador], cStatus = tab.col[CAMPOS_ITEM.status];
    if (soProprios) {
      var acoes = lerAba_(ABA_ACOES), la = acharLinha_(acoes, CAMPOS_ACAO.id, idAcao);
      if (!la) return { sucesso: false, mensagem: "A ação " + idAcao + " não existe mais." };
      var st = (acoes.valores[la - 1][acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      if (STATUS_ACAO_SEM_EXCLUSAO.indexOf(st) !== -1) return { sucesso: false, mensagem: "Esta ação já está " + st + ". Peça ao gerente para alterar a família." };
    }
    var alvo = {}; ids.forEach(function (x) { alvo[String(x)] = true; });
    var linhas = [], pulados = 0;
    for (var r = 1; r < tab.valores.length; r++) {
      var v = tab.valores[r];
      if (!alvo[(v[cId] || '').toString()] || (v[cAcao] || '').toString() !== idAcao) continue;
      var sti = (v[cStatus] || '').toString().trim().toUpperCase();
      if (sti === 'CANCELADO') continue;
      // comprador: só os códigos dele que o gerente ainda não aprovou
      if (soProprios && (chaveNome_(v[cComp]) !== chaveNome_(ed.perfil.comprador) || sti === 'APROVADO')) { pulados++; continue; }
      linhas.push(r);
    }
    linhas.forEach(function (r) { gravarLinha_(tab, r + 1, CAMPOS_ITEM, d, false); });
    SpreadsheetApp.flush();
    var t2 = relerLinhas_(tab.aba, linhas.map(function (r) { return r + 1; }));
    return { sucesso: true, pulados: pulados, itens: linhas.map(function (r) { return linhaParaObjeto_(t2, t2.indice(r + 1), CAMPOS_ITEM); }),
      mensagem: "Alteração aplicada também nos outros " + linhas.length + " código(s) da família." + (pulados ? " " + pulados + " ficaram como estavam (já aprovados ou de outro comprador)." : "") };
  });
}

// VÍNCULO DE FOLHETO: produtos parecidos, com o mesmo preço, ocupam 1 posição só (ex.: Fanta 2L e Sprite 2L).
// vincular = true: os itens recebem o mesmo código na coluna GRUPO_FOLHETO e a mesma posição; false: desfaz.
// Comprador pode, mas só com itens dele e enquanto a ação está em montagem; gerente e ADM podem sempre.
function vincularItens(token, idAcao, ids, vincular) {
  var ed = editorDoPasse_(token, ['aprovar', 'itensTodos', 'itensProprios']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  idAcao = (idAcao || '').toString().trim();
  if (!Array.isArray(ids) || !ids.length || ids.length > 500) return { sucesso: false, mensagem: "Nenhum item escolhido." };
  if (vincular && ids.length < 2) return { sucesso: false, mensagem: "Marque pelo menos 2 produtos para vincular." };
  return comTrava_(function () {
    garantirColunas_(ABA_ITENS, [CAMPOS_ITEM.posNum, CAMPOS_ITEM.grupo]);
    var soProprios = !ed.perm.aprovar && !ed.perm.itensTodos;
    if (soProprios) {
      if (!ed.perfil.comprador) return { sucesso: false, mensagem: "Seu usuário está sem NOME DO COMPRADOR na aba ACESSOS PORTAL. Peça ao ADM." };
      var acoes = lerAba_(ABA_ACOES), la = acharLinha_(acoes, CAMPOS_ACAO.id, idAcao);
      if (!la) return { sucesso: false, mensagem: "A ação " + idAcao + " não existe mais." };
      var st = (acoes.valores[la - 1][acoes.col[CAMPOS_ACAO.status]] || '').toString().trim().toUpperCase();
      if (STATUS_ACAO_ABERTA.indexOf(st) === -1) return { sucesso: false, mensagem: "Esta ação não está mais em montagem. Peça ao gerente para vincular." };
    }
    var tab = lerAba_(ABA_ITENS);
    var cId = tab.col[CAMPOS_ITEM.id], cAcao = tab.col[CAMPOS_ITEM.acao], cComp = tab.col[CAMPOS_ITEM.comprador], cStatus = tab.col[CAMPOS_ITEM.status];
    var cGrupo = tab.col[CAMPOS_ITEM.grupo], cLado = tab.col[CAMPOS_ITEM.posicao], cNum = tab.col[CAMPOS_ITEM.posNum];
    if (cGrupo === undefined) return { sucesso: false, mensagem: "Coluna " + CAMPOS_ITEM.grupo + " não encontrada na aba PROMOCOES." };
    var alvo = {}; ids.forEach(function (x) { alvo[String(x)] = true; });
    var linhas = [], grupo = '', lado = '', numero = '';
    for (var r = 1; r < tab.valores.length; r++) {
      var v = tab.valores[r];
      if (!alvo[(v[cId] || '').toString()] || (v[cAcao] || '').toString() !== idAcao) continue;
      if ((v[cStatus] || '').toString().trim().toUpperCase() === 'CANCELADO') continue;
      if (soProprios && chaveNome_(v[cComp]) !== chaveNome_(ed.perfil.comprador)) return { sucesso: false, mensagem: "Há produto de outro comprador (" + nomeComprador_(v[cComp]) + "). Peça ao gerente para vincular." };
      if (!grupo && (v[cGrupo] || '').toString().trim()) grupo = (v[cGrupo] || '').toString().trim();
      var l = cLado === undefined ? '' : statusPedido_(v[cLado]);
      if (!lado && (l === 'FRENTE' || l === 'VERSO')) { lado = l; numero = cNum === undefined ? '' : paraNumero_(v[cNum]); }
      linhas.push(r);
    }
    if (!linhas.length || (vincular && linhas.length < 2)) return { sucesso: false, mensagem: "Itens não encontrados nesta ação. Clique em ↻ Atualizar." };
    if (vincular && !grupo) grupo = 'V' + new Date().getTime().toString(36).toUpperCase();
    var colGrupo = tab.aba.getRange(2, cGrupo + 1, tab.valores.length - 1, 1).getValues();
    linhas.forEach(function (r) { colGrupo[r - 1][0] = vincular ? grupo : ''; });
    tab.aba.getRange(2, cGrupo + 1, colGrupo.length, 1).setValues(colGrupo);
    // os vinculados passam a ter o mesmo lado e a mesma posição (os do primeiro que já estava posicionado)
    if (vincular && lado && cLado !== undefined && cNum !== undefined) {
      var colLado = tab.aba.getRange(2, cLado + 1, tab.valores.length - 1, 1).getValues();
      var colNum = tab.aba.getRange(2, cNum + 1, tab.valores.length - 1, 1).getValues();
      linhas.forEach(function (r) { colLado[r - 1][0] = lado; colNum[r - 1][0] = numero; });
      tab.aba.getRange(2, cLado + 1, colLado.length, 1).setValues(colLado);
      tab.aba.getRange(2, cNum + 1, colNum.length, 1).setValues(colNum);
    }
    SpreadsheetApp.flush();
    var t2 = relerLinhas_(tab.aba, linhas.map(function (r) { return r + 1; }));
    return { sucesso: true, itens: linhas.map(function (r) { return linhaParaObjeto_(t2, t2.indice(r + 1), CAMPOS_ITEM); }),
      mensagem: vincular ? linhas.length + " produtos vinculados: ocupam 1 posição no folheto." : "Vínculo desfeito: cada produto volta a ter a sua posição." };
  });
}

// =====================================================================
// SCANNTECH E MERCAFÁCIL
// O portal lê o arquivo exportado de cada plataforma (no navegador), junta as lojas de cada promoção
// e manda para cá. Aqui: promoção repetida é ignorada; se algo mudou (status, lojas, preço), a linha é atualizada.
// Uma linha por promoção (as lojas ficam na coluna LOJAS). As abas são criadas sozinhas.
// =====================================================================
var CANAIS = {
  'SCANNTECH': { aba: 'SCANNTECH', cols: [['CHAVE', 'chave'], ['TITULO', 'titulo'], ['INICIO', 'inicio'], ['FIM', 'fim'], ['TIPO', 'tipo'], ['INDUSTRIA', 'industria'],
    ['PRECO_ANTIGO', 'precoAntigo'], ['PRECO_NOVO', 'precoNovo'], ['DESCONTO', 'desconto'], ['REEMBOLSO', 'reembolso'], ['TIPO_REEMBOLSO', 'tipoReembolso'], ['LIMITE_ITENS', 'limiteItens'],
    ['EANS', 'eans'], ['CODIGOS_INTERNOS', 'cods'], ['STATUS', 'status'], ['QTD_LOJAS', 'qtdLojas'], ['LOJAS', 'lojas']] },
  'MERCAFÁCIL': { aba: 'MERCAFACIL', cols: [['CHAVE', 'chave'], ['PRODUTO', 'titulo'], ['SKU', 'sku'], ['EAN', 'eans'], ['CODIGOS_INTERNOS', 'cods'], ['CAMPANHA', 'campanha'], ['TIPO_OFERTA', 'tipo'],
    ['PRECO_1', 'preco1'], ['PRECO_2', 'preco2'], ['DESCONTO_PCT', 'descontoPct'], ['CASHBACK', 'cashback'], ['LEVE', 'leve'], ['PAGUE', 'pague'], ['MAX_CLIENTE', 'maxCliente'],
    ['INICIO', 'inicio'], ['FIM', 'fim'], ['STATUS', 'status'], ['STATUS_PROPOSTA', 'statusProposta'], ['MODALIDADE', 'modalidade'], ['PUBLICO', 'publico'], ['INDUSTRIA', 'industria'],
    ['QTD_LOJAS', 'qtdLojas'], ['LOJAS', 'lojas']] }
};
var CANAL_EXTRAS = ['IMPORTADO_EM', 'ATUALIZADO_EM', 'IMPORTADO_POR'];
var CANAL_DATAS = ['inicio', 'fim'];
var CANAL_NUMEROS = ['precoAntigo', 'precoNovo', 'desconto', 'reembolso', 'limiteItens', 'qtdLojas', 'preco1', 'preco2', 'descontoPct', 'cashback', 'leve', 'pague', 'maxCliente'];

function abaCanal_(fonte, criar) {
  var def = CANAIS[fonte];
  var planilha = planilhaDados_();
  var aba = planilha.getSheetByName(def.aba);
  if (!aba && criar) {
    aba = planilha.insertSheet(def.aba);
    var cab = def.cols.map(function (c) { return c[0]; }).concat(CANAL_EXTRAS);
    aba.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#0B2545');
    aba.setFrozenRows(1);
    def.cols.forEach(function (c, i) {
      var faixa = aba.getRange(2, i + 1, aba.getMaxRows() - 1, 1);
      if (CANAL_DATAS.indexOf(c[1]) !== -1) faixa.setNumberFormat('dd/MM/yyyy');
      else if (CANAL_NUMEROS.indexOf(c[1]) === -1) faixa.setNumberFormat('@'); // texto: EAN e códigos não viram número
    });
  }
  return aba;
}

// valor em forma de texto, igual para o que veio do arquivo e para o que está na planilha (serve para comparar)
function canalTexto_(campo, v) {
  if (CANAL_DATAS.indexOf(campo) !== -1) return v instanceof Date ? dataIso_(v) : (v || '').toString().trim();
  if (CANAL_NUMEROS.indexOf(campo) !== -1) { var n = paraNumero_(v); return n === '' ? '' : (Math.round(n * 10000) / 10000).toString(); }
  return (v === null || v === undefined) ? '' : v.toString().trim();
}
function canalCelula_(campo, v) {
  if (CANAL_DATAS.indexOf(campo) !== -1) return paraData_(v);
  if (CANAL_NUMEROS.indexOf(campo) !== -1) return paraNumero_(v);
  return textoSeguro_((v === null || v === undefined ? '' : v).toString().trim().substring(0, 5000));
}

// EAN -> código interno, pela aba PRODUTOS da base do Gerador de Placas
function mapaEanCodigo_() {
  var b = BASE_PRODUTOS;
  var aba = abrirPlanilha_(b.idPlanilha).getSheetByName(b.abaProdutos);
  if (!aba) throw new Error("Aba '" + b.abaProdutos + "' não encontrada na base de produtos.");
  var v = aba.getDataRange().getValues();
  var norm = function (x) { return semAcento_(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var cab = v[0].map(norm), cc = cab.indexOf(norm(b.prodCodigo)), ce = cab.indexOf(norm(b.prodEan));
  if (cc === -1 || ce === -1) throw new Error("Colunas de código/EAN não encontradas na aba " + b.abaProdutos + ".");
  var mapa = {};
  for (var r = 1; r < v.length; r++) {
    var ean = eanLimpo_(v[r][ce]), cod = String(v[r][cc]).trim();
    if (ean && cod && !mapa[ean]) mapa[ean] = cod;
  }
  return mapa;
}
function eanLimpo_(v) {
  var s = (typeof v === 'number') ? v.toFixed(0) : (v || '').toString();
  return s.replace(/\D/g, '').replace(/^0+/, '');
}

// registros = [{ chave, titulo, inicio, fim, eans, status, lojas, qtdLojas, ... }] já agrupados por promoção
function importarCanal(token, fonte, registros) {
  var ed = editorDoPasse_(token, 'aprovar'); // só gerente e ADM sobem os arquivos
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  var def = CANAIS[fonte];
  if (!def) return { sucesso: false, mensagem: "Arquivo não reconhecido." };
  if (!Array.isArray(registros) || !registros.length) return { sucesso: false, mensagem: "O arquivo não tem promoções." };
  if (registros.length > 5000) return { sucesso: false, mensagem: "Arquivo grande demais (mais de 5.000 promoções)." };

  var mapa = null, avisoBase = '';
  try { mapa = mapaEanCodigo_(); } catch (erro) { avisoBase = 'Não consegui ler a base de produtos para achar os códigos internos: ' + erro.message; }

  return comTrava_(function () {
    var aba = abaCanal_(fonte, true);
    var ncol = def.cols.length + CANAL_EXTRAS.length;
    var ultima = aba.getLastRow();
    var atuais = ultima > 1 ? aba.getRange(2, 1, ultima - 1, ncol).getValues() : [];
    var porChave = {};
    atuais.forEach(function (linha, i) { var k = (linha[0] || '').toString(); if (k) porChave[k] = i; });
    var iCods = def.cols.map(function (c) { return c[1]; }).indexOf('cods');
    var iStatus = def.cols.map(function (c) { return c[1]; }).indexOf('status');
    var agora = agoraTexto_(), quem = textoSeguro_(ed.linha.nome);
    var novas = [], res = { novas: 0, atualizadas: 0, statusMudou: 0, repetidas: 0, semCodigo: 0 }, vistas = {};

    registros.forEach(function (reg) {
      var chave = (reg.chave || '').toString().trim();
      if (!chave || vistas[chave]) return;
      vistas[chave] = true;
      // códigos internos: SKU do Mercafácil (quando é número) + EANs encontrados na base
      var cods = [];
      if (reg.sku && /^\d+$/.test(String(reg.sku).trim())) cods.push(String(reg.sku).trim());
      if (mapa) (reg.eans || '').toString().split(/[,;\s]+/).forEach(function (e) { var c = mapa[eanLimpo_(e)]; if (c && cods.indexOf(c) === -1) cods.push(c); });
      reg.cods = cods.join(', ');
      if (!cods.length) res.semCodigo++;

      var linha = def.cols.map(function (c) { return canalCelula_(c[1], reg[c[1]]); });
      var i = porChave[chave];
      if (i === undefined) {
        novas.push(linha.concat([agora, agora, quem])); res.novas++;
        return;
      }
      var antiga = atuais[i], mudou = false;
      def.cols.forEach(function (c, j) {
        // sem a base de produtos não apaga os códigos que já estavam gravados
        if (j === iCods && !mapa && !reg.cods) { linha[j] = antiga[j]; return; }
        if (canalTexto_(c[1], antiga[j]) !== canalTexto_(c[1], reg[c[1]])) mudou = true;
      });
      if (!mudou) { res.repetidas++; return; }
      if (canalTexto_('status', antiga[iStatus]) !== canalTexto_('status', reg.status)) res.statusMudou++;
      aba.getRange(i + 2, 1, 1, ncol).setValues([linha.concat([antiga[def.cols.length], agora, quem])]);
      res.atualizadas++;
    });
    if (novas.length) aba.getRange(aba.getLastRow() + 1, 1, novas.length, ncol).setValues(novas);
    SpreadsheetApp.flush();
    res.sucesso = true; res.fonte = fonte; res.aviso = avisoBase;
    res.mensagem = fonte + ': ' + res.novas + ' nova(s), ' + res.atualizadas + ' atualizada(s)' + (res.statusMudou ? ' (' + res.statusMudou + ' com status diferente)' : '') + ', ' + res.repetidas + ' repetida(s) ignorada(s).';
    res.externas = lerCanais_('');
    return res;
  });
}

// lista completa dos dois canais, de todas as datas (botões de baixar em Excel / TXT)
function getCanaisCompleto(token) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  return { sucesso: true, externas: lerCanais_('') };
}

// promoções dos dois canais para o navegador (limiteIso = só as que terminam a partir desta data; '' = todas)
function lerCanais_(limiteIso) {
  var lista = [];
  Object.keys(CANAIS).forEach(function (fonte) {
    var def = CANAIS[fonte], aba = abaCanal_(fonte, false);
    if (!aba || aba.getLastRow() < 2) return;
    var v = aba.getRange(2, 1, aba.getLastRow() - 1, def.cols.length + CANAL_EXTRAS.length).getValues();
    v.forEach(function (linha) {
      if (!linha[0]) return;
      var o = { fonte: fonte };
      def.cols.forEach(function (c, j) {
        var x = linha[j];
        o[c[1]] = CANAL_DATAS.indexOf(c[1]) !== -1 ? dataIso_(x) : (x instanceof Date ? dataIso_(x) : (typeof x === 'number' ? x : (x || '').toString()));
      });
      o.atualizadoEm = textoData_(linha[def.cols.length + 1]);
      if (limiteIso && o.fim && o.fim < limiteIso) return;
      lista.push(o);
    });
  });
  return lista;
}

function textoData_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  return (valor === null || valor === undefined) ? '' : valor.toString();
}

// =====================================================================
// UNIFICAR COMPRADORES (tela "Compradores", só ADM)
// Troca um ou mais nomes por um só na coluna COMPRADOR da aba PROMOCOES, na lista da aba CADASTROS
// e no NOME DO COMPRADOR da aba ACESSOS PORTAL. Cada troca fica anotada na aba "LOG COMPRADORES".
// =====================================================================
// compara nomes de comprador sem ligar para acento, maiúscula ou espaço sobrando (ex.: "João " = "JOAO")
function chaveNome_(v) { return statusPedido_(v).replace(/\s+/g, ' '); }
function nomeComprador_(v) { return (v === null || v === undefined ? '' : v).toString().replace(/\s+/g, ' ').trim().toUpperCase(); }

function listarCompradores(token) {
  var ed = editorDoPasse_(token);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (ed.perfil.perfil !== 'ADM') return { sucesso: false, mensagem: "Só o ADM unifica compradores." };
  var t = lerAba_(ABA_ITENS), c = t.col[CAMPOS_ITEM.comprador], cAcao = t.col[CAMPOS_ITEM.acao];
  var mapa = {};
  var pega = function (n) { return mapa[n] || (mapa[n] = { nome: n, itens: 0, acoes: {}, naLista: false, usuarios: [] }); };
  for (var r = 1; r < t.valores.length; r++) {
    var n = nomeComprador_(t.valores[r][c]);
    if (!n) continue;
    var x = pega(n); x.itens++; x.acoes[(t.valores[r][cAcao] || '').toString()] = true;
  }
  (lerCadastros_().COMPRADOR || []).forEach(function (n) { n = nomeComprador_(n); if (n) pega(n).naLista = true; });
  var aba = abaAcessos_(false);
  if (aba) aba.getDataRange().getValues().slice(1).forEach(function (l) { var n = nomeComprador_(l[2]); if (n && l[0]) pega(n).usuarios.push(l[0].toString()); });
  var lista = Object.keys(mapa).map(function (k) { var x = mapa[k]; return { nome: x.nome, itens: x.itens, acoes: Object.keys(x.acoes).length, naLista: x.naLista, usuarios: x.usuarios }; });
  lista.sort(function (a, b) { return a.nome.localeCompare(b.nome); });
  return { sucesso: true, compradores: lista };
}

// de = [nomes que vão sumir], para = nome que fica
function unificarCompradores(token, de, para) {
  var ed = editorDoPasse_(token);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (ed.perfil.perfil !== 'ADM') return { sucesso: false, mensagem: "Só o ADM unifica compradores." };
  para = nomeComprador_(para);
  if (!para) return { sucesso: false, mensagem: "Informe o nome que deve ficar." };
  if (para.length > 60) return { sucesso: false, mensagem: "O nome pode ter até 60 letras." };
  var origem = {};
  (Array.isArray(de) ? de : []).forEach(function (n) { n = nomeComprador_(n); if (n && n !== para) origem[n] = true; });
  var nomes = Object.keys(origem);
  if (!nomes.length) return { sucesso: false, mensagem: "Escolha pelo menos um nome diferente do nome que fica." };
  if (nomes.length > 50) return { sucesso: false, mensagem: "No máximo 50 nomes por vez." };

  return comTrava_(function () {
    // 1) itens
    var t = lerAba_(ABA_ITENS), c = t.col[CAMPOS_ITEM.comprador], trocados = 0;
    if (t.valores.length > 1) {
      var col = t.aba.getRange(2, c + 1, t.valores.length - 1, 1).getValues();
      for (var r = 0; r < col.length; r++) if (origem[nomeComprador_(col[r][0])]) { col[r][0] = textoSeguro_(para); trocados++; }
      if (trocados) t.aba.getRange(2, c + 1, col.length, 1).setValues(col);
    }
    // 2) lista do menu suspenso (aba CADASTROS): tira os nomes antigos e garante o nome que fica
    var cad = planilhaDados_().getSheetByName(ABA_CADASTROS);
    if (cad) {
      var cab = cad.getRange(1, 1, 1, cad.getLastColumn()).getValues()[0], cc = -1;
      for (var i = 0; i < cab.length; i++) if (nomeComprador_(cab[i]) === 'COMPRADOR') { cc = i + 1; break; }
      if (cc > 0 && cad.getLastRow() > 1) {
        var faixa = cad.getRange(2, cc, cad.getLastRow() - 1, 1), atual = faixa.getValues(), fica = [];
        atual.forEach(function (l) { var n = nomeComprador_(l[0]); if (n && !origem[n] && fica.indexOf(n) === -1) fica.push(n); });
        if (fica.indexOf(para) === -1) fica.push(para);
        fica.sort();
        var linhas = Math.max(atual.length, fica.length), saida = [];
        for (var k = 0; k < linhas; k++) saida.push([k < fica.length ? textoSeguro_(fica[k]) : '']);
        cad.getRange(2, cc, linhas, 1).setValues(saida);
      }
    }
    // 3) usuários com o nome antigo passam a ter o nome novo
    var ac = abaAcessos_(false), usuarios = 0;
    if (ac && ac.getLastRow() > 1) {
      var fx = ac.getRange(2, 3, ac.getLastRow() - 1, 1), v = fx.getValues();
      v.forEach(function (l) { if (origem[nomeComprador_(l[0])]) { l[0] = textoSeguro_(para); usuarios++; } });
      if (usuarios) fx.setValues(v);
    }
    // 4) registro da troca
    try {
      var p = planilhaDados_(), log = p.getSheetByName('LOG COMPRADORES');
      if (!log) { log = p.insertSheet('LOG COMPRADORES'); log.appendRow(['DATA', 'QUEM', 'NOMES TROCADOS', 'NOME QUE FICOU', 'ITENS ALTERADOS', 'USUÁRIOS ALTERADOS']); log.getRange('A1:F1').setFontWeight('bold'); log.setFrozenRows(1); }
      log.appendRow([agoraTexto_(), textoSeguro_(ed.linha.nome), textoSeguro_(nomes.join(' | ')), textoSeguro_(para), trocados, usuarios]);
    } catch (erro) {}
    SpreadsheetApp.flush();
    return { sucesso: true, itens: trocados, usuarios: usuarios,
      mensagem: nomes.join(', ') + ' → ' + para + ': ' + trocados + ' item(ns) alterado(s)' + (usuarios ? ' e ' + usuarios + ' usuário(s)' : '') + '.' };
  });
}

// =====================================================================
// FOTO DO USUÁRIO LOGADO (círculo no topo) — mesma pasta de fotos do organograma, pelo nome do login.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS_DO_ORGANOGRAMA';

function lerFotosOrganograma_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('fotos_organograma');
  if (salvo) return JSON.parse(salvo);
  var fotos = [];
  try {
    var arquivos = DriveApp.getFolderById(PASTA_FOTOS_ORGANOGRAMA).getFiles();
    while (arquivos.hasNext()) {
      var arq = arquivos.next();
      if (arq.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normalizarNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId() });
    }
  } catch (erro) {
    Logger.log('Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos;
  }
  try { cache.put('fotos_organograma', JSON.stringify(fotos), 600); } catch (erro) {}
  return fotos;
}

function normalizarNomeFoto_(texto) {
  return semAcento_(texto).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// 1º nome igual e demais partes do arquivo = início dos sobrenomes, na ordem ("LUCAS H" -> "Lucas Henrique")
function acharFoto_(nomePessoa, fotos) {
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
  return melhor;
}

function fotoDoUsuario_(nomeUsuario) {
  try {
    var fotos = lerFotosOrganograma_();
    // login em formato de e-mail ("maria.silva.empresa@gmail.com") vira "MARIA SILVA EMPRESA"
    var nome = (nomeUsuario || '').toString().split('@')[0].replace(/[._]+/g, ' ');
    var id = acharFoto_(nome, fotos);
    if (!id) {
      var primeiroNome = normalizarNomeFoto_(nome).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiroNome; });
      if (primeiroNome && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// Rode no editor quando uma permissão nova (ex.: Drive) não for pedida: apaga a autorização antiga.
// Depois rode conferirFotoUsuario: o Google pede a autorização de novo, já com as permissões do appsscript.json.
function reautorizar() {
  ScriptApp.invalidateAuth();
  Logger.log('Autorização antiga apagada. Agora rode conferirFotoUsuario e aceite a nova autorização.');
}

// Rode no editor para autorizar o acesso ao Drive e ver se a sua foto foi encontrada.
function conferirFotoUsuario() {
  CacheService.getScriptCache().remove('fotos_organograma');
  Logger.log(lerFotosOrganograma_().length + ' foto(s) na pasta.');
  Logger.log('Foto de ' + Session.getEffectiveUser().getEmail() + ': ' + (fotoDoUsuario_(Session.getEffectiveUser().getEmail()) || 'não encontrada'));
}

// =====================================================================
// FOTOS DOS PRODUTOS (boneca do folheto)
//   1) INTERNET (principal): busca pelo código de barras na base pública Open Food Facts.
//   2) ENVIADA PELO PORTAL: a pessoa escolhe a imagem, o portal salva na pasta do Drive e passa a usar essa.
// O que já foi procurado fica na aba FOTOS (criada sozinha), para não procurar de novo a cada abertura.
// Precisa, no appsscript.json, dos escopos script.external_request (internet) e drive (salvar na pasta).
// =====================================================================
var ABA_FOTOS = 'FOTOS';
var FOTOS_NOME_PASTA = 'FOTOS PRODUTOS - PORTAL DE PROMOCOES';
var FOTOS_POR_CHAMADA = 20;      // quantos produtos novos procura na internet por vez
var FOTOS_DIAS_NOVA_BUSCA = 30;  // produto sem foto na internet: procura de novo depois destes dias
// 2ª base, usada só quando a Open Food Facts não tem a foto: Cosmos (Bluesoft). Precisa da chave da sua conta do Cosmos
// na propriedade do script COSMOS_TOKEN (Configurações do projeto › Propriedades do script). Sem a chave, fica só a 1ª base.
var COSMOS_POR_CHAMADA = 10;     // o plano gratuito do Cosmos tem limite diário de consultas
function tokenCosmos_() { return (PropertiesService.getScriptProperties().getProperty('COSMOS_TOKEN') || '').trim(); }
// devolve { url } quando consultou (com ou sem foto) ou { limite: true } quando o Cosmos recusou (chave inválida ou limite do dia)
function fotoCosmos_(ean, token) {
  var resp = UrlFetchApp.fetch('https://api.cosmos.bluesoft.com.br/gtins/' + ean + '.json',
    { muteHttpExceptions: true, headers: { 'X-Cosmos-Token': token, 'User-Agent': 'Cosmos-API-Request', 'Content-Type': 'application/json' } });
  var codigo = resp.getResponseCode();
  if (codigo === 404) return { url: '' };
  if (codigo !== 200) return { limite: true, codigo: codigo };
  try { var j = JSON.parse(resp.getContentText()), u = (j && j.thumbnail || '').toString(); return { url: /^https:\/\//.test(u) ? u : '' }; } catch (erro) { return { url: '' }; }
}

function abaFotos_() {
  var planilha = planilhaDados_(), aba = planilha.getSheetByName(ABA_FOTOS);
  if (!aba) {
    aba = planilha.insertSheet(ABA_FOTOS);
    aba.getRange(1, 1, 1, 5).setValues([['COD_INTERNO', 'EAN', 'FOTO', 'ORIGEM', 'ATUALIZADO_EM']]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#0B2545');
    aba.setFrozenRows(1); aba.getRange('A:B').setNumberFormat('@');
  }
  return aba;
}
// código interno -> lista de códigos de barras (aba PRODUTOS da base do Gerador de Placas)
function mapaCodigoEans_() {
  var eanCod = mapaEanCodigo_(), mapa = {};
  for (var ean in eanCod) { var c = eanCod[ean]; (mapa[c] = mapa[c] || []).push(ean); }
  return mapa;
}
function pastaFotos_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PASTA_FOTOS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (erro) {} }
  var pasta = DriveApp.createFolder(FOTOS_NOME_PASTA);
  props.setProperty('PASTA_FOTOS', pasta.getId());
  return pasta;
}

// cods = códigos internos que a tela precisa. Devolve { fotos: { cod: url ou '' }, faltam: quantos ainda não foram procurados }
function buscarFotos(token, cods) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  var pedidos = {}, lista = [];
  (Array.isArray(cods) ? cods : []).forEach(function (c) { c = (c === null || c === undefined ? '' : c).toString().trim(); if (/^\d+$/.test(c) && !pedidos[c] && lista.length < 400) { pedidos[c] = true; lista.push(c); } });
  if (!lista.length) return { sucesso: true, fotos: {}, faltam: 0 };

  var aba = abaFotos_(), v = aba.getDataRange().getValues(), fotos = {}, linhaDe = {}, procurar = [];
  var cosmos = tokenCosmos_(), origemDe = {}, semData = {};
  var limite = new Date().getTime() - FOTOS_DIAS_NOVA_BUSCA * 86400000;
  for (var r = 1; r < v.length; r++) {
    var cod = (v[r][0] || '').toString().trim(); if (!pedidos[cod]) continue;
    linhaDe[cod] = r + 1;
    var url = (v[r][2] || '').toString().trim(), quando = v[r][4] instanceof Date ? v[r][4].getTime() : 0;
    var soPrimeiraBase = (v[r][3] || '').toString().trim() === 'SEM FOTO';   // ainda não tentou no Cosmos
    // tem foto, ou já procurou há pouco tempo e não achou (se agora existe a chave do Cosmos, tenta de novo nele)
    if (url || (quando > limite && !(soPrimeiraBase && cosmos))) fotos[cod] = url;
  }
  lista.forEach(function (c) { if (fotos[c] === undefined) procurar.push(c); });
  var agora = procurar.slice(0, FOTOS_POR_CHAMADA), faltam = procurar.length - agora.length, erroBusca = '';
  if (agora.length) {
    try {
      var eansDe = mapaCodigoEans_(), reqs = [], dono = [];
      agora.forEach(function (c) {
        var ean = (eansDe[c] || []).filter(function (e) { return e.length >= 8 && e.length <= 14; })[0];
        if (!ean) { fotos[c] = ''; origemDe[c] = 'SEM CODIGO DE BARRAS'; return; }
        while (ean.length > 8 && ean.length < 13) ean = '0' + ean;
        reqs.push({ url: 'https://world.openfoodfacts.org/api/v2/product/' + ean + '.json?fields=code,image_front_url,image_front_small_url',
          muteHttpExceptions: true, headers: { 'User-Agent': 'PortalPromocoes/1.0 (Google Apps Script)' } });
        dono.push({ cod: c, ean: ean });
      });
      var respostas = reqs.length ? UrlFetchApp.fetchAll(reqs) : [];
      respostas.forEach(function (resp, i) {
        var achou = '';
        try { if (resp.getResponseCode() === 200) { var j = JSON.parse(resp.getContentText()); if (j && j.status === 1 && j.product) achou = j.product.image_front_url || j.product.image_front_small_url || ''; } } catch (erro) {}
        if (!/^https:\/\//.test(achou)) achou = '';
        fotos[dono[i].cod] = achou; dono[i].url = achou; if (achou) origemDe[dono[i].cod] = 'INTERNET';
      });
      // 2ª tentativa, só para os que a 1ª base não tem: Cosmos (se a chave estiver configurada)
      if (cosmos) {
        var tentados = 0, parou = false;
        dono.forEach(function (d) {
          if (d.url) return;
          if (parou || tentados >= COSMOS_POR_CHAMADA) { semData[d.cod] = true; return; }   // fica para a próxima abertura
          tentados++;
          var rc = fotoCosmos_(d.ean, cosmos);
          if (rc.limite) { parou = true; semData[d.cod] = true; erroBusca = 'O Cosmos recusou a consulta (código ' + rc.codigo + '): chave inválida ou limite do dia atingido.'; return; }
          fotos[d.cod] = rc.url; d.url = rc.url; origemDe[d.cod] = rc.url ? 'COSMOS' : 'SEM FOTO (2 BASES)';
        });
      }
      // guarda o resultado (com ou sem foto) para não procurar de novo
      comTrava_(function () {
        var novas = [], data = new Date(), eanDe = {}; dono.forEach(function (d) { eanDe[d.cod] = d.ean; });
        agora.forEach(function (c) {
          var linha = [c, eanDe[c] || '', fotos[c] || '', origemDe[c] || (fotos[c] ? 'INTERNET' : 'SEM FOTO'), semData[c] ? '' : data];
          if (linhaDe[c]) aba.getRange(linhaDe[c], 1, 1, 5).setValues([linha]); else novas.push(linha);
        });
        if (novas.length) aba.getRange(aba.getLastRow() + 1, 1, novas.length, 5).setValues(novas);
        return true;
      });
    } catch (erro) { erroBusca = erro.message; agora.forEach(function (c) { if (fotos[c] === undefined) fotos[c] = ''; }); }
  }
  return { sucesso: true, fotos: fotos, faltam: faltam, erroBusca: erroBusca };
}

// Foto enviada pelo portal: salva na pasta do Drive (nome = código interno) e passa a valer no lugar da foto da internet.
// imagem = "data:image/jpeg;base64,..." já reduzida pelo navegador.
function salvarFotoProduto(token, cod, imagem) {
  var ed = editorDoPasse_(token, ['aprovar', 'itensTodos', 'itensProprios', 'placas']);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  cod = (cod || '').toString().trim();
  if (!/^\d+$/.test(cod)) return { sucesso: false, mensagem: "O produto precisa ter código interno para receber foto." };
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec((imagem || '').toString());
  if (!m) return { sucesso: false, mensagem: "Imagem inválida. Use um arquivo JPG ou PNG." };
  if (m[2].length > 2800000) return { sucesso: false, mensagem: "Imagem grande demais (máximo de 2 MB)." };
  try {
    var pasta = pastaFotos_(), ext = m[1] === 'image/png' ? '.png' : m[1] === 'image/webp' ? '.webp' : '.jpg';
    var antigos = pasta.getFiles();
    while (antigos.hasNext()) { var a = antigos.next(); if (a.getName().replace(/\.[^.]+$/, '') === cod) a.setTrashed(true); }
    var arquivo = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], cod + ext));
    try { arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (erroComp) {}
    var url = 'https://lh3.googleusercontent.com/d/' + arquivo.getId() + '=w400';
    comTrava_(function () {
      var aba = abaFotos_(), v = aba.getDataRange().getValues(), linha = 0;
      for (var r = 1; r < v.length; r++) if ((v[r][0] || '').toString().trim() === cod) { linha = r + 1; break; }
      var dados = [cod, linha ? v[linha - 1][1] : '', url, 'PORTAL · ' + ed.linha.nome, new Date()];
      aba.getRange(linha || aba.getLastRow() + 1, 1, 1, 5).setValues([dados]);
      return true;
    });
    return { sucesso: true, url: url, mensagem: "Foto salva na pasta do Drive." };
  } catch (erro) {
    return { sucesso: false, mensagem: "Não foi possível salvar a foto: " + erro.message };
  }
}

// Rode no editor depois de incluir os escopos novos no appsscript.json: autoriza a internet e o Drive e testa uma busca.
function conferirFotos() {
  var resp = UrlFetchApp.fetch('https://world.openfoodfacts.org/api/v2/product/7894900011517.json?fields=code,image_front_url', { muteHttpExceptions: true, headers: { 'User-Agent': 'PortalPromocoes/1.0 (Google Apps Script)' } });
  Logger.log('Internet: resposta ' + resp.getResponseCode() + ' · ' + resp.getContentText().substring(0, 200));
  var chave = tokenCosmos_();
  if (chave) { var rc = fotoCosmos_('7891000100103', chave); Logger.log('Cosmos: ' + (rc.limite ? 'recusou (código ' + rc.codigo + '): chave inválida ou limite do dia' : rc.url ? 'funcionou · ' + rc.url : 'respondeu, mas sem foto para o produto de teste')); }
  else Logger.log('Cosmos: sem chave (propriedade COSMOS_TOKEN). Fica só a Open Food Facts.');
  var pasta = pastaFotos_();
  Logger.log('Pasta das fotos enviadas: ' + pasta.getName() + ' · ' + pasta.getUrl());
  Logger.log('Aba FOTOS: ' + (abaFotos_().getLastRow() - 1) + ' produto(s) já procurados.');
}

// =====================================================================
// ORDEM DO MENU (o ADM define; vale para todos). Fica guardada nas propriedades do script.
// =====================================================================
var ITENS_MENU = ['painel', 'abertas', 'acoes', 'conflitos', 'canais', 'historico', 'dashboard', 'usuarios', 'compradores', 'ajuda'];
function lerOrdemMenu_() {
  try {
    var lista = JSON.parse(PropertiesService.getScriptProperties().getProperty('ORDEM_MENU') || '[]');
    return Array.isArray(lista) ? lista.filter(function (x) { return ITENS_MENU.indexOf(x) !== -1; }) : [];
  } catch (erro) { return []; }
}
function salvarOrdemMenu(token, lista) {
  var ed = editorDoPasse_(token);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (ed.perfil.perfil !== 'ADM') return { sucesso: false, mensagem: "Só o ADM muda a ordem do menu." };
  if (!Array.isArray(lista)) return { sucesso: false, mensagem: "Ordem inválida." };
  var limpa = [];
  lista.forEach(function (x) { if (ITENS_MENU.indexOf(x) !== -1 && limpa.indexOf(x) === -1) limpa.push(x); });
  PropertiesService.getScriptProperties().setProperty('ORDEM_MENU', JSON.stringify(limpa));
  return { sucesso: true, mensagem: "Ordem do menu salva. Vale para todos na próxima atualização." };
}

// =====================================================================
// USUÁRIOS DO PORTAL (tela "Usuários", só ADM) — grava na aba ACESSOS PORTAL
// =====================================================================
function listarAcessos(token) {
  var ed = editorDoPasse_(token);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (ed.perfil.perfil !== 'ADM') return { sucesso: false, mensagem: "Só o ADM vê os usuários." };
  var aba = abaAcessos_(true), dados = aba.getDataRange().getValues(), usuarios = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0]) continue;
    usuarios.push({ usuario: dados[i][0].toString().trim(), perfil: statusPedido_(dados[i][1]) || 'CONSULTA', comprador: (dados[i][2] || '').toString().trim().toUpperCase(),
      ativo: statusPedido_(dados[i][3]) !== 'NAO', obs: (dados[i][4] || '').toString(), criaAcao: statusPedido_(dados[i][5]) === 'SIM' });
  }
  // nomes da aba LOGIN central, para escolher quem incluir
  var logins = [];
  try {
    var l = planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues();
    for (var j = 1; j < l.length; j++) if (l[j][COL_LOGIN_USUARIO]) logins.push(l[j][COL_LOGIN_USUARIO].toString().trim());
  } catch (erro) {}
  // externos (só leitura): quem entra neste projeto e por quê
  var idProjeto = idDesteProjeto_(), padrao = {};
  logins.forEach(function (x) { padrao[normalizarUsuario(x)] = true; });
  var externos = lerExternos_().filter(function (e) { return !padrao[normalizarUsuario(e.usuario)]; }).map(function (e) {
    var s = situacaoExterno_(e, idProjeto);
    return { usuario: e.usuario, nome: e.nome, ativo: e.ativo, entra: s.entra, motivo: s.motivo };
  });
  return { sucesso: true, usuarios: usuarios, logins: logins, perfis: PERFIS, externos: externos, perfilExterno: PERFIL_DO_EXTERNO };
}

// d = { usuario, perfil, comprador, ativo, obs, criaAcao }
function salvarAcesso(token, d) {
  var ed = editorDoPasse_(token);
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  if (ed.perfil.perfil !== 'ADM') return { sucesso: false, mensagem: "Só o ADM altera os usuários." };
  d = d || {};
  var usuario = (d.usuario || '').toString().trim();
  if (!usuario) return { sucesso: false, mensagem: "Informe o usuário." };
  var alvo = buscarUsuarioLogin_(usuario);
  if (!alvo) return { sucesso: false, mensagem: 'O usuário "' + usuario + '" não existe na aba LOGIN central. Cadastre lá primeiro.' };
  if (alvo.externo) return { sucesso: false, mensagem: 'O usuário "' + usuario + '" é externo: entra sempre só como consulta, e o acesso dele é dado ou tirado pelo ADM no Portal de Links.' };
  var perfil = statusPedido_(d.perfil);
  if (PERFIS.indexOf(perfil) === -1) return { sucesso: false, mensagem: "Perfil inválido." };
  var comprador = (d.comprador || '').toString().trim().toUpperCase();
  if (perfil === 'COMPRADOR' && !comprador) return { sucesso: false, mensagem: "Para o perfil COMPRADOR, informe o nome do comprador (igual ao que aparece nos itens)." };
  var eu = normalizarUsuario(ed.linha.nome) === normalizarUsuario(usuario);
  if (eu && (perfil !== 'ADM' || d.ativo === false)) return { sucesso: false, mensagem: "Você não pode tirar o seu próprio acesso de ADM." };
  return comTrava_(function () {
    var aba = abaAcessos_(true), dados = aba.getDataRange().getValues(), busca = normalizarUsuario(usuario), linha = 0;
    for (var i = 1; i < dados.length; i++) if (dados[i][0] && normalizarUsuario(dados[i][0]) === busca) { linha = i + 1; break; }
    if (!linha) linha = aba.getLastRow() + 1;
    aba.getRange(linha, 1, 1, 6).setValues([[textoSeguro_(usuario), perfil, textoSeguro_(comprador), d.ativo === false ? 'NÃO' : 'SIM', textoSeguro_((d.obs || '').toString().substring(0, 300)), d.criaAcao ? 'SIM' : 'NÃO']]);
    SpreadsheetApp.flush();
    return { sucesso: true, mensagem: "Acesso de " + usuario + " salvo." };
  });
}

// =====================================================================
// RELATÓRIO 482 (cadeia de preço) = CÓDIGO FAMÍLIA do sistema
// O portal lê o arquivo mais recente da pasta do Drive cujo nome começa com "482" (texto separado por tabulação,
// com as colunas idsubproduto, descricao, valprecovarejo, idcadeiapreco e descrcadeiapreco).
// Produtos com a mesma cadeia de preço são da mesma família. Para atualizar, basta salvar um 482 novo na pasta.
// =====================================================================
var RELATORIO_482 = { pasta: 'COLE_AQUI_O_ID_DA_PASTA_DO_RELATORIO_482', nomeComeca: '482' };

// { id, nome, arquivo, membros: [{ cod, ciss, preco }] } da família do código, ou null se ele não tem cadeia
function familia482_(cod) {
  var cache = CacheService.getScriptCache(), chave = 'fam482_' + cod;
  var salvo = cache.get(chave);
  if (salvo) return salvo === '-' ? null : JSON.parse(salvo);

  var arquivos = DriveApp.getFolderById(RELATORIO_482.pasta).getFiles(), escolhido = null;
  while (arquivos.hasNext()) {
    var a = arquivos.next();
    if (a.getName().indexOf(RELATORIO_482.nomeComeca) !== 0) continue;
    if (!escolhido || a.getLastUpdated() > escolhido.getLastUpdated()) escolhido = a;
  }
  if (!escolhido) throw new Error('Não achei o relatório 482 na pasta do Drive (arquivo com nome começando por "482").');
  var texto = escolhido.getBlob().getDataAsString('ISO-8859-1');
  var linhas = texto.split(/\r?\n/);
  var cab = linhas[0].split('\t').map(function (h) { return h.trim().toLowerCase(); });
  var cSub = cab.indexOf('idsubproduto'), cDesc = cab.indexOf('descricao'), cPreco = cab.indexOf('valprecovarejo'), cCad = cab.indexOf('idcadeiapreco'), cNome = cab.indexOf('descrcadeiapreco');
  if (cSub === -1 || cCad === -1) throw new Error('O relatório 482 não tem as colunas idsubproduto e idcadeiapreco.');
  var minha = '', nome = '', membros = [];
  // 1ª passada: acha a cadeia do código
  for (var i = 1; i < linhas.length; i++) {
    var c = linhas[i].split('\t');
    if ((c[cSub] || '').trim() === cod) { minha = (c[cCad] || '').trim(); nome = cNome === -1 ? '' : (c[cNome] || '').trim(); break; }
  }
  if (!minha) { try { cache.put(chave, '-', 3600); } catch (erro) {} return null; }
  // 2ª passada: todos os produtos da mesma cadeia
  for (var j = 1; j < linhas.length; j++) {
    var d = linhas[j].split('\t');
    if ((d[cCad] || '').trim() !== minha) continue;
    membros.push({ cod: (d[cSub] || '').trim(), ciss: cDesc === -1 ? '' : (d[cDesc] || '').replace(/\s+/g, ' ').trim(), preco: cPreco === -1 ? '' : paraNumero_((d[cPreco] || '').trim()) });
  }
  membros.sort(function (x, y) { return x.ciss.localeCompare(y.ciss); });
  var fam = { id: minha, nome: nome, arquivo: escolhido.getName(), membros: membros };
  // guarda por 1 hora para todos os códigos da família (o próximo sabor digitado não lê o arquivo de novo)
  try {
    var json = JSON.stringify(fam), lote = {};
    if (json.length < 90000) { membros.forEach(function (m) { lote['fam482_' + m.cod] = json; }); cache.putAll(lote, 3600); }
  } catch (erro) {}
  return fam;
}

// Rode no editor para conferir se o portal acha e lê o relatório 482 (troque o código se quiser).
function conferirRelatorio482() {
  ['104440', '38777'].forEach(function (cod) {
    CacheService.getScriptCache().remove('fam482_' + cod);
    try {
      var f = familia482_(cod);
      Logger.log(f ? cod + ': arquivo "' + f.arquivo + '" · família ' + f.id + ' (' + f.nome + ') com ' + f.membros.length + ' produtos.' : cod + ': sem cadeia de preço no 482.');
    } catch (erro) { Logger.log(cod + ': ERRO ao ler o 482 → ' + erro.message); }
  });
}

// =====================================================================
// PRODUTO PELO CÓDIGO: 1º a base do gerador de placas (se configurada), 2º a última promoção
// =====================================================================
function buscarProduto(token, cod) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  cod = (cod || '').toString().trim();
  if (!/^\d+$/.test(cod)) return { sucesso: false, mensagem: "Código inválido." };
  var res = { sucesso: true, cod: cod, base: null, ultima: null };
  try { res.base = produtoDaBase_(cod); } catch (erro) { res.erroBase = erro.message; }
  var h = buscarHistorico(token, cod);
  if (h && h.sucesso && h.itens.length) res.ultima = h.itens[0];
  // família do sistema (cadeia de preço do relatório 482): a grade carrega uma linha para cada produto dela
  try { res.cadeia = familia482_(cod); } catch (erro) { res.erroCadeia = erro.message; }
  return res;
}

function produtoDaBase_(cod) {
  var b = BASE_PRODUTOS;
  if (!b.idPlanilha) return null;
  var cache = CacheService.getScriptCache(), chave = 'base_prod2_' + cod;
  var salvo = cache.get(chave);
  if (salvo) return JSON.parse(salvo);
  var planilha = abrirPlanilha_(b.idPlanilha);
  var o = {};
  var lp = linhaDoCodigo_(planilha, b.abaProdutos, b.prodCodigo, cod);
  if (lp) {
    o.ciss = String(lp.pega(b.prodDescricao) || '').trim();
    o.ean = String(lp.pega(b.prodEan) || '').trim();
    o.precoDe = paraNumero_(lp.pega(b.prodPreco));
    o.custoNota = paraNumero_(lp.pega(b.prodCusto));
    o.custoFinal = o.custoNota;
  }
  var ld = linhaDoCodigo_(planilha, b.abaDescricoes, b.descCodigo, cod);
  if (ld) o.encarte = String(ld.pega(b.descNomePlaca) || '').trim();
  if (!lp && !ld) return null;
  try { cache.put(chave, JSON.stringify(o), 1800); } catch (erro) {}
  return o;
}

// acha a linha de um código numa aba (busca exata na coluna do código, sem ler a aba inteira)
function linhaDoCodigo_(planilha, nomeAba, colCodigo, cod) {
  var aba = planilha.getSheetByName(nomeAba);
  if (!aba) throw new Error("Aba '" + nomeAba + "' não encontrada na base do Gerador de Placas.");
  var ncol = aba.getLastColumn(), ultima = aba.getLastRow();
  if (ultima < 2) return null;
  var norm = function (x) { return semAcento_(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var cab = aba.getRange(1, 1, 1, ncol).getDisplayValues()[0].map(norm);
  var cc = cab.indexOf(norm(colCodigo));
  if (cc === -1) throw new Error("Coluna '" + colCodigo + "' não encontrada na aba " + nomeAba + ".");
  var achado = aba.getRange(2, cc + 1, ultima - 1, 1).createTextFinder(cod).matchEntireCell(true).findNext();
  if (!achado) return null;
  var valores = aba.getRange(achado.getRow(), 1, 1, ncol).getValues()[0];
  return { pega: function (nome) { var i = cab.indexOf(norm(nome)); return i === -1 ? '' : valores[i]; } };
}

// Rode no editor para testar a ligação com a base do Gerador de Placas (troque o código se quiser).
function conferirBaseProdutos() {
  CacheService.getScriptCache().remove('base_prod2_25109');
  Logger.log(JSON.stringify(produtoDaBase_('25109')));
}

// Procurar o código pela descrição, na aba PRODUTOS da base do Gerador de Placas.
// Todas as palavras digitadas precisam aparecer na descrição (sem diferenciar acento nem maiúscula).
function buscarProdutosPorDescricao(token, termo) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  var palavras = semAcento_(termo).toUpperCase().split(/\s+/).filter(function (p) { return p; });
  if (palavras.join('').length < 3) return { sucesso: false, mensagem: "Digite pelo menos 3 letras." };
  var b = BASE_PRODUTOS, aba;
  try { aba = abrirPlanilha_(b.idPlanilha).getSheetByName(b.abaProdutos); } catch (erro) { return { sucesso: false, mensagem: "Não consegui abrir a base de produtos: " + erro.message }; }
  if (!aba) return { sucesso: false, mensagem: "Aba '" + b.abaProdutos + "' não encontrada na base de produtos." };
  var v = aba.getDataRange().getValues();
  var norm = function (x) { return semAcento_(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var cab = v[0].map(norm), col = function (n) { return cab.indexOf(norm(n)); };
  var cc = col(b.prodCodigo), cd = col(b.prodDescricao), ce = col(b.prodEan), cp = col(b.prodPreco), cu = col(b.prodCusto);
  if (cc === -1 || cd === -1) return { sucesso: false, mensagem: "Colunas de código/descrição não encontradas na base de produtos." };
  var LIMITE = 60, achados = [];
  for (var r = 1; r < v.length; r++) {
    var desc = (v[r][cd] || '').toString();
    if (!desc || v[r][cc] === '') continue;
    var texto = semAcento_(desc).toUpperCase();
    if (!palavras.every(function (p) { return texto.indexOf(p) !== -1; })) continue;
    achados.push({ cod: String(v[r][cc]).trim(), ciss: desc.trim(), ean: ce === -1 ? '' : eanLimpo_(v[r][ce]),
      preco: cp === -1 ? '' : paraNumero_(v[r][cp]), custo: cu === -1 ? '' : paraNumero_(v[r][cu]),
      ordem: texto.indexOf(palavras[0]) === 0 ? 0 : 1 });
    if (achados.length > 400) break;
  }
  // primeiro os que começam com a 1ª palavra; depois em ordem alfabética
  achados.sort(function (x, y) { return x.ordem - y.ordem || x.ciss.localeCompare(y.ciss); });
  return { sucesso: true, limitado: achados.length > LIMITE, produtos: achados.slice(0, LIMITE).map(function (x) { delete x.ordem; return x; }) };
}

// FAMÍLIA DO PRODUTO: a partir de um código, acha os outros da mesma família, em três fontes:
//   FAMILIA  = coluna FAMÍLIA (ou mesmo NOME NA PLACA) da aba DESCRIÇÕES do Gerador de Placas
//   PROMO    = itens que saíram no mesmo anúncio (mesma descrição de encarte) na última promoção do produto
//   PARECIDO = produtos da base com as mesmas 2 primeiras palavras, o mesmo tamanho e o mesmo preço (só sugestão)
function buscarFamilia(token, cod) {
  var l = loginDoPasse_(token);
  if (!l) return { sessaoExpirada: true };
  if (!perfilDe_(l)) return { sucesso: false, mensagem: MSG_SEM_ACESSO };
  cod = (cod || '').toString().trim();
  if (!/^\d+$/.test(cod)) return { sucesso: false, mensagem: "Código inválido." };
  var b = BASE_PRODUTOS, norm = function (x) { return semAcento_(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var achados = {}, ordem = [];
  var junta = function (c, origem) { c = String(c).trim(); if (!c || c === cod || achados[c]) return; achados[c] = { cod: c, origem: origem }; ordem.push(c); };
  // 0) família do sistema: mesma cadeia de preço no relatório 482
  try { var f482 = familia482_(cod); if (f482) f482.membros.forEach(function (m) { junta(m.cod, 'CADEIA'); }); } catch (erro) {}
  var planilha;
  try { planilha = abrirPlanilha_(b.idPlanilha); } catch (erro) { return { sucesso: false, mensagem: "Não consegui abrir a base de produtos: " + erro.message }; }

  // 1) aba DESCRIÇÕES: mesma FAMÍLIA; se a família estiver vazia, mesmo NOME NA PLACA
  try {
    var ad = planilha.getSheetByName(b.abaDescricoes);
    if (ad && ad.getLastRow() > 1) {
      var vd = ad.getDataRange().getValues(), cabD = vd[0].map(norm);
      var dc = cabD.indexOf(norm(b.descCodigo)), df = cabD.indexOf('FAMILIA'), dn = cabD.indexOf(norm(b.descNomePlaca));
      var chave = function (linha) { var f = df === -1 ? '' : norm(linha[df]); if (f) return 'F:' + f; var n = dn === -1 ? '' : norm(linha[dn]); return n ? 'N:' + n : ''; };
      var minha = '';
      for (var i = 1; i < vd.length; i++) if (String(vd[i][dc]).trim() === cod) { minha = chave(vd[i]); break; }
      if (minha) for (var j = 1; j < vd.length; j++) if (chave(vd[j]) === minha) junta(vd[j][dc], 'FAMILIA');
    }
  } catch (erro) {}

  // 2) última promoção em que o código saiu: quem dividiu o mesmo anúncio
  try {
    var acoes = {}; lerAcoes_().forEach(function (a) { acoes[a.id] = a; });
    var t = lerAba_(ABA_ITENS), C = function (k) { return t.col[CAMPOS_ITEM[k]]; };
    var melhor = null;
    for (var r = 1; r < t.valores.length; r++) {
      if (String(t.valores[r][C('cod')]).trim() !== cod) continue;
      var a = acoes[(t.valores[r][C('acao')] || '').toString()], enc = norm(t.valores[r][C('encarte')]);
      if (!a || !enc) continue;
      if (!melhor || (a.inicio || '') > melhor.inicio) melhor = { acao: a.id, inicio: a.inicio || '', enc: enc };
    }
    if (melhor) for (var r2 = 1; r2 < t.valores.length; r2++) {
      if ((t.valores[r2][C('acao')] || '').toString() === melhor.acao && norm(t.valores[r2][C('encarte')]) === melhor.enc && t.valores[r2][C('cod')] !== '') junta(t.valores[r2][C('cod')], 'PROMO');
    }
  } catch (erro) {}

  // 3) base de produtos: dados de cada código achado + sugestões parecidas
  var ap = planilha.getSheetByName(b.abaProdutos);
  if (!ap) return { sucesso: false, mensagem: "Aba '" + b.abaProdutos + "' não encontrada na base de produtos." };
  var v = ap.getDataRange().getValues(), cab = v[0].map(norm), col = function (n) { return cab.indexOf(norm(n)); };
  var cc = col(b.prodCodigo), cd = col(b.prodDescricao), cp = col(b.prodPreco), cu = col(b.prodCusto);
  var tamanho = function (d) { var m = semAcento_(d).toUpperCase().match(/(\d+(?:[.,]\d+)?)\s?(ML|LT|L|KG|GR|G|UN|M)\b/); return m ? m[1].replace(',', '.') + m[2].replace('GR', 'G').replace('LT', 'L') : ''; };
  var inicio = function (d) { return semAcento_(d).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(function (x) { return x; }).slice(0, 2).join(' '); };
  var dados = {}, base = null;
  for (var k = 1; k < v.length; k++) {
    var c = String(v[k][cc]).trim(); if (!c) continue;
    var o = { ciss: (v[k][cd] || '').toString().trim(), preco: cp === -1 ? '' : paraNumero_(v[k][cp]), custo: cu === -1 ? '' : paraNumero_(v[k][cu]) };
    if (c === cod) base = o;
    if (achados[c]) dados[c] = o;
  }
  if (base && base.ciss) {
    var ini = inicio(base.ciss), tam = tamanho(base.ciss);
    if (ini && tam && base.preco !== '') for (var q = 1; q < v.length && ordem.length < 80; q++) {
      var c2 = String(v[q][cc]).trim(), d2 = (v[q][cd] || '').toString();
      if (!c2 || c2 === cod || achados[c2]) continue;
      if (inicio(d2) === ini && tamanho(d2) === tam && paraNumero_(v[q][cp]) === base.preco) {
        junta(c2, 'PARECIDO'); dados[c2] = { ciss: d2.trim(), preco: base.preco, custo: cu === -1 ? '' : paraNumero_(v[q][cu]) };
      }
    }
  }
  var peso = { CADEIA: 0, FAMILIA: 1, PROMO: 2, PARECIDO: 3 };
  var produtos = ordem.map(function (c) { var d = dados[c] || {}; return { cod: c, origem: achados[c].origem, ciss: d.ciss || '(não está na base de produtos)', preco: d.preco === undefined ? '' : d.preco, custo: d.custo === undefined ? '' : d.custo }; });
  produtos.sort(function (x, y) { return peso[x.origem] - peso[y.origem] || x.ciss.localeCompare(y.ciss); });
  return { sucesso: true, produtos: produtos.slice(0, 80) };
}

// =====================================================================
// DASHBOARD (gerente e ADM): números de todo o histórico, com filtros
// f = { de: 'yyyy-MM-dd', ate: 'yyyy-MM-dd', tipo: '', bandeira: '' } (filtra pela data de início da ação)
// =====================================================================
function getDashboard(token, f) {
  var ed = editorDoPasse_(token, 'dashboard');
  if (ed.erro) return { sucesso: false, mensagem: ed.erro };
  f = f || {};
  var acoes = {};
  lerAcoes_().forEach(function (a) {
    if (a.status === 'CANCELADA') return;
    if (f.de && a.inicio < f.de) return;
    if (f.ate && a.inicio > f.ate) return;
    if (f.tipo && a.tipo !== f.tipo) return;
    if (f.bandeira && (a.bandeira || '').indexOf(f.bandeira) === -1) return;
    acoes[a.id] = a;
  });
  var t = lerAba_(ABA_ITENS);
  var produtos = {}, compradores = {}, negociacoes = {}, fornecedores = {}, meses = {}, tipos = {};
  var negativos = [], totalItens = 0, somaMargem = 0, nMargem = 0, codigos = {};
  var C = function (k) { return t.col[CAMPOS_ITEM[k]]; };
  var preco = function (v) { var c = v[C('precoClube')], m = v[C('precoMP')]; return typeof c === 'number' ? c : (typeof m === 'number' ? m : null); };
  for (var r = 1; r < t.valores.length; r++) {
    var v = t.valores[r];
    var a = acoes[(v[C('acao')] || '').toString()];
    if (!a || (v[C('status')] || '') === 'CANCELADO') continue;
    totalItens++;
    var cod = v[C('cod')] === '' ? '' : String(v[C('cod')]);
    var p = preco(v), cf = typeof v[C('custoFinal')] === 'number' ? v[C('custoFinal')] : null;
    var m = (p && cf !== null) ? 1 - cf / p : null;
    if (m !== null && isFinite(m)) { somaMargem += m; nMargem++; } else m = null;
    var comp = (v[C('comprador')] || 'SEM COMPRADOR').toString().trim().toUpperCase() || 'SEM COMPRADOR';
    var neg = (v[C('tipoNeg')] || 'NÃO INFORMADO').toString().trim() || 'NÃO INFORMADO';
    var forn = (v[C('fornecedor')] || '').toString().trim().toUpperCase();
    var mes = (a.inicio || '').substring(0, 7);
    var desc = (v[C('encarte')] || v[C('ciss')] || '').toString();

    if (cod) {
      codigos[cod] = true;
      var pr = produtos[cod] || (produtos[cod] = { cod: cod, desc: '', ciss: '', vezes: 0, acoes: {}, precos: [], custos: [], margens: [], ultimaData: '', ultimoPreco: null, comprador: '', fornecedor: '' });
      pr.vezes++; pr.acoes[a.id] = true;
      if (p !== null) pr.precos.push(p);
      if (cf !== null) pr.custos.push(cf);
      if (m !== null) pr.margens.push(m);
      if (a.inicio >= pr.ultimaData) { pr.ultimaData = a.inicio; pr.ultimoPreco = p; pr.desc = desc; pr.ciss = (v[C('ciss')] || '').toString(); pr.comprador = comp; pr.fornecedor = forn; }
    }
    var co = compradores[comp] || (compradores[comp] = { nome: comp, itens: 0, acoes: {}, somaM: 0, nM: 0, negativos: 0, codigos: {} });
    co.itens++; co.acoes[a.id] = true; if (cod) co.codigos[cod] = true;
    if (m !== null) { co.somaM += m; co.nM++; if (m < 0) co.negativos++; }
    var ng = negociacoes[neg] || (negociacoes[neg] = { nome: neg, itens: 0, somaM: 0, nM: 0 });
    ng.itens++; if (m !== null) { ng.somaM += m; ng.nM++; }
    if (forn) { var fo = fornecedores[forn] || (fornecedores[forn] = { nome: forn, itens: 0, somaM: 0, nM: 0, codigos: {} }); fo.itens++; if (cod) fo.codigos[cod] = true; if (m !== null) { fo.somaM += m; fo.nM++; } }
    var me = meses[mes] || (meses[mes] = { mes: mes, itens: 0, acoes: {}, somaM: 0, nM: 0 });
    me.itens++; me.acoes[a.id] = true; if (m !== null) { me.somaM += m; me.nM++; }
    var tp = tipos[a.tipo] || (tipos[a.tipo] = { nome: a.tipo, itens: 0, acoes: {} });
    tp.itens++; tp.acoes[a.id] = true;
    if (m !== null && m < 0) negativos.push({ cod: cod, desc: desc, acao: a.id, acaoNome: (a.numero ? a.numero + 'º ' : '') + a.nome, inicio: a.inicio, custo: cf, preco: p, margem: m, comprador: comp, fornecedor: forn, negociacao: neg });
  }
  var media = function (l) { return l.length ? l.reduce(function (s, x) { return s + x; }, 0) / l.length : null; };
  var listaProd = Object.keys(produtos).map(function (k) {
    var x = produtos[k];
    var min = x.precos.length ? Math.min.apply(null, x.precos) : null, max = x.precos.length ? Math.max.apply(null, x.precos) : null;
    return { cod: x.cod, desc: x.desc, ciss: x.ciss, vezes: Object.keys(x.acoes).length, linhas: x.vezes, precoMin: min, precoMax: max, precoMedio: media(x.precos),
      variacao: (min !== null && max) ? (max - min) / max : null, custoMin: x.custos.length ? Math.min.apply(null, x.custos) : null, custoMax: x.custos.length ? Math.max.apply(null, x.custos) : null,
      margemMedia: media(x.margens), ultimaData: x.ultimaData, ultimoPreco: x.ultimoPreco, comprador: x.comprador, fornecedor: x.fornecedor };
  });
  var fechar = function (o, extra) { return Object.keys(o).map(function (k) { var x = o[k]; var y = { nome: x.nome || x.mes, itens: x.itens, margemMedia: x.nM ? x.somaM / x.nM : null }; if (x.acoes) y.acoes = Object.keys(x.acoes).length; if (x.codigos) y.produtos = Object.keys(x.codigos).length; if (x.negativos !== undefined) y.negativos = x.negativos; if (x.mes) y.mes = x.mes; return y; }); };
  negativos.sort(function (x, y) { return (y.inicio || '').localeCompare(x.inicio || ''); });
  return {
    sucesso: true,
    filtros: f,
    resumo: { acoes: Object.keys(acoes).length, itens: totalItens, produtos: Object.keys(codigos).length, margemMedia: nMargem ? somaMargem / nMargem : null, negativos: negativos.length },
    produtos: listaProd,
    compradores: fechar(compradores).sort(function (x, y) { return y.itens - x.itens; }),
    negociacoes: fechar(negociacoes).sort(function (x, y) { return y.itens - x.itens; }),
    fornecedores: fechar(fornecedores).sort(function (x, y) { return y.itens - x.itens; }).slice(0, 40),
    meses: fechar(meses).sort(function (x, y) { return x.nome.localeCompare(y.nome); }),
    tipos: fechar(tipos).sort(function (x, y) { return y.itens - x.itens; }),
    negativos: negativos.slice(0, 200)
  };
}

// Rode no editor para conferir se o portal enxerga as duas planilhas.
function conferirPlanilhas() {
  Logger.log('Dados: ' + planilhaDados_().getName());
  Logger.log('Login: ' + planilhaLogin_().getName());
  var a = lerAba_(ABA_ACOES), p = lerAba_(ABA_ITENS);
  Logger.log('ACOES: ' + (a.valores.length - 1) + ' linhas · PROMOCOES: ' + (p.valores.length - 1) + ' linhas');
  var faltam = [];
  for (var k in CAMPOS_ITEM) if (p.col[CAMPOS_ITEM[k]] === undefined) faltam.push(CAMPOS_ITEM[k]);
  for (var j in CAMPOS_ACAO) if (a.col[CAMPOS_ACAO[j]] === undefined) faltam.push(CAMPOS_ACAO[j]);
  Logger.log(faltam.length ? 'ATENCAO: Colunas não encontradas: ' + faltam.join(', ') : 'OK: Todas as colunas encontradas.');
  Logger.log('Colunas calculadas em PROMOCOES: ' + colunasCalculadas_(p).length);
  Logger.log('SSO_CHAVE: ' + (ssoConfigurado_() ? 'configurada' : 'ATENCAO: NÃO configurada'));
}
