/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   dividas.js — Dívidas, parcelas, pagamentos e evolução da quitação.
   ========================================================================= */
'use strict';

const Dividas = (() => {

  function abrirForm(divida) {
    const editando = !!divida;
    UI.modal({
      titulo: editando ? 'Editar dívida' : 'Nova dívida',
      subtitulo: 'Registre credor, juros e parcelas para acompanhar a quitação.',
      tamanho: 'lg',
      textoBotao: editando ? 'Salvar alterações' : 'Cadastrar dívida',
      corpo: UI.form([
        { nome: 'credor', rotulo: 'Credor', tipo: 'text', obrigatorio: true, placeholder: 'Banco, loja, pessoa...', valor: divida?.credor || '' },
        { nome: 'descricao', rotulo: 'Descrição', tipo: 'text', placeholder: 'Ex.: Empréstimo pessoal', valor: divida?.descricao || '' },
        { nome: 'valorOriginal', rotulo: 'Valor original', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: divida ? String(divida.valorOriginal).replace('.', ',') : '' },
        { nome: 'saldo', rotulo: 'Saldo restante', tipo: 'numero', prefixo: true, placeholder: 'Deixe vazio para usar o valor original', valor: divida ? String(divida.saldo).replace('.', ',') : '' },
        { nome: 'juros', rotulo: 'Juros (% ao mês)', tipo: 'numero', placeholder: '0,00', valor: divida ? String(divida.juros).replace('.', ',') : '0' },
        { nome: 'parcelas', rotulo: 'Quantidade de parcelas', tipo: 'number', min: 1, obrigatorio: true, valor: divida?.parcelas || 12 },
        { nome: 'valorParcela', rotulo: 'Valor da parcela', tipo: 'numero', prefixo: true, placeholder: '0,00', valor: divida ? String(divida.valorParcela).replace('.', ',') : '' },
        { nome: 'vencimento', rotulo: 'Próximo vencimento', tipo: 'date', obrigatorio: true, valor: divida?.vencimento || U.vencimentoNoMes(U.mesAtual(), 10) },
        { nome: 'status', rotulo: 'Status', tipo: 'select', opcoes: [{ v: 'ativa', t: 'Ativa' }, { v: 'negociacao', t: 'Em negociação' }, { v: 'quitada', t: 'Quitada' }], valor: divida?.status || 'ativa' },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, valor: divida?.obs || '' }
      ]),
      aoEnviar: async (dados) => {
        const original = U.numero(dados.valorOriginal);
        const saldo = dados.saldo ? U.numero(dados.saldo) : original;
        const parcela = U.numero(dados.valorParcela);
        const parcelas = Math.max(1, parseInt(dados.parcelas, 10) || 1);
        if (!dados.credor) throw new Error('Informe o credor.');
        if (original <= 0) throw new Error('O valor original deve ser maior que zero.');
        if (saldo < 0) throw new Error('O saldo não pode ser negativo.');
        if (!dados.vencimento) throw new Error('Informe o vencimento.');
        if (saldo > original) throw new Error('O saldo restante não pode ser maior que o valor original.');

        await App.salvar('dividas', {
          id: divida?.id || DB.novoId(),
          credor: dados.credor,
          descricao: dados.descricao || '',
          valorOriginal: original,
          saldo,
          juros: U.numero(dados.juros),
          parcelas,
          valorParcela: parcela || Math.round((saldo / parcelas) * 100) / 100,
          vencimento: dados.vencimento,
          status: saldo <= 0.009 ? 'quitada' : dados.status,
          obs: dados.obs || '',
          criadoEm: divida?.criadoEm || new Date().toISOString()
        }, editando ? 'Dívida atualizada.' : 'Dívida cadastrada.', 'dividas', editando ? 'Edição de dívida' : 'Nova dívida');
      }
    });
  }

  function abrirPagamento(divida) {
    UI.modal({
      titulo: 'Registrar pagamento de parcela',
      subtitulo: `${divida.credor} · saldo atual ${U.fmt(divida.saldo)}`,
      textoBotao: 'Registrar pagamento',
      corpo: UI.form([
        { nome: 'valor', rotulo: 'Valor pago', tipo: 'numero', prefixo: true, obrigatorio: true, valor: String(Math.min(divida.valorParcela, divida.saldo)).replace('.', ',') },
        { nome: 'data', rotulo: 'Data do pagamento', tipo: 'date', obrigatorio: true, valor: U.hojeISO() },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2 }
      ]),
      aoEnviar: async (dados) => {
        await App.pagarParcelaDivida(divida.id, dados.valor, dados.data, dados.obs);
      }
    });
  }

  function abrirHistorico(divida) {
    const pagamentos = App.state.pagamentosDivida
      .filter((p) => p.dividaId === divida.id)
      .sort((a, b) => (a.data < b.data ? 1 : -1));

    const totalPago = pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);

    UI.modal({
      titulo: 'Histórico de pagamentos',
      subtitulo: `${divida.credor}${divida.descricao ? ' · ' + divida.descricao : ''}`,
      textoBotao: 'Fechar',
      tamanho: 'md',
      corpo: pagamentos.length
        ? `<div class="hist-resumo">
            <div><span>Total pago</span><strong class="texto-pos">${U.fmt(totalPago)}</strong></div>
            <div><span>Saldo restante</span><strong>${U.fmt(divida.saldo)}</strong></div>
            <div><span>Parcelas</span><strong>${pagamentos.length}</strong></div>
          </div>
          <div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Data</th><th>Observação</th><th class="num">Valor</th><th></th></tr></thead>
            <tbody>${pagamentos.map((p) => `<tr>
              <td>${U.fmtData(p.data)}</td>
              <td>${U.esc(p.obs || '—')}</td>
              <td class="num">${U.fmt(p.valor)}</td>
              <td class="col-acoes"><button class="icon-btn icon-btn--perigo" data-excluir-pgto="${p.id}" title="Excluir pagamento">${icone('lixeira', 15)}</button></td>
            </tr>`).join('')}</tbody>
          </table></div>`
        : UI.vazio('relogio', 'Nenhum pagamento registrado', 'Os pagamentos aparecem aqui conforme você registra as parcelas.', ''),
      aoEnviar: async () => {},
      aoAbrir: (overlay) => {
        const botao = overlay.querySelector('button[type=submit]');
        botao.textContent = 'Fechar';
        botao.classList.remove('btn--primary');
        botao.classList.add('btn--ghost');
        overlay.querySelectorAll('[data-excluir-pgto]').forEach((b) => b.addEventListener('click', async () => {
          const p = App.state.pagamentosDivida.find((x) => x.id === b.dataset.excluirPgto);
          if (!p) return;
          const ok = await UI.confirmar({
            titulo: 'Excluir pagamento?',
            texto: `O pagamento de <strong>${U.fmt(p.valor)}</strong> em ${U.fmtData(p.data)} será removido e o saldo da dívida será recalculado.`,
            botao: 'Excluir pagamento'
          });
          if (ok) {
            const d = App.state.dividas.find((x) => x.id === divida.id);
            await DB.del('pagamentosDivida', p.id);
            await DB.put('dividas', {
              ...d,
              saldo: Math.round((Number(d.saldo) + Number(p.valor)) * 100) / 100,
              status: d.status === 'quitada' ? 'ativa' : d.status
            });
            await DB.registrar('dividas', 'Pagamento removido', `${d.credor} · ${U.fmt(p.valor)}`);
            await App.carregarEstado();
            await Router.render();
            UI.fecharModal();
            UI.toast('Pagamento removido e saldo recalculado.', 'info');
          }
        }));
      }
    });
  }

  function render() {
    const dividas = [...App.state.dividas].sort((a, b) => (b.saldo > a.saldo ? 1 : -1));
    const ativas = dividas.filter((d) => d.status !== 'quitada');
    const totalSaldo = ativas.reduce((s, d) => s + Number(d.saldo || 0), 0);
    const totalOriginal = dividas.reduce((s, d) => s + Number(d.valorOriginal || 0), 0);
    const totalPago = dividas.reduce((s, d) => s + Math.max(0, Number(d.valorOriginal) - Number(d.saldo)), 0);
    const parcelaMensal = ativas.reduce((s, d) => s + Number(d.valorParcela || 0), 0);
    const jurosMedio = ativas.length ? ativas.reduce((s, d) => s + Number(d.juros || 0), 0) / ativas.length : 0;

    const cards = dividas.map((d) => {
      const pago = Math.max(0, Number(d.valorOriginal) - Number(d.saldo));
      const pct = U.pct(pago, Number(d.valorOriginal) || 1);
      const quitada = d.status === 'quitada' || Number(d.saldo) <= 0.009;
      const dias = d.vencimento ? U.diasAte(d.vencimento) : null;
      return `<article class="card card--divida">
        <div class="divida-topo">
          <div class="divida-credor">
            <span class="divida-ico ${quitada ? 'pos' : 'neg'}">${icone(quitada ? 'check' : 'dividas', 18)}</span>
            <div><strong>${U.esc(d.credor)}</strong><small>${U.esc(d.descricao || 'Dívida')}</small></div>
          </div>
          ${UI.badge(quitada ? 'Quitada' : d.status === 'negociacao' ? 'Em negociação' : 'Ativa', quitada ? 'ok' : d.status === 'negociacao' ? 'warn' : 'neg')}
        </div>
        <div class="divida-valores">
          <div><span>Saldo restante</span><strong class="${quitada ? 'texto-pos' : 'texto-neg'}">${U.fmt(d.saldo)}</strong></div>
          <div><span>Valor original</span><strong>${U.fmt(d.valorOriginal)}</strong></div>
        </div>
        ${UI.barra(pct, quitada ? 'pos' : 'warn')}
        <div class="divida-progresso"><span>${pct.toFixed(0)}% quitado</span><span>${U.fmt(pago)} pagos</span></div>
        <div class="divida-detalhes">
          <div><span>Parcela</span><strong>${U.fmt(d.valorParcela)}</strong></div>
          <div><span>Parcelas</span><strong>${d.parcelas}x</strong></div>
          <div><span>Juros</span><strong>${Number(d.juros || 0).toFixed(2).replace('.', ',')}%</strong></div>
          <div><span>Vencimento</span><strong>${quitada ? '—' : U.fmtData(d.vencimento)}</strong></div>
        </div>
        ${!quitada && dias !== null ? `<div class="divida-alerta ${dias < 0 ? 'texto-neg' : dias <= 5 ? 'texto-warn' : 'texto-suave'}">
          ${icone('relogio', 14)} ${dias < 0 ? `Parcela vencida há ${Math.abs(dias)} dia(s)` : dias === 0 ? 'Parcela vence hoje' : `Próxima parcela em ${dias} dia(s)`}
        </div>` : ''}
        <div class="divida-acoes">
          ${!quitada ? `<button class="btn btn--primary btn--sm" data-pagar="${d.id}">Pagar parcela</button>` : ''}
          <button class="btn btn--ghost btn--sm" data-historico="${d.id}">Histórico</button>
          <button class="icon-btn" data-editar="${d.id}" title="Editar">${icone('editar', 16)}</button>
          <button class="icon-btn icon-btn--perigo" data-excluir="${d.id}" title="Excluir">${icone('lixeira', 16)}</button>
        </div>
      </article>`;
    }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Dívidas',
        subtitulo: 'Acompanhe o saldo restante e a evolução da quitação mês a mês.',
        acoes: `<button class="btn btn--primary" id="nova-divida">${icone('maisCirculo', 17)} Nova dívida</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Saldo devedor total', valor: U.fmt(totalSaldo), iconeNome: 'dividas', tom: 'neg', detalhe: `${U.plural(ativas.length, 'dívida ativa', 'dívidas ativas')}` })}
        ${UI.stat({ rotulo: 'Já pago', valor: U.fmt(totalPago), iconeNome: 'check', tom: 'pos', detalhe: `${U.pct(totalPago, totalOriginal || 1).toFixed(0)}% do valor original de ${U.fmtCurto(totalOriginal)}` })}
        ${UI.stat({ rotulo: 'Parcelas por mês', valor: U.fmt(parcelaMensal), iconeNome: 'calendario', detalhe: 'Comprometimento mensal com dívidas' })}
        ${UI.stat({ rotulo: 'Juros médio', valor: jurosMedio.toFixed(2).replace('.', ',') + '%', iconeNome: 'grafico', tom: jurosMedio > 5 ? 'warn' : '', detalhe: 'Média das dívidas ativas (ao mês)' })}
      </div>

      <section class="card">
        <div class="card-cab"><div><h2>Evolução da quitação</h2><span>Saldo devedor total nos últimos 6 meses</span></div></div>
        <div class="card-corpo"><div class="chart-caixa chart-caixa--alto"><canvas id="g-dividas" class="chart"></canvas></div></div>
      </section>

      ${dividas.length ? `<div class="grid grid--2">${cards}</div>`
        : UI.vazio('dividas', 'Nenhuma dívida cadastrada', 'Cadastre dívidas para acompanhar juros, parcelas e a evolução da quitação.', '<button class="btn btn--primary" onclick="Dividas.abrirForm()">Cadastrar dívida</button>')}
    `;
  }

  function after() {
    document.getElementById('nova-divida')?.addEventListener('click', () => abrirForm());

    document.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => {
      const d = App.state.dividas.find((x) => x.id === b.dataset.pagar);
      if (d) abrirPagamento(d);
    }));
    document.querySelectorAll('[data-historico]').forEach((b) => b.addEventListener('click', () => {
      const d = App.state.dividas.find((x) => x.id === b.dataset.historico);
      if (d) abrirHistorico(d);
    }));
    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      abrirForm(App.state.dividas.find((d) => d.id === b.dataset.editar));
    }));
    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const d = App.state.dividas.find((x) => x.id === b.dataset.excluir);
      if (!d) return;
      const ok = await UI.confirmar({
        titulo: 'Excluir dívida?',
        texto: `A dívida com <strong>${U.esc(d.credor)}</strong> e todo o histórico de pagamentos dela serão removidos.`,
        botao: 'Excluir dívida'
      });
      if (ok) {
        for (const p of App.state.pagamentosDivida.filter((x) => x.dividaId === d.id)) await DB.del('pagamentosDivida', p.id);
        await App.excluir('dividas', d.id, d.credor, 'dividas');
      }
    }));

    const pontos = [];
    for (let i = 5; i >= 0; i--) {
      const m = U.addMeses(U.mesAtual(), -i);
      const fim = `${m}-${String(U.diasNoMes(m)).padStart(2, '0')}`;
      let saldo = 0;
      App.state.dividas.forEach((d) => {
        let s = Number(d.saldo) || 0;
        App.state.pagamentosDivida
          .filter((p) => p.dividaId === d.id && p.data > fim)
          .forEach((p) => { s += Number(p.valor) || 0; });
        saldo += s;
      });
      pontos.push({ mes: m, valor: saldo });
    }

    const canvas = document.getElementById('g-dividas');
    if (canvas) {
      Chart.area(canvas, {
        labels: pontos.map((p) => U.mesLabelCurto(p.mes)),
        series: [{ nome: 'Saldo devedor', cor: '#f43f5e', dados: pontos.map((p) => p.valor) }]
      });
    }
  }

  Router.registrar('dividas', { render, after });

  return { abrirForm, render, after };
})();
