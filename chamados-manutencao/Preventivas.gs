/******************************************************************************
 * FASE 4 — PREVENTIVAS, CHECKLISTS E FICHA DO EQUIPAMENTO
 * - gerarPreventivas (05h): abre o chamado da preventiva sozinho, com antecedência
 * - ao FECHAR (ou cancelar/excluir) o chamado: calcula a próxima data
 * - checklist item a item (OK/NOK/NA, número, foto); NOK vira não conformidade
 * - ficha do equipamento com histórico, garantia, contrato e QR Code
 ******************************************************************************/

const MESES_PERIODICIDADE = { MENSAL: 1, BIMESTRAL: 2, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };
const DIAS_PERIODICIDADE = { SEMANAL: 7, QUINZENAL: 15 };
const TIPOS_ITEM = ['OK_NOK', 'NUMERO', 'FOTO'];

/** Soma um ciclo da periodicidade (PERIODICIDADE_DIAS, se preenchido, tem prioridade). */
function somarCiclo_(pv, base) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const dias = Number(pv.PERIODICIDADE_DIAS || 0) || DIAS_PERIODICIDADE[pv.PERIODICIDADE] || 0;
  if (dias > 0) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias);
  const m = MESES_PERIODICIDADE[pv.PERIODICIDADE] || 1;
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + m + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + m, Math.min(d.getDate(), ultimoDia));
}

/** Próxima data a partir da data planejada (mantém o ritmo do calendário), sempre no futuro. */
function proximaData_(pv) {
  const hoje = new Date(); const hojeIni = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  let d = pv.PROXIMA_EXECUCAO instanceof Date ? pv.PROXIMA_EXECUCAO : hojeIni;
  for (let i = 0; i < 400; i++) { d = somarCiclo_(pv, d); if (d > hojeIni) return d; }
  return d;
}

/* ============================== ROTINA: ABRIR PREVENTIVAS (05h) ============================== */

