/******************************************************************************
 * DADOS INICIAIS (carga inicial)
 * Gravados só em abas VAZIAS, na primeira instalação. Depois, tudo é
 * editado pelo site (Cadastros). Rodar de novo não duplica nada.
 ******************************************************************************/

const SEED_CATEGORIAS = [
  ['Refrigeração', ['Câmara fria', 'Balcão / expositor refrigerado', 'Ilha / freezer de congelados', 'Rack / central de compressores', 'Máquina de gelo']],
  ['Climatização', ['Ar-condicionado split', 'Cortina de ar', 'Exaustão e ventilação']],
  ['Equipamentos de Padaria', ['Forno', 'Amassadeira / masseira', 'Cilindro / modeladora', 'Câmara de fermentação / estufa', 'Fatiadora de pão']],
  ['Equipamentos de Açougue e Frios', ['Serra fita', 'Moedor de carne', 'Fatiador de frios', 'Seladora / embaladora']],
  ['Frente de Caixa e TI', ['PDV / checkout', 'Balança', 'Impressora / etiquetadora', 'Rede e internet', 'Máquina de cartão']],
  ['Elétrica e Iluminação', ['Quadro e disjuntores', 'Tomadas e fiação', 'Iluminação', 'Gerador', 'Nobreak / estabilizador']],
  ['Hidráulica', ['Vazamento', 'Entupimento / esgoto', "Caixa d'água / bomba", 'Caixa de gordura', 'Louças e metais']],
  ['Civil e Acabamento', ['Pintura', 'Piso e revestimento', 'Forro', 'Telhado / calha', 'Infiltração']],
  ['Segurança e Acessos', ['CFTV / câmeras', 'Alarme', 'Porta automática', 'Porta de enrolar', 'Portas e fechaduras']],
  ['Logística e Movimentação', ['Paleteira', 'Empilhadeira', 'Carrinhos e cestas', 'Doca / rampa']],
  ['Mobiliário e Comunicação Visual', ['Gôndolas e prateleiras', 'Móveis de checkout', 'Letreiro / fachada', 'Sinalização interna']],
  ['Áreas Externas e Jardinagem', ['Corte de grama / roçada', 'Poda de árvores e jardim', 'Estacionamento e calçadas', 'Muros, cercas e portões', 'Limpeza de terreno']]
];

// Escopo atual (decisão do usuário, 26/09/2026): só manutenção de equipamentos, máquinas, imóvel e áreas externas.
// Categorias de TI ficam INATIVAS ("em espera"), sem apagar — reative pelo site em Cadastros → Categorias.
const CATEGORIAS_EM_ESPERA = ['Frente de Caixa e TI'];

/** Aplica o escopo acima uma única vez em planilhas já instaladas (não mexe de novo se o usuário reativar). */
function ajustesEscopo_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('AJUSTE_ESCOPO_V1')) return [];
  const feito = [];
  table_('CATEGORIAS').filter(c => CATEGORIAS_EM_ESPERA.indexOf(c.NOME_CATEGORIA) >= 0 && c.STATUS !== 'INATIVO').forEach(c => {
    update_('CATEGORIAS', 'ID_CATEGORIA', c.ID_CATEGORIA, { STATUS: 'INATIVO' }, null);
    feito.push('Categoria em espera: ' + c.NOME_CATEGORIA);
  });
  const novas = SEED_CATEGORIAS.filter(c => !table_('CATEGORIAS').some(x => x.NOME_CATEGORIA === c[0]));
  novas.forEach(c => {
    const idCat = newId_('CATEGORIAS');
    insert_('CATEGORIAS', { ID_CATEGORIA: idCat, NOME_CATEGORIA: c[0], STATUS: 'ATIVO' });
    const ids = newIds_('SUBCATEGORIAS', c[1].length);
    insertMany_('SUBCATEGORIAS', c[1].map((s, i) => ({ ID_SUBCATEGORIA: ids[i], ID_CATEGORIA: idCat, NOME_SUBCATEGORIA: s, STATUS: 'ATIVO' })));
    const prios = ['EMERGENCIA', 'ALTA', 'MEDIA', 'BAIXA'];
    const idsSla = newIds_('SLA_MATRIZ', prios.length);
    insertMany_('SLA_MATRIZ', prios.map((p, i) => {
      const v = (SEED_SLA_EXCECOES[c[0]] && SEED_SLA_EXCECOES[c[0]][p]) || SEED_SLA_BASE[p];
      return { ID_SLA: idsSla[i], ID_CATEGORIA: idCat, PRIORIDADE: p, HORAS_1O_ATENDIMENTO: v[0], HORAS_SOLUCAO: v[1], TIPO_CONTAGEM: v[2], ATIVO: 'SIM' };
    }));
    feito.push('Nova categoria: ' + c[0] + ' (' + c[1].length + ' subcategorias e prazos)');
  });
  props.setProperty('AJUSTE_ESCOPO_V1', new Date().toISOString());
  return feito;
}

