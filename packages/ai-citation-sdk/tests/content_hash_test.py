import json
from pathlib import Path
import unittest
from aiacta import content_hash, is_valid_content_hash


class ContentHashVectorTests(unittest.TestCase):
    def test_shared_d012_vectors(self):
        vec_file = Path(__file__).resolve().parents[3] / "shared" / "test-vectors" / "content-hash.json"
        data = json.loads(vec_file.read_text(encoding="utf-8"))
        for vec in data["vectors"]:
            with self.subTest(name=vec["name"]):
                actual = content_hash(vec["input"])
                self.assertEqual(actual, vec["expected_hash"])
                self.assertTrue(is_valid_content_hash(actual))

    def test_rejects_malformed_hashes(self):
        self.assertFalse(is_valid_content_hash("sha256:abcd"))
        self.assertFalse(is_valid_content_hash("sha256:" + "F" * 64))
