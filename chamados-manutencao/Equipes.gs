/******************************************************************************
 * PRIORIDADE 3 — EQUIPES, ENCAMINHAMENTO, TROCA DE TÉCNICO E CONTRATO DE HORAS
 * - EQUIPES: TIPO_EQUIPE (AGENDA, EMERGENCIA, CONTRATO_HORAS), VINCULO (INTERNA, TERCEIRIZADA),
 *   fornecedor, contrato, horas contratadas no mês, saldo acumula (SIM/NAO), valor da hora excedente.
 * - Encaminhamento na abertura: categoria com equipe padrão → essa equipe, automaticamente.
 *   Equipe de EMERGENCIA nunca é automática: só Coordenador para cima direciona.
 * - Troca de técnico/equipe: sempre com motivo; histórico guarda anterior, novo, quem, quando e por quê.
 * - Contrato de horas: cada chamado concluído da equipe abate o tempo de atendimento
 *   (em execução, dentro do horário de funcionamento da loja, sem as pausas, sem multiplicar por técnico).
 * - Técnico de equipe de fora confirma o valor combinado antes de concluir.
 ******************************************************************************/

function rotasEquipes_() {
  return {
    equipesPainel: apiEquipesPainel_, valorCombinadoConfirmar: apiValorCombinadoConfirmar_,
    agendaPainel: apiAgendaPainel_, agendaRoteiroSalvar: apiAgendaRoteiroSalvar_, ausenciaSalvar: apiAusenciaSalvar_, ausenciaCancelar: apiAusenciaCancelar_
  };
}

const TIPOS_EQUIPE = ['AGENDA', 'EMERGENCIA', 'CONTRATO_HORAS'];

/** Equipe que responde pelo chamado: a do chamado ou, na falta, a do técnico designado. */
function equipeDoChamado_(ch) {
  let id = ch.ID_EQUIPE;
  if (!id && ch.ID_TECNICO) { const t = findBy_('TECNICOS', 'ID_TECNICO', ch.ID_TECNICO); id = t ? t.ID_EQUIPE : ''; }
  return id ? findBy_('EQUIPES', 'ID_EQUIPE', id) : null;
}

/** Técnicos ativos de uma equipe (pela tela Usuários ou pelo cadastro de Técnicos). */
function tecnicosDaEquipe_(idEquipe) {
  const us = {};
  table_('USUARIOS').forEach(x => us[x.ID_USUARIO] = x);
  return table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO' && us[t.ID_USUARIO] && us[t.ID_USUARIO].ATIVO === 'SIM' && us[t.ID_USUARIO].PERFIL === 'TECNICO' && equipeDoUsuario_(us[t.ID_USUARIO]) === idEquipe);
}
/** Função do técnico na equipe, para exibir: "LÍDER" → "Líder". */
function funcaoTecTxt_(t) {
  const f = String((t && t.FUNCAO_EQUIPE) || '').trim().toLowerCase();
  return f ? f.charAt(0).toUpperCase() + f.slice(1) : '';
}
/** Técnicos da equipe para exibir: líder(es) primeiro, na ordem de FUNCOES_TECNICO, com a função ao lado do nome. */
function tecnicosDaEquipeTxt_(idEquipe, m) {
  const ordem = listaCfg_('FUNCOES_TECNICO').map(s => s.toUpperCase());
  const pos = t => { const i = ordem.indexOf(String(t.FUNCAO_EQUIPE || '').toUpperCase()); return i < 0 ? ordem.length : i; };
  return tecnicosDaEquipe_(idEquipe).slice().sort((a, b) => pos(a) - pos(b))
    .map(t => (m.tec[t.ID_TECNICO] || t.ID_TECNICO) + (funcaoTecTxt_(t) ? ' (' + funcaoTecTxt_(t) + ')' : ''));
}
function tecnicoUnicoDaEquipe_(idEquipe) { const l = tecnicosDaEquipe_(idEquipe); return l.length === 1 ? l[0].ID_TECNICO : ''; }

/**
 * Ajuste dos chamados antigos (roda em "Instalar / atualizar estrutura", quantas vezes for preciso):
 * chamado em aberto, encaminhado automaticamente, ainda sem técnico, de equipe que tem um técnico só → fica no nome dele.
 * Quem já tem técnico, quem foi direcionado pela coordenação e as equipes com vários técnicos não são tocados.
 */
function ajusteTecnicoUnico_() {
  _memo = {};
  const m = mapas_(), unico = {};
  let n = 0;
  table_('CHAMADOS').filter(c => STATUS_SEM_RELOGIO.indexOf(c.STATUS) < 0 && c.ROTEAMENTO === 'AUTOMATICO' && !c.ID_TECNICO && c.ID_EQUIPE).forEach(c => {
    if (!(c.ID_EQUIPE in unico)) unico[c.ID_EQUIPE] = tecnicoUnicoDaEquipe_(c.ID_EQUIPE);
    const tec = unico[c.ID_EQUIPE];
    if (!tec) return;
    update_('CHAMADOS', 'ID_CHAMADO', c.ID_CHAMADO, { ID_TECNICO: tec, DATA_ULTIMA_ATUALIZACAO: new Date() }, null);
    c.ID_TECNICO = tec;
    hist_(null, c, c.STATUS, c.STATUS, 'Técnico definido automaticamente: ' + (m.tec[tec] || tec) + ' (único técnico da equipe ' + (m.equipe[c.ID_EQUIPE] || '') + ')', false);
    notificar_(idsTecnico_(c), c, 'PROGRAMADO', 'Chamado ' + c.ID_CHAMADO + ' está com você', (m.loja[c.ID_LOJA] || '') + (c.DATA_PROGRAMADA instanceof Date ? ' — programado para ' + dataBr_(c.DATA_PROGRAMADA, true) : ''), false);
    n++;
  });
  if (n) marcarAlteracao_();
  return n ? n + ' chamado(s) automático(s) antigo(s) passaram para o nome do técnico único da equipe' : '';
}

