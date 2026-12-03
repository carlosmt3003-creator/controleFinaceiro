/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   despesas.js — Registro e controle de gastos.
   ========================================================================= */
'use strict';

const Despesas = (() => {
  const estado = { busca: '', categoria: '', forma: '', mes: U.mesAtual(), status: '' };

  function abrirForm(registro, opcoes) {
    const editando = !!registro;
    const cartoes = App.state.cartoes;
    const cfg = opcoes || {};

    if (cfg.cartaoId && !cartoes.length) {
      UI.toast('Cadastre um cartão antes de lançar compras no crédito.', 'erro');
      return;
    }

    const corpo = UI.form([
      { nome: 'nome', rotulo: 'Nome da despesa', tipo: 'text', obrigatorio: true, span: 2, placeholder: 'Ex.: Compra do mês no mercado', valor: registro?.nome || '' },
      { nome: 'valor', rotulo: 'Valor', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: registro ? String(registro.valor).replace('.', ',') : '' },
      { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: UI.opcoes(CATEGORIAS_DESPESA), valor: registro?.categoria || 'supermercado' },
      { nome: 'data', rotulo: 'Data da despesa', tipo: 'date', obrigatorio: true, valor: registro?.data || U.hojeISO() },
      { nome: 'formaPagamento', rotulo: 'Forma de pagamento', tipo: 'select', opcoes: UI.opcoes(FORMAS_PAGAMENTO), valor: registro?.formaPagamento || (cfg.cartaoId ? 'credito' : 'pix') },
      { nome: 'cartaoId', rotulo: 'Cartão utilizado', tipo: 'select', vazio: cartoes.length ? 'Selecione o cartão' : 'Nenhum cartão cadastrado', opcoes: cartoes.map((c) => ({ v: c.id, t: `${c.nome} · ${c.banco}` })), valor: registro?.cartaoId || cfg.cartaoId || '', span: 1 },
      { nome: 'parcelas', rotulo: 'Número de parcelas', tipo: 'numero', placeholder: '1', valor: registro?.parcelas || 1, dica: 'A compra é dividida automaticamente nas faturas dos próximos meses.' },
      { nome: 'tipo', rotulo: 'Tipo de despesa', tipo: 'select', opcoes: UI.opcoes(TIPOS_DESPESA), valor: registro?.tipo || 'variavel' },
      { nome: 'recorrencia', rotulo: 'Recorrência', tipo: 'select', opcoes: UI.opcoes(RECORRENCIAS), valor: registro?.recorrencia || 'unica' },
      { nome: 'estabelecimento', rotulo: 'Estabelecimento', tipo: 'text', placeholder: 'Mercado, posto, loja...', valor: registro?.estabelecimento || '' },
      { nome: 'utilizacao', rotulo: 'Utilização (assinaturas)', tipo: 'select', opcoes: [{ v: '', t: 'Não informada' }, { v: 'alta', t: 'Alta' }, { v: 'media', t: 'Média' }, { v: 'baixa', t: 'Baixa' }], valor: registro?.utilizacao || '', dica: 'Ajuda a auditoria a identificar assinaturas pouco usadas.' },
      { nome: 'pago', rotulo: 'Despesa já paga', tipo: 'checkbox', valor: registro ? registro.pago !== false && registro.formaPagamento !== 'credito' : true, dica: 'Desmarque para registrar como despesa prevista.' },
      { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, valor: registro?.obs || '' }
    ]);

    UI.modal({
      titulo: editando ? 'Editar despesa' : 'Nova despesa',
      subtitulo: editando ? 'Alterações recalculam os indicadores na hora.' : 'Registre gastos à vista, no débito, no crédito ou por boleto.',
      tamanho: 'lg',
      textoBotao: editando ? 'Salvar alterações' : 'Cadastrar despesa',
      corpo,
      aoAbrir: (overlay) => {
        const forma = overlay.querySelector('[name=formaPagamento]');
        const cartao = overlay.querySelector('[name=cartaoId]');
        const parcelas = overlay.querySelector('[name=parcelas]');
        const pago = overlay.querySelector('[name=pago]');
        const tipo = overlay.querySelector('[name=tipo]');

        const atualizar = () => {
          const credito = forma.value === 'credito';
          cartao.closest('.campo').style.display = credito ? '' : 'none';
          parcelas.closest('.campo').style.display = credito ? '' : 'none';
          pago.closest('.campo-check').style.display = credito ? 'none' : '';
          if (credito) cartao.required = true; else cartao.required = false;
        };
        forma.addEventListener('change', atualizar);
        parcelas.addEventListener('input', () => {
          const n = parseInt(parcelas.value, 10);
          if (n > 1) tipo.value = 'parcelada';
          else if (tipo.value === 'parcelada') tipo.value = 'variavel';
        });
        atualizar();
      },
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        const parcelas = Math.max(1, Math.min(60, parseInt(dados.parcelas, 10) || 1));
        const credito = dados.formaPagamento === 'credito';

        if (!dados.nome) throw new Error('Informe o nome da despesa.');
        if (valor <= 0) throw new Error('O valor deve ser maior que zero.');
        if (!dados.data || isNaN(new Date(dados.data + 'T12:00:00'))) throw new Error('Informe uma data válida.');
        if (credito && !dados.cartaoId) throw new Error('Selecione o cartão usado nesta compra.');

        if (!editando) {
          const parecida = App.state.despesas.find((d) =>
            d.nome.toLowerCase() === dados.nome.toLowerCase() &&
            Math.abs(Number(d.valor) - valor) < 0.005 &&
            d.data === dados.data);
          if (parecida) {
            const seguir = await UI.confirmar({
              titulo: 'Possível lançamento duplicado',
              texto: `Já existe a despesa <strong>${U.esc(parecida.nome)}</strong> de ${U.fmt(parecida.valor)} em ${U.fmtData(parecida.data)}. Deseja registrar mesmo assim?`,
              botao: 'Registrar mesmo assim',
              perigo: false
            });
            if (!seguir) return false;
          }
        }

        await App.salvar('despesas', {
          id: registro?.id || DB.novoId(),
          nome: dados.nome,
          valor,
          categoria: dados.categoria,
          data: dados.data,
          formaPagamento: dados.formaPagamento,
          cartaoId: credito ? dados.cartaoId : null,
          tipo: dados.tipo,
          recorrencia: dados.recorrencia,
          parcelas: credito ? parcelas : 1,
          estabelecimento: dados.estabelecimento || '',
          utilizacao: dados.utilizacao || '',
          obs: dados.obs || '',
          pago: credito ? false : !!dados.pago,
          contaId: registro?.contaId || null,
          criadoEm: registro?.criadoEm || new Date().toISOString()
        }, editando ? 'Despesa atualizada.' : 'Despesa cadastrada.', 'despesas', editando ? 'Edição de despesa' : 'Nova despesa');
      }
    });
  }

  function linhasFiltradas() {
    let base;
    if (estado.mes === 'todos') {
      base = App.state.despesas.map((d) => ({ despesa: d, valor: Number(d.valor) || 0, numero: 1, total: Fin.parcelas(d).length, mes: U.mesDaData(d.data), parcelaVisivel: false }));
    } else {
      base = Fin.despesasMes(estado.mes).map((item) => ({ ...item, parcelaVisivel: item.total > 1 }));
    }

    return base.filter((item) => {
      const d = item.despesa;
      if (estado.categoria && d.categoria !== estado.categoria) return false;
      if (estado.forma && d.formaPagamento !== estado.forma) return false;
      if (estado.status) {
        const paga = Fin.estaPaga(item);
        if (estado.status === 'pago' && !paga) return false;
        if (estado.status === 'previsto' && paga) return false;
      }
      if (estado.busca) {
        const cartao = Fin.cartao(d.cartaoId);
        const alvo = `${d.nome} ${d.estabelecimento} ${d.obs} ${Cat.nomeD(d.categoria)} ${cartao ? cartao.nome : ''}`.toLowerCase();
        if (!alvo.includes(estado.busca.toLowerCase())) return false;
      }
      return true;
    }).sort((a, b) => {
      const da = a.despesa.data, db = b.despesa.data;
      return da < db ? 1 : da > db ? -1 : 0;
    });
  }

  function opcoesMes() {
    const meses = new Set(App.state.despesas.map((d) => U.mesDaData(d.data)));
    meses.add(U.mesAtual());
    return [{ v: 'todos', t: 'Todos os meses' }]
      .concat([...meses].sort().reverse().map((m) => ({ v: m, t: U.mesLabel(m, true) })));
  }

  function render() {
    const linhas = linhasFiltradas();
    const total = linhas.reduce((s, l) => s + l.valor, 0);
    const pagas = linhas.filter((l) => Fin.estaPaga(l)).reduce((s, l) => s + l.valor, 0);
    const previstas = total - pagas;
    const ticket = linhas.length ? total / linhas.length : 0;

    const porCategoria = {};
    linhas.forEach((l) => {
      const c = l.despesa.categoria || 'outros';
      porCategoria[c] = (porCategoria[c] || 0) + l.valor;
    });
    const categorias = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);
    const maior = categorias[0];

    const corpoLinhas = linhas.map((l) => {
      const d = l.despesa;
      const paga = Fin.estaPaga(l);
      const cartao = Fin.cartao(d.cartaoId);
      const statusBadge = paga ? UI.badge('Pago', 'ok') : UI.badge('Previsto', 'warn');
      const formaTexto = d.formaPagamento === 'credito'
        ? `Crédito${cartao ? ' · ' + cartao.nome : ''}`
        : Cat.nomePag(d.formaPagamento);

      return `<tr>
        <td><div class="celula-nome">
          <span class="celula-ico neg">${Cat.iconeD(d.categoria)}</span>
          <div><strong>${U.esc(d.nome)}</strong><small>${U.esc(d.estabelecimento || Cat.nomeD(d.categoria))}${l.parcelaVisivel ? ` · parcela ${l.numero}/${l.total}` : (l.total > 1 ? ` · ${l.total}x de ${U.fmt(d.valor / l.total)}` : '')}</small></div>
        </div></td>
        <td class="col-oculta"><span class="tag-cat">${U.esc(Cat.nomeD(d.categoria))}</span></td>
        <td class="col-oculta2">${U.fmtData(d.data)}</td>
        <td class="col-oculta"><small class="texto-suave">${U.esc(formaTexto)}</small></td>
        <td>${statusBadge}</td>
        <td class="num texto-neg">− ${U.fmt(l.valor)}</td>
        <td class="col-acoes">
          <button class="icon-btn" data-editar="${d.id}" title="Editar">${icone('editar', 16)}</button>
          <button class="icon-btn icon-btn--perigo" data-excluir="${d.id}" title="Excluir">${icone('lixeira', 16)}</button>
        </td>
      </tr>`;
    }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Despesas',
        subtitulo: 'Cada gasto registrado alimenta o orçamento, a auditoria e os relatórios.',
        acoes: `<button class="btn btn--primary" id="nova-despesa">${icone('maisCirculo', 17)} Nova despesa</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Total no período', valor: U.fmt(total), iconeNome: 'despesas', tom: 'neg', detalhe: U.plural(linhas.length, 'lançamento', 'lançamentos') })}
        ${UI.stat({ rotulo: 'Efetivamente pago', valor: U.fmt(pagas), iconeNome: 'check', tom: 'pos', detalhe: `${U.pct(pagas, total).toFixed(0)}% do total` })}
        ${UI.stat({ rotulo: 'Previsto / a pagar', valor: U.fmt(previstas), iconeNome: 'relogio', detalhe: 'Inclui faturas em aberto e contas pendentes' })}
        ${UI.stat({ rotulo: 'Maior categoria', valor: maior ? U.fmt(maior[1]) : '—', iconeNome: 'alvo', detalhe: maior ? Cat.nomeD(maior[0]) : 'Sem despesas' })}
      </div>

      <section class="card">
        <div class="filtros">
          <div class="busca">
            ${icone('busca', 16)}
            <input type="search" id="busca-despesas" placeholder="Pesquisar despesa, estabelecimento..." value="${U.esc(estado.busca)}">
          </div>
          <select id="filtro-mes-despesas" aria-label="Mês">${opcoesMes().map((o) => `<option value="${o.v}" ${o.v === estado.mes ? 'selected' : ''}>${o.t}</option>`).join('')}</select>
          <select id="filtro-cat-despesas" aria-label="Categoria">${UI.opcoes(CATEGORIAS_DESPESA, 'Todas as categorias').map((o) => `<option value="${o.v}" ${o.v === estado.categoria ? 'selected' : ''}>${o.t}</option>`).join('')}</select>
          <select id="filtro-forma-despesas" aria-label="Forma de pagamento">${UI.opcoes(FORMAS_PAGAMENTO, 'Todas as formas').map((o) => `<option value="${o.v}" ${o.v === estado.forma ? 'selected' : ''}>${o.t}</option>`).join('')}</select>
          <select id="filtro-status-despesas" aria-label="Status">
            <option value="">Pagos e previstos</option>
            <option value="pago" ${estado.status === 'pago' ? 'selected' : ''}>Somente pagos</option>
            <option value="previsto" ${estado.status === 'previsto' ? 'selected' : ''}>Somente previstos</option>
          </select>
        </div>

        ${linhas.length ? `
          <div class="tabela-rolagem">
            <table class="tabela">
              <thead><tr><th>Despesa</th><th class="col-oculta">Categoria</th><th class="col-oculta2">Data</th><th class="col-oculta">Pagamento</th><th>Status</th><th class="num">Valor</th><th></th></tr></thead>
              <tbody>${corpoLinhas}</tbody>
            </table>
          </div>
          <div class="tabela-rodape">${U.plural(linhas.length, 'registro', 'registros')} · Total <strong class="texto-neg">${U.fmt(total)}</strong> · Média ${U.fmt(ticket)}</div>`
          : UI.vazio('despesas', 'Nenhuma despesa encontrada', 'Ajuste os filtros ou registre um novo gasto.', `<button class="btn btn--primary btn--sm" onclick="Despesas.abrirForm()">Nova despesa</button>`)}
      </section>

      ${categorias.length ? `<div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Composição das despesas</h2><span>${estado.mes === 'todos' ? 'Todo o histórico' : U.mesLabel(estado.mes, true)}</span></div></div>
          <div class="card-corpo"><div class="barras-lista">
            ${categorias.map(([id, v]) => `
              <div class="barra-item">
                <div class="barra-item-topo"><span>${Cat.iconeD(id)} ${Cat.nomeD(id)}</span><strong>${U.fmt(v)}</strong></div>
                ${UI.barra(U.pct(v, total), 'neg')}
                <small>${U.pct(v, total).toFixed(0)}% do total</small>
              </div>`).join('')}
          </div></div>
        </section>
        <section class="card">
          <div class="card-cab"><div><h2>Formas de pagamento</h2><span>Como o dinheiro saiu</span></div></div>
          <div class="card-corpo"><div class="barras-lista">
            ${FORMAS_PAGAMENTO.map((f) => {
              const v = linhas.filter((l) => l.despesa.formaPagamento === f.id).reduce((s, l) => s + l.valor, 0);
              if (!v) return '';
              return `<div class="barra-item">
                <div class="barra-item-topo"><span>${f.nome}</span><strong>${U.fmt(v)}</strong></div>
                ${UI.barra(U.pct(v, total), 'info')}
                <small>${U.pct(v, total).toFixed(0)}% do total</small>
              </div>`;
            }).join('') || '<p class="texto-suave">Sem dados no período.</p>'}
          </div></div>
        </section>
      </div>` : ''}
    `;
  }

  function after() {
    document.getElementById('nova-despesa')?.addEventListener('click', () => abrirForm());

    const busca = document.getElementById('busca-despesas');
    if (busca) {
      busca.addEventListener('input', () => {
        estado.busca = busca.value;
        Router.render().then(() => {
          const novo = document.getElementById('busca-despesas');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        });
      });
    }
    document.getElementById('filtro-mes-despesas')?.addEventListener('change', (e) => { estado.mes = e.target.value; Router.render(); });
    document.getElementById('filtro-cat-despesas')?.addEventListener('change', (e) => { estado.categoria = e.target.value; Router.render(); });
    document.getElementById('filtro-forma-despesas')?.addEventListener('change', (e) => { estado.forma = e.target.value; Router.render(); });
    document.getElementById('filtro-status-despesas')?.addEventListener('change', (e) => { estado.status = e.target.value; Router.render(); });

    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      abrirForm(App.state.despesas.find((d) => d.id === b.dataset.editar));
    }));
    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const d = App.state.despesas.find((x) => x.id === b.dataset.excluir);
      if (!d) return;
      const parcelado = d.formaPagamento === 'credito' && d.parcelas > 1;
      const ok = await UI.confirmar({
        titulo: 'Excluir despesa?',
        texto: `A despesa <strong>${U.esc(d.nome)}</strong> de ${U.fmt(d.valor)}${parcelado ? ` (${d.parcelas} parcelas)` : ''} será removida${parcelado ? ' de todas as faturas' : ''}. Você poderá desfazer por alguns segundos.`,
        botao: 'Excluir despesa'
      });
      if (ok) App.excluir('despesas', d.id, d.nome, 'despesas');
    }));
  }

  Router.registrar('despesas', { render, after });

  return { abrirForm, render, after };
})();
