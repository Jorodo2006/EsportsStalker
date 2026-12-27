import { expect, it } from 'vitest';
import { initialsOf } from './initials';

it('la inicial del nombre y la del primer apellido', () => {
  const l = { 'Trey Murphy III': 'TM', 'Michael Porter Jr.': 'MP', 'Luka Doncic': 'LD', 'Carlos Alcaraz Garfia': 'CA', 'Alex de Minaur': 'AM', 'Karl-Anthony Towns': 'KT', 'Nene': 'N', 'Lonnie Walker  IV ': 'LW', '': '' };
  for (const [n, i] of Object.entries(l)) expect(initialsOf(n), n).toBe(i);
});
