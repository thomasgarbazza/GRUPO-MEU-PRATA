// =====================================================================
// PORTAL DE INVENTÁRIO — Grupo Meu Prata
// Este código fica DENTRO da planilha "01. APURAÇÃO DE INVENTARIOS"
// (Extensões › Apps Script). Cada aba de loja (ex.: "🟢05", "✖️101") vira uma tela no portal.
// O emoji no começo do nome da aba é o STATUS do inventário (mesma legenda da aba DADOS).
// O STATUS É AUTOMÁTICO: sai da aba "PROGRAMAÇÃO INVENTÁRIOS" (datas programadas) comparada
// com o que já foi lançado na aba da loja. O portal acerta o emoji do nome da aba sozinho.
// =====================================================================

// ---------- CONFIGURAÇÃO ----------
// Planilha que tem a aba LOGIN (usuários e senhas). Vazio = usa a aba LOGIN desta própria planilha.
// Para usar os mesmos usuários do Portal principal, cole aqui o ID da planilha dele
// (o trecho entre /d/ e /edit no link da planilha).
var PLANILHA_LOGIN_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL_DE_LOGIN';

// QUEM PODE O QUÊ: só os usuários listados na coluna R da aba DADOS (desta planilha) podem TUDO —
// lançar e alterar valores, programar datas, confirmar/reabrir inventário e criar lojas.
// Todos os outros só VISUALIZAM. Escreva na coluna R o usuário igual ao da aba LOGIN (ex.: thomas.silva)
// ou só o primeiro nome (ex.: Thomas). Sem acento/maiúsculas importarem; o título da coluna é ignorado.
var ABA_EDITORES = 'DADOS';
var COLUNA_EDITORES = 'R';

// RESPONSÁVEL PELO FECHAMENTO: quem está nesta lista escolhe, para cada inventário em fechamento, UMA das pessoas
// da coluna R que vai confirmar o fechamento. Com responsável escolhido, só ele (e quem designa) clica em
// "Inventário concluído". Sem responsável, qualquer pessoa da coluna R confirma (como antes).
var QUEM_DESIGNA_FECHAMENTO = ['THOMAS'];
var ABA_DESIGNACOES = 'RESPONSÁVEL FECHAMENTO';

// ANÁLISE DO INVENTÁRIO: o portal lê os relatórios do sistema (balanço finalizado .txt / diferença de estoque .xlsx),
// calcula a análise (maiores faltas e sobras, possíveis trocas, não contados...) e guarda o RESULTADO nesta aba
// (1 linha por loja + inventário + tipo de relatório). Só quem está na coluna R da aba DADOS envia e vê.
var ABA_ANALISES = 'ANÁLISE INVENTÁRIOS';
// ESTRUTURA MERCADOLÓGICA (código do produto -> divisão e seção) e PERECÍVEIS (margens de açougue, padaria e FLV por mês)
var ABA_ESTRUTURA = 'ESTRUTURA MERC.';
var ABA_PERECIVEIS = 'PERECIVEIS';

// USUÁRIO DE LOJA vê SÓ a própria loja (sem visão geral, gráfico ou programação das outras).
// Como o portal sabe a loja do usuário (nesta ordem):
//   1) coluna com o título "LOJA" na aba LOGIN, se existir (ex.: 5, 05, "Loja 05"; vazio = vê todas)
//   2) o nome do usuário: "Meu Prata 05", "Loja 05", "LJ05", "MP 05", "Rede Fruti 101"
var RESTRINGIR_USUARIO_DE_LOJA = true;
var TITULO_COLUNA_LOJA = 'LOJA';

// Abas que NÃO são lojas, mesmo tendo número no nome
var ABA_PROGRAMACAO = 'PROGRAMAÇÃO INVENTÁRIOS';
var ABA_FECHAMENTOS = 'FECHAMENTO INVENTÁRIOS';
var ABA_HISTORICO_ALTERACOES = 'HISTÓRICO DE ALTERAÇÕES';
var ABAS_QUE_NAO_SAO_LOJA = ['DADOS', 'LIMPA', 'MARGENS', 'LOGIN', 'SOLICITACOES SENHA', 'HISTORICO DE ACESSO', ABA_HISTORICO_ALTERACOES, ABA_PROGRAMACAO, ABA_FECHAMENTOS, ABA_DESIGNACOES, ABA_ANALISES, ABA_ESTRUTURA, ABA_PERECIVEIS, 'PERECÍVEIS', 'ESTRUTURA MERCADOLÓGICA'];

// CONFIRMAÇÃO DE FECHAMENTO: depois da data do inventário, mesmo com os valores lançados, a loja fica
// "Em análise" até alguém clicar em "Inventário concluído" no portal (fica gravado na aba FECHAMENTO INVENTÁRIOS).
// Inventários com DATA FINAL antes desta data são antigos e já contam como fechados (não pedem confirmação).
var CONFIRMAR_FECHAMENTO_A_PARTIR_DE = '2026-10-01'; // aaaa-mm-dd

// Status do inventário = emoji no começo do nome da aba (calculado sozinho, ver calcularStatus_)
var STATUS_INVENTARIO = [
  { emoji: '📅', texto: 'Inventário programado' },               // a data do inventário ainda não chegou (qualquer distância)
  { emoji: '🔵', texto: 'Inventário em andamento' },             // HOJE é o dia do inventário
  { emoji: '🔴', texto: 'Inventário em análise' },
  { emoji: '✅', texto: 'Inventário concluído' },                // sem data prevista: o último inventário está concluído
  { emoji: '✖️', texto: 'Inventário pendente' },                 // loja sem nenhum inventário e sem data prevista
  { emoji: '❌', texto: 'Inventário não realizado' }
];
var DIAS_AVISO_PROXIMO = 30;     // 🟡 quando faltam até 30 dias para a data programada
var DIAS_TOLERANCIA = 7;         // a DATA FINAL lançada pode ficar até 7 dias antes da data programada
var DIAS_PARA_NAO_REALIZADO = 7; // passou a data e, 7 dias depois, nada lançado -> ❌
var RENOMEAR_ABAS_PELO_STATUS = true; // acerta o emoji no nome da aba quando o status muda
// Seções que precisam ter ESTOQUE FINAL e VENDA lançados para o inventário contar como fechado.
var SECOES_OBRIGATORIAS = ['MERCEARIA'];

// Seções que aparecem (e podem ser lançadas) no portal. Açougue, Padaria e FLV têm inventário separado,
// então ficam de fora (continuam na planilha, só não aparecem aqui). GERAL, MARGEM DE CONTRIBUIÇÃO e
// PARTICIPAÇÃO também ficam de fora porque somam as quatro seções.
var SECOES_NO_PORTAL = ['PERÍODO', 'MERCEARIA'];

// Linhas que têm uma caixa de comentário no portal; o texto é gravado como NOTA da célula
// (começo do nome da linha, sem acento/maiúsculas importarem)
var LINHAS_COM_NOTA = ['REVALORIZAÇÃO'];

var COLUNA_PRIMEIRO_PERIODO = 3; // C
var QTD_PERIODOS = 7;            // C até I
var ULTIMA_LINHA_LIDA = 130;

// FUSO HORÁRIO: as datas são lidas e gravadas no fuso DA PLANILHA (ex.: America/Sao_Paulo), e não no do
// projeto do script. Se fossem lidas no fuso do script (às vezes o dos EUA), a data 03/11 aparecia como 02/11.
var FUSO_ = null;
function fuso_() {
  if (!FUSO_) {
    try { FUSO_ = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(); } catch (erro) {}
    if (!FUSO_) FUSO_ = 'America/Sao_Paulo';
  }
  return FUSO_;
}
// 'aaaa-mm-dd' -> data à meia-noite no fuso da planilha (a célula mostra exatamente esse dia)
function dataDaPlanilha_(texto) {
  return Utilities.parseDate(String(texto).substring(0, 10), fuso_(), 'yyyy-MM-dd');
}

var SSO_VALIDADE_HORAS = 8;
var SESSAO_VALIDADE_HORAS = 12;

// =====================================================================
// PÁGINA
// =====================================================================
function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Inventário - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // pode abrir dentro do Portal principal
  definirIcone_(pagina);
  return pagina;
}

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

// =====================================================================
// CHAVES, SENHAS E PASSES (mesmo padrão dos outros portais)
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

// Chave do passe de sessão deste portal: usa a SSO_CHAVE; sem ela, cria uma chave só deste projeto
// (o portal funciona, só o login único com os outros portais fica desligado)
function chaveSessao_() {
  var props = PropertiesService.getScriptProperties();
  var chave = props.getProperty('SSO_CHAVE');
  if (chave) return chave + '|inventario';
  var local = props.getProperty('CHAVE_LOCAL_INVENTARIO');
  if (!local) {
    local = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CHAVE_LOCAL_INVENTARIO', local);
  }
  return local;
}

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
    if (esperada !== partes[1]) return null;
    // ATENÇÃO: base64DecodeWebSafe (DEcodificar)
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return null;
    return dados.u;
  } catch (erro) {
    return null;
  }
}

// Passe de sessão: o navegador manda em toda leitura e gravação (ninguém lança dados sem login)
function gerarTokenSessao_(usuario) {
  var dados = JSON.stringify({ u: usuario, exp: Date.now() + SESSAO_VALIDADE_HORAS * 3600 * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, chaveSessao_()));
}

function usuarioDaSessao_(tokenSessao) {
  var partes = (tokenSessao || '').toString().split('.');
  if (partes.length === 2 && Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], chaveSessao_())) === partes[1]) {
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (dados.u && dados.exp && Date.now() <= dados.exp) {
      // perfil guardado por pouco tempo: não precisa abrir a planilha de LOGIN e a aba DADOS a cada clique.
      // Externo: tempo menor (EXTERNO_PERFIL_MIN), para desativar a pessoa ou tirar o projeto dela valer em poucos minutos.
      var cache = CacheService.getScriptCache(), chave = 'perfil_v2_' + normalizarUsuario(dados.u);
      try { var guardado = cache.get(chave); if (guardado) return JSON.parse(guardado); } catch (erro) {}
      var linha = buscarUsuarioLogin_(dados.u);
      if (linha) {
        var p = perfil_(linha);
        try { cache.put(chave, JSON.stringify(p), (p.externo ? EXTERNO_PERFIL_MIN : PERFIL_CACHE_MIN) * 60); } catch (erro) {}
        return p;
      }
    }
  }
  throw new Error('SESSAO_EXPIRADA');
}

// quanto tempo o perfil (loja, editor, quem designa) fica guardado depois de conferido na planilha
var PERFIL_CACHE_MIN = 5;

function perfil_(linha) {
  if (linha.externo) return perfilExterno_(linha);
  var nivel = lerNivel_(linha.nivel);
  var loja = RESTRINGIR_USUARIO_DE_LOJA ? lojaDoUsuario_(linha) : null;
  var editor = usuarioEditor_(linha.nome);
  return {
    nome: linha.nome,
    nivel: nivel,
    loja: loja,
    podeEditar: loja === null && editor, // fora da lista da aba DADOS (e usuário de loja): só visualiza
    admin: loja === null && editor,
    // quem escolhe o responsável pelo fechamento de cada inventário (QUEM_DESIGNA_FECHAMENTO)
    podeDesignar: loja === null && editor && nomeNaLista_(linha.nome, QUEM_DESIGNA_FECHAMENTO)
  };
}

// está na coluna R da aba DADOS? (usuário completo, ou só o primeiro nome quando a célula tem uma palavra)
function usuarioEditor_(nome) {
  return nomeNaLista_(nome, listaEditores_());
}
// o usuário "nome" bate com algum item da lista? Item com uma palavra só = primeiro nome; senão, o usuário completo
function nomeNaLista_(nome, lista) {
  var limpa = function (t) { return (t || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };
  var usuario = limpa(nome).replace(/\s+/g, ''), primeiro = limpa(nome).split(/[\s.@_\-]+/)[0];
  return (lista || []).some(function (e) {
    var x = limpa(e);
    if (!x) return false;
    return x.replace(/\s+/g, '') === usuario || (!/[\s.@_\-]/.test(x) && x === primeiro);
  });
}
// pessoas que podem receber um fechamento: a lista da coluna R, sem o título da coluna
function responsaveisFechamento_() {
  var lista = listaEditores_().slice();
  if (lista.length && /USU[AÁ]RIO|EDITOR|RESPONS|NOME|PERMISS|ACESSO|LIBERAD/i.test(lista[0])) lista.shift();
  return lista;
}
var EDITORES_ = null;
function listaEditores_() {
  if (EDITORES_) return EDITORES_;
  EDITORES_ = [];
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_EDITORES);
    if (aba && aba.getLastRow() > 0) {
      EDITORES_ = aba.getRange(COLUNA_EDITORES + '1:' + COLUNA_EDITORES + aba.getLastRow()).getDisplayValues()
        .map(function (r) { return r[0]; }).filter(function (v) { return String(v).trim(); });
    }
  } catch (erro) {}
  return EDITORES_;
}

