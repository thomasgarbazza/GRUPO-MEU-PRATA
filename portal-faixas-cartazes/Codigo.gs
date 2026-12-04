// =====================================================================
// PORTAL FAIXAS & CARTAZES — GRUPO MEU PRATA / REDE FRUTI
// As lojas pedem faixas e cartazes dos produtos do folheto; o Marketing confere e gera o arquivo do fornecedor.
//
// Planilha de dados = a planilha onde este script está (Extensões › Apps Script). As abas são criadas sozinhas.
// Login = aba LOGIN da planilha padrão do grupo (PLANILHA_LOGIN_ID), igual aos outros portais (login único).
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================

var PLANILHA_LOGIN_ID = 'COLE_AQUI_ID_PLANILHA_LOGIN';
// ID da implantação deste projeto (o trecho do link entre /s/ e /exec, como está cadastrado no Portal de Links).
// É ele que a coluna G (PROJETOS LIBERADOS) da aba USUARIOS EXTERNOS precisa ter para o externo entrar aqui.
// Vazio = usa o link do próprio projeto (ScriptApp.getService().getUrl()) como reserva.
var PROJETO_ID_IMPLANTACAO = 'COLE_AQUI_ID_DA_IMPLANTACAO'; 
var SSO_VALIDADE_HORAS = 8;
var MAX_CAMPANHAS_NA_TELA = 15; // folhetos mais recentes que aparecem no portal (os antigos continuam na planilha)

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');
  var sessao = null;
  var p = e && e.parameter ? e.parameter : {};
  var token = p.token || null;
  if (token) sessao = entrarPorToken_(token);
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  // aberto pelo Portal (veio com ?token= ou ?painel=1): sem a barra de cima e sem o rodapé
  // (dentro de uma caixa da tela inicial, ?painel=1, vale o MODO PAINEL padrão, que só deixa a barra invisível)
  template.viaPortal = ((token || p.portal === '1') && p.painel !== '1') ? 'true' : 'false';

  var pagina = template.evaluate()
      .setTitle('Faixas & Cartazes - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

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
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: o Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN ÚNICO (SSO) + SENHAS EM HASH — igual aos outros portais
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function ssoConfigurado_() {
  try { getChaveSSO_(); return true; } catch (erro) { return false; }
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
    if (!textosIguais_(esperada, partes[1])) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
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

// ---- 5 senhas erradas = 15 minutos de bloqueio ----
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

function retomarSessao(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || !textosIguais_(assinarDia_(partes[0]), partes[1])) return { sucesso: false };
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

function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null;
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

// =====================================================================
// ABA LOGIN (planilha padrão do grupo): A = Usuário · B = Senha (hash) · E = Nível (0 = ADM)
// =====================================================================
var COL_LOGIN_USUARIO = 0;
var COL_LOGIN_SENHA = 1;
var COL_LOGIN_NIVEL = 4;
var NIVEL_ADM = 0;

// a planilha central é aberta no máximo uma vez por chamada
var PLANILHA_LOGIN_MEMO = null;
function planilhaLogin_() { return PLANILHA_LOGIN_MEMO || (PLANILHA_LOGIN_MEMO = SpreadsheetApp.openById(PLANILHA_LOGIN_ID)); }
function abaLogin_() { return planilhaLogin_().getSheetByName('LOGIN'); }

// =====================================================================
// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links) — planilha central, aba USUARIOS EXTERNOS
// A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO · E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS
// Este projeto SÓ LÊ essa aba. Externo nunca é ADM. Se a aba não existir (ou a planilha estiver fora do ar),
// os usuários padrão continuam entrando normalmente.
// =====================================================================
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';

function idDesteProjeto_() {
  if (PROJETO_ID_IMPLANTACAO) return PROJETO_ID_IMPLANTACAO.trim();
  try {
    var m = (ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/?#]+)\/(?:exec|dev)/);
    return m ? m[1] : '';
  } catch (erro) { return ''; }
}

// a aba nova (USUARIOS EXTERNOS) e, enquanto ela não existir, a aba antiga do Portal de Links (USUARIOS PORTAL),
// as duas na planilha central e com as mesmas colunas A USUÁRIO · B SENHA · C NOME · D ATIVO
var ABAS_EXTERNOS_RESERVA = ['USUARIOS PORTAL'];

// tabela dos externos guardada 5 min (igual à da aba LOGIN); [] se nenhuma das abas existir
function tabelaExternos_(fresco) {
  if (!fresco) {
    var salvo = cacheLer_('login:externos');
    if (salvo) return salvo;
  }
  var dados = [], vistos = {};
  try {
    var pl = planilhaLogin_();
    [ABA_EXTERNOS].concat(ABAS_EXTERNOS_RESERVA).forEach(function (nome) {
      var aba = pl.getSheetByName(nome);
      if (!aba || aba.getLastRow() < 2) return;
      var nc = Math.max(4, Math.min(7, aba.getLastColumn()));
      aba.getRange(2, 1, aba.getLastRow() - 1, nc).getValues().forEach(function (l) {
        var linha = [l[0], l[1], l[2], l[3], l[6]].map(function (v) { var t = celulaTexto_(v); return (t === null || t === undefined ? '' : t).toString().trim(); });
        var k = normalizarUsuario(linha[0]);
        if (!k || vistos[k]) return; // o mesmo login nas duas abas: vale a aba nova
        vistos[k] = true;
        dados.push(linha);
      });
    });
  } catch (erro) {
    Logger.log('Usuários externos não lidos: ' + erro.message);
    return []; // não guarda: volta a tentar na próxima chamada
  }
  cacheGravar_('login:externos', dados, 300);
  return dados;
}

// por que o externo entra (ou não). Decisão do usuário (26/11): basta estar ATIVO — a coluna G não é exigida;
// o que cada externo pode fazer aqui é definido na tela "Usuários do portal" (começa como Consulta: só vê).
function situacaoExterno_(l) {
  if (!/^(SIM|S)$/i.test(statusTexto_(l[3]))) return { entra: false, motivo: 'desativado (coluna D não é SIM)' };
  if (!pareceHash_(l[1])) return { entra: false, motivo: 'senha da coluna B não é um hash SHA-256' };
  return { entra: true, motivo: 'ativo' };
}

function buscarExterno_(usuario, fresco) {
  var busca = normalizarUsuario(usuario);
  if (!busca) return null;
  var dados = tabelaExternos_(fresco);
  for (var i = 0; i < dados.length; i++) {
    if (!dados[i][0] || normalizarUsuario(dados[i][0]) !== busca) continue;
    if (!situacaoExterno_(dados[i]).entra) return null;
    // nível vazio = nunca ADM, mesmo que alguém escreva algo na planilha
    return { nome: dados[i][0], senha: dados[i][1].toLowerCase(), nivel: '', externo: true, nomeExibicao: dados[i][2] || dados[i][0] };
  }
  return null;
}

// Rode no editor: lista os externos e diz se cada um entra neste projeto e por quê (não grava nada).
function conferirExternos() {
  var idProjeto = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (idProjeto || '(desconhecido)') + ' — informativo: a coluna G NÃO é exigida (basta estar ativo).');
  var dados;
  try {
    var pl = planilhaLogin_();
    var abas = [ABA_EXTERNOS].concat(ABAS_EXTERNOS_RESERVA).filter(function (n) { return pl.getSheetByName(n); });
    if (!abas.length) { Logger.log('Nenhuma aba de externos (' + ABA_EXTERNOS + ' / ' + ABAS_EXTERNOS_RESERVA.join(', ') + ') na planilha central. Só os usuários padrão entram.'); return; }
    Logger.log('Lendo os externos de: ' + abas.join(' + '));
    dados = tabelaExternos_(true);
  } catch (erro) { Logger.log('Não consegui abrir a planilha central: ' + erro.message); return; }
  if (!dados.length) { Logger.log('Nenhum usuário externo cadastrado.'); return; }
  var noLogin = {};
  (tabelaLogin_(true) || []).slice(1).forEach(function (l) { if (l[COL_LOGIN_USUARIO]) noLogin[normalizarUsuario(l[COL_LOGIN_USUARIO])] = true; });
  var usuarios = linhas_(ABAS.USUARIOS);
  dados.forEach(function (l) {
    if (!l[0]) return;
    var s = situacaoExterno_(l);
    var papel = '';
    if (noLogin[normalizarUsuario(l[0])]) s = { entra: true, motivo: 'o mesmo login existe na aba LOGIN: vale o da LOGIN' };
    else if (s.entra) { var p = perfilDe_({ nome: l[0], nivel: '', externo: true }, usuarios); papel = ' · papel: ' + (p ? p.perfil : 'SEM ACESSO'); }
    Logger.log((s.entra ? 'OK: ENTRA  ' : 'NAO: NÃO ENTRA  ') + l[0] + ' (' + (l[2] || 'sem nome') + ') — ' + s.motivo + papel);
  });
}

function normalizarUsuario(usuario) {
  return (usuario === null || usuario === undefined ? '' : usuario).toString().trim().toLowerCase().replace(/\s+/g, '');
}

// A aba LOGIN fica em OUTRA planilha (abrir é o passo mais lento do portal): a tabela fica guardada
// na memória do Google por 5 minutos. "fresco" = lê direto da planilha (usado no login com senha errada).
function tabelaLogin_(fresco) {
  if (!fresco) {
    var salvo = cacheLer_('login:tabela');
    if (salvo) return salvo;
  }
  var aba = abaLogin_();
  if (!aba) return null;
  var dados = aba.getDataRange().getValues().map(function (l) { return [l[COL_LOGIN_USUARIO], l[COL_LOGIN_SENHA], l[2], l[3], l[COL_LOGIN_NIVEL]].map(celulaTexto_); });
  cacheGravar_('login:tabela', dados, 300);
  return dados;
}
function esquecerLogin_() { cacheApagar_('login:tabela'); }

function buscarUsuarioLogin_naLogin_(usuario) {
  var dados = tabelaLogin_() || [], busca = normalizarUsuario(usuario);
  for (var i = 1; i < dados.length; i++) if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === busca) return true;
  return false;
}

// 1º a aba LOGIN (vale a dela se o login existir nas duas); não achou = procura nos externos
function buscarUsuarioLogin_(usuario, fresco) {
  var dados = tabelaLogin_(fresco);
  var busca = normalizarUsuario(usuario);
  for (var i = 1; dados && i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === busca) {
      return { nome: dados[i][COL_LOGIN_USUARIO].toString().trim(), senha: dados[i][COL_LOGIN_SENHA], nivel: dados[i][COL_LOGIN_NIVEL] };
    }
  }
  if (!dados) return null; // sem a aba LOGIN não dá para saber se o login é padrão: ninguém entra
  return buscarExterno_(usuario, fresco);
}

// só número puro vira nível (uma data por engano NÃO vira nível 1)
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

function converterSenhaParaHash_(usuario, senhaDigitada) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) return;
  try {
    var aba = abaLogin_();
    if (!aba) return;
    var dados = aba.getDataRange().getValues(), busca = normalizarUsuario(usuario);
    for (var i = 1; i < dados.length; i++) {
      if (!dados[i][COL_LOGIN_USUARIO] || normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) !== busca) continue;
      var salva = (dados[i][COL_LOGIN_SENHA] || '').toString().trim();
      if (salva && !pareceHash_(salva) && salva === senhaDigitada.toString().trim()) {
        aba.getRange(i + 1, COL_LOGIN_SENHA + 1).setValue(gerarHashSHA256_(senhaDigitada));
        esquecerLogin_();
      }
      return;
    }
  } catch (erro) {
    Logger.log('Senha não convertida para hash: ' + erro.message);
  } finally {
    trava.releaseLock();
  }
}

function montarSessao_(linha) {
  var token = '', tokenErro = '';
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }
  var tokenDia = '';
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  return { sucesso: true, usuario: linha.nome, nivelAcesso: lerNivel_(linha.nivel), token: token, tokenDia: tokenDia, tokenErro: tokenErro,
    foto: fotoDoUsuario_(linha.nomeExibicao || linha.nome), nomeExibicao: linha.nomeExibicao || '', externo: !!linha.externo };
}

// =====================================================================
// FOTO DO USUÁRIO (círculo no topo) — mesma pasta de fotos do organograma dos outros portais.
// Procura pelo nome do login: 1º nome igual + início dos sobrenomes; se não achar, aceita só o 1º nome
// quando existir UMA única foto com ele. Sem foto, o portal mostra as iniciais.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_ID_PASTA_FOTOS';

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
    Logger.log('ERRO: não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos; // não guarda lista vazia: corrigido o acesso, as fotos já aparecem
  }
  try { cache.put('fotos_organograma', JSON.stringify(fotos), 600); } catch (erro) {}
  return fotos;
}

function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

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
    // usuário de loja ("Meu Prata 05", "Rede Fruti 101") não tem foto: fica a sigla
    // (só o nome EXATO da loja; e-mail como "fulano.grupomeuprata@..." é pessoa e tem foto)
    if (/^\s*(meu\s*prata|rede\s*fruti)\s*\d+\s*$/i.test(nomeUsuario)) return '';
    var nome = nomeUsuario.toString().replace(/@.*$/, '').replace(/[._\-]+/g, ' ').replace(/\bgrupo\s*meu\s*prata\b|\bgrupomeuprata\b|\bmeuprata\b/ig, ' ');
    var fotos = lerFotosOrganograma_();
    var id = acharFoto_(nome, fotos);
    if (!id) {
      var primeiro = normalizarNomeFoto_(nome).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiro; });
      if (primeiro && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? imagemDaFoto_(id) : '';
  } catch (erro) {
    return '';
  }
}

// A foto vai DENTRO da resposta (miniatura pequena), lida pelo próprio portal no Drive:
// aparece mesmo se a pasta não estiver compartilhada por link. Fica guardada 6 h.
function imagemDaFoto_(id) {
  var reserva = 'https://lh3.googleusercontent.com/d/' + id + '=w96';
  var cache = CacheService.getScriptCache();
  try { var salvo = cache.get('foto:' + id); if (salvo) return salvo; } catch (erro) {}
  try {
    var arq = DriveApp.getFileById(id);
    var blob = null;
    try { blob = arq.getThumbnail(); } catch (erro) {}
    if (!blob || !blob.getBytes().length) blob = arq.getBlob();
    var bytes = blob.getBytes();
    if (!bytes.length || bytes.length > 70000) return reserva; // foto grande demais sem miniatura: usa o link
    var url = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(bytes);
    try { cache.put('foto:' + id, url, 21600); } catch (erro) {}
    return url;
  } catch (erro) {
    Logger.log('Foto ' + id + ': ' + erro.message);
    return reserva;
  }
}

// Rode no editor para autorizar o Drive e ver quem ficou com foto.
function testarFotosUsuarios() {
  CacheService.getScriptCache().remove('fotos_organograma');
  var fotos = lerFotosOrganograma_();
  Logger.log(fotos.length + ' foto(s) na pasta.');
  var aba = abaLogin_();
  var v = aba ? aba.getDataRange().getValues() : [];
  for (var i = 1; i < v.length; i++) {
    if (!v[i][COL_LOGIN_USUARIO]) continue;
    var f = fotoDoUsuario_(v[i][COL_LOGIN_USUARIO].toString());
    Logger.log((f ? 'OK: ' : 'NAO: ') + v[i][COL_LOGIN_USUARIO] + (f ? '' : ' (sem foto: mostra as iniciais)'));
  }
}

function realizarLogin(usuario, senha) {
  usuario = (usuario || '').toString().trim();
  senha = (senha || '').toString();
  if (!usuario || !senha) return { sucesso: false, mensagem: 'Preencha usuário e senha.' };
  if (usuario.length > 200 || senha.length > 200) return { sucesso: false, mensagem: 'Usuário ou senha incorretos.' };
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };

  aplicarTrocaAprovada_(usuario);
  var linha = buscarUsuarioLogin_(usuario);
  // senha não confere com a memória: confere de novo direto na planilha (a senha pode ter sido trocada há pouco)
  if (!linha || !senhaConfere_(senha, linha.senha)) linha = buscarUsuarioLogin_(usuario, true);
  if (!linha || !senhaConfere_(senha, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: 'Usuário ou senha incorretos.' };
  }
  limparTentativas_(usuario);
  if (!linha.externo && !pareceHash_((linha.senha || '').toString().trim())) converterSenhaParaHash_(linha.nome, senha);
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

function registrarHistorico_(usuario) {
  try {
    var planilha = SpreadsheetApp.getActiveSpreadsheet();
    var aba = planilha.getSheetByName('HISTORICO DE ACESSO');
    if (!aba) { aba = planilha.insertSheet('HISTORICO DE ACESSO'); aba.appendRow(['USUÁRIO', 'DATA', 'HORA']); }
    var agora = new Date(), fuso = Session.getScriptTimeZone();
    aba.appendRow([textoSeguro_(usuario), Utilities.formatDate(agora, fuso, 'dd/MM/yyyy'), Utilities.formatDate(agora, fuso, 'HH:mm:ss')]);
  } catch (erro) {}
}

// ---- Troca de senha por solicitação (fica na planilha do LOGIN, aba SOLICITACOES SENHA) ----
var ABA_SOLICITACOES_SENHA = 'SOLICITACOES SENHA';

function abaSolicitacoesSenha_(criar) {
  var planilha = planilhaLogin_();
  var aba = planilha.getSheetByName(ABA_SOLICITACOES_SENHA);
  if (!aba && criar) {
    aba = planilha.insertSheet(ABA_SOLICITACOES_SENHA);
    aba.appendRow(['DATA DO PEDIDO', 'USUÁRIO', 'NOVA SENHA (HASH)', 'STATUS', 'DATA DA DECISÃO']);
    aba.getRange('A1:E1').setFontWeight('bold');
    aba.setFrozenRows(1);
    var regra = SpreadsheetApp.newDataValidation().requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build();
    aba.getRange('D2:D').setDataValidation(regra);
  }
  return aba;
}

function agoraTexto_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss'); }

function statusTexto_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function colunaDataTrocaSenha_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL || c === COL_LOGIN_USUARIO) continue;
    if (/ALTERA|TROCA|ATUALIZA/.test(statusTexto_(titulos[c]))) return c + 1;
  }
  return 0;
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  if (bloqueadoPorTentativas_(usuario)) return { sucesso: false, mensagem: MSG_BLOQUEIO };
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha || !senhaConfere_(senhaAtual, linha.senha)) {
    registrarErroSenha_(usuario);
    return { sucesso: false, mensagem: 'A senha atual está incorreta.' };
  }
  limparTentativas_(usuario);
  // externo: a senha é do Portal de Links (este projeto nunca grava na aba USUARIOS EXTERNOS)
  if (linha.externo) return { sucesso: false, mensagem: 'Seu acesso é de usuário externo: para trocar a senha, peça ao ADM do Portal de Links.' };
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 6) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 6 caracteres.' };
  if (nova.length > 100) return { sucesso: false, mensagem: 'A nova senha pode ter até 100 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(10000); } catch (erro) { return { sucesso: false, mensagem: 'O portal está ocupado. Tente de novo em instantes.' }; }
  try {
    var aba = abaSolicitacoesSenha_(true);
    var dados = aba.getDataRange().getValues();
    var busca = normalizarUsuario(linha.nome), novoHash = gerarHashSHA256_(nova);
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && statusTexto_(dados[i][3]) === 'PENDENTE') {
        aba.getRange(i + 1, 1, 1, 3).setValues([[agoraTexto_(), textoSeguro_(linha.nome), novoHash]]);
        return { sucesso: true, mensagem: 'Solicitação atualizada. A nova senha passa a valer depois de aprovada.' };
      }
    }
    aba.appendRow([agoraTexto_(), textoSeguro_(linha.nome), novoHash, 'PENDENTE', '']);
    return { sucesso: true, mensagem: 'Solicitação enviada. A nova senha passa a valer depois de aprovada.' };
  } finally {
    trava.releaseLock();
  }
}

