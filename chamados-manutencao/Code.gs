/******************************************************************************
 * SISTEMA DE CHAMADOS DE MANUTENÇÃO — GRUPO MEU PRATA
 * Fase 1: estrutura da planilha, login, sessões, permissões, usuários,
 *         importação de logins (IMPORT_LOGINS), cadastros e parâmetros.
 *
 * Arquivos do projeto Apps Script:
 *   Code.gs   (este arquivo) · Seed.gs (dados iniciais) · Index.html (site)
 ******************************************************************************/

/**
 * AUTORIZAR ACESSOS — rode esta função uma vez (▶ Executar no editor, com o Code.gs aberto)
 * sempre que o Google disser "Você não tem permissão para chamar DriveApp…".
 * Ela usa rapidamente cada serviço (Drive, e-mail, planilha, mapas) para o Google pedir o "Permitir".
 * Precisa ser rodada pela conta dona da implantação (a mesma do "Executar como: Eu").
 */
function autorizarAcessos() {
  const pasta = DriveApp.getFolderById(String(cfg_('ID_PASTA_RAIZ_DRIVE', PASTA_FOTOS_PADRAO)));
  const fotosPerfil = String(cfg_('ID_PASTA_FOTOS_PERFIL', padrao_('ID_PASTA_FOTOS_PERFIL')) || '');
  // teste de GRAVAÇÃO: cria uma pasta de teste e manda para a lixeira (sem isso, as fotos não sobem)
  let gravacao;
  try {
    const teste = pasta.createFolder('_teste de autorização (pode apagar)');
    teste.setTrashed(true);
    gravacao = 'OK — o sistema consegue criar pastas e salvar fotos';
  } catch (e) {
    gravacao = 'FALTANDO — ' + e.message + '\n→ Rode de novo e, na tela do Google, marque TODAS as permissões ("Selecionar tudo"), principalmente a do Google Drive.';
  }
  const r = [
    'Drive (fotos dos chamados): ' + pasta.getName(),
    'Drive — gravar fotos: ' + gravacao,
    'Drive (fotos de perfil): ' + (fotosPerfil ? DriveApp.getFolderById(fotosPerfil).getName() : '—'),
    'Planilha: ' + SpreadsheetApp.getActiveSpreadsheet().getName(),
    'E-mails restantes hoje: ' + MailApp.getRemainingDailyQuota(),
    'Mapas: ' + (Maps.newGeocoder() ? 'ok' : '—')
  ];
  CacheService.getScriptCache().removeAll(['FOTOS_IDX', 'LOGO_OS']);
  r.push('Logo na ordem de serviço: ' + (logoDataUrl_() ? 'OK' : 'FALTANDO — confira o link URL_LOGO em Parâmetros'));
  try { _memo = {}; const pl = portalLinhas_(); r.push('Portal (logins): OK — ' + pl.length + ' usuário(s); ' + pl.filter(l => perfilDoPortal_(l)).length + ' com acesso a este sistema'); } catch (e) { r.push('Portal (logins): FALTANDO — ' + e.message); }
  r.push('Entrada direta pelo Portal (SSO_CHAVE): ' + (PropertiesService.getScriptProperties().getProperty('SSO_CHAVE') ? 'OK' : 'FALTANDO — copie a propriedade SSO_CHAVE do projeto do Portal para este projeto'));
  console.log('ACESSOS AUTORIZADOS\n' + r.join('\n'));
  // não abre caixa aqui: rodando pelo editor, a caixa aparece na aba da planilha e a execução fica esperando o OK
  return r;
}

/** Versão do menu da planilha: mostra o resultado numa caixa. */
function menuAutorizarAcessos() {
  const r = autorizarAcessos();
  SpreadsheetApp.getUi().alert('Acessos autorizados', r.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

const TZ = 'America/Sao_Paulo';
const APP_NOME = 'Chamados de Manutenção';
const PERFIS = ['LOJA', 'TECNICO', 'COORDENADOR', 'GERENTE_GERAL', 'ADMIN'];
const NIVEL = { LOJA: 1, TECNICO: 1, COORDENADOR: 2, GERENTE_GERAL: 3, ADMIN: 4 };
const GESTAO = ['COORDENADOR', 'GERENTE_GERAL', 'ADMIN'];
const DIRECAO = ['GERENTE_GERAL', 'ADMIN'];
const TODOS = PERFIS.slice();
/*
 * Perfil EXTERNO (usuários externos do Portal, aba USUARIOS EXTERNOS): APENAS CONSULTA.
 * Fica fora de PERFIS/TODOS de propósito — assim nenhuma ação que exige TODOS (ex.: abrir chamado) vale para ele —
 * e o api() só deixa passar as rotas desta lista (o resto é recusado no servidor, mesmo que alguém chame direto).
 * O ADMIN pode trocar o perfil de um externo aqui dentro (menos para ADMIN).
 */
const PERFIL_EXTERNO = 'EXTERNO';
const ORIGEM_EXTERNO = 'EXTERNO';
const ROTAS_CONSULTA = ['me', 'logout', 'homeResumo', 'pulso', 'processarFila', 'notificacoes', 'notificacaoLer', 'chamadosListar', 'chamadoDetalhe',
  'anexoImagem', 'anexosMiniaturas', 'calendario', 'mapa', 'ordemServico', 'equipamentoInfo', 'equipamentoFicha'];
const ABAS_ORIGEM_LOJAS = ['DADOS', 'Página1'];
const PASTA_FOTOS_PADRAO = '1Ij1AGY0jgBz3Whd7-JmaG_79BNgZQuu0';

/* ============================== ESTRUTURA ============================== */

const SCHEMA = {
  // ---- Cadastros
  USUARIOS: ['ID_USUARIO', 'LOGIN', 'NOME', 'EMAIL', 'TELEFONE', 'SENHA_HASH', 'SENHA_SALT', 'PERFIL', 'ID_EQUIPE', 'ID_TECNICO', 'ATIVO', 'TROCAR_SENHA', 'TENTATIVAS_FALHAS', 'BLOQUEADO_ATE', 'DATA_CADASTRO', 'DATA_INATIVACAO', 'ULTIMO_ACESSO', 'ORIGEM_CADASTRO', 'SENHA_CIFRADA', 'LOGIN_PORTAL'],
  USUARIO_LOJAS: ['ID_VINCULO', 'ID_USUARIO', 'ID_LOJA', 'ATIVO'],
  LOJAS: ['ID_LOJA', 'CODIGO_LOJA', 'NOME_LOJA', 'REGIAO', 'ENDERECO', 'CIDADE', 'UF', 'TELEFONE', 'RESPONSAVEL_NOME', 'RESPONSAVEL_EMAIL', 'RESPONSAVEL_TELEFONE', 'AUXILIAR_EMAIL', 'AUXILIAR_TELEFONE', 'IMAGEM_FACHADA_URL', 'ID_PASTA_DRIVE', 'STATUS', 'LATITUDE', 'LONGITUDE'],
  TECNICOS: ['ID_TECNICO', 'ID_USUARIO', 'ID_EQUIPE', 'ESPECIALIDADE', 'TIPO_VINCULO', 'ID_FORNECEDOR', 'REGIOES_ATENDIDAS', 'FOTO_URL', 'STATUS', 'FUNCAO_EQUIPE'],
  EQUIPAMENTOS: ['ID_EQUIPAMENTO', 'ID_LOJA', 'LOCAL', 'ID_CATEGORIA', 'ID_SUBCATEGORIA', 'TAG_PATRIMONIO', 'NOME_EQUIPAMENTO', 'MARCA', 'MODELO', 'NUMERO_SERIE', 'DATA_INSTALACAO', 'DATA_FIM_GARANTIA', 'ID_FORNECEDOR_GARANTIA', 'ID_CONTRATO', 'QR_CODE_URL', 'CRITICIDADE', 'STATUS',
    'DATA_AQUISICAO', 'VALOR_AQUISICAO', 'VIDA_UTIL_ANOS', 'DATA_PREVISTA_SUBSTITUICAO', 'DATA_BAIXA', 'MOTIVO_BAIXA', 'SUBSTITUIDO_POR', 'OBSERVACOES'],
  EQUIPES: ['ID_EQUIPE', 'NOME_EQUIPE', 'ID_LIDER', 'STATUS', 'TIPO_EQUIPE', 'VINCULO', 'ID_FORNECEDOR', 'ID_CONTRATO', 'HORAS_MES', 'ACUMULA_SALDO', 'VALOR_HORA_EXCEDENTE', 'DATA_INICIO_AGENDA'],
  AGENDA_ROTEIRO: ['ID_ROTEIRO', 'ID_EQUIPE', 'ORDEM', 'ID_LOJA', 'STATUS'],
  AUSENCIAS: ['ID_AUSENCIA', 'ID_EQUIPE', 'TIPO_AUSENCIA', 'DATA_INICIO', 'DATA_FIM', 'OBSERVACAO', 'REGISTRADO_POR', 'DATA_REGISTRO', 'STATUS'],
  CATEGORIAS: ['ID_CATEGORIA', 'NOME_CATEGORIA', 'STATUS', 'ID_EQUIPE_PADRAO', 'VIDA_UTIL_PADRAO_ANOS', 'VALOR_RESIDUAL_PCT'],
  SUBCATEGORIAS: ['ID_SUBCATEGORIA', 'ID_CATEGORIA', 'NOME_SUBCATEGORIA', 'STATUS'],
  FORNECEDORES: ['ID_FORNECEDOR', 'RAZAO_SOCIAL', 'CNPJ', 'CONTATO_NOME', 'TELEFONE', 'EMAIL', 'ESPECIALIDADE', 'STATUS', 'NOME_FANTASIA', 'TIPO_SERVICO', 'OBSERVACOES'],
  FORMAS_PAGAMENTO: ['ID_FORMA', 'NOME', 'STATUS'],
  MATERIAIS: ['ID_MATERIAL', 'CODIGO_INSUMO', 'DESCRICAO', 'UNIDADE_MEDIDA', 'VALOR_UNITARIO_REF', 'STATUS'],
  CONTRATOS: ['ID_CONTRATO', 'ID_FORNECEDOR', 'NUMERO_CONTRATO', 'OBJETO', 'ID_CATEGORIA', 'DATA_INICIO', 'DATA_VENCIMENTO', 'VALOR_MENSAL', 'ALERTA_VENCIMENTO_DIAS', 'ID_RESPONSAVEL', 'URL_CONTRATO', 'STATUS'],
  // ---- Operação
  CHAMADOS: ['ID_CHAMADO', 'DATA_HORA_ABERTURA', 'ORIGEM', 'ID_LOJA', 'ID_SOLICITANTE', 'ID_EQUIPAMENTO', 'LOCAL', 'ID_CATEGORIA', 'ID_SUBCATEGORIA', 'TIPO_MANUTENCAO', 'ID_PREVENTIVA', 'DESCRICAO', 'URGENCIA_LOJA', 'PRIORIDADE', 'CRITICIDADE', 'IMPACTO_OPERACIONAL', 'AREA_AFETADA', 'STATUS', 'MOTIVO_AGUARDANDO', 'ID_TECNICO', 'ID_EQUIPE', 'ID_COORDENADOR', 'PRAZO_ORIGINAL', 'PRAZO_VIGENTE', 'PRAZO_1O_ATENDIMENTO', 'SLA_PAUSADO_MIN', 'DATA_PROGRAMADA', 'HORA_PROGRAMADA', 'DATA_1O_ATENDIMENTO', 'DATA_INICIO', 'DATA_CONCLUSAO', 'DATA_CONFIRMACAO_LOJA', 'DIAGNOSTICO', 'CAUSA', 'SERVICO_REALIZADO', 'MOTIVO_CONCLUSAO', 'MOTIVO_CANCELAMENTO', 'SLA_1O_ATEND_CUMPRIDO', 'SLA_SOLUCAO_CUMPRIDO', 'REINCIDENTE', 'ID_CHAMADO_ORIGEM', 'CUSTO_TOTAL', 'ID_PASTA_DRIVE', 'OBSERVACOES', 'DATA_ULTIMA_ATUALIZACAO', 'ROTEAMENTO'],
  HISTORICO_CHAMADOS: ['ID_HISTORICO', 'ID_CHAMADO', 'ID_USUARIO', 'PERFIL_USUARIO', 'STATUS_ANTERIOR', 'STATUS_NOVO', 'OBSERVACAO', 'VISIVEL_LOJA', 'DATA_HORA'],
  HISTORICO_PRAZOS: ['ID_HIST_PRAZO', 'ID_CHAMADO', 'DATA_HORA', 'PRAZO_ANTERIOR', 'NOVO_PRAZO', 'ID_USUARIO', 'PERFIL_USUARIO', 'MOTIVO_JUSTIFICATIVA'],
  COMENTARIOS: ['ID_COMENTARIO', 'ID_CHAMADO', 'ID_USUARIO', 'TEXTO', 'VISIVEL_LOJA', 'DATA_HORA'],
  MANUTENCOES_PERIODICAS: ['ID_PREVENTIVA', 'ID_LOJA', 'ID_EQUIPAMENTO', 'ID_CHECKLIST', 'PERIODICIDADE', 'PERIODICIDADE_DIAS', 'ULTIMA_EXECUCAO', 'PROXIMA_EXECUCAO', 'ANTECEDENCIA_ALERTA_DIAS', 'ID_EQUIPE', 'ULTIMO_ID_CHAMADO', 'STATUS', 'ID_RESPONSAVEL'],
  CHECKLISTS: ['ID_CHECKLIST', 'TITULO', 'ID_CATEGORIA', 'ITENS_JSON', 'VERSAO', 'STATUS'],
  CHECKLIST_EXECUCOES: ['ID_EXECUCAO', 'ID_CHAMADO', 'ID_CHECKLIST', 'VERSAO', 'ITEM_ID', 'ITEM_DESCRICAO', 'RESPOSTA', 'VALOR_MEDIDO', 'OBSERVACAO', 'ID_ANEXO', 'ID_TECNICO', 'DATA_HORA'],
  NAO_CONFORMIDADES: ['ID_NC', 'ID_CHAMADO', 'ID_EXECUCAO', 'ITEM_FALHO', 'DESCRICAO_NC', 'ACAO_CORRETIVA_ID_CHAMADO', 'DATA_ABERTURA', 'DATA_FECHAMENTO', 'STATUS'],
  MATERIAIS_UTILIZADOS: ['ID_LANCAMENTO', 'ID_CHAMADO', 'ID_MATERIAL', 'QUANTIDADE', 'VALOR_UNITARIO', 'VALOR_TOTAL', 'ID_TECNICO', 'DATA_LANCAMENTO', 'FORMA_PAGAMENTO'],
  SERVICOS_TERCEIROS: ['ID_SERVICO', 'ID_CHAMADO', 'ID_FORNECEDOR', 'DESCRICAO', 'VALOR', 'NUMERO_NF', 'ID_ANEXO_NF', 'DATA_SERVICO', 'ID_APROVACAO'],
  APROVACOES_CUSTO: ['ID_APROVACAO', 'ID_CHAMADO', 'DESCRICAO', 'VALOR_ESTIMADO', 'SOLICITADO_POR', 'DATA_SOLICITACAO', 'NIVEL_NECESSARIO', 'STATUS', 'APROVADO_POR', 'DATA_DECISAO', 'JUSTIFICATIVA'],
  ANEXOS: ['ID_ANEXO', 'ID_CHAMADO', 'NOME_ARQUIVO', 'ID_DRIVE', 'URL_DRIVE', 'TIPO_ANEXO', 'ETAPA', 'VISIVEL_LOJA', 'ORIGEM', 'ID_LINK_UPLOAD', 'ENVIADO_POR', 'DATA_ENVIO', 'EXCLUIDO_POR', 'DATA_EXCLUSAO'],
  LINKS_UPLOAD: ['TOKEN', 'ID_CHAMADO', 'CRIADO_POR', 'DESTINATARIO_NOME', 'DESTINATARIO_EMAIL', 'ETAPA', 'EXPIRA_EM', 'MAX_ARQUIVOS', 'ARQUIVOS_ENVIADOS', 'STATUS', 'DATA_CRIACAO'],
  AVALIACOES: ['ID_AVALIACAO', 'ID_CHAMADO', 'NOTA_ESTRELAS', 'SOLUCAO_SATISFATORIA', 'COMENTARIO', 'AVALIADO_POR', 'DATA_AVALIACAO'],
  SUGESTOES: ['ID_SUGESTAO', 'ID_LOJA', 'ID_USUARIO', 'TITULO', 'DESCRICAO', 'STATUS', 'RESPOSTA', 'DATA_ENVIO'],
  // pedido do usuário (Fase 4): orçamentos (até 3), escolha do melhor prestador e pagamento de terceiros
  PAGAMENTOS_TERCEIROS: ['ID_PAGAMENTO', 'ID_CHAMADO', 'ID_LOJA', 'ID_FORNECEDOR', 'PRESTADOR', 'SERVICO', 'VALOR', 'PRAZO_EXECUCAO_DIAS', 'DATA_PAGAMENTO', 'STATUS', 'ESCOLHIDO', 'MOTIVO_ESCOLHA', 'ID_APROVACAO', 'NUMERO_NF', 'DATA_PAGO', 'PAGO_POR', 'OBSERVACAO', 'CRIADO_POR', 'DATA_REGISTRO', 'FORMA_PAGAMENTO', 'CONFIRMADO_TECNICO', 'DATA_CONFIRMACAO_TECNICO'],
  HORAS_CONTRATO: ['ID_HORA', 'ID_EQUIPE', 'ID_CHAMADO', 'MES', 'HORAS', 'INICIO', 'FIM', 'DATA_REGISTRO'],
  HISTORICO_PAGAMENTOS: ['ID_HIST_PAG', 'ID_PAGAMENTO', 'ID_CHAMADO', 'DATA_HORA', 'STATUS_ANTERIOR', 'STATUS_NOVO', 'ID_USUARIO', 'PERFIL_USUARIO', 'MOTIVO'],
  ETAPAS_CHAMADO: ['ID_ETAPA', 'ID_CHAMADO', 'NUMERO', 'ID_CATEGORIA_ANTERIOR', 'ID_CATEGORIA', 'DESCRICAO', 'ID_TECNICO_ANTERIOR', 'ID_TECNICO', 'ID_EQUIPE', 'STATUS_ANTERIOR', 'REGISTRADO_POR', 'DATA_REGISTRO'],
  RECLAMACOES: ['ID_RECLAMACAO', 'ID_CHAMADO', 'ID_LOJA', 'ID_USUARIO', 'DESCRICAO', 'STATUS', 'RESPOSTA', 'RESPONDIDO_POR', 'DATA_REGISTRO', 'DATA_RESPOSTA'],
  // ---- Sistema
  NOTIFICACOES: ['ID_NOTIFICACAO', 'ID_CHAMADO', 'ID_USUARIO', 'TIPO', 'TITULO', 'MENSAGEM', 'DATA_HORA', 'LIDA', 'DATA_LEITURA', 'CANAL', 'ENVIADO_EMAIL'],
  LOG_AUDITORIA: ['ID_LOG', 'DATA_HORA', 'ID_USUARIO', 'PERFIL', 'MODULO', 'ACAO', 'CAMPO_ALTERADO', 'VALOR_ANTERIOR', 'VALOR_NOVO', 'ID_REGISTRO', 'OBSERVACAO'],
  FONTES_DADOS: ['ID_FONTE', 'DESCRICAO', 'TIPO', 'LINK_VALOR', 'ATIVO'],
  CONFIGURACOES: ['CHAVE', 'VALOR', 'DESCRICAO'],
  JANELAS_MANUTENCAO: ['ID_JANELA', 'ID_LOJA', 'ID_CATEGORIA', 'TIPO', 'DIA_SEMANA', 'HORA_INICIO', 'HORA_FIM', 'PERMITE_EXCECAO'],
  REINCIDENCIAS_LOG: ['ID_REINCIDENCIA', 'ID_EQUIPAMENTO', 'ID_CHAMADO_ATUAL', 'ID_CHAMADO_ANTERIOR', 'DIAS_DECORRIDOS', 'DATA_ALERTA'],
  SESSIONS: ['TOKEN_SESSAO', 'ID_USUARIO', 'CRIADO_EM', 'EXPIRA_EM', 'ULTIMA_ATIVIDADE'],
  SLA_MATRIZ: ['ID_SLA', 'ID_CATEGORIA', 'PRIORIDADE', 'HORAS_1O_ATENDIMENTO', 'HORAS_SOLUCAO', 'TIPO_CONTAGEM', 'ATIVO'],
  FERIADOS: ['ID_FERIADO', 'DATA', 'DESCRICAO', 'ABRANGENCIA', 'UF', 'CIDADE'],
  IMPORT_LOGINS: ['LOGIN_LOJA', 'SENHA_LOJA', 'EMAIL_GERENTE', 'TEL_GERENTE', 'EMAIL_AUXILIAR', 'TEL_AUXILIAR', '',
    'LOGIN_TECNICO', 'SENHA_TECNICO', '', 'LOGIN_COORDENADOR', 'SENHA_COORDENADOR', '',
    'LOGIN_GERENTE_GERAL', 'SENHA_GERENTE_GERAL', '', 'LOGIN_ADMIN', 'SENHA_ADMIN']
};

/** Prefixo e coluna de ID de cada aba (para gerar IDs). */
const IDS = {
  USUARIOS: ['USR', 'ID_USUARIO'], USUARIO_LOJAS: ['VIN', 'ID_VINCULO'], LOJAS: ['LOJ', 'ID_LOJA'],
  TECNICOS: ['TEC', 'ID_TECNICO'], EQUIPAMENTOS: ['EQ', 'ID_EQUIPAMENTO'], EQUIPES: ['EQP', 'ID_EQUIPE'],
  CATEGORIAS: ['CAT', 'ID_CATEGORIA'], SUBCATEGORIAS: ['SUB', 'ID_SUBCATEGORIA'], FORNECEDORES: ['FOR', 'ID_FORNECEDOR'],
  MATERIAIS: ['MAT', 'ID_MATERIAL'], CONTRATOS: ['CTR', 'ID_CONTRATO'], MANUTENCOES_PERIODICAS: ['PRV', 'ID_PREVENTIVA'],
  CHECKLISTS: ['CKL', 'ID_CHECKLIST'], JANELAS_MANUTENCAO: ['JAN', 'ID_JANELA'], SLA_MATRIZ: ['SLA', 'ID_SLA'],
  FERIADOS: ['FER', 'ID_FERIADO'], LOG_AUDITORIA: ['LOG', 'ID_LOG'], NOTIFICACOES: ['NOT', 'ID_NOTIFICACAO'],
  FONTES_DADOS: ['FON', 'ID_FONTE'], HISTORICO_CHAMADOS: ['HIS', 'ID_HISTORICO'], HISTORICO_PRAZOS: ['HPR', 'ID_HIST_PRAZO'],
  COMENTARIOS: ['COM', 'ID_COMENTARIO'], ANEXOS: ['ANX', 'ID_ANEXO'], AVALIACOES: ['AVA', 'ID_AVALIACAO'],
  REINCIDENCIAS_LOG: ['REI', 'ID_REINCIDENCIA'], CHECKLIST_EXECUCOES: ['EXE', 'ID_EXECUCAO'], NAO_CONFORMIDADES: ['NC', 'ID_NC'],
  MATERIAIS_UTILIZADOS: ['MU', 'ID_LANCAMENTO'], SERVICOS_TERCEIROS: ['SRV', 'ID_SERVICO'], APROVACOES_CUSTO: ['APR', 'ID_APROVACAO'],
  PAGAMENTOS_TERCEIROS: ['PAG', 'ID_PAGAMENTO'], FORMAS_PAGAMENTO: ['FPG', 'ID_FORMA'], HISTORICO_PAGAMENTOS: ['HPG', 'ID_HIST_PAG'], HORAS_CONTRATO: ['HRC', 'ID_HORA'], AGENDA_ROTEIRO: ['ROT', 'ID_ROTEIRO'], AUSENCIAS: ['AUS', 'ID_AUSENCIA'], ETAPAS_CHAMADO: ['ETP', 'ID_ETAPA']
};

const ABAS_OCULTAS = ['SESSIONS'];

// IMPORT_LOGINS é lida por posição (índice 0 = coluna A). G, J, M e P ficam vazias como separadores.
const IMPORT_NCOLS = 18;
const IMPORT_BLOCOS = [
  { perfil: 'LOJA', login: 0, senha: 1 },
  { perfil: 'TECNICO', login: 7, senha: 8 },
  { perfil: 'COORDENADOR', login: 10, senha: 11 },
  { perfil: 'GERENTE_GERAL', login: 13, senha: 14 },
  { perfil: 'ADMIN', login: 16, senha: 17 }
];

/* ============================== MENU NA PLANILHA ============================== */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('⚙ Sistema de Chamados')
    .addItem('1. Instalar / atualizar estrutura', 'menuInstalar')
    .addItem('2. Criar primeiro ADMIN', 'menuCriarAdmin')
    .addItem('3. Sincronizar lojas e usuários agora', 'menuSincronizar')
    .addItem('4. Instalar rotinas automáticas', 'menuInstalarGatilhos')
    .addSeparator()
    .addItem('Autorizar acessos (Drive, e-mail, mapas)', 'menuAutorizarAcessos')
    .addItem('Conferir dados com a cópia de segurança', 'menuConferirCopia')
    .addToUi();
}

/**
 * Compara esta planilha com a cópia de segurança (só leitura: não altera nada em nenhuma das duas).
 * Para cada aba da cópia: a aba ainda existe? as colunas antigas continuam? há menos linhas? quantas células mudaram?
 */
function menuConferirCopia() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Conferir com a cópia de segurança', 'Cole o link (ou o ID) da planilha que é a cópia de segurança:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const m = String(r.getResponseText()).match(/[-\w]{25,}/);
  if (!m) { ui.alert('Não reconheci o link da planilha.'); return; }
  const linhas = conferirComCopia_(m[0]);
  console.log(linhas.join('\n'));
  ui.alert('Conferência com a cópia', linhas.join('\n').slice(0, 3500), ui.ButtonSet.OK);
}

