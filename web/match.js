// Coordinates are fractions of the clip width and height. One bin per 100 ms.
export function bin(samples) {
  const bins = Array.from({ length: 180 }, () => [0, 0, 0])
  for (const [ms, x, y] of samples) {
    const b = bins[Math.floor(ms / 100)]
    if (!b || !Number.isFinite(x) || !Number.isFinite(y)) continue
    b[0] += Math.max(-0.15, Math.min(1.15, x))
    b[1] += Math.max(-0.15, Math.min(1.15, y))
    b[2]++
  }
  return bins.map(([x,y,n]) => n ? [x/n, y/n] : null)
}

export function smooth(path) {
  return path.map((p,i) => {
    if (!p) return null
    const left = path[i-1] || p, right = path[i+1] || p
    return p.map((v,j) => (2*v + left[j] + right[j])/4)
  })
}

// Correlate in pixel proportions, removing constant calibration offsets on both axes.
function similarity(query, ref, delay) {
  let n=0, sx=0, sy=0, su=0, sv=0, aa=0, bb=0, ab=0
  for (let i=0; i<query.length; i++) {
    const q = query[i], r = ref[i-delay]
    if (!q || !r) continue
    const x = q[0], y = q[1]*9/16, u = r[0], v = r[1]*9/16
    n++
    sx += x; sy += y; su += u; sv += v
    aa += x*x + y*y
    bb += u*u + v*v
    ab += x*u + y*v
  }
  const a = aa - (sx*sx+sy*sy)/n
  const b = bb - (su*su+sv*sv)/n
  if (a < 1e-8 || b < 1e-8) return null
  return (ab - (sx*su+sy*sv)/n) / Math.sqrt(a*b)
}

export function match(samples, library) {
  const path = smooth(bin(samples))
  const coverage = path.filter(Boolean).length / path.length
  const empty = {prediction:null, ranking:[], coverage, path}
  if (coverage < 0.5) return empty
  const ranking = []
  for (const [key, trace] of Object.entries(library)) {
    const ref = smooth(trace)
    const scores = [-1, 0, 1].map(delay => similarity(path, ref, delay)).filter(Number.isFinite)
    if (!scores.length) return empty
    ranking.push({key, score:Math.max(...scores)})
  }
  ranking.sort((a,b) => b.score-a.score)
  const prediction = ranking[0].score === ranking[1].score ? null : ranking[0].key
  return {prediction, ranking, coverage, path}
}
