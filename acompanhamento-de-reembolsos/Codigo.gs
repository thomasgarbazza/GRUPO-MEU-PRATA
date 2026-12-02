// =====================================================================
// ACOMPANHAMENTO DE REEMBOLSOS — PORTAL GRUPO MEU PRATA
// Cada aba da planilha vira uma aba do portal. Cada loja recebe só as próprias linhas:
// o filtro é feito AQUI no servidor, então os dados das outras lojas nem chegam ao navegador.
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================
var PLANILHA_DADOS = '1ZSL5mA81NH73kF8h-TScqfadLSEmVBJhrQBqTTUxAYI'; // 03. REVALORIZAÇÃO
var PLANILHA_LOGIN = '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y'; // aba LOGIN do grupo

// Quem NÃO é loja e tem nível de 1 até este número vê todas as lojas (6 = ESCRITORIO).
// Quem não é loja e tem nível maior não entra neste portal.
var NIVEL_MAX_VE_TUDO = 6;

// Colunas que a loja não vê: totais da rede inteira, saldo geral da conta e chaves técnicas.
var COLUNAS_OCULTAS_LOJA = [
  'TOTAL VENDIDO', 'VALOR A REVALORIZAR',
  'VALSALDOINICIAL', 'VALSALDOATUAL',
  'CHAVE_DATA', 'CHAVE', 'CHAVE_DCLIENTE'
];

// Colunas que não aparecem para ninguém no portal (títulos sem acento).
var COLUNAS_OCULTAS_TODOS = [
  // Revalorização: fica só a revalorização por unidade, a quantidade vendida e o valor da loja
  'CUSTO', 'DE:', 'MARGEM', '% DE IMPOSTO', 'PRECO SEM IMPOSTOS', 'CUSTO COM REVALORIZACAO', 'VALOR DO DESCONTO', 'LIMITE P/ CLIENTE', 'VALOR PAGO PRA LOJA',
  // Scanntech (a coluna Mes sai da tela, mas continua sendo usada pelo filtro de mês e ano)
  'MES', 'QUINZENA', 'PERIODO', 'ESTADO', 'MUNICIPIO', 'CNPJ', 'CODIGO UNICO PDV',
  'QUINZENA DO FECHAMENTO DA PROMO', 'REDE VAREJISTA', 'BANDEIRA',
  // Acordos comerciais
  'IDUSUARIO', 'IDPLANILHA', 'TIPONATUREZALCTO', 'ORIGEMMOVIMENTO'
];

// Nome da coluna no portal, quando é diferente do título na planilha (títulos sem acento).
var TITULOS_NO_PORTAL = {
  'NOME DA LOJA': 'LOJA', 'IDEMPRESA': 'LOJA',
  'COMPLEMENTO': 'FORNECEDOR', 'VALLANCAMENTO': 'VALOR LANÇADO'
};

// Troque ao mudar o formato dos dados, para o portal não entregar o que ficou guardado da versão anterior.
var VERSAO_MEMORIA = 'v2';

// Quanto tempo (segundos) um resultado fica guardado para abrir rápido. O botão ↻ Atualizar busca na hora.
var MEMORIA_SEGUNDOS = 540;

var SSO_VALIDADE_HORAS = 8;

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');

  // Se veio de outro portal com ?token=..., tenta entrar direto
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);

  // "<" escapado para o JSON não quebrar a tag <script> da página
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  var pagina = template.evaluate()
      .setTitle('Acompanhamento de Reembolsos - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// LOGIN (aba LOGIN da planilha do grupo)
//   A = Usuário/E-mail · B = Senha (hash SHA-256) · C = Nome · E = Nível
// =====================================================================
var COL_LOGIN_USUARIO = 0; // A
var COL_LOGIN_SENHA = 1;   // B
var COL_LOGIN_NOME = 2;    // C
var COL_LOGIN_NIVEL = 4;   // E

function planilhaLogin_() {
  return SpreadsheetApp.openById(PLANILHA_LOGIN);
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
        nomeExibir: (dados[i][COL_LOGIN_NOME] || '').toString().trim(),
        nivel: dados[i][COL_LOGIN_NIVEL]
      };
    }
  }
  return null;
}

