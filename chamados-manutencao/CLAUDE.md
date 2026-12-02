# Sistema de Chamados de Manutenção — Grupo Meu Prata

> **Instruções para o Claude Code.** Este arquivo é a especificação oficial e completa do sistema.
> Leia tudo antes de começar. Siga a ordem das fases (seção 15). Não invente regras: se algo não
> estiver aqui, pergunte ao usuário. Todo o texto de interface, e-mails e mensagens é em **português do Brasil**.

---

## 0. O que tem neste pacote

| Caminho | O que é | Como usar |
| --- | --- | --- |
| `CLAUDE.md` | Esta especificação | Fonte da verdade |
| `base_fase1/Code.gs` | Backend da Fase 1 já escrito (estrutura, login, sessões, permissões, usuários, importação, cadastros, parâmetros, auditoria) | Ponto de partida. Revise, teste e evolua; não reescreva do zero sem motivo |
| `base_fase1/Seed.gs` | Dados iniciais (categorias, subcategorias, SLA, equipes, materiais, checklists, feriados) | Gravados só em abas vazias |
| `base_fase1/Index.html` | Site da Fase 1 (SPA) | Base funcional; o visual deve ser ajustado ao padrão do usuário (seção 12.1) |
| `base_fase1/appsscript.json` | Manifesto do projeto Apps Script | Usar com `clasp` |
| `referencia/Carga_Inicial_Chamados_Manutencao.xlsx` | Mesmos dados do Seed + lista real de lojas, em planilha | Conferência humana |
| `referencia/sistema_atual.png` | Print do sistema que a empresa usa hoje | **Só referência de funções**, não de visual |

---

## 1. Contexto do negócio

- **Empresa:** Grupo Meu Prata — **rede de supermercados** (setores: mercearia, açougue, padaria atendimento e produção, FLV, frente de caixa, depósito).
- **Unidades:** 24 lojas Meu Prata (01 a 25, exceto 13), **13 = CD / escritório**, e 2 lojas **Rede Fruti** (101 Barreiro, 102 Caiçara). Total 27 unidades; 26 são lojas.
- **Objetivo:** abrir, triar, distribuir, programar, executar, fechar e analisar manutenções prediais e de equipamentos (refrigeração, padaria, açougue, caixa, elétrica etc.).
- **Usuário que encomendou:** time de Inteligência Comercial (conta dona: `(e-mail do responsável)`).

---

## 2. Recursos Google já existentes

| Recurso | Nome | ID |
| --- | --- | --- |
| Pasta do projeto no Drive | — | `1ATuX4apdaAz8VvFmtPV72o6zYM5a5VDV` |
| Planilha (banco de dados) | `01. BANCO DE DADOS` | `1Bl0jdQcrNo8JCB6TeF19citAZoU_MZdLgIOPxApTXpU` |
| Pasta das fotos | `01. FOTOS DOS CHAMADOS` | `1Ij1AGY0jgBz3Whd7-JmaG_79BNgZQuu0` |

**Aba de lojas existente** na planilha: hoje chama `Página1` (o usuário pode renomear para `DADOS`; o código aceita os dois nomes). Layout **por posição** (a linha 1 não é um cabeçalho confiável):

| Coluna | Conteúdo | Exemplo |
| --- | --- | --- |
| A | Número da loja | `1`, `2`, … `25`, `101`, `102` |
| B | Nome | `01 MEU PRATA MANACÁS` |
| C | Nome no BI | `1 - 01 MEU PRATA MANACÁS` |
| D | Número | `1` |
| E | Nome curto | `Meu Prata 01` |
| F | Gerente | `Rafael Pereira` |
| G–N | Sub gerente, encarregados (caixa, mercearia, açougue, padaria atendimento/produção, FLV), conferente | nomes |
| O | Aux ADM | `Nathiele` |

Linhas com a coluna A vazia ou não numérica (título, "Observações") devem ser ignoradas. **Nunca apague nem altere essa aba.**

**Conta Gmail comum** → limite de **100 destinatários de e-mail por dia** e 90 min/dia de execução de gatilhos. Respeite (seção 9.8).

---

## 3. Arquitetura e regras inegociáveis

| Camada | Tecnologia |
| --- | --- |
| Banco de dados | Google Sheets — a planilha acima, **não crie outra** |
| Backend / API | Google Apps Script (V8), projeto **vinculado à planilha** |
| Frontend | SPA em HTML5 + CSS + JavaScript puro, servida por `HtmlService` |
| Arquivos | Google Drive (pasta de fotos acima) |
| E-mail | `MailApp` |

Regras:

1. **Sem dados fictícios no código.** Listas vêm das abas ou de `CONFIGURACOES`. A única exceção é o `Seed.gs` (carga inicial, só em abas vazias).
2. **Colunas mapeadas pelo nome do cabeçalho (linha 1)**, nunca por posição. Exceções documentadas: a aba de lojas de origem (`DADOS`/`Página1`) e `IMPORT_LOGINS`, que são lidas por posição.
3. **Relacionamentos só por IDs únicos e imutáveis** no formato `PREFIXO-000001` (chamados: `CH-AAAA-000001`, sequência reinicia por ano). Nunca por nome, loja ou número de linha.
4. **Toda permissão é checada no backend.** Esconder botão no HTML é só conforto visual.
5. **Nada é apagado:** registros são inativados (`STATUS = INATIVO` ou `ATIVO = NAO`) ou cancelados, com log. Exceção: `FERIADOS` pode excluir linha.
6. **Fuso único `America/Sao_Paulo`.** Datas gravadas como objeto `Date`, nunca texto. Para o navegador, datas vão como texto ISO.
7. **Preserve dados existentes** na planilha. Não apague abas nem linhas sem autorização do usuário.
8. O backend **nunca devolve abas inteiras**: só os campos que a tela precisa, já filtrados por perfil e escopo. `SENHA_HASH`, `SENHA_SALT` e tokens nunca saem do servidor.
9. Toda gravação concorrente usa `LockService`. IDs gerados com trava e contador em Script Properties.
10. Toda criação/alteração/inativação gera linha em `LOG_AUDITORIA` (valor anterior e novo, campo a campo).

---

## 4. Como publicar (clasp)

1. Usuário ativa a API do Apps Script em https://script.google.com/home/usersettings.
2. `npm install -g @google/clasp` e `clasp login` (conta dona da planilha).
3. Se ainda não houver script vinculado: `clasp create --type sheets --title "Chamados de Manutenção" --parentId 1Bl0jdQcrNo8JCB6TeF19citAZoU_MZdLgIOPxApTXpU`. Se já houver, `clasp clone <scriptId>`.
4. Copie os arquivos de `base_fase1/` para a pasta do projeto clasp e rode `clasp push`.
5. Na planilha, recarregue: aparece o menu **⚙ Sistema de Chamados**. Rode, nesta ordem:
   1. *Instalar / atualizar estrutura* (cria as 37 abas, formata, protege, grava Seed e configurações, importa lojas).
   2. *Criar primeiro ADMIN* (caixas de diálogo; nenhuma senha no código).
   3. *Instalar rotinas automáticas*.
6. Publicar: `clasp deploy` ou, no editor, **Implantar → Nova implantação → App da Web**, **Executar como: Eu**, **Quem pode acessar: Qualquer pessoa** (login é próprio do sistema; lojas não têm conta Google).
7. Copiar a URL `/exec` para o parâmetro `WEBAPP_URL` (tela Parâmetros ou aba `CONFIGURACOES`).
8. O usuário preenche a aba `IMPORT_LOGINS` a partir da linha 2 (layout na seção 8, Grupo C).

Depois de cada fase: `clasp push`, **nova versão da implantação** (a URL `/exec` só muda de conteúdo quando a implantação é atualizada) e roteiro de testes da fase.

---

## 5. Perfis e permissões

Códigos exatos em `USUARIOS.PERFIL`: `LOJA`, `TECNICO`, `COORDENADOR`, `GERENTE_GERAL`, `ADMIN`. `COORDENADOR+` = Coordenador, Gerente Geral e Admin.

| Perfil | Escopo de dados | Pode | Não pode |
| --- | --- | --- | --- |
| LOJA | Só as lojas vinculadas em `USUARIO_LOJAS` | Abrir chamado, anexar fotos, comentar (público), acompanhar, confirmar ou recusar conclusão, avaliar, ver calendário e histórico de equipamentos da loja, sugestões e reclamações | Atribuir técnico, mudar prioridade ou prazo, ver `HISTORICO_PRAZOS`, ver comentários internos, ver custos |
| TECNICO | Chamados atribuídos a ele ou à sua equipe | Iniciar, pausar (AGUARDANDO com motivo), concluir; diagnóstico, causa, serviço, materiais, fotos, checklist; abrir chamado em visita; comentar (interno e público); gerar link de fotos | Alterar prazo ou prioridade, reatribuir, cancelar, ver chamados de outros técnicos |
| COORDENADOR | **Todas as lojas** | Triagem, atribuição, prioridade, programação, prazo (com justificativa), reabertura, cancelamento, aprovar custo até a alçada, cadastros de lojas/técnicos/equipamentos/preventivas/checklists, usuários LOJA e TECNICO | Criar Coordenador ou acima, parâmetros do sistema |
| GERENTE_GERAL | Todas | Tudo do Coordenador + criar/inativar Coordenadores, aprovar acima da alçada, **editar a alçada**, contratos, fornecedores, custos, auditoria (leitura) | Demais parâmetros técnicos |
| ADMIN | Tudo | Usuários de qualquer nível, todos os parâmetros, matriz de SLA, sincronização manual | — |

**Regra de visibilidade da LOJA:** vê só o `PRAZO_VIGENTE`. Nunca vê `HISTORICO_PRAZOS`, quem alterou prazo nem o motivo, nem registros com `VISIVEL_LOJA = NAO`. Notificação de mudança de prazo para a loja diz apenas "Nova previsão: dd/mm/aaaa".

**Aplicação no backend:** cada função pública valida sessão, perfil (`exigir_`) e escopo de loja (`podeVerLoja_`). Falha → erro + `LOG_AUDITORIA` com `ACAO = ACESSO_NEGADO`.

### 5.1 Matriz de edição pelo site (tudo é editável pelo site, conforme o nível)

Legenda: **E** cria/edita/inativa · **V** só vê · **P** só os próprios · **—** sem acesso.

