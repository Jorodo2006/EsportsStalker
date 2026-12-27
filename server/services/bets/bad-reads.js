// Las líneas que salieron de una lectura equivocada de una casa (tabla bets.bad_reads, migración 039): se conservan, pero no cuentan en el
// acierto, el reajuste ni la vigilancia. Condición de SQL para bets.predictions y bets.published_picks, sin alias en la consulta
const badRead = (table, at) => `EXISTS (SELECT 1 FROM bets.bad_reads b WHERE b.match = ${table}.match AND b.key = ${table}.key AND b.out = ${table}.out
  AND b.book = ${table}.book AND ${table}.${at} <= b.until)`;
const BAD_PREDICTION = badRead('predictions', 'last_at'), BAD_PUBLISHED = badRead('published_picks', 'published_at');

module.exports = { BAD_PREDICTION, BAD_PUBLISHED };
