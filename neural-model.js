/**
 * AstroQuant Neural Network & Backtesting Engine (Module 6)
 * Implements a 2-layer Multi-Layer Perceptron (MLP) trained in-browser with momentum SGD
 * on astronomical features extracted chronologically from AstroEphemeris.
 */
(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;

  const FEATURE_NAMES = [
    'Sun cos(λ)',
    'Sun sin(λ)',
    'Lunar Phase cos(Δ)',
    'Lunar Phase sin(Δ)',
    'Mercury Speed',
    'Venus cos(λ)',
    'Mars cos(λ)',
    'Hard Aspect Tension',
    'Soft Aspect Flow',
    'Net Aspect Bias',
    'Retrograde Density',
    'Moon Declination'
  ];

  function extractFeatures(date) {
    const snap = global.AstroEphemeris.getSnapshot(date, 'tropical');
    const getBody = (id) => snap.bodies.find((b) => b.id === id);
    const sun = getBody('Sun');
    const moon = getBody('Moon');
    const merc = getBody('Mercury');
    const venus = getBody('Venus');
    const mars = getBody('Mars');

    return [
      Math.cos(sun.lon * DEG2RAD),
      Math.sin(sun.lon * DEG2RAD),
      Math.cos(snap.lunarElong * DEG2RAD),
      Math.sin(snap.lunarElong * DEG2RAD),
      Math.max(-1, Math.min(1, merc.speed / 2.2)),
      Math.cos(venus.lon * DEG2RAD),
      Math.cos(mars.lon * DEG2RAD),
      Math.min(1, snap.hardScore / 4.0),
      Math.min(1, snap.softScore / 3.0),
      Math.max(-1, Math.min(1, snap.netBias / 2.5)),
      Math.min(1, snap.retroCount / 5.0),
      moon.dec / 28.5
    ];
  }

  function sigmoid(x) {
    if (x < -30) return 0;
    if (x > 30) return 1;
    return 1 / (1 + Math.exp(-x));
  }

  function trainAndBacktest(rows, options = {}) {
    const epochs = options.epochs || 120;
    const lr = options.learningRate || 0.035;
    const hiddenSize = options.hiddenSize || 10;
    const threshold = options.threshold || 0.52;
    const horizon = options.horizon || 1; // 1-day forward return

    const samples = [];
    for (let i = 0; i < rows.length - horizon; i++) {
      const fwdRet = (rows[i + horizon].close - rows[i].close) / rows[i].close;
      samples.push({
        date: rows[i].date,
        dateStr: rows[i].dateStr,
        close: rows[i].close,
        fwdRet,
        y: fwdRet > 0 ? 1 : 0,
        x: extractFeatures(rows[i].date)
      });
    }

    const splitIdx = Math.floor(samples.length * 0.72);
    const trainSet = samples.slice(0, splitIdx);
    const testSet = samples.slice(splitIdx);
    const nIn = FEATURE_NAMES.length;

    // Deterministic pseudo-random Xavier initialization
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return ((seed - 1) / 2147483646) * 2 - 1;
    };

    const W1 = Array.from({ length: hiddenSize }, () =>
      Array.from({ length: nIn }, () => rand() * Math.sqrt(2 / (nIn + hiddenSize)))
    );
    const b1 = new Array(hiddenSize).fill(0);
    const W2 = Array.from({ length: hiddenSize }, () => rand() * Math.sqrt(2 / (hiddenSize + 1)));
    let b2 = 0;

    // Momentum buffers
    const vW1 = Array.from({ length: hiddenSize }, () => new Array(nIn).fill(0));
    const vb1 = new Array(hiddenSize).fill(0);
    const vW2 = new Array(hiddenSize).fill(0);
    let vb2 = 0;
    const beta = 0.85;

    const lossHistory = [];

    for (let ep = 0; ep < epochs; ep++) {
      let totalLoss = 0;
      const gW1 = Array.from({ length: hiddenSize }, () => new Array(nIn).fill(0));
      const gb1 = new Array(hiddenSize).fill(0);
      const gW2 = new Array(hiddenSize).fill(0);
      let gb2 = 0;

      for (const s of trainSet) {
        // Forward
        const h = new Array(hiddenSize);
        let z2 = b2;
        for (let j = 0; j < hiddenSize; j++) {
          let z1 = b1[j];
          for (let k = 0; k < nIn; k++) z1 += W1[j][k] * s.x[k];
          h[j] = Math.tanh(z1);
          z2 += W2[j] * h[j];
        }
        const pred = sigmoid(z2);
        const eps = 1e-7;
        totalLoss += -(s.y * Math.log(pred + eps) + (1 - s.y) * Math.log(1 - pred + eps));

        // Backward
        const dz2 = pred - s.y;
        gb2 += dz2;
        for (let j = 0; j < hiddenSize; j++) {
          gW2[j] += dz2 * h[j];
          const dz1 = dz2 * W2[j] * (1 - h[j] * h[j]);
          gb1[j] += dz1;
          for (let k = 0; k < nIn; k++) {
            gW1[j][k] += dz1 * s.x[k];
          }
        }
      }

      const N = trainSet.length;
      const l2 = 0.0015;
      vb2 = beta * vb2 + lr * (gb2 / N);
      b2 -= vb2;

      for (let j = 0; j < hiddenSize; j++) {
        vW2[j] = beta * vW2[j] + lr * (gW2[j] / N + l2 * W2[j]);
        W2[j] -= vW2[j];
        vb1[j] = beta * vb1[j] + lr * (gb1[j] / N);
        b1[j] -= vb1[j];
        for (let k = 0; k < nIn; k++) {
          vW1[j][k] = beta * vW1[j][k] + lr * (gW1[j][k] / N + l2 * W1[j][k]);
          W1[j][k] -= vW1[j][k];
        }
      }

      lossHistory.push(totalLoss / N);
    }

    function predict(x) {
      let z2 = b2;
      for (let j = 0; j < hiddenSize; j++) {
        let z1 = b1[j];
        for (let k = 0; k < nIn; k++) z1 += W1[j][k] * x[k];
        z2 += W2[j] * Math.tanh(z1);
      }
      return sigmoid(z2);
    }

    // Evaluate Out-of-Sample Test Set
    let correct = 0;
    let trades = 0;
    let wins = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let stratEq = 100;
    let buyHoldEq = 100;
    const equityCurve = [];

    for (const s of testSet) {
      const probUp = predict(s.x);
      const predDir = probUp >= 0.5 ? 1 : 0;
      if (predDir === s.y) correct++;

      let position = 0;
      if (probUp >= threshold) position = 1;
      else if (probUp <= 1 - threshold) position = -1;

      const tradeRet = position * s.fwdRet;
      if (position !== 0) {
        trades++;
        if (tradeRet > 0) {
          wins++;
          grossProfit += tradeRet;
        } else {
          grossLoss += Math.abs(tradeRet);
        }
      }

      stratEq *= 1 + tradeRet / horizon;
      buyHoldEq *= 1 + s.fwdRet / horizon;
      equityCurve.push({
        dateStr: s.dateStr,
        stratEq: +stratEq.toFixed(2),
        buyHoldEq: +buyHoldEq.toFixed(2),
        probUp: +probUp.toFixed(3),
        position
      });
    }

    // Feature importance via input weight L1 sensitivity
    const importances = FEATURE_NAMES.map((name, k) => {
      let score = 0;
      for (let j = 0; j < hiddenSize; j++) {
        score += Math.abs(W1[j][k] * W2[j]);
      }
      return { name, score };
    });
    const maxImp = Math.max(...importances.map((i) => i.score), 1e-6);
    importances.forEach((i) => {
      i.pct = Math.round((i.score / maxImp) * 100);
    });
    importances.sort((a, b) => b.pct - a.pct);

    // 10-Day Forward Forecast from last date in dataset
    const lastDate = rows[rows.length - 1].date;
    const forecast = [];
    for (let d = 1; d <= 10; d++) {
      const dt = new Date(lastDate.getTime() + d * 86400000);
      const x = extractFeatures(dt);
      const prob = predict(x);
      const snap = global.AstroEphemeris.getSnapshot(dt, 'tropical');
      forecast.push({
        dateStr: dt.toISOString().slice(0, 10),
        probUp: prob,
        signal: prob >= threshold ? 'BULLISH' : prob <= 1 - threshold ? 'BEARISH' : 'NEUTRAL',
        avi: snap.avi,
        lunarPhase: snap.lunarPhaseName
      });
    }

    return {
      trainCount: trainSet.length,
      testCount: testSet.length,
      accuracy: testSet.length ? (correct / testSet.length) * 100 : 0,
      winRate: trades ? (wins / trades) * 100 : 0,
      trades,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 9.99 : 0,
      stratReturnPct: stratEq - 100,
      buyHoldReturnPct: buyHoldEq - 100,
      lossHistory,
      equityCurve,
      importances,
      forecast
    };
  }

  global.AstroNeuralModel = {
    FEATURE_NAMES,
    extractFeatures,
    trainAndBacktest
  };
})(typeof window !== 'undefined' ? window : globalThis);