// loja do usuário: coluna LOJA da aba LOGIN (se existir) ou o nome · null = vê todas as lojas
function lojaDoUsuario_(linha) {
  var n = numeroDeLoja_(linha.loja);
  if (n !== null) return n;
  return numeroDeLoja_(linha.nome, true);
}
// 5 / "05" / "Loja 05" -> 5 · com soNome, só aceita "Meu Prata 05", "Loja 05", "LJ05", "MP 05", "Rede Fruti 101"
function numeroDeLoja_(valor, soNome) {
  if (typeof valor === 'number' && isFinite(valor) && valor > 0) return Math.floor(valor);
  var t = (valor === null || valor === undefined ? '' : valor).toString().trim();
  if (!t) return null;
  var m = soNome ? t.match(/\b(?:meu\s*prata|rede\s*fruti|loja|lj|mp)[\s\-_.]*0*(\d{1,3})\b/i) : t.match(/^\D*0*(\d{1,3})\D*$/);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

// ---------- Manter conectado (senha 1x por dia) ----------
function assinarDia_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, chaveSessao_() + '|manter-conectado'));
}

function marcaDaSenha_(senha) {
  return assinarDia_('senha:' + (senha === null || senha === undefined ? '' : senha).toString().trim()).substring(0, 16);
}

function gerarTokenDia_(linha) {
  var agora = new Date();
  var hms = Utilities.formatDate(agora, fuso_(), "HH:mm:ss").split(':');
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
    return comResumo_(montarSessao_(linha), linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

function entrarPorToken_(token) {
  var usuario = validarTokenSSO_(token);
  if (!usuario) return null;
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return null;
  registrarHistorico(linha.nome);
  // os dados das lojas já vão junto com a página (o portal não precisa de uma 2ª ida ao servidor ao abrir)
  return comResumo_(montarSessao_(linha), linha);
}

// =====================================================================
// ABA LOGIN  (A = Usuário · B = Senha em hash · E = Nível)
// =====================================================================
var COL_LOGIN_USUARIO = 0;
var COL_LOGIN_SENHA = 1;
var COL_LOGIN_NIVEL = 4;

// a planilha central é aberta UMA vez por chamada (abrir outra planilha é a parte mais lenta)
var PLANILHA_LOGIN_ = null;
function planilhaLogin_() {
  if (!PLANILHA_LOGIN_) PLANILHA_LOGIN_ = PLANILHA_LOGIN_ID ? SpreadsheetApp.openById(PLANILHA_LOGIN_ID) : SpreadsheetApp.getActiveSpreadsheet();
  return PLANILHA_LOGIN_;
}

// =====================================================================
// USUÁRIOS EXTERNOS (criados pelo ADM no Portal de Links)
// Planilha central de login, aba USUARIOS EXTERNOS: A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO)
// · E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS (IDs de implantação separados por espaço).
// Este projeto SÓ LÊ essa aba. O externo entra aqui se D = SIM e G tiver o ID deste projeto.
// O acesso não vence sozinho: vale enquanto estiver ATIVO e com o projeto liberado.
// Se o mesmo usuário existir na aba LOGIN, vale o da LOGIN. O externo nunca é editor nem ADM.
// =====================================================================
var ABA_EXTERNOS = 'USUARIOS EXTERNOS';
// ID deste projeto = trecho do link publicado entre /s/ e /exec
var ID_IMPLANTACAO = 'COLE_AQUI_O_ID_DA_IMPLANTACAO'; // trecho do link publicado entre /s/ e /exec
var EXTERNOS_CACHE_MIN = 3;  // lista de externos guardada por 3 min
var EXTERNO_PERFIL_MIN = 2;  // perfil do externo guardado por 2 min (3 + 2 = no máximo 5 min para valer uma desativação)
// PAPEL DO EXTERNO neste projeto: 'consulta' = vê os dados sem alterar nada (visualizador geral).
// Se o nome ou o usuário indicar uma loja ("Meu Prata 05"), vê só essa loja, como o usuário de loja.
var PAPEL_EXTERNO = 'consulta';

function idDesteProjeto_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO;
  try { var m = (ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\/(exec|dev)/); return m ? m[1] : ''; } catch (erro) { return ''; }
}

// lista dos externos (guardada por pouco tempo). Aba que não existe ou planilha fora do ar = lista vazia (os outros usuários seguem normais)
function lerExternos_() {
  var cache = CacheService.getScriptCache(), chave = 'externos_v1';
  try { var g = cache.get(chave); if (g) return JSON.parse(g); } catch (erro) {}
  var lista = [];
  try {
    var aba = planilhaLogin_().getSheetByName(ABA_EXTERNOS);
    if (!aba || aba.getLastRow() < 2) lista = [];
    else aba.getRange(2, 1, aba.getLastRow() - 1, 7).getValues().forEach(function (r) {
      var usuario = String(r[0] || '').trim();
      if (!usuario) return;
      lista.push({ usuario: usuario, hash: String(r[1] || '').trim().toLowerCase(), nome: String(r[2] || '').trim(),
        ativo: normalizarRotulo_(r[3]) === 'SIM', projetos: String(r[6] || '').split(/[\s,;]+/).filter(String) });
    });
  } catch (erro) {
    Logger.log('Usuários externos não lidos: ' + erro.message);
    return []; // não guarda a falha: tenta de novo na próxima vez
  }
  try { cache.put(chave, JSON.stringify(lista), EXTERNOS_CACHE_MIN * 60); } catch (erro) {}
  return lista;
}

// o externo pode entrar neste projeto? { ok, motivo }
function externoLiberado_(ext) {
  if (!ext.ativo) return { ok: false, motivo: 'está inativo (coluna D diferente de SIM)' };
  var id = idDesteProjeto_();
  if (!id) return { ok: false, motivo: 'o ID deste projeto não está configurado (ID_IMPLANTACAO)' };
  if (ext.projetos.indexOf(id) === -1) return { ok: false, motivo: 'este projeto não está na coluna G (PROJETOS LIBERADOS)' };
  if (!pareceHash_(ext.hash)) return { ok: false, motivo: 'a senha da coluna B não é um hash SHA-256' };
  return { ok: true, motivo: 'liberado' };
}

function acharExterno_(usuario) {
  var busca = normalizarUsuario(usuario || '');
  return lerExternos_().filter(function (e) { return normalizarUsuario(e.usuario) === busca; })[0] || null;
}

// externo no mesmo formato da linha da aba LOGIN (só quando liberado para este projeto)
function linhaDeExterno_(usuario) {
  var ext = acharExterno_(usuario);
  if (!ext || !externoLiberado_(ext).ok) return null;
  return { nome: ext.usuario, senha: ext.hash, nivel: '', loja: '', externo: true, nomeExibicao: ext.nome || ext.usuario };
}

// perfil do externo: sempre sem editar, sem ADM e sem designar fechamento (o que estiver escrito na planilha não muda isso)
function perfilExterno_(linha) {
  var loja = RESTRINGIR_USUARIO_DE_LOJA ? (numeroDeLoja_(linha.nome, true) || numeroDeLoja_(linha.nomeExibicao, true)) : null;
  return { nome: linha.nome, nivel: 999, loja: loja, podeEditar: false, admin: false, podeDesignar: false, externo: true, papel: PAPEL_EXTERNO };
}

// Rode no editor (Executar ▸ medirDesempenho): mostra no registro quanto tempo cada parte leva, sem cache e com cache.
// Não grava nada além do cache. Não devolve nada para quem chamar pelo navegador.
function medirDesempenho() {
  var linhas = [], t0;
  var medir = function (nome, fn) {
    t0 = Date.now();
    try { var r = fn(); linhas.push(nome + ': ' + (Date.now() - t0) + ' ms' + (r ? ' (' + r + ')' : '')); }
    catch (erro) { linhas.push(nome + ': ERRO depois de ' + (Date.now() - t0) + ' ms — ' + erro.message); }
  };
  var cache = CacheService.getScriptCache();
  cache.removeAll(['externos_v1', 'perdatas_v1', CHAVE_PERECIVEIS + '_n', CHAVE_ESTRUTURA + '_n', 'nomes_lojas_v1']);
  PLANILHA_LOGIN_ = null; EDITORES_ = null; NOMES_LOJAS_ = null; DESIGNACOES_ = null;
  medir('1. Abrir a planilha central de login', function () { planilhaLogin_(); });
  medir('2. Ler a aba LOGIN', function () { return planilhaLogin_().getSheetByName('LOGIN').getDataRange().getValues().length + ' linhas'; });
  medir('3. Ler a aba USUARIOS EXTERNOS', function () { return lerExternos_().length + ' externos'; });
  medir('4. Ler a aba DADOS (editores e nomes das lojas)', function () { listaEditores_(); nomesDasLojas_(); });
  medir('5. Ler programação, fechamentos e responsáveis', function () { lerProgramacao_(); lerFechamentos_(); lerDesignacoes_(); });
  var adm = { nome: 'medicao', nivel: 0, loja: null, podeEditar: true, admin: true, podeDesignar: false };
  medir('6. Visão geral SEM cache (lê todas as abas de loja)', function () { return montarResumo_(adm, true).lojas.length + ' lojas'; });
  medir('7. Visão geral COM cache', function () { return montarResumo_(adm, false).lojas.length + ' lojas'; });
  var info = abasDeLoja_()[0];
  medir('8. Abrir uma loja para editar (' + (info ? info.aba.getName() : '-') + ')', function () { if (info) lerLojaComStatus_(info, true); });
  medir('9. Perecíveis SEM cache', function () { return lerPereciveis_().linhas.length + ' linhas'; });
  medir('10. Datas de perecíveis (planilha 05 VENDAS)', function () { return Object.keys(datasPereciveis_()).length + ' setores'; });
  medir('11. Estrutura mercadológica SEM cache', function () { return Object.keys(lerEstrutura_().m).length + ' produtos'; });
  medir('12. Foto do usuário (pasta do organograma)', function () { cache.remove('fotos_organograma'); return lerFotosOrganograma_().length + ' fotos'; });
  Logger.log('TEMPOS (cada clique no portal soma a conferência do passe + a parte da tela):\n' + linhas.join('\n'));
}

// Rode no editor (Executar ▸ conferirUsuariosExternos): lista os externos e diz se cada um entra neste projeto e por quê.
// Mostra só o resultado no registro (não devolve nada para quem chamar pelo navegador).
function conferirUsuariosExternos() {
  CacheService.getScriptCache().remove('externos_v1');
  var linhas = ['ID deste projeto: ' + (idDesteProjeto_() || '(vazio)')];
  var lista = lerExternos_();
  if (!lista.length) linhas.push('Nenhum externo lido: a aba ' + ABA_EXTERNOS + ' não existe, está vazia ou a planilha central não abriu.');
  var login = {};
  try {
    var aba = planilhaLogin_().getSheetByName('LOGIN');
    if (aba) aba.getDataRange().getValues().slice(1).forEach(function (r) { if (r[COL_LOGIN_USUARIO]) login[normalizarUsuario(r[COL_LOGIN_USUARIO])] = true; });
  } catch (erro) {}
  lista.forEach(function (e) {
    var r = externoLiberado_(e);
    var texto = login[normalizarUsuario(e.usuario)] ? 'NÃO entra como externo: o mesmo usuário existe na aba LOGIN (vale o da LOGIN)'
      : (r.ok ? 'ENTRA (só consulta' + (perfilExterno_({ nome: e.usuario, nomeExibicao: e.nome }).loja ? ', só a loja ' + perfilExterno_({ nome: e.usuario, nomeExibicao: e.nome }).loja : ', todas as lojas') + ')' : 'NÃO entra: ' + r.motivo);
    linhas.push('• ' + e.usuario + (e.nome ? ' (' + e.nome + ')' : '') + ' — ' + texto);
  });
  Logger.log(linhas.join('\n'));
}

function normalizarUsuario(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// procura na aba LOGIN; se não achar, na aba USUARIOS EXTERNOS (só externos liberados para este projeto)
function buscarUsuarioLogin_(usuario) {
  var padrao = buscarUsuarioPadrao_(usuario);
  if (padrao) return padrao;
  return linhaDeExterno_(usuario);
}

function buscarUsuarioPadrao_(usuario) {
  var aba = planilhaLogin_().getSheetByName("LOGIN");
  if (!aba) return null;
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(usuario);
  var colLoja = dados[0].map(function (t) { return (t || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase(); }).indexOf(TITULO_COLUNA_LOJA);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === usuarioBusca) {
      return { nome: dados[i][COL_LOGIN_USUARIO].toString().trim(), senha: dados[i][COL_LOGIN_SENHA], nivel: dados[i][COL_LOGIN_NIVEL],
               loja: colLoja >= 0 ? dados[i][colLoja] : '' };
    }
  }
  return null;
}

function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

function montarSessao_(linha) {
  var token = "", tokenErro = "";
  try { token = gerarTokenSSO_(linha.nome); } catch (erro) { tokenErro = erro.message; }
  var tokenDia = "";
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  var p = perfil_(linha);
  return {
    sucesso: true,
    usuario: linha.nome,
    foto: fotoDoUsuario_(linha.nome),
    nivelAcesso: p.nivel,
    loja: p.loja,
    podeEditar: p.podeEditar,
    admin: p.admin,
    podeDesignar: p.podeDesignar,
    externo: !!p.externo,
    nomeExibicao: linha.nomeExibicao || linha.nome, // externo: o NOME da coluna C no "Olá"
    sessao: gerarTokenSessao_(linha.nome),
    token: token,
    tokenDia: tokenDia,
    tokenErro: tokenErro
  };
}

function realizarLogin(usuario, senha) {
  if (!planilhaLogin_().getSheetByName("LOGIN")) {
    return { sucesso: false, mensagem: "Aba 'LOGIN' não encontrada. Confira PLANILHA_LOGIN_ID no Código.gs." };
  }
  aplicarTrocaAprovada_(usuario);
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) {
    // externo que existe mas não está liberado aqui: só conta o motivo depois de a senha conferir
    var ext = acharExterno_(usuario);
    if (ext && pareceHash_(ext.hash) && senhaConfere_(senha, ext.hash)) {
      return { sucesso: false, mensagem: ext.ativo ? "Seu usuário externo não está liberado para o Portal de Inventário. Peça ao ADM no Portal de Links." : "Seu usuário externo está desativado. Fale com o ADM do Portal de Links." };
    }
    return { sucesso: false, mensagem: ext ? "Senha incorreta." : "Usuário não encontrado no sistema." };
  }
  if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: "Senha incorreta." };
  registrarHistorico(linha.nome);
  return comResumo_(montarSessao_(linha), linha);
}