// Número da loja do usuário: LOJA11@..., GERENTELOJA102@... ou nome terminado em "- LJ11". 0 = não é loja.
function lojaDoLogin_(login, nomeExibir) {
  var m = /^(?:GERENTE)?LOJA0*(\d+)[.@]/i.exec((login || '').toString().trim()) ||
          /-\s*LJ\s*0*(\d+)\s*$/i.exec((nomeExibir || '').toString().trim());
  return m ? parseInt(m[1], 10) : 0;
}

// Direito de acesso da pessoa. A LOJA sempre fica presa ao próprio número, seja qual for o nível.
function direitoDe_(linha) {
  var loja = lojaDoLogin_(linha.nome, linha.nomeExibir);
  return { loja: loja, veTudo: !loja && lerNivel_(linha.nivel) <= NIVEL_MAX_VE_TUDO };
}

function montarSessao_(linha) {
  var direito = direitoDe_(linha);
  if (!direito.loja && !direito.veTudo) {
    return { sucesso: false, mensagem: 'Seu usuário não tem acesso a este portal.' };
  }
  var token = gerarTokenSSO_(linha.nome); // sem SSO_CHAVE o portal não abre: o passe é o que protege os dados
  var tokenDia = '';
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  return {
    sucesso: true,
    usuario: linha.nome,
    nome: direito.loja ? nomeDaLoja_(direito.loja) : (linha.nomeExibir || linha.nome),
    foto: direito.loja ? '' : fotoDoUsuario_(linha.nomeExibir || linha.nome),
    loja: direito.loja,
    veTudo: direito.veTudo,
    token: token,
    tokenDia: tokenDia
  };
}

function realizarLogin(usuario, senha) {
  try {
    aplicarTrocaAprovada_(usuario);
    var linha = buscarUsuarioLogin_(usuario);
    if (!linha) return { sucesso: false, mensagem: 'Usuário não encontrado no sistema.' };
    if (!senhaConfere_(senha, linha.senha)) return { sucesso: false, mensagem: 'Senha incorreta.' };
    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false, mensagem: erro.message };
  }
}

function entrarPorToken_(token) {
  try {
    var usuario = validarTokenSSO_(token);
    var linha = usuario ? buscarUsuarioLogin_(usuario) : null;
    return linha ? montarSessao_(linha) : null;
  } catch (erro) {
    return null;
  }
}

// Quem está pedindo os dados: sempre pelo passe assinado, nunca por algo enviado pelo navegador.
function sessaoDoToken_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) throw new Error('Sua sessão expirou. Saia e entre de novo.');
  // O passe é conferido sempre; o que fica guardado é só o direito da pessoa, para não ler a aba LOGIN a cada clique.
  var direito = lembrar_('direito|' + normalizarUsuario(usuario), false, function () {
    var linha = buscarUsuarioLogin_(usuario);
    if (!linha) return { semLogin: true };
    var d = direitoDe_(linha);
    d.usuario = linha.nome;
    return d;
  });
  if (direito.semLogin) throw new Error('Sua sessão expirou. Saia e entre de novo.');
  if (!direito.loja && !direito.veTudo) throw new Error('Seu usuário não tem acesso a este portal.');
  return direito;
}

