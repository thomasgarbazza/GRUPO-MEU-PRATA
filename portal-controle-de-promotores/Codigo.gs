// ------------------------------------------
// IDENTIDADE DESTE PROJETO E PLANILHA CENTRAL DE LOGIN (usuários externos)
// ------------------------------------------
// ID deste projeto = trecho do link publicado entre /s/ e /exec, como está cadastrado no Portal de Links.
// Um usuário externo só entra aqui se este ID estiver na coluna G (PROJETOS LIBERADOS) dele.
const ID_PROJETO = '';   // preencher: trecho do link entre /s/ e /exec
const PLANILHA_CENTRAL_ID = 'ID_DA_PLANILHA_CENTRAL';   // preencher
const ABA_EXTERNOS = 'USUARIOS EXTERNOS';   // este projeto SÓ LÊ essa aba

// ÍCONE DA ABA DO NAVEGADOR (favicon)
// Imagem do Drive (precisa estar compartilhada como "Qualquer pessoa com o link").
// Para trocar o ícone, troque só o ID abaixo: é o trecho entre /d/ e /view no link do arquivo.
var ICONE_ID_DRIVE = '1sIsfyFgjW1Q1LApiNDmdk9evgcnymkzj';
var ICONE_RESERVA = 'https://assets.zyrosite.com/cdn-cgi/image/format=png,w=64,fit=crop/mP42MGnerVhR5vEx/logo-A85EM1gzk1tBE23L.png';

// Servidor de saída da página.
// Se o Portal abrir o painel com ?token=..., o usuário entra direto (SSO).
function doGet(e) {
  const t = HtmlService.createTemplateFromFile('Index');
  const token = (e && e.parameter) ? e.parameter.token : null;
  // "<" escapado para o JSON não quebrar a tag <script> da página
  t.ssoJson = JSON.stringify(token ? prepararSSO_(token) : null).replace(/</g, '\\u003c');

  const saida = t.evaluate()
    .setTitle('Sistema Meu Prata - Promotores')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');

  definirIcone_(saida);
  return saida;
}

// Usa a imagem do Drive como ícone; o Apps Script recusa alguns formatos de link, então tenta
// os endereços do Drive em ordem e, se nenhum for aceito, cai no ícone reserva.
// Se tudo falhar, o site abre normalmente, só sem o ícone personalizado.
function definirIcone_(saida) {
  const candidatos = [];
  if (ICONE_ID_DRIVE) {
    // "thumbnail" é o formato do Drive que ainda serve imagem direta (o antigo uc?export=view foi
    // limitado pelo Google); o ".png" no fim ajuda o Apps Script a reconhecer o tipo da imagem.
    candidatos.push('https://drive.google.com/thumbnail?id=' + ICONE_ID_DRIVE + '&sz=w128&.png');
    candidatos.push('https://lh3.googleusercontent.com/d/' + ICONE_ID_DRIVE);
    candidatos.push('https://drive.google.com/uc?export=view&id=' + ICONE_ID_DRIVE);
  }
  if (ICONE_RESERVA) candidatos.push(ICONE_RESERVA);

  for (let i = 0; i < candidatos.length; i++) {
    try {
      saida.setFaviconUrl(candidatos[i]);
      // aparece em Execuções: mostra qual endereço o Apps Script aceitou como ícone
      console.log('Favicon aceito (' + (i + 1) + 'º endereço): ' + candidatos[i]);
      return candidatos[i];
    } catch (err) {}
  }
  console.log('Favicon: nenhum endereço foi aceito pelo Apps Script.');
  return '';
}

// ------------------------------------------
// MÓDULO: CONSULTA E CADASTRO DE PROMOTORES
// ------------------------------------------

function buscarPromotorPorCPF(cpf) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaPromotores = planilha.getSheetByName("BASE PROMOTORES");
  if (!abaPromotores) return null;

  const dados = abaPromotores.getDataRange().getValues();
  const cpfBusca = String(cpf).replace(/\D/g, "").padStart(11, '0');

  for (let i = 1; i < dados.length; i++) {
    const cpfPlanilha = String(dados[i][1]).replace(/\D/g, "").padStart(11, '0');
    if (cpfPlanilha === cpfBusca) {
      return {
        nome: dados[i][0],
        cpf: cpfPlanilha,
        fornecedor: dados[i][2],
        contato: dados[i][3] || "",
        aceiteTermo: formatarAceiteTermo_(dados[i][6])   // Col G: data/hora em que aceitou o termo
      };
    }
  }
  return null;
}

// Data do aceite do termo (coluna G da BASE PROMOTORES): pode estar como texto (o formato salvo
// pelo cadastro) ou como Date, se a planilha tiver convertido a célula automaticamente.
function formatarAceiteTermo_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  return String(valor || '').replace(/^'/, '').trim();
}

// Evita que texto digitado no site vire fórmula na planilha (= + - @) e limita o tamanho.
function textoSeguro_(valor, max) {
  let s = String(valor == null ? '' : valor).trim().slice(0, max || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function cadastrarPromotor(nome, cpf, fornecedor, contato, aceitouTermo, dataAceiteTermo) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaPromotores = planilha.getSheetByName("BASE PROMOTORES");

  if (!abaPromotores) {
    return { sucesso: false, mensagem: "Erro: Aba 'BASE PROMOTORES' não encontrada na planilha." };
  }

  if (String(aceitouTermo).trim() !== 'Sim') {
    return { sucesso: false, mensagem: "É necessário aceitar o termo para concluir o cadastro." };
  }

  const cpfFormatado = String(cpf).replace(/\D/g, "");
  const nomeLimpo = textoSeguro_(nome, 120);
  if (cpfFormatado.length !== 11 || !nomeLimpo) {
    return { sucesso: false, mensagem: "Informe nome e um CPF válido (11 dígitos)." };
  }

  const promotorExistente = buscarPromotorPorCPF(cpfFormatado);
  if (promotorExistente) {
    return { sucesso: false, mensagem: "Este CPF já está cadastrado no sistema!" };
  }

  const dataCadastro = new Date();

  // Salva no formato: Col A a G (G = data/hora do aceite do termo)
  abaPromotores.appendRow([
    nomeLimpo, "'" + cpfFormatado, textoSeguro_(fornecedor, 120), textoSeguro_(contato, 60),
    dataCadastro, 'Sim', textoSeguro_(dataAceiteTermo, 40)
  ]);

  return { sucesso: true, mensagem: "Promotor cadastrado com sucesso!" };
}
// ------------------------------------------
// MÓDULO: LOJAS E REGISTRO DE PONTO
// ------------------------------------------

function getLojas() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaDados = planilha.getSheetByName('DADOS');
  if (!abaDados) return [];

  const dados = abaDados.getDataRange().getValues();
  const lojas = [];
  const cfgPresenca = lerConfigPresenca_();

  for (let i = 1; i < dados.length; i++) {
    const numLoja = dados[i][3];
    const nomeLoja = nomeLojaAtual_(dados[i][4]);
    const gerente = dados[i][5];
    const subgerente = dados[i][6];
    const endereco = dados[i][16];

    if (nomeLoja && String(nomeLoja).trim() !== "") {
      const usuarioFormatado = String(nomeLoja).toLowerCase().replace(/\s+/g, '');

      // "rotulo" é só o que aparece na lista de registro (coluna B de DADOS; se vazia, usa o nome).
      // O que é gravado e comparado em todo o sistema continua sendo "nome" (coluna E).
      const rotuloLoja = nomeLojaAtual_(dados[i][1]);

      lojas.push({
        numero: String(numLoja).trim(),
        nome: String(nomeLoja).trim(),
        rotulo: rotuloLoja || String(nomeLoja).trim(),
        exigeCodigo: !!cfgPresenca[normalizarChave_(nomeLoja)],
        usuario: usuarioFormatado,
        gerente: String(gerente || '').trim(),
        subgerente: String(subgerente || '').trim(),
        endereco: String(endereco || '').trim()
      });
    }
  }
  return lojas;
}

// NOVO: consultado assim que o promotor digita o CPF na tela de registro de acesso.
// Diz ao front-end se o CPF está cadastrado e, principalmente, se já existe uma
// visita EM ABERTO (entrada sem saída) para esse promotor — assim a tela consegue
// deixar claro que ele precisa "fechar" a visita, e não apenas abrir uma nova.
function verificarStatusAcesso(cpf) {
  const cpfLimpo = String(cpf).replace(/\D/g, "").padStart(11, '0');
  const promotor = buscarPromotorPorCPF(cpfLimpo);

  if (!promotor) {
    return { cadastrado: false };
  }

  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaRegistro = planilha.getSheetByName("BASE REGISTRO");
  if (!abaRegistro) {
    return { cadastrado: true, nome: promotor.nome, fornecedor: promotor.fornecedor, aceiteTermo: promotor.aceiteTermo, aberto: false };
  }

  const dados = abaRegistro.getDataRange().getValues();
  const timeZone = Session.getScriptTimeZone();

  // Procura de trás para frente pela ENTRADA mais recente desse CPF que ainda não teve SAÍDA
  for (let i = dados.length - 1; i >= 1; i--) {
    const cpfRegistro = String(dados[i][1]).replace(/\D/g, "").padStart(11, '0');
    const horaSaida = dados[i][6];

    if (cpfRegistro === cpfLimpo && (!horaSaida || String(horaSaida).trim() === "")) {
      const horaEntrada = (dados[i][5] instanceof Date)
        ? Utilities.formatDate(dados[i][5], timeZone, "HH:mm:ss")
        : String(dados[i][5] || '');
      const dataEntrada = (dados[i][4] instanceof Date)
        ? Utilities.formatDate(dados[i][4], timeZone, "dd/MM/yyyy")
        : String(dados[i][4] || '');

      return {
        cadastrado: true,
        nome: promotor.nome,
        fornecedor: promotor.fornecedor,
        aceiteTermo: promotor.aceiteTermo,
        aberto: true,
        loja: nomeLojaAtual_(dados[i][3]),
        dataEntrada: dataEntrada,
        horaEntrada: horaEntrada
      };
    }
  }

  return { cadastrado: true, nome: promotor.nome, fornecedor: promotor.fornecedor, aceiteTermo: promotor.aceiteTermo, aberto: false };
}

