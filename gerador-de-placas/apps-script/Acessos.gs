// =====================================================================
// NÍVEL DE ACESSO (aba ACESSOS)
// Uma linha por usuário (o mesmo login do Portal Meu Prata) com o que ele pode fazer:
//   IMPRIMIR · OFERTAS (cadastrar/alterar/excluir) · DESCRIÇÕES (nomes das placas) · PRODUTOS (base do sistema)
//   MODELOS (importar/editar modelos de placa) · ACESSOS (mexer nesta tela/aba)
// Quem NÃO está na aba só pode imprimir e consultar.
// Enquanto ninguém tiver a permissão ACESSOS, vale a regra antiga (nível da aba LOGIN <= CONFIG.NIVEL_EDITAR
// e não é login de loja = pode tudo), para ninguém ficar trancado do lado de fora na primeira vez.
// =====================================================================
var PERMISSOES_ = ['imprimir', 'ofertas', 'descricoes', 'produtos', 'modelos', 'acessos'];
var NOMES_PERMISSOES_ = {
  imprimir: 'IMPRIMIR', ofertas: 'OFERTAS', descricoes: 'DESCRIÇÕES', produtos: 'PRODUTOS', modelos: 'MODELOS', acessos: 'ACESSOS'
};
// J = LOJA: vazio = automático (pelo número do login: "MEU PRATA 08") · "NÃO" = não é loja · "MEU PRATA 08" = é essa loja
var COL_ACESSO = { USUARIO: 0, PRIMEIRA_PERMISSAO: 1, ATUALIZADO: 7, POR: 8, LOJA: 9 }; // B..G = permissões
var TOTAL_COLUNAS_ACESSOS = 10;

function abaAcessos_(criar) {
  var ss = planilhaPlacas_();
  var aba = abaPorPrefixo_(ss, CONFIG.ABA_ACESSOS);
  if (!aba && criar) {
    aba = ss.insertSheet(CONFIG.ABA_ACESSOS);
    formatarAbaAcessos_(aba);
  }
  return aba;
}

function formatarAbaAcessos_(aba) {
  var cab = ['USUÁRIO'].concat(PERMISSOES_.map(function (p) { return NOMES_PERMISSOES_[p]; })).concat(['ATUALIZADO EM', 'ATUALIZADO POR', 'LOJA']);
  if (aba.getMaxColumns() < TOTAL_COLUNAS_ACESSOS) aba.insertColumnsAfter(aba.getMaxColumns(), TOTAL_COLUNAS_ACESSOS - aba.getMaxColumns());
  aba.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#A3241C')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  aba.setFrozenRows(1);
  aba.setRowHeight(1, 32);
  aba.setColumnWidth(1, 260);
  for (var c = 2; c <= 7; c++) aba.setColumnWidth(c, 105);
  aba.setColumnWidth(8, 140); aba.setColumnWidth(9, 180); aba.setColumnWidth(10, 150);
  aba.getRange(1, 10).setNote('Vazio = automático pelo login (MEU PRATA 08 é a loja 08). NÃO = não é loja. Ou a loja: MEU PRATA 08. Usuário de loja só imprime as ofertas da loja.');
  var linhas = Math.max(aba.getMaxRows() - 1, 200);
  if (aba.getMaxRows() < linhas + 1) aba.insertRowsAfter(aba.getMaxRows(), linhas + 1 - aba.getMaxRows());
  aba.getRange(2, 2, linhas, 6).insertCheckboxes().setHorizontalAlignment('center');
  aba.getRange(2, 1, linhas, 1).setNumberFormat('@');
  aba.getRange(2, 8, linhas, 2).setNumberFormat('@');
  aba.getRange(1, 1).setNote('Login do usuário, igual ao da aba LOGIN do Portal. Quem não estiver aqui só imprime.');
  aba.getRange(1, 7).setNote('Pode abrir a tela 🔐 Acessos e mudar as permissões dos outros.');
  aba.setTabColor('#A3241C');
}

// { 'thiago': { usuario, linha, imprimir, ofertas, ... } }
function lerAcessos_() {
  return memo_('acessos', lerAcessosDaAba_);
}
function lerAcessosDaAba_() {
  var mapa = {};
  var aba = abaAcessos_(false);
  if (!aba || aba.getLastRow() < 2) return mapa;
  var largura = Math.min(TOTAL_COLUNAS_ACESSOS, aba.getMaxColumns()); // aba criada antes da coluna LOJA
  aba.getRange(2, 1, aba.getLastRow() - 1, largura).getValues().forEach(function (l, i) {
    while (l.length < TOTAL_COLUNAS_ACESSOS) l.push('');
    var u = texto_(l[COL_ACESSO.USUARIO]);
    if (!u) return;
    var p = { usuario: u, linha: i + 2, atualizado: dataHoraTexto_(l[COL_ACESSO.ATUALIZADO]), por: texto_(l[COL_ACESSO.POR]), loja: texto_(l[COL_ACESSO.LOJA]).toUpperCase() };
    PERMISSOES_.forEach(function (nome, j) { p[nome] = marcado_(l[COL_ACESSO.PRIMEIRA_PERMISSAO + j]); });
    mapa[normalizarUsuario(u)] = p;
  });
  return mapa;
}

