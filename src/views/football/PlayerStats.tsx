// Ficha de un jugador en el partido de fútbol: sus estadísticas y sus tiros.
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/format';
import type { FootballShot, FootballTeam } from '@/lib/types';
import { themeOf } from '@/components/football';
import { CabeceraFicha, type FichaDato } from '@/components/CabeceraFicha';
import { Dialog, Empty, Loading, TeamLogo } from '@/components/ui';
import { Panel } from '@/components/viz';
import { baseOf, posEs, type LineupPlayer } from './shared';
import { HalfPitchShots } from './Shots';



// ---------- estadísticas de un jugador en el partido ----------
// Las da la API core de ESPN con sus nombres en inglés. Cada fila es un dato, o "acertados de intentados" con su porcentaje
type StatRow = { label: string; key: string; of?: string; dec?: number; signed?: boolean; plus?: string };
const STAT_GROUPS: { title: string; keeper?: boolean; rows: StatRow[] }[] = [
  {
    title: 'Ataque', rows: [
      { label: 'Goles', key: 'totalGoals' }, { label: 'Asistencias', key: 'goalAssists' },
      { label: 'Goles esperados (xG)', key: 'expectedGoals', dec: 2 }, { label: 'Tiros', key: 'totalShots' },
      { label: 'Tiros a puerta', key: 'shotsOnTarget' }, { label: 'Tiros fuera', key: 'shotsOffTarget' }, { label: 'Tiros al palo', key: 'shotsOnPost' },
      { label: 'Ocasiones claras falladas', key: 'bigChanceMissed' }, { label: 'Toques en el área rival', key: 'touchesInOppBox' },
      { label: 'Fueras de juego', key: 'offsides' }
    ]
  },
  {
    title: 'Regate y duelos', rows: [
      { label: 'Regates completados', key: 'wonContest', of: 'totalContest' }, { label: 'Conducciones progresivas', key: 'progressiveCarries' },
      { label: 'Duelos ganados', key: 'duelsWon', of: 'duels' }, { label: 'Duelos en el suelo ganados', key: 'groundDuelsWon', of: 'groundDuels' },
      { label: 'Duelos aéreos ganados', key: 'aerialsWon', of: 'aerialsWon', plus: 'aerialsLost' }, { label: 'Toques', key: 'touches' },
      { label: 'Pérdidas', key: 'turnover' }, { label: 'Faltas recibidas', key: 'foulsSuffered' }
    ]
  },
  {
    title: 'Defensa', rows: [
      { label: 'Entradas ganadas', key: 'effectiveTackles', of: 'totalTackles' }, { label: 'Intercepciones', key: 'interceptions' },
      { label: 'Tiros bloqueados', key: 'blockedShots' }, { label: 'Despejes', key: 'totalClearance' }, { label: 'Recuperaciones', key: 'ballRecovery' },
      { label: 'Balones ganados en campo rival', key: 'possWonAtt3rd' }, { label: 'Faltas cometidas', key: 'foulsCommitted' },
      { label: 'Amarillas', key: 'yellowCards' }, { label: 'Rojas', key: 'redCards' }, { label: 'Goles en propia puerta', key: 'ownGoals' }
    ]
  },
  {
    title: 'Pase', rows: [
      { label: 'Pases completados', key: 'accuratePasses', of: 'totalPasses' },
      { label: 'Pases en el último tercio', key: 'successfulFinalThirdPasses', of: 'totalFinalThirdPasses' },
      { label: 'Pases de tiro', key: 'shotAssists' }, { label: 'Ocasiones claras creadas', key: 'bigChanceCreated' },
      { label: 'Asistencias esperadas (xA)', key: 'expectedAssists', dec: 2 }, { label: 'Centros', key: 'accurateCrosses', of: 'totalCrosses' },
      { label: 'Balones largos', key: 'accurateLongBalls', of: 'totalLongBalls' }
    ]
  },
  {
    title: 'Portería', keeper: true, rows: [
      { label: 'Paradas', key: 'saves' }, { label: 'Tiros a puerta recibidos', key: 'shotsOnGoalAgainst' }, { label: 'Goles encajados', key: 'goalsConceded' },
      { label: 'Goles evitados', key: 'goalsPrevented', dec: 2, signed: true }, { label: 'Salidas fuera del área', key: 'accurateKeeperSweeper', of: 'totalKeeperSweeper' },
      { label: 'Centros atrapados', key: 'crossesCaught' }, { label: 'Despejes de puños', key: 'punches' },
      { label: 'Penaltis parados', key: 'penaltyKicksSaved', of: 'penaltyKicksFaced' }
    ]
  }
];
const fmtStat = (v: number, dec = 0, signed = false) => `${signed && v > 0 ? '+' : ''}${v.toFixed(dec).replace('.', ',')}`;

// Una fila de estadística. En las de "acertados de intentados", una barra con el porcentaje en el color del equipo
function StatLine({ row, s, color }: { row: StatRow; s: Record<string, number>; color: string }) {
  const v = s[row.key] ?? 0;
  const total = row.of ? (s[row.of] ?? 0) + (row.plus ? s[row.plus] ?? 0 : 0) : null;
  const zero = total != null ? total === 0 : v === 0;
  const share = total ? v / total : 0;
  return (
    <div className="flex h-8 items-center gap-3 px-4 text-[13px]">
      <span className={cn('min-w-0 flex-1 truncate', zero ? 'text-zinc-500' : 'text-zinc-300')}>{row.label}</span>
      {total != null && total > 0 && (
        <span className="flex items-center gap-2">
          <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800 sm:block"><span className="bar-grow block h-full rounded-full" style={{ width: `${share * 100}%`, background: color }} /></span>
          <span className="w-9 text-right text-xs text-zinc-400 tnum">{Math.round(share * 100)} %</span>
        </span>
      )}
      <span className={cn('min-w-10 text-right font-semibold tnum', zero ? 'text-zinc-600' : 'text-zinc-50')}>
        {total != null ? `${fmtStat(v)}/${fmtStat(total)}` : fmtStat(v, row.dec, row.signed)}
      </span>
    </div>
  );
}