// Executa "executar" no máximo uma vez por pedido e uma de cada vez. Protege contra falhas de conexão e toques repetidos:
//  - "idPedido" (gerado pela tela) torna a gravação idempotente: se a tela repetir o pedido porque a
//    resposta se perdeu (sinal fraco), devolve o resultado já gravado em vez de gravar de novo;
//  - uma trava impede que duas chamadas simultâneas gravem ao mesmo tempo (duplicando a linha).
function executarUmaVez_(prefixo, idPedido, executar) {
  const id = String(idPedido || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  const chaveCache = id ? prefixo + id : '';
  const cache = CacheService.getScriptCache();

  if (chaveCache) {
    const guardado = cache.get(chaveCache);
    if (guardado) return JSON.parse(guardado);
  }

  const trava = LockService.getScriptLock();
  let travou = false;
  try { travou = trava.tryLock(25000); } catch (e) { travou = false; }
  if (!travou) {
    return { sucesso: false, ocupado: true, msg: "O sistema está com muitos acessos neste momento. Toque em registrar de novo em alguns segundos." };
  }

  try {
    // outra chamada com o mesmo pedido pode ter terminado enquanto esperávamos a trava
    if (chaveCache) {
      const guardado = cache.get(chaveCache);
      if (guardado) return JSON.parse(guardado);
    }
    const resposta = executar();
    if (chaveCache && resposta && resposta.sucesso) cache.put(chaveCache, JSON.stringify(resposta), 600);
    return resposta;
  } finally {
    trava.releaseLock();
  }
}

function registrarPonto(cpf, loja, tipo, observacao = "", codigoPresenca = "", loginPainel = "", senhaPainel = "", idPedido = "") {
  return executarUmaVez_('REG_', idPedido, function () {
    return registrarPontoInterno_(cpf, loja, tipo, observacao, codigoPresenca, loginPainel, senhaPainel);
  });
}
function registrarPontoInterno_(cpf, loja, tipo, observacao, codigoPresenca, loginPainel, senhaPainel) {
  loja = nomeLojaAtual_(textoSeguro_(loja, 120));
  observacao = textoSeguro_(observacao, 300);
  const cpfLimpo = String(cpf).replace(/\D/g, "").padStart(11, '0');

  const promotor = buscarPromotorPorCPF(cpfLimpo);
  if (!promotor) {
    return { sucesso: false, msg: "CPF não cadastrado! Faça seu cadastro antes de registrar o ponto." };
  }

  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaRegistro = planilha.getSheetByName("BASE REGISTRO");
  if (!abaRegistro) return { sucesso: false, msg: "Erro: Aba 'BASE REGISTRO' não encontrada." };

  const dados = abaRegistro.getDataRange().getValues();
  const timeZone = Session.getScriptTimeZone();
  const hoje = Utilities.formatDate(new Date(), timeZone, "dd/MM/yyyy");
  const hora = Utilities.formatDate(new Date(), timeZone, "HH:mm:ss");

  if (tipo === 'entrada') {
    // Se a loja marcou o código de presença como obrigatório, só registra com o código
    // atual (ou quando é a própria loja registrando dentro do painel).
    if (exigeCodigoPresenca_(loja) && !presencaAutorizada_(loja, codigoPresenca, loginPainel, senhaPainel)) {
      return { sucesso: false, msg: "Código de presença inválido ou expirado. Peça o código atual à loja." };
    }

    let lojaPendencia = null;

    for (let i = 1; i < dados.length; i++) {
      const cpfRegistro = String(dados[i][1]).replace(/\D/g, "").padStart(11, '0');
      const horaSaida = dados[i][6];
      if (cpfRegistro === cpfLimpo && (!horaSaida || String(horaSaida).trim() === "")) {
        lojaPendencia = nomeLojaAtual_(dados[i][3]);
        break;
      }
    }

    abaRegistro.appendRow([promotor.nome, "'" + cpfLimpo, promotor.fornecedor, loja, hoje, hora, "", "", ""]);

    if (lojaPendencia) {
      return { sucesso: true, msg: `Entrada registrada! ⚠️ (Atenção: Consta uma saída não registrada na loja ${lojaPendencia}).` };
    }
    return { sucesso: true, msg: `Entrada registrada com sucesso! Bem-vindo(a), ${promotor.nome}.` };

  } else if (tipo === 'saida') {
    let linhaAberta = -1;

    for (let i = dados.length - 1; i > 0; i--) {
      const linha = dados[i];
      const cpfRegistro = String(linha[1]).replace(/\D/g, "").padStart(11, '0');
      const lojaRegistro = nomeLojaAtual_(linha[3]);
      const horaSaida = linha[6];

      if (cpfRegistro === cpfLimpo && lojaRegistro === loja && (!horaSaida || String(horaSaida).trim() === "")) {
        linhaAberta = i + 1;
        break;
      }
    }

    if (linhaAberta === -1) {
      return { sucesso: false, msg: "Nenhuma ENTRADA em aberto foi encontrada hoje nesta loja." };
    }

    abaRegistro.getRange(linhaAberta, 7).setValue(hora);
    abaRegistro.getRange(linhaAberta, 8).setValue(observacao);


    return { sucesso: true, msg: `Saída registrada com sucesso! Até logo, ${promotor.nome}.` };
  }
  return { sucesso: false, msg: "Tipo de registro inválido. Atualize a página e tente de novo." };
}

// ------------------------------------------
// MÓDULO: LOGIN E AUTENTICAÇÃO
// ------------------------------------------

// Confere usuário + senha (ou o passe "sso:" do Portal) e devolve a linha da aba LOGIN, ou -1.
function localizarLogin_(dadosLogin, usuarioDigitado, senhaDigitada) {
  const senhaBruta = String(senhaDigitada || '').trim();

  if (senhaBruta.indexOf('sso:') === 0) {
    // Entrada vinda do Portal: a "senha" é o passe assinado (não mexer em maiúsculas)
    return indiceLoginPorPasse_(dadosLogin, senhaBruta.slice(4), usuarioDigitado);
  }
  if (senhaBruta.indexOf('sess:') === 0) {
    // Passe de sessão deste projeto (entregue depois do login com senha)
    return indiceLoginPorSessao_(dadosLogin, senhaBruta, usuarioDigitado);
  }

  // Usuário sem diferenciar maiúsculas/minúsculas. A senha (coluna B) pode estar:
  //  - em texto: comparada sem diferenciar maiúsculas/minúsculas;
  //  - como hash SHA-256 (64 caracteres hexadecimais): compara o hash da senha digitada,
  //    e aí a senha precisa ser digitada exatamente como foi usada para gerar o hash.
  if (!senhaBruta) return -1;
  const usuarioLimpo = String(usuarioDigitado || '').trim().toLowerCase();
  const senhaLimpa = senhaBruta.toUpperCase();
  let hashDigitada = null; // só calcula se algum usuário tiver senha em hash

  for (let i = 1; i < dadosLogin.length; i++) {
    const loginPlanilha = String(dadosLogin[i][0]).trim().toLowerCase(); // Col A
    if (loginPlanilha !== usuarioLimpo) continue;
    const senhaPlanilha = String(dadosLogin[i][1]).trim(); // Col B
    if (ehHashSha256_(senhaPlanilha)) {
      if (hashDigitada === null) hashDigitada = sha256Hex_(senhaBruta);
      if (senhaPlanilha.toLowerCase() === hashDigitada) return i;
    } else if (senhaPlanilha.toUpperCase() === senhaLimpa) {
      return i;
    }
  }
  return -1;
}

function ehHashSha256_(valor) {
  return /^[0-9a-fA-F]{64}$/.test(String(valor));
}

function sha256Hex_(texto) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}

// ------------------------------------------
// PASSE DE SESSÃO: depois do login com senha, o navegador passa a mandar este passe assinado
// (nunca mais a senha). Vale 16 horas e se renova a cada atualização do painel, por no máximo
// 7 dias; trocar ou apagar a senha na planilha invalida o passe na hora.
// A chave de assinatura é própria deste projeto, criada sozinha nas Propriedades do script
// (não usa nem expõe a SSO_CHAVE).
// ------------------------------------------
const SESSAO_HORAS = 16;
const SESSAO_MAX_DIAS = 7;

function chaveSessao_() {
  const props = PropertiesService.getScriptProperties();
  let chave = props.getProperty('SESSAO_CHAVE');
  if (!chave) {
    chave = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SESSAO_CHAVE', chave);
  }
  return chave;
}

