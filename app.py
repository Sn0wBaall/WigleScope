"""Serve the built WigleScope frontend locally; files stay in the browser."""

from pathlib import Path

from flask import Flask, send_file


DIST = Path(__file__).resolve().parent / "dist"
app = Flask(__name__, static_folder=str(DIST / "assets"), static_url_path="/assets")


@app.get("/")
@app.get("/about")
def index():
    if not (DIST / "index.html").is_file():
        return "Frontend no compilado. Ejecuta npm install y npm run build.", 503
    return send_file(DIST / "index.html")
