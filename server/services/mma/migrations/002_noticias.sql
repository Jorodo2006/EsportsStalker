-- Noticias de MMA (news.js): de ESPN y de RSS de prensa, unidas a los luchadores de los próximos combates. Como en basket.news,
-- teams son los luchadores (su id) y outs, lo que dice de cada uno ([{ name, team, status }]).
-- seen_at: cuándo la vio Sharpex por primera vez (para saber cuánto nos adelantamos a la cuota)
CREATE TABLE mma.news (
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
CREATE INDEX news_teams_idx ON mma.news USING gin (teams);
CREATE INDEX news_published_idx ON mma.news (published);
