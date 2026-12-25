// Experimental Nemesis land policy. All weights, action clocks and orders are
// plain controller state (AIController's exact save). No sampler in the game.
export const HEADS = {
  budget: ['advance', 'mobilize'],
  gather: ['food', 'balanced', 'timber', 'mines'],
  labor: ['grow', 'expand', 'pause'],
  capacity: ['lean', 'parallel', 'mass'],
  mix: ['line', 'missiles', 'horse', 'siege'],
  launch: ['wait', 'attack', 'split', 'muster'],
  objective: ['capital', 'economy', 'production', 'near'],
  field: ['reinforce', 'screen', 'recall']
};
export const FEATURES = [
  'bias','opening','developed','late','size','fronts','age','behind','food','wood','gold','stone',
  'workers','incomeFood','incomeWood','idle','centres','factories','busy','army','pool','ready',
  'enemy','pressure','danger','advantage','towers','ranged','cavalry','siege','barracks','prey',
  'out','contact','health','attrition','kills','travel','losing','homeGap','foodGap','woodGap'
];

export function installAstra(ai, model) {
  const g = ai.game, cfg = g.cfg;
  if (!ai.nm || g.tick || cfg.startAge || cfg.startRes !== 'normal' || cfg.ecoSpeed !== 1 ||
      cfg.tutorial || cfg.sandbox || cfg.mode === 'waves' || cfg.peaceTime ||
      ![128,192,256].includes(g.map.size) ||
      !['plains','highlands','river','continent','inlandsea'].includes(cfg.mapType)) return false;
  if (model?.version !== 3 || !['opening','middle','developed'].every(phase =>
    Object.keys(HEADS).every(k => {
      const rows = model.w?.[phase]?.[k];
      return Array.isArray(rows) && rows.length === HEADS[k].length &&
        rows.every(row => Array.isArray(row) && row.length === FEATURES.length && row.every(Number.isFinite));
    }))) throw Error('Invalid Astra V3 model');
  ai.strategy = null;
  ai.astra = { model, next: {}, orders: {} };
  return true;
}

const clip = x => Math.max(-1, Math.min(1, x));
const dist = (a,b) => Math.sqrt((a.x-b.x)*(a.x-b.x) + (a.z-b.z)*(a.z-b.z));
const military = ['barracks','archery','stable','factory','siege'];

// No seed, slot, opposing policy, enemy stock, hidden positions or game
// statistics. Age-ups and original town centre locations are public.
export function observe(ai, c, gr) {
  const t = c.g.time, r = c.me.res, ea = c.enemySeen, m = c.mil.length;
  const near = ai.enemyArmySeen(25, c.home, 35).n;
  const pressure = !!(near >= 3 || ai._baseThreat);
  const prod = c.blds.filter(b => b.done && military.includes(b.type));
  let racks = 0, prey = 0, contact = 0, hp = 0, max = 0, n = 0, x = 0, z = 0;
  if (gr) for (const id of gr.ids) {
    const u = ai.alive(id);
    if (u && u.owner === ai.pid) { n++; x += u.x; z += u.z; hp += u.hp; max += u.maxHp; }
  }
  const at = n ? { x:x/n, z:z/n } : c.home;
  for (const e of ai.mem.values()) {
    if (e.type === 'barracks') racks++;
    if (e.type === 'villager' && !e.gone && t-e.t < 30) prey++;
    if (e.mil && e.st === ai.vstamp && dist(at, e) < 15) contact++;
  }
  return [
    1, +(t < 220), +(c.age > 0), +(t >= 600), (c.g.map.size-192)/64, +(ai.enemyPlayers().length > 1),
    c.age/4, +c.behind, r.food/700, r.wood/500, r.gold/400, r.stone/400,
    c.vills.length/50, c.income.food/9, c.income.wood/8, c.work.idle.length/5,
    (c.tcs.length-1)/3, prod.length/5, prod.filter(b => b.queue.length).length/(prod.length || 1),
    m/40, c.pool.length/30, (c.pool.length-18)/12, ea.n/30, near/12, +pressure, (m-ea.n)/20,
    ea.towers/4, ea.cls.ranged/10, ea.cls.cavalry/8, ea.cls.siege/4, racks/3, prey/8,
    n/30, contact/12, max ? hp/max : 0, gr ? 1-n/gr.initial : 0, gr ? gr.kills/15 : 0,
    dist(at, c.home)/150, n ? (contact-n)/10 : 0, (near-c.pool.length)/10,
    (r.food-r.wood*1.5)/350, (r.wood-r.food)/300
  ].map(clip);
}

