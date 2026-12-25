"""Check the saved eUprava answer bank without contacting the practice service."""
import hashlib
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def questions(path):
    bank = json.loads(path.read_text(encoding="utf-8"))
    return [q for a in bank["areas"] for s in a["subcategories"] for q in s["questions"]]


def answer_record(q):
    # eUprava can reorder the choices between requests.
    choices = sorted((c["paId"], c["Text"], c["Text_lat"], c["isCorrect"]) for c in q["Choices"])
    return q["qId"], q["Text"], q["Text_lat"], q["ChoicesReq"], choices


class AnswerBankTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bank = questions(DATA / "all_questions.json")

    def test_saved_key(self):
        # Pin the original 2026-12-13 export (86d2471). Review changes against
        # a new official export before updating this reference.
        records = sorted(answer_record(q) for q in self.bank)
        self.assertEqual(hashlib.sha256(json.dumps(records).encode()).hexdigest(),
                         "b418c812053990e5017f4c80607fea779500e691283a97f8c878e3c764a7b15d")

    def test_question_images(self):
        # Several questions have the same wording but different diagrams.
        images = []
        for q in self.bank:
            self.assertEqual(q["HasImage"], bool(q.get("imageUrl")))
            if q["HasImage"]:
                image = ROOT / q["imageUrl"]
                self.assertEqual(image.stem, f'q_{q["qId"]}')
                images.append((q["qId"], hashlib.sha256(image.read_bytes()).hexdigest()))
        self.assertEqual(hashlib.sha256(json.dumps(sorted(images)).encode()).hexdigest(),
                         "64aa4d0f237d5d706138e1facd891bbef1a6664e10ee6148e18debdb6a8721c4")

    def test_earlier_export(self):
        # This raw file includes a private practice URL and stays out of Git.
        path = DATA / "questions_area1_2.json"
        if not path.exists():
            self.skipTest("Earlier local eUprava export unavailable")
        earlier = questions(path)
        self.assertEqual(len(earlier), 124)
        current = {q["qId"]: answer_record(q) for q in self.bank}
        for q in earlier:
            with self.subTest(qId=q["qId"]):
                self.assertEqual(answer_record(q), current[q["qId"]])

    def test_choices(self):
        ru = json.loads((DATA / "ru_translations.json").read_text(encoding="utf-8"))
        self.assertEqual(len({q["qId"] for q in self.bank}), len(self.bank))
        for q in self.bank:
            with self.subTest(qId=q["qId"]):
                choices = q["Choices"]
                self.assertTrue(all(type(c["isCorrect"]) is bool for c in choices))
                self.assertEqual(sum(c["isCorrect"] for c in choices), q["ChoicesReq"])
                self.assertGreater(q["ChoicesReq"], 0)
                self.assertEqual(len({c["paId"] for c in choices}), len(choices))
                translated = [ru[" ".join(c["Text"].split())].strip().casefold() for c in choices]
                self.assertTrue(all(translated))
                self.assertEqual(len(set(translated)), len(choices))


if __name__ == "__main__":
    unittest.main()
