import unittest
from pathlib import Path
import re
from unittest.mock import patch

from app import app


class FlaskAppTest(unittest.TestCase):
    def test_serves_built_frontend_and_assets(self):
        client = app.test_client()
        response = client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'<div id="root"></div>', response.data)
        script = re.search(rb'/assets/[^" ]+\.js', response.data).group().decode()
        response.close()
        asset = client.get(script)
        self.assertEqual(asset.status_code, 200)
        asset.close()
        self.assertEqual(client.get("/assets/not-found.js").status_code, 404)
        about = client.get("/about")
        self.assertEqual(about.status_code, 200)
        self.assertIn(b'<div id="root"></div>', about.data)

    def test_missing_build_explains_how_to_recover(self):
        with patch("app.DIST", Path("/nonexistent/wiglescope-build")):
            response = app.test_client().get("/")
        self.assertEqual(response.status_code, 503)
        self.assertIn(b"npm run build", response.data)


if __name__ == "__main__":
    unittest.main()
