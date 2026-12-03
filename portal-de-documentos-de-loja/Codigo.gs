// =====================================================================
// PORTAL GRUPO MEU PRATA — GESTÃO DE ALVARÁS E LICENÇAS (LEGALIZAÇÃO)
// O site lê e altera a aba LEGALIZAÇÃO da planilha. Colunas com fórmula (alerta, término,
// status, análise...) nunca são sobrescritas: o site só mostra o resultado calculado.
// Toda alteração feita pelo site fica anotada na aba "HISTORICO DE ALTERACOES".
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================

// ---------------- CONFIGURAÇÃO ----------------
var ID_PLANILHA = 'COLE_AQUI_O_ID_DA_PLANILHA_DE_ALVARAS'; // planilha de alvarás e licenças
var ABA_BASE = 'LEGALIZAÇÃO';                                      // aba com as licenças

// LOGIN: lido direto da planilha central do Portal ("01. BASE LINKS - MEU PRATA").
// Este projeto SÓ LÊ as abas LOGIN e USUARIOS EXTERNOS de lá — nunca grava nelas.
var ID_PLANILHA_LOGIN = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL_DE_LOGIN';
var ABA_LOGIN = 'LOGIN';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';

// ID da implantação deste projeto (o trecho do link entre /s/ e /exec, igual ao cadastrado no Portal de Links).
// O usuário externo só entra se a coluna G (PROJETOS LIBERADOS) da aba USUARIOS EXTERNOS tiver este ID.
var ID_IMPLANTACAO = 'COLE_AQUI_O_ID_DA_IMPLANTACAO_DESTE_PROJETO';

// Memória rápida da tabela de login (para não abrir a planilha central a cada clique).
// Desativar um usuário ou tirar o projeto de um externo passa a valer em no máximo este tempo.
var CACHE_LOGIN_SEGUNDOS = 300; // 5 minutos

// Quem pode ALTERAR: usuários com nível (coluna E da aba LOGIN) menor ou igual a este número.
// 1 = só o nível 1 altera; os demais só consultam. (999 = todo mundo que tem login altera.)
var NIVEL_MAXIMO_PARA_EDITAR = 1;

// Entrar digitando a senha criptografada (o hash que aparece na coluna B da aba LOGIN), além da senha normal.
// Serve para TESTAR o acesso de outro usuário (ex.: uma loja) sem saber a senha dele.
// ATENÇÃO: com true, quem consegue ver a aba LOGIN consegue entrar como qualquer usuário.
// Terminou o teste? Troque para false e publique uma nova versão.
var PERMITIR_ENTRAR_COM_HASH = false;

var ABA_HISTORICO_ALTERACOES ='HISTORICO DE ALTERACOES';
var SSO_VALIDADE_HORAS = 8; // tempo que o "passe" entre portais continua válido

// ---------------- WEB APP ----------------
function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio do Portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) {
    sessao = entrarPorToken_(token);
    // não deu para entrar direto: o motivo aparece na tela de login
    if (!sessao) sessao = { sucesso: false, mensagem: 'Entrada automática pelo Portal não funcionou: ' + motivoFalhaSSO_(token) };
  }

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  // MODO PAINEL (?painel=1): aberto numa caixa da tela inicial do Portal → só o resumo dos alvarás
  var p = (e && e.parameter) ? e.parameter : {};
  var painel = /^(1|true)$/i.test(p.painel || '') || /^painel$/i.test(p.modo || '');
  var urlSite = '';
  try { urlSite = ScriptApp.getService().getUrl(); } catch (erro) {}
  template.paginaJson = JSON.stringify({ painel: painel, url: urlSite }).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Alvarás e Licenças - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // permite abrir dentro do Portal (em aba)
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon) — PADRÃO DE TODOS OS PROJETOS MEU PRATA
// =====================================================================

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
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: o Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// planilha de alvarás: aberta no máximo uma vez por chamada
var planilhaAberta_ = null;
function planilha_() {
  if (!planilhaAberta_) planilhaAberta_ = ID_PLANILHA ? SpreadsheetApp.openById(ID_PLANILHA) : SpreadsheetApp.getActiveSpreadsheet();
  return planilhaAberta_;
}

// planilha central de login: aberta no máximo uma vez por chamada
var planilhaLoginAberta_ = null;
function planilhaLogin_() {
  if (!planilhaLoginAberta_) planilhaLoginAberta_ = SpreadsheetApp.openById(ID_PLANILHA_LOGIN);
  return planilhaLoginAberta_;
}

// "Órgão Emissor" -> "ORGAOEMISSOR"
function normalizar_(texto) {
  return (texto === null || texto === undefined ? '' : texto).toString()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

// =====================================================================
// CHAVE E PASSES
// A chave é a propriedade de script SSO_CHAVE (a MESMA de todos os portais → login único).
// Sem SSO_CHAVE o site funciona assim mesmo, com uma chave só dele (aí o login único fica desligado).
// =====================================================================
function chave_() {
  var props = PropertiesService.getScriptProperties();
  var chave = props.getProperty('SSO_CHAVE');
  if (chave) return chave;
  chave = props.getProperty('CHAVE_LOCAL');
  if (!chave) {
    chave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CHAVE_LOCAL', chave);
  }
  return chave;
}

function temChaveSSO_() {
  return !!PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
}

// Gera um passe assinado: <dados em base64>.<assinatura>
function gerarTokenSSO_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  var assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, chave_()));
  return dadosB64 + '.' + assinatura;
}

// Confere a assinatura e a validade; devolve o nome do usuário ou null
function validarTokenSSO_(token) {
  try {
    var partes = token.toString().split('.');
    if (partes.length !== 2) return null;

    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], chave_()));
    if (esperada !== partes[1]) return null;

    // ATENÇÃO: aqui é base64DecodeWebSafe (DEcodificar).
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// ---------------- MANTER CONECTADO (pede a senha 1 vez por dia) ----------------
function assinarDia_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, chave_() + '|manter-conectado'));
}