function marcado_(v) { return v === true || /^(TRUE|VERDADEIRO|SIM|S|X|1)$/i.test(texto_(v)); }

function existeAdministrador_(acessos) {
  return Object.keys(acessos).some(function (k) { return acessos[k].acessos; });
}

// O que o usuário pode fazer: { imprimir, ofertas, descricoes, produtos, modelos, acessos }
function permissoesDe_(usuario, acessos) {
  acessos = acessos || lerAcessos_();
  var p = acessos[normalizarUsuario(usuario.nome)];
  var resposta = {};
  if (p) {
    var deLoja = !!lojaDaLinhaAcesso_(p, usuario.nome);
    PERMISSOES_.forEach(function (n) { resposta[n] = !!p[n] && (!deLoja || n === 'imprimir'); }); // usuário de loja só imprime
    return resposta;
  }
  // ainda sem administrador na aba: regra antiga, pelo nível da aba LOGIN
  var tudo = !existeAdministrador_(acessos) && podeEditarPeloNivel_(usuario);
  PERMISSOES_.forEach(function (n) { resposta[n] = n === 'imprimir' ? true : tudo; });
  return resposta;
}

// Loja do usuário: a coluna LOJA da aba ACESSOS manda; vazia = pelo número do login ("MEU PRATA 08")
function lojaDoUsuario_(usuario) {
  var p = lerAcessos_()[normalizarUsuario(usuario.nome)];
  return p ? lojaDaLinhaAcesso_(p, usuario.nome) : lojaDoTexto_(usuario.nome);
}
function lojaDaLinhaAcesso_(p, nome) {
  var v = texto_(p.loja);
  if (/^N[AÃ]O/i.test(v)) return '';            // marcado como "não é loja"
  if (v) return lojaDoTexto_(v) || v.toUpperCase();
  return lojaDoTexto_(nome);
}

function podeEditarPeloNivel_(usuario) {
  var nome = String(usuario.nome || '').toLowerCase();
  if (nome.indexOf('meu prata') !== -1 || nome.indexOf('rede fruti') !== -1) return false;
  return lerNivel_(usuario.nivel) <= CONFIG.NIVEL_EDITAR;
}

var MENSAGENS_PERMISSAO_ = {
  imprimir: 'Seu usuário não tem permissão para imprimir placas.',
  ofertas: 'Seu usuário não tem permissão para cadastrar ofertas.',
  descricoes: 'Seu usuário não tem permissão para alterar os nomes dos produtos.',
  produtos: 'Seu usuário não tem permissão para atualizar a base de produtos.',
  modelos: 'Seu usuário não tem permissão para mexer nos modelos de placa.',
  acessos: 'Seu usuário não tem permissão para mudar os acessos.'
};

// Para em erro se o usuário não tiver a permissão (o portal esconde os botões, mas a conferência de verdade é aqui)
function exigir_(usuario, permissao) {
  if (!permissoesDe_(usuario)[permissao]) throw new Error(MENSAGENS_PERMISSAO_[permissao] + ' Peça para quem cuida dos acessos.');
}

// ---------------------------------------------------------------------
// TELA 🔐 ACESSOS
// ---------------------------------------------------------------------
function listarAcessos(token) {
  var usuario = usuarioDaSessao_(token);
  var acessos = lerAcessos_();
  // a primeira pessoa (quando ainda não há administrador) pode entrar para se cadastrar
  if (!permissoesDe_(usuario, acessos).acessos) throw new Error(MENSAGENS_PERMISSAO_.acessos);
  return listarAcessosInterno_(usuario);
}