function assinarSessao_(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, chaveSessao_(), Utilities.Charset.UTF_8));
}

// compara sem "dar dica" pelo tempo de resposta
function textosIguais_(a, b) {
  a = String(a); b = String(b);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diferenca === 0;
}

function impressaoSenha_(celulaSenha) {
  return assinarSessao_('senha:' + String(celulaSenha == null ? '' : celulaSenha).trim()).slice(0, 22);
}

// conta = { login, senhaCelula, externo }; "inicio" mantém a data do login original nas renovações
function criarPasseSessao_(conta, inicio) {
  const comeco = Number(inicio) || Date.now();
  const dados = {
    u: String(conta.login).trim(),
    t: conta.externo ? 'e' : 'i',
    s: impressaoSenha_(conta.senhaCelula),
    i: comeco,
    e: Math.min(Date.now() + SESSAO_HORAS * 3600e3, comeco + SESSAO_MAX_DIAS * 86400e3)
  };
  const corpo = Utilities.base64EncodeWebSafe(JSON.stringify(dados), Utilities.Charset.UTF_8);
  return 'sess:' + corpo + '.' + assinarSessao_(corpo);
}

// Confere assinatura e validade; devolve o conteúdo do passe ou null.
function lerPasseSessao_(passe) {
  try {
    const partes = String(passe).replace(/^sess:/, '').split('.');
    if (partes.length !== 2 || !textosIguais_(assinarSessao_(partes[0]), partes[1])) return null;
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
    if (!d.u || !d.e || Date.now() > d.e) return null;
    return d;
  } catch (e) {
    return null;
  }
}

function indiceLoginPorSessao_(dadosLogin, passe, usuarioEsperado) {
  const d = lerPasseSessao_(passe);
  if (!d || d.t !== 'i') return -1;
  const alvo = String(d.u).trim().toLowerCase();
  if (alvo !== String(usuarioEsperado || '').trim().toLowerCase()) return -1;
  for (let i = 1; i < dadosLogin.length; i++) {
    if (String(dadosLogin[i][0]).trim().toLowerCase() !== alvo) continue;
    if (textosIguais_(impressaoSenha_(dadosLogin[i][1]), d.s)) return i;
  }
  return -1;
}

// ------------------------------------------
// USUÁRIOS EXTERNOS (planilha central, aba USUARIOS EXTERNOS) — SOMENTE LEITURA
// A usuário | B senha (hash SHA-256) | C nome | D ativo (SIM/NÃO) | E criado em | F criado por |
// G projetos liberados (IDs separados por espaço).
// Externo NUNCA é administrador e só consulta. A leitura fica na memória rápida por até 4 minutos:
// desativar a pessoa ou tirar este projeto dela passa a valer nesse prazo, inclusive para quem já entrou.
// ------------------------------------------
const PERFIL_EXTERNO = 'EXTERNO';
const CACHE_EXTERNOS = 'EXTERNOS_V1';
const CACHE_EXTERNOS_SEG = 240;
const CACHE_EXTERNOS_FALHA_SEG = 60;

function chaveUsuario_(valor) {
  return String(valor || '').toLowerCase().replace(/\s+/g, '');
}

function idDesteProjeto_() {
  if (ID_PROJETO) return ID_PROJETO;
  // reserva: tira o ID do endereço publicado
  try {
    const m = String(ScriptApp.getService().getUrl() || '').match(/\/s\/([^\/]+)\//);
    return m ? m[1] : '';
  } catch (e) {
    return '';
  }
}

// Lê a aba direto da planilha central. null = a aba não existe; erro = planilha fora do ar / sem acesso.
function lerExternosDaPlanilha_() {
  const aba = SpreadsheetApp.openById(PLANILHA_CENTRAL_ID).getSheetByName(ABA_EXTERNOS);
  if (!aba) return null;
  const dados = aba.getDataRange().getValues();
  const id = idDesteProjeto_();
  const lista = [];
  for (let i = 1; i < dados.length; i++) {
    const usuario = String(dados[i][0] || '').trim();
    if (!usuario) continue;
    const projetos = String(dados[i][6] || '').split(/[\s,;]+/).filter(String);
    lista.push({
      usuario: usuario,
      hash: String(dados[i][1] || '').trim().toLowerCase(),
      nome: String(dados[i][2] || '').trim(),
      ativo: String(dados[i][3] || '').trim().toUpperCase() === 'SIM',
      liberado: !!id && projetos.indexOf(id) !== -1
    });
  }
  return lista;
}

// Lista usada nas conferências (com memória rápida). Qualquer problema devolve lista vazia:
// os usuários padrão continuam funcionando normalmente.
function listaExternos_() {
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    const guardado = cache.get(CACHE_EXTERNOS);
    if (guardado) return JSON.parse(guardado);
  } catch (e) {}

  let lista = [], validade = CACHE_EXTERNOS_SEG;
  try {
    lista = lerExternosDaPlanilha_() || [];
  } catch (e) {
    console.error('Usuários externos: não foi possível ler a planilha central: ' + e.message);
    validade = CACHE_EXTERNOS_FALHA_SEG;
  }
  try { if (cache) cache.put(CACHE_EXTERNOS, JSON.stringify(lista), validade); } catch (e) {}
  return lista;
}

// Externo que pode entrar NESTE projeto (ativo e com o projeto liberado), ou null.
function buscarExternoLiberado_(usuario) {
  const alvo = chaveUsuario_(usuario);
  if (!alvo) return null;
  const achados = listaExternos_().filter(function (x) { return chaveUsuario_(x.usuario) === alvo; });
  const x = achados[0];
  return (x && x.ativo && x.liberado) ? x : null;
}

// O login existe na aba LOGIN? Se existir, vale o da LOGIN (o externo de mesmo nome é ignorado).
function existeNaLogin_(dadosLogin, usuario) {
  const direto = String(usuario || '').trim().toLowerCase();
  const chave = chaveUsuario_(usuario);
  for (let i = 1; i < dadosLogin.length; i++) {
    const loginPlanilha = String(dadosLogin[i][0] || '').trim();
    if (!loginPlanilha) continue;
    if (loginPlanilha.toLowerCase() === direto || chaveUsuario_(loginPlanilha) === chave ||
        normalizarChave_(loginPlanilha) === normalizarChave_(usuario)) return true;
  }
  return false;
}

// Confere usuário + (senha | passe do Portal | passe de sessão): primeiro na LOGIN, depois nos externos.
// Devolve a conta { externo, linha, login, senhaCelula, perfil, nome } ou null.
function identificar_(dadosLogin, usuario, senha) {
  const i = localizarLogin_(dadosLogin, usuario, senha);
  if (i !== -1) {
    return { externo: false, linha: i, login: String(dadosLogin[i][0]).trim(), senhaCelula: dadosLogin[i][1], perfil: nomeLojaAtual_(dadosLogin[i][2]), nome: '' };
  }
  if (existeNaLogin_(dadosLogin, usuario)) return null;

  const x = buscarExternoLiberado_(usuario);
  if (!x) return null;
  const chave = chaveUsuario_(x.usuario);
  const s = String(senha || '').trim();
  if (!s) return null;
  if (s.indexOf('sso:') === 0) {
    const d = lerTokenSSO_(s.slice(4));
    if (!d || chaveUsuario_(d.u) !== chave) return null;
  } else if (s.indexOf('sess:') === 0) {
    const d = lerPasseSessao_(s);
    if (!d || d.t !== 'e' || chaveUsuario_(d.u) !== chave || !textosIguais_(impressaoSenha_(x.hash), d.s)) return null;
  } else {
    if (!ehHashSha256_(x.hash) || !textosIguais_(sha256Hex_(s), x.hash)) return null;
  }
  // o perfil do externo é fixo: nada escrito na planilha o torna administrador ou loja
  return { externo: true, linha: -1, login: x.usuario, senhaCelula: x.hash, perfil: PERFIL_EXTERNO, nome: x.nome || x.usuario };
}

// Conta logada (padrão ou externa); erro "Sessão expirada" se não confere.
function contaDoLogin_(login, senha) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("LOGIN");
  const conta = identificar_(aba ? aba.getDataRange().getValues() : [], login, senha);
  if (!conta) throw new Error("Sessão expirada. Entre novamente.");
  return conta;
}

// Rode no EDITOR (Executar) e veja o resultado em "Registro de execução": diz quais externos entram
// neste projeto e por quê. Não termina em "_" para aparecer na lista de funções do editor; ela não
// devolve nada à tela (os nomes só aparecem no registro, que só o dono do projeto vê).
function listarExternosDesteProjeto() {
  console.log('ID deste projeto: ' + (idDesteProjeto_() || '(não definido)'));
  let lista;
  try {
    lista = lerExternosDaPlanilha_();
  } catch (e) {
    console.log('Não consegui abrir a planilha central: ' + e.message);
    return;
  }
  if (lista === null) { console.log("A aba '" + ABA_EXTERNOS + "' não existe na planilha central. Os usuários padrão funcionam normalmente."); return; }
  try { CacheService.getScriptCache().remove(CACHE_EXTERNOS); } catch (e) {}   // o que mudou na planilha vale já
  if (!lista.length) { console.log('A aba está vazia: nenhum usuário externo.'); return; }

  const abaLogin = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LOGIN');
  const dadosLogin = abaLogin ? abaLogin.getDataRange().getValues() : [];
  const vistos = {};
  lista.forEach(function (x) {
    const chave = chaveUsuario_(x.usuario);
    let situacao;
    if (existeNaLogin_(dadosLogin, x.usuario)) situacao = 'NÃO entra como externo: o mesmo login existe na aba LOGIN (vale o da LOGIN).';
    else if (vistos[chave]) situacao = 'IGNORADO: login repetido na aba de externos (vale a primeira linha).';
    else if (!x.ativo) situacao = 'NÃO entra: a coluna D (ATIVO) não está como SIM.';
    else if (!x.liberado) situacao = 'NÃO entra: a coluna G (PROJETOS LIBERADOS) não tem o ID deste projeto.';
    else if (!ehHashSha256_(x.hash)) situacao = 'ENTRA SÓ pelo Portal (somente consulta): a coluna B não tem um hash SHA-256 válido, então o login com senha não funciona.';
    else situacao = 'ENTRA (somente consulta).';
    vistos[chave] = true;
    console.log(x.usuario + (x.nome ? ' (' + x.nome + ')' : '') + ' → ' + situacao);
  });
}

