import { tr } from '../i18n.js';
// Aevum - "Google ile Giriş Yap": the official Firebase JS SDK is used ONLY for the Google popup / redirect (OAuth
// needs the Firebase auth handler on authDomain as its redirect_uri, which plain REST cannot provide from our own
// origin). It is lazy-loaded from gstatic on first use (never on page load, except to finish a pending redirect).
// As soon as the SDK has signed the player in, the uid, e-mail and refresh token are handed to our REST session
// (auth.js, which fetches its own id token through securetoken) and the SDK is signed out again: there is never a
// second live session. The loader is injected so test/cloud-test.mjs runs the whole flow with a stubbed SDK.

export const SDK_VERSION = '10.14.1';
export const SDK_BASE = `https://www.gstatic.com/firebasejs/${SDK_VERSION}/`;
export const REDIRECT_KEY = 'aevum.googleRedirect';   // sessionStorage: a signInWithRedirect is on its way back
const REDIRECT_TTL = 15 * 60 * 1000;
const APP_NAME = 'aevum-google';

// -> {app: firebase-app module, auth: firebase-auth module}
export async function loadFirebaseSdk() {
  const [app, auth] = await Promise.all([import(SDK_BASE + 'firebase-app.js'), import(SDK_BASE + 'firebase-auth.js')]);
  return { app, auth };
}