// Devolve o resultado guardado ou calcula e guarda. A chave sempre leva a loja já decidida pelo servidor,
// então o resultado de uma loja nunca é entregue a outra. Sem memória disponível, só calcula.
function lembrar_(texto, forcar, calcular) {
  var memoria = CacheService.getScriptCache();
  var chave = 'r' + gerarHashSHA256_(VERSAO_MEMORIA + '|' + texto);
  if (!forcar) {
    try {
      var partes = parseInt(memoria.get(chave + 'n'), 10);
      if (partes) {
        var nomes = [];
        for (var i = 0; i < partes; i++) nomes.push(chave + 'p' + i);
        var achados = memoria.getAll(nomes);
        var json = nomes.map(function (n) { return achados[n]; });
        if (json.every(function (p) { return typeof p === 'string'; })) return JSON.parse(json.join(''));
      }
    } catch (erro) {}
  }
  var resultado = calcular();
  try {
    var texto2 = JSON.stringify(resultado), pedacos = {}, total = Math.ceil(texto2.length / 45000);
    if (total <= 40) { // cada pedaço cabe no limite de 100 KB do Google, mesmo com acentos
      for (var p = 0; p < total; p++) pedacos[chave + 'p' + p] = texto2.substr(p * 45000, 45000);
      memoria.putAll(pedacos, MEMORIA_SEGUNDOS);
      memoria.put(chave + 'n', String(total), MEMORIA_SEGUNDOS);
    }
  } catch (erro2) {}
  return resultado;
}

// =====================================================================
// DADOS: chamadas pelo navegador
// =====================================================================

// Lista as abas e, para o escritório, as lojas que podem ser escolhidas no filtro.
function getInicio(token, forcar) {
  var sessao = sessaoDoToken_(token);
  var dados = lembrar_('inicio|' + (sessao.loja || 'todas'), forcar, function () { return montarInicio_(sessao); });
  dados.token = gerarTokenSSO_(sessao.usuario);
  return dados;
}

function montarInicio_(sessao) {
  var planilha = SpreadsheetApp.openById(PLANILHA_DADOS);
  var abas = [], numeros = {};
  planilha.getSheets().forEach(function (aba) {
    if (aba.isSheetHidden() || aba.getLastColumn() < 1) return;
    var cabecalho = aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0];
    var modo = modoDaAba_(cabecalho);
    // aba sem coluna de loja: só o escritório vê (na dúvida, a loja não recebe)
    if (sessao.loja && !modo) return;
    abas.push(aba.getName());
    cabecalho.forEach(function (titulo) {
      var m = /^LJ\s*0*(\d+)$/i.exec(titulo.toString().trim());
      if (m) numeros[m[1]] = true;
    });
  });

  var nomes = nomesDasLojas_();
  Object.keys(nomes).forEach(function (n) { numeros[n] = true; });
  var lojas = sessao.veTudo ? Object.keys(numeros).map(Number).sort(function (a, b) { return a - b; })
    .map(function (n) { return { numero: n, nome: nomeDaLoja_(n) }; }) : [];

  return { abas: abas, lojas: lojas, lojaNome: sessao.loja ? nomeDaLoja_(sessao.loja) : '' };
}

// Tela inicial: os números de cada aba. Mesma regra do getAba: a loja só recebe o que é dela,
// e o quadro "por loja" só existe para o escritório com "Todas as lojas" escolhido.
function getResumoInicial(token, lojaEscolhida, numerosDasLojas, mes, ano, forcar) {
  var sessao = sessaoDoToken_(token);
  var loja = sessao.loja || (sessao.veTudo ? (parseInt(lojaEscolhida, 10) || 0) : -1);
  if (loja < 0) throw new Error('Seu usuário não tem acesso a este portal.');

  var chave = ['resumo', sessao.loja ? 'loja' : 'escritorio', loja, parseInt(mes, 10) || 0, parseInt(ano, 10) || 0, (numerosDasLojas || []).join(',')].join('|');
  var dados = lembrar_(chave, forcar, function () { return montarResumoInicial_(sessao, loja, numerosDasLojas, mes, ano); });
  dados.token = gerarTokenSSO_(sessao.usuario);
  return dados;
}

