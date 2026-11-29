"""Train a model to see the blue phase of Raynaud's on dark skin, and compare it with the app's rule.

The app calls a finger "bluer" when 2 of 3 neighbouring frames change by 6 or more (CIELAB) in the blue direction.
Melanin shrinks the blue change, so in the 10,000-person simulation the rule caught only about a third of the blue
phases on Fitzpatrick type VI skin. This trains XGBoost on per-finger color features from 10,000 simulated people
(tuning seed) and tests it once on 10,000 different people (held-out seed 777001).

Only truly involved fingers are used (the app first decides "involved", which it already does almost perfectly).
Label: that finger really went through a blue phase (true phases of the simulated person).

  node validation/population.mjs --n 10000 --no-save --features data/train.csv
  node validation/population.mjs --n 10000 --seed 777001 --no-save --features data/test.csv
  python analysis/train_blue_model.py data/train.csv data/test.csv     (pip install pandas scikit-learn xgboost)

Simulated people and skin optics, not real patients: this shows what the camera signal can support, not clinical
accuracy. The threshold is chosen on the training people only, so the held-out numbers are an honest check.
"""

from __future__ import annotations

import json
import sys
import time

import numpy as np
import pandas as pd
from sklearn.metrics import f1_score, precision_score, recall_score
from xgboost import XGBClassifier

FEATURES = ["skin", "light_dim", "light_warm", "light_cool", "blue_trio", "cold_dL", "cold_da", "cold_db", "peak", "noise"]
MAX_FALSE_ALARMS = 0.005  # at most 0.5% of non-blue fingers called blue on the training people


def load(path: str) -> pd.DataFrame:
    d = pd.read_csv(path)
    d = d[d.truth == 1].copy()  # involved fingers only
    for name, col in (("dim", "light_dim"), ("warm", "light_warm"), ("cool", "light_cool")):
        d[col] = d.light.str.contains(name).astype(int)
    return d


def scores(y, pred) -> dict:
    neg = (y == 0).sum()
    return {
        "recall": recall_score(y, pred),
        "precision": precision_score(y, pred, zero_division=0),
        "f1": f1_score(y, pred),
        "false_alarm_rate": float(((pred == 1) & (y == 0)).sum() / neg) if neg else 0.0,
    }


def main(train_path: str, test_path: str) -> dict:
    train, test = load(train_path), load(test_path)
    model = XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.9, random_state=0)
    t0 = time.perf_counter()
    model.fit(train[FEATURES], train.truth_blue)
    fit_s = time.perf_counter() - t0
    # threshold: the lowest one that keeps false alarms under MAX_FALSE_ALARMS on the TRAINING people
    p_train = model.predict_proba(train[FEATURES])[:, 1]
    neg = np.sort(p_train[train.truth_blue == 0])
    threshold = float(neg[int(np.ceil((1 - MAX_FALSE_ALARMS) * len(neg))) - 1]) + 1e-9
    pred = (model.predict_proba(test[FEATURES])[:, 1] > threshold).astype(int)
    y, rule = test.truth_blue.to_numpy(), test.blue.to_numpy()
    out = {
        "train_people": int(pd.read_csv(train_path).id.nunique()),
        "test_people": int(pd.read_csv(test_path).id.nunique()),
        "train_fingers": len(train),
        "test_fingers": len(test),
        "threshold": threshold,
        "fit_seconds": round(fit_s, 2),
        "rule": scores(y, rule),
        "model": scores(y, pred),
        "by_skin": {},
    }
    for skin, g in test.groupby("skin"):
        idx = test.index.get_indexer(g.index)
        out["by_skin"][int(skin)] = {
            "blue_fingers": int(g.truth_blue.sum()),
            "rule_recall": float(rule[idx][y[idx] == 1].mean()),
            "model_recall": float(pred[idx][y[idx] == 1].mean()),
        }
    print(json.dumps(out, indent=1))
    return out


if __name__ == "__main__":
    main(*sys.argv[1:3])
