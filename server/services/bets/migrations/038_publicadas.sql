-- Las recomendaciones de baloncesto publicadas en la ficha de cada partido (basket/picks.js, src/lib/basket-best.ts), con la cuota y la
-- hora en que se publicaron. Son las únicas que cuentan para el acierto que se enseña. No se pueden cambiar ni borrar: sólo se apunta su
-- resultado, una vez. A diferencia de bets.predictions, que guarda la última cuota y todas las líneas. Sin datos de ningún usuario
CREATE TABLE bets.published_picks (
  id bigserial PRIMARY KEY,
  sport text NOT NULL, match text NOT NULL, key text NOT NULL, out text NOT NULL,
  start timestamptz NOT NULL, event text NOT NULL, league text NOT NULL, title text NOT NULL,
  book text NOT NULL, price numeric NOT NULL, p numeric NOT NULL, p_model numeric, p_market numeric, ev numeric NOT NULL, rel integer NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'won', 'lost', 'void', 'unknown')),
  result text, settled_at timestamptz,
  UNIQUE (match, key, out)
);
CREATE INDEX published_pending_idx ON bets.published_picks (start) WHERE status = 'pending';

CREATE FUNCTION bets.publicadas_fijas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Lo único que se admite: pasar de pendiente a resuelta, con todo lo demás igual
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'pending' AND NEW.status <> 'pending'
      AND to_jsonb(NEW) - ARRAY['status', 'result', 'settled_at'] = to_jsonb(OLD) - ARRAY['status', 'result', 'settled_at'] THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    -- La hora la pone la base de datos, y nada se publica con el partido empezado
    IF NEW.start <= now() THEN RETURN NULL; END IF;
    NEW.published_at := now(); NEW.status := 'pending'; NEW.result := NULL; NEW.settled_at := NULL;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Una recomendación publicada no se puede cambiar ni borrar';
END $$;
CREATE TRIGGER publicadas_fijas BEFORE INSERT OR UPDATE OR DELETE ON bets.published_picks FOR EACH ROW EXECUTE FUNCTION bets.publicadas_fijas();
CREATE TRIGGER publicadas_sin_vaciar BEFORE TRUNCATE ON bets.published_picks FOR EACH STATEMENT EXECUTE FUNCTION bets.publicadas_fijas();
