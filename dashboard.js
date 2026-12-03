/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   dashboard.js — Painel principal: indicadores, gráficos e alertas.
   ========================================================================= */
'use strict';

const Dashboard = (() => {
  let mes = U.mesAtual();

  function variacao(atual, anterior) {
    if (!anterior) return null;
    return ((atual - anterior) / anterior) * 100;
  }

  function card(titulo, corpo, extra) {
    return `<section class="card">
      <div class="card-cab">
        <div><h2>${titulo}</h2>${extra ? `<span>${extra}</span>` : ''}</div>
      </div>
      <div class="card-corpo">${corpo}</div>
    </section>`;
  }

  function alertas(resumo) {
    const itens = [];
    const hoje = U.hojeISO();

    Fin.contasPendentes(mes).forEach((c) => {
      const dias = U.diasAte(c.vencimento);
      if (dias < 0) {
        itens.push({ tipo: 'neg', ico: 'alerta', titulo: 'Conta atrasada', texto: `${c.nome} venceu em ${U.fmtData(c.vencimento)} · ${U.fmt(c.valor)}`, link: '#/contas' });
      } else if (dias <= 5) {
        itens.push({ tipo: 'warn', ico: 'relogio', titulo: dias === 0 ? 'Vence hoje' : `Vence em ${U.plural(dias, 'dia', 'dias')}`, texto: `${c.nome} · ${U.fmt(c.valor)}`, link: '#/contas' });
      }
    });

    const orcamentos = App.state.orcamentos.filter((o) => o.mes === mes);
    orcamentos.forEach((o) => {
      const gasto = resumo.porCategoria[o.categoria] || 0;
      if (Number(o.limite) > 0 && gasto > Number(o.limite)) {
        itens.push({ tipo: 'neg', ico: 'alvo', titulo: 'Orçamento estourado', texto: `${Cat.nomeD(o.categoria)}: ${U.fmt(gasto)} de ${U.fmt(o.limite)} planejados.`, link: '#/orcamento' });
      }
    });

    const faturasAbertas = App.state.cartoes
      .map((c) => ({ cartao: c, valor: Fin.fatura(c.id, mes), paga: Fin.faturaPaga(c.id, mes) }))
      .filter((f) => f.valor > 0 && !f.paga);
    if (faturasAbertas.length) {
      const total = faturasAbertas.reduce((s, f) => s + f.valor, 0);
      itens.push({ tipo: 'info', ico: 'cartoes', titulo: 'Faturas em aberto', texto: `${U.fmt(total)} em ${faturasAbertas.length} cartão(ões) neste mês.`, link: '#/cartoes' });
    }

    const dividasProximas = App.state.dividas.filter((d) => d.status !== 'quitada' && d.vencimento && U.diasAte(d.vencimento) <= 7);
    dividasProximas.forEach((d) => {
      itens.push({ tipo: 'warn', ico: 'dividas', titulo: 'Parcela de dívida', texto: `${d.credor} · ${U.fmt(d.valorParcela)} vence em ${U.fmtData(d.vencimento)}.`, link: '#/dividas' });
    });

    if (!itens.length) return '';
    return `<div class="alerta-lista">
      ${itens.slice(0, 4).map((a) => `<a href="${a.link}" class="alerta alerta--${a.tipo}">
        <span class="alerta-ico">${icone(a.ico, 18)}</span>
        <div><strong>${U.esc(a.titulo)}</strong><span>${U.esc(a.texto)}</span></div>
        ${icone('seta', 16)}
      </a>`).join('')}
    </div>`;
  }

  function onboarding() {
    return `<div class="boas-vindas">
      <div class="boas-icone">${icone('escudo', 30)}</div>
      <h1>Controle Financeiro Familiar</h1>
      <p>Seu sistema está pronto e os dados ficam salvos neste navegador. Comece cadastrando uma receita e uma despesa — ou carregue um cenário de exemplo para explorar todos os módulos antes de lançar seus dados reais.</p>
      <div class="boas-acoes">
        <button class="btn btn--primary" id="btn-demo">${icone('raio', 17)} Carregar dados de exemplo</button>
        <button class="btn btn--ghost" id="btn-receita">${icone('receitas', 17)} Cadastrar receita</button>
        <button class="btn btn--ghost" id="btn-despesa">${icone('despesas', 17)} Cadastrar despesa</button>
      </div>
      <small>Os dados de exemplo podem ser apagados em “Dados e backup”. Nada é enviado para a internet.</small>
    </div>`;
  }

  function render() {
    const vazio = !App.state.receitas.length && !App.state.despesas.length && !App.state.cartoes.length
      && !App.state.contas.length && !App.state.dividas.length;

    if (vazio) return onboarding();

    const r = Fin.resumoMes(mes);
    const anterior = Fin.resumoMes(U.addMeses(mes, -1));
    const cartoesLimite = App.state.cartoes.reduce((s, c) => s + (Number(c.limite) || 0), 0);
    const comprometido = r.faturas + r.dividasParcela + Fin.contasMes(mes).reduce((s, c) => s + (Number(c.valor) || 0), 0);
    const rendaComprometida = r.receitas ? (comprometido / r.receitas) * 100 : 0;
    const saldoDisponivel = r.receitas - r.pagas;
    const contasProximas = Fin.contasPendentes(mes).filter((c) => U.diasAte(c.vencimento) <= 7);
    const metaReserva = Fin.reservaMeta();
    const reserva = Fin.reservaSaldo();
    const totalDividas = Fin.totalDividas();
    const parcelasFuturas = Fin.parcelasFuturas(mes).reduce((s, p) => s + p.valor, 0);

    const stats = `<div class="grid grid--stats">
      ${UI.stat({
        rotulo: 'Receitas do mês', valor: U.fmt(r.receitas), iconeNome: 'receitas', tom: 'pos',
        detalhe: `vs. ${U.fmt(anterior.receitas)} no mês anterior`,
        variacao: variacao(r.receitas, anterior.receitas)
      })}
      ${UI.stat({
        rotulo: 'Despesas do mês', valor: U.fmt(r.despesas), iconeNome: 'despesas', tom: 'neg',
        detalhe: `${U.fmt(r.pagas)} pagas · ${U.fmt(r.previstas)} previstas`,
        variacao: variacao(r.despesas, anterior.despesas)
      })}
      ${UI.stat({
        rotulo: 'Saldo disponível', valor: U.fmt(saldoDisponivel), iconeNome: 'carteira',
        tom: saldoDisponivel >= 0 ? 'pos' : 'neg',
        detalhe: saldoDisponivel >= 0 ? 'Receitas menos despesas já pagas' : 'As despesas pagas superam as receitas'
      })}
      ${UI.stat({
        rotulo: 'Renda comprometida', valor: rendaComprometida.toFixed(0) + '%', iconeNome: 'grafico',
        tom: rendaComprometida > 50 ? 'neg' : rendaComprometida > 35 ? 'warn' : 'pos',
        detalhe: 'Faturas + parcelas de dívidas + contas fixas'
      })}
      ${UI.stat({
        rotulo: 'Total de dívidas', valor: U.fmt(totalDividas), iconeNome: 'dividas', tom: totalDividas > 0 ? 'neg' : '',
        detalhe: `${U.plural(App.state.dividas.filter((d) => d.status !== 'quitada').length, 'dívida ativa', 'dívidas ativas')} · ${U.fmt(r.dividasParcela)}/mês em parcelas`
      })}
      ${UI.stat({
        rotulo: 'Comprometido em cartões', valor: U.fmt(r.faturas), iconeNome: 'cartoes',
        detalhe: cartoesLimite ? `${U.pct(r.faturas, cartoesLimite).toFixed(0)}% do limite total de ${U.fmtCurto(cartoesLimite)}` : 'Nenhum cartão cadastrado'
      })}
      ${UI.stat({
        rotulo: 'Contas próximas', valor: String(contasProximas.length), iconeNome: 'calendario',
        tom: contasProximas.some((c) => U.diasAte(c.vencimento) < 0) ? 'neg' : contasProximas.length ? 'warn' : '',
        detalhe: contasProximas.length ? `${U.fmt(contasProximas.reduce((s, c) => s + Number(c.valor || 0), 0))} vencendo em até 7 dias` : 'Nada vencendo nos próximos 7 dias'
      })}
      ${UI.stat({
        rotulo: 'Economia acumulada', valor: U.fmt(reserva), iconeNome: 'reserva', tom: 'pos',
        detalhe: metaReserva ? `${U.pct(reserva, metaReserva).toFixed(0)}% da meta de ${U.fmtCurto(metaReserva)}` : 'Defina uma meta na Reserva'
      })}
    </div>`;

    const serie = Fin.serieMeses(6, mes);
    const labels = serie.map((s) => U.mesLabelCurto(s.mes));
    const idxAtual = serie.length - 1;

    const totalCategorias = Object.values(r.porCategoria).reduce((a, b) => a + b, 0);
    const categorias = Object.entries(r.porCategoria)
      .filter(([, v]) => v > 0.004)
      .sort((a, b) => b[1] - a[1]);
    const top = categorias.slice(0, 6);
    const resto = categorias.slice(6).reduce((s, [, v]) => s + v, 0);
    if (resto > 0) top.push(['__demais', resto]);
    const nomeCategoria = (id) => (id === '__demais' ? 'Demais categorias' : Cat.nomeD(id));
    const legenda = top.map(([id, v], i) => `
      <li><span class="legenda-cor" style="background:${Chart.CORES[i]}"></span>
        <span class="legenda-nome">${nomeCategoria(id)}</span>
        <span class="legenda-valor">${U.fmt(v)}</span>
        <span class="legenda-pct">${U.pct(v, totalCategorias).toFixed(0)}%</span>
      </li>`).join('');

    const graficoReceitasDespesas = card(
      'Receitas versus despesas',
      `<div class="legenda-chart">
        <span><i style="background:#10b981"></i>Receitas</span>
        <span><i style="background:#f43f5e"></i>Despesas</span>
      </div>
      <div class="chart-caixa"><canvas id="g-rx-desp" class="chart"></canvas></div>`,
      'Últimos 6 meses'
    );

    const graficoCategorias = card(
      'Despesas por categoria',
      totalCategorias > 0
        ? `<div class="chart-caixa chart-caixa--rosca"><canvas id="g-categorias" class="chart"></canvas></div>
           <ul class="legenda">${legenda}</ul>`
        : UI.vazio('grafico', 'Sem despesas no mês', 'Os gastos por categoria aparecem aqui quando você registrar despesas.', ''),
      U.mesLabel(mes, true)
    );

    const graficoEvolucao = card(
      'Evolução financeira',
      `<div class="legenda-chart">
        <span><i style="background:#34d399"></i>Saldo acumulado</span>
      </div>
      <div class="chart-caixa"><canvas id="g-evolucao" class="chart"></canvas></div>`,
      'Saldo acumulado dos últimos 6 meses'
    );

    const graficoComparacao = card(
      'Comparação entre meses',
      `<div class="chart-caixa"><canvas id="g-comparacao" class="chart"></canvas></div>
       <div class="comparativo">
        ${serie.map((s) => {
          const v = variacao(s.despesas, (() => {
            const ant = Fin.resumoMes(U.addMeses(s.mes, -1));
            return ant.despesas;
          })());
          const cls = v === null ? 'neutra' : v > 0 ? 'alta' : 'baixa';
          return `<div class="comparativo-item"><span>${U.mesLabelCurto(s.mes)}</span>
            <strong>${U.fmtCurto(s.despesas)}</strong>
            <em class="variacao variacao--${cls}">${v === null ? '—' : (v > 0 ? '+' : '') + v.toFixed(0) + '%'}</em></div>`;
        }).join('')}
       </div>`,
      'Despesas por mês'
    );

    const serieReserva = [];
    let acumulado = 0;
    for (let i = 5; i >= 0; i--) {
      const m = U.addMeses(mes, -i);
      App.state.reserva.forEach((x) => {
        if (U.mesDaData(x.data) === m) {
          if (x.tipo === 'deposito') acumulado += Number(x.valor) || 0;
          if (x.tipo === 'retirada') acumulado -= Number(x.valor) || 0;
        }
      });
      serieReserva.push({ mes: m, valor: acumulado });
    }

    const graficoEconomia = card(
      'Evolução da economia',
      `<div class="chart-caixa"><canvas id="g-economia" class="chart"></canvas></div>
       <div class="nota-chart">Saldo da reserva: ${U.fmt(reserva)}${metaReserva ? ` · meta ${U.fmt(metaReserva)}` : ''}</div>`,
      'Reserva financeira'
    );

    const contas = Fin.contasMes(mes).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)).slice(0, 5);
    const listaContas = card(
      'Contas do mês',
      contas.length
        ? `<ul class="lista-simples">${contas.map((c) => {
            const st = Fin.statusConta(c);
            return `<li><div><strong>${U.esc(c.nome)}</strong><span>${U.fmtData(c.vencimento)} · ${Cat.nomeD(c.categoria)}</span></div>
              <div class="lista-dir"><span class="num">${U.fmt(c.valor)}</span>${UI.badge(st.texto, st.tipo)}</div></li>`;
          }).join('')}</ul>
          <a href="#/contas" class="link-rodape">Ver todas as contas ${icone('seta', 14)}</a>`
        : UI.vazio('contas', 'Nenhuma conta neste mês', 'Cadastre água, energia, aluguel e outras contas para receber alertas de vencimento.', '<a href="#/contas" class="btn btn--primary btn--sm">Cadastrar conta</a>'),
      U.mesLabel(mes, true)
    );

    const lancamentos = [
      ...App.state.despesas.map((d) => ({ ...d, _tipo: 'despesa' })),
      ...App.state.receitas.map((d) => ({ ...d, _tipo: 'receita' }))
    ].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)).slice(0, 8);

    const recentes = card(
      'Últimos lançamentos',
      lancamentos.length
        ? `<div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Lançamento</th><th class="col-oculta">Categoria</th><th>Data</th><th class="num">Valor</th></tr></thead>
            <tbody>${lancamentos.map((l) => `
              <tr>
                <td><div class="celula-nome"><span class="celula-ico ${l._tipo === 'receita' ? 'pos' : 'neg'}">${icone(l._tipo === 'receita' ? 'receitas' : 'despesas', 15)}</span>
                  <div><strong>${U.esc(l.nome || l.descricao)}</strong><small>${l._tipo === 'receita' ? 'Receita' : Cat.nomePag(l.formaPagamento)}${l.parcelas > 1 ? ` · ${l.parcelas}x` : ''}</small></div></div></td>
                <td class="col-oculta">${U.esc(l._tipo === 'receita' ? Cat.nomeR(l.categoria) : Cat.nomeD(l.categoria))}</td>
                <td>${U.fmtData(l.data)}</td>
                <td class="num ${l._tipo === 'receita' ? 'texto-pos' : 'texto-neg'}">${l._tipo === 'receita' ? '+' : '−'} ${U.fmt(l.valor)}</td>
              </tr>`).join('')}</tbody>
          </table></div>
          <a href="#/despesas" class="link-rodape">Ver todas as movimentações ${icone('seta', 14)}</a>`
        : UI.vazio('receitas', 'Nenhum lançamento ainda', 'Comece registrando uma receita ou uma despesa.', '<a href="#/despesas" class="btn btn--primary btn--sm">Nova despesa</a>'),
      ''
    );

    return `
      ${UI.cabecalho({
        titulo: 'Painel financeiro',
        subtitulo: `Visão consolidada de <strong>${U.mesLabel(mes, true)}</strong> · atualizado automaticamente`,
        acoes: `${UI.seletorMes('mes-painel', mes)}
          <button class="btn btn--primary" id="btn-nova-despesa">${icone('maisCirculo', 17)} Novo lançamento</button>`
      })}
      ${alertas(r)}
      ${stats}
      <div class="grid grid--2-1">${graficoReceitasDespesas}${graficoCategorias}</div>
      <div class="grid grid--2">${graficoEvolucao}${graficoComparacao}</div>
      <div class="grid grid--2">${graficoEconomia}${listaContas}</div>
      ${recentes}
      ${parcelasFuturas > 0 ? `<div class="rodape-info">${icone('info', 15)} Existem ${U.fmt(parcelasFuturas)} comprometidos em parcelas de cartão para os próximos meses.</div>` : ''}
    `;
  }

  function after() {
    const serie = Fin.serieMeses(6, mes);
    const labels = serie.map((s) => U.mesLabelCurto(s.mes));

    const el1 = document.getElementById('g-rx-desp');
    if (el1) {
      Chart.agrupadas(el1, {
        labels,
        series: [
          { nome: 'Receitas', cor: '#10b981', dados: serie.map((s) => s.receitas) },
          { nome: 'Despesas', cor: '#f43f5e', dados: serie.map((s) => s.despesas) }
        ]
      });
    }

    const r = Fin.resumoMes(mes);
    const categorias = Object.entries(r.porCategoria).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
    const top = categorias.slice(0, 6);
    const resto = categorias.slice(6).reduce((s, [, v]) => s + v, 0);
    if (resto > 0) top.push(['__demais', resto]);
    const el2 = document.getElementById('g-categorias');
    if (el2) {
      Chart.rosca(el2, {
        labels: top.map(([id]) => (id === '__demais' ? 'Demais categorias' : Cat.nomeD(id))),
        valores: top.map(([, v]) => v),
        rotuloCentro: 'Despesas'
      });
    }

    const saldo = Fin.saldoAcumulado(6, mes);
    const el3 = document.getElementById('g-evolucao');
    if (el3) {
      Chart.area(el3, {
        labels: saldo.map((s) => U.mesLabelCurto(s.mes)),
        series: [{ nome: 'Saldo acumulado', cor: '#34d399', dados: saldo.map((s) => s.valor) }]
      });
    }

    const el4 = document.getElementById('g-comparacao');
    if (el4) {
      Chart.barras(el4, {
        labels,
        destaque: 5,
        series: [{ nome: 'Despesas', cor: '#f43f5e', dados: serie.map((s) => s.despesas) }]
      });
    }

    const serieReserva = [];
    let acumulado = 0;
    for (let i = 5; i >= 0; i--) {
      const m = U.addMeses(mes, -i);
      App.state.reserva.forEach((x) => {
        if (U.mesDaData(x.data) === m) {
          if (x.tipo === 'deposito') acumulado += Number(x.valor) || 0;
          if (x.tipo === 'retirada') acumulado -= Number(x.valor) || 0;
        }
      });
      serieReserva.push({ mes: m, valor: acumulado });
    }
    const el5 = document.getElementById('g-economia');
    if (el5) {
      Chart.area(el5, {
        labels: serieReserva.map((s) => U.mesLabelCurto(s.mes)),
        series: [{ nome: 'Reserva', cor: '#22d3ee', dados: serieReserva.map((s) => s.valor) }]
      });
    }

    UI.ligarSeletorMes('mes-painel', (novo) => { mes = novo; Router.render(); });

    const btnDespesa = document.getElementById('btn-nova-despesa');
    if (btnDespesa) btnDespesa.addEventListener('click', () => Despesas.abrirForm());
    const btnDemo = document.getElementById('btn-demo');
    if (btnDemo) btnDemo.addEventListener('click', () => Demo.carregar());
    const btnReceita = document.getElementById('btn-receita');
    if (btnReceita) btnReceita.addEventListener('click', () => Receitas.abrirForm());
    const btnDespesa2 = document.getElementById('btn-despesa');
    if (btnDespesa2) btnDespesa2.addEventListener('click', () => Despesas.abrirForm());
  }

  Router.registrar('dashboard', { render, after });

  return { render, after };
})();
