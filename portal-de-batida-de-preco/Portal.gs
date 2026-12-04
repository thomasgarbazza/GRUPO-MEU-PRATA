/**
 * BATIDA DE PREÇO — SITE DOS COMPRADORES
 * Versão 21/10/2026
 *
 * Fica no MESMO projeto do Apps Script da planilha "Batida_Preço_Meu_Prata_drive" (junto com o Atualizacao.gs).
 *
 * Login: o mesmo do Portal Grupo Meu Prata (aba LOGIN da planilha do Portal) ou entrada direta pelo
 *        Portal com ?token=... (login único). Precisa da propriedade de script SSO_CHAVE igual à do Portal.
 * Ver:     qualquer pessoa com login no Portal.
 * Alterar: só quem está na aba ACESSO (coluna A) desta planilha.
 *
 * O site grava SOMENTE a coluna AJ (PREÇO AJUSTE) da aba do cluster. AN, AK e AL só são lidas.
 * Cada decisão também fica registrada na aba "DECISOES BATIDA" (criada sozinha).
 */

// ID da planilha do PORTAL (onde está a aba LOGIN). É o trecho entre /d/ e /edit no link da planilha.
// Vazio = procura a aba LOGIN nesta mesma planilha.
var PORTAL_PLANILHA_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL_DE_LOGIN';

// ID DA IMPLANTAÇÃO deste projeto: o trecho entre /s/ e /exec do link publicado (o mesmo cadastrado no Portal de Links).
// Usado para saber se um USUÁRIO EXTERNO pode entrar aqui (coluna G da aba USUARIOS EXTERNOS).
// Vazio = descobre sozinho pelo link do web app (reserva).
var ID_IMPLANTACAO = '';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';

var SSO_VALIDADE_HORAS = 8;
var ABA_ACESSO = 'ACESSO';
var ABA_DECISOES = 'DECISOES BATIDA';

// Colunas fixas do cluster (informadas pelo usuário)
var COL_AJ = 36; // AJ = PREÇO AJUSTE (único campo que o site grava)
var COL_AK = 37; // AK = PRODUTO EM PROMOÇÃO?
var COL_AL = 38; // AL = PERIODO PROMO
var COL_AN = 40; // AN = PREÇO SIMULADO (acatar)
var COL_AQ = 43; // AQ = MARGEM SIMULADA (mostrada ao lado do preço simulado)

// Demais colunas: encontradas pelo NOME do cabeçalho (podem mudar de lugar sem quebrar o site)
var CAMPOS_POR_NOME = {
  chave: ['CHAVE'], depto: ['DEPARTAMENTO'], secao: ['SECAO'], categoria: ['CATEGORIA'], grupo: ['GRUPO'],
  divisao: ['DIVISAO'], subgrupo: ['SUBGRUPO'], comprador: ['COMPRADOR'], ean: ['EAN'], cod: ['COD ITEM'], desc: ['DESC FAMILIA', 'DESCRICAO'],
  tamanho: ['TAMANHO'], vendaMedia: ['VENDA MEDIA'], qtdMedia: ['VENDA QTD MEDIA'], curva: ['CURVA GERAL'],
  custo: ['CUSTO ULT COMP'], atual: ['PRECO FILIAL'], oferta: ['PRECO OFERTA'], mgFinal: ['MG FINAL'],
  lojaRef: ['LOJA REF'], conc: ['PRECO CONC'], precoMed: ['PRECO MED'], precoBH: ['PRECO BH'],
  valid: ['VALID'], pesquisa: ['PESQUISA'],
  // por produto: somados no site para o resumo (Margem/Venda/Lucro) acompanhar os filtros, como a planilha faz
  vendaAtual: ['VENDA R$ ATUAL'], lucroAtual: ['LUCRO R$ ATUAL'], vendaSimul: ['VENDA R$ SIMUL'], lucroSimul: ['LUCRO R$ SIMUL']
};
var CAMPOS_NUMERO = ['custo', 'atual', 'oferta', 'conc', 'precoMed', 'precoBH', 'vendaAtual', 'lucroAtual', 'vendaSimul', 'lucroSimul'];

// ---------------- WEB APP ----------------
function doGet(e) {
  var t = HtmlService.createTemplateFromFile('Index');
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);
  t.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  // MODO PAINEL (?painel=1): dentro de uma caixa da tela inicial do Portal — barra de cima e rodapé invisíveis (mantendo o espaço), sem menu
  t.modoPainel = !!(e && e.parameter && String(e.parameter.painel || '') === '1');
  // aberto pelo portal (vem com ?token=... ou ?portal=1): sem cabeçalho e rodapé próprios (no modo painel, não: a caixa já corta)
  t.viaPortal = !t.modoPainel && !!(e && e.parameter && (e.parameter.token || e.parameter.portal));
  var pagina = t.evaluate()
    .setTitle('Batida de Preço - Grupo Meu Prata')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = 'COLE_AQUI_O_ID_DA_IMAGEM_DO_ICONE';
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

// ---------------- LOGIN ----------------
// Usuários PADRÃO: aba LOGIN da planilha central. Usuários EXTERNOS: aba USUARIOS EXTERNOS da mesma planilha
// (criados pelo ADM no Portal de Links). Se o login existir nas duas, vale o da LOGIN. Este projeto só LÊ as duas abas.
function realizarLogin(usuario, senha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (linha) {
    if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };
    return montarSessao_(linha.nome);
  }
  // não está na LOGIN: procura nos externos (a senha é lida na hora, nunca fica na memória rápida)
  var ext = buscarExternoComSenha_(usuario);
  if (!ext) return { sucesso: false, mensagem: 'Usuário não encontrado no Portal.' };
  if (!/^[0-9a-f]{64}$/i.test(ext.senha) || gerarHashSHA256_(senha) !== ext.senha.toLowerCase()) return { sucesso: false, mensagem: 'Senha incorreta.' };
  var sit = situacaoExterno_(ext);
  if (!sit.entra) return { sucesso: false, mensagem: sit.motivo };
  return montarSessao_(ext.usuario, ext.nome);
}

/** Ao abrir o site com "Manter conectado": entra de novo se o passe ainda vale. */
function retomarSessao(token) {
  return entrarPorToken_(token) || { sucesso: false };
}

function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  // RÁPIDO: confere na lista guardada (5 min) em vez de abrir a planilha central a cada entrada
  var u = usuariosCentrais_(), k = normalizarUsuario_(usuario);
  if (u && typeof u.login[k] === 'string') return montarSessao_(u.login[k]);
  var ext = u && u.externos[k];
  if (ext) return situacaoExterno_(ext).entra ? montarSessao_(ext.usuario, ext.nome) : null;
  // não está na lista guardada (ex.: criado há pouco): confere na planilha, como antes
  var linha = buscarUsuarioLogin_(usuario);
  return linha ? montarSessao_(linha.nome) : null;
}

function montarSessao_(usuario, nomeExterno) {
  var token = '', erro = '';
  try { token = gerarTokenSSO_(usuario); } catch (e) { erro = e.message; }
  if (!token) return { sucesso: false, mensagem: 'Login único não configurado: ' + erro };
  var info = infoAcesso_(usuario);
  return { sucesso: true, usuario: usuario, token: token, podeEditar: info.podeEditar, papel: info.papel, adm: info.adm, bloqueio: info.bloqueio,
    barrado: info.barrado, comprador: compradorDoUsuario_(usuario, []), foto: fotoDoUsuario_(nomeExterno || usuario),
    externo: !!nomeExterno, nome: nomeExterno || '' };
}

// ---------------- USUÁRIOS EXTERNOS ----------------
// Aba USUARIOS EXTERNOS (planilha central): A USUÁRIO · B SENHA (hash) · C NOME · D ATIVO (SIM/NÃO) ·
// E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS (IDs de implantação separados por espaço).
// O externo entra aqui só se D = SIM e a G tiver o ID deste projeto. Ele é SEMPRE só leitura (nunca ADM).

/** ID de implantação deste projeto (constante; sem ela, o link do web app). */
function idDesteProjeto_() {
  var id = String(ID_IMPLANTACAO || '').trim();
  if (id) return id;
  try {
    var m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

/** Pode entrar neste projeto? { entra, motivo } */
function situacaoExterno_(ext) {
  if (!ext) return { entra: false, motivo: 'Usuário não encontrado no Portal.' };
  if (!ext.ativo) return { entra: false, motivo: 'Seu usuário externo está desativado. Fale com o administrador.' };
  var id = idDesteProjeto_();
  if (!id) return { entra: false, motivo: 'Este projeto ainda não tem o ID de implantação configurado para usuários externos.' };
  if ((ext.projetos || []).indexOf(id) < 0) return { entra: false, motivo: 'Seu usuário não tem acesso a este projeto. Fale com o administrador.' };
  return { entra: true, motivo: 'Ativo e com este projeto liberado.' };
}

/**
 * Logins da aba LOGIN e externos (SEM senhas), guardados 5 min na memória rápida — a planilha central é aberta
 * no máximo 1 vez a cada 5 min. Uma cópia "última conhecida" fica 6 h: se a planilha central estiver fora do ar,
 * ela é usada (assim um externo desativado continua barrado). Sem nenhuma das duas: null.
 */
var USUARIOS_MEMO_ = null;
function usuariosCentrais_() {
  if (USUARIOS_MEMO_) return USUARIOS_MEMO_;
  var cache = CacheService.getScriptCache(), txt = null;
  try { txt = cache.get('usuarios_centrais'); } catch (e) {}
  if (txt) { try { return (USUARIOS_MEMO_ = JSON.parse(txt)); } catch (e) {} }
  var dados = null;
  try {
    var ss = planilhaPortal_(), login = {}, externos = {};
    var abaL = ss.getSheetByName('LOGIN');
    if (abaL) abaL.getDataRange().getValues().slice(1).forEach(function (r) { var k = normalizarUsuario_(r[0]); if (k && !login[k]) login[k] = String(r[0]).trim(); });
    var abaE = ss.getSheetByName(ABA_EXTERNOS);
    if (abaE && abaE.getLastRow() > 1) {
      abaE.getRange(2, 1, abaE.getLastRow() - 1, Math.min(7, abaE.getLastColumn())).getValues().forEach(function (r) {
        var k = normalizarUsuario_(r[0]);
        if (!k || externos[k]) return;
        externos[k] = { usuario: String(r[0]).trim(), nome: String(r[2] || '').trim(), ativo: /^SIM$/i.test(String(r[3] || '').trim()),
          projetos: String(r[6] || '').split(/\s+/).filter(Boolean) };
      });
    }
    dados = { login: login, externos: externos, d: Date.now() };
  } catch (e) {
    try { txt = cache.get('usuarios_centrais_ult'); } catch (x) {}
    return (USUARIOS_MEMO_ = txt ? JSON.parse(txt) : null); // planilha central fora do ar
  }
  try { var s = JSON.stringify(dados); if (s.length < 95000) { cache.put('usuarios_centrais', s, 300); cache.put('usuarios_centrais_ult', s, 21600); } } catch (e) {}
  return (USUARIOS_MEMO_ = dados);
}

/** É usuário externo (não está na LOGIN e está na USUARIOS EXTERNOS)? Planilha central sem resposta: não. */
function ehExterno_(usuario) {
  var u = usuariosCentrais_(), k = normalizarUsuario_(usuario);
  return !!(u && !u.login[k] && u.externos[k]);
}

/** Externo lido NA HORA, com a senha (só no login digitado). */
function buscarExternoComSenha_(usuario) {
  var aba;
  try { aba = planilhaPortal_().getSheetByName(ABA_EXTERNOS); } catch (e) { return null; }
  if (!aba || aba.getLastRow() < 2) return null;
  var alvo = normalizarUsuario_(usuario);
  var dados = aba.getRange(2, 1, aba.getLastRow() - 1, Math.min(7, aba.getLastColumn())).getValues();
  for (var i = 0; i < dados.length; i++) {
    var r = dados[i];
    if (r[0] && normalizarUsuario_(r[0]) === alvo)
      return { usuario: String(r[0]).trim(), senha: String(r[1] || '').trim(), nome: String(r[2] || '').trim(),
        ativo: /^SIM$/i.test(String(r[3] || '').trim()), projetos: String(r[6] || '').split(/\s+/).filter(Boolean) };
  }
  return null;
}

/** RODE NO EDITOR: lista os externos e diz, para cada um, se entra neste projeto e por quê. */
function conferirUsuariosExternos() {
  USUARIOS_MEMO_ = null;
  try { CacheService.getScriptCache().removeAll(['usuarios_centrais']); } catch (e) {}
  var u = usuariosCentrais_();
  if (!u) { Logger.log('Não consegui ler a planilha central de login.'); return; }
  var id = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (id || '(VAZIO — preencha ID_IMPLANTACAO no topo do Portal.gs)') + (ID_IMPLANTACAO ? '' : ' [descoberto pelo link do web app]'));
  var nomes = Object.keys(u.externos);
  if (!nomes.length) { Logger.log('Nenhum usuário na aba ' + ABA_EXTERNOS + ' (ou a aba não existe).'); return; }
  nomes.forEach(function (k) {
    var e = u.externos[k];
    var sit = u.login[k] ? { entra: true, motivo: 'também está na aba LOGIN: entra como usuário PADRÃO (vale a LOGIN)' } : situacaoExterno_(e);
    Logger.log((sit.entra ? '✅ ENTRA  ' : '⛔ NÃO    ') + e.usuario + (e.nome ? ' (' + e.nome + ')' : '') + ' — ' + sit.motivo +
      (u.login[k] ? '' : ' · acesso: só leitura'));
  });
}

function planilhaPortal_() {
  return PORTAL_PLANILHA_ID ? SpreadsheetApp.openById(PORTAL_PLANILHA_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function normalizarUsuario_(u) {
  return String(u === null || u === undefined ? '' : u).trim().toLowerCase().replace(/\s+/g, '');
}

/** Aba LOGIN do Portal: A = usuário · B = senha (hash SHA-256) */
function buscarUsuarioLogin_(usuario) {
  var aba = planilhaPortal_().getSheetByName('LOGIN');
  if (!aba) throw new Error("Aba 'LOGIN' não encontrada na planilha do Portal (confira PORTAL_PLANILHA_ID).");
  var dados = aba.getDataRange().getValues();
  var alvo = normalizarUsuario_(usuario);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] && normalizarUsuario_(dados[i][0]) === alvo) return { nome: String(dados[i][0]).trim(), senha: dados[i][1] };
  }
  return null;
}

function gerarHashSHA256_(texto) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto).trim(), Utilities.Charset.UTF_8);
  return raw.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function senhaConfere_(digitada, salva) {
  var d = digitada ? String(digitada).trim() : '', s = salva ? String(salva).trim() : '';
  if (!d || !s) return false;
  if (/^[0-9a-f]{64}$/i.test(s)) return gerarHashSHA256_(d) === s.toLowerCase();
  return s === d;
}

// ---------------- PASSE ASSINADO (igual ao do Portal) ----------------
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarTokenSSO_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  var b64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return b64 + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(b64, getChaveSSO_()));
}

function validarTokenSSO_(token) {
  try {
    var partes = String(token || '').split('.');
    if (partes.length !== 2) return null;
    var esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;
    // base64DecodeWebSafe (DEcodificar)
    var d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.exp || Date.now() > d.exp) return null;
    return d.u;
  } catch (e) {
    return null;
  }
}

/** Usuário do passe ou erro (nunca confia em nome vindo do navegador). */
function usuarioDoToken_(token) {
  var u = validarTokenSSO_(token);
  if (!u) throw new Error('SESSAO: Sua sessão expirou. Entre de novo.');
  // USUÁRIO EXTERNO: reconferido a cada chamada (memória de 5 min) — desativar ou tirar o projeto vale para quem já está dentro
  var c = usuariosCentrais_(), k = normalizarUsuario_(u);
  if (c && !c.login[k] && c.externos[k]) {
    var sit = situacaoExterno_(c.externos[k]);
    if (!sit.entra) throw new Error('SESSAO: ' + sit.motivo);
  }
  return u;
}

// ---------------- PERMISSÕES ----------------
// Aba ACESSO: coluna A = login · coluna B = papel (ADM, COMPRADOR, AUXILIAR...).
//   ADM       -> altera sempre e pode BLOQUEAR o site para os demais
//   outros    -> alteram enquanto o site estiver liberado
//   fora da aba ACESSO -> só leitura

/** Papel do usuário na aba ACESSO: texto da coluna B ("ADM", "COMPRADOR"...), "ACESSO" se a B estiver vazia, '' se não estiver na aba. */
function papelDe_(usuario) {
  if (ehExterno_(usuario)) return ''; // externo: SEMPRE só leitura, nunca ADM (mesmo que esteja escrito na aba ACESSO)
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_ACESSO);
  if (!aba || aba.getLastRow() < 1) return '';
  var alvo = normalizarUsuario_(usuario);
  var dados = aba.getRange(1, 1, aba.getLastRow(), 2).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (normalizarUsuario_(dados[i][0]) === alvo) return normTitulo_(dados[i][1]) || 'ACESSO';
  }
  return '';
}

/** Papel guardado por 5 min (não lê a aba ACESSO a cada preço salvo). */
function papelCache_(usuario) {
  var cache = CacheService.getScriptCache(), k = 'pap_' + normalizarUsuario_(usuario).slice(0, 200);
  if (ehExterno_(usuario)) return ''; // externo: nunca tem papel (a memória de 5 min não pode dar ADM a um externo)
  var v = cache.get(k);
  if (v !== null) return v === '-' ? '' : v;
  var papel = papelDe_(usuario);
  cache.put(k, papel || '-', 300);
  return papel;
}

function ehAdm_(papel) { return /\bADM/.test(String(papel || '')); }
/** Time de PRICING: ADM ou AUXILIAR na coluna B da aba ACESSO (altera mesmo depois que o comprador finalizou, com observação). */
function ehPricing_(papel) { return ehAdm_(papel) || /\bAUXILIAR/.test(String(papel || '')); }

// ---------------- TRAVA DA PLANILHA: só ADM edita direto no Google Sheets ----------------
// Cada aba fica protegida; editores = e-mails com ADM na coluna B da aba ACESSO (+ o dono, que o Google não deixa tirar).
// O SITE continua gravando normalmente: ele roda como o dono da planilha (implantação "Executar como: Eu").
// Reaplicada: pelo menu "Batida de Preço › 🔒 Aplicar trava agora", de hora em hora (gatilho) e em toda aba que o script cria.
var DESCRICAO_TRAVA = 'Trava de segurança: só ADM (coluna B da aba ACESSO) edita pela planilha';

/** E-mails (minúsculos) com ADM na coluna B da aba ACESSO. */
function emailsAdm_(ss) {
  var aba = ss.getSheetByName(ABA_ACESSO);
  if (!aba || aba.getLastRow() < 1) return [];
  return aba.getRange(1, 1, aba.getLastRow(), 2).getValues()
    .filter(function (r) { return ehAdm_(normTitulo_(r[1])) && /@/.test(String(r[0])); })
    .map(function (r) { return String(r[0]).trim().toLowerCase(); })
    .filter(function (e, i, a) { return a.indexOf(e) === i; });
}

/** Protege UMA aba: só os ADMs editam. Devolve o que mudou ({ adicionados, removidos }). */
function protegerAba_(aba, adms, manter) {
  var p = aba.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0] || aba.protect();
  p.setDescription(DESCRICAO_TRAVA);
  if (p.isWarningOnly()) p.setWarningOnly(false);
  var atuais = p.getEditors().map(function (u) { return String(u.getEmail()).toLowerCase(); });
  var remover = atuais.filter(function (e) { return e && adms.indexOf(e) < 0 && manter.indexOf(e) < 0; });
  var adicionar = adms.filter(function (e) { return atuais.indexOf(e) < 0; });
  if (remover.length) p.removeEditors(remover);
  if (adicionar.length) p.addEditors(adicionar);
  if (p.canDomainEdit()) p.setDomainEdit(false); // "qualquer um do domínio" também não edita
  return { adicionados: adicionar.length, removidos: remover.length };
}

