"""Huấn luyện và xuất kết quả đánh giá có thể tái lập."""
from pathlib import Path
import json
import os

import joblib
import pandas as pd
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold, cross_val_predict
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline, FeatureUnion
from sklearn.tree import DecisionTreeClassifier

root = Path(__file__).resolve().parent
train = pd.read_csv(root / "dau_chan_di_san_intents.csv")
holdout = pd.read_csv(root / "kiem_tra_doc_lap.csv")
labels = sorted(train.Nhan.unique())
assert not train.isna().any().any()
assert not set(train.CauHoi.str.strip().str.lower()) & set(holdout.CauHoi.str.strip().str.lower())
assert set(labels) == set(holdout.Nhan)
model = make_pipeline(
    TfidfVectorizer(ngram_range=(1, 2), min_df=2, strip_accents="unicode"),
    DecisionTreeClassifier(criterion="entropy", max_depth=8, min_samples_leaf=2, random_state=42),
)
folds = StratifiedGroupKFold(n_splits=3, shuffle=True, random_state=42)
# Chọn thuật toán bằng các nhóm huấn luyện. Giữ tập kiểm tra riêng cho bước cuối.
linear = make_pipeline(FeatureUnion([
    ("tu", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, strip_accents="unicode")),
    ("ky_tu", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, strip_accents="unicode")),
]), LogisticRegression(C=4, max_iter=1000, random_state=42))
candidates = {"DecisionTree": model, "LogisticRegression": linear}
predictions = {name: cross_val_predict(candidate, train.CauHoi, train.Nhan, groups=train.MaNhom, cv=folds)
               for name, candidate in candidates.items()}
scores = {name: f1_score(train.Nhan, values, average="macro") for name, values in predictions.items()}
winner = max(scores, key=scores.get)
model, cv = candidates[winner], predictions[winner]
print("F1 macro theo nhóm:", scores, "Chọn:", winner)
model.fit(train.CauHoi, train.Nhan)
candidates["DecisionTree"].fit(train.CauHoi, train.Nhan)
joblib.dump(candidates["DecisionTree"], root / "decision_tree_baseline.joblib")
pred = model.predict(holdout.CauHoi)

def metrics(expected, actual):
    return dict(accuracy=accuracy_score(expected, actual), f1_macro=f1_score(expected, actual, average="macro"),
                confusion_matrix=confusion_matrix(expected, actual, labels=labels).tolist(),
                per_class=classification_report(expected, actual, labels=labels, output_dict=True, zero_division=0))

report = dict(selected=winner, candidate_f1=scores, sklearn=sklearn.__version__, labels=labels, train_rows=len(train), groups=train.MaNhom.nunique(),
              holdout_rows=len(holdout), cross_validation=metrics(train.Nhan, cv), holdout=metrics(holdout.Nhan, pred))
(root / "evaluation.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
holdout.assign(DuDoan=pred).to_csv(root / "du_doan_kiem_tra.csv", index=False, encoding="utf-8-sig")
joblib.dump(model, root / "intent_classifier.tmp")
os.replace(root / "intent_classifier.tmp", root / "intent_classifier.joblib")
for stage in ("cross_validation", "holdout"):
    print(stage, "Accuracy", round(report[stage]["accuracy"], 3), "F1 macro", round(report[stage]["f1_macro"], 3))
