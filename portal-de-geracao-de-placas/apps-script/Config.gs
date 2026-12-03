// =====================================================================
// CONFIGURAÇÃO — BASE PLACAS PROMOCIONAIS (Gerador de Placas Meu Prata)
// Se mudar o nome de uma aba ou de uma planilha, troque só aqui.
// =====================================================================
var CONFIG = {
  // Abas desta planilha (criadas e formatadas pelo menu ⚙️ Preparar a planilha)
  ABA_OFERTAS: 'OFERTAS',
  ABA_PRODUTOS: 'PRODUTOS',
  ABA_DESCRICOES: 'DESCRIÇÕES',
  ABA_MODELOS: 'MODELOS',
  ABA_HISTORICO: 'HISTÓRICO',
  ABA_ACESSOS: 'ACESSOS',      // quem pode imprimir, cadastrar ofertas, mexer em modelos etc.
  ABA_LEIAME: 'LEIA-ME',

  // Planilha do Portal (01. BASE LINKS - MEU PRATA): de lá vem a aba LOGIN (mesmos usuários e senhas do Portal)
  PLANILHA_LOGIN_ID: 'COLE_AQUI_O_ID_DA_PLANILHA_DE_LOGIN_DO_PORTAL',

  // Planilha antiga (BASE PLACAS CANVAS): usada só pelo menu "Importar dados da planilha antiga"
  PLANILHA_ANTIGA_ID: 'COLE_AQUI_O_ID_DA_PLANILHA_ANTIGA',

  // Pasta do Drive onde ficam as imagens dos modelos (criada sozinha ao lado desta planilha)
  PASTA_MODELOS: 'MODELOS DE PLACAS',

  // As permissões ficam na aba ACESSOS (tela 🔐 Acessos do site). Enquanto ninguém tiver a permissão ACESSOS,
  // pode tudo quem tem nível da coluna E da aba LOGIN menor ou igual a este número (1 = diretoria ... 6 = escritório · 7 = loja).
  NIVEL_EDITAR: 6,

  // Aparece no rodapé do menu do portal: confira depois de publicar uma nova versão
  VERSAO: 'Versão 02/12 (ajuste da faixa · avulsa lado a lado) · gerador de placas'
};

// Colunas da aba OFERTAS (0 = coluna A). As colunas K em diante são preenchidas pelo script.
var COL = {
  PRODUTO: 0,      // A  PRODUTO (pode ficar vazio: o script busca pelo EAN / código)
  EAN: 1,          // B  EAN
  CODIGO: 2,       // C  CÓD. INTERNO (opcional; serve no lugar do EAN)
  PLATAFORMA: 3,   // D  PLATAFORMA
  PRECO_DE: 4,     // E  PREÇO DE
  PRECO_POR: 5,    // F  PREÇO POR
  INICIO: 6,       // G  INÍCIO
  FIM: 7,          // H  FIM
  MODELO: 8,       // I  MODELO (nome da aba MODELOS; vazio = modelo padrão)
  PROMO: 9,        // J  NOME DA PROMO / OBSERVAÇÃO
  DESC_PLACA: 10,  // K  NOME NA PLACA        (calculado)
  PRECO_MEDIDA: 11,// L  PREÇO POR L/KG       (calculado)
  VALIDADE: 12,    // M  VALIDADE NA PLACA    (calculado)
  CONFERENCIA: 13, // N  CONFERÊNCIA          (calculado)
  LIMITE: 14,      // O  LIMITE POR CLIENTE   (opcional: 3 -> "LIMITADO A 3 UNIDADES POR CLIENTE.")
  CLUBE: 15,       // P  PREÇO CLUBE          (opcional: vira o preço destacado; o POR vira o "preço normal")
  EXCETO: 16,      // Q  EXCETO               (opcional: "ULTRA PARADISE" -> sai "EXCETO ULTRA PARADISE" embaixo do nome)
  LOJAS: 17,       // R  LOJAS                (opcional: vazio/TODAS = todas · "MEU PRATA 08, MEU PRATA 12" = só essas lojas veem a oferta)
  AJUSTE: 18,      // S  AJUSTE DO PREÇO      (o site preenche: "tamanho;horizontal;vertical", ex.: "110;0;-2")
  OBS: 19,         // T  OBSERVAÇÃO NA PLACA  (opcional: sai na faixa amarela entre o nome e o preço)
  INCLUIDO: 20,    // U  INCLUÍDO EM          (o site preenche: data e hora em que a oferta foi cadastrada/importada)
  INCLUIDO_POR: 21 // V  INCLUÍDO POR         (o site preenche: quem e de onde, ex.: "Thiago · folheto")
};
var TOTAL_COLUNAS_OFERTAS = 22;
var COLUNAS_DIGITADAS_OFERTAS = 10; // A até J

// PRODUTOS: mesma ordem da antiga BASE ESTOQUE PRODUTOS (dá para colar a exportação do sistema direto)
var COL_PROD = { CODIGO: 0, EAN: 1, DESCRICAO: 2, ESTOQUE: 3, PRECO: 4, CUSTO: 5 };

// DESCRIÇÕES: o nome da placa de cada produto (vários sabores podem ter o mesmo nome)
var COL_DESC = { EAN: 0, CODIGO: 1, PRODUTO: 2, NOME_PLACA: 3, FAMILIA: 4, ATUALIZADO: 5, POR: 6 };

// MODELOS
// Cada modelo é de UM tamanho (A4, A5 ou A6) e tem a sua própria arte em TOPO/RODAPE.
// Nome = "A5 - QUARTA VERDE" · campanha = "QUARTA VERDE". (TOPO_DEITADA/RODAPE_DEITADA: só modelos antigos)
var COL_MOD = { NOME: 0, TOPO: 1, RODAPE: 2, COR_NOME: 3, COR_PRECO: 4, CHAMADA: 5, PADRAO: 6, ATIVO: 7, CRIADO: 8, POR: 9,
                ESTILO: 10, TOPO_DEITADA: 11, RODAPE_DEITADA: 12, VALIDADE: 13, TAMANHO: 14, AVISO: 15, SELO: 16, LOJAS: 17, LIMITE: 18, AJUSTE: 19 };
var TOTAL_COLUNAS_MODELOS = 20; // AJUSTE = posição/tamanho padrão do preço neste modelo ("tamanho;horizontal;vertical") // LOJAS = liberado para as lojas usarem na placa avulsa (vazio = SIM) · LIMITE = estilo do limite (TEXTO ou FAIXA amarela) // SELO = imagem da aba "Preço elo Crédito" recortada do PDF (estilo cartão)
