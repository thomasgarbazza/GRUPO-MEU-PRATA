/**
 * ORGANOGRAMA DAS LOJAS — Grupo Meu Prata
 * Projeto Apps Script da planilha "RH - ORGANOGRAMA" (Extensões > Apps Script).
 * Arquivos: Codigo.gs + Index.html
 *
 * Abas usadas:
 *   BASE             -> quadro completo por loja (LOJA, NUMERO, NOME, CARGO, SETOR, OBSERVAÇÃO)
 *   DADOS            -> liderança de todas as lojas (tem fórmulas: o site só LÊ, nunca escreve)
 *   OBS_GERENTE      -> observações dos gerentes (DATA/HORA, LOJA, GERENTE, OBSERVAÇÃO, RESOLVIDO?, RETORNO)
 *   LOGIN            -> quem entra no site: A LOGIN | B SENHA | C NÍVEL | D PERFIL | E LOJA (opcional). O site só LÊ esta aba.
 *   HISTORICO DE ACESSO -> cada entrada no site (criada automaticamente)
 *   CARGOS E SETORES -> desenho do organograma: CARGO | SETOR | LIGADO A | COMO | ORDEM | NOME NA CAIXA | SEMPRE MOSTRAR
 *   HISTORICO_FUNC   -> trajetória dos funcionários (entradas, saídas, mudanças de cargo)
 *
 * Perfis (coluna D da aba LOGIN):
 *   LOJA                      -> vê só a própria unidade. A unidade vem da coluna E ou do login
 *                                ("meuprata01" = Meu Prata 01, "escritorio" = ESCRITORIO)
 *   qualquer outro perfil      -> vê todas as unidades
 *   NÍVEL (coluna C) até NIVEL_MAX_EDICAO -> também edita o quadro e a estrutura dos cargos pelo site
 *
 * Entrada direta pelo Portal Grupo Meu Prata:
 *   Propriedades do script -> SSO_CHAVE (a MESMA chave do Portal).
 *   Usuário do Portal que for uma loja ("Meu Prata 08") entra como LOJA mesmo sem estar na aba LOGIN.
 *   Demais usuários precisam estar na aba LOGIN (a senha pode ficar vazia: entram só pelo Portal).
 *
 * Funções terminadas em "_" não podem ser chamadas pelo navegador.
 */

var ABA_BASE = 'BASE';
var ABA_DADOS = 'DADOS';
var ABA_OBS = 'OBS_GERENTE';
var ABA_ACESSO = 'LOGIN';
var ABA_HIST = 'HISTORICO_FUNC';
var ABA_CARGOS = 'CARGOS E SETORES';
var ABA_ACESSOS_LOG = 'HISTORICO DE ACESSO';

var CAB_OBS = ['DATA/HORA', 'LOJA', 'GERENTE', 'OBSERVAÇÃO', 'RESOLVIDO?', 'RETORNO'];
var CAB_ACESSO = ['LOGIN', 'SENHA', 'NÍVEL', 'PERFIL', 'LOJA', 'ÚLTIMO ACESSO'];
var CAB_HIST = ['DATA/HORA', 'USUÁRIO', 'LOJA', 'Nº', 'FUNCIONÁRIO', 'EVENTO', 'CARGO ANTERIOR', 'CARGO NOVO', 'MOTIVO'];

// Quem edita (quadro das lojas e estrutura dos cargos): NÍVEL da coluna C da aba LOGIN
// até este número (1 = Diretoria, 2 = Coordenação, 3...). Número menor = hierarquia maior, igual ao Portal.
var NIVEL_MAX_EDICAO = 3;
// Só vale para quem estiver sem nível na coluna C
var PERFIS_EDITAM = ['DIRETORIA', 'RH'];
var SESSAO_HORAS = 10;

// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
// Ficam na aba USUARIOS EXTERNOS da planilha central de login. Este projeto SÓ LÊ essa aba (nunca grava nela nem na LOGIN).
// O externo entra aqui se ATIVO = SIM e a coluna PROJETOS LIBERADOS tiver o ID deste projeto (trecho do link entre /s/ e /exec).
// Ele só CONSULTA. Exceção por pessoa, marcada pelo ADM no Portal de Links: se a coluna PROJETOS QUE ALTERAM (H)
// tiver o ID deste projeto, a pessoa também lança férias e afastamentos (nunca edita quadro nem aprova).
var PLANILHA_LOGIN_ID = '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y';
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
var ID_IMPLANTACAO = 'AKfycbzdA_as3uylsfiHLd0i7pHBZuB6fAthNTIkWRHEWK3jm7MoxxdxoJgPktxfcchbwK9U';
var EXTERNOS_CACHE_SEG = 300;

// NÍVEIS DE ACESSO POR PROJETO (usuários da aba LOGIN), definidos pelo ADM no Portal de Links.
// Aba ACESSOS PROJETOS da planilha central: USUÁRIO | PROJETO (ID entre /s/ e /exec) | NÍVEL | LOJA | ALTERADO EM | ALTERADO POR
// NÍVEL: LOJA (só a própria unidade) · CONSULTA (todas, sem alterar) · EDIÇÃO (edita o quadro) · ADM (tudo).
// Quem não tem linha para este projeto continua com a regra de sempre (HIERARQUIA / LISTA HIERARQUIA da aba LOGIN).
// Este projeto SÓ LÊ essa aba. Usuários externos não usam esta aba (continuam só consulta, com a exceção do Portal).
var ABA_NIVEIS = 'ACESSOS PROJETOS';   // memória rápida da lista de externos (5 min): desativar a pessoa vale em até 5 min
var SESSAO_DIAS_MANTER = 30;   // duração da sessão quando a pessoa marca "Manter conectado"

// Colunas da aba DADOS que são atualizadas a partir do quadro da loja
var DADOS_COLUNAS = [
  { col: 'Gerente', cargo: 'GERENTE' },
  { col: 'Sub Gerente', cargo: 'SUB.GERENTE' },
  { col: 'Conferente', cargo: 'CONFERENTE' },
  { col: 'Aux ADM', cargo: 'AUX. ADMINISTRATIVO' },
  { col: 'Enc de caixa', cargo: 'ENC. CAIXA' },
  { col: 'Enc Mercearia', cargo: 'ENC. MERC' },
  { col: 'Enc FLV', cargo: 'ENC. FLV' },
  { col: 'Enc Açougue', cargo: 'ENC. AÇOUGUE' },
  { col: 'Enc Padaria Atendimento', cargo: 'ENC. ATEND' },
  { col: 'Enc Padaria Produção', cargo: 'ENC.PRODUÇÃO' }
];

// =====================================================================
// WEB APP
// =====================================================================
function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');
  var p = (e && e.parameter) || {};
  var inicio = { loja: p.loja ? String(p.loja) : '' };
  // ?resumo=1 -> só o quadro "Aniversariantes e férias" (para uma caixa da tela inicial do Portal)
  // (o Portal acrescenta ?painel=1 sozinho em todo link que abre numa caixa da TELA INICIAL — vale igual a ?resumo=1)
  if (p.resumo === '1' || p.resumo === 'true' || p.painel === '1' || p.painel === 'true') inicio.resumo = true;
  // foto do usuário mandada pelo Portal (o Portal já lê a pasta de fotos): só aceita o código de um arquivo do Drive
  var idFotoPortal = String(p.foto || '').match(/[-\w]{25,}/);
  if (idFotoPortal) inicio.foto = 'https://lh3.googleusercontent.com/d/' + idFotoPortal[0] + '=w96';

  // Veio do Portal com ?token=... -> tenta entrar direto
  if (p.token) {
    try {
      var u = lerTokenPortal_(p.token);
      if (!u) throw new Error('o passe do Portal venceu ou a SSO_CHAVE deste projeto é diferente da do Portal.');
      var a = acessoPorUsuario_(u);
      if (!a) throw new Error('o usuário "' + u + '" não tem acesso ao organograma (cadastre na aba LOGIN).');
      inicio.sessao = abrirSessao_(a);
    } catch (err) {
      inicio.erro = 'Entrada pelo Portal não funcionou: ' + err.message;
    }
  }

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.inicioJson = JSON.stringify(inicio).replace(/</g, '\\u003c');
  var pagina = template.evaluate()
      .setTitle('Organograma - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// ÍCONE DA ABA DO NAVEGADOR (favicon) — o mesmo do Portal
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba o site por causa do ícone.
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

// =====================================================================
// LOGIN E SESSÃO
// =====================================================================
/** Login com usuário e senha da aba LOGIN. */
function entrar(login, senha, manter) {
  var a = normalizar_(login) === '__regras' ? null : lerAcessos_()[normalizar_(login)];
  if (a) {   // está na aba LOGIN: vale o da LOGIN (mesmo que o login também exista nos externos)
    if (!a.senha || !senhaConfere_(a.senha, senha)) throw new Error('Login ou senha inválidos.');
    if (!a.ativo) throw new Error('Este acesso está desativado.');
    return abrirSessao_(aplicarNivelProjeto_(a), manter === true);
  }
  // não está na LOGIN: procura nos usuários externos (senha sempre conferida pelo hash SHA-256)
  var ext = acessoExterno_(login);
  if (!ext || !hashConfere_(ext.senhaHash, senha)) throw new Error('Login ou senha inválidos.');
  return abrirSessao_(ext, manter === true);
}

/** Confere a sessão salva no navegador (ao recarregar a página). */
function conferirSessao(token) {
  var a = exigirSessao_(token);
  return descreverSessao_(a, token);
}

/** manter = true (caixinha "Manter conectado"): a sessão vale SESSAO_DIAS_MANTER dias em vez de SESSAO_HORAS horas */
function abrirSessao_(a, manter) {
  if (a.perfil === 'LOJA' && !a.loja) throw new Error('O acesso "' + a.login + '" é de loja, mas não achei a unidade (na aba LOGIN, o NOME precisa terminar com o número da loja, ex.: "- LJ01", ou crie uma coluna LOJA).');
  marcarUltimoAcesso_(a);
  return descreverSessao_(a, gerarToken_(a.login, getChaveSessao_(), manter ? SESSAO_DIAS_MANTER * 24 : SESSAO_HORAS));
}

function descreverSessao_(a, token) {
  return {
    token: token,
    login: a.login,
    nome: a.nome || a.login,
    perfil: a.perfilTexto || a.perfil,
    loja: a.loja,
    todas: a.perfil !== 'LOJA',
    podeEditar: podeEditar_(a),
    autQuadro: podeAutorizarQuadro_(a),            // pode criar posição nova (aumento de quadro)
    aprFerias: podeAprovarFerias_(a),              // aprova / recusa férias
    podeParam: podeAlterarParametros_(a),          // altera a tela 🛠 Parâmetros
    feriasComAprovacao: feriasPrecisamAprovacao_(), // férias lançadas ficam pendentes até alguém aprovar
    externo: !!a.externo,                           // usuário externo (criado no Portal de Links)
    externoLanca: !!a.externo && !!a.podeAlterar,   // externo liberado no Portal para lançar férias/afastamentos
    consulta: a.nivelProjeto === 'CONSULTA',        // nível CONSULTA (definido no Portal): vê todas, não altera nada
    // círculo do usuário: 1º a coluna FOTO da aba LOGIN (link do Drive); senão procura na pasta de fotos pelo nome; senão, iniciais
    foto: a.fotoId ? 'https://lh3.googleusercontent.com/d/' + a.fotoId + '=w96' : fotoDoUsuario_(a.nome || String(a.login).split('@')[0].replace(/[._]+/g, ' '))
  };
}

// =====================================================================
// FOTO DO USUÁRIO — mesma pasta de fotos do Portal Grupo Meu Prata.
// Cada arquivo tem o nome da pessoa ("THOMAS", "LUCAS H", "CLAUDIO E."): vale o 1º nome igual e,
// se o arquivo tiver mais partes, elas precisam ser o começo dos sobrenomes, na ordem.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// Na 1ª vez, rode testarFotos no editor para autorizar o acesso ao Drive.
// =====================================================================
var PASTA_FOTOS = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

function lerFotos_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('fotos_usuarios');
  if (salvo) return JSON.parse(salvo);
  var fotos = [];
  try {
    var arquivos = DriveApp.getFolderById(PASTA_FOTOS).getFiles();
    while (arquivos.hasNext()) {
      var arq = arquivos.next();
      if (arq.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normalizarNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId() });
    }
  } catch (erro) {
    Logger.log('Não consegui abrir a pasta de fotos: ' + erro.message);
    // guarda "sem fotos" por 30 min: sem isso, cada entrada esperava o erro do Drive de novo
    try { cache.put('fotos_usuarios', '[]', 1800); } catch (eC) {}
    return fotos;
  }
  cache.put('fotos_usuarios', JSON.stringify(fotos), 600);
  return fotos;
}

