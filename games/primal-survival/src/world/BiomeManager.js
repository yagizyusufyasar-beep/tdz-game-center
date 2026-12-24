// Biome definitions. temp is the midday air temperature in C, night the drop after dark.
export const B = { OCEAN: 0, BEACH: 1, GRASSLAND: 2, JUNGLE: 3, PINE: 4, SWAMP: 5, MOUNTAIN: 6, SNOW: 7, VOLCANIC: 8, BADLANDS: 9, CAVE: 10 };
export const BIOMES = [
  { id: 'ocean', name: 'Open Water', temp: 23, night: 5, map: [28, 74, 96], humid: .8, danger: 2, fog: 1 },
  { id: 'beach', name: 'Shoreline', temp: 27, night: 8, map: [196, 178, 132], humid: .5, danger: .3, fog: .9 },
  { id: 'grassland', name: 'The Long Grass', temp: 26, night: 10, map: [128, 142, 74], humid: .35, danger: .8, fog: .9 },
  { id: 'jungle', name: 'Amberwild Jungle', temp: 29, night: 6, map: [52, 96, 48], humid: .9, danger: 1.2, fog: 1.7 },
  { id: 'pine', name: 'Hollow Pines', temp: 17, night: 10, map: [70, 98, 70], humid: .5, danger: 1.3, fog: 1.3 },
  { id: 'swamp', name: 'Stilt Fen', temp: 28, night: 5, map: [78, 88, 54], humid: 1, danger: 1.7, fog: 2.6 },
  { id: 'mountain', name: 'Grey Shoulders', temp: 10, night: 11, map: [120, 116, 108], humid: .3, danger: 1.6, fog: .8 },
  { id: 'snow', name: 'Varkuun Snowfields', temp: -9, night: 14, map: [226, 232, 238], humid: .4, danger: 2.2, fog: 1.4 },
  { id: 'volcanic', name: 'Cinder Slopes', temp: 41, night: 7, map: [70, 58, 56], humid: .1, danger: 2.4, fog: 1.5 },
  { id: 'badlands', name: 'Redspine Mesas', temp: 38, night: 20, map: [176, 106, 66], humid: .05, danger: 1.6, fog: .8 },
  { id: 'cave', name: 'Underground', temp: 14, night: 0, map: [40, 36, 34], humid: .7, danger: 2.5, fog: 1 }
];
export class BiomeManager {
  constructor(gen) { this.gen = gen; }
  at(x, z) { return BIOMES[this.gen.biomeAt(x, z)]; }
  idAt(x, z) { return this.gen.biomeAt(x, z); }
  // Air temperature including altitude, time of day and weather.
  airTemperature(x, y, z, daylight, weather) {
    const b = this.at(x, z); let t = b.temp - (1 - daylight) * b.night - Math.max(0, y - 60) * .035;
    return t + (weather?.tempOffset || 0);
  }
}