function conferirComCopia_(idCopia) {
  const copia = SpreadsheetApp.openById(idCopia), atual = SpreadsheetApp.getActiveSpreadsheet();
  const ler = sh => { const n = sh.getLastRow(), c = sh.getLastColumn(); return n && c ? sh.getRange(1, 1, n, c).getDisplayValues() : []; };
  const cheia = r => r.some(v => v !== '');
  const problemas = [], normais = [];
  copia.getSheets().forEach(shC => {
    const nome = shC.getName(), shA = atual.getSheetByName(nome);
    if (!shA) { problemas.push('✘ ' + nome + ': a aba NÃO existe mais'); return; }
    const c = ler(shC), a = ler(shA);
    if (!c.length) { normais.push('✔ ' + nome + ': vazia na cópia'); return; }
    const hC = c[0].map(x => String(x).trim()), hA = (a[0] || []).map(x => String(x).trim());
    const faltam = hC.filter(h => h && hA.indexOf(h) < 0);
    const lC = c.slice(1).filter(cheia), lA = a.slice(1).filter(cheia);
    let dif = 0;
    const n = Math.min(lC.length, lA.length);
    hC.forEach((h, i) => { if (!h) return; const j = hA.indexOf(h); if (j < 0) return; for (let k = 0; k < n; k++) if (String(lC[k][i]) !== String(lA[k][j] === undefined ? '' : lA[k][j])) dif++; });
    const novas = hA.filter(h => h && hC.indexOf(h) < 0);
    const txt = nome + ': ' + lC.length + ' → ' + lA.length + ' linha(s)' + (novas.length ? ', +' + novas.length + ' coluna(s) nova(s)' : '') + (dif ? ', ' + dif + ' célula(s) com valor diferente' : '');
    if (faltam.length) problemas.push('✘ ' + txt + ' — COLUNA(S) SUMIRAM: ' + faltam.join(', '));
    else if (lA.length < lC.length) problemas.push('✘ ' + txt + ' — TEM MENOS LINHAS que a cópia');
    else normais.push((dif ? '• ' : '✔ ') + txt);
  });
  return [problemas.length ? problemas.length + ' PONTO(S) PARA OLHAR:' : 'Nenhuma aba perdeu linhas ou colunas.'].concat(problemas, ['', 'Demais abas (• = houve alteração de valores, normal com o sistema em uso):'], normais);
}

function menuInstalar() {
  const ui = SpreadsheetApp.getUi();
  const log = setupEstrutura_();
  ui.alert('Estrutura instalada', log.join('\n') || 'Nada a alterar: estrutura já estava completa.', ui.ButtonSet.OK);
}

/** Mesmo que "1. Instalar / atualizar estrutura", para rodar direto pelo editor (resultado no Registro de execução). */
function instalarAtualizarEstrutura() {
  _memo = {};
  const log = setupEstrutura_();
  console.log(log.join('\n') || 'Nada a alterar: estrutura já estava completa.');
  return log;
}

function menuCriarAdmin() {
  const ui = SpreadsheetApp.getUi();
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('USUARIOS')) {
    ui.alert('Rode primeiro o item 1 (Instalar / atualizar estrutura).'); return;
  }
  const existe = table_('USUARIOS').some(u => u.PERFIL === 'ADMIN' && u.ATIVO === 'SIM');
  if (existe) {
    const r = ui.alert('Já existe um ADMIN ativo', 'Deseja criar outro ADMIN mesmo assim?', ui.ButtonSet.YES_NO);
    if (r !== ui.Button.YES) return;
  }
  const pedir = (titulo, msg) => {
    const r = ui.prompt(titulo, msg, ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) throw new Error('Cancelado.');
    return r.getResponseText().trim();
  };
  try {
    const nome = pedir('Primeiro ADMIN (1/4)', 'Nome completo:');
    const login = pedir('Primeiro ADMIN (2/4)', 'Login (ex.: seu e-mail):').toLowerCase();
    const email = pedir('Primeiro ADMIN (3/4)', 'E-mail:');
    const senha = pedir('Primeiro ADMIN (4/4)', 'Senha temporária (mín. 6 caracteres). Você trocará no primeiro acesso:');
    if (!nome || !login || !email) throw new Error('Nome, login e e-mail são obrigatórios.');
    if (!senhaValida_(senha)) throw new Error('Senha fraca: use no mínimo 6 caracteres.');
    if (usuarioPorLogin_(login)) throw new Error('Já existe um usuário com esse login.');
    const salt = Utilities.getUuid();
    const id = newId_('USUARIOS');
    insert_('USUARIOS', {
      ID_USUARIO: id, LOGIN: login, NOME: nome, EMAIL: email, SENHA_SALT: salt, SENHA_HASH: hash_(salt, senha),
      PERFIL: 'ADMIN', ATIVO: 'SIM', TROCAR_SENHA: 'SIM', TENTATIVAS_FALHAS: 0, DATA_CADASTRO: new Date(), ORIGEM_CADASTRO: 'MANUAL'
    });
    audit_(null, 'USUARIOS', 'CRIAR_ADMIN_INICIAL', '', '', login, id, 'Criado pelo menu da planilha');
    ui.alert('ADMIN criado', 'Login: ' + login + '\nAgora publique o site (Implantar > Nova implantação > App da Web).', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Não criado', e.message, ui.ButtonSet.OK);
  }
}

function menuSincronizar() {
  const r = executarSync_();
  SpreadsheetApp.getUi().alert('Sincronização', r, SpreadsheetApp.getUi().ButtonSet.OK);
}

function menuInstalarGatilhos() {
  const nomes = ['rotinaSincronizar', 'rotinaLimpeza', 'aoEditarPlanilha', 'fecharAutomatico', 'verificarSLA', 'resumoDiario', 'gerarPreventivas', 'alertarContratos', 'rotinaPagamentos'];
  ScriptApp.getProjectTriggers().forEach(t => { if (nomes.includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('rotinaSincronizar').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('aoEditarPlanilha').forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet()).onEdit().create();
  ScriptApp.newTrigger('verificarSLA').timeBased().everyMinutes(30).create();
  ScriptApp.newTrigger('rotinaLimpeza').timeBased().everyDays(1).atHour(3).inTimezone(TZ).create();
  ScriptApp.newTrigger('fecharAutomatico').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
  ScriptApp.newTrigger('resumoDiario').timeBased().everyDays(1).atHour(7).nearMinute(30).inTimezone(TZ).create();
  ScriptApp.newTrigger('gerarPreventivas').timeBased().everyDays(1).atHour(5).inTimezone(TZ).create();
  ScriptApp.newTrigger('alertarContratos').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  ScriptApp.newTrigger('rotinaPagamentos').timeBased().everyDays(1).atHour(12).inTimezone(TZ).create();
  SpreadsheetApp.getUi().alert('Rotinas instaladas:\n• Sincronização de lojas e usuários a cada edição nas abas IMPORT_LOGINS / DADOS e a cada 10 minutos\n• Alertas de prazo (SLA) a cada 30 minutos\n• Preventivas: abertura automática às 05h\n• Fechamento automático de chamados às 06h\n• Contratos e garantias a vencer: aviso às 07h\n• Pagamentos programados: confirmação às 12h\n• Resumo do dia por e-mail às 07h30\n• Limpeza diária às 03h');
}

/* ============================== INSTALAÇÃO ============================== */

function setupEstrutura_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  const log = [];
  Object.keys(SCHEMA).forEach(name => {
    const headers = SCHEMA[name];
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      log.push('Aba criada: ' + name);
    } else if (name === 'IMPORT_LOGINS') {
      // Cabeçalho vazio ou do layout antigo (LOGIN_EQUIPE em H) → grava o layout atual; dados não são tocados
      const h1 = sh.getRange(1, 1, 1, IMPORT_NCOLS).getDisplayValues()[0];
      if (h1.every(h => !h) || h1[7] === 'LOGIN_EQUIPE') {
        sh.getRange(1, 1, 1, IMPORT_NCOLS).setValues([headers]);
        log.push('IMPORT_LOGINS: cabeçalho atualizado');
      }
    } else {
      const lastCol = Math.max(sh.getLastColumn(), 1);
      const atuais = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
      if (atuais.every(h => !h)) {
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      } else {
        const faltam = headers.filter(h => h && atuais.indexOf(h) < 0);
        if (faltam.length) {
          sh.getRange(1, lastCol + 1, 1, faltam.length).setValues([faltam]);
          log.push(name + ': colunas adicionadas ' + faltam.join(', '));
        }
      }
    }
    formatarAba_(sh, name);
    invalidate_(name);
    delete _memo['__h_' + name];
  });
  const seed = seedSeVazio_();
  if (seed.length) log.push('Dados iniciais: ' + seed.join(', '));
  const pg = ajustePagamentosV2_();
  if (pg) log.push(pg);
  const tu = ajusteTecnicoUnico_();
  if (tu) log.push(tu);
  const escopo = ajustesEscopo_();
  if (escopo.length) log.push(escopo.join('\n'));
  const cfg = garantirConfiguracoes_();
  if (cfg) log.push(cfg + ' configurações padrão gravadas');
  log.push(sincronizarLojas_());
  // códigos repetidos (linhas coladas à mão) e acessos do Portal
  ['USUARIOS', 'USUARIO_LOJAS', 'TECNICOS', 'LOJAS'].forEach(a => { const d = corrigirIdsDuplicados_(a); if (d.length) log.push(a + ': códigos repetidos corrigidos — ' + d.join('; ')); });
  try { log.push(sincronizarPortal_()); } catch (e) { log.push('Portal: não sincronizado (' + e.message + ')'); }
  return log;
}

function formatarAba_(sh, name) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, lastCol).setFontWeight('bold').setBackground('#1F3A5F').setFontColor('#FFFFFF');
  if (!sh.getFilter() && name !== 'IMPORT_LOGINS') {
    try { sh.getRange(1, 1, sh.getMaxRows(), lastCol).createFilter(); } catch (e) { /* filtro opcional */ }
  }
  const prots = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  if (!prots.length) {
    const p = sh.protect().setDescription('Sistema de Chamados — edite pelo site');
    const me = Session.getEffectiveUser();
    p.addEditor(me);
    const outros = p.getEditors().filter(u => u.getEmail() !== me.getEmail());
    if (outros.length) p.removeEditors(outros);
    if (p.canDomainEdit()) p.setDomainEdit(false);
  }
  if (ABAS_OCULTAS.indexOf(name) >= 0 && !sh.isSheetHidden()) sh.hideSheet();
  if (name === 'IMPORT_LOGINS') {
    [7, 10, 13, 16].forEach(c => { sh.setColumnWidth(c, 24); sh.getRange(1, c, sh.getMaxRows(), 1).setBackground('#D9D9D9'); });
  }
}

