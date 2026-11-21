---
name: tm-market-values
description: >-
  Updates player market values in public/tm-market-values.json from the
  dcaribou/transfermarkt-datasets GitHub repository (Transfermarkt data).
  Use when asked to refresh/update/sync TM prices, market values, or
  tm-market-values.json from the repo.
---

# Updating TM market values

`public/tm-market-values.json` maps **FPL element id** (string key) to a Transfermarkt price:

```json
"102": { "market_value_eur": 32000000, "market_value_m": 32, "formatted": "€32m", "tm_name": "Yegor Yarmolyuk" }
```

- `market_value_eur` — raw value in EUR (integer), the source of truth.
- `market_value_m` — `Math.round(eur / 1e6)` (round-half-up; used as draft price fallback).
- `formatted` — `€{market_value_m}m` when `>= 1`, otherwise `€{round(eur/1000)}k`.
- `tm_name` — Transfermarkt display name used for matching. **Never change it** when updating prices.

## Data source layout (dcaribou/transfermarkt-datasets)

Data lives in a public DVC remote, not in git. Everything is fetched over HTTP:

1. Read the DVC pointers (branch `master`):
   - `https://raw.githubusercontent.com/dcaribou/transfermarkt-datasets/master/data/raw/transfermarkt-api.dvc`
   - `https://raw.githubusercontent.com/dcaribou/transfermarkt-datasets/master/data/raw/transfermarkt-scraper.dvc`
   Each contains a line `md5: <hash>.dir`.
2. Fetch the directory manifest (JSON array of `{md5, relpath}`):
   `https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/dvc/files/md5/{md5[:2]}/{md5[2:]}.dir`
3. Fetch any listed file the same way (without `.dir` suffix):
   `.../files/md5/{md5[:2]}/{md5[2:]}`

Relevant files (per season, e.g. `2025` = 2025/26):

- `transfermarkt-scraper/{season}/players.json.gz` — JSONL. Fields used: `href` (`/slug/profil/spieler/{player_id}`), `name`, `last_name`, `parent.name` (current club). Note: `current_market_value` is usually `null` here — ignore it.
- `transfermarkt-api/{season}/market_values.json` — JSONL: `{player_id, response.list[]}` where `list` is the value history. Player's current value = entry with **max `x`** (timestamp); its `y` is EUR value, `datum_mw` the date.

Gotchas:
- Send a `User-Agent` header (e.g. `curl/8.0`); plain `urllib` requests get HTTP 403.
- Verify md5 of downloaded files against the manifest when practical.
- Files are big (market_values ≈ 60 MB) — stream/parse line by line.
- **Coverage gaps**: the scraper covers top leagues only. Championship clubs (e.g. Coventry, Hull, Ipswich when not in the PL) are absent from recent seasons — for those players fall back to older seasons, and if still missing **keep the existing value** and report them.

## Matching rules

1. Normalize names before comparing: NFKD, strip combining marks (accents), lowercase, `-` → space, collapse whitespace. TM full name = `{name} {last_name}`.
2. Exact normalized full-name match in the **latest season** players file.
3. Multiple candidates → disambiguate by club: FPL `team` (from `public/fpl-bootstrap-static.json`) via the FPL→TM club alias map in `update_tm_prices.py`. If club filtering leaves 0 or >1 (happens because this league simulates future seasons and FPL club may differ from real TM club), pick the candidate with the **highest current market value**.
4. No match in latest season → try older seasons (players file for the id, that season's market_values for the price), newest first.
5. Still nothing → keep the old entry untouched, list in the "kept" report.

## Output rules (important)

- Recompute `market_value_m` and `formatted` **only for entries whose `market_value_eur` changed**. All other entries must stay byte-identical — minimal diffs, no reformatting.
- Serialize: `json.dump(..., indent=2, ensure_ascii=False)` + trailing `\n`.
- Validate afterwards: same key set, all entries have the 4 fields, JSON imports cleanly (`node -e "import('./public/tm-market-values.json',{with:{type:'json'}})"`).
- `market_value_m` uses round-half-up (`floor(x + 0.5)`), not Python's banker's rounding.

## Usage

```bash
python3 .agents/skills/tm-market-values/update_tm_prices.py
```

The script is self-contained (stdlib only): it downloads the manifests, picks the latest seasons automatically, matches, updates only changed entries, and prints a report of changed/kept players. Review the report before committing.

## Manual overrides

The user may set a price by hand (e.g. "Ryan Giles = €12m"): edit that entry's three fields (`market_value_eur`, `market_value_m`, `formatted`) directly — then **add the FPL id to `overrides.json`** (next to the script) so future update runs never overwrite it:

```json
{ "282": "Ryan Giles — manual override €12m" }
```