// Já manda os dados das lojas junto com o login (economiza uma ida ao servidor ao abrir o portal).
// Se der erro aqui, o portal busca os dados depois, como antes.
function comResumo_(sessao, linha) {
  try { sessao.resumo = montarResumo_(perfil_(linha), false); } catch (erro) {}
  return sessao;
}

function registrarHistorico(usuario) {
  try {
    var planilha = planilhaLogin_();
    var abaHist = planilha.getSheetByName("HISTORICO DE ACESSO");
    if (!abaHist) {
      abaHist = planilha.insertSheet("HISTORICO DE ACESSO");
      abaHist.appendRow(["USUÁRIO", "DATA", "HORA", "PORTAL"]);
    }
    var agora = new Date();
    abaHist.appendRow([usuario, Utilities.formatDate(agora, fuso_(), "dd/MM/yyyy"),
                       Utilities.formatDate(agora, fuso_(), "HH:mm:ss"), 'INVENTÁRIO']);
  } catch (erro) {}
}

// ---------- Troca de senha por solicitação ----------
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
  return Utilities.formatDate(new Date(), fuso_(), "dd/MM/yyyy HH:mm:ss");
}

function solicitarTrocaSenha(usuario, senhaAtual, novaSenha) {
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: "Usuário não encontrado." };
  // externo: a senha é cuidada pelo ADM no Portal de Links (este projeto nunca grava nada sobre externos)
  if (linha.externo) return { sucesso: false, mensagem: "Usuário externo: a troca de senha é feita pelo ADM no Portal de Links." };
  if (!senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: "A senha atual está incorreta." };
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: "A nova senha precisa ter pelo menos 4 caracteres." };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: "A nova senha é igual à atual." };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(linha.nome);
  var novoHash = gerarHashSHA256_(nova);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][1] && normalizarUsuario(dados[i][1]) === usuarioBusca && statusPedido_(dados[i][3]) === 'PENDENTE') {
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
    var abaLogin = planilhaLogin_().getSheetByName("LOGIN");
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === usuarioBusca) {
        abaLogin.getRange(j + 1, COL_LOGIN_SENHA + 1).setValue(novoHash.toLowerCase());
        var colData = colunaDataTrocaSenha_(login[0]);
        if (colData) abaLogin.getRange(j + 1, colData).setValue(agoraTexto_());
        aprovadas.forEach(function (k) { aba.getRange(k + 1, 4, 1, 2).setValues([['APLICADO', agoraTexto_()]]); });
        return;
      }
    }
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// ---------- Foto do usuário (mesma pasta do organograma) ----------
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
// INVENTÁRIO — LEITURA DAS ABAS DE LOJA
// =====================================================================

// "🟢05" -> { numero: 5, codigo: '05', emoji: '🟢' }  ·  abas sem número no fim -> null
function identificarAba_(nome) {
  var limpo = nome.toString().trim();
  if (ABAS_QUE_NAO_SAO_LOJA.some(function (n) { return n.toUpperCase() === limpo.toUpperCase(); })) return null;
  var m = limpo.match(/^(\D*?)\s*(\d+)\s*$/);
  if (!m) return null;
  var prefixo = m[1].trim();
  if (/[A-Za-z]/.test(prefixo)) return null; // só emoji/símbolo antes do número
  return { numero: Number(m[2]), codigo: m[2], emoji: prefixo };
}

function statusDoEmoji_(emoji) {
  var limpo = (emoji || '').replace(/️/g, '');
  for (var i = 0; i < STATUS_INVENTARIO.length; i++) {
    if (STATUS_INVENTARIO[i].emoji.replace(/️/g, '') === limpo) return STATUS_INVENTARIO[i];
  }
  return { emoji: emoji || '', texto: emoji ? 'Status ' + emoji : 'Sem status' };
}

function abasDeLoja_() {
  var lista = [];
  SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(function (aba) {
    var id = identificarAba_(aba.getName());
    if (id) { id.aba = aba; lista.push(id); }
  });
  lista.sort(function (a, b) { return a.numero - b.numero; });
  return lista;
}

// Acha a aba pelo nome; se o emoji do nome mudou (status automático), acha pelo número da loja
function abaPorNome_(nome) {
  var achada = null;
  var lojas = abasDeLoja_();
  lojas.forEach(function (l) { if (l.aba.getName() === nome) achada = l; });
  if (!achada) {
    var id = identificarAba_(nome || '');
    if (id) lojas.forEach(function (l) { if (l.numero === id.numero) achada = l; });
  }
  if (!achada) throw new Error('A aba "' + nome + '" não foi encontrada (pode ter sido renomeada). Clique em Atualizar.');
  return achada;
}

// Fórmula feita só de números, como "=21432.66+27065.76": conta como valor digitado (pode ser editada)
function formulaSoNumeros_(f) {
  return /^=\s*[-+]?[\d.,]+(\s*[-+*\/]\s*[\d.,]+)*\s*$/.test(f || '');
}

// CONTAS DIGITADAS NA CÉLULA (ex.: =9591664,5-686584,1)
// A planilha em português usa VÍRGULA como decimal. O portal trabalha com PONTO por dentro
// e converte na leitura e na gravação. (Fórmula só de números não tem vírgula de argumento,
// então toda vírgula aqui é decimal.)
function formulaParaPonto_(f) {
  return String(f || '').replace(/\s+/g, '').replace(/,/g, '.');
}
var DECIMAL_VIRGULA_ = null;
function decimalVirgula_() {
  if (DECIMAL_VIRGULA_ === null) {
    var loc = '';
    try { loc = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetLocale() || ''; } catch (erro) {}
    // inglês e alguns idiomas asiáticos usam ponto; português, espanhol, francês, alemão etc. usam vírgula
    DECIMAL_VIRGULA_ = !/^(en|ja|zh|ko|th|he|hi|ms|fil)/i.test(loc);
  }
  return DECIMAL_VIRGULA_;
}
function formulaNaPlanilha_(fPonto) {
  return decimalVirgula_() ? fPonto.replace(/\./g, ',') : fPonto;
}

// DATAS: usa o texto que a célula MOSTRA ("22/11/2026"), assim o dia nunca muda por causa de fuso horário.
// Só se a célula não mostrar dd/mm/aaaa é que usa o valor de data (no fuso da planilha).
function dataDaCelula_(v, exibido) {
  var m = (exibido || '').toString().match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    var ano = m[3].length === 2 ? '20' + m[3] : m[3];
    return ano + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  return Utilities.formatDate(v, fuso_(), 'yyyy-MM-dd');
}

function converterValor_(v, exibido) {
  if (v instanceof Date) return 'D:' + dataDaCelula_(v, exibido);
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  var t = v.toString().trim();
  return t === '' ? null : t;
}

function linhaComNota_(rotulo) {
  var r = normalizarRotulo_(rotulo);
  return LINHAS_COM_NOTA.some(function (x) { return r.indexOf(normalizarRotulo_(x)) === 0; });
}

function secaoNoPortal_(secao) {
  var s = normalizarRotulo_(secao);
  return SECOES_NO_PORTAL.some(function (x) { return normalizarRotulo_(x) === s; });
}

// Nome da linha como aparece NO PORTAL (a planilha não muda): "REVALORIZAÇÃO (PLANILHA EXCEL)" -> "REVALORIZAÇÃO COMERCIAL"
function rotuloNoPortal_(rotulo) {
  return String(rotulo).replace(/\s*\(\s*PLANILHA\s+(DE\s+|DO\s+)?EXCEL\s*\)\s*/i, ' COMERCIAL').trim();
}

// Lê uma aba de loja (só as seções de SECOES_NO_PORTAL). comDetalhes = true traz também quais células podem ser editadas.
function lerLoja_(info, comDetalhes) {
  var aba = info.aba;
  var n = Math.min(Math.max(aba.getLastRow(), 4), ULTIMA_LINHA_LIDA);
  var faixa = aba.getRange(1, 1, n, COLUNA_PRIMEIRO_PERIODO - 1 + QTD_PERIODOS);
  var valores = faixa.getValues();
  var exibidos = aba.getRange(1, 1, Math.min(n, 4), COLUNA_PRIMEIRO_PERIODO - 1 + QTD_PERIODOS).getDisplayValues(); // datas das linhas 2 e 3, como aparecem
  var formulas = comDetalhes ? faixa.getFormulas() : null;
  var notas = faixa.getNotes(); // comentário das linhas de LINHAS_COM_NOTA (aparece também no resumo)

  // títulos de seção (AÇOUGUE, PADARIA...) são as linhas mescladas a partir da coluna B
  var titulos = {};
  aba.getRange(1, 2, n, QTD_PERIODOS + 1).getMergedRanges().forEach(function (m) {
    if (m.getColumn() === 2 && m.getNumColumns() > 1) titulos[m.getRow()] = true;
  });

  var linhas = [];
  var secao = 'PERÍODO';
  for (var r = 2; r <= n; r++) {
    var rotulo = (valores[r - 1][1] || '').toString().trim();
    if (!rotulo) continue;
    if (titulos[r]) { secao = rotulo; continue; }
    if (!secaoNoPortal_(secao)) continue;
    var vals = [], edit = [], somas = [];
    for (var c = 0; c < QTD_PERIODOS; c++) {
      var col = COLUNA_PRIMEIRO_PERIODO - 1 + c;
      vals.push(converterValor_(valores[r - 1][col], r <= exibidos.length ? exibidos[r - 1][col] : ''));
      if (comDetalhes) {
        var f = formulas[r - 1][col];
        var podeEditar = !f || formulaSoNumeros_(f);
        edit.push(podeEditar ? 1 : 0);
        somas.push(f && podeEditar ? formulaParaPonto_(f) : ''); // sempre com ponto decimal para o portal
      }
    }
    var linha = { r: r, rotulo: rotuloNoPortal_(rotulo), secao: secao, x: !!(valores[r - 1][0] || '').toString().trim(), v: vals };
    if (comDetalhes) { linha.e = edit; if (somas.join('')) linha.k = somas; }
    if (linhaComNota_(rotulo)) {
      linha.n = [];
      for (var cn = 0; cn < QTD_PERIODOS; cn++) linha.n.push((notas[r - 1][COLUNA_PRIMEIRO_PERIODO - 1 + cn] || '').toString());
    }
    linhas.push(linha);
  }

  var b1 = (valores[0][1] || '').toString().split(/\r?\n/);
  var st = statusDoEmoji_(info.emoji);
  return {
    aba: aba.getName(),
    numero: info.numero,
    codigo: info.codigo,
    emoji: st.emoji,
    status: st.texto,
    nome: (b1[0] || ('PRATA ' + info.codigo)).trim(),
    gerente: (b1.slice(1).join(' ') || '').trim(),
    linhas: linhas
  };
}

// NOME DA LOJA: aba DADOS, coluna A = número da loja, coluna M = nome (vazio = usa o nome da célula B1 da aba da loja)
var COLUNA_NOME_LOJA = 'M';
// lojas que têm outro número na aba DADOS: loja 101 = linha 26 · loja 102 = linha 27
var NUMERO_NA_ABA_DADOS = { 101: 26, 102: 27 };
var NOMES_LOJAS_ = null;
function nomesDasLojas_() {
  if (NOMES_LOJAS_) return NOMES_LOJAS_;
  // os nomes mudam pouco: ficam guardados 30 min (editar a aba DADOS apaga o guardado, ver onEdit)
  var cache = CacheService.getScriptCache();
  try { var g = cache.get('nomes_lojas_v1'); if (g) { NOMES_LOJAS_ = JSON.parse(g); return NOMES_LOJAS_; } } catch (erro) {}
  NOMES_LOJAS_ = {};
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DADOS');
    var n = aba ? aba.getLastRow() : 0;
    if (n) {
      var numeros = aba.getRange('A1:A' + n).getDisplayValues(), nomes = aba.getRange(COLUNA_NOME_LOJA + '1:' + COLUNA_NOME_LOJA + n).getDisplayValues();
      for (var i = 0; i < n; i++) {
        var num = String(numeros[i][0]).trim(), nome = String(nomes[i][0]).trim();
        if (/^\d{1,3}$/.test(num) && nome && Number(num) > 0) NOMES_LOJAS_[Number(num)] = nome;
      }
      try { cache.put('nomes_lojas_v1', JSON.stringify(NOMES_LOJAS_), 30 * 60); } catch (erro) {}
    }
  } catch (erro) {}
  return NOMES_LOJAS_;
}

