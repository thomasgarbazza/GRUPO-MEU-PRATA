/**
 * DASHBOARD DE VENDAS & MARGEM - MEU PRATA  |  Code.gs  (v2: cache + carga rápida)
 *
 * O que mudou em relação à versão anterior:
 *  1. Os dados são AGREGADOS por loja/setor/dia (menos linhas) e COMPACTADOS com dicionário
 *     (nomes de loja, mês etc. vão 1 vez só, as linhas levam apenas números) -> payload ~10x menor.
 *  2. O resultado fica em CACHE (CacheService, em blocos): abrir o dashboard deixa de reler
 *     a planilha inteira a cada acesso.
 *  3. getDadosDashboard_(desde) permite carga PARCIAL (só o mês atual, por exemplo) para a tela
 *     aparecer rápido, e a carga completa chega em seguida.
 *  4. getVersaoDashboard_() é uma consulta levíssima, usada pela atualização automática da tela
 *     para saber se há dado novo antes de baixar qualquer coisa. Se o cache tiver mais de 5 min,
 *     ela mesma refaz o cache (não depende do gatilho).
 *  5. Removido o que não era usado pela tela (getMetas e as listas brutas vendas2025/vendas2026).
 *  6. getInventarios_() lê a aba "INVENTARIO" (datas de inventário da aba "Margem de Sistema").
 *
 * COMO ATIVAR (uma vez):
 *  - Cole este arquivo no lugar do Code.gs antigo e o Index.html novo no lugar do antigo.
 *  - Rode manualmente  configurarGatilhoCache()  (cria a atualização do cache a cada 10 min).
 *  - No FINAL da função importarBaseExterna(), adicione:
 *        try { atualizarCacheDashboard(); } catch (e) { Logger.log(e); }
 *    (assim o cache é refeito assim que a importação termina)
 *  - Implantar > Gerenciar implantações > editar > Nova versão.
 */

// ============================================================
// CONFIGURAÇÕES
// ============================================================
// ID de implantação deste dashboard: o trecho do link publicado que fica entre /s/ e /exec, do jeito que está cadastrado no Portal de Links.
// É por ele que se sabe se um usuário EXTERNO pode entrar aqui (coluna G "PROJETOS LIBERADOS" da aba USUARIOS EXTERNOS da planilha central).
const ID_IMPLANTACAO = 'COLE_AQUI_O_ID_DA_IMPLANTACAO';

const CACHE_PREFIXO_VENDAS = 'dash2_vendas';
const CACHE_PREFIXO_2025 = 'dash2_2025';
const CACHE_TTL_VENDAS_S = 1800;      // 30 min (o gatilho/importação refaz antes disso)
const CACHE_TTL_2025_S = 21600;       // 6 h (máximo do CacheService); base 2025 quase não muda
const CACHE_TAM_BLOCO = 80000;        // caracteres por chave (limite do CacheService: 100 KB)
const CACHE_LOTE_CHAVES = 25;         // chaves por chamada putAll/getAll
const IDADE_MINIMA_RECALCULO_MS = 30000; // clique manual repetido reaproveita cache recém-gerado
const CACHE_REFRESH_MS = 5 * 60 * 1000;  // idade máxima do cache: getVersaoDashboard_() refaz sozinho se estiver mais velho que isso

// Registrar inventário pelo site (aba "Margem de Sistema") pede a SENHA DO PORTAL GRUPO MEU PRATA (a mesma da aba LOGIN do Portal).

const SETORES_PERMITIDOS = ["AÇOUGUE", "FLV", "PADARIA", "SECOS"];
const IDX_LOJA = 15;                  // Coluna P (Loja final)
const IDX_DESC = 11;                  // Coluna L (DIVISÃO / Setor)
const IDX_META_PADRAO = 16;           // Coluna Q (Meta diária)
const IDX_META_TOTAL_PADRAO = 17;     // Coluna R (Meta total do mês)
const MAX_COLUNAS_LEITURA = 18;       // lê só A..R (o resto da planilha não é usado)

// ============================================================
// WEB APP
// ============================================================

// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba a página por causa do ícone.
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
function conferirIcone(e) {
  exigirEditorOuGatilho_(e);
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

/** Renderiza a aplicação Web App unificada (Index.html). */
function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  template.urlWebApp = ScriptApp.getService().getUrl();
  // quem está olhando (vem do passe do Portal) e se é o painel da tela inicial; "<" escapado para não quebrar a tag <script>
  const sessao = sessaoPainel_(e);
  completarSessao_(sessao);                 // o que a pessoa pode ver, se é a dona das configurações e se precisa entrar com senha
  sessao.urlWebApp = template.urlWebApp;
  template.sessaoJson = JSON.stringify(sessao).replace(/</g, '\\u003c');

  const pagina = template.evaluate()
    .setTitle('Dashboard de Vendas & Margem - Meu Prata')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  definirIcone_(pagina);
  return pagina;
}

// ============================================================
// VISÃO DO PAINEL DA TELA INICIAL DO PORTAL (?painel=1&token=...)
// ============================================================
// O Portal abre este dashboard dentro de uma caixa da tela inicial. Se o passe (?token=) for válido e o usuário for uma loja
// (nome com "Meu Prata", "Rede Fruti" ou "Loja 24", ou seja, o número da loja no usuário), a tela mostra só os dados dessa loja; qualquer outra pessoa vê o geral.
// Precisa da MESMA propriedade SSO_CHAVE do Portal (Configurações do projeto → Propriedades do script).
// Sem a chave, ou com passe vencido/inválido, simplesmente aparece o geral (nunca dá erro).
function sessaoPainel_(e) {
  const p = (e && e.parameter) || {};
  const r = { painel: p.painel === '1' || p.painel === 'true', usuario: '', isLoja: false, diag: p.diag === '1', motivo: '', admin: false, adminConfigurado: false, token: '' };
  if (!p.token) { r.motivo = 'o Portal não enviou o passe (?token=) na URL'; return r; }
  let chave = '';
  try { chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE') || ''; } catch (err) {}
  if (!chave) { r.motivo = 'a propriedade SSO_CHAVE não está configurada neste projeto'; return r; }
  const d = lerTokenSSO_(p.token);
  if (!d) { r.motivo = 'passe inválido ou vencido (a SSO_CHAVE precisa ser igual à do Portal)'; return r; }
  aplicarUsuarioNaSessao_(r, d, p.token);
  return r;
}

// Preenche a sessão com o usuário do passe: loja?, administrador? (usado pelo passe do Portal e pelo login direto)
function aplicarUsuarioNaSessao_(r, d, token) {
  const quem = identificar_(d.u);
  if (quem.tipo === 'negado') {                    // desativado, sem este projeto liberado ou fora das duas abas: fica como "sem passe"
    r.negado = true; r.usuario = ''; r.token = ''; r.motivo = 'sem acesso: ' + quem.motivo;
    return r;
  }
  if (quem.tipo === 'externo') {                   // externo: só consulta, nunca administrador, nunca tratado como loja, sem lucro
    r.usuario = String(d.u); r.token = String(token); r.externo = true; r.nome = quem.nome || '';
    r.admin = false; r.adminConfigurado = true; r.motivoAdmin = 'usuário externo'; r.isLoja = false; r.motivo = 'ok';
    return r;
  }
  r.usuario = String(d.u);
  r.token = String(token);                         // volta para a página, que o reenvia ao salvar as metas (o servidor confere de novo)
  const v = verificarAdmin_(r.usuario);
  r.admin = v.admin;
  r.adminConfigurado = v.funciona;                   // false = não deu para consultar o cadastro do Portal (a aba mostra o motivo)
  r.motivoAdmin = v.motivo;
  // o usuário é o e-mail da loja ("LOJA24@EXEMPLO.COM"): vale só a parte antes do "@"; loja = começa com "loja" + número
  // (também aceita "Meu Prata 24" / "Rede Fruti 101" com o número no fim)
  const m = r.usuario.toLowerCase().split('@')[0].replace(/\s+/g, '');
  r.isLoja = /^loja[._-]*\d+/.test(m) || (/(meuprata|redefruti)/.test(m.replace(/[._-]+/g, '')) && /\d+$/.test(m));
  r.motivo = 'ok';
  return r;
}

// Completa a sessão para a tela: o que a pessoa vê (aba CONFIG DASHBOARD), se é a dona das configurações e se ainda precisa entrar
function completarSessao_(sessao) {
  try { sessao.ver = verParaSessao_(lerConfigDashboard_(), sessao); } catch (erroCfg) { sessao.ver = verParaSessao_(configPadrao_(), sessao); }
  sessao.dono = ehDonoConfig_(sessao.usuario);
  sessao.exigeLogin = !sessao.usuario;     // sem passe válido (aberto direto no site): a tela pede usuário e senha do Portal
  return sessao;
}

// ============================================================
// ENTRADA DIRETA NO SITE (usuário e senha do Portal Grupo Meu Prata)
// ============================================================
// Aberto pelo Portal, o passe (?token=) já identifica a pessoa. Aberto direto no endereço do dashboard, a tela pede o mesmo usuário e a
// mesma senha do Portal (aba LOGIN) e recebe um passe válido por 8 horas. Todos os dados só saem pela função api(), que confere o passe.
const DASH_VALIDADE_HORAS = 8;

function gerarTokenDash_(usuario) {
  const chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  const dados = JSON.stringify({ u: usuario, exp: Date.now() + DASH_VALIDADE_HORAS * 3600 * 1000 });
  const dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  const assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, chave));
  return dadosB64 + '.' + assinatura;
}

/** Tela de entrada: confere usuário e senha do Portal (5 erros = 15 min de bloqueio) e devolve o passe e a sessão. */
function entrarDashboard(usuario, senha) {
  const v = conferirSenhaPortal_(usuario, senha);
  if (!v.ok) return { ok: false, mensagem: v.mensagem };
  let token;
  try { token = gerarTokenDash_(v.usuario); } catch (e) { return { ok: false, mensagem: e.message }; }
  return { ok: true, token: token, sessao: sessaoDoToken(token) };
}

/** Devolve a sessão de um passe ainda válido (entrada guardada no aparelho); null se venceu ou é inválido. */
function sessaoDoToken(token) {
  const d = lerTokenSSO_(token);
  if (!d) return null;
  const r = { painel: false, usuario: '', isLoja: false, diag: false, motivo: '', admin: false, adminConfigurado: false, token: '' };
  aplicarUsuarioNaSessao_(r, d, token);
  if (r.negado) return null;
  return completarSessao_(r);
}

/**
 * Único ponto de entrada dos dados: confere o passe e chama a função pedida. As funções de leitura terminam em "_"
 * (não podem ser chamadas direto pelo navegador), então sem passe válido nada sai.
 */
function api(token, nome, args) {
  const passe = lerTokenSSO_(token);
  if (!passe) throw new Error('SESSAO_EXPIRADA');
  const quem = identificar_(passe.u);                       // reconfere a pessoa a cada chamada (memória de até 5 min)
  if (quem.tipo === 'negado') throw new Error('SESSAO_EXPIRADA');
  if (quem.tipo === 'externo' && nome === 'getMetasMargem') return { existe: false, linhas: [], ignoradas: [] };   // metas de margem não vão para externos
  const mapa = {
    getVersaoDashboard: getVersaoDashboard_, getDadosDashboard: getDadosDashboard_, getDadosLFL: getDadosLFL_,
    getMensagens: getMensagens_, getInventarios: getInventarios_, getMetasMargem: getMetasMargem_, getVendaHoje: getVendaHoje_, getPerfilHora: getPerfilHora_,
    getTicketMedio: getTicketMedio_, getPerfilTicket: getPerfilTicket_,
    getDiasVenda: getDiasVenda_, getVendaDia: getVendaDia_
  };
  if (!Object.prototype.hasOwnProperty.call(mapa, nome)) throw new Error('Função inválida: ' + nome);
  const resultado = mapa[nome].apply(null, Array.isArray(args) ? args : []);
  return quem.tipo === 'externo' ? semLucro_(nome, resultado) : resultado;
}

// ============================================================
// "ATUALIZAR TUDO" (botão do administrador): busca os relatórios no e-mail, refaz as metas e renova os dados de todos.
// A tela chama uma etapa por vez, para cada etapa ter o seu próprio limite de tempo no Apps Script.
// ============================================================
const PROP_ATUALIZACAO_GERAL = 'DASH_ATUALIZACAO_GERAL';  // carimbo: tela aberta que vê um número novo recarrega o histórico inteiro