function normalizarNomeFoto_(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function fotoDoUsuario_(nome) {
  try {
    var fotos = lerFotos_(), pessoa = normalizarNomeFoto_(nome).split(' ');
    if (!pessoa[0]) return '';
    var melhor = '', tam = 0;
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
    if (!melhor) {   // só o 1º nome: aceita quando há UMA única foto com esse nome
      var mesmas = fotos.filter(function (f) { return f.chave.split(' ')[0] === pessoa[0]; });
      if (mesmas.length === 1) melhor = mesmas[0].id;
    }
    return melhor ? 'https://lh3.googleusercontent.com/d/' + melhor + '=w96' : '';
  } catch (e) {
    return '';
  }
}

/**
 * RODE NO EDITOR: mede quanto tempo leva cada parte da abertura do organograma
 * (sem memória rápida = como na 1ª abertura do dia). Resultado em "Registro de execução".
 */
function medirDesempenho() {
  var linhas = [], total = Date.now();
  var medir = function (nome, f) {
    var t0 = Date.now(), r;
    try { r = f(); } catch (e) { r = 'ERRO: ' + e.message; }
    linhas.push(('     ' + (Date.now() - t0)).slice(-6) + ' ms  ' + nome + (r !== undefined ? '  (' + r + ')' : ''));
    return r;
  };
  var cache = CacheService.getScriptCache();
  cache.removeAll(['acessos', 'central', 'lojas', 'fotos_usuarios']);
  LOJAS_MEMO_ = null;
  medir('Aba LOGIN', function () { return Object.keys(lerAcessos_()).length - 1 + ' usuários'; });
  medir('Usuários externos (planilha central)', function () { return Object.keys(lerExternos_()).length + ' externos'; });
  medir('Lista de lojas', function () { return listarLojas_().length + ' unidades'; });
  medir('Fotos (pasta do Drive)', function () { return lerFotos_().length + ' fotos'; });
  var base = aba_(ABA_BASE);
  medir('BASE — valores exibidos', function () { var m = base.getDataRange().getDisplayValues(); return m.length + ' linhas x ' + m[0].length + ' colunas'; });
  medir('BASE — valores', function () { return base.getDataRange().getValues().length + ' linhas'; });
  medir('DADOS', function () { return aba_(ABA_DADOS).getDataRange().getDisplayValues().length + ' linhas'; });
  medir('CARGOS E SETORES', function () { return lerAbaCargos_().length + ' linhas'; });
  medir('OBS_GERENTE (pendentes)', function () { return obsPendentes_().length + ' pendentes'; });
  medir('PARAMETROS', function () { lerParametros_(); return 'ok'; });
  medir('Conferência do aviso prévio', function () { return baixarAvisosVencidos_() + ' saída(s)'; });
  medir('Conferência do histórico de ausências', function () { return sincronizarHistAus_() + ' registro(s) novos'; });
  limparCacheOrganograma_();
  var acessos = lerAcessos_(), editor = null;
  Object.keys(acessos).some(function (k) { var a = acessos[k]; if (k !== '__regras' && a.ativo && podeEditar_(a)) { editor = a; return true; } return false; });
  if (editor) {
    medir('Organograma completo (1ª vez)', function () { return Math.round(JSON.stringify(montarOrganograma_(editor)).length / 1024) + ' KB enviados'; });
    medir('Organograma completo (2ª vez, com memória rápida)', function () { return Math.round(JSON.stringify(montarOrganograma_(editor)).length / 1024) + ' KB enviados'; });
    medir('Conferir o passe + organograma (como cada atualização da tela)', function () { acessoPorUsuario_(editor.login); return Math.round(JSON.stringify(montarOrganograma_(editor)).length / 1024) + ' KB'; });
  }
  linhas.push(('     ' + (Date.now() - total)).slice(-6) + ' ms  TOTAL');
  Logger.log('Tempos do organograma:\n' + linhas.join('\n'));
}

/** Rode no editor uma vez: autoriza o acesso ao Drive e mostra quantas fotos achou. */
function testarFotos() {
  CacheService.getScriptCache().remove('fotos_usuarios');
  var fotos = lerFotos_();
  Logger.log(fotos.length + ' foto(s) na pasta: ' + fotos.map(function (f) { return f.chave; }).join(', '));
}

function podeEditar_(a) {
  if (a.externo) return false;   // externo nunca edita, mesmo que alguém escreva algo na planilha
  if (a.nivelProjeto) return a.nivelProjeto === 'EDICAO' || a.nivelProjeto === 'ADM';   // nível definido no Portal
  if (a.perfil === 'LOJA') return false;
  if (PERFIS_EDITAM.indexOf(a.perfil) >= 0) return true;
  var n = parseInt(a.nivel, 10);
  return !isNaN(n) && n <= NIVEL_MAX_EDICAO;
}

/** Valida o token de sessão e devolve o acesso atualizado (desativar na planilha corta na hora). */
function exigirSessao_(token) {
  var d = lerToken_(token, getChaveSessao_());
  if (!d) throw new Error('SESSAO: sua sessão expirou. Entre novamente.');
  var a = acessoPorUsuario_(d.u);
  if (!a) throw new Error('SESSAO: acesso removido. Entre novamente.');
  return a;
}

function exigirEditor_(token) {
  var a = exigirSessao_(token);
  if (!podeEditar_(a)) throw new Error('Seu nível de acesso não permite editar.');
  return a;
}

/**
 * Permissões da aba LOGIN (colunas AUTORIZA QUADRO e APROVA FÉRIAS, marcadas com SIM):
 * - enquanto ninguém estiver marcado, vale como antes (quem edita pode aumentar o quadro; férias entram sem aprovação);
 * - depois que alguém é marcado, só os marcados autorizam aumento de quadro / aprovam férias.
 */
function regrasAcesso_() { return lerAcessos_().__regras || { autQuadro: false, aprFerias: false }; }
function podeAutorizarQuadro_(a) { if (a.externo) return false; return regrasAcesso_().autQuadro ? !!a.autQuadro : podeEditar_(a); }
function feriasPrecisamAprovacao_() { return !!regrasAcesso_().aprFerias; }
function podeAprovarFerias_(a) { return !a.externo && feriasPrecisamAprovacao_() && !!a.aprFerias; }

/**
 * Externos só consultam. Única exceção: lançar férias e afastamentos ('AUSENCIAS'), quando o ADM marcou
 * a pessoa para este projeto no Portal de Links (coluna PROJETOS QUE ALTERAM). Qualquer outra alteração é recusada.
 */
function exigirAlteracao_(a, acao) {
  if (a && a.nivelProjeto === 'CONSULTA') throw new Error('Seu acesso é de consulta: não é possível alterar dados.');
  if (!a || !a.externo) return;
  if (acao === 'AUSENCIAS' && a.podeAlterar) return;
  throw new Error('Seu acesso é de consulta: não é possível alterar dados.');
}

function podeVerLoja_(a, loja) {
  return a.perfil !== 'LOJA' || chave_(a.loja) === chave_(loja);
}

/**
 * Aba LOGIN -> { loginNormalizado: {login, nome, senha, nivel, perfil, loja, ativo, linha} } (guardada 60 s)
 * As colunas são achadas pelo NOME DO CABEÇALHO (a ordem pode mudar à vontade):
 *   USUARIOS | SENHA | NOME | CPF/CNPJ | HIERARQUIA (número) | LISTA HIERARQUIA (ESCRITORIO, LOJA…) | LOJA (opcional)
 * Sem cabeçalho, vale a ordem antiga: A login | B senha | C nível | D perfil | E loja.
 * A senha pode estar escrita normal ou embaralhada (SHA-256, como o Portal grava).
 * Para bloquear alguém: LISTA HIERARQUIA = BLOQUEADO (ou apague a linha).
 */
function lerAcessos_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('acessos');
  if (salvo) return JSON.parse(salvo);
  var sh = aba_(ABA_ACESSO);
  var mapa = {};
  if (sh && sh.getLastRow() > 0) {
    var m = sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), 5)).getValues();
    var h = m[0].map(chave_);
    function col(nomes) { for (var i = 0; i < nomes.length; i++) { var j = h.indexOf(nomes[i]); if (j >= 0) return j; } return -1; }
    var c = { login: col(['USUARIOS', 'USUARIO', 'LOGIN', 'EMAIL']), senha: col(['SENHA']), nome: col(['NOME']),
              nivel: col(['HIERARQUIA', 'NIVEL']), perfil: col(['LISTAHIERARQUIA', 'PERFIL']), loja: col(['LOJA', 'UNIDADE']),
              autQuadro: col(['AUTORIZAQUADRO', 'AUTORIZAAUMENTODEQUADRO']), aprFerias: col(['APROVAFERIAS', 'APROVACAODEFERIAS']), foto: col(['FOTO', 'LINKFOTO', 'FOTOLINK']) };
    var temCab = c.login >= 0 && c.senha >= 0;
    // cria (só o cabeçalho) as colunas de permissão, se ainda não existirem: AUTORIZA QUADRO | APROVA FÉRIAS
    if (temCab && (c.autQuadro < 0 || c.aprFerias < 0 || c.foto < 0)) {
      try {
        var novas = [];
        if (c.autQuadro < 0) novas.push('AUTORIZA QUADRO');
        if (c.aprFerias < 0) novas.push('APROVA FÉRIAS');
        if (c.foto < 0) novas.push('FOTO');   // link do Drive da foto da pessoa (opcional)
        var ultC = sh.getLastColumn();
        if (sh.getMaxColumns() < ultC + novas.length) sh.insertColumnsAfter(sh.getMaxColumns(), ultC + novas.length - sh.getMaxColumns());
        sh.getRange(1, ultC + 1, 1, novas.length).setValues([novas]).setFontWeight('bold');
      } catch (eCol) {}
    }
    var marcado = function (v) { return /^(S|SIM|X|TRUE|VERDADEIRO|1|OK)$/.test(chave_(v)); };
    var regras = { autQuadro: false, aprFerias: false };
    if (!temCab) c = { login: 0, senha: 1, nome: -1, nivel: 2, perfil: 3, loja: 4, autQuadro: -1, aprFerias: -1, foto: -1 };
    m.forEach(function (r, i) {
      if (temCab && i === 0) return;
      var login = String(r[c.login]).trim();
      if (!login) return;
      var txt = function (j) { return j >= 0 && !(r[j] instanceof Date) ? String(r[j]).trim() : ''; };
      var perfil = chave_(txt(c.perfil)) || 'LOJA';
      var nome = txt(c.nome);
      // unidade: coluna LOJA (se for nome de unidade) ou, para perfil LOJA, tirada do nome ("… - LJ01") ou do login ("LOJA1.…")
      var loja = lojaPorNome_(txt(c.loja));
      if (perfil === 'LOJA' && !loja) loja = lojaPorNome_(login) || lojaPorNumero_(nome.match(/LJ\s*0*(\d+)/i)) || lojaPorNumero_(login.match(/^LOJA\s*0*(\d+)/i));
      mapa[normalizar_(login)] = {
        login: login,
        nome: nome,
        senha: txt(c.senha),
        nivel: txt(c.nivel),
        perfil: perfil,
        perfilTexto: txt(c.perfil) || 'LOJA',
        loja: loja,
        autQuadro: c.autQuadro >= 0 && marcado(r[c.autQuadro]),
        aprFerias: c.aprFerias >= 0 && marcado(r[c.aprFerias]),
        fotoId: c.foto >= 0 ? ((String(r[c.foto] || '').match(/[-\w]{25,}/) || [''])[0]) : '',   // ID tirado do link do Drive
        ativo: ['BLOQUEADO', 'INATIVO', 'SEMACESSO', 'DESLIGADO'].indexOf(perfil) < 0,
        linha: i + 1
      };
      if (mapa[normalizar_(login)].autQuadro) regras.autQuadro = true;
      if (mapa[normalizar_(login)].aprFerias) regras.aprFerias = true;
    });
    mapa.__regras = regras;   // true = existe alguém marcado na coluna (aí a regra passa a valer)
  }
  cache.put('acessos', JSON.stringify(mapa), 300);   // 5 min (igual aos usuários externos)
  return mapa;
}

/** Senha digitada confere com a da planilha (texto normal ou SHA-256 em hexadecimal). */
function senhaConfere_(guardada, digitada) {
  guardada = String(guardada || '').trim();
  digitada = String(digitada || '');
  if (!guardada) return false;
  // senha guardada em texto normal (sem hash): compara o texto
  if (!/^[0-9a-f]{64}$/i.test(guardada)) return guardada === digitada.trim();
  // senha guardada como hash: SÓ vale a senha que gera esse hash (colar o próprio hash nunca entra)
  var hex = function (s) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  };
  var g = guardada.toLowerCase();
  return hex(digitada) === g || hex(digitada.trim()) === g;
}

/** Número da loja (resultado de um match) -> nome da unidade como está na BASE/DADOS ("Meu Prata 01") */
function lojaPorNumero_(match) {
  if (!match) return '';
  var n = parseInt(match[1], 10), lojas = listarLojas_();
  for (var i = 0; i < lojas.length; i++) if (numLoja_(lojas[i]) === n) return lojas[i];
  return '';
}

/** Usuário (do login ou do Portal) -> acesso. Lojas do Portal entram como LOJA automaticamente. */
function acessoPorUsuario_(usuario) {
  var todos = lerAcessos_();
  var a = todos[normalizar_(usuario)];
  if (!a) {   // o Portal pode mandar o NOME em vez do e-mail
    var alvo = normalizar_(usuario);
    Object.keys(todos).some(function (k) { if (k !== '__regras' && todos[k].nome && normalizar_(todos[k].nome) === alvo) { a = todos[k]; return true; } return false; });
  }
  if (a) return a.ativo ? aplicarNivelProjeto_(a) : null;   // nível deste projeto definido no Portal (se houver)
  var ext = acessoExterno_(usuario);   // não está na LOGIN: usuário externo liberado para este projeto?
  if (ext) return ext;
  var loja = lojaPorNome_(usuario);
  if (loja) return { login: String(usuario).trim(), senha: '', perfil: 'LOJA', loja: loja, ativo: true, linha: 0 };
  return null;
}

