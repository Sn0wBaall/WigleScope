import { useCallback, useState } from 'react';
import { UploadCloud, Database, Loader2, AlertTriangle } from 'lucide-react';
import { useLanguage } from '../lib/language.jsx';

export default function UploadZone({ onFile, onSample, loading, progress, error }) {
  const t = useLanguage();
  const [dragOver, setDragOver] = useState(false);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) onFile(f);
    },
    [onFile]
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-16 items-center">
      <div>
        <p className="eyebrow mb-5">{t('WiGLE / Espacio de análisis')}</p>
        <h2 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.12] text-white max-w-xl">
          {t('Tus redes, bajo una nueva perspectiva.')}
        </h2>
        <p className="text-gray-300 mt-6 max-w-[60ch] leading-relaxed">
          {t('Explora tus observaciones WiGLE en un mapa, detecta patrones y filtra los registros de WiFi, Bluetooth y redes celulares en un solo lugar.')}
        </p>
        <div className="mt-9 grid grid-cols-2 gap-4 max-w-lg border-t border-dark-500 pt-6">
          <div>
            <p className="eyebrow mb-2">{t('01 / Entrada')}</p>
            <p className="text-sm text-gray-200">{t('Archivos SQLite y CSV')}</p>
          </div>
          <div>
            <p className="eyebrow mb-2">{t('02 / Exploración')}</p>
            <p className="text-sm text-gray-200">{t('Mapa, filtros y estadísticas')}</p>
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 mb-3 font-mono text-[11px] uppercase tracking-wider text-gray-300">
          <span>{t('Iniciar análisis')}</span>
          <span className="text-emerald-300">{t('Procesamiento local')}</span>
        </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`card text-center py-10 sm:py-14 border-2 border-dashed ${
          dragOver ? 'border-accent-light bg-accent/10' : 'border-dark-500'
        }`}
      >
        {loading ? (
          <div role="status" className="flex flex-col items-center gap-3">
            <Loader2 size={40} className="text-accent-light motion-safe:animate-spin" aria-hidden="true" />
            <p className="text-gray-300">{t('Leyendo y analizando tu base de datos…')}</p>
            <div className="w-full max-w-xs flex items-center justify-between gap-3 text-xs text-gray-300">
              <span>{t('Progreso de lectura')}</span>
              {progress != null && <span className="font-mono tabular-nums text-accent-light">{progress}%</span>}
            </div>
            <progress aria-label={t('Progreso de lectura')} value={progress ?? undefined} max="100" className="processing-progress w-full max-w-xs" />
            <p className="text-xs text-gray-500 font-mono">
              {t('SQLite en WebAssembly · puede tardar unos segundos en DBs grandes')}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <span className="w-14 h-14 flex items-center justify-center rounded-md bg-dark-600 border border-dark-500">
              <UploadCloud size={26} className="text-accent-light" aria-hidden="true" />
            </span>
            <p className="text-lg font-semibold text-white">{t('Importar observaciones')}</p>
            <p className="text-sm text-gray-300">{t('Arrastra un archivo .db, .sqlite o .csv')}</p>
            <label className="btn-primary cursor-pointer relative inline-flex items-center gap-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white">
              {t('Elegir archivo')}
              <input
                type="file"
                accept=".db,.sqlite,.sqlite3,.csv,application/x-sqlite3,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-4 text-sm text-gray-300">
        <button onClick={onSample} disabled={loading} className="btn-ghost flex items-center gap-2">
          <Database size={15} /> {t('Probar con datos de ejemplo')}
        </button>
      </div>

      <p className="mt-5 text-xs leading-relaxed text-gray-400">
        {t('Tu archivo se procesa en el navegador y no se sube al servidor. Las imágenes del mapa se solicitan a servicios externos.')}
      </p>

      {error && (
        <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-red-300">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{t('No se pudo procesar el archivo')}</p>
            <p className="text-sm mt-1">{t(error)} {t('Comprueba el formato y vuelve a elegir un archivo, o prueba los datos de ejemplo.')}</p>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
