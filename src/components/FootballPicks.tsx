// Recomendaciones de fútbol: la apuesta más fiable de un partido, las más fáciles y las más complicadas, y las mejores del
// día. Todo se calcula en el servicio (server/services/football/picks.js, modelo de goles + cuotas); aquí sólo se enseña y
// se manda al cupón. Las piezas de cada fila son las de tenis.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import type { PickBook } from '@/lib/basket-picks';
import { useStarted } from '@/lib/use-started';
import { footballPredictions, logPredictions } from '@/lib/predictions';
import { verdictOf } from '@/lib/value';
import type { FootballDayPick, FootballLineRow, FootballMatch, FootballPick } from '@/lib/types';
import { PickRow } from './TennisPicks';
import { Empty, ErrorBox, Loading, Select, chip, seg, segWrap } from './ui';
import { SaveStar } from './SavedPicks';
import { footballFace, footballPlanPick, modeloOf } from '@/lib/plan-sources';
import { TvBand, TvFrame, TvHeader, TvStat } from './viz';
import { PickWhy } from './PickWhy';
import { memberOnly } from './MemberOnly';
import { targetOfFootball } from '@/lib/odds-targets';
import { RefreshOdds } from './RefreshOdds';
import { NoValueToday, BookSelect, FromAlert, PickLine, PickNums, PickOdd, PickOddText, PicksTitle, TierTabs, p0, PickAvatar, SMALL_LIST, type TierDef } from './PickParts';
import { FootballPickCard, FootballTopPick } from './FootballPickCard';
import { bookQuery, usePickBook } from '@/lib/pick-book';
import { useAlertFocus } from '@/lib/alert-focus';
import { NewsHint, useTeamNews } from './MatchNews';
import { FootballPlayerCombos } from './FootballPlayerCombos';
import { keyNews, withNews, type KeyNews } from '@/lib/news';
import type { NewsItem } from '@/lib/types';
import { countScreen } from '@/lib/usage';

// La noticia que puede cambiar una recomendación (la del jugador, si es de jugador) y su fiabilidad con ella (lib/news.ts).
// En la ficha, la del equipo sale una vez, bajo la más fiable; en el resto de filas, sólo las que nombran a su jugador
type Teams = { home: { id: string }; away: { id: string } };
const newsKeys = (m: Teams) => [String(m.home.id), String(m.away.id)];
const playerOf = (p: FootballPick) => (p.id.startsWith('wmx|') ? p.selection : '');
function pickNews(p: FootballPick, m: Teams, list: NewsItem[] | undefined): { p: FootballPick; k: KeyNews | null } {
  const k = list ? keyNews(list, newsKeys(m), playerOf(p)) : null;
  return { p: { ...p, rel: withNews(p.rel, k) }, k };
}