| Cadastro ou parâmetro | LOJA | TECNICO | COORD. | G. GERAL | ADMIN |
| --- | --- | --- | --- | --- | --- |
| Meu perfil e senha | P | P | P | P | P |
| Usuários LOJA e TECNICO | — | — | E | E | E |
| Usuários COORDENADOR | — | — | — | E | E |
| Usuários GERENTE_GERAL e ADMIN | — | — | — | — | E |
| Lojas e vínculo usuário–loja | V (própria) | V | E | E | E |
| Janelas de manutenção | V | V | E | E | E |
| Técnicos e equipes | — | V | E | E | E |
| Equipamentos e QR Code | V | V | E | E | E |
| Categorias e subcategorias | V | V | V | E | E |
| Materiais | — | V | E | E | E |
| Fornecedores e contratos | — | — | V | E | E |
| Preventivas | V | V | E | E | E |
| Modelos de checklist | — | V | E | E | E |
| Matriz de SLA | — | — | V | V | E |
| Feriados | — | — | V | E | E |
| Alçada de aprovação (`ALCADA_COORDENADOR`) | — | — | V | **E** | E |
| Demais `CONFIGURACOES` | — | — | — | V | E |
| Log de auditoria | — | — | — | V | V |

IDs, datas de criação, hashes e tokens nunca são editáveis. O `base_fase1/Code.gs` já implementa isso com o objeto `CAD` (cadastro genérico guiado por metadados).

---

## 6. Ciclo de vida do chamado

| Status | Significado | Relógio do SLA |
| --- | --- | --- |
| ABERTO | Registrado | Correndo |
| TRIAGEM | Coordenador classificando | Correndo |
| PROGRAMADO | Técnico/equipe atribuídos, data e hora marcadas | Correndo |
| EM_EXECUCAO | Técnico iniciou | Correndo |
| AGUARDANDO | Parado por motivo | Pausado (se o motivo pausa) |
| CONCLUIDO | Técnico finalizou; aguarda a loja | Parado |
| FECHADO | Loja confirmou ou fechamento automático | Encerrado |
| REABERTO | Loja recusou ou Coordenador reabriu | Correndo (novo prazo) |
| CANCELADO | Duplicado, indevido, desistido | Encerrado |

**Transições permitidas** (qualquer outra é recusada no backend; toda transição grava `HISTORICO_CHAMADOS`):

| De | Para | Quem | Obrigatório |
| --- | --- | --- | --- |
| (novo) | ABERTO | LOJA, TECNICO, COORDENADOR+, rotina de preventiva | Loja, categoria, descrição, urgência |
| ABERTO | TRIAGEM | COORDENADOR+ | — |
| ABERTO / TRIAGEM | PROGRAMADO | COORDENADOR+ | Técnico ou equipe, data, hora, prioridade |
| PROGRAMADO | PROGRAMADO (reagendar) | COORDENADOR+ | Nova data e motivo |
| TRIAGEM / PROGRAMADO | EM_EXECUCAO | Técnico atribuído (ou COORDENADOR+ em emergência) | Início automático |
| EM_EXECUCAO / PROGRAMADO | AGUARDANDO | Técnico atribuído, COORDENADOR+ | `MOTIVO_AGUARDANDO` + observação |
| AGUARDANDO | EM_EXECUCAO ou PROGRAMADO | Técnico atribuído, COORDENADOR+ | — |
| EM_EXECUCAO | CONCLUIDO | Técnico atribuído | Diagnóstico, causa, serviço, ≥ 1 foto; checklist completo se preventiva |
| CONCLUIDO | FECHADO | LOJA ou rotina após `DIAS_FECHAMENTO_AUTO` (3) | Avaliação opcional |
| CONCLUIDO | REABERTO | LOJA | Motivo da recusa |
| FECHADO | REABERTO | COORDENADOR+ até `DIAS_REABERTURA_MAX` (30) dias | Motivo |
| REABERTO | TRIAGEM ou PROGRAMADO | COORDENADOR+ | Igual à programação |
| Qualquer, exceto FECHADO | CANCELADO | COORDENADOR+ (LOJA só se ABERTO) | Motivo |

EMERGÊNCIA pode ir de ABERTO direto para EM_EXECUCAO. Motivos de AGUARDANDO em `MOTIVOS_AGUARDANDO`; os de `MOTIVOS_AGUARDANDO_PAUSA_SLA` (PECA, FORNECEDOR, APROVACAO_CUSTO) pausam o SLA.

---

## 7. Motor de SLA

- Prazo pela aba `SLA_MATRIZ` (categoria × prioridade), com dois tempos: **1º atendimento** e **solução**.
- Prioridades: `EMERGENCIA` (risco à segurança, perda de mercadoria, setor/loja parado), `ALTA` (afeta venda, com contorno), `MEDIA` (incômodo operacional), `BAIXA` (estética, melhoria).
- A loja informa a **urgência percebida** (`URGENCIA_LOJA`); o Coordenador define a **prioridade oficial** na triagem. Sem triagem em `HORAS_TRIAGEM_MAX` (4 h), vale a urgência da loja.

Cálculo:

1. Na abertura: `PRAZO_ORIGINAL = PRAZO_VIGENTE = abertura + HORAS_SOLUCAO`; `PRAZO_1O_ATENDIMENTO = abertura + HORAS_1O_ATENDIMENTO`.
2. **Horas úteis** (decisão do usuário): contam só dentro das janelas `FUNCIONAMENTO` da loja em `JANELAS_MANUTENCAO`, pulando `FERIADOS`. **EMERGENCIA conta horas corridas.** Se a loja não tiver janela cadastrada, usar `HORARIO_PADRAO_SEG_SAB` (07:00–21:00) e `HORARIO_PADRAO_DOM` (07:00–14:00, confirmado pelo usuário) e avisar o Coordenador.
3. AGUARDANDO com motivo que pausa: tempo parado soma em `SLA_PAUSADO_MIN` e empurra o `PRAZO_VIGENTE`, **sem** registro em `HISTORICO_PRAZOS`.
4. Mudança de prioridade na triagem recalcula e grava em `HISTORICO_PRAZOS` ("Reclassificação de prioridade").
5. Alteração manual: só COORDENADOR+, justificativa ≥ 15 caracteres, grava `HISTORICO_PRAZOS`, notifica o técnico (pelo `ID_USUARIO` do técnico, **nunca** o `ID_TECNICO`), loja recebe só "Nova previsão".
6. No CONCLUIDO: `SLA_1O_ATEND_CUMPRIDO` e `SLA_SOLUCAO_CUMPRIDO` (SIM/NAO). Indicador oficial contra `PRAZO_ORIGINAL`; gerencial contra `PRAZO_VIGENTE`.
7. Semáforo: verde até `SLA_ALERTA_PCT` (70%), amarelo até 100%, vermelho vencido.

---

## 8. Banco de dados — 37 abas

**Formatação obrigatória de toda aba** (já em `formatarAba_`): linha 1 congelada, cabeçalho em negrito com fundo `#1F3A5F` e texto branco, filtro ativo, proteção de aba (só a conta dona edita), `SESSIONS` oculta. Colunas de lista (STATUS, PERFIL, SIM/NAO, PRIORIDADE etc.) com validação de dados. `setup` só **acrescenta** abas e colunas que faltam; nunca apaga.

**Prefixos de ID:** USR, VIN, LOJ, TEC, EQ, EQP (equipe), CAT, SUB, FOR, MAT, CTR, CH-AAAA, HIS, HPR, COM, PRV, CKL, EXE, NC, MU, SRV, APR, ANX, AVA, SUG, REC, NOT, LOG, SLA, FER, REI, JAN, FON.

### Grupo A — Cadastros (11)

| Aba | Colunas |
| --- | --- |
| USUARIOS | ID_USUARIO, LOGIN, NOME, EMAIL, TELEFONE, SENHA_HASH, SENHA_SALT, PERFIL, ID_EQUIPE, ID_TECNICO, ATIVO, TROCAR_SENHA, TENTATIVAS_FALHAS, BLOQUEADO_ATE, DATA_CADASTRO, DATA_INATIVACAO, ULTIMO_ACESSO, ORIGEM_CADASTRO |
| USUARIO_LOJAS | ID_VINCULO, ID_USUARIO, ID_LOJA, ATIVO |
| LOJAS | ID_LOJA, CODIGO_LOJA, NOME_LOJA, REGIAO, ENDERECO, CIDADE, UF, TELEFONE, RESPONSAVEL_NOME, RESPONSAVEL_EMAIL, RESPONSAVEL_TELEFONE, AUXILIAR_EMAIL, AUXILIAR_TELEFONE, IMAGEM_FACHADA_URL, ID_PASTA_DRIVE, STATUS, **LATITUDE, LONGITUDE** (Fase 3, mapa) |
| TECNICOS | ID_TECNICO, ID_USUARIO, ID_EQUIPE, ESPECIALIDADE, TIPO_VINCULO, ID_FORNECEDOR, REGIOES_ATENDIDAS, FOTO_URL, STATUS |
| EQUIPAMENTOS | ID_EQUIPAMENTO, ID_LOJA, LOCAL, ID_CATEGORIA, ID_SUBCATEGORIA, TAG_PATRIMONIO, NOME_EQUIPAMENTO, MARCA, MODELO, NUMERO_SERIE, DATA_INSTALACAO, DATA_FIM_GARANTIA, ID_FORNECEDOR_GARANTIA, ID_CONTRATO, QR_CODE_URL, CRITICIDADE, STATUS |
| EQUIPES | ID_EQUIPE, NOME_EQUIPE, ID_LIDER, STATUS |
| CATEGORIAS | ID_CATEGORIA, NOME_CATEGORIA, STATUS |
| SUBCATEGORIAS | ID_SUBCATEGORIA, ID_CATEGORIA, NOME_SUBCATEGORIA, STATUS |
| FORNECEDORES | ID_FORNECEDOR, RAZAO_SOCIAL, CNPJ, CONTATO_NOME, TELEFONE, EMAIL, ESPECIALIDADE, STATUS |
| MATERIAIS | ID_MATERIAL, CODIGO_INSUMO, DESCRICAO, UNIDADE_MEDIDA, VALOR_UNITARIO_REF, STATUS |
| CONTRATOS | ID_CONTRATO, ID_FORNECEDOR, NUMERO_CONTRATO, OBJETO, ID_CATEGORIA, DATA_INICIO, DATA_VENCIMENTO, VALOR_MENSAL, ALERTA_VENCIMENTO_DIAS, ID_RESPONSAVEL, URL_CONTRATO, STATUS |

### Grupo B — Operação (16)

