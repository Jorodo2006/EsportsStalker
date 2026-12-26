// Las pantallas de la app, cada una en su trozo de JavaScript (React.lazy): al entrar sólo se baja la que se abre. Una nueva va aquí y en
// App.tsx, con la forma de su hueco en components/Skeletons.tsx. No importes una pantalla directamente desde otro sitio: volvería al trozo inicial
import { lazyPage } from '@/lib/lazy-page';
import type { Route, View } from '@/lib/route';
import type { Sport } from '@/lib/types';

export const MATCHES = {
  lol: lazyPage(() => import('./MatchesView')),
  basket: lazyPage(() => import('./BasketMatches')),
  tennis: lazyPage(() => import('./TennisMatches')),
  football: lazyPage(() => import('./FootballMatches')),
  mma: lazyPage(() => import('./MmaFights'))
};
export const PLAYERS = {
  lol: lazyPage(() => import('./PlayersView')),
  basket: lazyPage(() => import('./BasketPlayers')),
  tennis: lazyPage(() => import('./TennisPlayers')),
  football: lazyPage(() => import('./FootballStandings')),
  mma: lazyPage(() => import('./MmaFighters'))
};
export const BetsView = lazyPage(() => import('./BetsView'));
export const PlanView = lazyPage(() => import('./PlanView'));
export const SurebetsView = lazyPage(() => import('./SurebetsView'));
export const RankingView = lazyPage(() => import('./RankingView'));
export const FriendsView = lazyPage(() => import('./FriendsView'));
export const AccountView = lazyPage(() => import('./AccountView'));
export const LegalView = lazyPage(() => import('./LegalView'));
export const SettingsView = lazyPage(() => import('./SettingsView'));
export const AdminView = lazyPage(() => import('./AdminView'));
export const TelegramView = lazyPage(() => import('./TelegramView'));

const COMMON: Partial<Record<View, { preload: () => void }>> = {
  bets: BetsView, plan: PlanView, surebets: SurebetsView, ranking: RankingView, friends: FriendsView, account: AccountView,
  legal: LegalView, settings: SettingsView, admin: AdminView, telegram: TelegramView
};
// Adelanta la pantalla a la que se va: al arrancar, mientras se mira la sesión, y al pasar por el menú
export const preloadPage = (view: View, app: Sport) => (view === 'matches' ? MATCHES[app] : view === 'players' ? PLAYERS[app] : COMMON[view])?.preload();
export const preloadRoute = (r: Route) => preloadPage(r.view, r.app);
