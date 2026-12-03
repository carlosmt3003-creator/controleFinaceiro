/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   reserva.js — Reserva financeira: meta, depósitos, retiradas e evolução.
   ========================================================================= */
'use strict';

const Reserva = (() => {

  function abrirMeta() {
    const meta = Fin.reservaMeta();
    UI.modal({
      titulo: 'Meta da reserva',
      subtitulo: 'Defina quanto a família quer acumular para emergências.',
      textoBotao: 'Salvar meta',
      corpo: UI.form([
        { nome: 'meta', rotulo: 'Valor da meta', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: meta ? String(meta).replace('.', ',') : '', span: 2, dica: 'Uma boa referência é acumular de 3 a 6 meses de despesas essenciais.' }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.meta);
        if (valor <= 0) throw new Error('Informe um valor de meta maior que zero.');
        await DB.setConfig('reserva_meta', valor);
        await DB.registrar('reserva', 'Meta atualizada', U.fmt(valor));
        await App.carregarEstado();
        await Router.render();
        UI.toast('Meta da reserva atualizada.');
      }
    });
  }

  function abrirMovimento(tipo) {
    UI.modal({
      titulo: tipo === 'retirada' ? 'Registrar retirada' : 'Registrar depósito',
      subtitulo: tipo === 'retirada' ? 'Use quando precisar resgatar parte da reserva.' : 'Guarde o excedente do mês para fortalecer a reserva.',
      textoBotao: tipo === 'retirada' ? 'Registrar retirada' : 'Registrar depósito',
      corpo: UI.form([
        { nome: 'valor', rotulo: 'Valor', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', span: 2 },
        { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, valor: U.hojeISO(), span: 2 },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, placeholder: 'Ex.: sobra do salário' }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        if (valor <= 0) throw new Error('Informe um valor maior que zero.');
        if (!dados.data) throw new Error('Informe a data.');
        if (tipo === 'retirada' && valor > Fin.reservaSaldo() + 0.005) {
          throw new Error(`A reserva tem apenas ${U.fmt(Fin.reservaSaldo())} disponíveis.`);
        }
        await App.salvar('reserva', {
          id: DB.novoId(),
          tipo,
          valor,
          data: dados.data,
          obs: dados.obs || '',
          criadoEm: new Date().toISOString()
        }, tipo === 'retirada' ? 'Retirada registrada.' : 'Depósito registrado.', 'reserva', tipo === 'retirada' ? 'Retirada da reserva' : 'Depósito na reserva');
      }
    });
  }

  function render() {
    const meta = Fin.reservaMeta();
    const saldo = Fin.reservaSaldo();
    const movimentos = [...App.state.reserva].sort((a, b) => (a.data < b.data ? 1 : -1));
    const depositos = App.state.reserva.filter((r) => r.tipo === 'deposito').reduce((s, r) => s + Number(r.valor || 0), 0);
    const retiradas = App.state.reserva.filter((r) => r.tipo === 'retirada').reduce((s, r) => s + Number(r.valor || 0), 0);
    const pct = meta ? U.pct(saldo, meta) : 0;
    const falta = Math.max(0, meta - saldo);

    const tresMeses = App.state.reserva
      .filter((r) => r.tipo === 'deposito' && r.data >= U.addMeses(U.mesAtual(), -3) + '-01')
      .reduce((s, r) => s + Number(r.valor || 0), 0);
    const mediaMensal = tresMeses / 3;
    const mesesParaMeta = mediaMensal > 0 ? Math.ceil(falta / mediaMensal) : null;

    const linhas = movimentos.map((m) => `<tr>
      <td><div class="celula-nome"><span class="celula-ico ${m.tipo === 'deposito' ? 'pos' : 'neg'}">${icone(m.tipo === 'deposito' ? 'upload' : 'download', 15)}</span>
        <div><strong>${m.tipo === 'deposito' ? 'Depósito' : 'Retirada'}</strong><small>${U.esc(m.obs || 'Sem observação')}</small></div></div></td>
      <td>${U.fmtData(m.data)}</td>
      <td class="num ${m.tipo === 'deposito' ? 'texto-pos' : 'texto-neg'}">${m.tipo === 'deposito' ? '+' : '−'} ${U.fmt(m.valor)}</td>
      <td class="col-acoes"><button class="icon-btn icon-btn--perigo" data-excluir="${m.id}" title="Excluir">${icone('lixeira', 16)}</button></td>
    </tr>`).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Reserva financeira',
        subtitulo: 'O colchão da família para imprevistos — acompanhe o quanto já foi conquistado.',
        acoes: `<button class="btn btn--ghost" id="meta-reserva">${icone('alvo', 16)} Definir meta</button>
          <button class="btn btn--ghost" id="nova-retirada">${icone('download', 16)} Retirada</button>
          <button class="btn btn--primary" id="novo-deposito">${icone('upload', 16)} Depósito</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Saldo da reserva', valor: U.fmt(saldo), iconeNome: 'reserva', tom: 'pos', detalhe: meta ? `${pct.toFixed(0)}% da meta de ${U.fmtCurto(meta)}` : 'Defina uma meta para acompanhar o progresso' })}
        ${UI.stat({ rotulo: 'Total depositado', valor: U.fmt(depositos), iconeNome: 'upload', detalhe: `${U.plural(App.state.reserva.filter((r) => r.tipo === 'deposito').length, 'depósito', 'depósitos')}` })}
        ${UI.stat({ rotulo: 'Total retirado', valor: U.fmt(retiradas), iconeNome: 'download', tom: retiradas > 0 ? 'neg' : '', detalhe: `${U.plural(App.state.reserva.filter((r) => r.tipo === 'retirada').length, 'retirada', 'retiradas')}` })}
        ${UI.stat({ rotulo: 'Falta para a meta', valor: meta ? U.fmt(falta) : '—', iconeNome: 'alvo', detalhe: mesesParaMeta ? `No ritmo atual (${U.fmt(mediaMensal)}/mês), cerca de ${mesesParaMeta} mês(es)` : 'Registre depósitos para projetar' })}
      </div>

      <section class="card card--destaque">
        <div class="card-corpo">
          <div class="reserva-topo">
            <div>
              <span class="reserva-rotulo">Progresso da meta</span>
              <strong class="reserva-valor">${U.fmt(saldo)} <small>de ${meta ? U.fmt(meta) : '— não definida —'}</small></strong>
            </div>
            <span class="reserva-pct">${meta ? pct.toFixed(0) + '%' : '—'}</span>
          </div>
          ${UI.barra(pct, pct >= 100 ? 'pos' : 'warn')}
          <div class="reserva-pe">
            <span>${meta ? (pct >= 100 ? 'Meta alcançada. Excelente trabalho!' : `Faltam ${U.fmt(falta)} para completar a reserva.`) : 'Defina uma meta para visualizar o progresso.'}</span>
            <span>${App.state.reserva.length} movimentação(ões)</span>
          </div>
        </div>
      </section>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Evolução da reserva</h2><span>Saldo acumulado nos últimos 12 meses</span></div></div>
          <div class="card-corpo"><div class="chart-caixa chart-caixa--alto"><canvas id="g-reserva" class="chart"></canvas></div></div>
        </section>
        <section class="card">
          <div class="card-cab"><div><h2>Movimentações</h2><span>Depósitos e retiradas</span></div></div>
          ${movimentos.length ? `<div class="tabela-rolagem tabela-curta"><table class="tabela">
            <thead><tr><th>Movimento</th><th>Data</th><th class="num">Valor</th><th></th></tr></thead>
            <tbody>${linhas}</tbody>
          </table></div>` : `<div class="card-corpo">${UI.vazio('reserva', 'Reserva vazia', 'Registre o primeiro depósito para começar a construir a reserva da família.', '<button class="btn btn--primary btn--sm" onclick="Reserva.abrirMovimento()">Registrar depósito</button>')}</div>`}
        </section>
      </div>
    `;
  }

  function after() {
    document.getElementById('meta-reserva')?.addEventListener('click', abrirMeta);
    document.getElementById('novo-deposito')?.addEventListener('click', () => abrirMovimento('deposito'));
    document.getElementById('nova-retirada')?.addEventListener('click', () => abrirMovimento('retirada'));

    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const m = App.state.reserva.find((r) => r.id === b.dataset.excluir);
      if (!m) return;
      const ok = await UI.confirmar({
        titulo: 'Excluir movimentação?',
        texto: `${m.tipo === 'deposito' ? 'O depósito' : 'A retirada'} de <strong>${U.fmt(m.valor)}</strong> em ${U.fmtData(m.data)} será removido do saldo da reserva.`,
        botao: 'Excluir movimentação'
      });
      if (ok) App.excluir('reserva', m.id, `${m.tipo} ${U.fmt(m.valor)}`, 'reserva');
    }));

    const pontos = [];
    let acumulado = 0;
    const primeiro = App.state.reserva.reduce((min, r) => (!min || r.data < min ? r.data : min), null);
    const inicio = primeiro ? U.mesDaData(primeiro) : U.addMeses(U.mesAtual(), -11);
    const base = Math.min(U.absMes(inicio), U.absMes(U.addMeses(U.mesAtual(), -11)));
    for (let i = 0; i <= 11; i++) {
      const m = U.mesDeAbs(base + i);
      App.state.reserva.forEach((r) => {
        if (U.mesDaData(r.data) === m) acumulado += (r.tipo === 'deposito' ? 1 : -1) * Number(r.valor || 0);
      });
      pontos.push({ mes: m, valor: acumulado });
    }

    const canvas = document.getElementById('g-reserva');
    if (canvas) {
      Chart.area(canvas, {
        labels: pontos.map((p) => U.mesLabelCurto(p.mes)),
        series: [{ nome: 'Reserva', cor: '#22d3ee', dados: pontos.map((p) => p.valor) }]
      });
    }
  }

  Router.registrar('reserva', { render, after });

  return { abrirMovimento, abrirMeta, render, after };
})();
