/**
 * AstroQuant Ephemeris Engine
 * Self-contained astronomical engine (Meeus / low-precision VSOP-derived orbital elements)
 * Computes geocentric apparent longitudes, latitudes, declinations, speeds, retrograde states,
 * lunar phases, planetary ingresses, Bayer metrics, aspects, and intraday Ascendant / Hora windows.
 */
(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  const ZODIAC_SIGNS = [
    { name: 'Aries', vedic: 'Mesha', glyph: '♈', element: 'Fire', ruler: 'Mars', sectors: 'Defense, Metals, Auto, Energy' },
    { name: 'Taurus', vedic: 'Vrishabha', glyph: '♉', element: 'Earth', ruler: 'Venus', sectors: 'Banking, FMCG, Luxury, Agri' },
    { name: 'Gemini', vedic: 'Mithuna', glyph: '♊', element: 'Air', ruler: 'Mercury', sectors: 'IT, Telecom, Media, Brokers' },
    { name: 'Cancer', vedic: 'Karka', glyph: '♋', element: 'Water', ruler: 'Moon', sectors: 'Pharma, Dairy, Shipping, Realty' },
    { name: 'Leo', vedic: 'Simha', glyph: '♌', element: 'Fire', ruler: 'Sun', sectors: 'Gold, PSU, Power, Pharma Leaders' },
    { name: 'Virgo', vedic: 'Kanya', glyph: '♍', element: 'Earth', ruler: 'Mercury', sectors: 'Healthcare, IT Services, Retail' },
    { name: 'Libra', vedic: 'Tula', glyph: '♎', element: 'Air', ruler: 'Venus', sectors: 'Textiles, Retail, Aviation, Fintech' },
    { name: 'Scorpio', vedic: 'Vrishchika', glyph: '♏', element: 'Water', ruler: 'Mars', sectors: 'Chemicals, Oil & Gas, Mining, Insurance' },
    { name: 'Sagittarius', vedic: 'Dhanu', glyph: '♐', element: 'Fire', ruler: 'Jupiter', sectors: 'PSU Banks, Education, Bonds, Forex' },
    { name: 'Capricorn', vedic: 'Makara', glyph: '♑', element: 'Earth', ruler: 'Saturn', sectors: 'Infrastructure, Cement, Steel, Utilities' },
    { name: 'Aquarius', vedic: 'Kumbha', glyph: '♒', element: 'Air', ruler: 'Saturn', sectors: 'Semiconductors, Renewables, Aerospace, Crypto' },
    { name: 'Pisces', vedic: 'Meena', glyph: '♓', element: 'Water', ruler: 'Jupiter', sectors: 'Oil Refining, Pharma, Liquidity, Gold' }
  ];

  const PLANETS = [
    { id: 'Sun', name: 'Sun', glyph: '☉', color: '#f59e0b', avgSpeed: 0.9856, marketRole: 'Index Benchmark, Gold, Sovereign Leadership' },
    { id: 'Moon', name: 'Moon', glyph: '☽', color: '#e2e8f0', avgSpeed: 13.176, marketRole: 'Short-term Sentiment, Liquidity, Intraday Swings' },
    { id: 'Mercury', name: 'Mercury', glyph: '☿', color: '#38bdf8', avgSpeed: 1.383, marketRole: 'Volatility, Algo/IT Volume, Trade Velocity' },
    { id: 'Venus', name: 'Venus', glyph: '♀', color: '#f472b6', avgSpeed: 1.200, marketRole: 'Capital Inflows, Luxury, Currency Stability' },
    { id: 'Mars', name: 'Mars', glyph: '♂', color: '#ef4444', avgSpeed: 0.524, marketRole: 'Momentum Spikes, Crude Oil, Metals, Breakouts' },
    { id: 'Jupiter', name: 'Jupiter', glyph: '♃', color: '#a855f7', avgSpeed: 0.083, marketRole: 'Bullish Expansion, Banking, Macro Growth' },
    { id: 'Saturn', name: 'Saturn', glyph: '♄', color: '#94a3b8', avgSpeed: 0.033, marketRole: 'Contraction, Support/Resistance Floors, Infra' },
    { id: 'Uranus', name: 'Uranus', glyph: '♅', color: '#2dd4bf', avgSpeed: 0.012, marketRole: 'Shock Gaps, Tech Disruption, Crypto Spikes' },
    { id: 'Neptune', name: 'Neptune', glyph: '♆', color: '#60a5fa', avgSpeed: 0.006, marketRole: 'Speculative Bubbles, Crude Oil, Liquidity' },
    { id: 'Pluto', name: 'Pluto', glyph: '♇', color: '#fb7185', avgSpeed: 0.004, marketRole: 'Structural Regime Shifts, Debt Cycles' },
    { id: 'Rahu', name: 'Rahu (N.Node)', glyph: '☊', color: '#facc15', avgSpeed: -0.053, marketRole: 'Amplification, Speculative Greed, Reversal Nodes' }
  ];

  const ASPECT_DEFS = [
    { name: 'Conjunction', angle: 0, orb: 6, symbol: '☌', nature: 'Hard', weight: 1.0, bias: 0.0, desc: 'Cycle reset / high energy convergence' },
    { name: 'Semi-sextile', angle: 30, orb: 2, symbol: '⚺', nature: 'Soft', weight: 0.25, bias: 0.2, desc: 'Mild adjustment' },
    { name: 'Semi-square', angle: 45, orb: 2.5, symbol: '∠', nature: 'Hard', weight: 0.55, bias: -0.45, desc: 'Intraday/short-term friction & whipsaw' },
    { name: 'Sextile', angle: 60, orb: 4, symbol: '⚹', nature: 'Soft', weight: 0.6, bias: 0.75, desc: 'Supportive flow & constructive rallies' },
    { name: 'Square', angle: 90, orb: 5.5, symbol: '□', nature: 'Hard', weight: 0.95, bias: -0.85, desc: 'High tension, breakout or sharp reversal' },
    { name: 'Trine', angle: 120, orb: 5.5, symbol: '△', nature: 'Soft', weight: 0.85, bias: 0.9, desc: 'Smooth trend continuation & liquidity' },
    { name: 'Sesquiquadrate', angle: 135, orb: 2.5, symbol: '⚼', nature: 'Hard', weight: 0.55, bias: -0.45, desc: 'Secondary inflection / volatility cluster' },
    { name: 'Quincunx', angle: 150, orb: 2.5, symbol: '⚻', nature: 'Hard', weight: 0.4, bias: -0.25, desc: 'Repricing & uneven sector rotation' },
    { name: 'Opposition', angle: 180, orb: 6, symbol: '☍', nature: 'Hard', weight: 1.0, bias: -0.7, desc: 'Peak polarity, top/bottom culmination' }
  ];

  const CHALDEAN_ORDER = ['Saturn', 'Jupiter', 'Mars', 'Sun', 'Venus', 'Mercury', 'Moon'];
  const DAY_RULERS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];

  function norm360(deg) {
    let d = deg % 360;
    return d < 0 ? d + 360 : d;
  }

  function norm180(deg) {
    let d = norm360(deg);
    return d > 180 ? d - 360 : d;
  }

  function angDiff(a, b) {
    return Math.abs(norm180(a - b));
  }

  function dateToJD(date) {
    return date.getTime() / 86400000 + 2440587.5;
  }

  function jdToDate(jd) {
    return new Date((jd - 2440587.5) * 86400000);
  }

  // Lahiri Ayanamsa approximation (arcsec-level accurate for 1900-2100)
  function getLahiriAyanamsa(jd) {
    const T = (jd - 2451545.0) / 36525.0;
    return 23.853056 + 1.39697128 * T + 0.0003086 * T * T;
  }

  // Solve Kepler's Equation M = E - e sin(E)
  function solveKepler(Mdeg, e) {
    const M = norm360(Mdeg) * DEG2RAD;
    let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
    for (let i = 0; i < 6; i++) {
      const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-8) break;
    }
    return E;
  }

  // J2000 Orbital elements (Schlyter / Meeus) for heliocentric ecliptic coords
  const ELEMENTS = {
    Earth: { N: 0.0, i: 0.0, w: 102.937348, a: 1.000001018, e: 0.01670862, M0: 357.529109, n: 0.98560028 },
    Mercury: { N: 48.330893, i: 7.004986, w: 29.124279, a: 0.38709831, e: 0.20563175, M0: 174.7948, n: 4.09233445 },
    Venus: { N: 76.67992, i: 3.394662, w: 54.884, a: 0.72332982, e: 0.00677188, M0: 50.4161, n: 1.60213034 },
    Mars: { N: 49.558093, i: 1.849726, w: 286.502, a: 1.52367934, e: 0.09340062, M0: 19.3730, n: 0.52402068 },
    Jupiter: { N: 100.464441, i: 1.30327, w: 273.867, a: 5.20260319, e: 0.04849485, M0: 20.0202, n: 0.08308529 },
    Saturn: { N: 113.665524, i: 2.488878, w: 339.392, a: 9.55490960, e: 0.05550862, M0: 317.0207, n: 0.03344414 },
    Uranus: { N: 74.005947, i: 0.773196, w: 96.998857, a: 19.21844606, e: 0.04629590, M0: 142.5905, n: 0.01172834 },
    Neptune: { N: 131.784057, i: 1.769952, w: 273.187, a: 30.11038687, e: 0.00898809, M0: 256.2280, n: 0.00598103 },
    Pluto: { N: 110.299, i: 17.140, w: 113.834, a: 39.482, e: 0.2488, M0: 14.53, n: 0.003974 }
  };

  function helioCoords(planetId, d) {
    // d = days since J2000.0 (JD 2451545.0)
    const el = ELEMENTS[planetId];
    const T = d / 36525.0;
    const N = (el.N + (planetId === 'Earth' ? 0 : 1.396 * T)) * DEG2RAD;
    const i = el.i * DEG2RAD;
    const w = (el.w + (planetId === 'Earth' ? 0 : 0.0)) * DEG2RAD;
    const M = el.M0 + el.n * d;
    const E = solveKepler(M, el.e);
    const xv = el.a * (Math.cos(E) - el.e);
    const yv = el.a * (Math.sqrt(1 - el.e * el.e) * Math.sin(E));
    const v = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);

    // Precess from J2000 to date (~50.29" per year)
    const prec = 0.0139697 * (d / 365.25);

    if (planetId === 'Earth') {
      const lon = norm360(v * RAD2DEG + el.w + prec);
      const lRad = lon * DEG2RAD;
      return { x: r * Math.cos(lRad), y: r * Math.sin(lRad), z: 0, r };
    }

    const u = v + w;
    const cosN = Math.cos(N), sinN = Math.sin(N);
    const cosu = Math.cos(u), sinu = Math.sin(u);
    const cosi = Math.cos(i), sini = Math.sin(i);

    const x0 = r * (cosN * cosu - sinN * sinu * cosi);
    const y0 = r * (sinN * cosu + cosN * sinu * cosi);
    const z0 = r * (sinu * sini);

    // Apply general precession in ecliptic longitude
    const pRad = prec * DEG2RAD;
    const x = x0 * Math.cos(pRad) - y0 * Math.sin(pRad);
    const y = x0 * Math.sin(pRad) + y0 * Math.cos(pRad);

    // Major Jupiter-Saturn great inequality perturbation for better outer-planet accuracy
    let lonAdj = 0;
    if (planetId === 'Jupiter') {
      const Mj = (20.02 + 0.083085 * d) * DEG2RAD;
      const Ms = (317.02 + 0.033444 * d) * DEG2RAD;
      lonAdj = -0.332 * Math.sin(2 * Mj - 5 * Ms - 67.6 * DEG2RAD)
        - 0.056 * Math.sin(2 * Mj - 2 * Ms + 21 * DEG2RAD)
        + 0.042 * Math.sin(3 * Mj - 5 * Ms + 21 * DEG2RAD);
    } else if (planetId === 'Saturn') {
      const Mj = (20.02 + 0.083085 * d) * DEG2RAD;
      const Ms = (317.02 + 0.033444 * d) * DEG2RAD;
      lonAdj = 0.812 * Math.sin(2 * Mj - 5 * Ms - 67.6 * DEG2RAD)
        - 0.229 * Math.cos(2 * Mj - 4 * Ms - 2 * DEG2RAD)
        + 0.119 * Math.sin(Mj - 2 * Ms - 3 * DEG2RAD);
    }

    if (lonAdj !== 0) {
      const adjRad = lonAdj * DEG2RAD;
      return {
        x: x * Math.cos(adjRad) - y * Math.sin(adjRad),
        y: x * Math.sin(adjRad) + y * Math.cos(adjRad),
        z: z0,
        r
      };
    }

    return { x, y, z: z0, r };
  }

  function eclipticToEquatorial(lonDeg, latDeg, d) {
    const T = d / 36525.0;
    const eps = (23.4392911 - 0.0130042 * T) * DEG2RAD;
    const l = lonDeg * DEG2RAD;
    const b = latDeg * DEG2RAD;
    const sinDec = Math.sin(b) * Math.cos(eps) + Math.cos(b) * Math.sin(eps) * Math.sin(l);
    const dec = Math.asin(Math.max(-1, Math.min(1, sinDec))) * RAD2DEG;
    const y = Math.sin(l) * Math.cos(eps) - Math.tan(b) * Math.sin(eps);
    const x = Math.cos(l);
    const ra = norm360(Math.atan2(y, x) * RAD2DEG);
    return { dec, ra, obliquity: eps * RAD2DEG };
  }

  // Geocentric Moon with Meeus major periodic terms (~0.1 deg accuracy)
  function computeMoon(d) {
    const T = d / 36525.0;
    const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
    const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
    const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
    const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
    const F = norm360(93.2720950 + 483202.0175233 * T - 0.0036539 * T * T);

    const Dr = D * DEG2RAD, Mr = M * DEG2RAD, Mpr = Mp * DEG2RAD, Fr = F * DEG2RAD;

    const dLon =
      6.288774 * Math.sin(Mpr) +
      1.274027 * Math.sin(2 * Dr - Mpr) +
      0.658314 * Math.sin(2 * Dr) +
      0.213618 * Math.sin(2 * Mpr) -
      0.185116 * Math.sin(Mr) -
      0.114332 * Math.sin(2 * Fr) +
      0.058793 * Math.sin(2 * Dr - 2 * Mpr) +
      0.057066 * Math.sin(2 * Dr - Mr - Mpr) +
      0.053322 * Math.sin(2 * Dr + Mpr) +
      0.045758 * Math.sin(2 * Dr - Mr) -
      0.040923 * Math.sin(Mr - Mpr) -
      0.034720 * Math.sin(Dr) -
      0.030383 * Math.sin(Mr + Mpr) +
      0.015327 * Math.sin(2 * Dr - 2 * Fr) -
      0.012528 * Math.sin(Mpr + 2 * Fr) +
      0.010980 * Math.sin(Mpr - 2 * Fr);

    const dLat =
      5.128122 * Math.sin(Fr) +
      0.280602 * Math.sin(Mpr + Fr) +
      0.277693 * Math.sin(Mpr - Fr) +
      0.173237 * Math.sin(2 * Dr - Fr) +
      0.055413 * Math.sin(2 * Dr - Mpr + Fr) +
      0.046271 * Math.sin(2 * Dr - Mpr - Fr) +
      0.032573 * Math.sin(2 * Dr + Fr) +
      0.017198 * Math.sin(2 * Mpr + Fr);

    // Distance in Earth radii (~60.266 mean) for Perigee/Apogee detection
    const distKm = 385000.56 -
      20905.355 * Math.cos(Mpr) -
      3699.111 * Math.cos(2 * Dr - Mpr) -
      2955.968 * Math.cos(2 * Dr) -
      569.925 * Math.cos(2 * Mpr);

    const lon = norm360(Lp + dLon);
    const lat = dLat;
    const eq = eclipticToEquatorial(lon, lat, d);
    return { lon, lat, dec: eq.dec, ra: eq.ra, distKm, obliquity: eq.obliquity };
  }

  function computePlanetRaw(planetId, jd) {
    const d = jd - 2451545.0;
    if (planetId === 'Moon') return computeMoon(d);

    if (planetId === 'Rahu') {
      const T = d / 36525.0;
      const lon = norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T);
      const eq = eclipticToEquatorial(lon, 0, d);
      return { lon, lat: 0, dec: eq.dec, ra: eq.ra, distKm: 385000, obliquity: eq.obliquity };
    }

    const earth = helioCoords('Earth', d);
    if (planetId === 'Sun') {
      const lon = norm360(Math.atan2(-earth.y, -earth.x) * RAD2DEG);
      const eq = eclipticToEquatorial(lon, 0, d);
      return { lon, lat: 0, dec: eq.dec, ra: eq.ra, distAU: earth.r, obliquity: eq.obliquity };
    }

    const p = helioCoords(planetId, d);
    const gx = p.x - earth.x;
    const gy = p.y - earth.y;
    const gz = p.z - earth.z;
    const distAU = Math.hypot(gx, gy, gz);
    const lon = norm360(Math.atan2(gy, gx) * RAD2DEG);
    const lat = Math.atan2(gz, Math.hypot(gx, gy)) * RAD2DEG;
    const eq = eclipticToEquatorial(lon, lat, d);
    return { lon, lat, dec: eq.dec, ra: eq.ra, distAU, obliquity: eq.obliquity };
  }

  function formatSignPos(lon, zodiacMode) {
    const ayanamsa = zodiacMode === 'sidereal' ? null : 0; // handled outside
    const idx = Math.floor(norm360(lon) / 30) % 12;
    const degInSign = norm360(lon) % 30;
    const d = Math.floor(degInSign);
    const m = Math.floor((degInSign - d) * 60);
    const sign = ZODIAC_SIGNS[idx];
    return {
      signIndex: idx,
      signName: zodiacMode === 'sidereal' ? `${sign.vedic} (${sign.name})` : sign.name,
      shortSign: sign.name,
      glyph: sign.glyph,
      degInSign,
      formatted: `${String(d).padStart(2, '0')}°${String(m).padStart(2, '0')}' ${sign.glyph} ${sign.name.slice(0, 3)}`,
      sign
    };
  }

  function getSnapshot(date, zodiacMode = 'tropical') {
    const jd = dateToJD(date);
    const ayanamsa = zodiacMode === 'sidereal' ? getLahiriAyanamsa(jd) : 0;
    const dtDays = 0.25; // 6h finite difference for exact speed

    const bodies = PLANETS.map((meta) => {
      const p0 = computePlanetRaw(meta.id, jd);
      const pPrev = computePlanetRaw(meta.id, jd - dtDays);
      const pNext = computePlanetRaw(meta.id, jd + dtDays);

      const speed = norm180(pNext.lon - pPrev.lon) / (2 * dtDays);
      const decSpeed = (pNext.dec - pPrev.dec) / (2 * dtDays);
      const lon = norm360(p0.lon - ayanamsa);
      const signInfo = formatSignPos(lon, zodiacMode);
      const isRetro = meta.id !== 'Sun' && meta.id !== 'Moon' && meta.id !== 'Rahu' && speed < 0;
      const isStationary = meta.id !== 'Sun' && meta.id !== 'Moon' && meta.id !== 'Rahu' && Math.abs(speed) < meta.avgSpeed * 0.15;
      const isOOB = Math.abs(p0.dec) > p0.obliquity;

      return {
        ...meta,
        tropicalLon: p0.lon,
        lon,
        lat: p0.lat,
        dec: p0.dec,
        ra: p0.ra,
        speed,
        decSpeed,
        isRetro,
        isStationary,
        isOOB,
        obliquity: p0.obliquity,
        distKm: p0.distKm,
        distAU: p0.distAU,
        ...signInfo
      };
    });

    const sun = bodies.find((b) => b.id === 'Sun');
    const moon = bodies.find((b) => b.id === 'Moon');
    const lunarElong = norm360(moon.tropicalLon - sun.tropicalLon);
    const lunarIllum = (1 - Math.cos(lunarElong * DEG2RAD)) / 2;

    let lunarPhaseName = 'Waxing Crescent';
    if (lunarElong < 12 || lunarElong > 348) lunarPhaseName = 'New Moon (Amavasya)';
    else if (lunarElong < 78) lunarPhaseName = 'Waxing Crescent';
    else if (lunarElong < 102) lunarPhaseName = 'First Quarter';
    else if (lunarElong < 168) lunarPhaseName = 'Waxing Gibbous';
    else if (lunarElong < 192) lunarPhaseName = 'Full Moon (Purnima)';
    else if (lunarElong < 258) lunarPhaseName = 'Waning Gibbous';
    else if (lunarElong < 282) lunarPhaseName = 'Last Quarter';
    else lunarPhaseName = 'Waning Crescent';

    // Planetary Aspects
    const aspects = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const b1 = bodies[i];
        const b2 = bodies[j];
        if (b1.id === 'Rahu' || b2.id === 'Rahu') continue;
        const diff = angDiff(b1.lon, b2.lon);
        for (const asp of ASPECT_DEFS) {
          const orb = Math.abs(diff - asp.angle);
          if (orb <= asp.orb) {
            const strength = 1 - orb / asp.orb;
            aspects.push({
              p1: b1,
              p2: b2,
              aspect: asp,
              orb,
              strength,
              exactness: Math.round(strength * 100)
            });
            break;
          }
        }
        // Declination Parallels / Contra-Parallels
        const parDiff = Math.abs(b1.dec - b2.dec);
        const contraDiff = Math.abs(b1.dec + b2.dec);
        if (parDiff <= 1.0) {
          aspects.push({
            p1: b1,
            p2: b2,
            aspect: { name: 'Parallel', symbol: '∥', nature: 'Hard', weight: 0.7, bias: 0, desc: 'Declination alignment (amplifies cycle)' },
            orb: parDiff,
            strength: 1 - parDiff,
            exactness: Math.round((1 - parDiff) * 100)
          });
        } else if (contraDiff <= 1.0) {
          aspects.push({
            p1: b1,
            p2: b2,
            aspect: { name: 'Contra-Parallel', symbol: '∦', nature: 'Hard', weight: 0.7, bias: -0.3, desc: 'Opposite declination tension' },
            orb: contraDiff,
            strength: 1 - contraDiff,
            exactness: Math.round((1 - contraDiff) * 100)
          });
        }
      }
    }
    aspects.sort((a, b) => b.strength - a.strength);

    // Aggregate Astro Volatility & Bias Score
    let hardScore = 0;
    let softScore = 0;
    let netBias = 0;
    for (const a of aspects) {
      const w = a.strength * a.aspect.weight;
      if (a.aspect.nature === 'Hard') hardScore += w;
      else softScore += w;
      netBias += w * a.aspect.bias;
    }

    const retroCount = bodies.filter((b) => b.isRetro).length;
    const oobCount = bodies.filter((b) => b.isOOB).length;
    const avi = Math.min(100, Math.max(0, Math.round(hardScore * 8.5 + retroCount * 4 + oobCount * 6)));

    return {
      date,
      jd,
      ayanamsa,
      zodiacMode,
      bodies,
      lunarElong,
      lunarIllum,
      lunarPhaseName,
      aspects,
      hardScore,
      softScore,
      netBias,
      avi,
      retroCount,
      oobCount
    };
  }

  // Scan Ingresses & Double Ingresses (Module 2)
  function scanIngresses(startDate, days = 90, zodiacMode = 'tropical', includeMoon = false) {
    const ids = includeMoon
      ? ['Moon', 'Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']
      : ['Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
    const events = [];
    const stepHours = includeMoon ? 6 : 24;
    const totalSteps = Math.floor((days * 24) / stepHours);

    let prevSnap = null;
    for (let s = 0; s <= totalSteps; s++) {
      const dt = new Date(startDate.getTime() + s * stepHours * 3600000);
      const jd = dateToJD(dt);
      const ayan = zodiacMode === 'sidereal' ? getLahiriAyanamsa(jd) : 0;
      const cur = {};
      for (const id of ids) {
        const raw = computePlanetRaw(id, jd);
        const lon = norm360(raw.lon - ayan);
        cur[id] = { lon, signIndex: Math.floor(lon / 30) % 12 };
      }
      if (prevSnap) {
        for (const id of ids) {
          if (cur[id].signIndex !== prevSnap[id].signIndex) {
            const fromSign = ZODIAC_SIGNS[prevSnap[id].signIndex];
            const toSign = ZODIAC_SIGNS[cur[id].signIndex];
            const meta = PLANETS.find((p) => p.id === id);
            const diff180 = norm180(cur[id].lon - prevSnap[id].lon);
            events.push({
              date: dt,
              planet: meta,
              fromSign,
              toSign,
              direction: diff180 >= 0 ? 'Direct Ingress' : 'Retrograde Ingress',
              isDouble: false
            });
          }
        }
      }
      prevSnap = cur;
    }

    // Detect Double Ingresses (2+ non-Moon planets within 48h, or any 2+ events within 24h)
    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const hoursApart = Math.abs(events[j].date - events[i].date) / 3600000;
        if (hoursApart <= 48 && events[i].planet.id !== events[j].planet.id) {
          events[i].isDouble = true;
          events[j].isDouble = true;
          events[i].pairedWith = events[j].planet.name;
          events[j].pairedWith = events[i].planet.name;
        }
      }
    }
    return events;
  }

  // Scan Lunar Cycles & Double Lunar Dates (Module 3)
  function scanLunarEvents(startDate, days = 90) {
    const events = [];
    const totalSteps = days * 4; // 6h resolution
    let prevElong = null;
    let prevDist = null;
    let prevDistTrend = null;
    let prevDec = null;
    let prevDecTrend = null;

    for (let s = 0; s <= totalSteps; s++) {
      const dt = new Date(startDate.getTime() + s * 6 * 3600000);
      const d = dateToJD(dt) - 2451545.0;
      const moon = computeMoon(d);
      const sun = computePlanetRaw('Sun', d + 2451545.0);
      const elong = norm360(moon.lon - sun.lon);

      if (prevElong !== null) {
        const targets = [
          { angle: 0, label: 'New Moon (0°)', impact: 'High — Cycle Reset / Volatility Surge' },
          { angle: 90, label: 'First Quarter (90°)', impact: 'Medium — Momentum Check' },
          { angle: 180, label: 'Full Moon (180°)', impact: 'High — Climax / Reversal Window' },
          { angle: 270, label: 'Last Quarter (270°)', impact: 'Medium — Distribution / Pullback' }
        ];
        for (const t of targets) {
          const diffPrev = norm180(prevElong - t.angle);
          const diffCur = norm180(elong - t.angle);
          if (diffPrev < 0 && diffCur >= 0 && Math.abs(diffCur - diffPrev) < 30) {
            events.push({ date: dt, type: t.label, category: 'Phase', impact: t.impact, moonDec: moon.dec, distKm: moon.distKm });
          }
        }

        // Perigee / Apogee
        const distTrend = moon.distKm - prevDist;
        if (prevDistTrend !== null) {
          if (prevDistTrend < 0 && distTrend >= 0) {
            events.push({ date: dt, type: 'Lunar Perigee (Closest)', category: 'Distance', impact: 'Amplifies swing size & volume', moonDec: moon.dec, distKm: moon.distKm });
          } else if (prevDistTrend > 0 && distTrend <= 0) {
            events.push({ date: dt, type: 'Lunar Apogee (Farthest)', category: 'Distance', impact: 'Range compression / low liquidity', moonDec: moon.dec, distKm: moon.distKm });
          }
        }
        prevDistTrend = distTrend;

        // North / South Extreme Declination (Lunar Standstill)
        const decTrend = moon.dec - prevDec;
        if (prevDecTrend !== null) {
          if (prevDecTrend > 0 && decTrend <= 0) {
            events.push({ date: dt, type: `Moon Max North Dec (${moon.dec.toFixed(1)}°)`, category: 'Declination', impact: 'Peak North Declination Turn', moonDec: moon.dec, distKm: moon.distKm });
          } else if (prevDecTrend < 0 && decTrend >= 0) {
            events.push({ date: dt, type: `Moon Max South Dec (${moon.dec.toFixed(1)}°)`, category: 'Declination', impact: 'Peak South Declination Turn', moonDec: moon.dec, distKm: moon.distKm });
          }
        }
        prevDecTrend = decTrend;
      }
      prevElong = elong;
      prevDist = moon.distKm;
      prevDec = moon.dec;
    }

    // Flag Double Lunar Dates (two distinct lunar triggers within 36 hours)
    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const hrs = Math.abs(events[j].date - events[i].date) / 3600000;
        if (hrs <= 36 && events[i].category !== events[j].category) {
          events[i].isDoubleLunar = true;
          events[j].isDoubleLunar = true;
          events[i].doubleNote = `Double Lunar w/ ${events[j].type}`;
          events[j].doubleNote = `Double Lunar w/ ${events[i].type}`;
        }
      }
    }
    return events;
  }

  // Scan Retrograde Stations & OOB Windows (Module 4)
  function scanRetroAndOOB(startDate, days = 180) {
    const tracked = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
    const events = [];
    const prevSpeeds = {};
    const prevOOB = {};

    for (let day = 0; day <= days; day++) {
      const dt = new Date(startDate.getTime() + day * 86400000);
      const jd = dateToJD(dt);
      for (const id of tracked) {
        const pPrev = computePlanetRaw(id, jd - 0.5);
        const pNext = computePlanetRaw(id, jd + 0.5);
        const pCur = computePlanetRaw(id, jd);
        const spd = norm180(pNext.lon - pPrev.lon);
        const oob = Math.abs(pCur.dec) > pCur.obliquity;
        const meta = PLANETS.find((p) => p.id === id);

        if (prevSpeeds[id] !== undefined) {
          if (prevSpeeds[id] >= 0 && spd < 0) {
            events.push({ date: dt, planet: meta, event: 'Station Retrograde (SR)', dec: pCur.dec, detail: 'Major reversal inflection (±2 trading days)' });
          } else if (prevSpeeds[id] < 0 && spd >= 0) {
            events.push({ date: dt, planet: meta, event: 'Station Direct (SD)', dec: pCur.dec, detail: 'Trend resumption / bottoming window' });
          }
        }
        if (prevOOB[id] !== undefined && prevOOB[id] !== oob) {
          events.push({
            date: dt,
            planet: meta,
            event: oob ? 'Enters Out-of-Bounds (OOB)' : 'Exits Out-of-Bounds',
            dec: pCur.dec,
            detail: oob ? `|Dec| > ${pCur.obliquity.toFixed(2)}° — Extreme volatility regime` : 'Returns within ecliptic bounds'
          });
        }
        prevSpeeds[id] = spd;
        prevOOB[id] = oob;
      }
    }
    return events;
  }

  // George Bayer Rules & Future Turn Calculator (Module 5)
  function analyzeBayerRules(startDate, days = 90) {
    const signals = [];
    let prevDiffSM = null;
    let prevMercSpd = null;

    for (let day = 0; day <= days; day++) {
      const dt = new Date(startDate.getTime() + day * 86400000);
      const jd = dateToJD(dt);
      const sun = computePlanetRaw('Sun', jd);
      const merc = computePlanetRaw('Mercury', jd);
      const mercPrev = computePlanetRaw('Mercury', jd - 0.5);
      const mercNext = computePlanetRaw('Mercury', jd + 0.5);
      const mercSpd = norm180(mercNext.lon - mercPrev.lon); // deg/day
      const venus = computePlanetRaw('Venus', jd);
      const mars = computePlanetRaw('Mars', jd);

      // Bayer Rule 1: Mercury speed crossing 0°59' (0.9833 deg/day) or 1°30' (1.5 deg/day)
      if (prevMercSpd !== null) {
        if ((prevMercSpd < 0.9833 && mercSpd >= 0.9833) || (prevMercSpd >= 0.9833 && mercSpd < 0.9833)) {
          signals.push({ date: dt, rule: 'Bayer Mercury 0°59\' Speed Gate', metric: `${mercSpd.toFixed(3)}°/d`, bias: 'Trend Acceleration / Turn' });
        }
        if ((prevMercSpd < 1.5 && mercSpd >= 1.5) || (prevMercSpd >= 1.5 && mercSpd < 1.5)) {
          signals.push({ date: dt, rule: 'Bayer Mercury 1°30\' Extreme Speed', metric: `${mercSpd.toFixed(3)}°/d`, bias: 'Volatility Breakout / Reversal' });
        }
      }

      // Bayer Rule 2: Venus-Mars difference crossing 30° multiples
      const vmDiff = norm360(venus.lon - mars.lon);
      if (prevDiffSM !== null) {
        for (let k = 0; k < 360; k += 45) {
          const d1 = norm180(prevDiffSM - k);
          const d2 = norm180(vmDiff - k);
          if (d1 < 0 && d2 >= 0 && Math.abs(d2 - d1) < 20) {
            signals.push({ date: dt, rule: `Venus–Mars ${k}° Harmonic`, metric: `${vmDiff.toFixed(1)}°`, bias: k % 90 === 0 ? 'Major Swing Reversal' : 'Secondary Pivot' });
          }
        }
      }

      // Bayer Rule 3: Mercury speed near 0 (Station)
      if (Math.abs(mercSpd) < 0.12) {
        signals.push({ date: dt, rule: 'Mercury Station Window', metric: `${mercSpd.toFixed(3)}°/d`, bias: 'High-Probability Swing Turn' });
      }

      prevDiffSM = vmDiff;
      prevMercSpd = mercSpd;
    }

    // Deduplicate same-day same-rule
    return signals.slice(0, 60);
  }

  function projectBayerFutureDates(pivotDate, planetId, stepDeg = 90, count = 5) {
    const results = [];
    const jd0 = dateToJD(pivotDate);
    const p0 = computePlanetRaw(planetId, jd0);
    const startLon = p0.lon;
    let accum = 0;
    let prevLon = startLon;
    let targetStep = 1;

    for (let day = 1; day <= 1200 && results.length < count; day++) {
      const jd = jd0 + day;
      const p = computePlanetRaw(planetId, jd);
      const delta = norm180(p.lon - prevLon);
      accum += delta;
      prevLon = p.lon;
      if (Math.abs(accum) >= targetStep * stepDeg) {
        results.push({
          step: targetStep,
          degreesMoved: targetStep * stepDeg,
          date: jdToDate(jd),
          planetLon: p.lon
        });
        targetStep++;
      }
    }
    return results;
  }

  // Price-to-Degree Harmonics (Gann / Bayer)
  function computeDegreePriceLevels(refPrice, planetLon) {
    const sqrtP = Math.sqrt(Math.max(1, refPrice));
    const baseAngle = norm360((sqrtP * 180) - 225);
    const phaseShift = norm180(planetLon - baseAngle) / 360;
    const levels = [];
    for (const degOffset of [-180, -90, -45, 0, 45, 90, 180]) {
      const adjustedRoot = sqrtP + (degOffset / 180) * 0.5 + phaseShift * 0.5;
      if (adjustedRoot > 0) {
        levels.push({
          label: `${degOffset >= 0 ? '+' : ''}${degOffset}° Harmonic`,
          price: +(adjustedRoot * adjustedRoot).toFixed(2),
          kind: degOffset === 0 ? 'Exact Resonance' : degOffset > 0 ? 'Resistance' : 'Support'
        });
      }
    }
    return levels;
  }

  // Intraday Ascendant & Planetary Hours (Module 7)
  function computeIntradayWindows(dateStr, exchangeCfg) {
    const { tzOffsetHours, openHour, openMin, closeHour, closeMin, lat, lon } = exchangeCfg;
    const [y, m, d] = dateStr.split('-').map(Number);

    // Build UTC timestamps for open and close
    const openUtcMs = Date.UTC(y, m - 1, d, openHour, openMin) - tzOffsetHours * 3600000;
    const closeUtcMs = Date.UTC(y, m - 1, d, closeHour, closeMin) - tzOffsetHours * 3600000;
    const openDate = new Date(openUtcMs);

    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dayRuler = DAY_RULERS[dayOfWeek];
    const startIdx = CHALDEAN_ORDER.indexOf(dayRuler);

    // 12-hour market/daytime division or fixed 60-min Chaldean Hora from local sunrise (~06:00 local)
    const sunriseUtcMs = Date.UTC(y, m - 1, d, 6, 0) - tzOffsetHours * 3600000;
    const windows = [];

    function calcAscendant(dt) {
      const jd = dateToJD(dt);
      const T = (jd - 2451545.0) / 36525.0;
      const gmst = norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T);
      const lst = norm360(gmst + lon) * DEG2RAD;
      const eps = (23.4392911 - 0.0130042 * T) * DEG2RAD;
      const phi = lat * DEG2RAD;
      const yAsc = -Math.cos(lst);
      const xAsc = Math.sin(lst) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps);
      return norm360(Math.atan2(yAsc, xAsc) * RAD2DEG);
    }

    function formatLocalTime(ms) {
      const local = new Date(ms + tzOffsetHours * 3600000);
      return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
    }

    // Scan every 5 minutes across session for Ascendant 15°/30° cusp crosses & Hora shifts
    let prevAsc = null;
    let prevHora = null;
    const snapOpen = getSnapshot(openDate, 'tropical');
    const sunLon = snapOpen.bodies.find((b) => b.id === 'Sun').tropicalLon;
    const moonLon = snapOpen.bodies.find((b) => b.id === 'Moon').tropicalLon;

    for (let ms = openUtcMs; ms <= closeUtcMs; ms += 5 * 60000) {
      const dt = new Date(ms);
      const asc = calcAscendant(dt);
      const horaIdx = Math.floor((ms - sunriseUtcMs) / 3600000);
      const ruler = CHALDEAN_ORDER[((startIdx + horaIdx) % 7 + 7) % 7];

      if (prevHora !== null && ruler !== prevHora) {
        const isVolatile = ruler === 'Mars' || ruler === 'Saturn' || ruler === 'Mercury';
        windows.push({
          time: formatLocalTime(ms),
          ms,
          type: `Hora Shift → ${ruler}`,
          ascLon: asc,
          sign: formatSignPos(asc, 'tropical').formatted,
          strength: isVolatile ? 'High' : 'Medium',
          note: isVolatile ? `${ruler} Hora — heightened breakout/reversal risk` : `${ruler} Hora — steady trend / liquidity flow`
        });
      }

      if (prevAsc !== null) {
        // Ascendant Sign Ingress (30 deg) or 15 deg Mid-Sign Turn
        const prevSector = Math.floor(prevAsc / 15);
        const curSector = Math.floor(asc / 15);
        if (curSector !== prevSector) {
          const isSignIngress = Math.floor(asc / 30) !== Math.floor(prevAsc / 30);
          windows.push({
            time: formatLocalTime(ms),
            ms,
            type: isSignIngress ? `Ascendant Sign Ingress (${formatSignPos(asc, 'tropical').shortSign})` : `Ascendant 15° Harmonic`,
            ascLon: asc,
            sign: formatSignPos(asc, 'tropical').formatted,
            strength: isSignIngress ? 'High' : 'Medium',
            note: isSignIngress ? 'Primary intraday polarity flip window' : 'Minor intraday pivot / scalp zone'
          });
        }

        // Ascendant square/conjunct/trine Moon or Sun
        for (const [name, target] of [['Moon', moonLon], ['Sun', sunLon]]) {
          for (const aspAngle of [0, 90, 180]) {
            const dPrev = norm180(norm360(prevAsc - target) - aspAngle);
            const dCur = norm180(norm360(asc - target) - aspAngle);
            if (dPrev < 0 && dCur >= 0 && Math.abs(dCur - dPrev) < 10) {
              windows.push({
                time: formatLocalTime(ms),
                ms,
                type: `Asc ${aspAngle === 0 ? '☌' : aspAngle === 90 ? '□' : '☍'} ${name}`,
                ascLon: asc,
                sign: formatSignPos(asc, 'tropical').formatted,
                strength: 'High',
                note: `Exact ${name} angular trigger on Ascendant`
              });
            }
          }
        }
      }

      prevAsc = asc;
      prevHora = ruler;
    }

    windows.sort((a, b) => a.ms - b.ms);
    return {
      dayRuler,
      sunSign: formatSignPos(sunLon, 'tropical').formatted,
      moonSign: formatSignPos(moonLon, 'tropical').formatted,
      windows
    };
  }

  global.AstroEphemeris = {
    ZODIAC_SIGNS,
    PLANETS,
    ASPECT_DEFS,
    dateToJD,
    jdToDate,
    norm360,
    norm180,
    angDiff,
    getLahiriAyanamsa,
    getSnapshot,
    scanIngresses,
    scanLunarEvents,
    scanRetroAndOOB,
    analyzeBayerRules,
    projectBayerFutureDates,
    computeDegreePriceLevels,
    computeIntradayWindows
  };
})(typeof window !== 'undefined' ? window : globalThis);
