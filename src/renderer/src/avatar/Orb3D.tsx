// Die 3D-Kugel von Helios (Stufe 6): Kern mit Licht, Glanz, fließender Energie und Randleuchten,
// eine Gitterschale und drei schräge Partikelringe. Nur sie trägt Farbe; die Farbe zeigt den Zustand.

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { AnimationLevel } from '../../../shared/types'

export type OrbMood = 'bereit' | 'denkt' | 'arbeitet' | 'wartet' | 'fehler' | 'fertig'

export const MOOD_COLOR: Record<OrbMood, string> = {
  bereit: '#ffffff',
  denkt: '#6fb6ff',
  arbeitet: '#b48cff',
  wartet: '#ffc44d',
  fehler: '#ff5a5a',
  fertig: '#5dffa8'
}

/** Tempo je Zustand: denkt und arbeitet drehen schneller */
const MOOD_SPEED: Record<OrbMood, number> = { bereit: 1, denkt: 2.4, arbeitet: 3, wartet: 1.6, fehler: 0.6, fertig: 1.4 }
/** Tempo je Animationsstufe aus den Einstellungen; Ruhig = steht still */
const LEVEL_SPEED: Record<AnimationLevel, number> = { calm: 0, live: 0.7, power: 1, max: 1.5 }

const VERT = 'varying vec3 n; varying vec3 v; varying vec3 p; void main(){ p=position; n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }'
const CORE_FRAG = `uniform vec3 c; uniform float t; varying vec3 n; varying vec3 v; varying vec3 p;
float h(vec3 q){ return fract(sin(dot(q,vec3(12.9898,78.233,45.164)))*43758.5453); }
float no(vec3 q){ vec3 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 L=normalize(vec3(.6,.7,.8)); float d=max(dot(n,L),0.);
  float sp=pow(max(dot(reflect(-L,n),v),0.),48.);
  float fr=pow(1.-max(dot(n,v),0.),3.);
  float e=no(p*1.5+vec3(0.,t*.25,t*.15))*.65+no(p*3.1-vec3(t*.2,0.,0.))*.35;
  float band=pow(smoothstep(.35,.95,e),2.2)*(.4+.6*d);
  vec3 col=vec3(.015)+vec3(.09)*d+c*band*.9+c*fr*1.25+vec3(sp)*.9;
  gl_FragColor=vec4(col,1.); }`
const GLOW_FRAG = 'uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f=pow(max(dot(n,v),0.),5.); gl_FragColor=vec4(c,f*.85); }'

interface Scene {
  setColor: (hex: string) => void
  setSpeed: (s: number) => void
  dispose: () => void
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function build(canvas: HTMLCanvasElement): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
  cam.position.set(0, 0.8, 8.4)
  cam.lookAt(0, 0, 0)

  const color = new THREE.Color('#ffffff')
  const target = new THREE.Color('#ffffff')
  const U = { c: { value: color }, t: { value: 0 } }
  const g = new THREE.Group()
  scene.add(g)

  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 128), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: CORE_FRAG }))
  g.add(core)
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 64, 64),
    new THREE.ShaderMaterial({ uniforms: { c: U.c }, vertexShader: VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending })
  )
  g.add(glow)
  const shellMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16 })
  const shell = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.55, 2)), shellMat)
  g.add(shell)

  const rings: THREE.Points[] = []
  const ringMats: THREE.PointsMaterial[] = []
  for (const [tilt, rad, n] of [[0.35, 1.85, 160], [-0.9, 2.15, 180], [1.3, 2.45, 210]] as const) {
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const j = (Math.random() - 0.5) * 0.06
      pos[i * 3] = Math.cos(a) * (rad + j)
      pos[i * 3 + 1] = j
      pos[i * 3 + 2] = Math.sin(a) * (rad + j)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ color, size: 0.045, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    const pts = new THREE.Points(geo, mat)
    pts.rotation.x = tilt
    pts.rotation.z = tilt * 0.6
    g.add(pts)
    rings.push(pts)
    ringMats.push(mat)
  }

  const size = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    renderer.setSize(w, h, false)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(size)
  ro.observe(canvas)
  size()

  let speed = 1
  let shown = 1
  let t = 0
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    shown += (speed - shown) * Math.min(1, dt * 3)
    t += dt * shown
    U.t.value = t
    color.lerp(target, Math.min(1, dt * 4))
    shellMat.color.copy(color)
    for (const m of ringMats) m.color.copy(color)
    rings.forEach((r, i) => (r.rotation.y += 0.24 * dt * shown * (i + 1)))
    shell.rotation.y += 0.12 * dt * shown
    shell.rotation.x += 0.06 * dt * shown
    core.scale.setScalar(1 + Math.sin(t * 2) * 0.02)
    g.rotation.y = Math.sin(t * 0.3) * 0.15
    renderer.render(scene, cam)
  })

  return {
    setColor: (hex) => target.set(hex),
    setSpeed: (s) => (speed = s),
    dispose: () => {
      renderer.setAnimationLoop(null)
      ro.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
        else mat?.dispose()
      })
      renderer.dispose()
    }
  }
}

/** 3D-Kugel. Ohne WebGL zeigt sie eine flache Ersatzkugel in derselben Farbe. */
export function Orb3D({ mood, level, className }: { mood: OrbMood; level: AnimationLevel; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const sc = useRef<Scene | null>(null)
  const gl = useRef<boolean>(hasWebGL())
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (!gl.current || !ref.current) return
    try {
      sc.current = build(ref.current)
    } catch {
      gl.current = false
    }
    return () => {
      sc.current?.dispose()
      sc.current = null
    }
  }, [])

  useEffect(() => {
    sc.current?.setColor(MOOD_COLOR[mood])
    sc.current?.setSpeed(reduced ? 0 : MOOD_SPEED[mood] * LEVEL_SPEED[level])
  }, [mood, level, reduced])

  if (!gl.current) {
    return <div className={`orb-fallback ${className ?? ''}`} style={{ ['--oc' as string]: MOOD_COLOR[mood] }} aria-hidden="true"><span /></div>
  }
  return <canvas ref={ref} className={className} aria-hidden="true" />
}
