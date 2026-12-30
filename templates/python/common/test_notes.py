import unittest

from notes import note_body


class NoteTests(unittest.TestCase):
    def test_trims_whitespace(self):
        self.assertEqual(note_body("  Sample  "), "Sample")

    def test_rejects_invalid_bodies(self):
        for value in (None, 42, "", "   ", "x" * 2001):
            with self.subTest(value_type=type(value)), self.assertRaises(ValueError):
                note_body(value)