function aplicarTrocaAprovada_(usuario) {
  try {
    var aba = abaSolicitacoesSenha_(false);
    if (!aba) return;
    var dados = aba.getDataRange().getValues(), busca = normalizarUsuario(usuario), aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && statusTexto_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;
    var novoHash = (dados[aprovadas[aprovadas.length - 1]][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;
    var abaL = abaLogin_();
    if (!abaL) return;
    var login = abaL.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === busca) {
        abaL.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        esquecerLogin_();
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaL.getRange(j + 1, colData).setValue(agoraTexto_());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// =====================================================================
// ABAS DA PLANILHA DE DADOS (criadas sozinhas na 1ª vez)
// =====================================================================
var ABAS = {
  CAMPANHAS: { nome: 'FOLHETOS', cab: ['ID', 'NOME DO FOLHETO', 'INÍCIO', 'FIM', 'PRAZO PARA PEDIR', 'LOJAS', 'STATUS', 'OBSERVAÇÃO', 'CRIADO EM', 'CRIADO POR', 'AÇÃO NOVO FOLHETO', 'EXCLUÍDOS DA AÇÃO'] },
  PRODUTOS: { nome: 'PRODUTOS DO FOLHETO', cab: ['FOLHETO', 'ORDEM', 'CÓD INTERNO', 'DESCRIÇÃO', 'PREÇO MEU CLUBE', 'PREÇO VENDA'] },
  CATALOGO: { nome: 'CADASTRO PRODUTOS', cab: ['CÓD INTERNO', 'DESCRIÇÃO'] },
  LOJAS: { nome: 'LOJAS', cab: ['LOJA', 'NOME', 'BANDEIRA', 'TAMANHO FAIXA PADRÃO', 'CARTAZ 00 E 01', 'ATIVA'] },
  TAMANHOS: { nome: 'TAMANHOS FAIXA', cab: ['TAMANHO', 'VALOR', 'BANDEIRA', 'ATIVO', 'CABEM (PRODUTOS)'] },
  ENTREGAS: { nome: 'CONTROLE ENTREGA', cab: ['PEDIDO', 'PEÇA', 'DESCRIÇÃO', 'STATUS', 'OBSERVAÇÃO', 'ATUALIZADO EM', 'ATUALIZADO POR'] },
  CONFIG: { nome: 'CONFIGURAÇÕES', cab: ['CHAVE', 'VALOR', 'PARA QUE SERVE'] },
  USUARIOS: { nome: 'USUARIOS PORTAL', cab: ['USUÁRIO (igual à aba LOGIN)', 'PERFIL', 'LOJAS', 'ATIVO', 'ALTERADO EM', 'ALTERADO POR'] },
  PEDIDOS: { nome: 'PEDIDOS', cab: ['ID', 'FOLHETO', 'LOJA', 'CRIADO EM', 'ATUALIZADO EM', 'USUÁRIO', 'STATUS', 'OBS DA LOJA', 'OBS DO MARKETING', 'CONFERIDO POR', 'CONFERIDO EM', 'VALOR FAIXAS', 'VALOR CARTAZES', 'VALOR TOTAL', 'ARQUIVO FORNECEDOR', 'CIENTE ESPAÇO EM BRANCO'] },
  ITENS: { nome: 'PEDIDOS ITENS', cab: ['PEDIDO', 'ORDEM', 'CÓD INTERNO', 'DESCRIÇÃO', 'PREÇO MEU CLUBE', 'PREÇO VENDA', 'MANUAL', 'FAIXA Nº', 'TAMANHO FAIXA', 'CARTAZ QTD', 'CARTAZ 00 QTD', 'CARTAZ 01 QTD'] },
  MENU: { nome: 'MENU PORTAL', cab: ['PERFIL', 'ITEM', 'ORDEM', 'NOME NO MENU', 'ÍCONE', 'MOSTRAR', 'ALTERADO EM', 'ALTERADO POR'] },
  NOTAS: { nome: 'NOTAS MENSAIS', cab: ['CHAVE', 'MÊS', 'FORNECEDOR', 'Nº NOTA FISCAL', 'VALOR DA NOTA', 'NOTA ENVIADA EM', 'PRAZO DE PAGAMENTO', 'ENTREGUE AO FINANCEIRO EM', 'OBSERVAÇÃO', 'ALTERADO EM', 'ALTERADO POR'] },
  FINANCEIRO: { nome: 'FINANCEIRO PEDIDOS', cab: ['PEDIDO', 'ENVIADO AO FORNECEDOR EM', 'PRAZO DE PAGAMENTO', 'Nº NOTA FISCAL', 'NOTA ENVIADA EM', 'ENTREGUE AO FINANCEIRO EM', 'OBSERVAÇÃO', 'ALTERADO EM', 'ALTERADO POR'] },
  RH_TEXTOS: { nome: 'TEXTOS FAIXA RH', cab: ['ID', 'TEXTO DA FAIXA', 'ATIVO', 'ORDEM', 'ALTERADO EM', 'ALTERADO POR'] },
  PEDIDOS_RH: { nome: 'PEDIDOS RH', cab: ['ID', 'LOJA', 'TAMANHO FAIXA', 'QUANTIDADE', 'TEXTO DA FAIXA', 'OBS DO RH', 'STATUS', 'CRIADO EM', 'CRIADO POR', 'ATUALIZADO EM', 'ATUALIZADO POR', 'OBS DO MARKETING', 'CONFERIDO POR', 'CONFERIDO EM', 'VALOR UNITÁRIO', 'VALOR TOTAL'] },
  AVULSOS: { nome: 'VALORES AVULSOS', cab: ['ID', 'LOJA', 'TIPO', 'DESCRIÇÃO', 'VALOR', 'DATA (ENVIO AO FORNECEDOR)', 'PRAZO DE PAGAMENTO', 'Nº NOTA FISCAL', 'NOTA ENVIADA EM', 'ENTREGUE AO FINANCEIRO EM', 'OBSERVAÇÃO', 'LANÇADO EM', 'LANÇADO POR', 'ALTERADO EM', 'ALTERADO POR'] }
};

// Tamanho de faixa mais pedido por loja (planilha CONTROLE FAIXA E CARTAZES, março a novembro/2026)
var LOJAS_INICIAIS = [
  [1, 'LOJA 1', 'MEU PRATA', '6,00 X 1,00'], [2, 'LOJA 2', 'MEU PRATA', '8,00 X 1,00'], [3, 'LOJA 3', 'MEU PRATA', '4,00 X 1,00'],
  [4, 'LOJA 4', 'MEU PRATA', '3,00 X 1,00'], [5, 'LOJA 5', 'MEU PRATA', '8,00 X 1,00'], [6, 'LOJA 6', 'MEU PRATA', '8,00 X 1,00'],
  [7, 'LOJA 7', 'MEU PRATA', '4,00 X 0,70'], [8, 'LOJA 8', 'MEU PRATA', '8,00 X 1,00'], [9, 'LOJA 9', 'MEU PRATA', '8,00 X 1,00'],
  [10, 'LOJA 10', 'MEU PRATA', '10,00 X 0,70'], [11, 'LOJA 11', 'MEU PRATA', '8,00 X 1,00'], [12, 'LOJA 12', 'MEU PRATA', '8,00 X 1,00'],
  [14, 'LOJA 14', 'MEU PRATA', '7,00 X 1,00'], [15, 'LOJA 15', 'MEU PRATA', '6,00 X 1,00'], [16, 'LOJA 16', 'MEU PRATA', '6,00 X 1,00'],
  [17, 'LOJA 17', 'MEU PRATA', '9,00 X 1,00'], [18, 'LOJA 18', 'MEU PRATA', '8,00 X 0,70'], [19, 'LOJA 19', 'MEU PRATA', '8,00 X 1,00'],
  [20, 'LOJA 20', 'MEU PRATA', '8,00 X 1,00'], [21, 'LOJA 21', 'MEU PRATA', '6,00 X 1,00'], [22, 'LOJA 22', 'MEU PRATA', '8,00 X 1,00'],
  [23, 'LOJA 23', 'MEU PRATA', '8,00 X 1,00'], [24, 'LOJA 24', 'MEU PRATA', '6,00 X 1,00'], [25, 'LOJA 25', 'MEU PRATA', '8,00 X 1,00'],
  [101, 'LOJA 101 BARREIRO', 'REDEFRUTI', '10,00 X 1,00'], [102, 'LOJA 102', 'REDEFRUTI', '8,00 X 1,00']
];

// Valores de cada tamanho (planilha CONTROLE FAIXA E CARTAZES, novembro/2026)
var TAMANHOS_INICIAIS = [
  ['1,00 X 0,70', 20, 'MEU PRATA'], ['1,00 X 1,50', 40, 'MEU PRATA'], ['2,00 X 1,00', 48, 'MEU PRATA'], ['3,00 X 1,00', 72, 'MEU PRATA'],
  ['4,00 X 0,70', 48, 'MEU PRATA'], ['4,00 X 0,80', 100, 'MEU PRATA'], ['4,00 X 1,00', 96, 'TODAS'], ['5,00 X 0,80', 125, 'MEU PRATA'],
  ['5,00 X 1,00', 120, 'MEU PRATA'], ['6,00 X 0,70', 72, 'MEU PRATA'], ['6,00 X 1,00', 144, 'TODAS'], ['7,00 X 0,70', 84, 'MEU PRATA'],
  ['7,00 X 0,80', 175, 'MEU PRATA'], ['7,00 X 1,00', 168, 'MEU PRATA'], ['8,00 X 0,70', 96, 'MEU PRATA'], ['8,00 X 1,00', 192, 'TODAS'],
  ['8,00 X 1,40', 240, 'MEU PRATA'], ['9,00 X 0,70', 108, 'MEU PRATA'], ['9,00 X 1,00', 216, 'MEU PRATA'], ['10,00 X 0,70', 120, 'MEU PRATA'],
  ['10,00 X 1,00', 240, 'TODAS'],
  ['8,00 X 0,70 (REDEFRUTI)', 120, 'REDEFRUTI'], ['8,00 X 0,80 VERDE', 200, 'REDEFRUTI'], ['10,00 X 0,70 (REDEFRUTI)', 150, 'REDEFRUTI'],
  ['10,00 X 0,80 VERDE', 250, 'REDEFRUTI']
];

var CONFIG_INICIAL = [
  ['VALOR CARTAZ', 5, 'Valor de cada cartaz (lojas com 1 tamanho)'],
  ['VALOR CARTAZ 00', 5, 'Valor do cartaz tamanho 00 (maior) — lojas 101 e 102'],
  ['VALOR CARTAZ 01', 5, 'Valor do cartaz tamanho 01 (menor) — lojas 101 e 102'],
  ['QTD PADRÃO CARTAZ 00 E 01', 2, 'Quantidade que já vem marcada quando a loja 101/102 escolhe um cartaz'],
  ['MÁXIMO DE ITENS POR FAIXA', 4, 'Quantos produtos cabem em uma faixa (quando o modelo não diz)'],
  ['WHATSAPP FORNECEDOR', '', 'Número do WhatsApp do fornecedor das faixas e cartazes (com DDD)'],
  ['PRAZO PAGAMENTO (DIAS)', 30, 'Dias depois do envio ao fornecedor para o vencimento do pagamento (pode mudar em cada pedido na aba Valores)']
];

// textos prontos que já vêm cadastrados para o RH (o Marketing muda na tela "Pedidos do RH")
var TEXTOS_RH_INICIAIS = [
  'ESTAMOS CONTRATANDO',
  'ESTAMOS CONTRATANDO — VENHA FAZER PARTE DO NOSSO TIME!',
  'TRABALHE CONOSCO — DEIXE SEU CURRÍCULO NO BALCÃO DE ATENDIMENTO',
  'VAGAS ABERTAS — CANDIDATE-SE AQUI',
  'PROCESSO SELETIVO — ENTREGUE SEU CURRÍCULO NA LOJA'
];

function aba_(def) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(def.nome);
  if (!aba) {
    aba = planilha.insertSheet(def.nome);
    aba.getRange(1, 1, 1, def.cab.length).setValues([def.cab]).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    if (def === ABAS.LOJAS) {
      aba.getRange(2, 1, LOJAS_INICIAIS.length, 6).setValues(LOJAS_INICIAIS.map(function (l) {
        return [l[0], l[1], l[2], l[3], l[0] === 101 || l[0] === 102 ? 'SIM' : 'NÃO', 'SIM'];
      }));
    } else if (def === ABAS.TAMANHOS) {
      aba.getRange(2, 1, TAMANHOS_INICIAIS.length, 5).setValues(TAMANHOS_INICIAIS.map(function (t) { return t.concat(['SIM', capacidadePadrao_(t[0])]); }));
      aba.getRange('B2:B').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.CONFIG) {
      aba.getRange('B:B').setNumberFormat('@'); // o número do WhatsApp fica como texto
      aba.getRange(2, 1, CONFIG_INICIAL.length, 3).setValues(CONFIG_INICIAL);
    } else if (def === ABAS.PRODUTOS) {
      aba.getRange('C:C').setNumberFormat('@');
      aba.getRange('E:F').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.FINANCEIRO) {
      aba.getRange('A:G').setNumberFormat('@'); // datas ficam como texto dd/mm/aaaa (sem virar mês/dia trocado)
    } else if (def === ABAS.NOTAS) {
      aba.getRange('A:D').setNumberFormat('@');
      aba.getRange('F:I').setNumberFormat('@');
      aba.getRange('E:E').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.RH_TEXTOS) {
      var agoraT = agoraTexto_();
      aba.getRange(2, 1, TEXTOS_RH_INICIAIS.length, 6).setValues(TEXTOS_RH_INICIAIS.map(function (t, i) { return ['TX-' + ('000' + (i + 1)).slice(-4), t, 'SIM', i + 1, agoraT, 'portal']; }));
    } else if (def === ABAS.PEDIDOS_RH) {
      aba.getRange('A:F').setNumberFormat('@');
      aba.getRange('O:P').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.AVULSOS) {
      aba.getRange('A:D').setNumberFormat('@');
      aba.getRange('F:K').setNumberFormat('@');
      aba.getRange('E:E').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.CATALOGO) {
      aba.getRange('A:A').setNumberFormat('@');
    } else if (def === ABAS.ITENS) {
      aba.getRange('C:C').setNumberFormat('@');
      aba.getRange('E:F').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.PEDIDOS) {
      aba.getRange('L:N').setNumberFormat('"R$" #,##0.00');
    } else if (def === ABAS.CAMPANHAS) {
      aba.getRange('C:E').setNumberFormat('@'); // datas ficam como texto dd/mm/aaaa
    } else if (def === ABAS.USUARIOS) {
      var regra = SpreadsheetApp.newDataValidation().requireValueInList(['ADM', 'MARKETING', 'LOJA'], true).build();
      aba.getRange('B2:B').setDataValidation(regra);
    }
  }
  return aba;
}

// Rode uma vez no editor (opcional): cria todas as abas já com os valores iniciais
function prepararPlanilha() {
  Object.keys(ABAS).forEach(function (k) { aba_(ABAS[k]); });
  Logger.log('Abas prontas: ' + Object.keys(ABAS).map(function (k) { return ABAS[k].nome; }).join(', '));
}

// =====================================================================
// VELOCIDADE: MEMÓRIA RÁPIDA DAS ABAS + "VERSÃO" DOS DADOS
// - Cada aba lida fica guardada na memória do Google (CacheService) por 2 minutos.
// - Toda gravação pelo portal apaga a memória daquela aba e muda a VERSÃO dos dados.
// - Edição feita direto na planilha também (gatilho onEdit abaixo).
// - O navegador pergunta só a versão a cada ~20 s (versaoDados) e baixa tudo apenas quando ela muda.
// =====================================================================
var CACHE_ABA_SEG = 120;
var CACHE_PEDACO = 90000; // a memória aceita até 100 KB por item: textos maiores são divididos

function cacheLer_(chave) {
  try {
    var c = CacheService.getScriptCache(), meta = c.get(chave);
    if (!meta) return null;
    if (meta.indexOf('#partes:') !== 0) return JSON.parse(meta);
    var n = Number(meta.slice(8)), chaves = [];
    for (var i = 0; i < n; i++) chaves.push(chave + '#' + i);
    var partes = c.getAll(chaves), texto = '';
    for (var k = 0; k < n; k++) { if (partes[chaves[k]] == null) return null; texto += partes[chaves[k]]; }
    return JSON.parse(texto);
  } catch (erro) { return null; }
}
function cacheGravar_(chave, valor, segundos) {
  try {
    var c = CacheService.getScriptCache(), texto = JSON.stringify(valor);
    if (texto.length <= CACHE_PEDACO) { c.put(chave, texto, segundos); return; }
    var n = Math.ceil(texto.length / CACHE_PEDACO), partes = {};
    if (n > 40) return; // grande demais (mais de ~3,5 MB): lê direto da planilha
    for (var i = 0; i < n; i++) partes[chave + '#' + i] = texto.substr(i * CACHE_PEDACO, CACHE_PEDACO);
    c.putAll(partes, segundos);
    c.put(chave, '#partes:' + n, segundos);
  } catch (erro) {}
}
function cacheApagar_(chave) { try { CacheService.getScriptCache().remove(chave); } catch (erro) {} }

// datas da planilha viram texto antes de ir para a memória (assim a leitura é igual com ou sem memória)
function celulaTexto_(v) { return v instanceof Date ? textoData_(v) : v; }

// a memória de cada aba leva a versão no nome: qualquer gravação muda a versão e a memória antiga deixa de valer
// (assim nunca fica dado velho, mesmo com duas pessoas gravando ao mesmo tempo)
var VERSAO_NESTA_EXECUCAO = null;
function versaoAtual_() {
  if (VERSAO_NESTA_EXECUCAO === null) VERSAO_NESTA_EXECUCAO = versaoDados();
  return VERSAO_NESTA_EXECUCAO;
}

// Dentro da trava (gravação), a aba é SEMPRE lida direto da planilha: assim duas gravações seguidas
// nunca partem de uma cópia velha e uma não apaga o que a outra acabou de salvar.
var LEITURA_FRESCA = false;
var LIDAS_NA_TRAVA = {};

function linhas_(def) {
  if (LEITURA_FRESCA) {
    if (LIDAS_NA_TRAVA[def.nome]) return LIDAS_NA_TRAVA[def.nome].map(function (l) { return l.slice(); });
    var abaF = aba_(def);
    var vf = abaF.getDataRange().getValues().map(function (l) { return l.map(celulaTexto_); });
    vf.shift();
    LIDAS_NA_TRAVA[def.nome] = vf.map(function (l) { return l.slice(); });
    return vf;
  }
  var chave = 'aba:' + def.nome + ':' + versaoAtual_();
  var salvo = cacheLer_(chave);
  if (salvo) return salvo;
  var aba = aba_(def);
  var v = aba.getDataRange().getValues().map(function (l) { return l.map(celulaTexto_); });
  v.shift();
  cacheGravar_(chave, v, CACHE_ABA_SEG);
  return v;
}

// algo mudou: nova versão → a memória das abas deixa de valer e os navegadores abertos buscam as novidades
function mudou_() {
  var v = String(Date.now()) + Math.floor(Math.random() * 1000);
  VERSAO_NESTA_EXECUCAO = v;
  try { CacheService.getScriptCache().put('versao_dados', v, 21600); } catch (erro) {}
  try { PropertiesService.getScriptProperties().setProperty('VERSAO_DADOS', v); } catch (erro) {}
}

// chamada pelo navegador a cada ~20 s: só devolve um número (não tem dado nenhum), por isso não pede o passe
function versaoDados() {
  try {
    var v = CacheService.getScriptCache().get('versao_dados');
    if (v) return v;
    v = PropertiesService.getScriptProperties().getProperty('VERSAO_DADOS') || '0';
    CacheService.getScriptCache().put('versao_dados', v, 21600);
    return v;
  } catch (erro) { return '0'; }
}

// GATILHO AUTOMÁTICO: alguém editou a planilha à mão → os portais abertos atualizam em segundos
function onEdit(e) {
  try { mudou_(); } catch (erro) {}
}

// Troca só as linhas de UM pedido (aba PEDIDOS ITENS) em vez de regravar a aba inteira:
// os itens de um pedido ficam juntos; apaga o bloco dele e grava os novos no fim (ou por cima, se a quantidade é a mesma).
// Se por algum motivo as linhas do pedido estiverem espalhadas, usa o jeito antigo (regrava tudo).
function trocarLinhasDoPedido_(def, id, novas) {
  var aba = aba_(def), n = def.cab.length;
  var ult = aba.getLastRow();
  var col = ult > 1 ? aba.getRange(2, 1, ult - 1, 1).getValues() : [];
  var achadas = [];
  col.forEach(function (r, i) { if (limpar_(r[0], 20) === id) achadas.push(i + 2); });
  var ajustar = function (l) { var r = l.slice(0, n); while (r.length < n) r.push(''); return r; };
  var juntas = !achadas.length || achadas[achadas.length - 1] - achadas[0] + 1 === achadas.length;
  if (!juntas) {
    regravar_(def, linhas_(def).filter(function (l) { return limpar_(l[0], 20) !== id; }).concat(novas));
    return;
  }
  if (achadas.length && achadas.length === novas.length) {
    aba.getRange(achadas[0], 1, novas.length, n).setValues(novas.map(ajustar)); // mesma quantidade: grava por cima
  } else {
    if (achadas.length) {
      // o Google não deixa apagar todas as linhas que não são o título: garante uma linha sobrando
      if (aba.getMaxRows() - achadas.length <= Math.max(1, aba.getFrozenRows())) aba.insertRowsAfter(aba.getMaxRows(), 1);
      aba.deleteRows(achadas[0], achadas.length);
    }
    if (novas.length) aba.getRange(aba.getLastRow() + 1, 1, novas.length, n).setValues(novas.map(ajustar));
  }
  SpreadsheetApp.flush();
  delete LIDAS_NA_TRAVA[def.nome];
  mudou_();
}

// grava a aba inteira de uma vez (título + linhas)
function regravar_(def, linhas) {
  var aba = aba_(def);
  var n = def.cab.length;
  aba.getRange(1, 1, 1, n).setValues([def.cab]); // títulos sempre atualizados (colunas novas aparecem)
  var ultima = aba.getLastRow();
  if (ultima > 1) aba.getRange(2, 1, ultima - 1, Math.max(n, aba.getLastColumn())).clearContent();
  if (linhas.length) aba.getRange(2, 1, linhas.length, n).setValues(linhas.map(function (l) {
    var r = l.slice(0, n); while (r.length < n) r.push(''); return r;
  }));
  SpreadsheetApp.flush();
  delete LIDAS_NA_TRAVA[def.nome];
  mudou_(); // depois de gravar: os navegadores abertos buscam a novidade
}

// =====================================================================
// UTILITÁRIOS
// =====================================================================
function textoSeguro_(texto) {
  var t = (texto === null || texto === undefined) ? '' : texto.toString();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function limpar_(texto, max) {
  return (texto === null || texto === undefined ? '' : texto.toString()).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().substring(0, max || 200);
}

// "R$ 1.234,56" / "25,9" / 25.9 -> número (ou null)
function numero_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = (v === null || v === undefined ? '' : v.toString()).replace(/R\$|\s/gi, '');
  if (!s) return null;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  var n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function inteiro_(v, min, max) {
  var n = parseInt(v, 10);
  if (!isFinite(n)) n = 0;
  return Math.max(min, Math.min(max, n));
}

function textoData_(valor) {
  if (valor instanceof Date) {
    var fuso = Session.getScriptTimeZone();
    var temHora = valor.getHours() || valor.getMinutes();
    return Utilities.formatDate(valor, fuso, temHora ? 'dd/MM/yyyy HH:mm' : 'dd/MM/yyyy');
  }
  return (valor === null || valor === undefined) ? '' : valor.toString().trim();
}

// "dd/mm/aaaa" (fim do dia) ou "dd/mm/aaaa hh:mm" -> Date
function dataBR_(valor, fimDoDia) {
  if (valor instanceof Date) return valor;
  var m = (valor || '').toString().trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  var ano = Number(m[3]); if (ano < 100) ano += 2000;
  var h = m[4] !== undefined ? Number(m[4]) : (fimDoDia ? 23 : 0);
  var mi = m[5] !== undefined ? Number(m[5]) : (fimDoDia ? 59 : 0);
  return new Date(ano, Number(m[2]) - 1, Number(m[1]), h, mi, fimDoDia && m[4] === undefined ? 59 : 0);
}

function simNao_(v) { return /^(S|SIM|X|1|TRUE|VERDADEIRO)$/i.test(statusTexto_(v)); }

function bandeira_(v) {
  var t = statusTexto_(v).replace(/\s+/g, '');
  if (t.indexOf('REDE') === 0 || t.indexOf('FRUTI') >= 0) return 'REDEFRUTI';
  if (t === 'TODAS' || t === 'TODOS' || t === '') return 'TODAS';
  return 'MEU PRATA';
}

// =====================================================================
// QUEM É QUEM: ADM / MARKETING / LOJA
//   1) aba USUARIOS PORTAL (o ADM define pelo portal)
//   2) nível 0 na aba LOGIN = sempre ADM
//   3) login de loja ("Meu Prata 08", "Rede Fruti 101") = LOJA daquele número
// =====================================================================
function lojasDoTexto_(texto) {
  var lista = [];
  (texto === null || texto === undefined ? '' : texto.toString()).split(/[^0-9]+/).forEach(function (p) {
    var n = parseInt(p, 10);
    if (isFinite(n) && n > 0 && lista.indexOf(n) < 0) lista.push(n);
  });
  return lista;
}

// CONSULTA = só vê folhetos, produtos e o andamento dos pedidos (sem valores); não altera nada
var PERFIS = ['ADM', 'MARKETING', 'LOJA', 'RH', 'CONSULTA', 'SEM ACESSO'];

function perfilDe_(linhaLogin, linhasUsuarios) {
  var nome = linhaLogin.nome, busca = normalizarUsuario(nome);
  var externo = !!linhaLogin.externo;
  var adm = !externo && lerNivel_(linhaLogin.nivel) === NIVEL_ADM; // externo nunca é ADM
  var linhas = linhasUsuarios || linhas_(ABAS.USUARIOS);
  for (var i = 0; i < linhas.length; i++) {
    if (normalizarUsuario(linhas[i][0]) !== busca) continue;
    if (adm) return { perfil: 'ADM', lojas: [], origem: 'nível 0' }; // nível 0 nunca perde o acesso
    if (linhas[i][3] !== '' && !simNao_(linhas[i][3])) return null; // desativado
    var perfil = statusTexto_(linhas[i][1]);
    if (perfil === 'ADM' && externo) return { perfil: 'CONSULTA', lojas: [], origem: 'externo' }; // mesmo escrito ADM na planilha
    if (perfil === 'CONSULTA') return { perfil: 'CONSULTA', lojas: [], origem: 'planilha' };
    if (perfil === 'ADM') return { perfil: 'ADM', lojas: [], origem: 'planilha' };
    if (perfil === 'MARKETING') return { perfil: 'MARKETING', lojas: [], origem: 'planilha' };
    if (perfil === 'LOJA') return { perfil: 'LOJA', lojas: lojasDoTexto_(linhas[i][2]), origem: 'planilha' };
    if (perfil === 'RH') return { perfil: 'RH', lojas: [], origem: 'planilha' }; // RH: pede faixas para qualquer loja
    return null; // SEM ACESSO
  }
  if (externo) return { perfil: 'CONSULTA', lojas: [], origem: 'externo' }; // externo entra como Consulta até o ADM mudar
  return perfilAutomatico_(nome, adm);
}

// sem cadastro na aba USUARIOS PORTAL: nível 0 = ADM; "Meu Prata 08" / "Rede Fruti 101" = LOJA daquele número
function perfilAutomatico_(nome, adm) {
  if (adm) return { perfil: 'ADM', lojas: [], origem: 'automático' };
  var t = nome.toLowerCase().replace(/\s+/g, '');
  if (/meuprata|redefruti|loja/.test(t)) {
    var lojas = lojasDoTexto_(nome);
    if (lojas.length) return { perfil: 'LOJA', lojas: [lojas[lojas.length - 1]], origem: 'automático' };
  }
  return null;
}

// Todos os usuários da aba LOGIN com o perfil que valem hoje (para o ADM começar a gestão pelo portal)
function listaUsuariosGestao_() {
  var cadastro = linhas_(ABAS.USUARIOS), porNome = {};
  cadastro.forEach(function (l) { if (limpar_(l[0])) porNome[normalizarUsuario(l[0])] = l; });
  var v = tabelaLogin_() || [], vistos = {}, lista = [];
  for (var i = 1; i < v.length; i++) {
    var nome = limpar_(v[i][COL_LOGIN_USUARIO], 120);
    if (!nome) continue;
    var k = normalizarUsuario(nome);
    if (vistos[k]) continue;
    vistos[k] = true;
    var nivel = lerNivel_(v[i][COL_LOGIN_NIVEL]), l = porNome[k];
    if (l) {
      lista.push({ usuario: nome, nivel: nivel === 999 ? '' : nivel, perfil: PERFIS.indexOf(statusTexto_(l[1])) >= 0 ? statusTexto_(l[1]) : 'SEM ACESSO', lojas: limpar_(l[2], 100),
        ativo: l[3] === '' || simNao_(l[3]), origem: 'planilha', alteradoEm: textoData_(l[4]), alteradoPor: limpar_(l[5], 80), noLogin: true });
    } else {
      var auto = perfilAutomatico_(nome, nivel === NIVEL_ADM);
      lista.push({ usuario: nome, nivel: nivel === 999 ? '' : nivel, perfil: auto ? auto.perfil : 'SEM ACESSO', lojas: auto ? auto.lojas.join(', ') : '',
        ativo: true, origem: 'automático', alteradoEm: '', alteradoPor: '', noLogin: true });
    }
  }
  // usuários externos (Portal de Links) que podem entrar neste projeto — etiqueta "externo"; nunca ADM
  tabelaExternos_().forEach(function (e) {
    var k = normalizarUsuario(e[0]);
    if (!k || vistos[k] || !situacaoExterno_(e).entra) return;
    vistos[k] = true;
    var l = porNome[k], perfilEx = l ? statusTexto_(l[1]) : 'CONSULTA';
    if (perfilEx === 'ADM' || PERFIS.indexOf(perfilEx) < 0) perfilEx = 'CONSULTA';
    lista.push({ usuario: limpar_(e[0], 120), nomeExterno: limpar_(e[2], 120), nivel: '', perfil: perfilEx, lojas: l ? limpar_(l[2], 100) : '',
      ativo: l ? (l[3] === '' || simNao_(l[3])) : true, origem: l ? 'planilha' : 'automático', alteradoEm: l ? textoData_(l[4]) : '', alteradoPor: l ? limpar_(l[5], 80) : '',
      noLogin: true, externo: true });
  });
  // cadastrados na aba que não existem mais na aba LOGIN (não conseguem entrar)
  cadastro.forEach(function (l) {
    var k = normalizarUsuario(l[0]);
    if (!k || vistos[k]) return;
    lista.push({ usuario: limpar_(l[0], 120), nivel: '', perfil: statusTexto_(l[1]) || 'SEM ACESSO', lojas: limpar_(l[2], 100), ativo: l[3] === '' || simNao_(l[3]),
      origem: 'planilha', alteradoEm: textoData_(l[4]), alteradoPor: limpar_(l[5], 80), noLogin: false });
  });
  return lista;
}

function loginDoPasse_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  return usuario ? buscarUsuarioLogin_(usuario) : null;
}

// Confere o passe e devolve quem está usando. Lança erro 'SESSAO' se o passe venceu.
function contexto_(token) {
  var linha = loginDoPasse_(token);
  if (!linha) throw new Error('SESSAO');
  var p = perfilDe_(linha);
  if (!p) throw new Error('Seu usuário não tem acesso a este portal. Peça ao ADM para cadastrar você na aba de usuários.');
  return { nome: linha.nome, linha: linha, perfil: p.perfil, lojas: p.lojas, equipe: p.perfil === 'ADM' || p.perfil === 'MARKETING', adm: p.perfil === 'ADM', rh: p.perfil === 'RH',
    consulta: p.perfil === 'CONSULTA', externo: !!linha.externo };
}
// gravações: o perfil Consulta só vê
function exigirEscrita_(ctx) {
  if (ctx.consulta) throw new Error('Seu acesso é só de consulta: não é possível alterar nada.');
  return ctx;
}

// respostas das gravações: passe vencido volta como sessaoExpirada (o portal tenta o "manter conectado")
function responder_(fn) {
  try {
    return fn();
  } catch (erro) {
    if (erro && erro.message === 'SESSAO') return { sucesso: false, sessaoExpirada: true, mensagem: 'Sua sessão expirou.' };
    return { sucesso: false, mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// ---- número novo que nunca se repete (PD-, FL-) ----
// maior número já usado na coluna A OU no contador guardado (o contador nunca volta atrás)
function reservarId_(aba, prefixo, digitos) {
  var ult = aba.getLastRow();
  var col = ult > 1 ? aba.getRange(2, 1, ult - 1, 1).getValues() : [];
  var maior = 0;
  col.forEach(function (r) { var n = parseInt((r[0] || '').toString().replace(/\D/g, ''), 10); if (isFinite(n) && n > maior) maior = n; });
  var props = PropertiesService.getScriptProperties(), chave = 'ULTIMO_ID_' + prefixo;
  var prox = Math.max(maior, Number(props.getProperty(chave)) || 0) + 1;
  props.setProperty(chave, String(prox));
  return prefixo + '-' + ('00000' + prox).slice(-digitos);
}
// depois de gravar a linha nova: se o número já existir em outra linha (gravação ao mesmo tempo), troca o da linha nova
function idSemRepetir_(aba, id, prefixo, digitos, ehMinha) {
  SpreadsheetApp.flush();
  var v = aba.getDataRange().getValues(), linhas = [];
  for (var i = 1; i < v.length; i++) if (limpar_(v[i][0], 20) === id) linhas.push(i);
  if (linhas.length <= 1) return id;
  var minha = linhas.filter(function (i) { return ehMinha(v[i]); }).pop();
  if (minha === undefined || minha === linhas[0]) return id; // a mais antiga fica com o número
  var novo = reservarId_(aba, prefixo, digitos);
  aba.getRange(minha + 1, 1).setValue(novo);
  SpreadsheetApp.flush();
  console.warn('Número repetido ' + id + ' trocado por ' + novo);
  return novo;
}

// os itens ficam guardados pelo número do pedido: com número repetido, salvar apagaria os itens da outra loja
function idNaoRepetido_(pedidos, id) {
  var n = 0;
  for (var i = 1; i < pedidos.length; i++) if (limpar_(pedidos[i][0], 20) === id) n++;
  if (n > 1) throw new Error('O pedido ' + id + ' está com o número repetido na planilha. Avise o Marketing para corrigir antes de salvar (função corrigirPedidosRepetidos).');
}

// Rode UMA VEZ no editor (Executar) para consertar pedidos que já ficaram com o número repetido.
// A linha mais antiga fica com o número; as outras ganham número novo. Os itens gravados com o número
// repetido são da ÚLTIMA loja que salvou (o salvamento dela apagou os itens da outra), então vão junto com ela.
function corrigirPedidosRepetidos() {
  var trava = travar_();
  try {
    var aba = aba_(ABAS.PEDIDOS), v = aba.getDataRange().getValues(), porId = {}, log = [];
    for (var i = 1; i < v.length; i++) { var id = limpar_(v[i][0], 20); if (id) (porId[id] = porId[id] || []).push(i); }
    var itens = linhas_(ABAS.ITENS), mudouItens = false;
    Object.keys(porId).forEach(function (id) {
      var ls = porId[id];
      if (ls.length < 2) return;
      // quem salvou por último (criado mais recente) ficou com os itens
      var data = function (i) { var d = dataBR_(v[i][3]); return d ? d.getTime() : 0; };
      var ultima = ls.slice().sort(function (a, b) { return data(b) - data(a) || b - a; })[0];
      ls.forEach(function (i) {
        if (i === ls[0]) return; // a mais antiga mantém o número
        var novo = reservarId_(aba, 'PD', 4);
        aba.getRange(i + 1, 1).setValue(novo);
        if (i === ultima) { itens.forEach(function (l) { if (limpar_(l[0], 20) === id) { l[0] = novo; mudouItens = true; } }); }
        log.push(id + ' (loja ' + v[i][2] + ') virou ' + novo + (i === ultima ? ' e levou os itens' : ''));
      });
      var semItens = ls.filter(function (i) { return i !== ultima; }).map(function (i) { return 'loja ' + v[i][2]; });
      log.push('Peça para refazer/conferir os produtos: ' + semItens.join(', '));
    });
    if (mudouItens) regravar_(ABAS.ITENS, itens);
    SpreadsheetApp.flush(); mudou_();
    var msg = log.length ? log.join('\n') : 'Nenhum número de pedido repetido.';
    console.log(msg);
    return msg;
  } finally {
    trava.releaseLock();
  }
}

function travar_() {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) throw new Error('O portal está ocupado. Tente de novo em instantes.');
  LEITURA_FRESCA = true; LIDAS_NA_TRAVA = {};
  return { releaseLock: function () { LEITURA_FRESCA = false; LIDAS_NA_TRAVA = {}; trava.releaseLock(); } };
}

// =====================================================================
// LEITURAS
// =====================================================================
function lerConfig_() {
  var c = { valorCartaz: 5, valor00: 5, valor01: 5, qtdPadrao2: 2, maxItens: 4, whatsapp: '', prazoDias: 30 };
  linhas_(ABAS.CONFIG).forEach(function (l) {
    var k = statusTexto_(l[0]);
    if (k === 'WHATSAPP FORNECEDOR') { c.whatsapp = (l[1] || '').toString().replace(/\D/g, '').substring(0, 15); return; }
    var v = numero_(l[1]);
    if (v === null) return;
    if (k === 'VALOR CARTAZ') c.valorCartaz = v;
    else if (k === 'VALOR CARTAZ 00') c.valor00 = v;
    else if (k === 'VALOR CARTAZ 01') c.valor01 = v;
    else if (k.indexOf('QTD PADRAO') === 0) c.qtdPadrao2 = Math.max(1, Math.floor(v));
    else if (k.indexOf('MAXIMO DE ITENS') === 0) c.maxItens = Math.max(1, Math.floor(v));
    else if (k.indexOf('PRAZO PAGAMENTO') === 0) c.prazoDias = Math.max(0, Math.min(365, Math.floor(v)));
  });
  return c;
}

function lerLojas_() {
  return linhas_(ABAS.LOJAS).filter(function (l) { return numero_(l[0]) !== null; }).map(function (l) {
    return {
      loja: Math.floor(numero_(l[0])), nome: limpar_(l[1], 60) || ('LOJA ' + l[0]), bandeira: bandeira_(l[2]) === 'REDEFRUTI' ? 'REDEFRUTI' : 'MEU PRATA',
      tamanho: limpar_(l[3], 40), dois: simNao_(l[4]), ativa: l[5] === '' || simNao_(l[5])
    };
  });
}

function lerTamanhos_() {
  return linhas_(ABAS.TAMANHOS).filter(function (l) { return limpar_(l[0]); }).map(function (l) {
    var cabem = numero_(l[4]);
    return { tamanho: limpar_(l[0], 40), valor: numero_(l[1]) || 0, bandeira: bandeira_(l[2]), ativo: l[3] === '' || l[3] === undefined || simNao_(l[3]),
             itens: cabem && cabem > 0 ? Math.min(10, Math.floor(cabem)) : capacidadePadrao_(l[0]) };
  });
}

// "8,00 X 1,00" -> { largura: 8, altura: 1 }
function medidas_(tamanho) {
  var m = (tamanho || '').toString().match(/(\d+(?:[.,]\d+)?)\s*[xX]\s*(\d+(?:[.,]\d+)?)/);
  return m ? { largura: parseFloat(m[1].replace(',', '.')), altura: parseFloat(m[2].replace(',', '.')) } : null;
}

// Quantos produtos cabem quando a planilha não diz (pelo histórico: 3x1 e 4x1 = 2 · 6x1 = 3 · 8x1 e 10x1 = 4)
function capacidadePadrao_(tamanho) {
  var m = medidas_(tamanho);
  if (!m) return 4;
  if (m.largura <= 1.5) return 1;
  if (m.largura <= 4) return 2;
  if (m.largura <= 7) return 3;
  return 4;
}

function lerCampanhas_() {
  return linhas_(ABAS.CAMPANHAS).filter(function (l) { return limpar_(l[0]); }).map(function (l) {
    var prazo = dataBR_(l[4], true);
    return {
      id: limpar_(l[0], 20), nome: limpar_(l[1], 150), inicio: textoData_(l[2]), fim: textoData_(l[3]), prazo: textoData_(l[4]),
      lojas: limpar_(l[5], 200) || 'TODAS', status: statusTexto_(l[6]) || 'ABERTO', obs: (l[7] || '').toString().substring(0, 500),
      criadoEm: textoData_(l[8]), criadoPor: limpar_(l[9], 80), acao: limpar_(l[10], 40),
      excluidos: (l[11] || '').toString().split('|').reduce(function (m, k) { k = k.trim(); if (k) m[k] = true; return m; }, {}),
      prazoPassou: !!(prazo && Date.now() > prazo.getTime())
    };
  });
}

// o folheto vale para esta loja?
function campanhaTemLoja_(c, lojaInfo) {
  var t = statusTexto_(c.lojas).replace(/\s+/g, ' ');
  if (!t || t === 'TODAS' || t === 'TODOS') return true;
  if (/REDE ?FRUTI/.test(t)) return lojaInfo.bandeira === 'REDEFRUTI' || lojasDoTexto_(t).indexOf(lojaInfo.loja) >= 0;
  if (/MEU ?PRATA/.test(t)) return lojaInfo.bandeira === 'MEU PRATA' || lojasDoTexto_(t).indexOf(lojaInfo.loja) >= 0;
  return lojasDoTexto_(t).indexOf(lojaInfo.loja) >= 0;
}

function campanhaAberta_(c) { return c.status === 'ABERTO' && !c.prazoPassou; }

function lerProdutos_(idsCampanha) {
  var mapa = {};
  linhas_(ABAS.PRODUTOS).forEach(function (l) {
    var id = limpar_(l[0], 20);
    if (!id || (idsCampanha && !idsCampanha[id])) return;
    var ordem = numero_(l[1]);
    if (ordem === null) return;
    (mapa[id] = mapa[id] || []).push({ ordem: Math.floor(ordem), cod: limpar_(l[2], 30), descricao: limpar_(l[3], 150), clube: numero_(l[4]), venda: numero_(l[5]) });
  });
  Object.keys(mapa).forEach(function (k) { mapa[k].sort(function (a, b) { return a.ordem - b.ordem; }); });
  return mapa;
}

// =====================================================================
// NOME NA PLACA — a descrição da faixa e do cartaz é IGUAL à da placa promocional.
// Vem da planilha BASE PLACAS PROMOCIONAIS (Gerador de Placas), aba DESCRIÇÕES:
// CÓD. INTERNO → NOME NA PLACA (se não tiver lá, procura na aba OFERTAS, coluna NOME NA PLACA).
// Só troca o que é MOSTRADO e o arquivo do fornecedor; a planilha do portal guarda a descrição original.
// Produto sem nome na placa continua com a descrição que veio do folheto.
// =====================================================================
var PLANILHA_PLACAS_ID = 'COLE_AQUI_ID_PLANILHA_PLACAS';
var PLANILHA_NOVO_FOLHETO_ID = 'COLE_AQUI_ID_PLANILHA_NOVO_FOLHETO'; // 01. NOVO FOLHETO DE PROMOÇÕES (abas ACOES e PROMOCOES)
var CACHE_PLACAS_SEG = 600; // 10 min (o botão "Atualizar nomes da placa" na Gestão busca na hora)

function chaveCodigo_(v) { return limpar_(v, 30).replace(/\.0+$/, '').replace(/^0+(?=\d)/, '').toUpperCase(); }

function colunaPorTitulo_(cab, nomes) {
  var norm = function (t) { return (t || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var alvo = nomes.map(norm);
  for (var i = 0; i < cab.length; i++) if (alvo.indexOf(norm(cab[i])) >= 0) return i;
  return -1;
}

function nomesNaPlaca_(fresco) {
  if (!fresco) { var salvo = cacheLer_('placas:nomes'); if (salvo) return salvo; }
  var mapa = {};
  try {
    var pl = SpreadsheetApp.openById(PLANILHA_PLACAS_ID);
    // 1º as ofertas (mais fracas); depois DESCRIÇÕES por cima (é o cadastro oficial do nome na placa)
    [['OFERTAS'], ['DESCRIÇÕES', 'DESCRICOES']].forEach(function (nomesAba) {
      var aba = null;
      nomesAba.forEach(function (n) { if (!aba) aba = pl.getSheetByName(n); });
      if (!aba || aba.getLastRow() < 2) return;
      var v = aba.getDataRange().getValues();
      var cCod = colunaPorTitulo_(v[0], ['CÓD. INTERNO', 'COD INTERNO', 'CÓDIGO INTERNO']);
      var cNome = colunaPorTitulo_(v[0], ['NOME NA PLACA']);
      if (cCod < 0 || cNome < 0) return;
      for (var i = 1; i < v.length; i++) {
        var k = chaveCodigo_(v[i][cCod]), nome = limpar_(v[i][cNome], 150);
        if (k && nome) mapa[k] = nome;
      }
    });
  } catch (erro) {
    Logger.log('ERRO: não consegui ler a planilha das placas: ' + erro.message);
    return mapa; // não guarda: corrigido o acesso, os nomes já aparecem
  }
  cacheGravar_('placas:nomes', mapa, CACHE_PLACAS_SEG);
  return mapa;
}

// troca a descrição pelo nome na placa (guarda a original em "descricaoSistema")
function aplicarNomePlaca_(item, mapa) {
  var nome = item && item.cod ? mapa[chaveCodigo_(item.cod)] : '';
  if (nome && nome !== item.descricao) { item.descricaoSistema = item.descricao; item.descricao = nome; item.nomePlaca = true; }
  return item;
}
function aplicarNomesPlaca_(produtosPorFolheto, pedidos) {
  var mapa = nomesNaPlaca_();
  if (!Object.keys(mapa).length) return;
  Object.keys(produtosPorFolheto || {}).forEach(function (k) { produtosPorFolheto[k].forEach(function (p) { aplicarNomePlaca_(p, mapa); }); });
  (pedidos || []).forEach(function (p) { p.itens.forEach(function (i) { aplicarNomePlaca_(i, mapa); }); });
}

// Rode no editor uma vez para autorizar e conferir: mostra quantos nomes vieram e alguns exemplos
function testarNomesPlaca() {
  cacheApagar_('placas:nomes');
  var mapa = nomesNaPlaca_(true);
  var ks = Object.keys(mapa);
  Logger.log(ks.length + ' produto(s) com nome na placa.');
  ks.slice(0, 15).forEach(function (k) { Logger.log(k + ' → ' + mapa[k]); });
}

// botão da Gestão: busca os nomes da placa agora (sem esperar os 10 min)
function atualizarNomesPlaca(token) {
  return responder_(function () {
    exigirEquipe_(token);
    cacheApagar_('placas:nomes');
    var n = Object.keys(nomesNaPlaca_(true)).length;
    mudou_();
    return { sucesso: true, mensagem: n ? n + ' produto(s) com nome na placa.' : 'Não encontrei nomes na planilha das placas (confira o acesso).' };
  });
}

function lerPedidos_(filtro) {
  var pedidos = [], porId = {};
  linhas_(ABAS.PEDIDOS).forEach(function (l, i) {
    var id = limpar_(l[0], 20);
    if (!id) return;
    var p = {
      id: id, campanha: limpar_(l[1], 20), loja: Math.floor(numero_(l[2]) || 0), criadoEm: textoData_(l[3]), atualizadoEm: textoData_(l[4]),
      usuario: limpar_(l[5], 80), status: statusTexto_(l[6]) || 'ENVIADO', obsLoja: (l[7] || '').toString().substring(0, 1000),
      obsMkt: (l[8] || '').toString().substring(0, 1000), conferidoPor: limpar_(l[9], 80), conferidoEm: textoData_(l[10]),
      valorFaixas: numero_(l[11]) || 0, valorCartazes: numero_(l[12]) || 0, valor: numero_(l[13]) || 0, arquivo: limpar_(l[14], 300),
      ciente: (l[15] || '').toString().substring(0, 500),
      linha: i + 2, itens: []
    };
    if (filtro && !filtro(p)) return;
    pedidos.push(p);
    porId[id] = p;
  });
  linhas_(ABAS.ITENS).forEach(function (l) {
    var p = porId[limpar_(l[0], 20)];
    if (!p) return;
    p.itens.push({
      ordem: Math.floor(numero_(l[1]) || 0), cod: limpar_(l[2], 30), descricao: limpar_(l[3], 150), clube: numero_(l[4]), venda: numero_(l[5]),
      manual: simNao_(l[6]), faixa: Math.floor(numero_(l[7]) || 0), tamanho: limpar_(l[8], 40),
      cartaz: Math.floor(numero_(l[9]) || 0), c00: Math.floor(numero_(l[10]) || 0), c01: Math.floor(numero_(l[11]) || 0)
    });
  });
  return pedidos;
}

// =====================================================================
// DADOS DO PORTAL (já filtrados por quem está usando)
// =====================================================================
function getDados(token) {
  var ctx;
  try { ctx = contexto_(token); }
  catch (erro) {
    if (erro.message === 'SESSAO') return { sessaoExpirada: true };
    return { semAcesso: true, mensagem: erro.message };
  }

  var lojas = lerLojas_();
  // CONSULTA: folhetos, produtos e o andamento dos pedidos de todas as lojas — sem valores, sem arquivo do fornecedor, sem gestão
  if (ctx.consulta) {
    var tokenC = '';
    try { tokenC = gerarTokenSSO_(ctx.nome); } catch (erro) {}
    var campsC = lerCampanhas_();
    campsC = campsC.slice(Math.max(0, campsC.length - MAX_CAMPANHAS_NA_TELA)).reverse();
    var idsC = {};
    campsC.forEach(function (c) {
      idsC[c.id] = true;
      c.lojasNums = lojas.filter(function (l) { return l.ativa && campanhaTemLoja_(c, l); }).map(function (l) { return l.loja; });
      delete c.excluidos; delete c.acao; delete c.criadoPor;
    });
    var pedC = lerPedidos_(function (p) { return idsC[p.campanha]; }).map(function (p) {
      return { id: p.id, campanha: p.campanha, loja: p.loja, criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm, status: p.status, obsLoja: p.obsLoja, obsMkt: p.obsMkt,
        itens: p.itens.map(function (it) { return { ordem: it.ordem, cod: it.cod, descricao: it.descricao, faixa: it.faixa, tamanho: it.tamanho, cartaz: it.cartaz, c00: it.c00, c01: it.c01, manual: it.manual }; }),
        valorFaixas: 0, valorCartazes: 0, valor: 0 };
    });
    var respC = {
      token: tokenC, usuario: ctx.nome, nomeExibicao: ctx.linha.nomeExibicao || '', externo: ctx.externo, perfil: 'CONSULTA', adm: false, equipe: false, rh: false, consulta: true,
      versao: versaoAtual_(), lojas: lojas, minhasLojas: [], tamanhos: [], config: {}, menu: lerMenu_(),
      campanhas: campsC, produtos: lerProdutos_(idsC), pedidos: pedC, entregas: {}, pedidosRh: [], rhTextos: []
    };
    aplicarNomesPlaca_(respC.produtos, respC.pedidos);
    return respC;
  }
  // RH: só os pedidos de faixa do RH (para qualquer loja), os textos prontos e os modelos/preços de faixa
  if (ctx.rh) {
    var tokenRh = '';
    try { tokenRh = gerarTokenSSO_(ctx.nome); } catch (erro) {}
    return {
      token: tokenRh, usuario: ctx.nome, nomeExibicao: ctx.linha.nomeExibicao || '', externo: ctx.externo, perfil: 'RH', adm: false, equipe: false, rh: true, versao: versaoAtual_(),
      lojas: lojas.filter(function (l) { return l.ativa; }), minhasLojas: [], tamanhos: lerTamanhos_(), config: { prazoDias: lerConfig_().prazoDias }, menu: lerMenu_(),
      campanhas: [], produtos: {}, pedidos: [], entregas: {},
      rhTextos: lerTextosRh_().filter(function (t) { return t.ativo; }), pedidosRh: lerPedidosRh_()
    };
  }
  var lojaPorNum = {};
  lojas.forEach(function (l) { lojaPorNum[l.loja] = l; });
  var minhasLojas = ctx.equipe ? lojas.filter(function (l) { return l.ativa; }) : ctx.lojas.map(function (n) {
    return lojaPorNum[n] || { loja: n, nome: 'LOJA ' + n, bandeira: n >= 100 ? 'REDEFRUTI' : 'MEU PRATA', tamanho: '', dois: false, ativa: true };
  });
  if (!ctx.equipe && !minhasLojas.length) {
    return { semAcesso: true, mensagem: 'Seu usuário ainda não está ligado a nenhuma loja. Peça ao Marketing/ADM para informar a loja na aba de usuários.' };
  }

  var campanhas = lerCampanhas_();
  campanhas = campanhas.slice(Math.max(0, campanhas.length - MAX_CAMPANHAS_NA_TELA)).reverse(); // mais novos primeiro
  var numsMinhas = minhasLojas.map(function (l) { return l.loja; });

  var pedidos;
  var idsCamp = {};
  campanhas.forEach(function (c) { idsCamp[c.id] = true; });
  if (ctx.equipe) {
    pedidos = lerPedidos_(function (p) { return idsCamp[p.campanha]; });
  } else {
    pedidos = lerPedidos_(function (p) { return idsCamp[p.campanha] && numsMinhas.indexOf(p.loja) >= 0; });
    var comPedido = {};
    pedidos.forEach(function (p) { comPedido[p.campanha] = true; });
    campanhas = campanhas.filter(function (c) {
      var vale = minhasLojas.some(function (l) { return campanhaTemLoja_(c, l); });
      return vale && (c.status === 'ABERTO' || comPedido[c.id]);
    });
  }
  campanhas.forEach(function (c) {
    c.lojasNums = lojas.filter(function (l) { return l.ativa && campanhaTemLoja_(c, l); }).map(function (l) { return l.loja; });
  });
  var idsVisiveis = {};
  campanhas.forEach(function (c) { idsVisiveis[c.id] = true; });

  var novoToken = '';
  try { novoToken = gerarTokenSSO_(ctx.nome); } catch (erro) {}

  var resp = {
    token: novoToken, usuario: ctx.nome, nomeExibicao: ctx.linha.nomeExibicao || '', externo: ctx.externo, perfil: ctx.perfil, adm: ctx.adm, equipe: ctx.equipe,
    versao: versaoAtual_(), // o navegador compara com versaoDados() para saber se há novidade
    lojas: ctx.equipe ? lojas : minhasLojas, minhasLojas: numsMinhas,
    tamanhos: lerTamanhos_(), config: lerConfig_(), menu: lerMenu_(),
    campanhas: campanhas, produtos: lerProdutos_(idsVisiveis),
    pedidos: pedidos.map(function (p) { delete p.linha; return p; })
  };
  aplicarNomesPlaca_(resp.produtos, resp.pedidos); // descrição = nome na placa
  if (ctx.equipe) {
    resp.totalCadastro = Math.max(0, aba_(ABAS.CATALOGO).getLastRow() - 1);
    resp.rhTextos = lerTextosRh_();
    resp.pedidosRh = lerPedidosRh_();
  }
  if (ctx.adm) resp.usuarios = listaUsuariosGestao_();

  // controle de envio das faixas e cartazes dos pedidos que aparecem na tela
  var idsPed = {};
  resp.pedidos.forEach(function (p) { idsPed[p.id] = true; });
  resp.entregas = {};
  linhas_(ABAS.ENTREGAS).forEach(function (l) {
    var id = limpar_(l[0], 20);
    if (!idsPed[id]) return;
    (resp.entregas[id] = resp.entregas[id] || {})[limpar_(l[1], 40)] = { status: statusTexto_(l[3]) || 'PENDENTE', obs: (l[4] || '').toString().substring(0, 300), em: textoData_(l[5]), por: limpar_(l[6], 80) };
  });
  return resp;
}

// Procura o código interno no cadastro (e nos folhetos) para mostrar a descrição como exemplo
function buscarProdutoCodigo(token, cod) {
  return responder_(function () {
    contexto_(token);
    var c = limpar_(cod, 30).replace(/^0+(?=\d)/, '');
    if (!c) return { sucesso: false, mensagem: 'Digite o código interno.' };
    var igual = function (v) { return limpar_(v, 30).replace(/^0+(?=\d)/, '').toUpperCase() === c.toUpperCase(); };
    var naPlaca = nomesNaPlaca_()[chaveCodigo_(c)];
    if (naPlaca) return { sucesso: true, descricao: naPlaca, origem: 'placa' };
    var cad = linhas_(ABAS.CATALOGO);
    for (var i = 0; i < cad.length; i++) if (igual(cad[i][0])) return { sucesso: true, descricao: limpar_(cad[i][1], 150), origem: 'cadastro' };
    var prods = linhas_(ABAS.PRODUTOS);
    for (var j = prods.length - 1; j >= 0; j--) if (igual(prods[j][2])) return { sucesso: true, descricao: limpar_(prods[j][3], 150), origem: 'folheto' };
    return { sucesso: false, mensagem: 'Código não encontrado no cadastro. Você pode digitar a descrição mesmo assim.' };
  });
}

// =====================================================================
// PEDIDO DA LOJA (um pedido por loja em cada folheto; enquanto não for conferido, a loja pode alterar)
// d = { campanha, loja, obs, faixas: [tamanho da faixa 1, da faixa 2...], itens: [{ ordem, manual, cod, descricao, clube, venda, faixa, cartaz, c00, c01 }] }
// =====================================================================
// Depois que a loja envia, só Marketing/ADM alteram. A loja só mexe de novo se o Marketing devolver "para ajustar".
var STATUS_EDITAVEL_LOJA = ['AJUSTAR'];

function salvarPedido(token, d) {
  return responder_(function () {
    var ctx = exigirEscrita_(contexto_(token));
    d = d || {};
    var loja = Math.floor(numero_(d.loja) || 0);
    if (!ctx.equipe && ctx.lojas.indexOf(loja) < 0) throw new Error('Você só pode fazer pedidos da sua loja.');
    var lojaInfo = lerLojas_().filter(function (l) { return l.loja === loja; })[0];
    if (!lojaInfo) lojaInfo = { loja: loja, nome: 'LOJA ' + loja, bandeira: loja >= 100 ? 'REDEFRUTI' : 'MEU PRATA', tamanho: '', dois: false, ativa: true };
    if (!loja) throw new Error('Escolha a loja.');

    var camp = lerCampanhas_().filter(function (c) { return c.id === limpar_(d.campanha, 20); })[0];
    if (!camp) throw new Error('Folheto não encontrado.');
    if (!campanhaTemLoja_(camp, lojaInfo) && !ctx.equipe) throw new Error('Este folheto não vale para a sua loja.');
    if (!ctx.equipe) {
      if (camp.status !== 'ABERTO') throw new Error('Este folheto já foi fechado pelo Marketing.');
      if (camp.prazoPassou) throw new Error('O prazo para pedir neste folheto terminou (' + camp.prazo + ').');
    }

    // a loja informou que NÃO VAI PEDIR neste folheto
    if (d.semPedido) return salvarSemPedido_(ctx, camp, loja, limpar_(d.obs, 1000));

    // trava conferida logo no começo: pedido já enviado (ou "não vai pedir") só o Marketing altera
    if (!ctx.equipe) {
      var existente = lerPedidos_(function (p) { return p.campanha === camp.id && p.loja === loja && p.status !== 'CANCELADO'; })[0];
      if (existente && STATUS_EDITAVEL_LOJA.indexOf(existente.status) < 0) {
        throw new Error(existente.status === 'SEM PEDIDO' ? 'A loja informou que não vai pedir neste folheto. Para pedir, fale com o Marketing.'
          : 'Este pedido já foi enviado: agora só o Marketing pode alterar. Se precisar mudar algo, fale com o Marketing.');
      }
    }

    var config = lerConfig_();
    var tamanhos = {};
    var todosTamanhos = lerTamanhos_(), valorDe = {}, cabemNo = {};
    todosTamanhos.forEach(function (t) {
      valorDe[t.tamanho] = t.valor;
      cabemNo[t.tamanho] = t.itens;
      if (ctx.equipe || (t.ativo && (t.bandeira === 'TODAS' || t.bandeira === lojaInfo.bandeira))) tamanhos[t.tamanho] = t.valor;
    });
    // faixa que já estava no pedido com um modelo depois desativado continua valendo
    if (!ctx.equipe) lerPedidos_(function (p) { return p.campanha === camp.id && p.loja === loja; }).forEach(function (p) {
      p.itens.forEach(function (i) { if (i.tamanho && !(i.tamanho in tamanhos) && (i.tamanho in valorDe)) tamanhos[i.tamanho] = valorDe[i.tamanho]; });
    });
    var produtos = {};
    (lerProdutos_()[camp.id] || []).forEach(function (p) { produtos[p.ordem] = p; });

    // faixas: renumera na ordem em que aparecem (sem buracos)
    var faixasEnviadas = Array.isArray(d.faixas) ? d.faixas.slice(0, 20) : [];
    var novaFaixa = {}, faixasFinal = [];
    var itens = Array.isArray(d.itens) ? d.itens.slice(0, 300) : [];
    var linhasItens = [], ordemManual = 101, usadasManual = {}, contagemFaixa = {}, erros = [];

    itens.forEach(function (it) {
      var faixa = inteiro_(it.faixa, 0, 20);
      var c00 = lojaInfo.dois ? inteiro_(it.c00, 0, 50) : 0;
      var c01 = lojaInfo.dois ? inteiro_(it.c01, 0, 50) : 0;
      var cartaz = lojaInfo.dois ? 0 : inteiro_(it.cartaz, 0, 50);
      if (!faixa && !cartaz && !c00 && !c01) return;

      var linha;
      if (it.manual) {
        var desc = limpar_(it.descricao, 150), cod = limpar_(it.cod, 30);
        var clube = numero_(it.clube), venda = numero_(it.venda);
        if (!cod) { erros.push('Produto fora do folheto sem código interno.'); return; }
        if (!desc) { erros.push('Produto ' + cod + ' sem descrição.'); return; }
        if ((clube === null || clube <= 0) && (venda === null || venda <= 0)) { erros.push('Produto ' + cod + ' sem preço (informe Meu Clube ou Venda).'); return; }
        // a ordem do produto fora do folheto (101, 102...) vem da tela; se faltar ou repetir, o servidor numera
        var om = Math.floor(numero_(it.ordem) || 0);
        if (om < 101 || om > 199 || usadasManual[om]) { while (usadasManual[ordemManual]) ordemManual++; om = ordemManual; }
        usadasManual[om] = true;
        linha = [om, textoSeguro_(cod), textoSeguro_(desc), clube && clube > 0 ? clube : '', venda && venda > 0 ? venda : '', 'SIM'];
      } else {
        var p = produtos[Math.floor(numero_(it.ordem) || 0)];
        if (!p) { erros.push('O produto ' + it.ordem + ' não está mais no folheto. Atualize a tela.'); return; }
        linha = [p.ordem, textoSeguro_(p.cod), textoSeguro_(p.descricao), p.clube === null ? '' : p.clube, p.venda === null ? '' : p.venda, 'NÃO'];
      }

      var numFaixa = '', tam = '';
      if (faixa) {
        if (!novaFaixa[faixa]) {
          tam = limpar_(faixasEnviadas[faixa - 1], 40) || lojaInfo.tamanho;
          if (!(tam in tamanhos)) { erros.push('Tamanho de faixa "' + tam + '" não existe na lista de tamanhos.'); return; }
          faixasFinal.push(tam);
          novaFaixa[faixa] = faixasFinal.length;
        }
        numFaixa = novaFaixa[faixa];
        tam = faixasFinal[numFaixa - 1];
        contagemFaixa[numFaixa] = (contagemFaixa[numFaixa] || 0) + 1;
      }
      linhasItens.push(linha.concat([numFaixa, tam, cartaz || '', c00 || '', c01 || '']));
    });

    // FAIXAS DO MESMO MODELO VIRAM UMA SÓ até encher (não se paga faixa com espaço vazio à toa):
    // os produtos ocupam a 1ª faixa do modelo, depois a 2ª... e as faixas que sobram vazias saem.
    (function juntarMesmoModelo() {
      var porFaixa = {};
      linhasItens.forEach(function (l) { if (l[6]) (porFaixa[l[6]] = porFaixa[l[6]] || []).push(l); });
      var grupos = {}, ordemGrupos = [];
      faixasFinal.forEach(function (t, i) {
        if (!grupos[t]) { grupos[t] = []; ordemGrupos.push(t); }
        grupos[t].push(i + 1);
      });
      var novas = [];
      ordemGrupos.forEach(function (t) {
        var itensGrupo = [];
        grupos[t].forEach(function (n) { itensGrupo = itensGrupo.concat(porFaixa[n] || []); });
        var cabe = cabemNo[t] || config.maxItens;
        for (var k = 0; k < itensGrupo.length; k += cabe) {
          novas.push(t);
          itensGrupo.slice(k, k + cabe).forEach(function (l) { l[6] = novas.length; l[7] = t; });
        }
      });
      faixasFinal = novas;
      contagemFaixa = {};
      linhasItens.forEach(function (l) { if (l[6]) contagemFaixa[l[6]] = (contagemFaixa[l[6]] || 0) + 1; });
    })();

    // cada modelo tem a sua quantidade de produtos; faixa incompleta só vai se a loja confirmar o espaço em branco
    var incompletas = [];
    Object.keys(contagemFaixa).forEach(function (n) {
      var tam = faixasFinal[n - 1], cabe = cabemNo[tam] || config.maxItens;
      if (contagemFaixa[n] > cabe) erros.push('A faixa ' + n + ' (' + tam + ') tem ' + contagemFaixa[n] + ' produtos, mas cabem ' + cabe + '.');
      else if (contagemFaixa[n] < cabe) incompletas.push('Faixa ' + n + ' (' + tam + '): ' + contagemFaixa[n] + ' de ' + cabe + ' produtos');
    });
    var ciente = Array.isArray(d.ciente) ? d.ciente.map(function (x) { return limpar_(x, 120); }).filter(String) : [];
    if (incompletas.length && !ctx.equipe && ciente.length < incompletas.length) {
      erros.push('Confirme que está ciente do espaço em branco: ' + incompletas.join(' · ') + '.');
    }
    var textoCiente = incompletas.length ? (ctx.equipe ? 'Marketing confirmou: ' : 'Loja ciente (' + ctx.nome + '): ') + incompletas.join(' · ') : '';
    if (erros.length) throw new Error(erros[0]);
    if (!linhasItens.length) throw new Error('Escolha pelo menos um produto para faixa ou cartaz.');

    var valorFaixas = faixasFinal.reduce(function (s, t) { return s + (tamanhos[t] || 0); }, 0);
    var valorCartazes = linhasItens.reduce(function (s, l) { return s + (Number(l[8]) || 0) * config.valorCartaz + (Number(l[9]) || 0) * config.valor00 + (Number(l[10]) || 0) * config.valor01; }, 0);

    var trava = travar_();
    try {
      var abaP = aba_(ABAS.PEDIDOS);
      var pedidos = abaP.getDataRange().getValues();
      var linhaPedido = 0, id = '', maior = 0;
      for (var i = 1; i < pedidos.length; i++) {
        var n = parseInt((pedidos[i][0] || '').toString().replace(/\D/g, ''), 10);
        if (isFinite(n) && n > maior) maior = n;
        if (limpar_(pedidos[i][1], 20) === camp.id && Math.floor(numero_(pedidos[i][2]) || 0) === loja && statusTexto_(pedidos[i][6]) !== 'CANCELADO') {
          linhaPedido = i + 1; id = limpar_(pedidos[i][0], 20);
        }
      }
      var agora = agoraTexto_(), status;
      if (linhaPedido) idNaoRepetido_(pedidos, id);
      if (linhaPedido) {
        var atual = statusTexto_(pedidos[linhaPedido - 1][6]);
        if (!ctx.equipe && STATUS_EDITAVEL_LOJA.indexOf(atual) < 0) throw new Error('Este pedido já foi enviado: agora só o Marketing pode alterar. Se precisar mudar algo, fale com o Marketing.');
        status = ctx.equipe && atual !== 'SEM PEDIDO' ? (atual || 'ENVIADO') : 'ENVIADO';
        abaP.getRange(linhaPedido, 5, 1, 4).setValues([[agora, textoSeguro_(ctx.nome), status, textoSeguro_(limpar_(d.obs, 1000))]]);
        abaP.getRange(linhaPedido, 12, 1, 3).setValues([[valorFaixas, valorCartazes, valorFaixas + valorCartazes]]);
        abaP.getRange(linhaPedido, 16).setValue(textoSeguro_(textoCiente));
      } else {
        id = reservarId_(abaP, 'PD', 4);
        status = 'ENVIADO';
        abaP.appendRow([id, camp.id, loja, agora, agora, textoSeguro_(ctx.nome), status, textoSeguro_(limpar_(d.obs, 1000)), '', '', '', valorFaixas, valorCartazes, valorFaixas + valorCartazes, '', textoSeguro_(textoCiente)]);
        id = idSemRepetir_(abaP, id, 'PD', 4, function (l) { return limpar_(l[1], 20) === camp.id && Math.floor(numero_(l[2]) || 0) === loja; });
      }

      // troca só os itens deste pedido (sem regravar a aba inteira)
      trocarLinhasDoPedido_(ABAS.ITENS, id, linhasItens.map(function (l) { return [id].concat(l); }));

      return { sucesso: true, id: id, status: status, mensagem: linhaPedido ? 'Pedido ' + id + ' atualizado.' : 'Pedido ' + id + ' enviado ao Marketing.' };
    } finally {
      trava.releaseLock();
    }
  });
}

// "NÃO VOU PEDIR": grava o pedido da loja com status SEM PEDIDO, sem itens e com valor zero.
// Igual ao envio normal: depois de informado, só o Marketing muda (cancelando, a loja pode pedir de novo).
function salvarSemPedido_(ctx, camp, loja, obs) {
  var trava = travar_();
  try {
    var abaP = aba_(ABAS.PEDIDOS);
    var pedidos = abaP.getDataRange().getValues();
    var linhaPedido = 0, id = '', maior = 0, atual = '';
    for (var i = 1; i < pedidos.length; i++) {
      var n = parseInt((pedidos[i][0] || '').toString().replace(/\D/g, ''), 10);
      if (isFinite(n) && n > maior) maior = n;
      if (limpar_(pedidos[i][1], 20) === camp.id && Math.floor(numero_(pedidos[i][2]) || 0) === loja && statusTexto_(pedidos[i][6]) !== 'CANCELADO') {
        linhaPedido = i + 1; id = limpar_(pedidos[i][0], 20); atual = statusTexto_(pedidos[i][6]);
      }
    }
    if (linhaPedido) idNaoRepetido_(pedidos, id);
    if (linhaPedido && !ctx.equipe && STATUS_EDITAVEL_LOJA.indexOf(atual) < 0) {
      throw new Error(atual === 'SEM PEDIDO' ? 'A loja já informou que não vai pedir neste folheto.' : 'Este pedido já foi enviado: agora só o Marketing pode alterar.');
    }
    var agora = agoraTexto_();
    if (linhaPedido) {
      abaP.getRange(linhaPedido, 5, 1, 4).setValues([[agora, textoSeguro_(ctx.nome), 'SEM PEDIDO', textoSeguro_(obs)]]);
      abaP.getRange(linhaPedido, 12, 1, 3).setValues([[0, 0, 0]]);
      abaP.getRange(linhaPedido, 16).setValue('');
    } else {
      id = reservarId_(abaP, 'PD', 4);
      abaP.appendRow([id, camp.id, loja, agora, agora, textoSeguro_(ctx.nome), 'SEM PEDIDO', textoSeguro_(obs), '', '', '', 0, 0, 0, '', '']);
      id = idSemRepetir_(abaP, id, 'PD', 4, function (l) { return limpar_(l[1], 20) === camp.id && Math.floor(numero_(l[2]) || 0) === loja; });
    }
    trocarLinhasDoPedido_(ABAS.ITENS, id, []);
    return { sucesso: true, id: id, status: 'SEM PEDIDO', mensagem: 'Registrado: a loja não vai pedir faixas nem cartazes neste folheto.' };
  } finally {
    trava.releaseLock();
  }
}

// Marketing: CONFERIDO / AJUSTAR (volta para a loja) / ENVIADO / CANCELADO. Loja: só CANCELADO no próprio pedido ainda não conferido.
function mudarStatusPedido(token, id, status, obsMkt) {
  return responder_(function () {
    var ctx = exigirEscrita_(contexto_(token));
    status = statusTexto_(status);
    var permitidos = ctx.equipe ? ['ENVIADO', 'AJUSTAR', 'CONFERIDO', 'CANCELADO', 'ENVIADO AO FORNECEDOR'] : ['CANCELADO'];
    if (permitidos.indexOf(status) < 0) throw new Error('Status não permitido.');
    obsMkt = limpar_(obsMkt, 1000);
    if (status === 'AJUSTAR' && !obsMkt) throw new Error('Escreva para a loja o que precisa ser ajustado.');

    var trava = travar_();
    try {
      var aba = aba_(ABAS.PEDIDOS);
      var v = aba.getDataRange().getValues();
      for (var i = 1; i < v.length; i++) {
        if (limpar_(v[i][0], 20) !== limpar_(id, 20)) continue;
        var loja = Math.floor(numero_(v[i][2]) || 0);
        var atual = statusTexto_(v[i][6]);
        if (!ctx.equipe) {
          if (ctx.lojas.indexOf(loja) < 0) throw new Error('Pedido de outra loja.');
          if (STATUS_EDITAVEL_LOJA.indexOf(atual) < 0) throw new Error('Este pedido já foi enviado: só o Marketing pode cancelar.');
        }
        // confere ANTES de gravar qualquer coisa
        if (status === 'ENVIADO AO FORNECEDOR' && ['CONFERIDO', 'ENVIADO AO FORNECEDOR'].indexOf(atual) < 0) throw new Error('Só pedido conferido pode seguir para o fornecedor.');
        // marcar/desmarcar "enviado ao fornecedor" (tela de imagens) não mexe no recado nem em quem conferiu
        var soEnvio = status === 'ENVIADO AO FORNECEDOR' || (status === 'CONFERIDO' && atual === 'ENVIADO AO FORNECEDOR');
        aba.getRange(i + 1, 7).setValue(status);
        if (ctx.equipe && !soEnvio) aba.getRange(i + 1, 9).setValue(textoSeguro_(obsMkt));
        if (status === 'CONFERIDO' && !soEnvio) aba.getRange(i + 1, 10, 1, 2).setValues([[textoSeguro_(ctx.nome), agoraTexto_()]]);
        aba.getRange(i + 1, 5).setValue(agoraTexto_());
        if (status === 'ENVIADO AO FORNECEDOR' && atual !== status) registrarEnvio_([limpar_(id, 20)], true, ctx.nome);
        if (status === 'CONFERIDO' && atual === 'ENVIADO AO FORNECEDOR') registrarEnvio_([limpar_(id, 20)], false, ctx.nome);
        var nomes = { 'ENVIADO AO FORNECEDOR': 'marcado como enviado ao fornecedor', ENVIADO: 'voltou para "Para conferir"', AJUSTAR: 'devolvido para a loja ajustar', CONFERIDO: atual === 'ENVIADO AO FORNECEDOR' ? 'voltou para "Conferido" (não enviado)' : 'conferido', CANCELADO: atual === 'SEM PEDIDO' ? 'liberado: a loja pode pedir de novo' : 'cancelado' };
        SpreadsheetApp.flush(); mudou_();
        return { sucesso: true, mensagem: 'Pedido ' + id + ' ' + nomes[status] + '.' };
      }
      throw new Error('Pedido não encontrado.');
    } finally {
      trava.releaseLock();
    }
  });
}

// =====================================================================
// FOLHETOS E PRODUTOS (Marketing / ADM)
// =====================================================================
function exigirEquipe_(token) {
  var ctx = contexto_(token);
  if (!ctx.equipe) throw new Error('Somente Marketing e ADM podem fazer isso.');
  return ctx;
}

function dataValida_(texto, obrigatoria, nome) {
  var t = limpar_(texto, 20);
  if (!t) { if (obrigatoria) throw new Error('Preencha ' + nome + '.'); return ''; }
  if (!dataBR_(t)) throw new Error(nome.charAt(0).toUpperCase() + nome.slice(1) + ' inválida. Use dd/mm/aaaa (ou dd/mm/aaaa hh:mm).');
  return t;
}

function salvarCampanha(token, d) {
  return responder_(function () {
    var ctx = exigirEquipe_(token);
    d = d || {};
    var nome = limpar_(d.nome, 150);
    if (!nome) throw new Error('Dê um nome ao folheto.');
    var inicio = dataValida_(d.inicio, false, 'a data de início');
    var fim = dataValida_(d.fim, false, 'a data de fim');
    var prazo = dataValida_(d.prazo, false, 'o prazo para pedir');
    var lojas = limpar_(d.lojas, 200) || 'TODAS';
    var status = statusTexto_(d.status) === 'FECHADO' ? 'FECHADO' : 'ABERTO';
    var obs = limpar_(d.obs, 500);
    var acao = d.acao === undefined ? null : limpar_(d.acao, 40); // ação do NOVO FOLHETO ligada (null = não mexe)

    var trava = travar_();
    try {
      var aba = aba_(ABAS.CAMPANHAS);
      var v = aba.getDataRange().getValues();
      var id = limpar_(d.id, 20);
      if (id) {
        for (var i = 1; i < v.length; i++) {
          if (limpar_(v[i][0], 20) === id) {
            aba.getRange(i + 1, 2, 1, 7).setValues([[textoSeguro_(nome), inicio, fim, prazo, textoSeguro_(lojas), status, textoSeguro_(obs)]]);
            if (acao !== null && acao !== limpar_(v[i][10], 40)) aba.getRange(i + 1, 11, 1, 2).setValues([[textoSeguro_(acao), '']]); // trocou a ação: zera os excluídos
            SpreadsheetApp.flush(); mudou_();
            return { sucesso: true, id: id, mensagem: 'Folheto salvo.' };
          }
        }
        throw new Error('Folheto não encontrado.');
      }
      var maior = 0;
      for (var j = 1; j < v.length; j++) {
        var n = parseInt((v[j][0] || '').toString().replace(/\D/g, ''), 10);
        if (isFinite(n) && n > maior) maior = n;
      }
      id = reservarId_(aba, 'FL', 3);
      aba.getRange(1, 1, 1, ABAS.CAMPANHAS.cab.length).setValues([ABAS.CAMPANHAS.cab]); // título da coluna nova (AÇÃO NOVO FOLHETO)
      aba.appendRow([id, textoSeguro_(nome), inicio, fim, prazo, textoSeguro_(lojas), status, textoSeguro_(obs), agoraTexto_(), textoSeguro_(ctx.nome), textoSeguro_(acao || ''),
        // produtos da ação que o Marketing tirou antes de criar (não voltam ao atualizar)
        acao && Array.isArray(d.excluidos) ? textoSeguro_(d.excluidos.slice(0, 500).map(function (p) { return chaveProduto_(p && p.cod, p && p.descricao); }).join(' | ')).substring(0, 45000) : '']);
      SpreadsheetApp.flush(); mudou_();
      return { sucesso: true, id: id, mensagem: 'Folheto criado. Agora inclua os produtos.' };
    } finally {
      trava.releaseLock();
    }
  });
}

// chave do produto para "excluídos da ação": código interno (sem zeros à esquerda) ou a descrição
function chaveProduto_(cod, desc) { var c = chaveCodigo_(cod); return c ? 'C:' + c : 'D:' + limpar_(desc, 150).toUpperCase(); }
function gravarExcluidos_(id, chaves) {
  var aba = aba_(ABAS.CAMPANHAS);
  var v = aba.getRange(1, 1, aba.getLastRow(), 1).getValues();
  for (var i = 1; i < v.length; i++) {
    if (limpar_(v[i][0], 20) === id) {
      aba.getRange(1, 1, 1, ABAS.CAMPANHAS.cab.length).setValues([ABAS.CAMPANHAS.cab]);
      aba.getRange(i + 1, 12).setValue(textoSeguro_(chaves.join(' | ')).substring(0, 45000));
      SpreadsheetApp.flush(); delete LIDAS_NA_TRAVA[ABAS.CAMPANHAS.nome]; mudou_();
      return;
    }
  }
}

// Excluir folheto: só sem pedidos (com pedido, deixe FECHADO). Apaga também os produtos dele.
function excluirCampanha(token, idCampanha) {
  return responder_(function () {
    exigirEquipe_(token);
    var id = limpar_(idCampanha, 20);
    var trava = travar_();
    try {
      var camps = linhas_(ABAS.CAMPANHAS).filter(function (l) { return limpar_(l[0], 20); });
      var resto = camps.filter(function (l) { return limpar_(l[0], 20) !== id; });
      if (resto.length === camps.length) throw new Error('Folheto ' + id + ' não encontrado.');
      var peds = linhas_(ABAS.PEDIDOS).filter(function (l) { return limpar_(l[1], 20) === id; }).length;
      if (peds) throw new Error('O folheto ' + id + ' tem ' + peds + ' pedido(s) e não pode ser excluído. Deixe ele como Fechado.');
      regravar_(ABAS.CAMPANHAS, resto);
      regravar_(ABAS.PRODUTOS, linhas_(ABAS.PRODUTOS).filter(function (l) { return limpar_(l[0], 20) !== id; }));
    } finally {
      trava.releaseLock();
    }
    return { sucesso: true, mensagem: 'Folheto ' + id + ' excluído.' };
  });
}

// lista = [{ ordem (vazio = novo), cod, descricao, clube, venda }]
// modo: 'editar' (a lista é a lista completa; quem ficou de fora sai) · 'adicionar' (vai para o fim) · 'substituir' (troca tudo, ordem 01..)
function salvarProdutosCampanha(token, idCampanha, lista, modo) {
  return responder_(function () {
    exigirEquipe_(token);
    var id = limpar_(idCampanha, 20);
    var camp = lerCampanhas_().filter(function (c) { return c.id === id; })[0];
    if (!camp) throw new Error('Folheto não encontrado.');
    lista = Array.isArray(lista) ? lista.slice(0, 1000) : [];
    modo = ['adicionar', 'substituir', 'sincronizar'].indexOf(modo) >= 0 ? modo : 'editar';

    var limpos = [], erros = [];
    lista.forEach(function (p, i) {
      var desc = limpar_(p.descricao, 150);
      if (!desc) return;
      var clube = numero_(p.clube), venda = numero_(p.venda);
      if (p.clube !== '' && p.clube !== null && p.clube !== undefined && clube === null) erros.push('Linha ' + (i + 1) + ': preço Meu Clube inválido.');
      if (p.venda !== '' && p.venda !== null && p.venda !== undefined && venda === null) erros.push('Linha ' + (i + 1) + ': preço de venda inválido.');
      if ((clube === null || clube <= 0) && (venda === null || venda <= 0)) erros.push('Linha ' + (i + 1) + ' (' + desc + '): informe o preço Meu Clube ou o preço de venda.');
      limpos.push({ ordem: Math.floor(numero_(p.ordem) || 0), cod: limpar_(p.cod, 30), descricao: desc, clube: clube && clube > 0 ? clube : '', venda: venda && venda > 0 ? venda : '' });
    });
    if (erros.length) throw new Error(erros.slice(0, 3).join(' · ') + (erros.length > 3 ? ' (e mais ' + (erros.length - 3) + ')' : ''));

    var trava = travar_();
    try {
      var todos = linhas_(ABAS.PRODUTOS);
      var outros = todos.filter(function (l) { return limpar_(l[0], 20) !== id; });
      var atuais = todos.filter(function (l) { return limpar_(l[0], 20) === id; });
      var maior = atuais.reduce(function (m, l) { return Math.max(m, Math.floor(numero_(l[1]) || 0)); }, 0);
      var temPedido = linhas_(ABAS.PEDIDOS).some(function (l) { return limpar_(l[1], 20) === id && statusTexto_(l[6]) !== 'CANCELADO'; });

      var novos;
      if (modo === 'substituir') {
        if (temPedido) throw new Error('Já existem pedidos neste folheto: não dá para substituir a lista inteira (a ordem mudaria). Use "Adicionar ao fim" ou edite os produtos.');
        novos = limpos.map(function (p, i) { return [id, i + 1, p.cod, p.descricao, p.clube, p.venda]; });
      } else if (modo === 'adicionar') {
        novos = atuais.concat(limpos.map(function (p) { maior++; return [id, maior, p.cod, p.descricao, p.clube, p.venda]; }));
      } else if (modo === 'sincronizar') {
        // NOVO FOLHETO: quem já existe (mesmo código ou mesma descrição) mantém a ordem e recebe preço/descrição novos;
        // os novos vão para o fim; quem não está na ação (colado à mão ou retirado da ação) continua no folheto
        var chave = function (cod, desc) { return cod ? 'C:' + chaveCodigo_(cod) : 'D:' + limpar_(desc, 150).toUpperCase(); };
        // o que o Marketing excluiu deste folheto não volta ao atualizar
        var excl = camp.excluidos;
        var pulados = limpos.length;
        limpos = limpos.filter(function (p) { return !excl[chaveProduto_(p.cod, p.descricao)]; });
        pulados -= limpos.length;
        var porChave = {}, usados = {};
        atuais.forEach(function (l) { porChave[chave(l[2], l[3])] = l; porChave['D:' + limpar_(l[3], 150).toUpperCase()] = porChave['D:' + limpar_(l[3], 150).toUpperCase()] || l; });
        novos = [];
        limpos.forEach(function (p) {
          var l = porChave[chave(p.cod, p.descricao)] || porChave['D:' + p.descricao.toUpperCase()];
          var ordem = l && !usados[l[1]] ? Math.floor(numero_(l[1]) || 0) : ++maior;
          usados[ordem] = true;
          novos.push([id, ordem, p.cod, p.descricao, p.clube, p.venda]);
        });
        atuais.forEach(function (l) { var o = Math.floor(numero_(l[1]) || 0); if (!usados[o]) novos.push(l); });
        novos.sort(function (a, b) { return a[1] - b[1]; });
      } else {
        var existentes = {};
        atuais.forEach(function (l) { existentes[Math.floor(numero_(l[1]) || 0)] = true; });
        novos = limpos.map(function (p) {
          var ordem = p.ordem && existentes[p.ordem] ? p.ordem : ++maior;
          return [id, ordem, p.cod, p.descricao, p.clube, p.venda];
        });
        novos.sort(function (a, b) { return a[1] - b[1]; });
      }
      if (novos.some(function (l) { return l[1] > 100; })) throw new Error('O folheto pode ter até 100 produtos (do 101 em diante são os produtos que a loja inclui à mão).');
      novos = novos.map(function (l) { return [l[0], l[1], textoSeguro_(l[2]), textoSeguro_(l[3]), l[4], l[5]]; });
      regravar_(ABAS.PRODUTOS, outros.concat(novos));
      // folheto ligado a uma ação: guarda quem foi excluído (para o "Atualizar do NOVO FOLHETO" não trazer de volta)
      if (camp.acao && modo !== 'sincronizar') {
        var ficou = {}, excl2 = {};
        novos.forEach(function (l) { ficou[chaveProduto_(l[2], l[3])] = true; });
        Object.keys(camp.excluidos).forEach(function (k) { if (!ficou[k]) excl2[k] = true; });
        atuais.forEach(function (l) { var k = chaveProduto_(l[2], l[3]); if (!ficou[k]) excl2[k] = true; });
        gravarExcluidos_(id, Object.keys(excl2));
      }
      return { sucesso: true, total: novos.length, mensagem: novos.length + ' produto(s) no folheto.' + (typeof pulados === 'number' && pulados ? ' (' + pulados + ' excluído(s) por você não voltaram)' : '') };
    } finally {
      trava.releaseLock();
    }
  });
}

// =====================================================================
// NOVO FOLHETO DE PROMOÇÕES (abas ACOES e PROMOCOES desta mesma planilha)
// O folheto do portal pode ser criado/atualizado a partir de uma AÇÃO: nome, período, lojas e produtos.
// Produtos: COD_INTERNO · DESCRICAO_ENCARTE (sabores com a mesma descrição = 1 linha, como no anúncio e na placa)
// · PRECO_CLUBE · PRECO_PROMO (ou PRECO_VENDA_MP/RF), na ordem CAPA → FRENTE → VERSO, linha e posição.
// Itens CANCELADOS ficam de fora.
// =====================================================================
// a planilha do NOVO FOLHETO é aberta no máximo uma vez por chamada
var PLANILHA_NF_MEMO = null;
// colunaFiltro/valorFiltro (opcional): lê só o trecho de linhas onde essa coluna tem esse valor
// (ex.: só as linhas de UMA ação na aba PROMOCOES, em vez das milhares de linhas da aba inteira)
function abaNovoFolheto_(nome, colunaFiltro, valorFiltro) {
  // procura a aba pelo nome sem acento/espaço (ACOES = AÇÕES); 1º nesta planilha, depois na planilha do NOVO FOLHETO
  var norm = function (t) { return (t || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var achar = function (pl) { return pl.getSheets().filter(function (s) { return norm(s.getName()) === norm(nome); })[0] || null; };
  var aba = null;
  try { aba = achar(PLANILHA_NF_MEMO || (PLANILHA_NF_MEMO = SpreadsheetApp.openById(PLANILHA_NOVO_FOLHETO_ID))); } catch (e) {
    throw new Error('Não consegui abrir a planilha do NOVO FOLHETO (' + e.message + '). A conta que publicou o portal precisa ter acesso a ela.');
  }
  if (!aba) { try { aba = achar(SpreadsheetApp.getActiveSpreadsheet()); } catch (e) {} }
  if (!aba) throw new Error('Não encontrei a aba ' + nome + ' na planilha do NOVO FOLHETO.');
  var ultL = aba.getLastRow(), ultC = aba.getLastColumn();
  if (ultL < 1 || ultC < 1) return { linhas: [], col: function () { return -1; } };
  var cab = aba.getRange(1, 1, 1, ultC).getValues()[0].map(norm);
  var col = function () { for (var i = 0; i < arguments.length; i++) { var k = cab.indexOf(arguments[i]); if (k >= 0) return k; } return -1; };
  var v = [];
  if (ultL > 1) {
    var kf = colunaFiltro ? cab.indexOf(colunaFiltro) : -1;
    if (kf >= 0) {
      // 1 coluna para achar onde a ação começa e termina; depois só esse trecho, com todas as colunas
      var ids = aba.getRange(2, kf + 1, ultL - 1, 1).getValues(), alvo = limpar_(valorFiltro, 40), ini = -1, fim = -1;
      ids.forEach(function (r, i) { if (limpar_(r[0], 40) === alvo) { if (ini < 0) ini = i; fim = i; } });
      if (ini >= 0) v = aba.getRange(ini + 2, 1, fim - ini + 1, ultC).getValues();
    } else {
      v = aba.getRange(2, 1, ultL - 1, ultC).getValues();
    }
  }
  return { linhas: v, col: col };
}
// data da planilha (Date, "dd/mm/aaaa" ou "m/d/aaaa") → "dd/mm/aaaa"
function dataDaCelula_(v) {
  if (v instanceof Date) return dataCurta_(v);
  var m = (v || '').toString().trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return '';
  var a = Number(m[1]), b = Number(m[2]), ano = Number(m[3]); if (ano < 100) ano += 2000;
  var dia = a, mes = b;
  if (b > 12 && a <= 12) { dia = b; mes = a; } // m/d/aaaa
  return ('0' + dia).slice(-2) + '/' + ('0' + mes).slice(-2) + '/' + ano;
}
function lerAcoes_() {
  var t = abaNovoFolheto_('ACOES');
  var c = { id: t.col('IDACAO'), tipo: t.col('TIPOACAO'), num: t.col('NUMERO'), tema: t.col('NOMETEMA'), band: t.col('BANDEIRA'), lojas: t.col('LOJAS'),
    ini: t.col('INICIO'), fim: t.col('FIM'), st: t.col('STATUS'), qtd: t.col('QTDITENS') };
  if (c.id < 0) throw new Error('A aba ACOES não tem a coluna ID_ACAO.');
  var g = function (l, k) { return k >= 0 ? l[k] : ''; };
  return t.linhas.filter(function (l) { return limpar_(g(l, c.id), 40); }).map(function (l) {
    return { id: limpar_(g(l, c.id), 40), tipo: limpar_(g(l, c.tipo), 40), numero: limpar_(g(l, c.num), 10), tema: limpar_(g(l, c.tema), 100), bandeira: limpar_(g(l, c.band), 40),
      lojas: limpar_(g(l, c.lojas), 200), inicio: dataDaCelula_(g(l, c.ini)), fim: dataDaCelula_(g(l, c.fim)), status: statusTexto_(g(l, c.st)), qtd: numero_(g(l, c.qtd)) || 0 };
  });
}
function produtosDaAcao_(acao) {
  var t = abaNovoFolheto_('PROMOCOES', 'IDACAO', acao.id); // só as linhas desta ação (o filtro por ID continua abaixo)
  var c = { id: t.col('IDACAO'), cod: t.col('CODINTERNO'), enc: t.col('DESCRICAOENCARTE'), ciss: t.col('DESCRICAOCISS'), clube: t.col('PRECOCLUBE'), promo: t.col('PRECOPROMO'),
    vmp: t.col('PRECOVENDAMP'), vrf: t.col('PRECOVENDARF'), st: t.col('STATUSITEM'), pos: t.col('POSICAO'), linha: t.col('LINHA'), posNum: t.col('POSICAONUM'),
    grupo: t.col('GRUPOFOLHETO', 'FAMILIA') };
  var g = function (l, k) { return k >= 0 ? l[k] : ''; };
  var rf = /FRUTI/i.test(acao.bandeira) && !/PRATA/i.test(acao.bandeira);
  var rank = { CAPA: 0, FRENTE: 1, VERSO: 2 };
  var grupos = {}, ordem = [], cancelados = 0;
  t.linhas.forEach(function (l, i) {
    if (limpar_(g(l, c.id), 40) !== acao.id) return;
    if (statusTexto_(g(l, c.st)) === 'CANCELADO') { cancelados++; return; }
    var desc = limpar_(g(l, c.enc), 150) || limpar_(g(l, c.ciss), 150);
    if (!desc) return;
    // família = 1 linha: mesmo GRUPO_FOLHETO (ou, sem grupo, mesma descrição do encarte)
    var grupo = limpar_(g(l, c.grupo), 100);
    var k = grupo ? 'G:' + grupo.toUpperCase() : 'D:' + desc.toUpperCase();
    if (!grupos[k]) {
      grupos[k] = { cod: limpar_(g(l, c.cod), 30), descricao: desc, clube: numero_(g(l, c.clube)), venda: numero_(g(l, c.promo)) || numero_(g(l, rf ? c.vrf : c.vmp)) || numero_(g(l, rf ? c.vmp : c.vrf)),
        pos: rank[statusTexto_(g(l, c.pos))] !== undefined ? rank[statusTexto_(g(l, c.pos))] : 3, linha: numero_(g(l, c.linha)), posNum: numero_(g(l, c.posNum)), i: i, sabores: 1 };
      ordem.push(grupos[k]);
    } else {
      grupos[k].sabores++;
      if (!grupos[k].cod) grupos[k].cod = limpar_(g(l, c.cod), 30);
      if (!grupos[k].clube) grupos[k].clube = numero_(g(l, c.clube));
      if (!grupos[k].venda) grupos[k].venda = numero_(g(l, c.promo)) || numero_(g(l, rf ? c.vrf : c.vmp));
    }
  });
  ordem.sort(function (a, b) {
    return (a.pos - b.pos) || ((a.linha === null ? 999 : a.linha) - (b.linha === null ? 999 : b.linha)) || ((a.posNum === null ? 999 : a.posNum) - (b.posNum === null ? 999 : b.posNum)) || (a.i - b.i);
  });
  var semPreco = ordem.filter(function (p) { return !(p.clube > 0) && !(p.venda > 0); });
  return {
    produtos: ordem.filter(function (p) { return p.clube > 0 || p.venda > 0; }).map(function (p) { return { cod: p.cod, descricao: p.descricao, clube: p.clube > 0 ? p.clube : '', venda: p.venda > 0 ? p.venda : '', sabores: p.sabores }; }),
    semPreco: semPreco.map(function (p) { return p.descricao; }), cancelados: cancelados
  };
}
function sugestaoFolheto_(a) {
  var band = statusTexto_(a.bandeira);
  var lojas = /^TODAS?$/.test(statusTexto_(a.lojas)) || !a.lojas ? (band.indexOf('PRATA') >= 0 && band.indexOf('FRUTI') >= 0 ? 'TODAS' : band.indexOf('FRUTI') >= 0 ? 'REDEFRUTI' : band.indexOf('PRATA') >= 0 ? 'MEU PRATA' : 'TODAS') : lojasDoTexto_(a.lojas).join(', ');
  var nome = (a.numero ? a.numero + 'º ' : '') + (a.tipo || 'FOLHETO') + (a.tema ? ' - ' + a.tema : '') + (a.bandeira ? ' - ' + a.bandeira : '') + (a.inicio ? ' - ' + a.inicio.slice(0, 5) + (a.fim ? ' a ' + a.fim.slice(0, 5) : '') : '');
  return { nome: nome.substring(0, 150), inicio: a.inicio, fim: a.fim, lojas: lojas || 'TODAS' };
}

// lista das ações para escolher (mais novas primeiro) + qual folheto do portal já está ligado a cada uma
function listarAcoesNovoFolheto(token) {
  return responder_(function () {
    exigirEquipe_(token);
    var ligados = {};
    lerCampanhas_().forEach(function (c) { if (c.acao) ligados[c.acao] = { id: c.id, nome: c.nome }; });
    var acoes = lerAcoes_().map(function (a) { return Object.assign(a, { folheto: ligados[a.id] || null }); });
    acoes.sort(function (a, b) { var da = dataBR_(a.inicio), db = dataBR_(b.inicio); return (db ? db.getTime() : 0) - (da ? da.getTime() : 0); });
    return { sucesso: true, acoes: acoes };
  });
}

// dados de uma ação para preencher o folheto (nome, período, lojas e produtos)
function lerAcaoNovoFolheto(token, idAcao) {
  return responder_(function () {
    exigirEquipe_(token);
    var a = lerAcoes_().filter(function (x) { return x.id === limpar_(idAcao, 40); })[0];
    if (!a) throw new Error('Ação ' + idAcao + ' não encontrada na aba ACOES.');
    var p = produtosDaAcao_(a);
    if (!p.produtos.length) throw new Error('A ação ' + a.id + ' não tem produtos com preço na aba PROMOCOES.');
    return { sucesso: true, acao: a, sugestao: sugestaoFolheto_(a), produtos: p.produtos.slice(0, 100), semPreco: p.semPreco, cancelados: p.cancelados, excedentes: Math.max(0, p.produtos.length - 100) };
  });
}

// folheto já ligado: busca de novo na ação e atualiza os produtos (mantém a ordem de quem já existe)
function atualizarDoNovoFolheto(token, idCampanha) {
  return responder_(function () {
    exigirEquipe_(token);
    var c = lerCampanhas_().filter(function (x) { return x.id === limpar_(idCampanha, 20); })[0];
    if (!c) throw new Error('Folheto não encontrado.');
    if (!c.acao) throw new Error('Este folheto não está ligado a uma ação do NOVO FOLHETO.');
    var a = lerAcoes_().filter(function (x) { return x.id === c.acao; })[0];
    if (!a) throw new Error('A ação ' + c.acao + ' não existe mais na aba ACOES.');
    var p = produtosDaAcao_(a);
    var r = salvarProdutosCampanha(token, c.id, p.produtos.slice(0, 100), 'sincronizar');
    if (!r.sucesso) return r;
    return { sucesso: true, mensagem: 'Atualizado do NOVO FOLHETO (' + a.id + '): ' + r.mensagem + (p.semPreco.length ? ' · ' + p.semPreco.length + ' sem preço ficaram de fora' : '') };
  });
}

// Cadastro de produtos (código interno → descrição), usado quando a loja inclui um produto fora do folheto
function salvarCadastro(token, lista, modo) {
  return responder_(function () {
    exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 50000) : [];
    var limpos = lista.map(function (p) { return [limpar_(p.cod, 30), limpar_(p.descricao, 150)]; }).filter(function (l) { return l[0] && l[1]; });
    if (!limpos.length) throw new Error('Nenhum produto com código e descrição.');
    var trava = travar_();
    try {
      var mapa = {}, ordem = [];
      var base = modo === 'substituir' ? [] : linhas_(ABAS.CATALOGO);
      base.concat(limpos).forEach(function (l) {
        var k = limpar_(l[0], 30).replace(/^0+(?=\d)/, '').toUpperCase();
        if (!k) return;
        if (!(k in mapa)) ordem.push(k);
        mapa[k] = [textoSeguro_(limpar_(l[0], 30)), textoSeguro_(limpar_(l[1], 150))];
      });
      regravar_(ABAS.CATALOGO, ordem.map(function (k) { return mapa[k]; }));
      return { sucesso: true, total: ordem.length, mensagem: 'Cadastro com ' + ordem.length + ' produto(s).' };
    } finally {
      trava.releaseLock();
    }
  });
}

// =====================================================================
// LOJAS, TAMANHOS E VALORES (Marketing / ADM)
// =====================================================================
function salvarLojas(token, lista) {
  return responder_(function () {
    exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 300) : [];
    var vistos = {}, linhas = [];
    lista.forEach(function (l) {
      var n = Math.floor(numero_(l.loja) || 0);
      if (!n || vistos[n]) return;
      vistos[n] = true;
      linhas.push([n, textoSeguro_(limpar_(l.nome, 60) || 'LOJA ' + n), bandeira_(l.bandeira) === 'REDEFRUTI' ? 'REDEFRUTI' : 'MEU PRATA', textoSeguro_(limpar_(l.tamanho, 40)), l.dois ? 'SIM' : 'NÃO', l.ativa ? 'SIM' : 'NÃO']);
    });
    linhas.sort(function (a, b) { return a[0] - b[0]; });
    var trava = travar_();
    try { regravar_(ABAS.LOJAS, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: linhas.length + ' loja(s) salvas.' };
  });
}

function salvarTamanhos(token, lista) {
  return responder_(function () {
    exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 200) : [];
    var vistos = {}, linhas = [];
    lista.forEach(function (t) {
      var nome = limpar_(t.tamanho, 40).toUpperCase();
      if (!nome || vistos[nome]) return;
      var valor = numero_(t.valor);
      if (valor === null || valor < 0) throw new Error('Valor inválido no tamanho ' + nome + '.');
      vistos[nome] = true;
      var cabem = numero_(t.itens);
      if (cabem === null || cabem < 1 || cabem > 10) throw new Error('Informe quantos produtos cabem no modelo ' + nome + ' (1 a 10).');
      linhas.push([textoSeguro_(nome), valor, bandeira_(t.bandeira), t.ativo === false ? 'NÃO' : 'SIM', Math.floor(cabem)]);
    });
    if (!linhas.length) throw new Error('Inclua pelo menos um tamanho.');
    var trava = travar_();
    try { regravar_(ABAS.TAMANHOS, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: linhas.length + ' tamanho(s) salvos.' };
  });
}

function salvarConfig(token, c) {
  return responder_(function () {
    exigirEquipe_(token);
    c = c || {};
    var v = function (x, nome) { var n = numero_(x); if (n === null || n < 0) throw new Error('Valor inválido em ' + nome + '.'); return n; };
    var zap = (c.whatsapp || '').toString().replace(/\D/g, '');
    if (zap && (zap.length < 10 || zap.length > 13)) throw new Error('WhatsApp do fornecedor inválido: use DDD + número (ex.: 31 99999-9999).');
    var linhas = [
      ['VALOR CARTAZ', v(c.valorCartaz, 'valor do cartaz'), CONFIG_INICIAL[0][2]],
      ['VALOR CARTAZ 00', v(c.valor00, 'valor do cartaz 00'), CONFIG_INICIAL[1][2]],
      ['VALOR CARTAZ 01', v(c.valor01, 'valor do cartaz 01'), CONFIG_INICIAL[2][2]],
      ['QTD PADRÃO CARTAZ 00 E 01', Math.max(1, Math.floor(v(c.qtdPadrao2, 'quantidade padrão'))), CONFIG_INICIAL[3][2]],
      ['MÁXIMO DE ITENS POR FAIXA', Math.max(1, Math.min(10, Math.floor(v(c.maxItens, 'máximo de itens')))), CONFIG_INICIAL[4][2]],
      ['WHATSAPP FORNECEDOR', "'" + zap, CONFIG_INICIAL[5][2]],
      ['PRAZO PAGAMENTO (DIAS)', c.prazoDias === undefined || c.prazoDias === '' ? lerConfig_().prazoDias : Math.max(0, Math.min(365, Math.floor(v(c.prazoDias, 'prazo de pagamento')))), CONFIG_INICIAL[6][2]]
    ];
    var trava = travar_();
    try { regravar_(ABAS.CONFIG, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: 'Valores salvos.' };
  });
}

// =====================================================================
// MENU EDITADO PELO ADM (aba MENU PORTAL) — vale para todos
// PERFIL = EQUIPE (Marketing/ADM) ou LOJA · ITEM = id da tela · ORDEM · NOME · ÍCONE · MOSTRAR (SIM/NÃO)
// Sem linhas na aba = menu padrão do portal.
// =====================================================================
var ITENS_MENU = {
  EQUIPE: ['conferencia', 'folhetos', 'pedir', 'rh', 'valores', 'entregas', 'config', 'usuarios', 'ajuda'],
  LOJA: ['pedir', 'meus', 'ajuda'],
  RH: ['rhpedir', 'rhmeus', 'ajuda'],
  CONSULTA: ['consulta']
};

function lerMenu_() {
  var menu = { EQUIPE: {}, LOJA: {}, RH: {}, CONSULTA: {} };
  linhas_(ABAS.MENU).forEach(function (l) {
    var perfil = statusTexto_(l[0]), item = limpar_(l[1], 30).toLowerCase();
    if (!menu[perfil] || ITENS_MENU[perfil].indexOf(item) < 0) return;
    menu[perfil][item] = { ordem: numero_(l[2]) || 0, nome: limpar_(l[3], 40), icone: limpar_(l[4], 8), mostrar: !/^N/i.test(limpar_(l[5], 5) || 'SIM') };
  });
  return menu;
}

// lista = [{ perfil, item, ordem, nome, icone, mostrar }] — só o ADM salva
function salvarMenu(token, lista) {
  return responder_(function () {
    var ctx = contexto_(token);
    if (!ctx.adm) throw new Error('Somente o ADM pode editar o menu.');
    lista = Array.isArray(lista) ? lista.slice(0, 40) : [];
    var agora = agoraTexto_(), linhas = [], vistos = {};
    lista.forEach(function (m) {
      var perfil = statusTexto_(m.perfil), item = limpar_(m.item, 30).toLowerCase();
      if (!ITENS_MENU[perfil] || ITENS_MENU[perfil].indexOf(item) < 0 || vistos[perfil + item]) return;
      vistos[perfil + item] = true;
      linhas.push([perfil, item, Math.max(1, Math.floor(numero_(m.ordem) || 1)), textoSeguro_(limpar_(m.nome, 40)), textoSeguro_(limpar_(m.icone, 8)),
        m.mostrar === false ? 'NÃO' : 'SIM', agora, textoSeguro_(ctx.nome)]);
    });
    var trava = travar_();
    try { regravar_(ABAS.MENU, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: linhas.length ? 'Menu salvo para todos.' : 'Menu voltou ao padrão.' };
  });
}

// =====================================================================
// FINANCEIRO POR PEDIDO (aba FINANCEIRO PEDIDOS)
// A data de envio ao fornecedor é gravada sozinha quando o pedido vai para o fornecedor
// (marcar como enviado nas imagens ou gerar o arquivo). O prazo de pagamento = envio + dias da Gestão.
// Nota fiscal (nº e data de envio) e "pago em" são preenchidos na aba Valores.
// =====================================================================
function dataCurta_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd/MM/yyyy'); }
function somarDias_(texto, dias) { var d = dataBR_(texto); if (!d) return ''; d.setDate(d.getDate() + dias); return dataCurta_(d); }

function lerFinanceiro_() {
  var mapa = {};
  linhas_(ABAS.FINANCEIRO).forEach(function (l) {
    var id = limpar_(l[0], 30);
    if (!id) return;
    mapa[id] = { envio: textoData_(l[1]).substring(0, 10), prazo: textoData_(l[2]).substring(0, 10), nota: limpar_(l[3], 40), notaEm: textoData_(l[4]).substring(0, 10),
      pagoEm: textoData_(l[5]).substring(0, 10), obs: (l[6] || '').toString().substring(0, 300), alteradoEm: textoData_(l[7]), alteradoPor: limpar_(l[8], 80) };
  });
  return mapa;
}

// chamada DENTRO da trava de quem muda o status (não trava de novo)
// Fornecedores diferentes: cada pedido tem a parte de FAIXAS e a de CARTAZES, cada uma com a sua data de envio
// (chave "PD-0001/FAIXAS", "PD-0001/CARTAZES"; faixa do RH só tem FAIXAS). A nota é MENSAL por fornecedor (aba NOTAS MENSAIS).
function partesDoPedido_(id) { return /^RH-/.test(id) ? ['FAIXAS'] : ['FAIXAS', 'CARTAZES']; }

function registrarEnvio_(ids, enviado, quem) {
  if (!ids || !ids.length) return;
  var hoje = dataCurta_(new Date()), agora = agoraTexto_();
  var linhas = linhas_(ABAS.FINANCEIRO).filter(function (l) { return limpar_(l[0], 30); });
  var porChave = {};
  linhas.forEach(function (l, i) { porChave[limpar_(l[0], 30)] = i; });
  ids.forEach(function (id) {
    partesDoPedido_(id).forEach(function (parte) {
      var k = id + '/' + parte, i = porChave[k];
      if (enviado) {
        if (i === undefined) { linhas.push([k, hoje, '', '', '', '', '', agora, textoSeguro_(quem || 'portal')]); porChave[k] = linhas.length - 1; return; }
        if (!textoData_(linhas[i][1])) { linhas[i][1] = hoje; linhas[i][7] = agora; linhas[i][8] = textoSeguro_(quem || 'portal'); }
      } else if (i !== undefined) {
        linhas[i][1] = ''; linhas[i][7] = agora; linhas[i][8] = textoSeguro_(quem || 'portal'); // desmarcou o envio
      }
    });
  });
  regravar_(ABAS.FINANCEIRO, linhas);
}

// ---- NOTAS MENSAIS (uma nota por mês por fornecedor; o valor do mês vai somando até a nota) ----
function lerNotas_() {
  return linhas_(ABAS.NOTAS).filter(function (l) { return limpar_(l[0], 30); }).map(function (l) {
    return { chave: limpar_(l[0], 30), mes: limpar_(l[1], 7), parte: statusTexto_(l[2]) === 'CARTAZES' ? 'C' : 'F', nota: limpar_(l[3], 40), valorNota: numero_(l[4]),
      notaEm: textoData_(l[5]).substring(0, 10), prazo: textoData_(l[6]).substring(0, 10), pagoEm: textoData_(l[7]).substring(0, 10),
      obs: (l[8] || '').toString().substring(0, 300), alteradoEm: textoData_(l[9]), alteradoPor: limpar_(l[10], 80) };
  });
}

// lista = [{ mes: 'AAAA-MM', parte: 'F'|'C', nota, valorNota, notaEm, prazo, pagoEm, obs }]
function salvarNotas(token, lista) {
  return responder_(function () {
    var ctx = exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 200) : [];
    if (!lista.length) throw new Error('Nada para salvar.');
    var dias = lerConfig_().prazoDias, agora = agoraTexto_(), quem = textoSeguro_(ctx.nome), mudancas = {};
    lista.forEach(function (n) {
      var mes = limpar_(n.mes, 7);
      if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mês inválido.');
      var forn = n.parte === 'C' ? 'CARTAZES' : 'FAIXAS', k = mes + '/' + forn, nome = (forn === 'CARTAZES' ? 'cartazes' : 'faixas') + ' de ' + mes.slice(5) + '/' + mes.slice(0, 4);
      var notaEm = dataCurtaValida_(n.notaEm, 'nota enviada em (' + nome + ')');
      // prazo vazio = automático (data da nota + dias da Gestão), calculado na hora: acompanha a data da nota
      var prazo = dataCurtaValida_(n.prazo, 'prazo de pagamento (' + nome + ')');
      if (prazo && notaEm && prazo === somarDias_(notaEm, dias)) prazo = '';
      var valorNota = n.valorNota === '' || n.valorNota === null || n.valorNota === undefined ? '' : numero_(n.valorNota);
      if (valorNota === null) throw new Error('Valor da nota inválido (' + nome + ').');
      mudancas[k] = [k, mes, forn, textoSeguro_(limpar_(n.nota, 40)), valorNota, notaEm, prazo, dataCurtaValida_(n.pagoEm, 'entregue ao financeiro em (' + nome + ')'),
        textoSeguro_((n.obs || '').toString().substring(0, 300)), agora, quem];
    });
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.NOTAS).filter(function (l) { return limpar_(l[0], 30); }).map(function (l) {
        var k = limpar_(l[0], 30);
        if (mudancas[k]) { var n = mudancas[k]; delete mudancas[k]; return n; }
        return l;
      });
      Object.keys(mudancas).forEach(function (k) { linhas.push(mudancas[k]); });
      regravar_(ABAS.NOTAS, linhas);
    } finally {
      trava.releaseLock();
    }
    return { sucesso: true, mensagem: lista.length === 1 ? 'Nota do mês salva.' : lista.length + ' notas salvas.' };
  });
}

// =====================================================================
// FAIXAS DO RH (abas PEDIDOS RH e TEXTOS FAIXA RH)
// O RH pede faixa para uma loja com texto livre ou um texto pronto (ex.: ESTAMOS CONTRATANDO),
// com os mesmos modelos e preços das faixas das lojas. O Marketing confere, devolve ou cancela,
// manda para o fornecedor (imagem) e o pedido entra em Valores e pagamentos (prazo, nota, financeiro).
// Depois de enviado, o RH só altera se o Marketing devolver "para ajustar".
// =====================================================================
var STATUS_RH = ['ENVIADO', 'AJUSTAR', 'CONFERIDO', 'ENVIADO AO FORNECEDOR', 'CANCELADO'];

function lerTextosRh_() {
  return linhas_(ABAS.RH_TEXTOS).filter(function (l) { return limpar_(l[1], 200); }).map(function (l, i) {
    return { id: limpar_(l[0], 20), texto: (l[1] || '').toString().trim().substring(0, 200), ativo: l[2] === '' || simNao_(l[2]), ordem: numero_(l[3]) || (i + 1) };
  }).sort(function (a, b) { return a.ordem - b.ordem; });
}

function lerPedidosRh_() {
  return linhas_(ABAS.PEDIDOS_RH).filter(function (l) { return limpar_(l[0], 20); }).map(function (l) {
    return {
      id: limpar_(l[0], 20), loja: Math.floor(numero_(l[1]) || 0), tamanho: limpar_(l[2], 40), qtd: Math.max(1, Math.floor(numero_(l[3]) || 1)),
      texto: (l[4] || '').toString().trim().substring(0, 200), obsRh: (l[5] || '').toString().substring(0, 500), status: statusTexto_(l[6]) || 'ENVIADO',
      criadoEm: textoData_(l[7]), criadoPor: limpar_(l[8], 80), atualizadoEm: textoData_(l[9]), atualizadoPor: limpar_(l[10], 80),
      obsMkt: (l[11] || '').toString().substring(0, 500), conferidoPor: limpar_(l[12], 80), conferidoEm: textoData_(l[13]),
      valorUnit: numero_(l[14]) || 0, valor: numero_(l[15]) || 0
    };
  });
}

// d = { id (vazio = novo), loja, tamanho, qtd, texto, obs }
function salvarPedidoRh(token, d) {
  return responder_(function () {
    var ctx = exigirEscrita_(contexto_(token));
    if (!ctx.rh && !ctx.equipe) throw new Error('Somente o RH, o Marketing e o ADM pedem faixas do RH.');
    d = d || {};
    var loja = Math.floor(numero_(d.loja) || 0);
    var lojaInfo = lerLojas_().filter(function (l) { return l.loja === loja; })[0];
    if (!lojaInfo) throw new Error('Escolha a loja onde a faixa vai ficar.');
    var tam = lerTamanhos_().filter(function (t) { return t.tamanho === limpar_(d.tamanho, 40); })[0];
    if (!tam || !tam.ativo) throw new Error('Escolha um modelo de faixa ativo.');
    var qtd = Math.floor(numero_(d.qtd) || 0);
    if (qtd < 1 || qtd > 20) throw new Error('Quantidade de 1 a 20 faixas.');
    var texto = (d.texto || '').toString().replace(/\s+/g, ' ').trim();
    if (texto.length < 3) throw new Error('Escreva o texto da faixa (ou escolha um texto pronto).');
    if (texto.length > 200) throw new Error('Texto muito grande: até 200 letras.');
    var agora = agoraTexto_(), quem = textoSeguro_(ctx.nome);
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.PEDIDOS_RH).filter(function (l) { return limpar_(l[0], 20); });
      var id = limpar_(d.id, 20), i = -1;
      if (id) {
        for (var k = 0; k < linhas.length; k++) if (limpar_(linhas[k][0], 20) === id) { i = k; break; }
        if (i < 0) throw new Error('Pedido ' + id + ' não encontrado.');
        var st = statusTexto_(linhas[i][6]);
        if (!ctx.equipe && st !== 'AJUSTAR') throw new Error('Este pedido já foi enviado: só o Marketing pode alterar. Se precisar mudar algo, fale com o Marketing.');
        if (st === 'CANCELADO') throw new Error('Pedido cancelado não pode ser alterado.');
      } else {
        var maior = 0;
        linhas.forEach(function (l) { var n = Number(limpar_(l[0], 20).replace(/\D/g, '')) || 0; if (n > maior) maior = n; });
        id = 'RH-' + ('000' + (maior + 1)).slice(-4);
      }
      var ant = i >= 0 ? linhas[i] : null;
      // RH corrigindo um "ajustar" volta para "para conferir"; o Marketing mantém o status
      var status = ant ? (ctx.equipe ? statusTexto_(ant[6]) : 'ENVIADO') : 'ENVIADO';
      var nova = [id, loja, tam.tamanho, qtd, textoSeguro_(texto), textoSeguro_((d.obs || '').toString().substring(0, 500)), status,
        ant ? ant[7] : agora, ant ? ant[8] : quem, agora, quem, ant ? ant[11] : '', ant ? ant[12] : '', ant ? ant[13] : '', tam.valor, Math.round(tam.valor * qtd * 100) / 100];
      if (i >= 0) linhas[i] = nova; else linhas.push(nova);
      regravar_(ABAS.PEDIDOS_RH, linhas);
      return { sucesso: true, id: id, mensagem: ant ? 'Pedido ' + id + ' atualizado.' : 'Pedido ' + id + ' enviado ao Marketing.' };
    } finally {
      trava.releaseLock();
    }
  });
}

function mudarStatusRh(token, id, status, obsMkt) {
  return responder_(function () {
    var ctx = exigirEscrita_(contexto_(token));
    status = statusTexto_(status);
    id = limpar_(id, 20);
    if (STATUS_RH.indexOf(status) < 0) throw new Error('Status inválido.');
    if (!ctx.equipe && !(ctx.rh && status === 'CANCELADO')) throw new Error('Somente o Marketing e o ADM mudam o status.');
    obsMkt = (obsMkt || '').toString().trim().substring(0, 500);
    if (status === 'AJUSTAR' && !obsMkt) throw new Error('Escreva para o RH o que precisa ser ajustado.');
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.PEDIDOS_RH).filter(function (l) { return limpar_(l[0], 20); });
      var i = -1;
      for (var k = 0; k < linhas.length; k++) if (limpar_(linhas[k][0], 20) === id) { i = k; break; }
      if (i < 0) throw new Error('Pedido ' + id + ' não encontrado.');
      var l = linhas[i].slice(); while (l.length < 16) l.push('');
      var atual = statusTexto_(l[6]);
      if (ctx.rh && ['ENVIADO', 'AJUSTAR'].indexOf(atual) < 0) throw new Error('Este pedido já foi conferido: para cancelar, fale com o Marketing.');
      if (status === 'ENVIADO AO FORNECEDOR' && ['CONFERIDO', 'ENVIADO AO FORNECEDOR'].indexOf(atual) < 0) throw new Error('Só pedido conferido pode seguir para o fornecedor.');
      var agora = agoraTexto_(), quem = textoSeguro_(ctx.nome);
      l[6] = status; l[9] = agora; l[10] = quem;
      if (status === 'AJUSTAR') l[11] = textoSeguro_(obsMkt);
      if (status === 'CONFERIDO' && atual !== 'ENVIADO AO FORNECEDOR') { l[12] = quem; l[13] = agora; if (obsMkt) l[11] = textoSeguro_(obsMkt); }
      linhas[i] = l;
      regravar_(ABAS.PEDIDOS_RH, linhas);
      if (status === 'ENVIADO AO FORNECEDOR' && atual !== status) registrarEnvio_([id], true, ctx.nome);
      if (status === 'CONFERIDO' && atual === 'ENVIADO AO FORNECEDOR') registrarEnvio_([id], false, ctx.nome);
      var nomes = { ENVIADO: 'voltou para "Para conferir"', AJUSTAR: 'devolvido para o RH ajustar', CONFERIDO: atual === 'ENVIADO AO FORNECEDOR' ? 'voltou para "Conferido" (não enviado)' : 'conferido',
        'ENVIADO AO FORNECEDOR': 'marcado como enviado ao fornecedor', CANCELADO: 'cancelado' };
      return { sucesso: true, mensagem: 'Pedido ' + id + ' ' + nomes[status] + '.' };
    } finally {
      trava.releaseLock();
    }
  });
}

// lista = [{ id, texto, ativo }] na ordem da tela (Marketing/ADM)
function salvarTextosRh(token, lista) {
  return responder_(function () {
    var ctx = exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 100) : [];
    var agora = agoraTexto_(), quem = textoSeguro_(ctx.nome), usados = {}, maior = 0, linhas = [];
    lista.forEach(function (t) { var n = Number(limpar_(t.id, 20).replace(/\D/g, '')) || 0; if (n > maior) maior = n; });
    lista.forEach(function (t, i) {
      var texto = (t.texto || '').toString().replace(/\s+/g, ' ').trim().substring(0, 200);
      if (!texto) return;
      var id = limpar_(t.id, 20);
      if (!id || usados[id]) id = 'TX-' + ('000' + (++maior)).slice(-4);
      usados[id] = true;
      linhas.push([id, textoSeguro_(texto), t.ativo === false ? 'NÃO' : 'SIM', linhas.length + 1, agora, quem]);
    });
    var trava = travar_();
    try { regravar_(ABAS.RH_TEXTOS, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: plural_(linhas.length, 'texto pronto salvo', 'textos prontos salvos') + '.' };
  });
}
function plural_(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

// =====================================================================
// VALORES AVULSOS (aba VALORES AVULSOS) — lançamentos que não vêm de um pedido
// (faixa extra, reimpressão, arte, frete…). Loja 0 = geral (sem loja). IDs AV-0001…
// Entram nos totais, por loja, por mês e no controle (mesmo prazo, nota e entrega ao financeiro).
// =====================================================================
// OUTRO = outro valor do fornecedor de faixas · OUTRO CARTAZ = outro valor do fornecedor de cartazes
var TIPOS_AVULSO = ['FAIXA', 'CARTAZ', 'OUTRO', 'OUTRO CARTAZ'];
function parteAvulso_(tipo) { return tipo === 'CARTAZ' || tipo === 'OUTRO CARTAZ' ? 'C' : 'F'; }

function lerAvulsos_() {
  return linhas_(ABAS.AVULSOS).filter(function (l) { return limpar_(l[0], 20); }).map(function (l) {
    var tipo = statusTexto_(l[2]);
    return {
      id: limpar_(l[0], 20), loja: Math.floor(numero_(l[1]) || 0), tipo: TIPOS_AVULSO.indexOf(tipo) >= 0 ? tipo : 'OUTRO',
      descricao: (l[3] || '').toString().substring(0, 200), valor: numero_(l[4]) || 0,
      envio: textoData_(l[5]).substring(0, 10), prazo: textoData_(l[6]).substring(0, 10), nota: limpar_(l[7], 40),
      notaEm: textoData_(l[8]).substring(0, 10), pagoEm: textoData_(l[9]).substring(0, 10), obs: (l[10] || '').toString().substring(0, 300),
      lancadoEm: textoData_(l[11]), lancadoPor: limpar_(l[12], 80), alteradoEm: textoData_(l[13]), alteradoPor: limpar_(l[14], 80)
    };
  });
}

function dataCurtaValida_(v, nome) {
  var t = limpar_(v, 10);
  if (!t) return '';
  if (!dataBR_(t)) throw new Error('Data inválida em ' + nome + ' (use dd/mm/aaaa).');
  return dataCurta_(dataBR_(t));
}

// a = { id (vazio = novo), loja, tipo, descricao, valor, envio, prazo, nota, notaEm, pagoEm, obs }
function salvarAvulso(token, a) {
  return responder_(function () {
    var ctx = exigirEquipe_(token);
    a = a || {};
    var descricao = limpar_(a.descricao, 200);
    if (!descricao) throw new Error('Escreva a descrição do valor avulso.');
    var valor = numero_(a.valor);
    if (valor === null || valor <= 0) throw new Error('Informe um valor maior que zero.');
    var loja = Math.floor(numero_(a.loja) || 0);
    if (loja && !lerLojas_().some(function (l) { return l.loja === loja; })) throw new Error('Loja ' + loja + ' não encontrada.');
    var tipo = TIPOS_AVULSO.indexOf(statusTexto_(a.tipo)) >= 0 ? statusTexto_(a.tipo) : 'OUTRO';
    var envio = dataCurtaValida_(a.envio, 'data') || dataCurta_(new Date());
    var agora = agoraTexto_(), quem = textoSeguro_(ctx.nome);
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.AVULSOS).filter(function (l) { return limpar_(l[0], 20); });
      var id = limpar_(a.id, 20), i = -1;
      if (id) {
        for (var k = 0; k < linhas.length; k++) if (limpar_(linhas[k][0], 20) === id) { i = k; break; }
        if (i < 0) throw new Error('Valor avulso ' + id + ' não encontrado.');
      } else {
        var maior = 0;
        linhas.forEach(function (l) { var n = Number(limpar_(l[0], 20).replace(/\D/g, '')) || 0; if (n > maior) maior = n; });
        id = 'AV-' + ('000' + (maior + 1)).slice(-4);
      }
      // nota, data da nota, prazo e entrega ao financeiro: vêm da NOTA DO MÊS; aqui só ficam exceções
      // (a janela não mexe nelas: ao alterar, mantém o que já estava)
      var ant = i >= 0 ? linhas[i] : [];
      var manter = function (campo, col, nome) { return a[campo] === undefined ? (ant[col] instanceof Date ? dataCurta_(ant[col]) : (ant[col] || '')) : (nome ? dataCurtaValida_(a[campo], nome) : textoSeguro_(limpar_(a[campo], 40))); };
      var nova = [id, loja || '', tipo, textoSeguro_(descricao), valor, envio, manter('prazo', 6, 'prazo de pagamento'), manter('nota', 7),
        manter('notaEm', 8, 'nota enviada em'), manter('pagoEm', 9, 'entregue ao financeiro em'), textoSeguro_((a.obs || '').toString().substring(0, 300)),
        i >= 0 ? linhas[i][11] : agora, i >= 0 ? linhas[i][12] : quem, agora, quem];
      if (i >= 0) linhas[i] = nova; else linhas.push(nova);
      regravar_(ABAS.AVULSOS, linhas);
      return { sucesso: true, id: id, mensagem: (i >= 0 ? 'Valor avulso ' + id + ' atualizado.' : 'Valor avulso ' + id + ' lançado.') };
    } finally {
      trava.releaseLock();
    }
  });
}

function excluirAvulso(token, id) {
  return responder_(function () {
    exigirEquipe_(token);
    id = limpar_(id, 20);
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.AVULSOS).filter(function (l) { return limpar_(l[0], 20); });
      var resto = linhas.filter(function (l) { return limpar_(l[0], 20) !== id; });
      if (resto.length === linhas.length) throw new Error('Valor avulso ' + id + ' não encontrado.');
      regravar_(ABAS.AVULSOS, resto);
    } finally {
      trava.releaseLock();
    }
    return { sucesso: true, mensagem: 'Valor avulso ' + id + ' excluído.' };
  });
}