function garantirConfiguracoes_() {
  const existentes = {};
  table_('CONFIGURACOES').forEach(r => existentes[r.CHAVE] = true);
  const novas = CONFIG_PADRAO.filter(c => !existentes[c[0]]).map(c => ({ CHAVE: c[0], VALOR: c[1], DESCRICAO: c[2] }));
  if (novas.length) insertMany_('CONFIGURACOES', novas);
  return novas.length;
}

const CONFIG_PADRAO = [
  ['NOME_EMPRESA', 'Grupo Meu Prata', 'Nome exibido no sistema e nos e-mails'],
  ['URL_LOGO', 'https://assets.zyrosite.com/cdn-cgi/image/format=auto,w=768,fit=crop/A3QEzL24VrhovZWw/logo-colorida-dOqlRrGy4rUyV32P.png', 'Link da imagem do logo'],
  ['URL_MASCOTE', 'https://drive.google.com/file/d/1HWB28t0fo-9uF91zHACVNs20h51x_h-T/view', 'Imagem do mascote (link direto ou do Drive, compartilhado com "qualquer pessoa com o link")'],
  ['ID_PASTA_FOTOS_PERFIL', '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6', 'Pasta do Drive com as fotos de perfil (arquivo com o nome da pessoa, ex.: thomas.jpg)'],
  ['URL_FAVICON','https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png', 'Ícone da aba do navegador (PNG)'],
  ['EMAIL_REMETENTE_NOME', 'Manutenção Meu Prata', 'Nome do remetente dos e-mails'],
  ['WEBAPP_URL', '', 'Link do site publicado (cole aqui a URL /exec após publicar)'],
  ['ID_PASTA_RAIZ_DRIVE', PASTA_FOTOS_PADRAO, 'Pasta "01. FOTOS DOS CHAMADOS" no Drive'],
  ['COORDENADOR_VE_TODAS_LOJAS', 'SIM', 'Coordenador enxerga todas as lojas'],
  ['SLA_TIPO_CONTAGEM', 'UTEIS', 'UTEIS ou CORRIDAS (EMERGENCIA sempre CORRIDAS)'],
  ['HORARIO_PADRAO_SEG_SAB', '07:00-21:00', 'Funcionamento padrão seg–sáb para lojas sem janela cadastrada'],
  ['HORARIO_PADRAO_DOM', '07:00-14:00', 'Funcionamento padrão aos domingos para lojas sem janela cadastrada'],
  ['RESUMO_DIAS', 'SEG,TER,QUA,QUI,SEX,SAB', 'Dias em que o resumo do dia é enviado por e-mail às 07h30 (feriados nacionais são pulados)'],
  ['SLA_ALERTA_PCT', 0.7, 'Percentual do prazo que dispara o alerta amarelo'],
  ['HORAS_TRIAGEM_MAX', 4, 'Horas sem triagem até valer a urgência informada pela loja'],
  ['DIAS_FECHAMENTO_AUTO', 3, 'Dias em CONCLUIDO sem resposta da loja até fechar sozinho'],
  ['DIAS_REABERTURA_MAX', 30, 'Dias após o fechamento em que ainda é possível reabrir'],
  ['REINCIDENCIA_DIAS', 90, 'Janela do aviso de reincidência na abertura'],
  ['REINCIDENCIA_RETRABALHO_DIAS', 30, 'Janela para marcar um chamado como retrabalho'],
  ['AGENDA_HORA_CORTE', 12, 'Equipe com agenda: chamado aberto antes desta hora (0 a 23) no dia da visita entra na visita do mesmo dia'],
  ['AGENDA_HORA_VISITA', 8, 'Equipe com agenda: hora (0 a 23) que aparece na data programada automaticamente'],
  ['DEPRECIACAO_METODO', 'LINEAR', 'Método de depreciação dos equipamentos (LINEAR: valor cai por igual a cada ano da vida útil)'],
  ['DEPRECIACAO_VIDA_UTIL_ANOS', 10, 'Vida útil padrão (anos) quando nem o equipamento nem a categoria informam'],
  ['DEPRECIACAO_RESIDUAL_PCT', 10, 'Valor residual padrão (% do valor de aquisição) quando a categoria não informa'],
  ['MENU_PERSONALIZADO', '', 'Ordem, nomes e itens ocultos do menu lateral (edite em Parâmetros → Menu lateral)'],
  ['PORTAL_PLANILHA_ID', '13vEMWYvJKSSylhoUSYg7KLf_bi-DQMw8ruRq7cdbJ-Y', 'Planilha do Portal Meu Prata (aba LOGIN): lojas, diretoria e admin entram com o login e a senha do Portal'],
  ['PORTAL_ABA_LOGIN', 'LOGIN', 'Nome da aba de logins na planilha do Portal'],
  ['PORTAL_NIVEL_ADMIN', 0, 'Nível (coluna E do Portal) que vira ADMIN aqui'],
  ['PORTAL_GERENTES_GERAIS', 'waldeir', 'Usuários do Portal que viram GERENTE GERAL aqui (separados por vírgula; vale o primeiro nome)'],
  ['PORTAL_NIVEL_LOJA', 7, 'Hierarquia do Portal (coluna E da aba LOGIN) que identifica o login de loja'],
  ['PORTAL_COORDENADORES', 'felipe,driely', 'Usuários do Portal que viram COORDENADOR aqui (separados por vírgula; vale o primeiro nome)'],
  ['TECNICO_STATUS_VISIVEIS', 'PROGRAMADO,EM_EXECUCAO,AGUARDANDO,CONCLUIDO,FECHADO', 'Situações em que o chamado aparece para o técnico (separadas por vírgula; TODOS = qualquer situação). Antes disso o chamado ainda está com a coordenação'],
  ['TECNICO_SO_TRIADOS', 'SIM', 'SIM = chamado encaminhado automaticamente (equipe padrão ou agenda) só aparece para o técnico depois da triagem da coordenação (prioridade oficial definida). NAO = aparece assim que é aberto'],
  ['FUNCOES_TECNICO', 'LÍDER,AJUDANTE', 'Funções do técnico dentro da equipe (separadas por vírgula; a 1ª é a de quem lidera)'],
  ['ALCADA_COORDENADOR', 1000, 'R$ — até este valor o Coordenador aprova; acima, o Gerente Geral'],
  ['UPLOAD_VALIDADE_DIAS', 30, 'Validade máxima do link externo de fotos'],
  ['UPLOAD_MAX_ARQUIVOS', 20, 'Máximo de arquivos por link externo'],
  ['UPLOAD_EMAILS_EXTRAS', '', 'E-mails extras que recebem o link de fotos (separados por vírgula)'],
  ['SESSAO_HORAS', 12, 'Duração da sessão sem uso (horas)'],
  ['LOGIN_MAX_TENTATIVAS', 5, 'Erros de senha até bloquear'],
  ['LOGIN_BLOQUEIO_MIN', 15, 'Minutos de bloqueio após erros'],
  ['IMPORT_SYNC_MINUTOS', 60, 'Intervalo da sincronização com a IMPORT_LOGINS'],
  ['AUXILIAR_PRIMEIRO_ACESSO_HORAS', 72, 'Validade do link de primeiro acesso'],
  ['MOTIVOS_AGUARDANDO', 'PECA,FORNECEDOR,APROVACAO_CUSTO,ACESSO_LOJA,RETORNO_LOJA,CONDICAO_CLIMATICA,OUTRO', 'Motivos de pausa'],
  ['MOTIVOS_AGUARDANDO_PAUSA_SLA', 'PECA,FORNECEDOR,APROVACAO_CUSTO', 'Motivos que pausam o SLA'],
  ['MOTIVOS_CANCELAMENTO', 'DUPLICADO,ABERTO_POR_ENGANO,RESOLVIDO_PELA_LOJA,FORA_DO_ESCOPO,OUTRO', 'Motivos de cancelamento'],
  ['PESOS_NOTA_TECNICO', '0.35,0.25,0.25,0.15', 'Pesos: prazo, reincidência, nota da loja, volume'],
  ['USO_CELULAS_ALERTA_PCT', 0.6, 'Uso da planilha que dispara aviso ao Admin'],
  ['EMAIL_LIMITE_DIARIO', 90, 'Teto de e-mails por dia (Gmail comum = 100/dia)']
];

/* ============================== BANCO DE DADOS ============================== */

let _memo = {};

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Aba não encontrada: ' + name + '. Rode "Instalar / atualizar estrutura".');
  return sh;
}

/** Cabeçalho da aba (lido uma vez por execução). */
function headers_(name) {
  const k = '__h_' + name;
  if (_memo[k]) return _memo[k];
  const sh = sheet_(name);
  return (_memo[k] = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim()));
}

/**
 * Cadastros que mudam pouco ficam em cache (CacheService, 10 min) para o site não reler a aba a cada clique.
 * Toda gravação pelo sistema e toda edição manual na planilha (gatilho aoEditarPlanilha) trocam a
 * "versão" da tabela, e o cache antigo deixa de ser usado na hora.
 */
const TABELAS_CACHE = ['CONFIGURACOES', 'USUARIOS', 'USUARIO_LOJAS', 'LOJAS', 'TECNICOS', 'EQUIPES', 'CATEGORIAS', 'SUBCATEGORIAS',
  'EQUIPAMENTOS', 'SLA_MATRIZ', 'FERIADOS', 'FORNECEDORES', 'MATERIAIS', 'CHECKLISTS', 'CONTRATOS', 'JANELAS_MANUTENCAO',
  // operacionais: são lidas em quase toda tela e mudam só quando alguém grava (aí a versão troca na hora)
  'CHAMADOS', 'HISTORICO_CHAMADOS', 'HISTORICO_PRAZOS', 'COMENTARIOS', 'ANEXOS', 'LINKS_UPLOAD', 'AVALIACOES', 'NOTIFICACOES',
  'MANUTENCOES_PERIODICAS', 'CHECKLIST_EXECUCOES', 'NAO_CONFORMIDADES', 'MATERIAIS_UTILIZADOS', 'APROVACOES_CUSTO', 'PAGAMENTOS_TERCEIROS'];
const CACHE_TABELA_SEG = 600;

function versaoTabela_(name) {
  const c = CacheService.getScriptCache();
  let v = c.get('TV_' + name);
  if (!v) { v = String(Date.now()); c.put('TV_' + name, v, 21600); }
  return v;
}

function lerCacheGrande_(k) {
  const c = CacheService.getScriptCache();
  const cab = c.get(k);
  if (!cab) return null;
  let txt = cab;
  const m = cab.match(/^PARTES:(\d+)$/);
  if (m) {
    const ks = Array.from({ length: Number(m[1]) }, (_, i) => k + '_' + i);
    const partes = c.getAll(ks);
    if (ks.some(x => partes[x] === undefined)) return null;
    txt = ks.map(x => partes[x]).join('');
  }
  return JSON.parse(txt, (key, val) => (val && typeof val === 'object' && '__d' in val) ? new Date(val.__d) : val);
}

function gravarCacheGrande_(k, obj) {
  const txt = JSON.stringify(obj, function (key, val) { const raw = this[key]; return raw instanceof Date ? { __d: raw.getTime() } : val; });
  if (txt.length > 2700000) return; // grande demais: lê direto da planilha
  const c = CacheService.getScriptCache();
  if (txt.length < 95000) { c.put(k, txt, CACHE_TABELA_SEG); return; }
  const n = Math.ceil(txt.length / 90000), o = {};
  for (let i = 0; i < n; i++) o[k + '_' + i] = txt.slice(i * 90000, (i + 1) * 90000);
  c.putAll(o, CACHE_TABELA_SEG);
  c.put(k, 'PARTES:' + n, CACHE_TABELA_SEG);
}

/** Lê a aba inteira como lista de objetos, mapeando pelo cabeçalho. */
function table_(name) {
  if (_memo[name]) return _memo[name];
  const emCache = TABELAS_CACHE.indexOf(name) >= 0;
  let chave = '';
  if (emCache) {
    try {
      chave = 'T_' + name + '_' + versaoTabela_(name);
      const c = lerCacheGrande_(chave);
      // formato compacto {h: cabeçalho, l: linhas em lista} → volta a ser lista de objetos
      if (c && c.h && c.l) return (_memo[name] = c.l.map(l => { const o = { _row: l[0] }; c.h.forEach((k, i) => o[k] = l[i + 1]); return o; }));
    } catch (e) { chave = ''; }
  }
  const v = sheet_(name).getDataRange().getValues();
  const h = v[0].map(x => String(x).trim());
  const rows = [];
  for (let i = 1; i < v.length; i++) {
    const o = { _row: i + 1 };
    let vazio = true;
    h.forEach((k, c) => {
      if (!k) return;
      o[k] = v[i][c];
      if (v[i][c] !== '' && v[i][c] !== null) vazio = false;
    });
    if (!vazio) rows.push(o);
  }
  if (chave) {
    try {
      const hc = h.filter(Boolean);
      gravarCacheGrande_(chave, { h: hc, l: rows.map(o => [o._row].concat(hc.map(k => o[k] === '' ? '' : o[k]))) });
    } catch (e) { /* cache é opcional */ }
  }
  _memo[name] = rows;
  return rows;
}

function invalidate_(name) {
  delete _memo[name];
  if (TABELAS_CACHE.indexOf(name) >= 0) {
    try { CacheService.getScriptCache().put('TV_' + name, String(Date.now()) + '_' + Math.floor(Math.random() * 1e6), 21600); } catch (e) { /* opcional */ }
  }
}

function findBy_(name, key, val) {
  return table_(name).find(r => String(r[key]) === String(val)) || null;
}

function insert_(name, rec) {
  const h = headers_(name);
  const bad = Object.keys(rec).filter(k => h.indexOf(k) < 0);
  if (bad.length) throw new Error('Colunas inexistentes em ' + name + ': ' + bad.join(', '));
  sheet_(name).appendRow(h.map(k => (k && k in rec) ? rec[k] : ''));
  invalidate_(name);
  return rec;
}

function insertMany_(name, recs) {
  if (!recs.length) return;
  const sh = sheet_(name);
  const h = headers_(name);
  const rows = recs.map(rec => h.map(k => (k && k in rec) ? rec[k] : ''));
  // trava curta: duas gravações ao mesmo tempo não podem escolher a mesma "próxima linha"
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
  } finally {
    lock.releaseLock();
  }
  invalidate_(name);
}

/** Atualiza um registro pelo valor da chave. Grava auditoria campo a campo (exceto se silent). */
function update_(name, key, val, changes, user, silent) {
  const audits = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(name);
    const h = headers_(name);
    const kc = h.indexOf(key);
    if (kc < 0) throw new Error('Coluna chave não encontrada: ' + key);
    // Localiza a linha só pela coluna-chave (não relê a aba inteira: fica rápido mesmo com milhares de linhas)
    const idx = linhaDaChave_(sh, kc, val) - 1;
    if (idx < 1) throw new Error('Registro não encontrado: ' + val);
    const row = sh.getRange(idx + 1, 1, 1, h.length).getValues()[0];
    Object.keys(changes).forEach(f => {
      const c = h.indexOf(f);
      if (c < 0) throw new Error('Coluna inexistente em ' + name + ': ' + f);
      if (!igual_(row[c], changes[f])) {
        const sensivel = /^SENHA_/.test(f);
        audits.push([f, sensivel ? '(oculto)' : row[c], sensivel ? '(alterado)' : changes[f]]);
        row[c] = changes[f];
      }
    });
    if (audits.length) sh.getRange(idx + 1, 1, 1, h.length).setValues([row]);
  } finally {
    lock.releaseLock();
  }
  invalidate_(name);
  if (!silent) audits.filter(a => a[0] !== 'DATA_ULTIMA_ATUALIZACAO').forEach(a => audit_(user, name, 'ALTERAR', a[0], a[1], a[2], val));
  return audits.length;
}

/** Número da linha (1 = cabeçalho) onde a coluna-chave tem exatamente o valor; 0 se não achar. */
function linhaDaChave_(sh, kc, val) {
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const col = sh.getRange(2, kc + 1, n - 1, 1);
  const alvo = String(val);
  if (col.createTextFinder) {
    const achados = col.createTextFinder(alvo).matchEntireCell(true).matchCase(true).findAll();
    for (const c of achados) { if (String(c.getValue()) === alvo) return c.getRow(); }
    return 0;
  }
  const v = col.getValues();
  for (let i = 0; i < v.length; i++) if (String(v[i][0]) === alvo) return i + 2;
  return 0;
}

function deleteRow_(name, key, val) {
  const sh = sheet_(name);
  const v = sh.getDataRange().getValues();
  const kc = v[0].map(x => String(x).trim()).indexOf(key);
  const idx = v.findIndex((r, i) => i > 0 && String(r[kc]) === String(val));
  if (idx < 0) throw new Error('Registro não encontrado.');
  sh.deleteRow(idx + 1);
  invalidate_(name);
}

/** Apaga todas as linhas em que a coluna tem o valor (de baixo para cima). Devolve quantas apagou. */
function deleteWhere_(name, col, val) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let n = 0;
  try {
    const sh = sheet_(name);
    const v = sh.getDataRange().getValues();
    const kc = v[0].map(x => String(x).trim()).indexOf(col);
    if (kc < 0) return 0;
    for (let i = v.length - 1; i > 0; i--) if (String(v[i][kc]) === String(val)) { sh.deleteRow(i + 1); n++; }
  } finally {
    lock.releaseLock();
  }
  if (n) invalidate_(name);
  return n;
}

function igual_(a, b) {
  if (a instanceof Date || b instanceof Date) {
    const ta = a instanceof Date ? a.getTime() : (a ? new Date(a).getTime() : '');
    const tb = b instanceof Date ? b.getTime() : (b ? new Date(b).getTime() : '');
    return ta === tb;
  }
  return String(a === null || a === undefined ? '' : a) === String(b === null || b === undefined ? '' : b);
}

/** Gera o próximo ID da aba (ex.: LOJ-000027). Contador em Script Properties, com trava. */
function newId_(name) { return newIds_(name, 1)[0]; }

