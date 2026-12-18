"""
Les listes de mots-clés.

Chaque dossier a sa propre liste. Chaque prof a aussi une « liste par défaut » (dossier_id = 0),
recopiée dans ses nouveaux dossiers. Deux mots-clés qui ne diffèrent que par les accents ou les
majuscules sont le même mot-clé (on compare leur forme normalisée, colonne « norm »).

Chaque mot-clé a un poids (1 par défaut, de 1 à MAX_WEIGHT) : son importance dans le score pondéré de l'export.
À la saisie, « robotique*3 » donne le poids 3 au mot « robotique ».
"""
from __future__ import annotations

import re
import sqlite3

from engine.text import normalize

from .database import now

DEFAULT_LIST = 0
MAX_WEIGHT = 100


def parse_terms(raw: str) -> list[str]:
    """Une liste collée : un mot-clé par ligne, ou séparés par « ; » ou « , » (le poids « *3 » reste collé au mot)."""
    return [term.strip() for term in re.split(r"[\n;,]", raw or "") if term.strip()]


def term_and_weight(text: str) -> tuple[str, int]:
    """« robotique*3 » → (« robotique », 3) ; « robotique » → (« robotique », 1)."""
    match = re.fullmatch(r"(.*?)\s*[*×]\s*(\d+)", text.strip())
    if not match or not match.group(1):
        return text.strip(), 1
    return match.group(1), clamp_weight(match.group(2))


def clamp_weight(value) -> int:
    try:
        return max(1, min(MAX_WEIGHT, int(float(value))))
    except (TypeError, ValueError):
        return 1


def normalized_form(term: str) -> str:
    return " ".join(normalize(term).split())


def add_terms(db, owner: str, dossier_id: int, terms: list[str]) -> tuple[list[str], list[str]]:
    """
    Ajoute des mots-clés à une liste (« mot*3 » : avec le poids 3). Retourne (ajoutés, ignorés : vides ou déjà présents).
    Un mot déjà présent écrit avec un poids (« mot*3 ») prend ce nouveau poids.
    """
    added, skipped = [], []
    for text in terms:
        term, weight = term_and_weight(text)
        norm = normalized_form(term)
        if not any(character.isalnum() for character in norm):
            skipped.append(term)
            continue
        try:
            db.execute("INSERT INTO keywords(owner, dossier_id, term, norm, weight, created_by, created_at) VALUES (?,?,?,?,?,?,?)",
                       (owner, dossier_id, term, norm, weight, owner, now()))
            added.append(term)
        except sqlite3.IntegrityError:                # déjà dans la liste
            if term != text.strip():                  # « mot*3 » pour un mot déjà présent : son poids change
                db.execute("UPDATE keywords SET weight=? WHERE owner=? AND dossier_id=? AND norm=?", (weight, owner, dossier_id, norm))
            skipped.append(term)
    return added, skipped


def copy_list(db, owner: str, from_owner: str, from_dossier: int, to_dossier: int) -> int:
    """Recopie une liste dans une autre (les mots déjà présents sont ignorés). Retourne le nombre de mots ajoutés."""
    def size():
        return db.execute("SELECT COUNT(*) FROM keywords WHERE owner=? AND dossier_id=?", (owner, to_dossier)).fetchone()[0]
    before = size()
    db.execute("""INSERT OR IGNORE INTO keywords(owner, dossier_id, term, norm, weight, created_by, created_at)
                  SELECT ?, ?, term, norm, weight, created_by, ? FROM keywords WHERE owner=? AND dossier_id=?""",
               (owner, to_dossier, now(), from_owner, from_dossier))
    return size() - before
