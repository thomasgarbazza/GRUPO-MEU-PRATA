/******************************************************************************
 * FASE 4 — CUSTOS, ORÇAMENTOS, PAGAMENTOS DE TERCEIROS E CONTRATOS
 * - materiais usados no chamado (técnico lança)
 * - até 3 orçamentos de prestadores por chamado; escolha do melhor prestador
 *   (escolher um que não é o de menor valor pede justificativa)
 * - alçada: até ALCADA_COORDENADOR o coordenador aprova; acima, só Gerente Geral/Admin
 *   (enquanto espera, o chamado fica AGUARDANDO "APROVACAO_CUSTO" e o prazo pausa)
 * - aba PAGAMENTOS_TERCEIROS: ORCAMENTO → (AGUARDANDO_APROVACAO) → A_PAGAR ("a programar") → PROGRAMADO → PAGO,
 *   com BLOQUEADO e CANCELADO. Só se programa/paga com o chamado CONCLUIDO ou FECHADO.
 *   rotinaPagamentos (12h) confirma os programados do dia ou bloqueia e avisa o coordenador.
 *   Toda mudança de situação fica em HISTORICO_PAGAMENTOS.
 * - TECNICO não vê orçamentos, aprovações nem pagamentos; só os materiais que ele mesmo lançou.
 * - alertarContratos (07h): contratos e garantias perto de vencer
 * Loja nunca vê custos.
 ******************************************************************************/

function rotasFase4_() {
  return {
    checklistSalvar: apiChecklistSalvar_, ncAbrirCorretivo: apiNcAbrirCorretivo_, equipamentoFicha: apiEquipamentoFicha_, equipamentoQr: apiEquipamentoQr_, equipamentoBaixar: apiEquipamentoBaixar_, equipamentosEtiquetas: apiEquipamentosEtiquetas_,
    materialLancar: apiMaterialLancar_, materialRemover: apiMaterialRemover_,
    orcamentoSalvar: apiOrcamentoSalvar_, orcamentoEscolher: apiOrcamentoEscolher_, aprovacaoDecidir: apiAprovacaoDecidir_,
    pagamentosListar: apiPagamentosListar_, pagamentoAtualizar: apiPagamentoAtualizar_, pagamentoPagar: apiPagamentoPagar_, pagamentoAcao: apiPagamentoAcao_
  };
}

const MAX_ORCAMENTOS = 3;
const STATUS_PAG_VALIDOS = ['A_PAGAR', 'PROGRAMADO', 'BLOQUEADO', 'PAGO']; // entram no custo do chamado
const STATUS_CHAMADO_PAGAVEL = ['CONCLUIDO', 'FECHADO'];

function formasPagamento_() {
  const l = table_('FORMAS_PAGAMENTO').filter(f => f.STATUS !== 'INATIVO').map(f => String(f.NOME).trim()).filter(Boolean);
  return l.length ? l : FORMAS_PADRAO.slice();
}
function forma_(v, obrigatoria) {
  const f = String(v || '').trim();
  if (!f) { if (obrigatoria) throw new Error('Escolha a forma de pagamento.'); return ''; }
  const ok = formasPagamento_().find(x => x.toLowerCase() === f.toLowerCase());
  if (!ok) throw new Error('Forma de pagamento inválida.');
  return ok;
}

/**
 * Com quem está o chamado: 'INTERNO' (técnico da manutenção interna), 'TERCEIRO' (técnico ou equipe de fora) ou 'SEM' (ninguém designado).
 * Interno = técnico com vínculo diferente de TERCEIRO, em equipe interna (campo VINCULO do cadastro da equipe;
 * enquanto o campo estiver vazio, vale o nome da equipe conter "interna") ou sem equipe.
 * - INTERNO: até 3 orçamentos e "Escolher este prestador".
 * - TERCEIRO: não há escolha; registra-se o VALOR COMBINADO com a equipe, e o técnico dela vê esse valor.
 */
function equipeInterna_(idEquipe) {
  if (!idEquipe) return true;
  const e = findBy_('EQUIPES', 'ID_EQUIPE', idEquipe);
  if (!e) return true;
  if (e.VINCULO) return e.VINCULO === 'INTERNA';
  return /intern/i.test(String(e.NOME_EQUIPE));
}
function modoTerceiros_(ch) {
  if (ch.ID_TECNICO) {
    const t = findBy_('TECNICOS', 'ID_TECNICO', ch.ID_TECNICO);
    if (!t) return 'SEM';
    return t.TIPO_VINCULO !== 'TERCEIRO' && equipeInterna_(t.ID_EQUIPE) ? 'INTERNO' : 'TERCEIRO';
  }
  if (ch.ID_EQUIPE) return equipeInterna_(ch.ID_EQUIPE) ? 'SEM' : 'TERCEIRO'; // equipe interna sem técnico definido: ainda não dá para escolher
  return 'SEM';
}

/** Toda mudança de situação de um pagamento/orçamento fica registrada aqui. */
function histPag_(u, pag, de, para, motivo) {
  insert_('HISTORICO_PAGAMENTOS', {
    ID_HIST_PAG: newId_('HISTORICO_PAGAMENTOS'), ID_PAGAMENTO: pag.ID_PAGAMENTO, ID_CHAMADO: pag.ID_CHAMADO, DATA_HORA: new Date(),
    STATUS_ANTERIOR: de || '', STATUS_NOVO: para, ID_USUARIO: u ? u.ID_USUARIO : 'SISTEMA', PERFIL_USUARIO: u ? u.PERFIL : 'SISTEMA', MOTIVO: txt_(motivo, 500)
  });
}

/** Linhas do histórico do chamado que falam de dinheiro (TECNICO e LOJA não veem). */
function histFinanceiro_(obs) {
  return /^(Orçamento registrado|Prestador escolhido|Custo (APROVADO|RECUSADO)|Pagamento)/.test(String(obs || '')) || /R\$\s?\d/.test(String(obs || ''));
}

function alcada_() { return Number(cfg_('ALCADA_COORDENADOR', 1000)) || 0; }
function moeda_(v) { return 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

function numeroPositivo_(v, rotulo) {
  let s = String(v === undefined || v === null ? '' : v).replace(/[R$\s]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); // "1.500,50" → 1500.50; "1500.5" fica como está
  const n = Number(s);
  if (!(n > 0)) throw new Error('Informe ' + rotulo + ' maior que zero.');
  return Math.round(n * 100) / 100;
}

function dataDia_(s, rotulo, obrigatoria) {
  if (!s) { if (obrigatoria) throw new Error('Informe ' + rotulo + '.'); return ''; }
  return inicioDia_(s);
}

/** Custo total do chamado = materiais + serviços de terceiros aprovados (a pagar ou pagos). */
function recalcularCusto_(u, ch) {
  const mat = table_('MATERIAIS_UTILIZADOS').filter(m => m.ID_CHAMADO === ch.ID_CHAMADO).reduce((s, m) => s + (Number(m.VALOR_TOTAL) || 0), 0);
  const ter = table_('PAGAMENTOS_TERCEIROS').filter(p => p.ID_CHAMADO === ch.ID_CHAMADO && STATUS_PAG_VALIDOS.indexOf(p.STATUS) >= 0).reduce((s, p) => s + (Number(p.VALOR) || 0), 0);
  const total = Math.round((mat + ter) * 100) / 100;
  if (!igual_(ch.CUSTO_TOTAL, total)) update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { CUSTO_TOTAL: total }, u);
  return total;
}