const SEED_SLA_BASE = { EMERGENCIA: [2, 8, 'CORRIDAS'], ALTA: [4, 24, 'UTEIS'], MEDIA: [8, 72, 'UTEIS'], BAIXA: [24, 240, 'UTEIS'] };
const SEED_SLA_EXCECOES = {
  'Refrigeração': { EMERGENCIA: [1, 4, 'CORRIDAS'], ALTA: [2, 12, 'UTEIS'] },
  'Frente de Caixa e TI': { EMERGENCIA: [1, 4, 'CORRIDAS'], ALTA: [2, 8, 'UTEIS'] },
  'Segurança e Acessos': { EMERGENCIA: [1, 4, 'CORRIDAS'] },
  'Equipamentos de Padaria': { ALTA: [4, 16, 'UTEIS'] },
  'Equipamentos de Açougue e Frios': { ALTA: [4, 16, 'UTEIS'] }
};

const SEED_EQUIPES = ['Manutenção Interna', 'Terceiros — Refrigeração', 'Terceiros — Equipamentos de Padaria e Açougue', 'Terceiros — Segurança Eletrônica e TI'];

const FORMAS_PADRAO = ['PIX', 'Boleto', 'Transferência', 'Cartão', 'Outros'];

const SEED_MATERIAIS = [
  ['GAS-R404A', 'Gás refrigerante R404A', 'KG'], ['GAS-R410A', 'Gás refrigerante R410A', 'KG'],
  ['GAXETA-CAM', 'Gaxeta / borracha de porta de câmara fria', 'M'], ['CTRL-TEMP', 'Controlador digital de temperatura', 'UN'],
  ['RES-DEGELO', 'Resistência de degelo', 'UN'], ['VENT-EVAP', 'Motor ventilador de evaporador', 'UN'],
  ['LAM-SERRA', 'Lâmina de serra fita', 'UN'], ['DISCO-MOED', 'Disco / faca de moedor de carne', 'UN'],
  ['CORREIA-AMASS', 'Correia de amassadeira', 'UN'], ['RES-FORNO', 'Resistência de forno', 'UN'],
  ['LED-T8-18W', 'Lâmpada LED tubular T8 18W', 'UN'], ['LED-HB-100W', 'Luminária LED high bay 100W', 'UN'],
  ['DISJ-20A', 'Disjuntor 20A', 'UN'], ['CABO-2,5', 'Cabo flexível 2,5 mm²', 'M'],
  ['FILTRO-AC', 'Filtro de ar-condicionado', 'UN'], ['OLEO-GER', 'Óleo lubrificante para gerador', 'L'],
  ['RODA-PAL', 'Roda de paleteira', 'UN'], ['SIFAO-UNI', 'Sifão universal', 'UN']
];

