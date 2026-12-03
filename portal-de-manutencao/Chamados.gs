/******************************************************************************
 * FASE 2 — CHAMADOS
 * Abertura com fotos, lista, detalhe, 9 status e transições, comentários,
 * link externo de fotos, notificações, central do coordenador, agenda do
 * técnico e fechamento automático. Prazos em horas úteis (janelas da loja
 * e feriados); EMERGÊNCIA em horas corridas.
 ******************************************************************************/

const STATUS_FINAIS = ['FECHADO', 'CANCELADO', 'EXCLUIDO'];
const STATUS_SEM_RELOGIO = ['CONCLUIDO', 'FECHADO', 'CANCELADO', 'EXCLUIDO'];
const STATUS_ALTERAVEIS = ['ABERTO', 'TRIAGEM', 'PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO', 'CONCLUIDO', 'FECHADO', 'REABERTO', 'CANCELADO'];
// EXCLUIDO: o ADMIN excluiu. Some do site para todos, mas a linha fica na planilha (com motivo e auditoria).
const PRIORIDADES = ['EMERGENCIA', 'ALTA', 'MEDIA', 'BAIXA'];
const ETAPAS_FOTO = ['ABERTURA', 'ANTES', 'DEPOIS', 'NF', 'LAUDO'];
const MAX_FOTOS_POR_ENVIO = 6;
const TAM_PAGINA = 50;
const DIAS_SEMANA = { DOM: 0, SEG: 1, TER: 2, QUA: 3, QUI: 4, SEX: 5, SAB: 6 };
const ROTULO_STATUS = {
  ABERTO: 'Aberto', TRIAGEM: 'Em triagem', PROGRAMADO: 'Programado', EM_EXECUCAO: 'Em execução', AGUARDANDO: 'Aguardando',
  CONCLUIDO: 'Concluído', FECHADO: 'Fechado', REABERTO: 'Reaberto', CANCELADO: 'Cancelado'
};

function rotasFase2_() {
  return {
    chamadoFormulario: apiChamadoFormulario_, chamadoAbrir: apiChamadoAbrir_, equipamentoInfo: apiEquipamentoInfo_,
    chamadosListar: apiChamadosListar_, chamadoDetalhe: apiChamadoDetalhe_, chamadoAcao: apiChamadoAcao_,
    ordemServico: apiOrdemServico_, chamadoComentar: apiChamadoComentar_, chamadoAnexar: apiChamadoAnexar_, anexoExcluir: apiAnexoExcluir_, anexoImagem: apiAnexoImagem_, anexosMiniaturas: apiAnexosMiniaturas_,
    linkUpload: apiLinkUpload_, linkEquipamento: apiLinkEquipamento_, chamadoConfirmarEquipamento: apiChamadoConfirmarEquipamento_, central: apiCentral_, agenda: apiAgenda_,
    notificacoes: apiNotificacoes_, notificacaoLer: apiNotificacaoLer_, pulso: apiPulso_
  };
}

function rotasPublicasFase2_() {
  return { uploadInfo: apiUploadInfo_, uploadEnviar: apiUploadEnviar_, equipLinkInfo: apiEquipLinkInfo_, equipLinkConfirmar: apiEquipLinkConfirmar_ };
}

/* ============================== APOIO ============================== */

function ehGestao_(u) { return GESTAO.indexOf(u.PERFIL) >= 0; }
function prioEfetiva_(ch) { return ch.PRIORIDADE || ch.URGENCIA_LOJA || 'MEDIA'; }
function dataIso_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function dataBr_(d, hora) { return d instanceof Date ? Utilities.formatDate(d, TZ, hora ? 'dd/MM/yyyy HH:mm' : 'dd/MM/yyyy') : ''; }
function listaCfg_(k) { return String(cfg_(k, padrao_(k)) || '').split(',').map(s => s.trim()).filter(Boolean); }

/** Texto vindo do site: corta no tamanho e impede que vire fórmula na planilha. */
function txt_(s, max) {
  let t = String(s === null || s === undefined ? '' : s).trim();
  if (max) t = t.slice(0, max);
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}

function horaTxt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  return String(v || '').replace(/^'/, '');
}

function dataHora_(data, hora) {
  const m = String(data || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const h = String(hora || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) throw new Error('Informe a data.');
  if (!h) throw new Error('Informe a hora.');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(h[1]), Number(h[2]));
}

function inicioDia_(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) throw new Error('Data inválida.');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Equipe do técnico: a que está no usuário (tela Usuários) ou, se lá estiver vazio, a do cadastro de Técnicos.
 * (A equipe pode ter sido informada em qualquer um dos dois lugares; os dois valem.)
 */
function equipeDoUsuario_(u) {
  if (u.ID_EQUIPE) return u.ID_EQUIPE;
  if (!_memo._eqTec) { _memo._eqTec = {}; table_('TECNICOS').forEach(t => { if (t.ID_USUARIO && t.ID_EQUIPE && t.STATUS !== 'INATIVO') _memo._eqTec[t.ID_USUARIO] = t.ID_EQUIPE; }); }
  return _memo._eqTec[u.ID_USUARIO] || '';
}

/** Técnico atribuído: pelo ID_TECNICO; se o chamado só tem equipe, qualquer técnico da equipe. */
function ehDoTecnico_(u, ch) {
  if (u.PERFIL !== 'TECNICO') return false;
  if (!visivelParaTecnico_(ch)) return false;
  if (ch.ID_TECNICO) return !!u.ID_TECNICO && ch.ID_TECNICO === u.ID_TECNICO;
  const eq = equipeDoUsuario_(u);
  return !!eq && ch.ID_EQUIPE === eq;
}

/*
 * O chamado já chegou na etapa do técnico? (Parâmetros, editáveis pelo site)
 * - TECNICO_STATUS_VISIVEIS: situações em que o técnico enxerga o chamado ("TODOS" = qualquer uma).
 * - TECNICO_SO_TRIADOS = SIM: chamado encaminhado sozinho (equipe padrão / agenda) só aparece depois
 *   que a coordenação faz a triagem (define a prioridade oficial, programa ou assume o chamado).
 * Vale para lista, agenda, detalhe, ações e avisos. O chamado que o próprio técnico abriu ele sempre vê.
 */
function chamadoTriado_(ch) { return !!ch.PRIORIDADE || !!ch.ID_COORDENADOR; }
function visivelParaTecnico_(ch) {
  const k = '_visTec';
  if (!_memo[k]) _memo[k] = { st: listaCfg_('TECNICO_STATUS_VISIVEIS').map(s => s.toUpperCase()), triado: String(cfg_('TECNICO_SO_TRIADOS', padrao_('TECNICO_SO_TRIADOS'))).toUpperCase() !== 'NAO' };
  const c = _memo[k];
  if (c.st.length && c.st.indexOf('TODOS') < 0 && c.st.indexOf(ch.STATUS) < 0) return false;
  if (c.triado && !chamadoTriado_(ch)) return false;
  return true;
}

function podeVerChamado_(u, ch) {
  if (ehGestao_(u)) return true;
  if (u.PERFIL === PERFIL_EXTERNO) return true; // externo: consulta todos (o api() barra qualquer gravação)
  if (u.PERFIL === 'LOJA') return podeVerLoja_(u, ch.ID_LOJA);
  if (u.PERFIL === 'TECNICO') return ehDoTecnico_(u, ch) || ch.ID_SOLICITANTE === u.ID_USUARIO;
  return false;
}

function chamadoOuErro_(u, id) {
  const ch = findBy_('CHAMADOS', 'ID_CHAMADO', id);
  if (!ch || ch.STATUS === 'EXCLUIDO') throw new Error('Chamado não encontrado (pode ter sido excluído).');
  if (!podeVerChamado_(u, ch)) {
    audit_(u, 'CHAMADOS', 'ACESSO_NEGADO', '', '', '', id, 'Tentativa de abrir chamado fora do escopo');
    throw new Error('Permissão negada para este chamado.');
  }
  return ch;
}

function chamadosVisiveis_(u) {
  const rows = table_('CHAMADOS').filter(c => c.STATUS !== 'EXCLUIDO');
  if (ehGestao_(u) || u.PERFIL === PERFIL_EXTERNO) return rows;
  if (u.PERFIL === 'LOJA') {
    const l = lojasDoUsuario_(u);
    return rows.filter(c => l.indexOf(c.ID_LOJA) >= 0);
  }
  return rows.filter(c => podeVerChamado_(u, c));
}

/** Nomes para exibição (lojas, categorias, técnicos…), lidos uma vez por chamada. */
function mapas_() {
  if (_memo._mapas) return _memo._mapas;
  const m = { loja: {}, cat: {}, sub: {}, eq: {}, usr: {}, tec: {}, equipe: {} };
  table_('LOJAS').forEach(x => m.loja[x.ID_LOJA] = x.NOME_LOJA);
  table_('CATEGORIAS').forEach(x => m.cat[x.ID_CATEGORIA] = x.NOME_CATEGORIA);
  table_('SUBCATEGORIAS').forEach(x => m.sub[x.ID_SUBCATEGORIA] = x.NOME_SUBCATEGORIA);
  table_('EQUIPAMENTOS').forEach(x => m.eq[x.ID_EQUIPAMENTO] = x.NOME_EQUIPAMENTO + (x.TAG_PATRIMONIO ? ' · ' + x.TAG_PATRIMONIO : ''));
  table_('USUARIOS').forEach(x => m.usr[x.ID_USUARIO] = x.NOME);
  table_('EQUIPES').forEach(x => m.equipe[x.ID_EQUIPE] = x.NOME_EQUIPE);
  table_('TECNICOS').forEach(t => m.tec[t.ID_TECNICO] = m.usr[t.ID_USUARIO] || t.ID_TECNICO);
  _memo._mapas = m;
  return m;
}

function nomeAutor_(id, m) {
  if (!id || id === 'SISTEMA') return 'Sistema';
  if (id === 'LINK_EXTERNO') return 'Link externo';
  return m.usr[id] || id;
}

/** Chamados com o relógio do SLA parado (AGUARDANDO por peça, fornecedor ou aprovação). */
function pausados_() {
  if (_memo._pausados) return _memo._pausados;
  const s = {};
  Object.keys(PropertiesService.getScriptProperties().getProperties()).forEach(k => { if (k.indexOf('PAUSA_') === 0) s[k.slice(6)] = true; });
  return (_memo._pausados = s);
}

function semaforo_(ch, agora) {
  if (STATUS_SEM_RELOGIO.indexOf(ch.STATUS) >= 0 || !(ch.PRAZO_VIGENTE instanceof Date)) return '';
  if (ch.STATUS === 'AGUARDANDO' && pausados_()[ch.ID_CHAMADO]) return 'pausado';
  const fim = ch.PRAZO_VIGENTE.getTime(), t = agora.getTime();
  if (t > fim) return 'vermelho';
  const ini = new Date(ch.DATA_HORA_ABERTURA).getTime();
  const pct = fim > ini ? (t - ini) / (fim - ini) : 1;
  return pct >= Number(cfg_('SLA_ALERTA_PCT', 0.7)) ? 'amarelo' : 'verde';
}

function resumoChamado_(ch, agora) {
  const m = mapas_();
  return {
    ID_CHAMADO: ch.ID_CHAMADO, DATA_HORA_ABERTURA: ch.DATA_HORA_ABERTURA, ID_LOJA: ch.ID_LOJA,
    // para o tempo de execução em todos os cartões (vazio vira '' — o Google descarta null no caminho até a tela)
    DATA_INICIO: ch.DATA_INICIO instanceof Date ? ch.DATA_INICIO : '', DATA_CONCLUSAO: ch.DATA_CONCLUSAO instanceof Date ? ch.DATA_CONCLUSAO : '', LOJA: m.loja[ch.ID_LOJA] || ch.ID_LOJA,
    CATEGORIA: m.cat[ch.ID_CATEGORIA] || '', SUBCATEGORIA: m.sub[ch.ID_SUBCATEGORIA] || '', EQUIPAMENTO: m.eq[ch.ID_EQUIPAMENTO] || '',
    LOCAL: ch.LOCAL, DESCRICAO: String(ch.DESCRICAO || '').slice(0, 180), PRIORIDADE: prioEfetiva_(ch), TRIADO: !!ch.PRIORIDADE,
    STATUS: ch.STATUS, PRAZO_VIGENTE: ch.PRAZO_VIGENTE, DATA_PROGRAMADA: ch.DATA_PROGRAMADA, TIPO_MANUTENCAO: ch.TIPO_MANUTENCAO,
    TECNICO: m.tec[ch.ID_TECNICO] || '', EQUIPE: m.equipe[ch.ID_EQUIPE] || '', semaforo: semaforo_(ch, agora), AUTO: ch.ROTEAMENTO === 'AUTOMATICO'
  };
}

/** Grava alterações no chamado (com auditoria) e carimba a última atualização. */
function salvarChamado_(u, ch, changes) {
  changes.DATA_ULTIMA_ATUALIZACAO = new Date();
  update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, changes, u);
  Object.assign(ch, changes);
}

function hist_(u, ch, de, para, obs, visivelLoja) {
  insert_('HISTORICO_CHAMADOS', {
    ID_HISTORICO: newId_('HISTORICO_CHAMADOS'), ID_CHAMADO: ch.ID_CHAMADO, ID_USUARIO: u ? u.ID_USUARIO : 'SISTEMA',
    PERFIL_USUARIO: u ? u.PERFIL : 'SISTEMA', STATUS_ANTERIOR: de || '', STATUS_NOVO: para || '', OBSERVACAO: txt_(obs, 1000),
    VISIVEL_LOJA: visivelLoja === false ? 'NAO' : 'SIM', DATA_HORA: new Date()
  });
}

function histPrazo_(u, ch, anterior, novo, motivo) {
  insert_('HISTORICO_PRAZOS', {
    ID_HIST_PRAZO: newId_('HISTORICO_PRAZOS'), ID_CHAMADO: ch.ID_CHAMADO, DATA_HORA: new Date(), PRAZO_ANTERIOR: anterior || '',
    NOVO_PRAZO: novo, ID_USUARIO: u ? u.ID_USUARIO : 'SISTEMA', PERFIL_USUARIO: u ? u.PERFIL : 'SISTEMA', MOTIVO_JUSTIFICATIVA: txt_(motivo, 500)
  });
}

/* ============================== PRAZOS (SLA) ============================== */

function hm_(s) {
  const m = String(s || '').match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function faixa_(s) {
  const p = String(s || '').split('-');
  const a = hm_(p[0]), b = hm_(p[1]);
  return (a !== null && b !== null && b > a) ? [a, b] : null;
}

/** Aba JANELAS_MANUTENCAO como texto (em cache, trocado a cada alteração). */
function janelasTexto_() {
  if (_memo._janTxt) return _memo._janTxt;
  let chave = '';
  try { chave = 'TD_JAN_' + versaoTabela_('JANELAS_MANUTENCAO'); const c = lerCacheGrande_(chave); if (c) return (_memo._janTxt = c); } catch (e) { chave = ''; }
  const v = sheet_('JANELAS_MANUTENCAO').getDataRange().getDisplayValues();
  if (chave) { try { gravarCacheGrande_(chave, v); } catch (e) { /* opcional */ } }
  return (_memo._janTxt = v);
}

/** Janelas FUNCIONAMENTO da loja por dia da semana (0 = domingo). Sem cadastro, usa o horário padrão. */
function janelasLoja_(idLoja) {
  const key = '_jan_' + idLoja;
  if (_memo[key]) return _memo[key];
  const v = janelasTexto_(); // texto evita o bug de fuso das horas
  const h = v[0].map(x => String(x).trim());
  const ix = n => h.indexOf(n);
  const dias = [[], [], [], [], [], [], []];
  let achou = false;
  v.slice(1).forEach(r => {
    if (r[ix('ID_LOJA')] !== idLoja || r[ix('TIPO')] !== 'FUNCIONAMENTO' || r[ix('ID_CATEGORIA')]) return;
    const d = DIAS_SEMANA[r[ix('DIA_SEMANA')]];
    const f = faixa_(r[ix('HORA_INICIO')] + '-' + r[ix('HORA_FIM')]);
    if (d === undefined || !f) return;
    dias[d].push(f);
    achou = true;
  });
  if (!achou) {
    const semana = faixa_(cfg_('HORARIO_PADRAO_SEG_SAB', padrao_('HORARIO_PADRAO_SEG_SAB')));
    const dom = faixa_(cfg_('HORARIO_PADRAO_DOM', padrao_('HORARIO_PADRAO_DOM')));
    for (let d = 1; d <= 6; d++) if (semana) dias[d].push(semana);
    if (dom) dias[0].push(dom);
  }
  dias.forEach(x => x.sort((p, q) => p[0] - q[0]));
  return (_memo[key] = { dias: dias, padrao: !achou });
}

/*
 * Feriados se repetem todo ano: vale o dia e o mês da coluna DATA (o ano digitado não importa).
 * Exceção: os que dependem da Páscoa (Carnaval, Quarta de Cinzas, Sexta-feira Santa, Páscoa, Corpus Christi)
 * mudam de data a cada ano — para eles o sistema guarda a distância até a Páscoa do ano cadastrado e
 * recalcula sozinho nos outros anos.
 */
const RE_FERIADO_MOVEL = /carnaval|cinzas|paix[aã]o|sexta.?feira santa|p[aá]scoa|corpus christi/i;

/** Domingo de Páscoa do ano (algoritmo de Meeus/Jones/Butcher). */
function pascoa_(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

/** Datas (yyyy-MM-dd) em que um feriado cai, nos anos pedidos. */
function datasDoFeriado_(f, anos) {
  if (!(f.DATA instanceof Date)) return [];
  const d = f.DATA;
  if (RE_FERIADO_MOVEL.test(String(f.DESCRICAO || ''))) {
    const p0 = pascoa_(d.getFullYear());
    const dif = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - p0) / 864e5);
    return anos.map(a => { const p = pascoa_(a); return dataIso_(new Date(a, p.getMonth(), p.getDate() + dif)); });
  }
  return anos.filter(a => !(d.getMonth() === 1 && d.getDate() === 29) || new Date(a, 1, 29).getMonth() === 1)
    .map(a => dataIso_(new Date(a, d.getMonth(), d.getDate())));
}

/** Anos cobertos pelo cálculo de feriados (prazos e agenda olham no máximo alguns meses à frente/atrás). */
function anosFeriado_() { const a = new Date().getFullYear(); return [a - 2, a - 1, a, a + 1, a + 2]; }

function feriadosLoja_(idLoja) {
  const key = '_fer_' + idLoja;
  if (_memo[key]) return _memo[key];
  const loja = findBy_('LOJAS', 'ID_LOJA', idLoja) || {};
  const n = s => String(s || '').trim().toUpperCase();
  const set = {}, anos = anosFeriado_();
  table_('FERIADOS').forEach(f => {
    if (!(f.DATA instanceof Date)) return;
    const ab = n(f.ABRANGENCIA) || 'NACIONAL';
    if (ab === 'NACIONAL' || (ab === 'UF' && n(f.UF) && n(f.UF) === n(loja.UF)) || (ab === 'CIDADE' && n(f.CIDADE) && n(f.CIDADE) === n(loja.CIDADE))) {
      datasDoFeriado_(f, anos).forEach(k => set[k] = true);
    }
  });
  return (_memo[key] = set);
}

/** Hoje (ou a data) é feriado nacional? */
function feriadoNacional_(data) {
  const k = dataIso_(data), anos = [data.getFullYear()];
  return table_('FERIADOS').some(f => String(f.ABRANGENCIA || 'NACIONAL').toUpperCase() === 'NACIONAL' && datasDoFeriado_(f, anos).indexOf(k) >= 0);
}

/** Soma horas de SLA: corridas, ou só dentro do horário de funcionamento da loja, pulando feriados. */
function somarHorasSla_(inicio, horas, idLoja, corridas) {
  const direto = new Date(inicio.getTime() + horas * 3600000);
  if (corridas) return direto;
  const jan = janelasLoja_(idLoja).dias;
  if (!jan.some(d => d.length)) return direto;
  const fer = feriadosLoja_(idLoja);
  let rest = Math.round(horas * 60);
  let dia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  let minIni = inicio.getHours() * 60 + inicio.getMinutes();
  for (let i = 0; i < 800; i++) {
    if (!fer[dataIso_(dia)]) {
      for (const f of jan[dia.getDay()]) {
        if (f[1] <= minIni) continue;
        const s = Math.max(f[0], minIni), disp = f[1] - s;
        if (rest <= disp) return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, s + rest);
        rest -= disp;
      }
    }
    dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1);
    minIni = 0;
  }
  return direto;
}

