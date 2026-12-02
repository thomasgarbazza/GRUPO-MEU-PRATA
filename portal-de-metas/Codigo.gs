// =====================================================================
// PORTAL DE METAS — GRUPO MEU PRATA
//   1. Cada diretor registra a sua meta do mês por loja
//   2. O ADM vê as metas de todos e lança a oficial de cada loja (a soma é a meta geral)
//   3. O gerente comercial sugere a meta de cada seção
//   4. O gerente da loja divide cada seção pelos dias; ao enviar, vai para GERENTE DIAaDIA
//
// Abas de "01. METAS DAS LOJAS" (PLANILHA_METAS_ID); a aba LOGIN fica na planilha geral (PLANILHA_LOGIN_ID).
//   LOJAS                      A = LOJA · B = UNIDADE · C = NOME · D = ATIVA
//   SECOES                     A = SEÇÃO
//   USUARIOS METAS             A = USUÁRIO · B = PERFIL (ADM/DIRETORIA/COMERCIAL/COMPRADOR/GERENTE/CONSULTA) · C = LOJAS (1;2;3 ou TODAS) · D = GRUPO
//   DIRETORIA - META MES       votos e meta oficial
//   COMERCIAL - SUGESTAO SECAO sugestão por seção
//   GERENTE RASCUNHO           dias em edição
//   GERENTE DIAaDIA            dias enviados (o histórico oficial)
//   STATUS DIARIZACAO          situação de cada loja no mês
//   LINKS TEMPORARIOS          acessos sem usuário oficial
//   HISTORICO METAS            quem alterou o quê
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================
var PLANILHA_LOGIN_ID = '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y';
var PLANILHA_METAS_ID = '1TlEFMINgr6UsXjiSBngw3wL3lNjKehr6DbY9R1s4OKY';
var SSO_VALIDADE_HORAS = 8; // tempo que o "passe" entre portais continua válido

var PLANILHA_VENDAS_ID = '1Msl8zAmqbNOfGcdUPlpqxxjSESa8CrFU1DWK7kaVa_g'; // 05. VENDAS POR DIA DA SEMANA
var ABA_VENDAS_ORIGEM = 'BASE DE VENDA';
var ABA_META_DASHBOARD = 'META';
var ABA_VENDAS_2025 = '2025';
var ABA_VENDAS = 'VENDAS DIA';
var ABA_VENDAS_MES = 'VENDA REAL';
var ABA_VENDAS_HIST = 'VENDA DIA HISTORICO'; // um registro por mês + loja + seção, com os dias em JSON // venda por mês, loja e seção (portal lê só esta e a VENDAS DIA)
var MESES_VENDAS = 3; // meses guardados em VENDAS DIA (o atual e os 2 anteriores)

var ABA_LOJAS = 'LOJAS';
var ABA_SECOES = 'SECOES';
var ABA_USUARIOS = 'USUARIOS METAS';
var ABA_VOTOS = 'DIRETORIA - META MES';
var ABA_SUGESTOES = 'COMERCIAL - SUGESTAO SECAO';
var ABA_RASCUNHO = 'GERENTE RASCUNHO';
var ABA_RASCUNHO_SUGESTAO = 'COMERCIAL - RASCUNHO SUGESTAO';
var ABA_DIA_A_DIA = 'GERENTE DIAaDIA';
var ABA_STATUS = 'STATUS DIARIZACAO';
var ABA_LINKS = 'LINKS TEMPORARIOS';
var ABA_HISTORICO = 'HISTORICO METAS';
var ABA_FERIADOS = 'FERIADOS';
var ABA_DATAS = 'DATAS ESPECIAIS'; // pagamento, adiantamento, vale, datas festivas e eventos, com o % de ajuste na diarização
var TIPOS_DATA = ['PAGAMENTO', 'ADIANTAMENTO', 'VALE', 'DATA FESTIVA', 'EVENTO', 'LOJA FECHADA'];
// LOJA FECHADA: a loja não abre nesse dia (ou nos DIAS seguidos a partir dele). Na diarização o dia fica travado
// em 0 e fica de fora do "Dividir o que falta"; o ajuste % é sempre -100 (a pessoa não precisa preencher).
var DATA_FECHADA = 'LOJA FECHADA';

var ST_AGUARDANDO = 'AGUARDANDO';
var ST_RASCUNHO = 'RASCUNHO';
var ST_ENVIADA = 'ENVIADA';
var ST_REFAZER = 'REFAZER';

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio de outro portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);
  if (e && e.parameter && e.parameter.link) sessao = entrarPorLink_(e.parameter.link);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Portal de Metas - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon)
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
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN ÚNICO ENTRE PORTAIS (SSO)
// Todos os portais precisam ter a MESMA chave em:
// Configurações do projeto (engrenagem) → Propriedades do script → SSO_CHAVE
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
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

// A célula guarda um hash SHA-256? (64 caracteres de 0-9 e a-f)
function pareceHash_(valor) {
  return /^[0-9a-f]{64}$/i.test(valor);
}

// Confere a senha digitada com o que está na planilha.
// Digitar o próprio hash NÃO entra; célula ainda em texto puro compara o texto.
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
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss").split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

// Chamada pelo navegador ao abrir o portal com "Manter conectado": entra sem pedir senha se o passe do dia ainda vale
// mes (opcional): já devolve os dados da tela junto, numa chamada só (abre mais rápido)
function retomarSessao(tokenDia, mes) {
  var sessao = retomarSessaoSemDados_(tokenDia);
  return comDadosIniciais_(sessao, mes);
}

// junta à sessão os dados da primeira tela; se falhar, a tela busca depois (o login nunca falha por causa disso)
function comDadosIniciais_(sessao, mes) {
  if (!sessao || !sessao.sucesso || !mes) return sessao;
  try { sessao.dados = getDadosMetas(sessao.token, String(mes), true); } catch (erro) {}
  return sessao;
}

function retomarSessaoSemDados_(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || assinarDia_(partes[0]) !== partes[1]) return { sucesso: false };

    // ATENÇÃO: base64DecodeWebSafe (DEcodificar), igual ao validarTokenSSO_
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };

    // troca de senha aprovada passa a valer aqui também: a pessoa é levada ao login para usar a senha nova
    aplicarTrocaAprovada_(dados.u);

    var linha = buscarUsuarioLogin_(dados.u) || linhaExterna_(externoLiberado_(dados.u, true));
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false }; // usuário removido, desativado ou senha trocada

    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// Entrada vinda de outro portal
function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;

  // LOGIN primeiro; se não estiver lá, o externo ativo e liberado para este projeto
  var linha = buscarUsuarioLogin_(usuario) || linhaExterna_(externoLiberado_(usuario, true));
  if (!linha) return null; // usuário não cadastrado → pede login normal

  registrarHistoricoAcesso_(linha.nome);
  return montarSessao_(linha);
}

// =====================================================================
// ABA LOGIN (planilha geral)
//   Coluna A = Usuário/E-mail · Coluna B = Senha (hash SHA-256) · Coluna E = Nível de hierarquia (número)
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NIVEL = 4;   // E

// =====================================================================
// DESEMPENHO
// =====================================================================
var PLANILHAS_ABERTAS_ = {}, ABAS_PRONTAS_ = {};
function abrirPlanilha_(id) {
  if (!PLANILHAS_ABERTAS_[id]) PLANILHAS_ABERTAS_[id] = SpreadsheetApp.openById(id);
  return PLANILHAS_ABERTAS_[id];
}

// Guarda por um tempo o que muda pouco. Valores grandes vão em pedaços (limite do Google: 100 KB por valor).
function lerGuardado_(chave) {
  try {
    var cache = CacheService.getScriptCache(), qtd = cache.get(chave + '_n');
    if (!qtd) return null;
    var nomes = [];
    for (var i = 0; i < Number(qtd); i++) nomes.push(chave + '_' + i);
    var partes = cache.getAll(nomes), texto = '';
    for (var j = 0; j < nomes.length; j++) {
      if (partes[nomes[j]] === undefined || partes[nomes[j]] === null) return null;
      texto += partes[nomes[j]];
    }
    return JSON.parse(texto);
  } catch (erro) {
    return null;
  }
}

function guardar_(chave, valor, segundos) {
  try {
    var texto = JSON.stringify(valor), pedaco = 80000, itens = {}, qtd = 0;
    for (var i = 0; i < texto.length; i += pedaco) itens[chave + '_' + (qtd++)] = texto.substring(i, i + pedaco);
    if (qtd > 40) return; // grande demais: lê da planilha mesmo
    itens[chave + '_n'] = String(qtd);
    CacheService.getScriptCache().putAll(itens, segundos);
  } catch (erro) {
    Logger.log('Não guardei ' + chave + ': ' + erro.message);
  }
}

function comGuardado_(chave, segundos, buscar) {
  var salvo = lerGuardado_(chave);
  if (salvo !== null) return salvo;
  var valor = buscar();
  // lista vazia não fica guardada: pode ser cadastro ainda por fazer
  if (!Array.isArray(valor) || valor.length > 0) guardar_(chave, valor, segundos);
  return valor;
}

// muda a cada atualização de vendas: o que foi guardado antes deixa de valer na hora
function versaoVendas_() {
  return CacheService.getScriptCache().get('vendas_versao') || '0';
}

// Rode no editor para ver quanto tempo leva cada parte (Registro de execução).
function medirTempo() {
  var medir = function (nome, f) {
    var t = Date.now();
    var r = f();
    Logger.log(nome + ': ' + (Date.now() - t) + ' ms' + (r && r.length ? ' · ' + r.length + ' linhas' : ''));
  };
  CacheService.getScriptCache().removeAll(['lojas_ativas_n', 'secoes_ativas_n']);
  medir('Abrir planilha de metas', function () { return abrirPlanilha_(PLANILHA_METAS_ID) && null; });
  medir('Abrir planilha de login', function () { return planilhaLogin_() && null; });
  medir('LOGIN', function () { return planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues(); });
  medir('USUARIOS METAS', function () { return abaUsuarios_().getDataRange().getValues(); });
  medir('Metas (diretoria)', function () { return abaVotos_().getDataRange().getValues(); });
  medir('Sugestões', function () { return abaSugestoes_().getDataRange().getValues(); });
  medir('Rascunho do gerente', function () { return abaRascunho_().getDataRange().getValues(); });
  medir('VENDAS DIA', function () { return abaVendas_().getDataRange().getValues(); });
  medir(ABA_VENDAS_MES, function () { return abaVendasMes_().getDataRange().getValues(); });
}

function planilhaLogin_() {
  return abrirPlanilha_(PLANILHA_LOGIN_ID);
}

// remove espaços (inclusive internos) e deixa minúsculo, para comparar login
function normalizarUsuario_(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// localiza o usuário na aba LOGIN
function buscarUsuarioLogin_(usuario) {
  var aba = planilhaLogin_().getSheetByName("LOGIN");
  if (!aba) return null;

  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario_(usuario);

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario_(dados[i][COL_LOGIN_USUARIO]) === usuarioBusca) {
      return {
        nome: dados[i][COL_LOGIN_USUARIO].toString().trim(),
        senha: dados[i][COL_LOGIN_SENHA],
        nivel: dados[i][COL_LOGIN_NIVEL]
      };
    }
  }
  return null;
}

// =====================================================================
// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
// Planilha central de login, aba USUARIOS EXTERNOS (este projeto SÓ LÊ):
//   A = USUÁRIO · B = SENHA (hash SHA-256) · C = NOME · D = ATIVO (SIM/NÃO) · E = CRIADO EM · F = CRIADO POR
//   G = PROJETOS LIBERADOS (IDs de implantação separados por espaço: o trecho entre /s/ e /exec do link)
// O externo só entra aqui com ATIVO = SIM e o ID deste projeto na coluna G. Entra sempre como EXTERNO (nunca ADM):
// vê as telas como a CONSULTA e pode lançar a meta do mês por loja, que para o ADM é só referência (fora da média).
// Se o mesmo login existir na aba LOGIN, vale o da LOGIN.
// =====================================================================
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
// ID da implantação deste projeto, como está no link cadastrado no Portal de Links:
// https://script.google.com/macros/s/ESTE_TRECHO/exec  →  cole só ESTE_TRECHO entre as aspas.
// Vazio = usa o endereço que o próprio Apps Script informa (reserva).
var ID_IMPLANTACAO_PORTAL = '';
var PERFIL_EXTERNO = 'EXTERNO';

function idDesteProjeto_() {
  if (ID_IMPLANTACAO_PORTAL) return ID_IMPLANTACAO_PORTAL.trim();
  try {
    var m = (ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/?#]+)\/(exec|dev)/);
    return m ? m[1] : '';
  } catch (erro) { return ''; }
}

// Lê a aba inteira uma vez. Devolve null se a aba não existir ou a planilha estiver fora do ar.
function lerExternosDaPlanilha_() {
  try {
    var aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS);
    if (!aba) return null;
    var dados = aba.getDataRange().getValues(), id = idDesteProjeto_(), lista = [];
    for (var i = 1; i < dados.length; i++) {
      var usuario = textoCelula_(dados[i][0]);
      if (!usuario) continue;
      var projetos = textoCelula_(dados[i][6]).split(/\s+/).filter(Boolean);
      lista.push({
        usuario: usuario,
        senha: textoCelula_(dados[i][1]),
        nome: textoCelula_(dados[i][2]),
        ativo: chaveNome_(dados[i][3]) === 'SIM',
        liberado: !!id && projetos.indexOf(id) !== -1
      });
    }
    return lista;
  } catch (erro) {
    Logger.log('Aba ' + ABA_EXTERNOS + ' não lida: ' + erro.message);
    return null;
  }
}

// Versão guardada por 5 minutos (sem a senha): usada para conferir o passe a cada chamada.
// Desativar a pessoa ou tirar o projeto dela vale em no máximo 5 minutos, inclusive para quem já está dentro.
function externosGuardados_() {
  var salvo = lerGuardado_('externos_tabela');
  if (salvo) return salvo.lista;
  var lista = lerExternosDaPlanilha_();
  if (lista === null) return []; // fora do ar: não guarda, tenta de novo na próxima
  var semSenha = lista.map(function (x) { return { usuario: x.usuario, nome: x.nome, ativo: x.ativo, liberado: x.liberado }; });
  guardar_('externos_tabela', { lista: semSenha }, 300);
  return semSenha;
}

function acharExterno_(lista, usuario) {
  var busca = normalizarUsuario_(usuario || '');
  for (var i = 0; i < lista.length; i++) if (normalizarUsuario_(lista[i].usuario) === busca) return lista[i];
  return null;
}

// Externo que pode entrar neste projeto (só quem NÃO está na LOGIN). comSenha = lê da planilha agora, com o hash.
function externoLiberado_(usuario, comSenha) {
  var lista = comSenha ? lerExternosDaPlanilha_() : externosGuardados_();
  var x = acharExterno_(lista || [], usuario);
  return x && x.ativo && x.liberado ? x : null;
}

// Quem lançou uma meta é externo? (está na lista de externos e não está na LOGIN; consulta da LOGIN guardada por 5 min)
var AUTORES_EXTERNOS_ = null;
function ehAutorExterno_(quem) {
  if (!AUTORES_EXTERNOS_) {
    AUTORES_EXTERNOS_ = {};
    externosGuardados_().forEach(function (x) { AUTORES_EXTERNOS_[normalizarUsuario_(x.usuario)] = true; });
  }
  var k = normalizarUsuario_(quem || '');
  if (!AUTORES_EXTERNOS_[k]) return false;
  var naLogin = comGuardado_('login_' + k.substring(0, 180), 300, function () {
    var achou = buscarUsuarioLogin_(quem);
    return achou ? { nome: achou.nome } : { nome: '' };
  });
  return !naLogin.nome;
}

// Rode no editor: lista os externos e diz, para cada um, se entra neste projeto e por quê.
function conferirExternos() {
  var id = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (id || '(não encontrado: preencha ID_IMPLANTACAO_PORTAL no topo)') + (ID_IMPLANTACAO_PORTAL ? '' : ' · reserva: endereço do próprio Apps Script'));
  var lista = lerExternosDaPlanilha_();
  if (lista === null) { Logger.log('ATENCAO: Aba ' + ABA_EXTERNOS + ' não encontrada (ou planilha central fora do ar). Usuários padrão continuam normais.'); return; }
  if (!lista.length) { Logger.log('Nenhum usuário externo cadastrado.'); return; }
  lista.forEach(function (x) {
    var motivos = [];
    if (buscarUsuarioLogin_(x.usuario)) motivos.push('também está na aba LOGIN (vale o da LOGIN)');
    if (!x.ativo) motivos.push('ATIVO não é SIM');
    if (!x.liberado) motivos.push('este projeto não está em PROJETOS LIBERADOS');
    if (!pareceHash_(x.senha)) motivos.push('SENHA não é um hash SHA-256 (só entra pelo login único)');
    var entra = x.ativo && x.liberado && !buscarUsuarioLogin_(x.usuario);
    Logger.log((entra ? 'OK: entra como EXTERNO (vê as telas e sugere a meta do mês, só referência)' : 'NAO: não entra como externo') + ' · ' + x.usuario + (x.nome ? ' (' + x.nome + ')' : '') + (motivos.length ? ' · ' + motivos.join(' · ') : ''));
  });
}

// =====================================================================
// PROTEÇÃO DO LOGIN: 5 senhas erradas = 15 minutos de bloqueio por usuário
// =====================================================================
var MSG_LOGIN_ERRADO = 'Usuário ou senha incorretos.';
function chaveTentativas_(usuario) { return 'tentativas_' + normalizarUsuario_(usuario || '').substring(0, 180); }
function bloqueado_(usuario) {
  return Number(CacheService.getScriptCache().get(chaveTentativas_(usuario)) || 0) >= 5;
}
function anotarErro_(usuario) {
  var cache = CacheService.getScriptCache(), k = chaveTentativas_(usuario);
  cache.put(k, String(Number(cache.get(k) || 0) + 1), 900);
}
function limparErros_(usuario) { CacheService.getScriptCache().remove(chaveTentativas_(usuario)); }

// "5" ou 5 -> 5. Qualquer coisa que não seja SÓ um número (vazio, texto, data) -> 999.
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

// monta a resposta de sessão enviada ao frontend
function montarSessao_(linha) {
  // Sem o passe o portal não consegue identificar quem salva: aqui ele é obrigatório
  var token = gerarTokenSSO_(linha.nome);

  // passe do dia, para quem marcar "Manter conectado" (o navegador só guarda se a pessoa marcar)
  var tokenDia = "";
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}

  return {
    sucesso: true,
    usuario: linha.nome,
    foto: linha.externo ? '' : fotoDoUsuario_(linha.nome), // foto da pasta do Drive (vazio = o portal mostra as iniciais)
    nivelAcesso: lerNivel_(linha.nivel),
    externo: !!linha.externo,
    nomeExibicao: linha.nomeExibicao || '',
    token: token,
    tokenDia: tokenDia
  };
}

// externo da aba USUARIOS EXTERNOS no mesmo formato da linha da LOGIN (nível 999: nunca ADM)
function linhaExterna_(x) {
  if (!x) return null;
  return { nome: x.usuario, senha: x.senha || '', nivel: 999, externo: true, nomeExibicao: x.nome || '' };
}

// LOGIN (senha em hash SHA-256; aceita senha antiga em texto só enquanto a célula não for convertida)
function realizarLogin(usuario, senha, mes) {
  try {
    if (!planilhaLogin_().getSheetByName("LOGIN")) {
      return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada." };
    }

    if (!usuario || bloqueado_(usuario)) {
      return { sucesso: false, mensagem: usuario ? 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.' : MSG_LOGIN_ERRADO };
    }

    // troca de senha aprovada passa a valer aqui, antes de conferir a senha digitada
    aplicarTrocaAprovada_(usuario);

    // LOGIN primeiro; se não estiver lá, o externo (só com senha em hash, ativo e liberado para este projeto)
    var linha = buscarUsuarioLogin_(usuario);
    if (!linha) {
      var externo = externoLiberado_(usuario, true);
      if (externo && pareceHash_(externo.senha)) linha = linhaExterna_(externo);
    }

    // mensagem única: não conta se o usuário existe
    if (!linha || !senhaConfere_(senha, linha.senha)) {
      anotarErro_(usuario);
      return { sucesso: false, mensagem: MSG_LOGIN_ERRADO };
    }
    limparErros_(usuario);

    var sessao = montarSessao_(linha);
    registrarHistoricoAcesso_(linha.nome);
    return comDadosIniciais_(sessao, mes);
  } catch (erro) {
    return { sucesso: false, mensagem: erro.message };
  }
}

// REGISTRO DE HISTÓRICO DE ACESSO
function registrarHistoricoAcesso_(usuario) {
  try {
    var planilha = planilhaMetas_();
    var abaHist = planilha.getSheetByName("HISTORICO DE ACESSO");

    // Cria a aba caso ela não exista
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

// Procura, na linha de títulos da aba LOGIN, a coluna onde anotar a data da troca de senha
// (título contendo "ALTERA", "TROCA" ou "ATUALIZA"). Nunca devolve a coluna da senha nem a do nível.
function colunaDataTrocaSenha_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL || c === COL_LOGIN_USUARIO) continue;
    var t = (titulos[c] || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    if (/ALTERA|TROCA|ATUALIZA/.test(t)) return c + 1;
  }
  return 0;
}

// =====================================================================
// TROCA DE SENHA POR SOLICITAÇÃO (precisa de aprovação)
// O pedido fica na aba "SOLICITACOES SENHA" da planilha geral do LOGIN.
//   A = DATA DO PEDIDO · B = USUÁRIO · C = NOVA SENHA (HASH) · D = STATUS · E = DATA DA DECISÃO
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
    // lista de opções na coluna STATUS, para aprovar/recusar com um clique
    var regra = SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build();
    aba.getRange('D2:D').setDataValidation(regra);
  }
  return aba;
}