function podeMexerCusto_(u, ch) {
  return STATUS_FINAIS.indexOf(ch.STATUS) < 0 && (ehGestao_(u) || ehDoTecnico_(u, ch));
}

/* ============================== EXTRAS NA TELA DO CHAMADO ============================== */

function extrasFase4_(u, ch) {
  const r = {};
  const ck = checklistInfo_(u, ch);
  if (ck) {
    r.checklist = ck;
    r.naoConformidades = table_('NAO_CONFORMIDADES').filter(n => n.ID_CHAMADO === ch.ID_CHAMADO && n.STATUS !== 'CANCELADA')
      .map(n => ({ ID_NC: n.ID_NC, ITEM: n.ITEM_FALHO, DESCRICAO: n.DESCRICAO_NC, STATUS: n.STATUS, CORRETIVO: n.ACAO_CORRETIVA_ID_CHAMADO }));
  }
  if (u.PERFIL === 'LOJA') return r; // loja não vê materiais, custos, orçamentos nem pagamentos
  const m = mapas_();
  const mats = {};
  table_('MATERIAIS').forEach(x => mats[x.ID_MATERIAL] = x);
  const soMeus = !ehGestao_(u); // TECNICO: só os materiais (e valores) que ele mesmo lançou
  r.materiais = table_('MATERIAIS_UTILIZADOS').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && (!soMeus || x.ID_TECNICO === u.ID_TECNICO || x.ID_TECNICO === u.ID_USUARIO)).map(x => ({
    ID: x.ID_LANCAMENTO, MATERIAL: mats[x.ID_MATERIAL] ? mats[x.ID_MATERIAL].DESCRICAO : x.ID_MATERIAL, UNIDADE: mats[x.ID_MATERIAL] ? mats[x.ID_MATERIAL].UNIDADE_MEDIDA : '',
    QTD: x.QUANTIDADE, UNIT: x.VALOR_UNITARIO, TOTAL: x.VALOR_TOTAL, QUEM: m.tec[x.ID_TECNICO] || nomeAutor_(x.ID_TECNICO, m), DATA: x.DATA_LANCAMENTO, FORMA: x.FORMA_PAGAMENTO || ''
  }));
  if (soMeus) r.materiaisSoMeus = true;
  const modo = modoTerceiros_(ch);
  // técnico de equipe de fora vê o valor combinado para o serviço dele (só o valor e o serviço; nada de pagamento)
  if (u.PERFIL === 'TECNICO' && modo === 'TERCEIRO' && ehDoTecnico_(u, ch)) {
    const comb = table_('PAGAMENTOS_TERCEIROS').find(p => p.ID_CHAMADO === ch.ID_CHAMADO && p.ESCOLHIDO === 'SIM' && STATUS_PAG_VALIDOS.indexOf(p.STATUS) >= 0);
    r.valorCombinado = comb ? { VALOR: comb.VALOR, SERVICO: comb.SERVICO, CONFIRMADO: comb.CONFIRMADO_TECNICO === 'SIM', DATA_CONFIRMACAO: comb.DATA_CONFIRMACAO_TECNICO || '' } : { VALOR: 0, SERVICO: '', CONFIRMADO: false };
  }
  r.podeLancarMaterial = podeMexerCusto_(u, ch);
  if (r.podeLancarMaterial) {
    r.formas = formasPagamento_();
    r.opcoesMateriais = table_('MATERIAIS').filter(x => x.STATUS !== 'INATIVO')
      .map(x => ({ v: x.ID_MATERIAL, t: x.DESCRICAO + (x.UNIDADE_MEDIDA ? ' (' + x.UNIDADE_MEDIDA + ')' : ''), valor: x.VALOR_UNITARIO_REF }))
      .sort((a, b) => a.t.localeCompare(b.t));
  }
  if (ehGestao_(u)) {
    const apr = {};
    table_('APROVACOES_CUSTO').filter(a => a.ID_CHAMADO === ch.ID_CHAMADO).forEach(a => apr[a.ID_APROVACAO] = a);
    const orcs = table_('PAGAMENTOS_TERCEIROS').filter(p => p.ID_CHAMADO === ch.ID_CHAMADO && p.STATUS !== 'CANCELADO');
    const abertos = orcs.filter(p => p.STATUS === 'ORCAMENTO');
    const menor = abertos.length ? Math.min.apply(null, abertos.map(p => Number(p.VALOR) || 0)) : null;
    r.orcamentos = orcs.map(p => ({
      ID: p.ID_PAGAMENTO, PRESTADOR: p.PRESTADOR, SERVICO: p.SERVICO, VALOR: p.VALOR, PRAZO: p.PRAZO_EXECUCAO_DIAS, DATA_PAGAMENTO: p.DATA_PAGAMENTO,
      STATUS: p.STATUS, ESCOLHIDO: p.ESCOLHIDO === 'SIM', MOTIVO: p.MOTIVO_ESCOLHA, FORMA: p.FORMA_PAGAMENTO || '',
      CONFIRMADO_TECNICO: p.CONFIRMADO_TECNICO === 'SIM', DATA_CONFIRMACAO_TECNICO: p.DATA_CONFIRMACAO_TECNICO || '', menor: p.STATUS === 'ORCAMENTO' && Number(p.VALOR) === menor,
      aprovacao: p.ID_APROVACAO && apr[p.ID_APROVACAO] ? { STATUS: apr[p.ID_APROVACAO].STATUS, NIVEL: apr[p.ID_APROVACAO].NIVEL_NECESSARIO, JUSTIFICATIVA: apr[p.ID_APROVACAO].JUSTIFICATIVA } : null
    }));
    r.podeOrcar = STATUS_FINAIS.indexOf(ch.STATUS) < 0 && abertos.length < (modo === 'TERCEIRO' ? 1 : MAX_ORCAMENTOS) && !orcs.some(p => p.ESCOLHIDO === 'SIM' && p.STATUS !== 'CANCELADO');
    r.modoTerceiros = modo;
    if (modo === 'TERCEIRO') { const t = ch.ID_TECNICO ? findBy_('TECNICOS', 'ID_TECNICO', ch.ID_TECNICO) : null; const f = t && t.ID_FORNECEDOR ? findBy_('FORNECEDORES', 'ID_FORNECEDOR', t.ID_FORNECEDOR) : null; r.prestadorEquipe = { nome: f ? f.RAZAO_SOCIAL : (m.equipe[ch.ID_EQUIPE || (t && t.ID_EQUIPE)] || m.tec[ch.ID_TECNICO] || ''), fornecedor: f ? f.ID_FORNECEDOR : '' }; }
    r.maxOrcamentos = MAX_ORCAMENTOS;
    r.formas = formasPagamento_();
    r.alcada = alcada_();
    r.fornecedores = table_('FORNECEDORES').filter(f => f.STATUS !== 'INATIVO').map(f => ({ v: f.ID_FORNECEDOR, t: f.RAZAO_SOCIAL })).sort((a, b) => a.t.localeCompare(b.t));
    r.custoTotal = Number(ch.CUSTO_TOTAL) || 0;
    const eq = ch.ID_EQUIPAMENTO ? findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', ch.ID_EQUIPAMENTO) : null;
    const ctr = contratoAtivo_(eq, ch.ID_CATEGORIA);
    if (ctr) { const f = findBy_('FORNECEDORES', 'ID_FORNECEDOR', ctr.ID_FORNECEDOR); r.contrato = { numero: ctr.NUMERO_CONTRATO, fornecedor: f ? f.RAZAO_SOCIAL : '', idFornecedor: ctr.ID_FORNECEDOR, vencimento: ctr.DATA_VENCIMENTO }; }
  }
  return r;
}

