// =====================================================================
// LOGIN DO PORTAL GRUPO MEU PRATA (mesmo padrão do Portal)
// - Usuários e senhas vêm da aba LOGIN da planilha do Portal
//   (A = usuário · B = senha em hash SHA-256 · E = nível).
// - Configurações do projeto (engrenagem) → Propriedades do script:
//     SSO_CHAVE         = a MESMA chave do Portal (login único entre portais)
//     PLANILHA_LOGIN_ID = ID da planilha do Portal (trecho entre /d/ e /edit no link).
//                         Se o projeto estiver vinculado à planilha do Portal, pode deixar vazio.
// - Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
// =====================================================================
var SSO_VALIDADE_HORAS = 8; // tempo que o "passe" entre portais continua válido

// ID da implantação DESTE projeto = trecho do link publicado entre /s/ e /exec (como está cadastrado no Portal de Links).
// Usado para saber se um USUÁRIO EXTERNO está liberado aqui (coluna G da aba USUARIOS EXTERNOS).
// Vazio = usa o endereço do próprio projeto (ScriptApp.getService().getUrl()) como reserva.
var ID_IMPLANTACAO = 'AKfycbz-g6Oc3T95HXcNTs8YLVAt3Exi7pkAnE968X2Yu8tIqHe9L15IuQ1rCdftUh-StPAf6g';
var CACHE_LOGIN_SEG = 300; // memória rápida das abas LOGIN e USUARIOS EXTERNOS: no máximo 5 minutos

function planilhaLogin_() {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_LOGIN_ID');
  if (id) return SpreadsheetApp.openById(String(id).trim());
  var ativa = SpreadsheetApp.getActiveSpreadsheet();
  if (!ativa) throw new Error("Propriedade 'PLANILHA_LOGIN_ID' não configurada neste projeto.");
  return ativa;
}

function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

// ---------------- SENHAS EM HASH SHA-256 ----------------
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

// Célula com hash: compara o hash da senha digitada (digitar o próprio hash NÃO entra).
// Célula ainda em texto puro: compara o texto.
function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return gerarHashSHA256_(digitada) === salva.toLowerCase();
  return salva === digitada;
}

// ---------------- PASSE ENTRE PORTAIS (SSO) ----------------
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
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// Entrada vinda do Portal (?token=...): o usuário precisa existir na aba LOGIN
function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null;
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

// ---------------- ADM x CONSULTA ----------------
// Todos da aba LOGIN entram e podem consultar e exportar. Gravar ou alterar (lista, segundas, preços, parceiro, produtos da rede)
// é só para ADM = nível 0 na coluna E (admDoPasse_). O link do pesquisador (?pesquisa=) não passa por aqui: abre para quem tem o link.
var NIVEL_ADM = 0;
function ehAdmLinha_(linha) { return !!linha && !linha.externo && lerNivel_(linha.nivel) === NIVEL_ADM; } // externo nunca é ADM
function semAcesso_(linha) {
  return { sucesso: false, semAcesso: true, usuario: linha ? linha.nome : '',
    mensagem: 'Este sistema é só para administradores (ADM). Se precisar de acesso, fale com a Inteligência Comercial.' };
}

// Chamada pela página a cada 30 min: devolve um passe novo para a sessão não vencer com a página aberta
function renovarPasse(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario || !buscarUsuarioLogin_(usuario)) return null;
  return gerarTokenSSO_(usuario);
}

// Usado pelas funções que a página chama depois do login: só aceita passe válido (consultar e exportar)
function usuarioDoPasse_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario || !buscarUsuarioLogin_(usuario)) throw new Error('Sua sessão expirou. Saia e entre novamente.');
  return usuario;
}

// Para gravar ou alterar: passe válido E nível ADM
function admDoPasse_(token) {
  var usuario = validarTokenSSO_(token);
  var linha = usuario ? buscarUsuarioLogin_(usuario) : null;
  if (!linha) throw new Error('Sua sessão expirou. Saia e entre novamente.');
  if (!ehAdmLinha_(linha)) throw new Error('Você tem acesso só para consultar e exportar. Alterações são feitas por um administrador (ADM).');
  return usuario;
}

