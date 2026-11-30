'use strict';
/* ===== CONTROLE DE FINANÇAS · app.js =====
   Persistência local no navegador (IndexedDB). O backend Express serve este frontend e guarda
   um snapshot em /api/v1/sync, como base para a futura sincronização entre dispositivos. */

/* ---------- 1. Utilitários ---------- */
const $ = (s, r = document) => r.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Soma em centavos para evitar erros de ponto flutuante.
const soma = (a) => a.reduce((t, x) => t + Math.round((Number(x) || 0) * 100), 0) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
const diasMes = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const dataMes = (ym, dia) => `${ym}-${pad(Math.min(dia, diasMes(ym)))}`;
const fmtData = (d) => (d ? d.split('-').reverse().join('/') : '—');
const mesNome = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
const mesCurto = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'short' });
const novoId = () => crypto.randomUUID();

const CAT_REC = ['Salário', 'Renda variável', 'Comissão', 'Horas extras', 'Benefícios', 'Trabalhos extras', 'Rendimentos', 'Outros'];
const CAT_DESP = ['Aluguel', 'Água', 'Energia', 'Internet', 'Feira', 'Supermercado', 'Alimentação', 'Transporte', 'Combustível', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Assinaturas', 'Outros'];
const STORES = ['receitas', 'despesas', 'cartoes', 'compras', 'pagamentos', 'dividas', 'orcamentos'];
const API = location.protocol.startsWith('http') ? '/api/v1' : 'http://localhost:3000/api/v1';

/* ---------- 2. Camada de dados (IndexedDB) ---------- */
const DB_NOME = 'controle-de-financas';
const DB_VERSAO = 1; // aumente ao alterar as stores e trate a migração em onupgradeneeded
let db;

const abrirBanco = () => new Promise((ok, falha) => {
  const req = indexedDB.open(DB_NOME, DB_VERSAO);
  req.onupgradeneeded = () => {
    const b = req.result;
    STORES.forEach((s) => { if (!b.objectStoreNames.contains(s)) b.createObjectStore(s, { keyPath: 'id' }); });
    if (!b.objectStoreNames.contains('config')) b.createObjectStore('config', { keyPath: 'chave' });
  };
  req.onsuccess = () => { db = req.result; ok(); };
  req.onerror = () => falha(req.error);
});
// Executa uma operação numa store e resolve quando a transação for concluída.
const tx = (store, modo, fn) => new Promise((ok, falha) => {
  const t = db.transaction(store, modo);
  const q = fn(t.objectStore(store));
  t.oncomplete = () => ok(q && q.result);
  t.onerror = () => falha(t.error);
  t.onabort = () => falha(t.error);
});
const dbAll = (s) => tx(s, 'readonly', (o) => o.getAll());
const dbPut = (s, v) => tx(s, 'readwrite', (o) => o.put(v));
const dbDel = (s, id) => tx(s, 'readwrite', (o) => o.delete(id));

/* ---------- 3. Estado ---------- */
const S = {
  d: Object.fromEntries(STORES.map((s) => [s, []])),
  cfg: { chave: 'geral', reservaMensal: 0, ignoradas: [], demo: false },
  mes: hoje().slice(0, 7), view: 'visao', busca: '', filtro: '', ordem: 'data', faixa: 12,
};

async function carregar() {
  for (const s of STORES) S.d[s] = await dbAll(s);
  const salvo = await tx('config', 'readonly', (o) => o.get('geral'));
  S.cfg = { ...S.cfg, ...(salvo || {}) };
  S.cfg.ignoradas ??= [];
}
async function salvar(store, item) {
  await dbPut(store, item);
  const l = S.d[store]; const i = l.findIndex((x) => x.id === item.id);
  if (i < 0) l.push(item); else l[i] = item;
}
async function remover(store, id) { await dbDel(store, id); S.d[store] = S.d[store].filter((x) => x.id !== id); }
const salvarCfg = () => dbPut('config', S.cfg);

/* ---------- 4. Regras financeiras ---------- */
// Gera as parcelas de todas as compras ativas. A parcela cai na fatura do mês de fechamento
// (compra depois do dia de fechamento vai para a fatura seguinte) e vence no mês indicado por vencMes.
function parcelas() {
  const out = [];
  for (const c of S.d.compras) {
    if (c.cancelada) continue;
    const k = S.d.cartoes.find((x) => x.id === c.cartaoId);
    if (!k) continue;
    const cents = Math.round(c.valor * 100); const base = Math.floor(cents / c.parcelas);
    const ref0 = ymAdd(c.data.slice(0, 7), Number(c.data.slice(8)) > k.fechamento ? 1 : 0);
    for (let i = 0; i < c.parcelas; i++) {
      const ref = ymAdd(ref0, i);
      out.push({
        compraId: c.id, cartaoId: k.id, num: i + 1, total: c.parcelas, ref,
        vencMes: ymAdd(ref, k.vencimento > k.fechamento ? 0 : 1),
        valor: (i === c.parcelas - 1 ? cents - base * (c.parcelas - 1) : base) / 100, // última absorve o arredondamento
        categoria: c.categoria, descricao: c.descricao,
      });
    }
  }
  return out;
}
// Limite usado = parcelas ainda não quitadas por pagamentos de fatura.
function infoCartao(k, P = parcelas()) {
  const usado = Math.max(0, soma(P.filter((p) => p.cartaoId === k.id).map((p) => p.valor)) - soma(S.d.pagamentos.filter((p) => p.cartaoId === k.id).map((p) => p.valor)));
  return { usado, disp: k.limite - usado };
}
function faturas(k, P) {
  const m = {};
  P.filter((p) => p.cartaoId === k.id).forEach((p) => { (m[p.vencMes] ??= []).push(p); });
  return Object.keys(m).sort().map((vm) => {
    const total = soma(m[vm].map((p) => p.valor));
    const pago = soma(S.d.pagamentos.filter((p) => p.cartaoId === k.id && p.ref === vm).map((p) => p.valor));
    return { vencMes: vm, total, pago, aberto: Math.max(0, total - pago), itens: m[vm] };
  });
}
const restante = (d) => Math.max(0, Math.round((d.valorOriginal - d.parcelasPagas * (d.valorOriginal / d.parcelas)) * 100) / 100);
const sitDivida = (d) => (restante(d) <= 0 ? 'quitada' : d.vencimento && d.vencimento < hoje() ? 'atrasada' : 'em dia');

// Resumo do mês. Regra central: despesa = despesas diretas + parcelas de cartão.
// Pagamento de fatura NUNCA entra como despesa: só reduz o caixa e a dívida do cartão.
function resumo(ym) {
  const D = S.d; const P = parcelas(); const fim = ym + '-31';
  const recMes = D.receitas.filter((r) => (r.status === 'recebida' ? r.dataRecebida : r.dataPrevista).slice(0, 7) === ym);
  const recebidas = soma(recMes.filter((r) => r.status === 'recebida').map((r) => r.valor));
  const previstas = soma(recMes.filter((r) => r.status !== 'recebida').map((r) => r.valor));
  const dMes = D.despesas.filter((d) => d.vencimento.slice(0, 7) === ym);
  const parcMes = P.filter((p) => p.vencMes === ym);
  const pend = soma(D.despesas.filter((d) => d.status === 'pendente' && d.vencimento <= fim).map((d) => d.valor));
  const fat = D.cartoes.flatMap((k) => faturas(k, P));
  const faturasAbertas = soma(fat.filter((f) => f.vencMes <= ym).map((f) => f.aberto));
  const futuros = soma([...D.despesas.filter((d) => d.status === 'pendente' && d.vencimento > fim).map((d) => d.valor), ...P.filter((p) => p.vencMes > ym).map((p) => p.valor)]);
  const caixa = soma(D.receitas.filter((r) => r.status === 'recebida' && r.dataRecebida <= fim).map((r) => r.valor))
    - soma(D.despesas.filter((d) => d.status === 'paga' && (d.dataPagamento || d.vencimento) <= fim).map((d) => d.valor))
    - soma(D.pagamentos.filter((p) => p.data <= fim).map((p) => p.valor));
  const reserva = Number(S.cfg.reservaMensal) || 0;
  const comprometido = soma([pend, faturasAbertas]);
  const livre = caixa - comprometido - reserva;
  const dias = ym === hoje().slice(0, 7) ? diasMes(ym) - Number(hoje().slice(8)) + 1 : diasMes(ym);
  const usado = soma(D.cartoes.map((k) => infoCartao(k, P).usado));
  return {
    recebidas, previstas, receitaTotal: soma([recebidas, previstas]),
    despesasMes: soma([...dMes.map((d) => d.valor), ...parcMes.map((p) => p.valor)]),
    pagas: soma(dMes.filter((d) => d.status === 'paga').map((d) => d.valor)),
    pend, faturasMes: soma(fat.filter((f) => f.vencMes === ym).map((f) => f.total)), faturasAbertas, futuros,
    caixa, comprometido, reserva, livre, porDia: Math.max(0, livre) / dias,
    limiteDisp: soma(D.cartoes.map((k) => k.limite)) - usado,
    dividas: soma(D.dividas.map(restante)),
    nContas: D.despesas.filter((d) => d.status === 'pendente' && d.vencimento <= fim).length,
    dMes, parcMes,
  };
}
function orcamentoStatus(ym) {
  const r = resumo(ym); const g = {};
  [...r.dMes, ...r.parcMes].forEach((x) => { g[x.categoria] = (g[x.categoria] || 0) + x.valor; });
  return S.d.orcamentos.map((o) => {
    const gasto = g[o.categoria] || 0; const pct = o.limite ? (gasto / o.limite) * 100 : 0;
    return { ...o, gasto, resta: o.limite - gasto, pct, nivel: pct >= 100 ? 3 : pct >= 90 ? 2 : pct >= 70 ? 1 : 0 };
  });
}
const TXT_NIVEL = ['', '70% do orçamento utilizado', '90% do orçamento utilizado', 'orçamento estourado'];
const avisarOrcamento = (cat) => {
  const o = orcamentoStatus(S.mes).find((x) => x.categoria === cat);
  if (o && o.nivel) toast(`${cat}: ${TXT_NIVEL[o.nivel]} (${o.pct.toFixed(0)}%)`, 'aviso');
};

// Cria as próximas ocorrências de despesas recorrentes, sem duplicar (série + vencimento).
async function gerarRecorrentes() {
  const a = hoje().slice(0, 7); const limite = ymAdd(a > S.mes ? a : S.mes, 1);
  const series = {};
  S.d.despesas.filter((d) => d.serieId && d.recorrencia !== 'nenhuma').forEach((d) => {
    if (!series[d.serieId] || d.vencimento > series[d.serieId].vencimento) series[d.serieId] = d;
  });
  for (const s of Object.values(series)) {
    let ym = s.vencimento.slice(0, 7);
    for (;;) {
      ym = ymAdd(ym, s.recorrencia === 'anual' ? 12 : 1);
      if (ym > limite) break;
      const venc = dataMes(ym, s.diaRec || Number(s.vencimento.slice(8)));
      if (S.cfg.ignoradas.includes(`${s.serieId}|${venc}`) || S.d.despesas.some((d) => d.serieId === s.serieId && d.vencimento === venc)) continue;
      await salvar('despesas', { ...s, id: novoId(), vencimento: venc, status: 'pendente', dataPagamento: '' });
    }
  }
}

/* ---------- 5. Entidades (CRUD genérico) ---------- */
const valorPositivo = (v) => (v.valor > 0 ? '' : 'Informe um valor maior que zero.');
const ENT = {
  receitas: {
    nome: (x) => x.descricao, data: (x) => (x.status === 'recebida' ? x.dataRecebida : x.dataPrevista),
    status: ['prevista', 'recebida'], novo: 'Nova receita',
    def: { status: 'prevista', categoria: 'Salário', dataPrevista: hoje() },
    campos: [
      { n: 'descricao', l: 'Descrição', req: 1 }, { n: 'categoria', l: 'Categoria', op: CAT_REC },
      { n: 'valor', l: 'Valor (R$)', t: 'number' }, { n: 'responsavel', l: 'Responsável' },
      { n: 'dataPrevista', l: 'Data prevista', t: 'date', req: 1 }, { n: 'dataRecebida', l: 'Data recebida', t: 'date' },
      { n: 'status', l: 'Status', op: ['prevista', 'recebida'] }, { n: 'obs', l: 'Observações', t: 'textarea' },
    ],
    valida: valorPositivo,
    pos: (v) => { v.dataRecebida = v.status === 'recebida' ? v.dataRecebida || hoje() : ''; },
  },
  despesas: {
    nome: (x) => x.nome, data: (x) => x.vencimento, status: ['pendente', 'paga'], novo: 'Nova despesa',
    def: { status: 'pendente', recorrencia: 'nenhuma', forma: 'Pix', vencimento: hoje(), categoria: 'Outros' },
    campos: [
      { n: 'nome', l: 'Nome', req: 1 }, { n: 'categoria', l: 'Categoria', op: CAT_DESP },
      { n: 'valor', l: 'Valor (R$)', t: 'number' }, { n: 'responsavel', l: 'Responsável' },
      { n: 'vencimento', l: 'Vencimento', t: 'date', req: 1 }, { n: 'dataPagamento', l: 'Data de pagamento', t: 'date' },
      { n: 'forma', l: 'Forma de pagamento (compras no cartão: use Cartões)', op: ['Pix', 'Dinheiro', 'Débito', 'Boleto', 'Transferência'] },
      { n: 'status', l: 'Status', op: ['pendente', 'paga'] },
      { n: 'recorrencia', l: 'Recorrência', op: ['nenhuma', 'mensal', 'anual'] }, { n: 'obs', l: 'Observações', t: 'textarea' },
    ],
    valida: valorPositivo,
    pos: (v) => {
      v.dataPagamento = v.status === 'paga' ? v.dataPagamento || hoje() : '';
      if (v.recorrencia !== 'nenhuma') { v.serieId ||= v.id; v.diaRec ||= Number(v.vencimento.slice(8)); }
    },
  },
  cartoes: {
    nome: (x) => x.nome, novo: 'Novo cartão', def: { fechamento: 10, vencimento: 17 },
    campos: [
      { n: 'nome', l: 'Nome do cartão', req: 1 }, { n: 'instituicao', l: 'Instituição' },
      { n: 'limite', l: 'Limite total (R$)', t: 'number' },
      { n: 'fechamento', l: 'Dia de fechamento', t: 'number', step: 1, min: 1, max: 31 },
      { n: 'vencimento', l: 'Dia de vencimento', t: 'number', step: 1, min: 1, max: 31 },
    ],
    valida: (v) => (!(v.limite > 0) ? 'Informe o limite total.' : [v.fechamento, v.vencimento].some((d) => !Number.isInteger(d) || d < 1 || d > 31) ? 'Os dias devem estar entre 1 e 31.' : ''),
  },
  dividas: {
    nome: (x) => x.descricao, novo: 'Nova dívida', def: { tipo: 'Empréstimo', parcelas: 1, parcelasPagas: 0, vencimento: hoje() },
    campos: [
      { n: 'descricao', l: 'Descrição', req: 1 }, { n: 'tipo', l: 'Tipo', op: ['Pessoal', 'Empréstimo', 'Parcelamento', 'Conta atrasada', 'Cartão'] },
      { n: 'valorOriginal', l: 'Valor original (R$)', t: 'number' }, { n: 'parcelas', l: 'Parcelas', t: 'number', step: 1, min: 1 },
      { n: 'parcelasPagas', l: 'Parcelas pagas', t: 'number', step: 1, min: 0 }, { n: 'vencimento', l: 'Próximo vencimento', t: 'date' },
      { n: 'obs', l: 'Observações', t: 'textarea' },
    ],
    valida: (v) => (!(v.valorOriginal > 0) ? 'Informe o valor original.' : !Number.isInteger(v.parcelas) || v.parcelas < 1 ? 'Informe ao menos 1 parcela.'
      : !Number.isInteger(v.parcelasPagas) || v.parcelasPagas < 0 || v.parcelasPagas > v.parcelas ? 'Parcelas pagas deve ficar entre 0 e o total de parcelas.' : ''),
  },
};
const CAMPOS_COMPRA = [
  { n: 'descricao', l: 'Descrição', req: 1 }, { n: 'categoria', l: 'Categoria', op: CAT_DESP },
  { n: 'valor', l: 'Valor total (R$)', t: 'number' }, { n: 'parcelas', l: 'Parcelas', t: 'number', step: 1, min: 1, max: 48 },
  { n: 'data', l: 'Data da compra', t: 'date', req: 1 },
];

async function salvarEnt(e, item, fd) {
  const c = ENT[e]; const v = { ...item, ...fd };
  const msg = c.valida && c.valida(v); if (msg) throw new Error(msg);
  v.id ||= novoId(); if (c.pos) c.pos(v);
  await salvar(e, v);
  if (e === 'despesas') await gerarRecorrentes();
  toast('Registro salvo');
  if (e === 'despesas') avisarOrcamento(v.categoria);
  render();
}

/* ---------- 6. Interface: feedback e modal ---------- */
function toast(msg, tipo = 'ok') {
  const t = document.createElement('div'); t.className = `toast ${tipo}`; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 4000);
}
async function acao(fn) { try { await fn(); } catch (err) { console.error(err); toast(err.message || 'Erro inesperado.', 'erro'); } }

