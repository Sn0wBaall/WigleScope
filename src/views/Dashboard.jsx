import { useEffect, useMemo, useRef, useState } from 'react';
import { Database, MapPin, FileWarning, SearchX, Loader2 } from 'lucide-react';
import { applyFilters, computeStats } from '../lib/stats.js';
import { DEFAULT_FILTERS } from '../components/Filters.jsx';
import { fmtInt } from '../lib/wigle.js';
import StatsCards from '../components/StatsCards.jsx';
import Filters from '../components/Filters.jsx';
import MapView from '../components/MapView.jsx';
import ChartsPanel from '../components/ChartsPanel.jsx';
import NetworksTable from '../components/NetworksTable.jsx';
import { useLanguage } from '../lib/language.jsx';

export default function Dashboard({ data }) {
  const t = useLanguage();
  const { kind, networks, totalRows, truncated, skipped, table, metaTable, withSsids = 0 } = data;

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [focus, setFocus] = useState(null);
  const [applying, setApplying] = useState(false);
  const nextFilters = useRef(null);
  const loadingDialog = useRef(null);

  const apply = (next) => {
    if (next === filters) return;
    nextFilters.current = next;
    setApplying(true);
  };

  useEffect(() => {
    if (!applying) return;
    const dialog = loadingDialog.current;
    dialog.showModal();
    let timeout;
    const frame = requestAnimationFrame(() => {
      timeout = setTimeout(() => setFilters(nextFilters.current), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      dialog.close();
    };
  }, [applying]);

  useEffect(() => {
    if (applying) setApplying(false);
  }, [filters]);

  const filtered = useMemo(() => applyFilters(networks, filters), [networks, filters]);
  const stats = useMemo(() => computeStats(filtered), [filtered]);

  const sourceLabel =
    kind === 'sqlite'
      ? `SQLite · ${t('tabla')} "${table}"`
      : kind === 'csv'
        ? 'CSV de WiGLE'
        : t('Datos de ejemplo');

  const focusNet = (n) => setFocus({ net: n, ts: Date.now() });

  return (
    <>
      <dialog ref={loadingDialog} onCancel={(e) => e.preventDefault()} aria-labelledby="filters-loading-title" className="card w-[calc(100%-2rem)] max-w-md text-center text-gray-300 backdrop:bg-dark-900/95">
        <div role="status" className="flex flex-col items-center gap-4">
          <Loader2 size={40} className="text-accent-light motion-safe:animate-spin" aria-hidden="true" />
          <p id="filters-loading-title" className="text-lg font-semibold text-white">{t('Aplicando filtros…')}</p>
          <p className="text-sm text-gray-300">{t('El mapa y las estadísticas se actualizarán al terminar.')}</p>
        </div>
      </dialog>
    <div className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
      <div>
        <p className="eyebrow mb-2">{t('Panel / Vista general')}</p>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">{t('Exploración de redes')}</h2>
        <p className="text-sm text-gray-300 mt-1">{t('Consulta el mapa, ajusta los filtros y compara tus observaciones.')}</p>
      </div>
      {/* Barra de fuente */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-dark-500 bg-dark-800 px-4 py-3 text-xs font-mono text-gray-300">
        <span className="flex items-center gap-1.5">
          <Database size={13} className="text-accent-light" />
          <span className="text-gray-200">{sourceLabel}</span>
        </span>
        <span>{fmtInt(totalRows)} {t('filas leídas')}</span>
        {metaTable && (
          <span className="text-emerald-300">
            {t('unidas con')} &quot;{metaTable}&quot; · {fmtInt(withSsids)} SSIDs
          </span>
        )}
        {skipped > 0 && <span>{fmtInt(skipped)} {t('sin coordenadas válidas')}</span>}
        <span className="text-emerald-300">{fmtInt(networks.length)} {t('redes procesadas')}</span>
        {data.kind !== 'sample' && (
          <span className="ml-auto hidden md:inline text-gray-500">
            {t('archivo procesado en el navegador')}
          </span>
        )}
      </div>

      {truncated && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-300">
          <FileWarning size={16} />
          {t('El archivo supera el límite de 500 000 filas por tabla. Se muestra solo una parte de los datos.')}
        </div>
      )}

      <StatsCards stats={stats} />

      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5 items-start">
        <Filters
          networks={networks}
          filters={filters}
          onApply={apply}
          filteredCount={filtered.length}
        />

        <div className="space-y-5 min-w-0">
          {/* Mapa */}
          <div className="relative">
            <div className="absolute -top-3 left-4 z-[1100] flex items-center gap-1.5 rounded-md bg-dark-800/90 border border-dark-500 px-2.5 py-1 text-[11px] text-gray-300 backdrop-blur">
              <MapPin size={12} className="text-accent-light" />
              {fmtInt(filtered.length)} {t('redes · RSSI prom.')} {stats.avgRssi != null ? `${Math.round(stats.avgRssi)} dBm` : '—'}
            </div>
            {filtered.length === 0 && (
              <div className="card flex flex-col items-center justify-center gap-3 py-6 mb-3 text-gray-400">
                <SearchX size={36} />
                <p className="text-sm">{t('Ninguna red coincide con los filtros actuales.')}</p>
                <button
                  onClick={() => apply({ ...DEFAULT_FILTERS, types: new Set(), securities: new Set() })}
                  className="btn-ghost text-xs"
                >
                  {t('Limpiar filtros')}
                </button>
              </div>
            )}
            <MapView networks={filtered} bounds={networks} focus={focus} />
          </div>

          <ChartsPanel stats={stats} />

          <NetworksTable networks={filtered} onFocus={focusNet} />
        </div>
      </div>
    </div>
    </>
  );
}
