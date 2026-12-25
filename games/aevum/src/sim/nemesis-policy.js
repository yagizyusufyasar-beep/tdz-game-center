// Optional finite-horizon policy. No weights installed by default. The training
// arena installs a frozen model on one controller, never in the shared DIFF.
// Both weights and the two decisions travel with AIController's v2 save.
export const OPERATIONS = [['column', 'strike', 'counter'], ['reinforce', 'screen']];
export const FEATURES = ['bias', 'secondFront', 'mapSize', 'late', 'supply', 'workers',
  'scouted', 'barracks', 'enemy', 'enemyNear', 'pressure', 'behind', 'army', 'exchange', 'expedition'];

export function enableStrategy(ai, model) {
  const { cfg } = ai.game;
  const foes = ai.enemyPlayers().length;
  if (!ai.nm || ai.game.tick || cfg.startAge !== 0 || cfg.startRes !== 'normal' ||
      cfg.ecoSpeed !== 1 || cfg.peaceTime || cfg.sandbox || cfg.tutorial || cfg.mode === 'waves' ||
      ![128, 192, 256].includes(cfg.mapSize) ||
      !['river', 'highlands', 'plains', 'continent', 'inlandsea'].includes(cfg.mapType) ||
      foes < 1 || foes > 2 || ai.game.players.filter(p => !p.spectator).length !== foes + 1) return false;
  if (model?.schema !== 1 || model.q?.length !== OPERATIONS.length ||
      !OPERATIONS.every((ops, i) => model.q[i]?.length === ops.length &&
        model.q[i].every(w => w.length === FEATURES.length && w.every(Number.isFinite)))) {
    throw Error('Invalid strategy weights');
  }
  ai.strategy = { model, decisions: [] };
  return true;
}

const clip = x => Math.max(-1, Math.min(1, x));

// Only own state, public information and the scout's memory. Called after
// _plan sets the current age gap and threat flags, before economy and spending.
function observe(ai, c, gr) {
  // Reading memory directly avoids changing the war target during inference.
  let scouted = 0, barracks = 0;
  for (const m of ai.mem.values()) {
    if (m.kind !== 'building') continue;
    scouted = 1;
    if (m.type === 'barracks') barracks++;
  }
  const near = ai.enemyArmySeen(45, c.home, 35).n;
  const sent = gr ? gr.initial : 0;
  const survivors = gr ? gr.ids.filter(id => ai.alive(id)).length : 0;
  const t = c.g.time;
  return [1, +(ai.enemyPlayers().length > 1), (c.g.map.size - 192) / 64,
    clip((t - (ai.strategy.decisions.length ? 380 : 255)) / 80),
    clip((c.me.res.food + c.me.res.wood - 300) / 500), clip((c.vills.length - 30) / 8),
    scouted, clip(barracks / 3), clip(c.enemySeen.n / 16), clip(near / 8), +(!!c.threatened || !!ai._baseThreat),
    +!!c.behind, clip((c.mil.length - 16) / 16),
    clip(((gr ? gr.kills : 0) - (sent - survivors)) / 12), clip(survivors / 24)];
}

export function chooseOperation(rows, x) {
  let best = 0, value = -Infinity;
  for (let a = 0; a < rows.length; a++) {
    let q = 0;
    for (let j = 0; j < x.length; j++) q += rows[a][j] * x[j];
    if (q > value) { value = q; best = a; }
  }
  return best;
}

function decide(ai, c, group) {
  const { decisions, model } = ai.strategy;
  const x = observe(ai, c, group);
  const action = chooseOperation(model.q[decisions.length], x);
  decisions.push({ x, action, tick: c.g.tick });
  return action;
}

export function planOperation(ai, c) {
  const t = c.g.time;
  if (t <= 50 || t >= 960) return;
  const decisions = ai.strategy.decisions;
  if (!decisions.length) {
    // Concentrate the opening force instead of sending it away in small raids.
    ai.nextRaid = 700;
    if (c.pool.length >= 12 || t >= 330) {
      decide(ai, c, null);
      ai.nextPush = t;
    }
  }
  if (decisions.length === 1) {
    const group = ai.groups.find(gr => gr.kind === 'push');
    const elapsed = t - (ai.stats.firstPush ?? t);
    const contact = !group || group.kills || group.ids.length < group.initial;
    if (t >= 445 || elapsed >= 95 || (elapsed >= 35 && contact)) {
      if (decide(ai, c, group) === 1) ai.nextRaid = 960;
    }
  }
  // Column waits for numbers, strike catches an opponent saving up, counter
  // receives a rush at home. The normal safety, targeting and recall rules apply.
  if (decisions.length && !ai.pushN && t < 600) c.waveSize = [19, 12, 28][decisions[0].action];
  const screen = decisions[1]?.action === 1;
  if (screen) {
    // Keep a second army at home while the expedition fights. Resume the
    // normal age-up plan immediately and only send soldiers beyond the reserve.
    c.homeGuard = Math.max(16, ai.enemyArmySeen(60, c.home, 35).n);
  } else if (t < 480 && c.age === 0 && !c.researching) {
    // Fund three barracks out of the first age-up budget. All costs, builder
    // orders, train times and queue limits still go through the regular AI.
    c.phase = 'grow';
    c.ready = false;
    c.armyTarget = 64;
    c.villCap = 34;
    if (ai.countB(c, 'barracks') < 3) c.plan = [{ type: 'barracks', ess: true }];
    c.shop = { food: 1050, wood: 800, gold: 0, stone: 0 };
  }
}