/** Quem nunca é retirado: o dono da planilha (o Google não permite tirar). */
function editoresFixos_(ss) {
  try { var dono = ss.getOwner(); if (dono && dono.getEmail()) return [String(dono.getEmail()).toLowerCase()]; } catch (e) {}
  return [];
}
function quemRoda_() { try { return String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { return ''; } }

/** Aplica a trava em TODAS as abas. Só ADM ou o dono pode rodar (senão a pessoa se manteria como editora). */
function aplicarTrava_(ss) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  var adms = emailsAdm_(ss);
  if (!adms.length) throw new Error('Nenhum e-mail com ADM na coluna B da aba ACESSO — a trava não foi aplicada (ninguém conseguiria editar).');
  var fixos = editoresFixos_(ss), eu = quemRoda_();
  if (eu && adms.indexOf(eu) < 0 && fixos.indexOf(eu) < 0) throw new Error('Só quem tem ADM na coluna B da aba ACESSO (ou o dono da planilha) aplica a trava.');
  var abas = ss.getSheets(), add = 0, rem = 0, erros = [];
  abas.forEach(function (aba) {
    try { var r = protegerAba_(aba, adms, fixos); add += r.adicionados; rem += r.removidos; }
    catch (e) { erros.push(aba.getName() + ': ' + e.message); }
  });
  var msg = '🔒 Trava aplicada em ' + (abas.length - erros.length) + ' de ' + abas.length + ' abas. Editam pela planilha: ' +
    adms.length + ' ADM(s)' + (fixos.length ? ' + dono' : '') + '.' + (rem ? ' Retirados ' + rem + ' acesso(s) de edição.' : '') +
    (erros.length ? '\nNão consegui proteger: ' + erros.join(' · ') : '');
  Logger.log(msg);
  return { sucesso: !erros.length, mensagem: msg, adms: adms, abas: abas.length, erros: erros };
}

/** Aba criada pelo script já nasce protegida (se der erro, a trava de hora em hora corrige). */
function protegerAbaNova_(aba) {
  try { var ss = aba.getParent(); protegerAba_(aba, emailsAdm_(ss), editoresFixos_(ss)); } catch (e) { Logger.log('Trava na aba nova: ' + e.message); }
  return aba;
}

// Menu da planilha (Atualizacao.gs) e gatilho de hora em hora
function aplicarTravaAgora() {
  var r;
  try { r = aplicarTrava_(SpreadsheetApp.getActiveSpreadsheet()); } catch (e) { r = { mensagem: '⚠ ' + e.message }; }
  try { SpreadsheetApp.getUi().alert(r.mensagem); } catch (e) {}
}
function aplicarTravaAutomatica() { aplicarTrava_(SpreadsheetApp.openById(PLANILHA_ID)); } // gatilho: sem planilha "ativa"
function ativarTravaAutomatica() {
  var r;
  try { r = aplicarTrava_(SpreadsheetApp.getActiveSpreadsheet()); } // confere se é ADM/dono ANTES de criar o gatilho
  catch (e) { try { SpreadsheetApp.getUi().alert('⚠ ' + e.message); } catch (x) {} return; }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'aplicarTravaAutomatica') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('aplicarTravaAutomatica').timeBased().everyHours(1).create();
  try { SpreadsheetApp.getUi().alert(r.mensagem + '\n\nA trava será reaplicada sozinha de hora em hora (ADM novo na ACESSO e abas novas entram automaticamente).'); } catch (e) {}
}

// ---------------- BLOQUEIO DO SITE (definido por um ADM) ----------------
//   livre   = todos da aba ACESSO alteram
//   leitura = compradores só VEEM (não alteram nem finalizam); ADM e AUXILIAR continuam alterando
//   total   = ninguém entra no site, só ADM e AUXILIAR
// Fica nas Propriedades do script (vale na hora para todos) e cada mudança é registrada na aba "BLOQUEIOS".
var MODOS_BLOQUEIO = ['livre', 'leitura', 'total'];

function lerBloqueio_() {
  try {
    var b = JSON.parse(PropertiesService.getScriptProperties().getProperty('BLOQUEIO_SITE') || 'null');
    if (b && MODOS_BLOQUEIO.indexOf(b.modo) >= 0) return b;
  } catch (e) {}
  return { modo: 'livre', msg: '', u: '', d: '' };
}

/** O que o usuário pode fazer agora (papel + bloqueio). */
function infoAcesso_(usuario) {
  // o time de PRICING (ADM ou AUXILIAR) continua entrando e alterando com o site bloqueado; os demais seguem o bloqueio
  var papel = papelCache_(usuario), adm = ehAdm_(papel), pricing = ehPricing_(papel), b = lerBloqueio_();
  return {
    papel: papel, adm: adm, bloqueio: b,
    podeEditar: !!papel && (pricing || b.modo === 'livre'),
    barrado: b.modo === 'total' && !pricing
  };
}

function podeEditar_(usuario) { return infoAcesso_(usuario).podeEditar; }
function podeEditarCache_(usuario) { return podeEditar_(usuario); } // o papel tem cache; o bloqueio é lido sempre

/** Mensagem de recusa: diferencia "sem permissão" de "site bloqueado". */
function motivoSemPermissao_(usuario) {
  var info = infoAcesso_(usuario);
  if (info.papel && info.bloqueio.modo !== 'livre') return '🔒 O site está bloqueado para alterações pelo administrador' + (info.bloqueio.msg ? ': ' + info.bloqueio.msg : '.');
  return 'Seu usuário não tem permissão para alterar preços (aba ACESSO).';
}

/** Chamado pelo site a cada minuto: o bloqueio vale na hora, sem precisar recarregar. */
function statusAcesso(token) {
  return infoAcesso_(usuarioDoToken_(token));
}

// ---------------- ATUALIZAR A PLANILHA (ADM) ----------------
// Faz pelo site o mesmo que o menu "Batida de Preço" da planilha (onOpen): IMPOSTO e BASE LOJA.
// Cada etapa roda numa chamada separada (o Google dá até 6 min por chamada).
// Duas atualizações ao mesmo tempo não são permitidas; cada execução fica na aba "ATUALIZACOES".
var ETAPAS_ATUALIZACAO = { imposto: 'IMPOSTO', baseLoja: 'BASE LOJA', pesquisaBH: 'PESQUISA BH', promos: 'PRODUTOS PROMO' };

function registrarAtualizacao_(usuario, etapa, situacao, segundos, mensagem) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), log = ss.getSheetByName('ATUALIZACOES');
    if (!log) { log = protegerAbaNova_(ss.insertSheet('ATUALIZACOES')); log.appendRow(['DATA', 'USUÁRIO', 'ETAPA', 'SITUAÇÃO', 'DURAÇÃO (s)', 'MENSAGEM']); log.getRange('A1:F1').setFontWeight('bold'); log.setFrozenRows(1); }
    log.appendRow([Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss'), textoSeguro_(usuario), etapa, situacao, segundos, textoSeguro_(String(mensagem || '').slice(0, 1000))]);
  } catch (e) {}
}

/** Só ADM: últimas atualizações e se há uma rodando agora. */
function infoAtualizacao(token) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelCache_(usuario))) return { sucesso: false, mensagem: 'Só ADM.' };
  var rodando = CacheService.getScriptCache().get('atualizando');
  var log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ATUALIZACOES'), ultimas = [];
  if (log && log.getLastRow() > 1) {
    var n = Math.min(8, log.getLastRow() - 1);
    ultimas = log.getRange(log.getLastRow() - n + 1, 1, n, 6).getDisplayValues().reverse();
  }
  return { sucesso: true, rodando: rodando ? JSON.parse(rodando) : null, ultimas: ultimas };
}

/** Só ADM: roda UMA etapa ('imposto' ou 'baseLoja'). */
function executarAtualizacao(token, etapa) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO podem atualizar a planilha.' };
  if (!ETAPAS_ATUALIZACAO[etapa]) return { sucesso: false, mensagem: 'Etapa inválida.' };
  var cache = CacheService.getScriptCache(), rodando = cache.get('atualizando');
  if (rodando) {
    var r = JSON.parse(rodando);
    return { sucesso: false, mensagem: 'Já existe uma atualização em andamento (' + r.etapa + ', iniciada por ' + r.u + ' às ' + r.d + '). Aguarde terminar.' };
  }
  var inicio = Date.now();
  cache.put('atualizando', JSON.stringify({ etapa: ETAPAS_ATUALIZACAO[etapa], u: usuario, d: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm') }), 420);
  try {
    var msg = etapa === 'imposto' ? atualizarImposto_() : etapa === 'pesquisaBH' ? atualizarPesquisaBH_() : etapa === 'promos' ? atualizarProdutosPromo_() : atualizarBaseLoja_(); // estão no Atualizacao.gs
    var seg = Math.round((Date.now() - inicio) / 1000);
    registrarAtualizacao_(usuario, ETAPAS_ATUALIZACAO[etapa], 'OK', seg, msg);
    // os preços dos clusters vêm de fórmulas que usam estas abas: o site busca tudo de novo
    abasCluster_(SpreadsheetApp.getActiveSpreadsheet()).forEach(invalidarAba_);
    cache.remove('painel');
    return { sucesso: true, etapa: ETAPAS_ATUALIZACAO[etapa], mensagem: msg, segundos: seg };
  } catch (e) {
    var s2 = Math.round((Date.now() - inicio) / 1000);
    registrarAtualizacao_(usuario, ETAPAS_ATUALIZACAO[etapa], 'ERRO', s2, e.message);
    return { sucesso: false, etapa: ETAPAS_ATUALIZACAO[etapa], mensagem: e.message, segundos: s2 };
  } finally {
    cache.remove('atualizando');
  }
}

/** Só ADM: muda o bloqueio do site. */
function definirBloqueio(token, modo, mensagem) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO podem bloquear o site.' };
  if (MODOS_BLOQUEIO.indexOf(modo) < 0) return { sucesso: false, mensagem: 'Opção inválida.' };
  var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  var b = { modo: modo, msg: String(mensagem || '').slice(0, 300), u: usuario, d: agora };
  PropertiesService.getScriptProperties().setProperty('BLOQUEIO_SITE', JSON.stringify(b));
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), log = ss.getSheetByName('BLOQUEIOS');
    if (!log) { log = protegerAbaNova_(ss.insertSheet('BLOQUEIOS')); log.appendRow(['DATA', 'USUÁRIO', 'SITUAÇÃO', 'MENSAGEM']); log.getRange('A1:D1').setFontWeight('bold'); log.setFrozenRows(1); }
    var nomes = { livre: 'LIBERADO', leitura: 'SOMENTE LEITURA', total: 'BLOQUEADO' };
    log.appendRow([agora, textoSeguro_(usuario), nomes[modo], textoSeguro_(b.msg)]);
  } catch (e) {}
  return { sucesso: true, bloqueio: b };
}

/** "nome.sobrenome@exemplo.com" -> "NOME" (só a 1ª parte do e-mail: último recurso). */
function compradorDoLogin_(usuario) {
  return String(usuario).split('@')[0].split('.')[0].toUpperCase();
}

/** Coluna C da aba ACESSO: nome do comprador como está na coluna COMPRADOR dos clusters (guardado 5 min). */
function compradorNaAcesso_(usuario) {
  var cache = CacheService.getScriptCache(), k = 'cmp_' + normalizarUsuario_(usuario).slice(0, 200);
  var v = cache.get(k);
  if (v !== null) return v === '-' ? '' : v;
  var nome = '';
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_ACESSO);
  if (aba && aba.getLastRow() >= 1 && aba.getLastColumn() >= 3) {
    var alvo = normalizarUsuario_(usuario);
    var dados = aba.getRange(1, 1, aba.getLastRow(), 3).getValues();
    for (var i = 0; i < dados.length; i++) {
      if (normalizarUsuario_(dados[i][0]) === alvo) { nome = normTitulo_(dados[i][2]); break; }
    }
    if (/^COMPRADOR/.test(nome)) nome = ''; // o próprio título da coluna
  }
  cache.put(k, nome || '-', 300);
  return nome;
}

// ---------------- GESTÃO DE ACESSO (só ADM, pelo site) ----------------
// A aba ACESSO continua sendo a fonte: A = login · B = papel (ADM, AUXILIAR, COMPRADOR) · C = nome do comprador nos clusters.
// O site só edita essas 3 colunas, uma linha por vez, com a trava da planilha.
var PAPEIS_ACESSO = ['ADM', 'AUXILIAR', 'COMPRADOR'];

function admOuRecusa_(token) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) throw new Error('Só usuários com ADM na coluna B da aba ACESSO fazem a gestão de acesso.');
  return usuario;
}
function limparCacheAcesso_(usuarios) {
  try {
    var ks = [];
    usuarios.forEach(function (u) { var n = normalizarUsuario_(u).slice(0, 200); if (n) ks.push('pap_' + n, 'cmp_' + n); });
    CacheService.getScriptCache().removeAll(ks.concat(['painel']));
  } catch (e) {}
}
function lerAcessos_(ss) {
  var aba = ss.getSheetByName(ABA_ACESSO), lista = [];
  if (!aba || aba.getLastRow() < 2) return { aba: aba, lista: lista };
  aba.getRange(2, 1, aba.getLastRow() - 1, 3).getValues().forEach(function (r, i) {
    if (!String(r[0]).trim()) return;
    lista.push({ linha: i + 2, usuario: String(r[0]).trim(), papel: normTitulo_(r[1]) || 'ACESSO', comprador: normTitulo_(r[2]) });
  });
  return { aba: aba, lista: lista };
}

/** Só ADM: a aba ACESSO, os nomes de comprador dos clusters (sugestões) e os usuários externos (só para ver). */
function listarAcessos(token) {
  var eu = admOuRecusa_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet(), a = lerAcessos_(ss);
  var central = usuariosCentrais_();
  var noPortal = function (u) { var k = normalizarUsuario_(u); return !central ? null : !!(central.login[k] || central.externos[k]); };
  var nomes = {};
  abasCluster_(ss).forEach(function (aba) {
    try { compradoresDaAba_(dadosAba_(ss, aba, false)).forEach(function (n) { nomes[n] = 1; }); } catch (e) {}
  });
  var externos = central ? Object.keys(central.externos).filter(function (k) { return !central.login[k]; }).map(function (k) {
    var e = central.externos[k], s = situacaoExterno_(e);
    return { usuario: e.usuario, nome: e.nome, entra: s.entra, motivo: s.motivo };
  }) : [];
  return { sucesso: true, eu: eu, papeis: PAPEIS_ACESSO, compradores: Object.keys(nomes).sort(),
    acessos: a.lista.map(function (x) { x.noPortal = noPortal(x.usuario); x.externo = ehExterno_(x.usuario); return x; }),
    externos: externos, centralOk: !!central };
}

