// =====================================================================
// LOGIN ÚNICO ENTRE PORTAIS (SSO)
// Todos os portais precisam ter a MESMA chave em:
// Configurações do projeto (engrenagem) → Propriedades do script → SSO_CHAVE
// Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
// =====================================================================
// HORÁRIO DO PORTAL: todas as horas gravadas e mostradas (histórico de acesso, chamados, quem está online) usam este
// fuso, e não o do projeto do Apps Script (que pode estar em outro país e adiantar ou atrasar as horas).
// Horário de Brasília = 'America/Sao_Paulo'. Outros: 'America/Manaus', 'America/Cuiaba', 'America/Rio_Branco'.
var FUSO_PORTAL = 'America/Sao_Paulo';
function fuso_() { return FUSO_PORTAL; }

var SSO_VALIDADE_HORAS = 8; // tempo que o "passe" entre portais continua válido

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio de outro portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Portal - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = 'COLE_AQUI_O_ID_DO_ICONE';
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

function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

// =====================================================================
// SENHAS EM HASH SHA-256 (coluna B da aba LOGIN)
// =====================================================================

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

// A célula guarda um hash SHA-256? (64 caracteres de 0-9 e a-f)
function pareceHash_(valor) {
  return /^[0-9a-f]{64}$/i.test(valor);
}

// Confere a senha digitada com o que está na planilha.
// - Célula com HASH: compara o hash da senha digitada. Digitar o próprio hash NÃO entra
//   (senão quem visse a planilha poderia entrar copiando o hash).
// - Célula ainda em texto puro (senha antiga, não convertida): compara o texto.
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
    if (!textosIguais_(esperada, partes[1])) return null;

    // ATENÇÃO: aqui é base64DecodeWebSafe (DEcodificar). Com "Encode" o passe nunca é lido e o login único para de funcionar.
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// compara assinaturas sempre no mesmo tempo (não deixa "adivinhar" a assinatura letra por letra)
function textosIguais_(a, b) {
  a = (a || '').toString(); b = (b || '').toString();
  if (a.length !== b.length) return false;
  var dif = 0;
  for (var i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// O login único está configurado neste projeto? (SSO_CHAVE nas propriedades do script)
function ssoConfigurado_() {
  try { getChaveSSO_(); return true; } catch (erro) { return false; }
}

// =====================================================================
// PROTEÇÃO CONTRA TENTATIVAS DE SENHA
// Depois de 5 senhas erradas para o mesmo usuário, ele fica bloqueado por 15 minutos
// (vale para o login e para a senha atual na troca de senha). Um acerto zera a contagem.
// =====================================================================
var MAX_TENTATIVAS_SENHA = 5;
var BLOQUEIO_MINUTOS = 15;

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

var MSG_BLOQUEIO = 'Muitas tentativas com senha errada. Aguarde ' + BLOQUEIO_MINUTOS + ' minutos e tente de novo.';

// Senha antiga ainda em texto na planilha: no primeiro login certo ela é trocada pelo hash (ninguém mais a lê na aba LOGIN)
function converterSenhaParaHash_(usuario, senhaDigitada) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) return;
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LOGIN');
    if (!aba) return;
    // a aba LOGIN pode vir de outra base por fórmula (IMPORTRANGE, QUERY...): nesse caso NADA é gravado nela,
    // senão a importação quebraria
    var formulasTopo = aba.getRange(1, 1, Math.min(2, aba.getLastRow()), Math.max(1, aba.getLastColumn())).getFormulas();
    for (var f = 0; f < formulasTopo.length; f++) for (var c = 0; c < formulasTopo[f].length; c++) if (formulasTopo[f][c]) return;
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

// =====================================================================
// MANTER CONECTADO (pede a senha 1 vez por dia)
// O "passe do dia" fica guardado no aparelho de quem marcou "Manter conectado" e vale até a meia-noite.
// É assinado com uma chave própria (não serve como passe para os outros portais) e leva uma marca
// da senha: se a senha for trocada, o passe deixa de valer na hora.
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
  var hms = Utilities.formatDate(agora, fuso_(), "HH:mm:ss").split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

// Chamada pelo navegador ao abrir o portal com "Manter conectado": entra sem pedir senha se o passe do dia ainda vale
function retomarSessao(tokenDia, semDados) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || !textosIguais_(assinarDia_(partes[0]), partes[1])) return { sucesso: false };

    // ATENÇÃO: base64DecodeWebSafe (DEcodificar), igual ao validarTokenSSO_
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };

    // troca de senha aprovada passa a valer aqui também: a pessoa é levada ao login para usar a senha nova
    aplicarTrocaAprovada_(dados.u);

    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false }; // usuário removido ou senha trocada

    return semDados ? montarSessao_(linha) : comDados_(montarSessao_(linha), linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// Entrada vinda de outro portal: o nível de acesso é lido da aba LOGIN DESTE portal
function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;

  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null; // usuário não cadastrado neste portal → pede login normal

  registrarHistorico_(linha.nome);
  return comDados_(montarSessao_(linha), linha);
}

// =====================================================================
// ABA LOGIN
//   Coluna A = Usuário/E-mail · Coluna B = Senha (hash SHA-256) · Coluna E = Nível de hierarquia (número)
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

// remove espaços (inclusive internos) e deixa minúsculo, para comparar login
function normalizarUsuario(usuario) {
  return (usuario === null || usuario === undefined ? '' : usuario).toString().trim().toLowerCase().replace(/\s+/g, '');
}

// localiza o usuário na aba LOGIN
function buscarUsuarioLogin_(usuario) {
  var usuarioBusca = normalizarUsuario(usuario);
  if (!usuarioBusca) return null;
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("LOGIN");
  if (aba) {
    var dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === usuarioBusca) {
        return {
          nome: dados[i][COL_LOGIN_USUARIO].toString().trim(),
          senha: dados[i][COL_LOGIN_SENHA],
          nivel: dados[i][COL_LOGIN_NIVEL]
        };
      }
    }
  }
  // não está na aba LOGIN (que vem de outra base): procura nos acessos criados direto no portal
  return buscarUsuarioPortal_(usuarioBusca);
}

// =====================================================================
// ACESSOS CRIADOS DIRETO NO PORTAL (aba "USUARIOS PORTAL")
//   Os usuários padrão continuam vindo da aba LOGIN (outra base), que o portal só lê.
//   Aqui ficam os acessos que o ADM cria pela tela 👥: A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO)
//   · E CRIADO EM · F CRIADO POR. Nunca são ADM. Se o mesmo login existir nas duas abas, vale o da aba LOGIN.
//   ATIVO = NÃO: a pessoa não entra mais (e quem estava dentro é desconectado na próxima atualização).
// =====================================================================
var ABA_USUARIOS_PORTAL = 'USUARIOS EXTERNOS';
var ABA_USUARIOS_PORTAL_ANTIGA = 'USUARIOS PORTAL'; // primeira versão: ficava na planilha do próprio portal
var PERFIL_EXTERNO = 'NÍVEL EXTERNO'; // perfil sugerido para os acessos criados no portal
var CAB_USUARIOS_PORTAL = ['USUÁRIO', 'SENHA', 'NOME', 'ATIVO', 'CRIADO EM', 'CRIADO POR', 'PROJETOS LIBERADOS', 'PERFIL', 'SETOR'];

// PLANILHA CENTRAL DE LOGIN (a mesma de onde todos os projetos leem a aba LOGIN).
// Propriedade do script PLANILHA_LOGIN_ID = ID dessa planilha. É nela que fica a aba "USUARIOS EXTERNOS",
// para os OUTROS projetos lerem os externos do mesmo lugar de onde já leem os usuários padrão.
// Sem a propriedade, a aba fica na planilha do próprio portal (os outros projetos não enxergam os externos).
function planilhaCentral_() {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_LOGIN_ID');
  id = id ? id.toString().trim() : '';
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

// trecho do link que identifica um projeto Apps Script: .../macros/s/<ESTE TRECHO>/exec
function idDoLinkDeProjeto_(link) {
  var m = (link || '').toString().match(/script\.google\.com\/(?:a\/)?(?:[^\/]+\/)?macros\/(?:[^\/]+\/)?s\/([^\/?#]+)/i);
  return m ? m[1] : '';
}

var CACHE_EXTERNOS = 'externos_v1';
function esquecerExternos_() { try { CacheService.getScriptCache().remove(CACHE_EXTERNOS); } catch (erro) {} }

function linhasUsuariosPortal_() {
  // MEMÓRIA RÁPIDA (3 min): abrir a planilha central é a parte mais lenta; quem grava pelo portal limpa a memória na hora
  try { var guardado = CacheService.getScriptCache().get(CACHE_EXTERNOS); if (guardado) return JSON.parse(guardado); } catch (erro) {}
  var linhas = lerUsuariosPortalDaPlanilha_();
  if (linhas) { try { CacheService.getScriptCache().put(CACHE_EXTERNOS, JSON.stringify(linhas), 180); } catch (erro) {} }
  return linhas || [];
}

// devolve null quando a planilha central não pôde ser aberta (aí nada é guardado na memória rápida)
function lerUsuariosPortalDaPlanilha_() {
  var aba = null, falhou = false;
  // planilha central fora do ar ou ID errado: a LEITURA não derruba o login nem a tela do ADM (segue sem os externos);
  // a GRAVAÇÃO, sim, avisa o erro (gravarUsuariosPortal_ chama planilhaCentral_ direto)
  try { aba = planilhaCentral_().getSheetByName(ABA_USUARIOS_PORTAL); }
  catch (erro) { falhou = true; Logger.log('Planilha central de login inacessível: ' + erro.message); }
  // ainda não existe na planilha central: aproveita o que foi criado na primeira versão (aba na planilha do portal)
  if (!aba) aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_USUARIOS_PORTAL_ANTIGA);
  if (!aba) return falhou ? null : [];
  return aba.getDataRange().getValues().slice(1).filter(function (r) { return r[0]; })
    .map(function (r) { return [textoCelula_(r[0]), (r[1] || '').toString().trim(), textoCelula_(r[2]), statusPedido_(r[3]) === 'NAO' ? 'NÃO' : 'SIM', textoData_(r[4]), textoCelula_(r[5]), textoCelula_(r[6]), textoCelula_(r[7]), textoCelula_(r[8])]; });
}

function gravarUsuariosPortal_(linhas) {
  regravarAba_(ABA_USUARIOS_PORTAL, CAB_USUARIOS_PORTAL, linhas.map(function (r) {
    return [textoSeguro_(r[0]), r[1], textoSeguro_(r[2]), r[3], r[4], textoSeguro_(r[5]), r[6] || '', textoSeguro_(r[7] || ''), textoSeguro_(r[8] || '')];
  }), planilhaCentral_());
  esquecerExternos_();
}

// COLUNAS G, H e I (refeitas a cada mudança de acesso) — o acesso definido no portal fica salvo junto com o login:
//   H PERFIL e I SETOR = o perfil (nível) e o setor que o ADM deu à pessoa no portal;
// COLUNA "PROJETOS LIBERADOS": para cada externo ATIVO, os projetos (trecho do link) cujos cartões ele ENXERGA no portal
// (perfil + exceções). É por ela que cada projeto sabe se o externo pode entrar. Refeita a cada mudança de acesso.
function sincronizarProjetosExternos_(regrasProntas) {
  var linhas = linhasUsuariosPortal_();
  if (!linhas.length) return 0;
  var regras = regrasProntas || lerRegrasAcesso_();
  var cartoes = [];
  var abaBase = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BASE DE ACESSOS');
  if (abaBase) {
    abaBase.getDataRange().getValues().forEach(function (r, i) {
      if (!i) return;
      var id = idDoLinkDeProjeto_(r[3]);
      var s = normChave_(r[0]), d = normChave_(r[1]), tt = normChave_(r[2]);
      if (id && s && d && tt) cartoes.push({ s: s, d: d, t: tt, id: id });
    });
  }
  var mudou = 0;
  linhas.forEach(function (r) {
    var ids = [];
    if (regras && r[3] === 'SIM') {
      var pode = filtroPorPerfil_(regras, r[0], false);
      cartoes.forEach(function (c) { if (ids.indexOf(c.id) === -1 && pode(c.s, c.d, c.t)) ids.push(c.id); });
    }
    var novo = ids.join(' ');
    // o ACESSO definido no portal fica gravado JUNTO COM O LOGIN: perfil (nível) e setor da pessoa, nas colunas H e I
    var quem = normalizarUsuario(r[0]);
    var p = regras ? regras.perfis[regras.usuarios[quem] || ''] : null;
    var perfil = p ? p.nome : '', setor = regras ? (regras.setores[quem] || '') : '';
    if (novo !== (r[6] || '') || perfil !== (r[7] || '') || setor !== (r[8] || '')) { r[6] = novo; r[7] = perfil; r[8] = setor; mudou++; }
  });
  if (mudou) gravarUsuariosPortal_(linhas);
  return mudou;
}

// versão que nunca derruba quem chamou (a sincronia é um complemento do que o ADM acabou de salvar)
function sincronizarExternosSeguro_(regrasProntas) {
  try { sincronizarProjetosExternos_(regrasProntas); } catch (erro) { Logger.log('Externos não sincronizados: ' + erro.message); }
}

// Rode no editor: autoriza o acesso à planilha central e refaz a coluna PROJETOS LIBERADOS de todos os externos.
function sincronizarExternosAgora() {
  var central = planilhaCentral_();
  Logger.log('Planilha central: ' + central.getName());
  var mudou = sincronizarProjetosExternos_();
  linhasUsuariosPortal_().forEach(function (r) {
    Logger.log(r[0] + ' · ' + (r[3] === 'SIM' ? 'ativo' : 'DESATIVADO') + ' · projetos liberados: ' + (r[6] ? r[6].split(' ').length : 0));
  });
  Logger.log(mudou + ' linha(s) atualizada(s).');
}

function buscarUsuarioPortal_(usuarioNormalizado) {
  var linhas = linhasUsuariosPortal_();
  for (var i = 0; i < linhas.length; i++) {
    if (normalizarUsuario(linhas[i][0]) !== usuarioNormalizado) continue;
    if (linhas[i][3] !== 'SIM') return null; // desativado
    return { nome: linhas[i][0], senha: linhas[i][1], nivel: '', portal: true, nomeReal: linhas[i][2] };
  }
  return null;
}

// existe na aba LOGIN? (para não criar no portal um login que já vem da outra base)
function existeNaAbaLogin_(usuarioNormalizado) {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LOGIN');
  if (!aba) return false;
  var dados = aba.getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === usuarioNormalizado) return true;
  return false;
}

function senhaValidaParaCriar_(senha) {
  var s = (senha || '').toString().trim();
  if (s.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
  if (s.length > 100) return "A senha pode ter até 100 caracteres.";
  return '';
}

// d = { usuario, nome, senha, perfil (opcional), setor (opcional) }
function criarUsuarioPortal(token, d) {
  var adm = admDoPasse_(token);
  if (!adm) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  d = d || {};
  var usuario = textoCelula_(d.usuario), nome = textoCelula_(d.nome), quem = normalizarUsuario(usuario);
  if (quem.length < 3 || usuario.length > 100) return { sucesso: false, mensagem: "O login precisa ter de 3 a 100 caracteres." };
  if (/[<>"'\\]/.test(usuario)) return { sucesso: false, mensagem: "O login não pode ter os sinais < > \" ' \\." };
  if (nome.length > 100) return { sucesso: false, mensagem: "O nome pode ter até 100 letras." };
  var erroSenha = senhaValidaParaCriar_(d.senha);
  if (erroSenha) return { sucesso: false, mensagem: erroSenha };
  var perfil = textoCelula_(d.perfil), setor = textoCelula_(d.setor);
  if (setor.length > 100) return { sucesso: false, mensagem: "O nome do setor pode ter até 100 letras." };

  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    if (existeNaAbaLogin_(quem)) return { sucesso: false, mensagem: "Esse login já existe na aba LOGIN (base padrão)." };
    var linhas = linhasUsuariosPortal_();
    if (linhas.some(function (r) { return normalizarUsuario(r[0]) === quem; })) return { sucesso: false, mensagem: "Já existe um acesso criado no portal com esse login." };
    var regras = lerRegrasAcesso_();
    // "NÍVEL EXTERNO": perfil dos acessos criados no portal. Se ainda não existe, nasce vazio (não vê nada)
    // e o ADM marca depois, em Perfis, o que esse nível pode ver.
    if (perfil === '__externo') {
      if (!regras) return { sucesso: false, mensagem: "Ative o acesso por perfil antes de criar usuários externos." };
      if (!regras.perfis[normChave_(PERFIL_EXTERNO)]) {
        regras.nomes.push(PERFIL_EXTERNO);
        regras.perfis[normChave_(PERFIL_EXTERNO)] = { nome: PERFIL_EXTERNO, regras: [] };
        regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasDosPerfis_(regras));
      }
      perfil = PERFIL_EXTERNO;
    }
    if (perfil && (!regras || !regras.perfis[normChave_(perfil)])) return { sucesso: false, mensagem: "Esse perfil não existe mais. Clique em Atualizar." };

    linhas.push([usuario, gerarHashSHA256_(d.senha), nome, 'SIM', agoraTexto_(), adm.nome, '', '', '']);
    try { gravarUsuariosPortal_(linhas); }
    catch (erro) { return { sucesso: false, mensagem: "Não consegui gravar na planilha central de login. Confira a propriedade PLANILHA_LOGIN_ID e o acesso a essa planilha." }; }

    if (regras && (perfil || setor)) {
      var abaU = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_USUARIOS_PERFIL);
      var linhasU = (abaU ? abaU.getDataRange().getValues().slice(1) : [])
        .filter(function (r) { return r[0] && normalizarUsuario(r[0]) !== quem; })
        .map(function (r) { return [r[0], r[1], r[2] === undefined ? '' : r[2]]; });
      linhasU.push([textoSeguro_(usuario), perfil ? textoSeguro_(regras.perfis[normChave_(perfil)].nome) : '', textoSeguro_(setor)]);
      regravarAba_(ABA_USUARIOS_PERFIL, CAB_USUARIOS_PERFIL, linhasU);
    }
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: "Acesso de " + usuario + " criado." };
  } finally {
    trava.releaseLock();
  }
}

