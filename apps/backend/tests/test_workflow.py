from app.registry import load_registry
from app.workflow import PROMPT, Step, Workflow, validate_workflow

REG = load_registry()


def codes(wf: Workflow, inputs: set[str] | None = None) -> list[str]:
    return [i.code for i in validate_workflow(wf, REG, inputs or {"pdf"})]


def test_valid_chain() -> None:
    wf = Workflow("ok", [Step("ocr"), Step("compress", {"level": "extreme"}), Step("protect", {"password": PROMPT})])
    assert codes(wf) == []


def test_type_mismatch_after_conversion() -> None:
    wf = Workflow("bad", [Step("pdf-to-word"), Step("compress")])  # compress can't take docx
    assert codes(wf) == ["TYPE_MISMATCH"]


def test_office_input_then_pdf_tools() -> None:
    wf = Workflow("ok", [Step("word-to-pdf"), Step("page-numbers")])
    assert codes(wf, {"docx"}) == []


def test_unknown_tool_and_bad_option() -> None:
    wf = Workflow("bad", [Step("teleport"), Step("compress", {"level": "max"})])
    assert codes(wf) == ["UNKNOWN_TOOL", "BAD_OPTION"]


def test_unknown_option_rejected() -> None:
    assert codes(Workflow("bad", [Step("rotate", {"angle": 90, "evil": 1})])) == ["BAD_OPTION"]


def test_missing_required() -> None:
    assert codes(Workflow("bad", [Step("protect")])) == ["BAD_OPTION"]


def test_bool_is_not_integer() -> None:
    assert codes(Workflow("bad", [Step("page-numbers", {"start": True})])) == ["BAD_OPTION"]


def test_empty_and_too_long() -> None:
    assert codes(Workflow("e", [])) == ["EMPTY"]
    assert "TOO_MANY_STEPS" in codes(Workflow("l", [Step("rotate")] * 9))
