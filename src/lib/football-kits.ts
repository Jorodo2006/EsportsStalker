// El color de cada equipo de las cinco grandes ligas y la Segunda, por su id de ESPN: el de su camiseta de casa y el segundo, que se pone cuando el rival
// se le parece. Los de ESPN no valían (el Oviedo y el Albacete en rojo, el Parma y el Burgos en negro, y «000000» en los que no sabe). Contrastados en
// diciembre de 2026 con las equipaciones de la 2026-27 de Wikipedia. En las de rayas va el color que más se le conoce, y el blanco de segundo.
// Van en negro sólo los que visten de negro o de blanco y negro: Newcastle, Juventus, Udinese, Venezia, Frankfurt, Elversberg, Angers y Castellón
const W = 'ffffff', K = '17171a';
export const KITS: Record<string, [string, string]> = {
  // LaLiga
  83: ['7a0d37', '1d3f94'], 86: [W, '2b2d6e'], 1068: ['cb3524', W], 244: ['00954c', W], 243: [W, 'd81e2c'], 93: ['d5122c', W], 102: ['ffdd1f', '0b5aa6'], 89: ['0f5fb5', W],
  96: ['0a4fa3', W], 88: ['2a66bd', W], 101: [W, 'd81e2c'], 87: [W, '0a7a45'], 90: ['1b5fb8', W], 97: ['c8102e', '0a2240'], 94: [W, 'f47b20'], 2922: ['0a4da2', 'd2232a'],
  85: ['8ac3ee', '1b3a6b'], 1538: ['1a3f94', 'b00e3b'], 3751: [W, '0a7a3b'], 99: ['4aa3dc', W],
  // Premier
  359: ['e20520', '1b2a5c'], 382: ['99c5ea', '17233f'], 331: ['0b55b0', W], 364: ['c8102e', W], 362: ['670e36', '95bfe5'], 357: [W, 'ffcd00'], 337: ['d5141c', W], 363: ['0a4595', W],
  306: ['f18a01', K], 361: [K, W], 367: [W, '132257'], 349: ['d0021b', K], 393: ['d00b22', W], 368: ['0a3f9e', W], 366: ['e0142a', W], 388: ['7ec4ea', '17233f'],
  360: ['da020e', W], 370: [W, K], 384: ['1b458f', 'c4122e'], 373: ['1c4fa1', W],
  // Serie A
  112: ['7ec8ec', '17233f'], 110: ['0a3a9c', W], 103: ['d00f22', W], 104: ['8e1f2f', W], 2572: ['1c4da1', W], 111: [K, W], 4057: ['ffd91a', '1a4fa0'], 107: ['a21c26', '1a2f55'],
  105: ['1d5ba6', W], 114: ['1090d4', W], 239: ['881f2c', W], 4007: ['d3122e', W], 2925: ['ad122b', '14284f'], 3263: ['a8132c', '0b2b52'], 3997: ['00a55a', K], 113: ['fcd20b', 'd2122e'],
  109: ['50268f', W], 118: [K, W], 17530: [K, 'ef7d22'], 115: [W, 'ffd21a'],
  // Bundesliga
  131: ['d8101c', K], 126: ['d3111c', W], 124: ['ffe600', K], 132: ['d5062b', W], 11420: [W, 'd4133c'], 3841: [W, '0b7a48'], 10388: [K, W], 125: [K, W], 7911: ['1961b5', W],
  137: ['1d9053', W], 122: [W, 'e2001a'], 2950: ['c3141e', W], 134: [W, 'e32219'], 127: [W, '0a4da2'], 3307: ['0b56a4', W], 133: ['0a4595', W], 598: ['d4111b', W], 268: [W, '0b7a48'],
  // Ligue 1
  160: ['0a2454', W], 176: [W, '1d9ad6'], 6851: ['14275e', W], 167: [W, '14377d'], 174: ['e3141f', W], 169: ['d9101f', W], 166: ['d0142c', '1f2a52'], 273: ['f36a10', W], 6997: ['e2001a', W],
  175: ['e4141e', 'ffd400'], 2502: ['cf1126', K], 179: ['5b2a86', W], 2697: ['c8102e', 'f7c600'], 170: ['0b4ea2', W], 180: ['0c7cc4', W], 172: [W, '1b4fa0'], 7868: [K, W], 3236: ['8cc6ec', '0a2454'],
  // Segunda
  4438: [K, W], 6832: ['d8152f', W], 12597: [W, K], 3752: ['1c3c8c', 'a5123b'], 84: ['d8141f', K], 3747: ['c8142f', W], 9812: ['d0142a', W], 8447: ['0a8a43', W], 95: ['6c2a8c', W],
  3788: ['d8141f', W], 98: ['ffe01a', '0b5aa6'], 92: ['0a4da2', W], 11487: ['1a5fb4', W], 245: [W, '0a5fa8'], 7320: ['a0123a', '1c3c8c'], 20179: ['0f1f5c', 'ffd000'], 17534: ['2f78c4', W],
  2737: [W, K], 20983: ['0f5fb5', W], 131858: ['8ac3ee', '1b3a6b'], 3842: ['ffe01a', '0b5aa6'], 5404: [W, K],
  // Los de la WSL que no tienen masculino en estas ligas
  19968: ['0a4ba0', W], 21035: ['d4021d', W]
};
// Los equipos femeninos llevan otro id: el color del masculino de su club
const SAME: Record<string, string> = {
  20091: '83', 21128: '86', 21372: '93', 20093: '1068', 21424: '243', 21374: '94', 21378: '96', 21154: '88', 21145: '90', 21428: '89', 21376: '3752', 21140: '3747', 131393: '245',
  19970: '363', 19257: '382', 20061: '360', 21037: '384', 19976: '331', 19971: '364', 20707: '362', 19973: '359', 19972: '368', 20062: '367'
};
export const kitOf = (id: string): [string, string] | null => KITS[SAME[id] ?? id] ?? null;