export const phaseOf = x => x[2] ? 'developed' : x[1] ? 'opening' : 'middle';

export function select(rows, x, count = rows.length) {
  let best = -Infinity, index = 0;
  for (let i=0; i<count; i++) {
    let score = 0;
    for (let j=0; j<x.length; j++) score += rows[i][j]*x[j];
    if (score > best) { best = score; index = i; }
  }
  return index;
}

// Each head is a temporally extended action. Training can substitute one
// legal action at a decision boundary. The hook is never stored in a save.
function decide(ai, c, key, seconds, count = HEADS[key].length, gr = null) {
  const a = ai.astra;
  if (a.next[key] > c.g.tick && a.orders[key] < count) return a.orders[key];
  const x = observe(ai, c, gr);
  let action = select(a.model.w[phaseOf(x)][key], x, count);
  if (ai.astraTrial) action = ai.astraTrial(key, x, action, count, c.g.tick);
  a.next[key] = c.g.tick + seconds*30;
  return a.orders[key] = action;
}

export function planAstra(ai, c) {
  const t = c.g.time, age = c.age;
  const gr = ai.groups[0];
  const gather = decide(ai,c,'gather',65,age ? 4 : 3,gr);
  const labor = decide(ai,c,'labor',85,c.vills.length >= 16 ? 3 : 2,gr);
  const cap = decide(ai,c,'capacity',140,3,gr);
  const mobilize = age === 4 || c.researching || decide(ai,c,'budget',t < 1 ? 270 : 120,2,gr);
  const mix = age ? decide(ai,c,'mix',90,age >= 2 ? 4 : 3,gr) : 0;
  const vn = c.vills.length;
  c.villCap = labor === 2 ? vn : [32,52,70,88,105][age] + (labor === 1 ? 16 : 0);
  c.armyTarget = mobilize ? [64,88,120,155,185][age] : Math.max(4+age*6, c.enemySeen.n);
  c.minDef = Math.min(c.armyTarget, mobilize ? 6+age*4 : 3+age*3);
  c.ready = !mobilize && !c.typesMissing && !c.reqMissing.length;
  c.phase = c.researching ? 'research' : age === 4 ? 'final' : c.ready ? 'save' : 'grow';
  if (age) {
    const weights = [[6,2,1,1],[1,7,1,1],[1,1,7,1],[2,3,1,6]][mix];
    c.roleW = {pike:0.08, inf:weights[0]/12, bow:weights[1]/12, cav:weights[2]/12,
      gun:age >= 3 ? (weights[0]+weights[1])/12 : 0, siege:age >= 2 ? weights[3]/12 : 0};
    if (age >= 3) { c.roleW.inf *= 0.25; c.roleW.bow *= 0.25; }
  }

  // Set production capacity, expansion priority and shopping demand. The
  // executor still handles prerequisites, farm slots, queues and placement.
  const preferred = ['barracks',age >= 3 ? 'barracks' : 'archery','stable',age >= 4 ? 'factory' : 'siege'][mix];
  const target = [1,3,5][cap] + age;
  c.plan = c.plan.filter(p => p.type !== 'towncenter' && !p.extra && p.type !== preferred);
  if (ai.countB(c,preferred) < target) c.plan.unshift({ type:preferred, ess:true });
  if (age && labor === 1 && c.tcs.length < 2+age && vn >= 14)
    c.plan.unshift({type:'towncenter', ess:true});
  const [food,wood,gold,stone] = [[15,6,3,1],[11,9,5,2],[8,14,3,1],[9,6,9,6]][gather];
  const shop = {food:food*100, wood:wood*100, gold:age ? gold*100 : 0, stone:age ? stone*100 : 0};
  c.shop = shop;
  ai._prevShop = shop;
}