const campoHtml = (c, v = '') => {
  const id = `f_${c.n}`; let inp;
  if (c.op) {
    inp = `<select name="${c.n}" id="${id}">${c.op.map((o) => `<option ${String(v) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  } else if (c.t === 'textarea') {
    inp = `<textarea name="${c.n}" id="${id}">${esc(v)}</textarea>`;
  } else {
    const num = c.t === 'number' ? `step="${c.step || 0.01}" min="${c.min ?? 0}" ${c.max ? `max="${c.max}"` : ''}` : '';
    inp = `<input name="${c.n}" id="${id}" type="${c.t || 'text'}" value="${esc(v)}" ${num} ${c.req ? 'required' : ''}>`;
  }
  return `<label class="campo ${c.t === 'textarea' ? 'full' : ''}"><span>${c.l}</span>${inp}</label>`;
};
function abrirForm(titulo, campos, valores, aoSalvar) {
  const dlg = $('#modal');
  dlg.innerHTML = `<form class="form"><h2>${esc(titulo)}</h2><div class="grid">${campos.map((c) => campoHtml(c, valores[c.n])).join('')}</div>
    <p class="erro" id="erro"></p><div class="acoes"><button type="button" class="btn ghost" data-a="fechar">Cancelar</button><button class="btn">Salvar</button></div></form>`;
  $('form', dlg).onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(ev.target));
    campos.forEach((c) => { if (c.t === 'number') fd[c.n] = fd[c.n] === '' ? 0 : Number(fd[c.n]); });
    try { await aoSalvar(fd); dlg.close(); } catch (err) { $('#erro').textContent = err.message; }
  };
  dlg.showModal();
}

