// Attack archetypes. range is added to body length, arc is the half-angle in radians, impact lands at 45% of dur.
// rush = charges forward at that multiple of run speed; min/max = distance window for special attacks; cd = cooldown.
export const ATTACKS = {
  bite: { dur: .85, range: 1, arc: .8, mul: 1 }, claw: { dur: .75, range: .8, arc: 1, mul: .85 }, tail: { dur: 1.15, range: 1.4, arc: 3.2, mul: 1.1, knock: 1, all: true },
  stomp: { dur: 1.5, range: 1.2, arc: 1.4, mul: 1.15, knock: 1, all: true }, gore: { dur: .95, range: .8, arc: .8, mul: 1, knock: .7 }, headbutt: { dur: .9, range: .8, arc: .7, mul: 1, knock: 1 },
  charge: { dur: 1.5, range: .8, arc: .9, mul: 1.5, knock: 1.4, rush: 1.45, min: 8, max: 22, cd: 9 }, pounce: { dur: .8, range: .6, arc: .8, mul: 1.2, rush: 1.3, min: 4.5, max: 9, cd: 11, pin: 1.1 },
  spit: { dur: .9, range: 0, arc: .5, mul: .5, min: 4, max: 15, cd: 5, ranged: true }, roar: { dur: 2.2, range: 14, arc: 7, mul: 0, cd: 26, fear: true, min: 4, max: 22 }, gust: { dur: 1, range: 4, arc: 1.4, mul: .3, knock: 1.6, cd: 7, min: 0, max: 8, all: true }
};
