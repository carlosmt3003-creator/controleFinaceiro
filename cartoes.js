/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   cartoes.js — Cartões de crédito, faturas, parcelas e compras futuras.
   ========================================================================= */
'use strict';

const Cartoes = (() => {
  let aberto = null;
  let mes = U.mesAtual();

  const CORES_CARTAO = [
    { id: 'esmeralda', nome: 'Esmeralda' },
    { id: 'grafite', nome: 'Grafite' },
    { id: 'azul', nome: 'Azul' },
    { id: 'vinho', nome: 'Vinho' },
    { id: 'roxo', nome: 'Roxo' },
    { id: 'dourado', nome: 'Dourado' }
  ];

  function usadoDoCartao(cartao) {
    const mesAtual = U.mesAtual();
    const faturaAtual = Fin.fatura(cartao.id, mesAtual);
    const futuras = Fin.parcelasFuturas(mesAtual)
      .filter((p) => p.despesa.cartaoId === cartao.id)
      .reduce((s, p) => s + p.valor, 0);
    return faturaAtual + futuras;
  }

  function abrirFormCartao(cartao) {
    const editando = !!cartao;
    UI.modal({
      titulo: editando ? 'Editar cartão' : 'Novo cartão',
      subtitulo: 'Os dias de fechamento definem em qual fatura cada compra entra.',
      textoBotao: editando ? 'Salvar alterações' : 'Cadastrar cartão',
      corpo: UI.form([
        { nome: 'nome', rotulo: 'Nome do cartão', tipo: 'text', obrigatorio: true, placeholder: 'Ex.: Cartão principal', valor: cartao?.nome || '' },
        { nome: 'banco', rotulo: 'Banco / bandeira', tipo: 'text', placeholder: 'Ex.: Nubank', valor: cartao?.banco || '' },
        { nome: 'limite', rotulo: 'Limite total', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00', valor: cartao ? String(cartao.limite).replace('.', ',') : '' },
        { nome: 'cor', rotulo: 'Cor do cartão', tipo: 'select', opcoes: CORES_CARTAO.map((c) => ({ v: c.id, t: c.nome })), valor: cartao?.cor || 'esmeralda' },
        { nome: 'fechamento', rotulo: 'Dia de fechamento', tipo: 'number', min: 1, max: 31, obrigatorio: true, valor: cartao?.fechamento || 25, dica: 'Compras após este dia caem na fatura seguinte.' },
        { nome: 'vencimento', rotulo: 'Dia de vencimento', tipo: 'number', min: 1, max: 31, obrigatorio: true, valor: cartao?.vencimento || 5 },
        { nome: 'final', rotulo: 'Final do cartão', tipo: 'text', placeholder: '1234', valor: cartao?.final || '', dica: 'Opcional: os 4 últimos dígitos para identificar o cartão.' }
      ]),
      aoEnviar: async (dados) => {
        const limite = U.numero(dados.limite);
        const fechamento = parseInt(dados.fechamento, 10);
        const vencimento = parseInt(dados.vencimento, 10);
        if (!dados.nome) throw new Error('Informe o nome do cartão.');
        if (limite <= 0) throw new Error('O limite deve ser maior que zero.');
        if (!(fechamento >= 1 && fechamento <= 31)) throw new Error('O dia de fechamento deve estar entre 1 e 31.');
        if (!(vencimento >= 1 && vencimento <= 31)) throw new Error('O dia de vencimento deve estar entre 1 e 31.');
        if (dados.final && !/^\d{2,4}$/.test(dados.final)) throw new Error('O final do cartão deve ter de 2 a 4 dígitos.');

        await App.salvar('cartoes', {
          id: cartao?.id || DB.novoId(),
          nome: dados.nome,
          banco: dados.banco || '',
          limite,
          fechamento,
          vencimento,
          final: dados.final || '',
          cor: dados.cor,
          criadoEm: cartao?.criadoEm || new Date().toISOString()
        }, editando ? 'Cartão atualizado.' : 'Cartão cadastrado.', 'cartoes', editando ? 'Edição de cartão' : 'Novo cartão');
      }
    });
  }

  function abrirCompra(cartaoId) {
    if (!App.state.cartoes.length) { abrirFormCartao(); return; }
    UI.modal({
      titulo: 'Nova compra no cartão',
      subtitulo: 'A compra entra automaticamente na fatura conforme o fechamento do cartão.',
      textoBotao: 'Registrar compra',
      corpo: UI.form([
        { nome: 'cartaoId', rotulo: 'Cartão', tipo: 'select', opcoes: App.state.cartoes.map((c) => ({ v: c.id, t: `${c.nome} · ${c.banco}` })), valor: cartaoId || App.state.cartoes[0].id, span: 2 },
        { nome: 'descricao', rotulo: 'Descrição da compra', tipo: 'text', obrigatorio: true, span: 2, placeholder: 'Ex.: Geladeira nova' },
        { nome: 'valor', rotulo: 'Valor total', tipo: 'numero', prefixo: true, obrigatorio: true, placeholder: '0,00' },
        { nome: 'parcelas', rotulo: 'Parcelas', tipo: 'number', min: 1, max: 60, valor: 1, dica: 'Valor de cada parcela é calculado automaticamente.' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: UI.opcoes(CATEGORIAS_DESPESA), valor: 'outros' },
        { nome: 'data', rotulo: 'Data da compra', tipo: 'date', obrigatorio: true, valor: U.hojeISO() },
        { nome: 'estabelecimento', rotulo: 'Estabelecimento', tipo: 'text', placeholder: 'Loja, site...' },
        { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', span: 2, linhas: 2 }
      ]),
      aoEnviar: async (dados) => {
        const valor = U.numero(dados.valor);
        const parcelas = Math.max(1, Math.min(60, parseInt(dados.parcelas, 10) || 1));
        if (!dados.descricao) throw new Error('Informe a descrição da compra.');
        if (valor <= 0) throw new Error('O valor deve ser maior que zero.');
        if (!dados.data) throw new Error('Informe a data da compra.');
        if (!dados.cartaoId) throw new Error('Selecione o cartão.');
        await App.registrarCompraCartao({ ...dados, valor, parcelas });
        UI.toast(`Compra registrada em ${parcelas > 1 ? parcelas + 'x' : '1x'}.`);
      }
    });
  }

  function vistaLista() {
    const cartoes = App.state.cartoes;
    const limiteTotal = cartoes.reduce((s, c) => s + Number(c.limite || 0), 0);
    const faturas = cartoes.reduce((s, c) => s + Fin.fatura(c.id, mes), 0);
    const usado = cartoes.reduce((s, c) => s + usadoDoCartao(c), 0);
    const futuras = Fin.parcelasFuturas(mes);

    const cards = cartoes.map((c) => {
      const usados = usadoDoCartao(c);
      const disponivel = Math.max(0, Number(c.limite) - usados);
      const pct = U.pct(usados, Number(c.limite) || 1);
      const fatura = Fin.fatura(c.id, mes);
      const paga = Fin.faturaPaga(c.id, mes);
      return `<article class="cartao cartao--${c.cor || 'esmeralda'}">
        <div class="cartao-topo">
          <div><span class="cartao-banco">${U.esc(c.banco || 'Banco')}</span><strong>${U.esc(c.nome)}</strong></div>
          <span class="cartao-chip"></span>
        </div>
        <div class="cartao-numero">•••• •••• •••• ${c.final ? U.esc(c.final) : '••••'}</div>
        <div class="cartao-linhas">
          <div><span>Limite</span><strong>${U.fmt(c.limite)}</strong></div>
          <div><span>Disponível</span><strong>${U.fmt(disponivel)}</strong></div>
        </div>
        ${UI.barra(pct)}
        <div class="cartao-pe">
          <span>Fechamento dia ${c.fechamento} · Vencimento dia ${c.vencimento}</span>
          <span class="${pct > 80 ? 'texto-neg' : 'texto-suave'}">${pct.toFixed(0)}% do limite</span>
        </div>
        <div class="cartao-fatura">
          <div><span>Fatura ${U.mesLabel(mes)}</span><strong>${U.fmt(fatura)}</strong></div>
          ${paga ? UI.badge('Paga', 'ok') : UI.badge('Em aberto', fatura > 0 ? 'warn' : 'muted')}
        </div>
        <div class="cartao-acoes">
          <button class="btn btn--suave btn--sm" data-abrir="${c.id}">Ver fatura</button>
          <button class="btn btn--primario-suave btn--sm" data-compra="${c.id}">${icone('maisCirculo', 15)} Compra</button>
          <button class="icon-btn" data-editar="${c.id}" title="Editar">${icone('editar', 16)}</button>
          <button class="icon-btn icon-btn--perigo" data-excluir="${c.id}" title="Excluir">${icone('lixeira', 16)}</button>
        </div>
      </article>`;
    }).join('');

    const faturasTabela = cartoes.map((c) => {
      const valor = Fin.fatura(c.id, mes);
      const paga = Fin.faturaPaga(c.id, mes);
      return `<tr>
        <td><strong>${U.esc(c.nome)}</strong><small class="texto-suave"> · ${U.esc(c.banco || '—')}</small></td>
        <td>${U.mesLabel(mes)}</td>
        <td class="num">${U.fmt(valor)}</td>
        <td>${paga ? UI.badge('Paga', 'ok') : valor > 0 ? UI.badge('Em aberto', 'warn') : UI.badge('Sem lançamentos', 'muted')}</td>
        <td class="col-acoes">${valor > 0 && !paga ? `<button class="btn btn--sm btn--primary" data-pagar="${c.id}">Registrar pagamento</button>` : ''}
          ${paga ? `<button class="btn btn--sm btn--ghost" data-reabrir="${c.id}">Reabrir</button>` : ''}</td>
      </tr>`;
    }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Cartões',
        subtitulo: 'Limites, faturas e parcelas — sem contar a compra e o pagamento da fatura como duas despesas.',
        acoes: `<button class="btn btn--primary" id="novo-cartao">${icone('maisCirculo', 17)} Novo cartão</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Limite total', valor: U.fmt(limiteTotal), iconeNome: 'cartoes', detalhe: U.plural(cartoes.length, 'cartão cadastrado', 'cartões cadastrados') })}
        ${UI.stat({ rotulo: 'Limite em uso', valor: U.fmt(usado), iconeNome: 'grafico', tom: usado > limiteTotal * 0.7 ? 'warn' : '', detalhe: `${U.pct(usado, limiteTotal || 1).toFixed(0)}% do limite total` })}
        ${UI.stat({ rotulo: 'Faturas de ' + U.mesLabel(mes), valor: U.fmt(faturas), iconeNome: 'calendario', tom: 'neg', detalhe: 'Soma das faturas do mês selecionado' })}
        ${UI.stat({ rotulo: 'Parcelas futuras', valor: U.fmt(futuras.reduce((s, p) => s + p.valor, 0)), iconeNome: 'relogio', detalhe: `${U.plural(futuras.length, 'parcela a vencer', 'parcelas a vencer')}` })}
      </div>

      ${cartoes.length ? `<div class="grid grid--cartoes">${cards}</div>` : UI.vazio('cartoes', 'Nenhum cartão cadastrado', 'Cadastre seus cartões para controlar limites, faturas e compras parceladas.', '<button class="btn btn--primary" onclick="Cartoes.abrirForm()">Cadastrar cartão</button>')}

      ${cartoes.length ? `<section class="card">
        <div class="card-cab"><div><h2>Faturas do mês</h2><span>Registrar o pagamento não gera uma nova despesa</span></div>${UI.seletorMes('mes-cartoes', mes)}</div>
        <div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Cartão</th><th>Mês</th><th class="num">Fatura</th><th>Status</th><th></th></tr></thead>
          <tbody>${faturasTabela}</tbody>
        </table></div>
      </section>` : ''}
    `;
  }

  function vistaCartao(cartao) {
    const fatura = Fin.fatura(cartao.id, mes);
    const paga = Fin.faturaPaga(cartao.id, mes);
    const usados = usadoDoCartao(cartao);
    const disponivel = Math.max(0, Number(cartao.limite) - usados);

    const compras = App.state.despesas
      .filter((d) => d.formaPagamento === 'credito' && d.cartaoId === cartao.id)
      .map((d) => {
        const parcela = Fin.parcelas(d).find((p) => p.mes === mes);
        return parcela ? { despesa: d, parcela } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.parcela.valor - a.parcela.valor);

    const futuras = Fin.parcelasFuturas(mes).filter((p) => p.despesa.cartaoId === cartao.id);

    const historico = [];
    for (let i = 5; i >= 0; i--) {
      const m = U.addMeses(mes, -i);
      historico.push({ mes: m, valor: Fin.fatura(cartao.id, m), paga: Fin.faturaPaga(cartao.id, m) });
    }
    const maxHist = Math.max(...historico.map((h) => h.valor), 1);

    return `
      ${UI.cabecalho({
        titulo: cartao.nome,
        subtitulo: `${U.esc(cartao.banco || 'Cartão')} · fechamento dia ${cartao.fechamento} · vencimento dia ${cartao.vencimento}`,
        acoes: `<a href="#/cartoes" class="btn btn--ghost" id="voltar">${icone('seta', 16)} Voltar</a>
          <button class="btn btn--primary" id="nova-compra">${icone('maisCirculo', 17)} Nova compra</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Limite total', valor: U.fmt(cartao.limite), iconeNome: 'cartoes' })}
        ${UI.stat({ rotulo: 'Limite utilizado', valor: U.fmt(usados), iconeNome: 'grafico', tom: 'warn', detalhe: `${U.pct(usados, cartao.limite).toFixed(0)}% do limite` })}
        ${UI.stat({ rotulo: 'Limite disponível', valor: U.fmt(disponivel), iconeNome: 'carteira', tom: 'pos' })}
        ${UI.stat({ rotulo: 'Fatura ' + U.mesLabel(mes), valor: U.fmt(fatura), iconeNome: 'calendario', tom: paga ? 'pos' : 'neg', detalhe: paga ? 'Pagamento registrado' : 'Em aberto' })}
      </div>

      <section class="card">
        <div class="card-cab">
          <div><h2>Fatura de ${U.mesLabel(mes, true)}</h2><span>${U.plural(compras.length, 'lançamento na fatura', 'lançamentos na fatura')}</span></div>
          <div class="card-acoes">${UI.seletorMes('mes-cartao', mes)}
            ${fatura > 0 && !paga ? `<button class="btn btn--primary btn--sm" id="pagar-fatura">Registrar pagamento</button>` : ''}
            ${paga ? `<button class="btn btn--ghost btn--sm" id="desfazer-fatura">Desfazer pagamento</button>` : ''}
          </div>
        </div>
        <div class="card-corpo">
          ${UI.barra(U.pct(fatura, cartao.limite || 1))}
          <div class="fatura-resumo">
            <div><span>Total da fatura</span><strong>${U.fmt(fatura)}</strong></div>
            <div><span>Limite disponível após esta fatura</span><strong>${U.fmt(Math.max(0, disponivel - 0))}</strong></div>
            <div><span>Comprometido em parcelas futuras</span><strong class="texto-warn">${U.fmt(futuras.reduce((s, p) => s + p.valor, 0))}</strong></div>
          </div>
        </div>
        ${compras.length ? `<div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Compra</th><th>Categoria</th><th>Data</th><th>Parcela</th><th class="num">Na fatura</th></tr></thead>
          <tbody>${compras.map(({ despesa: d, parcela }) => `<tr>
            <td><strong>${U.esc(d.nome)}</strong>${d.estabelecimento ? `<small class="texto-suave"> · ${U.esc(d.estabelecimento)}</small>` : ''}</td>
            <td>${Cat.nomeD(d.categoria)}</td>
            <td>${U.fmtData(d.data)}</td>
            <td>${parcela.total > 1 ? `${parcela.numero}/${parcela.total}` : 'À vista'}</td>
            <td class="num">${U.fmt(parcela.valor)}</td>
          </tr>`).join('')}</tbody>
        </table></div>` : `<div class="card-corpo">${UI.vazio('cartoes', 'Fatura sem lançamentos', 'Registre uma compra para vê-la nesta fatura.', '')}</div>`}
      </section>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Compras futuras</h2><span>Parcelas que ainda serão cobradas</span></div></div>
          ${futuras.length ? `<div class="tabela-rolagem tabela-curta"><table class="tabela">
            <thead><tr><th>Compra</th><th>Mês</th><th>Parcela</th><th class="num">Valor</th></tr></thead>
            <tbody>${futuras.slice(0, 12).map((p) => `<tr>
              <td>${U.esc(p.despesa.nome)}</td>
              <td>${U.mesLabel(p.mes)}</td>
              <td>${p.numero}/${p.total}</td>
              <td class="num">${U.fmt(p.valor)}</td>
            </tr>`).join('')}</tbody>
          </table></div>
          <div class="tabela-rodape">Total futuro: <strong>${U.fmt(futuras.reduce((s, p) => s + p.valor, 0))}</strong> em ${U.plural(futuras.length, 'parcela', 'parcelas')}</div>`
          : `<div class="card-corpo">${UI.vazio('check', 'Nenhuma parcela futura', 'Todas as compras deste cartão já foram faturadas.', '')}</div>`}
        </section>

        <section class="card">
          <div class="card-cab"><div><h2>Histórico de faturas</h2><span>Últimos 6 meses</span></div></div>
          <div class="card-corpo">
            <div class="hist-faturas">
              ${historico.map((h) => `<div class="hist-item">
                <span class="hist-mes">${U.mesLabel(h.mes)}</span>
                <div class="hist-barra"><span style="width:${(h.valor / maxHist) * 100}%"></span></div>
                <strong>${U.fmt(h.valor)}</strong>
                ${h.paga ? UI.badge('Paga', 'ok') : h.valor > 0 ? UI.badge('Aberta', 'warn') : UI.badge('—', 'muted')}
              </div>`).join('')}
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function render() {
    const cartao = App.state.cartoes.find((c) => c.id === aberto);
    if (aberto && !cartao) aberto = null;
    return cartao ? vistaCartao(cartao) : vistaLista();
  }

  function after() {
    document.getElementById('novo-cartao')?.addEventListener('click', () => abrirFormCartao());
    document.getElementById('nova-compra')?.addEventListener('click', () => abrirCompra(aberto));
    document.getElementById('pagar-fatura')?.addEventListener('click', async () => {
      const ok = await UI.confirmar({
        titulo: 'Registrar pagamento da fatura?',
        texto: `A fatura de <strong>${U.mesLabel(mes, true)}</strong> (${U.fmt(Fin.fatura(aberto, mes))}) será marcada como paga. O pagamento não é lançado como nova despesa, pois as compras já foram contabilizadas.`,
        botao: 'Confirmar pagamento',
        perigo: false
      });
      if (ok) await App.pagarFatura(aberto, mes);
    });
    document.getElementById('desfazer-fatura')?.addEventListener('click', async () => {
      const f = App.state.faturas.find((x) => x.cartaoId === aberto && x.mes === mes);
      if (f) await App.desfazerPagamentoFatura(f.id);
    });

    UI.ligarSeletorMes('mes-cartoes', (m) => { mes = m; Router.render(); });
    UI.ligarSeletorMes('mes-cartao', (m) => { mes = m; Router.render(); });

    document.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', () => { aberto = b.dataset.abrir; Router.render(); }));
    document.querySelectorAll('[data-compra]').forEach((b) => b.addEventListener('click', () => abrirCompra(b.dataset.compra)));
    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      abrirFormCartao(App.state.cartoes.find((c) => c.id === b.dataset.editar));
    }));
    document.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', async () => {
      const cartao = Fin.cartao(b.dataset.pagar);
      const ok = await UI.confirmar({
        titulo: 'Registrar pagamento da fatura?',
        texto: `Fatura de <strong>${U.esc(cartao.nome)}</strong> em ${U.mesLabel(mes, true)}: ${U.fmt(Fin.fatura(cartao.id, mes))}. As compras já foram contabilizadas como despesas, então o pagamento não gera novo lançamento.`,
        botao: 'Confirmar pagamento',
        perigo: false
      });
      if (ok) await App.pagarFatura(cartao.id, mes);
    }));
    document.querySelectorAll('[data-reabrir]').forEach((b) => b.addEventListener('click', async () => {
      const f = App.state.faturas.find((x) => x.cartaoId === b.dataset.reabrir && x.mes === mes);
      if (f) await App.desfazerPagamentoFatura(f.id);
    }));
    document.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const c = App.state.cartoes.find((x) => x.id === b.dataset.excluir);
      if (!c) return;
      const compras = App.state.despesas.filter((d) => d.cartaoId === c.id);
      if (compras.length) {
        UI.toast(`Este cartão tem ${U.plural(compras.length, 'compra', 'compras')}. Exclua ou transfira essas compras antes.`, 'erro');
        return;
      }
      const ok = await UI.confirmar({
        titulo: 'Excluir cartão?',
        texto: `O cartão <strong>${U.esc(c.nome)}</strong> e o histórico de faturas dele serão removidos.`,
        botao: 'Excluir cartão'
      });
      if (ok) {
        for (const f of App.state.faturas.filter((x) => x.cartaoId === c.id)) await DB.del('faturas', f.id);
        await App.excluir('cartoes', c.id, c.nome, 'cartoes');
      }
    }));
  }

  Router.registrar('cartoes', { render, after });

  return {
    abrirForm: abrirFormCartao,
    abrirCompra,
    render,
    after,
    irPara: (id) => { aberto = id; }
  };
})();