/** Prazos de 1º atendimento e solução pela SLA_MATRIZ (categoria × prioridade). */
function prazos_(base, idLoja, idCat, prio) {
  const r = table_('SLA_MATRIZ').find(x => x.ID_CATEGORIA === idCat && x.PRIORIDADE === prio && x.ATIVO !== 'NAO');
  if (!r) return null;
  const corridas = prio === 'EMERGENCIA' || r.TIPO_CONTAGEM === 'CORRIDAS' || cfg_('SLA_TIPO_CONTAGEM', 'UTEIS') === 'CORRIDAS';
  return {
    solucao: somarHorasSla_(base, Number(r.HORAS_SOLUCAO) || 0, idLoja, corridas),
    primeiro: somarHorasSla_(base, Number(r.HORAS_1O_ATENDIMENTO) || 0, idLoja, corridas)
  };
}

/** Define a prioridade oficial e recalcula o prazo (registrado em HISTORICO_PRAZOS). */
function aplicarPrioridade_(u, ch, prio, motivo, changes) {
  if (PRIORIDADES.indexOf(prio) < 0) throw new Error('Prioridade inválida.');
  changes.PRIORIDADE = prio;
  if (prio === prioEfetiva_(ch)) return false;
  const pz = prazos_(new Date(ch.DATA_HORA_ABERTURA), ch.ID_LOJA, ch.ID_CATEGORIA, prio);
  if (!pz) return false;
  const novo = new Date(pz.solucao.getTime() + Number(ch.SLA_PAUSADO_MIN || 0) * 60000);
  histPrazo_(u, ch, ch.PRAZO_VIGENTE, novo, motivo);
  changes.PRAZO_VIGENTE = novo;
  if (!ch.DATA_INICIO) {
    changes.PRAZO_ORIGINAL = pz.solucao;
    changes.PRAZO_1O_ATENDIMENTO = pz.primeiro;
  }
  return true;
}

/** Ao sair de AGUARDANDO: soma o tempo parado e empurra o prazo (sem HISTORICO_PRAZOS). */
function encerrarPausa_(ch, changes) {
  const props = PropertiesService.getScriptProperties();
  const k = 'PAUSA_' + ch.ID_CHAMADO;
  const ini = Number(props.getProperty(k) || 0);
  if (!ini) return;
  const min = Math.max(0, Math.round((Date.now() - ini) / 60000));
  changes.SLA_PAUSADO_MIN = Number(ch.SLA_PAUSADO_MIN || 0) + min;
  if (ch.PRAZO_VIGENTE instanceof Date) changes.PRAZO_VIGENTE = new Date(ch.PRAZO_VIGENTE.getTime() + min * 60000);
  if (ch.PRAZO_1O_ATENDIMENTO instanceof Date && !ch.DATA_1O_ATENDIMENTO) changes.PRAZO_1O_ATENDIMENTO = new Date(ch.PRAZO_1O_ATENDIMENTO.getTime() + min * 60000);
  props.deleteProperty(k);
}

/* ============================== ID E PASTA ============================== */

function newIdChamado_() {
  const ano = Utilities.formatDate(new Date(), TZ, 'yyyy');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const k = 'SEQ_CH_' + ano;
    let n = Number(props.getProperty(k) || 0);
    if (!n) {
      const re = new RegExp('^CH-' + ano + '-(\\d+)$');
      table_('CHAMADOS').forEach(r => { const m = String(r.ID_CHAMADO || '').match(re); if (m) n = Math.max(n, Number(m[1])); });
    }
    n++;
    props.setProperty(k, String(n));
    return 'CH-' + ano + '-' + String(n).padStart(6, '0');
  } finally {
    lock.releaseLock();
  }
}

/**
 * /01. FOTOS DOS CHAMADOS/AAAA/<nome da loja>/CH-AAAA-NNNNNN/ — pastas privadas, só o script grava.
 * Pastas de ano e de loja são criadas sozinhas na primeira foto e lembradas (Script Properties)
 * para não procurar de novo no Drive a cada envio.
 */
function pastaChamado_(ch) {
  if (ch.ID_PASTA_DRIVE) {
    try { return DriveApp.getFolderById(ch.ID_PASTA_DRIVE); } catch (e) { /* recria abaixo */ }
  }
  const lock = LockService.getScriptLock(); // evita pasta de loja duplicada com duas fotos chegando juntas
  lock.waitLock(20000);
  try {
    const idRaiz = String(cfg_('ID_PASTA_RAIZ_DRIVE', PASTA_FOTOS_PADRAO));
    const ano = String(ch.ID_CHAMADO).split('-')[1];
    const base = 'PASTA_' + idRaiz.slice(-8) + '_' + ano;
    // atalho: a pasta da loja já é conhecida → vai direto nela (não abre a raiz nem a pasta do ano; menos idas ao Drive)
    const idLoja = PropertiesService.getScriptProperties().getProperty(base + '_' + ch.ID_LOJA);
    if (idLoja) {
      try { return DriveApp.getFolderById(idLoja).createFolder(ch.ID_CHAMADO); } catch (e) { /* pasta da loja sumiu: refaz o caminho abaixo */ }
    }
    const raiz = DriveApp.getFolderById(idRaiz);
    const loja = findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {};
    const nomeLoja = String(loja.NOME_LOJA || ch.ID_LOJA).replace(/[\/\\:*?"<>|]/g, '-').trim();
    const pAno = subpasta_(raiz, ano, base);
    const pLoja = subpasta_(pAno, nomeLoja, base + '_' + ch.ID_LOJA);
    return subpasta_(pLoja, ch.ID_CHAMADO, '');
  } finally {
    lock.releaseLock();
  }
}

/** Acha (ou cria) a subpasta pelo nome; com "chave", guarda o ID para as próximas vezes. */
function subpasta_(pai, nome, chave) {
  const props = PropertiesService.getScriptProperties();
  const id = chave ? props.getProperty(chave) : '';
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!(f.isTrashed && f.isTrashed())) return f; } catch (e) { /* procura de novo */ }
  }
  const it = pai.getFoldersByName(nome);
  const f = it.hasNext() ? it.next() : pai.createFolder(nome);
  if (chave) props.setProperty(chave, f.getId());
  return f;
}

/** Chave de envio de uma foto (gerada no aparelho): permite repetir o envio sem duplicar a foto. */
function chaveFoto_(ch, f) {
  const k = String(f && f.chave || '');
  return /^[A-Za-z0-9_-]{8,40}$/.test(k) ? 'UP_' + ch.ID_CHAMADO + '_' + k : '';
}

/** Quantas fotos do envio ainda não foram gravadas (as repetidas de uma nova tentativa não contam). */
function fotosNovas_(ch, fotos) {
  const chaves = (fotos || []).map(f => chaveFoto_(ch, f));
  const ja = CacheService.getScriptCache().getAll(chaves.filter(Boolean));
  return chaves.filter(k => !k || !ja[k]).length;
}

/**
 * Grava fotos (dataURL JPEG/PNG já comprimidas no navegador) no Drive e em ANEXOS.
 * - Uma foto por vez dentro da mesma execução (o Drive recusa chamadas simultâneas).
 * - Foto com "chave" já gravada (nova tentativa do aparelho) não é gravada de novo: devolve o mesmo anexo, com _repetida.
 * - Se o Drive falhar no meio, o que já subiu é registrado antes de avisar o erro (a nova tentativa só manda o que falta).
 */
function salvarFotos_(ch, fotos, meta) {
  if (!fotos || !fotos.length) return [];
  if (fotos.length > MAX_FOTOS_POR_ENVIO) throw new Error('Envie no máximo ' + MAX_FOTOS_POR_ENVIO + ' fotos por vez.');
  const dados = fotos.map(f => {
    const m = String(f && f.dados || '').match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw new Error('Arquivo inválido: envie apenas fotos (JPG ou PNG).');
    if (m[2].length > 7000000) throw new Error('Foto muito grande.');
    return m;
  });
  const cache = CacheService.getScriptCache();
  const chaves = fotos.map(f => chaveFoto_(ch, f));
  const ja = cache.getAll(chaves.filter(Boolean));
  const saida = fotos.map((f, i) => chaves[i] && ja[chaves[i]] ? { ID_ANEXO: ja[chaves[i]], _repetida: true } : null);
  const faltam = dados.map((m, i) => i).filter(i => !saida[i]);
  if (!faltam.length) return saida;
  const pasta = comRetry_(() => pastaChamado_(ch));
  if (!ch.ID_PASTA_DRIVE) { update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { ID_PASTA_DRIVE: pasta.getId() }, null, true); ch.ID_PASTA_DRIVE = pasta.getId(); }
  const carimbo = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
  const ids = newIds_('ANEXOS', faltam.length);
  const rows = [], feitos = [];
  let erro = null;
  for (let n = 0; n < faltam.length; n++) {
    const i = faltam[n], m = dados[i];
    const nome = meta.etapa + '_' + carimbo + '_' + ids[n].replace('ANX-', '') + (m[1] === 'image/png' ? '.png' : '.jpg');
    let file;
    try { file = comRetry_(() => pasta.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nome))); } catch (e) { erro = e; break; }
    // miniatura feita no próprio celular: a tela mostra na hora, sem ir ao Drive
    const mini = String(fotos[i].mini || '');
    if (/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(mini) && mini.length < 95000) cache.put('TH_' + ids[n], mini, 21600);
    const idDrive = file.getId();
    const row = {
      ID_ANEXO: ids[n], ID_CHAMADO: ch.ID_CHAMADO, NOME_ARQUIVO: nome, ID_DRIVE: idDrive, URL_DRIVE: 'https://drive.google.com/file/d/' + idDrive + '/view', // montado aqui: pedir o link ao Drive custa mais uma ida
      TIPO_ANEXO: meta.tipo || 'FOTO', ETAPA: meta.etapa, VISIVEL_LOJA: meta.visivel || 'SIM', ORIGEM: meta.origem || 'APP',
      ID_LINK_UPLOAD: meta.token || '', ENVIADO_POR: txt_(meta.por, 120), DATA_ENVIO: new Date()
    };
    rows.push(row); feitos.push(i); saida[i] = row;
  }
  if (rows.length) {
    insertMany_('ANEXOS', rows);
    feitos.forEach(i => { if (chaves[i]) cache.put(chaves[i], saida[i].ID_ANEXO, 3600); });
  }
  if (erro) throw erro;
  return saida;
}

/** Todas as miniaturas de um chamado numa chamada só (antes era uma por foto, e o Drive recusava o excesso). */
function apiAnexosMiniaturas_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  const loja = u.PERFIL === 'LOJA';
  // p.ids: só as que a tela ainda não tem; p.max: quantas buscar no Drive nesta chamada (a tela pede em pequenos lotes
  // e vai mostrando cada lote assim que chega, em vez de esperar todas)
  const so = Array.isArray(p.ids) && p.ids.length ? p.ids.map(String) : null;
  const anexos = table_('ANEXOS').filter(a => a.ID_CHAMADO === ch.ID_CHAMADO && anexoAtivo_(a) && (!loja || a.VISIVEL_LOJA !== 'NAO') && (!so || so.indexOf(a.ID_ANEXO) >= 0));
  const max = Math.max(1, Math.min(12, Number(p.max) || 12));
  const cache = CacheService.getScriptCache();
  const achados = cache.getAll(anexos.map(a => 'TH_' + a.ID_ANEXO));
  const r = {};
  let buscas = 0;
  anexos.forEach(a => {
    const c = achados['TH_' + a.ID_ANEXO];
    if (c) { r[a.ID_ANEXO] = c; return; }
    if (buscas >= max) return; // o resto vem no próximo pedido da tela
    buscas++;
    try {
      const f = comRetry_(() => DriveApp.getFileById(a.ID_DRIVE), 2);
      let b = null;
      try { b = f.getThumbnail(); } catch (e) { b = null; }
      if (!b) { const cheio = f.getBlob(); if (cheio.getBytes().length < 70000) b = cheio; }
      if (!b) return;
      const url = 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes());
      r[a.ID_ANEXO] = url;
      if (url.length < 95000) cache.put('TH_' + a.ID_ANEXO, url, 21600);
    } catch (e) { /* miniatura é opcional: a foto abre pelo clique */ }
  });
  return r;
}

/* ============================== NOTIFICAÇÕES ============================== */

function idsGestao_(perfis) {
  return table_('USUARIOS').filter(x => x.ATIVO === 'SIM' && perfis.indexOf(x.PERFIL) >= 0).map(x => x.ID_USUARIO);
}

function idsCoordenacao_(ch) {
  if (ch.ID_COORDENADOR) return [ch.ID_COORDENADOR];
  const c = idsGestao_(['COORDENADOR']);
  return c.length ? c : idsGestao_(DIRECAO);
}

function idsLoja_(idLoja) {
  const ativos = {};
  table_('USUARIOS').forEach(x => { if (x.ATIVO === 'SIM' && x.PERFIL === 'LOJA') ativos[x.ID_USUARIO] = true; });
  return table_('USUARIO_LOJAS').filter(v => v.ID_LOJA === idLoja && v.ATIVO === 'SIM' && ativos[v.ID_USUARIO]).map(v => v.ID_USUARIO);
}

function idsTecnico_(ch) {
  if (!visivelParaTecnico_(ch)) return []; // ainda não chegou na etapa do técnico: não recebe aviso de um chamado que não vê
  if (ch.ID_TECNICO) {
    const t = findBy_('TECNICOS', 'ID_TECNICO', ch.ID_TECNICO);
    return t && t.ID_USUARIO ? [t.ID_USUARIO] : [];
  }
  if (ch.ID_EQUIPE) return table_('USUARIOS').filter(x => x.ATIVO === 'SIM' && x.PERFIL === 'TECNICO' && equipeDoUsuario_(x) === ch.ID_EQUIPE).map(x => x.ID_USUARIO);
  return [];
}

function botaoEmail_(url, texto) {
  return '<a href="' + url + '" style="background:#0B2545;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">' + esc_(texto) + '</a>';
}

function linkChamado_(ch) {
  const url = appUrl_();
  return url && ch ? url + '?ch=' + encodeURIComponent(ch.ID_CHAMADO) : url;
}

/**
 * Grava notificação interna para cada usuário (sempre) e, se comEmail, manda um e-mail
 * (respeitando o limite diário). ID_USUARIO é sempre de usuário, nunca ID_TECNICO.
 */
function notificar_(ids, ch, tipo, titulo, msg, comEmail, exceto) {
  const us = {};
  table_('USUARIOS').forEach(x => us[x.ID_USUARIO] = x);
  const alvo = ids.filter((id, i) => id && ids.indexOf(id) === i && id !== exceto && us[id] && us[id].ATIVO === 'SIM');
  if (!alvo.length) return;
  const emails = comEmail ? alvo.map(id => String(us[id].EMAIL || '').trim()).filter(e => /@/.test(e)) : [];
  let enviado = false;
  if (emails.length) {
    const url = linkChamado_(ch);
    enviado = enfileirarEmail_(emails.join(','), titulo, '<p>' + esc_(msg) + '</p>' + (url ? '<p>' + botaoEmail_(url, 'Abrir o chamado') + '</p>' : ''));
  }
  const agora = new Date();
  const novosIds = newIds_('NOTIFICACOES', alvo.length);
  insertMany_('NOTIFICACOES', alvo.map((id, i) => ({
    ID_NOTIFICACAO: novosIds[i], ID_CHAMADO: ch ? ch.ID_CHAMADO : '', ID_USUARIO: id, TIPO: tipo, TITULO: txt_(titulo, 200),
    MENSAGEM: txt_(msg, 500), DATA_HORA: agora, LIDA: 'NAO', CANAL: emails.length ? 'SITE+EMAIL' : 'SITE',
    ENVIADO_EMAIL: enviado && us[id].EMAIL ? 'SIM' : 'NAO'
  })));
  CacheService.getScriptCache().removeAll(alvo.map(id => 'NL_' + id));
}

function apiNotificacoes_(u) {
  const rows = table_('NOTIFICACOES').filter(n => n.ID_USUARIO === u.ID_USUARIO);
  return {
    naoLidas: rows.filter(n => n.LIDA !== 'SIM').length,
    itens: rows.slice(-40).reverse().map(n => ({
      ID_NOTIFICACAO: n.ID_NOTIFICACAO, ID_CHAMADO: n.ID_CHAMADO, TIPO: n.TIPO, TITULO: n.TITULO, MENSAGEM: n.MENSAGEM,
      DATA_HORA: n.DATA_HORA, lida: n.LIDA === 'SIM'
    }))
  };
}

function apiNotificacaoLer_(u, p) {
  const sh = sheet_('NOTIFICACOES');
  const v = sh.getDataRange().getValues();
  const h = v[0].map(x => String(x).trim());
  const cU = h.indexOf('ID_USUARIO'), cL = h.indexOf('LIDA'), cD = h.indexOf('DATA_LEITURA'), cI = h.indexOf('ID_NOTIFICACAO');
  const agora = new Date();
  let n = 0;
  for (let i = 1; i < v.length; i++) {
    if (v[i][cU] !== u.ID_USUARIO || v[i][cL] === 'SIM') continue;
    if (p.id && v[i][cI] !== p.id) continue;
    if (cD === cL + 1) sh.getRange(i + 1, cL + 1, 1, 2).setValues([['SIM', agora]]);
    else { sh.getRange(i + 1, cL + 1).setValue('SIM'); sh.getRange(i + 1, cD + 1).setValue(agora); }
    n++;
  }
  invalidate_('NOTIFICACOES');
  CacheService.getScriptCache().remove('NL_' + u.ID_USUARIO);
  return { lidas: n };
}

/** Consulta leve feita pelo site a cada 30 s: há dados novos? quantas notificações não lidas? */
function apiPulso_(u) {
  const cache = CacheService.getScriptCache();
  let nl = cache.get('NL_' + u.ID_USUARIO);
  if (nl === null) {
    nl = String(table_('NOTIFICACOES').filter(n => n.ID_USUARIO === u.ID_USUARIO && n.LIDA !== 'SIM').length);
    cache.put('NL_' + u.ID_USUARIO, nl, 600);
  }
  return { ver: cache.get('VER_DADOS') || '0', naoLidas: Number(nl), sync: ehGestao_(u) ? infoSync_(u) : null };
}

/* ============================== ABERTURA ============================== */

function apiChamadoFormulario_(u) {
  exigir_(u, TODOS);
  const lojas = opcoesRef_(u, 'ID_LOJA');
  const vis = {};
  lojas.forEach(l => vis[l.v] = true);
  const ativo = x => x.STATUS !== 'INATIVO';
  const ord = (a, b) => a.t.localeCompare(b.t);
  return {
    lojas: lojas,
    categorias: table_('CATEGORIAS').filter(ativo).map(x => ({ v: x.ID_CATEGORIA, t: x.NOME_CATEGORIA })).sort(ord),
    subcategorias: table_('SUBCATEGORIAS').filter(ativo).map(x => ({ v: x.ID_SUBCATEGORIA, t: x.NOME_SUBCATEGORIA, c: x.ID_CATEGORIA })).sort(ord),
    equipamentos: table_('EQUIPAMENTOS').filter(x => equipamentoEmUso_(x) && vis[x.ID_LOJA]).map(x => ({
      v: x.ID_EQUIPAMENTO, t: x.NOME_EQUIPAMENTO + (x.TAG_PATRIMONIO ? ' · ' + x.TAG_PATRIMONIO : ''), l: x.ID_LOJA,
      c: x.ID_CATEGORIA, s: x.ID_SUBCATEGORIA, local: x.LOCAL
    })).sort(ord),
    urgencias: PRIORIDADES,
    // Coordenador para cima pode direcionar para uma equipe já na abertura (é assim que a equipe de emergência é acionada)
    equipes: ehGestao_(u) ? table_('EQUIPES').filter(ativo).map(x => ({ v: x.ID_EQUIPE, t: x.NOME_EQUIPE + (x.TIPO_EQUIPE === 'EMERGENCIA' ? ' (emergência)' : '') })).sort(ord) : []
  };
}

function apiEquipamentoInfo_(u, p) {
  const eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', p.id);
  if (!eq || !podeVerLoja_(u, eq.ID_LOJA)) throw new Error('Equipamento não encontrado.');
  const dias = Number(cfg_('REINCIDENCIA_DIAS', 90));
  const lim = Date.now() - dias * 864e5;
  const qtd = table_('CHAMADOS').filter(c => c.ID_EQUIPAMENTO === eq.ID_EQUIPAMENTO && c.STATUS !== 'CANCELADO' && c.STATUS !== 'EXCLUIDO' &&
    c.ID_CHAMADO !== p.exceto && new Date(c.DATA_HORA_ABERTURA).getTime() >= lim).length;
  const garantia = eq.DATA_FIM_GARANTIA instanceof Date && eq.DATA_FIM_GARANTIA.getTime() >= Date.now();
  const r = { qtd: qtd, dias: dias, garantia: garantia, fimGarantia: garantia ? eq.DATA_FIM_GARANTIA : '' };
  if (ehGestao_(u) && garantia && eq.ID_FORNECEDOR_GARANTIA) {
    const f = findBy_('FORNECEDORES', 'ID_FORNECEDOR', eq.ID_FORNECEDOR_GARANTIA);
    r.fornecedor = f ? f.RAZAO_SOCIAL : '';
  }
  return r;
}

