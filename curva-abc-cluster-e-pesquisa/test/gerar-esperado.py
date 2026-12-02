"""Gera test/fixtures/esperado.json a partir das planilhas Excel originais (gabarito do Power Query).

Uso: python3 test/gerar-esperado.py   (precisa de: pip install openpyxl)
"""
import json, os, sys
import openpyxl

FIX = os.path.join(os.path.dirname(__file__), 'fixtures')

def achar(prefixo):
    for n in os.listdir(FIX):
        if n.upper().startswith(prefixo) and n.lower().endswith('.xlsx'):
            return os.path.join(FIX, n)
    sys.exit(f'Arquivo {prefixo}*.xlsx não encontrado em test/fixtures')

lista_wb = openpyxl.load_workbook(achar('CURVA_ABC_LISTA'), data_only=True, read_only=True)
cl_wb = openpyxl.load_workbook(achar('CURVA_ABC_CLUSTER'), data_only=True, read_only=True)

def linhas(ws, min_row, max_col):
    out = []
    for r in ws.iter_rows(min_row=min_row, max_col=max_col, values_only=True):
        if all(v is None for v in r):
            break
        out.append(list(r))
    return out

lista = linhas(lista_wb['ABC LISTA PESQ'], 5, 12)
cat_ws = lista_wb['ABC GERAL + ABC CATEGORIA']
categoria = linhas(cat_ws, 2, 23)
# a planilha original só tinha a fórmula CONTAR (coluna V) preenchida até certa linha
com_contar = sum(1 for r in categoria if r[21] is not None)

cl_ws = cl_wb['ABC CLUSTER']
nome_cluster = cl_ws['G2'].value
cluster = linhas(cl_ws, 5, 13)

json.dump({
    'lista': lista,
    'categoria': categoria,
    'categoriaLinhasComContar': com_contar,
    'clusterAtual': {'nome': nome_cluster, 'linhas': cluster},
}, open(os.path.join(FIX, 'esperado.json'), 'w'), default=str)
print(f'esperado.json: lista {len(lista)}, categoria {len(categoria)} ({com_contar} com CONTAR), cluster {nome_cluster} {len(cluster)}')