| Aba | Colunas |
| --- | --- |
| CHAMADOS | ID_CHAMADO, DATA_HORA_ABERTURA, ORIGEM, ID_LOJA, ID_SOLICITANTE, ID_EQUIPAMENTO, LOCAL, ID_CATEGORIA, ID_SUBCATEGORIA, TIPO_MANUTENCAO, ID_PREVENTIVA, DESCRICAO, URGENCIA_LOJA, PRIORIDADE, CRITICIDADE, IMPACTO_OPERACIONAL, AREA_AFETADA, STATUS, MOTIVO_AGUARDANDO, ID_TECNICO, ID_EQUIPE, ID_COORDENADOR, PRAZO_ORIGINAL, PRAZO_VIGENTE, PRAZO_1O_ATENDIMENTO, SLA_PAUSADO_MIN, DATA_PROGRAMADA, HORA_PROGRAMADA, DATA_1O_ATENDIMENTO, DATA_INICIO, DATA_CONCLUSAO, DATA_CONFIRMACAO_LOJA, DIAGNOSTICO, CAUSA, SERVICO_REALIZADO, MOTIVO_CONCLUSAO, MOTIVO_CANCELAMENTO, SLA_1O_ATEND_CUMPRIDO, SLA_SOLUCAO_CUMPRIDO, REINCIDENTE, ID_CHAMADO_ORIGEM, CUSTO_TOTAL, ID_PASTA_DRIVE, OBSERVACOES, DATA_ULTIMA_ATUALIZACAO |
| HISTORICO_CHAMADOS | ID_HISTORICO, ID_CHAMADO, ID_USUARIO, PERFIL_USUARIO, STATUS_ANTERIOR, STATUS_NOVO, OBSERVACAO, VISIVEL_LOJA, DATA_HORA |
| HISTORICO_PRAZOS | ID_HIST_PRAZO, ID_CHAMADO, DATA_HORA, PRAZO_ANTERIOR, NOVO_PRAZO, ID_USUARIO, PERFIL_USUARIO, MOTIVO_JUSTIFICATIVA — **nunca exposta à LOJA** |
| COMENTARIOS | ID_COMENTARIO, ID_CHAMADO, ID_USUARIO, TEXTO, VISIVEL_LOJA, DATA_HORA |
| MANUTENCOES_PERIODICAS | ID_PREVENTIVA, ID_LOJA, ID_EQUIPAMENTO, ID_CHECKLIST, PERIODICIDADE, PERIODICIDADE_DIAS, ULTIMA_EXECUCAO, PROXIMA_EXECUCAO, ANTECEDENCIA_ALERTA_DIAS, ID_EQUIPE, ULTIMO_ID_CHAMADO, STATUS |
| CHECKLISTS | ID_CHECKLIST, TITULO, ID_CATEGORIA, ITENS_JSON, VERSAO, STATUS — `ITENS_JSON` = `[{"id":1,"item":"…","tipo":"OK_NOK"|"NUMERO"|"FOTO"}]` |
| CHECKLIST_EXECUCOES | ID_EXECUCAO, ID_CHAMADO, ID_CHECKLIST, VERSAO, ITEM_ID, ITEM_DESCRICAO, RESPOSTA, VALOR_MEDIDO, OBSERVACAO, ID_ANEXO, ID_TECNICO, DATA_HORA — RESPOSTA = OK / NOK / NA |
| NAO_CONFORMIDADES | ID_NC, ID_CHAMADO, ID_EXECUCAO, ITEM_FALHO, DESCRICAO_NC, ACAO_CORRETIVA_ID_CHAMADO, DATA_ABERTURA, DATA_FECHAMENTO, STATUS |
| MATERIAIS_UTILIZADOS | ID_LANCAMENTO, ID_CHAMADO, ID_MATERIAL, QUANTIDADE, VALOR_UNITARIO, VALOR_TOTAL, ID_TECNICO, DATA_LANCAMENTO |
| SERVICOS_TERCEIROS | ID_SERVICO, ID_CHAMADO, ID_FORNECEDOR, DESCRICAO, VALOR, NUMERO_NF, ID_ANEXO_NF, DATA_SERVICO, ID_APROVACAO |
| APROVACOES_CUSTO | ID_APROVACAO, ID_CHAMADO, DESCRICAO, VALOR_ESTIMADO, SOLICITADO_POR, DATA_SOLICITACAO, NIVEL_NECESSARIO, STATUS, APROVADO_POR, DATA_DECISAO, JUSTIFICATIVA |
| ANEXOS | ID_ANEXO, ID_CHAMADO, NOME_ARQUIVO, ID_DRIVE, URL_DRIVE, TIPO_ANEXO, ETAPA, VISIVEL_LOJA, ORIGEM, ID_LINK_UPLOAD, ENVIADO_POR, DATA_ENVIO — ETAPA = ABERTURA, ANTES, DEPOIS, NF, LAUDO; ORIGEM = APP ou LINK_EXTERNO |
| LINKS_UPLOAD | TOKEN, ID_CHAMADO, CRIADO_POR, DESTINATARIO_NOME, DESTINATARIO_EMAIL, ETAPA, EXPIRA_EM, MAX_ARQUIVOS, ARQUIVOS_ENVIADOS, STATUS, DATA_CRIACAO |
| AVALIACOES | ID_AVALIACAO, ID_CHAMADO, NOTA_ESTRELAS, SOLUCAO_SATISFATORIA, COMENTARIO, AVALIADO_POR, DATA_AVALIACAO |
| SUGESTOES | ID_SUGESTAO, ID_LOJA, ID_USUARIO, TITULO, DESCRICAO, STATUS, RESPOSTA, DATA_ENVIO |
| RECLAMACOES | ID_RECLAMACAO, ID_CHAMADO, ID_LOJA, ID_USUARIO, DESCRICAO, STATUS, RESPOSTA, RESPONDIDO_POR, DATA_REGISTRO, DATA_RESPOSTA |

### Grupo C — Sistema (10)

| Aba | Colunas |
| --- | --- |
| NOTIFICACOES | ID_NOTIFICACAO, ID_CHAMADO, ID_USUARIO, TIPO, TITULO, MENSAGEM, DATA_HORA, LIDA, DATA_LEITURA, CANAL, ENVIADO_EMAIL — `ID_USUARIO` é sempre usuário |
| LOG_AUDITORIA | ID_LOG, DATA_HORA, ID_USUARIO, PERFIL, MODULO, ACAO, CAMPO_ALTERADO, VALOR_ANTERIOR, VALOR_NOVO, ID_REGISTRO, OBSERVACAO |
| FONTES_DADOS | ID_FONTE, DESCRICAO, TIPO, LINK_VALOR, ATIVO — IDs e links externos |
| CONFIGURACOES | CHAVE, VALOR, DESCRICAO — chaves em `CONFIG_PADRAO` do `Code.gs` |
| JANELAS_MANUTENCAO | ID_JANELA, ID_LOJA, ID_CATEGORIA, TIPO, DIA_SEMANA, HORA_INICIO, HORA_FIM, PERMITE_EXCECAO — TIPO = FUNCIONAMENTO ou MANUTENCAO_PERMITIDA; ID_CATEGORIA vazio = todas |
| REINCIDENCIAS_LOG | ID_REINCIDENCIA, ID_EQUIPAMENTO, ID_CHAMADO_ATUAL, ID_CHAMADO_ANTERIOR, DIAS_DECORRIDOS, DATA_ALERTA |
| SESSIONS | TOKEN_SESSAO, ID_USUARIO, CRIADO_EM, EXPIRA_EM, ULTIMA_ATIVIDADE (oculta) |
| SLA_MATRIZ | ID_SLA, ID_CATEGORIA, PRIORIDADE, HORAS_1O_ATENDIMENTO, HORAS_SOLUCAO, TIPO_CONTAGEM, ATIVO |
| FERIADOS | ID_FERIADO, DATA, DESCRICAO, ABRANGENCIA, UF, CIDADE |
| IMPORT_LOGINS | Lida **por posição**, alimentada pelo usuário: A login loja · B senha loja · C e-mail gerente · D tel. gerente · E e-mail Aux ADM · F tel. Aux ADM · G (vazia) · H login técnico · I senha técnico · J (vazia) · K login coordenador · L senha coordenador · M (vazia) · N login gerente geral · O senha gerente geral · P (vazia) · Q login admin · R senha admin. O bloco define o PERFIL |

---

## 9. Regras de negócio

### 9.0 Acesso pelo Portal Meu Prata (`Portal.gs`) — vale ACIMA da 9.1 para lojas, diretoria e admin

- Lojas, diretoria e admin entram com o **mesmo login e senha do Portal** (planilha `PORTAL_PLANILHA_ID`, aba `PORTAL_ABA_LOGIN` = LOGIN: A usuário · B senha SHA-256 hex ou texto antigo · E nível só número).
- Perfil: nível = `PORTAL_NIVEL_ADMIN` (0) → ADMIN · nome em `PORTAL_GERENTES_GERAIS` (waldeir) → GERENTE_GERAL · nome em `PORTAL_COORDENADORES` (felipe,driely) → COORDENADOR · nome com "Meu Prata"/"Rede Fruti" → LOJA (login do **auxiliar**; número do nome → `CODIGO_LOJA`; Rede Fruti cai no 100+n se não achar pela marca). Demais usuários do Portal não entram.
- No 1º login o usuário é criado/convertido em USUARIOS com `ORIGEM_CADASTRO = PORTAL` (sem senha local; troca/reset/convite bloqueados com mensagem "altere no Portal").
- Entrada direta: o Portal manda `?token=` (HMAC-SHA256 com a propriedade `SSO_CHAVE`, igual à do Portal); `doGet` → `entrarPeloPortal_` → sessão.
- **Técnicos não vêm do Portal**: continuam nascendo aqui (tela Usuários / IMPORT_LOGINS H/I).
- IMPORT_LOGINS: o bloco de login/senha de LOJA foi **descontinuado** (colunas C–F ainda alimentam os contatos da loja); usuários IMPORTADO de loja viram PORTAL, sem Aux ADM automático.

- Usuário do Portal **já criado**: o login pelo Portal não mexe mais em perfil, situação nem lojas (vale o que o gestor ajustou na tela Usuários; inativado aqui não entra). Só na 1ª vez (criação ou conversão de outro tipo) o perfil/loja vêm do Portal. Criação protegida por LockService (não duplica).
- Tela Usuários, usuário do Portal: edita nome, telefone, perfil, situação e lojas; **e-mail e senha não mudam aqui**.