function marcaDaSenha_(senha) {
  return assinarDia_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim()).substring(0, 16);
}

function gerarTokenDia_(linha) {
  // validade: até 23:59:59 de hoje, no fuso horário do script
  var agora = new Date();
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss").split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

// Chamada pelo navegador ao abrir o site com "Manter conectado": entra sem pedir senha se o passe do dia ainda vale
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

// Entrada vinda do Portal: o nível de acesso é lido da aba LOGIN usada por este site
function entrarPorToken_(token) {
  if (!temChaveSSO_()) return null;
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;

  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null; // usuário não cadastrado (ou externo sem este projeto) → pede login normal

  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

function motivoFalhaSSO_(token) {
  if (!temChaveSSO_()) return "a propriedade 'SSO_CHAVE' não está configurada neste projeto (precisa ser a mesma do Portal).";
  var usuario = validarTokenSSO_(token);
  if (!usuario) return 'o passe do Portal não confere (a SSO_CHAVE deste projeto é diferente da do Portal) ou já venceu.';
  return 'o usuário "' + usuario + '" do Portal não está na aba LOGIN nem liberado para este projeto na aba USUARIOS EXTERNOS.';
}

// =====================================================================
// SENHAS EM HASH SHA-256 (coluna B da aba LOGIN)
// =====================================================================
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

// Célula com HASH: compara o hash da senha digitada (digitar o próprio hash NÃO entra).
// Célula ainda em texto puro: compara o texto.
function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return gerarHashSHA256_(digitada) === salva.toLowerCase();
  return salva === digitada;
}

// Só no LOGIN e só com PERMITIR_ENTRAR_COM_HASH = true: aceita o próprio hash da coluna B digitado no lugar da senha.
// (a troca de senha continua exigindo a senha de verdade)
function hashDigitadoConfere_(senhaDigitada, senhaSalva) {
  if (!PERMITIR_ENTRAR_COM_HASH) return false;
  var digitada = senhaDigitada ? senhaDigitada.toString().trim().toLowerCase() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim().toLowerCase() : '';
  return pareceHash_(salva) && digitada === salva;
}

// =====================================================================
// ABA LOGIN
//   Coluna A = Usuário/E-mail · B = Senha (hash SHA-256) · C = Nome · E = Hierarquia/nível (número)
// ABA USUARIOS EXTERNOS (criados pelo ADM no Portal de Links)
//   A = Usuário · B = Senha (hash) · C = Nome · D = Ativo (SIM/NÃO) · G = Projetos liberados (IDs separados por espaço)
// As duas abas ficam na planilha central e são SÓ LIDAS aqui.
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NOME = 2;    // C
var COL_LOGIN_NIVEL = 4;   // E
var NIVEL_EXTERNO = 999;   // externo: o acesso mais restrito (só consulta); nunca é ADM

// remove espaços (inclusive internos) e deixa minúsculo, para comparar login
function normalizarUsuario(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// ID deste projeto: a constante ID_IMPLANTACAO; se estiver vazia, o link publicado (reserva)
function idDesteProjeto_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO.trim();
  try {
    var m = (ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/);
    return m ? m[1] : '';
  } catch (erro) { return ''; }
}

// Lê as abas LOGIN e USUARIOS EXTERNOS de uma vez (cada uma com uma única leitura) e guarda na memória rápida.
// Devolve { padrao: { login: [nome, senha, nivel, lojas, nomePessoa] }, externos: { login: [...] }, ok: true/false }
// - Sem a aba USUARIOS EXTERNOS: segue só com os usuários padrão.
// - Planilha central fora do ar: usa a última cópia boa dos usuários PADRÃO (até 6 h). Externos não entram nesse caso.
function lerTabelaLogin_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('tabela_login');
  if (salvo) { try { return JSON.parse(salvo); } catch (erro) {} }

  var tabela = { padrao: {}, externos: {}, ok: true };
  try {
    var planilha = planilhaLogin_();
    var aba = planilha.getSheetByName(ABA_LOGIN);
    if (!aba) throw new Error("aba '" + ABA_LOGIN + "' não encontrada na planilha central");
    var dados = aba.getDataRange().getValues();
    var colLoja = colunaLojaLogin_(dados[0]);
    for (var i = 1; i < dados.length; i++) {
      var login = dados[i][COL_LOGIN_USUARIO] ? dados[i][COL_LOGIN_USUARIO].toString().trim() : '';
      if (!login) continue;
      var chave = normalizarUsuario(login);
      if (tabela.padrao[chave]) continue; // login repetido: vale o primeiro
      tabela.padrao[chave] = [login, textoCelula_(dados[i][COL_LOGIN_SENHA]), textoCelula_(dados[i][COL_LOGIN_NIVEL]),
        colLoja >= 0 ? textoCelula_(dados[i][colLoja]) : '', textoCelula_(dados[i][COL_LOGIN_NOME])];
    }

    var abaExt = planilha.getSheetByName(ABA_EXTERNOS);
    if (abaExt) {
      var id = idDesteProjeto_();
      var ext = abaExt.getDataRange().getValues();
      for (var j = 1; j < ext.length; j++) {
        var loginExt = ext[j][0] ? ext[j][0].toString().trim() : '';
        if (!loginExt) continue;
        var chaveExt = normalizarUsuario(loginExt);
        if (tabela.padrao[chaveExt] || tabela.externos[chaveExt]) continue; // existe na LOGIN: vale o da LOGIN
        var situacao = situacaoExterno_(ext[j], id);
        if (!situacao.entra) continue; // desativado ou sem este projeto: nem entra na memória
        tabela.externos[chaveExt] = [loginExt, textoCelula_(ext[j][1]), String(NIVEL_EXTERNO), '', textoCelula_(ext[j][2])];
      }
    }
    // cópia de reserva (só usuários padrão) para quando a planilha central estiver fora do ar
    guardarNoCache_(cache, 'tabela_login_reserva', { padrao: tabela.padrao, externos: {}, ok: false }, 21600);
  } catch (erro) {
    Logger.log('Planilha central de login não lida: ' + erro.message);
    var reserva = cache.get('tabela_login_reserva');
    if (reserva) { try { return JSON.parse(reserva); } catch (e) {} }
    return { padrao: {}, externos: {}, ok: false };
  }
  guardarNoCache_(cache, 'tabela_login', tabela, CACHE_LOGIN_SEGUNDOS);
  return tabela;
}