// lista = [{ pedido, envio, prazo, nota, notaEm, pagoEm, obs }] (datas dd/mm/aaaa ou vazio)
// (o "pedido" pode ser um valor avulso AV-…: grava na aba VALORES AVULSOS)
function salvarFinanceiro(token, lista) {
  return responder_(function () {
    var ctx = exigirEquipe_(token);
    lista = Array.isArray(lista) ? lista.slice(0, 500) : [];
    if (!lista.length) throw new Error('Nada para salvar.');
    var data = function (v, nome, id) {
      var t = limpar_(v, 10);
      if (!t) return '';
      if (!dataBR_(t)) throw new Error('Data inválida em ' + nome + ' do pedido ' + id + ' (use dd/mm/aaaa).');
      return dataCurta_(dataBR_(t));
    };
    // cada linha é uma PARTE: "PD-0001/FAIXAS", "PD-0001/CARTAZES", "RH-0001/FAIXAS" ou um avulso "AV-0001"
    // grava a data de envio ao fornecedor (define o mês da nota) e as EXCEÇÕES deste pedido:
    // nota, data da nota, prazo e entrega ao financeiro vazios = valem os da NOTA DO MÊS (iguais para todas as lojas)
    var existentes = {}, avulsosIds = {};
    lerPedidos_().forEach(function (p) { existentes[p.id] = true; });
    lerPedidosRh_().forEach(function (p) { existentes[p.id] = true; }); // faixas do RH usam o mesmo controle
    lerAvulsos_().forEach(function (a) { avulsosIds[a.id] = true; });
    var mudancas = {}, mudAvulsos = {}, agora = agoraTexto_(), quem = textoSeguro_((ctx && ctx.nome) || '');
    lista.forEach(function (f) {
      var chave = limpar_(f.pedido, 30), id = chave.split('/')[0], parte = chave.split('/')[1] || '';
      var m = { envio: data(f.envio, 'envio ao fornecedor', id), prazo: data(f.prazo, 'prazo de pagamento', id), nota: textoSeguro_(limpar_(f.nota, 40)),
        notaEm: data(f.notaEm, 'nota enviada em', id), pagoEm: data(f.pagoEm, 'entregue ao financeiro em', id), obs: textoSeguro_((f.obs || '').toString().substring(0, 300)) };
      if (avulsosIds[id]) { mudAvulsos[id] = m; return; }
      if (!existentes[id] || ['FAIXAS', 'CARTAZES'].indexOf(parte) < 0) throw new Error('Pedido ' + chave + ' não encontrado.');
      mudancas[chave] = m;
    });
    var trava = travar_();
    try {
      if (Object.keys(mudancas).length) {
        var linhas = linhas_(ABAS.FINANCEIRO).filter(function (l) { return limpar_(l[0], 30); }).map(function (l) {
          var k = limpar_(l[0], 30), m = mudancas[k];
          if (!m) return l;
          delete mudancas[k];
          return [k, m.envio, m.prazo, m.nota, m.notaEm, m.pagoEm, m.obs, agora, quem];
        });
        Object.keys(mudancas).forEach(function (k) { var m = mudancas[k]; linhas.push([k, m.envio, m.prazo, m.nota, m.notaEm, m.pagoEm, m.obs, agora, quem]); });
        regravar_(ABAS.FINANCEIRO, linhas);
      }
      if (Object.keys(mudAvulsos).length) {
        // avulso: coluna F (data) e K (observação); a data do avulso nunca fica vazia
        var av = linhas_(ABAS.AVULSOS).filter(function (l) { return limpar_(l[0], 20); }).map(function (l) {
          var c = mudAvulsos[limpar_(l[0], 20)];
          if (!c) return l;
          var n = l.slice(); while (n.length < 15) n.push('');
          n[5] = c.envio || textoData_(l[5]).substring(0, 10); n[6] = c.prazo; n[7] = c.nota; n[8] = c.notaEm; n[9] = c.pagoEm; n[10] = c.obs; n[13] = agora; n[14] = quem;
          return n;
        });
        regravar_(ABAS.AVULSOS, av);
      }
    } finally {
      trava.releaseLock();
    }
    return { sucesso: true, mensagem: lista.length === 1 ? 'Data de envio salva.' : lista.length + ' datas de envio salvas.' };
  });
}

