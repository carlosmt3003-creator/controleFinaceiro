/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   app.js — Núcleo: utilitários, cálculos financeiros, componentes de
   interface, navegação e inicialização do sistema.
   ========================================================================= */
'use strict';

/* ============================== CONSTANTES ============================== */

const CATEGORIAS_DESPESA = [
  { id: 'supermercado',  nome: 'Supermercado',   icone: '🛒', essencial: true },
  { id: 'padaria',       nome: 'Padaria',        icone: '🥖', essencial: true },
  { id: 'acougue',       nome: 'Açougue',        icone: '🥩', essencial: true },
  { id: 'farmacia',      nome: 'Farmácia',       icone: '💊', essencial: true },
  { id: 'combustivel',   nome: 'Combustível',    icone: '⛽', essencial: true },
  { id: 'agua',          nome: 'Água',           icone: '💧', essencial: true },
  { id: 'energia',       nome: 'Energia',        icone: '⚡', essencial: true },
  { id: 'internet',      nome: 'Internet',       icone: '🌐', essencial: true },
  { id: 'moradia',       nome: 'Moradia',        icone: '🏠', essencial: true },
  { id: 'transporte',    nome: 'Transporte',     icone: '🚌', essencial: true },
  { id: 'lazer',         nome: 'Lazer',          icone: '🎮', essencial: false },
  { id: 'compras_online',nome: 'Compras online', icone: '📦', essencial: false },
  { id: 'assinaturas',   nome: 'Assinaturas',    icone: '📺', essencial: false },
  { id: 'outros',        nome: 'Outros',         icone: '🧾', essencial: false }
];

const CATEGORIAS_RECEITA = [
  { id: 'salario',    nome: 'Salário',     icone: '💼' },
  { id: 'renda_extra',nome: 'Renda extra', icone: '✨' },
  { id: 'servicos',   nome: 'Serviços',    icone: '🛠️' },
  { id: 'beneficios', nome: 'Benefícios',  icone: '🎁' },
  { id: 'outras',     nome: 'Outras entradas', icone: '➕' }
];

const FORMAS_PAGAMENTO = [
  { id: 'pix',          nome: 'Pix' },
  { id: 'dinheiro',     nome: 'Dinheiro' },
  { id: 'debito',       nome: 'Débito' },
  { id: 'credito',      nome: 'Cartão de crédito' },
  { id: 'boleto',       nome: 'Boleto' },
  { id: 'transferencia',nome: 'Transferência' }
];

const TIPOS_DESPESA = [
  { id: 'variavel',  nome: 'Variável' },
  { id: 'fixa',      nome: 'Fixa' },
  { id: 'parcelada', nome: 'Parcelada' },
  { id: 'unica',     nome: 'Avulsa' }
];

const RECORRENCIAS = [
  { id: 'unica',  nome: 'Não se repete' },
  { id: 'mensal', nome: 'Mensal' },
  { id: 'semanal',nome: 'Semanal' },
  { id: 'anual',  nome: 'Anual' }
];

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const Cat = {
  despesa: CATEGORIAS_DESPESA,
  receita: CATEGORIAS_RECEITA,
  nomeD: (id) => (CATEGORIAS_DESPESA.find((c) => c.id === id) || { nome: 'Outros' }).nome,
  iconeD: (id) => (CATEGORIAS_DESPESA.find((c) => c.id === id) || { icone: '🧾' }).icone,
  essencialD: (id) => (CATEGORIAS_DESPESA.find((c) => c.id === id) || { essencial: false }).essencial,
  nomeR: (id) => (CATEGORIAS_RECEITA.find((c) => c.id === id) || { nome: 'Outras entradas' }).nome,
  nomePag: (id) => (FORMAS_PAGAMENTO.find((f) => f.id === id) || { nome: '—' }).nome
};

/* ============================== UTILITÁRIOS ============================= */