function lojasPermitidas_(perfil) {
  return abasDeLoja_().filter(function (l) { return perfil.loja === null || l.numero === perfil.loja; });
}

// Lê a loja e já calcula o status pela programação (e acerta o emoji do nome da aba)
function lerLojaComStatus_(info, comDetalhes, programacao, fechamentos, jaLida) {
  var loja = jaLida || lerLoja_(info, comDetalhes);
  if (jaLida) loja.aba = info.aba.getName(); // o nome pode ter mudado (emoji do status) depois de guardar no cache
  var nomeCadastro = nomesDasLojas_()[NUMERO_NA_ABA_DADOS[info.numero] || info.numero];
  // nome oficial da loja: coluna M da aba DADOS, sempre com o número da loja na frente ("05 - JARDIM")
  if (nomeCadastro) loja.nome = /^0*\d+\b/.test(nomeCadastro) ? nomeCadastro : info.codigo + ' - ' + nomeCadastro;
  var fech = (fechamentos || lerFechamentos_())[info.numero] || [];
  var st = calcularStatus_(loja, (programacao || lerProgramacao_())[info.numero] || [], hojeTexto_(), fech);
  loja.emoji = st.emoji;
  loja.status = st.texto;
  loja.motivo = st.motivo;
  loja.proxima = st.proxima ? 'D:' + st.proxima : null;
  loja.ultimo = st.ultimo ? 'D:' + st.ultimo : null;
  loja.aguardaConfirmacao = st.aguardaConfirmacao ? 'D:' + st.aguardaConfirmacao : null; // data do inventário a confirmar
  var desig = st.aguardaConfirmacao ? designacaoDe_(info.numero, st.aguardaConfirmacao) : null;
  loja.responsavelFechamento = desig ? { nome: desig.resp, por: desig.por, em: desig.em } : null;
  // responsáveis já escolhidos para as datas (inclusive as programadas, antes do inventário acontecer)
  loja.designacoes = (lerDesignacoes_()[info.numero] || []).map(function (d) { return { data: 'D:' + d.data, nome: d.resp }; });
  loja.fechamentos = fech.map(function (f) { return { linha: f.linha, data: 'D:' + f.data, por: f.por, em: f.em, obs: f.obs }; });
  if (RENOMEAR_ABAS_PELO_STATUS && st.emoji.replace(/\uFE0F/g, '') !== (info.emoji || '').replace(/\uFE0F/g, '')) {
    try {
      info.aba.setName(st.emoji + info.codigo);
      info.emoji = st.emoji;
      loja.aba = info.aba.getName();
    } catch (erro) {} // outra aba com o mesmo nome: mantém o nome antigo
  }
  return loja;
}

// =====================================================================
// CACHE (deixa o portal rápido para abrir)
// O que foi lido de cada aba de loja fica guardado por até 6 horas. É apagado sozinho quando a aba muda:
// pelo portal (salvarAlteracoes) ou direto na planilha (onEdit, logo abaixo). O botão ↻ Atualizar relê tudo.
// =====================================================================
var CACHE_HORAS = 6;
function chaveCache_(aba) { return 'inv_v5_' + aba.getSheetId(); } // v5: nomes de linha do portal (Revalorização comercial)

function limparCacheLoja_(aba) {
  try { CacheService.getScriptCache().remove(chaveCache_(aba)); } catch (erro) {}
}

// Gatilho simples do Google: roda sozinho quando alguém edita a planilha à mão
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var aba = e.range.getSheet();
    limparCacheLoja_(aba);
    // abas de consulta: perecíveis e estrutura mercadológica são relidas na próxima vez
    var nome = normalizarRotulo_(aba.getName()).replace(/\s+/g, ' ');
    if (nome === normalizarRotulo_(ABA_PERECIVEIS)) CacheService.getScriptCache().remove(CHAVE_PERECIVEIS + '_n');
    if (nome.indexOf('ESTRUTURA MERC') === 0) CacheService.getScriptCache().remove(CHAVE_ESTRUTURA + '_n');
    if (nome === 'DADOS') CacheService.getScriptCache().remove('nomes_lojas_v1');
  } catch (erro) {}
}

// Guarda um resultado grande no cache do Google, em pedaços (cada item aceita no máximo 100 KB).
// forcar = true relê (botão ↻). Se não couber no cache, só devolve o resultado.
var CHAVE_PERECIVEIS = 'perec_v1', CHAVE_ESTRUTURA = 'estr_v1';
function cacheGrande_(chave, horas, gerar, forcar) {
  var cache = CacheService.getScriptCache(), PEDACO = 40000;
  if (!forcar) {
    try {
      var n = Number(cache.get(chave + '_n'));
      if (n) {
        var chaves = [];
        for (var i = 0; i < n; i++) chaves.push(chave + '_' + i);
        var got = cache.getAll(chaves), txt = '', inteiro = true;
        chaves.forEach(function (k) { if (got[k] === undefined || got[k] === null) inteiro = false; else txt += got[k]; });
        if (inteiro) return JSON.parse(txt);
      }
    } catch (erro) {}
  }
  var obj = gerar(), json = JSON.stringify(obj), partes = Math.max(1, Math.ceil(json.length / PEDACO));
  if (partes <= 60) {
    var novo = {};
    for (var j = 0; j < partes; j++) novo[chave + '_' + j] = json.substr(j * PEDACO, PEDACO);
    try { cache.putAll(novo, horas * 3600); cache.put(chave + '_n', String(partes), horas * 3600); } catch (erro) {}
  }
  return obj;
}

// Lê várias lojas de uma vez, usando o cache quando possível (1 chamada ao cache para todas)
function lerLojasComCache_(infos, forcar) {
  var cache = CacheService.getScriptCache();
  var chaves = infos.map(function (l) { return chaveCache_(l.aba); });
  var guardadas = forcar ? {} : (cache.getAll(chaves) || {});
  var novas = {};
  var lidas = infos.map(function (l, i) {
    var txt = guardadas[chaves[i]];
    if (txt) { try { return JSON.parse(txt); } catch (erro) {} }
    var loja = lerLoja_(l, false);
    var json = JSON.stringify(loja);
    if (json.length < 90000) novas[chaves[i]] = json; // limite do cache do Google: 100 KB por item
    return loja;
  });
  if (Object.keys(novas).length) { try { cache.putAll(novas, CACHE_HORAS * 3600); } catch (erro) {} }
  return lidas;
}

// Tudo o que a visão geral precisa (todas as lojas que o usuário pode ver).
// forcar = true (botão Atualizar) ignora o cache e relê as abas.
function getResumo(tokenSessao, forcar) {
  return montarResumo_(usuarioDaSessao_(tokenSessao), forcar);
}

function montarResumo_(perfil, forcar) {
  var programacao = lerProgramacao_();
  var fechamentos = lerFechamentos_();
  var lojas = lojasPermitidas_(perfil);
  var lidas = lerLojasComCache_(lojas, forcar);
  var agenda = [];
  Object.keys(programacao).forEach(function (n) {
    if (perfil.loja === null || Number(n) === perfil.loja) programacao[n].forEach(function (p) { agenda.push(p); });
  });
  return {
    perfil: perfil,
    statusOpcoes: STATUS_INVENTARIO,
    regras: { proximo: DIAS_AVISO_PROXIMO, tolerancia: DIAS_TOLERANCIA, naoRealizado: DIAS_PARA_NAO_REALIZADO, confirmarDesde: CONFIRMAR_FECHAMENTO_A_PARTIR_DE },
    responsaveis: perfil.podeDesignar ? responsaveisFechamento_() : [], // quem pode receber um fechamento
    programacao: agenda.map(function (p) { return { linha: p.linha, loja: p.loja, data: 'D:' + p.data, obs: p.obs, por: p.por }; }),
    lojas: lojas.map(function (l, i) { return ocultarParaLoja_(perfil, lerLojaComStatus_(l, false, programacao, fechamentos, lidas[i])); })
  };
}

// USUÁRIO DE LOJA só vê os números de inventário FECHADO: DATA FINAL já passada e fechamento confirmado no botão
// "Inventário concluído" (inventários antes de CONFIRMAR_FECHAMENTO_A_PARTIR_DE contam como confirmados).
// Período em andamento, em análise ou aguardando confirmação: os valores nem saem do servidor (ficam vazios);
// só as datas do período continuam. loja.ocultos = colunas escondidas (o portal mostra o aviso no lugar).
function ocultarParaLoja_(perfil, loja) {
  if (!perfil || perfil.loja === null || !loja) return loja;
  var hoje = hojeTexto_();
  var fim = loja.linhas.filter(function (l) { return normalizarRotulo_(l.rotulo) === 'DATA FINAL'; })[0];
  var confirmadas = (loja.fechamentos || []).map(function (f) { return String(f.data).replace(/^D:/, ''); });
  loja.ocultos = [];
  for (var c = 0; c < QTD_PERIODOS; c++) {
    var v = fim ? fim.v[c] : null;
    var d = typeof v === 'string' && v.indexOf('D:') === 0 ? v.substring(2) : null;
    var fechado = d && d < hoje && (d < CONFIRMAR_FECHAMENTO_A_PARTIR_DE ||
      confirmadas.some(function (x) { return Math.abs(diasEntre_(x, d)) <= DIAS_TOLERANCIA; }));
    if (fechado) continue;
    loja.ocultos.push(c);
    loja.linhas.forEach(function (l) {
      if (normalizarRotulo_(l.secao) === 'PERIODO') return; // datas e dias do período continuam
      l.v[c] = null;
      if (l.k) l.k[c] = '';
      if (l.n) l.n[c] = '';
      if (l.e) l.e[c] = 0;
    });
  }
  return loja;
}

// Uma loja, com as células editáveis marcadas
function getLoja(tokenSessao, nomeAba) {
  var perfil = usuarioDaSessao_(tokenSessao);
  var info = abaPorNome_(nomeAba);
  if (perfil.loja !== null && info.numero !== perfil.loja) throw new Error('Você só tem acesso à loja ' + perfil.loja + '.');
  // quem só visualiza não precisa das fórmulas/células editáveis: usa a leitura guardada no cache (bem mais rápido)
  if (!perfil.podeEditar) return ocultarParaLoja_(perfil, lerLojaComStatus_(info, false, null, null, lerLojasComCache_([info], false)[0]));
  return ocultarParaLoja_(perfil, lerLojaComStatus_(info, true));
}

// =====================================================================
// STATUS AUTOMÁTICO
// Compara as datas programadas (aba PROGRAMAÇÃO INVENTÁRIOS) com o que está lançado na aba da loja.
// Um inventário programado conta como REALIZADO quando existe um período com DATA FINAL
// a partir de (data programada - DIAS_TOLERANCIA).
//   ❌ Não realizado : a data programada passou há mais de DIAS_PARA_NAO_REALIZADO dias e não há DATA FINAL lançada
//   🔴 Em análise    : a data programada passou e falta lançar a DATA FINAL, ou o último inventário está
//                      com seções sem ESTOQUE FINAL / VENDA lançados, ou ainda não teve o fechamento
//                      confirmado no botão "Inventário concluído" (aba FECHAMENTO INVENTÁRIOS)
//   🔵 Em andamento  : HOJE é o dia do inventário
//   ✅ Concluído     : não há data prevista; o último inventário foi lançado completo
//   ✖️ Pendente      : loja sem nenhum inventário lançado e sem data prevista
//   📅 Programado    : o dia do próximo inventário ainda não chegou (e o último foi lançado e confirmado)
// No calendário: a próxima data = "programado"; as seguintes = "futuro"; o próprio dia = "em andamento".
// =====================================================================
function hojeTexto_() {
  return Utilities.formatDate(new Date(), fuso_(), 'yyyy-MM-dd');
}

function diasEntre_(de, ate) { // 'yyyy-MM-dd' -> número de dias de "de" até "ate"
  var a = de.split('-'), b = ate.split('-');
  return Math.round((Date.UTC(+b[0], b[1] - 1, +b[2]) - Date.UTC(+a[0], a[1] - 1, +a[2])) / 86400000);
}

