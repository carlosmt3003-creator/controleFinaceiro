/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   auditoria.js — Auditoria financeira inteligente baseada nos dados reais.
   -------------------------------------------------------------------------
   Regras: nenhuma informação é inventada. Toda conclusão deriva de lançamentos
   cadastrados. Categorias essenciais nunca são tratadas como desperdício.
   ========================================================================= */
'use strict';

const Auditoria = (() => {
  let mes = U.mesAtual();

  const normalizar = (t) => String(t || '').trim().toLowerCase();

  function mediaCategoria(id, m) {
    let soma = 0;
    for (let i = 1; i <= 3; i++) soma += Fin.resumoMes(U.addMeses(m, -i)).porCategoria[id] || 0;
    return soma / 3;
  }

  function analisar(m) {
    const resumo = Fin.resumoMes(m);
    const anterior = Fin.resumoMes(U.addMeses(m, -1));
    const total = resumo.despesas;
    const insights = [];

    if (total <= 0) return { insights, resumo, total };

    /* 1. Categorias que mais consomem */
    const categorias = Object.entries(resumo.porCategoria)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    const top = categorias.slice(0, 3);
    if (top.length) {
      insights.push({
        tipo: 'info',
        titulo: 'Categorias que mais consomem',
        texto: top.map(([id, v], i) => `${i + 1}º ${Cat.nomeD(id)} — ${U.fmt(v)} (${U.pct(v, total).toFixed(0)}%)`).join(' · ') + '.',
        acao: 'Concentre o planejamento do orçamento nessas categorias: pequenas reduções percentuais geram o maior efeito.',
        economia: 0
      });
    }

    /* 2. Compras pequenas e frequentes (contagem real de compras no mês) */
    const comprasMes = App.state.despesas.filter((d) => U.mesDaData(d.data) === m);
    const pequenasPorCat = {};
    comprasMes.forEach((d) => {
      const valor = Number(d.valor) || 0;
      if (valor <= 40 && valor > 0) {
        const c = d.categoria || 'outros';
        if (!pequenasPorCat[c]) pequenasPorCat[c] = { qtd: 0, total: 0 };
        pequenasPorCat[c].qtd++;
        pequenasPorCat[c].total += valor;
      }
    });
    Object.entries(pequenasPorCat)
      .filter(([, v]) => v.qtd >= 4)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 3)
      .forEach(([cat, v]) => {
        const media = v.total / v.qtd;
        insights.push({
          tipo: 'oportunidade',
          categoria: cat,
          titulo: `Compras pequenas e frequentes em ${Cat.nomeD(cat)}`,
          texto: `Você realizou ${v.qtd} compras em ${Cat.nomeD(cat)} neste mês, somando ${U.fmt(v.total)} (média de ${U.fmt(media)} por compra).`,
          acao: 'Compras miúdas somam mais do que parecem. Estipule um teto semanal para essa categoria e revise a frequência.',
          economia: Math.round(v.total * 0.25 * 100) / 100
        });
      });

    /* 3. Gastos que aumentaram */
    Object.entries(resumo.porCategoria).forEach(([cat, atual]) => {
      const antes = anterior.porCategoria[cat] || 0;
      if (antes >= 40) {
        const variacao = ((atual - antes) / antes) * 100;
        if (variacao >= 15) {
          insights.push({
            tipo: 'alerta',
            categoria: cat,
            titulo: `Gastos com ${Cat.nomeD(cat)} aumentaram`,
            texto: `Os gastos com ${Cat.nomeD(cat)} aumentaram ${variacao.toFixed(0)}% em comparação ao mês anterior (${U.fmt(antes)} → ${U.fmt(atual)}).`,
            acao: Cat.essencialD(cat)
              ? 'Como é uma categoria essencial, verifique se houve aumento de preço ou de consumo antes de cortar.'
              : 'Revise o que mudou neste mês e tente retomar o patamar anterior.',
            economia: Cat.essencialD(cat) ? 0 : Math.round((atual - antes) * 100) / 100
          });
        }
      }
    });

    /* 4. Despesas recorrentes */
    const porNome = {};
    App.state.despesas.forEach((d) => {
      if (!d.nome) return;
      const chave = normalizar(d.nome);
      if (!porNome[chave]) porNome[chave] = { nome: d.nome, meses: new Set(), valor: 0, categoria: d.categoria };
      porNome[chave].meses.add(U.mesDaData(d.data));
      if (U.mesDaData(d.data) === m) porNome[chave].valor = Number(d.valor) || 0;
    });
    const recorrentes = Object.values(porNome).filter((r) => r.meses.size >= 3 && r.valor > 0);
    if (recorrentes.length) {
      const totalRec = recorrentes.reduce((s, r) => s + r.valor, 0);
      insights.push({
        tipo: 'info',
        agregado: true,
        titulo: 'Despesas recorrentes',
        texto: `${U.plural(recorrentes.length, 'despesa se repete', 'despesas se repetem')} há pelo menos 3 meses, somando ${U.fmt(totalRec)} por mês.`,
        acao: 'Recorrências são bons candidatos a renegociação: compare preços anualmente e revise contratos.',
        economia: Math.round(totalRec * 0.1 * 100) / 100,
        lista: recorrentes.sort((a, b) => b.valor - a.valor).slice(0, 5).map((r) => `${r.nome} — ${U.fmt(r.valor)}`)
      });
    }

    /* 5. Assinaturas */
    const assinaturas = comprasMes.filter((d) => d.categoria === 'assinaturas');
    if (assinaturas.length) {
      const totalAssin = assinaturas.reduce((s, d) => s + (Number(d.valor) || 0), 0);
      const poucoUsadas = assinaturas.filter((d) => d.utilizacao === 'baixa');
      const semInfo = assinaturas.filter((d) => !d.utilizacao);
      insights.push({
        tipo: poucoUsadas.length ? 'oportunidade' : 'info',
        categoria: 'assinaturas',
        titulo: 'Assinaturas ativas',
        texto: `${U.plural(assinaturas.length, 'assinatura', 'assinaturas')} somando ${U.fmt(totalAssin)} por mês (${U.fmt(totalAssin * 12)} por ano).`
          + (poucoUsadas.length ? ` ${U.plural(poucoUsadas.length, 'assinatura está marcada', 'assinaturas estão marcadas')} como pouco utilizada.` : '')
          + (semInfo.length ? ` ${U.plural(semInfo.length, 'assinatura ainda está', 'assinaturas ainda estão')} sem informação de uso.` : ''),
        acao: poucoUsadas.length
          ? 'Cancele ou pause as assinaturas marcadas como pouco utilizadas e reavalie as demais.'
          : 'Informe a utilização de cada assinatura no lançamento para a auditoria identificar desperdícios.',
        economia: poucoUsadas.reduce((s, d) => s + (Number(d.valor) || 0), 0),
        lista: assinaturas.map((d) => `${d.nome} — ${U.fmt(d.valor)}${d.utilizacao ? ' (' + d.utilizacao + ')' : ''}`)
      });
    }

    /* 6. Compras parceladas */
    const parceladas = App.state.despesas.filter((d) => d.formaPagamento === 'credito' && Number(d.parcelas) > 1);
    const futuras = Fin.parcelasFuturas(m);
    const totalFuturo = futuras.reduce((s, p) => s + p.valor, 0);
    const renda = resumo.receitas || Fin.totalReceitas(U.addMeses(m, -1));
    if (totalFuturo > 0) {
      const pesoTxt = renda ? ` — equivale a ${U.pct(totalFuturo, renda).toFixed(0)}% de uma renda mensal de ${U.fmt(renda)}` : '';
      insights.push({
        tipo: totalFuturo > renda * 0.3 && renda ? 'alerta' : 'atencao',
        titulo: 'Comprometimento com parcelas futuras',
        texto: `Existem ${U.fmt(totalFuturo)} comprometidos em parcelas futuras de ${U.plural(parceladas.length, 'compra parcelada', 'compras parceladas')}${pesoTxt}.`,
        acao: totalFuturo > renda * 0.3 && renda
          ? 'Evite novas compras parceladas até reduzir esse compromisso: acima de 30% da renda, ele limita a margem da família.'
          : 'Mantenha o controle: antes de parcelar, simule a soma das parcelas no orçamento do mês.',
        economia: 0
      });
    }

    /* 7. Concentração por estabelecimento */
    const porEstab = {};
    comprasMes.forEach((d) => {
      const e = normalizar(d.estabelecimento);
      if (!e) return;
      if (!porEstab[e]) porEstab[e] = { nome: d.estabelecimento, qtd: 0, total: 0 };
      porEstab[e].qtd++;
      porEstab[e].total += Number(d.valor) || 0;
    });
    Object.values(porEstab)
      .filter((e) => e.qtd >= 3 && e.total >= 80)
      .sort((a, b) => b.total - a.total)
      .slice(0, 2)
      .forEach((e) => {
        insights.push({
          tipo: 'atencao',
          titulo: `Concentração em ${e.nome}`,
          texto: `${U.plural(e.qtd, 'compra', 'compras')} em ${e.nome} neste mês, totalizando ${U.fmt(e.total)} (${U.pct(e.total, total).toFixed(0)}% das despesas).`,
          acao: 'Concentrar compras pode indicar conveniência (preço maior) ou fidelidade. Compare com alternativas próximas.',
          economia: 0
        });
      });

    /* 8. Orçamento */
    App.state.orcamentos.filter((o) => o.mes === m).forEach((o) => {
      const gasto = resumo.porCategoria[o.categoria] || 0;
      const limite = Number(o.limite) || 0;
      if (limite > 0 && gasto > limite) {
        insights.push({
          tipo: 'alerta',
          categoria: o.categoria,
          titulo: `Orçamento ultrapassado: ${Cat.nomeD(o.categoria)}`,
          texto: `Você ultrapassou o orçamento definido para ${Cat.nomeD(o.categoria)}: ${U.fmt(gasto)} gastos contra ${U.fmt(limite)} planejados (excedente de ${U.fmt(gasto - limite)}).`,
          acao: 'Revise o limite ou ajuste o consumo até o fim do mês para não comprometer outras categorias.',
          economia: Math.round((gasto - limite) * 100) / 100
        });
      }
    });

    /* 9. Oportunidades gerais */
    const naoEssencial = categorias
      .filter(([id]) => !Cat.essencialD(id))
      .reduce((s, [, v]) => s + v, 0);
    if (total > 0 && naoEssencial / total > 0.25) {
      insights.push({
        tipo: 'oportunidade',
        agregado: true,
        titulo: 'Peso das despesas ajustáveis',
        texto: `${U.pct(naoEssencial, total).toFixed(0)}% das despesas do mês (${U.fmt(naoEssencial)}) estão em categorias ajustáveis: lazer, compras online, assinaturas e outros.`,
        acao: `Reduzir 15% dessas despesas liberaria cerca de ${U.fmt(naoEssencial * 0.15)} por mês, sem mexer no que é essencial.`,
        economia: Math.round(naoEssencial * 0.15 * 100) / 100
      });
    }

    if (resumo.saldo > 0) {
      insights.push({
        tipo: 'positivo',
        titulo: 'Mês fechado no azul',
        texto: `As receitas de ${U.mesLabel(m, true)} superaram as despesas em ${U.fmt(resumo.saldo)}.`,
        acao: resumo.saldo > 0 ? `Considere direcionar ${U.fmt(resumo.saldo * 0.5)} para a reserva e fortalecer o colchão da família.` : '',
        economia: 0
      });
    }
    if (anterior.despesas > 0 && resumo.despesas < anterior.despesas) {
      const queda = ((anterior.despesas - resumo.despesas) / anterior.despesas) * 100;
      insights.push({
        tipo: 'positivo',
        titulo: 'Despesas em queda',
        texto: `As despesas caíram ${queda.toFixed(0)}% em relação ao mês anterior (${U.fmt(anterior.despesas)} → ${U.fmt(resumo.despesas)}).`,
        acao: 'Mantenha o ritmo e registre o que funcionou para repetir no próximo mês.',
        economia: 0
      });
    }
    if (App.state.reserva.length && Fin.reservaSaldo() > 0) {
      insights.push({
        tipo: 'positivo',
        titulo: 'Reserva em construção',
        texto: `A família já acumulou ${U.fmt(Fin.reservaSaldo())} na reserva${Fin.reservaMeta() ? ` (${U.pct(Fin.reservaSaldo(), Fin.reservaMeta()).toFixed(0)}% da meta)` : ''}.`,
        acao: 'Continue depositando mensalmente — a constância vale mais que o valor.',
        economia: 0
      });
    }

    return { insights, resumo, total };
  }

  function saude(m) {
    const r = Fin.resumoMes(m);
    const cartoes = App.state.cartoes.reduce((s, c) => s + Number(c.limite || 0), 0);
    const dividas = Fin.totalDividas();
    const reserva = Fin.reservaSaldo();
    const despesaMedia = (() => {
      let s = 0;
      for (let i = 0; i < 3; i++) s += Fin.resumoMes(U.addMeses(m, -i)).despesas;
      return s / 3;
    })();

    const componentes = [
      {
        nome: 'Saldo do mês',
        valor: r.saldo >= 0 ? (r.receitas > 0 ? Math.min(30, 15 + 15 * (r.saldo / r.receitas)) : 15) : 0,
        max: 30,
        detalhe: r.saldo >= 0 ? `${U.fmt(r.saldo)} de sobra` : `${U.fmt(Math.abs(r.saldo))} no vermelho`
      },
      {
        nome: 'Renda comprometida',
        valor: (() => {
          if (!r.receitas) return 0;
          const comp = (r.faturas + r.dividasParcela + Fin.contasMes(m).reduce((s, c) => s + Number(c.valor || 0), 0)) / r.receitas;
          if (comp <= 0.3) return 25;
          if (comp <= 0.5) return 15;
          if (comp <= 0.7) return 7;
          return 0;
        })(),
        max: 25,
        detalhe: r.receitas ? `${U.pct(r.faturas + r.dividasParcela + Fin.contasMes(m).reduce((s, c) => s + Number(c.valor || 0), 0), r.receitas).toFixed(0)}% da renda` : 'Sem receitas no mês'
      },
      {
        nome: 'Orçamento',
        valor: (() => {
          const orcs = App.state.orcamentos.filter((o) => o.mes === m);
          if (!orcs.length) return 10;
          const estouradas = orcs.filter((o) => (r.porCategoria[o.categoria] || 0) > Number(o.limite)).length;
          return Math.max(0, 20 - estouradas * 7);
        })(),
        max: 20,
        detalhe: (() => {
          const orcs = App.state.orcamentos.filter((o) => o.mes === m);
          if (!orcs.length) return 'Nenhum limite definido';
          const est = orcs.filter((o) => (r.porCategoria[o.categoria] || 0) > Number(o.limite)).length;
          return est ? U.plural(est, 'categoria estourada', 'categorias estouradas') : 'Todas dentro do limite';
        })()
      },
      {
        nome: 'Reserva de emergência',
        valor: (() => {
          if (despesaMedia <= 0) return 0;
          const meses = reserva / despesaMedia;
          return Math.min(25, (meses / 6) * 25);
        })(),
        max: 25,
        detalhe: despesaMedia > 0 ? `${(reserva / despesaMedia).toFixed(1)} mês(es) de despesas` : 'Sem histórico de despesas'
      }
    ];

    const nota = Math.round(componentes.reduce((s, c) => s + c.valor, 0));
    return { nota, componentes, dividas, cartoes, reserva, despesaMedia };
  }

  const ROTULO_TIPO = {
    alerta: { tag: 'Alerta', classe: 'neg', icone: 'alerta' },
    atencao: { tag: 'Atenção', classe: 'warn', icone: 'info' },
    oportunidade: { tag: 'Oportunidade', classe: 'oportunidade', icone: 'raio' },
    positivo: { tag: 'Ponto positivo', classe: 'pos', icone: 'check' },
    info: { tag: 'Análise', classe: 'info', icone: 'grafico' }
  };

  function cardInsight(i) {
    const r = ROTULO_TIPO[i.tipo] || ROTULO_TIPO.info;
    return `<article class="insight insight--${r.classe}">
      <div class="insight-topo">
        <span class="insight-tag">${icone(r.icone, 14)} ${r.tag}</span>
        ${i.economia > 0 ? `<span class="insight-economia">${U.fmt(i.economia)}/mês</span>` : ''}
      </div>
      <h3>${U.esc(i.titulo)}</h3>
      <p>${U.esc(i.texto)}</p>
      ${i.lista && i.lista.length ? `<ul class="insight-lista">${i.lista.map((l) => `<li>${U.esc(l)}</li>`).join('')}</ul>` : ''}
      ${i.acao ? `<div class="insight-acao">${icone('seta', 14)}<span>${U.esc(i.acao)}</span></div>` : ''}
    </article>`;
  }

  function render() {
    const { insights, resumo, total } = analisar(mes);
    const saudeAtual = saude(mes);

    if (total <= 0) {
      return `${UI.cabecalho({ titulo: 'Auditoria financeira', subtitulo: 'Análise automática dos gastos registrados.', acoes: UI.seletorMes('mes-auditoria', mes) })}
        ${UI.vazio('auditoria', 'Sem despesas para analisar', 'A auditoria trabalha apenas com dados reais cadastrados. Registre despesas para receber alertas, comparações e recomendações.', '<a href="#/despesas" class="btn btn--primary">Registrar despesa</a>')}`;
    }

    const oportunidades = insights.filter((i) => i.tipo === 'oportunidade');
    const economiaPotencial = (() => {
      const porCategoria = {};
      insights.forEach((i) => {
        if (i.economia > 0 && !i.agregado) {
          const chave = i.categoria || i.titulo;
          porCategoria[chave] = Math.max(porCategoria[chave] || 0, i.economia);
        }
      });
      return Object.values(porCategoria).reduce((a, b) => a + b, 0);
    })();
    const alertas = insights.filter((i) => i.tipo === 'alerta' || i.tipo === 'atencao');
    const outros = insights.filter((i) => i.tipo === 'info' || i.tipo === 'positivo');

    const nota = saudeAtual.nota;
    const classeNota = nota >= 75 ? 'pos' : nota >= 50 ? 'warn' : 'neg';

    const categorias = Object.entries(resumo.porCategoria)
      .sort((a, b) => b[1] - a[1])
      .map(([id, v]) => {
        const antes = Fin.resumoMes(U.addMeses(mes, -1)).porCategoria[id] || 0;
        const dif = antes ? ((v - antes) / antes) * 100 : null;
        return `<tr>
          <td><div class="celula-nome"><span class="celula-ico">${Cat.iconeD(id)}</span>
            <div><strong>${Cat.nomeD(id)}</strong><small>${Cat.essencialD(id) ? 'Essencial' : 'Ajustável'} · média 3m ${U.fmt(mediaCategoria(id, mes))}</small></div></div></td>
          <td class="num">${U.fmt(v)}</td>
          <td class="num">${U.pct(v, total).toFixed(0)}%</td>
          <td class="num">${U.fmt(antes)}</td>
          <td>${dif === null ? '<span class="texto-suave">—</span>' : `<span class="variacao variacao--${dif > 0 ? 'alta' : 'baixa'}">${dif > 0 ? '+' : ''}${dif.toFixed(0)}%</span>`}</td>
        </tr>`;
      }).join('');

    return `
      ${UI.cabecalho({
        titulo: 'Auditoria financeira',
        subtitulo: `Análise de <strong>${U.mesLabel(mes, true)}</strong> baseada exclusivamente nos lançamentos cadastrados.`,
        acoes: `${UI.seletorMes('mes-auditoria', mes)}<a href="#/tesourao" class="btn btn--primary">${icone('tesourao', 17)} Aplicar cortes</a>`
      })}

      <div class="grid grid--3 grid--auditoria">
        <section class="card card--score">
          <div class="card-corpo score">
            <div class="score-anel score-anel--${classeNota}" style="--nota:${nota};">
              <div class="score-centro"><strong>${nota}</strong><span>de 100</span></div>
            </div>
            <div class="score-txt">
              <h2>Saúde financeira</h2>
              <p>${nota >= 75 ? 'A família está em boa situação: saldo positivo, comprometimento controlado e reserva em construção.' : nota >= 50 ? 'Situação razoável, mas há pontos que merecem atenção neste mês.' : 'Atenção: os indicadores mostram pressão sobre o orçamento da família.'}</p>
              <ul class="score-lista">
                ${saudeAtual.componentes.map((c) => `<li><span>${c.nome}</span><small>${c.detalhe}</small><strong>${Math.round(c.valor)}/${c.max}</strong></li>`).join('')}
              </ul>
            </div>
          </div>
        </section>
        ${UI.stat({ rotulo: 'Economia potencial', valor: U.fmt(economiaPotencial), iconeNome: 'tesourao', tom: 'pos', detalhe: `${U.plural(oportunidades.length, 'oportunidade identificada', 'oportunidades identificadas')} no mês` })}
        ${UI.stat({ rotulo: 'Pontos de atenção', valor: String(alertas.length), iconeNome: 'alerta', tom: alertas.length ? 'neg' : 'pos', detalhe: alertas.length ? 'Veja os detalhes abaixo' : 'Nenhum alerta neste mês' })}
      </div>

      <div class="aviso-informativo">${icone('escudo', 16)}
        <p>A auditoria <strong>não inventa informações</strong> e não classifica despesas essenciais (mercado, saúde, moradia, contas básicas) como desperdício. As recomendações usam apenas os valores registrados e são estimativas de economia.</p>
      </div>

      ${alertas.length ? `<section class="secao">
        <div class="secao-cab"><h2>Alertas e pontos de atenção</h2><span>${alertas.length} item(ns)</span></div>
        <div class="grid grid--2">${alertas.map(cardInsight).join('')}</div>
      </section>` : ''}

      ${oportunidades.length ? `<section class="secao">
        <div class="secao-cab"><h2>Oportunidades de economia</h2><span>Potencial estimado: ${U.fmt(economiaPotencial)}/mês</span></div>
        <div class="grid grid--2">${oportunidades.map(cardInsight).join('')}</div>
      </section>` : ''}

      ${outros.length ? `<section class="secao">
        <div class="secao-cab"><h2>Análises e pontos positivos</h2><span>${outros.length} item(ns)</span></div>
        <div class="grid grid--2">${outros.map(cardInsight).join('')}</div>
      </section>` : ''}

      <section class="card">
        <div class="card-cab"><div><h2>Desempenho por categoria</h2><span>Gasto do mês, participação e variação versus mês anterior</span></div></div>
        <div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th>Categoria</th><th class="num">Gasto</th><th class="num">Participação</th><th class="num">Mês anterior</th><th>Variação</th></tr></thead>
          <tbody>${categorias}</tbody>
        </table></div>
      </section>

      <section class="card">
        <div class="card-cab"><div><h2>Plano de ação sugerido</h2><span>Recomendações práticas geradas a partir das análises</span></div></div>
        <div class="card-corpo">
          <ol class="plano">
            ${[
              oportunidades.length ? `Reserve ${U.fmt(Math.min(economiaPotencial, resumo.despesas * 0.2))} por mês aplicando as oportunidades acima — o equivalente a ${U.pct(Math.min(economiaPotencial, resumo.despesas * 0.2), resumo.receitas || resumo.despesas).toFixed(0)}% da renda do mês.` : null,
              App.state.orcamentos.some((o) => o.mes === mes) ? 'Revise o orçamento das categorias estouradas e ajuste o limite ou o consumo até o fim do mês.' : 'Defina limites por categoria no módulo Orçamento para acompanhar o consumo em tempo real.',
              totalFuturoTexto(mes) ? totalFuturoTexto(mes) : null,
              resumo.saldo > 0 ? `Direcione parte da sobra de ${U.fmt(resumo.saldo)} para a reserva financeira.` : 'Revise as despesas ajustáveis para voltar ao azul neste mês.',
              'Registre todos os gastos no dia em que acontecerem: a auditoria só é tão precisa quanto os dados lançados.'
            ].filter(Boolean).map((t) => `<li>${U.esc(t)}</li>`).join('')}
          </ol>
        </div>
      </section>
    `;
  }

  function totalFuturoTexto(m) {
    const futuras = Fin.parcelasFuturas(m);
    const total = futuras.reduce((s, p) => s + p.valor, 0);
    if (!total) return null;
    return `Não assuma novas parcelas até reduzir os ${U.fmt(total)} já comprometidos em faturas futuras.`;
  }

  function after() {
    UI.ligarSeletorMes('mes-auditoria', (m) => { mes = m; Router.render(); });
  }

  Router.registrar('auditoria', { render, after });

  return { render, after, analisar };
})();