function atualizarTudo(token, etapa) {
  const passe = lerTokenSSO_(token);
  if (!passe) throw new Error('SESSAO_EXPIRADA');
  const quem = identificar_(passe.u);
  if (quem.tipo === 'negado') throw new Error('SESSAO_EXPIRADA');
  if (quem.tipo !== 'padrao' || !(verificarAdmin_(passe.u).admin || ehDonoConfig_(passe.u))) throw new Error('Só o administrador pode usar o "Atualizar tudo".');

  const props = PropertiesService.getScriptProperties();
  console.log('atualizarTudo: etapa ' + etapa + ' pedida por ' + passe.u);

  if (etapa === 'vendas') {
    const antes = props.getProperty('IMP_ULTIMO_EMAIL');
    importarBaseExterna_(false);
    return { mensagem: props.getProperty('IMP_ULTIMO_EMAIL') !== antes ? 'relatório novo importado' : 'nenhum relatório novo no e-mail' };
  }
  if (etapa === 'metas') { comTravaDaBase_(preencherMetasUnicasCompleto_); return { mensagem: 'recalculada' }; }
  if (etapa === 'metatotal') { comTravaDaBase_(preencherMetasTotaisMes_); return { mensagem: 'recalculada' }; }
  if (etapa === 'hoje') { atualizarVendaHoje_(true); return { mensagem: 'e-mail conferido' }; }
  if (etapa === 'ticket') { atualizarTicketMedio_(true); return { mensagem: 'e-mail conferido' }; }
  if (etapa === 'telas') {
    props.setProperty(PROP_ATUALIZACAO_GERAL, String(Date.now()));   // vai junto com os dados refeitos logo abaixo
    try { CacheService.getScriptCache().removeAll(['vh_payload', 'tm_payload', 'vpd_dias']); } catch (e) {}
    atualizarCacheDashboard_();
    return { mensagem: 'dados renovados; as telas abertas se atualizam em até 2 minutos' };
  }
  throw new Error('Etapa inválida: ' + etapa);
}

/** Impede que duas rotinas mexam na BASE DE VENDA ao mesmo tempo (a importação usa a mesma trava). */
function comTravaDaBase_(rotina) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(120000)) throw new Error('A planilha está sendo atualizada por outra rotina. Tente de novo em alguns minutos.');
  try { SpreadsheetApp.flush(); rotina(); SpreadsheetApp.flush(); }
  finally { trava.releaseLock(); }
}

/** Externo: o LUCRO sai zerado do servidor (nem chega ao navegador). Faz cópia, para não mexer no que está em memória. */
function semLucro_(nome, r) {
  const colunas = { getDadosDashboard: [7], getDadosLFL: [6, 7], getVendaHoje: [4] }[nome];
  if (!colunas || !r || !r.linhas) return r;
  const copia = {};
  Object.keys(r).forEach(k => { copia[k] = r[k]; });
  copia.linhas = r.linhas.map(l => { const c = l.slice(); colunas.forEach(i => { c[i] = 0; }); return c; });
  return copia;
}

// ============================================================
// ADMINISTRADORES (quem pode editar as metas pelo dashboard)
// ============================================================
// É administrador quem, no cadastro de usuários do Portal (planilha "01. BASE LINKS - MEU PRATA", aba LOGIN),
// está com HIERARQUIA = 0 (ADM). O Portal manda o usuário no passe (?token=) e aqui se confere nessa aba.
// Opcional: a propriedade do script  ADMINS  (Configurações do projeto → Propriedades do script) libera usuários extras,
// separados por vírgula (ex.: fulano@empresa.com, ciclano) — serve de reserva se a consulta ao cadastro falhar.
const PLANILHA_PORTAL_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_CENTRAL';  // planilha do Portal (onde fica a aba LOGIN)
const ABA_LOGIN_PORTAL = 'LOGIN';
const CACHE_ADMIN_S = 600;   // a consulta ao cadastro fica guardada 10 min (mudou a hierarquia de alguém? vale em até 10 min)

function listaAdmins_() {
  let t = '';
  try { t = PropertiesService.getScriptProperties().getProperty('ADMINS') || ''; } catch (e) {}
  return t.split(/[,;\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
}

/** Devolve { admin, funciona, motivo }. funciona=false quando não foi possível consultar o cadastro do Portal. */
function verificarAdmin_(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  if (!u) return { admin: false, funciona: true, motivo: 'sem usuário' };
  const quem = identificar_(u);
  if (quem.tipo !== 'padrao') return { admin: false, funciona: true, motivo: 'usuário externo (ou sem acesso) nunca é administrador' };
  const local = u.split('@')[0];
  if (listaAdmins_().some(a => a === u || a === local)) return { admin: true, funciona: true, motivo: 'liberado pela propriedade ADMINS' };

  const chave = 'dash2_adm_' + u.slice(0, 80);
  try { const c = CacheService.getScriptCache().get(chave); if (c) return JSON.parse(c); } catch (e) {}

  let res;
  try {
    const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
    let aba = ss.getSheetByName(ABA_LOGIN_PORTAL);
    if (!aba) { const abas = ss.getSheets(); for (let i = 0; i < abas.length; i++) if (semAcento_(abas[i].getName()).trim() === 'LOGIN') { aba = abas[i]; break; } }
    if (!aba) throw new Error('aba LOGIN não encontrada');
    const valores = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), Math.min(Math.max(aba.getLastColumn(), 1), 12)).getValues();
    let linhaCab = -1, iUsu = -1, iHier = -1;
    for (let r = 0; r < Math.min(10, valores.length) && linhaCab < 0; r++) {
      const cab = valores[r].map(c => semAcento_(c).trim());
      const a = cab.findIndex(c => c === 'USUARIOS' || c === 'USUARIO' || c === 'LOGIN');
      const b = cab.findIndex(c => c === 'HIERARQUIA');
      if (a >= 0 && b >= 0) { linhaCab = r; iUsu = a; iHier = b; }
    }
    if (linhaCab < 0) throw new Error('colunas USUARIOS e HIERARQUIA não encontradas na aba LOGIN');
    let achou = false, admin = false;
    for (let i = linhaCab + 1; i < valores.length; i++) {
      if (String(valores[i][iUsu]).trim().toLowerCase() !== u) continue;
      achou = true;
      const h = valores[i][iHier];
      admin = String(h).trim() === '0' || semAcento_(h).trim() === 'ADM';
      break;
    }
    res = { admin: admin, funciona: true, motivo: achou ? (admin ? 'HIERARQUIA ADM no cadastro do Portal' : 'HIERARQUIA diferente de ADM no cadastro do Portal') : 'usuário não encontrado na aba LOGIN do Portal' };
    try { CacheService.getScriptCache().put(chave, JSON.stringify(res), CACHE_ADMIN_S); } catch (e) {}
  } catch (erro) {
    res = { admin: false, funciona: false, motivo: 'não foi possível consultar o cadastro de usuários do Portal (' + erro.message + ')' };
  }
  return res;
}
function ehAdmin_(usuario) { return verificarAdmin_(usuario).admin; }

// ---- Senha do Portal (aba LOGIN: A = usuário, B = senha em hash SHA-256, E = hierarquia; 8 = sem acesso) ----
function gerarHashSHA256_(texto) {
  if (!texto) return '';
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto.toString().trim(), Utilities.Charset.UTF_8);
  let txt = '';
  for (let i = 0; i < raw.length; i++) { let b = raw[i]; if (b < 0) b += 256; const s = b.toString(16); txt += s.length === 1 ? '0' + s : s; }
  return txt.toLowerCase();
}
function pareceHash_(valor) { return /^[0-9a-f]{64}$/i.test(valor); }
// Hash na célula: compara o hash da senha digitada (digitar o próprio hash não entra). Texto puro (senha antiga): compara o texto.
function senhaConfere_(digitada, salva) {
  const d = digitada ? digitada.toString().trim() : '', s = salva ? salva.toString().trim() : '';
  if (!d || !s) return false;
  if (pareceHash_(s)) return gerarHashSHA256_(d) === s.toLowerCase();
  return s === d;
}
/** Confere usuário + senha do Portal. 5 erros seguidos = 15 min de bloqueio. Devolve { ok, usuario, mensagem }. */
function conferirSenhaPortal_(usuario, senha) {
  const u = String(usuario || '').trim().toLowerCase();
  const incorreto = { ok: false, mensagem: 'Usuário ou senha incorretos.' };
  if (!u) return { ok: false, mensagem: 'Informe o usuário do Portal.' };
  if (!senha) return { ok: false, mensagem: 'Informe a senha do Portal.' };
  const cache = CacheService.getScriptCache(), chaveBloq = 'dash2_bloq_' + u.slice(0, 80);
  let erros = 0;
  try { erros = Number(cache.get(chaveBloq) || 0); } catch (e) {}
  if (erros >= 5) return { ok: false, mensagem: 'Muitas tentativas erradas. Tente de novo em 15 minutos.' };
  try {
    const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
    const aba = ss.getSheetByName(ABA_LOGIN_PORTAL);
    if (!aba) throw new Error('aba LOGIN não encontrada');
    const v = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), Math.min(Math.max(aba.getLastColumn(), 1), 12)).getValues();
    let linhaCab = -1, iUsu = -1, iSenha = -1, iHier = -1;
    for (let r = 0; r < Math.min(10, v.length) && linhaCab < 0; r++) {
      const cab = v[r].map(c => semAcento_(c).trim());
      const a = cab.findIndex(c => c === 'USUARIOS' || c === 'USUARIO' || c === 'LOGIN'), b = cab.findIndex(c => c === 'SENHA'), h = cab.findIndex(c => c === 'HIERARQUIA');
      if (a >= 0 && b >= 0) { linhaCab = r; iUsu = a; iSenha = b; iHier = h; }
    }
    if (linhaCab < 0) throw new Error('colunas USUARIOS e SENHA não encontradas na aba LOGIN');
    let linha = null;
    for (let i = linhaCab + 1; i < v.length; i++) { if (String(v[i][iUsu]).trim().toLowerCase() === u) { linha = v[i]; break; } }
    const errou = () => { try { cache.put(chaveBloq, String(erros + 1), 900); } catch (e) {} return incorreto; };
    if (!linha) {                                   // não está na aba LOGIN: procura em USUARIOS EXTERNOS (se existir nas duas, vale a LOGIN)
      let ext = null;
      try { ext = (lerExternos_(ss) || []).filter(x => x.login === u)[0] || null; } catch (e) { Logger.log('Externos não lidos: ' + e); }
      if (!ext || !pareceHash_(ext.hash) || gerarHashSHA256_(senha) !== ext.hash.toLowerCase()) return errou();
      const situacao = situacaoExterno_(ext);
      if (!situacao.ok || decisaoAcesso_(u) === 'N') return { ok: false, mensagem: 'Seu usuário não tem acesso a este dashboard.' };
      try { cache.remove(chaveBloq); cache.remove(CACHE_IDENT_CHAVE); } catch (e) {}
      return { ok: true, usuario: ext.usuario, externo: true, mensagem: '' };
    }
    if (!senhaConfere_(senha, linha[iSenha])) return errou();
    const decisao = decisaoAcesso_(u);
    if (decisao === 'N' && !ehLoginDeDono_(u)) return { ok: false, mensagem: 'Seu usuário não tem acesso a este dashboard.' };
    if (iHier >= 0 && String(linha[iHier]).trim() === '8' && decisao !== 'S') return { ok: false, mensagem: 'Seu usuário não tem acesso.' };
    try { cache.remove(chaveBloq); cache.remove(CACHE_IDENT_CHAVE); } catch (e) {}
    return { ok: true, usuario: String(linha[iUsu]).trim(), externo: false, mensagem: '' };
  } catch (erro) {
    return { ok: false, mensagem: 'Não foi possível conferir a senha no Portal (' + erro.message + ').' };
  }
}

/** Rode no editor: confere se o script consegue ler a aba LOGIN do Portal e mostra quem é ADM. */
function conferirAdmins(e) {
  exigirEditorOuGatilho_(e);
  const extras = listaAdmins_();
  Logger.log('Liberados pela propriedade ADMINS: ' + (extras.length ? extras.join(' | ') : '(ninguém)'));
  try {
    const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
    const aba = ss.getSheetByName(ABA_LOGIN_PORTAL);
    const v = aba.getDataRange().getValues();
    const cab = v[0].map(c => semAcento_(c).trim());
    const iU = cab.findIndex(c => c === 'USUARIOS' || c === 'USUARIO'), iH = cab.findIndex(c => c === 'HIERARQUIA');
    const adms = v.slice(1).filter(l => String(l[iH]).trim() === '0').map(l => l[iU]);
    Logger.log('Planilha do Portal lida com sucesso. Usuários com HIERARQUIA 0 (ADM): ' + adms.join(' | '));
  } catch (e) {
    Logger.log('NÃO consegui ler a aba LOGIN do Portal: ' + e.message + ' (a conta que publica o dashboard precisa ter acesso à planilha do Portal).');
  }
}

// ============================================================
// QUEM É A PESSOA: padrão (aba LOGIN) ou EXTERNO (aba USUARIOS EXTERNOS da planilha central)
// ============================================================
// Este projeto SÓ LÊ essas abas. Externos são criados no Portal de Links:
// A USUÁRIO · B SENHA (hash SHA-256) · C NOME · D ATIVO (SIM/NÃO) · E CRIADO EM · F CRIADO POR · G PROJETOS LIBERADOS (IDs separados por espaço).
const ABA_EXTERNOS = 'USUARIOS EXTERNOS';
const CACHE_IDENT_CHAVE = 'dash2_ident';
const CACHE_IDENT_S = 300;                 // 5 min: desativar a pessoa ou tirar o projeto dela vale em poucos minutos
const CACHE_IDENT_RESERVA_S = 21600;       // cópia de reserva (6 h), usada só se a planilha central estiver fora do ar
let IDENT_EXECUCAO_ = null;                // uma leitura por chamada ao servidor

