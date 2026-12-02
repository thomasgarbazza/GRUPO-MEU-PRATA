// =====================================================================
// PORTAL "GERADOR DE PLACAS" (App da Web)
// Login: mesmos usuários e senhas da aba LOGIN do Portal Meu Prata (CONFIG.PLANILHA_LOGIN_ID)
// Login único (SSO): precisa da MESMA chave do Portal em
//   Configurações do projeto (engrenagem) → Propriedades do script → SSO_CHAVE
// Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
// =====================================================================
var SSO_VALIDADE_HORAS = 8;

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Veio do Portal com ?token=...: entra direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  template.versao = CONFIG.VERSAO;

  var pagina = template.evaluate()
    .setTitle('Gerador de Placas - Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // abre dentro do Portal Meu Prata
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// DADOS PARA O PORTAL (todas pedem o passe da sessão; sem passe válido, nada é lido)
// =====================================================================

// Ofertas calculadas + modelos + passe renovado (o portal aberto o dia todo não perde o login)
function getDadosPlacas(token) {
  var usuario = usuarioDaSessao_(token);
  var ss = planilhaPlacas_();
  var permissoes = permissoesDe_(usuario);
  // login de loja ("MEU PRATA 08"): só as ofertas dela ou de todas as lojas, valendo hoje ou começando amanhã
  var loja = lojaDoUsuario_(usuario);
  var ofertas = lerOfertas_();
  if (loja) ofertas = ofertasDaLoja_(ofertas, loja);
  var resposta = {
    ofertas: ofertas,
    modelos: modelosParaTela_(ss),
    permissoes: permissoes,
    produtos: infoProdutos_(),
    loja: loja,
    lojas: permissoes.ofertas ? lojasDoLogin_() : [], // para o escritório escolher as lojas da oferta
    impressas: lerImpressas_(usuario),                // placas que esta loja (ou este usuário) já imprimiu
    atualizadoEm: agoraTexto_()
  };
  try { resposta.token = gerarTokenSSO_(usuario.nome); } catch (erro) {}
  return resposta;
}

// Anota cada impressão na aba HISTÓRICO (quem, quando, tamanho, modelo e quantas placas)
function registrarImpressao(token, tamanho, modelo, quantidade, produtos) {
  var usuario = usuarioDaSessao_(token);
  exigir_(usuario, 'imprimir');
  try {
    var ss = planilhaPlacas_();
    var aba = abaPorPrefixo_(ss, CONFIG.ABA_HISTORICO);
    if (!aba) {
      aba = ss.insertSheet(CONFIG.ABA_HISTORICO);
      aba.appendRow(['DATA', 'HORA', 'USUÁRIO', 'TAMANHO', 'MODELO', 'PLACAS', 'PRODUTOS']);
      aba.setFrozenRows(1);
    }
    var agora = new Date(), fuso = Session.getScriptTimeZone();
    aba.appendRow([Utilities.formatDate(agora, fuso, 'dd/MM/yyyy'), Utilities.formatDate(agora, fuso, 'HH:mm:ss'),
      textoSeguro_(usuario.nome), textoSeguro_(tamanho), textoSeguro_(modelo), Number(quantidade) || 0,
      textoSeguro_(String(produtos || '').slice(0, 2000))]);
  } catch (erro) {
    // o histórico nunca impede a impressão
  }
  return true;
}

// Passe da sessão -> usuário da aba LOGIN. Sem passe válido, para tudo.
function usuarioDaSessao_(token) {
  var nome = token ? validarTokenSSO_(token) : null;
  var linha = nome ? usuarioGuardado_(nome) : null;
  if (!linha) throw new Error('Sua sessão expirou. Saia e entre de novo.');
  return linha;
}

// O passe já é assinado: basta saber o nome e o nível do usuário. Isso fica guardado 10 min por usuário,
// para cada clique no site não abrir a planilha do Portal (a senha não é guardada).
function usuarioGuardado_(nome) {
  return memo_('login_' + nome, function () {
    var chave = 'login_' + gerarHashSHA256_(normalizarUsuario(nome)).substring(0, 40);
    var cache = CacheService.getScriptCache();
    try { var salvo = cache.get(chave); if (salvo) return JSON.parse(salvo); } catch (erro) {}
    var linha = buscarUsuarioLogin_(nome);
    if (!linha) return null;
    var curto = { nome: linha.nome, nivel: linha.nivel };
    try { cache.put(chave, JSON.stringify(curto), 600); } catch (erro) {}
    return curto;
  });
}

// texto que começa com = + - @ viraria fórmula na planilha: grava como texto
function textoSeguro_(texto) {
  var s = (texto === null || texto === undefined) ? '' : texto.toString();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function agoraTexto_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
}

// =====================================================================
// LOGIN (aba LOGIN da planilha do Portal)
//   Coluna A = Usuário · Coluna B = Senha (hash SHA-256) · Coluna E = Nível
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

function planilhaLogin_() {
  return SpreadsheetApp.openById(CONFIG.PLANILHA_LOGIN_ID);
}

function normalizarUsuario(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

function buscarUsuarioLogin_(usuario) {
  var aba = planilhaLogin_().getSheetByName('LOGIN');
  if (!aba) return null;
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(usuario);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === usuarioBusca) {
      return {
        nome: dados[i][COL_LOGIN_USUARIO].toString().trim(),
        senha: dados[i][COL_LOGIN_SENHA],
        nivel: dados[i][COL_LOGIN_NIVEL]
      };
    }
  }
  return null;
}