// perms = { imprimir: true, ofertas: false, ... } · loja = '' (automático) | 'NÃO' | 'MEU PRATA 08'
function salvarAcesso(token, nomeUsuario, perms, loja) {
  var usuario = usuarioDaSessao_(token);
  return comTrava_(function () {
    var acessos = lerAcessos_();
    if (!permissoesDe_(usuario, acessos).acessos) return { sucesso: false, mensagem: MENSAGENS_PERMISSAO_.acessos };
    var alvo = buscarUsuarioLogin_(nomeUsuario);
    if (!alvo) return { sucesso: false, mensagem: 'Usuário "' + nomeUsuario + '" não existe na aba LOGIN do Portal.' };
    perms = perms || {};
    loja = texto_(loja).toUpperCase();
    if (/^N[AÃ]O/.test(loja)) loja = 'NÃO';
    else if (loja) {
      var certa = lojaDoTexto_(loja);
      if (!certa) return { sucesso: false, mensagem: 'Escreva a loja como no login, ex.: MEU PRATA 08 (ou deixe vazio = automático).' };
      loja = certa;
    }
    var vaiSerLoja = loja === 'NÃO' ? false : !!(loja || lojaDoTexto_(alvo.nome));
    if (vaiSerLoja) PERMISSOES_.forEach(function (n) { if (n !== 'imprimir') perms[n] = false; }); // loja só imprime

    // não deixar o sistema sem ninguém que consiga mexer nos acessos
    var chave = normalizarUsuario(alvo.nome);
    var outrosAdmins = Object.keys(acessos).some(function (k) { return k !== chave && acessos[k].acessos; });
    if (!perms.acessos && !outrosAdmins) {
      if (existeAdministrador_(acessos) || normalizarUsuario(usuario.nome) === chave) {
        return { sucesso: false, mensagem: 'Precisa ficar pelo menos uma pessoa com a permissão ACESSOS. Dê essa permissão a outra pessoa antes.' };
      }
    }

    var aba = abaAcessos_(true);
    var registro = [textoSeguro_(alvo.nome)].concat(PERMISSOES_.map(function (n) { return !!perms[n]; })).concat([agoraTexto_(), textoSeguro_(usuario.nome), loja]);
    if (aba.getMaxColumns() < TOTAL_COLUNAS_ACESSOS) aba.insertColumnsAfter(aba.getMaxColumns(), TOTAL_COLUNAS_ACESSOS - aba.getMaxColumns());
    if (!texto_(aba.getRange(1, COL_ACESSO.LOJA + 1).getValue())) aba.getRange(1, COL_ACESSO.LOJA + 1).setValue('LOJA');
    var linha = acessos[chave] ? acessos[chave].linha : Math.max(aba.getLastRow() + 1, 2);
    aba.getRange(linha, 1, 1, TOTAL_COLUNAS_ACESSOS).setValues([registro]);
    aba.getRange(linha, 2, 1, 6).insertCheckboxes();
    esquecer_('acessos');
    // a primeira pessoa cadastrada sem ninguém com ACESSOS: se não marcou ACESSOS para si, avisa
    SpreadsheetApp.flush();
    return { sucesso: true, dados: listarAcessosInterno_(usuario) };
  });
}

// Tira o usuário da aba: ele volta a só imprimir
function removerAcesso(token, nomeUsuario) {
  var usuario = usuarioDaSessao_(token);
  return comTrava_(function () {
    var acessos = lerAcessos_();
    if (!permissoesDe_(usuario, acessos).acessos) return { sucesso: false, mensagem: MENSAGENS_PERMISSAO_.acessos };
    var chave = normalizarUsuario(nomeUsuario);
    var p = acessos[chave];
    if (!p) return { sucesso: false, mensagem: 'Usuário não está na lista.' };
    var outrosAdmins = Object.keys(acessos).some(function (k) { return k !== chave && acessos[k].acessos; });
    if (p.acessos && !outrosAdmins) return { sucesso: false, mensagem: 'Esta é a única pessoa com a permissão ACESSOS. Dê essa permissão a outra pessoa antes.' };
    abaAcessos_(false).deleteRow(p.linha);
    esquecer_('acessos');
    SpreadsheetApp.flush();
    return { sucesso: true, dados: listarAcessosInterno_(usuario) };
  });
}

function listarAcessosInterno_(usuario) {
  var acessos = lerAcessos_();
  var lista = Object.keys(acessos).map(function (k) { return acessos[k]; }).sort(function (a, b) { return a.usuario.localeCompare(b.usuario); });
  var login = [];
  var abaLogin = planilhaLogin_().getSheetByName('LOGIN');
  if (abaLogin && abaLogin.getLastRow() > 1) {
    abaLogin.getRange(2, 1, abaLogin.getLastRow() - 1, 1).getValues().forEach(function (l) {
      var u = texto_(l[0]);
      if (u && !acessos[normalizarUsuario(u)]) login.push(u);
    });
  }
  login.sort();
  lista.forEach(function (a) { a.lojaAuto = lojaDoTexto_(a.usuario); a.lojaFinal = lojaDaLinhaAcesso_(a, a.usuario); });
  return { acessos: lista, lojas: lojasDoLogin_(), usuariosLogin: login, semAdministrador: !existeAdministrador_(acessos), eu: usuario.nome, permissoes: permissoesDe_(usuario, acessos) };
}
