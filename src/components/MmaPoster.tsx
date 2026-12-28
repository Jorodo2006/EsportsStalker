// El cartel de un combate (mma-cartel.css): los dos luchadores frente a frente sobre su color, rojo el primero y azul el segundo (como las
// esquinas: ESPN no dice en cuál va cada uno, sólo los distingue), la hora o el resultado en la cápsula del centro y, en la franja de abajo,
// la bandera, el apellido y el récord. big: la cabecera de la ficha; si no, la tarjeta de la lista (MmaFightCard), que lleva debajo la
// probabilidad sin margen y las cuotas, como la de baloncesto. MmaNewsHead: la cabecera de cada combate en Noticias
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import { countryEs } from '@/lib/countries';
import { MMA_COLORS, type MmaSide } from '@/lib/mma-colors';
import type { MmaFight, MmaFighter } from '@/lib/types';
import { OddButton, ProbBar, type CardOdds } from '@/views/basket/shared';
import { mmaPhoto } from './Faces';
import { PickAvatar } from './PickParts';
import { surname } from './mma';
import './mma-cartel.css';

const given = (name: string) => (name.includes(' ') ? name.split(' ')[0] : '');
const isEspn = (src: string) => /^https:\/\/a\.espncdn\.com\//.test(src);

function Foto({ f, side, lose, lazy }: { f: MmaFighter; side: MmaSide; lose?: boolean; lazy?: boolean }) {
  const [broken, setBroken] = useState(false), src = mmaPhoto(f);
  if (!src || broken) return <span className={cn('mc-ini', side)}>{initialsOf(f.name)}</span>;
  return <img className={cn('mc-foto', side, !isEspn(src) && 'otra', lose && 'pierde')} src={sized(src, 160)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => setBroken(true)} />;
}

// when: lo grande de la cápsula (la hora, «En juego», cómo acabó); sub, lo de debajo. tags: las etiquetas de las esquinas de arriba (la
// tarjeta); top y org: el cartel y la organización (la cabecera). corner: lo que va junto a cada nombre (la estrella de favoritos)
export function MmaPoster({ f, when, sub, tags, top, org, corner, big, lazy, className }: {
  f: MmaFight; when: string; sub?: string; tags?: [ReactNode, ReactNode]; top?: ReactNode; org?: ReactNode; corner?: (side: MmaSide) => ReactNode;
  big?: boolean; lazy?: boolean; className?: string;
}) {
  const r = f.state === 'post' ? f.result : undefined, won = r && !r.draw && !r.noContest ? r.winner : null;
  const lost = (k: MmaSide) => !!won && won !== k;
  const side = (k: MmaSide) => {
    const x = f[k], first = given(x.name);
    // El país va al final porque en la cabecera estrecha se esconde (ya está la bandera) y así no queda un « · » colgando
    const small = [first, x.record].filter(Boolean).join(' · ');
    const country = big && x.country ? countryEs(x.country) : '';
    return (
      <span className={cn('mc-lado', k, lost(k) && 'pierde')}>
        {x.flag && <img className="mc-band" src={sized(x.flag, 24)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" />}
        <span className="mc-nom"><b title={x.name}>{surname(x.name)}</b>
          {(small || country) && <small>{small}{country && <span className="mc-pais">{small ? ' · ' : ''}{country}</span>}</small>}</span>
        {won === k && <span className="mc-gana">Gana</span>}
        {corner?.(k)}
      </span>
    );
  };
  return (
    <span className={cn('mc', big && 'mc-big mc-cristal', className)}>
      <span className="mc-caja">
        <span aria-hidden className="mc-fondo"><i style={{ background: MMA_COLORS.b.bg }} /><i className="a" style={{ background: MMA_COLORS.a.bg }} /><i className="luz" /></span>
        <span className="mc-ring">
          <Foto f={f.a} side="a" lose={lost('a') || f.cancelled} lazy={lazy} />
          <Foto f={f.b} side="b" lose={lost('b') || f.cancelled} lazy={lazy} />
          {tags?.[0] && <span className="mc-tag l">{tags[0]}</span>}
          {tags?.[1] && <span className="mc-tag r">{tags[1]}</span>}
          {(top || org) && <span className="mc-arriba"><span className="mc-ev">{top}</span>{org && <span className="mc-org">{org}</span>}</span>}
          <span className="mc-mz">
            <span className="mc-cap">
              {f.state === 'in' && <i className="mc-roja" />}
              <span className={cn('mc-cl', /\d:\d\d/.test(when) ? 'nu' : 'tx')}>{when}</span>
              {sub && <span className="mc-sub">{sub}</span>}
            </span>
          </span>
        </span>
        <span className="mc-pie">{side('a')}{side('b')}</span>
      </span>
    </span>
  );
}

// La tarjeta de la lista: el cartel (abre la ficha) y, antes de empezar, la probabilidad de las cuotas sin margen y las dos cuotas, o
// desde cuándo las habrá (note)
export function MmaFightCard({ f, when, sub, tags, odds, note, inSlip, onOpen, onOdd }: {
  f: MmaFight; when: string; sub?: string; tags?: [ReactNode, ReactNode]; odds?: CardOdds; note?: string | null; inSlip: string[];
  onOpen: () => void; onOdd: (side: MmaSide) => void;
}) {
  const pre = f.state === 'pre' && !f.cancelled, a = surname(f.a.name), b = surname(f.b.name);
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <button type="button" data-partido onClick={onOpen} aria-label={`${f.a.name} contra ${f.b.name}, ${when}${sub ? `, ${sub}` : ''}`}
        className="bk-lift relative flex w-full shrink-0 cursor-pointer overflow-hidden rounded-[14px]">
        <MmaPoster f={f} when={when} sub={sub} tags={tags} lazy />
      </button>
      {pre && odds && (odds.a > 1 || odds.b > 1) ? <>
        <ProbBar odds={odds} colors={MMA_COLORS} labels={[a, b]} />
        <div className="flex flex-1 gap-2.5">
          <OddButton value={odds.a} label={a} on={inSlip.includes('a')} onClick={() => onOdd('a')} />
          <OddButton value={odds.b} label={b} on={inSlip.includes('b')} onClick={() => onOdd('b')} />
        </div>
      </> : pre && note && <p className="grid min-h-[46px] flex-1 place-items-center rounded-[10px] border border-zinc-800 px-3 text-center text-sm text-zinc-400">{note}</p>}
    </div>
  );
}

// Noticias: el cartel en pequeño (las clases bk-nh de basket/moderno.css), con la foto de cada uno y la hora
export function MmaNewsHead({ f, when }: { f: MmaFight; when: string }) {
  const side = (k: MmaSide) => (
    <span className={cn('bk-nh-eq', k === 'b' && 'r')}>
      <span className="bk-nh-esc"><PickAvatar photo={mmaPhoto(f[k])} name={f[k].name} badge={f[k].flag || undefined} /></span>
      <span className="bk-nh-nom">{surname(f[k].name)}</span>
    </span>
  );
  return (
    <div className="bk-nh-caja">
      <h3 className="bk-nh mma" style={{ background: MMA_COLORS.b.bg }} aria-label={`${f.a.name} contra ${f.b.name}, ${when}`}>
        <span aria-hidden className="bk-nh-fondo"><span className="bk-nh-lado" style={{ background: MMA_COLORS.a.bg }} /></span>
        {side('a')}<span className="bk-nh-hora">{when}</span>{side('b')}
      </h3>
    </div>
  );
}