function gerarHashSHA256_(texto) {
  if (!texto) return '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  var txt = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i] < 0 ? raw[i] + 256 : raw[i];
    txt += (b < 16 ? '0' : '') + b.toString(16);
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

function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

function montarSessao_(linha) {
  var token = '', tokenErro = '';
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }
  if (!token) return { sucesso: false, mensagem: 'O gerador não está configurado: ' + tokenErro };
  var tokenDia = '';
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  return { sucesso: true, usuario: linha.nome, nivelAcesso: lerNivel_(linha.nivel), permissoes: permissoesDe_(linha), loja: lojaDoUsuario_(linha), nomeExibicao: primeiroNome_(linha.nome), foto: fotoDoUsuario_(linha.nome), token: token, tokenDia: tokenDia };
}

function realizarLogin(usuario, senha) {
  aplicarTrocaAprovada_(usuario);
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado no sistema.' };
  if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };
  return montarSessao_(linha);
}

function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  return linha ? montarSessao_(linha) : null;
}

// =====================================================================
// PASSE ASSINADO (igual ao do Portal Meu Prata)
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("propriedade 'SSO_CHAVE' não configurada neste projeto (copie a mesma do Portal).");
  return chave;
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
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar). Com "Encode" o passe nunca é lido.
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// ---------- MANTER CONECTADO (senha 1 vez por dia) ----------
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

// =====================================================================
// TROCA DE SENHA POR SOLICITAÇÃO (mesma fila do Portal: aba "SOLICITACOES SENHA" da planilha do Portal)
// =====================================================================
var ABA_SOLICITACOES_SENHA = 'SOLICITACOES SENHA';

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

function statusPedido_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado.' };
  if (!senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: 'A senha atual está incorreta.' };
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 4 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(linha.nome);
  var novoHash = gerarHashSHA256_(nova);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'PENDENTE') {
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
    var usuarioBusca = normalizarUsuario(usuario);
    var aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;
    var novoHash = (dados[aprovadas[aprovadas.length - 1]][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;

    var abaLogin = planilhaLogin_().getSheetByName('LOGIN');
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// Rode no editor uma vez para autorizar e conferir se tudo está ligado.
function conferirInstalacao() {
  var ok = function (t) { Logger.log('✅ ' + t); }, falha = function (t) { Logger.log('❌ ' + t); };
  try { getChaveSSO_(); ok('SSO_CHAVE configurada.'); } catch (e) { falha(e.message); }
  try { ok('Aba LOGIN do Portal: ' + (planilhaLogin_().getSheetByName('LOGIN') ? 'encontrada.' : 'NÃO encontrada.')); } catch (e) { falha('Não abri a planilha do Portal: ' + e.message); }
  try { ok(lerOfertas_().length + ' oferta(s) lida(s) da aba OFERTAS.'); } catch (e) { falha(e.message); }
  try { ok(lerProdutos_(planilhaPlacas_()).lista.length + ' produto(s) na aba PRODUTOS.'); } catch (e) { falha(e.message); }
  try {
    var modelos = modelosParaTela_(planilhaPlacas_());
    (modelos.length ? ok : falha)(modelos.length ? modelos.length + ' modelo(s) de placa: ' + modelos.map(function (m) { return m.nome + (m.padrao ? ' (padrão)' : ''); }).join(', ')
      : 'Nenhum modelo de placa ainda: importe pelo site, na tela 🎨 Modelos.');
  } catch (e) { falha(e.message); }
  try { ok('Pasta das imagens dos modelos: ' + pastaModelos_().getName()); } catch (e) { falha('Pasta dos modelos: ' + e.message); }
  var url = ScriptApp.getService().getUrl();
  (url ? ok : falha)(url ? 'Link do portal: ' + url : 'Portal ainda não publicado (Implantar › Nova implantação › App da Web).');
}
