// =====================================================================
// PORTAL PLANO DE AÇÃO 5W2H — GRUPO MEU PRATA
// Cole este arquivo em Extensões › Apps Script DA PLANILHA "PLANO DE AÇÃO - MATRIZ 5W2H MEU PRATA"
// (arquivo Código.gs) e o arquivo Index.html ao lado dele.
//
// ABAS USADAS
//   BASE   = as ações. As colunas são achadas PELO TÍTULO (linha 1), então podem mudar de lugar
//            e novas colunas podem entrar no meio sem quebrar o portal. Veja a lista em COLUNAS_BASE.
//   LOGIN  = A: login · B: senha (hash SHA-256) · C: hierarquia
//   EDITORES 5W2H   = quem a Diretoria liberou para editar
//   EVOLUCAO 5W2H   = criada pelo portal: uma linha por dia (alimenta os gráficos de evolução)
//   ALTERACOES 5W2H = criada pelo portal: registro de tudo que foi alterado pelo site (alimenta os relatórios)
//
// QUEM PODE O QUÊ (coluna C da aba LOGIN)
//   DIRETORIA e ADM -> veem e editam, e liberam edição para outros usuários (aba "Permissões" do site)
//   liberado pela Diretoria (aba EDITORES 5W2H, coluna PODE EDITAR = SIM) -> vê e edita
//   SEM ACESSO -> não entra
//   qualquer outra (LOJA, ESCRITORIO, COORDENAÇÃO, JURIDICO, vazio...) -> só vê
//   EXTERNO (aba USUARIOS EXTERNOS da planilha central de login) -> só vê, nunca edita nem é ADM
//
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================
var VERSAO_SERVIDOR = '04/12';
var ABA_BASE = 'BASE';
var ABA_LOGIN = 'LOGIN';
var ABA_EVOLUCAO = 'EVOLUCAO 5W2H';
var ABA_ALTERACOES = 'ALTERACOES 5W2H';

// ---------------------------------------------------------------------
// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
// Ficam na aba USUARIOS EXTERNOS da planilha central de login. Este projeto SÓ LÊ essa aba.
// O externo entra aqui se ATIVO = SIM e a coluna PROJETOS LIBERADOS tiver o ID deste projeto
// (o trecho do link publicado entre /s/ e /exec). Se o link publicado mudar, troque-o abaixo.
// ---------------------------------------------------------------------
var PLANILHA_LOGIN_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL_DE_LOGIN';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
var LINK_DESTE_PROJETO = 'COLE_AQUI_O_LINK_PUBLICADO_DESTE_PROJETO';
var HIERARQUIA_EXTERNO = 'EXTERNO';

// Memória rápida (cache): a tabela de login, os externos e quem pode editar ficam guardados por até 5 minutos,
// para a planilha não ser relida a cada clique. Bloquear alguém passa a valer em, no máximo, esse tempo.
var SEGUNDOS_CACHE_LOGIN = 300;

var SSO_VALIDADE_HORAS = 8;      // passe vindo de outro portal
var SESSAO_VALIDADE_HORAS = 12;  // tempo que o portal fica aberto sem pedir a senha de novo

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio de outro portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Plano de Ação 5W2H - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // permite abrir dentro do Portal de Links
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon) — nunca derruba o portal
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

function planilha_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function fuso_() { return Session.getScriptTimeZone(); }
function agoraTexto_() { return Utilities.formatDate(new Date(), fuso_(), 'dd/MM/yyyy HH:mm:ss'); }
function hojeIso_() { return Utilities.formatDate(new Date(), fuso_(), 'yyyy-MM-dd'); }
function semAcento_(texto) {
  return (texto === null || texto === undefined ? '' : texto).toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

// =====================================================================
// CHAVES
//   SSO_CHAVE (opcional): a mesma dos outros portais, para o login único.
//   CHAVE_SESSAO_5W2H: criada sozinha na primeira vez; assina a sessão deste portal.
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

var chaveSessaoMemoria_ = null; // lida uma vez por chamada do servidor
function getChaveSessao_() {
  if (chaveSessaoMemoria_) return chaveSessaoMemoria_;
  var props = PropertiesService.getScriptProperties();
  var chave = props.getProperty('CHAVE_SESSAO_5W2H');
  if (!chave) {
    chave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CHAVE_SESSAO_5W2H', chave);
  }
  chaveSessaoMemoria_ = chave;
  return chave;
}

function assinar_(texto, finalidade) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSessao_() + '|' + finalidade));
}

function lerPasse_(passe, finalidade) {
  try {
    var partes = (passe || '').toString().split('.');
    if (partes.length !== 2 || assinar_(partes[0], finalidade) !== partes[1]) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados;
  } catch (erro) {
    return null;
  }
}

function gerarPasse_(dados, finalidade) {
  var b64 = Utilities.base64EncodeWebSafe(JSON.stringify(dados), Utilities.Charset.UTF_8);
  return b64 + '.' + assinar_(b64, finalidade);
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

function pareceHash_(valor) { return /^[0-9a-f]{64}$/i.test(valor); }

// Célula com HASH: compara o hash da senha digitada (digitar o próprio hash NÃO entra).
// Célula ainda em texto puro: compara o texto.
function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return gerarHashSHA256_(digitada) === salva.toLowerCase();
  return salva === digitada;
}

// =====================================================================
// ABA LOGIN — A = login · B = senha (hash) · C = hierarquia
// =====================================================================
var COL_LOGIN_USUARIO = 0;    // A
var COL_LOGIN_SENHA = 1;      // B
var COL_LOGIN_HIERARQUIA = 2; // C

