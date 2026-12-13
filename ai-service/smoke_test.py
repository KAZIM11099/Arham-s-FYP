from pathlib import Path

import joblib
import pandas as pd


ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "models"
FEATURES = {
    "ato": [
        "device_changed",
        "failed_logins_24h",
        "amount_z",
        "is_new_receiver",
    ],
    "scam_receiver": [
        "receiver_complaints",
        "receiver_trust",
        "receiver_age_days",
        "amount_z",
    ],
    "collusion": [
        "pair_txn_count",
        "both_accounts_new",
        "reciprocal_5star_count",
        "receiver_other_senders_count",
    ],
}

SAMPLES = {
    "ato": [
        ("clear normal", [0, 0, 0.1, 0]),
        ("genuine new phone", [1, 0, 0.2, 0]),
        ("genuine large payment", [0, 0, 3.8, 0]),
        ("new receiver only", [0, 0, 0.2, 1]),
        ("subtle takeover", [1, 2, 2.3, 1]),
        ("strong takeover", [1, 7, 5.2, 1]),
    ],
    "scam_receiver": [
        ("established trusted Receiver", [0, 78, 260, 0.1]),
        ("honest disputed Receiver", [1, 58, 180, 0.2]),
        ("new honest Receiver", [0, 65, 5, 0.2]),
        ("turned-bad subtle pattern", [2, 44, 220, 1.3]),
        ("new quiet pattern", [2, 35, 4, 3.0]),
        ("classic scam pattern", [6, 20, 12, 2.0]),
    ],
    "collusion": [
        ("ordinary pair", [1, 0, 0, 5]),
        ("old friends hard negative", [9, 0, 0, 4]),
        ("new pair without repeated activity", [2, 1, 0, 5]),
        ("review-only subtle pattern", [4, 1, 3, 2]),
        ("quiet collusion ring", [7, 1, 2, 1]),
        ("strong collusion ring", [14, 1, 5, 0]),
    ],
}


def main():
    for module, feature_names in FEATURES.items():
        model_path = MODEL_DIR / f"{module}_model.joblib"
        if not model_path.exists():
            raise FileNotFoundError(
                f"Missing {model_path.name}. Run python train.py first."
            )
        model = joblib.load(model_path)
        print(f"\n{module.replace('_', ' ').title()} model")
        for name, values in SAMPLES[module]:
            features = pd.DataFrame([values], columns=feature_names)
            risk = float(model.predict_proba(features)[0, 1])
            print(f"  {name:<34} risk={risk:.3f}")


if __name__ == "__main__":
    main()