/* ============================== ENCAMINHAMENTO NA ABERTURA ============================== */

/**
 * Para qual equipe o chamado novo vai. Devolve { equipe, tipo: 'MANUAL' | 'AUTOMATICO' | '', texto }.
 * - Coordenador para cima pode escolher a equipe ao abrir (é o único caminho para a equipe de emergência).
 * - Categoria com equipe padrão ativa (que não seja de emergência) → automático.
 */
function rotearChamado_(u, loja, cat, d) {
  if (d.ID_EQUIPE && ehGestao_(u)) {
    const e = findBy_('EQUIPES', 'ID_EQUIPE', d.ID_EQUIPE);
    if (!e || e.STATUS === 'INATIVO') throw new Error('Equipe inválida.');
    return { equipe: e, tipo: 'MANUAL', texto: 'Direcionado para a equipe ' + e.NOME_EQUIPE + ' na abertura' };
  }
  if (cat.ID_EQUIPE_PADRAO) {
    const e = findBy_('EQUIPES', 'ID_EQUIPE', cat.ID_EQUIPE_PADRAO);
    if (e && e.STATUS !== 'INATIVO' && e.TIPO_EQUIPE !== 'EMERGENCIA') {
      return { equipe: e, tipo: 'AUTOMATICO', texto: 'Encaminhado automaticamente para a equipe ' + e.NOME_EQUIPE + ' (equipe padrão da categoria ' + cat.NOME_CATEGORIA + ')' };
    }
  }
  // demais chamados: equipe com agenda que atende a loja (a loja está na sequência de visitas dela)
  const comAgenda = table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO' && e.TIPO_EQUIPE === 'AGENDA' && roteiroEquipe_(e.ID_EQUIPE).indexOf(loja.ID_LOJA) >= 0)
    .sort((a, b) => String(a.NOME_EQUIPE).localeCompare(String(b.NOME_EQUIPE)))[0];
  if (comAgenda) return { equipe: comAgenda, tipo: 'AUTOMATICO', texto: 'Encaminhado automaticamente para a equipe ' + comAgenda.NOME_EQUIPE + ' (equipe com agenda que atende a loja)' };
  return { equipe: null, tipo: '', texto: '' };
}

/* ============================== AGENDA POR LOJA (equipe com agenda) ============================== */
/*
 * A equipe com agenda visita uma loja por dia, de segunda a sexta, na ordem do roteiro (AGENDA_ROTEIRO),
 * a partir de EQUIPES.DATA_INICIO_AGENDA. Feriado (da loja do dia) e ausência da equipe não consomem a
 * sequência: a visita é empurrada para o próximo dia útil. As datas são calculadas, não gravadas — por isso
 * uma ausência nova empurra tudo sozinha; só os chamados já programados precisam ser reprogramados.
 */
const TIPOS_AUSENCIA = ['ATESTADO', 'FERIAS', 'AFASTAMENTO', 'FOLGA', 'OUTROS'];

function diaZero_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function maisDias_(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }

/** Lojas do roteiro da equipe, na ordem de visita. */
function roteiroEquipe_(idEquipe) {
  const k = '_rot_' + idEquipe;
  if (_memo[k]) return _memo[k];
  if (!SCHEMA.AGENDA_ROTEIRO) return [];
  let rows;
  try { rows = table_('AGENDA_ROTEIRO'); } catch (e) { return []; } // aba ainda não criada
  return (_memo[k] = rows.filter(r => r.ID_EQUIPE === idEquipe && r.STATUS !== 'INATIVO').sort((a, b) => Number(a.ORDEM) - Number(b.ORDEM)).map(r => r.ID_LOJA));
}

function ausenciasEquipe_(idEquipe) {
  let rows;
  try { rows = table_('AUSENCIAS'); } catch (e) { return []; }
  return rows.filter(a => a.ID_EQUIPE === idEquipe && a.STATUS !== 'CANCELADA' && a.DATA_INICIO instanceof Date && a.DATA_FIM instanceof Date);
}

/** Dias da equipe, do início da agenda até a data: [{ data, tipo: VISITA | AUSENCIA | FERIADO, loja, ausencia }]. */
function diasAgenda_(equipe, ate) {
  const k = '_ag_' + equipe.ID_EQUIPE + '_' + dataIso_(ate);
  if (_memo[k]) return _memo[k];
  const rot = roteiroEquipe_(equipe.ID_EQUIPE), out = [];
  if (!rot.length || !(equipe.DATA_INICIO_AGENDA instanceof Date)) return (_memo[k] = out);
  const aus = ausenciasEquipe_(equipe.ID_EQUIPE);
  let idx = 0;
  for (let d = diaZero_(equipe.DATA_INICIO_AGENDA), i = 0; d <= ate && i < 1500; d = maisDias_(d, 1), i++) {
    const sem = d.getDay();
    if (sem === 0 || sem === 6) continue;
    const a = aus.find(x => diaZero_(x.DATA_INICIO) <= d && d <= diaZero_(x.DATA_FIM));
    if (a) { out.push({ data: d, tipo: 'AUSENCIA', ausencia: a.TIPO_AUSENCIA }); continue; }
    const loja = rot[idx % rot.length];
    if (feriadosLoja_(loja)[dataIso_(d)]) { out.push({ data: d, tipo: 'FERIADO' }); continue; }
    out.push({ data: d, tipo: 'VISITA', loja: loja });
    idx++;
  }
  return (_memo[k] = out);
}

