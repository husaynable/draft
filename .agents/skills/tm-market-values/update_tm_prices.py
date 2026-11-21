#!/usr/bin/env python3
"""Update public/tm-market-values.json from dcaribou/transfermarkt-datasets.

Self-contained (stdlib only). See SKILL.md for the data-source layout.
Run from the project root:

    python3 .agents/skills/tm-market-values/update_tm_prices.py
"""
import collections
import gzip
import json
import math
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

REPO_RAW = "https://raw.githubusercontent.com/dcaribou/transfermarkt-datasets/master"
DVC_HTTP = "https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/dvc/files/md5"

ROOT = Path(__file__).resolve().parents[3]
TM_FILE = ROOT / "public" / "tm-market-values.json"
BOOTSTRAP_FILE = ROOT / "public" / "fpl-bootstrap-static.json"
OVERRIDES_FILE = Path(__file__).with_name("overrides.json")

SEASONS_TO_TRY = 3  # latest season + fallbacks for uncovered clubs

# FPL team name -> Transfermarkt club name
TEAM_MAP = {
    "Arsenal": "Arsenal FC", "Aston Villa": "Aston Villa", "Bournemouth": "AFC Bournemouth",
    "Brentford": "Brentford FC", "Brighton": "Brighton & Hove Albion", "Chelsea": "Chelsea FC",
    "Crystal Palace": "Crystal Palace", "Everton": "Everton FC", "Fulham": "Fulham FC",
    "Ipswich": "Ipswich Town", "Ipswich Town": "Ipswich Town", "Leeds": "Leeds United",
    "Leeds United": "Leeds United", "Liverpool": "Liverpool FC", "Man City": "Manchester City",
    "Man Utd": "Manchester United", "Newcastle": "Newcastle United",
    "Nott'm Forest": "Nottingham Forest", "Sunderland": "Sunderland AFC",
    "Spurs": "Tottenham Hotspur", "West Ham": "West Ham United",
    "Wolves": "Wolverhampton Wanderers", "Burnley": "Burnley FC", "Hull": "Hull City",
    "Hull City": "Hull City", "Coventry": "Coventry City", "Coventry City": "Coventry City",
    "Sheffield Utd": "Sheffield United", "Leicester": "Leicester City",
    "Southampton": "Southampton FC", "Middlesbrough": "Middlesbrough FC",
    "Norwich": "Norwich City", "Watford": "Watford FC", "Stoke": "Stoke City",
    "Swansea": "Swansea City", "WBA": "West Bromwich Albion", "West Brom": "West Bromwich Albion",
    "Luton": "Luton Town",
}


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "curl/8.0"})
    return urllib.request.urlopen(req).read()


def dvc_dir_manifest(dvc_file: str) -> list[dict]:
    """Parse a .dvc pointer and fetch its .dir manifest."""
    raw = fetch(f"{REPO_RAW}/{dvc_file}").decode()
    md5 = re.search(r"md5: ([0-9a-f]{32})\.dir", raw).group(1)
    return json.loads(fetch(f"{DVC_HTTP}/{md5[:2]}/{md5[2:]}.dir"))


def fetch_entry(entry: dict) -> bytes:
    md5 = entry["md5"]
    return fetch(f"{DVC_HTTP}/{md5[:2]}/{md5[2:]}")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return " ".join(s.lower().replace("-", " ").split())


def js_round(x: float) -> int:
    return math.floor(x + 0.5)


def load_players(raw_gz: bytes) -> dict[str, dict]:
    players = {}
    with gzip.open(__import__("io").BytesIO(raw_gz), "rt") as f:
        for line in f:
            p = json.loads(line)
            try:
                pid = str(int((p.get("href") or "").rstrip("/").split("/")[-1]))
            except ValueError:
                continue
            players[pid] = {
                "name": f"{p.get('name') or ''} {p.get('last_name') or ''}".strip(),
                "club": (p.get("parent") or {}).get("name"),
            }
    return players


def load_market_values(raw: bytes) -> dict[str, dict]:
    mv = {}
    for line in raw.decode().splitlines():
        if not line.strip():
            continue
        d = json.loads(line)
        pid, lst = d.get("player_id"), (d.get("response") or {}).get("list") or []
        if pid is None or not lst:
            continue
        latest = max(lst, key=lambda e: e.get("x") or 0)
        if latest.get("y"):
            mv[str(pid)] = {"value": latest["y"], "date": latest.get("datum_mw")}
    return mv


