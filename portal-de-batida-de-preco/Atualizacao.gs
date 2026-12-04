/**
 * BATIDA DE PREÇO MEU PRATA — atualização das abas IMPOSTO e BASE LOJA
 * Versão 26/10/2026 — BASE LOJA com todas as linhas do arquivo; lê .txt/.csv de qualquer tamanho e grava pela Google Sheets API
 *
 * ATIVAR UMA VEZ: no editor do Apps Script, "Serviços" (+) › "Google Sheets API" › Adicionar.
 *
 * Pastas (dentro de "Batida de Preço" no Drive):
 *   APOIO  -> "R-DIAS - IMPOSTOS" (aba Relatório) e "482- cadeia de preço.txt"
 *   PREÇO  -> arquivo de preço das lojas (usa sempre o mais recente)
 */

const PLANILHA_ID    = "COLE_AQUI_O_ID_DA_PLANILHA_DA_BATIDA"; // Batida_Preço_Meu_Prata_drive
const PASTA_APOIO_ID = "COLE_AQUI_O_ID_DA_PASTA_APOIO";             // pasta APOIO
const PASTA_PRECO_ID = "COLE_AQUI_O_ID_DA_PASTA_PRECO";             // pasta PREÇO

// BASE LOJA com TODAS as linhas do arquivo (todas as lojas e produtos), ordenadas pelo maior custo da última
// compra — a busca pela Chave continua achando a mesma linha de antes.
// Se a planilha não tiver espaço (limite do Google: 10 milhões de células), grava uma linha por Chave e avisa.
const UMA_LINHA_POR_CHAVE = false;
const LIMITE_CELULAS = 10000000;
// espaço deixado livre para o que a planilha ainda cresce na semana (registro de decisões, histórico do fechamento)
const FOLGA_CELULAS = 300000;

// Lojas que não entram na batida: as linhas delas são descartadas na leitura (IMPOSTO e BASE LOJA)
const LOJAS_IGNORADAS = ["13"];

/** Menu na planilha para rodar sem abrir o editor de scripts. */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Batida de Preço")
    .addItem("Atualizar tudo", "atualizarTudo")
    .addSeparator()
    .addItem("Atualizar aba IMPOSTO", "atualizarAbaImpostosCompleta")
    .addItem("Atualizar aba BASE LOJA", "atualizarBaseLojaSimplesERapido")
    .addItem("Atualizar aba PESQ BH (pesquisa do portal)", "atualizarPesquisaBH")
    .addItem("Atualizar aba PRODUTOS PROMO (Scanntech, Mercafácil, Folheto)", "atualizarProdutosPromo")
    .addSeparator()
    .addItem("🔒 Aplicar trava agora (só ADM edita)", "aplicarTravaAgora")         // Portal.gs
    .addItem("🔒 Ativar trava automática (a cada hora)", "ativarTravaAutomatica")  // Portal.gs
    .addToUi();
}

// O MENU da planilha chama estas três. Elas só funcionam com a planilha aberta (menu ou editor):
// pelo site, quem dispara é o ADM, pela função executarAtualizacao do Portal.gs.
function atualizarTudo() {
  soPelaPlanilha_();
  const r1 = atualizarImposto_();
  const r2 = atualizarBaseLoja_();
  avisar_(r1 + "\n\n" + r2);
}
function atualizarAbaImpostosCompleta() { soPelaPlanilha_(); avisar_(atualizarImposto_()); }
function atualizarBaseLojaSimplesERapido() { soPelaPlanilha_(); avisar_(atualizarBaseLoja_()); }
function atualizarPesquisaBH() { soPelaPlanilha_(); avisar_(atualizarPesquisaBH_()); }
function atualizarProdutosPromo() { soPelaPlanilha_(); avisar_(atualizarProdutosPromo_()); }

/** Barra a chamada direta pelo site (lá não existe a tela da planilha). */
function soPelaPlanilha_() {
  try { SpreadsheetApp.getUi(); } catch (e) {
    throw new Error("Use o menu 'Batida de Preço' da planilha, ou o site com usuário ADM.");
  }
}


/**
 * Importa do arquivo "R-DIAS - IMPOSTOS" (aba Relatório),
 * trata os dados e grava as 26 colunas na aba "IMPOSTO".
 */
function atualizarImposto_() {
  const ABA_ORIGEM  = "Relatório";
  const ABA_DESTINO = "IMPOSTO";

  const CABECALHO_DESTINO = [
    "Chave", "CLUSTER", "CÓD AJUSTE", "Cod. Empresa", "IDPRODUTO", "IDSUBPRODUTO",
    "DESCRICAO", "CUSTONOTAFISCAL", "CUSTOULTIMACOMPRA", "DESCRDIVISAO", "IDGRUPO",
    "DESCRGRUPO", "IDSECAO", "DESCRSECAO", "IDSUBGRUPO", "DESCRSUBGRUPO",
    "IDCADEIAPRECO", "PERDESPOPER", "PERMARGEMVAREJO", "TOTALIMPOSTO",
    "VALPRECOVAREJO", "VALTOTLIQUIDO", "ICMS", "PERREDTRIB", "PIS", "COFINS"
  ];

  const ss = SpreadsheetApp.openById(PLANILHA_ID);
  const shDestino = acharAba_(ss, [ABA_DESTINO]);
  if (!shDestino) throw new Error(`A aba '${ABA_DESTINO}' não foi encontrada na planilha.`);
  const mapCluster = lerClusters_(ss);

  // 1. Arquivo "R-DIAS - IMPOSTOS" mais recente da pasta APOIO
  const arquivo = arquivoMaisRecente_(PASTA_APOIO_ID, nome => {
    const n = nome.toUpperCase().replace(/\s+/g, "");
    return n.includes("R-DIAS-IMPOSTOS");
  });
  if (!arquivo) throw new Error("O arquivo 'R-DIAS - IMPOSTOS' não foi encontrado na pasta APOIO.");
  Logger.log(`Arquivo: ${arquivo.getName()} (${arquivo.getId()})`);

  // 2. Lê os dados e acha a linha de cabeçalho (pula "Informação Confidencial")
  const rawData = lerArquivoTabela_(arquivo, ABA_ORIGEM);
  const linhaCab = acharLinhaCabecalho_(rawData, ["IDPRODUTO", "IDSUBPRODUTO"]);
  if (linhaCab < 0) throw new Error("Cabeçalho (IDPRODUTO / IDSUBPRODUTO) não encontrado no relatório de impostos.");

  // 3. Colunas lidas pelo NOME (se o relatório mudar de ordem, continua certo)
  const col = indicesPorNome_(rawData[linhaCab], [
    "Cod. Empresa", "IDPRODUTO", "IDSUBPRODUTO", "DESCRICAO", "COFINS", "CUSTONOTAFISCAL",
    "CUSTOULTIMACOMPRA", "DESCRDIVISAO", "IDGRUPO", "DESCRGRUPO", "IDSECAO", "DESCRSECAO",
    "IDSUBGRUPO", "DESCRSUBGRUPO", "ICMS", "IDCADEIAPRECO", "PERDESPOPER", "PERMARGEMVAREJO",
    "PERREDTRIB", "PIS", "TOTALIMPOSTO", "VALPRECOVAREJO", "VALTOTLIQUIDO"
  ], "R-DIAS - IMPOSTOS");

  // 4. Monta as 26 colunas
  const output = [];
  const semCluster = new Set();
  const noRelatorio = new Set(); // subprodutos que vieram no R-DIAS (para conferir com o 482)
  let ignoradas = 0;
  for (let i = linhaCab + 1; i < rawData.length; i++) {
    const row = rawData[i];
    const v = nome => row[col[nome]];

    const idProduto = v("IDPRODUTO");
    if (vazio_(idProduto)) continue; // desconsidera linhas sem IDPRODUTO
    noRelatorio.add(normId_(v("IDSUBPRODUTO")));

    const codEmpresa  = v("Cod. Empresa");
    if (LOJAS_IGNORADAS.includes(normId_(codEmpresa))) { ignoradas++; continue; }
    const idSubProd   = v("IDSUBPRODUTO");
    const cadeiaPreco = v("IDCADEIAPRECO");

    // CÓD AJUSTE: se IDCADEIAPRECO estiver vazio, usa IDSUBPRODUTO
    const codAjuste = vazio_(cadeiaPreco) ? idSubProd : cadeiaPreco;

    const cluster = mapCluster[normId_(codEmpresa)] || "";
    if (!cluster) semCluster.add(normId_(codEmpresa));
    const chave = cluster ? `${cluster}_${normId_(codAjuste)}` : "";

    output.push([
      chave, cluster, idValor_(codAjuste), idValor_(codEmpresa), idValor_(idProduto), idValor_(idSubProd),
      String(v("DESCRICAO") || "").trim(),
      num_(v("CUSTONOTAFISCAL")), num_(v("CUSTOULTIMACOMPRA")),
      v("DESCRDIVISAO"), idValor_(v("IDGRUPO")), v("DESCRGRUPO"), idValor_(v("IDSECAO")), v("DESCRSECAO"),
      idValor_(v("IDSUBGRUPO")), v("DESCRSUBGRUPO"), idValor_(cadeiaPreco),
      num_(v("PERDESPOPER")), num_(v("PERMARGEMVAREJO")), num_(v("TOTALIMPOSTO")),
      num_(v("VALPRECOVAREJO")), num_(v("VALTOTLIQUIDO")),
      num_(v("ICMS")), num_(v("PERREDTRIB")), num_(v("PIS")), num_(v("COFINS"))
    ]);
  }

  // 5. Grava (cabeçalho na linha 1, dados a partir da linha 2)
  // PROTEÇÃO: arquivo vazio ou pela metade (ex.: ainda sendo exportado) NÃO apaga a aba IMPOSTO que está boa
  naoEsvaziar_(shDestino, output.length, arquivo, 0.4);
  gravarAba_(shDestino, CABECALHO_DESTINO, output);

  let msg = `IMPOSTO: ${output.length} linhas gravadas (arquivo "${arquivo.getName().trim()}").`;
  if (ignoradas) msg += `\nLoja(s) ${LOJAS_IGNORADAS.join(", ")} desconsiderada(s): ${ignoradas} linhas.`;
  if (semCluster.size) msg += `\nAtenção: empresas sem cluster na aba Regras: ${[...semCluster].join(", ")} (linhas ficaram sem Chave).`;
  try { msg += sincronizar482_(ss); } catch (e) { msg += "\n482: " + e.message; }
  try { msg += conferirRdiasCom482_(ss, noRelatorio); } catch (e) { Logger.log("Conferência R-DIAS x 482: " + e.message); }
  Logger.log(msg);
  return msg;
}