// ---------------- MANTER CONECTADO (senha 1 vez por dia) ----------------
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

function retomarSessao(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || assinarDia_(partes[0]) !== partes[1]) return { sucesso: false };
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };
    aplicarTrocaAprovada_(dados.u);
    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false };
    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// ---------------- ABA LOGIN ----------------
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

function normalizarUsuario_(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Usuário pelo login: primeiro a aba LOGIN; se não estiver lá, a aba USUARIOS EXTERNOS (só se ATIVO = SIM e
// este projeto estiver na coluna G). O mesmo login nas duas: vale o da LOGIN. Externo nunca é ADM.
function buscarUsuarioLogin_(usuario) {
  var u = normalizarUsuario_(usuario || '');
  if (!u) return null;
  var padrao = tabelaLogin_()[u];
  if (padrao) return { nome: padrao.n, senha: padrao.s, nivel: padrao.v };
  var ext = situacaoExterno_(u);
  return ext && ext.entra ? ext.linha : null;
}

// Aba LOGIN inteira numa memória rápida (até 5 min): { login normalizado: { n: login, s: senha/hash, v: nível } }.
// Sem a aba ou sem a planilha: tabela vazia (ninguém entra), sem quebrar o resto.
function tabelaLogin_() {
  var cache = CacheService.getScriptCache(), salvo = cache.get('login_tabela_v1');
  if (salvo) { try { return JSON.parse(salvo); } catch (e) {} }
  var tabela = {};
  var aba = planilhaLogin_().getSheetByName('LOGIN');
  if (!aba) return tabela;
  var dados = aba.getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) {
    var login = dados[i][COL_LOGIN_USUARIO];
    if (!login) continue;
    var k = normalizarUsuario_(login);
    if (!tabela[k]) tabela[k] = { n: login.toString().trim(), s: dados[i][COL_LOGIN_SENHA] == null ? '' : dados[i][COL_LOGIN_SENHA].toString(), v: dados[i][COL_LOGIN_NIVEL] instanceof Date ? 'data' : dados[i][COL_LOGIN_NIVEL] };
  }
  guardarCache_(cache, 'login_tabela_v1', tabela);
  return tabela;
}

// ---------------- USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links) ----------------
// Planilha central, aba USUARIOS EXTERNOS: A usuário · B senha (hash SHA-256) · C nome · D ativo (SIM/NÃO) · E criado em ·
// F criado por · G projetos liberados (IDs de implantação separados por espaço). Este projeto SÓ LÊ esta aba.
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';

function tabelaExternos_() {
  var cache = CacheService.getScriptCache(), salvo = cache.get('login_externos_v1');
  if (salvo) { try { return JSON.parse(salvo); } catch (e) {} }
  var tabela = {};
  try {
    var aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS);
    if (aba) {
      var dados = aba.getDataRange().getDisplayValues();
      for (var i = 1; i < dados.length; i++) {
        var l = dados[i], login = String(l[0] || '').trim();
        if (!login) continue;
        var k = normalizarUsuario_(login);
        if (!tabela[k]) tabela[k] = { n: login, s: String(l[1] || '').trim(), nome: String(l[2] || '').trim(), ativo: String(l[3] || '').trim(), proj: String(l[6] || '').trim() };
      }
    }
  } catch (erro) {
    return tabela; // planilha central fora do ar: segue só com os usuários padrão (e não guarda na memória)
  }
  guardarCache_(cache, 'login_externos_v1', tabela);
  return tabela;
}