/**
 * Corrige códigos repetidos numa aba (ex.: dois usuários com USR-000012): a 1ª linha fica com o código,
 * as seguintes ganham um código novo. Grava direto pela linha, porque pelo código acharia a linha errada.
 * Devolve a lista "código antigo → novo (linha N)".
 */
function corrigirIdsDuplicados_(name) {
  const col = IDS[name][1];
  delete _memo[name];
  const vistos = {}, troca = [];
  table_(name).forEach(r => {
    const id = String(r[col] || '').trim();
    if (!id) return;
    if (vistos[id]) troca.push(r); else vistos[id] = true;
  });
  if (!troca.length) return [];
  const novos = newIds_(name, troca.length);
  const c = headers_(name).indexOf(col) + 1;
  const out = troca.map((r, i) => {
    sheet_(name).getRange(r._row, c).setValue(novos[i]);
    audit_(null, name, 'CORRIGIR_CODIGO', col, r[col], novos[i], novos[i], 'Código repetido na linha ' + r._row);
    return r[col] + ' → ' + novos[i] + ' (linha ' + r._row + ')';
  });
  invalidate_(name);
  return out;
}

/** Reserva vários IDs de uma vez (uma trava só): usado em notificações e fotos. */
function newIds_(name, qtd) {
  const def = IDS[name];
  if (!def) throw new Error('Aba sem padrão de ID: ' + name);
  const prefix = def[0], col = def[1];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const k = 'SEQ_' + prefix;
    let n = Number(props.getProperty(k) || 0);
    const re = new RegExp('^' + prefix + '-(\\d+)$');
    // confere sempre o maior código que já está na aba: linhas coladas ou importadas à mão
    // não podem fazer o contador repetir um código existente
    const sh = sheet_(name), ci = headers_(name).indexOf(col) + 1, ult = sh.getLastRow();
    if (ci > 0 && ult > 1) sh.getRange(2, ci, ult - 1, 1).getValues().forEach(v => {
      const m = String(v[0] || '').match(re);
      if (m) n = Math.max(n, Number(m[1]));
    });
    const ids = [];
    for (let i = 0; i < qtd; i++) { n++; ids.push(prefix + '-' + String(n).padStart(6, '0')); }
    props.setProperty(k, String(n));
    return ids;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Chamadas ao Drive: repete só o que é falha passageira (excesso de pedidos, tempo esgotado).
 * Falta de autorização e pasta inexistente/sem acesso NÃO são repetidas: viram mensagem clara do que fazer.
 */
function comRetry_(fn, tentativas) {
  tentativas = tentativas || 4;
  for (let i = 1; ; i++) {
    try { return fn(); } catch (e) {
      const msg = String(e && e.message || e);
      if (/permiss|permission|autoriza|authoriz|scopes?/i.test(msg)) {
        throw new Error('O sistema ainda não tem autorização para usar o Google Drive. A conta dona do sistema precisa abrir o editor do Apps Script, ' +
          'deixar o Code.gs aberto, clicar em ▶ Executar (função autorizarAcessos) e aceitar. (Google: ' + msg.slice(0, 160) + ')');
      }
      if (/not found|não (foi possível )?encontr|no item with|item com o id/i.test(msg)) {
        throw new Error('A pasta de fotos do Drive não foi encontrada ou a conta dona do sistema não tem acesso a ela. ' +
          'Confira o parâmetro ID_PASTA_RAIZ_DRIVE. (Google: ' + msg.slice(0, 160) + ')');
      }
      const passageiro = /acesso negado: driveapp|access denied: driveapp|rate|limit|too many|muitas|timed out|tempo esgotado|service error|erro de servi|backend|internal|interno/i.test(msg);
      if (!passageiro) throw new Error('Erro do Google Drive: ' + msg);
      if (i >= tentativas) throw new Error('O Google Drive está ocupado agora. Tente de novo em alguns segundos. (Google: ' + msg.slice(0, 160) + ')');
      Utilities.sleep(400 * i * i);
    }
  }
}

function cfg_(k, def) {
  const r = findBy_('CONFIGURACOES', 'CHAVE', k);
  return (r && r.VALOR !== '' && r.VALOR !== null) ? r.VALOR : def;
}

/** Valor padrão de um parâmetro (CONFIG_PADRAO), para quando a aba ainda não tem a chave. */
function padrao_(k) {
  const c = CONFIG_PADRAO.find(x => x[0] === k);
  return c ? c[1] : '';
}

/** Marca que os dados operacionais mudaram: o site das pessoas conectadas se atualiza sozinho. */
function marcarAlteracao_() {
  try { CacheService.getScriptCache().put('VER_DADOS', String(Date.now()), 21600); } catch (e) { /* opcional */ }
}

function str_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'dd/MM/yyyy HH:mm');
  return v === null || v === undefined ? '' : String(v);
}

/** Converte Datas em texto ISO e remove campos internos/sensíveis antes de enviar ao navegador. */
function limpar_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, TZ, "yyyy-MM-dd'T'HH:mm:ss");
  if (Array.isArray(x)) return x.map(limpar_);
  if (x && typeof x === 'object') {
    const o = {};
    Object.keys(x).forEach(k => {
      if (k.charAt(0) === '_' || k === 'SENHA_HASH' || k === 'SENHA_SALT' || k === 'SENHA_CIFRADA' || k === 'TOKEN_SESSAO') return;
      o[k] = limpar_(x[k]);
    });
    return o;
  }
  return x;
}

/**
 * Auditoria: durante uma ação do site as linhas ficam num lote e são gravadas de uma vez no fim
 * (gravarAuditoria_, chamado pelo api()). Fora do site (menu, rotinas) grava na hora.
 */
let _auditLote = null;
function audit_(user, modulo, acao, campo, ant, novo, idReg, obs) {
  const rec = {
    DATA_HORA: new Date(), ID_USUARIO: user ? user.ID_USUARIO : 'SISTEMA', PERFIL: user ? user.PERFIL : 'SISTEMA',
    MODULO: modulo, ACAO: acao, CAMPO_ALTERADO: campo || '', VALOR_ANTERIOR: str_(ant), VALOR_NOVO: str_(novo),
    ID_REGISTRO: idReg || '', OBSERVACAO: obs || ''
  };
  if (_auditLote) { _auditLote.push(rec); return; }
  try { rec.ID_LOG = newId_('LOG_AUDITORIA'); insert_('LOG_AUDITORIA', rec); } catch (e) { console.error('audit_', e); }
}

function gravarAuditoria_() {
  const lote = _auditLote;
  _auditLote = null;
  if (!lote || !lote.length) return;
  try {
    const ids = newIds_('LOG_AUDITORIA', lote.length);
    lote.forEach((r, i) => r.ID_LOG = ids[i]);
    insertMany_('LOG_AUDITORIA', lote);
  } catch (e) { console.error('gravarAuditoria_', e); }
}

/* ============================== SITE (WEB APP) ============================== */

function doGet(e) {
  const t = HtmlService.createTemplateFromFile('Index');
  const q = (e && e.parameter) || {};
  const limpo = s => String(s || '').replace(/[^\w-]/g, '').slice(0, 64);
  // "/" vira "\/" (mesmo valor em JS): o Google corta linhas de script que tenham "//" dentro de texto
  const js = o => JSON.stringify(o).replace(/\//g, '\\/').replace(/</g, '\\u003c');
  // veio do Portal com ?token=…: entra direto (o passe vira uma sessão daqui)
  const sso = q.token && !q.upload && !q.ce && !q.pa ? entrarPeloPortal_(String(q.token).slice(0, 2000)) : null;
  t.params = js({ pa: limpo(q.pa), upload: limpo(q.upload), ch: limpo(q.ch), eq: limpo(q.eq), ce: limpo(q.ce), sso: sso });
  t.appNome = String(cfg_('NOME_EMPRESA', 'Grupo Meu Prata')) + ' · ' + APP_NOME;
  t.imagens = js({ logo: urlImagem_(cfg_('URL_LOGO', padrao_('URL_LOGO'))), mascote: urlImagem_(cfg_('URL_MASCOTE', padrao_('URL_MASCOTE'))) });
  const saida = t.evaluate()
    .setTitle(APP_NOME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // permite abrir o site dentro de outras páginas (iframe)
  const fav = String(cfg_('URL_FAVICON', padrao_('URL_FAVICON')) || '');
  if (fav) { try { saida.setFaviconUrl(fav); } catch (err) { console.error('favicon', err); } }
  return saida;
}

/** Converte link de arquivo do Drive em link de imagem exibível; outros links passam como estão. */
function urlImagem_(url) {
  url = String(url || '').trim();
  const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] : url;
}

const ROTAS_PUBLICAS = {
  login: apiLogin_, solicitarCodigo: apiSolicitarCodigo_, redefinirSenha: apiRedefinirSenha_,
  primeiroAcessoInfo: apiPrimeiroAcessoInfo_, primeiroAcessoDefinir: apiPrimeiroAcessoDefinir_
};

const ROTAS = {
  me: apiMe_, logout: apiLogout_, trocarSenha: apiTrocarSenha_, homeResumo: apiHomeResumo_, fotoPerfil: apiFotoPerfil_, processarFila: apiProcessarFila_,
  cadastroDef: apiCadastroDef_, cadastrosResumo: apiCadastrosResumo_, cadastroListar: apiCadastroListar_, cadastroSalvar: apiCadastroSalvar_, cadastroInativar: apiCadastroInativar_,
  usuariosListar: apiUsuariosListar_, usuarioSalvar: apiUsuarioSalvar_, usuarioResetSenha: apiUsuarioResetSenha_,
  usuarioReenviarConvite: apiUsuarioReenviarConvite_, usuarioVerSenha: apiUsuarioVerSenha_, menuSalvar: apiMenuSalvar_, pendenciasImportacao: apiPendencias_, sincronizarAgora: apiSincronizarAgora_,
  configListar: apiConfigListar_, configSalvar: apiConfigSalvar_, auditoriaListar: apiAuditoriaListar_
};

/** Porta única chamada pelo site: api(acao, token, dados). */
function api(acao, token, dados) {
  _memo = {};
  _auditLote = [];
  _filaEmail = true;
  try {
    dados = dados || {};
    const publicas = Object.assign({}, ROTAS_PUBLICAS, rotasPublicasFase2_());
    const rotas = Object.assign({}, ROTAS, rotasFase2_(), rotasFase3_(), rotasFase4_(), rotasEquipes_(), rotasPortal_());
    if (publicas[acao]) return { ok: true, data: limpar_(publicas[acao](dados)) };
    if (!rotas[acao]) throw new Error('Ação desconhecida.');
    const user = sessao_(token);
    if (user.PERFIL === PERFIL_EXTERNO && ROTAS_CONSULTA.indexOf(acao) < 0) {
      audit_(user, 'SEGURANCA', 'ACESSO_NEGADO', '', '', acao, '', 'Externo: acesso só de consulta');
      throw new Error('Seu acesso é só de consulta.');
    }
    return { ok: true, data: limpar_(rotas[acao](user, dados)) };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e) };
  } finally {
    gravarAuditoria_();
    _filaEmail = false;
  }
}

/* ---------- Fila de e-mails ----------
 * Nas ações do site, os e-mails de aviso vão para uma fila e a tela responde na hora.
 * O próprio site pede o envio da fila logo em seguida (rota processarFila); as rotinas de
 * 10 e 30 minutos também esvaziam a fila, então nada fica para trás se a pessoa fechar o navegador.
 */
let _filaEmail = false;
function enfileirarEmail_(to, assunto, html) {
  if (!_filaEmail) return enviarEmail_(to, assunto, html);
  const v = JSON.stringify({ to: to, assunto: assunto, html: html });
  if (v.length > 8500) return enviarEmail_(to, assunto, html);
  PropertiesService.getScriptProperties().setProperty('MAILQ_' + Date.now() + '_' + Math.floor(Math.random() * 1e6), v);
  return true;
}

function enviarFilaEmails_() {
  const cache = CacheService.getScriptCache();
  if (cache.get('MAILQ_ENVIANDO')) return 0;
  cache.put('MAILQ_ENVIANDO', '1', 120);
  let n = 0;
  try {
    const props = PropertiesService.getScriptProperties();
    const todas = props.getProperties();
    Object.keys(todas).filter(k => k.indexOf('MAILQ_') === 0 && k !== 'MAILQ_ENVIANDO').sort().forEach(k => {
      props.deleteProperty(k);
      try { const m = JSON.parse(todas[k]); if (enviarEmail_(m.to, m.assunto, m.html)) n++; } catch (e) { console.error('fila de e-mail', e); }
    });
  } finally {
    cache.remove('MAILQ_ENVIANDO');
  }
  return n;
}

function apiProcessarFila_() { return { enviados: enviarFilaEmails_() }; }

/* ============================== AUTENTICAÇÃO ============================== */

function hash_(salt, senha) {
  let v = String(salt) + '|' + String(senha);
  for (let i = 0; i < 500; i++) {
    v = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v, Utilities.Charset.UTF_8));
  }
  return v;
}

function digitalSenha_(login, senha) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'fp|' + login + '|' + senha, Utilities.Charset.UTF_8));
}

function senhaValida_(s) { return typeof s === 'string' && s.length >= 6; }

/* ---------- Senha guardada também cifrada (só o ADMIN pode ver; a chave fica nas propriedades do script) ---------- */

function chaveSenhas_() {
  const props = PropertiesService.getScriptProperties();
  let k = props.getProperty('CHAVE_SENHAS');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('CHAVE_SENHAS', k); }
  return k;
}

function fluxoCifra_(iv, n) {
  const chave = chaveSenhas_(), out = [];
  for (let b = 0; out.length < n; b++) Utilities.computeHmacSha256Signature(iv + '|' + b, chave).forEach(x => out.push(x & 255));
  return out;
}

function cifrar_(texto) {
  const iv = Utilities.getUuid().replace(/-/g, '');
  const bytes = Array.from(unescape(encodeURIComponent(String(texto))), c => c.charCodeAt(0));
  const f = fluxoCifra_(iv, bytes.length);
  return iv + '.' + Utilities.base64Encode(bytes.map((b, i) => b ^ f[i]));
}

function decifrar_(cifrado) {
  const k = String(cifrado || '').indexOf('.');
  if (k < 1) return null;
  try {
    const bytes = Utilities.base64Decode(String(cifrado).slice(k + 1)).map(b => b & 255);
    const f = fluxoCifra_(String(cifrado).slice(0, k), bytes.length);
    return decodeURIComponent(escape(bytes.map((b, i) => String.fromCharCode(b ^ f[i])).join('')));
  } catch (e) { return null; }
}

/** Campos de senha para gravar em USUARIOS (hash + cifrada, se a coluna já existir na planilha). */
function camposSenha_(senha, extra) {
  const salt = Utilities.getUuid();
  const c = { SENHA_SALT: salt, SENHA_HASH: hash_(salt, senha) };
  if (headers_('USUARIOS').indexOf('SENHA_CIFRADA') >= 0) c.SENHA_CIFRADA = cifrar_(senha);
  return Object.assign(c, extra || {});
}

function usuarioPorLogin_(login) {
  const l = String(login || '').trim().toLowerCase();
  return table_('USUARIOS').find(u => String(u.LOGIN).trim().toLowerCase() === l) || null;
}

/** Quem pode estar entrando: pelo login (exato) ou, se não houver, pelo e-mail (pode haver mais de um usuário com o mesmo e-mail). */
function usuariosAcesso_(texto) {
  const l = String(texto || '').trim().toLowerCase();
  if (!l) return [];
  const u = usuarioPorLogin_(l);
  if (u) return [u];
  if (l.indexOf('@') < 0) return [];
  return table_('USUARIOS').filter(x => String(x.EMAIL || '').trim().toLowerCase() === l)
    .sort((a, b) => (a.ATIVO === 'SIM' ? 0 : 1) - (b.ATIVO === 'SIM' ? 0 : 1));
}

function senhaConfere_(u, senha) {
  if (u.SENHA_HASH && hash_(u.SENHA_SALT, senha) === u.SENHA_HASH) return true;
  if (u.ORIGEM_CADASTRO !== 'IMPORTADO') return false;
  const atual = senhaImportada_(u.LOGIN);
  if (atual === null || atual !== senha) return false;
  update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, camposSenha_(senha), null, true);
  PropertiesService.getScriptProperties().setProperty('FP_' + u.ID_USUARIO, digitalSenha_(u.LOGIN, senha));
  return true;
}

function apiLogin_(p) {
  const login = String(p.login || '').trim().toLowerCase();
  const senha = String(p.senha || '');
  const erro = 'Login ou senha inválidos.';
  if (!login || !senha) throw new Error('Informe login (ou e-mail) e senha.');
  // 1) lojas, diretoria e admin: login e senha do Portal Meu Prata
  const pt = loginPeloPortal_(login, senha);
  if (pt && pt.u) return concluirLogin_(pt.u, '', 'Login com a senha do Portal');
  if (pt && pt.erro) {
    const lu = table_('USUARIOS').find(x => normPortal_(x.LOGIN) === normPortal_(login));
    if (lu) audit_(lu, 'AUTH', 'LOGIN_FALHA', '', '', '', lu.ID_USUARIO, 'Senha do Portal');
    throw new Error(pt.erro);
  }
  // 2) os demais (técnicos e quem tem acesso próprio): login e senha daqui. Quem é do Portal não usa senha daqui.
  const cands = usuariosAcesso_(login).filter(x => x.ORIGEM_CADASTRO !== ORIGEM_PORTAL);
  if (!cands.length && pt && pt.indisponivel && usuariosAcesso_(login).length) throw new Error('Não foi possível consultar o Portal agora para conferir a sua senha. Tente de novo em instantes. (' + pt.indisponivel + ')');
  if (!cands.length) { audit_(null, 'AUTH', 'LOGIN_FALHA', '', '', '', '', 'Login inexistente: ' + login); throw new Error(erro); }
  const bloqueado = x => x.BLOQUEADO_ATE && new Date(x.BLOQUEADO_ATE) > new Date();
  // com o mesmo e-mail em mais de um usuário, entra aquele cuja senha confere
  const livres = cands.filter(x => !bloqueado(x));
  if (!livres.length) throw new Error('Acesso bloqueado por excesso de tentativas. Tente novamente em alguns minutos.');
  let u = livres.find(x => senhaConfere_(x, senha));
  const ok = !!u;
  if (!ok) {
    u = livres[0];
    const t = Number(u.TENTATIVAS_FALHAS || 0) + 1;
    const ch = { TENTATIVAS_FALHAS: t };
    if (t >= Number(cfg_('LOGIN_MAX_TENTATIVAS', 5))) {
      ch.BLOQUEADO_ATE = new Date(Date.now() + Number(cfg_('LOGIN_BLOQUEIO_MIN', 15)) * 60000);
      ch.TENTATIVAS_FALHAS = 0;
    }
    update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, ch, null, true);
    audit_(u, 'AUTH', ch.BLOQUEADO_ATE ? 'LOGIN_BLOQUEADO' : 'LOGIN_FALHA', '', '', '', u.ID_USUARIO, '');
    throw new Error(erro);
  }
  return concluirLogin_(u, senha, '');
}