/* ============================== MATERIAIS ============================== */

function apiMaterialLancar_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (!podeMexerCusto_(u, ch)) exigir_(u, GESTAO);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0) throw new Error('Chamado encerrado.');
  const mat = findBy_('MATERIAIS', 'ID_MATERIAL', p.material);
  if (!mat || mat.STATUS === 'INATIVO') throw new Error('Escolha o material.');
  const qtd = numeroPositivo_(p.quantidade, 'a quantidade');
  const forma = forma_(p.forma, true);
  const unit = p.valor !== '' && p.valor !== undefined && p.valor !== null ? numeroPositivo_(p.valor, 'o valor unitário') : (Number(mat.VALOR_UNITARIO_REF) || 0);
  insert_('MATERIAIS_UTILIZADOS', {
    ID_LANCAMENTO: newId_('MATERIAIS_UTILIZADOS'), ID_CHAMADO: ch.ID_CHAMADO, ID_MATERIAL: mat.ID_MATERIAL, QUANTIDADE: qtd,
    VALOR_UNITARIO: unit, VALOR_TOTAL: Math.round(qtd * unit * 100) / 100, ID_TECNICO: u.ID_TECNICO || u.ID_USUARIO, DATA_LANCAMENTO: new Date(), FORMA_PAGAMENTO: forma
  });
  audit_(u, 'MATERIAIS_UTILIZADOS', 'LANCAR', '', '', qtd + ' × ' + mat.DESCRICAO, ch.ID_CHAMADO, '');
  recalcularCusto_(u, ch);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/** Remover lançamento errado: só coordenação, com registro na auditoria. */
function apiMaterialRemover_(u, p) {
  exigir_(u, GESTAO);
  const l = findBy_('MATERIAIS_UTILIZADOS', 'ID_LANCAMENTO', p.lancamento);
  if (!l) throw new Error('Lançamento não encontrado.');
  const ch = chamadoOuErro_(u, l.ID_CHAMADO);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0) throw new Error('Chamado encerrado.');
  deleteRow_('MATERIAIS_UTILIZADOS', 'ID_LANCAMENTO', l.ID_LANCAMENTO);
  audit_(u, 'MATERIAIS_UTILIZADOS', 'REMOVER', '', l.QUANTIDADE + ' × ' + l.ID_MATERIAL + ' = ' + l.VALOR_TOTAL, '', ch.ID_CHAMADO, txt_(p.motivo, 200));
  recalcularCusto_(u, ch);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/* ============================== ORÇAMENTOS E MELHOR PRESTADOR ============================== */