function dataCurta_(d) { var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

function normalizarRotulo_(t) {
  return (t || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
}

function calcularStatus_(loja, agenda, hoje, fechamentos) {
  var porTexto = function (emoji) { return statusDoEmoji_(emoji).texto; };
  var aguarda = null; // data do inventário que espera o clique em "Inventário concluído"
  var res = function (emoji, motivo) { return { emoji: emoji, texto: porTexto(emoji), motivo: motivo, proxima: proxima, ultimo: ultimoFim, aguardaConfirmacao: aguarda }; };

  // último período com DATA FINAL lançada
  var linhaFim = loja.linhas.filter(function (l) { return normalizarRotulo_(l.rotulo) === 'DATA FINAL'; })[0];
  // DATA FINAL que ainda não chegou = período em andamento (foi digitada antes): não conta como inventário feito,
  // mas vale como data prevista se ela não estiver na programação
  var ultimoFim = null, colFim = -1, fimFuturo = null;
  if (linhaFim) linhaFim.v.forEach(function (v, c) {
    if (typeof v !== 'string' || v.indexOf('D:') !== 0) return;
    var d = v.substring(2);
    if (d > hoje) { if (!fimFuturo || d < fimFuturo) fimFuturo = d; return; }
    if (!ultimoFim || d >= ultimoFim) { ultimoFim = d; colFim = c; }
  });

  var datas = agenda.map(function (a) { return a.data; });
  if (fimFuturo && datas.indexOf(fimFuturo) === -1) datas.push(fimFuturo);
  datas.sort();
  var passadas = datas.filter(function (d) { return d <= hoje; });
  var futuras = datas.filter(function (d) { return d > hoje; });
  var passada = passadas.length ? passadas[passadas.length - 1] : null;
  var proxima = futuras.length ? futuras[0] : null;

  // 0) hoje é o dia do inventário (data programada ou DATA FINAL = hoje)
  if (passada === hoje || ultimoFim === hoje) return res('🔵', 'Inventário acontecendo hoje (' + dataCurta_(hoje) + ').');

  // 1) data programada já passou e não há DATA FINAL perto dela
  if (passada && !(ultimoFim && diasEntre_(passada, ultimoFim) >= -DIAS_TOLERANCIA)) {
    var atraso = diasEntre_(passada, hoje);
    if (atraso > DIAS_PARA_NAO_REALIZADO) return res('❌', 'Programado para ' + dataCurta_(passada) + ' e nada foi lançado (' + atraso + ' dias atrás).');
    return res('🔴', 'Programado para ' + dataCurta_(passada) + ': aguardando lançar a DATA FINAL e os valores.');
  }

  // 2) último inventário lançado pela metade
  if (colFim >= 0) {
    var faltando = SECOES_OBRIGATORIAS.filter(function (sec) {
      var s = normalizarRotulo_(sec);
      var da = loja.linhas.filter(function (l) { return normalizarRotulo_(l.secao) === s; });
      var est = da.filter(function (l) { return normalizarRotulo_(l.rotulo) === 'ESTOQUE FINAL'; })[0];
      var venda = da.filter(function (l) { return normalizarRotulo_(l.rotulo) === 'TOTAL VENDA'; })[0];
      var ok = function (l) { return l && typeof l.v[colFim] === 'number' && l.v[colFim] !== 0; };
      return da.length && !(ok(est) && ok(venda));
    });
    if (faltando.length) return res('🔴', 'Inventário de ' + dataCurta_(ultimoFim) + ' sem lançamento completo: falta ' + faltando.join(', ') + ' (estoque final / venda).');

    // 2b) valores lançados, mas o fechamento ainda não foi confirmado (botão "Inventário concluído")
    var confirmado = (fechamentos || []).some(function (f) { return Math.abs(diasEntre_(f.data, ultimoFim)) <= DIAS_TOLERANCIA; });
    if (!confirmado && ultimoFim >= CONFIRMAR_FECHAMENTO_A_PARTIR_DE) {
      aguarda = ultimoFim;
      return res('🔴', 'Inventário de ' + dataCurta_(ultimoFim) + ' lançado: aguardando análise e confirmação do fechamento.');
    }
  }

  // 3) próximo inventário chegando
  if (proxima && diasEntre_(hoje, proxima) <= DIAS_AVISO_PROXIMO) {
    var falta = diasEntre_(hoje, proxima);
    return res('📅', 'Inventário programado para ' + dataCurta_(proxima) + ' (' + (falta === 1 ? 'amanhã' : 'faltam ' + falta + ' dias') + ').');
  }

  // 4) sem próxima data
  if (!proxima) {
    if (ultimoFim) return res('✅', 'Último inventário em ' + dataCurta_(ultimoFim) + ' concluído. Sem data prevista para o próximo.');
    return res('✖️', 'Nenhum inventário lançado e sem data prevista.');
  }

  // 5) tudo em dia
  return res('📅', 'Inventário programado para ' + dataCurta_(proxima) + ' (faltam ' + diasEntre_(hoje, proxima) + ' dias)' +
                   (ultimoFim ? ' · último em ' + dataCurta_(ultimoFim) : '') + '.');
}

// =====================================================================
// ABA "PROGRAMAÇÃO INVENTÁRIOS"
// A = LOJA (número) · B = DATA PROGRAMADA · C = OBSERVAÇÃO · D = ALTERADO POR · E = ALTERADO EM
// Pode ter várias linhas por loja (histórico e próximas datas). Também pode ser preenchida direto na planilha.
// =====================================================================
function abaProgramacao_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA_PROGRAMACAO);
  if (!aba) {
    aba = ss.insertSheet(ABA_PROGRAMACAO, 1);
    aba.getRange('A1:E1').setValues([['LOJA', 'DATA PROGRAMADA', 'OBSERVAÇÃO', 'ALTERADO POR', 'ALTERADO EM']])
       .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('00');
    aba.getRange('B:B').setNumberFormat('dd/MM/yyyy');
    aba.getRange('E:E').setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false)
      .setHelpText('Digite a data programada do inventário (dd/mm/aaaa).').build());
    aba.setColumnWidth(1, 70); aba.setColumnWidth(2, 140); aba.setColumnWidth(3, 320); aba.setColumnWidth(4, 160); aba.setColumnWidth(5, 140);
  }
  return aba;
}

// { 5: [{ linha, loja, data: 'yyyy-MM-dd', obs, por }], ... }
function lerProgramacao_() {
  var aba = abaProgramacao_();
  var mapa = {};
  if (aba.getLastRow() < 2) return mapa;
  var faixa = aba.getRange(2, 1, aba.getLastRow() - 1, 4);
  var dados = faixa.getValues(), exib = faixa.getDisplayValues();
  dados.forEach(function (d, i) {
    var loja = Number(d[0]);
    if (!loja || !(d[1] instanceof Date)) return;
    (mapa[loja] = mapa[loja] || []).push({
      linha: i + 2, loja: loja,
      data: dataDaCelula_(d[1], exib[i][1]),
      obs: (d[2] || '').toString(), por: (d[3] || '').toString()
    });
  });
  return mapa;
}

// =====================================================================
// ABA "FECHAMENTO INVENTÁRIOS" — confirmação de que o inventário foi analisado e está concluído
// A = LOJA · B = DATA DO INVENTÁRIO (data final) · C = CONCLUÍDO POR · D = CONCLUÍDO EM · E = OBSERVAÇÃO
// =====================================================================
function abaFechamentos_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA_FECHAMENTOS);
  if (!aba) {
    aba = ss.insertSheet(ABA_FECHAMENTOS, 2);
    aba.getRange('A1:E1').setValues([['LOJA', 'DATA DO INVENTÁRIO', 'CONCLUÍDO POR', 'CONCLUÍDO EM', 'OBSERVAÇÃO']])
       .setFontWeight('bold').setBackground('#1E7145').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('00');
    aba.getRange('B:B').setNumberFormat('dd/MM/yyyy');
    aba.getRange('D:D').setNumberFormat('dd/MM/yyyy HH:mm');
    aba.setColumnWidth(1, 70); aba.setColumnWidth(2, 150); aba.setColumnWidth(3, 170); aba.setColumnWidth(4, 140); aba.setColumnWidth(5, 360);
  }
  return aba;
}

// { 5: [{ linha, loja, data: 'yyyy-MM-dd', por, em: 'dd/MM/yyyy HH:mm', obs }], ... }
function lerFechamentos_() {
  var aba = abaFechamentos_();
  var mapa = {};
  if (aba.getLastRow() < 2) return mapa;
  var tz = fuso_();
  var faixa = aba.getRange(2, 1, aba.getLastRow() - 1, 5);
  var exib = faixa.getDisplayValues();
  faixa.getValues().forEach(function (d, i) {
    var loja = Number(d[0]);
    if (!loja || !(d[1] instanceof Date)) return;
    (mapa[loja] = mapa[loja] || []).push({
      linha: i + 2, loja: loja, data: dataDaCelula_(d[1], exib[i][1]), por: (d[2] || '').toString(),
      em: d[3] instanceof Date ? Utilities.formatDate(d[3], tz, 'dd/MM/yyyy HH:mm') : (d[3] || '').toString(), obs: (d[4] || '').toString()
    });
  });
  return mapa;
}

// ---------- RESPONSÁVEL PELO FECHAMENTO (aba RESPONSÁVEL FECHAMENTO, criada sozinha) ----------
function abaDesignacoes_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA_DESIGNACOES);
  if (!aba) {
    aba = ss.insertSheet(ABA_DESIGNACOES);
    aba.getRange('A1:E1').setValues([['LOJA', 'DATA DO INVENTÁRIO', 'RESPONSÁVEL PELO FECHAMENTO', 'DESIGNADO POR', 'DESIGNADO EM']])
       .setFontWeight('bold').setBackground('#5B3E96').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('00');
    aba.getRange('B:B').setNumberFormat('dd/MM/yyyy');
    aba.getRange('E:E').setNumberFormat('dd/MM/yyyy HH:mm');
    aba.setColumnWidth(1, 70); aba.setColumnWidth(2, 150); aba.setColumnWidth(3, 220); aba.setColumnWidth(4, 170); aba.setColumnWidth(5, 140);
  }
  return aba;
}
// { 5: [{ linha, data: 'yyyy-MM-dd', resp, por, em }], ... }
var DESIGNACOES_ = null;
function lerDesignacoes_() {
  if (DESIGNACOES_) return DESIGNACOES_;
  DESIGNACOES_ = {};
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_DESIGNACOES);
  if (!aba || aba.getLastRow() < 2) return DESIGNACOES_;
  var tz = fuso_(), faixa = aba.getRange(2, 1, aba.getLastRow() - 1, 5), exib = faixa.getDisplayValues();
  faixa.getValues().forEach(function (d, i) {
    var loja = Number(d[0]);
    if (!loja || !(d[1] instanceof Date) || !String(d[2]).trim()) return;
    (DESIGNACOES_[loja] = DESIGNACOES_[loja] || []).push({ linha: i + 2, data: dataDaCelula_(d[1], exib[i][1]), resp: String(d[2]).trim(), por: String(d[3] || ''),
      em: d[4] instanceof Date ? Utilities.formatDate(d[4], tz, 'dd/MM/yyyy HH:mm') : String(d[4] || '') });
  });
  return DESIGNACOES_;
}
// responsável do inventário de "data" (aceita a mesma tolerância de dias das outras regras)
function designacaoDe_(numero, data) {
  var lista = (lerDesignacoes_()[numero] || []).filter(function (x) { return Math.abs(diasEntre_(x.data, data)) <= DIAS_TOLERANCIA; });
  return lista.length ? lista[lista.length - 1] : null;
}

// Só quem está em QUEM_DESIGNA_FECHAMENTO. responsavel = item da coluna R da aba DADOS ('' = tira o responsável)
function designarFechamento(tokenSessao, nomeAba, data, responsavel) {
  var perfil = usuarioDaSessao_(tokenSessao);
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var info = abaPorNome_(nomeAba);
    gravarDesignacao_(perfil, info.numero, info.aba.getName(), data, responsavel);
  } finally {
    trava.releaseLock();
  }
  return { ok: true };
}