/** Parte comum de todo login que deu certo. senha vazia = veio do Portal (não há senha própria para guardar). */
function concluirLogin_(u, senha, obs) {
  if (u.ATIVO !== 'SIM') throw new Error('Usuário inativo. Procure o administrador do sistema.');
  const marca = { TENTATIVAS_FALHAS: 0, BLOQUEADO_ATE: '', ULTIMO_ACESSO: new Date() };
  // senha antiga (só hash): passa a ficar guardada também cifrada a partir deste login
  if (senha && headers_('USUARIOS').indexOf('SENHA_CIFRADA') >= 0 && !findBy_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO).SENHA_CIFRADA) marca.SENHA_CIFRADA = cifrar_(senha);
  update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, marca, null, true);
  audit_(u, 'AUTH', 'LOGIN', '', '', '', u.ID_USUARIO, obs || '');
  return { token: criarSessao_(u), me: montarMe_(findBy_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO)) };
}

function senhaImportada_(login) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('IMPORT_LOGINS');
  if (!sh || sh.getLastRow() < 1) return null;
  const v = sh.getRange(1, 1, sh.getLastRow(), IMPORT_NCOLS).getDisplayValues();
  const l = String(login).trim().toLowerCase();
  for (let i = 0; i < v.length; i++) {
    for (const b of IMPORT_BLOCOS) {
      if (String(v[i][b.login]).trim().toLowerCase() === l && v[i][b.senha] !== '') return String(v[i][b.senha]);
    }
  }
  return null;
}

function criarSessao_(u) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const agora = new Date();
  insert_('SESSIONS', {
    TOKEN_SESSAO: token, ID_USUARIO: u.ID_USUARIO, CRIADO_EM: agora,
    EXPIRA_EM: new Date(agora.getTime() + Number(cfg_('SESSAO_HORAS', 12)) * 3600000), ULTIMA_ATIVIDADE: agora
  });
  CacheService.getScriptCache().put('S_' + token, u.ID_USUARIO, 1800);
  return token;
}

function sessao_(token) {
  if (!token) throw new Error('SESSAO_EXPIRADA');
  const cache = CacheService.getScriptCache();
  let id = cache.get('S_' + token);
  if (!id) {
    const s = findBy_('SESSIONS', 'TOKEN_SESSAO', token);
    if (!s || !s.EXPIRA_EM || new Date(s.EXPIRA_EM) < new Date()) throw new Error('SESSAO_EXPIRADA');
    id = s.ID_USUARIO;
    update_('SESSIONS', 'TOKEN_SESSAO', token, {
      EXPIRA_EM: new Date(Date.now() + Number(cfg_('SESSAO_HORAS', 12)) * 3600000), ULTIMA_ATIVIDADE: new Date()
    }, null, true);
    cache.put('S_' + token, id, 1800);
  }
  const u = findBy_('USUARIOS', 'ID_USUARIO', id);
  if (!u || u.ATIVO !== 'SIM') { cache.remove('S_' + token); throw new Error('SESSAO_EXPIRADA'); }
  // externo: reconfere a cada chamada (lista guardada por até 5 min) — desativar no Portal ou tirar este projeto
  // da coluna G derruba quem já está dentro em poucos minutos
  if (u.ORIGEM_CADASTRO === ORIGEM_EXTERNO && !externoAindaLiberado_(u.LOGIN_PORTAL)) { cache.remove('S_' + token); throw new Error('SESSAO_EXPIRADA'); }
  return u;
}

function exigir_(u, perfis) {
  if (perfis.indexOf(u.PERFIL) < 0) {
    audit_(u, 'SEGURANCA', 'ACESSO_NEGADO', '', '', '', '', 'Perfil ' + u.PERFIL);
    throw new Error('Permissão negada para o seu perfil.');
  }
}

/** Lojas que o usuário enxerga: '*' = todas. */
function lojasDoUsuario_(u) {
  if (u.PERFIL === 'LOJA') {
    return table_('USUARIO_LOJAS').filter(v => v.ID_USUARIO === u.ID_USUARIO && v.ATIVO === 'SIM').map(v => v.ID_LOJA);
  }
  return '*';
}

function podeVerLoja_(u, idLoja) {
  const l = lojasDoUsuario_(u);
  return l === '*' || l.indexOf(idLoja) >= 0;
}

function apiLogout_(u, p) {
  return { ok: true };
}

function apiMe_(u) { return montarMe_(u); }

function montarMe_(u) {
  const cads = Object.keys(CAD).filter(a => CAD[a].ver.indexOf(u.PERFIL) >= 0).map(a => ({ aba: a, titulo: CAD[a].titulo, grupo: CAD[a].grupo }));
  return {
    usuario: {
      ID_USUARIO: u.ID_USUARIO, NOME: u.NOME, LOGIN: u.LOGIN, EMAIL: u.EMAIL, TELEFONE: u.TELEFONE, PERFIL: u.PERFIL,
      ORIGEM_CADASTRO: u.ORIGEM_CADASTRO, TROCAR_SENHA: u.TROCAR_SENHA === 'SIM' && u.ORIGEM_CADASTRO !== 'IMPORTADO'
    },
    cadastros: cads,
    podeAbrir: TODOS.indexOf(u.PERFIL) >= 0,
    menu: {
      chamados: true,
      central: GESTAO.indexOf(u.PERFIL) >= 0,
      agenda: u.PERFIL === 'TECNICO',
      calendario: true,
      mapa: GESTAO.indexOf(u.PERFIL) >= 0 || u.PERFIL === 'LOJA' || u.PERFIL === PERFIL_EXTERNO,
      pagamentos: GESTAO.indexOf(u.PERFIL) >= 0,
      equipes: GESTAO.indexOf(u.PERFIL) >= 0,
      agendaEquipes: GESTAO.indexOf(u.PERFIL) >= 0,
      etiquetas: GESTAO.indexOf(u.PERFIL) >= 0,
      usuarios: GESTAO.indexOf(u.PERFIL) >= 0,
      pendencias: u.PERFIL === 'ADMIN',
      parametros: DIRECAO.indexOf(u.PERFIL) >= 0,
      auditoria: DIRECAO.indexOf(u.PERFIL) >= 0
    },
    perfisGerenciaveis: perfisGerenciaveis_(u),
    menuConfig: menuPersonalizado_(),
    empresa: String(cfg_('NOME_EMPRESA', 'Grupo Meu Prata'))
  };
}

function apiTrocarSenha_(u, p) {
  if (u.ORIGEM_CADASTRO === ORIGEM_PORTAL) throw new Error('Sua senha é a do Portal Meu Prata. Para trocar, peça a troca pelo Portal.');
  if (u.ORIGEM_CADASTRO === 'IMPORTADO') throw new Error('Sua senha vem do sistema atual. Altere-a por lá; o novo site aceita a nova senha automaticamente.');
  const full = findBy_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO);
  if (!full.SENHA_HASH || hash_(full.SENHA_SALT, String(p.atual || '')) !== full.SENHA_HASH) throw new Error('Senha atual incorreta.');
  if (!senhaValida_(p.nova)) throw new Error('A nova senha precisa ter no mínimo 6 caracteres.');
  if (p.nova === p.atual) throw new Error('A nova senha deve ser diferente da atual.');
  update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, camposSenha_(p.nova, { TROCAR_SENHA: 'NAO' }), u);
  return { ok: true };
}

function apiSolicitarCodigo_(p) {
  const msg = { ok: true, mensagem: 'Se o login (ou e-mail) existir e tiver e-mail cadastrado, enviamos um código válido por 15 minutos.' };
  const cs = usuariosAcesso_(p.login).filter(x => x.ATIVO === 'SIM');
  const u = cs.length === 1 ? cs[0] : null; // e-mail usado por mais de um usuário: precisa informar o login
  if (!u || !u.EMAIL) return msg;
  if (u.ORIGEM_CADASTRO === ORIGEM_PORTAL) {
    enviarEmail_(u.EMAIL, 'Sua senha de acesso', '<p>Olá, ' + esc_(u.NOME) + '.</p><p>Você entra no sistema de manutenção com o mesmo login e senha do Portal Meu Prata. Para trocar a senha, peça a troca pelo Portal.</p>');
    return msg;
  }
  if (u.ORIGEM_CADASTRO === 'IMPORTADO') {
    enviarEmail_(u.EMAIL, 'Sua senha de acesso', '<p>Olá, ' + esc_(u.NOME) + '.</p><p>Sua senha do sistema de chamados é a mesma do sistema atual da empresa. Para trocá-la, altere no sistema atual.</p>');
    return msg;
  }
  const codigo = String(Math.floor(100000 + Math.random() * 900000));
  CacheService.getScriptCache().put('RC_' + u.ID_USUARIO, codigo, 900);
  enviarEmail_(u.EMAIL, 'Código para redefinir sua senha', '<p>Olá, ' + esc_(u.NOME) + '.</p><p>Seu código é <b style="font-size:20px">' + codigo + '</b>. Ele vale por 15 minutos.</p><p>Se você não pediu, ignore este e-mail.</p>');
  return msg;
}

function apiRedefinirSenha_(p) {
  const cs = usuariosAcesso_(p.login).filter(x => x.ATIVO === 'SIM');
  const u = cs.length === 1 ? cs[0] : null;
  const cache = CacheService.getScriptCache();
  if (!u || !p.codigo || cache.get('RC_' + u.ID_USUARIO) !== String(p.codigo).trim()) throw new Error('Código inválido ou expirado.');
  if (!senhaValida_(p.nova)) throw new Error('A nova senha precisa ter no mínimo 6 caracteres.');
  update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, camposSenha_(p.nova, { TROCAR_SENHA: 'NAO', TENTATIVAS_FALHAS: 0, BLOQUEADO_ATE: '' }), u);
  cache.remove('RC_' + u.ID_USUARIO);
  return { ok: true };
}

/* ---------- Primeiro acesso (convite por e-mail) ---------- */

function appUrl_() {
  const u = String(cfg_('WEBAPP_URL', '') || '');
  if (u) return u;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function criarConvite_(u) {
  const token = Utilities.getUuid().replace(/-/g, '');
  const horas = Number(cfg_('AUXILIAR_PRIMEIRO_ACESSO_HORAS', 72));
  PropertiesService.getScriptProperties().setProperty('PA_' + token, JSON.stringify({ id: u.ID_USUARIO, exp: Date.now() + horas * 3600000 }));
  const url = appUrl_();
  if (!url || !u.EMAIL) return false;
  const link = url + '?pa=' + token;
  return enviarEmail_(u.EMAIL, 'Crie sua senha de acesso',
    '<p>Olá, ' + esc_(u.NOME) + '.</p><p>Você recebeu acesso ao sistema de chamados de manutenção.</p>' +
    '<p>Login: <b>' + esc_(u.LOGIN) + '</b></p><p><a href="' + link + '" style="background:#1F3A5F;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Criar minha senha</a></p>' +
    '<p>O link vale por ' + horas + ' horas e só pode ser usado uma vez.</p>');
}

function convite_(token) {
  const raw = PropertiesService.getScriptProperties().getProperty('PA_' + token);
  if (!raw) throw new Error('Link inválido ou já utilizado.');
  const d = JSON.parse(raw);
  if (d.exp < Date.now()) throw new Error('Link expirado. Peça um novo convite ao coordenador.');
  const u = findBy_('USUARIOS', 'ID_USUARIO', d.id);
  if (!u) throw new Error('Usuário não encontrado.');
  return u;
}

function apiPrimeiroAcessoInfo_(p) {
  const u = convite_(p.pa);
  return { nome: u.NOME, login: u.LOGIN };
}

function apiPrimeiroAcessoDefinir_(p) {
  const u = convite_(p.pa);
  if (!senhaValida_(p.nova)) throw new Error('A senha precisa ter no mínimo 6 caracteres.');
  update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, camposSenha_(p.nova, { TROCAR_SENHA: 'NAO', ATIVO: 'SIM', ULTIMO_ACESSO: new Date() }), u);
  PropertiesService.getScriptProperties().deleteProperty('PA_' + p.pa);
  const full = findBy_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO);
  return { token: criarSessao_(full), me: montarMe_(full) };
}

/* ============================== E-MAIL ============================== */

function esc_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function enviarEmail_(to, assunto, html) {
  const lista = String(to || '').split(',').map(x => x.trim()).filter(Boolean);
  if (!lista.length) return false;
  const props = PropertiesService.getScriptProperties();
  const k = 'MAIL_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  const n = Number(props.getProperty(k) || 0);
  const lim = Number(cfg_('EMAIL_LIMITE_DIARIO', 90));
  if (n + lista.length > lim || MailApp.getRemainingDailyQuota() < lista.length) {
    audit_(null, 'EMAIL', 'LIMITE_DIARIO', '', '', '', '', 'Não enviado: ' + assunto + ' → ' + lista.join(', '));
    return false;
  }
  try {
    MailApp.sendEmail({
      to: lista.join(','), subject: '[' + cfg_('NOME_EMPRESA', 'Manutenção') + '] ' + assunto,
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">' + html + '</div>',
      name: String(cfg_('EMAIL_REMETENTE_NOME', 'Manutenção'))
    });
    props.setProperty(k, String(n + lista.length));
    return true;
  } catch (e) {
    audit_(null, 'EMAIL', 'FALHA_ENVIO', '', '', '', '', assunto + ': ' + e.message);
    return false;
  }
}

/* ============================== SINCRONIZAÇÕES ============================== */

/** Normaliza código de loja: "01", "1", "Meu Prata 01", "LOJA1" → "1". */
function normCod_(s) {
  const t = String(s === null || s === undefined ? '' : s).trim().toUpperCase();
  const m = t.match(/(\d+)\s*$/);
  return m ? String(Number(m[1])) : t;
}

/** Lê a aba DADOS (ou Página1) e cria/atualiza LOJAS. A=número, B=nome, F=gerente. */
function sincronizarLojas_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let origem = null;
  ABAS_ORIGEM_LOJAS.some(n => (origem = ss.getSheetByName(n)));
  if (!origem) return 'Lojas: aba DADOS não encontrada (nada importado).';
  const v = origem.getDataRange().getDisplayValues();
  const existentes = {};
  table_('LOJAS').forEach(l => existentes[normCod_(l.CODIGO_LOJA)] = l);
  let novas = 0, alteradas = 0;
  for (let i = 0; i < v.length; i++) {
    const cod = String(v[i][0] || '').trim();
    if (!/^\d+$/.test(cod)) continue;
    const nome = String(v[i][1] || '').trim();
    if (!nome) continue;
    const gerente = String(v[i][5] || '').trim();
    const atual = existentes[normCod_(cod)];
    if (atual) {
      const ch = {};
      if (atual.NOME_LOJA !== nome) ch.NOME_LOJA = nome;
      if (gerente && atual.RESPONSAVEL_NOME !== gerente) ch.RESPONSAVEL_NOME = gerente;
      if (Object.keys(ch).length) { update_('LOJAS', 'ID_LOJA', atual.ID_LOJA, ch, null); alteradas++; }
    } else {
      const rec = {
        ID_LOJA: newId_('LOJAS'), CODIGO_LOJA: cod, NOME_LOJA: nome,
        REGIAO: /FRUTI/i.test(nome) ? 'REDE FRUTI' : (/\bCD\b/i.test(nome) ? 'CD / ESCRITÓRIO' : 'MEU PRATA'),
        RESPONSAVEL_NOME: gerente, STATUS: 'ATIVO'
      };
      insert_('LOJAS', rec);
      existentes[normCod_(cod)] = rec;
      novas++;
    }
  }
  return 'Lojas: ' + novas + ' novas, ' + alteradas + ' atualizadas (origem: aba ' + origem.getName() + ').';
}

/**
 * Sincroniza IMPORT_LOGINS → USUARIOS/LOJAS.
 * A login loja · B senha · C e-mail gerente · D tel gerente · E e-mail aux · F tel aux
 * H/I técnico · K/L coordenador · N/O gerente geral · Q/R admin (login/senha). G, J, M, P vazias.
 * O bloco da coluna define o PERFIL do usuário importado.
 */