function apiOrcamentoSalvar_(u, p) {
  exigir_(u, GESTAO);
  const ch = chamadoOuErro_(u, p.id);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0) throw new Error('Chamado encerrado.');
  const orcs = table_('PAGAMENTOS_TERCEIROS').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && x.STATUS !== 'CANCELADO');
  if (orcs.some(x => x.ESCOLHIDO === 'SIM')) throw new Error('O prestador deste chamado já foi escolhido.');
  const modo = modoTerceiros_(ch);
  if (modo === 'TERCEIRO' && orcs.some(x => x.STATUS === 'ORCAMENTO')) throw new Error('Este chamado já tem um valor combinado registrado.');
  if (orcs.filter(x => x.STATUS === 'ORCAMENTO').length >= MAX_ORCAMENTOS) throw new Error('Este chamado já tem ' + MAX_ORCAMENTOS + ' orçamentos.');
  let prestador = txt_(p.prestador, 120), idForn = '';
  if (p.fornecedor) {
    const f = findBy_('FORNECEDORES', 'ID_FORNECEDOR', p.fornecedor);
    if (!f || f.STATUS === 'INATIVO') throw new Error('Fornecedor inválido.');
    idForn = f.ID_FORNECEDOR; prestador = prestador || f.RAZAO_SOCIAL;
  }
  if (!prestador) throw new Error('Informe o prestador.');
  const servico = txt_(p.servico, 500);
  if (servico.replace(/^'/, '').length < 3) throw new Error('Descreva o serviço.');
  const valor = numeroPositivo_(p.valor, 'o valor');
  const prazo = p.prazo ? Math.max(0, Math.round(Number(p.prazo) || 0)) : '';
  const rec = {
    ID_PAGAMENTO: newId_('PAGAMENTOS_TERCEIROS'), ID_CHAMADO: ch.ID_CHAMADO, ID_LOJA: ch.ID_LOJA, ID_FORNECEDOR: idForn, PRESTADOR: prestador,
    SERVICO: servico, VALOR: valor, PRAZO_EXECUCAO_DIAS: prazo, DATA_PAGAMENTO: dataDia_(p.dataPagamento, 'a data para pagamento', false),
    STATUS: 'ORCAMENTO', ESCOLHIDO: 'NAO', OBSERVACAO: txt_(p.obs, 300), CRIADO_POR: u.ID_USUARIO, DATA_REGISTRO: new Date(), FORMA_PAGAMENTO: forma_(p.forma, false)
  };
  insert_('PAGAMENTOS_TERCEIROS', rec);
  histPag_(u, rec, '', 'ORCAMENTO', 'Orçamento registrado');
  audit_(u, 'PAGAMENTOS_TERCEIROS', 'ORCAMENTO', '', '', prestador + ' — ' + moeda_(valor), ch.ID_CHAMADO, servico);
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Orçamento registrado: ' + prestador + ' — ' + moeda_(valor), false);
  marcarAlteracao_();
  // chamado com equipe de fora: não há disputa de orçamentos; o valor informado já é o combinado (a alçada continua valendo)
  if (modo === 'TERCEIRO') { _memo = {}; return escolherOrcamento_(u, { pagamento: rec.ID_PAGAMENTO, motivo: 'Valor combinado com a equipe' }, true); }
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/**
 * Escolhe o melhor prestador. Valor acima da alçada escolhido por um COORDENADOR fica esperando o
 * Gerente Geral (chamado AGUARDANDO por APROVACAO_CUSTO, prazo pausado); senão fica A_PAGAR ("a programar"):
 * a data só é programada de verdade depois que o chamado for concluído.
 */
function apiOrcamentoEscolher_(u, p) { return escolherOrcamento_(u, p, false); }

function escolherOrcamento_(u, p, combinado) {
  exigir_(u, GESTAO);
  const esc = findBy_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', p.pagamento);
  if (!esc || esc.STATUS !== 'ORCAMENTO') throw new Error('Orçamento não disponível.');
  const ch = chamadoOuErro_(u, esc.ID_CHAMADO);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0) throw new Error('Chamado encerrado.');
  if (!combinado && modoTerceiros_(ch) !== 'INTERNO') throw new Error('A escolha de prestador só é feita quando o chamado está com um técnico da manutenção interna.');
  const outros = table_('PAGAMENTOS_TERCEIROS').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && x.STATUS === 'ORCAMENTO' && x.ID_PAGAMENTO !== esc.ID_PAGAMENTO);
  const menor = Math.min.apply(null, outros.map(x => Number(x.VALOR) || 0).concat([Number(esc.VALOR) || 0]));
  const motivo = txt_(p.motivo, 300);
  if ((Number(esc.VALOR) || 0) > menor && motivo.replace(/^'/, '').length < 10) {
    throw new Error('Este não é o orçamento de menor valor (' + moeda_(menor) + '). Explique o motivo da escolha (mínimo 10 caracteres).');
  }
  const dataPag = p.dataPagamento ? dataDia_(p.dataPagamento, 'a data prevista', true) : (esc.DATA_PAGAMENTO || ''); // só previsão: programar é depois da conclusão
  const formaEsc = p.forma ? forma_(p.forma, false) : (esc.FORMA_PAGAMENTO || '');
  const valor = Number(esc.VALOR) || 0;
  const precisaGG = valor > alcada_() && DIRECAO.indexOf(u.PERFIL) < 0;
  const agora = new Date();
  const idApr = newId_('APROVACOES_CUSTO');
  insert_('APROVACOES_CUSTO', {
    ID_APROVACAO: idApr, ID_CHAMADO: ch.ID_CHAMADO, DESCRICAO: txt_(esc.PRESTADOR + ' — ' + esc.SERVICO, 500), VALOR_ESTIMADO: valor,
    SOLICITADO_POR: u.ID_USUARIO, DATA_SOLICITACAO: agora, NIVEL_NECESSARIO: valor > alcada_() ? 'GERENTE_GERAL' : 'COORDENADOR',
    STATUS: precisaGG ? 'PENDENTE' : 'APROVADO', APROVADO_POR: precisaGG ? '' : u.ID_USUARIO, DATA_DECISAO: precisaGG ? '' : agora,
    JUSTIFICATIVA: precisaGG ? '' : 'Aprovado na escolha do prestador (dentro da alçada de quem escolheu)'
  });
  update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', esc.ID_PAGAMENTO, {
    ESCOLHIDO: 'SIM', MOTIVO_ESCOLHA: motivo, DATA_PAGAMENTO: dataPag, FORMA_PAGAMENTO: formaEsc, ID_APROVACAO: idApr, STATUS: precisaGG ? 'AGUARDANDO_APROVACAO' : 'A_PAGAR'
  }, u);
  histPag_(u, esc, 'ORCAMENTO', precisaGG ? 'AGUARDANDO_APROVACAO' : 'A_PAGAR', 'Prestador escolhido' + (motivo ? ': ' + String(motivo).replace(/^'/, '') : ''));
  outros.forEach(x => { update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: 'NAO_ESCOLHIDO' }, u, true); histPag_(u, x, 'ORCAMENTO', 'NAO_ESCOLHIDO', 'Outro prestador foi escolhido'); });
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Prestador escolhido: ' + esc.PRESTADOR + ' — ' + moeda_(valor) + (motivo ? ' (' + motivo + ')' : '') +
    (precisaGG ? '. Aguardando aprovação do Gerente Geral (acima da alçada de ' + moeda_(alcada_()) + ').' : ''), false);
  if (precisaGG) {
    if (ch.STATUS === 'EM_EXECUCAO' || ch.STATUS === 'PROGRAMADO') {
      const de = ch.STATUS;
      salvarChamado_(u, ch, { STATUS: 'AGUARDANDO', MOTIVO_AGUARDANDO: 'APROVACAO_CUSTO' });
      if (listaCfg_('MOTIVOS_AGUARDANDO_PAUSA_SLA').indexOf('APROVACAO_CUSTO') >= 0) PropertiesService.getScriptProperties().setProperty('PAUSA_' + ch.ID_CHAMADO, String(Date.now()));
      hist_(u, ch, de, 'AGUARDANDO', 'Aguardando aprovação de custo', true); // sem valor: a loja e o técnico veem esta linha
    }
    notificar_(idsGestao_(DIRECAO), ch, 'APROVACAO_CUSTO', 'Aprovação de custo: ' + ch.ID_CHAMADO,
      esc.PRESTADOR + ' — ' + moeda_(valor) + ' (acima da alçada de ' + moeda_(alcada_()) + ')', true, u.ID_USUARIO);
  }
  if (combinado && !precisaGG) notificar_(idsTecnico_(ch), ch, 'VALOR_COMBINADO', 'Valor combinado registrado: ' + ch.ID_CHAMADO, 'Abra o chamado e confirme o valor combinado para o serviço.', true, u.ID_USUARIO);
  recalcularCusto_(u, ch);
  marcarAlteracao_();
  return { ok: true, precisaAprovacao: precisaGG, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

function aprovacoesPendentes_(u) {
  if (!ehGestao_(u)) return [];
  const m = mapas_();
  const pags = {};
  table_('PAGAMENTOS_TERCEIROS').forEach(p => { if (p.ID_APROVACAO) pags[p.ID_APROVACAO] = p; });
  return table_('APROVACOES_CUSTO').filter(a => a.STATUS === 'PENDENTE').map(a => {
    const ch = findBy_('CHAMADOS', 'ID_CHAMADO', a.ID_CHAMADO) || {};
    return {
      ID: a.ID_APROVACAO, ID_CHAMADO: a.ID_CHAMADO, LOJA: m.loja[ch.ID_LOJA] || '', DESCRICAO: a.DESCRICAO, VALOR: a.VALOR_ESTIMADO,
      NIVEL: a.NIVEL_NECESSARIO, DATA: a.DATA_SOLICITACAO, QUEM: nomeAutor_(a.SOLICITADO_POR, m),
      podeDecidir: podeAprovar_(u, a), ID_PAGAMENTO: pags[a.ID_APROVACAO] ? pags[a.ID_APROVACAO].ID_PAGAMENTO : ''
    };
  });
}

function podeAprovar_(u, a) {
  if (DIRECAO.indexOf(u.PERFIL) >= 0) return true;
  return u.PERFIL === 'COORDENADOR' && a.NIVEL_NECESSARIO === 'COORDENADOR';
}

function apiAprovacaoDecidir_(u, p) {
  exigir_(u, GESTAO);
  const a = findBy_('APROVACOES_CUSTO', 'ID_APROVACAO', p.aprovacao);
  if (!a || a.STATUS !== 'PENDENTE') throw new Error('Aprovação não está pendente.');
  if (!podeAprovar_(u, a)) {
    audit_(u, 'APROVACOES_CUSTO', 'ACESSO_NEGADO', '', '', '', a.ID_APROVACAO, 'Valor acima da alçada');
    throw new Error('Valor acima da alçada: só o Gerente Geral ou o Admin podem decidir.');
  }
  const aprovar = p.decisao === 'APROVAR';
  const just = txt_(p.justificativa, 500);
  if (!aprovar && just.replace(/^'/, '').length < 10) throw new Error('Explique o motivo da recusa (mínimo 10 caracteres).');
  const ch = chamadoOuErro_(u, a.ID_CHAMADO);
  update_('APROVACOES_CUSTO', 'ID_APROVACAO', a.ID_APROVACAO, { STATUS: aprovar ? 'APROVADO' : 'RECUSADO', APROVADO_POR: u.ID_USUARIO, DATA_DECISAO: new Date(), JUSTIFICATIVA: just }, u);
  const pag = table_('PAGAMENTOS_TERCEIROS').find(x => x.ID_APROVACAO === a.ID_APROVACAO);
  if (pag) {
    if (aprovar) { update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', pag.ID_PAGAMENTO, { STATUS: 'A_PAGAR' }, u); histPag_(u, pag, pag.STATUS, 'A_PAGAR', 'Custo aprovado' + (just ? ': ' + String(just).replace(/^'/, '') : '')); }
    else {
      histPag_(u, pag, pag.STATUS, 'CANCELADO', 'Custo recusado: ' + String(just).replace(/^'/, ''));
      // recusado: o orçamento sai e os outros voltam a poder ser escolhidos
      update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', pag.ID_PAGAMENTO, { STATUS: 'CANCELADO', ESCOLHIDO: 'NAO' }, u);
      table_('PAGAMENTOS_TERCEIROS').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && x.STATUS === 'NAO_ESCOLHIDO')
        .forEach(x => { update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: 'ORCAMENTO' }, u, true); histPag_(u, x, 'NAO_ESCOLHIDO', 'ORCAMENTO', 'Voltou a concorrer (o escolhido foi recusado)'); });
    }
  }
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Custo ' + (aprovar ? 'APROVADO' : 'RECUSADO') + ': ' + moeda_(a.VALOR_ESTIMADO) + (just ? ' — ' + just : ''), false);
  // se o chamado estava parado esperando esta aprovação, volta a andar
  if (ch.STATUS === 'AGUARDANDO' && ch.MOTIVO_AGUARDANDO === 'APROVACAO_CUSTO') {
    const destino = ch.DATA_INICIO ? 'EM_EXECUCAO' : 'PROGRAMADO';
    const c = { STATUS: destino, MOTIVO_AGUARDANDO: '' };
    encerrarPausa_(ch, c);
    salvarChamado_(u, ch, c);
    hist_(u, ch, 'AGUARDANDO', destino, 'Retomado após decisão do custo', true);
  }
  notificar_(idsCoordenacao_(ch).concat([a.SOLICITADO_POR]), ch, 'APROVACAO_CUSTO',
    'Custo ' + (aprovar ? 'aprovado' : 'recusado') + ': ' + ch.ID_CHAMADO, moeda_(a.VALOR_ESTIMADO) + (just ? ' — ' + just : ''), true, u.ID_USUARIO);
  // o técnico é avisado sem valores
  notificar_(idsTecnico_(ch), ch, 'APROVACAO_CUSTO', 'Serviço de terceiro ' + (aprovar ? 'aprovado' : 'recusado') + ': ' + ch.ID_CHAMADO, aprovar && modoTerceiros_(ch) === 'TERCEIRO' ? 'Abra o chamado e confirme o valor combinado para o serviço.' : 'O chamado pode seguir.', true, u.ID_USUARIO);
  recalcularCusto_(u, ch);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/* ============================== PAGAMENTOS (tela própria) ============================== */

