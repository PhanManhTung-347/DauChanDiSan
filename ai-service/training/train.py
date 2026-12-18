"""Run with .venv/Scripts/python -m training.train from ai-service."""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import FeatureUnion, make_pipeline
from threadpoolctl import threadpool_limits

from app.nlu.text import normalize

HERE = Path(__file__).resolve().parent
OLD = HERE.parents[1] / 'backend' / 'DauChanDiSan.Api' / 'HuanLuyen'
SEED = 41


def classifier():
    features = FeatureUnion([
        ('words', TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)),
        ('characters', TfidfVectorizer(analyzer='char_wb', ngram_range=(3, 5), sublinear_tf=True)),
    ])
    return make_pipeline(features, LogisticRegression(C=6, max_iter=500, random_state=SEED))


def report(truth, prediction, labels):
    # Keep all possible output columns, but average over the actual source classes.
    source = sorted(set(truth))
    return {
        'n': len(truth), 'labels': labels, 'macroLabels': source,
        'macroF1': f1_score(truth, prediction, labels=source, average='macro', zero_division=0),
        'confusion': confusion_matrix(truth, prediction, labels=labels).tolist(),
        'scores': classification_report(truth, prediction, labels=labels, output_dict=True, zero_division=0),
    }


def main():
    old = pd.read_csv(OLD / 'dau_chan_di_san_intents.csv')
    train = pd.concat([old, pd.read_csv(HERE / 'train.tsv', sep='\t')], ignore_index=True)
    legacy_test = pd.read_csv(OLD / 'kiem_tra_doc_lap.csv')
    test = pd.concat([legacy_test, pd.read_csv(HERE / 'test.tsv', sep='\t')], ignore_index=True)
    negative = [normalize(s) for s in (HERE / 'reject_validation.txt').read_text(encoding='utf8').splitlines() if s]
    x, y, groups = train.CauHoi.map(normalize), train.Nhan, train.MaNhom
    xt, yt = test.CauHoi.map(normalize), test.Nhan
    assert not set(x).intersection(xt) and not set(negative).intersection(xt)
    assert not xt.duplicated().any() and not x.duplicated().any()
    labels = sorted(y.unique())
    oof = np.zeros((len(y), len(labels)))
    negatives, folds = [], []
    for fit, valid in StratifiedGroupKFold(5, shuffle=True, random_state=SEED).split(x, y, groups):
        assert not set(groups[fit]).intersection(groups[valid])
        model = classifier().fit(x[fit], y[fit])
        assert list(model.classes_) == labels
        oof[valid] = model.predict_proba(x[valid])
        negatives.append(model.predict_proba(negative))
        folds.append(sorted(groups[valid].unique()))
    pred = np.array(labels)[oof.argmax(axis=1)]
    # Choose a rejection cutoff using only out-of-fold scores and separate negatives.
    neg_score = np.mean(negatives, axis=0).max(axis=1)
    def objective(t):
        return (np.mean((pred == y) & (oof.max(axis=1) >= t)) + np.mean(neg_score < t)) / 2
    threshold = max((n / 100 for n in range(9, 91)), key=objective)
    model = classifier().fit(x, y)
    proba = model.predict_proba(xt)
    predicted = model.classes_[proba.argmax(axis=1)]
    accepted = np.where(proba.max(axis=1) < threshold, 'UNKNOWN', predicted)
    known, four = yt != 'UNKNOWN', yt.isin(old.Nhan)
    scores = {
        'model': 'TF-IDF word 1-2 + char_wb 3-5 / LogisticRegression', 'sklearn': sklearn.__version__,
        'seed': SEED, 'training': y.value_counts().to_dict(), 'groups': groups.nunique(),
        'validationGroups': folds, 'groupedOOF': report(y, pred, labels),
        'rejection': {'threshold': threshold, 'validationNegativeN': len(negative),
                      'balancedCorrect': objective(threshold)},
        'independentClosed': report(yt[known], predicted[known], labels),
        'independentOpen': report(yt, accepted, labels + ['UNKNOWN']),
        'legacy16Correct': int(sum(predicted[:len(legacy_test)] == legacy_test.Nhan)),
        'originalFourExpanded': report(yt[four], predicted[four], labels),
        'originalFourMacroF1': f1_score(yt[four], predicted[four], labels=sorted(old.Nhan.unique()), average='macro'),
    }
    joblib.dump({'classifier': model, 'threshold': threshold}, HERE / 'intent_v2.joblib', compress=3)
    (HERE / 'evaluation.json').write_text(json.dumps(scores, ensure_ascii=False, indent=2), encoding='utf8')
    test.assign(prediction=predicted, confidence=proba.max(axis=1), afterRejection=accepted).to_csv(
        HERE / 'predictions.tsv', sep='\t', index=False, encoding='utf8')
    for key in ['groupedOOF', 'independentClosed', 'independentOpen']:
        print(key, scores[key]['n'], scores[key]['macroF1'])
    print('legacy16Correct', scores['legacy16Correct'], 'originalFourMacroF1', scores['originalFourMacroF1'])
    print('threshold', threshold)


if __name__ == '__main__':
    with threadpool_limits(limits=1):
        main()