function agoraTexto_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss");
}

// Chamada pelo portal (botão "Trocar senha"): registra o pedido; não altera a senha.
function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  if (!usuario || bloqueado_(usuario)) return { sucesso: false, mensagem: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.' };
  var linha = buscarUsuarioLogin_(usuario);
  // externo troca a senha pelo Portal de Links, não aqui
  if (!linha) return { sucesso: false, mensagem: externoLiberado_(usuario, false) ? 'Usuário externo: a senha é trocada pelo Portal de Links.' : 'Usuário não encontrado.' };
  if (!senhaConfere_(senhaAtual, linha.senha)) { anotarErro_(usuario); return { sucesso: false, mensagem: "A senha atual está incorreta." }; }
  limparErros_(usuario);

  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: "A nova senha precisa ter pelo menos 4 caracteres." };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: "A nova senha é igual à atual." };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario_(linha.nome);
  var novoHash = gerarHashSHA256_(nova);

  // se a pessoa já tem um pedido PENDENTE, ele é atualizado (não acumula vários pedidos)
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario_(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'PENDENTE') {
      aba.getRange(i + 1, 1, 1, 3).setValues([[agoraTexto_(), linha.nome, novoHash]]);
      return { sucesso: true, mensagem: "Solicitação atualizada. A nova senha passa a valer depois de aprovada." };
    }
  }
  aba.appendRow([agoraTexto_(), linha.nome, novoHash, 'PENDENTE', '']);
  return { sucesso: true, mensagem: "Solicitação enviada. A nova senha passa a valer depois de aprovada." };
}

function statusPedido_(valor) {
  return (valor || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

// No login: se houver pedido APROVADO para o usuário, grava a nova senha na aba LOGIN e marca APLICADO.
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
    if (!pareceHash_(novoHash)) return; // célula mexida à mão: não aplica

    var abaLogin = planilhaLogin_().getSheetByName("LOGIN");
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario_(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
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
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// =====================================================================
// FOTO DO USUÁRIO LOGADO (círculo no topo do portal)
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

// Lista da pasta guardada por 6 horas (o Drive não precisa ser lido toda vez)
function lerFotos_() {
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
    Logger.log('ERRO: Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos;
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 21600);
  return fotos;
}

// "Cláudio E." -> "CLAUDIO E"
function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// 1º nome igual + sobrenomes; se não achar, aceita só o 1º nome quando existir UMA única foto com esse nome.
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
// ESTRUTURA DA PLANILHA "01. METAS DAS LOJAS"
// =====================================================================
function planilhaMetas_() {
  return abrirPlanilha_(PLANILHA_METAS_ID);
}

// Rode UMA vez no editor: cria as abas que faltam e, a partir do histórico da aba GERENTE DIAaDIA,
// preenche as lojas e as seções (não apaga nem altera o histórico).
function prepararPlanilha() {
  CacheService.getScriptCache().removeAll(['lojas_ativas_n', 'secoes_ativas_n']);
  abaUsuarios_(); abaFeriados_(); abaVotos_(); abaSugestoes_(); abaRascunho_(); abaStatus_(); abaLinks_(); abaHistorico_();
  var abaL = abaLojas_(), abaS = abaSecoes_();
  var hist = planilhaMetas_().getSheetByName(ABA_DIA_A_DIA);
  if (!hist || hist.getLastRow() < 2) { Logger.log('ATENCAO: Aba ' + ABA_DIA_A_DIA + ' sem dados: preencha LOJAS e SECOES à mão.'); return; }

  var dados = hist.getRange(2, 2, hist.getLastRow() - 1, 6).getValues(); // B:G
  var ultimoAno = 0;
  dados.forEach(function (l) { if (Number(l[5]) > ultimoAno) ultimoAno = Number(l[5]); });
  var lojas = {}, secoes = {};
  dados.forEach(function (l) {
    if (Number(l[5]) !== ultimoAno) return;
    var id = idLoja_(l[1]);
    if (id) lojas[id] = textoCelula_(l[0]);
    if (textoCelula_(l[2])) secoes[textoCelula_(l[2])] = true;
  });

  if (abaL.getLastRow() < 2) {
    Object.keys(lojas).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (id) {
      var unidade = chaveNome_(lojas[id]);
      var marca = unidade.indexOf('MEUPRATA') !== -1 ? 'Meu Prata ' : unidade.indexOf('FRUTI') !== -1 ? 'Rede Fruti ' : lojas[id] + ' ';
      var nome = marca + (id.length < 2 ? '0' : '') + id;
      abaL.appendRow([id, lojas[id], nome, 'SIM']);
    });
  }
  if (abaS.getLastRow() < 2) Object.keys(secoes).sort().forEach(function (s) { abaS.appendRow([s]); });
  Logger.log('Pronto. ' + Object.keys(lojas).length + ' loja(s) e ' + Object.keys(secoes).length + ' seção(ões) de ' + ultimoAno + '. Agora preencha a aba USUARIOS METAS.');
}

function criarAba_(nome, titulos, colunasTexto) {
  if (ABAS_PRONTAS_[nome]) return ABAS_PRONTAS_[nome];
  ABAS_PRONTAS_[nome] = criarAbaSeFaltar_(nome, titulos, colunasTexto);
  return ABAS_PRONTAS_[nome];
}

function criarAbaSeFaltar_(nome, titulos, colunasTexto) {
  var planilha = planilhaMetas_();
  var aba = planilha.getSheetByName(nome);
  if (aba && aba.getLastRow() > 0) return aba;
  if (!aba) aba = planilha.insertSheet(nome);
  aba.appendRow(titulos);
  aba.getRange(1, 1, 1, titulos.length).setFontWeight('bold');
  aba.setFrozenRows(1);
  // mês e data ficam como TEXTO: a planilha não pode transformar "2026-11" em data
  (colunasTexto || []).forEach(function (c) { aba.getRange(c + ':' + c).setNumberFormat('@'); });
  return aba;
}

function abaLojas_() { return criarAba_(ABA_LOJAS, ['LOJA', 'UNIDADE', 'NOME', 'ATIVA'], ['A']); }
function abaSecoes_() { return criarAba_(ABA_SECOES, ['SEÇÃO']); }
// D = GRUPO: pessoas com o mesmo grupo contam como UM lançamento na média (ex.: líderes que dividem as lojas)
function abaUsuarios_() {
  var jaConferida = !!ABAS_PRONTAS_[ABA_USUARIOS];
  var aba = criarAba_(ABA_USUARIOS, ['USUÁRIO', 'PERFIL', 'LOJAS', 'GRUPO', 'NOME']);
  if (!jaConferida && !textoCelula_(aba.getRange(1, 4).getValue())) aba.getRange(1, 4).setValue('GRUPO'); // aba criada antes do grupo
  if (!jaConferida && !textoCelula_(aba.getRange(1, 5).getValue())) aba.getRange(1, 5).setValue('NOME'); // aba criada antes do nome
  return aba;
}

// =====================================================================
// LEITURA ÚNICA POR CHAMADA (desempenho)
// USUARIOS METAS: lida uma vez por chamada e guardada por 2 minutos (salvar o cadastro pelo portal limpa na hora).
// STATUS DIARIZACAO: lida uma vez por chamada; quem grava nela descarta a cópia, e a trava (comTrava_) também.
// =====================================================================
var MEMO_USUARIOS_ = null, MEMO_STATUS_ = null;
function linhasUsuarios_() {
  if (MEMO_USUARIOS_) return MEMO_USUARIOS_;
  var salvo = lerGuardado_('usuarios_metas');
  if (salvo) { MEMO_USUARIOS_ = salvo.linhas; return MEMO_USUARIOS_; }
  var linhas = abaUsuarios_().getDataRange().getValues().map(function (l) { return l.slice(0, 5).map(textoCelula_); });
  guardar_('usuarios_metas', { linhas: linhas }, 120);
  MEMO_USUARIOS_ = linhas;
  return linhas;
}
function linhasStatus_() {
  if (!MEMO_STATUS_) MEMO_STATUS_ = abaStatus_().getDataRange().getValues();
  return MEMO_STATUS_;
}

// login (minúsculo, sem espaços) -> nome que aparece nas telas (coluna NOME; vazio = primeiro nome do e-mail)
function apelidos_() {
  var dados = linhasUsuarios_(), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var nome = textoCelula_(dados[i][4]);
    if (dados[i][0] && nome) mapa[textoCelula_(dados[i][0]).toLowerCase().replace(/\s+/g, '')] = nome;
  }
  return mapa;
}

// nome (normalizado) -> grupo; quem não tem grupo conta sozinho
function gruposDeLancamento_() {
  var dados = linhasUsuarios_(), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var grupo = textoCelula_(dados[i][3]).toUpperCase();
    if (dados[i][0] && grupo) mapa[normalizarUsuario_(dados[i][0])] = grupo;
  }
  return mapa;
}
// a mesma aba guarda o voto de cada diretor e a meta oficial (TIPO = VOTO ou OFICIAL)
function abaVotos_() { return criarAba_(ABA_VOTOS, ['MÊS', 'LOJA', 'TIPO', 'DIRETOR', 'META', 'ATUALIZADO EM'], ['A', 'B', 'F']); }
function abaSugestoes_() { return criarAba_(ABA_SUGESTOES, ['MÊS', 'LOJA', 'SEÇÃO', 'VALOR', 'POR', 'EM'], ['A', 'B', 'F']); }
// rascunho da sugestão por seção: o que cada pessoa digitou e ainda não salvou (some ao salvar)
function abaRascunhoSugestao_() { return criarAba_(ABA_RASCUNHO_SUGESTAO, ['MÊS', 'LOJA', 'SEÇÃO', 'DIGITADO', 'VALOR SALVO ANTES', 'POR', 'EM'], ['A', 'B', 'D', 'E', 'G']); }
function abaRascunho_() { return criarAba_(ABA_RASCUNHO, ['MÊS', 'LOJA', 'SEÇÃO', 'DATA', 'VALOR', 'POR', 'EM'], ['A', 'B', 'D', 'G']); }
function abaStatus_() {
  var jaConferida = !!ABAS_PRONTAS_[ABA_STATUS];
  var aba = criarAba_(ABA_STATUS, ['MÊS', 'LOJA', 'STATUS', 'ENVIADA POR', 'ENVIADA EM', 'PEDIDO DE ALTERAÇÃO'], ['A', 'B', 'E', 'F']);
  if (!jaConferida && !textoCelula_(aba.getRange(1, 6).getValue())) aba.getRange(1, 6).setValue('PEDIDO DE ALTERAÇÃO'); // planilha criada antes do pedido
  return aba;
}
function abaLinks_() {
  var jaConferida = !!ABAS_PRONTAS_[ABA_LINKS];
  var aba = criarAba_(ABA_LINKS, ['ID', 'NOME', 'PERFIL', 'LOJAS', 'CRIADO POR', 'CRIADO EM', 'VÁLIDO ATÉ', 'STATUS', 'ÚLTIMO USO', 'TIPO'], ['A', 'D', 'F', 'G', 'I']);
  if (!jaConferida && !textoCelula_(aba.getRange(1, 10).getValue())) aba.getRange(1, 10).setValue('TIPO'); // planilha criada antes do link único
  return aba;
}
// FERIADOS: os nacionais o portal calcula sozinho; aqui entram os municipais e os da empresa.
//   A = DATA ("15/08" vale todo ano; "15/08/2026" só naquele ano) · B = NOME · C = LOJAS (vazio = todas; "11;12" = só essas)
function abaFeriados_() { return criarAba_(ABA_FERIADOS, ['DATA', 'NOME', 'LOJAS'], ['A']); }
function abaDatas_() { return criarAba_(ABA_DATAS, ['DATA OU REGRA', 'NOME', 'TIPO', 'LOJAS', 'AJUSTE %', 'DIAS'], ['A', 'D']); }
function abaHistorico_() { return criarAba_(ABA_HISTORICO, ['DATA', 'USUÁRIO', 'AÇÃO', 'MÊS', 'LOJA', 'SEÇÃO', 'DETALHE'], ['A', 'D', 'E']); }

var HISTORICO_PENDENTE_ = null;
function registrarAlteracao_(usuario, acao, mes, loja, secao, detalhe) {
  var linha = [agoraTexto_(), textoSeguro_(usuario), acao, mes, loja, textoSeguro_(secao), textoSeguro_(detalhe)];
  if (HISTORICO_PENDENTE_) { HISTORICO_PENDENTE_.push(linha); return; }
  try {
    abaHistorico_().appendRow(linha);
  } catch (erro) {
    Logger.log('Histórico não gravado: ' + erro.message);
  }
}

function gravarHistoricoPendente_() {
  var linhas = HISTORICO_PENDENTE_;
  HISTORICO_PENDENTE_ = null;
  if (!linhas || !linhas.length) return;
  try {
    var aba = abaHistorico_(), inicio = aba.getLastRow() + 1;
    garantirLinhas_(aba, inicio + linhas.length - 1);
    aba.getRange(inicio, 1, linhas.length, 7).setValues(linhas);
  } catch (erro) {
    Logger.log('Histórico não gravado: ' + erro.message);
  }
}

// texto que começa com = + - @ viraria fórmula na planilha: grava como texto
function textoSeguro_(texto) {
  var s = (texto === null || texto === undefined) ? '' : texto.toString();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// compara nomes sem diferenciar maiúsculas, acentos e espaços
// Perfil como a equipe escreve -> um dos quatro do portal. LOJA = GERENTE; DIRETOR, SUPERVISÃO e LÍDER = DIRETORIA;
// META GERENTE e GERENTE COMERCIAL = COMERCIAL (a meta dele é só referência, ao lado da média).
// COMPRADOR lança a meta do mês e vê o resto; CONSULTA só vê e extrai o Excel.
// Qualquer outra coisa devolve '' (quem tem login no portal e não tem perfil vira CONSULTA, em contexto_).
function ehLoginMetaGerente_(login) {
  return normalizarUsuario_(login || '').replace(/[^a-z]/g, '').indexOf('metagerente') !== -1;
}

function perfilPadrao_(texto) {
  var p = chaveNome_(texto);
  if (!p) return '';
  if (p.indexOf('ADM') === 0) return 'ADM';
  if (p.indexOf('COMERCIAL') !== -1 || p.indexOf('METAGERENTE') !== -1) return 'COMERCIAL';
  if (p.indexOf('DIRETOR') !== -1 || p.indexOf('SUPERVIS') !== -1 || p.indexOf('LIDER') !== -1) return 'DIRETORIA';
  if (p.indexOf('LOJA') !== -1 || p.indexOf('GERENTE') !== -1) return 'GERENTE';
  if (p.indexOf('COMPRA') !== -1) return 'COMPRADOR';
  if (p.indexOf('CONSULT') !== -1 || p.indexOf('VISUALIZ') !== -1) return 'CONSULTA';
  return '';
}

function chaveNome_(texto) {
  return (texto === null || texto === undefined ? '' : texto).toString().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').toUpperCase();
}

function textoCelula_(valor) {
  return (valor === null || valor === undefined) ? '' : valor.toString().trim();
}

// a planilha às vezes transforma o texto "03/11/2026 16:24:27" em data: volta sempre para o mesmo formato
function dataHoraTexto_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  return textoCelula_(valor);
}

// 1, "1", "01" e "LOJA 01" viram "1"
// LOJAS QUE MUDARAM DE NÚMERO: tudo o que estiver gravado com o número antigo (vendas, metas, diarizações,
// histórico, logins como "Rede Fruti 101") é lido como o número novo. Nada é apagado nem regravado na planilha.
var LOJAS_RENUMERADAS = {
  '101': { id: '27', nome: 'Meu Prata 27', unidade: 'MEU PRATA' },
  '102': { id: '26', nome: 'Meu Prata 26', unidade: 'MEU PRATA' }
};

function idLoja_(valor) {
  var m = textoCelula_(valor).match(/\d+/);
  if (!m) return '';
  var id = String(Number(m[0]));
  return LOJAS_RENUMERADAS[id] ? LOJAS_RENUMERADAS[id].id : id;
}

// linha da aba LOJAS ainda com o número antigo: mostra já com o número, o nome e a unidade novos.
// unidade: o mesmo texto que as outras lojas Meu Prata usam na aba (ex.: "MEUPRATA"), para não criar uma unidade diferente
function corrigirLinhaLoja_(linha, unidadeMeuPrata) {
  var m = textoCelula_(linha[0]).match(/\d+/), nova = m ? LOJAS_RENUMERADAS[String(Number(m[0]))] : null;
  if (!nova) return linha;
  var l = linha.slice();
  l[0] = nova.id; l[1] = unidadeMeuPrata || nova.unidade; l[2] = nova.nome;
  return l;
}
function unidadeMeuPrata_(linhas) {
  for (var i = 0; i < linhas.length; i++) {
    var n = Number((textoCelula_(linhas[i][0]).match(/\d+/) || [])[0]);
    if (n && !LOJAS_RENUMERADAS[String(n)] && chaveNome_(linhas[i][1]).indexOf('MEUPRATA') !== -1) return textoCelula_(linhas[i][1]);
  }
  return '';
}

// "2026-11" mesmo se alguém transformou a célula em data
// data -> "2026-10-05" sem Utilities.formatDate, que é lento demais para ser chamado em cada uma de milhares de linhas
function dataISO_(d) {
  var m = d.getMonth() + 1, dia = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dia < 10 ? '0' : '') + dia;
}

function lerMes_(valor) {
  if (valor instanceof Date) return dataISO_(valor).substring(0, 7);
  return textoCelula_(valor);
}

function lerData_(valor) {
  if (valor instanceof Date) return dataISO_(valor);
  return textoCelula_(valor);
}

function mesValido_(mes) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mes || '');
}

function mesAnterior_(mes) {
  var p = mes.split('-'), ano = Number(p[0]), m = Number(p[1]) - 1;
  if (m === 0) { m = 12; ano--; }
  return ano + '-' + (m < 10 ? '0' : '') + m;
}

function diasDoMes_(mes) {
  var p = mes.split('-');
  return new Date(Number(p[0]), Number(p[1]), 0).getDate();
}

function centavos_(valor) { return Math.round(Number(valor) * 100); }

// número válido e não negativo, com 2 casas; null quando não serve
function valorLimpo_(valor) {
  var n = Math.round(Number(valor) * 100) / 100;
  return (isFinite(n) && n >= 0 && valor !== '' && valor !== null && valor !== undefined) ? n : null;
}

function lerLojas_() {
  return comGuardado_('lojas_ativas', 600, lerLojasDaPlanilha_);
}

function lerLojasDaPlanilha_() {
  var dados = abaLojas_().getDataRange().getValues(), lista = [], porId = {}, unidadeMP = unidadeMeuPrata_(dados.slice(1));
  for (var i = 1; i < dados.length; i++) {
    var linha = corrigirLinhaLoja_(dados[i], unidadeMP), id = idLoja_(linha[0]);
    if (!id || chaveNome_(linha[3]) === 'NAO') continue;
    var loja = { id: id, unidade: textoCelula_(linha[1]), nome: textoCelula_(linha[2]) || 'Loja ' + id };
    // a mesma loja com o número antigo e o novo na aba: fica uma só (vale a linha com o número novo)
    if (porId[id]) { if (textoCelula_(dados[i][0]).match(/\d+/) && String(Number(textoCelula_(dados[i][0]).match(/\d+/)[0])) === id) Object.assign(porId[id], loja); continue; }
    porId[id] = loja;
    lista.push(loja);
  }
  return lista.sort(function (a, b) { return Number(a.id) - Number(b.id); });
}

function lerSecoes_() {
  return comGuardado_('secoes_ativas', 600, lerSecoesDaPlanilha_);
}

function lerSecoesDaPlanilha_() {
  var dados = abaSecoes_().getDataRange().getValues(), lista = [];
  for (var i = 1; i < dados.length; i++) {
    var s = textoCelula_(dados[i][0]);
    if (s && lista.indexOf(s) === -1) lista.push(s);
  }
  return lista;
}

function filtrarLojas_(lojas, texto) {
  var ids = [], todas = false;
  textoCelula_(texto).split(/[;,\n]+/).forEach(function (l) {
    if (chaveNome_(l) === 'TODAS') todas = true;
    else if (idLoja_(l)) ids.push(idLoja_(l));
  });
  return todas ? lojas : lojas.filter(function (l) { return ids.indexOf(l.id) !== -1; });
}

function lojaDoLogin_(login) {
  var m = textoCelula_(login).match(/^(?:meu\s*prata|rede\s*fruti|loja)[\s._-]*0*(\d+)$/i);
  return m ? m[1] : '';
}

// quem é a pessoa: vem SEMPRE do passe assinado, nunca de um nome enviado pelo navegador
function contexto_(token) {
  if (!token) return null;
  if (token.toString().indexOf('C.') === 0) return contextoLink_(token);

  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  // o passe já é assinado: a consulta à aba LOGIN só confirma que o usuário continua existindo
  var linha = comGuardado_('login_' + normalizarUsuario_(usuario).substring(0, 180), 300, function () {
    var achou = buscarUsuarioLogin_(usuario);
    return achou ? { nome: achou.nome } : { nome: '' };
  });
  if (!linha.nome) {
    // não está na LOGIN: externo ativo e liberado para este projeto (reconferido a cada chamada, lista guardada por até 5 min)
    var externo = externoLiberado_(usuario, false);
    if (!externo) return null;
    return { usuario: externo.usuario, perfil: PERFIL_EXTERNO, lojas: lerLojas_(), link: false, externo: true };
  }

  var dados = linhasUsuarios_();
  var busca = normalizarUsuario_(linha.nome);
  var perfil = '', textoLojas = [];
  var peso = { ADM: 6, DIRETORIA: 5, COMERCIAL: 4, COMPRADOR: 3, GERENTE: 2, CONSULTA: 1 };
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0] || normalizarUsuario_(dados[i][0]) !== busca) continue;
    var p = perfilPadrao_(dados[i][1]);
    if (peso[p] && (!perfil || peso[p] > peso[perfil])) perfil = p;
    textoLojas.push(textoCelula_(dados[i][2]));
  }

  var lojas = lerLojas_();
  // login de loja do portal ("Meu Prata 01", "Rede Fruti 101", "Loja 05") já é gerente daquela loja, sem cadastro
  var daLoja = perfil ? '' : lojaDoLogin_(linha.nome);
  if (daLoja && filtrarLojas_(lojas, daLoja).length) {
    perfil = 'GERENTE';
    textoLojas.push(daLoja);
  }
  // qualquer outro login do portal: só visualiza e extrai o Excel
  if (!perfil) perfil = 'CONSULTA';
  if (perfil === 'GERENTE') lojas = filtrarLojas_(lojas, textoLojas.join(';'));
  return { usuario: linha.nome, perfil: perfil, lojas: lojas, link: false };
}

