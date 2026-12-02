// Servidor local simples para o teste (http://localhost:8766/teste/teste.html)
const http = require('http');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf' };
http.createServer((req, res) => {
  const arq = path.join(raiz, decodeURIComponent(req.url.split('?')[0]));
  if (!arq.startsWith(raiz) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end('não achei'); }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(arq).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(arq).pipe(res);
}).listen(8766, () => console.log('ok em http://localhost:8766/teste/teste.html'));
