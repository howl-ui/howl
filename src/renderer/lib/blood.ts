import { DROPS, STRANDS } from '@shared/blood'
import type { BloodState } from '@shared/blood'
import type { Rgb } from '@shared/showcase'

/*
 * Draws the Visualizer's blood (Blood.svelte) with WebGL 2: every strand, the film along the edge
 * and every drop are one distance field, melted together where they meet, given a rounded wet
 * surface and lit from the top left. scripts/build-blood.mjs draws the still pictures the same way.
 */

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;       // in CSS pixels
uniform float ratio;     // canvas pixels per CSS pixel
uniform float unit;      // how thick a strand is, in CSS pixels
uniform float time;
uniform float kick;
uniform bool rising;
uniform vec3 hue;        // the blood's own colour, at its brightest
uniform vec4 strands[${STRANDS}];  // x, length, width
uniform vec4 drops[${DROPS}];      // x, y, size, tail (its length, along its way)
uniform int dropCount;
out vec4 colour;

float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float blood(vec2 p) {
  float film = unit * ((rising ? 1.25 : 0.75) + 0.35 * sin(p.x * 0.021 + time * 0.7) + 0.2 * sin(p.x * 0.053 - time * 0.9) + kick * 0.9);
  float d = p.y - film;
  for (int i = 0; i < ${STRANDS}; i++) {
    vec4 s = strands[i];
    float w = s.z * unit;
    float dx = p.x - s.x;
    if (abs(dx) > w * 5.0 + 24.0) continue;
    float along = clamp(p.y / s.y, 0.0, 1.0);
    dx -= sin(along * 3.0 + s.x) * w * 0.25 * along;
    float r = w * (0.38 + 1.1 * exp(-max(0.0, p.y) / (w * 1.6)) + 0.62 * smoothstep(0.6, 1.0, along));
    d = melt(d, length(vec2(dx, p.y - clamp(p.y, 0.0, s.y))) - r, unit * 1.4);
  }
  for (int i = 0; i < dropCount; i++) {
    vec4 o = drops[i];
    float back = o.y - o.w;
    float from = min(back, o.y), to = max(back, o.y);
    float up = abs(clamp(p.y, from, to) - o.y) / max(1.0, abs(o.w));
    float r = o.z * unit * (1.0 - up * 0.8);
    d = melt(d, length(vec2(p.x - o.x, p.y - clamp(p.y, from, to))) - r, unit * 0.7);
  }
  return d;
}

float surface(float d, float depth) {
  float t = clamp(-d / depth, 0.0, 1.0);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t)) * depth;
}

void main() {
  vec2 p = gl_FragCoord.xy / ratio;
  if (!rising) p.y = size.y - p.y;
  float d = blood(p);
  if (d > 9.0) { colour = vec4(0.0); return; }
  float depth = unit * 1.15;
  float e = 0.6;
  vec2 slope = vec2(
    surface(blood(p + vec2(e, 0.0)), depth) - surface(blood(p - vec2(e, 0.0)), depth),
    surface(blood(p + vec2(0.0, e)), depth) - surface(blood(p - vec2(0.0, e)), depth)
  ) / (2.0 * e);
  if (rising) slope.y = -slope.y;
  vec3 n = normalize(vec3(-slope, 1.0));
  vec3 light = normalize(vec3(-0.45, -0.72, 0.75));
  float thick = surface(d, depth) / depth;
  float lit = max(0.0, dot(n, light));
  float shine = max(0.0, dot(n, normalize(light + vec3(0.0, 0.0, 1.0))));
  // A small white spark where it is wettest, and a wide sheen the colour of the blood itself.
  vec3 glint = vec3(pow(shine, 60.0) * 0.8) + pow(shine, 9.0) * (0.05 + hue * 0.25);
  vec3 body = hue * mix(0.66, 0.34, thick);
  vec3 wet = clamp(body * (0.35 + 0.85 * lit) + glint, 0.0, 1.0);
  float inside = clamp(0.5 - d * ratio, 0.0, 1.0);
  float shadow = 0.34 * exp(-max(0.0, d) / 2.2) * (1.0 - inside);
  colour = vec4(wet * inside, inside + shadow);
}`

export type BloodPainter = {
  paint(blood: BloodState, seconds: number, motionBlur: boolean, colour: Rgb): void
  stop(): void
}

/** Null where WebGL 2 is missing; main asks for this look only with a graphics card. */
export function bloodPainter(canvas: HTMLCanvasElement): BloodPainter | null {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT]
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('[blood] could not start:', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  // One triangle past every corner of the canvas.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name)
  const places = {
    size: at('size'),
    ratio: at('ratio'),
    unit: at('unit'),
    time: at('time'),
    kick: at('kick'),
    rising: at('rising'),
    hue: at('hue'),
    strands: at('strands'),
    drops: at('drops'),
    dropCount: at('dropCount')
  }
  const strands = new Float32Array(STRANDS * 4)
  const drops = new Float32Array(DROPS * 4)

  return {
    paint(blood, seconds, motionBlur, colour) {
      const width = window.innerWidth
      const height = window.innerHeight
      if (width === 0 || height === 0) return
      // At most about a 1080p picture: the surface is smooth, and four times the work is not seen.
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        Math.max(0.5, Math.sqrt(2_100_000 / (width * height)))
      )
      const w = Math.round(width * ratio)
      const h = Math.round(height * ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const unit = blood.rising ? 6.4 : Math.min(17, Math.max(8, height / 62))
      blood.strands.forEach((strand, i) => {
        strands.set([strand.x * width, Math.max(1, strand.at * height), strand.width, 0], i * 4)
      })
      // A drop is smeared over the last part of a frame's fall, as a camera would catch it.
      const shutter = motionBlur ? 0.034 : 0.01
      blood.drops.forEach((drop, i) => {
        const tail = drop.vy * height * shutter
        drops.set([drop.x * width, drop.y * height, drop.size, tail], i * 4)
      })
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(places.size, width, height)
      gl.uniform1f(places.ratio, ratio)
      gl.uniform1f(places.unit, unit)
      gl.uniform1f(places.time, seconds % 1000)
      gl.uniform1f(places.kick, blood.kick)
      gl.uniform1i(places.rising, blood.rising ? 1 : 0)
      gl.uniform3f(places.hue, colour.r / 255, colour.g / 255, colour.b / 255)
      gl.uniform4fv(places.strands, strands)
      gl.uniform4fv(places.drops, drops)
      gl.uniform1i(places.dropCount, blood.drops.length)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    stop() {
      // Frees the graphics card's side at once rather than whenever the view is collected.
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
