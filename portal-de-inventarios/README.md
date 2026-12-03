# Portal de Inventários

Web app em **Google Apps Script** ligado à planilha de apuração de inventários do Grupo Meu Prata.
Cada aba de loja vira uma tela no portal: resultados da Mercearia, gráficos, programação e calendário dos
inventários, confirmação de fechamento, análise dos relatórios do sistema e perecíveis (açougue, padaria e FLV).

Diferente dos outros projetos deste repositório, **não é uma página que abre sozinha no navegador**:
os dois arquivos vão para dentro de um projeto do Apps Script.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Codigo.gs` | Servidor (Apps Script): login, permissões, leitura e gravação na planilha |
| `Index.html` | A tela do portal (HTML, CSS e JavaScript) |

## Como instalar

1. Na planilha de apuração de inventários: **Extensões › Apps Script**.
2. Crie os arquivos `Codigo.gs` e `Index.html` e cole o conteúdo destes.
3. No topo do `Codigo.gs`, troque os textos `COLE_AQUI_...` pelos IDs reais
   (ficam de fora deste repositório porque ele é público):
   - `PLANILHA_LOGIN_ID`: planilha central de login (abas LOGIN e USUARIOS EXTERNOS);
   - `PASTA_FOTOS_ORGANOGRAMA`: pasta do Drive com as fotos das pessoas;
   - `PLANILHA_VENDAS_ID`: planilha "05. VENDAS POR DIA DA SEMANA" (datas dos inventários de perecíveis);
   - `ID_IMPLANTACAO`: o trecho do link publicado entre `/s/` e `/exec` (preencha depois da 1ª implantação).
4. Em **Configurações do projeto › Propriedades do script**, crie `SSO_CHAVE` com a mesma chave dos outros
   portais (login único). **Nunca coloque essa chave no código nem neste repositório.**
5. **Implantar › Nova implantação › App da Web**. Para atualizar: **Gerenciar implantações › Nova versão**
   e confira no rodapé do menu a "Versão dd/mm".

## Funções para rodar no editor

- `conferirUsuariosExternos`: lista os usuários externos e diz se cada um entra neste projeto e por quê.
- `medirDesempenho`: mostra quanto tempo cada parte do portal leva.
- `testarDatasPereciveis`: confere a leitura das datas de perecíveis.
