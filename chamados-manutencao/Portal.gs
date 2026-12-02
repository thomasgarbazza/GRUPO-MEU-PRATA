/******************************************************************************
 * ACESSO PELO PORTAL MEU PRATA
 * - Lojas, diretoria e admin usam o MESMO login e senha do Portal.
 *   Aba LOGIN da planilha do Portal: A usuário (e-mail) · B senha (SHA-256 ou texto antigo) ·
 *   C nome · E hierarquia (0 ADM · 1 DIRETORIA · 2 COORDENAÇÃO · … · 7 LOJA · 8 SEM ACESSO).
 * - Perfil daqui conforme o Portal:
 *     hierarquia PORTAL_NIVEL_ADMIN (0) → ADMIN · nome em PORTAL_GERENTES_GERAIS → GERENTE_GERAL ·
 *     nome em PORTAL_COORDENADORES → COORDENADOR · hierarquia PORTAL_NIVEL_LOJA (7) → LOJA
 *     (a loja sai do nome "… - LJ01" ou do login "LOJA1.…").
 *   Os demais usuários do Portal não entram aqui.
 * - Cada pessoa do Portal fica ligada a UM usuário daqui pela coluna USUARIOS.LOGIN_PORTAL.
 *   Na 1ª ligação o sistema procura quem já existe (login ou e-mail iguais ao login do Portal; para loja,
 *   o usuário antigo da mesma loja) — assim ninguém é duplicado. Usuário criado em duplicidade pelo Portal
 *   é desativado e marcado "(duplicado)".
 * - A sincronização (rotina e "Instalar / atualizar estrutura") cria/liga todos os usuários do Portal que têm
 *   acesso, sem esperar o primeiro login.
 * - Depois de ligado, vale o que o gestor ajustar aqui (nome, telefone, perfil, situação, lojas).
 * - Técnicos NÃO vêm do Portal: continuam sendo criados aqui (tela Usuários).
 * - A senha de quem vem do Portal é trocada no Portal; aqui não há senha própria para essas pessoas.
 ******************************************************************************/

const ORIGEM_PORTAL = 'PORTAL';

function normPortal_(s) {
  return String(s === null || s === undefined ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
}

/** Linhas da aba LOGIN do Portal: [{ login, senha, nome, nivel }]. Lida uma vez por execução. */
function portalLinhas_() {
  if (_memo._portal) return _memo._portal;
  const id = String(cfg_('PORTAL_PLANILHA_ID', padrao_('PORTAL_PLANILHA_ID')) || '').trim();
  if (!id) throw new Error('Preencha o parâmetro PORTAL_PLANILHA_ID (planilha do Portal).');
  let sh;
  try { sh = SpreadsheetApp.openById(id).getSheetByName(String(cfg_('PORTAL_ABA_LOGIN', 'LOGIN') || 'LOGIN')); }
  catch (e) { throw new Error('Não foi possível abrir a planilha do Portal (a conta dona do sistema precisa ter acesso a ela). ' + e.message); }
  if (!sh) throw new Error('A aba LOGIN não foi encontrada na planilha do Portal.');
  const v = sh.getDataRange().getValues();
  return (_memo._portal = v.slice(1).filter(r => String(r[0] || '').trim())
    .map(r => ({ login: String(r[0]).trim(), senha: r[1], nome: String(r[2] || '').trim(), nivel: r[4], rotulo: String(r[5] || '').trim() })));
}

function portalLinha_(usuario) {
  const alvo = normPortal_(usuario);
  if (!alvo) return null;
  return portalLinhas_().find(l => normPortal_(l.login) === alvo) || null;
}

/** Mesma regra do Portal: aceita só número puro (uma data na coluna E não vira nível 1). */
function nivelPortal_(valor) {
  if (typeof valor === 'number' && isFinite(valor)) return Math.floor(valor);
  const t = String(valor === null || valor === undefined ? '' : valor).trim();
  return /^\d+$/.test(t) ? parseInt(t, 10) : 999;
}

function sha256Hex_(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto).trim(), Utilities.Charset.UTF_8)
    .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

/** Mesma conferência do Portal: célula com hash compara o hash; célula antiga em texto compara o texto. */
function senhaPortalConfere_(digitada, salva) {
  const d = String(digitada || '').trim(), s = String(salva === null || salva === undefined ? '' : salva).trim();
  if (!d || !s) return false;
  if (/^[0-9a-f]{64}$/i.test(s)) return sha256Hex_(d) === s.toLowerCase();
  return s === d;
}

