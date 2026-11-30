'use strict';
/* Servidor Express: entrega o frontend e expõe a API versionada em /api/v1. */
const path = require('path');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env é opcional */ }

const express = require('express');
const banco = require('./database');

const PORTA = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '10mb' }));

// CORS simples, útil se o frontend for aberto fora deste servidor durante o desenvolvimento.
app.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const api = express.Router();
api.get('/health', (req, res) => res.json({ ok: true, servico: 'controle-de-financas', hora: new Date().toISOString() }));
api.get('/sync', (req, res) => res.json(banco.ler()));
api.put('/sync', (req, res) => {
  const erro = banco.validar(req.body);
  if (erro) return res.status(400).json({ erro });
  res.json(banco.gravar(req.body));
});
app.use('/api/v1', api);

app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Tratamento central de erros (JSON inválido, corpo grande demais, falhas de disco).
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status && err.status < 500 ? err.status : 500;
  res.status(status).json({ erro: status < 500 ? 'Requisição inválida.' : 'Erro interno do servidor.' });
});

app.listen(PORTA, () => console.log(`Controle de Finanças em http://localhost:${PORTA}`));