function idsDesteProjeto_() {
  if (ID_IMPLANTACAO) return ID_IMPLANTACAO;
  try { const m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\//); return m ? m[1] : ''; } catch (e) { return ''; }
}
/** Linhas da aba USUARIOS EXTERNOS: [{ login, usuario, hash, nome, ativo, projetos }]. null = a aba não existe. */
function lerExternos_(ss) {
  const aba = ss.getSheetByName(ABA_EXTERNOS);
  if (!aba) return null;
  const v = aba.getDataRange().getValues();
  const lista = [];
  for (let i = 1; i < v.length; i++) {              // linha 1 = títulos
    const usuario = String(v[i][0] || '').trim();
    if (!usuario) continue;
    lista.push({ usuario: usuario, login: usuario.toLowerCase(), hash: String(v[i][1] || '').trim(), nome: String(v[i][2] || '').trim(),
                 ativo: semAcento_(v[i][3]) === 'SIM', projetos: String(v[i][6] || '').split(/[\s,;]+/).filter(Boolean) });
  }
  return lista;
}
function situacaoExterno_(x) {
  if (!x.ativo) return { ok: false, motivo: 'não está ATIVO = SIM' };
  const id = idsDesteProjeto_();
  if (!id || x.projetos.indexOf(id) < 0) return { ok: false, motivo: 'este dashboard não está em PROJETOS LIBERADOS' };
  return { ok: true, motivo: 'ativo e com este dashboard liberado' };
}
/** Logins da aba LOGIN (sem senhas): { usuario: true }. */
function lerLoginsPadrao_(ss) {
  let aba = ss.getSheetByName(ABA_LOGIN_PORTAL);
  if (!aba) { const abas = ss.getSheets(); for (let i = 0; i < abas.length; i++) if (semAcento_(abas[i].getName()) === 'LOGIN') { aba = abas[i]; break; } }
  if (!aba) throw new Error('aba LOGIN não encontrada');
  const v = aba.getDataRange().getValues();
  for (let r = 0; r < Math.min(10, v.length); r++) {
    const cab = v[r].map(semAcento_);
    const iU = cab.findIndex(c => c === 'USUARIOS' || c === 'USUARIO' || c === 'LOGIN');
    if (iU >= 0 && (cab.indexOf('SENHA') >= 0 || cab.indexOf('HIERARQUIA') >= 0)) {
      const mapa = {};
      const iH = cab.indexOf('HIERARQUIA');
      for (let i = r + 1; i < v.length; i++) { const u = String(v[i][iU] || '').trim().toLowerCase(); if (u) mapa[u] = { usuario: String(v[i][iU]).trim(), hier: iH >= 0 ? String(v[i][iH]).trim() : '' }; }
      return mapa;
    }
  }
  throw new Error('colunas da aba LOGIN não reconhecidas');
}
/** Tabela de identidade (sem hashes de senha), em memória por até 5 min. Devolve null se não deu para ler e não há reserva. */
function tabelaIdentidade_(forcar) {
  if (!forcar) {
    if (IDENT_EXECUCAO_) return IDENT_EXECUCAO_;
    try { const c = CacheService.getScriptCache().get(CACHE_IDENT_CHAVE); if (c) { IDENT_EXECUCAO_ = JSON.parse(c); return IDENT_EXECUCAO_; } } catch (e) {}
  }
  try {
    const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
    const t = { padrao: lerLoginsPadrao_(ss), externos: {}, nova: true };
    let externos = null;
    try { externos = lerExternos_(ss); } catch (e) { Logger.log('Aba ' + ABA_EXTERNOS + ' não lida: ' + e); }
    (externos || []).forEach(x => { const s = situacaoExterno_(x); t.externos[x.login] = { nome: x.nome, ok: s.ok, motivo: s.motivo }; });
    try {
      const soLogins = {}; Object.keys(t.padrao).forEach(k => { soLogins[k] = 1; });
      const texto = JSON.stringify({ padrao: soLogins, externos: t.externos });
      CacheService.getScriptCache().put(CACHE_IDENT_CHAVE, texto, CACHE_IDENT_S);
      CacheService.getScriptCache().put(CACHE_IDENT_CHAVE + '_reserva', texto, CACHE_IDENT_RESERVA_S);
    } catch (e) {}
    IDENT_EXECUCAO_ = t;
    return t;
  } catch (erro) {
    Logger.log('Planilha central de login indisponível: ' + erro);
    try { const r = CacheService.getScriptCache().get(CACHE_IDENT_CHAVE + '_reserva'); if (r) { IDENT_EXECUCAO_ = JSON.parse(r); return IDENT_EXECUCAO_; } } catch (e) {}
    return null;
  }
}
/**
 * Quem é este usuário (o nome vem SEMPRE do passe assinado ou da senha conferida, nunca de um campo enviado pelo navegador).
 * { tipo: 'padrao' } · { tipo: 'externo', nome } · { tipo: 'negado', motivo }.  A aba LOGIN tem prioridade.
 */
function identificar_(usuario) {
  const r = identificarCadastro_(usuario);
  if (r.tipo === 'negado') return r;
  const u = String(usuario || '').trim().toLowerCase();
  if (decisaoAcesso_(u) === 'N' && !(r.tipo === 'padrao' && ehLoginDeDono_(u))) return { tipo: 'negado', motivo: 'bloqueado em Painel do Portal › Quem pode acessar' };
  return r;
}
/** Situação da pessoa no cadastro (abas LOGIN e USUARIOS EXTERNOS), sem contar a decisão do dono. */
function identificarCadastro_(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  if (!u) return { tipo: 'negado', motivo: 'sem usuário' };
  const olhar = t => {
    if (Object.prototype.hasOwnProperty.call(t.padrao, u)) return { tipo: 'padrao' };
    if (Object.prototype.hasOwnProperty.call(t.externos, u)) { const x = t.externos[u]; return x.ok ? { tipo: 'externo', nome: x.nome } : { tipo: 'negado', motivo: x.motivo }; }
    return null;
  };
  let t = tabelaIdentidade_(false);
  if (!t) return { tipo: 'padrao', semConferencia: true };       // planilha central fora do ar e sem cópia de reserva: usuários padrão continuam
  let r = olhar(t);
  if (!r && !t.nova) {                                           // não achou na memória: confere de novo na planilha (no máximo 1x por minuto por usuário)
    const marca = 'dash2_ident_rel_' + u.slice(0, 80);
    let recente = false;
    try { recente = !!CacheService.getScriptCache().get(marca); CacheService.getScriptCache().put(marca, '1', 60); } catch (e) {}
    if (!recente) { t = tabelaIdentidade_(true) || t; r = olhar(t); }
  }
  if (r) return r;
  if (listaAdmins_().indexOf(u) >= 0) return { tipo: 'padrao' };        // reserva: liberado nominalmente na propriedade ADMINS
  return { tipo: 'negado', motivo: 'usuário não está na aba LOGIN nem em USUARIOS EXTERNOS' };
}

/** Rode no editor: lista os usuários externos e diz, para cada um, se entra neste dashboard e por quê. Não mostra senhas. */
function listarExternos(e) {
  exigirEditorOuGatilho_(e);
  Logger.log('ID deste projeto: ' + idsDesteProjeto_());
  const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
  const externos = lerExternos_(ss);
  if (externos === null) { Logger.log('A aba "' + ABA_EXTERNOS + '" não existe na planilha central. Só os usuários da aba LOGIN entram.'); return; }
  const padrao = lerLoginsPadrao_(ss);
  Logger.log(externos.length + ' usuário(s) externo(s):');
  externos.forEach(x => {
    let entra, motivo;
    if (padrao[x.login]) { entra = 'ENTRA COMO USUÁRIO PADRÃO'; motivo = 'o mesmo login existe na aba LOGIN (vale o da LOGIN)'; }
    else { const s = situacaoExterno_(x); entra = s.ok ? 'ENTRA (só consulta, sem lucro)' : 'NÃO ENTRA'; motivo = s.motivo; }
    if (!pareceHash_(x.hash)) motivo += ' · ATENÇÃO: a senha da coluna B não é um hash válido (não consegue entrar digitando a senha)';
    Logger.log(x.usuario + (x.nome ? ' (' + x.nome + ')' : '') + ' → ' + entra + ' · ' + motivo);
  });
}

// ============================================================
// QUEM PODE ACESSAR (aba "ACESSO DASHBOARD" desta planilha, editada só pelo dono na aba "Painel do Portal")
// ============================================================
// Só ficam gravadas as DECISÕES do dono: LIBERAR ou BLOQUEAR. Quem não está na aba segue o padrão do cadastro
// (aba LOGIN: entra; hierarquia 8 entra pelo Portal mas não com senha · externos: o que o Portal de Links liberar).
const ABA_ACESSO = 'ACESSO DASHBOARD';
const CACHE_ACESSO_CHAVE = 'dash2_acessos';
let ACESSOS_EXECUCAO_ = null;

function ehLoginDeDono_(u) { return DONOS_CONFIG.some(d => d === u || d.split('@')[0] === u); }
function lerAcessosDaAba_(aba) {
  const mapa = {};
  if (!aba || aba.getLastRow() < 2) return mapa;
  aba.getDataRange().getValues().slice(1).forEach(l => {
    const u = String(l[0] || '').trim().toLowerCase(), d = semAcento_(l[1]);
    if (u && (d === 'LIBERAR' || d === 'BLOQUEAR')) mapa[u] = { d: d === 'LIBERAR' ? 'S' : 'N', usuario: String(l[0]).trim(), em: l[2], por: l[3] };
  });
  return mapa;
}
/** { usuario: 'S' | 'N' }, em memória por até 5 min (salvar na tela limpa a memória e vale na hora). */
function lerAcessos_() {
  if (ACESSOS_EXECUCAO_) return ACESSOS_EXECUCAO_;
  try { const c = CacheService.getScriptCache().get(CACHE_ACESSO_CHAVE); if (c) { ACESSOS_EXECUCAO_ = JSON.parse(c); return ACESSOS_EXECUCAO_; } } catch (e) {}
  const mapa = {};
  try {
    const todos = lerAcessosDaAba_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_ACESSO));
    Object.keys(todos).forEach(u => { mapa[u] = todos[u].d; });
    try {
      CacheService.getScriptCache().put(CACHE_ACESSO_CHAVE, JSON.stringify(mapa), 300);
      CacheService.getScriptCache().put(CACHE_ACESSO_CHAVE + '_reserva', JSON.stringify(mapa), 21600);
    } catch (e) {}
  } catch (erro) {
    Logger.log('Não foi possível ler a aba ' + ABA_ACESSO + ': ' + erro);
    try { const r = CacheService.getScriptCache().get(CACHE_ACESSO_CHAVE + '_reserva'); if (r) return JSON.parse(r); } catch (e) {}
    return mapa;
  }
  ACESSOS_EXECUCAO_ = mapa;
  return mapa;
}
function decisaoAcesso_(u) { const m = lerAcessos_(); return Object.prototype.hasOwnProperty.call(m, u) ? m[u] : ''; }

