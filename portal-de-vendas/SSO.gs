/**
 * LOGIN ÚNICO VINDO DO PORTAL MEU PRATA (SSO)
 *
 * - Precisa da MESMA chave do Portal em: Configurações do projeto → Propriedades do script → SSO_CHAVE
 * - Este arquivo SUBSTITUI o doGet e o validarAcesso_ do Código.gs: apague os dois de lá.
 * - Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
 *
 * Senhas: a coluna C da aba ACESSO SITE pode ter a senha em HASH SHA-256 (padrão do Portal) ou em texto.
 *
 * Como funciona: o Portal abre este site com ?token=... ; o token vira a "senha" da sessão
 * no formato "sso:<token>", e o validarAcesso_ aceita tanto a senha normal quanto esse passe.
 */
const SSO_VALIDADE_HORAS = 8;

// ---------------- WEB APP ----------------
function doGet(e) {
  // link do parceiro (pedidos de verduras de chão): outra página, sem senha — ver Parceiro.gs
  if (e && e.parameter && e.parameter.parceiro) return parceiroPagina_(e.parameter.parceiro);
  const t = HtmlService.createTemplateFromFile('Index');

  let sso = null;
  const token = e && e.parameter ? e.parameter.token : null;
  if (token) {
    // se não der para entrar direto, o motivo aparece na tela de login
    let d = null, erro = '';
    try {
      getChaveSSO_();
      d = lerTokenSSO_(token);
      if (!d) {
        const motivo = motivoTokenSSO_(token);
        erro = motivo === 'vencido' ? 'o passe do Portal venceu (vale ' + SSO_VALIDADE_HORAS + ' horas). Saia do Portal e entre de novo, ou entre aqui com e-mail e senha.'
          : motivo === 'chave' ? 'o passe do Portal não confere: a SSO_CHAVE deste projeto é diferente da do Portal.'
          : 'o passe do Portal veio incompleto ou inválido.';
      }
    } catch (err) { erro = err.message; }
    if (d) {
      const a = acessoPorUsuario_(d.u);
      if (!a) erro = 'não achei na aba ' + CONFIG.ABA_ACESSOS + ' um acesso para o usuário "' + d.u + '" do Portal. O e-mail da coluna A (ou o nome da coluna B) precisa corresponder a esse usuário.';
      else if (!a.ativo) erro = 'o acesso "' + a.login + '" está desativado.';
      else if (!a.loja) erro = 'o usuário "' + a.login + '" não está vinculado a nenhuma loja.';
      else sso = { login: a.login, senha: 'sso:' + token };
    }
    if (!sso) sso = { erro: 'Entrada automática não funcionou: ' + erro };
  }
  // "<" escapado para o JSON não quebrar a tag <script> da página
  t.ssoJson = JSON.stringify(sso).replace(/</g, '\\u003c');

  const pagina = t.evaluate()
    .setTitle('Pedidos das Lojas - Meu Prata / Redefruti')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  definirIcone_(pagina);
  return pagina;
}

// ---------------- ÍCONE DA ABA DO NAVEGADOR (favicon) — o mesmo do Portal ----------------
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
const ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
const ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

/** Tenta o ícone do Drive; se o Google recusar o endereço, usa o ícone antigo. Nunca derruba o site por causa do ícone. */
function definirIcone_(pagina) {
  const opcoes = [
    'https://lh3.googleusercontent.com/d/' + ICONE_ID_DRIVE + '=w64',
    'https://drive.google.com/uc?export=download&id=' + ICONE_ID_DRIVE + '&format=png',
    ICONE_RESERVA
  ];
  for (let i = 0; i < opcoes.length; i++) {
    try { pagina.setFaviconUrl(opcoes[i]); return opcoes[i]; } catch (erro) {}
  }
  return '';
}

/** Rode no editor para ver qual endereço de ícone o Google aceitou. */
function conferirIcone() {
  const aceito = definirIcone_(HtmlService.createHtmlOutput('teste'));
  Logger.log(aceito ? 'Ícone aceito: ' + aceito : 'Nenhum endereço de ícone foi aceito.');
  if (aceito === ICONE_RESERVA) Logger.log('⚠ O Google recusou a imagem do Drive e ficou o ícone antigo.');
}

