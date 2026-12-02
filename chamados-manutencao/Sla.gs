/******************************************************************************
 * FASE 3 — SLA E AGENDA
 * Alteração manual de prazo (auditada), janelas de manutenção permitida,
 * alertas automáticos de SLA, resumo diário por e-mail e calendário.
 * (O cálculo em horas úteis, feriados e pausa ficam em Chamados.gs.)
 ******************************************************************************/

function rotasFase3_() {
  return {
    calendario: apiCalendario_, mapa: apiMapa_,
    lojaGeocodificar: apiLojaGeocodificar_, geocodificarTodas: apiGeocodificarTodas_
  };
}

/* ============================== PRAZO MANUAL ============================== */

/**
 * Só COORDENADOR+ (conferido em acoesDisponiveis_). Justificativa ≥ 15 caracteres,
 * grava HISTORICO_PRAZOS, avisa o técnico pelo ID_USUARIO e a loja recebe só "Nova previsão".
 */
function alterarPrazo_(u, ch, d) {
  const novo = dataHora_(d.data, d.hora);
  const motivo = txt_(d.motivo, 500);
  if (motivo.replace(/^'/, '').length < 15) throw new Error('Justifique a alteração do prazo (mínimo 15 caracteres).');
  if (novo.getTime() <= new Date(ch.DATA_HORA_ABERTURA).getTime()) throw new Error('O novo prazo precisa ser depois da abertura do chamado.');
  if (igual_(ch.PRAZO_VIGENTE, novo)) throw new Error('O prazo informado é igual ao atual.');
  const anterior = ch.PRAZO_VIGENTE;
  histPrazo_(u, ch, anterior, novo, motivo);
  salvarChamado_(u, ch, { PRAZO_VIGENTE: novo });
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Prazo alterado de ' + (dataBr_(anterior, true) || '—') + ' para ' + dataBr_(novo, true), false);
  notificar_(idsTecnico_(ch), ch, 'PRAZO', 'Novo prazo no chamado ' + ch.ID_CHAMADO, 'Novo prazo: ' + dataBr_(novo, true) + ' — ' + motivo, true, u.ID_USUARIO);
  notificar_(idsLoja_(ch.ID_LOJA), ch, 'PRAZO', 'Chamado ' + ch.ID_CHAMADO, 'Nova previsão: ' + dataBr_(novo), false);
}

/* ============================== JANELAS DE MANUTENÇÃO ============================== */

/** Janelas MANUTENCAO_PERMITIDA da loja que valem para a categoria (ID_CATEGORIA vazio = todas). */
function janelasPermitidas_(idLoja, idCat) {
  const key = '_jp_' + idLoja + '_' + idCat;
  if (_memo[key]) return _memo[key];
  const v = janelasTexto_();
  const h = v[0].map(x => String(x).trim());
  const ix = n => h.indexOf(n);
  const r = v.slice(1)
    .filter(x => x[ix('ID_LOJA')] === idLoja && x[ix('TIPO')] === 'MANUTENCAO_PERMITIDA' && (!x[ix('ID_CATEGORIA')] || x[ix('ID_CATEGORIA')] === idCat))
    .map(x => ({
      dia: DIAS_SEMANA[x[ix('DIA_SEMANA')]], faixa: faixa_(x[ix('HORA_INICIO')] + '-' + x[ix('HORA_FIM')]), excecao: x[ix('PERMITE_EXCECAO')] !== 'NAO',
      txt: x[ix('DIA_SEMANA')] + ' ' + String(x[ix('HORA_INICIO')]).slice(0, 5) + '–' + String(x[ix('HORA_FIM')]).slice(0, 5)
    }))
    .filter(j => j.dia !== undefined && j.faixa);
  return (_memo[key] = r);
}

/** Sem janela cadastrada = sem restrição. */
function checarJanela_(ch, quando) {
  const js = janelasPermitidas_(ch.ID_LOJA, ch.ID_CATEGORIA);
  if (!js.length) return { ok: true };
  const min = quando.getHours() * 60 + quando.getMinutes(), dia = quando.getDay();
  if (js.some(j => j.dia === dia && min >= j.faixa[0] && min < j.faixa[1])) return { ok: true };
  return { ok: false, excecao: js.every(j => j.excecao), janelas: js.map(j => j.txt).join(', ') };
}

/**
 * Programar fora da janela pede justificativa (fica no histórico interno).
 * Janela com PERMITE_EXCECAO = NAO: só GERENTE_GERAL ou ADMIN podem confirmar.
 * O prefixo "JANELA:" faz o site pedir a justificativa e reenviar.
 */
function validarJanela_(u, ch, quando, d) {
  const r = checarJanela_(ch, quando);
  if (r.ok) return '';
  if (!r.excecao && DIRECAO.indexOf(u.PERFIL) < 0) {
    throw new Error('Horário fora da janela de manutenção permitida da loja (' + r.janelas + '), que não aceita exceção. Só o Gerente Geral pode confirmar.');
  }
  const just = txt_(d.justificativaJanela, 500);
  if (just.replace(/^'/, '').length < 10) throw new Error('JANELA:Este horário está fora da janela de manutenção permitida da loja (' + r.janelas + '). Para confirmar, escreva uma justificativa.');
  return 'Programado fora da janela permitida (' + r.janelas + '). Justificativa: ' + just;
}

/* ============================== ALERTAS DE SLA (a cada 30 min) ============================== */

function verificarSLA() {
  _memo = {};
  const agora = new Date();
  const props = PropertiesService.getScriptProperties();
  const marcas = props.getProperties();
  const m = mapas_();
  const ativos = {};
  table_('CHAMADOS').forEach(ch => {
    if (STATUS_SEM_RELOGIO.indexOf(ch.STATUS) >= 0) return;
    const id = ch.ID_CHAMADO;
    ativos[id] = true;
    const s = semaforo_(ch, agora);
    if (!s || s === 'pausado') return;
    const marca = String(ch.PRAZO_VIGENTE.getTime()); // prazo mudou → pode alertar de novo
    const loja = m.loja[ch.ID_LOJA] || '';
    const equipe = idsTecnico_(ch).concat(idsCoordenacao_(ch));
    if (s === 'vermelho' && marcas['SLAV_' + id] !== marca) {
      notificar_(equipe, ch, 'SLA_VENCIDO', 'Prazo vencido: ' + id, loja + ' — o prazo era ' + dataBr_(ch.PRAZO_VIGENTE, true) + '. Status: ' + (ROTULO_STATUS[ch.STATUS] || ch.STATUS) + '.', true);
      props.setProperty('SLAV_' + id, marca);
      props.setProperty('SLAA_' + id, marca);
    } else if (s === 'amarelo' && marcas['SLAA_' + id] !== marca) {
      notificar_(equipe, ch, 'SLA_ALERTA', 'Prazo perto de vencer: ' + id, loja + ' — vence em ' + dataBr_(ch.PRAZO_VIGENTE, true) + '.', false);
      props.setProperty('SLAA_' + id, marca);
    }
    // 1º atendimento atrasado (só coordenação)
    const p1 = ch.PRAZO_1O_ATENDIMENTO;
    if (!ch.DATA_1O_ATENDIMENTO && p1 instanceof Date && agora > p1 && marcas['SLA1_' + id] !== String(p1.getTime())) {
      notificar_(idsCoordenacao_(ch), ch, 'SLA_1O_ATENDIMENTO', '1º atendimento atrasado: ' + id, loja + ' — o 1º atendimento devia ter começado até ' + dataBr_(p1, true) + '.', false);
      props.setProperty('SLA1_' + id, String(p1.getTime()));
    }
  });
  enviarFilaEmails_();
  // limpa marcas de chamados que já saíram do relógio
  Object.keys(marcas).forEach(k => {
    const x = k.match(/^SLA[AV1]_(.+)$/);
    if (x && !ativos[x[1]]) props.deleteProperty(k);
  });
  marcarAlteracao_();
}

/* ============================== RESUMO DO DIA (07h30) ============================== */

function resumoDiario() {
  _memo = {};
  const agora = new Date(), hoje = dataIso_(agora);
  const dia = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'][agora.getDay()];
  const dias = listaCfg_('RESUMO_DIAS');
  if (dias.length && dias.indexOf(dia) < 0) return;
  if (feriadoNacional_(agora)) return; // feriado nacional (todo ano na mesma data; os da Páscoa são recalculados)
  const m = mapas_(), url = appUrl_();
  const hojeProg = (u, rows) => rows.filter(c => c.STATUS === 'PROGRAMADO' && c.DATA_PROGRAMADA instanceof Date && dataIso_(c.DATA_PROGRAMADA) === hoje && (u.PERFIL !== 'TECNICO' || ehDoTecnico_(u, c)));
  const linha = c => '<li><b>' + c.ID_CHAMADO + '</b> · ' + esc_(m.loja[c.ID_LOJA] || '') + ' · ' + esc_(prioEfetiva_(c)) +
    (c.DATA_PROGRAMADA instanceof Date ? ' · ' + dataBr_(c.DATA_PROGRAMADA, true) : '') +
    '<br><span style="color:#5B6B82">' + esc_(String(c.DESCRICAO || '').slice(0, 120)) + '</span></li>';
  let enviados = 0;
  table_('USUARIOS').filter(u => u.ATIVO === 'SIM' && /@/.test(String(u.EMAIL || '')) && (u.PERFIL === 'COORDENADOR' || u.PERFIL === 'TECNICO')).forEach(u => {
    const rows = chamadosVisiveis_(u);
    const blocos = u.PERFIL === 'TECNICO'
      ? [['Em execução', filtrarEscopo_(u, rows, 'execucao', agora)], ['Programados para hoje', hojeProg(u, rows)], ['Atrasados', filtrarEscopo_(u, rows, 'atrasadas', agora)]]
      : [['Aguardando triagem', filtrarEscopo_(u, rows, 'triagem', agora)], ['Atrasados', filtrarEscopo_(u, rows, 'atrasadas', agora)],
        ['Programados para hoje', hojeProg(u, rows)], ['Parados (aguardando)', filtrarEscopo_(u, rows, 'aguardando', agora)]];
    const cheios = blocos.filter(b => b[1].length);
    if (!cheios.length) return;
    const html = '<p>Bom dia, ' + esc_(String(u.NOME).split(' ')[0]) + '. Este é o resumo dos chamados de hoje.</p>' +
      cheios.map(b => '<h3 style="color:#0B2545;margin:18px 0 6px">' + b[0] + ' (' + b[1].length + ')</h3><ul>' +
        b[1].slice(0, 15).map(linha).join('') + (b[1].length > 15 ? '<li>… e mais ' + (b[1].length - 15) + '</li>' : '') + '</ul>').join('') +
      (url ? '<p>' + botaoEmail_(url, 'Abrir o sistema') + '</p>' : '');
    if (enviarEmail_(u.EMAIL, 'Resumo do dia — ' + dataBr_(agora), html)) enviados++;
  });
  return enviados;
}

/* ============================== CALENDÁRIO ============================== */

function apiCalendario_(u, p) {
  const ini = inicioDia_(p.inicio), fim = inicioDia_(p.fim);
  fim.setDate(fim.getDate() + 1);
  if (fim - ini > 62 * 864e5) throw new Error('Período muito longo.');
  const m = mapas_();
  const dentro = d => d instanceof Date && d >= ini && d < fim;
  let chs = chamadosVisiveis_(u).filter(c => dentro(c.DATA_PROGRAMADA) && c.STATUS !== 'CANCELADO');
  if (p.loja) chs = chs.filter(c => c.ID_LOJA === p.loja);
  // Filtro por técnico: os chamados dele e os que estão só com a equipe dele
  const tecFiltro = p.tecnico ? findBy_('TECNICOS', 'ID_TECNICO', p.tecnico) : null;
  const eqFiltro = tecFiltro ? tecFiltro.ID_EQUIPE : '';
  if (p.tecnico) chs = chs.filter(c => c.ID_TECNICO === p.tecnico || (!c.ID_TECNICO && eqFiltro && c.ID_EQUIPE === eqFiltro));
  const itens = chs.map(c => ({
    tipo: c.TIPO_MANUTENCAO === 'PREVENTIVA' ? 'PREVENTIVA' : 'CORRETIVA', id: c.ID_CHAMADO, quando: c.DATA_PROGRAMADA,
    hora: horaTxt_(c.HORA_PROGRAMADA), loja: m.loja[c.ID_LOJA] || '', titulo: (m.cat[c.ID_CATEGORIA] || '') + ' — ' + String(c.DESCRICAO || '').slice(0, 70),
    prioridade: prioEfetiva_(c), status: c.STATUS, tecnico: m.tec[c.ID_TECNICO] || (m.equipe[c.ID_EQUIPE] ? 'Equipe ' + m.equipe[c.ID_EQUIPE] : ''),
    foraJanela: STATUS_SEM_RELOGIO.indexOf(c.STATUS) < 0 && !checarJanela_(c, c.DATA_PROGRAMADA).ok
  }));
  // Preventivas previstas (a partir da Fase 4 viram chamado sozinhas; aqui aparecem como previsão)
  const lojasVis = lojasDoUsuario_(u);
  const ativo = id => { const c = id && findBy_('CHAMADOS', 'ID_CHAMADO', id); return c && STATUS_FINAIS.indexOf(c.STATUS) < 0; };
  table_('MANUTENCOES_PERIODICAS').filter(pv => pv.STATUS !== 'INATIVO' && dentro(pv.PROXIMA_EXECUCAO) &&
    (lojasVis === '*' || lojasVis.indexOf(pv.ID_LOJA) >= 0) && (!p.loja || pv.ID_LOJA === p.loja) &&
    (u.PERFIL !== 'TECNICO' || (!!equipeDoUsuario_(u) && pv.ID_EQUIPE === equipeDoUsuario_(u))) && (!p.tecnico || (!!eqFiltro && pv.ID_EQUIPE === eqFiltro)) &&
    !ativo(pv.ULTIMO_ID_CHAMADO))
    .forEach(pv => itens.push({
      tipo: 'PREVENTIVA', previsto: true, id: pv.ID_PREVENTIVA, quando: pv.PROXIMA_EXECUCAO, hora: '', loja: m.loja[pv.ID_LOJA] || '',
      titulo: 'Preventiva ' + String(pv.PERIODICIDADE || '').toLowerCase() + (m.eq[pv.ID_EQUIPAMENTO] ? ' — ' + m.eq[pv.ID_EQUIPAMENTO] : ''),
      prioridade: '', status: 'PREVISTA', tecnico: m.equipe[pv.ID_EQUIPE] ? 'Equipe ' + m.equipe[pv.ID_EQUIPE] : '', foraJanela: false
    }));
  // Lista para o filtro (o técnico só vê a própria agenda, então não precisa)
  const tecnicos = u.PERFIL === 'TECNICO' ? [] : table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO')
    .map(t => ({ v: t.ID_TECNICO, t: m.tec[t.ID_TECNICO] || t.ID_TECNICO })).sort((a, b) => a.t.localeCompare(b.t));
  return { itens: itens, lojas: opcoesRef_(u, 'ID_LOJA'), tecnicos: tecnicos };
}