function textoCelula_(valor) {
  return (valor === null || valor === undefined) ? '' : valor.toString().trim();
}

// a memória rápida aceita até 100 KB por item; acima disso simplesmente não guarda (o site continua funcionando)
function guardarNoCache_(cache, chave, objeto, segundos) {
  try {
    var json = JSON.stringify(objeto);
    if (json.length < 95000) cache.put(chave, json, segundos);
  } catch (erro) {}
}

// Linha da aba USUARIOS EXTERNOS → pode entrar neste projeto? Devolve { entra, motivo }
function situacaoExterno_(linha, id) {
  var ativo = normalizar_(linha[3]);
  if (ativo !== 'SIM') return { entra: false, motivo: 'desativado (coluna ATIVO = "' + textoCelula_(linha[3]) + '")' };
  if (!id) return { entra: false, motivo: 'o ID deste projeto não está configurado (ID_IMPLANTACAO)' };
  var projetos = textoCelula_(linha[6]).split(/\s+/).filter(String);
  if (projetos.indexOf(id) === -1) return { entra: false, motivo: 'este projeto não está na coluna PROJETOS LIBERADOS' };
  if (!pareceHash_(textoCelula_(linha[1]))) return { entra: false, motivo: 'senha da coluna B não é um hash válido' };
  return { entra: true, motivo: 'ativo e com este projeto liberado' };
}

// Procura primeiro na LOGIN; se não achar, entre os externos liberados para este projeto.
// Usado no login, no "manter conectado", no login único e na conferência do passe a CADA chamada.
function buscarUsuarioLogin_(usuario) {
  if (!usuario) return null;
  var tabela = lerTabelaLogin_();
  var chave = normalizarUsuario(usuario);
  var r = tabela.padrao[chave], externo = false;
  if (!r) { r = tabela.externos[chave]; externo = !!r; }
  if (!r) return null;
  return { nome: r[0], senha: r[1], nivel: externo ? NIVEL_EXTERNO : r[2], lojas: externo ? '' : r[3], nomePessoa: r[4], externo: externo };
}

// =====================================================================
// LOJA DO USUÁRIO (quem vê o quê)
// Na aba LOGIN, a coluna com o título "LOJA" diz quais lojas a pessoa enxerga:
//   vazio ou "TODAS"      = vê todas as lojas
//   "LOJA 08" ou só "8"   = vê só a loja 08
//   "1, 2, 13"            = vê as lojas 01, 02 e 13
// Sem nada na coluna, um usuário chamado "Meu Prata 08" / "Rede Fruti 101" vê só a loja do número do nome.
// O filtro é feito aqui no servidor: a loja não recebe (nem consegue alterar) dados das outras.
// =====================================================================
function colunaLojaLogin_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_USUARIO || c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL) continue;
    if (/LOJA|UNIDADE/.test(normalizar_(titulos[c]))) return c;
  }
  return -1;
}

// Usuário de loja pelo nome do login: "LOJA1.GRUPOMEUPRATA@GMAIL.COM" -> 1 · "LOJA101..." -> 101 ·
// "GERENTELOJA102..." -> 102 · "Meu Prata 08" -> 8 · "Rede Fruti 101" -> 101. Qualquer outro nome (escritório) -> null.
function numeroDaLojaNoUsuario_(nome) {
  var texto = (nome || '').toString().trim().split('@')[0];
  var m = texto.match(/LOJA\s*0*(\d+)(?!\d)/i) || texto.match(/(?:meu\s*prata|rede\s*fruti)\D*0*(\d+)/i);
  return m ? parseInt(m[1], 10) : null;
}

// devolve null (vê tudo) ou a lista de lojas liberadas: [{ nome: "LOJA08", num: 8 }]
function lojasPermitidas_(linha) {
  var texto = (linha.lojas === null || linha.lojas === undefined ? '' : linha.lojas).toString().trim();
  if (!texto) {
    var numero = numeroDaLojaNoUsuario_(linha.nome);
    if (numero === null) return null;
    texto = String(numero);
  }
  if (texto === '*' || /^(TODAS?|TODOS?|TUDO|ESCRITORIO)$/.test(normalizar_(texto))) return null;

  var lista = [];
  texto.split(/[,;\n]+/).forEach(function (item) {
    var nome = normalizar_(item);
    if (!nome) return;
    var num = item.match(/\d+/);
    lista.push({ nome: nome, num: num ? parseInt(num[0], 10) : null });
  });
  return lista.length ? lista : null;
}

// a loja da licença está liberada para a pessoa? (compara o nome inteiro ou o número: "8" = "LOJA 08")
function lojaPermitida_(lista, nomeLoja) {
  if (!lista) return true;
  var nome = normalizar_(nomeLoja);
  var num = (nomeLoja || '').toString().match(/\d+/);
  num = num ? parseInt(num[0], 10) : null;
  for (var i = 0; i < lista.length; i++) {
    if (lista[i].nome === nome) return true;
    if (lista[i].num !== null && lista[i].num === num) return true;
  }
  return false;
}