function gerarPreventivas() {
  _memo = {};
  const hoje = new Date();
  const hojeIni = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const emAberto = {};
  table_('CHAMADOS').forEach(c => { if (c.ID_PREVENTIVA && STATUS_FINAIS.indexOf(c.STATUS) < 0) emAberto[c.ID_PREVENTIVA] = true; });
  let n = 0;
  table_('MANUTENCOES_PERIODICAS').filter(pv => pv.STATUS !== 'INATIVO' && pv.PROXIMA_EXECUCAO instanceof Date && !emAberto[pv.ID_PREVENTIVA]).forEach(pv => {
    const aviso = new Date(pv.PROXIMA_EXECUCAO.getFullYear(), pv.PROXIMA_EXECUCAO.getMonth(), pv.PROXIMA_EXECUCAO.getDate() - Number(pv.ANTECEDENCIA_ALERTA_DIAS || 0));
    if (aviso > hojeIni) return;
    if (pv.ID_EQUIPAMENTO) { const e = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', pv.ID_EQUIPAMENTO); if (e && !equipamentoEmUso_(e)) return; } // equipamento baixado ou inativo: não abre preventiva
    try { criarChamadoPreventiva_(pv); n++; } catch (e) {
      console.error('preventiva ' + pv.ID_PREVENTIVA, e);
      audit_(null, 'PREVENTIVAS', 'ERRO_AO_ABRIR', '', '', '', pv.ID_PREVENTIVA, e.message);
    }
  });
  if (n) marcarAlteracao_();
  return n;
}

function criarChamadoPreventiva_(pv) {
  const loja = findBy_('LOJAS', 'ID_LOJA', pv.ID_LOJA);
  if (!loja) throw new Error('Loja da preventiva não encontrada.');
  const eq = pv.ID_EQUIPAMENTO ? findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', pv.ID_EQUIPAMENTO) : null;
  const ck = pv.ID_CHECKLIST ? findBy_('CHECKLISTS', 'ID_CHECKLIST', pv.ID_CHECKLIST) : null;
  const idCat = (eq && eq.ID_CATEGORIA) || (ck && ck.ID_CATEGORIA) || '';
  if (!idCat) throw new Error('Preventiva sem categoria: informe o equipamento ou um checklist com categoria.');
  const agora = new Date();
  const id = newIdChamado_();
  // prazo = dia planejado às 18h (se já passou, 1 dia útil a partir de agora)
  const planejado = new Date(pv.PROXIMA_EXECUCAO.getFullYear(), pv.PROXIMA_EXECUCAO.getMonth(), pv.PROXIMA_EXECUCAO.getDate(), 18, 0);
  const prazo = planejado > agora ? planejado : somarHorasSla_(agora, 24, pv.ID_LOJA, false);
  const desc = 'Manutenção preventiva ' + String(pv.PERIODICIDADE || '').toLowerCase() + (eq ? ' — ' + eq.NOME_EQUIPAMENTO : '') +
    (ck ? '. Checklist: ' + ck.TITULO : '') + '. Data prevista: ' + dataBr_(pv.PROXIMA_EXECUCAO) + '.';
  const ch = {
    ID_CHAMADO: id, DATA_HORA_ABERTURA: agora, ORIGEM: 'PREVENTIVA', ID_LOJA: pv.ID_LOJA, ID_SOLICITANTE: 'SISTEMA',
    ID_EQUIPAMENTO: pv.ID_EQUIPAMENTO || '', LOCAL: eq ? eq.LOCAL : '', ID_CATEGORIA: idCat, ID_SUBCATEGORIA: eq ? (eq.ID_SUBCATEGORIA || '') : '',
    TIPO_MANUTENCAO: 'PREVENTIVA', ID_PREVENTIVA: pv.ID_PREVENTIVA, DESCRICAO: txt_(desc, 3000), URGENCIA_LOJA: 'MEDIA', PRIORIDADE: 'MEDIA',
    CRITICIDADE: eq ? eq.CRITICIDADE : '', STATUS: 'ABERTO', ID_EQUIPE: pv.ID_EQUIPE || '',
    PRAZO_ORIGINAL: prazo, PRAZO_VIGENTE: prazo, PRAZO_1O_ATENDIMENTO: prazo, SLA_PAUSADO_MIN: 0, REINCIDENTE: 'NAO', DATA_ULTIMA_ATUALIZACAO: agora
  };
  insert_('CHAMADOS', ch);
  hist_(null, ch, '', 'ABERTO', 'Aberto automaticamente pela preventiva ' + pv.ID_PREVENTIVA, true);
  update_('MANUTENCOES_PERIODICAS', 'ID_PREVENTIVA', pv.ID_PREVENTIVA, { ULTIMO_ID_CHAMADO: id }, null, true);
  audit_(null, 'CHAMADOS', 'CRIAR_PREVENTIVA', '', '', id, id, pv.ID_PREVENTIVA);
  notificar_(idsCoordenacao_(ch).concat(idsTecnico_(ch)), ch, 'PREVENTIVA', 'Preventiva aberta: ' + id, loja.NOME_LOJA + ' — ' + desc, false);
  return id;
}

/** Chamado de preventiva saiu de circulação: grava a execução (se fechou) e calcula a próxima data. */
function atualizarPreventiva_(ch) {
  if (!ch || !ch.ID_PREVENTIVA) return;
  const pv = findBy_('MANUTENCOES_PERIODICAS', 'ID_PREVENTIVA', ch.ID_PREVENTIVA);
  if (!pv) return;
  const c = { PROXIMA_EXECUCAO: proximaData_(pv) };
  if (ch.STATUS === 'FECHADO') c.ULTIMA_EXECUCAO = ch.DATA_CONCLUSAO ? new Date(ch.DATA_CONCLUSAO) : new Date();
  update_('MANUTENCOES_PERIODICAS', 'ID_PREVENTIVA', pv.ID_PREVENTIVA, c, null);
}

/* ============================== CHECKLISTS ============================== */

/** Editor visual manda a lista de itens; aqui ela é conferida e numerada. */
function validarItensChecklist_(json) {
  let itens;
  try { itens = JSON.parse(String(json || '[]')); } catch (e) { throw new Error('Lista de itens inválida.'); }
  if (!Array.isArray(itens) || !itens.length) throw new Error('O checklist precisa de pelo menos 1 item.');
  let maior = 0;
  itens.forEach(i => { if (Number(i.id) > maior) maior = Number(i.id); });
  const limpos = itens.map(i => {
    const texto = String(i.item || '').trim().slice(0, 200);
    if (!texto) throw new Error('Há um item sem descrição.');
    const tipo = TIPOS_ITEM.indexOf(i.tipo) >= 0 ? i.tipo : 'OK_NOK';
    // obrigatorio: definido por item no editor (Coordenador para cima); sem a marca, vale obrigatório
    return { id: Number(i.id) > 0 ? Number(i.id) : ++maior, item: texto, tipo: tipo, obrigatorio: i.obrigatorio !== false };
  });
  const ids = limpos.map(i => i.id);
  if (new Set(ids).size !== ids.length) throw new Error('Itens com número repetido.');
  return JSON.stringify(limpos);
}

function modeloChecklist_(ch) {
  if (!ch.ID_PREVENTIVA) return null;
  const pv = findBy_('MANUTENCOES_PERIODICAS', 'ID_PREVENTIVA', ch.ID_PREVENTIVA);
  if (!pv || !pv.ID_CHECKLIST) return null;
  const ck = findBy_('CHECKLISTS', 'ID_CHECKLIST', pv.ID_CHECKLIST);
  if (!ck) return null;
  let itens = [];
  try { itens = JSON.parse(ck.ITENS_JSON || '[]'); } catch (e) { itens = []; }
  return { ck: ck, itens: itens };
}

function itemRespondido_(it, r) {
  if (!r) return false;
  if (r.RESPOSTA === 'NA') return true;
  if (it.tipo === 'NUMERO') return r.VALOR_MEDIDO !== '' && r.VALOR_MEDIDO !== null && r.VALOR_MEDIDO !== undefined;
  if (it.tipo === 'FOTO') return !!r.ID_ANEXO;
  return r.RESPOSTA === 'OK' || r.RESPOSTA === 'NOK';
}

/** Checklist do chamado para a tela (null se o chamado não tem checklist). */
function checklistInfo_(u, ch) {
  const mod = modeloChecklist_(ch);
  if (!mod) return null;
  const resp = {};
  table_('CHECKLIST_EXECUCOES').filter(e => e.ID_CHAMADO === ch.ID_CHAMADO).forEach(e => resp[String(e.ITEM_ID)] = e);
  const itens = mod.itens.map(it => {
    const r = resp[String(it.id)];
    return { id: it.id, item: it.item, tipo: it.tipo, obrigatorio: it.obrigatorio !== false, resposta: r ? r.RESPOSTA : '', valor: r ? r.VALOR_MEDIDO : '', obs: r ? r.OBSERVACAO : '', idAnexo: r ? r.ID_ANEXO : '', ok: itemRespondido_(it, r) };
  });
  // só os itens obrigatórios travam a conclusão
  const pend = itens.filter(i => i.obrigatorio && !i.ok).length;
  return {
    titulo: mod.ck.TITULO, versao: mod.ck.VERSAO, itens: itens, completo: pend === 0, pendentes: pend,
    obrigatorios: itens.filter(i => i.obrigatorio).length, preenchidos: itens.filter(i => i.ok).length,
    podeEditar: !!u && STATUS_SEM_RELOGIO.indexOf(ch.STATUS) < 0 && (ehDoTecnico_(u, ch) || ehGestao_(u))
  };
}

function apiChecklistSalvar_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  const info = checklistInfo_(u, ch);
  if (!info) throw new Error('Este chamado não tem checklist.');
  if (!info.podeEditar) { exigir_(u, GESTAO); throw new Error('Checklist fechado para edição.'); }
  const mod = modeloChecklist_(ch);
  const porId = {};
  mod.itens.forEach(i => porId[String(i.id)] = i);
  const existentes = {};
  table_('CHECKLIST_EXECUCOES').filter(e => e.ID_CHAMADO === ch.ID_CHAMADO).forEach(e => existentes[String(e.ITEM_ID)] = e);
  const agora = new Date();
  const novos = [];
  (p.respostas || []).forEach(r => {
    const it = porId[String(r.itemId)];
    if (!it) return;
    const resposta = ['OK', 'NOK', 'NA'].indexOf(r.resposta) >= 0 ? r.resposta : '';
    let valor = '';
    if (it.tipo === 'NUMERO' && r.valor !== '' && r.valor !== undefined && r.valor !== null) {
      valor = Number(String(r.valor).replace(',', '.'));
      if (isNaN(valor)) throw new Error('Valor inválido no item "' + it.item + '".');
    }
    const idAnexo = String(r.idAnexo || '');
    if (idAnexo) { const a = findBy_('ANEXOS', 'ID_ANEXO', idAnexo); if (!a || a.ID_CHAMADO !== ch.ID_CHAMADO) throw new Error('Foto inválida no checklist.'); }
    const dados = { RESPOSTA: resposta, VALOR_MEDIDO: valor, OBSERVACAO: txt_(r.obs, 300), ID_ANEXO: idAnexo, ID_TECNICO: u.ID_TECNICO || '', DATA_HORA: agora };
    const ex = existentes[String(it.id)];
    if (ex) {
      const mudou = ['RESPOSTA', 'VALOR_MEDIDO', 'OBSERVACAO', 'ID_ANEXO'].some(k => !igual_(ex[k], dados[k]));
      if (mudou) update_('CHECKLIST_EXECUCOES', 'ID_EXECUCAO', ex.ID_EXECUCAO, dados, u);
    } else if (resposta || valor !== '' || idAnexo) {
      novos.push(Object.assign({ ID_CHAMADO: ch.ID_CHAMADO, ID_CHECKLIST: mod.ck.ID_CHECKLIST, VERSAO: mod.ck.VERSAO, ITEM_ID: it.id, ITEM_DESCRICAO: it.item }, dados));
    }
  });
  if (novos.length) {
    const ids = newIds_('CHECKLIST_EXECUCOES', novos.length);
    novos.forEach((n, i) => n.ID_EXECUCAO = ids[i]);
    insertMany_('CHECKLIST_EXECUCOES', novos);
  }
  sincronizarNaoConformidades_(u, ch);
  update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { DATA_ULTIMA_ATUALIZACAO: new Date() }, null, true);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/** Item NOK = não conformidade aberta; se deixar de ser NOK, a NC sem ação é cancelada. */