- **Estrutura real da aba LOGIN do Portal**: A usuário (e-mail, ex.: (e-mail do responsável)) · B senha · C NOME (ex.: "MEU PRATA MANACÁS - LJ01") · E HIERARQUIA (0 ADM, 1 DIRETORIA, 2 COORDENAÇÃO, 3–6 escritório, 7 LOJA, 8 SEM ACESSO). LOJA = hierarquia `PORTAL_NIVEL_LOJA` (7); loja pelo "LJnn" do nome ou "LOJAn" do login. Listas GG/coordenador comparam com o 1º nome da coluna C e o início do login.
- **Ligação pessoa do Portal ↔ usuário daqui**: coluna `USUARIOS.LOGIN_PORTAL` (no fim). `vincularPortal_` (DocumentLock): já ligado → nada muda; senão procura quem já existe (LOGIN ou EMAIL = login do Portal; para loja, o usuário antigo LOJA/IMPORTADO-PORTAL vinculado à mesma loja), liga o mais antigo (mantém código, nome e perfil daqui, ativa, EMAIL = login do Portal) e desativa como "dup-…/(duplicado)" os outros criados pelo Portal; se não houver ninguém, cria (NOME = coluna C, ou nome da loja). `sincronizarPortal_` faz isso para todos com acesso — roda em executarSync_ (rotina/botão) e em "Instalar / atualizar estrutura". Login digitado com o login daqui ("thomas") de quem está ligado também usa a senha do Portal.
- **Códigos (IDs)**: `newIds_` sempre confere o maior código da coluna (linhas coladas à mão faziam o contador repetir, ex.: dois USR-000012). `corrigirIdsDuplicados_` (no Instalar, na sincronização do Portal e antes de ligar alguém) dá código novo às linhas repetidas, gravando pela linha.

### 9.0.1 Ajustes de nov/2026
- **Função do técnico na equipe**: coluna `TECNICOS.FUNCAO_EQUIPE` (no fim), opções em Parâmetros `FUNCOES_TECNICO` (padrão `LÍDER,AJUDANTE`; a 1ª é a de quem lidera). Editável no cadastro de Técnicos e na tela Usuários. Equipes listam "Nome (Líder)" com líderes primeiro; aparece na OS e na assinatura do técnico.
- **Mapa**: mostra também lojas inativas, com etiqueta ATIVA/INATIVA e pino cinza (`ativa` em apiMapa_).
- **Quem assina pela loja** (`equipeLoja_`): só Gerente, Subgerente e Encarregado(a) de mercearia (`ASSINAM_PRIMEIRO`); se nenhum dos 3 estiver na aba DADOS, os demais líderes da loja. O backend recusa nome fora da lista; digitar o nome só quando a loja não tem nenhum líder cadastrado.
- **Pagamentos**: filtro por mês (`p.mes` = yyyy-MM; mês = data do pagamento se pago, senão data programada/previsão, senão data de registro) e quadro de total (total, pago, a pagar) do que está filtrado.

- **Feriados valem todo ano**: `feriadosLoja_`/`feriadoNacional_` usam só dia e mês de `FERIADOS.DATA`. Os móveis (descrição com Carnaval, Cinzas, Paixão/Sexta-feira Santa, Páscoa, Corpus Christi — `RE_FERIADO_MOVEL`) guardam a distância até a Páscoa do ano cadastrado e são recalculados por `pascoa_(ano)`. Cobertura: ano atual ±2. Seed só com 2026.

- **Agenda das equipes → Sequência de lojas**: começa minimizada (faixa com os códigos 01 → 02 → …); botão "Mostrar e editar"/"Minimizar" guarda a escolha por equipe no navegador (localStorage `rotMin_<equipe>`). Aberta, a lista fica em 2 colunas no computador.

- **Fotos do chamado (incluir/excluir)**: em andamento, loja, técnico do chamado e gestão incluem; gestão (coord/GG/admin) exclui qualquer foto, loja e técnico só as que enviaram. Com o chamado em CONCLUIDO/FECHADO/CANCELADO (`STATUS_FOTO_SO_ADMIN`) só GERENTE_GERAL e ADMIN incluem e excluem (`PERFIS_FOTO_APOS_CONCLUSAO`) (links externos de fotos também param em CONCLUIDO). Excluir = `ANEXOS.EXCLUIDO_POR/DATA_EXCLUSAO` (colunas no fim), linha e arquivo do Drive ficam; some do site, miniaturas e OS (`anexoAtivo_`); histórico do chamado registra. Assinaturas não se excluem. Rota `anexoExcluir`.

- **Próxima etapa do serviço** (ação `PROXIMA_ETAPA`, gestão; status ativos e CONCLUIDO): mesmo chamado muda de categoria (ex.: compra → instalação), descreve a etapa, opcionalmente troca técnico/equipe (registrarTroca_), volta para TRIAGEM (limpa data programada, fecha pausa, limpa conclusão), recalcula prazo pela nova categoria. Sequência na aba nova `ETAPAS_CHAMADO` (etapa 1 = como foi aberto, implícita); detalhe mostra "Sequência do trabalho" (`etapasDoChamado_`). Loja e técnicos são notificados (tipo ETAPA).
- **Lista de chamados e Central do Coordenador**: a loja aparece numa caixinha destacada no topo do cartão, só número e nome, sem "MEU PRATA" (`lojaCurta`/`caixaLoja`, só na tela). Na lista, situação + prioridade + semáforo ficam na 2ª linha e o número do chamado vai junto da categoria (`itemChamado`); na central, o número do chamado vem logo abaixo da caixinha (`mini-ch`).

- **Quem assina pela loja** (`equipeLoja_`, cache `EQLOJA3_`): sempre GERENTE, SUBGERENTE e ENCARREGADO(A) DE MERCEARIA, nessa ordem, com o nome da aba DADOS (colunas achadas pelo cabeçalho — `colunasEquipeLoja_` — ou pela posição F em diante); célula "A / B" vira duas opções; função sem nome volta `vazio: true` (opção desabilitada na tela). Sem nenhum dos 3, os demais líderes.
- **Técnico só vê o chamado na etapa dele** (`visivelParaTecnico_`, dentro de `ehDoTecnico_` e `idsTecnico_` → vale para lista, agenda, detalhe, ações e avisos): parâmetros `TECNICO_STATUS_VISIVEIS` (padrão PROGRAMADO,EM_EXECUCAO,AGUARDANDO,CONCLUIDO,FECHADO; TODOS = qualquer) e `TECNICO_SO_TRIADOS` (SIM = encaminhado automático só aparece após triagem: `chamadoTriado_` = PRIORIDADE oficial ou ID_COORDENADOR). Ação `LIBERAR` ("Liberar para o técnico", gestão) para chamado já programado pela agenda e sem triagem: define a prioridade oficial. Quando o chamado passa a ser visível por uma ação, o técnico é avisado (apiChamadoAcao_).
- **Fotos mais leves**: abrir foto mostra na hora a miniatura (desfocada) e troca pela de alta quando chega; foto inteira fica 10 min no cache do servidor (`FC_<anexo>`, lerCacheGrande_) e as últimas 20 no navegador. Miniaturas pedidas em lotes de 3 (`anexosMiniaturas` aceita `ids` e `max`) e pintadas a cada lote, com brilho de "carregando". Envio em lotes de 2, sem `detalhe` (a tela recarrega depois), com aviso de conexão lenta após 25 s.

- **Tela de entrada = a do Dashboard de Vendas** (`molduraEntrada`): fundo gradiente azul-marinho, mascote à esquerda, caixa branca com logo, nome do portal em Lora (`NOME_PORTAL`, de APP_NOME) e "É diferente, é todo seu!" em Caveat dourada inclinada. `telaVerificando()` ("Verificando seu acesso…") aparece logo ao abrir (1ª linha de `iniciar`) e durante a conferência da sessão; depois é trocada inteira pelo formulário (`telaLogin`) ou pelo portal — nunca os dois. No celular (≤760px) o mascote some e a caixa ocupa a largura (gutter 16px).

- **Gerente geral e admin executam o serviço**: `acoesDisponiveis_` dá INICIAR (TRIAGEM/PROGRAMADO) e CONCLUIR (EM_EXECUCAO) para DIRECAO mesmo com o chamado de outro técnico; na assinatura da OS sai a função deles ("Gerente geral"/"Administrador(a)"). Coordenador não conclui.
- **Filtro "Técnico / equipe"** na lista de chamados (só gestão): `chamadosListar` aceita `tecnico` = `T:<ID_TECNICO>` ou `E:<ID_EQUIPE>` e devolve `responsaveis` (`opcoesResponsavel_`: cada equipe e seus técnicos, depois técnicos sem equipe).

- **Usuários por hierarquia** (Usuários → "🏢 Hierarquia do Portal", `ir('usuarios','hierarquia')`, gestão): rota `usuariosHierarquia` (Portal.gs, registrada por `rotasPortal_()` no `api`) devolve todas as pessoas da aba LOGIN do Portal (sem senha) com a situação aqui — ATIVO/INATIVO (ligada, com perfil), PREVISTO (entra sozinha no 1º acesso), SEM_ACESSO (+ motivo) — e os cadastrados direto na plataforma (sem LOGIN_PORTAL), na aba do perfil (`NIVEL_DO_PERFIL`; técnicos em aba própria). Abas = níveis do Portal com o nome da coluna F. Cartão dourado = Portal, azul = plataforma; mostra se abre chamados (todos os perfis abrem: `PERFIS_ABREM_CHAMADO`). ADMIN: "Dar acesso" (`portalDarAcesso` → `vincularPortal_(linha, {perfil, loja})`) a quem o Portal não libera sozinho (não cria técnico).

- **Alterar status** (ação `ALTERAR_STATUS`, só DIRECAO): qualquer status → qualquer outro (`STATUS_ALTERAVEIS`), motivo ≥10; acerta datas (início, conclusão, fechamento), pausa, links e preventiva; Programado exige data/hora e responsável; Aguardando exige motivo da espera; histórico visível à loja + auditoria + avisos.
- **Loja gera link de fotos**: detalhe devolve `links`/`podeGerirLinks`/`etapasLink` também para LOJA, mas só links `ETAPAS_LINK_LOJA` (ABERTURA e CONFIRMAR_EQUIPAMENTO); `linkUpload` da loja força etapa ABERTURA e não mexe em links internos.
- **Tempo do chamado em todos os cartões** (`tempoChamado` no Index; `resumoChamado_` envia DATA_INICIO/DATA_CONCLUSAO): "Em execução há…" (desde DATA_INICIO, conta sozinho a cada minuto) → "Execução: …" ao concluir; antes do início "Aberto há…" → "Total: …". Lista, início, central, agenda, ficha do equipamento e cabeçalho do chamado. Cancelado não mostra.

- **Usuários externos** (Portal.gs): aba `USUARIOS EXTERNOS` da planilha central (A usuário · B hash SHA-256 · C nome · D ATIVO · G PROJETOS LIBERADOS = IDs de implantação separados por espaço). Entra quem tem D=SIM e `ID_PROJETO` (constante, `AKfycbw6YHQU3…`; reserva `ScriptApp.getService().getUrl()`) em G; login que existe na aba LOGIN vale como padrão. Lista em cache `EXT_LISTA` 5 min (+ `EXT_ULTIMA` 6 h se a planilha cair); só leitura. Login digitado (`loginExterno_`) e passe (`entrarPeloPortal_`) criam/acham usuário ORIGEM `EXTERNO`, perfil `EXTERNO` (fora de PERFIS/TODOS). `api()` só deixa o perfil EXTERNO usar `ROTAS_CONSULTA`; `sessao_` reconfere o externo a cada chamada (desativar/tirar projeto derruba em até 5 min). ADMIN pode trocar o perfil do externo aqui (nunca para ADMIN). Externo vê todos os chamados (consulta), calendário e mapa; sem comentar/anexar/links. Editor: `listarExternos()`. Tela Hierarquia: aba EXTERNOS (cartão roxo, etiqueta "externo").