// acao = 'senha' (d.senha = nova senha) · 'ativar' · 'desativar' · 'excluir' — só para acessos criados no portal
function alterarUsuarioPortal(token, usuario, acao, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  d = d || {};
  var quem = normalizarUsuario(usuario);
  if (acao === 'senha') { var erroSenha = senhaValidaParaCriar_(d.senha); if (erroSenha) return { sucesso: false, mensagem: erroSenha }; }
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    var linhas = linhasUsuariosPortal_(), pos = -1;
    for (var i = 0; i < linhas.length; i++) if (normalizarUsuario(linhas[i][0]) === quem) pos = i;
    if (pos < 0) return { sucesso: false, mensagem: "Esse acesso não foi criado no portal (os da aba LOGIN são alterados na base de origem)." };
    var nome = linhas[pos][0], mensagem;
    if (acao === 'senha') { linhas[pos][1] = gerarHashSHA256_(d.senha); limparTentativas_(nome); mensagem = "Senha de " + nome + " redefinida."; }
    else if (acao === 'ativar') { linhas[pos][3] = 'SIM'; mensagem = nome + " voltou a ter acesso."; }
    else if (acao === 'desativar') { linhas[pos][3] = 'NÃO'; mensagem = nome + " não entra mais no portal."; }
    else if (acao === 'excluir') { linhas.splice(pos, 1); mensagem = "Acesso de " + nome + " excluído."; }
    else return { sucesso: false, mensagem: "Ação inválida." };
    try { gravarUsuariosPortal_(linhas); }
    catch (erro) { return { sucesso: false, mensagem: "Não consegui gravar na planilha central de login. Confira a propriedade PLANILHA_LOGIN_ID e o acesso a essa planilha." }; }

    if (acao === 'excluir') { // perfil, setor e exceções da pessoa saem junto
      var planilha = SpreadsheetApp.getActiveSpreadsheet();
      var abaU = planilha.getSheetByName(ABA_USUARIOS_PERFIL);
      if (abaU) regravarAba_(ABA_USUARIOS_PERFIL, CAB_USUARIOS_PERFIL, abaU.getDataRange().getValues().slice(1)
        .filter(function (r) { return r[0] && normalizarUsuario(r[0]) !== quem; }).map(function (r) { return [r[0], r[1], r[2] === undefined ? '' : r[2]]; }));
      var abaE = planilha.getSheetByName(ABA_EXCECOES);
      if (abaE) regravarAba_(ABA_EXCECOES, CAB_EXCECOES, abaE.getDataRange().getValues().slice(1)
        .filter(function (r) { return r[0] && normalizarUsuario(r[0]) !== quem; }).map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; }));
    }
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: mensagem };
  } finally {
    trava.releaseLock();
  }
}

// "5" ou 5 -> 5. Qualquer coisa que não seja SÓ um número (vazio, texto, data) -> 999 (sem acesso restrito).
// Não usa parseInt direto: parseInt("01/10/2026 10:30") daria 1, o nível mais alto.
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

// monta a resposta de sessão enviada ao frontend
function montarSessao_(linha) {
  var nivelAcesso = lerNivel_(linha.nivel);

  var usuarioMinusculo = linha.nome.toLowerCase();
  var isLoja = (usuarioMinusculo.indexOf('meu prata') !== -1 || usuarioMinusculo.indexOf('rede fruti') !== -1);

  // Sem SSO_CHAVE configurada o login funciona normalmente, só não gera o passe entre portais
  var token = "", tokenErro = "";
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }

  // passe do dia, para quem marcar "Manter conectado" (o navegador só guarda se a pessoa marcar)
  var tokenDia = "";
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}

  // nome de verdade (do organograma) para o "Olá, Nome" e as iniciais; vazio = o portal usa o próprio login
  var nomeExibicao = linha.nomeReal || nomeDoLogin_(linha.nome) || nomePelaFoto_(linha.nome); // criado no portal: o nome informado pelo ADM

  return {
    sucesso: true,
    usuario: linha.nome,
    nomeExibicao: nomeExibicao,
    foto: fotoDoUsuario_(linha.nome, nomeExibicao), // foto da pasta do Drive (vazio = o portal mostra as iniciais)
    isLoja: isLoja,
    nivelAcesso: nivelAcesso,
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro // aparece no topo do portal quando o login único não está funcionando
  };
}

// 1. LOGIN (senha em hash SHA-256; aceita senha antiga em texto só enquanto a célula não for convertida)
function realizarLogin(usuario, senha) {
  usuario = (usuario || '').toString().trim();
  senha = (senha || '').toString();
  if (!usuario || !senha) return { sucesso: false, mensagem: "Preencha usuário e senha." };
  if (usuario.length > 200 || senha.length > 200) return { sucesso: false, mensagem: "Usuário ou senha incorretos." };
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName("LOGIN")) {
    return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };
  }
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };

  // troca de senha aprovada passa a valer aqui, antes de conferir a senha digitada
  aplicarTrocaAprovada_(usuario);

  // a mesma mensagem para usuário inexistente e senha errada (não revela quem está cadastrado)
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha || !senhaConfere_(senha, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: "Usuário ou senha incorretos." };
  }
  limparTentativas_(usuario);
  if (!pareceHash_((linha.senha || '').toString().trim())) converterSenhaParaHash_(linha.nome, senha);

  // Registra o Acesso
  registrarHistorico_(linha.nome);
  return comDados_(montarSessao_(linha), linha);
}

// 2. REGISTRO DE HISTÓRICO DE ACESSO (LOGIN) — termina em "_": o navegador não consegue gravar acessos falsos
function registrarHistorico_(usuario) {
  try {
    var planilha = SpreadsheetApp.getActiveSpreadsheet();
    var abaHist = planilha.getSheetByName("HISTORICO DE ACESSO");

    // Cria a aba caso ela não exista
    if (!abaHist) {
      abaHist = planilha.insertSheet("HISTORICO DE ACESSO");
      abaHist.appendRow(["USUÁRIO", "DATA", "HORA"]);
    }

    var agora = new Date();
    var data = Utilities.formatDate(agora, fuso_(), "dd/MM/yyyy");
    var hora = Utilities.formatDate(agora, fuso_(), "HH:mm:ss");

    abaHist.appendRow([usuario, data, hora]);
  } catch (erro) {
    // Falha silenciosa para não quebrar o login
  }
}

// Procura, na linha de títulos da aba LOGIN, a coluna onde anotar a data da troca de senha
// (título contendo "ALTERA", "TROCA" ou "ATUALIZA"). Devolve o número da coluna (1 = A) ou 0 se não existir.
// Nunca devolve a coluna da senha nem a do nível.
function colunaDataTrocaSenha_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL || c === COL_LOGIN_USUARIO) continue;
    var t = (titulos[c] || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    if (/ALTERA|TROCA|ATUALIZA/.test(t)) return c + 1;
  }
  return 0;
}

// =====================================================================
// 3. TROCA DE SENHA POR SOLICITAÇÃO (precisa de aprovação)
//   1) A pessoa pede a troca no portal (senha atual + nova senha). A senha NÃO muda na hora:
//      o pedido vai para a aba "SOLICITACOES SENHA" com status PENDENTE (a nova senha fica só em hash).
//   2) O responsável abre essa aba e muda o STATUS para APROVADO ou RECUSADO.
//   3) No próximo login da pessoa, o pedido APROVADO é aplicado na aba LOGIN e vira APLICADO.
// Colunas da aba: A = DATA DO PEDIDO · B = USUÁRIO · C = NOVA SENHA (HASH) · D = STATUS · E = DATA DA DECISÃO
// =====================================================================
var ABA_SOLICITACOES_SENHA = 'SOLICITACOES SENHA';

function abaSolicitacoesSenha_(criar) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(ABA_SOLICITACOES_SENHA);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_SOLICITACOES_SENHA);
    aba.appendRow(['DATA DO PEDIDO', 'USUÁRIO', 'NOVA SENHA (HASH)', 'STATUS', 'DATA DA DECISÃO']);
    aba.getRange('A1:E1').setFontWeight('bold');
    aba.setFrozenRows(1);
    // lista de opções na coluna STATUS, para aprovar/recusar com um clique
    var regra = SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build();
    aba.getRange('D2:D').setDataValidation(regra);
  }
  return aba;
}

function agoraTexto_() {
  return Utilities.formatDate(new Date(), fuso_(), "dd/MM/yyyy HH:mm:ss");
}

// Chamada pelo portal (botão "Trocar senha"): registra o pedido; não altera a senha.
function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha || !senhaConfere_(senhaAtual, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: "A senha atual está incorreta." };
  }
  limparTentativas_(usuario);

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

    // se a pessoa já tem um pedido PENDENTE, ele é atualizado (não acumula vários pedidos)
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

function statusPedido_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

// No login: se houver pedido APROVADO para o usuário, grava a nova senha na aba LOGIN e marca APLICADO.
// (vale o pedido aprovado mais recente; os demais aprovados do mesmo usuário também saem da fila)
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
    if (!pareceHash_(novoHash)) return; // célula mexida à mão: não aplica

    var abaLogin = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("LOGIN");
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        // data da troca: só se existir uma coluna própria (nunca na coluna do nível)
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaLogin.getRange(j + 1, colData).setValue(agoraTexto_());
        aprovadas.forEach(function (k) {
          aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]);
        });
        return;
      }
    }
    // não está na aba LOGIN: acesso criado no portal — a nova senha vai para a aba USUARIOS PORTAL
    var abaPortal = planilhaCentral_().getSheetByName(ABA_USUARIOS_PORTAL);
    if (!abaPortal) return;
    var portal = abaPortal.getDataRange().getValues();
    for (var p = 1; p < portal.length; p++) {
      if (portal[p][0] && normalizarUsuario(portal[p][0]) === usuarioBusca) {
        abaPortal.getRange(p + 1, 2).setValue(novoHash.toLowerCase());
        aprovadas.forEach(function (k) {
          aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]);
        });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// 4. LER OS DADOS E REPASSAR PARA O FRONTEND, JÁ FILTRADOS PELO NÍVEL DE ACESSO DO USUÁRIO
// =====================================================================
// MEMÓRIA RÁPIDA DOS DADOS DO PORTAL (3 minutos)
//   Links, organograma, regras de acesso e arrumação da tela inicial ficam guardados por 3 minutos, para o
//   servidor não reler a planilha inteira a cada pessoa que abre o portal.
//   A memória é esquecida NA HORA quando: alguém grava pelo portal (dadosMudaram_), alguém edita a planilha
//   à mão (onEdit) ou alguém clica em "Atualizar" no portal.
//   O LOGIN e o nível de cada pessoa NUNCA ficam na memória: são lidos da aba LOGIN a cada pedido.
// =====================================================================
var MEM_SEGUNDOS = 180;
function memVersao_() {
  try {
    var cache = CacheService.getScriptCache(), v = cache.get('mem_ver');
    if (!v) { v = String(Date.now()); cache.put('mem_ver', v, 21600); }
    return v;
  } catch (erro) { return ''; }
}
// troca a "versão": tudo o que estava guardado deixa de ser encontrado
function esquecerDados_() {
  try { CacheService.getScriptCache().put('mem_ver', Date.now() + '' + Math.floor(Math.random() * 1000), 21600); } catch (erro) {}
}
// chamado por quem acabou de gravar na planilha pelo portal
function dadosMudaram_() {
  try { SpreadsheetApp.flush(); } catch (erro) {}
  esquecerDados_();
}
// edição feita à mão na planilha: esquece a memória para a mudança aparecer na próxima atualização do portal
function onEdit(e) { esquecerDados_(); }

function memLer_(nome, ver) {
  if (!ver) return null;
  try {
    var cache = CacheService.getScriptCache(), base = 'mem_' + ver + '_' + nome;
    var n = Number(cache.get(base + '_n') || 0);
    if (!n) return null;
    var chaves = [];
    for (var i = 0; i < n; i++) chaves.push(base + '_' + i);
    var partes = cache.getAll(chaves), texto = '';
    for (var j = 0; j < n; j++) { if (typeof partes[chaves[j]] !== 'string') return null; texto += partes[chaves[j]]; }
    return JSON.parse(texto);
  } catch (erro) { return null; }
}
function memGuardar_(nome, ver, valor) {
  if (!ver) return;
  try {
    var texto = JSON.stringify(valor), TAM = 30000, partes = {}, n = 0, base = 'mem_' + ver + '_' + nome;
    for (var i = 0; i < texto.length; i += TAM) partes[base + '_' + (n++)] = texto.substring(i, i + TAM);
    if (n > 60) return; // grande demais: só não guarda
    var cache = CacheService.getScriptCache();
    cache.putAll(partes, MEM_SEGUNDOS);
    cache.put(base + '_n', String(n), MEM_SEGUNDOS);
  } catch (erro) {}
}
// devolve o que está guardado; se não houver, lê de verdade e guarda. Se a leitura der erro, o erro sobe e nada é guardado.
function comMemoria_(nome, ver, ler) {
  var guardado = memLer_(nome, ver);
  if (guardado && guardado.ok) return guardado.v;
  var valor = ler();
  memGuardar_(nome, ver, { ok: true, v: valor });
  return valor;
}

// linhas da BASE DE ACESSOS já limpas: [setor, departamento, título, link, nível, imagem] (posição 0 = linha 2 da planilha)
function lerLinhasBase_() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
  if (!aba) return [];
  var faixa = aba.getDataRange(), dados = faixa.getValues(), linhas = [];
  var formulas = faixa.getFormulas(); // para ler =IMAGE("...") da coluna da imagem
  for (var i = 1; i < dados.length; i++) {
    // nível do link: só um número vale (vazio = todos veem; texto ou data por engano NÃO vira nível 1)
    var nivelBruto = dados[i][4];
    var nivelLinha = (typeof nivelBruto === 'number' && isFinite(nivelBruto)) ? Math.floor(nivelBruto)
                   : /^\s*\d+\s*$/.test((nivelBruto || '').toString()) ? parseInt(nivelBruto, 10) : 9999;
    linhas.push([
      dados[i][0] ? dados[i][0].toString().trim() : "",
      dados[i][1] ? dados[i][1].toString().trim() : "",
      dados[i][2] ? dados[i][2].toString().trim() : "",
      dados[i][3] ? dados[i][3].toString().trim() : "",
      nivelLinha,
      lerImagemCelula_(dados[i][COL_ACESSOS_IMAGEM], formulas[i][COL_ACESSOS_IMAGEM]) || '' // coluna I (opcional)
    ]);
  }
  return linhas;
}

