"""Check dictionary forms against the saved eUprava questions and choices."""
from collections import Counter
import json
from pathlib import Path
import re
import unittest

DATA = Path(__file__).resolve().parents[1] / "data"


class VocabularyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vocab = json.loads((DATA / "vocabulary_all.json").read_text(encoding="utf-8"))
        cls.docs = []
        for area in json.loads((DATA / "all_questions.json").read_text(encoding="utf-8"))["areas"]:
            for sub in area["subcategories"]:
                for q in sub["questions"]:
                    tokens = Counter(token for part in [q, *q["Choices"]]
                                     for token in re.findall(r"[а-яђјљњћџ]+", part["Text"].lower()))
                    cls.docs.append((area["id"], sub["id"], tokens))

    def test_forms_and_topics(self):
        words = self.vocab["words"]
        self.assertEqual(len(words), self.vocab["meta"]["totalWords"])
        self.assertEqual(len(words), len({w.get("legacy_key", w["cyr"]) for w in words}))
        for w in words:
            if "forms" not in w:
                continue
            with self.subTest(word=w["cyr"]):
                forms = set(w["forms"])
                self.assertEqual(len(forms), len(w["forms"]))
                matches = [(a, s, sum(t[f] for f in forms)) for a, s, t in self.docs if forms.intersection(t)]
                self.assertTrue(matches)
                self.assertEqual(sum(n for _, _, n in matches), w["freq_all"])
                self.assertEqual({a for a, _, _ in matches}, set(w["areas_found"]))
                self.assertEqual({s for _, s, _ in matches} | set(w["sub"]), set(w["sub_all"]))
                for script in ("cyr", "lat"):
                    self.assertEqual(w[script + "_stressed"].replace("\u0301", ""), w[script])

    def test_obavlja(self):
        verb, = [w for w in self.vocab["words"] if "обавља" in w.get("forms", [])]
        self.assertIn("обављати", verb["forms"])
        self.assertNotIn("обављање", verb["forms"])
        self.assertEqual(sum(t["обавља"] for _, _, t in self.docs), 26)
        self.assertEqual(sum("обавља" in t for _, _, t in self.docs), 22)