// Grava a data do último acesso na coluna D da LOGIN, SEM risco de apagar outro dado: só quando a
// coluna D é (ou não tem título e é) de último acesso e a célula está vazia ou já guarda uma data.
function anotarUltimoAcesso_(abaLogin, dadosLogin, linha, quando) {
  const titulo = String((dadosLogin[0] || [])[3] || '').trim();
  const atual = dadosLogin[linha][3];
  const colunaCerta = !titulo || /[uú]ltim|acesso/i.test(titulo);
  const celulaLivre = atual === '' || atual === null || atual === undefined || atual instanceof Date;
  if (colunaCerta && celulaLivre) abaLogin.getRange(linha + 1, 4).setValue(quando);
}

function loginLoja(usuarioDigitado, senhaDigitada) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abaLogin = planilha.getSheetByName("LOGIN");

  if (!abaLogin) {
    return { sucesso: false, mensagem: "Erro de sistema: Aba 'LOGIN' não encontrada." };
  }

  const dadosLogin = abaLogin.getDataRange().getValues();
  const conta = identificar_(dadosLogin, usuarioDigitado, senhaDigitada);

  if (!conta) {
    const viaPortal = String(senhaDigitada || '').trim().indexOf('sso:') === 0;
    return {
      sucesso: false,
      mensagem: viaPortal
        ? "Seu acesso pelo Portal expirou ou não confere. Entre com usuário e senha."
        : "Usuário ou senha incorretos."
    };
  }

  const agora = new Date();
  const timeZone = Session.getScriptTimeZone();
  const hojeData = Utilities.formatDate(agora, timeZone, "dd/MM/yyyy");
  const hojeHora = Utilities.formatDate(agora, timeZone, "HH:mm:ss");
  const perfilVisualizacao = conta.perfil;   // Col C da LOGIN (Loja ou GERAL), ou EXTERNO
  const loginRegistrado = conta.login.toLowerCase();

  if (!conta.externo) anotarUltimoAcesso_(abaLogin, dadosLogin, conta.linha, agora);   // externo: nada é gravado em tabela de login

  let abaHistorico = planilha.getSheetByName("HISTORICO DE ACESSO");
  if (!abaHistorico) {
    abaHistorico = planilha.insertSheet("HISTORICO DE ACESSO");
    abaHistorico.appendRow(["Nome/Login", "Data", "Hora"]);
  }
  abaHistorico.appendRow([loginRegistrado, hojeData, hojeHora]);

  const resposta = {
    sucesso: true,
    perfil: perfilVisualizacao,
    externo: conta.externo,
    nomeExibicao: conta.externo ? conta.nome : (perfilVisualizacao.toUpperCase() === "GERAL" ? "Visão Geral (Admin)" : perfilVisualizacao)
  };
  // entrou com senha: devolve o passe de sessão (o navegador deixa de guardar a senha)
  const senhaUsada = String(senhaDigitada || '').trim();
  if (senhaUsada.indexOf('sso:') !== 0 && senhaUsada.indexOf('sess:') !== 0) resposta.passe = criarPasseSessao_(conta);
  return resposta;
}
// ------------------------------------------
// MÓDULO: LOGIN ÚNICO VINDO DO PORTAL (SSO)
// Requer a MESMA chave do Portal em: Configurações do projeto >
// Propriedades do script > SSO_CHAVE.
// Funções terminadas em "_" não podem ser chamadas pelo navegador (protege a chave).
// ------------------------------------------

// ------------------------------------------
// LOJAS QUE MUDARAM DE NÚMERO (a aba DADOS ainda não foi atualizada)
// { 'número antigo': 'nome novo' }. Qualquer nome que seja só o número antigo, com ou sem
// "Meu Prata"/"Loja" antes ("Meu Prata 101", "Loja 101", "101"), passa a valer o nome novo em TODO o
// sistema: lista de lojas, login, histórico, código de presença, e-mails e observações.
// Quando a aba DADOS (e a LOGIN) forem atualizadas, nada precisa mudar aqui: o nome novo já é o certo.
// ------------------------------------------
const RENOMEACAO_LOJAS = { '101': 'Meu Prata 27', '102': 'Meu Prata 26' };

function nomeLojaAtual_(nome) {
  const texto = String(nome == null ? '' : nome).trim();
  const m = texto.toLowerCase().replace(/\s+/g, '').match(/^(?:meuprata|loja)?(\d+)$/);
  return (m && RENOMEACAO_LOJAS[m[1]]) ? RENOMEACAO_LOJAS[m[1]] : texto;
}

function normalizarChave_(valor) {
  return nomeLojaAtual_(valor).toLowerCase().replace(/\s+/g, '');
}

function getChaveSSO_() {
  const chave = PropertiesService.getScriptProperties().getProperty('SSO_CHAVE');
  if (!chave) throw new Error("Propriedade 'SSO_CHAVE' não configurada neste projeto.");
  return chave;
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

// Acha na aba LOGIN a linha do usuário do Portal, sem espaços e sem maiúsculas:
// "Meu Prata 08" no Portal = "meuprata08" na coluna A daqui.
function indiceLoginPorUsuarioPortal_(dadosLogin, usuarioPortal) {
  const alvo = normalizarChave_(usuarioPortal);
  if (!alvo) return -1;
  for (let i = 1; i < dadosLogin.length; i++) {
    if (normalizarChave_(dadosLogin[i][0]) === alvo) return i;
  }
  return -1;
}

// (para usuários externos, a conferência do passe está em identificar_)
// Valida o passe e confirma que ele pertence ao login informado.
function indiceLoginPorPasse_(dadosLogin, token, loginEsperado) {
  const d = lerTokenSSO_(token);
  if (!d) return -1;
  const i = indiceLoginPorUsuarioPortal_(dadosLogin, d.u);
  if (i === -1) return -1;
  if (normalizarChave_(dadosLogin[i][0]) !== normalizarChave_(loginEsperado)) return -1;
  return i;
}

// Chamada pelo doGet: devolve { login, senha } para entrar direto, ou { erro } para mostrar na tela.
function prepararSSO_(token) {
  try {
    getChaveSSO_();
    const d = lerTokenSSO_(token);
    if (!d) return { erro: 'Entrada automática não funcionou: o passe do Portal não confere (a SSO_CHAVE deste projeto é diferente da do Portal) ou já venceu.' };

    const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("LOGIN");
    const dados = aba ? aba.getDataRange().getValues() : [];
    const i = indiceLoginPorUsuarioPortal_(dados, d.u);
    if (i !== -1) return { login: String(dados[i][0]).trim(), senha: 'sso:' + token };

    // não está na LOGIN: procura entre os usuários externos liberados para este projeto
    if (!existeNaLogin_(dados, d.u)) {
      const x = buscarExternoLiberado_(d.u);
      if (x) return { login: x.usuario, senha: 'sso:' + token };
    }
    return { erro: 'Entrada automática não funcionou: o usuário "' + d.u + '" do Portal não existe na aba LOGIN nem está liberado como externo para este projeto.' };
  } catch (err) {
    return { erro: 'Entrada automática não funcionou: ' + err.message };
  }
}

// ------------------------------------------
// MÓDULO: CÓDIGO DE PRESENÇA (a loja escolhe se é obrigatório)
// O código muda 1x por dia (à meia-noite), é calculado no servidor e aparece no painel da loja
// e no e-mail diário enviado à loja. A escolha "obrigatório / opcional" de cada loja fica na
// aba CONFIG PRESENCA (colunas: Loja | Exigir | Atualizado em | Por | Código enviado em | Situação).
// ------------------------------------------

const ABA_PRESENCA = 'CONFIG PRESENCA';
const REMETENTE_ALIAS_EMAIL = '';   // opcional: e-mail remetente (alias do Gmail)
const HORA_ENVIO_CODIGO = 0; // o e-mail diário sai entre 00:00 e 01:00 (horário da planilha)

// { lojaSemEspacosEmMinusculas: true/false } — loja sem linha na aba = opcional.
function lerConfigPresenca_() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PRESENCA);
  const mapa = {};
  if (!aba) return mapa;
  const dados = aba.getDataRange().getValues();
  for (let i = 1; i < dados.length; i++) {
    const chave = normalizarChave_(dados[i][0]);
    if (chave) mapa[chave] = String(dados[i][1]).trim().toLowerCase() === 'sim';
  }
  return mapa;
}

