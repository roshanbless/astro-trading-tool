/**
 * AstroQuant Studio Application Controller
 */
(function () {
  'use strict';

  const E = window.AstroEphemeris;
  const M = window.AstroMarketData;
  const G = window.AstroGannIntraday;
  const NN = window.AstroNeuralModel;
  const PS = window.AstroPineScript;

  const ASSET_YAHOO_MAP = {
    NIFTY: '^NSEI',
    SENSEX: '^BSESN',
    BANKNIFTY: '^NSEBANK',
    RELIANCE: 'RELIANCE.NS',
    SP500: '^GSPC',
    GOLD: 'GC=F',
    CRUDE: 'CL=F',
    BTC: 'BTC-USD'
  };

  const state = {
    assetId: 'NIFTY',
    dataset: null,
    refDateStr: '2026-12-16',
    zodiacMode: 'tropical',
    lastSnapshot: null,
    lastNNResult: null,
    lastGannPlan: null,
    backendHealth: null,
    livePresetsCache: null,
    nifty500Stocks: [],
    selectedStock: null
  };

  function getRefDate() {
    return new Date(`${state.refDateStr}T12:00:00Z`);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadCSV(filename, headers, rows) {
    const csv = [headers.join(',')]
      .concat(rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Tab management (ARIA tabs + ArrowLeft/ArrowRight keyboard navigation)
  function initTabs() {
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

    function selectTab(tab, focusTab = false) {
      tabs.forEach((t, idx) => {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.setAttribute('tabindex', active ? '0' : '-1');
        const panel = panels[idx];
        if (panel) {
          panel.hidden = !active;
          if (active) panel.setAttribute('tabindex', '0');
          else panel.removeAttribute('tabindex');
        }
      });
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focusTab) tab.focus();

      // Re-draw charts on tab reveal
      if (tab.id === 'tab-lunar') renderLunarTab();
      if (tab.id === 'tab-neural' && !state.lastNNResult) runNeuralModel();
      if (tab.id === 'tab-intraday') renderIntradayTab();
      if (tab.id === 'tab-aspects') renderAspectsTab();
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectTab(tabs[(idx + 1) % tabs.length], true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          selectTab(tabs[0], true);
        } else if (e.key === 'End') {
          e.preventDefault();
          selectTab(tabs[tabs.length - 1], true);
        }
      });
    });
  }

  function loadDataset() {
    if (state.assetId === 'STOCK' && state.selectedStock) {
      const s = state.selectedStock;
      state.dataset = M.generatePresetSeries(
        { id: s.ticker, name: `${s.ticker} (Nifty 500)`, currency: '₹', basePrice: s.ltp || 1000, vol: 0.015, drift: 0.0003, exchange: 'NSE' },
        getRefDate(),
        420
      );
      state.dataset.sourceLabel = `LTP Anchor ₹${s.ltp} · Click Fetch Live locally for 2y OHLC`;
    } else if (state.assetId !== 'CUSTOM' && state.assetId !== 'LIVE') {
      const cached = state.livePresetsCache?.datasets?.[state.assetId];
      if (cached && Array.isArray(cached.rows) && cached.rows.length > 0) {
        const baseAsset = M.ASSETS[state.assetId] || M.ASSETS.NIFTY;
        state.dataset = {
          asset: baseAsset,
          isSimulated: false,
          sourceLabel: `Yahoo (${cached.symbol})`,
          rows: cached.rows.map((r) => ({ ...r, date: new Date(`${r.dateStr}T12:00:00Z`) }))
        };
      } else {
        state.dataset = M.generatePresetSeries(state.assetId, getRefDate(), 420);
      }
      const symInput = document.getElementById('liveSymbolInput');
      if (symInput && ASSET_YAHOO_MAP[state.assetId]) {
        symInput.value = ASSET_YAHOO_MAP[state.assetId];
      }
    }
    const ds = state.dataset;
    const lastRow = ds.rows[ds.rows.length - 1];
    document.getElementById('kpiDataset').textContent = ds.asset.name;
    document.getElementById('kpiDatasetMeta').textContent =
      `${ds.rows.length} bars · Last ${ds.asset.currency}${lastRow.close} (${ds.isSimulated ? 'Simulated Ref' : ds.sourceLabel || 'Uploaded CSV'})`;
    document.getElementById('bayerPivotPrice').value = lastRow.close;
    document.getElementById('gannOpenPrice').value = lastRow.close;
    if (M.EXCHANGES[ds.asset.exchange]) {
      document.getElementById('exchangeSelect').value = ds.asset.exchange;
    }
  }

  function renderKPIs(snap) {
    const aviEl = document.getElementById('kpiAvi');
    aviEl.textContent = `${snap.avi} / 100`;
    aviEl.className = `kpi-value ${snap.avi >= 65 ? 'text-bear' : snap.avi >= 40 ? '' : 'text-bull'}`;
    document.getElementById('kpiAviNote').textContent =
      snap.avi >= 65 ? 'High Reversal / Volatility Regime' : snap.avi >= 40 ? 'Moderate Aspect Tension' : 'Low Volatility / Trend Flow';

    document.getElementById('kpiLunar').textContent = snap.lunarPhaseName;
    document.getElementById('kpiLunarMeta').textContent =
      `${Math.round(snap.lunarIllum * 100)}% lit · Elongation ${snap.lunarElong.toFixed(1)}°`;

    const biasEl = document.getElementById('kpiBias');
    const biasLabel = snap.netBias > 0.35 ? 'Constructive / Bullish' : snap.netBias < -0.35 ? 'Defensive / Bearish' : 'Neutral / Choppy';
    biasEl.textContent = biasLabel;
    biasEl.className = `kpi-value ${snap.netBias > 0.35 ? 'text-bull' : snap.netBias < -0.35 ? 'text-bear' : ''}`;
    document.getElementById('kpiBiasMeta').textContent =
      `Soft ${snap.softScore.toFixed(2)} vs Hard ${snap.hardScore.toFixed(2)}`;

    const retroNames = snap.bodies.filter((b) => b.isRetro).map((b) => b.name).join(', ') || 'None';
    document.getElementById('kpiRetro').textContent = `${snap.retroCount} ℞ · ${snap.oobCount} OOB`;
    document.getElementById('kpiRetroMeta').textContent = `Retro: ${retroNames}`;
  }

  function drawZodiacWheel(snap) {
    const canvas = document.getElementById('zodiacCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const rOuter = w * 0.44;
    const rInner = w * 0.34;
    const rPlanet = w * 0.27;

    ctx.clearRect(0, 0, w, h);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const ringBg = isLight ? '#eef2f9' : '#19233a';
    const lineCol = isLight ? '#cbd5e1' : '#334155';
    const textCol = isLight ? '#0f172a' : '#e6edf7';

    // Outer sign wheel
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
    ctx.fillStyle = ringBg;
    ctx.fill();

    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a0 = ((i * 30 - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx + rInner * Math.cos(a0), cy + rInner * Math.sin(a0));
      ctx.lineTo(cx + rOuter * Math.cos(a0), cy + rOuter * Math.sin(a0));
      ctx.stroke();

      const aMid = (((i * 30 + 15) - 90) * Math.PI) / 180;
      const rMid = (rOuter + rInner) / 2;
      ctx.fillStyle = textCol;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(E.ZODIAC_SIGNS[i].glyph, cx + rMid * Math.cos(aMid), cy + rMid * Math.sin(aMid));
    }

    // Aspect Chords
    for (const a of snap.aspects) {
      if (a.aspect.name === 'Parallel' || a.aspect.name === 'Contra-Parallel') continue;
      const a1 = ((a.p1.lon - 90) * Math.PI) / 180;
      const a2 = ((a.p2.lon - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx + (rPlanet - 10) * Math.cos(a1), cy + (rPlanet - 10) * Math.sin(a1));
      ctx.lineTo(cx + (rPlanet - 10) * Math.cos(a2), cy + (rPlanet - 10) * Math.sin(a2));
      ctx.strokeStyle = a.aspect.nature === 'Hard'
        ? `rgba(239, 68, 68, ${0.25 + a.strength * 0.6})`
        : `rgba(34, 197, 94, ${0.25 + a.strength * 0.6})`;
      ctx.lineWidth = 1 + a.strength * 1.5;
      ctx.stroke();
    }

    // Planets
    snap.bodies.forEach((b) => {
      const ang = ((b.lon - 90) * Math.PI) / 180;
      const px = cx + rPlanet * Math.cos(ang);
      const py = cy + rPlanet * Math.sin(ang);

      ctx.beginPath();
      ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? '#ffffff' : '#0b101b';
      ctx.fill();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = b.color;
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.glyph + (b.isRetro ? '℞' : ''), px, py);
    });

    document.getElementById('wheelZodiacBadge').textContent =
      state.zodiacMode === 'sidereal' ? `Sidereal (Ayanamsa ${snap.ayanamsa.toFixed(2)}°)` : 'Tropical';
  }

  function renderNifty500Table() {
    const tbody = document.getElementById('nifty500Body');
    if (!tbody) return;
    const sector = document.getElementById('nifty500SectorFilter')?.value || 'ALL';
    const q = (document.getElementById('nifty500TableFilter')?.value || '').trim().toUpperCase();

    const filtered = state.nifty500Stocks.filter((s) => {
      if (sector !== 'ALL' && s.sector !== sector) return false;
      if (q && !s.ticker.includes(q) && !s.sector.toUpperCase().includes(q)) return false;
      return true;
    });

    tbody.innerHTML = filtered.slice(0, 150).map((s) => `
      <tr>
        <td data-label="Ticker"><strong>${escapeHtml(s.ticker)}</strong></td>
        <td data-label="Yahoo Symbol">${escapeHtml(s.symbol)}</td>
        <td data-label="Sector">${escapeHtml(s.sector)}</td>
        <td data-label="Cap">${escapeHtml(s.cap)}</td>
        <td data-label="Ref LTP (₹)">₹${s.ltp.toFixed(2)}</td>
        <td data-label="Action"><button type="button" class="btn-small load-n500-btn" data-ticker="${escapeHtml(s.ticker)}">Load</button></td>
      </tr>
    `).join('') || '<tr><td colspan="6">No matching Nifty 500 stocks found.</td></tr>';
  }

  function selectNifty500Stock(stock) {
    if (!stock) return;
    state.selectedStock = stock;
    state.assetId = 'STOCK';
    document.getElementById('liveSymbolInput').value = stock.symbol;
    const searchEl = document.getElementById('nifty500Search');
    if (searchEl) searchEl.value = stock.ticker;
    const statusEl = document.getElementById('liveFeedStatus');
    refreshAll();
    if (state.backendHealth) {
      document.getElementById('fetchLiveBtn').click();
    } else if (statusEl) {
      statusEl.textContent = `Selected ${stock.ticker} (${stock.symbol} · ${stock.sector}) anchored at ₹${stock.ltp}. Run Launch_AstroQuant.command locally and click Fetch Live for 2y Yahoo OHLC.`;
    }
  }

  function renderOverviewTab(snap) {
    drawZodiacWheel(snap);

    const ephemBody = document.getElementById('ephemBody');
    ephemBody.innerHTML = snap.bodies.map((b) => `
      <tr>
        <td data-label="Planet"><strong style="color:${b.color}">${b.glyph} ${escapeHtml(b.name)}</strong> ${b.isRetro ? '<span class="badge badge-warn">℞</span>' : ''}</td>
        <td data-label="Position">${escapeHtml(b.formatted)}</td>
        <td data-label="Speed">${b.speed.toFixed(3)}°/d</td>
        <td data-label="Declination">${b.dec.toFixed(2)}° ${b.isOOB ? '<span class="badge badge-bear">OOB</span>' : ''}</td>
        <td data-label="Sector Role">${escapeHtml(b.sign.sectors)}</td>
      </tr>
    `).join('');

    const days = Number(document.getElementById('ingressDays').value);
    const incMoon = document.getElementById('includeMoonIngress').checked;
    const ingresses = E.scanIngresses(getRefDate(), days, state.zodiacMode, incMoon);

    const ingressBody = document.getElementById('ingressBody');
    ingressBody.innerHTML = ingresses.slice(0, 80).map((ev) => `
      <tr>
        <td data-label="Date">${ev.date.toISOString().slice(0, 10)}</td>
        <td data-label="Planet"><strong style="color:${ev.planet.color}">${ev.planet.glyph} ${escapeHtml(ev.planet.name)}</strong></td>
        <td data-label="Transition">${ev.fromSign.glyph} ${escapeHtml(ev.fromSign.name)} → ${ev.toSign.glyph} ${escapeHtml(ev.toSign.name)}</td>
        <td data-label="Type">${ev.isDouble ? `<span class="badge badge-double">DOUBLE INGRESS (${escapeHtml(ev.pairedWith)})</span>` : escapeHtml(ev.direction)}</td>
        <td data-label="Sector Rotation">${escapeHtml(ev.toSign.sectors)}</td>
      </tr>
    `).join('') || '<tr><td colspan="5">No major ingresses in selected window.</td></tr>';
  }

  function renderLunarTab() {
    const rows = state.dataset.rows.slice(-140);
    const events = E.scanLunarEvents(rows[0].date, Math.ceil((rows[rows.length - 1].date - rows[0].date) / 86400000) + 2);

    // Draw Lunar Overlay Chart
    const canvas = document.getElementById('lunarChart');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = { l: 55, r: 20, t: 20, b: 30 };
    const cw = w - pad.l - pad.r;
    const ch = h - pad.t - pad.b;
    const minP = Math.min(...rows.map((r) => r.close));
    const maxP = Math.max(...rows.map((r) => r.close));
    const rangeP = maxP - minP || 1;

    const xForDate = (dt) => {
      const t0 = rows[0].date.getTime();
      const t1 = rows[rows.length - 1].date.getTime();
      return pad.l + ((dt.getTime() - t0) / Math.max(1, t1 - t0)) * cw;
    };

    // Vertical lunar markers
    events.forEach((ev) => {
      const x = xForDate(ev.date);
      if (x < pad.l || x > w - pad.r) return;
      if (ev.isDoubleLunar) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
      } else if (ev.type.includes('New Moon')) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
      } else if (ev.type.includes('Full Moon')) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
      } else {
        return;
      }
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, h - pad.b);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Price line
    ctx.beginPath();
    rows.forEach((r, idx) => {
      const x = pad.l + (idx / Math.max(1, rows.length - 1)) * cw;
      const y = pad.t + (1 - (r.close - minP) / rangeP) * ch;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = '#93a4c3';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(maxP.toFixed(0), 6, pad.t + 10);
    ctx.fillText(minP.toFixed(0), 6, h - pad.b);
    ctx.fillText(rows[0].dateStr, pad.l, h - 8);
    ctx.fillText(rows[rows.length - 1].dateStr, w - 85, h - 8);

    // Lunar Cycle Stats
    let waxSum = 0, waxN = 0, wanSum = 0, wanN = 0;
    state.dataset.rows.forEach((r) => {
      const snap = E.getSnapshot(r.date, 'tropical');
      if (snap.lunarElong < 180) { waxSum += r.ret; waxN++; }
      else { wanSum += r.ret; wanN++; }
    });
    const waxAvg = waxN ? (waxSum / waxN) * 100 : 0;
    const wanAvg = wanN ? (wanSum / wanN) * 100 : 0;

    document.getElementById('lunarStatsBadge').textContent =
      waxAvg > wanAvg ? 'Waxing Edge Observed' : 'Waning Edge Observed';

    document.getElementById('lunarStatGrid').innerHTML = `
      <div class="stat-box"><span>Waxing (New → Full) Avg Daily Ret</span><strong class="${waxAvg >= 0 ? 'text-bull' : 'text-bear'}">${waxAvg.toFixed(3)}%</strong></div>
      <div class="stat-box"><span>Waning (Full → New) Avg Daily Ret</span><strong class="${wanAvg >= 0 ? 'text-bull' : 'text-bear'}">${wanAvg.toFixed(3)}%</strong></div>
      <div class="stat-box"><span>Sample Size</span><strong>${state.dataset.rows.length} bars</strong></div>
    `;

    // Upcoming Lunar & Double Lunar Dates from refDate
    const upcoming = E.scanLunarEvents(getRefDate(), 65);
    document.getElementById('lunarBody').innerHTML = upcoming.slice(0, 40).map((ev) => `
      <tr>
        <td data-label="Date">${ev.date.toISOString().slice(0, 10)}</td>
        <td data-label="Trigger"><strong>${escapeHtml(ev.type)}</strong></td>
        <td data-label="Double Lunar?">${ev.isDoubleLunar ? `<span class="badge badge-double">DOUBLE LUNAR</span>` : '—'}</td>
        <td data-label="Implication">${escapeHtml(ev.doubleNote || ev.impact)}</td>
      </tr>
    `).join('');
  }

  function renderRetroTab(snap) {
    document.getElementById('decBody').innerHTML = snap.bodies.map((b) => `
      <tr>
        <td data-label="Planet"><strong style="color:${b.color}">${b.glyph} ${escapeHtml(b.name)}</strong></td>
        <td data-label="Declination">${b.dec.toFixed(2)}°</td>
        <td data-label="Daily Δ">${b.decSpeed >= 0 ? '+' : ''}${b.decSpeed.toFixed(3)}°/d</td>
        <td data-label="Status">${b.isOOB ? '<span class="badge badge-bear">OUT OF BOUNDS</span>' : '<span class="badge">In Bounds</span>'} ${b.isRetro ? '<span class="badge badge-warn">Retrograde ℞</span>' : ''}</td>
      </tr>
    `).join('');

    const events = E.scanRetroAndOOB(getRefDate(), 180);
    document.getElementById('retroBody').innerHTML = events.map((ev) => `
      <tr>
        <td data-label="Date">${ev.date.toISOString().slice(0, 10)}</td>
        <td data-label="Planet"><strong style="color:${ev.planet.color}">${ev.planet.glyph} ${escapeHtml(ev.planet.name)}</strong></td>
        <td data-label="Event"><strong>${escapeHtml(ev.event)}</strong></td>
        <td data-label="Market Note">${escapeHtml(ev.detail)} (Dec ${ev.dec.toFixed(1)}°)</td>
      </tr>
    `).join('') || '<tr><td colspan="4">No stations or OOB transitions in next 180 days.</td></tr>';
  }

  function renderBayerTab(snap) {
    const pivotDateStr = document.getElementById('bayerPivotDate').value || state.refDateStr;
    const pivotDate = new Date(`${pivotDateStr}T12:00:00Z`);
    const planetId = document.getElementById('bayerPlanet').value;
    const stepDeg = Number(document.getElementById('bayerStep').value);
    const pivotPrice = Number(document.getElementById('bayerPivotPrice').value) || 1000;

    const futureTurns = E.projectBayerFutureDates(pivotDate, planetId, stepDeg, 6);
    document.getElementById('bayerFutureList').innerHTML = futureTurns.map((t) => `
      <li>
        <span>+${t.degreesMoved}° (${escapeHtml(planetId)})</span>
        <strong>${t.date.toISOString().slice(0, 10)}</strong>
      </li>
    `).join('');

    const planetLon = snap.bodies.find((b) => b.id === planetId).lon;
    const levels = E.computeDegreePriceLevels(pivotPrice, planetLon);
    document.getElementById('bayerPriceList').innerHTML = levels.map((lv) => `
      <li>
        <span>${escapeHtml(lv.label)} (${escapeHtml(lv.kind)})</span>
        <strong>${state.dataset.asset.currency}${lv.price}</strong>
      </li>
    `).join('');

    const bayerSignals = E.analyzeBayerRules(getRefDate(), 90);
    document.getElementById('bayerBody').innerHTML = bayerSignals.map((s) => `
      <tr>
        <td data-label="Date">${s.date.toISOString().slice(0, 10)}</td>
        <td data-label="Bayer Rule"><strong>${escapeHtml(s.rule)}</strong></td>
        <td data-label="Metric">${escapeHtml(s.metric)}</td>
        <td data-label="Expected">${escapeHtml(s.bias)}</td>
      </tr>
    `).join('');
  }

  function runNeuralModel() {
    const horizon = Number(document.getElementById('nnHorizon').value);
    const threshold = Number(document.getElementById('nnThreshold').value);
    const res = NN.trainAndBacktest(state.dataset.rows, { horizon, threshold, epochs: 110 });
    state.lastNNResult = res;

    document.getElementById('nnKpiGrid').innerHTML = `
      <div class="stat-box"><span>Out-of-Sample Accuracy</span><strong>${res.accuracy.toFixed(1)}%</strong></div>
      <div class="stat-box"><span>Strategy Return (${res.testCount} bars)</span><strong class="${res.stratReturnPct >= 0 ? 'text-bull' : 'text-bear'}">${res.stratReturnPct >= 0 ? '+' : ''}${res.stratReturnPct.toFixed(1)}%</strong></div>
      <div class="stat-box"><span>Buy &amp; Hold Return</span><strong>${res.buyHoldReturnPct >= 0 ? '+' : ''}${res.buyHoldReturnPct.toFixed(1)}%</strong></div>
      <div class="stat-box"><span>Win Rate (${res.trades} trades)</span><strong>${res.winRate.toFixed(1)}%</strong></div>
      <div class="stat-box"><span>Profit Factor</span><strong>${res.profitFactor.toFixed(2)}</strong></div>
    `;

    // Draw Equity Curve
    const canvas = document.getElementById('nnChart');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const curve = res.equityCurve;
    if (curve.length > 1) {
      const pad = { l: 50, r: 20, t: 24, b: 28 };
      const cw = w - pad.l - pad.r;
      const ch = h - pad.t - pad.b;
      const allVals = curve.flatMap((c) => [c.stratEq, c.buyHoldEq]);
      const minV = Math.min(...allVals);
      const maxV = Math.max(...allVals);
      const rng = maxV - minV || 1;

      const plotLine = (key, color) => {
        ctx.beginPath();
        curve.forEach((pt, idx) => {
          const x = pad.l + (idx / (curve.length - 1)) * cw;
          const y = pad.t + (1 - (pt[key] - minV) / rng) * ch;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      };

      plotLine('buyHoldEq', '#94a3b8');
      plotLine('stratEq', '#22c55e');

      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText('Astro-NN Equity (Green) vs Buy & Hold (Slate)', pad.l, 15);
      ctx.fillStyle = '#93a4c3';
      ctx.fillText(maxV.toFixed(1), 6, pad.t + 10);
      ctx.fillText(minV.toFixed(1), 6, h - pad.b);
      ctx.fillText(curve[0].dateStr, pad.l, h - 8);
      ctx.fillText(curve[curve.length - 1].dateStr, w - 85, h - 8);
    }

    document.getElementById('nnImportanceList').innerHTML = res.importances.map((imp) => `
      <div class="bar-row">
        <span>${escapeHtml(imp.name)}</span>
        <div class="bar-track"><div class="bar-fill" style="inline-size:${imp.pct}%"></div></div>
        <strong>${imp.pct}%</strong>
      </div>
    `).join('');

    document.getElementById('nnForecastBody').innerHTML = res.forecast.map((f) => `
      <tr>
        <td data-label="Date">${f.dateStr}</td>
        <td data-label="Signal"><span class="badge ${f.signal === 'BULLISH' ? 'badge-bull' : f.signal === 'BEARISH' ? 'badge-bear' : ''}">${f.signal}</span></td>
        <td data-label="P(Up)">${(f.probUp * 100).toFixed(1)}%</td>
        <td data-label="AVI">${f.avi}</td>
        <td data-label="Lunar">${escapeHtml(f.lunarPhase)}</td>
      </tr>
    `).join('');
  }

  function drawGannTimeline(plan) {
    const canvas = document.getElementById('gannTimelineCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = { l: 45, r: 45, t: 30, b: 36 };
    const cw = w - pad.l - pad.r;
    const midY = h * 0.56;

    // Session base axis
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pad.l, midY);
    ctx.lineTo(w - pad.r, midY);
    ctx.stroke();

    const span = Math.max(1, plan.closeUtcMs - plan.openUtcMs);
    let lastLabelX = -100;

    plan.timeline.forEach((ev) => {
      const x = pad.l + ((ev.ms - plan.openUtcMs) / span) * cw;
      const isCrit = ev.strength === 'CRITICAL';
      const isGann = ev.source.startsWith('Gann');
      const color = isCrit ? '#e879f9' : isGann ? '#f59e0b' : '#38bdf8';
      const barH = isCrit ? 48 : ev.strength === 'High' ? 36 : 22;

      ctx.strokeStyle = color;
      ctx.lineWidth = isCrit ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x, midY - barH);
      ctx.lineTo(x, midY + (isCrit ? 18 : 10));
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, midY, isCrit ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();

      if ((isCrit || ev.strength === 'High') && x - lastLabelX >= 44) {
        ctx.font = isCrit ? 'bold 11px system-ui, sans-serif' : '10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ev.time, x, midY - barH - 6);
        lastLabelX = x;
      }
    });

    ctx.fillStyle = '#93a4c3';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'start';
    ctx.fillText(`Open ${plan.openTime}`, pad.l, h - 10);
    ctx.textAlign = 'end';
    ctx.fillText(`Close ${plan.closeTime} (${plan.sessionMins}m)`, w - pad.r, h - 10);
  }

  function renderIntradayTab() {
    const dateStr = document.getElementById('intradayDate').value || state.refDateStr;
    const exId = document.getElementById('exchangeSelect').value;
    const exCfg = M.EXCHANGES[exId];
    const refPrice = Number(document.getElementById('gannOpenPrice').value) || 24500;
    const capital = Number(document.getElementById('gannCapital').value) || 500000;
    const riskPct = Number(document.getElementById('gannRiskPct').value) || 1.0;
    const volScale = Number(document.getElementById('gannVolScale').value) || 1.0;
    const onlyHigh = document.getElementById('filterHighGann').checked;

    const plan = G.buildGannSessionPlan({ dateStr, exchangeCfg: exCfg, refPrice, capital, riskPct, volScale });
    state.lastGannPlan = plan;
    const cur = state.dataset ? state.dataset.asset.currency : '₹';

    document.getElementById('intradaySummary').textContent =
      `${exCfg.label} · Session ${plan.openTime}–${plan.closeTime} (${plan.sessionMins}m) · Day Ruler: ${plan.dayRuler} · Sun: ${plan.sunSign} · Moon: ${plan.moonSign}`;

    const critCount = plan.clusters.length;
    const highCount = plan.timeline.filter((x) => x.strength === 'High' || x.strength === 'CRITICAL').length;
    document.getElementById('gannClusterStats').innerHTML = `
      <div class="stat-box"><span>Critical Confluence Clusters</span><strong class="text-double">${critCount}</strong></div>
      <div class="stat-box"><span>High-Impact Turn Windows</span><strong>${highCount}</strong></div>
      <div class="stat-box"><span>Total Mapped Signals</span><strong>${plan.timeline.length}</strong></div>
      <div class="stat-box"><span>Next Major Cluster</span><strong>${critCount ? plan.clusters[0].time : (plan.timeline[0]?.time || '--')}</strong></div>
    `;

    drawGannTimeline(plan);

    document.getElementById('gannLevelsBody').innerHTML = plan.priceLevels.map((lv) => `
      <tr>
        <td data-label="Degree"><strong>${lv.deg >= 0 ? '+' : ''}${lv.deg}°</strong></td>
        <td data-label="Price"><strong>${cur}${lv.price}</strong></td>
        <td data-label="Δ%" class="${lv.diffPct > 0 ? 'text-bull' : lv.diffPct < 0 ? 'text-bear' : ''}">${lv.diffPct >= 0 ? '+' : ''}${lv.diffPct}%</td>
        <td data-label="Role">${escapeHtml(lv.role)}</td>
      </tr>
    `).join('');

    const rp = plan.riskPlan;
    document.getElementById('gannRiskGrid').innerHTML = `
      <div class="stat-box"><span>Max Risk (${riskPct}%)</span><strong class="text-bear">${cur}${rp.maxRiskAmount}</strong></div>
      <div class="stat-box"><span>Suggested Qty (Units)</span><strong>${rp.positionSize}</strong></div>
      <div class="stat-box"><span>Stop Distance (0.65×Sq9)</span><strong>${cur}${rp.slDist}</strong></div>
      <div class="stat-box"><span>Long SL / T1 / T2</span><strong class="text-bull">${cur}${rp.longStop} · ${cur}${rp.longT1} · ${cur}${rp.longT2}</strong></div>
      <div class="stat-box"><span>Short SL / T1 / T2</span><strong class="text-bear">${cur}${rp.shortStop} · ${cur}${rp.shortT1} · ${cur}${rp.shortT2}</strong></div>
    `;

    const rows = onlyHigh ? plan.timeline.filter((w) => w.strength === 'High' || w.strength === 'CRITICAL') : plan.timeline;
    document.getElementById('intradayBody').innerHTML = rows.map((w) => {
      const badgeCls = w.strength === 'CRITICAL' ? 'badge-double' : w.strength === 'High' ? 'badge-warn' : '';
      const confNote = w.confluenceWith ? ` [Confluence w/ ${escapeHtml(w.confluenceWith)}]` : '';
      return `
        <tr>
          <td data-label="Local Time"><strong>${w.time}</strong></td>
          <td data-label="Engine">${escapeHtml(w.source)}</td>
          <td data-label="Cycle / Trigger"><strong>${escapeHtml(w.type)}</strong></td>
          <td data-label="Degree / Asc">${escapeHtml(w.angle)}</td>
          <td data-label="Priority"><span class="badge ${badgeCls}">${w.strength}</span></td>
          <td data-label="Rule">${escapeHtml(w.rule)}${confNote}</td>
        </tr>
      `;
    }).join('');
  }

  function renderAspectsTab() {
    const snap = state.lastSnapshot;
    document.getElementById('aspectsBody').innerHTML = snap.aspects.map((a) => `
      <tr>
        <td data-label="Pair">${a.p1.glyph} ${escapeHtml(a.p1.name)} — ${a.p2.glyph} ${escapeHtml(a.p2.name)}</td>
        <td data-label="Aspect">${a.aspect.symbol} ${escapeHtml(a.aspect.name)}</td>
        <td data-label="Nature"><span class="badge ${a.aspect.nature === 'Hard' ? 'badge-bear' : 'badge-bull'}">${a.aspect.nature}</span></td>
        <td data-label="Orb">${a.orb.toFixed(2)}°</td>
        <td data-label="Exactness">${a.exactness}%</td>
        <td data-label="Implication">${escapeHtml(a.aspect.desc)}</td>
      </tr>
    `).join('') || '<tr><td colspan="6">No active aspects within configured orbs.</td></tr>';

    // Draw 60-Day AVI Chart
    const canvas = document.getElementById('aviChart');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const start = getRefDate();
    const pts = [];
    for (let i = 0; i < 60; i++) {
      const dt = new Date(start.getTime() + i * 86400000);
      const s = E.getSnapshot(dt, state.zodiacMode);
      pts.push({ dateStr: dt.toISOString().slice(0, 10), avi: s.avi, bias: s.netBias });
    }

    const pad = { l: 45, r: 20, t: 20, b: 28 };
    const cw = w - pad.l - pad.r;
    const ch = h - pad.t - pad.b;

    // 65 threshold line
    const y65 = pad.t + (1 - 65 / 100) * ch;
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pad.l, y65);
    ctx.lineTo(w - pad.r, y65);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = pad.l + (idx / (pts.length - 1)) * cw;
      const y = pad.t + (1 - p.avi / 100) * ch;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#93a4c3';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('100', 8, pad.t + 10);
    ctx.fillText('65 (High)', 4, y65 - 4);
    ctx.fillText('0', 14, h - pad.b);
    ctx.fillText(pts[0].dateStr, pad.l, h - 8);
    ctx.fillText(pts[pts.length - 1].dateStr, w - 85, h - 8);
  }

  function refreshAll() {
    loadDataset();
    const snap = E.getSnapshot(getRefDate(), state.zodiacMode);
    state.lastSnapshot = snap;
    renderKPIs(snap);
    renderOverviewTab(snap);
    renderRetroTab(snap);
    renderBayerTab(snap);
    renderIntradayTab();
    renderLunarTab();
    renderAspectsTab();
    state.lastNNResult = null;
    if (!document.getElementById('panel-neural').hidden) {
      runNeuralModel();
    }
  }

  function initEvents() {
    document.getElementById('assetSelect').addEventListener('change', (e) => {
      state.assetId = e.target.value;
      state.selectedStock = null;
      refreshAll();
    });

    const n500Search = document.getElementById('nifty500Search');
    if (n500Search) {
      n500Search.addEventListener('change', (e) => {
        const val = e.target.value.trim().toUpperCase().replace('.NS', '');
        const stock = state.nifty500Stocks.find((s) => s.ticker === val);
        if (stock) selectNifty500Stock(stock);
      });
    }
    document.getElementById('nifty500SectorFilter')?.addEventListener('change', renderNifty500Table);
    document.getElementById('nifty500TableFilter')?.addEventListener('input', renderNifty500Table);
    document.getElementById('nifty500Body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.load-n500-btn');
      if (!btn) return;
      const stock = state.nifty500Stocks.find((s) => s.ticker === btn.dataset.ticker);
      if (stock) selectNifty500Stock(stock);
    });

    document.getElementById('refDate').addEventListener('change', (e) => {
      if (e.target.value) {
        state.refDateStr = e.target.value;
        document.getElementById('intradayDate').value = e.target.value;
        refreshAll();
      }
    });

    document.getElementById('zodiacSelect').addEventListener('change', (e) => {
      state.zodiacMode = e.target.value;
      refreshAll();
    });

    document.getElementById('ingressDays').addEventListener('change', () => renderOverviewTab(state.lastSnapshot));
    document.getElementById('includeMoonIngress').addEventListener('change', () => renderOverviewTab(state.lastSnapshot));

    document.getElementById('bayerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      renderBayerTab(state.lastSnapshot);
    });

    document.getElementById('runNeuralBtn').addEventListener('click', runNeuralModel);
    document.getElementById('intradayDate').addEventListener('change', renderIntradayTab);
    document.getElementById('exchangeSelect').addEventListener('change', renderIntradayTab);
    document.getElementById('gannOpenPrice').addEventListener('change', renderIntradayTab);
    document.getElementById('gannCapital').addEventListener('change', renderIntradayTab);
    document.getElementById('gannRiskPct').addEventListener('change', renderIntradayTab);
    document.getElementById('gannVolScale').addEventListener('change', renderIntradayTab);
    document.getElementById('filterHighGann').addEventListener('change', renderIntradayTab);
    document.getElementById('exportIntradayBtn').addEventListener('click', () => {
      if (!state.lastGannPlan) return;
      const rows = state.lastGannPlan.timeline.map((w) => [
        document.getElementById('intradayDate').value || state.refDateStr,
        w.time, w.source, w.type, w.angle, w.strength, w.rule, w.confluenceWith || ''
      ]);
      downloadCSV(`gann_intraday_${state.refDateStr}.csv`, ['Date', 'Time', 'Engine', 'CycleTrigger', 'DegreeAsc', 'Priority', 'Rule', 'Confluence'], rows);
    });

    document.getElementById('csvUpload').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state.dataset = M.parseCSV(reader.result, file.name);
          state.assetId = 'CUSTOM';
          refreshAll();
        } catch (err) {
          alert(`CSV Import Error: ${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('exportEphemerisBtn').addEventListener('click', () => {
      const rows = state.lastSnapshot.bodies.map((b) => [
        state.refDateStr, b.name, b.formatted, b.speed.toFixed(3), b.dec.toFixed(2), b.isRetro ? 'Yes' : 'No', b.sign.sectors
      ]);
      downloadCSV(`ephemeris_${state.refDateStr}.csv`, ['Date', 'Planet', 'Position', 'SpeedDegDay', 'Declination', 'Retrograde', 'Sectors'], rows);
    });

    document.getElementById('exportAspectsBtn').addEventListener('click', () => {
      const rows = state.lastSnapshot.aspects.map((a) => [
        state.refDateStr, `${a.p1.name}-${a.p2.name}`, a.aspect.name, a.aspect.nature, a.orb.toFixed(2), `${a.exactness}%`, a.aspect.desc
      ]);
      downloadCSV(`aspects_${state.refDateStr}.csv`, ['Date', 'Pair', 'Aspect', 'Nature', 'Orb', 'Exactness', 'Note'], rows);
    });

    document.getElementById('themeToggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
      drawZodiacWheel(state.lastSnapshot);
    });

    // Live market data fetch via Python backend
    document.getElementById('fetchLiveBtn').addEventListener('click', async () => {
      const symbol = (document.getElementById('liveSymbolInput').value || '^NSEI').trim();
      const statusEl = document.getElementById('liveFeedStatus');
      statusEl.textContent = `Fetching live daily OHLC for ${symbol}...`;
      try {
        const resp = await fetch(`/api/market-data?symbol=${encodeURIComponent(symbol)}&period=2y`);
        const rawText = await resp.text();
        let json;
        try {
          json = JSON.parse(rawText);
        } catch {
          throw new Error('Backend API unavailable — run python3 server.py on port 8765');
        }
        if (!resp.ok || !json.ok) throw new Error(json.error || `HTTP ${resp.status}`);
        const rows = json.rows.map((r) => ({
          ...r,
          date: new Date(`${r.dateStr}T12:00:00Z`)
        }));
        const baseAsset = M.ASSETS[state.assetId] || M.ASSETS.NIFTY;
        state.dataset = {
          asset: { ...baseAsset, id: 'LIVE', name: `${symbol} (Live)`, currency: symbol.endsWith('.NS') || symbol.startsWith('^NSE') ? '₹' : '$' },
          isSimulated: false,
          sourceLabel: `Live via ${json.source}`,
          rows
        };
        state.assetId = 'LIVE';
        statusEl.textContent = `Loaded ${rows.length} live bars for ${symbol} (${rows[0].dateStr} to ${rows[rows.length - 1].dateStr}) via ${json.source}.`;
        refreshAll();
      } catch (err) {
        const matchEntry = Object.entries(state.livePresetsCache?.datasets || {}).find(
          ([, v]) => v.symbol.toUpperCase() === symbol.toUpperCase()
        );
        if (matchEntry) {
          const [matchedId, cached] = matchEntry;
          const rows = cached.rows.map((r) => ({ ...r, date: new Date(`${r.dateStr}T12:00:00Z`) }));
          const baseAsset = M.ASSETS[matchedId] || M.ASSETS.NIFTY;
          state.dataset = {
            asset: { ...baseAsset, id: 'LIVE', name: `${cached.symbol} (Yahoo)` },
            isSimulated: false,
            sourceLabel: `Yahoo Snapshot (${state.livePresetsCache.updatedAt.slice(0, 10)})`,
            rows
          };
          state.assetId = 'LIVE';
          statusEl.textContent = `Loaded ${rows.length} Yahoo bars for ${cached.symbol} (${rows[0].dateStr} to ${rows[rows.length - 1].dateStr}) from GitHub Pages snapshot.`;
          refreshAll();
        } else {
          statusEl.textContent = `Live feed unavailable (${err.message}). For custom tickers, run Launch_AstroQuant.command locally or import CSV.`;
        }
      }
    });

    // Pine Script Modal
    const pineDialog = document.getElementById('pineDialog');
    document.getElementById('openPineBtn').addEventListener('click', () => {
      const refDate = getRefDate();
      const ingresses = E.scanIngresses(refDate, 90, state.zodiacMode, false);
      const lunarEvents = E.scanLunarEvents(refDate, 90);
      const retroEvents = E.scanRetroAndOOB(refDate, 180);
      const planetId = document.getElementById('bayerPlanet').value;
      const pivotPrice = Number(document.getElementById('bayerPivotPrice').value) || 1000;
      const planetLon = state.lastSnapshot.bodies.find((b) => b.id === planetId).lon;
      const bayerLevels = E.computeDegreePriceLevels(pivotPrice, planetLon);

      document.getElementById('pineCodeBox').value = PS.generatePineScript({
        assetName: state.dataset.asset.name,
        refDate,
        zodiacMode: state.zodiacMode,
        ingresses,
        lunarEvents,
        retroEvents,
        bayerLevels,
        gannPlan: state.lastGannPlan
      });
      pineDialog.showModal();
    });

    document.getElementById('closePineBtn').addEventListener('click', () => pineDialog.close());
    document.getElementById('copyPineBtn').addEventListener('click', async () => {
      const code = document.getElementById('pineCodeBox').value;
      await navigator.clipboard.writeText(code);
      document.getElementById('copyPineBtn').textContent = 'Copied!';
      setTimeout(() => { document.getElementById('copyPineBtn').textContent = 'Copy Pine Script'; }, 1500);
    });
    document.getElementById('downloadPineBtn').addEventListener('click', () => {
      const code = document.getElementById('pineCodeBox').value;
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `astroquant_${state.refDateStr}.pine`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Excel (.xlsx) Export via Python backend
    document.getElementById('exportExcelBtn').addEventListener('click', async () => {
      const refDate = getRefDate();
      const snap = state.lastSnapshot;
      const ingresses = E.scanIngresses(refDate, 90, state.zodiacMode, false);
      const lunar = E.scanLunarEvents(refDate, 65);
      const bayer = E.analyzeBayerRules(refDate, 90);
      const exCfg = M.EXCHANGES[document.getElementById('exchangeSelect').value];
      const gannPlan = state.lastGannPlan || G.buildGannSessionPlan({
        dateStr: document.getElementById('intradayDate').value || state.refDateStr,
        exchangeCfg: exCfg,
        refPrice: Number(document.getElementById('gannOpenPrice').value) || 24500,
        capital: Number(document.getElementById('gannCapital').value) || 500000,
        riskPct: Number(document.getElementById('gannRiskPct').value) || 1.0,
        volScale: Number(document.getElementById('gannVolScale').value) || 1.0
      });

      const sheets = [
        {
          name: 'Ephemeris',
          headers: ['Planet', 'Position', 'Longitude', 'SpeedDegDay', 'Declination', 'Retrograde', 'OOB', 'SectorRole'],
          rows: snap.bodies.map((b) => [b.name, b.formatted, +b.lon.toFixed(3), +b.speed.toFixed(4), +b.dec.toFixed(3), b.isRetro ? 'Yes' : 'No', b.isOOB ? 'Yes' : 'No', b.sign.sectors])
        },
        {
          name: 'Ingresses',
          headers: ['Date', 'Planet', 'FromSign', 'ToSign', 'Type', 'PairedWith'],
          rows: ingresses.map((e) => [e.date.toISOString().slice(0, 10), e.planet.name, e.fromSign.name, e.toSign.name, e.isDouble ? 'DOUBLE INGRESS' : e.direction, e.pairedWith || ''])
        },
        {
          name: 'Lunar_DoubleDates',
          headers: ['Date', 'Trigger', 'DoubleLunar', 'Implication'],
          rows: lunar.map((e) => [e.date.toISOString().slice(0, 10), e.type, e.isDoubleLunar ? 'YES' : 'No', e.doubleNote || e.impact])
        },
        {
          name: 'Bayer_Signals',
          headers: ['Date', 'Rule', 'Metric', 'ExpectedBehavior'],
          rows: bayer.map((s) => [s.date.toISOString().slice(0, 10), s.rule, s.metric, s.bias])
        },
        {
          name: 'Gann_Intraday_Windows',
          headers: ['LocalTime', 'Engine', 'CycleTrigger', 'DegreeAsc', 'Priority', 'Rule', 'Confluence'],
          rows: gannPlan.timeline.map((w) => [w.time, w.source, w.type, w.angle, w.strength, w.rule, w.confluenceWith || ''])
        },
        {
          name: 'Gann_Sq9_Levels',
          headers: ['Degree', 'Price', 'DeltaPct', 'Role'],
          rows: gannPlan.priceLevels.map((l) => [`${l.deg}°`, l.price, l.diffPct, l.role])
        },
        {
          name: 'Aspects',
          headers: ['Pair', 'Aspect', 'Nature', 'OrbDeg', 'ExactnessPct', 'Implication'],
          rows: snap.aspects.map((a) => [`${a.p1.name}-${a.p2.name}`, a.aspect.name, a.aspect.nature, +a.orb.toFixed(2), a.exactness, a.aspect.desc])
        }
      ];

      try {
        const resp = await fetch('/api/export/excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: `astroquant_${state.refDateStr}.xlsx`, sheets })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `astroquant_${state.refDateStr}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        alert(`Excel export requires the Python backend running on http://localhost:8765 (${err.message}).`);
      }
    });

    // PDF / Print Report
    document.getElementById('printPdfBtn').addEventListener('click', () => {
      window.print();
    });
  }

  async function checkBackendHealth() {
    const pill = document.getElementById('backendStatusPill');
    try {
      const resp = await fetch('/api/health');
      if (!resp.ok) throw new Error('Offline');
      const data = await resp.json();
      state.backendHealth = data;
      pill.textContent = `Backend: Python ${data.python} · Ephemeris: ${data.ephemerisEngine} · Feed: ${data.marketFeedEngine} · Excel: ${data.excelEngine}`;
      pill.className = 'badge badge-bull';
    } catch {
      pill.textContent = 'Standalone Mode (Open via server.py for Live Feed & Excel .xlsx)';
      pill.className = 'badge badge-warn';
    }
  }

  async function loadLivePresetsJson() {
    try {
      const resp = await fetch('data/live-presets.json');
      if (!resp.ok) return;
      const json = await resp.json();
      if (json && json.datasets) {
        state.livePresetsCache = json;
        const statusEl = document.getElementById('liveFeedStatus');
        if (statusEl && state.assetId !== 'LIVE' && state.assetId !== 'CUSTOM') {
          statusEl.textContent = `Loaded real Yahoo Finance OHLC snapshot (updated ${json.updatedAt.slice(0, 10)}). Click Fetch Live with server.py for any custom ticker.`;
        }
        refreshAll();
      }
    } catch {
      // Ignore if opened via file:// where fetch of local JSON is blocked
    }
  }

  async function loadNifty500List() {
    try {
      const resp = await fetch('data/nifty500.json');
      if (!resp.ok) return;
      const json = await resp.json();
      if (!json || !Array.isArray(json.stocks)) return;
      state.nifty500Stocks = json.stocks;

      const datalist = document.getElementById('nifty500Datalist');
      if (datalist) {
        datalist.innerHTML = json.stocks.map((s) => `<option value="${escapeHtml(s.ticker)}">${escapeHtml(s.ticker)} — ${escapeHtml(s.sector)} (₹${s.ltp})</option>`).join('');
      }

      const sectorSel = document.getElementById('nifty500SectorFilter');
      if (sectorSel) {
        const sectors = Array.from(new Set(json.stocks.map((s) => s.sector))).sort();
        sectorSel.innerHTML = `<option value="ALL">All Sectors (${json.stocks.length})</option>` +
          sectors.map((sec) => `<option value="${escapeHtml(sec)}">${escapeHtml(sec)}</option>`).join('');
      }
      renderNifty500Table();
    } catch {
      // Ignore under file://
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initEvents();
    checkBackendHealth();
    refreshAll();
    loadLivePresetsJson();
    loadNifty500List();
  });
})();
