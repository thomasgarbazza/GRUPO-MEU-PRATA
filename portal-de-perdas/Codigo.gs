// =====================================================================
// PORTAL DE PERDAS - GRUPO MEU PRATA
// Arquivos do projeto: Codigo.gs + Importacao.gs + Index.html
// =====================================================================
var ID_PLANILHA = 'COLE_AQUI_O_ID_DA_PLANILHA_BASE_PERDAS'; // BASE PERDAS
var NOME_ABA = 'PERDAS';

// Planilha central de login (abas LOGIN e USUARIOS EXTERNOS). Este painel só LÊ essas duas abas.
var ID_PLANILHA_LOGIN = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL_DE_LOGIN';

// ID DESTE PAINEL, para reconhecer os usuários externos: é o trecho do link publicado entre /s/ e /exec,
// do jeito que o link está cadastrado no Portal de Links. Ex.: link .../macros/s/AKfycbx123/exec -> 'AKfycbx123'.
// Enquanto estiver vazio, o painel usa o endereço que o Google informa (ScriptApp.getService().getUrl()).
var ID_IMPLANTACAO = '';

var CABECALHOS = [
  'EMPRESA', 'DATA_MOVIMENTO', 'CODIGO_SUBPRODUTO', 'DESCRICAO_PRODUTO', 'SECAO', 'DIVISAO',
  'GRUPO', 'SUBGRUPO', 'QUANTIDADE', 'VLUNITARIO', 'VLTOTAL', 'USUARIO'
];

var SSO_VALIDADE_HORAS = 8; // tempo que o "passe" entre portais continua válido

// Quem tem nível igual ou menor que este (coluna E da aba LOGIN) pode editar os parâmetros do painel.
var NIVEL_DIRETORIA = 1;

// Valores usados até a diretoria salvar outros na tela de Parâmetros.
var PARAMETROS_PADRAO = { inicio: '2026-10-01', qtd: 1000, unit: 1000, total: 5000 };

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio de outro portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  // ?embutido=1: modo "aberto pelo portal" (sem barra de cima e rodapé, fica o "Atualizar dados").
  // ?painel=1: modo painel, numa caixa da tela inicial do Portal de Links (barra e rodapé invisíveis, sem menu).
  var parametro = (e && e.parameter) || {};
  template.modoJson = JSON.stringify({ embutido: parametro.embutido === '1', painel: parametro.painel === '1' });

  var pagina = template.evaluate()
      .setTitle('Painel de Perdas - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon)
// =====================================================================
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba o portal por causa do ícone.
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

// Rode no editor para ver qual endereço de ícone o Google aceitou.
function conferirIcone() {
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN ÚNICO ENTRE PORTAIS (SSO)
// Todos os portais precisam ter a MESMA chave em:
// Configurações do projeto (engrenagem) → Propriedades do script → SSO_CHAVE
// Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

var planilhaLoginAberta_ = null; // abre uma vez só em cada execução

function planilhaLogin_() {
  if (!planilhaLoginAberta_) planilhaLoginAberta_ = SpreadsheetApp.openById(ID_PLANILHA_LOGIN);
  return planilhaLoginAberta_;
}

// Gera o Hash SHA-256 em formato Hexadecimal (minúsculo)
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

function pareceHash_(valor) {
  return /^[0-9a-f]{64}$/i.test(valor);
}

// Célula com HASH: compara o hash da senha digitada (digitar o próprio hash NÃO entra).
// Célula ainda em texto puro (senha antiga): compara o texto.
function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return gerarHashSHA256_(digitada) === salva.toLowerCase();
  return salva === digitada;
}

// Gera um passe assinado: <dados em base64>.<assinatura>
function gerarTokenSSO_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  var assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, getChaveSSO_()));
  return dadosB64 + '.' + assinatura;
}

// Confere a assinatura e a validade; devolve o nome do usuário ou null
function validarTokenSSO_(token) {
  try {
    var partes = token.toString().split('.');
    if (partes.length !== 2) return null;

    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;

    // ATENÇÃO: aqui é base64DecodeWebSafe (DEcodificar). Com "Encode" o passe nunca é lido e o login único para de funcionar.
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// =====================================================================
// MANTER CONECTADO (pede a senha 1 vez por dia)
// =====================================================================
function assinarDia_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSSO_() + '|manter-conectado'));
}

function marcaDaSenha_(senha) {
  return assinarDia_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim()).substring(0, 16);
}

function gerarTokenDia_(linha) {
  // validade: até 23:59:59 de hoje, no fuso horário do script
  var agora = new Date();
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), 'HH:mm:ss').split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

// Chamada pelo navegador ao abrir o portal com "Manter conectado"
function retomarSessao(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || assinarDia_(partes[0]) !== partes[1]) return { sucesso: false };

    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };

    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false }; // usuário removido ou senha trocada

    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// Entrada vinda de outro portal: o nível de acesso é lido da aba LOGIN
function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;

  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null; // usuário não cadastrado → pede login normal

  return montarSessao_(linha); // o acesso é registrado depois, pelo navegador (registrarAcesso), sem atrasar a entrada
}

// =====================================================================
// ABA LOGIN
//   Coluna A = Usuário/E-mail · Coluna B = Senha (hash SHA-256) · Coluna E = Nível de hierarquia (número)
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

