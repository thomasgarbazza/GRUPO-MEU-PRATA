/**
 * QUEM ESTÁ ONLINE + DESEMPENHO
 * Cada pessoa logada avisa a cada ~30 s que está com o site aberto e em que tela está. As lojas mandam esse aviso junto
 * com a atualização que já fazem a cada 5 s ("atualizar", no Código.gs); quem está em outra tela usa "estouOnline".
 * Junto vai o resumo dos tempos que a pessoa esperou em cada chamada ao servidor (medido no navegador).
 * Tudo fica só no cache (não grava nada na planilha): online por 15 min, tempos por 6 h.
 * Na Área do Comprador: "Quem está online" (compradorOnline) e "Desempenho" (compradorDesempenho).
 */
const ONLINE_GUARDA_SEG = 900;   // 15 min: quem saiu ou ficou inativo continua aparecendo como "visto há X min"
const DESEMPENHO_HORAS = 6;      // o cache do Google guarda no máximo 6 h

/** Chamada pelo navegador quando a tela não está fazendo a atualização automática. */
function estouOnline(login, senha, onde, tempos) {
  const a = validarAcesso_(login, senha);
  registrarOnline_(a, onde, tempos);
  return true;
}

/** Guarda "online" e os tempos. Usado também pelo "atualizar" das lojas. Nunca derruba quem chamou. */
function registrarOnline_(a, onde, tempos) {
  const cache = CacheService.getScriptCache();
  try {
    if (onde) cache.put('on_' + a.login, JSON.stringify({ t: Date.now(), onde: String(onde).slice(0, 120) }), ONLINE_GUARDA_SEG);
  } catch (e) {}
  // último acesso guardado de vez (propriedade do script), no máximo 1 gravação a cada 5 min por pessoa
  try {
    if (onde && !cache.get('uaw_' + a.login)) {
      PropertiesService.getScriptProperties().setProperty('ua_' + a.login, String(Date.now()));
      cache.put('uaw_' + a.login, '1', 300);
    }
  } catch (e) {}
  try {
    if (!tempos || typeof tempos !== 'object' || !Object.keys(tempos).length) return;
    // uma chave por pessoa e por hora: ninguém escreve por cima do outro
    const chave = 'perf_' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMddHH') + '_' + a.login;
    let atual = {};
    try { atual = JSON.parse(cache.get(chave) || '{}') || {}; } catch (e) {}
    Object.keys(tempos).slice(0, 60).forEach(function (fn) {
      const t = tempos[fn];
      if (!Array.isArray(t) || t.length < 5) return;
      const x = atual[fn] || [0, 0, 0, 0, 0];   // [chamadas, soma ms, pior ms, acima de 3 s, erros]
      atual[fn] = [x[0] + (Number(t[0]) || 0), x[1] + (Number(t[1]) || 0), Math.max(x[2], Number(t[2]) || 0), x[3] + (Number(t[3]) || 0), x[4] + (Number(t[4]) || 0)];
    });
    cache.put(chave, JSON.stringify(atual), DESEMPENHO_HORAS * 3600);
  } catch (e) {}
}

/** Lista para o comprador: todos os acessos ativos, com o último aviso de cada um (t = 0: não entrou nos últimos 15 min). */
function compradorOnline(login, senha) {
  validarComprador_(login, senha);
  const acessos = lerAcessos_();
  const logins = Object.keys(acessos).filter(function (k) { return acessos[k].ativo; });
  const cache = CacheService.getScriptCache();
  const vistos = {};
  for (let i = 0; i < logins.length; i += 100) {
    const got = cache.getAll(logins.slice(i, i + 100).map(function (k) { return 'on_' + k; }));
    Object.keys(got).forEach(function (k) { try { vistos[k.slice(3)] = JSON.parse(got[k]); } catch (e) {} });
  }
  let props = {};
  try { props = PropertiesService.getScriptProperties().getProperties(); } catch (e) {}
  // comprador só de FLV (todas as abas dele são FLV) entra no grupo "FLV"
  const soFlv = function (a) {
    const l = String(a.abas || '').split(/[;,\n]/).map(function (s) { return s.trim(); }).filter(String);
    return l.length > 0 && l.every(function (s) { return /FLV/i.test(s); });
  };
  return {
    agora: Date.now(),
    pessoas: logins.map(function (k) {
      const a = acessos[k], v = vistos[k] || null;
      return { login: k, nome: a.nome || k, perfil: a.perfil, loja: a.loja, t: v ? v.t : 0, onde: v ? v.onde : '',
        ua: Number(props['ua_' + k]) || 0, flv: a.perfil === 'comprador' && soFlv(a) };
    })
  };
}

/**
 * Link para o comprador copiar e mandar às lojas: a propriedade do script PORTAL_URL (se existir)
 * ou o endereço publicado deste site (o que termina em /exec).
 */
function compradorLinkPortal(login, senha) {
  validarComprador_(login, senha);
  let url = '';
  try { url = String(PropertiesService.getScriptProperties().getProperty('PORTAL_URL') || '').trim(); } catch (e) {}
  if (!url) { try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {} }
  if (url) url = url.replace(/\/dev(\?.*)?$/, '/exec');   // nunca manda o link de teste
  return { url: url };
}

/**
 * Tempos das últimas horas: por função (todas as pessoas juntas) e por pessoa.
 * Cada número é o tempo que a pessoa ESPEROU (internet + fila do Google + processamento), medido no navegador.
 */
function compradorDesempenho(login, senha, horas) {
  validarComprador_(login, senha);
  horas = Math.max(1, Math.min(DESEMPENHO_HORAS, Number(horas) || DESEMPENHO_HORAS));
  const acessos = lerAcessos_();
  const logins = Object.keys(acessos);
  const tz = Session.getScriptTimeZone(), agora = Date.now();
  const baldes = [];
  for (let h = 0; h < horas; h++) baldes.push(Utilities.formatDate(new Date(agora - h * 3600000), tz, 'yyyyMMddHH'));
  const chaves = [];
  baldes.forEach(function (b) { logins.forEach(function (l) { chaves.push('perf_' + b + '_' + l); }); });
  const cache = CacheService.getScriptCache();
  const porFn = {}, porPessoa = {};
  const somar = function (alvo, t) { alvo[0] += t[0]; alvo[1] += t[1]; alvo[2] = Math.max(alvo[2], t[2]); alvo[3] += t[3]; alvo[4] += t[4]; };
  for (let i = 0; i < chaves.length; i += 200) {
    const got = cache.getAll(chaves.slice(i, i + 200));
    Object.keys(got).forEach(function (k) {
      let d; try { d = JSON.parse(got[k]); } catch (e) { return; }
      const quem = k.slice(k.indexOf('_', 5) + 1);
      const p = porPessoa[quem] || (porPessoa[quem] = { total: [0, 0, 0, 0, 0], fns: {} });
      Object.keys(d).forEach(function (fn) {
        const t = d[fn];
        somar(porFn[fn] || (porFn[fn] = [0, 0, 0, 0, 0]), t);
        somar(p.total, t);
        somar(p.fns[fn] || (p.fns[fn] = [0, 0, 0, 0, 0]), t);
      });
    });
  }
  return {
    horas: horas,
    funcoes: Object.keys(porFn).map(function (fn) { return { fn: fn, t: porFn[fn] }; }),
    pessoas: Object.keys(porPessoa).map(function (l) {
      const a = acessos[l] || {};
      return { login: l, nome: a.nome || l, perfil: a.perfil || '', loja: a.loja || '', total: porPessoa[l].total, fns: porPessoa[l].fns };
    })
  };
}