function apiChamadoAbrir_(u, p) {
  exigir_(u, TODOS);
  const d = p.chamado || {};
  const loja = findBy_('LOJAS', 'ID_LOJA', d.ID_LOJA);
  if (!loja || loja.STATUS === 'INATIVO') throw new Error('Escolha a loja.');
  if (!podeVerLoja_(u, loja.ID_LOJA)) {
    audit_(u, 'CHAMADOS', 'ACESSO_NEGADO', '', '', '', loja.ID_LOJA, 'Abertura em loja fora do escopo');
    throw new Error('Loja fora do seu acesso.');
  }
  const cat = findBy_('CATEGORIAS', 'ID_CATEGORIA', d.ID_CATEGORIA);
  if (!cat || cat.STATUS === 'INATIVO') throw new Error('Escolha a categoria.');
  let sub = '';
  if (d.ID_SUBCATEGORIA) {
    const s = findBy_('SUBCATEGORIAS', 'ID_SUBCATEGORIA', d.ID_SUBCATEGORIA);
    if (!s || s.ID_CATEGORIA !== cat.ID_CATEGORIA) throw new Error('Subcategoria inválida para a categoria.');
    sub = s.ID_SUBCATEGORIA;
  }
  let eq = null;
  if (d.ID_EQUIPAMENTO) {
    eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', d.ID_EQUIPAMENTO);
    if (!eq || eq.ID_LOJA !== loja.ID_LOJA) throw new Error('O equipamento não pertence a esta loja.');
    if (!equipamentoEmUso_(eq)) throw new Error('Este equipamento não está mais em uso (' + String(eq.STATUS).toLowerCase().replace(/_/g, ' ') + ').');
  }
  const descricao = txt_(d.DESCRICAO, 3000);
  if (descricao.length < 10) throw new Error('Descreva o problema (mínimo 10 caracteres).');
  const urg = String(d.URGENCIA_LOJA || '');
  if (PRIORIDADES.indexOf(urg) < 0) throw new Error('Informe a urgência.');
  const fotos = p.fotos || [];
  if (fotos.length > MAX_FOTOS_POR_ENVIO) throw new Error('Envie no máximo ' + MAX_FOTOS_POR_ENVIO + ' fotos na abertura.');

  const rota = rotearChamado_(u, loja, cat, d);
  const agora = new Date();
  const id = newIdChamado_();
  const pz = prazos_(agora, loja.ID_LOJA, cat.ID_CATEGORIA, urg);
  const ch = {
    ID_CHAMADO: id, DATA_HORA_ABERTURA: agora, ORIGEM: u.PERFIL === 'LOJA' ? 'LOJA' : (u.PERFIL === 'TECNICO' ? 'TECNICO' : 'COORDENACAO'),
    ID_LOJA: loja.ID_LOJA, ID_SOLICITANTE: u.ID_USUARIO, ID_EQUIPAMENTO: eq ? eq.ID_EQUIPAMENTO : '',
    LOCAL: txt_(d.LOCAL, 200) || (eq ? eq.LOCAL : ''), ID_CATEGORIA: cat.ID_CATEGORIA, ID_SUBCATEGORIA: sub,
    TIPO_MANUTENCAO: 'CORRETIVA', DESCRICAO: descricao, URGENCIA_LOJA: urg, PRIORIDADE: '', CRITICIDADE: eq ? eq.CRITICIDADE : '',
    STATUS: 'ABERTO', PRAZO_ORIGINAL: pz ? pz.solucao : '', PRAZO_VIGENTE: pz ? pz.solucao : '', PRAZO_1O_ATENDIMENTO: pz ? pz.primeiro : '',
    SLA_PAUSADO_MIN: 0, REINCIDENTE: 'NAO', DATA_ULTIMA_ATUALIZACAO: agora
  };
  let visita = null;
  if (rota.equipe) {
    ch.ID_EQUIPE = rota.equipe.ID_EQUIPE;
    if (headers_('CHAMADOS').indexOf('ROTEAMENTO') >= 0) ch.ROTEAMENTO = rota.tipo;
    if (rota.tipo === 'AUTOMATICO') visita = programarPelaAgenda_(ch, rota.equipe, agora);
    const unico = tecnicoUnicoDaEquipe_(rota.equipe.ID_EQUIPE); // equipe com um técnico só: o chamado já cai no nome dele
    if (unico) ch.ID_TECNICO = unico; // equipe com agenda: já entra programado para a próxima visita
  }
  // a pasta /AAAA/CH-… no Drive é criada junto com a primeira foto (abrir o chamado fica mais rápido)
  insert_('CHAMADOS', ch);
  audit_(u, 'CHAMADOS', 'CRIAR', '', '', id, id, loja.NOME_LOJA);
  hist_(u, ch, '', 'ABERTO', 'Chamado aberto', true);
  if (rota.equipe) {
    hist_(rota.tipo === 'AUTOMATICO' ? null : u, ch, 'ABERTO', 'ABERTO', rota.texto, false);
    if (visita) {
      hist_(null, ch, 'ABERTO', 'PROGRAMADO', 'Programado automaticamente para ' + dataBr_(visita.quando) + ' (próxima visita à loja pela agenda da equipe ' + visita.agenda.NOME_EQUIPE + ')', true);
      avisarVisitaForaDoPrazo_(ch, visita.quando);
    }
    notificar_(idsTecnico_(ch), ch, 'NOVO_CHAMADO', 'Novo chamado para a sua equipe: ' + id, loja.NOME_LOJA + ' · ' + cat.NOME_CATEGORIA, false, u.ID_USUARIO);
  }

  let salvas = 0;
  if (fotos.length) salvas = salvarFotos_(ch, fotos, { etapa: 'ABERTURA', por: u.ID_USUARIO }).length;

  // Link externo de fotos, automático, por e-mail para gerente, Aux ADM e ADMINs
  const token = criarLinkUpload_(u, ch, 'ABERTURA', loja.NOME_LOJA, loja.RESPONSAVEL_EMAIL);
  const enviado = enviarLinkAbertura_(ch, loja, token);

  const emerg = urg === 'EMERGENCIA';
  notificar_(idsCoordenacao_(ch), ch, 'NOVO_CHAMADO', (emerg ? 'EMERGÊNCIA — ' : '') + 'Novo chamado ' + id,
    loja.NOME_LOJA + ' · ' + cat.NOME_CATEGORIA + ': ' + descricao.slice(0, 160), emerg || urg === 'ALTA', u.ID_USUARIO);
  marcarAlteracao_();
  // aberto no computador sem saber o equipamento: link para o celular confirmar pelo QR Code
  let linkEq = null;
  if (!ch.ID_EQUIPAMENTO && lojaTemEquip_(ch.ID_LOJA)) { try { linkEq = criarLinkEquipamento_(u, ch, '', '', !p.linkEquipamento); } catch (e) { console.error('link do equipamento', e); } }
  if (!p.linkEquipamento) linkEq = null; // sem a caixa marcada, o link existe (aparece na página de fotos), mas não abre a janela nem manda e-mail próprio
  return { id: id, fotos: salvas, linkEnviado: enviado, semPrazo: !pz, visita: visita ? visita.quando : '', linkEquipamento: linkEq && linkEq.url ? linkEq : null, detalhe: detalheSeguro_(u, id) };
}

/* ============================== LINK EXTERNO DE FOTOS ============================== */

function criarLinkUpload_(u, ch, etapa, nome, email) {
  const token = Utilities.getUuid().replace(/-/g, '');
  insert_('LINKS_UPLOAD', {
    TOKEN: token, ID_CHAMADO: ch.ID_CHAMADO, CRIADO_POR: u ? u.ID_USUARIO : 'SISTEMA', DESTINATARIO_NOME: txt_(nome, 120),
    DESTINATARIO_EMAIL: String(email || '').trim(), ETAPA: etapa,
    EXPIRA_EM: new Date(Date.now() + Number(cfg_('UPLOAD_VALIDADE_DIAS', 30)) * 864e5),
    MAX_ARQUIVOS: Number(cfg_('UPLOAD_MAX_ARQUIVOS', 20)), ARQUIVOS_ENVIADOS: 0, STATUS: 'ATIVO', DATA_CRIACAO: new Date()
  });
  return token;
}

function urlUpload_(token) {
  const b = appUrl_();
  return b ? b + '?upload=' + token : '';
}

function statusLink_(l, ch) {
  if (l.STATUS !== 'ATIVO') return l.STATUS;
  if (!ch || STATUS_FINAIS.indexOf(ch.STATUS) >= 0 || ch.STATUS === 'CONCLUIDO') return 'ENCERRADO'; // concluído: só o ADMIN mexe nas fotos
  if (l.EXPIRA_EM instanceof Date && l.EXPIRA_EM < new Date()) return 'EXPIRADO';
  if (Number(l.ARQUIVOS_ENVIADOS || 0) >= Number(l.MAX_ARQUIVOS || 0)) return 'ESGOTADO';
  return 'ATIVO';
}

function encerrarLinks_(ch) {
  table_('LINKS_UPLOAD').filter(l => l.ID_CHAMADO === ch.ID_CHAMADO && l.STATUS === 'ATIVO')
    .forEach(l => update_('LINKS_UPLOAD', 'TOKEN', l.TOKEN, { STATUS: 'ENCERRADO' }, null, true));
}

/** Celulares da loja (gerente e auxiliar) no formato do WhatsApp: só números, com 55 na frente. */
function telefonesLoja_(idLoja) {
  const l = findBy_('LOJAS', 'ID_LOJA', idLoja) || {};
  const num = t => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 && d.length <= 13 ? d : ''; };
  const out = [];
  [[l.RESPONSAVEL_NOME || 'Gerente', l.RESPONSAVEL_TELEFONE], ['Auxiliar', l.AUXILIAR_TELEFONE]].forEach(x => { const n = num(x[1]); if (n && !out.some(o => o.numero === n)) out.push({ nome: String(x[0]).split(' ')[0], numero: n }); });
  return out;
}

/** A loja tem equipamento cadastrado em uso? (só assim dá para confirmar pelo QR Code da etiqueta) */
function lojaTemEquip_(idLoja) { return table_('EQUIPAMENTOS').some(e => e.ID_LOJA === idLoja && equipamentoEmUso_(e)); }

function enviarLinkAbertura_(ch, loja, token, agora) {
  const url = urlUpload_(token);
  if (!url) return false;
  const emails = [loja.RESPONSAVEL_EMAIL, loja.AUXILIAR_EMAIL]
    .concat(table_('USUARIOS').filter(x => x.PERFIL === 'ADMIN' && x.ATIVO === 'SIM').map(x => x.EMAIL))
    .concat(listaCfg_('UPLOAD_EMAILS_EXTRAS'))
    .map(e => String(e || '').trim().toLowerCase()).filter(e => /@/.test(e));
  const unicos = emails.filter((e, i) => emails.indexOf(e) === i);
  if (!unicos.length) return false;
  const m = mapas_();
  const qr = !ch.ID_EQUIPAMENTO && lojaTemEquip_(ch.ID_LOJA); // chamado sem equipamento: o mesmo link serve para confirmar pelo QR Code
  return (agora ? enviarEmail_ : enfileirarEmail_)(unicos.join(','), 'Chamado ' + ch.ID_CHAMADO + ' aberto — envie as fotos' + (qr ? ' e confirme o equipamento' : ''),
    '<p>Foi aberto o chamado <b>' + ch.ID_CHAMADO + '</b> para a loja <b>' + esc_(loja.NOME_LOJA) + '</b>.</p>' +
    '<p><b>Categoria:</b> ' + esc_(m.cat[ch.ID_CATEGORIA] || '') + '<br><b>Urgência informada:</b> ' + esc_(ch.URGENCIA_LOJA) +
    '<br><b>Descrição:</b> ' + esc_(ch.DESCRICAO) + '</p>' +
    (qr ? '<p><b>Falta informar o equipamento.</b> Abra o link no celular, vá até o equipamento e toque em <b>“Confirmar o equipamento pelo QR Code”</b> para capturar a etiqueta; depois envie as fotos.</p>' : '') +
    '<p>' + botaoEmail_(url, qr ? 'Confirmar o equipamento e enviar fotos' : 'Enviar fotos do problema') + '</p>' +
    '<p style="color:#666;font-size:12px">O link vale até o chamado ser fechado (no máximo ' + cfg_('UPLOAD_VALIDADE_DIAS', 30) +
    ' dias). Não fotografe clientes, pessoas ou documentos pessoais.</p>');
}

function linkValido_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const l = findBy_('LINKS_UPLOAD', 'TOKEN', token);
  if (!l) throw new Error('Link inválido.');
  const ch = findBy_('CHAMADOS', 'ID_CHAMADO', l.ID_CHAMADO);
  const st = statusLink_(l, ch);
  if (st === 'USADO') throw new Error('Este link já foi usado: o equipamento já foi confirmado.');
  if (st !== 'ATIVO') throw new Error(st === 'EXPIRADO' ? 'Este link expirou.' : st === 'ESGOTADO' ? 'Este link já recebeu o máximo de fotos.' : 'Este link não está mais ativo.');
  return { l: l, ch: ch };
}

/** Rota pública: mostra só número do chamado e loja. */
function apiUploadInfo_(p) {
  const r = linkValido_(p.token);
  if (r.l.ETAPA === ETAPA_CONF_EQ) return { tipo: 'EQUIPAMENTO' }; // link de confirmar equipamento aberto com o endereço de fotos: a página troca para a tela certa
  const loja = findBy_('LOJAS', 'ID_LOJA', r.ch.ID_LOJA);
  return { chamado: r.ch.ID_CHAMADO, loja: loja ? loja.NOME_LOJA : '', etapa: r.l.ETAPA, restantes: Number(r.l.MAX_ARQUIVOS) - Number(r.l.ARQUIVOS_ENVIADOS || 0),
    equipToken: linkIrmao_(r.ch, true) }; // há confirmação de equipamento pendente: a página de fotos oferece a leitura do QR Code
}

/** Rota pública: recebe fotos pelo link externo. */
function apiUploadEnviar_(p) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const r = linkValido_(p.token);
    const l = r.l, ch = r.ch;
    if (l.ETAPA === ETAPA_CONF_EQ) throw new Error('Link inválido.');
    const fotos = p.fotos || [];
    if (!fotos.length) throw new Error('Escolha pelo menos uma foto.');
    const rest = Number(l.MAX_ARQUIVOS) - Number(l.ARQUIVOS_ENVIADOS || 0);
    if (fotosNovas_(ch, fotos) > rest) throw new Error('Este link aceita mais ' + rest + ' foto(s).');
    const por = String(l.DESTINATARIO_NOME || 'Link externo');
    const rows = salvarFotos_(ch, fotos, { etapa: l.ETAPA, por: por, origem: 'LINK_EXTERNO', token: l.TOKEN }).filter(x => !x._repetida);
    if (!rows.length) return { enviados: 0, restantes: rest }; // nova tentativa de fotos que já tinham subido
    update_('LINKS_UPLOAD', 'TOKEN', l.TOKEN, { ARQUIVOS_ENVIADOS: Number(l.ARQUIVOS_ENVIADOS || 0) + rows.length }, null, true);
    const obs = txt_(p.obs, 1000);
    if (obs) {
      insert_('COMENTARIOS', {
        ID_COMENTARIO: newId_('COMENTARIOS'), ID_CHAMADO: ch.ID_CHAMADO, ID_USUARIO: 'LINK_EXTERNO',
        TEXTO: 'Observação enviada com as fotos (' + por + '): ' + obs, VISIVEL_LOJA: 'SIM', DATA_HORA: new Date()
      });
    }
    update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { DATA_ULTIMA_ATUALIZACAO: new Date() }, null, true);
    audit_(null, 'UPLOAD', 'ENVIO_LINK_EXTERNO', '', '', rows.length + ' arquivo(s)', ch.ID_CHAMADO, por);
    notificar_(idsTecnico_(ch).concat(idsCoordenacao_(ch)), ch, 'FOTOS', 'Novas fotos no chamado ' + ch.ID_CHAMADO,
      rows.length + ' foto(s) enviada(s) pelo link externo (' + por + ').', false);
    marcarAlteracao_();
    return { enviados: rows.length, restantes: rest - rows.length };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Link para confirmar o equipamento pelo QR Code (chamado aberto no computador, confirmação no celular) ---------- */
const ETAPA_CONF_EQ = 'CONFIRMAR_EQUIPAMENTO';

function urlConfEq_(token) { const b = appUrl_(); return b ? b + '?ce=' + token : ''; }
/** Outro link ativo do mesmo chamado (o de equipamento, para quem abriu o de fotos, e vice-versa): quem recebeu um recebeu o outro. */
function linkIrmao_(ch, querEquip) {
  const l = table_('LINKS_UPLOAD').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && (querEquip ? x.ETAPA === ETAPA_CONF_EQ : x.ETAPA === 'ABERTURA') && statusLink_(x, ch) === 'ATIVO').pop();
  return l ? l.TOKEN : '';
}

/** Endereço do link conforme o tipo: confirmar equipamento (?ce=) ou enviar fotos (?upload=). */
function urlDoLink_(l) { return l.ETAPA === ETAPA_CONF_EQ ? urlConfEq_(l.TOKEN) : urlUpload_(l.TOKEN); }

function emailLinkEquip_(ch, para, url) {
  const loja = findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {};
  return enfileirarEmail_(para, 'Confirme o equipamento — chamado ' + ch.ID_CHAMADO,
    '<p>Foi aberto o chamado <b>' + ch.ID_CHAMADO + '</b> para a loja <b>' + esc_(loja.NOME_LOJA || '') + '</b>.</p>' +
    '<p>Abra o link abaixo <b>no celular</b>, vá até o equipamento com defeito e capture o QR Code da etiqueta para confirmar qual é.</p>' +
    '<p>' + botaoEmail_(url, 'Confirmar o equipamento') + '</p><p style="color:#666;font-size:12px">O link só pode ser usado uma vez e vale enquanto o chamado estiver aberto.</p>');
}

/** Cria o link (vale até o chamado encerrar ou até ser usado) e manda por e-mail para a loja, ou para o e-mail informado. */
function criarLinkEquipamento_(u, ch, email, nome, semEmail) {
  const loja = findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {};
  if (!lojaTemEquip_(ch.ID_LOJA)) throw new Error('Esta loja ainda não tem equipamentos cadastrados. Cadastre o equipamento (Cadastros → Equipamentos) e imprima a etiqueta para poder confirmar pelo QR Code.');
  // um link de confirmação por chamado: se já existe um ativo, ele é reaproveitado (e os repetidos, de versões anteriores, são encerrados)
  const ativos = table_('LINKS_UPLOAD').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && x.ETAPA === ETAPA_CONF_EQ && statusLink_(x, ch) === 'ATIVO');
  ativos.slice(0, -1).forEach(x => update_('LINKS_UPLOAD', 'TOKEN', x.TOKEN, { STATUS: 'REVOGADO' }, null, true));
  const token = ativos.length ? ativos[ativos.length - 1].TOKEN : criarLinkUpload_(u, ch, ETAPA_CONF_EQ, nome || loja.NOME_LOJA || '', email || loja.RESPONSAVEL_EMAIL || '');
  const url = urlConfEq_(token);
  const para = (email ? [email] : [loja.RESPONSAVEL_EMAIL, loja.AUXILIAR_EMAIL]).map(e => String(e || '').trim().toLowerCase()).filter((e, i, a) => /@/.test(e) && a.indexOf(e) === i);
  let enviado = false;
  if (url && para.length && !semEmail) {
    enviado = !!emailLinkEquip_(ch, para.join(','), url);
  }
  if (!ativos.length) audit_(u, 'UPLOAD', 'GERAR_LINK', '', '', ETAPA_CONF_EQ, ch.ID_CHAMADO, para.join(','));
  return { url: url, enviado: enviado, para: para, telefones: telefonesLoja_(ch.ID_LOJA) };
}

/** Quem enxerga o chamado (loja, técnico, gestão) pode gerar o link enquanto o chamado está aberto. */
function apiLinkEquipamento_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0 || ch.STATUS === 'CONCLUIDO') throw new Error('Chamado encerrado.');
  const email = String(p.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
  const r = criarLinkEquipamento_(u, ch, email, txt_(p.nome, 120));
  if (!r.url) throw new Error('Preencha o parâmetro WEBAPP_URL (link do site publicado) para gerar o link.');
  return r;
}

function linkEquipValido_(token) {
  const r = linkValido_(token);
  if (r.l.ETAPA !== ETAPA_CONF_EQ) throw new Error('Link inválido.');
  return r;
}