function normalizarUsuario(usuario) {
  return (usuario === null || usuario === undefined ? '' : usuario).toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Tabela de login [login, senha, hierarquia], lida uma vez por chamada e guardada por até 5 minutos.
// semCache = true lê a planilha na hora (usado quando o login falha, para valer senha ou usuário recém-criado).
var loginMemoria_ = null;
function lerTabelaLogin_(semCache) {
  if (loginMemoria_ && !semCache) return loginMemoria_;
  var cache = CacheService.getScriptCache();
  if (!semCache) {
    var guardado = cache.get('login_5w2h');
    if (guardado) { try { loginMemoria_ = JSON.parse(guardado); return loginMemoria_; } catch (erro) {} }
  }
  var aba = planilha_().getSheetByName(ABA_LOGIN);
  if (!aba) return [];
  var dados = aba.getDataRange().getValues(), lista = [], confiavel = true;
  for (var i = 1; i < dados.length; i++) {
    var login = dados[i][COL_LOGIN_USUARIO] === null || dados[i][COL_LOGIN_USUARIO] === undefined ? '' : dados[i][COL_LOGIN_USUARIO].toString().trim();
    if (!login) continue;
    if (login.charAt(0) === '#') confiavel = false; // fórmula ainda carregando (#REF!, #N/A...)
    lista.push([login, dados[i][COL_LOGIN_SENHA] === null || dados[i][COL_LOGIN_SENHA] === undefined ? '' : dados[i][COL_LOGIN_SENHA].toString(), semAcento_(dados[i][COL_LOGIN_HIERARQUIA])]);
  }
  loginMemoria_ = lista;
  // lista vazia ou com erro de fórmula nunca é guardada (senão ninguém entraria por 5 minutos)
  if (lista.length && confiavel) { try { cache.put('login_5w2h', JSON.stringify(lista), SEGUNDOS_CACHE_LOGIN); } catch (erro) {} }
  return lista;
}

// Procura primeiro na aba LOGIN; se não achar, nos usuários externos. Login repetido: vale o da LOGIN.
function buscarUsuarioLogin_(usuario, semCache) {
  var busca = normalizarUsuario(usuario);
  if (!busca) return null;
  var tabela = lerTabelaLogin_(semCache);
  for (var i = 0; i < tabela.length; i++) {
    if (normalizarUsuario(tabela[i][0]) === busca) return { nome: tabela[i][0], senha: tabela[i][1], hierarquia: tabela[i][2] };
  }
  return buscarUsuarioExterno_(busca, semCache);
}

// ---------------------------------------------------------------------
// USUÁRIOS EXTERNOS — leitura da aba USUARIOS EXTERNOS da planilha central (nunca gravada por este projeto)
// A = USUÁRIO · B = SENHA (hash SHA-256) · C = NOME · D = ATIVO · E/F = informativos · G = PROJETOS LIBERADOS
// ---------------------------------------------------------------------
function idDaImplantacao_(link) {
  var m = String(link || '').match(/\/s\/([-\w]+)\/(?:exec|dev)/);
  return m ? m[1] : '';
}
function idDesteProjeto_() {
  var id = idDaImplantacao_(LINK_DESTE_PROJETO);
  if (!id) { try { id = idDaImplantacao_(ScriptApp.getService().getUrl()); } catch (erro) {} } // reserva
  return id;
}

// Lista de externos: { u: login, s: hash, n: nome, a: ativo, p: [projetos liberados] }.
// Se a aba não existir ou a planilha central estiver fora do ar, devolve lista vazia e o projeto segue
// funcionando para os usuários padrão.
var externosMemoria_ = null;
function lerExternos_(semCache) {
  if (externosMemoria_ && !semCache) return externosMemoria_;
  var cache = CacheService.getScriptCache();
  if (!semCache) {
    var guardado = cache.get('externos_5w2h');
    if (guardado) { try { externosMemoria_ = JSON.parse(guardado); return externosMemoria_; } catch (erro) {} }
  }
  var lista = [], segundos = SEGUNDOS_CACHE_LOGIN;
  try {
    var aba = SpreadsheetApp.openById(PLANILHA_LOGIN_ID).getSheetByName(ABA_EXTERNOS);
    if (aba && aba.getLastRow() >= 2) {
      var dados = aba.getDataRange().getValues();
      var txt = function (x) { return x === null || x === undefined ? '' : x.toString().trim(); };
      for (var i = 1; i < dados.length; i++) {
        var login = txt(dados[i][0]);
        if (!login) continue;
        lista.push({ u: login, s: txt(dados[i][1]).toLowerCase(), n: txt(dados[i][2]), a: semAcento_(dados[i][3]) === 'SIM', p: txt(dados[i][6]).split(/\s+/).filter(function (x) { return x; }) });
      }
    }
  } catch (erro) {
    Logger.log('Usuários externos não lidos (o projeto segue só com a aba LOGIN): ' + erro.message);
    lista = [];
    segundos = 60; // planilha central fora do ar: tenta de novo em 1 minuto, sem travar cada clique
  }
  externosMemoria_ = lista;
  try { cache.put('externos_5w2h', JSON.stringify(lista), segundos); } catch (erro) {}
  return lista;
}

// Por que o externo NÃO entra neste projeto ('' = entra)
function motivoExternoNaoEntra_(e, idProjeto) {
  if (!e.a) return 'está com ATIVO diferente de SIM';
  if (!idProjeto) return 'não consegui descobrir o ID deste projeto (confira LINK_DESTE_PROJETO)';
  if (e.p.indexOf(idProjeto) === -1) return 'este projeto não está na coluna PROJETOS LIBERADOS';
  if (!pareceHash_(e.s)) return 'a coluna SENHA não tem um hash válido (só entra pelo login único)';
  return '';
}

function buscarUsuarioExterno_(busca, semCache) {
  var lista = lerExternos_(semCache), id = idDesteProjeto_();
  for (var i = 0; i < lista.length; i++) {
    var e = lista[i];
    if (normalizarUsuario(e.u) !== busca) continue;
    if (!e.a || !id || e.p.indexOf(id) === -1) return null; // desativado ou sem este projeto: é como se não existisse
    // externo NUNCA é ADM nem editor: a hierarquia é sempre esta, não importa o que esteja escrito na planilha
    return { nome: e.u, senha: e.s, hierarquia: HIERARQUIA_EXTERNO, externo: true, nomePessoa: e.n };
  }
  return null;
}

// A aba LOGIN é trazida de outra planilha por fórmula (IMPORTRANGE)? Então o portal NUNCA escreve nela
// (gravar uma senha no meio da lista importada apagaria a lista inteira).
function loginImportado_() {
  try {
    var aba = planilha_().getSheetByName(ABA_LOGIN);
    if (!aba) return false;
    var cache = CacheService.getScriptCache(), guardado = cache.get('login_importado_5w2h');
    if (guardado) return guardado === 'S';
    var formulas = aba.getRange(1, 1, Math.min(3, aba.getMaxRows()), 3).getFormulas(), importado = false;
    for (var i = 0; i < formulas.length; i++) for (var j = 0; j < formulas[i].length; j++) if (formulas[i][j]) importado = true;
    try { cache.put('login_importado_5w2h', importado ? 'S' : 'N', 3600); } catch (erro) {}
    return importado;
  } catch (erro) {
    return true; // na dúvida, não escreve
  }
}

// REGRAS DA HIERARQUIA (coluna C)
// DIRETORIA e ADM têm acesso total: editam sempre e liberam a edição para outros usuários
function ehDiretoria_(hierarquia) { return /^(DIRETORIA|ADM)/.test(hierarquia); }
function semAcesso_(hierarquia) { return /^SEM ACESSO/.test(hierarquia); }
// linha = usuário da aba LOGIN ({ nome, hierarquia }). Diretoria sempre edita; os demais só se liberados.
function podeEditar_(linha) {
  if (linha.externo) return false; // usuário externo só consulta
  return ehDiretoria_(linha.hierarquia) || !!editoresLiberados_()[normalizarUsuario(linha.nome)];
}

// =====================================================================
// EDIÇÃO LIBERADA PELA DIRETORIA — aba "EDITORES 5W2H"
// A = LOGIN · B = PODE EDITAR (SIM/NÃO) · C = LIBERADO POR · D = DATA
// A Diretoria muda pelo site (aba "Permissões"); também dá para mudar direto na planilha.
// =====================================================================
var ABA_EDITORES = 'EDITORES 5W2H';
var EDITORES_INICIAIS = ['COLE_AQUI_O_LOGIN_DE_QUEM_JA_COMECA_LIBERADO']; // entram liberados quando a aba é criada

function abaEditores_() {
  var aba = planilha_().getSheetByName(ABA_EDITORES);
  if (!aba) {
    aba = planilha_().insertSheet(ABA_EDITORES);
    aba.getRange(1, 1, 1, 4).setValues([['LOGIN', 'PODE EDITAR', 'LIBERADO POR', 'DATA']]).setFontWeight('bold');
    aba.setFrozenRows(1);
    aba.getRange('D:D').setNumberFormat('@');
    var regra = SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO'], true).setAllowInvalid(false).build();
    aba.getRange('B2:B').setDataValidation(regra);
    if (EDITORES_INICIAIS.length) {
      aba.getRange(2, 1, EDITORES_INICIAIS.length, 4).setValues(EDITORES_INICIAIS.map(function (l) { return [l, 'SIM', 'CONFIGURAÇÃO INICIAL', agoraTexto_()]; }));
    }
  }
  return aba;
}

var editoresMemoria_ = null; // lido uma vez por chamada do servidor
function editoresLiberados_() {
  if (editoresMemoria_) return editoresMemoria_;
  var cache = CacheService.getScriptCache(), guardado = cache.get('editores_5w2h');
  if (guardado) { try { editoresMemoria_ = JSON.parse(guardado); return editoresMemoria_; } catch (erro) {} }
  var mapa = {}, lido = false;
  try {
    var dados = abaEditores_().getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][0] && semAcento_(dados[i][1]) === 'SIM') mapa[normalizarUsuario(dados[i][0])] = true;
    }
    lido = true;
  } catch (erro) { Logger.log('Editores não lidos: ' + erro.message); }
  editoresMemoria_ = mapa;
  if (lido) { try { cache.put('editores_5w2h', JSON.stringify(mapa), SEGUNDOS_CACHE_LOGIN); } catch (erro) {} }
  return mapa;
}

// "NOME.SOBRENOME.GRUPOMEUPRATA@GMAIL.COM" -> "Nome Sobrenome" · "LOJA5.GRUPOMEUPRATA@GMAIL.COM" -> "Loja 5"
function nomeExibicao_(login) {
  var local = login.toString().split('@')[0];
  var partes = local.split(/[._\s-]+/).filter(function (p) {
    return p && !/^(GRUPOMEUPRATA|REDEGERAIS|MEUPRATA|REDEFRUTI|ERP)$/i.test(p);
  });
  if (!partes.length) partes = [local];
  return partes.map(function (p) {
    p = p.replace(/^(loja)(\d+)$/i, '$1 $2');
    return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }).join(' ');
}

// Nome para o "Olá" e as listas: o externo tem o nome escrito na planilha; os demais saem do login
function nomeDaPessoa_(linha) {
  if (linha.nomePessoa) {
    return linha.nomePessoa.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  return nomeExibicao_(linha.nome);
}

// "LOJA5.GRUPOMEUPRATA@GMAIL.COM" -> "05" (para o portal já abrir filtrado na loja da pessoa)
function lojaDoLogin_(login) {
  var m = login.toString().match(/^LOJA\s*0*(\d+)/i);
  if (!m) return '';
  return m[1].length < 2 ? '0' + m[1] : m[1];
}

// comDados = true manda as ações junto com a sessão (o site não precisa fazer uma segunda chamada para abrir)
function montarSessao_(linha, comDados) {
  var passe = gerarPasse_({ u: linha.nome, exp: Date.now() + SESSAO_VALIDADE_HORAS * 3600 * 1000 }, 'sessao');

  // passe do dia, para quem marcar "Manter conectado"
  var agora = new Date();
  var hms = Utilities.formatDate(agora, fuso_(), 'HH:mm:ss').split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var tokenDia = gerarPasse_({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 }, 'manter-conectado');

  var sessao = {
    sucesso: true,
    usuario: linha.nome,
    nome: nomeDaPessoa_(linha),
    foto: fotoDoUsuario_(nomeDaPessoa_(linha)), // foto da pasta do Drive (vazio = o portal mostra as iniciais)
    externo: !!linha.externo,
    hierarquia: linha.hierarquia,
    podeEditar: podeEditar_(linha),
    diretoria: ehDiretoria_(linha.hierarquia),
    loja: lojaDoLogin_(linha.nome),
    passe: passe,
    tokenDia: tokenDia
  };
  if (comDados) {
    try { sessao.dados = carregarDados_(linha); } catch (erro) { sessao.dadosErro = erro.message; }
  }
  return sessao;
}

// =====================================================================
// FOTO DO USUÁRIO LOGADO (círculo no topo do portal)
// Mesma pasta de fotos do organograma: cada foto tem o nome da pessoa (ex.: "BRENO", "LUCAS H", "CLAUDIO E.").
// A foto vale quando o 1º nome é igual e as outras partes do arquivo são o começo dos sobrenomes
// ("LUCAS E" -> login lucas.eduardo...). Se não achar assim, aceita só o 1º nome quando existir UMA única
// foto com esse nome na pasta. Sem foto, o portal mostra as iniciais.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS_DO_ORGANOGRAMA';

// Lista da pasta guardada por 6 horas (ler o Drive a cada login deixava a entrada lenta)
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
    Logger.log('ERRO: Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos;
  }
  try { cache.put('fotos_organograma', JSON.stringify(fotos), 21600); } catch (erro) {}
  return fotos;
}

// "Cláudio E." -> "CLAUDIO E"
function normalizarNomeFoto_(texto) {
  return semAcento_(texto).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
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
    // se duas fotos servirem, fica a de nome mais completo ("LUCAS H" ganha de "LUCAS")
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
    return ''; // a foto nunca derruba o login
  }
}

function marcaDaSenha_(senha) {
  return assinar_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim(), 'marca').substring(0, 16);
}

// Confere o passe em TODA chamada e relê a hierarquia na planilha (mudou na aba LOGIN, mudou no portal).
function exigirSessao_(passe) {
  var dados = lerPasse_(passe, 'sessao');
  if (!dados) return null;
  var linha = buscarUsuarioLogin_(dados.u);
  if (!linha || semAcesso_(linha.hierarquia)) return null;
  return linha;
}

var RESPOSTA_EXPIRADA = { sucesso: false, expirada: true, mensagem: 'Sua sessão expirou. Entre novamente.' };

