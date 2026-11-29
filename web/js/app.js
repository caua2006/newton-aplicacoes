/*
 * app.js — interface: escolha do sistema e do modo, sliders, gráficos,
 * painel "antes × agora" e comparações tracejadas. Toda conta vem de formulas.js.
 */
'use strict';

(function () {
  /* ---------------- Sistemas, modos e sliders ---------------- */
  const MODOS = {
    centripeta: [['circulo', 'Círculo (MCU)'], ['carro', 'Carro na curva']],
    arrasto: [['linear', 'Arrasto linear (−b·v)'], ['quadratico', 'Arrasto quadrático (−c·v|v|)']]
  };

  // [chave, rótulo, mínimo, máximo, padrão, passo, símbolo curto, unidade]
  const SLIDERS = {
    plano: [
      ['m1', 'Massa do bloco m1', 0.5, 20, 5, 0.1, 'm1', ' kg'],
      ['m2', 'Massa pendurada m2', 0.5, 20, 4, 0.1, 'm2', ' kg'],
      ['theta', 'Ângulo θ do plano', 0, 80, 30, 0.5, 'θ', '°'],
      ['muS', 'Atrito estático μs', 0, 1, 0.3, 0.01, 'μs', ''],
      ['muK', 'Atrito cinético μk', 0, 1, 0.2, 0.01, 'μk', '']
    ],
    centripeta: [
      ['R', 'Raio R', 1, 100, 20, 0.5, 'R', ' m'],
      ['v', 'Velocidade v', 1, 40, 10, 0.1, 'v', ' m/s'],
      ['m', 'Massa m', 1, 2000, 100, 1, 'm', ' kg'],
      ['mu', 'Atrito pneu-pista μ (carro)', 0.1, 1.2, 0.7, 0.01, 'μ', '']
    ],
    arrasto: [
      ['m', 'Massa m', 1, 200, 80, 0.5, 'm', ' kg'],
      ['k', 'Coef. de arrasto (b ou c)', 0.05, 20, 10, 0.05, 'b/c', ''],
      ['g', 'Gravidade g', 1.6, 24.8, 9.8, 0.1, 'g', ' m/s²']
    ]
  };

  const f = formatarNumero;
  const el = function (id) { return document.getElementById(id); };

  const estado = { sistema: 'plano', modo: null };
  const salvos = {};                               // últimos valores de cada sistema
  const comparacao = { ref: null, historico: [] }; // valores anteriores (fantasmas)
  let sliders = {};
  let pontoMcu = null;                             // animação do ponto no círculo
  const t0 = performance.now();

  /* ---------------- Cálculo (só chama formulas.js) ---------------- */
  function casas(passo) { return passo >= 1 ? 0 : passo >= 0.1 ? 1 : 2; }

  function calcular(sis, modo, p) {
    if (sis === 'plano') {
      const t = linspace(0, 10, 300);
      const r = planoInclinado(p.m1, p.m2, p.theta, p.muS, p.muK, t);
      const info = [
        ['Situação', r.estado === 'EM MOVIMENTO' ? 'Em movimento' : 'Equilíbrio'],
        ['Aceleração a', f(r.a, 3) + ' m/s²'],
        ['Tração no fio T', f(r.T, 2) + ' N'],
        ['Normal N', f(r.N, 2) + ' N'],
        ['Força motriz', f(r.Fmotriz, 2) + ' N'],
        ['μs crítico (|F|/N)', f(r.muCritico, 3)]
      ];
      if (p.muK > p.muS) info.push(['Aviso', 'μk limitado a μs']);
      return { t: t, x: r.x, v: r.v, info: info };
    }

    if (sis === 'centripeta') {
      const t = linspace(0, 10, 400);
      const r = forcaCentripeta(p.m, p.R, p.v, t);
      const ang = linspace(0, 2 * Math.PI, 200);
      const info = [
        ['Força centrípeta Fc', f(r.Fc, 1) + ' N'],
        ['Velocidade angular ω', f(r.w, 3) + ' rad/s'],
        ['Período', f(r.periodo, 2) + ' s']
      ];
      let derrapa = false;
      if (modo === 'carro') {
        const c = carroCurva(p.mu, p.R, p.v, p.m);
        derrapa = c.derrapa;
        info.push(['v máx sem derrapar', f(c.vMax, 2) + ' m/s'],
                  ['Atrito máximo', f(c.FatMax, 0) + ' N'],
                  ['Resultado', derrapa ? 'Derrapa!' : 'Faz a curva']);
      }
      return { t: t, x: r.x, w: r.w, R: p.R, derrapa: derrapa, info: info,
               cx: ang.map(function (a) { return p.R * Math.cos(a); }),
               cy: ang.map(function (a) { return p.R * Math.sin(a); }) };
    }

    const g = p.g, linear = modo === 'linear';
    const vt = linear ? p.m * g / p.k : Math.sqrt(p.m * g / p.k);
    const t = linspace(0, 5 * vt / g, 300);  // 5 constantes de tempo (τ = v_term/g)
    const r = linear ? arrastoLinear(p.m, p.k, t, g) : arrastoQuadratico(p.m, p.k, t, g);
    const q = quedaLivre(t, g);
    const t95 = tempo95(r.vTerm, g, linear ? 'linear' : 'quad');
    return {
      t: t, v: r.v, y: r.y, vq: q.v, yq: q.y, vt: r.vTerm,
      info: [
        ['Modelo', linear ? 'Linear' : 'Quadrático'],
        ['v terminal (fórmula)', f(r.vTerm, 2) + ' m/s'],
        ['v no fim do gráfico', f(r.v[r.v.length - 1], 2) + ' m/s'],
        ['Tempo até 95% de v_term', f(t95, 2) + ' s']
      ]
    };
  }

  /* ---------------- Controles ---------------- */
  function paramsAtuais() {
    const p = {};
    Object.keys(sliders).forEach(function (k) { p[k] = parseFloat(sliders[k].input.value); });
    return p;
  }

  function iguais(a, b) {
    return Object.keys(a).every(function (k) { return a[k] === b[k]; });
  }

  function montarModos() {
    const modos = MODOS[estado.sistema];
    el('bloco-modo').hidden = !modos;
    const caixa = el('modos');
    caixa.replaceChildren();
    if (!modos) return;
    modos.forEach(function (m) {
      const label = document.createElement('label');
      label.className = 'opcao';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'modo';
      input.value = m[0];
      input.checked = m[0] === estado.modo;
      input.addEventListener('change', function () {
        estado.modo = m[0];
        reiniciarComparacao();
        desenhar();
      });
      label.append(input, ' ' + m[1]);
      caixa.append(label);
    });
  }

  function montarControles(padrao) {
    const caixa = el('controles');
    caixa.replaceChildren();
    sliders = {};
    const valores = padrao ? {} : (salvos[estado.sistema] || {});
    SLIDERS[estado.sistema].forEach(function (s) {
      const chave = s[0];
      const label = document.createElement('label');
      label.className = 'controle';
      const rotulo = document.createElement('span');
      rotulo.className = 'rotulo';
      rotulo.textContent = s[1];
      const saida = document.createElement('output');
      const input = document.createElement('input');
      input.type = 'range';
      input.min = s[2]; input.max = s[3]; input.step = s[5];
      input.value = valores[chave] !== undefined ? valores[chave] : s[4];
      input.setAttribute('aria-label', s[1]);
      const atualizarSaida = function () {
        saida.textContent = f(parseFloat(input.value), casas(s[5])) + s[7];
      };
      input.addEventListener('input', function () { atualizarSaida(); desenhar(); });
      input.addEventListener('change', aoSoltar);   // soltar o slider
      atualizarSaida();
      label.append(rotulo, saida, input);
      caixa.append(label);
      sliders[chave] = { input: input, simbolo: s[6], casas: casas(s[5]) };
    });
  }

  function reiniciarComparacao() {
    comparacao.ref = paramsAtuais();
    comparacao.historico = [];
  }

  /* Ao soltar um slider, o valor anterior vira um "fantasma" de comparação. */
  function aoSoltar() {
    const p = paramsAtuais();
    if (comparacao.ref && !iguais(comparacao.ref, p)) {
      comparacao.historico = comparacao.historico.concat([comparacao.ref]).slice(-3);
      comparacao.ref = p;
      desenhar();
    }
  }

  /* Valores anteriores, do mais antigo ao mais novo: { calc, rotulo, cor, largura }. */
  function fantasmas(p) {
    let antigos = comparacao.historico.slice();
    if (comparacao.ref && !iguais(comparacao.ref, p)) antigos.push(comparacao.ref);
    antigos = antigos.slice(-4);
    return antigos.map(function (gp, i) {
      const mudou = Object.keys(p).filter(function (k) { return gp[k] !== p[k]; })
        .map(function (k) { return sliders[k].simbolo + '=' + f(gp[k], sliders[k].casas); });
      const recente = i === antigos.length - 1;
      return {
        calc: calcular(estado.sistema, estado.modo, gp),
        rotulo: mudou.length ? 'antes: ' + mudou.join(', ') : 'antes',
        cor: recente ? token('--cor-recente') : token('--cor-antiga'),
        largura: recente ? 2 : 1.4
      };
    });
  }

  /* ---------------- Desenho ---------------- */
  function renderizarResultados(atual, fant) {
    const antes = fant.length ? fant[fant.length - 1].calc.info : null;
    el('th-antes').hidden = !antes;
    const corpo = el('resultados');
    corpo.replaceChildren();
    atual.info.forEach(function (linha, i) {
      const tr = document.createElement('tr');
      const td0 = document.createElement('td');
      td0.textContent = linha[0];
      tr.append(td0);
      if (antes) {
        const tdA = document.createElement('td');
        tdA.className = 'antes';
        tdA.textContent = antes[i] ? antes[i][1] : '';
        tr.append(tdA);
      }
      const td1 = document.createElement('td');
      td1.className = 'agora' + (linha[1] === 'Derrapa!' ? ' alerta' : linha[1] === 'Faz a curva' ? ' ok' : '');
      td1.textContent = linha[1];
      tr.append(td1);
      corpo.append(tr);
    });
  }

  function tracejadas(fant, chaveX, chaveY) {
    return fant.map(function (fa) {
      return { x: fa.calc[chaveX], y: fa.calc[chaveY], cor: fa.cor, largura: fa.largura,
               tracejado: [6, 4], rotulo: fa.rotulo };
    });
  }

  let ultimo = null;   // último cálculo, usado pela animação do MCU

  function desenhar() {
    const sis = estado.sistema, modo = estado.modo, p = paramsAtuais();
    const atual = calcular(sis, modo, p);
    const fant = fantasmas(p);
    const destaque = token('--cor-destaque');
    const suave = token('--cor-texto-suave');
    ultimo = { sis: sis, atual: atual, fant: fant, p: p };
    pontoMcu = null;

    if (sis === 'plano') {
      el('titulo-a').textContent = 'Posição de m1 ao longo do plano (positivo = subindo)';
      el('titulo-b').textContent = 'Velocidade de m1';
      desenharGrafico(el('grafico-a'), {
        series: tracejadas(fant, 't', 'x').concat([{ x: atual.t, y: atual.x, cor: destaque, largura: 2.6, rotulo: 'agora' }]),
        xlabel: 't (s)', ylabel: 'x (m)'
      });
      desenharGrafico(el('grafico-b'), {
        series: tracejadas(fant, 't', 'v').concat([{ x: atual.t, y: atual.v, cor: destaque, largura: 2.6, rotulo: 'agora' }]),
        xlabel: 't (s)', ylabel: 'v (m/s)'
      });
    } else if (sis === 'centripeta') {
      el('titulo-a').textContent = 'Vista de cima: trajetória circular';
      el('titulo-b').textContent = 'Posição x(t) = R·cos(ωt) — mais rápido, mais oscilações';
      pontoMcu = true;
      desenharCirculo(performance.now());
      const cor = atual.derrapa ? token('--cor-alerta') : destaque;
      desenharGrafico(el('grafico-b'), {
        series: tracejadas(fant, 't', 'x').concat([{ x: atual.t, y: atual.x, cor: cor, largura: 2.6, rotulo: 'agora' }]),
        xlabel: 't (s)', ylabel: 'x (m)'
      });
    } else {
      el('titulo-a').textContent = 'Velocidade da queda: com arrasto × sem arrasto';
      el('titulo-b').textContent = 'Distância percorrida';
      const vtMax = Math.max.apply(null, [atual.vt].concat(fant.map(function (fa) { return fa.calc.vt; })));
      const tMax = Math.max.apply(null, [atual.t[atual.t.length - 1]].concat(fant.map(function (fa) { return fa.calc.t[fa.calc.t.length - 1]; })));
      desenharGrafico(el('grafico-a'), {
        series: tracejadas(fant, 't', 'v').concat([
          { x: atual.t, y: atual.vq, cor: suave, largura: 1.8, tracejado: [2, 4], rotulo: 'sem arrasto (g·t)' },
          { x: atual.t, y: atual.v, cor: destaque, largura: 2.6, rotulo: 'agora' }
        ]),
        linhasH: [{ y: atual.vt, cor: token('--cor-ok'), largura: 1.3, tracejado: [8, 3, 2, 3], rotulo: 'v terminal (fórmula)' }],
        xlim: [0, tMax], ylim: [0, 1.5 * vtMax],
        xlabel: 't (s)', ylabel: 'v (m/s)'
      });
      desenharGrafico(el('grafico-b'), {
        series: tracejadas(fant, 't', 'y').concat([
          { x: atual.t, y: atual.yq, cor: suave, largura: 1.8, tracejado: [2, 4], rotulo: 'sem arrasto' },
          { x: atual.t, y: atual.y, cor: destaque, largura: 2.6, rotulo: 'agora' }
        ]),
        xlim: [0, tMax],
        xlabel: 't (s)', ylabel: 'y (m)'
      });
    }
    renderizarResultados(atual, fant);
  }

  /* Vista de cima do MCU, com o ponto girando: x = R cos(ωt), y = R sen(ωt). */
  function desenharCirculo(agora) {
    if (!ultimo || ultimo.sis !== 'centripeta') return;
    const atual = ultimo.atual, fant = ultimo.fant;
    const cor = atual.derrapa ? token('--cor-alerta') : token('--cor-destaque');
    const t = (agora - t0) / 1000;
    const raioMax = Math.max.apply(null, [atual.R].concat(fant.map(function (fa) { return fa.calc.R; })));
    const lim = 1.15 * raioMax;
    desenharGrafico(el('grafico-a'), {
      series: tracejadas(fant, 'cx', 'cy').concat([{ x: atual.cx, y: atual.cy, cor: cor, largura: 2.6, rotulo: 'agora' }]),
      pontos: [{ x: atual.R * Math.cos(atual.w * t), y: atual.R * Math.sin(atual.w * t), cor: cor, raio: 8 }],
      xlim: [-lim, lim], ylim: [-lim, lim], igual: 'centro',
      xlabel: 'x (m)', ylabel: 'y (m)'
    });
  }

  function laco(agora) {
    if (pontoMcu) desenharCirculo(agora);
    requestAnimationFrame(laco);
  }

  /* ---------------- Troca de sistema e botões ---------------- */
  function salvarValores() {
    if (Object.keys(sliders).length) salvos[estado.sistema] = paramsAtuais();
  }

  function trocarSistema(sis) {
    salvarValores();
    estado.sistema = sis;
    estado.modo = MODOS[sis] ? MODOS[sis][0][0] : null;
    montarModos();
    montarControles(false);
    reiniciarComparacao();
    desenhar();
  }

  document.querySelectorAll('input[name="sistema"]').forEach(function (r) {
    r.addEventListener('change', function () { trocarSistema(r.value); });
  });
  el('btn-limpar').addEventListener('click', function () { reiniciarComparacao(); desenhar(); });
  el('btn-padrao').addEventListener('click', function () {
    montarControles(true);
    reiniciarComparacao();
    desenhar();
  });
  window.addEventListener('resize', desenhar);
  const escuro = window.matchMedia('(prefers-color-scheme: dark)');
  if (escuro.addEventListener) escuro.addEventListener('change', function () { limparCacheTokens(); desenhar(); });

  trocarSistema('plano');
  requestAnimationFrame(laco);
})();