function exigeCodigoPresenca_(loja) {
  return !!lerConfigPresenca_()[normalizarChave_(loja)];
}

function gravarConfigPresenca_(loja, exigir, quem) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(ABA_PRESENCA);
  if (!aba) {
    aba = planilha.insertSheet(ABA_PRESENCA);
    aba.appendRow(['Loja', 'Exigir código (Sim/Não)', 'Atualizado em', 'Por', 'Código enviado por e-mail em', 'Situação do envio']);
  }
  const dados = aba.getDataRange().getValues();
  const alvo = normalizarChave_(loja);
  for (let i = 1; i < dados.length; i++) {
    if (normalizarChave_(dados[i][0]) === alvo) {
      // uma única gravação (em vez de 3) deixa a troca da chave mais rápida
      aba.getRange(i + 1, 2, 1, 3).setValues([[exigir ? 'Sim' : 'Não', new Date(), quem]]);
      return;
    }
  }
  aba.appendRow([loja, exigir ? 'Sim' : 'Não', new Date(), quem, '', '']);
}

// Chave secreta do código: criada sozinha na primeira vez (Propriedades do script).
function chavePresenca_() {
  const props = PropertiesService.getScriptProperties();
  let chave = props.getProperty('PRESENCA_CHAVE');
  if (!chave) {
    chave = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('PRESENCA_CHAVE', chave);
  }
  return chave;
}

// O código vale o dia inteiro: a "janela" é a data de hoje (aaaa-mm-dd) no fuso da planilha.
function diaPresenca_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function codigoPresenca_(loja, dia) {
  const b = Utilities.computeHmacSha256Signature(normalizarChave_(loja) + ':' + dia, chavePresenca_());
  const n = (b[0] & 255) * 16777216 + ((b[1] & 255) << 16) + ((b[2] & 255) << 8) + (b[3] & 255);
  return String(n % 1000000).padStart(6, '0');
}

// Só o código de HOJE vale (o de ontem deixa de valer à meia-noite).
function codigoPresencaValido_(loja, digitado) {
  const d = String(digitado || '').replace(/\D/g, '');
  if (d.length !== 6) return false;
  return d === codigoPresenca_(loja, diaPresenca_());
}

// Código certo, OU registro feito pela própria loja (ou administrador) dentro do painel.
function presencaAutorizada_(loja, codigo, login, senha) {
  if (codigoPresencaValido_(loja, codigo)) return true;
  if (login && senha) {
    try {
      const perfil = perfilDoLogin_(login, senha);
      return perfil.toUpperCase() === 'GERAL' || normalizarChave_(perfil) === normalizarChave_(loja);
    } catch (e) {
      return false;
    }
  }
  return false;
}

// Perfil (loja ou GERAL) do usuário logado, vindo da aba LOGIN; erro se login/senha/passe inválidos.
// Usuário EXTERNO é recusado aqui: toda função que usa esta conferência fica fechada para ele por
// padrão (só consulta). As poucas consultas liberadas usam contaDoLogin_ de propósito.
function perfilDoLogin_(login, senha) {
  const conta = contaDoLogin_(login, senha);
  if (conta.externo) throw new Error('Seu acesso é somente de consulta: esta ação não está liberada.');
  return conta.perfil;
}

function segundosAteMeiaNoite_() {
  const p = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm:ss').split(':').map(Number);
  return Math.max(1, 86400 - (p[0] * 3600 + p[1] * 60 + p[2]));
}

// O código de hoje é devolvido SEMPRE (mesmo com a chave em "opcional"): o painel da loja o mantém visível.
// "obrigatorio" pode ser informado por quem acabou de gravar, evitando reler a aba.
function estadoPresenca_(loja, obrigatorio) {
  if (obrigatorio === undefined) obrigatorio = exigeCodigoPresenca_(loja);
  return {
    loja: loja,
    obrigatorio: obrigatorio,
    codigo: codigoPresenca_(loja, diaPresenca_()),
    expiraEmSeg: segundosAteMeiaNoite_()
  };
}

// Chamada pelo painel da LOJA: mostra se o código é obrigatório e qual é o código de hoje.
function obterCodigoPresenca(login, senha) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() === 'GERAL') throw new Error("O código de presença é exibido no painel de cada loja.");
  return estadoPresenca_(perfil);
}

// Painel do ADMINISTRADOR (GERAL): código de hoje de TODAS as lojas da aba DADOS, com o
// estado (obrigatório/opcional) de cada uma. Lojas comuns não têm acesso a esta função.
function obterCodigosPresencaAdmin(login, senha) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() !== 'GERAL') throw new Error("Disponível apenas para o administrador.");
  const dia = diaPresenca_();
  const lojas = getLojas().map(function (l) {
    return { loja: l.nome, obrigatorio: l.exigeCodigo, codigo: codigoPresenca_(l.nome, dia) };
  });
  lojas.sort(function (a, b) { return a.loja.localeCompare(b.loja, 'pt-BR', { numeric: true }); });
  return { lojas: lojas, expiraEmSeg: segundosAteMeiaNoite_() };
}

// A loja liga/desliga a obrigatoriedade do código. Resposta rápida: só grava e devolve o estado.
// (O e-mail NÃO é enviado aqui, porque o Gmail demora alguns segundos: o painel chama
// enviarCodigoPorEmail em seguida, sem travar a chave.)
function definirCodigoObrigatorio(login, senha, obrigatorio) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() === 'GERAL') throw new Error("Cada loja define isso no próprio painel.");
  const exigir = (obrigatorio === true || obrigatorio === 'true');
  gravarConfigPresenca_(perfil, exigir, String(login).trim().toLowerCase());
  return estadoPresenca_(perfil, exigir);
}

// Envia o código de hoje por e-mail à loja logada (no máximo 1x por dia). Chamada pelo painel
// logo depois de a loja ligar o código. Devolve: enviado | ja-enviado | opcional | sem-email | falha.
function enviarCodigoPorEmail(login, senha) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() === 'GERAL') throw new Error("Cada loja recebe o próprio código.");
  return enviarCodigoDaLoja_(perfil, false);
}

// Botão "Reenviar por e-mail" no painel da PRÓPRIA loja: força o envio (ignora o limite de 1x/dia,
// já que foi pedido explicitamente). Só funciona com o código obrigatório ligado.
function reenviarCodigoLoja(login, senha) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() === 'GERAL') throw new Error("Cada loja reenvia o próprio código.");
  if (!exigeCodigoPresenca_(perfil)) throw new Error("Ative o código obrigatório para poder reenviar por e-mail.");
  return enviarCodigoDaLoja_(perfil, true);
}

// Administrador: liga/desliga a obrigatoriedade do código de QUALQUER loja (não só a própria).
function definirCodigoObrigatorioAdmin(login, senha, loja, obrigatorio) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() !== 'GERAL') throw new Error("Disponível apenas para o administrador.");
  const nomeLoja = String(loja || '').trim();
  if (!nomeLoja) throw new Error("Informe a loja.");
  const exigir = (obrigatorio === true || obrigatorio === 'true');
  gravarConfigPresenca_(nomeLoja, exigir, String(login).trim().toLowerCase());
  return estadoPresenca_(nomeLoja, exigir);
}

// Administrador: força o reenvio do código de QUALQUER loja (ignora o limite de 1x/dia).
function reenviarCodigoAdmin(login, senha, loja) {
  const perfil = perfilDoLogin_(login, senha);
  if (perfil.toUpperCase() !== 'GERAL') throw new Error("Disponível apenas para o administrador.");
  const nomeLoja = String(loja || '').trim();
  if (!nomeLoja) throw new Error("Informe a loja.");
  return enviarCodigoDaLoja_(nomeLoja, true);
}

// Reenvio PÚBLICO, sem login: usado na tela de Registro de Acesso, para quem esqueceu ou não
// recebeu o código pedir que ele seja mandado de novo à loja. Limitado a 1 pedido a cada 5 min
// por loja (Propriedades do script), para não virar spam de e-mail para os gerentes.
const REENVIO_COOLDOWN_MS = 5 * 60 * 1000;
function solicitarReenvioCodigo(loja) {
  const nomeLoja = String(loja || '').trim();
  if (!nomeLoja) throw new Error("Selecione a loja.");
  if (!exigeCodigoPresenca_(nomeLoja)) return { ok: false, motivo: 'opcional' };

  const props = PropertiesService.getScriptProperties();
  const chave = 'REENVIO_' + normalizarChave_(nomeLoja);
  const agora = Date.now();
  const ultimo = Number(props.getProperty(chave) || 0);
  if (agora - ultimo < REENVIO_COOLDOWN_MS) {
    return { ok: false, motivo: 'aguarde', segundos: Math.ceil((REENVIO_COOLDOWN_MS - (agora - ultimo)) / 1000) };
  }
  props.setProperty(chave, String(agora));
  const status = enviarCodigoDaLoja_(nomeLoja, true);
  // Se nada foi enviado (falha do Gmail, loja sem e-mail), não gasta a espera: pode tentar de novo já.
  if (status !== 'enviado') props.setProperty(chave, String(ultimo));
  return { ok: status === 'enviado', motivo: status };
}

