/******************************************************************************
 * FASE 3 — MAPA DAS LOJAS
 * Coordenadas em LOJAS.LATITUDE / LONGITUDE. "Localizar pelo endereço" usa o
 * geocodificador do Google (Maps.newGeocoder) no servidor.
 * No site: Leaflet + OpenStreetMap; cor do marcador = chamado aberto mais grave.
 ******************************************************************************/

function apiMapa_(u) {
  exigir_(u, GESTAO.concat(['LOJA', PERFIL_EXTERNO])); // externo: só consulta
  const agora = new Date();
  const peso = { EMERGENCIA: 4, ALTA: 3, MEDIA: 2, BAIXA: 1 };
  const vis = lojasDoUsuario_(u);
  const ativos = chamadosVisiveis_(u).filter(c => STATUS_SEM_RELOGIO.indexOf(c.STATUS) < 0);
  // aceita "-19,93" (vírgula) e ignora vazio/texto inválido
  const num = v => { const n = Number(String(v === null || v === undefined ? '' : v).trim().replace(',', '.')); return String(v || '').trim() !== '' && isFinite(n) ? n : null; };
  // lojas inativas também aparecem (marcadas como inativas), para a gestão ver a situação de cada uma
  const lojas = table_('LOJAS').filter(l => vis === '*' || vis.indexOf(l.ID_LOJA) >= 0).map(l => {
    const cs = ativos.filter(c => c.ID_LOJA === l.ID_LOJA);
    let pior = '';
    cs.forEach(c => { const p = prioEfetiva_(c); if (!pior || peso[p] > peso[pior]) pior = p; });
    return {
      id: l.ID_LOJA, nome: l.NOME_LOJA, codigo: normCod_(l.CODIGO_LOJA), lat: num(l.LATITUDE), lng: num(l.LONGITUDE), abertos: cs.length,
      atrasados: cs.filter(c => semaforo_(c, agora) === 'vermelho').length, pior: pior, ativa: l.STATUS !== 'INATIVO',
      endereco: [l.ENDERECO, l.CIDADE, l.UF].filter(x => String(x || '').trim()).join(', ')
    };
  });
  return { lojas: lojas, podeEditar: ehGestao_(u) };
}

function geocodificarLoja_(l) {
  if (!String(l.ENDERECO || '').trim()) throw new Error(l.NOME_LOJA + ': preencha o endereço no cadastro da loja.');
  const end = [l.ENDERECO, l.CIDADE, l.UF].filter(x => String(x || '').trim()).join(', ') + ', Brasil';
  const res = Maps.newGeocoder().setRegion('br').setLanguage('pt-BR').geocode(end);
  if (!res || res.status !== 'OK' || !res.results || !res.results.length) throw new Error(l.NOME_LOJA + ': endereço não encontrado (' + end + ').');
  const loc = res.results[0].geometry.location;
  return { lat: loc.lat, lng: loc.lng, formatado: res.results[0].formatted_address };
}

function apiLojaGeocodificar_(u, p) {
  exigir_(u, GESTAO);
  const l = findBy_('LOJAS', 'ID_LOJA', p.id);
  if (!l) throw new Error('Loja não encontrada.');
  // usa o endereço que está digitado na tela (mesmo antes de salvar); sem isso, o da planilha
  const alvo = Object.assign({}, l);
  ['ENDERECO', 'CIDADE', 'UF'].forEach(k => { if (p[k] !== undefined && String(p[k]).trim()) alvo[k] = String(p[k]).trim(); });
  const g = geocodificarLoja_(alvo);
  update_('LOJAS', 'ID_LOJA', l.ID_LOJA, { LATITUDE: g.lat, LONGITUDE: g.lng }, u);
  marcarAlteracao_();
  return g;
}

function apiGeocodificarTodas_(u) {
  exigir_(u, GESTAO);
  const r = { ok: 0, erros: [] };
  table_('LOJAS').filter(l => l.STATUS !== 'INATIVO' && (l.LATITUDE === '' || l.LONGITUDE === '')).forEach(l => {
    try {
      const g = geocodificarLoja_(l);
      update_('LOJAS', 'ID_LOJA', l.ID_LOJA, { LATITUDE: g.lat, LONGITUDE: g.lng }, u);
      r.ok++;
    } catch (e) { r.erros.push(e.message); }
  });
  marcarAlteracao_();
  return r;
}
