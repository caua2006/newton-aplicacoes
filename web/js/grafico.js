/*
 * grafico.js — gráfico de linhas em canvas: eixos, grade, legenda e pontos.
 * Só desenha; não faz contas físicas.
 */
'use strict';

/** Número em pt-BR (vírgula decimal, sinal de menos tipográfico, sem "−0,00"). */
function formatarNumero(x, casas) {
  if (casas === undefined) casas = 2;
  if (!isFinite(x)) return '∞';
  if (Math.abs(x) < 0.5 * Math.pow(10, -casas)) x = 0;
  const texto = Math.abs(x).toFixed(casas).replace('.', ',');
  return (x < 0 ? '−' : '') + texto;
}

/** Valor de um token CSS do :root (muda no modo escuro). */
let cacheTokens = {};
function token(nome) {
  if (!(nome in cacheTokens)) {
    cacheTokens[nome] = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  }
  return cacheTokens[nome];
}
/** Esquece as cores guardadas (chamar quando o tema claro/escuro mudar). */
function limparCacheTokens() { cacheTokens = {}; }

/** Ajusta o buffer do canvas ao tamanho exibido × devicePixelRatio. */
function prepararCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx: ctx, w: w, h: h };
}

/** Passo "redondo" (1, 2 ou 5 × 10^n) para cerca de `alvo` divisões. */
function passoBonito(intervalo, alvo) {
  const bruto = intervalo / Math.max(1, alvo);
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const r = bruto / pot;
  const m = r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10;
  return m * pot;
}

function casasDoPasso(passo) {
  return Math.max(0, Math.ceil(-Math.log10(passo) - 1e-9));
}

/**
 * Desenha um gráfico.
 * op = {
 *   series:  [{ x: [], y: [], cor, largura, tracejado: [], opacidade, rotulo }],
 *   linhasH: [{ y, cor, largura, tracejado, rotulo }],
 *   pontos:  [{ x, y, cor, raio, rotulo }],
 *   xlim: [a, b], ylim: [a, b],     // opcionais; sem eles a escala é automática
 *   igual: 'min' | 'centro',        // 1 m em x = 1 m em y (expande o eixo que sobra)
 *   xlabel, ylabel, legenda: true
 * }
 */