function sincronizarUsuarios_() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) return 'Usuários: sincronização já em andamento.';
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('IMPORT_LOGINS');
    if (!sh || sh.getLastRow() < 1) return 'Usuários: IMPORT_LOGINS vazia.';
    const v = sh.getRange(1, 1, sh.getLastRow(), IMPORT_NCOLS).getDisplayValues();
    const props = PropertiesService.getScriptProperties();
    const r = { novos: 0, atualizados: 0, inativados: 0, reativados: 0, auxiliares: 0, pendentes: 0, duplicados: [] };

    // Contagem para detectar logins repetidos (em qualquer bloco)
    const cont = {};
    v.forEach(row => IMPORT_BLOCOS.slice(1).map(b => row[b.login]).forEach(l => {
      const k = String(l || '').trim().toLowerCase();
      if (k && !/^login/.test(k)) cont[k] = (cont[k] || 0) + 1;
    }));
    Object.keys(cont).forEach(k => { if (cont[k] > 1) r.duplicados.push(k); });

    const lojasPorCod = {};
    table_('LOJAS').forEach(l => lojasPorCod[normCod_(l.CODIGO_LOJA)] = l);
    const vistos = {};

    // Lojas: os logins da coluna A/B foram descontinuados — a loja entra com o login do Portal.
    // Da linha da loja só valem os contatos (e-mail e telefone do gerente e do auxiliar), que vão para LOJAS.
    const contatosLoja = (login, email, tel, aux) => {
      const loja = lojasPorCod[normCod_(login)];
      if (!loja) return;
      const chL = {};
      if (email && loja.RESPONSAVEL_EMAIL !== email) chL.RESPONSAVEL_EMAIL = email;
      if (tel && String(loja.RESPONSAVEL_TELEFONE) !== tel) chL.RESPONSAVEL_TELEFONE = tel;
      if (aux.email && loja.AUXILIAR_EMAIL !== aux.email) chL.AUXILIAR_EMAIL = aux.email;
      if (aux.tel && String(loja.AUXILIAR_TELEFONE) !== aux.tel) chL.AUXILIAR_TELEFONE = aux.tel;
      if (Object.keys(chL).length) update_('LOJAS', 'ID_LOJA', loja.ID_LOJA, chL, null);
    };
    // usuários de loja que vieram da IMPORT_LOGINS passam a ser do Portal (não são inativados; a senha passa a ser a do Portal)
    table_('USUARIOS').filter(x => x.ORIGEM_CADASTRO === 'IMPORTADO' && x.PERFIL === 'LOJA').forEach(x => {
      update_('USUARIOS', 'ID_USUARIO', x.ID_USUARIO, { ORIGEM_CADASTRO: ORIGEM_PORTAL }, null);
      r.lojasPortal = (r.lojasPortal || 0) + 1;
    });

    const processar = (login, senha, email, tel, perfil, aux) => {
      const tipo = perfil;
      login = String(login || '').trim();
      const lk = login.toLowerCase();
      if (!login || !senha || /^login/.test(lk) || r.duplicados.indexOf(lk) >= 0) return;
      vistos[lk] = true;
      const loja = tipo === 'LOJA' ? lojasPorCod[normCod_(login)] : null;
      let u = usuarioPorLogin_(login);
      if (!u) {
        u = Object.assign(camposSenha_(senha), {
          ID_USUARIO: newId_('USUARIOS'), LOGIN: login,
          NOME: tipo === 'LOJA' ? (loja ? (loja.RESPONSAVEL_NOME ? loja.RESPONSAVEL_NOME + ' — ' : 'Gerente — ') + loja.NOME_LOJA : 'Loja ' + login) : login,
          EMAIL: email, TELEFONE: tel,
          PERFIL: perfil, ATIVO: (tipo !== 'LOJA' || loja) ? 'SIM' : 'NAO',
          TROCAR_SENHA: 'NAO', TENTATIVAS_FALHAS: 0, DATA_CADASTRO: new Date(), ORIGEM_CADASTRO: 'IMPORTADO'
        });
        insert_('USUARIOS', u);
        props.setProperty('FP_' + u.ID_USUARIO, digitalSenha_(login, senha));
        if (loja) vincularLoja_(u.ID_USUARIO, loja.ID_LOJA);
        if (u.ATIVO === 'NAO') r.pendentes++;
        r.novos++;
      } else if (u.ORIGEM_CADASTRO === 'IMPORTADO') {
        const ch = {};
        if (u.PERFIL !== perfil) ch.PERFIL = perfil; // login mudou de bloco na IMPORT_LOGINS
        if (email && String(u.EMAIL) !== email) ch.EMAIL = email;
        if (tel && String(u.TELEFONE) !== tel) ch.TELEFONE = tel;
        const fp = digitalSenha_(login, senha);
        if (props.getProperty('FP_' + u.ID_USUARIO) !== fp) {
          Object.assign(ch, camposSenha_(senha));
          props.setProperty('FP_' + u.ID_USUARIO, fp);
        }
        if (props.getProperty('SYNCOFF_' + u.ID_USUARIO)) {
          ch.ATIVO = 'SIM'; ch.DATA_INATIVACAO = '';
          props.deleteProperty('SYNCOFF_' + u.ID_USUARIO);
          r.reativados++;
        }
        if (Object.keys(ch).length) { update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, ch, null); r.atualizados++; }
      }
      if (perfil === 'TECNICO' && u.ORIGEM_CADASTRO === 'IMPORTADO') garantirTecnico_(u.ID_USUARIO, null, true);
      // Contatos da loja e usuário próprio do Aux ADM
      if (loja) {
        const chL = {};
        if (email && loja.RESPONSAVEL_EMAIL !== email) chL.RESPONSAVEL_EMAIL = email;
        if (tel && String(loja.RESPONSAVEL_TELEFONE) !== tel) chL.RESPONSAVEL_TELEFONE = tel;
        if (aux.email && loja.AUXILIAR_EMAIL !== aux.email) chL.AUXILIAR_EMAIL = aux.email;
        if (aux.tel && String(loja.AUXILIAR_TELEFONE) !== aux.tel) chL.AUXILIAR_TELEFONE = aux.tel;
        if (Object.keys(chL).length) update_('LOJAS', 'ID_LOJA', loja.ID_LOJA, chL, null);
        if (aux.email && !usuarioPorLogin_(aux.email)) {
          const ua = {
            ID_USUARIO: newId_('USUARIOS'), LOGIN: aux.email.toLowerCase(), NOME: 'Aux ADM — ' + loja.NOME_LOJA,
            EMAIL: aux.email, TELEFONE: aux.tel, PERFIL: 'LOJA', ATIVO: 'SIM', TROCAR_SENHA: 'SIM',
            TENTATIVAS_FALHAS: 0, DATA_CADASTRO: new Date(), ORIGEM_CADASTRO: 'MANUAL'
          };
          insert_('USUARIOS', ua);
          vincularLoja_(ua.ID_USUARIO, loja.ID_LOJA);
          criarConvite_(ua);
          r.auxiliares++;
        }
      }
    };

    v.forEach(row => {
      if (String(row[0] || '').trim() && !/^login/i.test(String(row[0]).trim())) contatosLoja(String(row[0]).trim(), String(row[2] || '').trim(), String(row[3] || '').trim(), { email: String(row[4] || '').trim(), tel: String(row[5] || '').trim() });
      IMPORT_BLOCOS.slice(1).forEach(b => processar(row[b.login], row[b.senha], '', '', b.perfil, {}));
    });

    // Quem saiu da origem é inativado
    table_('USUARIOS').forEach(u => {
      if (u.ORIGEM_CADASTRO !== 'IMPORTADO' || vistos[String(u.LOGIN).trim().toLowerCase()]) return;
      if (u.ATIVO === 'SIM') {
        update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, { ATIVO: 'NAO', DATA_INATIVACAO: new Date() }, null);
        props.setProperty('SYNCOFF_' + u.ID_USUARIO, '1');
        r.inativados++;
      }
    });

    if (r.duplicados.length) audit_(null, 'IMPORTACAO', 'LOGIN_DUPLICADO', '', '', '', '', r.duplicados.join(', '));
    props.setProperty('ULTIMA_SYNC', Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"));
    return 'Usuários: ' + r.novos + ' novos, ' + r.atualizados + ' atualizados, ' + r.reativados + ' reativados, ' +
      r.inativados + ' inativados, ' + r.pendentes + ' aguardando perfil' + (r.lojasPortal ? ', ' + r.lojasPortal + ' login(s) de loja passaram a usar a senha do Portal' : '') +
      (r.duplicados.length ? '. Logins repetidos ignorados: ' + r.duplicados.join(', ') : '.');
  } finally {
    lock.releaseLock();
  }
}

function vincularLoja_(idUsuario, idLoja) {
  const ex = table_('USUARIO_LOJAS').find(v => v.ID_USUARIO === idUsuario && v.ID_LOJA === idLoja);
  if (ex) { if (ex.ATIVO !== 'SIM') update_('USUARIO_LOJAS', 'ID_VINCULO', ex.ID_VINCULO, { ATIVO: 'SIM' }, null); return; }
  insert_('USUARIO_LOJAS', { ID_VINCULO: newId_('USUARIO_LOJAS'), ID_USUARIO: idUsuario, ID_LOJA: idLoja, ATIVO: 'SIM' });
}

/* ============================== ROTINAS AUTOMÁTICAS ============================== */

/** Gatilho de tempo (10 min): só roda de fato se as abas de origem mudaram ou se passou 1 hora. */
function rotinaSincronizar() {
  _memo = {};
  try { enviarFilaEmails_(); } catch (e) { console.error(e); }
  const props = PropertiesService.getScriptProperties();
  const ult = Number(props.getProperty('ULTIMA_SYNC_MS') || 0);
  if (impressaoOrigens_() === props.getProperty('SYNC_FP') && Date.now() - ult < 3600000) return;
  executarSync_();
}

/** Gatilho de edição da planilha: sincroniza logo após mexerem em IMPORT_LOGINS ou DADOS. */
function aoEditarPlanilha(e) {
  const nome = e && e.range ? e.range.getSheet().getName() : '';
  if (TABELAS_CACHE.indexOf(nome) >= 0) { invalidate_(nome); marcarAlteracao_(); return; } // edição manual de cadastro: vale na hora
  if (nome !== 'IMPORT_LOGINS' && ABAS_ORIGEM_LOJAS.indexOf(nome) < 0) return;
  const props = PropertiesService.getScriptProperties();
  const meu = String(Date.now());
  props.setProperty('SYNC_PEDIDO', meu);
  Utilities.sleep(8000); // agrupa edições seguidas em uma sincronização só
  if (props.getProperty('SYNC_PEDIDO') !== meu) return;
  _memo = {};
  executarSync_();
}

function executarSync_() {
  let pt;
  try { pt = sincronizarPortal_(); } catch (e) { pt = 'Portal: não sincronizado (' + e.message + ')'; }
  const r = sincronizarLojas_() + '\n' + sincronizarUsuarios_() + '\n' + pt;
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SYNC_FP', impressaoOrigens_());
  props.setProperty('ULTIMA_SYNC_MS', String(Date.now()));
  props.setProperty('ULTIMA_SYNC', Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"));
  props.setProperty('ULTIMA_SYNC_RES', r.slice(0, 800));
  marcarAlteracao_();
  return r;
}

/** Impressão digital do conteúdo de IMPORT_LOGINS e da aba de lojas (para saber se algo mudou). */
function impressaoOrigens_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const partes = ['IMPORT_LOGINS'].concat(ABAS_ORIGEM_LOJAS).map(n => {
    const sh = ss.getSheetByName(n);
    return sh && sh.getLastRow() ? JSON.stringify(sh.getDataRange().getDisplayValues()) : '';
  });
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, partes.join('|'), Utilities.Charset.UTF_8));
}

function infoSync_(u) {
  const props = PropertiesService.getScriptProperties();
  return { ultima: props.getProperty('ULTIMA_SYNC') || '', resultado: props.getProperty('ULTIMA_SYNC_RES') || '', podeSincronizar: u.PERFIL === 'ADMIN' };
}

function rotinaLimpeza() {
  _memo = {};
  // Sessões expiradas
  const sh = sheet_('SESSIONS');
  const v = sh.getDataRange().getValues();
  const h = v[0];
  const ce = h.indexOf('EXPIRA_EM');
  const vivas = v.slice(1).filter(r => r[ce] && new Date(r[ce]) > new Date());
  if (vivas.length !== v.length - 1) {
    if (v.length > 1) sh.getRange(2, 1, v.length - 1, h.length).clearContent();
    if (vivas.length) sh.getRange(2, 1, vivas.length, h.length).setValues(vivas);
  }
  // Convites expirados e contadores de e-mail antigos
  const props = PropertiesService.getScriptProperties();
  const hoje = 'MAIL_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  Object.keys(props.getProperties()).forEach(k => {
    if (k.indexOf('PA_') === 0) {
      try { if (JSON.parse(props.getProperty(k)).exp < Date.now()) props.deleteProperty(k); } catch (e) { props.deleteProperty(k); }
    }
    if (k.indexOf('MAIL_') === 0 && k !== hoje) props.deleteProperty(k);
  });
}

/* ============================== FOTO DE PERFIL ============================== */

/** "Thomas Garbazza" → "thomas garbazza"; em nome de arquivo tira também a extensão. */
function normNome_(s, arquivo) {
  let t = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (arquivo) t = t.replace(/\.[a-z0-9]{2,5}$/, '');
  return t.replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Índice nome→arquivo da pasta de fotos de perfil (guardado em cache por 6 h). */
function indiceFotos_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('FOTOS_IDX');
  if (c) return JSON.parse(c);
  const idx = {};
  const pasta = String(cfg_('ID_PASTA_FOTOS_PERFIL', padrao_('ID_PASTA_FOTOS_PERFIL')) || '');
  if (pasta) {
    try {
      const it = DriveApp.getFolderById(pasta).getFiles();
      while (it.hasNext()) {
        const f = it.next();
        if (/^image\//.test(f.getMimeType())) idx[normNome_(f.getName(), true)] = f.getId();
      }
    } catch (e) { console.error('pasta de fotos de perfil', e); }
  }
  cache.put('FOTOS_IDX', JSON.stringify(idx), 21600);
  return idx;
}

/** Procura a foto: nome completo, depois primeiro + último nome, depois só o primeiro nome. */
function arquivoFotoDe_(nome) {
  const idx = indiceFotos_();
  const n = normNome_(nome);
  if (!n) return '';
  if (idx[n]) return idx[n];
  const p = n.split(' ');
  if (p.length > 1 && idx[p[0] + ' ' + p[p.length - 1]]) return idx[p[0] + ' ' + p[p.length - 1]];
  return idx[p[0]] || '';
}

function apiFotoPerfil_(u) {
  const fid = arquivoFotoDe_(u.NOME);
  if (!fid) return { url: '' };
  const cache = CacheService.getScriptCache();
  const k = 'FPI_' + fid;
  const c = cache.get(k);
  if (c) return { url: c };
  const f = DriveApp.getFileById(fid);
  let b = null;
  try { b = f.getThumbnail(); } catch (e) { b = null; }
  if (!b) b = f.getBlob();
  const url = 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes());
  if (url.length < 95000) cache.put(k, url, 21600);
  return { url: url.length < 2000000 ? url : '' };
}

/* ============================== INÍCIO ============================== */

function apiHomeResumo_(u) {
  const agora = new Date();
  const r = { perfil: u.PERFIL, cards: cardsChamados_(u), cardsSistema: [] };
  r.recentes = chamadosVisiveis_(u).slice()
    .sort((a, b) => new Date(b.DATA_ULTIMA_ATUALIZACAO || b.DATA_HORA_ABERTURA) - new Date(a.DATA_ULTIMA_ATUALIZACAO || a.DATA_HORA_ABERTURA))
    .slice(0, 5).map(c => resumoChamado_(c, agora));
  if (GESTAO.indexOf(u.PERFIL) >= 0) {
    const us = table_('USUARIOS');
    r.cardsSistema.push({ titulo: 'Lojas ativas', valor: table_('LOJAS').filter(l => l.STATUS === 'ATIVO').length });
    r.cardsSistema.push({ titulo: 'Usuários ativos', valor: us.filter(x => x.ATIVO === 'SIM').length });
    if (u.PERFIL === 'ADMIN') r.cardsSistema.push({ titulo: 'Pendências de importação', valor: pendencias_().length, destaque: true });
    r.cardsSistema.push({ titulo: 'Equipamentos em uso', valor: table_('EQUIPAMENTOS').filter(equipamentoEmUso_).length });
    if (DIRECAO.indexOf(u.PERFIL) >= 0) {
      // contar células das 37 abas é lento: guarda o resultado por 1 hora
      const cache = CacheService.getScriptCache();
      let cel = Number(cache.get('USO_CELULAS') || 0);
      if (!cel) {
        cel = SpreadsheetApp.getActiveSpreadsheet().getSheets().reduce((s, x) => s + x.getMaxRows() * x.getMaxColumns(), 0);
        cache.put('USO_CELULAS', String(cel), 3600);
      }
      r.cardsSistema.push({ titulo: 'Uso da planilha', valor: (cel / 100000).toFixed(1) + '%', alerta: cel / 1e7 > Number(cfg_('USO_CELULAS_ALERTA_PCT', 0.6)) });
    }
    r.sync = infoSync_(u);
    if (u.PERFIL === 'ADMIN') {
      const enviados = Number(PropertiesService.getScriptProperties().getProperty('MAIL_' + Utilities.formatDate(agora, TZ, 'yyyyMMdd')) || 0);
      const lim = Number(cfg_('EMAIL_LIMITE_DIARIO', 90));
      if (enviados >= lim * 0.9) r.avisos = ['E-mails de hoje: ' + enviados + ' de ' + lim + '. Ao chegar no limite, os avisos continuam só dentro do site (sino) até amanhã.'];
    }
  } else {
    const lojas = lojasDoUsuario_(u);
    if (lojas !== '*') r.lojas = table_('LOJAS').filter(l => lojas.indexOf(l.ID_LOJA) >= 0).map(l => l.NOME_LOJA);
  }
  return r;
}

/* ============================== CADASTROS (genérico) ============================== */