// pessoas da aba ORGANOGRAMA (colunas A a F), já com o endereço da foto
function lerOrganogramaPortal_() {
  var organograma = [];
  var abaOrga = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("ORGANOGRAMA");
  if (!abaOrga) return organograma;
  var dadosOrga = abaOrga.getDataRange().getValues();
  var fotos = dadosOrga.length > 1 ? lerFotosOrganograma_() : [];
  for (var j = 1; j < dadosOrga.length; j++) {
    var setorOrga = dadosOrga[j][0] ? dadosOrga[j][0].toString().trim() : ""; // Coluna A
    var nomeOrga = dadosOrga[j][1] ? dadosOrga[j][1].toString().trim() : "";  // Coluna B
    var funcaoOrga = dadosOrga[j][2] ? dadosOrga[j][2].toString().trim() : "";// Coluna C
    var nivelOrga = parseInt(dadosOrga[j][3], 10);                            // Coluna D
    var contatoOrga = dadosOrga[j][4] ? dadosOrga[j][4].toString().trim() : ""; // Coluna E (CONTATO)
    var fotoOrga = dadosOrga[j][5] ? dadosOrga[j][5].toString().trim() : "";   // Coluna F (FOTO, opcional)
    if (isNaN(nivelOrga)) nivelOrga = 1;
    if (setorOrga && nomeOrga) {
      var idFoto = acharFoto_(nomeOrga, fotoOrga, fotos);
      organograma.push({
        setor: setorOrga, nome: nomeOrga, funcao: funcaoOrga, nivel: nivelOrga, contato: contatoOrga,
        foto: idFoto ? 'https://lh3.googleusercontent.com/d/' + idFoto + '=w200' : ''
      });
    }
  }
  return organograma;
}

// junta os dados do portal à resposta do login (uma viagem só ao servidor); se falhar, o portal busca depois como antes
function comDados_(sessao, linha) {
  try { sessao.dados = dadosDoPortal_(linha, sessao.nivelAcesso); } catch (erro) { Logger.log('Dados não foram junto com o login: ' + erro.message); }
  return sessao;
}

// semMemoria = true (botão "Atualizar" do portal): esquece a memória rápida e relê a planilha
function getDadosAcessos(nivelUsuario, token, semMemoria) {
  // O nível vem SEMPRE da aba LOGIN, pelo passe assinado: o navegador não consegue pedir um nível que não tem.
  // Passe vencido ou inválido: nada é entregue e o portal pede para entrar de novo.
  // (Só sem SSO_CHAVE configurada vale o nível enviado, para o portal não parar — configure a chave.)
  var linhaLogin = loginDoPasse_(token);
  if (!linhaLogin && ssoConfigurado_()) return { sessaoExpirada: true, acessos: [], organograma: [] };
  if (semMemoria === true && linhaLogin) esquecerDados_();
  return dadosDoPortal_(linhaLogin, nivelUsuario);
}

// linhaLogin = linha da aba LOGIN de quem está pedindo (lida agora, nunca da memória rápida)
function dadosDoPortal_(linhaLogin, nivelUsuario) {
  var dadosCompletos = [];
  var caixasVazias = [];
  var nivel = linhaLogin ? lerNivel_(linhaLogin.nivel) : lerNivel_(nivelUsuario);
  var ver = memVersao_();

  // ACESSO POR PERFIL (quando existe a aba PERFIS): quem decide o que a pessoa vê são o perfil e as exceções dela,
  // não mais o nível do link. Sem login válido, nada é entregue.
  var regrasAcesso = comMemoria_('regras', ver, lerRegrasAcesso_); // se a leitura falhar, o erro sobe e nada é entregue (nunca cai no modo antigo por engano)
  if (regrasAcesso && !linhaLogin) return { sessaoExpirada: true, acessos: [], organograma: [] };
  var podeVer = regrasAcesso ? filtroPorPerfil_(regrasAcesso, linhaLogin.nome, ehAdm_(linhaLogin)) : null;

  // PARA O ADM: marca os links que SÓ ele vê (nenhum perfil e nenhuma exceção libera) — aparecem com "🔒 Só ADM" no portal
  var souAdm = ehAdm_(linhaLogin), regrasQueLiberam = null;
  if (souAdm && regrasAcesso) {
    regrasQueLiberam = [];
    regrasAcesso.nomes.forEach(function (n) { regrasQueLiberam = regrasQueLiberam.concat(regrasAcesso.perfis[normChave_(n)].regras); });
    Object.keys(regrasAcesso.excecoes).forEach(function (u) {
      regrasAcesso.excecoes[u].forEach(function (x) { if (x.libera) regrasQueLiberam.push(x); });
    });
  }
  // PARA O ADM: quais perfis veem cada link (lista de posições em resposta.perfisNomes), para a etiqueta "quem vê" dos cartões
  var perfisEmOrdem = (souAdm && regrasAcesso) ? regrasAcesso.nomes.map(function (n) { return regrasAcesso.perfis[normChave_(n)]; }) : null;
  var perfisQueVeem = function (s, d, t) {
    if (!perfisEmOrdem) return undefined;
    var lista = [];
    for (var p = 0; p < perfisEmOrdem.length; p++) {
      var rs = perfisEmOrdem[p].regras;
      for (var r = 0; r < rs.length; r++) if (pesoDaRegra_(rs[r], s, d, t)) { lista.push(p); break; }
    }
    return lista;
  };
  var soAdmVe = function (s, d, t, nivelLinha) {
    if (!souAdm) return false;
    if (!regrasQueLiberam) return nivelLinha <= NIVEL_ADM; // modo de níveis: link com nível 0
    for (var r = 0; r < regrasQueLiberam.length; r++) if (pesoDaRegra_(regrasQueLiberam[r], s, d, t)) return false;
    return true;
  };

  var linhasBase = comMemoria_('base', ver, lerLinhasBase_);
  for (var i = 0; i < linhasBase.length; i++) {
    var setor = linhasBase[i][0], depto = linhasBase[i][1], titulo = linhasBase[i][2], link = linhasBase[i][3];
    var nivelLinha = linhasBase[i][4], numeroDaLinha = i + 2; // nº da linha na planilha (usado pelo ADM para editar)

    // CAIXA VAZIA (setor, ou setor + departamento, ainda sem link): só o ADM recebe, para poder montar o processo novo
    if (souAdm && setor && !titulo && !link) { caixasVazias.push({ setor: setor, depto: depto, linha: numeroDaLinha }); continue; }

    var visivel = podeVer ? podeVer(normChave_(setor), normChave_(depto), normChave_(titulo)) : nivelLinha >= nivel;
    if (setor && depto && titulo && visivel) {
      dadosCompletos.push({
        setor: setor,
        depto: depto,
        titulo: titulo,
        link: link || "#",
        nivel: nivelLinha,
        linha: numeroDaLinha,
        soAdm: soAdmVe(normChave_(setor), normChave_(depto), normChave_(titulo), nivelLinha) || undefined, // só vai para o ADM
        pv: perfisQueVeem(normChave_(setor), normChave_(depto), normChave_(titulo)), // só vai para o ADM: perfis que veem
        imagem: linhasBase[i][5] || '' // coluna I (opcional)
      });
    }
  }

  var organograma = comMemoria_('organograma', ver, lerOrganogramaPortal_);

  var resposta = { acessos: dadosCompletos, organograma: organograma };
  // arrumação da tela inicial feita pelo ADM (ordem e tamanho das caixas); vale para todos
  try { resposta.layoutInicial = comMemoria_('layout', ver, lerLayoutInicial_); } catch (erro) { resposta.layoutInicial = []; }

  // Favoritos de quem está logado (o usuário vem do passe assinado, nunca de um nome enviado pelo navegador).
  // Aproveita para renovar o passe: com o portal aberto o dia todo, ele não vence no meio do expediente.
  if (linhaLogin) {
    resposta.favoritos = lerFavoritos_(linhaLogin.nome);
    resposta.adm = ehAdm_(linhaLogin);
    marcarOnline_(linhaLogin.nome); // conta como "online" desde já (botão "Online" do ADM)
    if (resposta.adm) resposta.caixasVazias = caixasVazias; // setores/departamentos criados e ainda sem link
    if (resposta.adm) resposta.acessoPorPerfil = !!regrasAcesso; // a tela 👥 do ADM mostra se o modo novo está ligado
    if (resposta.adm && regrasAcesso) resposta.perfisNomes = regrasAcesso.nomes; // nomes para a etiqueta "quem vê" dos cartões
    // o ADM vê no menu quantos chamados estão sem resolver
    if (resposta.adm) {
      try { resposta.chamadosAbertos = contarChamadosPendentes_(); } catch (erro) {}
    }
    try { resposta.token = gerarTokenSSO_(linhaLogin.nome); } catch (erro) {}
  }
  return resposta;
}

// =====================================================================
// FAVORITOS (por usuário, na aba "FAVORITOS")
//   A = USUÁRIO · B = LINK · C = TÍTULO · D = DATA
// A aba é criada sozinha quando alguém marca a primeira estrela.
// O portal mostra só os favoritos que ainda existem na BASE DE ACESSOS e que o nível da pessoa permite ver.
// =====================================================================
var ABA_FAVORITOS = 'FAVORITOS';
var MAX_FAVORITOS = 60;

function abaFavoritos_(criar) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(ABA_FAVORITOS);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_FAVORITOS);
    aba.appendRow(['USUÁRIO', 'LINK', 'TÍTULO', 'DATA']);
    aba.getRange('A1:D1').setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

// links favoritos do usuário, na ordem em que foram marcados
function lerFavoritos_(usuario) {
  var aba = abaFavoritos_(false);
  if (!aba) return [];
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(usuario);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0] || normalizarUsuario(dados[i][0]) !== usuarioBusca) continue;
    var link = (dados[i][1] || '').toString().trim();
    if (link && lista.indexOf(link) === -1) lista.push(link);
  }
  return lista;
}

// =====================================================================
// CHAMADOS DO PORTAL (sugestões, observações e problemas)
//   Qualquer pessoa logada abre um chamado e acompanha os SEUS chamados e as respostas.
//   Só o ADM (nível 0 na aba LOGIN) vê todos os chamados, responde e muda o status.
//   Aba "CHAMADOS PORTAL":     A ID · B ABERTO EM · C USUÁRIO · D TIPO · E ASSUNTO · F DESCRIÇÃO · G STATUS · H ATUALIZADO EM · I ATUALIZADO POR · J PORTAL
//   J PORTAL = sobre qual portal é o chamado (o título do link aberto pelo portal principal); vazio = o próprio portal principal.
//   Aba "CHAMADOS RESPOSTAS":  A ID · B DATA · C RESPONDIDO POR · D MENSAGEM
//   As duas abas são criadas sozinhas no primeiro chamado.
// =====================================================================
var ABA_CHAMADOS = 'CHAMADOS PORTAL';
var ABA_CHAMADOS_RESPOSTAS = 'CHAMADOS RESPOSTAS';
var TIPOS_CHAMADO = ['Sugestão', 'Observação', 'Problema no portal'];
var STATUS_CHAMADO = ['ABERTO', 'EM ANDAMENTO', 'RESOLVIDO'];

// linhaLogin = linha da aba LOGIN ({ nome, nivel }). Quem responde chamados é o ADM.
function ehResponsavelChamados_(linhaLogin) {
  return ehAdm_(linhaLogin);
}

// pessoa logada, pelo passe assinado (nunca por um nome enviado pelo navegador)
function loginDoPasse_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  return usuario ? buscarUsuarioLogin_(usuario) : null;
}

function abaChamados_(criar) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(ABA_CHAMADOS);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_CHAMADOS);
    aba.appendRow(['ID', 'ABERTO EM', 'USUÁRIO', 'TIPO', 'ASSUNTO', 'DESCRIÇÃO', 'STATUS', 'ATUALIZADO EM', 'ATUALIZADO POR', 'PORTAL']);
    aba.getRange('A1:J1').setFontWeight('bold');
    aba.setFrozenRows(1);
    aba.getRange('G2:G').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(STATUS_CHAMADO, true).setAllowInvalid(false).build());
  } else if (aba && criar) {
    // aba criada antes de existir a coluna PORTAL: só ganha o título da coluna J (os chamados antigos ficam como estão)
    try {
      if (aba.getMaxColumns() < 10) aba.insertColumnsAfter(aba.getMaxColumns(), 10 - aba.getMaxColumns());
      if (!aba.getRange(1, 10).getValue()) aba.getRange(1, 10).setValue('PORTAL').setFontWeight('bold');
    } catch (erro) {}
  }
  return aba;
}

function abaRespostasChamados_(criar) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(ABA_CHAMADOS_RESPOSTAS);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_CHAMADOS_RESPOSTAS);
    aba.appendRow(['ID', 'DATA', 'RESPONDIDO POR', 'MENSAGEM']);
    aba.getRange('A1:D1').setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

// datas voltam da planilha como Date, que o google.script.run não consegue entregar ao navegador: vira texto
function textoData_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, fuso_(), 'dd/MM/yyyy HH:mm');
  return (valor === null || valor === undefined) ? '' : valor.toString();
}

function statusChamado_(valor) {
  var s = statusPedido_(valor);
  return STATUS_CHAMADO.indexOf(s) !== -1 ? s : 'ABERTO';
}

function contarChamadosPendentes_() {
  var aba = abaChamados_(false);
  if (!aba) return 0;
  var dados = aba.getDataRange().getValues(), n = 0;
  for (var i = 1; i < dados.length; i++) if (dados[i][0] && statusChamado_(dados[i][6]) !== 'RESOLVIDO') n++;
  return n;
}

// Chamada pelo formulário "Novo chamado"
// portal = sobre qual portal é o chamado (título do link); vazio = o próprio portal principal
function abrirChamado(token, tipo, assunto, descricao, portal) {
  var linhaLogin = loginDoPasse_(token);
  if (!linhaLogin) return { sucesso: false, mensagem: "Sua sessão expirou. Saia e entre de novo para abrir o chamado." };

  tipo = TIPOS_CHAMADO.indexOf(tipo) !== -1 ? tipo : TIPOS_CHAMADO[0];
  assunto = (assunto || '').toString().trim();
  descricao = (descricao || '').toString().trim();
  if (!assunto) return { sucesso: false, mensagem: "Escreva o assunto." };
  if (!descricao) return { sucesso: false, mensagem: "Descreva a sugestão ou observação." };
  if (assunto.length > 120) return { sucesso: false, mensagem: "O assunto pode ter até 120 letras." };
  if (descricao.length > 3000) return { sucesso: false, mensagem: "A descrição pode ter até 3000 letras." };
  portal = (portal || '').toString().replace(/\s+/g, ' ').trim().substring(0, 120);

  // limite de 10 chamados por hora por pessoa (evita envio repetido por engano ou abuso)
  var cache = null, chaveLimite = 'chamados_' + Utilities.base64EncodeWebSafe(normalizarUsuario(linhaLogin.nome)).substring(0, 200);
  try { cache = CacheService.getScriptCache(); } catch (erro) {}
  var abertosNaHora = cache ? Number(cache.get(chaveLimite) || 0) : 0;
  if (abertosNaHora >= 10) return { sucesso: false, mensagem: "Você já abriu 10 chamados na última hora. Tente mais tarde." };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = abaChamados_(true);
    abaRespostasChamados_(true);
    // próximo número: o maior que já existe + 1 (linha apagada na planilha não faz repetir número)
    var ids = aba.getRange(1, 1, aba.getLastRow(), 1).getValues(), maior = 0;
    ids.forEach(function (r) { var m = (r[0] || '').toString().match(/^CH-(\d+)$/); if (m) maior = Math.max(maior, Number(m[1])); });
    var id = 'CH-' + ('000' + (maior + 1)).slice(-4);
    var agora = agoraTexto_();
    aba.appendRow([id, agora, textoSeguro_(linhaLogin.nome), tipo, textoSeguro_(assunto), textoSeguro_(descricao), 'ABERTO', agora, textoSeguro_(linhaLogin.nome), textoSeguro_(portal)]);
    SpreadsheetApp.flush();
    if (cache) { try { cache.put(chaveLimite, String(abertosNaHora + 1), 3600); } catch (erro) {} }
    return { sucesso: true, mensagem: "Chamado " + id + " aberto. Você acompanha a resposta aqui mesmo.", id: id };
  } finally {
    trava.releaseLock();
  }
}