// ------------------------------------------
// ENVIO AUTOMÁTICO DO CÓDIGO POR E-MAIL (1x por dia)
// E-mail da loja = aba DADOS, coluna P (mais de um: separe por vírgula ou ponto e vírgula).
// Só recebem as lojas em que o código está marcado como obrigatório.
// ------------------------------------------

// { lojaSemEspacosEmMinusculas: { nome, email } } a partir da aba DADOS (col. E = nome, col. P = e-mail).
function emailsDasLojas_() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DADOS');
  const mapa = {};
  if (!aba) return mapa;
  const dados = aba.getDataRange().getValues();
  for (let i = 1; i < dados.length; i++) {
    const nome = nomeLojaAtual_(dados[i][4]);
    const email = String(dados[i][15] || '').replace(/;/g, ',').trim();
    if (nome) mapa[normalizarChave_(nome)] = { nome: nome, email: email.indexOf('@') !== -1 ? email : '' };
  }
  return mapa;
}

function escaparHtml_(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function corpoEmailCodigo_(loja, codigo, dataBr) {
  const c = codigo.slice(0, 3) + ' ' + codigo.slice(3);
  const nomeLoja = escaparHtml_(loja);
  return `
    <div style="font-family: Arial, sans-serif; background-color: #ffffff; border: 1px solid #002060; max-width: 650px; margin: 0 auto; padding: 20px; box-sizing: border-box;">
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
        <tr>
          <td style="vertical-align: top;">
            <span style="font-size: 22px; font-weight: bold; color: #002060; display: block; margin-bottom: 4px;">GRUPO MEU PRATA</span>
            <span style="font-size: 11px; color: #555555; text-transform: uppercase;">LOJA: ${nomeLoja} &nbsp;|&nbsp; TIPO: CÓDIGO DE PRESENÇA DO DIA</span>
          </td>
          <td style="text-align: right; vertical-align: top;">
            <img src="https://assets.zyrosite.com/cdn-cgi/image/format=auto,w=768,fit=crop/A3QEzL24VrhovZWw/logo-colorida-dOqlRrGy4rUyV32P.png" alt="Meu Prata" style="max-height: 40px; margin-bottom: 4px;" /><br/>
            <span style="font-size: 12px; font-weight: bold; color: #c00000; text-transform: uppercase;">COMERCIAL</span><br/>
            <span style="font-size: 11px; color: #002060;">www.meuprata.com.br</span>
          </td>
        </tr>
      </table>

      <div style="background-color: #002060; color: #ffffff; font-weight: bold; font-size: 12px; padding: 8px 12px; text-transform: uppercase;">
        CÓDIGO DE PRESENÇA - ${dataBr}
      </div>
      <div style="text-align: center; padding: 26px 12px; border: 1px solid #e0e0e0; border-top: none;">
        <div style="font-size: 12px; color: #555555; margin-bottom: 8px;">Informe este código ao promotor que estiver na loja:</div>
        <div style="font-size: 44px; font-weight: bold; letter-spacing: 8px; color: #002060; font-family: 'Courier New', monospace;">${c}</div>
        <div style="font-size: 12px; color: #c00000; margin-top: 10px; font-weight: bold;">Válido somente hoje, ${dataBr} (renova à meia-noite)</div>
      </div>

      <div style="background-color: #D9E1F2; border: 1px solid #8EA9DB; color: #002060; font-weight: bold; font-size: 12px; padding: 8px 12px; text-align: center; margin-top: 20px;">
        COMO FUNCIONA
      </div>
      <div style="background-color: #F2F4F8; border: 1px solid #8EA9DB; border-top: none; padding: 14px 12px; font-size: 13px; color: #333333; line-height: 1.6;">
        &bull; O promotor precisa deste código para registrar a <b>entrada</b> no sistema de acesso.<br/>
        &bull; Passe o código apenas a quem está na loja. Não encaminhe este e-mail.<br/>
        &bull; O mesmo código aparece no Painel de Gestão da loja.<br/>
        &bull; Para deixar o código opcional, desligue a chave "Código de presença" no Painel de Gestão.
      </div>
    </div>
  `;
}

// Motivo da última falha de envio (vai para a coluna "Situação do envio" da aba CONFIG PRESENCA).
let ultimoErroEmail_ = '';

// Tenta enviar pelo remetente alias; se o Gmail recusar, envia pela conta padrão (igual ao script de
// registros) e, se ainda falhar, tenta mais uma vez após uma pausa (falhas passageiras do Gmail).
function enviarEmailCodigo_(loja, destino, codigo) {
  const dataBr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy');
  const assunto = 'CÓDIGO DE PRESENÇA DO DIA - ' + loja + ' (' + dataBr + ')';
  const texto = 'Código de presença de hoje (' + dataBr + ') - ' + loja + ': ' + codigo.slice(0, 3) + ' ' + codigo.slice(3);
  const html = corpoEmailCodigo_(loja, codigo, dataBr);

  const tentativas = REMETENTE_ALIAS_EMAIL ? [REMETENTE_ALIAS_EMAIL, '', ''] : ['', ''];
  ultimoErroEmail_ = '';
  for (let k = 0; k < tentativas.length; k++) {
    const opcoes = { htmlBody: html, name: 'Grupo Meu Prata' };
    if (tentativas[k]) opcoes.from = tentativas[k];
    try {
      if (k === tentativas.length - 1 && k > 0) Utilities.sleep(1500);
      GmailApp.sendEmail(destino, assunto, texto, opcoes);
      return true;
    } catch (e) {
      ultimoErroEmail_ = String((e && e.message) || e).slice(0, 160);
    }
  }
  console.error('Erro ao enviar o código de presença (' + loja + '): ' + ultimoErroEmail_);
  return false;
}

// Dia (aaaa-mm-dd) em que o código foi enviado, lido da coluna E (texto ou data).
function diaDoEnvio_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(valor || '').replace(/^'/, '').trim().slice(0, 10);
}

// Envia o código de hoje da loja (no máximo 1x por dia, salvo forcar=true) e anota o resultado
// na aba CONFIG PRESENCA. Devolve: enviado | ja-enviado | opcional | sem-email | falha | sem-config.
function enviarCodigoDaLoja_(loja, forcar, mapaEmails) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PRESENCA);
  if (!aba) return 'sem-config';
  const dados = aba.getDataRange().getValues();
  const alvo = normalizarChave_(loja);
  const tz = Session.getScriptTimeZone();
  const dia = diaPresenca_();

  for (let i = 1; i < dados.length; i++) {
    if (normalizarChave_(dados[i][0]) !== alvo) continue;
    if (String(dados[i][1]).trim().toLowerCase() !== 'sim') return 'opcional';
    if (!forcar && diaDoEnvio_(dados[i][4]) === dia) return 'ja-enviado';

    const info = (mapaEmails || emailsDasLojas_())[alvo];
    if (!info || !info.email) {
      aba.getRange(i + 1, 6).setValue('Sem e-mail cadastrado em DADOS (coluna P)');
      return 'sem-email';
    }
    const ok = enviarEmailCodigo_(info.nome || loja, info.email, codigoPresenca_(loja, dia));
    if (ok) {
      aba.getRange(i + 1, 5).setValue("'" + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss'));
      aba.getRange(i + 1, 6).setValue('Enviado para ' + info.email);
      return 'enviado';
    }
    aba.getRange(i + 1, 6).setValue('Falha no envio: ' + (ultimoErroEmail_ || 'motivo desconhecido') + ' (veja Execuções no Apps Script)');
    return 'falha';
  }
  return 'sem-config';
}

// GATILHO DIÁRIO: envia o código de hoje às lojas com código obrigatório.
function enviarCodigosPresencaDiarios() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PRESENCA);
  if (!aba) return 0;
  const mapaEmails = emailsDasLojas_();
  const lojas = aba.getDataRange().getValues().slice(1).map(function (l) { return String(l[0]).trim(); }).filter(String);
  let enviados = 0;
  lojas.forEach(function (loja) {
    try {
      if (enviarCodigoDaLoja_(loja, false, mapaEmails) === 'enviado') enviados++;
    } catch (e) {
      console.error('Código de presença - ' + loja + ': ' + e.message);
    }
  });
  console.log('Códigos de presença enviados: ' + enviados);
  return enviados;
}

// Rode UMA vez no editor do Apps Script (Executar) para agendar o envio diário do código.
function instalarGatilhoCodigoPresenca() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarCodigosPresencaDiarios') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarCodigosPresencaDiarios').timeBased().everyDays(1).atHour(HORA_ENVIO_CODIGO).create();
}
// ------------------------------------------
// MÓDULO: PAINEL GERENCIAL E RELATÓRIOS
// ------------------------------------------

