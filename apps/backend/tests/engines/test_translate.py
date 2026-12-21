import json
import re
from pathlib import Path

import pytest

from app.engines import EngineError, JobContext
from app.engines.translate import LANGUAGES, LlmTranslate, acceptable, batches, translate_texts
from app.registry import load_registry
from tests.rag.test_rag import FakeLLM


class Translator(FakeLLM):
    """Turns text into upper case, which is easy to recognize. `lose` drops or damages some replies."""

    def __init__(self, lose: str = "") -> None:
        super().__init__("")
        self.lose = lose
        self.calls = 0

    def chat(self, messages, *, json_mode=False, temperature=0.1):  # type: ignore[no-untyped-def]
        self.calls += 1
        data = json.loads(messages[1]["content"])
        if self.lose == "in lists" and len(data) > 1:
            return "sorry, here is your translation"
        if self.lose == "numbers":
            return json.dumps({k: re.sub(r"\d", "7", v.upper()) for k, v in data.items()})
        return json.dumps({k: v.upper() for k, v in data.items()})


def test_languages_match_the_registry() -> None:
    tool = load_registry().get("translate")
    assert tool and set(tool.options["properties"]["target"]["enum"]) == set(LANGUAGES)


def test_repeated_text_is_translated_once() -> None:
    llm = Translator()
    assert translate_texts(["hello", "footer", "footer"], "de", llm) == ["HELLO", "FOOTER", "FOOTER"]
    assert llm.calls == 1


def test_a_broken_list_is_retried_one_by_one() -> None:
    assert translate_texts(["one", "two"], "de", Translator("in lists")) == ["ONE", "TWO"]


def test_changed_numbers_are_refused() -> None:
    assert translate_texts(["rent is 900 euros", "hello"], "de", Translator("numbers")) == [None, "HELLO"]
    assert acceptable("900 euros", "९०० यूरो", "prompt")
    assert not acceptable("hi", "x" * 500, "prompt")
    assert not acceptable("hi", ["x"], "prompt")


def test_batches_are_bounded() -> None:
    assert [len(b) for b in batches(["x"] * 30)] == [12, 12, 6]
    assert batches(["x" * 2000, "y"]) == [[0], [1]]


def sample(path: Path, rotate: int = 0) -> None:
    import fitz

    with fitz.open() as doc:
        page = doc.new_page(width=400, height=300)
        page.draw_rect(fitz.Rect(40, 120, 360, 200), color=(1, 0, 0))
        page.insert_text((50, 60), "Lease contract", fontsize=20)
        page.insert_textbox(fitz.Rect(50, 130, 350, 190), "The monthly rent is 900 euros.", fontsize=11)
        page.insert_text((50, 260), "12345", fontsize=11)
        if not rotate:
            doc.save(path)
            return
        with fitz.open() as turned:  # stored sideways and shown upright, like many scanners do
            side = turned.new_page(width=300, height=400)
            side.show_pdf_page(side.rect, doc, 0, rotate=rotate)
            side.set_rotation(rotate)
            turned.save(path)


@pytest.mark.parametrize("rotate", [0, 90])
def test_translates_in_place(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, rotate: int) -> None:
    fitz = pytest.importorskip("fitz")
    pytest.importorskip("pypdfium2")
    sample(tmp_path / "in.pdf", rotate)
    with fitz.open(tmp_path / "in.pdf") as doc:
        size = doc[0].rect
    engine = LlmTranslate()
    monkeypatch.setattr(engine, "client", Translator)
    [out] = engine.run(JobContext("j", tmp_path), [tmp_path / "in.pdf"], {"target": "de"})
    assert out.name == "in_de.pdf"
    with fitz.open(out) as doc:
        text = doc[0].get_text()
        assert "LEASE CONTRACT" in text and "THE MONTHLY RENT IS 900 EUROS." in " ".join(text.split())
        assert "Lease" not in text and "12345" in text
        assert len(doc[0].get_drawings()) == 1 and doc[0].rect == size


def test_writes_other_scripts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fitz = pytest.importorskip("fitz")
    pytest.importorskip("pypdfium2")
    sample(tmp_path / "in.pdf")
    engine = LlmTranslate()
    monkeypatch.setattr(
        engine, "client", lambda: FakeLLM(json.dumps({"0": "किराया अनुबंध", "1": "मासिक किराया 900 यूरो है।"}))
    )
    [out] = engine.run(JobContext("j", tmp_path), [tmp_path / "in.pdf"], {"target": "hi"})
    with fitz.open(out) as doc:
        assert "900" in doc[0].get_text()
        assert any("Devanagari" in font[3] for font in doc[0].get_fonts())


def test_a_mostly_failed_translation_gives_no_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    pytest.importorskip("fitz")
    pytest.importorskip("pypdfium2")
    sample(tmp_path / "in.pdf")
    engine = LlmTranslate()
    monkeypatch.setattr(engine, "client", lambda: FakeLLM("no"))
    with pytest.raises(EngineError) as e:
        engine.run(JobContext("j", tmp_path), [tmp_path / "in.pdf"], {"target": "de"})
    assert e.value.code == "TRANSLATION_FAILED"