var MSG_OUTRA_LOJA = 'Seu usuário só tem acesso às licenças da própria loja.';

// "5" ou 5 -> 5. Qualquer coisa que não seja SÓ um número (vazio, texto, data) -> 999.
// Não usa parseInt direto: parseInt("01/10/2026 10:30") daria 1, o nível mais alto.
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

// monta a resposta de sessão enviada ao site
// Pode alterar? Só pelo nível da planilha central; externo NUNCA altera.
function podeEditarLinha_(linha) {
  return !linha.externo && lerNivel_(linha.nivel) <= NIVEL_MAXIMO_PARA_EDITAR;
}

// "Olá, ...": loja = "Loja 08"; demais = 1º nome da coluna NOME (ou do login)
function saudacao_(linha) {
  var numero = linha.externo ? null : numeroDaLojaNoUsuario_(linha.nome);
  if (numero !== null) return 'Loja ' + (numero < 10 ? '0' + numero : numero);
  var nome = (linha.nomePessoa || '').toString().trim() || linha.nome.split('@')[0].split(/[._]/)[0];
  var primeiro = nome.split(/\s+/)[0] || nome;
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
}

function montarSessao_(linha) {
  var nivelAcesso = lerNivel_(linha.nivel);

  var tokenDia = "";
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}

  return {
    sucesso: true,
    usuario: linha.nome,
    saudacao: saudacao_(linha),
    externo: !!linha.externo,
    foto: fotoDoUsuario_(linha.nomePessoa || linha.nome), // foto da pasta do Drive (vazio = o site mostra as iniciais)
    nivelAcesso: nivelAcesso,
    podeEditar: podeEditarLinha_(linha),
    token: gerarTokenSSO_(linha.nome), // passe da sessão: vai em toda consulta/alteração
    tokenDia: tokenDia,
    tokenErro: temChaveSSO_() ? "" : "Propriedade 'SSO_CHAVE' não configurada neste projeto."
  };
}

// 1. LOGIN
function realizarLogin(usuario, senha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: "Usuário não encontrado no sistema." };

  if (!senhaConfere_(senha, linha.senha) && !hashDigitadoConfere_(senha, linha.senha)) {
    // o aviso entre parênteses confirma que esta versão do código (que aceita a senha criptografada) está publicada
    return { sucesso: false, mensagem: "Senha incorreta." + (PERMITIR_ENTRAR_COM_HASH ? " (teste com senha criptografada: ligado)" : "") };
  }

  registrarHistorico_(linha.nome);
  return montarSessao_(linha);
}

// 2. REGISTRO DE HISTÓRICO DE ACESSO — fica na planilha de ALVARÁS (a planilha central é só lida)
function registrarHistorico_(usuario) {
  try {
    var planilha = planilha_();
    var abaHist = planilha.getSheetByName("HISTORICO DE ACESSO");
    if (!abaHist) {
      abaHist = planilha.insertSheet("HISTORICO DE ACESSO");
      abaHist.appendRow(["USUÁRIO", "DATA", "HORA"]);
    }
    var agora = new Date();
    var data = Utilities.formatDate(agora, Session.getScriptTimeZone(), "dd/MM/yyyy");
    var hora = Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss");
    abaHist.appendRow([usuario, data, hora]);
  } catch (erro) {
    // Falha silenciosa para não quebrar o login
  }
}

// =====================================================================
// 3. TROCA DE SENHA: feita no Portal de Links (a senha é a mesma do Portal).
// Este projeto não grava nada na aba LOGIN da planilha central.
// =====================================================================
function solicitarTrocaSenha() {
  return { sucesso: false, mensagem: 'A senha deste site é a mesma do Portal Grupo Meu Prata. Para trocá-la, use "Trocar senha" no Portal de Links.' };
}

function agoraTexto_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss");
}

// =====================================================================
// 4. SESSÃO: toda consulta/alteração traz o passe; o servidor confere e devolve um passe novo
// =====================================================================
function sessao_(token) {
  var usuario = validarTokenSSO_(token || '');
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null;
  var nivel = lerNivel_(linha.nivel);
  return {
    usuario: linha.nome,
    nivel: nivel,
    externo: !!linha.externo,
    podeEditar: podeEditarLinha_(linha),               // externo nunca altera
    lojas: linha.externo ? null : lojasPermitidas_(linha) // externo só consulta, todas as lojas
  };
}

function expirou_() {
  return { ok: false, expirou: true, mensagem: 'Sua sessão expirou. Entre novamente.' };
}

// =====================================================================
// 5. LEITURA DA ABA LEGALIZAÇÃO
// =====================================================================
function abaBase_() {
  var planilha = planilha_();
  var aba = planilha.getSheetByName(ABA_BASE);
  if (aba) return aba;
  // nome da aba mudou: procura sem acento/maiúsculas; por último, usa a primeira aba
  var abas = planilha.getSheets();
  for (var i = 0; i < abas.length; i++) {
    if (normalizar_(abas[i].getName()) === normalizar_(ABA_BASE)) return abas[i];
  }
  return abas[0];
}

// linha dos títulos: a primeira (entre as 10 de cima) que tem "TIPO" e "STATUS"/"REF" nos títulos
function linhaCabecalho_(mostra) {
  for (var i = 0; i < Math.min(mostra.length, 10); i++) {
    var junto = normalizar_(mostra[i].join('|'));
    if (junto.indexOf('TIPO') !== -1 && (junto.indexOf('STATUS') !== -1 || junto.indexOf('REF') !== -1)) return i;
  }
  return 0;
}