const U = {
  esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },

  fmt(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  },

  fmtCurto(v) {
    const n = Number(v) || 0;
    const abs = Math.abs(n);
    if (abs >= 1000000) return 'R$ ' + (n / 1000000).toFixed(1).replace('.', ',') + ' mi';
    if (abs >= 1000) return 'R$ ' + (n / 1000).toFixed(1).replace('.', ',') + ' mil';
    return U.fmt(n);
  },

  numero(valor) {
    if (typeof valor === 'number') return valor;
    if (valor == null) return 0;
    let s = String(valor).trim().replace(/R\$\s?/gi, '').replace(/\s/g, '');
    if (!s) return 0;
    if (s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  },

  pct(parte, total) {
    if (!total) return 0;
    return (parte / total) * 100;
  },

  hojeISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  mesAtual() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  },

  absMes(mes) {
    const [a, m] = String(mes).split('-').map(Number);
    return a * 12 + (m - 1);
  },

  mesDeAbs(abs) {
    const a = Math.floor(abs / 12);
    const m = abs % 12;
    return `${a}-${String(m + 1).padStart(2, '0')}`;
  },

  addMeses(mes, n) {
    return U.mesDeAbs(U.absMes(mes) + n);
  },

  mesDaData(data) {
    return String(data || '').slice(0, 7);
  },

  mesLabel(mes, longo) {
    const [a, m] = String(mes).split('-').map(Number);
    if (!a || !m) return '—';
    return longo ? `${MESES[m - 1]} de ${a}` : `${MESES_CURTOS[m - 1]}/${a}`;
  },

  mesLabelCurto(mes) {
    const [, m] = String(mes).split('-').map(Number);
    return MESES_CURTOS[m - 1];
  },

  fmtData(data) {
    if (!data) return '—';
    const [a, m, d] = String(data).slice(0, 10).split('-');
    if (!a || !m || !d) return '—';
    return `${d}/${m}/${a}`;
  },

  fmtDataHora(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  },

  diasAte(data) {
    const alvo = new Date(String(data).slice(0, 10) + 'T12:00:00');
    const hoje = new Date();
    hoje.setHours(12, 0, 0, 0);
    return Math.round((alvo - hoje) / 86400000);
  },

  vencimentoNoMes(mes, dia) {
    const [a, m] = String(mes).split('-').map(Number);
    const ultimo = new Date(a, m, 0).getDate();
    return `${mes}-${String(Math.min(Number(dia) || 1, ultimo)).padStart(2, '0')}`;
  },

  diasNoMes(mes) {
    const [a, m] = String(mes).split('-').map(Number);
    return new Date(a, m, 0).getDate();
  },

  plural(n, sing, plur) {
    return `${n} ${n === 1 ? sing : plur}`;
  },

  slug(txt) {
    return String(txt).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  },

  /* Retorna o intervalo [início, fim] de um período nomeado. */
  intervalo(tipo, referencia) {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (tipo === 'dia') {
      return { inicio: U.hojeISO(), fim: U.hojeISO() };
    }
    if (tipo === 'semana') {
      const dia = hoje.getDay();
      const seg = new Date(hoje);
      seg.setDate(hoje.getDate() - ((dia + 6) % 7));
      const dom = new Date(seg);
      dom.setDate(seg.getDate() + 6);
      return { inicio: iso(seg), fim: iso(dom) };
    }
    if (tipo === 'mes') {
      const mes = referencia || U.mesAtual();
      return { inicio: `${mes}-01`, fim: `${mes}-${String(U.diasNoMes(mes)).padStart(2, '0')}`, mes };
    }
    if (tipo === 'ano') {
      const ano = (referencia || U.mesAtual()).slice(0, 4);
      return { inicio: `${ano}-01-01`, fim: `${ano}-12-31` };
    }
    if (tipo === 'personalizado') {
      return { inicio: referencia.inicio, fim: referencia.fim };
    }
    return { inicio: '1900-01-01', fim: '2999-12-31' };
  }
};

/* ========================= CÁLCULOS FINANCEIROS ========================= */