// O perfil (loja ou GERAL) vem SEMPRE da aba LOGIN, nunca do navegador: quem não tem
// login válido (ou passe do Portal) não consegue ler os dados de nenhuma loja.
function obterDadosDashboard(login, senha) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();

  const conta = contaDoLogin_(login, senha);
  const perfil = conta.perfil;

  const abaPromotores = planilha.getSheetByName("BASE PROMOTORES");
  const dadosPromotores = abaPromotores ? abaPromotores.getDataRange().getValues() : [];
  const mapPromotores = {};

  for(let i = 1; i < dadosPromotores.length; i++) {
    const cpfP = String(dadosPromotores[i][1]).replace(/\D/g, "").padStart(11, '0');
    mapPromotores[cpfP] = {
      empresa: String(dadosPromotores[i][2] || "").trim(),
      contato: String(dadosPromotores[i][3] || "").trim(),
      aceiteTermo: formatarAceiteTermo_(dadosPromotores[i][6])   // Col G: data/hora em que aceitou o termo
    };
  }

  const abaRegistro = planilha.getSheetByName('BASE REGISTRO');
  if (!abaRegistro) return { atuais: 0, historico: [], lojasDisp: [], perfil: perfil };

  const registros = abaRegistro.getDataRange().getValues();
  const timeZone = Session.getScriptTimeZone();
  const hojeStr = Utilities.formatDate(new Date(), timeZone, "dd/MM/yyyy");

  let atuais = 0;
  const historico = [];
  const lojasSet = new Set();

  // GERAL vê todas as lojas; o externo também consulta todas, mas sem os dados sensíveis (ver abaixo)
  const isGeral = (String(perfil).trim().toUpperCase() === "GERAL") || conta.externo;

  for (let i = 2; i < registros.length; i++) {
    const row = registros[i];
    const lojaReg = nomeLojaAtual_(row[3]);

    if (isGeral || normalizarChave_(lojaReg) === normalizarChave_(perfil)) {
      lojasSet.add(lojaReg);

      let dataReg = (row[4] instanceof Date) ? Utilities.formatDate(row[4], timeZone, "dd/MM/yyyy") : String(row[4] || '').trim();
      let entradaStr = (row[5] instanceof Date) ? Utilities.formatDate(row[5], timeZone, "HH:mm:ss") : String(row[5] || '').trim();
      let saidaStr = (row[6] instanceof Date) ? Utilities.formatDate(row[6], timeZone, "HH:mm:ss") : String(row[6] || '').trim();

      // visita em aberto HOJE; a tela soma só as das lojas que estão no filtro
      const ativo = (dataReg === hojeStr && entradaStr !== "" && !saidaStr);
      if (ativo) atuais++;

      let duracaoSegundos = (entradaStr && saidaStr) ? calcularDiferencaSegundos(entradaStr, saidaStr) : 0;
      const cpfReg = String(row[1]).replace(/\D/g, "").padStart(11, '0');
      const infoPromotor = mapPromotores[cpfReg] || { empresa: row[2], contato: "-", aceiteTermo: "" };

      historico.push({
        linha: i + 1,   // linha da BASE REGISTRO (a gestão do administrador usa para corrigir a visita certa)
        promotor: row[0],
        cpf: cpfReg,
        fornecedor: infoPromotor.empresa,
        contato: infoPromotor.contato,
        aceiteTermo: infoPromotor.aceiteTermo,
        loja: lojaReg,
        data: dataReg,
        entrada: entradaStr,
        saida: saidaStr,
        ativo: ativo,
        observacao: String(row[7] || '').trim(),
        duracaoSegundos: duracaoSegundos
      });
    }
  }

  const resposta = {
    atuais: atuais,
    historico: historico.reverse(),
    lojasDisp: Array.from(lojasSet).sort(),
    perfil: perfil
  };
  if (conta.externo) {
    // consulta sem CPF, telefone, aceite do termo nem linha da planilha: esses dados nem saem do servidor
    resposta.externo = true;
    resposta.historico.forEach(function (h) { delete h.cpf; delete h.contato; delete h.aceiteTermo; delete h.linha; });
  }
  // passe de sessão renovado a cada atualização (o painel aberto o dia todo não cai)
  const senhaUsada = String(senha || '').trim();
  if (senhaUsada.indexOf('sess:') === 0) {
    const atual = lerPasseSessao_(senhaUsada);
    if (atual) resposta.passe = criarPasseSessao_(conta, atual.i);
  }
  return resposta;
}

function calcularDiferencaSegundos(horaInicio, horaFim) {
  try {
    const p1 = String(horaInicio).split(':').map(Number);
    const p2 = String(horaFim).split(':').map(Number);
    let seg1 = p1[0] * 3600 + p1[1] * 60 + (p1[2] || 0);
    let seg2 = p2[0] * 3600 + p2[1] * 60 + (p2[2] || 0);
    if (seg2 < seg1) seg2 += 24 * 3600;
    return seg2 - seg1;
  } catch(e) { return 0; }
}

// ------------------------------------------
// MÓDULO: OBSERVAÇÕES DA LOJA
// A loja registra observações no próprio painel; o administrador (GERAL) vê as de todas as lojas.
// Ficam na aba "OBSERVACOES LOJA": Data/Hora | Loja | Login | Categoria | Observação.
// ------------------------------------------

const ABA_OBS_LOJA = 'OBSERVACOES LOJA';
const CATEGORIAS_OBS = ['Geral', 'Operação', 'Estoque', 'Fornecedor', 'Atendimento', 'Segurança', 'Elogio'];

// A loja vem SEMPRE do login (nunca do que a tela enviar): uma loja não escreve em nome de outra.
function registrarObservacaoLoja(login, senha, categoria, texto, idPedido) {
  const perfil = perfilDoLogin_(login, senha);   // erro "Sessão expirada" se o login não confere
  if (perfil.toUpperCase() === 'GERAL') {
    return { sucesso: false, msg: "O administrador consulta as observações; quem registra são as lojas." };
  }

  const conteudo = String(texto || '').replace(/\r\n/g, '\n').trim();
  if (conteudo.length < 3) return { sucesso: false, msg: "Escreva a observação (mínimo de 3 caracteres)." };
  const cat = CATEGORIAS_OBS.indexOf(String(categoria || '')) !== -1 ? String(categoria) : 'Geral';

  return executarUmaVez_('OBS_', idPedido, function () {
    const planilha = SpreadsheetApp.getActiveSpreadsheet();
    let aba = planilha.getSheetByName(ABA_OBS_LOJA);
    if (!aba) {
      aba = planilha.insertSheet(ABA_OBS_LOJA);
      aba.appendRow(['Data/Hora', 'Loja', 'Login', 'Categoria', 'Observação']);
    }
    aba.appendRow([new Date(), textoSeguro_(perfil, 120), String(login).trim().toLowerCase(), cat, textoSeguro_(conteudo, 1000)]);
    return { sucesso: true, msg: "Observação registrada. O administrador já consegue vê-la." };
  });
}

// Loja: só as próprias (até 100). Administrador: as de todas as lojas (até 300). Mais recentes primeiro.
function listarObservacoesLoja(login, senha) {
  const conta = contaDoLogin_(login, senha);   // consulta liberada também ao externo (sem poder registrar)
  const perfil = conta.perfil;
  const admin = !conta.externo && perfil.toUpperCase() === 'GERAL';
  const veTodas = admin || conta.externo;
  const resposta = { observacoes: [], categorias: CATEGORIAS_OBS, podeRegistrar: !veTodas };

  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_OBS_LOJA);
  if (!aba) return resposta;

  const tz = Session.getScriptTimeZone();
  const dados = aba.getDataRange().getValues();
  const minhaLoja = normalizarChave_(perfil);
  const lista = [];

  for (let i = 1; i < dados.length; i++) {
    const loja = nomeLojaAtual_(dados[i][1]);
    if (!veTodas && normalizarChave_(loja) !== minhaLoja) continue;
    const quando = dados[i][0];
    const ts = (quando instanceof Date) ? quando.getTime() : 0;
    lista.push({
      quando: (quando instanceof Date) ? Utilities.formatDate(quando, tz, 'dd/MM/yyyy HH:mm') : String(quando || ''),
      ts: ts,
      loja: loja,
      autor: conta.externo ? '' : String(dados[i][2] || '').trim(),   // login de loja não vai ao externo
      categoria: String(dados[i][3] || 'Geral').trim(),
      texto: String(dados[i][4] || '')
    });
  }

  lista.sort(function (a, b) { return b.ts - a.ts; });
  resposta.observacoes = lista.slice(0, veTodas ? 300 : 100);
  return resposta;
}

// ------------------------------------------
// MÓDULO: GESTÃO DO ADMINISTRADOR (dados dos promotores e das visitas)
// Só o perfil GERAL entra aqui, sempre conferido no servidor pelo login/passe (nunca pelo navegador).
// Toda alteração fica registrada na aba "AUDITORIA ADM": quando, quem, o que mudou (antes → depois).
// ------------------------------------------

const ABA_AUDITORIA = 'AUDITORIA ADM';

function exigirAdmin_(login, senha) {
  const perfil = perfilDoLogin_(login, senha);   // erro "Sessão expirada" se o login não confere
  if (String(perfil).toUpperCase() !== 'GERAL') throw new Error('Recurso exclusivo do administrador.');
  return String(login || '').trim().toLowerCase();
}

function registrarAuditoria_(quem, acao, detalhe) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(ABA_AUDITORIA);
  if (!aba) {
    aba = planilha.insertSheet(ABA_AUDITORIA);
    aba.appendRow(['Data/Hora', 'Administrador', 'Ação', 'Detalhe']);
  }
  aba.appendRow([new Date(), quem, acao, textoSeguro_(detalhe, 600)]);
}

function textoDataCelula_(v) {
  return (v instanceof Date) ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy') : String(v == null ? '' : v).trim();
}

function textoHoraCelula_(v) {
  return (v instanceof Date) ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm:ss') : String(v == null ? '' : v).trim();
}