const CAD = {
  LOJAS: { titulo: 'Lojas', grupo: 'Estrutura', ver: TODOS, editar: GESTAO, rotulo: 'NOME_LOJA', loja: 'ID_LOJA', leitura: ['ID_PASTA_DRIVE'] },
  JANELAS_MANUTENCAO: { titulo: 'Horários e janelas de manutenção', grupo: 'Estrutura', ver: TODOS, editar: GESTAO, rotulo: 'TIPO', loja: 'ID_LOJA' },
  EQUIPAMENTOS: { titulo: 'Equipamentos', grupo: 'Estrutura', ver: TODOS, editar: GESTAO, rotulo: 'NOME_EQUIPAMENTO', loja: 'ID_LOJA', leitura: ['QR_CODE_URL', 'DATA_BAIXA', 'MOTIVO_BAIXA', 'SUBSTITUIDO_POR'] },
  EQUIPES: { titulo: 'Equipes', grupo: 'Pessoas', ver: ['TECNICO'].concat(GESTAO), editar: GESTAO, rotulo: 'NOME_EQUIPE' },
  TECNICOS: { titulo: 'Técnicos', grupo: 'Pessoas', ver: ['TECNICO'].concat(GESTAO), editar: GESTAO, rotulo: 'ID_USUARIO' },
  CATEGORIAS: { titulo: 'Categorias', grupo: 'Classificação', ver: TODOS, editar: DIRECAO, rotulo: 'NOME_CATEGORIA' },
  SUBCATEGORIAS: { titulo: 'Subcategorias', grupo: 'Classificação', ver: TODOS, editar: DIRECAO, rotulo: 'NOME_SUBCATEGORIA' },
  SLA_MATRIZ: { titulo: 'Prazos (SLA)', grupo: 'Classificação', ver: GESTAO, editar: ['ADMIN'], rotulo: 'PRIORIDADE' },
  FERIADOS: { titulo: 'Feriados', grupo: 'Classificação', ver: GESTAO, editar: DIRECAO, rotulo: 'DESCRICAO', apagar: true },
  MANUTENCOES_PERIODICAS: { titulo: 'Preventivas', grupo: 'Manutenção', ver: TODOS, editar: GESTAO, rotulo: 'PERIODICIDADE', loja: 'ID_LOJA', leitura: ['ULTIMO_ID_CHAMADO'] },
  CHECKLISTS: { titulo: 'Modelos de checklist', grupo: 'Manutenção', ver: ['TECNICO'].concat(GESTAO), editar: GESTAO, rotulo: 'TITULO' },
  FORMAS_PAGAMENTO: { titulo: 'Formas de pagamento', grupo: 'Custos e contratos', ver: GESTAO, editar: DIRECAO, rotulo: 'NOME' },
  MATERIAIS: { titulo: 'Materiais', grupo: 'Custos e contratos', ver: ['TECNICO'].concat(GESTAO), editar: GESTAO, rotulo: 'DESCRICAO' },
  FORNECEDORES: { titulo: 'Fornecedores', grupo: 'Custos e contratos', ver: GESTAO, editar: DIRECAO, rotulo: 'RAZAO_SOCIAL' },
  CONTRATOS: { titulo: 'Contratos', grupo: 'Custos e contratos', ver: GESTAO, editar: DIRECAO, rotulo: 'NUMERO_CONTRATO' }
};

const FK = {
  ID_LOJA: ['LOJAS', 'NOME_LOJA'], ID_CATEGORIA: ['CATEGORIAS', 'NOME_CATEGORIA'], ID_SUBCATEGORIA: ['SUBCATEGORIAS', 'NOME_SUBCATEGORIA'],
  ID_EQUIPE: ['EQUIPES', 'NOME_EQUIPE'], ID_EQUIPE_PADRAO: ['EQUIPES', 'NOME_EQUIPE'], ID_FORNECEDOR: ['FORNECEDORES', 'RAZAO_SOCIAL'], ID_FORNECEDOR_GARANTIA: ['FORNECEDORES', 'RAZAO_SOCIAL'],
  ID_CONTRATO: ['CONTRATOS', 'NUMERO_CONTRATO'], ID_EQUIPAMENTO: ['EQUIPAMENTOS', 'NOME_EQUIPAMENTO'], ID_CHECKLIST: ['CHECKLISTS', 'TITULO'],
  ID_LIDER: ['USUARIOS', 'NOME'], ID_RESPONSAVEL: ['USUARIOS', 'NOME'], ID_USUARIO: ['USUARIOS', 'NOME']
};

const ENUMS = {
  STATUS: ['ATIVO', 'INATIVO'], CRITICIDADE: ['ALTA', 'MEDIA', 'BAIXA'], PRIORIDADE: ['EMERGENCIA', 'ALTA', 'MEDIA', 'BAIXA'],
  TIPO_CONTAGEM: ['UTEIS', 'CORRIDAS'], TIPO: ['FUNCIONAMENTO', 'MANUTENCAO_PERMITIDA'], DIA_SEMANA: ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM'],
  PERIODICIDADE: ['SEMANAL', 'QUINZENAL', 'MENSAL', 'BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'], ABRANGENCIA: ['NACIONAL', 'UF', 'CIDADE'],
  TIPO_VINCULO: ['INTERNO', 'TERCEIRO'], TIPO_EQUIPE: ['AGENDA', 'EMERGENCIA', 'CONTRATO_HORAS'], VINCULO: ['INTERNA', 'TERCEIRIZADA'], ACUMULA_SALDO: ['SIM', 'NAO'], ATIVO: ['SIM', 'NAO'], PERMITE_EXCECAO: ['SIM', 'NAO'],
  UNIDADE_MEDIDA: ['UN', 'M', 'M2', 'KG', 'L', 'CX', 'PC', 'H']
};

// Enumerações que valem só para uma aba (o STATUS do equipamento tem mais situações que o padrão ATIVO/INATIVO)
const STATUS_EQUIPAMENTO = ['ATIVO', 'EM_MANUTENCAO', 'INATIVO', 'BAIXADO', 'SUBSTITUIDO', 'DESCARTADO'];
const STATUS_BAIXA = ['BAIXADO', 'SUBSTITUIDO', 'DESCARTADO'];
const ENUMS_ABA = { EQUIPAMENTOS: { STATUS: STATUS_EQUIPAMENTO } };
// Enumerações que o administrador define em Parâmetros (lidas na hora)
const ENUMS_CFG = { FUNCAO_EQUIPE: 'FUNCOES_TECNICO' };
function enum_(aba, campo) {
  if (ENUMS_CFG[campo]) return listaCfg_(ENUMS_CFG[campo]).map(s => s.toUpperCase());
  return (ENUMS_ABA[aba] && ENUMS_ABA[aba][campo]) || ENUMS[campo];
}
/** Equipamento em uso (pode receber chamado e preventiva): ativo ou em manutenção. */
function equipamentoEmUso_(e) { return !e.STATUS || e.STATUS === 'ATIVO' || e.STATUS === 'EM_MANUTENCAO'; }

const NUMEROS = /^(HORAS_|VALOR_|VIDA_UTIL|PERIODICIDADE_DIAS|ANTECEDENCIA_ALERTA_DIAS|ALERTA_VENCIMENTO_DIAS|VERSAO|LATITUDE|LONGITUDE)/;
const DATAS = /^(DATA_?|DATA$|ULTIMA_EXECUCAO|PROXIMA_EXECUCAO)/;
const HORAS = /^HORA_/;

// Campos de dinheiro/contrato que só a gestão recebe, mesmo nos cadastros que loja e técnico podem consultar
const CAMPOS_SO_GESTAO = { EQUIPAMENTOS: ['VALOR_AQUISICAO'], EQUIPES: ['VALOR_HORA_EXCEDENTE', 'HORAS_MES', 'ID_CONTRATO', 'ACUMULA_SALDO'], CATEGORIAS: ['VALOR_RESIDUAL_PCT'] };
function camposOcultos_(u, aba) { return GESTAO.indexOf(u.PERFIL) >= 0 ? [] : (CAMPOS_SO_GESTAO[aba] || []); }

function cad_(u, aba, acao) {
  const c = CAD[aba];
  if (!c) throw new Error('Cadastro inválido.');
  const lista = acao === 'editar' ? c.editar : c.ver;
  if (lista.indexOf(u.PERFIL) < 0) exigir_(u, lista);
  return c;
}

function tipoCampo_(campo) {
  if (FK[campo]) return 'ref';
  if (ENUMS[campo] || ENUMS_CFG[campo]) return 'enum';
  if (campo === 'ITENS_JSON' || campo === 'OBJETO') return 'texto_longo';
  if (HORAS.test(campo)) return 'hora';
  if (NUMEROS.test(campo)) return 'numero';
  if (DATAS.test(campo)) return 'data';
  return 'texto';
}

function opcoesRef_(u, campo) {
  const def = FK[campo];
  let rows = table_(def[0]);
  if (def[0] === 'USUARIOS') rows = rows.filter(x => x.ATIVO === 'SIM');
  else if (def[0] === 'EQUIPAMENTOS') rows = rows.filter(equipamentoEmUso_);
  else rows = rows.filter(x => !('STATUS' in x) || x.STATUS !== 'INATIVO');
  if (campo === 'ID_LOJA') rows = rows.filter(x => podeVerLoja_(u, x.ID_LOJA));
  const pk = IDS[def[0]][1];
  if (def[0] === 'LOJAS') return rows.slice().sort(ordemLoja_).map(x => ({ v: x[pk], t: String(x[def[1]] || x[pk]) }));
  return rows.map(x => ({ v: x[pk], t: String(x[def[1]] || x[pk]) })).sort((a, b) => a.t.localeCompare(b.t));
}

/** Lojas em ordem numérica pelo código (01, 02 … 25); a Rede Fruti (101, 102) fica naturalmente no fim. */
function ordemLoja_(a, b) {
  const n = l => { const x = Number(normCod_(l.CODIGO_LOJA)); return isFinite(x) ? x : 1e9; };
  return (n(a) - n(b)) || String(a.NOME_LOJA).localeCompare(String(b.NOME_LOJA));
}

/** Quantos registros (e quantos ativos) cada cadastro visível tem — para os cartões da tela Cadastros. */
function apiCadastrosResumo_(u) {
  const r = {};
  Object.keys(CAD).filter(a => CAD[a].ver.indexOf(u.PERFIL) >= 0).forEach(a => {
    try {
      const rows = apiCadastroListar_(u, { aba: a });
      const ativo = x => ('STATUS' in x) ? (a === 'EQUIPAMENTOS' ? equipamentoEmUso_(x) : x.STATUS !== 'INATIVO') : (('ATIVO' in x) ? x.ATIVO !== 'NAO' : true);
      r[a] = { total: rows.length, ativos: rows.filter(ativo).length };
    } catch (e) { r[a] = { total: 0, ativos: 0 }; }
  });
  return r;
}

function apiCadastroDef_(u, p) {
  const c = cad_(u, p.aba, 'ver');
  const pk = IDS[p.aba][1];
  const ocultos = camposOcultos_(u, p.aba);
  const campos = headers_(p.aba).filter(c2 => c2 && ocultos.indexOf(c2) < 0).map(campo => {
    const tipo = tipoCampo_(campo);
    const f = { nome: campo, tipo: tipo, pk: campo === pk, leitura: campo === pk || (c.leitura || []).indexOf(campo) >= 0, obrigatorio: campo === c.rotulo };
    if (tipo === 'ref' && campo !== pk) f.opcoes = opcoesRef_(u, campo);
    if (tipo === 'ref' && campo === pk) f.tipo = 'texto';
    if (tipo === 'enum') f.opcoes = enum_(p.aba, campo).map(x => ({ v: x, t: x }));
    return f;
  });
  return { aba: p.aba, titulo: c.titulo, pk: pk, rotulo: c.rotulo, campos: campos, podeEditar: c.editar.indexOf(u.PERFIL) >= 0, podeApagar: !!c.apagar };
}

function apiCadastroListar_(u, p) {
  const c = cad_(u, p.aba, 'ver');
  let rows = table_(p.aba);
  if (c.loja) {
    const l = lojasDoUsuario_(u);
    if (l !== '*') rows = rows.filter(r => r[c.loja] === '' || l.indexOf(r[c.loja]) >= 0);
  }
  if (p.aba === 'LOJAS') rows = rows.slice().sort(ordemLoja_);
  const ocultos = camposOcultos_(u, p.aba);
  if (ocultos.length) rows = rows.map(r => { const o = Object.assign({}, r); ocultos.forEach(k => delete o[k]); return o; });
  return rows;
}

function converter_(campo, valor, aba) {
  const t = tipoCampo_(campo);
  if (valor === null || valor === undefined || valor === '') return '';
  if (t === 'numero') { const n = Number(String(valor).replace(',', '.')); if (isNaN(n)) throw new Error('Valor numérico inválido em ' + campo); return n; }
  if (t === 'data') {
    const m = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) throw new Error('Data inválida em ' + campo);
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  // (lista de Parâmetros pode ter sido renomeada: o valor antigo continua aceito)
  if (t === 'enum' && !ENUMS_CFG[campo] && enum_(aba, campo).indexOf(valor) < 0) throw new Error('Valor inválido em ' + campo);
  return String(valor).trim();
}

function apiCadastroSalvar_(u, p) {
  const c = cad_(u, p.aba, 'editar');
  const pk = IDS[p.aba][1];
  const reg = p.registro || {};
  const h = headers_(p.aba).filter(Boolean);
  const editaveis = h.filter(x => x !== pk && (c.leitura || []).indexOf(x) < 0);
  const dados = {};
  Object.keys(reg).forEach(k => {
    if (k === pk) return;
    if (editaveis.indexOf(k) < 0) throw new Error('Campo não permitido: ' + k);
    dados[k] = converter_(k, reg[k], p.aba);
  });
  // baixa de equipamento tem motivo e data: só pela ficha do equipamento (botão "Dar baixa")
  if (p.aba === 'EQUIPAMENTOS' && STATUS_BAIXA.indexOf(dados.STATUS) >= 0) {
    const antes = reg[pk] ? findBy_('EQUIPAMENTOS', pk, reg[pk]) : null;
    if (!antes || antes.STATUS !== dados.STATUS) throw new Error('Para dar baixa, substituir ou descartar, use o botão "Dar baixa" na ficha do equipamento (pede data e motivo).');
  }
  if (c.rotulo && reg[pk] === undefined && !dados[c.rotulo]) throw new Error('Preencha o campo ' + c.rotulo + '.');
  if (dados.ITENS_JSON) { try { JSON.parse(dados.ITENS_JSON); } catch (e) { throw new Error('ITENS_JSON não é uma lista válida.'); } }
  if (p.aba === 'CHECKLISTS' && dados.ITENS_JSON !== undefined) dados.ITENS_JSON = validarItensChecklist_(dados.ITENS_JSON);
  if (p.aba === 'CHECKLISTS' && reg[pk]) {
    const ant = findBy_('CHECKLISTS', 'ID_CHECKLIST', reg[pk]);
    if (ant && dados.ITENS_JSON !== undefined && String(ant.ITENS_JSON) !== String(dados.ITENS_JSON)) dados.VERSAO = Number(ant.VERSAO || 1) + 1; // mudou os itens: nova versão
  }
  if (c.loja && dados[c.loja] && !podeVerLoja_(u, dados[c.loja])) throw new Error('Loja fora do seu acesso.');
  if (reg[pk]) {
    const atual = findBy_(p.aba, pk, reg[pk]);
    if (!atual) throw new Error('Registro não encontrado.');
    if (c.loja && atual[c.loja] && !podeVerLoja_(u, atual[c.loja])) throw new Error('Loja fora do seu acesso.');
    update_(p.aba, pk, reg[pk], dados, u);
    if (p.aba === 'TECNICOS' && dados.ID_EQUIPE !== undefined && atual.ID_USUARIO && findBy_('USUARIOS', 'ID_USUARIO', atual.ID_USUARIO)) update_('USUARIOS', 'ID_USUARIO', atual.ID_USUARIO, { ID_EQUIPE: dados.ID_EQUIPE }, u); // mantém a equipe igual nos dois cadastros
    return { id: reg[pk] };
  }
  dados[pk] = newId_(p.aba);
  if (p.aba === 'CHECKLISTS' && !dados.VERSAO) dados.VERSAO = 1;
  if (h.indexOf('STATUS') >= 0 && !dados.STATUS) dados.STATUS = 'ATIVO';
  if (h.indexOf('ATIVO') >= 0 && !dados.ATIVO) dados.ATIVO = 'SIM';
  insert_(p.aba, dados);
  audit_(u, p.aba, 'CRIAR', '', '', dados[c.rotulo] || '', dados[pk], '');
  return { id: dados[pk] };
}

function apiCadastroInativar_(u, p) {
  const c = cad_(u, p.aba, 'editar');
  const pk = IDS[p.aba][1];
  const atual = findBy_(p.aba, pk, p.id);
  if (!atual) throw new Error('Registro não encontrado.');
  if (c.loja && atual[c.loja] && !podeVerLoja_(u, atual[c.loja])) throw new Error('Loja fora do seu acesso.');
  if ('STATUS' in atual) update_(p.aba, pk, p.id, { STATUS: 'INATIVO' }, u);
  else if ('ATIVO' in atual) update_(p.aba, pk, p.id, { ATIVO: 'NAO' }, u);
  else if (c.apagar) { deleteRow_(p.aba, pk, p.id); audit_(u, p.aba, 'EXCLUIR', '', atual[c.rotulo], '', p.id, ''); }
  else throw new Error('Este cadastro não pode ser inativado.');
  return { ok: true };
}

/* ============================== USUÁRIOS ============================== */

function perfisGerenciaveis_(u) {
  if (u.PERFIL === 'ADMIN') return PERFIS.concat([PERFIL_EXTERNO]);
  if (u.PERFIL === 'GERENTE_GERAL') return ['LOJA', 'TECNICO', 'COORDENADOR'];
  if (u.PERFIL === 'COORDENADOR') return ['LOJA', 'TECNICO'];
  return [];
}

function podeGerenciar_(ator, alvoPerfil) { return perfisGerenciaveis_(ator).indexOf(alvoPerfil) >= 0; }

function apiUsuariosListar_(u) {
  exigir_(u, GESTAO);
  const vinc = {};
  table_('USUARIO_LOJAS').filter(v => v.ATIVO === 'SIM').forEach(v => (vinc[v.ID_USUARIO] = vinc[v.ID_USUARIO] || []).push(v.ID_LOJA));
  const pr = PropertiesService.getScriptProperties().getProperties();
  const props = { getProperty: k => (k in pr ? pr[k] : null) };
  const funcTec = {};
  table_('TECNICOS').forEach(t => { if (t.ID_USUARIO) funcTec[t.ID_USUARIO] = String(t.FUNCAO_EQUIPE || ''); });
  return {
    usuarios: table_('USUARIOS').map(x => ({
      ID_USUARIO: x.ID_USUARIO, LOGIN: x.LOGIN, NOME: x.NOME, EMAIL: x.EMAIL, TELEFONE: x.TELEFONE, PERFIL: x.PERFIL,
      ID_EQUIPE: x.ID_EQUIPE, FUNCAO_EQUIPE: funcTec[x.ID_USUARIO] || '', ATIVO: x.ATIVO, ORIGEM_CADASTRO: x.ORIGEM_CADASTRO, ULTIMO_ACESSO: x.ULTIMO_ACESSO,
      lojas: vinc[x.ID_USUARIO] || [], gerenciavel: podeGerenciar_(u, x.PERFIL) && x.ID_USUARIO !== u.ID_USUARIO,
      semSenha: !x.SENHA_HASH, pendente: x.ORIGEM_CADASTRO === 'IMPORTADO' && x.ATIVO !== 'SIM' && !props.getProperty('CONF_' + x.ID_USUARIO) && !props.getProperty('SYNCOFF_' + x.ID_USUARIO)
    })),
    lojas: opcoesRef_(u, 'ID_LOJA'),
    equipes: opcoesRef_(u, 'ID_EQUIPE'),
    perfis: perfisGerenciaveis_(u),
    funcoesTecnico: enum_('TECNICOS', 'FUNCAO_EQUIPE'),
    podeVerSenha: u.PERFIL === 'ADMIN'
  };
}

