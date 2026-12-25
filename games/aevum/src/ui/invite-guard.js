// Aevum - invite spam guard shared by the friends, lobby, online-players and general-chat invite buttons and by the
// DM block list: a 60 s per-friend send cooldown and the set of blocked players (whose invites never show).
// Kept tiny (imports only i18n) so the boot-time general chat does not pull the friends and DM windows in.
import { tr } from '../i18n.js';

const sentInviteAt = new Map();      // fb -> timestamp (ms) of last sent invite
export const INVITE_COOLDOWN_MS = 60000;

export function inviteWaitSec(fb, now = Date.now()) {
  if (!fb) return 0;
  const t = sentInviteAt.get(fb);
  if (!t) return 0;
  const left = INVITE_COOLDOWN_MS - (now - t);
  if (left <= 0) { sentInviteAt.delete(fb); return 0; }
  return Math.ceil(left / 1000);
}

export function markInviteSent(fb, now = Date.now()) {
  if (fb) sentInviteAt.set(fb, now);
}

export function bindInviteCooldown(b, fb, opts = {}) {
  if (!b || !fb) return;
  const label = opts.label || tr('Davet Et');
  const canEnable = opts.canEnable || (() => true);
  if (b._invCdTimer) { clearInterval(b._invCdTimer); b._invCdTimer = null; }
  const update = () => {
    const sec = inviteWaitSec(fb);
    if (sec > 0) {
      b.disabled = true;
      b.textContent = tr('{0} sn', sec);
      return true;
    }
    b.textContent = label;
    b.disabled = !canEnable();
    return false;
  };
  if (!update()) return;
  const iv = setInterval(() => {
    if (!b.isConnected || !update()) { clearInterval(iv); if (b._invCdTimer === iv) b._invCdTimer = null; }
  }, 1000);
  iv?.unref?.();
  b._invCdTimer = iv;
}

export const blockedUsers = new Set();
export function isUserBlocked(fb) {
  return !!(fb && blockedUsers.has(String(fb)));
}

export function setBlockedUsers(list) {
  blockedUsers.clear();
  if (Array.isArray(list)) {
    for (const fb of list) if (fb) blockedUsers.add(String(fb));
  }
}

export function setUserBlocked(fb, on) {
  if (!fb) return;
  const key = String(fb);
  if (on) blockedUsers.add(key);
  else blockedUsers.delete(key);
}
