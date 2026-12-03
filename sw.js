const CACHE = 'controle-financeiro-v1';
const ARQUIVOS = [
  './', './index.html', './style.css', './app.js', './database.js', './charts.js',
  './dashboard.js', './receitas.js', './despesas.js', './cartoes.js', './contas.js',
  './dividas.js', './orcamento.js', './tesourao.js', './reserva.js', './auditoria.js',
  './relatorios.js', './backup.js', './manifest.webmanifest', './icon-192.svg', './icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(event.request).then((resposta) => resposta || fetch(event.request)));
});
