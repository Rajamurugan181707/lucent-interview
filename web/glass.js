// Liquid glass, drawn in WebGL: a full-page background and a 3D glass logo. No libraries.
const COMMON = `
precision highp float;
uniform vec2 res; uniform float t; uniform vec2 m;
// shader gradient: warped colour fields that flow, and that the glass bends
vec3 light(vec2 p){
  vec2 q = p;
  q += .42*vec2(sin(q.y*1.6+t*.23), cos(q.x*1.3-t*.19));
  q += .22*vec2(sin(q.y*2.9-t*.31), sin(q.x*2.5+t*.27));
  float a = .5+.5*sin(q.x*1.5+q.y*.8+t*.11);
  float b = .5+.5*sin(q.y*1.9-q.x*.9-t*.16);
  vec3 c = mix(vec3(.075,.018,.065), vec3(.46,.045,.27), a*a);
  c = mix(c, vec3(.90,.30,.10), b*b*b*.7);
  c += vec3(1.,.74,.30) * pow(a*b,5.)*.45;
  return c * (1. - .3*smoothstep(.6,2.4,length(p)));
}`;

const BACKGROUND = COMMON + `
float blob(vec2 p, vec2 c, float r){ vec2 d=p-c; return r*r/(dot(d,d)+1e-4); }
float field(vec2 p){
  float w = res.x/res.y;
  return blob(p, vec2(-.98*w+.08*sin(t*.31), -.80+.12*cos(t*.27)), .30)
       + blob(p, vec2(.10*w+.22*cos(t*.23), -1.02+.08*sin(t*.41)), .20)
       + blob(p, vec2( .60*w+.12*sin(t*.19), .48+.16*sin(t*.29)), .25)
       + blob(p, vec2( .38*w+.20*sin(t*.37), .22+.20*cos(t*.33)), .12)
       + blob(p, m, res.x < res.y ? .14 : .11);
}
void main(){
  vec2 p = (gl_FragCoord.xy*2.-res)/res.y;
  float f = field(p), e = .004;
  vec2 g = vec2(field(p+vec2(e,0))-f, field(p+vec2(0,e))-f)/e;
  float inside = smoothstep(.97,1.03,f);
  float h = sqrt(clamp((f-1.)/1.6,0.,1.));            // dome height of the drop
  vec3 n = normalize(vec3(-g*.16*(1.-h), h+.12));
  vec2 bend = n.xy*.34*(1.-h*.6);
  vec3 glass = vec3(light(p+bend*.90).r, light(p+bend).g, light(p+bend*1.12).b);  // dispersion
  float rim = pow(1.-n.z,2.5);
  vec3 l = normalize(vec3(-.55,.7,.6));
  float spec = pow(max(dot(n,l),0.),48.);
  glass = glass*1.18 + rim*vec3(1.,.68,.62) + spec*.85;
  vec3 c = mix(light(p), glass, inside);
  c *= 1. - .25*smoothstep(.6,1.,f)*(1.-inside);      // soft contact shadow
  gl_FragColor = vec4(c,1.);
}`;

const LOGO = COMMON + `
mat2 rot(float a){ return mat2(cos(a),-sin(a),sin(a),cos(a)); }
float ring(vec3 q, float r, float w){ return length(vec2(length(q.xy)-r, q.z)) - w; }
// a glass lens: a halo that keeps facing you, a turning ring, a cut gem and two orbiting beads
uniform float g;   // 0 to 1 as the pieces fly together on load
float halo(vec3 q){ q.yz *= rot(.32*sin(t*.8)); q.xz *= rot(.38*cos(t*.6)); return ring(q, .80+(1.-g)*.6, .12); }
float orbit(vec3 q){ q.xz *= rot(t*1.15); q.xy *= rot(.55); return ring(q, .54+(1.-g)*.9, .045); }
float gem(vec3 q){ q.xz *= rot(t*.9); q.xy *= rot(.2*sin(t)); q = abs(q); q.y *= .78;
  return (q.x+q.y+q.z-(.36+.02*sin(t*2.2))*g)*.55 - .02; }
float beads(vec3 q){
  float best = 9.;
  for(int i=0;i<2;i++){
    float a = t*1.6 + float(i)*3.14159;
    vec3 c = vec3(cos(a)*.98, sin(a)*.44, sin(a)*.62) * (2.-g);
    best = min(best, length(q-c) - .095);
  }
  return best;
}
vec3 turn(vec3 q){ q.y -= .035*sin(t*1.3); q.yz *= rot(m.y*.45); q.xz *= rot(m.x*.6); return q; }
float map(vec3 p){ vec3 q = turn(p); return min(min(halo(q), orbit(q)), min(gem(q), beads(q))); }
vec3 normal(vec3 p){ vec2 e=vec2(.002,0); return normalize(vec3(
  map(p+e.xyy)-map(p-e.xyy), map(p+e.yxy)-map(p-e.yxy), map(p+e.yyx)-map(p-e.yyx))); }
void main(){
  vec2 p = (gl_FragCoord.xy*2.-res)/res.y;
  vec3 ro = vec3(0,0,3.), rd = normalize(vec3(p*.43,-1.));
  float d = 0., near = 9.; bool hit = false;
  for(int i=0;i<90;i++){
    vec3 at = ro+rd*d; float s = map(at); near = min(near, gem(turn(at)));
    if(s<.001){hit=true;break;} d+=s*.85; if(d>5.) break;
  }
  float glow = exp(-9.*max(near,0.));
  if(!hit){ gl_FragColor = vec4(1.,.66,.3, glow*.55); return; }
  vec3 pos = ro+rd*d, n = normal(pos), r = refract(rd,n,.72);
  vec2 bend = r.xy*1.1;
  vec3 c = vec3(light(bend*.85).r, light(bend).g, light(bend*1.2).b)*1.5;
  vec3 q = turn(pos);
  if(gem(q) < .01) c = mix(vec3(1.,.36,.45), vec3(1.,.86,.45), .5+.5*n.y+.2*n.x) * (.75+.35*abs(n.z));
  float fres = pow(1.-max(dot(n,-rd),0.),2.5);
  vec3 refl = reflect(rd,n);
  c += fres*vec3(1.,.72,.6);
  c += pow(max(dot(refl,normalize(vec3(-.6,.7,.5))),0.),28.)*1.1;
  c += pow(max(dot(refl,normalize(vec3(.8,-.3,.4))),0.),12.)*vec3(1.,.35,.6)*.8;
  gl_FragColor = vec4(c, .95);
}`;

