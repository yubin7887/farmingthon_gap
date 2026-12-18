import json
import os
import tempfile
import unittest
from app import APP, classify_clip


class Rules(unittest.TestCase):
    def test_clip_boundaries(self):
        self.assertEqual(classify_clip(.33,.25), "DISTRESS_SCENE")
        self.assertEqual(classify_clip(.30,.28), "UNCERTAIN")
        self.assertEqual(classify_clip(.26,.18), "UNCERTAIN")
        self.assertEqual(classify_clip(.28,.30), "NO_CUE")
        self.assertEqual(classify_clip(.28,.28), "UNCERTAIN")
        self.assertEqual(classify_clip(float('nan'),.30), "UNAVAILABLE")

    def test_openapi(self):
        schema = APP.openapi()
        self.assertEqual(len(schema['paths']), 3)
        self.assertIn('image/png', schema['paths']['/internal/v1/drawing-analysis']['post']['requestBody']['content'])

if __name__ == '__main__':
    unittest.main()