function horaCorte_() { const h = Number(cfg_('AGENDA_HORA_CORTE', 12)); return (h >= 0 && h <= 24 ? h : 12) * 60; }

/** Agenda que vale para a loja: a da própria equipe (se ela tem agenda e visita a loja) ou a da equipe com agenda que atende a loja. */
function agendaDaLoja_(equipe, idLoja) {
  if (equipe && equipe.TIPO_EQUIPE === 'AGENDA' && roteiroEquipe_(equipe.ID_EQUIPE).indexOf(idLoja) >= 0) return equipe;
  return table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO' && e.TIPO_EQUIPE === 'AGENDA' && roteiroEquipe_(e.ID_EQUIPE).indexOf(idLoja) >= 0)
    .sort((a, b) => String(a.NOME_EQUIPE).localeCompare(String(b.NOME_EQUIPE)))[0] || null;
}

function ausenteEm_(equipe, dia) {
  return !!equipe && ausenciasEquipe_(equipe.ID_EQUIPE).some(a => diaZero_(a.DATA_INICIO) <= dia && dia <= diaZero_(a.DATA_FIM));
}

/**
 * Próxima visita à loja pela agenda. No próprio dia da visita, só vale se ainda não passou a hora de corte.
 * executora: equipe que vai atender (quando não é a dona da agenda); os dias em que ela está ausente são pulados.
 */
function proximaVisita_(agenda, idLoja, agora, executora) {
  const hoje = diaZero_(agora), min = agora.getHours() * 60 + agora.getMinutes();
  const outra = executora && executora.ID_EQUIPE !== agenda.ID_EQUIPE ? executora : null;
  const v = diasAgenda_(agenda, maisDias_(hoje, 200)).find(x => x.tipo === 'VISITA' && x.loja === idLoja &&
    (x.data > hoje || (x.data.getTime() === hoje.getTime() && min < horaCorte_())) && !(outra && ausenteEm_(outra, x.data)));
  return v ? v.data : null;
}

function dataVisita_(dia) {
  const h = Number(cfg_('AGENDA_HORA_VISITA', 8));
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h >= 0 && h <= 23 ? h : 8, 0);
}

/**
 * Todo chamado encaminhado automaticamente entra na agenda: já fica PROGRAMADO para a próxima visita à loja
 * (a loja vê a data). Vale também para a equipe padrão da categoria (ex.: elétrica), que segue a data da agenda
 * da loja. O coordenador pode trocar técnico, equipe e data depois.
 */
function programarPelaAgenda_(ch, equipe, agora) {
  const agenda = agendaDaLoja_(equipe, ch.ID_LOJA);
  if (!agenda) return null; // nenhuma agenda visita esta loja: o chamado fica aberto para o coordenador programar
  const dia = proximaVisita_(agenda, ch.ID_LOJA, agora, equipe);
  if (!dia) return null;
  const quando = dataVisita_(dia);
  ch.STATUS = 'PROGRAMADO'; ch.DATA_PROGRAMADA = quando; ch.HORA_PROGRAMADA = "'" + Utilities.formatDate(quando, TZ, 'HH:mm');
  return { quando: quando, agenda: agenda };
}

/**
 * Depois de mudar ausências ou o roteiro: os chamados programados automaticamente que ficaram em dia
 * sem visita à loja vão para a próxima visita. A loja e a equipe são avisadas; fica no histórico.
 */
function reprogramarAgenda_(u, equipe, motivo) {
  _memo = {};
  const agora = new Date(), hoje = diaZero_(agora);
  let n = 0;
  table_('CHAMADOS').filter(c => c.STATUS === 'PROGRAMADO' && c.ROTEAMENTO === 'AUTOMATICO' && c.ID_EQUIPE && c.DATA_PROGRAMADA instanceof Date).forEach(c => {
    const exec = findBy_('EQUIPES', 'ID_EQUIPE', c.ID_EQUIPE);
    const agenda = agendaDaLoja_(exec, c.ID_LOJA);
    if (!agenda || !exec || (exec.ID_EQUIPE !== equipe.ID_EQUIPE && agenda.ID_EQUIPE !== equipe.ID_EQUIPE)) return; // a mudança não afeta este chamado
    const atual = diaZero_(c.DATA_PROGRAMADA);
    const dias = diasAgenda_(agenda, maisDias_(hoje, 200));
    if (dias.some(x => x.tipo === 'VISITA' && x.loja === c.ID_LOJA && x.data.getTime() === atual.getTime()) && !ausenteEm_(exec, atual)) return; // continua valendo
    const nova = proximaVisita_(agenda, c.ID_LOJA, agora, exec);
    if (!nova || nova.getTime() === atual.getTime()) return;
    const quando = dataVisita_(nova), de = c.DATA_PROGRAMADA;
    salvarChamado_(u, c, { DATA_PROGRAMADA: quando, HORA_PROGRAMADA: "'" + Utilities.formatDate(quando, TZ, 'HH:mm') });
    hist_(u, c, 'PROGRAMADO', 'PROGRAMADO', 'Reprogramado pela agenda: de ' + dataBr_(de) + ' para ' + dataBr_(quando) + ' — ' + motivo, true);
    notificar_(idsLoja_(c.ID_LOJA), c, 'REAGENDADO', 'Chamado ' + c.ID_CHAMADO + ' reprogramado', 'Nova data da visita: ' + dataBr_(quando) + '.', true);
    notificar_(idsTecnico_(c), c, 'REAGENDADO', 'Chamado ' + c.ID_CHAMADO + ' reprogramado', 'Nova data: ' + dataBr_(quando) + ' — ' + motivo, false);
    avisarVisitaForaDoPrazo_(c, quando);
    n++;
  });
  if (n) marcarAlteracao_();
  return n;
}

