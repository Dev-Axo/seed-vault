// Ice with a real inside. A first pass draws the far side of each chunk (and the seed in it) into a small
// buffer; the visible side then knows how much ice lies behind every pixel and marches through it,
// collecting fracture sheets, cloudy pockets and the blue of deep ice.
import * as THREE from 'three';

const NOISE = `
float h13(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

export function backMaterial(front = false) {
  return new THREE.ShaderMaterial({
    side: front ? THREE.FrontSide : THREE.BackSide, uniforms: { uSeed: { value: front ? 1 : 0 } },
    vertexShader: 'varying float vZ; varying vec3 vN; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uSeed; varying float vZ; varying vec3 vN; void main(){ gl_FragColor = vec4(mix(normalize(vN) * 0.5 + 0.5, vec3(0.5), uSeed), vZ); }',
  });
}

export function iceMaterial({ normalMap, frostMap, back, res, seed = 0, steps = 22 }) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    defines: { STEPS: steps },
    uniforms: {
      tNormal: { value: normalMap }, tFrost: { value: frostMap }, tBack: { value: back }, uRes: { value: res },
      uCam: { value: new THREE.Vector3() }, uSeed: { value: seed }, uFog: { value: new THREE.Color('#dce2e8') },
    },
    vertexShader: `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vWN; varying vec2 vUv; varying float vZ;
      void main(){ vObj = position; vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vWN = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * w; vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D tNormal; uniform sampler2D tFrost; uniform sampler2D tBack; uniform vec2 uRes; uniform vec3 uCam; uniform float uSeed; uniform vec3 uFog;
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vWN; varying vec2 vUv; varying float vZ;
      ${NOISE}
      float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 bumped(vec3 N, vec3 P, vec2 uv, float k){
        vec3 q0 = dFdx(P), q1 = dFdy(P); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
        vec3 q1p = cross(q1, N), q0p = cross(N, q0);
        vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
        float det = max(dot(T, T), dot(B, B)); float s = det == 0.0 ? 0.0 : inversesqrt(det);
        vec3 m = texture2D(tNormal, uv).xyz * 2.0 - 1.0; m.xy *= k;
        return normalize(T * (m.x * s) + B * (m.y * s) + N * m.z);
      }
      float density(vec3 p){
        float w = n3(p * 1.7 + uSeed), w2 = n3(p * 4.1 + uSeed * 2.0);
        float d1 = abs(dot(p, vec3(0.62, 0.35, 0.70)) + (w - 0.5) * 0.6 - 0.2);
        float d2 = abs(dot(p, vec3(-0.55, 0.75, 0.36)) + (w2 - 0.5) * 0.45 + 0.35);
        float d3 = abs(dot(p, vec3(0.2, -0.5, 0.84)) + (w - 0.5) * 0.5 - 0.5);
        float pch = smoothstep(0.3, 0.7, w2);
        float sheets = smoothstep(0.03, 0.0, d1) * (0.4 + pch) + smoothstep(0.025, 0.0, d2) * pch + smoothstep(0.025, 0.0, d3) * (1.0 - pch);
        float cloud = smoothstep(0.55, 0.95, n3(p * 0.95 + 3.0 + uSeed));
        float clear = smoothstep(0.45, 1.15, length(p * vec3(1.0, 0.6, 1.0))); // the middle stays clear round the seed
        return (sheets * 9.0 + cloud * 1.1) * clear + 0.02;
      }
      // the room the ice mirrors: dark, with soft boxes
      vec3 sky(vec3 d){
        vec3 c = vec3(0.012, 0.02, 0.035) + vec3(0.02, 0.05, 0.1) * smoothstep(-0.2, 1.0, d.y);
        c += vec3(2.6, 2.8, 3.1) * smoothstep(0.86, 0.97, dot(d, normalize(vec3(-0.2, 0.9, 0.35))));  // overhead
        c += vec3(1.3, 1.7, 2.2) * smoothstep(0.9, 0.985, dot(d, normalize(vec3(-0.85, 0.15, 0.5)))) * smoothstep(0.75, 0.2, abs(d.y)); // strip, left
        c += vec3(0.7, 1.2, 2.0) * smoothstep(0.84, 0.97, dot(d, normalize(vec3(0.75, 0.1, -0.65)))); // rim, behind right
        return c; }
      void main(){
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 Ng = normalize(vWN); if (!gl_FrontFacing) Ng = -Ng;
        vec3 N = bumped(Ng, vWorld, vUv, 0.9);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        vec4 bk = texture2D(tBack, gl_FragCoord.xy / uRes);
        vec3 rd = normalize(vObj - uCam);
        float thick = clamp(bk.a - vZ, 0.0, 4.5);
        vec3 nb = bk.xyz * 2.0 - 1.0; float hasWall = step(0.5, length(nb));
        float seedK = mix(0.45, 1.0, hasWall); // go easy on the ice in front of the seed
        // march through the ice
        float T = 1.0; vec3 acc = vec3(0.0); float stepL = thick / float(STEPS); float jit = rnd(gl_FragCoord.xy);
        vec3 L = normalize(vec3(-0.45, 0.8, 0.4));
        for (int i = 0; i < STEPS; i++) {
          vec3 p = vObj + rd * (float(i) + jit) * stepL;
          float d = density(p); float a = 1.0 - exp(-d * stepL * 2.4 * seedK);
          float lit = 0.5 + 0.5 * n3(p * 7.0 + 11.0) + 0.12 * p.y;
          acc += T * a * vec3(0.34, 0.56, 0.86) * lit; T *= 1.0 - a;
        }
        // deep ice is blue: what is behind it is tinted by how much ice the eye looks through
        float deep = 1.0 - exp(-thick * 0.85);
        vec3 blue = mix(vec3(0.1, 0.3, 0.55), vec3(0.012, 0.05, 0.14), deep);
        blue += vec3(0.35, 0.62, 1.0) * exp(-thick * 1.5) * 0.55; // thin edges let the light behind through
        float veil = deep * 0.88 * seedK;
        acc += T * veil * blue; T *= 1.0 - veil;
        // the far wall catches the light from inside
        if (hasWall > 0.5) { nb = normalize(nb); float f = 0.5 + 0.5 * dot(-nb, L);
          acc += T * (0.10 * f + 0.9 * pow(max(dot(reflect(-V, -nb), L), 0.0), 24.0)) * vec3(0.9, 0.95, 1.0); }
        // the near surface: rime in patches, and the room mirrored in the wet parts
        float frost = texture2D(tFrost, vUv * 1.5).g; float rime = smoothstep(0.16, 0.5, frost);
        float dif = 0.55 + 0.45 * max(dot(N, L), 0.0);
        float rimeA = rime * 0.26; acc = acc * (1.0 - rimeA) + vec3(0.5, 0.62, 0.78) * dif * rimeA; T *= 1.0 - rimeA;
        float F = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, N);
        vec3 refl = sky(R) * F * (1.0 - rime * 0.6);
        refl += vec3(2.4) * pow(max(dot(R, L), 0.0), 180.0) * (1.0 - rime);
        refl += vec3(0.4, 0.7, 1.0) * pow(1.0 - ndv, 2.5) * 0.35;
        float alpha = clamp(1.0 - T + F * 0.85, 0.0, 1.0);
        gl_FragColor = vec4(acc + refl, alpha);
      }`,
  });
}