// Lê a aba inteira. Cada linha devolvida: { n: nº da linha na planilha, v: [textos], f: "0101..." (1 = célula com fórmula) }
function lerBase_() {
  var planilha = planilha_();
  var aba = abaBase_();
  var faixa = aba.getDataRange();
  var valores = faixa.getValues(), mostra = faixa.getDisplayValues(), formulas = faixa.getFormulas();
  var fuso = planilha.getSpreadsheetTimeZone();

  var lc = linhaCabecalho_(mostra);
  var nCols = 0;
  for (var c = 0; c < mostra[lc].length; c++) if (mostra[lc][c].toString().trim()) nCols = c + 1;

  var cabecalho = [];
  for (c = 0; c < nCols; c++) cabecalho.push(mostra[lc][c].toString().trim());

  var linhas = [], comFormula = [], matriz = [];
  for (c = 0; c < nCols; c++) { comFormula.push(0); matriz.push(false); }

  for (var i = 0; i < valores.length; i++) {
    for (c = 0; c < nCols; c++) {
      if (/ARRAYFORMULA/i.test(formulas[i][c])) matriz[c] = true;
    }
    if (i <= lc) continue;

    var v = [], f = '', preenchida = false;
    for (c = 0; c < nCols; c++) {
      var bruto = valores[i][c];
      var texto = (bruto instanceof Date) ? Utilities.formatDate(bruto, fuso, 'dd/MM/yyyy') : mostra[i][c].toString().trim();
      var temFormula = !!formulas[i][c];
      v.push(texto);
      f += temFormula ? '1' : '0';
      if (texto && !temFormula) preenchida = true; // linha só com fórmulas (sem dado digitado) não conta
    }
    if (!preenchida) continue;
    for (c = 0; c < nCols; c++) if (f.charAt(c) === '1') comFormula[c]++;
    linhas.push({ n: i + 1, v: v, f: f });
  }

  // coluna "calculada": tem ARRAYFORMULA ou a maioria das linhas tem fórmula → o site nunca escreve nela
  var calc = [];
  for (c = 0; c < nCols; c++) calc.push(matriz[c] || (linhas.length > 0 && comFormula[c] > linhas.length / 2));

  return { aba: aba, planilha: planilha, cabecalho: cabecalho, linhas: linhas, calc: calc, linhaCabecalho: lc + 1, nCols: nCols };
}

function lerHistoricoAlteracoes_(planilha) {
  var aba = planilha.getSheetByName(ABA_HISTORICO_ALTERACOES);
  if (!aba || aba.getLastRow() < 2) return [];
  var total = aba.getLastRow() - 1;
  var qtd = Math.min(total, 150);
  var dados = aba.getRange(aba.getLastRow() - qtd + 1, 1, qtd, 8).getDisplayValues();
  return dados.reverse(); // mais recentes primeiro
}

// pacote enviado ao site
function pacote_(sessao, base) {
  base = base || lerBase_();
  var linhas = base.linhas, historico = lerHistoricoAlteracoes_(base.planilha);
  // usuário de loja: só recebe as licenças (e o histórico) da própria loja
  if (sessao.lojas) {
    linhas = linhas.filter(function (r) { return lojaPermitida_(sessao.lojas, lojaETipo_(base.cabecalho, r.v)[0]); });
    historico = historico.filter(function (h) { return lojaPermitida_(sessao.lojas, h[3]); });
  }
  return {
    ok: true,
    token: gerarTokenSSO_(sessao.usuario), // passe renovado a cada consulta
    podeEditar: sessao.podeEditar,
    usuarioDeLoja: !!sessao.lojas, // vê só a(s) própria(s) loja(s): o site abre direto em "Por loja"
    cabecalho: base.cabecalho,
    calc: base.calc,
    linhas: linhas,
    historico: historico,
    urlPlanilha: base.planilha.getUrl()
  };
}

// Chamada pelo site ao entrar e a cada atualização
function getDados(token) {
  var s = sessao_(token);
  if (!s) return expirou_();
  return pacote_(s);
}

// =====================================================================
// 6. GRAVAÇÃO (alterar, incluir, excluir)
// =====================================================================
function podeAlterar_(s) {
  return s.podeEditar ? null : { ok: false, mensagem: 'Seu usuário não tem permissão para alterar. Fale com o responsável.' };
}

// coluna (0 = A) cujo título bate com a expressão; -1 se não achar
function colunaPorTitulo_(cabecalho, expressao) {
  for (var c = 0; c < cabecalho.length; c++) if (expressao.test(normalizar_(cabecalho[c]))) return c;
  return -1;
}

function lojaETipo_(cabecalho, v) {
  var cLoja = colunaPorTitulo_(cabecalho, /^REF|LOJA/), cTipo = colunaPorTitulo_(cabecalho, /TIPO/);
  return [cLoja >= 0 ? v[cLoja] : (v[0] || ''), cTipo >= 0 ? v[cTipo] : (v[1] || '')];
}

// "31/08/2026" -> número de série de data da planilha (não depende de fuso horário); null se a data não existe
function serialDaData_(texto) {
  var m = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  var d = Number(m[1]), mes = Number(m[2]), a = Number(m[3]);
  var utc = Date.UTC(a, mes - 1, d);
  var conf = new Date(utc);
  if (conf.getUTCFullYear() !== a || conf.getUTCMonth() !== mes - 1 || conf.getUTCDate() !== d || a < 1990 || a > 2100) return null;
  return Math.round(utc / 86400000) + 25569;
}

// Confere o que foi digitado antes de gravar qualquer coisa. Devolve mensagem de erro ou ''.
function conferirValor_(texto, titulo) {
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(texto) && serialDaData_(texto) === null) {
    return 'Data inválida em "' + titulo + '": ' + texto + ' (use dd/mm/aaaa).';
  }
  if (texto.length > 2000) return 'Texto muito longo em "' + titulo + '".';
  return '';
}