// =====================================================================
// VALORES — controle e acompanhamento (geral e por loja), de TODOS os folhetos da planilha
// (o portal mostra só os folhetos recentes; esta consulta lê o histórico inteiro, sem os itens)
// =====================================================================
function resumoValores(token) {
  return responder_(function () {
    exigirEquipe_(token);
    var qtd = {};
    linhas_(ABAS.ITENS).forEach(function (l) {
      var id = limpar_(l[0], 20);
      if (!id) return;
      var q = qtd[id] = qtd[id] || { faixas: {}, cartazes: 0, c: 0, c00: 0, c01: 0 };
      var f = Math.floor(numero_(l[7]) || 0);
      if (f) q.faixas[f] = limpar_(l[8], 40) || 'sem tamanho'; // faixa nº → tamanho
      var c = Math.floor(numero_(l[9]) || 0), c00 = Math.floor(numero_(l[10]) || 0), c01 = Math.floor(numero_(l[11]) || 0);
      q.c += c; q.c00 += c00; q.c01 += c01;
      q.cartazes += c + c00 + c01;
    });
    var fin = lerFinanceiro_(), cfg = lerConfig_(), dias = cfg.prazoDias, itens = [];
    // detalhe de cada pedido: quantas faixas de cada tamanho e quantos cartazes de cada tipo (valor pela tabela de preços)
    var precoTam = {};
    lerTamanhos_().forEach(function (t) { precoTam[t.tamanho] = Number(t.valor) || 0; });
    var detalheFaixas = function (q) {
      var por = {};
      Object.keys(q.faixas).forEach(function (n) { var t = q.faixas[n]; por[t] = (por[t] || 0) + 1; });
      return Object.keys(por).sort().map(function (t) { return { tipo: t, qtd: por[t], valor: por[t] * (precoTam[t] || 0) }; });
    };
    var detalheCartazes = function (q) {
      return [['Cartaz', q.c, cfg.valorCartaz], ['Cartaz 00', q.c00, cfg.valor00], ['Cartaz 01', q.c01, cfg.valor01]]
        .filter(function (x) { return x[1] > 0; }).map(function (x) { return { tipo: x[0], qtd: x[1], valor: x[1] * (Number(x[2]) || 0) }; });
    };
    // uma linha por PARTE (faixas / cartazes): fornecedores diferentes, cada um com a sua data de envio
    // (pedido que foi ao fornecedor antes desta aba existir: usa a última atualização como data estimada)
    // pedido só "Conferido" mas com peça já marcada Seguiu/Recebido/Faltou no Controle de envio: já foi ao fornecedor
    var jaSaiu = {};
    linhas_(ABAS.ENTREGAS).forEach(function (l) {
      if (['SEGUIU', 'RECEBIDO', 'FALTOU'].indexOf(statusTexto_(l[3])) >= 0) jaSaiu[limpar_(l[0], 20)] = true;
    });
    // DATA PARA O PAGAMENTO = envio ao fornecedor (aba FINANCEIRO PEDIDOS, gravada ao marcar "Enviado ao fornecedor").
    // Sem ela: a data da CONFERÊNCIA (o envio vem logo depois); só sem as duas, a última atualização do pedido.
    // Nunca a data de recebimento da loja (o Controle de envio não entra nesta conta).
    var parteItem = function (base, parte, valor, quantidade, dataReserva, detalhe) {
      var chave = base.id + '/' + (parte === 'C' ? 'CARTAZES' : 'FAIXAS');
      var f = fin[chave] || fin[base.id] || {}, envio = f.envio, estimado = false;
      var foi = base.status === 'ENVIADO AO FORNECEDOR' || (base.status === 'CONFERIDO' && jaSaiu[base.id]);
      if (!envio && foi) { envio = (base.conferidoEm || dataReserva || '').substring(0, 10); estimado = !!envio; }
      // o detalhe usa a tabela de preços de hoje; se o preço mudou depois do pedido, reparte o valor gravado no pedido
      // na mesma proporção (a soma do detalhe sempre bate com o valor do pedido)
      detalhe = (detalhe || []).map(function (d) { return { tipo: d.tipo, qtd: d.qtd, valor: Math.round((d.valor || 0) * 100) / 100 }; });
      var somaD = detalhe.reduce(function (s, d) { return s + d.valor; }, 0);
      if (valor > 0 && somaD > 0 && Math.abs(somaD - valor) > 0.009) detalhe.forEach(function (d) { d.valor = Math.round(d.valor / somaD * valor * 100) / 100; });
      // ovr = exceções só deste pedido (vazio = vale a nota do mês)
      itens.push(Object.assign({}, base, { chave: chave, parte: parte, valor: valor, qtd: quantidade, detalhe: detalhe || [], envio: envio || '', envioEstimado: estimado, obsFin: f.obs || '',
        ovr: { nota: f.nota || '', notaEm: f.notaEm || '', prazo: f.prazo || '', pagoEm: f.pagoEm || '' } }));
    };
    linhas_(ABAS.PEDIDOS).filter(function (l) { return limpar_(l[0], 20); }).forEach(function (l) {
      var id = limpar_(l[0], 20), q = qtd[id] || { faixas: {}, cartazes: 0, c: 0, c00: 0, c01: 0 }, status = statusTexto_(l[6]) || 'ENVIADO';
      if (status === 'CANCELADO' || status === 'SEM PEDIDO') return;
      var base = { id: id, campanha: limpar_(l[1], 20), loja: Math.floor(numero_(l[2]) || 0), status: status, criadoEm: textoData_(l[3]), conferidoEm: textoData_(l[10]) };
      var vf = numero_(l[11]) || 0, vc = numero_(l[12]) || 0, nf = Object.keys(q.faixas).length;
      if (vf > 0 || nf) parteItem(base, 'F', vf, nf, textoData_(l[4]), detalheFaixas(q));
      if (vc > 0 || q.cartazes) parteItem(base, 'C', vc, q.cartazes, textoData_(l[4]), detalheCartazes(q));
    });
    // faixas do RH (só faixas); canceladas ficam de fora
    lerPedidosRh_().forEach(function (r) {
      if (r.status === 'CANCELADO') return;
      parteItem({ id: r.id, rh: true, descricao: r.texto, tamanho: r.tamanho, campanha: '', loja: r.loja, status: r.status, criadoEm: r.criadoEm, conferidoEm: r.conferidoEm }, 'F', r.valor, r.qtd, r.atualizadoEm,
        [{ tipo: r.tamanho || 'sem tamanho', qtd: r.qtd, valor: r.valor }]);
    });
    // valores avulsos: a parte vem do tipo (faixa / outro de faixas → FAIXAS; cartaz / outro de cartazes → CARTAZES)
    lerAvulsos_().forEach(function (a) {
      itens.push({ id: a.id, chave: a.id, avulso: true, tipo: a.tipo, descricao: a.descricao, campanha: '', loja: a.loja, status: 'AVULSO', criadoEm: a.lancadoEm,
        parte: parteAvulso_(a.tipo), valor: a.valor, qtd: 0, envio: a.envio, envioEstimado: false, obsFin: a.obs, lancadoPor: a.lancadoPor,
        ovr: { nota: a.nota || '', notaEm: a.notaEm || '', prazo: a.prazo || '', pagoEm: a.pagoEm || '' } });
    });
    var campanhas = lerCampanhas_().map(function (c) { return { id: c.id, nome: c.nome, inicio: c.inicio, fim: c.fim, status: c.status }; });
    return { sucesso: true, itens: itens, notas: lerNotas_(), campanhas: campanhas, prazoDias: dias, hoje: dataCurta_(new Date()), geradoEm: agoraTexto_() };
  });
}

