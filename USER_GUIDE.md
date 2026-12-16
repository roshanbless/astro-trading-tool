# AstroQuant Studio — Complete User Guide

**AstroQuant Studio** is a self-contained Financial Astrology Trading Software workstation built around all 8 modules of your Financial Astrology Mentorship curriculum. It runs completely locally in your browser with real astronomical calculations (geocentric longitudes, declinations, planetary speeds, retrogrades, lunar phases/perigee, Bayer rules, Ascendant/Hora windows, and an in-browser Neural Network backtester).

---

## 1. How to Launch the Software

### Option A: Open Directly in Your Browser
Double-click `/Users/roshan/astro-trading-tool/index.html` to open it in Chrome, Safari, Firefox, or Edge. No internet connection or installation is required.

### Option B: Run via Python Backend Server (Recommended — Enables Live Feed & Excel Export)
```bash
cd /Users/roshan/astro-trading-tool
python3 server.py
```
Then open `http://127.0.0.1:8765` in your browser.

#### Optional Precision & Data Packages
`server.py` works out of the box with zero third-party packages (using Yahoo Finance Chart JSON, built-in Meeus ephemeris, and a built-in `.xlsx` OOXML writer). To unlock `yfinance`, `pyswisseph` (Swiss Ephemeris), and `openpyxl`, install:
```bash
pip3 install -r requirements.txt
```

---

## 2. Global Controls, Live Feed & Exports (Top Bar)

1. **Asset / Index**: Switch between built-in presets for **Nifty 50**, **Sensex**, **Bank Nifty**, **Reliance**, **S&P 500**, **Gold (XAU/USD)**, **Crude Oil (WTI)**, and **Bitcoin (BTC/USD)**.
2. **Nifty 500 Stock (502 Stocks)**: Search any of the 502 Nifty 500 constituents in the top bar or browse by sector in the **Nifty 500 Stock Directory** inside Tab 1. Clicking **Load** automatically sets `<TICKER>.NS`, selects the NSE session, and anchors Gann Square-of-9 & Bayer prices to that stock's LTP (and fetches 2-year Yahoo OHLC automatically when `server.py` is running).
2. **Reference Date**: Choose today's date or any past market turning date to inspect exact planetary geometry.
3. **Zodiac**:
   - **Tropical (Western)**: Standard 0° Aries vernal equinox system (used in George Bayer & Western financial astrology).
   - **Sidereal (Lahiri Vedic)**: Applies the exact Lahiri Ayanamsa (~24.2°), preferred by many Indian Nifty / Bank Nifty traders.
4. **Import Price CSV**: Load your own historical daily prices exported from TradingView or Yahoo Finance (`Date,Open,High,Low,Close` or `Date,Close`).
5. **Live Symbol (Yahoo) + Fetch Live**: Enter any Yahoo ticker (`^NSEI`, `^NSEBANK`, `RELIANCE.NS`, `GC=F`, `CL=F`, `^GSPC`, `BTC-USD`) and click **Fetch Live** to pull real daily OHLC data from the Python backend for Lunar & Neural Net backtesting.
6. **Pine Script**: Generates a ready-to-paste **TradingView Pine Script v5** indicator plotting Double Ingresses, Double Lunar Dates, Retrograde Stations, and Bayer Degree S/R levels.
7. **Excel**: Exports a multi-sheet `.xlsx` workbook (`Ephemeris`, `Ingresses`, `Lunar_DoubleDates`, `Bayer_Signals`, `Intraday_Windows`, `Aspects`) via the Python backend.
8. **PDF**: Opens the print-formatted full-report view so you can save a clean PDF summary.
9. **Theme**: Toggle between Dark terminal mode and Light mode.

---

## 3. Module-by-Module Operating Guide

### Tab 1–2: Live Ephemeris, Sector Bias & Planetary Ingresses (Modules 1 & 2)
- **Live Zodiac Wheel**: Displays all planets (`☉ Sun` through `♇ Pluto` + `☊ Rahu`), retrograde symbols (`℞`), and active aspect lines. Red chords indicate **Hard Aspects** (volatility/turn risk); green chords indicate **Soft Aspects** (smooth trend flow).
- **Planetary Positions Table**: Shows exact degree-minute zodiac positions, daily motion (`°/d`), declination, and mapped market sectors (e.g., Gold/PSU, Banking, IT, Metals, Oil). Click **Export CSV** to save a snapshot.
- **Ingress & Double Ingress Scanner**: Scans the next 30, 90, or 180 days for zodiac sign transitions.
  - Look for **`DOUBLE INGRESS`** badges—two planets changing signs within 48 hours often precede multi-day trend reversals or sharp sector rotation.

### Tab 3: Lunar Cycles & Double Lunar Dates (Module 3)
- **Lunar Overlay Chart**: Plots price action with vertical markers for **New Moon** (solid gold), **Full Moon** (dashed silver), and **Double Lunar Dates** (magenta).
- **Lunar Phase Backtest Statistics**: Compares average daily returns during **Waxing (New → Full)** vs. **Waning (Full → New)** phases on the active dataset.
- **Upcoming Lunar & Double Lunar Table**: Flags when a Quarter/Full/New Moon overlaps within 36 hours of **Lunar Perigee/Apogee** or **Extreme Moon Declination**—these *Double Lunar Dates* are prime swing-reversal windows.

