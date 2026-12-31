// La cabecera de la ficha de un deportista (luchador de MMA, tenista, futbolista en el partido): la franja de su color con la foto recortada de pie sobre la fila
// de las cifras, el nombre y una línea debajo, y sus cifras en una fila (clases bk-hero de basket/moderno.css, las de la ficha de un
// equipo de baloncesto). Las fotos van sin fondo (las de ESPN ya vienen recortadas y a las de SofaScore el servidor les quita el blanco),
// así que se apoyan solas en la franja. Sin foto, las iniciales. En estrecho, con más de 4 cifras, van de 3 en 3 (y la última ocupa
// lo que quede de su fila)
import { useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import '@/views/basket/moderno.css';

export interface FichaDato { label: string; value: ReactNode; sub?: ReactNode; title?: string }

export function CabeceraFicha({ color, photo, name, badge, sub, stats }: {
  color: string; photo?: string | null; name: string; badge?: ReactNode; sub?: ReactNode; stats: FichaDato[];
}) {
  // La que no carga se recuerda por su dirección: al pasar a otro jugador, la suya se vuelve a intentar
  const [rota, setRota] = useState<string>();
  const face = !!photo && rota !== photo;
  const tres = stats.length > 4;
  return (
    <div className="bk-nh-caja">
      <section className="bk-hero" style={{ background: `linear-gradient(100deg, ${color}, color-mix(in srgb, ${color} 35%, #18181c) 80%)` }}>
        <div className={cn('bk-hero-top', face && 'con-cara')}>
          {face ? <img className="bk-hero-cara" src={sized(photo, 120)} alt="" decoding="async" onError={() => setRota(photo ?? undefined)} />
            : <span className="bk-hero-esc place-items-center rounded-full bg-black/25 text-xl font-extrabold text-white/70">{initialsOf(name || '?')}</span>}
          <div className="bk-hero-txt">
            <h1 className="bk-hero-nom"><span>{name}</span>{badge}</h1>
            {sub && <div className="bk-hero-sub">{sub}</div>}
          </div>
        </div>
        {!!stats.length && (
          <div className={cn('bk-hero-pie', tres && 'tres')} style={{ '--n': stats.length, '--n-sm': tres ? 3 : stats.length } as CSSProperties}>
            {stats.map(s => <div key={s.label} className="bk-hero-dato" title={s.title}><small>{s.label}</small><b>{s.value}</b>{s.sub != null && s.sub !== '' && <small>{s.sub}</small>}</div>)}
          </div>
        )}
      </section>
    </div>
  );
}