/** Lista de pessoas das duas abas centrais com a situação de cada uma (sem senhas). */
function pessoasComAcesso_() {
  const ss = SpreadsheetApp.openById(PLANILHA_PORTAL_ID);
  const padrao = lerLoginsPadrao_(ss), decisoes = lerAcessos_(), lista = [];
  Object.keys(padrao).forEach(u => {
    const p = padrao[u], oito = p.hier === '8';
    lista.push({ login: u, usuario: p.usuario, tipo: 'padrao', hier: p.hier, nome: '', porPortal: true, porSenha: !oito, motivo: oito ? 'hierarquia 8 na aba LOGIN' : '', dono: ehLoginDeDono_(u), dec: decisoes[u] || '' });
  });
  let externos = [];
  try { externos = lerExternos_(ss) || []; } catch (e) { Logger.log('Externos não lidos: ' + e); }
  externos.forEach(x => {
    if (padrao[x.login]) return;                        // login nas duas abas: vale a LOGIN
    const s = situacaoExterno_(x);
    lista.push({ login: x.login, usuario: x.usuario, tipo: 'externo', hier: '', nome: x.nome, porPortal: s.ok, porSenha: s.ok, motivo: s.ok ? '' : s.motivo, dono: false, dec: decisoes[x.login] || '' });
  });
  return lista.sort((a, b) => a.login.localeCompare(b.login));
}
/** Para a tela "Quem pode acessar" (só o dono). */
function listarAcessosDashboard(token) {
  try {
    const s = lerTokenSSO_(token);
    if (!s) return { ok: false, mensagem: 'Sua sessão do Portal venceu. Abra o dashboard de novo pelo Portal.' };
    if (!ehDonoConfig_(s.u)) return { ok: false, mensagem: 'Só o dono das configurações pode ver os acessos.' };
    return { ok: true, pessoas: pessoasComAcesso_() };
  } catch (erro) { return { ok: false, mensagem: 'Erro ao listar os acessos: ' + erro.message }; }
}
/** Grava as decisões (só o dono). mudancas = { login: 'S' (liberar) | 'N' (bloquear) | '' (voltar ao padrão) }. */
function salvarAcessosDashboard(token, mudancas) {
  try {
    const s = lerTokenSSO_(token);
    if (!s) return { ok: false, mensagem: 'Sua sessão do Portal venceu. Abra o dashboard de novo pelo Portal e tente salvar outra vez.' };
    if (!ehDonoConfig_(s.u)) return { ok: false, mensagem: 'Só o dono das configurações pode gravar.' };
    const trava = LockService.getScriptLock();
    trava.waitLock(30000);
    try {
      const existentes = {};
      pessoasComAcesso_().forEach(p => { existentes[p.login] = p; });
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let aba = ss.getSheetByName(ABA_ACESSO);
      if (!aba) aba = ss.insertSheet(ABA_ACESSO);
      const atuais = lerAcessosDaAba_(aba);
      const agora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
      const feitas = [];
      Object.keys(mudancas || {}).forEach(chave => {
        const u = String(chave).trim().toLowerCase(), d = mudancas[chave], p = existentes[u];
        if (!p || (d !== 'S' && d !== 'N' && d !== '')) return;
        if (d === 'N' && p.dono) return;                                  // o dono não pode se bloquear
        if (d === 'S' && p.tipo === 'externo') return;                    // externo: quem libera é o Portal de Links
        if (d === '') { if (atuais[u]) { delete atuais[u]; feitas.push(u + ': padrão'); } return; }
        if (atuais[u] && atuais[u].d === d) return;
        atuais[u] = { d: d, usuario: p.usuario, em: agora, por: s.u };
        feitas.push(u + ': ' + (d === 'S' ? 'liberar' : 'bloquear'));
      });
      const seguro = t => { const x = String(t === null || t === undefined ? '' : t); return /^[=+\-@]/.test(x) ? "'" + x : x; };
      const tabela = [['USUÁRIO', 'ACESSO', 'ALTERADO EM', 'ALTERADO POR']];
      Object.keys(atuais).sort().forEach(u => { const a = atuais[u]; tabela.push([seguro(a.usuario), a.d === 'S' ? 'LIBERAR' : 'BLOQUEAR', a.em, seguro(a.por)]); });
      if (aba.getMaxRows() < tabela.length) aba.insertRowsAfter(aba.getMaxRows(), tabela.length - aba.getMaxRows());
      aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), 4).clearContent();
      aba.getRange(1, 1, tabela.length, 4).setNumberFormat('@');
      aba.getRange(1, 1, tabela.length, 4).setValues(tabela);
      try {
        let log = ss.getSheetByName('CONFIG DASHBOARD LOG');
        if (!log) { log = ss.insertSheet('CONFIG DASHBOARD LOG'); log.getRange(1, 1, 1, 3).setValues([['DATA/HORA', 'USUÁRIO', 'ALTERAÇÕES']]); }
        log.appendRow([agora, s.u, ('Quem pode acessar → ' + (feitas.join(' | ') || '(nenhuma mudança)')).slice(0, 4000)]);
      } catch (erroLog) { Logger.log('Log dos acessos: ' + erroLog); }
      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove(CACHE_ACESSO_CHAVE);
      CacheService.getScriptCache().remove(CACHE_ACESSO_CHAVE + '_reserva');
      ACESSOS_EXECUCAO_ = null;
      return { ok: true, mensagem: feitas.length ? feitas.length + ' alteração(ões) gravada(s). Já está valendo.' : 'Nada mudou.', pessoas: pessoasComAcesso_() };
    } finally { trava.releaseLock(); }
  } catch (erro) { return { ok: false, mensagem: 'Erro ao gravar: ' + erro.message }; }
}

// ============================================================
// TRAVA: funções que precisam aparecer no editor ou ser chamadas por gatilho, mas que o NAVEGADOR não pode disparar
// ============================================================
function exigirEditorOuGatilho_(e) {
  if (e && e.triggerUid) {      // gatilho: o número precisa ser de um gatilho que existe neste projeto (o navegador não conhece esse número)
    const existe = ScriptApp.getProjectTriggers().some(t => String(t.getUniqueId()) === String(e.triggerUid));
    if (existe) return;
  }
  let ativo = '', dono = '';
  try { ativo = Session.getActiveUser().getEmail() || ''; dono = Session.getEffectiveUser().getEmail() || ''; } catch (erro) {}
  if (ativo && ativo === dono) return;       // executada no editor
  throw new Error('Função restrita: só pode ser executada pelo editor do Apps Script ou pelo gatilho do projeto.');
}

// ============================================================
// PARÂMETROS DO QUE APARECE (tela inicial do Portal e telas completas) — só o dono configura
// ============================================================
// A aba "CONFIG DASHBOARD" da planilha guarda, para cada item, se ele aparece para LOJAS e para os DEMAIS usuários (SIM / NAO).
// "Lojas" = quem entra com login de loja e também quem o Portal não identificou (sem passe válido): na dúvida, esconde.
// Quem edita: só os usuários de DONOS_CONFIG, pela aba "Painel do Portal" do dashboard.
const DONOS_CONFIG = ['dono@exemplo.com'];
const CACHE_CFG_CHAVE = 'dash2_cfg_visao';
// [chave, grupo, rótulo, padrão para lojas, padrão para demais]
const ITENS_CONFIG = [
  ['painel_venda',    'Tela inicial do Portal', 'Venda Total', true, true],
  ['painel_margem',   'Tela inicial do Portal', 'Margem Geral', true, true],
  ['painel_meta',     'Tela inicial do Portal', 'Meta até a Data', true, true],
  ['painel_pctmeta',  'Tela inicial do Portal', '% Meta até a Data', true, true],
  ['painel_projecao', 'Tela inicial do Portal', 'Projeção do Mês', true, true],
  ['painel_lfl',      'Tela inicial do Portal', 'Like for Like do mês', true, true],
  ['painel_hoje',     'Tela inicial do Portal', 'Venda de hoje por seção e categoria (carrossel)', true, true],
  ['painel_hora',     'Tela inicial do Portal', 'Venda de hoje hora a hora (carrossel)', true, true],
  ['painel_clientes', 'Tela inicial do Portal', 'Clientes e ticket médio de hoje (carrossel)', true, true],
  ['painel_setores',  'Tela inicial do Portal', '% de cada setor (cartões)', true, true],
  ['painel_grafico',  'Tela inicial do Portal', 'Gráfico Evolução de Venda e Margem', true, true],
  ['loja_so_propria', 'Tela inicial do Portal', 'Loja vê só os dados da própria loja (desmarcado = vê o geral)', true, false],
  ['tela_venda',      'Telas completas do dashboard', 'Aba Venda Diária', true, true],
  ['tela_hoje',       'Telas completas do dashboard', 'Aba Venda Hoje', true, true],
  ['tela_lfl',        'Telas completas do dashboard', 'Aba Like for Like', true, true],
  ['tela_setores',    'Telas completas do dashboard', 'Aba Por Setor', true, true],
  ['tela_lojas',      'Telas completas do dashboard', 'Aba Por Loja', true, true],
  ['tela_margem',     'Telas completas do dashboard', 'Aba Margem de Sistema', true, true],
  ['tela_tabela',     'Telas completas do dashboard', 'Tabela por Encarregado, Setor e Loja (Venda Diária)', true, true],
  ['tela_equipe',     'Telas completas do dashboard', 'Liderança da loja (Venda Diária)', true, true],
  ['tela_inventario', 'Telas completas do dashboard', 'Botão Informar inventário (Margem de Sistema)', true, true],
  ['telas_loja_propria', 'Telas completas do dashboard', 'Loja vê só os dados da própria loja (desmarcado = vê todas as lojas)', false, false],
  ['portal_topo',     'Quando o dashboard é aberto pelo Portal', 'Mostrar a barra do topo do dashboard (Imprimir, Atualizar) — o Portal já tem a dele', false, false],
  ['portal_titulo',   'Quando o dashboard é aberto pelo Portal', 'Mostrar o título e a mensagem do topo', true, true]
];
const CFG_UNICOS = ['portal_topo', 'portal_titulo'];   // um só marcador (vale para lojas e demais)
const CFG_SO_LOJAS = ['loja_so_propria', 'telas_loja_propria'];   // itens que só fazem sentido para o grupo "Lojas"
function ehDonoConfig_(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  if (!u) return false;
  if (identificar_(u).tipo !== 'padrao') return false;     // externo com login parecido com o do dono não vira dono
  return DONOS_CONFIG.some(d => d === u || d.split('@')[0] === u);
}
function configPadrao_() {
  const cfg = {};
  ITENS_CONFIG.forEach(i => { cfg[i[0]] = { lojas: i[3], demais: i[4] }; });
  return cfg;
}
function ehSim_(v) {
  if (v === true) return true;
  return /^(SIM|S|1|TRUE|VERDADEIRO|X|MOSTRAR)$/.test(semAcento_(v));
}
function escreverConfig_(aba, cfg) {
  const t = [['ITEM (não mudar)', 'O QUE É', 'LOJAS', 'DEMAIS USUÁRIOS']];
  ITENS_CONFIG.forEach(i => t.push([i[0], i[1] + ' · ' + i[2], cfg[i[0]].lojas ? 'SIM' : 'NAO', cfg[i[0]].demais ? 'SIM' : 'NAO']));
  aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), 4).clearContent();
  aba.getRange(1, 1, t.length, 4).setValues(t);
}
/** Lê a aba CONFIG DASHBOARD (cria com os padrões se não existir). Fica em cache por 5 min; salvar a configuração limpa o cache. */
function lerConfigDashboard_() {
  try { const c = CacheService.getScriptCache().get(CACHE_CFG_CHAVE); if (c) return JSON.parse(c); } catch (e) {}
  const cfg = configPadrao_();
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let aba = ss.getSheetByName('CONFIG DASHBOARD');
    if (!aba) { aba = ss.insertSheet('CONFIG DASHBOARD'); escreverConfig_(aba, cfg); }
    else {
      aba.getDataRange().getValues().forEach(l => {
        const k = String(l[0]).trim();
        if (!cfg[k]) return;
        if (String(l[2]).trim() !== '') cfg[k].lojas = ehSim_(l[2]);
        if (String(l[3]).trim() !== '') cfg[k].demais = ehSim_(l[3]);
      });
    }
    try { CacheService.getScriptCache().put(CACHE_CFG_CHAVE, JSON.stringify(cfg), 300); } catch (e) {}
  } catch (erro) { Logger.log('Não foi possível ler CONFIG DASHBOARD: ' + erro); }
  return cfg;
}
/** O que ESTA pessoa vê: { chave: true/false }. */
function verParaSessao_(cfg, sessao) {
  const lojas = !!(sessao.externo || sessao.isLoja || !sessao.usuario);      // externo usa a coluna LOJAS do Painel do Portal (a mais restrita)
  const ver = {};
  ITENS_CONFIG.forEach(i => {
    const c = cfg[i[0]] || { lojas: i[3], demais: i[4] };
    ver[i[0]] = CFG_UNICOS.indexOf(i[0]) >= 0 ? c.lojas : (lojas ? c.lojas : (CFG_SO_LOJAS.indexOf(i[0]) >= 0 ? false : c.demais));
  });
  // LUCRO (R$): ninguém vê na tela inicial do Portal; nas telas completas só o administrador (HIERARQUIA ADM no Portal) — e a aba "Lucro" também é só dele
  ver.painel_lucro = false;
  ver.telas_lucro = !!sessao.admin;
  if (sessao.externo) {     // só consulta e sem lucro: sem margem (ela permite calcular o lucro), sem informar inventário e sem filtro de "própria loja"
    ['telas_lucro', 'painel_lucro', 'painel_margem', 'tela_margem', 'tela_inventario', 'loja_so_propria', 'telas_loja_propria'].forEach(k => { ver[k] = false; });
  }
  return ver;
}
function listaItensConfig_(cfg) {
  return ITENS_CONFIG.map(i => ({ chave: i[0], grupo: i[1], rotulo: i[2], lojas: cfg[i[0]].lojas, demais: cfg[i[0]].demais, soLojas: CFG_SO_LOJAS.indexOf(i[0]) >= 0, unico: CFG_UNICOS.indexOf(i[0]) >= 0 }));
}
/** Para a aba "Painel do Portal": devolve os itens e como estão configurados (só o dono). */
function getConfigDashboard(token) {
  try {
    const s = lerTokenSSO_(token);
    if (!s) return { ok: false, mensagem: 'Sua sessão do Portal venceu. Abra o dashboard de novo pelo Portal.' };
    if (!ehDonoConfig_(s.u)) return { ok: false, mensagem: 'Só o dono das configurações pode abrir esta aba.' };
    return { ok: true, itens: listaItensConfig_(lerConfigDashboard_()) };
  } catch (erro) { return { ok: false, mensagem: 'Erro ao ler a configuração: ' + erro.message }; }
}
/** Grava a configuração (só o dono). itens = { chave: { lojas: bool, demais: bool } }. */
function salvarConfigDashboard(token, itens) {
  try {
    const s = lerTokenSSO_(token);
    if (!s) return { ok: false, mensagem: 'Sua sessão do Portal venceu. Abra o dashboard de novo pelo Portal e tente salvar outra vez.' };
    if (!ehDonoConfig_(s.u)) return { ok: false, mensagem: 'Só o dono das configurações pode gravar.' };
    const trava = LockService.getScriptLock();
    trava.waitLock(30000);
    try {
      CacheService.getScriptCache().remove(CACHE_CFG_CHAVE);
      const antes = lerConfigDashboard_();
      const depois = configPadrao_();
      const mudancas = [];
      ITENS_CONFIG.forEach(i => {
        const k = i[0], n = (itens || {})[k];
        depois[k] = { lojas: n ? !!n.lojas : antes[k].lojas, demais: n ? !!n.demais : antes[k].demais };
        if (CFG_UNICOS.indexOf(k) >= 0) depois[k].demais = depois[k].lojas;
        if (depois[k].lojas !== antes[k].lojas) mudancas.push(i[2] + ' (lojas): ' + (antes[k].lojas ? 'SIM' : 'NAO') + ' → ' + (depois[k].lojas ? 'SIM' : 'NAO'));
        if (depois[k].demais !== antes[k].demais) mudancas.push(i[2] + ' (demais): ' + (antes[k].demais ? 'SIM' : 'NAO') + ' → ' + (depois[k].demais ? 'SIM' : 'NAO'));
      });
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let aba = ss.getSheetByName('CONFIG DASHBOARD');
      if (!aba) aba = ss.insertSheet('CONFIG DASHBOARD');
      escreverConfig_(aba, depois);
      try {
        let log = ss.getSheetByName('CONFIG DASHBOARD LOG');
        if (!log) { log = ss.insertSheet('CONFIG DASHBOARD LOG'); log.getRange(1, 1, 1, 3).setValues([['DATA/HORA', 'USUÁRIO', 'ALTERAÇÕES']]); }
        log.appendRow([Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'), s.u, mudancas.length ? mudancas.join(' | ').slice(0, 4000) : '(nenhuma mudança)']);
      } catch (erroLog) { Logger.log('Log da configuração: ' + erroLog); }
      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove(CACHE_CFG_CHAVE);
      return { ok: true, mensagem: mudancas.length ? mudancas.length + ' alteração(ões) gravada(s). Vale na próxima vez que a tela for aberta ou atualizada.' : 'Nada mudou.', itens: listaItensConfig_(depois) };
    } finally { trava.releaseLock(); }
  } catch (erro) { return { ok: false, mensagem: 'Erro ao gravar: ' + erro.message }; }
}

/** Confere assinatura e validade do passe do Portal; devolve { u, exp } ou null. (Igual ao dos outros portais.) */
function lerTokenSSO_(token) {
  try {
    const chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
    if (!chave) return null;
    const partes = String(token).split('.');
    if (partes.length !== 2) return null;
    const esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], chave));
    if (esperada !== partes[1]) return null;
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.exp || Date.now() > d.exp) return null;
    return d;
  } catch (erro) {
    return null;
  }
}

