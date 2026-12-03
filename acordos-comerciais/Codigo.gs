/**
 * ACORDOS COMERCIAIS - MEU PRATA  (padrão Portal Grupo Meu Prata)
 *
 * Telas: Acordos (tabela) · Resumo (tudo consolidado) · Gráficos.
 * Login com a aba LOGIN da planilha central, login único (SSO) entre portais e
 * "manter conectado" (senha 1 vez por dia).
 *
 * H = saldo pendente a receber.
 * I = valor já recebido.
 * Total contratado = H + I.
 *
 * Funções terminadas em "_" não podem ser chamadas pelo navegador.
 * Todas as funções de dados pedem o "passe" (token) do usuário logado.
 */

// ID da implantação deste projeto: o trecho do link publicado entre /s/ e /exec.
// É com ele que a aba USUARIOS EXTERNOS (coluna G) diz se um usuário externo pode entrar aqui.
// Se o link publicado mudar, troque só este texto.
const ID_IMPLANTACAO = 'COLE_AQUI_O_ID_DA_IMPLANTACAO';

const CONFIG = {
  ABA: 'Folha1',
  LINHA_INICIAL: 3,
  LOTE: 100,
  CACHE_SEGUNDOS: 21600,        // 6 h (o cache é refeito antes, sozinho, quando a planilha muda)
  TAMANHO_CHUNK: 90000,         // pedaços de até 90 mil caracteres (limite do cache do Google: 100 mil)
  COLUNAS: 9,
  PASTA_EXPORTACOES: 'Relatorios_Acordos_Comerciais',
  PASTA_DOCUMENTOS: 'COLE_AQUI_O_ID_DA_PASTA_DE_DOCUMENTOS', // aba Documentos: pasta principal do Drive
  PLANILHA_DADOS: 'COLE_AQUI_O_ID_DA_PLANILHA_DE_ACORDOS',
  PLANILHA_LOGIN: 'COLE_AQUI_O_ID_DA_PLANILHA_DE_LOGIN', // aba LOGIN (padrão de todos os portais)
  NIVEL_MAXIMO: 999             // quem tem nível MAIOR que este não entra (999 = todos da aba LOGIN)
};

var SSO_VALIDADE_HORAS = 8;

/* =====================================================================
   WEB APP
   ===================================================================== */

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('index');

  // veio de outro portal com ?token=... → tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
    .setTitle('Acordos Comerciais - Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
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

function onEdit(e) {
  try {
    if (e && e.range && e.range.getSheet().getName() === CONFIG.ABA) {
      invalidarVersaoCache_();
    }
  } catch (err) {
    console.error(err);
  }
}

function planilhaDados_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(CONFIG.PLANILHA_DADOS);
}

/* =====================================================================
   LOGIN · SENHAS EM HASH · SSO · MANTER CONECTADO
   ===================================================================== */

function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarHashSHA256_(texto) {
  if (!texto) return '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  var txt = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    if (s.length == 1) s = '0' + s;
    txt += s;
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

function gerarTokenSSO_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  var assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, getChaveSSO_()));
  return dadosB64 + '.' + assinatura;
}

// Confere assinatura e validade; devolve { u, exp } ou null
function lerTokenSSO_(token) {
  try {
    var partes = String(token || '').split('.');
    if (partes.length !== 2) return null;
    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados;
  } catch (erro) {
    return null;
  }
}

function validarTokenSSO_(token) {
  var d = lerTokenSSO_(token);
  return d ? d.u : null;
}

// ---- passe do dia ("manter conectado") ----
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
    if (!linha.externo && lerNivel_(linha.nivel) > CONFIG.NIVEL_MAXIMO) return { sucesso: false };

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
  if (!linha.externo && lerNivel_(linha.nivel) > CONFIG.NIVEL_MAXIMO) return null;
  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

// ---- aba LOGIN (planilha central) ----
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

// A planilha de LOGIN é aberta uma vez por chamada (abrir planilha é lento)
let PLANILHA_LOGIN_ABERTA_ = null;
function planilhaLogin_() {
  if (!PLANILHA_LOGIN_ABERTA_) PLANILHA_LOGIN_ABERTA_ = SpreadsheetApp.openById(CONFIG.PLANILHA_LOGIN);
  return PLANILHA_LOGIN_ABERTA_;
}

function abaLogin_() {
  return planilhaLogin_().getSheetByName('LOGIN');
}

function normalizarUsuario(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Procura primeiro na aba LOGIN; se não achar, nos USUÁRIOS EXTERNOS (só quem pode entrar NESTE projeto).
// O mesmo login nas duas abas: vale o da LOGIN.
function buscarUsuarioLogin_(usuario) {
  var aba = abaLogin_();
  if (!aba) return null;
  var dados = aba.getDataRange().getValues();
  guardarNiveis_(dados); // aproveita a leitura: a 1ª tela depois do login não precisa abrir o LOGIN de novo
  var alvo = normalizarUsuario(usuario);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === alvo) {
      return {
        nome: dados[i][COL_LOGIN_USUARIO].toString().trim(),
        senha: dados[i][COL_LOGIN_SENHA],
        nivel: dados[i][COL_LOGIN_NIVEL]
      };
    }
  }
  var ext = externoPorLogin_(usuario);
  if (ext && ext.entra) {
    return {
      nome: ext.usuario,
      senha: pareceHash_(ext.senha) ? ext.senha : '', // externo só entra com senha em hash (coluna B)
      nivel: 999,          // nunca ADM
      externo: true,
      nomeExibicao: ext.nome
    };
  }
  return null;
}

/* =====================================================================
   USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
   Aba "USUARIOS EXTERNOS" da planilha central de login — este projeto SÓ LÊ.
     A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO)
     E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS (IDs de implantação, separados por espaço)
   O externo entra aqui se ATIVO = SIM e a coluna G tiver o ID deste projeto.
   Aqui ele só CONSULTA (Acordos, Resumo, Gráficos, imprimir e exportar); não vê Documentos e nunca é ADM.
   Se a aba não existir ou a planilha estiver fora do ar, nada muda para os usuários padrão.
   ===================================================================== */
const ABA_EXTERNOS = 'USUARIOS EXTERNOS';

// IDs que valem como "este projeto": a constante do topo + o do próprio script (reserva)
function idsDesteProjeto_() {
  const ids = [ID_IMPLANTACAO];
  try {
    const m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^/]+)\/(exec|dev)/);
    if (m && ids.indexOf(m[1]) === -1) ids.push(m[1]);
  } catch (e) {}
  return ids;
}

// Lê a aba inteira de uma vez. null = planilha indisponível · [] = aba não existe ou vazia
function lerAbaExternos_() {
  let aba;
  try { aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS); } catch (e) { return null; }
  if (!aba) return [];
  const ids = idsDesteProjeto_();
  return aba.getDataRange().getValues().slice(1)
    .filter(l => String(l[0] || '').trim())
    .map(l => {
      const projetos = String(l[6] || '').split(/[\s,;]+/).filter(Boolean)
        .map(p => { const m = p.match(/\/s\/([^/?#]+)/); return m ? m[1] : p; }); // aceita também o link inteiro
      const ativo = statusPedido_(l[3]) === 'SIM';
      const liberado = projetos.some(p => ids.indexOf(p) > -1);
      const senha = String(l[1] || '').trim();
      return {
        usuario: String(l[0]).trim(),
        senha: senha,
        nome: String(l[2] || '').trim(),
        ativo: ativo,
        liberado: liberado,
        senhaOk: pareceHash_(senha),
        entra: ativo && liberado
      };
    });
}

// Resumo SEM senhas, guardado 5 min (para conferir o passe a cada clique sem abrir a planilha)
function externosResumo_() {
  const cache = CacheService.getScriptCache();
  const salvo = cache.get('ACORDOS_EXTERNOS');
  if (salvo) return JSON.parse(salvo);
  const lista = lerAbaExternos_();
  const mapa = {};
  (lista || []).forEach(e => {
    const k = normalizarUsuario(e.usuario);
    if (!mapa[k]) mapa[k] = { usuario: e.usuario, nome: e.nome, ativo: e.ativo, liberado: e.liberado, entra: e.entra };
  });
  // planilha fora do ar: guarda só 1 min para tentar de novo logo
  try { cache.put('ACORDOS_EXTERNOS', JSON.stringify(mapa), lista === null ? 60 : 300); } catch (e) {}
  return mapa;
}

// Busca direta (com senha) — usada só no login
function externoPorLogin_(usuario) {
  const alvo = normalizarUsuario(usuario);
  const lista = lerAbaExternos_() || [];
  return lista.find(e => normalizarUsuario(e.usuario) === alvo) || null;
}

// O login é de um usuário externo (e não está na aba LOGIN)?
function ehExterno_(usuario) {
  const k = normalizarUsuario(usuario);
  if (niveisLogin_()[k] !== undefined) return false;
  return !!externosResumo_()[k];
}

// Rode no editor: lista os externos e diz, para cada um, se entra neste projeto e por quê.
function conferirExternos() {
  Logger.log('IDs deste projeto: ' + idsDesteProjeto_().join(' | '));
  const lista = lerAbaExternos_();
  if (lista === null) { Logger.log('❌ Não consegui abrir a planilha central de login (' + CONFIG.PLANILHA_LOGIN + ').'); return; }
  if (!planilhaLogin_().getSheetByName(ABA_EXTERNOS)) {
    Logger.log('ℹ A aba "' + ABA_EXTERNOS + '" ainda não existe na planilha central. Só os usuários da aba LOGIN entram.');
    return;
  }
  if (!lista.length) { Logger.log('ℹ A aba "' + ABA_EXTERNOS + '" está vazia.'); return; }
  const niveis = niveisLogin_();
  lista.forEach(e => {
    let motivo;
    if (niveis[normalizarUsuario(e.usuario)] !== undefined) motivo = '➖ também está na aba LOGIN — vale o cadastro da LOGIN';
    else if (!e.ativo) motivo = '🚫 NÃO entra: está desativado (coluna D diferente de SIM)';
    else if (!e.liberado) motivo = '🚫 NÃO entra: este projeto não está na coluna G (projetos liberados)';
    else if (!e.senhaOk) motivo = '⚠ liberado, mas a senha da coluna B não é um hash válido — não consegue entrar com senha (só pelo login único)';
    else motivo = '✅ ENTRA — só consulta (Acordos, Resumo, Gráficos), sem Documentos';
    Logger.log(e.usuario + (e.nome ? ' (' + e.nome + ')' : '') + ': ' + motivo);
  });
}

// Só número puro vira nível; vazio, texto ou data = 999.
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
    foto: fotoDoUsuario_(linha.nome),
    nivelAcesso: lerNivel_(linha.nivel),
    externo: !!linha.externo,                 // usuário externo: só consulta
    nomeExibicao: linha.nomeExibicao || '',   // nome da coluna C dos externos, para o "Olá"
    docs: linha.externo ? '' : permissaoDocumentos_(linha.nome), // '' · 'VER' · 'GERENCIAR' · 'ADMIN' (aba Documentos)
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro
  };
}

function realizarLogin(usuario, senha) {
  var aba;
  try { aba = abaLogin_(); } catch (erro) {
    return { sucesso: false, mensagem: 'Não consegui abrir a planilha de LOGIN: ' + erro.message };
  }
  if (!aba) return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };

  aplicarTrocaAprovada_(usuario);

  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado no sistema.' };
  if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };
  if (!linha.externo && lerNivel_(linha.nivel) > CONFIG.NIVEL_MAXIMO) {
    return { sucesso: false, mensagem: 'Seu usuário não tem acesso aos Acordos Comerciais.' };
  }

  var sessao = montarSessao_(linha);
  // Sem o passe as telas de dados não funcionam: avisa logo no login
  if (!sessao.token) return { sucesso: false, mensagem: 'Configuração pendente: ' + sessao.tokenErro };

  registrarHistorico_(linha.nome);
  return sessao;
}