// 1. LOGIN
function realizarLogin(usuario, senha) {
  if (!planilha_().getSheetByName(ABA_LOGIN)) return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };

  // trava de tentativas: 5 senhas erradas seguidas bloqueiam o login por 15 minutos
  var cache = CacheService.getScriptCache();
  var chaveTent = 'tent_' + gerarHashSHA256_(normalizarUsuario(usuario)).substring(0, 20);
  var tentativas = Number(cache.get(chaveTent) || 0);
  if (tentativas >= 5) return { sucesso: false, mensagem: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.' };

  aplicarTrocaAprovada_(usuario);

  var linha = buscarUsuarioLogin_(usuario);
  // não conferiu com a memória rápida? relê as planilhas na hora (senha trocada ou usuário criado agora há pouco)
  if (!linha || !senhaDoLoginConfere_(senha, linha)) linha = buscarUsuarioLogin_(usuario, true);
  if (!linha || !senhaDoLoginConfere_(senha, linha)) {
    cache.put(chaveTent, String(tentativas + 1), 900);
    return { sucesso: false, mensagem: 'Usuário ou senha incorretos.' };
  }
  if (semAcesso_(linha.hierarquia)) return { sucesso: false, mensagem: 'Seu usuário não tem acesso a este portal.' };

  cache.remove(chaveTent);
  registrarHistorico_(linha.nome);
  return montarSessao_(linha, true);
}

// Usuário externo só entra com senha em hash (texto puro na planilha não vale para ele)
function senhaDoLoginConfere_(senhaDigitada, linha) {
  if (linha.externo && !pareceHash_(linha.senha)) return false;
  return senhaConfere_(senhaDigitada, linha.senha);
}

// Manter conectado: entra sem pedir senha se o passe do dia ainda vale
function retomarSessao(tokenDia) {
  var dados = lerPasse_(tokenDia, 'manter-conectado');
  if (!dados) return { sucesso: false };
  aplicarTrocaAprovada_(dados.u);
  var linha = buscarUsuarioLogin_(dados.u);
  if (!linha || semAcesso_(linha.hierarquia) || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false };
  return montarSessao_(linha, true);
}

// Entrada vinda de outro portal (login único). Só funciona se a SSO_CHAVE estiver configurada aqui.
function entrarPorToken_(token) {
  try {
    var partes = token.toString().split('.');
    if (partes.length !== 2) return null;
    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;

    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || semAcesso_(linha.hierarquia)) return null;
    registrarHistorico_(linha.nome);
    return montarSessao_(linha, false); // as ações vêm na primeira chamada do site (a página abre mais rápido)
  } catch (erro) {
    return null;
  }
}

function registrarHistorico_(usuario) {
  try {
    var abaHist = planilha_().getSheetByName('HISTORICO DE ACESSO');
    if (!abaHist) {
      abaHist = planilha_().insertSheet('HISTORICO DE ACESSO');
      abaHist.appendRow(['USUÁRIO', 'DATA', 'HORA']);
    }
    var agora = new Date();
    abaHist.appendRow([usuario, Utilities.formatDate(agora, fuso_(), 'dd/MM/yyyy'), Utilities.formatDate(agora, fuso_(), 'HH:mm:ss')]);
  } catch (erro) {}
}

// =====================================================================
// TROCA DE SENHA POR SOLICITAÇÃO (precisa de aprovação)
//   O pedido vai para a aba "SOLICITACOES SENHA" como PENDENTE (a nova senha fica só em hash).
//   O responsável muda o STATUS para APROVADO ou RECUSADO; no próximo login o APROVADO é aplicado.
//   Se a aba LOGIN for importada de outra planilha (IMPORTRANGE), a troca NÃO é feita aqui:
//   a senha é a da planilha de origem e precisa ser trocada lá.
// =====================================================================
var ABA_SOLICITACOES_SENHA = 'SOLICITACOES SENHA';
var MSG_SENHA_CENTRAL = 'A senha deste portal é a mesma dos outros portais do Grupo Meu Prata. Troque a senha pelo Portal principal.';

