"""Search words of a text. Same rules as the web app's words.ts, and scored on the same golden set."""

import re
import unicodedata

_STOP_TEXT = (
    "a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it "
    "its may more most must no not of on or our shall she should so some such than that the their them then there "
    "these they this those to under was we were what when where which who will with would you your"
)
_STOP = frozenset(_STOP_TEXT.split())
_SUFFIX = re.compile(r"(?:ations?|ing|ed|ly|ies|es|s)$")


def _words(text: str) -> list[str]:
    # Indic vowel signs are combining marks, which \w leaves out: they must not split a word
    return "".join(c if unicodedata.category(c)[0] in "LNM" else " " for c in text.lower()).split()


def _stem(word: str) -> str:
    if len(word) < 5 or not (word.isascii() and word.isalpha()):
        return word
    short = _SUFFIX.sub("", word)
    return short if len(short) >= 3 else word


def terms(text: str) -> list[str]:
    return [_stem(w) for w in _words(text) if w not in _STOP and (len(w) > 1 or w.isdigit())]
