-- Noticias de tenis (news.js): de ESPN y de RSS de prensa, unidas a los tenistas de los próximos partidos. Como en mma.news,
-- teams son los tenistas (su id de ESPN o «n:<nombre>») y outs, lo que dice de cada uno ([{ name, team, status }]).
-- seen_at: cuándo la vio Sharpex por primera vez (para saber cuánto nos adelantamos a la cuota)
CREATE TABLE tennis.news (
  id        text PRIMARY KEY,
  source    text NOT NULL,
  url       text NOT NULL,
  title     text NOT NULL,
  summary   text NOT NULL DEFAULT '',
  published timestamptz NOT NULL,
  seen_at   timestamptz NOT NULL DEFAULT now(),
  teams     text[] NOT NULL DEFAULT '{}',
  players   text[] NOT NULL DEFAULT '{}',
  tags      text[] NOT NULL DEFAULT '{}',
  outs      jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX news_teams_idx ON tennis.news USING gin (teams);
CREATE INDEX news_published_idx ON tennis.news (published);