// Converte o texto digitado no valor e formato que vão para a célula (mesma regra do gravarCelula_).
// Devolve { valor, formato } — formato null = mantém o da célula.
function valorParaCelula_(texto, titulo) {
  if (texto === '') return { valor: '', formato: null };
  var serial = serialDaData_(texto);
  if (serial !== null) return { valor: serial, formato: 'dd/MM/yyyy' };
  if (/PRAZO/.test(normalizar_(titulo)) && /^\d{1,4}$/.test(texto)) return { valor: Number(texto), formato: '0' };
  // texto que começa com = ou + viraria fórmula; número com zero à esquerda perderia o zero → texto
  if (/^[=+]/.test(texto) || /^0\d+$/.test(texto)) return { valor: texto, formato: '@' };
  return { valor: texto, formato: null };
}

function gravarCelula_(aba, linha, coluna, texto, titulo) {
  var cel = aba.getRange(linha, coluna);
  if (texto === '') { cel.clearContent(); return; }

  var serial = serialDaData_(texto);
  if (serial !== null) { cel.setNumberFormat('dd/MM/yyyy'); cel.setValue(serial); return; }

  if (/PRAZO/.test(normalizar_(titulo)) && /^\d{1,4}$/.test(texto)) { cel.setNumberFormat('0'); cel.setValue(Number(texto)); return; }

  // texto que começa com = ou + viraria fórmula; número com zero à esquerda perderia o zero → grava como texto
  if (/^[=+]/.test(texto) || /^0\d+$/.test(texto)) cel.setNumberFormat('@');
  cel.setValue(texto);
}

function registrarAlteracoes_(planilha, registros) {
  if (!registros.length) return;
  try {
    var aba = planilha.getSheetByName(ABA_HISTORICO_ALTERACOES);
    if (!aba) {
      aba = planilha.insertSheet(ABA_HISTORICO_ALTERACOES);
      aba.appendRow(['DATA E HORA', 'USUÁRIO', 'AÇÃO', 'LOJA', 'TIPO DE LICENÇA', 'CAMPO', 'DE', 'PARA']);
      aba.getRange('A1:H1').setFontWeight('bold');
      aba.setFrozenRows(1);
      aba.getRange('A:H').setNumberFormat('@'); // tudo como texto: o histórico mostra exatamente o que foi digitado
    }
    aba.getRange(aba.getLastRow() + 1, 1, registros.length, 8).setValues(registros);
  } catch (erro) {
    Logger.log('Histórico de alterações não gravado: ' + erro.message);
  }
}

// a linha na planilha ainda é a mesma que a pessoa abriu no site? (compara só o que é digitado, não as fórmulas)
function linhaConfere_(registro, antes, calc) {
  if (!registro || !antes) return false;
  for (var c = 0; c < registro.v.length; c++) {
    if (calc[c] || registro.f.charAt(c) === '1') continue;
    var a = (antes[c] === null || antes[c] === undefined) ? '' : antes[c].toString();
    if (registro.v[c] !== a) return false;
  }
  return true;
}

function acharLinha_(base, n) {
  for (var i = 0; i < base.linhas.length; i++) if (base.linhas[i].n === n) return base.linhas[i];
  return null;
}

var MSG_LINHA_MUDOU = 'Esta licença foi alterada na planilha depois que você abriu a tela. A lista foi atualizada: abra a licença de novo e refaça a alteração.';

// ALTERAR: pedido = { linha: nº da linha, antes: [valores que o site mostrava], mudancas: { "índice da coluna": "novo texto" } }
function salvarLicenca(token, pedido) {
  var s = sessao_(token);
  if (!s) return expirou_();
  var negado = podeAlterar_(s);
  if (negado) return negado;

  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var base = lerBase_();
    var n = parseInt(pedido.linha, 10);
    var reg = acharLinha_(base, n);
    if (!linhaConfere_(reg, pedido.antes, base.calc)) {
      var p = pacote_(s, base); p.ok = false; p.mensagem = MSG_LINHA_MUDOU; return p;
    }

    var gravar = [], registros = [], quem = lojaETipo_(base.cabecalho, reg.v), agora = agoraTexto_();
    if (!lojaPermitida_(s.lojas, quem[0])) return { ok: false, mensagem: MSG_OUTRA_LOJA };
    var cLoja = colunaPorTitulo_(base.cabecalho, /^REF|LOJA/);
    if (s.lojas && pedido.mudancas[cLoja] !== undefined && !lojaPermitida_(s.lojas, pedido.mudancas[cLoja])) {
      return { ok: false, mensagem: MSG_OUTRA_LOJA }; // não deixa "mudar" a licença para outra loja
    }
    for (var chave in pedido.mudancas) {
      var c = parseInt(chave, 10);
      if (isNaN(c) || c < 0 || c >= base.nCols) continue;
      if (base.calc[c] || reg.f.charAt(c) === '1') continue; // fórmula: nunca sobrescreve
      var novo = (pedido.mudancas[chave] === null || pedido.mudancas[chave] === undefined) ? '' : pedido.mudancas[chave].toString().trim();
      if (novo === reg.v[c]) continue;
      var erro = conferirValor_(novo, base.cabecalho[c]);
      if (erro) return { ok: false, mensagem: erro };
      gravar.push([c, novo]);
      registros.push([agora, s.usuario, 'ALTEROU', quem[0], quem[1], base.cabecalho[c], reg.v[c], novo]);
    }

    gravar.forEach(function (g) { gravarCelula_(base.aba, n, g[0] + 1, g[1], base.cabecalho[g[0]]); });
    registrarAlteracoes_(base.planilha, registros);
    SpreadsheetApp.flush(); // recalcula status/alerta/término antes de reler
  } finally {
    trava.releaseLock();
  }
  return pacote_(s);
}

