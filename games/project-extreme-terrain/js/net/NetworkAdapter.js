// Multiplayer-ready transport boundary. There is NO fake networking here: this local adapter
// defines the snapshot contract that a real WebSocket/WebRTC transport can implement later.
export class NetworkAdapter {
  constructor(game) {
    this.game = game;
    this.connected = false;
    this.localPlayerId = 'local_player';
    this.sequence = 0;
    this.outbox = [];
    this.snapshotHz = 12;
    this._acc = 0;
    this.remotePlayers = new Map(); // reserved for real remote peers
  }

  /** Called by a real transport implementation when a socket opens. */
  connect(transport = null) {
    this.transport = transport;
    this.connected = !!transport && typeof transport.send === 'function';
  }

  disconnect() { this.connected = false; this.transport = null; }

  /** Serialise the local player + active vehicle into a transport-friendly snapshot. */
  buildSnapshot() {
    const g = this.game;
    const v = g.physics;
    const p = g.player;
    return {
      type: 'snapshot', seq: ++this.sequence, t: Date.now(),
      playerId: this.localPlayerId,
      inVehicle: g.inVehicle,
      vehicleId: g.garage.activeVehicleId,
      vehicleOwnerId: g.garage.activeInst?.networkId ? this.localPlayerId : this.localPlayerId,
      vehicle: v ? v.serializeState() : null,
      onFoot: g.inVehicle ? null : { p: [p.pos.x, p.pos.y, p.pos.z], yaw: p.yaw, speed: p.speed },
      world: {
        weatherId: g.weather.weatherId, timeHours: g.weather.timeHours,
        missionId: g.missions.active?.id || null, missionStage: g.missions.active?.stage ?? null,
        waypoint: g.missions.waypoint,
      },
    };
  }

  /** Sample rate-limited outgoing state. Replace transport with a real network sender later. */
  tick(dt) {
    this._acc += dt;
    if (this._acc < 1 / this.snapshotHz) return;
    this._acc = 0;
    const snapshot = this.buildSnapshot();
    if (this.connected && this.transport) {
      this.transport.send(snapshot);
    } else {
      // Bounded local ring buffer useful for replay/debug or handing to a future transport.
      this.outbox.push(snapshot);
      if (this.outbox.length > 32) this.outbox.shift();
    }
  }

  /** Apply an inbound remote snapshot to a registered remote proxy (owned by future netcode). */
  applyRemoteSnapshot(snapshot) {
    if (!snapshot || snapshot.playerId === this.localPlayerId) return;
    const peer = this.remotePlayers.get(snapshot.playerId);
    if (peer && peer.vehiclePhysics && snapshot.vehicle) peer.vehiclePhysics.applyRemoteState(snapshot.vehicle);
    if (peer && peer.onFoot) { peer.onFoot.pos.fromArray(snapshot.onFoot.p); peer.onFoot.yaw = snapshot.onFoot.yaw; }
  }
}