function sincronizarNaoConformidades_(u, ch) {
  const execs = table_('CHECKLIST_EXECUCOES').filter(e => e.ID_CHAMADO === ch.ID_CHAMADO);
  const ncs = table_('NAO_CONFORMIDADES').filter(n => n.ID_CHAMADO === ch.ID_CHAMADO);
  const novas = [];
  execs.forEach(e => {
    const nc = ncs.find(n => n.ID_EXECUCAO === e.ID_EXECUCAO && n.STATUS !== 'CANCELADA');
    if (e.RESPOSTA === 'NOK' && !nc) {
      novas.push({ ID_CHAMADO: ch.ID_CHAMADO, ID_EXECUCAO: e.ID_EXECUCAO, ITEM_FALHO: e.ITEM_DESCRICAO, DESCRICAO_NC: e.OBSERVACAO || '', DATA_ABERTURA: new Date(), STATUS: 'ABERTA' });
    } else if (e.RESPOSTA !== 'NOK' && nc && nc.STATUS === 'ABERTA' && !nc.ACAO_CORRETIVA_ID_CHAMADO) {
      update_('NAO_CONFORMIDADES', 'ID_NC', nc.ID_NC, { STATUS: 'CANCELADA', DATA_FECHAMENTO: new Date() }, u);
    }
  });
  if (novas.length) {
    const ids = newIds_('NAO_CONFORMIDADES', novas.length);
    novas.forEach((n, i) => n.ID_NC = ids[i]);
    insertMany_('NAO_CONFORMIDADES', novas);
    notificar_(idsCoordenacao_(ch), ch, 'NAO_CONFORMIDADE', 'Não conformidade no chamado ' + ch.ID_CHAMADO, novas.map(n => n.ITEM_FALHO).join('; '), false, u.ID_USUARIO);
  }
}