// ---------------- ACESSO (senha normal OU passe do Portal) ----------------
function validarAcesso_(login, senha) {
  const s = String(senha || '').trim();
  // comprador digitando o pedido de uma loja: o site manda o login como "email#loja=8"
  let lojaEscolhida = '';
  const pedido = String(login || '').match(/^(.*)#loja=(\d+)$/);
  if (pedido) { login = pedido[1]; lojaEscolhida = String(Number(pedido[2])); }
  const chave = String(login || '').trim().toLowerCase();
  let a;
  if (s.indexOf('sso:') === 0) {
    a = acessoPorToken_(s.slice(4));
    // a mensagem contém "senha" de propósito: o site volta para a tela de login
    if (!a || a.login !== chave) throw new Error('Seu acesso pelo Portal expirou. Entre com e-mail e senha.');
  } else {
    a = lerAcessos_()[chave];
    if (!a || !senhaConfere_(s, a.senha)) throw new Error('E-mail ou senha inválidos.');
  }
  if (!a.ativo) throw new Error('Este acesso está desativado.');
  if (lojaEscolhida) {
    if (a.perfil !== 'comprador') throw new Error('Só acesso de comprador pode escolher a loja.');
    a = Object.assign({}, a, { loja: lojaEscolhida, temLoja: true });   // cópia: não altera a lista guardada
  }
  if (!a.loja) throw new Error('Este usuário não está vinculado a nenhuma loja.');
  return a;
}

// ---------------- SENHA EM HASH SHA-256 (mesmo padrão do Portal) ----------------
/** SHA-256 do texto, em letras minúsculas (64 caracteres de 0-9 e a-f). */
function gerarHashSHA256_(texto) {
  if (!texto) return '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto).trim(), Utilities.Charset.UTF_8);
  let txt = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    txt += (b < 16 ? '0' : '') + b.toString(16);
  }
  return txt;
}

/** A célula guarda um hash SHA-256? */
function pareceHash_(valor) {
  return /^[0-9a-f]{64}$/i.test(String(valor || '').trim());
}

/**
 * Confere a senha digitada com a coluna C da aba ACESSO SITE.
 *  - Célula com HASH: entra com a senha normal (compara o hash dela) OU digitando o próprio hash.
 *    Atenção: assim, quem vê a coluna C da planilha consegue entrar copiando o hash.
 *    Para voltar a bloquear isso, troque ACEITA_HASH_COMO_SENHA para false.
 *  - Célula ainda em texto puro (senha antiga): compara o texto, sem diferenciar maiúsculas.
 */
const ACEITA_HASH_COMO_SENHA = true;

function senhaConfere_(senhaDigitada, senhaSalva) {
  const digitada = String(senhaDigitada || '').trim();
  const salva = String(senhaSalva || '').trim().toLowerCase();
  if (!digitada || !salva) return false;
  if (pareceHash_(salva)) {
    if (ACEITA_HASH_COMO_SENHA && digitada.toLowerCase() === salva) return true;
    // aceita a senha como foi digitada e também em minúsculas (as lojas costumam digitar com o Caps Lock ligado)
    return gerarHashSHA256_(digitada) === salva || gerarHashSHA256_(digitada.toLowerCase()) === salva;
  }
  return salva === digitada.toLowerCase();
}

/**
 * Para criar uma senha nova: troque o texto abaixo, clique em Executar e veja o resultado em "Registro de execução".
 * Copie o código de 64 caracteres para a coluna C da aba ACESSO SITE.
 */
function gerarHashDeUmaSenha() {
  const senha = 'troque-aqui';
  Logger.log(gerarHashSHA256_(senha));
}

/** Chamado pelo site a cada 30 min: troca o passe por um novo quando faltam menos de 2 h. */
function renovarSSO(login, senha) {
  const s = String(senha || '').trim();
  if (s.indexOf('sso:') !== 0) return null;
  validarAcesso_(login, s);
  const d = lerTokenSSO_(s.slice(4));
  if (!d || d.exp - Date.now() > 2 * 3600 * 1000) return null;
  return 'sso:' + gerarTokenSSO_(d.u);
}

/**
 * Usuário do Portal -> acesso da aba ACESSO SITE.
 * Compara sem espaços e sem maiúsculas: "Meu Prata 08" no Portal = "meuprata08" aqui.
 * Se não achar pelo login, tenta pelo nome da coluna B.
 */
function acessoPorToken_(token) {
  const d = lerTokenSSO_(token);
  return d ? acessoPorUsuario_(d.u) : null;
}