function montarResumoInicial_(sessao, loja, numerosDasLojas, mes, ano) {
  var fuso = Session.getScriptTimeZone();
  var periodo = periodoPedido_(mes, ano);
  var cartoes = [], porLoja = null, anos = [];
  if (sessao.veTudo && !loja) {
    porLoja = (numerosDasLojas || []).map(function (n) { return { numero: parseInt(n, 10) || 0, valores: [] }; })
      .filter(function (l) { return l.numero > 0; });
  }

  SpreadsheetApp.openById(PLANILHA_DADOS).getSheets().forEach(function (aba) {
    if (aba.isSheetHidden() || aba.getLastColumn() < 1) return;
    var valores = aba.getDataRange().getValues();
    var modo = modoDaAba_(valores[0]);
    if (sessao.loja && !modo) return;
    var tabela = montarTabela_(valores, valores, loja, fuso, true, periodo);
    cartoes.push({ aba: aba.getName(), resumo: tabela.resumo });
    anos = anos.concat(tabela.anos);
    if (porLoja) {
      porLoja.forEach(function (l) {
        var daLoja = modo ? montarTabela_(valores, valores, l.numero, fuso, true, periodo).resumo : [];
        l.valores.push(daLoja.length ? daLoja[0].valor : 0);
      });
    }
  });

  return { cartoes: cartoes, porLoja: porLoja, anos: anos };
}

// Uma aba, já filtrada. A loja escolhida no navegador só vale para o escritório.
function getAba(token, nomeAba, lojaEscolhida, mes, ano, forcar) {
  var sessao = sessaoDoToken_(token);
  var loja = sessao.loja || (sessao.veTudo ? (parseInt(lojaEscolhida, 10) || 0) : -1);
  if (loja < 0) throw new Error('Seu usuário não tem acesso a este portal.');

  var chave = ['aba', nomeAba, loja, parseInt(mes, 10) || 0, parseInt(ano, 10) || 0].join('|');
  var tabela = lembrar_(chave, forcar, function () {
    var aba = SpreadsheetApp.openById(PLANILHA_DADOS).getSheetByName(nomeAba);
    if (!aba || aba.isSheetHidden()) throw new Error('Aba não encontrada. Clique em ↻ Atualizar.');
    var faixa = aba.getDataRange();
    return montarTabela_(faixa.getValues(), faixa.getDisplayValues(), loja, Session.getScriptTimeZone(), false, periodoPedido_(mes, ano));
  });
  // se a aba não tiver coluna de loja, montarTabela_ já devolve vazio para loja > 0
  tabela.token = gerarTokenSSO_(sessao.usuario);
  return tabela;
}

// Nome mostrado no portal: LOJA + número (LOJA 01, LOJA 11, LOJA 102)
function nomeDaLoja_(numero) {
  return 'LOJA ' + (numero < 10 ? '0' : '') + numero;
}

function nomesDasLojas_() {
  var nomes = {};
  var aba = planilhaLogin_().getSheetByName('LOGIN');
  var dados = aba ? aba.getDataRange().getValues() : [];
  for (var i = 1; i < dados.length; i++) {
    var n = lojaDoLogin_(dados[i][COL_LOGIN_USUARIO], dados[i][COL_LOGIN_NOME]);
    if (n && /-\s*LJ/i.test(dados[i][COL_LOGIN_NOME])) nomes[n] = dados[i][COL_LOGIN_NOME].toString().trim();
  }
  return nomes;
}

