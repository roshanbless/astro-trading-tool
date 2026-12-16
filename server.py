#!/usr/bin/env python3
"""
AstroQuant Studio Python Backend
Serves the web app on http://localhost:8765 and provides:
  - /api/health         : Dependency and engine status (yfinance, pyswisseph, openpyxl)
  - /api/market-data    : Live OHLC feed via yfinance or Yahoo Finance v8 JSON fallback
  - /api/ephemeris      : High-precision Swiss Ephemeris positions (when pyswisseph is installed)
  - /api/export/excel   : Multi-sheet .xlsx workbook export (openpyxl or built-in OOXML writer)
"""

from __future__ import annotations

import datetime as dt
import html
import io
import json
import math
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
VENV_PYTHON = ROOT_DIR / ".venv" / "bin" / "python"

# Automatically switch to local .venv if yfinance/deps are installed there
if (
    __name__ == "__main__"
    and VENV_PYTHON.exists()
    and Path(sys.prefix).resolve() != (ROOT_DIR / ".venv").resolve()
    and os.environ.get("ASTROQUANT_NO_REEXEC") != "1"
):
    os.execv(str(VENV_PYTHON), [str(VENV_PYTHON), str(Path(__file__).resolve()), *sys.argv[1:]])

ASSET_TICKERS = {
    "NIFTY": "^NSEI",
    "SENSEX": "^BSESN",
    "BANKNIFTY": "^NSEBANK",
    "RELIANCE": "RELIANCE.NS",
    "SP500": "^GSPC",
    "GOLD": "GC=F",
    "CRUDE": "CL=F",
    "BTC": "BTC-USD",
}

SWE_PLANETS = [
    ("Sun", 0),
    ("Moon", 1),
    ("Mercury", 2),
    ("Venus", 3),
    ("Mars", 4),
    ("Jupiter", 5),
    ("Saturn", 6),
    ("Uranus", 7),
    ("Neptune", 8),
    ("Pluto", 9),
    ("Rahu", 11),  # True Node
]


def check_optional_modules() -> dict[str, bool]:
    status = {}
    for mod in ("yfinance", "swisseph", "openpyxl"):
        try:
            __import__(mod)
            status[mod] = True
        except ImportError:
            status[mod] = False
    return status


def _build_ssl_context() -> Any:
    import ssl

    ctx = ssl.create_default_context()
    # On macOS Python, /etc/ssl/cert.pem provides the standard system root CAs
    if os.path.exists("/etc/ssl/cert.pem") and not os.environ.get("SSL_CERT_FILE"):
        ctx.load_verify_locations(cafile="/etc/ssl/cert.pem")
    return ctx


