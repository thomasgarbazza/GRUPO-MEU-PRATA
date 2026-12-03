// =====================================================================
// PORTAL DE NOTAS E DESPESAS — PORTAL GRUPO MEU PRATA
// A pessoa lança a nota (o que é, valor, data, categoria) com a FOTO do comprovante/nota/ticket.
// A foto vai para uma pasta do Drive; a linha vai para a aba NOTAS da planilha.
// Quem vê o quê é definido pelo ADM na tela "👥 Acessos" (aba ACESSOS NOTAS).
// Toda conferência de quem é a pessoa e do que ela pode ver é feita AQUI, pelo passe assinado.
// Funções terminadas em "_" não podem ser chamadas pelo navegador.
// =====================================================================
var PLANILHA_NOTAS = '11nWDqZQR83MFzrMf2_5iABbRuvASnOwD1c6F1mGITJE'; // LOJA 28 - ESTRELA DALVA
var PLANILHA_LOGIN = '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y'; // planilha central (aba LOGIN e USUARIOS EXTERNOS)

// ID desta implantação: o trecho do link publicado entre /s/ e /exec.
// Preencha depois de publicar (é o mesmo link que vai no cartão do Portal de Links).
// Serve para reconhecer os usuários externos liberados para este projeto.
var ID_IMPLANTACAO = 'AKfycbyOh_rakKh1vf-F4cZwO8OsMuqLZ5YjpXNkYCAiDqn3DyveSvn8V1zahj19MBpEmKk-Rw';

var SSO_VALIDADE_HORAS = 8;
var MEMORIA_DIREITO_SEG = 120;  // quanto tempo o direito da pessoa fica guardado (mudanças valem em até 2 min)
var MEMORIA_EXTERNOS_SEG = 300; // tabela de externos guardada por até 5 min

// Abas criadas sozinhas na planilha de notas (a "Página1" não é mexida)
var ABA_NOTAS = 'NOTAS';
var ABA_ACESSOS = 'ACESSOS NOTAS';
var ABA_CATEGORIAS = 'CATEGORIAS';
var ABA_LOJAS = 'LOJAS';

var CABECALHO_NOTAS = ['ID', 'LANÇADO EM', 'DATA DA NOTA', 'LOJA', 'CATEGORIA', 'DESCRIÇÃO', 'ESTABELECIMENTO',
  'FORMA DE PAGAMENTO', 'VALOR', 'COMPROVANTE', 'ARQUIVO ID', 'USUÁRIO', 'NOME', 'STATUS', 'OBSERVAÇÃO ADM', 'ALTERADO EM',
  'TOTAL LIDO (IA)', 'VALOR CONFERE (IA)', 'CATEGORIA SUGERIDA (IA)',
  // dados lidos do comprovante, para controle
  'TIPO DE DOCUMENTO', 'CNPJ FORNECEDOR', 'Nº DOCUMENTO', 'CHAVE DE ACESSO / LINHA DIGITÁVEL', 'VENCIMENTO LIDO', 'DESCONTO LIDO',
  // pagamento (fluxo de caixa), definido na conferência pelo contábil
  'PRAZO (DIAS)', 'DATA PROGRAMADA', 'PAGAMENTO', 'PAGO EM', 'CONFERIDO POR', 'CONFERIDO EM',
  'TEXTO LIDO DO COMPROVANTE',
  // lançada sem foto: a pessoa marcou "não tenho comprovante" e explicou o porquê (obrigatório)
  'SEM COMPROVANTE - JUSTIFICATIVA',
  // endereço da NFC-e na SEFAZ, lido do QR code da foto (abre a nota oficial no navegador)
  'LINK SEFAZ (QR CODE)',
  // CNPJs escritos na nota além do fornecedor (destinatário, transportadora…): cruzados com o CNPJ das lojas
  'CNPJS NA NOTA (DESTINATÁRIO)',
  // recusada pelo contábil → volta para quem lançou corrigir; cada recusa e cada reenvio ficam registrados aqui
  'HISTÓRICO DE RECUSAS'];
var N = { ID: 0, LANCADO: 1, DATA: 2, LOJA: 3, CATEGORIA: 4, DESCRICAO: 5, ESTAB: 6, FORMA: 7, VALOR: 8,
  LINK: 9, ARQ: 10, USUARIO: 11, NOME: 12, STATUS: 13, OBS: 14, ALTERADO: 15, TOTAL_IA: 16, CONFERE_IA: 17, CAT_IA: 18,
  TIPO_DOC: 19, CNPJ: 20, NUM_DOC: 21, CHAVE: 22, VENC_LIDO: 23, DESC_LIDO: 24,
  PRAZO: 25, DATA_PROG: 26, PAGAMENTO: 27, PAGO_EM: 28, CONF_POR: 29, CONF_EM: 30, TEXTO: 31, SEM_COMP: 32, LINK_SEFAZ: 33, CNPJS_DOC: 34,
  HIST: 35 };
var SITUACAO_PAGAMENTO = ['A PAGAR', 'PAGO'];

// Produtos de cada nota, lidos do comprovante pela IA (uma linha por produto)
var ABA_ITENS = 'ITENS NOTAS';
var CABECALHO_ITENS = ['ID DA NOTA', 'Nº', 'PRODUTO', 'QUANTIDADE', 'UNIDADE', 'VALOR UNITÁRIO', 'VALOR TOTAL', 'LOJA', 'DATA DA NOTA', 'LANÇADO POR'];

// ---- PARÂMETROS (aba PARAMETROS, definidos pelo ADM na tela ⚙️ Parâmetros) ----
// O VALOR da nota é sempre obrigatório (sem ele não há análise). Data opcional e vazia = data do lançamento.
var ABA_PARAMETROS = 'PARAMETROS';
var PARAMETROS_PADRAO = [
  ['OBRIGATORIO_FOTO', 'SIM', 'Foto do comprovante obrigatória na nota nova'],
  ['OBRIGATORIO_DESCRICAO', 'SIM', 'Descrição ("o que é esta nota") obrigatória'],
  ['OBRIGATORIO_DATA', 'SIM', 'Data da nota obrigatória (se não for e ficar vazia, vale a data do lançamento)'],
  ['OBRIGATORIO_CATEGORIA', 'SIM', 'Categoria obrigatória'],
  ['OBRIGATORIO_FORMA', 'NÃO', 'Forma de pagamento obrigatória'],
  ['OBRIGATORIO_ESTABELECIMENTO', 'NÃO', 'Onde foi comprado (estabelecimento) obrigatório'],
  ['IA_LIGADA', 'SIM', 'Ler o comprovante automaticamente (leitura gratuita do Google)'],
  ['IA_CONFIRMAR_DIFERENCA', 'SIM', 'Pedir confirmação quando o valor informado for diferente do total lido na nota'],
  ['IA_BLOQUEAR_DIFERENCA', 'NÃO', 'Não deixar enviar quando o valor informado for diferente do total lido na nota']
];

// ---- Leitura automática do comprovante (gratuita, pelo OCR do Google Drive) ----
var TOLERANCIA_VALOR = 0.05; // diferença em R$ aceita entre o total lido e o valor informado

// LANÇA = aba "Lançar nota" · ANÁLISE = aba "Análise dos gastos" · ABA NOTAS = aba "Notas lançadas" (vazio = SIM)
// ABA RESUMO = aba "Resumo por responsável" (vazio = NÃO)
// EDITA = pode editar e excluir as notas pendentes que vê (vazio = NÃO; quem lançou NÃO edita sem isso)
// CONFERE = contábil: confere/recusa as notas que vê e define prazo/data de pagamento (vazio = NÃO)
var CABECALHO_ACESSOS = ['USUÁRIO', 'NOME', 'LOJAS', 'VÊ', 'LANÇA', 'ANÁLISE', 'ATUALIZADO EM', 'ATUALIZADO POR', 'ABA NOTAS', 'ABA RESUMO', 'EDITA', 'CONFERE'];

var CATEGORIAS_PADRAO = ['Alimentação', 'Limpeza e higiene', 'Manutenção', 'Material de escritório', 'Embalagens',
  'Combustível e transporte', 'Serviços', 'Equipamentos e utensílios', 'Outros'];
var FORMAS_PAGAMENTO = ['Dinheiro (caixinha)', 'Pix', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Convênio', 'Outro'];
var STATUS_NOTA = ['PENDENTE', 'CONFERIDA', 'RECUSADA'];

var TIPOS_ARQUIVO = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
var TAMANHO_MAX_BYTES = 10 * 1024 * 1024;
// Várias fotos por nota (ex.: cupom + comprovante do cartão, nota longa em 2 partes).
// Na aba NOTAS: ARQUIVO ID = ids separados por vírgula; COMPROVANTE = um link por linha. Nota antiga (1 foto) continua igual.
var MAX_FOTOS = 5;
function idsArquivos_(valor) { return (valor || '').toString().split(/[\s,;]+/).filter(String); }
function linkArquivo_(idArq) { return 'https://drive.google.com/file/d/' + idArq + '/view'; }
function listaArquivos_(d) {
  var a = d.arquivos && d.arquivos.length ? d.arquivos : (d.arquivo ? [d.arquivo] : []);
  if (a.length > MAX_FOTOS) throw new Error('No máximo ' + MAX_FOTOS + ' fotos por nota.');
  return a;
}

function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');
  var sessao = null;
  var token = e && e.parameter ? e.parameter.token : null;
  if (token) sessao = entrarPorToken_(token);
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');
  var pagina = template.evaluate()
      .setTitle('Notas e Despesas - Grupo Meu Prata')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// =====================================================================
// LOGIN — aba LOGIN da planilha central (só lida)
//   A = Usuário · B = Senha (hash SHA-256) · C = Nome · E = Nível (0 = ADM)
// + aba USUARIOS EXTERNOS (só lida): A usuário · B hash · C nome · D ativo · G projetos liberados
// =====================================================================
var COL_LOGIN_USUARIO = 0, COL_LOGIN_SENHA = 1, COL_LOGIN_NOME = 2, COL_LOGIN_NIVEL = 4;

function planilhaLogin_() { return SpreadsheetApp.openById(PLANILHA_LOGIN); }
function planilhaNotas_() { return SpreadsheetApp.openById(PLANILHA_NOTAS); }

function lerLoginTabela_() {
  var aba = planilhaLogin_().getSheetByName('LOGIN');
  return aba ? aba.getDataRange().getValues() : [];
}

function buscarNaLogin_(usuario, dados) {
  dados = dados || lerLoginTabela_();
  var busca = normalizarUsuario(usuario);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][COL_LOGIN_USUARIO] && normalizarUsuario(dados[i][COL_LOGIN_USUARIO]) === busca) {
      return {
        nome: dados[i][COL_LOGIN_USUARIO].toString().trim(),
        senha: dados[i][COL_LOGIN_SENHA],
        nomeExibir: (dados[i][COL_LOGIN_NOME] || '').toString().trim(),
        nivel: dados[i][COL_LOGIN_NIVEL],
        externo: false
      };
    }
  }
  return null;
}

// ID deste projeto para conferir a coluna G dos externos
function idDesteProjeto_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO.trim();
  try {
    var m = /\/s\/([^\/]+)\/(?:exec|dev)/.exec(ScriptApp.getService().getUrl() || '');
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

function lerExternos_() {
  var memoria = CacheService.getScriptCache();
  try { var salvo = memoria.get('externos_v1'); if (salvo) return JSON.parse(salvo); } catch (e) {}
  var lista = [];
  try {
    var aba = planilhaLogin_().getSheetByName('USUARIOS EXTERNOS');
    if (!aba) return lista;
    var v = aba.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (!v[i][0]) continue;
      lista.push({
        usuario: v[i][0].toString().trim(), senha: (v[i][1] || '').toString().trim(),
        nome: (v[i][2] || '').toString().trim(), ativo: tituloLimpo_(v[i][3]) === 'SIM',
        projetos: (v[i][6] || '').toString().trim().split(/\s+/).filter(String),
        perfil: (v[i][7] || '').toString().trim(), setor: (v[i][8] || '').toString().trim()
      });
    }
  } catch (erro) {
    Logger.log('Externos não lidos: ' + erro.message);
    return lista; // fora do ar: os usuários padrão continuam entrando
  }
  try { memoria.put('externos_v1', JSON.stringify(lista), MEMORIA_EXTERNOS_SEG); } catch (e) {}
  return lista;
}

function buscarExterno_(usuario) {
  var busca = normalizarUsuario(usuario), id = idDesteProjeto_();
  var lista = lerExternos_();
  for (var i = 0; i < lista.length; i++) {
    var x = lista[i];
    if (normalizarUsuario(x.usuario) !== busca) continue;
    if (!x.ativo || !id || x.projetos.indexOf(id) === -1) return null;
    return { nome: x.usuario, senha: x.senha, nomeExibir: x.nome, nivel: '', externo: true };
  }
  return null;
}

// LOGIN primeiro; se não achar, externos liberados para este projeto
function buscarUsuario_(usuario) {
  if (!usuario) return null;
  return buscarNaLogin_(usuario) || buscarExterno_(usuario);
}

// Número da loja pelo login: LOJA28@..., GERENTELOJA28@... ou nome terminado em "- LJ28". 0 = não é loja.
function lojaDoLogin_(login, nomeExibir) {
  var m = /^(?:GERENTE)?LOJA0*(\d+)[.@]/i.exec((login || '').toString().trim()) ||
          /-\s*LJ\s*0*(\d+)\s*$/i.exec((nomeExibir || '').toString().trim());
  return m ? parseInt(m[1], 10) : 0;
}

// =====================================================================
// DIREITO DE ACESSO (definido pelo ADM na aba ACESSOS NOTAS)
//   LOJAS   = números separados por espaço ("28 30") ou TODAS
//   VÊ      = NENHUMA (sem acesso) · MINHAS (só as que lançou) · LOJA (todas as notas das lojas liberadas)
//   LANÇA   = SIM/NÃO (pode lançar nota nova)
//   ANÁLISE = SIM/NÃO (vê a aba de análise dos gastos, com o que pode ver)
// Regras automáticas:
//   ADM (nível 0 na aba LOGIN) vê e faz tudo. Externo nunca é ADM.
//   Qualquer outra pessoa (inclusive login de loja) sem linha = sem acesso até o ADM liberar.
// =====================================================================
function lerRegras_() {
  var aba = planilhaNotas_().getSheetByName(ABA_ACESSOS);
  var regras = {};
  if (!aba) return regras;
  var v = aba.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    regras[normalizarUsuario(v[i][0])] = {
      linha: i + 1,
      usuario: v[i][0].toString().trim(),
      lojas: (v[i][2] || '').toString().trim().toUpperCase(),
      ve: tituloLimpo_(v[i][3]) || 'NENHUMA',
      lanca: tituloLimpo_(v[i][4]) === 'SIM',
      analise: tituloLimpo_(v[i][5]) === 'SIM',
      notas: tituloLimpo_(v[i][8]) !== 'NAO', // coluna I; vazia = vê a aba de notas
      resumo: tituloLimpo_(v[i][9]) === 'SIM', // coluna J; vazia = não vê o resumo por responsável
      edita: tituloLimpo_(v[i][10]) === 'SIM', // coluna K; vazia = não edita nem exclui notas
      confere: tituloLimpo_(v[i][11]) === 'SIM' // coluna L; vazia = não confere
    };
  }
  return regras;
}

function lerNumerosLojas_(texto) {
  return (texto || '').toString().split(/[^0-9]+/).filter(String).map(function (n) { return parseInt(n, 10); })
    .filter(function (n) { return n > 0; });
}

function direitoDe_(linha, regras) {
  var adm = !linha.externo && lerNivel_(linha.nivel) === 0;
  var base = { usuario: linha.nome, nome: linha.nomeExibir || linha.nome, externo: !!linha.externo, adm: adm };
  if (adm) return objeto_(base, { acesso: true, todasLojas: true, lojas: [], ve: 'TODAS', lanca: true, notas: true, analise: true, resumo: true, edita: true, confere: true, origem: 'ADM' });
  var regra = (regras || lerRegras_())[normalizarUsuario(linha.nome)];
  if (regra) {
    var todas = /TODAS/.test(regra.lojas);
    return objeto_(base, {
      acesso: (regra.ve === 'MINHAS' || regra.ve === 'LOJA') && (regra.lanca || regra.notas || regra.analise || regra.resumo),
      notas: regra.notas,
      resumo: regra.resumo,
      edita: regra.edita,
      confere: regra.confere,
      todasLojas: todas, lojas: todas ? [] : lerNumerosLojas_(regra.lojas),
      ve: regra.ve, lanca: regra.lanca, analise: regra.analise, origem: 'ADM definiu'
    });
  }
  // sem linha na aba = sem acesso (inclusive login de loja): tudo é liberado pelo ADM
  return objeto_(base, { acesso: false, todasLojas: false, lojas: [], ve: 'NENHUMA', lanca: false, notas: false, analise: false, resumo: false, edita: false, confere: false, origem: 'sem liberação' });
}

function objeto_(a, b) { var r = {}; [a, b].forEach(function (o) { for (var k in o) r[k] = o[k]; }); return r; }

// Quem está pedindo: sempre pelo passe assinado, nunca por algo enviado pelo navegador.
function sessaoDoToken_(token) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) throw new Error('SESSAO_EXPIRADA');
  var memoria = CacheService.getScriptCache(), chave = 'dir|' + normalizarUsuario(usuario);
  var d = null;
  try { var s = memoria.get(chave); if (s) d = JSON.parse(s); } catch (e) {}
  if (!d) {
    var linha = buscarUsuario_(usuario);
    if (!linha) throw new Error('SESSAO_EXPIRADA');
    d = direitoDe_(linha);
    try { memoria.put(chave, JSON.stringify(d), MEMORIA_DIREITO_SEG); } catch (e) {}
  }
  if (!d.acesso) throw new Error('Seu acesso a este portal ainda não foi liberado. Fale com o administrador.');
  return d;
}

function esquecerDireito_(usuario) {
  try { CacheService.getScriptCache().remove('dir|' + normalizarUsuario(usuario)); } catch (e) {}
}

// Editar/excluir: ADM sempre; os outros só se o ADM marcou "Pode editar" e a nota ainda está PENDENTE.
// Quem lançou a nota NÃO edita por ter lançado.
function podeEditarNota_(d, nota) {
  if (d.adm) return true;
  var status = tituloLimpo_(nota[N.STATUS]) || 'PENDENTE';
  // nota recusada pelo contábil volta como pendência para quem lançou: essa pessoa pode corrigir (ou excluir) mesmo sem "Pode editar"
  if (status === 'RECUSADA' && normalizarUsuario(nota[N.USUARIO] || '') === normalizarUsuario(d.usuario)) return true;
  return !!d.edita && podeVerNota_(d, nota) && status === 'PENDENTE';
}

// Histórico de recusas: uma linha por acontecimento ("03/12/2026 14:10 · Recusada por fulano: motivo")
function registrarHistorico_(aba, i, atual, texto) {
  var fuso = Session.getScriptTimeZone();
  var linha = Utilities.formatDate(new Date(), fuso, 'dd/MM/yyyy HH:mm') + ' · ' + texto;
  var novo = ((atual || '').toString().trim() ? atual.toString().trim() + '\n' : '') + linha;
  aba.getRange(i + 1, N.HIST + 1).setValue(textoSeguro_(novo.slice(-5000)));
}

function lojaPermitida_(d, numero) {
  return d.adm || d.todasLojas || d.lojas.indexOf(Number(numero)) !== -1;
}

function podeVerNota_(d, nota) {
  if (d.adm) return true;
  var minha = normalizarUsuario(nota[N.USUARIO] || '') === normalizarUsuario(d.usuario);
  if (minha) return true;
  return d.ve === 'LOJA' && lojaPermitida_(d, numeroDaLoja_(nota[N.LOJA]));
}

// =====================================================================
// SESSÃO / LOGIN (chamadas pelo navegador)
// =====================================================================
function montarSessao_(linha) {
  var d = direitoDe_(linha);
  if (!d.acesso) return { sucesso: false, mensagem: 'Seu acesso a este portal ainda não foi liberado. Fale com o administrador.' };
  var tokenDia = '';
  try { tokenDia = gerarTokenDia_(linha); } catch (erro) {}
  return {
    sucesso: true,
    usuario: linha.nome,
    nome: d.nome,
    foto: fotoDoUsuario_(linha.nomeExibir || linha.nome),
    adm: d.adm,
    token: gerarTokenSSO_(linha.nome),
    tokenDia: tokenDia
  };
}

function realizarLogin(usuario, senha) {
  try {
    usuario = (usuario || '').toString().trim();
    if (estaBloqueado_(usuario)) return { sucesso: false, mensagem: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.' };
    aplicarTrocaAprovada_(usuario);
    var linha = buscarUsuario_(usuario);
    if (!linha || !senhaConfere_(senha, linha.senha)) {
      registrarErroSenha_(usuario);
      return { sucesso: false, mensagem: 'Usuário ou senha incorretos.' };
    }
    limparErrosSenha_(usuario);
    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false, mensagem: erro.message };
  }
}

function entrarPorToken_(token) {
  try {
    var usuario = validarTokenSSO_(token);
    var linha = usuario ? buscarUsuario_(usuario) : null;
    return linha ? montarSessao_(linha) : null;
  } catch (erro) {
    return null;
  }
}

// 5 senhas erradas = 15 minutos de bloqueio para aquele usuário
function estaBloqueado_(usuario) {
  return Number(CacheService.getScriptCache().get('blq|' + normalizarUsuario(usuario)) || 0) >= 5;
}
function registrarErroSenha_(usuario) {
  var c = CacheService.getScriptCache(), k = 'blq|' + normalizarUsuario(usuario);
  c.put(k, String(Number(c.get(k) || 0) + 1), 900);
}
function limparErrosSenha_(usuario) { CacheService.getScriptCache().remove('blq|' + normalizarUsuario(usuario)); }

