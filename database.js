/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   database.js — Camada de persistência (IndexedDB)
   -------------------------------------------------------------------------
   Responsável por: criação/migração das lojas, CRUD genérico, histórico de
   atividades, backup completo e restauração. Nenhum módulo acessa o
   IndexedDB diretamente: todos usam a API pública abaixo.
   ========================================================================= */
'use strict';

const DB = (() => {
  const NOME = 'controle_financeiro_familiar';
  const VERSAO = 1;

  /* Cada loja é um módulo do sistema. */
  const LOJAS = {
    receitas:         { indices: ['data', 'categoria'] },
    despesas:         { indices: ['data', 'categoria', 'cartaoId', 'contaId'] },
    cartoes:          { indices: [] },
    contas:           { indices: ['vencimento', 'status', 'mes'] },
    dividas:          { indices: ['status'] },
    pagamentosDivida: { indices: ['dividaId', 'data'] },
    orcamentos:       { indices: ['mes', 'categoria'] },
    reserva:          { indices: ['data', 'tipo'] },
    faturas:          { indices: ['cartaoId', 'mes'] },
    configuracoes:    { keyPath: 'chave', indices: [] },
    historico:        { indices: ['data'] }
  };

  let _db = null;

  function abrir() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('Este navegador não suporta IndexedDB.'));
        return;
      }
      const req = indexedDB.open(NOME, VERSAO);

      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        Object.keys(LOJAS).forEach((nome) => {
          const cfg = LOJAS[nome];
          let loja;
          if (db.objectStoreNames.contains(nome)) {
            loja = ev.target.transaction.objectStore(nome);
          } else {
            loja = db.createObjectStore(nome, { keyPath: cfg.keyPath || 'id' });
          }
          cfg.indices.forEach((idx) => {
            if (!loja.indexNames.contains(idx)) loja.createIndex(idx, idx, { unique: false });
          });
        });
      };

      req.onsuccess = () => {
        _db = req.result;
        _db.onversionchange = () => { _db.close(); _db = null; };
        resolve(_db);
      };
      req.onerror = () => reject(req.error || new Error('Falha ao abrir o banco de dados.'));
      req.onblocked = () => reject(new Error('O banco está aberto em outra aba. Feche as outras abas e tente novamente.'));
    });
  }

  function reqPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function comLoja(loja, modo, fn) {
    const db = await abrir();
    return new Promise((resolve, reject) => {
      let resultado;
      const tx = db.transaction(loja, modo);
      tx.oncomplete = () => resolve(resultado);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Operação cancelada.'));
      try {
        resultado = fn(tx.objectStore(loja), tx);
      } catch (e) {
        tx.abort();
        reject(e);
      }
    });
  }

  function novoId() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /* ----------------------------- CRUD ----------------------------- */
  async function all(loja) {
    const db = await abrir();
    return reqPromise(db.transaction(loja, 'readonly').objectStore(loja).getAll());
  }

  async function get(loja, id) {
    const db = await abrir();
    return reqPromise(db.transaction(loja, 'readonly').objectStore(loja).get(id));
  }

  async function put(loja, obj) {
    if (!obj.id) obj.id = novoId();
    await comLoja(loja, 'readwrite', (store) => store.put(obj));
    return obj;
  }

  async function del(loja, id) {
    await comLoja(loja, 'readwrite', (store) => store.delete(id));
  }

  async function clear(loja) {
    await comLoja(loja, 'readwrite', (store) => store.clear());
  }

  async function putMany(loja, lista) {
    await comLoja(loja, 'readwrite', (store) => {
      lista.forEach((item) => {
        if (!item.id && loja !== 'configuracoes') item.id = novoId();
        store.put(item);
      });
    });
  }

  /* -------------------------- CONFIGURAÇÕES ------------------------ */
  async function getConfig(chave, padrao = null) {
    const reg = await get('configuracoes', chave);
    return reg ? reg.valor : padrao;
  }

  async function setConfig(chave, valor) {
    await comLoja('configuracoes', 'readwrite', (store) => store.put({ chave, valor }));
    return valor;
  }

  /* ---------------------------- HISTÓRICO -------------------------- */
  async function registrar(modulo, acao, detalhe) {
    try {
      await put('historico', {
        id: novoId(),
        data: new Date().toISOString(),
        modulo,
        acao,
        detalhe: detalhe || ''
      });
      const todos = await all('historico');
      if (todos.length > 800) {
        todos.sort((a, b) => (a.data < b.data ? -1 : 1));
        const excedente = todos.slice(0, todos.length - 800);
        await comLoja('historico', 'readwrite', (store) => {
          excedente.forEach((h) => store.delete(h.id));
        });
      }
    } catch (e) {
      console.warn('Não foi possível registrar o histórico:', e);
    }
  }

  /* ------------------------------ BACKUP --------------------------- */
  async function exportar() {
    const dados = {};
    for (const loja of Object.keys(LOJAS)) {
      dados[loja] = await all(loja);
    }
    return {
      sistema: 'Controle Financeiro Familiar',
      formato: 1,
      geradoEm: new Date().toISOString(),
      dados
    };
  }

  function validarBackup(json) {
    if (!json || typeof json !== 'object') return 'Arquivo inválido.';
    if (json.sistema !== 'Controle Financeiro Familiar' && !json.dados) {
      return 'Este arquivo não é um backup do Controle Financeiro Familiar.';
    }
    if (!json.dados || typeof json.dados !== 'object') return 'O backup não contém dados.';
    if (!Array.isArray(json.dados.despesas) && !Array.isArray(json.dados.receitas)) {
      return 'O backup não contém lançamentos reconhecíveis.';
    }
    return null;
  }

  async function importar(json, { substituir = true } = {}) {
    const erro = validarBackup(json);
    if (erro) throw new Error(erro);

    if (substituir) {
      for (const loja of Object.keys(LOJAS)) await clear(loja);
    }
    const resumo = {};
    for (const loja of Object.keys(LOJAS)) {
      const lista = Array.isArray(json.dados[loja]) ? json.dados[loja] : [];
      if (!lista.length) continue;
      await putMany(loja, lista);
      resumo[loja] = lista.length;
    }
    await registrar('backup', 'Restauração', `Backup importado (${substituir ? 'substituindo' : 'mesclando'} os dados).`);
    return resumo;
  }

  async function limparTudo(registrarExclusao = true) {
    for (const loja of Object.keys(LOJAS)) await clear(loja);
    if (registrarExclusao) await registrar('sistema', 'Banco limpo', 'Todos os dados foram removidos pelo usuário.');
  }

  return {
    LOJAS,
    abrir,
    novoId,
    all,
    get,
    put,
    del,
    clear,
    putMany,
    getConfig,
    setConfig,
    registrar,
    exportar,
    validarBackup,
    importar,
    limparTudo
  };
})();
