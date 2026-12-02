// Gera teste/teste.html: o Index.html de verdade + servidor simulado (falso-google.js + os .gs reais)
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..', 'apps-script');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
let html = ler('Index.html')
  .replace('<?!= sessaoJson ?>', 'null')
  .replace('<?= versao ?>', 'Versão de TESTE (servidor simulado)');
const servidor = fs.readFileSync(path.join(__dirname, 'falso-google.js'), 'utf8') + '\n' +
  ['Config.gs', 'Ofertas.gs', 'Descricoes.gs', 'Modelos.gs', 'Cadastros.gs', 'Acessos.gs', 'Avulsas.gs', 'Folhetos.gs'].map(ler).join('\n');
html = html.replace('<script type="application/json" id="sessao-inicial">', '<script>\n' + servidor + '\n</script>\n    <script type="application/json" id="sessao-inicial">');
fs.writeFileSync(path.join(__dirname, 'teste.html'), html);
console.log('teste.html gerado (' + Math.round(html.length / 1024) + ' KB)');