/** Só ADM: cria ou altera UMA linha. info: { linha (0 = nova), usuarioOriginal, usuario, papel, comprador } */
function salvarAcesso(token, info) {
  var eu = admOuRecusa_(token);
  info = info || {};
  var usuario = String(info.usuario || '').trim().toLowerCase().replace(/\s+/g, '');
  var papel = normTitulo_(info.papel), comprador = normTitulo_(info.comprador);
  if (!usuario || usuario.length < 3) return { sucesso: false, mensagem: 'Informe o login (o mesmo do Portal).' };
  if (PAPEIS_ACESSO.indexOf(papel) < 0) return { sucesso: false, mensagem: 'Escolha o papel: ' + PAPEIS_ACESSO.join(', ') + '.' };
  if (papel === 'COMPRADOR' && !comprador) return { sucesso: false, mensagem: 'Para COMPRADOR, informe o nome como está na coluna COMPRADOR dos clusters.' };
  if (ehExterno_(usuario)) return { sucesso: false, mensagem: 'Este login é de um usuário externo: externos são sempre só leitura e não entram na aba ACESSO.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  var mudouAdm = false, linha = Number(info.linha) || 0;
  try {
    var a = lerAcessos_(ss);
    if (!a.aba) return { sucesso: false, mensagem: 'Aba ACESSO não encontrada.' };
    var alvo = normalizarUsuario_(usuario);
    var repetido = a.lista.filter(function (x) { return normalizarUsuario_(x.usuario) === alvo && x.linha !== linha; })[0];
    if (repetido) return { sucesso: false, mensagem: 'Este login já está na aba ACESSO (linha ' + repetido.linha + ').' };
    var atual = null;
    if (linha) {
      atual = a.lista.filter(function (x) { return x.linha === linha; })[0];
      if (!atual || normalizarUsuario_(atual.usuario) !== normalizarUsuario_(info.usuarioOriginal || ''))
        return { sucesso: false, mensagem: 'A aba ACESSO mudou desde que a tela foi aberta. Clique em ↻ Atualizar e tente de novo.' };
      // não deixa o ADM tirar o próprio ADM (ficaria sem acesso à gestão)
      if (normalizarUsuario_(atual.usuario) === normalizarUsuario_(eu) && ehAdm_(atual.papel) && !ehAdm_(papel))
        return { sucesso: false, mensagem: 'Você não pode tirar o seu próprio papel de ADM. Peça para outro ADM.' };
      mudouAdm = ehAdm_(atual.papel) !== ehAdm_(papel) || (ehAdm_(papel) && normalizarUsuario_(atual.usuario) !== alvo);
      a.aba.getRange(linha, 1, 1, 3).setValues([[textoSeguro_(usuario), papel, papel === 'COMPRADOR' || comprador ? textoSeguro_(comprador) : '']]);
    } else {
      linha = Math.max(a.aba.getLastRow(), 1) + 1;
      a.aba.getRange(linha, 1, 1, 3).setValues([[textoSeguro_(usuario), papel, comprador ? textoSeguro_(comprador) : '']]);
      mudouAdm = ehAdm_(papel);
    }
    SpreadsheetApp.flush();
    limparCacheAcesso_([usuario, atual ? atual.usuario : '']);
  } finally { trava.releaseLock(); }
  // quem edita a planilha direto (proteção das abas) acompanha a lista de ADMs
  var aviso = '';
  if (mudouAdm) { try { aplicarTrava_(ss); } catch (e) { aviso = ' (a proteção das abas será atualizada na próxima execução automática)'; } }
  var central = usuariosCentrais_();
  var semLogin = central && !central.login[normalizarUsuario_(usuario)];
  return { sucesso: true, linha: linha, mensagem: 'Acesso salvo' + aviso + '.' + (semLogin ? ' Atenção: este login ainda não existe no Portal (aba LOGIN): a pessoa não consegue entrar até ser criada lá.' : '') };
}

/** Só ADM: remove UMA linha da aba ACESSO (a pessoa passa a só ver). */
function excluirAcesso(token, linha, usuarioOriginal) {
  var eu = admOuRecusa_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  var eraAdm = false;
  try {
    var a = lerAcessos_(ss), atual = a.lista.filter(function (x) { return x.linha === Number(linha); })[0];
    if (!atual || normalizarUsuario_(atual.usuario) !== normalizarUsuario_(usuarioOriginal))
      return { sucesso: false, mensagem: 'A aba ACESSO mudou desde que a tela foi aberta. Clique em ↻ Atualizar e tente de novo.' };
    if (normalizarUsuario_(atual.usuario) === normalizarUsuario_(eu)) return { sucesso: false, mensagem: 'Você não pode remover o seu próprio acesso.' };
    eraAdm = ehAdm_(atual.papel);
    a.aba.deleteRow(atual.linha);
    SpreadsheetApp.flush();
    limparCacheAcesso_([atual.usuario]);
  } finally { trava.releaseLock(); }
  if (eraAdm) { try { aplicarTrava_(ss); } catch (e) {} }
  return { sucesso: true, mensagem: 'Acesso removido: a pessoa continua entrando no site, mas só para ver.' };
}

/**
 * Qual COMPRADOR (nome da coluna COMPRADOR dos clusters) é este login:
 * 1º coluna C da aba ACESSO · 2º a parte do e-mail que bate com um comprador do cluster
 *   (ex.: "cleules.junior..." -> JUNIOR, se for esse o nome na planilha) · 3º a 1ª parte do e-mail.
 */
function compradorDoUsuario_(usuario, nomesDoCluster) {
  var fixo = compradorNaAcesso_(usuario);
  if (fixo) return fixo;
  var partes = String(usuario).split('@')[0].split(/[._-]+/).map(normTitulo_)
    .filter(function (p) { return p && !/^(GRUPO)?MEUPRATA$|^GRUPOMEUPRATA$/.test(p); });
  var nomes = (nomesDoCluster || []).map(normTitulo_);
  if (nomes.length) {
    var junto = partes.join(' ');
    if (nomes.indexOf(junto) >= 0) return junto;
    for (var i = 0; i < partes.length; i++) if (nomes.indexOf(partes[i]) >= 0) return partes[i];
  }
  return compradorDoLogin_(usuario);
}

/** Nomes da coluna COMPRADOR de um cluster (sem repetir). */
function compradoresDaAba_(dados) {
  var i = CAMPOS_LINHA.indexOf('comprador'), vistos = {};
  dados.linhas.forEach(function (l) { var c = String(l[i] || '').trim().toUpperCase(); if (c) vistos[c] = 1; });
  return Object.keys(vistos);
}

// ---------------- LEITURA DO CLUSTER ----------------
function normTitulo_(v) {
  return String(v === null || v === undefined ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[?]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** Uma aba por cluster: toda aba com "CLUSTER" no nome (ex.: "🔵CLUSTER 01", "🟢CLUSTER 02") entra sozinha no site. */
function abasCluster_(ss) {
  return ss.getSheets().filter(function (s) { return /CLUSTER/i.test(s.getName()); });
}

// Resumo do cluster (AI1:AK5): ATUAL x NOVA SIMUL — margem, venda e lucro. Muda quando o comprador informa preço.
var RESUMO_FAIXA = 'AI1:AK5';
function lerResumo_(aba) {
  try { return aba.getRange(RESUMO_FAIXA).getDisplayValues(); } catch (e) { return []; }
}

/** Número do cluster no nome da aba ou do cluster: "🟢CLUSTER 02" -> 2 · "CL 03" -> 3 · "CLUSTER_1" -> 1 */
function numeroCluster_(texto) {
  var m = String(texto || '').match(/(\d+)\D*$/);
  return m ? Number(m[1]) : null;
}

/**
 * Lojas de cada cluster pela aba Regras (colunas F = COD EMPRESA, G = CLUSTER), guardado por 10 min.
 * Lê SÓ as colunas F:G (a aba Regras tem outras tabelas; ler tudo deixava o site lento).
 * Devolve { "1": ["1","3","14","16"], "2": [...] } (chave = número do cluster).
 */
function lojasPorCluster_(ss) {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('lojas_cluster');
  if (salvo) return JSON.parse(salvo);
  var mapa = {};
  var aba = ss.getSheets().filter(function (s) { return normTitulo_(s.getName()) === 'REGRAS'; })[0];
  if (aba && aba.getLastRow() > 1) {
    var dados = aba.getRange(1, 6, aba.getLastRow(), 2).getValues();
    // cabeçalho "COD EMPRESA / CLUSTER" pode não estar na linha 1: começa depois dele se achar
    var ini = 0;
    for (var h = 0; h < Math.min(dados.length, 10); h++) if (/CLUSTER/.test(normTitulo_(dados[h][1]))) { ini = h + 1; break; }
    for (var i = ini; i < dados.length; i++) {
      var emp = normId_(dados[i][0]), num = numeroCluster_(dados[i][1]);
      if (!emp || num === null) continue;
      (mapa[num] = mapa[num] || []);
      if (mapa[num].indexOf(emp) < 0) mapa[num].push(emp);
    }
    Object.keys(mapa).forEach(function (k) { mapa[k].sort(function (a, b) { return Number(a) - Number(b) || String(a).localeCompare(String(b)); }); });
  }
  try { cache.put('lojas_cluster', JSON.stringify(mapa), 600); } catch (e) {}
  return mapa;
}

/** Lojas do cluster DESTA aba (pelo número no nome da aba; se não tiver número, pelo início da CHAVE). */
function lojasDoCluster_(ss, aba, prefixoChave) {
  try {
    var num = numeroCluster_(aba.getName());
    if (num === null) num = numeroCluster_(prefixoChave);
    return num === null ? [] : (lojasPorCluster_(ss)[num] || []);
  } catch (e) {
    return [];
  }
}

/**
 * Confere se as CHAVES da aba são do mesmo cluster do nome da aba.
 * Ex.: aba "CLUSTER 02" com chaves "CL 01_..." = aba copiada da 01 que ainda puxa os preços do cluster 01.
 */
function avisoChave_(aba, linhas) {
  var numAba = numeroCluster_(aba.getName());
  if (numAba === null || !linhas.length) return '';
  var cont = {};
  linhas.forEach(function (l) { var n = numeroCluster_(String(l[1]).split('_')[0]); if (n !== null) cont[n] = (cont[n] || 0) + 1; });
  var outros = Object.keys(cont).filter(function (n) { return Number(n) !== numAba; });
  if (!outros.length) return '';
  var exemplo = String(linhas[0][1]).split('_')[0];
  return 'As CHAVES desta aba começam com "' + exemplo + '" (cluster ' + outros.join(', ') + '), mas a aba é do cluster ' + numAba +
    '. Os preços e totais podem estar vindo do cluster errado — confira a fórmula da coluna CHAVE.';
}

// ---------------- FOTO DO USUÁRIO (mesma pasta de fotos do organograma do Portal) ----------------
var PASTA_FOTOS = 'COLE_AQUI_O_ID_DA_PASTA_DE_FOTOS';

function normalizarNomeFoto_(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Fotos da pasta, guardadas por 10 min: [{ chave: "LUCAS H", id }] */
function lerFotos_() {
  var cache = CacheService.getScriptCache(), salvo = cache.get('fotos_usuarios');
  if (salvo) return JSON.parse(salvo);
  var fotos = [];
  try {
    var arquivos = DriveApp.getFolderById(PASTA_FOTOS).getFiles();
    while (arquivos.hasNext()) {
      var a = arquivos.next();
      if (a.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normalizarNomeFoto_(a.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: a.getId() });
    }
  } catch (e) {
    return fotos; // sem acesso à pasta: sem fotos (o site mostra as iniciais)
  }
  try { cache.put('fotos_usuarios', JSON.stringify(fotos), 600); } catch (e) {}
  return fotos;
}

/**
 * "nome.sobrenome@exemplo.com" ou "NOME" -> link da foto (ou '' para mostrar as iniciais).
 * Regra do organograma: 1º nome igual e as outras partes do arquivo = início dos sobrenomes;
 * se não achar, aceita só o 1º nome quando houver UMA única foto com esse nome.
 */
function fotoDoUsuario_(usuario) {
  try {
    var nome = normalizarNomeFoto_(String(usuario).split('@')[0].replace(/[._]+/g, ' ').replace(/grupomeuprata/ig, ''));
    if (!nome) return '';
    var pessoa = nome.split(' '), fotos = lerFotos_(), melhor = '', tam = 0;
    fotos.forEach(function (f) {
      var partes = f.chave.split(' ');
      if (partes[0] !== pessoa[0]) return;
      var p = 1;
      for (var i = 1; i < partes.length; i++) {
        while (p < pessoa.length && pessoa[p].indexOf(partes[i]) !== 0) p++;
        if (p >= pessoa.length) return;
        p++;
      }
      if (f.chave.length > tam) { melhor = f.id; tam = f.chave.length; }
    });
    if (!melhor) {
      var mesmos = fotos.filter(function (f) { return f.chave.split(' ')[0] === pessoa[0]; });
      if (mesmos.length === 1) melhor = mesmos[0].id;
    }
    return melhor ? 'https://lh3.googleusercontent.com/d/' + melhor + '=w96' : '';
  } catch (e) {
    return '';
  }
}

var CAMPOS_LINHA = ['linha', 'chave', 'depto', 'secao', 'categoria', 'grupo', 'subgrupo', 'comprador', 'ean', 'cod', 'desc',
  'tamanho', 'vendaMedia', 'qtdMedia', 'curva', 'custo', 'atual', 'oferta', 'mgFinal', 'lojaRef', 'conc', 'precoMed',
  'precoBH', 'valid', 'pesquisa', 'aj', 'promo', 'periodo', 'an', 'anTexto', 'decisao',
  'mgSimul', 'divisao', 'vendaAtual', 'lucroAtual', 'vendaSimul', 'lucroSimul',
  'trava', // trava: preenchida em aplicarTravasNaAba_ (produto que não pode ter o preço alterado)
  'plataforma', // plataforma da promoção (aba das promoções, coluna PLATAFORMA): preenchida em aplicarPlataformas_
  'custoGer']; // CUSTO GERENCIAL da loja ref. (aba BASE LOJA, coluna CUSTOGERENCIAL): preenchido em aplicarCustoGerencial_

// ---------------- PLATAFORMA DA PROMOÇÃO ----------------
// A aba das promoções (a que tem CODIGO e PLATAFORMA no cabeçalho, ex.: FOLHETO IMP) é achada sozinha pelo cabeçalho.
// Vale a promoção em andamento hoje (INICIO..FIM); se não houver, a de fim mais recente.
var PLATAFORMAS_MEMO_ = null;
function dataCel_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return v.getTime();
  var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : 0;
}
function abaPromocoes_(ss) {
  var cache = CacheService.getScriptCache(), nome = null;
  try { nome = cache.get('aba_promocoes'); } catch (e) {}
  if (nome) { var a = ss.getSheetByName(nome); if (a) return a; }
  var achada = null;
  ss.getSheets().some(function (s) {
    if (/CLUSTER/i.test(s.getName()) || s.getLastRow() < 2 || s.getLastColumn() < 2) return false;
    var cab = s.getRange(1, 1, 1, Math.min(s.getLastColumn(), 40)).getValues()[0].map(normTitulo_);
    if (cab.indexOf('PLATAFORMA') >= 0 && cab.indexOf('CODIGO') >= 0) { achada = s; return true; }
    return false;
  });
  if (achada) { try { cache.put('aba_promocoes', achada.getName(), 21600); } catch (e) {} }
  return achada;
}
/** { código do produto: plataforma } */
function plataformas_(ss) {
  if (PLATAFORMAS_MEMO_) return PLATAFORMAS_MEMO_;
  var mapa = {}, aba = abaPromocoes_(ss);
  if (aba) {
    var dados = aba.getRange(1, 1, aba.getLastRow(), Math.min(aba.getLastColumn(), 40)).getValues();
    var cab = dados[0].map(normTitulo_);
    var iCod = cab.indexOf('CODIGO'), iPlat = cab.indexOf('PLATAFORMA'), iIni = cab.indexOf('INICIO'), iFim = cab.indexOf('FIM');
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0); hoje = hoje.getTime();
    var melhor = {};
    for (var i = 1; i < dados.length; i++) {
      var r = dados[i], cod = normId_(r[iCod]), plat = String(r[iPlat] || '').trim();
      if (!cod || !plat) continue;
      var ini = iIni >= 0 ? dataCel_(r[iIni]) : 0, fim = iFim >= 0 ? dataCel_(r[iFim]) : 0;
      var nota = (ini <= hoje && (!fim || hoje <= fim) ? 1e15 : 0) + fim; // em andamento hoje vale mais; depois, a de fim mais recente
      if (!(cod in melhor) || nota >= melhor[cod]) { melhor[cod] = nota; mapa[cod] = plat; }
    }
  }
  PLATAFORMAS_MEMO_ = mapa;
  return mapa;
}
/**
 * TODAS as promoções de cada produto na aba das promoções (PRODUTOS PROMO), com período e situação, para o comprador
 * saber se está valendo: { código: [[plataforma, início, fim, situação, descrição]] }, situação = valendo | programada | pendente.
 * Só promoções que ainda não acabaram. Guardado 10 min (a etapa "Produtos promo" apaga a cópia ao regravar a aba).
 */
function listaPromocoes_(ss) {
  var cache = CacheService.getScriptCache(), txt = null;
  try { txt = cache.get('promos_lista'); } catch (e) {}
  if (txt) return JSON.parse(txt);
  var lista = [], aba = abaPromocoes_(ss);
  if (aba && aba.getLastRow() > 1) {
    var dados = aba.getRange(1, 1, aba.getLastRow(), Math.min(aba.getLastColumn(), 40)).getValues();
    var cab = dados[0].map(normTitulo_);
    var iCod = cab.indexOf('CODIGO'), iPlat = cab.indexOf('PLATAFORMA'), iIni = cab.indexOf('INICIO'), iFim = cab.indexOf('FIM'), iDesc = cab.indexOf('DESCRICAO PROMO');
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0); hoje = hoje.getTime();
    var dois = function (n) { return ('0' + n).slice(-2); };
    var txtData = function (t) { if (!t) return ''; var d = new Date(t); return dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear(); };
    for (var i = 1; i < dados.length; i++) {
      var r = dados[i], cod = normId_(r[iCod]);
      if (!cod) continue;
      var ini = iIni >= 0 ? dataCel_(r[iIni]) : 0, fim = iFim >= 0 ? dataCel_(r[iFim]) : 0;
      if (fim && fim < hoje) continue;
      var desc = iDesc >= 0 ? String(r[iDesc] || '').trim() : '';
      var sit = /^PENDENTE\b/i.test(desc) ? 'pendente' : (ini && ini > hoje ? 'programada' : 'valendo');
      lista.push([cod, String(r[iPlat] || '').trim(), txtData(ini), txtData(fim), sit, desc.replace(/^PENDENTE\s*[·:-]?\s*/i, '').slice(0, 140)]);
    }
  }
  try { var s = JSON.stringify(lista); if (s.length < 90000) cache.put('promos_lista', s, 600); } catch (e) {}
  return lista;
}
/** Só as promoções dos produtos deste cluster (pelo código do item e pela chave/família). */
function promosDoCluster_(ss, dados) {
  var lista = listaPromocoes_(ss), noCluster = {}, saida = {};
  var iCod = CAMPOS_LINHA.indexOf('cod');
  dados.linhas.forEach(function (l) { var c = normId_(l[iCod]); if (c) noCluster[c] = 1; noCluster[normId_(l[1])] = 1; });
  lista.forEach(function (p) {
    if (!noCluster[p[0]]) return;
    var k = p.slice(1).join('|');
    var arr = saida[p[0]] = saida[p[0]] || [];
    if (!arr.some(function (x) { return x.join('|') === k; })) arr.push(p.slice(1));
  });
  return saida;
}

// ---------------- CUSTO GERENCIAL (o custo final que o comercial considera) ----------------
// Vem da aba BASE LOJA (coluna CUSTOGERENCIAL, do arquivo de preço do sistema), da MESMA linha de onde sai o custo da
// loja ref.: Chave + loja ref.; se não achar a loja, a 1ª linha da Chave (a BASE LOJA vem ordenada pelo maior custo da
// última compra, a mesma que a busca da planilha pega). Guardado por cluster (30 min); a BASE LOJA nova troca a versão.
function novaVersaoCustoGer_() { try { CacheService.getScriptCache().put('cger_ver', Date.now().toString(36), 21600); } catch (e) {} }
function custosGerenciais_(ss, prefixo) {
  var cache = CacheService.getScriptCache(), ver = cache.get('cger_ver') || '0', k = 'cger_' + ver + '_' + prefixo;
  try {
    var idx = cache.get(k);
    if (idx) {
      var n = Number(idx), nomes = []; for (var i = 0; i < n; i++) nomes.push(k + '_' + i);
      var partes = cache.getAll(nomes), txt = '', ok = true;
      nomes.forEach(function (nm) { if (partes[nm] === undefined) ok = false; else txt += partes[nm]; });
      if (ok) return JSON.parse(txt);
    }
  } catch (e) {}
  var mapa = {}, aba = ss.getSheetByName('BASE LOJA');
  if (aba && aba.getLastRow() > 1) {
    var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(normTitulo_);
    var iCh = cab.indexOf('CHAVE'), iEmp = cab.indexOf('IDEMPRESA'), iGer = cab.indexOf('CUSTOGERENCIAL');
    if (iCh >= 0 && iGer >= 0) {
      var n2 = aba.getLastRow() - 1;
      var ch = aba.getRange(2, iCh + 1, n2, 1).getValues(), ger = aba.getRange(2, iGer + 1, n2, 1).getValues();
      var emp = iEmp >= 0 ? aba.getRange(2, iEmp + 1, n2, 1).getValues() : null;
      var pre = prefixo + '_';
      for (var r = 0; r < n2; r++) {
        var c = String(ch[r][0] || '').trim();
        if (c.indexOf(pre) !== 0) continue;
        var g = numero_(ger[r][0]); if (g === null || g <= 0) continue;
        if (!(c in mapa)) mapa[c] = g;                                   // 1ª linha da Chave
        if (emp) { var kl = c + '|' + normId_(emp[r][0]); if (!(kl in mapa)) mapa[kl] = g; } // Chave + loja
      }
    }
  }
  try {
    var s = JSON.stringify(mapa), TAM = 90000, itens = {}, q = 0;
    if (s.length < TAM * 30) { for (var j = 0; j < s.length; j += TAM) itens[k + '_' + (q++)] = s.slice(j, j + TAM); cache.putAll(itens, 1830); cache.put(k, String(q), 1800); }
  } catch (e) {}
  return mapa;
}
function aplicarCustoGerencial_(ss, dados) {
  if (!dados.linhas.length) return;
  var iG = CAMPOS_LINHA.indexOf('custoGer'), iL = CAMPOS_LINHA.indexOf('lojaRef');
  var mapa = custosGerenciais_(ss, String(dados.linhas[0][1]).split('_')[0]);
  dados.linhas.forEach(function (l) {
    var c = l[1], loja = normId_(l[iL]);
    var g = loja && (c + '|' + loja) in mapa ? mapa[c + '|' + loja] : mapa[c];
    l[iG] = g === undefined ? null : Math.round(g * 10000) / 10000;
  });
}

/** Cada produto EM PROMOÇÃO ganha a plataforma (pelo código do produto). */
function aplicarPlataformas_(ss, dados) {
  var mapa = plataformas_(ss), iPlat = CAMPOS_LINHA.indexOf('plataforma');
  dados.linhas.forEach(function (l) {
    var o = objetoLinha_(l);
    l[iPlat] = emPromo_(o) ? (mapa[normId_(o.cod)] || '') : '';
  });
}

// Colunas lidas "como aparecem na tela" (formato de R$, %, data); as outras vão pelo valor puro (bem mais rápido)
var CAMPOS_FORMATADOS = ['vendaMedia', 'qtdMedia', 'mgFinal'];

function colunasUsadas_(col) {
  return Object.keys(col).map(function (k) { return col[k]; }).filter(function (c) { return c >= 0; });
}

/** Texto formatado só das colunas que precisam: [linha][coluna] (o resto fica vazio). */
function textosFormatados_(aba, col, linhaIni, n) {
  var linhas = [];
  for (var i = 0; i < Math.max(n, 0); i++) linhas.push([]);
  if (n <= 0) return linhas;
  var cols = CAMPOS_FORMATADOS.map(function (k) { return col[k]; }).filter(function (c) { return c >= 0; })
    .concat([COL_AK - 1, COL_AL - 1, COL_AN - 1, COL_AQ - 1]);
  cols.forEach(function (c) {
    var v = aba.getRange(linhaIni, c + 1, n, 1).getDisplayValues();
    for (var i = 0; i < n; i++) linhas[i][c] = v[i][0];
  });
  return linhas;
}

/** Valor puro -> texto (data vira dd/mm/aaaa; número de código fica sem ".0"). */
function textoDe_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy');
  return String(v).trim();
}