/* ---------- 7. Telas ---------- */
const kpi = (l, v, cl = '') => `<div class="kpi ${cl}"><span>${l}</span><strong>${brl(v)}</strong></div>`;
const barras = (linhas, max) => {
  max = max || Math.max(1, ...linhas.map((l) => Math.abs(l[1])));
  return linhas.map(([l, v, cl]) => `<div class="barra-l"><span>${esc(l)}</span><div><i class="${cl || ''}" style="width:${Math.min(100, (Math.abs(v) / max) * 100)}%"></i></div><b>${brl(v)}</b></div>`).join('') || '<p class="mini">Sem dados no período.</p>';
};
const tag = (x) => { const s = x.status === 'pendente' && x.vencimento < hoje() ? 'atrasada' : x.status; return `<span class="tag ${s}">${s}</span>`; };
const vazio = (txt, e) => `<div class="vazio">${txt}${e ? `<br><button class="btn" data-a="novo" data-e="${e}">Adicionar</button>` : ''}</div>`;
const alertasHtml = () => orcamentoStatus(S.mes).filter((o) => o.nivel)
  .map((o) => `<div class="aviso n${o.nivel}">${esc(o.categoria)}: ${TXT_NIVEL[o.nivel]} (${o.pct.toFixed(0)}%)</div>`).join('');