// Fica na planilha do LOGIN, aba própria: gravar na planilha dos acordos marcaria
// o arquivo como "alterado" e obrigaria o portal a reler os 34 mil acordos a cada login.
function registrarHistorico_(usuario) {
  try {
    var planilha = planilhaLogin_();
    var aba = planilha.getSheetByName('HISTORICO ACORDOS');
    if (!aba) {
      aba = planilha.insertSheet('HISTORICO ACORDOS');
      aba.appendRow(['USUÁRIO', 'DATA', 'HORA']);
    }
    var agora = new Date();
    aba.appendRow([
      textoSeguro_(usuario),
      Utilities.formatDate(agora, Session.getScriptTimeZone(), 'dd/MM/yyyy'),
      Utilities.formatDate(agora, Session.getScriptTimeZone(), 'HH:mm:ss')
    ]);
  } catch (erro) {}
}

function textoSeguro_(texto) {
  var t = (texto === null || texto === undefined ? '' : texto).toString();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

// ---- troca de senha por SOLICITAÇÃO (aba "SOLICITACOES SENHA" na planilha do LOGIN) ----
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
  if (linha.externo) return { sucesso: false, mensagem: 'A senha de usuário externo é trocada pelo ADM no Portal de Links.' };
  if (!senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: 'A senha atual está incorreta.' };

  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 4 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var alvo = normalizarUsuario(linha.nome);
  var novoHash = gerarHashSHA256_(nova);

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario(dados[i][1]) === alvo && statusPedido_(dados[i][3]) === 'PENDENTE') {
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
    var alvo = normalizarUsuario(usuario);
    var aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === alvo && statusPedido_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;

    var novoHash = (dados[aprovadas[aprovadas.length - 1]][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;

    var abaLogin = abaLogin_();
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === alvo) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaLogin.getRange(j + 1, colData).setValue(agoraTexto_());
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

// ---- foto do usuário (mesma pasta do organograma) ----
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS';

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
      var nome = arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '');
      fotos.push({ chave: normalizarNomeFoto_(nome), id: arq.getId() });
    }
  } catch (erro) {
    return fotos;
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 21600); // 6 h: a pasta de fotos quase não muda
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
    var fotos = lerFotosOrganograma_();
    var id = acharFoto_(nomeUsuario, fotos);
    if (!id) {
      var primeiro = normalizarNomeFoto_(nomeUsuario).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiro; });
      if (primeiro && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// ---- conferência do passe em toda chamada de dados ----
// Lista "usuário → nível" guardada por 5 min (não lê a planilha de LOGIN a cada clique)
function niveisLogin_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('ACORDOS_NIVEIS_LOGIN');
  if (salvo) return JSON.parse(salvo);
  var aba = abaLogin_();
  return aba ? guardarNiveis_(aba.getDataRange().getValues()) : {};
}

function guardarNiveis_(dados) {
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO]) mapa[normalizarUsuario(dados[i][COL_LOGIN_USUARIO])] = lerNivel_(dados[i][COL_LOGIN_NIVEL]);
  }
  try { CacheService.getScriptCache().put('ACORDOS_NIVEIS_LOGIN', JSON.stringify(mapa), 300); } catch (e) {}
  return mapa;
}

function exigirSessao_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) throw new Error('SESSAO_EXPIRADA: sua sessão expirou. Entre novamente.');
  var k = normalizarUsuario(usuario);
  var nivel = niveisLogin_()[k];
  if (nivel === undefined) {
    // não está na LOGIN: só segue se for externo ATIVO e com este projeto liberado (reconferido a cada 5 min)
    var ext = externosResumo_()[k];
    if (!ext || !ext.entra) throw new Error('SESSAO_EXPIRADA: seu usuário não tem acesso a este portal.');
    return usuario;
  }
  if (nivel > CONFIG.NIVEL_MAXIMO) {
    throw new Error('SESSAO_EXPIRADA: seu usuário não tem acesso a este portal.');
  }
  return usuario;
}

// Chamado pelo portal na atualização automática: devolve um passe novo (o portal aberto o dia todo não perde o login)
function renovarPasse(token) {
  var usuario = exigirSessao_(token);
  return gerarTokenSSO_(usuario);
}

// Rode no editor para conferir se a planilha de LOGIN abre e quantos usuários existem.
function conferirAbaLogin() {
  var aba = abaLogin_();
  if (!aba) { Logger.log('❌ Aba LOGIN não encontrada na planilha ' + CONFIG.PLANILHA_LOGIN); return; }
  Logger.log('✅ Aba LOGIN aberta: ' + (aba.getLastRow() - 1) + ' usuário(s).');
  try { getChaveSSO_(); Logger.log('✅ SSO_CHAVE configurada.'); }
  catch (e) { Logger.log('❌ ' + e.message); }
}

/* =====================================================================
   CACHE DOS DADOS (rápido)
   - A Folha1 é lida UMA vez e guardada compactada (gzip) no cache por até 6 h.
   - O cache é refeito sozinho quando a planilha muda (edição, importação ou
     script), porque o portal confere a data da última alteração do arquivo
     (no máximo 1 vez por minuto). O botão ↻ Atualizar força a releitura.
   - Opcional: rode instalarAquecimento() uma vez para o cache ser refeito em
     segundo plano a cada 10 min — assim ninguém espera a planilha ser lida.
   ===================================================================== */

// Ordem dos campos guardados no cache (lista em vez de objeto = menos espaço)
const CAMPOS_REGISTRO_ = ['loja', 'idFornecedor', 'nomeFornecedor', 'titulo', 'dataEmissao', 'dataVencimento',
  'formaPagamento', 'acordo', 'valorReceber', 'valorPago', 'ano', 'mes'];

function invalidarVersaoCache_() {
  PropertiesService.getScriptProperties()
    .setProperty('ACORDOS_CACHE_VERSION', String(Date.now()));
  CacheService.getScriptCache().remove('ACORDOS_ULT_ALTERACAO');
}

function limparCacheDashboard(token) {
  exigirSessao_(token);
  invalidarVersaoCache_();
  return { sucesso: true };
}

// Versão dos dados = versão do onEdit/↻ + data da última alteração do arquivo
function versaoDados_(cache) {
  const versao = PropertiesService.getScriptProperties().getProperty('ACORDOS_CACHE_VERSION') || '1';
  let alteracao = cache.get('ACORDOS_ULT_ALTERACAO');
  if (alteracao === null) {
    try {
      alteracao = String(DriveApp.getFileById(planilhaDados_().getId()).getLastUpdated().getTime());
    } catch (e) {
      alteracao = '0';
    }
    cache.put('ACORDOS_ULT_ALTERACAO', alteracao, 60); // confere de novo daqui a 1 minuto
  }
  return versao + '_' + alteracao;
}

let DATASET_MEMORIA_ = null; // dentro da mesma chamada, lê o cache uma vez só

function obterDataset_() {
  if (DATASET_MEMORIA_) return DATASET_MEMORIA_;
  const cache = CacheService.getScriptCache();
  const versao = versaoDados_(cache);
  const chaveManifesto = 'ACORDOS_V3_' + versao;

  let existente = lerDatasetCache_(cache, chaveManifesto);
  if (existente !== null) return (DATASET_MEMORIA_ = existente);

  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    existente = lerDatasetCache_(cache, chaveManifesto);
    if (existente !== null) return (DATASET_MEMORIA_ = existente);

    const registros = lerPlanilha_();
    salvarDatasetCache_(registros, cache, chaveManifesto);
    return (DATASET_MEMORIA_ = registros);
  } finally {
    lock.releaseLock();
  }
}

