import { lazy, Suspense, useState, useCallback, useRef, useEffect } from 'react';
import { Wifi, Upload, RefreshCw, Loader2 } from 'lucide-react';
import UploadZone from './components/UploadZone.jsx';
import { LanguageContext, translate } from './lib/language.jsx';
import About from './views/About.jsx';

const Dashboard = lazy(() => import('./views/Dashboard.jsx'));

export default function App() {
  const [about, setAbout] = useState(() => window.location.pathname === '/about');
  const mainRef = useRef(null);
  const firstRoute = useRef(true);
  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem('wiglescope-language');
      if (saved === 'es' || saved === 'en') return saved;
    } catch { /* Storage may be unavailable; use browser language. */ }
    return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
  });
  const t = (text) => translate(language, text);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `WigleScope — ${t(about ? 'Acerca de' : 'Análisis de redes')}`;
  }, [language, about]);
  useEffect(() => {
    const onPopState = () => setAbout(window.location.pathname === '/about');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => {
    if (firstRoute.current) { firstRoute.current = false; return; }
    window.scrollTo(0, 0);
    mainRef.current?.focus();
  }, [about]);
  const navigate = (event, path) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    setAbout(path === '/about');
  };
  const changeLanguage = (value) => {
    setLanguage(value);
    try { localStorage.setItem('wiglescope-language', value); } catch { /* Continue without persistence. */ }
  };
  const [data, setData] = useState(null); // {kind, table, totalRows, truncated, skipped, networks, error?}
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const fileInput = useRef(null);
  const changeButton = useRef(null);
  const replacing = useRef(false);
  const datasetId = useRef(0);

  useEffect(() => {
    if (!loading && replacing.current) {
      replacing.current = false;
      changeButton.current?.focus();
    }
  }, [loading]);

  const handleImport = useCallback(async (file) => {
    setLoading(true);
    setProgress(null);
    setError(null);
    try {
      const result = await new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./lib/import-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          if (data.progress != null) {
            setProgress(data.progress);
            return;
          }
          worker.terminate();
          if (data.error) reject(new Error(data.error));
          else resolve(data.result);
        };
        worker.onerror = (event) => {
          worker.terminate();
          reject(new Error(event.message || 'No se pudo leer el archivo.'));
        };
        worker.postMessage(file);
      });
      datasetId.current += 1;
      setData(result);
    } catch (e) {
      console.error(e);
      setError(e.message || 'No se pudo leer el archivo.');
    } finally {
      setProgress(null);
      setLoading(false);
    }
  }, []);

  const handleSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { importSample } = await import('./lib/sample.js');
      const result = await importSample();
      datasetId.current += 1;
      setData(result);
    } catch (e) {
      setError(e.message || 'Error al generar datos de ejemplo.');
    } finally {
      setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    if (!window.confirm(t('¿Quitar los datos actuales? Tendrás que volver a importar el archivo.'))) return;
    setData(null);
    setError(null);
  }, [language]);

  return (
    <LanguageContext.Provider value={language}>
    <div className="app-shell min-h-screen flex flex-col" inert={data && loading ? '' : undefined}>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[1300] focus:bg-dark-700 focus:p-3 focus:text-white">{t('Ir al contenido')}</a>
      <header className="sticky top-0 z-[1200] border-b border-dark-500 bg-dark-800/95 backdrop-blur">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-8 min-h-16 py-2 flex flex-wrap items-center gap-3">
          <a href="/" onClick={(e) => navigate(e, '/')} aria-label={t('Ir al inicio')} className="w-9 h-9 rounded-md bg-accent/15 border border-accent/40 flex items-center justify-center">
            <Wifi size={17} className="text-accent-light" aria-hidden="true" />
          </a>
          <div className="flex flex-col leading-tight">
            <h1 className="font-bold text-white text-base tracking-tight">WigleScope</h1>
            <span className="text-[10px] text-gray-400 font-mono uppercase tracking-[0.13em]">{t('Análisis de redes')}</span>
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 min-w-0">
            <span className="hidden md:inline-flex items-center gap-2 text-[11px] font-mono text-gray-300 uppercase tracking-wider mr-3">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" /> {t('Procesamiento local')}
            </span>
            <a href={about ? '/' : '/about'} onClick={(e) => navigate(e, about ? '/' : '/about')} className="btn-ghost text-sm whitespace-nowrap">
              {t(about ? 'Volver al panel' : 'Acerca de')}
            </a>
            <label className="sr-only" htmlFor="language">{t('Idioma')}</label>
            <select id="language" value={language} onChange={(e) => changeLanguage(e.target.value)} className="text-sm">
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
            {data && !about && (
              <>
                <button ref={changeButton} onClick={() => fileInput.current?.click()} disabled={loading} className="btn-primary text-sm flex items-center gap-2">
                  <Upload size={15} aria-hidden="true" /> {t('Cambiar archivo')}
                </button>
                <input ref={fileInput} type="file" accept=".db,.sqlite,.sqlite3,.csv,application/x-sqlite3,text/csv" className="sr-only" tabIndex={-1} aria-label={t('Cambiar archivo')} onChange={(e) => { if (e.target.files?.[0]) { replacing.current = true; handleImport(e.target.files[0]); } e.target.value = ''; }} />
                <button onClick={reset} disabled={loading} aria-label={t('Quitar datos')} title={t('Quitar datos')} className="btn-ghost p-2">
                  <RefreshCw size={14} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="contenido" ref={mainRef} tabIndex={-1} className="flex-1 scroll-mt-24 focus:outline-none">
        {about && <About />}
        <div hidden={about}>
        {data && error && <p role="alert" className="max-w-[1600px] mx-auto px-5 pt-4 text-red-300">{t('No se pudo cambiar el archivo:')} {t(error)} {t('Comprueba el formato e inténtalo de nuevo.')}</p>}
        {data ? (
          <>
            <Suspense fallback={
             <div role="status" className="max-w-4xl mx-auto px-4 sm:px-8 py-12">
               <div className="card flex items-center gap-4">
                 <Loader2 size={28} className="shrink-0 text-accent-light motion-safe:animate-spin" aria-hidden="true" />
                 <div>
                    <p className="font-semibold text-white">{t('Preparando el panel…')}</p>
                    <p className="text-sm text-gray-300 mt-1">{t('Cargando el mapa y las estadísticas. Puede tardar unos segundos.')}</p>
                 </div>
               </div>
             </div>
           }>
              <Dashboard key={datasetId.current} data={data} />
            </Suspense>
          </>
        ) : (
          <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 sm:py-20">
            <UploadZone
              onFile={handleImport}
              onSample={handleSample}
              loading={loading}
              progress={progress}
              error={error}
            />
          </div>
        )}
        </div>
      </main>

      <footer className="border-t border-dark-500 py-4 px-4 sm:px-8 text-xs text-gray-400">
        <div className="max-w-[1600px] mx-auto flex flex-wrap justify-between gap-2">
          <span className="font-mono uppercase tracking-wider">{t('WigleScope / Análisis local')}</span>
          <span>{t('Archivos procesados en tu navegador · datos de WiGLE.net')}</span>
        </div>
        <div className="max-w-[1600px] mx-auto mt-3">
          <a href="https://github.com/Sn0wBaall" target="_blank" rel="noopener noreferrer" aria-label={t('GitHub de Sn0wBaall (abre en una pestaña nueva)')} className="inline-flex items-center gap-2 text-accent-light hover:text-white">
            <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8" />
            </svg> GitHub
          </a>
        </div>
      </footer>
    </div>
    <div role="status" aria-live="polite">
      {data && loading && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-dark-900/95 px-4 py-8">
          <div className="card w-full max-w-md flex flex-col items-center gap-4 text-center">
            <Loader2 size={40} className="text-accent-light motion-safe:animate-spin" aria-hidden="true" />
            <p className="text-lg font-semibold text-white">{t('Leyendo el nuevo archivo…')}</p>
            <p className="text-sm text-gray-300">{t('Los datos anteriores se conservan hasta que termine la lectura.')}</p>
            <div className="w-full flex items-center justify-between gap-3 text-xs text-gray-300">
              <span>{t('Progreso de lectura')}</span>
              {progress != null && <span className="font-mono tabular-nums text-accent-light">{progress}%</span>}
            </div>
            <progress aria-label={t('Progreso de lectura')} value={progress ?? undefined} max="100" className="processing-progress w-full" />
          </div>
        </div>
      )}
    </div>
    </LanguageContext.Provider>
  );
}
