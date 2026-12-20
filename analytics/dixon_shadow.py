"""Garmin Bet 5.1 SHADOW. Solo confronto, senza persistenza o selezioni."""
import json
import sys
from datetime import datetime

import numpy as np
from scipy.optimize import minimize
from scipy.stats import poisson

# (numero di stagioni precedenti, giorni di dimezzamento)
VARIANTS = {"5.0": (0, 180), "5.1A": (0, 90), "5.1B": (2, 180), "5.1AB": (2, 90)}


def stamp(value):
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        raise ValueError("Manca il fuso orario")
    return dt


def fit(rows, cut, half_life):
    """Stessa funzione obiettivo della 5.0, con gradiente analitico per il replay."""
    teams = sorted({r[key] for r in rows for key in ("home", "away")})
    index = {t: i for i, t in enumerate(teams)}
    n = len(index)
    if not n:
        return None
    i, j = (np.array([index[r[k]] for r in rows]) for k in ("home", "away"))
    x, y = (np.array([r[k] for r in rows], float) for k in ("gh", "ga"))
    if any(not np.all(np.isfinite(z) & (z >= 0) & (z % 1 == 0)) for z in (x, y)):
        raise ValueError("Punteggio non valido")
    if np.any(i == j) or not all(teams):
        raise ValueError("Identità non valida")
    if np.bincount(np.r_[i, j]).min() < 5:
        return None
    age = np.array([(cut-stamp(r["kick"])).total_seconds()/86400 for r in rows])
    w = np.exp2(-age / half_life)
    zero = (x == 0) & (y == 0)
    away = (x == 0) & (y == 1)
    home = (x == 1) & (y == 0)
    draw = (x == 1) & (y == 1)

    def objective(p):
        att, defence = p[:n], p[n:2*n]
        base, advantage, rho = p[-3:]
        u = base + advantage + att[i] + defence[j]
        v = base + att[j] + defence[i]
        l, m = np.exp(u), np.exp(v)
        both = -l*m*zero
        du, dv = both + l*away, both + m*home
        dr = du + m*home - draw
        tau = 1 + rho*dr
        safe = tau.clip(1e-10)
        penalty = 2*np.sum(p[:2*n]**2) + 10*rho**2
        loss = w @ (l-x*u+m-y*v-np.log(safe)) + penalty
        factor = (tau > 1e-10) * w / safe
        gu = w*(l-x) - factor*rho*du
        gv = w*(m-y) - factor*rho*dv
        g = np.empty_like(p)
        g[:n] = np.bincount(i, gu, n) + np.bincount(j, gv, n) + 4*att
        g[n:2*n] = np.bincount(i, gv, n) + np.bincount(j, gu, n) + 4*defence
        g[-3:] = gu.sum()+gv.sum(), gu.sum(), 20*rho-factor @ dr
        return loss, g

    opt = minimize(objective, np.zeros(2*n+3), jac=True, method="L-BFGS-B",
                   bounds=[(-1, 1)]*(2*n+1)+[(-.5, .5), (-.15, .15)])
    if not opt.success:
        raise ValueError("Stima non convergente")
    p = opt.x

    def predict(h, a):
        if h == a:
            raise ValueError("Squadre identiche")
        if h not in index or a not in index:
            return None
        u, v = index[h], index[a]
        l = np.exp(p[-3]+p[-2]+p[u]+p[n+v])
        m = np.exp(p[-3]+p[v]+p[n+u])
        rho = p[-1]
        k = np.arange(int(poisson.ppf(1-1e-11, max(l, m)))+1)
        grid = np.outer(poisson.pmf(k, l), poisson.pmf(k, m))
        grid[:2, :2] *= [[1-l*m*rho, 1+l*rho], [1+m*rho, 1-rho]]
        if grid.min() < 0:
            return None
        grid /= grid.sum()
        return {"1X2": [np.tril(grid, -1).sum(), grid.trace(), np.triu(grid, 1).sum()],
                "GG": grid[1:, 1:].sum(), "O25": grid[np.add.outer(k, k) > 2].sum(),
                "mu": [l, m], "rho": rho, "n": len(rows)}
    return predict


def prepare(history, league, season, cut):
    """Un solo campionato. season è l'anno di inizio, known la disponibilità del risultato."""
    recent, extended, seen = [], [], set()
    for r in history:
        if r["league"] != league or not season-2 <= r["season"] <= season:
            continue
        known = stamp(r["known"])
        if known >= cut:
            continue
        if stamp(r["kick"]) >= known or not r["id"] or r["id"] in seen:
            raise ValueError("Data o identificativo non valido")
        seen.add(r["id"])
        extended.append(r)
        if r["season"] == season:
            recent.append(r)
    full = {r["season"] for r in extended} == {season, season-1, season-2}
    return {name: fit(extended if past else recent, cut, days)
            for name, (past, days) in VARIANTS.items() if not past or full}


def paired(models, home, away):
    result = {k: model(home, away) if model else None for k, model in models.items()}
    if not result.get("5.0") or not result.get("5.1A"):
        return {}
    if not result.get("5.1B") or not result.get("5.1AB"):
        return {k: result[k] for k in ("5.0", "5.1A")}
    return result


def shadow(data):
    cut = stamp(data["cut"])
    if cut >= stamp(data["kick"]):
        raise ValueError("Serve un blocco prepartita")
    models = prepare(data["history"], data["league"], data["season"], cut)
    values = paired(models, data["home"], data["away"])
    return {"status": "SHADOW" if values else "PASS", "cut": data["cut"],
            "models": values, "missing": sorted(set(VARIANTS)-set(values))}


if __name__ == "__main__":
    print(json.dumps(shadow(json.load(sys.stdin)), allow_nan=False, indent=2))