function desenharGrafico(canvas, op) {
  const c = prepararCanvas(canvas);
  const ctx = c.ctx;
  const cor = {
    texto: token('--cor-texto'),
    suave: token('--cor-texto-suave'),
    borda: token('--cor-borda'),
    fundo: token('--cor-superficie'),
    fonte: token('--fonte-base') || 'sans-serif',
    mono: token('--fonte-mono') || 'monospace'
  };
  const series = op.series || [];
  const linhasH = op.linhasH || [];
  const pontos = op.pontos || [];

  // ---- Limites dos eixos ----
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  series.forEach(function (s) {
    for (let i = 0; i < s.x.length; i++) {
      if (!isFinite(s.x[i]) || !isFinite(s.y[i])) continue;
      if (s.x[i] < xmin) xmin = s.x[i];
      if (s.x[i] > xmax) xmax = s.x[i];
      if (s.y[i] < ymin) ymin = s.y[i];
      if (s.y[i] > ymax) ymax = s.y[i];
    }
  });
  linhasH.forEach(function (l) {
    if (l.y < ymin) ymin = l.y;
    if (l.y > ymax) ymax = l.y;
  });
  if (!isFinite(xmin)) { xmin = 0; xmax = 1; }
  if (!isFinite(ymin)) { ymin = 0; ymax = 1; }
  if (xmax - xmin < 1e-9) { xmin -= 1; xmax += 1; }
  if (ymax - ymin < 1e-9) { ymin -= 1; ymax += 1; }
  if (!op.xlim) {
    const fx = 0.03 * (xmax - xmin);
    xmin -= fx; xmax += fx;
  } else {
    xmin = op.xlim[0]; xmax = op.xlim[1];
  }
  if (!op.ylim) {
    const fy = 0.06 * (ymax - ymin);
    ymin -= fy; ymax += fy;
  } else {
    ymin = op.ylim[0]; ymax = op.ylim[1];
  }

  // ---- Área do gráfico ----
  ctx.font = '11px ' + cor.mono;
  const amostraY = [ymin, ymax].map(function (v) {
    return formatarNumero(v, casasDoPasso(passoBonito(ymax - ymin, 5)));
  });
  const largRotuloY = Math.max.apply(null, amostraY.map(function (s) { return ctx.measureText(s).width; }));
  const area = {
    esq: Math.ceil(largRotuloY) + (op.ylabel ? 30 : 12),
    dir: c.w - 10,
    topo: 10,
    base: c.h - (op.xlabel ? 38 : 24)
  };
  const pw = area.dir - area.esq;
  const ph = area.base - area.topo;

  // Escala igual nos dois eixos (1 m = 1 m)
  if (op.igual) {
    const escala = Math.min(pw / (xmax - xmin), ph / (ymax - ymin));
    const novoX = pw / escala;
    const novoY = ph / escala;
    if (op.igual === 'centro') {
      const cx = (xmin + xmax) / 2, cy = (ymin + ymax) / 2;
      xmin = cx - novoX / 2; xmax = cx + novoX / 2;
      ymin = cy - novoY / 2; ymax = cy + novoY / 2;
    } else {
      xmax = xmin + novoX;
      ymax = ymin + novoY;
    }
  }

  const px = function (x) { return area.esq + (x - xmin) / (xmax - xmin) * pw; };
  const py = function (y) { return area.base - (y - ymin) / (ymax - ymin) * ph; };

  // ---- Grade e rótulos dos eixos ----
  const passoX = passoBonito(xmax - xmin, Math.max(2, Math.floor(pw / 80)));
  const passoY = passoBonito(ymax - ymin, Math.max(2, Math.floor(ph / 45)));
  const casasX = casasDoPasso(passoX);
  const casasY = casasDoPasso(passoY);

  ctx.lineWidth = 1;
  ctx.strokeStyle = cor.borda;
  ctx.fillStyle = cor.suave;
  ctx.font = '11px ' + cor.mono;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let v = Math.ceil(xmin / passoX) * passoX; v <= xmax + 1e-9; v += passoX) {
    const x = Math.round(px(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, area.topo); ctx.lineTo(x, area.base); ctx.stroke();
    ctx.fillText(formatarNumero(v, casasX), x, area.base + 6);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = Math.ceil(ymin / passoY) * passoY; v <= ymax + 1e-9; v += passoY) {
    const y = Math.round(py(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(area.esq, y); ctx.lineTo(area.dir, y); ctx.stroke();
    ctx.fillText(formatarNumero(v, casasY), area.esq - 6, y);
  }

  // Eixos em zero (quando aparecem) ou nas bordas
  ctx.strokeStyle = cor.suave;
  const yEixo = ymin <= 0 && ymax >= 0 ? py(0) : area.base;
  ctx.beginPath(); ctx.moveTo(area.esq, Math.round(yEixo) + 0.5); ctx.lineTo(area.dir, Math.round(yEixo) + 0.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(area.esq + 0.5, area.topo); ctx.lineTo(area.esq + 0.5, area.base); ctx.stroke();

  ctx.font = '12px ' + cor.fonte;
  ctx.fillStyle = cor.suave;
  if (op.xlabel) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(op.xlabel, area.dir, c.h - 2);
  }
  if (op.ylabel) {
    ctx.save();
    ctx.translate(12, area.topo);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(op.ylabel, 0, 0);
    ctx.restore();
  }

  // ---- Dados (recortados na área) ----
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.esq, area.topo, pw, ph);
  ctx.clip();

  linhasH.forEach(function (l) {
    ctx.strokeStyle = l.cor;
    ctx.lineWidth = l.largura || 1.3;
    ctx.setLineDash(l.tracejado || []);
    ctx.beginPath();
    ctx.moveTo(area.esq, py(l.y));
    ctx.lineTo(area.dir, py(l.y));
    ctx.stroke();
  });

  series.forEach(function (s) {
    ctx.strokeStyle = s.cor;
    ctx.lineWidth = s.largura || 2;
    ctx.globalAlpha = s.opacidade === undefined ? 1 : s.opacidade;
    ctx.setLineDash(s.tracejado || []);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let comecou = false;
    for (let i = 0; i < s.x.length; i++) {
      if (!isFinite(s.x[i]) || !isFinite(s.y[i])) { comecou = false; continue; }
      const X = px(s.x[i]), Y = py(s.y[i]);
      if (!comecou) { ctx.moveTo(X, Y); comecou = true; } else { ctx.lineTo(X, Y); }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
  ctx.setLineDash([]);

  pontos.forEach(function (p) {
    ctx.fillStyle = p.cor;
    ctx.strokeStyle = cor.fundo;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), p.raio || 6, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();

  // ---- Legenda (no canto com menos dados por baixo) ----
  const itens = [];
  linhasH.concat(series).forEach(function (s) { if (s.rotulo) itens.push(s); });
  pontos.forEach(function (p) { if (p.rotulo) itens.push({ rotulo: p.rotulo, cor: p.cor, ponto: true }); });
  if (op.legenda !== false && itens.length) {
    ctx.font = '11.5px ' + cor.fonte;
    const alturaLinha = 18;
    // Rótulos longos são encurtados com "…" para a legenda caber na área do gráfico
    const maxTexto = Math.max(40, pw - 16 - 34);
    itens.forEach(function (it) {
      let r = it.rotulo;
      if (ctx.measureText(r).width > maxTexto) {
        while (r.length > 1 && ctx.measureText(r + '…').width > maxTexto) r = r.slice(0, -1);
        it.rotuloCurto = r + '…';
      }
    });
    const larg = 34 + Math.max.apply(null, itens.map(function (i) { return ctx.measureText(i.rotuloCurto || i.rotulo).width; }));
    const alt = itens.length * alturaLinha + 8;
    const cantos = [
      [area.dir - larg - 8, area.topo + 8],
      [area.esq + 8, area.topo + 8],
      [area.dir - larg - 8, area.base - alt - 8],
      [area.esq + 8, area.base - alt - 8]
    ];
    let melhor = cantos[0], menor = Infinity;
    cantos.forEach(function (k) {
      let n = 0;
      series.forEach(function (s) {
        for (let i = 0; i < s.x.length; i += 3) {
          const X = px(s.x[i]), Y = py(s.y[i]);
          if (X >= k[0] && X <= k[0] + larg && Y >= k[1] && Y <= k[1] + alt) n++;
        }
      });
      if (n < menor) { menor = n; melhor = k; }
    });
    const lx = melhor[0], ly = melhor[1];
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = cor.fundo;
    ctx.fillRect(lx, ly, larg, alt);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = cor.borda;
    ctx.lineWidth = 1;
    ctx.strokeRect(lx + 0.5, ly + 0.5, larg - 1, alt - 1);
    itens.forEach(function (it, i) {
      const y = ly + 4 + alturaLinha * (i + 0.5);
      if (it.ponto) {
        ctx.fillStyle = it.cor;
        ctx.beginPath(); ctx.arc(lx + 18, y, 4.5, 0, 2 * Math.PI); ctx.fill();
      } else {
        ctx.strokeStyle = it.cor;
        ctx.lineWidth = Math.min(it.largura || 2, 2.6);
        ctx.setLineDash(it.tracejado || []);
        ctx.beginPath(); ctx.moveTo(lx + 8, y); ctx.lineTo(lx + 28, y); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = cor.texto;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.rotuloCurto || it.rotulo, lx + 34, y);
    });
  }
}