/** A pessoa do Portal está na lista do parâmetro? Compara com o 1º nome (coluna C) e com o início do login (antes do ponto/@). */
function nomeNaLista_(linha, chave) {
  const lista = String(cfg_(chave, padrao_(chave)) || '').split(',').map(x => normPortal_(x)).filter(Boolean);
  if (!lista.length) return false;
  const sem = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const nome = sem(linha.nome), login = sem(linha.login);
  const chaves = [normPortal_(nome), nome.split(/\s+/)[0], login.split(/[\s._@-]+/)[0]].filter(Boolean);
  return lista.some(x => chaves.indexOf(x) >= 0);
}

/** Perfil daqui para uma linha do Portal; null = este usuário do Portal não tem acesso ao sistema de manutenção. */
function perfilDoPortal_(linha) {
  const nv = nivelPortal_(linha.nivel);
  if (nv === Number(cfg_('PORTAL_NIVEL_ADMIN', 0))) return 'ADMIN';
  if (nomeNaLista_(linha, 'PORTAL_GERENTES_GERAIS')) return 'GERENTE_GERAL';
  if (nomeNaLista_(linha, 'PORTAL_COORDENADORES')) return 'COORDENADOR';
  if (nv === Number(cfg_('PORTAL_NIVEL_LOJA', padrao_('PORTAL_NIVEL_LOJA')))) return 'LOJA';
  return null;
}

/** Loja do usuário do Portal: nome "MEU PRATA MANACÁS - LJ01" ou login "LOJA1.GRUPOMEUPRATA@…" → loja de código 1. */
function lojaDoPortal_(linha) {
  const lojas = table_('LOJAS').filter(l => l.STATUS !== 'INATIVO');
  const fruti = /fruti/i.test(linha.nome + ' ' + linha.login);
  const marca = l => /fruti/i.test(String(l.NOME_LOJA)) === fruti;
  const num = (String(linha.nome).match(/\bLJ\s*0*(\d+)/i) || String(linha.login).match(/^loja\s*0*(\d+)/i) || [])[1];
  if (num) {
    const porCod = c => lojas.filter(l => normCod_(l.CODIGO_LOJA) === normCod_(c));
    let l = porCod(num).filter(marca)[0] || (!fruti ? porCod(num)[0] : null);
    if (!l && fruti) l = porCod(100 + Number(num))[0] || null; // Rede Fruti cadastrada como 101, 102…
    if (l) return l;
  }
  const alvo = normPortal_(String(linha.nome).replace(/\s*-\s*LJ\s*\d+\s*$/i, ''));
  if (!alvo) return null;
  return lojas.find(l => { const n = normPortal_(String(l.NOME_LOJA).replace(/^\d+\s*/, '')); return n && (n === alvo || n.indexOf(alvo) >= 0 || alvo.indexOf(n) >= 0); }) || null;
}

/** Nome para exibir: "LUCAS AGUIAR" → "Lucas Aguiar". */
function nomeBonito_(s) {
  return String(s || '').trim().toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, x => x.toLowerCase());
}

function idNum_(u) { const m = String(u.ID_USUARIO || '').match(/(\d+)$/); return m ? Number(m[1]) : 9e9; }

/**
 * Liga a pessoa do Portal a um usuário daqui (cria só se não houver nenhum). Devolve { u, acao, duplicados }.
 * acao: 'ok' (já ligado — nada muda) · 'ligado' (usuário que já existia passou a ser do Portal) · 'criado'.
 * Lança erro com o motivo quando a pessoa não tem acesso ou a loja não existe aqui.
 */