function sessaoExpirada_() {
  return { sucesso: false, expirou: true, mensagem: 'Sua sessão expirou. Saia e entre de novo.' };
}

function comTrava_(funcao) {
  var trava = LockService.getScriptLock();
  try { trava.waitLock(25000); } catch (erro) { return { sucesso: false, mensagem: 'O portal está ocupado. Tente de novo em instantes.' }; }
  HISTORICO_PENDENTE_ = [];
  MEMO_STATUS_ = null; // com a trava na mão, lê a situação de novo (outra pessoa pode ter gravado antes)
  try {
    return funcao();
  } finally {
    gravarHistoricoPendente_();
    trava.releaseLock();
  }
}

// =====================================================================
// LINK TEMPORÁRIO: acesso para quem não tem usuário oficial
// O endereço leva um código sorteado; a validade e o status são conferidos a CADA chamada,
// então revogar na tela ou na aba corta o acesso na hora. O passe do link é assinado com
// chave própria e não serve para entrar nos outros portais.
// =====================================================================
function assinarLink_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, getChaveSSO_() + '|link-temporario'));
}

// nome: quem se identificou ao entrar por um link único (fica assinado, a pessoa não troca depois)
function gerarPasseLink_(id, nome) {
  var dados = Utilities.base64EncodeWebSafe(JSON.stringify({ c: id, n: nome || '', exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 }), Utilities.Charset.UTF_8);
  return 'C.' + dados + '.' + assinarLink_(dados);
}

function buscarLink_(id) {
  var aba = abaLinks_();
  var dados = aba.getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) {
    if (textoCelula_(dados[i][0]) === id) {
      return { linha: i + 1, id: id, nome: textoCelula_(dados[i][1]), perfil: chaveNome_(dados[i][2]), lojas: textoCelula_(dados[i][3]),
               criadoPor: textoCelula_(dados[i][4]), criadoEm: textoCelula_(dados[i][5]), validade: lerData_(dados[i][6]),
               status: chaveNome_(dados[i][7]), ultimoUso: textoCelula_(dados[i][8]), tipo: chaveNome_(dados[i][9]) === 'UNICO' ? 'UNICO' : 'PESSOA' };
    }
  }
  return null;
}

function linkVale_(link) {
  if (!link || link.status !== 'ATIVO') return false;
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') <= link.validade;
}

function contextoLink_(token) {
  try {
    var partes = token.toString().split('.');
    if (partes.length !== 3 || assinarLink_(partes[1]) !== partes[2]) return null;
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[1])).getDataAsString('UTF-8'));
    if (!dados.c || Date.now() > dados.exp) return null;
    var link = buscarLink_(dados.c);
    if (!linkVale_(link)) return null;
    if (link.tipo === 'UNICO' && !dados.n) return null;
    var lojas = lerLojas_();
    if (link.perfil === 'GERENTE' || link.perfil === LINK_META_LOJA) lojas = filtrarLojas_(lojas, link.lojas);
    return { usuario: (dados.n || link.nome) + ' (link)', perfil: link.perfil, lojas: lojas, link: true, idLink: link.id, nomeLink: dados.n || '' };
  } catch (erro) {
    return null;
  }
}

// Entrada pelo endereço com ?link=...
function entrarPorLink_(id) {
  try {
    var link = buscarLink_(textoCelula_(id));
    if (!linkVale_(link)) return { sucesso: false, mensagem: 'Este link temporário venceu ou foi cancelado. Peça um novo a quem enviou.' };
    if (link.tipo === 'UNICO') return { sucesso: false, pedirNome: true, idLink: link.id, titulo: link.nome, metaLoja: link.perfil === LINK_META_LOJA };
    abaLinks_().getRange(link.linha, 9).setValue(agoraTexto_());
    registrarAlteracao_(link.nome + ' (link)', 'ENTROU POR LINK', '', '', '', link.perfil);
    return { sucesso: true, usuario: link.nome, foto: '', token: gerarPasseLink_(link.id), link: true };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível abrir o link: ' + erro.message };
  }
}

// Link único: vários usam o mesmo endereço, e cada um se identifica pelo nome ao entrar
function entrarLinkUnico(id, nome) {
  try {
    var link = buscarLink_(textoCelula_(id));
    if (!linkVale_(link) || link.tipo !== 'UNICO') return { sucesso: false, mensagem: 'Este link temporário venceu ou foi cancelado. Peça um novo a quem enviou.' };
    nome = textoCelula_(nome).replace(/\s+/g, ' ').substring(0, 60);
    if (nome.length < 2) return { sucesso: false, mensagem: 'Digite o seu nome.' };
    abaLinks_().getRange(link.linha, 9).setValue(agoraTexto_());
    registrarAlteracao_(nome + ' (link)', 'ENTROU POR LINK ÚNICO', '', '', '', link.nome + ' · ' + link.perfil);
    return { sucesso: true, usuario: nome, foto: '', token: gerarPasseLink_(link.id, nome), link: true, metaLoja: link.perfil === LINK_META_LOJA };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível abrir o link: ' + erro.message };
  }
}

// =====================================================================
// LINK DA META DA LOJA (feito para o celular)
// O ADM gera em "Links temporários" › "Meta da loja". A pessoa abre o link, diz o nome, escolhe a loja,
// vê as vendas e digita a meta do mês. Grava como a meta lançada pela própria loja: na Meta oficial ela
// aparece na coluna "Lançada pela loja", só como referência (fora da média). Nunca mexe na meta oficial.
// =====================================================================
var LINK_META_LOJA = 'LOJA_META';
var SUFIXO_META_LOJA = ' (link loja)';

function ctxMetaLoja_(token) {
  var ctx = contexto_(token);
  if (!ctx) return { erro: sessaoExpirada_() };
  if (!ctx.link || ctx.perfil !== LINK_META_LOJA) return { erro: { sucesso: false, mensagem: 'Este acesso não é o link da meta da loja.' } };
  return { ctx: ctx };
}

// quem lançou pelo link da loja: "Maria (link loja)"
function autorMetaLoja_(ctx) {
  return textoCelula_(ctx.nomeLink || 'Loja').substring(0, 60) + SUFIXO_META_LOJA;
}
function ehAutorLinkLoja_(quem) {
  return textoCelula_(quem).slice(-SUFIXO_META_LOJA.length) === SUFIXO_META_LOJA;
}

// mês que está sendo planejado: o atual, se alguma loja ainda não tem meta oficial nele; senão o próximo
function mesPlanejado_(lojas, linhasVotos) {
  var hoje = new Date(), tz = Session.getScriptTimeZone();
  var mesHoje = Utilities.formatDate(hoje, tz, 'yyyy-MM'), comOficial = {};
  for (var o = 1; o < linhasVotos.length; o++) {
    if (lerMes_(linhasVotos[o][0]) === mesHoje && chaveNome_(linhasVotos[o][2]) === 'OFICIAL') comOficial[idLoja_(linhasVotos[o][1])] = true;
  }
  var falta = lojas.some(function (l) { return !comOficial[l.id]; });
  return falta ? mesHoje : Utilities.formatDate(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1), tz, 'yyyy-MM');
}

// vendas para comparar (mesmas da tela Lançar meta), calculadas com todas as lojas e guardadas por 1 hora
function comparativoGuardado_(mes) {
  var chave = 'comparativo2_' + mes + '_' + mesesDoComparativo_(mes).ant1 + '_' + versaoVendas_() + '_' + versaoDiarizacao_();
  var comp = lerGuardado_(chave);
  if (comp) return comp;
  var vendas = comGuardado_('vendas_dia_' + versaoVendas_(), 3600, function () { return abaVendas_().getDataRange().getValues(); });
  var todas = {};
  lerLojas_().forEach(function (l) { todas[l.id] = true; });
  comp = lerComparativo_(mes, todas, vendas);
  if (!comp.erro) guardar_(chave, comp, 3600);
  return comp;
}

// Tudo o que a tela do link precisa, numa chamada só
function getMetaLoja(token) {
  var acesso = ctxMetaLoja_(token);
  if (acesso.erro) return acesso.erro;
  var ctx = acesso.ctx, votos = abaVotos_().getDataRange().getValues();
  var mes = mesPlanejado_(ctx.lojas, votos), autor = normalizarUsuario_(autorMetaLoja_(ctx));
  var permitidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });
  var oficial = {}, minhas = {};
  for (var i = 1; i < votos.length; i++) {
    var loja = idLoja_(votos[i][1]);
    if (lerMes_(votos[i][0]) !== mes || !permitidas[loja]) continue;
    var tipo = chaveNome_(votos[i][2]);
    if (tipo === 'OFICIAL') oficial[loja] = Number(votos[i][4]) || 0;
    else if (tipo === 'VOTO' && normalizarUsuario_(votos[i][3]) === autor) minhas[loja] = { valor: Number(votos[i][4]) || 0, em: dataHoraTexto_(votos[i][5]) };
  }
  var comp = {};
  try { comp = comparativoGuardado_(mes); } catch (erro) { comp = { erro: erro.message }; }
  var soPermitidas = { vendas: {}, projetado: {}, dias: {}, erro: comp.erro || '' };
  ['vendas', 'projetado', 'dias'].forEach(function (k) { Object.keys(comp[k] || {}).forEach(function (l) { if (permitidas[l]) soPermitidas[k][l] = comp[k][l]; }); });
  var r = { sucesso: true, mes: mes, nome: ctx.nomeLink || '', lojas: ctx.lojas, oficial: oficial, minhas: minhas, comparativo: soPermitidas, feriados: {} };
  try { r.feriados = feriadosDoMesEAnoAnterior_(mes); } catch (erro) {}
  try { r.datasEspeciais = datasEspeciaisPara_(mes); } catch (erro) { r.datasEspeciais = {}; } // dias de loja fechada
  try { r.token = gerarPasseLink_(ctx.idLink, ctx.nomeLink); } catch (erro) {}
  return r;
}

// valor em reais (a tela converte o que foi digitado em mil)
function salvarMetaLoja(token, loja, mes, valor) {
  var acesso = ctxMetaLoja_(token);
  if (acesso.erro) return acesso.erro;
  var ctx = acesso.ctx;
  loja = idLoja_(loja);
  if (!ctx.lojas.some(function (l) { return l.id === loja; })) return { sucesso: false, mensagem: 'Este link não é desta loja.' };
  var v = valorLimpo_(valor);
  if (v === null || v <= 0) return { sucesso: false, mensagem: 'Digite um valor maior que zero.' };
  var autor = autorMetaLoja_(ctx);
  return comTrava_(function () {
    var aba = abaVotos_(), linhas = aba.getDataRange().getValues();
    // o mês é sempre o que está sendo planejado agora (o navegador não escolhe)
    var mesCerto = mesPlanejado_(ctx.lojas, linhas);
    if (mes !== mesCerto) return { sucesso: false, mensagem: 'O mês da meta mudou. Abra o link de novo.' };
    for (var i = 1; i < linhas.length; i++) {
      if (lerMes_(linhas[i][0]) === mesCerto && idLoja_(linhas[i][1]) === loja && chaveNome_(linhas[i][2]) === 'OFICIAL') {
        return { sucesso: false, mensagem: 'A meta oficial desta loja já foi definida.' };
      }
    }
    var meu = normalizarUsuario_(autor);
    gravarPorChave_(aba, 6, function (l) {
      return lerMes_(l[0]) === mesCerto && chaveNome_(l[2]) === 'VOTO' && normalizarUsuario_(l[3]) === meu && idLoja_(l[1]) === loja;
    }, [[mesCerto, loja, 'VOTO', textoSeguro_(autor), v, agoraTexto_()]]);
    registrarAlteracao_(ctx.usuario, 'META DA LOJA (LINK)', mesCerto, loja, '', 'R$ ' + v);
    SpreadsheetApp.flush();
    return getMetaLoja(token);
  });
}

function podeGerenciarLinks_(ctx) {
  return !ctx.link && (ctx.perfil === 'ADM' || ctx.perfil === 'DIRETORIA' || ctx.perfil === 'COMERCIAL');
}

function enderecoPortal_() {
  // o endereço /dev só abre para quem edita o projeto; o link sempre usa o público (/exec)
  try { return (ScriptApp.getService().getUrl() || '').replace(/\/dev$/, '/exec'); } catch (erro) { return ''; }
}

function listarLinks(token) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!podeGerenciarLinks_(ctx)) return { sucesso: false, mensagem: 'Sem permissão para ver links.' };
  var dados = abaLinks_().getDataRange().getValues(), base = enderecoPortal_(), lista = [];
  for (var i = dados.length - 1; i >= 1; i--) {
    var link = buscarLink_(textoCelula_(dados[i][0]));
    if (!link) continue;
    lista.push({ id: link.id, nome: link.nome, perfil: link.perfil, lojas: link.lojas, criadoPor: link.criadoPor, validade: link.validade,
                 ativo: linkVale_(link), status: link.status, tipo: link.tipo, ultimoUso: link.ultimoUso, url: base + '?link=' + link.id });
  }
  return { sucesso: true, links: lista };
}

function criarLink(token, nome, perfil, lojas, dias, tipo) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!podeGerenciarLinks_(ctx)) return { sucesso: false, mensagem: 'Sem permissão para criar links.' };

  nome = textoCelula_(nome);
  perfil = chaveNome_(perfil);
  dias = Math.floor(Number(dias));
  if (!nome) return { sucesso: false, mensagem: 'Informe o nome da pessoa.' };
  if (['DIRETORIA', 'COMERCIAL', 'GERENTE', LINK_META_LOJA].indexOf(perfil) === -1) return { sucesso: false, mensagem: 'Perfil inválido.' };
  if (!(dias >= 1 && dias <= 60)) return { sucesso: false, mensagem: 'A validade precisa ser de 1 a 60 dias.' };
  if (perfil === LINK_META_LOJA) tipo = 'UNICO'; // link da meta da loja: várias lojas usam o mesmo endereço

  var textoLojas = '';
  if (perfil === 'GERENTE' || perfil === LINK_META_LOJA) {
    var validas = lerLojas_().map(function (l) { return l.id; });
    var escolhidas = (lojas || []).map(idLoja_).filter(function (l) { return validas.indexOf(l) !== -1; });
    if (tipo === 'UNICO' && (lojas || []).indexOf('TODAS') !== -1) escolhidas = ['TODAS'];
    if (!escolhidas.length) return { sucesso: false, mensagem: perfil === LINK_META_LOJA ? 'Escolha a loja (ou todas).' : 'Escolha a loja do gerente.' };
    textoLojas = escolhidas.join(';');
  }

  var fim = new Date(Date.now() + dias * 86400000);
  var validade = Utilities.formatDate(fim, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var id = Utilities.getUuid().replace(/-/g, '');
  return comTrava_(function () {
    abaLinks_().appendRow([id, textoSeguro_(nome), perfil, textoLojas, textoSeguro_(ctx.usuario), agoraTexto_(), validade, 'ATIVO', '', tipo === 'UNICO' ? 'UNICO' : 'PESSOA']);
    registrarAlteracao_(ctx.usuario, 'LINK CRIADO', '', textoLojas, '', nome + ' · ' + perfil + ' · até ' + validade);
    SpreadsheetApp.flush();
    var r = listarLinks(token);
    r.url = enderecoPortal_() + '?link=' + id;
    return r;
  });
}

function revogarLink(token, id) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!podeGerenciarLinks_(ctx)) return { sucesso: false, mensagem: 'Sem permissão para cancelar links.' };
  return comTrava_(function () {
    var link = buscarLink_(textoCelula_(id));
    if (!link) return { sucesso: false, mensagem: 'Link não encontrado.' };
    abaLinks_().getRange(link.linha, 8).setValue('REVOGADO');
    registrarAlteracao_(ctx.usuario, 'LINK CANCELADO', '', '', '', link.nome);
    SpreadsheetApp.flush();
    return listarLinks(token);
  });
}

