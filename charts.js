/* =========================================================================
   CONTROLE FINANCEIRO FAMILIAR
   charts.js — Gráficos em Canvas (sem dependências externas)
   -------------------------------------------------------------------------
   Tipos: linha, área, barras, barras agrupadas e rosca.
   Todos os gráficos se redimensionam com a tela e exibem tooltip ao passar
   o mouse (ou tocar no celular).
   ========================================================================= */
'use strict';

const Chart = (() => {
  const CORES = ['#10b981', '#34d399', '#059669', '#22d3ee', '#a3e635', '#f59e0b',
    '#f97316', '#ef4444', '#8b5cf6', '#64748b', '#14b8a6', '#eab308', '#f43f5e', '#38bdf8'];

  const FONTE = '11px Inter, "Segoe UI", system-ui, sans-serif';
  const TEXTO = '#7f8f89';
  const GRADE = 'rgba(148, 163, 154, 0.10)';

  const observadores = new WeakMap();

  function formatarPadrao(v) {
    const abs = Math.abs(v);
    if (abs >= 1000000) return 'R$ ' + (v / 1000000).toFixed(1).replace('.', ',') + 'M';
    if (abs >= 1000) return 'R$ ' + (v / 1000).toFixed(abs >= 10000 ? 0 : 1).replace('.', ',') + 'k';
    return 'R$ ' + Math.round(v);
  }

  function preparar(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const largura = Math.max(220, canvas.clientWidth || canvas.parentElement.clientWidth || 320);
    const altura = Math.max(140, canvas.clientHeight || 220);
    canvas.width = Math.round(largura * dpr);
    canvas.height = Math.round(altura * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, largura, altura);
    return { ctx, largura, altura };
  }

  function escalaMax(valor) {
    if (!isFinite(valor) || valor <= 0) return 100;
    const expoente = Math.floor(Math.log10(valor));
    const base = Math.pow(10, expoente);
    const n = valor / base;
    const degraus = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const passo = degraus.find((d) => n <= d) || 10;
    return passo * base;
  }

  function arredondar(ctx, x, y, w, h, r) {
    const raio = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.lineTo(x + w - raio, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + raio);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + raio);
    ctx.quadraticCurveTo(x, y, x + raio, y);
    ctx.closePath();
  }

  function tooltip(canvas) {
    if (canvas._tip) return canvas._tip;
    const pai = canvas.parentElement;
    if (getComputedStyle(pai).position === 'static') pai.style.position = 'relative';
    const el = document.createElement('div');
    el.className = 'chart-tip';
    pai.appendChild(el);
    canvas._tip = el;
    canvas.addEventListener('mousemove', (ev) => {
      const pontos = canvas._pontos || [];
      const r = canvas.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      let melhor = null;
      let dist = 46;
      pontos.forEach((p) => {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < dist) { dist = d; melhor = p; }
      });
      if (!melhor) { el.style.opacity = '0'; return; }
      el.innerHTML = melhor.html;
      el.style.opacity = '1';
      const larg = el.offsetWidth;
      el.style.left = Math.min(Math.max(8, x - larg / 2), pai.clientWidth - larg - 8) + 'px';
      el.style.top = Math.max(4, y - el.offsetHeight - 14) + 'px';
    });
    canvas.addEventListener('mouseleave', () => { el.style.opacity = '0'; });
    canvas.addEventListener('touchstart', (ev) => {
      const t = ev.touches[0];
      canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: t.clientX, clientY: t.clientY }));
    }, { passive: true });
    return el;
  }

  function htmlTip(titulo, linhas) {
    const itens = linhas.map((l) =>
      `<div class="chart-tip-row"><span class="dot" style="background:${l.cor}"></span>${l.nome}<strong>${l.valor}</strong></div>`
    ).join('');
    return `<div class="chart-tip-title">${titulo}</div>${itens}`;
  }

  function vazio(ctx, largura, altura) {
    ctx.fillStyle = '#5c6b65';
    ctx.font = '12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sem dados para o período', largura / 2, altura / 2);
  }

  /* ------------------------------ DESENHO ------------------------------ */
  function desenhar(canvas, cfg) {
    canvas._cfg = cfg;
    const { ctx, largura, altura } = preparar(canvas);
    canvas._pontos = [];
    tooltip(canvas);

    const fmt = cfg.formatar || formatarPadrao;
    const labels = cfg.labels || [];

    if (cfg.tipo === 'rosca') return desenharRosca(ctx, canvas, cfg, largura, altura, fmt);

    const temValores = labels.length && (cfg.series || []).some((s) => s.dados.some((v) => v > 0));
    if (!temValores) { vazio(ctx, largura, altura); return; }

    const pad = { esq: 58, dir: 14, topo: 18, base: 30 };
    const areaL = largura - pad.esq - pad.dir;
    const areaA = altura - pad.topo - pad.base;

    const todos = (cfg.series || []).flatMap((s) => s.dados);
    const maxReal = Math.max(0, ...todos);
    const minReal = Math.min(0, ...todos);
    const max = escalaMax(maxReal * 1.08 || 100);
    const min = minReal < 0 ? -escalaMax(Math.abs(minReal) * 1.08) : 0;
    const escalaY = (v) => pad.topo + areaA - ((v - min) / (max - min)) * areaA;

    /* grade + eixo Y */
    const passos = 4;
    ctx.font = FONTE;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= passos; i++) {
      const v = min + ((max - min) / passos) * i;
      const y = escalaY(v);
      ctx.strokeStyle = GRADE;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(pad.esq, y);
      ctx.lineTo(largura - pad.dir, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = TEXTO;
      ctx.fillText(fmt(v), pad.esq - 10, y);
    }

    /* eixo X */
    const passoX = areaL / Math.max(1, labels.length);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const maxRotulos = Math.max(2, Math.floor(areaL / 52));
    const pular = Math.max(1, Math.ceil(labels.length / maxRotulos));
    labels.forEach((lb, i) => {
      if (i % pular !== 0 && i !== labels.length - 1) return;
      const x = cfg.tipo === 'linha' || cfg.tipo === 'area'
        ? pad.esq + (labels.length === 1 ? areaL / 2 : (areaL / (labels.length - 1)) * i)
        : pad.esq + passoX * i + passoX / 2;
      ctx.fillStyle = cfg.destaque === i ? '#34d399' : TEXTO;
      ctx.fillText(lb, x, altura - pad.base + 9);
    });

    if (cfg.tipo === 'barras' || cfg.tipo === 'agrupadas') {
      const series = cfg.series || [];
      const grupos = labels.length;
      const larguraGrupo = passoX * 0.62;
      const larguraBarra = cfg.tipo === 'agrupadas' ? larguraGrupo / series.length : larguraGrupo;

      series.forEach((s, si) => {
        s.dados.forEach((v, i) => {
          const baseY = escalaY(0);
          const y = escalaY(Math.max(v, 0));
          const h = Math.max(v > 0 ? 2 : 0, baseY - y);
          const x = pad.esq + passoX * i + (passoX - larguraGrupo) / 2 + si * larguraBarra;
          const grad = ctx.createLinearGradient(0, y, 0, baseY);
          const cor = s.cor || CORES[si % CORES.length];
          grad.addColorStop(0, cor);
          grad.addColorStop(1, cor + '33');
          ctx.fillStyle = grad;
          arredondar(ctx, x + 1, y, Math.max(3, larguraBarra - 3), h, 4);
          ctx.fill();

          canvas._pontos.push({
            x: x + larguraBarra / 2,
            y: y + h / 2,
            html: htmlTip(labels[i], series.map((ss) => ({
              cor: ss.cor, nome: ss.nome, valor: fmt(ss.dados[i])
            })))
          });
        });
      });
    } else {
      /* linha / área */
      (cfg.series || []).forEach((s) => {
        const cor = s.cor || '#10b981';
        const pontos = s.dados.map((v, i) => ({
          x: pad.esq + (labels.length === 1 ? areaL / 2 : (areaL / (labels.length - 1)) * i),
          y: escalaY(v)
        }));

        if (cfg.tipo === 'area' || s.preencher) {
          const grad = ctx.createLinearGradient(0, pad.topo, 0, pad.topo + areaA);
          grad.addColorStop(0, cor + '55');
          grad.addColorStop(1, cor + '00');
          ctx.beginPath();
          ctx.moveTo(pontos[0].x, escalaY(0));
          pontos.forEach((p) => ctx.lineTo(p.x, p.y));
          ctx.lineTo(pontos[pontos.length - 1].x, escalaY(0));
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }

        ctx.beginPath();
        pontos.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = cor;
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        pontos.forEach((p, i) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
          ctx.fillStyle = '#0a1410';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = cor;
          ctx.stroke();
          canvas._pontos.push({
            x: p.x, y: p.y,
            html: htmlTip(labels[i], (cfg.series || []).map((ss) => ({
              cor: ss.cor, nome: ss.nome, valor: fmt(ss.dados[i])
            })))
          });
        });
      });
    }
  }

  function desenharRosca(ctx, canvas, cfg, largura, altura, fmt) {
    const valores = (cfg.valores || []).map((v) => Math.max(0, Number(v) || 0));
    const total = valores.reduce((a, b) => a + b, 0);
    if (!total) { vazio(ctx, largura, altura); return; }

    const cx = largura / 2;
    const cy = altura / 2;
    const raio = Math.min(largura, altura) / 2 - 14;
    const espessura = Math.max(16, raio * 0.32);
    const rInterno = raio - espessura;
    let angulo = -Math.PI / 2;

    valores.forEach((v, i) => {
      if (v <= 0) return;
      const fatia = (v / total) * Math.PI * 2;
      const cor = (cfg.cores && cfg.cores[i]) || CORES[i % CORES.length];
      ctx.beginPath();
      ctx.arc(cx, cy, raio - espessura / 2, angulo + 0.012, angulo + fatia - 0.012);
      ctx.strokeStyle = cor;
      ctx.lineWidth = espessura;
      ctx.lineCap = 'butt';
      ctx.stroke();
      angulo += fatia;
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e8f5ee';
    ctx.font = '600 17px Inter, system-ui, sans-serif';
    ctx.fillText(fmt(total), cx, cy - 7);
    ctx.fillStyle = TEXTO;
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillText(cfg.rotuloCentro || 'Total', cx, cy + 13);

    /* pontos para tooltip */
    let a = -Math.PI / 2;
    valores.forEach((v, i) => {
      if (v <= 0) return;
      const fatia = (v / total) * Math.PI * 2;
      const meio = a + fatia / 2;
      const px = cx + Math.cos(meio) * (rInterno + espessura / 2);
      const py = cy + Math.sin(meio) * (rInterno + espessura / 2);
      canvas._pontos.push({
        x: px, y: py,
        html: htmlTip(cfg.labels[i], [{ cor: (cfg.cores || [])[i] || CORES[i % CORES.length], nome: cfg.labels[i], valor: fmt(v) }])
      });
      a += fatia;
    });
  }

  function montar(canvas, cfg) {
    desenhar(canvas, cfg);
    if (!observadores.has(canvas) && 'ResizeObserver' in window) {
      let ultima = canvas.clientWidth;
      const obs = new ResizeObserver(() => {
        if (!canvas.isConnected) { obs.disconnect(); return; }
        if (Math.abs(canvas.clientWidth - ultima) < 2) return;
        ultima = canvas.clientWidth;
        desenhar(canvas, canvas._cfg);
      });
      obs.observe(canvas.parentElement);
      observadores.set(canvas, obs);
    }
  }

  function moeda(v) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  return {
    CORES,
    moeda,
    linha: (canvas, cfg) => montar(canvas, { ...cfg, tipo: 'linha' }),
    area: (canvas, cfg) => montar(canvas, { ...cfg, tipo: 'area' }),
    barras: (canvas, cfg) => montar(canvas, { ...cfg, tipo: 'barras' }),
    agrupadas: (canvas, cfg) => montar(canvas, { ...cfg, tipo: 'agrupadas' }),
    rosca: (canvas, cfg) => montar(canvas, { ...cfg, tipo: 'rosca' })
  };
})();