// Lista para a tela de chamados: responsáveis recebem todos; os demais, só os próprios
function listarChamados(token) {
  var linhaLogin = loginDoPasse_(token);
  if (!linhaLogin) return { sucesso: false, mensagem: "Sua sessão expirou. Saia e entre de novo." };
  var responsavel = ehResponsavelChamados_(linhaLogin);
  var eu = normalizarUsuario(linhaLogin.nome);

  var chamados = [], porId = {};
  var aba = abaChamados_(false);
  if (aba) {
    var dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      var r = dados[i];
      if (!r[0]) continue;
      if (!responsavel && normalizarUsuario(r[2] || '') !== eu) continue;
      var c = {
        id: r[0].toString(), abertoEm: textoData_(r[1]), usuario: (r[2] || '').toString(), tipo: (r[3] || '').toString(),
        assunto: (r[4] || '').toString(), descricao: (r[5] || '').toString(), status: statusChamado_(r[6]),
        atualizadoEm: textoData_(r[7]), portal: (r[9] || '').toString().trim(), respostas: []
      };
      chamados.push(c);
      porId[c.id] = c;
    }
  }
  var abaResp = abaRespostasChamados_(false);
  if (abaResp && chamados.length) {
    var resp = abaResp.getDataRange().getValues();
    for (var j = 1; j < resp.length; j++) {
      var alvo = porId[(resp[j][0] || '').toString()];
      if (alvo) alvo.respostas.push({ data: textoData_(resp[j][1]), usuario: (resp[j][2] || '').toString(), mensagem: (resp[j][3] || '').toString() });
    }
  }
  chamados.reverse(); // mais novos primeiro
  return { sucesso: true, responsavel: responsavel, tipos: TIPOS_CHAMADO, status: STATUS_CHAMADO, chamados: chamados };
}

// Só responsáveis: grava a resposta (opcional) e o novo status
function responderChamado(token, id, mensagem, novoStatus) {
  var linhaLogin = loginDoPasse_(token);
  if (!linhaLogin) return { sucesso: false, mensagem: "Sua sessão expirou. Saia e entre de novo." };
  if (!ehResponsavelChamados_(linhaLogin)) return { sucesso: false, mensagem: "Só o ADM pode responder chamados." };

  id = (id || '').toString().trim();
  mensagem = (mensagem || '').toString().trim();
  if (mensagem.length > 3000) return { sucesso: false, mensagem: "A resposta pode ter até 3000 letras." };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = abaChamados_(false);
    var dados = aba ? aba.getDataRange().getValues() : [];
    var linha = 0;
    for (var i = 1; i < dados.length; i++) if ((dados[i][0] || '').toString() === id) { linha = i + 1; break; }
    if (!linha) return { sucesso: false, mensagem: "Chamado " + id + " não encontrado." };

    var statusAtual = statusChamado_(dados[linha - 1][6]);
    var status = STATUS_CHAMADO.indexOf(novoStatus) !== -1 ? novoStatus : statusAtual;
    if (!mensagem && status === statusAtual) return { sucesso: false, mensagem: "Escreva uma resposta ou mude o status." };

    var agora = agoraTexto_();
    if (mensagem) abaRespostasChamados_(true).appendRow([id, agora, textoSeguro_(linhaLogin.nome), textoSeguro_(mensagem)]);
    aba.getRange(linha, 7, 1, 3).setValues([[status, agora, textoSeguro_(linhaLogin.nome)]]);
    SpreadsheetApp.flush();
    return { sucesso: true, mensagem: "Chamado " + id + " atualizado." };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// ADM (nível 0 na coluna E da aba LOGIN): inclui, edita e exclui links da BASE DE ACESSOS pelo portal.
// O nível é sempre lido da aba LOGIN pelo passe assinado; o navegador não consegue se declarar ADM.
//   BASE DE ACESSOS: A SETOR · B DEPARTAMENTO · C TÍTULO · D LINK · E NÍVEL · I IMAGEM (F, G e H não são tocadas)
// =====================================================================
var NIVEL_ADM = 0;

function ehAdm_(linhaLogin) {
  return !!linhaLogin && lerNivel_(linhaLogin.nivel) === NIVEL_ADM;
}

function admDoPasse_(token) {
  var linhaLogin = loginDoPasse_(token);
  return ehAdm_(linhaLogin) ? linhaLogin : null;
}

// confere se a linha ainda é o link que o ADM abriu para editar (alguém pode ter mexido na planilha nesse meio tempo)
function linhaConfere_(aba, linha, original) {
  if (!original || !(linha >= 2) || linha > aba.getLastRow()) return false;
  var v = aba.getRange(linha, 1, 1, 4).getValues()[0];
  var t = function (x) { return (x === null || x === undefined) ? '' : x.toString().trim(); };
  var linkOriginal = (original.link === '#' ? '' : t(original.link));
  return t(v[0]) === t(original.setor) && t(v[2]) === t(original.titulo) && t(v[3]) === linkOriginal;
}

// d = { linha (vazio = novo), original: { setor, titulo, link }, setor, depto, titulo, link, nivel, imagem, imagemAlterada }
function salvarLinkBase(token, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: "Só o ADM pode editar os links." };
  d = d || {};
  var t = function (x) { return (x === null || x === undefined) ? '' : x.toString().trim(); };
  var setor = t(d.setor), depto = t(d.depto), titulo = t(d.titulo), link = t(d.link), imagem = t(d.imagem);
  if (!setor || !depto || !titulo) return { sucesso: false, mensagem: "Preencha setor, departamento e título." };
  if (link && !/^https?:\/\//i.test(link)) return { sucesso: false, mensagem: "O link precisa começar com http:// ou https://" };
  var gravarImagem = !d.linha || !!d.imagemAlterada;
  if (gravarImagem && imagem && !/^https?:\/\//i.test(imagem)) return { sucesso: false, mensagem: "A imagem precisa ser um link (http:// ou https://)." };
  var nivelTexto = t(d.nivel);
  if (nivelTexto && !/^\d+$/.test(nivelTexto)) return { sucesso: false, mensagem: "O nível precisa ser um número (ou vazio para todos)." };
  var nivel = nivelTexto ? Number(nivelTexto) : '';

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
    if (!aba) return { sucesso: false, mensagem: "Aba 'BASE DE ACESSOS' não encontrada." };
    var linha = Number(d.linha) || 0;
    if (linha) {
      if (!linhaConfere_(aba, linha, d.original)) return { sucesso: false, mensagem: "Esse link mudou na planilha enquanto você editava. Clique em Atualizar e tente de novo." };
    } else {
      // se o setor/departamento foi criado como caixa vazia, o primeiro link ocupa a linha dela
      linha = linhaDaCaixaVazia_(aba, setor, depto) || (aba.getLastRow() + 1);
    }
    // como o link se chamava antes (para as regras de acesso acompanharem uma troca de nome)
    var antigo = null;
    if (d.linha) {
      var va = aba.getRange(linha, 1, 1, 3).getValues()[0];
      antigo = { s: normChave_(va[0]), d: normChave_(va[1]), t: normChave_(va[2]) };
    }
    // sem d.nivel (acesso por perfil ativo: o campo nem aparece) o nível que já estava na planilha fica como está
    if (d.nivel === undefined || d.nivel === null) {
      aba.getRange(linha, 1, 1, 4).setValues([[textoSeguro_(setor), textoSeguro_(depto), textoSeguro_(titulo), textoSeguro_(link)]]);
    } else {
      aba.getRange(linha, 1, 1, 5).setValues([[textoSeguro_(setor), textoSeguro_(depto), textoSeguro_(titulo), textoSeguro_(link), nivel]]);
    }
    // a imagem só é regravada se o ADM mexeu nela (a célula pode ter uma imagem colada ou uma fórmula)
    if (gravarImagem) aba.getRange(linha, COL_ACESSOS_IMAGEM + 1).setValue(textoSeguro_(imagem));
    // acesso por perfil: regras acompanham a troca de nome e o link é liberado para os perfis escolhidos na janela
    var avisoRegras = '';
    try {
      ajustarRegrasDoLink_(antigo, { setor: setor, depto: depto, titulo: titulo }, Array.isArray(d.perfis) ? d.perfis : null);
    } catch (erro) {
      avisoRegras = " Mas não consegui atualizar os perfis: confira em 👥 Usuários e acessos.";
    }
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: (d.linha ? "Link atualizado." : "Link incluído.") + avisoRegras };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// CAIXAS VAZIAS (ADM): criar um SETOR ou um DEPARTAMENTO pelo portal antes de existir qualquer link dentro.
//   Na BASE DE ACESSOS a caixa vazia é uma linha só com o SETOR (ou SETOR + DEPARTAMENTO) e sem título/link.
//   Só o ADM enxerga caixa vazia. Quando o primeiro link é incluído nela, ele ocupa essa mesma linha.
// =====================================================================
function linhasDaBase_(aba) {
  var ultima = aba.getLastRow();
  return ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 4).getValues();
}

// linha (nº na planilha) de uma caixa vazia que sirva para este setor/departamento; 0 se não houver
function linhaDaCaixaVazia_(aba, setor, depto) {
  var dados = linhasDaBase_(aba), s = normChave_(setor), d = normChave_(depto), soSetor = 0;
  for (var i = 0; i < dados.length; i++) {
    if (textoCelula_(dados[i][2]) || textoCelula_(dados[i][3])) continue;      // tem título ou link: não é caixa vazia
    if (normChave_(dados[i][0]) !== s) continue;
    var dl = normChave_(dados[i][1]);
    if (dl && dl === d) return i + 2;                                           // mesma caixa de departamento
    if (!dl && !soSetor) soSetor = i + 2;                                       // caixa só do setor
  }
  return soSetor;
}

// d = { setor, depto }  (depto vazio = criar só o setor)
function criarCaixaBase(token, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: "Só o ADM pode criar caixas." };
  d = d || {};
  var t = function (x) { return (x === null || x === undefined) ? '' : x.toString().trim(); };
  var setor = t(d.setor), depto = t(d.depto);
  if (!setor) return { sucesso: false, mensagem: "Escreva o nome do setor." };
  if (setor.length > 120 || depto.length > 120) return { sucesso: false, mensagem: "Nome muito comprido (até 120 letras)." };
  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
    if (!aba) return { sucesso: false, mensagem: "Aba 'BASE DE ACESSOS' não encontrada." };
    var dados = linhasDaBase_(aba), s = normChave_(setor), dp = normChave_(depto), nomeSetor = setor;
    for (var i = 0; i < dados.length; i++) {
      if (normChave_(dados[i][0]) !== s) continue;
      nomeSetor = textoCelula_(dados[i][0]) || nomeSetor;   // usa o nome do setor do jeito que já está na planilha
      if (!depto) return { sucesso: false, mensagem: "Já existe um setor com esse nome." };
      if (normChave_(dados[i][1]) === dp) return { sucesso: false, mensagem: "Esse setor já tem um departamento com esse nome." };
    }
    if (depto) {
      // o setor era uma caixa vazia: o departamento ocupa a linha dela
      var linhaSetor = linhaDaCaixaVazia_(aba, setor, '');
      if (linhaSetor) aba.getRange(linhaSetor, 2).setValue(textoSeguro_(depto));
      else aba.getRange(aba.getLastRow() + 1, 1, 1, 2).setValues([[textoSeguro_(nomeSetor), textoSeguro_(depto)]]);
    } else {
      aba.getRange(aba.getLastRow() + 1, 1).setValue(textoSeguro_(setor));
    }
    SpreadsheetApp.flush();
    dadosMudaram_(); return { sucesso: true, mensagem: depto ? "Departamento criado. Agora inclua os links dele." : "Setor criado. Agora crie os departamentos dele." };
  } finally {
    trava.releaseLock();
  }
}

// exclui uma caixa VAZIA (nunca uma linha que tenha título ou link). d = { setor, depto } como o portal mostrava.
function excluirCaixaBase(token, linha, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: "Só o ADM pode excluir caixas." };
  d = d || {};
  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
    linha = Number(linha) || 0;
    var mudou = { sucesso: false, mensagem: "Essa caixa mudou na planilha. Clique em Atualizar e tente de novo." };
    if (!aba || !(linha >= 2) || linha > aba.getLastRow()) return mudou;
    var v = aba.getRange(linha, 1, 1, 4).getValues()[0];
    if (textoCelula_(v[2]) || textoCelula_(v[3])) return mudou;                                  // virou link: não apaga
    if (normChave_(v[0]) !== normChave_(d.setor) || normChave_(v[1]) !== normChave_(d.depto)) return mudou;
    // departamento vazio que é a ÚNICA linha do setor: apaga só o departamento, para o setor não sumir junto
    var dados = linhasDaBase_(aba), outras = 0;
    for (var i = 0; i < dados.length; i++) if (i + 2 !== linha && normChave_(dados[i][0]) === normChave_(v[0])) outras++;
    if (textoCelula_(v[1]) && !outras) aba.getRange(linha, 2).setValue('');
    else aba.deleteRow(linha);
    SpreadsheetApp.flush();
    dadosMudaram_(); return { sucesso: true, mensagem: "Caixa excluída." };
  } finally {
    trava.releaseLock();
  }
}

function excluirLinkBase(token, linha, original) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: "Só o ADM pode excluir links." };
  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
    linha = Number(linha) || 0;
    if (!aba || !linhaConfere_(aba, linha, original)) return { sucesso: false, mensagem: "Esse link mudou na planilha. Clique em Atualizar e tente de novo." };
    var ve = aba.getRange(linha, 1, 1, 3).getValues()[0];
    aba.deleteRow(linha);
    try { removerRegrasDoLink_({ s: normChave_(ve[0]), d: normChave_(ve[1]), t: normChave_(ve[2]) }); } catch (erro) {}
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: "Link excluído." };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// ARRUMAÇÃO DA TELA INICIAL (só o ADM salva; vale para todos)
//   Aba "LAYOUT TELA INICIAL": A CAIXA · B ORDEM · C LARGURA (1 a 4) · D ALTURA (1 ou 2) · E SALVO EM · F SALVO POR
//   CAIXA é a chave que o portal dá a cada caixa: "n3" = caixas cujo título começa com 3; "tTITULO" = pelo título.
//   Largura/altura vazias = tamanho automático (o portal divide a tela pela quantidade de caixas).
//   A aba é criada sozinha na primeira vez que o ADM salva. Apagar a aba volta tudo ao automático.
// =====================================================================
var ABA_LAYOUT_INICIAL = 'LAYOUT TELA INICIAL';

function lerLayoutInicial_() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_LAYOUT_INICIAL);
  if (!aba) return [];
  var dados = aba.getDataRange().getValues(), lista = [];
  for (var i = 1; i < dados.length; i++) {
    var chave = (dados[i][0] || '').toString().trim();
    if (!chave) continue;
    var l = Number(dados[i][2]), a = Number(dados[i][3]);
    lista.push({
      chave: chave,
      ordem: Number(dados[i][1]) || (i),
      largura: (l >= 1 && l <= 4) ? Math.floor(l) : 0,
      altura: (a >= 1 && a <= 2) ? Math.floor(a) : 0
    });
  }
  lista.sort(function (x, y) { return x.ordem - y.ordem; });
  return lista.map(function (x) { return { chave: x.chave, largura: x.largura, altura: x.altura }; });
}