const Fin = {
  cartao(id) {
    return App.state.cartoes.find((c) => c.id === id) || null;
  },

  /* Mês em que a compra entra na fatura (competência do cartão). */
  mesCompra(despesa) {
    const data = despesa.data || U.hojeISO();
    const [a, m, d] = data.split('-').map(Number);
    let abs = a * 12 + (m - 1);
    if (despesa.formaPagamento === 'credito') {
      const cartao = Fin.cartao(despesa.cartaoId);
      const fechamento = cartao && cartao.fechamento ? Number(cartao.fechamento) : null;
      if (fechamento && d > fechamento) abs += 1;
    }
    return U.mesDeAbs(abs);
  },

  /* Divisão da despesa em parcelas mensais. */
  parcelas(despesa) {
    const credito = despesa.formaPagamento === 'credito';
    const total = credito ? Math.max(1, Math.min(60, parseInt(despesa.parcelas, 10) || 1)) : 1;
    const valor = Number(despesa.valor) || 0;
    const base = Math.round((valor / total) * 100) / 100;
    const inicio = U.absMes(Fin.mesCompra(despesa));
    const lista = [];
    let acumulado = 0;
    for (let i = 0; i < total; i++) {
      let v = base;
      if (i === total - 1) v = Math.round((valor - acumulado) * 100) / 100;
      acumulado = Math.round((acumulado + v) * 100) / 100;
      lista.push({ mes: U.mesDeAbs(inicio + i), valor: v, numero: i + 1, total });
    }
    return lista;
  },

  /* Parcelas registradas em um mês (todas as despesas). */
  despesasMes(mes) {
    const saida = [];
    App.state.despesas.forEach((d) => {
      Fin.parcelas(d).forEach((p) => {
        if (p.mes === mes) saida.push({ despesa: d, valor: p.valor, numero: p.numero, total: p.total, mes });
      });
    });
    return saida;
  },

  estaPaga(item) {
    const d = item.despesa || item;
    if (d.formaPagamento === 'credito') {
      return App.state.faturas.some((f) => f.cartaoId === d.cartaoId && f.mes === item.mes);
    }
    return d.pago !== false;
  },

  receitasMes(mes) {
    return App.state.receitas.filter((r) => U.mesDaData(r.data) === mes);
  },

  totalReceitas(mes) {
    return Fin.receitasMes(mes).reduce((s, r) => s + (Number(r.valor) || 0), 0);
  },

  contasMes(mes) {
    return App.state.contas.filter((c) => U.mesDaData(c.vencimento) === mes);
  },

  contasPendentes(mes) {
    return Fin.contasMes(mes).filter((c) => c.status !== 'pago');
  },

  /* Total da fatura de um cartão em um mês. */
  fatura(cartaoId, mes) {
    return App.state.despesas
      .filter((d) => d.formaPagamento === 'credito' && d.cartaoId === cartaoId)
      .reduce((soma, d) => {
        const p = Fin.parcelas(d).find((x) => x.mes === mes);
        return soma + (p ? p.valor : 0);
      }, 0);
  },

  faturaPaga(cartaoId, mes) {
    return App.state.faturas.some((f) => f.cartaoId === cartaoId && f.mes === mes);
  },

  totalFaturas(mes) {
    return App.state.cartoes.reduce((s, c) => s + Fin.fatura(c.id, mes), 0);
  },

  /* Comprometido no cartão além do limite (compras parceladas futuras). */
  comprometidoCartao(cartaoId, mesBase) {
    const base = mesBase || U.mesAtual();
    let total = 0;
    App.state.despesas
      .filter((d) => d.formaPagamento === 'credito' && d.cartaoId === cartaoId)
      .forEach((d) => {
        Fin.parcelas(d).forEach((p) => { if (p.mes >= base) total += p.valor; });
      });
    return total;
  },

  parcelasFuturas(mesBase) {
    const base = mesBase || U.mesAtual();
    const itens = [];
    App.state.despesas.forEach((d) => {
      Fin.parcelas(d).forEach((p) => {
        if (p.mes > base) itens.push({ despesa: d, ...p });
      });
    });
    return itens.sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));
  },

  totalDividas() {
    return App.state.dividas
      .filter((d) => d.status !== 'quitada')
      .reduce((s, d) => s + Math.max(0, Number(d.saldo) || 0), 0);
  },

  parcelaDividas() {
    return App.state.dividas
      .filter((d) => d.status !== 'quitada')
      .reduce((s, d) => s + (Number(d.valorParcela) || 0), 0);
  },

  reservaSaldo() {
    return App.state.reserva.reduce((s, r) => {
      if (r.tipo === 'deposito') return s + (Number(r.valor) || 0);
      if (r.tipo === 'retirada') return s - (Number(r.valor) || 0);
      return s;
    }, 0);
  },

  reservaMeta() {
    const cfg = App.state.configuracoes.find((c) => c.chave === 'reserva_meta');
    return cfg ? Number(cfg.valor) || 0 : 0;
  },

  /* Resumo completo de um mês (base para dashboard, orçamento e relatórios). */
  resumoMes(mes) {
    const parcelas = Fin.despesasMes(mes);
    const contasPendentes = Fin.contasPendentes(mes);
    const porCategoria = {};
    let despesasRegistradas = 0;
    let pagas = 0;
    let previstas = 0;

    parcelas.forEach((item) => {
      despesasRegistradas += item.valor;
      const cat = item.despesa.categoria || 'outros';
      porCategoria[cat] = (porCategoria[cat] || 0) + item.valor;
      if (Fin.estaPaga(item)) pagas += item.valor;
      else previstas += item.valor;
    });

    contasPendentes.forEach((c) => {
      const cat = c.categoria || 'outros';
      porCategoria[cat] = (porCategoria[cat] || 0) + (Number(c.valor) || 0);
      previstas += Number(c.valor) || 0;
    });

    const receitas = Fin.totalReceitas(mes);
    const despesas = despesasRegistradas + contasPendentes.reduce((s, c) => s + (Number(c.valor) || 0), 0);

    return {
      mes,
      receitas,
      despesas,
      despesasRegistradas,
      pagas,
      previstas,
      saldo: receitas - despesas,
      porCategoria,
      faturas: Fin.totalFaturas(mes),
      dividasParcela: Fin.parcelaDividas(),
      contasPendentes,
      quantidadeLancamentos: parcelas.length + contasPendentes.length
    };
  },

  serieMeses(qtd, mesFinal) {
    const fim = mesFinal || U.mesAtual();
    const lista = [];
    for (let i = qtd - 1; i >= 0; i--) {
      const mes = U.addMeses(fim, -i);
      lista.push({ mes, ...Fin.resumoMes(mes) });
    }
    return lista;
  },

  saldoAcumulado(qtd, mesFinal) {
    const fim = mesFinal || U.mesAtual();
    const inicio = U.addMeses(fim, -(qtd - 1));
    let saldo = 0;
    const lista = [];
    for (let i = 0; i < qtd; i++) {
      const mes = U.addMeses(inicio, i);
      const r = Fin.resumoMes(mes);
      saldo += r.receitas - r.despesas;
      lista.push({ mes, valor: saldo, receitas: r.receitas, despesas: r.despesas });
    }
    return lista;
  },

  saldoContasBancarias() {
    const todas = App.state.receitas.reduce((s, r) => s + (Number(r.valor) || 0), 0);
    return todas;
  },

  /* Gera automaticamente as contas mensais recorrentes do mês atual. */
  async gerarContasRecorrentes() {
    const mes = U.mesAtual();
    const existentes = Fin.contasMes(mes);
    const modelos = App.state.contas.filter((c) => c.recorrencia === 'mensal');
    const criadas = [];
    const vistos = new Set(existentes.map((c) => (c.nome || '').toLowerCase()));

    modelos.forEach((m) => {
      const chave = (m.nome || '').toLowerCase();
      if (vistos.has(chave)) return;
      vistos.add(chave);
      const dia = Number(String(m.vencimento).slice(8, 10)) || 5;
      criadas.push({
        id: DB.novoId(),
        nome: m.nome,
        categoria: m.categoria,
        valor: m.valor,
        vencimento: U.vencimentoNoMes(mes, dia),
        status: 'pendente',
        dataPagamento: null,
        recorrencia: 'mensal',
        obs: 'Gerada automaticamente a partir da recorrência mensal.',
        criadoEm: new Date().toISOString()
      });
    });

    if (criadas.length) {
      await DB.putMany('contas', criadas);
      App.state.contas = App.state.contas.concat(criadas);
      await DB.registrar('contas', 'Recorrências geradas', `${U.plural(criadas.length, 'conta criada', 'contas criadas')} para ${U.mesLabel(mes, true)}.`);
    }
    return criadas;
  },

  statusConta(conta) {
    if (conta.status === 'pago') return { texto: 'Pago', tipo: 'ok' };
    const dias = U.diasAte(conta.vencimento);
    if (dias < 0) return { texto: `Atrasada há ${Math.abs(dias)}d`, tipo: 'neg' };
    if (dias === 0) return { texto: 'Vence hoje', tipo: 'warn' };
    if (dias <= 5) return { texto: `Vence em ${dias}d`, tipo: 'warn' };
    return { texto: `Em ${dias}d`, tipo: 'muted' };
  }
};