def main() -> None:
    scraper = {e["relpath"]: e for e in dvc_dir_manifest("data/raw/transfermarkt-scraper.dvc")}
    api = {e["relpath"]: e for e in dvc_dir_manifest("data/raw/transfermarkt-api.dvc")}
    seasons = sorted(
        (int(s) for s in {r.split("/")[0] for r in scraper} | {r.split("/")[0] for r in api} if s.isdigit()),
        reverse=True,
    )[:SEASONS_TO_TRY]
    print(f"seasons: {seasons}")

    players_by_season, mv_by_season, name_index = {}, {}, {}
    for season in seasons:
        p_key, v_key = f"{season}/players.json.gz", f"{season}/market_values.json"
        players_by_season[season] = load_players(fetch_entry(scraper[p_key])) if p_key in scraper else {}
        mv_by_season[season] = load_market_values(fetch_entry(api[v_key])) if v_key in api else {}
        idx = collections.defaultdict(list)
        for pid, p in players_by_season[season].items():
            idx[norm(p["name"])].append(pid)
        name_index[season] = idx
        print(f"  {season}: {len(players_by_season[season])} players, {len(mv_by_season[season])} valuations")

    current = json.loads(TM_FILE.read_text())
    overrides = set(json.loads(OVERRIDES_FILE.read_text())) if OVERRIDES_FILE.exists() else set()
    boot = json.loads(BOOTSTRAP_FILE.read_text())
    teams = {t["id"]: t["name"] for t in boot["teams"]}
    fpl = {str(e["id"]): e for e in boot["elements"]}
    latest = seasons[0]

    result, changes, kept, skipped = {}, [], [], []
    for fid, entry in current.items():
        old = entry["market_value_eur"]
        if fid in overrides:
            result[fid] = entry
            skipped.append((fid, entry["tm_name"]))
            continue
        n = norm(entry["tm_name"])
        el = fpl.get(fid)
        club = TEAM_MAP.get(teams.get(el["team"], "")) if el else None
        value = None

        cands = list(name_index[latest].get(n, []))
        if len(cands) > 1:
            cf = [c for c in cands if players_by_season[latest][c]["club"] == club]
            if len(cf) == 1:
                cands = cf
            else:
                withmv = [c for c in cands if c in mv_by_season[latest]]
                if withmv:
                    cands = [max(withmv, key=lambda c: mv_by_season[latest][c]["value"])]
        if len(cands) == 1 and cands[0] in mv_by_season[latest]:
            value = mv_by_season[latest][cands[0]]["value"]

        if value is None:  # fallback: older seasons (uncovered leagues, e.g. Championship)
            for season in seasons[1:]:
                for pid in name_index[season].get(n, []):
                    if pid in mv_by_season[season]:
                        value = mv_by_season[season][pid]["value"]
                        break
                if value is not None:
                    break

        if value is None or value == old:
            if value is None:
                kept.append((fid, entry["tm_name"], old))
            result[fid] = entry
            continue

        m = js_round(value / 1_000_000)
        formatted = f"€{m}m" if m >= 1 else f"€{js_round(value / 1000)}k"
        result[fid] = {
            "market_value_eur": value, "market_value_m": m,
            "formatted": formatted, "tm_name": entry["tm_name"],
        }
        changes.append((fid, entry["tm_name"], entry["formatted"], formatted))

    assert set(result) == set(current), "key set changed!"
    with TM_FILE.open("w") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
        f.write("\n")

    print(f"\ntotal={len(result)} changed={len(changes)} kept_no_source={len(kept)} overrides={len(skipped)}")
    for fid, name in skipped:
        print(f"  SKIP    {fid:>4} {name:30s} (manual override)")
    for fid, name, was, now in changes:
        print(f"  CHANGED {fid:>4} {name:30s} {was:>6} -> {now}")
    for fid, name, eur in kept:
        print(f"  KEPT    {fid:>4} {name:30s} (no TM source, stays €{eur / 1e6:g}m)")


if __name__ == "__main__":
    sys.exit(main())