// lista = [{ chave, largura, altura }, ...] na ordem em que as caixas devem aparecer
function salvarLayoutInicial(token, lista) {
  var adm = admDoPasse_(token);
  if (!adm) return { sucesso: false, mensagem: "Só o ADM pode organizar a tela inicial." };
  if (!Array.isArray(lista) || !lista.length || lista.length > 40) return { sucesso: false, mensagem: "Arrumação inválida. Clique em Atualizar e tente de novo." };

  var linhas = [], vistas = {}, agora = agoraTexto_();
  for (var i = 0; i < lista.length; i++) {
    var item = lista[i] || {};
    var chave = (item.chave || '').toString().trim();
    if (!chave || chave.length > 200 || !/^[nt]/.test(chave) || vistas[chave]) return { sucesso: false, mensagem: "Arrumação inválida. Clique em Atualizar e tente de novo." };
    vistas[chave] = true;
    var l = Number(item.largura) || 0, a = Number(item.altura) || 0;
    var temTamanho = l >= 1 && l <= 4 && a >= 1 && a <= 2;
    linhas.push([textoSeguro_(chave), i + 1, temTamanho ? Math.floor(l) : '', temTamanho ? Math.floor(a) : '', agora, textoSeguro_(adm.nome)]);
  }

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var planilha = SpreadsheetApp.getActiveSpreadsheet();
    var aba = planilha.getSheetByName(ABA_LAYOUT_INICIAL);
    if (!aba) {
      aba = planilha.insertSheet(ABA_LAYOUT_INICIAL);
      aba.appendRow(['CAIXA', 'ORDEM', 'LARGURA', 'ALTURA', 'SALVO EM', 'SALVO POR']);
      aba.getRange('A1:F1').setFontWeight('bold');
      aba.setFrozenRows(1);
    }
    var ultima = aba.getLastRow();
    if (ultima > 1) aba.getRange(2, 1, ultima - 1, 6).clearContent();
    aba.getRange(2, 1, linhas.length, 6).setValues(linhas);
    SpreadsheetApp.flush();
    dadosMudaram_(); return { sucesso: true, mensagem: "Tela inicial salva. Vale para todos na próxima atualização do portal." };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// ACESSO POR PERFIL COM EXCEÇÕES (substitui o nível numérico dos links)
//   Vale quando existe a aba "PERFIS" (criada pelo botão "Ativar acesso por perfil", na tela 👥 do ADM).
//   Sem essa aba, o portal continua no modo antigo (nível do link × nível do usuário). Apagar/renomear a aba PERFIS
//   volta ao modo antigo na hora.
//
//   Aba "PERFIS":              A PERFIL · B SETOR · C DEPARTAMENTO · D TÍTULO
//       só SETOR preenchido = o setor inteiro (inclusive links que entrarem depois);
//       SETOR + DEPARTAMENTO = o departamento inteiro; os três = um link só.
//   Aba "USUARIOS PERFIL":     A USUÁRIO · B PERFIL      (os usuários continuam vindo da aba LOGIN, que NÃO é alterada)
//   Aba "ACESSOS POR USUARIO": A USUÁRIO · B REGRA (LIBERA ou BLOQUEIA) · C SETOR · D DEPARTAMENTO · E TÍTULO
//       exceção da pessoa: vale por cima do perfil; a mais específica ganha (link > departamento > setor)
//       e, empatando, BLOQUEIA ganha.
//   O que não estiver liberado por perfil nem por exceção NÃO aparece (setor novo nasce invisível). O ADM (nível 0) vê tudo.
// =====================================================================
var ABA_PERFIS = 'PERFIS';
var ABA_USUARIOS_PERFIL = 'USUARIOS PERFIL';
var ABA_EXCECOES = 'ACESSOS POR USUARIO';

// texto para comparar setor/departamento/título: sem espaços sobrando e em maiúsculas
function normChave_(x) {
  return (x === null || x === undefined ? '' : x).toString().replace(/\s+/g, ' ').trim().toUpperCase();
}

function textoCelula_(x) {
  return (x === null || x === undefined ? '' : x).toString().replace(/\s+/g, ' ').trim();
}

// Lê as três abas. Devolve null quando o acesso por perfil não está ativo (não existe a aba PERFIS).
function lerRegrasAcesso_() {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var abaPerfis = planilha.getSheetByName(ABA_PERFIS);
  if (!abaPerfis) return null;
  var r = { perfis: {}, nomes: [], usuarios: {}, setores: {}, excecoes: {} };
  var regra = function (s, d, t) { return { setor: textoCelula_(s), depto: textoCelula_(d), titulo: textoCelula_(t), s: normChave_(s), d: normChave_(d), t: normChave_(t) }; };

  var dados = abaPerfis.getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) {
    var nome = textoCelula_(dados[i][0]);
    if (!nome) continue;
    var chave = normChave_(nome);
    if (!r.perfis[chave]) { r.perfis[chave] = { nome: nome, regras: [] }; r.nomes.push(nome); }
    if (textoCelula_(dados[i][1])) r.perfis[chave].regras.push(regra(dados[i][1], dados[i][2], dados[i][3]));
  }

  var abaUsuarios = planilha.getSheetByName(ABA_USUARIOS_PERFIL);
  if (abaUsuarios) {
    var du = abaUsuarios.getDataRange().getValues();
    for (var u = 1; u < du.length; u++) {
      if (!du[u][0]) continue;
      if (textoCelula_(du[u][1])) r.usuarios[normalizarUsuario(du[u][0])] = normChave_(du[u][1]);
      if (textoCelula_(du[u][2])) r.setores[normalizarUsuario(du[u][0])] = textoCelula_(du[u][2]); // coluna C: setor atribuído pelo ADM
    }
  }

  var abaExc = planilha.getSheetByName(ABA_EXCECOES);
  if (abaExc) {
    var de = abaExc.getDataRange().getValues();
    for (var e = 1; e < de.length; e++) {
      if (!de[e][0] || !textoCelula_(de[e][2])) continue;
      var quem = normalizarUsuario(de[e][0]);
      var ex = regra(de[e][2], de[e][3], de[e][4]);
      ex.libera = statusPedido_(de[e][1]) !== 'BLOQUEIA';
      (r.excecoes[quem] = r.excecoes[quem] || []).push(ex);
    }
  }
  return r;
}

// a regra cobre o item? devolve o "peso": 3 = link, 2 = departamento, 1 = setor, 0 = não cobre
function pesoDaRegra_(regra, s, d, t) {
  if (regra.s !== s) return 0;
  if (regra.d && regra.d !== d) return 0;
  if (regra.t && (regra.t !== t || !regra.d)) return 0;
  return regra.t ? 3 : regra.d ? 2 : 1;
}

// Devolve a função que diz se ESTA pessoa vê um item (setor, departamento, título já normalizados)
function filtroPorPerfil_(regras, usuario, ehAdm) {
  if (ehAdm) return function () { return true; };
  var quem = normalizarUsuario(usuario);
  var perfil = regras.perfis[regras.usuarios[quem] || ''];
  var doPerfil = perfil ? perfil.regras : [];
  var excecoes = regras.excecoes[quem] || [];
  return function (s, d, t) {
    var melhor = 0, libera = false;
    for (var i = 0; i < excecoes.length; i++) {
      var p = pesoDaRegra_(excecoes[i], s, d, t);
      if (!p) continue;
      if (p > melhor || (p === melhor && !excecoes[i].libera)) { melhor = p; libera = excecoes[i].libera; }
    }
    if (melhor) return libera;
    for (var k = 0; k < doPerfil.length; k++) if (pesoDaRegra_(doPerfil[k], s, d, t)) return true;
    return false;
  };
}

// todos os usuários da aba LOGIN (a aba vem de outra base: aqui ela só é lida)
function listarUsuariosLogin_() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LOGIN');
  if (!aba) return [];
  var dados = aba.getDataRange().getValues(), lista = [], vistos = {};
  for (var i = 1; i < dados.length; i++) {
    var nome = textoCelula_(dados[i][COL_LOGIN_USUARIO]);
    var chave = normalizarUsuario(nome);
    if (!nome || vistos[chave]) continue;
    vistos[chave] = true;
    lista.push({ usuario: nome, nivel: lerNivel_(dados[i][COL_LOGIN_NIVEL]) });
  }
  return lista.concat(usuariosPortalParaLista_(vistos));
}

// acessos criados no portal, no formato da lista de usuários (portal: true; ativo: false = desativado)
function usuariosPortalParaLista_(jaVistos) {
  var lista = [];
  linhasUsuariosPortal_().forEach(function (r) {
    var chave = normalizarUsuario(r[0]);
    if (jaVistos[chave]) return; // mesmo login na aba LOGIN: vale o de lá
    jaVistos[chave] = true;
    lista.push({ usuario: r[0], nivel: 999, portal: true, ativo: r[3] === 'SIM', nomeReal: r[2] });
  });
  return lista;
}

// itens da BASE DE ACESSOS (setor, departamento, título, nível), sem repetir
function itensDaBase_() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BASE DE ACESSOS');
  if (!aba) return [];
  var dados = aba.getDataRange().getValues(), lista = [];
  for (var i = 1; i < dados.length; i++) {
    var s = textoCelula_(dados[i][0]), d = textoCelula_(dados[i][1]), t = textoCelula_(dados[i][2]);
    if (!s || !d || !t) continue;
    var bruto = dados[i][4];
    var nivel = (typeof bruto === 'number' && isFinite(bruto)) ? Math.floor(bruto) : /^\s*\d+\s*$/.test((bruto || '').toString()) ? parseInt(bruto, 10) : 9999;
    lista.push({ setor: s, depto: d, titulo: t, nivel: nivel });
  }
  return lista;
}

// regrava uma aba inteira (cria se não existir): cabeçalho + linhas
function regravarAba_(nome, cabecalho, linhas, planilhaAlvo) {
  var planilha = planilhaAlvo || SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(nome);
  if (!aba) {
    aba = planilha.insertSheet(nome);
    aba.appendRow(cabecalho);
    aba.getRange(1, 1, 1, cabecalho.length).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  var ultima = aba.getLastRow();
  aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]); // cabeçalho sempre em dia (aba criada por versão antiga ganha as colunas novas)
  if (ultima > 1) aba.getRange(2, 1, ultima - 1, Math.max(cabecalho.length, aba.getLastColumn())).clearContent();
  if (linhas.length) aba.getRange(2, 1, linhas.length, cabecalho.length).setValues(linhas);
  return aba;
}

var CAB_PERFIS = ['PERFIL', 'SETOR', 'DEPARTAMENTO', 'TÍTULO'];
var CAB_USUARIOS_PERFIL = ['USUÁRIO', 'PERFIL', 'SETOR']; // SETOR = atribuído pelo ADM no portal (vazio = o do organograma)
var CAB_EXCECOES = ['USUÁRIO', 'REGRA', 'SETOR', 'DEPARTAMENTO', 'TÍTULO'];

function linhasDosPerfis_(regras) {
  var linhas = [];
  regras.nomes.forEach(function (nome) {
    var p = regras.perfis[normChave_(nome)];
    if (!p.regras.length) linhas.push([textoSeguro_(p.nome), '', '', '']);
    p.regras.forEach(function (x) { linhas.push([textoSeguro_(p.nome), textoSeguro_(x.setor), textoSeguro_(x.depto), textoSeguro_(x.titulo)]); });
  });
  return linhas;
}

// confere e limpa uma lista de regras vinda do navegador
function regrasValidas_(lista, comLibera) {
  if (!Array.isArray(lista) || lista.length > 4000) return null;
  var saida = [], vistas = {};
  for (var i = 0; i < lista.length; i++) {
    var x = lista[i] || {};
    var s = textoCelula_(x.setor), d = textoCelula_(x.depto), t = textoCelula_(x.titulo);
    if (!s || (t && !d) || s.length > 200 || d.length > 200 || t.length > 300) return null;
    var chave = normChave_(s) + '|' + normChave_(d) + '|' + normChave_(t);
    if (vistas[chave]) continue;
    vistas[chave] = true;
    var r = { setor: s, depto: d, titulo: t, s: normChave_(s), d: normChave_(d), t: normChave_(t) };
    if (comLibera) r.libera = x.libera !== false;
    saida.push(r);
  }
  return saida;
}

function travaAcessos_() {
  var trava = LockService.getScriptLock();
  try { trava.waitLock(15000); } catch (erro) { return null; }
  return trava;
}

var MSG_SO_ADM_ACESSOS = "Só o ADM pode mexer nos acessos.";
var MSG_OCUPADO = "O portal está ocupado. Tente de novo em instantes.";

// ÚLTIMO ACESSO DE CADA PESSOA, pela aba "HISTORICO DE ACESSO" (A usuário · B data · C hora).
// Para não ficar lento, lê só as últimas 6000 linhas da aba (cada login grava uma linha).
// Devolve { usuarioNormalizado: { dia: nº do dia do último acesso, texto: 'dd/MM/yyyy HH:mm', n30: acessos nos últimos 30 dias } }.
// A HORA é lida como aparece escrita na planilha (texto), sem converter fuso: a planilha guarda "10:28:00" como hora
// e a conversão entre o fuso da planilha e o do projeto adiantava o horário mostrado na tela.
// O último acesso é a ÚLTIMA LINHA da pessoa (a aba é gravada em ordem), não a maior hora.
var HISTORICO_LINHAS_LIDAS = 6000;

// número do dia de hoje no horário do portal (dias desde 01/01/1970), para contar "hoje / ontem / há N dias" pelo calendário
function diaDeHoje_() {
  var p = Utilities.formatDate(new Date(), fuso_(), 'yyyy-MM-dd').split('-');
  return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
}

function resumoHistorico_() {
  var mapa = {};
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('HISTORICO DE ACESSO');
  if (!aba) return mapa;
  var ultima = aba.getLastRow();
  if (ultima < 2) return mapa;
  var quantas = Math.min(ultima - 1, HISTORICO_LINHAS_LIDAS);
  var faixa = aba.getRange(ultima - quantas + 1, 1, quantas, 3);
  var dados = faixa.getValues(), escrito = faixa.getDisplayValues();
  // data guardada como data de verdade: é lida no fuso DA PLANILHA (é nele que a planilha guarda o dia)
  var fusoPlanilha = fuso_();
  try { fusoPlanilha = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || fusoPlanilha; } catch (erro) {}
  var limite30 = diaDeHoje_() - 30;
  var dois = function (n) { return (n < 10 ? '0' : '') + n; };
  var ehData = function (x) { return Object.prototype.toString.call(x) === '[object Date]'; };
  for (var i = 0; i < dados.length; i++) {
    var quem = dados[i][0] ? normalizarUsuario(dados[i][0]) : '';
    if (!quem) continue;
    var d = dados[i][1], dia, mes, ano, hh = 0, mm = 0;
    if (ehData(d)) { var p = Utilities.formatDate(d, fusoPlanilha, 'dd/MM/yyyy').split('/'); dia = +p[0]; mes = +p[1]; ano = +p[2]; }
    else { var m = (d || '').toString().match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (!m) continue; dia = +m[1]; mes = +m[2]; ano = +m[3]; }
    var mh = (escrito[i][2] || '').toString().match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?/);
    if (mh) {
      hh = +mh[1]; mm = +mh[2];
      if (mh[3]) { var tarde = /p/i.test(mh[3]); if (tarde && hh < 12) hh += 12; if (!tarde && hh === 12) hh = 0; } // planilha em formato AM/PM
    }
    var numDia = Math.floor(Date.UTC(ano, mes - 1, dia) / 86400000);
    if (isNaN(numDia) || hh > 23) continue;
    var r = mapa[quem] || (mapa[quem] = { dia: 0, texto: '', n30: 0 });
    if (numDia >= limite30) r.n30++;
    r.dia = numDia;
    r.texto = dois(dia) + '/' + dois(mes) + '/' + ano + ' ' + dois(hh) + ':' + dois(mm);
  }
  return mapa;
}

