// WebGL2 renderer for regimes c (ultrasound B-mode or 3D surface) and d (plain 3D after birth).
// The bodies arrive as primitives in a float texture; the shader evaluates their signed distance field.
(function (root) {
  "use strict";
  const VS = `#version 300 es
in vec2 pos; out vec2 uv; void main(){ uv = pos*0.5+0.5; gl_Position = vec4(pos,0.,1.); }`;

  const FS = `#version 300 es
precision highp float; precision highp int;
in vec2 uv; out vec4 frag;
uniform sampler2D uPrim; uniform int uN0, uN1;           // primitives of twin 0: [0,uN0), twin 1: [uN0,uN0+uN1)
uniform vec4 uB0, uB1;                                   // bounding spheres (xyz, r)
uniform int uMode;                                       // 0 B-mode, 1 3D in utero, 2 3D after birth
uniform vec2 uRes; uniform float uTime, uK, uView, uSlice;
uniform vec3 uCenter;
uniform vec4 uSac0, uSac1; uniform vec4 uPlac;            // sacs (xyz, r); placenta dirs (xy twin0, xy twin1)
uniform float uPlacenta, uYolk, uImplant, uBone, uDecidua, uLanugo, uVernix, uHeartBeat, uUterus;
uniform vec3 uCamPos, uCamTarget;

float h12(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h12(i),h12(i+vec2(1,0)),f.x), mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x), f.y); }
float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float noise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }

float smin(float a, float b, float k){ float h = clamp(.5+.5*(b-a)/k, 0., 1.); return mix(b,a,h) - k*h*(1.-h); }
float smax(float a, float b, float k){ return -smin(-a,-b,k); }
float sdCap(vec3 p, vec3 a, vec3 b, float ra, float rb){
  vec3 pa=p-a, ba=b-a; float bb = dot(ba,ba); float h = bb > 1e-12 ? clamp(dot(pa,ba)/bb,0.,1.) : 0.;
  return length(pa-ba*h) - mix(ra,rb,h); }

// surface of one twin; also reports bone/fluid/heart/eye fields at p
struct Hit { float d; float bone; float fluid; float heart; float eye; float skull; };
Hit twin(vec3 p, int i0, int n){
  Hit h; h.d = 1e9; h.bone = 0.; h.fluid = 0.; h.heart = 0.; h.eye = 0.; h.skull = 1e9;
  float groove = 1e9;
  for (int i = 0; i < 256; i++){
    if (i >= n) break;
    vec4 A = texelFetch(uPrim, ivec2(i0+i, 0), 0), Bv = texelFetch(uPrim, ivec2(i0+i, 1), 0);
    float m = texelFetch(uPrim, ivec2(i0+i, 2), 0).x;
    float d = sdCap(p, A.xyz, Bv.xyz, A.w, Bv.w);
    if (m < 2.5) h.d = smin(h.d, d, m > 1.5 ? uK*0.35 : uK);
    else if (m < 3.5) groove = min(groove, d);
    else if (m < 10.5) h.bone = max(h.bone, 1. - smoothstep(0., A.w*0.8, d + A.w*0.6));
    else if (m < 11.5) h.fluid = max(h.fluid, 1. - smoothstep(-A.w*0.2, A.w*0.2, d));
    else if (m < 12.5) h.heart = max(h.heart, 1. - smoothstep(-A.w*0.3, A.w*0.2, d));
    else if (m < 13.5) h.eye = max(h.eye, 1. - smoothstep(0., A.w*0.6, d));
    else { h.d = smin(h.d, d, uK); h.skull = min(h.skull, d); }
  }
  if (groove < 1e8) h.d = smax(h.d, -groove, uK*0.3);
  return h;
}
Hit scene(vec3 p){
  Hit a; a.d = 1e9; a.bone=0.; a.fluid=0.; a.heart=0.; a.eye=0.; a.skull=1e9;
  float d0 = length(p-uB0.xyz) - uB0.w, d1 = length(p-uB1.xyz) - uB1.w;
  Hit h0 = a, h1 = a;
  if (d0 < uB0.w*0.05 + uK) h0 = twin(p, 0, uN0); else h0.d = d0 + uK;
  if (d1 < uB1.w*0.05 + uK) h1 = twin(p, uN0, uN1); else h1.d = d1 + uK;
  if (h0.d < h1.d) return h0;
  return h1;
}
float sceneD(vec3 p){ return scene(p).d; }
vec3 normalAt(vec3 p, float e){
  vec2 k = vec2(1,-1);
  return normalize(k.xyy*sceneD(p+k.xyy*e) + k.yyx*sceneD(p+k.yyx*e) + k.yxy*sceneD(p+k.yxy*e) + k.xxx*sceneD(p+k.xxx*e)); }

float sdEll(vec3 p, vec3 r){ float k0 = length(p/r), k1 = length(p/(r*r)); return k0*(k0-1.)/k1; }

// ---------------------------------------------------------------- B-mode
float echo(vec3 p, float speck, float px){
  // uterus: an ellipsoid around both sacs
  vec3 ur = vec3(uUterus*1.25, uUterus*0.95, uUterus);
  float du = sdEll(p - vec3(0., 0., 0.), ur);
  float wall = uUterus*0.16;
  float e = 0.32 + 0.08*noise(p.xy/(uUterus*0.08));                  // surrounding tissue
  if (du < 0.) e = 0.42 + 0.06*noise(p.xy/(uUterus*0.05));          // myometrium
  if (du < -wall) e = mix(0.30, 0.62, uDecidua);                       // decidua / endometrium inside the cavity
  // sacs
  float rimW = max(px*1.6, 0.004*uUterus);
  float rimS;
  for (int i = 0; i < 2; i++){
    vec4 s = i == 0 ? uSac0 : uSac1; if (s.w <= 0.) continue;
    vec2 pd = i == 0 ? uPlac.xy : uPlac.zw;
    float ds = length(p - s.xyz) - s.w;
    rimS = max(px*1.6, 0.012*s.w);
    vec3 dir = normalize(p - s.xyz + 1e-6);
    float pl = smoothstep(0.25, 0.6, dot(dir.xy, pd)) * uPlacenta;
    if (ds > 0. && ds < s.w*0.28*pl + rimS) e = max(e, 0.58 + 0.12*noise(p.xy/(s.w*0.05)));   // placenta
    if (ds < 0.) e = 0.03;                                                                     // fluid
    if (abs(ds) < rimS*(1. + 1.5*uImplant)) e = max(e, 0.9);                                  // chorion
    if (uYolk > 0.) { vec3 yc = s.xyz + vec3(i == 0 ? 0.45 : -0.45, -0.35, 0.)*s.w; float dy = length(p - yc) - s.w*0.16*uYolk;
      if (abs(dy) < rimS*0.8) e = max(e, 0.95); }
  }
  // the twins
  Hit h = scene(p);
  float edge = max(px*1.2, uK*0.3);
  if (h.d < 0.) e = 0.40 + 0.12*noise(p.xy/(uK*1.5));
  if (abs(h.d) < edge) e = max(e, 0.85);
  e = mix(e, 0.04, h.fluid);
  e = mix(e, 0.04 + 0.9*step(0.5, uHeartBeat), h.heart*0.85);
  e = max(e, h.bone*uBone*1.05);
  if (h.skull < 0. && h.skull > -max(edge*2.5, uK*0.8)) e = max(e, 0.35 + 0.65*uBone);
  return e * speck;
}

void bmode(){
  vec2 fr = uv*uRes; float asp = uRes.x/uRes.y;
  vec2 apex = vec2(0.5, 1.04);                       // probe at the top
  vec2 q = vec2((uv.x-apex.x)*asp, apex.y-uv.y);
  float r = length(q), th = atan(q.x, q.y);
  float half_ = 0.62, r0 = 0.1, r1 = 1.06;
  if (abs(th) > half_ || r < r0 || r > r1) { frag = vec4(vec3(0.), 1.); return; }
  vec3 p = vec3(uCenter.x + (uv.x-0.5)*asp*uView, uCenter.y + (uv.y-0.5)*uView, uSlice);
  float px = uView/uRes.y;
  // speckle: elongated laterally, in beam coordinates; it slowly decorrelates as the probe moves
  vec2 sp = vec2(th*uRes.y*0.28, r*uRes.y*0.9);
  float n1 = h12(floor(sp) + floor(uTime*3.)), n2 = noise(sp*0.5 + uTime*0.4);
  float speck = 0.45 + 0.9*n1*n2 + 0.25*n2;
  float e = echo(p, speck, px);
  // acoustic shadow behind bright bone: a few samples towards the probe
  if (uBone > 0.05) {
    float acc = 0.;
    vec2 dir = normalize(vec2(-q.x, q.y));  // up the beam in uv space
    for (int k = 1; k <= 5; k++){
      vec2 u2 = uv + vec2(dir.x/asp, dir.y)*float(k)*0.025;
      vec3 p2 = vec3(uCenter.x + (u2.x-0.5)*asp*uView, uCenter.y + (u2.y-0.5)*uView, uSlice);
      Hit h2 = scene(p2); acc += h2.bone*uBone;
    }
    e *= exp(-0.45*acc);
  }
  float depth = (r - r0)/(r1 - r0);
  e *= mix(1.15, 0.55, depth);                              // attenuation with depth (partly compensated)
  e *= smoothstep(half_, half_-0.03, abs(th)) * smoothstep(r0, r0+0.02, r);
  e = pow(clamp(e, 0., 1.), 0.85);
  frag = vec4(vec3(e*0.98, e, e*1.02), 1.);
}

// ---------------------------------------------------------------- 3D
vec3 shade3d(vec3 ro, vec3 rd, bool post){
  float t = 0., tmax = uView*4.;
  float eps = uView*0.0008;
  Hit h; bool hit = false;
  for (int i = 0; i < 140; i++){
    vec3 p = ro + rd*t; h = scene(p);
    if (h.d < eps*(1. + t/uView)) { hit = true; break; }
    t += h.d*0.85; if (t > tmax) break;
  }
  vec3 bg;
  if (post) {
    // floor at y = 0
    float tf = rd.y < 0. ? -ro.y/rd.y : 1e9;
    vec3 sky = mix(vec3(0.93,0.92,0.90), vec3(0.80,0.84,0.90), clamp(rd.y*2.+0.3,0.,1.));
    bg = sky;
    if (tf < 1e8 && (!hit || tf < t)) {
      vec3 fp = ro + rd*tf;
      float chk = 0.5 + 0.5*noise(fp.xz/(uView*0.08));
      vec3 fc = mix(vec3(0.78,0.74,0.68), vec3(0.83,0.79,0.72), chk);
      // contact shadow of the children on the floor
      float dsh = sceneD(fp + vec3(0., uView*0.02, 0.));
      fc *= 0.55 + 0.45*smoothstep(0., uK*2., dsh);
      return mix(fc, sky, smoothstep(uView*1.5, uView*4., tf));
    }
    if (!hit) return bg;
  } else {
    bg = mix(vec3(0.10,0.05,0.02), vec3(0.28,0.16,0.07), clamp(0.5 + 0.5*rd.y, 0., 1.));
    bg += 0.04*noise((ro + rd*uView).xy/(uView*0.05));
    if (!hit) return bg;
  }
  vec3 p = ro + rd*t, n = normalAt(p, max(eps*2., uK*0.08));
  vec3 L = normalize(post ? vec3(0.4,1.,0.6) : vec3(-0.5,0.7,0.8));
  float dif = clamp(dot(n,L),0.,1.), rim = pow(1.-clamp(dot(n,-rd),0.,1.), 2.5);
  float ao = 0.; for (int k = 1; k <= 4; k++){ float hh = uK*0.6*float(k); ao += (hh - sceneD(p + n*hh))/hh; } ao = clamp(1. - 0.25*ao, 0.3, 1.);
  vec3 col;
  if (post) {
    vec3 skin = vec3(0.55,0.36,0.24);
    col = skin*(0.35 + 0.75*dif)*ao + 0.10*rim*vec3(1.,0.9,0.8);
    float sp = pow(clamp(dot(reflect(-L,n), -rd),0.,1.), 24.); col += 0.08*sp;
    col = mix(col, vec3(0.08,0.05,0.04), h.eye*0.9);
  } else {
    vec3 tint = vec3(1.0,0.76,0.50);
    float sss = 0.25*clamp(dot(-n, L)*0.5+0.5, 0., 1.);
    col = tint*(0.30 + 0.95*dif + sss)*ao + 0.35*rim*vec3(1.,0.8,0.55);
    float fz = noise3(p/(uK*0.12));
    col += uLanugo*0.18*rim*fz*vec3(1.,0.85,0.6);
    col = mix(col, vec3(0.95,0.90,0.80)*(0.4+0.6*dif), uVernix*0.35*(0.6+0.4*fz));
    col = mix(col, col*0.35, h.eye*0.8);
  }
  float fog = post ? 0. : smoothstep(uView*0.6, uView*2.5, t);
  return mix(col, bg, fog);
}

void main(){
  if (uMode == 0) { bmode(); return; }
  float asp = uRes.x/uRes.y;
  vec3 ro = uCamPos, ta = uCamTarget;
  vec3 ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0,1,0))), vv = cross(uu, ww);
  vec2 s = (uv - 0.5)*vec2(asp, 1.);
  vec3 rd = normalize(s.x*uu + s.y*vv + 1.6*ww);
  vec3 col = shade3d(ro, rd, uMode == 2);
  col = pow(col, vec3(0.9));
  frag = vec4(col, 1.);
}`;

  function GL(canvas) {
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error("WebGL2 not available");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "pos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const U = {}; const u = n => (U[n] ??= gl.getUniformLocation(prog, n));
    gl.uniform1i(u("uPrim"), 0);

    function draw(sc, opts) {
      const P = sc.P, mode = P.regime === "d" ? 2 : opts.mode3d ? 1 : 0;
      const all = sc.twins[0].prims.concat(sc.twins[1].prims), W = Math.max(1, all.length);
      const data = new Float32Array(W * 3 * 4);
      all.forEach((q, i) => {
        data.set([q.a[0], q.a[1], q.a[2], q.ra], i * 4);
        data.set([q.b[0], q.b[1], q.b[2], q.rb], (W + i) * 4);
        data.set([q.mat, 0, 0, 0], (2 * W + i) * 4);
      });
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, 3, 0, gl.RGBA, gl.FLOAT, data);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u("uRes"), canvas.width, canvas.height);
      gl.uniform1i(u("uN0"), sc.twins[0].prims.length); gl.uniform1i(u("uN1"), sc.twins[1].prims.length);
      for (const [k, tw] of [["uB0", sc.twins[0]], ["uB1", sc.twins[1]]]) {
        const b = tw.bbox, r = Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2;
        gl.uniform4f(u(k), b.c[0], b.c[1], b.c[2], r * 1.05 + 1e-3);
      }
      gl.uniform1i(u("uMode"), mode);
      gl.uniform1f(u("uTime"), opts.time);
      gl.uniform1f(u("uK"), Math.max(P.sizeMM * (P.regime === "d" ? 0.022 : 0.035), 0.004));
      const view = opts.view, ctr = opts.center;
      gl.uniform1f(u("uView"), view); gl.uniform3f(u("uCenter"), ctr[0], ctr[1], 0);
      gl.uniform1f(u("uSlice"), opts.slice || 0);
      const s0 = sc.sacs[0] || { c: [0, 0, 0], r: 0, placDir: [0, 1] }, s1 = sc.sacs[1] || { c: [0, 0, 0], r: 0, placDir: [0, 1] };
      gl.uniform4f(u("uSac0"), ...s0.c, s0.r); gl.uniform4f(u("uSac1"), ...s1.c, s1.r);
      gl.uniform4f(u("uPlac"), ...s0.placDir, ...s1.placDir);
      gl.uniform1f(u("uUterus"), Math.max(opts.uterus, 1e-3));
      gl.uniform1f(u("uPlacenta"), P.placenta); gl.uniform1f(u("uYolk"), P.yolk); gl.uniform1f(u("uImplant"), P.implant);
      gl.uniform1f(u("uBone"), P.bone); gl.uniform1f(u("uDecidua"), 1 - P.fetus * 0.6);
      gl.uniform1f(u("uLanugo"), P.lanugo); gl.uniform1f(u("uVernix"), P.vernix);
      gl.uniform1f(u("uHeartBeat"), P.heart ? (Math.sin(opts.time * 2 * Math.PI * P.heartBpm / 60) > 0.2 ? 1 : 0) : 0);
      gl.uniform3f(u("uCamPos"), ...opts.cam); gl.uniform3f(u("uCamTarget"), ...opts.target);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return { draw, gl };
  }
  root.GLR = { GL };
})(this);
