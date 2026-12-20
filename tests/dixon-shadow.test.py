"""Verifica di parità e separazione cronologica dei modelli SHADOW."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'analytics'))
from dixon_shadow import shadow
from dixon_replay import report

from datetime import datetime, timedelta, timezone
def example():
    cut = datetime(2026, 12, 1, tzinfo=timezone.utc)
    history = []
    for season in [2024, 2025, 2026]:
        for i in range(12):
            kick = cut-timedelta(days=365*(2026-season)+12*i+2)
            history.append(dict(league="L", season=season, id=f"{season}-{i}",
                                kick=kick.isoformat(), known=(kick+timedelta(hours=3)).isoformat(),
                                home="ABC"[i%3], away="BCA"[i%3],
                                gh=(i//2)%3, ga=i%2))
    return dict(league="L", season=2026, home="A", away="B", cut=cut.isoformat(),
                kick=(cut+timedelta(hours=4)).isoformat(), history=history)


class TestDixon(unittest.TestCase):
    def test_reference(self):
        models = shadow(example())["models"]
        # Calcolo con modelli.py 5.0 originale, solo 12 righe della stagione corrente.
        base = models["5.0"]
        for p, q in zip(base["1X2"]+[base["GG"], base["O25"]],
                        [.3144025025, .4159467480, .2696507495, .2062524360, .1236695400]):
            self.assertAlmostEqual(p, q, places=5)
        self.assertEqual([x["n"] for x in models.values()], [12, 12, 36, 36])
        for item in models.values():
            self.assertAlmostEqual(sum(item["1X2"]), 1)
        self.assertNotEqual(base["GG"], models["5.1A"]["GG"])

    def test_cut(self):
        d = example()
        before = shadow(d)
        for k, known in enumerate([d["cut"], d["kick"]]):
            d["history"].append(dict(d["history"][-1], known=known, gh=30, id=f"late{k}"))
        d["history"].append(dict(d["history"][-1], league="other", known=d["history"][1]["known"]))
        self.assertEqual(before, shadow(d))
        d["cut"] = d["kick"]
        with self.assertRaises(ValueError):
            shadow(d)

    def test_pass(self):
        d = example()
        d["history"] = d["history"][-12:]
        self.assertEqual(shadow(d)["missing"], ["5.1AB", "5.1B"])
        d["history"] = d["history"][-5:]
        self.assertEqual(shadow(d)["status"], "PASS")
        d["history"].append(d["history"][0])
        with self.assertRaises(ValueError):
            shadow(d)

    def test_scores(self):
        p = shadow(example())["models"]
        for v in p.values():
            v.update({"GG": .55, "O25": .75, "1X2": [.2, .5, .3]})
        labels = {"1X2":1, "GG":1, "O25":0}
        out = report([("it", 2024, "2024-12-01", labels, p)])
        self.assertAlmostEqual(out["1X2"]["5.0"]["brier"], .38)
        self.assertAlmostEqual(out["O25"]["5.1B"]["brier"], .5625)
        self.assertEqual(out["GG"]["5.1A"]["band55_60"]["goals"], 1)
        self.assertEqual(out["GG"]["5.1AB"]["delta95"], [0, 0])


if __name__ == "__main__":
    unittest.main()