// APOIO DA TELA DE USUÁRIOS (o que é pesado e muda pouco): nome e setor pelo ORGANOGRAMA, foto e último acesso.
// Fica 5 minutos na memória rápida — assim reabrir a tela ou recarregar depois de salvar não relê tudo de novo.
function apoioListaAcessos_(usuarios) {
  var chave = 'apoioAc_v2_' + usuarios.length;
  try { var guardado = CacheService.getScriptCache().get(chave); if (guardado) return JSON.parse(guardado); } catch (erro) {}
  var dadosOrga = null;
  try {
    var abaOrga = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ORGANOGRAMA');
    if (abaOrga) dadosOrga = abaOrga.getDataRange().getValues();
  } catch (erro) {}
  var fotosPasta = [];
  try { fotosPasta = lerFotosOrganograma_(); } catch (erro) {}
  var apoio = { historico: null, pessoas: {} };
  try { apoio.historico = resumoHistorico_(); } catch (erro) { apoio.historico = null; }
  usuarios.forEach(function (u) {
    var pessoa = dadosOrga ? pessoaDoLogin_(u.usuario, dadosOrga) : null;
    apoio.pessoas[normalizarUsuario(u.usuario)] = {
      nome: pessoa ? pessoa.nome : '', setor: pessoa ? pessoa.setor : '',
      foto: fotosPasta.length ? fotoDoUsuario_(u.usuario, pessoa ? pessoa.nome : '', fotosPasta) : ''
    };
  });
  try { CacheService.getScriptCache().put(chave, JSON.stringify(apoio), 300); } catch (erro) {}
  return apoio;
}

// Tela 👥 do ADM: usuários (da aba LOGIN), perfis, regras e exceções
function listarAcessos(token) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var regras = lerRegrasAcesso_();
  var usuarios = listarUsuariosLogin_();
  if (!regras) return { sucesso: true, ativo: false, usuarios: usuarios.length };
  var simples = function (x) { var o = { setor: x.setor, depto: x.depto, titulo: x.titulo }; if (typeof x.libera === 'boolean') o.libera = x.libera; return o; };
  var apoio = apoioListaAcessos_(usuarios), historico = apoio.historico, hojeDia = diaDeHoje_();
  return {
    sucesso: true, ativo: true,
    perfis: regras.nomes.map(function (n) { var p = regras.perfis[normChave_(n)]; return { nome: p.nome, regras: p.regras.map(simples) }; }),
    usuarios: usuarios.map(function (u) {
      var quem = normalizarUsuario(u.usuario);
      var p = regras.perfis[regras.usuarios[quem] || ''];
      var pessoa = apoio.pessoas[quem] || { nome: '', setor: '', foto: '' };
      var hist = historico ? historico[quem] : null;
      return {
        // acesso: quando entrou pela última vez, há quantos dias e quantas vezes nos últimos 30 dias (null = histórico não lido)
        acesso: !historico ? null : hist ? { ultimo: hist.texto, dias: Math.max(0, hojeDia - hist.dia), n30: hist.n30 } : { ultimo: '', dias: -1, n30: 0 },
        usuario: u.usuario, adm: u.nivel === NIVEL_ADM, perfil: p ? p.nome : '', excecoes: (regras.excecoes[quem] || []).map(simples),
        nome: pessoa.nome || u.nomeReal || '',
        portal: !!u.portal,          // acesso criado direto no portal (aba USUARIOS PORTAL)
        ativo: u.ativo !== false,    // false = desativado (só existe para os criados no portal)
        foto: pessoa.foto || '',     // mesma regra da foto do topo do portal
        // setor: o que o ADM atribuiu no portal vale primeiro; sem ele, o do organograma; vazio = sem setor
        setor: regras.setores[quem] || pessoa.setor || '',
        setorOrganograma: pessoa.setor || '',
        setorManual: !!regras.setores[quem]
      };
    })
  };
}

// LIGA o acesso por perfil: cria um perfil para cada nível que existe hoje na aba LOGIN ("NÍVEL 3", "NÍVEL 5"...),
// com exatamente o que aquele nível vê hoje, e põe cada pessoa no perfil do nível dela. Ninguém perde acesso na virada.
function ativarAcessoPorPerfil(token) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    if (SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PERFIS)) return { sucesso: false, mensagem: "O acesso por perfil já está ativo." };
    var usuarios = listarUsuariosLogin_(), itens = itensDaBase_();
    var niveis = {};
    usuarios.forEach(function (u) { if (u.nivel !== NIVEL_ADM) niveis[u.nivel] = true; });
    var nomeDoNivel = function (n) { return n === 999 ? 'SEM NÍVEL' : 'NÍVEL ' + n; };
    var linhasPerfis = [];
    Object.keys(niveis).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
      var nome = nomeDoNivel(n), antes = linhasPerfis.length;
      // agrupa: setor inteiro quando o nível vê tudo dele; senão departamento inteiro; senão link a link
      var setores = {}, ordem = [];
      itens.forEach(function (it) {
        var ks = normChave_(it.setor), kd = normChave_(it.depto);
        if (!setores[ks]) { setores[ks] = { nome: it.setor, deptos: {}, ordem: [] }; ordem.push(ks); }
        if (!setores[ks].deptos[kd]) { setores[ks].deptos[kd] = { nome: it.depto, itens: [] }; setores[ks].ordem.push(kd); }
        setores[ks].deptos[kd].itens.push({ titulo: it.titulo, ve: it.nivel >= n });
      });
      ordem.forEach(function (ks) {
        var st = setores[ks], todos = true;
        st.ordem.forEach(function (kd) { st.deptos[kd].itens.forEach(function (x) { if (!x.ve) todos = false; }); });
        if (todos) { linhasPerfis.push([nome, textoSeguro_(st.nome), '', '']); return; }
        st.ordem.forEach(function (kd) {
          var dp = st.deptos[kd], vistos = dp.itens.filter(function (x) { return x.ve; });
          if (!vistos.length) return;
          if (vistos.length === dp.itens.length) { linhasPerfis.push([nome, textoSeguro_(st.nome), textoSeguro_(dp.nome), '']); return; }
          vistos.forEach(function (x) { linhasPerfis.push([nome, textoSeguro_(st.nome), textoSeguro_(dp.nome), textoSeguro_(x.titulo)]); });
        });
      });
      if (linhasPerfis.length === antes) linhasPerfis.push([nome, '', '', '']); // perfil que hoje não vê nada
    });
    var linhasUsuarios = usuarios.filter(function (u) { return u.nivel !== NIVEL_ADM; })
      .map(function (u) { return [textoSeguro_(u.usuario), nomeDoNivel(u.nivel), '']; });

    regravarAba_(ABA_USUARIOS_PERFIL, CAB_USUARIOS_PERFIL, linhasUsuarios);
    regravarAba_(ABA_EXCECOES, CAB_EXCECOES, []);
    regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasPerfis); // por último: é esta aba que liga o modo novo
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: "Acesso por perfil ativado. Cada nível virou um perfil com o que já via." };
  } finally {
    trava.releaseLock();
  }
}

// d = { nomeOriginal (vazio = perfil novo), nome, regras: [{ setor, depto, titulo }] }
function salvarPerfil(token, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  d = d || {};
  var nome = textoCelula_(d.nome), original = textoCelula_(d.nomeOriginal);
  if (!nome || nome.length > 60) return { sucesso: false, mensagem: "Dê um nome ao perfil (até 60 letras)." };
  var novas = regrasValidas_(d.regras, false);
  if (!novas) return { sucesso: false, mensagem: "Lista de acessos inválida. Clique em Atualizar e tente de novo." };
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    var regras = lerRegrasAcesso_();
    if (!regras) return { sucesso: false, mensagem: "O acesso por perfil não está ativo." };
    var kNovo = normChave_(nome), kOrig = normChave_(original);
    if (original && !regras.perfis[kOrig]) return { sucesso: false, mensagem: "Esse perfil não existe mais. Clique em Atualizar." };
    if (kNovo !== kOrig && regras.perfis[kNovo]) return { sucesso: false, mensagem: "Já existe um perfil com esse nome." };
    if (original) {
      delete regras.perfis[kOrig];
      regras.nomes = regras.nomes.map(function (n) { return normChave_(n) === kOrig ? nome : n; });
    } else {
      regras.nomes.push(nome);
    }
    regras.perfis[kNovo] = { nome: nome, regras: novas };
    regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasDosPerfis_(regras));
    if (original && kNovo !== kOrig) { // perfil renomeado: quem estava nele acompanha
      var abaU = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_USUARIOS_PERFIL);
      var linhas = (abaU ? abaU.getDataRange().getValues().slice(1) : [])
        .filter(function (r) { return r[0] && (textoCelula_(r[1]) || textoCelula_(r[2])); })
        .map(function (r) { return [r[0], normChave_(r[1]) === kOrig ? textoSeguro_(nome) : r[1], r[2] === undefined ? '' : r[2]]; });
      regravarAba_(ABA_USUARIOS_PERFIL, CAB_USUARIOS_PERFIL, linhas);
    }
    if (original && kNovo !== kOrig) Object.keys(regras.usuarios).forEach(function (u) { if (regras.usuarios[u] === kOrig) regras.usuarios[u] = kNovo; });
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_(regras);
    dadosMudaram_(); return { sucesso: true, mensagem: "Perfil salvo." };
  } finally {
    trava.releaseLock();
  }
}

function excluirPerfil(token, nome) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    var regras = lerRegrasAcesso_();
    var k = normChave_(nome);
    if (!regras || !regras.perfis[k]) return { sucesso: false, mensagem: "Esse perfil não existe mais. Clique em Atualizar." };
    if (regras.nomes.length <= 1) return { sucesso: false, mensagem: "Este é o único perfil. Crie outro antes de excluir." };
    var usando = 0;
    Object.keys(regras.usuarios).forEach(function (u) { if (regras.usuarios[u] === k) usando++; });
    if (usando) return { sucesso: false, mensagem: usando + " pessoa(s) ainda está(ão) neste perfil. Troque o perfil delas antes de excluir." };
    delete regras.perfis[k];
    regras.nomes = regras.nomes.filter(function (n) { return normChave_(n) !== k; });
    regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasDosPerfis_(regras));
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_(regras);
    dadosMudaram_(); return { sucesso: true, mensagem: "Perfil excluído." };
  } finally {
    trava.releaseLock();
  }
}

// d = { usuario, perfil ('' = sem perfil), excecoes: [{ libera, setor, depto, titulo }] }
function salvarAcessoUsuario(token, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  d = d || {};
  var linhaLogin = buscarUsuarioLogin_(d.usuario);
  if (!linhaLogin) return { sucesso: false, mensagem: "Usuário não encontrado na aba LOGIN." };
  var excecoes = regrasValidas_(d.excecoes, true);
  if (!excecoes) return { sucesso: false, mensagem: "Lista de exceções inválida. Clique em Atualizar e tente de novo." };
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    var regras = lerRegrasAcesso_();
    if (!regras) return { sucesso: false, mensagem: "O acesso por perfil não está ativo." };
    var perfil = textoCelula_(d.perfil), kPerfil = normChave_(perfil);
    if (perfil && !regras.perfis[kPerfil]) return { sucesso: false, mensagem: "Esse perfil não existe mais. Clique em Atualizar." };
    var quem = normalizarUsuario(linhaLogin.nome);
    var planilha = SpreadsheetApp.getActiveSpreadsheet();

    // USUARIOS PERFIL: mantém as outras pessoas como estão e regrava a linha desta
    var abaU = planilha.getSheetByName(ABA_USUARIOS_PERFIL);
    var linhasU = (abaU ? abaU.getDataRange().getValues().slice(1) : [])
      .filter(function (r) { return r[0] && normalizarUsuario(r[0]) !== quem; })
      .map(function (r) { return [r[0], r[1], r[2] === undefined ? '' : r[2]]; });
    // setor atribuído pelo ADM no portal (vazio = vale o setor do organograma); quando d.setor não vem, fica o que já estava
    var setor = (d.setor === undefined || d.setor === null) ? (regras.setores[quem] || '') : textoCelula_(d.setor);
    if (setor.length > 100) return { sucesso: false, mensagem: "O nome do setor pode ter até 100 letras." };
    if (perfil || setor) linhasU.push([textoSeguro_(linhaLogin.nome), perfil ? textoSeguro_(regras.perfis[kPerfil].nome) : '', textoSeguro_(setor)]);
    // só regrava a aba que mudou de verdade (trocar só o perfil não mexe na aba das exceções, e vice-versa)
    var mudouPessoa = (regras.usuarios[quem] || '') !== kPerfil || (regras.setores[quem] || '') !== setor;
    var assinar = function (lista) { return (lista || []).map(function (x) { return (x.libera ? 'L' : 'B') + '|' + x.s + '|' + x.d + '|' + x.t; }).sort().join('\n'); };
    var mudouExcecoes = assinar(regras.excecoes[quem]) !== assinar(excecoes);
    if (!mudouPessoa && !mudouExcecoes) return { sucesso: true, mensagem: "Acesso de " + linhaLogin.nome + " salvo (nada mudou)." };
    if (mudouPessoa) regravarAba_(ABA_USUARIOS_PERFIL, CAB_USUARIOS_PERFIL, linhasU);

    var abaE = planilha.getSheetByName(ABA_EXCECOES);
    var linhasE = (abaE ? abaE.getDataRange().getValues().slice(1) : [])
      .filter(function (r) { return r[0] && normalizarUsuario(r[0]) !== quem; })
      .map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; });
    excecoes.forEach(function (x) {
      linhasE.push([textoSeguro_(linhaLogin.nome), x.libera ? 'LIBERA' : 'BLOQUEIA', textoSeguro_(x.setor), textoSeguro_(x.depto), textoSeguro_(x.titulo)]);
    });
    if (mudouExcecoes) regravarAba_(ABA_EXCECOES, CAB_EXCECOES, linhasE);
    // as regras em mãos ficam como acabaram de ser gravadas, para a sincronia dos externos não precisar reler as abas
    if (perfil) regras.usuarios[quem] = kPerfil; else delete regras.usuarios[quem];
    if (setor) regras.setores[quem] = setor; else delete regras.setores[quem];
    regras.excecoes[quem] = excecoes;
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_(regras);
    dadosMudaram_(); return { sucesso: true, mensagem: "Acesso de " + linhaLogin.nome + " salvo." };
  } finally {
    trava.releaseLock();
  }
}

// Perfis e regras, para a janela "Novo link / Editar link" mostrar a lista "Quem vê este link" (leve: lê só a aba PERFIS)
function listarPerfisDoPortal(token) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var regras = lerRegrasAcesso_();
  if (!regras) return { sucesso: true, ativo: false, perfis: [] };
  return {
    sucesso: true, ativo: true,
    perfis: regras.nomes.map(function (n) {
      var p = regras.perfis[normChave_(n)];
      return { nome: p.nome, regras: p.regras.map(function (x) { return { setor: x.setor, depto: x.depto, titulo: x.titulo }; }) };
    })
  };
}