function normalizarUsuario_(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Procura a pessoa primeiro na aba LOGIN; se não achar, na aba USUARIOS EXTERNOS.
// Externo só é devolvido se puder entrar neste painel (ativo e com o ID deste painel liberado) e nunca tem nível.
function buscarUsuarioLogin_(usuario) {
  var tabela = tabelaLogin_();
  var chave = normalizarUsuario_(usuario);
  var padrao = tabela.padrao[chave];
  if (padrao) return { nome: padrao.nome, senha: padrao.senha, nivel: padrao.nivel, externo: false };

  var externo = tabela.externos[chave];
  if (externo && situacaoExterno_(externo).entra) {
    return { nome: externo.nome, nomeExibicao: externo.nomeExibicao, senha: externo.senha, nivel: 999, externo: true };
  }
  return null;
}

// =====================================================================
// TABELA DE LOGIN EM MEMÓRIA RÁPIDA (cache de 5 minutos)
// As duas abas são lidas de uma vez e guardadas por até 5 minutos: o login e as conferências do passe
// não abrem a planilha central a cada clique. Desativar uma pessoa ou tirar o projeto dela passa a valer
// em até 5 minutos, inclusive para quem já está dentro (o passe é reconferido em toda chamada).
// =====================================================================
var CACHE_LOGIN_CHAVE = 'tabela_login_v1';
var CACHE_LOGIN_SEGUNDOS = 300;
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';

function tabelaLogin_() {
  var cache = CacheService.getScriptCache();
  try {
    var salvo = cache.get(CACHE_LOGIN_CHAVE);
    if (salvo) return JSON.parse(salvo);
  } catch (erro) {}

  var tabela = { padrao: {}, externos: {} };
  var planilha = planilhaLogin_();

  // aba LOGIN: A = usuário · B = senha · E = nível. Se o mesmo login estiver nas duas abas, vale este.
  var abaLogin = planilha.getSheetByName('LOGIN');
  if (abaLogin) {
    var login = abaLogin.getDataRange().getValues();
    for (var i = 1; i < login.length; i++) {
      var usuario = login[i][COL_LOGIN_USUARIO];
      if (!usuario) continue;
      var chave = normalizarUsuario_(usuario);
      if (tabela.padrao[chave]) continue; // repetido na aba: vale a primeira linha, como antes
      tabela.padrao[chave] = {
        nome: usuario.toString().trim(),
        senha: login[i][COL_LOGIN_SENHA] === null || login[i][COL_LOGIN_SENHA] === undefined ? '' : login[i][COL_LOGIN_SENHA].toString(),
        nivel: login[i][COL_LOGIN_NIVEL] instanceof Date ? 'data' : login[i][COL_LOGIN_NIVEL] // data por engano nunca vira nível
      };
    }
  }

  // aba USUARIOS EXTERNOS: A usuário · B senha (hash) · C nome · D ativo · E criado em · F criado por · G projetos liberados
  // Se a aba não existir ou não puder ser lida, os usuários padrão continuam entrando normalmente.
  try {
    var abaExt = planilha.getSheetByName(ABA_EXTERNOS);
    if (abaExt) {
      var ext = abaExt.getDataRange().getValues();
      for (var j = 1; j < ext.length; j++) {
        if (!ext[j][0]) continue;
        var chaveExt = normalizarUsuario_(ext[j][0]);
        if (tabela.externos[chaveExt]) continue;
        tabela.externos[chaveExt] = {
          nome: ext[j][0].toString().trim(),
          senha: (ext[j][1] || '').toString().trim(),
          nomeExibicao: (ext[j][2] || '').toString().trim(),
          ativo: (ext[j][3] || '').toString().trim(),
          projetos: (ext[j][6] || '').toString().trim()
        };
      }
    }
  } catch (erro) {
    Logger.log('Aba ' + ABA_EXTERNOS + ' não lida: ' + erro.message);
  }

  try { cache.put(CACHE_LOGIN_CHAVE, JSON.stringify(tabela), CACHE_LOGIN_SEGUNDOS); } catch (erro) {} // grande demais: só não guarda
  return tabela;
}

// Chamar se algum dia este projeto gravar na planilha central de login.
function limparCacheLogin_() {
  CacheService.getScriptCache().remove(CACHE_LOGIN_CHAVE);
}

// ID deste painel: a constante ID_IMPLANTACAO; sem ela, o trecho entre /s/ e /exec do endereço publicado.
function idDestePainel_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO.trim();
  try {
    var m = (ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/);
    return m ? m[1] : '';
  } catch (erro) {
    return '';
  }
}

// O externo entra se ATIVO = SIM, se a senha é um hash e se a coluna G tem o ID deste painel.
function situacaoExterno_(externo) {
  var id = idDestePainel_();
  var ativo = externo.ativo.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() === 'SIM';
  var projetos = externo.projetos ? externo.projetos.split(/\s+/) : [];
  if (!ativo) return { entra: false, motivo: 'ATIVO não é SIM (está "' + externo.ativo + '")' };
  if (!pareceHash_(externo.senha)) return { entra: false, motivo: 'a senha na coluna B não é um hash SHA-256' };
  if (!id) return { entra: false, motivo: 'o ID deste painel não está definido (preencha ID_IMPLANTACAO)' };
  if (projetos.indexOf(id) === -1) return { entra: false, motivo: 'o ID deste painel não está na coluna G' };
  return { entra: true, motivo: 'ativo e com este painel liberado' };
}

// Só número puro vale como nível; vazio, texto ou data -> 999.
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

