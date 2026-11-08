import { useEffect, useMemo, useState } from 'react';
import { Search, FilterX, SignalLow } from 'lucide-react';
import { normalizeAuth } from '../lib/wigle.js';
import { fmtInt } from '../lib/wigle.js';
import { useLanguage } from '../lib/language.jsx';

export const DEFAULT_FILTERS = {
  q: '',
  excludeSsid: '',
  types: new Set(),
  securities: new Set(),
  channel: null,
  minRssi: -95,
  hideHidden: false,
};

export default function Filters({ networks, filters, onApply, filteredCount }) {
  const t = useLanguage();
  const [draft, setDraft] = useState(filters);
  useEffect(() => setDraft(filters), [filters]);
  const securities = useMemo(() => [...new Set(networks.map((n) => normalizeAuth(n.auth)))].sort(), [networks]);
  const channels = useMemo(() => [...new Set(networks.filter((n) => n.channel != null).map((n) => n.channel))].sort(
    (a, b) => a - b
  ), [networks]);

  const update = (patch) => setDraft((f) => ({ ...f, ...patch }));
  const clear = () => {
    const defaults = { ...DEFAULT_FILTERS, types: new Set(), securities: new Set() };
    setDraft(defaults);
    onApply(defaults);
  };

  const toggleType = (type) => {
    const next = new Set(draft.types);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    update({ types: next });
  };

  const toggleSecurity = (sec) => {
    const next = new Set(draft.securities);
    if (next.has(sec)) next.delete(sec);
    else next.add(sec);
    update({ securities: next });
  };

  const isDefault =
    !draft.q &&
    !draft.excludeSsid &&
    draft.types.size === 0 &&
    draft.securities.size === 0 &&
    draft.channel == null &&
    draft.minRssi === DEFAULT_FILTERS.minRssi &&
    !draft.hideHidden;

  return (
    <section aria-label={t('Filtros')} className="card lg:sticky lg:top-24">
      <form onSubmit={(e) => { e.preventDefault(); onApply(draft); }} className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SignalLow size={16} className="text-accent-light" />
          <h3 className="font-semibold text-white">{t('Filtros')}</h3>
        </div>
        {!isDefault && (
          <button
            type="button"
            onClick={clear}
            className="text-xs text-accent-light hover:text-white flex items-center gap-1"
          >
            <FilterX size={13} /> {t('Limpiar filtros')}
          </button>
        )}
      </div>

      {/* Búsqueda */}
      <div className="relative">
        <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
        <label htmlFor="buscar-redes" className="sr-only">{t('Buscar SSID o MAC')}</label>
        <input
          id="buscar-redes"
          type="search"
          className="w-full pl-9 text-base sm:text-sm"
          placeholder={t('Ej. Totalplay* o 00:11:22')}
          value={draft.q}
          onChange={(e) => update({ q: e.target.value })}
        />
      </div>

      <div>
        <label htmlFor="filtrar-ssid" className="text-xs text-gray-400 uppercase tracking-wider font-medium">
          {t('Excluir nombres (SSID)')}
        </label>
        <input
          id="filtrar-ssid"
          type="search"
          className="w-full mt-1.5 text-base sm:text-sm"
          placeholder={t('Ej. Totalplay*, Casa_5G')}
          value={draft.excludeSsid}
          onChange={(e) => update({ excludeSsid: e.target.value })}
        />
        <p className="mt-1 text-xs text-gray-400">{t('Separa los SSID con comas. Usa * para cualquier parte del nombre; sin * se excluye el nombre exacto.')}</p>
      </div>

      {/* Tipo */}
      <div>
        <div className="text-xs text-gray-400 uppercase tracking-wider font-medium">{t('Tipo')}</div>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label={t('Tipo de red')}>
          {[
            ['ALL', 'Todos'],
            ['WIFI', 'WiFi'],
            ['BT', 'Bluetooth'],
            ['CELL', 'Celular'],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => val === 'ALL' ? update({ types: new Set() }) : toggleType(val)}
              aria-pressed={val === 'ALL' ? draft.types.size === 0 : draft.types.has(val)}
              className={`flex-1 min-w-[60px] px-2 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                (val === 'ALL' ? draft.types.size === 0 : draft.types.has(val))
                  ? 'bg-accent/20 border-accent/60 text-accent-light'
                  : 'bg-dark-700 border-dark-500 text-gray-400 hover:text-gray-200'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-3 text-sm text-gray-200 cursor-pointer">
        <input
          type="checkbox"
          checked={draft.hideHidden}
          onChange={(e) => update({ hideHidden: e.target.checked })}
        />
        {t('Ocultar registros sin SSID')}
      </label>

      {/* Seguridad */}
      <div>
        <div className="text-xs text-gray-400 uppercase tracking-wider font-medium">
          {t('Seguridad')} {draft.securities.size > 0 && <span className="text-accent-light">({draft.securities.size})</span>}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={t('Seguridad')}>
          {securities.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => toggleSecurity(sec)}
              aria-pressed={draft.securities.has(sec)}
              className={`chip ${draft.securities.has(sec) ? 'chip-active' : 'chip-inactive'}`}
            >
              {t(sec)}
            </button>
          ))}
        </div>
      </div>

      {/* Canal */}
      <div>
        <label htmlFor="filtrar-canal" className="text-xs text-gray-400 uppercase tracking-wider font-medium">{t('Canal')}</label>
        <select
          id="filtrar-canal"
          className="w-full mt-1.5"
          value={draft.channel == null ? '' : draft.channel}
          onChange={(e) => update({ channel: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">{t('Todos')}</option>
          {channels.map((ch) => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
        </select>
      </div>

      {/* RSSI mínimo */}
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="filtrar-rssi" className="text-xs text-gray-400 uppercase tracking-wider font-medium">
            {t('RSSI mínimo')}
          </label>
          <span className="text-xs font-mono text-accent-light">
            {draft.minRssi <= -95 ? t('todos') : `${draft.minRssi} dBm`}
          </span>
        </div>
        <input
          id="filtrar-rssi"
          type="range"
          min="-95"
          max="-20"
          step="1"
          className="w-full mt-2"
          value={draft.minRssi}
          aria-valuetext={draft.minRssi <= -95 ? t('todos') : `${draft.minRssi} dBm`}
          onChange={(e) => update({ minRssi: Number(e.target.value) })}
        />
      </div>

      <div>
        <button type="submit" className="btn-primary w-full">{t('Aplicar filtros')}</button>
        <p className="mt-2 text-xs text-gray-400">{t('Pulsa Enter o Aplicar filtros para actualizar el mapa.')}</p>
      </div>

      <div role="status" className="border-t border-dark-500 pt-3 text-xs text-gray-400">
        {t('Mostrando')} <span className="font-mono text-accent-light font-semibold">{fmtInt(filteredCount)}</span> {t('de')}{' '}
        <span className="font-mono text-gray-300">{fmtInt(networks.length)}</span> {t('redes')}
      </div>
      </form>
    </section>
  );
}