/** Abre um chamado corretivo a partir de uma não conformidade. */
function apiNcAbrirCorretivo_(u, p) {
  const nc = findBy_('NAO_CONFORMIDADES', 'ID_NC', p.nc);
  if (!nc) throw new Error('Não conformidade não encontrada.');
  const orig = chamadoOuErro_(u, nc.ID_CHAMADO);
  if (!ehGestao_(u) && !ehDoTecnico_(u, orig)) exigir_(u, GESTAO);
  if (nc.ACAO_CORRETIVA_ID_CHAMADO) throw new Error('Já existe o chamado ' + nc.ACAO_CORRETIVA_ID_CHAMADO + ' para esta não conformidade.');
  const agora = new Date();
  const id = newIdChamado_();
  const prio = PRIORIDADES.indexOf(p.prioridade) >= 0 ? p.prioridade : 'MEDIA';
  const pz = prazos_(agora, orig.ID_LOJA, orig.ID_CATEGORIA, prio);
  const ch = {
    ID_CHAMADO: id, DATA_HORA_ABERTURA: agora, ORIGEM: 'NAO_CONFORMIDADE', ID_LOJA: orig.ID_LOJA, ID_SOLICITANTE: u.ID_USUARIO,
    ID_EQUIPAMENTO: orig.ID_EQUIPAMENTO, LOCAL: orig.LOCAL, ID_CATEGORIA: orig.ID_CATEGORIA, ID_SUBCATEGORIA: orig.ID_SUBCATEGORIA,
    TIPO_MANUTENCAO: 'CORRETIVA', DESCRICAO: txt_('Não conformidade na preventiva ' + orig.ID_CHAMADO + ': ' + nc.ITEM_FALHO + (nc.DESCRICAO_NC ? ' — ' + nc.DESCRICAO_NC : ''), 3000),
    URGENCIA_LOJA: prio, PRIORIDADE: '', CRITICIDADE: orig.CRITICIDADE, STATUS: 'ABERTO', ID_CHAMADO_ORIGEM: orig.ID_CHAMADO,
    PRAZO_ORIGINAL: pz ? pz.solucao : '', PRAZO_VIGENTE: pz ? pz.solucao : '', PRAZO_1O_ATENDIMENTO: pz ? pz.primeiro : '',
    SLA_PAUSADO_MIN: 0, REINCIDENTE: 'NAO', DATA_ULTIMA_ATUALIZACAO: agora
  };
  insert_('CHAMADOS', ch);
  hist_(u, ch, '', 'ABERTO', 'Aberto a partir da não conformidade ' + nc.ID_NC + ' (' + orig.ID_CHAMADO + ')', true);
  update_('NAO_CONFORMIDADES', 'ID_NC', nc.ID_NC, { ACAO_CORRETIVA_ID_CHAMADO: id, STATUS: 'EM_TRATAMENTO' }, u);
  audit_(u, 'CHAMADOS', 'CRIAR', '', '', id, id, 'Não conformidade ' + nc.ID_NC);
  notificar_(idsCoordenacao_(ch), ch, 'NOVO_CHAMADO', 'Novo chamado ' + id + ' (não conformidade)', ch.DESCRICAO, false, u.ID_USUARIO);
  marcarAlteracao_();
  return { id: id, detalhe: detalheSeguro_(u, id) };
}