function lerPlanilha_() {
  const sheet = planilhaDados_().getSheetByName(CONFIG.ABA);
  if (!sheet) throw new Error("Aba '" + CONFIG.ABA + "' não encontrada.");

  const ultimaLinha = sheet.getLastRow();
  if (ultimaLinha < 1) return [];
  const ultimaColuna = Math.max(sheet.getLastColumn(), CONFIG.COLUNAS);

  const valores = sheet.getRange(1, 1, ultimaLinha, ultimaColuna).getValues();
  const leitura = mapearColunas_(valores);

  const registros = [];
  for (let i = leitura.primeiraLinha; i < valores.length; i++) {
    const linha = valores[i];
    if (ehLinhaCabecalho_(linha)) continue; // cabeçalho repetido no meio dos dados
    const r = normalizarRegistro_(linha, leitura.colunas);
    if (!r.loja && !r.idFornecedor && !r.nomeFornecedor && !r.acordo && !r.titulo &&
        r.valorReceber === 0 && r.valorPago === 0) continue;
    registros.push(r);
  }
  return registros;
}

function lerDatasetCache_(cache, chaveManifesto) {
  try {
    const manifesto = cache.get(chaveManifesto);
    if (manifesto === null) return null;
    const n = Number(manifesto);
    if (!n) return [];
    const chaves = [];
    for (let i = 0; i < n; i++) chaves.push(chaveManifesto + '_' + i);
    const blocos = cache.getAll(chaves);
    let b64 = '';
    for (let i = 0; i < n; i++) {
      if (blocos[chaves[i]] === undefined) return null;
      b64 += blocos[chaves[i]];
    }
    const json = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString('UTF-8');
    const linhas = JSON.parse(json);
    const campos = CAMPOS_REGISTRO_, q = campos.length;
    const registros = new Array(linhas.length);
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i], r = {};
      for (let c = 0; c < q; c++) r[campos[c]] = l[c];
      registros[i] = r;
    }
    return registros;
  } catch (erro) {
    console.warn('Cache indisponível: ' + erro);
    return null;
  }
}

function salvarDatasetCache_(registros, cache, chaveManifesto) {
  try {
    const linhas = registros.map(r => CAMPOS_REGISTRO_.map(c => r[c]));
    const gz = Utilities.gzip(Utilities.newBlob(JSON.stringify(linhas), 'application/json'));
    const b64 = Utilities.base64Encode(gz.getBytes());
    const pedacos = {};
    let n = 0;
    for (let i = 0; i < b64.length; i += CONFIG.TAMANHO_CHUNK) {
      pedacos[chaveManifesto + '_' + n] = b64.substring(i, i + CONFIG.TAMANHO_CHUNK);
      n++;
    }
    if (n) cache.putAll(pedacos, CONFIG.CACHE_SEGUNDOS);
    cache.put(chaveManifesto, String(n), CONFIG.CACHE_SEGUNDOS);
  } catch (erro) {
    console.warn('Falha ao salvar cache: ' + erro);
    cache.remove(chaveManifesto);
  }
}

// Gatilho de tempo (opcional): mantém o cache sempre pronto
function aquecerCacheAcordos() {
  obterDataset_();
}

// Rode UMA vez no editor para ligar o aquecimento automático a cada 10 minutos.
function instalarAquecimento() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'aquecerCacheAcordos')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('aquecerCacheAcordos').timeBased().everyMinutes(10).create();
  aquecerCacheAcordos();
  Logger.log('✅ Aquecimento ligado: o cache dos acordos é refeito a cada 10 minutos quando a planilha muda.');
}

// Rode no editor para medir quanto tempo cada etapa leva.
function medirVelocidade() {
  let t = Date.now();
  const registros = lerPlanilha_();
  Logger.log('Ler a Folha1: ' + (Date.now() - t) + ' ms · ' + registros.length + ' acordos');
  const cache = CacheService.getScriptCache();
  t = Date.now();
  salvarDatasetCache_(registros, cache, 'ACORDOS_TESTE');
  Logger.log('Guardar no cache: ' + (Date.now() - t) + ' ms');
  t = Date.now();
  const lidos = lerDatasetCache_(cache, 'ACORDOS_TESTE');
  Logger.log('Ler do cache: ' + (Date.now() - t) + ' ms · ' + (lidos ? lidos.length : 'FALHOU'));
  t = Date.now();
  const f = criarFiltro_({});
  const ind = calcularIndicadoresLista_(lidos.filter(f));
  Logger.log('Calcular indicadores: ' + (Date.now() - t) + ' ms · saldo ' + ind.totalValorPendente);
}

/* ---------------------------------------------------------------------
   COLUNAS DA FOLHA1 PELO NOME DO CABEÇALHO
   O portal procura a linha de títulos (a que tem "LOJA") e acha cada coluna
   pelo nome, então colunas novas ou mudadas de lugar não bagunçam a tabela.
   Se algum título não for encontrado, usa a posição antiga (A..I).
   --------------------------------------------------------------------- */
const COLUNAS_PADRAO_ = {
  loja: 0, idFornecedor: 1, nomeFornecedor: 2, dataEmissao: 3, dataVencimento: 4,
  formaPagamento: 5, acordo: 6, valorReceber: 7, valorPago: 8, titulo: -1
};

function textoCabecalho_(v) {
  return String(v === null || v === undefined ? '' : v)
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

function ehLinhaCabecalho_(linha) {
  return linha.some(v => textoCabecalho_(v) === 'LOJA') &&
         linha.some(v => /FORNECEDOR/.test(textoCabecalho_(v)));
}

// Ordem importa: o primeiro campo que reconhece o título fica com a coluna.
const REGRAS_COLUNAS_ = [
  ['loja', t => /^LOJA/.test(t)],
  ['idFornecedor', t => /^(ID|COD|CODIGO|CD)\b.*FORN/.test(t)],
  ['nomeFornecedor', t => /FORNECEDOR/.test(t)],
  ['dataEmissao', t => /EMISS/.test(t)],
  ['dataVencimento', t => /VENC/.test(t)],
  ['formaPagamento', t => /FORMA/.test(t)],
  ['titulo', t => /TITULO|NOTA|^N\.? ?F\b|^NF/.test(t)],
  ['acordo', t => /ACORDO|DESCRI/.test(t)],
  ['valorReceber', t => /RECEBER|PENDENTE|SALDO|ABERTO/.test(t)],
  ['valorPago', t => /PAGO|RECEBIDO/.test(t)]
];

function mapearColunas_(valores) {
  const limite = Math.min(valores.length, 10);
  for (let i = 0; i < limite; i++) {
    if (!ehLinhaCabecalho_(valores[i])) continue;
    const colunas = {};
    valores[i].forEach((v, c) => {
      const t = textoCabecalho_(v);
      if (!t) return;
      const regra = REGRAS_COLUNAS_.find(([campo, teste]) => colunas[campo] === undefined && teste(t));
      if (regra) colunas[regra[0]] = c;
    });
    // valores com título fora do esperado: usam as próximas colunas com título que sobraram (na ordem)
    const usadas = new Set(Object.values(colunas));
    const sobras = valores[i].map((v, c) => c).filter(c => !usadas.has(c) && textoCabecalho_(valores[i][c]));
    ['valorReceber', 'valorPago'].forEach(campo => {
      if (colunas[campo] === undefined && sobras.length) colunas[campo] = sobras.shift();
    });
    Object.keys(COLUNAS_PADRAO_).forEach(campo => {
      if (colunas[campo] === undefined) colunas[campo] = COLUNAS_PADRAO_[campo];
    });
    return { primeiraLinha: i + 1, colunas: colunas, achouCabecalho: true };
  }
  // sem linha de títulos: posições antigas, a partir da LINHA_INICIAL
  return { primeiraLinha: CONFIG.LINHA_INICIAL - 1, colunas: Object.assign({}, COLUNAS_PADRAO_), achouCabecalho: false };
}

// Rode no editor para ver em qual coluna o portal achou cada informação.
function conferirColunas() {
  const sheet = planilhaDados_().getSheetByName(CONFIG.ABA);
  const valores = sheet.getRange(1, 1, Math.min(sheet.getLastRow(), 10), sheet.getLastColumn()).getValues();
  const l = mapearColunas_(valores);
  const letra = c => c < 0 ? '(não encontrada)' : String.fromCharCode(65 + c);
  Logger.log(l.achouCabecalho ? 'Cabeçalho na linha ' + l.primeiraLinha : '⚠ Cabeçalho não encontrado; usando posições antigas.');
  Object.keys(l.colunas).forEach(campo => Logger.log(campo + ' → coluna ' + letra(l.colunas[campo])));
}

function normalizarRegistro_(r, col) {
  col = col || COLUNAS_PADRAO_;
  const pega = campo => col[campo] >= 0 ? r[col[campo]] : '';
  const dataEmissao = formatarData_(pega('dataEmissao'));
  const dataVencimento = formatarData_(pega('dataVencimento'));
  let ano = '', mes = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataVencimento)) {
    ano = dataVencimento.substring(0, 4);
    mes = dataVencimento.substring(5, 7);
  }
  return {
    loja: valorTexto_(pega('loja')),
    idFornecedor: valorTexto_(pega('idFornecedor')),
    nomeFornecedor: valorTexto_(pega('nomeFornecedor')),
    titulo: valorTexto_(pega('titulo')),
    dataEmissao: dataEmissao,
    dataVencimento: dataVencimento,
    formaPagamento: valorTexto_(pega('formaPagamento')),
    acordo: valorTexto_(pega('acordo')),
    valorReceber: numero_(pega('valorReceber')),
    valorPago: numero_(pega('valorPago')),
    ano: ano,
    mes: mes
  };
}

function formatarData_(valor) {
  if (!valor) return '';
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return '';
    // sem Utilities.formatDate: com 34 mil linhas aquilo eram ~68 mil chamadas lentas ao Google
    const m = valor.getMonth() + 1, d = valor.getDate();
    return valor.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  const texto = String(valor).trim();
  let m = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return m[3] + '-' + m[2] + '-' + m[1];
  m = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return texto;
}

