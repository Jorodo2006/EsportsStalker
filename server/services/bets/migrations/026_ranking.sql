-- Ranking de apostadores (ranking.js): sólo cuentan las apuestas comprobadas, las que se apuntaron antes de la hora del partido,
-- las resolvió solas el resolvedor (settle.js) y nadie cambió después de empezar.
-- edited_at: la última vez que el usuario cambió algo que decide la apuesta (cuota, importe, resultado, selección…; no las notas
--   ni la casa). Lo pone store.js (writeBet), nunca el resolvedor.
-- kickoff: la hora real del partido (el primero de una combinada), del servicio de su deporte al resolverla.
-- checked: comprobada. La pone el resolvedor al dejarla resuelta y la quita cualquier cambio del usuario.
ALTER TABLE bets.bets ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE bets.bets ADD COLUMN IF NOT EXISTS kickoff timestamptz;
ALTER TABLE bets.bets ADD COLUMN IF NOT EXISTS checked boolean NOT NULL DEFAULT false;
UPDATE bets.bets SET edited_at = created_at WHERE edited_at IS NULL;
ALTER TABLE bets.bets ALTER COLUMN edited_at SET DEFAULT now();
ALTER TABLE bets.bets ALTER COLUMN edited_at SET NOT NULL;
CREATE INDEX IF NOT EXISTS bets_checked_idx ON bets.bets (user_id, kickoff) WHERE checked;

-- Las de antes del ranking: comprobadas si las resolvió el resolvedor y se apuntaron antes de la hora que guardó el cupón. Sin
-- edited_at de verdad (las del resolvedor también tocaban updated_at), se toma la de alta: entonces no había nada que ganar
-- cambiándolas
UPDATE bets.bets b SET checked = true, kickoff = (b.ref->>'start')::timestamptz
WHERE b.status IN ('won', 'lost', 'halfwon', 'halflost', 'cashout') AND b.ref ? 'settled' AND b.ref ? 'start'
  AND b.created_at < (b.ref->>'start')::timestamptz
  AND NOT EXISTS (SELECT 1 FROM bets.bet_legs l WHERE l.bet_id = b.id);
UPDATE bets.bets b SET checked = true, kickoff = x.k
FROM (SELECT bet_id, min((ref->>'start')::timestamptz) AS k, bool_and(ref IS NOT NULL AND ref ? 'settled' AND ref ? 'start') AS ok
      FROM bets.bet_legs GROUP BY bet_id) x
WHERE x.bet_id = b.id AND x.ok AND b.status IN ('won', 'lost') AND b.created_at < x.k;