/* ============================== FICHA DO EQUIPAMENTO ============================== */

function contratoAtivo_(eq, idCat) {
  const hoje = new Date();
  const vale = c => c && c.STATUS !== 'INATIVO' && (!(c.DATA_VENCIMENTO instanceof Date) || c.DATA_VENCIMENTO >= hoje);
  if (eq && eq.ID_CONTRATO) { const c = findBy_('CONTRATOS', 'ID_CONTRATO', eq.ID_CONTRATO); if (vale(c)) return c; }
  const cat = idCat || (eq && eq.ID_CATEGORIA);
  return cat ? (table_('CONTRATOS').find(c => c.ID_CATEGORIA === cat && vale(c)) || null) : null;
}

/**
 * Depreciação do equipamento (método LINEAR): o valor cai por igual a cada ano da vida útil, até o valor residual.
 * Vida útil: a do equipamento; senão a padrão da categoria; senão o parâmetro DEPRECIACAO_VIDA_UTIL_ANOS.
 * Valor residual: % da categoria; senão o parâmetro DEPRECIACAO_RESIDUAL_PCT. Equipamento baixado para de depreciar na baixa.
 * Devolve null quando falta a data ou o valor de aquisição.
 */
function depreciacao_(eq) {
  const valor = Number(eq.VALOR_AQUISICAO) || 0;
  const aquis = eq.DATA_AQUISICAO instanceof Date ? eq.DATA_AQUISICAO : (eq.DATA_INSTALACAO instanceof Date ? eq.DATA_INSTALACAO : null);
  const cat = eq.ID_CATEGORIA ? findBy_('CATEGORIAS', 'ID_CATEGORIA', eq.ID_CATEGORIA) : null;
  const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
  const vida = num(eq.VIDA_UTIL_ANOS) || (cat && num(cat.VIDA_UTIL_PADRAO_ANOS)) || Number(cfg_('DEPRECIACAO_VIDA_UTIL_ANOS', 10)) || 10;
  const resCat = cat ? num(cat.VALOR_RESIDUAL_PCT) : null;
  const resPct = Math.min(100, Math.max(0, resCat !== null ? resCat : (Number(cfg_('DEPRECIACAO_RESIDUAL_PCT', 10)) || 0)));
  const prevista = eq.DATA_PREVISTA_SUBSTITUICAO instanceof Date ? eq.DATA_PREVISTA_SUBSTITUICAO
    : (aquis ? new Date(aquis.getFullYear() + Math.floor(vida), aquis.getMonth() + Math.round((vida % 1) * 12), aquis.getDate()) : '');
  const r = { vidaUtilAnos: vida, residualPct: resPct, previstaSubstituicao: prevista, metodo: String(cfg_('DEPRECIACAO_METODO', 'LINEAR')) };
  if (!aquis || !(valor > 0)) return Object.assign(r, { calculada: false });
  const fim = eq.DATA_BAIXA instanceof Date ? eq.DATA_BAIXA : new Date();
  const anos = Math.max(0, (fim - aquis) / (365.25 * 864e5));
  const depreciavel = valor * (1 - resPct / 100);
  const acumulada = Math.round(Math.min(depreciavel, depreciavel * anos / vida) * 100) / 100;
  return Object.assign(r, {
    calculada: true, valorAquisicao: valor, dataAquisicao: aquis, anosDeUso: Math.round(anos * 10) / 10,
    depreciacaoAcumulada: acumulada, valorAtual: Math.round((valor - acumulada) * 100) / 100, valorResidual: Math.round(valor * resPct) / 100,
    pctDepreciado: depreciavel > 0 ? Math.round(acumulada / depreciavel * 100) : 100, depreciacaoAnual: Math.round(depreciavel / vida * 100) / 100
  });
}

