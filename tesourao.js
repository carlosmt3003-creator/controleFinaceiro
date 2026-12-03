/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   tesourao.js — Tesourão de gastos: metas de redução e economia real.
   ========================================================================= */
'use strict';

const Tesourao = (() => {
  let mes = U.mesAtual();

  function config() {
    const c = App.state.configuracoes.find((x) => x.chave === 'tesourao');
    return Object.assign({
      metaMensal: 0,
      percentual: 15,
      categorias: [],
      limitesSemanais: {},
      inicio: U.mesAtual()
    }, c ? c.valor : {});
  }

  async function salvarConfig(nova) {
    await DB.setConfig('tesourao', nova);
    await DB.registrar('tesourao', 'Configuração atualizada', `Meta ${U.fmt(nova.metaMensal)} · ${nova.percentual}% de redução em ${nova.categorias.length} categoria(s).`);
    await App.carregarEstado();
    await Router.render();
  }

  function abrirForm() {
    const cfg = config();
    const selecionadas = new Set(cfg.categorias);

    const categoriasHtml = CATEGORIAS_DESPESA.map((c) => `
      <label class="check-cat ${selecionadas.has(c.id) ? 'marcado' : ''}" data-cat="${c.id}">
        <input type="checkbox" name="cats" value="${c.id}" ${selecionadas.has(c.id) ? 'checked' : ''}>
        <span class="caixa"></span>
        <span class="check-cat-txt"><strong>${c.icone} ${c.nome}</strong>
          <small>${c.essencial ? 'Essencial' : 'Ajustável'} · média 3m ${U.fmt(mediaCategoria(c.id))}</small></span>
      </label>`).join('');

    UI.modal({
      titulo: 'Configurar o Tesourão',
      subtitulo: 'Escolha onde cortar sem comprometer o que é essencial para a casa.',
      tamanho: 'lg',
      textoBotao: 'Salvar metas',
      corpo: `
        <div class="form-grid">
          ${UI.campo({ nome: 'metaMensal', rotulo: 'Meta de economia mensal', tipo: 'numero', prefixo: true, placeholder: '0,00', valor: cfg.metaMensal ? String(cfg.metaMensal).replace('.', ',') : '', dica: 'Quanto a família quer economizar por mês.' })}
          ${UI.campo({ nome: 'percentual', rotulo: 'Redução pretendida', tipo: 'numero', placeholder: '15', valor: String(cfg.percentual).replace('.', ','), dica: 'Percentual de corte nas categorias escolhidas.' })}
          ${UI.campo({ nome: 'inicio', rotulo: 'Início dos cortes', tipo: 'month', valor: cfg.inicio || U.mesAtual(), dica: 'A economia passa a ser medida a partir deste mês.' })}
        </div>
        <div class="secao-form"><h3>Categorias para reduzir</h3><p>Toque nas categorias que farão parte do plano de corte.</p></div>
        <div class="check-cats">${categoriasHtml}</div>
        <div class="secao-form"><h3>Limites semanais</h3><p>Opcional: defina um teto semanal por categoria para acompanhar o dia a dia.</p></div>
        <div class="form-grid form-grid--semanais">
          ${CATEGORIAS_DESPESA.filter((c) => selecionadas.has(c.id)).map((c) => UI.campo({
            nome: 'sem_' + c.id, rotulo: c.nome, tipo: 'numero', prefixo: true, placeholder: 'Sem limite',
            valor: cfg.limitesSemanais[c.id] ? String(cfg.limitesSemanais[c.id]).replace('.', ',') : ''
          })).join('')}
        </div>`,
      aoAbrir: (overlay) => {
        overlay.querySelectorAll('.check-cat input').forEach((chk) => {
          chk.addEventListener('change', () => {
            chk.closest('.check-cat').classList.toggle('marcado', chk.checked);
          });
        });
      },
      aoEnviar: async (dados) => {
        const percentual = U.numero(dados.percentual);
        if (percentual <= 0 || percentual > 90) throw new Error('O percentual de redução deve estar entre 1% e 90%.');
        const categorias = Array.from(document.querySelectorAll('.check-cat input:checked')).map((c) => c.value);
        if (!categorias.length) throw new Error('Escolha ao menos uma categoria para reduzir.');
        const limites = {};
        categorias.forEach((id) => {
          const v = U.numero(dados['sem_' + id]);
          if (v > 0) limites[id] = v;
        });
        await salvarConfig({
          metaMensal: U.numero(dados.metaMensal),
          percentual,
          categorias,
          limitesSemanais: limites,
          inicio: dados.inicio || U.mesAtual()
        });
        UI.toast('Metas do Tesourão atualizadas.');
      }
    });
  }

  function mediaCategoria(categoria) {
    let soma = 0;
    for (let i = 1; i <= 3; i++) soma += Fin.resumoMes(U.addMeses(mes, -i)).porCategoria[categoria] || 0;
    return soma / 3;
  }

  function gastoNoMes(categoria) {
    return Fin.resumoMes(mes).porCategoria[categoria] || 0;
  }

  function semanaAtual() {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const seg = new Date(hoje);
    seg.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7));
    const dom = new Date(seg);
    dom.setDate(seg.getDate() + 6);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { inicio: iso(seg), fim: iso(dom) };
  }

  function gastoSemana(categoria) {
    const s = semanaAtual();
    return App.state.despesas
      .filter((d) => d.categoria === categoria && d.data >= s.inicio && d.data <= s.fim)
      .reduce((soma, d) => soma + (Number(d.valor) || 0), 0);
  }

  function render() {
    const cfg = config();
    const resumo = Fin.resumoMes(mes);
    const totalGeral = Object.values(resumo.porCategoria).reduce((a, b) => a + b, 0);
    const naoEssenciais = CATEGORIAS_DESPESA.filter((c) => !c.essencial)
      .reduce((s, c) => s + (resumo.porCategoria[c.id] || 0), 0);
    const potencial = naoEssenciais * (cfg.percentual / 100);

    const linhasCats = cfg.categorias.map((id) => {
      const media = mediaCategoria(id);
      const atual = gastoNoMes(id);
      const diferenca = media - atual;
      const economia = Math.max(0, diferenca);
      const metaCat = media * (cfg.percentual / 100);
      const atingiu = economia >= metaCat * 0.99;
      return { id, media, atual, diferenca, economia, metaCat, atingiu };
    });

    const economiaTotal = linhasCats.reduce((s, l) => s + l.economia, 0);
    const metaTotal = cfg.metaMensal || linhasCats.reduce((s, l) => s + l.metaCat, 0);
    const pctMeta = metaTotal ? (economiaTotal / metaTotal) * 100 : 0;

    const tabela = linhasCats.length ? `<div class="tabela-rolagem"><table class="tabela">
      <thead><tr><th>Categoria</th><th class="num">Média antes</th><th class="num">Gasto atual</th><th class="num">Economia</th><th class="col-barra">Meta da categoria</th><th>Status</th></tr></thead>
      <tbody>${linhasCats.map((l) => `<tr>
        <td><div class="celula-nome"><span class="celula-ico">${Cat.iconeD(l.id)}</span>
          <div><strong>${Cat.nomeD(l.id)}</strong><small>${Cat.essencialD(l.id) ? 'Essencial' : 'Ajustável'}</small></div></div></td>
        <td class="num">${U.fmt(l.media)}</td>
        <td class="num">${U.fmt(l.atual)}</td>
        <td class="num ${l.economia > 0 ? 'texto-pos' : 'texto-suave'}">${l.economia > 0 ? '+ ' + U.fmt(l.economia) : U.fmt(l.diferenca)}</td>
        <td class="col-barra"><div class="barra-celula">${UI.barra(U.pct(l.economia, l.metaCat || 1), l.atingiu ? 'pos' : 'warn')}<span>${U.pct(l.economia, l.metaCat || 1).toFixed(0)}%</span></div></td>
        <td>${l.atingiu ? UI.badge('Meta atingida', 'ok') : l.economia > 0 ? UI.badge('Em progresso', 'warn') : UI.badge('Sem redução', 'neg')}</td>
      </tr>`).join('')}</tbody>
    </table></div>` : '';

    const semanais = Object.entries(cfg.limitesSemanais || {}).map(([id, limite]) => {
      const gasto = gastoSemana(id);
      const pct = U.pct(gasto, limite);
      return `<div class="barra-item">
        <div class="barra-item-topo"><span>${Cat.nomeD(id)}</span><strong>${U.fmt(gasto)} <small class="texto-suave">/ ${U.fmt(limite)}</small></strong></div>
        ${UI.barra(pct)}
        <small>${pct > 100 ? `Limite semanal ultrapassado em ${U.fmt(gasto - limite)}` : `${U.fmt(limite - gasto)} ainda disponíveis nesta semana`}</small>
      </div>`;
    }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Tesourão de gastos',
        subtitulo: 'Corte o que é ajustável, preserve o essencial e acompanhe a economia real.',
        acoes: `${UI.seletorMes('mes-tesourao', mes)}<button class="btn btn--primary" id="config-tesourao">${icone('tesourao', 17)} Configurar metas</button>`
      })}
      <div class="grid grid--4">
        ${UI.stat({ rotulo: 'Meta de economia', valor: U.fmt(metaTotal), iconeNome: 'alvo', detalhe: cfg.metaMensal ? 'Meta mensal definida por você' : `${cfg.percentual}% sobre a média das categorias escolhidas` })}
        ${UI.stat({ rotulo: 'Economia gerada', valor: U.fmt(economiaTotal), iconeNome: 'tesourao', tom: 'pos', detalhe: `Comparado à média dos 3 meses anteriores`, variacao: null })}
        ${UI.stat({ rotulo: 'Progresso da meta', valor: pctMeta.toFixed(0) + '%', iconeNome: 'grafico', tom: pctMeta >= 100 ? 'pos' : 'warn', detalhe: pctMeta >= 100 ? 'Meta batida neste mês' : `Faltam ${U.fmt(Math.max(0, metaTotal - economiaTotal))}` })}
        ${UI.stat({ rotulo: 'Potencial mantendo essenciais', valor: U.fmt(potencial), iconeNome: 'escudo', detalhe: `${cfg.percentual}% das despesas ajustáveis (${U.fmtCurto(naoEssenciais)})` })}
      </div>

      <section class="card">
        <div class="card-cab"><div><h2>Antes x depois dos cortes</h2><span>Média dos 3 meses anteriores comparada ao mês atual</span></div>
          <span class="badge badge--muted">Início: ${cfg.inicio ? U.mesLabel(cfg.inicio, true) : 'não definido'}</span></div>
        <div class="card-corpo">
          ${cfg.categorias.length ? `<div class="chart-caixa"><canvas id="g-tesourao" class="chart"></canvas></div>` : ''}
          <div class="legenda-chart"><span><i style="background:#64748b"></i>Média antes</span><span><i style="background:#10b981"></i>Gasto atual</span></div>
        </div>
        ${cfg.categorias.length ? tabela : `<div class="card-corpo">${UI.vazio('tesourao', 'Nenhuma categoria no plano', 'Escolha categorias para cortar e o Tesourão passa a comparar seus gastos.', '<button class="btn btn--primary btn--sm" onclick="Tesourao.abrirForm()">Configurar metas</button>')}</div>`}
      </section>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Limites semanais</h2><span>Semana atual (segunda a domingo)</span></div></div>
          <div class="card-corpo">
            ${semanais || `<p class="texto-suave">Defina limites semanais na configuração do Tesourão para controlar o dia a dia.</p>`}
          </div>
        </section>
        <section class="card">
          <div class="card-cab"><div><h2>Onde está o dinheiro</h2><span>Participação de cada grupo no total do mês</span></div></div>
          <div class="card-corpo">
            <div class="split-essenciais">
              <div class="split-item">
                <span class="split-rotulo">Essenciais</span>
                <strong>${U.fmt(totalGeral - naoEssenciais)}</strong>
                ${UI.barra(U.pct(totalGeral - naoEssenciais, totalGeral || 1), 'pos')}
                <small>${U.pct(totalGeral - naoEssenciais, totalGeral || 1).toFixed(0)}% das despesas do mês</small>
              </div>
              <div class="split-item">
                <span class="split-rotulo">Ajustáveis</span>
                <strong>${U.fmt(naoEssenciais)}</strong>
                ${UI.barra(U.pct(naoEssenciais, totalGeral || 1), 'warn')}
                <small>${U.pct(naoEssenciais, totalGeral || 1).toFixed(0)}% das despesas do mês</small>
              </div>
            </div>
            <div class="aviso-informativo aviso-informativo--compacto">${icone('escudo', 15)}
              <p>Essenciais (mercado, saúde, moradia, contas) não entram no plano de corte. O Tesourão só mede economia nas categorias que você escolher.</p>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function after() {
    document.getElementById('config-tesourao')?.addEventListener('click', abrirForm);
    UI.ligarSeletorMes('mes-tesourao', (m) => { mes = m; Router.render(); });

    const cfg = config();
    const canvas = document.getElementById('g-tesourao');
    if (canvas && cfg.categorias.length) {
      const curto = (n) => (n.length > 10 ? n.slice(0, 9).trimEnd() + '.' : n);
      Chart.agrupadas(canvas, {
        labels: cfg.categorias.map((id) => curto(Cat.nomeD(id))),
        series: [
          { nome: 'Média antes', cor: '#64748b', dados: cfg.categorias.map((id) => mediaCategoria(id)) },
          { nome: 'Gasto atual', cor: '#10b981', dados: cfg.categorias.map((id) => gastoNoMes(id)) }
        ]
      });
    }
  }

  Router.registrar('tesourao', { render, after });

  return { abrirForm, render, after };
})();