// Mantém as regras em dia quando o ADM inclui ou edita um link pelo portal (chamada dentro da trava do salvarLinkBase):
//   - link renomeado/movido: as regras "de link" que apontavam para o nome antigo passam a apontar para o novo
//     (nos perfis e nas exceções), para ninguém perder o acesso por causa da troca de nome;
//   - perfisMarcados (lista de nomes, ou null para não mexer): o link é liberado nos perfis marcados que ainda não o
//     veem e tirado dos desmarcados que o viam por regra "de link". Quem vê pelo setor ou departamento inteiro continua vendo.
function ajustarRegrasDoLink_(antigo, novo, perfisMarcados) {
  var regras = lerRegrasAcesso_();
  if (!regras) return;
  var ns = normChave_(novo.setor), nd = normChave_(novo.depto), nt = normChave_(novo.titulo);
  var mudouPerfis = false;
  var renomeou = !!antigo && (antigo.s !== ns || antigo.d !== nd || antigo.t !== nt);
  var apontar = function (r) { r.setor = novo.setor; r.depto = novo.depto; r.titulo = novo.titulo; r.s = ns; r.d = nd; r.t = nt; };

  if (renomeou) {
    regras.nomes.forEach(function (nome) {
      regras.perfis[normChave_(nome)].regras.forEach(function (r) {
        if (r.t && r.s === antigo.s && r.d === antigo.d && r.t === antigo.t) { apontar(r); mudouPerfis = true; }
      });
    });
    var abaE = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_EXCECOES);
    if (abaE) {
      var mudouExc = false;
      var linhasE = abaE.getDataRange().getValues().slice(1).filter(function (r) { return r[0]; }).map(function (r) {
        if (normChave_(r[4]) && normChave_(r[2]) === antigo.s && normChave_(r[3]) === antigo.d && normChave_(r[4]) === antigo.t) {
          mudouExc = true;
          return [r[0], r[1], textoSeguro_(novo.setor), textoSeguro_(novo.depto), textoSeguro_(novo.titulo)];
        }
        return [r[0], r[1], r[2], r[3], r[4]];
      });
      if (mudouExc) regravarAba_(ABA_EXCECOES, CAB_EXCECOES, linhasE);
    }
  }

  if (Array.isArray(perfisMarcados)) {
    var quer = {};
    perfisMarcados.forEach(function (n) { quer[normChave_(n)] = true; });
    var itensBase = null; // lido só se precisar desmanchar uma regra de setor/departamento inteiro
    regras.nomes.forEach(function (nome) {
      var k = normChave_(nome), p = regras.perfis[k], peso = 0;
      p.regras.forEach(function (r) { peso = Math.max(peso, pesoDaRegra_(r, ns, nd, nt)); });
      if (quer[k] && !peso) {
        p.regras.push({ setor: novo.setor, depto: novo.depto, titulo: novo.titulo, s: ns, d: nd, t: nt });
        mudouPerfis = true;
      } else if (!quer[k] && peso) {
        // PERFIL DESMARCADO NÃO PODE VER ESTE LINK. Se ele via pelo setor ou departamento inteiro, essa regra é
        // desmanchada: vira a lista de tudo o que ele já via ali, MENOS este link (o resto continua igual para o perfil).
        if (!itensBase) itensBase = itensDaBase_();
        var novas = [], ja = {};
        var por = function (s, d, t) {
          var ch = normChave_(s) + '|' + normChave_(d) + '|' + normChave_(t);
          if (ja[ch]) return;
          ja[ch] = true;
          novas.push({ setor: s, depto: d, titulo: t, s: normChave_(s), d: normChave_(d), t: normChave_(t) });
        };
        p.regras.forEach(function (r) {
          var pr = pesoDaRegra_(r, ns, nd, nt);
          if (!pr) { por(r.setor, r.depto, r.titulo); return; }  // regra que não tem a ver com este link: fica
          if (pr === 3) return;                                   // regra só deste link: sai
          itensBase.forEach(function (it) {
            var is = normChave_(it.setor), id = normChave_(it.depto), itt = normChave_(it.titulo);
            if (!pesoDaRegra_(r, is, id, itt)) return;            // item fora da regra
            if (is === ns && id === nd && itt === nt) return;      // é o próprio link: fica de fora
            if (pr === 1 && id !== nd) por(it.setor, it.depto, ''); // outros departamentos do setor continuam inteiros
            else por(it.setor, it.depto, it.titulo);                // no departamento do link: os outros links, um a um
          });
        });
        p.regras = novas;
        mudouPerfis = true;
      }
    });
  }
  if (mudouPerfis) regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasDosPerfis_(regras));
}

// link excluído pelo portal: as regras "de link" dele saem dos perfis e das exceções (não ficam sobrando)
function removerRegrasDoLink_(antigo) {
  var regras = lerRegrasAcesso_();
  if (!regras || !antigo || !antigo.t) return;
  var mudou = false;
  regras.nomes.forEach(function (nome) {
    var p = regras.perfis[normChave_(nome)], antes = p.regras.length;
    p.regras = p.regras.filter(function (r) { return !(r.t && r.s === antigo.s && r.d === antigo.d && r.t === antigo.t); });
    if (p.regras.length !== antes) mudou = true;
  });
  if (mudou) regravarAba_(ABA_PERFIS, CAB_PERFIS, linhasDosPerfis_(regras));
  var abaE = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_EXCECOES);
  if (!abaE) return;
  var todas = abaE.getDataRange().getValues().slice(1).filter(function (r) { return r[0]; });
  var ficam = todas.filter(function (r) { return !(normChave_(r[4]) && normChave_(r[2]) === antigo.s && normChave_(r[3]) === antigo.d && normChave_(r[4]) === antigo.t); });
  if (ficam.length !== todas.length) regravarAba_(ABA_EXCECOES, CAB_EXCECOES, ficam.map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; }));
}

// CAIXINHA "QUEM VÊ ESTE LINK" (etiqueta do cartão, só ADM): perfis e pessoas, com quem vê e quem não vê.
// item = { setor, depto, titulo }. Em pessoas: porExcecao = quem decide é uma exceção dela (mexer no perfil não muda).
function acessoDoLink(token, item) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var regras = lerRegrasAcesso_();
  if (!regras) return { sucesso: false, mensagem: "O acesso por perfil não está ativo." };
  item = item || {};
  var s = normChave_(item.setor), d = normChave_(item.depto), t = normChave_(item.titulo);
  if (!s || !d || !t) return { sucesso: false, mensagem: "Link inválido." };
  var dadosOrga = null;
  try {
    var abaOrga = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ORGANOGRAMA');
    if (abaOrga) dadosOrga = abaOrga.getDataRange().getValues();
  } catch (erro) {}
  return {
    sucesso: true,
    perfis: regras.nomes.map(function (n) {
      var p = regras.perfis[normChave_(n)], ve = false;
      for (var i = 0; i < p.regras.length && !ve; i++) if (pesoDaRegra_(p.regras[i], s, d, t)) ve = true;
      return { nome: p.nome, ve: ve };
    }),
    pessoas: listarUsuariosLogin_().filter(function (u) { return u.nivel !== NIVEL_ADM; }).map(function (u) {
      var quem = normalizarUsuario(u.usuario), excs = regras.excecoes[quem] || [], porExcecao = false;
      for (var i = 0; i < excs.length && !porExcecao; i++) if (pesoDaRegra_(excs[i], s, d, t)) porExcecao = true;
      var p = regras.perfis[regras.usuarios[quem] || ''];
      var pessoa = dadosOrga ? pessoaDoLogin_(u.usuario, dadosOrga) : null;
      return {
        usuario: u.usuario, nome: pessoa ? pessoa.nome : '', perfil: p ? p.nome : '',
        ve: filtroPorPerfil_(regras, u.usuario, false)(s, d, t), porExcecao: porExcecao
      };
    })
  };
}

// Salva o que o ADM marcou na caixinha: d = { perfis: [nomes que veem] (ou null = não mexer),
//                                             pessoas: [{ usuario, ve }] (só as pessoas em que ele mexeu) }
// Perfil: mesma regra da janela do link (marca = libera; desmarca = tira, desmanchando setor/departamento inteiro).
// Pessoa: fica com uma exceção SÓ DESTE LINK quando o desejado é diferente do que o perfil dela daria; senão a exceção sai.
function salvarAcessoDoLink(token, item, d) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  item = item || {}; d = d || {};
  var setor = textoCelula_(item.setor), depto = textoCelula_(item.depto), titulo = textoCelula_(item.titulo);
  var s = normChave_(setor), dd = normChave_(depto), t = normChave_(titulo);
  if (!s || !dd || !t) return { sucesso: false, mensagem: "Link inválido." };
  var pessoas = Array.isArray(d.pessoas) ? d.pessoas : [];
  if (pessoas.length > 300) return { sucesso: false, mensagem: "Muitas pessoas de uma vez. Salve em partes." };
  var trava = travaAcessos_();
  if (!trava) return { sucesso: false, mensagem: MSG_OCUPADO };
  try {
    if (!lerRegrasAcesso_()) return { sucesso: false, mensagem: "O acesso por perfil não está ativo." };
    var existe = itensDaBase_().some(function (it) { return normChave_(it.setor) === s && normChave_(it.depto) === dd && normChave_(it.titulo) === t; });
    if (!existe) return { sucesso: false, mensagem: "Esse link não está mais na base. Clique em Atualizar." };

    if (Array.isArray(d.perfis)) ajustarRegrasDoLink_(null, { setor: setor, depto: depto, titulo: titulo }, d.perfis);

    if (pessoas.length) {
      var regras = lerRegrasAcesso_(); // já com os perfis novos
      var nomesLogin = {};
      listarUsuariosLogin_().forEach(function (u) { nomesLogin[normalizarUsuario(u.usuario)] = u.usuario; });
      var abaE = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_EXCECOES);
      var linhas = (abaE ? abaE.getDataRange().getValues().slice(1) : []).filter(function (r) { return r[0]; })
        .map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; });
      var ehDesteLink = function (r) { return normChave_(r[4]) && normChave_(r[2]) === s && normChave_(r[3]) === dd && normChave_(r[4]) === t; };
      for (var i = 0; i < pessoas.length; i++) {
        var quem = normalizarUsuario((pessoas[i] || {}).usuario), nomeLogin = nomesLogin[quem];
        if (!nomeLogin) continue; // não está mais na aba LOGIN
        var quer = !!pessoas[i].ve;
        // tira a exceção "deste link" da pessoa e vê o que ela enxergaria sem ela
        linhas = linhas.filter(function (r) { return !(normalizarUsuario(r[0]) === quem && ehDesteLink(r)); });
        var semEsta = (regras.excecoes[quem] || []).filter(function (x) { return !(x.t && x.s === s && x.d === dd && x.t === t); });
        var copia = { perfis: regras.perfis, usuarios: regras.usuarios, excecoes: {} };
        copia.excecoes[quem] = semEsta;
        var veria = filtroPorPerfil_(copia, nomeLogin, false)(s, dd, t);
        if (veria !== quer) linhas.push([textoSeguro_(nomeLogin), quer ? 'LIBERA' : 'BLOQUEIA', textoSeguro_(setor), textoSeguro_(depto), textoSeguro_(titulo)]);
      }
      regravarAba_(ABA_EXCECOES, CAB_EXCECOES, linhas);
    }
    SpreadsheetApp.flush();
    sincronizarExternosSeguro_();
    dadosMudaram_(); return { sucesso: true, mensagem: "Acesso do link atualizado." };
  } finally {
    trava.releaseLock();
  }
}

// "Ver o portal como esta pessoa": o que ela enxerga com as regras que estão salvas
function verPortalComo(token, usuario) {
  if (!admDoPasse_(token)) return { sucesso: false, mensagem: MSG_SO_ADM_ACESSOS };
  var linhaLogin = buscarUsuarioLogin_(usuario);
  if (!linhaLogin) return { sucesso: false, mensagem: "Usuário não encontrado na aba LOGIN." };
  var regras = lerRegrasAcesso_();
  if (!regras) return { sucesso: false, mensagem: "O acesso por perfil não está ativo." };
  var pode = filtroPorPerfil_(regras, linhaLogin.nome, ehAdm_(linhaLogin));
  var itens = itensDaBase_().filter(function (it) { return pode(normChave_(it.setor), normChave_(it.depto), normChave_(it.titulo)); })
    .map(function (it) { return { setor: it.setor, depto: it.depto, titulo: it.titulo }; });
  return { sucesso: true, usuario: linhaLogin.nome, itens: itens };
}

// texto que começa com = + - @ viraria fórmula na planilha: grava como texto
function textoSeguro_(texto) {
  var s = (texto === null || texto === undefined) ? '' : texto.toString();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// Chamada pela estrela ☆/★ dos cartões. marcar = true põe nos favoritos; false tira.
function salvarFavorito(token, link, marcar) {
  var usuarioDoPasse = token ? validarTokenSSO_(token) : null;
  var linhaLogin = usuarioDoPasse ? buscarUsuarioLogin_(usuarioDoPasse) : null;
  if (!linhaLogin) return { sucesso: false, mensagem: "Sua sessão expirou. Saia e entre de novo para salvar favoritos." };
  var usuario = linhaLogin.nome;

  link = (link || '').toString().trim();
  if (!link) return { sucesso: false, mensagem: "Link inválido." };

  // o link precisa existir na BASE DE ACESSOS (o título também vem de lá, não do navegador)
  var titulo = '';
  if (marcar) {
    var base = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BASE DE ACESSOS");
    var linhasBase = base ? base.getDataRange().getValues() : [];
    for (var b = 1; b < linhasBase.length; b++) {
      if ((linhasBase[b][3] || '').toString().trim() === link) { titulo = (linhasBase[b][2] || '').toString().trim(); break; }
    }
    if (!titulo) return { sucesso: false, mensagem: "Esse link não está mais na base. Clique em Atualizar." };
  }

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: "O portal está ocupado. Tente de novo em instantes." }; }
  try {
    var aba = abaFavoritos_(true);
    var dados = aba.getDataRange().getValues();
    var usuarioBusca = normalizarUsuario(usuario);
    var linhasDoLink = [], totalDoUsuario = 0;
    for (var i = 1; i < dados.length; i++) {
      if (!dados[i][0] || normalizarUsuario(dados[i][0]) !== usuarioBusca) continue;
      totalDoUsuario++;
      if ((dados[i][1] || '').toString().trim() === link) linhasDoLink.push(i + 1);
    }

    if (marcar) {
      if (!linhasDoLink.length) {
        if (totalDoUsuario >= MAX_FAVORITOS) return { sucesso: false, mensagem: "Limite de " + MAX_FAVORITOS + " favoritos. Tire algum antes de marcar outro." };
        aba.appendRow([textoSeguro_(usuario), textoSeguro_(link), textoSeguro_(titulo), agoraTexto_()]);
      }
    } else {
      // de baixo para cima, para a numeração das linhas não mudar no meio
      for (var k = linhasDoLink.length - 1; k >= 0; k--) aba.deleteRow(linhasDoLink[k]);
    }
    SpreadsheetApp.flush();
    return { sucesso: true, favoritos: lerFavoritos_(usuario) };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// FOTOS DO ORGANOGRAMA
// Cada foto da pasta tem o nome da pessoa (ex.: "PEDRO", "JOAO P", "MARIA S.").
// A foto vale para a pessoa do organograma cujo 1º nome é igual ao 1º nome do arquivo
// e cujos sobrenomes começam com as outras partes ("JOAO P" -> "Lucas Henrique Souza").
// A coluna F da aba ORGANOGRAMA é opcional: um link do Drive ou o nome do arquivo, para
// quando o nome não bater sozinho.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS';

// Lista da pasta guardada por 10 min (o Drive não precisa ser lido toda vez)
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
      var nome = arq.getName().replace(/\.[a-z0-9]{2,5}$/i, ''); // tira ".jpg"
      fotos.push({ chave: normalizarNomeFoto_(nome), id: arq.getId() });
    }
  } catch (erro) {
    // não guarda a lista vazia: assim que o acesso for corrigido, as fotos já aparecem
    Logger.log('❌ Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos;
  }
  try { cache.put('fotos_organograma', JSON.stringify(fotos), 600); } catch (erro) {} // lista grande demais para o cache: só não guarda
  return fotos;
}

// "Maria S." -> "MARIA S"
function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function acharFoto_(nomePessoa, colunaF, fotos) {
  // 1) coluna F: link/ID do Drive ou nome exato do arquivo
  if (colunaF) {
    var id = colunaF.match(/[-\w]{25,}/);
    if (id) return id[0];
    var exato = normalizarNomeFoto_(colunaF);
    for (var k = 0; k < fotos.length; k++) if (fotos[k].chave === exato) return fotos[k].id;
  }

  // 2) pelo nome: 1º nome igual e demais partes do arquivo = início dos sobrenomes, na ordem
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
    // se duas fotos servirem, fica a de nome mais completo ("JOAO P" ganha de "LUCAS")
    if (f.chave.length > melhorTam) { melhor = f.id; melhorTam = f.chave.length; }
  });
  return melhor;
}