const g1 = (v: number) => v.toFixed(1).replace('.', ',');
const ago = (ms: number) => { const m = Math.round(ms / 60e3); return m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`; };
const esTime = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
// El día del partido en España: con él busca el servicio el partido
export const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

export function useFootballAdd() {
  const { addToSlip } = useApp();
  // Con el partido como lo pide el comparador y la clave del mercado (id = clave#selección), el cupón puede volver a leer la cuota;
  // con su ref, la apuesta sale en «Tus apuestas» y el servidor la resuelve sola (sin ella había que resolverla a mano)
  return (m: Pick<FootballMatch, 'id' | 'league' | 'leagueName' | 'date' | 'home' | 'away'>, p: FootballPick) => {
    const [key, out] = p.id.split('#');
    addToSlip({
      sport: 'football', league: m.leagueName, event: `${m.home.name} - ${m.away.name}`, market: p.market, selection: p.selection, bookmaker: p.book, odds: p.price, status: 'pending',
      ...(key && out ? { ref: { sport: 'football' as const, match: m.id, key, out, start: m.date, modelo: modeloOf(p, `${m.home.name} - ${m.away.name}`, footballFace(m, p)) }, live: { match: targetOfFootball(m).match, key, out } } : {})
    });
  };
}

// Las de un partido, por perfil de riesgo (TierTabs, como en el baloncesto)
const MATCH_TIERS: TierDef<'easy' | 'mid' | 'hard'>[] = [
  { value: 'easy', label: 'Más fáciles', short: 'Fáciles', hint: 'Probabilidad de 60 % o más: salen a menudo y pagan poco' },
  { value: 'mid', label: 'Equilibradas', short: 'Equilibradas', hint: 'Probabilidad de 45 a 60 %, con cuotas de 1,60 a 2,20 más o menos' },
  { value: 'hard', label: 'Más complicadas', short: 'Complicadas', hint: 'Probabilidad de menos de 45 %, cuota de 2,20 o más' }
];

function FootballPicksPanelInner({ m, onOdds }: { m: FootballMatch; onOdds: () => void }) {
  const addPick = useFootballAdd();
  const af = useAlertFocus(m.id);
  const pre = m.state === 'pre' && !m.off;
  const q = useQuery({
    queryKey: ['football', 'picks', m.id], queryFn: () => window.api.football.picks(madridDay(m.date), m.id), enabled: pre, refetchInterval: 60_000, retry: false
  });
  // Se registran para medir después si el modelo acierta
  useEffect(() => {
    const r = q.data;
    if (r?.ready) logPredictions(footballPredictions(m, r.all ?? [r.top, ...(r.easy ?? []), ...(r.mid ?? []), ...(r.hard ?? [])]));
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (p: FootballPick) => addPick(m, p);
  const news = useTeamNews('football', newsKeys(m), pre).data;
  if (!pre) return <Empty>Las recomendaciones son para antes de empezar: el modelo no sigue el marcador en directo.</Empty>;
  if (q.isLoading) return <Loading label="Calculando las recomendaciones…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const r = q.data;
  if (!r?.ready || !r.match) {
    return r?.reason === 'noodds'
      ? <div className="flex flex-col items-center gap-2"><Empty>Todavía no hay cuotas de este partido, y sin ellas no se puede recomendar nada.</Empty><button onClick={onOdds} className="cursor-pointer text-[13px] text-amber-400 hover:underline">Ir a Cuotas y actualizarlas</button></div>
      : <Empty>{r?.reason === 'nomodel' ? 'El modelo no cubre esta competición.' : 'Las recomendaciones son para antes de empezar: el modelo no sigue el marcador en directo.'}</Empty>;
  }
  const f = r.match;
  const T = r.top ? pickNews(r.top, m, news) : null, top = T?.p;
  const sub = [`${g1(f.goalsHome)} - ${g1(f.goalsAway)} goles esperados`, r.oddsAge != null ? `cuotas ${ago(r.oddsAge)}` : ''].filter(Boolean).join(' · ');
  return (
    <div className="bk-moderno"><TvFrame>
      <TvHeader title={<PicksTitle />} sub={sub}>
        <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:gap-y-1">
          <TvStat label={m.home.short || m.home.name} value={p0(f.home)} sub="modelo" />
          <TvStat label="Empate" value={p0(f.draw)} sub="modelo" />
          <TvStat label={m.away.short || m.away.name} value={p0(f.away)} sub="modelo" />
          {f.pMarketHome != null && <TvStat label="Casas" value={p0(f.pMarketHome)} sub="gana el local, sin margen" />}
        </div>
      </TvHeader>

      {(() => { const raw = af ? r.all?.find(p => p.id === `${af.key}#${af.out}`) : null; if (!raw) return null; const x = pickNews(raw, m, news); return <FromAlert via={af?.via}><PickRow pick={x.p} onAdd={add} match={targetOfFootball(m).match} note={<NewsHint k={x.k?.player ? x.k : null} />} save={footballPlanPick(m, x.p)} /></FromAlert>; })()}
      <TvBand>La más fiable</TvBand>
      {top ? (
        <FootballTopPick m={m} p={top} onAdd={() => add(top)} save={footballPlanPick(m, top)} tools={<RefreshOdds match={targetOfFootball(m).match} focus={top.id.split('#')[0]} />}
          below={<><PickWhy p={top.p} ev={top.ev} rel={top.rel.score} by="reliability" className="px-1" /><NewsHint k={T!.k} className="px-1" /></>} />
      ) : (
        <p className="px-4 py-3 text-[13px] text-zinc-300">
          Ninguna llega al nivel en este partido{f.pMarketHome != null && Math.abs(f.home - f.pMarketHome) >= 0.1 ? `: el modelo da al ${m.home.name} un ${p0(f.home)} y las casas, un ${p0(f.pMarketHome)}, y con esa diferencia no hay en qué fiarse.` : '.'}
        </p>
      )}

      <TierTabs tiers={MATCH_TIERS} lists={{ easy: r.easy ?? [], mid: r.mid ?? [], hard: r.hard ?? [] }} remember="football-picks-tier" empty="Ninguna que merezca la pena." cards={SMALL_LIST}
        keyOf={p => p.id} row={raw => {
          const x = pickNews(raw, m, news);
          return <FootballPickCard m={m} p={x.p} onAdd={() => add(x.p)} tools={<RefreshOdds match={targetOfFootball(m).match} focus={x.p.id.split('#')[0]} className="h-10 w-7" />} save={footballPlanPick(m, x.p)} note={x.k?.player ? <NewsHint k={x.k} /> : undefined} />;
        }} />

      {!!r.warnings?.length && <div className="flex flex-col gap-1 border-t border-white/10 px-3 py-1.5">{r.warnings.map(w => <div key={w} className="flex items-center gap-2 text-xs text-amber-300"><AlertTriangle size={12} />{w}</div>)}</div>}
      <p className="border-t border-white/10 px-3 py-1.5 text-[11px] text-zinc-400">
        Es una estimación, no una garantía: mezcla un modelo de goles (ataque y defensa de cada equipo) con las casas, y las casas pesan más. Probado con unos 2.800 partidos de 2025 y 2026: en el 1X2 sale bien calibrado; en los goles acierta poco más que la casa. Sin cuotas históricas no se ha podido comprobar si a la larga da dinero.
      </p>
    </TvFrame></div>
  );
}

