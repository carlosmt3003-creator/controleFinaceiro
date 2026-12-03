/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   orcamento.js — Orçamento familiar: limites por categoria e consumo real.
   ========================================================================= */
'use strict';

const Orcamento = (() => {
  let mes = U.mesAtual();

  function orcamentosDoMes(m) {
    return App.state.orcamentos.filter((o) => o.mes === m);
  }

  function mediaCategoria(categoria) {
    let soma = 0;
    for (let i = 1; i <= 3; i++) {
      soma += Fin.resumoMes(U.addMeses(mes, -i)).porCategoria[categoria] || 0;
    }
    return soma / 3;
  }

  function abrirForm(categoriaFoco) {
    const atuais = {};
    orcamentosDoMes(mes).forEach((o) => { atuais[o.categoria] = Number(o.limite) || 0; });
    const gastos = Fin.resumoMes(mes).porCategoria;

    const linhas = CATEGORIAS_DESPESA.map((c) => `
      <div class="orcamento-linha">
        <div class="orcamento-cat">
          <span>${c.icone}</span>
          <div><strong>${c.nome}</strong><small>Gasto atual: ${U.fmt(gastos[c.id] || 0)} · média 3 meses: ${U.fmt(mediaCategoria(c.id))}</small></div>
        </div>
        <div class="campo-moeda campo-moeda--compacto">
          <span>R$</span>
          <input type="text" inputmode="decimal" name="cat_${c.id}" value="${atuais[c.id] ? String(atuais[c.id]).replace('.', ',') : ''}" placeholder="Sem limite" ${categoriaFoco === c.id ? 'autofocus' : ''}>
        </div>
      </div>`).join('');

    UI.modal({
      titulo: 'Definir orçamento de ' + U.mesLabel(mes, true),
      subtitulo: 'Deixe em branco as categorias que não terão limite definido.',
      tamanho: 'md',
      textoBotao: 'Salvar orçamento',
      corpo: `<div class="orcamento-form">${linhas}</div>`,
      aoEnviar: async (dados) => {
        let definidos = 0;
        for (const c of CATEGORIAS_DESPESA) {
          const valor = U.numero(dados['cat_' + c.id]);
          const existente = App.state.orcamentos.find((o) => o.mes === mes && o.categoria === c.id);
          if (valor > 0) {
            definidos++;
            await DB.put('orcamentos', {
              id: existente?.id || DB.novoId(),
              categoria: c.id,
              limite: valor,
              mes,
              criadoEm: existente?.criadoEm || new Date().toISOString()
            });
          } else if (existente) {
            await DB.del('orcamentos', existente.id);
          }
        }
        await DB.registrar('orcamento', 'Orçamento atualizado', `${U.mesLabel(mes, true)} · ${definidos} categoria(s) com limite.`);
        await App.carregarEstado();
        await Router.render();
        UI.toast('Orçamento salvo.');
      }
    });
  }

  async function copiarMesAnterior() {
    const anterior = U.addMeses(mes, -1);
    const origem = orcamentosDoMes(anterior);
    if (!origem.length) { UI.toast('O mês anterior não tem orçamento definido.', 'info'); return; }
    const ok = await UI.confirmar({
      titulo: 'Copiar orçamento?',
      texto: `Os limites de <strong>${U.mesLabel(anterior, true)}</strong> serão copiados para <strong>${U.mesLabel(mes, true)}</strong>, substituindo os valores atuais deste mês.`,
      botao: 'Copiar limites',
      perigo: false
    });
    if (!ok) return;
    for (const o of orcamentosDoMes(mes)) await DB.del('orcamentos', o.id);
    await DB.putMany('orcamentos', origem.map((o) => ({
      id: DB.novoId(), categoria: o.categoria, limite: o.limite, mes, criadoEm: new Date().toISOString()
    })));
    await DB.registrar('orcamento', 'Orçamento copiado', `De ${U.mesLabel(anterior)} para ${U.mesLabel(mes)}.`);
    await App.carregarEstado();
    await Router.render();
    UI.toast('Orçamento copiado do mês anterior.');
  }

  function render() {
    const resumo = Fin.resumoMes(mes);
    const orcamentos = orcamentosDoMes(mes);
    const totalLimite = orcamentos.reduce((s, o) => s + Number(o.limite || 0), 0);
    const totalGasto = orcamentos.reduce((s, o) => s + (resumo.porCategoria[o.categoria] || 0), 0);
    const estouradas = orcamentos.filter((o) => (resumo.porCategoria[o.categoria] || 0) > Number(o.limite));
    const restante = totalLimite - totalGasto;

    const linhas = orcamentos
      .sort((a, b) => (resumo.porCategoria[b.categoria] || 0) / (b.limite || 1) - (resumo.porCategoria[a.categoria] || 0) / (a.limite || 1))
      .map((o) => {
        const gasto = resumo.porCategoria[o.categoria] || 0;
        const limite = Number(o.limite) || 0;
        const pct = U.pct(gasto, limite || 1);
        const sobra = limite - gasto;
        const media = mediaCategoria(o.categoria);
        const status = pct > 100 ? UI.badge('Estourado', 'neg') : pct >= 85 ? UI.badge('Atenção', 'warn') : UI.badge('Dentro do limite', 'ok');
        return `<tr>
          <td><div class="celula-nome"><span class="celula-ico">${Cat.iconeD(o.categoria)}</span>
            <div><strong>${Cat.nomeD(o.categoria)}</strong><small>Média 3 meses: ${U.fmt(media)}</small></div></div></td>
          <td class="num">${U.fmt(limite)}</td>
          <td class="num">${U.fmt(gasto)}</td>
          <td class="num ${sobra < 0 ? 'texto-neg' : 'texto-pos'}">${U.fmt(sobra)}</td>
          <td class="col-barra"><div class="barra-celula">${UI.barra(pct)}<span>${pct.toFixed(0)}%</span></div></td>
          <td>${status}</td>
          <td class="col-acoes"><button class="icon-btn" data-editar="${o.categoria}" title="Editar limite">${icone('editar', 16)}</button></td>
        </tr>`;
      }).join('');

    const semLimite = CATEGORIAS_DESPESA
      .filter((c) => !orcamentos.some((o) => o.categoria === c.id) && (resumo.porCategoria[c.id] || 0) > 0)
      .sort((a, b) => (resumo.porCategoria[b.id] || 0) - (resumo.porCategoria[a.id] || 0))
      .slice(0, 4);

    return `
      ${UI.cabecalho({
        titulo: 'Orçamento familiar',
        subtitulo: `Planejado x gasto em <strong>${U.mesLabel(mes, true)}</strong> — o alerta aparece antes de o limite estourar.`,
        acoes: `${UI.seletorMes('mes-orcamento', mes)}
          <button class="btn btn--ghost" id="copiar-orcamento">${icone('upload', 16)} Copiar mês anterior</button>
          <button class="btn btn--primary" id="definir-orcamento">${icone('maisCirculo', 17)} Definir limites</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Orçamento planejado', valor: U.fmt(totalLimite), iconeNome: 'alvo', detalhe: `${U.plural(orcamentos.length, 'categoria com limite', 'categorias com limite')}` })}
        ${UI.stat({ rotulo: 'Gasto nas categorias', valor: U.fmt(totalGasto), iconeNome: 'despesas', tom: 'neg', detalhe: `${U.pct(totalGasto, totalLimite || 1).toFixed(0)}% do planejado` })}
        ${UI.stat({ rotulo: 'Disponível para gastar', valor: U.fmt(restante), iconeNome: 'carteira', tom: restante < 0 ? 'neg' : 'pos', detalhe: restante < 0 ? 'Orçamento total já ultrapassado' : 'Ainda dentro do planejado' })}
        ${UI.stat({ rotulo: 'Categorias estouradas', valor: String(estouradas.length), iconeNome: 'alerta', tom: estouradas.length ? 'neg' : 'pos', detalhe: estouradas.length ? estouradas.map((o) => Cat.nomeD(o.categoria)).slice(0, 3).join(', ') : 'Tudo dentro do limite' })}
      </div>

      ${estouradas.length ? `<div class="alerta-lista">
        ${estouradas.map((o) => `<div class="alerta alerta--neg">
          <span class="alerta-ico">${icone('alerta', 18)}</span>
          <div><strong>Limite ultrapassado em ${Cat.nomeD(o.categoria)}</strong>
          <span>Gasto de ${U.fmt(resumo.porCategoria[o.categoria])} contra ${U.fmt(o.limite)} planejados — excedente de ${U.fmt((resumo.porCategoria[o.categoria] || 0) - o.limite)}.</span></div>
          <button class="btn btn--sm btn--ghost" data-editar="${o.categoria}">Revisar</button>
        </div>`).join('')}
      </div>` : ''}

      <section class="card">
        <div class="card-cab"><div><h2>Limites por categoria</h2><span>Consumo calculado sobre os gastos reais do mês</span></div></div>
        ${orcamentos.length ? `<div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Categoria</th><th class="num">Limite</th><th class="num">Gasto</th><th class="num">Restante</th><th class="col-barra">Consumo</th><th>Status</th><th></th></tr></thead>
          <tbody>${linhas}</tbody>
        </table></div>
        <div class="tabela-rodape">Planejado <strong>${U.fmt(totalLimite)}</strong> · Gasto <strong>${U.fmt(totalGasto)}</strong> · Restante <strong class="${restante < 0 ? 'texto-neg' : 'texto-pos'}">${U.fmt(restante)}</strong></div>`
        : UI.vazio('alvo', 'Nenhum limite definido', 'Defina limites por categoria para comparar o planejado com o que realmente foi gasto.', '<button class="btn btn--primary btn--sm" onclick="Orcamento.abrirForm()">Definir limites</button>')}
      </section>

      ${semLimite.length ? `<div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Sugestões de orçamento</h2><span>Categorias com gasto e sem limite definido</span></div></div>
          <div class="card-corpo"><div class="barras-lista">
            ${semLimite.map((c) => {
              const gasto = resumo.porCategoria[c.id] || 0;
              const media = mediaCategoria(c.id);
              const sugestao = Math.ceil((c.essencial ? media : media * 0.9) / 10) * 10;
              return `<div class="barra-item">
                <div class="barra-item-topo"><span>${c.icone} ${c.nome}</span><strong>${U.fmt(gasto)}</strong></div>
                <div class="sugestao-barra"><span style="width:${Math.min(100, U.pct(gasto, Math.max(media, gasto) || 1))}%"></span></div>
                <small>Média dos últimos 3 meses: ${U.fmt(media)} — sugerimos planejar ${U.fmt(sugestao)}${c.essencial ? '' : ' (10% abaixo da média)'}.</small>
              </div>`;
            }).join('')}
          </div></div>
        </section>
        <section class="card">
          <div class="card-cab"><div><h2>Planejado x realizado</h2><span>Top categorias com limite</span></div></div>
          <div class="card-corpo"><div class="chart-caixa"><canvas id="g-orcamento" class="chart"></canvas></div>
            <div class="legenda-chart"><span><i style="background:#64748b"></i>Planejado</span><span><i style="background:#10b981"></i>Gasto</span></div>
          </div>
        </section>
      </div>` : ''}
    `;
  }

  function after() {
    document.getElementById('definir-orcamento')?.addEventListener('click', () => abrirForm());
    document.getElementById('copiar-orcamento')?.addEventListener('click', copiarMesAnterior);
    UI.ligarSeletorMes('mes-orcamento', (m) => { mes = m; Router.render(); });
    document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => abrirForm(b.dataset.editar)));

    const canvas = document.getElementById('g-orcamento');
    if (canvas) {
      const resumo = Fin.resumoMes(mes);
      const lista = orcamentosDoMes(mes)
        .sort((a, b) => Number(b.limite) - Number(a.limite))
        .slice(0, 6);
      const curto = (n) => (n.length > 10 ? n.slice(0, 9).trimEnd() + '.' : n);
      Chart.agrupadas(canvas, {
        labels: lista.map((o) => curto(Cat.nomeD(o.categoria))),
        series: [
          { nome: 'Planejado', cor: '#64748b', dados: lista.map((o) => Number(o.limite)) },
          { nome: 'Gasto', cor: '#10b981', dados: lista.map((o) => resumo.porCategoria[o.categoria] || 0) }
        ]
      });
    }
  }

  Router.registrar('orcamento', { render, after });

  return { abrirForm, render, after };
})();