/* ============================= COMPONENTES ============================== */

const ICO = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  receitas: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  despesas: '<polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/>',
  cartoes: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
  contas: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  dividas: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  orcamento: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  tesourao: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  auditoria: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  relatorios: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
  reserva: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  backup: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  mais: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  carteira: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  maisCirculo: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
  busca: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  lixeira: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  editar: '<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
  fechar: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  seta: '<polyline points="9 18 15 12 9 6"/>',
  setaBaixo: '<polyline points="6 9 12 15 18 9"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  alerta: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  tendencia: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  alvo: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  grafico: '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
  raio: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>'
};

function icone(nome, tamanho = 20) {
  return `<svg class="ico" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICO[nome] || ''}</svg>`;
}

const UI = {
  _seq: 0,
  _overlay: null,

  toast(msg, tipo = 'ok', acao) {
    let wrap = document.getElementById('toasts');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toasts';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = `toast toast--${tipo}`;
    el.innerHTML = `<span class="toast-ico">${icone(tipo === 'erro' ? 'alerta' : tipo === 'info' ? 'info' : 'check', 18)}</span>
      <span class="toast-msg">${U.esc(msg)}</span>`;
    if (acao) {
      const btn = document.createElement('button');
      btn.className = 'toast-acao';
      btn.textContent = acao.rotulo;
      btn.onclick = () => { el.remove(); acao.fn(); };
      el.appendChild(btn);
    }
    wrap.appendChild(el);
    setTimeout(() => { el.classList.add('saindo'); setTimeout(() => el.remove(), 260); }, acao ? 8000 : 4200);
  },

  modal({ titulo, subtitulo, corpo, textoBotao = 'Salvar', tamanho = 'md', aoEnviar, aoAbrir, perigo = false }) {
    UI.fecharModal();
    const id = 'modal-' + (++UI._seq);
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal modal--${tamanho}" role="dialog" aria-modal="true" aria-labelledby="${id}-titulo">
        <div class="modal-cab">
          <div>
            <h2 id="${id}-titulo">${U.esc(titulo)}</h2>
            ${subtitulo ? `<p>${U.esc(subtitulo)}</p>` : ''}
          </div>
          <button type="button" class="icon-btn" data-fechar aria-label="Fechar">${icone('fechar', 18)}</button>
        </div>
        <form class="modal-form" novalidate>
          <div class="modal-corpo">${corpo}</div>
          <div class="modal-erro" hidden></div>
          <div class="modal-rodape">
            <button type="button" class="btn btn--ghost" data-fechar>Cancelar</button>
            <button type="submit" class="btn ${perigo ? 'btn--danger' : 'btn--primary'}">${U.esc(textoBotao)}</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(overlay);
    UI._overlay = overlay;
    document.body.classList.add('modal-aberto');

    requestAnimationFrame(() => overlay.classList.add('visivel'));
    const primeiro = overlay.querySelector('input:not([type=hidden]), select, textarea');
    if (primeiro) setTimeout(() => primeiro.focus(), 60);

    overlay.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', UI.fecharModal));
    overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) UI.fecharModal(); });

    const form = overlay.querySelector('form');
    const erroEl = overlay.querySelector('.modal-erro');

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      erroEl.hidden = true;
      const botao = form.querySelector('button[type=submit]');
      const original = botao.innerHTML;
      const dados = UI.lerForm(form);
      const api = {
        fechar: UI.fecharModal,
        erro: (m) => { erroEl.textContent = m; erroEl.hidden = false; },
        overlay
      };
      botao.disabled = true;
      botao.innerHTML = '<span class="spinner"></span> Salvando';
      try {
        const ok = await aoEnviar(dados, api);
        if (ok === false) { botao.disabled = false; botao.innerHTML = original; return; }
        UI.fecharModal();
      } catch (e) {
        console.error(e);
        api.erro(e && e.message ? e.message : 'Não foi possível salvar. Tente novamente.');
        botao.disabled = false;
        botao.innerHTML = original;
      }
    });

    if (aoAbrir) aoAbrir(overlay);
    return overlay;
  },

  fecharModal() {
    const el = UI._overlay;
    if (!el) return;
    el.classList.remove('visivel');
    document.body.classList.remove('modal-aberto');
    setTimeout(() => el.remove(), 200);
    UI._overlay = null;
  },

  confirmar({ titulo, texto, botao = 'Confirmar', perigo = true }) {
    return new Promise((resolve) => {
      UI.fecharModal();
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal modal--sm" role="alertdialog">
          <div class="modal-cab">
            <div>
              <h2>${U.esc(titulo)}</h2>
            </div>
            <button type="button" class="icon-btn" data-nao>${icone('fechar', 18)}</button>
          </div>
          <div class="modal-corpo"><p class="texto-confirma">${texto}</p></div>
          <div class="modal-rodape">
            <button type="button" class="btn btn--ghost" data-nao>Cancelar</button>
            <button type="button" class="btn ${perigo ? 'btn--danger' : 'btn--primary'}" data-sim>${U.esc(botao)}</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      UI._overlay = overlay;
      document.body.classList.add('modal-aberto');
      requestAnimationFrame(() => overlay.classList.add('visivel'));
      const fim = (v) => { UI.fecharModal(); resolve(v); };
      overlay.querySelectorAll('[data-nao]').forEach((b) => b.addEventListener('click', () => fim(false)));
      overlay.querySelector('[data-sim]').addEventListener('click', () => fim(true));
      overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) fim(false); });
      setTimeout(() => overlay.querySelector('[data-sim]').focus(), 60);
    });
  },

  campo(c) {
    const id = 'c-' + (++UI._seq);
    const obrig = c.obrigatorio ? 'required' : '';
    const span = c.span ? ` style="grid-column: span ${c.span}"` : '';
    const dica = c.dica ? `<small class="dica">${U.esc(c.dica)}</small>` : '';
    const valor = c.valor == null ? '' : c.valor;
    let controle = '';

    if (c.tipo === 'select') {
      const opcoes = (c.opcoes || []).map((o) => {
        const v = typeof o === 'object' ? o.v : o;
        const t = typeof o === 'object' ? o.t : o;
        return `<option value="${U.esc(v)}" ${String(v) === String(valor) ? 'selected' : ''}>${U.esc(t)}</option>`;
      }).join('');
      controle = `<select id="${id}" name="${U.esc(c.nome)}" ${obrig} ${c.desabilitado ? 'disabled' : ''}>${c.vazio ? `<option value="">${U.esc(c.vazio)}</option>` : ''}${opcoes}</select>`;
    } else if (c.tipo === 'textarea') {
      controle = `<textarea id="${id}" name="${U.esc(c.nome)}" rows="${c.linhas || 3}" placeholder="${U.esc(c.placeholder || '')}" ${obrig}>${U.esc(valor)}</textarea>`;
    } else if (c.tipo === 'checkbox') {
      return `<label class="campo-check"${span}>
        <input type="checkbox" name="${U.esc(c.nome)}" ${valor ? 'checked' : ''}>
        <span class="caixa"></span>
        <span><strong>${U.esc(c.rotulo)}</strong>${c.dica ? `<small>${U.esc(c.dica)}</small>` : ''}</span>
      </label>`;
    } else {
      const tipo = c.tipo === 'numero' ? 'text' : c.tipo;
      const extra = c.tipo === 'numero' ? 'inputmode="decimal" autocomplete="off"' : '';
      controle = `<input id="${id}" type="${tipo}" name="${U.esc(c.nome)}" value="${U.esc(valor)}"
        placeholder="${U.esc(c.placeholder || '')}" ${extra} ${c.min != null ? `min="${c.min}"` : ''} ${c.max != null ? `max="${c.max}"` : ''} ${obrig} ${c.desabilitado ? 'disabled' : ''}>`;
    }

    return `<div class="campo"${span}>
      <label for="${id}">${U.esc(c.rotulo)}${c.obrigatorio ? ' <em>*</em>' : ''}</label>
      ${c.tipo === 'numero' && c.prefixo ? `<div class="campo-moeda"><span>R$</span>${controle}</div>` : controle}
      ${dica}
    </div>`;
  },

  form(campos) {
    return `<div class="form-grid">${campos.map((c) => UI.campo(c)).join('')}</div>`;
  },

  lerForm(form) {
    const dados = {};
    new FormData(form).forEach((v, k) => { dados[k] = typeof v === 'string' ? v.trim() : v; });
    form.querySelectorAll('input[type=checkbox]').forEach((c) => {
      if (!(c.name in dados) || dados[c.name] === undefined) dados[c.name] = c.checked;
      else dados[c.name] = c.checked;
    });
    return dados;
  },

  opcoes(lista, comTodas) {
    return (comTodas ? [{ v: '', t: comTodas }] : []).concat(lista.map((i) => ({ v: i.id, t: i.nome })));
  },

  badge(texto, tipo = 'muted') {
    return `<span class="badge badge--${tipo}">${U.esc(texto)}</span>`;
  },

  barra(pct, tom) {
    const valor = Math.max(0, Math.min(100, pct));
    const cor = tom || (pct > 100 ? 'neg' : pct > 85 ? 'warn' : 'pos');
    return `<div class="barra barra--${cor}"><span style="width:${valor}%"></span></div>`;
  },

  vazio(iconeNome, titulo, texto, acaoHtml) {
    return `<div class="vazio">
      <div class="vazio-ico">${icone(iconeNome, 26)}</div>
      <h3>${U.esc(titulo)}</h3>
      <p>${texto}</p>
      ${acaoHtml || ''}
    </div>`;
  },

  stat({ rotulo, valor, detalhe, tom = '', iconeNome = 'grafico', variacao = null }) {
    let variacaoHtml = '';
    if (variacao !== null && isFinite(variacao)) {
      const cls = variacao > 0 ? 'alta' : variacao < 0 ? 'baixa' : 'neutra';
      const sinal = variacao > 0 ? '+' : '';
      variacaoHtml = `<span class="variacao variacao--${cls}">${sinal}${variacao.toFixed(0)}%</span>`;
    }
    return `<div class="stat ${tom ? 'stat--' + tom : ''}">
      <div class="stat-topo">
        <span class="stat-rotulo">${U.esc(rotulo)}</span>
        <span class="stat-ico">${icone(iconeNome, 17)}</span>
      </div>
      <div class="stat-valor">${valor}</div>
      <div class="stat-pe">${variacaoHtml}${detalhe ? `<span>${detalhe}</span>` : ''}</div>
    </div>`;
  },

  cabecalho({ titulo, subtitulo, acoes }) {
    return `<header class="pagina-cab">
      <div>
        <h1>${U.esc(titulo)}</h1>
        <p>${subtitulo || ''}</p>
      </div>
      <div class="pagina-acoes">${acoes || ''}</div>
    </header>`;
  },

  seletorMes(id, valor, extra = '') {
    return `<div class="seletor-mes">
      <button type="button" class="icon-btn" data-mes-ant="${id}" aria-label="Mês anterior">${icone('seta', 16)}</button>
      <input type="month" id="${id}" value="${valor}" aria-label="Mês de referência">
      <button type="button" class="icon-btn icon-btn--dir" data-mes-prox="${id}" aria-label="Próximo mês">${icone('seta', 16)}</button>
      ${extra}
    </div>`;
  },

  ligarSeletorMes(id, aoMudar) {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('change', () => { if (input.value) aoMudar(input.value); });
    document.querySelectorAll(`[data-mes-ant="${id}"]`).forEach((b) =>
      b.addEventListener('click', () => { input.value = U.addMeses(input.value || U.mesAtual(), -1); aoMudar(input.value); }));
    document.querySelectorAll(`[data-mes-prox="${id}"]`).forEach((b) =>
      b.addEventListener('click', () => { input.value = U.addMeses(input.value || U.mesAtual(), 1); aoMudar(input.value); }));
  },

  listaCategorias() {
    return CATEGORIAS_DESPESA.map((c) => ({ v: c.id, t: c.nome }));
  }
};