// grava/troca/tira o responsável de um inventário (a data pode ser a programada: vale com a tolerância de dias)
function gravarDesignacao_(perfil, numero, nomeAba, data, responsavel) {
  if (!perfil.podeDesignar) throw new Error('Só ' + QUEM_DESIGNA_FECHAMENTO.join(', ') + ' escolhe o responsável pelo fechamento.');
  data = String(data || '').replace(/^D:/, '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
  responsavel = String(responsavel || '').trim();
  if (responsavel && responsaveisFechamento_().map(function (x) { return String(x).trim(); }).indexOf(responsavel) === -1)
    throw new Error('"' + responsavel + '" não está na coluna ' + COLUNA_EDITORES + ' da aba ' + ABA_EDITORES + '.');
  DESIGNACOES_ = null;
  var atual = designacaoDe_(numero, data);
  if (!atual && !responsavel) return;
  var aba = abaDesignacoes_();
  if (atual && !responsavel) aba.deleteRow(atual.linha);
  else if (atual) aba.getRange(atual.linha, 3, 1, 3).setValues([[responsavel, perfil.nome, new Date()]]);
  else aba.appendRow([numero, dataDaPlanilha_(data), responsavel, perfil.nome, new Date()]);
  registrarAlteracoes_([[new Date(), perfil.nome, nomeAba, '', 'RESPONSÁVEL PELO FECHAMENTO', '', 'Inventário de ' + dataCurta_(data) + (atual ? ' · antes: ' + atual.resp : ''), responsavel || '(sem responsável)']]);
  DESIGNACOES_ = null;
}

// ---------- ANÁLISE DO INVENTÁRIO (aba ANÁLISE INVENTÁRIOS, criada sozinha) ----------
// A..F = LOJA · DATA DO INVENTÁRIO · TIPO DO RELATÓRIO · ARQUIVO · ENVIADO POR · ENVIADO EM; G em diante = o resultado (texto)
var ANALISE_PEDACO = 45000; // uma célula guarda até 50 mil caracteres
function abaAnalises_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA_ANALISES);
  if (!aba) {
    aba = ss.insertSheet(ABA_ANALISES);
    aba.getRange('A1:G1').setValues([['LOJA', 'DATA DO INVENTÁRIO', 'TIPO DO RELATÓRIO', 'ARQUIVO', 'ENVIADO POR', 'ENVIADO EM', 'RESULTADO (não editar)']])
       .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('00');
    aba.getRange('B:B').setNumberFormat('dd/MM/yyyy');
    aba.getRange('F:F').setNumberFormat('dd/MM/yyyy HH:mm');
    aba.getRange('G:Z').setNumberFormat('@');
    aba.setColumnWidth(1, 60); aba.setColumnWidth(2, 120); aba.setColumnWidth(3, 190); aba.setColumnWidth(4, 220); aba.setColumnWidth(5, 150); aba.setColumnWidth(6, 130); aba.setColumnWidth(7, 300);
  }
  return aba;
}
function exigirAnalise_(perfil) {
  if (!perfil.podeEditar) throw new Error('A análise do inventário é só para quem está na coluna ' + COLUNA_EDITORES + ' da aba ' + ABA_EDITORES + '.');
}
function linhasAnalises_(numero) {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_ANALISES);
  if (!aba || aba.getLastRow() < 2) return [];
  var tz = fuso_(), n = aba.getLastRow() - 1;
  var faixa = aba.getRange(2, 1, n, 6), exib = faixa.getDisplayValues(), out = [];
  faixa.getValues().forEach(function (d, i) {
    if (Number(d[0]) !== numero || !(d[1] instanceof Date)) return;
    out.push({ linha: i + 2, data: dataDaCelula_(d[1], exib[i][1]), tipo: String(d[2]), arquivo: String(d[3]), por: String(d[4]),
      em: d[5] instanceof Date ? Utilities.formatDate(d[5], tz, 'dd/MM/yyyy HH:mm') : String(d[5] || '') });
  });
  return out;
}
// lista das análises guardadas da loja (sem o resultado)
function listarAnalises(tokenSessao, nomeAba) {
  var perfil = usuarioDaSessao_(tokenSessao);
  exigirAnalise_(perfil);
  var info = abaPorNome_(nomeAba);
  return linhasAnalises_(info.numero).map(function (a) { return { data: 'D:' + a.data, tipo: a.tipo, arquivo: a.arquivo, por: a.por, em: a.em }; })
    .sort(function (a, b) { return b.data.localeCompare(a.data) || a.tipo.localeCompare(b.tipo); });
}
// o resultado de uma análise (texto JSON montado pelo portal)
function lerAnalise(tokenSessao, nomeAba, data, tipo) {
  var perfil = usuarioDaSessao_(tokenSessao);
  exigirAnalise_(perfil);
  var info = abaPorNome_(nomeAba);
  data = String(data || '').replace(/^D:/, '');
  var a = linhasAnalises_(info.numero).filter(function (x) { return x.data === data && x.tipo === tipo; }).pop();
  if (!a) throw new Error('Análise não encontrada. Clique em Atualizar.');
  var aba = abaAnalises_(), ultima = Math.max(aba.getLastColumn(), 7);
  return aba.getRange(a.linha, 7, 1, ultima - 6).getValues()[0].map(String).join('');
}
// aba pelo nome, sem ligar para acento/maiúsculas ("PERECÍVEIS" = "PERECIVEIS")
function abaPorNomeLivre_(nome) {
  var alvo = normalizarRotulo_(nome).replace(/\s+/g, ' ');
  var abas = SpreadsheetApp.getActiveSpreadsheet().getSheets();
  for (var i = 0; i < abas.length; i++) if (normalizarRotulo_(abas[i].getName()).replace(/\s+/g, ' ') === alvo) return abas[i];
  return null;
}
// "20 - SECA DOCE" -> "SECA DOCE"
function semCodigo_(t) { return String(t || '').replace(/^\s*\d+\s*-\s*/, '').trim(); }

// ESTRUTURA MERC.: código do produto -> [divisão, seção] (nomes sem o número), para filtrar a análise do inventário
function getEstrutura(tokenSessao) {
  var perfil = usuarioDaSessao_(tokenSessao);
  exigirAnalise_(perfil);
  return cacheGrande_(CHAVE_ESTRUTURA, 6, lerEstrutura_, false);
}
function lerEstrutura_() {
  var aba = abaPorNomeLivre_(ABA_ESTRUTURA) || abaPorNomeLivre_('ESTRUTURA MERCADOLÓGICA');
  if (!aba || aba.getLastRow() < 2) return { divs: [], secs: [], m: {} };
  var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(normalizarRotulo_);
  var cCod = cab.indexOf('COD. PRODUTO'), cDiv = cab.indexOf('DIVISAO'), cSec = cab.indexOf('SECAO');
  if (cCod < 0) cCod = 0; if (cDiv < 0) cDiv = 2; if (cSec < 0) cSec = 3;
  var dados = aba.getRange(2, 1, aba.getLastRow() - 1, Math.max(cCod, cDiv, cSec) + 1).getValues();
  var divs = [], secs = [], m = {};
  var ix = function (lista, nome) { var i = lista.indexOf(nome); if (i < 0) { i = lista.length; lista.push(nome); } return i; };
  dados.forEach(function (r) {
    var cod = Number(r[cCod]);
    if (!cod) return;
    m[cod] = [ix(divs, semCodigo_(r[cDiv])), ix(secs, semCodigo_(r[cSec]))];
  });
  return { divs: divs, secs: secs, m: m };
}

// PERECÍVEIS: margens de açougue, padaria e FLV por loja e mês. Usuário de loja recebe só a sua loja.
// linhas = [loja, mês (1-12), ano, setor, vendas, lucro bruto, margem resultado, margem sistema, % perda real, % perda identificada, % perda desconhecida,
//           compras, meta de venda, venda total realizada, tonelada vendida]
var MESES_TXT_ = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
var LOJAS_FORA_PERECIVEIS = [13]; // 13 = CD: não entra nas telas de perecíveis
// forcar = true (botão ↻) relê a aba; sem isso usa o que está guardado no cache (até 6 h, ou até alguém editar a aba)
function getPereciveis(tokenSessao, forcar) {
  var perfil = usuarioDaSessao_(tokenSessao);
  var tudo = cacheGrande_(CHAVE_PERECIVEIS, 6, lerPereciveis_, !!forcar);
  var datas = datasPereciveisCache_(!!forcar); // guardadas à parte: se a leitura falhar, tenta de novo na próxima vez
  if (perfil.loja === null || !tudo.linhas) return { linhas: tudo.linhas || [], datas: datas, datasErro: DATAS_PEREC_ERRO_, aviso: tudo.aviso };
  return { linhas: tudo.linhas.filter(function (l) { return l[0] === perfil.loja; }), datas: datas, aviso: tudo.aviso };
}
// DATAS DOS INVENTÁRIOS DE PERECÍVEIS: planilha "05. VENDAS POR DIA DA SEMANA", aba INVENTARIO (A = SETOR, B = DATA),
// as mesmas datas para todas as lojas. O portal mostra a próxima data de cada setor.
var PLANILHA_VENDAS_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_05_VENDAS';
var ABA_DATAS_PERECIVEIS = 'INVENTARIO';
var GID_DATAS_PERECIVEIS = 1626087967; // a mesma aba pelo número (do link), caso o nome mude
var DATAS_PEREC_ERRO_ = ''; // motivo, quando não deu para ler (aparece para os administradores)
// { ACOUGUE: ['2026-01-05', ...], PADARIA: [...], FLV: [...] } (em ordem)
// 1º tenta abrir a planilha direto; se não der (sem acesso), lê pelo link de visualização (CSV).
function datasPereciveis_() {
  var out = {}, erros = [];
  var junta = function (setor, exibido, valor) {
    setor = normalizarRotulo_(setor);
    var m = String(exibido || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (!setor || (!m && !(valor instanceof Date))) return;
    (out[setor] = out[setor] || []).push(m ? (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2)
      : Utilities.formatDate(valor, fuso_(), 'yyyy-MM-dd'));
  };
  try {
    var ss = SpreadsheetApp.openById(PLANILHA_VENDAS_ID), aba = null;
    ss.getSheets().forEach(function (a) {
      if (!aba && (a.getSheetId() === GID_DATAS_PERECIVEIS || normalizarRotulo_(a.getName()) === normalizarRotulo_(ABA_DATAS_PERECIVEIS))) aba = a;
    });
    if (!aba) erros.push('aba ' + ABA_DATAS_PERECIVEIS + ' não encontrada');
    else if (aba.getLastRow() >= 2) {
      var faixa = aba.getRange(2, 1, aba.getLastRow() - 1, 2), val = faixa.getValues(), exib = faixa.getDisplayValues();
      val.forEach(function (r, i) { junta(r[0], exib[i][1], r[1]); });
    }
  } catch (erro) {
    erros.push('abrir a planilha: ' + erro.message);
  }
  if (!Object.keys(out).length) {
    try {
      var url = 'https://docs.google.com/spreadsheets/d/' + PLANILHA_VENDAS_ID + '/gviz/tq?tqx=out:csv&gid=' + GID_DATAS_PERECIVEIS;
      var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
      if (resp.getResponseCode() !== 200) erros.push('link da planilha: resposta ' + resp.getResponseCode());
      else Utilities.parseCsv(resp.getContentText()).forEach(function (r) { junta(r[0], r[1]); });
    } catch (erro) {
      erros.push('link da planilha: ' + erro.message);
    }
  }
  Object.keys(out).forEach(function (s) { out[s].sort(); });
  DATAS_PEREC_ERRO_ = Object.keys(out).length ? '' : (erros.join(' · ') || 'a aba ' + ABA_DATAS_PERECIVEIS + ' está vazia');
  if (DATAS_PEREC_ERRO_) Logger.log('Datas de perecíveis não lidas: ' + DATAS_PEREC_ERRO_);
  return out;
}

// Rode no editor (Executar ▸ testarDatasPereciveis) para conferir a leitura da 05 VENDAS e limpar o que estava guardado
function testarDatasPereciveis() {
  CacheService.getScriptCache().removeAll(['perdatas_v1', CHAVE_PERECIVEIS + '_n']);
  var d = datasPereciveis_();
  Logger.log(Object.keys(d).length ? JSON.stringify(d) : 'Nenhuma data lida: ' + DATAS_PEREC_ERRO_);
}
// datas guardadas por 6 horas; só guarda quando a leitura trouxe alguma data
function datasPereciveisCache_(forcar) {
  var cache = CacheService.getScriptCache(), chave = 'perdatas_v1';
  if (!forcar) { try { var g = cache.get(chave); if (g) return JSON.parse(g); } catch (erro) {} }
  var datas = datasPereciveis_(); // (DATAS_PEREC_ERRO_ fica com o motivo, se falhar)
  if (Object.keys(datas).length) { try { cache.put(chave, JSON.stringify(datas), 6 * 3600); } catch (erro) {} }
  return datas;
}

function lerPereciveis_() {
  var perfil = { loja: null }; // lê todas as lojas; o filtro da loja do usuário é feito em getPereciveis
  var aba = abaPorNomeLivre_(ABA_PERECIVEIS);
  if (!aba || aba.getLastRow() < 2) return { linhas: [], aviso: 'Aba ' + ABA_PERECIVEIS + ' não encontrada.' };
  var dados = aba.getDataRange().getValues();
  var cab = dados[0].map(function (t) { return normalizarRotulo_(t).replace(/\s+/g, ' '); });
  var c = function (n) { return cab.indexOf(n); };
  var col = { loja: c('LOJA'), mes: c('MES'), ano: c('ANO'), setor: c('SETOR'), vendas: c('VENDAS'), lucro: c('LUCRO BRUTO'),
    margem: c('MARGEM -> RESULTADO'), sis: c('MARGEM SISTEMA'), pReal: c('% PERDA REAL'), pIdent: c('% PERDA IDENTIFICADA'), pDesc: c('% PERDA DESCONHECIDA'),
    compras: c('COMPRAS'), meta: c('META DE VENDA D/SETOR'), vendaTotal: c('VENDA TOTAL REALIZADA'), toneladas: c('TONELADA VENDIDA') };
  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  var linhas = [];
  for (var i = 1; i < dados.length; i++) {
    var r = dados[i], loja = Number(r[col.loja]);
    if (!loja) continue;
    if (perfil.loja !== null && loja !== perfil.loja) continue;
    if (LOJAS_FORA_PERECIVEIS.indexOf(loja) !== -1) continue;
    var mes = MESES_TXT_.indexOf(normalizarRotulo_(r[col.mes]).substring(0, 3)) + 1;
    if (!mes) continue;
    var vendas = num(r[col.vendas]);
    if (vendas === null) continue; // mês ainda sem números
    linhas.push([loja, mes, Number(r[col.ano]), normalizarRotulo_(r[col.setor]), vendas, num(r[col.lucro]),
      col.margem >= 0 ? num(r[col.margem]) : null, col.sis >= 0 ? num(r[col.sis]) : null,
      col.pReal >= 0 ? num(r[col.pReal]) : null, col.pIdent >= 0 ? num(r[col.pIdent]) : null, col.pDesc >= 0 ? num(r[col.pDesc]) : null,
      // 11 compras · 12 meta de venda · 13 venda total realizada · 14 tonelada vendida
      col.compras >= 0 ? num(r[col.compras]) : null, col.meta >= 0 ? num(r[col.meta]) : null,
      col.vendaTotal >= 0 ? num(r[col.vendaTotal]) : null, col.toneladas >= 0 ? num(r[col.toneladas]) : null]);
  }
  return { linhas: linhas };
}

// =====================================================================
// LANÇAMENTO DO INVENTÁRIO DE PERECÍVEIS (uma linha por loja + mês + ano + setor na aba PERECIVEIS)
// O portal grava os campos digitados e calcula os outros (a aba não tem fórmulas):
//   CMV = estoque inicial + compras − estoque final · lucro bruto = vendas − CMV · margem = lucro ÷ vendas
//   dif. compra × VR = 1 − compras ÷ vendas · % perda real = perda financeira ÷ vendas
//   % perda identificada = perda identificada ÷ vendas · % perda desconhecida = % identificada − % real
//   % de venda atingida = venda total realizada ÷ meta
// Só quem está na coluna R da aba DADOS lança.
// =====================================================================
var CAMPOS_PEREC_DIGITADOS = [
  { k: 'ei', t: 'ESTOQUE INICIAL' }, { k: 'compras', t: 'COMPRAS' }, { k: 'ef', t: 'ESTOQUE FINAL' }, { k: 'vendas', t: 'VENDAS' },
  { k: 'estDia', t: 'ESTOQUE DIA' }, { k: 'sis', t: 'MARGEM SISTEMA' }, { k: 'perda', t: 'PERDA FINANCEIRA' }, { k: 'perdaIdent', t: 'PERDA IDENTIFICADA' },
  { k: 'vendaTotal', t: 'VENDA TOTAL REALIZADA' }, { k: 'meta', t: 'META DE VENDA D/SETOR' }, { k: 'ton', t: 'TONELADA VENDIDA' }
];
var CAMPOS_PEREC_CALCULADOS = [
  { k: 'cmv', t: 'CMV' }, { k: 'lucro', t: 'LUCRO BRUTO' }, { k: 'margem', t: 'MARGEM -> RESULTADO' }, { k: 'difCompra', t: 'DIF DE COMPRA X VR' },
  { k: 'pReal', t: '% PERDA REAL' }, { k: 'pIdent', t: '% PERDA IDENTIFICADA' }, { k: 'pDesc', t: '% PERDA DESCONHECIDA' }, { k: 'ating', t: '% DE VENDA ATINGIDA' }
];
var SETOR_NA_PLANILHA = { ACOUGUE: 'AÇOUGUE', PADARIA: 'PADARIA', FLV: 'FLV' };

function calcularPerec_(d) {
  var n = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  var div = function (a, b) { return a !== null && b ? a / b : null; };
  var ei = n(d.ei), compras = n(d.compras), ef = n(d.ef), vendas = n(d.vendas);
  var cmv = ei !== null && compras !== null && ef !== null ? ei + compras - ef : null;
  var lucro = cmv !== null && vendas !== null ? vendas - cmv : null;
  var pReal = div(n(d.perda), vendas), pIdent = div(n(d.perdaIdent), vendas);
  return { cmv: cmv, lucro: lucro, margem: div(lucro, vendas), difCompra: compras !== null && vendas ? 1 - compras / vendas : null,
    pReal: pReal, pIdent: pIdent, pDesc: pReal !== null && pIdent !== null ? pIdent - pReal : null, ating: div(n(d.vendaTotal), n(d.meta)) };
}

// lê a aba inteira e devolve onde está cada coluna (pelo título) e cada linha
function abaPerecLanc_() {
  var aba = abaPorNomeLivre_(ABA_PERECIVEIS);
  if (!aba) throw new Error('Aba ' + ABA_PERECIVEIS + ' não encontrada.');
  var dados = aba.getDataRange().getValues();
  var cab = dados[0].map(function (t) { return normalizarRotulo_(t).replace(/\s+/g, ' '); });
  var col = function (t) { var x = normalizarRotulo_(t); var i = cab.indexOf(x); if (i < 0) cab.forEach(function (c, j) { if (i < 0 && c.indexOf(x) === 0) i = j; }); return i; };
  var cols = { loja: col('LOJA'), mes: col('MES'), ano: col('ANO'), setor: col('SETOR') };
  CAMPOS_PEREC_DIGITADOS.concat(CAMPOS_PEREC_CALCULADOS).forEach(function (c) { cols[c.k] = col(c.t); });
  ['loja', 'mes', 'ano', 'setor', 'ei', 'compras', 'ef', 'vendas'].forEach(function (k) {
    if (cols[k] < 0) throw new Error('A aba ' + ABA_PERECIVEIS + ' não tem a coluna ' + k.toUpperCase() + '.');
  });
  var acha = function (loja, ano, mes, setor) {
    for (var i = 1; i < dados.length; i++) {
      var r = dados[i];
      if (Number(r[cols.loja]) === loja && Number(r[cols.ano]) === ano && MESES_TXT_.indexOf(normalizarRotulo_(r[cols.mes]).substring(0, 3)) + 1 === mes &&
          normalizarRotulo_(r[cols.setor]) === setor) return i;
    }
    return -1;
  };
  return { aba: aba, dados: dados, cols: cols, acha: acha };
}

// o que já está lançado para a loja no mês (por setor) + estoque final do mês anterior (sugestão de estoque inicial)
function lerLancPerec(tokenSessao, loja, ano, mes) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.podeEditar) throw new Error('Só quem está na coluna ' + COLUNA_EDITORES + ' da aba ' + ABA_EDITORES + ' lança o inventário de perecíveis.');
  return lancPerec_(abaPerecLanc_(), Number(loja), Number(ano), Number(mes));
}
function lancPerec_(p, loja, ano, mes) {
  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  var antMes = mes === 1 ? 12 : mes - 1, antAno = mes === 1 ? ano - 1 : ano;
  var out = { loja: loja, ano: ano, mes: mes, setores: {}, anterior: {} };
  Object.keys(SETOR_NA_PLANILHA).forEach(function (s) {
    var i = p.acha(loja, ano, mes, s), d = {};
    CAMPOS_PEREC_DIGITADOS.forEach(function (c) { d[c.k] = i > 0 && p.cols[c.k] >= 0 ? num(p.dados[i][p.cols[c.k]]) : null; });
    out.setores[s] = d;
    var a = p.acha(loja, antAno, antMes, s);
    out.anterior[s] = a > 0 ? num(p.dados[a][p.cols.ef]) : null;
  });
  return out;
}