// =====================================================================
// PLANILHA: abas criadas sozinhas
// =====================================================================
function abaNotas_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_NOTAS);
  if (!aba) {
    aba = p.insertSheet(ABA_NOTAS);
    if (aba.getMaxColumns() < CABECALHO_NOTAS.length) aba.insertColumnsAfter(aba.getMaxColumns(), CABECALHO_NOTAS.length - aba.getMaxColumns());
    aba.getRange(1, 1, 1, CABECALHO_NOTAS.length).setValues([CABECALHO_NOTAS]).setFontWeight('bold')
      .setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('C2:C').setNumberFormat('dd/MM/yyyy');
    aba.getRange('I2:I').setNumberFormat('"R$" #,##0.00');
    aba.getRange('N2:N').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(STATUS_NOTA, true).setAllowInvalid(false).build());
    formatarColunasNovas_(aba);
  } else if (aba.getRange(1, CABECALHO_NOTAS.length).getValue() !== CABECALHO_NOTAS[CABECALHO_NOTAS.length - 1]) {
    // aba criada por versão anterior: acrescenta os títulos que faltam (da coluna Q em diante), sem mexer nos dados
    if (aba.getMaxColumns() < CABECALHO_NOTAS.length) aba.insertColumnsAfter(aba.getMaxColumns(), CABECALHO_NOTAS.length - aba.getMaxColumns());
    aba.getRange(1, N.TOTAL_IA + 1, 1, CABECALHO_NOTAS.length - N.TOTAL_IA).setValues([CABECALHO_NOTAS.slice(N.TOTAL_IA)])
      .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
    formatarColunasNovas_(aba);
  }
  return aba;
}

function formatarColunasNovas_(aba) {
  aba.getRange(2, N.TOTAL_IA + 1, aba.getMaxRows() - 1, 1).setNumberFormat('"R$" #,##0.00');
  aba.getRange(2, N.DESC_LIDO + 1, aba.getMaxRows() - 1, 1).setNumberFormat('"R$" #,##0.00');
  aba.getRange(2, N.VENC_LIDO + 1, aba.getMaxRows() - 1, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(2, N.DATA_PROG + 1, aba.getMaxRows() - 1, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(2, N.PAGO_EM + 1, aba.getMaxRows() - 1, 1).setNumberFormat('dd/MM/yyyy');
  aba.getRange(2, N.CNPJ + 1, aba.getMaxRows() - 1, 3).setNumberFormat('@'); // CNPJ, nº e chave como texto (não viram número)
}

function abaItens_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_ITENS);
  if (!aba) {
    aba = p.insertSheet(ABA_ITENS);
    aba.getRange(1, 1, 1, CABECALHO_ITENS.length).setValues([CABECALHO_ITENS]).setFontWeight('bold')
      .setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
    aba.getRange('F2:G').setNumberFormat('"R$" #,##0.00');
    aba.getRange('I2:I').setNumberFormat('dd/MM/yyyy');
  }
  return aba;
}

function abaAcessos_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_ACESSOS);
  if (!aba) {
    aba = p.insertSheet(ABA_ACESSOS);
    aba.getRange(1, 1, 1, CABECALHO_ACESSOS.length).setValues([CABECALHO_ACESSOS]).setFontWeight('bold')
      .setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
  } else if (!aba.getRange(1, CABECALHO_ACESSOS.length).getValue()) {
    // aba criada por versão anterior: acrescenta os títulos das colunas I, J e K (ABA NOTAS, ABA RESUMO, EDITA)
    aba.getRange(1, 9, 1, 4).setValues([CABECALHO_ACESSOS.slice(8, 12)])
      .setFontWeight('bold').setBackground('#0B2545').setFontColor('#FFFFFF');
  }
  return aba;
}

function lerCategorias_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_CATEGORIAS);
  if (!aba) {
    aba = p.insertSheet(ABA_CATEGORIAS);
    aba.getRange(1, 1, CATEGORIAS_PADRAO.length + 1, 1)
      .setValues([['CATEGORIA']].concat(CATEGORIAS_PADRAO.map(function (c) { return [c]; })));
    aba.getRange('A1').setFontWeight('bold');
    aba.setFrozenRows(1);
  }
  return aba.getDataRange().getValues().slice(1).map(function (l) { return (l[0] || '').toString().trim(); }).filter(String);
}

// Lojas: aba LOJAS (NÚMERO · NOME).
// TODAS as lojas da rede entram sozinhas: as da aba LOGIN (nome terminado em "- LJ01", "- LJ 27"…) e a do nome
// desta planilha ("LOJA 28 - ESTRELA DALVA"). Loja nova na aba LOGIN aparece aqui sozinha (em até 10 min).
// Lojas digitadas à mão na aba (ou na tela ⚙️) também valem.
// Coluna C ATIVA: NÃO = a loja some do filtro, do lançamento e da escolha de lojas nos acessos (vazio = SIM).
// As notas já lançadas dessa loja continuam guardadas e aparecem em "Todas as lojas".
function lerLojas_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_LOJAS);
  if (!aba) {
    aba = p.insertSheet(ABA_LOJAS);
    aba.setFrozenRows(1);
  }
  // coluna D CNPJ: o CNPJ de cada loja, para conferir se a nota foi emitida para ela (preenchido pelo ADM)
  if (aba.getRange(1, 4).getValue() !== 'CNPJ') aba.getRange(1, 1, 1, 4).setValues([['NÚMERO', 'NOME', 'ATIVA', 'CNPJ']]).setFontWeight('bold');
  var lojas = aba.getDataRange().getValues().slice(1)
    .map(function (l) {
      var dig = (l[3] || '').toString().replace(/\D/g, '');
      return { numero: parseInt(l[0], 10) || 0, nome: (l[1] || '').toString().trim(), ativa: tituloLimpo_(l[2]) !== 'NAO',
        cnpj: cnpjValido_(dig) ? formatarCnpj_(dig) : '' };
    })
    .filter(function (l) { return l.numero > 0; });

  var tem = {};
  lojas.forEach(function (l) { tem[l.numero] = true; });
  var faltam = lojasDaRede_().filter(function (l) { return !tem[l.numero]; });
  if (faltam.length) {
    var lock = LockService.getScriptLock();
    if (lock.tryLock(10000)) {
      try {
        // relê dentro da trava para não duplicar se outra pessoa acabou de gravar
        var agora = {};
        aba.getDataRange().getValues().slice(1).forEach(function (l) { agora[parseInt(l[0], 10) || 0] = true; });
        faltam = faltam.filter(function (l) { return !agora[l.numero]; });
        if (faltam.length) aba.getRange(aba.getLastRow() + 1, 1, faltam.length, 3)
          .setValues(faltam.map(function (l) { return [l.numero, textoSeguro_(l.nome), 'SIM']; }));
      } finally {
        lock.releaseLock();
      }
    }
    lojas = lojas.concat(faltam.map(function (l) { return { numero: l.numero, nome: l.nome, ativa: true, cnpj: '' }; }));
  }
  return lojas.sort(function (a, b) { return a.numero - b.numero; });
}

// Lojas da rede: aba LOGIN (coluna C "MEU PRATA MANACÁS - LJ01") + a do nome desta planilha. Guardado por 10 min.
function lojasDaRede_() {
  var memoria = CacheService.getScriptCache();
  try { var s = memoria.get('lojas_rede_v1'); if (s) return JSON.parse(s); } catch (e) {}
  var achadas = {};
  try {
    var login = lerLoginTabela_();
    for (var i = 1; i < login.length; i++) {
      var nome = (login[i][COL_LOGIN_NOME] || '').toString().trim();
      var m = /^(.*?)\s*-\s*LJ\s*0*(\d+)\s*$/i.exec(nome) || /^(.*?)\s*\bREDEFRUTI\s*0*(\d+)\s*$/i.exec(nome);
      if (!m) continue;
      var n = parseInt(m[2], 10);
      if (n > 0 && !achadas[n]) achadas[n] = m[1].replace(/^\s*MEU\s+PRATA\s*/i, '').trim().toUpperCase();
    }
  } catch (erro) {
    Logger.log('Lojas da aba LOGIN não lidas: ' + erro.message);
  }
  var t = /LOJA\s*0*(\d+)\s*[-–]?\s*(.*)$/i.exec(planilhaNotas_().getName());
  if (t && !achadas[parseInt(t[1], 10)]) achadas[parseInt(t[1], 10)] = (t[2] || '').trim().toUpperCase();
  var lista = Object.keys(achadas).map(function (n) { return { numero: Number(n), nome: achadas[n] }; });
  try { memoria.put('lojas_rede_v1', JSON.stringify(lista), 600); } catch (e) {}
  return lista;
}

function nomeDaLoja_(numero, lojas) {
  var n = Number(numero);
  for (var i = 0; i < (lojas || []).length; i++) if (lojas[i].numero === n) return rotuloLoja_(lojas[i]);
  return 'LOJA ' + (n < 10 ? '0' : '') + n;
}
function rotuloLoja_(l) { return 'LOJA ' + (l.numero < 10 ? '0' : '') + l.numero + (l.nome ? ' - ' + l.nome : ''); }
function numeroDaLoja_(texto) {
  if (typeof texto === 'number') return texto;
  var m = /(\d+)/.exec((texto || '').toString());
  return m ? parseInt(m[1], 10) : 0;
}

// Lojas que a pessoa pode usar (para lançar e filtrar): só as ATIVAS
function lojasDaPessoa_(d, lojas) {
  var ativas = lojas.filter(function (l) { return l.ativa; });
  if (d.adm || d.todasLojas) return ativas.map(function (l) { return { numero: l.numero, nome: rotuloLoja_(l), cnpj: l.cnpj }; });
  return ativas.filter(function (l) { return d.lojas.indexOf(l.numero) !== -1; })
    .map(function (l) { return { numero: l.numero, nome: rotuloLoja_(l), cnpj: l.cnpj }; });
}

// Para qual loja a nota foi emitida: procura, entre os CNPJs escritos na nota, o CNPJ de alguma loja cadastrada.
// Devolve { numero, nome, cnpj } da loja achada, ou null (nota sem CNPJ de loja, ou lojas sem CNPJ cadastrado).
function lojaDestinoDaNota_(cnpjsDoc, lojas) {
  var lista = (cnpjsDoc || '').toString().split(/[,\s]+/).filter(String);
  if (!lista.length) return null;
  for (var i = 0; i < (lojas || []).length; i++) {
    if (lojas[i].cnpj && lista.indexOf(lojas[i].cnpj) !== -1) return { numero: lojas[i].numero, nome: rotuloLoja_(lojas[i]), cnpj: lojas[i].cnpj };
  }
  return null;
}

function lojaAtiva_(numero, lojas) {
  for (var i = 0; i < lojas.length; i++) if (lojas[i].numero === Number(numero)) return lojas[i].ativa;
  return false;
}

// =====================================================================
// DADOS PARA A TELA (uma chamada só ao abrir e ao atualizar)
// =====================================================================
function getDados(token) {
  try {
    var d = sessaoDoToken_(token);
    var lojas = lerLojas_();
    var param = lerParametros_();
    var fuso = Session.getScriptTimeZone();
    var v = abaNotas_().getDataRange().getValues();
    var notas = [];
    for (var i = 1; i < v.length; i++) {
      if (!v[i][N.ID]) continue;
      if (!podeVerNota_(d, v[i])) continue;
      notas.push(notaParaTela_(v[i], i + 1, fuso, lojas, d));
    }
    return {
      token: gerarTokenSSO_(d.usuario),
      direito: { adm: d.adm, ve: d.ve, lanca: d.lanca, notas: d.notas !== false, analise: d.analise, resumo: !!d.resumo, confere: !!(d.adm || d.confere), externo: d.externo, todasLojas: d.todasLojas },
      lojas: lojasDaPessoa_(d, lojas),
      // só para o ADM: o cadastro inteiro, com as lojas desligadas (tela ⚙️)
      cadastroLojas: d.adm ? lojas.map(function (l) { return { numero: l.numero, nome: l.nome, ativa: l.ativa, cnpj: l.cnpj }; }) : [],
      // CNPJ de todas as lojas: para avisar no lançamento quando a nota foi emitida para outra loja
      cnpjLojas: lojas.filter(function (l) { return l.cnpj; }).map(function (l) { return { numero: l.numero, nome: rotuloLoja_(l), cnpj: l.cnpj }; }),
      categorias: lerCategorias_(),
      formas: FORMAS_PAGAMENTO,
      ia: iaLigada_(param),
      parametros: param,
      notas: notas
    };
  } catch (erro) {
    if (erro.message === 'SESSAO_EXPIRADA') return { sessaoExpirada: true };
    throw erro;
  }
}

function notaParaTela_(l, linha, fuso, lojas, d) {
  var numero = numeroDaLoja_(l[N.LOJA]);
  var minha = normalizarUsuario(l[N.USUARIO] || '') === normalizarUsuario(d.usuario);
  var status = tituloLimpo_(l[N.STATUS]) || 'PENDENTE';
  return {
    id: l[N.ID].toString(),
    linha: linha,
    lancadoEm: textoData_(l[N.LANCADO], fuso, 'dd/MM/yyyy HH:mm'),
    data: l[N.DATA] instanceof Date ? Utilities.formatDate(l[N.DATA], fuso, 'yyyy-MM-dd') : dataIso_(l[N.DATA]),
    loja: numero,
    lojaNome: numero ? nomeDaLoja_(numero, lojas) : (l[N.LOJA] || '').toString(),
    categoria: (l[N.CATEGORIA] || '').toString(),
    descricao: (l[N.DESCRICAO] || '').toString(),
    estabelecimento: (l[N.ESTAB] || '').toString(),
    forma: (l[N.FORMA] || '').toString(),
    valor: Number(l[N.VALOR]) || 0,
    usuario: (l[N.USUARIO] || '').toString(),
    nome: (l[N.NOME] || l[N.USUARIO] || '').toString(),
    status: status,
    obs: (l[N.OBS] || '').toString(),
    temArquivo: !!l[N.ARQ],
    qtdArquivos: idsArquivos_(l[N.ARQ]).length,
    totalIa: Number(l[N.TOTAL_IA]) || 0,
    confereIa: tituloLimpo_(l[N.CONFERE_IA]), // SIM · NAO · '' (sem leitura)
    categoriaIa: (l[N.CAT_IA] || '').toString(),
    // dados lidos do comprovante
    tipoDoc: (l[N.TIPO_DOC] || '').toString(),
    cnpj: (l[N.CNPJ] || '').toString(),
    numDoc: (l[N.NUM_DOC] || '').toString(),
    chave: (l[N.CHAVE] || '').toString(),
    vencLido: isoDe_(l[N.VENC_LIDO], fuso),
    descLido: Number(l[N.DESC_LIDO]) || 0,
    temTexto: !!l[N.TEXTO],
    semComprovante: (l[N.SEM_COMP] || '').toString(),
    linkSefaz: (l[N.LINK_SEFAZ] || '').toString(),
    // recusas: o histórico inteiro e se a nota pendente é uma correção depois de recusada
    historico: (l[N.HIST] || '').toString(),
    reenviada: status === 'PENDENTE' && /Corrigida e reenviada/.test((l[N.HIST] || '').toString().split('\n').pop()),
    // loja para a qual a nota foi emitida (CNPJ do destinatário = CNPJ cadastrado da loja)
    destino: (function () {
      var dest = lojaDestinoDaNota_(l[N.CNPJS_DOC], lojas);
      return dest ? { numero: dest.numero, nome: dest.nome, cnpj: dest.cnpj, confere: dest.numero === numero } : null;
    })(),
    // pagamento (fluxo de caixa)
    prazo: l[N.PRAZO] === '' || l[N.PRAZO] === null ? '' : Number(l[N.PRAZO]),
    dataProg: isoDe_(l[N.DATA_PROG], fuso),
    pagamento: tituloLimpo_(l[N.PAGAMENTO]), // 'A PAGAR' · 'PAGO' · ''
    pagoEm: isoDe_(l[N.PAGO_EM], fuso),
    confPor: (l[N.CONF_POR] || '').toString(),
    confEm: textoData_(l[N.CONF_EM], fuso, 'dd/MM/yyyy HH:mm'),
    minha: minha,
    podeEditar: podeEditarNota_(d, l),
    podeConferir: podeConferirNota_(d, l)
  };
}

function isoDe_(x, fuso) {
  if (x instanceof Date && !isNaN(x.getTime())) return Utilities.formatDate(x, fuso, 'yyyy-MM-dd');
  return dataIso_(x);
}

// Conferir (contábil): ADM sempre; os outros só se o ADM marcou "Confere notas" e a pessoa vê a nota
function podeConferirNota_(d, nota) {
  return !!d.adm || (!!d.confere && podeVerNota_(d, nota));
}

// Colunas de dados lidos (T a Y) a partir da leitura do comprovante
function colunasLidas_(leitura) {
  if (!leitura) return ['', '', '', '', '', ''];
  return [textoSeguro_(leitura.tipo || ''), textoSeguro_(leitura.cnpj || ''), textoSeguro_(leitura.numero || ''),
    textoSeguro_(leitura.chave || leitura.linhaDigitavel || ''), lerDataIso_(leitura.vencimento) || '', leitura.desconto || ''];
}

