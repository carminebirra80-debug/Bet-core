"""Confronto storico Garmin Bet 5.1. Solo file locali openfootball/football.json."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from itertools import groupby
import json
from pathlib import Path
import sys

import numpy as np
from dixon_shadow import prepare, paired, VARIANTS

TEAM_COUNT = {"de":18, "en":20, "es":20, "it":20, "pt":18}
ALIASES_PT = {"Boavista": "Boavista FC", "GD Estoril": "GD Estoril Praia",
              "Gil Vicente": "Gil Vicente FC", "SL Benfica": "Sport Lisboa e Benfica",
              "Sporting Braga": "Sporting Clube de Braga", "Sporting CP": "Sporting Clube de Portugal"}
MARKETS = ("1X2", "GG", "O25")


def load_year(root, league, year):
    path = root / f"{year}-{str(year+1)[-2:]}" / f"{league}.1.json"
    games = json.loads(path.read_text(encoding="utf-8"))["matches"]
    alias = ALIASES_PT if league == "pt" else {}
    seen, teams, rows = set(), set(), []
    for g in games:
        h, a = [alias.get(g[k], g[k]) for k in ("team1", "team2")]
        day = date.fromisoformat(g["date"])
        if not date(year, 7, 1) <= day < date(year+1, 7, 1):
            raise ValueError(f"Data fuori stagione {path}")
        if (h, a) in seen or h == a:
            raise ValueError(f"Identità duplicata {path}")
        seen.add((h, a))
        teams.update([h, a])
        score = g.get("score", {}).get("ft")
        if not score:
            continue
        if len(score) != 2 or not all(type(v) is int and v >= 0 for v in score):
            raise ValueError(f"FT non valido {path}")
        # Date convenzionali solo per il replay. Si esclude anche il giorno precedente.
        kick = datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc)
        rows.append(dict(league=league, season=year, id=f"{year}|{h}|{a}",
                         home=h, away=a, gh=score[0], ga=score[1], kick=kick.isoformat(),
                         known=(kick + timedelta(days=1)).isoformat()))
    n = TEAM_COUNT[league]
    if len(teams) != n or len(seen) != n*(n-1):
        raise ValueError(f"Calendario incompleto {path}")
    return sorted(rows, key=lambda x:x["kick"]), len(games)-len(rows)


def replay(root, league):
    archive = {y:load_year(root, league, y) for y in range(2021, 2025)}
    counts, records = Counter(), []
    for season in (2023, 2024):
        years = range(season-2, season+1)
        if any(archive[y][1] for y in years):
            counts["incomplete_season"] += len(archive[season][0]) + archive[season][1]
            continue
        history = [row for y in years for row in archive[y][0]]
        for kick, group in groupby(archive[season][0], key=lambda x:x["kick"]):
            cut = datetime.fromisoformat(kick).replace(hour=0)
            models = prepare(history, league, season, cut)
            for g in group:
                p = paired(models, g["home"], g["away"])
                if set(p) != set(VARIANTS):
                    counts["unpaired"] += 1
                    continue
                x, y = g["gh"], g["ga"]
                labels = {"1X2":0 if x>y else 1 if x==y else 2,
                          "GG":int(min(x,y)>0), "O25":int(x+y>=3)}
                records.append((league, season, kick[:10], labels, p))
                counts["paired"] += 1
    return counts, records


def metrics(rows, market, variant):
    y = np.array([row[3][market] for row in rows])
    p = np.array([row[4][variant][market] for row in rows])
    if market == "1X2":
        outcome = p[np.arange(len(y)), y]
        brier = ((p-np.eye(3)[y])**2).sum(axis=1)
        estimate, truth = p.max(axis=1), p.argmax(axis=1)==y
        hits = truth
    else:
        outcome = np.where(y, p, 1-p)
        brier = (p-y)**2
        estimate, truth = p, y
        hits = (p>=.5)==y
    bins = np.minimum((10*estimate).astype(int), 9)
    calibration = {}
    for d in np.unique(bins):
        mask = bins == d
        calibration[int(d)] = [int(mask.sum()), float(estimate[mask].mean()), float(truth[mask].mean())]
    loss = -np.log(np.clip(outcome, 1e-15, 1))
    return loss, dict(logloss=loss.mean(), brier=brier.mean(), hits=int(hits.sum()),
                      calibration=calibration)


def report(rows):
    out = {"n": len(rows)}
    days, group = np.unique([r[2] for r in rows], return_inverse=True)
    rng = np.random.default_rng(51)
    samples = rng.integers(len(days), size=(2000, len(days)))
    size = np.bincount(group)[samples].sum(axis=1)
    for market in MARKETS:
        info = out[market] = {}
        ref = None
        for key in VARIANTS:
            loss, stats = metrics(rows, market, key)
            if ref is None:
                ref = loss
            delta = np.bincount(group, weights=loss-ref)[samples].sum(axis=1)/size
            stats["delta95"] = np.quantile(delta, [.025, .975]).tolist()
            info[key] = stats
    # Fascia esplorativa attorno alla domanda sul GG al 57%, separata per versione.
    for key in VARIANTS:
        p = np.array([r[4][key]["GG"] for r in rows])
        y = np.array([r[3]["GG"] for r in rows])
        mask = (p >= .55) & (p < .60)
        if mask.any():
            denom = np.bincount(group, weights=mask)[samples].sum(axis=1)
            numer = np.bincount(group, weights=mask*y)[samples].sum(axis=1)
            ratios = numer[denom > 0] / denom[denom > 0]
            out["GG"][key]["band55_60"] = dict(n=int(mask.sum()), goals=int(y[mask].sum()),
                mean=p[mask].mean(), freq=y[mask].mean(), interval=np.quantile(ratios, [.025,.975]).tolist())
    return out


if __name__ == "__main__":
    data, excluded = [], {}
    for league in TEAM_COUNT:
        counts, games = replay(Path(sys.argv[1]), league)
        excluded[league] = dict(counts)
        data.extend(games)
    groups = defaultdict(list)
    for r in data:
        for key in ("all", r[0], str(r[1])):
            groups[key].append(r)
    print(json.dumps({"coverage":excluded, "scores":{k:report(v) for k,v in groups.items()}},
                     allow_nan=False, indent=2))