### 9.1 Importação de usuários (IMPORTRANGE ligado) — já implementado em `sincronizarUsuarios_` (lojas: ver 9.0)

- Logins e senhas continuam sendo mantidos no **sistema atual**. Sincronização de hora em hora e por botão do Admin.
- Chave = LOGIN. Novo login → usuário `ORIGEM_CADASTRO = IMPORTADO`; existente → atualiza senha (só se mudou, via impressão digital em Script Properties), e-mail e telefone.
- Coluna A → perfil LOJA, ligado à loja cujo `CODIGO_LOJA` bate com o login (comparação normalizada pelo número final: "01", "1", "Meu Prata 01" → 1). Sem correspondência → inativo + "Pendências de importação".
- **Login por pessoa e por loja, sem senha compartilhada.** O login da coluna A é do **gerente** da loja. O **Aux ADM** ganha usuário próprio criado a partir do e-mail da coluna E (LOGIN = e-mail, `ORIGEM_CADASTRO = MANUAL`, mesma loja) e recebe convite de primeiro acesso por e-mail (72 h).
- Colunas H/I → TECNICO, K/L → COORDENADOR, N/O → GERENTE_GERAL, Q/R → ADMIN, todos já **ativos**. O perfil segue o bloco da planilha (mover o login de bloco muda o perfil, com auditoria). Sincronização nunca altera escopo de lojas nem reativa quem foi inativado pelo site.
- Login que some da origem é inativado; ao voltar, reativado. Login repetido não é importado e gera alerta.
- Login falhou para IMPORTADO → backend confere a senha atual na `IMPORT_LOGINS` antes de recusar (senha trocada no sistema atual funciona na hora).
- IMPORTADO não troca senha no site ("Altere sua senha no sistema atual").

### 9.2 Link externo de envio de fotos

1. Na **abertura de cada chamado**, o backend cria automaticamente um TOKEN aleatório (32 caracteres) em `LINKS_UPLOAD` (ETAPA = ABERTURA) e monta `WEBAPP_URL?upload=TOKEN`.
2. E-mail automático para **todos os contatos**: gerente da loja (`RESPONSAVEL_EMAIL`), Aux ADM (`AUXILIAR_EMAIL`) e todos os ADMIN ativos, + `UPLOAD_EMAILS_EXTRAS`.
3. Vale até o chamado ser FECHADO/CANCELADO, no máximo `UPLOAD_VALIDADE_DIAS` (30) e `UPLOAD_MAX_ARQUIVOS` (20).
4. Página sem login: nº do chamado, loja, botão de tirar/escolher fotos, observação, aviso de não fotografar clientes ou documentos pessoais. Nenhum outro dado do chamado.
5. Fotos comprimidas no navegador (lado maior 1600 px, JPEG 80%) e gravadas em `/01. FOTOS DOS CHAMADOS/AAAA/CH-AAAA-NNNNNN/` (pasta criada na abertura, salva em `CHAMADOS.ID_PASTA_DRIVE`). A pasta **não** é compartilhada publicamente; só o script grava.
6. Cada arquivo → linha em `ANEXOS` (ORIGEM = LINK_EXTERNO). Responsável notificado.
7. Na tela do chamado, COORDENADOR+ e técnico atribuído podem reenviar, revogar ou gerar link extra (ex.: fornecedor, ETAPA = LAUDO ou NF).

### 9.3 Reincidência

- Ao escolher o equipamento na abertura: conta chamados dele nos últimos `REINCIDENCIA_DIAS` (90) e mostra: "Atenção: este equipamento teve X manutenções nos últimos 90 dias. Ver histórico."
- Na conclusão: outro chamado CORRETIVO do mesmo equipamento fechado há menos de `REINCIDENCIA_RETRABALHO_DIAS` (30) → `REINCIDENTE = SIM`, `ID_CHAMADO_ORIGEM`, linha em `REINCIDENCIAS_LOG`. Entra na nota do técnico.

### 9.4 Preventivas

Rotina diária: se `PROXIMA_EXECUCAO − ANTECEDENCIA_ALERTA_DIAS ≤ hoje` e não há chamado aberto da preventiva → cria chamado `ORIGEM = PREVENTIVA`, `TIPO_MANUTENCAO = PREVENTIVA`, com checklist. Ao FECHAR: atualiza `ULTIMA_EXECUCAO` e calcula a próxima.

### 9.5 Aprovação de custos

| Valor estimado | Quem aprova |
| --- | --- |
| Até `ALCADA_COORDENADOR` (inicial R$ 1.000) | COORDENADOR, GERENTE_GERAL ou ADMIN |
| Acima | GERENTE_GERAL ou ADMIN |

Pendente → chamado em AGUARDANDO com motivo APROVACAO_CUSTO. Alçada editável pelo site por GERENTE_GERAL e ADMIN.

### 9.6 Garantia, contratos e janelas

- Equipamento com `DATA_FIM_GARANTIA` futura → etiqueta **EM GARANTIA** + fornecedor na tela do Coordenador.
- Equipamento/categoria com contrato ativo → sugere o fornecedor do contrato.
- Programar fora de janela `MANUTENCAO_PERMITIDA` → pede confirmação e justificativa (histórico). Se `PERMITE_EXCECAO = NAO`, só GERENTE_GERAL+ confirma.

### 9.7 Rotinas automáticas (gatilhos)

| Rotina | Frequência | O que faz | Fase |
| --- | --- | --- | --- |
| rotinaSincronizar | 10 min (só executa se IMPORT_LOGINS/DADOS mudaram ou passou 1 h) | Lojas + IMPORT_LOGINS | 1 (pronta) |
| aoEditarPlanilha | Ao editar IMPORT_LOGINS ou DADOS | Mesma sincronização, ~8 s após a última edição | 1 (pronta) |
| rotinaLimpeza | Diária 03h | Sessões, convites e contadores vencidos | 1 (pronta) |
| verificarSLA | 30 min | Alerta ao passar de `SLA_ALERTA_PCT` e ao vencer | 3 |
| gerarPreventivas | Diária 05h | Seção 9.4 | 4 |
| fecharAutomatico | Diária 06h | CONCLUIDO > 3 dias → FECHADO | 2 (pronta) |
| alertarContratos | Diária 07h | Contratos e garantias a vencer | 4 |
| resumoDiario | Dias úteis 07h30 | Um e-mail por Coordenador/técnico com agenda e pendentes | 3 |

Mantenha o tempo total de gatilhos abaixo de 90 min/dia (conta Gmail).

### 9.8 E-mail

`enviarEmail_` já controla o teto `EMAIL_LIMITE_DIARIO` (90) e `MailApp.getRemainingDailyQuota()`. Notificação interna (aba `NOTIFICACOES`) é sempre gravada; e-mail só para eventos relevantes. Ao atingir o limite: log + aviso ao Admin na tela inicial.

---

## 10. Segurança

- Planilha e pasta de fotos compartilhadas **só com a conta dona**. Web app "Executar como: Eu".
- Senha: mín. 6 caracteres, sem exigência de letras (decisão do usuário); SHA-256 com salt, 500 iterações. Bloqueio após `LOGIN_MAX_TENTATIVAS` (5) por `LOGIN_BLOQUEIO_MIN` (15). Mensagem de erro genérica.
- Troca obrigatória no primeiro acesso (usuários do site). "Esqueci a senha" por código de 6 dígitos (15 min).
- Sessão: token aleatório em `SESSIONS` + cache; `SESSAO_HORAS` (12) renovada no uso; inativar usuário derruba o acesso na hora. Token em `sessionStorage` (ou `localStorage` com "manter conectado").
- Escapar todo texto no HTML (`esc`). Nunca usar `innerHTML` com dado sem escapar.
- LGPD: dados pessoais mínimos; aviso na tela de upload.

---

## 11. Backend — padrões

- Porta única `api(acao, token, dados)` → `{ok, data}` ou `{ok:false, error}`. Rotas públicas só: login, códigos de senha, primeiro acesso e (Fase 2) upload externo.
- Funções base prontas em `Code.gs`: `table_`, `findBy_`, `insert_`, `insertMany_`, `update_` (com auditoria), `newId_`, `cfg_`, `audit_`, `limpar_`, `sessao_`, `exigir_`, `lojasDoUsuario_`, `podeVerLoja_`, `enviarEmail_`.
- Organize os novos módulos em arquivos: `Chamados.gs`, `Sla.gs`, `Uploads.gs`, `Custos.gs`, `Preventivas.gs`, `Notificacoes.gs`, `Dashboards.gs`, `Mapa.gs`.
- Datas em ISO para o front; cache de cadastros pouco alterados (`CacheService`, 10 min) se houver lentidão.
- ID de chamado: `CH-AAAA-000001` (adicione `CHAMADOS: ['CH', 'ID_CHAMADO']` com sequência por ano em `newId_`).

---

## 12. Frontend

### 12.1 Visual

- **Seguir o padrão visual dos projetos atuais do usuário.** Antes de mexer no visual, **peça ao usuário um print ou o código de um projeto dele** e ajuste o bloco `:root` de variáveis no topo do `Index.html` (cores, fonte, raios) e o layout. O `Index.html` foi escrito para isso: todo o CSS usa as variáveis.
- `referencia/sistema_atual.png` (sistema usado hoje) serve **só para funções**. Ideias aprovadas vindas dele:
  - botão **"+ Novo Chamado"** sempre visível no topo;
  - blocos de acesso rápido com contadores: **Atrasadas**, **Do dia**, **Do mês**;
  - lista de chamados com **cor da urgência** (EMERGENCIA vermelho, ALTA laranja, MEDIA amarelo, BAIXA verde);
  - painel de **notificações** com "marcar como lida";
  - **Mapa** das lojas (seção 12.3).
- **Fora do escopo por enquanto:** modo plantão e estoque (entrada/saída/transferência).
- Celular primeiro: botões ≥ 44 px, câmera direto no campo de foto, leitura de QR pela câmera, listas paginadas (50), indicador de carregamento, rascunho do chamado no aparelho até enviar.

### 12.2 Telas