/** Preventivas do equipamento com a situação de cada uma. */
function preventivasEquipamento_(eq, m, agora) {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return table_('MANUTENCOES_PERIODICAS').filter(pv => pv.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO).map(pv => ({
    PERIODICIDADE: pv.PERIODICIDADE, ULTIMA: pv.ULTIMA_EXECUCAO, PROXIMA: pv.PROXIMA_EXECUCAO, EQUIPE: m.equipe[pv.ID_EQUIPE] || '',
    RESPONSAVEL: pv.ID_RESPONSAVEL ? (m.usr[pv.ID_RESPONSAVEL] || '') : '',
    SITUACAO: pv.STATUS === 'INATIVO' ? 'INATIVA' : (pv.PROXIMA_EXECUCAO instanceof Date && pv.PROXIMA_EXECUCAO < hoje ? 'VENCIDA' : 'EM_DIA')
  })).sort((a, b) => (a.SITUACAO === 'INATIVA' ? 1 : 0) - (b.SITUACAO === 'INATIVA' ? 1 : 0));
}

function ultimaManutencao_(eq) {
  let ult = null;
  table_('CHAMADOS').forEach(c => { if (c.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO && c.DATA_CONCLUSAO instanceof Date && ['CONCLUIDO', 'FECHADO'].indexOf(c.STATUS) >= 0 && (!ult || c.DATA_CONCLUSAO > ult)) ult = c.DATA_CONCLUSAO; });
  return ult;
}

/**
 * Tela "Equipamento identificado" (QR Code, sempre com login): quem é o equipamento, última manutenção,
 * próxima preventiva e se dá para abrir chamado para ele.
 */
function apiEquipamentoQr_(u, p) {
  const eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', p.id);
  if (!eq || !podeVerLoja_(u, eq.ID_LOJA)) throw new Error('Equipamento não encontrado ou de uma loja fora do seu acesso.');
  const m = mapas_(), agora = new Date();
  const prevs = preventivasEquipamento_(eq, m, agora).filter(x => x.SITUACAO !== 'INATIVA' && x.PROXIMA instanceof Date).sort((a, b) => a.PROXIMA - b.PROXIMA);
  const emUso = equipamentoEmUso_(eq);
  return {
    ID_EQUIPAMENTO: eq.ID_EQUIPAMENTO, NOME: eq.NOME_EQUIPAMENTO, LOJA: m.loja[eq.ID_LOJA] || '', ID_LOJA: eq.ID_LOJA, LOCAL: eq.LOCAL, TAG: eq.TAG_PATRIMONIO,
    MARCA: eq.MARCA, MODELO: eq.MODELO, SERIE: eq.NUMERO_SERIE, CATEGORIA: m.cat[eq.ID_CATEGORIA] || '', STATUS: eq.STATUS || 'ATIVO',
    ultimaManutencao: ultimaManutencao_(eq) || '', proximaPreventiva: prevs.length ? prevs[0].PROXIMA : '',
    preventivaVencida: prevs.length > 0 && prevs[0].SITUACAO === 'VENCIDA',
    podeAbrir: emUso, motivoNaoAbrir: emUso ? '' : 'Este equipamento está ' + String(eq.STATUS).toLowerCase().replace(/_/g, ' ') + ' e não recebe novos chamados.',
    chamadosAbertos: chamadosVisiveis_(u).filter(c => c.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO && STATUS_FINAIS.indexOf(c.STATUS) < 0).map(c => ({ ID_CHAMADO: c.ID_CHAMADO, STATUS: c.STATUS, DESCRICAO: String(c.DESCRICAO || '').slice(0, 80) }))
  };
}