// La cara de una fila, como en el baloncesto: el escudo del equipo de la apuesta, o los dos en las del partido
const faceOf = (d: Pick<FootballDayPick, 'home' | 'away'>, p: FootballPick) => {
  const side = p.side ?? p.who ?? null, team = side === 'a' ? d.home : side === 'b' ? d.away : null;
  return team ? <PickAvatar logo={team.logo} /> : <PickAvatar pair={[d.home.logo, d.away.logo]} />;
};
// Lo que va bajo el nombre en la tarjeta de un partido de la lista: la hora, el rival (si la apuesta es de un equipo) y la competición
const contextOf = (d: FootballDayPick, p: FootballPick) => {
  const side = p.side ?? p.who ?? null, rival = side === 'a' ? d.away : side === 'b' ? d.home : null;
  return <><span className="tnum">{esTime(d.date)}</span>{rival ? ` · contra ${rival.short || rival.name}` : ''} · {d.leagueName}</>;
};

// ---------- Pantalla Recomendaciones ----------
// Los partidos de un día con cuotas: la más fiable de cada uno (de la más probable a la menos) y, aparte, la mejor equilibrada y la más complicada
// de cada uno (de la de más valor a la de menos). Al pulsar una, se abre su partido; la cuota la manda al cupón
function BoardRow({ d, p: raw, onOpen, onAdd, news }: { d: FootballDayPick; p: FootballPick; onOpen: (id: string) => void; onAdd: (d: FootballDayPick, p: FootballPick) => void; news?: NewsItem[] }) {
  const { p, k } = pickNews(raw, d, news);
  return (
    <PickLine face={faceOf(d, p)} title={p.title} tip={`${p.market}: ${p.selection}. ${p.why}`}
      context={<><span className="tnum text-zinc-300">{esTime(d.date)}</span><span className="text-zinc-300"> · {d.home.short || d.home.name} - {d.away.short || d.away.name}</span> · {d.leagueName}</>}
      onOpen={() => onOpen(d.id)}
      nums={<PickNums p={p.p} ev={p.ev} good={verdictOf(p.ev, p.rel.score) === 'BET'} />}
      odds={<><RefreshOdds match={targetOfFootball(d).match} focus={p.id.split('#')[0]} /><PickOdd price={p.price} book={p.book} fair={p.fair} onAdd={() => onAdd(d, raw)} /><SaveStar pick={footballPlanPick(d, p)} /></>}
      note={k && <NewsHint k={k} />} />
  );
}