function vincularPortal_(linha, forcar) {
  forcar = forcar || {}; // { perfil, loja }: acesso dado à mão pelo ADMIN a quem o Portal não dá acesso sozinho
  if (headers_('USUARIOS').indexOf('LOGIN_PORTAL') < 0) throw new Error('Falta a coluna LOGIN_PORTAL em USUARIOS: rode "1. Instalar / atualizar estrutura".');
  const L = normPortal_(linha.login);
  corrigirIdsDuplicados_('USUARIOS'); // código repetido faria a gravação cair na linha errada
  // trava própria (a de documento): dois acessos ao mesmo tempo não podem criar a mesma pessoa duas vezes.
  // Não é a trava de script, que as gravações e a geração de códigos usam por dentro.
  const lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    delete _memo.USUARIOS;
    const us = table_('USUARIOS').filter(x => !/^dup-/i.test(String(x.LOGIN)));
    const ligados = us.filter(x => normPortal_(x.LOGIN_PORTAL) === L).sort((a, b) => idNum_(a) - idNum_(b));
    if (ligados.length) return { u: ligados[0], acao: 'ok', duplicados: [] };

    const perfil = forcar.perfil || perfilDoPortal_(linha);
    if (!perfil) throw new Error('O usuário "' + linha.login + '" do Portal não tem acesso ao sistema de manutenção. Procure o administrador.');
    const loja = perfil === 'LOJA' ? (forcar.loja ? findBy_('LOJAS', 'ID_LOJA', forcar.loja) : lojaDoPortal_(linha)) : null;
    if (perfil === 'LOJA' && !loja) throw new Error('O usuário "' + linha.login + '" (' + linha.nome + ') do Portal não corresponde a nenhuma loja cadastrada aqui. Procure o administrador.');

    // quem já existe: login ou e-mail iguais ao login do Portal (e ainda não ligado a outra pessoa do Portal)
    const livre = x => !String(x.LOGIN_PORTAL || '').trim();
    let cands = us.filter(x => livre(x) && (normPortal_(x.LOGIN) === L || normPortal_(x.EMAIL) === L));
    // loja: o usuário antigo da mesma loja (veio da IMPORT_LOGINS, ex.: LOJA02)
    if (loja) {
      const daLoja = {};
      table_('USUARIO_LOJAS').filter(v => v.ID_LOJA === loja.ID_LOJA).forEach(v => daLoja[v.ID_USUARIO] = true);
      us.filter(x => livre(x) && x.PERFIL === 'LOJA' && daLoja[x.ID_USUARIO] && (x.ORIGEM_CADASTRO === ORIGEM_PORTAL || x.ORIGEM_CADASTRO === 'IMPORTADO'))
        .forEach(x => { if (cands.indexOf(x) < 0) cands.push(x); });
    }
    cands = cands.sort((a, b) => idNum_(a) - idNum_(b)); // o mais antigo (com o histórico) fica
    let u = cands[0] || null, acao;
    const duplicados = [];
    // os demais criados pelo Portal para a mesma pessoa viram "duplicado" (inativos, fora do login)
    cands.slice(1).filter(x => x.ORIGEM_CADASTRO === ORIGEM_PORTAL).forEach(x => {
      update_('USUARIOS', 'ID_USUARIO', x.ID_USUARIO, { LOGIN: 'dup-' + x.ID_USUARIO + '-' + x.LOGIN, EMAIL: '', ATIVO: 'NAO', DATA_INATIVACAO: new Date(), NOME: String(x.NOME) + ' (duplicado)' }, null);
      table_('USUARIO_LOJAS').filter(v => v.ID_USUARIO === x.ID_USUARIO && v.ATIVO === 'SIM').forEach(v => update_('USUARIO_LOJAS', 'ID_VINCULO', v.ID_VINCULO, { ATIVO: 'NAO' }, null));
      audit_(null, 'USUARIOS', 'DUPLICADO', '', x.LOGIN, 'mesma pessoa que ' + u.ID_USUARIO, x.ID_USUARIO, 'Portal: ' + linha.login);
      duplicados.push(x.ID_USUARIO);
    });
    if (u) {
      // passa a ser do Portal (a senha passa a ser a de lá). Quem já existia mantém o perfil e o nome daqui.
      const ch = { LOGIN_PORTAL: linha.login, ORIGEM_CADASTRO: ORIGEM_PORTAL, ATIVO: 'SIM', DATA_INATIVACAO: '' };
      if (normPortal_(u.EMAIL) !== L) ch.EMAIL = linha.login.toLowerCase();
      if (!u.PERFIL || forcar.perfil) ch.PERFIL = perfil;
      update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, ch, null);
      PropertiesService.getScriptProperties().deleteProperty('SYNCOFF_' + u.ID_USUARIO);
      audit_(null, 'USUARIOS', 'LIGAR_PORTAL', 'LOGIN_PORTAL', '', linha.login, u.ID_USUARIO, '');
      acao = 'ligado';
    } else {
      u = {
        ID_USUARIO: newId_('USUARIOS'), LOGIN: linha.login.toLowerCase(), NOME: loja ? loja.NOME_LOJA : nomeBonito_(linha.nome || linha.login),
        EMAIL: /@/.test(linha.login) ? linha.login.toLowerCase() : '', PERFIL: perfil, ATIVO: 'SIM', TROCAR_SENHA: 'NAO', TENTATIVAS_FALHAS: 0,
        DATA_CADASTRO: new Date(), ORIGEM_CADASTRO: ORIGEM_PORTAL, LOGIN_PORTAL: linha.login
      };
      insert_('USUARIOS', u);
      audit_(null, 'USUARIOS', 'CRIAR', '', '', linha.login + ' (' + perfil + ', vindo do Portal)', u.ID_USUARIO, '');
      acao = 'criado';
    }
    if (loja) vincularLoja_(u.ID_USUARIO, loja.ID_LOJA);
    delete _memo.USUARIOS;
    return { u: findBy_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO), acao: acao, duplicados: duplicados };
  } finally { lock.releaseLock(); }
}