def fetch_live_ohlc(symbol: str, period: str = "2y") -> dict[str, Any]:
    """Fetch daily OHLCV bars via yfinance if available, otherwise Yahoo Finance chart JSON."""
    mods = check_optional_modules()
    if mods["yfinance"]:
        import yfinance as yf  # type: ignore

        df = yf.download(symbol, period=period, interval="1d", progress=False, auto_adjust=False)
        if df is not None and not df.empty:
            rows = []
            prev_close = None
            for idx, row in df.iterrows():
                date_str = idx.strftime("%Y-%m-%d")
                o = float(row["Open"].iloc[0] if hasattr(row["Open"], "iloc") else row["Open"])
                h = float(row["High"].iloc[0] if hasattr(row["High"], "iloc") else row["High"])
                l = float(row["Low"].iloc[0] if hasattr(row["Low"], "iloc") else row["Low"])
                c = float(row["Close"].iloc[0] if hasattr(row["Close"], "iloc") else row["Close"])
                if any(math.isnan(x) for x in (o, h, l, c)):
                    continue
                ret = ((c - prev_close) / prev_close) if prev_close else 0.0
                prev_close = c
                rows.append({
                    "dateStr": date_str,
                    "open": round(o, 2),
                    "high": round(h, 2),
                    "low": round(l, 2),
                    "close": round(c, 2),
                    "ret": ret,
                })
            if rows:
                return {"symbol": symbol, "source": "yfinance", "rows": rows}

    # Stdlib Yahoo Finance Chart API fallback (try query1 then query2)
    range_map = {"1y": "1y", "2y": "2y", "5y": "5y"}
    rng = range_map.get(period, "2y")
    encoded = urllib.parse.quote(symbol, safe="")
    ssl_ctx = _build_ssl_context()
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "application/json,text/plain,*/*",
    }

    payload = None
    last_err: Exception | None = None
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{encoded}?range={rng}&interval=1d"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=12, context=ssl_ctx) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                break
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")
            if exc.code == 403 and "not allowed by policy" in body.lower():
                raise RuntimeError(
                    "Outbound internet is blocked inside the agent sandbox. "
                    "Start the server from your Mac Terminal (`python3 /Users/roshan/astro-trading-tool/server.py`) for live Yahoo Finance access."
                ) from exc
            last_err = exc
        except Exception as exc:
            if "CERTIFICATE_VERIFY_FAILED" in str(exc) and os.environ.get("https_proxy"):
                raise RuntimeError(
                    "Outbound internet is restricted by the sandbox proxy. "
                    "Start the server from your Mac Terminal (`python3 /Users/roshan/astro-trading-tool/server.py`) for live Yahoo Finance access."
                ) from exc
            last_err = exc

    # macOS curl fallback (uses system Keychain TLS & HTTP/2 if Python SSL certs fail)
    if payload is None:
        import subprocess

        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            url = f"https://{host}/v8/finance/chart/{encoded}?range={rng}&interval=1d"
            try:
                proc = subprocess.run(
                    [
                        "curl", "-sS", "-f", "--max-time", "12",
                        "-H", f"User-Agent: {headers['User-Agent']}",
                        "-H", "Accept: application/json",
                        url,
                    ],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if proc.returncode == 0 and proc.stdout.strip().startswith("{"):
                    payload = json.loads(proc.stdout)
                    break
                if proc.stderr or proc.stdout:
                    err_txt = (proc.stderr + " " + proc.stdout).strip()
                    if "not allowed by policy" in err_txt.lower():
                        raise RuntimeError(
                            "Outbound internet is blocked inside the agent sandbox. "
                            "Start the server from your Mac Terminal (`python3 /Users/roshan/astro-trading-tool/server.py`) for live Yahoo Finance access."
                        )
                    last_err = RuntimeError(err_txt[:220])
            except RuntimeError:
                raise
            except Exception as exc:
                last_err = exc

    if payload is None:
        raise RuntimeError(f"Unable to fetch {symbol}: {last_err}")

    result = payload.get("chart", {}).get("result", [])
    if not result:
        raise ValueError(f"No chart data returned for symbol {symbol}")

    res0 = result[0]
    timestamps = res0.get("timestamp", [])
    quote = res0.get("indicators", {}).get("quote", [{}])[0]
    opens = quote.get("open", [])
    highs = quote.get("high", [])
    lows = quote.get("low", [])
    closes = quote.get("close", [])

    rows = []
    prev_close = None
    for i, ts in enumerate(timestamps):
        c = closes[i] if i < len(closes) else None
        if c is None:
            continue
        o = opens[i] if i < len(opens) and opens[i] is not None else c
        h = highs[i] if i < len(highs) and highs[i] is not None else max(o, c)
        l = lows[i] if i < len(lows) and lows[i] is not None else min(o, c)
        date_str = dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%d")
        ret = ((c - prev_close) / prev_close) if prev_close else 0.0
        prev_close = c
        rows.append({
            "dateStr": date_str,
            "open": round(float(o), 2),
            "high": round(float(h), 2),
            "low": round(float(l), 2),
            "close": round(float(c), 2),
            "ret": ret,
        })

    if not rows:
        raise ValueError(f"Empty OHLC rows for {symbol}")
    return {"symbol": symbol, "source": "yahoo-chart-api", "rows": rows}


def compute_swiss_ephemeris(date_str: str, zodiac: str = "tropical") -> dict[str, Any]:
    """Use pyswisseph if installed; otherwise report fallback to built-in Meeus engine."""
    mods = check_optional_modules()
    if not mods["swisseph"]:
        return {"engine": "builtin-meeus", "available": False}

    import swisseph as swe  # type: ignore

    y, m, d = map(int, date_str.split("-"))
    jd = swe.julday(y, m, d, 12.0)
    flags = swe.FLG_SWIEPH | swe.FLG_SPEED
    ayanamsa = 0.0
    if zodiac == "sidereal":
        swe.set_sid_mode(swe.SIDM_LAHIRI)
        flags |= swe.FLG_SIDEREAL
        ayanamsa = swe.get_ayanamsa_ut(jd)

    bodies = []
    for name, pid in SWE_PLANETS:
        res_ecl, _ = swe.calc_ut(jd, pid, flags)
        res_eq, _ = swe.calc_ut(jd, pid, flags | swe.FLG_EQUATORIAL)
        bodies.append({
            "id": name,
            "lon": float(res_ecl[0]),
            "lat": float(res_ecl[1]),
            "speed": float(res_ecl[3]),
            "dec": float(res_eq[1]),
        })

    return {
        "engine": "pyswisseph",
        "available": True,
        "jd": jd,
        "ayanamsa": ayanamsa,
        "bodies": bodies,
    }


def _col_letter(idx: int) -> str:
    res = ""
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        res = chr(65 + rem) + res
    return res


def build_xlsx_bytes(sheets: list[dict[str, Any]]) -> bytes:
    """Create a multi-sheet .xlsx workbook using openpyxl if installed, or pure stdlib OOXML."""
    mods = check_optional_modules()
    if mods["openpyxl"]:
        import openpyxl  # type: ignore

        wb = openpyxl.Workbook()
        # remove default sheet after creating custom ones
        first = True
        for sh in sheets:
            title = str(sh.get("name", "Sheet"))[:31]
            ws = wb.active if first else wb.create_sheet(title=title)
            if first:
                ws.title = title
                first = False
            headers = sh.get("headers", [])
            if headers:
                ws.append(headers)
            for row in sh.get("rows", []):
                ws.append(row)
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    # Pure Python OOXML .xlsx generator (zero dependencies)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        sheet_overrides = []
        workbook_sheets = []
        workbook_rels = []

        for idx, sh in enumerate(sheets, start=1):
            name = html.escape(str(sh.get("name", f"Sheet{idx}"))[:31])
            headers = sh.get("headers", [])
            all_rows = ([headers] if headers else []) + sh.get("rows", [])

            xml_rows = []
            for r_i, row in enumerate(all_rows, start=1):
                cells = []
                for c_i, val in enumerate(row, start=1):
                    ref = f"{_col_letter(c_i)}{r_i}"
                    if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val):
                        cells.append(f'<c r="{ref}"><v>{val}</v></c>')
                    else:
                        txt = html.escape("" if val is None else str(val))
                        cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{txt}</t></is></c>')
                xml_rows.append(f'<row r="{r_i}">{"".join(cells)}</row>')

            ws_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                f'<sheetData>{"".join(xml_rows)}</sheetData>'
                '</worksheet>'
            )
            zf.writestr(f"xl/worksheets/sheet{idx}.xml", ws_xml)
            sheet_overrides.append(
                f'<Override PartName="/xl/worksheets/sheet{idx}.xml" '
                'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            )
            workbook_sheets.append(f'<sheet name="{name}" sheetId="{idx}" r:id="rId{idx}"/>')
            workbook_rels.append(
                f'<Relationship Id="rId{idx}" '
                'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                f'Target="worksheets/sheet{idx}.xml"/>'
            )

        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            f'{"".join(sheet_overrides)}'
            '</Types>'
        )
        root_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="xl/workbook.xml"/>'
            '</Relationships>'
        )
        workbook_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            f'<sheets>{"".join(workbook_sheets)}</sheets>'
            '</workbook>'
        )
        wb_rels_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f'{"".join(workbook_rels)}'
            '</Relationships>'
        )

        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels_xml)

    return buf.getvalue()


class AstroRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def _send_json(self, code: int, payload: Any) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)

        if parsed.path == "/api/health":
            mods = check_optional_modules()
            self._send_json(200, {
                "ok": True,
                "python": sys.version.split()[0],
                "modules": mods,
                "ephemerisEngine": "pyswisseph" if mods["swisseph"] else "builtin-meeus",
                "excelEngine": "openpyxl" if mods["openpyxl"] else "builtin-ooxml",
                "marketFeedEngine": "yfinance" if mods["yfinance"] else "yahoo-chart-api",
            })
            return

        if parsed.path == "/api/market-data":
            asset = (qs.get("asset", ["NIFTY"])[0]).upper()
            custom_symbol = qs.get("symbol", [""])[0].strip()
            period = qs.get("period", ["2y"])[0]
            symbol = custom_symbol or ASSET_TICKERS.get(asset, "^NSEI")
            try:
                data = fetch_live_ohlc(symbol, period)
                self._send_json(200, {"ok": True, **data})
            except Exception as exc:
                self._send_json(502, {"ok": False, "symbol": symbol, "error": str(exc)})
            return

        if parsed.path == "/api/ephemeris":
            date_str = qs.get("date", [dt.date.today().isoformat()])[0]
            zodiac = qs.get("zodiac", ["tropical"])[0]
            try:
                res = compute_swiss_ephemeris(date_str, zodiac)
                self._send_json(200, {"ok": True, **res})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        super().do_GET()

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/export/excel":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length).decode("utf-8"))
                sheets = body.get("sheets", [])
                if not sheets:
                    self._send_json(400, {"ok": False, "error": "No sheets provided"})
                    return
                xlsx_bytes = build_xlsx_bytes(sheets)
                filename = body.get("filename", "astroquant_report.xlsx")
                self.send_response(200)
                self.send_header(
                    "Content-Type",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
                self.send_header("Content-Length", str(len(xlsx_bytes)))
                self.end_headers()
                self.wfile.write(xlsx_bytes)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"ok": False, "error": "Unknown POST endpoint"})


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main() -> None:
    port = int(os.environ.get("PORT", "8765"))
    server = ReusableThreadingHTTPServer(("127.0.0.1", port), AstroRequestHandler)
    print(f"AstroQuant Studio server running at http://127.0.0.1:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AstroQuant Studio server.")
        server.server_close()


if __name__ == "__main__":
    main()