// ---------- Escáner de líneas ----------
// Todas las líneas que calcula el modelo de los partidos del día con cuotas, de más a menos valor, con filtro por tipo de mercado,
// cuota mínima y "sólo con valor". El tipo sale de la familia ("1.ª parte · Total de goles" → "Total de goles"; "Goles de X" → "Goles de equipo")
const kindOf = (family: string) => {
  const f = family.replace(/^1\.ª parte · /, '');
  return /^Goles de /.test(f) ? 'Goles de equipo' : f;
};
function LineScanner({ date, onOpen, book }: { date: string; onOpen: (id: string) => void; book: PickBook }) {
  const addPick = useFootballAdd();
  const [kind, setKind] = useState('');
  const [minPrice, setMinPrice] = useState(1.5);
  const [onlyValue, setOnlyValue] = useState(true);
  const [limit, setLimit] = useState(40);
  const q = useQuery({ queryKey: ['football', 'picks-lines', date, book], queryFn: () => window.api.football.picksLines(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  const started = useStarted();
  const rows = (q.data ?? []).filter(r => !started.has(r.id));
  const kinds = [...new Set(rows.map(r => kindOf(r.pick.family)))].sort();
  const shown = rows.filter(r => (!kind || kindOf(r.pick.family) === kind) && r.pick.price >= minPrice && (!onlyValue || verdictOf(r.pick.ev, r.pick.rel.score) === 'BET'));
  const news = useTeamNews('football', [...new Set(rows.flatMap(r => newsKeys(r)))]).data;
  const asDay = (r: FootballLineRow): FootballDayPick => ({ id: r.id, league: r.league, leagueName: r.leagueName, date: r.date, home: r.home, away: r.away, top: r.pick, value: null, hard: null });
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={kind} onChange={e => { setKind(e.target.value); setLimit(40); }} aria-label="Tipo de mercado" className="h-8 w-auto">
          <option value="">Todos los mercados</option>
          {kinds.map(k => <option key={k} value={k}>{k}</option>)}
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">Cuota mínima
          <input type="number" step="0.05" min="1" value={minPrice} onChange={e => { setMinPrice(Number(e.target.value) || 1); setLimit(40); }}
            className="h-8 w-16 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100" />
        </label>
        <button role="switch" aria-checked={onlyValue} onClick={() => { setOnlyValue(v => !v); setLimit(40); }} className={chip(onlyValue)}>Sólo con valor</button>
      </div>
      {q.isLoading ? <Loading label="Calculando las líneas…" /> : q.error ? <ErrorBox error={q.error} /> : !rows.length
        ? <Empty>{book === 'all' ? 'Ese día no hay partidos con cuotas leídas todavía.' : `Ese día no hay partidos con cuotas de ${book} todavía. Elige «Todas» en Casa para ver las de las demás casas.`}</Empty>
        : (
          <TvFrame>
            <TvHeader title="Líneas" sub={`${shown.length} de ${rows.length} líneas calculadas`} />
            {shown.length ? shown.slice(0, limit).map(r => <BoardRow key={`${r.id}|${r.pick.id}`} d={asDay(r)} p={r.pick} onOpen={onOpen} onAdd={(d, p) => addPick(d, p)} news={news} />)
              : <p className="px-3 py-3 text-[13px] text-zinc-400">Ninguna con esos filtros.</p>}
            {shown.length > limit && <button onClick={() => setLimit(l => l + 40)} className="w-full cursor-pointer border-t border-zinc-800 py-2 text-xs text-zinc-400 transition hover:text-zinc-100">Ver más ({shown.length - limit})</button>}
            <p className="border-t border-white/10 px-3 py-1.5 text-[11px] text-zinc-400">
              Son estimaciones: mezclan el modelo de goles con las casas, y las casas pesan más. Se descartan las que se alejan mucho de la casa o tienen poca fiabilidad.
            </p>
          </TvFrame>
        )}
    </div>
  );
}

// Las del día: de cada partido, la más fiable, la mejor equilibrada y la más complicada, en pestañas
const DAY_TIERS: TierDef<'top' | 'mid' | 'hard'>[] = [
  { value: 'top', label: 'La más fiable de cada partido', short: 'Más fiables', hint: 'Una por partido, de la más probable a la menos' },
  { value: 'mid', label: 'Equilibradas', short: 'Equilibradas', hint: 'La mejor de cada partido con probabilidad de 45 a 60 % (cuotas de 1,60 a 2,20 más o menos), de más a menos valor' },
  { value: 'hard', label: 'Más complicadas', short: 'Complicadas', hint: 'La más complicada de cada partido, de la de más valor a la de menos' }
];

function FootballPicksPageInner({ days, onOpen }: { days: { value: string; label: string }[]; onOpen: (id: string) => void }) {
  const [date, setDate] = useState(days[0].value);
  const [view, setView] = useState<'best' | 'combos' | 'lines'>('best');
  const [book, setBook] = usePickBook('football');
  const addPick = useFootballAdd();
  // Con «Todas», la misma consulta que la columna de la lista de partidos (footballDayQuery)
  const q = useQuery({ queryKey: book === 'all' ? ['football', 'picks-day', date] : ['football', 'picks-day', date, book], queryFn: () => window.api.football.picksDay(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  const started = useStarted();
  const data = (q.data ?? []).filter(d => !started.has(d.id));
  const tops = data.filter(d => d.top).sort((x, y) => y.top!.p - x.top!.p);
  const mid = data.filter(d => d.mid).sort((x, y) => y.mid!.ev - x.mid!.ev);
  const hard = data.filter(d => d.hard).sort((x, y) => y.hard!.ev - x.hard!.ev);
  const add = (d: FootballDayPick, p: FootballPick) => addPick(d, p);
  const news = useTeamNews('football', data.flatMap(newsKeys)).data;
  // La más fiable del día va en grande, arriba, y no se repite en su lista
  const best = tops[0] ? pickNews(tops[0].top!, tops[0], news) : null;
  const card = (x: { d: FootballDayPick; p: FootballPick }) => {
    const { p, k } = pickNews(x.p, x.d, news);
    return <FootballPickCard m={x.d} p={p} onAdd={() => add(x.d, x.p)} onOpen={() => onOpen(x.d.id)} context={contextOf(x.d, p)} save={footballPlanPick(x.d, p)} note={k?.player ? <NewsHint k={k} /> : undefined}
      tools={<RefreshOdds match={targetOfFootball(x.d).match} focus={p.id.split('#')[0]} className="h-10 w-7" />} />;
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {days.map(d => (
          <button key={d.value} onClick={() => setDate(d.value)} aria-pressed={date === d.value} className={chip(date === d.value)}>
            {d.label}
          </button>
        ))}
        <span className="ml-auto flex flex-wrap items-center gap-2">
        <BookSelect value={book} onChange={setBook} />
        <span className={segWrap}>
          <button onClick={() => setView('best')} aria-pressed={view === 'best'} className={seg(view === 'best')}>Mejores</button>
          <button onClick={() => { setView('combos'); countScreen('combinadas', 'football'); }} aria-pressed={view === 'combos'} aria-label="Combinadas de jugadores" className={seg(view === 'combos')}><span className="sm:hidden">Combinadas</span><span className="hidden sm:inline">Combinadas de jugadores</span></button>
          <button onClick={() => setView('lines')} aria-pressed={view === 'lines'} className={seg(view === 'lines')}>Todas las líneas</button>
        </span>
        </span>
      </div>
      {view === 'lines' ? <LineScanner date={date} onOpen={onOpen} book={book} /> : view === 'combos' ? <FootballPlayerCombos date={date} book={book} /> : q.isLoading ? <Loading label="Calculando las recomendaciones…" /> : q.error ? <ErrorBox error={q.error} /> : !data.length
        ? <Empty>{book === 'all' ? 'Ese día no hay partidos con cuotas leídas todavía, y sin ellas no se puede recomendar nada. El lector las trae unas horas antes de cada partido.' : `Ese día no hay partidos con cuotas de ${book} todavía. Elige «Todas» en Casa para ver las de las demás casas.`}</Empty>
        : (
          <TvFrame>
            <TvHeader title={<PicksTitle />} sub={`${data.length} ${data.length === 1 ? 'partido' : 'partidos'} con cuotas${book !== 'all' ? ` de ${book}` : ''}`}>
              <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:gap-y-1">
                <TvStat label="Con valor" value={[...tops.map(d => d.top!), ...mid.map(d => d.mid!), ...hard.map(d => d.hard!)].filter(p => verdictOf(p.ev, p.rel.score) === 'BET').length} sub="valor 2 % o más" />
              </div>
            </TvHeader>
            {best && <>
              <TvBand>La más fiable del día</TvBand>
              <FootballTopPick m={tops[0]} p={best.p} sub={<>{tops[0].home.short || tops[0].home.name} - {tops[0].away.short || tops[0].away.name} · {tops[0].leagueName}, {esTime(tops[0].date)} · </>}
                onOpen={() => onOpen(tops[0].id)} onAdd={() => add(tops[0], tops[0].top!)} save={footballPlanPick(tops[0], best.p)} tools={<RefreshOdds match={targetOfFootball(tops[0]).match} focus={best.p.id.split('#')[0]} />}
                below={<><PickWhy p={best.p.p} ev={best.p.ev} rel={best.p.rel.score} by="reliability" className="px-1" /><NewsHint k={best.k} className="px-1" /></>} />
            </>}
            <TierTabs tiers={DAY_TIERS} lists={{ top: tops.slice(1).map(d => ({ d, p: d.top! })), mid: mid.map(d => ({ d, p: d.mid! })), hard: hard.map(d => ({ d, p: d.hard! })) }} remember="football-picks-day-tier" empty="Ninguna que merezca la pena." cards={SMALL_LIST} page={12}
              keyOf={x => `${x.d.id}|${x.p.id}`} row={card} />
            <p className="border-t border-white/10 px-3 py-1.5 text-[11px] text-zinc-400">
              Es una estimación, no una garantía: mezcla un modelo de goles con las casas, y las casas pesan más. En la ficha de cada partido están todas sus recomendaciones.
            </p>
          </TvFrame>
        )}
    </div>
  );
}

// Las del día: la lista de partidos las enseña debajo, si hay alguna
export const footballDayQuery = (date: string) => ({
  queryKey: ['football', 'picks-day', date], queryFn: () => window.api.football.picksDay(date), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false
});

// Las mejores del día, debajo de la lista de partidos: cinco, el resto al pulsar y el enlace a la pantalla Recomendaciones
function FootballDayPicksInner({ date, onOpen, onAll }: { date: string; onOpen: (id: string) => void; onAll?: () => void }) {
  const [all, setAll] = useState(false);
  const q = useQuery(footballDayQuery(date));
  const started = useStarted();
  const data = (q.data ?? []).filter(d => !started.has(d.id));
  if (!data.length) return null;
  // Sólo lo que tiene valor: antes iba la más fiable de cada partido, con valores de −0,9 % a −5,4 %
  const good = data.flatMap(d => (d.value ? [{ ...d, top: d.value }] : [])).sort((x, y) => y.top.p - x.top.p);
  const list = all ? good : good.slice(0, 5);
  const row = (d: FootballDayPick & { top: FootballPick }) => (
    <button key={d.id} onClick={() => onOpen(d.id)} title={`${d.top.market}: ${d.top.selection}. ${d.top.why}`} className="flex w-full cursor-pointer items-center gap-3 border-b border-zinc-800 px-4 py-2.5 text-left transition last:border-0 hover:bg-zinc-800/40">
      {faceOf(d, d.top)}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] font-semibold leading-[17px] text-zinc-50">{d.top.title}</span>
        <span className="block truncate text-xs text-zinc-500"><span className="tnum">{esTime(d.date)}</span> · {d.home.short || d.home.name} - {d.away.short || d.away.name} · {d.leagueName}</span>
      </span>
      <PickNums p={d.top.p} ev={d.top.ev} good={verdictOf(d.top.ev, d.top.rel.score) === 'BET'} />
      <PickOddText price={d.top.price} book={d.top.book} />
      <ChevronRight size={14} className="shrink-0 text-zinc-600" />
    </button>
  );
  return (
    <TvFrame>
      <TvBand>Recomendaciones del día</TvBand>
      {!good.length && <NoValueToday what="partidos" />}
      {list.map(row)}
      {good.length > 5 && (
        <button onClick={() => setAll(v => !v)} className="w-full cursor-pointer border-t border-zinc-800 px-4 py-2 text-left text-[13px] text-amber-400 hover:underline">
          {all ? 'Ver menos' : `Ver las ${good.length}`}
        </button>
      )}
      {onAll && <button onClick={onAll} className="w-full cursor-pointer border-t border-zinc-800 py-2 text-xs text-zinc-400 transition hover:text-zinc-100">Ver todas las recomendaciones</button>}
    </TvFrame>
  );
}

// Sin cuenta, en su lugar sale cómo conseguirlas (las recomendaciones piden cuenta: gateway/public.js)
export const FootballPicksPanel = memberOnly(FootballPicksPanelInner, 'las recomendaciones del modelo');
export const FootballPicksPage = memberOnly(FootballPicksPageInner, 'las recomendaciones del modelo');
export const FootballDayPicks = memberOnly(FootballDayPicksInner, 'las recomendaciones del modelo', true);