const ABA_CADEIA = "482";

/**
 * Copia o arquivo 482 mais recente da pasta APOIO para a ABA 482 (a que os clusters e a BASE LOJA usam).
 * Só copia quando o arquivo mudou desde a última cópia (no "Atualizar tudo" não copia duas vezes).
 * Devolve uma linha para a mensagem final ("" quando não precisou copiar).
 */
function sincronizar482_(ss) {
  const arq = arquivoMaisRecente_(PASTA_APOIO_ID, n => /cadeia de pre|^482/i.test(n));
  if (!arq) return `\n482: arquivo de cadeia de preço não encontrado na pasta APOIO — a aba ${ABA_CADEIA} ficou como estava.`;
  const props = PropertiesService.getScriptProperties();
  const marca = arq.getId() + "|" + arq.getLastUpdated().getTime();
  let aba = ss.getSheetByName(ABA_CADEIA);
  if (aba && props.getProperty("ULTIMO_482") === marca) return "";

  const raw = lerArquivoTabela_(arq);
  const lin = acharLinhaCabecalho_(raw, ["IDSUBPRODUTO", "IDCADEIAPRECO"]);
  if (lin < 0) throw new Error(`O arquivo '${arq.getName()}' não tem as colunas idsubproduto e idcadeiapreco: a aba ${ABA_CADEIA} não foi trocada.`);
  const cab = raw[lin].map(c => String(c || "").trim());
  const nCol = cab.length;
  const ehNumero = cab.map(c => /^(idempresa|idprod|idproduto|idsubproduto|idcadeiapreco)$/i.test(c));
  const ehPreco = cab.map(c => /^valpreco/i.test(c));
  const achar = re => cab.findIndex(c => re.test(c));
  const iSub = achar(/^idsubproduto$/i), iCad = achar(/^idcadeiapreco$/i), iDesc = achar(/^descricao$/i), iDescCad = achar(/^descrcadeiapreco$/i);
  const linhas = [];
  for (let i = lin + 1; i < raw.length; i++) {
    const r = raw[i];
    if (!r.join("").trim()) continue;
    const l = [];
    for (let j = 0; j < nCol; j++) {
      const v = r[j] === undefined ? "" : r[j];
      l.push(ehNumero[j] ? idValor_(v) : ehPreco[j] ? num_(v) : String(v).trim());
    }
    // produto sem família: cadeia = o próprio código (o padrão que a aba 482 e as fórmulas dos clusters usam)
    if (iCad >= 0 && vazio_(l[iCad])) {
      l[iCad] = l[iSub];
      if (iDescCad >= 0 && iDesc >= 0 && vazio_(l[iDescCad])) l[iDescCad] = l[iDesc];
    }
    linhas.push(l);
  }
  // segurança: um arquivo muito menor que a aba atual provavelmente veio cortado — não troca
  if (aba && aba.getLastRow() > 1000 && linhas.length < (aba.getLastRow() - 1) * 0.5) {
    throw new Error(`O arquivo '${arq.getName()}' tem só ${linhas.length} produtos e a aba ${ABA_CADEIA} tem ${aba.getLastRow() - 1}: ` +
      "parece incompleto, a aba não foi trocada. Exporte o 482 de novo.");
  }
  if (!aba) aba = protegerAbaSeDer_(ss.insertSheet(ABA_CADEIA));
  gravarAba_(aba, cab, linhas, false);
  props.setProperty("ULTIMO_482", marca);
  try { CacheService.getScriptCache().remove("cadeia482"); } catch (e) {} // o site (Alterações) relê a aba nova
  const quando = Utilities.formatDate(arq.getLastUpdated(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
  return `\n482: aba ${ABA_CADEIA} atualizada com '${arq.getName()}' de ${quando} (${linhas.length} produtos).`;
}
// aba nova nasce protegida (só ADM edita) quando o Portal.gs está no mesmo projeto
function protegerAbaSeDer_(aba) {
  try { return typeof protegerAbaNova_ === "function" ? protegerAbaNova_(aba) : aba; } catch (e) { return aba; }
}

/**
 * Cadeia de preço (código família / ajuste) por subproduto: { mapa: {subproduto|produto: cadeia}, nome: "de onde veio" }.
 * Lê a ABA 482 da planilha (a que as fórmulas dos clusters usam); sem a aba, o arquivo mais recente da pasta APOIO.
 * Cadeia igual ao próprio código (produto sem família) também entra: a Chave fica com o próprio código, como nos clusters.
 */
function lerCadeia_(ss) {
  let raw, nome;
  const aba = ss.getSheetByName(ABA_CADEIA);
  if (aba && aba.getLastRow() > 1) {
    raw = aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getValues();
    nome = `aba ${ABA_CADEIA}`;
  } else {
    const arq = arquivoMaisRecente_(PASTA_APOIO_ID, n => n.toLowerCase().includes("cadeia de pre"));
    if (!arq) throw new Error(`Sem a aba '${ABA_CADEIA}' e sem o arquivo de cadeia de preço na pasta APOIO.`);
    raw = lerArquivoTabela_(arq);
    nome = `arquivo "${arq.getName()}"`;
  }
  return mapaCadeia_(raw, nome);
}
function mapaCadeia_(raw, nome) {
  const lin = acharLinhaCabecalho_(raw, ["IDSUBPRODUTO", "IDCADEIAPRECO"]);
  if (lin < 0) throw new Error(`Cabeçalho (idsubproduto / idcadeiapreco) não encontrado na ${nome}.`);
  const c = indicesPorNome_(raw[lin], ["idproduto", "idsubproduto", "idcadeiapreco"], nome);
  const mapa = {}, familias = {}, produtos = {};
  for (let i = lin + 1; i < raw.length; i++) {
    const subProd = normId_(raw[i][c.idsubproduto]), prod = normId_(raw[i][c.idproduto]), cad = normId_(raw[i][c.idcadeiapreco]);
    if (subProd) produtos[subProd] = 1;
    if (prod) produtos[prod] = 1;
    if (!cad) continue;
    familias[cad] = 1;
    if (subProd) mapa[subProd] = cad;
    if (prod && !mapa[prod]) mapa[prod] = cad;
  }
  return { mapa, nome, raw, lin, familias, produtos };
}
/** Código família direto do arquivo 482 MAIS ATUAL da pasta APOIO (não da aba). */
function lerCadeiaApoio_() {
  const arq = arquivoMaisRecente_(PASTA_APOIO_ID, n => /cadeia de pre|^482/i.test(n));
  if (!arq) throw new Error("Arquivo 482 (cadeia de preço) não encontrado na pasta APOIO.");
  const quando = Utilities.formatDate(arq.getLastUpdated(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
  return mapaCadeia_(lerArquivoTabela_(arq), `arquivo "${arq.getName()}" de ${quando}`);
}

// Acima disto de produtos do 482 faltando no R-DIAS, o relatório veio incompleto (exportado com filtro)
const FALTANDO_RDIAS_LIMITE = 0.10;

/**
 * Confere o R-DIAS com o arquivo 482 (cadeia de preço), que lista todos os produtos ativos.
 * Produto que não está no R-DIAS fica sem custo e sem família na aba IMPOSTO: a linha do cluster
 * não acha o preço, mesmo com ele na BASE LOJA. Devolve o aviso (ou "" se está tudo bem).
 */
function conferirRdiasCom482_(ss, noRelatorio) {
  const fonte = lerCadeia_(ss), raw = fonte.raw, lin = fonte.lin;
  const c = indicesPorNome_(raw[lin], ["idsubproduto", "descricao"], fonte.nome);
  const faltando = {};
  for (let i = lin + 1; i < raw.length; i++) {
    const s = normId_(raw[i][c.idsubproduto]);
    if (s && !noRelatorio.has(s)) faltando[s] = String(raw[i][c.descricao] || "").trim();
  }
  const total = new Set(raw.slice(lin + 1).map(r => normId_(r[c.idsubproduto])).filter(Boolean)).size;
  const n = Object.keys(faltando).length;
  if (!total || n / total < FALTANDO_RDIAS_LIMITE) return "";
  const pct = Math.round(n / total * 100);
  const exemplos = Object.keys(faltando).slice(0, 5).map(s => `${s} ${faltando[s]}`).join("; ");
  return `\n\n⚠️ R-DIAS INCOMPLETO: ${n.toLocaleString("pt-BR")} dos ${total.toLocaleString("pt-BR")} produtos da ${fonte.nome} (${pct}%) ` +
    `não vieram no R-DIAS - IMPOSTOS. Eles ficam sem custo e sem família, e aparecem SEM PREÇO nos clusters. ` +
    `Exporte o R-DIAS de novo sem filtro de produto (todos os produtos, todas as lojas) e rode a atualização outra vez.` +
    `\nExemplos: ${exemplos}.`;
}


// ---------------- PESQUISA BH (portal da pesquisa → aba PESQ BH) ----------------
const PESQUISA_ID       = "COLE_AQUI_O_ID_DA_PLANILHA_DA_PESQUISA"; // CURVA ABC POR CLUSTER E PESQUISA (planilha do portal)
const ABA_PESQ_RESPOSTA = "PESQUISA RESPOSTAS";
const ABA_PESQ_ACEITES  = "PESQUISA ACEITES";
const ABA_PESQ_BH       = "PESQ BH";
const PESQ_CONCORRENTE  = "BH";
const PESQ_LINHA_INICIO = 6; // C = código família · D = preço, a partir desta linha

// data da planilha (Date, "2026-11-09" ou "09/11/2026") -> "2026-11-09" (para achar a última semana)
function diaPesq_(v) {
  if (Object.prototype.toString.call(v) === "[object Date]") return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
  const s = String(v === null || v === undefined ? "" : v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${("0" + m[2]).slice(-2)}-${("0" + m[3]).slice(-2)}`;
  m = s.match(/^(\d{1,2})\D(\d{1,2})\D(\d{4})/);
  if (m) return `${m[3]}-${("0" + m[2]).slice(-2)}-${("0" + m[1]).slice(-2)}`;
  return "";
}

/**
 * Pega as respostas da ÚLTIMA data (coluna A) da aba PESQUISA RESPOSTAS do portal da pesquisa,
 * troca o código do produto pelo CÓDIGO FAMÍLIA (aba 482) e grava na aba PESQ BH:
 * C = código família · D = preço, a partir da linha 6, limpando o que havia antes (só C e D).
 * Fica de fora: "não trabalha" marcado e item sem preço. Família repetida: fica o 1º preço (e avisa).
 */
function atualizarPesquisaBH_() {
  const ss = SpreadsheetApp.openById(PLANILHA_ID);
  const destino = ss.getSheetByName(ABA_PESQ_BH);
  if (!destino) throw new Error(`Aba '${ABA_PESQ_BH}' não encontrada na Batida.`);
  const fonte = SpreadsheetApp.openById(PESQUISA_ID);
  const abaR = fonte.getSheetByName(ABA_PESQ_RESPOSTA);
  if (!abaR || abaR.getLastRow() < 2) throw new Error(`Aba '${ABA_PESQ_RESPOSTA}' vazia ou não encontrada na planilha da pesquisa.`);
  const raw = abaR.getRange(1, 1, abaR.getLastRow(), abaR.getLastColumn()).getValues();
  const lin = acharLinhaCabecalho_(raw, ["SEGUNDA", "CÓD", "PREÇO"]);
  if (lin < 0) throw new Error(`Cabeçalho (SEGUNDA / CÓD / PREÇO) não encontrado na aba '${ABA_PESQ_RESPOSTA}'.`);
  const cab = raw[lin].map(c => semAcento_(c));
  const col = n => cab.indexOf(semAcento_(n));
  const cA = col("SEGUNDA"), cConc = col("CONCORRENTE"), cCod = col("CÓD"), cPreco = col("PREÇO");
  const cNao = cab.findIndex(c => c.indexOf(semAcento_("NÃO TRABA")) === 0);
  const ehBH = r => cConc < 0 || semAcento_(r[cConc]) === semAcento_(PESQ_CONCORRENTE);

  // última data da coluna A (do concorrente BH)
  let ultima = "";
  for (let i = lin + 1; i < raw.length; i++) { const d = diaPesq_(raw[i][cA]); if (d && ehBH(raw[i]) && d > ultima) ultima = d; }
  if (!ultima) throw new Error(`Nenhuma data na coluna A da aba '${ABA_PESQ_RESPOSTA}'.`);

  const fonte482 = lerCadeiaApoio_(), cadeia = fonte482.mapa;
  const porFamilia = {}, ordem = [];
  let lidos = 0, semPreco = 0, naoTrab = 0, repetidas = 0, semFamilia = 0, jaFamilia = 0, convertidos = 0;
  const naoNo482 = [], conflitos = [];
  for (let i = lin + 1; i < raw.length; i++) {
    const r = raw[i];
    if (diaPesq_(r[cA]) !== ultima || !ehBH(r)) continue;
    const cod = normId_(r[cCod]);
    if (!cod) continue;
    lidos++;
    if (cNao >= 0 && String(r[cNao]).trim() && !/^(false|n[aã]o|0)$/i.test(String(r[cNao]).trim())) { naoTrab++; continue; }
    const preco = num_(r[cPreco]);
    if (typeof preco !== "number" || !(preco > 0)) { semPreco++; continue; }
    // o CÓD da pesquisa pode ser o código FAMÍLIA (ex.: 399 = LIMP AZULIM 1L) ou o código do PRODUTO
    let chave;
    if (fonte482.familias[cod]) { chave = cod; jaFamilia++; }                 // já é o código família
    else if (cadeia[cod]) { chave = cadeia[cod]; convertidos++; }             // produto -> família dele
    else { chave = cod; if (fonte482.produtos[cod]) semFamilia++; else naoNo482.push(cod); } // produto sem família: o próprio código
    if (porFamilia[chave] !== undefined) {
      repetidas++;
      if (Math.abs(porFamilia[chave] - preco) > 0.004) conflitos.push(`${chave}: ${porFamilia[chave]} x ${preco}`);
      continue;
    }
    porFamilia[chave] = preco; ordem.push(chave);
  }
  if (!ordem.length) throw new Error(`A pesquisa de ${ultima.split("-").reverse().join("/")} não tem preços para gravar (${lidos} itens lidos).`);

  // limpa só C e D a partir da linha 6 e cola os novos
  const ultimaLinha = Math.max(destino.getLastRow(), PESQ_LINHA_INICIO);
  destino.getRange(PESQ_LINHA_INICIO, 3, ultimaLinha - PESQ_LINHA_INICIO + 1, 2).clearContent();
  const linhas = ordem.map(k => [/^\d+$/.test(k) ? Number(k) : k, porFamilia[k]]);
  const falta = PESQ_LINHA_INICIO + linhas.length - 1 - destino.getMaxRows();
  if (falta > 0) destino.insertRowsAfter(destino.getMaxRows(), falta);
  destino.getRange(PESQ_LINHA_INICIO, 3, linhas.length, 2).setValues(linhas);
  SpreadsheetApp.flush();

  // CONFERÊNCIA: relê C e D da aba e compara linha a linha com o que veio da pesquisa
  const ultimaDepois = Math.max(destino.getLastRow(), PESQ_LINHA_INICIO);
  const lido = destino.getRange(PESQ_LINHA_INICIO, 3, ultimaDepois - PESQ_LINHA_INICIO + 1, 2).getValues();
  const difs = [];
  linhas.forEach((l, i) => {
    const g = lido[i] || ["", ""];
    if (normId_(g[0]) !== normId_(l[0]) || Math.abs(Number(g[1]) - l[1]) > 0.004) difs.push(`linha ${PESQ_LINHA_INICIO + i}: ${g[0]} ${g[1]} (devia ${l[0]} ${l[1]})`);
  });
  const sobra = lido.slice(linhas.length).filter(r => String(r[0]).trim() || String(r[1]).trim()).length;
  if (difs.length || sobra) throw new Error(`CONFERÊNCIA FALHOU na aba ${ABA_PESQ_BH}: ${difs.length} linha(s) diferente(s)` +
    (sobra ? ` e ${sobra} linha(s) antigas sobrando` : "") + `. ${difs.slice(0, 5).join("; ")}. Rode de novo.`);

  const dataBr = ultima.split("-").reverse().join("/");
  let msg = `PESQ BH: ${linhas.length} preços da pesquisa de ${dataBr} gravados (C = código família, D = preço, a partir da linha ${PESQ_LINHA_INICIO}).`;
  msg += `\n✔ Conferido: as ${linhas.length} linhas da aba batem com a pesquisa (código e preço), sem sobra do anterior.`;
  msg += `\n${lidos} itens lidos` + (naoTrab ? ` · ${naoTrab} "não trabalha"` : "") + (semPreco ? ` · ${semPreco} sem preço` : "") + ".";
  msg += `\nCódigos: ${jaFamilia} já eram código família · ${convertidos} produtos trocados pela família · ${semFamilia} produtos sem família (próprio código)` +
    (repetidas ? ` · ${repetidas} da mesma família de outro item (ficou o 1º preço)` : "") + ".";
  if (conflitos.length) msg += `\n⚠️ Mesma família com preços DIFERENTES (ficou o 1º): ${conflitos.slice(0, 8).join("; ")}.`;
  if (naoNo482.length) msg += `\n⚠️ ${naoNo482.length} código(s) da pesquisa não existem no 482 (gravados como vieram): ${naoNo482.slice(0, 10).join(", ")}.`;
  msg += `\nCódigo família: ${fonte482.nome} (pasta APOIO).`;
  msg += avisoPesquisaConcluida_(fonte, ultima);
  return msg;
}

// a pesquisa da semana foi marcada como CONCLUÍDA no portal? (aba PESQUISA ACEITES)
function avisoPesquisaConcluida_(fonte, dia) {
  try {
    const aba = fonte.getSheetByName(ABA_PESQ_ACEITES);
    if (!aba || aba.getLastRow() < 2) return "";
    const v = aba.getRange(1, 1, aba.getLastRow(), Math.min(aba.getLastColumn(), 6)).getValues();
    const cab = v[0].map(c => semAcento_(c)), iConc = cab.indexOf(semAcento_("CONCORRENTE"));
    const iFim = cab.findIndex(c => c.indexOf(semAcento_("CONCLU")) === 0);
    if (iFim < 0) return "";
    const linha = v.slice(1).filter(r => diaPesq_(r[0]) === dia && (iConc < 0 || semAcento_(r[iConc]) === semAcento_(PESQ_CONCORRENTE))).pop();
    return linha && String(linha[iFim]).trim() ? "" : `\n⚠️ A pesquisa de ${dia.split("-").reverse().join("/")} ainda NÃO está marcada como concluída no portal: os preços podem estar incompletos.`;
  } catch (e) { return ""; }
}


// ---------------- PRODUTOS PROMO (Scanntech + Mercafácil + Folheto) ----------------
// Scanntech e Mercafácil: o arquivo exportado MAIS RECENTE salvo na pasta APOIO. Folheto: a planilha do folheto (abas com o período no nome).
const FOLHETO_ID        = "COLE_AQUI_O_ID_DA_PLANILHA_DO_FOLHETO";
const LISTA_EAN_ID      = "COLE_AQUI_O_ID_DA_LISTA_DE_COD_BARRAS"; // "Lista de cód barras" (pasta APOIO)
const ABA_PRODUTOS_REDE = "PRODUTOS DA REDE";                             // na planilha da pesquisa: CÓD · EAN · OUTROS EANS
const PROMO_LINHA_INICIO = 3; // linha 1 = títulos · linha 2 (escondida) fica como está
const ARQ_SCANNTECH  = n => /^promociones/i.test(n);           // "promociones-2026-11-16.xlsx"
const ARQ_MERCAFACIL = n => /ofertas_da_industria/i.test(n);   // "ofertas_da_industria_-_2026-11-01_-_2026-11-30.csv"

function hojeSemHora_() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
// "16/11/2026", "16-11-2026", Date ou nº de série do Excel -> Date (sem hora)
function dataPromo_(v) {
  if (Object.prototype.toString.call(v) === "[object Date]") return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === "number" && v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  const m = String(v || "").trim().match(/^(\d{1,2})\D(\d{1,2})\D(\d{2,4})/);
  if (m) return new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], m[2] - 1, +m[1]);
  const iso = String(v || "").trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return iso ? new Date(+iso[1], iso[2] - 1, +iso[3]) : null;
}
const ddmm_ = d => ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2);
// texto do cabeçalho só com letras/números: "PREÇO\nM.CLUBE" -> "PRECOMCLUBE"
const chaveCab_ = v => semAcento_(v).replace(/[^A-Z0-9]/g, "");

/** EAN -> nosso código: PRODUTOS DA REDE (EAN + outros EANs) e, para o que faltar, a Lista de cód barras da APOIO. */
function mapaEan_() {
  const mapa = {}, so = v => String(v === null || v === undefined ? "" : v).replace(/\D/g, "").replace(/^0+/, "");
  try {
    const aba = SpreadsheetApp.openById(PESQUISA_ID).getSheetByName(ABA_PRODUTOS_REDE);
    const v = aba.getRange(1, 1, aba.getLastRow(), Math.min(aba.getLastColumn(), 6)).getValues();
    const cab = v[0].map(chaveCab_), iCod = cab.findIndex(c => c.indexOf("COD") === 0), iEan = cab.indexOf("EAN"), iOutros = cab.findIndex(c => c.indexOf("OUTROSEAN") === 0);
    v.slice(1).forEach(r => {
      const cod = normId_(r[iCod]); if (!cod) return;
      [r[iEan]].concat(iOutros >= 0 ? String(r[iOutros]).split(/[,;\s\/]+/) : []).map(so).filter(Boolean).forEach(e => { if (!mapa[e]) mapa[e] = cod; });
    });
  } catch (e) { /* segue com a lista da APOIO */ }
  try {
    const v = SpreadsheetApp.openById(LISTA_EAN_ID).getSheets()[0].getDataRange().getValues();
    const cab = v[0].map(chaveCab_), iCod = cab.indexOf("IDSUBPRODUTO"), iEan = cab.indexOf("IDCODBARPROD");
    if (iCod >= 0 && iEan >= 0) v.slice(1).forEach(r => { const e = so(r[iEan]), cod = normId_(r[iCod]); if (e && cod && !mapa[e]) mapa[e] = cod; });
  } catch (e) {}
  if (!Object.keys(mapa).length) throw new Error("Não consegui ler nenhuma base de EAN (PRODUTOS DA REDE nem Lista de cód barras).");
  return { mapa, so };
}

/** Scanntech: promoções ACEITAS e PENDENTES (estas com "PENDENTE · " na descrição) com fim de hoje em diante; EANs -> nosso código. */
function promosScanntech_(eans, hoje, avisos) {
  const arq = arquivoMaisRecente_(PASTA_APOIO_ID, ARQ_SCANNTECH);
  if (!arq) { avisos.push("Scanntech: nenhum arquivo 'promociones…' na pasta APOIO."); return { linhas: [], txt: "" }; }
  const raw = lerArquivoTabela_(arq);
  const lin = raw.findIndex((r, i) => i < 10 && r.map(chaveCab_).indexOf("EANS") >= 0);
  if (lin < 0) throw new Error(`Scanntech: '${arq.getName()}' não tem a coluna Eans.`);
  const cab = raw[lin].map(chaveCab_), ix = n => cab.indexOf(n);
  const iTit = ix("TITULO"), iIni = ix("DATADESDE"), iFim = ix("DATAATE"), iEans = ix("EANS"), iSt = ix("STATUS");
  const saida = [], status = {}, semProduto = {}, semEan = {};
  raw.slice(lin + 1).forEach(r => {
    const st = semAcento_(r[iSt]); status[st] = (status[st] || 0) + 1;
    if (st !== "ACEITA" && st !== "PENDENTE") return; // rejeitada fica fora; pendente entra marcada (o comprador vê que ainda não foi aceita)
    const titulo = (st === "PENDENTE" ? "PENDENTE · " : "") + String(r[iTit]).trim();
    const ini = dataPromo_(r[iIni]), fim = dataPromo_(r[iFim]);
    if (!fim || fim < hoje) return;
    let achou = 0;
    String(r[iEans]).split(/[,;\s]+/).map(eans.so).filter(Boolean).forEach(e => {
      const cod = eans.mapa[e];
      if (!cod) { semEan[e] = 1; return; }
      achou++; saida.push([titulo, ini, fim, cod, "SCANNTECH"]);
    });
    if (!achou && st === "ACEITA") semProduto[titulo] = 1;
  });
  const quando = Utilities.formatDate(arq.getLastUpdated(), Session.getScriptTimeZone(), "dd/MM HH:mm");
  const nAceitas = status["ACEITA"] || 0, nPend = status["PENDENTE"] || 0;
  let txt = `Scanntech ('${arq.getName()}' de ${quando}): ${nAceitas} linha(s) aceitas · ${nPend} pendentes (marcadas "PENDENTE")`;
  if (!nAceitas && !status["REJEITADA"]) avisos.push(`Scanntech: o arquivo veio só com ${Object.keys(status).join(" / ")} — confira se no site o Status estava em "Todos" antes de Baixar Excel.`);
  const nSemEan = Object.keys(semEan).length;
  if (nSemEan) txt += ` · ${nSemEan} EAN(s) da indústria que não temos cadastrados (ficam de fora)`;
  const sp = Object.keys(semProduto);
  if (sp.length) avisos.push(`Scanntech: ${sp.length} promoção(ões) sem nenhum produto nosso pelo EAN: ${sp.slice(0, 5).join(" | ")}${sp.length > 5 ? " …" : ""}`);
  return { linhas: saida, txt };
}

/** Mercafácil: ofertas Ativas/Agendadas e aceitas; SKU = nosso código. */
function promosMercafacil_(hoje, avisos) {
  const arq = arquivoMaisRecente_(PASTA_APOIO_ID, ARQ_MERCAFACIL);
  if (!arq) { avisos.push("Mercafácil: nenhum arquivo 'ofertas_da_industria…' na pasta APOIO."); return { linhas: [], txt: "" }; }
  const raw = lerArquivoTabela_(arq);
  const lin = raw.findIndex((r, i) => i < 10 && r.map(chaveCab_).indexOf("SKU") >= 0);
  if (lin < 0) throw new Error(`Mercafácil: '${arq.getName()}' não tem a coluna SKU.`);
  const cab = raw[lin].map(chaveCab_), ix = n => cab.indexOf(n);
  const iSku = ix("SKU"), iCamp = ix("NOMECAMPANHA"), iIni = ix("DATAINICIO"), iFim = ix("DATAFIM"), iSt = ix("STATUS"), iProp = ix("STATUSDAPROPOSTA");
  const saida = [];
  raw.slice(lin + 1).forEach(r => {
    const st = semAcento_(r[iSt]);
    if (st && st !== "ATIVA" && st !== "AGENDADA") return;
    if (iProp >= 0 && r[iProp] && semAcento_(r[iProp]) !== "ACEITA") return;
    const ini = dataPromo_(r[iIni]), fim = dataPromo_(r[iFim]), cod = normId_(r[iSku]);
    if (!cod || !fim || fim < hoje) return;
    saida.push([String(r[iCamp]).trim(), ini, fim, cod, "MERCAFÁCIL"]);
  });
  const quando = Utilities.formatDate(arq.getLastUpdated(), Session.getScriptTimeZone(), "dd/MM HH:mm");
  return { linhas: saida, txt: `Mercafácil ('${arq.getName()}' de ${quando})` };
}

// período no nome da aba do folheto: "12/11 A 15/11", "12.11 a 15.11.2026", "12-11-2026 Á 15-11-2026"…
function periodoNoTexto_(t) {
  const ds = [...String(t || "").matchAll(/(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?/g)];
  if (ds.length < 2) return null;
  const hoje = hojeSemHora_();
  const mk = m => {
    let ano = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : hoje.getFullYear();
    let d = new Date(ano, m[2] - 1, +m[1]);
    if (!m[3] && d - hoje > 200 * 86400000) d = new Date(ano - 1, m[2] - 1, +m[1]); // sem ano: dezembro visto em janeiro
    return d;
  };
  const ini = mk(ds[0]), fim = mk(ds[1]);
  if (fim < ini) fim.setFullYear(fim.getFullYear() + 1); // 29/12 A 04/01
  return { ini, fim };
}

/** Folheto: cada aba de CÓDIGOS ("COD" no nome) com o período NO NOME ainda valendo; código = COD.INTERNO. */
function promosFolheto_(hoje, avisos) {
  let ss;
  try { ss = SpreadsheetApp.openById(FOLHETO_ID); } catch (e) { avisos.push("Folheto: sem acesso à planilha do folheto (" + e.message + ")."); return { linhas: [], txt: "" }; }
  const saida = [], usadas = [];
  ss.getSheets().forEach(aba => {
    const nome = aba.getName();
    if (!/COD/.test(semAcento_(nome))) return; // só as abas de CÓDIGOS (a aba geral do folheto fica de fora)
    const per = periodoNoTexto_(nome); // o período vem SÓ do nome da aba
    if (!per || per.fim < hoje || aba.getLastRow() < 3) return;
    const v = aba.getRange(1, 1, aba.getLastRow(), Math.min(aba.getLastColumn(), 20)).getDisplayValues();
    const lin = v.findIndex((r, i) => i < 6 && r.map(chaveCab_).some(c => c.indexOf("CODINTERNO") === 0));
    if (lin < 0) { avisos.push(`Folheto: aba '${nome}' tem período mas não tem a coluna COD.INTERNO.`); return; }
    const cab = v[lin].map(chaveCab_), iCod = cab.findIndex(c => c.indexOf("CODINTERNO") === 0);
    const iClube = cab.findIndex(c => c.indexOf("MCLUBE") >= 0), iVenda = cab.findIndex(c => c.indexOf("PRECOVENDA") === 0), iDe = cab.findIndex(c => c === "DE");
    let n = 0;
    v.slice(lin + 1).forEach(r => {
      const cod = normId_(r[iCod]);
      if (!cod || !/^\d+$/.test(cod)) return;
      const preco = [iClube >= 0 && String(r[iClube]).trim() ? "CLUBE R$ " + String(r[iClube]).replace(/R\$\s*/, "").trim() : "",
        iVenda >= 0 && String(r[iVenda]).trim() ? "R$ " + String(r[iVenda]).replace(/R\$\s*/, "").trim() : ""].filter(Boolean).join(" · ");
      const de = iDe >= 0 && String(r[iDe]).trim() ? "DE " + String(r[iDe]).trim() + " " : "";
      // nome da aba na descrição: com 2 folhetos ativos ao mesmo tempo, o comprador sabe de qual veio
      saida.push([`FOLHETO · ${nome.trim().slice(0, 60)}${preco ? " · " + de + "POR " + preco : ""}`, per.ini, per.fim, cod, "FOLHETO"]);
      n++;
    });
    usadas.push(`'${nome}' (${n})`);
  });
  if (!usadas.length) avisos.push("Folheto: nenhuma aba de CÓDIGOS com período (no nome) valendo de hoje em diante.");
  return { linhas: saida, txt: `Folheto: aba(s) ${usadas.join(", ") || "—"}` };
}

/** A aba PRODUTOS PROMO da Batida (pelo nome; senão a aba com CODIGO + PLATAFORMA nos títulos). */
function abaProdutosPromo_(ss) {
  let aba = ss.getSheets().find(s => /PRODUTOS PROMO/.test(semAcento_(s.getName())));
  if (!aba) aba = ss.getSheets().find(s => { const c = s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0].map(chaveCab_); return c.indexOf("CODIGO") >= 0 && c.indexOf("PLATAFORMA") >= 0; });
  if (!aba) throw new Error("Aba PRODUTOS PROMO não encontrada na Batida.");
  return aba;
}

/**
 * Carrega na aba PRODUTOS PROMO os produtos com promoção ATIVA ou PROGRAMADA (fim de hoje em diante) das 3 fontes:
 * A = descrição · B = início · C = fim · E = código do produto · P = plataforma (fonte) · Q = período.
 * Limpa antes só essas 6 colunas a partir da linha 3; as outras (escondidas) ficam como estão.
 */
function atualizarProdutosPromo_() {
  const ss = SpreadsheetApp.openById(PLANILHA_ID);
  const aba = abaProdutosPromo_(ss);
  const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(chaveCab_);
  const col = {};
  [["desc", "DESCRICAOPROMO"], ["ini", "INICIO"], ["fim", "FIM"], ["cod", "CODIGO"], ["plat", "PLATAFORMA"], ["per", "PERIODO"]].forEach(([k, n]) => {
    const j = cab.indexOf(n); if (j < 0) throw new Error(`Aba ${aba.getName()}: coluna ${n} não encontrada na linha 1.`); col[k] = j + 1;
  });
  const hoje = hojeSemHora_(), avisos = [];
  const eans = mapaEan_();
  const sc = promosScanntech_(eans, hoje, avisos), mf = promosMercafacil_(hoje, avisos), fo = promosFolheto_(hoje, avisos);

  // uma linha por fonte + produto + período + descrição (as exportações repetem a mesma oferta em cada loja)
  const vistos = {}, linhas = [];
  [].concat(sc.linhas || [], mf.linhas || [], fo.linhas || []).forEach(l => {
    const k = [l[4], l[3], +l[1], +l[2], l[0]].join("|");
    if (vistos[k]) return; vistos[k] = 1;
    linhas.push({ desc: l[0], ini: l[1], fim: l[2], cod: /^\d+$/.test(l[3]) ? Number(l[3]) : l[3], plat: l[4],
      per: (l[1] ? ddmm_(l[1]) : "?") + " A " + ddmm_(l[2]) });
  });
  linhas.sort((a, b) => a.plat.localeCompare(b.plat) || a.fim - b.fim || String(a.desc).localeCompare(String(b.desc)));
  if (!linhas.length) throw new Error("Nenhuma promoção ativa ou programada encontrada nas 3 fontes. " + avisos.join(" "));

  // limpa só as 6 colunas e grava
  const ult = Math.max(aba.getLastRow(), PROMO_LINHA_INICIO), n = linhas.length;
  Object.keys(col).forEach(k => aba.getRange(PROMO_LINHA_INICIO, col[k], ult - PROMO_LINHA_INICIO + 1, 1).clearContent());
  const falta = PROMO_LINHA_INICIO + n - 1 - aba.getMaxRows();
  if (falta > 0) aba.insertRowsAfter(aba.getMaxRows(), falta);
  Object.keys(col).forEach(k => aba.getRange(PROMO_LINHA_INICIO, col[k], n, 1).setValues(linhas.map(l => [l[k] === undefined ? "" : l[k]])));
  // colunas escondidas com fórmula: estende a fórmula da 1ª linha até a última promoção
  const nCol = aba.getLastColumn(), usadas = Object.keys(col).map(k => col[k]);
  const f1 = aba.getRange(PROMO_LINHA_INICIO, 1, 1, nCol).getFormulasR1C1()[0];
  f1.forEach((f, j) => {
    if (!f || usadas.indexOf(j + 1) >= 0 || n < 2) return;
    aba.getRange(PROMO_LINHA_INICIO + 1, j + 1, n - 1, 1).setFormulasR1C1(Array.from({ length: n - 1 }, () => [f]));
  });
  SpreadsheetApp.flush();

  // CONFERÊNCIA: relê código e plataforma e compara linha a linha
  const ultDepois = Math.max(aba.getLastRow(), PROMO_LINHA_INICIO);
  const lidoCod = aba.getRange(PROMO_LINHA_INICIO, col.cod, ultDepois - PROMO_LINHA_INICIO + 1, 1).getValues();
  const lidoPlat = aba.getRange(PROMO_LINHA_INICIO, col.plat, ultDepois - PROMO_LINHA_INICIO + 1, 1).getValues();
  const difs = linhas.filter((l, i) => normId_((lidoCod[i] || [""])[0]) !== normId_(l.cod) || String((lidoPlat[i] || [""])[0]) !== l.plat).length;
  const sobra = lidoCod.slice(n).filter(r => String(r[0]).trim()).length;
  if (difs || sobra) throw new Error(`CONFERÊNCIA FALHOU na aba ${aba.getName()}: ${difs} linha(s) diferente(s), ${sobra} antigas sobrando. Rode de novo.`);
  try { CacheService.getScriptCache().removeAll(["promos_lista", "aba_promocoes"]); } catch (e) {} // o site relê as promoções

  const conta = p => linhas.filter(l => l.plat === p).length;
  let msg = `PRODUTOS PROMO: ${n} produto(s) em promoção ativa ou programada gravados a partir da linha ${PROMO_LINHA_INICIO}.`;
  msg += `\n✔ Conferido: as ${n} linhas da aba batem (código e fonte), sem sobra do anterior.`;
  msg += `\n• SCANNTECH: ${conta("SCANNTECH")}${sc.txt ? " — " + sc.txt : ""}\n• MERCAFÁCIL: ${conta("MERCAFÁCIL")}${mf.txt ? " — " + mf.txt : ""}\n• FOLHETO: ${conta("FOLHETO")}${fo.txt ? " — " + fo.txt : ""}`;
  if (avisos.length) msg += "\n⚠️ " + avisos.join("\n⚠️ ");
  return msg;
}


/**
 * Monta a aba BASE LOJA a partir do arquivo de preço mais recente da pasta PREÇO,
 * com cluster (aba Regras) e cadeia de preço (arquivo da pasta APOIO).
 */
function atualizarBaseLoja_() {
  const ss = SpreadsheetApp.openById(PLANILHA_ID);
  const shBaseLoja = acharAba_(ss, ["BASE LOJA", "Base Lojas", "BASE LOJAS"]);
  if (!shBaseLoja) throw new Error("A aba 'BASE LOJA' não foi encontrada na planilha.");
  const mapCluster = lerClusters_(ss);

  // 1. Cadeia de preço: da ABA 482 da planilha — a mesma que as linhas dos clusters usam para montar a Chave.
  //    (O arquivo da pasta APOIO só é usado se a aba não existir; os dois podem estar diferentes.)
  let msg482; // traz o 482 novo da pasta APOIO para a aba, se mudou (se der problema, segue com a aba como está)
  try { msg482 = sincronizar482_(ss); } catch (e) { msg482 = "\n482: " + e.message; }
  const fonteCadeia = lerCadeia_(ss);
  const mapCadeia = fonteCadeia.mapa;

  // 2. Arquivo de PREÇO mais recente (qualquer nome): Planilha Google, .txt ou .csv de qualquer tamanho
  const arqPreco = arquivoMaisRecente_(PASTA_PRECO_ID, () => true);
  if (!arqPreco) throw new Error("Nenhum arquivo encontrado na pasta PREÇO.");
  const t0 = Date.now();

  const cabecalho = [
    "Chave", "Cluster", "Cód Ajuste", "Cadeia de preço", "IDSUBPRODUTO",
    "IDCODBARPROD", "DESCRICAOPRODUTO", "IDEMPRESA", "VALPRECOVAREJO",
    "CUSTOGERENCIAL", "CUSTOULTIMACOMPRA"
  ];
  const porChave = {};   // Chave -> linha de maior CUSTOULTIMACOMPRA (modo resumido, se não couber tudo)
  const todas = [];      // todas as linhas do arquivo (lojas sem cluster entram sem Chave)
  const semCluster = new Set();
  let cP = null, nColPreco = 0, lidas = 0, quebradas = 0, sobrando = 0, comCadeia = 0, ignoradas = 0, arquivoCortado = false;

  const processar = row => {
    if (!cP) { // ainda procurando o cabeçalho
      const cab = row.map(c => semAcento_(c));
      if (!cab.includes("IDSUBPRODUTO") || !cab.includes("IDEMPRESA")) return;
      cP = indicesPorNome_(row, [
        "IDSUBPRODUTO", "IDCODBARPROD", "DESCRICAOPRODUTO", "IDEMPRESA",
        "VALPRECOVAREJO", "CUSTOGERENCIAL", "CUSTOULTIMACOMPRA"
      ], arqPreco.getName());
      nColPreco = row.length;
      return;
    }
    if (row.length < nColPreco) { if (row.join("").trim()) quebradas++; return; } // linha cortada
    lidas++;
    if (row.length > nColPreco) { // vírgula usada ao mesmo tempo para separar colunas e nos preços
      sobrando++;
      if (lidas >= 200 && sobrando > lidas / 2) {
        throw new Error(`'${arqPreco.getName()}' usa vírgula para separar as colunas E nos preços (ex.: 7,490000), ` +
          "então não dá para saber onde cada valor começa. Exporte em .txt (separado por tabulação) ou .csv separado por ponto e vírgula (;).");
      }
      return;
    }
    const idSubProduto = row[cP.IDSUBPRODUTO];
    if (vazio_(idSubProduto)) return;

    const subProdStr = normId_(idSubProduto);
    const idEmpresa  = normId_(row[cP.IDEMPRESA]);
    if (LOJAS_IGNORADAS.includes(idEmpresa)) { ignoradas++; return; }
    const cluster    = mapCluster[idEmpresa] || "";
    if (!cluster) semCluster.add(idEmpresa);
    const cadeiaPreco = mapCadeia[subProdStr] || "";
    const codAjuste = cadeiaPreco || subProdStr;
    const chave = cluster ? `${cluster}_${codAjuste}` : "";
    const custoUlt = num_(row[cP.CUSTOULTIMACOMPRA]) || 0;
    const linha = [
      chave, cluster, idValor_(codAjuste), idValor_(cadeiaPreco), idValor_(subProdStr),
      idValor_(row[cP.IDCODBARPROD]),
      String(row[cP.DESCRICAOPRODUTO] || "").trim(),
      idValor_(idEmpresa),
      num_(row[cP.VALPRECOVAREJO]),
      num_(row[cP.CUSTOGERENCIAL]),
      custoUlt
    ];
    if (!UMA_LINHA_POR_CHAVE) todas.push(linha);
    if (chave) { const atual = porChave[chave]; if (!atual || atual[10] < custoUlt) porChave[chave] = linha; }
  };

  if (arqPreco.getMimeType() === MimeType.GOOGLE_SHEETS) {
    lerArquivoTabela_(arqPreco).forEach(processar);
  } else if (/spreadsheetml|ms-excel/.test(arqPreco.getMimeType())) {
    throw new Error(`'${arqPreco.getName()}' é Excel (.xlsx). Exporte em .txt ou .csv (;), ou salve como Planilha Google.`);
  } else {
    arquivoCortado = lerTextoGrande_(arqPreco, processar);
  }
  if (!cP) throw new Error(`Cabeçalho (IDSUBPRODUTO / IDEMPRESA) não encontrado em '${arqPreco.getName()}'.`);
  Logger.log(`Leitura do arquivo de preço: ${lidas} linhas em ${Math.round((Date.now() - t0) / 1000)} s`);

  // 3. O que cabe na planilha (limite do Google: 10 milhões de células, contando as outras abas)?
  //    1º todas as linhas · 2º todas as linhas das lojas COM cluster (as outras não têm Chave, nenhuma fórmula as acha)
  //    · 3º uma linha por Chave. Nos três a busca pela Chave acha a mesma linha (maior custo da última compra).
  const resumo = Object.keys(porChave).map(k => porChave[k]);
  let modo = UMA_LINHA_POR_CHAVE ? "resumido" : "todas", celulasOutras = 0;
  const abasGrandes = [];
  if (modo === "todas") {
    ss.getSheets().forEach(s => {
      if (s.getName() === shBaseLoja.getName()) return;
      const n = s.getMaxRows() * s.getMaxColumns();
      celulasOutras += n; abasGrandes.push([s.getName(), n]);
    });
    const cabe = linhas => celulasOutras + (linhas + 1) * cabecalho.length <= LIMITE_CELULAS - FOLGA_CELULAS;
    const nComCluster = todas.reduce((n, l) => n + (l[0] ? 1 : 0), 0);
    if (!cabe(todas.length)) modo = cabe(nComCluster) ? "comCluster" : "resumido";
  }
  const output = modo === "todas" ? todas : modo === "comCluster" ? todas.filter(l => l[0]) : resumo;
  output.forEach(l => { if (l[3] !== "") comCadeia++; });
  output.sort((a, b) => b[10] - a[10]); // maior custo da última compra primeiro (a busca pela Chave pega esta)
  naoEsvaziar_(shBaseLoja, output.length, arqPreco, 0); // só barra arquivo vazio (o tamanho da BASE LOJA varia de propósito)
  gravarAba_(shBaseLoja, cabecalho, output, true);

  if (typeof novaVersaoCustoGer_ === "function") novaVersaoCustoGer_(); // o site relê o custo gerencial
  let msg = `BASE LOJA: ${output.length} linhas gravadas de ${lidas} lidas (arquivo "${arqPreco.getName()}"; ${comCadeia} com cadeia de preço, ${fonteCadeia.nome}).` + msg482;
  if (modo !== "todas" && !UMA_LINHA_POR_CHAVE) {
    const top = abasGrandes.sort((a, b) => b[1] - a[1]).slice(0, 4)
      .map(a => `${a[0]} (${(a[1] / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi)`).join(", ");
    msg += `\nTodas as ${todas.length} linhas não cabem: as outras abas já usam ${celulasOutras.toLocaleString("pt-BR")} das 10 milhões de células do Google ` +
      `(as que mais ocupam: ${top}). ` + (modo === "comCluster"
        ? "Gravados todos os produtos das lojas COM cluster; só as lojas sem cluster (que não têm Chave) ficaram de fora."
        : "Gravada uma linha por Chave (a loja do cluster com maior custo) — é a linha que as fórmulas buscam.") +
      " Para caber tudo, apague as linhas e colunas vazias dessas abas.";
  } else if (modo === "resumido") msg += "\n(Uma linha por Chave: fica a loja do cluster com maior custo da última compra.)";
  const resumido = modo !== "todas";
  if (ignoradas) msg += `\nLoja(s) ${LOJAS_IGNORADAS.join(", ")} desconsiderada(s): ${ignoradas} linhas.`;
  if (arquivoCortado) msg += "\nAtenção: o arquivo de preço termina cortado (exportação incompleta) — exporte de novo do sistema.";
  if (quebradas) msg +=`\nAtenção: ${quebradas} linha(s) incompleta(s) no arquivo de preço foram ignoradas — confira se a exportação terminou.`;
  if (sobrando) msg += `\nAtenção: ${sobrando} linha(s) com colunas a mais foram ignoradas.`;
  if (Object.keys(mapCadeia).length === 0) msg += "\nAtenção: nenhuma cadeia de preço foi lida do arquivo da pasta APOIO.";
  if (semCluster.size) msg += resumido
    ? `\nAtenção: lojas sem cluster na aba Regras (ficaram de fora): ${[...semCluster].join(", ")}.`
    : `\nLojas sem cluster na aba Regras (coladas sem Chave): ${[...semCluster].join(", ")}.`;
  Logger.log(msg);
  return msg;
}

/**
 * Lê um arquivo de texto (.txt/.csv) do Drive em partes de 30 MB — assim passa do limite de 50 MB do Google —
 * e entrega cada linha já separada em colunas para "aoLer". Descobre sozinho o separador e a codificação.
 */
function lerTextoGrande_(arquivo, aoLer) {
  const PARTE = 30 * 1024 * 1024;
  const tamanho = arquivo.getSize();
  const url = `https://www.googleapis.com/drive/v3/files/${arquivo.getId()}?alt=media&supportsAllDrives=true`;
  const token = ScriptApp.getOAuthToken();
  let inicio = 0, charset = null, sep = null, pendente = "", cortado = false;

  while (inicio < tamanho) {
    const fim = Math.min(inicio + PARTE, tamanho) - 1;
    const resp = UrlFetchApp.fetch(url, {
      headers: { Authorization: "Bearer " + token, Range: `bytes=${inicio}-${fim}` },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() >= 300) {
      throw new Error(`Erro ${resp.getResponseCode()} ao baixar '${arquivo.getName()}': ${resp.getContentText().slice(0, 200)}`);
    }
    const blob = resp.getBlob();
    let texto = blob.getDataAsString(charset || "UTF-8");
    if (!charset) { // relatórios do ERP costumam vir em ISO-8859-1
      const ate = texto.lastIndexOf("\n");
      charset = texto.slice(0, ate > 0 ? ate : texto.length).includes("�") ? "ISO-8859-1" : "UTF-8";
      if (charset !== "UTF-8") texto = blob.getDataAsString(charset);
    }

    // bytes nulos = fim dos dados (exportação que não terminou deixa o resto do arquivo "vazio")
    const nulo = texto.indexOf("\u0000");
    if (nulo >= 0) { texto = texto.slice(0, nulo); cortado = true; }
    const ultimaParte = nulo >= 0 || fim + 1 >= tamanho;
    if (ultimaParte) {
      inicio = tamanho;
    } else { // corta na última quebra de linha; o resto vem na próxima parte
      const corte = texto.lastIndexOf("\n") + 1;
      if (corte <= 0) throw new Error(`'${arquivo.getName()}' tem uma linha maior que 30 MB — o arquivo parece corrompido.`);
      texto = texto.slice(0, corte);
      inicio += charset === "UTF-8" ? bytesUtf8_(texto) : texto.length;
    }

    if (!sep) texto = texto.replace(/^﻿/, "");
    const linhas = texto.split("\n");
    if (!ultimaParte) linhas.pop(); // depois do último "\n" não sobra nada

    for (let i = 0; i < linhas.length; i++) {
      let l = linhas[i].replace(/\r$/, "");
      if (pendente) { l = pendente + "\n" + l; pendente = ""; }
      if (!l.trim()) continue;
      if (!sep) sep = ["\t", ";", "|", ","].reduce((m, s) => l.split(s).length > l.split(m).length ? s : m, ",");
      if (l.indexOf('"') < 0) { aoLer(l.split(sep)); continue; }
      if ((l.split('"').length - 1) % 2) { pendente = l; continue; } // aspas abertas: a linha continua na próxima
      aoLer(separarComAspas_(l, sep));
    }
  }
  if (pendente) aoLer(separarComAspas_(pendente, sep));
  return cortado; // true = o arquivo terminava em bytes nulos (exportação incompleta)
}

/** Separa uma linha em colunas respeitando campos entre aspas. */
function separarComAspas_(linha, sep) {
  const out = [];
  let campo = "", aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"') { if (linha[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { out.push(campo); campo = ""; }
    else campo += c;
  }
  out.push(campo);
  return out;
}

/** Quantos bytes o texto ocupa em UTF-8. */
function bytesUtf8_(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; }
    else n += 3;
  }
  return n;
}


/* ===================== Funções de apoio ===================== */

/** De-para Empresa -> Cluster da aba Regras (colunas COD EMPRESA / CLUSTER; se não achar pelo nome, F e G). */
function lerClusters_(ss) {
  const sh = acharAba_(ss, ["Regras"]);
  if (!sh) throw new Error("A aba 'Regras' não foi encontrada na planilha.");
  const dados = sh.getDataRange().getValues();

  let colEmp = 5, colCl = 6, inicio = 1; // padrão: F e G, dados a partir da linha 2
  for (let i = 0; i < Math.min(dados.length, 10); i++) {
    const cab = dados[i].map(c => semAcento_(c));
    for (let j = 0; j < cab.length - 1; j++) {
      if ((cab[j] === "COD EMPRESA" || cab[j] === "COD. EMPRESA") && cab[j + 1] === "CLUSTER") {
        colEmp = j; colCl = j + 1; inicio = i + 1; i = dados.length; break;
      }
    }
  }

  const map = {};
  for (let i = inicio; i < dados.length; i++) {
    const emp = normId_(dados[i][colEmp]);
    const cl  = String(dados[i][colCl] || "").trim();
    if (emp && cl) map[emp] = cl;
  }
  if (!Object.keys(map).length) throw new Error("Nenhuma loja/cluster encontrada na aba 'Regras' (colunas COD EMPRESA e CLUSTER).");
  return map;
}

/** Acha uma aba pelo nome, sem diferenciar maiúsculas/acentos/espaços. */
function acharAba_(ss, nomes) {
  const alvos = nomes.map(n => semAcento_(n));
  return ss.getSheets().find(s => alvos.includes(semAcento_(s.getName()))) || null;
}

/** Arquivo mais recente da pasta cujo nome passa no filtro (ignora atalhos e pastas). */
function arquivoMaisRecente_(pastaId, filtro) {
  const arquivos = DriveApp.getFolderById(pastaId).getFiles();
  let alvo = null, data = new Date(0);
  while (arquivos.hasNext()) {
    const f = arquivos.next();
    if (f.getMimeType() === MimeType.SHORTCUT) continue;
    if (!filtro(f.getName().trim())) continue;
    if (f.getLastUpdated() > data) { data = f.getLastUpdated(); alvo = f; }
  }
  return alvo;
}

/** Lê Planilha Google (aba indicada ou a 1ª) ou arquivo texto/CSV (descobre o separador sozinho). */
function lerArquivoTabela_(arquivo, nomeAba) {
  const tipo = arquivo.getMimeType();
  if (tipo === MimeType.GOOGLE_SHEETS) {
    const ss = SpreadsheetApp.openById(arquivo.getId());
    let sh = nomeAba ? acharAba_(ss, [nomeAba]) : null;
    if (!sh) sh = ss.getSheets()[0];
    return sh.getDataRange().getValues();
  }
  if (/spreadsheetml/.test(tipo) || /\.xlsx$/i.test(arquivo.getName())) return lerXlsx_(arquivo.getBlob());
  if (/ms-excel/.test(tipo)) {
    throw new Error(`'${arquivo.getName()}' é Excel antigo (.xls). Abra no Drive e use Arquivo › Salvar como Planilhas Google, ou exporte em .xlsx/.csv.`);
  }

  if (arquivo.getSize() > 50 * 1024 * 1024) {
    throw new Error(`'${arquivo.getName()}' tem ${Math.round(arquivo.getSize() / 1048576)} MB — o Google só lê até 50 MB. ` +
      "Provavelmente a exportação não terminou direito: exporte de novo do sistema.");
  }

  // Texto: tenta UTF-8; se aparecer caractere inválido, lê como ISO-8859-1 (padrão dos relatórios do ERP)
  let texto = arquivo.getBlob().getDataAsString("UTF-8");
  if (texto.includes("�")) texto = arquivo.getBlob().getDataAsString("ISO-8859-1");
  texto = texto.replace(/^﻿/, "").replace(/\u0000+/g, ""); // tira o "lixo" (bytes nulos) de exportação incompleta

  const primeira = texto.split(/\r?\n/).find(l => l.trim()) || "";
  const sep = ["\t", ";", "|", ","].reduce((melhor, s) =>
    primeira.split(s).length > primeira.split(melhor).length ? s : melhor, ",");
  return Utilities.parseCsv(texto, sep);
}

/**
 * Lê a 1ª aba de um .xlsx sem converter o arquivo (o .xlsx é um zip de XMLs): devolve a matriz de valores.
 * Textos vêm como texto, números como número (datas do Excel ficam como número de série).
 */
function lerXlsx_(blob) {
  const partes = {};
  Utilities.unzip(blob.setContentType("application/zip")).forEach(p => { partes[p.getName()] = p; });
  const xml = n => partes[n] ? partes[n].getDataAsString("UTF-8") : "";
  const des = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, c) => String.fromCharCode(+c)).replace(/&amp;/g, "&");
  const textos = xml("xl/sharedStrings.xml").split("<si>").slice(1)
    .map(si => des((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join("")));
  // 1ª aba: a que o workbook lista primeiro
  const wb = xml("xl/workbook.xml"), rels = xml("xl/_rels/workbook.xml.rels");
  const rid = (wb.match(/<sheet [^>]*r:id="([^"]+)"/) || [])[1];
  let alvo = rid ? (rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`)) || [])[1] : "";
  alvo = alvo ? "xl/" + alvo.replace(/^\/?xl\//, "") : Object.keys(partes).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const folha = xml(alvo);
  if (!folha) throw new Error("Não consegui ler o .xlsx (aba não encontrada). Exporte de novo ou salve como Planilhas Google.");
  const col = c => c.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const linhas = [];
  let largura = 0;
  for (const r of folha.matchAll(/<row [^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const l = [];
    for (const c of r[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = (c[2].match(/t="(\w+)"/) || [])[1], v = ((c[3] || "").match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const is = ((c[3] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      l[col(c[1])] = t === "s" ? textos[+v] : t === "inlineStr" ? des(is || "") : t === "str" ? des(v || "")
        : v === undefined ? "" : (isNaN(+v) ? des(v) : +v);
    }
    linhas[+r[1] - 1] = l;
    largura = Math.max(largura, l.length);
  }
  return Array.from(linhas, l => Array.from({ length: largura }, (_, j) => (l && l[j] !== undefined ? l[j] : "")));
}

/** Primeira linha (entre as 10 primeiras) que tem todos os nomes pedidos. */
function acharLinhaCabecalho_(dados, nomes) {
  const alvos = nomes.map(n => semAcento_(n));
  for (let i = 0; i < Math.min(dados.length, 10); i++) {
    const cab = dados[i].map(c => semAcento_(c));
    if (alvos.every(a => cab.includes(a))) return i;
  }
  return -1;
}

/** { nome: índice } para cada coluna; avisa quais não existem no arquivo. */
function indicesPorNome_(linhaCab, nomes, arquivo) {
  const cab = linhaCab.map(c => semAcento_(c));
  const idx = {}, faltando = [];
  nomes.forEach(n => {
    const j = cab.indexOf(semAcento_(n));
    if (j < 0) faltando.push(n); else idx[n] = j;
  });
  if (faltando.length) throw new Error(`Colunas não encontradas em '${arquivo}': ${faltando.join(", ")}`);
  return idx;
}

/**
 * Limpa a aba e grava cabeçalho + dados.
 * Usa o serviço avançado "Google Sheets API" (muito mais rápido em bases grandes),
 * em blocos de 20 mil linhas; se o serviço não estiver ativado, usa o setValues em blocos.
 */
/**
 * PROTEÇÃO antes de regravar uma aba inteira: arquivo sem nenhuma linha, ou com bem menos linhas que a aba tem hoje
 * (fração mínima; 0 = só barra o vazio), é sinal de arquivo vazio ou ainda sendo exportado — a aba continua como está.
 */
function naoEsvaziar_(sh, novas, arquivo, fracaoMin) {
  const atuais = Math.max(0, sh.getLastRow() - 1);
  const nome = arquivo && arquivo.getName ? arquivo.getName().trim() : "arquivo";
  const quando = arquivo && arquivo.getLastUpdated ? Utilities.formatDate(arquivo.getLastUpdated(), Session.getScriptTimeZone(), "dd/MM HH:mm") : "";
  if (!novas) throw new Error(`O arquivo "${nome}"${quando ? " (de " + quando + ")" : ""} veio SEM NENHUMA LINHA de produto: a aba ${sh.getName()} NÃO foi apagada e continua como estava. ` +
    `Se o arquivo ainda estava sendo exportado, espere terminar e rode de novo.`);
  if (fracaoMin && atuais > 1000 && novas < atuais * fracaoMin)
    throw new Error(`O arquivo "${nome}"${quando ? " (de " + quando + ")" : ""} tem só ${novas.toLocaleString("pt-BR")} linhas, e a aba ${sh.getName()} tem hoje ${atuais.toLocaleString("pt-BR")}: ` +
      `parece incompleto (ainda sendo exportado?). A aba NÃO foi trocada. Confira o arquivo e rode de novo.`);
}

// Abas que a ATUALIZAÇÃO nunca regrava: a COMPRADORES é uma fórmula (IMPORTRANGE) e se atualiza sozinha.
const ABAS_NUNCA_GRAVAR = ["COMPRADORES"];

function gravarAba_(sh, cabecalho, linhas, ajustarTamanho) {
  if (ABAS_NUNCA_GRAVAR.indexOf(semAcento_(sh.getName()).replace(/[^A-Z0-9 ]/g, "").trim()) >= 0)
    throw new Error(`A aba ${sh.getName()} é uma fórmula e não pode ser regravada pela atualização.`);
  const t0 = Date.now();
  const tudo = [cabecalho].concat(linhas);
  const nCol = cabecalho.length;
  if (ajustarTamanho) { // aba do tamanho exato: células vazias também contam no limite de 10 milhões do Google
    sh.clearContents();
    const sobraCol = sh.getMaxColumns() - nCol, sobraLin = sh.getMaxRows() - Math.max(tudo.length, 2);
    if (sobraCol > 0) sh.deleteColumns(nCol + 1, sobraCol);
    if (sobraLin > 0) sh.deleteRows(Math.max(tudo.length, 2) + 1, sobraLin);
  }
  if (sh.getMaxRows() < tudo.length) sh.insertRowsAfter(sh.getMaxRows(), tudo.length - sh.getMaxRows());
  if (sh.getMaxColumns() < nCol) sh.insertColumnsAfter(sh.getMaxColumns(), nCol - sh.getMaxColumns());
  // IMPORTANTE: o SpreadsheetApp guarda a limpeza/ajuste acima numa fila e só aplica depois. A Sheets API grava na hora.
  // Sem este flush a limpeza podia ser aplicada DEPOIS da colagem e apagar os dados recém-colados.
  SpreadsheetApp.flush();

  const BLOCO = 20000; // ~3 MB por envio (blocos maiores podem passar do tamanho que a API aceita)
  const ssId = sh.getParent().getId();
  const nomeA1 = "'" + sh.getName().replace(/'/g, "''") + "'";
  const temApi = typeof Sheets !== "undefined";

  if (temApi) {
    Sheets.Spreadsheets.Values.clear({}, ssId, nomeA1);
    for (let i = 0; i < tudo.length; i += BLOCO) {
      const parte = tudo.slice(i, i + BLOCO);
      Sheets.Spreadsheets.Values.update(
        { values: parte }, ssId, `${nomeA1}!A${i + 1}`, { valueInputOption: "RAW" });
    }
    // confere: a aba tem que terminar com as linhas gravadas (se algo apagou depois, avisa em vez de dizer "ok")
    SpreadsheetApp.flush();
    const gravadas = sh.getLastRow();
    if (gravadas < tudo.length) {
      throw new Error(`A aba '${sh.getName()}' ficou com ${gravadas} linhas depois da gravação, mas eram ${tudo.length}. ` +
        "Rode a atualização de novo; se repetir, veja se outra atualização estava rodando ao mesmo tempo.");
    }
  } else {
    Logger.log("Serviço 'Google Sheets API' não ativado: gravando pelo modo lento.");
    sh.clearContents();
    for (let i = 0; i < tudo.length; i += BLOCO) {
      const parte = tudo.slice(i, i + BLOCO);
      sh.getRange(i + 1, 1, parte.length, nCol).setValues(parte);
      SpreadsheetApp.flush();
    }
  }
  Logger.log(`Gravação '${sh.getName()}': ${tudo.length} linhas em ${Math.round((Date.now() - t0) / 1000)} s`);
}

/** Código numérico vira número (igual ao que a planilha faz ao digitar); texto continua texto. */
function idValor_(v) {
  const s = String(v === null || v === undefined ? "" : v).trim();
  return /^\d{1,15}$/.test(s) ? Number(s) : s;
}

/** Código como texto limpo: 1 / "1" / "1.0" / " 001 " -> "1". */
function normId_(v) {
  let s = String(v === null || v === undefined ? "" : v).replace(/["'\s]/g, "").replace(/\.0+$/, "");
  if (/^\d+$/.test(s) && s.length < 13) s = String(Number(s)); // tira zeros à esquerda (não mexe em código de barras)
  return s;
}

/** Número a partir de valor da planilha ou texto brasileiro ("1.234,56"). Vazio continua vazio. */
function num_(v) {
  if (typeof v === "number") return v;
  const s = String(v === null || v === undefined ? "" : v).trim();
  if (!s) return "";
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return isNaN(n) ? s : n;
}

function vazio_(v) {
  return v === "" || v === null || v === undefined || String(v).trim() === "";
}

function semAcento_(v) {
  return String(v === null || v === undefined ? "" : v)
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function avisar_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); } // sem tela (gatilho), só registra
}