// INCLUIR: valores = { "índice da coluna": "texto" }
function novaLicenca(token, valores) {
  var s = sessao_(token);
  if (!s) return expirou_();
  var negado = podeAlterar_(s);
  if (negado) return negado;

  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var base = lerBase_();
    var aba = base.aba;

    var novos = [], algum = false;
    for (var c = 0; c < base.nCols; c++) {
      var t = (valores && valores[c] !== undefined && valores[c] !== null) ? valores[c].toString().trim() : '';
      if (base.calc[c]) t = '';
      var erro = conferirValor_(t, base.cabecalho[c]);
      if (erro) return { ok: false, mensagem: erro };
      if (t) algum = true;
      novos.push(t);
    }
    if (!algum) return { ok: false, mensagem: 'Preencha pelo menos a loja e o tipo de licença.' };
    if (!lojaPermitida_(s.lojas, lojaETipo_(base.cabecalho, novos)[0])) return { ok: false, mensagem: MSG_OUTRA_LOJA };

    // a nova linha entra logo abaixo da última licença preenchida
    var ultima = base.linhas.length ? base.linhas[base.linhas.length - 1].n : base.linhaCabecalho;
    var destino = ultima + 1;
    var destinoVazio = destino <= aba.getMaxRows() && !acharLinha_(base, destino) &&
      aba.getRange(destino, 1, 1, base.nCols).getDisplayValues()[0].join('') === '' ;
    var formulasDestino = destino <= aba.getMaxRows() ? aba.getRange(destino, 1, 1, base.nCols).getFormulas()[0] : [];
    var temFormulaNoDestino = formulasDestino.join('') !== '';
    if (!destinoVazio && !temFormulaNoDestino) aba.insertRowAfter(ultima);

    // aparência, listas suspensas e fórmulas iguais às da linha de cima
    if (base.linhas.length) {
      var modelo = aba.getRange(ultima, 1, 1, base.nCols);
      var alvo = aba.getRange(destino, 1, 1, base.nCols);
      modelo.copyTo(alvo, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      modelo.copyTo(alvo, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
      var formulasModelo = modelo.getFormulas()[0];
      formulasDestino = alvo.getFormulas()[0];
      for (c = 0; c < base.nCols; c++) {
        if (formulasModelo[c] && !formulasDestino[c] && !/ARRAYFORMULA/i.test(formulasModelo[c])) {
          aba.getRange(ultima, c + 1).copyTo(aba.getRange(destino, c + 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
        }
      }
      formulasDestino = alvo.getFormulas()[0];
    }

    // grava a linha nova de UMA vez: células com fórmula recebem a própria fórmula de volta (não são apagadas).
    // Coluna de ARRAYFORMULA (calculada sem fórmula na célula) não pode ser tocada: aí grava célula por célula.
    var temMatriz = base.calc.some(function (x, k) { return x && !formulasDestino[k]; });
    if (temMatriz) {
      for (c = 0; c < base.nCols; c++) {
        if (base.calc[c] || formulasDestino[c]) continue;
        gravarCelula_(aba, destino, c + 1, novos[c], base.cabecalho[c]);
      }
    } else {
      var alvoLinha = aba.getRange(destino, 1, 1, base.nCols);
      var formatos = alvoLinha.getNumberFormats()[0];
      var linhaValores = [];
      for (c = 0; c < base.nCols; c++) {
        if (formulasDestino[c]) { linhaValores.push(formulasDestino[c]); continue; }
        var conv = valorParaCelula_(novos[c], base.cabecalho[c]);
        if (conv.formato) formatos[c] = conv.formato;
        linhaValores.push(conv.valor);
      }
      alvoLinha.setNumberFormats([formatos]);
      alvoLinha.setValues([linhaValores]);
    }

    var quem = lojaETipo_(base.cabecalho, novos);
    registrarAlteracoes_(base.planilha, [[agoraTexto_(), s.usuario, 'INCLUIU', quem[0], quem[1], '(licença nova)', '', 'linha ' + destino]]);
    SpreadsheetApp.flush();
  } finally {
    trava.releaseLock();
  }
  return pacote_(s);
}

// EXCLUIR: apaga a linha inteira (fica anotado no histórico; dá para recuperar pelo histórico de versões da planilha)
function excluirLicenca(token, pedido) {
  var s = sessao_(token);
  if (!s) return expirou_();
  var negado = podeAlterar_(s);
  if (negado) return negado;

  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var base = lerBase_();
    var n = parseInt(pedido.linha, 10);
    var reg = acharLinha_(base, n);
    if (!linhaConfere_(reg, pedido.antes, base.calc)) {
      var p = pacote_(s, base); p.ok = false; p.mensagem = MSG_LINHA_MUDOU; return p;
    }
    var quem = lojaETipo_(base.cabecalho, reg.v);
    if (!lojaPermitida_(s.lojas, quem[0])) return { ok: false, mensagem: MSG_OUTRA_LOJA };
    var resumo =reg.v.filter(function (x, c) { return x && !base.calc[c]; }).join(' | ').substring(0, 900);
    base.aba.deleteRow(n);
    registrarAlteracoes_(base.planilha, [[agoraTexto_(), s.usuario, 'EXCLUIU', quem[0], quem[1], '(licença inteira)', resumo, '']]);
    SpreadsheetApp.flush();
  } finally {
    trava.releaseLock();
  }
  return pacote_(s);
}

// =====================================================================
// 7. FOTO DO USUÁRIO LOGADO (círculo no topo): mesma pasta de fotos do organograma do Portal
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
      var nome = arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '');
      fotos.push({ chave: normalizarNomeFoto_(nome), id: arq.getId() });
    }
  } catch (erro) {
    Logger.log('Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos;
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 600);
  return fotos;
}