/* =============================== NAVEGAÇÃO ============================== */

const MENU = [
  { grupo: 'Visão geral', itens: [{ id: 'dashboard', nome: 'Painel', ico: 'dashboard' }] },
  {
    grupo: 'Movimentações',
    itens: [
      { id: 'receitas', nome: 'Receitas', ico: 'receitas' },
      { id: 'despesas', nome: 'Despesas', ico: 'despesas' }
    ]
  },
  {
    grupo: 'Compromissos',
    itens: [
      { id: 'cartoes', nome: 'Cartões', ico: 'cartoes' },
      { id: 'contas', nome: 'Contas a pagar', ico: 'contas' },
      { id: 'dividas', nome: 'Dívidas', ico: 'dividas' }
    ]
  },
  {
    grupo: 'Planejamento',
    itens: [
      { id: 'orcamento', nome: 'Orçamento', ico: 'orcamento' },
      { id: 'tesourao', nome: 'Tesourão', ico: 'tesourao' },
      { id: 'reserva', nome: 'Reserva', ico: 'reserva' }
    ]
  },
  {
    grupo: 'Inteligência',
    itens: [
      { id: 'auditoria', nome: 'Auditoria', ico: 'auditoria' },
      { id: 'relatorios', nome: 'Relatórios', ico: 'relatorios' }
    ]
  },
  { grupo: 'Sistema', itens: [{ id: 'backup', nome: 'Dados e backup', ico: 'backup' }] }
];