### Tab 4: Declination, Out-of-Bounds & Retrogrades (Module 4)
- **Declination Table**: Tracks each planet's distance north or south of the celestial equator (`±23.44°`). Any planet flagged **`OUT OF BOUNDS (OOB)`** operates outside normal solar limits and tends to produce wider price swings or trend extremes.
- **180-Day Retrograde & Station Scanner**: Lists exact **Station Retrograde (`SR`)** and **Station Direct (`SD`)** dates. Watch ±2 trading days around Mercury, Venus, or Mars stations for major inflection points.

### Tab 5: George Bayer's Rules & Planetary Degrees (Module 5)
- **Future Turn Date Calculator**:
  1. Enter the date of a known major **Swing High or Swing Low** (e.g., a recent Nifty/Gold top or bottom).
  2. Pick a governing planet (`Mars`, `Sun`, `Mercury`, `Venus`, `Jupiter`, or `Saturn`) and a degree step (`45°`, `60°`, `90°`, `120°`, `180°`).
  3. Enter the **Pivot Price** and click **Calculate Turns & Levels** to project future planetary degree turning dates and Square-of-9 **Support/Resistance levels**.
- **Bayer Rules Scanner**: Automatically detects **Mercury Speed Gates** (`0°59'/day` and `1°30'/day`), **Mercury Stations**, and **Venus–Mars 45°/90° harmonics** over the next 90 days.

### Tab 6: Neural Network & Astro-Backtester (Module 6)
- Trains a real 2-layer **Multi-Layer Perceptron (MLP)** in your browser using 12 ephemeris features (Sun/Moon/Mercury/Venus/Mars longitudes, lunar phase, planetary speed, hard/soft aspect scores, retrograde density, and Moon declination).
- Uses a strict **chronological 72% Train / 28% Out-of-Sample Test split** (zero future leakage).
- **How to read the output**:
  - Compare **Strategy Return**, **Win Rate**, and **Profit Factor** against **Buy & Hold**.
  - Check **Astro Feature Importance** to see which planetary inputs mattered most for that asset.
  - Review the **Next 10-Day Forecast** (`BULLISH`, `BEARISH`, `NEUTRAL`) alongside the **AVI** risk score.

### Tab 7: Dedicated Intraday Gann Time-Cycle & Confluence Engine (Module 7)
- Select your **Session Date**, **Exchange / Session** (**NSE Nifty/Bank Nifty/Stocks**, **BSE Sensex/Stocks**, **MCX Commodities**, **NYSE**, **COMEX Gold**, **NYMEX Crude**, or **Crypto 24h**), **Open / Anchor Price**, **Account Capital**, and **Risk % / Trade**.
- **Gann + Astro Timeline & Turn Table**: Combines Gann Session Wheel divisions (`1/8` = `45°`, `90°`, `120°`, `180°`, `270°`, `315°`), Gann numbered minute cycles (`45m`, `90m`, `144m`, `225m`, `315m`), **Chaldean Planetary Horas**, **Ascendant 15°/30° ingresses**, and **Ascendant–Sun/Moon** triggers. Any ±10-minute overlap between Gann and Astro is highlighted as a **`CRITICAL` Confluence Cluster**.
- **Gann Square-of-9 Intraday Levels & Risk Plan**: Computes exact `±22.5°`, `±45°`, `±90°`, `±180°` support/resistance levels alongside position size, stop distance, and `1:1.5` / `1:2.5` R:R targets.
- **Intraday Trading Rule**: Mark the **`High` / `CRITICAL`** timestamps on your 5-minute or 15-minute chart before market open. Wait for price-action confirmation (candle close breaking the turn-window bar high/low or VWAP reclaim) inside a ±10 minute window, and always place the defined stop-loss.

### Tab 8: Planetary Aspects & 60-Day AVI Matrix (Module 8)
- **60-Day AVI Chart**: Plots the daily **Astro Volatility Index (0–100)**. Readings **above 65** highlight high-volatility clusters where tighter position sizing or hedging is prudent.
- **Active Aspects Table**: Lists every active aspect ranked by exactness (`%`), including Declination **Parallels (`∥`)** and **Contra-Parallels (`∦`)**. Exportable via **Export Aspects CSV**.

---

## 4. Risk Management & Best Practices
1. **Confluence First**: Use astrology for *timing windows* and *volatility regimes*; confirm every entry with price action, trend structure, and liquidity levels.
2. **Respect ±1–2 Trading Days**: Daily planetary stations and ingresses often trigger within a 1-to-2 bar orb around the exact timestamp.
3. **Verify on Real Data**: Always import your own historical OHLC CSV for the exact ticker and timeframe you trade before risking capital.