function montarSessao_(linha) {
  var token = '', tokenErro = '';
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }

  var tokenDia = '';
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}

  return {
    sucesso: true,
    usuario: linha.nome,
    nomeExibicao: linha.nomeExibicao || '', // nome da coluna C dos externos, para o "Olá"
    externo: !!linha.externo,
    nivelAcesso: lerNivel_(linha.nivel),
    podeEditar: podeEditar_(linha),
    parametros: lerParametros_(),
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro
  };
}

// Diretoria = nível até NIVEL_DIRETORIA na aba LOGIN. Externo nunca é diretoria, mesmo com algo escrito na planilha.
function podeEditar_(linha) {
  return !!linha && !linha.externo && lerNivel_(linha.nivel) <= NIVEL_DIRETORIA;
}

function realizarLogin(usuario, senha) {
  if (!planilhaLogin_().getSheetByName('LOGIN')) {
    return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada. Confira ID_PLANILHA_LOGIN no Codigo.gs." };
  }

  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado no sistema.' };
  if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };

  return montarSessao_(linha); // o acesso é registrado depois, pelo navegador (registrarAcesso), sem atrasar a entrada
}

function registrarHistorico_(usuario) {
  try {
    var planilha = planilhaLogin_();
    var abaHist = planilha.getSheetByName('HISTORICO DE ACESSO');
    if (!abaHist) {
      abaHist = planilha.insertSheet('HISTORICO DE ACESSO');
      abaHist.appendRow(['USUÁRIO', 'DATA', 'HORA', 'PORTAL']);
    }
    var agora = new Date();
    abaHist.appendRow([
      usuario,
      Utilities.formatDate(agora, Session.getScriptTimeZone(), 'dd/MM/yyyy'),
      Utilities.formatDate(agora, Session.getScriptTimeZone(), 'HH:mm:ss'),
      'PERDAS'
    ]);
  } catch (erro) {
    // Falha silenciosa para não quebrar o login
  }
}

// A troca de senha saiu deste painel (decisão de 26/11/2026): a aba LOGIN só é lida aqui.
// Quem precisa trocar a senha faz isso pelo Portal de Links.

function agoraTexto_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
}

// =====================================================================
// FOTO DO USUÁRIO LOGADO (mesma pasta de fotos do organograma)
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS';

function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function lerFotos_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('fotos_organograma');
  if (salvo) return JSON.parse(salvo);

  var fotos = [];
  var arquivos = DriveApp.getFolderById(PASTA_FOTOS_ORGANOGRAMA).getFiles();
  while (arquivos.hasNext()) {
    var arq = arquivos.next();
    if (arq.getMimeType().indexOf('image/') !== 0) continue;
    fotos.push({ chave: normalizarNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId() });
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 600);
  return fotos;
}

