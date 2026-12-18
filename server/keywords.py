"""
Les listes de mots-clés.

Chaque dossier a sa propre liste. Chaque prof a aussi une « liste par défaut » (dossier_id = 0),
recopiée dans ses nouveaux dossiers. Deux mots-clés qui ne diffèrent que par les accents ou les
majuscules sont le même mot-clé (on compare leur forme normalisée, colonne « norm »).

Chaque mot-clé a un poids (1 par défaut) et un maximum (10 par défaut) : dans un document, son score pondéré
est min(poids × nombre de fois lu, maximum). À la saisie, « robotique*3 » donne le poids 3 au mot « robotique »,
et « robotique*3/12 » lui donne aussi le maximum 12.
"""
from __future__ import annotations

import re
import sqlite3

from engine.text import normalize

from .database import now
from .migrations import DEFAULT_WEIGHT_MAX

DEFAULT_LIST = 0
MAX_WEIGHT = 100


def parse_terms(raw: str) -> list[str]:
    """Une liste collée : un mot-clé par ligne, ou séparés par « ; » ou « , » (le poids « *3 » reste collé au mot)."""
    return [term.strip() for term in re.split(r"[\n;,]", raw or "") if term.strip()]


def term_and_weight(text: str) -> tuple[str, int, int]:
    """« robotique*3/12 » → (« robotique », 3, 12) ; « robotique*3 » → (…, 3, 10) ; « robotique » → (…, 1, 10)."""
    match = re.fullmatch(r"(.*?)\s*[*×]\s*(\d+)\s*(?:/\s*(\d+))?", text.strip())
    if not match or not match.group(1):
        return text.strip(), 1, DEFAULT_WEIGHT_MAX
    return match.group(1), clamp_weight(match.group(2)), clamp_weight(match.group(3) or DEFAULT_WEIGHT_MAX, 10000)


def clamp_weight(value, top: int = MAX_WEIGHT) -> int:
    """Un nombre entier entre 1 et top (1 si la valeur n'est pas un nombre)."""
    try:
        return max(1, min(top, int(float(value))))
    except (TypeError, ValueError):
        return 1


def normalized_form(term: str) -> str:
    return " ".join(normalize(term).split())


def add_terms(db, owner: str, dossier_id: int, terms: list[str]) -> tuple[list[str], list[str]]:
    """
    Ajoute des mots-clés à une liste (« mot*3 » : poids 3 ; « mot*3/12 » : et maximum 12).
    Retourne (ajoutés, ignorés : vides ou déjà présents). Un mot déjà présent écrit avec un poids prend ce poids.
    """
    added, skipped = [], []
    for text in terms:
        term, weight, maximum = term_and_weight(text)
        norm = normalized_form(term)
        if not any(character.isalnum() for character in norm):
            skipped.append(term)
            continue
        try:
            db.execute("INSERT INTO keywords(owner, dossier_id, term, norm, weight, weight_max, created_by, created_at) "
                       "VALUES (?,?,?,?,?,?,?,?)", (owner, dossier_id, term, norm, weight, maximum, owner, now()))
            added.append(term)
        except sqlite3.IntegrityError:                # déjà dans la liste
            if term != text.strip():                  # « mot*3 » pour un mot déjà présent : son poids (et son maximum) change
                db.execute("UPDATE keywords SET weight=?, weight_max=? WHERE owner=? AND dossier_id=? AND norm=?",
                           (weight, maximum, owner, dossier_id, norm))
            skipped.append(term)
    return added, skipped


def copy_list(db, owner: str, from_owner: str, from_dossier: int, to_dossier: int) -> int:
    """Recopie une liste dans une autre (les mots déjà présents sont ignorés). Retourne le nombre de mots ajoutés."""
    def size():
        return db.execute("SELECT COUNT(*) FROM keywords WHERE owner=? AND dossier_id=?", (owner, to_dossier)).fetchone()[0]
    before = size()
    db.execute("""INSERT OR IGNORE INTO keywords(owner, dossier_id, term, norm, weight, weight_max, created_by, created_at)
                  SELECT ?, ?, term, norm, weight, weight_max, created_by, ? FROM keywords WHERE owner=? AND dossier_id=?""",
               (owner, to_dossier, now(), from_owner, from_dossier))
    return size() - before
