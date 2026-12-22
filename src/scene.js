import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, Vector2, Vector3, Quaternion, Euler, Matrix4, DirectionalLight, HemisphereLight,
  PlaneGeometry, BoxGeometry, SphereGeometry, CylinderGeometry, TorusGeometry, TubeGeometry, ExtrudeGeometry, LatheGeometry, DodecahedronGeometry, CircleGeometry,
  MeshPhongMaterial, MeshLambertMaterial, MeshBasicMaterial, ShaderMaterial, SpriteMaterial, Sprite, Mesh, InstancedMesh, InstancedBufferAttribute, Shape, Path, CatmullRomCurve3,
  CanvasTexture, DataTexture, RedFormat, LinearFilter, WebGLRenderTarget, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, ACESFilmicToneMapping,
  PCFShadowMap, WebGLCubeRenderTarget, CubeCamera, HalfFloatType, OrthographicCamera, Raycaster, DynamicDrawUsage, Group, BackSide,
} from 'three';
import { createWorld } from './physics.js';

export const MAX = 140; // shortcut: the wall draws at most 140 keys, the counts below it stay exact; raise it if phones get faster
const TAG = .31, FLOOR = -8.6, G = -34, TAU = Math.PI * 2;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = t => 1 - Math.pow(1 - t, 4);

const NOISE = `
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
uniform sampler2D grain;
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(grain,(i+f+.5)/256.,0.).r;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
float strokes(vec2 p){float s=0.;for(int i=0;i<4;i++){float a=float(i)*.9+.3;mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));vec2 q=r*p;float m=smoothstep(.45,.62,n(p*.7+float(i)*9.));s=mix(s,fbm(q*vec2(.9,9.)+float(i)*3.),m);}return s;}
`;
const WALL = `
vec2 p=vUv*vec2(34.,19.);float s=strokes(p*.8),c=fbm(p*.33+2.),g=fbm(p*7.),w=fbm(vec2(p.x*1.7,p.y*.35)+11.);
vec3 deep=vec3(.004,.010,.150),mid=vec3(.008,.026,.330),chalk=vec3(.045,.100,.620);
vec3 col=mix(deep,mid,smoothstep(.25,.72,c*.7+w*.35));col=mix(col,chalk,smoothstep(.42,.9,s*.7+g*.34)*.42);
col*=.78+.44*g;col=mix(col,vec3(.16,.22,.60),smoothstep(.71,.8,fbm(p*2.3+40.))*.2);`;
const TILES = `
vec2 p=vUv*8.,id=floor(p),f=fract(p);float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));float grout=smoothstep(.012,.03,e+(.5-fbm(p*9.))*.012);
float r=h(id+3.),g=fbm(p*5.+r*30.);vec3 a=vec3(.36,.095,.022),b=vec3(.52,.17,.035),d=vec3(.20,.045,.014);
vec3 col=mix(mix(a,b,r),d,smoothstep(.5,.8,g)*.6)*(.82+.36*fbm(p*22.));col=mix(vec3(.10,.055,.03),col,grout);`;