// FOTO DO USUÁRIO LOGADO (círculo no topo do portal): mesma pasta de fotos, procurando pelo nome do login.
// 1º tenta a regra do organograma (1º nome igual + sobrenomes); se não achar, aceita só o 1º nome
// quando existir UMA única foto com esse nome na pasta (com duas "MARIA", por exemplo, não escolhe nenhuma).
// Partes do login, sem o "@dominio": "j.pereira@empresa.com" -> ["J", "PEREIRA"]
function partesDoLogin_(login) {
  var local = (login || '').toString().split('@')[0].replace(/[._\-]+/g, ' ');
  var texto = normalizarNomeFoto_(local);
  if (!texto) return [];
  // o nome da empresa colado no e-mail não faz parte do nome da pessoa ("mariasouza.empresa@gmail.com")
  var todas = texto.split(' ');
  var semEmpresa = todas.filter(function (p) { return !/^(GRUPOMEUPRATA|MEUPRATA|GRUPOMP|REDEFRUTI|GRUPOREDEFRUTI)$/.test(p); });
  return semEmpresa.length ? semEmpresa : todas;
}

// Nome e sobrenome colados no login ("MARIASOUZA"): se a 1ª parte começa com o primeiro nome que está sendo
// comparado ("MARIA") e sobram pelo menos 3 letras, separa em duas ("MARIA", "SOUZA").
function partesSeparadas_(partes, primeiroNome) {
  if (!partes.length || !primeiroNome || primeiroNome.length < 3) return partes;
  var p0 = partes[0];
  if (p0 === primeiroNome || p0.indexOf(primeiroNome) !== 0 || p0.length - primeiroNome.length < 3) return partes;
  return [primeiroNome, p0.slice(primeiroNome.length)].concat(partes.slice(1));
}

// NOME DE VERDADE DE QUEM ENTROU: o login costuma ser abreviado ("j.pereira"); o nome completo está na aba ORGANOGRAMA.
// Vale a pessoa cujo 1º nome começa com a 1ª parte do login e que tem, na ordem, nomes começando com as outras partes
// ("j.pereira" -> "João Pereira"). Só vale se UMA única pessoa do organograma servir; senão devolve vazio.
function nomeDoLogin_(login) {
  var pessoa = pessoaDoLogin_(login);
  return pessoa ? pessoa.nome : '';
}

// Pessoa do ORGANOGRAMA que corresponde ao login: { nome, setor } ou null (nenhuma ou mais de uma serve).
// dadosOrganograma é opcional: passe as linhas já lidas quando for conferir vários logins de uma vez.
function pessoaDoLogin_(login, dadosOrganograma) {
  try {
    var partesLogin = partesDoLogin_(login);
    if (!partesLogin.length) return null;
    var dados = dadosOrganograma;
    if (!dados) {
      var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ORGANOGRAMA');
      if (!aba) return null;
      dados = aba.getDataRange().getValues();
    }
    var achados = {}, nomes = [];
    for (var i = 1; i < dados.length; i++) {
      var nome = dados[i][1] ? dados[i][1].toString().trim() : '';
      if (!nome) continue;
      var pessoa = normalizarNomeFoto_(nome).split(' ');
      var partes = partesSeparadas_(partesLogin, pessoa[0]); // "MARIASOUZA" -> "MARIA" + "SOUZA" quando a pessoa é Maria
      if (!pessoa[0] || pessoa[0].indexOf(partes[0]) !== 0) continue;
      var p = 1, serve = true;
      // cada parte seguinte do login precisa bater com um nome seguinte da pessoa (um começa com o outro; "E." serve para "SOUZA")
      var bate = function (nomePessoa, parte) {
        return nomePessoa.indexOf(parte) === 0 || (nomePessoa.length <= 2 && parte.indexOf(nomePessoa) === 0);
      };
      for (var k = 1; k < partes.length && serve; k++) {
        while (p < pessoa.length && !bate(pessoa[p], partes[k])) p++;
        if (p >= pessoa.length) serve = false;
        p++;
      }
      var chave = pessoa.join(' ');
      if (serve && !achados[chave]) { achados[chave] = true; nomes.push({ nome: nome, setor: dados[i][0] ? dados[i][0].toString().trim() : '' }); }
    }
    return nomes.length === 1 ? nomes[0] : null;
  } catch (erro) {
    return null;
  }
}

// Login abreviado × nome do arquivo da foto: "j.pereira" serve para a foto "JOAO P" quando, parte por parte,
// uma é o começo da outra (J ~ JOAO, PEREIRA ~ P). Só vale se UMA única foto servir.
function fotoPeloLogin_(login, fotos) {
  var achada = fotoCandidataDoLogin_(login, fotos);
  return achada ? achada.id : '';
}

// Pessoa fora do organograma: o nome sai do login + nome do arquivo da foto, ficando com a parte mais completa de cada
// ("j.pereira" + foto "JOAO P" -> "João Pereira")
function nomePelaFoto_(login) {
  try {
    var achada = fotoCandidataDoLogin_(login, lerFotosOrganograma_());
    if (!achada) return '';
    var arq = achada.chave.split(' '), nome = [];
    var partes = partesSeparadas_(partesDoLogin_(login), arq[0]);
    for (var i = 0; i < Math.max(arq.length, partes.length); i++) {
      var melhor = (arq[i] || '').length >= (partes[i] || '').length ? arq[i] : partes[i];
      if (melhor && melhor.length > 1) nome.push(melhor.charAt(0) + melhor.slice(1).toLowerCase());
    }
    return nome.join(' ');
  } catch (erro) {
    return '';
  }
}

function fotoCandidataDoLogin_(login, fotos) {
  var partesLogin = partesDoLogin_(login);
  if (!partesLogin.length) return null;
  var candidatas = fotos.filter(function (f) {
    var arq = f.chave.split(' ');
    if (arq.length < 2) return false;
    var partes = partesSeparadas_(partesLogin, arq[0]); // "MARIASOUZA" -> "MARIA" + "SOUZA" para a foto "MARIA S"
    if (partes.length < 2) return false;
    var n = Math.min(arq.length, partes.length);
    for (var i = 0; i < n; i++) {
      if (arq[i].indexOf(partes[i]) !== 0 && partes[i].indexOf(arq[i]) !== 0) return false;
    }
    return true;
  });
  return candidatas.length === 1 ? candidatas[0] : null;
}

// nomeReal (opcional) = nome achado no organograma para esse login
// fotosLidas (opcional) = lista da pasta já lida, para conferir várias pessoas de uma vez (tela 👥 do ADM)
function fotoDoUsuario_(nomeUsuario, nomeReal, fotosLidas) {
  try {
    var fotos = fotosLidas || lerFotosOrganograma_();
    var id = nomeReal ? acharFoto_(nomeReal, '', fotos) : '';
    if (!id) id = acharFoto_(nomeUsuario, '', fotos);
    if (!id) id = fotoPeloLogin_(nomeUsuario, fotos);
    if (!id) {
      var primeiroNome = normalizarNomeFoto_(nomeUsuario).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiroNome; });
      if (primeiroNome && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// Rode no editor para autorizar o acesso ao Drive e conferir quem ficou com foto.
function testarFotosOrganograma() {
  CacheService.getScriptCache().remove('fotos_organograma');
  Logger.log('Conta que roda o script: ' + Session.getEffectiveUser().getEmail());
  var fotos = lerFotosOrganograma_();
  Logger.log(fotos.length + ' foto(s) na pasta.');
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ORGANOGRAMA');
  if (!aba) return;
  var dados = aba.getDataRange().getValues();
  for (var j = 1; j < dados.length; j++) {
    if (!dados[j][1]) continue;
    var id = acharFoto_(dados[j][1].toString(), dados[j][5] ? dados[j][5].toString() : '', fotos);
    Logger.log((id ? '✅ ' : '— ') + dados[j][1] + (id ? '' : '  (sem foto)'));
  }
}

// =====================================================================
// IMAGEM DO LINK (aba BASE DE ACESSOS, coluna I) — aparece dentro da caixinha do link no portal
// Formas aceitas na célula, da mais confiável para a menos:
//   1) =IMAGE("https://...")                 -> sempre funciona
//   2) link de imagem ou de arquivo do Drive -> sempre funciona (o arquivo do Drive precisa estar
//      compartilhado como "Qualquer pessoa com o link")
//   3) imagem enviada para DENTRO da célula  -> nem sempre o Google entrega o endereço ao script,
//      e quando entrega ele vale por pouco tempo. Use conferirImagensBase() para ver se funcionou.
// =====================================================================
var COL_ACESSOS_IMAGEM = 8; // coluna I

function lerImagemCelula_(valor, formula) {
  try {
    var f = (formula || '').toString().match(/^=\s*IMAGE\s*\(\s*"([^"]+)"/i);
    if (f) return imagemDeLink_(f[1]);

    // imagem dentro da célula (objeto CellImage)
    if (valor && typeof valor === 'object' && typeof valor.getContentUrl === 'function') {
      var url = '';
      try { url = valor.getContentUrl() || ''; } catch (erro) {}
      if (!url) { try { url = valor.getUrl() || ''; } catch (erro) {} }
      return url ? imagemDeLink_(url) : '';
    }

    var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
    if (/^https?:\/\//i.test(texto)) return imagemDeLink_(texto);
  } catch (erro) {}
  return '';
}

// link de arquivo do Drive -> endereço direto da imagem; qualquer outro link fica como está
function imagemDeLink_(url) {
  var m = url.toString().match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[\w=]+&)*id=|thumbnail\?(?:[\w=]+&)*id=)([-\w]{25,})/);
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] + '=w400' : url.toString();
}

// Rode no editor para ver, linha por linha, o que o portal conseguiu ler na coluna I da BASE DE ACESSOS.
function conferirImagensBase() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BASE DE ACESSOS');
  if (!aba) { Logger.log("Aba 'BASE DE ACESSOS' não encontrada."); return; }
  var faixa = aba.getDataRange(), dados = faixa.getValues(), formulas = faixa.getFormulas();
  var comImagem = 0;
  for (var i = 1; i < dados.length; i++) {
    var valor = dados[i][COL_ACESSOS_IMAGEM], formula = formulas[i][COL_ACESSOS_IMAGEM];
    if ((valor === '' || valor === null || valor === undefined) && !formula) continue; // célula vazia
    var tipo = formula ? 'fórmula' : (valor && typeof valor === 'object' && typeof valor.getContentUrl === 'function') ? 'imagem dentro da célula' : 'texto';
    var url = lerImagemCelula_(valor, formula);
    if (url) comImagem++;
    Logger.log('Linha ' + (i + 1) + ' · ' + (dados[i][2] || '(sem título)') + ' · ' + tipo + ' · ' +
      (url ? '✅ ' + url.substring(0, 90) : '❌ o portal NÃO conseguiu ler esta imagem (use =IMAGE("link") ou um link do Drive)'));
  }
  Logger.log(comImagem + ' linha(s) com imagem lida na coluna I.');
}

// Rode no editor para conferir a aba LOGIN: quem já está com a senha em hash, quem ainda está em texto,
// e se alguma célula de NÍVEL (coluna E) não é um número (ex.: uma data gravada por engano).
function conferirAbaLogin() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LOGIN');
  if (!aba) { Logger.log("Aba 'LOGIN' não encontrada."); return; }
  var dados = aba.getDataRange().getValues();
  var colData = colunaDataTrocaSenha_(dados[0]);
  Logger.log(colData ? 'Data da troca de senha será anotada na coluna ' + colData + ' ("' + dados[0][colData - 1] + '").'
                     : 'Não há coluna para a data da troca de senha (crie uma com o título "DATA ALTERAÇÃO" se quiser anotar).');
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][COL_LOGIN_USUARIO]) continue;
    var senha = dados[i][COL_LOGIN_SENHA] ? dados[i][COL_LOGIN_SENHA].toString().trim() : '';
    var nivelBruto = dados[i][COL_LOGIN_NIVEL];
    var nivel = lerNivel_(nivelBruto);
    var avisoNivel = (nivel === 999) ? '  ⚠ NÍVEL NÃO É NÚMERO: "' + nivelBruto + '"' : '';
    Logger.log('Linha ' + (i + 1) + ' · ' + dados[i][COL_LOGIN_USUARIO] + ' · senha ' +
      (!senha ? 'VAZIA' : pareceHash_(senha) ? 'em hash' : 'EM TEXTO (ainda não convertida)') + ' · nível ' + nivel + avisoNivel);
  }
}

// =====================================================================
// QUEM ESTÁ ONLINE (botão "Online" do ADM, ao lado de "Editar links")
//   Cada portal aberto e visível avisa o servidor a cada 2 minutos ("estou aqui"). O aviso fica 5 minutos na
//   memória rápida do script (uma anotação por pessoa); sem aviso novo, a pessoa sai da lista sozinha.
//   Nada é gravado na planilha. Só o ADM consegue pedir a lista (conferido pelo passe assinado).
// =====================================================================
var ONLINE_SEGUNDOS = 300;
function chaveOnline_(usuario) {
  return 'on_' + Utilities.base64EncodeWebSafe(normalizarUsuario(usuario || '')).substring(0, 200);
}
// anota "está online agora"; guarda também desde quando (enquanto os avisos não pararem)
function marcarOnline_(usuario) {
  try {
    var cache = CacheService.getScriptCache(), chave = chaveOnline_(usuario), agora = Date.now(), desde = agora;
    var antes = cache.get(chave);
    if (antes) { try { desde = Number(JSON.parse(antes).d) || agora; } catch (erro) {} }
    cache.put(chave, JSON.stringify({ d: desde, t: agora }), ONLINE_SEGUNDOS);
  } catch (erro) {}
}
// chamado pelo navegador de quem está com o portal aberto (o usuário vem do passe assinado, nunca de um nome enviado)
function marcarPresenca(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) return { sucesso: false };
  marcarOnline_(usuario);
  return { sucesso: true };
}
// "Sair": some da lista na hora
function sairDoPortal(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (usuario) { try { CacheService.getScriptCache().remove(chaveOnline_(usuario)); } catch (erro) {} }
  return { sucesso: true };
}
// lista de quem está online (só ADM)
function usuariosOnline(token) {
  var adm = admDoPasse_(token);
  if (!adm) return { sucesso: false, mensagem: "Só o ADM vê quem está online." };
  marcarOnline_(adm.nome);
  var usuarios = listarUsuariosLogin_(), chaves = [], porChave = {};
  usuarios.forEach(function (u) { var k = chaveOnline_(u.usuario); if (!porChave[k]) { porChave[k] = u; chaves.push(k); } });
  var achados = {};
  try { for (var i = 0; i < chaves.length; i += 200) { var parte = CacheService.getScriptCache().getAll(chaves.slice(i, i + 200)); for (var k in parte) achados[k] = parte[k]; } } catch (erro) {}
  var apoio = null, regras = null;
  try { apoio = apoioListaAcessos_(usuarios); } catch (erro) {}
  try { regras = comMemoria_('regras', memVersao_(), lerRegrasAcesso_); } catch (erro) {}
  var agora = Date.now(), eu = normalizarUsuario(adm.nome), lista = [];
  Object.keys(achados).forEach(function (k) {
    var u = porChave[k], marca = null;
    try { marca = JSON.parse(achados[k]); } catch (erro) {}
    if (!u || !marca) return;
    var quem = normalizarUsuario(u.usuario);
    var pessoa = (apoio && apoio.pessoas && apoio.pessoas[quem]) || {};
    var desde = Number(marca.d) || agora;
    lista.push({
      usuario: u.usuario,
      nome: pessoa.nome || u.nomeReal || '',
      setor: (regras && regras.setores && regras.setores[quem]) || pessoa.setor || '',
      foto: pessoa.foto || '',
      desde: Utilities.formatDate(new Date(desde), fuso_(), "HH:mm"),
      minutos: Math.max(0, Math.floor((agora - desde) / 60000)),
      voce: quem === eu
    });
  });
  lista.sort(function (a, b) { return (a.nome || a.usuario).toLowerCase() < (b.nome || b.usuario).toLowerCase() ? -1 : 1; });
  return { sucesso: true, total: lista.length, online: lista };
}

// Rode UMA vez (no editor, selecione e clique em Executar) para gerar uma chave;
// copie o valor do log e cole como SSO_CHAVE em TODOS os portais.
function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}
