/* ÇELİK UFUK — çok oyunculu ağ katmanı (BroadcastChannel + localStorage + WebSocket)
 * Protokol: { room, from, name, type, ... }
 *   hello / welcome / peers / start / input / snapshot / event / bye
 */
(function () {
  'use strict';

  const LS_PREFIX = 'celik_ufuk_net_';
  const BC_PREFIX = 'celik_ufuk_bc_';

  function uid(prefix) {
    return (prefix || 'p') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  class NetSession {
    constructor(opts) {
      opts = opts || {};
      this.role = opts.role === 'guest' ? 'guest' : 'host';
      this.room = String(opts.room || 'SAHA').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'SAHA';
      this.id = opts.id || (this.role === 'host' ? 'host' : uid('g'));
      this.name = (opts.name || 'KOMUTAN').slice(0, 18);
      this.url = opts.url || '';
      this.peers = [];
      this.handlers = {};
      this.closed = false;
      this.connected = false;
      this.ws = null;
      this.bc = null;
      this.useLocal = opts.local !== false;
      this.seen = {};
      this.lastHello = 0;

      this._onStorage = (e) => {
        if (!e.key || e.key.indexOf(LS_PREFIX + this.room + '_') !== 0) return;
        try { this._receive(JSON.parse(e.newValue)); } catch (err) { /* no-op */ }
      };
      this._onStorageBound = this._onStorage;

      if (this.useLocal) {
        try {
          if (window.BroadcastChannel) {
            this.bc = new BroadcastChannel(BC_PREFIX + this.room);
            this.bc.onmessage = (ev) => this._receive(ev.data);
          }
        } catch (e) { this.bc = null; }
        window.addEventListener('storage', this._onStorageBound);
      }
      if (this.url) this._connectWS(this.url);
      this.connected = true;
    }

    _connectWS(url) {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        ws.onopen = () => {
          if (this.closed) return;
          this.wsSend({ room: this.room, from: this.id, name: this.name, type: 'join', ok: 1 });
        };
        ws.onmessage = (ev) => {
          try { this._receive(JSON.parse(ev.data)); } catch (e) { /* no-op */ }
        };
        ws.onclose = () => { if (!this.closed) this._emit('wserror', 'Sunucu bağlantısı kapandı'); };
        ws.onerror = () => { this._emit('wserror', 'Sunucuya bağlanılamadı: ' + url); };
      } catch (e) {
        this._emit('wserror', 'Geçersiz sunucu adresi');
      }
    }

    wsSend(obj) {
      if (this.ws && this.ws.readyState === 1) {
        try { this.ws.send(JSON.stringify(obj)); } catch (e) { /* no-op */ }
      }
    }

    on(type, fn) {
      if (!this.handlers[type]) this.handlers[type] = [];
      this.handlers[type].push(fn);
      return this;
    }

    _emit(type, data) {
      const list = this.handlers[type];
      if (!list) return;
      for (const fn of list) {
        try { fn(data); } catch (err) { console.error('Net handler hatası:', type, err); }
      }
    }

    /* out: { room, from, name, type, ... } */
    send(obj) {
      if (this.closed) return;
      const msg = Object.assign({ room: this.room, from: this.id, name: this.name, _id: uid('m') }, obj);
      this._transmit(msg);
    }

    _transmit(msg) {
      if (this.ws && this.ws.readyState === 1) this.wsSend(msg);
      if (this.useLocal) {
        try { if (this.bc) this.bc.postMessage(msg); } catch (e) { /* no-op */ }
        try {
          const key = LS_PREFIX + this.room + '_' + this.id;
          localStorage.setItem(key, JSON.stringify(msg));
        } catch (e) { /* no-op */ }
      }
    }

    _receive(msg) {
      if (!msg || this.closed) return;
      if (msg.room !== this.room) return;
      if (msg.from === this.id) return;
      if (msg._id) {
        if (this.seen[msg._id]) return;
        this.seen[msg._id] = true;
        const keys = Object.keys(this.seen);
        if (keys.length > 400) for (let i = 0; i < 200; i++) delete this.seen[keys[i]];
      }
      if (msg.type === 'hello') {
        this._emit('hello', { id: msg.from, name: msg.name || 'OYUNCU' });
        return;
      }
      if (msg.type === 'peers') {
        this.peers = Array.isArray(msg.peers) ? msg.peers : [];
        this._emit('peers', this.peers);
        return;
      }
      if (msg.type === 'welcome') {
        this.peers = Array.isArray(msg.peers) ? msg.peers : [];
        this._emit('welcome', { hostName: msg.name, peers: this.peers });
        return;
      }
      if (msg.type === 'bye') {
        this._emit('bye', { id: msg.from });
        return;
      }
      this._emit(msg.type, msg);
    }

    /* Host: odaya katılan istemcileri listeler */
    addPeer(id, name) {
      if (!id || id === this.id) return;
      if (!this.peers.some(p => p.id === id)) {
        this.peers.push({ id, name: name || 'OYUNCU' });
        this.peers = this.peers.slice(0, 11);
      }
      const roster = [{ id: this.id, name: this.name }].concat(this.peers);
      this.send({ type: 'peers', peers: roster });
    }

    removePeer(id) {
      this.peers = this.peers.filter(p => p.id !== id);
      this.send({ type: 'peers', peers: [{ id: this.id, name: this.name }].concat(this.peers) });
    }

    roster() {
      return [{ id: this.id, name: this.name }].concat(this.peers);
    }

    broadcast(obj) {
      this.send(obj);
    }

    leave() {
      if (this.closed) return;
      this.send({ type: 'bye' });
      this.closed = true;
      try { if (this.bc) this.bc.close(); } catch (e) { /* no-op */ }
      try { if (this.ws) this.ws.close(); } catch (e) { /* no-op */ }
      try { window.removeEventListener('storage', this._onStorageBound); } catch (e) { /* no-op */ }
      try { localStorage.removeItem(LS_PREFIX + this.room + '_' + this.id); } catch (e) { /* no-op */ }
      this.handlers = {};
    }
  }

  window.NetSession = NetSession;
  window.Net = { uid, defaultRelay: 'ws://localhost:8765' };
})();