/** Login ou entrada pelo Portal: devolve o usuário daqui (ou lança erro com o motivo). */
function usuarioDoPortal_(linha) {
  const r = vincularPortal_(linha);
  if (r.u.ATIVO !== 'SIM') throw new Error('Seu acesso ao sistema de manutenção está inativo. Procure o administrador.');
  return r.u;
}

/** Cria/liga todos os usuários do Portal que têm acesso aqui. Roda na sincronização e em "Instalar / atualizar estrutura". */
function sincronizarPortal_() {
  if (headers_('USUARIOS').indexOf('LOGIN_PORTAL') < 0) return 'Portal: rode "1. Instalar / atualizar estrutura" para criar a coluna LOGIN_PORTAL.';
  const corr = corrigirIdsDuplicados_('USUARIOS');
  const r = { criados: 0, ligados: 0, ok: 0, duplicados: 0, semLoja: [] };
  portalLinhas_().forEach(l => {
    if (!perfilDoPortal_(l) && !table_('USUARIOS').some(x => normPortal_(x.LOGIN_PORTAL) === normPortal_(l.login))) return;
    try {
      const x = vincularPortal_(l);
      r[x.acao === 'criado' ? 'criados' : x.acao === 'ligado' ? 'ligados' : 'ok']++;
      r.duplicados += x.duplicados.length;
    } catch (e) { r.semLoja.push(l.login); }
  });
  return 'Portal: ' + r.criados + ' criados, ' + r.ligados + ' ligados a usuários que já existiam, ' + r.ok + ' já estavam ligados' +
    (r.duplicados ? ', ' + r.duplicados + ' duplicado(s) desativado(s)' : '') + (corr.length ? ', códigos repetidos corrigidos: ' + corr.join('; ') : '') +
    (r.semLoja.length ? '. Sem loja correspondente aqui: ' + r.semLoja.join(', ') : '.');
}

/**
 * Login digitado: se o login é do Portal (ou de um usuário daqui ligado ao Portal), vale a senha do Portal.
 * Devolve { u } (entrou), { erro } (é do Portal, mas não entrou), { indisponivel } ou null (segue o login normal).
 */
function loginPeloPortal_(login, senha) {
  let linha, ligado = null;
  try {
    linha = portalLinha_(login);
    if (!linha) {
      // digitou o login daqui ("thomas") de quem já está ligado ao Portal
      const u = usuarioPorLogin_(login);
      if (u && String(u.LOGIN_PORTAL || '').trim()) { linha = portalLinha_(u.LOGIN_PORTAL); ligado = u; }
    }
  } catch (e) {
    console.error('Portal', e);
    // aba LOGIN fora do ar: um externo ainda pode entrar pela lista dele (se a última conhecida o liberar)
    const ex = loginExterno_(login, senha);
    return ex || { indisponivel: e.message };
  }
  if (!linha) return loginExterno_(login, senha); // não está na aba LOGIN: talvez seja um usuário externo (null se não for)
  if (!ligado) ligado = table_('USUARIOS').find(x => normPortal_(x.LOGIN_PORTAL) === normPortal_(linha.login)) || null;
  if (!ligado && !perfilDoPortal_(linha)) return null;
  if (!senhaPortalConfere_(senha, linha.senha)) return { erro: 'Login ou senha inválidos. (Use a mesma senha do Portal Meu Prata.)', linha: linha };
  try { return { u: usuarioDoPortal_(linha) }; } catch (e) { return { erro: e.message }; }
}