/** Visita depois do prazo do SLA: a data da agenda é mantida e o coordenador é avisado. */
function avisarVisitaForaDoPrazo_(ch, quando) {
  if (!(ch.PRAZO_VIGENTE instanceof Date) || quando <= ch.PRAZO_VIGENTE) return false;
  notificar_(idsCoordenacao_(ch), ch, 'AGENDA_FORA_PRAZO', 'Visita depois do prazo: ' + ch.ID_CHAMADO,
    'A próxima visita da equipe à loja é em ' + dataBr_(quando) + ', depois do prazo do chamado (' + dataBr_(ch.PRAZO_VIGENTE, true) + '). A data da agenda foi mantida; avalie antecipar.', true);
  return true;
}

/**
 * Para a "Minha agenda" do técnico: a sequência de lojas da equipe dele nos próximos dias (com os chamados
 * já previstos em cada visita) e as ausências da equipe. Equipe sem agenda própria vê só as ausências.
 */
function agendaDoTecnico_(u, meus, agora) {
  const idEq = equipeDoUsuario_(u);
  const e = idEq ? findBy_('EQUIPES', 'ID_EQUIPE', idEq) : null;
  if (!e) return {};
  const m = mapas_(), hoje = diaZero_(agora), ate = maisDias_(hoje, 20);
  const lojas = {};
  table_('LOJAS').forEach(l => lojas[l.ID_LOJA] = l);
  const r = { equipe: e.NOME_EQUIPE };
  if (e.TIPO_EQUIPE === 'AGENDA') {
    r.rota = diasAgenda_(e, ate).filter(x => x.data >= hoje).slice(0, 12).map(x => {
      const iso = dataIso_(x.data);
      const cs = x.tipo === 'VISITA' ? meus.filter(c => c.ID_LOJA === x.loja && c.DATA_PROGRAMADA instanceof Date && dataIso_(c.DATA_PROGRAMADA) === iso) : [];
      return {
        data: iso, tipo: x.tipo, loja: x.loja ? (m.loja[x.loja] || x.loja) : '', cod: x.loja && lojas[x.loja] ? normCod_(lojas[x.loja].CODIGO_LOJA) : '',
        ausencia: x.ausencia || '', chamados: cs.length, automaticos: cs.filter(c => c.ROTEAMENTO === 'AUTOMATICO').length, hoje: iso === dataIso_(hoje)
      };
    });
  }
  r.ausencias = ausenciasEquipe_(e.ID_EQUIPE).filter(a => diaZero_(a.DATA_FIM) >= hoje).sort((a, b) => a.DATA_INICIO - b.DATA_INICIO).slice(0, 10)
    .map(a => ({ TIPO: a.TIPO_AUSENCIA, INICIO: a.DATA_INICIO, FIM: a.DATA_FIM, OBS: a.OBSERVACAO }));
  return r;
}

function equipeAgenda_(id) {
  const e = findBy_('EQUIPES', 'ID_EQUIPE', id);
  if (!e || e.STATUS === 'INATIVO') throw new Error('Equipe inválida.');
  return e;
}

/** Sequência de lojas da equipe e data de início (Coordenador para cima). */
function apiAgendaRoteiroSalvar_(u, p) {
  exigir_(u, GESTAO);
  const e = equipeAgenda_(p.equipe);
  if (e.TIPO_EQUIPE !== 'AGENDA') throw new Error('Só equipes do tipo "Com agenda" têm sequência de lojas. Ajuste o tipo em Cadastros → Equipes.');
  const lojas = (p.lojas || []).filter(Boolean);
  if (!lojas.length) throw new Error('Inclua pelo menos uma loja na sequência.');
  if (new Set(lojas).size !== lojas.length) throw new Error('A mesma loja aparece duas vezes na sequência.');
  lojas.forEach(l => { const x = findBy_('LOJAS', 'ID_LOJA', l); if (!x || x.STATUS === 'INATIVO') throw new Error('Loja inválida na sequência.'); });
  const inicio = p.inicio ? inicioDia_(p.inicio) : (e.DATA_INICIO_AGENDA instanceof Date ? e.DATA_INICIO_AGENDA : diaZero_(new Date()));
  const m = mapas_(), antes = roteiroEquipe_(e.ID_EQUIPE).map(l => m.loja[l] || l).join(' > ');
  deleteWhere_('AGENDA_ROTEIRO', 'ID_EQUIPE', e.ID_EQUIPE);
  const ids = newIds_('AGENDA_ROTEIRO', lojas.length);
  insertMany_('AGENDA_ROTEIRO', lojas.map((l, i) => ({ ID_ROTEIRO: ids[i], ID_EQUIPE: e.ID_EQUIPE, ORDEM: i + 1, ID_LOJA: l, STATUS: 'ATIVO' })));
  update_('EQUIPES', 'ID_EQUIPE', e.ID_EQUIPE, { DATA_INICIO_AGENDA: inicio }, u);
  audit_(u, 'AGENDA_ROTEIRO', 'ALTERAR', 'SEQUENCIA', antes, lojas.map(l => m.loja[l] || l).join(' > '), e.ID_EQUIPE, 'Início em ' + dataBr_(inicio));
  const n = reprogramarAgenda_(u, findBy_('EQUIPES', 'ID_EQUIPE', e.ID_EQUIPE), 'sequência de lojas alterada');
  marcarAlteracao_();
  return { ok: true, reprogramados: n };
}