// ---------- USUÁRIOS EXTERNOS (somente leitura) ----------
/** ID deste projeto: a constante ID_IMPLANTACAO; sem ela, o link do web app como reserva. */
function idDesteProjeto_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO;
  try {
    var m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

/**
 * Aba USUARIOS EXTERNOS da planilha central -> { loginNormalizado: {login, nome, senha, ativo, projetos[]} }.
 * Lida uma vez e guardada EXTERNOS_CACHE_SEG segundos. Se a aba não existir ou a planilha estiver fora do ar,
 * devolve vazio e o projeto continua normal para os usuários da LOGIN.
 */
function lerExternos_() { return lerCentral_().externos; }
/** Níveis deste projeto: { loginNormalizado: {nivel: 'LOJA'|'CONSULTA'|'EDICAO'|'ADM', loja} } */
function lerNiveis_() { return lerCentral_().niveis; }

/** "Escritório edição" / "EDITAR" / "administrador"… -> nível padronizado ('' = não reconhecido) */
function nivelPadrao_(v) {
  var k = chave_(v).replace(/^ESCRITORIO/, '');
  if (/^(ADM|ADMIN|ADMINISTRADOR|ADMINISTRACAO)$/.test(k)) return 'ADM';
  if (/^(EDICAO|EDITAR|EDITOR|EDITA)$/.test(k)) return 'EDICAO';
  if (/^(CONSULTA|CONSULTAR|LEITURA|VER)$/.test(k)) return 'CONSULTA';
  if (/^(LOJA|UNIDADE)$/.test(k)) return 'LOJA';
  return '';
}

/**
 * Planilha central de login (aberta no máximo uma vez a cada 5 min): usuários externos + níveis deste projeto.
 * Se a planilha ou as abas não existirem, devolve vazio e o projeto segue com a regra de sempre.
 */
function lerCentral_() {
  var cache = CacheService.getScriptCache(), salvo = cache.get('central');
  if (salvo) return JSON.parse(salvo);
  var mapa = {}, niveis = {}, ok = false;
  try {
    var ssCentral = SpreadsheetApp.openById(PLANILHA_LOGIN_ID);
    // níveis por projeto (só as linhas deste projeto)
    try {
      var shN = ssCentral.getSheetByName(ABA_NIVEIS), idProj = idDesteProjeto_();
      if (shN && shN.getLastRow() > 1 && idProj) {
        var mN = shN.getDataRange().getValues(), hN = mN[0].map(chave_);
        var colN = function (nomes, padrao) { for (var i = 0; i < nomes.length; i++) { var j = hN.indexOf(nomes[i]); if (j >= 0) return j; } return padrao; };
        var cN = { usuario: colN(['USUARIO', 'USUARIOS', 'LOGIN'], 0), projeto: colN(['PROJETO', 'PROJETOID', 'IDPROJETO'], 1),
                   nivel: colN(['NIVEL', 'NIVELDEACESSO', 'ACESSO'], 2), loja: colN(['LOJA', 'UNIDADE'], 3) };
        for (var r = 1; r < mN.length; r++) {
          if (String(mN[r][cN.projeto] || '').trim() !== idProj) continue;
          var nv = nivelPadrao_(mN[r][cN.nivel]), u = normalizar_(mN[r][cN.usuario]);
          if (u && nv) niveis[u] = { nivel: nv, loja: String(mN[r][cN.loja] || '').trim() };
        }
      }
    } catch (eN) { Logger.log('Níveis por projeto: não consegui ler a aba ' + ABA_NIVEIS + ' (' + eN.message + ').'); }
    var sh = ssCentral.getSheetByName(ABA_EXTERNOS);
    if (sh && sh.getLastRow() > 1) {
      var m = sh.getDataRange().getValues(), h = m[0].map(chave_);
      var col = function (nomes, padrao) { for (var i = 0; i < nomes.length; i++) { var j = h.indexOf(nomes[i]); if (j >= 0) return j; } return padrao; };
      var c = { login: col(['USUARIO', 'USUARIOS', 'LOGIN'], 0), senha: col(['SENHA'], 1), nome: col(['NOME'], 2),
                ativo: col(['ATIVO'], 3), projetos: col(['PROJETOSLIBERADOS', 'PROJETOS'], 6),
                altera: col(['PROJETOSQUEALTERAM', 'PROJETOSALTERAM', 'PROJETOSQUEPODEALTERAR', 'PODEALTERAR'], -1) };
      for (var i = 1; i < m.length; i++) {
        var login = String(m[i][c.login] || '').trim();
        if (!login) continue;
        mapa[normalizar_(login)] = {
          login: login,
          nome: String(m[i][c.nome] || '').trim(),
          senha: String(m[i][c.senha] || '').trim().toLowerCase(),
          ativo: /^(SIM|S|TRUE|VERDADEIRO|ATIVO)$/.test(chave_(m[i][c.ativo])),
          projetos: String(m[i][c.projetos] || '').split(/[\s,;]+/).filter(String),
          altera: c.altera >= 0 ? String(m[i][c.altera] || '').split(/[\s,;]+/).filter(String) : []
        };
      }
    }
    ok = true;
  } catch (e) {
    Logger.log('Usuários externos: não consegui ler a aba ' + ABA_EXTERNOS + ' da planilha central (' + e.message + ').');
  }
  // planilha fora do ar: guarda o "vazio" só 1 min, para tentar de novo logo
  var central = { externos: mapa, niveis: niveis };
  try { cache.put('central', JSON.stringify(central), ok ? EXTERNOS_CACHE_SEG : 60); } catch (eC) {}
  return central;
}

/**
 * Aplica o nível deste projeto (definido no Portal) a um usuário da aba LOGIN. Sem nível definido: regra de sempre.
 * Devolve uma cópia (o mapa da LOGIN guardado na memória não é alterado).
 */
function aplicarNivelProjeto_(a) {
  if (!a || a.externo) return a;
  var n = lerNiveis_()[normalizar_(a.login)];
  if (!n) return a;
  var b = {}; Object.keys(a).forEach(function (k) { b[k] = a[k]; });
  b.nivelProjeto = n.nivel;
  if (n.nivel === 'LOJA') {
    b.perfil = 'LOJA'; b.perfilTexto = 'LOJA';
    b.loja = lojaPorNome_(n.loja) || lojaPorNumero_(String(n.loja).match(/(\d+)/)) || (a.perfil === 'LOJA' ? a.loja : '');
  } else {
    if (b.perfil === 'LOJA') b.perfil = 'ESCRITORIO';
    b.loja = '';
    b.perfilTexto = { CONSULTA: 'CONSULTA', EDICAO: 'EDIÇÃO', ADM: 'ADM' }[n.nivel];
  }
  if (n.nivel === 'ADM') { b.autQuadro = true; b.aprFerias = true; }   // ADM pode tudo
  return b;
}

/** Diz se o externo entra neste projeto e por quê. */
function situacaoExterno_(x) {
  if (!x) return { entra: false, motivo: 'não está na aba ' + ABA_EXTERNOS };
  if (!x.ativo) return { entra: false, motivo: 'ATIVO não está como SIM' };
  var id = idDesteProjeto_();
  if (!id) return { entra: false, motivo: 'não consegui saber o ID deste projeto (preencha ID_IMPLANTACAO no código)' };
  if (x.projetos.indexOf(id) < 0) return { entra: false, motivo: 'PROJETOS LIBERADOS não tem o ID deste projeto' };
  return { entra: true, motivo: 'ativo e com este projeto liberado' };
}

/** Usuário externo liberado -> acesso de consulta (todas as unidades). Nunca ADM, nunca editor. */
function acessoExterno_(usuario) {
  var k = normalizar_(usuario);
  if (!k || k === '__regras') return null;
  var x = lerExternos_()[k];
  if (!x || !situacaoExterno_(x).entra) return null;
  return { login: x.login, nome: x.nome, senha: '', senhaHash: x.senha, nivel: '', perfil: 'EXTERNO', perfilTexto: 'EXTERNO',
           loja: '', autQuadro: false, aprFerias: false, fotoId: '', ativo: true, externo: true, linha: 0,
           podeAlterar: x.altera.indexOf(idDesteProjeto_()) >= 0 };   // marcado pelo ADM no Portal (coluna PROJETOS QUE ALTERAM)
}

/** Senha do externo: só o hash SHA-256 (64 caracteres) da senha aparada. Texto puro nunca vale. */
function hashConfere_(hash, digitada) {
  hash = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return false;
  var hex = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(digitada || '').trim(), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  return hex === hash;
}

/**
 * RODE NO EDITOR: lista os usuários externos e diz, para cada um, se entra ou não neste projeto e por quê.
 * (Lê a planilha na hora, sem a memória rápida. Não mostra senhas.)
 */
function listarExternos() {
  CacheService.getScriptCache().remove('central');
  var mapa = lerExternos_(), chaves = Object.keys(mapa), logins = lerAcessos_();
  Logger.log('ID deste projeto: ' + (idDesteProjeto_() || '(não encontrado)'));
  var idProj = idDesteProjeto_();
  if (!chaves.length) { Logger.log('Nenhum usuário externo encontrado (a aba ' + ABA_EXTERNOS + ' não existe, está vazia ou a planilha central não abriu).'); return; }
  chaves.forEach(function (k) {
    var x = mapa[k], s = situacaoExterno_(x);
    var naLogin = logins[k] && k !== '__regras';
    Logger.log((naLogin ? '⚠ ' : (s.entra ? '✔ ' : '✖ ')) + x.login + (x.nome ? ' (' + x.nome + ')' : '') + ' — ' +
      (naLogin ? 'também está na aba LOGIN: vale o cadastro da LOGIN' : (s.entra ? 'ENTRA: ' : 'NÃO ENTRA: ') + s.motivo +
        (s.entra ? (x.altera.indexOf(idProj) >= 0 ? ' · pode lançar férias e afastamentos' : ' · só consulta') : '')));
  });
}

/**
 * RODE NO EDITOR: mostra o nível de cada usuário da aba LOGIN neste projeto
 * (o definido no Portal, na aba ACESSOS PROJETOS, ou "regra de sempre" quando não há).
 */
function listarNiveis() {
  CacheService.getScriptCache().removeAll(['central', 'acessos']);
  var logins = lerAcessos_(), niveis = lerNiveis_(), definidos = 0;
  Logger.log('ID deste projeto: ' + (idDesteProjeto_() || '(não encontrado)'));
  Object.keys(logins).forEach(function (k) {
    if (k === '__regras') return;
    var a = aplicarNivelProjeto_(logins[k]), n = niveis[k];
    if (n) definidos++;
    var oQue = !a.ativo ? 'bloqueado na LOGIN' : a.perfil === 'LOJA' ? 'LOJA — só ' + (a.loja || '(unidade não encontrada!)') :
      (a.nivelProjeto === 'CONSULTA' ? 'CONSULTA — todas, sem alterar' : podeEditar_(a) ? (a.nivelProjeto === 'ADM' ? 'ADM — tudo' : 'EDIÇÃO — edita o quadro') : 'todas as unidades');
    Logger.log((n ? '● ' : '○ ') + a.login + ' — ' + oQue + (n ? '' : '  (regra de sempre)'));
  });
  Object.keys(niveis).forEach(function (k) { if (!logins[k]) Logger.log('⚠ ' + k + ' tem nível na aba ' + ABA_NIVEIS + ', mas não está na aba LOGIN (não vale aqui)'); });
  Logger.log(definidos + ' usuário(s) com nível definido no Portal.');
}

/** "Meu Prata 08" / "meuprata8" / "escritorio" -> nome da unidade como está na BASE/DADOS */
function lojaPorNome_(nome) {
  var lojas = listarLojas_();
  var exato = chave_(nome);
  for (var j = 0; j < lojas.length; j++) if (chave_(lojas[j]) === exato) return lojas[j];
  var alvo = exato.replace(/(\D)0+(\d)/, '$1$2');
  if (!/^(MEUPRATA|REDEFRUTI)\d+$/.test(alvo)) return '';
  for (var i = 0; i < lojas.length; i++) {
    if (chave_(lojas[i]).replace(/(\D)0+(\d)/, '$1$2') === alvo) return lojas[i];
  }
  return '';
}

/** Registra cada entrada na aba HISTORICO DE ACESSO (a aba LOGIN não é alterada pelo site). */
function marcarUltimoAcesso_(a) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = aba_(ABA_ACESSOS_LOG);
    if (!sh) {
      sh = ss.insertSheet(ABA_ACESSOS_LOG);
      sh.getRange(1, 1, 1, 5).setValues([['USUÁRIO', 'DATA', 'HORA', 'PERFIL', 'UNIDADE']]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    var agora = new Date(), tz = Session.getScriptTimeZone();
    sh.appendRow([quem_(a), Utilities.formatDate(agora, tz, 'dd/MM/yyyy'), Utilities.formatDate(agora, tz, 'HH:mm:ss'),
                  a.perfilTexto || a.perfil, a.loja || '']);
  } catch (e) {}
}

// ---------- tokens assinados ----------
function getChaveSessao_() {
  var props = PropertiesService.getScriptProperties();
  var chave = props.getProperty('SESSAO_CHAVE');
  if (!chave) {
    chave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('SESSAO_CHAVE', chave);
  }
  return chave;
}

function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarToken_(usuario, chave, horas) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + horas * 3600 * 1000 });
  var b64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return b64 + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(b64, chave));
}

function lerToken_(token, chave) {
  try {
    var p = String(token || '').split('.');
    if (p.length !== 2) return null;
    if (Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p[0], chave)) !== p[1]) return null;
    var d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.exp || Date.now() > d.exp) return null;
    return d;
  } catch (e) {
    return null;
  }
}

/** Passe do Portal (mesmo formato do Portal Grupo Meu Prata) -> nome do usuário */
function lerTokenPortal_(token) {
  var d = lerToken_(token, getChaveSSO_());
  return d ? d.u : null;
}

// =====================================================================
// ORGANOGRAMA
// =====================================================================
/**
 * BASE + DADOS. Perfil LOJA recebe só as linhas da própria loja.
 * lojaObs (opcional): já devolve junto as observações do gerente dessa unidade (economiza uma chamada).
 */
function getOrganograma(token, lojaObs) {
  var a = exigirSessao_(token);
  var res = montarOrganograma_(a);
  lojaObs = String(lojaObs || '').trim();
  if (lojaObs && podeVerLoja_(a, lojaObs)) { res.obsLoja = obsDaLoja_(lojaObs); res.obsLojaNome = lojaObs; }
  return res;
}

function montarOrganograma_(a) {
  // quem terminou o aviso sai do quadro antes de montar a tela (conferido no máximo a cada 10 min: deixa a abertura mais rápida)
  try {
    var cacheAv = CacheService.getScriptCache();
    if (!cacheAv.get('avisos_conferidos')) {
      cacheAv.put('avisos_conferidos', '1', 600);
      if (baixarAvisosVencidos_() > 0) limparCacheOrganograma_();   // alguém saiu do quadro: a leitura guardada ficou velha
    }
  } catch (eAviso) {}
  conferirHistAus_(false);   // histórico de férias/afastamentos sempre completo com o que está na BASE
  var comum = lerAbasOrganograma_();
  var mBase = comum.base, mDados = comum.dados;
  var feriasPend = podeAprovarFerias_(a) ? comum.feriasPend : [];
  var feriasEscr = comum.feriasEscr;
  if (a.perfil === 'LOJA') {
    var k = chave_(a.loja);
    var iL = mBase.length ? mBase[0].map(chave_).indexOf('LOJA') : -1;
    mBase = mBase.filter(function (r, i) { return i === 0 || chave_(r[iL]) === k; });
    var cab = linhaCabecalhoDados_(mDados);
    var jL = cab >= 0 ? mDados[cab].map(chave_).indexOf('LOJAS') : -1;
    var n = numLoja_(a.loja);
    mDados = mDados.filter(function (r, i) {
      if (i <= cab) return true;
      var l = String(r[jL] || '').trim();
      if (l) return chave_(l) === k;
      var m = r.join(' ').match(/loja\s*(\d+)/i);   // rodapé de observações: só as da própria loja
      return !!m && parseInt(m[1], 10) === n;
    });
  }
  return {
    base: mBase,
    dados: mDados,
    cargos: comum.cargos,
    pendentes: podeEditar_(a) ? comum.obsPend : [],
    parametros: comum.parametros,                        // aba PARAMETROS (ex.: dias da bolinha azul de férias)
    feriasPendentes: feriasPend,
    feriasEscritorio: feriasEscr,                        // férias do escritório (agora e próximos 30 dias): nome e setor                         // férias aguardando aprovação (só para quem aprova)   // chamados das lojas ainda não finalizados (só para quem responde)
    atualizado: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')
  };
}

/**
 * Leitura das abas do organograma (BASE, DADOS, CARGOS, OBS pendentes, PARAMETROS), igual para todos.
 * Fica guardada ORG_CACHE_SEG segundos na memória rápida do Google; qualquer gravação feita pelo site apaga
 * na hora (limparCacheOrganograma_). Quem recebe o quê (loja só a sua, pendências só para quem edita…)
 * continua sendo decidido DEPOIS, em montarOrganograma_, para cada pessoa.
 */
var ORG_CACHE_SEG = 300;   // 5 min; gravações feitas pelo site apagam na hora (mudança feita direto na planilha aparece em até 5 min)
function lerAbasOrganograma_() {
  var guardado = lerCacheGrande_('org');
  if (guardado) return guardado;
  var base = aba_(ABA_BASE), dados = aba_(ABA_DADOS);
  var mBase = base ? base.getDataRange().getDisplayValues() : [];
  var mDados = dados ? dados.getDataRange().getDisplayValues() : [];
  normalizarDatasBase_(base, mBase);   // datas sempre dd/mm/aaaa, seja qual for o formato da coluna
  var comum = { base: mBase, dados: mDados, cargos: lerAbaCargos_(), obsPend: obsPendentes_(), parametros: lerParametros_(),
                feriasPend: feriasPendentes_(mBase), feriasEscr: feriasEscritorio_(mBase) };
  guardarCacheGrande_('org', comum, ORG_CACHE_SEG);
  return comum;
}

