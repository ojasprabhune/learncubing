import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PerspectiveCamera, Quaternion, Scene, Shape, ShapeGeometry, Vector3, WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { faceAt, NORMALS, SLOTS, slotAt, SOLVED, turnOf, type Face, type Move, type State, type Vec } from '../cube/cube.ts'
import { COLORS, GO, MUTED, PLASTIC, WRONG } from './colors.ts'

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]
const Z = new Vector3(0, 0, 1)
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)
const HOME_VIEW = { turn: 0.62, tilt: 0.55 }

interface Sticker { mesh: Mesh<ShapeGeometry, MeshLambertMaterial>; cubie: Group }

export type Tone = 'go' | 'wrong'

/**
 * A cube made of 26 real pieces. A turn physically carries pieces to their new
 * places and leaves them there, so what you see is the result of the turns and
 * not a repaint of the expected answer.
 */
export class Cube3D {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(28, 1, 0.1, 100)
  private root = new Group()
  private cubies: { group: Group; body: Mesh<BufferGeometry, MeshLambertMaterial> }[] = []
  private stickers: Sticker[] = []
  private arrow: Group | null = null
  private view = { ...HOME_VIEW }
  private queued = false
  private busy: { finish: () => void } | null = null
  private flashing = 0
  private watcher: ResizeObserver
  private host: HTMLElement

  constructor(host: HTMLElement) {
    this.host = host
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
    this.scene.add(this.root, new AmbientLight('#ffffff', 2.3))
    const sun = new DirectionalLight('#ffffff', 1.1)
    sun.position.set(2, 6, 5)
    this.scene.add(sun)
    this.buildPieces()
    this.setState(SOLVED)
    this.watcher = new ResizeObserver(() => this.resize())
    this.watcher.observe(host)
    this.resize()
    this.listenForDrag()
  }

