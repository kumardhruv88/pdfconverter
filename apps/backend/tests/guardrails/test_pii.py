from app.guardrails import find_pii, mask, pii_guard


def types(text: str) -> list[str]:
    return [f.type for f in find_pii(text)]


def test_email_and_valid_card() -> None:
    assert types("Mail jane.doe@example.com, card 4111 1111 1111 1111") == ["EMAIL", "CREDIT_CARD"]


def test_invalid_card_ignored() -> None:
    assert "CREDIT_CARD" not in types("Order 1234 5678 9012 3456")


def test_iban_checksum() -> None:
    assert types("IBAN GB82 WEST 1234 5698 7654 32") == ["IBAN"]
    assert "IBAN" not in types("IBAN GB00 WEST 1234 5698 7654 32")


def test_indian_ids() -> None:
    assert "IN_PAN" in types("PAN ABCDE1234F")


def test_mask() -> None:
    assert mask("write to a@b.io now") == "write to [EMAIL] now"


def test_guard_blocks_when_configured() -> None:
    assert pii_guard(block=True)("call +91 98765 43210").allowed is False
    assert pii_guard()("call +91 98765 43210").data["masked"] == "call [PHONE]"
