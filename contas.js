/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   contas.js — Contas a pagar: água, energia, internet, aluguel, telefone.
   ========================================================================= */
'use strict';

const Contas = (() => {
  const estado = { mes: U.mesAtual(), status: '' };

  const CATEGORIAS_CONTAS = ['agua', 'energia', 'internet', 'moradia', 'transporte', 'outros'];

  function abrirForm(conta) {
    const editando = !!conta;
    UI.modal({
      titulo: editando ? 'Editar conta' : 'Nova conta a pagar',
      subtitulo: 'Contas pagas são lançadas automaticamente nas despesas, sem duplicar o valor.',
      textoBotao: editando ? 'Salvar alterações' : 'Cadastrar conta',
      corpo: UI.form([
        { nome: 'nome', rotulo: 'Nome da conta', tipo: 'text', obrigatorio: true, span: 2, placeholder: 'Ex.: Conta de energia', valor: conta?.nome || '' },
        { nome: 'valor', rotulo: 'Valor', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: conta ? String(conta.valor).replace('.', ',') : '' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: CATEGORIAS_CONTAS.map((id) => ({ v: id, t: Cat.nomeD(id) })), valor: conta?.categoria || 'energia' },
        { nome: 'vencimento', rotulo: 'Vencimento', tipo: 'date', obrigatorio: true, valor: conta?.vencimento || U.vencimentoNoMes(estado.mes, 10) },
        { nome: 'recorrencia', rotulo: 'Recorrência', tipo: 'select', opcoes: UI.opcoes(RECORRENCIAS.filter((r) => r.id !== 'semanal')), valor: conta?.recorrencia || 'mensal', dica: 'Contas mensais são recriadas automaticamente a cada mês.' },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, valor: conta?.obs || '' }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        if (!dados.nome) throw new Error('Informe o nome da conta.');
        if (valor <= 0) throw new Error('O valor deve ser maior que zero.');
        if (!dados.vencimento) throw new Error('Informe a data de vencimento.');

        await App.salvar('contas', {
          id: conta?.id || DB.novoId(),
          nome: dados.nome,
          categoria: dados.categoria,
          valor,
          vencimento: dados.vencimento,
          status: conta?.status || 'pendente',
          dataPagamento: conta?.dataPagamento || null,
          recorrencia: dados.recorrencia,
          obs: dados.obs || '',
          criadoEm: conta?.criadoEm || new Date().toISOString()
        }, editando ? 'Conta atualizada.' : 'Conta cadastrada.', 'contas', editando ? 'Edição de conta' : 'Nova conta');
      }
    });
  }

  function abrirPagamento(conta) {
    UI.modal({
      titulo: 'Registrar pagamento',
      subtitulo: conta.nome,
      textoBotao: 'Confirmar pagamento',
      corpo: UI.form([
        { nome: 'valor', rotulo: 'Valor pago', tipo: 'numero', prefixo: true, obrigatorio: true, valor: String(conta.valor).replace('.', ','), dica: 'Ajuste se a conta veio com valor diferente do previsto.' },
        { nome: 'data', rotulo: 'Data do pagamento', tipo: 'date', obrigatorio: true, valor: U.hojeISO() },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, valor: conta.obs || '' }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        if (valor <= 0) throw new Error('Informe um valor válido.');
        if (valor !== Number(conta.valor)) {
          await DB.put('contas', { ...conta, valor, obs: dados.obs || conta.obs });
        }
        await App.pagarConta(conta.id, dados.data);
        if (dados.obs && dados.obs !== conta.obs) {
          const atualizada = App.state.contas.find((c) => c.id === conta.id);
          if (atualizada) await DB.put('contas', { ...atualizada, obs: dados.obs });
          await App.carregarEstado();
        }
        UI.toast('Pagamento registrado e lançado nas despesas.');
      }
    });
  }

  function lista() {
    return Fin.contasMes(estado.mes)
      .filter((c) => {
        if (estado.status === 'pendente') return c.status !== 'pago';
        if (estado.status === 'pago') return c.status === 'pago';
        if (estado.status === 'atrasada') return c.status !== 'pago' && U.diasAte(c.vencimento) < 0;
        return true;
      })
      .sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1));
  }

  function render() {
    const contas = lista();
    const todasMes = Fin.contasMes(estado.mes);
    const total = todasMes.reduce((s, c) => s + Number(c.valor || 0), 0);
    const pago = todasMes.filter((c) => c.status === 'pago').reduce((s, c) => s + Number(c.valor || 0), 0);
    const pendente = total - pago;
    const atrasadas = todasMes.filter((c) => c.status !== 'pago' && U.diasAte(c.vencimento) < 0);

    const alertas = todasMes.filter((c) => c.status !== 'pago' && U.diasAte(c.vencimento) <= 5);
    const blocoAlertas = alertas.length ? `<div class="alerta-lista">
      ${alertas.sort((a, b) => U.diasAte(a.vencimento) - U.diasAte(b.vencimento)).map((c) => {
        const dias = U.diasAte(c.vencimento);
        return `<div class="alerta alerta--${dias < 0 ? 'neg' : 'warn'}">
          <span class="alerta-ico">${icone(dias < 0 ? 'alerta' : 'relogio', 18)}</span>
          <div><strong>${dias < 0 ? 'Conta atrasada' : dias === 0 ? 'Vence hoje' : `Vence em ${U.plural(dias, 'dia', 'dias')}`}</strong>
            <span>${U.esc(c.nome)} · ${U.fmt(c.valor)} · vencimento ${U.fmtData(c.vencimento)}</span></div>
          <button class="btn btn--sm btn--primary" data-pagar="${c.id}">Pagar</button>
        </div>`;
      }).join('')}
    </div>` : '';

    const linhas = contas.map((c) => {
      const st = Fin.statusConta(c);
      return `<tr>
        <td><div class="celula-nome">
          <span class="celula-ico">${Cat.iconeD(c.categoria)}</span>
          <div><strong>${U.esc(c.nome)}</strong><small>${c.recorrencia === 'mensal' ? 'Mensal' : c.recorrencia === 'anual' ? 'Anual' : 'Avulsa'}${c.obs ? ' · ' + U.esc(c.obs) : ''}</small></div>
        </div></td>
        <td class="col-oculta">${Cat.nomeD(c.categoria)}</td>
        <td class="col-oculta2">${U.fmtData(c.vencimento)}</td>
        <td>${UI.badge(st.texto, st.tipo)}</td>
        <td class="col-oculta">${c.status === 'pago' ? U.fmtData(c.dataPagamento) : '—'}</td>
        <td class="num">${U.fmt(c.valor)}</td>
        <td class="col-acoes">
          ${c.status === 'pago'
            ? `<button class="btn btn--sm btn--ghost" data-reabrir="${c.id}">Reabrir</button>`
            : `<button class="btn btn--sm btn--primary" data-pagar="${c.id}">Pagar</button>`}
          <button class="icon-btn" data-editar="${c.id}" title="Editar">${icone('editar', 16)}</button>
          <button class="icon-btn icon-btn--perigo" data-excluir="${c.id}" title="Excluir">${icone('lixeira', 16)}</button>
        </td>
      </tr>`;
    }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Contas a pagar',
        subtitulo: 'Água, energia, internet, aluguel e financiamentos com alertas de vencimento.',
        acoes: `${UI.seletorMes('mes-contas', estado.mes)}<button class="btn btn--primary" id="nova-conta">${icone('maisCirculo', 17)} Nova conta</button>`
      })}
      ${blocoAlertas}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Total do mês', valor: U.fmt(total), iconeNome: 'contas', detalhe: U.plural(todasMes.length, 'conta', 'contas') })}
        ${UI.stat({ rotulo: 'Já pago', valor: U.fmt(pago), iconeNome: 'check', tom: 'pos', detalhe: `${U.pct(pago, total || 1).toFixed(0)}% quitado` })}
        ${UI.stat({ rotulo: 'Em aberto', valor: U.fmt(pendente), iconeNome: 'relogio', tom: pendente > 0 ? 'warn' : '', detalhe: 'Previsto para este mês' })}
        ${UI.stat({ rotulo: 'Atrasadas', valor: String(atrasadas.length), iconeNome: 'alerta', tom: atrasadas.length ? 'neg' : 'pos', detalhe: atrasadas.length ? `${U.fmt(atrasadas.reduce((s, c) => s + Number(c.valor || 0), 0))} em atraso` : 'Nenhuma conta atrasada' })}
      </div>

      <section class="card">
        <div class="filtros">
          <div class="filtro-titulo">${icone('calendario', 16)} ${U.mesLabel(estado.mes, true)}</div>
          <select id="filtro-status-contas" aria-label="Status">
            <option value="">Todas as contas</option>
            <option value="pendente" ${estado.status === 'pendente' ? 'selected' : ''}>Em aberto</option>
            <option value="pago" ${estado.status === 'pago' ? 'selected' : ''}>Pagas</option>
            <option value="atrasada" ${estado.status === 'atrasada' ? 'selected' : ''}>Atrasadas</option>
          </select>
        </div>

        ${contas.length ? `<div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Conta</th><th class="col-oculta">Categoria</th><th class="col-oculta2">Vencimento</th><th>Status</th><th class="col-oculta">Pagamento</th><th class="num">Valor</th><th></th></tr></thead>
          <tbody>${linhas}</tbody>
        </table></div>
        <div class="tabela-rodape">${U.plural(contas.length, 'conta', 'contas')} · Total <strong>${U.fmt(contas.reduce((s, c) => s + Number(c.valor || 0), 0))}</strong></div>`
        : UI.vazio('contas', 'Nenhuma conta neste mês', 'Cadastre contas fixas para não perder vencimentos e gerar alertas automáticos.', `<button class="btn btn--primary btn--sm" onclick="Contas.abrirForm()">Nova conta</button>`)}
      </section>

      <div class="aviso-informativo">${icone('info', 16)}
        <p>Contas marcadas como pagas são lançadas automaticamente como despesa na data do pagamento. Ao reabrir uma conta, esse lançamento é removido — assim nada é contado em dobro.</p>
      </div>
    `;
  }

  function after() {
    document.getElementById('nova-conta')?.addEventListener('click', () => abrirForm());
    document.getElementById('filtro-status-contas')?.addEventListener('change', (e) => { estado.status = e.target.value; Router.render(); });
    UI.ligarSeletorMes('mes-contas', (m) => { estado.mes = m; Router.render(); });

    document.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => {
      const c = App.state.contas.find((x) => x.id === b.dataset.pagar);
      if (c) abrirPagamento(c);
    }));
    document.querySelectorAll('[data-reabrir]').forEach((b) => b.addEventListener('click', async () => {
      const c = App.state.contas.find((x) => x.id === b.dataset.reabrir);
      if (!c) return;
      const ok = await UI.confirmar({
        titulo: 'Reabrir conta?',
        texto: `A conta <strong>${U.esc(c.nome)}</strong> voltará para "em aberto" e o lançamento automático nas despesas será removido.`,
        botao: 'Reabrir conta',
        perigo: false
      });
      if (ok) await App.reabrirConta(c.id);
    }));
    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      abrirForm(App.state.contas.find((c) => c.id === b.dataset.editar));
    }));
    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const c = App.state.contas.find((x) => x.id === b.dataset.excluir);
      if (!c) return;
      const ok = await UI.confirmar({
        titulo: 'Excluir conta?',
        texto: `A conta <strong>${U.esc(c.nome)}</strong> de ${U.fmt(c.valor)} será removida. Se estiver paga, o lançamento correspondente nas despesas também será excluído.`,
        botao: 'Excluir conta'
      });
      if (ok) {
        const lancada = App.state.despesas.find((d) => d.contaId === c.id);
        if (lancada) await DB.del('despesas', lancada.id);
        await App.excluir('contas', c.id, c.nome, 'contas');
      }
    }));
  }

  Router.registrar('contas', { render, after });

  return { abrirForm, render, after };
})();