/** Rota pública: o que a página do celular precisa para identificar o equipamento (só o desta loja). */
function apiEquipLinkInfo_(p) {
  const r = linkEquipValido_(p.token), ch = r.ch, m = mapas_();
  return {
    fotosToken: linkIrmao_(ch, false),
    chamado: ch.ID_CHAMADO, loja: m.loja[ch.ID_LOJA] || '', descricao: String(ch.DESCRICAO || '').replace(/^'/, '').slice(0, 160), atual: m.eq[ch.ID_EQUIPAMENTO] || '',
    equipamentos: table_('EQUIPAMENTOS').filter(e => e.ID_LOJA === ch.ID_LOJA && equipamentoEmUso_(e))
      .map(e => ({ v: e.ID_EQUIPAMENTO, t: e.NOME_EQUIPAMENTO + (e.TAG_PATRIMONIO ? ' · ' + e.TAG_PATRIMONIO : ''), local: e.LOCAL || '' })).sort((a, b) => a.t.localeCompare(b.t))
  };
}

/** Grava no chamado o equipamento lido no QR Code (pelo link público ou por quem está logado). Devolve o nome do equipamento. */
function confirmarEquipamento_(u, ch, idEq, como) {
  const eq = findBy_('EQUIPAMENTOS', 'ID_EQUIPAMENTO', String(idEq || ''));
  if (!eq || eq.ID_LOJA !== ch.ID_LOJA) throw new Error('Este equipamento não é da loja deste chamado.');
  if (!equipamentoEmUso_(eq)) throw new Error('Este equipamento não está mais em uso.');
  const m = mapas_(), antes = ch.ID_EQUIPAMENTO ? (m.eq[ch.ID_EQUIPAMENTO] || ch.ID_EQUIPAMENTO) : '', novo = m.eq[eq.ID_EQUIPAMENTO] || eq.NOME_EQUIPAMENTO;
  const c = { ID_EQUIPAMENTO: eq.ID_EQUIPAMENTO, CRITICIDADE: eq.CRITICIDADE || ch.CRITICIDADE || '' };
  if (!ch.LOCAL && eq.LOCAL) c.LOCAL = eq.LOCAL;
  update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, Object.assign(c, { DATA_ULTIMA_ATUALIZACAO: new Date() }), null, true);
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Equipamento confirmado pelo QR Code: ' + novo + (antes && antes !== novo ? ' (antes: ' + antes + ')' : '') + ' — ' + como, true);
  audit_(u, 'CHAMADOS', 'CONFIRMAR_EQUIPAMENTO', 'ID_EQUIPAMENTO', antes, novo, ch.ID_CHAMADO, como);
  notificar_(idsTecnico_(ch).concat(idsCoordenacao_(ch)), ch, 'EQUIPAMENTO', 'Equipamento confirmado: ' + ch.ID_CHAMADO, novo + ' (lido pelo QR Code).', false, u ? u.ID_USUARIO : '');
  // se havia link de confirmação pendente, ele deixa de ser necessário
  table_('LINKS_UPLOAD').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO && x.ETAPA === ETAPA_CONF_EQ && x.STATUS === 'ATIVO')
    .forEach(x => update_('LINKS_UPLOAD', 'TOKEN', x.TOKEN, { STATUS: 'USADO' }, null, true));
  marcarAlteracao_();
  return novo;
}

/** Quem está logado e enxerga o chamado (técnico, loja, gestão) lê o QR Code no próprio aparelho, sem link. */
function apiChamadoConfirmarEquipamento_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0 || ch.STATUS === 'CONCLUIDO') throw new Error('Chamado encerrado.');
  if (u.PERFIL === 'TECNICO' && !ehDoTecnico_(u, ch)) throw new Error('Só o técnico responsável pelo chamado confirma o equipamento.');
  const novo = confirmarEquipamento_(u, ch, p.eq, 'lido por ' + u.NOME);
  return { ok: true, equipamento: novo, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/** Rota pública: grava no chamado o equipamento lido no QR Code. O link deixa de valer. */
function apiEquipLinkConfirmar_(p) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    _memo = {};
    const r = linkEquipValido_(p.token), ch = r.ch, l = r.l;
    const por = String(l.DESTINATARIO_NOME || 'link do celular');
    const novo = confirmarEquipamento_(null, ch, p.eq, 'link enviado a ' + por);
    update_('LINKS_UPLOAD', 'TOKEN', l.TOKEN, { STATUS: 'USADO', ARQUIVOS_ENVIADOS: 1 }, null, true);
    return { ok: true, equipamento: novo };
  } finally {
    lock.releaseLock();
  }
}

const ETAPAS_LINK_LOJA = ['ABERTURA', 'CONFIRMAR_EQUIPAMENTO']; // links que a loja vê e gera (fotos da loja e QR do equipamento)

function apiLinkUpload_(u, p) {
  const ch = chamadoOuErro_(u, p.id); // loja: só chamados das lojas dela
  const loja = u.PERFIL === 'LOJA';
  if (!loja && !ehGestao_(u) && !ehDoTecnico_(u, ch)) exigir_(u, GESTAO);
  if (STATUS_FINAIS.indexOf(ch.STATUS) >= 0 || (loja && ch.STATUS === 'CONCLUIDO')) throw new Error('Chamado encerrado.');
  if (p.acao === 'revogar' || p.acao === 'reenviar') {
    const l = findBy_('LINKS_UPLOAD', 'TOKEN', p.token);
    if (!l || l.ID_CHAMADO !== ch.ID_CHAMADO || (loja && ETAPAS_LINK_LOJA.indexOf(l.ETAPA) < 0)) throw new Error('Link não encontrado.');
    if (p.acao === 'revogar') {
      update_('LINKS_UPLOAD', 'TOKEN', l.TOKEN, { STATUS: 'REVOGADO' }, u);
      return { ok: true };
    }
    if (statusLink_(l, ch) !== 'ATIVO') throw new Error('Este link não está ativo. Gere um novo.');
    let ok;
    if (l.ETAPA === ETAPA_CONF_EQ) { const lj = findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {}; const para = [l.DESTINATARIO_EMAIL, lj.RESPONSAVEL_EMAIL, lj.AUXILIAR_EMAIL].map(e => String(e || '').trim().toLowerCase()).filter((e, i, a) => /@/.test(e) && a.indexOf(e) === i); ok = para.length && urlConfEq_(l.TOKEN) ? emailLinkEquip_(ch, para.join(','), urlConfEq_(l.TOKEN)) : false; }
    else if (l.ETAPA === 'ABERTURA') ok = enviarLinkAbertura_(ch, findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {}, l.TOKEN, true);
    else ok = l.DESTINATARIO_EMAIL ? enviarEmailLink_(ch, l) : false;
    if (!ok) throw new Error('Não foi possível enviar o e-mail (sem destinatário, site sem WEBAPP_URL ou limite diário).');
    return { ok: true };
  }
  if (p.acao === 'novo') {
    const etapa = loja ? 'ABERTURA' : String(p.etapa || 'ABERTURA'); // a loja só gera link de fotos da loja
    if (ETAPAS_FOTO.indexOf(etapa) < 0) throw new Error('Etapa inválida.');
    const email = String(p.email || '').trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
    const token = criarLinkUpload_(u, ch, etapa, p.nome || '', email);
    audit_(u, 'UPLOAD', 'GERAR_LINK', '', '', etapa, ch.ID_CHAMADO, p.nome || '');
    const l = findBy_('LINKS_UPLOAD', 'TOKEN', token);
    return { url: urlUpload_(token), enviado: email ? enviarEmailLink_(ch, l) : false };
  }
  throw new Error('Ação inválida.');
}

function enviarEmailLink_(ch, l) {
  const url = urlUpload_(l.TOKEN);
  if (!url || !l.DESTINATARIO_EMAIL) return false;
  return enviarEmail_(l.DESTINATARIO_EMAIL, 'Envio de arquivos — chamado ' + ch.ID_CHAMADO,
    '<p>Olá' + (l.DESTINATARIO_NOME ? ', ' + esc_(l.DESTINATARIO_NOME) : '') + '.</p><p>Use o botão abaixo para enviar as fotos/arquivos (' +
    esc_(l.ETAPA) + ') do chamado <b>' + ch.ID_CHAMADO + '</b>.</p><p>' + botaoEmail_(url, 'Enviar arquivos') + '</p>');
}

/* ============================== LISTA ============================== */

function aguardaAcao_(u, c) {
  if (u.PERFIL === 'LOJA') return c.STATUS === 'CONCLUIDO';
  if (u.PERFIL === 'TECNICO') return ['TRIAGEM', 'PROGRAMADO', 'EM_EXECUCAO'].indexOf(c.STATUS) >= 0 && ehDoTecnico_(u, c);
  return ['ABERTO', 'REABERTO', 'TRIAGEM'].indexOf(c.STATUS) >= 0;
}

function filtrarEscopo_(u, rows, escopo, agora) {
  const hoje = dataIso_(agora), mes = Utilities.formatDate(agora, TZ, 'yyyy-MM');
  const ativo = c => STATUS_FINAIS.indexOf(c.STATUS) < 0;
  switch (escopo) {
    case 'abertos': return rows.filter(ativo);
    case 'atrasadas': return rows.filter(c => semaforo_(c, agora) === 'vermelho');
    case 'hoje': return rows.filter(c => ativo(c) && c.STATUS !== 'CONCLUIDO' &&
      ((c.DATA_PROGRAMADA instanceof Date && dataIso_(c.DATA_PROGRAMADA) === hoje) || (c.PRAZO_VIGENTE instanceof Date && dataIso_(c.PRAZO_VIGENTE) === hoje)));
    case 'mes': return rows.filter(c => c.DATA_HORA_ABERTURA instanceof Date && Utilities.formatDate(c.DATA_HORA_ABERTURA, TZ, 'yyyy-MM') === mes);
    case 'triagem': return rows.filter(c => ['ABERTO', 'REABERTO', 'TRIAGEM'].indexOf(c.STATUS) >= 0);
    case 'aguardando': return rows.filter(c => c.STATUS === 'AGUARDANDO');
    case 'execucao': return rows.filter(c => c.STATUS === 'EM_EXECUCAO');
    case 'programados': return rows.filter(c => c.STATUS === 'PROGRAMADO');
    case 'sem_tecnico': return rows.filter(c => ativo(c) && c.STATUS !== 'CONCLUIDO' && !c.ID_TECNICO && !c.ID_EQUIPE);
    case 'minha_acao': return rows.filter(c => aguardaAcao_(u, c));
    default: return rows;
  }
}

function apiChamadosListar_(u, p) {
  const agora = new Date();
  let rows = filtrarEscopo_(u, chamadosVisiveis_(u), p.escopo, agora);
  if (p.status) rows = rows.filter(c => c.STATUS === p.status);
  if (p.loja) rows = rows.filter(c => c.ID_LOJA === p.loja);
  if (p.prioridade) rows = rows.filter(c => prioEfetiva_(c) === p.prioridade);
  // filtro da gestão por técnico ("T:<técnico>") ou equipe ("E:<equipe>")
  if (p.tecnico && ehGestao_(u)) {
    const [tipo, id] = String(p.tecnico).split(':');
    if (tipo === 'T') rows = rows.filter(c => c.ID_TECNICO === id);
    else if (tipo === 'E') rows = rows.filter(c => c.ID_EQUIPE === id);
  }
  if (p.de) { const d = inicioDia_(p.de); rows = rows.filter(c => new Date(c.DATA_HORA_ABERTURA) >= d); }
  if (p.ate) { const d = inicioDia_(p.ate); d.setDate(d.getDate() + 1); rows = rows.filter(c => new Date(c.DATA_HORA_ABERTURA) < d); }
  if (p.q) {
    const q = String(p.q).trim().toLowerCase();
    const num = q.replace(/\D/g, '').replace(/^0+/, '');
    const m = mapas_();
    rows = rows.filter(c => {
      const idNum = String(c.ID_CHAMADO).replace(/\D/g, '').slice(4).replace(/^0+/, '');
      return (num && idNum === num) || (c.ID_CHAMADO + ' ' + c.DESCRICAO + ' ' + (m.loja[c.ID_LOJA] || '') + ' ' + (m.eq[c.ID_EQUIPAMENTO] || '')).toLowerCase().indexOf(q) >= 0;
    });
  }
  rows = rows.slice().sort((a, b) => new Date(b.DATA_HORA_ABERTURA) - new Date(a.DATA_HORA_ABERTURA));
  const pag = Math.max(0, Number(p.pagina || 0));
  return {
    total: rows.length, pagina: pag, tamanho: TAM_PAGINA,
    itens: rows.slice(pag * TAM_PAGINA, (pag + 1) * TAM_PAGINA).map(c => resumoChamado_(c, agora)),
    lojas: opcoesRef_(u, 'ID_LOJA'),
    responsaveis: ehGestao_(u) ? opcoesResponsavel_() : []
  };
}

/** Opções do filtro "Técnico / equipe": cada equipe e, abaixo dela, os técnicos dela (líder primeiro). */
function opcoesResponsavel_() {
  const m = mapas_();
  const out = [];
  const eqs = table_('EQUIPES').filter(e => e.STATUS !== 'INATIVO').sort((a, b) => String(a.NOME_EQUIPE).localeCompare(String(b.NOME_EQUIPE)));
  const usados = {};
  eqs.forEach(e => {
    out.push({ v: 'E:' + e.ID_EQUIPE, t: 'Equipe ' + e.NOME_EQUIPE + ' (todos os chamados da equipe)' });
    tecnicosDaEquipe_(e.ID_EQUIPE).forEach(t => { usados[t.ID_TECNICO] = true; out.push({ v: 'T:' + t.ID_TECNICO, t: '↳ ' + (m.tec[t.ID_TECNICO] || t.ID_TECNICO) + (funcaoTecTxt_(t) ? ' (' + funcaoTecTxt_(t) + ')' : '') }); });
  });
  table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO' && !usados[t.ID_TECNICO] && m.tec[t.ID_TECNICO])
    .forEach(t => out.push({ v: 'T:' + t.ID_TECNICO, t: (m.tec[t.ID_TECNICO]) + ' (sem equipe)' }));
  return out;
}

function cardsChamados_(u) {
  const agora = new Date();
  const rows = chamadosVisiveis_(u);
  const n = e => filtrarEscopo_(u, rows, e, agora).length;
  const cards = [];
  if (ehGestao_(u)) cards.push({ titulo: 'Aguardando triagem', valor: n('triagem'), escopo: 'triagem', destaque: true });
  if (u.PERFIL === 'LOJA') cards.push({ titulo: 'Aguardando sua confirmação', valor: n('minha_acao'), escopo: 'minha_acao', destaque: true });
  if (u.PERFIL === 'TECNICO') cards.push({ titulo: 'Em execução', valor: n('execucao'), escopo: 'execucao' });
  const atr = n('atrasadas');
  cards.push({ titulo: 'Atrasadas', valor: atr, escopo: 'atrasadas', alerta: atr > 0 });
  cards.push({ titulo: 'Do dia', valor: n('hoje'), escopo: 'hoje' });
  cards.push({ titulo: 'Do mês', valor: n('mes'), escopo: 'mes' });
  cards.push({ titulo: 'Em aberto', valor: n('abertos'), escopo: 'abertos' });
  return cards;
}

/* ============================== DETALHE ============================== */

// Campos que a LOJA pode ver (nunca prazo original, pausas, custos, coordenador ou histórico de prazos)
const CAMPOS_LOJA = ['ID_CHAMADO', 'DATA_HORA_ABERTURA', 'ORIGEM', 'ID_LOJA', 'ID_EQUIPAMENTO', 'LOCAL', 'ID_CATEGORIA', 'ID_SUBCATEGORIA',
  'TIPO_MANUTENCAO', 'DESCRICAO', 'URGENCIA_LOJA', 'PRIORIDADE', 'STATUS', 'MOTIVO_AGUARDANDO', 'ID_TECNICO', 'ID_EQUIPE', 'PRAZO_VIGENTE',
  'DATA_PROGRAMADA', 'HORA_PROGRAMADA', 'DATA_INICIO', 'DATA_CONCLUSAO', 'DATA_CONFIRMACAO_LOJA', 'DIAGNOSTICO', 'CAUSA',
  'SERVICO_REALIZADO', 'MOTIVO_CANCELAMENTO'];

function dentroReabertura_(ch) {
  const ref = ch.DATA_CONFIRMACAO_LOJA || ch.DATA_CONCLUSAO;
  if (!ref) return true;
  return Date.now() - new Date(ref).getTime() <= Number(cfg_('DIAS_REABERTURA_MAX', 30)) * 864e5;
}

/** Ações que o usuário pode fazer agora (a mesma regra é conferida de novo ao executar). */
function acoesDisponiveis_(u, ch) {
  const s = ch.STATUS, g = ehGestao_(u), tec = ehDoTecnico_(u, ch);
  const loja = u.PERFIL === 'LOJA' && podeVerLoja_(u, ch.ID_LOJA);
  const a = [];
  if (g && (s === 'ABERTO' || s === 'REABERTO')) a.push('TRIAGEM');
  if (g && ['ABERTO', 'TRIAGEM', 'REABERTO'].indexOf(s) >= 0) a.push('PROGRAMAR');
  if (g && s === 'PROGRAMADO') a.push('REAGENDAR');
  // gerente geral e admin também executam o serviço (iniciam e concluem), mesmo com o chamado direcionado a um técnico
  const dir = DIRECAO.indexOf(u.PERFIL) >= 0;
  if ((tec && (s === 'TRIAGEM' || s === 'PROGRAMADO')) || (dir && (s === 'TRIAGEM' || s === 'PROGRAMADO')) ||
    (g && prioEfetiva_(ch) === 'EMERGENCIA' && ['ABERTO', 'TRIAGEM', 'PROGRAMADO'].indexOf(s) >= 0)) a.push('INICIAR');
  if ((tec || g) && (s === 'EM_EXECUCAO' || s === 'PROGRAMADO')) a.push('AGUARDAR');
  if ((tec || g) && s === 'AGUARDANDO') a.push('RETOMAR');
  if ((tec || dir) && s === 'EM_EXECUCAO') a.push('CONCLUIR');
  if (loja && s === 'CONCLUIDO') a.push('CONFIRMAR', 'RECUSAR');
  if (g && s === 'FECHADO' && dentroReabertura_(ch)) a.push('REABRIR');
  if (g && STATUS_SEM_RELOGIO.indexOf(s) < 0) a.push('PRIORIDADE', 'PRAZO', 'TROCAR');
  if (g && (STATUS_SEM_RELOGIO.indexOf(s) < 0 || s === 'CONCLUIDO')) a.push('PROXIMA_ETAPA');
  // encaminhado automaticamente (já programado pela agenda) e ainda sem triagem: a coordenação libera para o técnico
  if (g && !chamadoTriado_(ch) && ['PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO'].indexOf(s) >= 0) a.unshift('LIBERAR');
  if ((g && STATUS_FINAIS.indexOf(s) < 0) || (loja && s === 'ABERTO')) a.push('CANCELAR');
  if (dir && s !== 'EXCLUIDO') a.push('ALTERAR_STATUS');
  if (u.PERFIL === 'ADMIN' && s !== 'EXCLUIDO') a.push('EXCLUIR');
  return a;
}

function opcoesAcao_(u) {
  const m = mapas_();
  const g = ehGestao_(u);
  return {
    prioridades: PRIORIDADES,
    motivosAguardando: listaCfg_('MOTIVOS_AGUARDANDO'),
    motivosCancelamento: listaCfg_('MOTIVOS_CANCELAMENTO'),
    tecnicos: g ? table_('TECNICOS').filter(t => t.STATUS !== 'INATIVO').map(t => ({
      v: t.ID_TECNICO, t: (m.tec[t.ID_TECNICO] || t.ID_TECNICO) + (funcaoTecTxt_(t) ? ' · ' + funcaoTecTxt_(t) : '') + (t.ESPECIALIDADE ? ' · ' + t.ESPECIALIDADE : '') + (t.TIPO_VINCULO === 'TERCEIRO' ? ' (terceiro)' : '')
    })).sort((a, b) => a.t.localeCompare(b.t)) : [],
    equipes: g ? opcoesRef_(u, 'ID_EQUIPE') : [],
    categorias: g ? opcoesRef_(u, 'ID_CATEGORIA') : []
  };
}