// =====================================================================
// FILTRO POR LOJA (a coluna de loja é reconhecida pelo título)
//   'colunas' = uma dupla de colunas "LJ 01" por loja (quantidade e valor)
//   'nome'    = coluna "Nome Da Loja" (MEU PRATA LJ 11 BETIM, REDEFRUTI 102)
//   'empresa' = coluna IDEMPRESA (número da loja)
// O CNPJ não é usado: na aba SCANNTECH os CNPJs das lojas 04 e 05 estão trocados em relação à aba LOGIN.
// =====================================================================
function tituloLimpo_(texto) {
  return (texto === null || texto === undefined ? '' : texto).toString()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function modoDaAba_(cabecalho) {
  var titulos = cabecalho.map(tituloLimpo_);
  if (titulos.some(function (t) { return /^LJ\s*\d+$/.test(t); })) return 'colunas';
  if (titulos.indexOf('NOME DA LOJA') !== -1) return 'nome';
  if (titulos.indexOf('IDEMPRESA') !== -1) return 'empresa';
  return '';
}

function lojaDoNome_(texto) {
  var m = /\b(?:LJ|REDEFRUTI)\s*0*(\d+)\b/i.exec((texto || '').toString());
  return m ? parseInt(m[1], 10) : 0;
}

// =====================================================================
// FILTRO DE MÊS E ANO: cada aba usa a primeira destas colunas que tiver
// =====================================================================
var COLUNAS_DE_PERIODO = ['MES', 'DATA INICIO', 'DTMOVIMENTO'];
var NOMES_DOS_MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

function periodoPedido_(mes, ano) {
  return { mes: parseInt(mes, 10) || 0, ano: parseInt(ano, 10) || 0 };
}

function colunaDePeriodo_(limpos) {
  for (var p = 0; p < COLUNAS_DE_PERIODO.length; p++) {
    var c = limpos.indexOf(COLUNAS_DE_PERIODO[p]);
    if (c !== -1) return c;
  }
  return -1;
}

// Mês e ano de uma célula: data de verdade, "quinta-feira, 1 de outubro de 2026" ou "01/10/2026". null = sem data.
function periodoDaCelula_(x) {
  if (x instanceof Date) return isNaN(x.getTime()) ? null : { mes: x.getMonth() + 1, ano: x.getFullYear() };
  var texto = tituloLimpo_(x);
  var m = /DE\s+([A-Z]+)\s+DE\s+(\d{4})/.exec(texto);
  if (m && NOMES_DOS_MESES.indexOf(m[1]) !== -1) return { mes: NOMES_DOS_MESES.indexOf(m[1]) + 1, ano: parseInt(m[2], 10) };
  m = /^\d{1,2}\/(\d{1,2})\/(\d{4})/.exec(texto);
  return m ? { mes: parseInt(m[1], 10), ano: parseInt(m[2], 10) } : null;
}

// valores = getValues() · exibidos = getDisplayValues() · loja = 0 mostra tudo; > 0 só aquela loja
// soResumo = true calcula só as caixinhas, sem montar as linhas (mais rápido para a tela inicial)
// periodo = { mes, ano }; 0 = todos. Linha sem data só aparece com "todos".
function montarTabela_(valores, exibidos, loja, fuso, soResumo, periodo) {
  var vazio = { colunas: [], numericas: [], linhas: [], resumo: [], colunaFiltro: -1, anos: [] };
  if (!valores.length) return vazio;

  var titulos = valores[0].map(function (t) { return t.toString().trim(); });
  var limpos = titulos.map(tituloLimpo_);
  var modo = modoDaAba_(titulos);
  if (loja > 0 && !modo) return vazio; // aba sem coluna de loja nunca vai para uma loja

  // ---- colunas: as "LJ" vêm em dupla (1ª = quantidade, 2ª = valor)
  var lojaDaColuna = {}, parte = {}, vistas = {};
  limpos.forEach(function (t, c) {
    var m = /^LJ\s*0*(\d+)$/.exec(t);
    if (!m) return;
    var n = parseInt(m[1], 10);
    vistas[n] = (vistas[n] || 0) + 1;
    lojaDaColuna[c] = n;
    parte[c] = vistas[n] === 1 ? 'qtd' : 'valor';
  });

  var colQtd = -1, colValor = -1;
  var colunas = [];
  titulos.forEach(function (t, c) {
    if (lojaDaColuna[c] !== undefined) {
      if (loja > 0 && lojaDaColuna[c] !== loja) return;
      if (loja > 0 && parte[c] === 'qtd') colQtd = c;
      if (loja > 0 && parte[c] === 'valor') colValor = c;
      colunas.push({ c: c, titulo: loja > 0 ? (parte[c] === 'qtd' ? 'QUANTIDADE VENDIDA' : 'VALOR DA LOJA') : nomeDaLoja_(lojaDaColuna[c]) + (parte[c] === 'qtd' ? ' (QTD)' : ' (R$)') });
      return;
    }
    if (!t) return;
    if (COLUNAS_OCULTAS_TODOS.indexOf(limpos[c]) !== -1) return;
    if (loja > 0 && COLUNAS_OCULTAS_LOJA.indexOf(limpos[c]) !== -1) return;
    colunas.push({ c: c, titulo: TITULOS_NO_PORTAL[limpos[c]] || t });
  });
  if (modo === 'colunas' && loja > 0 && colQtd === -1 && colValor === -1) return vazio; // loja sem coluna nesta aba

  var colNomeLoja = limpos.indexOf('NOME DA LOJA'), colEmpresa = limpos.indexOf('IDEMPRESA');
  var colComplemento = limpos.indexOf('COMPLEMENTO');
  var colPeriodo = colunaDePeriodo_(limpos);
  var filtroMes = periodo ? periodo.mes : 0, filtroAno = periodo ? periodo.ano : 0;

  // ---- linhas
  var linhas = [], selecionadas = [], anosVistos = {};
  for (var i = 1; i < valores.length; i++) {
    var v = valores[i];
    // linha vazia (fórmula zerada e caixa de seleção desmarcada também contam como vazio)
    var temDado = v.some(function (x) { return x !== '' && x !== 0 && x !== false && x !== null; });
    if (!temDado) continue;

    if (loja > 0) {
      if (modo === 'colunas') {
        if (!(Number(v[colQtd]) > 0 || Number(v[colValor]) > 0)) continue;
      } else if (modo === 'nome') {
        if (lojaDoNome_(v[colNomeLoja]) !== loja) continue;
      } else if (Number(v[colEmpresa]) !== loja) {
        continue;
      }
    }
    if (colPeriodo !== -1) {
      var quando = periodoDaCelula_(v[colPeriodo]);
      if (quando) anosVistos[quando.ano] = true;
      if ((filtroMes || filtroAno) && (!quando || (filtroMes && quando.mes !== filtroMes) || (filtroAno && quando.ano !== filtroAno))) continue;
    }
    selecionadas.push(v);
    if (!soResumo) linhas.push(colunas.map(function (col) {
      var x = v[col.c];
      if (x instanceof Date) return Utilities.formatDate(x, fuso, 'dd/MM/yyyy');
      if (x === true) return 'Sim';
      if (x === false) return 'Não';
      if (col.c === colNomeLoja && lojaDoNome_(x)) return nomeDaLoja_(lojaDoNome_(x));
      if (col.c === colEmpresa && Number(x) > 0) return nomeDaLoja_(Number(x));
      if (col.c === colComplemento) return exibidos[i][col.c].toString().replace(/^\s*Rec de t[ií]tulo:\s*Cli:\s*/i, '').trim();
      return exibidos[i][col.c].toString().trim();
    }));
  }

  var numericas = colunas.map(function (col) {
    return col.c !== colEmpresa && selecionadas.some(function (v) { return typeof v[col.c] === 'number'; });
  });

  return {
    colunas: colunas.map(function (col) { return col.titulo; }),
    numericas: numericas,
    linhas: linhas,
    resumo: resumoDaAba_(modo, selecionadas, limpos, colValor, loja, parte),
    colunaFiltro: colunaDeFiltro_(colunas, limpos),
    anos: Object.keys(anosVistos).map(Number)
  };
}

function somar_(linhas, coluna, condicao) {
  if (coluna < 0) return 0;
  return linhas.reduce(function (total, v) {
    return total + (typeof v[coluna] === 'number' && (!condicao || condicao(v)) ? v[coluna] : 0);
  }, 0);
}

// Caixinhas de resumo no alto de cada aba
function resumoDaAba_(modo, linhas, limpos, colValor, loja, parte) {
  if (modo === 'colunas') {
    // Total da rede = soma dos valores das lojas, para fechar com o que cada loja vê.
    // A coluna VALOR A REVALORIZAR da planilha não é usada: ela não bate com as colunas das lojas.
    var total = loja > 0 ? somar_(linhas, colValor) : Object.keys(parte).reduce(function (soma, c) {
      return parte[c] === 'valor' ? soma + somar_(linhas, Number(c)) : soma;
    }, 0);
    return [
      { rotulo: 'Valor a revalorizar', valor: total, tipo: 'moeda' },
      { rotulo: 'Produtos', valor: linhas.length, tipo: 'inteiro' }
    ];
  }
  if (modo === 'nome') {
    return [
      { rotulo: 'Reembolso', valor: somar_(linhas, limpos.indexOf('REEMBOLSO')), tipo: 'moeda' },
      { rotulo: 'Quantidade', valor: somar_(linhas, limpos.indexOf('QUANTIDADE')), tipo: 'inteiro' }
    ];
  }
  if (modo === 'empresa') {
    var colValorLanc = limpos.indexOf('VALLANCAMENTO'), colConta = limpos.indexOf('DESCRCTACONTABIL');
    var daConta = function (texto) {
      return function (v) { return tituloLimpo_(v[colConta]).indexOf(texto) !== -1; };
    };
    return [
      { rotulo: 'Total recebido', valor: somar_(linhas, colValorLanc), tipo: 'moeda' },
      { rotulo: 'Sell in', valor: somar_(linhas, colValorLanc, daConta('SELL IN')), tipo: 'moeda' },
      { rotulo: 'Sell out', valor: somar_(linhas, colValorLanc, daConta('SELL OUT')), tipo: 'moeda' }
    ];
  }
  return [{ rotulo: 'Linhas', valor: linhas.length, tipo: 'inteiro' }];
}

function colunaDeFiltro_(colunas, limpos) {
  var preferidas = ['TITULO DA PROMO', 'INDUSTRIA', 'DESCRCTACONTABIL'];
  for (var p = 0; p < preferidas.length; p++) {
    for (var i = 0; i < colunas.length; i++) {
      if (limpos[colunas[i].c] === preferidas[p]) return i;
    }
  }
  return -1;
}

// Rode no editor para conferir o que cada loja recebe em cada aba.
function conferirPortal() {
  var planilha = SpreadsheetApp.openById(PLANILHA_DADOS);
  planilha.getSheets().forEach(function (aba) {
    var faixa = aba.getDataRange(), v = faixa.getValues(), d = faixa.getDisplayValues();
    Logger.log('== ' + aba.getName() + ' · filtro: ' + (modoDaAba_(v[0]) || 'SEM COLUNA DE LOJA (só escritório)'));
    var numeros = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 101, 102];
    Logger.log(numeros.map(function (n) {
      return (n ? 'LJ' + n : 'TODAS') + '=' + montarTabela_(v, d, n, Session.getScriptTimeZone()).linhas.length;
    }).join(' · '));
  });
}

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon) — padrão Meu Prata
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
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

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
  var hms = Utilities.formatDate(agora, Session.getScriptTimeZone(), "HH:mm:ss").split(':');
  var passados = Number(hms[0]) * 3600 + Number(hms[1]) * 60 + Number(hms[2]);
  var dados = JSON.stringify({ u: linha.nome, s: marcaDaSenha_(linha.senha), exp: agora.getTime() + (86400 - passados) * 1000 });
  var dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  return dadosB64 + '.' + assinarDia_(dadosB64);
}

