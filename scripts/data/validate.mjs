// Checks the S2 acceptance criteria. Usage: node scripts/data/validate.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const DIR = new URL('../../public/data/', import.meta.url)
let failures = 0
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`)
  if (!ok) failures++
}

const finite = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
const ringOk = (r) =>
  r.length >= 4 && r.every(finite) && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]
const polyOk = (p) => p.length > 0 && p.every(ringOk)
const geomOk = {
  Point: finite,
  LineString: (c) => c.length >= 2 && c.every(finite),
  Polygon: polyOk,
  MultiPolygon: (c) => c.length > 0 && c.every(polyOk),
}

function load(name) {
  try {
    const { features } = JSON.parse(readFileSync(new URL(name, DIR), 'utf8'))
    const bad = features.filter((f) => !geomOk[f.geometry?.type]?.(f.geometry.coordinates)).length
    check(features.length > 0 && bad === 0, `${name}: ${features.length} features, ${bad} invalid`)
    return features
  } catch (e) {
    check(false, `${name}: ${e.message}`)
    return []
  }
}

const buildings = load('buildings.geojson')
const roads = load('roads.geojson')
const stations = load('stations.geojson')
const zone = load('zone-y10-7.geojson')
const readme = readFileSync(new URL('README.md', DIR), 'utf8')

for (const [label, list, num, src, values] of [
  ['buildings', buildings, 'height_m', 'height_source', ['height', 'num_floors', 'default']],
  ['roads', roads, 'width_m', 'width_source', ['tag', 'lanes', 'class', 'measured']],
]) {
  const bad = list.filter(
    (f) => !(typeof f.properties[num] === 'number' && f.properties[num] > 0 && values.includes(f.properties[src])),
  ).length
  check(bad === 0, `${label}: ${bad} without a positive ${num} and a ${src}`)
  for (const v of values) {
    const n = list.filter((f) => f.properties[src] === v).length
    const text = `${v} ${n} (${((100 * n) / list.length).toFixed(1)}%)`
    check(readme.includes(text), `README states ${label} ${text}`)
  }
}

// zone ring: no two non-adjacent edges cross or touch
const ring = zone[0]?.geometry.coordinates[0] ?? []
const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
const within = (a, b, p) => [0, 1].every((k) => p[k] >= Math.min(a[k], b[k]) && p[k] <= Math.max(a[k], b[k]))
const hits = (a, b, c, d) => {
  const [o1, o2, o3, o4] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)]
  return (
    (o1 * o2 < 0 && o3 * o4 < 0) ||
    (o1 === 0 && within(a, b, c)) || (o2 === 0 && within(a, b, d)) ||
    (o3 === 0 && within(c, d, a)) || (o4 === 0 && within(c, d, b))
  )
}
const n = ring.length - 1
let crossings = 0
for (let i = 0; i < n; i++)
  for (let j = i + 2; j < n; j++)
    if (!(i === 0 && j === n - 1) && hits(ring[i], ring[i + 1], ring[j], ring[j + 1])) crossings++
check(zone.length === 1 && zone[0].geometry.type === 'Polygon' && crossings === 0, `zone: one Polygon, ${n} edges, ${crossings} self-intersections`)

const contains = ([x, y]) => {
  let inside = false
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[i + 1]
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside
  }
  return inside
}

// metres from a point to the zone ring
const M = [108150, 111320] // metres per degree at 13.73 N
const gap = (c) =>
  Math.min(...ring.slice(0, n).map((a, i) => {
    const d = [0, 1].map((k) => (ring[i + 1][k] - a[k]) * M[k])
    const p = [0, 1].map((k) => (c[k] - a[k]) * M[k])
    const t = Math.max(0, Math.min(1, (p[0] * d[0] + p[1] * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)))
    return Math.hypot(p[0] - t * d[0], p[1] - t * d[1])
  }))

const lonLat = (p) => p.map((v) => v.toFixed(6)).join(', ')
const metres = (a, b) => Math.hypot((a[0] - b[0]) * M[0], (a[1] - b[1]) * M[1])
const linesNamed = (name) => roads.filter((r) => r.properties.name === name).map((r) => r.geometry.coordinates)

// a. Phrom Phong BTS stands over Sukhumvit, the zone's north edge: it must be at the boundary or overlap
const phrom = stations.find((s) => s.properties.name === 'Phrom Phong' && s.properties.network === 'BTS')
if (phrom) {
  const g = phrom.geometry
  const rings = g.type === 'Point' ? [[g.coordinates]] : (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p) => p[0])
  const edges = (r) => r.slice(0, -1).map((a, i) => [a, r[i + 1]])
  const overlaps =
    rings.some((r) => r.some(contains) || edges(r).some(([a, b]) => edges(ring).some(([c, d]) => hits(a, b, c, d))))
  // sample the outline every tenth of an edge (platform edges are short, so this is under 15 m)
  const samples = rings.flatMap((r) =>
    r.length === 1 ? r : edges(r).flatMap(([a, b]) =>
      Array.from({ length: 11 }, (_, k) => [0, 1].map((i) => a[i] + (k / 10) * (b[i] - a[i])))))
  const d = overlaps ? 0 : Math.min(...samples.map(gap))
  check(overlaps || d <= 25, `Phrom Phong BTS (${g.type}) is ${d.toFixed(1)} m from the zone${overlaps ? ' (intersects)' : ''}, limit 25 m`)
} else check(false, 'Phrom Phong BTS is in stations.geojson')

// b. the middle of a soi inside the zone: half way along the longest shortest path through its segments
function midpoint(lines) {
  const graph = new Map()
  const node = (p) => graph.get(String(p)) ?? graph.set(String(p), { p, next: [] }).get(String(p))
  for (const line of lines)
    line.slice(1).forEach((b, i) => {
      const [u, v] = [node(line[i]), node(b)]
      u.next.push([v, metres(u.p, v.p)])
      v.next.push([u, metres(u.p, v.p)])
    })
  let best = { length: -1 }
  for (const start of graph.values()) {
    const dist = new Map([[start, 0]])
    const prev = new Map()
    const open = new Set([start])
    while (open.size) {
      const u = [...open].reduce((a, b) => (dist.get(a) <= dist.get(b) ? a : b))
      open.delete(u)
      for (const [v, w] of u.next)
        if (dist.get(u) + w < (dist.get(v) ?? Infinity)) {
          dist.set(v, dist.get(u) + w)
          prev.set(v, u)
          open.add(v)
        }
    }
    for (const [end, length] of dist) if (length > best.length) best = { length, end, dist, prev }
  }
  if (best.length <= 0) return null
  let v = best.end
  while (best.dist.get(best.prev.get(v)) > best.length / 2) v = best.prev.get(v)
  const u = best.prev.get(v)
  const t = (best.length / 2 - best.dist.get(u)) / (best.dist.get(v) - best.dist.get(u))
  return { point: [0, 1].map((k) => u.p[k] + t * (v.p[k] - u.p[k])), length: best.length }
}
const soi = [22, 20, 16].find((n) => linesNamed(`ซอยสุขุมวิท ${n}`).length > 0)
const mid = soi && midpoint(linesNamed(`ซอยสุขุมวิท ${soi}`))
check(
  Boolean(mid) && contains(mid.point),
  mid ? `zone contains the midpoint of Soi Sukhumvit ${soi} (${lonLat(mid.point)}; line ${mid.length.toFixed(0)} m)` : 'Soi Sukhumvit 22, 20 or 16 is in roads.geojson',
)

// c. Ratchadaphisek itself is outside: the annex boundary is 200 m east of it
const ratchada = linesNamed('ถนนรัชดาภิเษก').flat()
const meetingLat = (name) => {
  const other = linesNamed(name).flat()
  return ratchada.map((p) => [Math.min(...other.map((q) => metres(p, q))), p[1]]).sort((a, b) => a[0] - b[0])[0]?.[1]
}
const halfway = (meetingLat('ถนนสุขุมวิท') + meetingLat('ถนนพระรามที่ 4')) / 2
const west = [...ratchada].sort((a, b) => Math.abs(a[1] - halfway) - Math.abs(b[1] - halfway))[0]
check(Boolean(west) && !contains(west), `zone does not contain the point on Ratchadaphisek Road (${west && lonLat(west)}; ${west && gap(west).toFixed(0)} m from the zone)`)

// d.
const north = [100.564, 13.742]
const latsAtNorth = roads
  .filter((r) => r.properties.name === 'ถนนสุขุมวิท')
  .flatMap(({ geometry: { coordinates: c } }) =>
    c.slice(1).flatMap((b, i) => {
      const a = c[i]
      if ((a[0] - north[0]) * (b[0] - north[0]) > 0 || a[0] === b[0]) return []
      return [a[1] + ((north[0] - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]
    }),
  )
check(
  latsAtNorth.length > 0 && north[1] > Math.max(...latsAtNorth),
  `test point ${north[1]} N is north of Sukhumvit (road at ${Math.max(...latsAtNorth).toFixed(6)} N)`,
)
check(!contains(north), 'zone does not contain the point north of Sukhumvit')

// stations: platforms belong to one station only and sit at its node
const platformKeys = stations
  .filter((s) => s.properties.geometry_source === 'platform')
  .flatMap((s) => s.geometry.coordinates.map((p) => JSON.stringify(p)))
check(new Set(platformKeys).size === platformKeys.length, `stations: ${platformKeys.length} platform polygons, ${platformKeys.length - new Set(platformKeys).size} shared`)
for (const { properties: p, geometry: g } of stations.filter((s) => s.properties.geometry_source === 'platform')) {
  const far = Math.max(...g.coordinates.map(([r]) => {
    const pts = r.slice(0, -1)
    return metres([0, 1].map((k) => pts.reduce((s, q) => s + q[k], 0) / pts.length), p.node ?? [0, 0])
  }))
  check(far <= 100, `stations: ${p.network} ${p.name} platforms are within ${far.toFixed(0)} m of its node, limit 100 m`)
}

// every one-way line with an opposite-direction partner of the same name within 80 m must be measured
const DUAL = ['trunk', 'primary', 'secondary', 'tertiary']
const xy = ([x, y]) => [x * M[0], y * M[1]]
const oneways = roads
  .filter(({ properties: p }) => p.name && DUAL.includes(p.class) && p.oneway)
  .map(({ geometry, properties }) => ({ p: properties, pts: geometry.coordinates.map(xy) }))
function at(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (s <= d || i === pts.length - 1) return [0, 1].map((k) => a[k] + Math.min(1, s / d) * (b[k] - a[k]))
    s -= d
  }
}
function hasPartner(road) {
  const length = road.pts.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - road.pts[i][0], b[1] - road.pts[i][1]), 0)
  const count = Math.max(Math.floor(length / 5), 1)
  const others = oneways.filter((o) => o !== road && o.p.name === road.p.name)
  return Array.from({ length: count }, (_, k) => ((k + 0.5) * length) / count).some((s) => {
    const p = at(road.pts, s)
    const [a, b] = [at(road.pts, Math.max(s - 1, 0)), at(road.pts, Math.min(s + 1, length))]
    const u = [0, 1].map((k) => (b[k] - a[k]) * road.p.oneway)
    return others.some((o) =>
      o.pts.slice(1).some((d, i) => {
        const c = o.pts[i]
        const v = [d[0] - c[0], d[1] - c[1]]
        const len = Math.hypot(...v)
        const t = ((p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1]) / len ** 2
        if (!(t >= 0 && t <= 1)) return false
        const cos = (o.p.oneway * (u[0] * v[0] + u[1] * v[1])) / (Math.hypot(...u) * len)
        const off = Math.hypot(p[0] - c[0] - t * v[0], p[1] - c[1] - t * v[1])
        return cos <= -Math.cos((20 * Math.PI) / 180) && off >= 3 && off <= 80
      }),
    )
  })
}
const paired = oneways.filter(hasPartner)
const missed = paired.filter((r) => r.p.width_source !== 'measured')
for (const r of missed) console.log(`     unmeasured: ${r.p.name} ${r.p.class} ${r.p.id}`)
check(paired.length > 0 && missed.length === 0, `roads: ${paired.length} one-way lines have an opposite partner, ${missed.length} of them not measured`)

// right-of-way of Sukhumvit beside the zone
const lons = ring.map((p) => p[0])
const sukhumvit = roads.filter((r) => r.properties.name === 'ถนนสุขุมวิท' &&
  r.geometry.coordinates.some((p) => p[0] >= Math.min(...lons) && p[0] <= Math.max(...lons)))
const widths = sukhumvit.filter((r) => r.properties.width_source === 'measured').map((r) => r.properties.width_m).sort((a, b) => a - b)
console.log(`     Sukhumvit beside the zone: ${widths.length} of ${sukhumvit.length} segments measured, width_m ${widths[0]} to ${widths.at(-1)}, median ${widths[widths.length >> 1]}${widths.some((w) => w < 20 || w > 50) ? ' (OUTSIDE 20-50 m, report)' : ''}`)
check(widths.some((w) => w >= 20 && w <= 50), `roads: ${widths.filter((w) => w >= 20 && w <= 50).length} Sukhumvit segments beside the zone are measured in 20-50 m`)
const badMeasured = roads.filter((r) => r.properties.width_source === 'measured' && !(r.properties.carriageway_width_m > 0)).length
check(badMeasured === 0, `roads: ${badMeasured} measured without carriageway_width_m`)

let total = 0
for (const name of readdirSync(DIR)) {
  const size = gzipSync(readFileSync(new URL(name, DIR))).length
  total += size
  console.log(`     ${name}: ${size} bytes gzip`)
}
check(total < 10 * 1024 * 1024, `public/data gzip total ${total} bytes < 10 MB`)

console.log(failures ? `${failures} check(s) failed` : 'all checks passed')
process.exit(failures ? 1 : 0)