// an SDK / loader error -> {code, message (Turkish; '' = say nothing: the player closed the popup)}
const SILENT = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled', 'auth/redirect-cancelled-by-user']);
const GMSG = {
  'auth/popup-blocked': tr('Google giriş penceresi engellendi. Tarayıcının bu site için açılır pencerelere izin vermesini sağlayıp tekrar dene.'),
  'auth/operation-not-allowed': tr('Google ile giriş henüz açılmamış.'),
  'auth/unauthorized-domain': tr('Bu site adresi Google ile giriş için yetkilendirilmemiş.'),
  'auth/network-request-failed': tr('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.'),
  'auth/timeout': tr('Google yanıt vermedi. Tekrar dene.'),
  'auth/user-disabled': tr('Bu hesap devre dışı bırakılmış.'),
  'auth/too-many-requests': tr('Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.'),
  'auth/web-storage-unsupported': tr('Tarayıcın Google ile giriş için gereken depolamayı engelliyor (gizli mod ya da çerez ayarları).'),
  'auth/operation-not-supported-in-this-environment': tr('Bu tarayıcıda Google ile giriş desteklenmiyor.'),
  'auth/account-exists-with-different-credential': tr('Bu e-posta başka bir giriş yöntemine bağlı.'),
  'auth/internal-error': tr('Google ile giriş sırasında bir hata oluştu. Tekrar dene.'),
  'sdk-load': tr('Google ile giriş yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.'),
  'no-refresh-token': tr('Google ile giriş tamamlanamadı. Tekrar dene.'),
  'standalone-no-redirect': tr('Ana ekran uygulamasında Google penceresi açılamıyor. Önce ana menüye dön ya da siteye Safari ile gir.'),
};
// the game runs as a home-screen app (iOS "Ana Ekrana Ekle", an installed PWA): a Google popup opens in a separate
// browser sheet there and never reports back, so the sign in has to go by redirect instead
export function isHomeScreenApp(w = globalThis) {
  try {
    if (w.navigator && w.navigator.standalone === true) return true;
    const mm = (q) => !!(w.matchMedia && w.matchMedia(q).matches);
    return mm('(display-mode: standalone)') || (mm('(display-mode: fullscreen)') && mm('(pointer: coarse)'));
  } catch { return false; }
}
// an app's own built-in browser (Instagram, TikTok, Facebook, Snapchat, LINE, an Android WebView): Google refuses to
// sign in there (403 disallowed_useragent), so the button tells the player to open the page in a real browser
export function isInAppBrowser(ua) {
  const s = String(ua == null ? (globalThis.navigator && globalThis.navigator.userAgent) || '' : ua);
  return /Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok|BytedanceWebview|Snapchat|\bLine\/|; wv\)/i.test(s);
}
export function googleCode(e) {
  if (!e) return '';
  const c = String(e.code || '');
  if (c) return /OPERATION_NOT_ALLOWED/.test(c) ? 'auth/operation-not-allowed' : c;
  const m = String(e.message || '');
  if (/OPERATION_NOT_ALLOWED|operation-not-allowed/.test(m)) return 'auth/operation-not-allowed';
  return '';
}
export function googleMessage(e) {
  const c = googleCode(e);
  if (SILENT.has(c)) return '';
  if (Object.hasOwn(GMSG, c)) return GMSG[c];
  if (e && e.kind === 'network') return GMSG['auth/network-request-failed'];
  return c ? tr('Google ile giriş başarısız ({0}).', c.replace(/^auth\//, '')) : tr('Google ile giriş başarısız.');
}
const gErr = (code, cause) => Object.assign(new Error(code), { code, cause });

export class GoogleSignIn {
  // opts: {config (FIREBASE web config), loader() -> {app, auth}, ss: sessionStorage | null, now(),
  //        homeScreen() -> bool (default isHomeScreenApp), host() -> this page's host (the redirect's authDomain there;
  //        server.js passes /__/auth/* through to firebaseapp.com)}
  constructor(opts) {
    this.config = opts.config;
    this.loader = opts.loader || loadFirebaseSdk;
    this.ss = opts.ss || null;
    this.now = opts.now || (() => Date.now());
    this.homeScreen = opts.homeScreen || (() => isHomeScreenApp());
    this.host = opts.host || (() => { try { return globalThis.location && /^https:$/.test(location.protocol) ? location.host : ''; } catch { return ''; } });
    this._sdk = null;     // Promise<{mod, auth}> (authDomain = firebaseapp.com)
    this._sdkSelf = null; // the same with authDomain = this host (home-screen app redirect)
  }
  get loaded() { return !!(this._sdk || this._sdkSelf); }
  // home-screen app on https: sign in by redirect through this host
  _selfMode() { return !!(this.homeScreen() && this.host()); }
  // start loading the SDK (on hover / focus of the button: the popup must open soon after the click, while the
  // browser still counts it as user initiated)
  warm() { this._load(this._selfMode()).catch(() => { /* reported on click */ }); }
  _load(self = false) {
    const key = self ? '_sdkSelf' : '_sdk';
    if (!this[key]) {
      this[key] = (async () => {
        let m;
        try { m = await this.loader(); } catch (e) { throw gErr('sdk-load', e); }
        const A = m.auth;
        const apps = typeof m.app.getApps === 'function' ? m.app.getApps() : [];
        const name = self ? APP_NAME + '-self' : APP_NAME;
        const fa = apps.find((a) => a.name === name) || m.app.initializeApp(self ? Object.assign({}, this.config, { authDomain: this.host() }) : this.config, name);
        // session storage only (needed by the redirect flow), cleared by signOut right after the hand-off
        let auth;
        try { auth = A.initializeAuth(fa, { persistence: A.browserSessionPersistence, popupRedirectResolver: A.browserPopupRedirectResolver }); } catch (e) { auth = A.getAuth(fa); }
        try { auth.languageCode = 'tr'; } catch (e) { /* ignore */ }
        return { A, auth };
      })();
      this[key].catch(() => { this[key] = null; });   // a failed load can be retried
    }
    return this[key];
  }
  _provider(A) { const p = new A.GoogleAuthProvider(); try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) { /* ignore */ } return p; }
  // the credentials our REST session needs; the SDK session is dropped at once
  async _handoff(sdk, cred) {
    const u = cred && cred.user;
    const out = u ? {
      uid: String(u.uid || ''), refreshToken: String(u.refreshToken || ''),
      email: String(u.email || ((u.providerData || []).find((p) => p && p.email) || {}).email || ''),
      displayName: String(u.displayName || ''),
    } : null;
    try { await sdk.A.signOut(sdk.auth); } catch (e) { /* in memory / session storage only */ }
    if (!out || !out.uid || !out.refreshToken) throw gErr('no-refresh-token');
    return out;
  }
  // -> {uid, email, refreshToken, displayName} | {redirecting: true} (popup blocked: the page goes to Google)
  async signIn({ allowRedirect = true } = {}) {
    if (this._selfMode()) {
      // home-screen app: no popup (it would hang); a redirect only where leaving the page is fine
      if (!allowRedirect) throw gErr('standalone-no-redirect');
      const sdk = await this._load(true);
      this._ssSet(JSON.stringify({ t: this.now(), self: 1 }));
      try { await sdk.A.signInWithRedirect(sdk.auth, this._provider(sdk.A)); } catch (x) { this._ssDel(); throw x; }
      return { redirecting: true };
    }
    const sdk = await this._load();
    try {
      return await this._handoff(sdk, await sdk.A.signInWithPopup(sdk.auth, this._provider(sdk.A)));
    } catch (e) {
      if (googleCode(e) !== 'auth/popup-blocked' || !allowRedirect) throw e;
      // (zuhuri312 2026-12-16: "google ile girişte hata verip duruyor") a redirect through firebaseapp.com loses its
      // result in Safari / Firefox / Chrome without third party cookies, so on https it goes through this host too
      const self = !!this.host();
      const rs = self ? await this._load(true) : sdk;
      this._ssSet(JSON.stringify(self ? { t: this.now(), self: 1 } : { t: this.now() }));
      try { await rs.A.signInWithRedirect(rs.auth, this._provider(rs.A)); } catch (x) { this._ssDel(); throw x; }
      return { redirecting: true };
    }
  }
  // a signInWithRedirect left this tab and came back (flag in sessionStorage)
  redirectPending() {
    try { const o = JSON.parse(this._ssGet() || 'null'); return !!(o && this.now() - (Number(o.t) || 0) < REDIRECT_TTL); } catch { return false; }
  }
  // -> the hand-off credentials | null (nothing came back)
  async finishRedirect() {
    if (!this.redirectPending()) { this._ssDel(); return null; }
    let self = false;
    try { self = !!(JSON.parse(this._ssGet() || 'null') || {}).self && !!this.host(); } catch { /* ignore */ }
    this._ssDel();
    const sdk = await this._load(self);
    const cred = await sdk.A.getRedirectResult(sdk.auth);
    if (!cred || !cred.user) return null;
    return this._handoff(sdk, cred);
  }
  // sign out: no SDK state may survive (normally there is none: it is signed out right after every hand-off)
  async clear() {
    this._ssDel();
    for (const p of [this._sdk, this._sdkSelf]) if (p) { try { const sdk = await p; await sdk.A.signOut(sdk.auth); } catch (e) { /* not loaded / nothing to do */ } }
    try {
      if (this.ss) {
        const ks = [];
        for (let i = 0; i < this.ss.length; i++) { const k = this.ss.key(i); if (k && k.startsWith('firebase:') && k.includes(this.config.apiKey)) ks.push(k); }
        for (const k of ks) this.ss.removeItem(k);
      }
    } catch (e) { /* blocked storage */ }
  }
  _ssGet() { try { return this.ss ? this.ss.getItem(REDIRECT_KEY) : null; } catch { return null; } }
  _ssSet(v) { try { if (this.ss) this.ss.setItem(REDIRECT_KEY, v); } catch { /* ignore */ } }
  _ssDel() { try { if (this.ss) this.ss.removeItem(REDIRECT_KEY); } catch { /* ignore */ } }
}
