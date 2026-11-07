import { ChartNoAxesCombined, Code2, Database, FileSpreadsheet, Map, Server } from 'lucide-react';
import { useLanguage } from '../lib/language.jsx';

const technologies = [
  { name: 'React + Vite', icon: Code2, description: 'Interfaz y compilación de la web.' },
  { name: 'sql.js', icon: Database, description: 'Lee bases SQLite en tu navegador.' },
  { name: 'Papa Parse', icon: FileSpreadsheet, description: 'Importa archivos CSV.' },
  { name: 'Leaflet', icon: Map, description: 'Muestra las redes en un mapa interactivo.' },
  { name: 'Recharts', icon: ChartNoAxesCombined, description: 'Dibuja las gráficas de tus datos.' },
  { name: 'Flask', icon: Server, description: 'Sirve la web compilada cuando se usa el servidor Python.' },
];

export default function About() {
  const t = useLanguage();

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-10 sm:py-12 space-y-6">
      <div className="max-w-3xl">
        <p className="eyebrow mb-2">WigleScope</p>
        <h2 className="text-3xl font-semibold tracking-tight text-white">{t('Acerca de')}</h2>
        <p className="mt-4 text-gray-300 leading-relaxed">{t('WigleScope te permite explorar archivos WiGLE SQLite y CSV en un mapa, con filtros y estadísticas.')}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <section className="card space-y-3">
          <h3 className="font-semibold text-white">{t('Privacidad')}</h3>
          <p className="text-gray-300 leading-relaxed">{t('Los archivos se procesan en tu navegador y no se suben al servidor. Las imágenes del mapa se solicitan a servicios externos.')}</p>
        </section>
        <section className="card space-y-3">
          <h3 className="font-semibold text-white">{t('Cómo funciona')}</h3>
          <p className="text-gray-300 leading-relaxed">{t('Importa un archivo WiGLE o prueba los datos de ejemplo. Filtra las redes, explora el mapa y consulta las estadísticas sin salir de esta página.')}</p>
        </section>
        <section className="card space-y-3">
          <h3 className="font-semibold text-white">{t('De dónde obtener los datos')}</h3>
          <p className="text-gray-300 leading-relaxed">{t('Puedes exportar tus observaciones como CSV desde la app WiGLE o descargarlas desde wigle.net. Si tienes una copia de la base de datos SQLite de la app, también puedes abrirla aquí.')}</p>
        </section>
        <section className="card space-y-3">
          <h3 className="font-semibold text-white">{t('Límites')}</h3>
          <p className="text-gray-300 leading-relaxed">{t('Se analizan como máximo 500 000 filas por tabla o archivo CSV. Si el archivo supera ese límite, se muestra un aviso y solo se analiza una parte de los datos.')}</p>
          <p className="text-gray-300 leading-relaxed">{t('El fondo del mapa necesita conexión a internet; sin ella, puedes seguir consultando tus datos, pero el mapa no mostrará imágenes de fondo.')}</p>
        </section>
      </div>
      <section className="card space-y-3">
        <h3 className="font-semibold text-white">{t('Tecnologías')}</h3>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {technologies.map(({ name, icon: Icon, description }) => (
            <li key={name} className="flex items-start gap-3 rounded-md border border-dark-500 bg-dark-800 p-4 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent/15 text-accent-light" aria-hidden="true">
                <Icon size={19} strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-white">{name}</p>
                <p className="mt-1 text-sm leading-relaxed text-gray-300">{t(description)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
