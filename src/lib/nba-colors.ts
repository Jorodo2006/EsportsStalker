// Los colores de los 30 equipos de la NBA para sus partidos, por su id de ESPN, elegidos por el equipo (27-12-2026): el fondo, sus dos luces, la
// franja del borde y el alternativo, que lleva el visitante cuando los dos se parecen: su color de verdad (second) y ese color oscurecido
// para que se lea el blanco (alt). El de las barras sale de los colores de ESPN o de second (basket-colors.ts)
import type { TeamKit } from './types';

const kit = (base: string, l1: string, l2: string, strip: [string, string, string], second: string, alt: string): TeamKit => ({ base, lights: [l1, l2], strip, second, alt });
export const NBA_KITS: Record<string, TeamKit> = {
  '1': kit('#4b0915', '#f0354f', '#f0a92e', ['#e03a3e', '#ffffff', '#fdb927'], '#26282a', '#26282a'), // ATL
  '2': kit('#00381f', '#12a150', '#c9a45c', ['#007a33', '#ffffff', '#ba9653'], '#000000', '#17171a'), // BOS
  '3': kit('#0b2347', '#c8102e', '#c8a25a', ['#0b2347', '#c8a25a', '#d3203a'], '#c8102e', '#8c0b20'), // NO
  '4': kit('#5c0a1e', '#f0304f', '#9c9ca6', ['#ce1141', '#ffffff', '#0a0a0c'], '#000000', '#17171a'), // CHI
  '5': kit('#45061f', '#c23a63', '#d6aa6c', ['#860038', '#fdbb30', '#0b1f3f'], '#041e42', '#0a2850'), // CLE
  '6': kit('#062a5e', '#1e8be0', '#b8c4ca', ['#0064b1', '#ffffff', '#8d9aa3'], '#b8c4ca', '#4d5860'), // DAL
  '7': kit('#0b1c33', '#d0344a', '#fec524', ['#0e2240', '#fec524', '#b3243c'], '#8b2131', '#7a1c2a'), // DEN
  '8': kit('#14306e', '#e0304a', '#5b8de8', ['#1d428a', '#ffffff', '#c8102e'], '#c8102e', '#8c0b20'), // DET
  '9': kit('#142f6b', '#3f74e0', '#fdc33a', ['#1d428a', '#ffffff', '#fdb927'], '#fdb927', '#7a5a08'), // GS
  '10': kit('#570712', '#f0344f', '#b9bec4', ['#ce1141', '#ffffff', '#c4ced4'], '#000000', '#17171a'), // HOU
  '11': kit('#0a2142', '#3f78c9', '#fdbb30', ['#0c2d62', '#fdbb30', '#bec0c2'], '#bec0c2', '#54585c'), // IND
  '12': kit('#101c4a', '#e0304a', '#5ea2e0', ['#12173f', '#ffffff', '#c8102e'], '#c8102e', '#8c0b20'), // LAC
  '13': kit('#351659', '#8a4fd0', '#fdb927', ['#552583', '#ffffff', '#fdb927'], '#fdb927', '#7a5a08'), // LAL
  '14': kit('#40040f', '#e8304a', '#f9a01b', ['#98002e', '#ffffff', '#f9a01b'], '#000000', '#17171a'), // MIA
  '15': kit('#0b3320', '#2f9e5f', '#eee1c6', ['#00471b', '#eee1c6', '#0077c0'], '#0077c0', '#00548a'), // MIL
  '16': kit('#0e2a47', '#2f86c9', '#79bc43', ['#236192', '#ffffff', '#78be20'], '#78be20', '#3d6310'), // MIN
  '17': kit('#161618', '#e9e9ee', '#8f8f9c', ['#050506', '#ffffff', '#050506'], '#777d84', '#565b61'), // BKN
  '18': kit('#0f3470', '#2f7be0', '#f58426', ['#1d62b8', '#ffffff', '#f58426'], '#f58426', '#93480c'), // NY
  '19': kit('#07337a', '#2f8af0', '#a9b4bd', ['#0077c0', '#ffffff', '#0a0a0c'], '#000000', '#17181a'), // ORL
  '20': kit('#10316f', '#e0304a', '#4f8fe8', ['#1d62b8', '#ffffff', '#ed174c'], '#ed174c', '#8f0e2e'), // PHI
  '21': kit('#2a1458', '#e56020', '#f9a01b', ['#3b2a86', '#e56020', '#f9ad1b'], '#e56020', '#983c0e'), // PHX
  '22': kit('#3d0a10', '#e8404a', '#a9adb3', ['#e03a3e', '#ffffff', '#0a0a0c'], '#a9adb3', '#54585d'), // POR
  '23': kit('#37195a', '#9a5fd6', '#a3b0b8', ['#5a2d81', '#ffffff', '#7d8a92'], '#63727a', '#4a565c'), // SAC
  '24': kit('#24272b', '#c4ced4', '#7d8890', ['#0a0a0c', '#c4ced4', '#ffffff'], '#c4ced4', '#59636a'), // SA
  '25': kit('#054468', '#1fa2ef', '#f0583a', ['#007ac1', '#ffffff', '#ef3b24'], '#ef3b24', '#9c2412'), // OKC
  '26': kit('#2c0a57', '#79a3dc', '#a56be8', ['#4e008e', '#ffffff', '#79a3dc'], '#79a3dc', '#2f588f'), // UTAH
  '27': kit('#0a2347', '#e8304a', '#c4ced4', ['#002b5c', '#ffffff', '#e31837'], '#e31837', '#920f23'), // WSH
  '28': kit('#520a1c', '#e8305a', '#a9a2c0', ['#ce1141', '#ffffff', '#6b4fa0'], '#000000', '#17171a'), // TOR
  '29': kit('#22345c', '#7fa3e6', '#f5b112', ['#5d76a9', '#12173f', '#f5b112'], '#707271', '#54565a'), // MEM
  '30': kit('#063e49', '#5a3fc0', '#00aed3', ['#00aed3', '#ffffff', '#3b2a86'], '#1d1160', '#4a2596'), // CHA
};