// QR code da NFC-e: o endereço traz a chave de acesso (44 dígitos) → CNPJ do emitente e nº da nota EXATOS.
// (A SEFAZ-MG pede verificação "sou humano" na página, então os produtos não vêm de lá; o link fica guardado
// para a conferência abrir a nota oficial no navegador.) Devolve null se não for um QR de NFC-e válido.
function dadosDoQr_(url) {
  url = (url || '').toString().trim();
  var m = /^https?:\/\/([^\/\s?#]+)\/\S*[?&](?:p|chNFe)=(\d{44})/i.exec(url);
  if (!m || !/\.gov\.br$/i.test(m[1]) || url.length > 800 || !chaveValida_(m[2])) return null;
  var ch = m[2];
  return { url: url, chave: ch.replace(/(\d{4})(?=\d)/g, '$1 '), cnpj: cnpjValido_(ch.substring(6, 20)) ? formatarCnpj_(ch.substring(6, 20)) : '',
    numero: String(Number(ch.substring(25, 34)) || ''), modelo: ch.substring(20, 22) };
}
// dígito verificador da chave de acesso (módulo 11, pesos 2 a 9 da direita para a esquerda)
function chaveValida_(ch) {
  if (!/^\d{44}$/.test(ch)) return false;
  var soma = 0, peso = 2;
  for (var i = 42; i >= 0; i--) { soma += Number(ch[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  var resto = soma % 11, dv = resto < 2 ? 0 : 11 - resto;
  return dv === Number(ch[43]);
}
// colunas lidas (T a Y), corrigidas com o que veio do QR code
function colunasComQr_(leitura, qr) {
  var c = colunasLidas_(leitura);
  if (!qr) return c;
  if (!c[0]) c[0] = qr.modelo === '55' ? 'nota fiscal' : 'cupom fiscal';
  if (qr.cnpj) c[1] = qr.cnpj;
  if (qr.numero) c[2] = qr.numero;
  c[3] = qr.chave;
  return c;
}

// Pagamento inicial: boleto (e NF-e com duplicata/vencimento) já nasce "A PAGAR", com a data programada no vencimento lido
// (o contábil ajusta na conferência)
function pagamentoInicial_(leitura, forma) {
  var boleto = /BOLETO/.test(tituloLimpo_(forma)) || (leitura && /boleto/i.test(leitura.tipo || ''));
  var duplicata = leitura && /nota fiscal/i.test(leitura.tipo || '') && !!lerDataIso_(leitura.vencimento);
  if (!boleto && !duplicata) return ['', '', ''];
  return ['', (leitura && lerDataIso_(leitura.vencimento)) || '', 'A PAGAR'];
}

// =====================================================================
// LANÇAR / EDITAR / EXCLUIR NOTA
// d = { id?, data:'yyyy-MM-dd', loja, categoria, descricao, estabelecimento, forma, valor, arquivo?: { nome, mime, base64 },
//       leituraId?: o número da leitura feita pela IA (os itens vêm da memória do servidor, não do navegador) }
// =====================================================================
function salvarNota(token, d) {
  var s = sessaoDoToken_(token);
  d = d || {};
  var leitura = d.leituraId ? pegarLeitura_(d.leituraId, s.usuario) : null;
  var descricao = limitar_(d.descricao, 500), categoria = limitar_(d.categoria, 80);
  var estab = limitar_(d.estabelecimento, 120), forma = limitar_(d.forma, 40);
  var valor = Math.round(Number(d.valor) * 100) / 100;
  var loja = parseInt(d.loja, 10) || 0;
  var data = lerDataIso_(d.data);
  var param = lerParametros_();
  // "não tenho comprovante": libera lançar sem foto (mesmo com foto obrigatória), com justificativa obrigatória
  var arqs = listaArquivos_(d);
  var qr = dadosDoQr_(d.linkSefaz);
  var semComp = !arqs.length && !!d.semComprovante;
  var justificativa = semComp ? limitar_(d.justificativa, 500) : '';
  if (semComp && justificativa.replace(/\s/g, '').length < 5) throw new Error('Explique por que não tem comprovante.');

  if (param.OBRIGATORIO_DESCRICAO && !descricao) throw new Error('Descreva o que é a nota.');
  if (!isFinite(valor) || valor <= 0) throw new Error('Informe o valor da nota.');
  if (valor > 1000000) throw new Error('Valor muito alto. Confira o valor digitado.');
  if (!data && param.OBRIGATORIO_DATA) throw new Error('Informe a data da nota.');
  if (!data) { var h = new Date(); data = new Date(h.getFullYear(), h.getMonth(), h.getDate(), 12, 0, 0); }
  if (param.OBRIGATORIO_CATEGORIA && !categoria) throw new Error('Escolha a categoria.');
  if (param.OBRIGATORIO_FORMA && !forma) throw new Error('Informe a forma de pagamento.');
  if (param.OBRIGATORIO_ESTABELECIMENTO && !estab) throw new Error('Informe onde foi comprado.');
  if (leitura && param.IA_BLOQUEAR_DIFERENCA && leitura.total > 0 && Math.abs(leitura.total - valor) > TOLERANCIA_VALOR)
    throw new Error('O valor informado é diferente do total lido na nota (R$ ' + leitura.total.toFixed(2).replace('.', ',') + '). Corrija o valor.');
  if (data.getTime() > Date.now() + 2 * 86400000) throw new Error('A data da nota está no futuro. Confira.');
  if (!loja || !lojaPermitida_(s, loja)) throw new Error('Você não tem acesso a esta loja.');

  var lojas = lerLojas_();
  if (!d.id && !lojaAtiva_(loja, lojas)) throw new Error('Esta loja está desligada no portal. Fale com o administrador.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = abaNotas_();
    var v = aba.getDataRange().getValues();
    var agora = new Date();

    if (!d.id) {
      // ---- nota nova
      if (!s.lanca) throw new Error('Seu acesso não permite lançar notas.');
      if (!arqs.length && !semComp && param.OBRIGATORIO_FOTO) throw new Error('Anexe a foto do comprovante, nota ou ticket, ou marque que não tem comprovante.');
      var id = proximoId_(v);
      var gravados = arqs.map(function (a, k) { return gravarArquivo_(a, id, loja, data, estab, k); });
      var arq = { url: gravados.map(function (g) { return g.url; }).join('\n'), id: gravados.map(function (g) { return g.id; }).join(', ') };
      var conf = conferenciaIa_(leitura, valor);
      aba.appendRow([id, agora, data, nomeDaLoja_(loja, lojas), textoSeguro_(categoria), textoSeguro_(descricao),
        textoSeguro_(estab), textoSeguro_(forma), valor, arq.url, arq.id, s.usuario, textoSeguro_(s.nome), 'PENDENTE', '', '',
        conf.total, conf.confere, leitura ? textoSeguro_(leitura.categoria || '') : '']
        .concat(colunasComQr_(leitura, qr))
        .concat(pagamentoInicial_(leitura, forma))
        .concat(['', '', '', textoSeguro_(leitura && leitura.texto ? leitura.texto : ''), textoSeguro_(justificativa), qr ? textoSeguro_(qr.url) : '',
          leitura ? textoSeguro_((leitura.cnpjsDoc || []).join(', ')) : '']));
      if (leitura) gravarItens_(id, leitura.itens, nomeDaLoja_(loja, lojas), data, s.usuario);
      return { sucesso: true, id: id, mensagem: 'Nota ' + id + ' enviada!' + (leitura && leitura.itens.length ? ' (' + leitura.itens.length + ' produto(s) gravado(s))' : '') };
    }

    // ---- editar
    var i = linhaDaNota_(v, d.id);
    if (i < 0) throw new Error('Nota não encontrada. Clique em Atualizar.');
    var l = v[i];
    if (!podeEditarNota_(s, l)) throw new Error(s.edita ? 'Esta nota já foi conferida e não pode mais ser alterada.' : 'Seu acesso não permite editar notas. Fale com o administrador.');
    // fotos: as atuais continuam (ou vão para a lixeira, se a pessoa marcou "substituir") e as novas entram no fim
    var ids = idsArquivos_(l[N.ARQ]);
    if (arqs.length && d.substituirFotos) {
      ids.forEach(function (x) { try { DriveApp.getFileById(x).setTrashed(true); } catch (e) {} });
      ids = [];
    }
    if (ids.length + arqs.length > MAX_FOTOS) throw new Error('No máximo ' + MAX_FOTOS + ' fotos por nota (já tem ' + ids.length + ').');
    var base = ids.length;
    arqs.forEach(function (a, k) { ids.push(gravarArquivo_(a, l[N.ID], loja, data, estab, base + k).id); });
    ids.slice(0, base).forEach(function (x, k) { renomearArquivo_(x, l[N.ID], estab, loja, data, k); });
    var arqId = ids.join(', '), link = ids.map(linkArquivo_).join('\n');
    aba.getRange(i + 1, N.DATA + 1, 1, N.ARQ - N.DATA + 1).setValues([[data, nomeDaLoja_(loja, lojas), textoSeguro_(categoria),
      textoSeguro_(descricao), textoSeguro_(estab), textoSeguro_(forma), valor, link, arqId]]);
    aba.getRange(i + 1, N.ALTERADO + 1).setValue(agora);
    if (arqs.length) aba.getRange(i + 1, N.SEM_COMP + 1).setValue(''); // agora tem comprovante
    else if (semComp && !arqId) aba.getRange(i + 1, N.SEM_COMP + 1).setValue(textoSeguro_(justificativa));
    if (leitura) {
      // foto nova lida pela IA: troca a conferência e os produtos da nota
      var c2 = conferenciaIa_(leitura, valor);
      aba.getRange(i + 1, N.TOTAL_IA + 1, 1, 3).setValues([[c2.total, c2.confere, textoSeguro_(leitura.categoria || '')]]);
      aba.getRange(i + 1, N.TIPO_DOC + 1, 1, 6).setValues([colunasComQr_(leitura, qr)]);
      aba.getRange(i + 1, N.TEXTO + 1).setValue(textoSeguro_(leitura.texto || ''));
      aba.getRange(i + 1, N.CNPJS_DOC + 1).setValue(textoSeguro_((leitura.cnpjsDoc || []).join(', ')));
      removerItens_(l[N.ID]);
      gravarItens_(l[N.ID], leitura.itens, nomeDaLoja_(loja, lojas), data, l[N.USUARIO]);
    } else if (l[N.TOTAL_IA] !== '' && l[N.TOTAL_IA] !== null && Number(l[N.TOTAL_IA]) > 0) {
      // valor alterado sem foto nova: refaz a conferência com o total já lido
      aba.getRange(i + 1, N.CONFERE_IA + 1).setValue(Math.abs(Number(l[N.TOTAL_IA]) - valor) <= TOLERANCIA_VALOR ? 'SIM' : 'NÃO');
    }
    if (qr) {
      // QR code lido numa foto nova: guarda o link e corrige CNPJ / nº / chave com os dados exatos
      aba.getRange(i + 1, N.LINK_SEFAZ + 1).setValue(textoSeguro_(qr.url));
      if (!leitura) aba.getRange(i + 1, N.TIPO_DOC + 1, 1, 4).setValues([colunasComQr_({ tipo: l[N.TIPO_DOC], cnpj: l[N.CNPJ], numero: l[N.NUM_DOC], chave: l[N.CHAVE] }, qr).slice(0, 4)]);
    }
    if (tituloLimpo_(l[N.STATUS]) === 'RECUSADA') {
      // nota recusada e corrigida: volta para PENDENTE e entra de novo na fila do contábil (o motivo fica no histórico)
      aba.getRange(i + 1, N.STATUS + 1, 1, 2).setValues([['PENDENTE', '']]);
      registrarHistorico_(aba, i, l[N.HIST], 'Corrigida e reenviada por ' + s.usuario);
      return { sucesso: true, id: l[N.ID], reenviada: true, mensagem: 'Nota ' + l[N.ID] + ' corrigida e reenviada para conferência.' };
    }
    return { sucesso: true, id: l[N.ID], mensagem: 'Nota ' + l[N.ID] + ' alterada.' };
  } finally {
    lock.releaseLock();
  }
}

function excluirNota(token, id) {
  var s = sessaoDoToken_(token);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = abaNotas_(), v = aba.getDataRange().getValues();
    var i = linhaDaNota_(v, id);
    if (i < 0) throw new Error('Nota não encontrada. Clique em Atualizar.');
    if (!podeEditarNota_(s, v[i])) throw new Error(s.edita ? 'Esta nota já foi conferida e não pode ser excluída.' : 'Seu acesso não permite excluir notas. Fale com o administrador.');
    idsArquivos_(v[i][N.ARQ]).forEach(function (x) { try { DriveApp.getFileById(x).setTrashed(true); } catch (e) {} }); // vão para a lixeira do Drive
    aba.deleteRow(i + 1);
    removerItens_(id);
    return { sucesso: true, mensagem: 'Nota ' + id + ' excluída.' };
  } finally {
    lock.releaseLock();
  }
}

// Conferência (ADM ou contábil com "Confere notas"): CONFERIDA / RECUSADA / PENDENTE, observação e pagamento.
// pag = { prazo: dias (opcional), dataProgramada: 'yyyy-MM-dd' (opcional), pagamento: 'A PAGAR' | 'PAGO' | '', pagoEm: 'yyyy-MM-dd' }
// Com prazo e sem data, a data programada = data da nota + prazo.
function conferirNota(token, id, status, obs, pag) {
  var s = sessaoDoToken_(token);
  status = tituloLimpo_(status);
  if (STATUS_NOTA.indexOf(status) === -1) throw new Error('Situação inválida.');
  pag = pag || {};
  var prazo = pag.prazo === '' || pag.prazo === null || pag.prazo === undefined ? '' : parseInt(pag.prazo, 10);
  if (prazo !== '' && (!isFinite(prazo) || prazo < 0 || prazo > 720)) throw new Error('Prazo inválido (0 a 720 dias).');
  var dataProg = pag.dataProgramada ? lerDataIso_(pag.dataProgramada) : null;
  if (pag.dataProgramada && !dataProg) throw new Error('Data programada inválida.');
  var situacao = tituloLimpo_(pag.pagamento);
  if (situacao && SITUACAO_PAGAMENTO.indexOf(situacao) === -1) throw new Error('Situação do pagamento inválida.');
  var pagoEm = situacao === 'PAGO' ? (lerDataIso_(pag.pagoEm) || lerDataIso_(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'))) : '';
  obs = limitar_(obs, 500);
  // recusa volta para quem lançou corrigir: o motivo é obrigatório (é o que a pessoa vai ver)
  if (status === 'RECUSADA' && obs.replace(/\s/g, '').length < 5) throw new Error('Escreva o motivo da recusa: é ele que vai para quem lançou corrigir.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = abaNotas_(), v = aba.getDataRange().getValues();
    var i = linhaDaNota_(v, id);
    if (i < 0) throw new Error('Nota não encontrada. Clique em Atualizar.');
    if (!podeConferirNota_(s, v[i])) throw new Error('Seu acesso não permite conferir notas.');
    if (prazo !== '' && !dataProg) {
      var base = v[i][N.DATA] instanceof Date ? v[i][N.DATA] : new Date();
      dataProg = new Date(base.getFullYear(), base.getMonth(), base.getDate() + prazo, 12, 0, 0);
    }
    var agora = new Date();
    var antes = tituloLimpo_(v[i][N.STATUS]) || 'PENDENTE';
    aba.getRange(i + 1, N.STATUS + 1, 1, 3).setValues([[status, textoSeguro_(obs), agora]]);
    aba.getRange(i + 1, N.PRAZO + 1, 1, 6).setValues([[prazo, dataProg || '', situacao === 'A PAGAR' ? 'A PAGAR' : situacao, pagoEm || '', s.usuario, agora]]);
    if (status === 'RECUSADA' && (antes !== 'RECUSADA' || obs !== (v[i][N.OBS] || '').toString()))
      registrarHistorico_(aba, i, v[i][N.HIST], 'Recusada por ' + s.usuario + ': ' + obs);
    else if (status === 'CONFERIDA' && antes !== 'CONFERIDA' && (v[i][N.HIST] || '').toString().trim())
      registrarHistorico_(aba, i, v[i][N.HIST], 'Conferida por ' + s.usuario);
    return { sucesso: true };
  } finally {
    lock.releaseLock();
  }
}

// Foto/arquivo do comprovante, entregue só para quem pode ver a nota (o arquivo no Drive continua privado)
// ordem = qual foto (0 = a 1ª); os produtos e o texto lido vêm junto só com a 1ª
function verComprovante(token, id, ordem) {
  var s = sessaoDoToken_(token);
  var v = abaNotas_().getDataRange().getValues();
  var i = linhaDaNota_(v, id);
  if (i < 0 || !podeVerNota_(s, v[i])) throw new Error('Nota não encontrada.');
  var ids = idsArquivos_(v[i][N.ARQ]);
  if (!ids.length) throw new Error('Esta nota não tem comprovante.');
  ordem = Math.max(0, Math.min(ids.length - 1, parseInt(ordem, 10) || 0));
  var arq = DriveApp.getFileById(ids[ordem]);
  var blob = arq.getBlob();
  if (ordem > 0) return { mime: blob.getContentType(), nome: arq.getName(), base64: Utilities.base64Encode(blob.getBytes()), ordem: ordem, total: ids.length };
  return { mime: blob.getContentType(), nome: arq.getName(), base64: Utilities.base64Encode(blob.getBytes()), ordem: 0, total: ids.length, itens: itensDaNota_(id),
    // texto lido do comprovante: só para quem confere (ADM / contábil)
    textoLido: podeConferirNota_(s, v[i]) ? (v[i][N.TEXTO] || '').toString() : '' };
}

// =====================================================================
// LEITURA AUTOMÁTICA DO COMPROVANTE — GRATUITA, PELO GOOGLE (OCR do Google Drive)
// 1) A pessoa anexa a foto → o navegador chama lerComprovante → o Drive tira o texto da imagem (OCR)
//    e o portal procura nesse texto o total, a data, o lugar, os produtos e sugere a categoria.
// 2) O resultado fica guardado no servidor por 1 hora com um número (leituraId), amarrado à pessoa.
// 3) Ao enviar a nota, o servidor pega os produtos por esse número e grava na aba ITENS NOTAS,
//    além do total lido e se confere com o valor informado.
// Sem custo: usa o serviço avançado "Drive API" (já ligado no appsscript.json). O arquivo de texto
// temporário criado pelo Drive é apagado logo depois da leitura.
// É uma leitura de texto, não uma IA: em foto torta, amassada ou nota à mão pode não achar tudo.
// =====================================================================
function iaLigada_(param) { return (param || lerParametros_()).IA_LIGADA; }

// O serviço avançado do Drive está disponível neste projeto?
function servicoOcrOk_() { return typeof Drive !== 'undefined' && !!Drive.Files; }

// Palavras que indicam cada tipo de despesa. A 1ª coluna é um pedaço do NOME da categoria
// (vale para "Limpeza e higiene", "LIMPEZA", "Material de limpeza"...). Só sugere categorias que existem na lista.
var PALAVRAS_CATEGORIA = [
  ['LIMPEZA', ['DETERG', 'DESINF', 'SABAO', 'SABONETE', 'AGUA SANIT', 'ALVEJ', 'AMACIANTE', 'ESPONJA', 'VASSOURA', 'RODO', 'PANO DE CHAO',
    'PANO MULTIUSO', 'LIMPA', 'MULTIUSO', 'PAPEL HIG', 'SACO LIXO', 'SACO P/ LIXO', 'SACO DE LIXO', 'ALCOOL 70', 'ALCOOL GEL', 'LUVA',
    'HIGIEN', 'PAPEL TOALHA', 'CLORO', 'CERA', 'LUSTRA', 'INSETICIDA']],
  ['HIGIENE', ['SABONETE', 'PAPEL HIG', 'CREME DENT', 'ESCOVA DENT', 'DESODOR', 'ABSORV', 'ALCOOL GEL']],
  ['ALIMENT', ['NECTAR', 'SALG', 'PASTEL', 'PEITO', 'COXA', 'ASA ', 'FILE ', 'FILEZINHO', 'IQF', 'FRIOS', 'LINGUICA', 'LANCHE', 'REFRIG', 'COCA', 'GUARANA', 'PAO ', 'PAES', 'LEITE', 'CAFE', 'ACUCAR', 'BISCOITO', 'BOLACHA', 'MARMITA', 'MARMITEX',
    'REFEICAO', 'RESTAURANTE', 'PADARIA', 'SALGADO', 'AGUA MIN', 'SUCO', 'PIZZA', 'CHOCOLATE', 'ARROZ', 'FEIJAO', 'CARNE', 'FRANGO',
    'LANCHONETE', 'BOLO', 'QUEIJO', 'PRESUNTO', 'MARGARINA', 'MANTEIGA', 'IOGURTE', 'FRUTA', 'SANDUICHE', 'SELF SERVICE', 'ALMOCO',
    'PIMENTAO', 'CEBOLA', 'TOMATE', 'BATATA', 'ALHO ', 'CENOURA', 'ALFACE', 'LEGUME', 'VERDURA', 'HORTI', 'BANANA', 'LTE ', 'LING ', 'BISC ',
    'ALIMENTOS', 'LACTEA', 'LATICINIO', 'LEITE PO', 'BEB LACT', 'CONSUMO HUMANO', 'ALIMENTACAO HUMANA']],
  ['COMBUST', ['GASOLINA', 'ETANOL', 'DIESEL', 'COMBUST', 'POSTO ', 'AUTO POSTO', 'GNV', 'ARLA']],
  ['TRANSPORT', ['GASOLINA', 'ETANOL', 'DIESEL', 'ESTACIONAMENTO', 'PEDAGIO', 'UBER', 'TAXI', 'PASSAGEM', 'ONIBUS', 'FRETE', 'MOTOBOY']],
  ['ESCRIT', ['PAPEL A4', 'SULFITE', 'CANETA', 'LAPIS', 'GRAMPEADOR', 'GRAMPO', 'CLIPS', 'TONER', 'CARTUCHO', 'IMPRESS', 'CADERNO',
    'ENVELOPE', 'FITA ADES', 'DUREX', 'COLA ', 'ETIQUETA', 'BOBINA TERM', 'PAPELARIA', 'MARCA TEXTO', 'CORRETIVO', 'PASTA ']],
  ['EMBALAG', ['SACOLA', 'EMBALAG', 'BANDEJA', 'FILME PVC', 'PLASTICO FILME', 'ISOPOR', 'SACO PLAST', 'CAIXA PAPELAO', 'BOBINA PLAST', 'POTE ']],
  ['MANUTEN', ['LAMPADA', 'PARAFUSO', 'TINTA', 'CIMENTO', 'TOMADA', 'DISJUNTOR', 'FIO ', 'CABO ', 'CANO ', 'TORNEIRA', 'CADEADO', 'CHAVEIRO',
    'CONSERTO', 'REPARO', 'FECHADURA', 'SILICONE', 'MASSA ', 'FERRAGEM', 'MAT CONSTR', 'MATERIAL DE CONSTRU', 'ELETRIC', 'HIDRAUL',
    'PREGO', 'BROCA', 'REATOR', 'INTERRUPTOR', 'VEDA', 'ABRACADEIRA', 'MANUTENCAO']],
  ['SERVI', ['SERVICO', 'MAO DE OBRA', 'FRETE', 'INSTALACAO', 'HONORARIO', 'ASSINATURA', 'MENSALIDADE', 'CHAVEIRO',
    'TELEFON', 'TELECOM', 'INTERNET', 'ENERGIA', 'CEMIG', 'COPASA', 'SABESP', 'SANEAMENTO', 'CLARO', 'VIVO', ' TIM ', ' OI ',
    'NET ', 'ALUGUEL', 'CONDOMINIO', 'SEGURO', 'CONTABIL', 'ADVOCACIA', 'DEDETIZ', 'VIGILANCIA', 'SEGURANCA', 'SOFTWARE', 'SISTEMA']],
  ['EQUIP', ['VENTILADOR', 'BALANCA', 'EXTENSAO', 'FACA', 'TESOURA', 'UTENSIL', 'CAIXA TERMICA', 'CARRINHO', 'ESCADA', 'FURADEIRA',
    'FERRAMENTA', 'PANELA', 'GARRAFA TERM', 'ESTILETE']],
  ['UTENS', ['FACA', 'TESOURA', 'PANELA', 'COPO', 'PRATO', 'TALHER', 'GARRAFA TERM', 'ESTILETE', 'UTENSIL']]
];

// Grupos para o resumo "O que é" (ex.: "Lanches, bebidas e padaria"): o 1º grupo que casar com o produto vence
var GRUPOS_PRODUTO = [
  ['equipamento de cozinha', ['PANELA', 'FRIGIDEIRA', 'CHALEIRA', 'LIQUIDIFIC', 'BATEDEIRA', 'MICRO-ONDAS', 'MICRO ONDAS', 'MICROONDAS', 'AIRFRYER', 'AIR FRYER', 'FOGAO',
    'FORNO', 'SANDUICHEIRA', 'CAFETEIRA', 'GELADEIRA', 'FREEZER', 'FRITADEIRA', 'CHAPA ', 'ESPREMEDOR', 'PROCESSADOR', 'MIXER']],
  ['utensílios', ['FACA', 'TESOURA', 'COPO ', 'COPOS', 'PRATO', 'TALHER', 'GARFO', 'COLHER', 'CONCHA', 'ESCUMADEIRA', 'TABUA', 'GARRAFA TERM', 'POTE ',
    'JARRA', 'BACIA', 'BALDE', 'ESTILETE', 'ABRIDOR', 'PEGADOR', 'UTENSIL', 'XICARA', 'CANECA', 'ASSADEIRA', 'FORMA ']],
  ['material de limpeza', ['DETERG', 'DESINF', 'SABAO', 'AGUA SANIT', 'ALVEJ', 'AMACIANTE', 'ESPONJA', 'VASSOURA', 'RODO', 'PANO ', 'LIMPA', 'MULTIUSO',
    'SACO LIXO', 'SACO P/ LIXO', 'SACO DE LIXO', 'CLORO', 'CERA', 'LUSTRA', 'INSETICIDA', 'LUVA', 'ALCOOL']],
  ['higiene', ['SABONETE', 'PAPEL HIG', 'PAPEL TOALHA', 'CREME DENT', 'ESCOVA DENT', 'DESODOR', 'ABSORV', 'SHAMPOO', 'FRALDA', 'GUARDANAPO']],
  ['material de escritório', ['PAPEL A4', 'SULFITE', 'CANETA', 'LAPIS', 'GRAMPEADOR', 'GRAMPO', 'CLIPS', 'TONER', 'CARTUCHO', 'CADERNO', 'ENVELOPE',
    'FITA ADES', 'DUREX', 'COLA ', 'ETIQUETA', 'BOBINA', 'MARCA TEXTO', 'CORRETIVO', 'PASTA ', 'PILHA']],
  ['embalagens', ['SACOLA', 'EMBALAG', 'BANDEJA', 'FILME PVC', 'PLASTICO FILME', 'ISOPOR', 'SACO PLAST', 'CAIXA PAPELAO', 'MARMITEX', 'DESCARTAV']],
  ['manutenção', ['LAMPADA', 'PARAFUSO', 'TINTA', 'CIMENTO', 'TOMADA', 'DISJUNTOR', 'FIO ', 'CABO ', 'CANO ', 'TORNEIRA', 'CADEADO', 'FECHADURA',
    'SILICONE', 'PREGO', 'BROCA', 'REATOR', 'INTERRUPTOR', 'VEDA', 'ABRACADEIRA', 'EXTENSAO', 'FERRAMENTA']],
  ['combustível', ['GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'ARLA']],
  ['bebidas', ['NECTAR', 'SUCO', 'REFRIG', 'COCA', 'GUARANA', 'AGUA MIN', 'AGUA C/', 'AGUA S/', 'AGUA COM', 'AGUA SEM', 'CHA ', 'ACHOCOLAT',
    'ISOTON', 'ENERGET', 'CERVEJA', 'LEITE', 'LTE ', 'IOGURTE', 'BEBIDA']],
  ['café', ['CAFE', 'ACUCAR', 'ADOCANTE', 'FILTRO PAPEL']],
  // carnes antes dos lanches ("COXINHA ASA IQF" é asa de frango, não salgado)
  ['carnes', ['PEITO', ' ASA ', 'MEIO DA ASA', 'COXA ', 'SOBRECOXA', 'FILE ', 'FILEZINHO', ' IQF', 'FRANGO INT', 'FRANGO CONG', 'CARNE BOV',
    'CARNE MOIDA', 'CARNE SUINA', 'BOVIN', 'SUIN', 'PERNIL', 'ALCATRA', 'PICANHA', 'COSTELA', 'PATINHO', 'ACEM', 'LINGUICA', 'LING ', 'TOSCANA']],
  ['lanches', ['SALG', 'PASTEL', 'COXINHA', 'ESFIRRA', 'EMPADA', 'KIBE', 'QUIBE', 'ENROLADO', 'PAO DE QUEIJO', 'SANDUICHE', 'LANCHE', 'MISTO',
    'HAMBURG', 'PIZZA', 'TORTA', 'PD MUCARELA', 'PAO DE BATATA', 'CROISSANT', 'SALGADO', 'PATE']],
  ['hortifrúti', ['PIMENTAO', 'CEBOLA', 'TOMATE', 'BATATA', 'ALHO ', 'CENOURA', 'ALFACE', 'LEGUME', 'VERDURA', 'HORTI', 'BANANA', 'MACA ', 'LIMAO',
    'MAMAO', 'ABOBORA', 'CHUCHU', 'COUVE', 'REPOLHO', 'MANDIOCA', 'BETERRABA', 'PEPINO', 'ABACAXI', 'MELANCIA', 'UVA ', 'FRUTA']],
  ['padaria', ['PAO ', 'PAES', 'BOLO', 'BISCOITO', 'BISC ', 'BOLACHA', 'ROSCA', 'BROA', 'TORRADA', 'SONHO', 'DOCE']],
  ['frios', ['PRES ', 'PRESUNTO', 'MUCARELA', 'MUSSARELA', 'QUEIJO', 'MORTADELA', 'SALAME', 'PEITO PERU', 'APRESUNTADO']],
  ['refeição', ['MARMITA', 'REFEICAO', 'ALMOCO', 'JANTAR', 'PRATO FEITO', 'SELF SERVICE', 'BUFFET', 'KG REFEICAO']],
  ['mercearia', ['ARROZ', 'FEIJAO', 'OLEO', 'SAL ', 'MACARRAO', 'FARINHA', 'MARGARINA', 'MANTEIGA', 'MOLHO', 'TEMPERO', 'CHOCOLATE', 'BALA', 'CARNE',
    'FRANGO', 'LINGUICA', 'OVO', 'FRUTA', 'BANANA', 'TOMATE', 'BATATA', 'CEBOLA', 'ALFACE']]
];
// "Lanches, bebidas e padaria": até 3 grupos, do que custou mais para o que custou menos
function resumoProdutos_(itens) {
  if (!itens || !itens.length) return '';
  var valor = {}, ordem = [];
  itens.forEach(function (it) {
    var d = ' ' + tituloLimpo_(it.descricao || '') + ' ', g = 'outros itens';
    for (var k = 0; k < GRUPOS_PRODUTO.length && g === 'outros itens'; k++) {
      for (var w = 0; w < GRUPOS_PRODUTO[k][1].length; w++) {
        if (d.indexOf(GRUPOS_PRODUTO[k][1][w]) !== -1) { g = GRUPOS_PRODUTO[k][0]; break; }
      }
    }
    if (!(g in valor)) { valor[g] = 0; ordem.push(g); }
    valor[g] += (it.valorTotal || 0) + 0.001;
  });
  var grupos = ordem.sort(function (a, b) { return (a === 'outros itens') - (b === 'outros itens') || valor[b] - valor[a]; });
  if (grupos.length > 3) grupos = grupos.slice(0, 3).concat(['outros']);
  var txt = grupos.length === 1 ? grupos[0] : grupos.slice(0, -1).join(', ') + ' e ' + grupos[grupos.length - 1];
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}
// CNPJ com os 2 dígitos verificadores certos (para não pegar nº de protocolo/chave por engano)
function cnpjValido_(dig) {
  if (!/^\d{14}$/.test(dig) || /^(\d)\1+$/.test(dig)) return false;
  var calc = function (n) {
    var pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], s = 0;
    for (var i = 0; i < n; i++) s += Number(dig[i]) * pesos[i];
    var r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(dig[12]) && calc(13) === Number(dig[13]);
}
function formatarCnpj_(dig) { return dig.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'); }

// Linhas que nunca são produto
var NAO_E_ITEM = /\b(SUB\s*-?\s*TOTAL|TOTAL|DESCONTO|DESC\.|ACRESC|TROCO|DINHEIRO|CARTAO|CREDITO|DEBITO|PIX|VALOR PAGO|VALOR A PAGAR|FORMA DE PAG|TRIBUTOS?|IMPOSTOS?|LEI\s*12|CNPJ|CPF|IE\b|INSC|CEP\b|FONE|TEL\b|CUPOM|EXTRATO|SAT\b|NFC|DANFE|CHAVE|PROTOCOLO|CONSUMIDOR|QTD\.? TOTAL|ITENS|OPERADOR|CAIXA\s*:|PDV|SERIE|EMISSAO)\b/i;

// =====================================================================
// PARÂMETROS — aba PARAMETROS (PARÂMETRO · VALOR SIM/NÃO · DESCRIÇÃO), criada sozinha com os padrões
// =====================================================================
function lerParametros_() {
  var p = planilhaNotas_(), aba = p.getSheetByName(ABA_PARAMETROS);
  if (!aba) {
    aba = p.insertSheet(ABA_PARAMETROS);
    aba.getRange(1, 1, 1, 3).setValues([['PARÂMETRO', 'VALOR', 'DESCRIÇÃO']]).setFontWeight('bold')
      .setBackground('#0B2545').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
  }
  var v = aba.getDataRange().getValues(), achados = {};
  for (var i = 1; i < v.length; i++) if (v[i][0]) achados[tituloLimpo_(v[i][0])] = tituloLimpo_(v[i][1]) === 'SIM';
  // parâmetro novo (de uma versão nova do portal) entra sozinho com o valor padrão
  var faltam = PARAMETROS_PADRAO.filter(function (pp) { return !(pp[0] in achados); });
  if (faltam.length) aba.getRange(aba.getLastRow() + 1, 1, faltam.length, 3).setValues(faltam);
  var r = {};
  PARAMETROS_PADRAO.forEach(function (pp) { r[pp[0]] = pp[0] in achados ? achados[pp[0]] : pp[1] === 'SIM'; });
  return r;
}

function getParametros(token) {
  var s = sessaoDoToken_(token);
  if (!s.adm) throw new Error('Só o administrador vê os parâmetros.');
  var p = lerParametros_();
  return {
    lista: PARAMETROS_PADRAO.map(function (pp) { return { chave: pp[0], valor: p[pp[0]], descricao: pp[2] }; }),
    chaveIa: servicoOcrOk_()
  };
}

function salvarParametros(token, valores) {
  var s = sessaoDoToken_(token);
  if (!s.adm) throw new Error('Só o administrador altera os parâmetros.');
  lerParametros_(); // garante a aba e todas as linhas
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = planilhaNotas_().getSheetByName(ABA_PARAMETROS);
    var v = aba.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var k = tituloLimpo_(v[i][0]);
      if (valores && Object.prototype.hasOwnProperty.call(valores, k)) aba.getRange(i + 1, 2).setValue(valores[k] ? 'SIM' : 'NÃO');
    }
  } finally {
    lock.releaseLock();
  }
  return { sucesso: true };
}

// Chamada pelo navegador logo depois de anexar a foto. arquivo = { mime, base64 }
function lerComprovante(token, arquivo, anteriores) {
  var s = sessaoDoToken_(token);
  if (!s.lanca) throw new Error('Seu acesso não permite lançar notas.');
  if (!iaLigada_()) throw new Error('A leitura automática não está ligada neste portal.');
  var memoria = CacheService.getScriptCache(), quem = normalizarUsuario(s.usuario);
  // VÁRIAS FOTOS: cada foto é lida uma vez só (o texto fica guardado 1 h com um número, textoId);
  // "anteriores" = números das fotos já lidas desta mesma nota. A interpretação usa o texto de todas juntas.
  // arquivo vazio = só refazer a interpretação (ex.: a pessoa tirou uma das fotos).
  var textos = [];
  (anteriores || []).slice(0, MAX_FOTOS).forEach(function (tid) {
    try { var o = JSON.parse(memoria.get('ocrtxt|' + tid) || 'null'); if (o && o.u === quem) textos.push(o.t); } catch (e) {}
  });
  var textoId = '';
  if (arquivo && arquivo.base64) {
    // no máximo 60 leituras por hora por pessoa (protege a cota diária do Google)
    var kLim = 'ialim|' + quem;
    var usadas = Number(memoria.get(kLim) || 0);
    if (usadas >= 60) throw new Error('Limite de leituras por hora atingido. Preencha os dados à mão.');
    memoria.put(kLim, String(usadas + 1), 3600);
    var mime = (arquivo.mime || '').toString().toLowerCase();
    if (!TIPOS_ARQUIVO[mime]) throw new Error('Envie uma foto (JPG, PNG) ou um PDF.');
    var b64 = (arquivo.base64 || '').toString().replace(/^data:[^,]*,/, '').replace(/\s/g, '');
    if (!b64) throw new Error('O arquivo chegou vazio.');
    if (b64.length * 0.75 > TAMANHO_MAX_BYTES) throw new Error('Arquivo muito grande para a leitura (máx. 10 MB).');
    var novoTexto = textoDaImagem_(mime, b64);
    textoId = Utilities.getUuid();
    try { memoria.put('ocrtxt|' + textoId, JSON.stringify({ u: quem, t: novoTexto.substring(0, 20000) }), 3600); } catch (e) { textoId = ''; }
    textos.push(novoTexto);
  }
  if (!textos.length) throw new Error('Anexe a foto de novo para ler.');

  var categorias = lerCategorias_();
  var textoLido = textos.join('\n');
  var r = interpretarTextoNota_(textoLido, categorias, new Date());
  var categoria = categorias.indexOf(r.categoria) !== -1 ? r.categoria : '';
  var itens = (r.itens || []).slice(0, 300).map(function (it) {
    return {
      descricao: limitar_(it.descricao, 200), quantidade: numeroOuZero_(it.quantidade), unidade: limitar_(it.unidade, 10),
      valorUnitario: numeroOuZero_(it.valorUnitario), valorTotal: numeroOuZero_(it.valorTotal)
    };
  }).filter(function (it) { return it.descricao; });
  var leitura = {
    legivel: !!r.legivel, tipo: limitar_(r.tipo, 30), estabelecimento: limitar_(r.estabelecimento, 120),
    data: /^\d{4}-\d{2}-\d{2}$/.test(r.data || '') ? r.data : '', total: numeroOuZero_(r.total),
    itens: itens, observacao: limitar_(r.observacao, 300),
    categoria: categoria, motivoCategoria: categoria ? limitar_(r.motivoCategoria, 200) : '',
    forma: FORMAS_PAGAMENTO.indexOf(r.forma) !== -1 ? r.forma : '', totalIncerto: !!r.totalIncerto,
    // dados para controle
    cnpj: limitar_(r.cnpj, 20), numero: limitar_(r.numero, 30), chave: limitar_(r.chave, 60), linhaDigitavel: limitar_(r.linhaDigitavel, 60),
    vencimento: /^\d{4}-\d{2}-\d{2}$/.test(r.vencimento || '') ? r.vencimento : '', desconto: numeroOuZero_(r.desconto),
    banco: limitar_(r.banco, 60), resumo: limitar_(r.resumo || resumoProdutos_(itens), 200),
    cnpjsDoc: (r.cnpjsDoc || []).slice(0, 6).map(function (c) { return limitar_(c, 20); })
  };
  leitura.somaItens = Math.round(itens.reduce(function (t, it) { return t + it.valorTotal; }, 0) * 100) / 100;

  var leituraId = Utilities.getUuid();
  try {
    memoria.put('ialeit|' + leituraId, JSON.stringify({ u: normalizarUsuario(s.usuario), l: leitura, t: (textoLido || '').substring(0, 6000) }), 3600);
  } catch (e) {
    leituraId = ''; // grande demais para guardar: a tela ainda mostra a leitura, mas os produtos não são gravados
  }
  leitura.leituraId = leituraId;
  leitura.textoId = textoId; // número do texto desta foto, para a próxima foto da mesma nota
  leitura.fotosLidas = textos.length;
  // só o ADM vê o texto bruto que o Google leu (para ajustar a leitura de cupons que não deram certo)
  if (s.adm || s.confere) leitura.textoLido = (textoLido || '').substring(0, 6000);
  return leitura;
}

// =====================================================================
// QR CODE DA NFC-e → NOTA OFICIAL NA SEFAZ (gratuito, sem IA)
// O navegador acha o QR na foto e manda só o endereço; aqui o portal abre a página pública da SEFAZ e lê
// emitente, CNPJ, produtos, total, pagamento e data. Se a SEFAZ pedir captcha ou estiver fora, dá erro
// e a tela fica com a leitura da foto (que roda ao mesmo tempo).
// =====================================================================
function consultarNfce(token, url) {
  var s = sessaoDoToken_(token);
  if (!s.lanca) throw new Error('Seu acesso não permite lançar notas.');
  url = (url || '').toString().trim();
  // só páginas públicas das Secretarias da Fazenda (.gov.br), com o parâmetro da nota
  var m = /^https?:\/\/([^\/\s?#]+)(\/[^\s]*)?$/i.exec(url);
  if (!m || !/\.gov\.br$/i.test(m[1]) || !/[?&](p|chNFe)=/i.test(url) || url.length > 800) throw new Error('QR code não é de NFC-e.');
  var dig = (/[?&](?:p|chNFe)=([0-9]{44})/i.exec(url) || [])[1] || '';
  var memoria = CacheService.getScriptCache();
  var chaveCache = 'sefaz|' + (dig || Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url)));
  var r = null, html = '';
  var guardado = memoria.get(chaveCache);
  if (guardado) { try { r = JSON.parse(guardado); } catch (e) { r = null; } }
  if (!r) {
    var resp = UrlFetchApp.fetch(url.replace(/^http:/i, 'https:'), { muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (portal de notas)' } });
    if (resp.getResponseCode() !== 200) throw new Error('A SEFAZ não respondeu agora.');
    html = resp.getContentText('UTF-8');
    if (/iso-8859-1|windows-1252/i.test((resp.getHeaders()['Content-Type'] || '') + html.substring(0, 600))) html = resp.getContentText('ISO-8859-1');
    r = interpretarHtmlNfce_(html, lerCategorias_(), dig);
    if (!r.itens.length || !(r.total > 0)) throw new Error(/captcha/i.test(html) ? 'A SEFAZ pediu verificação (captcha).' : 'Não achei os dados da nota na página da SEFAZ.');
    try { memoria.put(chaveCache, JSON.stringify(r), 21600); } catch (e) {}
  }
  var leitura = {
    legivel: true, fonte: 'SEFAZ', tipo: 'cupom fiscal', estabelecimento: limitar_(r.estabelecimento, 120), data: r.data || '', total: numeroOuZero_(r.total),
    itens: r.itens.slice(0, 300), observacao: '', categoria: r.categoria || '', motivoCategoria: r.motivoCategoria || '',
    forma: FORMAS_PAGAMENTO.indexOf(r.forma) !== -1 ? r.forma : '', totalIncerto: false,
    cnpj: limitar_(r.cnpj, 20), numero: limitar_(r.numero, 30), chave: limitar_(r.chave, 60), linhaDigitavel: '', vencimento: '',
    desconto: numeroOuZero_(r.desconto), banco: '', resumo: limitar_(r.resumo, 200)
  };
  leitura.somaItens = Math.round(leitura.itens.reduce(function (t, it) { return t + it.valorTotal; }, 0) * 100) / 100;
  var texto = 'DADOS OFICIAIS DA SEFAZ (QR code da NFC-e)\n' + url + '\n' + leitura.estabelecimento + ' · CNPJ ' + leitura.cnpj + '\n' +
    leitura.itens.map(function (it) { return it.descricao + ' · ' + it.quantidade + ' ' + it.unidade + ' × ' + it.valorUnitario + ' = ' + it.valorTotal; }).join('\n') +
    '\nTOTAL ' + leitura.total + (r.formaTexto ? '\nPAGAMENTO ' + r.formaTexto : '');
  var leituraId = Utilities.getUuid();
  try {
    memoria.put('ialeit|' + leituraId, JSON.stringify({ u: normalizarUsuario(s.usuario), l: leitura, t: texto.substring(0, 6000) }), 3600);
  } catch (e) { leituraId = ''; }
  leitura.leituraId = leituraId;
  if (s.adm || s.confere) leitura.textoLido = texto.substring(0, 6000);
  return leitura;
}

// Lê a página pública da NFC-e (função "pura": dá para testar com HTML de exemplo).
// Aceita o leiaute nacional (spans txtTit / Rqtd / RUN / RvlUnit / valor) e o de MG (tabela com "Qtde total de ítens" e "Valor total R$").
function interpretarHtmlNfce_(html, categorias, chave) {
  var dec = function (t) {
    return (t || '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, function (x, n) { return String.fromCharCode(+n); })
      .replace(/&([aeiouc])(acute|grave|circ|tilde|cedil);/gi, function (x, l, a) { return ({ acute: { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }, grave: { a: 'à' }, circ: { a: 'â', e: 'ê', o: 'ô' }, tilde: { a: 'ã', o: 'õ' }, cedil: { c: 'ç' } }[a.toLowerCase()] || {})[l.toLowerCase()] || l; });
  };
  var corpo = (html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ').replace(/\s+/g, ' ');
  // cada linha de tabela vira uma linha de texto; células separadas por " | "
  // (dentro de uma linha de tabela, <br> e <div> não quebram a linha: o produto inteiro fica junto)
  corpo = corpo.replace(/<tr[\s\S]*?<\/tr>/gi, function (tr) { return tr.replace(/<br\s*\/?>|<\/div>|<\/p>/gi, ' | '); });
  var texto = dec(corpo.replace(/<\/(tr|div|p|h\d|li|table|tbody)>|<br\s*\/?>/gi, '\n').replace(/<\/(td|th|span|strong|b|label|h7)>/gi, ' | ').replace(/<[^>]+>/g, ' '));
  var linhas = texto.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').replace(/(\s*\|\s*)+/g, ' | ').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim(); }).filter(String);
  var num = function (t) {
    t = (t || '').toString().replace(/R\$|\s/g, '');
    if (t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.');
    var n = Number(t); return isFinite(n) ? n : 0;
  };
  var r = { estabelecimento: '', cnpj: '', data: '', total: 0, desconto: 0, forma: '', formaTexto: '', numero: '', chave: '', itens: [], categoria: '', motivoCategoria: '', resumo: '' };

  // ---- produtos
  for (var i = 0; i < linhas.length; i++) {
    var l = linhas[i];
    var mq = /Qtde\.?(?:\s*total\s*de\s*[íi]tens)?\s*:?\s*\|?\s*([\d.,]+)/i.exec(l);
    var mt = /(?:Vl\.?\s*Total|Valor\s*total\s*R\$)\s*:?\s*\|?\s*(?:R\$)?\s*([\d.]*\d,\d{2}|\d+\.\d{2})/i.exec(l) || /\|\s*([\d.]*\d,\d{2})\s*$/.exec(l);
    if (!mq || !mt) continue;
    var desc = l.split(/\(\s*C[óo]digo|\|\s*Qtde|Qtde/i)[0].replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
    if (!desc && i > 0) desc = linhas[i - 1].split(/\(\s*C[óo]digo/i)[0].replace(/\|/g, ' ').trim();
    if (!desc || /^(valor|qtd|forma|total)/i.test(desc)) continue;
    var qtd = num(mq[1].replace(/\.(\d{3,4})$/, ',$1'));
    var un = (/\bUN\s*:\s*\|?\s*([A-Za-z]{1,6})/i.exec(l) || [])[1] || '';
    var vu = /Vl\.?\s*Unit\.?\s*:?\s*\|?\s*(?:R\$)?\s*([\d.,]+)/i.exec(l);
    var tot = num(mt[1]);
    r.itens.push({ descricao: desc.substring(0, 200), quantidade: Math.round(qtd * 1000) / 1000, unidade: un.toUpperCase(),
      valorUnitario: vu ? num(vu[1]) : (qtd ? Math.round(tot / qtd * 100) / 100 : tot), valorTotal: Math.round(tot * 100) / 100 });
  }

  // ---- cabeçalho: emitente e CNPJ (o 1º CNPJ da página; o do consumidor vem mascarado ou depois)
  for (var c = 0; c < linhas.length && !r.cnpj; c++) {
    var mc = /CNPJ\s*:?\s*\|?\s*(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})/i.exec(linhas[c]);
    if (!mc) continue;
    var dg = mc[1].replace(/\D/g, '');
    r.cnpj = formatarCnpj_(dg);
    var antes = linhas[c].split(/CNPJ/i)[0].replace(/\|/g, ' ').trim();
    if (!/[A-Za-z]{3,}/.test(antes) || /consulta|nota fiscal|nfc-?e|secretaria/i.test(antes)) {
      for (var a = c - 1; a >= Math.max(0, c - 3); a--) {
        var cand = linhas[a].replace(/\|/g, ' ').trim();
        if (/[A-Za-z]{3,}/.test(cand) && !/consulta|nota fiscal|nfc-?e|secretaria|documento auxiliar|vers[aã]o|visualiza/i.test(cand)) { antes = cand; break; }
      }
    }
    if (/[A-Za-z]{3,}/.test(antes)) r.estabelecimento = antes.replace(/[,\s\-–|]+$/, '');
  }
  if (!r.cnpj && chave && cnpjValido_(chave.substring(6, 20))) r.cnpj = formatarCnpj_(chave.substring(6, 20));

  // ---- total, desconto, pagamento, data, número
  var tudo = linhas.join('\n');
  var mTot = /Valor\s*a\s*pagar\s*R?\$?\s*:?\s*\|?\s*(?:R\$)?\s*([\d.]*\d,\d{2})/i.exec(tudo);
  r.total = mTot ? num(mTot[1]) : Math.round(r.itens.reduce(function (t, it) { return t + it.valorTotal; }, 0) * 100) / 100;
  var mDesc = /Descontos?\s*R?\$?\s*:?\s*\|?\s*(?:R\$)?\s*([\d.]*\d,\d{2})/i.exec(tudo);
  if (mDesc) r.desconto = num(mDesc[1]);
  var iPag = tudo.search(/Forma\s*(de\s*)?pagamento/i);
  if (iPag !== -1) {
    var bloco = tudo.substring(iPag, iPag + 400);
    var formas = [[/\bPix\b/i, 'Pix'], [/D[ée]bito/i, 'Cartão de débito'], [/Cr[ée]dito/i, 'Cartão de crédito'], [/Dinheiro/i, 'Dinheiro (caixinha)'],
      [/Boleto/i, 'Boleto'], [/Conv[êe]nio|Cr[ée]dito\s*Loja|Vale/i, 'Convênio']];
    for (var f = 0; f < formas.length && !r.forma; f++) if (formas[f][0].test(bloco)) r.forma = formas[f][1];
    r.formaTexto = bloco.split('\n').slice(1, 3).join(' ').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 80);
  }
  var mData = /Emiss[ãa]o\s*:?\s*\|?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(tudo) || /(\d{2})\/(\d{2})\/(\d{4})\s+\d{2}:\d{2}/.exec(tudo);
  if (mData) r.data = mData[3] + '-' + mData[2] + '-' + mData[1];
  var mNum = /N[úu]mero\s*:?\s*\|?\s*(\d{1,9})\b/i.exec(tudo);
  if (chave && chave.length === 44) {
    r.chave = chave.replace(/(\d{4})(?=\d)/g, '$1 ');
    r.numero = String(Number(chave.substring(25, 34)) || '');
  }
  if (!r.numero && mNum) r.numero = String(Number(mNum[1]));

  var sug = categoriaSugerida_(r.itens, r.estabelecimento, tituloLimpo_(tudo), 'cupom fiscal', categorias);
  r.categoria = (categorias || []).indexOf(sug.categoria) !== -1 ? sug.categoria : '';
  r.motivoCategoria = r.categoria ? sug.motivo : '';
  r.resumo = resumoProdutos_(r.itens);
  return r;
}

function pegarLeitura_(leituraId, usuario) {
  try {
    var s = CacheService.getScriptCache().get('ialeit|' + leituraId);
    if (!s) return null;
    var o = JSON.parse(s);
    if (o.u !== normalizarUsuario(usuario)) return null;
    o.l.texto = o.t || ''; // texto lido, para guardar junto com a nota
    return o.l;
  } catch (e) { return null; }
}

function conferenciaIa_(leitura, valor) {
  if (!leitura || !(leitura.total > 0)) return { total: '', confere: '' };
  return { total: leitura.total, confere: Math.abs(leitura.total - valor) <= TOLERANCIA_VALOR ? 'SIM' : 'NÃO' };
}

function numeroOuZero_(x) { var n = Number(x); return isFinite(n) ? Math.round(n * 1000) / 1000 : 0; }

// Tira o texto da imagem/PDF com o OCR gratuito do Google Drive (vira um Documento Google temporário, apagado em seguida)
function textoDaImagem_(mime, b64) {
  if (!servicoOcrOk_()) throw new Error('A leitura automática precisa do serviço "Drive API" ligado no projeto. Avise o administrador.');
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, 'comprovante');
  var recurso = { name: 'OCR temporario - portal de notas', mimeType: 'application/vnd.google-apps.document' };
  try { recurso.parents = [pastaComprovantes_().getId()]; } catch (e) {}
  var arquivo;
  try {
    arquivo = Drive.Files.create(recurso, blob, { ocrLanguage: 'pt' });
  } catch (erro) {
    Logger.log('OCR falhou: ' + erro.message);
    throw new Error('O Google não conseguiu ler esta foto agora. Preencha os dados à mão ou tente de novo.');
  }
  try {
    return DocumentApp.openById(arquivo.id).getBody().getText() || '';
  } finally {
    try { Drive.Files.remove(arquivo.id); } catch (e1) { try { DriveApp.getFileById(arquivo.id).setTrashed(true); } catch (e2) {} }
  }
}

// "1.234,56" / "1234,56" / "12.50" -> número
function lerDinheiro_(t) {
  t = (t || '').toString().replace(/\s/g, '');
  if (!t) return 0;
  if (t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.');
  var n = Number(t);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
// Erros comuns do leitor do Google em números: "45 ,90" / "45, 90" -> "45,90" · "4O,9O" (letra O) -> "40,90"
function corrigirNumerosOcr_(l) {
  return l
    // primeiro a letra O que deveria ser zero (para os números ficarem inteiros), depois os espaços em volta da vírgula
    .replace(/(\d)[Oo](?=[\d,.]|\b)/g, '$10').replace(/(\d)[Oo](?=[\d,.]|\b)/g, '$10')
    .replace(/([,.]\s?\d?)[Oo]\b/g, '$10')
    .replace(/(\d)\s+([,.])\s*(\d{2})(?!\d)/g, '$1$2$3')
    .replace(/(\d)([,.])\s+(\d{2})(?!\d)/g, '$1$2$3')
    .replace(/R\s*\$\s*/g, 'R$ ');
}
// Erros comuns em palavras-chave: T0TAL, TOTAI, PAGAR com 4 -> palavra certa
function corrigirPalavrasOcr_(l) {
  return l.replace(/\bT[O0]T[A4][LI1]\b/g, 'TOTAL').replace(/\bP[A4]G[A4]R\b/g, 'PAGAR').replace(/\bV[A4]L[O0]R\b/g, 'VALOR');
}
// A linha é só um valor? ("41,86", "R$ 41,86", "= 41,86")
function soValor_(l) {
  return /^[=:\s]*(R\$)?\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2})\s*$/.test(l);
}
// Linha digitável do boleto: 47 dígitos (bancário) ou 48 (contas de consumo), numa linha ou quebrada em 2–3 linhas
function acharLinhaDigitavel_(limpas) {
  for (var i = 0; i < limpas.length; i++) {
    for (var n = 1; n <= 3 && i + n <= limpas.length; n++) {
      var trecho = limpas.slice(i, i + n).join(' ');
      if (/[A-Z]{3,}/.test(trecho.replace(/\b[A-Z]\b/g, ''))) break; // tem texto: não é a linha digitável
      var dig = trecho.replace(/\D/g, '');
      if (dig.length === 47 || dig.length === 48) return { digitos: dig, texto: trecho.trim() };
      if (dig.length > 48) break;
    }
  }
  return null;
}
// Da linha digitável bancária (47 dígitos): valor (últimos 10 dígitos, em centavos) e vencimento (fator de 4 dígitos).
// O fator conta dias desde 07/10/1997; ao chegar em 9999 (21/02/2025) recomeçou em 1000 (22/02/2025).
function dadosDaLinhaDigitavel_(dig, hoje) {
  var r = { valor: 0, vencimento: '' };
  if (!dig || dig.length !== 47) return r;
  r.valor = Number(dig.substring(37)) / 100;
  var fator = Number(dig.substring(33, 37));
  if (fator >= 1000) {
    var dia = 86400000, h = (hoje || new Date()).getTime();
    var antigo = new Date(1997, 9, 7, 12).getTime() + fator * dia;
    var novo = new Date(2025, 1, 22, 12).getTime() + (fator - 1000) * dia;
    var escolhido = Math.abs(novo - h) < Math.abs(antigo - h) ? novo : antigo;
    var d = new Date(escolhido);
    r.vencimento = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  return r;
}
// Chave de acesso da NF-e/NFC-e: 44 dígitos, muitas vezes em grupos de 4 e quebrada em 2–3 linhas
function acharChaveAcesso_(limpas) {
  for (var i = 0; i < limpas.length; i++) {
    for (var n = 1; n <= 3 && i + n <= limpas.length; n++) {
      var trecho = limpas.slice(i, i + n).join(' ').replace(/CHAVE\s*(DE\s*)?ACESSO\s*:?/, '');
      if (/[A-Z]{2,}/.test(trecho)) break;
      var dig = trecho.replace(/\D/g, '');
      if (dig.length === 44) return dig.replace(/(\d{4})(?=\d)/g, '$1 ');
      if (dig.length > 44) break;
    }
  }
  // chave grudada em outro texto na mesma linha ("3126 1132 ... 0599 CONSUMIDOR - CNPJ ...")
  for (var k = 0; k < limpas.length; k++) {
    var re = /\d[\d ]{42,}\d/g, m;
    while ((m = re.exec(limpas[k])) !== null) {
      var d = m[0].replace(/\D/g, '');
      if (d.length === 44) return d.replace(/(\d{4})(?=\d)/g, '$1 ');
    }
  }
  return '';
}
// "30,123" / "1.250" / "2" -> quantidade com até 3 casas
function lerQuantidade_(t) {
  var n = Number((t || '').toString().replace(',', '.'));
  return isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}
var RE_DINHEIRO =/(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2})(?!\d)/g;
function valoresDaLinha_(linha) {
  var r = [], m;
  RE_DINHEIRO.lastIndex = 0;
  while ((m = RE_DINHEIRO.exec(linha)) !== null) r.push(lerDinheiro_(m[1]));
  return r;
}

// ---- produtos do DANFE (NF-e) ----
// O texto do Google sai em ordem diferente a cada foto (colunas misturadas), então nada aqui depende da ordem:
// 1) NÚMEROS: cada produto é uma "quantidade com unidade" (ex.: "12,00 KG") seguida, logo depois, de unitário e total
//    com quantidade × unitário = total. Procura em todo o texto.
// 2) NOMES: cada produto do DANFE tem uma linha de informação ("Vl base icms st… Trib aprox R$: 25,95 Federal…");
//    o nome é o que vem logo antes dela. O "Trib aprox … Federal" é uma porcentagem do valor do produto (tabela IBPT),
//    então liga cada nome ao seu produto pelo valor, mesmo com o texto fora de ordem.
//    Nomes sem essa linha (ex.: depois do código "054692" ou colados no NCM) completam na ordem.
var RE_NCM = /(?:^|\s)(\d{8})\s+(\d{3})\s+(\d{4})(?!\d)/;
// títulos das colunas/caixas do DANFE (começo de palavra: "DESCRI" pega DESCRIÇÃO; UN/DESC/COD/PROD só a palavra inteira)
var CABEC_DANFE = /\b(QTDE?\b|VALOR|NCM|CST\b|CFOP|UNID|TIP\b|ICMS|IPI\b|ALIQUOTA|INFORMA|RESERVADO|DADOS|DESCRI|VOLUME|CALC|FOLHA|SERIE|CHAVE|PROTOCOLO|NATUREZA|INSC|CNPJ|DANFE|ENTRADA|SAIDA|EMISS|FISCO|DOCUMENTO|OPERADO|SERVICO|UN\b|DESC\b|COD\b|PROD\b|BASE\s*(DE\s*)?CALC|TOTAL\b)/;
var UN_DANFE = /^(KG|UN|UND|CX|PC|PCT|LT|L|G|GR|M|M2|M3|FD|DZ|SC|BD|FR|PR|JG|KIT|RL|TB|BL|PT|SAC|GL|BB)$/;
function itensDanfe_(limpas) {
  if (!limpas.some(function (l) { return RE_NCM.test(l); })) return [];
  var toks = limpas.join(' ').split(/\s+/).filter(String);
  var ehNum = function (t) { return /^\d{1,3}(\.\d{3})*,\d+$|^\d+[.,]\d+$|^\d+$/.test(t); };
  var valor = function (t) { return t.indexOf(',') !== -1 ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t); };
  var limpo = function (t) { return (t || '').replace(/[^A-Z0-9]/g, ''); };
  var usado = {}, triplas = [];
  var procurar = function (soCaixa) {
    for (var i = 0; i < toks.length - 1; i++) {
      if (usado[i] || !ehNum(toks[i])) continue;
      var un = limpo(toks[i + 1]);
      if (!UN_DANFE.test(un) || (soCaixa ? un !== 'CX' : un === 'CX')) continue;
      var Q = valor(toks[i]);
      if (!(Q > 0) || Q > 100000) continue;
      // números seguintes, até a próxima "quantidade com unidade"
      var nums = [];
      for (var j = i + 2; j < toks.length && nums.length < 14; j++) {
        if (j > i + 2 && UN_DANFE.test(limpo(toks[j])) && limpo(toks[j]) !== 'CX' && ehNum(toks[j - 1])) {
          if (nums.length && nums[nums.length - 1].j === j - 1) nums.pop();
          break;
        }
        if (usado[j] || !ehNum(toks[j]) || /^\d{5,}$/.test(toks[j])) continue;
        var v = valor(toks[j]);
        if (v > 0) nums.push({ v: v, j: j, casas: (toks[j].split(/[.,]/)[1] || '').length });
      }
      var achou = null;
      for (var a = 0; a < nums.length && !achou; a++) for (var b = a + 1; b < nums.length && !achou; b++) {
        var U = nums[a].v, T = nums[b].v;
        if (Math.abs(Q * U - T) <= Math.max(0.02, T * 0.005) && (U !== T || Q === 1)) achou = { u: nums[a], t: nums[b] };
      }
      if (!achou) continue;
      usado[i] = usado[achou.u.j] = usado[achou.t.j] = true;
      triplas.push({ descricao: '', quantidade: Math.round(Q * 1000) / 1000, unidade: un, valorUnitario: Math.round(achou.u.v * 10000) / 10000,
        valorTotal: Math.round(achou.t.v * 100) / 100 });
    }
  };
  procurar(false);
  if (!triplas.length) procurar(true);
  if (!triplas.length) return [];

  // ---- nomes
  var nomeDe = function (l) {
    var t = (l || '').replace(/^(\S*\d\S*\s+)+/, '').trim(); // tira o código do produto ("250621 ", "Lee1692 ")
    if ((t.match(/[A-Z]/g) || []).length < 4 || CABEC_DANFE.test(t) || /:|R\$|\d{2}\/\d{2}/.test(t) || NAO_E_ITEM.test(t)) return '';
    return t;
  };
  var texto = limpas.join('\n');
  var reBloco = /V[1IL]\s*BASE\s*IC[MN]S/g, m, inicios = [];
  while ((m = reBloco.exec(texto)) !== null) inicios.push(m.index);
  var blocos = [], fimAnterior = 0;
  inicios.forEach(function (ini, n) {
    var prox = n + 1 < inicios.length ? inicios[n + 1] : texto.length;
    var trecho = texto.substring(ini, prox);
    var pEst = trecho.search(/ESTADUAL/);
    var fim = pEst !== -1 ? ini + pEst + 8 : prox;
    var antes = texto.substring(fimAnterior, ini).split('\n').map(function (x) { return x.trim(); }).filter(String);
    var fed = /TRIB\s*APROX\s*R?[S$]?\s*:?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*FEDERAL/.exec(texto.substring(ini, fim));
    blocos.push({ nome: nomeDe(antes[antes.length - 1]), fed: fed ? lerDinheiro_(fed[1]) : 0, pos: ini });
    fimAnterior = fim;
  });
  // nomes avulsos: depois de uma linha só com o código ("054692") ou logo acima da linha do NCM
  var avulsos = [];
  limpas.forEach(function (l, k) {
    if (k + 1 < limpas.length && /^\d{4,7}$/.test(l)) { var n1 = nomeDe(limpas[k + 1]); if (n1) avulsos.push(n1); }
    if (k > 0 && RE_NCM.test(l)) { var n2 = nomeDe(limpas[k - 1]); if (n2) avulsos.push(n2); }
  });
  var jaTem = {};
  blocos.forEach(function (b) { if (b.nome) jaTem[b.nome] = true; });
  avulsos = avulsos.filter(function (n, i, a) { return !jaTem[n] && a.indexOf(n) === i; });

  // liga nome → produto pelo "Trib aprox Federal" (mesma porcentagem do valor)
  var comFed = blocos.filter(function (b) { return b.nome && b.fed > 0; });
  var somaFed = blocos.reduce(function (s, b) { return s + b.fed; }, 0);
  var somaTot = triplas.reduce(function (s, t) { return s + t.valorTotal; }, 0);
  var livres = [];
  if (blocos.length === triplas.length && somaFed > 0 && somaTot > 0) {
    var taxa = somaFed / somaTot;
    comFed.forEach(function (b) {
      var est = b.fed / taxa, melhor = -1, dif = Infinity;
      triplas.forEach(function (t, k) { if (!t.descricao && Math.abs(t.valorTotal - est) < dif) { dif = Math.abs(t.valorTotal - est); melhor = k; } });
      if (melhor >= 0 && dif <= Math.max(0.05, triplas[melhor].valorTotal * 0.02)) { triplas[melhor].descricao = b.nome; b.usado = true; }
    });
  }
  blocos.forEach(function (b) { if (b.nome && !b.usado) livres.push(b.nome); });
  livres = livres.concat(avulsos);
  triplas.forEach(function (t) { if (!t.descricao) t.descricao = livres.length ? livres.shift() : 'Produto'; t.descricao = t.descricao.substring(0, 200); });
  return triplas;
}

// Cupom no formato "CÓDIGO NOME QTD UNID x PREÇO" com o total numa coluna à direita
// (ex.: "7898120560305 BISC POLV BARB 150G 1 PT X 6,98 ... 6,98"). O leitor do Google costuma juntar vários
// produtos numa linha só e mandar os totais em linhas soltas depois: acha cada produto no texto corrido
// e liga ao total solto que bate com qtd × preço, na ordem.
var RE_ITEM_X = /(?:^|\s)(\d{4,14})\s+([A-Z][A-Z0-9ÇÃÕÁÉÍÓÚÂÊÔ\/.,%&+\-]*(?:\s+(?!\d+(?:[.,]\d{1,3})?\s*(?:KG|PT|TP|UN|UND|PC|PCT|CX|LT|L|ML|G|GR|FD|DZ|BJ|BD|SC|FR|PAR|POT|LA|VD|GF|EMB)\s*[X*]\s*\d)[A-Z0-9ÇÃÕÁÉÍÓÚÂÊÔ\/.,%&+\-]+)*)\s+(\d+(?:[.,]\d{1,3})?)\s*(KG|PT|TP|UN|UND|PC|PCT|CX|LT|L|ML|G|GR|FD|DZ|BJ|BD|SC|FR|PAR|POT|LA|VD|GF|EMB)\s*[X*]\s*(\d+[.,]\d{2,3})(?![\d])/g;
function itensCodigoX_(linhasItens) {
  var itens = [], soltos = [];
  // começa depois do cabeçalho "COD DESCR QTD..." se houver
  var ini = 0;
  for (var h = 0; h < linhasItens.length; h++) if (/^C[OÓ]D(IGO)?\.?\s+DESCR/.test(linhasItens[h])) { ini = h + 1; break; }
  for (var i = ini; i < linhasItens.length; i++) {
    var l = linhasItens[i], m;
    RE_ITEM_X.lastIndex = 0;
    var achouAqui = false;
    while ((m = RE_ITEM_X.exec(l)) !== null) {
      achouAqui = true;
      var desc = m[2].trim();
      if (NAO_E_ITEM.test(desc) || (desc.match(/[A-Z]/g) || []).length < 3) continue;
      var q = lerQuantidade_(m[3]), u = lerDinheiro_(m[5].replace('.', ','));
      itens.push({ descricao: desc.substring(0, 200), quantidade: q, unidade: m[4], valorUnitario: u, valorTotal: 0 });
    }
    // linha que é só um valor (ou "6,98 1,05" — vários valores): totais da coluna da direita
    if (!achouAqui && /^[\d.,\s]+$/.test(l) && /\d[.,]\d{2}/.test(l)) {
      (l.match(/\d+(?:\.\d{3})*[.,]\d{2}(?!\d)/g) || []).forEach(function (v) { soltos.push({ v: lerDinheiro_(v.replace(/\.(?=\d{2}$)/, ',')), usado: false }); });
    } else if (achouAqui) {
      // total no fim da mesma linha ("... 1 PT x 6,98   6,98")
      var fimLinha = /\s(\d+[.,]\d{2})\s*$/.exec(l.replace(RE_ITEM_X, ' '));
      if (fimLinha && itens.length && !itens[itens.length - 1].valorTotal) {
        var ult = itens[itens.length - 1], vt = lerDinheiro_(fimLinha[1].replace('.', ','));
        if (Math.abs(ult.quantidade * ult.valorUnitario - vt) <= Math.max(0.02, vt * 0.03)) ult.valorTotal = vt;
      }
    }
  }
  if (itens.length < 2) return [];
  var ponteiro = 0;
  itens.forEach(function (it) {
    if (it.valorTotal) return;
    var esperado = it.quantidade * it.valorUnitario, melhor = -1;
    for (var k = ponteiro; k < soltos.length; k++) {
      if (!soltos[k].usado && Math.abs(soltos[k].v - esperado) <= Math.max(0.02, esperado * 0.03)) { melhor = k; break; }
    }
    if (melhor >= 0) { soltos[melhor].usado = true; it.valorTotal = soltos[melhor].v; ponteiro = melhor + 1; }
    else it.valorTotal = Math.round(esperado * 100) / 100; // não achou: usa a conta
  });
  return itens;
}

function itensEmColunas_(linhasItens) {
  var descs = [], numeros = [];
  // os produtos começam no título da tabela ("CODIGO DESCRICAO ..."): o que vem antes é cabeçalho (IE, telefone, endereço)
  var inicio = 0;
  for (var t = 0; t < linhasItens.length; t++) {
    if (/C[O0]DIG[O0]|DESCRI[CÇ][AÃ][O0]|\bDESCR\b|\bITEM\s+C[O0]D/.test(linhasItens[t])) { inicio = t; break; }
  }
  linhasItens.slice(inicio).forEach(function (l) {
    // descrições: código de 5–14 dígitos seguido de texto, até o próximo código ou o início dos números
    var reD = /(?:^|\s)(\d{5,14})\s+([A-Z][^\n]*?)(?=\s+\d{5,14}\s+[A-Z]|\s+\d+[.,]\d{3}\s*[A-Z@]{1,3}\b|$)/g, m, resto = l;
    while ((m = reD.exec(l)) !== null) {
      var d = m[2].replace(/\s+/g, ' ').trim();
      // telefone ("31)3243-0514", "(31) 3243-0514", "FONE") não é produto
      var telefone = /\d{4,5}-\d{4}|\(\s*\d{2}\s*\)|\d{2}\)\s*\d{4}|\b(FONE|TEL|TOME|1OME)\b/.test(d);
      if (/[A-Z]{2,}/.test(d) && !NAO_E_ITEM.test(d) && !telefone) descs.push(d);
      resto = resto.replace(m[0], ' ');
    }
    numeros.push(resto);
  });
  // números na ordem: "qtd UN unit" vira produto; os valores soltos (2 casas) são os totais candidatos
  var itens = [], soltos = [];
  var reN = /(\d+[.,]\d{3})\s*([A-Z@0-9]{1,3})\.?\s*[X*]?\s*(\d+[.,]\d{2})(?!\d)|(\d{1,3}(?:\.\d{3})+,\d{2}|\d+[.,]\d{2})(?!\d)/g, n;
  var txt = numeros.join('\n');
  while ((n = reN.exec(txt)) !== null) {
    if (n[1]) {
      itens.push({ descricao: '', quantidade: lerQuantidade_(n[1]), unidade: n[2].replace(/X@|XQ|K6|KO|K0/, 'KG').replace('@', ''), valorUnitario: lerDinheiro_(n[3].replace('.', ',')), valorTotal: 0, pos: itens.length, ordem: soltos.length });
    } else {
      soltos.push({ v: lerDinheiro_(n[4].replace(/\.(\d{2})$/, ',$1')), usado: false });
    }
  }
  if (itens.length < 2 || !descs.length) return [];
  // cada produto pega o valor solto que bate com qtd × unitário (tolerância de 3%, para erro de leitura do unitário),
  // procurando perto da posição dele — o Google às vezes solta um total antes ou depois do lugar
  var ponteiro = 0;
  itens.forEach(function (it) {
    var esperado = it.quantidade * it.valorUnitario, melhor = -1, menorDif = Infinity;
    var de = Math.max(0, Math.min(ponteiro, it.ordem) - 3), ate = Math.min(soltos.length, Math.max(ponteiro, it.ordem) + 5);
    for (var k = de; k < ate; k++) {
      if (soltos[k].usado) continue;
      var dif = Math.abs(soltos[k].v - esperado);
      if (dif <= Math.max(0.06, esperado * 0.03) && dif + Math.abs(k - ponteiro) * 0.001 < menorDif) { menorDif = dif + Math.abs(k - ponteiro) * 0.001; melhor = k; }
    }
    if (melhor >= 0) { soltos[melhor].usado = true; it.valorTotal = soltos[melhor].v; ponteiro = melhor + 1; }
    else it.valorTotal = Math.round(esperado * 100) / 100; // não achou: usa a conta
    delete it.pos; delete it.ordem;
  });
  itens.forEach(function (it, k) {
    it.descricao = (descs[k] || 'Item ' + (k + 1)).substring(0, 200);
    if (!it.valorTotal) it.valorTotal = Math.round(it.quantidade * it.valorUnitario * 100) / 100;
    // 1 unidade: o unitário é o próprio total (corrige "6,53" lido no lugar de "6,59")
    if (it.quantidade === 1 && it.valorTotal && Math.abs(it.valorUnitario - it.valorTotal) > 0.009) it.valorUnitario = it.valorTotal;
  });
  return itens;
}

// Procura, no texto lido, o que interessa na nota. Função "pura" (sem Google): dá para testar com textos de exemplo.
function interpretarTextoNota_(texto, categorias, hoje) {
  hoje = hoje || new Date();
  var bruto = (texto || '').toString();
  var linhas = bruto.split(/\r?\n/).map(function (l) { return corrigirNumerosOcr_(l.replace(/\s+/g, ' ').trim()); }).filter(String);
  var limpas = linhas.map(function (l) { return corrigirPalavrasOcr_(tituloLimpo_(l)); });
  var tudo = limpas.join('\n');
  var r = { legivel: false, tipo: 'outro', estabelecimento: '', data: '', total: 0, totalIncerto: false, forma: '', itens: [], observacao: '', categoria: '', motivoCategoria: '',
    cnpj: '', numero: '', chave: '', linhaDigitavel: '', vencimento: '', desconto: 0, banco: '' };
  if (tudo.replace(/[^A-Z0-9]/g, '').length < 15) {
    r.observacao = 'Quase nada foi lido na foto (pode estar escura, tremida ou cortada).';
    return r;
  }

  // ---- tipo
  // (o DANFE da NF-e também diz "DOCUMENTO AUXILIAR": só o da NFC-e diz "CONSUMIDOR ELETRÔNICA")
  if (/DANFE|NOTA FISCAL ELETR|NF-?E\b/.test(tudo)) r.tipo = 'nota fiscal';
  if (/CUPOM|NFC-?E|EXTRATO.*SAT|\bSAT\b|CONSUMIDOR ELETR/.test(tudo)) r.tipo = 'cupom fiscal';
  if (/\bRECIBO\b/.test(tudo)) r.tipo = 'recibo';
  // boleto: pelo menos 2 marcas típicas ("RECIBO DO PAGADOR" também tem a palavra recibo, por isso vem por último)
  var marcasBoleto = ['LINHA DIGITAVEL', 'BENEFICIARIO', 'CEDENTE', 'NOSSO NUMERO', 'FICHA DE COMPENSACAO', 'RECIBO DO PAGADOR',
    'LOCAL DE PAGAMENTO', 'PAGAVEL', 'AGENCIA/CODIGO', 'SACADO', 'PAGADOR', 'CARTEIRA', 'ESPECIE DOC'].filter(function (k) { return tudo.indexOf(k) !== -1; });
  var linhaDig = acharLinhaDigitavel_(limpas);
  if (marcasBoleto.length >= 2 || (linhaDig && marcasBoleto.length >= 1)) r.tipo = 'boleto';

  // ---- dados para controle: CNPJ, número do documento, chave de acesso (44 dígitos), desconto
  var cnpjs = [];
  limpas.forEach(function (l, k) {
    if (/PROTOCOLO|CHAVE|AUTORIZA/.test(l) && !/CNPJ/.test(l)) return;
    // (?:^|\D) para não pegar 14 dígitos do meio de um nº de protocolo; dígitos verificadores precisam bater
    var re = /(?:^|[^\d])(\d{2})\.?\s?(\d{3})\.?\s?(\d{3})\s?\/?\s?(\d{4})\s?-?\s?(\d{2})(?!\d)/g, m;
    while ((m = re.exec(l)) !== null) {
      var dg = m[1] + m[2] + m[3] + m[4] + m[5];
      cnpjs.push({ k: k, txt: formatarCnpj_(dg), ok: cnpjValido_(dg) });
    }
  });
  // o 1º CNPJ costuma ser o de quem emitiu (no boleto é ajustado abaixo); prefere os de dígito verificador certo
  var cnpjOk = cnpjs.filter(function (x) { return x.ok; })[0];
  if (cnpjOk) r.cnpj = cnpjOk.txt;
  r.chave = acharChaveAcesso_(limpas);
  // pela chave de acesso (44 dígitos): CNPJ do emitente (posições 7–20) e nº da nota (26–34), quando o texto saiu falhado
  var dChave = r.chave.replace(/\D/g, '');
  var chaveBoa = dChave.length === 44 && chaveValida_(dChave);
  if (dChave.length === 44) {
    var cnpjChave = dChave.substring(6, 20);
    // chave com dígito verificador certo = dados exatos do EMITENTE (no DANFE o 1º CNPJ do texto pode ser o do destinatário)
    if ((chaveBoa || !r.cnpj) && cnpjValido_(cnpjChave)) r.cnpj = formatarCnpj_(cnpjChave);
    r.numeroChave = String(Number(dChave.substring(25, 34)) || '');
    // modelo do documento (posições 21–22): 55 = NF-e (DANFE), 65 = NFC-e (cupom)
    if (chaveBoa && r.tipo !== 'boleto') r.tipo = dChave.substring(20, 22) === '55' ? 'nota fiscal' : dChave.substring(20, 22) === '65' ? 'cupom fiscal' : r.tipo;
  }
  if (!chaveBoa && dChave.length === 44) r.chave = ''; // 44 dígitos que não fecham: não é chave (ou saiu errada)
  if (!r.cnpj && cnpjs.length) r.cnpj = cnpjs[0].txt;
  for (var nd = 0; nd < limpas.length && !r.numero; nd++) {
    var ln = limpas[nd];
    if (/NOSSO\s*NUMERO|CNPJ|CPF|\bIE\b|INSC|CEP|FONE|TEL\b|PROTOCOLO|CHAVE|AGENCIA/.test(ln)) continue;
    var mn = /(?:N[UO]MERO\s*(?:DO\s*)?(?:DOCUMENTO|DOC\.?|NOTA|CUPOM)?|N[º°O]\.?\s*(?:DO\s*)?(?:DOC\.?|DOCUMENTO|NOTA|NFC-?E|CUPOM)?|\bNF-?E\b\s*N?[º°O]?|\bNFC-?E\b\s*N?[º°O]?|EXTRATO\s*N?[º°O]?\.?|\bCOO\b|\bCCF\b|\bNR\.?\b)\s*[:.]?\s*(\d{3,12})\b/.exec(ln);
    if (mn) { r.numero = mn[1].replace(/^0+(?=\d{3})/, ''); break; }
    // rótulo sozinho ("Nº do documento") e o número na linha de baixo
    if (/^(N[º°O]\.?\s*(DO\s*)?DOC(UMENTO)?|N[UO]MERO\s*(DO\s*)?DOC(UMENTO)?|NUM\.?\s*DOC\.?)\s*:?$/.test(ln) && nd + 1 < limpas.length) {
      var prox = /^(\d{3,12})$/.exec(limpas[nd + 1].replace(/[\s.\-\/]/g, ''));
      if (prox) { r.numero = prox[1].replace(/^0+(?=\d{3})/, ''); break; }
    }
  }
  if (r.numeroChave && (!r.numero || chaveBoa)) r.numero = r.numeroChave;
  // NFC-e com o número na mesma linha do protocolo ("NFC-e nº 318447 Série 04 ... Protocolo ...")
  if (!r.numero) {
    var mNfce = /\bNFC-?E\b\s*N?[º°O]?\.?\s*[:.]?\s*(\d{3,12})\b/.exec(tudo);
    if (mNfce) r.numero = mNfce[1].replace(/^0+(?=\d{3})/, '');
  }
  delete r.numeroChave;
  for (var ds = 0; ds < limpas.length; ds++) {
    if (!/DESCONTO|DESC\.\s|ABATIMENTO/.test(limpas[ds]) || /SEM DESCONTO/.test(limpas[ds])) continue;
    var vd = valoresDaLinha_(limpas[ds]);
    if (!vd.length && ds + 1 < limpas.length && soValor_(limpas[ds + 1])) vd = valoresDaLinha_(limpas[ds + 1]);
    if (vd.length && vd[vd.length - 1] > 0) { r.desconto = vd[vd.length - 1]; break; }
  }

  // ---- boleto: o fornecedor é o BENEFICIÁRIO (não o banco); vencimento e valor saem da linha digitável
  if (r.tipo === 'boleto') {
    r.forma = 'Boleto';
    if (linhaDig) {
      r.linhaDigitavel = linhaDig.texto;
      var info = dadosDaLinhaDigitavel_(linhaDig.digitos, hoje);
      if (info.valor > 0) r.total = info.valor;
      if (info.vencimento) r.vencimento = info.vencimento;
    }
    // banco emissor (só para referência)
    for (var bq = 0; bq < Math.min(8, limpas.length) && !r.banco; bq++) {
      var mb = /(BANCO\s+[A-Z ]+|ITAU|BRADESCO|SANTANDER|CAIXA ECONOMICA|SICOOB|SICREDI|BANCO INTER|NUBANK|BTG|SAFRA|BANRISUL|MERCANTIL)/.exec(limpas[bq]);
      if (mb) r.banco = mb[1].trim().replace(/\s+[A-Z]$/, '');
    }
    // beneficiário: depois do rótulo, na mesma linha ou nas seguintes
    for (var bf = 0; bf < limpas.length && !r.estabelecimento; bf++) {
      if (!/BENEFICIARIO|CEDENTE/.test(limpas[bf]) || /FINAL/.test(limpas[bf]) && false) continue;
      var resto = linhas[bf].replace(/^.*?(benefici[aá]rio|cedente)\s*(final)?\s*[:\-]?\s*/i, '');
      var cands = [resto].concat(linhas.slice(bf + 1, bf + 4));
      for (var cc = 0; cc < cands.length; cc++) {
        var nome = (cands[cc] || '').replace(/(CNPJ|CPF)[\s\S]*$/i, '').replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, '').trim();
        var nomeL = tituloLimpo_(nome);
        if ((nomeL.match(/[A-Z]/g) || []).length < 4) continue;
        if (/AGENCIA|CODIGO|NOSSO NUMERO|VENCIMENTO|DATA|VALOR|PAGADOR|SACADO|ESPECIE|CARTEIRA|DOCUMENTO|ENDERECO|LOCAL DE PAG|PAGAVEL|AUTENTICA|^RUA|^AV\b|AVENIDA|CEP/.test(nomeL)) continue;
        r.estabelecimento = nome.replace(/[\s\-–:|,;]+$/, '').substring(0, 120);
        // CNPJ do beneficiário: o que estiver na mesma linha ou até 3 linhas abaixo do rótulo
        var cb = cnpjs.filter(function (x) { return x.k >= bf && x.k <= bf + 3; })[0];
        if (cb) r.cnpj = cb.txt;
        break;
      }
    }
    // vencimento pelo rótulo, se a linha digitável não deu (aceita data futura)
    if (!r.vencimento) {
      for (var vv = 0; vv < limpas.length && !r.vencimento; vv++) {
        if (!/VENCIMENTO/.test(limpas[vv])) continue;
        for (var w = vv; w < Math.min(limpas.length, vv + 4) && !r.vencimento; w++) {
          var mv = /\b(\d{2})[\/.\-](\d{2})[\/.\-](\d{4})\b/.exec(limpas[w]);
          if (mv) r.vencimento = mv[3] + '-' + mv[2] + '-' + mv[1];
        }
      }
    }
  }

  // ---- total: palavras-chave em ordem de confiança; valor na mesma linha ou logo abaixo
  // (o leitor do Google costuma pôr os rótulos numa coluna e os valores em outra, algumas linhas depois)
  var chaves = [
    /VALOR\s*TOTAL\s*DA\s*NOTA|VALOR\s*L[IÍ]QUIDO\s*DA\s*NOTA/, // DANFE (NF-e)
    /VALOR\s*(A\s*)?PAGAR|TOTAL\s*A\s*PAGAR|VALOR\s*PAGO|VALOR\s*COBRADO|VALOR\s*DO\s*DOCUMENTO/,
    // ("VALOR TOTAL DOS PRODUTOS/SERVIÇOS" não é o total da nota: falta frete, IPI, ST, desconto…)
    /VALOR\s*TOTAL(?!\s*D[OE]S?\s*(TRIB|IMP|PROD|SERV))|VL\.?\s*TOTAL\s*(DA\s*NOTA|R\$)?\s*[:R$\d]|TOTAL\s*DA\s*NOTA/,
    /(^|[^A-Z])TOTAL(?!\s*(DE\s*)?ITENS)(?!\s*D[OE]S?\s*(TRIB|IMP|DESC|PROD|SERV))(?!\s*APROX)/,
    /IMPORTANCIA|QUANTIA|NO VALOR DE|VALOR DE R\$/ // recibos
  ];
  var idxTotal = -1;
  for (var c = 0; c < chaves.length && !r.total; c++) {
    for (var i = limpas.length - 1; i >= 0; i--) {
      if (!chaves[c].test(limpas[i]) || /SUB\s*-?\s*TOTAL|TRIBUT|IMPOST|LEI\s*12|APROX|QTD|QUANT/.test(limpas[i])) continue;
      var vals = valoresDaLinha_(limpas[i]).filter(function (v) { return v > 0; });
      // sem valor na linha: procura nas 6 linhas seguintes a 1ª que for só um valor ("41,86", "R$ 41,86");
      // pula os "0,00" (no DANFE as caixas vizinhas — frete, seguro, IPI — costumam vir zeradas antes do total)
      // (no DANFE o valor pode estar até 12 linhas abaixo do rótulo "VALOR TOTAL DA NOTA")
      for (var j = i + 1; !vals.length && j < Math.min(limpas.length, i + (c === 0 ? 13 : 7)); j++) {
        if (soValor_(limpas[j])) vals = valoresDaLinha_(limpas[j]).filter(function (v) { return v > 0; });
      }
      if (vals.length) { r.total = vals[vals.length - 1]; idxTotal = i; r.totalDaNota = c === 0; break; }
    }
  }
  // reserva: sem rótulo de total, o valor que mais se repete na nota (total, valor pago e cartão costumam ser iguais)
  if (!r.total) {
    var conta = {};
    limpas.forEach(function (l) {
      if (/TROCO|TRIBUT|IMPOST|APROX|LEI\s*12|DESCONTO|CNPJ|CPF|CHAVE|PROTOCOLO/.test(l)) return;
      valoresDaLinha_(l).forEach(function (v) { if (v > 0) conta[v] = (conta[v] || 0) + 1; });
    });
    var rep = Object.keys(conta).map(Number).filter(function (v) { return conta[v] >= 2; });
    if (rep.length) { r.total = Math.max.apply(null, rep); r.totalIncerto = true; }
  }

  // ---- forma de pagamento: procura primeiro depois do total (onde fica o bloco de pagamento), senão no texto todo
  var FORMAS_OCR = [
    [/\bPIX\b/, 'Pix'],
    [/DEBITO|MAESTRO|ELECTRON|REDESHOP|ELO DEB|DEB\b/, 'Cartão de débito'],
    [/CREDITO|CRED\b|PARCELAD/, 'Cartão de crédito'],
    // (no DANFE, "ESPÉCIE" é o tipo de volume do transporte, não dinheiro)
    [r.tipo === 'nota fiscal' ? /DINHEIRO|\bDIN\b/ : /DINHEIRO|ESPECIE|\bDIN\b/, 'Dinheiro (caixinha)'],
    [/BOLETO/, 'Boleto'],
    [/CONV[EÊ]NIO|CONVENI0|\bCONV\b/, 'Convênio']
  ];
  var achaForma = function (de, ate) {
    for (var x = de; x < ate; x++) {
      if (/TRIBUT|ICMS|IMPOST|CREDITO\s*(DE\s*)?ICMS|NOTA FISCAL PAULISTA/.test(limpas[x])) continue;
      for (var y = 0; y < FORMAS_OCR.length; y++) if (FORMAS_OCR[y][0].test(limpas[x])) return FORMAS_OCR[y][1];
    }
    return '';
  };
  if (!r.forma) r.forma = (idxTotal >= 0 ? achaForma(idxTotal, limpas.length) : '') || achaForma(0, limpas.length);

  // ---- NF-e com duplicata/fatura: o vencimento é a 1ª data DEPOIS da emissão (vai para a data programada de pagamento)
  if (r.tipo === 'nota fiscal' && !r.vencimento && /DUPLICATA|FATURA|VENCIMENTO/.test(tudo)) {
    var futuras = [];
    limpas.forEach(function (l) {
      var re2 = /\b(\d{2})[\/.\-](\d{2})[\/.\-](\d{4})\b/g, m2;
      while ((m2 = re2.exec(l)) !== null) futuras.push(m2[3] + '-' + m2[2] + '-' + m2[1]);
    });
    futuras.sort();
    var emis = futuras[0] || '';
    var venc = futuras.filter(function (x) { return x > emis; })[0];
    if (venc && venc.substring(0, 4) - emis.substring(0, 4) <= 1) r.vencimento = venc;
  }

  // ---- data de emissão: perto de "EMISSÃO"/"DATA", senão a primeira válida
  var datas = [];
  limpas.forEach(function (l, k) {
    var re = /\b(\d{2})[\/.\-](\d{2})[\/.\-](\d{4}|\d{2})\b/g, m;
    while ((m = re.exec(l)) !== null) {
      var d = +m[1], me = +m[2], a = +m[3];
      if (a < 100) a += 2000;
      if (d < 1 || d > 31 || me < 1 || me > 12) continue;
      var dt = new Date(a, me - 1, d, 12);
      if (dt.getTime() > hoje.getTime() + 86400000 || dt.getTime() < hoje.getTime() - 2 * 365 * 86400000) continue;
      if (/VENCIMENTO/.test(l)) continue; // vencimento do boleto não é a data da nota
      datas.push({ iso: a + '-' + ('0' + me).slice(-2) + '-' + ('0' + d).slice(-2), perto: /EMISS|DATA|DT\b/.test(l) || (k > 0 && /EMISS/.test(limpas[k - 1])) });
    }
  });
  var dataBoa = datas.filter(function (d) { return d.perto; })[0] || datas[0];
  if (dataBoa) r.data = dataBoa.iso;

  // ---- estabelecimento: a 1ª linha "de nome" no alto do comprovante
  // Pontua as linhas do alto: nome de empresa (LTDA, S.A., SUPERMERCADO, POSTO…) e a linha logo acima do CNPJ ganham;
  // endereço, telefone, data e títulos do documento ficam de fora.
  var EMPRESA = /\bLTDA\b|\bS\.?\s?A\.?$|\bS\/A\b|\bS\.A\.|\bME\b|\bEIRELI\b|\bEPP\b|\bMEI\b|COMERCIO|COM\.|SUPERMERC|MERCADO|MERCEARIA|ATACAD|ATACAREJO|HIPER|SACOLAO|HORTIFRUTI|POSTO|COMBUST|FARMACIA|DROGA|PADARIA|PANIFIC|RESTAUR|LANCHON|MATERIA[IL]S?|CONSTRU|FERRAG|PAPELARIA|DISTRIBUI|INDUSTRIA|SERVICOS|LOJA|MAGAZINE|ELETRO|ACOUGUE|EMBALAGE|UTILIDADES/;
  var NAO_NOME = /CNPJ|CPF|DANFE|NFC|DOCUMENTO|CUPOM|EXTRATO|SAT\b|\bIE\b|INSC|^RUA|^R\.|^AV\b|^AV\.|AVENIDA|RODOVIA|CEP|TEL|FONE|BAIRRO|^RECIBO|^NOTA\b|RECEBI|\d{2}\/\d{2}|WWW|HTTP|@|CONSULTE|^NUMERO|^N[ºO°]\s*\d|^\d+\s*-|CONSUMIDOR|AUXILIAR|ELETRONIC|PROTOCOLO|CHAVE|EMISSAO|SERIE|VIA\b|^[IJL1]E\s*:|\d{8,}|\d{4}-\d{4}|^CODIGO|^QTDE?\b/;
  // 0) DANFE (NF-e): o canhoto diz quem emitiu — "RECEBEMOS DE <EMITENTE> OS PRODUTOS..."
  //    (os rótulos "NOME/RAZÃO SOCIAL" do DANFE são do DESTINATÁRIO e da transportadora: ficam de fora)
  var mReceb = /RECEBEMOS\s+DE\s+(.+?)\s+(?:OS\s+PRODUTOS|O\s+SERVI|A\s+MERCADORIA|AS\s+MERCADORIAS|OS\s+SERVI)/.exec(tudo.replace(/\n/g, ' '));
  if (mReceb && r.tipo !== 'boleto') {
    var nomeReceb = mReceb[1];
    // volta para a grafia original (com acentos) da mesma linha
    for (var rb = 0; rb < linhas.length; rb++) {
      var p0 = limpas[rb].indexOf(nomeReceb);
      if (p0 !== -1) { nomeReceb = linhas[rb].substr(p0, nomeReceb.length); break; }
    }
    r.estabelecimento = nomeReceb.replace(/[\s\-–:|,;]+$/, '').substring(0, 120);
  }
  var naoEmitente = [];
  if (r.tipo === 'nota fiscal') limpas.forEach(function (l, k) {
    // (só os rótulos de nome; "DESTINATÁRIO" sozinho é título de caixa e pode estar logo acima do emitente)
    if (/NOME\s*\/\s*RAZAO\s*SOCIAL|RAZAO\s*SOCIAL\s*\/\s*NOME/.test(l)) naoEmitente.push(k + 1, k + 2);
  });
  // 1) rótulo explícito ("Razão social:", "Emitente:", "Nome fantasia:") — não vale no DANFE (lá é o destinatário)
  for (var rs = 0; rs < limpas.length && !r.estabelecimento && r.tipo !== 'boleto' && r.tipo !== 'nota fiscal'; rs++) {
    if (!/RAZAO SOCIAL|EMITENTE|NOME FANTASIA|NOME EMPRESARIAL/.test(limpas[rs])) continue;
    var depois = linhas[rs].replace(/^.*?(raz[aã]o social|emitente|nome fantasia|nome empresarial)\s*[:\-]?\s*/i, '');
    var alvo = (tituloLimpo_(depois).match(/[A-Z]/g) || []).length >= 4 ? depois : (linhas[rs + 1] || '');
    alvo = alvo.replace(/(CNPJ|CPF)[\s\S]*$/i, '').trim();
    if ((tituloLimpo_(alvo).match(/[A-Z]/g) || []).length >= 4) r.estabelecimento = alvo.substring(0, 120);
  }
  // 2) nome na mesma linha do CNPJ ("ATACADAO S.A. CNPJ 75.315...")
  if (!r.estabelecimento && r.tipo !== 'boleto' && cnpjs.length) {
    var antesCnpj = linhas[cnpjs[0].k].replace(/\s*(CNPJ|C\.N\.P\.J)[\s\S]*$/i, '').replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}[\s\S]*$/, '').trim();
    if ((tituloLimpo_(antesCnpj).match(/[A-Z]/g) || []).length >= 4 && !NAO_NOME.test(tituloLimpo_(antesCnpj))) r.estabelecimento = antesCnpj.substring(0, 120);
  }
  // 2b) "Meu Prata Supermercados Ltda CNPJ: 32.90 .983/..." — CNPJ falhado no OCR, mas o rótulo CNPJ está na linha do alto
  for (var lc = 0; lc < Math.min(6, limpas.length) && !r.estabelecimento && r.tipo !== 'boleto' && r.tipo !== 'recibo'; lc++) {
    if (!/\bCNPJ\b|C\.N\.P\.J/.test(limpas[lc]) || /CONSUMIDOR|DESTINAT|CLIENTE/.test(limpas[lc])) continue;
    var antes = linhas[lc].replace(/\s*(CNPJ|C\.N\.P\.J)[\s\S]*$/i, '').trim();
    if ((tituloLimpo_(antes).match(/[A-Z]/g) || []).length >= 4 && !NAO_NOME.test(tituloLimpo_(antes))) r.estabelecimento = antes.substring(0, 120);
  }
  // 3) pontua as linhas do alto: nome de empresa e a linha logo acima do CNPJ ganham
  var melhorEst = -1, notaEst = 0;
  var limiteEst = Math.min(15, linhas.length);
  var idxCnpj = cnpjs.length ? cnpjs[0].k : -1;
  for (var e = 0; e < limiteEst && !r.estabelecimento && r.tipo !== 'recibo' && r.tipo !== 'boleto'; e++) { // em recibo, quem recebeu assina no fim: não chuta
    var le = limpas[e];
    if ((le.match(/[A-Z]/g) || []).length < 4) continue;
    if (NAO_NOME.test(le) || naoEmitente.indexOf(e) !== -1) continue;
    // títulos das caixas do DANFE ("IMPOSTO FATURA", "TRANSP./VOLUMES", "REMETENTE/DESTINATARIO"...) não são o fornecedor
    if (r.tipo === 'nota fiscal' && /IMPOSTO|FATURA|\bTRANSP\b|VOLUMES|REMETENTE|DESTINATARIO|CALCULO|NATUREZA|OPERACAO|RECEBEDOR|ASSINATURA|^R\s+[A-Z]|^ROD\b|^EST\b/.test(le)) continue;
    var nota = 1 + (limiteEst - e) * 0.1; // mais alto = mais provável
    if (EMPRESA.test(le)) nota += 3;
    if (idxCnpj > 0 && e === idxCnpj - 1) nota += 2;
    if (idxCnpj > 0 && e < idxCnpj) nota += 1;
    if (nota > notaEst) { notaEst = nota; melhorEst = e; }
  }
  // 4) último recurso: a linha logo acima do 1º CNPJ, esteja onde estiver
  if (melhorEst < 0 && !r.estabelecimento && r.tipo !== 'recibo' && r.tipo !== 'boleto' && idxCnpj > 0) {
    for (var up = idxCnpj - 1; up >= Math.max(0, idxCnpj - 3); up--) {
      if ((limpas[up].match(/[A-Z]/g) || []).length >= 4 && !NAO_NOME.test(limpas[up])) { melhorEst = up; break; }
    }
  }
  if (melhorEst >= 0 && !r.estabelecimento) r.estabelecimento = linhas[melhorEst].replace(/^[^A-Za-zÀ-ú0-9]+|[^A-Za-zÀ-ú0-9.)]+$/g, '').substring(0, 120);

  // ---- produtos (até a linha do total)
  var fim = idxTotal > 0 ? idxTotal : limpas.length;
  var unid = '(UN|UND|UNID|KG|G|GR|PC|PCT|CX|LT|L|ML|FD|DZ|M|PAR|SC|BD|FR)';
  var reA = new RegExp('^(?:\\d{1,3}\\s+)?(?:\\d{5,14}\\s+)?(.*?[A-Z].*?)\\s+(\\d+(?:[.,]\\d{1,3})?)\\s*' + unid + '\\.?\\s*[X*]?\\s*(\\d+[.,]\\d{2,3})\\s+(?:[A-Z]\\d{1,2}\\s+|\\w{1,3}\\s+)?(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+[.,]\\d{2})\\s*\\w?$');
  var reB = /^(.*?[A-Z].*?)\s*\(?C[OÓ]D(?:IGO)?\.?:?\s*\d+\s*\)?\s*QTDE?\.?:?\s*([\d.,]+)\s*UN\.?:?\s*(\w+)\s*VL\.?\s*UNIT\.?:?\s*([\d.,]+)\s*VL\.?\s*TOTAL:?\s*([\d.,]+)/;
  for (var p = 0; p < fim && r.itens.length < 300; p++) {
    var lp = limpas[p], m1 = reA.exec(lp), m2 = null, juntou = false;
    // produto numa linha e "6 UN X 2,49 14,94" na seguinte (o leitor do Google às vezes quebra assim)
    if (!m1 && p + 1 < fim && /[A-Z]{3,}/.test(lp) && !NAO_E_ITEM.test(lp)) { m1 = reA.exec(lp + ' ' + limpas[p + 1]); juntou = !!m1; }
    if (!m1 && p + 1 < fim) m2 = reB.exec(lp + ' ' + limpas[p + 1]) || null;
    if (!m1 && !m2) m2 = reB.exec(lp);
    if (m1 && !NAO_E_ITEM.test(m1[1])) {
      r.itens.push({ descricao: m1[1].replace(/^.*?\b\d{1,3}\s+\d{8,14}\s+(?=[A-Z])/, '').replace(/^\d+\s+/, '').replace(/^\d{5,14}\s+/, '').trim().substring(0, 200), quantidade: lerQuantidade_(m1[2]),
        unidade: m1[3], valorUnitario: lerDinheiro_(m1[4]), valorTotal: lerDinheiro_(m1[5]) });
      if (juntou) p++;
    } else if (m2 && !NAO_E_ITEM.test(m2[1])) {
      r.itens.push({ descricao: m2[1].trim().substring(0, 200), quantidade: lerQuantidade_(m2[2]), unidade: m2[3],
        valorUnitario: lerDinheiro_(m2[4]), valorTotal: lerDinheiro_(m2[5]) });
      if (!reB.exec(lp)) p++; // usou a linha seguinte também
    }
  }
  // cupom lido em COLUNAS (o Google junta as descrições numa linha e os números em outras):
  // descrições = "123335 NECTAR TIAL..." (código + nome); números = "1,000 UN 6,59" (qtd com 3 casas, unidade, unitário)
  // e o total de cada produto é o próximo valor solto, na ordem (fila)
  var colItens = itensEmColunas_(limpas.slice(0, fim));
  if (colItens.length > r.itens.length) r.itens = colItens;
  // cupom "CÓDIGO NOME QTD UNID x PREÇO" (vários produtos na mesma linha do texto)
  var xItens = itensCodigoX_(limpas.slice(0, fim));
  if (xItens.length > r.itens.length) r.itens = xItens;
  // DANFE (NF-e, folha A4): cada produto tem NCM (8 dígitos) + CST (3) + CFOP (4) — a âncora de cada linha.
  // Lê o texto todo (no DANFE os produtos vêm depois do total no texto do Google).
  if (r.tipo === 'nota fiscal') {
    var danfe = itensDanfe_(limpas);
    if (danfe.length >= r.itens.length) r.itens = danfe;
    // O valor lançado é SEMPRE o total da nota ("VALOR TOTAL DA NOTA": produtos + frete + IPI + ST − desconto),
    // nunca a soma dos produtos. Só corrige quando o "total" achado é, na verdade, o valor de um produto
    // (o texto do Google trocou a ordem e o rótulo pegou o número errado).
    var somaDanfe = Math.round(r.itens.reduce(function (s, it) { return s + it.valorTotal; }, 0) * 100) / 100;
    var ehDeUmProduto = r.itens.some(function (it) { return Math.abs(it.valorTotal - r.total) < 0.005; });
    if (r.itens.length >= 2 && ehDeUmProduto && Math.abs(somaDanfe - r.total) > 0.05) {
      // procura de novo o número logo abaixo de "VALOR TOTAL DA NOTA", ignorando o valor do produto
      var outro = 0;
      for (var q = 0; q < limpas.length && !outro; q++) {
        if (!/VALOR\s*TOTAL\s*DA\s*NOTA|VALOR\s*L[IÍ]QUIDO\s*DA\s*NOTA/.test(limpas[q])) continue;
        for (var q2 = q; q2 < Math.min(limpas.length, q + 13) && !outro; q2++) {
          valoresDaLinha_(limpas[q2]).forEach(function (v) {
            if (!outro && v > 0 && !r.itens.some(function (it) { return Math.abs(it.valorTotal - v) < 0.005; })) outro = v;
          });
        }
      }
      if (outro >= somaDanfe * 0.5) { r.total = outro; r.totalIncerto = Math.abs(outro - somaDanfe) > 0.05; }
      else { r.total = somaDanfe; r.totalIncerto = true; } // sem total confiável: a soma, marcada para conferir
    }
  }
  // sem o formato de cupom: linhas "PRODUTO ...... 12,50" antes do total (recibo, nota simples)
  if (!r.itens.length) {
    for (var s = 0; s < fim && r.itens.length < 100; s++) {
      var ls = limpas[s], ms = /^(.*?[A-Z]{3,}.*?)\s*\.{0,}\s*R?\$?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})$/.exec(ls);
      if (!ms || NAO_E_ITEM.test(ms[1]) || s < 2 || /\d{2}\/\d{2}/.test(ms[1])) continue;
      r.itens.push({ descricao: ms[1].replace(/\.+$/, '').trim().substring(0, 200), quantidade: 0, unidade: '', valorUnitario: 0, valorTotal: lerDinheiro_(ms[2]) });
    }
  }

  // ---- outros CNPJs escritos na nota (destinatário, transportadora…), com dígito verificador válido:
  // o portal cruza com o CNPJ das lojas para saber para qual loja a nota foi emitida
  r.cnpjsDoc = [];
  limpas.forEach(function (l) {
    if (/PROTOCOLO|CHAVE/.test(l)) return;
    var re = /(?:^|[^\d])(\d{2}\.?\d{3}\.?\d{3}\s?\/?\s?\d{4}\s?-?\s?\d{2})(?![\d])/g, m;
    while ((m = re.exec(l)) !== null) {
      var dig = m[1].replace(/\D/g, '');
      if (dig.length !== 14 || !cnpjValido_(dig)) continue;
      var f = formatarCnpj_(dig);
      if (f !== r.cnpj && r.cnpjsDoc.indexOf(f) === -1) r.cnpjsDoc.push(f);
    }
  });

  // nome do lugar sem o endereço colado ("SUPERMERCADOS BH ... S.A AV. SEVERINO ..." → "SUPERMERCADOS BH ... S.A")
  if (r.estabelecimento) {
    var semEnd = r.estabelecimento.replace(/\s+(AV\.?|AVENIDA|RUA|R\.|ROD\.?|RODOVIA|AL\.?|ALAMEDA|PRA[CÇ]A|TRAVESSA|TV\.|ESTRADA|EST\.)\s+.*$/i, '').trim();
    if ((semEnd.match(/[A-Za-z]/g) || []).length >= 4) r.estabelecimento = semEnd;
  }

  var sug = categoriaSugerida_(r.itens, r.estabelecimento, tudo, r.tipo, categorias);
  r.categoria = sug.categoria; r.motivoCategoria = sug.motivo;

  // ---- resumo para o "O que é" (ex.: "Lanches, padaria e bebidas")
  r.resumo = resumoProdutos_(r.itens);

  // ---- conclusão
  r.legivel = r.total > 0 || r.itens.length > 0 || !!r.data;
  var avisos = [];
  if (!r.total) avisos.push('não achei o total na nota; confira o valor');
  else if (r.totalIncerto) avisos.push('o total foi deduzido (sem a palavra "total" na foto); confira o valor');
  var soma = Math.round(r.itens.reduce(function (t, it) { return t + it.valorTotal; }, 0) * 100) / 100;
  // NF-e: se a soma dos produtos bate com o "VALOR TOTAL DOS PRODUTOS" escrito na nota, a diferença é frete/IPI/ST/desconto
  var somaEscrita = r.tipo === 'nota fiscal' && soma > 0 && limpas.some(function (l) { return valoresDaLinha_(l).some(function (v) { return Math.abs(v - soma) < 0.005; }); });
  if (r.total && r.itens.length && Math.abs(soma - r.total) > 0.05 && Math.abs(soma - (r.desconto || 0) - r.total) > 0.05) {
    avisos.push(somaEscrita ? 'o total da nota (' + String(r.total.toFixed(2)).replace('.', ',') + ') é diferente da soma dos produtos (' + String(soma.toFixed(2)).replace('.', ',') + ') por frete, impostos ou desconto; foi lançado o total da nota'
      : 'alguns produtos podem não ter sido lidos');
  }
  if (r.tipo === 'boleto' && !r.estabelecimento) avisos.push('não achei o beneficiário do boleto; preencha o fornecedor');
  if (avisos.length) r.observacao = avisos.join('; ').replace(/^./, function (x) { return x.toUpperCase(); }) + '.';
  return r;
}

// ---- categoria: palavras dos produtos (pesadas pelo valor), do lugar e do texto todo
function categoriaSugerida_(itens, estabelecimento, tudo, tipo, categorias) {
  var r = { categoria: '', motivo: '', itens: itens || [], estabelecimento: estabelecimento || '', tipo: tipo || '' };
  var lista = (categorias || []).filter(String);
  var pontos = {}, motivos = {};
  var somar = function (textoAlvo, peso) {
    PALAVRAS_CATEGORIA.forEach(function (regra) {
      var cat = null;
      for (var q = 0; q < lista.length; q++) if (tituloLimpo_(lista[q]).indexOf(regra[0]) !== -1) { cat = lista[q]; break; }
      if (!cat) return;
      regra[1].forEach(function (palavra) {
        if ((' ' + textoAlvo + ' ').indexOf(palavra) === -1) return;
        pontos[cat] = (pontos[cat] || 0) + peso;
        motivos[cat] = motivos[cat] || [];
        var w = palavra.trim().toLowerCase();
        if (motivos[cat].indexOf(w) === -1) motivos[cat].push(w);
      });
    });
  };
  r.itens.forEach(function (it) { somar(tituloLimpo_(it.descricao), 1 + (it.valorTotal || 0)); });
  if (r.estabelecimento) somar(tituloLimpo_(r.estabelecimento), 2);
  // boleto: só o nome do fornecedor conta (o resto é texto do banco); outros documentos sem produtos: o texto todo
  // (no DANFE os títulos das caixas — "VALOR TOTAL DOS SERVIÇOS", "VALOR DO FRETE", "SEGURO", "TRANSPORTADOR",
  //  "ISSQN", "ASSINATURA" — aparecem em toda nota e não dizem o que foi comprado)
  var textoTodo = r.tipo === 'nota fiscal'
    ? String(tudo || '').replace(/\b(SERVI[CÇ]\w*|FRETE\w*|SEGURO\w*|TRANSPORT\w*|ISSQN|ISS\b|ASSINATURA\w*|VOLUMES?|ESPECIE|VEICULO|PLACA)\b/g, ' ')
    : tudo;
  if (!r.itens.length && r.tipo !== 'boleto') somar(textoTodo, 1);
  var melhor = '', maior = 0;
  Object.keys(pontos).forEach(function (k) { if (pontos[k] > maior) { maior = pontos[k]; melhor = k; } });
  if (melhor) { r.categoria = melhor; r.motivo = 'achei: ' + motivos[melhor].slice(0, 3).join(', '); }
  return { categoria: r.categoria, motivo: r.motivo };
}

// ---- produtos da nota (aba ITENS NOTAS) ----
function gravarItens_(idNota, itens, lojaNome, data, usuario) {
  if (!itens || !itens.length) return;
  var aba = abaItens_();
  var linhas = itens.map(function (it, k) {
    return [idNota, k + 1, textoSeguro_(it.descricao), it.quantidade || '', textoSeguro_(it.unidade || ''),
      it.valorUnitario || '', it.valorTotal || '', lojaNome, data, usuario];
  });
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, CABECALHO_ITENS.length).setValues(linhas);
}

function removerItens_(idNota) {
  var aba = planilhaNotas_().getSheetByName(ABA_ITENS);
  if (!aba) return;
  var v = aba.getDataRange().getValues(), alvo = (idNota || '').toString().trim();
  // de baixo para cima, apagando blocos seguidos de uma vez
  for (var i = v.length - 1; i >= 1; i--) {
    if ((v[i][0] || '').toString().trim() !== alvo) continue;
    var fim = i;
    while (i - 1 >= 1 && (v[i - 1][0] || '').toString().trim() === alvo) i--;
    aba.deleteRows(i + 1, fim - i + 1);
  }
}

function itensDaNota_(idNota) {
  var aba = planilhaNotas_().getSheetByName(ABA_ITENS);
  if (!aba) return [];
  var alvo = (idNota || '').toString().trim();
  return aba.getDataRange().getValues().slice(1).filter(function (l) { return (l[0] || '').toString().trim() === alvo; })
    .map(function (l) { return { descricao: (l[2] || '').toString(), quantidade: Number(l[3]) || 0, unidade: (l[4] || '').toString(), valorUnitario: Number(l[5]) || 0, valorTotal: Number(l[6]) || 0 }; });
}

// Rode no editor para conferir se a leitura gratuita do Google funciona (pede as autorizações na 1ª vez).
// Para testar com uma nota de verdade, troque ID_FOTO_TESTE pelo ID de uma foto de comprovante no seu Drive.
function testarLeituraGoogle() {
  var ID_FOTO_TESTE = '';
  if (!servicoOcrOk_()) { Logger.log('❌ O serviço "Drive API" não está ligado. Cole o appsscript.json novo (ou ligue em Serviços › Drive API).'); return; }
  try {
    if (!ID_FOTO_TESTE) {
      var t = interpretarTextoNota_('SUPERMERCADO BOM PRECO LTDA\nCNPJ 00.000.000/0001-00\n25/11/2026 10:31\n001 7891234567890 DETERGENTE YPE 500ML 6 UN X 2,49 14,94\nTOTAL R$ 14,94', lerCategorias_());
      Logger.log('✔ Serviço do Drive ligado. Teste de interpretação: total ' + t.total + ' · data ' + t.data + ' · ' + t.itens.length + ' produto(s) · categoria ' + (t.categoria || '(nenhuma)'));
      Logger.log('Para testar o OCR de verdade, preencha ID_FOTO_TESTE com o ID de uma foto de nota no seu Drive.');
      return;
    }
    var blob = DriveApp.getFileById(ID_FOTO_TESTE).getBlob();
    var texto = textoDaImagem_(blob.getContentType(), Utilities.base64Encode(blob.getBytes()));
    Logger.log('Texto lido:\n' + texto);
    Logger.log(JSON.stringify(interpretarTextoNota_(texto, lerCategorias_()), null, 2));
  } catch (e) {
    Logger.log('❌ ' + e.message);
  }
}

function linhaDaNota_(v, id) {
  var alvo = (id || '').toString().trim();
  for (var i = 1; i < v.length; i++) if (v[i][N.ID] && v[i][N.ID].toString().trim() === alvo) return i;
  return -1;
}

function proximoId_(v) {
  var maior = 0;
  for (var i = 1; i < v.length; i++) {
    var m = /^NT-(\d+)$/.exec((v[i][N.ID] || '').toString().trim());
    if (m) maior = Math.max(maior, parseInt(m[1], 10));
  }
  return 'NT-' + ('0000' + (maior + 1)).slice(-5);
}

// Pasta do Drive dos comprovantes: criada sozinha ao lado da planilha (o ID fica nas Propriedades do script)
function pastaComprovantes_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PASTA_COMPROVANTES');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var mae;
  try { var pais = DriveApp.getFileById(PLANILHA_NOTAS).getParents(); mae = pais.hasNext() ? pais.next() : DriveApp.getRootFolder(); }
  catch (e2) { mae = DriveApp.getRootFolder(); }
  var pasta = mae.createFolder('COMPROVANTES - ' + planilhaNotas_().getName());
  props.setProperty('PASTA_COMPROVANTES', pasta.getId());
  return pasta;
}

function gravarArquivo_(arquivo, id, loja, data, fornecedor, ordem) {
  var mime = (arquivo.mime || '').toString().toLowerCase();
  if (!TIPOS_ARQUIVO[mime]) throw new Error('Envie uma foto (JPG, PNG) ou um PDF.');
  var bytes = Utilities.base64Decode((arquivo.base64 || '').toString().replace(/^data:[^,]*,/, ''));
  if (!bytes.length) throw new Error('O arquivo chegou vazio. Tente anexar de novo.');
  if (bytes.length > TAMANHO_MAX_BYTES) throw new Error('Arquivo muito grande (máx. 10 MB).');
  var nome = nomeArquivo_(id, fornecedor, loja, data, ordem) + TIPOS_ARQUIVO[mime];
  var file = pastaComprovantes_().createFile(Utilities.newBlob(bytes, mime, nome));
  return { id: file.getId(), url: file.getUrl() };
}

// Nome do comprovante no Drive: "NT-00012 - LOJA 28 - ATACADAO S.A. - 2026-11-27" (sem o fornecedor, se não houver);
// da 2ª foto em diante: "... - 2026-11-27 (2)"
function nomeArquivo_(id, fornecedor, loja, data, ordem) {
  var forn = (fornecedor || '').toString().replace(/[\\\/:*?"<>|#%{}~&]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().substring(0, 60);
  var dia = data instanceof Date ? Utilities.formatDate(data, Session.getScriptTimeZone(), 'yyyy-MM-dd') : '';
  return [id, 'LOJA ' + loja, forn, dia].filter(String).join(' - ') + (ordem > 0 ? ' (' + (ordem + 1) + ')' : '');
}

// Na edição: se o fornecedor, a loja ou a data mudaram, renomeia a foto que já está no Drive
function renomearArquivo_(arqId, id, fornecedor, loja, data, ordem) {
  if (!arqId) return;
  try {
    var file = DriveApp.getFileById(arqId);
    var ext = (/\.[a-z0-9]{2,5}$/i.exec(file.getName()) || [''])[0];
    var novo = nomeArquivo_(id, fornecedor, loja, data, ordem) + ext;
    if (file.getName() !== novo) file.setName(novo);
  } catch (e) { Logger.log('Não renomeei o comprovante ' + arqId + ': ' + e.message); }
}

// =====================================================================
// ACESSOS (só ADM) — tela "👥 Acessos"
// =====================================================================
function listarAcessos(token) {
  var s = sessaoDoToken_(token);
  if (!s.adm) throw new Error('Só o administrador vê esta tela.');
  var regras = lerRegras_();
  var login = lerLoginTabela_();
  var pessoas = [], vistos = {};
  for (var i = 1; i < login.length; i++) {
    if (!login[i][COL_LOGIN_USUARIO]) continue;
    var linha = { nome: login[i][COL_LOGIN_USUARIO].toString().trim(), senha: '', nomeExibir: (login[i][COL_LOGIN_NOME] || '').toString().trim(), nivel: login[i][COL_LOGIN_NIVEL], externo: false };
    var k = normalizarUsuario(linha.nome);
    if (vistos[k]) continue;
    vistos[k] = true;
    pessoas.push(pessoaParaTela_(linha, regras));
  }
  var id = idDesteProjeto_();
  lerExternos_().forEach(function (x) {
    var k = normalizarUsuario(x.usuario);
    if (vistos[k]) return; // mesmo login nas duas: vale o da LOGIN
    vistos[k] = true;
    var p = pessoaParaTela_({ nome: x.usuario, nomeExibir: x.nome, nivel: '', externo: true }, regras);
    p.externoLiberado = x.ativo && !!id && x.projetos.indexOf(id) !== -1;
    pessoas.push(p);
  });
  // na escolha de lojas do editor só entram as lojas ativas
  return { pessoas: pessoas, lojas: lerLojas_().filter(function (l) { return l.ativa; }).map(function (l) { return { numero: l.numero, nome: rotuloLoja_(l) }; }), token: gerarTokenSSO_(s.usuario) };
}

function pessoaParaTela_(linha, regras) {
  var d = direitoDe_(linha, regras);
  var r = regras[normalizarUsuario(linha.nome)];
  return {
    usuario: linha.nome, nome: linha.nomeExibir || '', externo: !!linha.externo, adm: d.adm,
    lojaLogin: linha.externo ? 0 : lojaDoLogin_(linha.nome, linha.nomeExibir),
    acesso: d.acesso, todasLojas: d.todasLojas, lojas: d.lojas, ve: d.ve, lanca: d.lanca, notas: d.notas, analise: d.analise, resumo: d.resumo, edita: d.edita, confere: d.confere,
    origem: d.origem, temRegra: !!r
  };
}

// regra = { lojas: 'TODAS' | [28, 30], ve: 'NENHUMA'|'MINHAS'|'LOJA', lanca: bool, analise: bool } · regra null = volta ao automático
function salvarAcesso(token, usuario, regra) {
  var s = sessaoDoToken_(token);
  if (!s.adm) throw new Error('Só o administrador altera acessos.');
  usuario = (usuario || '').toString().trim();
  if (!usuario) throw new Error('Usuário inválido.');
  var linhaLogin = buscarNaLogin_(usuario);
  var externo = null;
  if (!linhaLogin) lerExternos_().forEach(function (x) { if (normalizarUsuario(x.usuario) === normalizarUsuario(usuario)) externo = x; });
  if (!linhaLogin && !externo) throw new Error('Usuário não encontrado na aba LOGIN nem nos externos.');
  if (linhaLogin && lerNivel_(linhaLogin.nivel) === 0) throw new Error('ADM já vê tudo; não precisa de regra.');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = abaAcessos_();
    var regras = lerRegras_();
    var atual = regras[normalizarUsuario(usuario)];
    if (!regra) {
      if (atual) aba.deleteRow(atual.linha);
    } else {
      var ve = tituloLimpo_(regra.ve);
      if (['NENHUMA', 'MINHAS', 'LOJA'].indexOf(ve) === -1) throw new Error('Opção "vê" inválida.');
      var lojasTxt = regra.lojas === 'TODAS' ? 'TODAS' : (regra.lojas || []).map(Number).filter(function (n) { return n > 0; }).join(' ');
      if (ve !== 'NENHUMA' && !lojasTxt) throw new Error('Escolha pelo menos uma loja.');
      var nome = linhaLogin ? linhaLogin.nomeExibir : externo.nome;
      if (ve !== 'NENHUMA' && !regra.lanca && !regra.notas && !regra.analise && !regra.resumo) throw new Error('Marque pelo menos uma aba.');
      var valores = [[usuario, textoSeguro_(nome || ''), lojasTxt, ve, regra.lanca ? 'SIM' : 'NÃO', regra.analise ? 'SIM' : 'NÃO', new Date(), s.usuario,
        regra.notas ? 'SIM' : 'NÃO', regra.resumo ? 'SIM' : 'NÃO', regra.edita ? 'SIM' : 'NÃO', regra.confere ? 'SIM' : 'NÃO']];
      if (atual) aba.getRange(atual.linha, 1, 1, valores[0].length).setValues(valores);
      else aba.appendRow(valores[0]);
    }
  } finally {
    lock.releaseLock();
  }
  esquecerDireito_(usuario);
  return { sucesso: true };
}

// Só ADM: categorias e lojas
function salvarListas(token, listas) {
  var s = sessaoDoToken_(token);
  if (!s.adm) throw new Error('Só o administrador altera as listas.');
  var cats = (listas.categorias || []).map(function (c) { return limitar_(c, 80); }).filter(String);
  var vistas = {};
  var lojas = (listas.lojas || []).map(function (l) {
    var dig = limitar_(l.cnpj, 30).replace(/\D/g, '');
    if (dig && !cnpjValido_(dig)) throw new Error('CNPJ inválido na loja ' + (parseInt(l.numero, 10) || '') + ': ' + limitar_(l.cnpj, 30) + '. Confira os números.');
    return { numero: parseInt(l.numero, 10) || 0, nome: limitar_(l.nome, 80).toUpperCase(), ativa: l.ativa !== false, cnpj: dig ? formatarCnpj_(dig) : '' };
  }).filter(function (l) { if (l.numero <= 0 || vistas[l.numero]) return false; vistas[l.numero] = true; return true; });
  if (!cats.length) throw new Error('Deixe pelo menos uma categoria.');
  if (!lojas.length) throw new Error('Deixe pelo menos uma loja.');
  lerCategorias_(); lerLojas_(); // garante que as abas existem (antes da trava: lerLojas_ usa a mesma trava)
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var p = planilhaNotas_();
    var abaC = p.getSheetByName(ABA_CATEGORIAS), abaL = p.getSheetByName(ABA_LOJAS);
    if (abaC.getLastRow() > 1) abaC.getRange(2, 1, abaC.getLastRow() - 1, 1).clearContent();
    abaC.getRange(2, 1, cats.length, 1).setValues(cats.map(function (c) { return [textoSeguro_(c)]; }));
    if (abaL.getLastRow() > 1) abaL.getRange(2, 1, abaL.getLastRow() - 1, 4).clearContent();
    abaL.getRange(2, 1, lojas.length, 4).setValues(lojas.map(function (l) { return [l.numero, textoSeguro_(l.nome), l.ativa ? 'SIM' : 'NÃO', l.cnpj]; }));
  } finally {
    lock.releaseLock();
  }
  return { sucesso: true };
}

// =====================================================================
// FUNÇÕES PARA RODAR NO EDITOR
// =====================================================================
// Rode UMA vez depois de colar o código: cria as abas, a pasta dos comprovantes e pede as autorizações.
function prepararPortal() {
  abaNotas_(); abaAcessos_(); lerCategorias_(); lerLojas_();
  var pasta = pastaComprovantes_();
  Logger.log('✔ Abas prontas. Pasta dos comprovantes: ' + pasta.getUrl());
  Logger.log(PropertiesService.getScriptProperties().getProperty('SSO_CHAVE') ? '✔ SSO_CHAVE configurada.' : '⚠ Falta a propriedade SSO_CHAVE (a mesma dos outros portais).');
  Logger.log(idDesteProjeto_() ? '✔ ID desta implantação: ' + idDesteProjeto_() : '⚠ Preencha ID_IMPLANTACAO depois de publicar (para os externos).');
}

// Rode UMA vez depois de colar esta versão: procura o CNPJ do destinatário no texto já lido das notas antigas
// (coluna "TEXTO LIDO DO COMPROVANTE") e preenche "CNPJS NA NOTA (DESTINATÁRIO)", para a conferência da loja valer também para elas.
function preencherCnpjsDasNotas() {
  var aba = abaNotas_(), v = aba.getDataRange().getValues(), cats = lerCategorias_(), feitas = 0;
  var lojas = lerLojas_();
  for (var i = 1; i < v.length; i++) {
    if (v[i][N.CNPJS_DOC] || !v[i][N.TEXTO]) continue;
    var r = interpretarTextoNota_(String(v[i][N.TEXTO]), cats, new Date());
    if (!r.cnpjsDoc || !r.cnpjsDoc.length) continue;
    aba.getRange(i + 1, N.CNPJS_DOC + 1).setValue(r.cnpjsDoc.join(', '));
    var dest = lojaDestinoDaNota_(r.cnpjsDoc.join(', '), lojas);
    Logger.log(v[i][N.ID] + ': ' + r.cnpjsDoc.join(', ') + (dest ? ' → emitida para ' + dest.nome + (dest.numero === numeroDaLoja_(v[i][N.LOJA]) ? ' (confere)' : ' — LANÇADA EM ' + v[i][N.LOJA]) : ''));
    feitas++;
  }
  Logger.log('✔ ' + feitas + ' nota(s) atualizada(s).');
}

// Lista os externos e diz se cada um entra neste projeto e por quê
function conferirExternos() {
  var id = idDesteProjeto_();
  Logger.log('ID deste projeto: ' + (id || '(vazio — preencha ID_IMPLANTACAO)'));
  var login = lerLoginTabela_();
  CacheService.getScriptCache().remove('externos_v1');
  var regras = lerRegras_();
  lerExternos_().forEach(function (x) {
    var motivo;
    if (buscarNaLogin_(x.usuario, login)) motivo = 'usa o cadastro da aba LOGIN (mesmo login nas duas)';
    else if (!x.ativo) motivo = 'NÃO entra: desativado (coluna D)';
    else if (!id) motivo = 'NÃO entra: este projeto está sem ID_IMPLANTACAO';
    else if (x.projetos.indexOf(id) === -1) motivo = 'NÃO entra: o projeto não está na coluna G';
    else {
      var d = direitoDe_({ nome: x.usuario, nomeExibir: x.nome, nivel: '', externo: true }, regras);
      motivo = d.acesso ? 'entra · vê ' + d.ve + ' · lojas ' + (d.todasLojas ? 'TODAS' : d.lojas.join(' ')) : 'reconhecido, mas sem acesso definido pelo ADM na tela 👥 Acessos';
    }
    Logger.log(x.usuario + ' (' + (x.nome || 'sem nome') + '): ' + motivo);
  });
}

function gerarNovaChaveSSO() {
  Logger.log(Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
}

// =====================================================================
// AUXILIARES
// =====================================================================
function limitar_(t, max) { return (t === null || t === undefined ? '' : t).toString().replace(/\s+/g, ' ').trim().substring(0, max); }

// Impede que um texto vire fórmula na planilha
function textoSeguro_(t) { t = (t || '').toString(); return /^[=+\-@]/.test(t) ? "'" + t : t; }

function tituloLimpo_(texto) {
  return (texto === null || texto === undefined ? '' : texto).toString()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

function textoData_(x, fuso, formato) {
  if (x instanceof Date && !isNaN(x.getTime())) return Utilities.formatDate(x, fuso, formato);
  return (x || '').toString();
}

function dataIso_(x) {
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec((x || '').toString().trim());
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}

// 'yyyy-MM-dd' -> Date ao meio-dia (evita trocar de dia por causa do fuso)
function lerDataIso_(t) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((t || '').toString().trim());
  if (!m) return null;
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return isNaN(d.getTime()) || d.getFullYear() < 2000 ? null : d;
}

function normalizarUsuario(usuario) {
  return (usuario || '').toString().trim().toLowerCase().replace(/\s+/g, '');
}

// Só número puro vira nível; data ou texto = 999 (nunca parseInt direto: "01/10/2026" daria 1)
function lerNivel_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  var texto = (valor === null || valor === undefined) ? '' : valor.toString().trim();
  return /^\d+$/.test(texto) ? parseInt(texto, 10) : 999;
}

// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon) — padrão Meu Prata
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
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// =====================================================================
// LOGIN ÚNICO (SSO) — passe assinado com SSO_CHAVE (a mesma em todos os portais)
// =====================================================================
function getChaveSSO_() {
  var chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarHashSHA256_(texto) {
  if (!texto) return '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  return raw.map(function (b) { b = b < 0 ? b + 256 : b; return (b < 16 ? '0' : '') + b.toString(16); }).join('');
}

function pareceHash_(valor) { return /^[0-9a-f]{64}$/i.test(valor); }

// Célula com hash: compara o hash do digitado (digitar o próprio hash NÃO entra). Texto puro: compara o texto.
function senhaConfere_(senhaDigitada, senhaSalva) {
  var digitada = senhaDigitada ? senhaDigitada.toString().trim() : '';
  var salva = senhaSalva ? senhaSalva.toString().trim() : '';
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) return textosIguais_(gerarHashSHA256_(digitada), salva.toLowerCase());
  return textosIguais_(salva, digitada);
}

// Comparação em tempo constante
function textosIguais_(a, b) {
  a = (a || '').toString(); b = (b || '').toString();
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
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

// ---- Manter conectado (senha 1 vez por dia) ----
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
    var linha = buscarUsuario_(dados.u);
    if (!linha || marcaDaSenha_(linha.senha) !== dados.s) return { sucesso: false };
    return montarSessao_(linha);
  } catch (erro) {
    return { sucesso: false };
  }
}