/* ---------- Usuários externos (aba USUARIOS EXTERNOS da planilha central de login) ----------
 * A usuário · B senha (SHA-256 hex, senha com trim) · C nome · D ATIVO (SIM/NÃO) · E criado em · F criado por ·
 * G PROJETOS LIBERADOS (IDs de implantação separados por espaço — o trecho entre /s/ e /exec).
 * Só entra aqui quem tem D = SIM e o ID deste projeto em G. Este projeto só LÊ a aba (nunca grava nela nem na LOGIN).
 * Login que existe na aba LOGIN vale como usuário padrão (a aba LOGIN tem prioridade).
 * Entra com o perfil EXTERNO (apenas consulta); o ADMIN pode mudar o perfil aqui dentro, nunca para ADMIN.
 */
const ID_PROJETO = 'AKfycbw6YHQU3JMOQ5JyUl9OmzIpoxaLEoX-mZKAsckk0eyvX5EZRjfIwTmjD29Lnd2meRZLoA'; // link publicado deste sistema (entre /s/ e /exec)
const EXT_CACHE_SEG = 300; // a lista de externos fica no máximo 5 min em cache

function idProjeto_() {
  if (ID_PROJETO) return ID_PROJETO;
  try { const m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^/]+)\//); return m ? m[1] : ''; } catch (e) { return ''; } // reserva
}

/** Linhas da aba USUARIOS EXTERNOS: [{ login, senha, nome, ativo, projetos[] }]. Sem a aba ou com a planilha fora do ar: []. */
function externosLinhas_() {
  if (_memo._externos) return _memo._externos;
  const cache = CacheService.getScriptCache();
  try { const c = cache.get('EXT_LISTA'); if (c) return (_memo._externos = JSON.parse(c)); } catch (e) { /* cache é opcional */ }
  let lista = null;
  try {
    const id = String(cfg_('PORTAL_PLANILHA_ID', padrao_('PORTAL_PLANILHA_ID')) || '').trim();
    const sh = id ? SpreadsheetApp.openById(id).getSheetByName(String(cfg_('PORTAL_ABA_EXTERNOS', 'USUARIOS EXTERNOS') || 'USUARIOS EXTERNOS')) : null;
    lista = !sh ? [] : sh.getDataRange().getValues().slice(1).filter(r => String(r[0] || '').trim()).map(r => ({
      login: String(r[0]).trim(), senha: String(r[1] || '').trim(), nome: String(r[2] || '').trim(),
      ativo: /^sim$/i.test(String(r[3] || '').trim()), projetos: String(r[6] || '').split(/\s+/).map(s => s.trim()).filter(Boolean)
    }));
  } catch (e) {
    console.error('externos', e);
    // planilha central fora do ar: usa a última lista conhecida (até 6 h); sem ela, nenhum externo entra
    try { const u = cache.get('EXT_ULTIMA'); lista = u ? JSON.parse(u) : []; } catch (e2) { lista = []; }
    return (_memo._externos = lista);
  }
  try { const j = JSON.stringify(lista); if (j.length < 95000) { cache.put('EXT_LISTA', j, EXT_CACHE_SEG); cache.put('EXT_ULTIMA', j, 21600); } } catch (e) { /* opcional */ }
  return (_memo._externos = lista);
}

function externoLinha_(login) {
  const alvo = normPortal_(login);
  return alvo ? externosLinhas_().find(e => normPortal_(e.login) === alvo) || null : null;
}

/** Motivo pelo qual o externo NÃO entra neste projeto ('' = entra). */
function motivoExternoBloqueado_(e) {
  if (!e) return 'não está na aba USUARIOS EXTERNOS';
  if (!e.ativo) return 'coluna ATIVO não está como SIM';
  const id = idProjeto_();
  if (!id) return 'o ID deste projeto não foi definido (constante ID_PROJETO)';
  if (e.projetos.indexOf(id) < 0) return 'este projeto não está na coluna PROJETOS LIBERADOS';
  try { if (portalLinha_(e.login)) return 'o mesmo login existe na aba LOGIN (vale o da LOGIN)'; } catch (err) { /* Portal fora do ar: segue */ }
  return '';
}