// =====================================================================
// USUÁRIOS DO PORTAL (só ADM)
// =====================================================================
// lista = todos os usuários da tela (cada um vira uma linha da aba USUARIOS PORTAL, inclusive "SEM ACESSO")
function salvarUsuarios(token, lista) {
  return responder_(function () {
    var ctx = contexto_(token);
    if (!ctx.adm) throw new Error('Somente o ADM pode definir os usuários.');
    lista = Array.isArray(lista) ? lista.slice(0, 500) : [];
    var antigos = {};
    linhas_(ABAS.USUARIOS).forEach(function (l) { antigos[normalizarUsuario(l[0])] = l; });
    var vistos = {}, linhas = [], agora = agoraTexto_();
    lista.forEach(function (u) {
      var nome = limpar_(u.usuario, 120), k = normalizarUsuario(nome);
      if (!nome || vistos[k]) return;
      vistos[k] = true;
      var perfil = PERFIS.indexOf(statusTexto_(u.perfil)) >= 0 ? statusTexto_(u.perfil) : 'SEM ACESSO';
      // externo nunca é ADM (conferido aqui no servidor, não pelo que o navegador mandou)
      if (perfil === 'ADM' && !buscarUsuarioLogin_naLogin_(nome) && buscarExterno_(nome)) throw new Error(nome + ' é usuário externo e não pode ser ADM.');
      var lojas = lojasDoTexto_(u.lojas).join(', ');
      if (perfil === 'LOJA' && !lojas) throw new Error('Informe a loja de ' + nome + '.');
      var ativo = u.ativo ? 'SIM' : 'NÃO';
      var a = antigos[k];
      var mudou = !a || statusTexto_(a[1]) !== perfil || lojasDoTexto_(a[2]).join(', ') !== lojas || (a[3] === '' || simNao_(a[3]) ? 'SIM' : 'NÃO') !== ativo;
      linhas.push([textoSeguro_(nome), perfil, lojas, ativo, mudou ? agora : textoData_(a[4]), mudou ? textoSeguro_(ctx.nome) : limpar_(a[5], 80)]);
    });
    var trava = travar_();
    try { regravar_(ABAS.USUARIOS, linhas); } finally { trava.releaseLock(); }
    return { sucesso: true, mensagem: linhas.length + ' usuário(s) salvos.' };
  });
}