// mapa de colunas guardado por 10 min: o salvamento não precisa ler o cabeçalho toda vez
function guardarColunas_(aba, col) {
  try { CacheService.getScriptCache().put('col_' + aba.getSheetId(), JSON.stringify(col), 600); } catch (e) {}
}
function colunasDaAba_(aba) {
  try { var c = CacheService.getScriptCache().get('col_' + aba.getSheetId()); if (c) return JSON.parse(c); } catch (e) {}
  var col = mapearColunas_(aba.getRange(acharLinhaCabecalhoAba_(aba), 1, 1, aba.getLastColumn()).getValues()[0]);
  guardarColunas_(aba, col);
  return col;
}

/** Uma linha do cluster no formato enviado ao site (na ordem de CAMPOS_LINHA). */
function montarLinha_(r, d, col, numLinha, decisao) {
  var pega = function (campo) {
    var c = col[campo];
    if (c < 0) return CAMPOS_NUMERO.indexOf(campo) >= 0 ? null : '';
    if (CAMPOS_NUMERO.indexOf(campo) >= 0) return numero_(r[c]);
    return d[c] !== undefined ? String(d[c]).trim() : textoDe_(r[c]);
  };
  var txt = function (c) { return d[c] !== undefined ? String(d[c]).trim() : textoDe_(r[c]); };
  return [
    numLinha, String(r[col.chave] || '').trim(), pega('depto'), pega('secao'), pega('categoria'), pega('grupo'), pega('subgrupo'),
    pega('comprador'), pega('ean'), pega('cod'), pega('desc'), pega('tamanho'), pega('vendaMedia'), pega('qtdMedia'), pega('curva'),
    pega('custo'), pega('atual'), pega('oferta'), pega('mgFinal'), pega('lojaRef'), pega('conc'), pega('precoMed'),
    pega('precoBH'), pega('valid'), pega('pesquisa'),
    numero_(r[COL_AJ - 1]), txt(COL_AK - 1), txt(COL_AL - 1),
    numero_(r[COL_AN - 1]), txt(COL_AN - 1),
    decisao || null,
    txt(COL_AQ - 1), pega('divisao'), pega('vendaAtual'), pega('lucroAtual'), pega('vendaSimul'), pega('lucroSimul')
  ];
}

/** Linha do cabeçalho = 1ª linha (entre as 30 primeiras) com "CHAVE" na coluna A. */
function acharCabecalho_(dados) {
  for (var i = 0; i < Math.min(dados.length, 30); i++) if (normTitulo_(dados[i][0]) === 'CHAVE') return i;
  return -1;
}

/** { campo: índice da coluna } a partir dos nomes; procura nome exato e, se não achar, "começa com". */
function mapearColunas_(cabecalho) {
  var cab = cabecalho.map(normTitulo_);
  var mapa = {};
  Object.keys(CAMPOS_POR_NOME).forEach(function (campo) {
    var nomes = CAMPOS_POR_NOME[campo], idx = -1;
    for (var n = 0; n < nomes.length && idx < 0; n++) idx = cab.indexOf(nomes[n]);
    for (var m = 0; m < nomes.length && idx < 0; m++) {
      for (var c = 0; c < cab.length; c++) if (cab[c].indexOf(nomes[m]) === 0) { idx = c; break; }
    }
    mapa[campo] = idx;
  });
  return mapa;
}

function numero_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v === null || v === undefined ? '' : v).replace(/R\$|\s/g, '');
  if (!s) return null;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  var n = Number(s);
  return isNaN(n) ? null : n;
}