// 1º nome igual e demais partes do arquivo = início dos sobrenomes; senão só o 1º nome, se for único na pasta.
function fotoDoUsuario_(nomeUsuario) {
  try {
    var fotos = lerFotos_();
    var pessoa = normalizarNomeFoto_(nomeUsuario).split(' ');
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

// =====================================================================
// DADOS DE PERDAS
// A base tem dezenas de milhares de linhas. Ela é lida uma vez, compactada e guardada no cache;
// o navegador recebe tudo de uma vez e os filtros passam a responder na hora.
// =====================================================================
var CACHE_PEDACO = 90000;   // limite do cache do Google: 100 KB por chave
var CACHE_SEGUNDOS = 21600; // 6 horas (máximo permitido)

var ALIASES = {
  EMPRESA: ['EMPRESA', 'IDEMPRESA', 'NOME_EMPRESA', 'LOJA'],
  DATA_MOVIMENTO: ['DATA_MOVIMENTO', 'DATAMOVIMENTO', 'DATA', 'DTMOVIMENTO'],
  CODIGO_SUBPRODUTO: ['CODIGO_SUBPRODUTO', 'CODIGOSUBPRODUTO', 'CODIGO_PRODUTO', 'CODIGOPRODUTO', 'IDPRODUTO', 'IDSUBPRODUTO'],
  DESCRICAO_PRODUTO: ['DESCRICAO_PRODUTO', 'DESCRICAOPRODUTO', 'DESCRICAO', 'PRODUTO', 'NOME_PRODUTO'],
  SECAO: ['SECAO', 'IDSECAO', 'NOME_SECAO'],
  DIVISAO: ['DIVISAO', 'NOME_DIVISAO', 'DIVISAO_PRODUTO'],
  GRUPO: ['GRUPO', 'NOME_GRUPO'],
  SUBGRUPO: ['SUBGRUPO', 'SUB_GRUPO', 'NOME_SUBGRUPO'],
  QUANTIDADE: ['QUANTIDADE', 'QTD', 'QTDE'],
  VLUNITARIO: ['VLUNITARIO', 'VL_UNITARIO', 'VALOR_UNITARIO', 'VALUNITARIO'],
  VLTOTAL: ['VLTOTAL', 'VL_TOTAL', 'VALOR_TOTAL', 'VALTOTAL', 'VALOR_PERDA'],
  USUARIO: ['USUARIO', 'NOME_USUARIO', 'OPERADOR']
};

function normalizarCabecalho_(valor) {
  return String(valor == null ? '' : valor)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().trim()
    .replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

// Localiza a linha dos cabeçalhos; devolve { linha, mapa } ou null.
function localizarCabecalho_(valores) {
  var limite = Math.min(valores.length, 50);
  for (var i = 0; i < limite; i++) {
    var indices = {};
    valores[i].forEach(function (valor, c) {
      var nome = normalizarCabecalho_(valor);
      if (nome && indices[nome] === undefined) indices[nome] = c;
    });
    var mapa = {};
    CABECALHOS.forEach(function (campo) {
      for (var a = 0; a < ALIASES[campo].length; a++) {
        if (indices[ALIASES[campo][a]] !== undefined) { mapa[campo] = indices[ALIASES[campo][a]]; break; }
      }
    });
    if (CABECALHOS.every(function (campo) { return mapa[campo] !== undefined; })) return { linha: i, mapa: mapa };
  }
  return null;
}

// Número da planilha: número de verdade fica como está; texto "1.234,56" é lido no formato brasileiro.
function numeroPlanilha_(valor) {
  if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
  var texto = String(valor == null ? '' : valor).replace(/[R$\s]/g, '');
  if (!texto) return 0;
  if (texto.indexOf(',') !== -1) texto = texto.replace(/\./g, '').replace(',', '.');
  var n = Number(texto);
  return isFinite(n) ? n : 0;
}

// Data da planilha -> "aaaa-mm-dd" (vazio se não for uma data válida)
function dataISO_(valor, fuso) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return Utilities.formatDate(valor, fuso, 'yyyy-MM-dd');
  var texto = String(valor == null ? '' : valor).trim();
  var m = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

// Tudo o que não é Açougue, Padaria ou FLV conta como Mercearia.
function identificarDivisao_(valor) {
  var d = normalizarCabecalho_(valor);
  if (d === 'FLV' || d.indexOf('FRUTAS') !== -1 || d.indexOf('LEGUMES') !== -1 || d.indexOf('VERDURAS') !== -1) return 'FLV';
  if (d.indexOf('ACOUGUE') !== -1 || d.indexOf('ACOGUE') !== -1) return 'ACOUGUE';
  if (d.indexOf('PADARIA') !== -1 || d.indexOf('PANIFICACAO') !== -1) return 'PADARIA';
  return 'MERCEARIA';
}

// Cada planilha é aberta uma vez só em cada chamada (abrir planilha é uma das operações mais lentas).
var planilhaPerdasAberta_ = null, planilhaVendasAberta_ = null;

function planilhaPerdas_() {
  if (!planilhaPerdasAberta_) planilhaPerdasAberta_ = SpreadsheetApp.openById(ID_PLANILHA);
  return planilhaPerdasAberta_;
}

function planilhaVendas_() {
  if (!planilhaVendasAberta_) planilhaVendasAberta_ = SpreadsheetApp.openById(ID_PLANILHA_VENDAS);
  return planilhaVendasAberta_;
}

function abaPerdas_() {
  var planilha = planilhaPerdas_();
  var aba = planilha.getSheetByName(NOME_ABA);
  if (!aba) throw new Error('A aba "' + NOME_ABA + '" não foi encontrada na planilha "' + planilha.getName() + '".');
  return aba;
}

// A versão da base é guardada por 1 minuto, para a conferência automática de quem está com o painel aberto
// não abrir a planilha a cada vez. Importação e o botão Atualizar limpam na hora (limparVersoes_).
var VERSAO_SEGUNDOS = 60;

function versaoGuardada_(chave, calcular) {
  var cache = CacheService.getScriptCache();
  try {
    var salva = cache.get(chave);
    if (salva) return salva;
  } catch (erro) {}
  var versao = calcular();
  try { cache.put(chave, versao, VERSAO_SEGUNDOS); } catch (erro) {}
  return versao;
}

function limparVersoes_() {
  try { CacheService.getScriptCache().removeAll(['versao_perdas', 'versao_vendas']); } catch (erro) {}
}

// Muda quando chega linha nova ou quando a importação avisa que gravou.
function versaoAtual_() {
  return versaoGuardada_('versao_perdas', function () {
    var marca = PropertiesService.getScriptProperties().getProperty('PERDAS_MARCA') || '0';
    return 'v2-' + abaPerdas_().getLastRow() + '-' + marca; // "v2": muda quando o formato da base muda, para não usar cache antigo
  });
}

// Com o portal aberto a qualquer pessoa, o navegador consegue chamar funções sem "_" no fim.
// As funções de manutenção que mexem em abas ou gatilhos só rodam para o dono, pelo editor.
function somenteDono_() {
  var dono = Session.getEffectiveUser().getEmail();
  if (!dono || Session.getActiveUser().getEmail() !== dono) {
    throw new Error('Esta função só pode ser executada pelo dono do projeto, no editor.');
  }
}

// Toda chamada do navegador passa por aqui: confere a assinatura do passe E se a pessoa ainda pode entrar
// (continua na LOGIN, ou continua externo ativo com este painel liberado). Usa a tabela de login em cache (5 min).
// A mensagem começa com "SESSAO_ENCERRADA" para o navegador voltar à tela de entrada.
function exigirSessao_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) throw new Error('SESSAO_ENCERRADA: Sua sessão expirou. Entre de novo.');
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) throw new Error('SESSAO_ENCERRADA: Seu acesso a este painel não está mais liberado.');
  return linha.nome;
}

// Igual ao exigirSessao_, mas devolve a linha inteira (nível, externo, nome).
function exigirLinha_(token) {
  return buscarUsuarioLogin_(exigirSessao_(token));
}