// =====================================================================
// CONTROLE DE ENVIO (cada faixa e cada cartaz de um pedido: PENDENTE / SEGUIU / FALTOU / RECEBIDO)
// Marketing marca qualquer status; a loja só marca RECEBIDO ou FALTOU nos pedidos dela.
// lista = [{ pedido, peca, descricao, status, obs }]
// =====================================================================
var STATUS_ENTREGA = ['PENDENTE', 'SEGUIU', 'FALTOU', 'RECEBIDO'];

function salvarEntrega(token, lista) {
  return responder_(function () {
    var ctx = exigirEscrita_(contexto_(token));
    lista = Array.isArray(lista) ? lista.slice(0, 500) : [];
    if (!lista.length) throw new Error('Nada para salvar.');
    var pedidos = {};
    lerPedidos_().forEach(function (p) { pedidos[p.id] = p; });
    var mudancas = {};
    lista.forEach(function (e) {
      var id = limpar_(e.pedido, 20), peca = limpar_(e.peca, 40), status = statusTexto_(e.status);
      var p = pedidos[id];
      if (!p) throw new Error('Pedido ' + id + ' não encontrado.');
      if (!/^(F\d+|C\d+-(cartaz|c00|c01))$/.test(peca)) throw new Error('Peça inválida.');
      if (STATUS_ENTREGA.indexOf(status) < 0) throw new Error('Status inválido.');
      if (!ctx.equipe) {
        if (ctx.lojas.indexOf(p.loja) < 0) throw new Error('Pedido de outra loja.');
        if (status !== 'RECEBIDO' && status !== 'FALTOU') throw new Error('A loja só pode marcar "Recebi" ou "Não chegou".');
      }
      mudancas[id + '|' + peca] = [id, peca, textoSeguro_(limpar_(e.descricao, 200)), status, textoSeguro_(limpar_(e.obs, 300)), agoraTexto_(), textoSeguro_(ctx.nome)];
    });
    var trava = travar_();
    try {
      var linhas = linhas_(ABAS.ENTREGAS).filter(function (l) { return limpar_(l[0], 20); });
      linhas = linhas.map(function (l) {
        var k = limpar_(l[0], 20) + '|' + limpar_(l[1], 40);
        if (mudancas[k]) { var n = mudancas[k]; delete mudancas[k]; if (!n[2]) n[2] = l[2]; return n; }
        return l;
      });
      Object.keys(mudancas).forEach(function (k) { linhas.push(mudancas[k]); });
      regravar_(ABAS.ENTREGAS, linhas);
    } finally {
      trava.releaseLock();
    }
    return { sucesso: true, mensagem: lista.length === 1 ? 'Envio atualizado.' : lista.length + ' itens atualizados.' };
  });
}