// ID deste projeto: a constante ID_IMPLANTACAO ou, de reserva, o trecho /s/…/exec do endereço do próprio projeto
function idEsteProjeto_() {
  if (ID_IMPLANTACAO) { var t = String(ID_IMPLANTACAO).trim(), mm = t.match(/\/s\/([^\/]+)\//); return mm ? mm[1] : t; } // aceita o ID ou o link inteiro
  try { var m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/); return m ? m[1] : ''; } catch (e) { return ''; }
}

// Situação de um externo: { entra, motivo, linha } (linha no mesmo formato da aba LOGIN, marcada como externo)
function situacaoExterno_(loginNormalizado) {
  var e = tabelaExternos_()[loginNormalizado];
  if (!e) return null;
  var linha = { nome: e.n, nomeExibicao: e.nome || e.n, senha: e.s, nivel: 'EXTERNO', externo: true };
  if (tabelaLogin_()[loginNormalizado]) return { entra: false, motivo: 'o mesmo login existe na aba LOGIN (vale o da LOGIN)', linha: linha };
  if (statusPedido_(e.ativo) !== 'SIM') return { entra: false, motivo: 'ATIVO (coluna D) não é SIM', linha: linha };
  var id = idEsteProjeto_();
  if (!id) return { entra: false, motivo: 'o ID deste projeto não foi encontrado (preencha ID_IMPLANTACAO no Login.gs)', linha: linha };
  var liberados = e.proj.split(/\s+/).filter(Boolean);
  if (liberados.indexOf(id) < 0) return { entra: false, motivo: 'este projeto (' + id + ') não está em PROJETOS LIBERADOS (coluna G)', linha: linha };
  if (!pareceHash_(e.s)) return { entra: false, motivo: 'a SENHA (coluna B) não é um hash SHA-256 válido', linha: linha };
  return { entra: true, motivo: 'ativo e com este projeto liberado', linha: linha };
}

// Guarda na memória rápida só se couber (o limite do Google é 100 KB por item); se não couber, lê a planilha toda vez
function guardarCache_(cache, chave, valor) {
  try { var txt = JSON.stringify(valor); if (txt.length < 95000) cache.put(chave, txt, CACHE_LOGIN_SEG); } catch (e) {}
}
// Chamar quando ESTE projeto gravar na aba LOGIN (troca de senha aprovada)
function limparCacheLogin_() {
  try { CacheService.getScriptCache().removeAll(['login_tabela_v1', 'login_externos_v1']); } catch (e) {}
}

// Só número puro vira nível; qualquer outra coisa (vazio, texto, data) -> 999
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
    nome: linha.nomeExibicao || linha.nome, // para o "Olá" (externo: coluna NOME)
    externo: !!linha.externo,               // externo: só consulta e exporta
    foto: linha.externo ? '' : fotoDoUsuario_(linha.nome),
    nivelAcesso: lerNivel_(linha.nivel),
    adm: ehAdmLinha_(linha), // false = só consulta e exporta
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro
  };
}

function realizarLogin(usuario, senha) {
  try {
    if (!planilhaLogin_().getSheetByName('LOGIN')) return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };
  } catch (erro) {
    return { sucesso: false, mensagem: erro.message };
  }
  aplicarTrocaAprovada_(usuario);
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) {
    // externo que existe mas não pode entrar aqui: só avisa depois de conferir a senha (não revela quem existe)
    var ext = situacaoExterno_(normalizarUsuario_(usuario || ''));
    if (ext && !ext.entra && senhaConfere_(senha, ext.linha.senha)) return { sucesso: false, mensagem: 'Seu acesso externo não está liberado para este projeto. Fale com o administrador do Portal.' };
    return { sucesso: false, mensagem: 'Usuário não encontrado no sistema.' };
  }
  if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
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
    abaHist.appendRow([usuario, Utilities.formatDate(agora, Session.getScriptTimeZone(), 'dd/MM/yyyy'),
      Utilities.formatDate(agora, Session.getScriptTimeZone(), 'HH:mm:ss'), 'CURVA ABC']);
  } catch (erro) {
    // falha silenciosa para não quebrar o login
  }
}

// ---------------- TROCA DE SENHA POR SOLICITAÇÃO (mesma aba do Portal) ----------------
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
    var regra = SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build();
    aba.getRange('D2:D').setDataValidation(regra);
  }
  return aba;
}

function agoraTexto_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
}