function bake(renderer, body, w, h) { // paint a texture once on the GPU
  const rt = new WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, depthBuffer: false, colorSpace: SRGBColorSpace });
  rt.texture.wrapS = rt.texture.wrapT = RepeatWrapping; rt.texture.anisotropy = 8;
  paint(renderer, body, rt); return rt.texture;
}
const grain = new DataTexture(Uint8Array.from({ length: 65536 }, () => Math.random() * 256), 256, 256, RedFormat); // a lookup, because hashing in the shader took D3D seconds to compile
grain.wrapS = grain.wrapT = RepeatWrapping; grain.minFilter = grain.magFilter = LinearFilter; grain.needsUpdate = true;
const plain = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); plain.needsUpdate = true;
const stage = new OrthographicCamera(-1, 1, 1, -1, 0, 1), canvasOf = {};
function paint(renderer, body, rt) {
  const q = canvasOf[body] ||= new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { grain: { value: grain } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 vUv;${NOISE}void main(){${body}gl_FragColor=vec4(col,1.);}` }));
  renderer.setRenderTarget(rt); renderer.render(q, stage); renderer.setRenderTarget(null);
}

function keyShape(kind) {
  const s = new Shape();
  if (kind === 0) s.absarc(0, -.42, .3, -Math.PI / 2 + .34, -Math.PI / 2 - .34 + TAU, false); // round
  else if (kind === 1) { s.moveTo(.1, -.74); for (const [x, y] of [[.3, -.6], [.33, -.3], [.18, -.12], [-.18, -.12], [-.33, -.3], [-.3, -.6], [-.1, -.74]]) s.lineTo(x, y); } // angular
  else { s.moveTo(.1, -.72); s.bezierCurveTo(.5, -.74, .46, -.3, .24, -.32); s.bezierCurveTo(.3, -.02, -.3, -.02, -.24, -.32); s.bezierCurveTo(-.46, -.3, -.5, -.74, -.1, -.72); } // clover
  s.lineTo(-.1, -.82); s.lineTo(-.1, -1.62); s.lineTo(-.02, -1.72); // the plain edge, then the tip
  const cuts = [[.05, -1.62], [.1, -1.54], [.02, -1.46], [.09, -1.37], [.09, -1.3], [0, -1.22], [.08, -1.13], [.03, -1.04], [.1, -.96]];
  for (const [x, y] of cuts) s.lineTo(x + (kind - 1) * .012 * ((y * 10) % 2 > 1 ? 1 : -1), y);
  s.lineTo(.1, -.82);
  const hole = new Path(); hole.absarc(0, -.24, .075, 0, TAU, true); s.holes.push(hole); return s;
}
function keyGeometry(kind) {
  const g = new ExtrudeGeometry(keyShape(kind), { depth: .045, bevelEnabled: true, bevelThickness: .014, bevelSize: .014, bevelSegments: 1, curveSegments: 12 });
  g.translate(0, 0, -.0225); return g;
}

export function createScene(canvas, { onHover, onSnap, sound }) {
  const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('No WebGL');
  const gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  if (/swiftshader|llvmpipe|softpipe|basic render/i.test(gpu)) throw new Error('No graphics card: ' + gpu); // the 3D would freeze the page for half a minute
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = PCFShadowMap;
  renderer.debug.checkShaderErrors = false; // reading the log back would block until every shader is compiled
  const small = Math.min(innerWidth, innerHeight) < 560;
  const scene = new Scene(); scene.background = new Color(0x050a3a); scene.fog = new Fog(0x050a3a, 24, 52);
  const camera = new PerspectiveCamera(32, 1, .1, 80);

  // --- light: late sun from the upper left, cut by a roof edge, and coloured bounce for the metal to reflect
  const sun = new DirectionalLight(0xffdfae, 6.4); sun.position.set(-7, 10, 11); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1536 : 3072); sun.shadow.radius = 1.6; sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -11, near: 1, far: 44 }); sun.target.position.set(1, -4, 0);
  scene.add(sun, sun.target, new HemisphereLight(0x90a2ff, 0xd07a3c, 2.1));
  const roof = new Mesh(new PlaneGeometry(14, 12), new MeshBasicMaterial({ colorWrite: false, depthWrite: false })); roof.castShadow = true; roof.position.set(-9.6, 2.2, 6); roof.rotation.z = -.36; scene.add(roof);

  const studio = new Scene(), panel = (c, i, w, h, x, y, z) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
  studio.add(new Mesh(new SphereGeometry(20), new MeshBasicMaterial({ color: 0x39406e, side: BackSide })));
  panel(0xffe2b0, 15, 5, 8, -9, 7, 8); panel(0xfff4e0, 9, .7, 13, 7, 1, 9); panel(0xffc98a, 5, .5, 10, 2, -2, 12); panel(0x1830d8, .5, 26, 12, 0, -6, -10); panel(0xffc886, 1.5, 22, 7, 0, 5, -11); panel(0xc85a1e, 1.1, 24, 12, 0, -10, 3); panel(0xffe9cc, 3.2, 12, 3, 3, 12, 2); panel(0xcbb8a0, .9, 5, 12, 11, 0, 3);
  const mirror = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }); new CubeCamera(.1, 60, mirror).update(renderer, studio);

  // --- room
  const wallC = bake(renderer, WALL, small ? 2048 : 4096, small ? 1144 : 2288), tileC = bake(renderer, TILES, small ? 1024 : 2048, small ? 1024 : 2048); tileC.repeat.set(4, 2);
  const wall = new Mesh(new PlaneGeometry(44, 24.6), new MeshLambertMaterial({ map: wallC, bumpMap: wallC, bumpScale: 7 })); wall.position.y = FLOOR + 12.3; wall.receiveShadow = true;
  const floor = new Mesh(new PlaneGeometry(56, 28), new MeshLambertMaterial({ map: tileC, bumpMap: tileC, bumpScale: 3 })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, FLOOR, 14); floor.receiveShadow = true;
  const skirting = new Mesh(new BoxGeometry(60, .5, .12), new MeshLambertMaterial({ color: 0x080e42, map: plain, bumpMap: plain })); skirting.position.set(0, FLOOR + .25, .06); skirting.receiveShadow = skirting.castShadow = true;
  scene.add(wall, floor, skirting);

  // --- materials and instanced parts
  const worn = (() => { // fingerprints and pocket scratches, as roughness
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#6c6c6c'; g.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 60; k++) { const x = rand(512), y = rand(512), r = rand(20, 90), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rand() < .5 ? '190,190,190' : '40,40,40'},.28)`); q.addColorStop(1, 'rgba(110,110,110,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let k = 0; k < 520; k++) { g.strokeStyle = `rgba(${rand() < .6 ? '235,235,235' : '20,20,20'},${rand(.1, .5)})`; g.lineWidth = rand(.4, 1.3); const x = rand(512), y = rand(512), a = rand(TAU), l = rand(6, 70); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; return t; })();
  // A mirror blurred by a scratch map. The physical material looks the same here but takes Firefox seconds to compile.
  const shiny = (color, bump) => { const m = new MeshPhongMaterial({ color, specular: 0x999999, shininess: 70, envMap: mirror.texture, specularMap: worn, bumpMap: worn, bumpScale: bump }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <envmap_fragment>', `
    float rough = .2 + .5 * texelSpecular.r; vec3 bounce = reflect( normalize( vWorldPosition - cameraPosition ), transformNormalByInverseViewMatrix( normal, viewMatrix ) );
    vec3 dx = dFdx( bounce ), dy = dFdy( bounce ); float lod = max( 7.2 * rough * ( 2. - rough ), 7.5 + .5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) + 1e-9 ) ); // thin rims would sparkle otherwise
    outgoingLight = diffuseColor.rgb * ( min( textureLod( envMap, envMapRotation * bounce, lod ).rgb, 5. ) * 1.15 + reflectedLight.directSpecular * 1.6 + reflectedLight.directDiffuse * .08 );`); }; return m; };
  const metal = shiny(0xffffff, .35), steel = shiny(0xc6cad4, .1);
  const inst = (g, m, n = MAX) => { const x = new InstancedMesh(g, m, n); x.instanceMatrix.setUsage(DynamicDrawUsage); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; x.count = 0; scene.add(x); return x; };
  const kinds = [0, 1, 2].map(k => inst(keyGeometry(k), metal)), rings = inst(new TorusGeometry(.15, .017, 6, 20), metal), rims = inst(new TorusGeometry(TAG, .018, 5, 34), metal);
  for (const m of [rings, rims]) for (let i = 0; i < MAX; i++) m.setColorAt(i, steel.color); // sharing a material saves a shader
  const threads = inst(new CylinderGeometry(.011, .011, 1, 5), new MeshLambertMaterial({ color: 0xe9dcc0 }));
  const GRID = 12, CELL = small ? 128 : 256, sheet = document.createElement('canvas'); sheet.width = sheet.height = GRID * CELL;
  const ink = sheet.getContext('2d'), labels = new CanvasTexture(sheet); labels.colorSpace = SRGBColorSpace; labels.anisotropy = 8;
  const paper = new MeshLambertMaterial({ map: labels });
  paper.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv=(uv+cell)/${GRID}.;`); };
  const face = new CircleGeometry(TAG, 34), cells = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2); face.setAttribute('cell', cells);
  const backFace = face.clone().rotateY(Math.PI); backFace.setAttribute('cell', cells);
  const fronts = inst(face, paper), backs = inst(backFace, paper); // two printed sides

  function printLabel(i, text, tint) {
    const x = i % GRID * CELL, y = Math.floor(i / GRID) * CELL; ink.save(); ink.translate(x, y); ink.scale(CELL / 256, CELL / 256);
    ink.fillStyle = tint; ink.fillRect(0, 0, 256, 256); ink.fillStyle = 'rgba(90,60,20,.09)'; for (let k = 0; k < 26; k++) { ink.beginPath(); ink.arc(rand(256), rand(256), rand(1, 13), 0, 7); ink.fill(); }
    ink.fillStyle = '#14162a'; ink.beginPath(); ink.arc(128, 30, 9, 0, 7); ink.fill();
    let size = 92; ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.font = `${size}px Rakkas`; size = Math.max(30, Math.min(size, size * 214 / ink.measureText(text).width)); ink.font = `${size}px Rakkas`;
    while (ink.measureText(text).width > 224 && text.length > 3) text = text.slice(0, -2) + '…';
    ink.fillText(text, 128, 138); ink.fillRect(60, 196, 136, 3); ink.restore();
    cells.setXY(i, i % GRID, GRID - 1 - Math.floor(i / GRID));
  }

  // --- hooks
  const armCurve = new CatmullRomCurve3([[0, .5, .02], [0, .42, .3], [0, .06, .55], [0, -.02, 1.1], [0, -.02, 1.9], [0, .06, 2.45], [0, .42, 2.72], [0, .74, 2.66]].map(p => new Vector3(...p)));
  const armGeo = new TubeGeometry(armCurve, 70, .085, 14), knob = new SphereGeometry(.12, 18, 14), plateGeo = new LatheGeometry([[0, .09], [.3, .09], [.35, .075], [.38, .05], [.43, .045], [.46, .02], [.46, 0]].map(([x, y]) => new Vector2(x, y)), 48).rotateX(Math.PI / 2), screwGeo = new CylinderGeometry(.075, .075, .05, 16).rotateX(Math.PI / 2);
  const crackTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.translate(256, 256);
    const u = rand(TAU), w = rand(TAU); g.fillStyle = '#d9d0bd'; g.beginPath(); for (let a = 0; a < TAU; a += .11) { const r = 70 + 13 * Math.sin(3 * a + u) + 9 * Math.sin(7 * a + w) + rand(-6, 6); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.fillStyle = '#6a5a4c'; g.beginPath(); for (let a = 0; a < TAU; a += .4) { const r = rand(24, 44); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill();
    g.strokeStyle = '#080b30'; for (let k = 0; k < 11; k++) { let a = k / 11 * TAU + rand(.4), r = 60, x = Math.cos(a) * r, y = Math.sin(a) * r; g.lineWidth = rand(1.5, 4.5); g.beginPath(); g.moveTo(x, y); const n = 4 + rand(7) | 0; for (let j = 0; j < n; j++) { a += rand(-.5, .5); x += Math.cos(a) * rand(8, 26); y += Math.sin(a) * rand(8, 26); g.lineTo(x, y); g.lineWidth *= .86; } g.stroke(); }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; })();

  function painted(text) { // a name in worn cream paint on the plaster
    const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = '210px Rakkas'; const w = Math.ceil(g.measureText(text).width) + 60; c.width = w; c.height = 300;
    g.font = '210px Rakkas'; g.textBaseline = 'middle'; g.fillStyle = '#f7efdd'; g.fillText(text, 30, 158); g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < w * 1.5; k++) { g.globalAlpha = rand(.15, .85); g.beginPath(); g.ellipse(rand(w), rand(300), rand(.5, 5), rand(.4, 1.8), -.5, 0, 7); g.fill(); }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    const m = new Mesh(new PlaneGeometry(w / 300, 1), new MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; return m;
  }

  let hooks = [], items = [], world, clock = 0, slow = 1, pull = 0, pulling = null, events = [], cords = [], shake = 0, calm = 0, stale = true, sunAt = -1.1, view = 'idle', dirty = true;
  const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), M = new Matrix4(), HOOKQ = new Quaternion().setFromUnitVectors(new Vector3(0, .52, -1.55).normalize(), Y);
  const seenAt = new Vector3(), lookAt = new Vector3();
  const cam = { p: new Vector3(-5.4, .3, 12.2), t: new Vector3(-1.35, -.95, .5) }, look = cam.t.clone(), mouse = new Vector2(), tmp = { m: new Matrix4(), v: new Vector3(), v2: new Vector3(), q: new Quaternion(), q2: new Quaternion(), s: new Vector3(1, 1, 1), e: new Euler() };
  camera.position.copy(cam.p).add(new Vector3(-3, 1, 5));

  function physics() { world = createWorld({ floor: FLOOR, wall: .04, front: 11.5, gravity: G }); }

  function makeHook(name, x, y, size) {
    const g = new Group(), arm = new Group(), a = new Mesh(armGeo, steel), k = new Mesh(knob, steel), plate = new Mesh(plateGeo, steel); k.position.set(0, .76, 2.65); plate.position.set(0, .5, .05); arm.add(a, k, plate);
    for (const sy of [.25, -.25]) { const s = new Mesh(screwGeo, steel); s.position.set(0, .5 + sy, .12); arm.add(s); }
    arm.traverse(o => { o.castShadow = o.receiveShadow = true; });
    const crack = new Mesh(new PlaneGeometry(3, 3), new MeshLambertMaterial({ map: crackTex, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -1 })); crack.position.set(0, .5, .012); crack.rotation.z = rand(TAU); crack.receiveShadow = true;
    const sign = painted(name); const wide = sign.geometry.parameters.width, sc = Math.min(1.45, 3.7 / wide) / size * (size < 1 ? .74 : 1); sign.scale.setScalar(sc); sign.position.set(size < 1 ? .3 : 0, 1.62 + (size < 1 ? .1 : .25), .016);
    g.add(arm, crack, sign); g.position.set(x, y, 0); g.scale.setScalar(size); scene.add(g);
    return { name, g, arm, crack, sign, size, x, y, body: null, tilt: 0, count: 0, slide: 0 };
  }
  const armPoint = (h, u, out) => { armCurve.getPoint(u, out); out.y -= .5; out.applyAxisAngle(tmp.v.set(1, 0, 0), h.tilt); out.y += .5; return out.multiplyScalar(h.size).add(h.g.position); };

  function hang(it, i, n) {
    const f = n > 1 ? i / (n - 1) : .5; it.u = .3 + f * .47; it.rest = (i % 2 ? 1 : -1) * Math.pow(rand(), .8) * Math.min(.6, .14 + n * .018) + .02; it.yaw = rand(-.6, .6); it.lean = rand(-.1, .16);
    Object.assign(it, { ax: it.lean, az: it.rest, vx: 0, vz: 0 });
  }

  function addItem(a, h, fly) {
    const i = items.length; if (i >= MAX) return null;
    const it = { a, h, kind: Math.floor(rand(3)), k: rand(16, 30), mode: 'hung', p: new Vector3(), q: new Quaternion(), len: rand(.55, 1.95), tagYaw: rand(-.4, .4), keyYaw: rand(-.75, .75), keyRoll: rand(-.12, .12), tagRoll: rand(-.14, .14) };
    const L = (x, y, z, ex, ey, ez, sy = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(ex, ey, ez)), new Vector3(1, sy, 1));
    it.ringL = L(0, -.1, .02, 0, Math.PI / 2 + rand(-.3, .3), 0); it.L = { ring: L(0, -.13, 0, 0, Math.PI / 2 + rand(-.3, .3), 0), key: L(0, -.02, -.05, 0, it.keyYaw, it.keyRoll), tag: L(Math.sin(it.tagRoll) * it.len, -it.len - TAG * .75, .09, -.04, it.tagYaw, it.tagRoll) };
    items.push(it); h.count++; const row = items.filter(x => x.h === h); row.forEach((x, j) => { if (x === it || row.length < 24) { const keep = [x.ax, x.az, x.vx, x.vz]; hang(x, j, row.length); if (x !== it) [x.ax, x.az, x.vx, x.vz] = keep; } });
    printLabel(i, a.name, '#f6eedb'); labels.needsUpdate = cells.needsUpdate = true;
    if (fly) Object.assign(it, { mode: 'fly', t: 0, from: new Vector3(rand(-4, 5), -8, rand(7, 11)), fromQ: new Quaternion().setFromEuler(new Euler(rand(3), rand(3), rand(3))) });
    const c = new Color().setHSL(rand(.095, .125), rand(.45, .62), rand(.44, .56)); if (rand() < .3) c.setHex(0xc9c7c2); else if (rand() < .16) c.setHex(0x8d5a34); it.color = c; Object.assign(it, { mKey: new Matrix4(), mTag: new Matrix4(), tp: new Vector3(), tq: new Quaternion(), keyQ: new Quaternion().setFromEuler(new Euler(0, it.keyYaw, it.keyRoll)).invert() }); dirty = true; return it;
  }

  // groups: [{ name, keys: [{ id, name }], heldBy: 'other group' }], the first one is the hook that will fail
  function setGroups(groups, intro) {
    cut?.();
    for (const h of hooks) { scene.remove(h.g); h.sign.material.map.dispose(); } hooks = []; items = []; events = []; pull = 0; pulling = null; slow = 1; view = 'idle'; calm = 0; stale = true;
    for (const c of cords) scene.remove(c.m); cords = []; for (const d of debris) d.on = false; physics();
    const spots = [[8.6, 1.1], [-9.6, .5], [12.4, .2], [-13.4, -.2], [16, .8], [-17, .4]], room = MAX / Math.max(MAX, groups.reduce((s, g) => s + g.keys.length, 0)); let side = 0, kids = 0;
    let nth = 0; for (const g of groups) {
      const main = g === groups[0], kid = g.heldBy; if (!main && !kid && side >= spots.length) continue;
      const [x, y] = main ? [0, 0] : kid ? [4.35 + kids * 3.1, -2.45 - kids++ * .4] : spots[side++], h = makeHook(g.name, x, y, main ? 1 : .72); hooks.push(h);
      for (const a of g.keys.slice(0, Math.max(1, Math.floor(g.keys.length * room)))) { const it = addItem(a, h, intro); if (it && intro) it.t = -.1 - nth++ * intro; }
      if (kid) { const from = hooks.find(q => q.name === kid); if (from) { const m = new Mesh(undefined, new MeshLambertMaterial({ color: 0xe9dcc0, map: plain, bumpMap: plain })); m.castShadow = true; scene.add(m); cords.push({ m, from, to: h }); } }
    }
  }

  // --- things that break off
  const chips = inst(new DodecahedronGeometry(.075, 0).scale(1, .55, 1.3), new MeshLambertMaterial({ color: 0xb9ad98 }), 150), debris = Array.from({ length: 150 }, () => ({ on: false, p: new Vector3(), v: new Vector3(), q: new Quaternion(), s: 1 })); chips.count = 150;
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(235,228,212,.5)'); r.addColorStop(1, 'rgba(235,228,212,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c); })();
  const puffs = Array.from({ length: 16 }, () => { const s = new Sprite(new SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData = { t: 9, v: new Vector3() }; scene.add(s); return s; });
  function burst(at, n, dust) {
    for (const d of debris) if (!d.on && n-- > 0) { d.on = true; d.p.copy(at).add(tmp.v.set(rand(-.5, .5), rand(-.5, .5), .1)); d.v.set(rand(-3, 3), rand(-1, 4), rand(1, 6)); d.s = Math.pow(rand(), 3) * 1.3 + .14; d.q.random(); }
    for (const s of puffs) if (s.userData.t > 1.5 && dust-- > 0) { s.position.copy(at).add(tmp.v.set(rand(-.3, .3), rand(-.3, .3), .4)); s.userData.t = 0; s.userData.v.set(rand(-.8, .8), rand(-.7, .4), rand(.4, 1.6)); }
  }

  const KEY = [[-.27, -.42, 0], [.27, -.42, 0], [0, -1.68, 0]], KEY_SPOTS = [[1, 0, 0, .06], [0, 1, 0, .06], [0, 0, 1, .05], [.62, .62, -.24, .06], [.3, .3, .4, .07], [.15, .15, .7, .06], [.5, .5, 0, .08]], RING = [2 / 3, 2 / 3, -1 / 3];
  const DISC = [[-.26, .1, 0], [.26, .1, 0], [0, -.29, 0]], DISC_SPOTS = [[1, 0, 0, .05], [0, 1, 0, .05], [0, 0, 1, .05], [.36, .36, .28, .07]], HOLE = [.75, .75, -.5];
  const tri = (pts, m) => pts.map(c => new Vector3(...c).applyMatrix4(m));
  const scaled = (spots, s) => spots.map(([a, b, c, r]) => [a, b, c, r * s]);

  function breakHook(h) {
    if (h.body) return; burst(tmp.v.set(h.x, h.y + .5 * h.size, 0).clone(), 72 * h.size, 7); h.crack.material.opacity = 1; shake = Math.max(shake, .22 * h.size); sound?.crack();
    tmp.m.compose(new Vector3(h.x, h.y, 0), new Quaternion().setFromAxisAngle(X, h.tilt), tmp.s.setScalar(h.size));
    h.body = world.add(tri([[-.4, .5, .05], [.4, .5, .05], [0, -.02, 1.6]], tmp.m), new Vector3(0, -1, 3.4), new Vector3(2.4, rand(-1, 1), rand(-2, 2)), scaled([[1, 0, 0, .1], [0, 1, 0, .1], [0, 0, 1, .1], [-.3, -.3, 1.6, .12]], h.size), h);
    for (const it of items) if (it.h === h && it.mode !== 'free') {
      if (it.mode === 'fly') { it.mode = 'hung'; it.fromT = null; pose(it, 0); }
      const s = h.size, vel = new Vector3(rand(-1.5, 1.5) + it.az * 1.6, rand(-1, 3), rand(.2, 1.7) + (it.p.z - 1.2) * .5), spin = new Vector3(rand(-5, 5), rand(-5, 5), rand(-5, 5)); tmp.m.compose(it.p, it.q, tmp.s.setScalar(s));
      it.b = world.add(tri(KEY, M.multiplyMatrices(tmp.m, it.L.key)), vel, spin, scaled(KEY_SPOTS, s), it); it.t2 = world.add(tri(DISC, M.multiplyMatrices(tmp.m, it.L.tag)), vel, spin, scaled(DISC_SPOTS, s), it);
      world.rope(it.b, RING, it.t2, HOLE, (it.len - .05) * s); it.mode = 'free';
    }
  }

  function snap(names) { // names in the order they go
    view = 'down'; slow = .16; calm = 0; pulling = null; const list = names.map(n => hooks.find(h => h.name === n)).filter(Boolean); if (list[0]) breakHook(list[0]);
    list.slice(1).forEach((h, i) => events.push({ at: clock + .34 + i * .3, h })); onSnap?.();
  }

  function restore() {
    cut?.();
    for (const it of items) if (it.mode === 'free') Object.assign(it, { mode: 'fly', t: -rand(.35), from: it.p.clone(), fromQ: it.q.clone(), fromT: it.tp.clone(), fromTQ: it.tq.clone(), b: null, ax: it.lean, az: it.rest, vx: 0, vz: 0 });
    for (const h of hooks) { h.body = null; h.tilt = 0; h.arm.position.set(0, 0, 0); h.arm.quaternion.identity(); h.crack.material.opacity = 0; }
    for (const d of debris) d.on = false; for (const c of cords) c.cut = false; events = []; pull = 0; slow = 1; view = 'idle'; calm = 0; stale = true; physics();
  }

  // --- each frame
  function simulate(dt) {
    world.step(dt);
    for (const e of events) if (!e.done && clock >= e.at) { e.done = true; breakHook(e.h); } events = events.filter(e => !e.done);
    for (const h of hooks) if (h.body) { world.pose(h.body, 0, tmp.v, tmp.q); tmp.q.multiply(HOOKQ); h.arm.quaternion.copy(tmp.q); tmp.v.sub(tmp.v2.set(0, .5, .05).multiplyScalar(h.size).applyQuaternion(tmp.q)); h.arm.position.set((tmp.v.x - h.x) / h.size, (tmp.v.y - h.y) / h.size, tmp.v.z / h.size); }
  }

  function pose(it, dt) {
    if (it.mode === 'free') { const s = it.h.size; if (it.b.hit > 4) sound?.clink(it.b.hit); world.pose(it.b, .42 * s, it.p, it.q); it.mKey.compose(it.p, it.q, tmp.s.setScalar(s)); it.q.multiply(it.keyQ); world.pose(it.t2, -.1 * s, it.tp, it.tq); it.mTag.compose(it.tp, it.tq, tmp.s.setScalar(s)); return; }
    const h = it.h, load = h === pulling ? pull : 0;
    it.vz += (-it.k * (it.az - it.rest) - 1.5 * it.vz) * dt; it.vx += (-it.k * (it.ax - it.lean) - 1.8 * it.vx) * dt; if (load) { it.vz += rand(-1, 1) * load * 26 * dt; it.vx += rand(-1, 1) * load * 18 * dt; } it.az += it.vz * dt; it.ax += it.vx * dt;
    armPoint(h, Math.min(.86, it.u + load * load * .1), it.p); it.p.y -= .02;
    it.q.setFromAxisAngle(Z, it.az).multiply(tmp.q2.setFromAxisAngle(X, it.ax)).multiply(tmp.q2.setFromAxisAngle(Y, it.yaw));
    if (it.mode === 'fly') { it.t += dt / .75; const e = ease(Math.max(0, Math.min(1, it.t))); it.p.lerpVectors(it.from, tmp.v.copy(it.p), e); it.p.y += Math.sin(e * Math.PI) * .8; it.q.slerpQuaternions(it.fromQ, tmp.q.copy(it.q), e); if (it.t >= 1) { it.mode = 'hung'; it.fromT = null; it.vz = rand(-2.4, 2.4); sound?.clink(9); for (const o of items) if (o.h === h && o !== it) o.vz += rand(-.5, .5); } }
  }

  function draw(dt) {
    const n = [0, 0, 0]; items.forEach((it, i) => {
      pose(it, dt); const s = it.h.size; tmp.m.compose(it.p, it.q, tmp.s.setScalar(s));
      const kk = n[it.kind]++; const free = it.mode === 'free'; if (!free) { it.mKey.multiplyMatrices(tmp.m, it.L.key); it.mTag.multiplyMatrices(tmp.m, it.L.tag); if (it.mode === 'fly' && it.fromT) { it.mTag.decompose(tmp.v, tmp.q, tmp.s); const e = ease(Math.max(0, Math.min(1, it.t))); it.mTag.compose(tmp.v.lerpVectors(it.fromT, tmp.v2.copy(tmp.v), e), tmp.q2.slerpQuaternions(it.fromTQ, tmp.q, e), tmp.s); } } kinds[it.kind].setMatrixAt(kk, it.mKey); if (dirty) kinds[it.kind].setColorAt(kk, it.color); rings.setMatrixAt(i, free ? M.multiplyMatrices(it.mKey, it.ringL) : M.multiplyMatrices(tmp.m, it.L.ring)); for (const x of [rims, fronts, backs]) x.setMatrixAt(i, it.mTag);
      const a = tmp.v.set(0, -.12, .02).applyMatrix4(it.mKey), b = tmp.v2.set(0, TAG * .78, 0).applyMatrix4(it.mTag), len = a.distanceTo(b); threads.setMatrixAt(i, M.compose(b.clone().add(a).multiplyScalar(.5), tmp.q.setFromUnitVectors(Y, a.sub(b).normalize()), tmp.s.set(s, len, s)));
    });
    kinds.forEach((k, j) => { k.count = n[j]; if (dirty && k.instanceColor) k.instanceColor.needsUpdate = true; }); for (const m of [rings, rims, fronts, backs, threads]) m.count = items.length; for (const m of [...kinds, rings, rims, fronts, backs, threads]) m.instanceMatrix.needsUpdate = true; dirty = false;
    debris.forEach((d, i) => { if (d.on) { d.v.y += G * dt; d.p.addScaledVector(d.v, dt); if (d.p.y < FLOOR + .05) { d.p.y = FLOOR + .05; d.v.y *= -.25; d.v.x *= .6; d.v.z *= .6; } } chips.setMatrixAt(i, M.compose(d.p, d.q, tmp.s.setScalar(d.on ? d.s : 0))); }); chips.instanceMatrix.needsUpdate = true;
    for (const s of puffs) { const u = s.userData; u.t += dt; s.visible = u.t < 1.6; if (s.visible) { s.position.addScaledVector(u.v, dt); s.scale.setScalar(.8 + u.t * 2.4); s.material.opacity = .75 * Math.pow(1 - u.t / 1.6, 2); } }
    for (const c of cords) { // slack line from the key that holds the domain to the domain's own hook
      const a = armPoint(c.from, .8, new Vector3()), b = new Vector3(c.to.x, c.to.y + .5 * c.to.size, .25); if (c.from.body) a.copy(c.from.arm.position).multiplyScalar(c.from.size).add(c.from.g.position).add(tmp.v.set(0, 0, 1.6)); if (c.to.body) { c.m.visible = false; continue; } c.m.visible = true;
      a.y -= c.from.body ? 0 : .15; const mid = a.clone().lerp(b, .5); mid.y -= c.from.body ? .1 : 1.1; const id = [a.x, a.y, b.x].map(v => v.toFixed(2)).join(); if (id !== c.id) { c.id = id; c.m.geometry.dispose(); c.m.geometry = new TubeGeometry(new CatmullRomCurve3([a, mid, b]), 26, .022, 5); }
    }
  }
  
  function frame(dt, blind) {
    const real = dt; if (slow < 1) slow = Math.min(1, slow + real * (slow < .5 ? .5 : 1.6)); dt *= slow; clock += real;
    if (pulling && !pulling.body) { pulling.tilt = pull * pull * .5 + (pull > .2 ? Math.sin(clock * 47) * .012 * pull : 0); pulling.arm.position.set(0, .5, 0).add(tmp.v.set(0, -.5, 0).applyAxisAngle(X, pulling.tilt)); pulling.arm.position.z += pull * .16; pulling.arm.quaternion.setFromAxisAngle(X, pulling.tilt); pulling.crack.material.opacity = Math.max(0, pull * 1.3 - .4); if (pull > .35 && Math.random() < pull * .25) burst(new Vector3(pulling.x, pulling.y + .4, .05), 1, Math.random() < .2 ? 1 : 0); if (pull <= 0) pulling = null; }
    simulate(dt); draw(dt);
    sunAt = damp(sunAt, 0, 1.1, real); sun.position.set(-7 + sunAt * 9, 10 + sunAt * 4, 11); sun.intensity = 6.4 * (1 + sunAt * .8);
    const tall = camera.aspect < .95, d = tall ? 1.42 : Math.max(1, 1.5 / camera.aspect);
    hooks.length && (hooks[0].sign.visible = !film && !(tall && view === 'idle')); // on a phone the headline already says it
    if (view === 'pick') { cam.p.set(tall ? -3 : -5.4, tall ? -.6 : .3, tall ? 19 : 11.5 * d); cam.t.set(tall ? .35 : -1.35, tall ? -4.1 : -.75, .5); } else if (view === 'idle') { cam.p.set(tall ? -3.4 : -5.4, tall ? 0 : .3, 11.5 * d); cam.t.set(tall ? .55 : -1.35, tall ? -1 : -.72, .5); } else { cam.p.set(tall ? -.6 : -3.6, tall ? -2.2 : -3.6, 13.2 * d); cam.t.set(tall ? .7 : -1, tall ? -5.4 : -6.1, 1.4); }
    if (film) { view === 'idle' ? (cam.p.set(-3.4, .2, 12.4), cam.t.set(.1, .35, .8)) : (cam.p.set(-2.4, -2, 15), cam.t.set(.1, -6.5, 1.6)); } // a square, with room for the words on top
    cam.p.x += mouse.x * .9; cam.p.y -= mouse.y * .5; const k = view === 'down' ? 1.7 : 2.1; for (const a of 'xyz') { camera.position[a] = damp(camera.position[a], cam.p[a], k, real); look[a] = damp(look[a], cam.t[a], k * 1.25, real); }
    shake = damp(shake, pull * .035, 5, real); camera.lookAt(look); if (shake > .001) { camera.position.x += rand(-shake, shake); camera.position.y += rand(-shake, shake); }
    // nothing moves: leave the last picture up and let the GPU rest
    const moving = !world.asleep() || pull > 0 || Math.abs(sunAt) > .002 || events.length || debris.some(q => q.on && Math.abs(q.v.y) + Math.abs(q.v.x) > .4) || puffs.some(s => s.visible) || items.some(it => it.mode === 'fly' || (it.mode === 'hung' && Math.abs(it.vz) + Math.abs(it.vx) > .004));
    calm = moving || seenAt.distanceToSquared(camera.position) + lookAt.distanceToSquared(look) > 1e-7 ? 0 : calm + 1; seenAt.copy(camera.position); lookAt.copy(look);
    if (blind || calm > 3) return; if (moving || calm > 1 || stale) renderer.shadowMap.needsUpdate = true; stale = false; renderer.render(scene, camera);
  }

  // --- pointer
  const ray = new Raycaster(), last = new Vector2();
  canvas.addEventListener('pointermove', e => {
    const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = -((e.clientY - b.top) / b.height * 2 - 1), dx = x - last.x; last.set(x, y); mouse.set(x, y); ray.setFromCamera(last, camera);
    for (const it of items) if (it.mode === 'hung') { tmp.v.set(0, -1, 0).applyQuaternion(it.q).add(it.p); if (ray.ray.distanceSqToPoint(tmp.v) < .5) { it.vz += Math.max(-1, Math.min(1, dx * 26)) * 1.3; if (Math.abs(dx) > .012 && Math.random() < .12) sound?.clink(5); } }
    const hit = ray.intersectObjects([fronts, backs, ...kinds, wall], false)[0], it = hit && (hit.object === fronts || hit.object === backs ? items[hit.instanceId] : kinds.includes(hit.object) ? items.filter(q => q.kind === kinds.indexOf(hit.object))[hit.instanceId] : null); onHover?.(it?.a || null, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => { mouse.set(0, 0); onHover?.(null); });

  let film = null, cut = null;
  function resize() { if (film) return; const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 1.8)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); calm = 0; stale = true; }
  addEventListener('resize', resize); resize(); physics();
  let running = false, seen = false, prev = performance.now(), slowFrames = 0;
  new IntersectionObserver(([e]) => { if (!seen) { seen = true; return; } const was = running; running = e.isIntersecting; if (running && !was) { prev = performance.now(); requestAnimationFrame(tick); } }).observe(canvas);
  function tick(now) {
    if (!running) return; const ms = now - prev; prev = now; (film || frame)(Math.max(0, Math.min(.08, ms / 1000)));
    if (ms > 30 && ms < 400) { if (++slowFrames === 50) { renderer.setPixelRatio(1); calm = 0; stale = true; sun.shadow.mapSize.setScalar(1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } } else slowFrames = Math.max(0, slowFrames - 1); // weak GPU: fewer pixels, coarser shadows
    requestAnimationFrame(tick);
  }
  const ready = () => renderer.compileAsync(scene, camera).then(() => { frame(0); prev = performance.now(); running = true; requestAnimationFrame(tick); });

  function swatch(body, w, h) { // the page below the scene is made of the same wall and floor
    const rt = new WebGLRenderTarget(w, h, { depthBuffer: false, colorSpace: SRGBColorSpace }), px = new Uint8Array(w * h * 4), c = document.createElement('canvas'); c.width = w; c.height = h;
    paint(renderer, body, rt); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); rt.dispose(); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0); return c;
  }
  const easel = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  function undress(w, h) { // blank tags and no signs, so nothing in the shot says which accounts these are
    const signs = hooks.map(q => q.sign), ratio = renderer.getPixelRatio(), aspect = camera.aspect, map = paper.map, blank = new CanvasTexture(easel(4, 4)), g = blank.image.getContext('2d');
    g.fillStyle = '#f6eedb'; g.fillRect(0, 0, 4, 4); blank.colorSpace = SRGBColorSpace; paper.map = blank; for (const s of signs) s.visible = false; renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    return () => { paper.map = map; blank.dispose(); for (const s of signs) s.visible = true; renderer.setPixelRatio(ratio); camera.aspect = aspect; resize(); };
  }
  function picture(w, h) { const out = easel(w, h), dress = undress(w, h); renderer.render(scene, camera); out.getContext('2d').drawImage(canvas, 0, 0); dress(); return out; }
  // Pulls the first hook out once more and films it. Hang the keys first. paint() draws the words on each frame.
  const record = (w, h, type, names, paint) => new Promise((done, fail) => {
    const out = easel(w, h), g = out.getContext('2d'), dress = undress(w, h); let t = 0, down = false, rec;
    const roll = then => { const parts = [], r = new MediaRecorder(out.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 }); r.ondataavailable = e => { parts.push(e.data); if (film === wake && e.data.size && r.state === 'recording') r.stop(); }; r.onstop = () => then(new Blob(parts, { type })); r.onerror = e => { cut?.(e.error); }; r.start(film === wake ? 100 : undefined); return r; };
    const end = () => { film = cut = null; if (rec.state !== 'inactive') rec.stop(); dress(); };
    cut = why => { fail(why || new Error('The wall changed')); end(); };
    const shoot = () => { calm = 0; g.drawImage(canvas, 0, 0, w, h); paint(g, down); };
    const play = dt => {
      t += dt; if (!down) { pull = Math.min(1, Math.max(0, t - .4) / 1.1); if (pull > 0) pulling = hooks[0]; if (pull === 1) { down = true; pull = 0; snap(names); } }
      frame(dt); shoot(); if (t > 5.4) end();
    };
    // Chrome's MP4 encoder takes about 3 s to wake and loses every frame until then, so film a throwaway until the first bytes come out
    const wake = film = dt => { frame(dt); shoot(); if ((t += dt) > 8 && rec.state === 'recording') rec.stop(); };
    for (let i = 0; i < 120; i++) frame(1 / 60, true);
    try { rec = roll(() => { if (!film) return; t = 0; film = play; rec = roll(done); }); } catch (e) { film = cut = null; dress(); fail(e); }
  });

  return {
    ready, wallSwatch: () => swatch(WALL, 1536, 858), tileSwatch: () => swatch(TILES, 1024, 1024), picture, record,
    setGroups, snap, restore, addKey: a => { const it = addItem(a, hooks[0], true); return !!it; },
        look: v => { view = v; }, pull: v => { pull = v; if (v > 0 && !pulling) pulling = hooks[0]; }, settle: () => { sunAt = 0; for (let i = 0; i < 300; i++) frame(1 / 60, true); }, stats: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, items: items.length, ratio: renderer.getPixelRatio() }),
  };
}