// "9:5" não vale; "09:05" e "9:05:30" viram "09:05:00" / "09:05:30". Devolve '' se não for uma hora.
function normalizarHora_(texto) {
  const m = String(texto == null ? '' : texto).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return '';
  const h = Number(m[1]), mi = Number(m[2]), s = Number(m[3] || 0);
  if (h > 23 || mi > 59 || s > 59) return '';
  const p = function (n) { return ('0' + n).slice(-2); };
  return p(h) + ':' + p(mi) + ':' + p(s);
}

// "3/9/2026" vira "03/09/2026"; data que não existe (31/02) devolve ''.
function normalizarData_(texto) {
  const m = String(texto == null ? '' : texto).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return '';
  const d = Number(m[1]), mo = Number(m[2]), a = Number(m[3]);
  const teste = new Date(Date.UTC(a, mo - 1, d));
  if (teste.getUTCFullYear() !== a || teste.getUTCMonth() !== mo - 1 || teste.getUTCDate() !== d) return '';
  const p = function (n) { return ('0' + n).slice(-2); };
  return p(d) + '/' + p(mo) + '/' + a;
}

// Lista completa de promotores cadastrados (BASE PROMOTORES), em ordem alfabética.
function adminListarPromotores(login, senha) {
  exigirAdmin_(login, senha);
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BASE PROMOTORES');
  if (!aba) return [];
  const dados = aba.getDataRange().getValues();
  const lista = [];
  for (let i = 1; i < dados.length; i++) {
    const nome = String(dados[i][0] || '').trim();
    const cpfBruto = String(dados[i][1] || '').replace(/\D/g, '');
    if (!nome && !cpfBruto) continue;
    lista.push({
      nome: nome,
      cpf: cpfBruto.padStart(11, '0'),
      fornecedor: String(dados[i][2] || '').trim(),
      contato: String(dados[i][3] || '').trim(),
      cadastro: textoDataCelula_(dados[i][4]),
      aceiteTermo: formatarAceiteTermo_(dados[i][6])
    });
  }
  lista.sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
  return lista;
}

// Altera nome, empresa e contato de um promotor (o CPF é a chave das visitas e não muda aqui).
// atualizarVisitas = true: as visitas JÁ registradas desse CPF passam a mostrar o nome e a empresa novos.
function adminSalvarPromotor(login, senha, cpf, nome, fornecedor, contato, atualizarVisitas, idPedido) {
  const quem = exigirAdmin_(login, senha);
  const cpfLimpo = String(cpf || '').replace(/\D/g, '').padStart(11, '0');
  const nomeNovo = textoSeguro_(nome, 120);
  const fornecedorNovo = textoSeguro_(fornecedor, 120);
  const contatoNovo = textoSeguro_(contato, 60);
  if (!nomeNovo) return { sucesso: false, msg: 'Informe o nome do promotor.' };
  if (!fornecedorNovo) return { sucesso: false, msg: 'Informe a empresa / fornecedor.' };

  return executarUmaVez_('ADM_', idPedido, function () {
    const planilha = SpreadsheetApp.getActiveSpreadsheet();
    const aba = planilha.getSheetByName('BASE PROMOTORES');
    if (!aba) return { sucesso: false, msg: "Aba 'BASE PROMOTORES' não encontrada." };

    const dados = aba.getDataRange().getValues();
    let linha = -1;
    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][1] || '').replace(/\D/g, '').padStart(11, '0') === cpfLimpo) { linha = i; break; }
    }
    if (linha === -1) return { sucesso: false, msg: 'Promotor não encontrado. Atualize a lista e tente de novo.' };

    const antes = { nome: String(dados[linha][0] || '').trim(), fornecedor: String(dados[linha][2] || '').trim(), contato: String(dados[linha][3] || '').trim() };
    // CPF (col. B) e demais colunas ficam como estão: só A, C e D mudam
    aba.getRange(linha + 1, 1).setValue(nomeNovo);
    aba.getRange(linha + 1, 3, 1, 2).setValues([[fornecedorNovo, contatoNovo]]);

    let visitas = 0;
    if (atualizarVisitas === true || atualizarVisitas === 'true') {
      const abaReg = planilha.getSheetByName('BASE REGISTRO');
      if (abaReg) {
        const reg = abaReg.getDataRange().getValues();
        for (let i = 2; i < reg.length; i++) {
          if (String(reg[i][1] || '').replace(/\D/g, '').padStart(11, '0') !== cpfLimpo) continue;
          if (String(reg[i][0] || '').trim() === nomeNovo && String(reg[i][2] || '').trim() === fornecedorNovo) continue;
          abaReg.getRange(i + 1, 1).setValue(nomeNovo);
          abaReg.getRange(i + 1, 3).setValue(fornecedorNovo);
          visitas++;
        }
      }
    }

    const mudancas = [];
    if (antes.nome !== nomeNovo) mudancas.push('nome "' + antes.nome + '" → "' + nomeNovo + '"');
    if (antes.fornecedor !== fornecedorNovo) mudancas.push('empresa "' + antes.fornecedor + '" → "' + fornecedorNovo + '"');
    if (antes.contato !== contatoNovo) mudancas.push('contato "' + antes.contato + '" → "' + contatoNovo + '"');
    registrarAuditoria_(quem, 'Editou promotor', 'CPF ' + cpfLimpo + ': ' + (mudancas.join('; ') || 'sem mudanças') + (visitas ? ' (' + visitas + ' visita(s) atualizada(s))' : ''));
    return { sucesso: true, msg: mudancas.length ? 'Dados do promotor atualizados.' : 'Nada mudou.', visitasAtualizadas: visitas };
  });
}

// Corrige uma visita (loja, data, entrada, saída, observação) ou "bate" a saída de quem esqueceu.
// "linha" é a linha da BASE REGISTRO que a tela mostrou; "conferencia" ({cpf, data, entrada}) garante que
// ainda é a MESMA visita (se outra pessoa mexeu na planilha nesse meio tempo, recusa em vez de gravar errado).
function adminSalvarVisita(login, senha, linha, conferencia, campos, idPedido) {
  const quem = exigirAdmin_(login, senha);
  const n = Number(linha);
  if (!(n >= 3) || n % 1 !== 0) return { sucesso: false, msg: 'Visita inválida. Atualize a lista e tente de novo.' };
  conferencia = conferencia || {}; campos = campos || {};

  const lojaTexto = nomeLojaAtual_(textoSeguro_(campos.loja, 120));
  const lojaOk = getLojas().filter(function (l) { return normalizarChave_(l.nome) === normalizarChave_(lojaTexto); })[0];
  if (!lojaOk) return { sucesso: false, msg: 'Escolha uma loja da lista.' };
  const data = normalizarData_(campos.data);
  if (!data) return { sucesso: false, msg: 'Data inválida. Use o formato dd/mm/aaaa.' };
  const entrada = normalizarHora_(campos.entrada);
  if (!entrada) return { sucesso: false, msg: 'Horário de entrada inválido. Use hh:mm.' };
  const saidaTexto = String(campos.saida == null ? '' : campos.saida).trim();
  const saida = saidaTexto ? normalizarHora_(saidaTexto) : '';
  if (saidaTexto && !saida) return { sucesso: false, msg: 'Horário de saída inválido. Use hh:mm.' };
  if (saida && saida < entrada) return { sucesso: false, msg: 'A saída não pode ser antes da entrada.' };
  const observacao = textoSeguro_(campos.observacao, 300);

  return executarUmaVez_('ADM_', idPedido, function () {
    const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BASE REGISTRO');
    if (!aba) return { sucesso: false, msg: "Aba 'BASE REGISTRO' não encontrada." };
    const dados = aba.getDataRange().getValues();
    if (n > dados.length) return { sucesso: false, msg: 'Esta visita não existe mais. Atualize a lista.' };

    const atual = dados[n - 1];
    const cpfAtual = String(atual[1] || '').replace(/\D/g, '').padStart(11, '0');
    const dataAtual = textoDataCelula_(atual[4]);
    const entradaAtual = textoHoraCelula_(atual[5]);
    if (cpfAtual !== String(conferencia.cpf || '').replace(/\D/g, '').padStart(11, '0') ||
        dataAtual !== String(conferencia.data || '').trim() || entradaAtual !== String(conferencia.entrada || '').trim()) {
      return { sucesso: false, msg: 'Esta visita foi alterada na planilha enquanto você editava. Atualize a lista e tente de novo.' };
    }

    const nomePromotor = String(atual[0] || '').trim();
    const saidaAntes = textoHoraCelula_(atual[6]);
    const antes = String(atual[3] || '').trim() + ' · ' + dataAtual + ' · ' + entradaAtual + ' → ' + (saidaAntes || 'sem saída') +
      (String(atual[7] || '').trim() ? ' · obs: ' + String(atual[7]).trim() : '');
    const bateuSaida = !!saida && !saidaAntes;
    aba.getRange(n, 4, 1, 5).setValues([[lojaOk.nome, data, entrada, saida, observacao]]);
    const depois = lojaOk.nome + ' · ' + data + ' · ' + entrada + ' → ' + (saida || 'sem saída') + (observacao ? ' · obs: ' + observacao : '');
    registrarAuditoria_(quem, bateuSaida ? 'Bateu saída' : 'Editou visita',
      nomePromotor + ' (CPF ' + cpfAtual + '), linha ' + n + ': ' + antes + '  ⇒  ' + depois);
    return { sucesso: true, msg: bateuSaida ? 'Saída registrada.' : 'Visita atualizada.' };
  });
}