/**
 * Versão (carimbo de geração) dos dados em cache. Consulta barata usada pela
 * atualização automática: a tela só baixa dados se este número mudou.
 * Se o cache estiver ausente ou com mais de 5 min, refaz a partir da planilha.
 */
function getVersaoDashboard_() {
  const meta = cacheLerMeta_(CACHE_PREFIXO_VENDAS);
  if (meta && (Date.now() - meta.geradoEm) < CACHE_REFRESH_MS) return meta.geradoEm;

  // Cache ausente ou velho: refaz SEM depender do gatilho nem da importação. Com a trava, só um
  // acesso reconstrói; os demais reaproveitam o resultado recém-gerado.
  try {
    return obterPayloadVendas_(true, CACHE_REFRESH_MS).geradoEm;
  } catch (e) {
    console.warn('getVersaoDashboard_: falha ao atualizar o cache: ' + e.message);
    return meta ? meta.geradoEm : 0;
  }
}

/**
 * Dados da tela Venda Diária / Por Setor / Por Loja / Margem de Sistema.
 * @param {number} desde  yyyymmdd (ex.: 20260901) -> só linhas desta data em diante. 0 = tudo.
 * @param {boolean} forcar  true = ignora o cache (respeita idade mínima de 30 s).
 */
function getDadosDashboard_(desde, forcar) {
  try {
    const payload = obterPayloadVendas_(!!forcar, IDADE_MINIMA_RECALCULO_MS);
    return filtrarPayloadDesde_(payload, Number(desde) || 0);
  } catch (erro) {
    throw new Error("Erro ao ler dados da planilha: " + erro.message);
  }
}

/**
 * Dados da tela Like For Like (LFL): acumulado até ontem, 2026 x 2025.
 * Reaproveita o cache da base atual + cache da aba "2025".
 */
function getDadosLFL_(forcar) {
  try {
    const vendas = obterPayloadVendas_(!!forcar, IDADE_MINIMA_RECALCULO_MS);
    const atual = expandirAgregados_(vendas);
    const anterior = expandirAgregados_(obterPayload2025_(false));

    const ontem = new Date();
    ontem.setDate(ontem.getDate() - 1);
    const ontemNum = ontem.getFullYear() * 10000 + (ontem.getMonth() + 1) * 100 + ontem.getDate();
    const ontem2025Num = ontemNum - 10000;

    const mapaLFL = new Map();
    const somar = (lista, corteNum, campoVenda, campoLucro, campoMeta) => {
      lista.forEach(item => {
        if (item.dataNum > corteNum) return;
        const chave = item.loja + '|' + item.descricao + '|' + item.mes + '|' + item.diaSemana;
        let reg = mapaLFL.get(chave);
        if (!reg) {
          reg = { loja: item.loja, setor: item.descricao, mes: item.mes, diaSemana: item.diaSemana,
                  vendaAtual: 0, vendaAnterior: 0, lucroAtual: 0, lucroAnterior: 0, metaAnterior: 0 };
          mapaLFL.set(chave, reg);
        }
        reg[campoVenda] += item.venda;
        reg[campoLucro] += (item.lucro || 0);
        if (campoMeta) reg[campoMeta] += (item.meta || 0);   // meta diária de 2025 (colunas META da aba "2025")
      });
    };
    somar(atual, ontemNum, 'vendaAtual', 'lucroAtual');
    somar(anterior, ontem2025Num, 'vendaAnterior', 'lucroAnterior', 'metaAnterior');

    return compactarLFL_(Array.from(mapaLFL.values()), vendas.geradoEm);
  } catch (erro) {
    throw new Error("Erro ao ler dados de LFL da planilha: " + erro.message);
  }
}

/** Busca apenas as informações da 1ª Coluna (Coluna A) da aba "MENSAGENS". */
function getMensagens_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const abaMensagens = ss.getSheetByName("MENSAGENS");
    if (!abaMensagens) return [];

    const ultimaLinha = abaMensagens.getLastRow();
    if (ultimaLinha < 1) return [];

    const valores = abaMensagens.getRange(1, 1, ultimaLinha, 1).getValues();
    return valores
      .map(row => String(row[0] || "").trim())
      .filter(msg => msg !== "");
  } catch (erro) {
    throw new Error("Erro ao buscar mensagens: " + erro.message);
  }
}

// ============================================================
// INVENTÁRIOS (aba "Margem de Sistema")
// ============================================================

/** Maiúsculas, sem acento e sem espaços nas pontas. */
function semAcento_(t) {
  return String(t === null || t === undefined ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
}

/** Acha a aba de inventário: "INVENTARIO", "Inventário", "inventarios", "INVENTARIO 2026"... (sem diferenciar maiúscula/acento/espaço). */
function acharAbaInventario_(ss) {
  const abas = ss.getSheets();
  for (let i = 0; i < abas.length; i++) {
    if (semAcento_(abas[i].getName()).replace(/[^A-Z0-9]/g, '').indexOf('INVENTARIO') === 0) return abas[i];
  }
  return null;
}

/** Converte uma célula em yyyymmdd: Date, número serial do Excel/Sheets, "28/09/2026", "28/09/26", "28/09" (ano atual) ou "2026-09-28". 0 = inválida. */
function dataParaNum_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? 0 : v.getFullYear() * 10000 + (v.getMonth() + 1) * 100 + v.getDate();
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    }
    return 0;
  }
  const s = String(v === null || v === undefined ? '' : v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
  if (m) {
    const d = parseInt(m[1], 10), mes = parseInt(m[2], 10);
    let a = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
    if (a < 100) a += 2000;
    if (d >= 1 && d <= 31 && mes >= 1 && mes <= 12) return a * 10000 + mes * 100 + d;
  }
  return 0;
}

/** "Açougue", "flv", "MERCEARIA"... -> AÇOUGUE | FLV | PADARIA | SECOS (vazio se não reconhecer). */
function setorCanonico_(t) {
  const s = semAcento_(t);
  if (s.indexOf('ACOUGUE') >= 0) return 'AÇOUGUE';
  if (s.indexOf('FLV') >= 0 || s.indexOf('HORTI') >= 0) return 'FLV';
  if (s.indexOf('PADARIA') >= 0) return 'PADARIA';
  if (s.indexOf('SECOS') >= 0 || s.indexOf('MERCEARIA') >= 0) return 'SECOS';
  return '';
}

/**
 * Descobre onde ficam SETOR, DATA e (opcional) LOJA na aba de inventário. O cabeçalho pode estar em qualquer
 * uma das 10 primeiras linhas. Sem cabeçalho reconhecível: 1ª linha é cabeçalho; 2 colunas = SETOR|DATA;
 * 3 ou mais = LOJA|SETOR|DATA.
 */
function mapearCabecalhoInventario_(valores, colunas) {
  const achar = (cab, termos) => cab.findIndex(c => termos.some(t => c.indexOf(t) >= 0));
  for (let r = 0; r < Math.min(10, valores.length); r++) {
    const cab = valores[r].map(semAcento_);
    const s = achar(cab, ['SETOR', 'DIVISAO', 'DEPARTAMENTO', 'SECAO', 'GRUPO']);
    let d = achar(cab, ['DATA', 'DT ', 'DT_', 'DT.']);
    if (d < 0) d = cab.findIndex(c => c === 'DT');
    if (s >= 0 && d >= 0 && s !== d) {
      return { achou: true, linhaCab: r, iSetor: s, iData: d, iLoja: achar(cab, ['LOJA', 'FILIAL', 'UNIDADE', 'EMPRESA']), cab: cab };
    }
  }
  const cab0 = (valores[0] || []).map(semAcento_);
  return colunas >= 3
    ? { achou: false, linhaCab: 0, iLoja: 0, iSetor: 1, iData: 2, cab: cab0 }
    : { achou: false, linhaCab: 0, iLoja: -1, iSetor: 0, iData: 1, cab: cab0 };
}

/**
 * Datas dos inventários, para a aba "Margem de Sistema" (Padaria, FLV e Açougue contam do último
 * inventário até ontem). Lê a aba "INVENTARIO" da planilha:
 *    SETOR | DATA                  -> vale para todas as lojas
 *    LOJA | SETOR | DATA           -> vale só para aquela loja (tem prioridade sobre a linha geral)
 * O cabeçalho pode estar em qualquer das 10 primeiras linhas e ter nomes parecidos (DT, DEPARTAMENTO...).
 * Pode ir acrescentando linhas a cada inventário: vale sempre a data mais recente (até ontem).
 * LOJA aceita "1", "01", "Meu Prata 01", "101"; em branco / "TODAS" = todas as lojas.
 * SETOR aceita AÇOUGUE, FLV, PADARIA e SECOS (ou MERCEARIA).
 * Devolve também um diagnóstico (aba lida, cabeçalho, linhas lidas/ignoradas) para a tela mostrar o que deu errado.
 */
function getInventarios_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const aba = acharAbaInventario_(ss);
    if (!aba) return { existe: false, linhas: [], abas: ss.getSheets().map(s => s.getName()), exigeSenha: true };

    const ultimaLinha = aba.getLastRow();
    const colunas = Math.min(aba.getLastColumn(), 12);
    const resultado = { existe: true, aba: aba.getName(), linhas: [], ignoradas: [], cabecalho: [], exigeSenha: true };
    if (ultimaLinha < 2 || colunas < 2) return resultado;

    const valores = aba.getRange(1, 1, ultimaLinha, colunas).getValues();
    const mapa = mapearCabecalhoInventario_(valores, colunas);
    const linhaCab = mapa.linhaCab, iLoja = mapa.iLoja, iSetor = mapa.iSetor, iData = mapa.iData;
    resultado.cabecalho = mapa.cab;

    const setorCanonico = setorCanonico_;
    const anotar = (linha, motivo, texto) => { if (resultado.ignoradas.length < 8) resultado.ignoradas.push({ linha: linha, motivo: motivo, texto: String(texto) }); };

    for (let i = linhaCab + 1; i < valores.length; i++) {
      const l = valores[i];
      const brutoSetor = l[iSetor], brutoData = l[iData];
      if ((brutoSetor === '' || brutoSetor === null) && (brutoData === '' || brutoData === null)) continue; // linha vazia
      const setor = setorCanonico(brutoSetor);
      if (!setor) { anotar(i + 1, 'setor não reconhecido', brutoSetor); continue; }
      const dn = dataParaNum_(brutoData);
      if (!dn) { anotar(i + 1, 'data inválida', brutoData); continue; }
      let loja = null;
      if (iLoja >= 0) {
        const m = String(l[iLoja] === null || l[iLoja] === undefined ? '' : l[iLoja]).match(/\d+/);
        loja = m ? parseInt(m[0], 10) : null;
      }
      resultado.linhas.push({ loja: loja, setor: setor, dataNum: dn });
    }
    return resultado;
  } catch (erro) {
    throw new Error("Erro ao ler a aba INVENTARIO: " + erro.message);
  }
}

