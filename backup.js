/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   backup.js — Dados e backup: exportar, restaurar, CSV, limpeza e demo.
   ========================================================================= */
'use strict';

const Backup = (() => {

  const ROTULOS = {
    receitas: 'Receitas',
    despesas: 'Despesas',
    cartoes: 'Cartões',
    contas: 'Contas a pagar',
    dividas: 'Dívidas',
    pagamentosDivida: 'Pagamentos de dívidas',
    orcamentos: 'Orçamentos',
    reserva: 'Movimentações da reserva',
    faturas: 'Faturas pagas',
    configuracoes: 'Configurações',
    historico: 'Histórico de atividades'
  };

  function baixar(conteudo, nome, tipo) {
    const blob = new Blob([conteudo], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function exportarJSON() {
    const dados = await DB.exportar();
    const nome = `controle-financeiro-backup-${U.hojeISO()}.json`;
    baixar(JSON.stringify(dados, null, 2), nome, 'application/json');
    await DB.registrar('backup', 'Backup exportado', nome);
    UI.toast('Backup completo baixado.');
  }

  function csvEscape(v) {
    const s = String(v == null ? '' : v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportarCSV() {
    const linhas = [['Tipo', 'Data', 'Descrição', 'Categoria', 'Forma de pagamento', 'Valor']];
    App.state.receitas.forEach((r) => linhas.push(['Receita', U.fmtData(r.data), r.descricao, Cat.nomeR(r.categoria), '—', String(r.valor).replace('.', ',')]));
    App.state.despesas.forEach((d) => linhas.push(['Despesa', U.fmtData(d.data), d.nome, Cat.nomeD(d.categoria), Cat.nomePag(d.formaPagamento), String(d.valor).replace('.', ',')]));
    const csv = '\ufeff' + linhas.map((l) => l.map(csvEscape).join(';')).join('\r\n');
    baixar(csv, `lancamentos-${U.hojeISO()}.csv`, 'text/csv;charset=utf-8');
    UI.toast('Lançamentos exportados em CSV.');
  }

  function importar() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', async () => {
      const arquivo = input.files[0];
      if (!arquivo) return;
      try {
        const texto = await arquivo.text();
        const json = JSON.parse(texto);
        const erro = DB.validarBackup(json);
        if (erro) throw new Error(erro);
        const resumo = Object.keys(json.dados || {})
          .filter((k) => Array.isArray(json.dados[k]) && json.dados[k].length)
          .map((k) => `${json.dados[k].length} ${ROTULOS[k] || k}`)
          .slice(0, 4).join(', ');
        const ok = await UI.confirmar({
          titulo: 'Restaurar backup?',
          texto: `Arquivo: <strong>${U.esc(arquivo.name)}</strong><br>Conteúdo: ${U.esc(resumo || 'sem registros')}.<br><br>Todos os dados atuais serão <strong>substituídos</strong> por este backup.`,
          botao: 'Substituir e restaurar'
        });
        if (!ok) return;
        await DB.importar(json, { substituir: true });
        await App.carregarEstado();
        await Router.render();
        UI.toast('Backup restaurado com sucesso.');
      } catch (e) {
        console.error(e);
        UI.toast('Falha ao restaurar: ' + e.message, 'erro');
      }
    });
    input.click();
  }

  async function limpar() {
    const ok = await UI.confirmar({
      titulo: 'Apagar todos os dados?',
      texto: `Esta ação remove <strong>todos os lançamentos, cartões, contas, dívidas, orçamentos e a reserva</strong> deste navegador. Não é possível desfazer.<br><br>Recomendamos baixar um backup antes.`,
      botao: 'Continuar'
    });
    if (!ok) return;

    UI.modal({
      titulo: 'Confirmação final',
      subtitulo: 'Para evitar exclusão acidental, digite APAGAR no campo abaixo.',
      textoBotao: 'Apagar tudo',
      perigo: true,
      corpo: UI.form([
        { nome: 'confirmacao', rotulo: 'Digite APAGAR', tipo: 'text', obrigatorio: true, span: 2, placeholder: 'APAGAR' }
      ]),
      aoEnviar: async (dados) => {
        if ((dados.confirmacao || '').trim().toUpperCase() !== 'APAGAR') {
          throw new Error('Digite exatamente APAGAR para confirmar.');
        }
        await DB.limparTudo();
        await App.carregarEstado();
        await Router.render();
        UI.toast('Todos os dados foram apagados.', 'info');
      }
    });
  }

  function render() {
    const contagens = Object.keys(DB.LOJAS).map((loja) => ({
      loja,
      nome: ROTULOS[loja],
      qtd: App.state[loja] ? App.state[loja].length : 0
    }));
    const totalRegistros = contagens.filter((c) => c.loja !== 'historico' && c.loja !== 'configuracoes')
      .reduce((s, c) => s + c.qtd, 0);

    const historico = [...App.state.historico]
      .sort((a, b) => (a.data < b.data ? 1 : -1))
      .slice(0, 25);

    return `
      ${UI.cabecalho({
        titulo: 'Dados e backup',
        subtitulo: 'Tudo fica salvo no IndexedDB deste navegador — sem servidor, sem envio de dados para a internet.',
        acoes: `<button class="btn btn--primary" id="btn-backup">${icone('download', 17)} Baixar backup</button>`
      })}

      <div class="grid grid--3">
        ${UI.stat({ rotulo: 'Registros armazenados', valor: String(totalRegistros), iconeNome: 'backup', detalhe: `${contagens.find((c) => c.loja === 'despesas').qtd} despesas · ${contagens.find((c) => c.loja === 'receitas').qtd} receitas` })}
        ${UI.stat({ rotulo: 'Armazenamento', valor: 'IndexedDB', iconeNome: 'escudo', tom: 'pos', detalhe: 'Persistência local, organizada por módulo' })}
        ${UI.stat({ rotulo: 'Última atividade', valor: historico.length ? U.fmtDataHora(historico[0].data).split(',')[0] : '—', iconeNome: 'relogio', detalhe: historico.length ? historico[0].acao + ' · ' + historico[0].modulo : 'Nenhuma atividade registrada' })}
      </div>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Backup completo</h2><span>Arquivo JSON com todos os módulos</span></div></div>
          <div class="card-corpo">
            <p class="texto-corpo">O backup inclui lançamentos, cartões, contas, dívidas, orçamentos, reserva, faturas e histórico. Guarde o arquivo em local seguro: é a forma de levar os dados para outro navegador ou recuperá-los após limpar o navegador.</p>
            <div class="acoes-card">
              <button class="btn btn--primary" id="btn-backup-2">${icone('download', 16)} Baixar backup JSON</button>
              <button class="btn btn--ghost" id="btn-restaurar">${icone('upload', 16)} Restaurar backup</button>
              <button class="btn btn--ghost" id="btn-csv">${icone('relatorios', 16)} Exportar lançamentos (CSV)</button>
            </div>
            <div class="aviso-informativo aviso-informativo--compacto">${icone('info', 15)}
              <p>Dica: baixe um backup ao fim de cada mês e antes de limpar os dados do navegador.</p>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-cab"><div><h2>Base de dados</h2><span>Registros por módulo</span></div></div>
          <div class="card-corpo">
            <ul class="lista-contagem">
              ${contagens.filter((c) => c.loja !== 'historico').map((c) => `<li><span>${c.nome}</span><strong>${c.qtd}</strong></li>`).join('')}
            </ul>
          </div>
        </section>
      </div>

      <div class="grid grid--2">
        <section class="card">
          <div class="card-cab"><div><h2>Dados de exemplo</h2><span>Para explorar o sistema antes de lançar seus dados</span></div></div>
          <div class="card-corpo">
            <p class="texto-corpo">Carrega 4 meses de lançamentos fictícios: salários, mercado, padaria, cartões parcelados, contas, dívidas, orçamento e reserva. Serve para testar os cálculos e a auditoria — substitui os dados atuais.</p>
            <div class="acoes-card">
              <button class="btn btn--primario-suave" id="btn-demo">${icone('raio', 16)} Carregar dados de exemplo</button>
            </div>
          </div>
        </section>

        <section class="card card--perigo">
          <div class="card-cab"><div><h2>Zona de risco</h2><span>Ações irreversíveis</span></div></div>
          <div class="card-corpo">
            <p class="texto-corpo">Apagar a base remove todos os registros deste navegador. Baixe um backup antes — não há como recuperar os dados depois.</p>
            <div class="acoes-card">
              <button class="btn btn--danger" id="btn-limpar">${icone('lixeira', 16)} Apagar todos os dados</button>
            </div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-cab"><div><h2>Histórico de atividades</h2><span>Últimos 25 registros</span></div></div>
        ${historico.length ? `<div class="tabela-rolagem tabela-curta"><table class="tabela">
          <thead><tr><th>Quando</th><th>Módulo</th><th>Ação</th><th>Detalhe</th></tr></thead>
          <tbody>${historico.map((h) => `<tr>
            <td>${U.fmtDataHora(h.data)}</td>
            <td>${UI.badge(ROTULOS[h.modulo] || h.modulo, 'muted')}</td>
            <td>${U.esc(h.acao)}</td>
            <td class="texto-suave">${U.esc(h.detalhe)}</td>
          </tr>`).join('')}</tbody>
        </table></div>` : `<div class="card-corpo"><p class="texto-suave">Nenhuma atividade registrada ainda.</p></div>`}
      </section>
    `;
  }

  function after() {
    document.getElementById('btn-backup')?.addEventListener('click', exportarJSON);
    document.getElementById('btn-backup-2')?.addEventListener('click', exportarJSON);
    document.getElementById('btn-restaurar')?.addEventListener('click', importar);
    document.getElementById('btn-csv')?.addEventListener('click', exportarCSV);
    document.getElementById('btn-limpar')?.addEventListener('click', limpar);
    document.getElementById('btn-demo')?.addEventListener('click', () => Demo.carregar());
  }

  Router.registrar('backup', { render, after });

  return { render, after, exportarJSON };
})();

/* ========================================================================
   DEMO — cenário fictício de 4 meses para explorar o sistema.
   ======================================================================== */
const Demo = (() => {
  let seed = 20261203;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const entre = (a, b) => a + rnd() * (b - a);
  const escolha = (arr) => arr[Math.floor(rnd() * arr.length)];
  const arred = (v) => Math.round(v * 100) / 100;
  const dia = (mes, d) => `${mes}-${String(Math.min(d, U.diasNoMes(mes))).padStart(2, '0')}`;
  const agora = () => new Date().toISOString();

  async function carregar() {
    const temDados = App.state.receitas.length || App.state.despesas.length || App.state.cartoes.length;
    if (temDados) {
      const ok = await UI.confirmar({
        titulo: 'Substituir os dados atuais?',
        texto: 'Os dados de exemplo vão <strong>substituir</strong> todos os lançamentos existentes. Baixe um backup antes, se quiser preservá-los.',
        botao: 'Carregar exemplo'
      });
      if (!ok) return;
    }

    await DB.limparTudo(false);
    seed = 20261203;

    const hoje = U.hojeISO();
    const mesAtual = U.mesAtual();
    const meses = [3, 2, 1, 0].map((i) => U.addMeses(mesAtual, -i));

    const receitas = [];
    const despesas = [];
    const contas = [];
    const faturas = [];

    const cartoes = [
      { id: DB.novoId(), nome: 'Cartão principal', banco: 'Nubank', limite: 8000, fechamento: 25, vencimento: 5, final: '9254', cor: 'roxo', criadoEm: agora() },
      { id: DB.novoId(), nome: 'Cartão de compras', banco: 'Inter', limite: 5000, fechamento: 20, vencimento: 10, final: '0030', cor: 'esmeralda', criadoEm: agora() }
    ];
    const [nu, inter] = cartoes;

    const contasModelo = [
      { nome: 'Aluguel', categoria: 'moradia', base: 1500, dia: 5, variacao: 0 },
      { nome: 'Energia elétrica', categoria: 'energia', base: 195, dia: 10, variacao: 0.22 },
      { nome: 'Água', categoria: 'agua', base: 88, dia: 12, variacao: 0.15 },
      { nome: 'Internet fibra', categoria: 'internet', base: 120, dia: 15, variacao: 0 },
      { nome: 'Telefone celular', categoria: 'outros', base: 79, dia: 20, variacao: 0 }
    ];

    function addDespesa(base) {
      despesas.push({
        id: DB.novoId(),
        nome: base.nome,
        valor: arred(base.valor),
        categoria: base.categoria,
        data: base.data,
        formaPagamento: base.formaPagamento || 'debito',
        cartaoId: base.cartaoId || null,
        tipo: base.tipo || 'variavel',
        recorrencia: base.recorrencia || 'unica',
        parcelas: base.parcelas || 1,
        estabelecimento: base.estabelecimento || '',
        utilizacao: base.utilizacao || '',
        obs: base.obs || '',
        pago: base.pago !== undefined ? base.pago : base.formaPagamento !== 'credito',
        contaId: base.contaId || null,
        criadoEm: agora()
      });
    }

    meses.forEach((mes, idx) => {
      const ultimo = idx === meses.length - 1;

      receitas.push({
        id: DB.novoId(), descricao: 'Salário Carlos', valor: 4200, categoria: 'salario',
        data: dia(mes, 5), origem: 'Empresa Alfa Ltda', obs: '', criadoEm: agora()
      });
      receitas.push({
        id: DB.novoId(), descricao: 'Salário Ana', valor: 3100, categoria: 'salario',
        data: dia(mes, 5), origem: 'Clínica Bem Estar', obs: '', criadoEm: agora()
      });
      receitas.push({
        id: DB.novoId(), descricao: 'Freelance de design', valor: arred(entre(280, 760)), categoria: 'renda_extra',
        data: dia(mes, 18), origem: 'Clientes diversos', obs: 'Projetos pontuais', criadoEm: agora()
      });
      if (idx === 1 || idx === 3) {
        receitas.push({
          id: DB.novoId(), descricao: 'Vale alimentação', valor: 600, categoria: 'beneficios',
          data: dia(mes, 3), origem: 'Empresa Alfa Ltda', obs: '', criadoEm: agora()
        });
      }

      /* contas do mês */
      contasModelo.forEach((modelo, i) => {
        const variacao = modelo.variacao ? entre(-modelo.variacao, modelo.variacao) : 0;
        const valor = arred(modelo.base * (1 + variacao));
        const venc = dia(mes, modelo.dia);
        const pago = !ultimo ? true : (i === 0 || i === 3);
        const dataPagamento = pago ? (venc > hoje ? hoje : venc) : null;
        const conta = {
          id: DB.novoId(),
          nome: modelo.nome,
          categoria: modelo.categoria,
          valor,
          vencimento: venc,
          status: pago ? 'pago' : 'pendente',
          dataPagamento,
          recorrencia: 'mensal',
          obs: '',
          criadoEm: agora()
        };
        contas.push(conta);
        if (pago) {
          addDespesa({
            nome: modelo.nome, valor, categoria: modelo.categoria, data: dataPagamento,
            formaPagamento: 'boleto', tipo: 'fixa', recorrencia: 'mensal',
            estabelecimento: 'Pagamento de conta', pago: true, contaId: conta.id,
            obs: 'Lançada automaticamente ao pagar a conta.'
          });
        }
      });

      /* supermercado */
      [3, 9, 16, 23].forEach((d) => {
        addDespesa({
          nome: 'Compra no supermercado', valor: entre(190, 420), categoria: 'supermercado',
          data: dia(mes, d), formaPagamento: escolha(['debito', 'debito', 'credito']),
          cartaoId: rnd() > 0.6 ? nu.id : null, estabelecimento: escolha(['Mercado Bom Preço', 'Assaí', 'Carrefour'])
        });
      });

      /* padaria — compras pequenas e frequentes */
      const qtdPadaria = Math.round(entre(12, 18));
      for (let i = 0; i < qtdPadaria; i++) {
        addDespesa({
          nome: 'Pão e café', valor: entre(8, 26), categoria: 'padaria',
          data: dia(mes, Math.round(entre(1, 28))), formaPagamento: 'pix',
          estabelecimento: 'Padaria Pão Quente'
        });
      }

      /* açougue */
      [6, 20].forEach((d) => addDespesa({
        nome: 'Carne para o mês', valor: entre(95, 165), categoria: 'acougue',
        data: dia(mes, d), formaPagamento: 'pix', estabelecimento: 'Açougue do Zé'
      }));

      /* combustível */
      [4, 12, 22].forEach((d) => addDespesa({
        nome: 'Abastecimento', valor: entre(150, 235), categoria: 'combustivel',
        data: dia(mes, d), formaPagamento: escolha(['debito', 'credito']),
        cartaoId: rnd() > 0.5 ? inter.id : null, estabelecimento: 'Posto Shell'
      }));

      /* farmácia */
      addDespesa({
        nome: 'Remédios', valor: entre(45, 130), categoria: 'farmacia',
        data: dia(mes, Math.round(entre(5, 25))), formaPagamento: 'debito',
        estabelecimento: 'Drogaria São Paulo'
      });

      /* lazer */
      addDespesa({
        nome: 'Jantar em família', valor: entre(90, 190), categoria: 'lazer',
        data: dia(mes, Math.round(entre(10, 27))), formaPagamento: 'credito',
        cartaoId: nu.id, estabelecimento: 'Restaurante Sabor Caseiro'
      });
      addDespesa({
        nome: 'Cinema com as crianças', valor: entre(60, 120), categoria: 'lazer',
        data: dia(mes, Math.round(entre(2, 28))), formaPagamento: 'pix',
        estabelecimento: 'Cinemark'
      });

      /* compras online */
      const qtdOnline = 2 + Math.round(rnd());
      for (let i = 0; i < qtdOnline; i++) {
        addDespesa({
          nome: escolha(['Compra na Amazon', 'Compra na Shopee', 'Utensílios para casa', 'Roupas']),
          valor: entre(60, 320), categoria: 'compras_online',
          data: dia(mes, Math.round(entre(3, 27))), formaPagamento: 'credito',
          cartaoId: rnd() > 0.5 ? nu.id : inter.id, estabelecimento: escolha(['Amazon', 'Shopee', 'Mercado Livre'])
        });
      }

      /* transporte */
      [8, 19].forEach((d) => addDespesa({
        nome: 'Uber e ônibus', valor: entre(28, 65), categoria: 'transporte',
        data: dia(mes, d), formaPagamento: 'pix', estabelecimento: 'Uber'
      }));

      /* assinaturas */
      addDespesa({
        nome: 'Netflix', valor: 55.90, categoria: 'assinaturas', data: dia(mes, 10),
        formaPagamento: 'credito', cartaoId: nu.id, tipo: 'fixa', recorrencia: 'mensal',
        estabelecimento: 'Netflix', utilizacao: 'alta'
      });
      addDespesa({
        nome: 'Spotify Família', valor: 34.90, categoria: 'assinaturas', data: dia(mes, 15),
        formaPagamento: 'credito', cartaoId: nu.id, tipo: 'fixa', recorrencia: 'mensal',
        estabelecimento: 'Spotify', utilizacao: 'baixa'
      });
      addDespesa({
        nome: 'iCloud 200GB', valor: 12.90, categoria: 'assinaturas', data: dia(mes, 20),
        formaPagamento: 'credito', cartaoId: inter.id, tipo: 'fixa', recorrencia: 'mensal',
        estabelecimento: 'Apple', utilizacao: 'media'
      });
      addDespesa({
        nome: 'Curso de inglês online', valor: 99.90, categoria: 'assinaturas', data: dia(mes, 7),
        formaPagamento: 'credito', cartaoId: nu.id, tipo: 'fixa', recorrencia: 'mensal',
        estabelecimento: 'Plataforma de cursos', utilizacao: 'baixa'
      });

      /* compras parceladas lançadas em meses específicos */
      if (idx === 0) {
        addDespesa({
          nome: 'Notebook para o trabalho', valor: 4200, categoria: 'outros', data: dia(mes, 8),
          formaPagamento: 'credito', cartaoId: nu.id, tipo: 'parcelada', parcelas: 10,
          estabelecimento: 'Magazine Luiza'
        });
      }
      if (idx === 1) {
        addDespesa({
          nome: 'Geladeira frost free', valor: 3150, categoria: 'moradia', data: dia(mes, 14),
          formaPagamento: 'credito', cartaoId: inter.id, tipo: 'parcelada', parcelas: 9,
          estabelecimento: 'Casas Bahia'
        });
      }
      if (idx === 2) {
        addDespesa({
          nome: 'Celular novo', valor: 2400, categoria: 'outros', data: dia(mes, 11),
          formaPagamento: 'credito', cartaoId: nu.id, tipo: 'parcelada', parcelas: 12,
          estabelecimento: 'Fast Shop'
        });
      }
      if (idx === 3) {
        addDespesa({
          nome: 'Tênis para caminhada', valor: 420, categoria: 'compras_online', data: dia(mes, 4),
          formaPagamento: 'credito', cartaoId: inter.id, tipo: 'parcelada', parcelas: 3,
          estabelecimento: 'Netshoes'
        });
      }

      /* faturas dos meses anteriores como pagas */
      if (!ultimo) {
        cartoes.forEach((c) => {
          const total = despesas
            .filter((d) => d.formaPagamento === 'credito' && d.cartaoId === c.id)
            .reduce((s, d) => {
              const partes = Fin.parcelas(d).filter((p) => p.mes === mes);
              return s + partes.reduce((x, p) => x + p.valor, 0);
            }, 0);
          if (total > 0) {
            faturas.push({
              id: DB.novoId(), cartaoId: c.id, mes, valor: arred(total),
              dataPagamento: dia(mes, Math.min(c.vencimento, U.diasNoMes(mes))), criadoEm: agora()
            });
          }
        });
      }
    });

    /* dívidas com histórico de pagamentos */
    const divida1 = {
      id: DB.novoId(), credor: 'Banco do Brasil', descricao: 'Empréstimo pessoal',
      valorOriginal: 7000, saldo: 5200, juros: 1.8, parcelas: 12, valorParcela: 450,
      vencimento: dia(mesAtual, 10), status: 'ativa', obs: 'Renegociado em janeiro', criadoEm: agora()
    };
    const divida2 = {
      id: DB.novoId(), credor: 'Loja de móveis', descricao: 'Sofá e mesa de jantar',
      valorOriginal: 2400, saldo: 900, juros: 2.4, parcelas: 8, valorParcela: 300,
      vencimento: dia(mesAtual, 15), status: 'ativa', obs: '', criadoEm: agora()
    };
    const pagamentos = [];
    for (let i = 3; i >= 0; i--) {
      pagamentos.push({ id: DB.novoId(), dividaId: divida1.id, valor: 450, data: dia(U.addMeses(mesAtual, -i), 10), obs: 'Parcela paga', criadoEm: agora() });
    }
    for (let i = 4; i >= 0; i--) {
      pagamentos.push({ id: DB.novoId(), dividaId: divida2.id, valor: 300, data: dia(U.addMeses(mesAtual, -i), 15), obs: '', criadoEm: agora() });
    }

    /* orçamento do mês atual */
    const orcamentos = [
      { categoria: 'supermercado', limite: 1200 },
      { categoria: 'combustivel', limite: 600 },
      { categoria: 'padaria', limite: 300 },
      { categoria: 'lazer', limite: 250 },
      { categoria: 'compras_online', limite: 500 },
      { categoria: 'assinaturas', limite: 220 },
      { categoria: 'farmacia', limite: 150 }
    ].map((o) => ({ id: DB.novoId(), ...o, mes: mesAtual, criadoEm: agora() }));

    /* reserva */
    const reserva = [
      { id: DB.novoId(), tipo: 'deposito', valor: 500, data: dia(meses[0], 20), obs: 'Sobra do mês', criadoEm: agora() },
      { id: DB.novoId(), tipo: 'deposito', valor: 700, data: dia(meses[1], 20), obs: 'Sobra do mês', criadoEm: agora() },
      { id: DB.novoId(), tipo: 'retirada', valor: 350, data: dia(meses[2], 6), obs: 'Conserto do carro', criadoEm: agora() },
      { id: DB.novoId(), tipo: 'deposito', valor: 800, data: dia(meses[2], 20), obs: 'Sobra do mês', criadoEm: agora() },
      { id: DB.novoId(), tipo: 'deposito', valor: 600, data: dia(mesAtual, 2), obs: 'Sobra do mês', criadoEm: agora() }
    ];

    await DB.putMany('receitas', receitas);
    await DB.putMany('despesas', despesas);
    await DB.putMany('cartoes', cartoes);
    await DB.putMany('contas', contas);
    await DB.putMany('faturas', faturas);
    await DB.putMany('dividas', [divida1, divida2]);
    await DB.putMany('pagamentosDivida', pagamentos);
    await DB.putMany('orcamentos', orcamentos);
    await DB.putMany('reserva', reserva);
    await DB.setConfig('reserva_meta', 10000);
    await DB.setConfig('tesourao', {
      metaMensal: 400,
      percentual: 20,
      categorias: ['lazer', 'compras_online', 'assinaturas', 'padaria'],
      limitesSemanais: { lazer: 80, padaria: 70, compras_online: 150 },
      inicio: U.addMeses(mesAtual, -1)
    });
    await DB.registrar('sistema', 'Dados de exemplo', 'Cenário fictício de 4 meses carregado.');

    await App.carregarEstado();
    await Router.render();
    UI.toast('Dados de exemplo carregados. Explore o painel e a auditoria.');
  }

  return { carregar };
})();