function apiUsuarioSalvar_(u, p) {
  exigir_(u, GESTAO);
  const d = p.usuario || {};
  const perfil = String(d.PERFIL || '');
  if (PERFIS.indexOf(perfil) < 0 && perfil !== PERFIL_EXTERNO) throw new Error('Perfil inválido.');
  if (d.ID_USUARIO && perfil === 'ADMIN') {
    const alvoExt = findBy_('USUARIOS', 'ID_USUARIO', d.ID_USUARIO);
    if (alvoExt && alvoExt.ORIGEM_CADASTRO === ORIGEM_EXTERNO) throw new Error('Usuário externo nunca pode ser administrador.');
  }
  if (!podeGerenciar_(u, perfil)) throw new Error('Você não pode atribuir o perfil ' + perfil + '.');
  const lojas = (d.lojas || []).filter(Boolean);
  if (perfil === 'LOJA' && d.ATIVO === 'SIM' && !lojas.length) throw new Error('Usuário de loja precisa estar ligado a pelo menos uma loja.');
  lojas.forEach(l => { if (!findBy_('LOJAS', 'ID_LOJA', l)) throw new Error('Loja inválida.'); });
  let resultado = {};

  if (d.ID_USUARIO) {
    const atual = findBy_('USUARIOS', 'ID_USUARIO', d.ID_USUARIO);
    if (!atual) throw new Error('Usuário não encontrado.');
    if (atual.ID_USUARIO === u.ID_USUARIO) throw new Error('Para alterar seus próprios dados, use "Meu perfil".');
    if (!podeGerenciar_(u, atual.PERFIL)) throw new Error('Você não pode alterar um usuário com perfil ' + atual.PERFIL + '.');
    const ch = { NOME: String(d.NOME || '').trim() || atual.NOME, PERFIL: perfil, ATIVO: d.ATIVO === 'SIM' ? 'SIM' : 'NAO', ID_EQUIPE: d.ID_EQUIPE || '' };
    // Importado: tudo de contato vem da IMPORT_LOGINS. Do Portal: e-mail e senha não mudam aqui (o resto o gestor atualiza).
    if (atual.ORIGEM_CADASTRO !== 'IMPORTADO') {
      if (d.EMAIL !== undefined && atual.ORIGEM_CADASTRO !== ORIGEM_PORTAL) ch.EMAIL = String(d.EMAIL).trim();
      if (d.TELEFONE !== undefined) ch.TELEFONE = String(d.TELEFONE).trim();
    }
    if (ch.ATIVO === 'NAO' && atual.ATIVO === 'SIM') ch.DATA_INATIVACAO = new Date();
    if (ch.ATIVO === 'SIM') ch.DATA_INATIVACAO = '';
    update_('USUARIOS', 'ID_USUARIO', atual.ID_USUARIO, ch, u);
    if (atual.ORIGEM_CADASTRO === 'IMPORTADO') {
      const props = PropertiesService.getScriptProperties();
      props.setProperty('CONF_' + atual.ID_USUARIO, '1');
      props.deleteProperty('SYNCOFF_' + atual.ID_USUARIO);
    }
    resultado.id = atual.ID_USUARIO;
  } else {
    const login = String(d.LOGIN || '').trim().toLowerCase();
    if (!login || !String(d.NOME || '').trim()) throw new Error('Nome e login são obrigatórios.');
    if (usuarioPorLogin_(login)) throw new Error('Já existe um usuário com esse login.');
    const temp = senhaTemporaria_();
    const novo = Object.assign(camposSenha_(temp), {
      ID_USUARIO: newId_('USUARIOS'), LOGIN: login, NOME: String(d.NOME).trim(), EMAIL: String(d.EMAIL || '').trim(),
      TELEFONE: String(d.TELEFONE || '').trim(), PERFIL: perfil,
      ID_EQUIPE: d.ID_EQUIPE || '', ATIVO: 'SIM', TROCAR_SENHA: 'SIM', TENTATIVAS_FALHAS: 0, DATA_CADASTRO: new Date(), ORIGEM_CADASTRO: 'MANUAL'
    });
    insert_('USUARIOS', novo);
    audit_(u, 'USUARIOS', 'CRIAR', '', '', login + ' (' + perfil + ')', novo.ID_USUARIO, '');
    resultado = { id: novo.ID_USUARIO, senhaTemporaria: temp, convite: novo.EMAIL ? criarConvite_(novo) : false };
  }

  // Vínculos com lojas
  const id = resultado.id;
  const atuais = table_('USUARIO_LOJAS').filter(v => v.ID_USUARIO === id);
  const alvo = perfil === 'LOJA' ? lojas : [];
  atuais.forEach(v => {
    const deve = alvo.indexOf(v.ID_LOJA) >= 0 ? 'SIM' : 'NAO';
    if (v.ATIVO !== deve) update_('USUARIO_LOJAS', 'ID_VINCULO', v.ID_VINCULO, { ATIVO: deve }, u);
  });
  alvo.forEach(l => { if (!atuais.some(v => v.ID_LOJA === l)) vincularLoja_(id, l); });

  // Técnico: garante registro em TECNICOS
  if (perfil === 'TECNICO') {
    garantirTecnico_(id, u, false);
    if (d.FUNCAO_EQUIPE !== undefined) {
      const fn = String(d.FUNCAO_EQUIPE || '').trim().toUpperCase();
      const tec = table_('TECNICOS').find(t => t.ID_USUARIO === id);
      if (fn && enum_('TECNICOS', 'FUNCAO_EQUIPE').indexOf(fn) < 0 && (!tec || String(tec.FUNCAO_EQUIPE) !== fn)) throw new Error('Função na equipe inválida.');
      if (tec && String(tec.FUNCAO_EQUIPE || '') !== fn && headers_('TECNICOS').indexOf('FUNCAO_EQUIPE') >= 0) update_('TECNICOS', 'ID_TECNICO', tec.ID_TECNICO, { FUNCAO_EQUIPE: fn }, u);
    }
  }
  return resultado;
}

/** Garante a linha em TECNICOS para um usuário técnico. soCriar: não mexe em técnico já existente. */
function garantirTecnico_(id, ator, soCriar) {
  const us = findBy_('USUARIOS', 'ID_USUARIO', id);
  if (!us) return;
  const st = us.ATIVO === 'SIM' ? 'ATIVO' : 'INATIVO';
  let tec = table_('TECNICOS').find(t => t.ID_USUARIO === id);
  if (!tec) {
    tec = { ID_TECNICO: newId_('TECNICOS'), ID_USUARIO: id, ID_EQUIPE: us.ID_EQUIPE || '', TIPO_VINCULO: 'INTERNO', STATUS: st };
    insert_('TECNICOS', tec);
  } else if (!soCriar && (tec.ID_EQUIPE !== us.ID_EQUIPE || tec.STATUS !== st)) {
    update_('TECNICOS', 'ID_TECNICO', tec.ID_TECNICO, { ID_EQUIPE: us.ID_EQUIPE || '', STATUS: st }, ator);
  }
  if (us.ID_TECNICO !== tec.ID_TECNICO) update_('USUARIOS', 'ID_USUARIO', id, { ID_TECNICO: tec.ID_TECNICO }, ator, true);
}

function senhaTemporaria_() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz', n = '23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += a.charAt(Math.floor(Math.random() * a.length));
  for (let i = 0; i < 3; i++) s += n.charAt(Math.floor(Math.random() * n.length));
  return s;
}

function apiUsuarioResetSenha_(u, p) {
  exigir_(u, GESTAO);
  const alvo = findBy_('USUARIOS', 'ID_USUARIO', p.id);
  if (!alvo) throw new Error('Usuário não encontrado.');
  if (!podeGerenciar_(u, alvo.PERFIL) || alvo.ID_USUARIO === u.ID_USUARIO) throw new Error('Permissão negada.');
  if (alvo.ORIGEM_CADASTRO === 'IMPORTADO') throw new Error('A senha deste usuário vem do sistema atual. Altere por lá.');
  if (alvo.ORIGEM_CADASTRO === ORIGEM_PORTAL) throw new Error('Este usuário entra com a senha do Portal Meu Prata. A troca é feita pelo Portal.');
  const temp = senhaTemporaria_();
  update_('USUARIOS', 'ID_USUARIO', alvo.ID_USUARIO, camposSenha_(temp, { TROCAR_SENHA: 'SIM', TENTATIVAS_FALHAS: 0, BLOQUEADO_ATE: '' }), u);
  audit_(u, 'USUARIOS', 'REDEFINIR_SENHA', '', '', '', alvo.ID_USUARIO, alvo.LOGIN);
  return { senhaTemporaria: temp };
}

/** Ver a senha de um usuário: só ADMIN, e cada visualização fica na auditoria. */
function apiUsuarioVerSenha_(u, p) {
  exigir_(u, ['ADMIN']);
  const alvo = findBy_('USUARIOS', 'ID_USUARIO', p.id);
  if (!alvo) throw new Error('Usuário não encontrado.');
  let senha = alvo.SENHA_CIFRADA ? decifrar_(alvo.SENHA_CIFRADA) : null;
  if (alvo.ORIGEM_CADASTRO === ORIGEM_PORTAL) throw new Error('Este usuário entra com a senha do Portal Meu Prata; ela não fica guardada aqui.');
  if (senha === null && alvo.ORIGEM_CADASTRO === 'IMPORTADO') senha = senhaImportada_(alvo.LOGIN);
  audit_(u, 'USUARIOS', 'VER_SENHA', '', '', '', alvo.ID_USUARIO, alvo.LOGIN + (senha === null ? ' (senha ainda não disponível)' : ''));
  if (senha === null) throw new Error('A senha deste usuário ainda não pode ser exibida. Ela aparece depois do próximo login dele ou de uma redefinição de senha.');
  return { login: alvo.LOGIN, senha: senha };
}

function apiUsuarioReenviarConvite_(u, p) {
  exigir_(u, GESTAO);
  const alvo = findBy_('USUARIOS', 'ID_USUARIO', p.id);
  if (!alvo) throw new Error('Usuário não encontrado.');
  if (!podeGerenciar_(u, alvo.PERFIL)) throw new Error('Permissão negada.');
  if (alvo.ORIGEM_CADASTRO === 'IMPORTADO') throw new Error('Usuário importado usa a senha do sistema atual.');
  if (alvo.ORIGEM_CADASTRO === ORIGEM_PORTAL) throw new Error('Este usuário entra com a senha do Portal Meu Prata.');
  if (!alvo.EMAIL) throw new Error('Usuário sem e-mail cadastrado.');
  if (!appUrl_()) throw new Error('Preencha WEBAPP_URL em Parâmetros antes de enviar convites.');
  const ok = criarConvite_(alvo);
  if (!ok) throw new Error('Não foi possível enviar (limite diário de e-mails?).');
  return { ok: true };
}

function pendencias_() {
  const props = PropertiesService.getScriptProperties().getProperties(); // uma leitura só
  const vinc = {};
  table_('USUARIO_LOJAS').filter(v => v.ATIVO === 'SIM').forEach(v => vinc[v.ID_USUARIO] = true);
  return table_('USUARIOS').filter(x => x.ORIGEM_CADASTRO === 'IMPORTADO' && x.ATIVO !== 'SIM' &&
    !props['CONF_' + x.ID_USUARIO] && !props['SYNCOFF_' + x.ID_USUARIO])
    .map(x => ({ ID_USUARIO: x.ID_USUARIO, LOGIN: x.LOGIN, NOME: x.NOME, EMAIL: x.EMAIL, PERFIL: x.PERFIL,
      motivo: x.PERFIL === 'LOJA' ? (vinc[x.ID_USUARIO] ? 'Revisar' : 'Login não corresponde a nenhuma loja: escolha a loja') : 'Definir perfil (técnico, coordenador, gerente ou admin) e ativar' }));
}

function apiPendencias_(u) {
  exigir_(u, ['ADMIN']);
  return { pendencias: pendencias_(), ultimaSync: PropertiesService.getScriptProperties().getProperty('ULTIMA_SYNC') || '' };
}

function apiSincronizarAgora_(u) {
  exigir_(u, ['ADMIN']);
  const r = executarSync_();
  audit_(u, 'IMPORTACAO', 'SINCRONIZAR_MANUAL', '', '', '', '', r);
  return { resultado: r, sync: infoSync_(u) };
}

/* ============================== PARÂMETROS E AUDITORIA ============================== */

// Parâmetros sensíveis: só o ADMIN altera. Os demais, o Gerente Geral também.
const CONFIG_SENSIVEIS = ['MENU_PERSONALIZADO', 'NOME_EMPRESA', 'URL_LOGO', 'URL_MASCOTE', 'URL_FAVICON', 'ID_PASTA_FOTOS_PERFIL', 'ID_PASTA_RAIZ_DRIVE', 'WEBAPP_URL',
  'EMAIL_REMETENTE_NOME', 'EMAIL_LIMITE_DIARIO', 'UPLOAD_EMAILS_EXTRAS', 'COORDENADOR_VE_TODAS_LOJAS', 'SESSAO_HORAS', 'LOGIN_MAX_TENTATIVAS',
  'LOGIN_BLOQUEIO_MIN', 'IMPORT_SYNC_MINUTOS', 'AUXILIAR_PRIMEIRO_ACESSO_HORAS', 'USO_CELULAS_ALERTA_PCT'];
function configSensivel_(chave) { return CONFIG_SENSIVEIS.indexOf(chave) >= 0 || /^(ID_PASTA|URL_|WEBAPP|EMAIL_|LOGIN_|SESSAO_|IMPORT_|PORTAL_)/.test(chave); }

function apiConfigListar_(u) {
  exigir_(u, DIRECAO);
  return table_('CONFIGURACOES').filter(c => c.CHAVE !== 'MENU_PERSONALIZADO').map(c => ({
    CHAVE: c.CHAVE, VALOR: c.VALOR, DESCRICAO: c.DESCRICAO,
    sensivel: configSensivel_(c.CHAVE), editavel: u.PERFIL === 'ADMIN' || !configSensivel_(c.CHAVE)
  }));
}

function apiConfigSalvar_(u, p) {
  exigir_(u, DIRECAO);
  const c = findBy_('CONFIGURACOES', 'CHAVE', p.chave);
  if (!c) throw new Error('Parâmetro não encontrado.');
  if (u.PERFIL !== 'ADMIN' && configSensivel_(p.chave)) { audit_(u, 'SEGURANCA', 'ACESSO_NEGADO', p.chave, '', '', '', 'Parâmetro sensível'); throw new Error('Somente o ADMIN altera este parâmetro.'); }
  let valor = p.valor;
  if (typeof c.VALOR === 'number') {
    valor = Number(String(valor).replace(',', '.'));
    if (isNaN(valor)) throw new Error('Informe um número.');
  }
  update_('CONFIGURACOES', 'CHAVE', p.chave, { VALOR: valor }, u);
  return { ok: true };
}

/* ---------- Menu lateral editável pelo ADMIN: ordem, nome e itens ocultos (não muda permissão de ninguém) ---------- */
const MENU_IDS = ['inicio', 'chamados', 'central', 'agenda', 'calendario', 'mapa', 'pagamentos', 'agendaEquipes', 'equipes', 'etiquetas', 'cadastros', 'usuarios', 'pendencias', 'parametros', 'auditoria', 'perfil'];

function menuPersonalizado_() {
  try {
    const l = JSON.parse(String(cfg_('MENU_PERSONALIZADO', '') || '[]'));
    return Array.isArray(l) ? l.filter(i => i && MENU_IDS.indexOf(i.id) >= 0).map(i => ({ id: i.id, rotulo: String(i.rotulo || '').slice(0, 40), oculto: i.oculto === true })) : [];
  } catch (e) { return []; }
}

function apiMenuSalvar_(u, p) {
  exigir_(u, ['ADMIN']);
  const vistos = {};
  const itens = (p.itens || []).filter(i => i && MENU_IDS.indexOf(i.id) >= 0 && !vistos[i.id] && (vistos[i.id] = true)).map(i => {
    const o = { id: i.id };
    const rot = String(i.rotulo || '').replace(/[<>]/g, '').trim().slice(0, 40);
    if (rot) o.rotulo = rot;
    if (i.oculto === true && i.id !== 'inicio' && i.id !== 'parametros') o.oculto = true; // Início e Parâmetros ficam sempre visíveis (é por Parâmetros que se desfaz)
    return o;
  });
  const valor = itens.length ? JSON.stringify(itens) : '';
  if (valor.length > 4000) throw new Error('Menu grande demais.');
  if (findBy_('CONFIGURACOES', 'CHAVE', 'MENU_PERSONALIZADO')) update_('CONFIGURACOES', 'CHAVE', 'MENU_PERSONALIZADO', { VALOR: valor }, u);
  else insert_('CONFIGURACOES', { CHAVE: 'MENU_PERSONALIZADO', VALOR: valor, DESCRICAO: padraoDesc_('MENU_PERSONALIZADO') });
  audit_(u, 'CONFIGURACOES', 'MENU', '', '', itens.length ? 'personalizado (' + itens.length + ' itens)' : 'padrão restaurado', 'MENU_PERSONALIZADO', '');
  _memo = {};
  return { ok: true, menuConfig: menuPersonalizado_() };
}
function padraoDesc_(k) { const c = CONFIG_PADRAO.find(x => x[0] === k); return c ? c[2] : ''; }

function apiAuditoriaListar_(u, p) {
  exigir_(u, DIRECAO);
  const q = String(p.texto || '').toLowerCase();
  const nomes = {};
  table_('USUARIOS').forEach(x => nomes[x.ID_USUARIO] = x.NOME);
  const rows = table_('LOG_AUDITORIA').slice(-3000).reverse()
    .map(r => Object.assign({}, r, { NOME_USUARIO: nomes[r.ID_USUARIO] || r.ID_USUARIO }))
    .filter(r => !q || JSON.stringify(r).toLowerCase().indexOf(q) >= 0);
  return rows.slice(0, 300);
}
