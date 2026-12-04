// =====================================================================
// ÍCONE DA ABA DO NAVEGADOR (favicon) — PADRÃO DE TODOS OS PROJETOS MEU PRATA
// Copie este bloco inteiro para o projeto e, no doGet, chame definirIcone_(pagina) antes do return.
//   var pagina = template.evaluate().setTitle('...');
//   definirIcone_(pagina);
//   return pagina;
// =====================================================================

// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba o portal por causa do ícone.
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
function conferirIcone() {
  var aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('ATENCAO: O Google recusou a imagem do Drive e ficou o ícone antigo.');
}
