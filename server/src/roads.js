// Zambia's main towns and trunk roads. Distances are approximate road kilometres.
// This gives sensible distances without a paid maps key. To use live Google
// distances instead, replace routeBetween() with a call to the Google Routes API.

export const TOWNS = {
  Lusaka: [-15.4167, 28.2833], Chongwe: [-15.3292, 28.6820], Kafue: [-15.7691, 28.1814],
  Mazabuka: [-15.8560, 27.7480], Monze: [-16.2833, 27.4833], Choma: [-16.8065, 26.9531],
  Kalomo: [-17.0333, 26.4833], Livingstone: [-17.8419, 25.8543], Sesheke: [-17.4759, 24.2968],
  Chirundu: [-16.0271, 28.8509], Siavonga: [-16.5382, 28.7088],
  Kabwe: [-14.4469, 28.4464], 'Kapiri Mposhi': [-13.9715, 28.6699], Ndola: [-12.9587, 28.6366],
  Luanshya: [-13.1367, 28.4166], Kitwe: [-12.8024, 28.2132], Kalulushi: [-12.8415, 28.0948],
  Mufulira: [-12.5498, 28.2407], Chingola: [-12.5289, 27.8838], Chililabombwe: [-12.3647, 27.8279],
  Solwezi: [-12.1688, 26.3894], Kalumbila: [-12.2500, 25.3300], Mwinilunga: [-11.7358, 24.4293],
  Mkushi: [-13.6202, 29.3939], Serenje: [-13.2325, 30.2352], Mpika: [-11.8343, 31.4529],
  Chinsali: [-10.5414, 32.0816], Isoka: [-10.1606, 32.6335], Nakonde: [-9.3396, 32.7496],
  Kasama: [-10.2129, 31.1808], Mbala: [-8.8403, 31.3659], Mpulungu: [-8.7624, 31.1141],
  Samfya: [-11.3649, 29.5565], Mansa: [-11.1998, 28.8943],
  Nyimba: [-14.5566, 30.8149], Petauke: [-14.2426, 31.3253], Katete: [-14.0600, 32.0440],
  Chipata: [-13.6333, 32.6500], Lundazi: [-12.2929, 33.1782],
  Mumbwa: [-14.9783, 27.0619], Kaoma: [-14.7833, 24.8000], Mongu: [-15.2484, 23.1274],
};

export const ROADS = [
  ['Lusaka', 'Chongwe', 45], ['Lusaka', 'Kafue', 45], ['Kafue', 'Mazabuka', 80], ['Mazabuka', 'Monze', 62],
  ['Monze', 'Choma', 98], ['Choma', 'Kalomo', 63], ['Kalomo', 'Livingstone', 127], ['Livingstone', 'Sesheke', 200],
  ['Kafue', 'Chirundu', 92], ['Kafue', 'Siavonga', 150], ['Chirundu', 'Siavonga', 85],
  ['Lusaka', 'Kabwe', 139], ['Kabwe', 'Kapiri Mposhi', 65], ['Kapiri Mposhi', 'Ndola', 115],
  ['Ndola', 'Kitwe', 60], ['Ndola', 'Luanshya', 35], ['Luanshya', 'Kitwe', 45], ['Ndola', 'Mufulira', 65],
  ['Kitwe', 'Kalulushi', 15], ['Kitwe', 'Mufulira', 45], ['Kitwe', 'Chingola', 50],
  ['Chingola', 'Chililabombwe', 25], ['Chingola', 'Solwezi', 172], ['Solwezi', 'Kalumbila', 150],
  ['Kalumbila', 'Mwinilunga', 135], ['Kapiri Mposhi', 'Mkushi', 93], ['Mkushi', 'Serenje', 110],
  ['Serenje', 'Mpika', 235], ['Mpika', 'Chinsali', 170], ['Chinsali', 'Isoka', 100], ['Isoka', 'Nakonde', 110],
  ['Mpika', 'Kasama', 210], ['Kasama', 'Mbala', 165], ['Mbala', 'Mpulungu', 40],
  ['Serenje', 'Samfya', 290], ['Samfya', 'Mansa', 85],
  ['Chongwe', 'Nyimba', 280], ['Nyimba', 'Petauke', 70], ['Petauke', 'Katete', 90], ['Katete', 'Chipata', 85],
  ['Chipata', 'Lundazi', 180], ['Lusaka', 'Mumbwa', 150], ['Mumbwa', 'Kaoma', 245], ['Kaoma', 'Mongu', 205],
];

const graph = {};
for (const [a, b, km] of ROADS) {
  (graph[a] ??= []).push([b, km]);
  (graph[b] ??= []).push([a, km]);
}

const rad = (d) => (d * Math.PI) / 180;
export function straightKm([lat1, lng1], [lat2, lng2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function nearestTown(point) {
  return Object.keys(TOWNS).reduce((best, t) =>
    straightKm(point, TOWNS[t]) < straightKm(point, TOWNS[best]) ? t : best);
}

function shortestPath(from, to) {
  const dist = { [from]: 0 };
  const prev = {};
  const open = new Set([from]);
  while (open.size) {
    const here = [...open].reduce((a, b) => (dist[a] <= dist[b] ? a : b));
    if (here === to) break;
    open.delete(here);
    for (const [next, km] of graph[here]) {
      if (dist[here] + km < (dist[next] ?? Infinity)) {
        dist[next] = dist[here] + km;
        prev[next] = here;
        open.add(next);
      }
    }
  }
  const towns = [to];
  while (towns[0] !== from) towns.unshift(prev[towns[0]]);
  return { km: dist[to], towns };
}

const WINDING = 1.35; // local roads are longer than a straight line

/** Road distance and path between two [lat, lng] points. */
export function routeBetween(from, to) {
  const a = nearestTown(from);
  const b = nearestTown(to);
  const direct = straightKm(from, to);
  if (a === b || direct < 15) {
    return { km: Math.max(1, Math.round(direct * WINDING)), points: [from, to], via: [] };
  }
  const path = shortestPath(a, b);
  const km = path.km + (straightKm(from, TOWNS[a]) + straightKm(to, TOWNS[b])) * WINDING;
  return {
    km: Math.round(km),
    points: [from, ...path.towns.map((t) => TOWNS[t]), to],
    via: path.towns.slice(1, -1),
  };
}

/** The [lat, lng] at a fraction (0 to 1) of the way along a route. */
export function pointAlong(points, fraction) {
  const legs = points.slice(1).map((p, i) => straightKm(points[i], p));
  let left = legs.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, fraction));
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i] && legs[i] > 0) {
      const t = left / legs[i];
      return [0, 1].map((k) => points[i][k] + (points[i + 1][k] - points[i][k]) * t);
    }
    left -= legs[i];
  }
  return points.at(-1);
}

/** How far along a route a live GPS position is, judged by the closest point on it. */
export function progressAt(points, position) {
  let best = 0;
  let bestKm = Infinity;
  for (let i = 0; i <= 400; i++) {
    const km = straightKm(pointAlong(points, i / 400), position);
    if (km < bestKm) { bestKm = km; best = i / 400; }
  }
  return best;
}