// ---------- ficha del jugador en el partido ----------
// La cabecera es la de las fichas de MMA y tenis (CabeceraFicha, desde el 31-12-2026, Hugo): la franja del color del equipo con la
// foto, el nombre con el escudo y sus cifras principales debajo; luego su mapa de tiros y las estadísticas por grupos
export type Selected = { p: LineupPlayer; t: FootballTeam; fill: string; ink: string };

// live: el partido está en juego; entonces sus cifras se vuelven a pedir cada 30 s con la ficha abierta (los tiros ya llegan
// con la ficha del partido, que se refresca cada 20 s)
export function PlayerStatsDialog({ sel, matchId, shots, live, onClose }: { sel: Selected | null; matchId: string; shots: FootballShot[]; live: boolean; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['football', 'playerStats', matchId, sel?.t.id, sel?.p.id], enabled: !!sel?.p.id,
    queryFn: () => window.api.football.playerStats(matchId, sel!.t.id, sel!.p.id), staleTime: live ? 20e3 : 60e3, retry: false,
    refetchInterval: live ? 30_000 : false
  });
  const photo = useQuery({
    queryKey: ['football', 'photo', sel?.p.id || sel?.p.name], enabled: !!sel,
    queryFn: () => window.api.football.photo(sel!.p.id, sel!.p.name, sel!.t.name), staleTime: Infinity, retry: false
  });
  if (!sel) return null;
  const { p, t } = sel;
  const s = q.data ?? {};
  const keeper = baseOf(p.pos) === 'G' || baseOf(p.pos) === 'GK';
  const color = themeOf(t)?.mark ?? '#e4e4e7';
  const mine = shots.filter(x => x.player === p.name && x.team === t.id);
  // Lo principal arriba: para el portero, sus paradas; para el resto, goles, tiros y xG. Mientras cargan, sin cifras
  const kpis: FichaDato[] = !q.data ? [] : [
    { label: 'Minutos', value: s.minutes != null ? `${Math.round(s.minutes)}'` : '–' },
    ...(keeper
      ? [{ label: 'Paradas', value: fmtStat(s.saves ?? 0) }, { label: 'Encajados', value: fmtStat(s.goalsConceded ?? 0) },
        { label: 'Goles evitados', value: fmtStat(s.goalsPrevented ?? 0, 2, true) }]
      : [{ label: 'Goles', value: fmtStat(s.totalGoals ?? 0), sub: (s.goalAssists ?? 0) ? `y ${fmtStat(s.goalAssists ?? 0)} asist.` : undefined },
        { label: 'Tiros', value: fmtStat(s.totalShots ?? 0), sub: `${fmtStat(s.shotsOnTarget ?? 0)} a puerta` },
        { label: 'xG', value: fmtStat(s.expectedGoals ?? 0, 2), sub: 'goles esperados' }])
  ];
  // La franja, un punto más apagada que la camiseta (en algunos equipos es un color muy vivo); el texto es blanco, así que una camiseta
  // clara (la letra de su dorsal es oscura) se oscurece del todo para que se lea
  const banda = `color-mix(in srgb, ${sel.fill} ${/^#f/i.test(sel.ink) ? 72 : 30}%, #1c1c21)`;
  const groups = STAT_GROUPS.filter(g => !g.keeper || keeper).sort((x, y) => Number(!!y.keeper) - Number(!!x.keeper));
  return (
    <Dialog open onClose={onClose} wide title={<span className="text-sm font-medium text-zinc-400">Su partido</span>}>
      <div className="flex flex-col gap-3">
        <CabeceraFicha color={banda} photo={photo.data?.url} name={p.name} stats={kpis}
          badge={<span className="grid shrink-0 place-items-center rounded-md bg-white/90 p-0.5"><TeamLogo src={t.logo} name={t.abbr} size={20} /></span>}
          sub={[t.name, posEs(p.pos), `Dorsal ${p.number}`, p.starter ? 'Titular' : 'Suplente'].filter(Boolean).join(' · ')} />

        {q.isLoading ? <Loading label="Cargando sus estadísticas…" /> : q.error ? <Empty>{(q.error as Error).message}</Empty> : <>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {!!mine.length && (
              <Panel title="Sus tiros">
                <div className="p-3 sm:p-4"><HalfPitchShots shots={mine} /></div>
              </Panel>
            )}
            {groups.map(g => (
              <Panel key={g.title} title={g.title}>
                <div className="divide-y divide-zinc-800/60">{g.rows.map(r => <StatLine key={r.key + r.label} row={r} s={s} color={color} />)}</div>
              </Panel>
            ))}
          </div>
          <p className="text-xs text-zinc-500">Datos de ESPN. Los goles esperados (xG) miden la calidad de sus tiros: cuántos goles marcaría de media un jugador cualquiera con esas ocasiones.</p>
        </>}
      </div>
    </Dialog>
  );
}
