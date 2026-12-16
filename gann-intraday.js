/**
 * Dedicated Intraday Gann Time-Cycle & Confluence Execution Engine
 * Combines:
 *  1. Gann Session Wheel Divisions (1/8ths = 45°..315°, 1/3rds = 120°/240°, Square-of-144 minutes)
 *  2. Planetary Ascendant & Chaldean Hora windows from AstroEphemeris
 *  3. ±10-minute Confluence Cluster detection (Gann + Astro overlap = High-Impact Turn)
 *  4. Gann Intraday Square-of-9 Price Levels & Disciplined Risk-Sizing Plan
 */
(function (global) {
  'use strict';

  function formatLocalHHMM(ms, tzOffsetHours) {
    const local = new Date(ms + tzOffsetHours * 3600000);
    return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
  }

  // Gann Intraday Square-of-9 Support / Resistance Levels from Session Open or Reference Price
  function computeGannIntradayLevels(refPrice, volatilityFactor = 1.0) {
    const p = Math.max(1, Number(refPrice) || 24500);
    const sqrtP = Math.sqrt(p);
    // Standard Gann intraday degree step scaled gently by volatilityFactor (1.0 = 45°/90°/135°/180° on Sq9)
    // On high-index prices (like Sensex 80,000 or Nifty 24,500), 45° = +0.25 on sqrt(P) (~0.32%-0.64%),
    // and 22.5° = +0.125 on sqrt(P) for tight scalping!
    const steps = [
      { deg: -180, rootDelta: -1.0, label: 'Gann -180° Major Support', role: 'Deep Reversal Floor' },
      { deg: -90, rootDelta: -0.5, label: 'Gann -90° Intraday S2', role: 'Breakdown / Bounce Zone' },
      { deg: -45, rootDelta: -0.25, label: 'Gann -45° Intraday S1', role: 'Initial Support / Short Trigger' },
      { deg: -22.5, rootDelta: -0.125, label: 'Gann -22.5° Pivot Low', role: 'Tight Scalp Support' },
      { deg: 0, rootDelta: 0, label: 'Session Anchor (0°)', role: 'Balance / Equilibrium' },
      { deg: 22.5, rootDelta: 0.125, label: 'Gann +22.5° Pivot High', role: 'Tight Scalp Resistance' },
      { deg: 45, rootDelta: 0.25, label: 'Gann +45° Intraday R1', role: 'Initial Resistance / Long Trigger' },
      { deg: 90, rootDelta: 0.5, label: 'Gann +90° Intraday R2', role: 'Breakout / Exhaustion Zone' },
      { deg: 180, rootDelta: 1.0, label: 'Gann +180° Major Resistance', role: 'Extended Trend Target' }
    ];

    return steps.map((s) => {
      const r = sqrtP + s.rootDelta * volatilityFactor;
      const level = r > 0 ? +(r * r).toFixed(p < 200 ? 2 : 1) : 0;
      return {
        deg: s.deg,
        label: s.label,
        role: s.role,
        price: level,
        diffPct: +(((level - p) / p) * 100).toFixed(2)
      };
    });
  }

  function computeRiskPlan({ refPrice, stopPts, capital, riskPct }) {
    const price = Math.max(1, Number(refPrice) || 24500);
    const slDist = Math.max(0.5, Number(stopPts) || price * 0.0035);
    const cap = Math.max(1000, Number(capital) || 500000);
    const rPct = Math.max(0.1, Math.min(5, Number(riskPct) || 1.0));

    const maxRiskAmount = +(cap * (rPct / 100)).toFixed(2);
    const positionSize = Math.max(1, Math.floor(maxRiskAmount / slDist));
    const t1Dist = +(slDist * 1.5).toFixed(2);
    const t2Dist = +(slDist * 2.5).toFixed(2);

    return {
      refPrice: price,
      slDist: +slDist.toFixed(2),
      maxRiskAmount,
      positionSize,
      longStop: +(price - slDist).toFixed(2),
      longT1: +(price + t1Dist).toFixed(2),
      longT2: +(price + t2Dist).toFixed(2),
      shortStop: +(price + slDist).toFixed(2),
      shortT1: +(price - t1Dist).toFixed(2),
      shortT2: +(price - t2Dist).toFixed(2)
    };
  }

  function buildGannSessionPlan({ dateStr, exchangeCfg, refPrice, capital, riskPct, volScale = 1.0 }) {
    const { tzOffsetHours, openHour, openMin, closeHour, closeMin } = exchangeCfg;
    const [y, m, d] = dateStr.split('-').map(Number);

    const openUtcMs = Date.UTC(y, m - 1, d, openHour, openMin) - tzOffsetHours * 3600000;
    const closeUtcMs = Date.UTC(y, m - 1, d, closeHour, closeMin) - tzOffsetHours * 3600000;
    const sessionMins = Math.max(60, Math.round((closeUtcMs - openUtcMs) / 60000));

    // 1. Generate Gann Time-Cycle Windows
    const gannEvents = [];

    // Gann Circle-of-360 / 8th & 3rd Session Fractions
    const fractions = [
      { frac: 0.125, angle: '45° (1/8)', name: 'Gann 45° Opening Impulse Turn', impact: 'Medium', rule: 'Opening range (ORB) breakout or false-break fade check' },
      { frac: 0.25, angle: '90° (1/4)', name: 'Gann 90° Morning Trend Shift', impact: 'High', rule: 'Square-out of morning session; watch 5m/15m reversal candle' },
      { frac: 1 / 3, angle: '120° (1/3)', name: 'Gann 120° Trine Continuation', impact: 'Medium', rule: 'Trend pullback completion or second-leg acceleration' },
      { frac: 0.375, angle: '135° (3/8)', name: 'Gann 135° Mid-Morning Pivot', impact: 'Medium', rule: 'Volatility expansion check against VWAP' },
      { frac: 0.5, angle: '180° (1/2)', name: 'Gann 180° Mid-Session Polarity Flip', impact: 'High', rule: 'Primary intraday top/bottom window; trail stops or flip on confirmation' },
      { frac: 2 / 3, angle: '240° (2/3)', name: 'Gann 240° Afternoon Rotation', impact: 'Medium', rule: 'Institutional afternoon session entry window' },
      { frac: 0.75, angle: '270° (3/4)', name: 'Gann 270° Power-Hour Inflection', impact: 'High', rule: 'Major late-day trend reversal or short-covering squeeze' },
      { frac: 0.875, angle: '315° (7/8)', name: 'Gann 315° Closing Settlement Turn', impact: 'High', rule: 'Book intraday targets or tighten stops into close' }
    ];

    for (const f of fractions) {
      const ms = openUtcMs + Math.round(sessionMins * f.frac) * 60000;
      gannEvents.push({
        ms,
        time: formatLocalHHMM(ms, tzOffsetHours),
        source: 'Gann Wheel',
        angle: f.angle,
        type: f.name,
        strength: f.impact,
        rule: f.rule,
        confluenceWith: null
      });
    }

    // Gann Numbered Minute Cycles from Market Open (45m, 90m, 144m, 225m, 270m, 360m)
    const minuteCycles = [
      { min: 45, label: 'Gann 45m Cycle', strength: 'Medium', rule: 'First 45-minute range validation' },
      { min: 90, label: 'Gann 90m Cycle', strength: 'High', rule: 'Quarter-cycle momentum shift' },
      { min: 144, label: 'Gann 144m (Sq-12) Cycle', strength: 'High', rule: 'Key intraday Fibonacci/Gann 144-min reversal window' },
      { min: 225, label: 'Gann 225m (15²) Cycle', strength: 'High', rule: 'Afternoon Gann square-of-15 turn' },
      { min: 315, label: 'Gann 315m Closing Push', strength: 'Medium', rule: 'Pre-close breakout or profit-booking' }
    ];

    for (const mc of minuteCycles) {
      if (mc.min >= sessionMins - 5) continue;
      const ms = openUtcMs + mc.min * 60000;
      // Skip if within 4 minutes of an existing Gann Wheel fraction to avoid clutter
      const nearWheel = gannEvents.find((g) => Math.abs(g.ms - ms) <= 4 * 60000);
      if (nearWheel) {
        nearWheel.type += ` + ${mc.label}`;
        nearWheel.strength = 'High';
      } else {
        gannEvents.push({
          ms,
          time: formatLocalHHMM(ms, tzOffsetHours),
          source: 'Gann Min-Cycle',
          angle: `${mc.min}m`,
          type: mc.label,
          strength: mc.strength,
          rule: mc.rule,
          confluenceWith: null
        });
      }
    }

    // 2. Pull Astro-Cycle Windows from AstroEphemeris
    const astroRes = global.AstroEphemeris.computeIntradayWindows(dateStr, exchangeCfg);
    const astroEvents = astroRes.windows.map((w) => ({
      ms: w.ms,
      time: w.time,
      source: 'Astro Cycle',
      angle: w.sign,
      type: w.type,
      strength: w.strength,
      rule: w.note,
      confluenceWith: null
    }));

    // 3. Detect ±5-minute Gann + Astro Confluence Clusters
    const clusters = [];
    for (const g of gannEvents) {
      for (const a of astroEvents) {
        const diffMins = Math.abs(g.ms - a.ms) / 60000;
        if (diffMins <= 5) {
          g.confluenceWith = a.type;
          a.confluenceWith = g.type;
          g.strength = 'CRITICAL';
          a.strength = 'CRITICAL';
          clusters.push({
            ms: Math.round((g.ms + a.ms) / 2),
            time: formatLocalHHMM(Math.round((g.ms + a.ms) / 2), tzOffsetHours),
            gann: g.type,
            astro: a.type,
            spreadMins: Math.round(diffMins)
          });
        }
      }
    }
    clusters.sort((a, b) => a.ms - b.ms);

    const timeline = [...gannEvents, ...astroEvents].sort((a, b) => a.ms - b.ms);
    const priceLevels = computeGannIntradayLevels(refPrice, volScale);
    const s1 = priceLevels.find((l) => l.deg === -45);
    const r1 = priceLevels.find((l) => l.deg === 45);
    const defaultStopPts = r1 && s1 ? Math.abs(r1.price - s1.price) * 0.65 : (refPrice * 0.0035);
    const riskPlan = computeRiskPlan({
      refPrice,
      stopPts: defaultStopPts,
      capital,
      riskPct
    });

    return {
      openUtcMs,
      closeUtcMs,
      sessionMins,
      openTime: formatLocalHHMM(openUtcMs, tzOffsetHours),
      closeTime: formatLocalHHMM(closeUtcMs, tzOffsetHours),
      dayRuler: astroRes.dayRuler,
      sunSign: astroRes.sunSign,
      moonSign: astroRes.moonSign,
      timeline,
      clusters,
      priceLevels,
      riskPlan
    };
  }

  global.AstroGannIntraday = {
    computeGannIntradayLevels,
    computeRiskPlan,
    buildGannSessionPlan
  };
})(typeof window !== 'undefined' ? window : globalThis);
