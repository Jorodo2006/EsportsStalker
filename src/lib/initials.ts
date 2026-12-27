// Las iniciales de quien no tiene foto: la del nombre y la del primer apellido. «Trey Murphy III» es TM, no TI
const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i, PARTICLE = /^(de|del|da|dos|di|la|van|von|der|den|le)$/i;
export function initialsOf(name: string): string {
  const [first, ...rest] = name.split(/\s+/).filter(Boolean), last = rest.filter(w => !SUFFIX.test(w));
  return `${first?.[0] ?? ''}${(last.find(w => !PARTICLE.test(w)) ?? last[0])?.[0] ?? ''}`.toUpperCase();
}
