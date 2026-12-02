// =====================================================================
// FOTO DO USUÁRIO (círculo no topo do site) — a mesma pasta de fotos do organograma do Portal Meu Prata
// Cada foto da pasta tem o nome da pessoa (ex.: "THOMAS", "LUCAS H", "CLAUDIO E.").
// O login pode ser um nome ("THIAGO") ou um e-mail ("fulano.silva@exemplo.com"):
// do e-mail vale só o que vem antes do @ ("fulano silva ...").
// A pasta precisa estar compartilhada como "Qualquer pessoa com o link: Leitor" (igual ao Portal).
// =====================================================================
var PASTA_FOTOS_ORGANOGRAMA = '1Mn7Ryv4Cf0w7BvFD4RluBbYDcFCpz2D6';

// Lista da pasta guardada por 10 min (o Drive não precisa ser lido a cada login)
function lerFotosOrganograma_() {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('fotos_organograma');
  if (salvo) return JSON.parse(salvo);
  var fotos = [];
  try {
    var arquivos = DriveApp.getFolderById(PASTA_FOTOS_ORGANOGRAMA).getFiles();
    while (arquivos.hasNext()) {
      var arq = arquivos.next();
      if (arq.getMimeType().indexOf('image/') !== 0) continue;
      fotos.push({ chave: normalizarNomeFoto_(arq.getName().replace(/\.[a-z0-9]{2,5}$/i, '')), id: arq.getId() });
    }
  } catch (erro) {
    Logger.log('Não consegui abrir a pasta de fotos: ' + erro.message);
    return fotos; // não guarda a lista vazia: assim que o acesso for corrigido, as fotos aparecem
  }
  cache.put('fotos_organograma', JSON.stringify(fotos), 600);
  return fotos;
}

// "Cláudio E." -> "CLAUDIO E"
function normalizarNomeFoto_(texto) {
  return texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// "fulano.silva@exemplo.com" -> "fulano silva" · "THIAGO" -> "THIAGO"
function nomeDoLogin_(login) {
  return String(login || '').split('@')[0].replace(/[._\-]+/g, ' ').trim();
}

// Nome para a saudação: login por e-mail vira o 1º nome ("fulano.silva...@exemplo.com" -> "Fulano");
// login por nome fica inteiro ("MEU PRATA 08" -> "Meu Prata 08")
function primeiroNome_(login) {
  var s = String(login || '');
  var texto = s.indexOf('@') !== -1 ? (nomeDoLogin_(s).split(/\s+/)[0] || s) : s;
  return texto.toLowerCase().replace(/(^|\s)(\S)/g, function (m, e, l) { return e + l.toUpperCase(); });
}

// 1º nome igual e as outras partes do arquivo = começo dos sobrenomes ("LUCAS H" -> "Lucas Henrique");
// se não achar, aceita só o 1º nome quando existe UMA única foto com ele na pasta
function fotoDoUsuario_(login) {
  try {
    var fotos = lerFotosOrganograma_();
    var pessoa = normalizarNomeFoto_(nomeDoLogin_(login)).split(' ');
    if (!pessoa[0]) return '';
    var melhor = '', melhorTam = 0;
    fotos.forEach(function (f) {
      var partes = f.chave.split(' ');
      if (partes[0] !== pessoa[0]) return;
      var p = 1;
      for (var i = 1; i < partes.length; i++) {
        while (p < pessoa.length && pessoa[p].indexOf(partes[i]) !== 0) p++;
        if (p >= pessoa.length) return;
        p++;
      }
      if (f.chave.length > melhorTam) { melhor = f.id; melhorTam = f.chave.length; }
    });
    if (!melhor) {
      var candidatas = fotos.filter(function (f) { return f.chave.split(' ')[0] === pessoa[0]; });
      if (candidatas.length === 1) melhor = candidatas[0].id;
    }
    return melhor ? 'https://lh3.googleusercontent.com/d/' + melhor + '=w96' : '';
  } catch (erro) {
    return '';
  }
}

// Rode no editor para autorizar o Drive e ver qual foto cada login da aba LOGIN encontra
function conferirFotos() {
  CacheService.getScriptCache().remove('fotos_organograma');
  Logger.log(lerFotosOrganograma_().length + ' foto(s) na pasta.');
  var aba = planilhaLogin_().getSheetByName('LOGIN');
  if (!aba || aba.getLastRow() < 2) return;
  aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues().forEach(function (l) {
    if (!l[0]) return;
    var foto = fotoDoUsuario_(l[0]);
    Logger.log((foto ? '✅ ' : '— ') + l[0] + (foto ? '' : '  (sem foto)'));
  });
}