/** Baixa, substituição ou descarte: Coordenador para cima, com data e motivo. O equipamento nunca é apagado. */
function apiEquipamentoBaixar_(u, p) {
  exigir_(u, GESTAO);
  const eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', p.id);
  if (!eq || !podeVerLoja_(u, eq.ID_LOJA)) throw new Error('Equipamento não encontrado.');
  const st = String(p.status || '');
  if (STATUS_BAIXA.indexOf(st) < 0) throw new Error('Escolha: baixado, substituído ou descartado.');
  if (STATUS_BAIXA.indexOf(eq.STATUS) >= 0) throw new Error('Este equipamento já teve baixa (' + eq.STATUS + ').');
  const motivo = txt_(p.motivo, 500);
  if (motivo.replace(/^'/, '').length < 10) throw new Error('Informe o motivo da baixa (mínimo 10 caracteres).');
  const data = p.data ? inicioDia_(p.data) : new Date();
  if (data > new Date()) throw new Error('A data da baixa não pode ser no futuro.');
  let subst = '';
  if (p.substituidoPor) {
    const novo = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', p.substituidoPor);
    if (!novo || novo.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO) throw new Error('Equipamento substituto inválido.');
    subst = novo.ID_EQUIPAMENTO;
  }
  if (st === 'SUBSTITUIDO' && !subst && txt_(p.motivo, 500).length < 10) throw new Error('Informe por qual equipamento foi substituído.');
  const antes = eq.STATUS || 'ATIVO';
  update_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', eq.ID_EQUIPAMENTO, { STATUS: st, DATA_BAIXA: data, MOTIVO_BAIXA: motivo, SUBSTITUIDO_POR: subst }, u, true);
  audit_(u, 'EQUIPAMENTOS', 'BAIXA', 'STATUS', antes, st, eq.ID_EQUIPAMENTO, 'Motivo: ' + motivo.replace(/^'/, '') + (subst ? ' | Substituído por ' + subst : '') + ' | Data: ' + dataBr_(data));
  // as preventivas do equipamento param de gerar chamados
  let parou = 0;
  table_('MANUTENCOES_PERIODICAS').filter(pv => pv.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO && pv.STATUS !== 'INATIVO').forEach(pv => { update_('MANUTENCOES_PERIODICAS', 'ID_PREVENTIVA', pv.ID_PREVENTIVA, { STATUS: 'INATIVO' }, u); parou++; });
  marcarAlteracao_();
  return { ok: true, preventivasInativadas: parou };
}

/** Etiquetas de QR Code em lote: equipamentos em uso das lojas que o usuário enxerga (Coordenador para cima). */
function apiEquipamentosEtiquetas_(u) {
  exigir_(u, GESTAO);
  const base = appUrl_(), m = mapas_();
  const lojas = opcoesRef_(u, 'ID_LOJA'), ordem = {};
  lojas.forEach((l, i) => ordem[l.v] = i);
  return {
    semLink: !base,
    lojas: lojas,
    equipamentos: table_('EQUIPAMENTOS').filter(e => equipamentoEmUso_(e) && ordem[e.ID_LOJA] !== undefined).map(e => ({
      id: e.ID_EQUIPAMENTO, nome: e.NOME_EQUIPAMENTO, idLoja: e.ID_LOJA, loja: m.loja[e.ID_LOJA] || '', tag: e.TAG_PATRIMONIO || '', local: e.LOCAL || '',
      categoria: m.cat[e.ID_CATEGORIA] || '', link: base ? base + '?eq=' + encodeURIComponent(e.ID_EQUIPAMENTO) : ''
    })).sort((a, b) => (ordem[a.idLoja] - ordem[b.idLoja]) || a.nome.localeCompare(b.nome))
  };
}

function apiEquipamentoFicha_(u, p) {
  const eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', p.id);
  if (!eq || !podeVerLoja_(u, eq.ID_LOJA)) throw new Error('Equipamento não encontrado.');
  const m = mapas_(), agora = new Date(), ano = agora.getFullYear(), g = ehGestao_(u);
  const forn = id => { const f = id && findBy_('FORNECEDORES', 'ID_FORNECEDOR', id); return f ? f.RAZAO_SOCIAL : ''; };
  const garantia = eq.DATA_FIM_GARANTIA instanceof Date && eq.DATA_FIM_GARANTIA >= agora;
  const ctr = g ? contratoAtivo_(eq) : null;
  const chs = chamadosVisiveis_(u).filter(c => c.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO)
    .sort((a, b) => new Date(b.DATA_HORA_ABERTURA) - new Date(a.DATA_HORA_ABERTURA));
  const dep = depreciacao_(eq);
  const subst = eq.SUBSTITUIDO_POR ? findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', eq.SUBSTITUIDO_POR) : null;
  const r = {
    equipamento: {
      ID_EQUIPAMENTO: eq.ID_EQUIPAMENTO, NOME: eq.NOME_EQUIPAMENTO, LOJA: m.loja[eq.ID_LOJA] || '', ID_LOJA: eq.ID_LOJA, LOCAL: eq.LOCAL,
      CATEGORIA: m.cat[eq.ID_CATEGORIA] || '', SUBCATEGORIA: m.sub[eq.ID_SUBCATEGORIA] || '', TAG: eq.TAG_PATRIMONIO, MARCA: eq.MARCA, MODELO: eq.MODELO,
      SERIE: eq.NUMERO_SERIE, INSTALACAO: eq.DATA_INSTALACAO, FIM_GARANTIA: eq.DATA_FIM_GARANTIA, CRITICIDADE: eq.CRITICIDADE, STATUS: eq.STATUS || 'ATIVO',
      OBSERVACOES: eq.OBSERVACOES || '', VIDA_UTIL_ANOS: dep.vidaUtilAnos, PREVISTA_SUBSTITUICAO: dep.previstaSubstituicao,
      DATA_BAIXA: eq.DATA_BAIXA || '', MOTIVO_BAIXA: eq.MOTIVO_BAIXA || '', SUBSTITUIDO_POR: subst ? subst.ID_EQUIPAMENTO : '', SUBSTITUIDO_POR_NOME: subst ? subst.NOME_EQUIPAMENTO : ''
    },
    emUso: equipamentoEmUso_(eq),
    ultimaManutencao: ultimaManutencao_(eq) || '',
    garantia: garantia ? { ate: eq.DATA_FIM_GARANTIA, fornecedor: g ? forn(eq.ID_FORNECEDOR_GARANTIA) : '' } : null,
    contrato: ctr ? { numero: ctr.NUMERO_CONTRATO, objeto: ctr.OBJETO, fornecedor: forn(ctr.ID_FORNECEDOR), vencimento: ctr.DATA_VENCIMENTO } : null,
    preventivas: preventivasEquipamento_(eq, m, agora),
    chamados: chs.slice(0, 50).map(c => resumoChamado_(c, agora)),
    totais: {
      chamados: chs.length,
      corretivasNoAno: chs.filter(c => c.TIPO_MANUTENCAO === 'CORRETIVA' && new Date(c.DATA_HORA_ABERTURA).getFullYear() === ano).length
    },
    linkQr: appUrl_() ? appUrl_() + '?eq=' + encodeURIComponent(eq.ID_EQUIPAMENTO) : '',
    podeAbrir: equipamentoEmUso_(eq)
  };
  // valores (aquisição, depreciação) e histórico de alterações: só Coordenador para cima; custo dos chamados: Gerente Geral e Admin
  if (g) {
    r.depreciacao = dep;
    r.podeBaixar = STATUS_BAIXA.indexOf(eq.STATUS) < 0;
    r.substitutos = table_('EQUIPAMENTOS').filter(x => x.ID_LOJA === eq.ID_LOJA && x.ID_EQUIPAMENTO !== eq.ID_EQUIPAMENTO && equipamentoEmUso_(x))
      .map(x => ({ v: x.ID_EQUIPAMENTO, t: x.NOME_EQUIPAMENTO + (x.TAG_PATRIMONIO ? ' · ' + x.TAG_PATRIMONIO : '') })).sort((a, b) => a.t.localeCompare(b.t));
    r.historico = table_('LOG_AUDITORIA').filter(l => l.MODULO === 'EQUIPAMENTOS' && l.ID_REGISTRO === eq.ID_EQUIPAMENTO).slice(-40).reverse()
      .map(l => ({ DATA: l.DATA_HORA, ACAO: l.ACAO, CAMPO: l.CAMPO_ALTERADO, DE: l.VALOR_ANTERIOR, PARA: l.VALOR_NOVO, OBS: l.OBSERVACAO, QUEM: nomeAutor_(l.ID_USUARIO, m) }));
  }
  if (DIRECAO.indexOf(u.PERFIL) >= 0) r.totais.custoNoAno = chs.filter(c => new Date(c.DATA_HORA_ABERTURA).getFullYear() === ano).reduce((s, c) => s + (Number(c.CUSTO_TOTAL) || 0), 0);
  return r;
}