function montarPacote_(versao) {
  var aba = abaPerdas_();
  var fuso = planilhaPerdas_().getSpreadsheetTimeZone();
  // getValues (e não getDisplayValues): traz o número inteiro, sem o arredondamento que aparece na tela
  var valores = aba.getDataRange().getValues();
  var cab = localizarCabecalho_(valores);
  if (!cab) {
    throw new Error('Não foi possível identificar os cabeçalhos da aba ' + NOME_ABA + '. Colunas necessárias: ' + CABECALHOS.join(', ') + '.');
  }
  var m = cab.mapa;

  function dicionario() {
    var lista = [], indice = {};
    return { lista: lista, id: function (v) {
      if (indice[v] === undefined) { indice[v] = lista.length; lista.push(v); }
      return indice[v];
    } };
  }
  var lojas = dicionario(), datas = dicionario(), usuarios = dicionario(), produtos = [], indiceProduto = {};
  var linhas = [], semData = 0;

  for (var i = cab.linha + 1; i < valores.length; i++) {
    var v = valores[i];
    var empresa = String(v[m.EMPRESA]).trim();
    if (!/^\d+$/.test(empresa)) continue; // linhas vazias, títulos de loja e cabeçalhos repetidos

    var iso = dataISO_(v[m.DATA_MOVIMENTO], fuso);
    if (!iso) semData++;

    var chaveProduto = [v[m.CODIGO_SUBPRODUTO], v[m.DESCRICAO_PRODUTO], v[m.SECAO], v[m.DIVISAO], v[m.GRUPO], v[m.SUBGRUPO]].join('|');
    var idProduto = indiceProduto[chaveProduto];
    if (idProduto === undefined) {
      idProduto = indiceProduto[chaveProduto] = produtos.length;
      produtos.push([
        String(v[m.CODIGO_SUBPRODUTO]).trim(), String(v[m.DESCRICAO_PRODUTO]).trim(), String(v[m.SECAO]).trim(),
        String(v[m.DIVISAO]).trim(), String(v[m.GRUPO]).trim(), String(v[m.SUBGRUPO]).trim(), identificarDivisao_(v[m.DIVISAO])
      ]);
    }

    linhas.push([
      lojas.id(empresa), datas.id(iso), idProduto, usuarios.id(String(v[m.USUARIO]).trim()),
      Math.round(numeroPlanilha_(v[m.QUANTIDADE]) * 10000) / 10000,
      Math.round(numeroPlanilha_(v[m.VLUNITARIO]) * 10000) / 10000,
      Math.round(numeroPlanilha_(v[m.VLTOTAL]) * 10000) / 10000
    ]);
  }

  return JSON.stringify({
    versao: versao,
    lojas: lojas.lista, datas: datas.lista, usuarios: usuarios.lista,
    produtos: produtos, linhas: linhas, semData: semData
  });
}

function compactar_(json) {
  return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json, 'text/plain', 'p')).getBytes());
}

function descompactar_(compactado) {
  return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(compactado), 'application/x-gzip', 'p.gz')).getDataAsString('UTF-8');
}

function guardarNoCache_(versao, compactado) {
  try {
    var pedacos = {}, total = Math.ceil(compactado.length / CACHE_PEDACO);
    for (var i = 0; i < total; i++) pedacos['perdas_' + versao + '_' + i] = compactado.substr(i * CACHE_PEDACO, CACHE_PEDACO);
    pedacos['perdas_' + versao + '_n'] = String(total);
    CacheService.getScriptCache().putAll(pedacos, CACHE_SEGUNDOS);
  } catch (erro) {
    Logger.log('Cache não gravado: ' + erro.message); // o portal só fica mais lento
  }
}

function lerDoCache_(versao) {
  try {
    var cache = CacheService.getScriptCache();
    var total = Number(cache.get('perdas_' + versao + '_n'));
    if (!total) return null;
    var chaves = [];
    for (var i = 0; i < total; i++) chaves.push('perdas_' + versao + '_' + i);
    var pedacos = cache.getAll(chaves), texto = '';
    for (var c = 0; c < chaves.length; c++) {
      if (!pedacos[chaves[c]]) return null;
      texto += pedacos[chaves[c]];
    }
    return texto;
  } catch (erro) {
    return null;
  }
}

// Chamada pelo navegador. forcar = true relê a planilha (botão ↻ Atualizar) e avisa os outros usuários.
// A base vai compactada e o navegador abre; semCompactar é para navegador antigo que não sabe abrir.
function obterDadosPerdas(token, forcar, semCompactar) {
  exigirSessao_(token);
  if (forcar) {
    PropertiesService.getScriptProperties().setProperty('PERDAS_MARCA', String(Date.now()));
    limparVersoes_();
  }
  var compactado = obterCompactado_('PERDAS', versaoAtual_(), forcar, montarPacote_);
  return semCompactar ? descompactar_(compactado) : compactado;
}

// =====================================================================
// CÓPIA PERMANENTE DA BASE PRONTA
// O cache do Google dura no máximo 6 horas e pode ser descartado antes. Sem ele, quem abre o painel
// esperaria a planilha inteira ser lida. Por isso a base pronta também fica num arquivo no Drive de quem
// publica o portal ("CACHE PAINEL PERDAS - ..."), que só é refeito quando a planilha muda.
// =====================================================================
function obterCompactado_(chave, versao, forcar, montar) {
  var compactado = forcar ? null : lerDoCache_(versao);
  if (!compactado && !forcar) {
    compactado = lerPersistente_(chave, versao);
    if (compactado) guardarNoCache_(versao, compactado);
  }
  if (!compactado) {
    compactado = compactar_(montar(versao));
    guardarNoCache_(versao, compactado);
    guardarPersistente_(chave, versao, compactado);
  }
  return compactado;
}