// =====================================================================
// LEITURA: tudo o que a tela precisa para um mês, já filtrado pelo perfil da pessoa
// =====================================================================
function getDadosMetas(token, mes, inicial) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  // quem planeja abre no próximo mês, que é o que está sendo definido
  var linhasVotos = null; // lida uma vez só nesta chamada
  if (inicial === true && ['ADM', 'DIRETORIA', 'COMERCIAL', 'COMPRADOR', 'CONSULTA', PERFIL_EXTERNO].indexOf(ctx.perfil) !== -1) {
    var hoje = new Date();
    var mesHoje = Utilities.formatDate(hoje, Session.getScriptTimeZone(), 'yyyy-MM');
    var comOficial = {};
    linhasVotos = abaVotos_().getDataRange().getValues();
    for (var o = 1; o < linhasVotos.length; o++) {
      if (lerMes_(linhasVotos[o][0]) === mesHoje && chaveNome_(linhasVotos[o][2]) === 'OFICIAL') comOficial[idLoja_(linhasVotos[o][1])] = true;
    }
    var faltaOficial = ctx.lojas.some(function (l) { return !comOficial[l.id]; });
    mes = faltaOficial ? mesHoje : Utilities.formatDate(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1), Session.getScriptTimeZone(), 'yyyy-MM');
  }
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };

  var r = {
    sucesso: true, usuario: ctx.usuario, perfil: ctx.perfil, link: ctx.link, mes: mes,
    podeLinks: podeGerenciarLinks_(ctx), lojas: ctx.lojas, secoes: lerSecoes_(),
    pessoas: ctx.perfil === 'ADM' && !ctx.link ? pessoasDoPortal_() : [],
    feriados: feriadosDoMesEAnoAnterior_(mes),
    apelidos: {},
    datasEspeciais: {},
    votos: [], mediaVotos: {}, oficial: {}, oficialAnterior: {}, sugestoes: {}, sugestoesAnteriores: {}, status: {}, dias: {}, vendas: {}, vendasAte: '', vendasMes: {}, erroVendasMes: ''
  };
  try { r.token = ctx.link ? gerarPasseLink_(ctx.idLink, ctx.nomeLink) : gerarTokenSSO_(ctx.usuario); } catch (erro) {}
  if (!ctx.perfil) return r;
  try { r.datasEspeciais = datasEspeciaisPara_(mes); } catch (erro) { r.datasEspeciais = {}; }
  try { r.apelidos = apelidos_(); } catch (erro) { r.apelidos = {}; }
  // externos aparecem pelo nome da coluna C (só para quem vê o lançamento dos outros: o ADM)
  if (ctx.perfil === 'ADM') {
    try { externosGuardados_().forEach(function (x) { var k = x.usuario.toLowerCase().replace(/\s+/g, ''); if (x.nome && !r.apelidos[k]) r.apelidos[k] = x.nome; }); } catch (erro) {}
  }

  var permitidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });
  var anterior = mesAnterior_(mes);

  // votos e meta oficial
  var votos = linhasVotos || abaVotos_().getDataRange().getValues();
  // perfil de quem lançou: a meta do gerente comercial é só referência (coluna própria, fora da média)
  var perfis = {};
  var lancaMeta = ctx.perfil === 'ADM' || ctx.perfil === 'DIRETORIA' || ctx.perfil === 'COMPRADOR';
  if (lancaMeta) pessoasDoPortal_().forEach(function (p) { perfis[normalizarUsuario_(p.nome)] = p.perfil; });
  var grupos = lancaMeta ? gruposDeLancamento_() : {};
  r.grupoDe = grupos;
  for (var i = 1; i < votos.length; i++) {
    var mesV = lerMes_(votos[i][0]), lojaV = idLoja_(votos[i][1]);
    if (!permitidas[lojaV] || (mesV !== mes && mesV !== anterior)) continue;
    var tipo = chaveNome_(votos[i][2]), valor = Number(votos[i][4]) || 0;
    if (tipo === 'OFICIAL') {
      if (mesV === mes) r.oficial[lojaV] = valor; else r.oficialAnterior[lojaV] = valor;
    } else if (mesV === mes && (ctx.perfil === 'GERENTE' || ctx.perfil === PERFIL_EXTERNO)) {
      // a loja e o externo veem só o que eles mesmos lançaram (sem a média dos outros)
      var quemLoja = textoCelula_(votos[i][3]);
      if (normalizarUsuario_(quemLoja) === normalizarUsuario_(ctx.usuario)) r.votos.push({ loja: lojaV, diretor: quemLoja, grupo: '', perfil: ctx.perfil, meta: valor });
    } else if (mesV === mes && (ctx.perfil === 'ADM' || ctx.perfil === 'DIRETORIA' || ctx.perfil === 'COMPRADOR')) {
      // todos veem a média; o valor de cada um só o ADM vê (o diretor vê só o seu)
      // a média é por lançamento: membros do mesmo grupo viram um só (média entre eles, se os dois lançarem a mesma loja)
      var quem = textoCelula_(votos[i][3]), chave = grupos[normalizarUsuario_(quem)] || quem;
      // meta lançada pelo link da loja conta como "lançada pela loja"
      var perfilQuem = ehLoginMetaGerente_(quem) ? 'COMERCIAL' : ehVotoDaLoja_(quem, perfis) ? 'GERENTE' : ehAutorExterno_(quem) ? PERFIL_EXTERNO : (perfis[normalizarUsuario_(quem)] || '');
      // meta gerente (comercial), a meta lançada pela própria loja e a do externo: só referência, fora da média
      var soReferencia = perfilQuem === PERFIL_EXTERNO || ((perfilQuem === 'COMERCIAL' || perfilQuem === 'GERENTE') && !grupos[normalizarUsuario_(quem)]);
      if (!soReferencia) {
        if (!r.mediaVotos[lojaV]) r.mediaVotos[lojaV] = {};
        if (!r.mediaVotos[lojaV][chave]) r.mediaVotos[lojaV][chave] = {};
        r.mediaVotos[lojaV][chave][quem] = valor;
      }
      if (ctx.perfil === 'ADM' || normalizarUsuario_(quem) === normalizarUsuario_(ctx.usuario)) {
        r.votos.push({ loja: lojaV, diretor: quem, grupo: grupos[normalizarUsuario_(quem)] || '', perfil: perfilQuem, meta: valor });
      }
    }
  }

  // sugestão por seção
  var sug = abaSugestoes_().getDataRange().getValues();
  for (var s = 1; s < sug.length; s++) {
    var mesS = lerMes_(sug[s][0]), lojaS = idLoja_(sug[s][1]);
    if (!permitidas[lojaS] || (mesS !== mes && mesS !== anterior)) continue;
    var destino = mesS === mes ? r.sugestoes : r.sugestoesAnteriores;
    if (!destino[lojaS]) destino[lojaS] = {};
    destino[lojaS][textoCelula_(sug[s][2])] = Number(sug[s][3]) || 0;
  }
  // rascunho da sugestão (só o de quem está entrando; vale em qualquer computador)
  if ((ctx.perfil === 'COMERCIAL' || ctx.perfil === 'ADM') && !ctx.link) {
    try { r.rascunhoSugestao = lerRascunhoSugestao_(ctx.usuario, mes); } catch (erro) { r.rascunhoSugestao = null; }
  }

  // situação da diarização
  var st = linhasStatus_();
  for (var t = 1; t < st.length; t++) {
    if (lerMes_(st[t][0]) !== mes || !permitidas[idLoja_(st[t][1])]) continue;
    r.status[idLoja_(st[t][1])] = { status: chaveNome_(st[t][2]), enviadaPor: textoCelula_(st[t][3]), enviadaEm: dataHoraTexto_(st[t][4]), pedido: textoCelula_(st[t][5]) };
  }

  // dias
  var dias = abaRascunho_().getDataRange().getValues();
  r.rascunhoEm = {};
  for (var d = 1; d < dias.length; d++) {
    var lojaD = idLoja_(dias[d][1]);
    if (lerMes_(dias[d][0]) !== mes || !permitidas[lojaD]) continue;
    // cada salvamento regrava POR e EM em todas as linhas da loja: qualquer linha diz quando foi o último
    if (!r.rascunhoEm[lojaD] && dias[d][6]) r.rascunhoEm[lojaD] = { por: textoCelula_(dias[d][5]), em: dataHoraTexto_(dias[d][6]) };
    if (dias[d][4] === '' || dias[d][4] === null) continue;
    var secao = textoCelula_(dias[d][2]);
    if (!r.dias[lojaD]) r.dias[lojaD] = {};
    if (!r.dias[lojaD][secao]) r.dias[lojaD][secao] = {};
    r.dias[lojaD][secao][lerData_(dias[d][3])] = Number(dias[d][4]) || 0;
  }

  // vendas do mês, por dia
  var vendas = comGuardado_('vendas_dia_' + versaoVendas_(), 3600, function () { return abaVendas_().getDataRange().getValues(); });
  for (var v = 1; v < vendas.length; v++) {
    var lojaVenda = idLoja_(vendas[v][1]);
    if (lerMes_(vendas[v][0]) !== mes || !permitidas[lojaVenda]) continue;
    var secaoVenda = textoCelula_(vendas[v][2]), dataVenda = lerData_(vendas[v][3]);
    if (!r.vendas[lojaVenda]) r.vendas[lojaVenda] = {};
    if (!r.vendas[lojaVenda][secaoVenda]) r.vendas[lojaVenda][secaoVenda] = {};
    r.vendas[lojaVenda][secaoVenda][dataVenda] = Number(vendas[v][4]) || 0;
    if (dataVenda > r.vendasAte) r.vendasAte = dataVenda;
  }

  // mês antigo já saiu de VENDAS DIA: o total vem do resumo mensal
  if (!r.vendasAte && mes < Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM')) {
    try {
      var todasMes = {};
      lerLojas_().forEach(function (l) { todasMes[l.id] = true; });
      var vendasDoMes = comGuardado_('vendas_mes_' + mes + '_' + versaoVendas_(), 3600, function () { return lerVendaMensal_(mes, todasMes); });
      Object.keys(vendasDoMes).forEach(function (l) { if (permitidas[l]) r.vendasMes[l] = vendasDoMes[l]; });
    } catch (erro) { r.erroVendasMes = erro.message; }
  }

  if (ctx.perfil === 'COMERCIAL' || ctx.perfil === 'ADM') {
    try {
      var fechado = mesesDoComparativo_(mes).fechado, mesesSec = [];
      for (var q = 0, mm = fechado; q < 12; q++, mm = mesAnterior_(mm)) mesesSec.push(mm);
      // ano anterior: o mês anterior ao da meta e o próprio mês, um ano antes (meta de nov/26 -> out/25 e nov/25)
      var pasMes = mes;
      for (var qp = 0; qp < 12; qp++) pasMes = mesAnterior_(pasMes);
      var mesesPas = [mesAnterior_(pasMes), pasMes];
      var todasSec = {};
      lerLojas_().forEach(function (l) { todasSec[l.id] = true; });
      var porSec = comGuardado_('vendas_secoes_' + fechado + '_' + mes + '_' + versaoVendas_(), 3600, function () {
        var quaisSec = {}, saida = {};
        mesesSec.concat(mesesPas).forEach(function (x) { quaisSec[x] = true; });
        var lido = lerVendasPorMes_(quaisSec, todasSec);
        Object.keys(lido.mapa).forEach(function (k) {
          var pk = k.split('|');
          if (!saida[pk[1]]) saida[pk[1]] = {};
          saida[pk[1]][pk[0]] = lido.mapa[k].secoes;
        });
        return saida;
      });
      r.vendasSecoes = {};
      Object.keys(porSec).forEach(function (l) { if (permitidas[l]) r.vendasSecoes[l] = porSec[l]; });
      r.mesesSecoes = mesesSec;
      r.mesesSecoesPas = mesesPas;
    } catch (erro) { r.vendasSecoes = {}; r.mesesSecoes = []; r.mesesSecoesPas = []; }

    // MÊS QUE ESTÁ FECHANDO (ex.: meta de dez feita em 30/11 → novembro ainda aberto): entra na base como o mês
    // mais recente, com a venda por seção até agora PROJETADA para o mês inteiro. A projeção de cada seção usa
    // a mesma conta da loja (pela meta diarizada, ou média por dia sem diarização): seção × (projetado ÷ vendido da loja).
    try {
      var cmpSec = mesesDoComparativo_(mes);
      if (cmpSec.ant1 > cmpSec.fechado) {
        var anda = cmpSec.ant1, compSec = comparativoGuardado_(mes), porLojaSec = {}, ate = '';
        for (var va = 1; va < vendas.length; va++) {
          var lojaA = idLoja_(vendas[va][1]);
          if (lerMes_(vendas[va][0]) !== anda || !permitidas[lojaA]) continue;
          var secA = textoCelula_(vendas[va][2]), dataA = lerData_(vendas[va][3]);
          if (!porLojaSec[lojaA]) porLojaSec[lojaA] = {};
          porLojaSec[lojaA][secA] = (porLojaSec[lojaA][secA] || 0) + (Number(vendas[va][4]) || 0);
          if (dataA > ate) ate = dataA;
        }
        Object.keys(porLojaSec).forEach(function (l) {
          var vendido = ((compSec.vendas || {})[l] || {})[anda], projetado = ((compSec.projetado || {})[l] || {})[anda];
          var fator = vendido && projetado ? projetado / vendido : 1;
          if (!r.vendasSecoes[l]) r.vendasSecoes[l] = {};
          r.vendasSecoes[l][anda] = {};
          Object.keys(porLojaSec[l]).forEach(function (s) { r.vendasSecoes[l][anda][s] = Math.round(porLojaSec[l][s] * fator); });
        });
        if (Object.keys(porLojaSec).length) { r.mesSecaoAndamento = anda; r.ateSecaoAndamento = ate; }
      }
    } catch (erro) { r.mesSecaoAndamento = ''; }
  }

  if (ctx.perfil === 'ADM' || ctx.perfil === 'DIRETORIA' || ctx.perfil === 'COMPRADOR' || ctx.perfil === 'GERENTE' || ctx.perfil === PERFIL_EXTERNO) {
    // calculado sempre com todas as lojas (o mesmo para todos, vai para o cache); a loja recebe só as dela
    var chaveComparativo = 'comparativo2_' + mes + '_' + mesesDoComparativo_(mes).ant1 + '_' + versaoVendas_() + '_' + versaoDiarizacao_();
    var comp = lerGuardado_(chaveComparativo);
    if (!comp) {
      var todasComp = {};
      lerLojas_().forEach(function (l) { todasComp[l.id] = true; });
      comp = lerComparativo_(mes, todasComp, vendas);
      if (!comp.erro) guardar_(chaveComparativo, comp, 3600);
    }
    if (ctx.perfil === 'GERENTE') {
      var soDela = { vendas: {}, projetado: {}, dias: {}, erro: comp.erro };
      ['vendas', 'projetado', 'dias'].forEach(function (k) { Object.keys(comp[k] || {}).forEach(function (l) { if (permitidas[l]) soDela[k][l] = comp[k][l]; }); });
      comp = soDela;
    }
    r.comparativo = comp;
  }
  return r;
}

// Metas de meses antigos, para o Resumo: GERENTE DIAaDIA tem até out/2025; depois disso, a aba META da dashboard.
// Lido à parte, só quando alguém abre um mês fechado sem meta oficial no portal.
function getHistoricoResumo(token, mes) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!ctx.perfil) return { sucesso: false, mensagem: 'Sem perfil neste portal.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var permitidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });
  var secoes = {};
  lerSecoes_().forEach(function (s) { secoes[chaveNome_(s)] = s; });
  try {
    var metas = metaDoDiaADia_(mes, permitidas, secoes);
    if (!Object.keys(metas).length) metas = metaDaDashboard_(mes, permitidas, secoes);
    return { sucesso: true, metas: metas };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível ler o histórico de metas: ' + erro.message };
  }
}

function somarMeta_(metas, loja, secao, valor) {
  if (!metas[loja]) metas[loja] = {};
  metas[loja][secao] = (metas[loja][secao] || 0) + valor;
}

function metaDoDiaADia_(mes, permitidas, secoes) {
  var metas = {}, aba = planilhaMetas_().getSheetByName(ABA_DIA_A_DIA);
  if (!aba || aba.getLastRow() < 2) return metas;
  var p = mes.split('-'), ano = Number(p[0]), numMes = Number(p[1]);
  var periodos = aba.getRange(2, 6, aba.getLastRow() - 1, 2).getValues(), primeira = -1, ultima = -1;
  for (var i = 0; i < periodos.length; i++) {
    if (Number(periodos[i][0]) === numMes && Number(periodos[i][1]) === ano) {
      if (primeira === -1) primeira = i;
      ultima = i;
    }
  }
  if (primeira === -1) return metas;
  aba.getRange(primeira + 2, 1, ultima - primeira + 1, 7).getValues().forEach(function (l) {
    var loja = idLoja_(l[2]), secao = secoes[chaveNome_(l[3])];
    if (Number(l[5]) === numMes && Number(l[6]) === ano && permitidas[loja] && secao) somarMeta_(metas, loja, secao, numeroVenda_(l[4]));
  });
  return metas;
}

function metaDaDashboard_(mes, permitidas, secoes) {
  var metas = {}, aba = abrirPlanilha_(PLANILHA_VENDAS_ID).getSheetByName(ABA_META_DASHBOARD);
  if (!aba || aba.getLastRow() < 3) return metas;
  var dados = aba.getRange(2, 1, aba.getLastRow() - 1, 9).getValues(), colunas = {};
  dados[0].forEach(function (t, c) { if (secoes[chaveNome_(t)]) colunas[c] = secoes[chaveNome_(t)]; });
  for (var i = 1; i < dados.length; i++) {
    var loja = idLoja_(dados[i][1]);
    if (dataDoDiaADia_(dados[i][0]).substring(0, 7) !== mes || !permitidas[loja]) continue;
    Object.keys(colunas).forEach(function (c) { somarMeta_(metas, loja, colunas[c], numeroVenda_(dados[i][c])); });
  }
  return metas;
}

// Venda real por mês, loja e seção (aba VENDA REAL, resumo das bases de venda).
// Devolve { 'mês|loja': { secoes: { seção: valor }, dias: n } }.
function lerVendasPorMes_(quais, permitidas) {
  var mapa = {};
  var dados = abaVendasMes_().getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) {
    var mes = lerMes_(dados[i][0]), loja = idLoja_(dados[i][1]);
    if (!quais[mes] || !permitidas[loja]) continue;
    var k = mes + '|' + loja;
    if (!mapa[k]) mapa[k] = { secoes: {}, dias: 0 };
    mapa[k].secoes[textoCelula_(dados[i][2])] = Number(dados[i][3]) || 0;
    mapa[k].dias = Math.max(mapa[k].dias, Number(dados[i][4]) || 0);
  }
  return { mapa: mapa, erro: '' };
}

// =====================================================================
// HISTÓRICO DIÁRIO POR LOJA (diarização) e EQUIPE DA LOJA (impressão)
// A aba VENDA DIA HISTORICO guarda uma linha por mês + loja + seção, com os dias em JSON
// ({"05": 1234.5, ...}): pouca linha, leitura rápida.
// =====================================================================
function abaVendasHist_() { return criarAba_(ABA_VENDAS_HIST, ['MÊS', 'LOJA', 'SEÇÃO', 'DIAS', 'ATUALIZADO EM'], ['A', 'B', 'E']); }

// Para a tela de dias: o mesmo mês do ano passado (com os vizinhos, para comparar o mesmo dia da semana)
// e os 3 últimos meses fechados (média de cada dia da semana). Também devolve a equipe da loja.
function getDiasHistoricos(token, mes, loja) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  loja = idLoja_(loja);
  if (!ctx.lojas.some(function (l) { return l.id === loja; })) return { sucesso: false, mensagem: 'Você não tem acesso a esta loja.' };

  var m = mesesDoComparativo_(mes);
  var anoAntes = function (x) { return (Number(x.substring(0, 4)) - 1) + x.substring(4); };
  var mesesMedia = [m.fechado, mesAnterior_(m.fechado), mesAnterior_(mesAnterior_(m.fechado))];
  var quais = {};
  [anoAntes(mes), anoAntes(mesAnterior_(mes)), anoAntes(proximoMes_(mes))].concat(mesesMedia).forEach(function (x) { quais[x] = true; });

  var dias = {};
  try {
    var linhas = abaVendasHist_().getDataRange().getValues();
    for (var i = 1; i < linhas.length; i++) {
      var mesL = lerMes_(linhas[i][0]);
      if (!quais[mesL] || idLoja_(linhas[i][1]) !== loja) continue;
      var secao = textoCelula_(linhas[i][2]), porDia = {};
      try { porDia = JSON.parse(textoCelula_(linhas[i][3]) || '{}'); } catch (e) {}
      if (!dias[secao]) dias[secao] = {};
      Object.keys(porDia).forEach(function (d) { dias[secao][mesL + '-' + d] = Number(porDia[d]) || 0; });
    }
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível ler o histórico: ' + erro.message };
  }
  var equipe = {};
  try { equipe = equipeDaLoja_(loja); } catch (erro) {}
  return { sucesso: true, loja: loja, mes: mes, dias: dias, mesesMedia: mesesMedia, equipe: equipe };
}

// ADM, diarizar todas: o histórico de várias lojas lendo a aba uma vez só (sem a equipe, que só a impressão usa)
function getDiasHistoricosLote(token, mes, lojas) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var permitidas = {}, pedidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });
  (lojas || []).forEach(function (l) { var id = idLoja_(l); if (permitidas[id]) pedidas[id] = true; });
  var m = mesesDoComparativo_(mes);
  var anoAntes = function (x) { return (Number(x.substring(0, 4)) - 1) + x.substring(4); };
  var mesesMedia = [m.fechado, mesAnterior_(m.fechado), mesAnterior_(mesAnterior_(m.fechado))];
  var quais = {};
  [anoAntes(mes), anoAntes(mesAnterior_(mes)), anoAntes(proximoMes_(mes))].concat(mesesMedia).forEach(function (x) { quais[x] = true; });
  var porLoja = {};
  Object.keys(pedidas).forEach(function (id) { porLoja[id] = {}; });
  var linhas = abaVendasHist_().getDataRange().getValues();
  for (var i = 1; i < linhas.length; i++) {
    var mesL = lerMes_(linhas[i][0]), id = idLoja_(linhas[i][1]);
    if (!quais[mesL] || !porLoja[id]) continue;
    var secao = textoCelula_(linhas[i][2]), porDia = {};
    try { porDia = JSON.parse(textoCelula_(linhas[i][3]) || '{}'); } catch (e) {}
    if (!porLoja[id][secao]) porLoja[id][secao] = {};
    Object.keys(porDia).forEach(function (d) { porLoja[id][secao][mesL + '-' + d] = Number(porDia[d]) || 0; });
  }
  return { sucesso: true, mes: mes, mesesMedia: mesesMedia, lojas: porLoja };
}

function proximoMes_(mes) {
  var p = mes.split('-'), ano = Number(p[0]), m = Number(p[1]) + 1;
  if (m === 13) { m = 1; ano++; }
  return ano + '-' + (m < 10 ? '0' : '') + m;
}

// Equipe da loja (aba DADOS da planilha 05): gerente, sub, aux. adm., líder e encarregado de cada seção
function equipeDaLoja_(loja) {
  return comGuardado_('equipe_' + loja, 3600, function () {
    var aba = abrirPlanilha_(PLANILHA_VENDAS_ID).getSheetByName('DADOS');
    if (!aba) return {};
    var dados = aba.getDataRange().getValues(), titulos = dados[0].map(chaveNome_);
    var col = function (teste) { for (var c = 0; c < titulos.length; c++) if (teste(titulos[c])) return c; return -1; };
    var cLojas = col(function (t) { return t === 'LOJAS'; });
    var cGerente = col(function (t) { return t === 'GERENTE'; });
    var cSub = col(function (t) { return t.indexOf('SUB') === 0; });
    var cAux = col(function (t) { return t.indexOf('AUXADM') !== -1; });
    var cLider = col(function (t) { return t.indexOf('LIDER') !== -1; });
    var cAcougue = col(function (t) { return t.indexOf('ACOUGUE') !== -1; });
    var cFlv = col(function (t) { return t.indexOf('FLV') !== -1; });
    var cPadA = col(function (t) { return t.indexOf('PADARIAATEND') !== -1; });
    var cPadP = col(function (t) { return t.indexOf('PADARIAPROD') !== -1; });
    var cSecos = col(function (t) { return t.indexOf('MERCEARIA') !== -1 || t.indexOf('SECOS') !== -1; });
    var valor = function (l, c) { return c === -1 ? '' : textoCelula_(l[c]); };
    for (var i = 1; i < dados.length; i++) {
      var l = dados[i];
      if (idLoja_(l[0]) !== loja && (cLojas === -1 || idLoja_(l[cLojas]) !== loja)) continue;
      return {
        gerente: valor(l, cGerente), sub: valor(l, cSub), auxAdm: valor(l, cAux), lider: valor(l, cLider),
        encarregados: {
          ACOUGUE: valor(l, cAcougue), FLV: valor(l, cFlv),
          PADARIA: [valor(l, cPadA), valor(l, cPadP)].filter(Boolean).join(' / '),
          SECOS: valor(l, cSecos)
        }
      };
    }
    return {};
  });
}

function lerVendaMensal_(mes, permitidas) {
  var quais = {};
  quais[mes] = true;
  var lido = lerVendasPorMes_(quais, permitidas), resposta = {};
  Object.keys(lido.mapa).forEach(function (k) { resposta[k.split('|')[1]] = lido.mapa[k].secoes; });
  if (lido.erro && !Object.keys(resposta).length) throw new Error(lido.erro);
  return resposta;
}

// Vendas por loja para a diretoria decidir a meta: 2 meses anteriores deste ano e, no ano passado, o mês-alvo e o anterior.
// Vem da aba VENDA REAL. O mês em andamento usa VENDAS DIA,
// e ganha uma projeção: média por dia com venda × dias do mês.
// fechado = o mês anterior ao alvo, mas nunca um mês que ainda está em andamento
// ant1 = mês anterior ao da meta; se ele ainda não fechou, a tela usa a projeção dele (venda até hoje ÷ dias × dias do mês).
// fechado = último mês já fechado até o anterior ao da meta (base das médias, que não podem usar mês pela metade).
function mesesDoComparativo_(mes) {
  var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  var ant1 = mesAnterior_(mes), fechado = mesAnterior_(mes), ultimoFechado = mesAnterior_(hoje);
  if (ant1 > hoje) ant1 = hoje;
  if (fechado > ultimoFechado) fechado = ultimoFechado;
  var anoAntes = function (m) { return (Number(m.substring(0, 4)) - 1) + m.substring(4); };
  return { ant1: ant1, ant2: mesAnterior_(ant1), pas0: anoAntes(mes), pas1: anoAntes(mesAnterior_(mes)), pasBase: anoAntes(ant1), fechado: fechado };
}

