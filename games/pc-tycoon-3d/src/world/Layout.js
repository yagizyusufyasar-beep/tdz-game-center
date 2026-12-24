/**
 * Dükkân ölçüleri ve sabit sahne koordinatları.
 * Tüm modüller aynı sayıları kullansın diye tek yerde toplanmıştır.
 */

export const ROOM = {
  halfW: 7.0,        // iç genişlik: -7 .. +7 (14 m)
  halfD: 5.5,        // iç derinlik: -5.5 .. +5.5 (11 m)
  height: 3.8,       // iç tavan yüksekliği
  wallThickness: 0.3,
};

export const SPAWN = {
  x: 0.35,
  y: 0,
  z: 0.9,
  yaw: Math.PI, // -Z yönüne, çalışma masasına bakar
};

/**
 * Oyuncunun sahip olabileceği bilgisayar istasyonları.
 * - rotationY, PCBuilder kasa yönüdür (yerel +X cam yüzeyi dünyada nereye bakar).
 *   -π/2 → cam +Z yönüne (odaya) bakar (atölye masası).
 *   π    → cam -X yönüne (dükkân merkezine) bakar (sağ duvardaki kaideler).
 */
export const PC_STATIONS = [
  {
    id: 'bench',
    name: 'Atölye Masası',
    x: 2.72,
    y: 0.92,
    z: -4.46,
    rotationY: -Math.PI / 2,
    interactDistance: 1.25,
    interactRadius: 1.85,
  },
  {
    id: 'stand-a',
    name: 'Teşhir Standı 1',
    x: 6.18,
    y: 0.665,
    z: 2.05,
    rotationY: Math.PI,
    interactDistance: 1.22,
    interactRadius: 1.5,
  },
  {
    id: 'stand-b',
    name: 'Teşhir Standı 2',
    x: 6.18,
    y: 0.665,
    z: 3.65,
    rotationY: Math.PI,
    interactDistance: 1.22,
    interactRadius: 1.5,
  },
  {
    id: 'stand-c',
    name: 'Test Standı',
    x: 6.18,
    y: 0.665,
    z: 0.5,
    rotationY: Math.PI,
    interactDistance: 1.22,
    interactRadius: 1.5,
  },
];

/** Kasanın cam yüzeyinin baktığı yatay yön (yerel +X'in dünya karşılığı). */
export function getStationGlassNormal(station) {
  return {
    x: Math.cos(station.rotationY),
    z: -Math.sin(station.rotationY),
  };
}

/** Oyuncunun E tuşuyla etkileşime gireceği zemin noktası. */
export function getStationInteractPoint(station) {
  const n = getStationGlassNormal(station);
  return {
    x: station.x + n.x * station.interactDistance,
    z: station.z + n.z * station.interactDistance,
    radius: station.interactRadius,
  };
}
