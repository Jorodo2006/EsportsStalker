// El dibujo de cada escudo dentro de su imagen: los de ESPN y la Euroliga traen un margen transparente distinto (el de los Pelicans ocupa un
// tercio del alto), y el escudo de fondo de la cabecera va a un ancho fijo del dibujo, no del hueco. Medido con las imágenes el 27-12-2026:
// [izquierda, arriba, ancho, alto, opacidad de fondo], en partes de la imagen. Cuanto más claro es el escudo, menos opacidad (de 0,17 a 0,32)
type Box = readonly [number, number, number, number, number];
const BOX: Record<string, Box> = {
  'nba:1': [.04, .04, .92, .92, .22], 'nba:2': [.04, .04, .92, .92, .23], 'nba:3': [.04, .32, .92, .36, .32], 'nba:4': [.04, .09, .92, .81, .3],
  'nba:5': [.04, .11, .92, .78, .28], 'nba:6': [.04, .04, .92, .92, .3], 'nba:7': [.04, .04, .92, .92, .29], 'nba:8': [.04, .04, .92, .92, .27],
  'nba:9': [.04, .04, .92, .92, .29], 'nba:10': [.15, .04, .69, .92, .31], 'nba:11': [.04, .07, .92, .86, .28], 'nba:12': [.04, .04, .92, .92, .24],
  'nba:13': [.04, .22, .92, .56, .2], 'nba:14': [.06, .04, .87, .92, .31], 'nba:15': [.15, .04, .7, .92, .25], 'nba:16': [.04, .04, .92, .92, .23],
  'nba:17': [.04, .04, .92, .92, .17], 'nba:18': [.04, .12, .92, .75, .24], 'nba:19': [.04, .17, .92, .67, .25], 'nba:20': [.12, .04, .76, .92, .32],
  'nba:21': [.04, .12, .92, .77, .24], 'nba:22': [.08, .04, .84, .92, .31], 'nba:23': [.1, .04, .8, .92, .22], 'nba:24': [.12, .04, .76, .92, .3],
  'nba:25': [.04, .23, .92, .53, .24], 'nba:26': [.04, .19, .92, .63, .32], 'nba:27': [.04, .04, .92, .92, .25], 'nba:28': [.04, .04, .92, .92, .32],
  'nba:29': [.04, .06, .92, .87, .32], 'nba:30': [.02, .04, .96, .92, .24],
  'wnba:3': [.04, .21, .92, .58, .29], 'wnba:5': [.04, .05, .92, .9, .28], 'wnba:6': [.04, .04, .92, .92, .27], 'wnba:8': [.04, .09, .92, .82, .28],
  'wnba:9': [.13, .05, .74, .9, .29], 'wnba:11': [.03, .04, .94, .92, .21], 'wnba:14': [.07, .04, .86, .92, .27], 'wnba:16': [.04, .11, .92, .79, .27],
  'wnba:17': [.15, .04, .67, .92, .3], 'wnba:18': [.09, .04, .83, .91, .21], 'wnba:19': [.05, .05, .9, .9, .23], 'wnba:20': [.07, .04, .87, .92, .25],
  'wnba:129689': [.07, .04, .86, .92, .32], 'wnba:131935': [.04, .27, .92, .46, .32], 'wnba:132052': [.23, .04, .54, .92, .29],
  'nbl:1': [.05, .04, .9, .92, .31], 'nbl:2': [.04, .13, .92, .73, .24], 'nbl:3': [.04, .1, .92, .79, .23], 'nbl:4': [.04, .26, .92, .48, .25],
  'nbl:5': [.17, .04, .67, .92, .28], 'nbl:6': [.04, .21, .92, .59, .32], 'nbl:7': [.04, .22, .92, .56, .32], 'nbl:8': [.1, .04, .81, .92, .3],
  'nbl:9': [.04, .26, .92, .47, .29], 'nbl:10': [.15, .04, .7, .92, .3],
  'euroleague:ASV': [.3, .04, .4, .93, .32], 'euroleague:BAR': [.09, 0, .82, .99, .3], 'euroleague:BAS': [.06, .03, .9, .96, .31],
  'euroleague:BES': [.2, .01, .57, .99, .3], 'euroleague:DUB': [.11, .01, .78, .98, .19], 'euroleague:HTA': [.03, .03, .93, .93, .29],
  'euroleague:IST': [.16, .04, .68, .92, .3], 'euroleague:MAD': [.16, .02, .68, .95, .21], 'euroleague:MIL': [.01, .05, .97, .91, .28],
  'euroleague:MUN': [.15, .02, .76, .97, .24], 'euroleague:OLY': [.11, .06, .77, .88, .17], 'euroleague:PAM': [.13, 0, .74, .99, .23],
  'euroleague:PAN': [.05, .09, .89, .81, .25], 'euroleague:PAR': [.15, 0, .7, .99, .26], 'euroleague:PRS': [0, .06, 1, .87, .32],
  'euroleague:RED': [.14, .01, .72, .99, .23], 'euroleague:TEL': [.02, 0, .96, .99, .24], 'euroleague:ULK': [.23, .01, .55, .98, .22],
  'euroleague:VIR': [.01, .01, .97, .97, .23], 'euroleague:ZAL': [.07, .02, .87, .96, .28],
  'eurocup:ARI': [.24, .02, .52, .98, .26], 'eurocup:BAH': [.02, .02, .96, .96, .23], 'eurocup:BCR': [.01, .01, .99, .99, .25],
  'eurocup:BGS': [0, .01, .98, .98, .23], 'eurocup:BLK': [.04, .01, .93, .99, .21], 'eurocup:BOS': [.25, .01, .5, .98, .22],
  'eurocup:BOU': [.13, .08, .75, .85, .25], 'eurocup:BUD': [.06, .11, .88, .77, .26], 'eurocup:BUR': [.01, .02, .97, .97, .32],
  'eurocup:CLU': [.04, .04, .92, .92, .2], 'eurocup:FRA': [0, .15, 1, .7, .25], 'eurocup:JER': [.1, 0, .8, .99, .31],
  'eurocup:KLA': [.03, .01, .94, .98, .21], 'eurocup:LEM': [.12, .01, .75, .98, .22], 'eurocup:LJU': [.04, .04, .93, .93, .24],
  'eurocup:LKB': [0, 0, .99, .99, .24], 'eurocup:LLI': [.15, .01, .71, .98, .32], 'eurocup:MAN': [.06, .01, .87, .97, .27],
  'eurocup:MRO': [.07, .03, .84, .96, .19], 'eurocup:NAP': [.04, .05, .92, .9, .3], 'eurocup:NIN': [.01, .15, .98, .69, .27],
  'eurocup:PAO': [.14, .01, .69, .98, .25], 'eurocup:RIG': [.17, .01, .68, .97, .32], 'eurocup:RTK': [0, .12, .88, .78, .25],
  'eurocup:SIA': [.01, .01, .99, .98, .29], 'eurocup:TNF': [.02, .06, .98, .88, .25], 'eurocup:TRN': [.11, 0, .77, 1, .3],
  'eurocup:TRT': [.08, .01, .85, .98, .31], 'eurocup:TTK': [.09, .03, .82, .94, .26], 'eurocup:ULM': [.17, .01, .66, .98, .24],
  'eurocup:VNC': [.17, .01, .7, .97, .3], 'eurocup:WRO': [.08, .06, .83, .87, .23]
};
const WHOLE: Box = [0, 0, 1, 1, 0.24]; // un equipo nuevo: la imagen entera
// ratio: ancho entre alto del dibujo. zoom: lo que hay que ampliar la imagen para que el dibujo llene su sitio. img: cómo va la imagen en la caja del dibujo, en % de la caja
export function crestBox(league: string, id: string) {
  const [x, y, w, h, opacity] = BOX[`${league}:${id}`] ?? WHOLE, pc = (n: number) => `${(n * 100).toFixed(2)}%`;
  return { ratio: w / h, zoom: 1 / Math.max(w, h), opacity, img: { width: pc(1 / w), left: pc(-x / w), top: pc(-y / h) } };
}