  private buildPieces() {
    const block = new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.1)
    const tile = new ShapeGeometry(roundedSquare(0.86, 0.13), 6)
    const at = new Map<string, Group>()
    SLOTS.forEach((slot) => {
      const id = slot.pos.join()
      let group = at.get(id)
      if (!group) {
        group = new Group()
        group.position.set(...(slot.pos as [number, number, number]))
        const body = new Mesh(block, new MeshLambertMaterial({ color: PLASTIC }))
        group.add(body)
        this.root.add(group)
        this.cubies.push({ group, body })
        at.set(id, group)
      }
      const mesh = new Mesh(tile, new MeshLambertMaterial())
      const n = new Vector3(...slot.normal)
      mesh.quaternion.setFromUnitVectors(Z, n)
      mesh.position.copy(n).multiplyScalar(0.4965)
      group.add(mesh)
      this.stickers.push({ mesh, cubie: group })
    })
  }

  /** Show a position. Slots whose sticker's home is not in `only` go gray. */
  setState(state: State, only?: ReadonlySet<number>) {
    this.busy?.finish()
    // Put every piece back in its own place, then paint.
    SLOTS.forEach((slot, i) => {
      const { cubie, mesh } = this.stickers[i]
      cubie.position.set(slot.pos[0], slot.pos[1], slot.pos[2])
      cubie.quaternion.identity()
      mesh.material.color.set(!only || only.has(state[i]) ? COLORS[faceAt(state, i)] : MUTED)
    })
    this.clearArrow()
    this.draw()
  }

  private layerOf(move: Move) {
    const { axis, layers, quarters } = turnOf(move)
    const inLayer = this.cubies.filter(({ group }) => layers.includes(Math.round(group.position.getComponent(axis))))
    return { axis, layers, quarters, inLayer }
  }

  /** Turn a layer. Resolves when it lands. A new turn or state finishes the current one first. */
  turn(move: Move, ms = 240): Promise<void> {
    this.busy?.finish()
    this.clearArrow()
    const { axis, quarters, inLayer } = this.layerOf(move)
    const from = inLayer.map(({ group }) => ({ group, p: group.position.clone(), q: group.quaternion.clone() }))
    const place = (angle: number) => {
      const spin = new Quaternion().setFromAxisAngle(AXES[axis], angle)
      for (const f of from) {
        f.group.position.copy(f.p).applyQuaternion(spin)
        f.group.quaternion.copy(spin).multiply(f.q)
      }
    }
    const total = (quarters * Math.PI) / 2
    return new Promise((resolve) => {
      const finish = () => {
        if (this.busy?.finish !== finish) return
        this.busy = null
        place(total)
        for (const { group } of from) group.position.round()
        this.draw()
        resolve()
      }
      this.busy = { finish }
      if (ms <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
      const t0 = performance.now()
      const long = Math.abs(quarters) === 2 ? ms * 1.4 : ms
      const step = () => {
        if (this.busy?.finish !== finish) return
        const t = (performance.now() - t0) / long
        if (t >= 1) return finish()
        place(total * ease(t))
        this.render()
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
  }

  /** A ribbon arrow lying on the layer, over the two sides you can see. */
  showArrow(move: Move, tone: Tone = 'go') {
    this.clearArrow()
    const { axis, layers, quarters } = turnOf(move)
    const path = ribbonPath(axis, quarters)
    const middle = layers.reduce((a, b) => a + b, 0) / layers.length
    const g = new Group()
    const width = 0.17 + 0.34 * (layers.length - 1)
    const edge = ribbon(path, axis, middle, width + 0.075, 0.06, '#000000', Math.abs(quarters) === 2, 0.075)
    const face = ribbon(path, axis, middle, width, 0.075, tone === 'go' ? GO : WRONG, Math.abs(quarters) === 2, 0)
    edge.renderOrder = 1
    face.renderOrder = 2
    g.add(edge, face)
    const point = (p: Vector3) => p.clone().addScaledVector(AXES[axis], middle)
    g.userData = { tail: point(path[0]), tip: point(path[path.length - 1]) }
    this.arrow = g
    this.root.add(g)
    this.draw()
  }

  clearArrow() {
    if (!this.arrow) return
    this.root.remove(this.arrow)
    this.arrow.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose() } })
    this.arrow = null
    this.draw()
  }

  /** Light up the gaps between a layer's stickers, twice. The sticker colours stay readable. */
  flash(move: Move, tone: Tone, times = 2) {
    const { inLayer } = this.layerOf(move)
    const id = ++this.flashing
    const color = new Color(tone === 'go' ? GO : WRONG)
    const t0 = performance.now()
    const length = 260
    const step = () => {
      const t = (performance.now() - t0) / length
      const over = t >= times || id !== this.flashing
      const glow = over ? 0 : Math.sin((t % 1) * Math.PI)
      for (const { body } of this.cubies) body.material.emissive.set(0)
      if (!over) for (const { body } of inLayer) body.material.emissive.copy(color).multiplyScalar(glow)
      this.render()
      if (!over) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  /** Swing round to see the back two sides, or return to the front. */
  lookFrom(side: 'front' | 'back') {
    this.glideTo({ turn: HOME_VIEW.turn + (side === 'back' ? Math.PI : 0), tilt: HOME_VIEW.tilt })
  }

  private glideTo(to: { turn: number; tilt: number }) {
    const from = { ...this.view }
    const t0 = performance.now()
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 380)
      this.view = { turn: from.turn + (to.turn - from.turn) * ease(t), tilt: from.tilt + (to.tilt - from.tilt) * ease(t) }
      this.aim()
      this.render()
      if (t < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  /** Tilt the whole cube, for matching the one in your hands. Null goes back to upright. */
  setTilt(q: Quaternion | null) {
    if (q) this.root.quaternion.copy(q)
    else this.root.quaternion.identity()
    this.draw()
  }

  private listenForDrag() {
    const el = this.renderer.domElement
    let last: { x: number; y: number } | null = null
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!last) return
      this.view.turn -= (e.clientX - last.x) * 0.009
      this.view.tilt = Math.max(-1.45, Math.min(1.45, this.view.tilt + (e.clientY - last.y) * 0.009))
      last = { x: e.clientX, y: e.clientY }
      this.aim()
      this.draw()
    }
    const up = () => { last = null }
    const reset = () => this.lookFrom('front')
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('dblclick', reset)
  }

  private aim() {
    const { turn, tilt } = this.view
    const r = 11.2 * Math.max(1, 1 / this.camera.aspect)
    this.camera.position.set(Math.sin(turn) * Math.cos(tilt) * r, Math.sin(tilt) * r, Math.cos(turn) * Math.cos(tilt) * r)
    this.camera.lookAt(0, 0, 0)
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.aim()
    this.render()
  }

  private draw() {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => { this.queued = false; this.render() })
  }

  private render() {
    this.renderer.render(this.scene, this.camera)
  }

  /** Read the cube back from the scene: which colour is showing in each slot right now. */
  readStickers(): (Face | 'muted')[] {
    const out: (Face | 'muted')[] = new Array(54)
    const names = new Map((Object.keys(COLORS) as Face[]).map((f) => [new Color(COLORS[f]).getHex(), f]))
    this.root.updateMatrixWorld(true)
    const undo = this.root.matrixWorld.clone().invert()
    for (const { mesh, cubie } of this.stickers) {
      const p = cubie.getWorldPosition(new Vector3()).applyMatrix4(undo).round()
      const n = Z.clone().transformDirection(mesh.matrixWorld).transformDirection(undo).round()
      const clean = (v: Vector3): Vec => [v.x + 0, v.y + 0, v.z + 0]
      out[slotAt(clean(p), clean(n))] = names.get(mesh.material.color.getHex()) ?? 'muted'
    }
    return out
  }

  /** Which way the arrow points, and where, for the tests. */
  readArrow(): { tail: number[]; tip: number[] } | null {
    return this.arrow && { tail: this.arrow.userData.tail.toArray(), tip: this.arrow.userData.tip.toArray() }
  }

  /** Where one sticker has physically got to since the last setState. */
  locate(sticker: number): number[] {
    return this.stickers[sticker].mesh.getWorldPosition(new Vector3()).toArray()
  }

  /** The drawn picture, plus where each slot facing you lands on it, for checking real pixels. */
  snapshot() {
    this.render()
    this.camera.updateMatrixWorld()
    const canvas = this.renderer.domElement
    const points = SLOTS.map((slot) => {
      const n = new Vector3(...slot.normal)
      const at = new Vector3(...slot.pos).addScaledVector(n, 0.5)
      if (this.camera.position.clone().sub(at).normalize().dot(n) < 0.15) return null
      const p = at.project(this.camera)
      return [((p.x + 1) / 2) * canvas.width, ((1 - p.y) / 2) * canvas.height]
    })
    return { url: canvas.toDataURL(), points }
  }

  dispose() {
    this.busy?.finish()
    this.flashing++
    this.watcher.disconnect()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

function roundedSquare(size: number, r: number): Shape {
  const a = size / 2
  const s = new Shape()
  s.moveTo(-a + r, -a).lineTo(a - r, -a).quadraticCurveTo(a, -a, a, -a + r).lineTo(a, a - r).quadraticCurveTo(a, a, a - r, a)
  s.lineTo(-a + r, a).quadraticCurveTo(-a, a, -a, a - r).lineTo(-a, -a + r).quadraticCurveTo(-a, -a, -a + r, -a)
  return s
}

/** Sides visible from the usual viewpoint. */
const VISIBLE: Face[] = ['U', 'F', 'R']

/**
 * The route the arrow takes: from the middle of one visible side, over the
 * shared edge, to the far end of the other, in the direction the layer turns.
 */
function ribbonPath(axis: 0 | 1 | 2, quarters: number): Vector3[] {
  const [a, b] = VISIBLE.map((f) => new Vector3(...NORMALS[f])).filter((n) => Math.abs(n.getComponent(axis)) < 0.5)
  const spin = Math.sign(quarters) || 1
  // The layer carries a's side toward b if a, b and the axis are right-handed.
  const forward = new Vector3().crossVectors(a, b).getComponent(axis) * spin > 0
  const [from, to] = forward ? [a, b] : [b, a]
  const R = 1.5
  const r = 0.28
  const pts: Vector3[] = []
  const add = (u: number, v: number) => pts.push(from.clone().multiplyScalar(u).addScaledVector(to, v))
  for (let i = 0; i <= 6; i++) add(R, -0.75 + ((R - r + 0.75) * i) / 6)
  for (let i = 1; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); add(R - r + r * Math.cos(t), R - r + r * Math.sin(t)) }
  for (let i = 1; i <= 8; i++) add(R - r - ((R - r + 1.0) * i) / 8, R)
  return pts
}

function ribbon(path: Vector3[], axis: 0 | 1 | 2, middle: number, half: number, lift: number, color: string, double: boolean, grow: number) {
  const across = AXES[axis]
  const verts: number[] = []
  const out = path.map((p, i) => {
    const t = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize()
    const n = new Vector3().crossVectors(t, across)
    if (n.dot(p) < 0) n.negate()
    return { p: p.clone().addScaledVector(n, lift).addScaledVector(across, middle), t }
  })
  const tri = (...v: Vector3[]) => v.forEach((x) => verts.push(x.x, x.y, x.z))
  const side = (p: Vector3, w: number) => p.clone().addScaledVector(across, w)
  const last = out[out.length - 1]
  const headLength = 0.52
  const head = (tip: Vector3, t: Vector3) => {
    const base = tip.clone().addScaledVector(t, -headLength - grow)
    const top = tip.clone().addScaledVector(t, grow * 1.6)
    const w = half + 0.22 + grow * 0.9
    tri(top, side(base, w), side(base, -w))
  }
  // Stop the band where the head begins.
  let used = 0
  let end = out.length - 1
  while (end > 0 && used < headLength * 0.9) { used += out[end].p.distanceTo(out[end - 1].p); end-- }
  const first = out[0].p.clone().addScaledVector(out[0].t, -grow)
  const band = [{ p: first }, ...out.slice(1, end + 1), { p: last.p.clone().addScaledVector(last.t, -headLength * 0.9) }]
  for (let i = 0; i + 1 < band.length; i++) {
    const a = band[i].p, b = band[i + 1].p
    tri(side(a, half), side(b, half), side(b, -half))
    tri(side(a, half), side(b, -half), side(a, -half))
  }
  head(last.p, last.t)
  // A half turn gets a second head behind the first.
  if (double) head(last.p.clone().addScaledVector(last.t, -0.5), last.t)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(verts, 3))
  return new Mesh(g, new MeshBasicMaterial({ color, side: DoubleSide }))
}
