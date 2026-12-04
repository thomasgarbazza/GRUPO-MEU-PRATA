/**
 * FOTOS DOS COMPRADORES E LOGOS DOS FORNECEDORES (abas FLV)
 *
 * Arquivo separado: não mexe no Código.gs nem no SSO.gs.
 * - Compradores: mesma pasta de fotos do Portal (organograma). Cada foto tem o nome da pessoa
 *   ("BRENO", "LUCAS H", "UENDERSON"...).
 * - Abas FLV: logo do fornecedor, da pasta "04. LOGO FORNECEDORES", pela tabela FOTOS_FORNECEDORES.
 *
 * Depois de colar: selecione "testarFotosCompradores" e clique em Executar
 * para autorizar o acesso ao Drive e ver no registro quem ficou com foto/logo.
 */
const PASTA_FOTOS_COMPRADORES = 'COLE_AQUI_ID_PASTA_FOTOS_COMPRADORES';
const PASTA_FOTOS_FORNECEDORES = 'COLE_AQUI_ID_PASTA_LOGOS_FORNECEDORES';   // 04. LOGO FORNECEDORES

// Abas FLV: palavra no nome da aba -> nome do arquivo do logo na pasta de fornecedores
// (sem acento; maiúsculas e extensão .png/.jpg não importam)
const FOTOS_FORNECEDORES = {
  'ADIANTAMENTO': 'MINAS BAIAO',
  'HIDROSABOR': 'HIDROSABOR',
  'VERDURAS DE CHAO': 'HORTIJR'
};

// Compradores: quando o nome da aba não bate com o nome do arquivo, informe aqui: 'ABA': 'NOME DO ARQUIVO' (ou ID do Drive)
const FOTOS_MANUAIS = {
  // 'JOAO': 'JOAO VITOR',
};

/**
 * Chamado pelo site: { 'BRENO': 'https://lh3.googleusercontent.com/d/<id>=w160', 'MAIS BARATO': '', ... }
 * (quem não tem foto volta com '' para o site não perguntar de novo)
 */
function fotosCompradores(login, senha, nomes) {
  validarAcesso_(login, senha);
  const pessoas = lerFotosPasta_(PASTA_FOTOS_COMPRADORES, 'fotos_compradores');
  const logos = lerFotosPasta_(PASTA_FOTOS_FORNECEDORES, 'fotos_fornecedores');
  const mapa = {};
  (nomes || []).forEach(function (aba) {
    const id = ehAbaFlv_(aba) ? acharLogoFornecedor_(String(aba), logos) : acharFotoComprador_(String(aba), pessoas);
    mapa[aba] = id ? 'https://lh3.googleusercontent.com/d/' + id + '=w200' : '';
  });
  return mapa;
}

// lista de uma pasta guardada por 10 min (o Drive não precisa ser lido a cada acesso)
function lerFotosPasta_(pastaId, chaveCache) {
  const cache = CacheService.getScriptCache();
  const salvo = cache.get(chaveCache);
  if (salvo) return JSON.parse(salvo);
  const fotos = [];
  try {
    const arquivos = DriveApp.getFolderById(pastaId).getFiles();
    while (arquivos.hasNext()) {
      const arq = arquivos.next();
      if (arq.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId(), nome: arq.getName() });
    }
  } catch (erro) {
    Logger.log('❌ Não consegui abrir a pasta ' + pastaId + ': ' + erro.message);
    return fotos;   // não guarda lista vazia: quando o acesso for corrigido, as fotos já aparecem
  }
  cache.put(chaveCache, JSON.stringify(fotos), 600);
  return fotos;
}

