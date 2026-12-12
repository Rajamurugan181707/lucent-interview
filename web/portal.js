// A glowing portal: it ignites over the setup page, then grows past the screen with the question page inside.
const SHADER = `
precision highp float;
uniform vec2 res; uniform float t, born, open;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }
void main(){
  vec2 p = (gl_FragCoord.xy*2.-res)/min(res.x,res.y);      // 1 = half of the short side
  float far = length(res)/min(res.x,res.y);                 // distance to the corners
  float d = length(p), angle = atan(p.y,p.x);
  float ignite = born*born*(3.-2.*born), go = open*open*open;
  float radius = .56*ignite*(1.+.02*sin(t*9.)) + go*(far*1.35);
  // energy swirling round the rim: polar noise, twisted more the closer to the centre
  float twist = angle + t*1.7 + 1.4/(d+.35);
  vec2 ring = vec2(cos(twist), sin(twist));
  float flame = fbm(ring*2.6 + vec2(0., d*3.5 - t*2.2));
  float edge = d - radius - (flame-.5)*.20*ignite;
  float core = exp(-abs(edge)*34.);                         // white-hot rim
  float halo = exp(-abs(edge)*(edge>0. ? 6. : 9.)) * ignite;
  float inside = smoothstep(.015,-.015,edge);
  vec3 hot = mix(vec3(1.,.22,.52), vec3(1.,.66,.25), flame*1.3-.15);
  // the far side of the portal: a tunnel of light, which clears to show the next page
  float depth = .35/(d/max(radius,.05)+.12);
  float streak = fbm(vec2(cos(twist*1.0), sin(twist))*5. + depth*3. - t*3.);
  vec3 tunnel = mix(vec3(.06,.005,.05), vec3(.75,.07,.34), streak*streak*1.5);
  tunnel += vec3(1.,.72,.45) * pow(max(1.-d/max(radius,.05),0.),2.5) * .9;
  float cover = 1. - smoothstep(0.,.35,open);
  float dim = .9*smoothstep(0.,.7,born) * (1.-smoothstep(.35,.95,open));
  // sparks thrown outward
  vec2 cell = vec2(angle*22., d*9. - t*3.5);
  float spark = step(.93, hash(floor(cell))) * smoothstep(.45,0., length(fract(cell)-.5));
  spark *= smoothstep(.55,0.,edge) * step(0.,edge) * ignite;
  vec3 light = hot*halo*1.25 + vec3(1.,.93,.82)*core*ignite + vec3(1.,.8,.5)*spark*1.6;
  light *= 1. - smoothstep(.75,1.,open);
  float a = mix(dim, cover, inside);
  vec3 base = mix(vec3(.035,.004,.025), tunnel, inside);
  float la = clamp(max(light.r, max(light.g, light.b)),0.,1.);
  float alpha = la + a*(1.-la);
  gl_FragColor = vec4((light + base*a*(1.-la)) / max(alpha,.001), alpha);
}`;

const IGNITE = 950, HOLD = 550, OPEN = 1100;

/** Plays the portal over the page. `covered` runs while nothing behind can be seen. */
export function portal(title, covered) {
  const layer = document.createElement('div');
  layer.className = 'portal';
  layer.setAttribute('aria-hidden', 'true'); // the question itself takes focus and is read out
  const canvas = document.createElement('canvas');
  const name = document.createElement('p');
  name.textContent = title;
  layer.append(canvas, name);
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false });
  const program = gl?.createProgram();
  if (gl) {
    for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'], [gl.FRAGMENT_SHADER, SHADER]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
  }
  if (!gl || !gl.getProgramParameter(program, gl.LINK_STATUS)) return covered();
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const [res, t, born, open] = ['res', 't', 'born', 'open'].map(n => gl.getUniformLocation(program, n));
  document.body.append(layer);
  // glow is soft, so phones can draw fewer pixels without it showing
  const scale = Math.min(devicePixelRatio, innerWidth < 600 ? 1 : 1.5);
  canvas.width = Math.round(innerWidth * scale);
  canvas.height = Math.round(innerHeight * scale);
  gl.viewport(0, 0, canvas.width, canvas.height);

  const start = performance.now();
  let shown = false;
  const draw = () => {
    const now = performance.now() - start;
    gl.uniform2f(res, canvas.width, canvas.height);
    gl.uniform1f(t, now / 1000);
    gl.uniform1f(born, Math.max(0, Math.min(1, now / IGNITE)));
    gl.uniform1f(open, Math.max(0, Math.min(1, (now - IGNITE - HOLD) / OPEN)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown && now >= IGNITE) { shown = true; covered(); } // the inside is opaque and the outside dark
    if (now < IGNITE + HOLD + OPEN) return requestAnimationFrame(draw);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    layer.remove();
  };
  draw();
  name.animate([
    { opacity: 0, transform: 'scale(.6)', filter: 'blur(10px)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)', offset: .35 },
    { opacity: 1, transform: 'scale(1.06)', offset: .7 }, { opacity: 0, transform: 'scale(2.6)', filter: 'blur(6px)' },
  ], { duration: HOLD + 900, delay: IGNITE - 500, easing: 'ease-in', fill: 'both' });
}