// =====================================================================
// TROCA DE SENHA POR SOLICITAÇÃO (só usuários da aba LOGIN; aprovação na aba SOLICITACOES SENHA)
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
    aba.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['PENDENTE', 'APROVADO', 'RECUSADO', 'APLICADO'], true).setAllowInvalid(false).build());
  }
  return aba;
}

function agoraTexto_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss'); }

// O usuário vem do passe, não do navegador
function solicitarTrocaSenha(token, senhaAtual, novaSenha) {
  var usuario = token ? validarTokenSSO_(token) : null;
  if (!usuario) return { sucesso: false, mensagem: 'Sua sessão expirou. Saia e entre de novo.' };
  if (estaBloqueado_(usuario)) return { sucesso: false, mensagem: 'Muitas tentativas erradas. Aguarde 15 minutos.' };
  var linha = buscarNaLogin_(usuario);
  if (!linha) return { sucesso: false, mensagem: 'A troca de senha deste usuário é feita pelo administrador do Portal.' };
  if (!senhaConfere_(senhaAtual, linha.senha)) { registrarErroSenha_(usuario); return { sucesso: false, mensagem: 'A senha atual está incorreta.' }; }
  var nova = novaSenha ? novaSenha.toString().trim() : '';
  if (nova.length < 6) return { sucesso: false, mensagem: 'A nova senha precisa ter pelo menos 6 caracteres.' };
  if (senhaConfere_(nova, linha.senha)) return { sucesso: false, mensagem: 'A nova senha é igual à atual.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = abaSolicitacoesSenha_(true);
    var dados = aba.getDataRange().getValues();
    var busca = normalizarUsuario(linha.nome), novoHash = gerarHashSHA256_(nova);
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && tituloLimpo_(dados[i][3]) === 'PENDENTE') {
        aba.getRange(i + 1, 1, 1, 3).setValues([[agoraTexto_(), linha.nome, novoHash]]);
        return { sucesso: true, mensagem: 'Solicitação atualizada. A nova senha passa a valer depois de aprovada.' };
      }
    }
    aba.appendRow([agoraTexto_(), linha.nome, novoHash, 'PENDENTE', '']);
    return { sucesso: true, mensagem: 'Solicitação enviada. A nova senha passa a valer depois de aprovada.' };
  } finally {
    lock.releaseLock();
  }
}

