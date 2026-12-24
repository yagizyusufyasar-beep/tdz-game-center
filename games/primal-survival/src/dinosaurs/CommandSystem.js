import * as THREE from 'three';
// Whistled orders for one companion or the whole group in earshot.
export const COMMANDS = [['follow', 'Follow', 'Stay close to me'], ['stay', 'Stay', 'Hold position'], ['move', 'Move to', 'Go where I am looking'], ['attack', 'Attack', 'Attack what I am looking at'], ['stop', 'Stop', 'Break off the attack'], ['guard', 'Guard area', 'Patrol and defend this spot'], ['home', 'Return to base', 'Go back to my bed or foundation'], ['passive', 'Passive', 'Never fight'], ['neutral', 'Neutral', 'Fight back when attacked'], ['aggressive', 'Aggressive', 'Attack hostile creatures on sight']];
export class CommandSystem {
  constructor(game) { this.game = game; }
  group(one) { return one ? [one] : this.game.dinos.tames().filter(d => d.distP < 90 && !d.rider && d.growth > .15); }
  target() { const g = this.game, o = g.sm.camera.position, e = g.camera.aimPoint(110, new THREE.Vector3()); let b = null, bt = 9; for (const d of g.dinos.list) { if (d.dead || d.tamed || d.distP > 110) continue; const h = d.raycast(o, e, .5); if (h && h.t < bt) { bt = h.t; b = d; } } return b; }
  issue(cmd, one) {
    const g = this.game, L = this.group(one), who = one ? one.name : `${L.length} companion${L.length === 1 ? '' : 's'}`; if (!L.length) return g.ui.notify('No companions in earshot', 'info'); g.audio.play('whistle'); g.player.playAction('whistle'); const C = COMMANDS.find(c => c[0] === cmd);
    if (cmd === 'attack') { const t = this.target(); if (!t) return g.ui.notify('Look at a wild creature to order an attack', 'bad'); for (const d of L) { if (d.stance === 'passive') d.stance = 'neutral'; d.ai.target = null; d.ai.engage(t); d.ai.forced = true; } return g.ui.notify(`${who}: attack ${t.label}`, 'tame'); }
    let at = null; if (cmd === 'move') { at = g.camera.aimPoint(90, new THREE.Vector3()); } for (const d of L) { switch (cmd) { case 'follow': case 'home': d.order = { mode: cmd }; d.ai.target = null; d.ai.set(cmd === 'home' ? 'home' : 'follow'); break; case 'stay': case 'guard': d.order = { mode: cmd, pos: d.pos.toArray() }; d.ai.target = null; d.ai.set(cmd); break; case 'move': d.order = { mode: 'move', pos: [at.x, at.y, at.z] }; d.ai.target = null; d.ai.set('moveTo'); break; case 'stop': d.ai.target = null; d.ai.forced = false; d.attack = null; d.ai.set('idle', 1); break; default: d.stance = cmd; } d.home.copy(d.pos); } g.ui.notify(`${who}: ${C[1].toLowerCase()}`, 'tame'); g.events.emit('command', cmd);
  }
}
