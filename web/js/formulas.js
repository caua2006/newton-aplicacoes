/*
 * formulas.js — fórmulas fechadas da ADO 2 (Leis de Newton e Aplicações).
 * Mesmas funções do formulas.py: só física, sem interface e sem integração numérica.
 * Cada função recebe os parâmetros e um vetor de tempo t e devolve um objeto.
 * Unidades do SI (kg, m, s, N); ângulo do plano em graus.
 */
'use strict';

const G = 9.8;  // m/s², gravidade na Terra

/** Vetor com n valores igualmente espaçados de a até b (como np.linspace). */
function linspace(a, b, n) {
  const v = new Array(n);
  for (let i = 0; i < n; i++) v[i] = a + (b - a) * i / (n - 1);
  return v;
}

/* -------------------------------------------------------------------------
 * 3.1 Plano inclinado com atrito e tração (bloco m1 no plano, m2 pendurada)
 * Sentido positivo: m1 subindo o plano (m2 descendo).
 * ------------------------------------------------------------------------- */
function planoInclinado(m1, m2, thetaGraus, muS, muK, t, g) {
  if (g === undefined) g = G;
  const theta = thetaGraus * Math.PI / 180;
  muK = Math.min(muK, muS);  // fisicamente μk ≤ μs

  // Perpendicular ao plano: sem aceleração ⇒ N = P⊥ (2ª Lei)
  const N = m1 * g * Math.cos(theta);
  // Ao longo do plano: m2 puxa o fio (m2 g), componente do peso de m1 puxa para baixo
  const Fmotriz = m2 * g - m1 * g * Math.sin(theta);

  let a, estado;
  if (Math.abs(Fmotriz) <= muS * N) {
    // O atrito estático segura o sistema ⇒ equilíbrio
    a = 0;
    estado = 'EQUILÍBRIO ESTÁTICO';
  } else {
    // 2ª Lei no sistema (m1 + m2): F_motriz − atrito cinético = (m1 + m2) a
    a = (Fmotriz - muK * N * Math.sign(Fmotriz)) / (m1 + m2);
    estado = 'EM MOVIMENTO';
  }

  const T = m2 * (g - a);  // 2ª Lei em m2 (vertical): m2 g − T = m2 a
  const x = t.map(function (ti) { return 0.5 * a * ti * ti; });  // MRUV, x0 = 0, v0 = 0
  const v = t.map(function (ti) { return a * ti; });             // v = v0 + a t
  return { N: N, Fmotriz: Fmotriz, a: a, T: T, estado: estado,
           muCritico: N > 0 ? Math.abs(Fmotriz) / N : Infinity, x: x, v: v };
}

/* -------------------------------------------------------------------------
 * 3.2 Força centrípeta (MCU)
 * ------------------------------------------------------------------------- */
function forcaCentripeta(m, R, v, t) {
  const w = v / R;              // v = ω R
  const Fc = m * v * v / R;     // 2ª Lei na direção radial: Fc = m v²/R
  const x = t.map(function (ti) { return R * Math.cos(w * ti); });
  const y = t.map(function (ti) { return R * Math.sin(w * ti); });
  return { w: w, Fc: Fc, periodo: 2 * Math.PI / w, x: x, y: y };
}

/** Extensão: o atrito estático do pneu é a força centrípeta. */
function carroCurva(muS, R, v, m, g) {
  if (g === undefined) g = G;
  // Fc = m v²/R ≤ μs m g  ⇒  v_max = √(μs g R)
  const vMax = Math.sqrt(muS * g * R);
  return { vMax: vMax, Fc: m * v * v / R, FatMax: muS * m * g, derrapa: v > vMax };
}

/* -------------------------------------------------------------------------
 * 3.3 Força de arrasto (queda vertical, sentido positivo para baixo)
 * ------------------------------------------------------------------------- */

/** F_arrasto = −b v  ⇒  m dv/dt = m g − b v (solução fechada). */
function arrastoLinear(m, b, t, g) {
  if (g === undefined) g = G;
  const vTerm = m * g / b;
  const tau = m / b;
  const v = t.map(function (ti) { return vTerm * (1 - Math.exp(-ti / tau)); });
  const y = t.map(function (ti) { return vTerm * ti - vTerm * tau * (1 - Math.exp(-ti / tau)); });
  return { vTerm: vTerm, tau: tau, v: v, y: y };
}

/** F_arrasto = −c v|v|  ⇒  m dv/dt = m g − c v² (solução fechada). */
function arrastoQuadratico(m, c, t, g) {
  if (g === undefined) g = G;
  const vTerm = Math.sqrt(m * g / c);
  const v = t.map(function (ti) { return vTerm * Math.tanh(g * ti / vTerm); });
  // ln(cosh u) sem overflow: u + ln(1 + e^(−2u)) − ln 2
  const y = t.map(function (ti) {
    const u = g * ti / vTerm;
    return (vTerm * vTerm / g) * (u + Math.log1p(Math.exp(-2 * u)) - Math.log(2));
  });
  return { vTerm: vTerm, v: v, y: y };
}

/** Sem arrasto: MRUV com a = g. */
function quedaLivre(t, g) {
  if (g === undefined) g = G;
  return { v: t.map(function (ti) { return g * ti; }),
           y: t.map(function (ti) { return 0.5 * g * ti * ti; }) };
}

/** Tempo para atingir 95 % de v_term. */
function tempo95(vTerm, g, modo) {
  if (g === undefined) g = G;
  if (modo === 'linear') return (vTerm / g) * Math.log(20);   // 1 − e^(−t/τ) = 0,95
  return (vTerm / g) * Math.atanh(0.95);                       // tanh(g t / v_term) = 0,95
}