/** Ainda pode entrar? Usado a cada chamada para quem já está dentro (sessão). */
function externoAindaLiberado_(login) {
  return !!login && !motivoExternoBloqueado_(externoLinha_(login));
}

/** Cria (ou acha) o usuário daqui ligado ao externo. Perfil inicial: EXTERNO (só consulta). */
function usuarioExterno_(e) {
  const motivo = motivoExternoBloqueado_(e);
  if (motivo) throw new Error('Seu acesso externo não está liberado para este sistema. Procure o administrador do Portal.');
  const lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    delete _memo.USUARIOS;
    let u = table_('USUARIOS').find(x => x.ORIGEM_CADASTRO === ORIGEM_EXTERNO && normPortal_(x.LOGIN_PORTAL) === normPortal_(e.login)) || null;
    if (!u) {
      if (headers_('USUARIOS').indexOf('LOGIN_PORTAL') < 0) throw new Error('Falta a coluna LOGIN_PORTAL em USUARIOS: rode "1. Instalar / atualizar estrutura".');
      const loginAqui = table_('USUARIOS').some(x => normPortal_(x.LOGIN) === normPortal_(e.login)) ? 'ext-' + e.login.toLowerCase() : e.login.toLowerCase();
      u = {
        ID_USUARIO: newId_('USUARIOS'), LOGIN: loginAqui, NOME: nomeBonito_(e.nome || e.login), EMAIL: /@/.test(e.login) ? e.login.toLowerCase() : '',
        PERFIL: PERFIL_EXTERNO, ATIVO: 'SIM', TROCAR_SENHA: 'NAO', TENTATIVAS_FALHAS: 0, DATA_CADASTRO: new Date(),
        ORIGEM_CADASTRO: ORIGEM_EXTERNO, LOGIN_PORTAL: e.login
      };
      insert_('USUARIOS', u);
      audit_(null, 'USUARIOS', 'CRIAR', '', '', e.login + ' (externo, só consulta)', u.ID_USUARIO, '');
    }
    if (u.ATIVO !== 'SIM') throw new Error('Seu acesso a este sistema está inativo. Procure o administrador.');
    if (u.PERFIL === 'ADMIN') { update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, { PERFIL: PERFIL_EXTERNO }, null); u.PERFIL = PERFIL_EXTERNO; } // externo nunca é ADM
    return u;
  } finally { lock.releaseLock(); }
}

/** Login digitado de um externo: { u } | { erro } | null (não é externo). */
function loginExterno_(login, senha) {
  const e = externoLinha_(login);
  if (!e) return null;
  if (!/^[0-9a-f]{64}$/i.test(e.senha) || sha256Hex_(senha) !== e.senha.toLowerCase()) return { erro: 'Login ou senha inválidos.' };
  if (motivoExternoBloqueado_(e)) return { erro: 'Seu acesso externo não está liberado para este sistema. Procure o administrador do Portal.' };
  try { return { u: usuarioExterno_(e) }; } catch (err) { return { erro: err.message }; }
}

/**
 * Para rodar no editor: lista os externos e diz, para cada um, se entra neste projeto e por quê.
 * (Não mostra senhas.) Resultado no "Registro de execução".
 */
function listarExternos() {
  _memo = {};
  CacheService.getScriptCache().remove('EXT_LISTA');
  const l = externosLinhas_();
  const linhas = ['ID deste projeto: ' + (idProjeto_() || '(não definido)'), l.length + ' usuário(s) externo(s) na aba USUARIOS EXTERNOS:'];
  l.forEach(e => { const m = motivoExternoBloqueado_(e); linhas.push((m ? '✖ NÃO entra' : '✔ ENTRA (perfil inicial: só consulta)') + ' — ' + e.login + (e.nome ? ' (' + e.nome + ')' : '') + (m ? ': ' + m : '')); });
  if (!l.length) linhas.push('(nenhum — a aba não existe, está vazia ou a planilha central não abriu)');
  console.log(linhas.join('\n'));
  return linhas;
}

/* ---------- Tela "Hierarquia": todos do Portal + os cadastrados direto aqui ---------- */