// Rank only scout reports and the starting centres marked known by Game.
// A remembered position outside vision is a move order, never a live target.
function target(ai, c, gr, at, choice) {
  let best = null, min = Infinity;
  const consider = (m, penalty) => {
    const d = dist(at,m) + penalty;
    if (d < min) { best = m; min = d; }
  };
  for (const p of ai.enemyPlayers()) {
    if (!ai.explored(p.startX,p.startZ)) consider({x:p.startX,z:p.startZ}, choice === 0 ? -24 : 5);
  }
  for (const m of ai.mem.values()) {
    if (m.gone || m.naval || m.type === 'rail' || !ai.foe(m.owner)) continue;
    const worker = m.type === 'villager';
    if (m.kind === 'unit' && (!worker || c.g.time-m.t > 20)) continue;
    const tc = m.type === 'towncenter';
    const preferred = [tc,worker,military.includes(m.type),false][choice];
    const wall = m.type === 'wall' || m.type === 'gate';
    consider(m, wall ? 80 : preferred ? -48 : tc || worker ? -6 : 0);
  }
  if (best) {
    gr.search = null;
    return best;
  }
  if (!gr.search || ai.visible(gr.search.x,gr.search.z) || c.g.time > gr.until) {
    const p = ai._huntPoint(at);
    gr.search = p && {x:p.x,z:p.z};
    gr.until = c.g.time + 100;
  }
  return gr.search;
}

export function commandAstra(ai, c) {
  const g = c.g, now = g.time, a = ai.astra;
  let gr = ai.groups[0];
  let live = gr ? gr.ids.map(id => ai.alive(id)).filter(u => u && u.owner === ai.pid) : [];
  if (gr && !live.length) { ai._dropGroup(gr); gr = null; }
  if (!gr) {
    if (c.pool.length < 6 || a.next.launch > g.tick) return;
    const order = decide(ai,c,'launch',36,a.mustered ? 3 : 4);
    if (order === 3) {
      a.mustered = true;
      a.next.launch = g.tick + 120*30;
      return;
    }
    if (!order) return;
    a.mustered = false;
    live = c.pool.slice(0,order === 1 ? c.pool.length : Math.max(4, (c.pool.length/2)|0));
    c.pool = c.pool.slice(live.length);
    gr = {kind:'push', ids:live.map(u=>u.id), initial:live.length, kills:0, razed:0,
      phase:'fight', start:now, phaseT:now};
    ai.groups.push(gr);
    ai.pushN++; ai.stats.pushes++; ai.stats.firstPush ??= now;
    a.next.objective = 0;
    a.next.field = g.tick + 450;
    a.orders.field = order === 1 ? 0 : 1;
  }
  gr.ids = live.map(u => u.id);
  let x=0, z=0;
  for (const u of live) { x += u.x; z += u.z; }
  const at = {x:x/live.length, z:z/live.length};
  if (gr.phase === 'back') {
    if (dist(at,c.rally) < 10 || now-gr.phaseT > 100) ai._dropGroup(gr);
    else if (now-gr.moved > 8) {
      const ids = live.filter(u => u.order?.type !== 'move').map(u => u.id);
      if (ids.length) g.cmdMove(ids,c.rally.x,c.rally.z);
      gr.moved = now;
    }
    return;
  }
  const field = decide(ai,c,'field',20,3,gr);
  if (field === 2) {
    gr.phase = 'back'; gr.phaseT = gr.moved = now;
    g.cmdMove(gr.ids,c.rally.x,c.rally.z);
    return;
  }
  if (!field && c.pool.length >= 3) {
    gr.ids.push(...c.pool.map(u => u.id));
    gr.initial += c.pool.length;
    live.push(...c.pool);
    c.pool = [];
  }
  const focus = decide(ai,c,'objective',35,4,gr);
  const goal = target(ai,c,gr,at,focus);
  gr.tx = goal?.x ?? at.x; gr.tz = goal?.z ?? at.z; gr.targetId = goal?.id ?? null;
  const visible = goal && ai.visible(goal.x,goal.z);
  const aim = visible ? goal : goal && {x:goal.x,z:goal.z};
  ai._fight(live, aim, 7, focus === 1);
}
