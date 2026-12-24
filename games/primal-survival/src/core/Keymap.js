// Logical actions are the key codes the game systems check (KeyW, KeyE, ...). Physical keys are translated through
// the player's bindings, so rebinding never touches gameplay code: a logical code arrives whenever its bound
// physical key is pressed, and default-named physical keys that are no longer bound simply do nothing.
export const ACTIONS = [
  { code: 'KeyW', group: 'move', label: 'Move forward' },
  { code: 'KeyS', group: 'move', label: 'Move back' },
  { code: 'KeyA', group: 'move', label: 'Strafe left' },
  { code: 'KeyD', group: 'move', label: 'Strafe right' },
  { code: 'Space', group: 'move', label: 'Jump / swim up / fly up' },
  { code: 'ShiftLeft', group: 'move', label: 'Sprint' },
  { code: 'KeyC', group: 'move', label: 'Crouch / dive / descend' },
  { code: 'KeyQ', group: 'move', label: 'Dodge / roll' },
  { code: 'KeyE', group: 'play', label: 'Interact, gather, ride' },
  { code: 'KeyF', group: 'play', label: 'Creature pack and taming' },
  { code: 'KeyT', group: 'play', label: 'Whistle orders (hold)' },
  { code: 'KeyV', group: 'play', label: 'First / third person' },
  { code: 'KeyR', group: 'play', label: 'Rotate building, change ammunition' },
  { code: 'KeyX', group: 'play', label: 'Demolish what you look at' },
  { code: 'KeyI', group: 'ui', label: 'Inventory' },
  { code: 'KeyK', group: 'ui', label: 'Crafting' },
  { code: 'KeyN', group: 'ui', label: 'Blueprints' },
  { code: 'KeyO', group: 'ui', label: 'Creatures' },
  { code: 'KeyM', group: 'ui', label: 'Map' },
  { code: 'KeyJ', group: 'ui', label: 'Missions' }
];
export const RESERVED = new Set(['Escape', 'Tab', 'Enter', 'F5', 'F1', 'F2', 'F3', 'F4', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']);
const DEFAULTS = Object.fromEntries(ACTIONS.map(a => [a.code, a.code]));
// Physical codes that belong to the action keys: when unbound they are swallowed instead of falling through.
export const CONSUMED = new Set([...ACTIONS.map(a => a.code), 'ShiftRight']);
const ALIAS = { ShiftRight: 'ShiftLeft' };
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<' };

export function keyName(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
}

// Effective logical -> physical map for the stored overrides. An empty string means "deliberately unbound".
export function bindings(overrides = {}) {
  const out = {};
  for (const a of ACTIONS) {
    const o = overrides?.[a.code];
    if (o === '') out[a.code] = '';
    else out[a.code] = typeof o === 'string' && !RESERVED.has(o) ? o : DEFAULTS[a.code];
  }
  return out;
}

// Translate a physical KeyboardEvent.code into the logical code the game understands (null = swallowed).
export function resolveKey(code, overrides = {}) {
  const map = bindings(overrides);
  for (const a of ACTIONS) if (map[a.code] && map[a.code] === code) return a.code;
  const alias = ALIAS[code];
  if (alias) return map[alias] === alias ? alias : null;
  if (CONSUMED.has(code)) return null;
  return code;
}

// Bind an action to a physical key, unbinding whichever action used that key before.
export function rebind(overrides = {}, action, physical) {
  if (!DEFAULTS[action] || !physical || RESERVED.has(physical)) return overrides;
  const next = { ...(overrides || {}) }, cur = bindings(overrides);
  for (const a of ACTIONS) if (a.code !== action && cur[a.code] === physical) next[a.code] = '';
  if (physical === DEFAULTS[action]) delete next[action];
  else next[action] = physical;
  return next;
}

export function actionLabel(action, overrides) {
  return keyName(bindings(overrides)[action]);
}

export function resetAll() {
  return {};
}