function rotasPortal_() { return { usuariosHierarquia: apiUsuariosHierarquia_, portalDarAcesso: apiPortalDarAcesso_ }; }

/** Aba da hierarquia em que um perfil daqui (usuário cadastrado direto na plataforma) aparece. */
const NIVEL_DO_PERFIL = { ADMIN: 0, GERENTE_GERAL: 1, COORDENADOR: 2, LOJA: 7 };
const ROTULO_NIVEL_PADRAO = { 0: 'ADM', 1: 'DIRETORIA', 2: 'COORDENAÇÃO', 3: 'ESCRITÓRIO+ RH', 4: 'ESCRITÓRIO+', 5: 'JURÍDICO', 6: 'ESCRITÓRIO', 7: 'LOJA', 8: 'SEM ACESSO' };
const PERFIS_ABREM_CHAMADO = ['ADMIN', 'GERENTE_GERAL', 'COORDENADOR', 'LOJA', 'TECNICO']; // = TODOS em apiChamadoAbrir_

function apiUsuariosHierarquia_(u) {
  exigir_(u, GESTAO);
  const m = mapas_();
  const vinc = {};
  table_('USUARIO_LOJAS').filter(v => v.ATIVO === 'SIM').forEach(v => (vinc[v.ID_USUARIO] = vinc[v.ID_USUARIO] || []).push(m.loja[v.ID_LOJA] || v.ID_LOJA));
  const us = table_('USUARIOS').filter(x => !/^dup-/i.test(String(x.LOGIN)));
  const porLogin = {};
  us.forEach(x => { if (String(x.LOGIN_PORTAL || '').trim()) porLogin[normPortal_(x.LOGIN_PORTAL)] = x; });
  const resumoUsuario = x => ({ id: x.ID_USUARIO, perfil: x.PERFIL, ativo: x.ATIVO === 'SIM', ultimoAcesso: x.ULTIMO_ACESSO || '', lojas: vinc[x.ID_USUARIO] || [], nomeAqui: x.NOME });
  const r = { niveis: {}, portal: [], plataforma: [], erroPortal: '', podeDarAcesso: u.PERFIL === 'ADMIN', abrem: PERFIS_ABREM_CHAMADO, lojas: opcoesRef_(u, 'ID_LOJA') };
  let linhas = [];
  try { linhas = portalLinhas_(); } catch (e) { r.erroPortal = e.message; }
  linhas.forEach(l => {
    const nv = nivelPortal_(l.nivel);
    if (!r.niveis[nv]) r.niveis[nv] = l.rotulo || ROTULO_NIVEL_PADRAO[nv] || (nv === 999 ? 'SEM NÍVEL' : 'NÍVEL ' + nv);
    const x = porLogin[normPortal_(l.login)];
    const item = { login: l.login, nome: nomeBonito_(l.nome || l.login), nivel: nv };
    if (x) Object.assign(item, resumoUsuario(x), { situacao: x.ATIVO === 'SIM' ? 'ATIVO' : 'INATIVO' });
    else {
      const p = perfilDoPortal_(l);
      let motivo = '';
      if (p === 'LOJA' && !lojaDoPortal_(l)) motivo = 'Loja do Portal sem cadastro aqui';
      item.situacao = p && !motivo ? 'PREVISTO' : 'SEM_ACESSO';
      item.perfil = p && !motivo ? p : '';
      item.motivo = motivo;
    }
    r.portal.push(item);
  });
  // cadastrados direto na plataforma (técnicos, acessos próprios): os que não estão ligados a ninguém do Portal
  us.filter(x => !String(x.LOGIN_PORTAL || '').trim()).forEach(x => {
    const nv = x.PERFIL in NIVEL_DO_PERFIL ? NIVEL_DO_PERFIL[x.PERFIL] : 'TECNICO';
    r.plataforma.push(Object.assign({ login: x.LOGIN, email: x.EMAIL || '', nome: x.NOME, nivel: nv, origem: x.ORIGEM_CADASTRO || 'MANUAL', situacao: x.ATIVO === 'SIM' ? 'ATIVO' : 'INATIVO' }, resumoUsuario(x)));
  });
  Object.keys(NIVEL_DO_PERFIL).forEach(p => { const nv = NIVEL_DO_PERFIL[p]; if (!r.niveis[nv] && r.plataforma.some(x => x.nivel === nv)) r.niveis[nv] = ROTULO_NIVEL_PADRAO[nv]; });
  // usuários externos (aba USUARIOS EXTERNOS), com a etiqueta "externo"
  const porExt = {};
  us.filter(x => x.ORIGEM_CADASTRO === ORIGEM_EXTERNO).forEach(x => porExt[normPortal_(x.LOGIN_PORTAL)] = x);
  r.externos = externosLinhas_().map(e => {
    const x = porExt[normPortal_(e.login)], motivo = motivoExternoBloqueado_(e);
    const item = { login: e.login, nome: nomeBonito_(e.nome || e.login), nivel: 'EXTERNO', motivo: motivo };
    if (x) return Object.assign(item, resumoUsuario(x), { situacao: motivo ? 'INATIVO' : (x.ATIVO === 'SIM' ? 'ATIVO' : 'INATIVO') });
    return Object.assign(item, { situacao: motivo ? 'SEM_ACESSO' : 'PREVISTO', perfil: motivo ? '' : PERFIL_EXTERNO });
  });
  r.abrem = PERFIS_ABREM_CHAMADO;
  return r;
}