function numero_(valor) {
  if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
  if (valor === null || valor === undefined || valor === '') return 0;
  let texto = String(valor).trim();
  if (!texto) return 0;
  texto = texto.replace(/\s/g, '').replace(/R\$/gi, '');
  if (texto.indexOf(',') !== -1) texto = texto.replace(/\./g, '').replace(',', '.');
  const resultado = Number(texto);
  return isFinite(resultado) ? resultado : 0;
}

function valorTexto_(valor) {
  return valor === null || valor === undefined ? '' : String(valor).trim();
}

/* =====================================================================
   CHAMADAS DO PORTAL (todas conferem o passe)
   ===================================================================== */

/**
 * UMA chamada traz tudo o que a tela precisa: 1ª página da tabela, indicadores
 * (resumo e gráficos), opções dos filtros (se pedidas) e um passe renovado.
 * Os dados são lidos e filtrados uma vez só.
 */
function carregarPainel(token, filtros, comOpcoes) {
  const usuario = exigirSessao_(token);
  filtros = filtros || {};
  const dados = obterDataset_();
  const lista = dados.filter(criarFiltro_(filtros));
  const pagina = paginar_(lista, filtros, 0, CONFIG.LOTE);
  let tokenNovo = '';
  try { tokenNovo = gerarTokenSSO_(usuario); } catch (e) {}
  return {
    registros: pagina,
    totalRegistros: dados.length,
    totalFiltrado: lista.length,
    temMais: pagina.length < lista.length,
    indicadores: calcularIndicadoresLista_(lista),
    opcoes: comOpcoes ? obterOpcoesFiltros_(dados) : null,
    docs: permissaoDocumentos_(usuario), // permissão atualizada (a aba aparece/some sem precisar sair)
    token: tokenNovo
  };
}

function getPrimeiraPagina(token, filtros) {
  return getPaginaRegistros(token, filtros, 0, CONFIG.LOTE);
}

function getPaginaRegistros(token, filtros, offset, limite) {
  exigirSessao_(token);
  filtros = filtros || {};
  const dados = obterDataset_();
  offset = Math.max(0, Number(offset) || 0);
  limite = Math.min(Math.max(1, Number(limite) || CONFIG.LOTE), 200);
  const lista = dados.filter(criarFiltro_(filtros));
  const pagina = paginar_(lista, filtros, offset, limite);
  return {
    registros: pagina,
    totalFiltrado: lista.length,
    totalRegistros: dados.length,
    offset: offset,
    limite: limite,
    temMais: offset + pagina.length < lista.length
  };
}

function getIndicadoresFiltrados(token, filtros) {
  exigirSessao_(token);
  return calcularIndicadores_(obterDataset_(), filtros || {});
}

function getOpcoesFiltros(token) {
  exigirSessao_(token);
  return obterOpcoesFiltros_(obterDataset_());
}

function getDadosExportacao(token, filtros) {
  exigirSessao_(token);
  filtros = filtros || {};
  const lista = obterDataset_().filter(criarFiltro_(filtros));
  return {
    registros: paginar_(lista, filtros, 0, lista.length),
    indicadores: calcularIndicadoresLista_(lista),
    totalFiltrado: lista.length
  };
}

/* =====================================================================
   FILTROS
   ===================================================================== */

let HOJE_CACHE_ = '';
function hojeISO_() {
  if (!HOJE_CACHE_) HOJE_CACHE_ = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return HOJE_CACHE_;
}

function obterSituacao_(r) {
  if (r.valorReceber > 0) return 'A RECEBER';
  if (r.valorPago > 0) return 'PAGO';
  return 'SEM MOVIMENTO';
}

// Com saldo e vencimento antes de hoje (datas em "aaaa-mm-dd" comparam como texto)
function estaVencido_(r) {
  return r.valorReceber > 0 && r.dataVencimento.length === 10 && r.dataVencimento < hojeISO_();
}

// Lista marcada -> conjunto (null = sem filtro)
function conjunto_(lista) {
  return Array.isArray(lista) && lista.length ? new Set(lista.map(String)) : null;
}

/**
 * Monta o filtro UMA vez e devolve uma função rápida para testar cada acordo.
 * Situação: marcar várias = qualquer uma serve; "VENCIDO" = a receber com vencimento já passado.
 */
function criarFiltro_(f) {
  f = f || {};
  const lojas = conjunto_(f.lojas), ids = conjunto_(f.idsFornecedores), nomes = conjunto_(f.nomesFornecedores);
  const formas = conjunto_(f.formasPagamento), anos = conjunto_(f.anos), meses = conjunto_(f.meses);
  const situacoes = conjunto_(f.situacoes);
  const emiIni = f.dataEmissaoInicial || '', emiFim = f.dataEmissaoFinal || '';
  const venIni = f.dataVencimentoInicial || '', venFim = f.dataVencimentoFinal || '';
  const pesquisa = String(f.pesquisa || '').trim().toLowerCase();

  return function (r) {
    if (lojas && !lojas.has(r.loja)) return false;
    if (ids && !ids.has(r.idFornecedor)) return false;
    if (nomes && !nomes.has(r.nomeFornecedor)) return false;
    if (formas && !formas.has(r.formaPagamento)) return false;
    if (anos && !anos.has(r.ano)) return false;
    if (meses && !meses.has(r.mes)) return false;
    if (emiIni || emiFim) {
      if (!r.dataEmissao || (emiIni && r.dataEmissao < emiIni) || (emiFim && r.dataEmissao > emiFim)) return false;
    }
    if (venIni || venFim) {
      if (!r.dataVencimento || (venIni && r.dataVencimento < venIni) || (venFim && r.dataVencimento > venFim)) return false;
    }
    if (situacoes && !situacoes.has(obterSituacao_(r)) && !(situacoes.has('VENCIDO') && estaVencido_(r))) return false;
    if (pesquisa) {
      const texto = (r.acordo + ' ' + r.titulo + ' ' + r.nomeFornecedor + ' ' + r.idFornecedor + ' ' +
        r.loja + ' ' + r.formaPagamento).toLowerCase();
      if (texto.indexOf(pesquisa) === -1) return false;
    }
    return true;
  };
}

const CAMPOS_ORDENACAO_ = {
  loja: 'texto', idFornecedor: 'texto', nomeFornecedor: 'texto', titulo: 'texto', dataEmissao: 'data',
  dataVencimento: 'data', formaPagamento: 'texto', acordo: 'texto',
  valorReceber: 'numero', valorPago: 'numero'
};

let COMPARADOR_ = null;
function comparador_() {
  if (!COMPARADOR_) COMPARADOR_ = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' }).compare;
  return COMPARADOR_;
}

// Ordena (se pedido) e devolve só o pedaço da página. Não altera a lista original.
function paginar_(lista, f, offset, limite) {
  f = f || {};
  const campo = CAMPOS_ORDENACAO_[f.ordenarPor] ? f.ordenarPor : '';
  if (!campo) return lista.slice(offset, offset + limite);

  const sentido = f.ordem === 'desc' ? -1 : 1;
  const tipo = CAMPOS_ORDENACAO_[campo];
  const comparar = comparador_();
  const ordenada = lista.slice().sort((a, b) => {
    const va = a[campo], vb = b[campo];
    if (tipo === 'numero') return (va - vb) * sentido;
    if (!va && vb) return 1;   // vazios sempre no fim
    if (va && !vb) return -1;
    if (tipo === 'data') return (va < vb ? -1 : va > vb ? 1 : 0) * sentido;
    return comparar(va, vb) * sentido;
  });
  return ordenada.slice(offset, offset + limite);
}

// Mantida para compatibilidade
function filtrarRegistros_(dados, f, offset, limite) {
  const lista = dados.filter(criarFiltro_(f));
  return { registros: paginar_(lista, f, offset, limite), total: lista.length };
}

/* =====================================================================
   INDICADORES, RESUMO E GRÁFICOS
   Agrupamentos: { chave: { c: contratos, p: saldo pendente, r: recebido } }
   ===================================================================== */

const FAIXAS_PRAZO_ = [
  { chave: 'v90', rotulo: 'Vencido há mais de 90 dias', vencido: true },
  { chave: 'v61', rotulo: 'Vencido de 61 a 90 dias', vencido: true },
  { chave: 'v31', rotulo: 'Vencido de 31 a 60 dias', vencido: true },
  { chave: 'v1',  rotulo: 'Vencido de 1 a 30 dias', vencido: true },
  { chave: 'a0',  rotulo: 'Vence em até 30 dias', vencido: false },
  { chave: 'a31', rotulo: 'Vence de 31 a 60 dias', vencido: false },
  { chave: 'a61', rotulo: 'Vence de 61 a 90 dias', vencido: false },
  { chave: 'a90', rotulo: 'Vence em mais de 90 dias', vencido: false },
  { chave: 'sd',  rotulo: 'Sem data de vencimento', vencido: false }
];

function faixaPrazo_(dias) {
  if (dias === null) return 'sd';
  if (dias < -90) return 'v90';
  if (dias < -60) return 'v61';
  if (dias < -30) return 'v31';
  if (dias < 0) return 'v1';
  if (dias <= 30) return 'a0';
  if (dias <= 60) return 'a31';
  if (dias <= 90) return 'a61';
  return 'a90';
}

function somarGrupo_(mapa, chave, r) {
  const g = mapa[chave] || (mapa[chave] = { c: 0, p: 0, r: 0 });
  g.c++;
  g.p += r.valorReceber;
  g.r += r.valorPago;
}

function calcularIndicadores_(dados, filtros) {
  return calcularIndicadoresLista_(dados.filter(criarFiltro_(filtros || {})));
}