function lerPersistente_(chave, versao) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ARQ_' + chave + '_VERSAO') !== versao) return null;
  try {
    return DriveApp.getFileById(props.getProperty('ARQ_' + chave + '_ID')).getBlob().getDataAsString();
  } catch (erro) {
    return null;
  }
}

function guardarPersistente_(chave, versao, compactado) {
  try {
    var props = PropertiesService.getScriptProperties();
    var arquivo = null;
    try {
      arquivo = DriveApp.getFileById(props.getProperty('ARQ_' + chave + '_ID'));
      if (arquivo.isTrashed()) arquivo = null;
    } catch (erro) {}
    if (arquivo) {
      arquivo.setContent(compactado);
    } else {
      arquivo = DriveApp.createFile('CACHE PAINEL PERDAS - ' + chave + '.txt', compactado, MimeType.PLAIN_TEXT);
      props.setProperty('ARQ_' + chave + '_ID', arquivo.getId());
    }
    props.setProperty('ARQ_' + chave + '_VERSAO', versao); // só depois de gravar o conteúdo
  } catch (erro) {
    Logger.log('Cópia permanente não gravada: ' + erro.message); // o painel só fica mais lento
  }
}

// Chamada UMA vez pelo navegador logo depois de entrar, em paralelo com a base (não atrasa a abertura):
// grava a aba HISTORICO DE ACESSO e devolve a foto. Antes eram duas chamadas separadas.
function aoEntrar(token) {
  var linha = exigirLinha_(token);
  registrarHistorico_(linha.nome);
  return { foto: fotoDoUsuario_(linha.nomeExibicao || linha.nome) };
}

// Rode no editor para ver onde está o tempo de abertura do painel. Não altera nada.
function medirCarregamento() {
  var t = Date.now();
  var passo = function (nome) { Logger.log(nome + ': ' + ((Date.now() - t) / 1000).toFixed(1) + ' s'); t = Date.now(); };
  limparCacheLogin_();
  tabelaLogin_();
  passo('Ler as abas LOGIN e USUARIOS EXTERNOS (sem a memória rápida; é o que acontece a cada 5 min)');
  tabelaLogin_();
  passo('Ler a tabela de login da memória rápida (é o que acontece nas outras chamadas)');
  limparVersoes_();
  var versao = versaoAtual_();
  passo('Conferir a versão da base de perdas (abrindo a planilha)');
  versaoAtual_();
  passo('Conferir a versão de novo (guardada por 1 minuto)');
  var c = lerDoCache_(versao);
  passo('Ler a base do cache: ' + (c ? 'ACHOU (' + Math.round(c.length / 1024) + ' KB)' : 'NÃO ACHOU'));
  var p = lerPersistente_('PERDAS', versao);
  passo('Ler a cópia permanente: ' + (p ? 'ACHOU' : 'NÃO ACHOU'));
  if (!c && !p) {
    montarPacote_(versao);
    passo('Ler a planilha inteira (é o que o usuário espera quando nada acima achou)');
  }
  var vv = versaoVendas_();
  passo('Conferir a versão da venda');
  passo('Venda no cache: ' + (lerDoCache_(vv) ? 'ACHOU' : 'NÃO ACHOU') + ' · cópia permanente: ' + (lerPersistente_('VENDAS', vv) ? 'ACHOU' : 'NÃO ACHOU'));
  Logger.log('Gatilho do cache: ' + (ScriptApp.getProjectTriggers().some(function (g) { return g.getHandlerFunction() === 'aquecerCache'; }) ? 'criado' : 'NÃO CRIADO - rode criarGatilhoCache'));
}

// Deixa a base pronta no cache, para ninguém esperar a leitura da planilha.
function aquecerCache() {
  obterCompactado_('PERDAS', versaoAtual_(), true, montarPacote_);
  try {
    obterCompactado_('VENDAS', versaoVendas_(), true, montarVendas_);
  } catch (erro) {
    Logger.log('Venda não aquecida: ' + erro.message);
  }
}

// Rode UMA vez no editor: renova o cache a cada 4 horas (ele dura no máximo 6).
function criarGatilhoCache() {
  somenteDono_();
  var existe = ScriptApp.getProjectTriggers().some(function (g) { return g.getHandlerFunction() === 'aquecerCache'; });
  if (!existe) ScriptApp.newTrigger('aquecerCache').timeBased().everyHours(4).create();
  aquecerCache();
  Logger.log('Gatilho do cache ' + (existe ? 'já existia' : 'criado') + ' e cache pronto.');
}

// Consulta leve da atualização automática: só diz se a base mudou e renova o passe.
function verificarVersao(token) {
  var usuario = exigirSessao_(token);
  var vendasVersao = '';
  try { vendasVersao = versaoVendas_(); } catch (erro) {} // sem acesso à venda, o resto do painel continua
  return { versao: versaoAtual_(), token: gerarTokenSSO_(usuario), parametros: lerParametros_(), vendasVersao: vendasVersao };
}