function abaSolicitacoesSenha_(criar) {
  var aba = planilha_().getSheetByName(ABA_SOLICITACOES_SENHA);
  if (!aba && criar) {
    aba = planilha_().insertSheet(ABA_SOLICITACOES_SENHA);
    aba.appendRow(['DATA DO PEDIDO', 'USUÁRIO', 'NOVA SENHA (HASH)', 'STATUS', 'DATA DA DECISÃO']);
    aba.getRange('A1:E1').setFontWeight('bold');
    aba.setFrozenRows(1);
    var regra = SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build();
    aba.getRange('D2:D').setDataValidation(regra);
  }
  return aba;
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (linha && linha.externo) return { sucesso: false, mensagem: 'A senha de usuário externo é definida pelo administrador do Portal. Peça a troca a ele.' };
  if (loginImportado_()) return { sucesso: false, mensagem: MSG_SENHA_CENTRAL };

  if (!linha || !senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: 'A senha atual está incorreta.' };

  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 4 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var busca = normalizarUsuario(linha.nome);
  var novoHash = gerarHashSHA256_(nova);

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && semAcento_(dados[i][3]) === 'PENDENTE') {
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
    if (loginImportado_()) return; // LOGIN vem de outra planilha: nunca escrever nele
    var dados = aba.getDataRange().getValues();
    var busca = normalizarUsuario(usuario);
    var aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && semAcento_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;

    var novoHash = (dados[aprovadas[aprovadas.length - 1]][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return; // célula mexida à mão: não aplica

    var abaLogin = planilha_().getSheetByName(ABA_LOGIN);
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === busca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// =====================================================================
// ABA BASE — CAMPOS DE CADA AÇÃO
// O número de cada campo é a posição dele na lista enviada ao site (igual ao Index.html). Na PLANILHA a
// coluna é achada pelo TÍTULO da linha 1 (sem acento, maiúsculas): "igual" = título exatamente igual,
// "comeca" = título começa com o texto. Vale a primeira coluna da esquerda que combinar.
// =====================================================================
var C = {
  AREA: 0, MACRO: 1, PROCESSO: 2, TIPO: 3, LOJA: 4, NOTA: 5, OQUE: 6, PORQUE: 7, COMO: 8, QUEM: 9, CUSTO: 10,
  STATUS: 11, CODIGO: 12, PCT: 13, SITUACAO: 14, OBS: 15, APOIO: 16, ONDE: 17, FIM: 18,
  ATUALIZADO_EM: 19, ATUALIZADO_POR: 20, INICIO: 21, URGENCIA: 22
};
var N_CAMPOS = 23;
var COLUNAS_BASE = [
  { campo: C.AREA, igual: ['AREA'], nome: 'ÁREA' },
  { campo: C.MACRO, igual: ['MACRO PROCESSO', 'MACROPROCESSO'], nome: 'MACRO PROCESSO' },
  { campo: C.PROCESSO, igual: ['PROCESSO'], nome: 'PROCESSO' },
  { campo: C.TIPO, igual: ['ACAO'], comeca: ['ACAO (', 'TIPO'], nome: 'AÇÃO (HARD/SOFT)' },
  { campo: C.LOJA, igual: ['LOJA'], nome: 'LOJA', obrigatoria: true },
  { campo: C.NOTA, comeca: ['NOTA'], nome: 'NOTA PESQUISA' },
  { campo: C.OQUE, comeca: ['O QUE'], nome: 'O QUE', obrigatoria: true },
  { campo: C.PORQUE, comeca: ['POR QUE', 'PORQUE'], nome: 'POR QUE' },
  { campo: C.COMO, comeca: ['COMO'], nome: 'COMO' },
  { campo: C.QUEM, igual: ['QUEM'], comeca: ['QUEM ('], nome: 'QUEM' },
  { campo: C.CUSTO, comeca: ['QUANTO'], nome: 'QUANTO VAI CUSTAR' },
  { campo: C.STATUS, igual: ['STATUS'], nome: 'STATUS', obrigatoria: true },
  { campo: C.CODIGO, igual: ['.'], nome: 'CÓDIGO DO STATUS' },
  { campo: C.PCT, comeca: ['% COMPLETO', '%COMPLETO'], nome: '% COMPLETO' },
  { campo: C.SITUACAO, comeca: ['SITUACAO ATUAL'], nome: 'SITUAÇÃO ATUAL' },
  { campo: C.OBS, comeca: ['OBSERVA'], nome: 'OBSERVAÇÃO' },
  { campo: C.APOIO, igual: ['APOIO'], nome: 'APOIO' },
  { campo: C.ONDE, comeca: ['ONDE'], nome: 'ONDE' },
  { campo: C.FIM, igual: ['FIM'], comeca: ['FIM (', 'PRAZO', 'QUANDO'], nome: 'FIM' },
  { campo: C.ATUALIZADO_EM, igual: ['ATUALIZADO EM'], nome: 'ATUALIZADO EM' },
  { campo: C.ATUALIZADO_POR, igual: ['ATUALIZADO POR'], nome: 'ATUALIZADO POR' },
  { campo: C.INICIO, igual: ['INICIO'], comeca: ['INICIO ('], nome: 'INÍCIO' },
  { campo: C.URGENCIA, comeca: ['URGENCIA', 'PRIORIDADE'], nome: 'URGÊNCIA' }
];
var NOMES_CAMPOS = [];
COLUNAS_BASE.forEach(function (d) { NOMES_CAMPOS[d.campo] = d.nome; });

var STATUS_VALIDOS = ['NÃO INICIADO', 'EM ANDAMENTO', 'CONCLUÍDO', 'NÃO APLICA'];
var CODIGO_STATUS = { 'NAO INICIADO': 0, 'CONCLUIDO': 1, 'EM ANDAMENTO': 2, 'NAO APLICA': 3 }; // coluna "."
var CAMPOS_CATEGORIA = [C.AREA, C.MACRO, C.PROCESSO, C.TIPO, C.LOJA, C.QUEM, C.CUSTO, C.STATUS, C.APOIO, C.URGENCIA];
var CAMPOS_MAIUSCULOS = [C.AREA, C.MACRO, C.PROCESSO, C.TIPO, C.LOJA, C.QUEM, C.STATUS, C.APOIO];
var CAMPOS_DATA = [C.INICIO, C.FIM]; // aceitam data ou texto (ex.: "STAND BY")
var CAMPOS_EDITAVEIS = [C.AREA, C.MACRO, C.PROCESSO, C.TIPO, C.LOJA, C.NOTA, C.OQUE, C.PORQUE, C.COMO, C.QUEM, C.CUSTO,
  C.STATUS, C.PCT, C.SITUACAO, C.OBS, C.APOIO, C.ONDE, C.FIM, C.INICIO, C.URGENCIA];

// =====================================================================
// NÍVEIS DE URGÊNCIA (coluna "URGÊNCIA" da BASE) — dizem a quem executa o que vem primeiro,
// independente do prazo:  1 CRÍTICA (fazer agora) · 2 ALTA (logo em seguida) · 3 MÉDIA (programar) · 4 BAIXA (pode aguardar)
// Vazio = sem urgência definida. A coluna é criada sozinha (no fim da BASE) quando alguém define a
// primeira urgência pelo portal ou ao rodar prepararPlanilha.
// =====================================================================
var URGENCIAS = ['CRÍTICA', 'ALTA', 'MÉDIA', 'BAIXA'];

// "Critica", "1 - CRÍTICA", "alta"... -> nome padrão; qualquer outro texto fica como está
function lerUrgencia_(x) {
  var s = semAcento_(x);
  if (!s) return '';
  if (s.indexOf('CRIT') !== -1 || s.indexOf('URGENT') !== -1) return 'CRÍTICA';
  if (s.indexOf('ALTA') !== -1) return 'ALTA';
  if (s.indexOf('MEDIA') !== -1) return 'MÉDIA';
  if (s.indexOf('BAIXA') !== -1) return 'BAIXA';
  return textoCelula_(x).replace(/\s+/g, ' ');
}

// Cria a coluna URGÊNCIA no fim da BASE (com a lista de opções) se ela ainda não existir.
function garantirColunaUrgencia_(aba) {
  if (mapaColunas_(aba)[C.URGENCIA] >= 0) return;
  var col = aba.getLastColumn() + 1;
  if (col > aba.getMaxColumns()) aba.insertColumnAfter(aba.getMaxColumns());
  aba.getRange(1, col).setValue('URGÊNCIA').setFontWeight('bold');
  var regra = SpreadsheetApp.newDataValidation().requireValueInList(URGENCIAS, true).setAllowInvalid(true).build();
  aba.getRange(2, col, Math.max(aba.getMaxRows() - 1, 1), 1).setDataValidation(regra);
}

// Devolve, para cada campo, a posição da coluna na planilha (0 = A) ou -1 se a coluna não existe.
function mapaColunas_(aba) {
  var nCol = Math.max(aba.getLastColumn(), 1);
  var titulos = aba.getRange(1, 1, 1, nCol).getValues()[0].map(semAcento_);
  var pos = [];
  for (var k = 0; k < N_CAMPOS; k++) pos.push(-1);
  var faltando = [];
  COLUNAS_BASE.forEach(function (def) {
    var achou = -1;
    for (var c = 0; c < titulos.length && achou === -1; c++) {
      if (pos.indexOf(c) !== -1) continue; // coluna já usada por outro campo
      var t = titulos[c];
      if (def.igual && def.igual.indexOf(t) !== -1) achou = c;
      else if (def.comeca) for (var i = 0; i < def.comeca.length; i++) if (t.indexOf(def.comeca[i]) === 0) { achou = c; break; }
    }
    pos[def.campo] = achou;
    if (achou === -1 && def.obrigatoria) faltando.push(def.nome);
  });
  if (faltando.length) throw new Error('Não achei na linha 1 da aba BASE a(s) coluna(s): ' + faltando.join(', ') + '.');
  return pos;
}

function lerPct_(x) {
  if (x === '' || x === null || x === undefined) return '';
  var n = (typeof x === 'number') ? x : parseFloat(x.toString().replace('%', '').replace(',', '.'));
  if (isNaN(n)) return '';
  if (typeof x === 'number' && n <= 1) n = n * 100; // célula em formato de porcentagem: 0,5 = 50%
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

// Data -> "aaaa-mm-dd". Texto "dd/mm/aaaa" válido -> "aaaa-mm-dd". Qualquer outro texto fica como está ("STAND BY", "-").
function dataOuTexto_(x) {
  if (x instanceof Date && !isNaN(x.getTime())) return Utilities.formatDate(x, fuso_(), 'yyyy-MM-dd');
  var texto = (x === null || x === undefined ? '' : x).toString().trim();
  var m = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m && Number(m[3]) >= 2000 && Number(m[3]) <= 2100 && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
    return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  return texto;
}

function textoCelula_(x) {
  if (x instanceof Date && !isNaN(x.getTime())) return Utilities.formatDate(x, fuso_(), 'dd/MM/yyyy HH:mm');
  return (x === null || x === undefined ? '' : x).toString().trim();
}

// Uma linha da planilha -> lista de valores enviada ao site
function normalizarLinha_(linha, pos) {
  var v = [];
  for (var k = 0; k < N_CAMPOS; k++) {
    var x = pos[k] >= 0 ? linha[pos[k]] : '';
    if (k === C.PCT) v.push(lerPct_(x));
    else if ((k === C.NOTA || k === C.CODIGO) && typeof x === 'number') v.push(x);
    else if (CAMPOS_DATA.indexOf(k) !== -1) v.push(dataOuTexto_(x));
    else if (k === C.URGENCIA) v.push(lerUrgencia_(x));
    else if (CAMPOS_CATEGORIA.indexOf(k) !== -1) v.push(textoCelula_(x).replace(/\s+/g, ' '));
    else v.push(textoCelula_(x));
  }
  return v;
}

// "Retrato" curto da linha: o site devolve esse código ao salvar e o servidor confere se a linha
// continua igual (se outra pessoa mexeu nela nesse meio tempo, o código muda e o salvamento é recusado).
function assinaturaLinha_(v) {
  var t = '';
  for (var i = 0; i < CAMPOS_EDITAVEIS.length; i++) t += '\u0001' + v[CAMPOS_EDITAVEIS[i]];
  var h = 2166136261;
  for (var j = 0; j < t.length; j++) { h ^= t.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36) + '.' + t.length.toString(36);
}

function lerBase_() {
  var aba = planilha_().getSheetByName(ABA_BASE);
  if (!aba) throw new Error("Aba 'BASE' não encontrada.");
  var pos = mapaColunas_(aba);
  var ultimaLinha = aba.getLastRow();
  var linhas = [];
  if (ultimaLinha >= 2) {
    var valores = aba.getRange(2, 1, ultimaLinha - 1, Math.max(aba.getLastColumn(), 1)).getValues();
    for (var i = 0; i < valores.length; i++) {
      var v = normalizarLinha_(valores[i], pos);
      // linha conta como ação se tiver loja, "o que", processo ou status preenchido
      if (v[C.LOJA] === '' && v[C.OQUE] === '' && v[C.PROCESSO] === '' && v[C.STATUS] === '') continue;
      linhas.push({ n: i + 2, v: v, s: assinaturaLinha_(v) });
    }
  }
  var colunas = pos.map(function (p) { return p >= 0; });
  colunas[C.URGENCIA] = true; // o campo sempre aparece: a coluna é criada quando a primeira urgência for definida
  return { aba: aba, pos: pos, linhas: linhas, colunas: colunas };
}

// As ações vão para o site "compactadas": cada texto diferente é enviado uma vez só (dic) e as linhas
// levam apenas a posição dele. Como os textos do 5W2H se repetem em várias lojas, o pacote fica bem
// menor e o portal abre mais rápido. Cada linha = [nº da linha na planilha, retrato, campo0, campo1, ...]
function compactarLinhas_(linhas) {
  var dic = [], mapa = {}, saida = [];
  for (var i = 0; i < linhas.length; i++) {
    var l = linhas[i], r = [l.n, l.s];
    for (var k = 0; k < N_CAMPOS; k++) {
      var x = l.v[k], chave = (typeof x === 'number' ? 'n' : 's') + x;
      var p = mapa[chave];
      if (p === undefined) { p = dic.length; dic.push(x); mapa[chave] = p; }
      r.push(p);
    }
    saida.push(r);
  }
  return { dic: dic, linhas: saida };
}

// =====================================================================
// EVOLUÇÃO — uma linha por dia na aba "EVOLUCAO 5W2H"
// A = DATA (aaaa-mm-dd) · B = TOTAL · C = NÃO INICIADO · D = EM ANDAMENTO · E = CONCLUÍDO · F = NÃO APLICA
// G = % MÉDIO COMPLETO · H = POR LOJA (uso do portal) · I = ATRASADAS
// =====================================================================
function classeStatus_(texto) {
  var s = semAcento_(texto);
  if (s.indexOf('CONCLU') === 0) return 2;
  if (s.indexOf('EM ANDAMENTO') === 0) return 1;
  if (s.indexOf('NAO APLICA') === 0) return 3;
  return 0; // não iniciado (ou vazio)
}

function abaEvolucao_(criar) {
  var aba = planilha_().getSheetByName(ABA_EVOLUCAO);
  if (!aba && criar) {
    aba = planilha_().insertSheet(ABA_EVOLUCAO);
    aba.getRange('A:A').setNumberFormat('@'); // data como texto, para a planilha não mexer nela
    aba.getRange('H:H').setNumberFormat('@');
    aba.getRange(1, 1, 1, 9).setValues([['DATA', 'TOTAL', 'NÃO INICIADO', 'EM ANDAMENTO', 'CONCLUÍDO', 'NÃO APLICA', '% MÉDIO COMPLETO', 'POR LOJA (uso do portal)', 'ATRASADAS']]).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

function resumoDoDia_(linhas) {
  var cont = [0, 0, 0, 0], somaPct = 0, nPct = 0, lojas = {}, atrasadas = 0, hoje = hojeIso_();
  linhas.forEach(function (l) {
    var k = classeStatus_(l.v[C.STATUS]);
    cont[k]++;
    if (k !== 3) { somaPct += (k === 2 ? 100 : Number(l.v[C.PCT]) || 0); nPct++; }
    if (k < 2 && /^\d{4}-\d{2}-\d{2}$/.test(l.v[C.FIM]) && l.v[C.FIM] < hoje) atrasadas++;
    var loja = l.v[C.LOJA] || '(SEM LOJA)';
    if (!lojas[loja]) lojas[loja] = [0, 0, 0, 0];
    lojas[loja][k]++;
  });
  return [hoje, linhas.length, cont[0], cont[1], cont[2], cont[3], nPct ? Math.round(somaPct / nPct * 10) / 10 : 0, JSON.stringify(lojas), atrasadas];
}

// Anota o retrato do dia. Só mexe na planilha quando os números mudaram desde a última anotação
// (o controle fica em memória por 6 horas), para a abertura do portal não ficar lenta.
// jaTravado = true quando quem chama já segurou a trava de gravação.
function anotarEvolucao_(linhas, jaTravado) {
  try {
    var nova = resumoDoDia_(linhas);
    var marca = nova.join('|');
    var cache = CacheService.getScriptCache();
    if (cache.get('evolucao_ultima') === marca) return;

    var trava = null;
    if (!jaTravado) {
      trava = LockService.getScriptLock();
      if (!trava.tryLock(3000)) return; // outra pessoa está gravando agora: fica para a próxima
    }
    try {
      var aba = abaEvolucao_(true);
      if (!aba.getRange(1, 9).getValue()) aba.getRange(1, 9).setValue('ATRASADAS').setFontWeight('bold');
      var ultima = aba.getLastRow();
      var linhaDestino = ultima + 1;
      if (ultima >= 2 && aba.getRange(ultima, 1).getDisplayValue() === nova[0]) linhaDestino = ultima; // já existe a linha de hoje
      aba.getRange(linhaDestino, 1, 1, 9).setValues([nova]);
      try { cache.put('evolucao_ultima', marca, 21600); } catch (erro) {}
    } finally {
      if (trava) trava.releaseLock();
    }
  } catch (erro) {
    Logger.log('Evolução não registrada: ' + erro.message);
  }
}

function lerEvolucao_() {
  var aba = abaEvolucao_(false);
  if (!aba || aba.getLastRow() < 2) return [];
  var n = aba.getLastRow() - 1;
  var dados = aba.getRange(2, 1, n, 9).getDisplayValues();
  var saida = [];
  var num = function (t) { return Number(String(t).replace(',', '.')) || 0; };
  dados.forEach(function (d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d[0])) return;
    var lojas = {};
    try { lojas = JSON.parse(d[7] || '{}'); } catch (erro) {}
    saida.push({ d: d[0], t: num(d[1]), c: [num(d[2]), num(d[3]), num(d[4]), num(d[5])], pm: num(d[6]), lojas: lojas, a: d[8] === '' ? null : num(d[8]) });
  });
  return saida.slice(-200);
}

// =====================================================================
// REGISTRO DE ALTERAÇÕES — aba "ALTERACOES 5W2H"
// A = DATA/HORA · B = USUÁRIO · C = TIPO · D = LINHA · E = LOJA · F = PROCESSO · G = CAMPO · H = ANTES · I = DEPOIS · J = O QUE
// =====================================================================
var N_COL_LOG = 10;

function abaAlteracoes_(criar) {
  var aba = planilha_().getSheetByName(ABA_ALTERACOES);
  if (!aba && criar) {
    aba = planilha_().insertSheet(ABA_ALTERACOES);
    aba.getRange(1, 1, 1, N_COL_LOG).setValues([['DATA/HORA', 'USUÁRIO', 'TIPO', 'LINHA', 'LOJA', 'PROCESSO', 'CAMPO', 'ANTES', 'DEPOIS', 'O QUE']]).setFontWeight('bold');
    aba.getRange('A:A').setNumberFormat('@');
    aba.setFrozenRows(1);
  }
  return aba;
}

function gravarAlteracoes_(registros) {
  if (!registros.length) return;
  var aba = abaAlteracoes_(true);
  if (!aba.getRange(1, N_COL_LOG).getValue()) aba.getRange(1, N_COL_LOG).setValue('O QUE').setFontWeight('bold'); // abas criadas antes desta versão
  aba.getRange(aba.getLastRow() + 1, 1, registros.length, N_COL_LOG).setValues(registros);
}

function lerLog_(ultimas) {
  var aba = abaAlteracoes_(false);
  if (!aba || aba.getLastRow() < 2) return [];
  var total = aba.getLastRow() - 1;
  var n = ultimas ? Math.min(total, ultimas) : total;
  return aba.getRange(aba.getLastRow() - n + 1, 1, n, N_COL_LOG).getDisplayValues();
}

function lerAlteracoes_() {
  var corta = function (t) { t = String(t); return t.length > 220 ? t.substring(0, 220) + '…' : t; };
  return lerLog_(150).reverse().map(function (d) {
    return { quando: d[0], quem: nomeExibicao_(d[1]), tipo: d[2], linha: d[3], loja: d[4], processo: d[5], campo: d[6], antes: corta(d[7]), depois: corta(d[8]) };
  });
}

// identificação curta da ação, gravada no registro para o histórico e os relatórios acharem a ação certa
function chaveOQue_(texto) { return String(texto === null || texto === undefined ? '' : texto).replace(/\s+/g, ' ').trim().substring(0, 80); }

// valor como aparece para quem lê o registro: data em dd/mm/aaaa e % com o sinal
function paraLog_(campo, valor) {
  var t = String(valor === null || valor === undefined ? '' : valor);
  if (CAMPOS_DATA.indexOf(campo) !== -1 && /^\d{4}-\d{2}-\d{2}$/.test(t)) return t.substring(8, 10) + '/' + t.substring(5, 7) + '/' + t.substring(0, 4);
  if (campo === C.PCT && t !== '') return t.replace('.', ',') + '%';
  return t.length > 1000 ? t.substring(0, 1000) + '…' : t;
}

// =====================================================================
// 2. DADOS PARA O SITE
// =====================================================================
function montarDados_(linhaLogin, base) {
  var pacote = compactarLinhas_(base.linhas);
  return {
    sucesso: true,
    podeEditar: podeEditar_(linhaLogin),
    diretoria: ehDiretoria_(linhaLogin.hierarquia),
    hierarquia: linhaLogin.hierarquia,
    dic: pacote.dic,
    linhas: pacote.linhas,
    colunas: base.colunas, // quais campos existem na planilha (o site esconde os que não existem)
    evolucao: lerEvolucao_(),
    alteracoes: lerAlteracoes_(),
    hoje: hojeIso_(),
    versao: VERSAO_SERVIDOR
  };
}

function carregarDados_(linhaLogin) {
  var base = lerBase_();
  anotarEvolucao_(base.linhas, false);
  return montarDados_(linhaLogin, base);
}

function getDados(passe) {
  var login = exigirSessao_(passe);
  if (!login) return RESPOSTA_EXPIRADA;
  return carregarDados_(login);
}

// =====================================================================
// 3. EDIÇÃO (Diretoria e quem ela liberou)
// =====================================================================
function exigirEditor_(passe) {
  var login = exigirSessao_(passe);
  if (!login) return { erro: RESPOSTA_EXPIRADA };
  if (!podeEditar_(login)) return { erro: { sucesso: false, mensagem: 'Seu perfil só permite consulta.' } };
  return { login: login };
}

// Confere e arruma o valor que veio do site. Devolve { ok, valor (como o site enxerga), celula (para gravar) }
function prepararValor_(campo, bruto) {
  var texto = (bruto === null || bruto === undefined ? '' : bruto).toString();
  if (texto.length > 5000) return { ok: false, motivo: 'Texto muito longo em ' + NOMES_CAMPOS[campo] + '.' };

  if (campo === C.PCT) {
    if (texto.trim() === '') return { ok: true, valor: '', celula: '' };
    var p = parseFloat(texto.replace(',', '.'));
    if (isNaN(p) || p < 0 || p > 100) return { ok: false, motivo: 'O % completo precisa ficar entre 0 e 100.' };
    p = Math.round(p * 10) / 10;
    return { ok: true, valor: p, celula: p / 100, formato: '0%' };
  }
  if (CAMPOS_DATA.indexOf(campo) !== -1) {
    var d = texto.trim();
    if (d === '') return { ok: true, valor: '', celula: '' };
    var comoData = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dataOuTexto_(d); // "15/11/2026" digitado como texto também vira data
    var m = comoData.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return { ok: true, valor: comoData, celula: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0), formato: 'dd/MM/yyyy' };
    d = d.toUpperCase(); // texto livre: "STAND BY", "-"
    return { ok: true, valor: d, celula: textoSeguro_(d), formato: '@' };
  }
  if (campo === C.URGENCIA) {
    var u = lerUrgencia_(texto);
    if (u !== '' && URGENCIAS.indexOf(u) === -1) return { ok: false, motivo: 'Urgência inválida.' };
    return { ok: true, valor: u, celula: u };
  }
  if (campo === C.NOTA) {
    var t = texto.trim().replace(',', '.');
    if (t !== '' && !isNaN(Number(t))) return { ok: true, valor: Number(t), celula: Number(t) };
    return { ok: true, valor: texto.trim(), celula: textoSeguro_(texto.trim()) };
  }
  var limpo = texto.trim();
  if (CAMPOS_CATEGORIA.indexOf(campo) !== -1) limpo = limpo.replace(/\s+/g, ' ');
  if (CAMPOS_MAIUSCULOS.indexOf(campo) !== -1) limpo = limpo.toUpperCase();
  if (campo === C.STATUS && STATUS_VALIDOS.indexOf(limpo) === -1) return { ok: false, motivo: 'Status inválido.' };
  if (campo === C.TIPO && limpo !== '' && limpo !== 'HARD' && limpo !== 'SOFT') return { ok: false, motivo: 'A ação precisa ser HARD ou SOFT.' };
  return { ok: true, valor: limpo, celula: textoSeguro_(limpo) };
}

// texto começando com = + - @ é gravado como texto, nunca como fórmula
function textoSeguro_(texto) { return /^[=+\-@]/.test(texto) ? "'" + texto : texto; }

// campos = { numeroDoCampo: valor }. Só aceita campo editável e que exista como coluna na planilha.
function prepararAlteracoes_(campos, pos) {
  var lista = [];
  for (var chave in campos) {
    var campo = Number(chave);
    if (CAMPOS_EDITAVEIS.indexOf(campo) === -1) return { erro: 'Campo não pode ser alterado.' };
    if (pos[campo] < 0) return { erro: 'A coluna "' + NOMES_CAMPOS[campo] + '" não existe na aba BASE.' };
    var p = prepararValor_(campo, campos[chave]);
    if (!p.ok) return { erro: p.motivo };
    p.campo = campo;
    lista.push(p);
  }
  // ação concluída fica com 100% (a não ser que o % tenha sido informado junto)
  var status = null, temPct = false;
  lista.forEach(function (p) { if (p.campo === C.STATUS) status = p.valor; if (p.campo === C.PCT) temPct = true; });
  if (status === 'CONCLUÍDO' && !temPct && pos[C.PCT] >= 0) {
    var cem = prepararValor_(C.PCT, '100');
    cem.campo = C.PCT;
    lista.push(cem);
  }
  return { lista: lista };
}

function letraColuna_(c) { // 0 -> A, 25 -> Z, 26 -> AA
  var s = '';
  c++;
  while (c > 0) { s = String.fromCharCode(65 + (c - 1) % 26) + s; c = Math.floor((c - 1) / 26); }
  return s;
}

// Grava o MESMO valor em várias linhas de uma coluna com uma única chamada à planilha
// (linhas vizinhas viram um intervalo só: P5:P12). É o que deixa a edição em lote rápida.
function gravarEmLote_(aba, linhas, coluna0, valor, formato) {
  if (!linhas.length || coluna0 < 0) return;
  var letra = letraColuna_(coluna0);
  var ordenadas = linhas.slice().sort(function (a, b) { return a - b; });
  var faixas = [], ini = ordenadas[0], fim = ordenadas[0];
  for (var i = 1; i <= ordenadas.length; i++) {
    if (i < ordenadas.length && ordenadas[i] === fim + 1) { fim = ordenadas[i]; continue; }
    faixas.push(ini === fim ? letra + ini : letra + ini + ':' + letra + fim);
    if (i < ordenadas.length) { ini = ordenadas[i]; fim = ordenadas[i]; }
  }
  var lista = aba.getRangeList(faixas);
  if (formato && valor !== '') lista.setNumberFormat(formato);
  lista.setValue(valor);
}

// Das linhas pedidas, quais NÃO têm fórmula na coluna (lê a coluna uma vez só)
function linhasSemFormula_(aba, coluna0, linhas) {
  var min = Math.min.apply(null, linhas), max = Math.max.apply(null, linhas);
  var formulas = aba.getRange(min, coluna0 + 1, max - min + 1, 1).getFormulas();
  return linhas.filter(function (n) { return !formulas[n - min][0]; });
}

var MSG_OCUPADA = 'A planilha está ocupada. Tente de novo em instantes.';
var MSG_CONFLITO = 'A planilha foi alterada por outra pessoa. Os dados foram atualizados; confira e tente de novo.';

// SALVAR: itens = [{ n: linha da planilha, s: retrato que o site tinha }] · campos = { campo: novoValor }
// Serve para uma ação ou para várias de uma vez (edição em lote).
function salvarAcoes(passe, itens, campos) {
  var acesso = exigirEditor_(passe);
  if (acesso.erro) return acesso.erro;
  if (!itens || !itens.length || itens.length > 800) return { sucesso: false, mensagem: 'Selecione de 1 a 800 ações.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(25000); } catch (erro) { return { sucesso: false, mensagem: MSG_OCUPADA }; }
  try {
    if (campos && campos[C.URGENCIA] !== undefined) garantirColunaUrgencia_(planilha_().getSheetByName(ABA_BASE));
    var base = lerBase_();
    var prep = prepararAlteracoes_(campos || {}, base.pos);
    if (prep.erro) return { sucesso: false, mensagem: prep.erro };
    if (!prep.lista.length) return { sucesso: false, mensagem: 'Nada para alterar.' };

    var porLinha = {};
    base.linhas.forEach(function (l) { porLinha[l.n] = l; });

    // confere se ninguém mexeu nessas linhas depois que o site as carregou
    for (var i = 0; i < itens.length; i++) {
      var atual = porLinha[itens[i].n];
      if (!atual || atual.s !== String(itens[i].s)) {
        return { sucesso: false, conflito: true, mensagem: MSG_CONFLITO, dados: montarDados_(acesso.login, base) };
      }
    }

    var quando = agoraTexto_(), usuario = acesso.login.nome, registros = [], mudadas = {};
    prep.lista.forEach(function (p) {
      var linhas = [];
      itens.forEach(function (item) {
        var a = porLinha[item.n];
        if (String(a.v[p.campo]) === String(p.valor)) return;
        linhas.push(item.n);
        registros.push([quando, usuario, 'EDIÇÃO', item.n, a.v[C.LOJA], a.v[C.PROCESSO], NOMES_CAMPOS[p.campo],
          textoSeguro_(paraLog_(p.campo, a.v[p.campo])), textoSeguro_(paraLog_(p.campo, p.valor)), textoSeguro_(chaveOQue_(a.v[C.OQUE]))]);
        a.v[p.campo] = p.valor;
        mudadas[item.n] = true;
      });
      if (!linhas.length) return;
      gravarEmLote_(base.aba, linhas, base.pos[p.campo], p.celula, p.formato);

      // coluna "." acompanha o status (se existir e não for fórmula)
      if (p.campo === C.STATUS && base.pos[C.CODIGO] >= 0) {
        var cod = CODIGO_STATUS[semAcento_(p.valor)];
        if (cod !== undefined) {
          var livres = linhasSemFormula_(base.aba, base.pos[C.CODIGO], linhas);
          gravarEmLote_(base.aba, livres, base.pos[C.CODIGO], cod);
          livres.forEach(function (n) { porLinha[n].v[C.CODIGO] = cod; });
        }
      }
    });

    // carimbo: quando e quem alterou por último (só nas colunas que existirem)
    var alteradas = Object.keys(mudadas).map(Number);
    if (alteradas.length) {
      gravarEmLote_(base.aba, alteradas, base.pos[C.ATUALIZADO_EM], quando.substring(0, 16), '@');
      gravarEmLote_(base.aba, alteradas, base.pos[C.ATUALIZADO_POR], usuario);
      alteradas.forEach(function (n) {
        var l = porLinha[n];
        if (base.pos[C.ATUALIZADO_EM] >= 0) l.v[C.ATUALIZADO_EM] = quando.substring(0, 16);
        if (base.pos[C.ATUALIZADO_POR] >= 0) l.v[C.ATUALIZADO_POR] = usuario;
        l.s = assinaturaLinha_(l.v);
      });
    }

    gravarAlteracoes_(registros);
    anotarEvolucao_(base.linhas, true);
    return { sucesso: true, mensagem: alteradas.length + (alteradas.length === 1 ? ' ação atualizada.' : ' ações atualizadas.'), dados: montarDados_(acesso.login, base) };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível salvar: ' + erro.message };
  } finally {
    trava.releaseLock();
  }
}

// NOVA AÇÃO: campos = { campo: valor } · lojas = lista de lojas (cria uma linha para cada)
function criarAcoes(passe, campos, lojas) {
  var acesso = exigirEditor_(passe);
  if (acesso.erro) return acesso.erro;

  var listaLojas = [];
  (lojas || []).forEach(function (l) {
    var p = prepararValor_(C.LOJA, l);
    if (p.ok && p.valor && listaLojas.indexOf(p.valor) === -1) listaLojas.push(p.valor);
  });
  if (!listaLojas.length) return { sucesso: false, mensagem: 'Escolha pelo menos uma loja.' };
  if (listaLojas.length > 60) return { sucesso: false, mensagem: 'Lojas demais de uma vez.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(25000); } catch (erro) { return { sucesso: false, mensagem: MSG_OCUPADA }; }
  try {
    campos = campos || {};
    if (campos[C.URGENCIA] !== undefined && String(campos[C.URGENCIA]).trim() !== '') garantirColunaUrgencia_(planilha_().getSheetByName(ABA_BASE));
    else delete campos[C.URGENCIA];
    var base = lerBase_();
    delete campos[C.LOJA];
    var prep = prepararAlteracoes_(campos, base.pos);
    if (prep.erro) return { sucesso: false, mensagem: prep.erro };

    var oQue = '', processo = '', status = null;
    prep.lista.forEach(function (p) {
      if (p.campo === C.OQUE) oQue = p.valor;
      if (p.campo === C.PROCESSO) processo = p.valor;
      if (p.campo === C.STATUS) status = p.valor;
    });
    if (!oQue) return { sucesso: false, mensagem: 'Preencha "O que".' };
    if (status === null) { status = 'NÃO INICIADO'; prep.lista.push({ campo: C.STATUS, valor: status, celula: status }); }

    // lojas que já têm esta mesma ação não recebem outra igual
    var existentes = {};
    base.linhas.forEach(function (l) { if (semAcento_(l.v[C.OQUE]) === semAcento_(oQue)) existentes[l.v[C.LOJA]] = true; });
    var repetidas = listaLojas.filter(function (l) { return existentes[l]; });
    listaLojas = listaLojas.filter(function (l) { return !existentes[l]; });
    if (!listaLojas.length) return { sucesso: false, mensagem: 'Esta ação já existe em todas as lojas escolhidas.' };

    var aba = base.aba, n = listaLojas.length, quando = agoraTexto_(), usuario = acesso.login.nome;
    var primeira = aba.getLastRow() + 1;
    if (primeira + n - 1 > aba.getMaxRows()) aba.insertRowsAfter(aba.getMaxRows(), primeira + n - 1 - aba.getMaxRows());
    var nCol = Math.max(aba.getLastColumn(), 1);
    if (primeira > 2) { // mesma aparência e listas da última linha
      var modelo = aba.getRange(primeira - 1, 1, 1, nCol), bloco = aba.getRange(primeira, 1, n, nCol);
      modelo.copyTo(bloco, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      modelo.copyTo(bloco, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    }

    // uma gravação por coluna (e não uma por célula): criar em 26 lojas leva o mesmo tempo que em uma
    var coluna = function (campo) { return aba.getRange(primeira, base.pos[campo] + 1, n, 1); };
    coluna(C.LOJA).setValues(listaLojas.map(function (l) { return [textoSeguro_(l)]; }));
    prep.lista.forEach(function (p) {
      var faixa = coluna(p.campo);
      if (p.formato && p.celula !== '') faixa.setNumberFormat(p.formato);
      faixa.setValue(p.celula);
    });
    if (base.pos[C.CODIGO] >= 0 && CODIGO_STATUS[semAcento_(status)] !== undefined) coluna(C.CODIGO).setValue(CODIGO_STATUS[semAcento_(status)]);
    if (base.pos[C.ATUALIZADO_EM] >= 0) coluna(C.ATUALIZADO_EM).setNumberFormat('@').setValue(quando.substring(0, 16));
    if (base.pos[C.ATUALIZADO_POR] >= 0) coluna(C.ATUALIZADO_POR).setValue(usuario);

    gravarAlteracoes_(listaLojas.map(function (loja, i) {
      return [quando, usuario, 'NOVA AÇÃO', primeira + i, loja, processo, 'O QUE', '', textoSeguro_(paraLog_(C.OQUE, oQue)), textoSeguro_(chaveOQue_(oQue))];
    }));
    SpreadsheetApp.flush();
    var nova = lerBase_();
    anotarEvolucao_(nova.linhas, true);
    return { sucesso: true, dados: montarDados_(acesso.login, nova),
      mensagem: n + (n === 1 ? ' ação criada.' : ' ações criadas.') + (repetidas.length ? ' ' + repetidas.length + (repetidas.length === 1 ? ' loja já tinha' : ' lojas já tinham') + ' esta ação e ficou de fora.' : '') };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível criar: ' + erro.message };
  } finally {
    trava.releaseLock();
  }
}

// EXCLUIR: o conteúdo inteiro da linha fica guardado na aba ALTERACOES 5W2H (coluna ANTES)
function excluirAcoes(passe, itens) {
  var acesso = exigirEditor_(passe);
  if (acesso.erro) return acesso.erro;
  if (!itens || !itens.length || itens.length > 400) return { sucesso: false, mensagem: 'Selecione de 1 a 400 ações.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(25000); } catch (erro) { return { sucesso: false, mensagem: MSG_OCUPADA }; }
  try {
    var base = lerBase_();
    var porLinha = {};
    base.linhas.forEach(function (l) { porLinha[l.n] = l; });
    for (var i = 0; i < itens.length; i++) {
      var atual = porLinha[itens[i].n];
      if (!atual || atual.s !== String(itens[i].s)) {
        return { sucesso: false, conflito: true, mensagem: MSG_CONFLITO, dados: montarDados_(acesso.login, base) };
      }
    }

    var quando = agoraTexto_(), registros = [];
    var numeros = itens.map(function (it) { return Number(it.n); }).sort(function (a, b) { return b - a; }); // de baixo para cima
    numeros.forEach(function (n) {
      var v = porLinha[n].v, guardado = {};
      COLUNAS_BASE.forEach(function (d) { if (v[d.campo] !== '') guardado[d.nome] = v[d.campo]; });
      registros.push([quando, acesso.login.nome, 'EXCLUSÃO', n, v[C.LOJA], v[C.PROCESSO], 'LINHA INTEIRA', textoSeguro_(JSON.stringify(guardado).substring(0, 45000)), '', textoSeguro_(chaveOQue_(v[C.OQUE]))]);
      base.aba.deleteRow(n);
    });

    gravarAlteracoes_(registros);
    SpreadsheetApp.flush();
    var nova = lerBase_();
    anotarEvolucao_(nova.linhas, true);
    return { sucesso: true, mensagem: numeros.length + (numeros.length === 1 ? ' ação excluída.' : ' ações excluídas.'), dados: montarDados_(acesso.login, nova) };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível excluir: ' + erro.message };
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// 4. RELATÓRIOS — lidos do registro de alterações (aba ALTERACOES 5W2H)
// =====================================================================

// "12/11/2026 09:30:00" -> { d: "2026-11-12", h: "09:30" }
function quandoDoLog_(texto) {
  var m = String(texto).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?/);
  return m ? { d: m[3] + '-' + m[2] + '-' + m[1], h: m[4] || '' } : null;
}

// Tudo o que aconteceu no período (de/ate em aaaa-mm-dd). Cada evento:
//   d = dia · h = hora · u = quem · l = loja · p = processo · o = ação · c = campo
//   t = C concluída · I iniciada (passou a "em andamento") · R reaberta · S outra mudança de status
//       N nova ação · X excluída · E demais edições
function getRelatorio(passe, de, ate) {
  var login = exigirSessao_(passe);
  if (!login) return RESPOSTA_EXPIRADA;
  var iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(de) || !iso.test(ate) || de > ate) return { sucesso: false, mensagem: 'Período inválido.' };

  // o registro está em ordem de data: lê as últimas 4.000 linhas e só busca tudo se o período pedir mais
  var log = lerLog_(4000);
  if (log.length === 4000) { var primeira = quandoDoLog_(log[0][0]); if (!primeira || primeira.d >= de) log = lerLog_(0); }
  var eventos = [];
  log.forEach(function (r) {
    var q = quandoDoLog_(r[0]);
    if (!q || q.d < de || q.d > ate) return;
    var tipo = semAcento_(r[2]), t;
    if (tipo.indexOf('NOVA') === 0) t = 'N';
    else if (tipo.indexOf('EXCLUS') === 0) t = 'X';
    else if (tipo.indexOf('EDIC') === 0) {
      if (semAcento_(r[6]) === 'STATUS') {
        var antes = classeStatus_(r[7]), depois = classeStatus_(r[8]);
        t = depois === 2 ? 'C' : antes === 2 ? 'R' : depois === 1 ? 'I' : 'S';
      } else t = 'E';
    } else return; // permissões e outros registros não entram
    eventos.push({ d: q.d, h: q.h, u: nomeExibicao_(r[1]), t: t, l: r[4], p: r[5], o: r[9] || '', c: t === 'E' ? r[6] : '' });
  });
  return { sucesso: true, de: de, ate: ate, eventos: eventos.slice(-5000) };
}

// Histórico de uma ação: registros com a mesma loja, o mesmo processo e a mesma ação
// (registros antigos, gravados sem a coluna "O QUE", entram pela loja e pelo processo).
function getHistoricoAcao(passe, loja, processo, oQue) {
  var login = exigirSessao_(passe);
  if (!login) return RESPOSTA_EXPIRADA;
  var l = semAcento_(loja), p = semAcento_(processo), o = semAcento_(chaveOQue_(oQue));
  var itens = [];
  lerLog_(8000).forEach(function (r) {
    if (semAcento_(r[4]) !== l || semAcento_(r[5]) !== p) return;
    if (r[9] && semAcento_(r[9]) !== o) return;
    var tipo = semAcento_(r[2]);
    if (tipo.indexOf('EDIC') !== 0 && tipo.indexOf('NOVA') !== 0) return;
    var corta = function (t) { t = String(t); return t.length > 300 ? t.substring(0, 300) + '…' : t; };
    itens.push({ quando: String(r[0]).substring(0, 16), quem: nomeExibicao_(r[1]), tipo: r[2], campo: r[6], antes: corta(r[7]), depois: corta(r[8]) });
  });
  return { sucesso: true, itens: itens.reverse().slice(0, 60) };
}

// =====================================================================
// 5. PERMISSÕES (só DIRETORIA): quem pode editar além da Diretoria
// =====================================================================
function exigirDiretoria_(passe) {
  var login = exigirSessao_(passe);
  if (!login) return { erro: RESPOSTA_EXPIRADA };
  if (!ehDiretoria_(login.hierarquia)) return { erro: { sucesso: false, mensagem: 'Só a Diretoria e o ADM podem mudar permissões.' } };
  return { login: login };
}

function montarPermissoes_() {
  var abaLogin = planilha_().getSheetByName(ABA_LOGIN);
  var dados = abaLogin ? abaLogin.getDataRange().getValues() : [];
  var registro = {};
  var ed = abaEditores_().getDataRange().getDisplayValues();
  for (var i = 1; i < ed.length; i++) {
    if (ed[i][0]) registro[normalizarUsuario(ed[i][0])] = { pode: semAcento_(ed[i][1]) === 'SIM', por: ed[i][2], data: ed[i][3] };
  }
  var usuarios = [], vistos = {};
  for (var j = 1; j < dados.length; j++) {
    var login = dados[j][COL_LOGIN_USUARIO] ? dados[j][COL_LOGIN_USUARIO].toString().trim() : '';
    var chave = normalizarUsuario(login);
    if (!login || vistos[chave]) continue;
    vistos[chave] = true;
    var h = semAcento_(dados[j][COL_LOGIN_HIERARQUIA]);
    if (semAcesso_(h)) continue; // quem não entra no portal não aparece
    var r = registro[chave] || {};
    usuarios.push({ login: login, nome: nomeExibicao_(login), hierarquia: h, diretoria: ehDiretoria_(h), liberado: !!r.pode,
      por: r.por ? (/@/.test(r.por) ? nomeExibicao_(r.por) : r.por) : '', data: r.data || '' });
  }
  // usuários externos que entram neste projeto (sempre só consulta)
  var idProjeto = idDesteProjeto_();
  lerExternos_().forEach(function (e) {
    var chaveE = normalizarUsuario(e.u);
    if (vistos[chaveE] || !e.a || !idProjeto || e.p.indexOf(idProjeto) === -1) return;
    vistos[chaveE] = true;
    usuarios.push({ login: e.u, nome: nomeDaPessoa_({ nome: e.u, nomePessoa: e.n }), hierarquia: HIERARQUIA_EXTERNO, externo: true, diretoria: false, liberado: false, por: '', data: '' });
  });
  return { sucesso: true, usuarios: usuarios };
}

function getPermissoes(passe) {
  var acesso = exigirDiretoria_(passe);
  if (acesso.erro) return acesso.erro;
  return montarPermissoes_();
}

// liberar = true (pode editar) ou false (só vê)
function definirPermissao(passe, usuario, liberar) {
  var acesso = exigirDiretoria_(passe);
  if (acesso.erro) return acesso.erro;
  var alvo = buscarUsuarioLogin_(usuario);
  if (!alvo) return { sucesso: false, mensagem: 'Usuário não encontrado na aba LOGIN.' };
  if (alvo.externo) return { sucesso: false, mensagem: 'Usuário externo só consulta neste projeto.' };
  if (ehDiretoria_(alvo.hierarquia)) return { sucesso: false, mensagem: 'Diretoria e ADM já podem editar sempre.' };
  if (semAcesso_(alvo.hierarquia)) return { sucesso: false, mensagem: 'Este usuário está como SEM ACESSO na aba LOGIN.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (erro) { return { sucesso: false, mensagem: MSG_OCUPADA }; }
  try {
    var aba = abaEditores_();
    var dados = aba.getDataRange().getValues();
    var busca = normalizarUsuario(alvo.nome), linha = 0, antes = 'NÃO';
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][0] && normalizarUsuario(dados[i][0]) === busca) { linha = i + 1; antes = semAcento_(dados[i][1]) === 'SIM' ? 'SIM' : 'NÃO'; break; }
    }
    var novo = liberar ? 'SIM' : 'NÃO';
    var valores = [[alvo.nome, novo, acesso.login.nome, agoraTexto_()]];
    if (linha) aba.getRange(linha, 1, 1, 4).setValues(valores);
    else aba.getRange(aba.getLastRow() + 1, 1, 1, 4).setValues(valores);
    if (antes !== novo) gravarAlteracoes_([[agoraTexto_(), acesso.login.nome, 'PERMISSÃO', '', '', '', 'PODE EDITAR · ' + alvo.nome, antes, novo, '']]);
    editoresMemoria_ = null;
    CacheService.getScriptCache().remove('editores_5w2h'); // este projeto gravou: a memória rápida é descartada
    var resposta = montarPermissoes_();
    resposta.mensagem = nomeExibicao_(alvo.nome) + (liberar ? ' agora pode editar.' : ' agora só consulta.');
    return resposta;
  } finally {
    trava.releaseLock();
  }
}

// =====================================================================
// FERRAMENTAS (rode no editor: escolha a função e clique em Executar)
// =====================================================================

// Rode depois de colar o código ou de mexer nas colunas: autoriza o acesso, cria as abas do portal
// e mostra no log em qual coluna o portal achou cada campo.
function prepararPlanilha() {
  ['login_5w2h', 'externos_5w2h', 'editores_5w2h', 'login_importado_5w2h'].forEach(function (k) { CacheService.getScriptCache().remove(k); });
  abaEditores_(); // cria a aba EDITORES 5W2H (já com quem está em EDITORES_INICIAIS)
  garantirColunaUrgencia_(planilha_().getSheetByName(ABA_BASE));
  var base = lerBase_();
  CacheService.getScriptCache().remove('evolucao_ultima');
  anotarEvolucao_(base.linhas, false);
  abaAlteracoes_(true);
  Logger.log('BASE: ' + base.linhas.length + ' ações lidas.');
  conferirColunas();
  conferirAbaLogin();
  conferirExternos();
}

// Mostra em qual coluna da BASE o portal achou cada campo (e quais não achou).
function conferirColunas() {
  var aba = planilha_().getSheetByName(ABA_BASE);
  if (!aba) { Logger.log("Aba 'BASE' não encontrada."); return; }
  var pos = mapaColunas_(aba);
  var titulos = aba.getRange(1, 1, 1, Math.max(aba.getLastColumn(), 1)).getValues()[0];
  COLUNAS_BASE.forEach(function (d) {
    Logger.log(pos[d.campo] >= 0 ? 'OK: ' + d.nome + '  ->  coluna ' + letraColuna_(pos[d.campo]) + ' ("' + String(titulos[pos[d.campo]]).replace(/\s+/g, ' ') + '")'
                                 : '— ' + d.nome + '  ->  não existe na planilha (o portal esconde esse campo)');
  });
  for (var c = 0; c < titulos.length; c++) {
    if (pos.indexOf(c) === -1 && String(titulos[c]).trim() !== '') Logger.log('ATENCAO: Coluna ' + letraColuna_(c) + ' ("' + titulos[c] + '") não é usada pelo portal.');
  }
  // datas de Fim que não são data de verdade (o portal mostra como texto e não conta como atrasada)
  var base = lerBase_(), estranhas = {};
  base.linhas.forEach(function (l) {
    var f = l.v[C.FIM];
    if (f !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(f)) estranhas[f] = (estranhas[f] || 0) + 1;
  });
  for (var t in estranhas) Logger.log('ℹ FIM em texto: "' + t + '" em ' + estranhas[t] + ' ação(ões).');
}

// Mostra quem entra, quem edita e quem está bloqueado (não mostra senhas).
function conferirAbaLogin() {
  var aba = planilha_().getSheetByName(ABA_LOGIN);
  if (!aba) { Logger.log("Aba 'LOGIN' não encontrada."); return; }
  var dados = aba.getDataRange().getValues();
  Logger.log(loginImportado_() ? 'Aba LOGIN é importada de outra planilha: o portal só lê (troca de senha é feita na planilha de origem).'
                               : 'Aba LOGIN é própria desta planilha.');
  CacheService.getScriptCache().remove('fotos_organograma');
  var fotos = lerFotosOrganograma_();
  Logger.log(fotos.length + ' foto(s) na pasta de fotos.');
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][COL_LOGIN_USUARIO]) continue;
    var h = semAcento_(dados[i][COL_LOGIN_HIERARQUIA]);
    var senha = dados[i][COL_LOGIN_SENHA] ? dados[i][COL_LOGIN_SENHA].toString().trim() : '';
    var nome = nomeExibicao_(dados[i][COL_LOGIN_USUARIO]);
    Logger.log('Linha ' + (i + 1) + ' · ' + dados[i][COL_LOGIN_USUARIO] + ' · ' + (h || '(sem hierarquia)') + ' · ' +
      (semAcesso_(h) ? 'NÃO ENTRA' : ehDiretoria_(h) ? 'VÊ E EDITA (' + h + ')' : podeEditar_({ nome: dados[i][COL_LOGIN_USUARIO], hierarquia: h }) ? 'VÊ E EDITA (LIBERADO)' : 'SÓ VÊ') + ' · senha ' +
      (!senha ? 'VAZIA' : pareceHash_(senha) ? 'em hash' : 'EM TEXTO (ainda não convertida)') +
      ' · ' + (semAcesso_(h) ? '' : fotoDoUsuario_(nome) ? 'com foto' : 'sem foto (procurei por "' + nome + '")'));
  }
}

// Rode no editor: lista os usuários externos e diz, para cada um, se entra neste projeto e por quê.
function conferirExternos() {
  var id = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (id || '(não encontrado — confira LINK_DESTE_PROJETO)'));
  var aba = null;
  try { aba = SpreadsheetApp.openById(PLANILHA_LOGIN_ID).getSheetByName(ABA_EXTERNOS); }
  catch (erro) { Logger.log('ERRO: Não consegui abrir a planilha central de login: ' + erro.message); return; }
  if (!aba) { Logger.log('A planilha central não tem a aba "' + ABA_EXTERNOS + '": só os usuários da aba LOGIN entram.'); return; }
  CacheService.getScriptCache().remove('externos_5w2h');
  var externos = lerExternos_(true), login = {};
  lerTabelaLogin_(true).forEach(function (l) { login[normalizarUsuario(l[0])] = l[2]; });
  if (!externos.length) Logger.log('A aba "' + ABA_EXTERNOS + '" não tem nenhum usuário.');
  externos.forEach(function (e) {
    var chave = normalizarUsuario(e.u), motivo = motivoExternoNaoEntra_(e, id);
    if (login[chave] !== undefined) Logger.log('ATENCAO: ' + e.u + ' · também está na aba LOGIN (' + (login[chave] || 'sem hierarquia') + '): vale o da LOGIN, não o externo');
    else if (!e.a || !id || e.p.indexOf(id) === -1) Logger.log('NAO: ' + e.u + (e.n ? ' (' + e.n + ')' : '') + ' · NÃO ENTRA: ' + motivo);
    else Logger.log('OK: ' + e.u + (e.n ? ' (' + e.n + ')' : '') + ' · ENTRA só para consulta' + (motivo ? ' — atenção: ' + motivo : ''));
  });
}

// Rode no editor: mostra quanto tempo cada leitura leva na planilha de verdade (em milissegundos).
function medirTempos() {
  var cache = CacheService.getScriptCache();
  ['login_5w2h', 'externos_5w2h', 'editores_5w2h', 'login_importado_5w2h'].forEach(function (k) { cache.remove(k); });
  var medir = function (nome, f) {
    var t0 = Date.now(), extra = '';
    try { var r = f(); if (r && r.length !== undefined) extra = ' · ' + r.length + ' itens'; } catch (erro) { extra = ' · ERRO: ' + erro.message; }
    Logger.log(nome + ': ' + (Date.now() - t0) + ' ms' + extra);
  };
  medir('Aba LOGIN (lendo a planilha)', function () { return lerTabelaLogin_(true); });
  medir('Aba LOGIN (memória rápida)', function () { loginMemoria_ = null; return lerTabelaLogin_(); });
  medir('Externos (abrindo a planilha central)', function () { return lerExternos_(true); });
  medir('Externos (memória rápida)', function () { externosMemoria_ = null; return lerExternos_(); });
  medir('Quem pode editar', function () { editoresMemoria_ = null; return Object.keys(editoresLiberados_()); });
  var base = null;
  medir('BASE inteira', function () { base = lerBase_(); return base.linhas; });
  medir('Compactar as ações para o site', function () { return compactarLinhas_(base.linhas).linhas; });
  medir('Evolução', function () { return lerEvolucao_(); });
  medir('Últimas alterações', function () { return lerAlteracoes_(); });
  medir('Registro inteiro de alterações', function () { return lerLog_(0); });
  medir('Lista de fotos (Drive)', function () { cache.remove('fotos_organograma'); return lerFotosOrganograma_(); });
}

// Rode no editor para ver qual endereço de ícone o Google aceitou.
function conferirIcone() {
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: O Google recusou a imagem do Drive e ficou o ícone reserva.');
}

// Rode no editor para o Google pedir a autorização do Drive (pasta de fotos).
function autorizarDrive() {
  var pasta = DriveApp.getFolderById(PASTA_FOTOS_ORGANOGRAMA);
  Logger.log('Pasta de fotos aberta: ' + pasta.getName());
}