function lerComparativo_(mes, permitidas, linhasVendas) {
  var c = { vendas: {}, projetado: {}, dias: {}, erro: '' };
  try {
    var deslocar = function (m, n) {
      var p = m.split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
      return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
    };
    var quais = {}, m2 = mesesDoComparativo_(mes);
    [m2.ant1, m2.ant2, m2.pas0, m2.pas1, m2.pasBase].forEach(function (m) { quais[m] = true; });
    var atual = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
    var dias = {}, lido = lerVendasPorMes_(quais, permitidas);
    Object.keys(lido.mapa).forEach(function (k) {
      var p = k.split('|'), item = lido.mapa[k];
      if (!c.vendas[p[1]]) c.vendas[p[1]] = {};
      c.vendas[p[1]][p[0]] = Object.keys(item.secoes).reduce(function (t, s) { return t + item.secoes[s]; }, 0);
      dias[p[1] + '|' + p[0]] = item.dias;
      if (!c.dias[p[1]]) c.dias[p[1]] = {};
      c.dias[p[1]][p[0]] = item.dias; // a tela avisa quando um mês fechado veio incompleto
    });
    if (lido.erro && !Object.keys(lido.mapa).length) c.erro = lido.erro;

    // mês em andamento: VENDAS DIA, que é atualizada de hora em hora
    if (quais[atual]) {
      var somaAtual = {}, datas = {};
      for (var v = 1; v < linhasVendas.length; v++) {
        var lojaV = idLoja_(linhasVendas[v][1]);
        if (lerMes_(linhasVendas[v][0]) !== atual || !permitidas[lojaV]) continue;
        somaAtual[lojaV] = (somaAtual[lojaV] || 0) + (Number(linhasVendas[v][4]) || 0);
        if (!datas[lojaV]) datas[lojaV] = {};
        datas[lojaV][lerData_(linhasVendas[v][3])] = true;
      }
      Object.keys(somaAtual).forEach(function (l) {
        if (!c.vendas[l]) c.vendas[l] = {};
        c.vendas[l][atual] = somaAtual[l];
        dias[l + '|' + atual] = Object.keys(datas[l]).length;
        if (!c.dias[l]) c.dias[l] = {};
        c.dias[l][atual] = dias[l + '|' + atual]; // a tela mostra com quantos dias a projeção foi feita
      });
      // PROJEÇÃO (igual à dashboard): meta do mês × (venda até o último dia com venda ÷ meta diarizada até esse dia).
      // Assim os dias que faltam pesam o que a diarização diz (sábado forte, segunda fraca...), e não a média.
      // Loja sem diarização ENVIADA neste mês: média por dia com venda × dias do mês (como antes).
      var metaDia = {}, situacao = {};
      try {
        situacao = lerSituacao_(atual);
        var rasc = abaRascunho_().getDataRange().getValues();
        for (var q = 1; q < rasc.length; q++) {
          if (lerMes_(rasc[q][0]) !== atual) continue;
          var lojaR = idLoja_(rasc[q][1]), valorR = Number(rasc[q][4]) || 0;
          if (!permitidas[lojaR] || situacao[lojaR] !== ST_ENVIADA || !valorR) continue;
          var diaR = lerData_(rasc[q][3]);
          if (!metaDia[lojaR]) metaDia[lojaR] = {};
          metaDia[lojaR][diaR] = (metaDia[lojaR][diaR] || 0) + valorR;
        }
      } catch (erro) { metaDia = {}; }
      c.projecaoPelaMeta = {};
      Object.keys(c.vendas).forEach(function (l) {
        var vendido = c.vendas[l][atual], qtd = dias[l + '|' + atual];
        if (!vendido || !qtd) return;
        if (!c.projetado[l]) c.projetado[l] = {};
        var ultimo = Object.keys(datas[l] || {}).sort().pop() || '';
        var metas = metaDia[l] || {}, metaTotal = 0, metaAte = 0;
        Object.keys(metas).forEach(function (d) { metaTotal += metas[d]; if (d <= ultimo) metaAte += metas[d]; });
        if (metaTotal > 0 && metaAte > 0) {
          c.projetado[l][atual] = Math.round(metaTotal * vendido / metaAte);
          c.projecaoPelaMeta[l] = ultimo;
        } else {
          c.projetado[l][atual] = Math.round(vendido / qtd * diasDoMes_(atual));
        }
      });
    }
  } catch (erro) {
    c.erro = erro.message;
  }
  return c;
}

// grava (ou apaga, com valor null) as linhas de uma aba, procurando pela chave
function gravarPorChave_(aba, colunas, ehLinha, novas) {
  var dados = aba.getDataRange().getValues();
  var titulos = dados.shift();
  var resto = [];
  dados.forEach(function (l) { if (!ehLinha(l)) resto.push(l); });
  var finais = resto.concat(novas);
  var ultima = aba.getLastRow();
  if (finais.length) {
    garantirLinhas_(aba, finais.length + 1);
    aba.getRange(2, 1, finais.length, colunas).setValues(finais);
  }
  if (ultima > finais.length + 1) aba.getRange(finais.length + 2, 1, ultima - finais.length - 1, colunas).clearContent();
  return titulos;
}

function garantirLinhas_(aba, total) {
  var maximo = aba.getMaxRows();
  if (total > maximo) aba.insertRowsAfter(maximo, total - maximo);
}

// =====================================================================
// ETAPA 1 — cada diretor registra a sua meta por loja
//   lista = [{ loja, meta }]; meta null apaga o voto. Loja já oficializada não aceita voto.
// =====================================================================
// =====================================================================
// FERIADOS
// =====================================================================
// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
function pascoa_(ano) {
  var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  var f = Math.floor((b + 8) / 25), gg = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - gg + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

function feriadosNacionais_(ano) {
  var p = pascoa_(ano);
  var antes = function (dias) { return new Date(p.getFullYear(), p.getMonth(), p.getDate() + dias); };
  var lista = [
    [new Date(ano, 0, 1), 'Confraternização Universal'],
    [antes(-48), 'Carnaval (segunda)'],
    [antes(-47), 'Carnaval (terça)'],
    [antes(-2), 'Sexta-feira Santa'],
    [new Date(ano, 3, 21), 'Tiradentes'],
    [new Date(ano, 4, 1), 'Dia do Trabalho'],
    [antes(60), 'Corpus Christi'],
    [new Date(ano, 8, 7), 'Independência'],
    [new Date(ano, 9, 12), 'Nossa Senhora Aparecida'],
    [new Date(ano, 10, 2), 'Finados'],
    [new Date(ano, 10, 15), 'Proclamação da República'],
    [new Date(ano, 10, 20), 'Consciência Negra'],
    [new Date(ano, 11, 25), 'Natal']
  ];
  return lista.map(function (f) { return { data: dataISO_(f[0]), nome: f[1], lojas: [] }; });
}

// feriados de um mês ('yyyy-MM'): nacionais + aba FERIADOS
function feriadosDoMes_(mes, cadastrados) {
  var ano = mes.substring(0, 4);
  var lista = feriadosNacionais_(Number(ano)).filter(function (f) { return f.data.substring(0, 7) === mes; });
  cadastrados.forEach(function (f) {
    var data = f.data.length === 5 ? ano + '-' + f.data : f.data; // "08-15" vale todo ano
    if (data.substring(0, 7) === mes) lista.push({ data: data, nome: f.nome, lojas: f.lojas });
  });
  return lista.sort(function (a, b) { return a.data < b.data ? -1 : 1; });
}

function feriadosCadastrados_() {
  return comGuardado_('feriados_cadastrados', 600, function () {
    var dados = abaFeriados_().getDataRange().getValues(), lista = [];
    for (var i = 1; i < dados.length; i++) {
      var bruto = dados[i][0], data = '';
      if (bruto instanceof Date) data = dataISO_(bruto);
      else {
        var m = textoCelula_(bruto).match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
        if (m) data = (m[3] ? m[3] + '-' : '') + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
      }
      if (!data) continue;
      var lojas = textoCelula_(dados[i][2]).split(/[;,\s]+/).map(idLoja_).filter(Boolean);
      lista.push({ data: data, nome: textoCelula_(dados[i][1]) || 'Feriado', lojas: lojas });
    }
    return lista;
  });
}

function feriadosDoMesEAnoAnterior_(mes) {
  var cadastrados = feriadosCadastrados_();
  var anterior = (Number(mes.substring(0, 4)) - 1) + mes.substring(4), r = {};
  r[mes] = feriadosDoMes_(mes, cadastrados);
  r[anterior] = feriadosDoMes_(anterior, cadastrados);
  return r;
}

// =====================================================================
// DATAS ESPECIAIS: pagamento, adiantamento, vale, datas festivas e eventos por loja.
// A data pode ser fixa (05/12 todo ano; 05/12/2026 só naquele ano) ou regra mensal:
// DIA 20 (todo dia 20), 5º DU (quinto dia útil) ou ÚLTIMO DU. Dia útil = segunda a sábado sem feriado.
// AJUSTE % muda o peso do dia no "Dividir o que falta" (15 = vende 15% a mais; -10 = 10% a menos);
// DIAS = quantos dias seguidos o efeito dura, a partir da data.
// =====================================================================
function normalizarRegraData_(texto) {
  var t = textoCelula_(texto).toUpperCase().replace(/[ºª°]/g, '').replace(/Ú/g, 'U').replace(/\s+/g, ' ').trim(), m;
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/)) && Number(m[1]) >= 1 && Number(m[1]) <= 31 && Number(m[2]) >= 1 && Number(m[2]) <= 12)
    return ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) + (m[3] ? '/' + m[3] : '');
  if ((m = t.match(/^DIA ?(\d{1,2})$/)) && Number(m[1]) >= 1 && Number(m[1]) <= 31) return 'DIA ' + Number(m[1]);
  if ((m = t.match(/^(\d{1,2}) ?O? ?(DU|DIA UTIL)$/)) && Number(m[1]) >= 1 && Number(m[1]) <= 25) return Number(m[1]) + 'º DU';
  if (/^ULTIMO ?(DU|DIA UTIL)$/.test(t)) return 'ÚLTIMO DU';
  return '';
}

function datasCadastradas_() {
  return comGuardado_('datas_especiais', 600, function () {
    var lista = [];
    linhasDaAba_(abaDatas_(), 6).forEach(function (l) {
      var regra = normalizarRegraData_(l[0]);
      if (!regra) return;
      var ajuste = Number(String(l[4]).replace('%', '').replace(',', '.').trim());
      var tipo = textoCelula_(l[2]).toUpperCase();
      lista.push({
        regra: regra, nome: l[1] || tipo || 'Data especial', tipo: TIPOS_DATA.indexOf(tipo) === -1 ? 'EVENTO' : tipo,
        lojas: String(l[3] || '').split(/[;,\s]+/).map(idLoja_).filter(Boolean),
        ajuste: tipo === DATA_FECHADA ? -100 : (isNaN(ajuste) ? 0 : ajuste), dias: Math.max(1, Math.min(15, Math.round(Number(l[5]) || 1)))
      });
    });
    return lista;
  });
}

// datas especiais de um mês ('yyyy-MM'), já com o dia certo
function datasEspeciaisDoMes_(mes, cadastradas, feriadosCad) {
  var ano = Number(mes.substring(0, 4)), m = Number(mes.substring(5, 7)), total = new Date(ano, m, 0).getDate();
  var feriado = {}, uteis = [], lista = [];
  feriadosDoMes_(mes, feriadosCad).forEach(function (f) { if (!f.lojas.length) feriado[f.data] = true; });
  for (var d = 1; d <= total; d++) {
    var dt = new Date(ano, m - 1, d), iso = dataISO_(dt);
    if (dt.getDay() !== 0 && !feriado[iso]) uteis.push(iso);
  }
  cadastradas.forEach(function (c) {
    var r = c.regra, data = '', x;
    if ((x = r.match(/^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/))) {
      if (Number(x[2]) === m && (!x[3] || Number(x[3]) === ano) && Number(x[1]) <= total) data = mes + '-' + x[1];
    } else if ((x = r.match(/^DIA (\d+)$/))) data = mes + '-' + ('0' + Math.min(Number(x[1]), total)).slice(-2);
    else if ((x = r.match(/^(\d+)º DU$/))) data = uteis[Number(x[1]) - 1] || '';
    else if (r === 'ÚLTIMO DU') data = uteis[uteis.length - 1] || '';
    if (data) lista.push({ data: data, nome: c.nome, tipo: c.tipo, lojas: c.lojas, ajuste: c.ajuste, dias: c.dias });
  });
  return lista.sort(function (a, b) { return a.data < b.data ? -1 : 1; });
}

// dias do mês em que a loja não abre: { 'yyyy-MM-dd': 'nome' } (inclui um fechamento que começou no mês anterior)
function diasFechados_(mes, loja) {
  var r = {}, cad = datasCadastradas_().filter(function (c) { return c.tipo === DATA_FECHADA; });
  if (!cad.length) return r;
  var feriadosCad = feriadosCadastrados_();
  [mesAnterior_(mes), mes].forEach(function (m) {
    datasEspeciaisDoMes_(m, cad, feriadosCad).forEach(function (e) {
      if (e.lojas.length && e.lojas.indexOf(loja) === -1) return;
      var p = e.data.split('-').map(Number);
      for (var k = 0; k < (e.dias || 1); k++) {
        var iso = dataISO_(new Date(p[0], p[1] - 1, p[2] + k));
        if (iso.substring(0, 7) === mes) r[iso] = e.nome;
      }
    });
  });
  return r;
}

// o mês da meta e os meses que a diarização usa como histórico (ano passado e os 3 da média),
// para tirar o efeito das datas do histórico e aplicar o do mês novo
function datasEspeciaisPara_(mes) {
  var cadastradas = datasCadastradas_(), r = {};
  if (!cadastradas.length) return r;
  var feriadosCad = feriadosCadastrados_(), cmp = mesesDoComparativo_(mes);
  var anoAntes = function (x) { return (Number(x.substring(0, 4)) - 1) + x.substring(4); };
  [mes, mesAnterior_(mes), anoAntes(mes), anoAntes(mesAnterior_(mes)), anoAntes(proximoMes_(mes)), cmp.fechado, mesAnterior_(cmp.fechado), mesAnterior_(mesAnterior_(cmp.fechado))]
    .forEach(function (x) { if (!r[x]) r[x] = datasEspeciaisDoMes_(x, cadastradas, feriadosCad); });
  return r;
}

// =====================================================================
// QUANTAS VEZES CADA LOJA BATEU A META NO ANO (meses fechados)
// Meta: a oficial do portal; sem ela, a da aba META da dashboard. Venda: aba VENDA REAL.
// =====================================================================
function getBatidasAno(token, ano) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!ctx.perfil) return { sucesso: false, mensagem: 'Sem perfil neste portal.' };
  ano = String(ano);
  if (!/^\d{4}$/.test(ano)) return { sucesso: false, mensagem: 'Ano inválido.' };
  var permitidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });

  var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  var ultimo = ano + '-12' < hoje ? ano + '-12' : mesAnterior_(hoje);
  if (ultimo.substring(0, 4) !== ano) return { sucesso: true, ano: ano, ate: '', lojas: {} };

  try {
    var metas = {};
    // meta da dashboard (só para os meses sem oficial no portal)
    var daDashboard = comGuardado_('metas_dashboard_' + ano + '_' + versaoVendas_(), 3600, function () {
      var mapa = {}, aba = abrirPlanilha_(PLANILHA_VENDAS_ID).getSheetByName(ABA_META_DASHBOARD);
      if (!aba || aba.getLastRow() < 3) return mapa;
      var linhas = aba.getRange(2, 1, aba.getLastRow() - 1, 9).getValues(), colunas = [];
      var secoes = {};
      lerSecoes_().forEach(function (s) { secoes[chaveNome_(s)] = true; });
      linhas[0].forEach(function (t, c) { if (secoes[chaveNome_(t)]) colunas.push(c); });
      for (var i = 1; i < linhas.length; i++) {
        var mes = dataDoDiaADia_(linhas[i][0]).substring(0, 7);
        if (mes.substring(0, 4) !== ano) continue;
        var k = mes + '|' + idLoja_(linhas[i][1]);
        colunas.forEach(function (c) { mapa[k] = (mapa[k] || 0) + numeroVenda_(linhas[i][c]); });
      }
      return mapa;
    });
    Object.keys(daDashboard).forEach(function (k) { metas[k] = daDashboard[k]; });
    var votos = abaVotos_().getDataRange().getValues();
    for (var v = 1; v < votos.length; v++) {
      var mesV = lerMes_(votos[v][0]);
      if (mesV.substring(0, 4) === ano && chaveNome_(votos[v][2]) === 'OFICIAL') metas[mesV + '|' + idLoja_(votos[v][1])] = Number(votos[v][4]) || 0;
    }
    var vendas = {}, linhasVenda = abaVendasMes_().getDataRange().getValues();
    for (var j = 1; j < linhasVenda.length; j++) {
      var mesR = lerMes_(linhasVenda[j][0]);
      if (mesR.substring(0, 4) !== ano) continue;
      var kv = mesR + '|' + idLoja_(linhasVenda[j][1]);
      vendas[kv] = (vendas[kv] || 0) + (Number(linhasVenda[j][3]) || 0);
    }

    var resultado = {};
    Object.keys(metas).forEach(function (k) {
      var p = k.split('|'), mes = p[0], loja = p[1];
      if (mes > ultimo || !permitidas[loja] || !metas[k] || !vendas[k]) return;
      if (!resultado[loja]) resultado[loja] = { bateu: 0, meses: 0, quais: [] };
      resultado[loja].meses++;
      if (centavos_(vendas[k]) >= centavos_(metas[k])) { resultado[loja].bateu++; resultado[loja].quais.push(mes); }
    });
    return { sucesso: true, ano: ano, ate: ultimo, lojas: resultado };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível contar as metas batidas: ' + erro.message };
  }
}

// Pessoas que podem ter meta lançada (pelo ADM): todos os cadastrados na aba USUARIOS METAS, de qualquer perfil
function pessoasDoPortal_() {
  var dados = linhasUsuarios_(), lista = [], vistos = {};
  for (var i = 1; i < dados.length; i++) {
    var nome = textoCelula_(dados[i][0]), perfil = perfilPadrao_(dados[i][1]);
    if (!nome || !perfil || vistos[normalizarUsuario_(nome)]) continue;
    vistos[normalizarUsuario_(nome)] = true;
    if (ehLoginMetaGerente_(nome)) perfil = 'COMERCIAL';
    lista.push({ nome: nome, perfil: perfil, lojas: perfil === 'GERENTE' ? textoCelula_(dados[i][2]) : '', grupo: textoCelula_(dados[i][3]).toUpperCase() });
  }
  return lista;
}

// =====================================================================
// META LANÇADA PELA LOJA, EDITADA PELO ADM
// "Meta da loja" = o que a loja lançou: pelo link da meta da loja ("Nome (link loja)"), pelo login cadastrado
// como GERENTE em USUARIOS METAS, ou pelo login de loja sem cadastro ("Meu Prata 05").
// O ADM muda o valor: todas as metas de loja daquela loja/mês passam a ter o valor novo (quem lançou continua
// registrado, e a loja vê o valor novo no link). Sem nenhuma, grava uma com o nome do ADM. Vazio = apaga.
// Continua só como referência na Meta oficial (fora da média).
// =====================================================================
var META_DA_LOJA = '#LOJA';

function ehVotoDaLoja_(quem, perfis) {
  if (ehAutorLinkLoja_(quem)) return true;
  var p = perfis[normalizarUsuario_(quem)];
  return p === 'GERENTE' || (!p && !!lojaDoLogin_(quem));
}

function salvarMetaDaLojaPeloAdm_(token, ctx, mes, lista) {
  var perfis = {};
  pessoasDoPortal_().forEach(function (p) { perfis[normalizarUsuario_(p.nome)] = p.perfil; });
  return comTrava_(function () {
    var aba = abaVotos_(), dados = aba.getDataRange().getValues(), oficiais = {}, autores = {};
    for (var i = 1; i < dados.length; i++) {
      if (lerMes_(dados[i][0]) !== mes) continue;
      var lj = idLoja_(dados[i][1]), tipo = chaveNome_(dados[i][2]);
      if (tipo === 'OFICIAL') oficiais[lj] = true;
      else if (tipo === 'VOTO' && ehVotoDaLoja_(dados[i][3], perfis)) (autores[lj] = autores[lj] || []).push(textoCelula_(dados[i][3]));
    }
    var validas = {};
    ctx.lojas.forEach(function (l) { validas[l.id] = true; });
    var mudar = {}, novas = [], avisos = [], alterados = 0;
    (lista || []).forEach(function (item) {
      var loja = idLoja_(item.loja);
      if (!validas[loja]) return;
      // o ADM corrige a meta da loja mesmo depois da oficial (é só referência; a oficial não muda)
      var v = item.meta === null ? null : valorLimpo_(item.meta);
      if (item.meta !== null && (v === null || v <= 0)) { avisos.push('Loja ' + loja + ': valor inválido.'); return; }
      mudar[loja] = true;
      alterados++;
      if (v === null) return; // vazio: apaga a meta da loja
      var quem = autores[loja] && autores[loja].length ? autores[loja] : [ctx.usuario + SUFIXO_META_LOJA];
      quem.forEach(function (a) { novas.push([mes, loja, 'VOTO', textoSeguro_(a), v, agoraTexto_()]); });
    });
    gravarPorChave_(aba, 6, function (l) {
      return lerMes_(l[0]) === mes && chaveNome_(l[2]) === 'VOTO' && mudar[idLoja_(l[1])] && ehVotoDaLoja_(l[3], perfis);
    }, novas);
    registrarAlteracao_(ctx.usuario, 'META DA LOJA EDITADA PELO ADM', mes, '', '', alterados + ' loja(s)');
    SpreadsheetApp.flush();
    var r = getDadosMetas(token, mes);
    r.alterados = alterados;
    r.avisos = avisos;
    return r;
  });
}

