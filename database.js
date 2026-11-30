'use strict';
/* Persistência do backend: um único snapshot JSON em disco (sem SQL, sem configuração).
   O navegador continua sendo a fonte principal (IndexedDB); este arquivo é a base
   para a futura sincronização entre dispositivos. */
const fs = require('fs');
const path = require('path');

const ARQUIVO = path.resolve(__dirname, process.env.DATA_FILE || 'dados.json');
const COLECOES = ['receitas', 'despesas', 'cartoes', 'compras', 'pagamentos', 'dividas', 'orcamentos'];

// Retorna uma mensagem de erro, ou null se o snapshot for válido.
function validar(snap) {
  if (!snap || typeof snap !== 'object') return 'Corpo da requisição inválido.';
  if (snap.app !== 'controle-de-financas') return 'O arquivo não é um backup do Controle de Finanças.';
  if (!snap.dados || typeof snap.dados !== 'object') return 'Campo "dados" ausente.';
  for (const nome of COLECOES) {
    const lista = snap.dados[nome];
    if (!Array.isArray(lista) || lista.some((i) => !i || typeof i.id !== 'string')) {
      return `Coleção "${nome}" ausente ou corrompida.`;
    }
  }
  return null;
}

function ler() {
  if (!fs.existsSync(ARQUIVO)) return { app: 'controle-de-financas', versao: 1, atualizadoEm: null, dados: null };
  return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
}

// Grava em arquivo temporário e renomeia, para nunca deixar o snapshot pela metade.
function gravar(snap) {
  const registro = { ...snap, atualizadoEm: new Date().toISOString() };
  const temporario = ARQUIVO + '.tmp';
  fs.writeFileSync(temporario, JSON.stringify(registro));
  fs.renameSync(temporario, ARQUIVO);
  return { ok: true, atualizadoEm: registro.atualizadoEm };
}

module.exports = { validar, ler, gravar };