const still = matchMedia('(prefers-reduced-motion: reduce)');
const pointer = [0.35, -0.1];
const phone = matchMedia('(pointer: coarse)').matches;
let touched = -1e9, tilted = -1e9;
function aim(x, y) {
  pointer[0] = (x * 2 - innerWidth) / innerHeight;
  pointer[1] = (innerHeight - y * 2) / innerHeight;
}
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') aim(e.clientX, e.clientY); });
// touch events keep arriving while the page scrolls; pointer events do not
for (const type of ['touchstart', 'touchmove']) {
  addEventListener(type, e => {
    touched = performance.now();
    aim(e.touches[0].clientX, e.touches[0].clientY - 70); // above the fingertip, so it stays visible
  }, { passive: true });
}
// tilting rolls the bubble where the browser allows it without a prompt (Android; iPhones just drift)
addEventListener('deviceorientation', e => {
  if (!phone || e.gamma === null || performance.now() - touched < 1500) return;
  if (Math.abs(e.gamma) < 4 && Math.abs(e.beta - 45) < 8) return; // held still: let it drift
  tilted = performance.now();
  pointer[0] = Math.max(-1, Math.min(1, e.gamma / 25)) * innerWidth / innerHeight;
  pointer[1] = Math.max(-1, Math.min(1, (45 - e.beta) / 30));
});
// with nobody steering, a phone's bubble wanders from blob to blob, joining and parting
function drift(now) {
  if (!phone || now - touched < 1800 || now - tilted < 600) return;
  pointer[0] = Math.sin(now / 2600) * .9 * innerWidth / innerHeight;
  pointer[1] = Math.sin(now / 3700 + 1) * .8;
}

export function glass(canvas, kind, scale) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: true });
  if (!gl) { canvas.classList.add('no-gl'); return; }
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'],
                             [gl.FRAGMENT_SHADER, kind === 'logo' ? LOGO : BACKGROUND]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { canvas.classList.add('no-gl'); return; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const [res, t, m, g] = ['res', 't', 'm', 'g'].map(name => gl.getUniformLocation(program, name));
  // the logo spins up as it assembles, and again when clicked
  let clock = 0, boost = 1, last = 0, begun = 0;
  if (kind === 'logo') canvas.addEventListener('pointerdown', () => { boost = 1; });
  const eased = [...pointer];
  let frame = 0;
  const draw = now => {
    // phones draw the liquid at half the frame rate, leaving the graphics chip free for taps and transitions
    if (phone && frame++ % 2) return requestAnimationFrame(draw);
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (w && h) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      drift(now);
      eased[0] += (pointer[0] - eased[0]) * (phone ? .1 : .05);
      eased[1] += (pointer[1] - eased[1]) * (phone ? .1 : .05);
      gl.uniform2f(res, w, h);
      const step = last ? Math.min((now - last) / 1000, .05) : 0;
      last = now;
      begun ||= now;
      boost *= Math.exp(-step * 1.8);
      clock += step * (1 + boost * 5);
      gl.uniform1f(t, still.matches ? 4 : clock);
      gl.uniform1f(g, still.matches ? 1 : 1 - (1 - Math.min(1, (now - begun) / 1500)) ** 3);
      gl.uniform2f(m, ...(still.matches ? [.35, -.1] : eased));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!still.matches) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  addEventListener('resize', () => still.matches && requestAnimationFrame(draw));
}