// "Cláudio E." -> "CLAUDIO E"
function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function acharFoto_(nomePessoa, fotos) {
  // 1º nome igual e demais partes do arquivo = início dos sobrenomes, na ordem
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
      var primeiroNome = normalizarNomeFoto_(nomeUsuario).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiroNome; });
      if (primeiroNome && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// =====================================================================
// 8. FUNÇÕES PARA RODAR NO EDITOR (selecione no topo e clique em Executar)
//    Nenhuma delas grava na planilha central (LOGIN / USUARIOS EXTERNOS).
// =====================================================================

// Rode UMA vez depois de publicar: autoriza o acesso e confere a leitura das duas planilhas.
function configurarPortalAlvaras() {
  var base = lerBase_();
  Logger.log('Aba lida: "' + base.aba.getName() + '" · títulos na linha ' + base.linhaCabecalho + ' · ' + base.linhas.length + ' licença(s).');
  for (var c = 0; c < base.nCols; c++) {
    Logger.log('Coluna ' + String.fromCharCode(65 + c) + ' · ' + base.cabecalho[c] + ' · ' +
      (base.calc[c] ? 'CALCULADA (fórmula — o site só mostra)' : 'digitada (o site altera)'));
  }
  conferirLoginCentral();
  Logger.log(temChaveSSO_() ? 'SSO_CHAVE configurada: login único ligado.' : 'SSO_CHAVE não configurada: o site funciona, mas o login único com o Portal fica desligado.');
}

// Confere se a planilha central de login abre e quantos usuários foram lidos (sem usar a memória rápida).
function conferirLoginCentral() {
  CacheService.getScriptCache().removeAll(['tabela_login']);
  try {
    var planilha = planilhaLogin_();
    Logger.log('Planilha central: "' + planilha.getName() + '".');
    Logger.log(planilha.getSheetByName(ABA_LOGIN) ? 'OK: aba ' + ABA_LOGIN + ' encontrada.' : 'ERRO: aba ' + ABA_LOGIN + ' NÃO encontrada.');
    Logger.log(planilha.getSheetByName(ABA_EXTERNOS) ? 'Aba ' + ABA_EXTERNOS + ' encontrada.' : 'Aba ' + ABA_EXTERNOS + ' não existe (tudo bem: só os usuários padrão entram).');
  } catch (erro) {
    Logger.log('ERRO: não consegui abrir a planilha central de login: ' + erro.message);
    Logger.log('   A conta que publica este projeto precisa ter acesso (pelo menos leitura) à planilha ' + ID_PLANILHA_LOGIN);
    return;
  }
  var tabela = lerTabelaLogin_();
  Logger.log(Object.keys(tabela.padrao).length + ' usuário(s) padrão e ' + Object.keys(tabela.externos).length + ' externo(s) liberado(s) para este projeto.');
  Logger.log('ID deste projeto: ' + (idDesteProjeto_() || '(vazio — preencha ID_IMPLANTACAO)'));
}

// Lista os usuários externos e diz, para cada um, se entra neste projeto e por quê.
function listarExternos() {
  var id = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (id || '(vazio — preencha ID_IMPLANTACAO no topo do código)'));
  var planilha;
  try { planilha = planilhaLogin_(); } catch (erro) { Logger.log('ERRO: planilha central não abriu: ' + erro.message); return; }
  var aba = planilha.getSheetByName(ABA_EXTERNOS);
  if (!aba) { Logger.log('A aba ' + ABA_EXTERNOS + ' não existe na planilha central.'); return; }

  var padrao = {};
  var abaLogin = planilha.getSheetByName(ABA_LOGIN);
  if (abaLogin) abaLogin.getDataRange().getValues().slice(1).forEach(function (r) { if (r[0]) padrao[normalizarUsuario(r[0])] = true; });

  var dados = aba.getDataRange().getValues();
  var entram = 0, total = 0;
  for (var i = 1; i < dados.length; i++) {
    var login = textoCelula_(dados[i][0]);
    if (!login) continue;
    total++;
    var nome = textoCelula_(dados[i][2]) || '(sem nome)';
    if (padrao[normalizarUsuario(login)]) {
      Logger.log('— ' + login + ' · ' + nome + ' · NÃO entra como externo: o mesmo login existe na aba LOGIN (vale o da LOGIN).');
      continue;
    }
    var s = situacaoExterno_(dados[i], id);
    if (s.entra) entram++;
    Logger.log((s.entra ? 'OK: ' : 'NAO: ') + login + ' · ' + nome + ' · ' + (s.entra ? 'ENTRA (só consulta, todas as lojas)' : 'NÃO entra') + ' · ' + s.motivo);
  }
  Logger.log(entram + ' de ' + total + ' externo(s) entram neste projeto.');
}

// Mostra, para cada usuário padrão, o nível, se altera ou só consulta, e quais lojas enxerga.
function conferirAcessos() {
  CacheService.getScriptCache().removeAll(['tabela_login']);
  var tabela = lerTabelaLogin_();
  Logger.log('Altera quem tem nível até ' + NIVEL_MAXIMO_PARA_EDITAR + ' (externos nunca alteram).');

  var base = lerBase_();
  var todas = {};
  base.linhas.forEach(function (r) { todas[lojaETipo_(base.cabecalho, r.v)[0]] = true; });
  todas = Object.keys(todas);

  Object.keys(tabela.padrao).forEach(function (chave) {
    var linha = buscarUsuarioLogin_(chave);
    var nivel = lerNivel_(linha.nivel);
    var lista = lojasPermitidas_(linha);
    var ve = !lista ? 'TODAS as lojas' : (todas.filter(function (l) { return lojaPermitida_(lista, l); }).join(', ') || 'ATENCAO: NENHUMA loja da planilha bate (loja ainda sem licença cadastrada)');
    Logger.log(linha.nome + ' · nível ' + nivel + (nivel === 999 ? ' (célula vazia ou não é número)' : '') +
      ' · ' + (podeEditarLinha_(linha) ? 'ALTERA' : 'só consulta') + ' · vê: ' + ve);
  });
  Logger.log('Externos: rode listarExternos.');
}