// =====================================================================
// ARQUIVO PARA O FORNECEDOR (pedidos CONFERIDOS de um folheto)
// Cria uma planilha nova com as abas Faixas, Cartazes e Resumo (mesmo formato usado hoje) e
// marca os pedidos como ENVIADO AO FORNECEDOR.
// =====================================================================
// com preço Meu Clube, o fornecedor NÃO recebe o preço de venda (a faixa/cartaz sai só com o preço do clube)
function vendaFornecedor_(i) {
  if (i.clube !== null && i.clube !== '' && Number(i.clube) > 0) return '';
  return i.venda === null || i.venda === undefined ? '' : i.venda;
}

function gerarArquivoFornecedor(token, idCampanha, incluirJaEnviados) {
  return responder_(function () {
    exigirEquipe_(token);
    var camp = lerCampanhas_().filter(function (c) { return c.id === limpar_(idCampanha, 20); })[0];
    if (!camp) throw new Error('Folheto não encontrado.');
    var lojas = {};
    lerLojas_().forEach(function (l) { lojas[l.loja] = l; });
    var config = lerConfig_();
    var valores = {};
    lerTamanhos_().forEach(function (t) { valores[t.tamanho] = t.valor; });

    var pedidos = lerPedidos_(function (p) {
      return p.campanha === camp.id && (p.status === 'CONFERIDO' || (incluirJaEnviados && p.status === 'ENVIADO AO FORNECEDOR'));
    }).sort(function (a, b) { return a.loja - b.loja; });
    if (!pedidos.length) throw new Error('Nenhum pedido conferido neste folheto. Confira os pedidos antes de gerar o arquivo.');
    aplicarNomesPlaca_(null, pedidos); // o fornecedor recebe o mesmo nome da placa

    var nomeLoja = function (n) { return lojas[n] ? lojas[n].nome : 'LOJA ' + n; };
    var dinheiro = '"R$" #,##0.00';
    var planilha = SpreadsheetApp.create('Fornecedor - ' + camp.nome + ' - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy HH.mm'));

    // ---- FAIXAS (um bloco por faixa, igual à aba "Faixa folheto fornecedor") ----
    var abaF = planilha.getSheets()[0];
    abaF.setName('Faixas');
    var linhaF = 1, temFaixa = false;
    pedidos.forEach(function (p) {
      var faixas = {};
      p.itens.filter(function (i) { return i.faixa; }).forEach(function (i) { (faixas[i.faixa] = faixas[i.faixa] || []).push(i); });
      Object.keys(faixas).sort(function (a, b) { return a - b; }).forEach(function (n) {
        temFaixa = true;
        var its = faixas[n];
        abaF.getRange(linhaF, 1, 1, 3).setValues([[nomeLoja(p.loja), '', 'FAIXA ITENS FOLHETO']]).setFontWeight('bold');
        abaF.getRange(linhaF + 1, 1, 1, 6).setValues([['ITENS', 'ORDEM', 'DESCRIÇÃO DOS PRODUTOS', 'PREÇO M.CLUBE', 'PREÇO DIRETO', 'TAMANHO  FAIXA']])
          .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
        abaF.getRange(linhaF + 2, 1, its.length, 6).setValues(its.map(function (i, k) {
          return [k === 0 ? its.length + ' Itens' : '', i.ordem, i.descricao, i.clube === null ? '' : i.clube, vendaFornecedor_(i), k === 0 ? i.tamanho : ''];
        }));
        abaF.getRange(linhaF + 2, 4, its.length, 2).setNumberFormat(dinheiro);
        linhaF += its.length + 4;
      });
    });
    if (!temFaixa) abaF.getRange(1, 1).setValue('Nenhuma faixa nos pedidos conferidos.');
    abaF.setColumnWidth(3, 380);

    // ---- CARTAZES (uma linha por produto, igual à aba "Cartaz folheto Fornecedor") ----
    var abaC = planilha.insertSheet('Cartazes');
    abaC.getRange(1, 1).setValue(camp.nome).setFontWeight('bold');
    var cab = ['LOJA', 'ORDEM', 'DESCRIÇÃO PRODUTO', 'PREÇO MEU CLUBE', 'PREÇO VENDA', 'QTDE CARTAZ', 'CARTAZ 00 (MAIOR) QTDE', 'CARTAZ 01 (MENOR) QTDE'];
    abaC.getRange(2, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    var linhasC = [];
    pedidos.forEach(function (p) {
      p.itens.filter(function (i) { return i.cartaz || i.c00 || i.c01; }).forEach(function (i) {
        linhasC.push([nomeLoja(p.loja), i.ordem, i.descricao, i.clube === null ? '' : i.clube, vendaFornecedor_(i), i.cartaz || '', i.c00 || '', i.c01 || '']);
      });
    });
    if (linhasC.length) {
      abaC.getRange(3, 1, linhasC.length, cab.length).setValues(linhasC);
      abaC.getRange(3, 4, linhasC.length, 2).setNumberFormat(dinheiro);
    } else abaC.getRange(3, 1).setValue('Nenhum cartaz nos pedidos conferidos.');
    abaC.setColumnWidth(3, 380);
    abaC.setFrozenRows(2);

    // ---- RESUMO (valor por loja, para o fechamento do mês) ----
    var abaR = planilha.insertSheet('Resumo');
    var cabR = ['LOJA', 'PEDIDO', 'FAIXAS', 'TAMANHOS', 'VALOR FAIXAS', 'CARTAZES', 'VALOR CARTAZES', 'VALOR TOTAL'];
    abaR.getRange(1, 1, 1, cabR.length).setValues([cabR]).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    var linhasR = pedidos.map(function (p) {
      var tams = {};
      p.itens.forEach(function (i) { if (i.faixa) tams[i.faixa] = i.tamanho; });
      var lista = Object.keys(tams).map(function (k) { return tams[k]; });
      var cartazes = p.itens.reduce(function (s, i) { return s + i.cartaz + i.c00 + i.c01; }, 0);
      var vF = lista.reduce(function (s, t) { return s + (valores[t] || 0); }, 0);
      var vC = p.itens.reduce(function (s, i) { return s + i.cartaz * config.valorCartaz + i.c00 * config.valor00 + i.c01 * config.valor01; }, 0);
      return [nomeLoja(p.loja), p.id, lista.length, lista.join(' + '), vF, cartazes, vC, vF + vC];
    });
    abaR.getRange(2, 1, linhasR.length, cabR.length).setValues(linhasR);
    var tot = linhasR.length + 2;
    abaR.getRange(tot, 1, 1, cabR.length).setValues([['TOTAL', '', '=SUM(C2:C' + (tot - 1) + ')', '', '=SUM(E2:E' + (tot - 1) + ')', '=SUM(F2:F' + (tot - 1) + ')', '=SUM(G2:G' + (tot - 1) + ')', '=SUM(H2:H' + (tot - 1) + ')']]).setFontWeight('bold');
    abaR.getRange(2, 5, linhasR.length + 1, 1).setNumberFormat(dinheiro);
    abaR.getRange(2, 7, linhasR.length + 1, 2).setNumberFormat(dinheiro);
    abaR.autoResizeColumns(1, cabR.length);

    // guarda o arquivo na mesma pasta da planilha de dados (se não conseguir, fica na raiz do Drive)
    try {
      var pasta = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
      if (pasta.hasNext()) DriveApp.getFileById(planilha.getId()).moveTo(pasta.next());
    } catch (erro) {}

    var url = planilha.getUrl();
    var trava = travar_();
    try {
      var aba = aba_(ABAS.PEDIDOS);
      var v = aba.getDataRange().getValues();
      var ids = {};
      pedidos.forEach(function (p) { ids[p.id] = true; });
      for (var i = 1; i < v.length; i++) {
        if (ids[limpar_(v[i][0], 20)]) {
          aba.getRange(i + 1, 7).setValue('ENVIADO AO FORNECEDOR');
          aba.getRange(i + 1, 15).setValue(url);
        }
      }
      registrarEnvio_(Object.keys(ids), true, '');
    } finally {
      trava.releaseLock();
    }
    SpreadsheetApp.flush(); mudou_();
    return { sucesso: true, url: url, total: pedidos.length, mensagem: 'Arquivo criado com ' + pedidos.length + ' pedido(s).' };
  });
}

// =====================================================================
// FERRAMENTAS PARA RODAR NO EDITOR
// =====================================================================
function conferirAbaLogin() {
  var aba = abaLogin_();
  if (!aba) { Logger.log('Aba LOGIN não encontrada na planilha ' + PLANILHA_LOGIN_ID); return; }
  var v = aba.getDataRange().getValues();
  Logger.log('Aba LOGIN com ' + (v.length - 1) + ' usuário(s). SSO_CHAVE configurada: ' + ssoConfigurado_());
}
