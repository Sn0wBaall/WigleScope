# WigleScope 🔭📡

[Español](#español) · [English](#english)

## Español

![stack](https://img.shields.io/badge/React%2018-Vite%205-6366f1) ![sql.js](https://img.shields.io/badge/sqlite-WASM-3b82f6) ![leaflet](https://img.shields.io/badge/Leaflet-mapa-10b981)

Dashboard **local e interactivo** para tus datos de **WiGLE** (la app de Android que mapea redes WiFi/Bluetooth con GPS). Abre tu base de datos y convierte tus observaciones en un mapa con estadísticas. Los archivos se procesan en el navegador, no se envían a Flask.

### ¿Qué hace?

- **Sube tu data** arrastrando y soltando:
  - Base de datos **SQLite** (`.db` / `.sqlite`) de la app WiGLE — se lee en el navegador con SQLite compilado a WebAssembly (sql.js)
  - Export **CSV** de la app WiGLE o de tu cuenta en wigle.net
  - O carga **datos de ejemplo** para probar al instante
- **Mapa interactivo** (Leaflet) con:
  - Puntos agrupados (clústeres) que se separan al hacer zoom
  - Popup con todos los detalles de cada red: SSID, MAC, seguridad, canal, RSSI, fechas, altitud, precisión
  - 3 bases de mapa: oscuro / calles / satélite
  - Botón "ver en el mapa" desde la tabla
- **Estadísticas y gráficas**: total de redes, SSIDs únicos, split WiFi/Bluetooth, RSSI promedio, rango de fechas, seguridad (WPA/WPA2/WPA3/WEP/abierta), canales más usados, top SSIDs y actividad por día
- **Filtros en vivo**: búsqueda por SSID/MAC y exclusión de SSID separados por comas (nombre exacto o patrones con `*`, como `Totalplay*`), tipo (WiFi/BT/Celular), seguridad, canal y RSSI mínimo (en -95 dBm = "todos", sin límite)
- **Tabla** ordenable y paginada de todas las redes

Los filtros se aplican al pulsar Enter o el botón «Aplicar filtros»; no se recalcula el mapa mientras escribes.

El esquema se **auto-detecta**: funciona con las columnas del export de wigle.net y con las variantes de nombres de tablas SQLite de la app (mac/bssid, lat/latitude, channel/chan, etc.). Los **backups SQLite de la app WiGLE** (tablas `network` + `location`) se **unen automáticamente por BSSID**: los puntos del mapa salen de `location` (un punto por escaneo) y se enriquecen con el SSID, seguridad, canal y tipo que viven en `network` — así los SSIDs aparecen aunque la tabla de coordenadas no los tenga. También se convierten las frecuencias MHz a canal (5785 MHz → canal 157) y se clasifican las torres celulares (LTE/GSM/CDMA) como tipo "Celular".

### Requisitos

- Node.js 18+ y Python 3.9+ (Flask para servir el frontend compilado)

### Arranque

```bash
npm install
npm run dev        # → http://localhost:5173
```

Producción:

```bash
npm run build
npm run preview
```

Para servir la aplicación con Flask en tu equipo:

```bash
npm install
npm run build
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py             # → http://127.0.0.1:5000
```

Después de cambiar el frontend, vuelve a ejecutar `npm run build`. Flask solo sirve los archivos compilados de `dist/`: no recibe tus CSV o bases de datos. Al abrir el panel, las teselas del mapa se descargan de proveedores externos; para evitar esas solicitudes, usa la aplicación sin conexión (el mapa quedará sin fondo).

Tests del pipeline de datos (SQLite + CSV + stats + filtros, con fixtures generados en el momento):

```bash
npm test
python -m unittest discover -s test -p 'test_*.py'
```

### ¿De dónde saco mi data de WiGLE?

1. **App WiGLE (Android)** → exporta tus observaciones desde el menú de la app (genera un CSV) o, si tienes acceso a los datos internos de la app (root/backup), extrae el archivo `.db` SQLite.
2. **wigle.net** → inicia sesión y descarga tu export de observaciones en CSV (columnas `MAC, SSID, AuthMode, FirstSeen, LastSeen, Channel, RSSI, CurrentLatitude, CurrentLongitude, ...`).

Ambos formatos se importan automáticamente.

### Estructura

```
src/
  lib/
    schema.js    # detección de columnas (aliases de WiGLE)
    import.js    # lectura SQLite (sql.js WASM) y CSV (papaparse)
    normalize.js # normalización pura y join network↔location (probable en Node)
    sample.js    # generador de datos de ejemplo
    stats.js     # agregaciones + filtros
    wigle.js     # helpers (fechas, auth, tipos, frecuencias)
    language.jsx # textos en español e inglés
  components/
    UploadZone.jsx
    StatsCards.jsx
    MapView.jsx
    Filters.jsx
    ChartsPanel.jsx
    NetworksTable.jsx
  views/
    Dashboard.jsx
    About.jsx
test/
  run-tests.mjs  # suite del pipeline (sin navegador)
app.py           # servidor Flask
run.py           # inicio del servidor
```

> Nota: bases de datos enormes se truncan a 500,000 filas con coordenadas válidas para no agotar la memoria del navegador (se avisa en la UI).

## English

A **local, interactive dashboard** for your **WiGLE** data (the Android app that maps WiFi and Bluetooth networks with GPS). Open your database to explore observations on a map and view statistics. Files are processed in your browser, not uploaded to Flask.

### What does it do?

- **Import your data** by dragging and dropping:
  - A WiGLE **SQLite** database (`.db` / `.sqlite`), read in the browser with sql.js (SQLite in WebAssembly)
  - A **CSV** export from the WiGLE app or wigle.net
  - Or **sample data** to try it out immediately
- **Interactive map** (Leaflet) with:
  - Clustered points that separate as you zoom in
  - Popups with each network's SSID, MAC, security, channel, RSSI, dates, altitude, and accuracy
  - Three base maps: dark, streets, and satellite
  - A “view on map” button in the table
- **Statistics and charts**: network totals, unique SSIDs, WiFi/Bluetooth counts, average RSSI, date range, security (WPA/WPA2/WPA3/WEP/open), popular channels, top SSIDs, and daily activity
- **Live filters**: SSID/MAC search and exclusion of comma-separated SSIDs (exact names or `*` patterns such as `Totalplay*`), network type (WiFi/BT/cellular), security, channel, and minimum RSSI (-95 dBm means no limit)
- A sortable, paginated **network table**

Filters take effect when you press Enter or select “Apply filters”; typing does not recalculate the map.

The schema is **detected automatically** across wigle.net exports and variations of WiGLE app SQLite column names (`mac`/`bssid`, `lat`/`latitude`, `channel`/`chan`, etc.). WiGLE app **SQLite backups** join the `network` and `location` tables by BSSID: map points come from `location` (one per scan), while SSIDs, security, channels, and types come from `network`. Frequencies in MHz are converted to WiFi channels (5785 MHz → channel 157), and cell towers (LTE/GSM/CDMA) are classified as cellular.

### Requirements

- Node.js 18+ and Python 3.9+ (Flask serves the built frontend)

### Getting started

```bash
npm install
npm run dev        # → http://localhost:5173
```

Production preview:

```bash
npm run build
npm run preview
```

To serve the app locally with Flask:

```bash
npm install
npm run build
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py             # → http://127.0.0.1:5000
```

Run `npm run build` again after changing the frontend. Flask serves the built files in `dist/`; it never receives your CSV or database files. Map tiles come from external providers. If you use the app offline, the map will have no background imagery.

Data pipeline tests (SQLite, CSV, statistics, and filters; fixtures are generated at runtime):

```bash
npm test
python -m unittest discover -s test -p 'test_*.py'
```

### Where can I get WiGLE data?

1. **WiGLE app (Android)** → export observations as CSV from the app menu, or extract its SQLite `.db` file if you have access to an internal backup.
2. **wigle.net** → sign in and download your observations as CSV (columns such as `MAC, SSID, AuthMode, FirstSeen, LastSeen, Channel, RSSI, CurrentLatitude, CurrentLongitude, ...`).

Both formats are imported automatically.

### Project structure

```
src/
  lib/
    schema.js    # WiGLE column detection
    import.js    # SQLite (sql.js WASM) and CSV (papaparse) import
    normalize.js # normalization and network↔location join (testable in Node)
    sample.js    # sample data generator
    stats.js     # statistics and filters
    wigle.js     # dates, security, types, frequencies
    language.jsx # Spanish and English interface text
  components/
    UploadZone.jsx
    StatsCards.jsx
    MapView.jsx
    Filters.jsx
    ChartsPanel.jsx
    NetworksTable.jsx
  views/
    Dashboard.jsx
    About.jsx
test/
  run-tests.mjs  # data pipeline tests (no browser)
app.py           # Flask server
run.py           # server entry point
```

> Note: very large databases are limited to 500,000 rows with valid coordinates per table to avoid exhausting browser memory. The interface shows a warning when data is truncated.
