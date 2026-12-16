#!/usr/bin/env python3
"""Fetch 2y daily OHLC from Yahoo Finance for all preset assets into data/live-presets.json."""

from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))
import server  # noqa: E402


def main() -> None:
    out_dir = ROOT_DIR / "data"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "live-presets.json"

    datasets = {}
    for asset_id, symbol in server.ASSET_TICKERS.items():
        try:
            res = server.fetch_live_ohlc(symbol, period="2y")
            datasets[asset_id] = {
                "symbol": symbol,
                "source": res["source"],
                "rows": res["rows"],
            }
            print(f"Fetched {asset_id} ({symbol}): {len(res['rows'])} bars, latest {res['rows'][-1]['dateStr']} = {res['rows'][-1]['close']}")
        except Exception as exc:
            print(f"Warning: failed {asset_id} ({symbol}): {exc}", file=sys.stderr)

    if not datasets:
        raise SystemExit("No datasets fetched.")

    payload = {
        "updatedAt": dt.datetime.now(tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "datasets": datasets,
    }
    out_file.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {out_file} ({out_file.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