// =====================================================================
// VENDAS (planilha "05. VENDAS POR DIA DA SEMANA"), para comparar com a perda na tela Lojas
//   Aba 2025 = anos até 2025 · Aba BASE DE VENDA = de 2026 em diante
//   Colunas nas duas abas: B = descrição · C = data · D = valor · I = loja · L = divisão
// =====================================================================
var ID_PLANILHA_VENDAS = 'COLE_AQUI_O_ID_DA_PLANILHA_DE_VENDAS';
var ABAS_VENDAS = [
  { nome: '2025', ateAno: 2025 },
  { nome: 'BASE DE VENDA', desdeAno: 2026 }
];

function versaoVendas_() {
  return versaoGuardada_('versao_vendas', function () {
    var planilha = planilhaVendas_();
    return 'vnd1-' + ABAS_VENDAS.map(function (a) {
      var aba = planilha.getSheetByName(a.nome);
      if (!aba) throw new Error('A aba "' + a.nome + '" não foi encontrada na planilha de vendas.');
      return aba.getLastRow();
    }).join('-');
  });
}

// Soma a venda por loja, dia e divisão. Se a mesma loja, descrição e dia aparecer de novo, vale a última linha,
// para uma linha repetida não dobrar a venda.
function montarVendas_(versao) {
  var planilha = planilhaVendas_();
  var fuso = planilha.getSpreadsheetTimeZone();
  var lojas = [], indiceLoja = {}, datas = [], indiceData = {}, divisoes = [], indiceDiv = {};
  var totais = {}, vistos = {}, lidas = 0, duplicadas = 0, foraDoAno = 0;

  function id(lista, indice, valor) {
    if (indice[valor] === undefined) { indice[valor] = lista.length; lista.push(valor); }
    return indice[valor];
  }

  ABAS_VENDAS.forEach(function (config) {
    var aba = planilha.getSheetByName(config.nome);
    if (!aba) throw new Error('A aba "' + config.nome + '" não foi encontrada na planilha de vendas.');
    var n = aba.getLastRow();
    if (n < 2) return;

    // lê só as cinco colunas usadas: muito mais rápido que a aba inteira
    var coluna = function (c) { return aba.getRange(1, c, n, 1).getValues(); };
    var descricao = coluna(2), data = coluna(3), valor = coluna(4), loja = coluna(9), divisao = coluna(12);
    if (!/DT|DATA/i.test(String(data[0][0])) || !/VAL/i.test(String(valor[0][0]))) {
      throw new Error('As colunas da aba "' + config.nome + '" mudaram: C deveria ser a data e D o valor.');
    }

    for (var i = 1; i < n; i++) {
      var codigoLoja = String(loja[i][0]).trim();
      if (!/^\d+$/.test(codigoLoja)) continue;
      var iso = dataISO_(data[i][0], fuso);
      if (!iso) continue;
      var ano = Number(iso.slice(0, 4));
      if ((config.ateAno && ano > config.ateAno) || (config.desdeAno && ano < config.desdeAno)) { foraDoAno++; continue; }

      var nomeDivisao = String(divisao[i][0]).trim() || String(descricao[i][0]).trim();
      var div = identificarDivisao_(nomeDivisao);
      var v = numeroPlanilha_(valor[i][0]);
      var chaveDia = [Number(codigoLoja), iso, div].join('|');
      var chaveLinha = chaveDia + '|' + normalizarCabecalho_(descricao[i][0]);
      if (vistos[chaveLinha] !== undefined) {
        duplicadas++;
        totais[chaveDia] -= vistos[chaveLinha];
      }
      vistos[chaveLinha] = v;
      totais[chaveDia] = (totais[chaveDia] || 0) + v;
      lidas++;
    }
  });

  var linhas = Object.keys(totais).map(function (chave) {
    var p = chave.split('|');
    return [id(lojas, indiceLoja, p[0]), id(datas, indiceData, p[1]), id(divisoes, indiceDiv, p[2]), Math.round(totais[chave] * 100) / 100];
  });

  return JSON.stringify({
    versao: versao, lojas: lojas, datas: datas, divisoes: divisoes, linhas: linhas,
    lidas: lidas, duplicadas: duplicadas, foraDoAno: foraDoAno
  });
}

// Chamada pelo navegador, igual a obterDadosPerdas.
function obterVendas(token, forcar, semCompactar) {
  exigirSessao_(token);
  if (forcar) limparVersoes_();
  var compactado = obterCompactado_('VENDAS', versaoVendas_(), forcar, montarVendas_);
  return semCompactar ? descompactar_(compactado) : compactado;
}

// Rode no editor para conferir a leitura da venda. Não altera nada.
function conferirVendas() {
  var inicio = Date.now();
  var p = JSON.parse(montarVendas_('teste'));
  var porAno = {};
  p.linhas.forEach(function (l) {
    var ano = p.datas[l[1]].slice(0, 4);
    porAno[ano] = (porAno[ano] || 0) + l[3];
  });
  Logger.log('Tempo: ' + ((Date.now() - inicio) / 1000).toFixed(1) + ' s · Linhas lidas: ' + p.lidas);
  Logger.log('Linhas repetidas ignoradas: ' + p.duplicadas + ' · Fora do ano da aba: ' + p.foraDoAno);
  Logger.log('Venda por ano: ' + JSON.stringify(porAno));
  Logger.log('Lojas: ' + p.lojas.join(', '));
  Logger.log('Divisões: ' + p.divisoes.join(', '));
}