/** ADMIN dá acesso aqui a uma pessoa do Portal que não entra sozinha (ex.: alguém do escritório que vai abrir chamados). */
function apiPortalDarAcesso_(u, p) {
  exigir_(u, ['ADMIN']);
  const linha = portalLinha_(p.login);
  if (!linha) throw new Error('Usuário não encontrado no Portal.');
  const perfil = String(p.perfil || '');
  if (PERFIS.indexOf(perfil) < 0 || perfil === 'TECNICO') throw new Error('Escolha o perfil (técnicos são cadastrados direto na tela Usuários).');
  if (perfil === 'LOJA' && !findBy_('LOJAS', 'ID_LOJA', p.loja)) throw new Error('Escolha a loja.');
  if (table_('USUARIOS').some(x => normPortal_(x.LOGIN_PORTAL) === normPortal_(linha.login))) throw new Error('Esta pessoa já tem acesso: altere pelo cadastro dela.');
  const res = vincularPortal_(linha, { perfil: perfil, loja: p.loja });
  audit_(u, 'USUARIOS', 'DAR_ACESSO_PORTAL', 'PERFIL', '', perfil, res.u.ID_USUARIO, linha.login);
  return { ok: true, id: res.u.ID_USUARIO };
}

/* ---------- Entrada direta vinda do Portal (?token=) ---------- */

function chaveSSO_() {
  const k = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!k) throw new Error('a propriedade SSO_CHAVE não está configurada neste projeto');
  return k;
}

/** Confere o passe do Portal (mesma assinatura e validade); devolve o login do Portal ou null. */
function usuarioDoPasse_(token) {
  try {
    const partes = String(token).split('.');
    if (partes.length !== 2) return null;
    const esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], chaveSSO_()));
    if (esperada !== partes[1]) return null;
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.exp || Date.now() > d.exp) return null;
    return String(d.u);
  } catch (e) { return null; }
}

/** Chamado pelo doGet: troca o passe do Portal por uma sessão daqui. Devolve { token } ou { erro }. */
function entrarPeloPortal_(token) {
  try {
    _memo = {};
    chaveSSO_();
    const login = usuarioDoPasse_(token);
    if (!login) return { erro: 'O passe do Portal não confere ou já venceu. Entre com o seu login e senha do Portal.' };
    const linha = portalLinha_(login);
    let u;
    if (linha) u = usuarioDoPortal_(linha);
    else {
      const e = externoLinha_(login); // não está na LOGIN: pode ser um usuário externo
      if (!e) return { erro: 'O usuário "' + login + '" não foi encontrado no Portal.' };
      u = usuarioExterno_(e);
    }
    update_('USUARIOS', 'ID_USUARIO', u.ID_USUARIO, { TENTATIVAS_FALHAS: 0, BLOQUEADO_ATE: '', ULTIMO_ACESSO: new Date() }, null, true);
    audit_(u, 'AUTH', 'LOGIN_PORTAL', '', '', '', u.ID_USUARIO, 'Entrada direta pelo Portal');
    return { token: criarSessao_(u) };
  } catch (e) {
    return { erro: 'Entrada automática pelo Portal não funcionou: ' + e.message };
  }
}