| Tela | Perfis | Elementos | Fase |
| --- | --- | --- | --- |
| Login, troca e recuperação de senha, primeiro acesso | Todos | Pronto | 1 |
| Início | Todos | Cartões do perfil (abertos, vencendo hoje, atrasadas, do dia, do mês, aguardando minha ação), notificações | 1 → 2 |
| Abrir chamado | LOJA, TECNICO, COORDENADOR+ | Loja, equipamento (lista, tag ou QR), local, categoria/subcategoria, descrição, urgência, fotos; avisos de reincidência e garantia. Máx. 4 campos obrigatórios para a loja | 2 |
| Lista de chamados | Todos (filtrado) | Filtros status/loja/prioridade/período, semáforo SLA, busca por número, cor de urgência | 2 |
| Detalhe do chamado | Todos (campos por perfil) | Linha do tempo, comentários (interno/público), fotos antes/depois, ações de status, materiais, custos, checklist, link de fotos, confirmar e avaliar | 2 |
| Central do Coordenador | COORDENADOR+ | Fila de triagem, quadro por status, atribuição, prioridade, prazo, aprovações pendentes | 2 |
| Agenda do técnico | TECNICO | Cartões do dia, iniciar/pausar/concluir, checklist item a item, fotos pela câmera | 2 |
| Calendário | Todos (filtrado) | Mês e semana; corretivas × preventivas; alerta de janela | 3 |
| **Mapa** | COORDENADOR+ (LOJA vê a própria) | Lojas no mapa, cor pelo chamado aberto mais grave, contagem de abertos/atrasados, clique abre a lista da loja | 3 |
| Preventivas e checklists | COORDENADOR+ edita | Cronograma, editor de checklist em formulário (sem JSON) | 4 |
| Ficha do equipamento | Todos (filtrado) | Dados, garantia, contrato, histórico, QR para imprimir | 4 |
| Materiais e custos | TECNICO lança, COORDENADOR+ | Lançamentos, serviços, NF, aprovações | 4 |
| Contratos e fornecedores | COORDENADOR vê, G. GERAL+ | Alerta de vencimento | 4 |
| Dashboards | COORDENADOR+ (custos só G. GERAL+) | Seção 13 | 5 |
| Sugestões e reclamações | LOJA envia, COORDENADOR+ responde | — | 5 |
| Cadastros, Usuários, Pendências, Parâmetros, Auditoria, Meu perfil | Conforme 5.1 | Pronto | 1 |
| Upload externo | Sem login | Seção 9.2 | 2 |

### 12.3 Mapa

- Colunas `LATITUDE` e `LONGITUDE` em `LOJAS` (adicionar no `SCHEMA`).
- Botão "Localizar pelo endereço" no cadastro da loja usa `Maps.newGeocoder().setRegion('br').geocode(endereco)` no backend.
- Front com Leaflet + OpenStreetMap (CDN `unpkg.com/leaflet`). Marcador colorido pela pior prioridade aberta; popup com nome, abertos, atrasados e link para a lista filtrada.

---

## 13. Indicadores (Fase 5)

Filtros: período, loja, região, categoria, técnico, tipo. Custos só GERENTE_GERAL e ADMIN.

| Indicador | Cálculo |
| --- | --- |
| Backlog | Status ≠ FECHADO/CANCELADO, por idade (0–2, 3–7, 8–30, > 30 dias) |
| % SLA de solução | Concluídos no prazo ÷ concluídos, contra `PRAZO_ORIGINAL` (meta 90%) |
| % SLA 1º atendimento | `DATA_1O_ATENDIMENTO ≤ PRAZO_1O_ATENDIMENTO` |
| MTTR | Média (conclusão − início) sem tempo pausado |
| Tempo médio de atendimento | Média (conclusão − abertura) |
| MTBF | Dias do período ÷ corretivas por equipamento |
| Reincidência | REINCIDENTE = SIM ÷ corretivas fechadas |
| Preventivas em dia | Executadas até a data ÷ previstas |
| Nota média | Média de estrelas e % de solução satisfatória |
| Custo total | Materiais + serviços, por loja, equipamento, categoria |
| Custo por equipamento no ano | Sinal para trocar em vez de consertar |
| Contratos a vencer | Dentro de `ALERTA_VENCIMENTO_DIAS` |

Desempenho do técnico: concluídos, % no prazo, MTTR, reincidência, nota, preventivas; nota ponderada por `PESOS_NOTA_TECNICO` (prazo 35%, reincidência 25%, nota da loja 25%, volume 15%).

---

## 14. Decisões já tomadas pelo usuário

| # | Tema | Decisão |
| --- | --- | --- |
| 1 | Login | Senha própria do sistema, login individual por pessoa e por loja; lojas não compartilham senha |
| 2 | Coordenador | Enxerga todas as lojas |
| 3 | Volume | 26 lojas; volume de chamados desconhecido (provavelmente baixo) |
| 4 | SLA | Horas úteis, exceto EMERGÊNCIA |
| 5 | Alçada | Valor único editável por GERENTE_GERAL e ADMIN, inicial R$ 1.000 |
| 6 | Fechamento automático | 3 dias após CONCLUIDO |
| 7 | Link de fotos | Automático na abertura, e-mail para gerente, Aux ADM e ADMINs |
| 8 | Terceirizados | Acesso disponível (TECNICO com TIPO_VINCULO = TERCEIRO), uso opcional |
| 9 | Origem dos logins | IMPORTRANGE ligado a partir do sistema atual |
| 10 | Escopo extra | Mapa: sim. Plantão e estoque: não, por enquanto |

---

## 15. Fases, entregas e critérios de aceite

Trabalhe uma fase por vez. Ao final de cada uma: `clasp push`, atualizar a implantação, rodar o roteiro de testes e **mostrar ao usuário** antes de seguir.

| Fase | Entrega | Critério de aceite |
| --- | --- | --- |
| 1. Fundação (base pronta — revisar e testar) | 37 abas formatadas e protegidas, seed, lojas importadas da `Página1`, primeiro ADMIN, login/sessão/senha, permissões, sincronização IMPORT_LOGINS, cadastros, usuários, pendências, parâmetros, auditoria | Admin criado sem senha no código; LOJA não acessa função de gestão nem chamando a API direto; 27 unidades em LOJAS; logins importados entram certo |
| 2. Chamados | Abertura com fotos, lista, detalhe, comentários, 9 status e transições, central do Coordenador, agenda do técnico, notificações, link externo de fotos (automático), fechamento automático, "+ Novo Chamado" no topo, contadores Atrasadas/Do dia/Do mês | Um chamado vai de ABERTO a FECHADO pelo site; foto enviada pelo link aparece no chamado |
| 3. SLA, agenda e mapa | Matriz, horas úteis, feriados, pausa, alteração auditada, calendário, janelas, alertas, resumo diário, **mapa** | LOJA vê só a nova previsão; SLA pausa em AGUARDANDO por peça; lojas aparecem no mapa com cor certa |
| 4. Preventiva e custos | Preventivas automáticas, checklists (editor visual) e execuções, NC, materiais, serviços, aprovações, contratos, garantia, QR Code | Preventiva gera chamado sozinha; custo acima da alçada espera o Gerente Geral |
| 5. Gestão | Dashboards, desempenho técnico/loja, reincidência, avaliações, sugestões, reclamações, arquivamento anual | Números batem com contagem manual na planilha |

### Situação (26/09/2026)

- **Fase 1:** pronta. **Fase 2:** pronta em `base_fase1/Chamados.gs` + `Index.html` (testada em simulador local: fluxo ABERTO→FECHADO, permissões, link externo, fechamento automático).
- **Fase 3:** pronta em `Sla.gs` (prazo manual, janelas MANUTENCAO_PERMITIDA, `verificarSLA`, `resumoDiario`, calendário) e `Mapa.gs` (mapa, geocodificação). Horas úteis e pausa ficam em `Chamados.gs`. Rotas novas em `rotasFase3_()`. Semáforo tem o estado `pausado`.
- **Desempenho:** cadastros pouco alterados (`TABELAS_CACHE` em `Code.gs`) ficam em CacheService com versão por tabela; `invalidate_` troca a versão a cada gravação e o gatilho `aoEditarPlanilha` faz o mesmo quando alguém edita essas abas direto na planilha. No navegador, `carregar()` mostra a última versão da tela na hora e atualiza em segundo plano; qualquer ação fora de `SO_LEITURA` limpa essas telas guardadas.
- **Site ao vivo:** o navegador consulta a rota `pulso` a cada 30 s; `marcarAlteracao_()` avisa que houve mudança e a tela aberta se redesenha sozinha (sem interromper quem está digitando).
- **Foto de perfil:** pasta `ID_PASTA_FOTOS_PERFIL`; arquivo com o nome da pessoa (nome completo, primeiro + último, ou só primeiro nome).