// Recebe a lista JÁ filtrada
function calcularIndicadoresLista_(lista) {
  const ind = {
    totalContratos: 0,
    totalValorContratado: 0,
    totalValorPendente: 0,
    totalValorPago: 0,
    vencimentoProximoCount: 0,
    vencimentoProximoValor: 0,
    vencidosCount: 0,
    vencidosValor: 0,
    situacoes: { 'A RECEBER': 0, 'PAGO': 0, 'SEM MOVIMENTO': 0 },
    porFornecedor: {},   // chave = "ID|Nome"
    porLoja: {},
    porForma: {},
    porAno: {},
    porMes: {},          // "aaaa-mm" do vencimento
    prazos: {},
    faixasPrazo: FAIXAS_PRAZO_,
    hoje: hojeISO_(),
    // compatibilidade com a versão anterior
    fornecedoresPendencias: {},
    formasPagamentoPendencias: {},
    valoresPorAno: {}
  };

  FAIXAS_PRAZO_.forEach(f => { ind.prazos[f.chave] = { c: 0, v: 0 }; });

  const hojeUTC = dataUTC_(hojeISO_());

  lista.forEach(r => {
    const saldo = r.valorReceber;
    const recebido = r.valorPago;

    ind.totalContratos++;
    ind.totalValorPendente += saldo;
    ind.totalValorPago += recebido;
    ind.totalValorContratado += saldo + recebido;
    ind.situacoes[obterSituacao_(r)]++;

    somarGrupo_(ind.porFornecedor, (r.idFornecedor || '') + '|' + (r.nomeFornecedor || 'Sem fornecedor'), r);
    somarGrupo_(ind.porLoja, r.loja || 'Sem loja', r);
    somarGrupo_(ind.porForma, r.formaPagamento || 'Não informada', r);
    if (r.ano) somarGrupo_(ind.porAno, r.ano, r);
    if (r.ano && r.mes) somarGrupo_(ind.porMes, r.ano + '-' + r.mes, r);

    if (r.nomeFornecedor && saldo > 0) {
      ind.fornecedoresPendencias[r.nomeFornecedor] = (ind.fornecedoresPendencias[r.nomeFornecedor] || 0) + saldo;
    }
    if (r.formaPagamento && saldo > 0) {
      ind.formasPagamentoPendencias[r.formaPagamento] = (ind.formasPagamentoPendencias[r.formaPagamento] || 0) + saldo;
    }
    if (r.ano && saldo > 0) {
      ind.valoresPorAno[r.ano] = (ind.valoresPorAno[r.ano] || 0) + saldo;
    }

    if (saldo > 0) {
      let dias = null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.dataVencimento)) {
        dias = Math.round((dataUTC_(r.dataVencimento) - hojeUTC) / 86400000);
      }
      const faixa = ind.prazos[faixaPrazo_(dias)];
      faixa.c++;
      faixa.v += saldo;

      if (dias !== null && dias < 0) {
        ind.vencidosCount++;
        ind.vencidosValor += saldo;
      }
      if (dias !== null && dias >= 0 && dias <= 30) {
        ind.vencimentoProximoCount++;
        ind.vencimentoProximoValor += saldo;
      }
    }
  });

  ind.qtdFornecedores = Object.keys(ind.porFornecedor).length;
  ind.qtdLojas = Object.keys(ind.porLoja).length;
  return ind;
}