// emNomeDe: o ADM pode lançar pela pessoa (vazio = ele mesmo). O histórico registra quem lançou e por quem.
function salvarVotos(token, mes, lista, emNomeDe) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (['ADM', 'DIRETORIA', 'COMPRADOR', 'GERENTE', PERFIL_EXTERNO].indexOf(ctx.perfil) === -1) return { sucesso: false, mensagem: 'Só o ADM, a diretoria, o comprador, o externo e a loja registram meta.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var autor = ctx.usuario;
  // ADM editando a meta que a PRÓPRIA LOJA lançou (pelo link ou pelo login da loja)
  if (emNomeDe === META_DA_LOJA) {
    if (ctx.perfil !== 'ADM' || ctx.link) return { sucesso: false, mensagem: 'Só o ADM edita a meta lançada pela loja.' };
    return salvarMetaDaLojaPeloAdm_(token, ctx, mes, lista);
  }
  if (emNomeDe) {
    if (ctx.perfil !== 'ADM' || ctx.link) return { sucesso: false, mensagem: 'Só o ADM lança meta em nome de outra pessoa.' };
    var pessoa = pessoasDoPortal_().filter(function (p) { return normalizarUsuario_(p.nome) === normalizarUsuario_(emNomeDe); })[0];
    if (!pessoa) return { sucesso: false, mensagem: 'Essa pessoa não está cadastrada na aba USUARIOS METAS.' };
    if (pessoa.perfil === 'GERENTE') return { sucesso: false, mensagem: 'Loja não lança meta do mês: ela diariza em Diarizar metas.' };
    if (pessoa.perfil === 'CONSULTA') return { sucesso: false, mensagem: 'Essa pessoa só tem acesso de consulta.' };
    autor = pessoa.nome;
  }

  return comTrava_(function () {
    var aba = abaVotos_();
    var dados = aba.getDataRange().getValues();
    var oficiais = {};
    for (var i = 1; i < dados.length; i++) {
      if (lerMes_(dados[i][0]) === mes && chaveNome_(dados[i][2]) === 'OFICIAL') oficiais[idLoja_(dados[i][1])] = true;
    }
    var validas = {};
    ctx.lojas.forEach(function (l) { validas[l.id] = true; });

    var mudar = {}, novas = [], avisos = [], alterados = 0;
    (lista || []).forEach(function (item) {
      var loja = idLoja_(item.loja);
      if (!validas[loja]) return;
      if (oficiais[loja]) { avisos.push('Loja ' + loja + ' já tem meta oficial.'); return; }
      mudar[loja] = true;
      alterados++;
      if (item.meta === null) return;
      var v = valorLimpo_(item.meta);
      if (v === null || v <= 0) { delete mudar[loja]; alterados--; avisos.push('Loja ' + loja + ': valor inválido.'); return; }
      novas.push([mes, loja, 'VOTO', textoSeguro_(autor), v, agoraTexto_()]);
    });
    var meu = normalizarUsuario_(autor);
    gravarPorChave_(aba, 6, function (l) {
      return lerMes_(l[0]) === mes && chaveNome_(l[2]) === 'VOTO' && normalizarUsuario_(l[3]) === meu && mudar[idLoja_(l[1])];
    }, novas);
    registrarAlteracao_(ctx.usuario, autor !== ctx.usuario ? 'META LANÇADA PELO ADM' : ctx.perfil === 'GERENTE' ? 'META DA LOJA' : ctx.perfil === 'COMPRADOR' ? 'META DO COMPRADOR' : ctx.perfil === PERFIL_EXTERNO ? 'META DO EXTERNO' : 'META DO DIRETOR', mes, '', '',
      (autor === ctx.usuario ? '' : 'em nome de ' + autor + ' · ') + alterados + ' loja(s)');
    SpreadsheetApp.flush();
    var r = getDadosMetas(token, mes);
    r.alterados = alterados;
    r.avisos = avisos;
    return r;
  });
}

// =====================================================================
// ETAPA 2 — meta oficial da loja (a meta geral é a soma)
//   Mudar a oficial de uma loja que já enviou os dias devolve a diarização ao gerente.
// =====================================================================
function salvarOficial(token, mes, lista) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'ADM') return { sucesso: false, mensagem: 'Só o ADM lança a meta oficial.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };

  return comTrava_(function () {
    var aba = abaVotos_();
    var validas = {};
    ctx.lojas.forEach(function (l) { validas[l.id] = true; });
    var atuais = {}, dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      if (lerMes_(dados[i][0]) === mes && chaveNome_(dados[i][2]) === 'OFICIAL') atuais[idLoja_(dados[i][1])] = Number(dados[i][4]) || 0;
    }

    var mudar = {}, novas = [], avisos = [], alterados = 0, situacao = lerSituacao_(mes);
    (lista || []).forEach(function (item) {
      var loja = idLoja_(item.loja);
      if (!validas[loja]) return;
      if (item.meta === null) {
        if (situacao[loja] && situacao[loja] !== ST_AGUARDANDO) { avisos.push('Loja ' + loja + ': já tem diarização, a meta não foi apagada.'); return; }
        mudar[loja] = true; alterados++;
        registrarAlteracao_(ctx.usuario, 'OFICIAL REMOVIDA', mes, loja, '', String(atuais[loja]));
        return;
      }
      var v = valorLimpo_(item.meta);
      if (v === null || v <= 0) { avisos.push('Loja ' + loja + ': valor inválido.'); return; }
      if (atuais[loja] === v) return;
      mudar[loja] = true; alterados++;
      novas.push([mes, loja, 'OFICIAL', textoSeguro_(ctx.usuario), v, agoraTexto_()]);
      registrarAlteracao_(ctx.usuario, 'META OFICIAL', mes, loja, '', (atuais[loja] === undefined ? '' : atuais[loja] + ' → ') + v);
      if (situacao[loja] === ST_ENVIADA) gravarSituacao_(mes, loja, ST_REFAZER, '', '');
    });
    gravarPorChave_(aba, 6, function (l) {
      return lerMes_(l[0]) === mes && chaveNome_(l[2]) === 'OFICIAL' && mudar[idLoja_(l[1])];
    }, novas);
    SpreadsheetApp.flush();
    var r = getDadosMetas(token, mes);
    r.alterados = alterados;
    r.avisos = avisos;
    return r;
  });
}

function lerSituacao_(mes) {
  var st = linhasStatus_(), mapa = {};
  for (var i = 1; i < st.length; i++) if (lerMes_(st[i][0]) === mes) mapa[idLoja_(st[i][1])] = chaveNome_(st[i][2]);
  return mapa;
}

// muda quando alguma loja envia ou reabre a diarização: a projeção (que usa a meta diarizada) é refeita
function versaoDiarizacao_() {
  return CacheService.getScriptCache().get('diarizacao_versao') || '0';
}

function gravarSituacao_(mes, loja, status, por, em) {
  var aba = abaStatus_(), st = linhasStatus_();
  MEMO_STATUS_ = null; // a aba vai mudar: a próxima leitura busca de novo
  // entrou ou saiu de ENVIADA: a projeção passa a usar (ou deixa de usar) a meta diarizada desta loja
  var marcarMudanca = function (anterior) {
    if ((status === ST_ENVIADA) === (anterior === ST_ENVIADA)) return;
    try { CacheService.getScriptCache().put('diarizacao_versao', String(Date.now()), 21600); } catch (erro) {}
  };
  for (var i = 1; i < st.length; i++) {
    if (lerMes_(st[i][0]) === mes && idLoja_(st[i][1]) === loja) {
      marcarMudanca(chaveNome_(st[i][2]));
      aba.getRange(i + 1, 3, 1, 3).setValues([[status, por, em]]);
      return;
    }
  }
  marcarMudanca('');
  aba.appendRow([mes, loja, status, por, em]);
}

// =====================================================================
// ETAPA 3 — o gerente comercial sugere a meta de cada seção
//   lista = [{ loja, secao, valor }]
// =====================================================================
function salvarSugestao(token, mes, lista) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'COMERCIAL' && ctx.perfil !== 'ADM') return { sucesso: false, mensagem: 'Só o gerente comercial ou o ADM sugere a meta por seção.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };

  var secoes = lerSecoes_(), validas = {};
  ctx.lojas.forEach(function (l) { validas[l.id] = true; });
  return comTrava_(function () {
    var mudar = {}, novas = [], avisos = [];
    (lista || []).forEach(function (item) {
      var loja = idLoja_(item.loja);
      if (!validas[loja] || secoes.indexOf(item.secao) === -1) return;
      var chave = loja + '|' + item.secao;
      if (item.valor === null) { mudar[chave] = true; return; }
      var v = valorLimpo_(item.valor);
      if (v === null) { avisos.push('Loja ' + loja + ' · ' + item.secao + ': valor inválido.'); return; }
      mudar[chave] = true;
      novas.push([mes, loja, item.secao, v, textoSeguro_(ctx.usuario), agoraTexto_()]);
    });
    gravarPorChave_(abaSugestoes_(), 6, function (l) {
      return lerMes_(l[0]) === mes && mudar[idLoja_(l[1]) + '|' + textoCelula_(l[2])];
    }, novas);
    registrarAlteracao_(ctx.usuario, 'SUGESTÃO POR SEÇÃO', mes, '', '', Object.keys(mudar).length + ' valor(es)');
    // salvou: o rascunho desta pessoa neste mês não é mais necessário
    try { gravarRascunhoSugestao_(ctx.usuario, mes, []); } catch (erro) { Logger.log('Rascunho da sugestão não apagado: ' + erro.message); }
    SpreadsheetApp.flush();
    var r = getDadosMetas(token, mes);
    r.alterados = Object.keys(mudar).length;
    r.avisos = avisos;
    return r;
  });
}

// Rascunho automático da sugestão por seção. Fica numa aba própria, separado da sugestão que as lojas veem:
// só vira sugestão no "Salvar sugestão". Cada pessoa tem o seu (lista vazia = apaga o rascunho dela no mês).
//   campos = [{ loja, secao, digitado, original }]
function autoSalvarRascunhoSugestao(token, mes, campos) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'COMERCIAL' && ctx.perfil !== 'ADM') return { sucesso: false, mensagem: 'Só o gerente comercial ou o ADM sugere a meta por seção.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var secoes = lerSecoes_(), validas = {}, lista = [];
  ctx.lojas.forEach(function (l) { validas[l.id] = true; });
  (campos || []).slice(0, 2000).forEach(function (c) {
    var loja = idLoja_(c && c.loja);
    if (!validas[loja] || secoes.indexOf(c.secao) === -1) return;
    lista.push({ loja: loja, secao: c.secao, digitado: String(c.digitado === null || c.digitado === undefined ? '' : c.digitado).slice(0, 40), original: String(c.original === null || c.original === undefined ? '' : c.original).slice(0, 40) });
  });
  var feito = comTrava_(function () { gravarRascunhoSugestao_(ctx.usuario, mes, lista); return { sucesso: true }; });
  if (!feito.sucesso) return feito;
  var r = { sucesso: true, mes: mes, quantos: lista.length };
  try { r.token = ctx.link ? gerarPasseLink_(ctx.idLink, ctx.nomeLink) : gerarTokenSSO_(ctx.usuario); } catch (erro) {}
  return r;
}

// troca as linhas de rascunho desta pessoa neste mês pelas novas (chamar com a trava na mão)
function gravarRascunhoSugestao_(usuario, mes, lista) {
  var aba = abaRascunhoSugestao_(), quem = normalizarUsuario_(usuario), agora = agoraTexto_();
  if (!lista.length && aba.getLastRow() < 2) return;
  var novas = lista.map(function (c) { return [mes, c.loja, c.secao, textoSeguro_(c.digitado), c.original, textoSeguro_(usuario), agora]; });
  gravarPorChave_(aba, 7, function (l) { return lerMes_(l[0]) === mes && normalizarUsuario_(textoCelula_(l[5])) === quem; }, novas);
}

// rascunho desta pessoa no mês: { em: milissegundos, campos: { 'loja|SEÇÃO': { v: digitado, o: valor salvo antes } } }
function lerRascunhoSugestao_(usuario, mes) {
  var aba = planilhaMetas_().getSheetByName(ABA_RASCUNHO_SUGESTAO);
  if (!aba || aba.getLastRow() < 2) return null;
  var dados = aba.getDataRange().getValues(), quem = normalizarUsuario_(usuario), r = { em: 0, campos: {} }, n = 0;
  for (var i = 1; i < dados.length; i++) {
    var l = dados[i];
    if (lerMes_(l[0]) !== mes || normalizarUsuario_(textoCelula_(l[5])) !== quem) continue;
    r.campos[idLoja_(l[1]) + '|' + textoCelula_(l[2])] = { v: textoCelula_(l[3]), o: textoCelula_(l[4]) };
    n++;
    var em = 0;
    try { em = Utilities.parseDate(textoCelula_(l[6]), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss').getTime(); } catch (erro) {}
    if (em > r.em) r.em = em;
  }
  return n ? r : null;
}

// =====================================================================
// ETAPA 4 — o gerente da loja divide cada seção pelos dias
//   secoesDias = { 'AÇOUGUE': { '2026-11-01': 1000, ... }, ... }
//   Rascunho fica na aba própria; ao ENVIAR, os dias vão para GERENTE DIAaDIA (é o que vale no dia a dia).
//   Para enviar, a soma de todas as seções precisa bater com a meta oficial da loja.
// =====================================================================
function salvarDiarizacao(token, mes, loja, secoesDias, enviar) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'GERENTE' && ctx.perfil !== 'ADM') return { sucesso: false, mensagem: 'Só o gerente da loja ou o ADM diariza a meta.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var feito = comTrava_(function () { return diarizarLoja_(ctx, mes, loja, secoesDias, enviar); });
  if (!feito.sucesso) return feito;
  var r = getDadosMetas(token, mes);
  if (feito.aviso) r.avisos = [feito.aviso];
  return r;
}

// Rascunho automático: a tela chama sozinha alguns segundos depois que a loja para de digitar.
// Grava só o rascunho (nunca envia), não entra no histórico a cada vez e responde leve, sem reler tudo.
function autoSalvarDiarizacao(token, mes, loja, secoesDias) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'GERENTE' && ctx.perfil !== 'ADM') return { sucesso: false, mensagem: 'Só o gerente da loja ou o ADM diariza a meta.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var feito = comTrava_(function () { return diarizarLoja_(ctx, mes, loja, secoesDias, false, true); });
  if (!feito.sucesso) return feito;
  var r = { sucesso: true, mes: mes, loja: idLoja_(loja), status: lerSituacao_(mes)[idLoja_(loja)] || '' };
  try { r.token = ctx.link ? gerarPasseLink_(ctx.idLink, ctx.nomeLink) : gerarTokenSSO_(ctx.usuario); } catch (erro) {}
  return r;
}

// ADM: grava a diarização de várias lojas de uma vez (uma trava só e uma leitura de dados no fim).
// lista = [{ loja, secoesDias }]; cada loja é conferida como no salvamento normal, e a que tiver problema
// fica de fora sem impedir as outras.
function salvarDiarizacaoLote(token, mes, lista, enviar) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'ADM' || ctx.link) return { sucesso: false, mensagem: 'Só o ADM diariza todas as lojas de uma vez.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  var lote = comTrava_(function () {
    var ok = [], erros = [], avisos = [];
    (lista || []).forEach(function (item) {
      var id = idLoja_(item && item.loja), r;
      try { r = diarizarLoja_(ctx, mes, id, item.secoesDias, enviar); } catch (erro) { r = { sucesso: false, mensagem: erro.message }; }
      if (r.sucesso) { ok.push(id); if (r.aviso) avisos.push(r.aviso); }
      else erros.push('Loja ' + id + ': ' + r.mensagem);
    });
    return { sucesso: true, ok: ok, erros: erros, avisos: avisos };
  });
  if (!lote.sucesso) return lote;
  var r = getDadosMetas(token, mes);
  r.lote = lote;
  return r;
}

// grava a diarização de uma loja; quem chama segura a trava
function diarizarLoja_(ctx, mes, loja, secoesDias, enviar, automatico) {
  loja = idLoja_(loja);
  var dadosLoja = ctx.lojas.filter(function (l) { return l.id === loja; })[0];
  if (!dadosLoja) return { sucesso: false, mensagem: 'Você não tem acesso a esta loja.' };

  // confere tudo antes de tocar na planilha
  var secoes = lerSecoes_(), totalDias = diasDoMes_(mes), limpos = {}, soma = 0;
  for (var s = 0; s < secoes.length; s++) {
    var origem = (secoesDias || {})[secoes[s]] || {};
    limpos[secoes[s]] = {};
    for (var d = 1; d <= totalDias; d++) {
      var chave = mes + '-' + (d < 10 ? '0' : '') + d, bruto = origem[chave];
      if (bruto === null || bruto === undefined || bruto === '') { limpos[secoes[s]][chave] = ''; continue; }
      var v = valorLimpo_(bruto);
      if (v === null) return { sucesso: false, mensagem: secoes[s] + ', dia ' + d + ': valor inválido.' };
      limpos[secoes[s]][chave] = v;
      soma += centavos_(v);
    }
  }

  var situacao = lerSituacao_(mes)[loja] || ST_AGUARDANDO;
    if (situacao === ST_ENVIADA) return { sucesso: false, mensagem: 'Esta diarização já foi enviada. Para alterar, peça autorização ao ADM ou à diretoria.' };

    // a soma é conferida com a meta que está na planilha AGORA (pode ter mudado depois que a tela abriu)
    var votos = abaVotos_().getDataRange().getValues(), oficial = null;
    for (var i = 1; i < votos.length; i++) {
      if (lerMes_(votos[i][0]) === mes && idLoja_(votos[i][1]) === loja && chaveNome_(votos[i][2]) === 'OFICIAL') oficial = Number(votos[i][4]) || 0;
    }
    if (oficial === null) return { sucesso: false, mensagem: 'A meta oficial desta loja ainda não foi definida.' };
    // dia com a loja fechada (Datas especiais › LOJA FECHADA) não pode ter meta
    if (enviar) {
      var fechados = diasFechados_(mes, loja), comMeta = [];
      Object.keys(limpos).forEach(function (s) { Object.keys(fechados).forEach(function (d) { if (Number(limpos[s][d]) > 0 && comMeta.indexOf(d) === -1) comMeta.push(d); }); });
      if (comMeta.length) return { sucesso: false, mensagem: 'A loja está fechada em ' + comMeta.sort().map(function (d) { return d.substring(8) + '/' + d.substring(5, 7); }).join(', ') + ': esse dia precisa ficar com 0. Passe o valor para outro dia.' };
    }
    if (enviar && soma !== centavos_(oficial)) {
      return { sucesso: false, mensagem: 'A soma das seções (' + (soma / 100).toFixed(2).replace('.', ',') + ') precisa ser igual à meta oficial (' + oficial.toFixed(2).replace('.', ',') + ').' };
    }

    gravarRascunho_(mes, loja, limpos, ctx.usuario);
    if (enviar) gravarDiaADia_(mes, dadosLoja, limpos);

    // a dashboard não pode impedir o envio: se falhar, os dias já estão em GERENTE DIAaDIA e a falha fica registrada
    var avisoDashboard = '';
    if (enviar) {
      try {
        gravarMetaDashboard_(mes, dadosLoja, limpos);
      } catch (erro) {
        avisoDashboard = 'Diarização enviada, mas não foi para a dashboard: ' + erro.message + '.';
        registrarAlteracao_(ctx.usuario, 'FALHA NA DASHBOARD', mes, loja, '', erro.message);
      }
    }

    gravarSituacao_(mes, loja, enviar ? ST_ENVIADA : (situacao === ST_REFAZER ? ST_REFAZER : ST_RASCUNHO), enviar ? ctx.usuario : '', enviar ? agoraTexto_() : '');
    if (!automatico) registrarAlteracao_(ctx.usuario, enviar ? 'DIARIZAÇÃO ENVIADA' : 'RASCUNHO SALVO', mes, loja, '', 'Soma ' + (soma / 100));
    SpreadsheetApp.flush();
    return { sucesso: true, aviso: avisoDashboard };
}

// atualiza as linhas que já existem de uma vez só e acrescenta as que faltam
function gravarRascunho_(mes, loja, limpos, usuario) {
  var aba = abaRascunho_();
  var dados = aba.getDataRange().getValues();
  var agora = agoraTexto_(), primeira = -1, ultima = -1, vistos = {};
  for (var i = 1; i < dados.length; i++) {
    if (lerMes_(dados[i][0]) !== mes || idLoja_(dados[i][1]) !== loja) continue;
    var secao = textoCelula_(dados[i][2]), data = lerData_(dados[i][3]);
    if (!limpos[secao] || limpos[secao][data] === undefined) continue;
    vistos[secao + '|' + data] = true;
    dados[i][4] = limpos[secao][data];
    dados[i][5] = usuario;
    dados[i][6] = agora;
    if (primeira === -1) primeira = i;
    ultima = i;
  }
  if (primeira !== -1) {
    var bloco = dados.slice(primeira, ultima + 1).map(function (l) { return [l[4], l[5], l[6]]; });
    aba.getRange(primeira + 1, 5, bloco.length, 3).setValues(bloco);
  }
  var novas = [];
  Object.keys(limpos).forEach(function (secao) {
    Object.keys(limpos[secao]).sort().forEach(function (data) {
      if (limpos[secao][data] === '' || vistos[secao + '|' + data]) return;
      novas.push([mes, loja, secao, data, limpos[secao][data], usuario, agora]);
    });
  });
  if (novas.length) {
    var inicio = aba.getLastRow() + 1;
    garantirLinhas_(aba, inicio + novas.length - 1);
    aba.getRange(inicio, 1, novas.length, 7).setValues(novas);
  }
}