- **Escopo (decisão do usuário, 26/09/2026):** o site é só para manutenção de equipamentos, máquinas, imóvel e áreas externas (ex.: corte de grama). A categoria "Frente de Caixa e TI" fica INATIVA (em espera, não apagada) e foi criada "Áreas Externas e Jardinagem" — feito uma única vez por `ajustesEscopo_()` (Seed.gs).
- **Lojas** sempre em ordem numérica pelo código (`ordemLoja_`): 01…25, e a Rede Fruti (101, 102) por último.
- **Fotos:** reduzidas no aparelho (1280 px, JPEG 75%) + miniatura de 240 px; enviadas uma por chamada (`enviarFotos` no front); miniaturas numa chamada só (`anexosMiniaturas`); chamadas ao Drive com nova tentativa (`comRetry_`). A pasta do chamado no Drive é criada junto com a 1ª foto, organizada por loja (decisão do usuário): `01. FOTOS DOS CHAMADOS/AAAA/<nome da loja>/CH-AAAA-NNNNNN/` — pastas de ano e loja criadas sozinhas (`pastaChamado_`/`subpasta_`).
- **Excluir chamado (pedido do usuário):** só ADMIN, com motivo (≥ 10 caracteres). Não apaga a linha: STATUS = `EXCLUIDO`, some de todas as telas/contadores/alertas, motivo em `MOTIVO_CANCELAMENTO` e registro em `LOG_AUDITORIA` (ação EXCLUIR). Para recuperar, trocar o STATUS na planilha.
- **Agilidade (26/09):** auditoria gravada em lote no fim de cada ação (`_auditLote`/`gravarAuditoria_`); e-mails de aviso em fila (`enfileirarEmail_`, rota `processarFila` chamada pelo site logo após gravar; `rotinaSincronizar` e `verificarSLA` esvaziam o que sobrar); ações devolvem a tela do chamado pronta (`detalheSeguro_`); tabelas operacionais também em cache versionado (formato compacto); `insertMany_` com trava; fotos: 1ª sozinha, demais de 2 em 2.
- **Mapa:** marcador com o número da loja (`CODIGO_LOJA`) na cor da pior urgência aberta; bolha vermelha = atrasados. "Localizar pelo endereço" usa o endereço digitado na tela.
- **Fase 4:** pronta em `Preventivas.gs` (gerarPreventivas 05h, próxima data ao fechar/cancelar/excluir, checklist item a item com NOK → NAO_CONFORMIDADES → corretivo, ficha do equipamento + QR `?eq=`) e `Custos.gs` (materiais, orçamentos, alçada, pagamentos, alertarContratos 07h). Checklist 100% obrigatório para concluir preventiva. Alçada inicial R$ 1.000.
- **Pagamentos de terceiros (pedido do usuário, aba nova `PAGAMENTOS_TERCEIROS`, 38ª aba):** até 3 orçamentos por chamado (ORCAMENTO) → escolha do melhor prestador (outro que não o de menor valor exige justificativa) → AGUARDANDO_APROVACAO se acima da alçada e quem escolheu é COORDENADOR (chamado AGUARDANDO/APROVACAO_CUSTO, prazo pausa) → A_PAGAR → PAGO (só GERENTE_GERAL/ADMIN). Os não escolhidos ficam NAO_ESCOLHIDO. Custo total = materiais + terceiros A_PAGAR/PAGO. Tela "Pagamentos a terceiros" com ranking dos 3 melhores prestadores (nota das lojas, depois quantidade) e contratos a vencer. `SERVICOS_TERCEIROS` (da especificação) não é usada: os serviços de terceiros ficam em `PAGAMENTOS_TERCEIROS`.
- **Assinaturas (pedido do usuário):** na conclusão, assinatura do técnico (obrigatória) e do responsável da loja com nome (obrigatória, salvo "responsável ausente" com justificativa ≥ 10). Não fecha o chamado: a loja ainda confirma no sistema (ou fecha em 3 dias). Imagens PNG em ANEXOS com TIPO_ANEXO = ASSINATURA, ETAPA = ASSINATURA. PDF da ordem de serviço (rota `ordemServico`, sem valores em R$) depois de CONCLUIDO.
- **Ordem de serviço (layout):** `montarHtmlOS_` — logo (`logoDataUrl_` via UrlFetchApp, escopo `script.external_request`, cache LOGO_OS 6 h), destaques "Loja / setor solicitante" e "Técnico / equipe designada", caixas em tabela, assinaturas com nome, função, papel e data. Quem assina pela loja é escolhido numa lista (`equipeLoja_`: colunas F–O da aba DADOS/Página1, cache EQLOJA_ 10 min) ou "Outra pessoa". ENVIADO_POR da assinatura = "Papel: Nome — Função".
- **Melhorias 10/2026 — Prioridade 1 (permissões e usuários), pronta:**
  - Frase "É diferente, é todo seu!" (Caveat 600 dourada, −2°) no login, no menu lateral e na ordem de serviço.
  - Acesso por login **ou e-mail** (`usuariosAcesso_`; e-mail repetido em vários usuários: entra aquele cuja senha confere). `usuarioPorLogin_` continua exato (a importação depende disso).
  - Senha também cifrada em `USUARIOS.SENHA_CIFRADA` (`cifrar_`/`decifrar_`, chave `CHAVE_SENHAS` em Script Properties; `camposSenha_` grava hash + cifrada). Rota `usuarioVerSenha`: só ADMIN, audita `VER_SENHA`. Senhas antigas ficam visíveis após o próximo login.
  - Pendências de importação: só ADMIN (rota, menu e card do Início).
  - Parâmetros: `CONFIG_SENSIVEIS`/`configSensivel_` — sensíveis só ADMIN; os demais, GERENTE_GERAL também.
  - Excluir chamado agora apaga de verdade (`excluirChamadoDeVerdade_`, `deleteWhere_`): só ADMIN, motivo ≥ 10, auditoria `EXCLUIR_DEFINITIVO`; anexos para a lixeira do Drive; pagamentos mantidos (não pagos viram CANCELADO; com PAGO a exclusão é recusada). Linhas antigas com STATUS = EXCLUIDO continuam ocultas.
  - Decisões do usuário para as próximas prioridades: pagamento só é programado com chamado concluído; "Marcar pago" = rotina das 12h + COORDENADOR; PAGO com chamado não concluído volta a PROGRAMADO; horas do contrato contam dentro do horário de atendimento; roteamento automático já deixa PROGRAMADO e o coordenador vê quais foram automáticos; ausência é informada por COORDENADOR/GERENTE para a equipe e empurra a agenda.
- **Melhorias 10/2026 — Prioridade 2 (financeiro), pronta:**
  - Abas novas: `FORMAS_PAGAMENTO` (cadastro, só ADMIN edita; carga PIX, Boleto, Transferência, Cartão, Outros) e `HISTORICO_PAGAMENTOS`. Colunas novas: `FORNECEDORES` (NOME_FANTASIA, TIPO_SERVICO, OBSERVACOES), `FORMA_PAGAMENTO` em MATERIAIS_UTILIZADOS e PAGAMENTOS_TERCEIROS.
  - Situações do pagamento: ORCAMENTO / NAO_ESCOLHIDO / AGUARDANDO_APROVACAO (orçamento, como antes) → `A_PAGAR` (na tela: "A programar") → `PROGRAMADO` → `PAGO`; `BLOQUEADO`; `CANCELADO`. Programar, desbloquear e pagar só com o chamado CONCLUIDO ou FECHADO (`acoesPagamento_`, rota `pagamentoAcao`, COORDENADOR para cima; reprogramar, desbloquear e cancelar exigem motivo ≥ 10).
  - `rotinaPagamentos` (gatilho diário 12h): PROGRAMADO com data até hoje → PAGO se o chamado está concluído; senão BLOQUEADO + notificação `PAGAMENTO_BLOQUEADO` ao coordenador.
  - `ajustePagamentosV2_` (uma vez, em "Instalar / atualizar estrutura"): PAGO com chamado não concluído volta a PROGRAMADO; A_PAGAR com data e chamado concluído vira PROGRAMADO.
  - Forma de pagamento obrigatória no lançamento de material e ao programar/pagar; opcional no orçamento.
  - TECNICO: só os materiais que ele lançou; sem orçamentos, custo total, pagamentos nem linhas financeiras do histórico (`histFinanceiro_`); avisos de custo sem valor. LOJA segue sem custos (a linha "Aguardando aprovação de custo" não leva mais valor).
  - `modoTerceiros_(ch)`: INTERNO (técnico da manutenção interna = vínculo ≠ TERCEIRO e equipe com "interna" no nome ou sem equipe) → até 3 orçamentos e "Escolher este prestador"; TERCEIRO (técnico/equipe de fora) → um único "valor combinado", já escolhido ao salvar (alçada continua valendo) e visível ao técnico dessa equipe (`valorCombinado`); SEM (sem técnico) → orçamentos sem escolha. Formas de pagamento: ADMIN e GERENTE_GERAL editam. Cartões de Pagamentos com cores: azul (a programar), dourado (programado), vermelho (bloqueados > 0), verde (pago no mês).
  - Ranking de prestadores: `nota` 0 = sem avaliação (era null, que o Google remove → "undefined").
- **Melhorias 10/2026 — Prioridade 3, parte 1 (arquivo novo `Equipes.gs`), pronta:**
  - `EQUIPES` += TIPO_EQUIPE (AGENDA, EMERGENCIA, CONTRATO_HORAS), VINCULO (INTERNA, TERCEIRIZADA), ID_FORNECEDOR, ID_CONTRATO, HORAS_MES, ACUMULA_SALDO, VALOR_HORA_EXCEDENTE. `CATEGORIAS` += ID_EQUIPE_PADRAO. `CHAMADOS` += ROTEAMENTO (AUTOMATICO/MANUAL). `PAGAMENTOS_TERCEIROS` += CONFIRMADO_TECNICO, DATA_CONFIRMACAO_TECNICO. Aba nova `HORAS_CONTRATO` (uma linha por chamado).
  - Interna × terceirizada: `equipeInterna_` usa VINCULO (vazio → nome com "interna").
  - `rotearChamado_` na abertura: gestão pode escolher a equipe (único caminho para EMERGENCIA); categoria com equipe padrão (não emergência) → equipe automática, chamado segue ABERTO (PROGRAMADO automático vem com a agenda, parte 2).
  - Ação `TROCAR` (gestão, motivo ≥ 10) + `registrarTroca_` (também em PROGRAMAR/REAGENDAR): histórico e auditoria `TROCA_TECNICO`/`TROCA_EQUIPE` com anterior, novo, quem, quando, motivo.
  - Horas: `lancarHorasContrato_` no CONCLUIR (períodos EM_EXECUCAO pelo histórico, dentro do horário da loja — `minutosUteis_`); `horasEquipe_` (saldo acumulado, excedentes, valor); tela "Equipes e horas" (`equipesPainel`).
  - Técnico de equipe de fora confirma o valor combinado (`valorCombinadoConfirmar`); sem confirmar, não conclui.
- **Melhorias 10/2026 — Prioridade 3, parte 2 (agenda), pronta:**
  - Abas novas `AGENDA_ROTEIRO` (sequência de lojas por equipe) e `AUSENCIAS`; `EQUIPES` += DATA_INICIO_AGENDA; parâmetros `AGENDA_HORA_CORTE` (12) e `AGENDA_HORA_VISITA` (8).
  - As visitas são **calculadas** (`diasAgenda_`): uma loja por dia, seg–sex, na ordem do roteiro a partir do início; feriado da loja do dia e ausência não consomem a sequência. `proximaVisita_` aplica a hora de corte.
  - Decisão do usuário: **todo chamado encaminhado automaticamente entra na agenda** — equipe com agenda que atende a loja (demais categorias) ou equipe padrão da categoria (ex.: elétrica), sempre PROGRAMADO para a próxima visita à loja (`programarPelaAgenda_`, `agendaDaLoja_`); coordenador troca técnico/equipe/data depois (REAGENDAR vira ROTEAMENTO = MANUAL e a agenda não mexe mais). Sem agenda que visite a loja → fica ABERTO.
  - Visita depois do prazo do SLA: mantém a data e notifica o coordenador (`AGENDA_FORA_PRAZO`).
  - Ausências (`ausenciaSalvar`/`ausenciaCancelar`, gestão) e mudança de roteiro (`agendaRoteiroSalvar`) chamam `reprogramarAgenda_`: chamados automáticos PROGRAMADOS mudam de data, com histórico "Reprogramado pela agenda…" e aviso à loja.
  - Tela "Agenda das equipes" (`agendaPainel`): Gantt equipe × dia (visita, ausência, feriado, chamados previstos, conflitos), editor da sequência de lojas, ausências e alterações recentes.
