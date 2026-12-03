/**
 * MEDIÇÃO DE DESEMPENHO (Frente 2) — só LÊ e cronometra; não muda dados nem o comportamento do dashboard.
 *
 * COMO USAR: no editor do Apps Script, escolha  medirDesempenho  e clique em Executar. No fim, abra o "Registro de execução",
 * copie TUDO e me envie. Para medir "do zero", a rotina limpa a memória rápida (cache) de cada item antes de medi-lo
 * (a memória é refeita sozinha; ninguém é afetado, só a primeira abertura seguinte fica um pouco mais lenta).
 * Depois da otimização este arquivo pode ser apagado.
 */
function medirDesempenho(e) {
  exigirEditorOuGatilho_(e);
  var inicio = Date.now(), LIMITE_MS = 5 * 60 * 1000, resultados = [];
  var cache = CacheService.getScriptCache();
  var hoje = new Date();
  var dow = hoje.getDay();

  function kb(x) { try { return Math.round(JSON.stringify(x).length / 1024); } catch (erro) { return 0; } }
  function medir(nome, preparar, executar) {
    if (Date.now() - inicio > LIMITE_MS) { Logger.log('Tempo limite: pulei "' + nome + '".'); return null; }
    try {
      if (preparar) preparar();
      IDENT_EXECUCAO_ = null; ACESSOS_EXECUCAO_ = null;
      var t = Date.now(), r = executar(), ms = Date.now() - t;
      var item = { nome: nome, ms: ms, kb: (r === undefined || r === null) ? 0 : kb(r) };
      resultados.push(item);
      Logger.log(nome + ': ' + (ms / 1000).toFixed(1) + ' s' + (item.kb ? ' · ' + item.kb + ' KB' : ''));
      return r;
    } catch (erro) { Logger.log(nome + ': ERRO - ' + erro.message); return null; }
  }
  function limpar() { var chaves = Array.prototype.slice.call(arguments); return function () { chaves.forEach(function (c) { cache.remove(c); }); }; }

  Logger.log('=== TAMANHO DAS ABAS (linhas x colunas) ===');
  try { SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(function (a) { Logger.log('  ' + a.getName() + ': ' + a.getLastRow() + ' x ' + a.getLastColumn()); }); } catch (erro) { Logger.log(erro.message); }

  Logger.log('=== LOGIN E PERMISSÕES ===');
  medir('Abrir a planilha central de login', null, function () { SpreadsheetApp.openById(PLANILHA_PORTAL_ID).getSheets(); });
  medir('Ler a lista de usuários (sem memória)', limpar(CACHE_IDENT_CHAVE), function () { tabelaIdentidade_(false); });
  medir('Reconhecer a pessoa (com memória)', null, function () { tabelaIdentidade_(false); lerAcessos_(); });
  medir('Ler o Painel do Portal (sem memória)', limpar(CACHE_CFG_CHAVE), function () { lerConfigDashboard_(); });

  Logger.log('=== VENDA DIÁRIA / LFL ===');
  medir('Montar a base de venda do zero', null, function () { return construirPayloadVendas_(); });
  medir('Guardar a base montada na memória', null, function () { obterPayloadVendas_(true, 0); });
  medir('Base completa (com memória)', null, function () { return getDadosDashboard_(0, false); });
  medir('Só o mês atual (com memória)', null, function () { return getDadosDashboard_(hoje.getFullYear() * 10000 + (hoje.getMonth() + 1) * 100 + 1, false); });
  medir('Ver se há dado novo', null, function () { getVersaoDashboard_(); });
  medir('Montar a base 2025 do zero', null, function () { return construirPayload2025_(); });
  medir('Like for Like (com memória)', null, function () { return getDadosLFL_(false); });
  medir('Mensagens', null, function () { return getMensagens_(); });
  medir('Inventários', null, function () { return getInventarios_(); });
  medir('Metas de margem', null, function () { return getMetasMargem_(); });

  Logger.log('=== VENDA HOJE / TICKET MÉDIO ===');
  medir('Venda hoje (sem memória)', limpar('vh_payload'), function () { return getVendaHoje_(); });
  medir('Venda hoje (com memória)', null, function () { return getVendaHoje_(); });
  medir('Ticket médio (sem memória)', limpar('tm_payload'), function () { return getTicketMedio_(); });
  medir('Ticket médio (com memória)', null, function () { return getTicketMedio_(); });
  medir('Média por hora do dia de hoje (sem memória)', limpar('vh_perfil_' + dow), function () { return getPerfilHora_(dow); });
  medir('Média por hora do dia de hoje (com memória)', null, function () { return getPerfilHora_(dow); });
  medir('Média de clientes (sem memória)', limpar('tm_perfil_' + dow), function () { return getPerfilTicket_(dow); });

  Logger.log('=== VENDA POR DIA ===');
  var lista = medir('Lista dos dias (sem memória)', limpar('vpd_dias'), function () { return getDiasVenda_(); });
  if (lista && lista.dias && lista.dias.length) {
    var dia = lista.dias[Math.min(1, lista.dias.length - 1)].d;
    medir('Um dia específico (sem memória)', limpar('vpd_dia_' + dia), function () { return getVendaDia_(dia); });
  }

  resultados.sort(function (a, b) { return b.ms - a.ms; });
  Logger.log('=== AS 8 MAIS LENTAS ===');
  resultados.slice(0, 8).forEach(function (r, i) { Logger.log((i + 1) + '. ' + r.nome + ': ' + (r.ms / 1000).toFixed(1) + ' s' + (r.kb ? ' · ' + r.kb + ' KB' : '')); });
  Logger.log('Tempo total da medição: ' + Math.round((Date.now() - inicio) / 1000) + ' s.');
}
