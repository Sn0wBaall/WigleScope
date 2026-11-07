import { Radio, Wifi, Bluetooth, Gauge, CalendarRange, Hash } from 'lucide-react';
import { fmtInt, formatDay } from '../lib/wigle.js';
import { useLanguage } from '../lib/language.jsx';

function Card({ icon, label, children, accent = 'text-accent-light' }) {
  return (
    <div className="card flex flex-col justify-between gap-5 min-h-[132px]">
      <div className={`w-8 h-8 rounded-md bg-dark-600 border border-dark-500 flex items-center justify-center shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="min-w-0 flex flex-col-reverse gap-1">
        <div className="stat-value break-words tabular-nums">{children}</div>
        <div className="stat-label !mt-0">{label}</div>
      </div>
    </div>
  );
}

export default function StatsCards({ stats }) {
  const t = useLanguage();
  const range = stats.minFirst && stats.maxLast
    ? `${formatDay(stats.minFirst)} → ${formatDay(stats.maxLast)}`
    : '—';

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <Card icon={<Radio size={17} />} label={t('Redes totales')}>
        {fmtInt(stats.total)}
      </Card>
      <Card icon={<Hash size={17} />} label={t('SSIDs únicos')}>
        {fmtInt(stats.uniqueSSIDs)}
      </Card>
      <Card
        icon={<Wifi size={17} />}
        label="WiFi · BT · Cel"
        accent="text-wifi"
      >
        <span className="text-wifi">{fmtInt(stats.wifi)}</span>
        <span className="text-gray-500 text-base mx-1">/</span>
        <span className="text-bt">{fmtInt(stats.bt)}</span>
        {stats.other > 0 && (
          <>
            <span className="text-gray-500 text-base mx-1">/</span>
            <span className="text-amber-400">{fmtInt(stats.other)}</span>
          </>
        )}
      </Card>
      <Card
        icon={<Gauge size={17} />}
        label={t('RSSI promedio')}
        accent="text-emerald-400"
      >
        {stats.avgRssi != null ? `${Math.round(stats.avgRssi)} dBm` : '—'}
      </Card>
      <Card
        icon={<CalendarRange size={17} />}
        label={t('Rango de fechas')}
        accent="text-cyan-400"
      >
        <span className="text-sm !text-gray-200 font-sans">{range}</span>
      </Card>
      <Card icon={<Bluetooth size={17} />} label={t('Canales distintos')}>
        {fmtInt(stats.channels.length)}
      </Card>
    </div>
  );
}