const STATUS_PAG_TELA = ['AGUARDANDO_APROVACAO', 'A_PAGAR', 'PROGRAMADO', 'BLOQUEADO', 'PAGO', 'CANCELADO'];

/** O que dá para fazer com um pagamento, conforme a situação dele e a do chamado. */
function acoesPagamento_(x, concluido, u) {
  const direcao = !!u && DIRECAO.indexOf(u.PERFIL) >= 0; // Admin e Gerente Geral: mexem também no que já foi pago
  const gestao = !!u && GESTAO.indexOf(u.PERFIL) >= 0;   // Coordenador para cima: bloqueia o que está programado
  if (x.STATUS === 'A_PAGAR') return concluido ? ['PROGRAMAR', 'CANCELAR'] : ['CANCELAR'];
  if (x.STATUS === 'PROGRAMADO') return (concluido ? ['PAGAR'] : []).concat(['REPROGRAMAR'], gestao ? ['BLOQUEAR'] : [], ['CANCELAR']);
  if (x.STATUS === 'PAGO') return direcao ? ['BLOQUEAR', 'CANCELAR'] : [];
  if (x.STATUS === 'BLOQUEADO') return (concluido ? ['DESBLOQUEAR', 'REPROGRAMAR'] : []).concat(['CANCELAR']);
  return [];
}

