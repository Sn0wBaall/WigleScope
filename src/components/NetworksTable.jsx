import { useEffect, useMemo, useState } from 'react';
import { MapPin, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate, fmtRssi, fmtInt } from '../lib/wigle.js';
import { useLanguage } from '../lib/language.jsx';

const PAGE_SIZE = 50;

const COLUMNS = [
  { key: 'ssid', label: 'SSID' },
  { key: 'type', label: 'Tipo' },
  { key: 'auth', label: 'Seguridad' },
  { key: 'channel', label: 'Canal' },
  { key: 'rssi', label: 'RSSI' },
  { key: 'firstSeen', label: 'Primera vez' },
  { key: 'lastSeen', label: 'Última vez' },
  { key: 'coords', label: 'Coordenadas' },
];

function TypeBadge({ type }) {
  const cls = type === 'BT'
    ? 'bg-purple-500/15 text-purple-400 border-purple-500/40'
    : type === 'CELL'
      ? 'bg-amber-500/15 text-amber-400 border-amber-500/40'
      : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/40';
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium border ${cls}`}>
      {type}
    </span>
  );
}

export default function NetworksTable({ networks, onFocus }) {
  const t = useLanguage();
  const [sort, setSort] = useState({ key: 'rssi', dir: 1 });
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const arr = [...networks];
    const { key, dir } = sort;
    arr.sort((a, b) => {
      let av, bv;
      if (key === 'coords') {
        av = `${a.lat.toFixed(4)},${a.lng.toFixed(4)}`;
        bv = `${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;
      } else {
        av = a[key];
        bv = b[key];
      }
      let cmp = 0;
      if (av == null && bv == null) cmp = 0;
      else if (av == null) cmp = 1;
      else if (bv == null) cmp = -1;
      else if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv));
      return cmp * dir;
    });
    return arr;
  }, [networks, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  useEffect(() => {
    setPage(0);
  }, [sort, sorted.length, networks]);

  const rows = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));

  return (
    <div className="card !p-0 overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-4 pb-3">
        <h4 className="font-semibold text-white text-sm">{t('Redes detectadas')}</h4>
        <span className="text-xs text-gray-500 font-mono">{fmtInt(sorted.length)} {t('registros')}</span>
      </div>

      <div className="overflow-x-auto" role="region" aria-label={t('Tabla de redes, desplazable horizontalmente')} tabIndex={0}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 uppercase tracking-wider border-y border-dark-500 bg-dark-800/60">
              {COLUMNS.map((col) => (
                <th key={col.key} className="px-4 py-2.5 whitespace-nowrap">
                  <button
                    onClick={() => toggleSort(col.key)}
                    aria-label={`${t('Ordenar por')} ${t(col.label)}`}
                    className="flex items-center gap-1 hover:text-gray-200 transition-colors"
                  >
                    {t(col.label)}
                    <ArrowUpDown size={11} className={sort.key === col.key ? 'text-accent-light' : 'opacity-40'} />
                  </button>
                </th>
              ))}
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((n, i) => (
              <tr
                key={`${n.mac}-${i}`}
                className="border-b border-dark-600/50 hover:bg-dark-600/30 transition-colors"
              >
                <td className="px-4 py-2 whitespace-nowrap">
                  <span className="text-white font-medium">
                    {n.ssid || <span className="text-gray-500 italic">{t('oculto')}</span>}
                  </span>
                </td>
                <td className="px-4 py-2">
                  <TypeBadge type={n.type} />
                </td>
                <td className="px-4 py-2 text-gray-300 whitespace-nowrap">{n.auth ? t(n.auth) : '—'}</td>
                <td className="px-4 py-2 font-mono text-gray-300">
                  {n.channel != null ? n.channel : '—'}
                </td>
                <td className="px-4 py-2 font-mono text-gray-300">{fmtRssi(n.rssi)}</td>
                <td className="px-4 py-2 text-gray-400 whitespace-nowrap font-mono text-xs">
                  {formatDate(n.firstSeen)}
                </td>
                <td className="px-4 py-2 text-gray-400 whitespace-nowrap font-mono text-xs">
                  {formatDate(n.lastSeen)}
                </td>
                <td className="px-4 py-2 text-gray-400 whitespace-nowrap font-mono text-xs">
                  {n.lat.toFixed(4)}, {n.lng.toFixed(4)}
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    onClick={() => onFocus && onFocus(n)}
                      title={t('Ver en el mapa')}
                      aria-label={`${t('Ver')} ${n.ssid || n.mac || t('red oculta')} ${t('en el mapa')}`}
                      className="p-1.5 rounded-md text-accent-light hover:bg-accent/15 transition-colors"
                  >
                    <MapPin size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sorted.length === 0 && (
        <div className="py-10 text-center text-sm text-gray-500">
          {t('No hay redes que coincidan con los filtros.')}
        </div>
      )}

      <div className="flex items-center justify-between px-5 py-3 border-t border-dark-500">
        <span className="text-xs text-gray-500">
          {t('Página')} <span className="font-mono text-gray-300">{page + 1}</span> {t('de')}{' '}
          <span className="font-mono text-gray-300">{pages}</span>
        </span>
        <div className="flex gap-2">
          <button
            disabled={page === 0}
            aria-label={t('Página anterior')}
            onClick={() => setPage((p) => p - 1)}
            className="btn-ghost p-2 disabled:opacity-30"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            disabled={page >= pages - 1}
            aria-label={t('Página siguiente')}
            onClick={() => setPage((p) => p + 1)}
            className="btn-ghost p-2 disabled:opacity-30"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
