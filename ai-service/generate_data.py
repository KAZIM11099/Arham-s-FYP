from pathlib import Path

import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
MAIN_ROWS = 12_000
SHIFTED_ROWS = 6_000
FRAUD_RATE = 0.07
LABEL_NOISE_RATE = 0.01
WEAKENING = 0.25
SHIFTED_HARD_NEGATIVE_MULTIPLIER = 2.0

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

VARIANTS = {
    "ato": (
        ["full_takeover", "quiet_takeover", "subtle"],
        [0.50, 0.30, 0.20],
    ),
    "scam_receiver": (
        ["classic", "new_quiet", "turned_bad"],
        [0.60, 0.25, 0.15],
    ),
    "collusion": (
        ["ring", "quiet_ring", "review_only"],
        [0.60, 0.25, 0.15],
    ),
}


def _labels_and_variants(module, row_count, rng):
    labels = np.zeros(row_count, dtype=np.int8)
    fraud_count = round(row_count * FRAUD_RATE)
    fraud_indices = rng.choice(row_count, size=fraud_count, replace=False)
    labels[fraud_indices] = 1

    variant_names, variant_weights = VARIANTS[module]
    variants = np.full(row_count, "none", dtype=object)
    variants[fraud_indices] = rng.choice(
        variant_names,
        size=fraud_count,
        p=variant_weights,
    )
    return labels, variants, fraud_indices


def _add_label_noise(labels, variants, rng):
    flip_count = round(len(labels) * LABEL_NOISE_RATE)
    positive_flips = flip_count // 2
    negative_flips = flip_count - positive_flips
    positive_indices = np.flatnonzero(labels == 1)
    negative_indices = np.flatnonzero(labels == 0)
    flip_positive = rng.choice(
        positive_indices,
        size=positive_flips,
        replace=False,
    )
    flip_negative = rng.choice(
        negative_indices,
        size=negative_flips,
        replace=False,
    )

    labels[flip_positive] = 0
    variants[flip_positive] = "none"
    labels[flip_negative] = 1
    variants[flip_negative] = "label_noise"


def _weaken(values, normal_value):
    return normal_value + (values - normal_value) * (1.0 - WEAKENING)


def _weaken_probability(probability, normal_probability):
    return normal_probability + (
        probability - normal_probability
    ) * (1.0 - WEAKENING)


def _draw_int_uniform(rng, low, high, size):
    return rng.integers(low, high + 1, size=size)


def _normal_ato(row_count, rng, shifted):
    multiplier = SHIFTED_HARD_NEGATIVE_MULTIPLIER if shifted else 1.0
    new_device_rate = 0.05 * multiplier
    large_amount_rate = 0.06 * multiplier
    failed_login_mean = 0.03 * multiplier

    device_changed = rng.binomial(1, new_device_rate, row_count)
    failed_logins = rng.poisson(failed_login_mean, row_count)
    amount_z = rng.normal(0.0, 1.0, row_count)
    is_new_receiver = rng.binomial(1, 0.40, row_count)

    hard_count = round(row_count * large_amount_rate)
    hard_indices = rng.choice(row_count, size=hard_count, replace=False)
    amount_z[hard_indices] = rng.normal(3.5, 0.8, hard_count)

    return {
        "device_changed": device_changed,
        "failed_logins_24h": failed_logins,
        "amount_z": amount_z,
        "is_new_receiver": is_new_receiver,
    }


def _fraud_ato(variant, size, rng, shifted):
    multiplier = SHIFTED_HARD_NEGATIVE_MULTIPLIER if shifted else 1.0
    normal_device_rate = 0.05 * multiplier
    normal_failed_mean = 0.03 * multiplier
    normal_amount_mean = 3.5 * (0.06 * multiplier)
    normal_receiver_rate = 0.40

    settings = {
        "full_takeover": (0.90, 5.0, 2, 4.0, 1.3, 0.90),
        "quiet_takeover": (1.00, 0.3, 0, 3.5, 1.2, 0.85),
        "subtle": (0.50, 2.0, 0, 2.2, 1.2, 0.70),
    }
    device_rate, failed_mean, failed_extra, amount_mean, amount_std, receiver_rate = settings[
        variant
    ]
    if shifted:
        device_rate = _weaken_probability(device_rate, normal_device_rate)
        amount_mean = _weaken(amount_mean, normal_amount_mean)
        receiver_rate = _weaken_probability(receiver_rate, normal_receiver_rate)

    failed_mean = (
        normal_failed_mean
        + (failed_mean - normal_failed_mean) * (1.0 - WEAKENING)
        if shifted
        else failed_mean
    )
    failed_extra = round(failed_extra * (1.0 - WEAKENING)) if shifted else failed_extra
    return {
        "device_changed": rng.binomial(1, device_rate, size),
        "failed_logins_24h": rng.poisson(failed_mean, size) + failed_extra,
        "amount_z": rng.normal(amount_mean, amount_std, size),
        "is_new_receiver": rng.binomial(1, receiver_rate, size),
    }