/** Ausência da equipe (atestado, férias, afastamento, folga, outros): empurra as visitas e reprograma os chamados. */
function apiAusenciaSalvar_(u, p) {
  exigir_(u, GESTAO);
  const e = equipeAgenda_(p.equipe);
  const tipo = String(p.tipo || '');
  if (TIPOS_AUSENCIA.indexOf(tipo) < 0) throw new Error('Escolha o tipo da ausência.');
  const ini = dataDia_(p.inicio, 'a data de início', true), fim = p.fim ? dataDia_(p.fim, 'a data final', true) : ini;
  if (fim < ini) throw new Error('A data final não pode ser antes do início.');
  if ((fim - ini) / 864e5 > 120) throw new Error('Período muito longo (máximo 120 dias por lançamento).');
  if (ausenciasEquipe_(e.ID_EQUIPE).some(a => diaZero_(a.DATA_INICIO) <= fim && ini <= diaZero_(a.DATA_FIM))) throw new Error('Já existe uma ausência desta equipe nesse período.');
  const obs = txt_(p.obs, 300);
  if (tipo === 'OUTROS' && obs.replace(/^'/, '').length < 5) throw new Error('Em "Outros", descreva o motivo na observação.');
  const id = newId_('AUSENCIAS');
  insert_('AUSENCIAS', { ID_AUSENCIA: id, ID_EQUIPE: e.ID_EQUIPE, TIPO_AUSENCIA: tipo, DATA_INICIO: ini, DATA_FIM: fim, OBSERVACAO: obs, REGISTRADO_POR: u.ID_USUARIO, DATA_REGISTRO: new Date(), STATUS: 'ATIVA' });
  audit_(u, 'AUSENCIAS', 'CRIAR', '', '', tipo + ' ' + dataBr_(ini) + ' a ' + dataBr_(fim), id, e.NOME_EQUIPE);
  const n = reprogramarAgenda_(u, e, 'ausência da equipe (' + tipo.toLowerCase() + ')');
  marcarAlteracao_();
  return { ok: true, id: id, reprogramados: n };
}

function apiAusenciaCancelar_(u, p) {
  exigir_(u, GESTAO);
  const a = findBy_('AUSENCIAS', 'ID_AUSENCIA', p.id);
  if (!a || a.STATUS === 'CANCELADA') throw new Error('Ausência não encontrada.');
  const motivo = txt_(p.motivo, 300);
  if (motivo.replace(/^'/, '').length < 5) throw new Error('Informe o motivo do cancelamento da ausência.');
  update_('AUSENCIAS', 'ID_AUSENCIA', a.ID_AUSENCIA, { STATUS: 'CANCELADA', OBSERVACAO: txt_((a.OBSERVACAO ? a.OBSERVACAO + ' | ' : '') + 'Cancelada: ' + motivo.replace(/^'/, ''), 300) }, u);
  const e = findBy_('EQUIPES', 'ID_EQUIPE', a.ID_EQUIPE);
  const n = e ? reprogramarAgenda_(u, e, 'ausência cancelada') : 0;
  marcarAlteracao_();
  return { ok: true, reprogramados: n };
}

/** Tela "Agenda das equipes": Gantt (equipe × dia), roteiros, ausências e alterações recentes. */
function apiAgendaPainel_(u, p) {
  exigir_(u, GESTAO);
  const m = mapas_(), hoje = diaZero_(new Date());
  let de = p.de ? inicioDia_(p.de) : hoje;
  de = maisDias_(de, -((de.getDay() + 6) % 7)); // começa na segunda-feira
  const nDias = Math.min(42, Math.max(7, Number(p.dias) || 21)), ate = maisDias_(de, nDias - 1);
  const lojas = {};
  table_('LOJAS').forEach(l => lojas[l.ID_LOJA] = l);
  const tecs = table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO');
  // chamados previstos por equipe e dia
  const prev = {}, porTec = {};
  table_('CHAMADOS').filter(c => ['PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO'].indexOf(c.STATUS) >= 0 && c.DATA_PROGRAMADA instanceof Date).forEach(c => {
    const d = diaZero_(c.DATA_PROGRAMADA);
    if (d < de || d > ate) return;
    const e = equipeDoChamado_(c), iso = dataIso_(d);
    const k = (e ? e.ID_EQUIPE : '') + '|' + iso;
    (prev[k] = prev[k] || []).push(c);
    if (c.ID_TECNICO) { const kt = c.ID_TECNICO + '|' + iso; (porTec[kt] = porTec[kt] || {})[c.ID_LOJA] = true; }
  });
  const equipes = table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO').map(e => {
    const agenda = e.TIPO_EQUIPE === 'AGENDA';
    const plano = {};
    if (agenda) diasAgenda_(e, ate).forEach(x => { if (x.data >= de) plano[dataIso_(x.data)] = x; });
    const aus = ausenciasEquipe_(e.ID_EQUIPE);
    const dias = [];
    for (let i = 0; i < nDias; i++) {
      const d = maisDias_(de, i), iso = dataIso_(d), x = plano[iso], cs = prev[e.ID_EQUIPE + '|' + iso] || [];
      const a = !x || x.tipo !== 'AUSENCIA' ? aus.find(z => diaZero_(z.DATA_INICIO) <= d && d <= diaZero_(z.DATA_FIM)) : null;
      const dia = { data: iso, tipo: x ? x.tipo : (a ? 'AUSENCIA' : (d.getDay() === 0 || d.getDay() === 6 ? 'FDS' : 'LIVRE')) };
      if (x && x.loja) { dia.loja = x.loja; dia.lojaNome = m.loja[x.loja] || x.loja; dia.cod = lojas[x.loja] ? normCod_(lojas[x.loja].CODIGO_LOJA) : ''; }
      if (x && x.ausencia) dia.ausencia = x.ausencia; else if (a) dia.ausencia = a.TIPO_AUSENCIA;
      if (cs.length) {
        dia.chamados = cs.map(c => ({ id: c.ID_CHAMADO, loja: m.loja[c.ID_LOJA] || '', tecnico: m.tec[c.ID_TECNICO] || '', status: c.STATUS, auto: c.ROTEAMENTO === 'AUTOMATICO' }));
        const conf = [];
        if (dia.tipo === 'AUSENCIA') conf.push('Equipe ausente (' + String(dia.ausencia).toLowerCase() + ') com ' + cs.length + ' chamado(s) programado(s)');
        if (agenda && dia.tipo === 'VISITA') { const fora = cs.filter(c => c.ID_LOJA !== x.loja); if (fora.length) conf.push(fora.length + ' chamado(s) de outra loja no dia da visita a ' + dia.lojaNome + ': ' + fora.map(c => c.ID_CHAMADO).join(', ')); }
        if (agenda && (dia.tipo === 'FERIADO' || dia.tipo === 'FDS' || dia.tipo === 'LIVRE')) conf.push('Chamado(s) programado(s) em dia sem visita: ' + cs.map(c => c.ID_CHAMADO).join(', '));
        cs.forEach(c => { if (c.ID_TECNICO && Object.keys(porTec[c.ID_TECNICO + '|' + iso] || {}).length > 1 && conf.indexOf('tec' + c.ID_TECNICO) < 0) { conf.push('tec' + c.ID_TECNICO); conf.push((m.tec[c.ID_TECNICO] || 'Técnico') + ' com chamados em mais de uma loja no mesmo dia'); } });
        const limpo = conf.filter(t => !/^tecTEC|^tec[A-Z]/.test(t));
        if (limpo.length) dia.conflitos = limpo;
      }
      dias.push(dia);
    }
    return {
      ID: e.ID_EQUIPE, NOME: e.NOME_EQUIPE, TIPO: e.TIPO_EQUIPE || '', agenda: agenda,
      tecnicos: tecnicosDaEquipeTxt_(e.ID_EQUIPE, m),
      roteiro: agenda ? roteiroEquipe_(e.ID_EQUIPE).map(l => ({ v: l, t: m.loja[l] || l })) : [],
      inicio: e.DATA_INICIO_AGENDA instanceof Date ? dataIso_(e.DATA_INICIO_AGENDA) : '', dias: dias
    };
  }).filter(e => e.agenda || e.dias.some(d => d.chamados || d.tipo === 'AUSENCIA')).sort((a, b) => (a.agenda === b.agenda ? a.NOME.localeCompare(b.NOME) : (a.agenda ? -1 : 1)));
  let ausencias = [];
  try { ausencias = table_('AUSENCIAS'); } catch (e) { ausencias = []; }
  const lim = maisDias_(hoje, -30);
  return {
    de: dataIso_(de), dias: nDias, hoje: dataIso_(hoje), equipes: equipes,
    todasEquipes: table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO').map(e => ({ v: e.ID_EQUIPE, t: e.NOME_EQUIPE, agenda: e.TIPO_EQUIPE === 'AGENDA' })).sort((a, b) => a.t.localeCompare(b.t)),
    lojas: opcoesRef_(u, 'ID_LOJA'), tiposAusencia: TIPOS_AUSENCIA, horaCorte: horaCorte_() / 60,
    ausencias: ausencias.filter(a => a.STATUS !== 'CANCELADA' && a.DATA_FIM instanceof Date && a.DATA_FIM >= lim).sort((a, b) => b.DATA_INICIO - a.DATA_INICIO).slice(0, 60)
      .map(a => ({ ID: a.ID_AUSENCIA, EQUIPE: m.equipe[a.ID_EQUIPE] || '', TIPO: a.TIPO_AUSENCIA, INICIO: a.DATA_INICIO, FIM: a.DATA_FIM, OBS: a.OBSERVACAO, QUEM: nomeAutor_(a.REGISTRADO_POR, m) })),
    alteracoes: table_('HISTORICO_CHAMADOS').filter(h => h.DATA_HORA instanceof Date && h.DATA_HORA >= lim && /^Reprogramado pela agenda/.test(String(h.OBSERVACAO)))
      .sort((a, b) => b.DATA_HORA - a.DATA_HORA).slice(0, 40).map(h => ({ ID_CHAMADO: h.ID_CHAMADO, TEXTO: h.OBSERVACAO, DATA: h.DATA_HORA, QUEM: nomeAutor_(h.ID_USUARIO, m) }))
  };
}

/* ============================== TROCA DE TÉCNICO / EQUIPE ============================== */

/** Registra a troca no histórico do chamado e na auditoria (anterior, novo, quem, quando, motivo). */
function registrarTroca_(u, ch, antes, motivo) {
  const m = mapas_();
  const nomeT = id => id ? (m.tec[id] || id) : 'sem técnico';
  const nomeE = id => id ? (m.equipe[id] || id) : 'sem equipe';
  const partes = [];
  if ((antes.ID_TECNICO || '') !== (ch.ID_TECNICO || '')) {
    partes.push('Técnico alterado: ' + nomeT(antes.ID_TECNICO) + ' → ' + nomeT(ch.ID_TECNICO));
    audit_(u, 'CHAMADOS', 'TROCA_TECNICO', 'ID_TECNICO', nomeT(antes.ID_TECNICO), nomeT(ch.ID_TECNICO), ch.ID_CHAMADO, motivo);
  }
  if ((antes.ID_EQUIPE || '') !== (ch.ID_EQUIPE || '')) {
    partes.push('Equipe alterada: ' + nomeE(antes.ID_EQUIPE) + ' → ' + nomeE(ch.ID_EQUIPE));
    audit_(u, 'CHAMADOS', 'TROCA_EQUIPE', 'ID_EQUIPE', nomeE(antes.ID_EQUIPE), nomeE(ch.ID_EQUIPE), ch.ID_CHAMADO, motivo);
  }
  if (!partes.length) return false;
  hist_(u, ch, ch.STATUS, ch.STATUS, partes.join(' · ') + '. Motivo: ' + String(motivo).replace(/^'/, ''), false);
  return true;
}

/* ============================== CONTRATO DE HORAS ============================== */

/** Minutos entre dois instantes contando só o horário de funcionamento da loja (feriados não contam). */
function minutosUteis_(ini, fim, idLoja) {
  if (!(ini instanceof Date) || !(fim instanceof Date) || fim <= ini) return 0;
  const jan = janelasLoja_(idLoja).dias;
  if (!jan.some(d => d.length)) return Math.round((fim - ini) / 60000);
  const fer = feriadosLoja_(idLoja);
  let total = 0;
  let dia = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate());
  for (let i = 0; i < 400 && dia <= fim; i++) {
    if (!fer[dataIso_(dia)]) {
      const base = dia.getTime();
      jan[dia.getDay()].forEach(f => {
        const a = Math.max(base + f[0] * 60000, ini.getTime()), b = Math.min(base + f[1] * 60000, fim.getTime());
        if (b > a) total += (b - a) / 60000;
      });
    }
    dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1);
  }
  return Math.round(total);
}

/** Tempo de atendimento do chamado: soma dos períodos EM_EXECUCAO (as pausas ficam de fora). */
function minutosAtendimento_(ch) {
  const hs = table_('HISTORICO_CHAMADOS').filter(h => h.ID_CHAMADO === ch.ID_CHAMADO && h.DATA_HORA instanceof Date && h.STATUS_ANTERIOR !== h.STATUS_NOVO)
    .sort((a, b) => a.DATA_HORA - b.DATA_HORA);
  let abre = null, total = 0, primeiro = null, ultimo = null;
  hs.forEach(h => {
    if (h.STATUS_NOVO === 'EM_EXECUCAO' && !abre) { abre = h.DATA_HORA; if (!primeiro) primeiro = abre; }
    else if (h.STATUS_ANTERIOR === 'EM_EXECUCAO' && abre) { total += minutosUteis_(abre, h.DATA_HORA, ch.ID_LOJA); ultimo = h.DATA_HORA; abre = null; }
  });
  return { minutos: total, inicio: primeiro, fim: ultimo };
}

/** Na conclusão: grava (ou regrava) as horas do chamado no contrato da equipe. Uma linha por chamado. */
function lancarHorasContrato_(ch) {
  if (!SCHEMA.HORAS_CONTRATO || headers_('HORAS_CONTRATO').indexOf('ID_CHAMADO') < 0) return null;
  deleteWhere_('HORAS_CONTRATO', 'ID_CHAMADO', ch.ID_CHAMADO);
  const e = equipeDoChamado_(ch);
  if (!e || e.TIPO_EQUIPE !== 'CONTRATO_HORAS') return null;
  const t = minutosAtendimento_(ch);
  const horas = Math.round(t.minutos / 60 * 100) / 100;
  const fim = t.fim || new Date();
  insert_('HORAS_CONTRATO', {
    ID_HORA: newId_('HORAS_CONTRATO'), ID_EQUIPE: e.ID_EQUIPE, ID_CHAMADO: ch.ID_CHAMADO, MES: "'" + Utilities.formatDate(fim, TZ, 'yyyy-MM'),
    HORAS: horas, INICIO: t.inicio || '', FIM: fim, DATA_REGISTRO: new Date()
  });
  return horas;
}

/** Contratadas, utilizadas, saldo e excedentes da equipe, mês a mês (do primeiro lançamento até hoje). */
function horasEquipe_(e) {
  const mesAtual = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const contratadas = Number(e.HORAS_MES) || 0, acumula = e.ACUMULA_SALDO === 'SIM', valorExc = Number(e.VALOR_HORA_EXCEDENTE) || 0;
  const porMes = {};
  const lancs = table_('HORAS_CONTRATO').filter(h => h.ID_EQUIPE === e.ID_EQUIPE);
  lancs.forEach(h => { const k = String(h.MES).replace(/^'/, ''); porMes[k] = (porMes[k] || 0) + (Number(h.HORAS) || 0); });
  const chaves = Object.keys(porMes).concat([mesAtual]).sort();
  const meses = [];
  let [a, mth] = chaves[0].split('-').map(Number), sobra = 0;
  for (let i = 0; i < 60; i++) {
    const k = a + '-' + ('0' + mth).slice(-2);
    const usadas = Math.round((porMes[k] || 0) * 100) / 100;
    const disp = Math.round((contratadas + (acumula ? sobra : 0)) * 100) / 100;
    const saldo = Math.round((disp - usadas) * 100) / 100;
    const exc = saldo < 0 ? -saldo : 0;
    meses.push({ mes: k, contratadas: contratadas, saldoAnterior: acumula ? sobra : 0, disponiveis: disp, utilizadas: usadas, saldo: Math.max(0, saldo), excedentes: exc,
      pct: disp > 0 ? Math.round(usadas / disp * 100) : (usadas > 0 ? 100 : 0), valorExcedente: Math.round(exc * valorExc * 100) / 100 });
    sobra = acumula ? Math.max(0, saldo) : 0;
    if (k === mesAtual) break;
    mth++; if (mth > 12) { mth = 1; a++; }
  }
  const atual = meses[meses.length - 1];
  return {
    atual: atual, meses: meses.slice(-12), acumula: acumula, valorHoraExcedente: valorExc,
    lancamentos: lancs.filter(h => String(h.MES).replace(/^'/, '') === mesAtual).map(h => ({ ID_CHAMADO: h.ID_CHAMADO, HORAS: h.HORAS, FIM: h.FIM }))
      .sort((x, y) => new Date(y.FIM) - new Date(x.FIM)).slice(0, 50)
  };
}

/** Tela "Equipes e horas" (Coordenador para cima). O cadastro em si continua em Cadastros → Equipes. */
function apiEquipesPainel_(u) {
  exigir_(u, GESTAO);
  const m = mapas_();
  const tecs = table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO');
  const abertos = {};
  table_('CHAMADOS').filter(c => STATUS_SEM_RELOGIO.indexOf(c.STATUS) < 0).forEach(c => { const e = equipeDoChamado_(c); if (e) abertos[e.ID_EQUIPE] = (abertos[e.ID_EQUIPE] || 0) + 1; });
  const cats = table_('CATEGORIAS').filter(c => c.STATUS !== 'INATIVO');
  return {
    equipes: table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO').map(e => {
      const f = e.ID_FORNECEDOR ? findBy_('FORNECEDORES', 'ID_FORNECEDOR', e.ID_FORNECEDOR) : null;
      const c = e.ID_CONTRATO ? findBy_('CONTRATOS', 'ID_CONTRATO', e.ID_CONTRATO) : null;
      const r = {
        ID: e.ID_EQUIPE, NOME: e.NOME_EQUIPE, TIPO: e.TIPO_EQUIPE || '', VINCULO: e.VINCULO || (equipeInterna_(e.ID_EQUIPE) ? 'INTERNA' : 'TERCEIRIZADA'),
        FORNECEDOR: f ? (f.NOME_FANTASIA || f.RAZAO_SOCIAL) : '', CONTRATO: c ? c.NUMERO_CONTRATO : '',
        tecnicos: tecnicosDaEquipeTxt_(e.ID_EQUIPE, m),
        categorias: cats.filter(x => x.ID_EQUIPE_PADRAO === e.ID_EQUIPE).map(x => x.NOME_CATEGORIA),
        chamadosAbertos: abertos[e.ID_EQUIPE] || 0
      };
      if (e.TIPO_EQUIPE === 'CONTRATO_HORAS') r.horas = horasEquipe_(e);
      return r;
    }).sort((a, b) => a.NOME.localeCompare(b.NOME)),
    podeEditar: CAD.EQUIPES.editar.indexOf(u.PERFIL) >= 0
  };
}

/* ============================== VALOR COMBINADO: CONFIRMAÇÃO DO TÉCNICO ============================== */

/** Pagamento que vale como "valor combinado" do chamado (escolhido e aprovado). */
function pagamentoCombinado_(ch) {
  return table_('PAGAMENTOS_TERCEIROS').find(p => p.ID_CHAMADO === ch.ID_CHAMADO && p.ESCOLHIDO === 'SIM' && STATUS_PAG_VALIDOS.indexOf(p.STATUS) >= 0) || null;
}

/** O técnico da equipe de fora confirma que concorda com o valor combinado para o serviço. */
function apiValorCombinadoConfirmar_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (u.PERFIL !== 'TECNICO' || !ehDoTecnico_(u, ch) || modoTerceiros_(ch) !== 'TERCEIRO') {
    audit_(u, 'PAGAMENTOS_TERCEIROS', 'ACESSO_NEGADO', '', '', '', ch.ID_CHAMADO, 'Confirmação de valor combinado');
    throw new Error('Só o técnico da equipe responsável pelo chamado confirma o valor combinado.');
  }
  const pag = pagamentoCombinado_(ch);
  if (!pag) throw new Error('Ainda não há valor combinado aprovado para este chamado.');
  if (pag.CONFIRMADO_TECNICO === 'SIM') throw new Error('O valor combinado já foi confirmado.');
  update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', pag.ID_PAGAMENTO, { CONFIRMADO_TECNICO: 'SIM', DATA_CONFIRMACAO_TECNICO: new Date() }, u);
  histPag_(u, pag, pag.STATUS, pag.STATUS, 'Valor combinado confirmado pelo técnico ' + u.NOME);
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Valor combinado confirmado pelo técnico', false);
  notificar_(idsCoordenacao_(ch), ch, 'VALOR_COMBINADO', 'Valor combinado confirmado: ' + ch.ID_CHAMADO, u.NOME + ' confirmou ' + moeda_(pag.VALOR) + ' (' + pag.PRESTADOR + ').', false, u.ID_USUARIO);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}