/** Sequência do trabalho: etapa 1 (como o chamado foi aberto) e as etapas seguintes. Vazia se o chamado nunca mudou de etapa. */
function etapasDoChamado_(ch, m) {
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ETAPAS_CHAMADO')) return []; // estrutura ainda não atualizada
  const ls = table_('ETAPAS_CHAMADO').filter(e => e.ID_CHAMADO === ch.ID_CHAMADO).sort((a, b) => Number(a.NUMERO) - Number(b.NUMERO));
  if (!ls.length) return [];
  const out = [{ NUMERO: 1, CATEGORIA: m.cat[ls[0].ID_CATEGORIA_ANTERIOR] || '', DESCRICAO: String(ch.DESCRICAO || '').replace(/^'/, '').slice(0, 200), DATA: ch.DATA_HORA_ABERTURA, QUEM: nomeAutor_(ch.ID_SOLICITANTE, m), RESPONSAVEL: m.tec[ls[0].ID_TECNICO_ANTERIOR] || '' }];
  ls.forEach(e => out.push({ NUMERO: Number(e.NUMERO), CATEGORIA: m.cat[e.ID_CATEGORIA] || '', DESCRICAO: String(e.DESCRICAO || '').replace(/^'/, ''), DATA: e.DATA_REGISTRO, QUEM: nomeAutor_(e.REGISTRADO_POR, m), RESPONSAVEL: m.tec[e.ID_TECNICO] || m.equipe[e.ID_EQUIPE] || '' }));
  out[out.length - 1].atual = true;
  return out;
}

function apiChamadoDetalhe_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  const agora = new Date(), m = mapas_(), loja = u.PERFIL === 'LOJA';
  const base = {};
  (loja ? CAMPOS_LOJA : SCHEMA.CHAMADOS).forEach(k => base[k] = ch[k]);
  if (!DIRECAO.concat(['COORDENADOR']).includes(u.PERFIL)) delete base.CUSTO_TOTAL;
  base.HORA_PROGRAMADA = horaTxt_(ch.HORA_PROGRAMADA);
  Object.assign(base, {
    LOJA: m.loja[ch.ID_LOJA] || '', CATEGORIA: m.cat[ch.ID_CATEGORIA] || '', SUBCATEGORIA: m.sub[ch.ID_SUBCATEGORIA] || '',
    EQUIPAMENTO: m.eq[ch.ID_EQUIPAMENTO] || '', TECNICO: m.tec[ch.ID_TECNICO] || '', EQUIPE: m.equipe[ch.ID_EQUIPE] || '',
    SOLICITANTE: loja ? '' : nomeAutor_(ch.ID_SOLICITANTE, m), COORDENADOR: loja ? '' : (m.usr[ch.ID_COORDENADOR] || ''),
    PRIORIDADE_EFETIVA: prioEfetiva_(ch), semaforo: semaforo_(ch, agora)
  });
  const r = {
    chamado: base,
    // dinheiro só para a gestão: TECNICO e LOJA não recebem as linhas financeiras (nem valores em linhas de mudança de status)
    historico: table_('HISTORICO_CHAMADOS').filter(h => h.ID_CHAMADO === ch.ID_CHAMADO && (!loja || h.VISIVEL_LOJA !== 'NAO') &&
      (ehGestao_(u) || h.STATUS_ANTERIOR !== h.STATUS_NOVO || !histFinanceiro_(h.OBSERVACAO))).map(h => ({
      DATA_HORA: h.DATA_HORA, DE: h.STATUS_ANTERIOR, PARA: h.STATUS_NOVO, OBS: ehGestao_(u) ? h.OBSERVACAO : String(h.OBSERVACAO || '').replace(/:?\s*R\$\s?[\d.,]+( com .*)?/g, ''), QUEM: nomeAutor_(h.ID_USUARIO, m), interno: h.VISIVEL_LOJA === 'NAO'
    })),
    comentarios: table_('COMENTARIOS').filter(c => c.ID_CHAMADO === ch.ID_CHAMADO && (!loja || c.VISIVEL_LOJA !== 'NAO')).map(c => ({
      TEXTO: c.TEXTO, QUEM: nomeAutor_(c.ID_USUARIO, m), DATA_HORA: c.DATA_HORA, publico: c.VISIVEL_LOJA !== 'NAO', meu: c.ID_USUARIO === u.ID_USUARIO
    })),
    assinaturas: assinaturasDoChamado_(ch, m).map(a => ({ ID_ANEXO: a.ID_ANEXO, PAPEL: a.PAPEL, NOME: a.NOME, FUNCAO: a.FUNCAO, DATA: a.DATA })),
    podeOrdemServico: ['CONCLUIDO', 'FECHADO'].indexOf(ch.STATUS) >= 0,
    anexos: table_('ANEXOS').filter(a => a.ID_CHAMADO === ch.ID_CHAMADO && a.TIPO_ANEXO !== 'ASSINATURA' && anexoAtivo_(a) && (!loja || a.VISIVEL_LOJA !== 'NAO')).map(a => ({
      ID_ANEXO: a.ID_ANEXO, NOME_ARQUIVO: a.NOME_ARQUIVO, ETAPA: a.ETAPA, ORIGEM: a.ORIGEM, DATA_ENVIO: a.DATA_ENVIO, QUEM: nomeAutor_(a.ENVIADO_POR, m),
      podeExcluir: podeExcluirFoto_(u, ch, a)
    })),
    acoes: acoesDisponiveis_(u, ch),
    etapas: etapasDoChamado_(ch, m),
    podeComentarInterno: !loja,
    telefonesLoja: telefonesLoja_(ch.ID_LOJA),
    // só faz sentido ler QR Code se a loja tem equipamento cadastrado (o código da etiqueta é o do cadastro)
    podeComentar: u.PERFIL !== PERFIL_EXTERNO, // externo: só consulta
    podeLinkEquipamento: u.PERFIL !== PERFIL_EXTERNO && STATUS_FINAIS.indexOf(ch.STATUS) < 0 && ch.STATUS !== 'CONCLUIDO' && table_('EQUIPAMENTOS').some(e => e.ID_LOJA === ch.ID_LOJA && equipamentoEmUso_(e)),
    podeAnexar: podeAnexarFoto_(u, ch),
    fotosSoAdmin: STATUS_FOTO_SO_ADMIN.indexOf(ch.STATUS) >= 0,
    etapasFoto: loja ? ['ABERTURA'] : ETAPAS_FOTO
  };
  // quem pode assinar pela loja na conclusão (lista da aba de lojas)
  if (r.acoes.indexOf('CONCLUIR') >= 0) { try { r.equipeLoja = equipeLoja_(ch.ID_LOJA); } catch (e) { r.equipeLoja = []; } }
  const av = findBy_('AVALIACOES', 'ID_CHAMADO', ch.ID_CHAMADO);
  if (av) r.avaliacao = { NOTA: av.NOTA_ESTRELAS, SATISFATORIA: av.SOLUCAO_SATISFATORIA, COMENTARIO: av.COMENTARIO };
  if (ch.ID_EQUIPAMENTO) { try { r.equipamento = apiEquipamentoInfo_(u, { id: ch.ID_EQUIPAMENTO, exceto: ch.ID_CHAMADO }); } catch (e) { /* sem acesso */ } }
  if (!loja) {
    r.historicoPrazos = table_('HISTORICO_PRAZOS').filter(h => h.ID_CHAMADO === ch.ID_CHAMADO).map(h => ({
      DATA_HORA: h.DATA_HORA, ANTERIOR: h.PRAZO_ANTERIOR, NOVO: h.NOVO_PRAZO, QUEM: nomeAutor_(h.ID_USUARIO, m), MOTIVO: h.MOTIVO_JUSTIFICATIVA
    }));
    if (ehGestao_(u)) r.semJanela = janelasLoja_(ch.ID_LOJA).padrao;
  }
  // links para o celular: gestão e técnico veem todos; a loja vê e gera os de fotos da loja e de confirmar o equipamento
  if (ehGestao_(u) || ehDoTecnico_(u, ch) || loja) {
    r.links = table_('LINKS_UPLOAD').filter(l => l.ID_CHAMADO === ch.ID_CHAMADO && (!loja || ETAPAS_LINK_LOJA.indexOf(l.ETAPA) >= 0)).map(l => {
      const st = statusLink_(l, ch);
      return { TOKEN: l.TOKEN, url: st === 'ATIVO' ? urlDoLink_(l) : '', DESTINATARIO_NOME: l.DESTINATARIO_NOME, DESTINATARIO_EMAIL: l.DESTINATARIO_EMAIL,
        ETAPA: l.ETAPA, EXPIRA_EM: l.EXPIRA_EM, ARQUIVOS_ENVIADOS: l.ARQUIVOS_ENVIADOS, MAX_ARQUIVOS: l.MAX_ARQUIVOS, STATUS: st };
    });
    r.podeGerirLinks = STATUS_FINAIS.indexOf(ch.STATUS) < 0 && (!loja || ch.STATUS !== 'CONCLUIDO');
    r.etapasLink = loja ? ['ABERTURA'] : ['ANTES', 'DEPOIS', 'LAUDO', 'NF', 'ABERTURA'];
  }
  if (r.acoes.length) r.opcoes = opcoesAcao_(u);
  Object.assign(r, extrasFase4_(u, ch)); // checklist, materiais, orçamentos/pagamentos, contrato (Custos.gs)
  return r;
}

/** A tela do chamado já montada, para o site mostrar na hora depois de uma ação (sem outra ida ao servidor). */
/**
 * Exclusão de verdade (exceção à regra "nada é apagado"): só ADMIN, com motivo.
 * Apaga o chamado e tudo o que é dele; os anexos vão para a lixeira do Drive (30 dias para recuperar).
 * Pagamentos ficam: os que não foram pagos viram CANCELADO; com pagamento PAGO o chamado não pode ser excluído.
 * A linha em LOG_AUDITORIA permanece, com o resumo do que foi apagado.
 */
function excluirChamadoDeVerdade_(u, ch, motivo) {
  const id = ch.ID_CHAMADO, m = mapas_();
  const pags = table_('PAGAMENTOS_TERCEIROS').filter(x => x.ID_CHAMADO === id);
  if (pags.some(x => x.STATUS === 'PAGO')) throw new Error('Este chamado tem pagamento já realizado e não pode ser excluído. Use "Cancelar chamado".');
  pags.filter(x => x.STATUS !== 'CANCELADO').forEach(x => {
    update_('PAGAMENTOS_TERCEIROS', 'ID_PAGAMENTO', x.ID_PAGAMENTO, {
      STATUS: 'CANCELADO', OBSERVACAO: txt_((x.OBSERVACAO ? x.OBSERVACAO + ' | ' : '') + 'Cancelado: chamado ' + id + ' excluído (era ' + x.STATUS + ')', 300)
    }, u);
    histPag_(u, x, x.STATUS, 'CANCELADO', 'Chamado excluído pelo ADMIN: ' + String(motivo).replace(/^'/, ''));
  });
  // anexos: arquivos e pasta do chamado vão para a lixeira do Drive
  const anexos = table_('ANEXOS').filter(a => a.ID_CHAMADO === id);
  const cache = CacheService.getScriptCache();
  anexos.forEach(a => {
    try { DriveApp.getFileById(a.ID_DRIVE).setTrashed(true); } catch (e) { /* arquivo já removido ou sem acesso */ }
    cache.remove('TH_' + a.ID_ANEXO);
  });
  if (ch.ID_PASTA_DRIVE) { try { DriveApp.getFolderById(ch.ID_PASTA_DRIVE).setTrashed(true); } catch (e) { /* idem */ } }
  const resumo = {};
  [['HISTORICO_CHAMADOS', 'ID_CHAMADO'], ['HISTORICO_PRAZOS', 'ID_CHAMADO'], ['COMENTARIOS', 'ID_CHAMADO'], ['ANEXOS', 'ID_CHAMADO'], ['LINKS_UPLOAD', 'ID_CHAMADO'],
    ['AVALIACOES', 'ID_CHAMADO'], ['CHECKLIST_EXECUCOES', 'ID_CHAMADO'], ['NAO_CONFORMIDADES', 'ID_CHAMADO'], ['MATERIAIS_UTILIZADOS', 'ID_CHAMADO'],
    ['APROVACOES_CUSTO', 'ID_CHAMADO'], ['NOTIFICACOES', 'ID_CHAMADO'], ['REINCIDENCIAS_LOG', 'ID_CHAMADO_ATUAL'], ['CHAMADOS', 'ID_CHAMADO']
  ].forEach(t => { if (SCHEMA[t[0]]) { const n = deleteWhere_(t[0], t[1], id); if (n) resumo[t[0]] = n; } });
  const props = PropertiesService.getScriptProperties();
  ['PAUSA_', 'SLAA_', 'SLAV_', 'SLA1_'].forEach(k => props.deleteProperty(k + id));
  const de = ch.STATUS;
  audit_(u, 'CHAMADOS', 'EXCLUIR_DEFINITIVO', 'STATUS', de, '(apagado)', id,
    txt_('Motivo: ' + String(motivo).replace(/^'/, '') + ' | Loja: ' + (m.loja[ch.ID_LOJA] || ch.ID_LOJA) + ' | Aberto em ' + dataBr_(ch.DATA_HORA_ABERTURA, true) +
      ' | ' + String(ch.DESCRICAO || '').slice(0, 150) + ' | Linhas apagadas: ' + JSON.stringify(resumo) + ' | Pagamentos mantidos: ' + pags.length, 1000));
  _memo = {};
  ch.STATUS = 'EXCLUIDO';
  atualizarPreventiva_(ch);
}

function detalheSeguro_(u, id) {
  try { _memo = {}; return apiChamadoDetalhe_(u, { id: id }); } catch (e) { return null; }
}

function apiAnexoImagem_(u, p) {
  const a = findBy_('ANEXOS', 'ID_ANEXO', p.id);
  if (!a) throw new Error('Arquivo não encontrado.');
  chamadoOuErro_(u, a.ID_CHAMADO);
  if (u.PERFIL === 'LOJA' && a.VISIVEL_LOJA === 'NAO') throw new Error('Permissão negada.');
  if (!anexoAtivo_(a) && u.PERFIL !== 'ADMIN') throw new Error('Esta foto foi excluída.');
  const cache = CacheService.getScriptCache();
  const k = 'TH_' + a.ID_ANEXO;
  if (p.mini) { const c = cache.get(k); if (c) return { url: c }; }
  // foto inteira: fica 10 min no cache do servidor (em partes, se for grande) — abrir de novo não vai ao Drive
  const kc = 'FC_' + a.ID_ANEXO;
  if (!p.mini) { try { const c = lerCacheGrande_(kc); if (c && c.u) return { url: c.u, nome: a.NOME_ARQUIVO }; } catch (e) { /* cache é opcional */ } }
  const f = comRetry_(() => DriveApp.getFileById(a.ID_DRIVE));
  let blob = null;
  if (p.mini) { try { blob = f.getThumbnail(); } catch (e) { blob = null; } }
  if (!blob) blob = comRetry_(() => f.getBlob());
  const url = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
  if (p.mini && url.length < 95000) cache.put(k, url, 21600);
  if (!p.mini) { try { gravarCacheGrande_(kc, { u: url }); } catch (e) { /* cache é opcional */ } }
  return { url: url, nome: a.NOME_ARQUIVO };
}

/* ============================== AÇÕES DE STATUS ============================== */

function apiChamadoAcao_(u, p) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    _memo = {};
    const ch = chamadoOuErro_(u, p.id);
    const acao = String(p.acao || '');
    if (acoesDisponiveis_(u, ch).indexOf(acao) < 0) {
      audit_(u, 'CHAMADOS', 'ACESSO_NEGADO', 'STATUS', ch.STATUS, acao, ch.ID_CHAMADO, 'Transição não permitida');
      throw new Error('Ação não permitida para este chamado no status atual.');
    }
    const visAntes = visivelParaTecnico_(ch);
    const res = ACOES_CHAMADO[acao](u, ch, p.dados || {}) || {};
    // o chamado acabou de chegar na etapa do técnico (ex.: coordenação fez a triagem de um encaminhado automático)
    if (!visAntes && acao !== 'PROGRAMAR' && acao !== 'EXCLUIR' && visivelParaTecnico_(ch)) {
      const m = mapas_();
      notificar_(idsTecnico_(ch), ch, 'NOVO_CHAMADO', 'Chamado ' + ch.ID_CHAMADO + ' liberado para você', (m.loja[ch.ID_LOJA] || '') + ' · ' + (m.cat[ch.ID_CATEGORIA] || '') + (ch.DATA_PROGRAMADA instanceof Date ? ' · ' + dataBr_(ch.DATA_PROGRAMADA, true) : ''), true, u.ID_USUARIO);
    }
    marcarAlteracao_();
    if (acao !== 'EXCLUIR') res.detalhe = detalheSeguro_(u, ch.ID_CHAMADO);
    return Object.assign({ ok: true }, res);
  } finally {
    lock.releaseLock();
  }
}

function validarAtribuicao_(d) {
  const r = { ID_TECNICO: '', ID_EQUIPE: '' };
  if (d.tecnico) {
    const t = findBy_('TECNICOS', 'ID_TECNICO', d.tecnico);
    if (!t || t.STATUS === 'INATIVO') throw new Error('Técnico inválido.');
    r.ID_TECNICO = t.ID_TECNICO;
    r.ID_EQUIPE = t.ID_EQUIPE || '';
  }
  if (d.equipe) {
    const e = findBy_('EQUIPES', 'ID_EQUIPE', d.equipe);
    if (!e || e.STATUS === 'INATIVO') throw new Error('Equipe inválida.');
    r.ID_EQUIPE = e.ID_EQUIPE;
  }
  if (!r.ID_TECNICO && !r.ID_EQUIPE) throw new Error('Escolha o técnico ou a equipe.');
  return r;
}

function reabrir_(u, ch, motivo, rotulo) {
  const agora = new Date();
  const c = { STATUS: 'REABERTO', DATA_CONCLUSAO: '', DATA_CONFIRMACAO_LOJA: '', SLA_1O_ATEND_CUMPRIDO: '', SLA_SOLUCAO_CUMPRIDO: '' };
  const pz = prazos_(agora, ch.ID_LOJA, ch.ID_CATEGORIA, prioEfetiva_(ch));
  if (pz) {
    histPrazo_(u, ch, ch.PRAZO_VIGENTE, pz.solucao, rotulo + ': novo prazo');
    c.PRAZO_VIGENTE = pz.solucao;
  }
  const de = ch.STATUS;
  salvarChamado_(u, ch, c);
  hist_(u, ch, de, 'REABERTO', rotulo + ': ' + motivo, true);
  notificar_(idsTecnico_(ch).concat(idsCoordenacao_(ch)), ch, 'REABERTO', 'Chamado ' + ch.ID_CHAMADO + ' reaberto', rotulo + ': ' + motivo, true, u.ID_USUARIO);
  if (u.PERFIL !== 'LOJA') {
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'REABERTO', 'Chamado ' + ch.ID_CHAMADO + ' reaberto', pz ? 'Nova previsão: ' + dataBr_(pz.solucao) : 'O chamado foi reaberto.', false);
  }
}

const ACOES_CHAMADO = {
  TRIAGEM: (u, ch, d) => {
    const de = ch.STATUS;
    const c = { STATUS: 'TRIAGEM', ID_COORDENADOR: u.ID_USUARIO };
    let mudou = false;
    if (d.prioridade) mudou = aplicarPrioridade_(u, ch, d.prioridade, 'Reclassificação de prioridade na triagem', c);
    salvarChamado_(u, ch, c);
    hist_(u, ch, de, 'TRIAGEM', txt_(d.obs, 500) || 'Em triagem', true);
    if (mudou) notificar_(idsLoja_(ch.ID_LOJA), ch, 'PRAZO', 'Chamado ' + ch.ID_CHAMADO, 'Nova previsão: ' + dataBr_(ch.PRAZO_VIGENTE), false);
  },

  PROGRAMAR: (u, ch, d) => {
    if (!d.prioridade) throw new Error('Defina a prioridade oficial.');
    const alvo = validarAtribuicao_(d);
    const quando = dataHora_(d.data, d.hora);
    const foraJanela = validarJanela_(u, ch, quando, d);
    const de = ch.STATUS, antes = { ID_TECNICO: ch.ID_TECNICO, ID_EQUIPE: ch.ID_EQUIPE };
    if (antes.ID_TECNICO && antes.ID_TECNICO !== alvo.ID_TECNICO && txt_(d.obs, 500).replace(/^'/, '').length < 10) throw new Error('O chamado já tinha técnico. Explique na observação o motivo da troca (mínimo 10 caracteres).');
    const c = Object.assign({ STATUS: 'PROGRAMADO', DATA_PROGRAMADA: quando, HORA_PROGRAMADA: "'" + Utilities.formatDate(quando, TZ, 'HH:mm'), ID_COORDENADOR: u.ID_USUARIO }, alvo);
    aplicarPrioridade_(u, ch, d.prioridade, 'Reclassificação de prioridade na programação', c);
    salvarChamado_(u, ch, c);
    const txt = dataBr_(quando, true);
    hist_(u, ch, de, 'PROGRAMADO', 'Programado para ' + txt + (d.obs ? ' — ' + d.obs : ''), true);
    if (antes.ID_TECNICO || (antes.ID_EQUIPE && antes.ID_EQUIPE !== ch.ID_EQUIPE)) registrarTroca_(u, ch, antes, txt_(d.obs, 500) || 'Definido na programação');
    if (foraJanela) hist_(u, ch, 'PROGRAMADO', 'PROGRAMADO', foraJanela, false);
    const m = mapas_();
    notificar_(idsTecnico_(ch), ch, 'PROGRAMADO', 'Chamado ' + ch.ID_CHAMADO + ' programado para você', (m.loja[ch.ID_LOJA] || '') + ' — ' + txt, true, u.ID_USUARIO);
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'PROGRAMADO', 'Chamado ' + ch.ID_CHAMADO + ' programado', 'Atendimento previsto para ' + txt + '.', false);
  },

  REAGENDAR: (u, ch, d) => {
    const motivo = txt_(d.motivo, 500);
    if (motivo.length < 5) throw new Error('Informe o motivo do reagendamento.');
    const quando = dataHora_(d.data, d.hora);
    const foraJanela = validarJanela_(u, ch, quando, d);
    const c = { DATA_PROGRAMADA: quando, HORA_PROGRAMADA: "'" + Utilities.formatDate(quando, TZ, 'HH:mm') };
    if (d.tecnico || d.equipe) Object.assign(c, validarAtribuicao_(d));
    if (ch.ROTEAMENTO === 'AUTOMATICO') c.ROTEAMENTO = 'MANUAL'; // data escolhida pela coordenação: a agenda não mexe mais neste chamado
    const antes = idsTecnico_(ch), atrib = { ID_TECNICO: ch.ID_TECNICO, ID_EQUIPE: ch.ID_EQUIPE };
    salvarChamado_(u, ch, c);
    const txt = dataBr_(quando, true);
    hist_(u, ch, 'PROGRAMADO', 'PROGRAMADO', 'Reagendado para ' + txt + ' — ' + motivo, true);
    registrarTroca_(u, ch, atrib, motivo);
    if (foraJanela) hist_(u, ch, 'PROGRAMADO', 'PROGRAMADO', foraJanela, false);
    notificar_(antes.concat(idsTecnico_(ch)), ch, 'REAGENDADO', 'Chamado ' + ch.ID_CHAMADO + ' reagendado', 'Nova data: ' + txt, true, u.ID_USUARIO);
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'REAGENDADO', 'Chamado ' + ch.ID_CHAMADO + ' reagendado', 'Atendimento previsto para ' + txt + '.', false);
  },

  // Troca de técnico e/ou equipe em qualquer etapa (Coordenador para cima), sempre com motivo
  TROCAR: (u, ch, d) => {
    const motivo = txt_(d.motivo, 500);
    if (motivo.replace(/^'/, '').length < 10) throw new Error('Informe o motivo da troca (mínimo 10 caracteres).');
    const alvo = validarAtribuicao_(d);
    const antes = { ID_TECNICO: ch.ID_TECNICO, ID_EQUIPE: ch.ID_EQUIPE };
    if ((antes.ID_TECNICO || '') === alvo.ID_TECNICO && (antes.ID_EQUIPE || '') === alvo.ID_EQUIPE) throw new Error('O chamado já está com esse técnico e essa equipe.');
    const idsAntes = idsTecnico_(ch);
    const c = Object.assign({}, alvo);
    if (headers_('CHAMADOS').indexOf('ROTEAMENTO') >= 0) c.ROTEAMENTO = 'MANUAL';
    salvarChamado_(u, ch, c);
    registrarTroca_(u, ch, antes, motivo);
    const m = mapas_();
    notificar_(idsAntes.concat(idsTecnico_(ch)), ch, 'TROCA_TECNICO', 'Chamado ' + ch.ID_CHAMADO + ': mudança de responsável',
      'Agora com ' + (m.tec[ch.ID_TECNICO] || m.equipe[ch.ID_EQUIPE] || '') + ' · ' + (m.loja[ch.ID_LOJA] || ''), true, u.ID_USUARIO);
  },

  /*
   * Próxima etapa do serviço (ex.: "Compra do equipamento" → "Instalação"): o mesmo chamado continua,
   * com nova categoria, a descrição do que será feito agora e, se preciso, outro técnico/equipe.
   * Volta para TRIAGEM (a coordenação programa a nova etapa), recalcula o prazo pela nova categoria e
   * guarda a sequência em ETAPAS_CHAMADO (a etapa 1 é a do chamado aberto).
   */
  /*
   * Gerente geral e admin mudam o status direto (qualquer status → qualquer outro, menos "excluído"),
   * com motivo obrigatório. Cada destino acerta o que o status exige: datas de início/conclusão,
   * pausa do prazo, links de fotos, preventiva. Fica no histórico (a loja vê) e na auditoria.
   */
  ALTERAR_STATUS: (u, ch, d) => {
    exigir_(u, DIRECAO);
    const novo = String(d.status || ''), de = ch.STATUS;
    if (STATUS_ALTERAVEIS.indexOf(novo) < 0) throw new Error('Escolha o novo status.');
    if (novo === de) throw new Error('O chamado já está neste status.');
    const motivo = txt_(d.motivo, 500).replace(/^'/, '');
    if (motivo.length < 10) throw new Error('Informe o motivo da mudança de status (mínimo 10 caracteres).');
    const agora = new Date();
    const c = { STATUS: novo };
    if (de === 'AGUARDANDO') { encerrarPausa_(ch, c); c.MOTIVO_AGUARDANDO = ''; }
    if (novo === 'PROGRAMADO') {
      if (d.data) { const q = dataHora_(d.data, d.hora || '08:00'); c.DATA_PROGRAMADA = q; c.HORA_PROGRAMADA = "'" + Utilities.formatDate(q, TZ, 'HH:mm'); }
      else if (!(ch.DATA_PROGRAMADA instanceof Date)) throw new Error('Para "Programado", informe a data e a hora.');
      if (!ch.ID_TECNICO && !ch.ID_EQUIPE) throw new Error('Para "Programado", o chamado precisa ter técnico ou equipe (use "Trocar técnico / equipe").');
    }
    if (novo === 'AGUARDANDO') {
      const mot = String(d.motivoAg || '');
      if (listaCfg_('MOTIVOS_AGUARDANDO').indexOf(mot) < 0) throw new Error('Para "Aguardando", escolha o motivo.');
      c.MOTIVO_AGUARDANDO = mot;
      if (listaCfg_('MOTIVOS_AGUARDANDO_PAUSA_SLA').indexOf(mot) >= 0) PropertiesService.getScriptProperties().setProperty('PAUSA_' + ch.ID_CHAMADO, String(Date.now()));
    }
    if (['EM_EXECUCAO', 'CONCLUIDO', 'FECHADO'].indexOf(novo) >= 0) {
      if (!ch.DATA_INICIO) c.DATA_INICIO = agora;
      if (!ch.DATA_1O_ATENDIMENTO) c.DATA_1O_ATENDIMENTO = agora;
    }
    if (novo === 'CONCLUIDO' || novo === 'FECHADO') {
      if (!(ch.DATA_CONCLUSAO instanceof Date)) {
        c.DATA_CONCLUSAO = agora;
        c.SLA_SOLUCAO_CUMPRIDO = ch.PRAZO_ORIGINAL instanceof Date ? (agora <= ch.PRAZO_ORIGINAL ? 'SIM' : 'NAO') : '';
      }
      if (!ch.SERVICO_REALIZADO) c.SERVICO_REALIZADO = 'Status alterado pela gerência: ' + motivo;
      if (!ch.MOTIVO_CONCLUSAO) c.MOTIVO_CONCLUSAO = motivo;
    }
    if (novo === 'FECHADO') c.DATA_CONFIRMACAO_LOJA = ch.DATA_CONFIRMACAO_LOJA || agora;
    if (novo === 'CANCELADO') c.MOTIVO_CANCELAMENTO = 'Alterado pela gerência — ' + motivo;
    // voltou a ficar em aberto: limpa o que é de chamado encerrado
    if (['ABERTO', 'TRIAGEM', 'PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO', 'REABERTO'].indexOf(novo) >= 0 && STATUS_SEM_RELOGIO.indexOf(de) >= 0) {
      Object.assign(c, { DATA_CONCLUSAO: '', DATA_CONFIRMACAO_LOJA: '', SLA_SOLUCAO_CUMPRIDO: '', SLA_1O_ATEND_CUMPRIDO: '', MOTIVO_CANCELAMENTO: '' });
    }
    salvarChamado_(u, ch, c);
    hist_(u, ch, de, novo, 'Status alterado pela gerência: ' + motivo, true);
    audit_(u, 'CHAMADOS', 'ALTERAR_STATUS', 'STATUS', de, novo, ch.ID_CHAMADO, motivo);
    if (['FECHADO', 'CANCELADO'].indexOf(novo) >= 0) { encerrarLinks_(ch); atualizarPreventiva_(ch); }
    const rot = ROTULO_STATUS[novo] || novo;
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'STATUS', 'Chamado ' + ch.ID_CHAMADO + ': ' + rot, 'O status do chamado foi alterado para ' + rot + '.', false, u.ID_USUARIO);
    notificar_(idsTecnico_(ch).concat(idsCoordenacao_(ch)), ch, 'STATUS', 'Chamado ' + ch.ID_CHAMADO + ': ' + rot, 'Status alterado por ' + u.NOME + ': ' + motivo, false, u.ID_USUARIO);
  },

  // Triagem de um chamado que já entrou programado sozinho: define a prioridade oficial e o libera para o técnico
  LIBERAR: (u, ch, d) => {
    if (PRIORIDADES.indexOf(String(d.prioridade || '')) < 0) throw new Error('Defina a prioridade oficial.');
    const c = { ID_COORDENADOR: u.ID_USUARIO };
    aplicarPrioridade_(u, ch, d.prioridade, 'Triagem do chamado encaminhado automaticamente', c);
    salvarChamado_(u, ch, c);
    hist_(u, ch, ch.STATUS, ch.STATUS, 'Triagem feita: liberado para o técnico (prioridade ' + String(d.prioridade).replace('EMERGENCIA', 'EMERGÊNCIA').replace('MEDIA', 'MÉDIA') + ')' + (d.obs ? ' — ' + txt_(d.obs, 300).replace(/^'/, '') : ''), false);
  },

  PROXIMA_ETAPA: (u, ch, d) => {
    if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ETAPAS_CHAMADO')) throw new Error('Rode "1. Instalar / atualizar estrutura" para habilitar as etapas do chamado.');
    const cat = findBy_('CATEGORIAS', 'ID_CATEGORIA', d.categoria);
    if (!cat || cat.STATUS === 'INATIVO') throw new Error('Escolha a categoria da próxima etapa.');
    const desc = txt_(d.descricao, 1000);
    if (desc.replace(/^'/, '').length < 10) throw new Error('Descreva o que será feito nesta etapa (mínimo 10 caracteres).');
    const antes = { ID_TECNICO: ch.ID_TECNICO || '', ID_EQUIPE: ch.ID_EQUIPE || '' };
    // técnico/equipe em branco ou iguais aos de agora = mantém o responsável
    const mantem = (!d.tecnico || d.tecnico === antes.ID_TECNICO) && (!d.equipe || d.equipe === antes.ID_EQUIPE) && (d.tecnico || '') === antes.ID_TECNICO;
    const alvo = mantem || (!d.tecnico && !d.equipe) ? Object.assign({}, antes) : validarAtribuicao_(d);
    const trocou = antes.ID_TECNICO !== alvo.ID_TECNICO || antes.ID_EQUIPE !== alvo.ID_EQUIPE;
    const idsAntes = idsTecnico_(ch);
    const m = mapas_(), de = ch.STATUS, catAntes = ch.ID_CATEGORIA;
    const numero = table_('ETAPAS_CHAMADO').filter(e => e.ID_CHAMADO === ch.ID_CHAMADO).length + 2;
    const c = { ID_CATEGORIA: cat.ID_CATEGORIA, STATUS: 'TRIAGEM', DATA_PROGRAMADA: '', HORA_PROGRAMADA: '', MOTIVO_AGUARDANDO: '', ID_TECNICO: alvo.ID_TECNICO, ID_EQUIPE: alvo.ID_EQUIPE };
    const sub = ch.ID_SUBCATEGORIA ? findBy_('SUBCATEGORIAS', 'ID_SUBCATEGORIA', ch.ID_SUBCATEGORIA) : null;
    if (!sub || sub.ID_CATEGORIA !== cat.ID_CATEGORIA) c.ID_SUBCATEGORIA = '';
    if (de === 'AGUARDANDO') encerrarPausa_(ch, c);
    if (de === 'CONCLUIDO') Object.assign(c, { DATA_CONCLUSAO: '', SLA_1O_ATEND_CUMPRIDO: '', SLA_SOLUCAO_CUMPRIDO: '' });
    if (trocou && headers_('CHAMADOS').indexOf('ROTEAMENTO') >= 0) c.ROTEAMENTO = 'MANUAL';
    const pz = prazos_(new Date(), ch.ID_LOJA, cat.ID_CATEGORIA, prioEfetiva_(ch));
    if (pz) { histPrazo_(u, ch, ch.PRAZO_VIGENTE, pz.solucao, 'Etapa ' + numero + ' (' + cat.NOME_CATEGORIA + '): novo prazo'); c.PRAZO_VIGENTE = pz.solucao; }
    // o que foi feito na etapa que termina fica registrado (a conclusão da próxima etapa vai sobrescrever esses campos)
    const feito = de === 'CONCLUIDO' && ch.SERVICO_REALIZADO ? ' Feito na etapa anterior: ' + String(ch.SERVICO_REALIZADO).replace(/^'/, '').slice(0, 300) + '.' : '';
    salvarChamado_(u, ch, c);
    insert_('ETAPAS_CHAMADO', {
      ID_ETAPA: newId_('ETAPAS_CHAMADO'), ID_CHAMADO: ch.ID_CHAMADO, NUMERO: numero, ID_CATEGORIA_ANTERIOR: catAntes, ID_CATEGORIA: cat.ID_CATEGORIA,
      DESCRICAO: desc, ID_TECNICO_ANTERIOR: antes.ID_TECNICO, ID_TECNICO: alvo.ID_TECNICO, ID_EQUIPE: alvo.ID_EQUIPE, STATUS_ANTERIOR: de,
      REGISTRADO_POR: u.ID_USUARIO, DATA_REGISTRO: new Date()
    });
    hist_(u, ch, de, 'TRIAGEM', 'Etapa ' + numero + ': ' + cat.NOME_CATEGORIA + ' — ' + desc.replace(/^'/, '') + ' (antes: ' + (m.cat[catAntes] || 'sem categoria') + ').' + feito, true);
    if (trocou) registrarTroca_(u, ch, antes, 'Etapa ' + numero + ': ' + cat.NOME_CATEGORIA);
    const resp = m.tec[ch.ID_TECNICO] || m.equipe[ch.ID_EQUIPE] || 'a definir';
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'ETAPA', 'Chamado ' + ch.ID_CHAMADO + ': próxima etapa', cat.NOME_CATEGORIA + ' — ' + desc.replace(/^'/, '').slice(0, 200), false, u.ID_USUARIO);
    notificar_(idsAntes.concat(idsTecnico_(ch)).concat(idsCoordenacao_(ch)), ch, 'ETAPA', 'Chamado ' + ch.ID_CHAMADO + ': etapa ' + numero + ' — ' + cat.NOME_CATEGORIA,
      desc.replace(/^'/, '').slice(0, 200) + ' · Responsável: ' + resp + ' · ' + (m.loja[ch.ID_LOJA] || ''), true, u.ID_USUARIO);
  },

  INICIAR: (u, ch) => {
    const agora = new Date(), de = ch.STATUS;
    const c = { STATUS: 'EM_EXECUCAO' };
    if (!ch.DATA_INICIO) c.DATA_INICIO = agora;
    if (!ch.DATA_1O_ATENDIMENTO) c.DATA_1O_ATENDIMENTO = agora;
    if (u.PERFIL === 'TECNICO' && !ch.ID_TECNICO && u.ID_TECNICO) c.ID_TECNICO = u.ID_TECNICO;
    salvarChamado_(u, ch, c);
    hist_(u, ch, de, 'EM_EXECUCAO', 'Atendimento iniciado', true);
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'INICIADO', 'Chamado ' + ch.ID_CHAMADO + ' em atendimento', 'O atendimento foi iniciado.', false);
  },

  AGUARDAR: (u, ch, d) => {
    const motivo = String(d.motivo || '');
    if (listaCfg_('MOTIVOS_AGUARDANDO').indexOf(motivo) < 0) throw new Error('Escolha o motivo.');
    const obs = txt_(d.obs, 500);
    if (obs.length < 3) throw new Error('Explique na observação o que está faltando.');
    const de = ch.STATUS;
    salvarChamado_(u, ch, { STATUS: 'AGUARDANDO', MOTIVO_AGUARDANDO: motivo });
    if (listaCfg_('MOTIVOS_AGUARDANDO_PAUSA_SLA').indexOf(motivo) >= 0) {
      PropertiesService.getScriptProperties().setProperty('PAUSA_' + ch.ID_CHAMADO, String(Date.now()));
    }
    hist_(u, ch, de, 'AGUARDANDO', motivo.replace(/_/g, ' ') + ': ' + obs, true);
    notificar_(idsCoordenacao_(ch).concat(idsTecnico_(ch)), ch, 'AGUARDANDO', 'Chamado ' + ch.ID_CHAMADO + ' aguardando', motivo.replace(/_/g, ' ') + ': ' + obs, false, u.ID_USUARIO);
  },

  RETOMAR: (u, ch, d) => {
    const destino = d.destino === 'PROGRAMADO' ? 'PROGRAMADO' : 'EM_EXECUCAO';
    const c = { STATUS: destino, MOTIVO_AGUARDANDO: '' };
    encerrarPausa_(ch, c);
    if (destino === 'EM_EXECUCAO') {
      if (!ch.DATA_INICIO) c.DATA_INICIO = new Date();
      if (!ch.DATA_1O_ATENDIMENTO) c.DATA_1O_ATENDIMENTO = new Date();
    }
    salvarChamado_(u, ch, c);
    hist_(u, ch, 'AGUARDANDO', destino, txt_(d.obs, 500) || 'Retomado', true);
  },

  CONCLUIR: (u, ch, d) => {
    const diag = txt_(d.diagnostico, 2000), causa = txt_(d.causa, 1000), serv = txt_(d.servico, 2000);
    if (!diag || !causa || !serv) throw new Error('Preencha diagnóstico, causa e serviço realizado.');
    // preventiva com checklist: só conclui com todos os itens respondidos
    // técnico de equipe de fora: precisa ter confirmado o valor combinado (quando já existe um aprovado)
    if (modoTerceiros_(ch) === 'TERCEIRO') { const comb = pagamentoCombinado_(ch); if (comb && comb.CONFIRMADO_TECNICO !== 'SIM') throw new Error('Antes de concluir, confirme o valor combinado para o serviço (cartão "Valor combinado", na tela do chamado).'); }
    const ass = validarAssinaturas_(d, ch); // técnico sempre; loja, a não ser que o técnico marque ausência com justificativa
    const ck = checklistInfo_(u, ch);
    if (ck && !ck.completo) throw new Error('Preencha todo o checklist antes de concluir (' + ck.pendentes + ' item(ns) pendente(s)).');
    const fotos = d.fotos || [];
    const jaTem = table_('ANEXOS').some(a => a.ID_CHAMADO === ch.ID_CHAMADO && a.ETAPA === 'DEPOIS' && anexoAtivo_(a));
    if (!fotos.length && !jaTem) throw new Error('Envie pelo menos uma foto do serviço concluído.');
    if (fotos.length) salvarFotos_(ch, fotos, { etapa: 'DEPOIS', por: u.ID_USUARIO });
    salvarAssinaturas_(u, ch, ass);
    const agora = new Date();
    const c = { STATUS: 'CONCLUIDO', DIAGNOSTICO: diag, CAUSA: causa, SERVICO_REALIZADO: serv, MOTIVO_CONCLUSAO: txt_(d.obs, 500), DATA_CONCLUSAO: agora };
    const d1 = ch.DATA_1O_ATENDIMENTO || ch.DATA_INICIO;
    c.SLA_1O_ATEND_CUMPRIDO = ch.PRAZO_1O_ATENDIMENTO instanceof Date && d1 ? (new Date(d1) <= ch.PRAZO_1O_ATENDIMENTO ? 'SIM' : 'NAO') : '';
    c.SLA_SOLUCAO_CUMPRIDO = ch.PRAZO_ORIGINAL instanceof Date ? (agora <= ch.PRAZO_ORIGINAL ? 'SIM' : 'NAO') : '';
    // Reincidência: outra corretiva do mesmo equipamento fechada há menos de N dias
    if (ch.ID_EQUIPAMENTO && ch.TIPO_MANUTENCAO === 'CORRETIVA') {
      const lim = agora.getTime() - Number(cfg_('REINCIDENCIA_RETRABALHO_DIAS', 30)) * 864e5;
      const ant = table_('CHAMADOS').filter(x => x.ID_CHAMADO !== ch.ID_CHAMADO && x.ID_EQUIPAMENTO === ch.ID_EQUIPAMENTO &&
        x.TIPO_MANUTENCAO === 'CORRETIVA' && x.STATUS === 'FECHADO' && x.DATA_CONCLUSAO instanceof Date && x.DATA_CONCLUSAO.getTime() >= lim)
        .sort((a, b) => b.DATA_CONCLUSAO - a.DATA_CONCLUSAO)[0];
      if (ant) {
        c.REINCIDENTE = 'SIM';
        c.ID_CHAMADO_ORIGEM = ant.ID_CHAMADO;
        insert_('REINCIDENCIAS_LOG', {
          ID_REINCIDENCIA: newId_('REINCIDENCIAS_LOG'), ID_EQUIPAMENTO: ch.ID_EQUIPAMENTO, ID_CHAMADO_ATUAL: ch.ID_CHAMADO,
          ID_CHAMADO_ANTERIOR: ant.ID_CHAMADO, DIAS_DECORRIDOS: Math.round((agora - ant.DATA_CONCLUSAO) / 864e5), DATA_ALERTA: agora
        });
      }
    }
    // Preventiva com checklist: validação do checklist entra na Fase 4
    salvarChamado_(u, ch, c);
    hist_(u, ch, 'EM_EXECUCAO', 'CONCLUIDO', 'Serviço concluído pelo técnico. ' + (ass.ausente ? 'Responsável da loja ausente: ' + ass.justificativa : 'Assinado pelo técnico e por ' + ass.nome + (ass.funcao ? ' (' + ass.funcao + ')' : ' (loja)') + '.'), true);
    try { lancarHorasContrato_(ch); } catch (e) { console.error('horas do contrato', e); } // equipe com contrato de horas: abate o tempo deste chamado
    const dias = cfg_('DIAS_FECHAMENTO_AUTO', 3);
    notificar_(idsLoja_(ch.ID_LOJA), ch, 'CONCLUIDO', 'Chamado ' + ch.ID_CHAMADO + ' concluído — confirme o serviço',
      'O técnico concluiu o serviço. Confirme ou recuse no sistema. Sem resposta em ' + dias + ' dias, o chamado fecha sozinho.', true);
    notificar_(idsCoordenacao_(ch), ch, 'CONCLUIDO', 'Chamado ' + ch.ID_CHAMADO + ' concluído', serv.slice(0, 200), false, u.ID_USUARIO);
  },

  CONFIRMAR: (u, ch, d) => {
    let nota = 0;
    if (d.nota) {
      nota = Number(d.nota);
      if (!(nota >= 1 && nota <= 5)) throw new Error('Nota inválida.');
    }
    salvarChamado_(u, ch, { STATUS: 'FECHADO', DATA_CONFIRMACAO_LOJA: new Date() });
    hist_(u, ch, 'CONCLUIDO', 'FECHADO', 'Serviço confirmado pela loja', true);
    if (nota && !findBy_('AVALIACOES', 'ID_CHAMADO', ch.ID_CHAMADO)) {
      insert_('AVALIACOES', {
        ID_AVALIACAO: newId_('AVALIACOES'), ID_CHAMADO: ch.ID_CHAMADO, NOTA_ESTRELAS: nota,
        SOLUCAO_SATISFATORIA: d.satisfatoria === 'NAO' ? 'NAO' : 'SIM', COMENTARIO: txt_(d.comentario, 1000),
        AVALIADO_POR: u.ID_USUARIO, DATA_AVALIACAO: new Date()
      });
    }
    encerrarLinks_(ch);
    atualizarPreventiva_(ch);
    notificar_(idsTecnico_(ch), ch, 'FECHADO', 'Chamado ' + ch.ID_CHAMADO + ' confirmado pela loja', nota ? 'Avaliação: ' + nota + ' estrela(s).' : 'Serviço confirmado.', false);
  },

  RECUSAR: (u, ch, d) => {
    const motivo = txt_(d.motivo, 1000);
    if (motivo.length < 10) throw new Error('Explique o que ainda não foi resolvido (mínimo 10 caracteres).');
    reabrir_(u, ch, motivo, 'Conclusão recusada pela loja');
  },

  REABRIR: (u, ch, d) => {
    const motivo = txt_(d.motivo, 1000);
    if (motivo.length < 10) throw new Error('Informe o motivo da reabertura (mínimo 10 caracteres).');
    reabrir_(u, ch, motivo, 'Reaberto pela coordenação');
  },

  PRIORIDADE: (u, ch, d) => {
    const c = {};
    const mudou = aplicarPrioridade_(u, ch, d.prioridade, 'Reclassificação de prioridade' + (d.motivo ? ': ' + d.motivo : ''), c);
    salvarChamado_(u, ch, c);
    hist_(u, ch, ch.STATUS, ch.STATUS, 'Prioridade definida como ' + d.prioridade + (d.motivo ? ' — ' + d.motivo : ''), false);
    if (mudou) {
      notificar_(idsLoja_(ch.ID_LOJA), ch, 'PRAZO', 'Chamado ' + ch.ID_CHAMADO, 'Nova previsão: ' + dataBr_(ch.PRAZO_VIGENTE), false);
      notificar_(idsTecnico_(ch), ch, 'PRAZO', 'Chamado ' + ch.ID_CHAMADO + ': prioridade ' + d.prioridade, 'Novo prazo: ' + dataBr_(ch.PRAZO_VIGENTE, true), true, u.ID_USUARIO);
    }
  },

  PRAZO: (u, ch, d) => alterarPrazo_(u, ch, d),

  // Só ADMIN (conferido em acoesDisponiveis_). Não apaga a linha: marca EXCLUIDO, some do site e fica na auditoria.
  EXCLUIR: (u, ch, d) => {
    const motivo = txt_(d.motivo, 500);
    if (motivo.replace(/^'/, '').length < 10) throw new Error('Informe o motivo da exclusão (mínimo 10 caracteres).');
    exigir_(u, ['ADMIN']);
    excluirChamadoDeVerdade_(u, ch, motivo);
  },

  CANCELAR: (u, ch, d) => {
    const motivo = String(d.motivo || '');
    if (listaCfg_('MOTIVOS_CANCELAMENTO').indexOf(motivo) < 0) throw new Error('Escolha o motivo do cancelamento.');
    const obs = txt_(d.obs, 500);
    const de = ch.STATUS;
    const c = { STATUS: 'CANCELADO', MOTIVO_CANCELAMENTO: motivo.replace(/_/g, ' ') + (obs ? ' — ' + obs : '') };
    if (de === 'AGUARDANDO') encerrarPausa_(ch, c);
    salvarChamado_(u, ch, c);
    hist_(u, ch, de, 'CANCELADO', c.MOTIVO_CANCELAMENTO, true);
    encerrarLinks_(ch);
    atualizarPreventiva_(ch);
    const alvo = u.PERFIL === 'LOJA' ? idsCoordenacao_(ch) : idsLoja_(ch.ID_LOJA).concat(idsTecnico_(ch));
    notificar_(alvo, ch, 'CANCELADO', 'Chamado ' + ch.ID_CHAMADO + ' cancelado', c.MOTIVO_CANCELAMENTO, false, u.ID_USUARIO);
  }
};

/* ============================== COMENTÁRIOS E FOTOS ============================== */

function apiChamadoComentar_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  const texto = txt_(p.texto, 2000);
  if (texto.length < 2) throw new Error('Escreva o comentário.');
  const loja = u.PERFIL === 'LOJA';
  const publico = loja ? true : !!p.publico;
  insert_('COMENTARIOS', {
    ID_COMENTARIO: newId_('COMENTARIOS'), ID_CHAMADO: ch.ID_CHAMADO, ID_USUARIO: u.ID_USUARIO, TEXTO: texto,
    VISIVEL_LOJA: publico ? 'SIM' : 'NAO', DATA_HORA: new Date()
  });
  update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { DATA_ULTIMA_ATUALIZACAO: new Date() }, null, true);
  const equipe = idsTecnico_(ch).concat(idsCoordenacao_(ch));
  const alvo = publico && !loja ? equipe.concat(idsLoja_(ch.ID_LOJA)) : equipe;
  notificar_(alvo, ch, 'COMENTARIO', 'Novo comentário no chamado ' + ch.ID_CHAMADO, u.NOME + ': ' + texto.slice(0, 200), false, u.ID_USUARIO);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

/*
 * Fotos do chamado:
 * - Com o chamado em andamento: loja, técnico do chamado, coordenador, gerente geral e admin enviam fotos.
 *   Excluir: a gestão (coordenador, gerente geral, admin) exclui qualquer foto; loja e técnico excluem as que eles mesmos enviaram.
 * - Depois de concluído (CONCLUIDO, FECHADO ou CANCELADO): só o GERENTE GERAL e o ADMIN enviam e excluem.
 * - Assinaturas não se excluem. Excluir não apaga nada: a linha fica em ANEXOS com quem/quando excluiu
 *   (some do site e da ordem de serviço) e o arquivo continua na pasta do chamado no Drive.
 */
const STATUS_FOTO_SO_ADMIN = ['CONCLUIDO', 'FECHADO', 'CANCELADO', 'EXCLUIDO'];
function anexoAtivo_(a) { return !a.DATA_EXCLUSAO; }
const PERFIS_FOTO_APOS_CONCLUSAO = ['ADMIN', 'GERENTE_GERAL'];
function fotoAposConclusao_(u, ch) { return PERFIS_FOTO_APOS_CONCLUSAO.indexOf(u.PERFIL) >= 0 && ch.STATUS !== 'EXCLUIDO'; }

function podeAnexarFoto_(u, ch) {
  if (STATUS_FOTO_SO_ADMIN.indexOf(ch.STATUS) >= 0) return fotoAposConclusao_(u, ch);
  return u.PERFIL === 'LOJA' || ehGestao_(u) || ehDoTecnico_(u, ch) || ch.ID_SOLICITANTE === u.ID_USUARIO;
}

function podeExcluirFoto_(u, ch, a) {
  if (!a || a.TIPO_ANEXO === 'ASSINATURA' || !anexoAtivo_(a)) return false;
  if (STATUS_FOTO_SO_ADMIN.indexOf(ch.STATUS) >= 0) return fotoAposConclusao_(u, ch);
  if (ehGestao_(u)) return true;
  return (u.PERFIL === 'LOJA' || ehDoTecnico_(u, ch)) && a.ENVIADO_POR === u.ID_USUARIO;
}

function apiAnexoExcluir_(u, p) {
  const a = findBy_('ANEXOS', 'ID_ANEXO', p.id);
  if (!a) throw new Error('Foto não encontrada.');
  const ch = chamadoOuErro_(u, a.ID_CHAMADO);
  if (u.PERFIL === 'LOJA' && a.VISIVEL_LOJA === 'NAO') throw new Error('Permissão negada.');
  if (!anexoAtivo_(a)) throw new Error('Esta foto já foi excluída.');
  if (a.TIPO_ANEXO === 'ASSINATURA') throw new Error('Assinaturas não podem ser excluídas.');
  if (!podeExcluirFoto_(u, ch, a)) {
    throw new Error(STATUS_FOTO_SO_ADMIN.indexOf(ch.STATUS) >= 0 ? 'Chamado concluído: só o gerente geral e o administrador podem excluir fotos.' : 'Você só pode excluir as fotos que você mesmo enviou.');
  }
  if (headers_('ANEXOS').indexOf('DATA_EXCLUSAO') < 0) throw new Error('Rode "1. Instalar / atualizar estrutura" para habilitar a exclusão de fotos.');
  const motivo = txt_(p.motivo, 300);
  update_('ANEXOS', 'ID_ANEXO', a.ID_ANEXO, { EXCLUIDO_POR: u.ID_USUARIO, DATA_EXCLUSAO: new Date() }, u);
  hist_(u, ch, ch.STATUS, ch.STATUS, 'Foto excluída (' + String(a.ETAPA || '').toLowerCase() + ')' + (motivo.replace(/^'/, '') ? ': ' + motivo.replace(/^'/, '') : ''), a.VISIVEL_LOJA !== 'NAO');
  update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { DATA_ULTIMA_ATUALIZACAO: new Date() }, null, true);
  CacheService.getScriptCache().remove('TH_' + a.ID_ANEXO);
  marcarAlteracao_();
  return { ok: true, detalhe: detalheSeguro_(u, ch.ID_CHAMADO) };
}

function apiChamadoAnexar_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (ch.STATUS === 'EXCLUIDO') throw new Error('Chamado excluído.');
  if (!podeAnexarFoto_(u, ch)) {
    if (STATUS_FOTO_SO_ADMIN.indexOf(ch.STATUS) >= 0) throw new Error('Chamado concluído: só o gerente geral e o administrador podem incluir fotos.');
    exigir_(u, GESTAO);
  }
  const loja = u.PERFIL === 'LOJA';
  const etapa = loja ? 'ABERTURA' : String(p.etapa || 'ANTES');
  if (ETAPAS_FOTO.indexOf(etapa) < 0) throw new Error('Etapa inválida.');
  const fotos = p.fotos || [];
  if (!fotos.length) throw new Error('Escolha as fotos.');
  const rows = salvarFotos_(ch, fotos, { etapa: etapa, por: u.ID_USUARIO, visivel: !loja && p.interno ? 'NAO' : 'SIM' });
  const novas = rows.filter(r => !r._repetida).length; // nova tentativa do aparelho: o que já tinha subido não conta de novo
  if (novas) {
    update_('CHAMADOS', 'ID_CHAMADO', ch.ID_CHAMADO, { DATA_ULTIMA_ATUALIZACAO: new Date() }, null, true);
    audit_(u, 'ANEXOS', 'ENVIAR', '', '', novas + ' foto(s) ' + etapa, ch.ID_CHAMADO, '');
    if (loja) notificar_(idsTecnico_(ch).concat(idsCoordenacao_(ch)), ch, 'FOTOS', 'Novas fotos no chamado ' + ch.ID_CHAMADO, novas + ' foto(s) enviada(s) pela loja.', false);
    marcarAlteracao_();
  }
  return { qtd: novas, ids: rows.map(r => r.ID_ANEXO), detalhe: p.detalhe ? detalheSeguro_(u, ch.ID_CHAMADO) : null };
}

/* ============================== CENTRAL E AGENDA ============================== */

function apiCentral_(u) {
  exigir_(u, GESTAO);
  const agora = new Date();
  const peso = { EMERGENCIA: 0, ALTA: 1, MEDIA: 2, BAIXA: 3 };
  const ordem = (a, b) => (peso[prioEfetiva_(a)] - peso[prioEfetiva_(b)]) || (new Date(a.DATA_HORA_ABERTURA) - new Date(b.DATA_HORA_ABERTURA));
  const ativos = table_('CHAMADOS').filter(c => STATUS_FINAIS.indexOf(c.STATUS) < 0);
  const col = {};
  ['ABERTO', 'REABERTO', 'TRIAGEM', 'PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO', 'CONCLUIDO'].forEach(s => col[s] = []);
  ativos.forEach(c => { if (col[c.STATUS]) col[c.STATUS].push(c); });
  Object.keys(col).forEach(s => col[s] = col[s].sort(ordem).map(c => resumoChamado_(c, agora)));
  return {
    colunas: col,
    atrasados: filtrarEscopo_(u, ativos, 'atrasadas', agora).length,
    semTecnico: filtrarEscopo_(u, ativos, 'sem_tecnico', agora).length,
    programados: col.PROGRAMADO.length, programadosAuto: col.PROGRAMADO.filter(c => c.AUTO).length,
    programadosHoje: col.PROGRAMADO.filter(c => c.DATA_PROGRAMADA instanceof Date && dataIso_(c.DATA_PROGRAMADA) === dataIso_(agora)).length,
    aprovacoes: aprovacoesPendentes_(u)
  };
}

function apiAgenda_(u) {
  exigir_(u, ['TECNICO']);
  const agora = new Date(), hoje = dataIso_(agora);
  const meus = table_('CHAMADOS').filter(c => ehDoTecnico_(u, c) && ['TRIAGEM', 'PROGRAMADO', 'EM_EXECUCAO', 'AGUARDANDO', 'REABERTO'].indexOf(c.STATUS) >= 0);
  const r = { execucao: [], atrasados: [], hoje: [], proximos: [], semData: [] };
  const grupo = c => {
    if (c.STATUS === 'EM_EXECUCAO') return 'execucao';
    if (!(c.DATA_PROGRAMADA instanceof Date)) return 'semData';
    const d = dataIso_(c.DATA_PROGRAMADA);
    return d < hoje ? 'atrasados' : d === hoje ? 'hoje' : 'proximos';
  };
  meus.sort((a, b) => (a.DATA_PROGRAMADA ? new Date(a.DATA_PROGRAMADA).getTime() : 9e15) - (b.DATA_PROGRAMADA ? new Date(b.DATA_PROGRAMADA).getTime() : 9e15))
    .forEach(c => r[grupo(c)].push(Object.assign(resumoChamado_(c, agora), { acoes: acoesDisponiveis_(u, c) })));
  try { Object.assign(r, agendaDoTecnico_(u, meus, agora)); } catch (e) { console.error('rota do técnico', e); }
  return r;
}

/* ============================== ROTINA: FECHAMENTO AUTOMÁTICO ============================== */

function fecharAutomatico() {
  _memo = {};
  const dias = Number(cfg_('DIAS_FECHAMENTO_AUTO', 3));
  const lim = Date.now() - dias * 864e5;
  let n = 0;
  table_('CHAMADOS').filter(c => c.STATUS === 'CONCLUIDO' && c.DATA_CONCLUSAO instanceof Date && c.DATA_CONCLUSAO.getTime() <= lim).forEach(c => {
    update_('CHAMADOS', 'ID_CHAMADO', c.ID_CHAMADO, { STATUS: 'FECHADO', DATA_ULTIMA_ATUALIZACAO: new Date() }, null);
    hist_(null, c, 'CONCLUIDO', 'FECHADO', 'Fechamento automático: ' + dias + ' dias sem resposta da loja', true);
    encerrarLinks_(c);
    c.STATUS = 'FECHADO';
    atualizarPreventiva_(c);
    n++;
  });
  if (n) marcarAlteracao_();
}


/* ============================== ASSINATURAS E ORDEM DE SERVIÇO ============================== */
/*
 * Na conclusão: assinatura do técnico (sempre) e do responsável da loja (com o nome), a não ser que
 * o técnico marque "responsável ausente" e justifique. A assinatura NÃO fecha o chamado: a loja ainda
 * confirma no sistema (ou fecha sozinho em DIAS_FECHAMENTO_AUTO). As imagens ficam na pasta do chamado.
 */
const RE_ASSINATURA = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

function validarAssinaturas_(d, ch) {
  const tec = String(d.assinaturaTecnico || '');
  if (!RE_ASSINATURA.test(tec)) throw new Error('Falta a assinatura do técnico.');
  const ausente = d.responsavelAusente === 'SIM' || d.responsavelAusente === true;
  if (ausente) {
    const just = txt_(d.justificativaAusencia, 300);
    if (just.replace(/^'/, '').length < 10) throw new Error('Explique por que o responsável da loja não assinou (mínimo 10 caracteres).');
    return { tecnico: tec, ausente: true, justificativa: just };
  }
  const loja = String(d.assinaturaLoja || '');
  const nome = txt_(d.nomeResponsavel, 120);
  if (nome.replace(/^'/, '').length < 3) throw new Error('Informe o nome do responsável da loja que vai assinar.');
  if (!RE_ASSINATURA.test(loja)) throw new Error('Falta a assinatura do responsável da loja (ou marque "responsável ausente").');
  if (tec.length > 400000 || loja.length > 400000) throw new Error('Assinatura grande demais.');
  const funcao = txt_(d.funcaoResponsavel, 80).replace(/^'/, '').replace(/ — /g, ' - ');
  // quem assina pela loja tem de ser um líder da loja (aba DADOS); só sem nenhum líder cadastrado vale digitar o nome
  if (ch) {
    let lideres = [];
    try { lideres = equipeLoja_(ch.ID_LOJA); } catch (e) { lideres = []; }
    const n = s => String(s || '').trim().toLowerCase().replace(/^'/, '');
    if (lideres.length && !lideres.some(p => n(p.nome) === n(nome))) throw new Error('Quem assina pela loja precisa ser um dos líderes da loja: ' + lideres.map(p => p.nome + ' (' + p.funcao + ')').join(', ') + '.');
  }
  return { tecnico: tec, loja: loja, nome: nome.replace(/^'/, '').replace(/ — /g, ' - '), funcao: funcao, ausente: false };
}

// ENVIADO_POR guarda "Papel: Nome — Função" (a função é opcional)
function salvarAssinaturas_(u, ch, a) {
  const tec = findBy_('TECNICOS', 'ID_USUARIO', u.ID_USUARIO);
  const equipe = tec && tec.ID_EQUIPE ? (findBy_('EQUIPES', 'ID_EQUIPE', tec.ID_EQUIPE) || {}).NOME_EQUIPE : '';
  // gerente geral / admin que executou o serviço assina com a própria função
  const funcaoTec = !tec && u.PERFIL !== 'TECNICO' ? (u.PERFIL === 'ADMIN' ? 'Administrador(a)' : u.PERFIL === 'GERENTE_GERAL' ? 'Gerente geral' : 'Coordenação') :
    'Técnico(a)' + (funcaoTecTxt_(tec) ? ' ' + funcaoTecTxt_(tec).toLowerCase() : '') + (tec && tec.ESPECIALIDADE ? ' — ' + tec.ESPECIALIDADE : '');
  salvarFotos_(ch, [{ dados: a.tecnico, mini: a.tecnico }], { etapa: 'ASSINATURA', tipo: 'ASSINATURA', por: 'Técnico: ' + u.NOME + ' — ' + funcaoTec.replace(' — ', ', ') + (equipe ? ' · Equipe ' + equipe : '') });
  if (!a.ausente) salvarFotos_(ch, [{ dados: a.loja, mini: a.loja }], { etapa: 'ASSINATURA', tipo: 'ASSINATURA', por: 'Responsável da loja: ' + a.nome + (a.funcao ? ' — ' + a.funcao : '') });
}

function assinaturasDoChamado_(ch, m) {
  return table_('ANEXOS').filter(a => a.ID_CHAMADO === ch.ID_CHAMADO && a.TIPO_ANEXO === 'ASSINATURA' && anexoAtivo_(a)).map(a => {
    const por = String(a.ENVIADO_POR || '');
    const k = por.indexOf(': ');
    const resto = k > 0 ? por.slice(k + 2) : por;
    const j = resto.indexOf(' — ');
    return { ID_ANEXO: a.ID_ANEXO, ID_DRIVE: a.ID_DRIVE, PAPEL: k > 0 ? por.slice(0, k) : 'Assinatura', NOME: j > 0 ? resto.slice(0, j) : resto, FUNCAO: j > 0 ? resto.slice(j + 3) : '', DATA: a.DATA_ENVIO };
  });
}

/** Imagem de um anexo como data URL (miniatura em cache ou do Drive); '' se não der. */
function imagemDataUrl_(a, maxBytes) {
  const c = CacheService.getScriptCache().get('TH_' + a.ID_ANEXO);
  if (c) return c;
  try {
    const f = comRetry_(() => DriveApp.getFileById(a.ID_DRIVE), 2);
    let b = null;
    try { b = f.getThumbnail(); } catch (e) { b = null; }
    if (!b) { const cheio = f.getBlob(); if (cheio.getBytes().length <= (maxBytes || 250000)) b = cheio; }
    return b ? 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes()) : '';
  } catch (e) { return ''; }
}

/* ---------- Quem pode assinar pela loja (colunas F a O da aba de lojas DADOS / Página1) ---------- */
const FUNCOES_LOJA = ['Gerente', 'Subgerente', 'Encarregado(a) de caixa', 'Encarregado(a) de mercearia', 'Encarregado(a) de açougue',
  'Encarregado(a) padaria atendimento', 'Encarregado(a) padaria produção', 'Encarregado(a) de FLV', 'Conferente', 'Auxiliar administrativo'];
const ASSINAM_PRIMEIRO = ['Gerente', 'Subgerente', 'Encarregado(a) de mercearia'];

/**
 * Quem assina pela loja na conclusão, conforme a aba de lojas (DADOS / Página1):
 * sempre GERENTE, SUBGERENTE e ENCARREGADO(A) DE MERCEARIA, cada um com o nome que está na aba
 * (célula com dois nomes, "Felipe / Francys", vira duas opções). Função sem nome na aba volta com vazio: true
 * (a tela mostra, mas não deixa escolher). Se nenhum dos três tiver nome, entram os demais líderes da loja.
 * As colunas são achadas pelo cabeçalho (Gerente, Sub Gerente, Enc Mercearia…); sem cabeçalho, pela posição F em diante.
 */
function colunasEquipeLoja_(v) {
  const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const iCab = v.findIndex(r => r.some(c => norm(c) === 'gerente'));
  if (iCab < 0) return FUNCOES_LOJA.map((fn, i) => 5 + i);
  const cab = v[iCab].map(norm);
  const achar = re => cab.findIndex(c => re.test(c));
  const regras = [/^gerente$/, /^sub/, /caixa/, /mercearia/, /acougue/, /padaria.*atend/, /padaria.*prod/, /flv|hortifruti/, /conferente/, /aux/];
  return regras.map((re, i) => { const c = achar(re); return c >= 0 ? c : 5 + i; });
}

function equipeLoja_(idLoja) {
  const loja = findBy_('LOJAS', 'ID_LOJA', idLoja);
  if (!loja) return [];
  const cache = CacheService.getScriptCache(), k = 'EQLOJA3_' + idLoja;
  const c = cache.get(k);
  if (c) return JSON.parse(c);
  let v = _memo._origemLojas;
  if (!v) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let origem = null;
    ABAS_ORIGEM_LOJAS.some(n => (origem = ss.getSheetByName(n)));
    v = _memo._origemLojas = origem ? origem.getDataRange().getDisplayValues() : [];
  }
  const cols = colunasEquipeLoja_(v);
  const cod = normCod_(loja.CODIGO_LOJA);
  const linha = v.find(r => /^\d+$/.test(String(r[0]).trim()) && normCod_(r[0]) === cod);
  const nomes = celula => String(celula || '').split('/').map(s => s.trim()).filter(s => s.length >= 2 && !/^[-x–]+$/i.test(s));
  const todos = [];
  if (linha) FUNCOES_LOJA.forEach((fn, i) => nomes(linha[cols[i]]).forEach(n => todos.push({ nome: n, funcao: fn })));
  else if (loja.RESPONSAVEL_NOME) todos.push({ nome: String(loja.RESPONSAVEL_NOME).trim(), funcao: 'Gerente' });
  let lista;
  if (todos.some(p => ASSINAM_PRIMEIRO.indexOf(p.funcao) >= 0)) {
    // as três opções sempre aparecem, na ordem; a função sem nome na aba aparece desabilitada
    lista = [];
    ASSINAM_PRIMEIRO.forEach(fn => {
      const ps = todos.filter(p => p.funcao === fn);
      if (ps.length) ps.forEach(p => lista.push(p)); else lista.push({ nome: '', funcao: fn, vazio: true });
    });
  } else lista = todos;
  cache.put(k, JSON.stringify(lista), 600);
  return lista;
}

/** Logo da empresa como imagem embutida (o conversor de PDF não busca imagens na internet sozinho). */
function logoDataUrl_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('LOGO_OS');
  if (c) return c;
  let url = urlImagem_(String(cfg_('URL_LOGO', padrao_('URL_LOGO')) || ''));
  if (!url) return '';
  url = url.replace('format=auto', 'format=png').replace('w=768', 'w=420'); // PNG e menor: o PDF não aceita WEBP
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return '';
    const b = r.getBlob();
    const d = 'data:' + (b.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(b.getBytes());
    if (d.length < 95000) cache.put('LOGO_OS', d, 21600);
    return d;
  } catch (e) { console.error('logo da OS', e); return ''; }
}

/** HTML da ordem de serviço (vira PDF em apiOrdemServico_). Sem valores em reais. */
function montarHtmlOS_(u, ch) {
  const m = mapas_();
  const loja = findBy_('LOJAS', 'ID_LOJA', ch.ID_LOJA) || {};
  const e = s => esc_(s === null || s === undefined ? '' : s);
  const tec = ch.ID_TECNICO ? findBy_('TECNICOS', 'ID_TECNICO', ch.ID_TECNICO) : null;
  const forn = tec && tec.ID_FORNECEDOR ? findBy_('FORNECEDORES', 'ID_FORNECEDOR', tec.ID_FORNECEDOR) : null;
  const anexos = table_('ANEXOS').filter(a => a.ID_CHAMADO === ch.ID_CHAMADO && anexoAtivo_(a) && (u.PERFIL !== 'LOJA' || a.VISIVEL_LOJA !== 'NAO'));
  const fotos = anexos.filter(a => a.TIPO_ANEXO !== 'ASSINATURA' && ['ABERTURA', 'ANTES', 'DEPOIS'].indexOf(a.ETAPA) >= 0).slice(-9);
  const ass = assinaturasDoChamado_(ch, m);
  const ck = checklistInfo_(u, ch);
  const mats = table_('MATERIAIS_UTILIZADOS').filter(x => x.ID_CHAMADO === ch.ID_CHAMADO);
  const nomeMat = {};
  table_('MATERIAIS').forEach(x => nomeMat[x.ID_MATERIAL] = x.DESCRICAO);
  const unid = {};
  table_('MATERIAIS').forEach(x => unid[x.ID_MATERIAL] = x.UNIDADE_MEDIDA || '');
  const concl = table_('HISTORICO_CHAMADOS').filter(h => h.ID_CHAMADO === ch.ID_CHAMADO && h.STATUS_NOVO === 'CONCLUIDO').pop();
  const ausencia = concl && /ausente: /.test(concl.OBSERVACAO) ? String(concl.OBSERVACAO).split('ausente: ')[1] : '';
  const logo = logoDataUrl_();
  const rotEtapa = { ABERTURA: 'Abertura', ANTES: 'Antes', DEPOIS: 'Depois' };
  const caixa = (titulo, corpo) => '<table class="box"><tr><td class="box-t">' + e(titulo) + '</td></tr><tr><td class="box-c">' + corpo + '</td></tr></table>';
  // pares rótulo/valor em grade de 2 colunas (4 células por linha)
  const grade = pares => {
    const p = pares.filter(x => x[1] !== '' && x[1] !== null && x[1] !== undefined);
    let h = '<table class="grade">';
    for (let i = 0; i < p.length; i += 2) {
      h += '<tr><th>' + e(p[i][0]) + '</th><td>' + e(p[i][1]) + '</td>' + (p[i + 1] ? '<th>' + e(p[i + 1][0]) + '</th><td>' + e(p[i + 1][1]) + '</td>' : '<th></th><td></td>') + '</tr>';
    }
    return h + '</table>';
  };
  const linhas = pares => '<table class="grade">' + pares.filter(x => x[1]).map(x => '<tr><th style="width:22%">' + e(x[0]) + '</th><td colspan="3">' + e(x[1]) + '</td></tr>').join('') + '</table>';
  const css = '<style>' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:10.5px;color:#1C2733;margin:18px 22px}' +
    'table{width:100%;border-collapse:collapse}td,th,div{font-size:10.5px}' +
    '.cab td{vertical-align:middle}.cab img{height:52px}.frase{font-family:Georgia,serif;font-style:italic;font-weight:bold;font-size:11.5px !important;color:#B8934A;margin-top:3px}.titulo{font-size:18px !important;font-weight:bold;color:#0B2545;letter-spacing:.5px}.num{font-size:14px !important;font-weight:bold;color:#0B2545}.peq{color:#5B6B82;font-size:9px !important}' +
    '.linha-azul{border-bottom:3px solid #0B2545;margin:8px 0 10px}' +
    '.dest{width:50%;border:2px solid #0B2545;padding:8px 10px;vertical-align:top;background:#F2F5F9}.dest.dir{border-left:0}' +
    '.dest div{margin-top:2px}.rot{font-size:9px !important;font-weight:bold;color:#5B6B82;letter-spacing:.8px;text-transform:uppercase}.grande{font-size:16px !important;font-weight:bold;color:#0B2545;margin:3px 0 4px}' +
    '.box{margin-top:9px;border:1px solid #0B2545}.box-t{background:#0B2545;color:#fff;font-weight:bold;font-size:10px !important;padding:4px 8px;letter-spacing:.5px;text-transform:uppercase}.box-c{padding:0}' +
    '.grade th{background:#EEF1F5;color:#3B4A5E;text-align:left;font-weight:bold;width:17%;padding:4px 6px;border:1px solid #C9D1DC;vertical-align:top}' +
    '.grade td{padding:4px 6px;border:1px solid #C9D1DC;vertical-align:top}' +
    '.lista th{background:#EEF1F5;color:#3B4A5E;text-align:left;padding:4px 6px;border:1px solid #C9D1DC}.lista td{padding:4px 6px;border:1px solid #C9D1DC}' +
    '.fotos td{width:33%;text-align:center;border:1px solid #C9D1DC;padding:5px}.fotos img{width:170px;height:125px}' +
    '.ass td{width:50%;border:1px solid #C9D1DC;padding:8px;text-align:center;vertical-align:bottom}.ass img{height:70px}.ass .linha{border-top:1px solid #1C2733;margin:4px 20px 3px;padding-top:3px;font-weight:bold;font-size:11.5px !important}' +
    '.ok{color:#1E7145;font-weight:bold}.nok{color:#A3241C;font-weight:bold}' +
    '</style>';
  const cabecalho = '<table class="cab"><tr><td style="width:40%">' + (logo ? '<img src="' + logo + '">' : '<div class="titulo">' + e(cfg_('NOME_EMPRESA', 'Grupo Meu Prata')) + '</div>') +
    '<div class="frase">É diferente, é todo seu!</div>' +
    '</td><td style="text-align:right"><div class="titulo">ORDEM DE SERVIÇO</div><div class="num">' + e(ch.ID_CHAMADO) + '</div>' +
    '<div class="peq">Emitida em ' + e(dataBr_(new Date(), true)) + ' · ' + e(cfg_('NOME_EMPRESA', 'Grupo Meu Prata')) + ' · Manutenção</div></td></tr></table><div class="linha-azul"></div>';
  const destaques = '<table><tr>' +
    '<td class="dest"><div class="rot">Loja / setor solicitante</div><div class="grande">' + e(loja.NOME_LOJA || '') + '</div>' +
    (ch.LOCAL ? '<div><b>Setor / local:</b> ' + e(ch.LOCAL) + '</div>' : '') +
    '<div><b>Aberto por:</b> ' + e(nomeAutor_(ch.ID_SOLICITANTE, m)) + ' · ' + e(dataBr_(ch.DATA_HORA_ABERTURA, true)) + '</div>' +
    ([loja.ENDERECO, loja.CIDADE, loja.UF].filter(Boolean).length ? '<div class="peq">' + e([loja.ENDERECO, loja.CIDADE, loja.UF].filter(Boolean).join(', ')) + '</div>' : '') + '</td>' +
    '<td class="dest dir"><div class="rot">Técnico / equipe designada</div><div class="grande">' + e(m.tec[ch.ID_TECNICO] || m.equipe[ch.ID_EQUIPE] || 'Não designado') + '</div>' +
    (ch.ID_EQUIPE && m.equipe[ch.ID_EQUIPE] ? '<div><b>Equipe:</b> ' + e(m.equipe[ch.ID_EQUIPE]) + '</div>' : '') +
    (funcaoTecTxt_(tec) ? '<div><b>Função na equipe:</b> ' + e(funcaoTecTxt_(tec)) + '</div>' : '') +
    (tec && tec.ESPECIALIDADE ? '<div><b>Especialidade:</b> ' + e(tec.ESPECIALIDADE) + '</div>' : '') +
    (tec ? '<div><b>Vínculo:</b> ' + e(tec.TIPO_VINCULO === 'TERCEIRO' ? 'Terceiro' + (forn ? ' — ' + forn.RAZAO_SOCIAL : '') : 'Equipe interna') + '</div>' : '') +
    (ch.DATA_PROGRAMADA ? '<div class="peq">Programado para ' + e(dataBr_(ch.DATA_PROGRAMADA, true)) + '</div>' : '') + '</td></tr></table>';
  const dados = caixa('Dados do chamado', grade([
    ['Nº do chamado', ch.ID_CHAMADO], ['Situação', ROTULO_STATUS[ch.STATUS] || ch.STATUS],
    ['Tipo', ch.TIPO_MANUTENCAO === 'PREVENTIVA' ? 'Preventiva' : 'Corretiva'], ['Prioridade', String(prioEfetiva_(ch)).replace(/_/g, ' ')],
    ['Categoria', m.cat[ch.ID_CATEGORIA]], ['Subcategoria', m.sub[ch.ID_SUBCATEGORIA]],
    ['Equipamento', m.eq[ch.ID_EQUIPAMENTO]], ['Criticidade', ch.CRITICIDADE],
    ['Abertura', dataBr_(ch.DATA_HORA_ABERTURA, true)], ['Início do atendimento', dataBr_(ch.DATA_INICIO, true)],
    ['Conclusão', dataBr_(ch.DATA_CONCLUSAO, true)], ['Prazo', dataBr_(ch.PRAZO_VIGENTE, true)]
  ]));
  const problema = caixa('Problema relatado', linhas([['Descrição', ch.DESCRICAO]]));
  const servico = caixa('Serviço executado', linhas([['Diagnóstico', ch.DIAGNOSTICO], ['Causa', ch.CAUSA], ['Serviço realizado', ch.SERVICO_REALIZADO], ['Observação', ch.MOTIVO_CONCLUSAO]]));
  const materiais = mats.length ? caixa('Materiais utilizados', '<table class="lista"><tr><th>Material</th><th style="width:18%">Quantidade</th></tr>' +
    mats.map(x => '<tr><td>' + e(nomeMat[x.ID_MATERIAL] || x.ID_MATERIAL) + '</td><td>' + e(String(x.QUANTIDADE).replace('.', ',') + ' ' + (unid[x.ID_MATERIAL] || '')) + '</td></tr>').join('') + '</table>') : '';
  const checklist = ck ? caixa('Checklist — ' + ck.titulo + ' (v' + ck.versao + ')', '<table class="lista"><tr><th>Item</th><th style="width:28%">Resultado</th><th style="width:28%">Observação</th></tr>' +
    ck.itens.map(i => {
      const res = i.resposta === 'NA' ? 'Não se aplica' : i.tipo === 'NUMERO' ? String(i.valor === '' || i.valor === undefined ? '—' : i.valor).replace('.', ',') : i.tipo === 'FOTO' ? (i.idAnexo ? 'Foto registrada' : '—') : (i.resposta || '—');
      const cls = i.resposta === 'OK' ? 'ok' : i.resposta === 'NOK' ? 'nok' : '';
      return '<tr><td>' + e(i.item) + (i.obrigatorio ? '' : ' <span class="peq">(opcional)</span>') + '</td><td class="' + cls + '">' + e(res) + '</td><td>' + e(i.obs || '') + '</td></tr>';
    }).join('') + '</table>') : '';
  let fotosHtml = '';
  if (fotos.length) {
    const cels = fotos.map(a => { const src = imagemDataUrl_(a, 200000); return src ? '<td><img src="' + src + '"><div class="peq">' + e(rotEtapa[a.ETAPA] || a.ETAPA) + ' · ' + e(dataBr_(a.DATA_ENVIO, true)) + '</div></td>' : ''; }).filter(Boolean);
    let t = '<table class="fotos">';
    for (let i = 0; i < cels.length; i += 3) t += '<tr>' + cels.slice(i, i + 3).join('') + '<td style="border:0"></td>'.repeat(Math.max(0, 3 - cels.slice(i, i + 3).length)) + '</tr>';
    fotosHtml = cels.length ? caixa('Registro fotográfico', t + '</table>') : '';
  }
  const assTec = ass.find(a => a.PAPEL === 'Técnico'), assLoja = ass.find(a => a.PAPEL === 'Responsável da loja');
  const celAss = (a, papel, vazio) => {
    if (!a) return '<td><div style="height:70px"></div><div class="linha">' + e(vazio) + '</div><div class="peq">' + e(papel) + '</div></td>';
    const src = imagemDataUrl_(a, 400000);
    return '<td>' + (src ? '<img src="' + src + '">' : '<div style="height:70px"></div>') + '<div class="linha">' + e(a.NOME) + '</div>' +
      '<div>' + e(a.FUNCAO ? a.FUNCAO + ' · ' : '') + e(papel) + '</div><div class="peq">Assinado em ' + e(dataBr_(a.DATA, true)) + '</div></td>';
  };
  const assinaturas = caixa('Assinaturas', '<table class="ass"><tr>' + celAss(assTec, 'Técnico responsável', 'Sem assinatura') +
    (ausencia ? '<td style="vertical-align:middle"><div class="rot">Responsável da loja</div><div style="margin-top:6px"><b>Ausente no atendimento.</b><br>Justificativa: ' + e(ausencia) + '</div></td>'
      : celAss(assLoja, 'Responsável da loja', 'Sem assinatura')) + '</tr></table>');
  const rodape = '<div class="peq" style="margin-top:10px">' + (ch.DATA_CONFIRMACAO_LOJA ? 'Serviço confirmado pela loja no sistema em ' + e(dataBr_(ch.DATA_CONFIRMACAO_LOJA, true)) + '.'
    : ch.STATUS === 'FECHADO' ? 'Chamado fechado automaticamente após ' + e(cfg_('DIAS_FECHAMENTO_AUTO', 3)) + ' dias sem resposta da loja.' : 'Aguardando a confirmação da loja no sistema.') + '</div>';
  return '<!DOCTYPE html><html><head><meta charset="utf-8">' + css + '</head><body>' + cabecalho + destaques + dados + problema + servico + materiais + checklist + fotosHtml + assinaturas + rodape + '</body></html>';
}

/** Ordem de serviço em PDF, para quem pode ver o chamado. */
function apiOrdemServico_(u, p) {
  const ch = chamadoOuErro_(u, p.id);
  if (['CONCLUIDO', 'FECHADO'].indexOf(ch.STATUS) < 0) throw new Error('A ordem de serviço fica disponível depois que o serviço é concluído.');
  const nome = 'OS_' + ch.ID_CHAMADO + '.pdf';
  const pdf = Utilities.newBlob(montarHtmlOS_(u, ch), 'text/html', 'os.html').getAs('application/pdf');
  audit_(u, 'CHAMADOS', 'ORDEM_SERVICO', '', '', nome, ch.ID_CHAMADO, '');
  return { nome: nome, base64: Utilities.base64Encode(pdf.getBytes()) };
}