// =====================================================================
// PARÂMETROS DO PAINEL (editados pela diretoria)
//   inicio = valores para conferir ANTES desta data ficam fora do painel
//   qtd, unit, total = a partir destes valores a linha é marcada para conferir
// =====================================================================
function lerParametros_() {
  var salvo = PropertiesService.getScriptProperties().getProperty('PERDAS_PARAMETROS');
  return salvo ? JSON.parse(salvo) : PARAMETROS_PADRAO;
}

// Chamada pela tela de Parâmetros. A permissão é conferida aqui, não só na tela.
function salvarParametros(token, novos) {
  var linha = exigirLinha_(token);
  if (!podeEditar_(linha)) {
    return { sucesso: false, mensagem: 'Somente a diretoria pode alterar os parâmetros.' };
  }

  var inicio = String(novos && novos.inicio || '');
  var m = inicio.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var data = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  if (!data || data.getMonth() !== Number(m[2]) - 1 || data.getDate() !== Number(m[3])) {
    return { sucesso: false, mensagem: 'Informe uma data válida.' };
  }

  var limites = [Number(novos.qtd), Number(novos.unit), Number(novos.total)];
  if (!limites.every(function (n) { return isFinite(n) && n > 0; })) {
    return { sucesso: false, mensagem: 'Os limites precisam ser números maiores que zero.' };
  }

  var parametros = {
    inicio: inicio, qtd: limites[0], unit: limites[1], total: limites[2],
    alteradoPor: linha.nome, alteradoEm: agoraTexto_()
  };
  PropertiesService.getScriptProperties().setProperty('PERDAS_PARAMETROS', JSON.stringify(parametros));
  return { sucesso: true, parametros: parametros };
}

// =====================================================================
// FUNÇÕES PARA RODAR NO EDITOR
// =====================================================================

// Lista os usuários externos e diz, para cada um, se entra ou não neste painel e por quê. Não altera nada.
function conferirExternos() {
  limparCacheLogin_(); // lê a planilha agora, sem a memória rápida
  var tabela = tabelaLogin_();
  var id = idDestePainel_();
  Logger.log('ID deste painel: ' + (id || '(VAZIO - preencha ID_IMPLANTACAO no topo do Codigo.gs)') +
    (ID_IMPLANTACAO ? ' (da constante ID_IMPLANTACAO)' : ' (lido do endereço publicado)'));
  if (!planilhaLogin_().getSheetByName(ABA_EXTERNOS)) {
    Logger.log('A aba ' + ABA_EXTERNOS + ' não existe na planilha central. Só os usuários padrão entram.');
    return;
  }
  var logins = Object.keys(tabela.externos);
  if (!logins.length) { Logger.log('Nenhum usuário externo cadastrado.'); return; }
  logins.forEach(function (chave) {
    var e = tabela.externos[chave];
    var resultado = tabela.padrao[chave]
      ? { entra: true, motivo: 'o mesmo login está na aba LOGIN, e vale o de lá (usuário padrão)' }
      : situacaoExterno_(e);
    Logger.log((resultado.entra ? '✅ ENTRA · ' : '⛔ NÃO ENTRA · ') + e.nome + (e.nomeExibicao ? ' (' + e.nomeExibicao + ')' : '') + ' · ' + resultado.motivo);
  });
}

// Confere se o projeto está pronto para publicar.
function conferirInstalacao() {
  Logger.log('SSO_CHAVE: ' + (PropertiesService.getScriptProperties().getProperty('SSO_CHAVE') ? 'OK' : 'FALTA'));
  Logger.log('Aba LOGIN: ' + (planilhaLogin_().getSheetByName('LOGIN') ? 'OK' : 'FALTA - confira ID_PLANILHA_LOGIN'));
  Logger.log('ID deste painel para os externos: ' + (idDestePainel_() || 'VAZIO - preencha ID_IMPLANTACAO'));
  var inicio = Date.now();
  var pacote = JSON.parse(montarPacote_('teste'));
  Logger.log('Linhas lidas: ' + pacote.linhas.length + ' em ' + ((Date.now() - inicio) / 1000).toFixed(1) + ' s');
  Logger.log('Produtos: ' + pacote.produtos.length + ' · Lojas: ' + pacote.lojas.length + ' · Linhas sem data válida: ' + pacote.semData);
}

// Mede quantas linhas da aba PERDAS têm valores fora do normal. Não altera nada.
function diagnosticarBase() {
  var pacote = JSON.parse(montarPacote_('teste'));
  var total = 0, suspeitas = 0, totalSuspeitas = 0, divisoes = {}, p = lerParametros_();
  pacote.linhas.forEach(function (l) {
    total += l[6];
    var d = pacote.produtos[l[2]][3] + ' -> ' + pacote.produtos[l[2]][6];
    divisoes[d] = (divisoes[d] || 0) + 1;
    if (Math.abs(l[4]) >= p.qtd || Math.abs(l[5]) >= p.unit || Math.abs(l[6]) >= p.total) { suspeitas++; totalSuspeitas += l[6]; }
  });
  Logger.log('Linhas: ' + pacote.linhas.length + ' · Valor total: ' + total.toFixed(2));
  Logger.log('Linhas suspeitas: ' + suspeitas + ' · Valor nelas: ' + totalSuspeitas.toFixed(2));
  Logger.log('Divisões encontradas: ' + JSON.stringify(divisoes, null, 1));
}

// Rode UMA vez para gerar uma chave (só se o grupo ainda não tiver SSO_CHAVE).
function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}