// grava o mês da loja. dados = { ACOUGUE: { ei, compras, ef, vendas, ... }, PADARIA: {...}, FLV: {...} } (null = célula vazia)
function salvarLancPerec(tokenSessao, loja, ano, mes, dados) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.podeEditar) throw new Error('Só quem está na coluna ' + COLUNA_EDITORES + ' da aba ' + ABA_EDITORES + ' lança o inventário de perecíveis.');
  loja = Number(loja); ano = Number(ano); mes = Number(mes);
  if (!loja || !(ano > 2000) || !(mes >= 1 && mes <= 12)) throw new Error('Escolha a loja, o ano e o mês.');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var p = abaPerecLanc_(), largura = p.dados[0].length, log = [];
    Object.keys(dados || {}).forEach(function (s) {
      if (!SETOR_NA_PLANILHA[s]) return;
      var d = {};
      CAMPOS_PEREC_DIGITADOS.forEach(function (c) { var v = dados[s][c.k]; d[c.k] = typeof v === 'number' && isFinite(v) ? v : null; });
      var vazio = CAMPOS_PEREC_DIGITADOS.every(function (c) { return d[c.k] === null; });
      var calc = calcularPerec_(d), i = p.acha(loja, ano, mes, s);
      if (i < 0 && vazio) return; // nada a gravar para este setor
      var linha = i > 0 ? p.dados[i].slice() : [];
      while (linha.length < largura) linha.push('');
      linha[p.cols.loja] = loja; linha[p.cols.ano] = ano; linha[p.cols.mes] = MESES_TXT_[mes - 1]; linha[p.cols.setor] = SETOR_NA_PLANILHA[s];
      CAMPOS_PEREC_DIGITADOS.forEach(function (c) { if (p.cols[c.k] >= 0) linha[p.cols[c.k]] = d[c.k] === null ? '' : d[c.k]; });
      CAMPOS_PEREC_CALCULADOS.forEach(function (c) { if (p.cols[c.k] >= 0) linha[p.cols[c.k]] = calc[c.k] === null ? '' : calc[c.k]; });
      if (i > 0) p.aba.getRange(i + 1, 1, 1, largura).setValues([linha]);
      else { p.aba.appendRow(linha); p.dados.push(linha); }
      log.push([new Date(), perfil.nome, ABA_PERECIVEIS, i > 0 ? 'linha ' + (i + 1) : 'linha nova', 'INVENTÁRIO PERECÍVEIS ' + SETOR_NA_PLANILHA[s], MESES_TXT_[mes - 1] + '/' + ano,
        'Loja ' + loja, 'vendas ' + (d.vendas === null ? '—' : d.vendas) + ' · margem ' + (calc.margem === null ? '—' : Math.round(calc.margem * 1000) / 10 + '%')]);
    });
    if (log.length) registrarAlteracoes_(log);
    try { CacheService.getScriptCache().remove(CHAVE_PERECIVEIS + '_n'); } catch (erro) {}
    return lancPerec_(p, loja, ano, mes);
  } finally {
    trava.releaseLock();
  }
}

// apaga a análise de um inventário + tipo de relatório (fica registrado no histórico de alterações)
function excluirAnalise(tokenSessao, nomeAba, data, tipo) {
  var perfil = usuarioDaSessao_(tokenSessao);
  exigirAnalise_(perfil);
  data = String(data || '').replace(/^D:/, '');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var info = abaPorNome_(nomeAba);
    var a = linhasAnalises_(info.numero).filter(function (x) { return x.data === data && x.tipo === tipo; }).pop();
    if (!a) throw new Error('Essa análise já não existe. Clique em Atualizar.');
    abaAnalises_().deleteRow(a.linha);
    registrarAlteracoes_([[new Date(), perfil.nome, info.aba.getName(), '', 'ANÁLISE APAGADA', '', 'Inventário de ' + dataCurta_(data), tipo + ' · ' + a.arquivo]]);
  } finally {
    trava.releaseLock();
  }
  return listarAnalises(tokenSessao, nomeAba);
}

// grava (ou substitui) a análise de um inventário + tipo de relatório
function salvarAnalise(tokenSessao, nomeAba, data, tipo, arquivo, json) {
  var perfil = usuarioDaSessao_(tokenSessao);
  exigirAnalise_(perfil);
  data = String(data || '').replace(/^D:/, '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Escolha o inventário da análise.');
  if (['BALANÇO FINALIZADO', 'DIFERENÇA DE ESTOQUE'].indexOf(tipo) === -1) throw new Error('Tipo de relatório inválido.');
  json = String(json || '');
  try { JSON.parse(json); } catch (erro) { throw new Error('Resultado da análise inválido.'); }
  if (json.length > ANALISE_PEDACO * 20) throw new Error('Resultado da análise grande demais.'); // até 20 células (~900 mil caracteres)
  var pedacos = [];
  for (var i = 0; i < json.length; i += ANALISE_PEDACO) pedacos.push(json.substring(i, i + ANALISE_PEDACO));
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var info = abaPorNome_(nomeAba);
    var aba = abaAnalises_();
    var linha = [info.numero, dataDaPlanilha_(data), tipo, String(arquivo || '').substring(0, 200), perfil.nome, new Date()].concat(pedacos);
    var atual = linhasAnalises_(info.numero).filter(function (x) { return x.data === data && x.tipo === tipo; }).pop();
    var r = atual ? atual.linha : aba.getLastRow() + 1;
    if (atual) aba.getRange(r, 1, 1, Math.max(aba.getLastColumn(), linha.length)).clearContent();
    aba.getRange(r, 7, 1, Math.max(pedacos.length, 1)).setNumberFormat('@');
    aba.getRange(r, 1, 1, linha.length).setValues([linha]);
    registrarAlteracoes_([[new Date(), perfil.nome, info.aba.getName(), '', 'ANÁLISE DO INVENTÁRIO', '', 'Inventário de ' + dataCurta_(data), tipo + ' · ' + arquivo]]);
  } finally {
    trava.releaseLock();
  }
  return listarAnalises(tokenSessao, nomeAba);
}

// Botão "Inventário concluído": só administradores; só depois da data do inventário e com a DATA FINAL lançada.
// Com responsável designado: só ele (ou quem designa) confirma.
function concluirInventario(tokenSessao, nomeAba, data, obs) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.admin) throw new Error('Só administradores confirmam o fechamento do inventário.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) throw new Error('Data inválida.');
  if (data > hojeTexto_()) throw new Error('O inventário de ' + dataCurta_(data) + ' ainda não aconteceu.');
  var designado = designacaoDe_(abaPorNome_(nomeAba).numero, data);
  if (designado && !perfil.podeDesignar && !nomeNaLista_(perfil.nome, [designado.resp]))
    throw new Error('O fechamento deste inventário foi designado para ' + designado.resp + '.');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var info = abaPorNome_(nomeAba);
    var loja = lerLoja_(info, false);
    var fim = loja.linhas.filter(function (l) { return normalizarRotulo_(l.rotulo) === 'DATA FINAL'; })[0];
    if (!fim || fim.v.indexOf('D:' + data) === -1) throw new Error('Não há período com DATA FINAL em ' + dataCurta_(data) + ' nesta loja. Clique em Atualizar.');
    var ja = (lerFechamentos_()[info.numero] || []).some(function (f) { return f.data === data; });
    if (ja) return { ok: true };
    var p = data.split('-');
    abaFechamentos_().appendRow([info.numero, dataDaPlanilha_(data), perfil.nome, new Date(), (obs || '').toString().substring(0, 500)]);
    registrarAlteracoes_([[new Date(), perfil.nome, info.aba.getName(), '', 'INVENTÁRIO CONCLUÍDO', '', 'Inventário de ' + dataCurta_(data), 'concluído' + (obs ? ' · ' + obs : '')]]);
  } finally {
    trava.releaseLock();
  }
  return { ok: true };
}