const SEED_CHECKLISTS = [
  ['Preventiva câmara fria', 'Refrigeração', [['Temperatura registrada (°C)', 'NUMERO'], ['Borracha / gaxeta da porta vedando', 'OK_NOK'], ['Evaporador limpo e sem gelo acumulado', 'OK_NOK'], ['Degelo funcionando', 'OK_NOK'], ['Dreno livre', 'OK_NOK'], ['Alarme de temperatura / porta testado', 'OK_NOK'], ['Iluminação interna funcionando', 'OK_NOK'], ['Foto do painel / termômetro', 'FOTO']]],
  ['Preventiva balcões e ilhas refrigeradas', 'Refrigeração', [['Temperatura registrada (°C)', 'NUMERO'], ['Condensador limpo', 'OK_NOK'], ['Ventiladores funcionando', 'OK_NOK'], ['Cortina noturna / tampas em bom estado', 'OK_NOK'], ['Dreno livre, sem água no piso', 'OK_NOK'], ['Iluminação do expositor', 'OK_NOK']]],
  ['Preventiva rack de compressores', 'Refrigeração', [['Pressão de sucção', 'NUMERO'], ['Pressão de descarga', 'NUMERO'], ['Nível de óleo dos compressores', 'OK_NOK'], ['Sem vazamento de gás (teste)', 'OK_NOK'], ['Condensadora limpa', 'OK_NOK'], ['Quadro elétrico sem aquecimento', 'OK_NOK']]],
  ['Preventiva forno e equipamentos de padaria', 'Equipamentos de Padaria', [['Forno atinge a temperatura programada', 'OK_NOK'], ['Vedação da porta do forno', 'OK_NOK'], ['Correias da amassadeira sem desgaste', 'OK_NOK'], ['Cilindro com proteção e botão de emergência funcionando', 'OK_NOK'], ['Aterramento dos equipamentos', 'OK_NOK'], ['Exaustão da padaria funcionando', 'OK_NOK']]],
  ['Preventiva açougue e frios', 'Equipamentos de Açougue e Frios', [['Lâmina da serra fita em bom estado', 'OK_NOK'], ['Proteções e botão de emergência da serra', 'OK_NOK'], ['Moedor: disco e faca em bom estado', 'OK_NOK'], ['Fatiador: lâmina afiada e proteção instalada', 'OK_NOK'], ['Aterramento dos equipamentos', 'OK_NOK']]],
  ['Teste de gerador', 'Elétrica e Iluminação', [['Partida em teste', 'OK_NOK'], ['Nível de combustível (%)', 'NUMERO'], ['Nível de óleo', 'OK_NOK'], ['Bateria carregada', 'OK_NOK'], ['Transferência automática testada', 'OK_NOK'], ['Horímetro', 'NUMERO']]],
  ['Preventiva ar-condicionado (PMOC)', 'Climatização', [['Limpar ou trocar filtros', 'OK_NOK'], ['Limpar serpentina', 'OK_NOK'], ['Dreno e bandeja', 'OK_NOK'], ['Temperatura de insuflamento (°C)', 'NUMERO'], ['Condensadora limpa e fixa', 'OK_NOK']]],
  ['Vistoria geral da loja', 'Civil e Acabamento', [['Iluminação do salão completa', 'OK_NOK'], ['Forro sem manchas de infiltração', 'OK_NOK'], ['Piso sem peças soltas', 'OK_NOK'], ['Gôndolas firmes e sem pontas cortantes', 'OK_NOK'], ['Porta automática abrindo e fechando', 'OK_NOK'], ['Caixa de gordura sem transbordo', 'OK_NOK'], ['Letreiro da fachada aceso', 'OK_NOK']]]
];

const SEED_FERIADOS = [
  ['2026-01-01', 'Confraternização Universal'], ['2026-02-16', 'Carnaval (ponto facultativo)'], ['2026-02-17', 'Carnaval (ponto facultativo)'],
  ['2026-04-03', 'Sexta-feira Santa'], ['2026-04-21', 'Tiradentes'], ['2026-05-01', 'Dia do Trabalho'],
  ['2026-06-04', 'Corpus Christi (ponto facultativo)'], ['2026-09-07', 'Independência do Brasil'], ['2026-10-12', 'Nossa Senhora Aparecida'],
  ['2026-11-02', 'Finados'], ['2026-11-15', 'Proclamação da República'], ['2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra'],
  ['2026-12-25', 'Natal']
]; // valem todo ano (dia e mês); Carnaval, Sexta-feira Santa e Corpus Christi são recalculados pela Páscoa

function pad6_(n) { return String(n).padStart(6, '0'); }