// Chamada pelo navegador ao abrir o portal com "Manter conectado": entra sem pedir senha se o passe do dia ainda vale
function retomarSessao(tokenDia) {
  try {
    var partes = (tokenDia || '').toString().split('.');
    if (partes.length !== 2 || assinarDia_(partes[0]) !== partes[1]) return { sucesso: false };

    // ATENÇÃO: base64DecodeWebSafe (DEcodificar), igual ao validarTokenSSO_
    var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!dados.u || !dados.exp || Date.now() > dados.exp) return { sucesso: false };

    // troca de senha aprovada passa a valer aqui também: a pessoa é levada ao login para usar a senha nova
    aplicarTrocaAprovada_(dados.u);

    var linha = buscarUsuarioLogin_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false }; // usuário removido ou senha trocada

    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// remove espaços (inclusive internos) e deixa minúsculo, para comparar login
function normalizarUsuario(usuario) {
  return usuario.toString().trim().toLowerCase().replace(/\s+/g, '');
}

// "5" ou 5 -> 5. Qualquer coisa que não seja SÓ um número (vazio, texto, data) -> 999 (sem acesso restrito).
// Não usa parseInt direto: parseInt("01/10/2026 10:30") daria 1, o nível mais alto.
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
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
  var linha = buscarUsuarioLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: "Usuário não encontrado." };
  if (!senhaConfere_(senhaAtual, linha.senha)) return { sucesso: false, mensagem: "A senha atual está incorreta." };

  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 4) return { sucesso: false, mensagem: "A nova senha precisa ter pelo menos 4 caracteres." };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: "A nova senha é igual à atual." };

  var aba = abaSolicitacoesSenha_(true);
  var dados = aba.getDataRange().getValues();
  var usuarioBusca = normalizarUsuario(linha.nome);
  var novoHash = gerarHashSHA256_(nova);

  // se a pessoa já tem um pedido PENDENTE, ele é atualizado (não acumula vários pedidos)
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

    var abaLogin = planilhaLogin_().getSheetByName("LOGIN");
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
  } catch (erro) {
    Logger.log('Troca de senha aprovada não aplicada: ' + erro.message);
  }
}