// Desfaz a confirmação (a loja volta para "Em análise")
function reabrirInventario(tokenSessao, nomeAba, data) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.admin) throw new Error('Só administradores reabrem o inventário.');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var info = abaPorNome_(nomeAba);
    var linhas = (lerFechamentos_()[info.numero] || []).filter(function (f) { return f.data === String(data).replace(/^D:/, ''); })
      .map(function (f) { return f.linha; }).sort(function (a, b) { return b - a; });
    if (!linhas.length) throw new Error('Esse fechamento não foi encontrado. Clique em Atualizar.');
    var aba = abaFechamentos_();
    linhas.forEach(function (r) { aba.deleteRow(r); }); // de baixo para cima
    registrarAlteracoes_([[new Date(), perfil.nome, info.aba.getName(), '', 'INVENTÁRIO REABERTO', '', 'Inventário de ' + dataCurta_(String(data).replace(/^D:/, '')), 'reaberto']]);
  } finally {
    trava.releaseLock();
  }
  return { ok: true };
}

// Rode no editor para criar a aba de programação (o portal também cria sozinho na 1ª vez)
function criarAbaProgramacao() {
  abaProgramacao_();
  Logger.log('Aba "' + ABA_PROGRAMACAO + '" pronta.');
}

// responsavel (opcional): já escolhe quem vai fechar este inventário (só quem designa)
function adicionarProgramacao(tokenSessao, loja, data, obs, responsavel) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.admin) throw new Error('Só administradores programam inventários.');
  var n = Number(loja);
  var infoLoja = abasDeLoja_().filter(function (l) { return l.numero === n; })[0];
  if (!infoLoja) throw new Error('Loja ' + loja + ' não encontrada.');
  if (responsavel && !perfil.podeDesignar) throw new Error('Só ' + QUEM_DESIGNA_FECHAMENTO.join(', ') + ' escolhe o responsável pelo fechamento.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) throw new Error('Data inválida.');
  var p = data.split('-');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var aba = abaProgramacao_();
    var jaTem = (lerProgramacao_()[n] || []).some(function (x) { return x.data === data; });
    if (jaTem) throw new Error('Essa data já está programada para a loja ' + n + '.');
    aba.appendRow([n, dataDaPlanilha_(data), (obs || '').toString().substring(0, 300), perfil.nome, new Date()]);
    if (responsavel) gravarDesignacao_(perfil, n, infoLoja.aba.getName(), data, responsavel);
  } finally {
    trava.releaseLock();
  }
  return { ok: true };
}

// linha + loja + data conferem antes de apagar (se alguém mexeu na aba nesse meio tempo, não apaga a linha errada)
function excluirProgramacao(tokenSessao, linha, loja, data) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.admin) throw new Error('Só administradores programam inventários.');
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    var aba = abaProgramacao_();
    var r = Number(linha);
    if (r < 2 || r > aba.getLastRow()) throw new Error('A programação mudou. Clique em Atualizar.');
    var d = aba.getRange(r, 1, 1, 2).getValues()[0];
    var dataLinha = d[1] instanceof Date ? dataDaCelula_(d[1], aba.getRange(r, 2).getDisplayValue()) : '';
    if (Number(d[0]) !== Number(loja) || dataLinha !== String(data).replace(/^D:/, '')) throw new Error('A programação mudou. Clique em Atualizar.');
    aba.deleteRow(r);
    registrarAlteracoes_([[new Date(), perfil.nome, ABA_PROGRAMACAO, 'linha ' + r, 'PROGRAMAÇÃO EXCLUÍDA', '', 'Loja ' + loja + ' em ' + dataCurta_(dataLinha), '(apagado)']]);
  } finally {
    trava.releaseLock();
  }
  return { ok: true };
}

// =====================================================================
// INVENTÁRIO — GRAVAÇÃO
// alteracoes = [{ r: linha, c: 0..6 (período), antigo: valor que a tela mostrava, novo: { t, v } }]
//   novo.t = 'n' número · 'd' data (yyyy-MM-dd) · 'k' soma ("=1+2") · 'x' apagar
// Só grava em células SEM fórmula (ou fórmula só de números). Fórmulas nunca são tocadas.
// =====================================================================
function salvarAlteracoes(tokenSessao, nomeAba, alteracoes) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.podeEditar) throw new Error('Seu usuário pode apenas consultar.');

  var trava = LockService.getScriptLock();
  if (!trava.tryLock(20000)) throw new Error('Outra pessoa está salvando agora. Tente de novo em alguns segundos.');
  try {
    var info = abaPorNome_(nomeAba);
    if (perfil.loja !== null && info.numero !== perfil.loja) throw new Error('Você só tem acesso à loja ' + perfil.loja + '.');
    var aba = info.aba;
    var log = [], conflitos = [], recusadas = [];
    // LÊ A ABA UMA VEZ SÓ (valores, contas, notas), já dentro da trava: é com isso que confere conflito e permissão.
    // Só as linhas que aparecem no portal (Período e Mercearia) podem ser gravadas.
    var atualLoja = {};
    lerLoja_(info, true).linhas.forEach(function (l) { atualLoja[l.r] = l; });
    var rotulos = aba.getRange(1, 2, Math.min(Math.max(aba.getLastRow(), 2), ULTIMA_LINHA_LIDA), 1).getValues(); // nome da linha como está na planilha

    (alteracoes || []).forEach(function (a) {
      var r = Number(a.r), c = Number(a.c);
      var linha = atualLoja[r];
      if (!(r >= 2 && r <= ULTIMA_LINHA_LIDA && c >= 0 && c < QTD_PERIODOS) || !linha) { recusadas.push(a); return; }
      var celula = aba.getRange(r, COLUNA_PRIMEIRO_PERIODO + c);
      var rotulo = ((rotulos[r - 1] || [])[0] || '').toString().trim();

      // comentário -> NOTA da célula (só nas linhas de LINHAS_COM_NOTA)
      if (a.tipo === 'nota') {
        if (!linha.n || !linhaComNota_(rotulo)) { recusadas.push(a); return; }
        var notaAtual = linha.n[c] || '';
        if (notaAtual !== (a.antigo || '')) { conflitos.push({ r: r, c: c, rotulo: rotulo + ' (comentário)' }); return; }
        var notaNova = (a.novo || '').toString().substring(0, 5000);
        celula.setNote(notaNova);
        log.push([new Date(), perfil.nome, aba.getName(), celula.getA1Notation(), rotulo + ' (nota)', 'Período ' + (c + 1), notaAtual, notaNova || '(apagado)']);
        return;
      }

      // célula com fórmula de verdade (não só números) não pode ser alterada pelo portal
      if (!rotulo || !linha.e || !linha.e[c]) { recusadas.push(a); return; }
      var formula = linha.k && linha.k[c] ? formulaNaPlanilha_(linha.k[c]) : '';

      var atual = linha.v[c];
      if (!mesmoValor_(atual, a.antigo)) { conflitos.push({ r: r, c: c, rotulo: rotulo }); return; }

      var novo = a.novo || { t: 'x' };
      var antesTexto = formula || textoValor_(atual);
      if (novo.t === 'x') {
        celula.clearContent();
      } else if (novo.t === 'n' && typeof novo.v === 'number' && isFinite(novo.v)) {
        celula.setValue(novo.v);
      } else if (novo.t === 'd' && /^\d{4}-\d{2}-\d{2}$/.test(novo.v)) {
        var p = novo.v.split('-');
        celula.setValue(dataDaPlanilha_(novo.v));
      } else if (novo.t === 'k' && /^=\s*-?\d+(\.\d+)?(\s*[-+*\/]\s*\d+(\.\d+)?)+$/.test(novo.v || '')) {
        // grava a conta no formato da planilha (vírgula decimal em português) e confere o resultado;
        // se a planilha calcular diferente do esperado, grava o valor final direto (nunca fica errado)
        celula.setFormula(formulaNaPlanilha_(novo.v));
        SpreadsheetApp.flush();
        var esperado = Number(novo.total);
        var obtido = celula.getValue();
        if (isFinite(esperado) && !(typeof obtido === 'number' && Math.abs(obtido - esperado) < 0.005)) {
          celula.setValue(esperado);
        }
      } else { recusadas.push(a); return; }

      log.push([new Date(), perfil.nome, aba.getName(), celula.getA1Notation(), rotulo,
                'Período ' + (c + 1), antesTexto, novo.t === 'x' ? '(apagado)' : novo.v]);
    });

    SpreadsheetApp.flush();
    limparCacheLoja_(aba); // a visão geral passa a mostrar os valores novos
    if (log.length) registrarAlteracoes_(log);
    return { gravadas: log.length, conflitos: conflitos, recusadas: recusadas.length, loja: lerLojaComStatus_(info, true) };
  } finally {
    trava.releaseLock();
  }
}

function mesmoValor_(a, b) {
  var vazioA = a === null || a === undefined || a === '', vazioB = b === null || b === undefined || b === '';
  if (vazioA || vazioB) return vazioA && vazioB;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-6;
  return String(a) === String(b);
}

function textoValor_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && v.indexOf('D:') === 0) return v.substring(2);
  return v;
}

function registrarAlteracoes_(linhas) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA_HISTORICO_ALTERACOES);
  if (!aba) {
    aba = ss.insertSheet(ABA_HISTORICO_ALTERACOES, ss.getNumSheets());
    aba.appendRow(['DATA/HORA', 'USUÁRIO', 'ABA', 'CÉLULA', 'LINHA', 'PERÍODO', 'ANTES', 'DEPOIS']);
    aba.getRange('A1:H1').setFontWeight('bold');
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  }
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
}

// =====================================================================
// LOJAS NOVAS
// A aba nova é uma cópia da aba da loja de menor número (ex.: ✖️01), com todas as fórmulas
// e SEM os valores lançados. O nome fica "✖️" + número (status pendente).
// =====================================================================
function criarLoja(tokenSessao, numero) {
  var perfil = usuarioDaSessao_(tokenSessao);
  if (!perfil.admin) throw new Error('Só administradores criam lojas.');
  return { aba: criarLoja_(numero, perfil.nome) };
}

// >>> RODE UMA VEZ NO EDITOR (selecione a função e clique em Executar) para criar as lojas 101 e 102
function criarLojas101e102() {
  [101, 102].forEach(function (n) { Logger.log('Loja ' + n + ': aba "' + criarLoja_(n, 'editor') + '"'); });
}

function criarLoja_(numero, quem) {
  var n = Number(numero);
  if (!(n > 0 && n < 1000 && Math.floor(n) === n)) throw new Error('Número de loja inválido.');
  var lojas = abasDeLoja_();
  var existente = lojas.filter(function (l) { return l.numero === n; })[0];
  if (existente) return existente.aba.getName();
  if (!lojas.length) throw new Error('Nenhuma aba de loja para servir de modelo.');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var modelo = lojas[0].aba;
  var codigo = n < 10 ? '0' + n : String(n);
  var nova = modelo.copyTo(ss).setName('✖️' + codigo);

  // posição: logo depois da última aba de loja
  var ultima = lojas[lojas.length - 1].aba;
  ss.setActiveSheet(nova);
  ss.moveActiveSheet(ultima.getIndex() + 1);

  // apaga só o que foi DIGITADO (valores e somas de números); fórmulas e rótulos ficam
  var linhas = Math.min(nova.getLastRow(), ULTIMA_LINHA_LIDA);
  var faixa = nova.getRange(1, COLUNA_PRIMEIRO_PERIODO, linhas, QTD_PERIODOS);
  var formulas = faixa.getFormulas();
  var valores = faixa.getValues();
  var apagar = [];
  for (var r = 0; r < linhas; r++) {
    for (var c = 0; c < QTD_PERIODOS; c++) {
      var f = formulas[r][c];
      if ((!f && valores[r][c] !== '') || formulaSoNumeros_(f)) apagar.push(nova.getRange(r + 1, COLUNA_PRIMEIRO_PERIODO + c).getA1Notation());
    }
  }
  if (apagar.length) nova.getRangeList(apagar).clearContent();
  nova.getRange('A1').setValue(n);
  nova.getRange('B1').setFormula('=IFERROR(CONCATENATE("PRATA ' + codigo + '"&CHAR(10),VLOOKUP(A1,DADOS!$A$1:$L$40,3,0)),"PRATA ' + codigo + '")');
  SpreadsheetApp.flush();
  registrarAlteracoes_([[new Date(), quem, nova.getName(), '', 'LOJA CRIADA', '', '', 'cópia de ' + modelo.getName()]]);
  return nova.getName();
}

// Rode no editor para conferir o que o portal enxerga: lojas, status e quantas células editáveis cada uma tem
function conferirLojas() {
  abasDeLoja_().forEach(function (l) {
    var d = lerLojaComStatus_(l, true);
    var editaveis = 0;
    d.linhas.forEach(function (x) { x.e.forEach(function (e) { editaveis += e; }); });
    Logger.log(d.aba + ' · ' + d.nome + ' · ' + d.emoji + ' ' + d.motivo + ' · ' + editaveis + ' células editáveis');
  });
}

function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}