- **Melhorias 10/2026 — Prioridade 4 (equipamentos), pronta:**
  - `EQUIPAMENTOS` += DATA_AQUISICAO, VALOR_AQUISICAO, VIDA_UTIL_ANOS, DATA_PREVISTA_SUBSTITUICAO, DATA_BAIXA, MOTIVO_BAIXA, SUBSTITUIDO_POR, OBSERVACOES. `CATEGORIAS` += VIDA_UTIL_PADRAO_ANOS, VALOR_RESIDUAL_PCT. `MANUTENCOES_PERIODICAS` += ID_RESPONSAVEL. Parâmetros DEPRECIACAO_METODO (só LINEAR), DEPRECIACAO_VIDA_UTIL_ANOS, DEPRECIACAO_RESIDUAL_PCT.
  - Status do equipamento: ATIVO, EM_MANUTENCAO, INATIVO, BAIXADO, SUBSTITUIDO, DESCARTADO (`ENUMS_ABA`/`enum_` — enum por aba; os outros cadastros seguem ATIVO/INATIVO). `equipamentoEmUso_` = ATIVO ou EM_MANUTENCAO (só esses recebem chamado e preventiva).
  - `depreciacao_` (linear, calculada na leitura; para na data da baixa) — só gestão vê valores. `equipamentoBaixar` (gestão, data + motivo ≥ 10, opcional "substituído por"): nunca apaga, audita `BAIXA`, inativa as preventivas; o cadastro comum recusa os status de baixa.
  - QR Code (`?eq=`): depois do login, todos os perfis caem em "Equipamento identificado" (`equipamentoQr`) com a pergunta "Deseja abrir um chamado…?"; "Sim" abre o formulário já preenchido.
  - Ficha: novos campos, depreciação, preventivas com responsável/equipe/situação (em dia, vencida, inativa), histórico do cadastro (LOG_AUDITORIA).
  - Tela "Etiquetas QR Code" (`equipamentosEtiquetas`, gestão): filtra por loja, marca todos ou alguns, 2/3/4 etiquetas por linha, pré-visualiza e imprime em lote (a folha `#folhaQr` vai para o `body` na hora de imprimir; classe `imprimir-folha`).
  - Central do Coordenador: caixa "Programados" (total, para hoje, automáticos) + escopo `programados` na lista.
- **Melhorias 10/2026 — Prioridade 5 (layout), pronta:**
  - Bloco "LAYOUT COMPACTO" no fim do `<style>` do Index (sobrepõe o CSS anterior): fonte 14px, cartões/tabelas/campos menores, conteúdo até 1440px, indicadores em uma linha, filtros em 1–2 linhas (`form.filtro` em `.card-filtro`).
  - Celular (≤ 760px, conferido em 390px): botões e campos ≥ 44px, campos com 16px (sem zoom), cartões em uma coluna, tabelas com rolagem lateral, filtros recolhíveis (`prepararFiltros` cria o botão "Filtros").
  - Usuários em cartões pequenos (`.us-grid`/`.us-card`) em vez de tabela.
  - Etiquetas QR: 2 a 10 por linha e escolha do texto (completo, nome + patrimônio, só patrimônio, só o QR).
  - Menu lateral editável pelo ADMIN (Parâmetros → "Menu lateral"): ordem, nome e ocultar; parâmetro `MENU_PERSONALIZADO` (JSON), rota `menuSalvar`, `menuPersonalizado_` no `me`; no site `MENU_PADRAO`/`menuOrdenado`/`menuDoUsuario`. Ocultar não muda permissão; Início e Parâmetros nunca ficam ocultos.
- **Envio de fotos (reforma 10/2026):** `enviarFotos` manda lotes de até 3 fotos por chamada, um lote por vez (nada em paralelo: o Drive recusa), e repete sozinho até 3 vezes em falha passageira. Cada foto leva `chave` (gerada no aparelho); `salvarFotos_` guarda `UP_<chamado>_<chave>` no cache por 1 h e não duplica na nova tentativa (devolve o mesmo anexo com `_repetida`); se o Drive falha no meio do lote, o que já subiu é registrado antes do erro. `pastaChamado_` vai direto na pasta da loja (ID em Script Properties); `URL_DRIVE` é montada pelo ID. Qualidade JPEG 0,7.
- **Tela Cadastros:** cartões `.cad-card` (ícone, descrição, quantidade via rota `cadastrosResumo`), agrupados, com busca. Etiquetas QR: o código ocupa toda a largura da etiqueta (sem limite fixo) e o texto tem até 3 linhas em qualquer tamanho.
- **Ajustes 10/2026 (pós-prioridades):** ADMIN e GERENTE_GERAL podem `BLOQUEAR` (programado ou pago) e `CANCELAR` um pagamento já PAGO (motivo obrigatório; limpa DATA_PAGO/PAGO_POR; notifica Admin, Gerente Geral e Coordenador — `PAGAMENTO_BLOQUEADO`/`PAGAMENTO_CANCELADO`). "Minha agenda" do técnico mostra a rota da equipe (`agendaDoTecnico_`: próximas visitas, chamados e automáticos por visita) e as ausências. Usuários agrupados por perfil (Admin, Gerente, Coordenador, Técnico, Loja). QR Code com borda. Mapa: lojas em cartões de várias colunas (`.lj-grid`); listas de chamados em 2–3 colunas no computador.
- **Link para confirmar o equipamento pelo QR Code:** `?ce=TOKEN` (página pública, como o link de fotos; usa LINKS_UPLOAD com ETAPA = `CONFIRMAR_EQUIPAMENTO`, uso único → STATUS `USADO`). Criado na abertura (caixa "não sei qual é o equipamento") ou pelo botão na tela do chamado (`linkEquipamento`); e-mail para a loja. Rotas públicas `equipLinkInfo`/`equipLinkConfirmar` (só equipamento em uso da loja do chamado; histórico + auditoria `CONFIRMAR_EQUIPAMENTO`). No celular, a pessoa fotografa a etiqueta e o código é lido da foto (`lerQrDaFoto`: BarcodeDetector ou jsQR do jsDelivr — o jsQR NÃO existe no cdnjs); há lista como alternativa.
- **Etiquetas QR:** logo e frase opcionais ("Marca na etiqueta"). Coordenador também bloqueia pagamento PROGRAMADO; mexer em pagamento PAGO continua só Admin/Gerente Geral.
- **Revisão final (seção 8) — rodada em 10/2026 no simulador (`revisao.js` + `rodar_revisao.js`):** 65 rotas; 101 tentativas indevidas pela API direta recusadas; nenhuma rota responde sem sessão; varredura das respostas de leitura para LOJA/TECNICO sem valores (achado corrigido: `CAMPOS_SO_GESTAO`/`camposOcultos_` tiram VALOR_AQUISICAO, VALOR_HORA_EXCEDENTE, HORAS_MES, ID_CONTRATO, ACUMULA_SALDO e VALOR_RESIDUAL_PCT de `cadastroListar`/`cadastroDef` para quem não é gestão); pagamento antes da hora, agenda, horas, QR Code e auditoria conferidos; 390 px em todas as telas; reinstalar a estrutura não altera dados e planilha no formato antigo só ganha colunas no fim. Menu da planilha "Conferir dados com a cópia de segurança" (`conferirComCopia_`, só leitura) compara a planilha real com a cópia.
- **Páginas dos links sem login:** faixa azul "Envio de fotos" (`?upload=`) e faixa dourada "Confirmar o equipamento" (`?ce=`), para não confundir as duas.
- **QR Code ao vivo:** `leitorQrAoVivo` (getUserMedia + BarcodeDetector ou jsQR) lê o código com a câmera, sem foto; `lerQrDaFoto` e a lista ficam como alternativa. Usado na página do link (`?ce=`) e no botão "ler o QR Code agora" da tela do chamado (rota `chamadoConfirmarEquipamento`: técnico do chamado, loja ou gestão; núcleo comum `confirmarEquipamento_`, que também encerra links pendentes). `urlDoLink_` devolve `?ce=` ou `?upload=` conforme o tipo (antes a lista de links do chamado mostrava `?upload=` para todos); token de equipamento aberto em `?upload=` é encaminhado para a tela certa (`uploadInfo` → `tipo: 'EQUIPAMENTO'`). As duas páginas se cruzam: fotos oferece "Confirmar o equipamento" (`equipToken`) e equipamento oferece "Enviar fotos" (`fotosToken`).
- **IMPORTANTE — câmera ao vivo NÃO funciona no site publicado:** a página do Google onde o web app roda bloqueia `getUserMedia` (sem pergunta de permissão; confirmado pelo usuário em 10/2026). Por isso o caminho principal do QR Code é (1) **fotografar a etiqueta** (`<input type=file capture>` + `lerQrDaFoto`, que tenta foto inteira e recortes em vários tamanhos) e (2) **câmera normal do celular**: o link guarda a confirmação pendente no aparelho (`localStorage` `CE_PEND` = token do link; `EQ_PEND` = chamado, para quem está logado); ao ler a etiqueta, o endereço `?eq=` volta para o site, que continua a confirmação (`telaConfirmarEquip(token, eq)` ou botão "Confirmar no chamado X" em "Equipamento identificado"). `leitorQrAoVivo` ficou só como tentativa opcional.
- **Envio do link ao celular:** janela `mostrarLink` com QR Code do link, botões de WhatsApp para os telefones da loja (`telefonesLoja_`), SMS (só no celular, `sms:`) e copiar. SMS/WhatsApp automáticos exigem serviço pago (não implementado).
- **Equipe do técnico:** `equipeDoUsuario_(u)` = USUARIOS.ID_EQUIPE ou, se vazio, TECNICOS.ID_EQUIPE (antes só valia a do usuário, e chamado automático de equipe não aparecia para técnico com a equipe informada só em Cadastros → Técnicos). Salvar a equipe no cadastro de Técnicos sincroniza o usuário. Equipe com um único técnico ativo: o chamado automático já recebe ID_TECNICO (`tecnicoUnicoDaEquipe_`).
- **Autorização:** se aparecer "Você não tem permissão para chamar DriveApp…", a conta dona roda `autorizarAcessos()` (1ª função do Code.gs, ou menu da planilha) e aceita.

### Roteiro de testes mínimo (toda fase)

1. Entrar com um usuário de cada perfil e conferir menus e dados visíveis.
2. Chamar pelo console do navegador `google.script.run.api('<ação de gestão>', tokenDaLoja, {})` e confirmar "Permissão negada".
3. Conferir `LOG_AUDITORIA` após criar, editar e inativar.
4. Testar no celular (largura 390 px).
5. Conferir que nenhuma aba perdeu dados e que a aba `Página1`/`DADOS` não foi alterada.

---

## 16. Pontos a confirmar com o usuário quando surgirem

- Se o login da loja no sistema atual não terminar com o número da loja, ajustar `CODIGO_LOJA` ou a regra de `normCod_`.
- Horários reais de funcionamento de cada loja (padrão confirmado: seg–sáb 07–21, dom 07–14).
- Padrão visual (seção 12.1) — **perguntar antes de começar o front da Fase 2**.