function dataUTC_(data) {
  const p = data.split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function obterOpcoesFiltros_(dados) {
  const opcoes = {
    lojas: new Set(), idsFornecedores: new Set(), nomesFornecedores: new Set(),
    formasPagamento: new Set(), anos: new Set(), meses: new Set()
  };
  dados.forEach(r => {
    if (r.loja) opcoes.lojas.add(r.loja);
    if (r.idFornecedor) opcoes.idsFornecedores.add(r.idFornecedor);
    if (r.nomeFornecedor) opcoes.nomesFornecedores.add(r.nomeFornecedor);
    if (r.formaPagamento) opcoes.formasPagamento.add(r.formaPagamento);
    if (r.ano) opcoes.anos.add(r.ano);
    if (r.mes) opcoes.meses.add(r.mes);
  });
  const ordenar = set => Array.from(set).sort((a, b) =>
    comparador_()(String(a), String(b)));
  return {
    lojas: ordenar(opcoes.lojas),
    idsFornecedores: ordenar(opcoes.idsFornecedores),
    nomesFornecedores: ordenar(opcoes.nomesFornecedores),
    formasPagamento: ordenar(opcoes.formasPagamento),
    anos: ordenar(opcoes.anos),
    meses: ordenar(opcoes.meses)
  };
}

/* =====================================================================
   EXPORTAÇÕES (PDF do fornecedor e Excel)
   ===================================================================== */

function obterPastaExportacoes_() {
  const pastas = DriveApp.getFoldersByName(CONFIG.PASTA_EXPORTACOES);
  return pastas.hasNext() ? pastas.next() : DriveApp.createFolder(CONFIG.PASTA_EXPORTACOES);
}

function htmlSeguro_(valor) {
  return String(valor === null || valor === undefined ? '' : valor)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function moedaRelatorio_(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function dataRelatorio_(data) {
  if (!data) return '';
  const p = String(data).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : data;
}

function gerarPdfFornecedor(token, filtros) {
  exigirSessao_(token);
  const dados = obterDataset_();
  const resultado = filtrarRegistros_(dados, filtros || {}, 0, dados.length || 1);

  if (!resultado.registros.length) throw new Error('Não existem acordos para gerar o PDF.');

  const fornecedores = {};
  resultado.registros.forEach(r => { fornecedores[r.idFornecedor || r.nomeFornecedor] = r.nomeFornecedor; });
  if (Object.keys(fornecedores).length !== 1) {
    throw new Error('Para gerar o PDF para envio, selecione apenas um fornecedor nos filtros.');
  }

  const primeiro = resultado.registros[0];
  const ind = calcularIndicadores_(dados, filtros || {});

  const linhas = resultado.registros.map(r => `
    <tr>
      <td>${htmlSeguro_(r.titulo)}</td>
      <td>${htmlSeguro_(r.acordo)}</td>
      <td>${htmlSeguro_(dataRelatorio_(r.dataEmissao))}</td>
      <td>${htmlSeguro_(dataRelatorio_(r.dataVencimento))}</td>
      <td>${htmlSeguro_(r.formaPagamento)}</td>
      <td class="num">${htmlSeguro_(moedaRelatorio_(r.valorReceber))}</td>
      <td class="num">${htmlSeguro_(moedaRelatorio_(r.valorPago))}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html>
  <html><head><meta charset="UTF-8">
  <style>
    body { font-family: Arial, sans-serif; color: #1C2733; font-size: 10px; }
    .faixa { height: 6px; background: #0B2545; margin-bottom: 14px; }
    .empresa { text-align: center; font-family: Georgia, serif; color: #0B2545; font-weight: bold; font-size: 20px; margin-bottom: 2px; }
    h1 { text-align: center; font-size: 13px; letter-spacing: 2px; color: #5B6B82; margin: 0; }
    .dados { border: 1px solid #E3E6EB; border-left: 4px solid #B8934A; padding: 10px 12px; margin: 16px 0; line-height: 1.8; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #0B2545; color: #fff; text-align: left; font-size: 9px; text-transform: uppercase; }
    th, td { padding: 6px 5px; border: 1px solid #E3E6EB; }
    tr:nth-child(even) td { background: #F5F6F8; }
    .num { text-align: right; white-space: nowrap; }
    .totais { margin-top: 18px; margin-left: auto; width: 55%; }
    .totais div { display: flex; justify-content: space-between; padding: 6px; border-bottom: 1px solid #E3E6EB; }
    .saldo { font-size: 13px; font-weight: bold; color: #8E6E2F; }
    .rodape { margin-top: 26px; font-size: 9px; color: #5B6B82; text-align: center; }
  </style></head>
  <body>
    <div class="faixa"></div>
    <div class="empresa">Grupo Meu Prata</div>
    <h1>RELATÓRIO DE ACORDOS COMERCIAIS</h1>
    <div class="dados">
      <b>Fornecedor:</b> ${htmlSeguro_(primeiro.nomeFornecedor)}<br>
      <b>Código do fornecedor:</b> ${htmlSeguro_(primeiro.idFornecedor)}<br>
      <b>Data de emissão do relatório:</b> ${dataRelatorio_(hojeISO_())}<br>
      <b>Quantidade de acordos:</b> ${resultado.total}
    </div>
    <table>
      <thead><tr>
        <th>Título</th><th>Acordo / Descrição</th><th>Emissão</th><th>Vencimento</th>
        <th>Forma de pagamento</th><th>Saldo a receber</th><th>Valor recebido</th>
      </tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    <div class="totais">
      <div><span>Total contratado</span><b>${moedaRelatorio_(ind.totalValorContratado)}</b></div>
      <div><span>Total recebido</span><b>${moedaRelatorio_(ind.totalValorPago)}</b></div>
      <div class="saldo"><span>Saldo pendente</span><b>${moedaRelatorio_(ind.totalValorPendente)}</b></div>
    </div>
    <div class="rodape">Grupo Meu Prata · Relatório de conferência de acordos comerciais</div>
  </body></html>`;

  const blob = HtmlService.createHtmlOutput(html).getBlob().getAs(MimeType.PDF)
    .setName('Acordos_' + (primeiro.idFornecedor || 'fornecedor') + '.pdf');
  const arquivo = obterPastaExportacoes_().createFile(blob);
  return { sucesso: true, url: arquivo.getUrl(), nome: arquivo.getName() };
}

function exportarExcel(token, filtros) {
  exigirSessao_(token);
  const dados = obterDataset_();
  const resultado = filtrarRegistros_(dados, filtros || {}, 0, dados.length || 1);
  if (!resultado.registros.length) throw new Error('Não existem registros para exportar.');

  const carimbo = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  const planilha = SpreadsheetApp.create('Exportacao_Acordos_' + carimbo);
  const aba = planilha.getSheets()[0];
  aba.setName('Acordos');

  const cabecalho = [
    'Loja', 'ID Fornecedor', 'Nome Fornecedor', 'Título', 'Data Emissão', 'Data Vencimento',
    'Forma Pagamento', 'Acordo / Descrição', 'Saldo Pendente a Receber', 'Valor Recebido',
    'Total Contratado', 'Situação'
  ];

  const linhas = resultado.registros.map(r => [
    textoSeguro_(r.loja), textoSeguro_(r.idFornecedor), textoSeguro_(r.nomeFornecedor), textoSeguro_(r.titulo),
    r.dataEmissao ? dataRelatorio_(r.dataEmissao) : '',
    r.dataVencimento ? dataRelatorio_(r.dataVencimento) : '',
    textoSeguro_(r.formaPagamento), textoSeguro_(r.acordo),
    r.valorReceber, r.valorPago, r.valorReceber + r.valorPago,
    estaVencido_(r) ? 'VENCIDO' : obterSituacao_(r)
  ]);

  aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]);
  aba.getRange(2, 1, linhas.length, cabecalho.length).setValues(linhas);
  aba.getRange(2, 4, linhas.length, 1).setNumberFormat('@');
  aba.getRange(2, 9, linhas.length, 3).setNumberFormat('"R$" #,##0.00');
  aba.setFrozenRows(1);
  aba.getRange(1, 1, 1, cabecalho.length).setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
  aba.autoResizeColumns(1, cabecalho.length);
  SpreadsheetApp.flush();

  const arquivoTemp = DriveApp.getFileById(planilha.getId());
  try {
    const resposta = UrlFetchApp.fetch(
      'https://docs.google.com/spreadsheets/d/' + planilha.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
    );
    if (resposta.getResponseCode() !== 200) throw new Error('Não foi possível gerar o arquivo Excel.');

    const nome = 'Acordos_Comerciais_' + carimbo + '.xlsx';
    const arquivoFinal = obterPastaExportacoes_().createFile(resposta.getBlob().setName(nome));
    return { sucesso: true, url: arquivoFinal.getUrl(), nome: nome };
  } finally {
    arquivoTemp.setTrashed(true);
  }
}

/* =====================================================================
   ABA DOCUMENTOS — pastas do Drive (CONFIG.PASTA_DOCUMENTOS)

   QUEM ACESSA: aba "ACESSO DOCUMENTOS ACORDOS" na planilha do LOGIN
     A = USUÁRIO (igual ao da aba LOGIN, ou "TODOS")
     B = PERMISSÃO: VER (só consulta), GERENCIAR (envia, cria pasta, renomeia,
         envia nova versão e exclui) ou ADMIN (também decide quem acessa).
         Vazio = sem acesso: a pessoa não vê a aba Documentos.
   Os usuários da aba LOGIN são importados sozinhos para essa lista.
   Quem tem nível 1 no LOGIN é ADMIN automaticamente.
   ADMIN muda os acessos pelo próprio portal (Documentos › 👥 Acessos).
   Mudanças feitas direto na planilha valem em até 2 minutos.

   - Os documentos são abertos PELO SCRIPT: a pessoa não precisa ter acesso
     à pasta no Drive (o controle é só pelo portal).
   - Pastas ficam guardadas 1 minuto; o portal confere de novo sozinho.
   - O documento é sempre buscado na hora (mostra a versão mais recente).
   - Cada ação de gestão fica registrada na aba "LOG DOCUMENTOS ACORDOS".
   - "Excluir" manda para a lixeira do Drive (dá para recuperar por 30 dias).
   ===================================================================== */

const ABA_ACESSO_DOCS = 'ACESSO DOCUMENTOS ACORDOS';
const ABA_LOG_DOCS = 'LOG DOCUMENTOS ACORDOS';
const LIMITE_DOC_MB = 15;      // maior arquivo que o portal abre/recebe
const CACHE_PASTA_SEG = 60;    // quanto tempo uma pasta fica guardada
const MIME_PASTA_ = 'application/vnd.google-apps.folder';
const MIME_GOOGLE_ = 'application/vnd.google-apps.';
const CAMPOS_DRIVE_ = 'id,name,mimeType,size,modifiedTime,webViewLink,parents,shortcutDetails(targetId,targetMimeType)';

/* ---------- permissões ----------
   VER       = só consulta e baixa
   GERENCIAR = também envia, cria pasta, renomeia, nova versão e exclui
   ADMIN     = GERENCIAR + decide quem acessa (tela "👥 Acessos" no portal)
   Quem tem nível <= CONFIG_NIVEL_ADMIN_DOCS na aba LOGIN é ADMIN automaticamente. */
const NIVEL_ADMIN_DOCS = 1;
const PERMISSOES_DOCS_ = ['VER', 'GERENCIAR', 'ADMIN'];
const PESO_DOCS_ = { '': 0, VER: 1, GERENCIAR: 2, ADMIN: 3 };

function abaAcessoDocs_() {
  const ss = planilhaLogin_();
  let aba = ss.getSheetByName(ABA_ACESSO_DOCS);
  if (!aba) {
    aba = ss.insertSheet(ABA_ACESSO_DOCS);
    aba.getRange(1, 1, 1, 3).setValues([['USUÁRIO', 'PERMISSÃO', 'OBSERVAÇÃO']]).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

function validarColunaPermissao_(aba) {
  aba.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(PERMISSOES_DOCS_, true).setAllowInvalid(false).build());
  aba.getRange('A1').setNote('Usuário igual ao da aba LOGIN ("TODOS" vale para todo mundo).\n' +
    'Vazio = sem acesso · VER = só consulta · GERENCIAR = envia, renomeia e exclui · ADMIN = também decide quem acessa.\n' +
    'Pode mudar aqui ou no portal: aba Documentos › 👥 Acessos.');
}

function mapaPermissoesDocs_() {
  const cache = CacheService.getScriptCache();
  const salvo = cache.get('DOCS_PERMISSOES');
  if (salvo) return JSON.parse(salvo);
  const mapa = {};
  const aba = abaAcessoDocs_();
  if (aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues().forEach(l => {
      const usuario = String(l[0] || '').trim();
      const p = statusPedido_(l[1]);
      if (!usuario || !PESO_DOCS_[p]) return;
      const k = normalizarUsuario(usuario);
      if ((PESO_DOCS_[mapa[k]] || 0) < PESO_DOCS_[p]) mapa[k] = p;
    });
  }
  try { cache.put('DOCS_PERMISSOES', JSON.stringify(mapa), 120); } catch (e) {}
  return mapa;
}

// '' (sem acesso) · 'VER' · 'GERENCIAR' · 'ADMIN'
function permissaoDocumentos_(usuario) {
  try {
    const k = normalizarUsuario(usuario);
    const nivel = niveisLogin_()[k];
    if (nivel === undefined) return ''; // fora da aba LOGIN (externo): nunca Documentos, nem pelo "TODOS"
    if (nivel <= NIVEL_ADMIN_DOCS) return 'ADMIN';
    const m = mapaPermissoesDocs_();
    const p = m[k] || '', todos = m['todos'] || '';
    return PESO_DOCS_[p] >= PESO_DOCS_[todos] ? p : todos;
  } catch (e) {
    return '';
  }
}

function exigirDocs_(token, nivel) {
  const usuario = exigirSessao_(token);
  const p = permissaoDocumentos_(usuario);
  if (!p) throw new Error('Você não tem acesso aos documentos.');
  if ((PESO_DOCS_[p] || 0) < (PESO_DOCS_[nivel] || 1)) {
    throw new Error(nivel === 'ADMIN' ? 'Só administradores podem mudar os acessos.' : 'Você não tem permissão para gerenciar os documentos.');
  }
  return usuario;
}

/* ---------- importação dos logins + gestão de acesso ---------- */

// Coloca na lista de acesso todo usuário da aba LOGIN que ainda não está nela (sem permissão = sem acesso)
function sincronizarAcessoDocs_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const login = abaLogin_();
    const aba = abaAcessoDocs_();
    validarColunaPermissao_(aba);
    const existentes = {};
    if (aba.getLastRow() > 1) {
      aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues()
        .forEach(l => { if (l[0]) existentes[normalizarUsuario(l[0])] = true; });
    }
    const novos = [];
    if (!existentes['todos']) { novos.push(['TODOS', '', 'Vale para todos os usuários']); existentes['todos'] = true; }
    if (login) {
      login.getDataRange().getValues().slice(1).forEach(l => {
        const u = String(l[COL_LOGIN_USUARIO] || '').trim();
        if (!u || existentes[normalizarUsuario(u)]) return;
        existentes[normalizarUsuario(u)] = true;
        novos.push([textoSeguro_(u), '', 'Importado do LOGIN']);
      });
    }
    if (novos.length) aba.getRange(aba.getLastRow() + 1, 1, novos.length, 3).setValues(novos);
    return novos.length;
  } finally {
    lock.releaseLock();
  }
}

function listarAcessosDocs(token) {
  exigirDocs_(token, 'ADMIN');
  const importados = sincronizarAcessoDocs_();
  CacheService.getScriptCache().remove('DOCS_PERMISSOES');
  const aba = abaAcessoDocs_();
  const niveis = niveisLogin_();
  const linhas = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues() : [];
  const vistos = {};
  const usuarios = [];
  let todos = '';
  linhas.forEach(l => {
    const u = String(l[0] || '').trim();
    if (!u) return;
    const k = normalizarUsuario(u);
    const p = PESO_DOCS_[statusPedido_(l[1])] ? statusPedido_(l[1]) : '';
    if (k === 'todos') { todos = p; return; }
    if (vistos[k]) return;
    vistos[k] = true;
    const nivel = niveis[k];
    usuarios.push({ usuario: u, permissao: p, nivel: nivel === undefined ? null : nivel,
      adminPorNivel: nivel !== undefined && nivel <= NIVEL_ADMIN_DOCS, noLogin: nivel !== undefined });
  });
  // usuários externos (aba USUARIOS EXTERNOS): aparecem com a etiqueta "externo", sem Documentos
  Object.keys(externosResumo_()).forEach(k => {
    if (niveis[k] !== undefined) return; // mesmo login na LOGIN: vale o da LOGIN
    const e = externosResumo_()[k];
    usuarios.push({ usuario: e.usuario, nome: e.nome, permissao: '', nivel: null, adminPorNivel: false, noLogin: false,
      externo: true, entra: e.entra,
      motivo: e.entra ? 'Entra só para consulta' : (!e.ativo ? 'Desativado no Portal de Links' : 'Este projeto não está liberado para ele') });
  });
  const comparar = comparador_();
  usuarios.sort((a, b) => comparar(a.usuario, b.usuario));
  return { todos: todos, usuarios: usuarios, importados: importados, nivelAdmin: NIVEL_ADMIN_DOCS };
}

function salvarAcessoDocs(token, usuario, permissao) {
  const admin = exigirDocs_(token, 'ADMIN');
  usuario = String(usuario || '').trim();
  permissao = statusPedido_(permissao);
  if (!usuario) throw new Error('Usuário inválido.');
  if (permissao && PERMISSOES_DOCS_.indexOf(permissao) === -1) throw new Error('Permissão inválida.');
  if (ehExterno_(usuario)) throw new Error('Usuário externo só consulta este projeto: não recebe acesso a Documentos.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaAcessoDocs_();
    const alvo = normalizarUsuario(usuario);
    const linhas = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues() : [];
    let linha = -1;
    for (let i = 0; i < linhas.length; i++) {
      if (linhas[i][0] && normalizarUsuario(linhas[i][0]) === alvo) { linha = i + 2; break; }
    }
    if (linha === -1) aba.appendRow([textoSeguro_(usuario), permissao, 'Incluído pelo portal']);
    else aba.getRange(linha, 2).setValue(permissao);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('DOCS_PERMISSOES');
  registrarLogDocs_(admin, 'Mudou acesso para ' + (permissao || 'SEM ACESSO'), usuario, 'Acessos');
  return { sucesso: true, permissao: permissao };
}

function registrarLogDocs_(usuario, acao, nome, onde) {
  try {
    const ss = planilhaLogin_();
    let aba = ss.getSheetByName(ABA_LOG_DOCS);
    if (!aba) {
      aba = ss.insertSheet(ABA_LOG_DOCS);
      aba.appendRow(['DATA', 'USUÁRIO', 'AÇÃO', 'DOCUMENTO / PASTA', 'ONDE']);
      aba.getRange('A1:E1').setFontWeight('bold');
      aba.setFrozenRows(1);
    }
    aba.appendRow([agoraTexto_(), textoSeguro_(usuario), acao, textoSeguro_(nome), textoSeguro_(onde || '')]);
  } catch (e) {}
}

/* ---------- API do Drive ---------- */

function driveReq_(metodo, caminho, params, corpo, opcoes) {
  opcoes = opcoes || {};
  params = params || {};
  const qs = Object.keys(params)
    .filter(k => params[k] !== '' && params[k] !== undefined && params[k] !== null)
    .map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const base = opcoes.upload ? 'https://www.googleapis.com/upload/drive/v3/' : 'https://www.googleapis.com/drive/v3/';
  const req = {
    method: metodo,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  };
  if (opcoes.bytes) { req.payload = opcoes.bytes; req.contentType = opcoes.contentType || 'application/octet-stream'; }
  else if (corpo) { req.payload = JSON.stringify(corpo); req.contentType = 'application/json'; }
  const r = UrlFetchApp.fetch(base + caminho + (qs ? '?' + qs : ''), req);
  const codigo = r.getResponseCode();
  if (codigo === 404) throw new Error('Pasta ou arquivo não encontrado no Drive.');
  if (codigo === 403) throw new Error('O Drive não permitiu esta ação. A conta que publica o portal precisa ser editora (ou dona) da pasta de documentos.');
  if (codigo >= 300) throw new Error('O Drive não respondeu (' + codigo + '). Tente de novo em instantes.');
  if (opcoes.binario) return r.getContent();
  const texto = r.getContentText();
  return texto ? JSON.parse(texto) : {};
}

function driveApi_(caminho, params) { return driveReq_('get', caminho, params); }

// Nome e pasta-mãe de um item (guardado 6 h)
function infoDrive_(id) {
  const cache = CacheService.getScriptCache();
  const chave = 'DOCS_INFO_' + id;
  const salvo = cache.get(chave);
  if (salvo) return JSON.parse(salvo);
  const f = driveApi_('files/' + id, { fields: 'id,name,parents,mimeType', supportsAllDrives: true });
  const info = { id: f.id, nome: String(f.name || '').trim(), pai: f.parents && f.parents[0] ? f.parents[0] : '', mime: f.mimeType };
  try { cache.put(chave, JSON.stringify(info), 21600); } catch (e) {}
  return info;
}

// Caminho da pasta principal até a pasta pedida: [{id, nome}, ...] — ou null se estiver fora
function caminhoDocumentos_(id) {
  const raiz = CONFIG.PASTA_DOCUMENTOS;
  const caminho = [];
  let atual = id;
  for (let i = 0; i < 25 && atual; i++) {
    const info = infoDrive_(atual);
    caminho.unshift({ id: info.id, nome: atual === raiz ? 'Documentos' : info.nome });
    if (atual === raiz) return caminho;
    atual = info.pai;
  }
  return null;
}

function idSeguro_(id) { return String(id || '').replace(/[^-\w]/g, ''); }

// Confere que o item está dentro da pasta de documentos; devolve { info, caminho da pasta-mãe }
function itemDentro_(id) {
  id = idSeguro_(id);
  if (!id) throw new Error('Item inválido.');
  const info = infoDrive_(id);
  const caminho = info.pai ? caminhoDocumentos_(info.pai) : null;
  if (!caminho) throw new Error('Este item não faz parte dos documentos do portal.');
  return { info: info, caminho: caminho };
}

function pastaDentro_(id) {
  id = idSeguro_(id) || CONFIG.PASTA_DOCUMENTOS;
  const caminho = caminhoDocumentos_(id);
  if (!caminho) throw new Error('Esta pasta não faz parte dos documentos do portal.');
  return { id: id, caminho: caminho };
}

function limparCachePasta_(id) {
  const cache = CacheService.getScriptCache();
  cache.remove('DOCS_LISTA_' + id);
}

function textoCaminho_(caminho) { return caminho.map(c => c.nome).join(' › '); }

function nomeLimpo_(nome) {
  const n = String(nome || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) throw new Error('Informe um nome.');
  if (n.length > 200) throw new Error('Nome muito longo.');
  return n;
}

function itemDocumento_(f) {
  let id = f.id, mime = f.mimeType;
  if (mime === 'application/vnd.google-apps.shortcut' && f.shortcutDetails) {
    id = f.shortcutDetails.targetId;
    mime = f.shortcutDetails.targetMimeType;
  }
  return {
    id: id,
    nome: String(f.name || '').trim(),
    mime: mime,
    tamanho: Number(f.size || 0),
    modificado: String(f.modifiedTime || ''),
    link: f.webViewLink || ('https://drive.google.com/file/d/' + id + '/view')
  };
}

/* ---------- consulta (VER) ---------- */

function listarDocumentos(token, pastaId, atualizar) {
  exigirDocs_(token, 'VER');
  const id = idSeguro_(pastaId) || CONFIG.PASTA_DOCUMENTOS;
  const cache = CacheService.getScriptCache();
  const chave = 'DOCS_LISTA_' + id;
  if (!atualizar) {
    const salvo = cache.get(chave);
    if (salvo) return JSON.parse(salvo);
  }

  const caminho = pastaDentro_(id).caminho;
  let itens = [], pagina = '';
  do {
    const r = driveApi_('files', {
      q: "'" + id + "' in parents and trashed = false",
      fields: 'nextPageToken,files(' + CAMPOS_DRIVE_ + ')',
      pageSize: 1000, orderBy: 'folder,name',
      supportsAllDrives: true, includeItemsFromAllDrives: true, pageToken: pagina
    });
    itens = itens.concat(r.files || []);
    pagina = r.nextPageToken || '';
  } while (pagina);

  const comparar = comparador_();
  const todos = itens.map(itemDocumento_);
  const resultado = {
    pasta: caminho[caminho.length - 1],
    caminho: caminho,
    link: 'https://drive.google.com/drive/folders/' + id,
    pastas: todos.filter(i => i.mime === MIME_PASTA_).sort((a, b) => comparar(a.nome, b.nome)),
    arquivos: todos.filter(i => i.mime !== MIME_PASTA_).sort((a, b) => comparar(a.nome, b.nome)),
    consultado: Date.now()
  };
  try { cache.put(chave, JSON.stringify(resultado), CACHE_PASTA_SEG); } catch (e) {}
  return resultado;
}

function buscarDocumentos(token, termo) {
  exigirDocs_(token, 'VER');
  const t = String(termo || '').trim();
  if (t.length < 2) return { termo: t, itens: [] };
  const seguro = t.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const r = driveApi_('files', {
    q: "name contains '" + seguro + "' and trashed = false",
    fields: 'files(' + CAMPOS_DRIVE_ + ')',
    pageSize: 300, supportsAllDrives: true, includeItemsFromAllDrives: true
  });

  const caminhos = {};
  const itens = [];
  (r.files || []).forEach(f => {
    if (itens.length >= 80) return;
    const pai = f.parents && f.parents[0];
    if (!pai) return;
    if (!(pai in caminhos)) {
      try { caminhos[pai] = caminhoDocumentos_(pai); } catch (e) { caminhos[pai] = null; }
    }
    if (!caminhos[pai]) return;
    const item = itemDocumento_(f);
    item.pastaId = pai;
    item.onde = textoCaminho_(caminhos[pai]);
    itens.push(item);
  });
  const comparar = comparador_();
  itens.sort((a, b) => comparar(a.nome, b.nome));
  return { termo: t, itens: itens };
}

/**
 * Conteúdo do documento, lido pelo script (a pessoa não precisa de acesso no Drive).
 * tipo: 'pdf' · 'imagem' · 'texto' · 'arquivo' (só baixar). Documentos/Planilhas/Apresentações
 * Google e arquivos do Office são convertidos para PDF.
 */
function abrirConteudoDocumento(token, id) {
  exigirDocs_(token, 'VER');
  id = idSeguro_(id);
  itemDentro_(id);
  const f = driveApi_('files/' + id, { fields: 'id,name,mimeType,size,modifiedTime,webViewLink', supportsAllDrives: true });
  const mime = f.mimeType || '';
  const nome = String(f.name || '').trim();
  const tamanho = Number(f.size || 0);
  if (mime === MIME_PASTA_) throw new Error('Isto é uma pasta.');
  if (tamanho > LIMITE_DOC_MB * 1048576) {
    throw new Error('Arquivo grande demais para abrir no portal (' + Math.round(tamanho / 1048576) + ' MB; limite ' + LIMITE_DOC_MB + ' MB).');
  }

  let bytes, tipo, mimeFinal = mime, nomeFinal = nome;
  const exportarPdf = (fid) => driveReq_('get', 'files/' + fid + '/export', { mimeType: 'application/pdf' }, null, { binario: true });

  if (mime.indexOf(MIME_GOOGLE_) === 0) {
    bytes = exportarPdf(id); tipo = 'pdf'; mimeFinal = 'application/pdf'; nomeFinal = nome + '.pdf';
  } else if (mime === 'application/pdf') {
    bytes = driveReq_('get', 'files/' + id, { alt: 'media', supportsAllDrives: true }, null, { binario: true }); tipo = 'pdf';
  } else if (/^image\/(png|jpe?g|gif|webp|bmp|svg\+xml)$/.test(mime)) {
    bytes = driveReq_('get', 'files/' + id, { alt: 'media', supportsAllDrives: true }, null, { binario: true }); tipo = 'imagem';
  } else if (/^text\/|csv|json|xml/.test(mime)) {
    bytes = driveReq_('get', 'files/' + id, { alt: 'media', supportsAllDrives: true }, null, { binario: true }); tipo = 'texto';
  } else {
    const destino = /word|rtf|opendocument\.text/.test(mime) ? 'document'
      : /excel|sheet|opendocument\.spreadsheet/.test(mime) ? 'spreadsheet'
      : /powerpoint|presentation/.test(mime) ? 'presentation' : '';
    if (destino) {
      // Office: cria uma cópia temporária convertida, exporta em PDF e apaga a cópia
      const copia = driveReq_('post', 'files/' + id + '/copy', { supportsAllDrives: true, fields: 'id' },
        { name: 'temp_portal_' + nome, mimeType: MIME_GOOGLE_ + destino, parents: ['root'] });
      try {
        bytes = exportarPdf(copia.id); tipo = 'pdf'; mimeFinal = 'application/pdf';
      } finally {
        try { driveReq_('delete', 'files/' + copia.id, { supportsAllDrives: true }); } catch (e) {}
      }
    } else {
      bytes = driveReq_('get', 'files/' + id, { alt: 'media', supportsAllDrives: true }, null, { binario: true }); tipo = 'arquivo';
    }
  }

  return {
    id: id, nome: nome, nomeArquivo: nomeFinal, tipo: tipo, mime: mimeFinal, mimeOriginal: mime,
    modificado: String(f.modifiedTime || ''), link: f.webViewLink || '',
    base64: Utilities.base64Encode(bytes)
  };
}

// Original do arquivo para baixar (Google: em PDF)
function baixarDocumento(token, id) {
  exigirDocs_(token, 'VER');
  id = idSeguro_(id);
  itemDentro_(id);
  const f = driveApi_('files/' + id, { fields: 'id,name,mimeType,size', supportsAllDrives: true });
  if (Number(f.size || 0) > LIMITE_DOC_MB * 1048576) throw new Error('Arquivo grande demais para baixar pelo portal.');
  const google = (f.mimeType || '').indexOf(MIME_GOOGLE_) === 0;
  const bytes = google
    ? driveReq_('get', 'files/' + id + '/export', { mimeType: 'application/pdf' }, null, { binario: true })
    : driveReq_('get', 'files/' + id, { alt: 'media', supportsAllDrives: true }, null, { binario: true });
  return { nome: String(f.name || 'arquivo') + (google ? '.pdf' : ''), mime: google ? 'application/pdf' : f.mimeType, base64: Utilities.base64Encode(bytes) };
}

/* ---------- gestão (GERENCIAR) ---------- */

function criarPastaDocumentos(token, paiId, nome) {
  const usuario = exigirDocs_(token, 'GERENCIAR');
  const pai = pastaDentro_(paiId);
  nome = nomeLimpo_(nome);
  const f = driveReq_('post', 'files', { supportsAllDrives: true, fields: 'id,name' },
    { name: nome, mimeType: MIME_PASTA_, parents: [pai.id] });
  limparCachePasta_(pai.id);
  registrarLogDocs_(usuario, 'Criou pasta', nome, textoCaminho_(pai.caminho));
  return { sucesso: true, id: f.id };
}

function enviarDocumento(token, pastaId, nome, mime, base64) {
  const usuario = exigirDocs_(token, 'GERENCIAR');
  const pasta = pastaDentro_(pastaId);
  nome = nomeLimpo_(nome);
  const bytes = Utilities.base64Decode(String(base64 || ''));
  if (!bytes.length) throw new Error('Arquivo vazio.');
  if (bytes.length > LIMITE_DOC_MB * 1048576) throw new Error('Arquivo maior que ' + LIMITE_DOC_MB + ' MB.');
  const arquivo = DriveApp.getFolderById(pasta.id)
    .createFile(Utilities.newBlob(bytes, mime || 'application/octet-stream', nome));
  limparCachePasta_(pasta.id);
  registrarLogDocs_(usuario, 'Enviou arquivo', nome, textoCaminho_(pasta.caminho));
  return { sucesso: true, id: arquivo.getId() };
}

// Troca o conteúdo mantendo o mesmo arquivo (mesmo link, histórico de versões no Drive)
function substituirDocumento(token, id, mime, base64) {
  const usuario = exigirDocs_(token, 'GERENCIAR');
  const alvo = itemDentro_(id);
  if ((alvo.info.mime || '').indexOf(MIME_GOOGLE_) === 0) {
    throw new Error('Documentos do Google (Docs/Planilhas) não recebem nova versão por envio; edite-os no Drive.');
  }
  const bytes = Utilities.base64Decode(String(base64 || ''));
  if (!bytes.length) throw new Error('Arquivo vazio.');
  if (bytes.length > LIMITE_DOC_MB * 1048576) throw new Error('Arquivo maior que ' + LIMITE_DOC_MB + ' MB.');
  driveReq_('patch', 'files/' + alvo.info.id, { uploadType: 'media', supportsAllDrives: true }, null,
    { upload: true, bytes: bytes, contentType: mime || alvo.info.mime || 'application/octet-stream' });
  limparCachePasta_(alvo.info.pai);
  registrarLogDocs_(usuario, 'Enviou nova versão', alvo.info.nome, textoCaminho_(alvo.caminho));
  return { sucesso: true };
}

function renomearDocumento(token, id, nome) {
  const usuario = exigirDocs_(token, 'GERENCIAR');
  const alvo = itemDentro_(id);
  nome = nomeLimpo_(nome);
  driveReq_('patch', 'files/' + alvo.info.id, { supportsAllDrives: true, fields: 'id' }, { name: nome });
  CacheService.getScriptCache().remove('DOCS_INFO_' + alvo.info.id);
  limparCachePasta_(alvo.info.pai);
  if (alvo.info.mime === MIME_PASTA_) limparCachePasta_(alvo.info.id);
  registrarLogDocs_(usuario, 'Renomeou "' + alvo.info.nome + '" para', nome, textoCaminho_(alvo.caminho));
  return { sucesso: true };
}

// Vai para a lixeira do Drive (recuperável por 30 dias)
function excluirDocumento(token, id) {
  const usuario = exigirDocs_(token, 'GERENCIAR');
  const alvo = itemDentro_(id);
  if (alvo.info.id === CONFIG.PASTA_DOCUMENTOS) throw new Error('A pasta principal não pode ser excluída.');
  driveReq_('patch', 'files/' + alvo.info.id, { supportsAllDrives: true, fields: 'id' }, { trashed: true });
  limparCachePasta_(alvo.info.pai);
  registrarLogDocs_(usuario, alvo.info.mime === MIME_PASTA_ ? 'Excluiu pasta' : 'Excluiu arquivo', alvo.info.nome, textoCaminho_(alvo.caminho));
  return { sucesso: true };
}

// Rode no editor para conferir se o portal enxerga a pasta e criar a aba de acesso.
function conferirDocumentos() {
  const importados = sincronizarAcessoDocs_();
  Logger.log('✅ Aba "' + ABA_ACESSO_DOCS + '" pronta na planilha do LOGIN (' + importados + ' usuário(s) importado(s) do LOGIN).');
  Logger.log('   Escolha VER, GERENCIAR ou ADMIN na coluna B — ou pelo portal: Documentos › 👥 Acessos.');
  const nome = infoDrive_(CONFIG.PASTA_DOCUMENTOS).nome;
  const r = driveApi_('files', {
    q: "'" + CONFIG.PASTA_DOCUMENTOS + "' in parents and trashed = false",
    fields: 'files(id,name,mimeType)', pageSize: 100, supportsAllDrives: true, includeItemsFromAllDrives: true
  });
  Logger.log('✅ Pasta "' + nome + '": ' + (r.files || []).length + ' itens no 1º nível');
  (r.files || []).forEach(f => Logger.log((f.mimeType === MIME_PASTA_ ? '📁 ' : '📄 ') + f.name));
}
