/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   relatorios.js — Relatórios diário, semanal, mensal, anual e comparativos,
   com exportação para PDF (impressão) e Excel (.xls).
   ========================================================================= */
'use strict';

const Relatorios = (() => {
  const estado = { tipo: 'mensal', mes: U.mesAtual(), inicio: '', fim: '' };

  function periodo() {
    const hoje = U.hojeISO();
    if (estado.tipo === 'dia') return { inicio: hoje, fim: hoje, rotulo: 'Hoje · ' + U.fmtData(hoje), tipo: 'dia' };
    if (estado.tipo === 'semana') {
      const { inicio, fim } = U.intervalo('semana');
      return { inicio, fim, rotulo: `Semana de ${U.fmtData(inicio)} a ${U.fmtData(fim)}`, tipo: 'semana' };
    }
    if (estado.tipo === 'mensal') {
      const m = estado.mes || U.mesAtual();
      return { inicio: `${m}-01`, fim: `${m}-${String(U.diasNoMes(m)).padStart(2, '0')}`, rotulo: U.mesLabel(m, true), tipo: 'mensal', mes: m };
    }
    if (estado.tipo === 'anual') {
      const ano = (estado.mes || U.mesAtual()).slice(0, 4);
      return { inicio: `${ano}-01-01`, fim: `${ano}-12-31`, rotulo: `Ano de ${ano}`, tipo: 'anual' };
    }
    const ini = estado.inicio || `${estado.mes}-01`;
    const fim = estado.fim || U.hojeISO();
    return { inicio: ini <= fim ? ini : fim, fim: fim, rotulo: `${U.fmtData(ini)} a ${U.fmtData(fim)}`, tipo: 'personalizado' };
  }

  function coletar(p) {
    const dias = Math.round((new Date(p.fim + 'T12:00:00') - new Date(p.inicio + 'T12:00:00')) / 86400000) + 1;
    const competencia = p.tipo === 'mensal' || p.tipo === 'anual' || (p.tipo === 'personalizado' && dias >= 28);

    const receitas = App.state.receitas.filter((r) => r.data >= p.inicio && r.data <= p.fim);
    let despesas = [];

    if (competencia) {
      const meses = [];
      for (let a = U.absMes(U.mesDaData(p.inicio)); a <= U.absMes(U.mesDaData(p.fim)); a++) meses.push(U.mesDeAbs(a));
      meses.forEach((m) => {
        Fin.despesasMes(m).forEach((item) => {
          const d = item.despesa;
          const cartao = Fin.cartao(d.cartaoId);
          const ehCredito = d.formaPagamento === 'credito';
          despesas.push({
            data: ehCredito ? U.vencimentoNoMes(m, (cartao && cartao.vencimento) || 1) : d.data,
            dataCompra: d.data,
            nome: d.nome,
            categoria: d.categoria,
            formaPagamento: d.formaPagamento,
            valor: item.valor,
            parcela: item.total > 1 ? `${item.numero}/${item.total}` : '',
            mes: m
          });
        });
      });
    } else {
      despesas = App.state.despesas
        .filter((d) => d.data >= p.inicio && d.data <= p.fim)
        .map((d) => ({
          data: d.data,
          dataCompra: d.data,
          nome: d.nome,
          categoria: d.categoria,
          formaPagamento: d.formaPagamento,
          valor: Number(d.valor) || 0,
          parcela: Number(d.parcelas) > 1 ? `${d.parcelas}x` : '',
          mes: U.mesDaData(d.data)
        }));
    }

    const totalReceitas = receitas.reduce((s, r) => s + Number(r.valor || 0), 0);
    const totalDespesas = despesas.reduce((s, d) => s + d.valor, 0);

    const porCategoria = {};
    despesas.forEach((d) => { porCategoria[d.categoria] = (porCategoria[d.categoria] || 0) + d.valor; });
    const porForma = {};
    despesas.forEach((d) => { porForma[d.formaPagamento] = (porForma[d.formaPagamento] || 0) + d.valor; });
    const porReceita = {};
    receitas.forEach((r) => { porReceita[r.categoria] = (porReceita[r.categoria] || 0) + Number(r.valor || 0); });

    /* Série diária pela data de cada lançamento (inclui o valor integral das
       compras parceladas), independente da competência usada nas tabelas. */
    const porDia = {};
    receitas.forEach((r) => { porDia[r.data] = porDia[r.data] || { receitas: 0, despesas: 0 }; porDia[r.data].receitas += Number(r.valor || 0); });
    App.state.despesas
      .filter((d) => d.data >= p.inicio && d.data <= p.fim)
      .forEach((d) => {
        porDia[d.data] = porDia[d.data] || { receitas: 0, despesas: 0 };
        porDia[d.data].despesas += Number(d.valor) || 0;
      });

    return {
      ...p,
      dias,
      receitas: receitas.sort((a, b) => (a.data < b.data ? 1 : -1)),
      despesas: despesas.sort((a, b) => (a.data < b.data ? 1 : -1)),
      totalReceitas,
      totalDespesas,
      saldo: totalReceitas - totalDespesas,
      porCategoria,
      porForma,
      porReceita,
      porDia,
      competencia
    };
  }

  function periodoAnterior(p) {
    const fim = new Date(p.inicio + 'T12:00:00');
    fim.setDate(fim.getDate() - 1);
    const ini = new Date(fim);
    ini.setDate(ini.getDate() - (p.dias - 1));
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return coletar({ inicio: iso(ini), fim: iso(fim), rotulo: `${U.fmtData(iso(ini))} a ${U.fmtData(iso(fim))}`, tipo: p.tipo === 'mensal' ? 'personalizado' : p.tipo });
  }

  function variacao(atual, antes) {
    if (!antes) return null;
    return ((atual - antes) / antes) * 100;
  }

  function linhaVar(v) {
    if (v === null) return '<span class="texto-suave">—</span>';
    return `<span class="variacao variacao--${v > 0 ? 'alta' : v < 0 ? 'baixa' : 'neutra'}">${v > 0 ? '+' : ''}${v.toFixed(0)}%</span>`;
  }

  function render() {
    const p = periodo();
    const rel = coletar(p);
    const ant = periodoAnterior(rel);

    const categorias = Object.entries(rel.porCategoria).sort((a, b) => b[1] - a[1]);
    const formas = Object.entries(rel.porForma).sort((a, b) => b[1] - a[1]);
    const receitaCats = Object.entries(rel.porReceita).sort((a, b) => b[1] - a[1]);

    const linhasCat = categorias.map(([id, v]) => {
      const antes = ant.porCategoria[id] || 0;
      return `<tr><td>${Cat.iconeD(id)} ${Cat.nomeD(id)}</td><td class="num">${U.fmt(v)}</td><td class="num">${U.pct(v, rel.totalDespesas).toFixed(0)}%</td><td class="num">${U.fmt(antes)}</td><td>${linhaVar(variacao(v, antes))}</td></tr>`;
    }).join('');

    const movimentos = [
      ...rel.despesas.map((d) => ({ ...d, tipo: 'despesa' })),
      ...rel.receitas.map((r) => ({ tipo: 'receita', data: r.data, nome: r.descricao, categoria: r.categoria, formaPagamento: null, valor: Number(r.valor) || 0, parcela: '' }))
    ].sort((a, b) => (a.data < b.data ? 1 : -1));

    const linhasMov = movimentos.slice(0, 60).map((m) => `<tr>
      <td>${U.fmtData(m.data)}${m.dataCompra && m.dataCompra !== m.data ? `<br><small class="texto-suave">compra ${U.fmtData(m.dataCompra)}</small>` : ''}</td>
      <td><strong>${U.esc(m.nome)}</strong>${m.parcela ? ` <small class="texto-suave">(${m.parcela})</small>` : ''}</td>
      <td class="col-oculta">${U.esc(m.tipo === 'receita' ? Cat.nomeR(m.categoria) : Cat.nomeD(m.categoria))}</td>
      <td class="col-oculta">${m.tipo === 'receita' ? '—' : U.esc(Cat.nomePag(m.formaPagamento))}</td>
      <td class="num ${m.tipo === 'receita' ? 'texto-pos' : 'texto-neg'}">${m.tipo === 'receita' ? '+' : '−'} ${U.fmt(m.valor)}</td>
    </tr>`).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Relatórios',
        subtitulo: 'Feche o mês, compare períodos e exporte tudo em PDF ou Excel.',
        acoes: `<button class="btn btn--ghost" id="exportar-excel">${icone('download', 16)} Excel</button>
          <button class="btn btn--primary" id="exportar-pdf">${icone('relatorios', 16)} Exportar PDF</button>`
      })}

      <section class="card">
        <div class="filtros filtros--relatorio">
          <div class="segmentado" role="tablist">
            ${[['dia', 'Diário'], ['semana', 'Semanal'], ['mensal', 'Mensal'], ['anual', 'Anual'], ['personalizado', 'Personalizado']].map(([id, nome]) => `
              <button type="button" class="${estado.tipo === id ? 'ativo' : ''}" data-tipo="${id}">${nome}</button>`).join('')}
          </div>
          <div class="filtros-direita">
            ${estado.tipo === 'mensal' || estado.tipo === 'anual' ? UI.seletorMes('mes-relatorio', estado.mes) : ''}
            ${estado.tipo === 'personalizado' ? `
              <label class="campo-data">De <input type="date" id="rel-inicio" value="${estado.inicio || p.inicio}"></label>
              <label class="campo-data">Até <input type="date" id="rel-fim" value="${estado.fim || U.hojeISO()}"></label>
              <button class="btn btn--sm btn--primary" id="aplicar-periodo">Aplicar</button>` : ''}
          </div>
        </div>
        <div class="rel-cab">
          <div>
            <span class="rel-rotulo">Período selecionado</span>
            <h2>${U.esc(p.rotulo)}</h2>
            <small>${rel.competencia ? 'Valores por competência de fatura (compras parceladas divididas mês a mês).' : 'Valores pela data de cada lançamento.'} · ${U.plural(rel.dias, 'dia', 'dias')}</small>
          </div>
          <span class="badge badge--info">Comparando com ${U.esc(ant.rotulo)}</span>
        </div>
      </section>

      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Receitas', valor: U.fmt(rel.totalReceitas), iconeNome: 'receitas', tom: 'pos', detalhe: U.plural(rel.receitas.length, 'lançamento', 'lançamentos'), variacao: variacao(rel.totalReceitas, ant.totalReceitas) })}
        ${UI.stat({ rotulo: 'Despesas', valor: U.fmt(rel.totalDespesas), iconeNome: 'despesas', tom: 'neg', detalhe: U.plural(rel.despesas.length, 'lançamento', 'lançamentos'), variacao: variacao(rel.totalDespesas, ant.totalDespesas) })}
        ${UI.stat({ rotulo: 'Saldo do período', valor: U.fmt(rel.saldo), iconeNome: 'carteira', tom: rel.saldo >= 0 ? 'pos' : 'neg', detalhe: rel.saldo >= 0 ? 'Sobrou no período' : 'Gastou mais do que entrou', variacao: variacao(rel.saldo, ant.saldo) })}
        ${UI.stat({ rotulo: 'Média de gasto por dia', valor: U.fmt(rel.totalDespesas / Math.max(1, rel.dias)), iconeNome: 'calendario', detalhe: `No período anterior: ${U.fmt(ant.totalDespesas / Math.max(1, ant.dias))}` })}
      </div>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Despesas por categoria</h2><span>Comparação com o período anterior</span></div></div>
          ${categorias.length ? `<div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Categoria</th><th class="num">Valor</th><th class="num">%</th><th class="num">Anterior</th><th>Variação</th></tr></thead>
            <tbody>${linhasCat}</tbody>
          </table></div>
          <div class="tabela-rodape">Total <strong class="texto-neg">${U.fmt(rel.totalDespesas)}</strong> · Média por lançamento ${U.fmt(rel.totalDespesas / Math.max(1, rel.despesas.length))}</div>`
          : `<div class="card-corpo">${UI.vazio('despesas', 'Sem despesas no período', 'Escolha outro período ou registre novos gastos.', '')}</div>`}
        </section>

        <section class="card">
          <div class="card-cab"><div><h2>Formas de pagamento</h2><span>Como as despesas foram quitadas</span></div></div>
          ${formas.length ? `<div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Forma</th><th class="num">Valor</th><th class="num">Participação</th><th class="col-barra">Distribuição</th></tr></thead>
            <tbody>${formas.map(([id, v]) => `<tr>
              <td>${Cat.nomePag(id)}</td><td class="num">${U.fmt(v)}</td><td class="num">${U.pct(v, rel.totalDespesas).toFixed(0)}%</td>
              <td class="col-barra">${UI.barra(U.pct(v, rel.totalDespesas), 'info')}</td>
            </tr>`).join('')}</tbody>
          </table></div>` : `<div class="card-corpo">${UI.vazio('cartoes', 'Sem dados', 'Nenhuma despesa no período.', '')}</div>`}
          ${receitaCats.length ? `<div class="card-corpo card-corpo--separado"><h3 class="subtitulo">Receitas por categoria</h3>
            <div class="barras-lista">${receitaCats.map(([id, v]) => `<div class="barra-item">
              <div class="barra-item-topo"><span>${Cat.nomeR(id)}</span><strong>${U.fmt(v)}</strong></div>
              ${UI.barra(U.pct(v, rel.totalReceitas), 'pos')}
            </div>`).join('')}</div></div>` : ''}
        </section>
      </div>

      <section class="card">
        <div class="card-cab"><div><h2>Evolução no período</h2><span>Receitas e despesas por dia</span></div></div>
        <div class="card-corpo">
          <div class="legenda-chart"><span><i style="background:#10b981"></i>Receitas</span><span><i style="background:#f43f5e"></i>Despesas</span></div>
          <div class="chart-caixa"><canvas id="g-relatorio" class="chart"></canvas></div>
          <div class="nota-chart">Série pela data de cada lançamento, com o valor integral das compras parceladas.${rel.competencia ? ' As tabelas acima usam a competência das faturas.' : ''}</div>
        </div>
      </section>

      <section class="card">
        <div class="card-cab"><div><h2>Movimentações do período</h2><span>${movimentos.length} registro(s)${movimentos.length > 60 ? ' · exibindo os 60 mais recentes' : ''}</span></div></div>
        ${movimentos.length ? `<div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Data</th><th>Descrição</th><th class="col-oculta">Categoria</th><th class="col-oculta">Pagamento</th><th class="num">Valor</th></tr></thead>
          <tbody>${linhasMov}</tbody>
        </table></div>` : `<div class="card-corpo">${UI.vazio('relatorios', 'Nenhuma movimentação', 'Não há lançamentos neste período.', '')}</div>`}
      </section>
    `;
  }

  function serieRelatorio(rel) {
    if (rel.dias <= 62) {
      const labels = [];
      const receitas = [];
      const despesas = [];
      const inicio = new Date(rel.inicio + 'T12:00:00');
      for (let i = 0; i < rel.dias; i++) {
        const d = new Date(inicio);
        d.setDate(inicio.getDate() + i);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        labels.push(String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'));
        receitas.push(rel.porDia[iso]?.receitas || 0);
        despesas.push(rel.porDia[iso]?.despesas || 0);
      }
      return { labels, receitas, despesas };
    }
    const labels = [];
    const receitas = [];
    const despesas = [];
    for (let a = U.absMes(U.mesDaData(rel.inicio)); a <= U.absMes(U.mesDaData(rel.fim)); a++) {
      const m = U.mesDeAbs(a);
      labels.push(U.mesLabelCurto(m));
      receitas.push(Fin.totalReceitas(m));
      despesas.push(Fin.resumoMes(m).despesas);
    }
    return { labels, receitas, despesas };
  }

  function after() {
    const p = periodo();
    const rel = coletar(p);

    const canvas = document.getElementById('g-relatorio');
    if (canvas) {
      const s = serieRelatorio(rel);
      Chart.agrupadas(canvas, {
        labels: s.labels,
        series: [
          { nome: 'Receitas', cor: '#10b981', dados: s.receitas },
          { nome: 'Despesas', cor: '#f43f5e', dados: s.despesas }
        ]
      });
    }

    document.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
      estado.tipo = b.dataset.tipo;
      Router.render();
    }));
    UI.ligarSeletorMes('mes-relatorio', (m) => { estado.mes = m; Router.render(); });
    document.getElementById('aplicar-periodo')?.addEventListener('click', () => {
      estado.inicio = document.getElementById('rel-inicio').value;
      estado.fim = document.getElementById('rel-fim').value;
      if (estado.inicio && estado.fim && estado.inicio > estado.fim) {
        UI.toast('A data inicial deve ser anterior à final.', 'erro');
        return;
      }
      Router.render();
    });

    document.getElementById('exportar-pdf')?.addEventListener('click', () => exportarPDF(rel));
    document.getElementById('exportar-excel')?.addEventListener('click', () => exportarExcel(rel));
  }

  /* ------------------------------ EXPORTAR ------------------------------ */

  function tabelaCategorias(rel) {
    const linhas = Object.entries(rel.porCategoria).sort((a, b) => b[1] - a[1])
      .map(([id, v]) => `<tr><td>${Cat.nomeD(id)}</td><td class="num">${U.fmt(v)}</td><td class="num">${U.pct(v, rel.totalDespesas).toFixed(0)}%</td></tr>`).join('');
    return `<h2>Despesas por categoria</h2><table><thead><tr><th>Categoria</th><th class="num">Valor</th><th class="num">Participação</th></tr></thead><tbody>${linhas}</tbody></table>`;
  }

  function tabelaMovimentos(rel) {
    const linhas = [
      ...rel.despesas.map((d) => ({ tipo: 'Despesa', ...d })),
      ...rel.receitas.map((r) => ({ tipo: 'Receita', data: r.data, nome: r.descricao, categoria: Cat.nomeR(r.categoria), valor: Number(r.valor) || 0, parcela: '' }))
    ].sort((a, b) => (a.data < b.data ? 1 : -1))
      .map((m) => `<tr><td>${U.fmtData(m.data)}</td><td>${m.tipo}</td><td>${U.esc(m.nome)}${m.parcela ? ' (' + m.parcela + ')' : ''}</td><td>${U.esc(m.tipo === 'Receita' ? m.categoria : Cat.nomeD(m.categoria))}</td><td class="num">${m.tipo === 'Receita' ? '' : '-'} ${U.fmt(m.valor)}</td></tr>`).join('');
    return `<h2>Movimentações</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th></tr></thead><tbody>${linhas}</tbody></table>`;
  }

  function exportarPDF(rel) {
    const win = window.open('', '_blank');
    if (!win) { UI.toast('Permita pop-ups para gerar o PDF.', 'erro'); return; }
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Relatório financeiro · ${U.esc(rel.rotulo)}</title>
      <style>
        *{box-sizing:border-box}
        body{font-family:Inter,"Segoe UI",system-ui,sans-serif;color:#111;margin:32px;font-size:12px}
        h1{font-size:20px;margin:0 0 4px}
        .sub{color:#555;margin-bottom:20px}
        h2{font-size:14px;margin:24px 0 8px;border-bottom:1px solid #ddd;padding-bottom:6px}
        .cards{display:flex;gap:12px;margin:16px 0}
        .card{flex:1;border:1px solid #ddd;border-radius:8px;padding:10px}
        .card span{color:#666;font-size:10px;text-transform:uppercase;letter-spacing:.5px}
        .card strong{display:block;font-size:16px;margin-top:4px}
        table{width:100%;border-collapse:collapse;margin-bottom:8px}
        th,td{padding:6px 8px;border-bottom:1px solid #e5e5e5;text-align:left}
        th{background:#f4f4f4;font-size:10px;text-transform:uppercase;letter-spacing:.4px}
        .num{text-align:right}
        tfoot td{font-weight:700;border-top:2px solid #333}
        .rodape{margin-top:28px;color:#777;font-size:10px;border-top:1px solid #ddd;padding-top:8px}
        @page{margin:14mm}
      </style></head><body>
      <h1>Controle Financeiro Familiar — Relatório</h1>
      <div class="sub">Período: <strong>${U.esc(rel.rotulo)}</strong> · ${U.plural(rel.dias, 'dia', 'dias')} · Gerado em ${new Date().toLocaleString('pt-BR')}</div>
      <div class="cards">
        <div class="card"><span>Receitas</span><strong>${U.fmt(rel.totalReceitas)}</strong></div>
        <div class="card"><span>Despesas</span><strong>${U.fmt(rel.totalDespesas)}</strong></div>
        <div class="card"><span>Saldo</span><strong>${U.fmt(rel.saldo)}</strong></div>
        <div class="card"><span>Lançamentos</span><strong>${rel.receitas.length + rel.despesas.length}</strong></div>
      </div>
      ${tabelaCategorias(rel)}
      ${tabelaMovimentos(rel)}
      <div class="rodape">Documento gerado pelo sistema Controle Financeiro Familiar · Dados armazenados localmente no navegador · Valores em reais (BRL).</div>
      </body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 350);
  }

  function exportarExcel(rel) {
    const linhas = [
      ...rel.despesas.map((d) => [U.fmtData(d.data), 'Despesa', d.nome + (d.parcela ? ` (${d.parcela})` : ''), Cat.nomeD(d.categoria), Cat.nomePag(d.formaPagamento), d.valor]),
      ...rel.receitas.map((r) => [U.fmtData(r.data), 'Receita', r.descricao, Cat.nomeR(r.categoria), '—', Number(r.valor) || 0])
    ].sort((a, b) => (a[0] < b[0] ? 1 : -1));

    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8">
      <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
      <x:Name>Relatório</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
      </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
      <style>td,th{font-family:Calibri;font-size:11pt} th{background:#d9ead3;font-weight:bold}</style></head><body>
      <table>
        <tr><td colspan="6"><strong>Controle Financeiro Familiar — Relatório</strong></td></tr>
        <tr><td colspan="6">Período: ${U.esc(rel.rotulo)}</td></tr>
        <tr><td colspan="6">Gerado em ${new Date().toLocaleString('pt-BR')}</td></tr>
        <tr></tr>
        <tr><td><strong>Receitas</strong></td><td>${rel.totalReceitas}</td><td><strong>Despesas</strong></td><td>${rel.totalDespesas}</td><td><strong>Saldo</strong></td><td>${rel.saldo}</td></tr>
        <tr></tr>
        <tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th>Pagamento</th><th>Valor</th></tr>
        ${linhas.map((l) => `<tr><td>${U.esc(l[0])}</td><td>${U.esc(l[1])}</td><td>${U.esc(l[2])}</td><td>${U.esc(l[3])}</td><td>${U.esc(l[4])}</td><td>${String(l[5]).replace('.', ',')}</td></tr>`).join('')}
        <tr></tr>
        <tr><th>Categoria</th><th>Valor</th><th>Participação</th></tr>
        ${Object.entries(rel.porCategoria).sort((a, b) => b[1] - a[1]).map(([id, v]) => `<tr><td>${Cat.nomeD(id)}</td><td>${String(v.toFixed(2)).replace('.', ',')}</td><td>${U.pct(v, rel.totalDespesas).toFixed(1)}%</td></tr>`).join('')}
      </table></body></html>`;

    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-financeiro-${rel.inicio}-a-${rel.fim}.xls`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    UI.toast('Planilha Excel gerada.');
  }

  Router.registrar('relatorios', { render, after });

  return { render, after };
})();