/**
 * Registra inventário(s) pelo site: ACRESCENTA linhas na aba INVENTARIO (nunca apaga nem altera as antigas,
 * então a aba vira o histórico). Cada linha leva também o dia/hora do registro.
 * @param {string[]} setores  AÇOUGUE / FLV / PADARIA (um ou mais)
 * @param {number|string|null} loja  número da loja; vazio/null = todas as lojas
 * @param {number} dataNum  yyyymmdd (não pode ser futura)
 * @param {string} senha  senha do Portal Grupo Meu Prata de quem está registrando (aba LOGIN do Portal)
 * @param {string} token  passe do Portal (quando o dashboard foi aberto por ele): a senha é conferida para o usuário do passe
 * @param {string} usuarioDigitado  usuário do Portal, usado só quando não há passe (dashboard aberto fora do Portal)
 */
function salvarInventario(setores, loja, dataNum, senha, token, usuarioDigitado) {
  try {
    const sessaoInv = token ? lerTokenSSO_(token) : null;
    const soConsulta = { ok: false, mensagem: 'Seu acesso é só de consulta: não é possível registrar inventário.' };
    if (sessaoInv && identificar_(sessaoInv.u).tipo !== 'padrao') return soConsulta;
    const usuarioInv = sessaoInv ? String(sessaoInv.u) : String(usuarioDigitado || '').trim();
    const confere = conferirSenhaPortal_(usuarioInv, senha);
    if (!confere.ok) return { ok: false, mensagem: confere.mensagem };
    if (confere.externo) return soConsulta;

    const lista = [];
    (setores || []).forEach(s => { const c = setorCanonico_(s); if (c && c !== 'SECOS' && lista.indexOf(c) < 0) lista.push(c); });
    if (!lista.length) return { ok: false, mensagem: 'Escolha ao menos um setor (Açougue, FLV ou Padaria).' };

    const dn = Number(dataNum) || 0;
    const ano = Math.floor(dn / 10000), mes = Math.floor(dn / 100) % 100, dia = dn % 100;
    const data = new Date(ano, mes - 1, dia);
    if (!dn || data.getFullYear() !== ano || data.getMonth() !== mes - 1 || data.getDate() !== dia || ano < 2020) return { ok: false, mensagem: 'Data inválida.' };
    const hoje = new Date();
    if (dn > hoje.getFullYear() * 10000 + (hoje.getMonth() + 1) * 100 + hoje.getDate()) return { ok: false, mensagem: 'A data do inventário não pode ser futura.' };

    let lojaNum = null;
    if (loja !== null && loja !== undefined && String(loja).trim() !== '') {
      lojaNum = parseInt(String(loja).replace(/\D/g, ''), 10);
      if (isNaN(lojaNum)) return { ok: false, mensagem: 'Loja inválida.' };
    }

    const trava = LockService.getScriptLock();
    trava.waitLock(30000);
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let aba = acharAbaInventario_(ss);
      if (!aba) aba = ss.insertSheet('INVENTARIO');
      if (aba.getLastRow() === 0) aba.getRange(1, 1, 1, 2).setValues([['SETOR', 'DATA']]);

      const colunasLidas = Math.min(Math.max(aba.getLastColumn(), 2), 12);
      const valores = aba.getRange(1, 1, aba.getLastRow(), colunasLidas).getValues();
      const m = mapearCabecalhoInventario_(valores, colunasLidas);
      let iLoja = m.iLoja, iReg = m.cab.findIndex(c => c.indexOf('REGISTRADO') >= 0);
      let proxima = aba.getLastColumn();
      // acrescenta (uma vez) as colunas LOJA e REGISTRADO EM no cabeçalho, se ainda não existirem
      if (lojaNum !== null && iLoja < 0) { iLoja = proxima++; aba.getRange(m.linhaCab + 1, iLoja + 1).setValue('LOJA'); }
      if (iReg < 0) { iReg = proxima++; aba.getRange(m.linhaCab + 1, iReg + 1).setValue('REGISTRADO EM'); }

      // não grava duas vezes o mesmo setor + loja + data
      const jaTem = {};
      for (let i = m.linhaCab + 1; i < valores.length; i++) {
        const l = valores[i];
        const s = setorCanonico_(l[m.iSetor]), d = dataParaNum_(l[m.iData]);
        let lj = null;
        if (m.iLoja >= 0) { const mm = String(l[m.iLoja] === null || l[m.iLoja] === undefined ? '' : l[m.iLoja]).match(/\d+/); lj = mm ? parseInt(mm[0], 10) : null; }
        if (s && d) jaTem[s + '|' + lj + '|' + d] = true;
      }

      const largura = Math.max(m.iSetor, m.iData, iLoja, iReg) + 1;
      const carimbo = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') + ' · ' + confere.usuario;   // quando e QUEM registrou
      let gravados = 0, repetidos = 0;
      lista.forEach(setor => {
        if (jaTem[setor + '|' + lojaNum + '|' + dn]) { repetidos++; return; }
        const linha = [];
        for (let k = 0; k < largura; k++) linha.push('');
        linha[m.iSetor] = setor;
        linha[m.iData] = data;
        if (iLoja >= 0 && lojaNum !== null) linha[iLoja] = lojaNum;
        linha[iReg] = carimbo;
        const alvo = aba.getLastRow() + 1;
        aba.getRange(alvo, 1, 1, largura).setValues([linha]);
        aba.getRange(alvo, m.iData + 1).setNumberFormat('dd/MM/yyyy');
        gravados++;
      });
      SpreadsheetApp.flush();

      if (!gravados) return { ok: true, gravados: 0, repetidos: repetidos, mensagem: 'Esse inventário já estava registrado.' };
      return { ok: true, gravados: gravados, repetidos: repetidos, mensagem: gravados + ' inventário(s) registrado(s) na aba ' + aba.getName() + '.' };
    } finally {
      trava.releaseLock();
    }
  } catch (erro) {
    return { ok: false, mensagem: 'Erro ao gravar na planilha: ' + erro.message };
  }
}

/** Rode no editor (escolha conferirInventario > Executar) para ver, no Log, o que foi lido da aba INVENTARIO. */
function conferirInventario(e) {
  exigirEditorOuGatilho_(e);
  const r = getInventarios_();
  if (!r.existe) {
    Logger.log('Aba de inventário NÃO encontrada. Abas desta planilha: ' + (r.abas || []).join(' | '));
    return;
  }
  Logger.log('Aba lida: "' + r.aba + '" | cabeçalho: ' + r.cabecalho.join(' | '));
  Logger.log('Linhas válidas: ' + r.linhas.length);
  r.linhas.forEach(l => Logger.log('  ' + l.setor + ' | loja ' + (l.loja === null ? 'todas' : l.loja) + ' | ' + l.dataNum));
  if (r.ignoradas.length) {
    Logger.log('Linhas IGNORADAS:');
    r.ignoradas.forEach(i => Logger.log('  linha ' + i.linha + ': ' + i.motivo + ' ("' + i.texto + '")'));
  }
}

// ============================================================
// META DE MARGEM (cor verde/vermelha da aba "Margem de Sistema")
// ============================================================

/** Acha a aba "META MARGEM" (sem diferenciar maiúscula/acento/espaço). Não confunde com a aba "META" de vendas. */
function acharAbaMetaMargem_(ss) {
  const abas = ss.getSheets();
  for (let i = 0; i < abas.length; i++) {
    if (semAcento_(abas[i].getName()).replace(/[^A-Z0-9]/g, '').indexOf('METAMARGEM') === 0) return abas[i];
  }
  return null;
}

/** "23", "23,5", "23.5", "31,99%" ou número -> número (NaN se vazio/inválido). */
function numeroMeta_(v) {
  if (typeof v === 'number') return v;
  const s = String(v === null || v === undefined ? '' : v).replace('%', '').trim().replace(',', '.');
  return s === '' ? NaN : parseFloat(s);
}

/**
 * Tabela inicial da aba META MARGEM (a partir daqui você edita direto na planilha):
 *   SECOS 23 para todas as lojas · AÇOUGUE 32 para todas
 *   PADARIA 52 nas lojas 1, 3, 4, 5 e 14 e 35 nas demais
 *   FLV por grupo: A = 38 (1,7,8,12,14,16,18,22,23,25) · B = 36 (2,3,4,5,15,17,20) · C = 35 (6,9,10,11,19,21,24)
 *   (FLV nas lojas fora dessa lista, como 101 e 102, fica sem meta e compara com a média do setor)
 */
function metasMargemIniciais_() {
  const t = [['SETOR', 'LOJA', 'VERDE A PARTIR DE (%)'], ['SECOS', '', 23], ['AÇOUGUE', '', 32], ['PADARIA', '', 35],
             ['SECOS', 'GERAL', 23], ['AÇOUGUE', 'GERAL', 32], ['PADARIA', 'GERAL', 35], ['SEM COR ABAIXO DE', '', 15]];
  [1, 3, 4, 5, 14].forEach(l => t.push(['PADARIA', l, 52]));
  const flv = { 38: [1, 7, 8, 12, 14, 16, 18, 22, 23, 25], 36: [2, 3, 4, 5, 15, 17, 20], 35: [6, 9, 10, 11, 19, 21, 24] };
  [38, 36, 35].forEach(v => flv[v].forEach(l => t.push(['FLV', l, v])));
  return t;
}

/**
 * Margem mínima para a célula ficar VERDE, por setor (e, se quiser, por loja), lida da aba "META MARGEM":
 *    SETOR | LOJA | VERDE A PARTIR DE (%)
 *    SECOS |      | 23            -> todas as lojas
 *    FLV   | 3    | 30            -> só a loja 3 (tem prioridade sobre a linha geral do setor)
 *    FLV   | GERAL| 36            -> meta do quadro "Geral período" do setor (a margem do setor inteiro); sem linha, o quadro fica sem cor
 *    SEM COR ABAIXO DE |  | 15     -> margem abaixo desse valor fica SEM cor de fundo (nem verde nem vermelho). Sem a linha, vale 15.
 * Margem >= valor = verde; abaixo = vermelho (ex.: 32 -> até 31,99 vermelho, de 32 em diante verde).
 * Setor sem valor (ou sem linha) fica comparando com o "Geral período" do próprio setor.
 * Se a aba não existir, ela é criada já com a tabela inicial (ver metasMargemIniciais_).
 */
function getMetasMargem_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let aba = acharAbaMetaMargem_(ss);
    let criada = false;
    if (!aba) {
      aba = ss.insertSheet('META MARGEM');
      const tabela = metasMargemIniciais_();
      aba.getRange(1, 1, tabela.length, 3).setValues(tabela);
      criada = true;
    }
    const resultado = { existe: true, criada: criada, aba: aba.getName(), linhas: [], ignoradas: [] };
    const ultimaLinha = aba.getLastRow(), colunas = Math.min(aba.getLastColumn(), 8);
    if (ultimaLinha < 2 || colunas < 2) return resultado;

    const valores = aba.getRange(1, 1, ultimaLinha, colunas).getValues();
    let linhaCab = 0, iSetor = 0, iLoja = -1, iVal = colunas >= 3 ? 2 : 1;
    for (let r = 0; r < Math.min(10, valores.length); r++) {
      const cab = valores[r].map(semAcento_);
      const s = cab.findIndex(c => c.indexOf('SETOR') >= 0 || c.indexOf('DIVISAO') >= 0 || c.indexOf('DEPARTAMENTO') >= 0);
      if (s < 0) continue;
      linhaCab = r; iSetor = s;
      iLoja = cab.findIndex(c => c.indexOf('LOJA') >= 0 || c.indexOf('FILIAL') >= 0);
      const v = cab.findIndex(c => c.indexOf('VERDE') >= 0 || c.indexOf('MINIM') >= 0 || c.indexOf('META') >= 0 || c.indexOf('VALOR') >= 0 || c.indexOf('%') >= 0);
      if (v >= 0 && v !== s) iVal = v;
      else { iVal = -1; for (let k = cab.length - 1; k > s; k--) { if (k !== iLoja) { iVal = k; break; } } }
      break;
    }
    if (iVal < 0) return resultado;

    for (let i = linhaCab + 1; i < valores.length; i++) {
      const l = valores[i];
      const brutoSetor = l[iSetor], brutoVal = l[iVal];
      if ((brutoSetor === '' || brutoSetor === null) && (brutoVal === '' || brutoVal === null)) continue;
      // linha especial: "SEM COR ABAIXO DE | | 15" (margem abaixo disso não recebe cor de fundo)
      if (semAcento_(brutoSetor).replace(/[^A-Z]/g, '').indexOf('SEMCOR') === 0) {
        const lim = numeroMeta_(brutoVal);
        if (!isNaN(lim)) resultado.semCorAbaixo = lim;
        continue;
      }
      const setor = setorCanonico_(brutoSetor);
      if (!setor) { if (resultado.ignoradas.length < 5) resultado.ignoradas.push({ linha: i + 1, motivo: 'setor não reconhecido', texto: String(brutoSetor) }); continue; }
      if (brutoVal === '' || brutoVal === null || brutoVal === undefined) continue; // setor sem valor: segue comparando com o geral
      const min = numeroMeta_(brutoVal);
      if (isNaN(min)) { if (resultado.ignoradas.length < 5) resultado.ignoradas.push({ linha: i + 1, motivo: 'valor inválido', texto: String(brutoVal) }); continue; }
      let loja = null, geral = false;
      if (iLoja >= 0) {
        const txtLoja = String(l[iLoja] === null || l[iLoja] === undefined ? '' : l[iLoja]);
        geral = /GERAL|TOTAL/.test(semAcento_(txtLoja));          // "GERAL" na coluna LOJA = meta do quadro "Geral período" do setor
        const m = txtLoja.match(/\d+/); loja = (!geral && m) ? parseInt(m[0], 10) : null;
      }
      resultado.linhas.push({ setor: setor, loja: loja, geral: geral, min: min });
    }
    return resultado;
  } catch (erro) {
    throw new Error("Erro ao ler a aba META MARGEM: " + erro.message);
  }
}