// A memória rápida aceita até 100 KB por item: o organograma (~130 KB) é guardado em pedaços.
var PEDACO_CACHE = 40000;   // caracteres por pedaço (com folga para acentos)
function guardarCacheGrande_(chave, valor, seg) {
  try {
    var s = JSON.stringify(valor), n = Math.ceil(s.length / PEDACO_CACHE), itens = {};
    if (n > 60) return;   // grande demais: não guarda (lê da planilha)
    for (var i = 0; i < n; i++) itens[chave + '_' + i] = s.substr(i * PEDACO_CACHE, PEDACO_CACHE);
    var cache = CacheService.getScriptCache();
    cache.putAll(itens, seg);
    cache.put(chave + '_n', String(n), seg);   // por último: só vale quando todos os pedaços já estão lá
  } catch (e) {}
}
function lerCacheGrande_(chave) {
  try {
    var cache = CacheService.getScriptCache(), n = parseInt(cache.get(chave + '_n'), 10);
    if (!n) return null;
    var nomes = [];
    for (var i = 0; i < n; i++) nomes.push(chave + '_' + i);
    var partes = cache.getAll(nomes), s = '';
    for (var j = 0; j < n; j++) { if (partes[nomes[j]] == null) return null; s += partes[nomes[j]]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}
/** Apaga a leitura guardada do organograma (chamada depois de toda gravação feita pelo site). */
function limparCacheOrganograma_() {
  try { CacheService.getScriptCache().remove('org_n'); } catch (e) {}
}

var CAB_CARGOS = ['CARGO', 'SETOR', 'LIGADO A', 'COMO', 'ORDEM', 'NOME NA CAIXA', 'SEMPRE MOSTRAR', 'DESTAQUE'];
var COMO_VALIDOS = ['', 'RAMO', 'ABAIXO', 'COLADO', 'ESQUERDA', 'DIREITA'];

/**
 * Salva a estrutura dos cargos (tela ⚙ Estrutura do site) na aba CARGOS E SETORES.
 * linhas: [{cargo, setor, ligado, como, ordem, rotulo, sempre}]
 */
function salvarEstruturaGravar_(token, linhas) {
  var a = exigirEditor_(token);
  if (!linhas || !linhas.length) throw new Error('A estrutura não pode ficar vazia.');
  var vistos = {}, saida = [];
  linhas.forEach(function (l) {
    var cargo = String(l.cargo || '').trim().toUpperCase();
    if (!cargo) return;
    var k = chaveCargo_(cargo);
    if (vistos[k]) throw new Error('O cargo "' + cargo + '" aparece duas vezes.');
    vistos[k] = 1;
    var como = chave_(l.como);
    if (COMO_VALIDOS.indexOf(como) < 0) throw new Error('COMO inválido no cargo "' + cargo + '": ' + l.como);
    saida.push([
      cargo, String(l.setor || '').trim().toUpperCase(), String(l.ligado || '').trim().toUpperCase(),
      l.ligado ? (como || 'RAMO') : '', parseFloat(l.ordem) || 1, String(l.rotulo || '').trim().toUpperCase(),
      l.sempre ? 'SIM' : '',
      l.destaque ? 'SIM' : ''
    ]);
  });
  saida.forEach(function (r) {
    if (r[2] && !vistos[chaveCargo_(r[2])]) throw new Error('"' + r[0] + '" está ligado a "' + r[2] + '", que não está na lista.');
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = aba_(ABA_CARGOS) || ss.insertSheet(ABA_CARGOS);
    sh.clearContents();
    sh.getRange(1, 1, 1, CAB_CARGOS.length).setValues([CAB_CARGOS]).setFontWeight('bold');
    sh.getRange(2, 1, saida.length, CAB_CARGOS.length).setValues(saida);
    sh.setFrozenRows(1);
    sh.getRange(1, 9).setValue('Editado pelo site por ' + quem_(a) + ' em ' +
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'));
  } finally {
    lock.releaseLock();
  }
  return { ok: true, cargos: saida.length };
}

/** Aba CARGOS E SETORES (desenho do organograma), sem linhas vazias */
function lerAbaCargos_() {
  var sh = aba_(ABA_CARGOS);
  if (!sh || sh.getLastRow() < 1) return [];
  return sh.getDataRange().getDisplayValues().filter(function (r, i) { return i === 0 || String(r[0]).trim(); });
}

var LOJAS_MEMO_ = null;   // vale só durante esta execução (evita ler o cache a cada linha da aba LOGIN)
function listarLojas_() {
  if (LOJAS_MEMO_) return LOJAS_MEMO_;
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('lojas');
  if (salvo) return (LOJAS_MEMO_ = JSON.parse(salvo));
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var vistos = {}, lojas = [];
  function add(l) { l = String(l || '').trim(); if (l && !vistos[chave_(l)]) { vistos[chave_(l)] = 1; lojas.push(l); } }
  var dados = aba_(ABA_DADOS);
  if (dados) {
    var m = dados.getDataRange().getDisplayValues();
    var cab = linhaCabecalhoDados_(m);
    if (cab >= 0) {
      var j = m[cab].map(chave_).indexOf('LOJAS');
      for (var i = cab + 1; i < m.length; i++) if (/^(meu prata|rede fruti)/i.test(m[i][j])) add(m[i][j]);
    }
  }
  var base = aba_(ABA_BASE);
  if (base && base.getLastRow() > 1) {
    base.getRange(2, 1, base.getLastRow() - 1, 1).getDisplayValues().forEach(function (r) { add(r[0]); });
  }
  cache.put('lojas', JSON.stringify(lojas), 600);
  LOJAS_MEMO_ = lojas;
  return lojas;
}

function linhaCabecalhoDados_(m) {
  for (var i = 0; i < Math.min(m.length, 10); i++) {
    if (m[i].map(chave_).indexOf('LOJAS') >= 0) return i;
  }
  return -1;
}

// =====================================================================
// OBSERVAÇÕES DO GERENTE
// =====================================================================
function listarObsGerente(token, loja) {
  var a = exigirSessao_(token);
  if (!podeVerLoja_(a, loja)) throw new Error('Sem acesso a esta loja.');
  return obsDaLoja_(loja);
}

/** Observações do gerente de uma unidade (a conferência de acesso é feita por quem chama). */
function obsDaLoja_(loja) {
  var sh = abaObs_();
  var ult = ultimaLinhaComDados_(sh, 1);
  if (ult < 2) return [];
  var tz = Session.getScriptTimeZone();
  var alvo = chave_(loja);
  function fmt(v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'dd/MM/yyyy HH:mm') : String(v || ''); }
  return sh.getRange(2, 1, ult - 1, 8).getValues()
    .map(function (r, i) { r.linha = i + 2; return r; })
    .filter(function (r) { return chave_(r[1]) === alvo && String(r[3]).trim(); })
    .map(function (r) {
      return {
        linha: r.linha,
        data: fmt(r[0]),
        gerente: String(r[2]),
        obs: String(r[3]),
        resolvido: ehVerdadeiro_(r[4]),
        retorno: String(r[5] || '').trim(),
        respondidoPor: String(r[6] || '').trim(),
        dataResposta: fmt(r[7])
      };
    })
    .reverse();
}

/** Observações das lojas que ainda não foram finalizadas (RESOLVIDO? desmarcado), das mais antigas para as mais novas. */
function obsPendentes_() {
  try {
    var sh = aba_(ABA_OBS);
    if (!sh) return [];
    var ult = ultimaLinhaComDados_(sh, 1);
    if (ult < 2) return [];
    var tz = Session.getScriptTimeZone(), agora = new Date();
    return sh.getRange(2, 1, ult - 1, 8).getValues()
      .filter(function (r) { return String(r[1]).trim() && String(r[3]).trim() && !ehVerdadeiro_(r[4]); })
      .map(function (r) {
        var d = r[0] instanceof Date ? r[0] : null;
        return { loja: String(r[1]).trim(), gerente: String(r[2]), obs: String(r[3]), respondida: !!String(r[5] || '').trim(),
                 data: d ? Utilities.formatDate(d, tz, 'dd/MM/yyyy HH:mm') : String(r[0] || ''),
                 dias: d ? Math.max(0, Math.floor((agora - d) / 86400000)) : 0 };
      });
  } catch (e) { return []; }
}

/**
 * Resposta / finalização de uma observação do gerente — ESCRITORIO+ RH para cima (NÍVEL até NIVEL_MAX_EDICAO).
 * Escreve apenas nas colunas E (RESOLVIDO?), F (RETORNO), G (RESPONDIDO POR) e H (DATA RESPOSTA) daquela linha.
 * d: { linha, loja, obs (conferência), retorno, resolvido (true/false/undefined = não muda) }
 */
function responderObsGerenteGravar_(token, d) {
  var a = exigirSessao_(token);
  exigirAlteracao_(a, 'OBS');
  if (!podeEditar_(a)) throw new Error('Somente ESCRITORIO+ RH para cima pode responder ou finalizar observações.');
  var linha = parseInt(d && d.linha, 10);
  if (!linha || linha < 2) throw new Error('Observação não encontrada.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = abaObs_();
    var atual = sh.getRange(linha, 1, 1, 6).getValues()[0];
    // confere se a linha ainda é a mesma observação (alguém pode ter apagado/movido linhas)
    if (chave_(atual[1]) !== chave_(d.loja) || String(atual[3]).trim() !== String(d.obs || '').trim()) {
      throw new Error('A observação mudou de lugar na planilha. Atualize a página e tente de novo.');
    }
    if (String(sh.getRange(1, 7).getValue()).trim() === '') sh.getRange(1, 7, 1, 2).setValues([['RESPONDIDO POR', 'DATA RESPOSTA']]).setFontWeight('bold');

    var retorno = String(d.retorno == null ? atual[5] : d.retorno).trim().slice(0, 2000);
    sh.getRange(linha, 6).setValue(retorno);
    if (d.resolvido === true || d.resolvido === false) sh.getRange(linha, 5).setValue(d.resolvido);
    sh.getRange(linha, 7, 1, 2).setValues([[quem_(a), new Date()]]);
    sh.getRange(linha, 8).setNumberFormat('dd/MM/yyyy HH:mm');
  } finally {
    lock.releaseLock();
  }
  return true;
}

function salvarObsGerenteGravar_(token, d) {
  var a = exigirSessao_(token);
  exigirAlteracao_(a, 'OBS');
  var loja = String(d && d.loja || '').trim();
  var gerente = String(d && d.gerente || '').trim().slice(0, 100);
  var obs = String(d && d.obs || '').trim().slice(0, 2000);
  if (!loja || !gerente || !obs) throw new Error('Preencha o nome e a observação.');
  if (!podeVerLoja_(a, loja)) throw new Error('Sem acesso a esta loja.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = abaObs_();
    // Se a coluna RESOLVIDO? tiver caixas de seleção até o fim, appendRow iria para o fim da aba:
    // grava na 1ª linha com a coluna A vazia
    var linha = ultimaLinhaComDados_(sh, 1) + 1;
    sh.getRange(linha, 1, 1, 4).setValues([[new Date(), loja, gerente, obs]]);
    var chk = sh.getRange(linha, 5);
    if (chk.getDataValidation() == null) chk.insertCheckboxes();
  } finally {
    lock.releaseLock();
  }
  return true;
}

function abaObs_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = aba_(ABA_OBS);
  if (!sh) {
    sh = ss.insertSheet(ABA_OBS);
    sh.getRange(1, 1, 1, CAB_OBS.length).setValues([CAB_OBS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  return sh;
}

// =====================================================================
// EDIÇÃO DO QUADRO (RH / ESCRITÓRIO)
// =====================================================================
/** Linhas da loja na BASE para o editor, mais a lista de cargos. */
function getQuadroEdicao(token, loja) {
  exigirEditor_(token);
  var sh = aba_(ABA_BASE);
  var m = sh.getDataRange().getDisplayValues();
  var v = sh.getDataRange().getValues();
  var c = colunasBase_(m[0]);
  var k = chave_(loja);
  var linhas = [], obsUnidade = [];
  for (var i = 1; i < m.length; i++) {
    if (chave_(m[i][c.loja]) !== k) continue;
    linhas.push({
      orig: linhas.length,
      num: m[i][c.num], nome: m[i][c.nome], cargo: m[i][c.cargo],
      setor: c.setor >= 0 ? m[i][c.setor] : '',
      sit: c.sit >= 0 ? chave_(m[i][c.sit]) : '',
      sitIni: c.sitIni >= 0 ? dataIso_(v[i][c.sitIni]) : '',
      sitFim: c.sitFim >= 0 ? dataIso_(v[i][c.sitFim]) : '',
      sitMot: c.sitMot >= 0 ? String(m[i][c.sitMot]).trim() : '',
      adm: c.adm >= 0 ? dataIso_(v[i][c.adm]) : '',
      efet: c.efet >= 0 ? String(m[i][c.efet]).trim() : '',
      nasc: c.nasc >= 0 ? dataIso_(v[i][c.nasc]) : ''
    });
    // OBSERVAÇÃO é da unidade (situações de quem não está no organograma), não da pessoa da linha
    if (c.obs >= 0 && String(m[i][c.obs]).trim()) obsUnidade.push(String(m[i][c.obs]).trim());
  }
  return { loja: loja, linhas: linhas, obs: obsUnidade, cargos: listarCargos_(m, c), lojas: listarLojas_() };
}

/**
 * Salva o quadro da loja na BASE, registra a trajetória em HISTORICO_FUNC
 * (a aba DADOS não é alterada: ver ATUALIZAR_DADOS).
 * linhas: [{orig, num, nome, cargo, setor, obs}] — orig = posição original (null para linha nova)
 */
/**
 * Nome novo (ou alterado) precisa ter nome E sobrenome. Quem já está no quadro com o nome de antes não é cobrado.
 * Vagas e terceirizados ficam de fora. Partículas (DA, DE, DO, DAS, DOS, E) não contam como sobrenome.
 */
function exigirSobrenome_(nomeNovo, nomeAntes) {
  var k = chave_(nomeNovo);
  if (!k || k === 'VAGO' || /TERCEIRIZ/.test(k)) return;
  if (nomeAntes && k === chave_(nomeAntes)) return;
  var partes = String(nomeNovo).trim().toUpperCase().split(/\s+/).filter(function (p) {
    var limpo = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]/g, '');
    return limpo.length >= 2 && ['DA', 'DE', 'DO', 'DAS', 'DOS'].indexOf(limpo) < 0;
  });
  if (partes.length < 2) throw new Error('Informe nome e sobrenome de "' + String(nomeNovo).trim().toUpperCase() + '" (ex.: ' + (partes[0] || 'MARIA') + ' DA SILVA).');
}

function salvarQuadroLojaGravar_(token, loja, linhas, motivo, obsUnidade) {
  var a = exigirEditor_(token);
  loja = String(loja || '').trim();
  if (!loja) throw new Error('Loja não informada.');
  if (!linhas || !linhas.length) throw new Error('O quadro não pode ficar vazio.');
  motivo = String(motivo || '').trim().slice(0, 300);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    garantirColunasSituacao_(sh);
    garantirColunasContrato_(sh);
    var vals = sh.getDataRange().getValues();
    var head = vals[0], c = colunasBase_(head);
    var k = chave_(loja);

    var antigos = [], outros = [], posBloco = -1;
    for (var i = 1; i < vals.length; i++) {
      var r = vals[i];
      if (r.join('').trim() === '') continue;
      if (chave_(r[c.loja]) === k) { if (posBloco < 0) posBloco = outros.length; antigos.push(r); }
      else outros.push(r);
    }
    if (posBloco < 0) posBloco = outros.length;

    var mudancasSit = [];
    var novos = linhas.map(function (l) {
      var cargo = String(l.cargo || '').trim().toUpperCase();
      if (!cargo) throw new Error('Há uma linha sem CARGO.');
      var temOrig = l.orig !== null && l.orig !== undefined && antigos[l.orig];
      var nova = temOrig ? antigos[l.orig].slice() : head.map(function () { return ''; });
      nova[c.loja] = loja;
      var num = parseInt(l.num, 10);
      nova[c.num] = isNaN(num) ? String(l.num || '') : num;
      nova[c.nome] = String(l.nome || '').trim().toUpperCase() || 'VAGO';
      exigirSobrenome_(nova[c.nome], temOrig ? antigos[l.orig][c.nome] : '');   // quem entra no quadro: nome e sobrenome
      nova[c.cargo] = cargo;
      if (c.setor >= 0) nova[c.setor] = String(l.setor || '').trim().toUpperCase();
      // data de admissão (vaga não tem); efetivação antecipada continua a que estava
      if (c.adm >= 0 && l.adm !== undefined) nova[c.adm] = chave_(nova[c.nome]) === 'VAGO' ? '' : (dataDeIso_(l.adm) || '');
      if (c.efet >= 0 && chave_(nova[c.nome]) === 'VAGO') nova[c.efet] = '';
      if (c.nasc >= 0 && l.nasc !== undefined) nova[c.nasc] = chave_(nova[c.nome]) === 'VAGO' ? '' : (dataDeIso_(l.nasc) || '');
      // situação (férias / licença / afastamento) com período; vaga não tem situação
      var sitAntes = temOrig && c.sit >= 0
        ? { sit: chave_(antigos[l.orig][c.sit]), ini: antigos[l.orig][c.sitIni], fim: antigos[l.orig][c.sitFim], mot: c.sitMot >= 0 ? antigos[l.orig][c.sitMot] : '', nome: antigos[l.orig][c.nome], cargo: antigos[l.orig][c.cargo] }
        : { sit: '' };
      if (c.sit >= 0) {
        var sit = chave_(l.sit);
        var vago = chave_(nova[c.nome]) === 'VAGO';
        if (vago || SITUACOES.indexOf(sit) < 0) { nova[c.sit] = ''; nova[c.sitIni] = ''; nova[c.sitFim] = ''; if (c.sitMot >= 0) nova[c.sitMot] = ''; if (c.sitSt >= 0) nova[c.sitSt] = ''; }
        else {
          var ini = dataDeIso_(l.sitIni), fim = dataDeIso_(l.sitFim);
          var doSit = { FERIAS: 'das férias', LICENCA: 'da licença', AFASTAMENTO: 'do afastamento', AVISO: 'do aviso' }[sit];
          if (sit === 'AVISO' && !ini && fim) ini = hojeMeioDia_();   // aviso: basta a data fim
          if (!ini || !fim) throw new Error(nova[c.nome] + ': informe o início e o fim ' + doSit + '.');
          if (fim < ini) throw new Error(nova[c.nome] + ': o fim ' + doSit + ' está antes do início.');
          nova[c.sit] = nomeSituacao_(sit); nova[c.sitIni] = ini; nova[c.sitFim] = fim;
          if (c.sitMot >= 0) nova[c.sitMot] = String(l.sitMot || '').trim().slice(0, 80);
          // férias novas ou com período alterado, lançadas por quem não aprova, ficam PENDENTES (quando a aprovação está ligada)
          if (c.sitSt >= 0) {
            var mudouSit = sit !== sitAntes.sit || dataIso_(ini) !== dataIso_(sitAntes.ini) || dataIso_(fim) !== dataIso_(sitAntes.fim);
            if (sit !== 'FERIAS') nova[c.sitSt] = '';
            else if (mudouSit) nova[c.sitSt] = (feriasPrecisamAprovacao_() && !a.aprFerias) ? 'PENDENTE' : 'APROVADO';
          }
        }
        // o que mudou na situação vai para o histórico de ausências
        var dIso = function (x) { return x instanceof Date ? dataIso_(x) : String(x || ''); };
        var sitNova = chave_(nova[c.sit]);
        if (sitNova && (sitNova !== sitAntes.sit || dIso(nova[c.sitIni]) !== dIso(sitAntes.ini) || dIso(nova[c.sitFim]) !== dIso(sitAntes.fim))) {
          mudancasSit.push({ loja: loja, nome: nova[c.nome], cargo: nova[c.cargo], sit: sitNova, mot: c.sitMot >= 0 ? nova[c.sitMot] : '', ini: nova[c.sitIni], fim: nova[c.sitFim],
                             acao: (c.sitSt >= 0 && nova[c.sitSt] === 'PENDENTE') ? 'SOLICITADO — AGUARDA APROVAÇÃO' : (sitAntes.sit ? 'ALTERADO' : 'LANÇADO') });
        } else if (!sitNova && sitAntes.sit) {
          mudancasSit.push({ loja: loja, nome: sitAntes.nome, cargo: sitAntes.cargo, sit: sitAntes.sit, mot: sitAntes.mot, ini: sitAntes.ini, fim: sitAntes.fim, acao: 'EXCLUÍDO' });
        }
      }
      return nova;
    });

    // aumento de quadro (mais posições do que havia) só com autorização
    if (antigos.length && novos.length > antigos.length && !podeAutorizarQuadro_(a)) {
      throw new Error('Aumento de quadro (' + antigos.length + ' → ' + novos.length + ' posições) precisa de autorização. Peça a quem está com SIM na coluna AUTORIZA QUADRO da aba LOGIN.');
    }

    // Observações da unidade: gravadas na coluna OBSERVAÇÃO a partir da 1ª linha da unidade
    if (c.obs >= 0 && Array.isArray(obsUnidade)) {
      var lista = obsUnidade.map(function (o) { return String(o || '').trim(); }).filter(Boolean);
      novos.forEach(function (r) { r[c.obs] = ''; });
      lista.forEach(function (o, i) {
        if (i < novos.length) novos[i][c.obs] = o;
        else novos[novos.length - 1][c.obs] += ' | ' + o;
      });
    }

    var final = outros.slice(0, posBloco).concat(novos, outros.slice(posBloco));
    var shHistAus = mudancasSit.length ? abaHistAus_() : null;   // antes de gravar: na 1ª vez guarda o que já estava na BASE
    escreverBase_(sh, final, head.length, vals.length - 1);
    if (shHistAus) { try { registrarAusencias_(shHistAus, a, mudancasSit); } catch (e) {} }

    var eventos = compararQuadro_(antigos, linhas, novos, c);
    registrarTrajetoria_(quem_(a), loja, eventos, motivo);
    atualizarDados_(loja, novos, c);

    CacheService.getScriptCache().remove('lojas');
    return { ok: true, eventos: eventos.length };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Transfere uma pessoa de uma unidade para outra (tela ✎ Editar quadro → ⇄).
 * - Na origem a posição fica VAGA (a vaga continua existindo).
 * - No destino ocupa a 1ª vaga do cargo escolhido; se não houver, cria a posição no fim do quadro.
 * - Registra TRANSFERIDO PARA / TRANSFERIDO DE na trajetória (a aba DADOS não é alterada).
 * d: { origem, orig (posição na origem), nome (conferência), destino, cargo, motivo }
 */
function transferirFuncionarioGravar_(token, d) {
  var a = exigirEditor_(token);
  var origem = String(d.origem || '').trim(), destino = String(d.destino || '').trim();
  var cargo = String(d.cargo || '').trim().toUpperCase();
  var motivo = String(d.motivo || '').trim().slice(0, 300);
  if (!origem || !destino || !cargo) throw new Error('Informe a unidade de destino e o cargo.');
  if (chave_(origem) === chave_(destino)) throw new Error('A unidade de destino é a mesma de origem.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    var vals = sh.getDataRange().getValues();
    var head = vals[0], c = colunasBase_(head);
    var linhas = vals.slice(1).filter(function (r) { return r.join('').trim() !== ''; });
    var kO = chave_(origem), kD = chave_(destino);

    // pessoa na origem (pela posição, conferindo o nome)
    var daOrigem = [];
    linhas.forEach(function (r, i) { if (chave_(r[c.loja]) === kO) daOrigem.push(i); });
    var iPessoa = daOrigem[d.orig];
    if (iPessoa === undefined || chave_(linhas[iPessoa][c.nome]) !== chave_(d.nome)) {
      throw new Error('O quadro da origem mudou desde que você abriu. Feche e abra o editor de novo.');
    }
    var pessoa = linhas[iPessoa];
    var nome = String(pessoa[c.nome]).trim(), cargoAnt = String(pessoa[c.cargo]).trim(), numAnt = pessoa[c.num];
    if (chave_(nome) === 'VAGO') throw new Error('Esta posição está vaga.');

    // destino: 1ª vaga do mesmo cargo; senão cria a posição
    var iVaga = -1, ultimoDestino = -1, maiorNum = 0;
    linhas.forEach(function (r, i) {
      if (chave_(r[c.loja]) !== kD) return;
      ultimoDestino = i;
      maiorNum = Math.max(maiorNum, parseInt(r[c.num], 10) || 0);
      if (iVaga < 0 && chaveCargo_(r[c.cargo]) === chaveCargo_(cargo) && chave_(r[c.nome]) === 'VAGO') iVaga = i;
    });
    var numNovo, linhaDestino;
    if (iVaga >= 0) {
      linhas[iVaga][c.nome] = nome;
      numNovo = linhas[iVaga][c.num];
      linhaDestino = linhas[iVaga];
    } else {
      if (!podeAutorizarQuadro_(a)) throw new Error('No destino não há vaga de ' + cargo + '. Criar a posição é aumento de quadro e precisa de autorização (coluna AUTORIZA QUADRO da aba LOGIN).');
      var nova = head.map(function () { return ''; });
      nova[c.loja] = destino; nova[c.num] = maiorNum + 1; nova[c.nome] = nome; nova[c.cargo] = cargo;
      numNovo = maiorNum + 1;
      linhaDestino = nova;
      if (ultimoDestino >= 0) linhas.splice(ultimoDestino + 1, 0, nova); else linhas.push(nova);
      if (ultimoDestino >= 0 && ultimoDestino < iPessoa) iPessoa++;   // a linha da origem desceu uma posição
    }
    // a situação (férias/licença/afastamento) acompanha a pessoa
    [c.sit, c.sitIni, c.sitFim, c.sitMot, c.sitSt, c.adm, c.efet, c.nasc].forEach(function (col) {
      if (col >= 0) { linhaDestino[col] = pessoa[col]; linhas[iPessoa][col] = ''; }
    });
    // origem: vaga aberta (a coluna OBSERVAÇÃO é da unidade, não da pessoa: não mexe)
    linhas[iPessoa][c.nome] = 'VAGO';

    escreverBase_(sh, linhas, head.length, vals.length - 1);

    registrarTrajetoria_(quem_(a), origem, [{ num: numAnt, nome: nome, tipo: 'TRANSFERIDO PARA ' + destino.toUpperCase(), de: cargoAnt, para: '' }], motivo);
    registrarTrajetoria_(quem_(a), destino, [{ num: numNovo, nome: nome, tipo: 'TRANSFERIDO DE ' + origem.toUpperCase(), de: cargoAnt, para: cargo }], motivo);
    atualizarDados_(origem, linhas.filter(function (r) { return chave_(r[c.loja]) === kO; }), c);
    atualizarDados_(destino, linhas.filter(function (r) { return chave_(r[c.loja]) === kD; }), c);
    CacheService.getScriptCache().remove('lojas');
    return { ok: true, nome: nome, destino: destino, vagaUsada: iVaga >= 0, num: numNovo };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Regrava as linhas de dados da BASE (a partir da linha 2) com SEGURANÇA:
 * 1) guarda uma cópia da BASE atual na aba BACKUP_BASE (oculta) antes de qualquer mudança;
 * 2) grava tudo numa ÚNICA operação (as linhas que sobram viram linhas vazias no mesmo bloco),
 *    sem "limpar primeiro": se a gravação falhar, a BASE continua como estava;
 * 3) as regras de validação de dados são tiradas só durante a gravação e colocadas de volta iguais.
 */
function escreverBase_(sh, linhas, nCols, nAntes) {
  if (!linhas.length) throw new Error('Gravação cancelada: a BASE ficaria vazia.');
  var nRows = Math.max(nAntes, linhas.length, 1);
  var faltam = (nRows + 1) - sh.getMaxRows();
  if (faltam > 0) sh.insertRowsAfter(sh.getMaxRows(), faltam);

  // 1) cópia de segurança
  var atual = sh.getRange(1, 1, nAntes + 1, nCols).getValues();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bk = aba_('BACKUP_BASE') || ss.insertSheet('BACKUP_BASE');
  bk.clearContents();
  if (bk.getMaxColumns() < nCols) bk.insertColumnsAfter(bk.getMaxColumns(), nCols - bk.getMaxColumns());
  if (bk.getMaxRows() < atual.length + 1) bk.insertRowsAfter(bk.getMaxRows(), atual.length + 1 - bk.getMaxRows());
  bk.getRange(1, 1, atual.length, nCols).setValues(atual);
  try { bk.hideSheet(); } catch (e) {}

  // 2) bloco completo: linhas novas + linhas vazias no lugar das que sobraram
  var bloco = linhas.map(function (r) { return r.slice(0, nCols); });
  while (bloco.length < nRows) bloco.push(new Array(nCols).fill(''));

  var rng = sh.getRange(2, 1, nRows, nCols);
  var regras = rng.getDataValidations();
  var modelo = nAntes > 0 ? regras[nAntes - 1] : null;
  for (var i = nAntes; i < nRows; i++) if (modelo) regras[i] = modelo.slice();
  var temRegra = regras.some(function (r) { return r.some(function (v) { return v !== null; }); });

  // 3) validação fora só durante a gravação; volta mesmo se der erro
  if (temRegra) rng.clearDataValidations();
  try {
    rng.setValues(bloco);
  } finally {
    if (temRegra) rng.setDataValidations(regras);
  }
}

/** Diferenças entre o quadro antigo e o novo -> eventos de trajetória */
function compararQuadro_(antigos, linhas, novos, c) {
  var ev = [], usadas = {};
  function vago(n) { return !n || chave_(n) === 'VAGO'; }
  function add(tipo, r, cargoAnt, cargoNovo) {
    ev.push({ num: r[c.num], nome: String(r[c.nome]), tipo: tipo, de: cargoAnt || '', para: cargoNovo || '' });
  }
  linhas.forEach(function (l, i) {
    var n = novos[i];
    var o = (l.orig !== null && l.orig !== undefined) ? antigos[l.orig] : null;
    if (o) {
      usadas[l.orig] = 1;
      var kO = chave_(o[c.nome]), kN = chave_(n[c.nome]);
      if (kO === kN) {
        if (!vago(n[c.nome]) && chave_(o[c.cargo]) !== chave_(n[c.cargo])) add('MUDANÇA DE CARGO', n, o[c.cargo], n[c.cargo]);
      } else if (!vago(o[c.nome]) && !vago(n[c.nome]) && (kN.indexOf(kO) === 0 || kO.indexOf(kN) === 0)) {
        // mesma posição e um nome começa pelo outro ("ALEXANDRE" -> "ALEXANDRE 1"): é correção, não troca de pessoa
        ev.push({ num: n[c.num], nome: String(n[c.nome]), tipo: 'CORREÇÃO DE NOME', de: String(o[c.nome]), para: String(n[c.nome]) });
        if (chave_(o[c.cargo]) !== chave_(n[c.cargo])) add('MUDANÇA DE CARGO', n, o[c.cargo], n[c.cargo]);
      } else {
        if (!vago(o[c.nome])) add('SAÍDA', o, o[c.cargo], '');
        if (!vago(n[c.nome])) add('ENTRADA', n, '', n[c.cargo]);
      }
    } else if (!vago(n[c.nome])) {
      add('ENTRADA', n, '', n[c.cargo]);
    }
  });
  antigos.forEach(function (o, j) {
    if (!usadas[j] && !vago(o[c.nome])) add('SAÍDA', o, o[c.cargo], '');
  });

  // Mesma pessoa saiu de um lugar e entrou em outro na mesma loja = mudança de cargo/posição
  var saidas = {};
  ev.forEach(function (e, i) { if (e.tipo === 'SAÍDA') saidas[chave_(e.nome)] = i; });
  var remover = {};
  ev.forEach(function (e) {
    if (e.tipo !== 'ENTRADA') return;
    var s = saidas[chave_(e.nome)];
    if (s === undefined || remover[s]) return;
    remover[s] = 1;
    e.tipo = chave_(ev[s].de) === chave_(e.para) ? 'MUDANÇA DE POSIÇÃO' : 'MUDANÇA DE CARGO';
    e.de = ev[s].de;
  });
  return ev.filter(function (e, i) { return !remover[i]; });
}

function registrarTrajetoria_(usuario, loja, eventos, motivo) {
  if (!eventos.length) return;
  var sh = abaHist_();
  var agora = new Date();
  var linhas = eventos.map(function (e) {
    return [agora, usuario, loja, e.num, e.nome, e.tipo, e.de, e.para, motivo];
  });
  sh.getRange(ultimaLinhaComDados_(sh, 1) + 1, 1, linhas.length, CAB_HIST.length).setValues(linhas);
}

function abaHist_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = aba_(ABA_HIST);
  if (!sh) {
    sh = ss.insertSheet(ABA_HIST);
    sh.getRange(1, 1, 1, CAB_HIST.length).setValues([CAB_HIST]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  return sh;
}

/**
 * Escreve a liderança da loja na aba DADOS — DESLIGADO (ATUALIZAR_DADOS = false):
 * a aba DADOS tem fórmulas e é só LIDA pelo site.
 * Mesmo se for religado, nunca escreve numa célula que tenha fórmula.
 */
var ATUALIZAR_DADOS = false;
function atualizarDados_(loja, novos, c) {
  if (!ATUALIZAR_DADOS) return;
  var sh = aba_(ABA_DADOS);
  if (!sh) return;
  var rng = sh.getDataRange();
  var formulas = rng.getFormulas();
  var m = rng.getValues();
  var cab = linhaCabecalhoDados_(m);
  if (cab < 0) return;
  var head = m[cab].map(chave_);
  var jL = head.indexOf('LOJAS');
  var k = chave_(loja), linha = -1;
  for (var i = cab + 1; i < m.length; i++) if (chave_(m[i][jL]) === k) { linha = i; break; }
  if (linha < 0) return;

  DADOS_COLUNAS.forEach(function (d) {
    var j = head.indexOf(chave_(d.col));
    if (j < 0) return;
    var doCargo = novos.filter(function (r) { return chaveCargo_(r[c.cargo]) === chaveCargo_(d.cargo); });
    if (!doCargo.length) return; // cargo não existe no quadro desta loja: não mexe
    var valor = doCargo
      .map(function (r) { return String(r[c.nome]); })
      .filter(function (n) { return chave_(n) !== 'VAGO'; })
      .map(nomeProprio_)
      .join(' / ');
    if (formulas[linha][j]) return; // célula com fórmula: não mexe
    if (String(m[linha][j]).trim() !== valor) sh.getRange(linha + 1, j + 1).setValue(valor);
  });
}

// =====================================================================
// TRAJETÓRIA DO FUNCIONÁRIO
// =====================================================================
function buscarTrajetoria(token, nome) {
  exigirEditor_(token);
  var alvo = chave_(nome);
  if (alvo.length < 3) throw new Error('Digite pelo menos 3 letras do nome.');
  var tz = Session.getScriptTimeZone();
  var sh = abaHist_();
  var ult = ultimaLinhaComDados_(sh, 1);
  var eventos = ult < 2 ? [] : sh.getRange(2, 1, ult - 1, CAB_HIST.length).getValues()
    .filter(function (r) { return chave_(r[4]).indexOf(alvo) >= 0; })
    .map(function (r) {
      return {
        data: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'dd/MM/yyyy HH:mm') : String(r[0]),
        usuario: String(r[1]), loja: String(r[2]), num: String(r[3]), nome: String(r[4]),
        evento: String(r[5]), de: String(r[6]), para: String(r[7]), motivo: String(r[8])
      };
    })
    .reverse();

  var base = aba_(ABA_BASE).getDataRange().getDisplayValues();
  var c = colunasBase_(base[0]);
  var atual = base.slice(1)
    .filter(function (r) { return chave_(r[c.nome]).indexOf(alvo) >= 0; })
    .map(function (r) { return { loja: r[c.loja], num: r[c.num], nome: r[c.nome], cargo: r[c.cargo] }; });
  return { eventos: eventos, atual: atual };
}

// =====================================================================
// AUXILIARES
// =====================================================================

/**
 * Acha a aba pelo nome ignorando emoji, espaços, acentos e símbolos:
 * "⚠️ OBS_GERENTE", "OBS GERENTE" e "obs_gerente" são a mesma aba. Guarda o resultado por execução.
 */
var CACHE_ABAS_ = {};
function aba_(nome) {
  var alvo = chave_(nome);
  if (CACHE_ABAS_[alvo]) return CACHE_ABAS_[alvo];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    var todas = ss.getSheets();
    for (var i = 0; i < todas.length; i++) {
      if (chave_(todas[i].getName()) === alvo) { sh = todas[i]; break; }
    }
  }
  if (sh) CACHE_ABAS_[alvo] = sh;
  return sh;
}

function colunasBase_(head) {
  var h = head.map(chave_);
  var c = {
    loja: h.indexOf('LOJA'), num: h.indexOf('NUMERO'), nome: h.indexOf('NOME'),
    cargo: h.indexOf('CARGO'), setor: h.indexOf('SETOR'), obs: h.indexOf('OBSERVACAO'),
    sit: h.indexOf('SITUACAO'), sitIni: h.indexOf('SITUACAOINICIO'), sitFim: h.indexOf('SITUACAOFIM'),
    sitMot: h.indexOf('SITUACAOMOTIVO'), sitSt: h.indexOf('SITUACAOSTATUS'),
    adm: h.indexOf('ADMISSAO'), efet: h.indexOf('EFETIVACAO'), nasc: h.indexOf('NASCIMENTO')
  };
  if (c.loja < 0 || c.num < 0 || c.nome < 0 || c.cargo < 0) throw new Error('A aba BASE precisa das colunas LOJA, NUMERO, NOME e CARGO.');
  return c;
}

// ---------- Situação do funcionário (férias / licença / afastamento) ----------
var CAB_SITUACAO = ['SITUAÇÃO', 'SITUAÇÃO INÍCIO', 'SITUAÇÃO FIM', 'SITUAÇÃO MOTIVO', 'SITUAÇÃO STATUS'];   // STATUS: PENDENTE = férias aguardando aprovação
var SITUACOES = ['FERIAS', 'LICENCA', 'AFASTAMENTO', 'AVISO'];   // AVISO = cumprindo aviso prévio: no dia seguinte ao FIM a pessoa sai do quadro sozinha

// ---------- Contrato: data de admissão e efetivação (experiência de 45 + 45 dias) ----------
var CAB_CONTRATO = ['ADMISSÃO', 'EFETIVAÇÃO', 'NASCIMENTO'];   // NASCIMENTO: aniversariantes   // EFETIVAÇÃO: em branco = segue o prazo normal; "ANTECIPADA dd/mm/aaaa" = efetivada antes
function garantirColunasContrato_(sh) {
  var ultCol = sh.getLastColumn();
  var head = sh.getRange(1, 1, 1, ultCol).getValues()[0].map(chave_);
  var faltam = CAB_CONTRATO.filter(function (t) { return head.indexOf(chave_(t)) < 0; });
  if (!faltam.length) return;
  if (sh.getMaxColumns() < ultCol + faltam.length) sh.insertColumnsAfter(sh.getMaxColumns(), ultCol + faltam.length - sh.getMaxColumns());
  sh.getRange(1, ultCol + 1, 1, faltam.length).setValues([faltam]).setFontWeight('bold');
  faltam.forEach(function (t, j) { sh.getRange(2, ultCol + 1 + j, sh.getMaxRows() - 1, 1).setNumberFormat(chave_(t) === 'EFETIVACAO' ? '@' : 'dd/MM/yyyy'); });
}

/**
 * Salva UMA posição (janela "Editar posição", clique no nome). Grava só as células que mudaram daquela linha
 * (rápido e sem regravar o quadro todo), com trajetória e histórico de ausências.
 * d: { loja, orig, nomeAntes (conferência), nome, cargo, setor, adm, sit, sitIni, sitFim, sitMot, motivo }
 */
function salvarPosicaoGravar_(token, d) {
  var a = exigirEditor_(token);
  var loja = String(d.loja || '').trim();
  var cargo = String(d.cargo || '').trim().toUpperCase();
  if (!cargo) throw new Error('Informe o cargo.');
  var nome = String(d.nome || '').trim().toUpperCase() || 'VAGO', vago = chave_(nome) === 'VAGO';
  var sit = vago ? '' : chave_(d.sit), ini = '', fim = '', mot = sit ? String(d.sitMot || '').trim().slice(0, 80) : '';
  if (sit) {
    if (SITUACOES.indexOf(sit) < 0) throw new Error('Tipo de situação inválido.');
    ini = dataDeIso_(d.sitIni); fim = dataDeIso_(d.sitFim);
    var doSit = { FERIAS: 'das férias', LICENCA: 'da licença', AFASTAMENTO: 'do afastamento', AVISO: 'do aviso' }[sit];
    if (sit === 'AVISO' && !ini && fim) ini = hojeMeioDia_();
    if (!ini || !fim) throw new Error('Informe o início e o fim ' + doSit + '.');
    if (fim < ini) throw new Error('O fim ' + doSit + ' está antes do início.');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    garantirColunasSituacao_(sh);
    garantirColunasContrato_(sh);
    var vals = sh.getDataRange().getValues(), c = colunasBase_(vals[0]), k = chave_(loja), pos = 0, linha = -1;
    for (var i = 1; i < vals.length; i++) {
      if (chave_(vals[i][c.loja]) !== k) continue;
      if (pos++ === d.orig) { linha = i; break; }
    }
    if (linha < 0 || chave_(vals[linha][c.nome]) !== chave_(d.nomeAntes)) throw new Error('Esta posição mudou desde que a tela foi carregada. Atualize a página e tente de novo.');
    var antes = vals[linha], nova = antes.slice();
    exigirSobrenome_(nome, antes[c.nome]);   // quem entra na posição: nome e sobrenome
    nova[c.nome] = nome; nova[c.cargo] = cargo;
    if (c.setor >= 0) nova[c.setor] = String(d.setor || '').trim().toUpperCase();
    if (c.adm >= 0) nova[c.adm] = vago ? '' : (dataDeIso_(d.adm) || '');
    if (c.efet >= 0 && vago) nova[c.efet] = '';
    if (c.nasc >= 0 && d.nasc !== undefined) nova[c.nasc] = vago ? '' : (dataDeIso_(d.nasc) || '');
    var sitAntes = chave_(antes[c.sit]);
    nova[c.sit] = sit ? nomeSituacao_(sit) : ''; nova[c.sitIni] = ini; nova[c.sitFim] = fim;
    if (c.sitMot >= 0) nova[c.sitMot] = mot;
    var mudouSit = sit !== sitAntes || dataIso_(ini) !== dataIso_(antes[c.sitIni]) || dataIso_(fim) !== dataIso_(antes[c.sitFim]);
    if (c.sitSt >= 0) nova[c.sitSt] = sit !== 'FERIAS' ? '' : !mudouSit ? antes[c.sitSt] : ((feriasPrecisamAprovacao_() && !a.aprFerias) ? 'PENDENTE' : 'APROVADO');

    // grava só o que mudou
    var pares = [];
    nova.forEach(function (v, j) {
      var x = antes[j];
      var igual = (v instanceof Date || x instanceof Date) ? dataIso_(v) === dataIso_(x) : String(v) === String(x);
      if (!igual) pares.push([j, v]);
    });
    if (!pares.length) return { ok: true, eventos: 0, nada: true };

    // histórico de férias / afastamentos (antes de gravar)
    try {
      if (mudouSit && (sit || sitAntes)) {
        registrarAusencias_(abaHistAus_(), a, [sit
          ? { loja: loja, nome: nome, cargo: cargo, sit: sit, mot: mot, ini: ini, fim: fim, acao: nova[c.sitSt] === 'PENDENTE' ? 'SOLICITADO — AGUARDA APROVAÇÃO' : (sitAntes ? 'ALTERADO' : 'LANÇADO') }
          : { loja: loja, nome: antes[c.nome], cargo: antes[c.cargo], sit: sitAntes, mot: c.sitMot >= 0 ? antes[c.sitMot] : '', ini: antes[c.sitIni], fim: antes[c.sitFim], acao: 'EXCLUÍDO' }]);
      }
    } catch (eHist) {}
    gravarCelulas_(sh, linha + 1, pares);
    if (mudouSit) conferirSituacao_(sh, linha + 1, c, sit, ini, fim, nome);

    var eventos = compararQuadro_([antes], [{ orig: 0 }], [nova], c);
    registrarTrajetoria_(quem_(a), loja, eventos, String(d.motivo || '').trim().slice(0, 300));
    CacheService.getScriptCache().remove('lojas');
    return { ok: true, eventos: eventos.length, pendente: nova[c.sitSt] === 'PENDENTE' };
  } finally {
    lock.releaseLock();
  }
}

/** Efetivação antecipada (antes dos 90 dias) — quem edita o quadro. d: { loja, orig, nome } */
function efetivarAntecipadoGravar_(token, d) {
  var a = exigirEditor_(token);
  var loja = String(d.loja || '').trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    garantirColunasContrato_(sh);
    var vals = sh.getDataRange().getValues(), c = colunasBase_(vals[0]), k = chave_(loja), pos = 0, linha = -1;
    for (var i = 1; i < vals.length; i++) {
      if (chave_(vals[i][c.loja]) !== k) continue;
      if (pos++ === d.orig) { linha = i; break; }
    }
    if (linha < 0 || chave_(vals[linha][c.nome]) !== chave_(d.nome)) throw new Error('O quadro mudou. Atualize a página e tente de novo.');
    if (String(vals[linha][c.efet] || '').trim()) throw new Error(d.nome + ' já está efetivado(a).');
    var tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy');
    gravarCelulas_(sh, linha + 1, [[c.efet, 'ANTECIPADA ' + hoje]]);
    var adm = vals[linha][c.adm];
    registrarTrajetoria_(quem_(a), loja, [{ num: vals[linha][c.num], nome: vals[linha][c.nome], tipo: 'EFETIVAÇÃO ANTECIPADA', de: '', para: vals[linha][c.cargo] }],
      adm instanceof Date ? 'Admissão em ' + Utilities.formatDate(adm, tz, 'dd/MM/yyyy') : '');
    return { ok: true, efet: 'ANTECIPADA ' + hoje };
  } finally {
    lock.releaseLock();
  }
}

/** Cria (só os cabeçalhos) as colunas SITUAÇÃO / INÍCIO / FIM / MOTIVO na BASE, na 1ª coluna livre, se ainda não existirem. */
function garantirColunasSituacao_(sh) {
  var ultCol = sh.getLastColumn();
  var head = sh.getRange(1, 1, 1, ultCol).getValues()[0].map(chave_);
  var faltam = CAB_SITUACAO.filter(function (t) { return head.indexOf(chave_(t)) < 0; });
  if (!faltam.length) return;
  if (sh.getMaxColumns() < ultCol + faltam.length) sh.insertColumnsAfter(sh.getMaxColumns(), ultCol + faltam.length - sh.getMaxColumns());
  sh.getRange(1, ultCol + 1, 1, faltam.length).setValues([faltam]).setFontWeight('bold');
  faltam.forEach(function (t, j) {
    var data = /INICIO|FIM$/.test(chave_(t));
    sh.getRange(2, ultCol + 1 + j, sh.getMaxRows() - 1, 1).setNumberFormat(data ? 'dd/MM/yyyy' : '@');
  });
}

// ---------- Motivos de afastamento (aba MOTIVOS: TIPO | MOTIVO), cadastrados pelo RH no site ----------
var ABA_MOTIVOS = 'MOTIVOS';
var MOTIVOS_PADRAO = [
  ['FÉRIAS', 'Férias regulamentares'],
  ['LICENÇA', 'Licença maternidade'], ['LICENÇA', 'Licença paternidade'],
  ['LICENÇA', 'Licença casamento'], ['LICENÇA', 'Licença falecimento (nojo)'],
  ['AFASTAMENTO', 'Atestado médico'], ['AFASTAMENTO', 'Auxílio-doença (INSS)'],
  ['AFASTAMENTO', 'Acidente de trabalho'], ['AFASTAMENTO', 'Outros'],
  ['AVISO', 'Pedido de demissão'], ['AVISO', 'Dispensa sem justa causa'], ['AVISO', 'Término de contrato']
];

/** [{tipo:'FERIAS'|'LICENCA'|'AFASTAMENTO', motivo}] — enquanto a aba não existe, vale a lista padrão */
function lerMotivos_() {
  var sh = aba_(ABA_MOTIVOS);
  var m = sh ? sh.getDataRange().getDisplayValues().slice(1) : MOTIVOS_PADRAO;
  var ler = function (lista) {
    return lista.map(function (r) { return { tipo: chave_(r[0]), motivo: String(r[1] || '').trim() }; })
                .filter(function (x) { return SITUACOES.indexOf(x.tipo) >= 0 && x.motivo; });
  };
  var lista = ler(m);
  // tipo que a aba MOTIVOS ainda não tem (ex.: AVISO, criado depois) usa os motivos padrão
  SITUACOES.forEach(function (t) {
    if (!lista.some(function (x) { return x.tipo === t; })) lista = lista.concat(ler(MOTIVOS_PADRAO).filter(function (x) { return x.tipo === t; }));
  });
  return lista;
}

function listarMotivos(token) {
  exigirSessao_(token);
  return lerMotivos_();
}

/** Grava a lista de motivos (só nível de edição). Uma única gravação, sem limpar antes. */
function salvarMotivos(token, lista) {
  exigirEditor_(token);
  var linhas = [], vistos = {};
  (lista || []).forEach(function (x) {
    var t = chave_(x.tipo), mo = String(x.motivo || '').trim().slice(0, 80);
    if (SITUACOES.indexOf(t) < 0 || !mo || vistos[t + '|' + chave_(mo)]) return;
    vistos[t + '|' + chave_(mo)] = 1;
    linhas.push([nomeSituacao_(t), mo]);
  });
  if (!linhas.length) throw new Error('Cadastre pelo menos um motivo.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_MOTIVOS);
    if (!sh) {
      sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet(ABA_MOTIVOS);
      sh.getRange(1, 1, 1, 2).setValues([['TIPO', 'MOTIVO']]).setFontWeight('bold');
      sh.setFrozenRows(1);
      CACHE_ABAS_ = {};
    }
    var antes = Math.max(sh.getLastRow() - 1, 0), n = Math.max(antes, linhas.length);
    var bloco = [];
    for (var i = 0; i < n; i++) bloco.push(linhas[i] || ['', '']);
    if (sh.getMaxRows() < n + 1) sh.insertRowsAfter(sh.getMaxRows(), n + 1 - sh.getMaxRows());
    sh.getRange(2, 1, n, 2).setValues(bloco);
    return lerMotivos_();
  } finally {
    lock.releaseLock();
  }
}

// ---------- Histórico de férias / licenças / afastamentos (aba HISTORICO_AUSENCIAS) ----------
// Cada lançamento, alteração ou exclusão vira uma linha nova (nunca apaga): é o histórico permanente.
var ABA_HIST_AUS = 'HISTORICO_AUSENCIAS';
var CAB_HIST_AUS = ['DATA/HORA', 'USUÁRIO', 'LOJA', 'FUNCIONÁRIO', 'CARGO', 'TIPO', 'MOTIVO', 'INÍCIO', 'FIM', 'AÇÃO'];

/** Devolve a aba do histórico; na 1ª vez cria e já guarda o que está lançado hoje na BASE (AÇÃO = JÁ ESTAVA LANÇADO). */
function abaHistAus_() {
  var sh = aba_(ABA_HIST_AUS);
  if (sh) return sh;
  sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet(ABA_HIST_AUS);
  sh.getRange(1, 1, 1, CAB_HIST_AUS.length).setValues([CAB_HIST_AUS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  CACHE_ABAS_ = {};
  try {
    var v = aba_(ABA_BASE).getDataRange().getValues(), c = colunasBase_(v[0]), agora = new Date(), linhas = [];
    if (c.sit >= 0) {
      for (var i = 1; i < v.length; i++) {
        if (SITUACOES.indexOf(chave_(v[i][c.sit])) < 0) continue;
        linhas.push([agora, 'registro inicial', v[i][c.loja], v[i][c.nome], v[i][c.cargo], nomeSituacao_(v[i][c.sit]),
                     c.sitMot >= 0 ? v[i][c.sitMot] : '', v[i][c.sitIni], v[i][c.sitFim], 'JÁ ESTAVA LANÇADO']);
      }
    }
    if (linhas.length) sh.getRange(2, 1, linhas.length, CAB_HIST_AUS.length).setValues(linhas);
  } catch (e) {}
  return sh;
}

/**
 * Confere a BASE com o HISTORICO_AUSENCIAS: cada férias/licença/afastamento/aviso que está na BASE
 * (mesma unidade, pessoa, tipo, início e fim) e ainda não aparece no histórico é acrescentado
 * com a ação "JÁ ESTAVA LANÇADO". Nada é apagado nem alterado no histórico. Devolve quantos entraram.
 */
function sincronizarHistAus_() {
  var sh = abaHistAus_(), base = aba_(ABA_BASE);
  if (!base) return 0;
  var v = base.getDataRange().getValues(), c = colunasBase_(v[0]);
  if (c.sit < 0 || c.sitIni < 0 || c.sitFim < 0) return 0;
  // pessoa + tipo + período (sem a unidade: quem foi transferido levando as férias não é registrado de novo)
  var chaveReg = function (loja, nome, tipo, ini, fim) { return [chave_(nome), chave_(tipo), dataIso_(ini), dataIso_(fim)].join('|'); };
  var ja = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, CAB_HIST_AUS.length).getValues().forEach(function (r) {
      if (/EXCLU|RECUS/.test(chave_(r[9]))) return;   // lançamento que foi tirado não conta como "já registrado"
      ja[chaveReg(r[2], r[3], r[5], r[7], r[8])] = 1;
    });
  }
  var agora = new Date(), linhas = [];
  for (var i = 1; i < v.length; i++) {
    var tipo = chave_(v[i][c.sit]);
    if (SITUACOES.indexOf(tipo) < 0 || chave_(v[i][c.nome]) === 'VAGO') continue;
    if (!dataIso_(v[i][c.sitIni]) || !dataIso_(v[i][c.sitFim])) continue;   // sem as datas não dá para registrar
    var k = chaveReg(v[i][c.loja], v[i][c.nome], nomeSituacao_(tipo), v[i][c.sitIni], v[i][c.sitFim]);
    if (ja[k]) continue;
    ja[k] = 1;
    var pend = c.sitSt >= 0 && chave_(v[i][c.sitSt]) === 'PENDENTE';
    linhas.push([agora, 'conferência automática', v[i][c.loja], v[i][c.nome], v[i][c.cargo], nomeSituacao_(tipo),
                 c.sitMot >= 0 ? v[i][c.sitMot] : '', v[i][c.sitIni], v[i][c.sitFim], pend ? 'JÁ ESTAVA LANÇADO — AGUARDA APROVAÇÃO' : 'JÁ ESTAVA LANÇADO']);
  }
  if (linhas.length) {
    sh.getRange(sh.getLastRow() + 1, 1, linhas.length, CAB_HIST_AUS.length).setValues(linhas);
    sh.getRange(sh.getLastRow() - linhas.length + 1, 8, linhas.length, 2).setNumberFormat('dd/MM/yyyy');
  }
  return linhas.length;
}

/** Roda a conferência do histórico no máximo a cada 30 min (ou na hora, com agora = true). */
function conferirHistAus_(agora) {
  try {
    var cache = CacheService.getScriptCache();
    if (!agora && cache.get('hist_aus_conferido')) return;
    cache.put('hist_aus_conferido', '1', 1800);   // marca antes: se der erro, não repete a cada abertura
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return;
    try { sincronizarHistAus_(); } finally { lock.releaseLock(); }
  } catch (e) {}
}

/** itens: [{loja, nome, cargo, sit, mot, ini, fim, acao}] */
function registrarAusencias_(sh, a, itens) {
  if (!itens || !itens.length) return;
  var agora = new Date(), quem = quem_(a);
  var linhas = itens.map(function (x) {
    return [agora, quem, x.loja, x.nome, x.cargo, nomeSituacao_(x.sit), x.mot || '', x.ini || '', x.fim || '', x.acao];
  });
  sh.getRange(sh.getLastRow() + 1, 1, linhas.length, CAB_HIST_AUS.length).setValues(linhas);
}

/** Histórico da unidade (loja só vê a sua; loja vazia = todas, para quem vê todas). Mais recentes primeiro. */
function listarHistoricoAusencias(token, loja) {
  var a = exigirSessao_(token);
  loja = String(loja || '').trim();
  if (a.perfil === 'LOJA') loja = a.loja;
  conferirHistAus_(true);   // antes de mostrar, garante que tudo o que está na BASE já está no histórico
  var sh = aba_(ABA_HIST_AUS);
  if (!sh || sh.getLastRow() < 2) return [];
  var m = sh.getRange(2, 1, sh.getLastRow() - 1, CAB_HIST_AUS.length).getValues(), k = chave_(loja), tz = Session.getScriptTimeZone();
  var data = function (x, f) { return x instanceof Date ? Utilities.formatDate(x, tz, f) : String(x || ''); };
  var saida = [];
  for (var i = m.length - 1; i >= 0 && saida.length < 600; i--) {
    var r = m[i];
    if (k && chave_(r[2]) !== k) continue;
    saida.push({ quando: data(r[0], 'dd/MM/yyyy HH:mm'), usuario: String(r[1]), loja: String(r[2]), nome: String(r[3]), cargo: String(r[4]),
                 tipo: chave_(r[5]), motivo: String(r[6]), ini: data(r[7], 'dd/MM/yyyy'), fim: data(r[8], 'dd/MM/yyyy'), acao: String(r[9]) });
  }
  return saida;
}

// ---------- Parâmetros (aba PARAMETROS: PARÂMETRO | VALOR | PARA QUE SERVE) ----------
var ABA_PARAM = 'PARAMETROS';
var PARAM_PADRAO = [
  ['DIAS AVISO FÉRIAS', 10, 'Quantos dias antes de sair de férias a pessoa ganha a bolinha azul no organograma.'],
  ['DIAS LEMBRETE EXPERIÊNCIA', 4, 'Quantos dias antes do fim do 1º período (45 dias) e da efetivação (90 dias) o chamado aparece para a loja e o ADM.']
];

/** Lê os parâmetros; na 1ª vez cria a aba já com os valores padrão. Valor em branco ou inválido = padrão. */
function lerParametros_() {
  var p = { diasFerias: 10, diasExp: 4 };
  try {
    var sh = aba_(ABA_PARAM);
    if (!sh) {
      sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet(ABA_PARAM);
      sh.getRange(1, 1, 1, 3).setValues([['PARÂMETRO', 'VALOR', 'PARA QUE SERVE']]).setFontWeight('bold');
      sh.getRange(2, 1, PARAM_PADRAO.length, 3).setValues(PARAM_PADRAO);
      sh.setFrozenRows(1);
      CACHE_ABAS_ = {};
      return p;
    }
    var achou = {};
    sh.getDataRange().getValues().forEach(function (r) {
      var n = parseInt(r[1], 10), k = chave_(r[0]);
      achou[k] = 1;
      if (k === 'DIASAVISOFERIAS' && !isNaN(n) && n >= 0 && n <= 365) p.diasFerias = n;
      if (k === 'DIASLEMBRETEEXPERIENCIA' && !isNaN(n) && n >= 0 && n <= 60) p.diasExp = n;
    });
    // parâmetro novo que a aba ainda não tem: acrescenta a linha com o valor padrão
    PARAM_PADRAO.forEach(function (lin) { if (!achou[chave_(lin[0])]) sh.appendRow(lin); });
  } catch (e) {}
  return p;
}

/** Quem altera os parâmetros pelo site: quem aprova férias (SIM em APROVA FÉRIAS). Enquanto ninguém estiver marcado, quem edita. */
function podeAlterarParametros_(a) { if (a.externo) return false; if (a.nivelProjeto === 'ADM') return true; return feriasPrecisamAprovacao_() ? !!a.aprFerias : podeEditar_(a); }

/** Grava os parâmetros pela tela 🛠 Parâmetros. Escreve só a célula VALOR de cada linha. d: { diasFerias } */
function salvarParametrosGravar_(token, d) {
  var a = exigirSessao_(token);
  exigirAlteracao_(a, 'PARAM');
  if (!podeAlterarParametros_(a)) throw new Error('Só quem aprova férias (SIM na coluna APROVA FÉRIAS da aba LOGIN) altera os parâmetros.');
  var dias = parseInt(d && d.diasFerias, 10), diasExp = parseInt(d && d.diasExp, 10);
  if (isNaN(dias) || dias < 0 || dias > 365) throw new Error('Dias de aviso das férias: informe um número entre 0 e 365.');
  if (d && d.diasExp !== undefined && (isNaN(diasExp) || diasExp < 0 || diasExp > 60)) throw new Error('Dias do lembrete da experiência: informe um número entre 0 e 60.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    lerParametros_();   // garante que a aba existe
    var sh = aba_(ABA_PARAM), v = sh.getDataRange().getValues();
    var gravar = function (chave, valor) {
      for (var i = 0; i < v.length; i++) if (chave_(v[i][0]) === chave) { sh.getRange(i + 1, 2).setValue(valor); return; }
    };
    gravar('DIASAVISOFERIAS', dias);
    if (!isNaN(diasExp)) gravar('DIASLEMBRETEEXPERIENCIA', diasExp);
    return lerParametros_();
  } finally {
    lock.releaseLock();
  }
}

/** Quem do ESCRITÓRIO está de férias agora ou sai nos próximos 30 dias (aprovadas). Só nome, setor e período. */
function feriasEscritorio_(m) {
  var lista = [];
  if (!m || !m.length) return lista;
  try {
    var c = colunasBase_(m[0]);
    if (c.sit < 0) return lista;
    var h = new Date(), hoje = new Date(h.getFullYear(), h.getMonth(), h.getDate()), limite = new Date(hoje.getTime() + 30 * 86400000);
    var data = function (s) { var x = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return x ? new Date(+x[3], +x[2] - 1, +x[1]) : null; };
    for (var i = 1; i < m.length; i++) {
      if (chave_(m[i][c.loja]) !== 'ESCRITORIO' || chave_(m[i][c.sit]) !== 'FERIAS') continue;
      var pend = c.sitSt >= 0 && chave_(m[i][c.sitSt]) === 'PENDENTE';
      var ini = data(m[i][c.sitIni]), fim = data(m[i][c.sitFim]);
      if (!ini || !fim || fim < hoje || ini > limite) continue;
      lista.push({ nome: String(m[i][c.nome]).trim(), setor: c.setor >= 0 ? String(m[i][c.setor]).trim() : '',
                   ini: Utilities.formatDate(ini, Session.getScriptTimeZone(), 'yyyy-MM-dd'), fim: Utilities.formatDate(fim, Session.getScriptTimeZone(), 'yyyy-MM-dd'), pend: pend });
    }
  } catch (e) {}
  return lista;
}

// ---------- Aprovação de férias ----------
/** Férias aguardando aprovação em todas as unidades (para quem aprova). */
function feriasPendentes_(m) {
  var lista = [];
  if (!m || !m.length) return lista;
  var c = colunasBase_(m[0]);
  if (c.sitSt < 0) return lista;
  var pos = {};
  for (var i = 1; i < m.length; i++) {
    var loja = String(m[i][c.loja]).trim();
    if (!loja) continue;
    var k = chave_(loja);
    var orig = pos[k] = (pos[k] === undefined ? 0 : pos[k] + 1);
    if (chave_(m[i][c.sitSt]) !== 'PENDENTE' || chave_(m[i][c.sit]) !== 'FERIAS') continue;
    lista.push({ loja: loja, orig: orig, nome: String(m[i][c.nome]).trim(), cargo: String(m[i][c.cargo]).trim(),
                 ini: String(m[i][c.sitIni]), fim: String(m[i][c.sitFim]), motivo: c.sitMot >= 0 ? String(m[i][c.sitMot]).trim() : '' });
  }
  return lista;
}

/**
 * Aprova ou recusa férias pendentes (só quem está com SIM na coluna APROVA FÉRIAS da aba LOGIN).
 * Aprovar: STATUS vira APROVADO (a cor passa a aparecer no período). Recusar: o lançamento é retirado.
 * d: { loja, orig, nome (conferência), aprovar (true/false) }
 */
function decidirFeriasGravar_(token, d) {
  var a = exigirSessao_(token);
  exigirAlteracao_(a, 'APROVAR');
  if (!podeAprovarFerias_(a)) throw new Error('Seu acesso não aprova férias (coluna APROVA FÉRIAS da aba LOGIN).');
  var loja = String(d.loja || '').trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    var vals = sh.getDataRange().getValues(), c = colunasBase_(vals[0]), k = chave_(loja), pos = 0, linha = -1;
    for (var i = 1; i < vals.length; i++) {
      if (chave_(vals[i][c.loja]) !== k) continue;
      if (pos++ === d.orig) { linha = i; break; }
    }
    if (linha < 0 || chave_(vals[linha][c.nome]) !== chave_(d.nome)) throw new Error('O quadro mudou. Atualize a página e tente de novo.');
    var r = vals[linha];
    if (c.sitSt < 0 || chave_(r[c.sit]) !== 'FERIAS' || chave_(r[c.sitSt]) !== 'PENDENTE') throw new Error('Estas férias já foram aprovadas, recusadas ou alteradas.');
    var mot = c.sitMot >= 0 ? r[c.sitMot] : '';
    try {
      registrarAusencias_(abaHistAus_(), a, [{ loja: loja, nome: r[c.nome], cargo: r[c.cargo], sit: 'FERIAS', mot: mot, ini: r[c.sitIni], fim: r[c.sitFim], acao: d.aprovar ? 'APROVADO' : 'RECUSADO' }]);
    } catch (eHist) {}
    if (d.aprovar) gravarCelulas_(sh, linha + 1, [[c.sitSt, 'APROVADO']]);
    else gravarCelulas_(sh, linha + 1, [[c.sit, ''], [c.sitIni, ''], [c.sitFim, ''], [c.sitMot, ''], [c.sitSt, '']]);
    var tz = Session.getScriptTimeZone();
    var fmt = function (x) { return x instanceof Date ? Utilities.formatDate(x, tz, 'dd/MM/yyyy') : String(x || ''); };
    registrarTrajetoria_(quem_(a), loja,
      [{ num: r[c.num], nome: r[c.nome], tipo: (d.aprovar ? 'FÉRIAS APROVADAS ' : 'FÉRIAS RECUSADAS ') + fmt(r[c.sitIni]) + ' A ' + fmt(r[c.sitFim]), de: '', para: r[c.cargo] }], mot);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Aviso prévio: saída automática do quadro ----------
/**
 * Quem está com SITUAÇÃO = AVISO e a data FIM já passou sai do quadro: a posição vira VAGO e a situação é limpa.
 * Grava só as células daquela linha (nome + situação). Fica registrado na trajetória (SAÍDA) e no HISTORICO_AUSENCIAS.
 * É chamada toda vez que alguém abre ou atualiza o organograma — não precisa de gatilho.
 */
function baixarAvisosVencidos_() {
  var sh = aba_(ABA_BASE);
  if (!sh) return 0;
  var hoje = new Date(); hoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  var vencidos = function (v, c) {
    var lista = [];
    if (c.sit < 0 || c.sitFim < 0) return lista;
    for (var i = 1; i < v.length; i++) {
      if (chave_(v[i][c.sit]) !== 'AVISO' || chave_(v[i][c.nome]) === 'VAGO' || !String(v[i][c.nome]).trim()) continue;
      var fim = v[i][c.sitFim] instanceof Date ? v[i][c.sitFim] : dataDeIso_(dataIso_(v[i][c.sitFim]));
      if (fim && new Date(fim.getFullYear(), fim.getMonth(), fim.getDate()) < hoje) lista.push(i);
    }
    return lista;
  };
  var v = sh.getDataRange().getValues(), c = colunasBase_(v[0]);
  if (!vencidos(v, c).length) return 0;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    v = sh.getDataRange().getValues(); c = colunasBase_(v[0]);   // lê de novo já com a trava
    var lista = vencidos(v, c);
    if (!lista.length) return 0;
    var tz = Session.getScriptTimeZone(), sistema = { nome: 'Sistema (automático)', login: 'sistema' };
    var fmt = function (x) { return x instanceof Date ? Utilities.formatDate(x, tz, 'dd/MM/yyyy') : String(x || ''); };
    var hist = null;
    try { hist = abaHistAus_(); } catch (e) {}
    lista.forEach(function (i) {
      var r = v[i], mot = c.sitMot >= 0 ? String(r[c.sitMot] || '').trim() : '';
      try {
        registrarTrajetoria_('Sistema (automático)', String(r[c.loja]).trim(),
          [{ num: r[c.num], nome: r[c.nome], tipo: 'SAÍDA', de: r[c.cargo], para: '' }],
          'Fim do aviso prévio em ' + fmt(r[c.sitFim]) + (mot ? ' — ' + mot : ''));
        if (hist) registrarAusencias_(hist, sistema, [{ loja: r[c.loja], nome: r[c.nome], cargo: r[c.cargo], sit: 'AVISO', mot: mot, ini: r[c.sitIni], fim: r[c.sitFim], acao: 'AVISO ENCERRADO — SAIU DO QUADRO' }]);
      } catch (e) {}
      gravarCelulas_(sh, i + 1, [[c.nome, 'VAGO'], [c.sit, ''], [c.sitIni, ''], [c.sitFim, ''], [c.sitMot, ''], [c.sitSt, ''], [c.adm, ''], [c.efet, ''], [c.nasc, '']]);
    });
    return lista.length;
  } finally {
    lock.releaseLock();
  }
}

// ---------- Férias e afastamentos lançados pela própria unidade ----------
/** Pessoas da unidade com a situação atual (a loja só vê a sua). */
function getAusencias(token, loja) {
  var a = exigirSessao_(token);
  if (!podeVerLoja_(a, loja)) throw new Error('Você só pode lançar para a sua unidade.');
  var sh = aba_(ABA_BASE);
  var v = sh.getDataRange().getValues(), m = v;   // uma leitura só (os textos saem com String/chave_)
  var c = colunasBase_(m[0]), k = chave_(loja), pessoas = [], pos = 0;
  for (var i = 1; i < m.length; i++) {
    if (chave_(m[i][c.loja]) !== k) continue;
    var p = { orig: pos++, num: String(m[i][c.num]).trim(), nome: String(m[i][c.nome]).trim(), cargo: String(m[i][c.cargo]).trim(),
              sit: c.sit >= 0 ? chave_(m[i][c.sit]) : '',
              sitIni: c.sitIni >= 0 ? dataIso_(v[i][c.sitIni]) : '', sitFim: c.sitFim >= 0 ? dataIso_(v[i][c.sitFim]) : '',
              sitMot: c.sitMot >= 0 ? String(m[i][c.sitMot]).trim() : '',
              pendente: c.sitSt >= 0 && chave_(m[i][c.sitSt]) === 'PENDENTE' };
    if (chave_(p.nome) !== 'VAGO' && p.nome) pessoas.push(p);
  }
  return { loja: loja, pessoas: pessoas, motivos: lerMotivos_(), podeAprovar: podeAprovarFerias_(a), comAprovacao: feriasPrecisamAprovacao_() };
}

/**
 * Lança (ou tira) férias / licença / afastamento de UMA pessoa.
 * Grava só as 4 células da situação daquela linha — o resto da BASE não é tocado.
 * d: { loja, orig, nome (conferência), sit ('' = tirar), sitMot, sitIni, sitFim }
 */
function lancarSituacaoGravar_(token, d) {
  var a = exigirSessao_(token);
  exigirAlteracao_(a, 'AUSENCIAS');   // externo: só se a tela 🛠 Parâmetros liberar
  var loja = String(d.loja || '').trim();
  if (!podeVerLoja_(a, loja)) throw new Error('Você só pode lançar para a sua unidade.');
  var sit = chave_(d.sit), mot = String(d.sitMot || '').trim().slice(0, 80);
  var ini = '', fim = '';
  if (sit) {
    if (SITUACOES.indexOf(sit) < 0) throw new Error('Tipo inválido.');
    ini = dataDeIso_(d.sitIni); fim = dataDeIso_(d.sitFim);
    var doSit = { FERIAS: 'das férias', LICENCA: 'da licença', AFASTAMENTO: 'do afastamento', AVISO: 'do aviso' }[sit];
    if (sit === 'AVISO' && !ini && fim) ini = hojeMeioDia_();   // aviso: basta a data fim
    if (!ini || !fim) throw new Error('Informe o início e o fim ' + doSit + '.');
    if (fim < ini) throw new Error('O fim ' + doSit + ' está antes do início.');
    if (!mot) throw new Error('Escolha o motivo.');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = aba_(ABA_BASE);
    garantirColunasSituacao_(sh);
    var vals = sh.getDataRange().getValues(), c = colunasBase_(vals[0]), k = chave_(loja), pos = 0, linha = -1;
    for (var i = 1; i < vals.length; i++) {
      if (chave_(vals[i][c.loja]) !== k) continue;
      if (pos++ === d.orig) { linha = i; break; }
    }
    if (linha < 0 || chave_(vals[linha][c.nome]) !== chave_(d.nome)) {
      throw new Error('O quadro mudou desde que você abriu. Feche e abra de novo.');
    }
    var anterior = { sit: chave_(vals[linha][c.sit]), ini: vals[linha][c.sitIni], fim: vals[linha][c.sitFim], mot: vals[linha][c.sitMot] };
    if (!sit && !anterior.sit) return { ok: true };
    var pendente = sit === 'FERIAS' && feriasPrecisamAprovacao_() && !a.aprFerias;   // férias lançadas por quem não aprova
    try {   // histórico permanente (se falhar, o lançamento continua valendo)
    var shHist = abaHistAus_();   // antes de gravar: na 1ª vez, guarda o que já estava na BASE
    registrarAusencias_(shHist, a, [sit
      ? { loja: loja, nome: vals[linha][c.nome], cargo: vals[linha][c.cargo], sit: sit, mot: mot, ini: ini, fim: fim, acao: pendente ? 'SOLICITADO — AGUARDA APROVAÇÃO' : (anterior.sit ? 'ALTERADO' : 'LANÇADO') }
      : { loja: loja, nome: vals[linha][c.nome], cargo: vals[linha][c.cargo], sit: anterior.sit, mot: anterior.mot, ini: anterior.ini, fim: anterior.fim, acao: 'EXCLUÍDO' }]);
    } catch (eHist) {}
    gravarCelulas_(sh, linha + 1, [
      [c.sit, sit ? nomeSituacao_(sit) : ''], [c.sitIni, ini], [c.sitFim, fim], [c.sitMot, sit ? mot : ''],
      [c.sitSt, !sit ? '' : pendente ? 'PENDENTE' : sit === 'FERIAS' ? 'APROVADO' : '']
    ]);
    conferirSituacao_(sh, linha + 1, c, sit, ini, fim, vals[linha][c.nome]);

    var fmt = function (x) { return x instanceof Date ? Utilities.formatDate(x, Session.getScriptTimeZone(), 'dd/MM/yyyy') : ''; };
    var evento = sit
      ? (pendente ? 'SOLICITADO: ' : '') + nomeSituacao_(sit) + ' ' + fmt(ini) + ' A ' + fmt(fim)
      : 'CANCELADO: ' + nomeSituacao_(anterior.sit) + ' ' + fmt(anterior.ini) + ' A ' + fmt(anterior.fim);
    registrarTrajetoria_(quem_(a), loja,
      [{ num: vals[linha][c.num], nome: vals[linha][c.nome], tipo: evento, de: '', para: vals[linha][c.cargo] }], sit ? mot : '');
    return { ok: true, pendente: pendente };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Grava células soltas de uma linha. Se a planilha tiver regra de validação na célula (lista suspensa, data…)
 * e recusar o valor, tira a regra só daquela célula, grava e coloca a regra de volta.
 * pares: [[coluna (0 = A), valor], ...]
 */
function gravarCelulas_(sh, linha, pares) {
  pares.forEach(function (p) {
    if (p[0] < 0) return;
    var cel = sh.getRange(linha, p[0] + 1), v = p[1];
    if (v instanceof Date) { try { cel.setNumberFormat('dd/MM/yyyy'); } catch (eF) {} }   // data fica como data (dd/mm/aaaa)
    try { cel.setValue(v); }
    catch (e) {
      var regra = null;
      try { regra = cel.getDataValidation(); } catch (e2) {}
      cel.clearDataValidations();
      try { cel.setValue(v); } finally { if (regra) { try { cel.setDataValidation(regra); } catch (e3) {} } }
    }
    // datas: confere se a planilha ficou com o valor (algumas regras/formatos apagam a data em silêncio)
    if (v instanceof Date) {
      SpreadsheetApp.flush();
      if (dataIso_(cel.getValue()) === dataIso_(v)) return;
      // 2ª tentativa: sem a regra de validação da célula (ela é que estava apagando a data)
      try { cel.clearDataValidations(); } catch (e4) {}
      try { cel.setNumberFormat('dd/MM/yyyy'); } catch (e5) {}
      try { cel.setValue(v); } catch (e6) {}
      SpreadsheetApp.flush();
      if (dataIso_(cel.getValue()) === dataIso_(v)) return;
      // 3ª tentativa: como texto dd/mm/aaaa (o site entende as duas formas)
      try { cel.setNumberFormat('@'); cel.setValue(Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy')); } catch (e7) {}
    }
  });
}

/**
 * As colunas de data da BASE (situação, admissão, nascimento) vão para o site sempre como "dd/mm/aaaa",
 * lendo o valor real da célula. Assim o site entende a data mesmo se a coluna estiver formatada como texto,
 * com hora ou no padrão americano.
 */
function normalizarDatasBase_(sh, m) {
  if (!sh || !m || m.length < 2) return;
  var h = m[0].map(chave_);
  var cols = ['SITUACAOINICIO', 'SITUACAOFIM', 'ADMISSAO', 'NASCIMENTO'].map(function (t) { return h.indexOf(t); }).filter(function (i) { return i >= 0; });
  if (!cols.length) return;
  var ini = Math.min.apply(null, cols), fim = Math.max.apply(null, cols);
  var v = sh.getRange(1, ini + 1, m.length, fim - ini + 1).getValues(), tz = Session.getScriptTimeZone();
  for (var i = 1; i < m.length; i++) {
    cols.forEach(function (c) {
      var x = v[i][c - ini];
      if (x instanceof Date && !isNaN(x)) { m[i][c] = Utilities.formatDate(x, tz, 'dd/MM/yyyy'); return; }
      var iso = String(x || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (iso) m[i][c] = iso[3] + '/' + iso[2] + '/' + iso[1];
    });
  }
}

/**
 * Confere se a planilha realmente ficou com a situação gravada (relendo a linha).
 * Se uma validação, proteção, fórmula ou outro script desfez, avisa na tela com a linha e o que ficou.
 */
function conferirSituacao_(sh, linhaPlanilha, c, sit, ini, fim, nome) {
  SpreadsheetApp.flush();
  var r = sh.getRange(linhaPlanilha, 1, 1, sh.getLastColumn()).getValues()[0];
  var okSit = chave_(r[c.sit]) === chave_(sit ? nomeSituacao_(sit) : '');
  var okIni = !sit || dataIso_(r[c.sitIni]) === dataIso_(ini);
  var okFim = !sit || dataIso_(r[c.sitFim]) === dataIso_(fim);
  if (okSit && okIni && okFim) return;
  var visto = function (v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy') : (String(v) || '(vazio)'); };
  var info = '';
  try {
    var cel = sh.getRange(linhaPlanilha, c.sitIni + 1), regra = cel.getDataValidation();
    info = ' Coluna INÍCIO (' + cel.getA1Notation() + '): formato "' + cel.getNumberFormat() + '"' +
      (regra ? ', validação ' + regra.getCriteriaType() : ', sem validação') +
      (cel.isPartOfMerge() ? ', célula MESCLADA' : '') + (cel.getFormula() ? ', tem fórmula' : '') + '.';
  } catch (eInfo) {}
  throw new Error('A planilha não aceitou a gravação de ' + nome + ' (aba BASE, linha ' + linhaPlanilha + '). ' +
    'Ficou: SITUAÇÃO = ' + visto(r[c.sit]) + ', INÍCIO = ' + visto(r[c.sitIni]) + ', FIM = ' + visto(r[c.sitFim]) + '.' + info +
    ' Mande um print desta mensagem para ajuste.');
}

/** Data da planilha (Date ou "dd/mm/aaaa") -> "aaaa-mm-dd" para o campo de data do site */
function dataIso_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
function nomeSituacao_(k) { return { FERIAS: 'FÉRIAS', LICENCA: 'LICENÇA', AFASTAMENTO: 'AFASTAMENTO', AVISO: 'AVISO' }[chave_(k)] || ''; }
function hojeMeioDia_() { var h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate(), 12); }
/** "aaaa-mm-dd" -> Date (meio-dia, para não virar o dia anterior por fuso) */
function dataDeIso_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : '';
}

function listarCargos_(mBase, c) {
  var vistos = {}, lista = [];
  function add(x) {
    x = String(x || '').trim().toUpperCase();
    if (x && x !== 'CARGO' && x !== 'CARGOS' && !vistos[chaveCargo_(x)]) { vistos[chaveCargo_(x)] = 1; lista.push(x); }
  }
  // 1º a aba CARGOS E SETORES, depois a coluna CARGOS da aba DADOS
  lerAbaCargos_().slice(1).forEach(function (r) { add(r[0]); });
  var dados = aba_(ABA_DADOS);
  if (dados) {
    var m = dados.getDataRange().getDisplayValues();
    var cab = linhaCabecalhoDados_(m);
    if (cab >= 0) {
      var h = m[cab].map(chave_);
      var j = h.indexOf('CARGOS') >= 0 ? h.indexOf('CARGOS') : h.lastIndexOf('CARGO');
      if (j >= 0) for (var i = cab + 1; i < m.length; i++) add(m[i][j]);
    }
  }
  for (var r = 1; r < mBase.length; r++) add(mBase[r][c.cargo]);
  return lista;
}

/** Última linha com algo escrito na coluna (ignora caixas de seleção vazias das outras colunas) */
function ultimaLinhaComDados_(sh, col) {
  var ult = sh.getLastRow();
  if (ult < 2) return 1;
  var v = sh.getRange(2, col, ult - 1, 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]).trim() !== '') return i + 2;
  return 1;
}

/** Caixa de seleção marcada ou texto "TRUE"/"VERDADEIRO"/"SIM"/"X"... */
function ehVerdadeiro_(v) {
  if (v === true) return true;
  var t = chave_(v);
  return t === 'TRUE' || t === 'VERDADEIRO' || t === 'SIM' || t === 'S' || t === 'X' || t === 'OK' || t === 'RESOLVIDO';
}

function chave_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function chaveCargo_(s) {
  var k = chave_(s);
  return /^AUX(ILIAR)?(DE)?DEP(OSITO)?$/.test(k) ? 'AUXDEPOSITO' : k;
}
function normalizar_(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ''); }
/** Nome de quem fez (coluna NOME da aba LOGIN; sem ela, o próprio login) */
function quem_(a) { return nomeProprio_(a.nome || String(a.login).split('@')[0].replace(/[._]+/g, ' ')); }
function numLoja_(l) { var m = String(l).match(/\d+/); return m ? parseInt(m[0], 10) : NaN; }
function nomeProprio_(s) {
  var peq = { DE: 1, DA: 1, DO: 1, DOS: 1, DAS: 1, E: 1 };
  return String(s).toLowerCase().split(/\s+/).map(function (p, i) {
    if (i > 0 && peq[p.toUpperCase()]) return p;
    return p.charAt(0).toUpperCase() + p.slice(1);
  }).join(' ');
}

// =====================================================================
// CONFIGURAÇÃO (rodar no editor)
// =====================================================================
/** Rode UMA vez: prepara as abas OBS_GERENTE e HISTORICO_FUNC e autoriza o script (a aba LOGIN não é alterada). */
function configurarAbas() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!aba_(ABA_ACESSO)) {
    var sh = ss.insertSheet(ABA_ACESSO);
    sh.getRange(1, 1, 1, CAB_ACESSO.length).setValues([CAB_ACESSO]).setFontWeight('bold');
  }
  abaObs_();
  abaHist_();
  getChaveSessao_();
  CacheService.getScriptCache().removeAll(['acessos', 'lojas']);
  Logger.log('Abas prontas. Cadastre os acessos na aba LOGIN.');
}

// =====================================================================
// Funções que gravam: ao terminar, apagam a leitura guardada do organograma (a próxima abertura já vem atualizada)
// =====================================================================
function salvarEstrutura() { try { return salvarEstruturaGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function responderObsGerente() { try { return responderObsGerenteGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function salvarObsGerente() { try { return salvarObsGerenteGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function salvarQuadroLoja() { try { return salvarQuadroLojaGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function transferirFuncionario() { try { return transferirFuncionarioGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function salvarPosicao() { try { return salvarPosicaoGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function efetivarAntecipado() { try { return efetivarAntecipadoGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function salvarParametros() { try { return salvarParametrosGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function decidirFerias() { try { return decidirFeriasGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
function lancarSituacao() { try { return lancarSituacaoGravar_.apply(this, arguments); } finally { limparCacheOrganograma_(); } }