// =====================================================================
// FOTOS DO ORGANOGRAMA
// Cada foto da pasta tem o nome da pessoa (ex.: "BRENO", "LUCAS H", "CLAUDIO E.").
// A foto vale para a pessoa do organograma cujo 1º nome é igual ao 1º nome do arquivo
// e cujos sobrenomes começam com as outras partes ("LUCAS H" -> "Lucas Henrique Souza").
// A coluna F da aba ORGANOGRAMA é opcional: um link do Drive ou o nome do arquivo, para
// quando o nome não bater sozinho.
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor".
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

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
  cache.put('fotos_organograma', JSON.stringify(fotos), 600);
  return fotos;
}

// "Cláudio E." -> "CLAUDIO E"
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
    // se duas fotos servirem, fica a de nome mais completo ("LUCAS H" ganha de "LUCAS")
    if (f.chave.length > melhorTam) { melhor = f.id; melhorTam = f.chave.length; }
  });
  return melhor;
}

// FOTO DO USUÁRIO LOGADO (círculo no topo do portal): mesma pasta de fotos, procurando pelo nome do login.
// 1º tenta a regra do organograma (1º nome igual + sobrenomes); se não achar, aceita só o 1º nome
// quando existir UMA única foto com esse nome na pasta (com duas "CLAUDIO", por exemplo, não escolhe nenhuma).
function fotoDoUsuario_(nomeUsuario) {
  try {
    var fotos = lerFotosOrganograma_();
    var id = acharFoto_(nomeUsuario, '', fotos);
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

// Rode UMA vez (no editor, selecione e clique em Executar) para gerar uma chave;
// copie o valor do log e cole como SSO_CHAVE em TODOS os portais.
function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}