/**
 * Grava as metas de margem na aba META MARGEM (chamada pela aba "Metas de Margem" do dashboard, só para administradores).
 * @param {string} token  passe do Portal (SESSAO_PAINEL.token): o servidor confere assinatura, validade e se o usuário é admin
 * @param {{semCor:(number|null), linhas:Array<{setor:string, loja:(number|null), geral:boolean, min:number}>}} dados
 * Reescreve as colunas A:C da aba (SETOR | LOJA | VERDE A PARTIR DE) e guarda o que mudou na aba "META MARGEM LOG".
 */
function salvarMetasMargem(token, dados) {
  try {
    const sessao = lerTokenSSO_(token);
    if (!sessao) return { ok: false, mensagem: 'Sua sessão do Portal venceu. Abra o dashboard de novo pelo Portal e tente salvar outra vez.' };
    if (!ehAdmin_(sessao.u)) return { ok: false, mensagem: 'O usuário "' + sessao.u + '" não é administrador (HIERARQUIA ADM no cadastro do Portal).' };

    dados = dados || {};
    const ordemSetor = ['SECOS', 'AÇOUGUE', 'FLV', 'PADARIA'];
    const mapa = {};   // chave -> { setor, loja, geral, min }
    (dados.linhas || []).forEach(l => {
      const setor = setorCanonico_(l && l.setor);
      const min = Number(l && l.min);
      if (!setor || !isFinite(min) || min < 0 || min > 100) return;
      const geral = !!(l && l.geral);
      let loja = null;
      if (!geral && l.loja !== null && l.loja !== undefined && String(l.loja) !== '') { loja = parseInt(l.loja, 10); if (isNaN(loja)) return; }
      mapa[setor + '|' + (geral ? 'G' : (loja === null ? '' : loja))] = { setor: setor, loja: loja, geral: geral, min: min };
    });
    const novas = Object.keys(mapa).map(k => mapa[k]);
    if (novas.length > 600) return { ok: false, mensagem: 'Linhas demais para gravar.' };
    novas.sort((a, b) => {
      const sa = ordemSetor.indexOf(a.setor), sb = ordemSetor.indexOf(b.setor);
      if (sa !== sb) return sa - sb;
      const ra = a.geral ? 1 : (a.loja === null ? 0 : 2), rb = b.geral ? 1 : (b.loja === null ? 0 : 2);
      return ra !== rb ? ra - rb : (a.loja || 0) - (b.loja || 0);
    });
    let semCor = null;
    if (dados.semCor !== null && dados.semCor !== undefined && String(dados.semCor) !== '') {
      semCor = Number(dados.semCor);
      if (!isFinite(semCor) || semCor < 0 || semCor > 100) return { ok: false, mensagem: 'O limite "sem cor abaixo de" precisa estar entre 0 e 100.' };
    }

    const trava = LockService.getScriptLock();
    trava.waitLock(30000);
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const antes = getMetasMargem_();                 // (cria a aba com a tabela inicial se ainda não existir)
      const aba = acharAbaMetaMargem_(ss);
      const rotulo = l => l.setor + ' ' + (l.geral ? 'geral' : (l.loja === null ? 'todas as lojas' : 'loja ' + l.loja));
      const valAntes = {}, valDepois = {};
      (antes.linhas || []).forEach(l => { valAntes[rotulo(l)] = l.min; });
      novas.forEach(l => { valDepois[rotulo(l)] = l.min; });
      const mudancas = [];
      Object.keys(valDepois).forEach(k => { if (valAntes[k] === undefined) mudancas.push(k + ': novo ' + valDepois[k]); else if (valAntes[k] !== valDepois[k]) mudancas.push(k + ': ' + valAntes[k] + ' → ' + valDepois[k]); });
      Object.keys(valAntes).forEach(k => { if (valDepois[k] === undefined) mudancas.push(k + ': removido (era ' + valAntes[k] + ')'); });
      const lim0 = (antes.semCorAbaixo === undefined || antes.semCorAbaixo === null) ? null : antes.semCorAbaixo;
      if (lim0 !== semCor) mudancas.push('sem cor abaixo de: ' + (lim0 === null ? 'padrão' : lim0) + ' → ' + (semCor === null ? 'padrão' : semCor));

      const tabela = [['SETOR', 'LOJA', 'VERDE A PARTIR DE (%)']];
      novas.forEach(l => tabela.push([l.setor, l.geral ? 'GERAL' : (l.loja === null ? '' : l.loja), l.min]));
      if (semCor !== null) tabela.push(['SEM COR ABAIXO DE', '', semCor]);
      aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), 3).clearContent();
      aba.getRange(1, 1, tabela.length, 3).setValues(tabela);

      // histórico: quem mudou o quê (e como estava antes, para poder voltar)
      try {
        let log = ss.getSheetByName('META MARGEM LOG');
        if (!log) { log = ss.insertSheet('META MARGEM LOG'); log.getRange(1, 1, 1, 4).setValues([['DATA/HORA', 'USUÁRIO', 'ALTERAÇÕES', 'TABELA ANTERIOR (JSON)']]); }
        const carimbo = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
        log.appendRow([carimbo, sessao.u, mudancas.length ? mudancas.join(' | ').slice(0, 4000) : '(nenhuma mudança)', JSON.stringify({ semCor: lim0, linhas: antes.linhas || [] }).slice(0, 45000)]);
      } catch (erroLog) { Logger.log('Não foi possível gravar o histórico das metas: ' + erroLog); }
      SpreadsheetApp.flush();

      return { ok: true, alteracoes: mudancas.length, mensagem: mudancas.length ? mudancas.length + ' alteração(ões) gravada(s) na aba ' + aba.getName() + '.' : 'Nada mudou: as metas já estavam assim.', metas: getMetasMargem_() };
    } finally {
      trava.releaseLock();
    }
  } catch (erro) {
    return { ok: false, mensagem: 'Erro ao gravar na planilha: ' + erro.message };
  }
}

// ============================================================
// CACHE: atualização (gatilho / fim da importação)
// ============================================================

/** Refaz o cache agora. Chamar ao final de importarBaseExterna() e/ou por gatilho de tempo. */
function atualizarCacheDashboard(e) {
  exigirEditorOuGatilho_(e);
  atualizarCacheDashboard_();
}
function atualizarCacheDashboard_() {
  obterPayloadVendas_(true, 0);
}

/** Rode UMA vez manualmente: cria o gatilho que mantém o cache aquecido (a cada 10 min). */
function configurarGatilhoCache(e) {
  exigirEditorOuGatilho_(e);
  const existe = ScriptApp.getProjectTriggers()
    .some(t => t.getHandlerFunction() === 'atualizarCacheDashboard');
  if (!existe) {
    ScriptApp.newTrigger('atualizarCacheDashboard').timeBased().everyMinutes(10).create();
  }
}

// ============================================================
// CACHE: infraestrutura (blocos)
// ============================================================

/**
 * Lê do cache ou reconstrói (com trava, para que vários usuários simultâneos
 * não reconstruam ao mesmo tempo).
 * @param {boolean} forcar  ignora o cache.
 * @param {number} idadeMinimaMs  ao forçar, reaproveita um cache mais novo que isso.
 */
function obterComCache_(prefixo, ttl, construir, forcar, idadeMinimaMs) {
  if (!forcar) {
    const cacheado = cacheLerJSON_(prefixo);
    if (cacheado) return cacheado;
  }

  const trava = LockService.getScriptLock();
  trava.waitLock(60000);
  try {
    const cacheado = cacheLerJSON_(prefixo);
    if (cacheado && (!forcar || (Date.now() - cacheado.geradoEm) < idadeMinimaMs)) {
      return cacheado; // outro acesso já reconstruiu enquanto esperávamos a trava
    }
    const novo = construir();
    novo.geradoEm = Date.now();
    cacheEscreverJSON_(prefixo, novo, ttl);
    return novo;
  } finally {
    trava.releaseLock();
  }
}

function obterPayloadVendas_(forcar, idadeMinimaMs) {
  return obterComCache_(CACHE_PREFIXO_VENDAS, CACHE_TTL_VENDAS_S, construirPayloadVendas_, forcar, idadeMinimaMs);
}

function obterPayload2025_(forcar) {
  return obterComCache_(CACHE_PREFIXO_2025, CACHE_TTL_2025_S, construirPayload2025_, forcar, IDADE_MINIMA_RECALCULO_MS);
}

function cacheEscreverJSON_(prefixo, objeto, ttl) {
  try {
    const cache = CacheService.getScriptCache();
    const texto = JSON.stringify(objeto);
    const pares = {};
    let n = 0;
    for (let i = 0; i < texto.length; i += CACHE_TAM_BLOCO) {
      pares[prefixo + '_' + n] = texto.substring(i, i + CACHE_TAM_BLOCO);
      n++;
    }
    // O bloco "meta" é gravado por último: só existe versão válida se todos os blocos foram gravados.
    const chaves = Object.keys(pares);
    for (let i = 0; i < chaves.length; i += CACHE_LOTE_CHAVES) {
      const lote = {};
      chaves.slice(i, i + CACHE_LOTE_CHAVES).forEach(c => { lote[c] = pares[c]; });
      cache.putAll(lote, ttl);
    }
    cache.put(prefixo + '_meta', JSON.stringify({ n: n, geradoEm: objeto.geradoEm }), ttl);
  } catch (e) {
    console.warn('Falha ao gravar cache (' + prefixo + '): ' + e.message);
  }
}

function cacheLerMeta_(prefixo) {
  try {
    const bruto = CacheService.getScriptCache().get(prefixo + '_meta');
    return bruto ? JSON.parse(bruto) : null;
  } catch (e) {
    return null;
  }
}

function cacheLerJSON_(prefixo) {
  try {
    const meta = cacheLerMeta_(prefixo);
    if (!meta) return null;
    const cache = CacheService.getScriptCache();
    const chaves = [];
    for (let i = 0; i < meta.n; i++) chaves.push(prefixo + '_' + i);

    const partes = {};
    for (let i = 0; i < chaves.length; i += CACHE_LOTE_CHAVES) {
      Object.assign(partes, cache.getAll(chaves.slice(i, i + CACHE_LOTE_CHAVES)));
    }
    let texto = '';
    for (let i = 0; i < chaves.length; i++) {
      const parte = partes[chaves[i]];
      if (parte === undefined || parte === null) return null; // algum bloco expirou
      texto += parte;
    }
    return JSON.parse(texto);
  } catch (e) {
    return null;
  }
}

// ============================================================
// CONSTRUÇÃO DOS DADOS (leitura da planilha + agregação + compactação)
// ============================================================

function obterAbaVendas_(ss) {
  return ss.getSheetByName("BASE DE VENDA") || ss.getSheetByName("VENDAS") || ss.getSheets()[1] || null;
}

function construirPayloadVendas_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const abaLideranca = ss.getSheetByName("LIDERANÇA") || ss.getSheetByName("DADOS") || ss.getSheets()[0];
  const abaVendas = obterAbaVendas_(ss) || abaLideranca;

  const compacto = compactarAgregados_(lerVendasAgregadas_(abaVendas));
  compacto.lideranca = carregarMapaLideranca_(abaLideranca);
  compacto.geral = Number(PropertiesService.getScriptProperties().getProperty(PROP_ATUALIZACAO_GERAL)) || 0;
  return compacto;
}

function construirPayload2025_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return compactarAgregados_(lerVendasAgregadas_(ss.getSheetByName("2025")));
}

/** Aplica o recorte "desde yyyymmdd" ao payload já compactado. */
function filtrarPayloadDesde_(payload, desde) {
  const datasNum = payload.dic.datasNum;
  const linhas = desde > 0 ? payload.linhas.filter(l => datasNum[l[2]] >= desde) : payload.linhas;
  return { geradoEm: payload.geradoEm, desde: desde, dic: payload.dic, linhas: linhas, lideranca: payload.lideranca, geral: payload.geral || 0 };
}

/**
 * Lê a aba de vendas e devolve linhas AGREGADAS por loja + setor + data + encarregado + dia + mês.
 * (Várias categorias de produto do mesmo setor viram uma linha só; venda/lucro/meta são somados.)
 */