function colunaDataTrocaSenha_(titulos) {
  for (var c = 0; c < titulos.length; c++) {
    if (c === COL_LOGIN_SENHA || c === COL_LOGIN_NIVEL || c === COL_LOGIN_USUARIO) continue;
    if (/ALTERA|TROCA|ATUALIZA/.test(tituloLimpo_(titulos[c]))) return c + 1;
  }
  return 0;
}

function aplicarTrocaAprovada_(usuario) {
  try {
    var aba = abaSolicitacoesSenha_(false);
    if (!aba) return;
    var dados = aba.getDataRange().getValues();
    var busca = normalizarUsuario(usuario), aprovadas = [];
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][1] && normalizarUsuario(dados[i][1]) === busca && tituloLimpo_(dados[i][3]) === 'APROVADO') aprovadas.push(i);
    }
    if (!aprovadas.length) return;
    var novoHash = (dados[aprovadas[aprovadas.length - 1]][2] || '').toString().trim();
    if (!pareceHash_(novoHash)) return;
    var abaLogin = planilhaLogin_().getSheetByName('LOGIN');
    if (!abaLogin) return;
    var login = abaLogin.getDataRange().getValues();
    for (var j = 1; j < login.length; j++) {
      if (login[j][COL_LOGIN_USUARIO] && normalizarUsuario(login[j][COL_LOGIN_USUARIO]) === busca) {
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

// =====================================================================
// FOTO DO USUÁRIO (mesma pasta de fotos do organograma)
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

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
    var nome = (nomeUsuario || '').toString().replace(/@.*$/, '').replace(/[._]/g, ' ');
    var id = acharFoto_(nome, fotos);
    if (!id) {
      var primeiro = normalizarNomeFoto_(nome).split(' ')[0];
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === primeiro; });
      if (primeiro && candidatas.length === 1) id = candidatas[0].id;
    }
    return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w96' : '';
  } catch (erro) {
    return '';
  }
}