/**
 * Acha o acesso da aba ACESSO SITE que corresponde ao usuário que veio do Portal.
 * Os logins daqui agora são e-mails; o Portal pode mandar o e-mail, só o começo dele, o nome da pessoa ou "Meu Prata 08".
 * Tenta nesta ordem, e nas tentativas "aproximadas" só aceita se sobrar UM acesso (nunca entra como outra pessoa por engano):
 *  1) igual ao e-mail, ou à parte antes do @ (com ou sem ".grupomeuprata" no fim);
 *  2) igual ao nome da coluna B;
 *  3) "Meu Prata 08" / "Loja 08" / "Redefruti 101" -> o acesso de loja com esse número;
 *  4) começo do e-mail ou do nome (ex.: "Thomas Padua" -> thomas.padua.grupomeuprata@gmail.com).
 */
function acessoPorUsuario_(usuario) {
  const chave = function (s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''); };
  const semSufixo = function (k) { return k.replace(/grupomeuprata$/, '').replace(/meuprata$/, '') || k; };
  const u = String(usuario == null ? '' : usuario).trim();
  if (!u) return null;
  const mapa = lerAcessos_();
  const lista = Object.keys(mapa).map(function (login) {
    const local = chave(login.split('@')[0]);
    return { a: mapa[login], inteiro: chave(login), local: local, curto: semSufixo(local), nome: chave(mapa[login].nome) };
  });
  const alvo = chave(u), alvoLocal = chave(u.split('@')[0]), alvoCurto = semSufixo(alvoLocal);
  const unico = function (teste) { const achados = lista.filter(teste); return achados.length === 1 ? achados[0].a : null; };

  // 1) e-mail igual, ou a parte antes do @
  let r = unico(function (x) { return x.inteiro === alvo; })
    || unico(function (x) { return x.local === alvoLocal || x.curto === alvoCurto; });
  if (r) return r;
  // 2) nome da coluna B
  r = unico(function (x) { return x.nome && x.nome === alvo; });
  if (r) return r;
  // 3) usuário de loja do Portal: "Meu Prata 08", "Loja 08", "Redefruti 101"
  const m = alvo.match(/^(?:meuprata|loja|redefruti|redefrutiloja|lj)0*(\d{1,3})$/);
  if (m) {
    r = unico(function (x) { return x.a.perfil !== 'comprador' && x.a.ativo && x.a.loja === String(Number(m[1])); });
    if (r) return r;
  }
  // 4) começo do e-mail ou do nome (mínimo 6 letras, e só se der um único acesso)
  if (alvoCurto.length >= 6) {
    r = unico(function (x) { return x.curto.indexOf(alvoCurto) === 0 || alvoCurto.indexOf(x.curto) === 0 && x.curto.length >= 6; })
      || unico(function (x) { return x.nome.length >= 6 && (x.nome.indexOf(alvo) === 0 || alvo.indexOf(x.nome) === 0); });
    if (r) return r;
  }
  return null;
}

/** Por que o passe do Portal não serviu: 'vencido', 'chave' (assinatura não confere) ou 'invalido'. */
function motivoTokenSSO_(token) {
  try {
    const partes = String(token).split('.');
    if (partes.length !== 2) return 'invalido';
    const esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return 'chave';
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    return d.exp && Date.now() > d.exp ? 'vencido' : 'invalido';
  } catch (e) { return 'invalido'; }
}

// ---------------- PASSE ASSINADO (igual ao do Portal) ----------------
function getChaveSSO_() {
  const chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
}

function gerarTokenSSO_(usuario) {
  const dados = JSON.stringify({ u: usuario, exp: Date.now() + SSO_VALIDADE_HORAS * 3600 * 1000 });
  const dadosB64 = Utilities.base64EncodeWebSafe(dados, Utilities.Charset.UTF_8);
  const assinatura = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dadosB64, getChaveSSO_()));
  return dadosB64 + '.' + assinatura;
}

/** Confere assinatura e validade; devolve { u, exp } ou null. */
function lerTokenSSO_(token) {
  try {
    const partes = String(token).split('.');
    if (partes.length !== 2) return null;
    const esperada = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(partes[0], getChaveSSO_()));
    if (esperada !== partes[1]) return null;
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.exp || Date.now() > d.exp) return null;
    return d;
  } catch (e) {
    return null;
  }
}
