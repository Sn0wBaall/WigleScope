import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { Shield, Activity, Hash, CalendarRange } from 'lucide-react';
import { useLanguage, LanguageContext } from '../lib/language.jsx';
import { useContext } from 'react';

const SEC_COLORS = {
  Abierta: '#10b981',
  WEP: '#f59e0b',
  WPA: '#f97316',
  WPA2: '#3b82f6',
  WPA3: '#6366f1',
  'Otro': '#6b7280',
  Desconocida: '#9ca3af',
};

function DarkTooltip({ active, payload, label }) {
  const language = useContext(LanguageContext);
  const t = useLanguage();
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg border border-dark-500 bg-dark-800/95 px-3 py-2 text-xs shadow-xl">
      {label != null && <div className="font-semibold text-gray-200 mb-1">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-gray-300">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          <span>{t(p.name)}:</span>
          <span className="font-mono text-white">{p.value.toLocaleString(language === 'en' ? 'en-US' : 'es-MX')}</span>
        </div>
      ))}
    </div>
  );
}

function ChartCard({ title, icon, children, empty }) {
  const t = useLanguage();
  return (
    <div className="card">
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <h4 className="font-semibold text-white text-sm">{title}</h4>
      </div>
      {empty ? (
        <div className="h-[220px] flex items-center justify-center text-sm text-gray-500">
          {t('Sin datos para este filtro')}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export default function ChartsPanel({ stats }) {
  const t = useLanguage();
  const { security, channels, topSSIDs, timeline } = stats;
  const empty = stats.total === 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {/* Seguridad */}
      <ChartCard title={t('Seguridad de las redes')} icon={<Shield size={15} className="text-emerald-400" />} empty={empty}>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie
              data={security.map((item) => ({ ...item, name: t(item.name) }))}
              dataKey="value"
              nameKey="name"
              innerRadius={50}
              outerRadius={78}
              paddingAngle={2}
            >
                {security.map((s, i) => (
                <Cell key={i} fill={SEC_COLORS[s.name] || '#6b7280'} stroke="#161b23" />
              ))}
            </Pie>
            <Tooltip content={<DarkTooltip />} />
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: 11, color: '#9ca3af' }}
            />
          </PieChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Canales */}
      <ChartCard title={t('Canales más usados')} icon={<Hash size={15} className="text-indigo-400" />} empty={empty}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={channels} margin={{ top: 5, right: 5, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#272e3a" vertical={false} />
            <XAxis dataKey="channel" tick={{ fill: '#9ca3af', fontSize: 11 }} stroke="#272e3a" />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} stroke="#272e3a" />
            <Tooltip content={<DarkTooltip />} cursor={{ fill: 'rgba(99,102,241,0.08)' }} />
            <Bar dataKey="value" name={t('Redes')} fill="#6366f1" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Top SSIDs */}
      <ChartCard title={t('Top 10 SSIDs')} icon={<Activity size={15} className="text-pink-400" />} empty={empty}>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={topSSIDs} layout="vertical" margin={{ top: 0, right: 10, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#272e3a" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#9ca3af', fontSize: 11 }} stroke="#272e3a" />
            <YAxis
              type="category"
              dataKey="ssid"
              width={128}
              tick={{ fill: '#cbd5e1', fontSize: 11 }}
              stroke="#272e3a"
            />
            <Tooltip content={<DarkTooltip />} cursor={{ fill: 'rgba(236,72,153,0.08)' }} />
            <Bar dataKey="count" name={t('Veces visto')} fill="#ec4899" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Línea temporal */}
      <ChartCard
        title={t('Redes vistas por día')}
        icon={<CalendarRange size={15} className="text-cyan-400" />}
        empty={empty}
      >
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={timeline} margin={{ top: 5, right: 5, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="gradDay" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.5} />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#272e3a" vertical={false} />
            <XAxis
              dataKey="day"
              tick={{ fill: '#9ca3af', fontSize: 10 }}
              stroke="#272e3a"
              minTickGap={40}
            />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} stroke="#272e3a" />
            <Tooltip content={<DarkTooltip />} />
            <Area
              type="monotone"
              dataKey="value"
              name={t('Redes')}
              stroke="#06b6d4"
              strokeWidth={2}
              fill="url(#gradDay)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
