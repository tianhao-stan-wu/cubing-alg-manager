"""Cube notation helpers: check whether a string is a valid algorithm and tidy it up."""

import re

# One move: a face/slice/rotation letter, an optional "w" for wide moves,
# then an optional amount (2, 3) and/or prime mark, in either order.
MOVE_RE = re.compile(r"([RLUDFB]w|[RLUDFBrludfbMESxyz])(\d*)(['’`]?)(\d*)")
# Characters that are allowed between moves but carry no meaning.
IGNORED_RE = re.compile(r"[\s()\[\]{},.*]+")
# A bracketed group followed by a count, e.g. "(R U R' U')2".
REPEAT_RE = re.compile(r"\(([^()]*)\)\s*([2-9])(?![\d'’`])")


def expand_repeats(text):
    """Expand repeated groups: "(R U R' U')2" -> "R U R' U' R U R' U'"."""
    while True:
        new = REPEAT_RE.sub(lambda m: " " + " ".join([m.group(1)] * int(m.group(2))) + " ", text)
        if new == text:
            return text
        text = new
PRIME_CHARS = "'’`"


def tokenize(alg):
    """Return the list of moves in ``alg`` (e.g. ["R", "U'", "R2"]), or None if
    the text contains anything that is not valid move notation."""
    if alg is None:
        return None
    text = IGNORED_RE.sub(" ", expand_repeats(str(alg))).strip()
    if not text:
        return []
    moves = []
    pos = 0
    while pos < len(text):
        if text[pos] == " ":
            pos += 1
            continue
        m = MOVE_RE.match(text, pos)
        if not m or m.end() == pos:
            return None
        letter, n1, prime, n2 = m.groups()
        if n1 and n2:
            return None
        amount = n1 or n2
        if amount and int(amount) not in (1, 2, 3):
            return None
        move = letter + (amount if amount and amount != "1" else "") + ("'" if prime else "")
        moves.append(move)
        pos = m.end()
    return moves


def is_valid(alg):
    moves = tokenize(alg)
    return bool(moves)


def normalize(alg):
    """Canonical spacing: "(R U R')U'" -> "R U R' U'". Returns the input stripped
    if it is not valid notation."""
    moves = tokenize(alg)
    if not moves:
        return (alg or "").strip()
    return " ".join(moves)


def tidy(alg):
    """Clean up spacing but keep the author's grouping brackets and wide-move style."""
    text = (alg or "").replace("’", "'").replace("`", "'")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def looks_like_alg(text, min_moves=3):
    """Heuristic used by the web importer: is this short piece of text an algorithm?"""
    text = (text or "").strip()
    if not text or len(text) > 200:
        return False
    moves = tokenize(text)
    if not moves or len(moves) < min_moves:
        return False
    # Require at least one real face turn, and reject plain words like "Ex" etc.
    face_turns = [m for m in moves if m[0] in "RLUDFBrludfbMES"]
    if len(face_turns) < 2:
        return False
    # Text written without spaces must still look like notation, not a word.
    if " " not in text and len(moves) > 4 and not any(c in text for c in "'2"):
        return False
    return True