// Grava na aba oficial GERENTE DIAaDIA: DATA · UNIDADE · LOJA · SEÇÃO · META (R$) · mês · ano
// A aba tem dezenas de milhares de linhas: lê primeiro só mês/ano e depois apenas o trecho do mês.
// Dia sem valor vira 0 (é como o histórico registra dia fechado).
function gravarDiaADia_(mes, dadosLoja, limpos) {
  var aba = planilhaMetas_().getSheetByName(ABA_DIA_A_DIA);
  if (!aba) throw new Error("Aba '" + ABA_DIA_A_DIA + "' não encontrada.");
  var p = mes.split('-'), ano = Number(p[0]), numMes = Number(p[1]);
  var ultimaLinha = aba.getLastRow(), primeira = -1, ultima = -1;

  if (ultimaLinha > 1) {
    var periodos = aba.getRange(2, 6, ultimaLinha - 1, 2).getValues();
    for (var i = 0; i < periodos.length; i++) {
      if (Number(periodos[i][0]) === numMes && Number(periodos[i][1]) === ano) {
        if (primeira === -1) primeira = i;
        ultima = i;
      }
    }
  }

  var pendentes = {};
  Object.keys(limpos).forEach(function (secao) {
    Object.keys(limpos[secao]).forEach(function (data) {
      var v = limpos[secao][data];
      pendentes[chaveNome_(secao) + '|' + data] = { secao: secao, data: data, valor: v === '' ? 0 : v };
    });
  });

  if (primeira !== -1) {
    var faixa = aba.getRange(primeira + 2, 1, ultima - primeira + 1, 5);
    var trecho = faixa.getValues(), mudou = false;
    trecho.forEach(function (l) {
      if (idLoja_(l[2]) !== dadosLoja.id) return;
      var chave = chaveNome_(l[3]) + '|' + dataDoDiaADia_(l[0]);
      if (!pendentes[chave]) return;
      l[4] = pendentes[chave].valor;
      delete pendentes[chave];
      mudou = true;
    });
    if (mudou) aba.getRange(primeira + 2, 5, trecho.length, 1).setValues(trecho.map(function (l) { return [l[4]]; }));
  }

  var novas = Object.keys(pendentes).sort().map(function (k) {
    var item = pendentes[k], d = item.data.split('-');
    return [new Date(Number(d[0]), Number(d[1]) - 1, Number(d[2])), dadosLoja.unidade, Number(dadosLoja.id), item.secao, item.valor, numMes, ano];
  });
  if (novas.length) {
    var inicio = aba.getLastRow() + 1;
    garantirLinhas_(aba, inicio + novas.length - 1);
    aba.getRange(inicio, 1, novas.length, 7).setValues(novas);
    aba.getRange(inicio, 1, novas.length, 1).setNumberFormat('dd/MM/yyyy');
    aba.getRange(inicio, 5, novas.length, 1).setNumberFormat('"R$" #,##0.00');
  }
}

// a coluna DATA é data de verdade, mas aceita texto "dd/mm/aaaa"
function dataDoDiaADia_(valor) {
  if (valor instanceof Date) return dataISO_(valor);
  var m = textoCelula_(valor).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : textoCelula_(valor);
}

// O ADM devolve uma diarização enviada ao gerente (o que está em GERENTE DIAaDIA continua valendo até o novo envio)
// Diarização enviada fica travada: só o ADM ou a diretoria reabrem (autorizando o pedido da loja, ou direto).
function reabrirDiarizacao(token, mes, loja) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if ((ctx.perfil !== 'ADM' && ctx.perfil !== 'DIRETORIA') || ctx.link) return { sucesso: false, mensagem: 'Só o ADM ou a diretoria autorizam reabrir.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  loja = idLoja_(loja);
  return comTrava_(function () {
    var pedido = pedidoDeAlteracao_(mes, loja);
    gravarSituacao_(mes, loja, ST_REFAZER, '', '');
    gravarPedido_(mes, loja, '');
    registrarAlteracao_(ctx.usuario, 'DIARIZAÇÃO REABERTA', mes, loja, '', pedido ? 'autorizando o pedido: ' + pedido : '');
    SpreadsheetApp.flush();
    return getDadosMetas(token, mes);
  });
}

// a loja pede para alterar uma diarização já enviada (com motivo); fica registrado até alguém responder
function pedirAlteracaoDiarizacao(token, mes, loja, motivo) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'GERENTE') return { sucesso: false, mensagem: 'O ADM e a diretoria reabrem direto, sem pedido.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  loja = idLoja_(loja);
  if (!ctx.lojas.some(function (l) { return l.id === loja; })) return { sucesso: false, mensagem: 'Você não tem acesso a esta loja.' };
  motivo = textoCelula_(motivo).substring(0, 200);
  return comTrava_(function () {
    if (lerSituacao_(mes)[loja] !== ST_ENVIADA) return { sucesso: false, mensagem: 'Esta diarização não está enviada: dá para alterar direto.' };
    gravarPedido_(mes, loja, textoSeguro_(ctx.usuario + ' em ' + agoraTexto_() + (motivo ? ' · ' + motivo : '')));
    registrarAlteracao_(ctx.usuario, 'PEDIDO DE ALTERAÇÃO', mes, loja, '', motivo);
    SpreadsheetApp.flush();
    return getDadosMetas(token, mes);
  });
}

function recusarAlteracaoDiarizacao(token, mes, loja) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if ((ctx.perfil !== 'ADM' && ctx.perfil !== 'DIRETORIA') || ctx.link) return { sucesso: false, mensagem: 'Só o ADM ou a diretoria respondem o pedido.' };
  if (!mesValido_(mes)) return { sucesso: false, mensagem: 'Mês inválido.' };
  loja = idLoja_(loja);
  return comTrava_(function () {
    var pedido = pedidoDeAlteracao_(mes, loja);
    gravarPedido_(mes, loja, '');
    registrarAlteracao_(ctx.usuario, 'PEDIDO DE ALTERAÇÃO RECUSADO', mes, loja, '', pedido);
    SpreadsheetApp.flush();
    return getDadosMetas(token, mes);
  });
}

function pedidoDeAlteracao_(mes, loja) {
  var st = linhasStatus_();
  for (var i = 1; i < st.length; i++) if (lerMes_(st[i][0]) === mes && idLoja_(st[i][1]) === loja) return textoCelula_(st[i][5]);
  return '';
}

function gravarPedido_(mes, loja, texto) {
  var aba = abaStatus_(), st = linhasStatus_();
  MEMO_STATUS_ = null;
  for (var i = 1; i < st.length; i++) {
    if (lerMes_(st[i][0]) === mes && idLoja_(st[i][1]) === loja) { aba.getRange(i + 1, 6).setValue(texto); return; }
  }
}

// =====================================================================
// RESUMO POR MÊS: meta e venda de cada mês do ano, por loja (a loja analisa a própria evolução)
// Meta: a oficial do portal; sem ela, a da aba META da dashboard; antes dela, GERENTE DIAaDIA.
// Seções: os dias diarizados; sem eles, a sugestão do comercial; sem ela, a dashboard/dia a dia.
// =====================================================================
function getResumoMeses(token, ano) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (!ctx.perfil) return { sucesso: false, mensagem: 'Sem perfil neste portal.' };
  ano = String(ano);
  if (!/^\d{4}$/.test(ano)) return { sucesso: false, mensagem: 'Ano inválido.' };
  var permitidas = {};
  ctx.lojas.forEach(function (l) { permitidas[l.id] = true; });
  var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  if (ano + '-01' > hoje) return { sucesso: true, ano: ano, atual: hoje, meses: [], lojas: {} };
  try {
    // parte pesada (dashboard, dia a dia e vendas do ano) vai para o cache; o que o portal grava é lido na hora
    var base = comGuardado_('resumo_meses_' + ano + '_' + hoje + '_' + versaoVendas_(), 3600, function () { return resumoMesesBase_(ano, hoje); });
    var meses = base.meses, doAno = {};
    meses.forEach(function (m) { doAno[m] = true; });
    var oficial = {}, sugestao = {}, diarizado = {};
    var guardar = function (mapa, mes, loja, secao, valor) {
      if (!mapa[mes]) mapa[mes] = {};
      if (!mapa[mes][loja]) mapa[mes][loja] = {};
      mapa[mes][loja][secao] = (mapa[mes][loja][secao] || 0) + valor;
    };
    abaVotos_().getDataRange().getValues().forEach(function (l, i) {
      var mes = lerMes_(l[0]), loja = idLoja_(l[1]);
      if (i && doAno[mes] && permitidas[loja] && chaveNome_(l[2]) === 'OFICIAL') { if (!oficial[mes]) oficial[mes] = {}; oficial[mes][loja] = Number(l[4]) || 0; }
    });
    abaSugestoes_().getDataRange().getValues().forEach(function (l, i) {
      var mes = lerMes_(l[0]), loja = idLoja_(l[1]);
      if (i && doAno[mes] && permitidas[loja]) guardar(sugestao, mes, loja, textoCelula_(l[2]), Number(l[3]) || 0);
    });
    abaRascunho_().getDataRange().getValues().forEach(function (l, i) {
      var mes = lerMes_(l[0]), loja = idLoja_(l[1]);
      if (i && doAno[mes] && permitidas[loja] && l[4] !== '' && l[4] !== null) guardar(diarizado, mes, loja, textoCelula_(l[2]), Number(l[4]) || 0);
    });
    var soma = function (o) { return Object.keys(o || {}).reduce(function (t, k) { return t + (Number(o[k]) || 0); }, 0); };
    var lojas = {};
    Object.keys(permitidas).forEach(function (loja) {
      meses.forEach(function (mes) {
        var dia = (diarizado[mes] || {})[loja], sug = (sugestao[mes] || {})[loja], hist = (base.metaSec[mes] || {})[loja];
        var metaSec = soma(dia) ? dia : soma(sug) ? sug : (hist || {});
        var temOficial = oficial[mes] && oficial[mes][loja] !== undefined;
        var venda = (base.vendas[mes] || {})[loja] || { secoes: {}, dias: 0 };
        var meta = temOficial ? oficial[mes][loja] : soma(metaSec);
        if (!meta && !soma(venda.secoes)) return;
        if (!lojas[loja]) lojas[loja] = {};
        lojas[loja][mes] = { meta: meta, metaSec: metaSec, vendido: soma(venda.secoes), vendaSec: venda.secoes, dias: venda.dias };
      });
    });
    return { sucesso: true, ano: ano, atual: hoje, meses: meses, lojas: lojas };
  } catch (erro) {
    return { sucesso: false, mensagem: 'Não foi possível montar o resumo por mês: ' + erro.message };
  }
}

function resumoMesesBase_(ano, hoje) {
  var meses = [];
  for (var n = 1; n <= 12; n++) { var m = ano + '-' + (n < 10 ? '0' : '') + n; if (m > hoje) break; meses.push(m); }
  var todas = {}, secoes = {}, metaSec = {}, vendas = {}, quais = {};
  lerLojas_().forEach(function (l) { todas[l.id] = true; });
  lerSecoes_().forEach(function (s) { secoes[chaveNome_(s)] = s; });
  meses.forEach(function (m) { quais[m] = true; });
  // aba META da dashboard, lida uma vez para o ano todo
  var aba = abrirPlanilha_(PLANILHA_VENDAS_ID).getSheetByName(ABA_META_DASHBOARD);
  if (aba && aba.getLastRow() >= 3) {
    var dados = aba.getRange(2, 1, aba.getLastRow() - 1, 9).getValues(), colunas = {};
    dados[0].forEach(function (t, c) { if (secoes[chaveNome_(t)]) colunas[c] = secoes[chaveNome_(t)]; });
    for (var i = 1; i < dados.length; i++) {
      var mesD = dataDoDiaADia_(dados[i][0]).substring(0, 7);
      if (!quais[mesD]) continue;
      if (!metaSec[mesD]) metaSec[mesD] = {};
      var loja = idLoja_(dados[i][1]);
      Object.keys(colunas).forEach(function (c) { somarMeta_(metaSec[mesD], loja, colunas[c], numeroVenda_(dados[i][c])); });
    }
  }
  // antes da dashboard: GERENTE DIAaDIA (até out/2025)
  meses.forEach(function (m) { if (!metaSec[m] || !Object.keys(metaSec[m]).length) metaSec[m] = metaDoDiaADia_(m, todas, secoes); });
  var lido = lerVendasPorMes_(quais, todas);
  Object.keys(lido.mapa).forEach(function (k) {
    var p = k.split('|');
    if (!vendas[p[0]]) vendas[p[0]] = {};
    vendas[p[0]][p[1]] = lido.mapa[k];
  });
  return { meses: meses, metaSec: metaSec, vendas: vendas };
}

// =====================================================================
// VENDAS: só a venda real, da planilha "05. VENDAS POR DIA DA SEMANA" (abas BASE DE VENDA e 2025)
//   C = data · D = valor · I = loja · L = divisão
// As bases têm centenas de milhares de linhas: uma vez por hora o resumo vai para VENDA REAL
// (por mês) e VENDAS DIA (por dia, últimos meses), e é só isso que o portal lê.
// No caminho contrário, os dias ENVIADOS vão para a aba META da mesma planilha (gravarMetaDashboard_).
// =====================================================================
function abaVendasMes_() { return criarAba_(ABA_VENDAS_MES, ['MÊS', 'LOJA', 'SEÇÃO', 'VENDA', 'DIAS COM VENDA', 'FONTE', 'ATUALIZADO EM'], ['A', 'B', 'G']); }
function abaVendas_() { return criarAba_(ABA_VENDAS, ['MÊS', 'LOJA', 'SEÇÃO', 'DATA', 'VENDA', 'ATUALIZADO EM'], ['A', 'B', 'D', 'F']); }

// Rode UMA vez no editor: liga a atualização de hora em hora e já traz as vendas.
function instalarAtualizacaoVendas() {
  var jaExiste = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'atualizarVendas'; });
  if (!jaExiste) ScriptApp.newTrigger('atualizarVendas').timeBased().everyHours(1).create();
  atualizarVendas();
}

// Aba META da dashboard: títulos na linha 2 e uma linha por dia + loja:
//   Data · Loja · AÇOUGUE · FLV · PADARIA · SECOS · EMPRESA · mês ("11. NOV.") · ano
// Se a aba for preenchida por fórmula, não grava por cima: avisa e deixa os dados em GERENTE DIAaDIA.
function gravarMetaDashboard_(mes, dadosLoja, limpos) {
  var aba = abrirPlanilha_(PLANILHA_VENDAS_ID).getSheetByName(ABA_META_DASHBOARD);
  if (!aba) throw new Error("aba '" + ABA_META_DASHBOARD + "' não encontrada");

  var titulos = aba.getRange(2, 1, 1, 9).getValues()[0];
  var colunas = {};
  titulos.forEach(function (t, c) { colunas[chaveNome_(t)] = c; });
  Object.keys(limpos).forEach(function (s) {
    if (colunas[chaveNome_(s)] === undefined) throw new Error('coluna ' + s + ' não encontrada');
  });

  var ultima = aba.getLastRow();
  if (ultima > 2 && aba.getRange(3, 1, 1, 9).getFormulas()[0].some(function (f) { return f; })) {
    throw new Error('a aba é preenchida por fórmula');
  }

  var p = mes.split('-'), ano = Number(p[0]), numMes = Number(p[1]);
  var rotuloMes = (numMes < 10 ? '0' : '') + numMes + '. ' + ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'][numMes - 1] + '.';

  // onde já existe a linha de cada dia desta loja
  var linhas = {};
  if (ultima > 2) {
    aba.getRange(3, 1, ultima - 2, 2).getValues().forEach(function (l, i) {
      if (idLoja_(l[1]) === dadosLoja.id) linhas[dataDoDiaADia_(l[0])] = i + 3;
    });
  }
  var numerosLinhas = Object.keys(linhas).filter(function (k) { return k.substring(0, 7) === mes; }).map(function (k) { return linhas[k]; });
  var primeiraLinha = numerosLinhas.length ? Math.min.apply(null, numerosLinhas) : 0;
  var ultimaLinha = numerosLinhas.length ? Math.max.apply(null, numerosLinhas) : 0;
  var bloco = primeiraLinha ? aba.getRange(primeiraLinha, 1, ultimaLinha - primeiraLinha + 1, 9).getValues() : [];

  var novas = [];
  for (var d = 1; d <= diasDoMes_(mes); d++) {
    var chave = mes + '-' + (d < 10 ? '0' : '') + d, valores = {};
    Object.keys(limpos).forEach(function (s) { valores[colunas[chaveNome_(s)]] = limpos[s][chave] === '' ? 0 : limpos[s][chave]; });
    if (linhas[chave]) {
      var noBloco = bloco[linhas[chave] - primeiraLinha];
      Object.keys(valores).forEach(function (c) { noBloco[c] = valores[c]; });
    } else {
      var nova = titulos.map(function () { return ''; });
      Object.keys(valores).forEach(function (c) { nova[c] = valores[c]; });
      nova[colunas[chaveNome_('Data')]] = new Date(ano, numMes - 1, d);
      nova[colunas[chaveNome_('Loja')]] = Number(dadosLoja.id);
      nova[colunas[chaveNome_('EMPRESA')]] = dadosLoja.nome;
      nova[colunas[chaveNome_('mês')]] = rotuloMes;
      nova[colunas[chaveNome_('ano')]] = ano;
      novas.push(nova);
    }
  }
  if (bloco.length) aba.getRange(primeiraLinha, 1, bloco.length, 9).setValues(bloco);
  if (novas.length) {
    var inicio = aba.getLastRow() + 1;
    garantirLinhas_(aba, inicio + novas.length - 1);
    aba.getRange(inicio, 1, novas.length, 9).setValues(novas);
    aba.getRange(inicio, 1, novas.length, 1).setNumberFormat('dd/MM/yyyy');
  }
}

function numeroVenda_(valor) {
  if (typeof valor === 'number') return valor;
  var n = Number(textoCelula_(valor).replace(/[R$\s.]/g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
}

// Bases de venda real, no mesmo formato de colunas (C = data · D = valor · I = loja · L = divisão).
function fontesDeVenda_() {
  return [
    { nome: 'Planilha 05', planilha: PLANILHA_VENDAS_ID, aba: ABA_VENDAS_ORIGEM, primeiraLinha: 2 },
    { nome: 'Planilha 05 (2025)', planilha: PLANILHA_VENDAS_ID, aba: ABA_VENDAS_2025, primeiraLinha: 2 }
  ];
}

// Soma uma base por mês + loja (com as seções e os dias com venda) a partir de "corte" ('yyyy-MM').
// Lê primeiro só a coluna das datas e depois apenas o trecho que interessa.
function somarBase_(fonte, corte, secoes) {
  var resultado = {}, t0 = Date.now();
  var base = abrirPlanilha_(fonte.planilha).getSheetByName(fonte.aba);
  if (!base) { Logger.log("ATENCAO: " + fonte.nome + ": aba '" + fonte.aba + "' não encontrada."); return resultado; }
  var total = base.getLastRow() - fonte.primeiraLinha + 1;
  if (total < 1) return resultado;

  var datas = base.getRange(fonte.primeiraLinha, 3, total, 1).getValues().map(function (l) { return dataDoDiaADia_(l[0]); });
  var primeira = -1, ultima = -1;
  for (var i = 0; i < datas.length; i++) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datas[i]) || datas[i].substring(0, 7) < corte) continue;
    if (primeira === -1) primeira = i;
    ultima = i;
  }
  if (primeira === -1) return resultado;
  var qtd = ultima - primeira + 1, linha = fonte.primeiraLinha + primeira;
  var valores = base.getRange(linha, 4, qtd, 1).getValues();  // D
  var lojas = base.getRange(linha, 9, qtd, 1).getValues();    // I
  var divisoes = base.getRange(linha, 12, qtd, 1).getValues(); // L

  for (var j = 0; j < qtd; j++) {
    var data = datas[primeira + j], secao = secoes[chaveNome_(divisoes[j][0])], loja = idLoja_(lojas[j][0]);
    if (!secao || !loja || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data.substring(0, 7) < corte) continue;
    var chave = data.substring(0, 7) + '|' + loja;
    if (!resultado[chave]) resultado[chave] = { fonte: fonte.nome, secoes: {}, dias: {}, porDia: {} };
    var item = resultado[chave], valor = numeroVenda_(valores[j][0]);
    item.secoes[secao] = (item.secoes[secao] || 0) + valor;
    item.dias[data] = true;
    item.porDia[secao + '|' + data] = (item.porDia[secao + '|' + data] || 0) + valor;
  }
  Logger.log(fonte.nome + ': ' + total + ' linha(s) na aba, ' + qtd + ' lida(s) a partir de ' + corte + ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  return resultado;
}