function apiPagamentosListar_(u, p) {
  exigir_(u, GESTAO);
  const m = mapas_(), agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const em7 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 7);
  const mes = Utilities.formatDate(agora, TZ, 'yyyy-MM');
  const stCh = {};
  table_('CHAMADOS').forEach(c => stCh[c.ID_CHAMADO] = c.STATUS);
  const concl = x => STATUS_CHAMADO_PAGAVEL.indexOf(stCh[x.ID_CHAMADO]) >= 0;
  const todos = table_('PAGAMENTOS_TERCEIROS').filter(x => STATUS_PAG_TELA.indexOf(x.STATUS) >= 0);
  const vivos = todos.filter(x => x.STATUS !== 'CANCELADO');
  const soma = l => Math.round(l.reduce((s, x) => s + (Number(x.VALOR) || 0), 0) * 100) / 100;
  const de = st => vivos.filter(x => x.STATUS === st);
  let lista = p.status ? todos.filter(x => x.STATUS === p.status) : vivos; // cancelados só aparecem quando filtrados
  if (p.loja) lista = lista.filter(x => x.ID_LOJA === p.loja);
  // Mês do pagamento: pago → data em que foi pago; senão → data programada (ou a previsão); sem data → mês do registro
  const mesDe = x => { const d = x.STATUS === 'PAGO' && x.DATA_PAGO instanceof Date ? x.DATA_PAGO : x.DATA_PAGAMENTO instanceof Date ? x.DATA_PAGAMENTO : x.DATA_REGISTRO; return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM') : ''; };
  const mesesSet = {};
  mesesSet[mes] = true;
  todos.forEach(x => { const k = mesDe(x); if (k) mesesSet[k] = true; });
  const mesFiltro = /^\d{4}-\d{2}$/.test(String(p.mes || '')) ? String(p.mes) : '';
  if (mesFiltro) lista = lista.filter(x => mesDe(x) === mesFiltro);
  if (p.q) { const q = String(p.q).toLowerCase(); lista = lista.filter(x => (x.PRESTADOR + ' ' + x.SERVICO + ' ' + x.ID_CHAMADO + ' ' + x.NUMERO_NF).toLowerCase().indexOf(q) >= 0); }
  const ordemSt = { BLOQUEADO: 0, AGUARDANDO_APROVACAO: 1, A_PAGAR: 2, PROGRAMADO: 3, PAGO: 4, CANCELADO: 5 };
  const t = d => d instanceof Date ? d.getTime() : 9e15;
  lista = lista.slice().sort((a, b) => (ordemSt[a.STATUS] - ordemSt[b.STATUS]) || (a.STATUS === 'PAGO' ? t(b.DATA_PAGO) - t(a.DATA_PAGO) : t(a.DATA_PAGAMENTO) - t(b.DATA_PAGAMENTO)));
  // ranking dos prestadores: nota média das lojas nos chamados deles, depois quantidade de serviços
  const aval = {};
  table_('AVALIACOES').forEach(a => aval[a.ID_CHAMADO] = Number(a.NOTA_ESTRELAS) || 0);
  const rank = {};
  vivos.forEach(x => {
    const k = x.ID_FORNECEDOR || ('N:' + String(x.PRESTADOR).toLowerCase());
    const r = rank[k] = rank[k] || { nome: x.PRESTADOR, servicos: 0, total: 0, notas: [] };
    r.servicos++; r.total += Number(x.VALOR) || 0;
    if (aval[x.ID_CHAMADO]) r.notas.push(aval[x.ID_CHAMADO]);
  });
  const ranking = Object.keys(rank).map(k => {
    const r = rank[k];
    // nota 0 = ainda sem avaliação (não usar null: o Google remove o campo no caminho até a tela)
    return { nome: r.nome, servicos: r.servicos, total: Math.round(r.total * 100) / 100, nota: r.notas.length ? Math.round(r.notas.reduce((s, n) => s + n, 0) / r.notas.length * 10) / 10 : 0, avaliacoes: r.notas.length };
  }).sort((a, b) => (b.nota - a.nota) || (b.servicos - a.servicos)).slice(0, 3);
  const hist = {};
  const itens = lista.slice(0, 300);
  const ids = {};
  itens.forEach(x => ids[x.ID_PAGAMENTO] = true);
  table_('HISTORICO_PAGAMENTOS').forEach(h => {
    if (!ids[h.ID_PAGAMENTO]) return;
    (hist[h.ID_PAGAMENTO] = hist[h.ID_PAGAMENTO] || []).push({ DATA: h.DATA_HORA, DE: h.STATUS_ANTERIOR, PARA: h.STATUS_NOVO, QUEM: nomeAutor_(h.ID_USUARIO, m), MOTIVO: h.MOTIVO });
  });
  const diasAlerta = c => Number(c.ALERTA_VENCIMENTO_DIAS || 30);
  const prog = de('PROGRAMADO');
  return {
    resumo: {
      aProgramar: soma(de('A_PAGAR')), qtdAProgramar: de('A_PAGAR').length, qtdProntos: de('A_PAGAR').filter(concl).length,
      programado: soma(prog), qtdProgramado: prog.length,
      bloqueado: soma(de('BLOQUEADO')), qtdBloqueado: de('BLOQUEADO').length,
      em7dias: soma(prog.filter(x => x.DATA_PAGAMENTO instanceof Date && x.DATA_PAGAMENTO <= em7)),
      pagoNoMes: soma(de('PAGO').filter(x => x.DATA_PAGO instanceof Date && Utilities.formatDate(x.DATA_PAGO, TZ, 'yyyy-MM') === mes))
    },
    // total do que está na lista (com os filtros escolhidos), separado por situação
    totalFiltro: { valor: soma(lista), qtd: lista.length, pago: soma(lista.filter(x => x.STATUS === 'PAGO')), aPagar: soma(lista.filter(x => ['A_PAGAR', 'PROGRAMADO', 'BLOQUEADO', 'AGUARDANDO_APROVACAO'].indexOf(x.STATUS) >= 0)) },
    meses: Object.keys(mesesSet).sort().reverse(),
    mesAtual: mes,
    itens: itens.map(x => ({
      ID: x.ID_PAGAMENTO, ID_CHAMADO: x.ID_CHAMADO, LOJA: m.loja[x.ID_LOJA] || '', PRESTADOR: x.PRESTADOR, SERVICO: x.SERVICO, VALOR: x.VALOR,
      DATA_PAGAMENTO: x.DATA_PAGAMENTO, STATUS: x.STATUS, NUMERO_NF: x.NUMERO_NF, DATA_PAGO: x.DATA_PAGO, FORMA: x.FORMA_PAGAMENTO || '',
      STATUS_CHAMADO: stCh[x.ID_CHAMADO] || 'EXCLUIDO', concluido: concl(x), acoes: acoesPagamento_(x, concl(x), u), historico: hist[x.ID_PAGAMENTO] || []
    })),
    aprovacoes: aprovacoesPendentes_(u),
    ranking: ranking,
    contratos: table_('CONTRATOS').filter(c => c.STATUS !== 'INATIVO' && c.DATA_VENCIMENTO instanceof Date &&
      c.DATA_VENCIMENTO <= new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + diasAlerta(c)))
      .map(c => { const f = findBy_('FORNECEDORES', 'ID_FORNECEDOR', c.ID_FORNECEDOR); return { NUMERO: c.NUMERO_CONTRATO, OBJETO: c.OBJETO, FORNECEDOR: f ? f.RAZAO_SOCIAL : '', VENCIMENTO: c.DATA_VENCIMENTO, vencido: c.DATA_VENCIMENTO < hoje }; })
      .sort((a, b) => a.VENCIMENTO - b.VENCIMENTO),
    lojas: opcoesRef_(u, 'ID_LOJA'),
    formas: formasPagamento_(),
    status: STATUS_PAG_TELA,
    alcada: alcada_()
  };
}

/** Nota fiscal, observação e forma de pagamento (a data muda só por "programar"/"reprogramar"). */
function apiPagamentoAtualizar_(u, p) {
  exigir_(u, GESTAO);
  const x = findBy_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', p.pagamento);
  if (!x || ['A_PAGAR', 'AGUARDANDO_APROVACAO', 'PROGRAMADO', 'BLOQUEADO'].indexOf(x.STATUS) < 0) throw new Error('Pagamento não pode ser alterado.');
  const c = {};
  if (p.nf !== undefined) c.NUMERO_NF = txt_(p.nf, 60);
  if (p.obs !== undefined) c.OBSERVACAO = txt_(p.obs, 300);
  if (p.forma !== undefined && p.forma !== '') c.FORMA_PAGAMENTO = forma_(p.forma, false);
  update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, c, u);
  marcarAlteracao_();
  return { ok: true };
}