def _generate_ato(row_count, rng, shifted):
    labels, variants, fraud_indices = _labels_and_variants("ato", row_count, rng)
    normal_indices = np.flatnonzero(labels == 0)
    columns = {
        name: np.zeros(row_count, dtype=float)
        for name in FEATURES["ato"]
    }
    normal = _normal_ato(len(normal_indices), rng, shifted)
    for name in columns:
        columns[name][normal_indices] = normal[name]

    for variant in VARIANTS["ato"][0]:
        indices = fraud_indices[variants[fraud_indices] == variant]
        samples = _fraud_ato(variant, len(indices), rng, shifted)
        for name in columns:
            columns[name][indices] = samples[name]

    data = pd.DataFrame(columns)
    data["device_changed"] = data["device_changed"].round().clip(0, 1).astype("int64")
    data["failed_logins_24h"] = data["failed_logins_24h"].round().clip(0, 100).astype("int64")
    data["amount_z"] = data["amount_z"].clip(-5.0, 20.0).astype(float)
    data["is_new_receiver"] = data["is_new_receiver"].round().clip(0, 1).astype("int64")
    return _finish_dataset(data, labels, variants, rng, shifted)


def _normal_scam_receiver(row_count, rng, shifted):
    multiplier = SHIFTED_HARD_NEGATIVE_MULTIPLIER if shifted else 1.0
    complaint_mean = 0.04 * multiplier
    new_receiver_rate = 0.15 * multiplier
    large_amount_rate = 0.05 * multiplier

    complaints = rng.poisson(complaint_mean, row_count)

    trust = rng.normal(65, 15, row_count)
    is_new = rng.random(row_count) < new_receiver_rate
    age = rng.integers(30, 701, row_count)
    age[is_new] = rng.integers(0, 31, int(is_new.sum()))

    amount_z = rng.normal(0.0, 1.0, row_count)
    large_count = round(row_count * large_amount_rate)
    large_indices = rng.choice(row_count, size=large_count, replace=False)
    amount_z[large_indices] = rng.normal(3.0, 1.2, large_count)

    return {
        "receiver_complaints": complaints,
        "receiver_trust": trust,
        "receiver_age_days": age,
        "amount_z": amount_z,
    }


def _fraud_scam_receiver(variant, size, rng, shifted):
    settings = {
        "classic": (3, 2, 28, 12, 0, 45, 1.5, 1.0),
        "new_quiet": (1, 1, 42, 12, 0, 20, 2.5, 1.0),
        "turned_bad": (2, 1, 45, 15, 60, 400, 1.0, 1.0),
    }
    complaint_mean, complaint_extra, trust_mean, trust_std, age_low, age_high, amount_mean, amount_std = settings[
        variant
    ]
    complaints = rng.poisson(complaint_mean, size) + complaint_extra
    trust = rng.normal(trust_mean, trust_std, size)
    age = _draw_int_uniform(rng, age_low, age_high, size)
    amount_z = rng.normal(amount_mean, amount_std, size)

    if shifted:
        multiplier = SHIFTED_HARD_NEGATIVE_MULTIPLIER
        new_receiver_rate = 0.15 * multiplier
        normal_age_mean = new_receiver_rate * 15 + (1 - new_receiver_rate) * 365
        normal_complaint_mean = 0.04 * multiplier
        normal_amount_mean = 3.0 * 0.05 * multiplier
        complaints = np.rint(_weaken(complaints, normal_complaint_mean))
        trust = _weaken(trust, 65)
        age = np.rint(_weaken(age.astype(float), normal_age_mean))
        amount_z = _weaken(amount_z, normal_amount_mean)

    return {
        "receiver_complaints": complaints,
        "receiver_trust": trust,
        "receiver_age_days": age,
        "amount_z": amount_z,
    }


def _generate_scam_receiver(row_count, rng, shifted):
    labels, variants, fraud_indices = _labels_and_variants(
        "scam_receiver",
        row_count,
        rng,
    )
    normal_indices = np.flatnonzero(labels == 0)
    columns = {
        name: np.zeros(row_count, dtype=float)
        for name in FEATURES["scam_receiver"]
    }
    normal = _normal_scam_receiver(len(normal_indices), rng, shifted)
    for name in columns:
        columns[name][normal_indices] = normal[name]

    for variant in VARIANTS["scam_receiver"][0]:
        indices = fraud_indices[variants[fraud_indices] == variant]
        samples = _fraud_scam_receiver(variant, len(indices), rng, shifted)
        for name in columns:
            columns[name][indices] = samples[name]

    data = pd.DataFrame(columns)
    data["receiver_complaints"] = data["receiver_complaints"].round().clip(0, 100).astype("int64")
    data["receiver_trust"] = data["receiver_trust"].clip(0, 100).astype(float)
    data["receiver_age_days"] = data["receiver_age_days"].round().clip(0, 10_000).astype("int64")
    data["amount_z"] = data["amount_z"].clip(-5.0, 20.0).astype(float)
    return _finish_dataset(data, labels, variants, rng, shifted)