function statusPedido_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado.' };
  if (linha.externo) return { sucesso: false, mensagem: 'A senha de usuário externo é trocada pelo administrador do Portal.' };
  if (!senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: 'A senha atual está incorreta.' };
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 4 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario_(linha.nome);
  var novoHash = gerarHashSHA256_(nova);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario_(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'PENDENTE') {
      aba.getRange(i + 1, 1, 1, 3).setValues([[agoraTexto_(), linha.nome, novoHash]]);
      return { sucesso: true, mensagem: 'Solicitação atualizada. A nova senha passa a valer depois de aprovada.' };
    }
  }
  aba.appendRow([agoraTexto_(), linha.nome, novoHash, 'PENDENTE', '']);
  return { sucesso: true, mensagem: 'Solicitação enviada. A nova senha passa a valer depois de aprovada.' };
}

function aplicarTrocaAprovada_(usuario) {
  try {
    var aba = abaSolicitacoesSenha_(false);
    if (!aba) return;
    var dados = aba.getDataRange().getValues();
    var usuarioBusca = normalizarUsuario_(usuario);
    var aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario_(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;
    var ultima = aprovadas[aprovadas.length - 1];
    var novoHash = (dados[ultima][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;
    var abaLogin = planilhaLogin_().getSheetByName('LOGIN');
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario_(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaLogin.getRange(j + 1, colData).setValue(agoraTexto_());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        limparCacheLogin_(); // a senha nova vale na hora
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// ---------------- FOTO DO USUÁRIO (mesma pasta do organograma do Portal) ----------------
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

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
    return fotos;
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 600);
  return fotos;
}

function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// 1º nome igual e demais partes do arquivo = início dos sobrenomes; senão só o 1º nome, se for único na pasta
function fotoDoUsuario_(nomeUsuario) {
  try {
    var fotos = lerFotosOrganograma_();
    var pessoa = normalizarNomeFoto_(nomeUsuario).split(' ');
    var id = '', melhorTam = 0;
    fotos.forEach(function (f) {
      var partes = f.chave.split(' ');
      if (!partes[0] || partes[0] !== pessoa[0]) return;
      var p = 1;
      for (var i = 1; i < partes.length; i++) {
        while (p < pessoa.length && pessoa[p].indexOf(partes[i]) !== 0) p++;
        if (p >= pessoa.length) return;
        p++;
      }
      if (f.chave.length > melhorTam) { id = f.id; melhorTam = f.chave.length; }
    });
    if (!id) {
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === pessoa[0]; });
      if (pessoa[0] && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// ---------------- CONFERÊNCIAS (rodar no editor) ----------------
// Lista os usuários externos e diz, para cada um, se entra ou não neste projeto e por quê (Executar › conferirExternos › Ver registro)
function conferirExternos() {
  limparCacheLogin_(); // lê a planilha agora, não a memória
  Logger.log('ID deste projeto: ' + (idEsteProjeto_() || '⚠ não encontrado') + (ID_IMPLANTACAO ? ' (constante ID_IMPLANTACAO)' : ' (reserva: endereço do próprio projeto; preencha ID_IMPLANTACAO)'));
  var tab;
  try { tab = tabelaExternos_(); } catch (e) { Logger.log('⚠ Não consegui ler a planilha central: ' + e.message); return; }
  var logins = Object.keys(tab);
  if (!logins.length) { Logger.log("Nenhum usuário externo (ou a aba '" + ABA_EXTERNOS + "' não existe)."); return; }
  logins.forEach(function (k) {
    var s = situacaoExterno_(k), e = tab[k];
    Logger.log((s.entra ? '✓ ENTRA     ' : '✗ NÃO ENTRA ') + e.n + (e.nome ? ' (' + e.nome + ')' : '') + ' — ' + s.motivo + (s.entra ? ' · acesso: só consulta e exporta' : ''));
  });
}

function conferirLogin() {
  var props = PropertiesService.getScriptProperties();
  Logger.log('SSO_CHAVE: ' + (props.getProperty('SSO_CHAVE') ? 'configurada' : '⚠ NÃO configurada (copie a do Portal)'));
  try {
    var p = planilhaLogin_();
    var aba = p.getSheetByName('LOGIN');
    Logger.log('Planilha de login: ' + p.getName() + (aba ? ' · aba LOGIN com ' + (aba.getLastRow() - 1) + ' usuário(s)' : " · ⚠ sem aba 'LOGIN'"));
  } catch (erro) {
    Logger.log('⚠ ' + erro.message);
  }
}