/**
 * Programar, reprogramar, desbloquear, cancelar ou confirmar um pagamento (Coordenador para cima).
 * Informar a data NÃO paga: fica PROGRAMADO. Programar e pagar só com o chamado CONCLUIDO ou FECHADO.
 */
function apiPagamentoAcao_(u, p) {
  exigir_(u, GESTAO);
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    _memo = {};
    const x = findBy_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', p.pagamento);
    if (!x) throw new Error('Pagamento não encontrado.');
    const ch = findBy_('CHAMADOS', 'ID_CHAMADO', x.ID_CHAMADO);
    const concluido = !!ch && STATUS_CHAMADO_PAGAVEL.indexOf(ch.STATUS) >= 0;
    const acao = String(p.acao || '');
    if (acoesPagamento_(x, concluido, u).indexOf(acao) < 0) {
      if (x.STATUS === 'PAGO' && (acao === 'BLOQUEAR' || acao === 'CANCELAR') && DIRECAO.indexOf(u.PERFIL) < 0) {
        audit_(u, 'PAGAMENTOS_TERCEIROS', 'ACESSO_NEGADO', 'STATUS', x.STATUS, acao, x.ID_PAGAMENTO, 'Só Admin e Gerente Geral');
        throw new Error('Só o Admin e o Gerente Geral podem bloquear ou cancelar um pagamento já confirmado.');
      }
      if (!concluido && ['PROGRAMAR', 'PAGAR', 'DESBLOQUEAR', 'REPROGRAMAR'].indexOf(acao) >= 0 && ['A_PAGAR', 'PROGRAMADO', 'BLOQUEADO'].indexOf(x.STATUS) >= 0) {
        throw new Error('O chamado ' + x.ID_CHAMADO + ' ainda não foi concluído. O pagamento só pode ser programado ou confirmado depois da conclusão.');
      }
      throw new Error('Ação não permitida para este pagamento na situação atual.');
    }
    const motivo = txt_(p.motivo, 500), motivoLimpo = motivo.replace(/^'/, '');
    const exigeMotivo = ['REPROGRAMAR', 'DESBLOQUEAR', 'CANCELAR', 'BLOQUEAR'].indexOf(acao) >= 0;
    if (exigeMotivo && motivoLimpo.length < 10) throw new Error('Informe o motivo (mínimo 10 caracteres).');
    const agora = new Date(), hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    const c = {};
    let texto = '';
    if (acao === 'PROGRAMAR' || acao === 'REPROGRAMAR') {
      const data = dataDia_(p.data, 'a data do pagamento', true);
      if (data < hoje) throw new Error('A data do pagamento não pode ser anterior a hoje.');
      c.STATUS = 'PROGRAMADO'; c.DATA_PAGAMENTO = data;
      c.FORMA_PAGAMENTO = forma_(p.forma || x.FORMA_PAGAMENTO, true);
      texto = 'Pagamento ' + (acao === 'PROGRAMAR' ? 'programado' : 'reprogramado') + ' para ' + dataBr_(data);
    } else if (acao === 'DESBLOQUEAR') {
      c.STATUS = 'PROGRAMADO';
      if (p.data) { const d2 = dataDia_(p.data, 'a data do pagamento', true); if (d2 < hoje) throw new Error('A data do pagamento não pode ser anterior a hoje.'); c.DATA_PAGAMENTO = d2; }
      texto = 'Pagamento desbloqueado';
    } else if (acao === 'CANCELAR') {
      c.STATUS = 'CANCELADO';
      texto = x.STATUS === 'PAGO' ? 'Pagamento confirmado foi cancelado' : 'Pagamento cancelado';
    } else if (acao === 'BLOQUEAR') {
      c.STATUS = 'BLOQUEADO';
      texto = x.STATUS === 'PAGO' ? 'Pagamento confirmado foi bloqueado' : 'Pagamento bloqueado';
    } else if (acao === 'PAGAR') {
      c.STATUS = 'PAGO'; c.DATA_PAGO = p.dataPago ? inicioDia_(p.dataPago) : agora; c.PAGO_POR = u.ID_USUARIO;
      if (c.DATA_PAGO > agora) throw new Error('A data do pagamento não pode ser no futuro.');
      if (p.forma || !x.FORMA_PAGAMENTO) c.FORMA_PAGAMENTO = forma_(p.forma, true);
      texto = 'Pagamento confirmado';
    }
    if (p.nf !== undefined && p.nf !== '') c.NUMERO_NF = txt_(p.nf, 60);
    const eraPago = x.STATUS === 'PAGO';
    if (eraPago && c.STATUS !== 'PAGO') { c.DATA_PAGO = ''; c.PAGO_POR = ''; } // deixou de estar pago
    update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, c, u);
    histPag_(u, x, x.STATUS, c.STATUS, texto + (motivoLimpo ? ' — ' + motivoLimpo : ''));
    // bloqueio, ou cancelamento de pagamento já confirmado: avisa Admin, Gerente Geral e Coordenador
    if (acao === 'BLOQUEAR' || (acao === 'CANCELAR' && eraPago)) {
      try {
        notificar_(idsGestao_(GESTAO), ch || { ID_CHAMADO: x.ID_CHAMADO, ID_LOJA: x.ID_LOJA }, acao === 'BLOQUEAR' ? 'PAGAMENTO_BLOQUEADO' : 'PAGAMENTO_CANCELADO', texto + ': ' + x.ID_CHAMADO,
          x.PRESTADOR + ' — ' + moeda_(x.VALOR) + '. Por ' + u.NOME + '. Motivo: ' + motivoLimpo, true, u.ID_USUARIO);
      } catch (e) { console.error('aviso de pagamento', e); }
    }
    audit_(u, 'PAGAMENTOS_TERCEIROS', 'PAGAMENTO_' + acao, 'STATUS', x.STATUS, c.STATUS, x.ID_PAGAMENTO, texto + (motivoLimpo ? ' — ' + motivoLimpo : ''));
    if (ch) {
      hist_(u, ch, ch.STATUS, ch.STATUS, texto + ': ' + x.PRESTADOR + ' — ' + moeda_(x.VALOR) + (motivoLimpo ? ' (' + motivoLimpo + ')' : ''), false);
      recalcularCusto_(u, ch);
    }
    marcarAlteracao_();
    return { ok: true, status: c.STATUS };
  } finally {
    lock.releaseLock();
  }
}

/** Compatibilidade com a tela antiga: "marcar pago" = ação PAGAR. */
function apiPagamentoPagar_(u, p) {
  return apiPagamentoAcao_(u, { pagamento: p.pagamento, acao: 'PAGAR', dataPago: p.dataPago, nf: p.nf, forma: p.forma });
}

/* ============================== ROTINA: PAGAMENTOS PROGRAMADOS (12h) ============================== */