const ROTAS = {};

const Router = {
  registrar(id, cfg) { ROTAS[id] = cfg; },
  ir(id) { location.hash = '#/' + id; },

  async render() {
    const bruto = location.hash.replace(/^#\/?/, '');
    const id = (bruto || 'dashboard').split('?')[0];
    const rota = ROTAS[id] || ROTAS.dashboard;
    const view = document.getElementById('view');
    if (!view || !rota) return;

    const mudou = Router._atual !== id;
    Router._atual = id;
    document.body.dataset.rota = id;
    Router.marcarAtivo(id);

    try {
      const html = await rota.render();
      view.innerHTML = `<div class="pagina">${html}</div>`;
      App.atualizarResumoSidebar();
      if (rota.after) await rota.after();
      if (mudou) window.scrollTo({ top: 0 });
    } catch (e) {
      console.error(e);
      view.innerHTML = `<div class="pagina">${UI.vazio('alerta', 'Não foi possível carregar esta tela', U.esc(e.message || 'Erro inesperado.'), '<button class="btn btn--primary" onclick="Router.render()">Tentar novamente</button>')}</div>`;
    }
  },

  marcarAtivo(id) {
    document.querySelectorAll('[data-rota]').forEach((el) => {
      el.classList.toggle('ativo', el.dataset.rota === id);
    });
    const atual = MENU.flatMap((g) => g.itens).find((i) => i.id === id);
    document.title = (atual ? atual.nome + ' · ' : '') + 'Controle Financeiro Familiar';
  }
};

/* ================================= APP ================================== */

const App = {
  state: {
    receitas: [],
    despesas: [],
    cartoes: [],
    contas: [],
    dividas: [],
    pagamentosDivida: [],
    orcamentos: [],
    reserva: [],
    faturas: [],
    configuracoes: [],
    historico: []
  },

  async carregarEstado() {
    const lojas = Object.keys(DB.LOJAS);
    const resultados = await Promise.all(lojas.map((l) => DB.all(l)));
    lojas.forEach((l, i) => { App.state[l] = resultados[i] || []; });
  },

  async recarregar() {
    await App.carregarEstado();
    await Router.render();
  },

  async salvar(loja, obj, mensagem, modulo, acao) {
    const resultado = await DB.put(loja, obj);
    await DB.registrar(modulo, acao || (obj.id && obj._novo === false ? 'Edição' : 'Novo registro'),
      `${obj.nome || obj.descricao || obj.credor || obj.chave || 'Registro'} · ${obj.valor != null ? U.fmt(obj.valor) : ''}`);
    await App.carregarEstado();
    await Router.render();
    if (mensagem) UI.toast(mensagem);
    return resultado;
  },

  async excluir(loja, id, descricao, modulo) {
    const item = await DB.get(loja, id);
    if (!item) return;
    await DB.del(loja, id);
    await DB.registrar(modulo, 'Exclusão', descricao || item.nome || item.descricao || id);
    await App.carregarEstado();
    await Router.render();
    UI.toast('Registro excluído.', 'info', {
      rotulo: 'Desfazer',
      fn: async () => {
        await DB.put(loja, item);
        await DB.registrar(modulo, 'Restauração', 'Exclusão desfeita: ' + (descricao || item.nome || ''));
        await App.carregarEstado();
        await Router.render();
        UI.toast('Registro restaurado.');
      }
    });
  },

  /* ---------- cartões: compras e faturas ---------- */

  async registrarCompraCartao(dados) {
    const despesa = {
      id: DB.novoId(),
      nome: dados.descricao,
      valor: U.numero(dados.valor),
      categoria: dados.categoria,
      data: dados.data,
      formaPagamento: 'credito',
      cartaoId: dados.cartaoId,
      tipo: Number(dados.parcelas) > 1 ? 'parcelada' : 'unica',
      recorrencia: 'unica',
      parcelas: Math.max(1, parseInt(dados.parcelas, 10) || 1),
      estabelecimento: dados.estabelecimento || '',
      obs: dados.obs || '',
      pago: false,
      criadoEm: new Date().toISOString()
    };
    await DB.put('despesas', despesa);
    await DB.registrar('cartoes', 'Compra no cartão', `${despesa.nome} · ${U.fmt(despesa.valor)} · ${despesa.parcelas}x`);
    await App.carregarEstado();
    await Router.render();
  },

  async pagarFatura(cartaoId, mes) {
    const valor = Fin.fatura(cartaoId, mes);
    if (valor <= 0) return;
    await DB.put('faturas', {
      id: DB.novoId(),
      cartaoId,
      mes,
      valor,
      dataPagamento: U.hojeISO(),
      criadoEm: new Date().toISOString()
    });
    const cartao = Fin.cartao(cartaoId);
    await DB.registrar('cartoes', 'Fatura paga', `${cartao ? cartao.nome : 'Cartão'} · ${U.mesLabel(mes)} · ${U.fmt(valor)}`);
    await App.carregarEstado();
    await Router.render();
    UI.toast(`Fatura de ${U.mesLabel(mes)} registrada como paga.`);
  },

  async desfazerPagamentoFatura(faturaId) {
    const f = App.state.faturas.find((x) => x.id === faturaId);
    if (!f) return;
    await DB.del('faturas', faturaId);
    await DB.registrar('cartoes', 'Fatura reaberta', `${f.mes} · ${U.fmt(f.valor)}`);
    await App.carregarEstado();
    await Router.render();
    UI.toast('Fatura marcada como em aberto.', 'info');
  },

  /* ---------- contas a pagar ---------- */

  async pagarConta(contaId, dataPagamento) {
    const conta = App.state.contas.find((c) => c.id === contaId);
    if (!conta) return;
    const data = dataPagamento || U.hojeISO();
    await DB.put('contas', { ...conta, status: 'pago', dataPagamento: data });

    const jaLancada = App.state.despesas.find((d) => d.contaId === contaId);
    if (!jaLancada) {
      await DB.put('despesas', {
        id: DB.novoId(),
        nome: conta.nome,
        valor: Number(conta.valor) || 0,
        categoria: conta.categoria || 'outros',
        data,
        formaPagamento: 'boleto',
        cartaoId: null,
        contaId: conta.id,
        tipo: conta.recorrencia === 'mensal' ? 'fixa' : 'unica',
        recorrencia: conta.recorrencia || 'unica',
        parcelas: 1,
        estabelecimento: '',
        obs: 'Lançada automaticamente ao pagar a conta "' + conta.nome + '".',
        pago: true,
        criadoEm: new Date().toISOString()
      });
    } else {
      await DB.put('despesas', { ...jaLancada, valor: Number(conta.valor) || 0, data });
    }

    await DB.registrar('contas', 'Conta paga', `${conta.nome} · ${U.fmt(conta.valor)}`);
    await App.carregarEstado();
    await Router.render();
    UI.toast('Conta marcada como paga e lançada nas despesas.');
  },

  async reabrirConta(contaId) {
    const conta = App.state.contas.find((c) => c.id === contaId);
    if (!conta) return;
    await DB.put('contas', { ...conta, status: 'pendente', dataPagamento: null });
    const lancada = App.state.despesas.find((d) => d.contaId === contaId);
    if (lancada) await DB.del('despesas', lancada.id);
    await DB.registrar('contas', 'Conta reaberta', conta.nome);
    await App.carregarEstado();
    await Router.render();
    UI.toast('Conta reaberta e lançamento removido.', 'info');
  },

  /* ---------- dívidas ---------- */

  async pagarParcelaDivida(dividaId, valor, data, obs) {
    const divida = App.state.dividas.find((d) => d.id === dividaId);
    if (!divida) return;
    const v = U.numero(valor);
    if (v <= 0) throw new Error('Informe um valor maior que zero.');
    const novoSaldo = Math.max(0, Math.round((Number(divida.saldo) - v) * 100) / 100);
    await DB.put('pagamentosDivida', {
      id: DB.novoId(), dividaId, valor: v, data: data || U.hojeISO(),
      obs: obs || '', criadoEm: new Date().toISOString()
    });
    await DB.put('dividas', {
      ...divida,
      saldo: novoSaldo,
      status: novoSaldo <= 0.009 ? 'quitada' : divida.status
    });
    await DB.registrar('dividas', 'Pagamento', `${divida.credor} · ${U.fmt(v)}`);
    await App.carregarEstado();
    await Router.render();
    UI.toast(novoSaldo <= 0.009 ? 'Dívida quitada. Parabéns!' : 'Pagamento registrado.');
  },

  /* ---------- bootstrap ---------- */

  montarShell() {
    const sidebar = document.getElementById('sidebar');
    const bottom = document.getElementById('bottomnav');
    if (sidebar) {
      sidebar.innerHTML = `
        <div class="marca">
          <div class="marca-simbolo">${icone('escudo', 20)}</div>
          <div>
            <strong>Controle Financeiro</strong>
            <span>Familiar</span>
          </div>
        </div>
        <nav class="menu">
          ${MENU.map((g) => `
            <div class="menu-grupo">
              <span class="menu-titulo">${g.grupo}</span>
              ${g.itens.map((i) => `<a href="#/${i.id}" class="menu-item" data-rota="${i.id}">${icone(i.ico, 18)}<span>${i.nome}</span></a>`).join('')}
            </div>`).join('')}
        </nav>
        <div class="sidebar-pe">
          <div class="sidebar-saldo">
            <span>Saldo da reserva</span>
            <strong id="sidebar-reserva">R$ 0,00</strong>
          </div>
          <a class="sidebar-download" href="controle-financeiro-app.zip" download aria-label="Baixar pacote do aplicativo">
            ${icone('download', 15)}<span>Baixar aplicativo</span>
          </a>
          <span class="versao">Versão 1.0 · dados locais</span>
        </div>`;
    }

    if (bottom) {
      bottom.innerHTML = `
        <a href="#/dashboard" class="nav-item" data-rota="dashboard">${icone('dashboard', 20)}<span>Painel</span></a>
        <a href="#/despesas" class="nav-item" data-rota="despesas">${icone('despesas', 20)}<span>Gastos</span></a>
        <a href="#/receitas" class="nav-item" data-rota="receitas">${icone('receitas', 20)}<span>Receitas</span></a>
        <a href="#/cartoes" class="nav-item" data-rota="cartoes">${icone('cartoes', 20)}<span>Cartões</span></a>
        <button type="button" class="nav-item" id="abrir-mais">${icone('mais', 20)}<span>Mais</span></button>`;

      document.getElementById('abrir-mais').addEventListener('click', App.abrirMais);
    }

    const mais = document.getElementById('mais-sheet');
    if (mais) {
      mais.innerHTML = `
        <div class="sheet-painel">
          <div class="sheet-topo"><span></span><strong>Todos os módulos</strong>
            <button type="button" class="icon-btn" data-fechar-sheet>${icone('fechar', 18)}</button></div>
          <div class="sheet-grid">
            ${MENU.flatMap((g) => g.itens).map((i) => `
              <a href="#/${i.id}" class="sheet-item" data-rota="${i.id}" data-fechar-sheet>
                <span class="sheet-ico">${icone(i.ico, 20)}</span>${i.nome}
              </a>`).join('')}
            <a href="controle-financeiro-app.zip" class="sheet-item" download>
              <span class="sheet-ico">${icone('download', 20)}</span>Baixar aplicativo
            </a>
          </div>
        </div>`;
      mais.addEventListener('click', (ev) => {
        if (ev.target === mais || ev.target.closest('[data-fechar-sheet]')) App.fecharMais();
      });
    }
  },

  abrirMais() {
    const el = document.getElementById('mais-sheet');
    if (!el) return;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('visivel'));
  },

  fecharMais() {
    const el = document.getElementById('mais-sheet');
    if (!el) return;
    el.classList.remove('visivel');
    setTimeout(() => { el.hidden = true; }, 200);
  },

  atualizarResumoSidebar() {
    const el = document.getElementById('sidebar-reserva');
    if (el) el.textContent = U.fmt(Fin.reservaSaldo());
  },

  async init() {
    App.montarShell();
    try {
      await DB.abrir();
      await App.carregarEstado();
      await Fin.gerarContasRecorrentes();
      App.atualizarResumoSidebar();
    } catch (e) {
      console.error(e);
      document.getElementById('view').innerHTML = `<div class="pagina">${UI.vazio('alerta', 'Erro ao acessar o banco de dados', U.esc(e.message) + '<br><br>Abra o sistema por um servidor local (ex.: <code>python3 -m http.server</code>).', '')}</div>`;
      return;
    }

    window.addEventListener('hashchange', () => { App.fecharMais(); Router.render(); });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { UI.fecharModal(); App.fecharMais(); }
    });

    const barra = document.querySelector('.topo-celular');
    if (barra) {
      barra.querySelector('[data-menu]')?.addEventListener('click', App.abrirMais);
    }

    await Router.render();
  }
};

document.addEventListener('DOMContentLoaded', () => { App.init(); });