function listaHtml(e) {
  const c = ENT[e]; const q = S.busca.toLowerCase();
  const it = S.d[e].filter((x) => c.data(x).slice(0, 7) === S.mes && (!S.filtro || x.status === S.filtro) && (!q || JSON.stringify(x).toLowerCase().includes(q)));
  it.sort((a, b) => (S.ordem === 'valor' ? b.valor - a.valor : S.ordem === 'nome' ? c.nome(a).localeCompare(c.nome(b)) : c.data(a).localeCompare(c.data(b))));
  if (!it.length) return vazio(`Nenhum registro em ${mesNome(S.mes)}.`, e);
  return it.map((x) => `<article class="linha"><div><b>${esc(c.nome(x))}</b>${tag(x)}<small>${esc(x.categoria)} · ${fmtData(c.data(x))}${x.responsavel ? ` · ${esc(x.responsavel)}` : ''}${x.recorrencia && x.recorrencia !== 'nenhuma' ? ` · recorrência ${x.recorrencia}` : ''}</small></div>
    <div class="dir"><b>${brl(x.valor)}</b></div><div class="botoes">
    ${e === 'receitas' && x.status === 'prevista' ? `<button class="ico ok" data-a="receber" data-e="${e}" data-id="${x.id}">Marcar recebida</button>` : ''}
    ${e === 'despesas' && x.status === 'pendente' ? `<button class="ico ok" data-a="pagar" data-e="${e}" data-id="${x.id}">Marcar paga</button>` : ''}
    <button class="ico" data-a="editar" data-e="${e}" data-id="${x.id}">Editar</button>
    <button class="ico" data-a="excluir" data-e="${e}" data-id="${x.id}">Excluir</button></div></article>`).join('')
    + `<p class="total">${it.length} registro(s) · Total ${brl(soma(it.map((x) => x.valor)))}</p>`;
}
const listagem = (e) => `<div class="barra"><input id="busca" type="search" placeholder="Buscar…" value="${esc(S.busca)}" aria-label="Buscar">
  <select id="filtro" aria-label="Filtrar por status"><option value="">Todos</option>${ENT[e].status.map((s) => `<option ${S.filtro === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
  <select id="ordem" aria-label="Ordenar">${[['data', 'Data'], ['valor', 'Valor'], ['nome', 'Nome']].map(([v, l]) => `<option value="${v}" ${S.ordem === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <button class="btn" data-a="novo" data-e="${e}">+ Adicionar</button></div><div id="lista">${listaHtml(e)}</div>`;

const VIEWS = {
  visao() {
    const r = resumo(S.mes);
    const linhas = [['Receitas recebidas', r.recebidas], ['Receitas previstas', r.previstas], ['Despesas pagas no mês', r.pagas], ['Despesas pendentes', r.pend],
      ['Compromissos futuros (faturas e parcelas)', r.futuros], ['Dívidas', r.dividas], ['Reservado', r.reserva], ['Dinheiro livre', r.livre], ['Limite recomendado por dia (gastos variáveis)', r.porDia]];
    return `${alertasHtml()}<section class="hero"><span>Dinheiro disponível para gastar</span><strong class="${r.livre < 0 ? 'neg' : 'pos'}">${brl(r.livre)}</strong>
      <small>Saldo − contas e faturas comprometidas − reserva. Sugestão para gastos variáveis: ${brl(r.porDia)} por dia.</small></section>
      <section class="kpis">${kpi('Saldo disponível', r.caixa, r.caixa < 0 ? 'neg' : '')}${kpi('Receita total do mês', r.receitaTotal)}${kpi('Despesas totais do mês', r.despesasMes)}
      ${kpi('Dinheiro comprometido', r.comprometido)}${kpi('Dinheiro reservado', r.reserva)}${kpi(`Contas a pagar (${r.nContas})`, r.pend)}
      ${kpi('Dívidas pendentes', r.dividas)}${kpi('Faturas de cartões no mês', r.faturasMes)}${kpi('Limite disponível', r.limiteDisp)}</section>
      <section class="painel"><h3>Planejamento de ${mesNome(S.mes)}</h3><dl class="plano">${linhas.map(([l, v]) => `<dt>${l}</dt><dd>${brl(v)}</dd>`).join('')}</dl></section>${graficoLongoPrazo()}`;
  },
  receitas: () => listagem('receitas'),
  despesas: () => listagem('despesas'),
  cartoes() {
    const P = parcelas();
    if (!S.d.cartoes.length) return vazio('Nenhum cartão cadastrado.', 'cartoes');
    return `<div class="barra"><button class="btn" data-a="novo" data-e="cartoes">+ Cartão</button></div>` + S.d.cartoes.map((k) => {
      const i = infoCartao(k, P); const f = faturas(k, P); const pct = Math.min(100, (i.usado / k.limite) * 100);
      const hist = [...S.d.compras.filter((c) => c.cartaoId === k.id).map((c) => ({ q: c.data, h: `<div class="linha slim"><span>${esc(c.descricao)} · ${fmtData(c.data)}<br><small>${c.parcelas}x de ${brl(c.valor / c.parcelas)}${c.cancelada ? ' <span class="tag cancelada">cancelada</span>' : ''}</small></span><b>${brl(c.valor)}</b><span></span>${c.cancelada ? '<span></span>' : `<button class="ico" data-a="cancelarCompra" data-id="${c.id}">Cancelar</button>`}</div>` })),
        ...S.d.pagamentos.filter((p) => p.cartaoId === k.id).map((p) => ({ q: p.data, h: `<div class="linha slim"><span>Pagamento de fatura ${mesNome(p.ref)} · ${fmtData(p.data)}</span><b>${brl(p.valor)}</b><span class="tag paga">paga</span><span></span></div>` }))]
        .sort((a, b) => b.q.localeCompare(a.q));
      return `<article class="painel"><header><div><h3>${esc(k.nome)}</h3><small>${esc(k.instituicao || '')} · fecha dia ${k.fechamento} · vence dia ${k.vencimento}</small></div>
        <div class="botoes"><button class="ico ok" data-a="novaCompra" data-id="${k.id}">+ Compra</button><button class="ico" data-a="editar" data-e="cartoes" data-id="${k.id}">Editar</button><button class="ico" data-a="excluir" data-e="cartoes" data-id="${k.id}">Excluir</button></div></header>
        <div class="barra-prog"><i class="${pct >= 90 ? 'alerta' : ''}" style="width:${pct}%"></i></div>
        <p class="mini">Limite ${brl(k.limite)} · Utilizado ${brl(i.usado)} · Disponível <b>${brl(i.disp)}</b></p>
        <details><summary>Faturas (${f.length})</summary>${f.map((x) => `<div class="linha slim"><span>${mesNome(x.vencMes)}</span><b>${brl(x.total)}</b><span class="tag ${x.aberto ? 'pendente' : 'paga'}">${x.aberto ? `aberto ${brl(x.aberto)}` : 'paga'}</span>${x.aberto ? `<button class="ico ok" data-a="pagarfatura" data-id="${k.id}" data-ref="${x.vencMes}">Pagar</button>` : '<span></span>'}</div>`).join('') || '<p class="mini">Sem faturas.</p>'}</details>
        <details><summary>Compras e histórico (${hist.length})</summary>${hist.map((x) => x.h).join('') || '<p class="mini">Sem transações.</p>'}</details></article>`;
    }).join('');
  },
  contas() {
    const P = parcelas();
    const it = [...S.d.despesas.filter((d) => d.status === 'pendente').map((d) => ({ q: d.vencimento, n: d.nome, s: d.categoria, v: d.valor, b: `<button class="ico ok" data-a="pagar" data-e="despesas" data-id="${d.id}">Marcar paga</button>` })),
      ...S.d.cartoes.flatMap((k) => faturas(k, P).filter((f) => f.aberto > 0).map((f) => ({ q: dataMes(f.vencMes, k.vencimento), n: `Fatura ${k.nome}`, s: `Cartão · ${mesNome(f.vencMes)}`, v: f.aberto, b: `<button class="ico ok" data-a="pagarfatura" data-id="${k.id}" data-ref="${f.vencMes}">Pagar fatura</button>` })))]
      .sort((a, b) => a.q.localeCompare(b.q));
    if (!it.length) return vazio('Nenhuma conta em aberto.');
    return it.map((x) => `<article class="linha"><div><b>${esc(x.n)}</b>${x.q < hoje() ? '<span class="tag atrasada">atrasada</span>' : ''}<small>${esc(x.s)} · vence ${fmtData(x.q)}</small></div><div class="dir"><b>${brl(x.v)}</b></div><div class="botoes">${x.b}</div></article>`).join('')
      + `<p class="total">Total em aberto ${brl(soma(it.map((x) => x.v)))}</p>`;
  },
  dividas() {
    const bt = '<div class="barra"><button class="btn" data-a="novo" data-e="dividas">+ Dívida</button></div>';
    if (!S.d.dividas.length) return vazio('Nenhuma dívida cadastrada.', 'dividas');
    return bt + S.d.dividas.map((d) => {
      const sit = sitDivida(d); const pct = (d.parcelasPagas / d.parcelas) * 100;
      return `<article class="painel"><header><div><h3>${esc(d.descricao)} <span class="tag ${sit === 'em dia' ? '' : sit}">${sit}</span></h3><small>${esc(d.tipo)} · próximo vencimento ${fmtData(d.vencimento)}</small></div>
        <div class="botoes">${sit !== 'quitada' ? `<button class="ico ok" data-a="pagarParcela" data-id="${d.id}">Pagar parcela</button>` : ''}<button class="ico" data-a="editar" data-e="dividas" data-id="${d.id}">Editar</button><button class="ico" data-a="excluir" data-e="dividas" data-id="${d.id}">Excluir</button></div></header>
        <div class="barra-prog"><i style="width:${pct}%"></i></div>
        <p class="mini">Original ${brl(d.valorOriginal)} · Restante <b>${brl(restante(d))}</b> · Pagas ${d.parcelasPagas}/${d.parcelas} · Restam ${d.parcelas - d.parcelasPagas} de ${brl(d.valorOriginal / d.parcelas)}</p></article>`;
    }).join('');
  },
  orcamento() {
    const st = orcamentoStatus(S.mes);
    return `${alertasHtml()}<p class="mini">Gastos de ${mesNome(S.mes)}: despesas e parcelas de cartão com vencimento no mês.</p>` + CAT_DESP.map((c) => {
      const o = st.find((x) => x.categoria === c);
      if (!o) return `<article class="painel slim"><span>${c}<br><small>Sem limite definido</small></span><button class="ico" data-a="limite" data-cat="${c}">Definir limite</button></article>`;
      return `<article class="painel"><header><h3>${c}</h3><button class="ico" data-a="limite" data-cat="${c}">Alterar</button></header>
        <div class="barra-prog"><i class="n${o.nivel}" style="width:${Math.min(100, o.pct)}%"></i></div>
        <p class="mini">Limite ${brl(o.limite)} · Gasto ${brl(o.gasto)} · Restante ${brl(o.resta)} · ${o.pct.toFixed(0)}% utilizado</p></article>`;
    }).join('');
  },
  relatorios() {
    const ano = S.mes.slice(0, 4); const r = resumo(S.mes); const P = parcelas();
    const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${pad(i + 1)}`); const R = meses.map((m) => [m, resumo(m)]);
    const agrupa = (lista, chave) => { const g = {}; lista.forEach((x) => { const k = x.responsavel || 'Não informado'; g[k] = (g[k] || 0) + x[chave]; }); return Object.entries(g); };
    const cat = {}; [...r.dMes, ...r.parcMes].forEach((x) => { cat[x.categoria] = (cat[x.categoria] || 0) + x.valor; });
    const recMes = S.d.receitas.filter((x) => x.status === 'recebida' && x.dataRecebida.slice(0, 7) === S.mes);
    const max = Math.max(1, ...R.flatMap(([, x]) => [x.recebidas, x.despesasMes]));
    const sec = (t, h) => `<section class="painel"><h3>${t}</h3>${h}</section>`;
    return graficoLongoPrazo() + sec(`Mensal · ${mesNome(S.mes)}`, barras([['Receitas', r.recebidas, 'pos'], ['Despesas', r.despesasMes, 'neg'], ['Saldo do mês', r.recebidas - r.despesasMes, r.recebidas - r.despesasMes < 0 ? 'neg' : 'pos']]))
      + sec('Por categoria', barras(Object.entries(cat).sort((a, b) => b[1] - a[1])))
      + sec('Por responsável · receitas recebidas', barras(agrupa(recMes, 'valor').map(([l, v]) => [l, v, 'pos'])))
      + sec('Por responsável · despesas', barras(agrupa(r.dMes, 'valor')))
      + sec('Por cartão (faturas do mês)', barras(S.d.cartoes.map((k) => [k.nome, soma(P.filter((p) => p.cartaoId === k.id && p.vencMes === S.mes).map((p) => p.valor))])))
      + sec(`Anual ${ano} · receitas versus despesas`, barras(R.flatMap(([m, x]) => [[`${mesCurto(m)} receitas`, x.recebidas, 'pos'], [`${mesCurto(m)} despesas`, x.despesasMes, 'neg']]), max)
        + `<p class="total">Ano: receitas ${brl(soma(R.map(([, x]) => x.recebidas)))} · despesas ${brl(soma(R.map(([, x]) => x.despesasMes)))}</p>`)
      + sec(`Evolução do saldo em ${ano}`, barras(R.map(([m, x]) => [mesCurto(m), x.caixa, x.caixa < 0 ? 'neg' : 'pos'])))
      + sec('Histórico de dívidas (valor restante)', barras(S.d.dividas.map((d) => [d.descricao, restante(d)]), Math.max(1, ...S.d.dividas.map((d) => d.valorOriginal))));
  },
  config() {
    return `<section class="painel"><h3>Reserva mensal</h3><p class="mini">Valor que você quer guardar todo mês. Ele é descontado do dinheiro livre.</p>
      <div class="barra"><input id="reserva" type="number" step="0.01" min="0" value="${S.cfg.reservaMensal}" aria-label="Reserva mensal"><button class="btn" data-a="reserva">Salvar reserva</button></div></section>
      <section class="painel"><h3>Backup</h3><p class="mini">Seus dados ficam salvos neste navegador (IndexedDB). Exporte backups com frequência.</p>
      <div class="barra"><button class="btn" data-a="exportar">Exportar JSON</button><label class="btn ghost">Importar JSON<input id="arquivo" type="file" accept="application/json,.json" hidden></label></div></section>
      <section class="painel"><h3>Servidor</h3><p class="mini" id="srv">Verificando…</p><p class="mini">O servidor guarda uma cópia para a futura sincronização entre dispositivos.</p>
      <div class="barra"><button class="btn ghost" data-a="enviar">Enviar cópia ao servidor</button><button class="btn ghost" data-a="baixar">Restaurar do servidor</button></div></section>
      <section class="painel"><h3>Modo demonstração</h3><p class="mini">Adiciona registros de exemplo marcados como demonstrativos. Ao desativar, só eles são removidos.</p>
      <button class="btn ghost" data-a="demo">${S.cfg.demo ? 'Desativar demonstração' : 'Ativar demonstração'}</button></section>`;
  },
};
/* Gráfico de longo prazo. Meses passados usam o que foi registrado; meses futuros projetam
   receitas previstas menos despesas e parcelas já cadastradas (nada é estimado além disso). */
function serieLongoPrazo(n, futuros = 6) {
  const atual = hoje().slice(0, 7); const ini = ymAdd(atual, -(n - 1));
  const pts = []; let saldo = 0;
  for (let i = 0; i < n + futuros; i++) {
    const ym = ymAdd(ini, i); const r = resumo(ym); const proj = ym > atual;
    if (proj) saldo += r.previstas - r.despesasMes; else saldo = r.caixa;
    pts.push({ ym, proj, rec: proj ? r.previstas : r.recebidas, desp: r.despesasMes, saldo });
  }
  return pts;
}
function graficoLongoPrazo() {
  const n = S.faixa; const P = serieLongoPrazo(n);
  const cab = `<header><div><h3>Evolução de longo prazo</h3><small>Saldo acumulado e projeção dos próximos 6 meses</small></div><div class="seg" role="group" aria-label="Período">${[[6, '6m'], [12, '1a'], [24, '2a'], [36, '3a']].map(([m, l]) => `<button class="ico ${m === n ? 'sel' : ''}" data-a="faixa" data-n="${m}" aria-pressed="${m === n}">${l}</button>`).join('')}</div></header>`;
  if (P.every((p) => !p.rec && !p.desp && !p.saldo)) return `<section class="painel grafico">${cab}${vazio('Cadastre receitas e despesas para ver a evolução.')}</section>`;
  const W = 640, H = 260, L = 50, R = 12, T = 14, B = 30, w = W - L - R, h = H - T - B;
  const vals = P.flatMap((p) => [p.saldo, p.rec, p.desp, 0]); const min = Math.min(...vals); const max = Math.max(...vals);
  const x = (i) => L + (i * w) / (P.length - 1);
  const y = (v) => T + h - ((v - min) / (max - min || 1)) * h;
  const f = (v) => v.toFixed(1);
  const curto = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1).replace('.', ',')} mil` : v.toFixed(0));
  const trecho = (k, a, b) => P.slice(a, b).map((p, i) => `${i ? 'L' : 'M'}${f(x(a + i))},${f(y(p[k]))}`).join('');
  // Parte real (0..n-1) em linha cheia; projeção (n-1..fim) tracejada, ligada ao último mês real.
  const serie = (k, cl) => `<path class="${cl}" d="${trecho(k, 0, n)}"/><path class="${cl} proj" d="${trecho(k, n - 1, P.length)}"/>`;
  const area = `<path d="${trecho('saldo', 0, n)}L${f(x(n - 1))},${f(y(0))}L${f(x(0))},${f(y(0))}Z" fill="url(#gArea)"/>`;
  const grade = [max, (max + min) / 2, min].map((v) => `<line class="g-grade" x1="${L}" x2="${W - R}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="g-txt" x="${L - 8}" y="${f(y(v) + 3)}" text-anchor="end">${curto(v)}</text>`).join('');
  const zero = min < 0 && max > 0 ? `<line class="g-zero" x1="${L}" x2="${W - R}" y1="${f(y(0))}" y2="${f(y(0))}"/>` : '';
  const passo = Math.ceil(P.length / 8);
  const eixo = P.map((p, i) => (i % passo ? '' : `<text class="g-txt" x="${f(x(i))}" y="${H - 8}" text-anchor="middle">${mesCurto(p.ym).replace('.', '')}${i === 0 || p.ym.endsWith('-01') ? ` ${p.ym.slice(2, 4)}` : ''}</text>`)).join('');
  const pontos = P.map((p, i) => `<circle class="g-pt ${i === n - 1 ? 'hoje' : ''}" cx="${f(x(i))}" cy="${f(y(p.saldo))}" r="${i === n - 1 ? 4 : 8}"><title>${mesNome(p.ym)}${p.proj ? ' (projeção)' : ''}\nSaldo: ${brl(p.saldo)}\nReceitas: ${brl(p.rec)}\nDespesas: ${brl(p.desp)}</title></circle>`).join('');
  const media = soma(P.slice(0, n).map((p) => p.rec - p.desp)) / n;
  return `<section class="painel grafico">${cab}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do saldo, das receitas e das despesas nos últimos ${n} meses, com projeção de 6 meses">
    <defs><linearGradient id="gArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6fd0a4" stop-opacity=".28"/><stop offset="1" stop-color="#6fd0a4" stop-opacity="0"/></linearGradient></defs>
    ${grade}${zero}${area}${serie('rec', 'g-r')}${serie('desp', 'g-d')}${serie('saldo', 'g-s')}
    <line class="g-hoje" x1="${f(x(n - 1))}" x2="${f(x(n - 1))}" y1="${T}" y2="${T + h}"/><text class="g-txt" x="${f(x(n - 1))}" y="${T - 3}" text-anchor="middle">hoje</text>${eixo}${pontos}</svg>
    <div class="legenda"><span class="l-s">Saldo</span><span class="l-r">Receitas</span><span class="l-d">Despesas</span><span>Tracejado: projeção</span></div>
    <dl class="plano g-stats"><dt>Saldo hoje</dt><dd>${brl(P[n - 1].saldo)}</dd><dt>Saldo projetado em 6 meses</dt><dd>${brl(P[P.length - 1].saldo)}</dd><dt>Média mensal (receitas − despesas)</dt><dd class="${media < 0 ? 'neg' : 'pos'}">${brl(media)}</dd></dl>
    <p class="mini">A projeção usa só receitas previstas, despesas e parcelas de cartão já cadastradas.</p></section>`;
}

const TITULOS = { visao: 'Visão geral', receitas: 'Receitas', despesas: 'Despesas', cartoes: 'Cartões', contas: 'Contas a pagar', dividas: 'Dívidas', orcamento: 'Orçamento', relatorios: 'Relatórios', config: 'Configurações' };

function render() {
  document.querySelectorAll('.menu button').forEach((b) => b.classList.toggle('ativo', b.dataset.v === S.view));
  $('#titulo').textContent = TITULOS[S.view];
  $('#view').innerHTML = VIEWS[S.view]();
  [...$('#view').children].forEach((el, i) => el.style.setProperty('--i', Math.min(i, 10))); // escalonamento da entrada
  if (S.view === 'config') api('/health').then(() => { const el = $('#srv'); if (el) el.textContent = 'Servidor conectado.'; }, () => { const el = $('#srv'); if (el) el.textContent = 'Servidor offline. O app continua funcionando localmente.'; });
}

/* ---------- 8. Backup, servidor e demonstração ---------- */
const montarSnapshot = () => ({ app: 'controle-de-financas', versao: 1, exportadoEm: new Date().toISOString(), config: S.cfg, dados: S.d });
function exportar(sufixo = 'backup') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(montarSnapshot(), null, 2)], { type: 'application/json' }));
  a.download = `controle-de-financas-${sufixo}-${hoje()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function validarSnapshot(s) {
  if (!s || s.app !== 'controle-de-financas' || !s.dados || typeof s.dados !== 'object') return 'Arquivo inválido: não é um backup do Controle de Finanças.';
  for (const k of STORES) {
    const l = s.dados[k];
    if (!Array.isArray(l) || l.some((i) => !i || typeof i.id !== 'string' || ('valor' in i && !Number.isFinite(Number(i.valor))))) return `Backup inválido: a coleção "${k}" está ausente ou corrompida.`;
  }
  return '';
}
async function aplicarSnapshot(s) {
  const erro = validarSnapshot(s); if (erro) throw new Error(erro);
  const total = Object.values(s.dados).reduce((t, l) => t + l.length, 0);
  if (!confirm(`Importar ${total} registro(s)? Isso SUBSTITUI os dados atuais deste navegador. Um backup dos dados atuais será baixado antes.`)) return;
  exportar('antes-da-importacao');
  for (const k of STORES) { await tx(k, 'readwrite', (o) => o.clear()); for (const i of s.dados[k]) await dbPut(k, i); }
  S.cfg = { ...S.cfg, ...(s.config || {}), chave: 'geral' }; await salvarCfg(); await carregar();
  toast('Dados importados'); render();
}
async function api(rota, opcoes) {
  let r;
  try { r = await fetch(API + rota, { headers: { 'Content-Type': 'application/json' }, ...opcoes }); } catch { throw new Error('Servidor indisponível. Inicie o backend com "npm start".'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'Falha na comunicação com o servidor.');
  return j;
}
async function alternarDemo() {
  if (S.cfg.demo) {
    if (!confirm('Desativar a demonstração? Somente os registros demonstrativos serão removidos.')) return;
    for (const s of STORES) for (const x of S.d[s].filter((i) => i.demo)) await remover(s, x.id);
    S.cfg.demo = false; await salvarCfg(); toast('Demonstração desativada'); return render();
  }
  if (!confirm('Ativar o modo de demonstração? Serão adicionados registros de exemplo.')) return;
  const m = S.mes; const k = novoId();
  const itens = {
    receitas: [{ descricao: 'Salário', categoria: 'Salário', valor: 4500, dataPrevista: dataMes(m, 5), dataRecebida: dataMes(m, 5), responsavel: 'Titular', status: 'recebida' },
      { descricao: 'Trabalho extra', categoria: 'Trabalhos extras', valor: 600, dataPrevista: dataMes(m, 25), dataRecebida: '', responsavel: 'Titular', status: 'prevista' }],
    despesas: [{ nome: 'Aluguel', categoria: 'Aluguel', valor: 1200, vencimento: dataMes(m, 5), dataPagamento: dataMes(m, 5), forma: 'Pix', responsavel: 'Titular', status: 'paga', recorrencia: 'nenhuma' },
      { nome: 'Energia', categoria: 'Energia', valor: 180, vencimento: dataMes(m, 20), dataPagamento: '', forma: 'Boleto', responsavel: 'Titular', status: 'pendente', recorrencia: 'nenhuma' },
      { nome: 'Feira', categoria: 'Feira', valor: 520, vencimento: dataMes(m, 12), dataPagamento: dataMes(m, 12), forma: 'Pix', responsavel: 'Cônjuge', status: 'paga', recorrencia: 'nenhuma' }],
    cartoes: [{ id: k, nome: 'Cartão Demo', instituicao: 'Banco Demo', limite: 3000, fechamento: 10, vencimento: 17 }],
    compras: [{ cartaoId: k, descricao: 'Notebook', categoria: 'Compras', valor: 1200, parcelas: 4, data: dataMes(m, 3), cancelada: false }],
    dividas: [{ tipo: 'Empréstimo', descricao: 'Empréstimo pessoal', valorOriginal: 2000, parcelas: 10, parcelasPagas: 3, vencimento: dataMes(m, 20) }],
    orcamentos: S.d.orcamentos.some((o) => o.categoria === 'Feira') ? [] : [{ id: 'Feira', categoria: 'Feira', limite: 600 }],
  };
  for (const [s, lista] of Object.entries(itens)) for (const x of lista) await salvar(s, { id: novoId(), ...x, demo: true });
  S.cfg.demo = true; await salvarCfg(); toast('Demonstração ativada'); render();
}

/* ---------- 9. Ações da interface ---------- */
const cartaoPorId = (id) => S.d.cartoes.find((k) => k.id === id);
const AC = {
  nav(e, id, b) { S.view = b.dataset.v; S.busca = ''; S.filtro = ''; render(); scrollTo(0, 0); },
  fechar() { $('#modal').close(); },
  novo(e) { abrirForm(ENT[e].novo, ENT[e].campos, ENT[e].def || {}, (fd) => salvarEnt(e, {}, fd)); },
  editar(e, id) { const x = S.d[e].find((i) => i.id === id); abrirForm('Editar registro', ENT[e].campos, x, (fd) => salvarEnt(e, x, fd)); },
  async excluir(e, id) {
    const x = S.d[e].find((i) => i.id === id);
    if (e === 'cartoes' && S.d.compras.some((c) => c.cartaoId === id)) throw new Error('Este cartão tem compras registradas. Mantenha-o para preservar o histórico.');
    if (!confirm(`Excluir "${ENT[e].nome(x)}"? Esta ação não pode ser desfeita.`)) return;
    if (e === 'despesas' && x.serieId) { S.cfg.ignoradas.push(`${x.serieId}|${x.vencimento}`); await salvarCfg(); } // evita recriar a ocorrência excluída
    await remover(e, id); toast('Registro excluído'); render();
  },
  async receber(e, id) { const x = S.d.receitas.find((i) => i.id === id); await salvar('receitas', { ...x, status: 'recebida', dataRecebida: hoje() }); toast('Receita recebida'); render(); },
  async pagar(e, id) { const x = S.d.despesas.find((i) => i.id === id); await salvar('despesas', { ...x, status: 'paga', dataPagamento: hoje() }); toast('Conta paga'); render(); },
  novaCompra(e, id) {
    const k = cartaoPorId(id);
    abrirForm(`Nova compra · ${k.nome}`, CAMPOS_COMPRA, { categoria: 'Compras', parcelas: 1, data: hoje() }, async (fd) => {
      if (!(fd.valor > 0)) throw new Error('Informe um valor maior que zero.');
      if (!Number.isInteger(fd.parcelas) || fd.parcelas < 1 || fd.parcelas > 48) throw new Error('Parcelas devem ficar entre 1 e 48.');
      const disp = infoCartao(k).disp;
      if (fd.valor > disp) throw new Error(`Limite insuficiente. Disponível: ${brl(disp)}.`);
      await salvar('compras', { ...fd, id: novoId(), cartaoId: id, cancelada: false });
      toast('Compra registrada'); avisarOrcamento(fd.categoria); render();
    });
  },
  async cancelarCompra(e, id) {
    const c = S.d.compras.find((x) => x.id === id);
    if (!confirm(`Cancelar a compra "${c.descricao}"? O limite e as faturas serão recalculados e o registro fica no histórico.`)) return;
    await salvar('compras', { ...c, cancelada: true, canceladaEm: hoje() }); toast('Compra cancelada'); render();
  },
  async pagarfatura(e, id, b) {
    const k = cartaoPorId(id); const f = faturas(k, parcelas()).find((x) => x.vencMes === b.dataset.ref);
    if (!f || !f.aberto) throw new Error('Esta fatura não tem saldo em aberto.');
    if (!confirm(`Pagar ${brl(f.aberto)} da fatura ${k.nome} (${mesNome(f.vencMes)})?\nIsso registra uma saída de caixa e reduz a dívida do cartão, sem contar a compra de novo como despesa.`)) return;
    await salvar('pagamentos', { id: novoId(), cartaoId: id, ref: f.vencMes, valor: f.aberto, data: hoje() }); toast('Fatura paga'); render();
  },
  async pagarParcela(e, id) {
    const d = S.d.dividas.find((x) => x.id === id); const valor = Math.round((d.valorOriginal / d.parcelas) * 100) / 100;
    if (!confirm(`Registrar o pagamento de ${brl(valor)} da dívida "${d.descricao}"? Será criada uma despesa paga.`)) return;
    const dia = Number((d.vencimento || hoje()).slice(8));
    await salvar('dividas', { ...d, parcelasPagas: d.parcelasPagas + 1, vencimento: dataMes(ymAdd((d.vencimento || hoje()).slice(0, 7), 1), dia) });
    await salvar('despesas', { id: novoId(), nome: `Dívida: ${d.descricao}`, categoria: 'Outros', valor, vencimento: hoje(), dataPagamento: hoje(), forma: 'Pix', responsavel: '', status: 'paga', recorrencia: 'nenhuma', obs: 'Parcela de dívida', dividaId: d.id });
    toast('Parcela registrada'); render();
  },
  limite(e, id, b) {
    const cat = b.dataset.cat; const o = S.d.orcamentos.find((x) => x.categoria === cat);
    abrirForm(`Limite mensal · ${cat}`, [{ n: 'limite', l: 'Limite mensal (R$). Use 0 para remover.', t: 'number' }], { limite: o ? o.limite : '' }, async (fd) => {
      if (fd.limite > 0) await salvar('orcamentos', { id: cat, categoria: cat, limite: fd.limite });
      else if (o) await remover('orcamentos', cat);
      toast('Orçamento atualizado'); render();
    });
  },
  async reserva() {
    const v = Number($('#reserva').value);
    if (!(v >= 0)) throw new Error('Informe um valor válido.');
    S.cfg.reservaMensal = v; await salvarCfg(); toast('Reserva salva'); render();
  },
  exportar() { exportar(); toast('Backup exportado'); },
  async enviar() { const r = await api('/sync', { method: 'PUT', body: JSON.stringify(montarSnapshot()) }); toast(`Cópia enviada (${new Date(r.atualizadoEm).toLocaleString('pt-BR')})`); },
  async baixar() { const s = await api('/sync'); if (!s.dados) throw new Error('O servidor ainda não tem nenhuma cópia.'); await aplicarSnapshot(s); },
  faixa(e, id, b) { S.faixa = Number(b.dataset.n); render(); },
  demo: alternarDemo,
};

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]'); if (!b || !AC[b.dataset.a]) return;
  acao(() => AC[b.dataset.a](b.dataset.e, b.dataset.id, b));
});
// Busca, filtro e ordenação atualizam só a lista, mantendo o foco no campo.
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!['busca', 'filtro', 'ordem'].includes(t.id)) return;
  S[t.id] = t.value; $('#lista').innerHTML = listaHtml(S.view);
});
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'arquivo' || !ev.target.files[0]) return;
  const arq = ev.target.files[0]; ev.target.value = '';
  acao(async () => { let s; try { s = JSON.parse(await arq.text()); } catch { throw new Error('O arquivo não é um JSON válido.'); } await aplicarSnapshot(s); });
});
$('#mes').addEventListener('change', (ev) => { if (!ev.target.value) return; S.mes = ev.target.value; acao(async () => { await gerarRecorrentes(); render(); }); });

/* ---------- 10. Microinterações ---------- */
// Inclinação 3D e brilho que seguem o ponteiro nos indicadores; ondulação nos botões.
const reduzMovimento = matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('pointermove', (ev) => {
  const c = ev.target.closest('.kpi,.hero'); if (!c || reduzMovimento.matches || ev.pointerType === 'touch') return;
  const r = c.getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width; const y = (ev.clientY - r.top) / r.height;
  c.style.setProperty('--rx', `${((0.5 - y) * 8).toFixed(2)}deg`); c.style.setProperty('--ry', `${((x - 0.5) * 8).toFixed(2)}deg`);
  c.style.setProperty('--mx', `${x * 100}%`); c.style.setProperty('--my', `${y * 100}%`);
});
document.addEventListener('pointerout', (ev) => {
  const c = ev.target.closest('.kpi,.hero');
  if (c && !c.contains(ev.relatedTarget)) { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); }
});
document.addEventListener('pointerdown', (ev) => {
  const b = ev.target.closest('.btn,.ico'); if (!b || reduzMovimento.matches) return;
  const r = b.getBoundingClientRect(); const d = Math.max(r.width, r.height) * 2; const o = document.createElement('span');
  o.className = 'onda'; o.style.cssText = `width:${d}px;height:${d}px;left:${ev.clientX - r.left - d / 2}px;top:${ev.clientY - r.top - d / 2}px`;
  b.append(o); o.addEventListener('animationend', () => o.remove());
});

/* ---------- 11. Inicialização ---------- */
(async () => {
  try {
    await abrirBanco(); await carregar();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); // pede ao navegador para não apagar os dados
    $('#mes').value = S.mes; await gerarRecorrentes(); render();
  } catch (err) {
    console.error(err);
    $('#view').innerHTML = vazio(`Não foi possível iniciar o banco local: ${esc(err.message)}`);
  }
})();
