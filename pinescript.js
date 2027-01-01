/**
 * TradingView Pine Script v6 Indicator Generator
 * Exports upcoming Ingresses, Double Lunar Dates, Bayer Turn Dates, Retro Stations,
 * and Planetary Degree Support/Resistance Levels into ready-to-paste Pine Script v6 code.
 */
(function (global) {
  'use strict';

  function toYMD(dt) {
    return {
      y: dt.getUTCFullYear(),
      m: dt.getUTCMonth() + 1,
      d: dt.getUTCDate(),
      str: dt.toISOString().slice(0, 10)
    };
  }

  function generatePineScript({ assetName, refDate, zodiacMode, ingresses, lunarEvents, retroEvents, bayerLevels, gannPlan }) {
    const doubleIngresses = ingresses.filter((e) => e.isDouble).slice(0, 8);
    const keyIngresses = ingresses.filter((e) => !e.isDouble && e.planet.id !== 'Moon').slice(0, 8);
    const doubleLunars = lunarEvents.filter((e) => e.isDoubleLunar).slice(0, 8);
    const majorPhases = lunarEvents.filter((e) => e.type.includes('New Moon') || e.type.includes('Full Moon')).slice(0, 8);
    const stations = retroEvents.filter((e) => e.event.includes('Station')).slice(0, 8);

    const dateConds = (list) => {
      if (!list.length) return 'false';
      const seen = new Set();
      const parts = [];
      for (const item of list) {
        const { y, m, d, str } = toYMD(item.date);
        if (seen.has(str)) continue;
        seen.add(str);
        parts.push(`(year(time) == ${y} and month(time) == ${m} and dayofmonth(time) == ${d})`);
      }
      return parts.join(' or ');
    };

    const gannTimes = (gannPlan?.timeline || [])
      .filter((w) => w.strength === 'CRITICAL' || w.strength === 'High')
      .slice(0, 10);
    const gannTimeConds = gannTimes.length
      ? gannTimes.map((w) => {
          const [hh, mm] = w.time.split(':').map(Number);
          const startMin = hh * 60 + mm;
          return `(hour * 60 + minute >= ${startMin} and hour * 60 + minute < ${startMin + 5})`;
        }).join(' or ')
      : 'false';

    const levelLines = (bayerLevels || []).slice(0, 7).map((lv) => {
      const col = lv.kind === 'Exact Resonance' ? 'color.yellow' : lv.kind === 'Resistance' ? 'color.new(color.red, 35)' : 'color.new(color.green, 35)';
      const w = lv.kind === 'Exact Resonance' ? 2 : 1;
      return `plot(showBayerSR ? ${lv.price} : na, title="${lv.label} (${lv.kind})", color=${col}, linewidth=${w}, style=plot.style_stepline)`;
    }).join('\n');

    const gannLines = (gannPlan?.priceLevels || [])
      .filter((l) => Math.abs(l.deg) === 45 || Math.abs(l.deg) === 90 || l.deg === 0)
      .map((l) => `plot(showGannIntraday ? ${l.price} : na, title="${l.label}", color=color.new(color.aqua, 45), linewidth=1, style=plot.style_circles)`)
      .join('\n');

    return `//@version=6
indicator("AstroQuant Studio — ${assetName} (${zodiacMode.toUpperCase()})", overlay=true, max_labels_count=200)

// Generated on ${refDate.toISOString().slice(0, 10)} by AstroQuant Studio (Pine Script v6)
showLunar        = input.bool(true, "Show New / Full / Double Lunar Turns")
showIngresses    = input.bool(true, "Show Planetary & Double Ingresses")
showStations     = input.bool(true, "Show Retrograde / Direct Stations")
showBayerSR      = input.bool(true, "Show Bayer Planetary Degree S/R")
showGannIntraday = input.bool(true, "Show Intraday Gann Turn Windows & Sq9 Levels")

isDoubleIngress = ${dateConds(doubleIngresses)}
isKeyIngress    = ${dateConds(keyIngresses)}
isDoubleLunar   = ${dateConds(doubleLunars)}
isMajorLunar    = ${dateConds(majorPhases)}
isStation       = ${dateConds(stations)}
isGannTimeTurn  = timeframe.isintraday and (${gannTimeConds})

isNewBarOfDay = timeframe.change("D")

if showIngresses and isDoubleIngress and isNewBarOfDay
    label.new(bar_index, high, "DBL INGRESS", style=label.style_label_down, color=color.fuchsia, textcolor=color.white, size=size.small)

if showIngresses and isKeyIngress and not isDoubleIngress and isNewBarOfDay
    label.new(bar_index, high, "INGRESS", style=label.style_label_down, color=color.orange, textcolor=color.black, size=size.tiny)

if showLunar and isDoubleLunar and isNewBarOfDay
    label.new(bar_index, low, "DBL LUNAR", style=label.style_label_up, color=color.purple, textcolor=color.white, size=size.small)

if showLunar and isMajorLunar and not isDoubleLunar and isNewBarOfDay
    label.new(bar_index, low, "MOON", style=label.style_label_up, color=color.aqua, textcolor=color.black, size=size.tiny)

if showStations and isStation and isNewBarOfDay
    label.new(bar_index, high, "STATION", style=label.style_label_down, color=color.red, textcolor=color.white, size=size.small)

if showGannIntraday and isGannTimeTurn and not isGannTimeTurn[1]
    label.new(bar_index, high, "GANN TURN", style=label.style_label_down, color=color.yellow, textcolor=color.black, size=size.tiny)

bgcolor(isDoubleIngress or isDoubleLunar ? color.new(color.fuchsia, 88) : isStation ? color.new(color.red, 90) : (showGannIntraday and isGannTimeTurn) ? color.new(color.yellow, 90) : na)

// Bayer Planetary Degree Support & Resistance Levels
${levelLines || '// No Bayer levels generated'}

// Gann Intraday Square-of-9 Levels
${gannLines || '// No Gann intraday levels generated'}
`;
  }

  global.AstroPineScript = {
    generatePineScript
  };
})(typeof window !== 'undefined' ? window : globalThis);