function lerVendasAgregadas_(aba) {
  if (!aba) return [];

  const ultimaLinha = aba.getLastRow();
  const ultimaColuna = Math.min(aba.getLastColumn(), MAX_COLUNAS_LEITURA);
  if (ultimaLinha <= 1 || ultimaColuna < 1) return [];

  const valores = aba.getRange(1, 1, ultimaLinha, ultimaColuna).getValues();
  const cabecalho = valores[0].map(c => String(c).trim().toUpperCase());

  const idxData = cabecalho.findIndex(c => c.includes("DT MOV") || c.includes("DATA"));
  const idxValor = cabecalho.findIndex(c => c.includes("VALOR") || c.includes("VENDA"));
  const idxLucro = cabecalho.findIndex(c => c.includes("LUCRO") && !c.includes("%"));
  const idxMes = cabecalho.findIndex(c => c.includes("MÊS") || c.includes("MES"));
  const idxEnc = cabecalho.findIndex(c => c.includes("ENCARRE") || c.includes("RESPONSAVEL"));
  const idxDia = cabecalho.findIndex(c => c.includes("DIA DA SEMANA") || c.includes("DIA"));

  let idxMeta = cabecalho.findIndex(c => c === "META" || c.includes("META DIARIA") || c.includes("META DIÁRIA"));
  if (idxMeta === -1) idxMeta = IDX_META_PADRAO;
  let idxMetaTotalMes = cabecalho.findIndex(c => c.includes("META TOTAL") || c.includes("META MES") || c.includes("META MÊS"));
  if (idxMetaTotalMes === -1) idxMetaTotalMes = IDX_META_TOTAL_PADRAO;

  const mapaSetores = carregarMapaSetores_();
  const agregados = new Map();
  const pad2 = n => (n < 10 ? '0' : '') + n;

  for (let i = 1; i < valores.length; i++) {
    const linha = valores[i];
    if (linha.length <= IDX_LOJA) continue;

    const lojaVal = String(linha[IDX_LOJA] || "").trim();
    if (!lojaVal || lojaVal === "undefined" ||
        lojaVal.toUpperCase().includes("ESCRITORIO") || lojaVal.toUpperCase().includes("ESCRITÓRIO")) {
      continue;
    }

    let setor = String(linha[IDX_DESC] || "").trim().toUpperCase();
    if (mapaSetores[setor]) setor = mapaSetores[setor];
    if (SETORES_PERMITIDOS.indexOf(setor) === -1) continue;

    const rawDate = linha[idxData >= 0 ? idxData : 2];
    let dataFmt = "";
    let dataNum = 0;
    if (rawDate instanceof Date) {
      const d = rawDate.getDate(), m = rawDate.getMonth() + 1, a = rawDate.getFullYear();
      dataFmt = pad2(d) + '/' + pad2(m) + '/' + a;
      dataNum = a * 10000 + m * 100 + d;
    } else if (rawDate) {
      dataFmt = String(rawDate).trim();
      const partes = dataFmt.split("/");
      if (partes.length === 3) {
        const d = parseInt(partes[0], 10), m = parseInt(partes[1], 10), a = parseInt(partes[2], 10);
        if (!isNaN(d) && !isNaN(m) && !isNaN(a)) dataNum = a * 10000 + m * 100 + d;
      }
    }

    const mesTxt = String(linha[idxMes >= 0 ? idxMes : 6] || "OUTROS").trim();
    const encarregado = String(linha[idxEnc >= 0 ? idxEnc : 9] || "N/A").trim();
    const diaSemana = String(linha[idxDia >= 0 ? idxDia : 13] || "SEG.").trim().toUpperCase();

    const venda = Number(linha[idxValor >= 0 ? idxValor : 3]) || 0;
    const lucro = Number(linha[idxLucro >= 0 ? idxLucro : 4]) || 0;
    const meta = idxMeta < linha.length ? converterNumeroMeta_(linha[idxMeta]) : 0;
    const metaTotalMes = idxMetaTotalMes < linha.length ? converterNumeroMeta_(linha[idxMetaTotalMes]) : 0;

    const chave = lojaVal + '|' + setor + '|' + dataFmt + '|' + encarregado + '|' + diaSemana + '|' + mesTxt;
    let reg = agregados.get(chave);
    if (!reg) {
      reg = { loja: lojaVal, descricao: setor, data: dataFmt, dataNum: dataNum, mes: mesTxt,
              diaSemana: diaSemana, encarregado: encarregado, venda: 0, lucro: 0, meta: 0, metaTotalMes: 0 };
      agregados.set(chave, reg);
    }
    reg.venda += venda;
    reg.lucro += lucro;
    reg.meta += meta;
    if (!reg.metaTotalMes && metaTotalMes) reg.metaTotalMes = metaTotalMes; // valor fixo do mês: não soma
  }

  return Array.from(agregados.values());
}

function converterNumeroMeta_(val) {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const limpo = String(val).replace(/\./g, '').replace(',', '.').trim();
  return parseFloat(limpo) || 0;
}

/**
 * Dicionário + linhas numéricas:
 *  linha = [lojaIdx, setorIdx, dataIdx, mesIdx, diaIdx, encIdx, venda, lucro, meta, metaTotalMes]
 */
function compactarAgregados_(lista) {
  const dic = { lojas: [], setores: [], datas: [], datasNum: [], meses: [], dias: [], encs: [] };
  const indices = { lojas: new Map(), setores: new Map(), datas: new Map(), meses: new Map(), dias: new Map(), encs: new Map() };

  const posicao = (grupo, valor, extra) => {
    const mapa = indices[grupo];
    let i = mapa.get(valor);
    if (i === undefined) {
      i = dic[grupo].length;
      dic[grupo].push(valor);
      mapa.set(valor, i);
      if (grupo === 'datas') dic.datasNum.push(extra);
    }
    return i;
  };
  const r2 = n => Math.round(n * 100) / 100;

  const linhas = lista.map(a => [
    posicao('lojas', a.loja), posicao('setores', a.descricao), posicao('datas', a.data, a.dataNum),
    posicao('meses', a.mes), posicao('dias', a.diaSemana), posicao('encs', a.encarregado),
    r2(a.venda), r2(a.lucro), r2(a.meta), r2(a.metaTotalMes)
  ]);
  return { dic: dic, linhas: linhas };
}

function expandirAgregados_(compacto) {
  const d = compacto.dic;
  return compacto.linhas.map(r => ({
    loja: d.lojas[r[0]], descricao: d.setores[r[1]], data: d.datas[r[2]], dataNum: d.datasNum[r[2]],
    mes: d.meses[r[3]], diaSemana: d.dias[r[4]], encarregado: d.encs[r[5]],
    venda: r[6], lucro: r[7], meta: r[8], metaTotalMes: r[9]
  }));
}

/** LFL compacto: linha = [lojaIdx, setorIdx, mesIdx, diaIdx, vendaAtual, vendaAnterior, lucroAtual, lucroAnterior] */
function compactarLFL_(lista, versaoBase) {
  const dic = { lojas: [], setores: [], meses: [], dias: [] };
  const indices = { lojas: new Map(), setores: new Map(), meses: new Map(), dias: new Map() };
  const posicao = (grupo, valor) => {
    const mapa = indices[grupo];
    let i = mapa.get(valor);
    if (i === undefined) { i = dic[grupo].length; dic[grupo].push(valor); mapa.set(valor, i); }
    return i;
  };
  const r2 = n => Math.round(n * 100) / 100;

  const linhas = lista.map(x => [
    posicao('lojas', x.loja), posicao('setores', x.setor), posicao('meses', x.mes), posicao('dias', x.diaSemana),
    r2(x.vendaAtual), r2(x.vendaAnterior), r2(x.lucroAtual), r2(x.lucroAnterior), r2(x.metaAnterior || 0)
  ]);
  return { versaoBase: versaoBase, dic: dic, linhas: linhas };
}

// ============================================================
// SETORES E LIDERANÇA (inalterados)
// ============================================================

/** Lê dinamicamente o mapeamento de setores da aba "SETORES". */
function carregarMapaSetores_() {
  const mapa = {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const abaSetores = ss.getSheetByName("SETORES");
  if (!abaSetores) return mapa;

  const ultimaLinha = abaSetores.getLastRow();
  if (ultimaLinha < 2) return mapa;

  const valores = abaSetores.getRange(2, 1, ultimaLinha - 1, 2).getValues();
  valores.forEach(linha => {
    const de = String(linha[0] || "").trim().toUpperCase();
    const para = String(linha[1] || "").trim().toUpperCase();
    if (de) mapa[de] = para;
  });
  return mapa;
}

/** Mapeia a equipe de liderança buscando a posição exata das colunas pelo cabeçalho. */
function carregarMapaLideranca_(aba) {
  const mapa = {};
  if (!aba) return mapa;

  const dados = aba.getDataRange().getValues();
  if (dados.length < 2) return mapa;

  const cabecalho = dados[0].map(c => String(c).trim().toUpperCase());
  const getIdx = (termos) => cabecalho.findIndex(c => termos.some(t => c.includes(t)));

  const idxLojaE = getIdx(["EMPRESA", "LOJA", "UNIDADE"]);
  const idxLojaB = getIdx(["CÓDIGO", "CODIGO", "COD"]);

  const idxGerente    = getIdx(["GERENTE"]);
  const idxSubGerente = getIdx(["SUB GERENTE", "SUBGERENTE", "SUB-GERENTE"]);
  const idxLider      = getIdx(["LÍDER", "LIDER"]);
  const idxEncSecos   = getIdx(["SECOS", "MERCEARIA"]);
  const idxEncAcougue = getIdx(["AÇOUGUE", "ACOUQUE"]);

  const idxPadariaAtend = getIdx(["PADARIA ATENDIMENTO", "PADARIA ATEND"]);
  const idxPadariaProd  = getIdx(["PADARIA PRODUÇÃO", "PADARIA PROD"]);
  const idxPadariaGeral = getIdx(["PADARIA"]);

  const idxEncFlv    = getIdx(["FLV", "HORTI"]);
  const idxEncCaixa  = getIdx(["FRENTE DE CAIXA", "CAIXA"]);
  const idxPrevencao = getIdx(["PREVENÇÃO", "PREVENCAO", "PL"]);
  const idxConferente= getIdx(["CONFERENTE"]);
  const idxAuxAdm    = getIdx(["AUX ADM", "AUXILIAR ADM", "AUXILIAR ADMINISTRATIVO", "ADM"]);

  const tratarValor = (val) => {
    if (val === null || val === undefined) return "-";
    const str = String(val).trim();
    return (str === "" || str === "-") ? "-" : str;
  };

  for (let i = 1; i < dados.length; i++) {
    const linha = dados[i];

    const lojaE = idxLojaE >= 0 ? String(linha[idxLojaE] || "").trim() : "";
    const lojaB = idxLojaB >= 0 ? String(linha[idxLojaB] || "").trim() : "";

    if (lojaE && !lojaE.toUpperCase().includes("ESCRITÓRIO") && !lojaE.toUpperCase().includes("ESCRITORIO")) {

      let encPadaria = "-";
      if (idxPadariaAtend >= 0 || idxPadariaProd >= 0) {
        let padAtend = idxPadariaAtend >= 0 ? tratarValor(linha[idxPadariaAtend]) : "-";
        let padProd  = idxPadariaProd >= 0 ? tratarValor(linha[idxPadariaProd]) : "-";

        if (padAtend !== "-" && padProd !== "-") {
          encPadaria = padAtend + " / " + padProd;
        } else if (padAtend !== "-") {
          encPadaria = padAtend;
        } else if (padProd !== "-") {
          encPadaria = padProd;
        }
      } else if (idxPadariaGeral >= 0) {
        encPadaria = tratarValor(linha[idxPadariaGeral]);
      }

      const estruturaLideranca = {
        gerente:    idxGerente >= 0 ? tratarValor(linha[idxGerente]) : "-",
        subGerente: idxSubGerente >= 0 ? tratarValor(linha[idxSubGerente]) : "-",
        subgerente: idxSubGerente >= 0 ? tratarValor(linha[idxSubGerente]) : "-",
        lider:      idxLider >= 0 ? tratarValor(linha[idxLider]) : "-",
        encSecos:   idxEncSecos >= 0 ? tratarValor(linha[idxEncSecos]) : "-",
        encAcougue: idxEncAcougue >= 0 ? tratarValor(linha[idxEncAcougue]) : "-",
        encPadaria: encPadaria,
        encFlv:     idxEncFlv >= 0 ? tratarValor(linha[idxEncFlv]) : "-",
        encCaixa:   idxEncCaixa >= 0 ? tratarValor(linha[idxEncCaixa]) : "-",
        prevencao:  idxPrevencao >= 0 ? tratarValor(linha[idxPrevencao]) : "-",
        conferente: idxConferente >= 0 ? tratarValor(linha[idxConferente]) : "-",
        auxAdm:     idxAuxAdm >= 0 ? tratarValor(linha[idxAuxAdm]) : "-"
      };

      const chaveNormalizadaE = normalizarNomeLoja_(lojaE);
      const chaveNormalizadaB = normalizarNomeLoja_(lojaB);

      if (chaveNormalizadaE) mapa[chaveNormalizadaE] = estruturaLideranca;
      if (chaveNormalizadaB) mapa[chaveNormalizadaB] = estruturaLideranca;
    }
  }

  return mapa;
}

/** Normaliza o nome da loja para padronizar as chaves dos mapas. */
function normalizarNomeLoja_(str) {
  if (!str) return "";
  return String(str)
    .toUpperCase()
    .replace(/^[0-9]+\s*-\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}