function letraColuna_(n) {
  var s = '';
  while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// ---------------- CACHE DOS DADOS DE CADA CLUSTER ----------------
// Ler uma aba grande cheia de fórmulas é a parte lenta. O resultado fica guardado no servidor por 5 min
// (em pedaços, o cache do Google aceita no máximo 100 KB por item) e é apagado na hora em que alguém salva
// um preço daquele cluster — quem abrir depois já recebe o dado novo.
var CACHE_DADOS_SEG = 300;

function chaveCache_(aba) { return 'dados_' + aba.getSheetId(); }

function invalidarAba_(aba) {
  try { CacheService.getScriptCache().remove(chaveCache_(aba)); } catch (e) {}
}

function lerCacheAba_(aba) {
  try {
    var cache = CacheService.getScriptCache();
    var indice = cache.get(chaveCache_(aba));
    if (!indice) return null;
    var info = JSON.parse(indice); // { v: versão, n: pedaços }
    var nomes = [];
    for (var i = 0; i < info.n; i++) nomes.push(chaveCache_(aba) + '_' + info.v + '_' + i);
    var partes = cache.getAll(nomes);
    var txt = '';
    for (var j = 0; j < nomes.length; j++) { if (partes[nomes[j]] === undefined) return null; txt += partes[nomes[j]]; }
    return JSON.parse(txt);
  } catch (e) {
    return null;
  }
}

function gravarCacheAba_(aba, dados) {
  try {
    var txt = JSON.stringify(dados), TAM = 90000, versao = Date.now().toString(36), itens = {}, n = 0;
    if (txt.length > TAM * 90) return; // grande demais para o cache: lê sempre da planilha
    for (var i = 0; i < txt.length; i += TAM) itens[chaveCache_(aba) + '_' + versao + '_' + (n++)] = txt.slice(i, i + TAM);
    var cache = CacheService.getScriptCache();
    cache.putAll(itens, CACHE_DADOS_SEG + 30);
    cache.put(chaveCache_(aba), JSON.stringify({ v: versao, n: n }), CACHE_DADOS_SEG);
  } catch (e) {}
}

/** Dados de uma aba de cluster (do cache se tiver; senão lê a planilha). */
function dadosAba_(ss, aba, forcar) {
  if (!forcar) {
    var c = lerCacheAba_(aba);
    if (c) {
      var atualizado = renovarDecisoes_(ss, aba, c);
      if (atualizado) {
        // cache de antes da plataforma / do custo gerencial existirem: completa sem reler a planilha
        var iP = CAMPOS_LINHA.indexOf('plataforma'), iG = CAMPOS_LINHA.indexOf('custoGer');
        if (atualizado.linhas.length && atualizado.linhas[0].length <= iP) {
          atualizado.linhas.forEach(function (l) { while (l.length < iP) l.push(null); });
          try { aplicarPlataformas_(ss, atualizado); } catch (e) {}
        }
        if (atualizado.linhas.length && atualizado.linhas[0].length <= iG) {
          atualizado.linhas.forEach(function (l) { while (l.length < iG) l.push(null); });
          try { aplicarCustoGerencial_(ss, atualizado); } catch (e) {}
        }
        return atualizado;
      }
    }
  }

  // RÁPIDO: lê só até a última coluna usada pelo site, e o "texto formatado" só das poucas colunas que precisam dele
  var topo = aba.getRange(1, 1, Math.min(30, aba.getLastRow()), aba.getLastColumn()).getValues();
  var lc = acharCabecalho_(topo);
  if (lc < 0) throw new Error("A aba '" + aba.getName() + "' não tem o cabeçalho com CHAVE na coluna A.");
  var col = mapearColunas_(topo[lc]);
  guardarColunas_(aba, col);
  var ultimaCol = colunasUsadas_(col).reduce(function (m, c) { return Math.max(m, c + 1); }, COL_AQ);
  var nLinhas = aba.getLastRow() - (lc + 1);
  var valores = nLinhas > 0 ? aba.getRange(lc + 2, 1, nLinhas, ultimaCol).getValues() : [];
  var textos = textosFormatados_(aba, col, lc + 2, nLinhas);

  // subtítulo "CLUSTER 01 - Lj 1, 3, 14 e 16." — só vale se for do MESMO cluster da aba (abas copiadas podem ter o texto antigo)
  var subtitulo = '', numAba = numeroCluster_(aba.getName());
  for (var s = 0; s < lc; s++) {
    var t = String(topo[s][0] || '').trim();
    if (!/LJ\s*\d/i.test(t)) continue;
    var numTexto = numeroCluster_(t.split('-')[0]);
    if (numAba === null || numTexto === null || numTexto === numAba) subtitulo = t.replace(/^.*?-\s*/, '').replace(/\.$/, '');
    break;
  }

  var decisoes = lerDecisoes_(ss, aba.getName());
  var linhas = [];
  for (var i = 0; i < valores.length; i++) {
    var chave = String(valores[i][col.chave] || '').trim();
    if (!chave || chave.indexOf('_') < 0) continue;
    linhas.push(montarLinha_(valores[i], textos[i], col, lc + 2 + i, decisoes[chave]));
  }

  var dados = {
    aba: aba.getName(),
    nome: aba.getName().trim(), // nome da aba como está na planilha
    subtitulo: subtitulo,
    resumo: lerResumo_(aba),
    lojas: lojasDoCluster_(ss, aba, linhas.length ? String(linhas[0][1]).split('_')[0] : ''),
    avisoChave: avisoChave_(aba, linhas),
    titulos: { // nomes reais das colunas fixas, para conferência na tela
      aj: String(topo[lc][COL_AJ - 1] || ''), ak: String(topo[lc][COL_AK - 1] || ''),
      al: String(topo[lc][COL_AL - 1] || ''), an: String(topo[lc][COL_AN - 1] || '')
    },
    campos: CAMPOS_LINHA,
    linhas: linhas,
    lidoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm')
  };
  // promoção e produtos travados: preço atual já gravado na AJ (e a trava de cada produto vai junto para o site)
  try { aplicarTravasNaAba_(ss, aba, dados); } catch (e) { Logger.log('Travas em ' + aba.getName() + ': ' + e.message); }
  try { aplicarPlataformas_(ss, dados); } catch (e) { Logger.log('Plataformas em ' + aba.getName() + ': ' + e.message); }
  try { aplicarCustoGerencial_(ss, dados); } catch (e) { Logger.log('Custo gerencial em ' + aba.getName() + ': ' + e.message); }
  gravarCacheAba_(aba, dados);
  return dados;
}

/**
 * Dados guardados + o que muda quando alguém decide: coluna AJ e registro de decisões (2 leituras pequenas,
 * em vez de reler a aba inteira). Se a planilha mudou de lugar (linhas inseridas/apagadas), devolve null e
 * o cluster é lido de novo por completo.
 */
function renovarDecisoes_(ss, aba, dados) {
  try {
    if (!dados.linhas.length) return dados;
    var iAj = CAMPOS_LINHA.indexOf('aj'), iDec = CAMPOS_LINHA.indexOf('decisao');
    var primeira = dados.linhas[0][0], ultima = dados.linhas[dados.linhas.length - 1][0], n = ultima - primeira + 1;
    var chaves = aba.getRange(primeira, 1, n, 1).getValues();
    var ajs = aba.getRange(primeira, COL_AJ, n, 1).getValues();
    var dec = lerDecisoes_(ss, aba.getName());
    for (var i = 0; i < dados.linhas.length; i++) {
      var l = dados.linhas[i], k = l[0] - primeira;
      if (String(chaves[k][0]).trim() !== l[1]) return null; // linhas mudaram de lugar
      l[iAj] = numero_(ajs[k][0]);
      l[iDec] = dec[l[1]] || null;
    }
    return dados;
  } catch (e) {
    return null;
  }
}

/** Chamado pelo site: lista de clusters + produtos do cluster escolhido. forcar = botão ↻ Atualizar (ignora o cache). */
function getDados(token, nomeAba, forcar) {
  var usuario = usuarioDoToken_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abas = abasCluster_(ss);
  if (!abas.length) throw new Error('Nenhuma aba de CLUSTER encontrada na planilha.');
  var aba = abas.filter(function (a) { return a.getName() === nomeAba; })[0] || abas[0];
  var info = infoAcesso_(usuario);
  if (info.barrado) return { barrado: true, bloqueio: info.bloqueio, usuario: usuario, token: gerarTokenSSO_(usuario) };

  var dados = dadosAba_(ss, aba, !!forcar);
  dados.usuario = usuario;
  dados.podeEditar = info.podeEditar;
  dados.papel = info.papel; dados.adm = info.adm; dados.bloqueio = info.bloqueio;
  dados.comprador = compradorDoUsuario_(usuario, compradoresDaAba_(dados));
  dados.foto = fotoDoUsuario_(usuario);
  dados.token = gerarTokenSSO_(usuario); // passe renovado: o site aberto o dia todo não perde o login
  dados.clusters = abas.map(function (a) { return { aba: a.getName(), nome: a.getName().trim() }; });
  dados.finalizacoes = lerFinalizacoes_(ss)[aba.getName()] || {};
  dados.semana = semanaAtual_();
  try { dados.promosProduto = promosDoCluster_(ss, dados); } catch (e) { dados.promosProduto = {}; }
  return dados;
}

// ---------------- DECISÕES ----------------
function abaDecisoes_(ss, criar) {
  var aba = ss.getSheetByName(ABA_DECISOES);
  if (!aba && criar) {
    aba = protegerAbaNova_(ss.insertSheet(ABA_DECISOES));
    aba.appendRow(['DATA', 'USUÁRIO', 'CLUSTER', 'CHAVE', 'PRODUTO', 'DECISÃO', 'PREÇO AJUSTE (AJ)',
      'VALOR PLANILHA (AN)', 'PREÇO ATUAL', 'EM PROMOÇÃO', 'JUSTIFICATIVA', 'ID ENVIO']);
    aba.getRange('A1:L1').setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

/** Registro de decisões (A:F), lido UMA vez por chamada ao servidor (o painel usava várias leituras). */
var REGISTRO_MEMO_ = null;
function registroDecisoes_(ss) {
  if (REGISTRO_MEMO_) return REGISTRO_MEMO_;
  var aba = abaDecisoes_(ss, false);
  REGISTRO_MEMO_ = (!aba || aba.getLastRow() < 2) ? [] : aba.getRange(2, 1, aba.getLastRow() - 1, 6).getDisplayValues();
  return REGISTRO_MEMO_;
}

/**
 * Última decisão de cada CHAVE do cluster: { chave: { t: 'AJ'|'AN', u, d } }
 * RÁPIDO: o registro só cresce (linhas novas no fim). A memória rápida guarda o resultado até a linha N;
 * na próxima vez só as linhas NOVAS são lidas. Se o registro foi limpo ou mexido (1ª linha diferente,
 * menos linhas), lê tudo de novo — nunca mostra decisão errada.
 */
function lerDecisoes_(ss, nomeAba) {
  var aba = abaDecisoes_(ss, false);
  if (!aba) return {};
  var ultima = aba.getLastRow();
  if (ultima < 2) return {};
  var chave = 'dec_' + String(nomeAba).slice(0, 200);
  var primeira = aba.getRange(2, 1, 1, 6).getDisplayValues()[0].join('|'); // "assinatura" do registro
  var c = lerCacheGrande_(chave), mapa = {}, desde = 2;
  if (c && c.p === primeira && c.n <= ultima) { mapa = c.m; desde = c.n + 1; }
  if (desde <= ultima) {
    var dados = aba.getRange(desde, 1, ultima - desde + 1, 6).getDisplayValues();
    for (var i = 0; i < dados.length; i++) {
      if (dados[i][2] !== nomeAba) continue;
      mapa[dados[i][3]] = { t: dados[i][5], u: dados[i][1], d: dados[i][0] };
    }
    gravarCacheGrande_(chave, { n: ultima, p: primeira, m: mapa }, 600);
  }
  return mapa;
}

// (memória rápida em pedaços: gravarCacheGrande_ / lerCacheGrande_ ficam na parte de ALTERAÇÕES)

function textoSeguro_(texto) {
  var s = texto === null || texto === undefined ? '' : String(texto);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/**
 * Chamado pelo site.
 * tipo 'AJ' = grava o preço na coluna AJ · tipo 'AN' = acata o valor da planilha (AJ fica vazia; AN não muda).
 * Produto em promoção (AK preenchida) só é alterado com confirmarPromo = true.
 */
function salvarDecisao(token, nomeAba, chave, linhaInformada, tipo, preco, justificativa, confirmarPromo, idEnvio, semana) {
  var usuario = usuarioDoToken_(token);
  if (tipo !== 'AJ' && tipo !== 'AN') return { sucesso: false, definitivo: true, mensagem: 'Decisão inválida.' };

  // SALVAMENTO GARANTIDO: o site reenvia até receber resposta; o mesmo envio nunca é gravado duas vezes
  var cache = CacheService.getScriptCache();
  var chaveEnvio = idEnvio ? 'env_' + String(idEnvio).slice(0, 80) : '';
  if (chaveEnvio) { var ja = cache.get(chaveEnvio); if (ja) return JSON.parse(ja); }
  if (semana && semana !== semanaAtual_()) {
    return { sucesso: false, definitivo: true, semanaFechada: true,
      mensagem: 'O administrador fechou a semana antes deste preço ser gravado. Ele NÃO foi salvo — atualize a página e faça de novo, se ainda for preciso.' };
  }

  if (!podeEditarCache_(usuario)) return { sucesso: false, definitivo: true, mensagem: motivoSemPermissao_(usuario) };

  var valor = '';
  if (tipo === 'AJ') {
    valor = numero_(preco);
    if (valor === null || valor <= 0 || valor > 100000) return { sucesso: false, definitivo: true, mensagem: 'Informe um preço válido.' };
    valor = Math.round(valor * 100) / 100;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(nomeAba);
  if (!aba || !/CLUSTER/i.test(aba.getName())) return { sucesso: false, definitivo: true, mensagem: 'Cluster não encontrado.' };
  var travado = travaDoProduto_(lerTravas_(ss), nomeAba, chave);
  if (travado) return { sucesso: false, definitivo: true, travado: true,
    mensagem: '🔒 Produto travado (' + travado.motivo + ') — o preço não pode ser alterado. Para mudar, destrave antes.' };

  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tentando de novo...' }; }
  try {
    // confere a linha pela CHAVE (a planilha pode ter mudado desde que o site carregou)
    var linha = Number(linhaInformada);
    var chaveNaLinha = linha > 1 ? String(aba.getRange(linha, 1).getValue()).trim() : '';
    if (chaveNaLinha !== chave) {
      var colA = aba.getRange(1, 1, aba.getLastRow(), 1).getValues();
      linha = 0;
      for (var i = 0; i < colA.length; i++) if (String(colA[i][0]).trim() === chave) { linha = i + 1; break; }
      if (!linha) return { sucesso: false, definitivo: true, mensagem: 'Produto não encontrado no cluster. Clique em ↻ Atualizar.' };
    }

    var col = colunasDaAba_(aba);
    var ultima = colunasUsadas_(col).reduce(function (m, c) { return Math.max(m, c + 1); }, COL_AQ);
    var info = aba.getRange(linha, 1, 1, ultima).getValues()[0];
    var promo = textoDe_(info[COL_AK - 1]);
    var emPromoAqui = !!promo && !/^(N|NAO|NÃO|-|0|FALSE|FALSO)$/i.test(promo);
    // em promoção o simulado (AN) nunca sai: só um preço DIGITADO (AJ) e confirmado muda o preço
    if (emPromoAqui && tipo === 'AN') {
      return { sucesso: false, definitivo: true, promoSemAN: true,
        mensagem: '🔥 Produto em promoção: o preço simulado (AN) não vale durante a promoção. Para mudar, digite o novo preço e confirme.' };
    }
    if (emPromoAqui && !confirmarPromo) {
      return { sucesso: false, definitivo: true, precisaConfirmar: true, mensagem: 'Produto em promoção no período ' + textoDe_(info[COL_AL - 1]) + '.' };
    }

    // ANÁLISE JÁ FINALIZADA pelo comprador do produto: só o time de PRICING (ADM ou AUXILIAR na aba ACESSO) altera,
    // e com OBSERVAÇÃO obrigatória. O comprador precisa reabrir a análise para mudar.
    var compProduto = col.comprador >= 0 ? normTitulo_(info[col.comprador]) : '';
    var finProduto = null;
    if (compProduto) {
      var finsCl = lerFinalizacoes_(ss)[nomeAba] || {};
      Object.keys(finsCl).forEach(function (k) { if (normTitulo_(k) === compProduto) finProduto = finsCl[k]; });
    }
    var posFinal = !!(finProduto && finProduto.status === 'FINALIZADO');
    if (posFinal) {
      if (!ehPricing_(papelCache_(usuario)))
        return { sucesso: false, definitivo: true, finalizado: true,
          mensagem: 'A análise de ' + compProduto + ' neste cluster já foi finalizada (' + finProduto.d + '). Para mudar, reabra a análise (botão Reabrir).' };
      if (String(justificativa || '').trim().length < 5)
        return { sucesso: false, definitivo: true, precisaObservacao: true,
          mensagem: 'A análise de ' + compProduto + ' já foi finalizada: escreva a observação da alteração.' };
    }

    aba.getRange(linha, COL_AJ).setValue(valor); // SÓ a coluna AJ
    REGISTRO_MEMO_ = null; try { CacheService.getScriptCache().remove('painel'); } catch (e) {}
    var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
    abaDecisoes_(ss, true).appendRow([
      agora, textoSeguro_(usuario), nomeAba, textoSeguro_(chave),
      textoSeguro_(col.desc >= 0 ? textoDe_(info[col.desc]) : ''), tipo, valor,
      textoSeguro_(textoDe_(info[COL_AN - 1])), col.atual >= 0 ? info[col.atual] : '',
      promo ? textoSeguro_(promo + ' ' + textoDe_(info[COL_AL - 1])) : '',
      textoSeguro_((posFinal ? 'APÓS FINALIZAR (pricing): ' : '') + (justificativa || '')),
      textoSeguro_(idEnvio || '')
    ]);
    SpreadsheetApp.flush(); // garante que ficou gravado antes de responder "salvo"

    var resposta = { sucesso: true, linha: linha, aj: valor === '' ? null : valor, decisao: { t: tipo, u: usuario, d: agora } };
    if (chaveEnvio) { try { cache.put(chaveEnvio, JSON.stringify(resposta), 21600); } catch (e) {} }
    return resposta;
  } finally {
    trava.releaseLock();
  }
}


/**
 * Chamado pelo site depois que os preços foram salvos: devolve as linhas recalculadas pela planilha
 * (MG final, preço simulado...) e o resumo AI1:AK5 atualizado.
 */
function lerLinhas(token, nomeAba, numerosLinha) {
  if (infoAcesso_(usuarioDoToken_(token)).barrado) return { linhas: [], resumo: [] };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(nomeAba);
  if (!aba) return { linhas: [], resumo: [] };
  var col = colunasDaAba_(aba);
  var ultima = colunasUsadas_(col).reduce(function (m, c) { return Math.max(m, c + 1); }, COL_AQ);
  var decisoes = lerDecisoes_(ss, aba.getName());
  var nums = (numerosLinha || []).slice(0, 200).map(Number).filter(function (n) { return n > 1; });
  if (!nums.length) return { linhas: [], resumo: lerResumo_(aba) };
  // RÁPIDO: UMA leitura do bloco que vai da menor à maior linha pedida (em vez de uma leitura por linha)
  var ini = Math.min.apply(null, nums), fim = Math.max.apply(null, nums);
  var bloco = null, textos = null;
  if (fim - ini < 600) {
    bloco = aba.getRange(ini, 1, fim - ini + 1, ultima).getValues();
    textos = textosFormatados_(aba, col, ini, fim - ini + 1);
  }
  var linhas = nums.map(function (n) {
    var r = bloco ? bloco[n - ini] : aba.getRange(n, 1, 1, ultima).getValues()[0];
    var d = textos ? textos[n - ini] : textosFormatados_(aba, col, n, 1)[0];
    return montarLinha_(r, d, col, n, decisoes[String(r[col.chave] || '').trim()]);
  });
  return { linhas: linhas, resumo: lerResumo_(aba) };
}


function acharLinhaCabecalhoAba_(aba) {
  var colA = aba.getRange(1, 1, Math.min(30, aba.getLastRow()), 1).getValues();
  for (var i = 0; i < colA.length; i++) if (normTitulo_(colA[i][0]) === 'CHAVE') return i + 1;
  return 1;
}

// ---------------- STATUS DE CADA PRODUTO ----------------
// AJ = tem preço de ajuste · AN = comprador acatou o simulado · OK = simulado igual ao atual (nada a decidir)
// pendente = simulado diferente do atual e ninguém decidiu ainda
function objetoLinha_(arr) {
  var o = {};
  CAMPOS_LINHA.forEach(function (c, i) { o[c] = arr[i]; });
  return o;
}
function statusLinha_(o) {
  if (o.aj !== null && o.aj !== '' && o.aj !== undefined) return 'AJ';
  if (o.decisao && o.decisao.t === 'AN') return 'AN';
  if (o.an !== null && o.atual !== null && Math.abs(o.an - o.atual) < 0.005) return 'OK';
  return 'pendente';
}
function emPromo_(o) {
  var p = normTitulo_(o.promo);
  return !!p && !/^(N|NAO|-|0|FALSO|FALSE)$/.test(p);
}

/** Totais de uma lista de produtos (objetos). */
function estatisticas_(lista) {
  var e = { produtos: lista.length, OK: 0, AN: 0, AJ: 0, pendente: 0, promoAlterado: 0, simuladoAbaixo: 0, simuladoAcima: 0, ajAbaixoCusto: 0,
    vendaAtual: 0, vendaSimul: 0, lucroAtual: 0, lucroSimul: 0, aumentando: 0, diminuindo: 0, mantidos: 0 };
  lista.forEach(function (o) {
    var st = statusLinha_(o);
    e[st]++;
    if (st === 'AJ' && emPromo_(o)) e.promoAlterado++;
    if (st === 'AJ' && o.custo && o.aj < o.custo) e.ajAbaixoCusto++;
    if (o.an !== null && o.atual !== null && o.an < o.atual - 0.004) e.simuladoAbaixo++;
    if (o.an !== null && o.atual !== null && o.an > o.atual + 0.004) e.simuladoAcima++;
    // evolução: dos produtos JÁ decididos (AJ ou AN), quantos vão subir / descer de preço em relação ao atual
    var final = st === 'AJ' ? o.aj : st === 'AN' ? o.an : null;
    if (final !== null && o.atual !== null) {
      if (final > o.atual + 0.004) e.aumentando++;
      else if (final < o.atual - 0.004) e.diminuindo++;
      else e.mantidos++;
    }
    e.vendaAtual += Number(o.vendaAtual) || 0; e.vendaSimul += Number(o.vendaSimul) || 0;
    e.lucroAtual += Number(o.lucroAtual) || 0; e.lucroSimul += Number(o.lucroSimul) || 0;
  });
  e.decididos = e.produtos - e.pendente;
  e.aDecidir = e.produtos - e.OK;          // os que precisam de decisão (OK = simulado igual ao atual, não precisa)
  e.decididosDecisao = e.AJ + e.AN;        // quantos desses já foram decididos
  return e;
}

// ---------------- FINALIZAÇÃO DO COMPRADOR ----------------
// Aba "FINALIZACOES" (criada sozinha): cada vez que um comprador confirma que terminou um cluster (ou reabre)
var ABA_FINALIZACOES = 'FINALIZACOES';
function abaFinalizacoes_(ss, criar) {
  var aba = ss.getSheetByName(ABA_FINALIZACOES);
  if (!aba && criar) {
    aba = protegerAbaNova_(ss.insertSheet(ABA_FINALIZACOES));
    aba.appendRow(['DATA', 'USUÁRIO', 'COMPRADOR', 'CLUSTER', 'STATUS', 'PRODUTOS', 'OK (IGUAL)', 'ACATADOS (AN)', 'AJUSTES (AJ)',
      'PENDENTES', 'PROMOÇÃO ALTERADA', 'VENDA ATUAL', 'VENDA SIMUL', 'LUCRO ATUAL', 'LUCRO SIMUL', 'OBSERVAÇÃO']);
    aba.getRange('A1:P1').setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}

/** Situação mais recente de cada comprador em cada cluster: { aba: { COMPRADOR: { status, d, u, pend } } } */
function lerFinalizacoes_(ss) {
  var aba = abaFinalizacoes_(ss, false), mapa = {};
  if (!aba || aba.getLastRow() < 2) return mapa;
  var dados = aba.getRange(2, 1, aba.getLastRow() - 1, 10).getDisplayValues();
  dados.forEach(function (r) {
    if (!r[2] || !r[3]) return;
    (mapa[r[3]] = mapa[r[3]] || {})[String(r[2]).toUpperCase()] = { status: r[4], d: r[0], u: r[1], pend: Number(r[9]) || 0 };
  });
  return mapa;
}

/** Chamado pelo site: o comprador confirma que terminou (ou reabre) a análise dele no cluster. */
/**
 * compradorAlvo (opcional): o ADM finaliza/aprova a análise de QUALQUER comprador. Sem ele, cada um finaliza a própria.
 * Ao finalizar, os produtos sem preço digitado (pendentes) são decididos sozinhos:
 *   · fora de promoção -> AN (acata o simulado; a coluna AJ fica vazia, a planilha já usa o AN)
 *   · EM PROMOÇÃO      -> AJ = PREÇO ATUAL (não acata a sugestão: o preço não muda durante a promoção)
 */
function finalizarAnalise(token, nomeAba, observacao, reabrir, compradorAlvo) {
  var usuario = usuarioDoToken_(token);
  if (!podeEditarCache_(usuario)) return { sucesso: false, mensagem: motivoSemPermissao_(usuario) };
  var adm = ehAdm_(papelCache_(usuario));
  var alvo = normTitulo_(compradorAlvo || '');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(nomeAba);
  // (o Google cria um objeto novo a cada consulta da aba: comparar pelo NOME, nunca pelo objeto)
  if (!aba || !/CLUSTER/i.test(aba.getName())) return { sucesso: false, mensagem: 'Cluster "' + nomeAba + '" não encontrado.' };
  var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  var status = reabrir ? 'REABERTO' : 'FINALIZADO';
  // RÁPIDO: a leitura pesada (cluster inteiro, se a cópia guardada expirou) acontece ANTES da trava.
  // Dentro da trava só ficam as 2 leituras pequenas (coluna AJ + registro) e a gravação — assim várias
  // finalizações ao mesmo tempo esperam pouco umas pelas outras.
  try { dadosAba_(ss, aba, false); } catch (err) {}
  var trava = LockService.getScriptLock();
  try { trava.waitLock(90000); } catch (err) { return { sucesso: false, ocupada: true, mensagem: 'A planilha está ocupada (outra finalização demorando). Tente de novo.' }; }
  var e, comprador, autoAN = [], autoAJ = [];
  SEGURANDO_TRAVA_ = true;
  try {
    // lido DENTRO da trava: nenhum preço salvo ao mesmo tempo fica de fora.
    // RÁPIDO: usa o cluster guardado e relê só a coluna AJ + o registro de decisões (o que muda na análise);
    // o resto da linha só muda quando a planilha é atualizada, e aí o guardado é descartado.
    REGISTRO_MEMO_ = null;
    var dados = dadosAba_(ss, aba, false);
    var nomesCl = compradoresDaAba_(dados);
    var proprio = compradorDoUsuario_(usuario, nomesCl);
    if (alvo && alvo !== normTitulo_(proprio) && !adm) return { sucesso: false, mensagem: 'Só ADM finaliza a análise de outro comprador.' };
    // compara SEM acento (o filtro manda "JOAO", a planilha tem "JOÃO"), mas grava com o nome como está no cluster
    var chaveComp = alvo || normTitulo_(proprio);
    comprador = nomesCl.filter(function (n) { return normTitulo_(n) === chaveComp; })[0] || String(alvo || proprio).toUpperCase();
    var meus = dados.linhas.map(objetoLinha_).filter(function (o) { return normTitulo_(o.comprador) === chaveComp; });
    // sem produtos neste cluster: nada a analisar -> registra como finalizado (não dá erro)

    if (!reabrir) {
      var linhasDec = [];
      var iAjL = CAMPOS_LINHA.indexOf('aj'), iDecL = CAMPOS_LINHA.indexOf('decisao'), porChave = {};
      dados.linhas.forEach(function (l) { porChave[l[1]] = l; }); // para atualizar a cópia guardada (sem reler a aba depois)
      meus.forEach(function (o) {
        if (statusLinha_(o) !== 'pendente') return;
        var lg = porChave[o.chave];
        if (emPromo_(o)) {
          if (o.atual === null || o.atual === undefined || o.atual === '') return; // sem preço atual: continua pendente
          aba.getRange(o.linha, COL_AJ).setValue(o.atual); // SÓ a coluna AJ
          o.aj = o.atual; o.decisao = { t: 'AJ', u: usuario, d: agora };
          if (lg) { lg[iAjL] = o.atual; lg[iDecL] = o.decisao; }
          autoAJ.push({ chave: o.chave, aj: o.atual });
          linhasDec.push([agora, textoSeguro_(usuario), nomeAba, textoSeguro_(o.chave), textoSeguro_(o.desc || ''), 'AJ', o.atual,
            textoSeguro_(o.anTexto || ''), o.atual, textoSeguro_((o.promo + ' ' + (o.periodo || '')).trim()),
            'Promoção: mantido o preço atual (automático ao finalizar)', '']);
          return;
        }
        o.decisao = { t: 'AN', u: usuario, d: agora };
        if (lg) lg[iDecL] = o.decisao;
        autoAN.push(o.chave);
        linhasDec.push([agora, textoSeguro_(usuario), nomeAba, textoSeguro_(o.chave), textoSeguro_(o.desc || ''), 'AN', '',
          textoSeguro_(o.anTexto || ''), o.atual === null ? '' : o.atual, '', 'AN automático ao finalizar (sem preço digitado)', '']);
      });
      if (linhasDec.length) {
        var dec = abaDecisoes_(ss, true);
        dec.getRange(dec.getLastRow() + 1, 1, linhasDec.length, linhasDec[0].length).setValues(linhasDec);
        // a cópia guardada já tem as decisões novas: regrava em vez de apagar (quem abrir o cluster não espera reler tudo)
        REGISTRO_MEMO_ = null; gravarCacheAba_(aba, dados);
        try { CacheService.getScriptCache().remove('painel'); } catch (x) {}
      }
    }
    e = estatisticas_(meus);
    var obs = String(observacao || '');
    if (!meus.length) obs = 'Sem produtos deste comprador no cluster' + (obs ? ' · ' + obs : '');
    if (chaveComp !== normTitulo_(proprio)) obs =('Aprovado pelo ADM ' + compradorDoLogin_(usuario) + (obs ? ' · ' + obs : ''));
    abaFinalizacoes_(ss, true).appendRow([agora, textoSeguro_(usuario), comprador, nomeAba, status, e.produtos, e.OK, e.AN, e.AJ,
      e.pendente, e.promoAlterado, e.vendaAtual, e.vendaSimul, e.lucroAtual, e.lucroSimul, textoSeguro_(obs)]);
    SpreadsheetApp.flush();
  } finally {
    SEGURANDO_TRAVA_ = false;
    trava.releaseLock();
  }
  return { sucesso: true, status: status, d: agora, u: usuario, comprador: comprador, estatisticas: e,
    autoAN: autoAN, autoAJ: autoAJ, promoPendentes: e.pendente };
}

/** Leve: a situação registrada de UM comprador num cluster (o site confere quando a resposta do Finalizar não chega). */
function situacaoFinalizacao(token, nomeAba, comprador) {
  usuarioDoToken_(token);
  var doCl = lerFinalizacoes_(SpreadsheetApp.getActiveSpreadsheet())[nomeAba] || {}, alvo = normTitulo_(comprador);
  var nome = Object.keys(doCl).filter(function (n) { return normTitulo_(n) === alvo; })[0];
  return { sucesso: true, fin: nome ? doCl[nome] : null };
}

// ---------------- CHAMADOS (comprador → ADM) ----------------
// Aba "CHAMADOS" (criada sozinha). Qualquer usuário logado abre um chamado (geral ou sobre um produto);
// o ADM vê todos, responde e resolve; cada um vê os próprios. Não é apagado no fechamento da semana.
var ABA_CHAMADOS = 'CHAMADOS';
var CAB_CHAMADOS = ['Nº', 'ABERTO EM', 'USUÁRIO', 'COMPRADOR', 'CLUSTER', 'CHAVE', 'PRODUTO', 'ASSUNTO', 'MENSAGEM',
  'STATUS', 'RESPOSTA', 'RESPONDIDO POR', 'RESPONDIDO EM'];
var ASSUNTOS_CHAMADO = ['Custo errado', 'Preço / concorrente', 'Cadastro do produto', 'Promoção', 'Cluster / lojas', 'Sugestão', 'Outro'];
var STATUS_CHAMADO = ['ABERTO', 'RESPONDIDO', 'RESOLVIDO'];

function abaChamados_(ss, criar) {
  var aba = ss.getSheetByName(ABA_CHAMADOS);
  if (!aba && criar) {
    aba = protegerAbaNova_(ss.insertSheet(ABA_CHAMADOS));
    aba.getRange(1, 1, 1, CAB_CHAMADOS.length).setValues([CAB_CHAMADOS]).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}
function objetoChamado_(r) {
  return { id: Number(r[0]) || r[0], d: r[1], u: r[2], comprador: r[3], cluster: r[4], chave: r[5], produto: r[6], assunto: r[7],
    msg: r[8], status: r[9] || 'ABERTO', resp: r[10], ru: r[11], rd: r[12] };
}

/** Abre um chamado. info: { cluster, chave, produto, assunto, mensagem } */
function abrirChamado(token, info) {
  var usuario = usuarioDoToken_(token);
  info = info || {};
  var msg = String(info.mensagem || '').trim();
  if (msg.length < 3) return { sucesso: false, mensagem: 'Escreva a mensagem do chamado.' };
  if (msg.length > 2000) return { sucesso: false, mensagem: 'Mensagem longa demais (máx. 2.000 caracteres).' };
  var assunto = ASSUNTOS_CHAMADO.indexOf(info.assunto) >= 0 ? info.assunto : 'Outro';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  var linha;
  try {
    var aba = abaChamados_(ss, true);
    var ultima = aba.getLastRow();
    var id = ultima > 1 ? (Number(aba.getRange(ultima, 1).getValue()) || ultima - 1) + 1 : 1; // último Nº + 1 (não repete se apagarem uma linha)
    linha = [id, agora, textoSeguro_(usuario), compradorDoUsuario_(usuario, []), textoSeguro_(String(info.cluster || '').slice(0, 80)),
      textoSeguro_(String(info.chave || '').slice(0, 80)), textoSeguro_(String(info.produto || '').slice(0, 200)), assunto,
      textoSeguro_(msg), 'ABERTO', '', '', ''];
    aba.getRange(ultima + 1, 1, 1, linha.length).setValues([linha]);
    SpreadsheetApp.flush();
  } finally {
    trava.releaseLock();
  }
  return { sucesso: true, chamado: objetoChamado_(linha.map(String)) };
}

/** ADM: todos os chamados · demais: os próprios. Mais novos primeiro. */
function listarChamados(token) {
  var usuario = usuarioDoToken_(token);
  var adm = ehAdm_(papelCache_(usuario));
  var aba = abaChamados_(SpreadsheetApp.getActiveSpreadsheet(), false);
  var lista = [];
  if (aba && aba.getLastRow() > 1) {
    lista = aba.getRange(2, 1, aba.getLastRow() - 1, CAB_CHAMADOS.length).getDisplayValues()
      .filter(function (r) { return r[0] !== '' && (adm || normalizarUsuario_(r[2]) === normalizarUsuario_(usuario)); })
      .map(objetoChamado_).reverse();
  }
  var conta = function (s) { return lista.filter(function (c) { return c.status === s; }).length; };
  return { sucesso: true, adm: adm, assuntos: ASSUNTOS_CHAMADO, chamados: lista,
    abertos: conta('ABERTO'), respondidos: conta('RESPONDIDO'), resolvidos: conta('RESOLVIDO') };
}

/** Só ADM: responde e/ou muda a situação (ABERTO, RESPONDIDO, RESOLVIDO). */
function responderChamado(token, id, resposta, status) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO respondem chamados.' };
  if (STATUS_CHAMADO.indexOf(status) < 0) return { sucesso: false, mensagem: 'Situação inválida.' };
  var resp = String(resposta || '').trim();
  if (resp.length > 2000) return { sucesso: false, mensagem: 'Resposta longa demais (máx. 2.000 caracteres).' };
  var ss = SpreadsheetApp.getActiveSpreadsheet(), aba = abaChamados_(ss, false);
  if (!aba || aba.getLastRow() < 2) return { sucesso: false, mensagem: 'Chamado não encontrado.' };
  var trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  try {
    var ids = aba.getRange(2, 1, aba.getLastRow() - 1, 1).getDisplayValues();
    var i = ids.findIndex(function (r) { return String(r[0]) === String(id); });
    if (i < 0) return { sucesso: false, mensagem: 'Chamado nº ' + id + ' não encontrado.' };
    var faixa = aba.getRange(i + 2, 1, 1, CAB_CHAMADOS.length), r = faixa.getDisplayValues()[0];
    var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
    if (!resp && status === 'RESPONDIDO' && !r[10]) return { sucesso: false, mensagem: 'Escreva a resposta.' };
    r[9] = status;
    // grava só STATUS (e a resposta nova, se houver): o que já está na aba não é regravado
    if (resp) {
      aba.getRange(i + 2, 10, 1, 4).setValues([[status, textoSeguro_(resp), textoSeguro_(usuario), agora]]);
      r[10] = resp; r[11] = usuario; r[12] = agora;
    } else aba.getRange(i + 2, 10).setValue(status);
    SpreadsheetApp.flush();
    return { sucesso: true, chamado: objetoChamado_(r) };
  } finally {
    trava.releaseLock();
  }
}

// ---------------- FOLHETOS DO CONCORRENTE (PDFs da pasta "Batida de Preço" no Drive) ----------------
// Basta soltar o PDF na pasta principal (ou numa subpasta com "FOLHETO" no nome) que ele aparece no site.
// O site lê o PDF pela conta do dono (implantação "Executar como: Eu"): o comprador não precisa de acesso ao Drive
// e o compartilhamento dos arquivos não é alterado. Só PDFs DESSAS pastas podem ser abertos.
var PASTA_FOLHETOS_ID = 'COLE_AQUI_O_ID_DA_PASTA_BATIDA_DE_PRECO'; // pasta "Batida de Preço"
var FOLHETO_MAX_MB = 35;

function pastasDeFolhetos_() {
  var raiz = DriveApp.getFolderById(PASTA_FOLHETOS_ID), pastas = [raiz], sub = raiz.getFolders();
  while (sub.hasNext()) { var p = sub.next(); if (/FOLHETO/i.test(p.getName())) pastas.push(p); }
  return pastas;
}

/** Lista dos folhetos (PDF), mais novos primeiro. */
function listarFolhetos(token) {
  usuarioDoToken_(token);
  var lista = [];
  pastasDeFolhetos_().forEach(function (pasta) {
    var it = pasta.getFilesByType(MimeType.PDF);
    while (it.hasNext()) {
      var f = it.next();
      if (f.isTrashed && f.isTrashed()) continue;
      var data = f.getLastUpdated();
      lista.push({ id: f.getId(), nome: f.getName().replace(/\.pdf$/i, ''), ts: data.getTime(),
        data: Utilities.formatDate(data, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'), mb: Math.round(f.getSize() / 104857.6) / 10,
        pasta: pasta.getId() === PASTA_FOLHETOS_ID ? '' : pasta.getName() });
    }
  });
  lista.sort(function (a, b) { return b.ts - a.ts; });
  return { sucesso: true, folhetos: lista };
}

/** Conteúdo de UM folheto (PDF em base64) — só se estiver numa das pastas de folhetos. */
function abrirFolheto(token, id) {
  usuarioDoToken_(token);
  var f;
  try { f = DriveApp.getFileById(String(id)); } catch (e) { return { sucesso: false, mensagem: 'Folheto não encontrado.' }; }
  var permitidas = pastasDeFolhetos_().map(function (p) { return p.getId(); }), pais = f.getParents(), ok = false;
  while (pais.hasNext()) { if (permitidas.indexOf(pais.next().getId()) >= 0) { ok = true; break; } }
  if (!ok || f.getMimeType() !== MimeType.PDF) return { sucesso: false, mensagem: 'Este arquivo não é um folheto da pasta Batida de Preço.' };
  if (f.getSize() > FOLHETO_MAX_MB * 1048576) return { sucesso: false, mensagem: 'Folheto grande demais para abrir no site (' + Math.round(f.getSize() / 1048576) + ' MB). Abra pelo Drive.', link: f.getUrl() };
  return { sucesso: true, id: f.getId(), nome: f.getName().replace(/\.pdf$/i, ''), link: f.getUrl(), base64: Utilities.base64Encode(f.getBlob().getBytes()) };
}

// ---------------- PRODUTOS TRAVADOS (preço que não pode mudar) ----------------
// Aba "PRODUTOS TRAVADOS" (criada sozinha). O comprador trava um produto (só neste cluster ou em TODOS, pelo código da
// família), com motivo e validade opcional. Produto travado: AJ = PREÇO ATUAL e o site não deixa alterar.
// Produto EM PROMOÇÃO (coluna AK): AJ = preço atual automático (o comprador ainda pode mudar com justificativa).
// As travas não são apagadas no Fechar semana: na leitura seguinte o preço atual volta para a AJ sozinho.
var ABA_TRAVADOS = 'PRODUTOS TRAVADOS';
var CAB_TRAVADOS = ['Nº', 'DATA', 'USUÁRIO', 'COMPRADOR', 'VALE EM', 'CHAVE', 'CÓD FAMÍLIA', 'PRODUTO', 'MOTIVO', 'VÁLIDO ATÉ',
  'STATUS', 'REMOVIDO POR', 'REMOVIDO EM'];
var MOTIVOS_TRAVA = ['Acordo com fornecedor', 'Preço tabelado / sugerido pela indústria', 'Estratégico (preço de combate)', 'Outro'];
var TODOS_CLUSTERS = 'TODOS OS CLUSTERS';
var SEGURANDO_TRAVA_ = false; // esta execução já segura a trava do script (finalizar / fechar semana)

function abaTravados_(ss, criar) {
  var aba = ss.getSheetByName(ABA_TRAVADOS);
  if (!aba && criar) {
    aba = protegerAbaNova_(ss.insertSheet(ABA_TRAVADOS));
    aba.getRange(1, 1, 1, CAB_TRAVADOS.length).setValues([CAB_TRAVADOS]).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba;
}
function codFamilia_(chave) { return normId_(String(chave || '').split('_')[1] || ''); }
function dataFimDia_(s) { var m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59).getTime() : 0; }

/** Todas as travas da aba (cada uma com .ativa = ATIVO e dentro da validade). */
function lerTravas_(ss) {
  var aba = abaTravados_(ss, false);
  if (!aba || aba.getLastRow() < 2) return [];
  var agora = Date.now();
  return aba.getRange(2, 1, aba.getLastRow() - 1, CAB_TRAVADOS.length).getDisplayValues()
    .filter(function (r) { return r[0] !== ''; })
    .map(function (r) {
      var fim = dataFimDia_(r[9]);
      var expirada = !!fim && agora > fim;
      return { id: Number(r[0]) || r[0], d: r[1], u: r[2], comprador: r[3], vale: r[4], chave: r[5], cod: normId_(r[6]), produto: r[7],
        motivo: r[8], ate: r[9], status: r[10] || 'ATIVO', ru: r[11], rd: r[12], expirada: expirada, ativa: (r[10] || 'ATIVO') === 'ATIVO' && !expirada };
    });
}
/** A trava ATIVA que vale para este produto deste cluster (ou null). */
function travaDoProduto_(travas, nomeAba, chave) {
  var cod = codFamilia_(chave);
  for (var i = travas.length - 1; i >= 0; i--) {
    var t = travas[i];
    if (!t.ativa) continue;
    if ((t.vale === nomeAba && t.chave === chave) || (t.vale === TODOS_CLUSTERS && t.cod && t.cod === cod)) return t;
  }
  return null;
}

/**
 * Na leitura de um cluster: cada produto ganha a sua trava (para o site) e a coluna AJ recebe o PREÇO ATUAL quando
 *   · o produto está TRAVADO e a AJ é diferente do preço atual (travado = não muda, nem por ajuste antigo)
 *   · o produto está EM PROMOÇÃO, sem AJ e sem decisão do comprador (ele ainda pode mudar com justificativa)
 * Grava só as células da AJ que precisam e registra no registro de decisões como "SISTEMA".
 */
function aplicarTravasNaAba_(ss, aba, dados) {
  var travas = lerTravas_(ss), nomeAba = aba.getName();
  var iTrava = CAMPOS_LINHA.indexOf('trava'), iAj = CAMPOS_LINHA.indexOf('aj'), iDec = CAMPOS_LINHA.indexOf('decisao');
  var gravar = [];
  dados.linhas.forEach(function (l, n) {
    var o = objetoLinha_(l), t = travaDoProduto_(travas, nomeAba, o.chave);
    l[iTrava] = t ? { id: t.id, motivo: t.motivo, u: t.u, d: t.d, ate: t.ate, vale: t.vale } : null;
    if (o.atual === null || o.atual === undefined || o.atual === '') return;
    var semAj = o.aj === null || o.aj === undefined || o.aj === '';
    if (t && (semAj || Math.abs(o.aj - o.atual) >= 0.005)) gravar.push({ n: n, o: o, motivo: 'Travado: ' + t.motivo });
    // em promoção SEM preço digitado (nem decisão, ou "acatado" AN de antes da promoção): o simulado NÃO sai — fica o preço atual.
    // Só muda se o comprador digitar o preço e confirmar a promoção (aí a AJ fica preenchida e isto não mexe).
    else if (!t && emPromo_(o) && semAj) gravar.push({ n: n, o: o, motivo: (o.decisao && o.decisao.t === 'AN')
      ? 'Promoção: o acatado (AN) não vale durante a promoção — preço atual mantido (automático)' : 'Promoção: preço atual mantido (automático)' });
  });
  if (!gravar.length) return 0;
  var executar = function () {
    var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss'), log = [];
    gravar.forEach(function (g) {
      var o = g.o;
      if (String(aba.getRange(o.linha, 1).getValue()).trim() !== o.chave) return; // a planilha mudou: fica para a próxima leitura
      aba.getRange(o.linha, COL_AJ).setValue(o.atual); // SÓ a coluna AJ
      dados.linhas[g.n][iAj] = o.atual;
      dados.linhas[g.n][iDec] = { t: 'AJ', u: 'SISTEMA', d: agora };
      log.push([agora, 'SISTEMA', nomeAba, textoSeguro_(o.chave), textoSeguro_(o.desc || ''), 'AJ', o.atual, textoSeguro_(o.anTexto || ''),
        o.atual, emPromo_(o) ? textoSeguro_((o.promo + ' ' + (o.periodo || '')).trim()) : '', textoSeguro_(g.motivo), '']);
    });
    if (log.length) {
      var dec = abaDecisoes_(ss, true);
      dec.getRange(dec.getLastRow() + 1, 1, log.length, log[0].length).setValues(log);
      REGISTRO_MEMO_ = null;
      try { CacheService.getScriptCache().remove('painel'); } catch (e) {}
    }
    return log.length;
  };
  if (SEGURANDO_TRAVA_) return executar();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return 0; } // planilha ocupada: aplica na próxima leitura
  SEGURANDO_TRAVA_ = true;
  try { return executar(); } finally { SEGURANDO_TRAVA_ = false; lock.releaseLock(); }
}

/** Limpa o cache dos clusters onde a trava vale (um só, ou todos). */
function invalidarClustersDaTrava_(ss, vale) {
  abasCluster_(ss).forEach(function (a) { if (vale === TODOS_CLUSTERS || a.getName() === vale) invalidarAba_(a); });
  try { CacheService.getScriptCache().remove('painel'); } catch (e) {}
}

/**
 * RÁPIDO: aplica as travas num cluster SEM reler a aba inteira.
 *  · com cópia guardada: atualiza a cópia (trava de cada produto + AJ = preço atual onde precisa) e regrava a cópia;
 *  · sem cópia: grava só a AJ da linha indicada (o produto que acabou de ser travado); o resto fica para a próxima leitura.
 * Chamar com a trava da planilha já segura (SEGURANDO_TRAVA_ = true).
 */
function aplicarTravaRapida_(ss, aba, chave, linha, produto, motivo) {
  var c = lerCacheAba_(aba);
  if (c && c.linhas && c.linhas.length) {
    REGISTRO_MEMO_ = null;
    c = renovarDecisoes_(ss, aba, c); // AJ e decisões da cópia lidas agora (a cópia pode estar atrasada)
    if (!c) invalidarAba_(aba);       // as linhas mudaram de lugar: a cópia não serve mais
  }
  if (c && c.linhas && c.linhas.length) {
    aplicarTravasNaAba_(ss, aba, c);
    gravarCacheAba_(aba, c);
    return true;
  }
  if (!chave) return false;
  var col = colunasDaAba_(aba);
  if (col.atual < 0) return false;
  linha = Number(linha);
  if (!linha || linha < 2 || linha > aba.getLastRow() || String(aba.getRange(linha, 1).getValue()).trim() !== chave) {
    // sem o nº da linha (ou a planilha mudou): acha a linha pela chave lendo só a coluna A
    var chaves = aba.getRange(1, 1, aba.getLastRow(), 1).getValues();
    linha = 0;
    for (var i = 0; i < chaves.length; i++) if (String(chaves[i][0]).trim() === chave) { linha = i + 1; break; }
    if (!linha) return false;
  }
  var atual = numero_(aba.getRange(linha, col.atual + 1).getValue()), aj = numero_(aba.getRange(linha, COL_AJ).getValue());
  if (atual === null || atual === undefined || atual === '') return false;
  if (aj !== null && aj !== undefined && aj !== '' && Math.abs(aj - atual) < 0.005) return true;
  aba.getRange(linha, COL_AJ).setValue(atual); // SÓ a coluna AJ
  var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  var dec = abaDecisoes_(ss, true);
  dec.getRange(dec.getLastRow() + 1, 1, 1, 12).setValues([[agora, 'SISTEMA', aba.getName(), textoSeguro_(chave), textoSeguro_(String(produto || '').slice(0, 200)),
    'AJ', atual, '', atual, '', textoSeguro_('Travado: ' + motivo), '']]);
  REGISTRO_MEMO_ = null;
  return true;
}
/** Depois de travar/destravar: os clusters atingidos ficam com a cópia guardada já certa (não precisam ser relidos). */
function atualizarClustersDaTrava_(ss, vale, chave, linha, produto, motivo, clusterDaTela) {
  abasCluster_(ss).forEach(function (a) {
    if (vale !== TODOS_CLUSTERS && a.getName() !== vale) return;
    try { aplicarTravaRapida_(ss, a, a.getName() === clusterDaTela ? chave : '', a.getName() === clusterDaTela ? linha : 0, produto, motivo); }
    catch (e) { invalidarAba_(a); } // se algo der errado, o cluster é relido inteiro na próxima vez
  });
  try { CacheService.getScriptCache().remove('painel'); } catch (e) {}
}

/** Trava um produto. info: { cluster, chave, linha, produto, motivo, texto, todos (bool), ate ('dd/mm/aaaa' ou '') } */
function travarProduto(token, info) {
  var usuario = usuarioDoToken_(token);
  if (!podeEditarCache_(usuario)) return { sucesso: false, mensagem: motivoSemPermissao_(usuario) };
  info = info || {};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = abasCluster_(ss).filter(function (a) { return a.getName() === info.cluster; })[0];
  if (!aba) return { sucesso: false, mensagem: 'Cluster não encontrado.' };
  var chave = String(info.chave || '').trim();
  if (chave.indexOf('_') < 0) return { sucesso: false, mensagem: 'Produto inválido.' };
  var motivo = MOTIVOS_TRAVA.indexOf(info.motivo) >= 0 ? info.motivo : 'Outro';
  var texto = String(info.texto || '').trim().slice(0, 300);
  if (motivo === 'Outro' && texto.length < 3) return { sucesso: false, mensagem: 'Escreva o motivo da trava.' };
  var ate = String(info.ate || '').trim();
  if (ate && !/^\d{2}\/\d{2}\/\d{4}$/.test(ate)) return { sucesso: false, mensagem: 'Data inválida (use dd/mm/aaaa).' };
  if (ate && dataFimDia_(ate) < Date.now()) return { sucesso: false, mensagem: 'A data "válido até" já passou.' };
  var vale = info.todos ? TODOS_CLUSTERS : aba.getName();
  if (travaDoProduto_(lerTravas_(ss), aba.getName(), chave)) return { sucesso: false, mensagem: 'Este produto já está travado.' };
  var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return { sucesso: false, ocupada: true, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  var id, motivoTxt = motivo + (texto ? ': ' + texto : '');
  SEGURANDO_TRAVA_ = true;
  try {
    var t = abaTravados_(ss, true), ultima = t.getLastRow();
    id = ultima > 1 ? (Number(t.getRange(ultima, 1).getValue()) || ultima - 1) + 1 : 1;
    t.getRange(ultima + 1, 1, 1, CAB_TRAVADOS.length).setValues([[id, agora, textoSeguro_(usuario), compradorDoUsuario_(usuario, []),
      vale, textoSeguro_(chave), codFamilia_(chave), textoSeguro_(String(info.produto || '').slice(0, 200)),
      textoSeguro_(motivoTxt), ate, 'ATIVO', '', '']]);
    SpreadsheetApp.flush();
    // RÁPIDO: sem reler o cluster inteiro — grava a AJ do produto e acerta as cópias guardadas
    atualizarClustersDaTrava_(ss, vale, chave, info.linha, info.produto, motivoTxt, aba.getName());
    SpreadsheetApp.flush();
  } finally { SEGURANDO_TRAVA_ = false; lock.releaseLock(); }
  return { sucesso: true, id: id, vale: vale, trava: { id: id, motivo: motivoTxt, u: usuario, d: agora, ate: ate, vale: vale } };
}

/** Destrava: quem travou ou um ADM. O preço que ficou na AJ continua (o comprador pode mudar a partir de agora). */
function destravarProduto(token, id) {
  var usuario = usuarioDoToken_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet(), aba = abaTravados_(ss, false);
  if (!aba || aba.getLastRow() < 2) return { sucesso: false, mensagem: 'Trava não encontrada.' };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada. Tente de novo.' }; }
  var vale;
  try {
    var ids = aba.getRange(2, 1, aba.getLastRow() - 1, 1).getDisplayValues();
    var i = ids.findIndex(function (r) { return String(r[0]) === String(id); });
    if (i < 0) return { sucesso: false, mensagem: 'Trava nº ' + id + ' não encontrada.' };
    var r = aba.getRange(i + 2, 1, 1, CAB_TRAVADOS.length).getDisplayValues()[0];
    var dono = normalizarUsuario_(r[2]) === normalizarUsuario_(usuario);
    if (!dono && !ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só quem travou o produto ou um ADM pode destravar.' };
    if (r[10] !== 'ATIVO') return { sucesso: false, mensagem: 'Esta trava já foi removida.' };
    var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
    aba.getRange(i + 2, 11, 1, 3).setValues([['REMOVIDO', textoSeguro_(usuario), agora]]);
    SpreadsheetApp.flush();
    vale = r[4];
    // RÁPIDO: as cópias guardadas dos clusters atingidos perdem a trava na hora (sem reler os clusters)
    SEGURANDO_TRAVA_ = true;
    try { atualizarClustersDaTrava_(ss, vale, '', 0, '', '', ''); SpreadsheetApp.flush(); } finally { SEGURANDO_TRAVA_ = false; }
  } finally { lock.releaseLock(); }
  return { sucesso: true, vale: vale, chave: r[5], cod: r[6] };
}

/** Acompanhamento: todas as travas (ativas, expiradas e removidas), mais novas primeiro. */
/** semPrecos = true: só a lista (resposta na hora); a tela pede os preços em seguida, numa 2ª chamada. */
function listarTravas(token, semPrecos) {
  var usuario = usuarioDoToken_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var travas = lerTravas_(ss).reverse();
  var abas = abasCluster_(ss);
  var base = { sucesso: true, adm: ehAdm_(papelCache_(usuario)), motivos: MOTIVOS_TRAVA, todos: TODOS_CLUSTERS,
    clusters: abas.map(function (a) { return a.getName(); }), travas: travas, semPrecos: !!semPrecos };
  if (semPrecos || !travas.length) return base;
  // preço da família em cada cluster: da cópia guardada do cluster ou, sem ela, lendo SÓ 3 colunas (chave, preço atual, AJ)
  var precisa = {}, info = {};
  travas.forEach(function (t) { var c = t.cod || codFamilia_(t.chave); if (c) precisa[c] = true; });
  var clusters = [];
  abas.forEach(function (aba) {
    var nome = aba.getName(), porFam = {};
    clusters.push(nome);
    try {
      precosLeves_(aba).forEach(function (o) {
        var c = codFamilia_(o.chave);
        if (!precisa[c]) return;
        if (!info[c] && (o.divisao || o.secao || o.grupo)) info[c] = { divisao: o.divisao || '', secao: o.secao || '', grupo: o.grupo || '', comprador: o.comprador || '' };
        if (o.atual === null || o.atual === undefined || o.atual === '') return;
        var p = porFam[c] || (porFam[c] = { min: o.atual, max: o.atual, aj: null });
        p.min = Math.min(p.min, o.atual); p.max = Math.max(p.max, o.atual);
        if (o.aj !== null && o.aj !== undefined && o.aj !== '' && p.aj === null) p.aj = Number(o.aj);
      });
    } catch (e) {}
    travas.forEach(function (t) {
      var p = porFam[t.cod || codFamilia_(t.chave)];
      (t.precos = t.precos || {})[nome] = p ? { min: p.min, max: p.max, aj: p.aj, vale: t.vale === TODOS_CLUSTERS || t.vale === nome } : null;
    });
  });
  // hierarquia e comprador do produto (o comprador da trava continua valendo; o do cluster só completa)
  travas.forEach(function (t) {
    var i = info[t.cod || codFamilia_(t.chave)] || {};
    t.divisao = i.divisao || ''; t.secao = i.secao || ''; t.grupo = i.grupo || '';
    if (!t.comprador) t.comprador = i.comprador || '';
  });
  base.clusters = clusters;
  return base;
}

/** [{chave, atual, aj}] de um cluster: da cópia guardada (se houver) ou lendo só as colunas CHAVE, PREÇO ATUAL e AJ. */
function precosLeves_(aba) {
  var c = lerCacheAba_(aba);
  if (c && c.linhas && c.linhas.length) {
    // preço atual da cópia guardada; a AJ (que muda a toda hora) lida na planilha — 1 coluna só
    var ini = c.linhas[0][0], fim = c.linhas[c.linhas.length - 1][0], aj = null;
    try { aj = aba.getRange(ini, COL_AJ, fim - ini + 1, 1).getValues(); } catch (e) {}
    return c.linhas.map(function (l) {
      var o = objetoLinha_(l);
      return { chave: o.chave, atual: o.atual, aj: aj ? numero_(aj[o.linha - ini][0]) : o.aj,
        divisao: o.divisao, secao: o.secao, grupo: o.grupo, comprador: o.comprador };
    });
  }
  var col = colunasDaAba_(aba), cab = acharLinhaCabecalhoAba_(aba), n = aba.getLastRow() - cab;
  if (n <= 0 || col.atual < 0) return [];
  var ler = function (c) { return c >= 0 ? aba.getRange(cab + 1, c + 1, n, 1).getValues() : null; };
  var chaves = aba.getRange(cab + 1, 1, n, 1).getValues();
  var atuais = ler(col.atual);
  var ajs = aba.getRange(cab + 1, COL_AJ, n, 1).getValues();
  // para os filtros da tela de travados: divisão, seção, grupo e comprador do produto
  var div = ler(col.divisao), sec = ler(col.secao), gru = ler(col.grupo), comp = ler(col.comprador);
  var txt = function (arr, i) { return arr ? String(arr[i][0] || '').trim() : ''; };
  var out = [];
  for (var i = 0; i < n; i++) {
    var ch = String(chaves[i][0] || '').trim();
    if (!ch || ch.indexOf('_') < 0) continue;
    out.push({ chave: ch, atual: numero_(atuais[i][0]), aj: numero_(ajs[i][0]),
      divisao: txt(div, i), secao: txt(sec, i), grupo: txt(gru, i), comprador: txt(comp, i) });
  }
  return out;
}

/** Acompanhamento: produtos em promoção de todos os clusters (com o preço que ficou na AJ). */
function listarPromocoes(token) {
  usuarioDoToken_(token);
  var ss = SpreadsheetApp.getActiveSpreadsheet(), lista = [];
  abasCluster_(ss).forEach(function (aba) {
    dadosAba_(ss, aba, false).linhas.map(objetoLinha_).forEach(function (o) {
      if (!emPromo_(o)) return;
      lista.push({ cluster: aba.getName(), chave: o.chave, desc: o.desc, comprador: o.comprador, periodo: (o.promo + ' ' + (o.periodo || '')).trim(), plataforma: o.plataforma || '',
        atual: o.atual, an: o.an, aj: o.aj, mantido: o.aj !== null && o.aj !== '' && o.atual !== null && Math.abs(o.aj - o.atual) < 0.005 });
    });
  });
  return { sucesso: true, promocoes: lista };
}

// ---------------- PAINEL GERAL: RESUMO DOS CLUSTERS + ACOMPANHAMENTO DOS COMPRADORES ----------------
function dataBR_(s) {
  var m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):?(\d{2})?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime() : 0;
}

var PAINEL_SEG = 60;
function getPainel(token, forcar) {
  if (infoAcesso_(usuarioDoToken_(token)).barrado) throw new Error('BLOQUEADO: o site está bloqueado pelo administrador.');
  var cache = CacheService.getScriptCache();
  if (!forcar) { var salvo = cache.get('painel'); if (salvo) return JSON.parse(salvo); }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var finalizacoes = lerFinalizacoes_(ss);
  // registro de decisões: para contar o que mudou DEPOIS que o comprador finalizou
  var registros = registroDecisoes_(ss);

  var clusters = abasCluster_(ss).map(function (aba) {
    var dados = dadosAba_(ss, aba, !!forcar);
    var objs = dados.linhas.map(objetoLinha_);
    var porComprador = {};
    objs.forEach(function (o) { var c = String(o.comprador || 'SEM COMPRADOR').toUpperCase(); (porComprador[c] = porComprador[c] || []).push(o); });
    var fin = finalizacoes[aba.getName()] || {};
    var compradores = Object.keys(porComprador).sort().map(function (nome) {
      var lista = porComprador[nome], e = estatisticas_(lista), f = fin[nome] || null, depois = 0;
      if (f && f.status === 'FINALIZADO') {
        var quando = dataBR_(f.d), chaves = {};
        lista.forEach(function (o) { chaves[o.chave] = 1; });
        registros.forEach(function (r) { if (r[2] === aba.getName() && chaves[r[3]] && dataBR_(r[0]) > quando) depois++; });
      }
      return { nome: nome, est: e, finalizacao: f, alteracoesDepois: depois, foto: fotoDoUsuario_(nome) };
    });
    return { aba: aba.getName(), nome: aba.getName().trim(), lojas: dados.lojas, est: estatisticas_(objs), compradores: compradores,
      lidoEm: dados.lidoEm, avisoChave: dados.avisoChave || '' };
  });
  var painel = { clusters: clusters, geradoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') };
  try { cache.put('painel', JSON.stringify(painel), PAINEL_SEG); } catch (e) {}
  return painel;
}

/** "Ver ajustes" do acompanhamento: os AJ de um comprador num cluster (buscado só quando alguém clica). */
function getAjustes(token, nomeAba, comprador) {
  if (infoAcesso_(usuarioDoToken_(token)).barrado) throw new Error('BLOQUEADO: o site está bloqueado pelo administrador.');
  var ss = SpreadsheetApp.getActiveSpreadsheet(), aba = ss.getSheetByName(nomeAba);
  if (!aba) return [];
  var alvo = String(comprador || '').toUpperCase();
  return dadosAba_(ss, aba, false).linhas.map(objetoLinha_)
    .filter(function (o) { return String(o.comprador || 'SEM COMPRADOR').toUpperCase() === alvo && statusLinha_(o) === 'AJ'; })
    .slice(0, 500).map(function (o) {
      return { desc: o.desc, cod: o.cod, atual: o.atual, an: o.an, aj: o.aj, custo: o.custo, promo: emPromo_(o), d: o.decisao ? o.decisao.d : '', u: o.decisao ? o.decisao.u : '' };
    });
}

// ---------------- ALTERAÇÕES DE PREÇO E ETIQUETAS (ADM) ----------------
// Produto alterado = preço novo diferente do atual. Preço novo = ajuste do comprador (AJ) ou, sem ajuste,
// o preço simulado da planilha (AN = sugestão do sistema). Cada linha do cluster é uma FAMÍLIA (cadeia de preço,
// o número depois do "_" na CHAVE); o relatório 482 diz quais produtos estão em cada cadeia.
// Etiquetas = quantidade de produtos com preço alterado.

// cache grande genérico (em pedaços de 90 KB)
function gravarCacheGrande_(chave, obj, seg) {
  try {
    var txt = JSON.stringify(obj), TAM = 90000, v = Date.now().toString(36), itens = {}, n = 0;
    if (txt.length > TAM * 90) return;
    for (var i = 0; i < txt.length; i += TAM) itens[chave + '_' + v + '_' + (n++)] = txt.slice(i, i + TAM);
    var cache = CacheService.getScriptCache();
    cache.putAll(itens, seg + 30);
    cache.put(chave, JSON.stringify({ v: v, n: n }), seg);
  } catch (e) {}
}
function lerCacheGrande_(chave) {
  try {
    var cache = CacheService.getScriptCache(), ind = cache.get(chave);
    if (!ind) return null;
    var info = JSON.parse(ind), nomes = [];
    for (var i = 0; i < info.n; i++) nomes.push(chave + '_' + info.v + '_' + i);
    var partes = cache.getAll(nomes), txt = '';
    for (var j = 0; j < nomes.length; j++) { if (partes[nomes[j]] === undefined) return null; txt += partes[nomes[j]]; }
    return JSON.parse(txt);
  } catch (e) {
    return null;
  }
}

/**
 * Relatório 482 (cadeia de preço): { fonte, mapa: { idcadeiapreco: [[idproduto, idsubproduto, descricao], ...] } }.
 * Usa a aba "482" desta planilha, se existir; senão o arquivo de cadeia de preço mais recente da pasta APOIO.
 * Guardado por 10 min.
 */
function lerCadeia482_(ss, forcar) {
  if (!forcar) { var c = lerCacheGrande_('cadeia482'); if (c) return c; }
  var raw, fonte;
  var aba = ss.getSheets().filter(function (s) { return /^482\b/.test(normTitulo_(s.getName())); })[0];
  if (aba) {
    raw = aba.getDataRange().getValues();
    fonte = 'aba "' + aba.getName() + '" da planilha';
  } else {
    var arq = arquivoMaisRecente_(PASTA_APOIO_ID, function (nome) { return /cadeia de pre|^482/i.test(nome); }); // Atualizacao.gs
    if (!arq) throw new Error('Relatório 482 não encontrado: crie a aba "482" na planilha ou coloque o arquivo na pasta APOIO.');
    raw = lerArquivoTabela_(arq);
    fonte = 'arquivo "' + arq.getName() + '" (' + Utilities.formatDate(arq.getLastUpdated(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') + ')';
  }
  var lc = acharLinhaCabecalho_(raw, ['IDSUBPRODUTO', 'IDCADEIAPRECO']);
  if (lc < 0) throw new Error('O 482 (' + fonte + ') não tem as colunas idsubproduto e idcadeiapreco.');
  var col = indicesPorNome_(raw[lc], ['idproduto', 'idsubproduto', 'idcadeiapreco', 'descricao'], '482');
  var mapa = {}, vistos = {};
  for (var i = lc + 1; i < raw.length; i++) {
    var cad = normId_(raw[i][col.idcadeiapreco]), sub = normId_(raw[i][col.idsubproduto]);
    if (!cad || !sub || vistos[cad + '|' + sub]) continue;
    vistos[cad + '|' + sub] = 1;
    (mapa[cad] = mapa[cad] || []).push([normId_(raw[i][col.idproduto]), sub, String(raw[i][col.descricao] || '').trim()]);
  }
  var resultado = { fonte: fonte, cadeias: Object.keys(mapa).length, mapa: mapa };
  gravarCacheGrande_('cadeia482', resultado, 600);
  return resultado;
}

/** Só ADM: famílias com preço alterado em cada cluster + produtos da família (482). */
function getAlteracoes(token, forcar) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelCache_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO.' };
  return montarAlteracoes_(SpreadsheetApp.getActiveSpreadsheet(), forcar);
}

/** Sem o 482 a lista continua saindo (cada família conta 1 produto) — o fechamento da semana nunca pode travar por isso. */
function carregar482_(ss, forcar) {
  try { return lerCadeia482_(ss, !!forcar); }
  catch (e) { return { fonte: '⚠ ' + e.message + ' Sem ele, cada família conta 1 produto.', cadeias: 0, mapa: {}, faltando: true }; }
}

function montarAlteracoes_(ss, forcar) {
  var c482 = carregar482_(ss, forcar);
  var clusters = abasCluster_(ss).map(function (aba) { return alteracoesDoCluster_(ss, aba, c482, forcar); });
  return { sucesso: true, fonte482: c482.fonte, cadeias482: c482.cadeias, clusters: clusters,
    geradoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') };
}

// ---- EM ETAPAS (o site mostra o andamento): 1) 482 · 2) cada cluster, todos ao mesmo tempo · 3) registro da semana ----
function admOuErro_(token) {
  if (!ehAdm_(papelCache_(usuarioDoToken_(token)))) throw new Error('Só usuários com ADM na coluna B da aba ACESSO.');
  return SpreadsheetApp.getActiveSpreadsheet();
}
/** Etapa 1: lista de clusters + relatório 482 (fica guardado 10 min para as chamadas dos clusters). */
function alteracoesInicio(token, forcar) {
  var ss = admOuErro_(token);
  var c482 = carregar482_(ss, forcar);
  return { sucesso: true, fonte482: c482.fonte, cadeias482: c482.cadeias, semana: semanaAtual_(),
    clusters: abasCluster_(ss).map(function (a) { return { aba: a.getName(), nome: a.getName().trim() }; }) };
}
/** Etapa 2: as famílias alteradas de UM cluster. */
function alteracoesCluster(token, nomeAba, forcar) {
  var ss = admOuErro_(token);
  var aba = abasCluster_(ss).filter(function (a) { return a.getName() === nomeAba; })[0];
  if (!aba) throw new Error('Cluster não encontrado: ' + nomeAba);
  return alteracoesDoCluster_(ss, aba, carregar482_(ss, false), forcar);
}
/** Etapa 3 (fechamento): decisões, finalizações e últimos fechamentos. */
function registrosSemana(token) {
  var ss = admOuErro_(token);
  var dec = lerRegistro_(abaDecisoes_(ss, false), 12), fin = lerRegistro_(abaFinalizacoes_(ss, false), 16);
  var fech = lerRegistro_(ss.getSheetByName('FECHAMENTOS'), 8);
  return { sucesso: true, semana: semanaAtual_(), decisoes: dec, finalizacoes: fin, ultimosFechamentos: fech.linhas.slice(-5).reverse(),
    geradoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') };
}

// ---------------- PRICING (todo o time, só leitura) ----------------
// Alterações de preço da semana atual ou de uma semana já fechada (aba HISTORICO ALTERACOES), por cluster, comprador
// e seção, as CORREÇÕES (produto que teve o preço decidido mais de uma vez na semana) e o histórico das semanas.

/** Divisão e seção de cada código de item (aba COMPRADORES, colunas F e G) — só LEITURA; guardado 30 min. */
function divisaoSecaoPorCodigo_(ss) {
  var c = lerCacheGrande_('divsec_cod'); if (c) return c;
  var mapa = {}, aba = ss.getSheetByName('COMPRADORES');
  if (aba && aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 7).getValues().forEach(function (r) {
      var k = normId_(r[0]); if (k && !mapa[k] && (r[5] || r[6])) mapa[k] = [String(r[5] || '').trim(), String(r[6] || '').trim()];
    });
  }
  gravarCacheGrande_('divsec_cod', mapa, 1800);
  return mapa;
}
/** Nome para mostrar de quem decidiu: o comprador da coluna C da aba ACESSO (ex.: L.HUDSON -> LUCAS H.); senão o login. */
function nomeQuemDecidiu_(usuario) {
  try { var c = compradorNaAcesso_(usuario); if (c) return c; } catch (e) {}
  return String(usuario || '');
}

/** Correções: decisões de pessoas (não do SISTEMA) do mesmo produto mais de uma vez, com preço diferente. */
function correcoesDe_(linhas) { // linhas: [data, usuário, cluster, chave, produto, decisão, AJ, AN, atual, ...]
  var grupos = {};
  linhas.forEach(function (r) {
    if (!r[3] || /^SISTEMA$/i.test(String(r[1]).trim())) return;
    var k = r[2] + '|' + r[3];
    (grupos[k] = grupos[k] || []).push(r);
  });
  var lista = [];
  Object.keys(grupos).forEach(function (k) {
    var g = grupos[k];
    if (g.length < 2) return;
    var passo = function (r) { return { t: r[5], preco: r[5] === 'AJ' ? numero_(r[6]) : numero_(r[7]), u: r[1], nome: nomeQuemDecidiu_(r[1]), d: r[0] }; };
    var passos = g.map(passo), valores = {};
    passos.forEach(function (p) { valores[p.t + '|' + p.preco] = 1; });
    if (Object.keys(valores).length < 2) return; // repetiu a mesma decisão: não é correção
    var usuarios = {};
    g.forEach(function (r) { usuarios[r[1]] = 1; });
    lista.push({ cluster: String(g[0][2]).trim(), chave: g[0][3], produto: g[g.length - 1][4], vezes: g.length,
      primeiro: passos[0], ultimo: passos[passos.length - 1], atual: numero_(g[g.length - 1][8]), usuarios: Object.keys(usuarios),
      nomes: Object.keys(usuarios).map(nomeQuemDecidiu_).filter(function (n, i, a) { return a.indexOf(n) === i; }) });
  });
  lista.sort(function (a, b) { return b.vezes - a.vezes || dataBR_(b.ultimo.d) - dataBR_(a.ultimo.d); });
  return lista;
}

/** semana: 'atual' (ou vazio) = a semana em andamento · o rótulo de um fechamento = semana já fechada. */
function getPricing(token, semana, forcar) {
  var usuario = usuarioDoToken_(token);
  if (infoAcesso_(usuario).barrado) throw new Error('BLOQUEADO: o site está bloqueado pelo administrador.');
  var ss = SpreadsheetApp.getActiveSpreadsheet(), atual = !semana || semana === 'atual';
  var chave = 'pricing_' + (atual ? 'atual' : String(semana).slice(0, 80));
  var guardado = forcar ? null : lerCacheGrande_(chave); // ↻ Atualizar: busca de novo
  if (guardado) return guardado;
  var fech = lerRegistro_(ss.getSheetByName('FECHAMENTOS'), 8).linhas;
  var semanas = fech.slice().reverse().map(function (r) {
    return { id: r[0], data: r[1], familias: numero_(r[3]) || 0, etiquetas: numero_(r[4]) || 0, decisoes: numero_(r[5]) || 0, ajustes: numero_(r[7]) || 0 };
  });
  if (!atual && !semanas.some(function (s) { return s.id === semana; })) throw new Error('Semana não encontrada: ' + semana);
  var familias = [], linhasDec, precosClusters = [];
  if (atual) {
    var c482 = carregar482_(ss, false);
    abasCluster_(ss).forEach(function (aba) {
      var r = alteracoesDoCluster_(ss, aba, c482, false);
      precosClusters.push({ nome: r.nome, mapa: precosPorFamilia_(ss, aba) });
      r.familias.forEach(function (f) {
        familias.push({ cluster: r.nome, aba: r.aba, chave: f.chave, codFam: f.codFam, cod: f.cod, desc: f.desc, depto: f.depto, divisao: f.divisao, secao: f.secao, comprador: f.comprador,
          atual: f.atual, novo: f.novo, origem: f.origem, situacao: f.situacao, promo: !!f.promo, etiq: f.produtos.length, qtd: f.qtd || 0 });
      });
    });
    linhasDec = lerRegistro_(abaDecisoes_(ss, false), 12).linhas;
  } else {
    var divsec = divisaoSecaoPorCodigo_(ss), h = ss.getSheetByName('HISTORICO ALTERACOES');
    if (h && h.getLastRow() > 1) {
      h.getRange(2, 1, h.getLastRow() - 1, 14).getDisplayValues().forEach(function (r) {
        if (r[0] !== semana) return;
        var ds = divsec[normId_(r[4])] || divsec[normId_(r[3])] || ['', ''];
        familias.push({ cluster: String(r[2]).trim(), codFam: r[3], cod: r[4], desc: r[5], depto: r[6],
          divisao: ds[0], secao: ds[1], comprador: r[7], atual: numero_(r[8]), novo: numero_(r[9]),
          origem: r[10], situacao: r[11], promo: !!String(r[12]).trim(), etiq: numero_(r[13]) || 1, qtd: 0 });
      });
    }
    var hd = ss.getSheetByName('HISTORICO DECISOES');
    linhasDec = [];
    if (hd && hd.getLastRow() > 1) {
      hd.getRange(2, 1, hd.getLastRow() - 1, 12).getDisplayValues().forEach(function (r) { if (r[0] === semana) linhasDec.push(r.slice(1)); });
    }
  }
  var resultado = { sucesso: true, semana: atual ? 'atual' : semana, semanaAtual: semanaAtual_(), semanas: semanas,
    familias: familias, outros: precosNosClusters_(familias, precosClusters, atual), correcoes: correcoesDe_(linhasDec),
    geradoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') };
  gravarCacheGrande_(chave, resultado, atual ? 300 : 3600); // semana fechada não muda mais
  return resultado;
}

/**
 * Preço de cada família num cluster: { codFam: [atual, preço que fica] } — "preço que fica" = AJ do comprador,
 * senão o simulado (AN), senão o atual. Usa a cópia guardada da aba (a mesma das telas dos clusters).
 */
function precosPorFamilia_(ss, aba) {
  var mapa = {};
  dadosAba_(ss, aba, false).linhas.map(objetoLinha_).forEach(function (o) {
    var cf = normId_(String(o.chave).split('_')[1] || o.cod);
    if (!cf || mapa[cf]) return;
    var st = statusLinha_(o), novo = st === 'AJ' ? o.aj : o.an;
    mapa[cf] = [o.atual, (novo === null || novo === undefined || novo === '') ? o.atual : novo];
  });
  return mapa;
}

/**
 * PRICING: para cada família alterada, o preço dela em TODOS os clusters: { codFam: [[cluster, atual, fica], ...] }.
 * Semana atual: lido das abas dos clusters (inclusive onde não mudou). Semana fechada: só os clusters em que ela
 * foi alterada naquela semana (o histórico só guarda as alterações).
 */
function precosNosClusters_(familias, precosClusters, atual) {
  var out = {};
  if (atual) {
    familias.forEach(function (f) {
      var cf = normId_(f.codFam); f.kf = cf; if (!cf || out[cf]) return;
      out[cf] = precosClusters.map(function (p) { var v = p.mapa[cf]; return v ? [p.nome, v[0], v[1]] : null; }).filter(Boolean);
    });
  } else {
    familias.forEach(function (f) {
      var cf = normId_(f.codFam); f.kf = cf; if (!cf) return;
      (out[cf] = out[cf] || []).push([f.cluster, f.atual, f.novo]);
    });
  }
  return out;
}

/** Venda média em unidades, como aparece na planilha: "4.658" = quatro mil (não 4,658) · "97,5" · 120. */
function qtdMedia_(v) {
  var s = String(v === null || v === undefined ? '' : v).replace(/\s|un/gi, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return numero_(s) || 0;
}

/**
 * JÁ ENVIADAS: o último envio de cada família, por cluster, nos 3 últimos fechamentos (aba HISTORICO ALTERACOES):
 * { cluster: { codFam: { atual, novo, fechamento } } }.
 * Se hoje a família tem o MESMO preço atual e o MESMO preço novo do último envio, ela já foi para a CISS e a planilha
 * é que ainda não tem o preço novo (BASE LOJA não atualizada): não gera etiqueta de novo.
 * (3 fechamentos: a família pulada numa semana não entra no histórico dela e não pode voltar na seguinte.)
 */
var ENVIADAS_MEMO_ = null;
var ENVIADAS_FECHAMENTOS = 3;
function enviadasSemanaPassada_(ss) {
  if (ENVIADAS_MEMO_) return ENVIADAS_MEMO_;
  var mapa = {}, aba = ss.getSheetByName('HISTORICO ALTERACOES');
  if (aba && aba.getLastRow() > 1) {
    var v = aba.getRange(2, 1, aba.getLastRow() - 1, 10).getValues(); // FECHAMENTO, DATA, CLUSTER, CÓD FAMÍLIA, CÓD ITEM, DESC, DEPTO, COMPRADOR, ATUAL, NOVO
    var ordem = [];
    v.forEach(function (r) { var f = String(r[0] || ''); if (f && ordem[ordem.length - 1] !== f && ordem.indexOf(f) < 0) ordem.push(f); });
    var validos = ordem.slice(-ENVIADAS_FECHAMENTOS);
    v.forEach(function (r) { // linhas em ordem de data: a mais nova de cada família fica
      var f = String(r[0] || '');
      if (validos.indexOf(f) < 0) return;
      var cl = String(r[2]).trim();
      (mapa[cl] = mapa[cl] || {})[normId_(r[3])] = { atual: numero_(r[8]), novo: numero_(r[9]), fechamento: f };
    });
  }
  ENVIADAS_MEMO_ = mapa;
  return mapa;
}

function alteracoesDoCluster_(ss, aba, c482, forcar) {
  var dados = dadosAba_(ss, aba, !!forcar);
  var enviadas = enviadasSemanaPassada_(ss)[aba.getName().trim()] || {};
  var familias = [], jaEnviadas = [], tot = { familias: 0, produtos: 0, aumentos: 0, reducoes: 0, porComprador: 0, porSistema: 0, semCadeia: 0, jaEnviadas: 0 };
  dados.linhas.map(objetoLinha_).forEach(function (o) {
    var st = statusLinha_(o);
    var novo = st === 'AJ' ? o.aj : o.an;
    if (novo === null || novo === undefined || o.atual === null || o.atual === undefined || Math.abs(novo - o.atual) < 0.005) return;
    var codFam = normId_(String(o.chave).split('_')[1] || o.cod);
    var h = enviadas[codFam];
    if (h && h.atual !== null && h.novo !== null && Math.abs(h.atual - o.atual) < 0.005 && Math.abs(h.novo - novo) < 0.005) {
      // mesma alteração da semana passada (atual → novo iguais): já foi para a CISS, não gera etiqueta de novo
      jaEnviadas.push({ codFam: codFam, chave: o.chave, cod: o.cod, desc: o.desc, comprador: o.comprador, atual: o.atual, novo: novo });
      tot.jaEnviadas++;
      return;
    }
    var membros = c482.mapa[codFam];
    if (!membros) { membros = [[normId_(o.cod), codFam, o.desc]]; tot.semCadeia++; }
    var origem = st === 'AJ' ? 'COMPRADOR (AJ)' : 'SISTEMA (simulado)';
    familias.push({
      codFam: codFam, chave: o.chave, cod: o.cod, desc: o.desc, depto: o.depto, divisao: o.divisao, secao: o.secao, grupo: o.grupo, subgrupo: o.subgrupo,
      comprador: o.comprador, atual: o.atual, novo: novo, origem: origem,
      situacao: st === 'AJ' ? 'Ajuste do comprador' : st === 'AN' ? 'Acatado pelo comprador' : 'Pendente (sugestão do sistema)',
      promo: emPromo_(o) ? (o.promo + ' ' + o.periodo).trim() : '', produtos: membros,
      qtd: qtdMedia_(o.qtdMedia) // venda média em unidades: impacto estimado na tela de Alterações
    });
    tot.familias++; tot.produtos += membros.length;
    if (novo > o.atual) tot.aumentos++; else tot.reducoes++;
    if (st === 'AJ') tot.porComprador++; else tot.porSistema++;
  });
  familias.sort(function (a, b) { return String(a.depto).localeCompare(String(b.depto)) || String(a.desc).localeCompare(String(b.desc)); });
  jaEnviadas.sort(function (a, b) { return String(a.desc).localeCompare(String(b.desc)); });
  return { aba: aba.getName(), nome: aba.getName().trim(), lojas: dados.lojas, totais: tot, familias: familias, jaEnviadas: jaEnviadas,
    avisoChave: dados.avisoChave || '' };
}

// ---------------- FECHAMENTO DA SEMANA (ADM) ----------------
// 1) o ADM baixa o Excel com o registro da semana (prepararFechamento);
// 2) confirma digitando FECHAR (fecharSemana): o site guarda tudo nas abas de HISTÓRICO, apaga a coluna AJ
//    dos clusters, esvazia DECISOES BATIDA e FINALIZACOES e começa uma semana nova.
// Cada semana tem um número (Propriedades do script, SEMANA_ATUAL): um preço que estava na fila de algum
// aparelho com o número da semana antiga é recusado, para não cair na semana nova.

function semanaAtual_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('SEMANA_ATUAL');
  if (!s) { s = 'S' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmm'); props.setProperty('SEMANA_ATUAL', s); }
  return s;
}

/** Acrescenta várias linhas de uma vez no fim da aba (cria a aba com o cabeçalho se não existir). */
function anexarLinhas_(ss, nome, cabecalho, linhas) {
  var aba = ss.getSheetByName(nome);
  if (!aba) {
    aba = protegerAbaNova_(ss.insertSheet(nome));
    aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]).setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  if (!linhas.length) return aba;
  var ini = Math.max(aba.getLastRow(), 1) + 1, cols = cabecalho.length;
  if (aba.getMaxRows() < ini + linhas.length - 1) aba.insertRowsAfter(aba.getMaxRows(), ini + linhas.length - 1 - aba.getMaxRows());
  if (aba.getMaxColumns() < cols) aba.insertColumnsAfter(aba.getMaxColumns(), cols - aba.getMaxColumns());
  aba.getRange(ini, 1, linhas.length, cols).setValues(linhas.map(function (l) {
    var r = l.slice(0, cols); while (r.length < cols) r.push(''); return r;
  }));
  return aba;
}

/** Linhas de dados (sem o cabeçalho) de uma aba de registro, e o cabeçalho. */
function lerRegistro_(aba, nCols) {
  if (!aba || aba.getLastRow() < 1) return { cab: [], linhas: [] };
  var cols = Math.max(nCols || 0, aba.getLastColumn());
  var cab = aba.getRange(1, 1, 1, cols).getDisplayValues()[0];
  var linhas = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, cols).getDisplayValues() : [];
  return { cab: cab, linhas: linhas.filter(function (l) { return l.some(function (c) { return c !== ''; }); }) };
}

/** Só ADM: tudo o que vai para o Excel do fechamento (nada é apagado aqui). */
// O site faz isto em etapas (alteracoesInicio → alteracoesCluster de cada cluster → registrosSemana) para mostrar o andamento.
function prepararFechamento(token) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO.' };
  var r = registrosSemana(token);
  r.alteracoes = montarAlteracoes_(SpreadsheetApp.getActiveSpreadsheet(), true);
  return r;
}

/** Só ADM: guarda o histórico, limpa a semana e começa a próxima. confirmacao precisa ser "FECHAR". */
function fecharSemana(token, confirmacao) {
  var usuario = usuarioDoToken_(token);
  if (!ehAdm_(papelDe_(usuario))) return { sucesso: false, mensagem: 'Só usuários com ADM na coluna B da aba ACESSO.' };
  if (String(confirmacao || '').trim().toUpperCase() !== 'FECHAR') return { sucesso: false, mensagem: 'Digite FECHAR para confirmar.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var trava = LockService.getScriptLock();
  try { trava.waitLock(30000); } catch (e) { return { sucesso: false, mensagem: 'A planilha está ocupada (alguém salvando). Tente de novo em instantes.' }; }
  SEGURANDO_TRAVA_ = true;
  try {
    var agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
    var semanaFechada = semanaAtual_();
    var marca = semanaFechada + ' (fechada em ' + agora.slice(0, 16) + ')';

    // 1) histórico das alterações de preço (o mesmo conteúdo do Excel de etiquetas).
    //    RÁPIDO: os clusters acabaram de ser lidos na preparação (cache) e a coluna AJ + decisões são relidas na hora.
    var alt = montarAlteracoes_(ss, false), linhasAlt = [], etiquetas = 0;
    alt.clusters.forEach(function (c) {
      c.familias.forEach(function (f) {
        etiquetas += f.produtos.length;
        linhasAlt.push([marca, agora, c.nome, f.codFam, f.cod, f.desc, f.depto, f.comprador, f.atual, f.novo, f.origem, f.situacao,
          f.promo, f.produtos.length, f.produtos.map(function (p) { return p[1]; }).join(', ')].map(textoSeguroCel_));
      });
    });
    anexarLinhas_(ss, 'HISTORICO ALTERACOES', ['FECHAMENTO', 'DATA', 'CLUSTER', 'CÓD FAMÍLIA', 'CÓD ITEM', 'DESCRIÇÃO', 'DEPARTAMENTO',
      'COMPRADOR', 'PREÇO ATUAL', 'PREÇO NOVO', 'ORIGEM', 'SITUAÇÃO', 'EM PROMOÇÃO', 'ETIQUETAS', 'IDSUBPRODUTOS'], linhasAlt);

    // 2) registro de decisões e finalizações vão para o histórico e as abas da semana ficam vazias
    var arquivar = function (abaAtual, nomeHist, nCols) {
      var reg = lerRegistro_(abaAtual, nCols);
      if (!abaAtual) return 0;
      anexarLinhas_(ss, nomeHist, ['FECHAMENTO'].concat(reg.cab), reg.linhas.map(function (l) { return [marca].concat(l).map(textoSeguroCel_); }));
      if (abaAtual.getLastRow() > 1) abaAtual.getRange(2, 1, abaAtual.getLastRow() - 1, Math.max(abaAtual.getLastColumn(), 1)).clearContent();
      return reg.linhas.length;
    };
    var nDec = arquivar(abaDecisoes_(ss, false), 'HISTORICO DECISOES', 12);
    var nFin = arquivar(abaFinalizacoes_(ss, false), 'HISTORICO FINALIZACOES', 16);

    // 3) apaga a coluna AJ (preço de ajuste) de todos os clusters — só valores digitados; fórmulas ficam
    var nAj = 0;
    abasCluster_(ss).forEach(function (aba) {
      var lc = acharLinhaCabecalhoAba_(aba), ini = lc + 1, n = aba.getLastRow() - lc;
      if (n <= 0) return;
      var faixa = aba.getRange(ini, COL_AJ, n, 1), vals = faixa.getValues(), forms = faixa.getFormulas();
      var temFormula = forms.some(function (f) { return f[0]; });
      vals.forEach(function (v, i) { if (v[0] !== '' && v[0] !== null && !forms[i][0]) nAj++; });
      if (!temFormula) faixa.clearContent();
      else faixa.setFormulas(forms); // uma gravação só: as fórmulas voltam e os preços digitados somem
      invalidarAba_(aba);
    });

    // 4) semana nova + registro do fechamento
    var nova = 'S' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmm');
    if (nova === semanaFechada) nova += 'b';
    PropertiesService.getScriptProperties().setProperty('SEMANA_ATUAL', nova);
    anexarLinhas_(ss, 'FECHAMENTOS', ['FECHAMENTO', 'DATA', 'USUÁRIO', 'FAMÍLIAS ALTERADAS', 'ETIQUETAS', 'DECISÕES ARQUIVADAS',
      'FINALIZAÇÕES ARQUIVADAS', 'AJUSTES APAGADOS (AJ)'], [[marca, agora, usuario, linhasAlt.length, etiquetas, nDec, nFin, nAj].map(textoSeguroCel_)]);
    REGISTRO_MEMO_ = null;
    try { CacheService.getScriptCache().remove('painel'); } catch (e) {}
    SpreadsheetApp.flush();
    return { sucesso: true, fechamento: marca, novaSemana: nova, familias: linhasAlt.length, etiquetas: etiquetas, decisoes: nDec, finalizacoes: nFin, ajustes: nAj };
  } finally {
    SEGURANDO_TRAVA_ = false;
    trava.releaseLock();
  }
}

/** Texto que começa com = + - @ não pode virar fórmula; números ficam números. */
function textoSeguroCel_(v) { return typeof v === 'string' ? textoSeguro_(v) : v; }

// ---------------- CONFERÊNCIA (rode no editor) ----------------
/** Mostra no registro qual cabeçalho está em cada coluna e quais campos o site encontrou. */
function conferirColunas() {
  abasCluster_(SpreadsheetApp.getActiveSpreadsheet()).forEach(function (aba) {
    var dados = aba.getRange(1, 1, Math.min(30, aba.getLastRow()), aba.getLastColumn()).getValues();
    var lc = acharCabecalho_(dados);
    Logger.log('===== ' + aba.getName() + ' — cabeçalho na linha ' + (lc + 1));
    if (lc < 0) return;
    dados[lc].forEach(function (t, i) { Logger.log(letraColuna_(i + 1) + ': ' + String(t).replace(/\n/g, ' ')); });
    var col = mapearColunas_(dados[lc]);
    Object.keys(col).forEach(function (k) {
      Logger.log((col[k] < 0 ? '❌ ' : '✅ ') + k + ' -> ' + (col[k] < 0 ? 'NÃO ENCONTRADO' : letraColuna_(col[k] + 1)));
    });
    Logger.log('Fixas: AJ="' + dados[lc][COL_AJ - 1] + '" · AK="' + dados[lc][COL_AK - 1] + '" · AL="' +
      dados[lc][COL_AL - 1] + '" · AN="' + dados[lc][COL_AN - 1] + '"');
  });
}