// "João H." -> "JOAO H"; "🟢FLV - Verduras de Chão (15h)" -> "FLV VERDURAS DE CHAO 15H"
function normNomeFoto_(texto) {
  return String(texto).normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function ehAbaFlv_(aba) {
  return normNomeFoto_(aba).indexOf('FLV') === 0;
}

// procura o arquivo, do mais exato para o mais tolerante:
// 1) nome igual  2) nome contém o procurado  3) igual/contém sem espaços ("MINASBAIAO")
// 4) todas as palavras do procurado aparecem no nome, em qualquer ordem ("BAIAO MINAS LTDA")
function acharArquivo_(alvo, fotos) {
  if (!alvo) return '';
  const junto = alvo.replace(/ /g, '');
  const palavras = alvo.split(' ');
  for (let k = 0; k < fotos.length; k++) if (fotos[k].chave === alvo) return fotos[k].id;
  for (let k = 0; k < fotos.length; k++) if ((' ' + fotos[k].chave + ' ').indexOf(' ' + alvo + ' ') >= 0) return fotos[k].id;
  for (let k = 0; k < fotos.length; k++) if (fotos[k].chave.replace(/ /g, '').indexOf(junto) >= 0) return fotos[k].id;
  for (let k = 0; k < fotos.length; k++) {
    const doArquivo = fotos[k].chave.split(' ');
    if (palavras.every(function (p) { return doArquivo.some(function (w) { return w.indexOf(p) === 0; }); })) return fotos[k].id;
  }
  return '';
}

function acharLogoFornecedor_(aba, logos) {
  const nome = normNomeFoto_(aba);
  // 1) tabela FOTOS_FORNECEDORES (palavra no nome da aba -> arquivo)
  for (const palavra in FOTOS_FORNECEDORES) {
    if (nome.indexOf(normNomeFoto_(palavra)) >= 0) {
      const id = acharArquivo_(normNomeFoto_(FOTOS_FORNECEDORES[palavra]), logos);
      if (id) return id;
    }
  }
  // 2) sem regra: tenta o nome do fornecedor que vem depois de "FLV" (ex.: "FLV - ELEVE" -> arquivo "ELEVE")
  const semFlv = nome.replace(/^FLV\s*/, '').replace(/\s*\d+H\b.*$/, '').trim();
  return acharArquivo_(semFlv, logos);
}

function acharFotoComprador_(aba, fotos) {
  // 1) ajuste manual
  const manual = FOTOS_MANUAIS[aba];
  if (manual) {
    const id = String(manual).match(/[-\w]{25,}/);
    if (id) return id[0];
    const m = normNomeFoto_(manual);
    for (let k = 0; k < fotos.length; k++) if (fotos[k].chave === m) return fotos[k].id;
  }
  // 2) nome igual ao da aba
  const nome = normNomeFoto_(aba);
  for (let k = 0; k < fotos.length; k++) if (fotos[k].chave === nome) return fotos[k].id;
  // 3) mesmo 1º nome e as outras partes do arquivo = início das outras partes do nome (regra do Portal)
  const pessoa = nome.split(' ');
  let melhor = '', melhorTam = 0;
  fotos.forEach(function (f) {
    const partes = f.chave.split(' ');
    if (!partes[0] || partes[0] !== pessoa[0]) return;
    let p = 1;
    for (let i = 1; i < partes.length; i++) {
      while (p < pessoa.length && pessoa[p].indexOf(partes[i]) !== 0) p++;
      if (p >= pessoa.length) return;
      p++;
    }
    if (f.chave.length > melhorTam) { melhor = f.id; melhorTam = f.chave.length; }
  });
  return melhor;
}

/** Rode no editor: autoriza o Drive e mostra no registro quem ficou com foto/logo. */
function testarFotosCompradores() {
  const cache = CacheService.getScriptCache();
  cache.remove('fotos_compradores');
  cache.remove('fotos_fornecedores');
  Logger.log('Conta que roda o script: ' + Session.getEffectiveUser().getEmail());
  const pessoas = lerFotosPasta_(PASTA_FOTOS_COMPRADORES, 'fotos_compradores');
  const logos = lerFotosPasta_(PASTA_FOTOS_FORNECEDORES, 'fotos_fornecedores');
  Logger.log(pessoas.length + ' foto(s) de compradores | ' + logos.length + ' logo(s) de fornecedores: '
    + logos.map(function (f) { return f.nome; }).join(', '));
  const ss = SpreadsheetApp.getActive();
  const base = ss.getSheetByName('BASE DADOS');
  if (!base || base.getLastRow() < 2) return;
  base.getRange('R2:R' + base.getLastRow()).getDisplayValues()
    .map(function (r) { return String(r[0]).trim(); }).filter(String)
    .forEach(function (aba) {
      const id = ehAbaFlv_(aba) ? acharLogoFornecedor_(aba, logos) : acharFotoComprador_(aba, pessoas);
      Logger.log((id ? '✅ ' : '— ') + aba + (id ? '' : '  (sem foto/logo)'));
    });
}