def _normal_collusion(row_count, rng, shifted):
    multiplier = SHIFTED_HARD_NEGATIVE_MULTIPLIER if shifted else 1.0
    old_friends_rate = 0.06 * multiplier
    both_new_rate = 0.08 * multiplier
    pair_count = rng.poisson(0.8, row_count)
    reciprocal_count = rng.poisson(0.1, row_count)
    old_friends_count = round(row_count * old_friends_rate)
    old_friends = rng.choice(row_count, size=old_friends_count, replace=False)
    pair_count[old_friends] = rng.poisson(5.0, old_friends_count) + 3
    reciprocal_count[old_friends] = 0

    return {
        "pair_txn_count": pair_count,
        "both_accounts_new": rng.binomial(1, both_new_rate, row_count),
        "reciprocal_5star_count": reciprocal_count,
        "receiver_other_senders_count": rng.poisson(4.0, row_count),
    }


def _fraud_collusion(variant, size, rng, shifted):
    settings = {
        "ring": (8.0, 4, 0.85, 3.0, 1, 0.6),
        "quiet_ring": (4.0, 3, 0.60, 1.5, 1, 1.5),
        "review_only": (2.0, 2, 0.50, 2.5, 1, 2.0),
    }
    pair_mean, pair_extra, new_rate, reciprocal_mean, reciprocal_extra, other_mean = settings[
        variant
    ]
    pair_count = rng.poisson(pair_mean, size) + pair_extra
    both_new = rng.binomial(1, new_rate, size)
    reciprocal_count = rng.poisson(reciprocal_mean, size) + reciprocal_extra
    other_senders = rng.poisson(other_mean, size)

    if shifted:
        old_friends_rate = 0.06 * SHIFTED_HARD_NEGATIVE_MULTIPLIER
        normal_pair_mean = 0.8 * (1 - old_friends_rate) + 8.0 * old_friends_rate
        normal_new_rate = 0.08 * SHIFTED_HARD_NEGATIVE_MULTIPLIER
        pair_count = np.rint(_weaken(pair_count, normal_pair_mean))
        both_new_probability = _weaken_probability(new_rate, normal_new_rate)
        both_new = rng.binomial(1, both_new_probability, size)
        reciprocal_count = np.rint(_weaken(reciprocal_count, 0.1))
        other_senders = np.rint(_weaken(other_senders, 4.0))

    return {
        "pair_txn_count": pair_count,
        "both_accounts_new": both_new,
        "reciprocal_5star_count": reciprocal_count,
        "receiver_other_senders_count": other_senders,
    }


def _generate_collusion(row_count, rng, shifted):
    labels, variants, fraud_indices = _labels_and_variants("collusion", row_count, rng)
    normal_indices = np.flatnonzero(labels == 0)
    columns = {
        name: np.zeros(row_count, dtype=float)
        for name in FEATURES["collusion"]
    }
    normal = _normal_collusion(len(normal_indices), rng, shifted)
    for name in columns:
        columns[name][normal_indices] = normal[name]

    for variant in VARIANTS["collusion"][0]:
        indices = fraud_indices[variants[fraud_indices] == variant]
        samples = _fraud_collusion(variant, len(indices), rng, shifted)
        for name in columns:
            columns[name][indices] = samples[name]

    data = pd.DataFrame(columns)
    for name in FEATURES["collusion"]:
        data[name] = data[name].round().clip(0, 100).astype("int64")
    return _finish_dataset(data, labels, variants, rng, shifted)


def _finish_dataset(data, labels, variants, rng, shifted):
    _add_label_noise(labels, variants, rng)
    data["is_fraud"] = labels.astype("int64")
    data["fraud_variant"] = variants
    return data


def _save_and_report(module, data, filename):
    output_path = DATA_DIR / filename
    data.to_csv(output_path, index=False)
    variant_counts = data["fraud_variant"].value_counts().to_dict()
    fraud_rate = data["is_fraud"].mean()
    print(
        f"{filename}: rows={len(data)}, "
        f"fraud_rate={fraud_rate:.3%}, variants={variant_counts}"
    )


def main():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    main_rng = np.random.default_rng(42)
    shifted_rng = np.random.default_rng(99)
    generators = {
        "ato": _generate_ato,
        "scam_receiver": _generate_scam_receiver,
        "collusion": _generate_collusion,
    }

    for module, generator in generators.items():
        main_data = generator(MAIN_ROWS, main_rng, shifted=False)
        _save_and_report(module, main_data, f"{module}_data.csv")

        shifted_data = generator(SHIFTED_ROWS, shifted_rng, shifted=True)
        _save_and_report(module, shifted_data, f"{module}_shifted.csv")


if __name__ == "__main__":
    main()