/**
 * Todo dia às 12h: pagamento PROGRAMADO com data até hoje vira PAGO se o chamado está CONCLUIDO ou FECHADO;
 * senão vira BLOQUEADO e o coordenador é avisado para verificar.
 */
function rotinaPagamentos() {
  _memo = {};
  const agora = new Date();
  const fimHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59);
  let pagos = 0, bloqueados = 0;
  table_('PAGAMENTOS_TERCEIROS').filter(x => x.STATUS === 'PROGRAMADO' && x.DATA_PAGAMENTO instanceof Date && x.DATA_PAGAMENTO <= fimHoje).forEach(x => {
    const ch = findBy_('CHAMADOS', 'ID_CHAMADO', x.ID_CHAMADO);
    if (ch && STATUS_CHAMADO_PAGAVEL.indexOf(ch.STATUS) >= 0) {
      update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: 'PAGO', DATA_PAGO: agora, PAGO_POR: 'SISTEMA' }, null);
      histPag_(null, x, 'PROGRAMADO', 'PAGO', 'Confirmado pela rotina das 12h (chamado ' + ch.STATUS + ')');
      hist_(null, ch, ch.STATUS, ch.STATUS, 'Pagamento confirmado pela rotina: ' + x.PRESTADOR + ' — ' + moeda_(x.VALOR), false);
      pagos++;
    } else {
      const motivo = ch ? 'chamado está ' + ch.STATUS + ' (não concluído)' : 'chamado não existe mais';
      update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: 'BLOQUEADO' }, null);
      histPag_(null, x, 'PROGRAMADO', 'BLOQUEADO', 'Bloqueado pela rotina das 12h: ' + motivo);
      const alvo = ch || { ID_CHAMADO: x.ID_CHAMADO, ID_LOJA: x.ID_LOJA };
      if (ch) hist_(null, ch, ch.STATUS, ch.STATUS, 'Pagamento bloqueado pela rotina: ' + x.PRESTADOR + ' — ' + moeda_(x.VALOR), false);
      try {
        notificar_(ch ? idsCoordenacao_(ch) : idsGestao_(['COORDENADOR']), alvo, 'PAGAMENTO_BLOQUEADO', 'Pagamento bloqueado: ' + x.ID_CHAMADO,
          x.PRESTADOR + ' — ' + moeda_(x.VALOR) + ', programado para ' + dataBr_(x.DATA_PAGAMENTO) + ': ' + motivo + '. Verifique em "Pagamentos a terceiros".', true);
      } catch (e) { console.error('aviso de pagamento bloqueado', e); }
      bloqueados++;
    }
  });
  if (pagos || bloqueados) marcarAlteracao_();
  try { enviarFilaEmails_(); } catch (e) { console.error('fila de e-mails', e); }
  return { pagos: pagos, bloqueados: bloqueados };
}

/**
 * Ajuste único (roda em "Instalar / atualizar estrutura"): adapta os pagamentos antigos às regras novas.
 * PAGO com chamado ainda não concluído volta a PROGRAMADO; "a pagar" com data e chamado concluído vira PROGRAMADO.
 */
function ajustePagamentosV2_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('AJUSTE_PAG_V2')) return '';
  const st = {};
  table_('CHAMADOS').forEach(c => st[c.ID_CHAMADO] = c.STATUS);
  let voltaram = 0, programados = 0;
  table_('PAGAMENTOS_TERCEIROS').forEach(x => {
    const concl = STATUS_CHAMADO_PAGAVEL.indexOf(st[x.ID_CHAMADO]) >= 0;
    if (x.STATUS === 'PAGO' && st[x.ID_CHAMADO] && !concl) {
      const para = x.DATA_PAGAMENTO instanceof Date ? 'PROGRAMADO' : 'A_PAGAR';
      update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: para, DATA_PAGO: '', PAGO_POR: '' }, null);
      histPag_(null, x, 'PAGO', para, 'Ajuste das regras: estava pago com o chamado ainda não concluído');
      voltaram++;
    } else if (x.STATUS === 'A_PAGAR' && x.DATA_PAGAMENTO instanceof Date && concl) {
      update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, { STATUS: 'PROGRAMADO' }, null);
      histPag_(null, x, 'A_PAGAR', 'PROGRAMADO', 'Ajuste das regras: já tinha data e o chamado está concluído');
      programados++;
    }
  });
  props.setProperty('AJUSTE_PAG_V2', new Date().toISOString());
  return (voltaram || programados) ? 'Pagamentos ajustados às regras novas: ' + voltaram + ' voltaram de PAGO para programado; ' + programados + ' passaram a PROGRAMADO' : '';
}

/* ============================== ROTINA: CONTRATOS E GARANTIAS (07h) ============================== */

function alertarContratos() {
  _memo = {};
  const hoje = new Date();
  const props = PropertiesService.getScriptProperties();
  const marcas = props.getProperties();
  const dir = idsGestao_(DIRECAO);
  let n = 0;
  table_('CONTRATOS').filter(c => c.STATUS !== 'INATIVO' && c.DATA_VENCIMENTO instanceof Date).forEach(c => {
    const dias = Math.ceil((c.DATA_VENCIMENTO - hoje) / 864e5);
    const limite = Number(c.ALERTA_VENCIMENTO_DIAS || 30);
    const k = 'CTR_' + c.ID_CONTRATO, marca = String(c.DATA_VENCIMENTO.getTime());
    if (dias <= limite && marcas[k] !== marca) {
      const f = findBy_('FORNECEDORES', 'ID_FORNECEDOR', c.ID_FORNECEDOR);
      notificar_(dir.concat(c.ID_RESPONSAVEL ? [c.ID_RESPONSAVEL] : []), null, 'CONTRATO', 'Contrato ' + (dias < 0 ? 'vencido' : 'a vencer') + ': ' + c.NUMERO_CONTRATO,
        (f ? f.RAZAO_SOCIAL + ' — ' : '') + String(c.OBJETO || '').slice(0, 120) + ' — vence em ' + dataBr_(c.DATA_VENCIMENTO), true);
      props.setProperty(k, marca); n++;
    }
  });
  const m = mapas_();
  table_('EQUIPAMENTOS').filter(e => equipamentoEmUso_(e) && e.DATA_FIM_GARANTIA instanceof Date).forEach(e => {
    const dias = Math.ceil((e.DATA_FIM_GARANTIA - hoje) / 864e5);
    const k = 'GAR_' + e.ID_EQUIPAMENTO, marca = String(e.DATA_FIM_GARANTIA.getTime());
    if (dias >= 0 && dias <= 30 && marcas[k] !== marca) {
      notificar_(idsGestao_(['COORDENADOR']).concat(dir), null, 'GARANTIA', 'Garantia acabando: ' + e.NOME_EQUIPAMENTO,
        (m.loja[e.ID_LOJA] || '') + ' — garantia até ' + dataBr_(e.DATA_FIM_GARANTIA), false);
      props.setProperty(k, marca); n++;
    }
  });
  enviarFilaEmails_();
  return n;
}