function atualizarVendas() {
  // pode ser chamada de fora: no máximo uma leitura das bases a cada 5 minutos
  var cache = CacheService.getScriptCache();
  if (cache.get('vendas_rodou')) { Logger.log('Já rodou há menos de 5 minutos: nada feito agora.'); return { sucesso: false, mensagem: 'As vendas foram lidas há menos de 5 minutos.' }; }
  cache.put('vendas_rodou', '1', 300);
  var inicioExecucao = Date.now();

  var secoes = {};
  lerSecoes_().forEach(function (s) { secoes[chaveNome_(s)] = s; });

  var inicio = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  for (var m = 1; m < MESES_VENDAS; m++) inicio = mesAnterior_(inicio);

  // primeira vez: lê todo o histórico; depois, só os últimos meses (os antigos não mudam)
  var abaMes = abaVendasMes_();
  var existentes = abaMes.getLastRow() > 1 ? abaMes.getRange(2, 1, abaMes.getLastRow() - 1, 7).getValues() : [];
  var abaHist = abaVendasHist_();
  var existentesHist = abaHist.getLastRow() > 1 ? abaHist.getRange(2, 1, abaHist.getLastRow() - 1, 5).getValues() : [];
  var corte = existentes.length && existentesHist.length ? inicio : '0000-00';

  // de cada mês + loja, vale a base com mais dias de venda (empate: a primeira da lista)
  var escolhido = {}, lidas = [];
  fontesDeVenda_().forEach(function (fonte) {
    try {
      var r = somarBase_(fonte, corte, secoes);
      lidas.push(fonte.nome + ': ' + Object.keys(r).length);
      Object.keys(r).forEach(function (k) {
        if (!escolhido[k] || Object.keys(r[k].dias).length > Object.keys(escolhido[k].dias).length) escolhido[k] = r[k];
      });
    } catch (erro) {
      Logger.log('ATENCAO: ' + fonte.nome + ': ' + erro.message);
    }
  });
  if (!Object.keys(escolhido).length) { Logger.log('ATENCAO: Nenhuma venda lida: as abas de resumo ficaram como estavam.'); return { sucesso: false, mensagem: 'Nenhuma venda foi lida das bases (' + lidas.join(' · ') + ').' }; }

  var agora = agoraTexto_(), novasMes = [], novasDia = [];
  existentes.forEach(function (l) { if (lerMes_(l[0]) < corte) novasMes.push(l); });
  var novasHist = [];
  existentesHist.forEach(function (l) { if (lerMes_(l[0]) < corte) novasHist.push(l); });
  Object.keys(escolhido).sort().forEach(function (k) {
    var p = k.split('|'), item = escolhido[k], qtdDias = Object.keys(item.dias).length;
    Object.keys(item.secoes).forEach(function (s) {
      novasMes.push([p[0], p[1], s, Math.round(item.secoes[s] * 100) / 100, qtdDias, item.fonte, agora]);
    });
    var porSecao = {};
    Object.keys(item.porDia).forEach(function (sd) {
      var q = sd.split('|');
      if (!porSecao[q[0]]) porSecao[q[0]] = {};
      porSecao[q[0]][q[1].substring(8)] = Math.round(item.porDia[sd] * 100) / 100;
    });
    Object.keys(porSecao).forEach(function (s) { novasHist.push([p[0], p[1], s, JSON.stringify(porSecao[s]), agora]); });
    if (p[0] < inicio) return;
    Object.keys(item.porDia).forEach(function (sd) {
      var q = sd.split('|');
      novasDia.push([p[0], p[1], q[0], q[1], Math.round(item.porDia[sd] * 100) / 100, agora]);
    });
  });

  var tGravar = Date.now();
  comTrava_(function () {
    gravarPorChave_(abaVendas_(), 6, function () { return true; }, novasDia);
    gravarPorChave_(abaMes, 7, function () { return true; }, novasMes);
    gravarPorChave_(abaHist, 5, function () { return true; }, novasHist);
    SpreadsheetApp.flush();
  });
  Logger.log('Gravação: ' + ((Date.now() - tGravar) / 1000).toFixed(1) + ' s · total: ' + ((Date.now() - inicioExecucao) / 1000).toFixed(1) + ' s');
  cache.put('vendas_versao', String(Date.now()), 21600);
  Logger.log('Lidas (mês + loja por base): ' + lidas.join(' · '));
  Logger.log(novasDia.length + ' linha(s) por dia desde ' + inicio + ' e ' + novasMes.length + ' por mês em ' + ABA_VENDAS_MES + '.');
  var ultimoDia = '';
  novasDia.forEach(function (l) { if (String(l[3]) > ultimoDia) ultimoDia = String(l[3]); });
  return { sucesso: true, ultimoDia: ultimoDia, desde: inicio, segundos: Math.round((Date.now() - inicioExecucao) / 1000) };
}

// =====================================================================
// ATUALIZAR TUDO (botão do ADM na barra de cima)
// Lê de novo as bases de venda (os últimos 3 meses, sem esperar a hora cheia nem os 5 minutos),
// esquece tudo o que estava guardado (lojas, seções, feriados, datas, usuários, externos, equipe e as
// contas de venda) e devolve a tela já com os dados novos. historico = true relê também os meses antigos.
// =====================================================================
function atualizarTudo(token, mes, historico) {
  var ctx = contexto_(token);
  if (!ctx) return sessaoExpirada_();
  if (ctx.perfil !== 'ADM' || ctx.link) return { sucesso: false, mensagem: 'Só o ADM atualiza tudo.' };
  var cache = CacheService.getScriptCache();
  cache.remove('vendas_rodou');
  var vendas;
  try {
    if (historico) {
      var aba = abaVendasMes_();
      if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 7).clearContent();
    }
    vendas = atualizarVendas() || { sucesso: false, mensagem: 'A leitura das vendas não respondeu.' };
  } catch (erro) {
    vendas = { sucesso: false, mensagem: erro.message };
  }
  var chaves = ['lojas_ativas', 'secoes_ativas', 'feriados_cadastrados', 'datas_especiais', 'usuarios_metas', 'externos_tabela', 'fotos_organograma'];
  lerLojasDaPlanilha_().forEach(function (l) { chaves.push('equipe_' + l.id); });
  cache.removeAll(chaves.map(function (c) { return c + '_n'; }).concat(['fotos_organograma']));
  cache.put('vendas_versao', String(Date.now()), 21600); // as contas de venda guardadas deixam de valer
  MEMO_USUARIOS_ = null; MEMO_STATUS_ = null;
  registrarAlteracao_(ctx.usuario, 'ATUALIZOU TUDO', '', '', '', vendas.sucesso ? 'vendas até ' + vendas.ultimoDia + (historico ? ' · com histórico' : '') : 'vendas: ' + vendas.mensagem);
  var r = getDadosMetas(token, mes);
  r.atualizacao = vendas;
  return r;
}

// Rode depois de mudar algo no histórico: apaga o resumo e lê todas as bases de novo.
function refazerVendasDoZero() {
  var aba = abaVendasMes_();
  if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 7).clearContent();
  CacheService.getScriptCache().remove('vendas_rodou');
  atualizarVendas();
}

// =====================================================================
// CADASTROS PELO PORTAL (só o ADM): usuários, lojas, seções, feriados e datas especiais.
// Cada lista é gravada inteira na sua aba, com trava e registro no histórico.
// =====================================================================
var PERFIS_VALIDOS = ['ADM', 'DIRETORIA', 'COMERCIAL', 'COMPRADOR', 'GERENTE', 'CONSULTA'];

function soAdm_(token) {
  var ctx = contexto_(token);
  if (!ctx) return { erro: sessaoExpirada_() };
  if (ctx.perfil !== 'ADM' || ctx.link) return { erro: { sucesso: false, mensagem: 'Só o ADM gerencia os cadastros.' } };
  return { ctx: ctx };
}

function linhasDaAba_(aba, colunas) {
  if (aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, colunas).getValues()
    .filter(function (l) { return l.some(function (v) { return textoCelula_(v) !== ''; }); })
    .map(function (l) { return l.map(function (v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy') : textoCelula_(v); }); });
}

function buscarNaLista_(lista, usuario) {
  var busca = normalizarUsuario_(usuario || '');
  return lista.some(function (u) { return normalizarUsuario_(u) === busca; });
}

function getCadastros(token) {
  var acesso = soAdm_(token);
  if (acesso.erro) return acesso.erro;
  var logins = [];
  try {
    var login = planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues();
    for (var i = 1; i < login.length; i++) if (textoCelula_(login[i][COL_LOGIN_USUARIO])) logins.push(textoCelula_(login[i][COL_LOGIN_USUARIO]));
  } catch (erro) {}
  // externos (só leitura): aparecem na tela com a etiqueta "externo"; nunca a senha
  var externos = (lerExternosDaPlanilha_() || []).filter(function (x) { return !buscarNaLista_(logins, x.usuario); })
    .map(function (x) { return { usuario: x.usuario, nome: x.nome, ativo: x.ativo, liberado: x.liberado }; });
  return {
    sucesso: true,
    externos: externos,
    perfilExterno: PERFIL_EXTERNO,
    usuarios: linhasDaAba_(abaUsuarios_(), 5),
    lojas: (function () { var ls = linhasDaAba_(abaLojas_(), 4), u = unidadeMeuPrata_(ls); return ls.map(function (l) { return corrigirLinhaLoja_(l, u); }); })(),
    secoes: linhasDaAba_(abaSecoes_(), 1),
    feriados: linhasDaAba_(abaFeriados_(), 3),
    datas: linhasDaAba_(abaDatas_(), 6),
    logins: logins
  };
}

// tipo: 'usuarios' | 'lojas' | 'secoes' | 'feriados' | 'datas'; linhas: a lista inteira, como está na tela
function salvarCadastro(token, tipo, linhas) {
  var acesso = soAdm_(token);
  if (acesso.erro) return acesso.erro;
  var ctx = acesso.ctx, limpas = [], erros = [], vistos = {};
  linhas = (linhas || []).map(function (l) { return (l || []).map(textoCelula_); }).filter(function (l) { return l.some(Boolean); });

  if (tipo === 'usuarios') {
    var logins = {};
    planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues().forEach(function (l, i) { if (i && l[COL_LOGIN_USUARIO]) logins[normalizarUsuario_(l[COL_LOGIN_USUARIO])] = true; });
    var lojasValidas = {}, externos = {};
    lerLojasDaPlanilha_().forEach(function (l) { lojasValidas[l.id] = true; });
    (lerExternosDaPlanilha_() || []).forEach(function (x) { externos[normalizarUsuario_(x.usuario)] = true; });
    linhas.forEach(function (l, i) {
      var usuario = l[0], perfil = perfilPadrao_(l[1]), lojas = l[2] || '', n = i + 1;
      if (!usuario) { erros.push('Linha ' + n + ': falta o usuário.'); return; }
      // perfil vazio: salva como CONSULTA (é o mesmo acesso que a pessoa já teria sem perfil) e avisa, sem travar o resto
      if (!textoCelula_(l[1])) { perfil = 'CONSULTA'; erros.push(usuario + ': estava sem perfil, salvo como CONSULTA.'); }
      if (PERFIS_VALIDOS.indexOf(perfil) === -1) { erros.push(usuario + ': o perfil "' + textoCelula_(l[1]) + '" não existe. Escolha um destes: ' + PERFIS_VALIDOS.join(', ') + '.'); return; }
      if (vistos[normalizarUsuario_(usuario)]) { erros.push(usuario + ': aparece duas vezes.'); return; }
      vistos[normalizarUsuario_(usuario)] = true;
      if (!logins[normalizarUsuario_(usuario)]) erros.push(externos[normalizarUsuario_(usuario)]
        ? usuario + ': é usuário externo e não existe na aba LOGIN: entra sempre como ' + PERFIL_EXTERNO + ' (o perfil desta linha não vale).'
        : usuario + ': não existe na aba LOGIN do portal.');
      if (perfil === 'GERENTE') {
        if (/^\s*todas\s*$/i.test(lojas)) lojas = 'TODAS';
        else {
          var ids = lojas.split(/[;,\s]+/).map(idLoja_).filter(Boolean);
          var invalidas = ids.filter(function (id) { return !lojasValidas[id]; });
          if (!ids.length) { erros.push(usuario + ': loja precisa ter o número da loja.'); return; }
          if (invalidas.length) { erros.push(usuario + ': loja ' + invalidas.join(', ') + ' não está cadastrada.'); return; }
          lojas = ids.join(';');
        }
      } else lojas = '';
      limpas.push([textoSeguro_(usuario), perfil, lojas, textoSeguro_((l[3] || '').toUpperCase()), textoSeguro_(l[4] || '')]);
    });
    // nunca deixar o portal sem ADM, nem o próprio ADM se trancar do lado de fora
    if (!limpas.some(function (l) { return l[1] === 'ADM'; })) erros.unshift('Precisa ficar pelo menos um ADM.');
    else if (!limpas.some(function (l) { return l[1] === 'ADM' && normalizarUsuario_(l[0]) === normalizarUsuario_(ctx.usuario); })) erros.unshift('Você não pode tirar o seu próprio acesso de ADM.');
    // aviso de login inexistente não impede salvar; o resto impede
    var bloqueantes = erros.filter(function (e) { return e.indexOf('não existe na aba LOGIN') === -1 && e.indexOf('salvo como CONSULTA') === -1; });
    // externo nunca é ADM: a linha dele não conta para "pelo menos um ADM"
    limpas.forEach(function (l) { if (externos[normalizarUsuario_(l[0])] && !logins[normalizarUsuario_(l[0])] && l[1] === 'ADM') bloqueantes.push(l[0] + ': usuário externo não pode ser ADM.'); });
    if (bloqueantes.length) {
      var resumo = bloqueantes.slice(0, 5).join(' ') + (bloqueantes.length > 5 ? ' E mais ' + (bloqueantes.length - 5) + ' linha(s) com problema.' : '');
      return { sucesso: false, mensagem: 'Nada foi salvo. ' + resumo };
    }
    return gravarCadastro_(ctx, abaUsuarios_(), 5, limpas, 'USUÁRIOS', ['login_', 'usuarios_metas'], erros);
  }

  if (tipo === 'lojas') {
    linhas.forEach(function (l) {
      var id = idLoja_(l[0]);
      if (!id) { erros.push('Toda loja precisa de número.'); return; }
      if (vistos[id]) { erros.push('Loja ' + id + ' aparece duas vezes.'); return; }
      vistos[id] = true;
      limpas.push([id, textoSeguro_(l[1]), textoSeguro_(l[2] || 'Loja ' + id), chaveNome_(l[3]) === 'NAO' ? 'NÃO' : 'SIM']);
    });
    if (!limpas.length) erros.push('Precisa ficar pelo menos uma loja.');
    if (erros.length) return { sucesso: false, mensagem: erros.join(' ') };
    limpas.sort(function (a, b) { return Number(a[0]) - Number(b[0]); });
    return gravarCadastro_(ctx, abaLojas_(), 4, limpas, 'LOJAS', ['lojas_ativas'], []);
  }

  if (tipo === 'secoes') {
    linhas.forEach(function (l) {
      var s = l[0].toUpperCase();
      if (vistos[chaveNome_(s)]) return;
      vistos[chaveNome_(s)] = true;
      limpas.push([textoSeguro_(s)]);
    });
    if (!limpas.length) return { sucesso: false, mensagem: 'Precisa ficar pelo menos uma seção.' };
    return gravarCadastro_(ctx, abaSecoes_(), 1, limpas, 'SEÇÕES', ['secoes_ativas'],
      ['Seções devem ter o mesmo nome da coluna DIVISÃO da base de vendas. As vendas da seção nova entram a partir da próxima atualização.']);
  }

  if (tipo === 'feriados') {
    linhas.forEach(function (l, i) {
      var m = l[0].match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
      if (!m || Number(m[1]) > 31 || Number(m[2]) > 12) { erros.push('Linha ' + (i + 1) + ': data "' + l[0] + '" inválida (use 15/08 ou 15/08/2026).'); return; }
      var data = ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) + (m[3] ? '/' + m[3] : '');
      var lojas = (l[2] || '').split(/[;,\s]+/).map(idLoja_).filter(Boolean).join(';');
      limpas.push([data, textoSeguro_(l[1] || 'Feriado'), lojas]);
    });
    if (erros.length) return { sucesso: false, mensagem: erros.join(' ') };
    return gravarCadastro_(ctx, abaFeriados_(), 3, limpas, 'FERIADOS', ['feriados_cadastrados'], []);
  }

  if (tipo === 'datas') {
    linhas.forEach(function (l, i) {
      var n = i + 1, regra = normalizarRegraData_(l[0]);
      if (!regra) { erros.push('Linha ' + n + ': "' + l[0] + '" não é data válida (use 05/12, 05/12/2026, DIA 20, 5º DU ou ÚLTIMO DU).'); return; }
      var tp = (l[2] || '').toUpperCase();
      if (TIPOS_DATA.indexOf(tp) === -1) tp = 'EVENTO';
      var ajuste = Number((l[4] || '').replace('%', '').replace(',', '.').trim());
      if (tp === DATA_FECHADA) ajuste = -100; // loja fechada: não vende nada, não precisa preencher
      else if (l[4] === '' || isNaN(ajuste) || ajuste <= -100 || ajuste > 300) { erros.push('Linha ' + n + ': ajuste % precisa ser um número entre -99 e 300 (ex.: 15 ou -10).'); return; }
      var dias = Math.round(Number(l[5] || 1));
      if (!(dias >= 1 && dias <= 15)) { erros.push('Linha ' + n + ': dias precisa ser de 1 a 15.'); return; }
      var lojas = (l[3] || '').split(/[;,\s]+/).map(idLoja_).filter(Boolean).join(';');
      limpas.push([regra, textoSeguro_(l[1] || tp), tp, lojas, ajuste, dias]);
    });
    if (erros.length) return { sucesso: false, mensagem: 'Nada foi salvo. ' + erros.slice(0, 5).join(' ') };
    return gravarCadastro_(ctx, abaDatas_(), 6, limpas, 'DATAS ESPECIAIS', ['datas_especiais'], []);
  }

  return { sucesso: false, mensagem: 'Cadastro desconhecido.' };
}

function gravarCadastro_(ctx, aba, colunas, linhas, nome, caches, avisos) {
  return comTrava_(function () {
    gravarPorChave_(aba, colunas, function () { return true; }, linhas);
    SpreadsheetApp.flush();
    var cache = CacheService.getScriptCache();
    caches.forEach(function (c) { cache.remove(c + '_n'); });
    MEMO_USUARIOS_ = null;
    if (caches.indexOf('login_') !== -1) {
      // libera na hora quem acabou de ganhar ou perder acesso
      linhas.forEach(function (l) { cache.remove('login_' + normalizarUsuario_(l[0]).substring(0, 180) + '_n'); });
    }
    registrarAlteracao_(ctx.usuario, 'CADASTRO ' + nome, '', '', '', linhas.length + ' linha(s)');
    var r = getCadastros(gerarTokenSSO_(ctx.usuario));
    r.avisos = avisos;
    return r;
  });
}

// =====================================================================
// CONFERÊNCIAS (rodar no editor)
// =====================================================================
// Mostra quem tem perfil, em quais lojas, e o que está errado no cadastro.
function conferirCadastro() {
  var dados = abaUsuarios_().getDataRange().getValues();
  var lojas = lerLojas_();
  Logger.log(lojas.length + ' loja(s) ativa(s) · seções: ' + lerSecoes_().join(', '));
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0]) continue;
    var perfil = perfilPadrao_(dados[i][1]), aviso = [];
    if (!buscarUsuarioLogin_(dados[i][0])) aviso.push('não existe na aba LOGIN');
    if (PERFIS_VALIDOS.indexOf(perfil) === -1) aviso.push('perfil precisa ser ' + PERFIS_VALIDOS.join(', '));
    if (perfil === 'GERENTE' && !filtrarLojas_(lojas, dados[i][2]).length) aviso.push('nenhuma loja válida na coluna LOJAS');
    Logger.log((aviso.length ? 'ATENCAO: ' : 'OK: ') + dados[i][0] + ' · ' + perfil + (aviso.length ? ' · ' + aviso.join(' · ') : ''));
  }
}

// Rode no editor para conferir a venda de um mês e uma loja em cada fonte.
// Troque os dois valores abaixo antes de executar.
function conferirVendas() {
  var MES = '2026-10', LOJA = '1';
  var secoes = {};
  lerSecoes_().forEach(function (s) { secoes[chaveNome_(s)] = s; });
  fontesDeVenda_().forEach(function (fonte) {
    try {
      var base = abrirPlanilha_(fonte.planilha).getSheetByName(fonte.aba);
      if (!base) { Logger.log(fonte.nome + ": aba '" + fonte.aba + "' não encontrada"); return; }
      var datas = base.getRange(fonte.primeiraLinha, 3, base.getLastRow() - fonte.primeiraLinha + 1, 1).getValues();
      var ultimo = '';
      datas.forEach(function (l) { var d = dataDoDiaADia_(l[0]); if (d > ultimo && /^\d{4}-\d{2}-\d{2}$/.test(d)) ultimo = d; });
      var r = somarBase_(fonte, MES, secoes)[MES + '|' + LOJA];
      Logger.log(fonte.nome + ' (' + fonte.aba + ') · última data: ' + ultimo + ' · ' + (r
        ? Object.keys(r.dias).length + ' dia(s) · ' + JSON.stringify(r.secoes)
        : 'sem venda desta loja neste mês'));
    } catch (erro) {
      Logger.log(fonte.nome + ': não consegui ler (' + erro.message + ')');
    }
  });
  var mesRes = abaVendasMes_().getDataRange().getValues().filter(function (l) { return lerMes_(l[0]) === MES && idLoja_(l[1]) === LOJA; });
  Logger.log(ABA_VENDAS_MES + ' (o que o portal usa): ' + JSON.stringify(mesRes.map(function (l) { return [l[2], l[3], l[4] + ' dias', l[5], l[6]]; })));
  var gatilhos = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'atualizarVendas'; });
  Logger.log(gatilhos.length ? 'OK: Atualização de hora em hora ligada.' : 'ATENCAO: Atualização automática desligada: rode instalarAtualizacaoVendas.');
}

// Rode UMA vez para gerar uma chave SÓ se ainda não existir SSO_CHAVE nos outros portais.
function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}