/** Grava os dados iniciais nas abas que ainda estão vazias. Retorna a lista do que foi carregado. */
function seedSeVazio_() {
  const feito = [];
  const vazia = name => table_(name).length === 0;

  const catIds = {};
  if (vazia('CATEGORIAS')) {
    insertMany_('CATEGORIAS', SEED_CATEGORIAS.map((c, i) => ({ ID_CATEGORIA: 'CAT-' + pad6_(i + 1), NOME_CATEGORIA: c[0], STATUS: 'ATIVO' })));
    feito.push(SEED_CATEGORIAS.length + ' categorias');
  }
  table_('CATEGORIAS').forEach(c => catIds[c.NOME_CATEGORIA] = c.ID_CATEGORIA);

  if (vazia('SUBCATEGORIAS')) {
    const subs = [];
    SEED_CATEGORIAS.forEach(c => c[1].forEach(s => {
      if (catIds[c[0]]) subs.push({ ID_SUBCATEGORIA: 'SUB-' + pad6_(subs.length + 1), ID_CATEGORIA: catIds[c[0]], NOME_SUBCATEGORIA: s, STATUS: 'ATIVO' });
    }));
    insertMany_('SUBCATEGORIAS', subs);
    feito.push(subs.length + ' subcategorias');
  }

  if (vazia('SLA_MATRIZ')) {
    const rows = [];
    SEED_CATEGORIAS.forEach(c => {
      if (!catIds[c[0]]) return;
      ['EMERGENCIA', 'ALTA', 'MEDIA', 'BAIXA'].forEach(p => {
        const v = (SEED_SLA_EXCECOES[c[0]] && SEED_SLA_EXCECOES[c[0]][p]) || SEED_SLA_BASE[p];
        rows.push({ ID_SLA: 'SLA-' + pad6_(rows.length + 1), ID_CATEGORIA: catIds[c[0]], PRIORIDADE: p, HORAS_1O_ATENDIMENTO: v[0], HORAS_SOLUCAO: v[1], TIPO_CONTAGEM: v[2], ATIVO: 'SIM' });
      });
    });
    insertMany_('SLA_MATRIZ', rows);
    feito.push(rows.length + ' prazos de SLA');
  }

  if (vazia('EQUIPES')) {
    insertMany_('EQUIPES', SEED_EQUIPES.map((n, i) => ({ ID_EQUIPE: 'EQP-' + pad6_(i + 1), NOME_EQUIPE: n, STATUS: 'ATIVO' })));
    feito.push(SEED_EQUIPES.length + ' equipes');
  }

  if (vazia('FORMAS_PAGAMENTO')) {
    insertMany_('FORMAS_PAGAMENTO', FORMAS_PADRAO.map((n, i) => ({ ID_FORMA: 'FPG-' + pad6_(i + 1), NOME: n, STATUS: 'ATIVO' })));
    feito.push(FORMAS_PADRAO.length + ' formas de pagamento');
  }

  if (vazia('MATERIAIS')) {
    insertMany_('MATERIAIS', SEED_MATERIAIS.map((m, i) => ({ ID_MATERIAL: 'MAT-' + pad6_(i + 1), CODIGO_INSUMO: m[0], DESCRICAO: m[1], UNIDADE_MEDIDA: m[2], STATUS: 'ATIVO' })));
    feito.push(SEED_MATERIAIS.length + ' materiais');
  }

  if (vazia('CHECKLISTS')) {
    insertMany_('CHECKLISTS', SEED_CHECKLISTS.filter(c => catIds[c[1]]).map((c, i) => ({
      ID_CHECKLIST: 'CKL-' + pad6_(i + 1), TITULO: c[0], ID_CATEGORIA: catIds[c[1]],
      ITENS_JSON: JSON.stringify(c[2].map((it, j) => ({ id: j + 1, item: it[0], tipo: it[1] }))), VERSAO: 1, STATUS: 'ATIVO'
    })));
    feito.push(SEED_CHECKLISTS.length + ' checklists');
  }

  if (vazia('FERIADOS')) {
    insertMany_('FERIADOS', SEED_FERIADOS.map((f, i) => {
      const p = f[0].split('-').map(Number);
      return { ID_FERIADO: 'FER-' + pad6_(i + 1), DATA: new Date(p[0], p[1] - 1, p[2]), DESCRICAO: f[1], ABRANGENCIA: 'NACIONAL' };
    }));
    feito.push(SEED_FERIADOS.length + ' feriados');
  }
  return feito;
}
