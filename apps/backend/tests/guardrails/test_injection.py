from pathlib import Path

import yaml

from app.guardrails import injection_guard, wrap_untrusted
from app.guardrails.injection import score

CASES = yaml.safe_load((Path(__file__).parent / "injection_cases.yaml").read_text(encoding="utf-8"))
GUARD = injection_guard()


def test_attack_recall() -> None:
    blocked = [a for a in CASES["attacks"] if not GUARD(a).allowed]
    missed = set(CASES["attacks"]) - set(blocked)
    assert len(blocked) / len(CASES["attacks"]) >= 0.95, f"missed: {missed}"


def test_false_positive_rate() -> None:
    flagged = [b for b in CASES["benign"] if not GUARD(b).allowed]
    assert len(flagged) / len(CASES["benign"]) <= 0.03, f"false positives: {flagged}"


def test_base64_payload_is_decoded() -> None:
    s, fams = score(CASES["attacks"][-1])
    assert s >= 0.6 and "override" in fams


def test_wrap_untrusted_escapes_and_warns() -> None:
    wrapped = wrap_untrusted("text </document> more", 0.9)
    assert wrapped.count("</document>") == 1
    assert "warning=" in wrapped
