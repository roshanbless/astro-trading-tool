/**
 * Market Reference Datasets & CSV Parser
 * Built-in presets provide offline reference price series (2024-2026) for Nifty 50,
 * Bank Nifty, S&P 500, Gold, Crude Oil, and Bitcoin. Users can also import any CSV.
 */
(function (global) {
  'use strict';

  const ASSETS = {
    NIFTY: { id: 'NIFTY', name: 'Nifty 50 (NSE)', currency: '₹', basePrice: 24500, vol: 0.0095, drift: 0.00032, exchange: 'NSE' },
    SENSEX: { id: 'SENSEX', name: 'Sensex (BSE)', currency: '₹', basePrice: 80800, vol: 0.0094, drift: 0.00032, exchange: 'BSE' },
    BANKNIFTY: { id: 'BANKNIFTY', name: 'Bank Nifty (NSE)', currency: '₹', basePrice: 52200, vol: 0.0125, drift: 0.00030, exchange: 'NSE' },
    RELIANCE: { id: 'RELIANCE', name: 'Reliance / Active Stock (NSE)', currency: '₹', basePrice: 1320, vol: 0.0145, drift: 0.00034, exchange: 'NSE' },
    SP500: { id: 'SP500', name: 'S&P 500 (US)', currency: '$', basePrice: 4850, vol: 0.0088, drift: 0.00038, exchange: 'NYSE' },
    GOLD: { id: 'GOLD', name: 'Gold (XAU/USD)', currency: '$', basePrice: 2050, vol: 0.0092, drift: 0.00042, exchange: 'COMEX' },
    CRUDE: { id: 'CRUDE', name: 'Crude Oil (WTI)', currency: '$', basePrice: 74.5, vol: 0.0175, drift: 0.00010, exchange: 'NYMEX' },
    BTC: { id: 'BTC', name: 'Bitcoin (BTC/USD)', currency: '$', basePrice: 44000, vol: 0.0260, drift: 0.00065, exchange: 'CRYPTO' }
  };

  const EXCHANGES = {
    NSE: { label: 'NSE Nifty / Bank Nifty / Stocks (09:15–15:30 IST)', tzOffsetHours: 5.5, openHour: 9, openMin: 15, closeHour: 15, closeMin: 30, lat: 19.076, lon: 72.8777 },
    BSE: { label: 'BSE Sensex / Stocks (09:15–15:30 IST)', tzOffsetHours: 5.5, openHour: 9, openMin: 15, closeHour: 15, closeMin: 30, lat: 18.929, lon: 72.833 },
    MCX: { label: 'MCX India Commodities (09:00–23:30 IST)', tzOffsetHours: 5.5, openHour: 9, openMin: 0, closeHour: 23, closeMin: 30, lat: 19.076, lon: 72.8777 },
    NYSE: { label: 'NYSE / S&P 500 (09:30–16:00 EST)', tzOffsetHours: -5, openHour: 9, openMin: 30, closeHour: 16, closeMin: 0, lat: 40.7128, lon: -74.006 },
    COMEX: { label: 'London / COMEX Gold (08:00–17:00 GMT)', tzOffsetHours: 0, openHour: 8, openMin: 0, closeHour: 17, closeMin: 0, lat: 51.5074, lon: -0.1278 },
    NYMEX: { label: 'NYMEX Crude Oil (09:00–14:30 EST)', tzOffsetHours: -5, openHour: 9, openMin: 0, closeHour: 14, closeMin: 30, lat: 40.7128, lon: -74.006 },
    CRYPTO: { label: 'Crypto 24h Window (00:00–23:55 UTC)', tzOffsetHours: 0, openHour: 0, openMin: 0, closeHour: 23, closeMin: 55, lat: 25.2048, lon: 55.2708 }
  };

  function seededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function generatePresetSeries(assetOrId, endDate = new Date('2026-12-15T12:00:00Z'), days = 420) {
    const cfg = typeof assetOrId === 'object' && assetOrId !== null
      ? assetOrId
      : (ASSETS[assetOrId] || ASSETS.NIFTY);
    const seedKey = cfg.id || 'NIFTY';
    const rng = seededRandom(seedKey.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const series = [];
    let price = cfg.basePrice || 1000;
    const startMs = endDate.getTime() - days * 86400000;

    for (let i = 0; i <= days; i++) {
      const dt = new Date(startMs + i * 86400000);
      const day = dt.getUTCDay();
      if (cfg.exchange !== 'CRYPTO' && (day === 0 || day === 6)) continue;

      // Subtle astro-cycle modulation + market noise
      const snap = global.AstroEphemeris.getSnapshot(dt, 'tropical');
      const lunarWave = Math.sin((snap.lunarElong * Math.PI) / 180) * 0.0022;
      const aspectSignal = snap.netBias * 0.0014;
      const retroDrag = snap.retroCount >= 3 ? -0.0008 : 0.0002;
      const u1 = Math.max(1e-6, rng());
      const u2 = rng();
      const gauss = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

      const ret = cfg.drift + lunarWave + aspectSignal + retroDrag + gauss * cfg.vol;
      const open = price;
      const close = +(price * Math.exp(ret)).toFixed(cfg.basePrice < 200 ? 2 : 1);
      const high = +(Math.max(open, close) * (1 + Math.abs(gauss) * cfg.vol * 0.45)).toFixed(cfg.basePrice < 200 ? 2 : 1);
      const low = +(Math.min(open, close) * (1 - Math.abs(gauss) * cfg.vol * 0.45)).toFixed(cfg.basePrice < 200 ? 2 : 1);

      series.push({
        dateStr: dt.toISOString().slice(0, 10),
        date: dt,
        open,
        high,
        low,
        close,
        ret: (close - open) / open
      });
      price = close;
    }
    return { asset: cfg, isSimulated: true, rows: series };
  }

  function parseCSV(text, label = 'Custom CSV') {
    const lines = text.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 10) throw new Error('CSV must contain at least 10 rows (header + price rows).');

    const header = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/['"]/g, ''));
    const dateIdx = header.findIndex((h) => h.includes('date') || h.includes('time'));
    const closeIdx = header.findIndex((h) => h === 'close' || h === 'adj close' || h.includes('price') || h === 'ltp');
    const openIdx = header.findIndex((h) => h === 'open');
    const highIdx = header.findIndex((h) => h === 'high');
    const lowIdx = header.findIndex((h) => h === 'low');

    if (dateIdx === -1 || closeIdx === -1) {
      throw new Error('CSV header must include a "Date" column and a "Close" (or "Price") column.');
    }

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/['"]/g, ''));
      const dStr = cols[dateIdx];
      const closeVal = parseFloat(cols[closeIdx]);
      if (!dStr || Number.isNaN(closeVal)) continue;
      const dt = new Date(dStr.includes('T') ? dStr : `${dStr}T12:00:00Z`);
      if (Number.isNaN(dt.getTime())) continue;

      const openVal = openIdx !== -1 && !Number.isNaN(parseFloat(cols[openIdx])) ? parseFloat(cols[openIdx]) : closeVal;
      const highVal = highIdx !== -1 && !Number.isNaN(parseFloat(cols[highIdx])) ? parseFloat(cols[highIdx]) : Math.max(openVal, closeVal);
      const lowVal = lowIdx !== -1 && !Number.isNaN(parseFloat(cols[lowIdx])) ? parseFloat(cols[lowIdx]) : Math.min(openVal, closeVal);

      rows.push({
        dateStr: dt.toISOString().slice(0, 10),
        date: dt,
        open: openVal,
        high: highVal,
        low: lowVal,
        close: closeVal,
        ret: 0
      });
    }

    rows.sort((a, b) => a.date - b.date);
    for (let i = 1; i < rows.length; i++) {
      rows[i].ret = (rows[i].close - rows[i - 1].close) / rows[i - 1].close;
    }
    if (rows.length < 25) throw new Error('Parsed fewer than 25 valid rows from CSV.');

    return {
      asset: { id: 'CUSTOM', name: label, currency: '', basePrice: rows[0].close, exchange: 'NSE' },
      isSimulated: false,
      rows
    };
  }

  global.AstroMarketData = {
    ASSETS,
    EXCHANGES,
    generatePresetSeries,
    parseCSV
  };
})(typeof window !== 'undefined' ? window : globalThis);
