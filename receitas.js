/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   receitas.js — Controle de receitas e entradas.
   ========================================================================= */
'use strict';

const Receitas = (() => {
  const estado = { busca: '', categoria: '', mes: U.mesAtual() };

  function abrirForm(registro) {
    const editando = !!registro;
    UI.modal({
      titulo: editando ? 'Editar receita' : 'Nova receita',
      subtitulo: 'Salário, renda extra, serviços, benefícios e outras entradas.',
      tamanho: 'md',
      textoBotao: editando ? 'Salvar alterações' : 'Cadastrar receita',
      corpo: UI.form([
        { nome: 'descricao', rotulo: 'Descrição', tipo: 'text', obrigatorio: true, span: 2, placeholder: 'Ex.: Salário de dezembro', valor: registro?.descricao || '' },
        { nome: 'valor', rotulo: 'Valor recebido', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: registro ? String(registro.valor).replace('.', ',') : '' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: UI.opcoes(CATEGORIAS_RECEITA), valor: registro?.categoria || 'salario' },
        { nome: 'data', rotulo: 'Data de recebimento', tipo: 'date', obrigatorio: true, valor: registro?.data || U.hojeISO() },
        { nome: 'origem', rotulo: 'Origem', tipo: 'text', placeholder: 'Empresa, cliente, banco...', valor: registro?.origem || '' },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2, valor: registro?.obs || '' }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        if (!dados.descricao) throw new Error('Informe a descrição da receita.');
        if (valor <= 0) throw new Error('O valor deve ser maior que zero.');
        if (!dados.data || isNaN(new Date(dados.data + 'T12:00:00'))) throw new Error('Informe uma data de recebimento válida.');

        if (!editando) {
          const parecida = App.state.receitas.find((r) =>
            r.descricao.toLowerCase() === dados.descricao.toLowerCase() &&
            Math.abs(Number(r.valor) - valor) < 0.005 &&
            r.data === dados.data);
          if (parecida) {
            const seguir = await UI.confirmar({
              titulo: 'Lançamento semelhante encontrado',
              texto: `Já existe uma receita <strong>${U.esc(parecida.descricao)}</strong> de ${U.fmt(parecida.valor)} em ${U.fmtData(parecida.data)}. Deseja cadastrar mesmo assim?`,
              botao: 'Cadastrar mesmo assim',
              perigo: false
            });
            if (!seguir) return false;
          }
        }

        await App.salvar('receitas', {
          id: registro?.id || DB.novoId(),
          descricao: dados.descricao,
          valor,
          categoria: dados.categoria,
          data: dados.data,
          origem: dados.origem || '',
          obs: dados.obs || '',
          criadoEm: registro?.criadoEm || new Date().toISOString()
        }, editando ? 'Receita atualizada.' : 'Receita cadastrada.', 'receitas', editando ? 'Edição de receita' : 'Nova receita');
      }
    });
  }

  function filtrar() {
    return App.state.receitas
      .filter((r) => {
        if (estado.mes !== 'todos' && U.mesDaData(r.data) !== estado.mes) return false;
        if (estado.categoria && r.categoria !== estado.categoria) return false;
        if (estado.busca) {
          const alvo = `${r.descricao} ${r.origem} ${r.obs} ${Cat.nomeR(r.categoria)}`.toLowerCase();
          if (!alvo.includes(estado.busca.toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  }

  function opcoesMes() {
    const meses = new Set(App.state.receitas.map((r) => U.mesDaData(r.data)));
    meses.add(U.mesAtual());
    return [{ v: 'todos', t: 'Todos os meses' }]
      .concat([...meses].sort().reverse().map((m) => ({ v: m, t: U.mesLabel(m, true) })));
  }

  function render() {
    const lista = filtrar();
    const total = lista.reduce((s, r) => s + Number(r.valor || 0), 0);
    const media = lista.length ? total / lista.length : 0;

    const porCategoria = {};
    lista.forEach((r) => { porCategoria[r.categoria] = (porCategoria[r.categoria] || 0) + Number(r.valor || 0); });
    const categorias = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);
    const maior = categorias[0];

    const linhas = lista.map((r) => `
      <tr>
        <td><div class="celula-nome">
          <span class="celula-ico pos">${icone('receitas', 15)}</span>
          <div><strong>${U.esc(r.descricao)}</strong><small>${U.esc(r.origem || 'Origem não informada')}${r.obs ? ' · ' + U.esc(r.obs) : ''}</small></div>
        </div></td>
        <td class="col-oculta"><span class="tag-cat">${U.esc(Cat.nomeR(r.categoria))}</span></td>
        <td>${U.fmtData(r.data)}</td>
        <td class="num texto-pos">+ ${U.fmt(r.valor)}</td>
        <td class="col-acoes">
          <button class="icon-btn" data-editar="${r.id}" title="Editar">${icone('editar', 16)}</button>
          <button class="icon-btn icon-btn--perigo" data-excluir="${r.id}" title="Excluir">${icone('lixeira', 16)}</button>
        </td>
      </tr>`).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Receitas',
        subtitulo: 'Registre tudo o que entra na casa: salários, extras, serviços e benefícios.',
        acoes: `<button class="btn btn--primary" id="nova-receita">${icone('maisCirculo', 17)} Nova receita</button>`
      })}
      <div class="grid grid--3">
        ${UI.stat({ rotulo: 'Total no período', valor: U.fmt(total), iconeNome: 'receitas', tom: 'pos', detalhe: U.plural(lista.length, 'lançamento', 'lançamentos') })}
        ${UI.stat({ rotulo: 'Média por lançamento', valor: U.fmt(media), iconeNome: 'grafico', detalhe: 'Valor médio das entradas filtradas' })}
        ${UI.stat({ rotulo: 'Maior fonte', valor: maior ? U.fmt(maior[1]) : '—', iconeNome: 'alvo', detalhe: maior ? Cat.nomeR(maior[0]) : 'Nenhuma receita no período' })}
      </div>

      <section class="card">
        <div class="filtros">
          <div class="busca">
            ${icone('busca', 16)}
            <input type="search" id="busca-receitas" placeholder="Pesquisar por descrição, origem..." value="${U.esc(estado.busca)}">
          </div>
          <select id="filtro-mes-receitas" aria-label="Mês">${opcoesMes().map((o) => `<option value="${o.v}" ${o.v === estado.mes ? 'selected' : ''}>${o.t}</option>`).join('')}</select>
          <select id="filtro-cat-receitas" aria-label="Categoria">${UI.opcoes(CATEGORIAS_RECEITA, 'Todas as categorias').map((o) => `<option value="${o.v}" ${o.v === estado.categoria ? 'selected' : ''}>${o.t}</option>`).join('')}</select>
        </div>

        ${lista.length ? `
          <div class="tabela-rolagem">
            <table class="tabela">
              <thead><tr><th>Descrição</th><th class="col-oculta">Categoria</th><th>Data</th><th class="num">Valor</th><th></th></tr></thead>
              <tbody>${linhas}</tbody>
            </table>
          </div>
          <div class="tabela-rodape">${U.plural(lista.length, 'registro', 'registros')} · Total <strong class="texto-pos">${U.fmt(total)}</strong></div>`
          : UI.vazio('receitas', 'Nenhuma receita encontrada', 'Ajuste os filtros ou cadastre uma nova entrada para começar.', `<button class="btn btn--primary btn--sm" onclick="Receitas.abrirForm()">Nova receita</button>`)}
      </section>

      ${categorias.length ? `<section class="card">
        <div class="card-cab"><div><h2>Receitas por categoria</h2><span>${estado.mes === 'todos' ? 'Todo o histórico' : U.mesLabel(estado.mes, true)}</span></div></div>
        <div class="card-corpo">
          <div class="barras-lista">
            ${categorias.map(([id, v]) => `
              <div class="barra-item">
                <div class="barra-item-topo"><span>${Cat.nomeR(id)}</span><strong>${U.fmt(v)}</strong></div>
                ${UI.barra(U.pct(v, total), 'pos')}
                <small>${U.pct(v, total).toFixed(0)}% das receitas</small>
              </div>`).join('')}
          </div>
        </div>
      </section>` : ''}
    `;
  }

  function after() {
    document.getElementById('nova-receita')?.addEventListener('click', () => abrirForm());

    const busca = document.getElementById('busca-receitas');
    if (busca) {
      busca.addEventListener('input', () => {
        estado.busca = busca.value;
        Router.render().then(() => {
          const novo = document.getElementById('busca-receitas');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        });
      });
    }
    document.getElementById('filtro-mes-receitas')?.addEventListener('change', (e) => { estado.mes = e.target.value; Router.render(); });
    document.getElementById('filtro-cat-receitas')?.addEventListener('change', (e) => { estado.categoria = e.target.value; Router.render(); });

    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      abrirForm(App.state.receitas.find((r) => r.id === b.dataset.editar));
    }));
    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const r = App.state.receitas.find((x) => x.id === b.dataset.excluir);
      if (!r) return;
      const ok = await UI.confirmar({
        titulo: 'Excluir receita?',
        texto: `A receita <strong>${U.esc(r.descricao)}</strong> de ${U.fmt(r.valor)} em ${U.fmtData(r.data)} será removida dos indicadores. Você poderá desfazer por alguns segundos.`,
        botao: 'Excluir receita'
      });
      if (ok) App.excluir('receitas', r.id, r.descricao, 'receitas');
    }));
  }

  Router.registrar('receitas', { render, after });

  return { abrirForm, render, after };
})();
