import unittest
from app import APP, RatedText, RatedDrawing


class Rules(unittest.TestCase):
    def test_openapi(self):
        schema = APP.openapi()
        self.assertIn('/internal/v1/conversation/status', schema['paths'])
        self.assertEqual(len(schema['paths']), 5)
        self.assertIn('image/png', schema['paths']['/internal/v1/drawing-analysis']['post']['requestBody']['content'])

class ModelOutput(unittest.TestCase):
    def test_bounded_integer_scores(self):
        self.assertEqual(RatedDrawing(classification="NO_CUE", score=0).score, 0)
        self.assertEqual(RatedText(speaker="SELF", time="NOW", cue="DISTRESS", score=1).score, 1)
        with self.assertRaises(ValueError):
            RatedDrawing(classification="NO_CUE", score=2)


if __name__ == '__main__':
    unittest.main()
