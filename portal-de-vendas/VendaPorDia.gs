/**
 * VENDA POR DIA — lê os históricos que a Venda Hoje e o Ticket Médio já guardam (últimos VH.DIAS_GUARDAR = 70 dias) e entrega para a aba "Venda por Dia":
 *   getDiasVenda_()      -> lista dos dias guardados (data, quantos relatórios, venda, clientes, ticket médio) e as lojas
 *   getVendaDia_(data)   -> hora a hora de UM dia: venda acumulada por loja x seção, clientes e venda dos cupons por loja, e a meta do dia
 * A média por hora (por dia da semana) vem de getPerfilHora_ e getPerfilTicket_ (já existentes).
 *
 * Não precisa de gatilho: só lê as abas VENDA HOJE HISTORICO e TICKET MEDIO HISTORICO (que as outras rotinas alimentam).
 * Depende de ImportarBase.gs, VendaHoje.gs e TicketMedio.gs.
 */

/** Resumo de cada dia guardado: [{ d: aaaammdd, n: nº de relatórios de venda, ult: última hora, v: venda até a última hora, c: clientes, tv: venda dos cupons }] do mais novo ao mais antigo. */
function getDiasVenda_() {
  try {
    var cache = CacheService.getScriptCache();
    try { var c = cache.get('vpd_dias'); if (c) return JSON.parse(c); } catch (e) {}
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var dias = {}, lojas = {};
    var abaV = ss.getSheetByName(VH.ABA_HIST);
    if (abaV && abaV.getLastRow() >= 2) {
      abaV.getRange(2, 1, abaV.getLastRow() - 1, 5).getValues().forEach(function (l) {
        var dn = impDataNum_(l[0]); if (!dn) return;
        var d = dias[dn] = dias[dn] || { h: {}, t: {} };
        var hr = String(l[1]); d.h[hr] = (d.h[hr] || 0) + (Number(l[4]) || 0);
        var lj = String(l[2]); if (lj) lojas[lj] = true;
      });
    }
    var abaT = ss.getSheetByName(TM.ABA_HIST);
    if (abaT && abaT.getLastRow() >= 2) {
      abaT.getRange(2, 1, abaT.getLastRow() - 1, 5).getValues().forEach(function (l) {
        var dn = impDataNum_(l[0]); if (!dn) return;
        var d = dias[dn] = dias[dn] || { h: {}, t: {} };
        var hr = String(l[1]), o = d.t[hr] = d.t[hr] || { c: 0, v: 0 };
        o.c += Number(l[3]) || 0; o.v += Number(l[4]) || 0;
        var lj = String(l[2]); if (lj) lojas[lj] = true;
      });
    }
    var lista = Object.keys(dias).map(Number).sort(function (a, b) { return b - a; }).map(function (dn) {
      var d = dias[dn], hs = Object.keys(d.h).sort(), ts = Object.keys(d.t).sort();
      var uh = hs.length ? hs[hs.length - 1] : '', ut = ts.length ? ts[ts.length - 1] : '';
      return { d: dn, n: hs.length, ult: uh, v: uh ? Math.round(d.h[uh] * 100) / 100 : 0, c: ut ? d.t[ut].c : 0, tv: ut ? Math.round(d.t[ut].v * 100) / 100 : 0, nt: ts.length };
    });
    var payload = { ok: true, dias: lista, lojas: Object.keys(lojas).sort(), diasGuardados: VH.DIAS_GUARDAR };
    try { cache.put('vpd_dias', JSON.stringify(payload), 600); } catch (e) {}
    return payload;
  } catch (erro) {
    throw new Error('Erro ao listar os dias guardados: ' + erro.message);
  }
}

/** Todos os relatórios de UM dia: hist = [hora, loja, seção, venda acumulada]; tk = [hora, loja, clientes acumulados, venda acumulada dos cupons]; metas = meta do dia por loja e seção. */
function getVendaDia_(dataNum) {
  try {
    var dn = Number(dataNum);
    if (!dn) throw new Error('data inválida');
    var cache = CacheService.getScriptCache(), chave = 'vpd_dia_' + dn;
    try { var c = cache.get(chave); if (c) return JSON.parse(c); } catch (e) {}
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var out = { ok: true, dataNum: dn, hist: [], tk: [], metas: {} };
    var abaV = ss.getSheetByName(VH.ABA_HIST);
    if (abaV && abaV.getLastRow() >= 2) {
      var datas = abaV.getRange(2, 1, abaV.getLastRow() - 1, 1).getValues(), ini = -1, fim = -1;
      for (var i = 0; i < datas.length; i++) { if (impDataNum_(datas[i][0]) === dn) { if (ini < 0) ini = i; fim = i; } }
      if (ini >= 0) {
        abaV.getRange(2 + ini, 1, fim - ini + 1, 5).getValues().forEach(function (l) {
          if (impDataNum_(l[0]) !== dn) return;
          out.hist.push([String(l[1]), String(l[2]), String(l[3]), Number(l[4]) || 0]);
        });
      }
    }
    var abaT = ss.getSheetByName(TM.ABA_HIST);
    if (abaT && abaT.getLastRow() >= 2) {
      var dt = abaT.getRange(2, 1, abaT.getLastRow() - 1, 1).getValues(), i2 = -1, f2 = -1;
      for (var k = 0; k < dt.length; k++) { if (impDataNum_(dt[k][0]) === dn) { if (i2 < 0) i2 = k; f2 = k; } }
      if (i2 >= 0) {
        abaT.getRange(2 + i2, 1, f2 - i2 + 1, 5).getValues().forEach(function (l) {
          if (impDataNum_(l[0]) !== dn) return;
          out.tk.push([String(l[1]), String(l[2]), Number(l[3]) || 0, Number(l[4]) || 0]);
        });
      }
    }
    try { out.metas = vhLerMetas_(ss, dn); } catch (e) { Logger.log('Meta do dia não lida: ' + e); }
    try { cache.put(chave, JSON.stringify(out), 600); } catch (e) {}
    return out;
  } catch (erro) {
    throw new Error('Erro ao ler o dia ' + dataNum + ': ' + erro.message);
  }
}
