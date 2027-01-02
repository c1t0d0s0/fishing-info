// Fish Kit (なちゃっと水族館「魚のモデル」) の fish-kit.js をそのまま取り込んだもの。
// 出典: https://cda-social.github.io/aquarium/models-gallery.html (fish-kit, 2027-01-02 取得)
// ライセンス: CC0 1.0 (パブリックドメイン) — public/fish-models/LICENSE.txt
// three.js r187 用。
// @ts-nocheck
// fish-kit.js — 3D fish (glb) and their motion for three.js (r187). CC0 1.0. See README.md.
// 魚の 3D モデル（glb）と動き（three.js 用）。使い方は README.md。
//
// Sections (search for "// ====" to jump between them):
//   1. Fish list                  6. Loading and building
//   2. Per-fish mesh adjustments  7. Species and swimming style
//   3. Shaders                    8. Soft fins
//   4. Per-species head data      9. Pectoral fins
//   5. Preparing the mesh        10. Public API (MOTIONS, FISH, loadFish, createFish, FishActor)
//
// Units are metres. A fish faces +Z with its back up (+Y), centred on the body. Inside the glb the snout is +X.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
var BITE_FILL = { taiyaki: {
	file: "taiyaki",
	crust: .003,
	anko: .008,
	tex: .03
} };
function heightGrid(geo, W, keep) {
	const pos = geo.getAttribute("position");
	const idx = geo.index;
	geo.computeBoundingBox();
	const bb = geo.boundingBox;
	const pad = .002;
	const x0 = bb.min.x - pad, y0 = bb.min.y - pad, w = bb.max.x - bb.min.x + 2 * pad, h = bb.max.y - bb.min.y + 2 * pad;
	const H = Math.max(8, Math.round(W * h / w));
	const z = new Float32Array(W * H);
	const n = idx ? idx.count : pos.count;
	const P = [
		new THREE.Vector3(),
		new THREE.Vector3(),
		new THREE.Vector3()
	];
	for (let t = 0; t < n; t += 3) {
		if (keep && !keep(idx ? idx.getX(t) : t, idx ? idx.getX(t + 1) : t + 1, idx ? idx.getX(t + 2) : t + 2)) continue;
		for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k);
		if (P[0].z <= 0 || P[1].z <= 0 || P[2].z <= 0) continue;
		const gx = P.map((p) => (p.x - x0) / w * W - .5), gy = P.map((p) => (p.y - y0) / h * H - .5);
		const ax = Math.max(0, Math.floor(Math.min(...gx))), bx = Math.min(W - 1, Math.ceil(Math.max(...gx)));
		const ay = Math.max(0, Math.floor(Math.min(...gy))), by = Math.min(H - 1, Math.ceil(Math.max(...gy)));
		const d = (gy[1] - gy[2]) * (gx[0] - gx[2]) + (gx[2] - gx[1]) * (gy[0] - gy[2]);
		if (Math.abs(d) < 1e-12) continue;
		for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
			const l0 = ((gy[1] - gy[2]) * (x - gx[2]) + (gx[2] - gx[1]) * (y - gy[2])) / d;
			const l1 = ((gy[2] - gy[0]) * (x - gx[2]) + (gx[0] - gx[2]) * (y - gy[2])) / d;
			const l2 = 1 - l0 - l1;
			if (l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4) continue;
			const v = l0 * P[0].z + l1 * P[1].z + l2 * P[2].z;
			if (v > z[y * W + x]) z[y * W + x] = v;
		}
	}
	return {
		z,
		W,
		H,
		x0,
		y0,
		w,
		h
	};
}
function thickMap(geo) {
	const { z, W, H, x0, y0, w, h } = heightGrid(geo, 512);
	let hmax = 0;
	for (const v of z) hmax = Math.max(hmax, v);
	const data = new Uint8Array(W * H * 4);
	for (let i = 0; i < W * H; i++) data[i * 4] = Math.round(z[i] / hmax * 255);
	const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
	tex.magFilter = tex.minFilter = THREE.LinearFilter;
	tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
	tex.needsUpdate = true;
	return {
		tex,
		box: new THREE.Vector4(x0, y0, 1 / w, 1 / h),
		hmax
	};
}
async function loadBiteFill(id, geo, url) {
	const f = BITE_FILL[id];
	if (!f) return null;
	const tl = new THREE.TextureLoader();
	const load = async (name) => {
		const t = await tl.loadAsync(url(name));
		t.colorSpace = THREE.SRGBColorSpace;
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = 4;
		return t;
	};
	try {
		const [anko, crumb] = await Promise.all([load(`${f.file}_anko.webp`), load(`${f.file}_crumb.webp`)]);
		const { tex, box, hmax } = thickMap(geo);
		return {
			thick: tex,
			box,
			hmax,
			anko,
			crumb,
			crust: f.crust,
			ankoH: f.anko,
			tex: f.tex
		};
	} catch {
		return null;
	}
}
function biteUniforms(fill) {
	return {
		uTaiBite: { value: Array.from({ length: 32 }, () => new THREE.Vector4()) },
		uTaiBiteN: { value: 0 },
		uTaiCam: { value: new THREE.Vector3() },
		uTaiMVP: { value: new THREE.Matrix4() },
		uTaiModel: { value: new THREE.Matrix4() },
		uTaiThick: { value: fill.thick },
		uTaiAnko: { value: fill.anko },
		uTaiCrumb: { value: fill.crumb },
		uTaiBox: { value: fill.box },
		uTaiFill: { value: new THREE.Vector4(fill.hmax, fill.crust, fill.ankoH, 1 / fill.tex) }
	};
}
var _inv = new THREE.Matrix4();
function updateBiteCamera(u, mesh, camera) {
	_inv.copy(mesh.matrixWorld).invert();
	u.uTaiCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_inv);
	u.uTaiMVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
	u.uTaiModel.value.copy(mesh.matrixWorld);
}
function addBite(u, count, c, r) {
	u.uTaiBite.value[count.n % 32].set(c.x, c.y, c.z, r);
	count.n++;
	u.uTaiBiteN.value = Math.min(count.n, 32);
	return count.n;
}
function setBites(u, count, list) {
	const n = Math.min(list.length, 32);
	for (let i = 0; i < n; i++) u.uTaiBite.value[i].copy(list[i]);
	count.n = n;
	u.uTaiBiteN.value = n;
}
var BITE_VERT_HEAD = `
#ifdef TAI_BITE
varying vec3 vTaiP;
varying vec2 vTaiS;
varying vec4 vTaiG0, vTaiG1, vTaiG2;
float taiBend(float s, float cyc, float amp, float bend) {
  float bx = (s - 0.35) * uLen;
  float g = lieH(s, cyc, amp) + 0.5 * bend * bx * bx;
  if (uNeck.x != 0.0) g -= uLen * uNeck.x * neckInt(s, uNeck.y, uNeck.z);
  float tx = max(0.0, s - uBend2.y) * uLen;
  g += 0.5 * uBend2.x * tx * tx;
  float sx = 0.35 * uLen;
  g += 0.5 * uNeck.w * (bx * bx - sx * sx);
  return g;
}
#endif
`;
var BITE_VERT = `
#ifdef TAI_BITE
vTaiP = fishP;
vTaiS = vec2(uSnout, uLen);
vTaiG0 = vec4(taiBend(0.0, cyc, amp, bend), taiBend(1.0 / 11.0, cyc, amp, bend), taiBend(2.0 / 11.0, cyc, amp, bend), taiBend(3.0 / 11.0, cyc, amp, bend));
vTaiG1 = vec4(taiBend(4.0 / 11.0, cyc, amp, bend), taiBend(5.0 / 11.0, cyc, amp, bend), taiBend(6.0 / 11.0, cyc, amp, bend), taiBend(7.0 / 11.0, cyc, amp, bend));
vTaiG2 = vec4(taiBend(8.0 / 11.0, cyc, amp, bend), taiBend(9.0 / 11.0, cyc, amp, bend), taiBend(10.0 / 11.0, cyc, amp, bend), taiBend(1.0, cyc, amp, bend));
#endif
`;
var BITE_FRAG_HEAD = `
#ifdef TAI_BITE
varying vec3 vTaiP;
varying vec2 vTaiS;
varying vec4 vTaiG0, vTaiG1, vTaiG2;
uniform vec4 uTaiBite[32];
uniform int uTaiBiteN;
uniform vec3 uTaiCam;
uniform mat4 uTaiMVP, uTaiModel;
uniform sampler2D uTaiThick, uTaiAnko, uTaiCrumb;
uniform vec4 uTaiBox, uTaiFill;
float taiCut;
#define TAI_CUT_ON (taiCut > 0.5)
vec3 taiE, taiEb, taiNm;
vec2 taiUv;
float taiH(vec2 p) {
  vec2 uv = (p - uTaiBox.xy) * uTaiBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uTaiThick, uv).r * uTaiFill.x;
}
float taiR(int i, vec3 p) {
  vec4 b = uTaiBite[i];
  if (b.z > 0.5) {
    float k = 6.2832 / (0.32 * uTaiFill.z);
    float sd = b.x * 311.0;
    float n = 0.55 * sin(p.y * k + sd) + 0.3 * sin(p.y * k * 2.3 + p.z * k * 1.3 + sd * 1.7) + 0.15 * sin(p.z * k * 3.1 - sd);
    return b.w + 0.1 * uTaiFill.z * n;
  }
  float ph = atan(p.y - b.y, p.x - b.x);
  return b.w * (1.0 + 0.07 * abs(sin(ph * 7.0 + float(i) * 1.7)));
}
float taiBendAt(float x) {
  float s = clamp((vTaiS.x - x) / vTaiS.y, 0.0, 1.0) * 11.0;
  float k[12] = float[12](vTaiG0.x, vTaiG0.y, vTaiG0.z, vTaiG0.w, vTaiG1.x, vTaiG1.y, vTaiG1.z, vTaiG1.w, vTaiG2.x, vTaiG2.y, vTaiG2.z, vTaiG2.w);
  int i = int(min(floor(s), 10.0));
  return mix(k[i], k[i + 1], s - float(i));
}
void taiSet(vec3 e, vec3 eb, vec2 c) {
  taiE = e;
  taiEb = eb;
  taiNm = normalize(vec3(c - e.xy, 0.0));
  vec2 ou = length(c) > 1e-5 ? normalize(c) : vec2(1.0, 0.0);
  vec2 rel = e.xy - c;
  taiUv = vec2(atan(ou.x * rel.y - ou.y * rel.x, -dot(ou, rel)) * length(rel), e.z);
}
bool taiIn(vec3 p) {
  for (int i = 0; i < 32; i++) {
    if (i >= uTaiBiteN) break;
    if (length(p.xy - uTaiBite[i].xy) < taiR(i, p)) return true;
  }
  return false;
}
#endif
`;
var BITE_FRAG_BEGIN = `
#ifdef TAI_BITE
taiCut = 0.0;
gl_FragDepth = gl_FragCoord.z;
if (uTaiBiteN > 0) {
  bool taiGone = taiIn(vModel);
  if (taiGone && gl_FrontFacing) discard;
#ifdef TAI_FLESH
  if (!taiGone && vPart > 0.5 && vPart < 5.5) {
    for (int i = 0; i < 32; i++) {
      if (i >= uTaiBiteN) break;
      if (length(vModel.xy - uTaiBite[i].xy) < taiR(i, vModel) + 0.05 * uTaiFill.z) discard;
    }
  }
#endif
  if (!gl_FrontFacing) {
    vec3 o = uTaiCam;
    vec3 dv = vTaiP - uTaiCam;
    float tP = length(dv);
    vec3 d = dv / tP;
    float best = 1e9;
    float fbX = 1e9;
    vec3 fbE = vec3(0.0), fbEb = vec3(0.0);
    vec2 fbC = vec2(0.0);
    for (int i = 0; i < 32; i++) {
      if (i >= uTaiBiteN) break;
      vec2 c = uTaiBite[i].xy;
      float a = dot(d.xy, d.xy);
      if (a < 1e-8) continue;
      vec2 oc = o.xy - c;
      float b = dot(oc, d.xy);
      float rm = uTaiBite[i].z > 0.5 ? uTaiBite[i].w + 0.12 * uTaiFill.z : uTaiBite[i].w * 1.07;
      float disc = b * b - a * (dot(oc, oc) - rm * rm);
      if (disc < 0.0) continue;
      float sq = sqrt(disc);
      float tL = 1.5 * max(1.0 / uTaiBox.z, 1.0 / uTaiBox.w);
      float ta = max(max((-b - sq) / a, 0.0), tP - tL), tb = min((-b + sq) / a, tP);
      if (tb <= ta) continue;
      float tIn = -1.0, dt = (tb - ta) / 24.0;
      for (int k = 23; k >= 0; k--) {
        float tk = ta + dt * float(k);
        vec3 pk = o + d * tk;
        if (length(pk.xy - c) < taiR(i, pk)) { tIn = tk; break; }
      }
      if (tIn < 0.0) continue;
      float t = tIn + dt;
      for (int k = 0; k < 9; k++) {
        float tm = 0.5 * (tIn + t);
        vec3 pm = o + d * tm;
        if (length(pm.xy - c) < taiR(i, pm)) tIn = tm; else t = tm;
      }
      if (t <= 0.0 || t >= tP - 1e-5 || t >= best) continue;
      vec3 eb = o + d * t;
      vec3 e = vec3(eb.xy, eb.z - taiBendAt(eb.x));
      bool other = false;
      for (int j = 0; j < 32; j++) {
        if (j >= uTaiBiteN) break;
        if (j != i && length(e.xy - uTaiBite[j].xy) < taiR(j, e) - 0.0001) other = true;
      }
      if (other) continue;
      float hE = taiH(e.xy);
      float ex = abs(e.z) - hE - 0.0008 * smoothstep(0.0015, 0.0025, hE);
      if (ex > 0.0) {
        if (ex < fbX) { fbX = ex; fbE = e; fbEb = eb; fbC = c; }
        continue;
      }
      best = t;
      taiSet(e, eb, c);
    }
    if (best > 1e8 && fbX < 0.0015 && taiH(fbE.xy) > 0.0015) {
      best = 0.0;
      taiSet(fbE, fbEb, fbC);
    }
    if (best < 1e8) {
      taiCut = 1.0;
      vec4 cp = uTaiMVP * vec4(taiEb, 1.0);
      gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 1.0);
    } else if (taiGone) discard;
  }
}
#endif
`;
var BITE_FRAG_COLOR = `
#ifdef TAI_BITE
#ifdef TAI_FLESH
if (taiCut > 0.5) {
  vec2 q = taiUv * uTaiFill.w;
  vec3 fl = texture2D(uTaiCrumb, q).rgb;
  vec3 gu = texture2D(uTaiAnko, q * 0.7 + 0.31).rgb;
  vec2 tuv = (taiE.xy - uTaiBox.xy) * uTaiBox.zw;
  vec4 tt = texture2D(uTaiThick, clamp(tuv, 0.0, 1.0));
  float h = tt.r * uTaiFill.x;
  float v = tt.g;
  float colH = max(tt.b * uTaiFill.z, 1e-4);
  float m = h - abs(taiE.z);
  float s = clamp((vTaiS.x - taiE.x) / vTaiS.y, 0.0, 1.0);
  float dy = (v - 0.53) * colH;
  float dz = taiE.z;
  float band = 0.5 + 0.5 * sin(6.2832 * (taiE.x + 0.7 * abs(dy)) / (0.3 * colH));
  vec3 col = vec3(0.21, 0.075, 0.065) * (0.75 + 0.5 * fl.r) * (0.88 + 0.18 * band);
  col = mix(col, vec3(0.3, 0.16, 0.14) * (0.85 + 0.3 * fl.g), 0.4 * smoothstep(0.35, 0.9, m / max(h, 1e-5)));
  float lat = (1.0 - smoothstep(0.06, 0.16, abs(dy) / colH + 0.25 * m / max(h, 1e-5))) * (1.0 - smoothstep(0.2 * h, 0.55 * h, m));
  col = mix(col, vec3(0.13, 0.018, 0.016) * (0.8 + 0.4 * fl.r), 0.9 * lat);
  col = mix(col, vec3(0.16, 0.008, 0.008), smoothstep(0.055, 0.035, length(vec2(dy + 0.08 * colH, dz)) / colH));
  float rs = length(vec2(dy, dz)) / colH;
  col = mix(col, vec3(0.62, 0.58, 0.5) * (0.85 + 0.3 * fl.g), smoothstep(0.065, 0.05, rs));
  col = mix(col, vec3(0.35, 0.22, 0.18), smoothstep(0.028, 0.016, rs) * 0.7);
  float along = smoothstep(0.16, 0.24, s) * smoothstep(0.64, 0.54, s);
  float cd = length(vec2((v - 0.27) / 0.18, taiE.z / max(0.62 * h, 1e-5)));
  float cav = along * smoothstep(1.0, 0.86, cd);
  vec3 guts = mix(vec3(0.045, 0.028, 0.022), vec3(0.17, 0.05, 0.035), gu.r * gu.r) * (0.75 + 0.5 * gu.b);
  guts = mix(guts, vec3(0.2, 0.18, 0.15), 0.5 * smoothstep(0.7, 0.9, gu.g));
  col = mix(col, vec3(0.015, 0.014, 0.016), cav);
  col = mix(col, guts, along * smoothstep(0.84, 0.66, cd));
  float gill = smoothstep(0.09, 0.13, s) * smoothstep(0.25, 0.2, s) * smoothstep(0.62, 0.5, v) * smoothstep(0.03, 0.1, v);
  vec3 gillC = vec3(0.38, 0.015, 0.02) * (0.55 + 0.6 * (0.5 + 0.5 * sin(v * 251.0 + fl.b * 2.0)));
  vec3 headC = mix(vec3(0.34, 0.24, 0.22), vec3(0.55, 0.5, 0.44), smoothstep(0.55, 0.75, fl.r)) * (0.75 + 0.4 * fl.g);
  col = mix(col, headC, smoothstep(0.17, 0.11, s) * (1.0 - gill));
  col = mix(col, gillC, gill);
  vec3 skin = vec3(0.4, 0.42, 0.46) * (0.8 + 0.3 * fl.g);
  col = mix(skin, col, smoothstep(0.0, uTaiFill.y, m));
  diffuseColor.rgb = col;
  diffuseColor.a = 1.0;
}
#else
if (taiCut > 0.5) {
  vec2 q = taiUv * uTaiFill.w;
  vec3 anko = texture2D(uTaiAnko, q).rgb;
  vec3 crumb = texture2D(uTaiCrumb, q + 0.37).rgb;
  float h = taiH(taiE.xy);
  float m = h - abs(taiE.z);
  float jag = (dot(crumb, vec3(0.333)) - 0.5) * uTaiFill.y * 0.5;
  float k = smoothstep(uTaiFill.y * 0.95, uTaiFill.y * 1.1, m + jag) * smoothstep(uTaiFill.z - 0.0005, uTaiFill.z + 0.0005, h);
  vec3 col = mix(crumb, anko, k);
  vec3 crust = vec3(0.56, 0.2, 0.035) * (0.55 + 0.9 * dot(crumb, vec3(0.333)));
  col = mix(crust, col, smoothstep(-0.0001, 0.0006, m));
  diffuseColor.rgb = col;
  diffuseColor.a = 1.0;
}
#endif
#endif
`;
var BITE_FRAG_NORMAL = `
#ifdef TAI_BITE
if (taiCut > 0.5) {
  normal = normalize(mat3(viewMatrix) * normalize(mat3(uTaiModel) * taiNm));
  float hh = taiH(taiE.xy);
#ifdef TAI_FLESH
  roughnessFactor = 0.42;
#else
  roughnessFactor = mix(0.95, 0.88, smoothstep(uTaiFill.y * 0.8, uTaiFill.y * 1.3, hh - abs(taiE.z)) * step(uTaiFill.z, hh));
#endif
}
#endif
`;
var LOD_SIZE = { frac: .14 };
function lodBySize(lod, length, far) {
	let detail = true;
	const update = lod.update;
	const farOf = (camera) => !detail ? 0 : camera.isPerspectiveCamera ? Math.min(far, length * camera.projectionMatrix.elements[5] / (2 * LOD_SIZE.frac)) : far;
	lod.userData.farOf = farOf;
	lod.update = function(camera) {
		const l = this.levels[1];
		if (l) l.distance = farOf(camera);
		update.call(this, camera);
	};
	return (on) => {
		detail = on;
		const l = lod.levels[1];
		if (l) l.distance = on ? far : 0;
	};
}

// ====================================================================================================
// 1. Fish list
// FILES: fish id → file name in fish/ (<file>.glb, <file>_lo.glb, <file>_head.webp, <file>_cover.webp).
// ====================================================================================================
var FILES = {
	aji: "aji",
	seabass: "suzuki",
	mebaru: "mebaru",
	kasago: "kasago",
	saba: "saba",
	tachiuo: "tachiuo",
	kamasu: "kamasu",
	sawara: "sawara",
	buri: "buri",
	hiramasa: "hiramasa",
	magochi: "magochi",
	kihada: "kihada",
	kurodai: "kurodai",
	madai: "madai",
	isaki: "isaki",
	katakuchi: "katakuchi",
	onagagure: "onagagure",
	isaki_young: "isaki_young",
	kuchibuto: "kuchibuto",
	shibudai: "shibudai",
	shiira: "shiira",
	bora: "bora",
	tatsunootoshigo: "tatsunootoshigo",
	hirame: "hirame",
	kinmedai: "kinmedai",
	sanma: "sanma",
	shimaaji: "shimaaji",
	nodoguro: "nodoguro",
	mahaze: "mahaze",
	kijihata: "kijihata",
	gamingchinanago: "gamingchinanago",
	nishikianago: "nishikianago",
	chinanago: "chinanago",
	plush_turq: "plush_turq",
	plush_tetra: "plush_tetra",
	plush_blue: "plush_blue",
	itoyori: "itoyori",
	ikanago: "ikanago",
	shirozake: "shirozake",
	sayori: "sayori",
	nenbutsu: "nenbutsu",
	kyusen: "kyusen",
	maiwashi: "maiwashi",
	royalgramma: "royalgramma",
	debasuzume: "debasuzume",
	amago: "amago",
	koi_showa: "koi_showa",
	kamatsuka: "kamatsuka",
	shimadojou: "shimadojou",
	oyanirami: "oyanirami",
	koi_kohaku: "koi_kohaku",
	nijimasu: "nijimasu",
	oikawa_male: "oikawa_male",
	oikawa_male2: "oikawa_male2",
	oikawa_female: "oikawa_female",
	ayu: "ayu",
	medaka: "medaka",
	motsugo: "motsugo",
	ginbuna: "ginbuna",
	yamame: "yamame",
	blackbass: "blackbass",
	oscar: "oscar",
	cardinal: "cardinal",
	neontetra: "neontetra",
	ramynose: "ramynose",
	pandacory: "pandacory",
	urumeiwashi: "urumeiwashi",
	kibinago: "kibinago",
	gonzui: "gonzui",
	kagokakidai: "kagokakidai",
	umazurahagi: "umazurahagi",
	kuromutsu: "kuromutsu",
	ishigakidai: "ishigakidai",
	ishidai: "ishidai",
	torafugu: "torafugu",
	suzumedai: "suzumedai",
	nishin: "nishin",
	kusafugu: "kusafugu",
	amadai: "amadai",
	suketoudara: "suketoudara",
	houbou: "houbou",
	kobudai: "kobudai",
	kuromaguro: "kuromaguro",
	shirogisu: "shirogisu",
	kawahagi: "kawahagi",
	kanpachi: "kanpachi",
	katsuo: "katsuo",
	mahata: "mahata",
	shishamo: "shishamo",
	hatahata: "hatahata",
	konoshiro: "konoshiro",
	makogarei: "makogarei",
	hokke: "hokke",
	azumanishiki: "azumanishiki",
	shubunkin: "shubunkin",
	herabuna: "herabuna",
	oranda: "oranda",
	bluegill: "bluegill",
	magoi: "magoi",
	kamuruchi: "kamuruchi",
	kawamutsu: "kawamutsu",
	youkihi: "youkihi",
	koi_ogon: "koi_ogon",
	penguintetra: "penguintetra",
	abeny: "abeny",
	electricyellow: "electricyellow",
	germanram: "germanram",
	clownloach: "clownloach",
	sterbai: "sterbai",
	sumatra: "sumatra",
	espei: "espei",
	zebradanio: "zebradanio",
	dwarfgourami: "dwarfgourami",
	piranha: "piranha",
	maanago: "maanago",
	ainame: "ainame",
	hatchet: "hatchet",
	pearlgourami: "pearlgourami",
	madara: "madara",
	asianarowana: "asianarowana",
	guppy: "guppy",
	neonrainbow: "neonrainbow",
	managatsuo: "managatsuo",
	budai: "budai",
	akahata: "akahata",
	kue: "kue",
	aigo: "aigo",
	shiroguchi: "shiroguchi",
	matoudai: "matoudai",
	akanehanagoi: "akanehanagoi",
	honsomewake: "honsomewake",
	somewake: "somewake",
	napoleon: "napoleon",
	hatatate: "hatatate",
	rurisuzume: "rurisuzume",
	nanyouhagi: "nanyouhagi",
	utsubo: "utsubo",
	tsubameuo: "tsubameuo",
	harisenbon: "harisenbon",
	fueyakko: "fueyakko",
	gar: "gar",
	kakurekumanomi: "kakurekumanomi",
	tatejima: "tatejima",
	kiirohagi: "kiirohagi",
	miyuki: "miyuki",
	ranchu: "ranchu",
	ryukin: "ryukin",
	nishikigoi: "nishikigoi",
	dojou: "dojou",
	comet: "comet",
	garra: "garra",
	donko: "donko",
	wakasagi: "wakasagi",
	iwana: "iwana",
	yoshinobori: "yoshinobori",
	wakin: "wakin",
	discus_turq: "discus_turq",
	discus_blue: "discus_blue",
	discus_red: "discus_red",
	apisto: "apisto",
	swordtail: "swordtail",
	silverarowana: "silverarowana",
	otocinclus: "otocinclus",
	cherrybarb: "cherrybarb",
	akahire: "akahire",
	blackmolly: "blackmolly",
	glowlight: "glowlight",
	platy: "platy",
	congotetra: "congotetra",
	ugui: "ugui",
	angelfish: "angelfish",
	baratanago: "baratanago",
	mandarin: "mandarin",
	yaritanago: "yaritanago",
	unagi: "unagi",
	mongara: "mongara",
	togecho: "togecho",
	minokasago: "minokasago",
	chibidai: "chibidai",
	glasscat: "glasscat",
	jinmengyo: "jinmengyo"
};

// ====================================================================================================
// 2. Per-fish mesh adjustments
// Small per-species fixes applied to the loaded mesh (tail base, fin folding, pectoral-fin base).
// ====================================================================================================
var TAIL_TAPER = {};
var STILL = new Set([]);
var FOLD_MAX = { "tachiuo": 1.52 };
var FIN_SUBDIV = { "tachiuo": 2 };
function addPectUV(geo) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!fin || !pos) return;
	const uv = new Float32Array(pos.count * 4);
	for (const side of [1, -1]) {
		const ids = [];
		for (let i = 0; i < pos.count; i++) if (partOf(fin, i) === 4 && Math.sign(pos.getZ(i)) === side) ids.push(i);
		if (ids.length < 3) continue;
		let xb = -Infinity;
		let xt = Infinity;
		for (const i of ids) {
			xb = Math.max(xb, pos.getX(i));
			xt = Math.min(xt, pos.getX(i));
		}
		const span = Math.max(1e-6, xb - xt);
		let yt = -Infinity;
		let yb = Infinity;
		for (const i of ids) if (pos.getX(i) > xb - span * .03) {
			yt = Math.max(yt, pos.getY(i));
			yb = Math.min(yb, pos.getY(i));
		}
		if (!(yt > yb)) for (const i of ids) yt = Math.max(yt, pos.getY(i)), yb = Math.min(yb, pos.getY(i));
		const h = Math.max(1e-6, yt - yb);
		for (const i of ids) {
			uv[i * 4] = (xb - pos.getX(i)) / span;
			uv[i * 4 + 1] = (yt - pos.getY(i)) / h;
			uv[i * 4 + 2] = h;
		}
	}
	geo.setAttribute("pectUV", new THREE.BufferAttribute(uv, 4));
}
function addPectFlat(geo) {
	const at = geo.getAttribute("pectUV");
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!at || at.itemSize < 4 || !fin || !pos) return;
	const NB = 8;
	for (const side of [1, -1]) {
		const ids = [];
		for (let i = 0; i < pos.count; i++) if (partOf(fin, i) === 4 && Math.sign(pos.getZ(i)) === side) ids.push(i);
		if (ids.length < 6) continue;
		const fit = [];
		for (let k = 0; k < NB; k++) {
			const c = (k + .5) / NB;
			let sw = 0, sy = 0, sz = 0, syy = 0, syz = 0;
			for (const i of ids) {
				const w = Math.max(0, 1 - Math.abs(THREE.MathUtils.clamp(at.getX(i), 0, 1) - c) * NB);
				if (w <= 0) continue;
				const y = pos.getY(i);
				const z = pos.getZ(i);
				sw += w;
				sy += w * y;
				sz += w * z;
				syy += w * y * y;
				syz += w * y * z;
			}
			const vy = syy * sw - sy * sy;
			if (sw < 1e-6 || vy <= 1e-12 * sw * sw) {
				fit.push({
					a: 0,
					b: 0,
					ok: false
				});
				continue;
			}
			const b = (syz * sw - sy * sz) / vy;
			fit.push({
				a: (sz - b * sy) / sw,
				b,
				ok: true
			});
		}
		for (const i of ids) {
			const t = THREE.MathUtils.clamp(at.getX(i), 0, 1) * NB - .5;
			const k0 = THREE.MathUtils.clamp(Math.floor(t), 0, 7);
			const k1 = Math.min(7, k0 + 1);
			const f = THREE.MathUtils.clamp(t - k0, 0, 1);
			const y = pos.getY(i);
			const z = pos.getZ(i);
			const d0 = fit[k0].ok ? z - (fit[k0].a + fit[k0].b * y) : 0;
			const d1 = fit[k1].ok ? z - (fit[k1].a + fit[k1].b * y) : d0;
			at.setW(i, d0 + (d1 - d0) * f);
		}
	}
	at.needsUpdate = true;
}
var PECT_BASE = {
	"mebaru": [[4.7, -.6], [4.6, -2.1]],
	"kasago": [[4.5, -.5], [5.2, -2.7]],
	"magochi": [[11.2, -.5], [12.5, -2.3]]
};
function hugPectBase(geo, base, length) {
	const pos = geo.getAttribute("position");
	const nor = geo.getAttribute("normal");
	const fin = geo.getAttribute("_fin");
	const piv = geo.getAttribute("_piv");
	const index = geo.getIndex();
	if (!pos || !nor || !fin || !piv || !index) return;
	const rings = new Map();
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const k = Math.round(pos.getX(i) / (5e-4 * length));
		let r = rings.get(k);
		if (!r) rings.set(k, r = []);
		r.push([pos.getY(i), Math.abs(pos.getZ(i))]);
	}
	const full = [...rings.keys()].sort((a, b) => a - b).filter((k) => rings.get(k).length >= 6);
	if (full.length < 2) return;
	for (const k of full) rings.get(k).sort((a, b) => a[0] - b[0]);
	const ringW = (k, y) => {
		const r = rings.get(k);
		if (y <= r[0][0] || y >= r[r.length - 1][0]) return 0;
		let j = 1;
		while (r[j][0] < y) j++;
		const [y0, w0] = r[j - 1];
		const [y1, w1] = r[j];
		return y1 - y0 < 1e-9 ? Math.max(w0, w1) : w0 + (w1 - w0) * (y - y0) / (y1 - y0);
	};
	const bodyW = (x, y) => {
		const kx = x / (5e-4 * length);
		let b = full.findIndex((k) => k >= kx);
		if (b < 0) b = full.length - 1;
		const a = Math.max(0, b - 1);
		if (a === b) return ringW(full[a], y);
		const t = THREE.MathUtils.clamp((kx - full[a]) / (full[b] - full[a]), 0, 1);
		return ringW(full[a], y) * (1 - t) + ringW(full[b], y) * t;
	};
	const [ax, ay] = [base[0][0] / 100, base[0][1] / 100];
	const [bx, by] = [base[1][0] / 100, base[1][1] / 100];
	const bl2 = (bx - ax) ** 2 + (by - ay) ** 2;
	const D = .14 * length;
	const moved = new Set();
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 4) continue;
		const x = pos.getX(i);
		const y = pos.getY(i);
		const z = pos.getZ(i);
		const wBase = Math.abs(piv.getY(i));
		if (!(wBase > 0)) continue;
		const t = THREE.MathUtils.clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / bl2, 0, 1);
		const rx = ax + (bx - ax) * t;
		const ry = ay + (by - ay) * t;
		const wRoot = bodyW(rx, ry);
		if (!(wRoot > 0)) continue;
		const f = THREE.MathUtils.smoothstep(Math.hypot(x - rx, y - ry), 0, D);
		const surf = bodyW(x, y);
		const dz = Math.max(surf, wRoot + (wBase - wRoot) * f) - Math.max(surf, wBase);
		if (Math.abs(dz) < 1e-7) continue;
		pos.setZ(i, z + Math.sign(z) * dz);
		moved.add(i);
	}
	if (!moved.size) return;
	pos.needsUpdate = true;
	const acc = new Map();
	const pa = new THREE.Vector3();
	const pb = new THREE.Vector3();
	const pc = new THREE.Vector3();
	for (let f = 0; f < index.count; f += 3) {
		const ia = index.getX(f);
		const ib = index.getX(f + 1);
		const ic = index.getX(f + 2);
		if (!moved.has(ia) && !moved.has(ib) && !moved.has(ic)) continue;
		pa.fromBufferAttribute(pos, ia);
		pb.fromBufferAttribute(pos, ib).sub(pa);
		pc.fromBufferAttribute(pos, ic).sub(pa);
		const n = pb.cross(pc);
		for (const i of [
			ia,
			ib,
			ic
		]) {
			if (!moved.has(i)) continue;
			let s = acc.get(i);
			if (!s) acc.set(i, s = new THREE.Vector3());
			if (n.x * nor.getX(i) + n.y * nor.getY(i) + n.z * nor.getZ(i) < 0) s.sub(n);
			else s.add(n);
		}
	}
	for (const [i, s] of acc) {
		if (s.lengthSq() < 1e-20) continue;
		s.normalize();
		nor.setXYZ(i, s.x, s.y, s.z);
	}
	nor.needsUpdate = true;
}
function subdivideFin(geo, part, passes) {
	for (let pass = 0; pass < passes; pass++) {
		const index = geo.getIndex();
		const fin = geo.getAttribute("_fin");
		if (!index || !fin) return;
		const names = Object.keys(geo.attributes);
		const src = names.map((n) => geo.getAttribute(n));
		const get = (a, i, k) => k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
		const n0 = fin.count;
		const isFin = (i) => partOf(fin, i) === part;
		const extra = src.map(() => []);
		const mids = new Map();
		const mid = (a, b) => {
			if (!isFin(a) || !isFin(b)) return -1;
			const key = a < b ? `${a}_${b}` : `${b}_${a}`;
			let m = mids.get(key);
			if (m === void 0) {
				m = n0 + mids.size;
				mids.set(key, m);
				src.forEach((at, j) => {
					for (let k = 0; k < at.itemSize; k++) extra[j].push((get(at, a, k) + get(at, b, k)) / 2);
				});
			}
			return m;
		};
		const groups = geo.groups.length ? geo.groups.map((g) => ({ ...g })) : [{
			start: 0,
			count: index.count,
			materialIndex: 0
		}];
		const out = [];
		const newGroups = [];
		for (const g of groups) {
			const start = out.length;
			for (let t = g.start; t < g.start + g.count; t += 3) {
				const v = [
					index.getX(t),
					index.getX(t + 1),
					index.getX(t + 2)
				];
				const m = [
					mid(v[0], v[1]),
					mid(v[1], v[2]),
					mid(v[2], v[0])
				];
				const k = m.filter((x) => x >= 0).length;
				if (k === 3) out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
				else if (k === 1) {
					const e = m.findIndex((x) => x >= 0);
					const a = v[e];
					const b = v[(e + 1) % 3];
					const c = v[(e + 2) % 3];
					out.push(a, m[e], c, m[e], b, c);
				} else out.push(v[0], v[1], v[2]);
			}
			newGroups.push({
				start,
				count: out.length - start,
				materialIndex: g.materialIndex
			});
		}
		if (!mids.size) return;
		const total = n0 + mids.size;
		names.forEach((n, j) => {
			const at = src[j];
			const arr = new Float32Array(total * at.itemSize);
			for (let i = 0; i < n0; i++) for (let k = 0; k < at.itemSize; k++) arr[i * at.itemSize + k] = get(at, i, k);
			arr.set(extra[j], n0 * at.itemSize);
			geo.setAttribute(n, new THREE.BufferAttribute(arr, at.itemSize));
		});
		geo.setIndex(new THREE.BufferAttribute(total > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
		const hadGroups = geo.groups.length > 0;
		geo.clearGroups();
		if (hadGroups) for (const g of newGroups) geo.addGroup(g.start, g.count, g.materialIndex);
		geo.computeBoundingSphere();
	}
}

// ====================================================================================================
// 3. Shaders
// A glb holds the mesh, its texture and per-vertex data (_fin: which fin a vertex belongs to). Nothing moves in the file
// itself: SWIM_HEAD / SWIM_BODY (the vertex shader) bend the body, wave the fins and open the mouth and gill covers every
// frame from the values FishActor sets. The *_FRAG strings are the fragment shaders.
// ====================================================================================================
var GILL_EDGE_N = 40;
var GILL_HINGE_N = 40;
var MOUTH_N = 8;
var UPPER_N = 20;
var FIN_CALM = { value: 1 };
var LEG = {
	hip: [
		.08,
		.38,
		.62
	],
	knee: [
		-.96,
		-1.36,
		-1.38
	],
	foldHip: [
		-1.92,
		-1.68,
		-1.74
	],
	foldKnee: [
		-.52,
		-.45,
		-.3
	],
	foldYaw: [
		-.15,
		-.3,
		-.3
	],
	out: .35,
	duty: .75,
	swing: .3,
	liftKnee: .3,
	liftOut: .04
};
var glf = (v) => Number.isInteger(v) ? v.toFixed(1) : String(v);
var glv3 = (a) => `vec3(${a.map(glf).join(", ")})`;
var SWIM_HEAD = `
uniform float uTime, uSnout, uLen, uLam, uBreath, uSwimAmp, uPectRest, uLookAt, uGill, uMouth, uFloor;
uniform vec2 uEyeBulge;
uniform float uEyeTurn;
uniform vec3 uEyeSlide;
uniform float uGillRimSide;
uniform float uFoldFull;
uniform vec4 uMouthShape, uMouthUpper;
uniform vec4 uMouthUpper2;
uniform float uMouthClose;
attribute vec2 jaw;
#ifdef HUMAN_FACE
attribute vec3 _exa, _exb, _exc, _exd, _exe, _exf;
uniform vec4 uExpr;
uniform vec4 uExpr2;
#endif
varying vec3 vModel;
varying float vNz;
varying float vBlindView;
varying float vPart;
varying float vRim;
varying float vEyeBack;
uniform vec3 uEnv;
uniform vec4 uFin, uFinMove, uFinMove2;
uniform vec4 uFinGain;
uniform float uFinCalm;
uniform vec4 uEyeAim, uPect2, uRibbon, uPectNew, uPectNew2, uPectNew3, uPectNew4, uPectNew5, uPectNew6;
uniform vec2 uBend2;
uniform vec4 uBend3;
uniform vec4 uLeg;
const vec3 LEG_HIP = ${glv3(LEG.hip)}, LEG_KNEE = ${glv3(LEG.knee)};
const vec3 LEG_FOLD_HIP = ${glv3(LEG.foldHip)}, LEG_FOLD_KNEE = ${glv3(LEG.foldKnee)}, LEG_FOLD_YAW = ${glv3(LEG.foldYaw)};
const float LEG_OUT = ${glf(LEG.out)};
const float PECT_WING_SRC = -0.471;
const vec3 PECT_WING = vec3(-1.60, 0.0, 0.0);
const float PECT_WING_DROOP = 0.0;
uniform vec4 uRodS;
uniform vec3 uRodK[3];
uniform vec3 uRodO[3];
uniform vec4 uRodQ[3];
uniform vec4 uTwist;
#ifndef FISH_INSTANCED
uniform float uPathOn;
uniform sampler2D uPathTex;
#endif
uniform vec4 uRay;
uniform float uRayEnd;
attribute vec4 pectUV;
uniform float uEyeMix;
uniform vec2 uBreathe;
#ifdef FISH_INSTANCED
attribute vec4 iSwim, iNeck, iFlut;
attribute vec3 iMisc;
vec4 uSwim, uNeck, uFlut;
float uHead, uPower;
#else
uniform vec4 uSwim, uNeck, uFlut;
uniform float uHead, uPower;
#endif
attribute vec3 _fin;
attribute vec3 _piv;
attribute vec3 flutter;
attribute float finH;
float fishH(float s, float cyc, float amp) {
  float A0 = uEnv.x * uHead + uEnv.y * s + uEnv.z * s * s;
  float A1 = (uEnv.x + uEnv.y + uEnv.z) * (0.25 + 0.75 * pow(max(s, 0.0), 1.6));
  float A = mix(A0, A1, clamp(uPower, 0.0, 1.0));
  return uLen * amp * A * sin(6.2831853 * (s / uLam - cyc));
}
float lieH(float s, float cyc, float amp) {
  float h = fishH(s, cyc, amp);
  if (uFloor == 0.0) return h;
  float k = sign(uFloor), e = 0.004 * uLen;
  float up = 0.5 * (h * k + sqrt(h * h + e * e)) - 0.5 * e;
  return mix(h, k * up, abs(uFloor));
}
mat3 rotAxis(vec3 a, float t) {
  float c = cos(t), s = sin(t), k = 1.0 - c;
  return mat3(c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s,
              a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s,
              a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k);
}
float neckInt(float s, float a, float b) {
  if (s <= a) return 0.0;
  float w = b - a;
  if (s >= b) return 0.5 * w + (s - b);
  float u = (s - a) / w;
  return w * (u * u * u - 0.5 * u * u * u * u);
}
float fishHash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float whimValue(float id, float seg) {
  if (fishHash(seg * 3.7 + id * 11.0) < 0.45) return 0.0;
  return mix(-0.6, 1.0, fishHash(seg * 1.3 + id * 23.0 + 5.0));
}
float finWhim(float id, float t) {
  float T = 1.4 + 2.6 * fishHash(id * 17.0 + 0.3);
  float k = t / T + fishHash(id * 5.0 + 1.7) * 9.0;
  float seg = floor(k);
  float move = mix(0.12, 0.3, fishHash(id + seg * 0.37));
  return mix(whimValue(id, seg - 1.0), whimValue(id, seg), smoothstep(0.0, move, fract(k)));
}
vec2 eyeJump(float id, float T) {
  float k = uTime / T + fishHash(id + 1.0) * 7.0, seg = floor(k);
  vec2 g0 = vec2(fishHash(seg * 1.7 + id), fishHash(seg * 2.3 + id + 11.0));
  vec2 g1 = vec2(fishHash(seg * 1.7 - 1.7 + id), fishHash(seg * 2.3 - 2.3 + id + 11.0));
  return mix(g1, g0, smoothstep(0.0, 0.08 / T, fract(k))) - 0.5;
}
vec2 eyeGaze(float id) {
  vec2 g = eyeJump(id, 0.35 + 0.85 * fishHash(id));
  g += 0.3 * eyeJump(id + 5.3, 0.2 + 0.3 * fishHash(id + 2.0));
  g += 0.06 * vec2(sin(uTime * 1.7 + id * 5.0), sin(uTime * 2.3 + id * 3.0));
  return g;
}
`;
var SWIM_BODY = `
#ifdef FISH_INSTANCED
uSwim = iSwim; uNeck = iNeck; uFlut = iFlut; uHead = iMisc.x; uPower = iMisc.y;
#endif
vec4 sw = uSwim, fs4 = uFin;
float seed = uSnout * 17.0;
float cyc = sw.x, amp = sw.y * uSwimAmp, bend = sw.z;
vec3 fishP = position;
#ifdef HUMAN_FACE
vec3 exd = _exa * uExpr.x + _exb * uExpr.y + _exc * uExpr.z + _exd * uExpr.w + _exe * uExpr2.x + _exf * uExpr2.y;
fishP += vec3(exd.x, exd.z, -exd.y);
#endif
vec3 objectNormal = normal;
float part = floor(_fin.x + 0.5);
float fw = _fin.y;
vModel = position;
vNz = normal.z;
vBlindView = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).z;
vPart = part;
vRim = part > 6.5 && part < 11.5 ? _fin.z : 0.0;
vEyeBack = part == 6.0 ? _fin.z : 0.0;
vec3 piv = vec3(_piv.x, _piv.z, -_piv.y);
bool hasPiv = dot(_piv, _piv) > 1e-10;
mat3 R = mat3(1.0);
if (part == 4.0 && uLeg.w + uLeg.z > 0.0) {
  float sd = sign(piv.z);
  vec2 c = piv.xy;
  vec2 r = fishP.xy - c;
  float da = PECT_WING.x - PECT_WING_SRC, fc = cos(da), fs = sin(da);
  fishP.xy = c + vec2(r.x * fc - r.y * fs, r.x * fs + r.y * fc);
  objectNormal.xy = vec2(objectNormal.x * fc - objectNormal.y * fs, objectNormal.x * fs + objectNormal.y * fc);
  float zc = piv.z;
  float qy = fishP.y - c.y;
  float wa = sd * (1.5707963 + PECT_WING_DROOP), wc = cos(wa), ws = sin(wa);
  fishP.yz = vec2(c.y + qy * wc, zc + qy * ws);
  objectNormal.yz = vec2(objectNormal.y * wc - objectNormal.z * ws, objectNormal.y * ws + objectNormal.z * wc);
} else if (part == 4.0 && uPectNew.x > 0.0) {
  float sd = sign(piv.z);
  bool shp = uPectNew6.w > 0.5;
  float pu = clamp(pectUV.x, 0.0, 1.0), pv = clamp(pectUV.y, 0.0, 1.0), ph = pectUV.z;
  if (shp) {
    float pr = pectUV.y;
    pv = pr < 0.0 ? -0.3 * (1.0 - exp(pr / 0.3)) : (pr > 1.0 ? 1.0 + 0.3 * (1.0 - exp((1.0 - pr) / 0.3)) : pr);
  }
  float psi = 6.2831853 * (fs4.x + (sd > 0.0 ? 0.0 : uPect2.z) - uPectNew2.y * pv - uPectNew2.z * mix(pu, pu * pu, uPectNew6.x) - uPectNew3.x * sin(3.1415927 * pv));
  float pa = 0.5 - 0.5 * cos(psi - uPect2.w * sin(psi));
  float pdn = 0.5 - 0.5 * cos(psi - 0.55 - uPect2.w * sin(psi - 0.55));
  float pk = fs4.y / 0.3 * (1.0 - uPectNew2.w * pv);
  float phz = mix(0.2, 0.5, fishHash(sd * 3.1 + uFlut.w * 7.0));
  float open = uPectRest + sw.w + uFinMove2.y + (sd > 0.0 ? uPect2.x : uPect2.y);
  open += uFinCalm * uFinMove2.x * 0.36 * sin(6.2831853 * (phz * uFinMove.x + (sd > 0.0 ? 0.2 : 0.7)));
  open -= uFinCalm * uFinMove2.z * 0.45 * finWhim((sd > 0.0 ? 0.13 : 0.57) + uFlut.w * 3.1, uFinMove.x);
  float wide = sd > 0.0 ? uPectNew4.x : uPectNew4.y;
  float abd0 = max(0.0, uPectNew.x * open + uPectNew.y * pk * pa + wide * (0.9 + 0.35 * pa));
  abd0 += uPectNew3.y * (0.35 + 0.65 * pu) * sin(6.2831853 * fs4.x - pv * 4.62 - pu * 1.2);
  float abd = shp ? (abd0 >= 0.15 ? abd0 : (abd0 <= -0.15 ? 0.0 : (abd0 + 0.15) * (abd0 + 0.15) / 0.6)) : max(0.0, abd0) * fw;
  float dep = uPectNew.z * pk * pdn * (shp ? 1.0 : fw);
  float fea = uPectNew.w * pk * max(0.0, sin(psi)) * pa * pu;
  float rl = sd > 0.0 ? uPectNew3.z : uPectNew3.w;
  fea += (min(rl, 1.0) + max(0.0, rl - 1.0) * mix(0.6, 1.15, pv) * pu) * smoothstep(0.12, 0.8, abd0) * smoothstep(0.0, shp ? 0.5 : 0.3, pu);
  vec3 q = fishP - piv;
  if (uPectNew4.z > 0.0) q.z -= uPectNew4.z * smoothstep(0.05, 0.5, abd0) * smoothstep(0.0, 0.3, pu) * pectUV.w;
  vec3 qb = shp ? vec3(0.0, q.y, 0.0) : vec3(0.0);
  float y0 = q.y + (shp ? pectUV.y : pv) * ph;
  if (uPectNew5.z > 0.0) {
    float fe = clamp(uPectNew5.x * (1.0 - uPectNew5.y * (1.0 - pa)), 0.0, 1.0);
    q.y += uPectNew5.z * (1.0 - fe) * pu * pv * ph;
  }
  q.y -= uPectNew2.x * pk * pa * pu * pv * ph;
  mat3 Rfe = rotAxis(vec3(1.0, 0.0, 0.0), sd * fea);
  vec3 qa = vec3(q.x, y0, q.z);
  q = qa + Rfe * (q - qa);
  mat3 Rdn = rotAxis(vec3(0.0, 0.0, 1.0), dep);
  vec3 pax = uPectNew6.w > 0.5 ? normalize(vec3(uPectNew6.y, 1.0, sd * uPectNew6.z)) : normalize(vec3(0.2, 1.0, 0.0));
  mat3 Rab = rotAxis(pax, sd * abd);
  mat3 Rall = Rab * Rdn;
  fishP = piv + qb + Rall * (q - qb);
  objectNormal = Rall * (Rfe * objectNormal);
  if (uPectNew5.w > 0.5) {
    float dz = sd * (fishP.z - position.z), kz = max(0.06 * ph, 1e-5);
    if (dz < 0.0) fishP.z = position.z + sd * kz * (exp(dz / kz) - 1.0);
  }
} else if (part == 4.0) {
  float sd = sign(piv.z);
  float psi = 6.2831853 * (fs4.x + (sd > 0.0 ? 0.0 : uPect2.z)) - fw * 0.9 - 1.5707963;
  float ang = uPectRest + sw.w + fs4.y * (0.5 + 0.5 * sin(psi - uPect2.w * sin(psi)));
  ang += sd > 0.0 ? uPect2.x : uPect2.y;
  float phz = mix(0.2, 0.5, fishHash(sd * 3.1 + uFlut.w * 7.0));
  ang += uFinMove2.y + uFinCalm * uFinMove2.x * 0.36 * sin(6.2831853 * (phz * uFinMove.x + (sd > 0.0 ? 0.2 : 0.7)));
  ang -= uFinCalm * uFinMove2.z * 0.45 * finWhim((sd > 0.0 ? 0.13 : 0.57) + uFlut.w * 3.1, uFinMove.x);
  ang = max(ang, 0.0);
  R = rotAxis(normalize(vec3(0.2, 1.0, 0.0)), sd * fw * ang);
} else if (part == 5.0) {
  float sd = sign(piv.z);
  float ang = mix(-0.12, 0.55, fs4.w) + 0.04 * sin(4.4 * uTime + seed);
  R = rotAxis(vec3(1.0, 0.0, 0.0), -sd * fw * ang);
} else if ((part == 1.0 || part == 2.0) && hasPiv) {
  R = rotAxis(vec3(0.0, 0.0, 1.0), _fin.z * (1.0 - fs4.z));
} else if (part == 3.0 && hasPiv) {
  R = rotAxis(vec3(0.0, 0.0, 1.0), _fin.z * 0.22 * (1.0 - clamp(amp * 1.5, 0.0, 1.0)));
} else if (part == 6.0 && hasPiv) {
#ifdef HUMAN_FACE
  vec2 hg = eyeGaze(seed * 7.13 + uExpr2.z);
  float hside = hg.x * 0.55, hup = hg.y * 0.28, hlw = 0.0;
  if (uLookAt > 0.0) {
    vec3 d = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - piv;
    hlw = uLookAt * smoothstep(-0.1, 0.45, d.x / max(length(d), 1e-4));
    hside = mix(hside, clamp(atan(d.z, d.x), -0.6, 0.6) + hg.x * 0.1, hlw);
    hup = mix(hup, clamp(atan(d.y, length(d.xz)), -0.35, 0.35) + hg.y * 0.05, hlw);
  }
  hside += clamp((bend + uBend3.x) * uLen, -1.0, 1.0) * 0.35 * (1.0 - hlw);
  R = rotAxis(vec3(0.0, 1.0, 0.0), -hside * uEyeTurn) * rotAxis(vec3(0.0, 0.0, 1.0), hup * uEyeTurn);
#else
  float sd = sign(piv.z);
  vec2 g = eyeGaze(seed * 7.13 + (sd > 0.0 ? 0.0 : 3.7)) * (1.0 - uEyeMix);
  vec2 aim = sd > 0.0 ? uEyeAim.xy : uEyeAim.zw;
  float fwd = g.x * 0.9 + aim.x, up = g.y * 0.5 + aim.y, lw = 0.0;
  if (uLookAt > 0.0) {
    vec3 d = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - piv;
    float side = d.z * sd, hz = length(vec2(d.x, side));
    lw = uLookAt * smoothstep(0.0, 0.35, side / max(length(d), 1e-4));
    fwd = mix(fwd, clamp(atan(d.x, side), -0.65, 0.65) + g.x * 0.2, lw);
    up = mix(up, clamp(atan(d.y, hz), -0.45, 0.45) + g.y * 0.1, lw);
  }
  float yaw = (sd * fwd + clamp((bend + uBend3.x) * uLen, -1.0, 1.0) * 0.3 * (1.0 - lw) * (1.0 - uEyeMix)) * uEyeTurn;
  R = rotAxis(vec3(0.0, 1.0, 0.0), yaw) * rotAxis(vec3(1.0, 0.0, 0.0), -sd * up * uEyeTurn);
  if (uEyeSlide.x > 0.0) {
#ifdef USE_MAP
    vec2 sp = (fishP - piv).xy / uEyeSlide.x;
    float rr = dot(sp, sp);
    if (rr < 1.0) {
      vec3 m = vec3(sp, sd * sqrt(1.0 - rr));
      vec3 m2 = transpose(R) * m;
      float w = 1.0 - smoothstep(0.3, 0.46, acos(clamp(m.z * sd, -1.0, 1.0)) / 3.1415927);
      vMapUv += w * vec2(-0.5 * (m2.x - m.x) * uEyeSlide.y, -0.5 * (m2.y - m.y) * uEyeSlide.z);
    }
#endif
    if (uEyeSlide.y <= 0.0) {
      vec2 sq = (position - piv).xy / uEyeSlide.x;
      float qq = dot(sq, sq);
      if (qq < 1.0) {
        vec3 q = vec3(sq, sd * sqrt(1.0 - qq));
        vec3 q2 = transpose(R) * q;
        float wq = 1.0 - smoothstep(0.3, 0.46, acos(clamp(q.z * sd, -1.0, 1.0)) / 3.1415927);
        vModel.xy += wq * (q2.xy - q.xy) * uEyeSlide.x;
        vec2 np2 = sq + wq * (q2.xy - q.xy);
        float ln2 = length(np2);
        float lim2 = max(sqrt(qq), 0.85);
        if (ln2 > lim2) vModel.xy -= np2 * (1.0 - lim2 / ln2) * uEyeSlide.x;
      }
    }
    R = mat3(1.0);
  }
#endif
} else if (part == 7.0) {
  float sd = sign(fishP.z);
  if (uGillRimSide > 0.5 && _fin.z > 0.5) objectNormal = vec3(0.0, 0.0, sd);
  fishP.z += sd * fw * sin(uGill);
  fishP.x += fw * (1.0 - cos(uGill));
  float ga = sd * uGill * clamp(fw / (0.05 * uLen), 0.0, 1.0);
  float gc = cos(ga), gs = sin(ga);
  objectNormal = vec3(objectNormal.x * gc + objectNormal.z * gs, objectNormal.y, -objectNormal.x * gs + objectNormal.z * gc);
}
if (part == 6.0 && hasPiv) fishP = piv + (fishP - piv) * uEyeBulge.x + vec3(0.0, 0.0, sign(piv.z) * uEyeBulge.y);
if (part >= 1.0 && part <= 6.0) { fishP = piv + R * (fishP - piv); objectNormal = R * objectNormal; }
if (part == 12.0 && hasPiv) {
  float li = _fin.y, ls = clamp(_fin.z, 0.0, 1.0), sd = sign(piv.z);
  float st = uLeg.w, fo = uLeg.z;
  float hip = (li < 0.5 ? LEG_HIP.x : (li < 1.5 ? LEG_HIP.y : LEG_HIP.z)) * st + (li < 0.5 ? LEG_FOLD_HIP.x : (li < 1.5 ? LEG_FOLD_HIP.y : LEG_FOLD_HIP.z)) * fo;
  float knee = (li < 0.5 ? LEG_KNEE.x : (li < 1.5 ? LEG_KNEE.y : LEG_KNEE.z)) * st + (li < 0.5 ? LEG_FOLD_KNEE.x : (li < 1.5 ? LEG_FOLD_KNEE.y : LEG_FOLD_KNEE.z)) * fo;
  float lout = LEG_OUT * st;
  float yaw = sd * (li < 0.5 ? LEG_FOLD_YAW.x : (li < 1.5 ? LEG_FOLD_YAW.y : LEG_FOLD_YAW.z)) * fo;
  float W = clamp(uLeg.y, 0.0, 1.0);
  if (W > 0.0) {
    float p = fract(uLeg.x - 0.2 * li + (sd > 0.0 ? 0.0 : 0.5));
    const float DUTY = ${glf(LEG.duty)};
    float A = ${glf(LEG.swing)} * W, lift = 0.0;
    if (p < DUTY) hip += A * (1.0 - 2.0 * p / DUTY);
    else {
      float u = (p - DUTY) / (1.0 - DUTY);
      hip += A * (-1.0 + 2.0 * u * u * (3.0 - 2.0 * u));
      lift = sin(3.1415927 * u);
    }
    lout += ${glf(LEG.liftOut)} * W * lift;
    knee -= ${glf(LEG.liftKnee)} * W * lift;
  }
  vec3 d = fishP - piv;
  vec3 n = objectNormal;
  float kb = smoothstep(0.3, 0.55, ls);
  if (kb > 0.0) {
    float ka = knee * kb, kc = cos(ka), ks = sin(ka);
    vec3 kp = d * (0.42 / max(ls, 0.42));
    vec3 e = d - kp;
    d = kp + vec3(e.x * kc - e.y * ks, e.x * ks + e.y * kc, e.z);
    n.xy = vec2(n.x * kc - n.y * ks, n.x * ks + n.y * kc);
  }
  float a = hip;
  float ac = cos(a), as_ = sin(a);
  float oa = -sd * lout, oc = cos(oa), os = sin(oa);
  d.xy = vec2(d.x * ac - d.y * as_, d.x * as_ + d.y * ac);
  d.yz = vec2(d.y * oc - d.z * os, d.y * os + d.z * oc);
  float yc = cos(yaw), ys = sin(yaw);
  d.xz = vec2(d.x * yc + d.z * ys, -d.x * ys + d.z * yc);
  fishP = piv + d;
  n.xy = vec2(n.x * ac - n.y * as_, n.x * as_ + n.y * ac);
  n.yz = vec2(n.y * oc - n.z * os, n.y * os + n.z * oc);
  n.xz = vec2(n.x * yc + n.z * ys, -n.x * ys + n.z * yc);
  objectNormal = n;
}
if (finH != 0.0 && part != 4.0 && flutter.z >= 0.0) {
  float mid = flutter.z;
  float mhz = mix(0.35, 0.8, fishHash(mid * 5.0 + uFlut.w * 11.0));
  float mph = 6.2831853 * (mhz * uFinMove.x + fishHash(mid * 3.0 + uFlut.w * 5.0));
  float side = finH > 0.0 ? 1.0 : -1.0;
  float mg = finH > 0.0 ? uFinGain.x : uFinGain.y;
  float tilt = side * (mg * uFinMove.y * (sin(mph) + 0.5 * sin(2.3 * mph + 1.1)) + uFinMove.w);
  float fhz = mix(0.2, 0.6, fishHash(mid * 9.0 + uFlut.w * 13.0));
  float fph = 6.2831853 * (fhz * uFinMove.x + fishHash(mid * 4.0 + uFlut.w * 3.0));
  float calm = finH > 0.0 ? 1.0 : uFinCalm;
  float fold = uFinMove.z + calm * mg * uFinMove2.x * (0.7 * sin(fph) + 0.3 * sin(2.6 * fph + 0.8));
  fold += calm * mg * uFinMove2.z * finWhim(mid + uFlut.w * 3.1, uFinMove.x);
  fold = clamp(fold, 0.0, 1.0);
  fold = fold * uFinMove2.w + (uFoldFull > 0.5 ? max(0.0, 1.52 - uFinMove2.w) * pow(fold, 6.0) : 0.0);
  float h = abs(finH);
  vec3 base = vec3(fishP.x, fishP.y - finH, fishP.z);
  vec2 ray = vec2(-h * sin(fold), finH * cos(fold));
  fishP = base + vec3(ray.x, ray.y * cos(tilt), ray.y * sin(tilt));
  float tc = cos(tilt), ts = sin(tilt);
  objectNormal = vec3(objectNormal.x, objectNormal.y * tc - objectNormal.z * ts, objectNormal.y * ts + objectNormal.z * tc);
}
if (flutter.x > 0.0 && (uFlut.y > 0.0 || uFlut.z > 0.0)) {
  float fsF = (uSnout - fishP.x) / uLen;
  float arg = 6.2831853 * (2.5 * uFlut.x - fsF * 2.5 - fishP.y / uLen * 1.5);
  float fa = uLen * uFlut.y * pow(flutter.x, 1.5) * (part == 4.0 ? 0.1 : 1.0);
  float fz = fa * (sin(arg) + 0.35 * sin(1.7 * arg + 1.3));
  float dz = fa * (cos(arg) + 0.6 * cos(1.7 * arg + 1.3)) * 6.2831853 * 2.5 / uLen;
  float fid = part == 4.0 ? (piv.z > 0.0 ? 0.31 : 0.77) : flutter.z;
  if (fid >= 0.0 && uFlut.z > 0.0) {
    float hz = mix(1.1, 2.3, fishHash(fid * 13.0 + uFlut.w * 31.0));
    float ph = 6.2831853 * (hz * uFlut.x + fishHash(fid * 7.0 + uFlut.w * 17.0 + 3.0) - flutter.y * 0.8 - flutter.x * 0.3);
    float W = flutter.x * (0.35 + 0.65 * flutter.y);
    float fl = uLen * uFlut.z * W * W * (part == 4.0 ? 0.6 : part == 1.0 ? uFinGain.z : part == 2.0 || part == 5.0 ? uFinGain.w : 1.0);
    fz += fl * (sin(ph) + 0.45 * sin(1.73 * ph + 2.1 + 6.2831853 * 0.37 * uFlut.x));
  }
  if (part == 4.0) fishP += objectNormal * fz;
  else {
    fishP.z += fz;
    objectNormal = normalize(vec3(objectNormal.x - dz * objectNormal.z, objectNormal.y, objectNormal.z));
  }
}
if (uRibbon.x != 0.0 && part == 1.0 && finH > 0.0 && flutter.z >= 0.0) {
  float ry = flutter.y;
  float rth = 6.2831853 * (uRibbon.y - uRibbon.z * ry);
  float ra = uLen * uRibbon.x * pow(clamp(flutter.x, 0.0, 1.0), 1.2) * smoothstep(0.0, 0.08, ry) * (1.0 - 0.5 * smoothstep(0.7, 1.0, ry));
  fishP.z += ra * sin(rth);
  float rdz = ra * cos(rth) * 6.2831853 * uRibbon.z / (0.79 * uLen);
  objectNormal = normalize(vec3(objectNormal.x - rdz * objectNormal.z, objectNormal.y, objectNormal.z));
}
float jw = part == 8.0 || part == 11.0 ? 1.0 : part == 0.0 ? jaw.x : 0.0;
if (jw > 0.0) {
  float ja = (uMouthClose - min(uMouth, uMouthClose + 0.35)) * jw;
  if (ja != 0.0) {
    vec2 hp = fishP.xy - uMouthShape.xy;
    float jc = cos(ja), js = sin(ja);
    fishP.xy = uMouthShape.xy + vec2(hp.x * jc - hp.y * js, hp.x * js + hp.y * jc);
    objectNormal.xy = vec2(objectNormal.x * jc - objectNormal.y * js, objectNormal.x * js + objectNormal.y * jc);
  }
}
if (part == 9.0) {
  float uo = clamp(uMouth / uMouthUpper2.y, 0.0, 1.0);
  float ua = uMouthUpper2.x * uo * uo - uMouthUpper.z;
  fishP.xy += vec2(0.94, -0.34) * uMouthUpper2.w * uo * uo;
  vec2 hp = fishP.xy - uMouthUpper.xy;
  float uc = cos(ua), us = sin(ua);
  fishP.xy = uMouthUpper.xy + vec2(hp.x * uc - hp.y * us, hp.x * us + hp.y * uc);
  objectNormal.xy = vec2(objectNormal.x * uc - objectNormal.y * us, objectNormal.x * us + objectNormal.y * uc);
}
if (uBreathe.x != 0.0 && uMouthShape.x != 0.0) {
  float bs = (uSnout - position.x) / uLen;
  float bw = smoothstep(0.02, 0.11, bs) * (1.0 - smoothstep(0.16, 0.27, bs));
  float bl = smoothstep(uMouthShape.y + 0.05 * uLen, uMouthShape.y - 0.03 * uLen, position.y);
  float bb = uBreathe.x * uLen * bw;
  fishP.z += sign(position.z) * smoothstep(0.0, 0.004 * uLen, abs(position.z)) * bb * (0.45 + 0.55 * bl);
  fishP.y -= 0.7 * bb * bl;
}
float fs = (uSnout - fishP.x) / uLen;
if (uNeck.x != 0.0) {
  float psi = -uNeck.x * smoothstep(uNeck.y, uNeck.z, fs);
  float S = neckInt(fs, uNeck.y, uNeck.z);
  float nc = cos(psi), ns = sin(psi);
  fishP.x += uLen * 0.5 * uNeck.x * uNeck.x * S + fishP.z * ns;
  fishP.z = -uLen * uNeck.x * S + fishP.z * nc;
  objectNormal = vec3(objectNormal.x * nc + objectNormal.z * ns, objectNormal.y, -objectNormal.x * ns + objectNormal.z * nc);
}
float fd = (lieH(fs + 0.002, cyc, amp) - lieH(fs - 0.002, cyc, amp)) / 0.004 * (-1.0 / uLen);
float bx = (fs - 0.35) * uLen;
if (part > 9.5 && part < 11.5) {
  float bs = _fin.z;
  float bc = cyc - 0.3 * bs * bs;
  float f0 = max(fs, 0.0);
  float bh = lieH(f0, bc, amp) + (lieH(f0 + 0.004, bc, amp) - lieH(f0, bc, amp)) / 0.004 * (fs - f0);
  float bx0 = (f0 - 0.35) * uLen;
  fishP.z += bh + 0.5 * bend * bx0 * bx0 + bend * bx0 * (fs - f0) * uLen * (1.0 - 0.25 * bs * bs);
  float bd = smoothstep(0.0, 0.08, amp) * bs * bs;
  fishP.y += 0.04 * uLen * bd;
  fishP.x -= 0.03 * uLen * bd;
} else
fishP.z += lieH(fs, cyc, amp) + 0.5 * bend * bx * bx;
if (uRay.x != 0.0) {
  float ry = abs(position.y) / uRay.y;
  float rw = smoothstep(0.18, 1.0, ry) * min(ry, 1.3);
  float rk = 1.0 - smoothstep(uRayEnd - 0.1, uRayEnd, fs);
  float rth = 6.2831853 * (uRay.w - uRay.z * fs);
  float rz = uLen * uRay.x * rw * rk * sin(rth);
  fishP.z += rz;
  float e = 0.02;
  float ry2 = ry + e;
  float rw2 = smoothstep(0.18, 1.0, ry2) * min(ry2, 1.3);
  float dzdy = uLen * uRay.x * (rw2 - rw) / (e * uRay.y) * rk * sin(rth) * sign(position.y);
  float dzdx = uLen * uRay.x * rw * rk * cos(rth) * 6.2831853 * uRay.z / uLen;
  objectNormal = normalize(vec3(objectNormal.x - dzdx * objectNormal.z, objectNormal.y - dzdy * objectNormal.z, objectNormal.z));
}
if (uBend2.x != 0.0) {
  float tx = max(0.0, fs - uBend2.y) * uLen;
  fishP.z += 0.5 * uBend2.x * tx * tx;
}
if (part == 3.0 && uBreathe.y != 0.0) {
  float tw = clamp(flutter.x, 0.0, 1.0);
  fishP.z += uBreathe.y * uLen * amp * (uEnv.x + uEnv.y + uEnv.z) * tw * tw * cos(6.2831853 * (fs / uLam - cyc));
}
fd += bend * bx * (-1.0);
if (uBend2.x != 0.0) fd -= uBend2.x * max(0.0, fs - uBend2.y) * uLen;
float sx = 0.35 * uLen;
fishP.z += 0.5 * uNeck.w * (bx * bx - sx * sx);
fd -= uNeck.w * bx;
objectNormal = normalize(vec3(objectNormal.x - fd * objectNormal.z, objectNormal.y, objectNormal.z));
if (uBend3 != vec4(0.0)) {
  float ds3 = (fs - 0.35) / 8.0;
  float th3 = 0.0;
  vec2 c3 = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    float t3 = clamp((0.35 + (float(i) + 0.5) * ds3 - 0.15) / 0.25, 0.0, 3.0);
    float k3 = t3 < 1.0 ? mix(uBend3.x, uBend3.y, t3) : t3 < 2.0 ? mix(uBend3.y, uBend3.z, t3 - 1.0) : mix(uBend3.z, uBend3.w, t3 - 2.0);
    float dth = k3 * ds3 * uLen;
    float thm = th3 + 0.5 * dth;
    c3 += vec2(-cos(thm), sin(thm)) * ds3 * uLen;
    th3 += dth;
  }
  float a3 = fishP.x - (uSnout - fs * uLen);
  float b3 = fishP.z;
  float cth = cos(th3), sth = sin(th3);
  fishP.x = uSnout - 0.35 * uLen + c3.x + a3 * cth + b3 * sth;
  fishP.z = c3.y - a3 * sth + b3 * cth;
  objectNormal = vec3(objectNormal.x * cth + objectNormal.z * sth, objectNormal.y, -objectNormal.x * sth + objectNormal.z * cth);
}
if (uRodS.x > 0.0 && fs < uRodS.x) {
  vec2 yz = fishP.yz;
  vec2 nyz = objectNormal.yz;
  if (uTwist.x != 0.0) {
    float tw = uTwist.x * (1.0 - smoothstep(uTwist.y, uTwist.z, fs));
    float tc = cos(tw), tsn = sin(tw);
    yz = vec2(yz.x * tc - yz.y * tsn, yz.x * tsn + yz.y * tc);
    nyz = vec2(nyz.x * tc - nyz.y * tsn, nyz.x * tsn + nyz.y * tc);
  }
  int j = fs >= uRodS.y ? 0 : fs >= uRodS.z ? 1 : fs >= uRodS.w ? 2 : 3;
  float sj = j == 0 ? uRodS.x : j == 1 ? uRodS.y : j == 2 ? uRodS.z : uRodS.w;
  float u = (sj - fs) * uLen;
  vec3 lp = vec3(u, yz);
  vec3 ln = vec3(objectNormal.x, nyz);
  vec3 K = j < 3 ? uRodK[j] : vec3(0.0);
  float k = length(K.yz);
  if (k * u > 1e-5) {
    vec2 dr = K.yz / k;
    float th = k * u;
    float ac = cos(th), asn = sin(th);
    float aa = dot(yz, dr), aq = -yz.x * dr.y + yz.y * dr.x;
    float a2 = (1.0 - ac) / k + aa * ac;
    lp = vec3(asn / k - aa * asn, a2 * dr.x - aq * dr.y, a2 * dr.y + aq * dr.x);
    float na = dot(nyz, dr), nq = -nyz.x * dr.y + nyz.y * dr.x;
    float na2 = objectNormal.x * asn + na * ac;
    ln = vec3(objectNormal.x * ac - na * asn, na2 * dr.x - nq * dr.y, na2 * dr.y + nq * dr.x);
  }
  if (j > 0) {
    vec4 q = uRodQ[j - 1];
    lp = lp + 2.0 * cross(q.xyz, cross(q.xyz, lp) + q.w * lp) + uRodO[j - 1];
    ln = ln + 2.0 * cross(q.xyz, cross(q.xyz, ln) + q.w * ln);
  }
  fishP = vec3(uSnout - uRodS.x * uLen, 0.0, 0.0) + lp;
  objectNormal = ln;
}
#ifndef FISH_INSTANCED
if (uPathOn > 0.5) {
  float ps = (uSnout - fishP.x) / uLen * 31.0;
  float pc = clamp(ps, 0.0, 30.999);
  int pi = int(floor(pc));
  float pt = pc - float(pi);
  vec3 P0 = texelFetch(uPathTex, ivec2(max(pi - 1, 0), 0), 0).xyz;
  vec3 P1 = texelFetch(uPathTex, ivec2(pi, 0), 0).xyz;
  vec3 P2 = texelFetch(uPathTex, ivec2(pi + 1, 0), 0).xyz;
  vec3 P3 = texelFetch(uPathTex, ivec2(min(pi + 2, 31), 0), 0).xyz;
  if (pi == 0) P0 = 2.0 * P1 - P2;
  if (pi + 2 > 31) P3 = 2.0 * P2 - P1;
  vec3 ca = -P0 + P2, cb = 2.0 * P0 - 5.0 * P1 + 4.0 * P2 - P3, cc = -P0 + 3.0 * P1 - 3.0 * P2 + P3;
  vec3 C = P1 + 0.5 * pt * (ca + pt * (cb + pt * cc));
  vec3 T = -normalize(ca + pt * (2.0 * cb + 3.0 * pt * cc));
  C += T * (pc - ps) * (uLen / 31.0);
  vec3 S0 = mix(texelFetch(uPathTex, ivec2(pi, 1), 0).xyz, texelFetch(uPathTex, ivec2(pi + 1, 1), 0).xyz, pt);
  vec3 Sd = normalize(S0 - T * dot(S0, T));
  vec3 U = cross(Sd, T);
  fishP = C + fishP.y * U + fishP.z * Sd;
  objectNormal = objectNormal.x * T + objectNormal.y * U + objectNormal.z * Sd;
}
#endif
`;
var FISH_LOOK = {
	day: {
		rough: .6,
		spec: 1,
		env: 0
	},
	night: {
		rough: .6,
		spec: 1,
		env: 0
	}
};
var lookU = {
	uRough: { value: FISH_LOOK.day.rough },
	uSpecK: { value: FISH_LOOK.day.spec },
	uEnvK: { value: FISH_LOOK.day.env },
	uMouthIn: { value: .4 },
	uAirLook: { value: new THREE.Vector3() }
};
var AIR_LOOK = {
	day: {
		max: .8,
		min: 0,
		k: .9
	},
	night: {
		max: .8,
		min: 0,
		k: .9
	}
};
var lookNight = false;
function setFishLook(night = lookNight) {
	lookNight = night;
	const l = night ? FISH_LOOK.night : FISH_LOOK.day;
	lookU.uRough.value = l.rough;
	lookU.uSpecK.value = l.spec;
	lookU.uEnvK.value = l.env;
	const a = night ? AIR_LOOK.night : AIR_LOOK.day;
	lookU.uAirLook.value.set(a.max, a.min, a.k);
}
setFishLook(false);
var legPartGeo = new WeakMap();
function hasLegPart(g) {
	if (!g) return false;
	let v = legPartGeo.get(g);
	if (v === void 0) {
		const fin = g.getAttribute("_fin");
		v = false;
		if (fin) {
			for (let i = 0; i < fin.count; i++) if (Math.floor(fin.getX(i) + .5) === 12) {
				v = true;
				break;
			}
		}
		legPartGeo.set(g, v);
	}
	return v;
}
function swimMaterial(a, instanced = false) {
	const { map, swim, gill, mouth, eye, photos, headMap } = a;
	const env = swim.env ?? [
		.02,
		-.08,
		.16
	];
	const u = {
		uTime: { value: 0 },
		uSnout: { value: swim.snout },
		uLen: { value: swim.length },
		uLam: { value: swim.lambda },
		uSwimAmp: { value: swim.amp },
		uEnv: { value: new THREE.Vector3(...env) },
		uBreath: { value: .004 * swim.length },
		uPectRest: { value: swim.pect_rest ?? 0 },
		uLookAt: { value: 0 },
		uAir: { value: 0 },
		uFloor: { value: 0 },
		uHead: { value: 1 },
		uPower: { value: 0 },
		uNeck: { value: new THREE.Vector4(0, .23, .43, 0) },
		uFlut: { value: new THREE.Vector4(0, 0, 0, 0) },
		uFinMove: { value: new THREE.Vector4(0, 0, 0, 0) },
		uFinMove2: { value: new THREE.Vector4(0, 0, 0, a.foldMax) },
		uFinGain: { value: new THREE.Vector4(1, 1, 1, 1) },
		uFinCalm: FIN_CALM,
		uEyeAim: { value: new THREE.Vector4(0, 0, 0, 0) },
		uEyeMix: { value: 0 },
		uPect2: { value: new THREE.Vector4(0, 0, 0, 0) },
		uBreathe: { value: new THREE.Vector2(0, 0) },
		uRibbon: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew2: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew3: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew4: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew5: { value: new THREE.Vector4(0, 0, 0, 0) },
		uPectNew6: { value: new THREE.Vector4(0, 0, 0, 0) },
		uBend2: { value: new THREE.Vector2(0, .55) },
		uBend3: { value: new THREE.Vector4(0, 0, 0, 0) },
		uLeg: { value: new THREE.Vector4(0, 0, hasLegPart(a.hi) ? 1 : 0, 0) },
		uGaming: { value: new THREE.Vector4(swim.gaming ? 1 : 0, 0, swim.length, 0) },
		uRodS: { value: new THREE.Vector4(0, 0, 0, 0) },
		uRodK: { value: [
			new THREE.Vector3(),
			new THREE.Vector3(),
			new THREE.Vector3()
		] },
		uRodO: { value: [
			new THREE.Vector3(),
			new THREE.Vector3(),
			new THREE.Vector3()
		] },
		uRodQ: { value: [
			new THREE.Vector4(0, 0, 0, 1),
			new THREE.Vector4(0, 0, 0, 1),
			new THREE.Vector4(0, 0, 0, 1)
		] },
		uTwist: { value: new THREE.Vector4(0, .06, .28, 0) },
		uPathOn: { value: 0 },
		uPathTex: { value: blankTexture() },
		uSwim: { value: new THREE.Vector4(0, 1, 0, .1) },
		uFin: { value: new THREE.Vector4(0, 0, .3, .2) },
		uGill: { value: 0 },
		uGillEdge: { value: padLine(gill?.edge, GILL_EDGE_N) },
		uGillHinge: { value: padLine(gill?.hinge, GILL_HINGE_N) },
		uGillShape2: { value: gill ? new THREE.Vector4(gill.top, gill.bottom, swim.crafted ? 0 : swim.gillRimSkin ? 2 : 1, .01 * swim.length) : new THREE.Vector4() },
		uGillBox: { value: gill ? new THREE.Vector2(Math.min(...gill.edge.map((p) => p[1])) - .006, Math.max(...gill.hinge.map((p) => p[1]))) : new THREE.Vector2() },
		uMouth: { value: 0 },
		uMouthShape: { value: mouth ? new THREE.Vector4(mouth.joint[0], mouth.joint[1], ...swim.crafted ? [1, 0] : mouthCutX(mouth)) : new THREE.Vector4() },
		uMouthEdge: { value: padXY(mouth && mouth.close === 0 ? mouth.lowerLip : mouth?.jawEdge, MOUTH_N) },
		uMouthUpper: { value: mouth ? new THREE.Vector4(mouth.upperPivot[0], mouth.upperPivot[1], mouth.upperClose, mouth.photoClose) : new THREE.Vector4() },
		uMouthUpper2: { value: mouth ? mouth.close > 0 ? new THREE.Vector4(0, mouth.close, 1, 0) : new THREE.Vector4(0, .4, 0, 0) : new THREE.Vector4(0, 1, 0, 0) },
		uMouthUpperPoly: { value: padXY(mouth?.upper, UPPER_N) },
		uMouthLip: { value: padXY(mouth?.lowerLip, MOUTH_N) },
		uMouthOn: { value: mouth ? swim.mouthNoCut ? swim.mouthTipKeep || swim.jawSingle ? 3 : 2 : 1 : 0 },
		uMouthClose: { value: mouth?.close ?? 0 },
		uHideFar: { value: swim.hideFar ? 1 : 0 },
		uEye: { value: eye ? new THREE.Vector4(eye.x, eye.y, eye.z, 1) : new THREE.Vector4() },
		uEyeBulge: { value: eye && !swim.crafted && !swim.eyeSlide && !swim.humanHead ? new THREE.Vector2(1.1, .0012) : new THREE.Vector2(1, 0) },
		uExpr: { value: new THREE.Vector4() },
		uExpr2: { value: new THREE.Vector4() },
		uEyeGlow: { value: new THREE.Color(0, 0, 0) },
		uEyeTurn: { value: swim.crafted ? .4 : 1 },
		uEyeSlide: { value: new THREE.Vector3(...swim.eyeSlide ?? [
			0,
			0,
			0
		]) },
		uGillRimSide: { value: swim.gillRimSkin ? 1 : 0 },
		uFoldFull: { value: swim.foldFull ? 1 : 0 },
		uHeadOn: { value: photos && !photos.headless ? 1 : 0 },
		uRay: { value: new THREE.Vector4(0, swim.rayHalf ?? 1, 1, 0) },
		uRayEnd: { value: swim.rayEnd ?? .7 },
		uBlind: { value: swim.blindSide && photos?.blind ? 1 : 0 },
		uBlindTex: { value: photos?.blind ?? blankTexture() },
		uBlindBox: { value: new THREE.Vector4(0, 0, photos?.blind ? 1672 : 1, photos?.blind ? 941 : 1) },
		uHeadTex: { value: photos?.head ?? blankTexture() },
		uCoverTex: { value: photos?.cover ?? blankTexture() },
		uHeadMap: { value: new THREE.Vector4(headMap.x0, headMap.z0, headMap.k, swim.photo ? 1 : 0) },
		uHeadBox: { value: new THREE.Vector4(...headMap.box) }
	};
	if (instanced) return {
		material: lightSwimMaterial(map, u),
		uniforms: u
	};
	const bite = a.bite ? biteUniforms(a.bite) : null;
	if (bite) Object.assign(u, bite);
	const m = new THREE.MeshStandardMaterial({
		map,
		roughness: .4,
		metalness: 0,
		side: THREE.DoubleSide,
		alphaTest: .5
	});
	const glass = !!swim.glass && !bite;
	if (glass) {
		m.transparent = true;
		m.alphaTest = .02;
		m.depthWrite = true;
		m.forceSinglePass = true;
	}
	m.onBeforeCompile = (sh) => {
		Object.assign(sh.uniforms, u, lookU);
		sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + SWIM_HEAD + BITE_VERT_HEAD).replace("#include <beginnormal_vertex>", SWIM_BODY).replace("#include <begin_vertex>", "vec3 transformed = fishP;" + BITE_VERT);
		sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + GILL_FRAG_HEAD + BITE_FRAG_HEAD + "\n#ifndef TAI_CUT_ON\n#define TAI_CUT_ON false\n#endif\nuniform float uRough, uSpecK, uEnvK, uMouthIn, uAir;\nuniform vec3 uAirLook;\n#ifdef HUMAN_FACE\nuniform vec3 uEyeGlow;\n#endif").replace("#include <clipping_planes_fragment>", BITE_FRAG_BEGIN + "#include <clipping_planes_fragment>").replace("#include <map_fragment>", "#include <map_fragment>\n" + PHOTO_FRAG + GILL_FRAG + FACE_FRAG + BLIND_FRAG + GAMING_FRAG + BITE_FRAG_COLOR).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gameGlow;" + EYE_GLOW_FRAG + BITE_FRAG_NORMAL).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (vEyeBack > 0.52 || (vEyeBack > 0.25 && (vModel.z > 0.0) == gl_FrontFacing)) discard;\n#ifdef FISH_GLASS\nif (!gl_FrontFacing && (vPart < 0.5 || (vPart > 6.5 && vPart < 8.5) || vPart > 9.5)) discard;\n#endif\nroughnessFactor = uRough;\nif (vPart > 5.5 && vPart < 6.5) roughnessFactor = 0.07;\nif (vRim > 0.5 || (!gl_FrontFacing && (vPart < 0.5 || vPart > 7.5))) roughnessFactor = 0.9;").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (vPart < 0.5) roughnessFactor = mix(1.0, roughnessFactor, smoothstep(0.1, 0.6, abs(dot(normal, normalize(vViewPosition)))));").replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nif (vPart < 0.5) { float graze = smoothstep(0.05, 0.45, abs(dot(normal, normalize(vViewPosition)))); reflectedLight.indirectSpecular *= graze; reflectedLight.directSpecular *= graze; }\nreflectedLight.directSpecular *= uSpecK; reflectedLight.indirectSpecular *= uEnvK;\nif (uAir > 0.0) {\n  float airEx = 1.0;\n  #ifdef TONE_MAPPING\n  airEx = toneMappingExposure;\n  #endif\n  vec3 airW = vec3(0.2126, 0.7152, 0.0722);\n  float airE = max(dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, airW) / max(dot(material.diffuseColor, airW), 0.02), 1e-4) * airEx;\n  float airS = airE > uAirLook.x ? pow(uAirLook.x / airE, uAirLook.z) : airE < uAirLook.y ? min(pow(uAirLook.y / airE, uAirLook.z), 4.0) : 1.0;\n  airS = mix(1.0, airS, uAir);\n  reflectedLight.directDiffuse *= airS; reflectedLight.indirectDiffuse *= airS;\n}").replace("#include <opaque_fragment>", "if ((!TAI_CUT_ON && uMouthOn > 0.5 && !gl_FrontFacing && vRim < 0.5 && (vPart < 0.5 || vPart > 7.5)) || (uHideFar > 0.5 && vRim > 0.5 && vPart > 6.5 && vPart < 7.5 && vModel.z * vBlindView < 0.0)) outgoingLight = (uHideFar > 0.5 ? vec3(dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.004)) : (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.03))) * vec3(0.36, 0.25, 0.23) * uMouthIn;\n#include <opaque_fragment>");
	};
	if (instanced) m.defines = { FISH_INSTANCED: "" };
	if (glass) m.defines = {
		...m.defines ?? {},
		FISH_GLASS: ""
	};
	const face = !!swim.humanHead && !instanced && !bite;
	if (face) m.defines = {
		...m.defines ?? {},
		HUMAN_FACE: ""
	};
	if (bite) m.defines = a.bite?.flesh ? {
		TAI_BITE: "",
		TAI_FLESH: ""
	} : { TAI_BITE: "" };
	m.customProgramCacheKey = () => (instanced ? "photo-fish-instanced" : bite ? a.bite?.flesh ? "photo-fish-flesh" : "photo-fish-bite" : "photo-fish") + (glass ? "-glass" : "") + (face ? "-face" : "");
	return {
		material: m,
		uniforms: u
	};
}
var LIGHT_LOOK = { ambient: .97 };
function lightSwimMaterial(map, u) {
	const lu = {
		...u,
		uAmbL: { value: LIGHT_LOOK.ambient }
	};
	const m = new THREE.MeshLambertMaterial({
		map,
		side: THREE.DoubleSide,
		alphaTest: .5
	});
	m.onBeforeCompile = (sh) => {
		Object.assign(sh.uniforms, lu);
		sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + SWIM_HEAD).replace("#include <beginnormal_vertex>", SWIM_BODY).replace("#include <begin_vertex>", "vec3 transformed = fishP;");
		sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + GILL_FRAG_HEAD + "\nuniform float uAmbL;").replace("#include <map_fragment>", "#include <map_fragment>\n" + PHOTO_FRAG + GILL_FRAG + FACE_FRAG + BLIND_FRAG + GAMING_FRAG).replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= uAmbL;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gameGlow;");
	};
	m.defines = { FISH_INSTANCED: "" };
	m.customProgramCacheKey = () => "photo-fish-instanced-light";
	return m;
}
function shadowMaterial(map, u, instanced = false) {
	const m = new THREE.MeshBasicMaterial({
		map,
		side: THREE.DoubleSide,
		alphaTest: .5,
		transparent: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetFactor: -2,
		polygonOffsetUnits: -4
	});
	m.onBeforeCompile = (sh) => {
		Object.assign(sh.uniforms, u);
		sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + SWIM_HEAD + "\nvarying float vShadeI;").replace("#include <begin_vertex>", SWIM_BODY + "\nvec3 transformed = fishP;\n#ifdef FISH_INSTANCED\nvShadeI = iMisc.z;\n#else\nvShadeI = 1.0;\n#endif");
		sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uShade;\nuniform vec3 uShadeColor;\nvarying float vShadeI;").replace("#include <opaque_fragment>", "if (vShadeI < 0.005) discard;\ngl_FragColor = vec4(uShadeColor, uShade * vShadeI);");
	};
	if (instanced) m.defines = { FISH_INSTANCED: "" };
	m.customProgramCacheKey = () => instanced ? "photo-fish-shadow-instanced" : "photo-fish-shadow";
	return m;
}
var GILL_FRAG_HEAD = `
uniform vec4 uGaming;
uniform float uBlind;
uniform sampler2D uBlindTex;
uniform vec4 uBlindBox;
uniform vec4 uGillShape2, uEye;
uniform vec2 uGillBox;
uniform vec2 uGillEdge[${GILL_EDGE_N}];
uniform vec2 uGillHinge[${GILL_HINGE_N}];
float gillEdgeX(float y) {
  float x = uGillEdge[0].y;
  for (int i = 0; i < 39; i++) {
    vec2 a = uGillEdge[i], b = uGillEdge[i + 1];
    if (y >= a.x && y <= b.x && b.x > a.x) x = mix(a.y, b.y, (y - a.x) / (b.x - a.x));
  }
  return y > uGillEdge[39].x ? uGillEdge[39].y : x;
}
float gillHingeX(float y) {
  float x = uGillHinge[0].y;
  for (int i = 0; i < 39; i++) {
    vec2 a = uGillHinge[i], b = uGillHinge[i + 1];
    if (y >= a.x && y <= b.x && b.x > a.x) x = mix(a.y, b.y, (y - a.x) / (b.x - a.x));
  }
  return y > uGillHinge[39].x ? uGillHinge[39].y : x;
}
uniform float uGill, uMouth, uMouthOn, uMouthClose, uHeadOn;
uniform vec4 uMouthShape, uMouthUpper, uHeadMap, uHeadBox;
uniform vec4 uMouthUpper2;
uniform sampler2D uHeadTex, uCoverTex;
vec2 headUv(vec2 p) { return (vec2(uHeadMap.x - p.x * uHeadMap.z, uHeadMap.y - p.y * uHeadMap.z) - uHeadBox.xy) / uHeadBox.zw; }
float headIn(vec2 uv) { return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0); }
uniform vec2 uMouthEdge[${MOUTH_N}];
uniform vec2 uMouthLip[${MOUTH_N}];
uniform vec2 uMouthUpperPoly[${UPPER_N}];
bool inUpperJaw(vec2 p) {
  bool inside = false;
  for (int i = 0; i < ${UPPER_N}; i++) {
    vec2 a = uMouthUpperPoly[i], b = uMouthUpperPoly[i == 0 ? 19 : i - 1];
    if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
float mouthLineY(vec2 l[${MOUTH_N}], float x) {
  float y = l[0].y;
  for (int i = 0; i < 7; i++) if (x >= l[i].x && x <= l[i + 1].x && l[i + 1].x > l[i].x) y = mix(l[i].y, l[i + 1].y, (x - l[i].x) / (l[i + 1].x - l[i].x));
  return x > l[7].x ? l[7].y : y;
}
varying vec3 vModel;
varying float vNz;
varying float vBlindView;
varying float vPart;
varying float vRim;
varying float vEyeBack;
uniform float uHideFar;
`;
var PHOTO_FRAG = `
if (vPart > 11.5 && vPart < 12.5) diffuseColor.a = 1.0;
if (uHeadOn > 0.5) {
  if (vPart < 0.5 && gl_FrontFacing) {
    vec2 hp = headUv(vModel.xy);
    vec4 hd = texture2D(uHeadTex, hp);
    float under = step(0.5, texture2D(uCoverTex, hp).a) * step(vModel.x, uGillBox.y);
    if (uGillShape2.z > 0.5 && under > 0.0) {
      float gy = vModel.y;
      under *= step(0.0, min(min(vModel.x - gillEdgeX(gy), gillHingeX(gy) - vModel.x), min(uGillShape2.x - gy, gy - uGillShape2.y))) * step(0.3, abs(vNz));
      under *= step(uGillShape2.w, gillHingeX(gy) - vModel.x) * step(0.6 * uGillShape2.w, uGillShape2.x - gy);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, hd.rgb, under * hd.a * headIn(hp));
  }
  if (uHeadMap.w > 0.5 && vPart > 5.5 && vPart < 6.5) {
    vec2 hp = headUv(vModel.xy);
    vec4 hd = texture2D(uHeadTex, hp);
    diffuseColor.rgb = mix(diffuseColor.rgb, hd.rgb, hd.a * headIn(hp));
  }
  if (vPart > 6.5 && vPart < 7.5 && gl_FrontFacing && vRim < 0.5) {
    vec2 hp = headUv(vModel.xy);
    vec4 cv = texture2D(uCoverTex, hp);
    diffuseColor.rgb = mix(diffuseColor.rgb, cv.rgb, cv.a * headIn(hp));
  }
  if (vPart > 7.5 && vPart < 8.5 && gl_FrontFacing && vRim < 0.5) {
    vec2 d = vModel.xy - uMouthShape.xy;
    float c = cos(uMouthUpper.w), s = sin(uMouthUpper.w);
    vec2 hp = headUv(uMouthShape.xy + vec2(d.x * c - d.y * s, d.x * s + d.y * c));
    vec4 hd = texture2D(uHeadTex, hp);
    diffuseColor.rgb = mix(diffuseColor.rgb, hd.rgb, hd.a * headIn(hp) * smoothstep(uMouthShape.x, uMouthShape.x + 0.008, vModel.x));
  }
  if (vPart > 7.5 && vPart < 8.5 && vRim > 0.5) {
    vec2 d = vModel.xy + vec2(-0.001, -0.002) - uMouthShape.xy;
    float c = cos(uMouthUpper.w), s = sin(uMouthUpper.w);
    vec2 hp = headUv(uMouthShape.xy + vec2(d.x * c - d.y * s, d.x * s + d.y * c));
    vec4 hd = texture2D(uHeadTex, hp);
    diffuseColor.rgb = mix(diffuseColor.rgb, hd.rgb, hd.a * headIn(hp));
  }
}
`;
var EYE_GLOW_FRAG = `
#ifdef HUMAN_FACE
if (vPart > 5.5 && vPart < 6.5) totalEmissiveRadiance += uEyeGlow * (0.35 + 0.9 * (1.0 - smoothstep(0.05, 0.6, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)))));
#endif
`;
var GAMING_FRAG = `
vec3 gameGlow = vec3(0.0);
if (uGaming.x > 0.5 && (vPart < 5.5 || vPart > 6.5)) {
  float gT = uGaming.y;
  float gs = vModel.x / max(uGaming.z, 1e-4);
  vec3 gc = diffuseColor.rgb;
  float gl = dot(gc, vec3(0.2126, 0.7152, 0.0722));
  float gk = smoothstep(0.06, 0.25, gl);
  float ga = 6.2831853 * (gT * 0.22 - gs * 1.3);
  vec3 yiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * gc;
  float gcs = cos(ga), gsn = sin(ga);
  yiq.yz = mat2(gcs, gsn, -gsn, gcs) * yiq.yz;
  vec3 grot = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * yiq;
  float gh = fract(gT * 0.22 - gs * 1.3);
  vec3 grb = clamp(abs(mod(gh * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  vec3 gcol = mix(max(grot, 0.0), gl * (0.35 + 1.0 * grb), 0.35);
  diffuseColor.rgb = mix(gc, gcol, gk);
  float gwave = pow(0.5 + 0.5 * sin(6.2831853 * (gT * 0.8 + gs * 2.2)), 8.0);
  float gbreath = 0.5 + 0.5 * sin(gT * 2.3);
  gameGlow = gk * mix(grb, gcol, 0.4) * (0.06 + 0.12 * gbreath + 0.6 * gwave);
}
`;
var BLIND_FRAG = `
if (uBlind > 0.5) {
  vec2 bp = (vec2(uHeadMap.x - vModel.x * uHeadMap.z, uHeadMap.y - vModel.y * uHeadMap.z) - uBlindBox.xy) / uBlindBox.zw;
  vec3 bc = texture2D(uBlindTex, clamp(bp, 0.0, 1.0)).rgb;
  if (vPart < 0.5 || (vPart > 6.5 && vPart < 8.5)) {
    diffuseColor.rgb = mix(diffuseColor.rgb, bc, smoothstep(-0.02, 0.3, vNz));
  } else if (vBlindView > 0.0) {
    diffuseColor.rgb = bc;
  }
}
`;
var FACE_FRAG = `
if (uMouthOn > 0.5) {
  float mx = vModel.x;
  if (vPart < 0.5 && mx > uMouthShape.z && mx < uMouthShape.w) {
    if (uMouthOn < 1.5 && vModel.y > mouthLineY(uMouthLip, mx) - 0.003 && ((uMouthUpper2.z > 0.5 && inUpperJaw(vModel.xy)) ||
        (mx > uMouthEdge[0].x && mx < uMouthLip[7].x + 0.002 && vModel.y < mouthLineY(uMouthEdge, mx)))) {
      discard;
    }
    if (uMouthUpper2.z < 0.5 && vModel.y > mouthLineY(uMouthLip, mx) && !inUpperJaw(vModel.xy)) {
      float uFront = uMouthUpperPoly[0].x;
      for (int i = 1; i < ${UPPER_N}; i++) uFront = max(uFront, uMouthUpperPoly[i].x);
      vec2 peak = uMouthLip[0];
      for (int i = 1; i < ${MOUTH_N}; i++) if (uMouthLip[i].y > peak.y) peak = uMouthLip[i];
      bool under = false;
      for (int i = 0; i < ${UPPER_N}; i++) {
        vec2 a = uMouthUpperPoly[i], b = uMouthUpperPoly[i == 0 ? 19 : i - 1];
        if ((a.x > mx) != (b.x > mx)) {
          float yc = a.y + (b.y - a.y) * (mx - a.x) / (b.x - a.x);
          if (yc > vModel.y && yc < vModel.y + uGillShape2.w * 1.5) under = true;
        }
      }
      float uBack = uMouthUpperPoly[0].x;
      for (int i = 1; i < ${UPPER_N}; i++) uBack = min(uBack, uMouthUpperPoly[i].x);
      if (uMouthOn < 2.5 && (mx > uFront || (mx > peak.x && under) || (uMouthOn > 1.5 && under && mx > uFront - 0.15 * (uFront - uBack)))) discard;
    }
  }
  if (!gl_FrontFacing && (vPart > 7.5 || (vPart < 0.5 && mx > uMouthEdge[0].x - 0.01))) diffuseColor.rgb = vec3(0.75, 0.77, 0.81);
  if (vPart > 8.5 && vPart < 9.5 && gl_FrontFacing && vRim > 0.5) diffuseColor.rgb *= 0.8;
  if (vPart > 7.5 && vPart < 8.5 && gl_FrontFacing) {
    if (vRim > 0.5) diffuseColor.rgb = uMouthUpper2.z > 0.5 ? vec3(0.62, 0.57, 0.57) : diffuseColor.rgb * 0.75;
    else diffuseColor.rgb *= 1.0 - 0.2 * (1.0 - smoothstep(0.0002, 0.0005, abs(mouthLineY(uMouthLip, mx) - vModel.y)));
  }
}
#ifndef FISH_INSTANCED
if (uEye.w > 0.5 && vPart < 0.5) {
  float ed = length(vModel.xy - uEye.xy) / uEye.z;
  diffuseColor.rgb *= 1.0 - 0.28 * exp(-pow((ed - 1.08) / 0.14, 2.0));
}
#endif
`;
var GILL_FRAG = `
if (uGillShape2.z > 0.5) {
  float gy = vModel.y, gx = vModel.x;
  if (vPart < 0.5 && abs(vModel.z) > 0.004 && gx > uGillBox.x && gx < uGillBox.y && gy < uGillShape2.x && gy > uGillShape2.y) {
    float ex = gillEdgeX(gy);
    float hx = gillHingeX(gy);
    float inX = gx - ex;
    float inside = min(min(inX, hx - gx), min(uGillShape2.x - gy, gy - uGillShape2.y));
    if (inside <= 0.0 && inX > -0.006 && gx < hx && uGillShape2.z < 1.5) {
      diffuseColor.rgb *= 1.0 - min(0.6, 0.3 * (1.0 + uGill * 2.0)) * (1.0 + inX / 0.006);
    }
  }
  if (vPart > 6.5 && vPart < 7.5) {
    if (vRim > 0.5 && uGillShape2.z > 1.5) {
      vec2 hp = headUv(vModel.xy + vec2(0.005, 0.0));
      vec4 cv = texture2D(uCoverTex, hp);
      diffuseColor.rgb = mix(diffuseColor.rgb, cv.rgb, uHeadOn * cv.a * headIn(hp));
    } else if (vRim > 0.5) diffuseColor.rgb = vec3(0.07, 0.065, 0.07);
    else if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.12, 0.13), 0.75);
  }
}
`;

// ====================================================================================================
// 4. Per-species head data
// GILLS: gill cover outline and hinge. HEAD_FILES: the images shown when the mouth or gill covers open.
// MOUTHS: the jaw joint and lip lines. Coordinates are measured on the side image of each fish.
// ====================================================================================================
var assets = new Map();
var cmY = (pts) => pts.map(([x, y]) => [y / 100, x / 100]);
var GILL_OPEN = {
	discus_blue: .35,
	discus_red: .35,
	discus_turq: .35,
	discus_pigeon: .35,
	kakurekumanomi: .35
};
var MOUTH_BREATH = { utsubo: [
	.2,
	2.6,
	.004
] };
var BREATH_PASS = .6;
var GILLS = {
	"aji": {
		edge: cmY([
			[8.82, -2.08],
			[8.46, -1.99],
			[8.19, -1.89],
			[8.1, -1.8],
			[8.01, -1.71],
			[7.94, -1.61],
			[7.88, -1.52],
			[7.82, -1.42],
			[7.75, -1.33],
			[7.69, -1.24],
			[7.63, -1.14],
			[7.57, -1.05],
			[7.5, -.96],
			[7.44, -.86],
			[7.38, -.77],
			[7.32, -.67],
			[7.25, -.58],
			[7.2, -.49],
			[7.16, -.39],
			[7.13, -.3],
			[7.1, -.21],
			[7.1, -.11],
			[7.1, -.02],
			[7.1, .07],
			[7.13, .17],
			[7.18, .26],
			[7.24, .36],
			[7.3, .45],
			[7.36, .54],
			[7.42, .64],
			[7.47, .73],
			[7.51, .82],
			[7.54, .92],
			[7.57, 1.01],
			[7.61, 1.11],
			[7.7, 1.2],
			[7.79, 1.29],
			[7.97, 1.39],
			[8.16, 1.48]
		]),
		hinge: cmY([
			[8.98, -2.08],
			[9.35, -1.99],
			[9.38, -1.89],
			[9.38, -1.8],
			[9.38, -1.71],
			[9.38, -1.61],
			[8.73, -1.52],
			[8.62, -1.42],
			[8.53, -1.33],
			[8.48, -1.24],
			[8.46, -1.14],
			[8.44, -1.05],
			[8.41, -.96],
			[8.39, -.86],
			[8.36, -.77],
			[8.32, -.67],
			[8.3, -.58],
			[8.33, -.49],
			[8.35, -.39],
			[8.38, -.3],
			[8.4, -.21],
			[8.43, -.11],
			[8.46, -.02],
			[8.49, .07],
			[8.52, .17],
			[8.55, .26],
			[8.59, .36],
			[8.6, .45],
			[8.6, .54],
			[8.6, .64],
			[8.61, .73],
			[8.64, .82],
			[8.67, .92],
			[8.7, 1.01],
			[8.7, 1.11],
			[8.7, 1.2],
			[8.61, 1.29],
			[8.34, 1.39],
			[8.22, 1.48]
		]),
		top: .015,
		bottom: -.021,
		pivotMax: .0875
	},
	"seabass": {
		edge: cmY([
			[20.06, -4.58],
			[19.2, -4.37],
			[18.75, -4.17],
			[18.44, -3.96],
			[18.15, -3.75],
			[17.95, -3.55],
			[17.74, -3.34],
			[17.54, -3.13],
			[17.37, -2.93],
			[17.2, -2.72],
			[17.04, -2.51],
			[16.89, -2.3],
			[16.74, -2.1],
			[16.59, -1.89],
			[16.47, -1.68],
			[16.34, -1.48],
			[16.21, -1.27],
			[16.08, -1.06],
			[15.98, -.86],
			[15.88, -.65],
			[15.77, -.44],
			[15.65, -.24],
			[15.53, -.03],
			[15.41, .18],
			[15.33, .38],
			[15.24, .59],
			[15.14, .8],
			[15.02, 1],
			[14.9, 1.21],
			[14.85, 1.42],
			[14.83, 1.63],
			[15.07, 1.83],
			[15.54, 2.04],
			[15.95, 2.25],
			[16.15, 2.45],
			[16.4, 2.66],
			[16.74, 2.87],
			[17.62, 3.07],
			[18.48, 3.28]
		]),
		hinge: cmY([
			[20.36, -4.58],
			[21.91, -4.37],
			[22.37, -4.17],
			[22.37, -3.96],
			[22.37, -3.75],
			[22.37, -3.55],
			[22.37, -3.34],
			[22.13, -3.13],
			[21.39, -2.93],
			[20.94, -2.72],
			[20.63, -2.51],
			[20.48, -2.3],
			[20.38, -2.1],
			[20.35, -1.89],
			[20.31, -1.68],
			[20.28, -1.48],
			[20.26, -1.27],
			[20.23, -1.06],
			[20.21, -.86],
			[20.21, -.65],
			[20.24, -.44],
			[20.26, -.24],
			[20.28, -.03],
			[20.3, .18],
			[20.32, .38],
			[20.34, .59],
			[20.37, .8],
			[20.39, 1],
			[20.43, 1.21],
			[20.49, 1.42],
			[20.55, 1.63],
			[20.61, 1.83],
			[20.66, 2.04],
			[20.71, 2.25],
			[20.76, 2.45],
			[20.62, 2.66],
			[20, 2.87],
			[19.42, 3.07],
			[18.7, 3.28]
		]),
		top: .033,
		bottom: -.046,
		pivotMax: .2087
	},
	"mebaru": {
		edge: cmY([
			[7.22, -2.48],
			[6.84, -2.37],
			[6.62, -2.26],
			[6.44, -2.15],
			[6.29, -2.04],
			[6.14, -1.93],
			[6.02, -1.82],
			[5.91, -1.71],
			[5.8, -1.6],
			[5.72, -1.49],
			[5.64, -1.39],
			[5.56, -1.28],
			[5.49, -1.17],
			[5.46, -1.06],
			[5.44, -.95],
			[5.41, -.84],
			[5.36, -.73],
			[5.31, -.62],
			[5.25, -.51],
			[5.2, -.4],
			[5.17, -.29],
			[5.15, -.18],
			[5.12, -.07],
			[5.09, .04],
			[5.05, .15],
			[5.01, .26],
			[4.96, .37],
			[4.88, .48],
			[4.81, .59],
			[4.99, .69],
			[5.21, .8],
			[5.41, .91],
			[5.52, 1.02],
			[5.63, 1.13],
			[5.74, 1.24],
			[5.85, 1.35],
			[6.02, 1.46],
			[6.24, 1.57],
			[6.62, 1.68]
		]),
		hinge: cmY([
			[7.74, -2.48],
			[7.96, -2.37],
			[8.18, -2.26],
			[8.19, -2.15],
			[8.19, -2.04],
			[8.19, -1.93],
			[8.19, -1.82],
			[8.19, -1.71],
			[8.19, -1.6],
			[7.8, -1.49],
			[7.72, -1.39],
			[7.65, -1.28],
			[7.59, -1.17],
			[7.56, -1.06],
			[7.54, -.95],
			[7.51, -.84],
			[7.49, -.73],
			[7.46, -.62],
			[7.44, -.51],
			[7.42, -.4],
			[7.4, -.29],
			[7.4, -.18],
			[7.4, -.07],
			[7.4, .04],
			[7.4, .15],
			[7.4, .26],
			[7.4, .37],
			[7.4, .48],
			[7.4, .59],
			[7.4, .69],
			[7.4, .8],
			[7.4, .91],
			[7.4, 1.02],
			[7.4, 1.13],
			[7.41, 1.24],
			[7.44, 1.35],
			[7.47, 1.46],
			[7.49, 1.57],
			[7.18, 1.68]
		]),
		top: .017,
		bottom: -.025,
		pivotMax: .0764
	},
	"kasago": {
		edge: cmY([
			[7.62, -2.28],
			[7.18, -2.15],
			[6.86, -2.02],
			[6.63, -1.9],
			[6.41, -1.77],
			[6.24, -1.64],
			[6.11, -1.51],
			[5.98, -1.38],
			[5.86, -1.26],
			[5.73, -1.13],
			[5.6, -1],
			[5.48, -.87],
			[5.38, -.75],
			[5.27, -.62],
			[5.17, -.49],
			[5.08, -.36],
			[5, -.23],
			[4.92, -.11],
			[4.85, .02],
			[4.77, .15],
			[4.69, .28],
			[4.62, .41],
			[4.54, .53],
			[4.48, .66],
			[4.42, .79],
			[4.37, .92],
			[4.32, 1.05],
			[4.3, 1.17],
			[4.3, 1.3],
			[4.3, 1.43],
			[4.29, 1.56],
			[4.25, 1.68],
			[4.22, 1.81],
			[4.3, 1.94],
			[4.62, 2.07],
			[4.89, 2.2],
			[5.2, 2.32],
			[5.71, 2.45],
			[6.22, 2.58]
		]),
		hinge: cmY([
			[7.8, -2.28],
			[8.32, -2.15],
			[8.33, -2.02],
			[8.33, -1.9],
			[8.33, -1.77],
			[8.33, -1.64],
			[8.33, -1.51],
			[7.99, -1.38],
			[7.93, -1.26],
			[7.86, -1.13],
			[7.8, -1],
			[7.77, -.87],
			[7.75, -.75],
			[7.72, -.62],
			[7.7, -.49],
			[7.67, -.36],
			[7.65, -.23],
			[7.62, -.11],
			[7.6, .02],
			[7.6, .15],
			[7.6, .28],
			[7.6, .41],
			[7.59, .53],
			[7.57, .66],
			[7.54, .79],
			[7.52, .92],
			[7.5, 1.05],
			[7.5, 1.17],
			[7.5, 1.3],
			[7.5, 1.43],
			[7.5, 1.56],
			[7.5, 1.68],
			[7.5, 1.81],
			[7.5, 1.94],
			[7.5, 2.07],
			[7.5, 2.2],
			[7.5, 2.32],
			[7.29, 2.45],
			[6.78, 2.58]
		]),
		top: .026,
		bottom: -.023,
		pivotMax: .0778
	},
	"saba": {
		edge: cmY([
			[10.34, -2.88],
			[10.07, -2.75],
			[9.98, -2.62],
			[9.9, -2.5],
			[9.87, -2.37],
			[9.84, -2.24],
			[9.8, -2.11],
			[9.78, -1.98],
			[9.75, -1.86],
			[9.73, -1.73],
			[9.7, -1.6],
			[9.7, -1.47],
			[9.7, -1.35],
			[9.7, -1.22],
			[9.7, -1.09],
			[9.67, -.96],
			[9.65, -.83],
			[9.62, -.71],
			[9.6, -.58],
			[9.6, -.45],
			[9.6, -.32],
			[9.6, -.19],
			[9.67, -.07],
			[9.73, .06],
			[9.79, .19],
			[9.86, .32],
			[9.92, .45],
			[9.99, .57],
			[10.05, .7],
			[10.11, .83],
			[10.18, .96],
			[10.28, 1.08],
			[10.41, 1.21],
			[10.55, 1.34],
			[10.72, 1.47],
			[10.9, 1.6],
			[11.21, 1.72],
			[11.66, 1.85],
			[12.3, 1.98]
		]),
		hinge: cmY([
			[11.02, -2.88],
			[11.79, -2.75],
			[12.33, -2.62],
			[12.72, -2.5],
			[13.15, -2.37],
			[13.15, -2.24],
			[13.15, -2.11],
			[11, -1.98],
			[11, -1.86],
			[11.03, -1.73],
			[11.08, -1.6],
			[11.13, -1.47],
			[11.18, -1.35],
			[11.24, -1.22],
			[11.31, -1.09],
			[11.37, -.96],
			[11.43, -.83],
			[11.5, -.71],
			[11.57, -.58],
			[11.64, -.45],
			[11.72, -.32],
			[11.79, -.19],
			[11.86, -.07],
			[11.93, .06],
			[11.99, .19],
			[12.06, .32],
			[12.12, .45],
			[12.19, .57],
			[12.25, .7],
			[12.31, .83],
			[12.38, .96],
			[12.44, 1.08],
			[12.51, 1.21],
			[12.57, 1.34],
			[12.63, 1.47],
			[12.7, 1.6],
			[12.76, 1.72],
			[12.83, 1.85],
			[12.89, 1.98]
		]),
		top: .02,
		bottom: -.029,
		pivotMax: .1227
	},
	"tachiuo": {
		edge: cmY([
			[41.36, -2.78],
			[40.65, -2.62],
			[40.33, -2.47],
			[40.06, -2.31],
			[39.83, -2.15],
			[39.59, -2],
			[39.41, -1.84],
			[39.22, -1.68],
			[39.03, -1.53],
			[38.87, -1.37],
			[38.71, -1.21],
			[38.55, -1.05],
			[38.4, -.9],
			[38.24, -.74],
			[38.08, -.58],
			[37.94, -.43],
			[37.82, -.27],
			[37.69, -.11],
			[37.59, .04],
			[37.56, .2],
			[37.53, .36],
			[37.51, .51],
			[37.57, .67],
			[37.63, .83],
			[37.69, .98],
			[37.81, 1.14],
			[37.94, 1.3],
			[38.06, 1.45],
			[38.24, 1.61],
			[38.44, 1.77],
			[38.64, 1.93],
			[38.87, 2.08],
			[39.11, 2.24],
			[39.42, 2.4],
			[39.79, 2.55],
			[40.28, 2.71],
			[40.83, 2.87],
			[41.38, 3.02],
			[41.93, 3.18]
		]),
		hinge: cmY([
			[41.66, -2.78],
			[42.61, -2.62],
			[43.23, -2.47],
			[43.86, -2.31],
			[44.49, -2.15],
			[45.06, -2],
			[45.52, -1.84],
			[45.61, -1.68],
			[42.75, -1.53],
			[42.44, -1.37],
			[42.25, -1.21],
			[42.15, -1.05],
			[42.06, -.9],
			[41.99, -.74],
			[41.96, -.58],
			[41.94, -.43],
			[41.91, -.27],
			[41.91, -.11],
			[41.93, .04],
			[41.96, .2],
			[41.98, .36],
			[42, .51],
			[42.05, .67],
			[42.09, .83],
			[42.14, .98],
			[42.18, 1.14],
			[42.24, 1.3],
			[42.31, 1.45],
			[42.38, 1.61],
			[42.44, 1.77],
			[42.51, 1.93],
			[42.56, 2.08],
			[42.61, 2.24],
			[42.67, 2.4],
			[42.69, 2.55],
			[42.67, 2.71],
			[42.64, 2.87],
			[42.61, 3.02],
			[42.12, 3.18]
		]),
		top: .032,
		bottom: -.028,
		pivotMax: .4311
	},
	"kamasu": {
		edge: cmY([
			[9.77, -1.78],
			[9.66, -1.7],
			[9.54, -1.63],
			[9.45, -1.55],
			[9.38, -1.48],
			[9.3, -1.4],
			[9.23, -1.33],
			[9.17, -1.25],
			[9.12, -1.18],
			[9.07, -1.1],
			[9.02, -1.03],
			[8.97, -.95],
			[8.92, -.88],
			[8.87, -.8],
			[8.82, -.73],
			[8.75, -.65],
			[8.68, -.58],
			[8.6, -.5],
			[8.56, -.43],
			[8.53, -.35],
			[8.54, -.27],
			[8.65, -.2],
			[8.76, -.12],
			[8.83, -.05],
			[8.88, .03],
			[8.93, .1],
			[8.98, .18],
			[9.03, .25],
			[9.08, .33],
			[9.14, .4],
			[9.19, .48],
			[9.25, .55],
			[9.33, .63],
			[9.4, .7],
			[9.48, .78],
			[9.58, .85],
			[9.69, .93],
			[10.22, 1],
			[10.52, 1.08]
		]),
		hinge: cmY([
			[10.3, -1.78],
			[10.68, -1.7],
			[11.55, -1.63],
			[11.93, -1.55],
			[12.04, -1.48],
			[12.04, -1.4],
			[12.04, -1.33],
			[11.31, -1.25],
			[11.18, -1.18],
			[11.1, -1.1],
			[11.03, -1.03],
			[10.95, -.95],
			[10.88, -.88],
			[10.83, -.8],
			[10.78, -.73],
			[10.73, -.65],
			[10.69, -.58],
			[10.68, -.5],
			[10.66, -.43],
			[10.64, -.35],
			[10.62, -.27],
			[10.6, -.2],
			[10.62, -.12],
			[10.64, -.05],
			[10.66, .03],
			[10.68, .1],
			[10.69, .18],
			[10.74, .25],
			[10.8, .33],
			[10.85, .4],
			[10.91, .48],
			[10.96, .55],
			[11.06, .63],
			[11.21, .7],
			[11.36, .78],
			[11.51, .85],
			[11.66, .93],
			[11.78, 1],
			[11.48, 1.08]
		]),
		top: .011,
		bottom: -.018,
		pivotMax: .1116
	},
	"sawara": {
		edge: cmY([
			[27.45, -4.78],
			[26.98, -4.58],
			[26.68, -4.38],
			[26.48, -4.18],
			[26.29, -3.97],
			[26.21, -3.77],
			[26.14, -3.57],
			[26.06, -3.37],
			[26, -3.17],
			[25.97, -2.97],
			[25.95, -2.76],
			[25.93, -2.56],
			[25.91, -2.36],
			[25.9, -2.16],
			[25.9, -1.96],
			[25.9, -1.76],
			[25.9, -1.55],
			[25.89, -1.35],
			[25.87, -1.15],
			[25.84, -.95],
			[25.82, -.75],
			[25.81, -.55],
			[25.84, -.35],
			[25.87, -.14],
			[25.89, .06],
			[26.01, .26],
			[26.14, .46],
			[26.28, .66],
			[26.46, .86],
			[26.67, 1.07],
			[26.87, 1.27],
			[27.1, 1.47],
			[27.33, 1.67],
			[27.57, 1.87],
			[27.95, 2.07],
			[28.35, 2.28],
			[28.87, 2.48],
			[29.51, 2.68],
			[30.64, 2.88]
		]),
		hinge: cmY([
			[28.39, -4.78],
			[29.27, -4.58],
			[29.94, -4.38],
			[30.66, -4.18],
			[31.44, -3.97],
			[32.5, -3.77],
			[33.24, -3.57],
			[33.89, -3.37],
			[34.41, -3.17],
			[34.41, -2.97],
			[31.73, -2.76],
			[31.63, -2.56],
			[31.53, -2.36],
			[31.5, -2.16],
			[31.5, -1.96],
			[31.5, -1.76],
			[31.5, -1.55],
			[31.53, -1.35],
			[31.57, -1.15],
			[31.61, -.95],
			[31.65, -.75],
			[31.69, -.55],
			[31.73, -.35],
			[31.77, -.14],
			[31.81, .06],
			[31.85, .26],
			[31.89, .46],
			[31.93, .66],
			[31.97, .86],
			[32.01, 1.07],
			[32.05, 1.27],
			[32.09, 1.47],
			[32.12, 1.67],
			[32.14, 1.87],
			[32.16, 2.07],
			[32.18, 2.28],
			[32.2, 2.48],
			[31.84, 2.68],
			[30.96, 2.88]
		]),
		top: .029,
		bottom: -.048,
		pivotMax: .3241
	},
	"buri": {
		edge: cmY([
			[26.2, -6.58],
			[24.31, -6.29],
			[23.54, -6],
			[23.08, -5.71],
			[22.62, -5.42],
			[22.35, -5.12],
			[22.09, -4.83],
			[21.83, -4.54],
			[21.63, -4.25],
			[21.48, -3.96],
			[21.33, -3.67],
			[21.19, -3.38],
			[21.07, -3.09],
			[20.98, -2.8],
			[20.89, -2.51],
			[20.8, -2.21],
			[20.71, -1.92],
			[20.68, -1.63],
			[20.65, -1.34],
			[20.62, -1.05],
			[20.6, -.76],
			[20.57, -.47],
			[20.54, -.18],
			[20.51, .11],
			[20.4, .41],
			[20.25, .7],
			[20.11, .99],
			[20.43, 1.28],
			[20.73, 1.57],
			[20.84, 1.86],
			[20.98, 2.15],
			[21.12, 2.44],
			[21.27, 2.73],
			[21.52, 3.02],
			[21.82, 3.32],
			[22.19, 3.61],
			[22.72, 3.9],
			[23.42, 4.19],
			[24.96, 4.48]
		]),
		hinge: cmY([
			[26.65, -6.58],
			[28.36, -6.29],
			[29.26, -6],
			[29.26, -5.71],
			[29.26, -5.42],
			[29.26, -5.12],
			[29.26, -4.83],
			[29.26, -4.54],
			[29.26, -4.25],
			[29.26, -3.96],
			[26.26, -3.67],
			[26.1, -3.38],
			[25.98, -3.09],
			[25.93, -2.8],
			[25.87, -2.51],
			[25.82, -2.21],
			[25.81, -1.92],
			[25.84, -1.63],
			[25.86, -1.34],
			[25.89, -1.05],
			[25.93, -.76],
			[26, -.47],
			[26.07, -.18],
			[26.13, .11],
			[26.2, .41],
			[26.31, .7],
			[26.41, .99],
			[26.51, 1.28],
			[26.62, 1.57],
			[26.73, 1.86],
			[26.86, 2.15],
			[27, 2.44],
			[27.13, 2.73],
			[27.27, 3.02],
			[27.35, 3.32],
			[27.43, 3.61],
			[27.5, 3.9],
			[27.57, 4.19],
			[26.61, 4.48]
		]),
		top: .045,
		bottom: -.066,
		pivotMax: .2726
	},
	"hiramasa": {
		edge: cmY([
			[30.15, -7.18],
			[28.36, -6.87],
			[27.42, -6.55],
			[26.93, -6.24],
			[26.43, -5.92],
			[26.14, -5.61],
			[25.86, -5.29],
			[25.59, -4.98],
			[25.42, -4.66],
			[25.24, -4.35],
			[25.07, -4.03],
			[24.94, -3.72],
			[24.83, -3.4],
			[24.73, -3.09],
			[24.62, -2.77],
			[24.54, -2.46],
			[24.46, -2.14],
			[24.38, -1.83],
			[24.3, -1.51],
			[24.12, -1.2],
			[23.93, -.89],
			[23.74, -.57],
			[23.74, -.26],
			[23.8, .06],
			[23.86, .37],
			[23.91, .69],
			[23.94, 1],
			[23.97, 1.32],
			[23.99, 1.63],
			[24.1, 1.95],
			[24.22, 2.26],
			[24.35, 2.58],
			[24.53, 2.89],
			[24.74, 3.21],
			[24.95, 3.52],
			[25.27, 3.84],
			[25.63, 4.15],
			[26.13, 4.47],
			[26.76, 4.78]
		]),
		hinge: cmY([
			[30.47, -7.18],
			[32.61, -6.87],
			[32.71, -6.55],
			[32.71, -6.24],
			[32.71, -5.92],
			[32.71, -5.61],
			[32.71, -5.29],
			[32.71, -4.98],
			[32.71, -4.66],
			[32.71, -4.35],
			[32.71, -4.03],
			[29.16, -3.72],
			[29.1, -3.4],
			[29.1, -3.09],
			[29.1, -2.77],
			[29.1, -2.46],
			[29.1, -2.14],
			[29.12, -1.83],
			[29.16, -1.51],
			[29.21, -1.2],
			[29.25, -.89],
			[29.29, -.57],
			[29.35, -.26],
			[29.4, .06],
			[29.46, .37],
			[29.52, .69],
			[29.58, 1],
			[29.66, 1.32],
			[29.74, 1.63],
			[29.83, 1.95],
			[29.91, 2.26],
			[29.99, 2.58],
			[30.15, 2.89],
			[30.3, 3.21],
			[30.46, 3.52],
			[30.83, 3.84],
			[31.01, 4.15],
			[29.68, 4.47],
			[27.81, 4.78]
		]),
		top: .048,
		bottom: -.072,
		pivotMax: .3046
	},
	"magochi": {
		edge: cmY([
			[14.55, -2.88],
			[14.2, -2.73],
			[13.86, -2.58],
			[13.59, -2.43],
			[13.33, -2.27],
			[13.11, -2.12],
			[12.92, -1.97],
			[12.74, -1.82],
			[12.57, -1.67],
			[12.42, -1.52],
			[12.26, -1.36],
			[12.11, -1.21],
			[11.97, -1.06],
			[11.84, -.91],
			[11.71, -.76],
			[11.59, -.61],
			[11.47, -.45],
			[11.37, -.3],
			[11.27, -.15],
			[11.17, 0],
			[11.06, .15],
			[10.94, .3],
			[10.82, .45],
			[10.69, .61],
			[10.54, .76],
			[10.39, .91],
			[10.27, 1.06],
			[10.19, 1.21],
			[10.12, 1.36],
			[10.33, 1.52],
			[10.63, 1.67],
			[10.98, 1.82],
			[11.33, 1.97],
			[11.68, 2.12],
			[12.04, 2.27],
			[12.39, 2.43],
			[12.75, 2.58],
			[13.14, 2.73],
			[13.55, 2.88]
		]),
		hinge: cmY([
			[15.38, -2.88],
			[15.99, -2.73],
			[16.59, -2.58],
			[17.09, -2.43],
			[17.09, -2.27],
			[17.09, -2.12],
			[15.92, -1.97],
			[15.41, -1.82],
			[15.06, -1.67],
			[14.8, -1.52],
			[14.62, -1.36],
			[14.44, -1.21],
			[14.29, -1.06],
			[14.26, -.91],
			[14.23, -.76],
			[14.2, -.61],
			[14.32, -.45],
			[14.44, -.3],
			[14.56, -.15],
			[14.78, 0],
			[15.04, .15],
			[15.31, .3],
			[15.92, .45],
			[16.28, .61],
			[16.53, .76],
			[16.58, .91],
			[16.56, 1.06],
			[16.53, 1.21],
			[16.51, 1.36],
			[16.5, 1.52],
			[16.5, 1.67],
			[16.5, 1.82],
			[16.5, 1.97],
			[16.43, 2.12],
			[15.98, 2.27],
			[15.61, 2.43],
			[15.25, 2.58],
			[14.69, 2.73],
			[13.76, 2.88]
		]),
		top: .029,
		bottom: -.029,
		pivotMax: .1597
	},
	"kihada": {
		edge: cmY([
			[32.23, -9.03],
			[29.94, -8.62],
			[29.35, -8.21],
			[28.89, -7.8],
			[28.62, -7.39],
			[28.43, -6.98],
			[28.24, -6.57],
			[28.11, -6.16],
			[28.03, -5.75],
			[27.96, -5.34],
			[27.88, -4.93],
			[27.84, -4.52],
			[27.81, -4.11],
			[27.79, -3.7],
			[27.76, -3.29],
			[27.78, -2.88],
			[27.83, -2.47],
			[27.88, -2.06],
			[27.93, -1.65],
			[28.01, -1.24],
			[28.12, -.82],
			[28.22, -.41],
			[28.32, -0],
			[28.48, .41],
			[28.65, .82],
			[28.82, 1.23],
			[29.01, 1.64],
			[29.24, 2.05],
			[29.46, 2.46],
			[29.66, 2.87],
			[29.79, 3.28],
			[29.92, 3.69],
			[30.04, 4.1],
			[30.18, 4.51],
			[30.32, 4.92],
			[30.49, 5.33],
			[30.89, 5.74],
			[31.42, 6.15],
			[33.36, 6.56]
		]),
		hinge: cmY([
			[32.65, -9.03],
			[34.72, -8.62],
			[36.15, -8.21],
			[37.25, -7.8],
			[38.32, -7.39],
			[38.32, -6.98],
			[38.32, -6.57],
			[38.32, -6.16],
			[38.32, -5.75],
			[38.32, -5.34],
			[33.51, -4.93],
			[33.32, -4.52],
			[33.32, -4.11],
			[33.32, -3.7],
			[33.32, -3.29],
			[33.35, -2.88],
			[33.46, -2.47],
			[33.58, -2.06],
			[33.69, -1.65],
			[33.81, -1.24],
			[33.97, -.82],
			[34.13, -.41],
			[34.3, -0],
			[34.46, .41],
			[34.63, .82],
			[34.84, 1.23],
			[35.06, 1.64],
			[35.27, 2.05],
			[35.49, 2.46],
			[35.62, 2.87],
			[35.74, 3.28],
			[35.87, 3.69],
			[35.99, 4.1],
			[36.1, 4.51],
			[35.85, 4.92],
			[35.6, 5.33],
			[35.32, 5.74],
			[35.02, 6.15],
			[33.71, 6.56]
		]),
		top: .0658,
		bottom: -.0905,
		pivotMax: .3582
	},
	"kurodai": {
		edge: cmY([
			[14.34, -4.78],
			[13.28, -4.58],
			[12.76, -4.38],
			[12.38, -4.18],
			[12.13, -3.98],
			[11.89, -3.79],
			[11.76, -3.59],
			[11.62, -3.39],
			[11.49, -3.19],
			[11.39, -2.99],
			[11.3, -2.79],
			[11.2, -2.59],
			[11.13, -2.39],
			[11.06, -2.19],
			[11, -1.99],
			[10.93, -1.8],
			[10.87, -1.6],
			[10.8, -1.4],
			[10.68, -1.2],
			[10.56, -1],
			[10.43, -.8],
			[10.28, -.6],
			[10.27, -.4],
			[10.42, -.2],
			[10.56, -.01],
			[10.7, .19],
			[10.83, .39],
			[10.95, .59],
			[11.05, .79],
			[11.14, .99],
			[11.24, 1.19],
			[11.34, 1.39],
			[11.44, 1.59],
			[11.55, 1.79],
			[11.67, 1.98],
			[11.79, 2.18],
			[12.1, 2.38],
			[12.54, 2.58],
			[13.38, 2.78]
		]),
		hinge: cmY([
			[14.58, -4.78],
			[15.38, -4.58],
			[16.15, -4.38],
			[16.22, -4.18],
			[16.22, -3.98],
			[16.22, -3.79],
			[16.22, -3.59],
			[16.22, -3.39],
			[16.22, -3.19],
			[15.3, -2.99],
			[15.21, -2.79],
			[15.12, -2.59],
			[15.04, -2.39],
			[14.99, -2.19],
			[14.97, -1.99],
			[14.94, -1.8],
			[14.92, -1.6],
			[14.9, -1.4],
			[14.9, -1.2],
			[14.9, -1],
			[14.9, -.8],
			[14.9, -.6],
			[14.9, -.4],
			[14.9, -.2],
			[14.9, -.01],
			[14.9, .19],
			[14.9, .39],
			[14.9, .59],
			[14.89, .79],
			[14.87, .99],
			[14.85, 1.19],
			[14.83, 1.39],
			[14.81, 1.59],
			[14.79, 1.79],
			[14.77, 1.98],
			[14.75, 2.18],
			[14.73, 2.38],
			[14.71, 2.58],
			[14.22, 2.78]
		]),
		top: .028,
		bottom: -.048,
		pivotMax: .1522
	},
	"madai": {
		edge: cmY([
			[15.32, -5.98],
			[14.25, -5.72],
			[13.75, -5.47],
			[13.39, -5.21],
			[13.05, -4.95],
			[12.8, -4.7],
			[12.54, -4.44],
			[12.34, -4.18],
			[12.16, -3.93],
			[11.98, -3.67],
			[11.84, -3.41],
			[11.69, -3.15],
			[11.54, -2.9],
			[11.39, -2.64],
			[11.25, -2.38],
			[11.05, -2.13],
			[10.82, -1.87],
			[10.6, -1.61],
			[10.54, -1.36],
			[10.61, -1.1],
			[10.69, -.84],
			[10.79, -.59],
			[10.91, -.33],
			[11.02, -.07],
			[11.14, .18],
			[11.27, .44],
			[11.4, .7],
			[11.53, .95],
			[11.67, 1.21],
			[11.82, 1.47],
			[11.98, 1.73],
			[12.13, 1.98],
			[12.32, 2.24],
			[12.55, 2.5],
			[12.78, 2.75],
			[13.01, 3.01],
			[13.4, 3.27],
			[13.78, 3.52],
			[14.8, 3.78]
		]),
		hinge: cmY([
			[15.7, -5.98],
			[16.48, -5.72],
			[16.48, -5.47],
			[16.48, -5.21],
			[16.48, -4.95],
			[16.48, -4.7],
			[16.48, -4.44],
			[16.48, -4.18],
			[15.14, -3.93],
			[15.03, -3.67],
			[14.98, -3.41],
			[14.95, -3.15],
			[14.92, -2.9],
			[14.9, -2.64],
			[14.9, -2.38],
			[14.9, -2.13],
			[14.9, -1.87],
			[14.9, -1.61],
			[14.9, -1.36],
			[14.9, -1.1],
			[14.9, -.84],
			[14.9, -.59],
			[14.9, -.33],
			[14.9, -.07],
			[14.9, .18],
			[14.91, .44],
			[14.94, .7],
			[14.97, .95],
			[14.99, 1.21],
			[15.02, 1.47],
			[15.05, 1.73],
			[15.08, 1.98],
			[15.11, 2.24],
			[15.21, 2.5],
			[15.31, 2.75],
			[15.41, 3.01],
			[15.58, 3.27],
			[15.75, 3.52],
			[14.99, 3.78]
		]),
		top: .038,
		bottom: -.06,
		pivotMax: .1535
	},
	"isaki": {
		edge: cmY([
			[12.17, -3.38],
			[11.92, -3.23],
			[11.68, -3.09],
			[11.44, -2.94],
			[11.19, -2.79],
			[11.05, -2.65],
			[10.9, -2.5],
			[10.77, -2.36],
			[10.69, -2.21],
			[10.6, -2.06],
			[10.51, -1.92],
			[10.45, -1.77],
			[10.39, -1.62],
			[10.33, -1.48],
			[10.27, -1.33],
			[10.21, -1.19],
			[10.16, -1.04],
			[10.1, -.89],
			[10.02, -.75],
			[9.95, -.6],
			[9.87, -.45],
			[9.77, -.31],
			[9.78, -.16],
			[10.07, -.01],
			[10.2, .13],
			[10.31, .28],
			[10.42, .42],
			[10.53, .57],
			[10.64, .72],
			[10.76, .86],
			[10.91, 1.01],
			[11.06, 1.16],
			[11.2, 1.3],
			[11.35, 1.45],
			[11.49, 1.59],
			[11.69, 1.74],
			[11.88, 1.89],
			[12.17, 2.03],
			[12.62, 2.18]
		]),
		hinge: cmY([
			[12.76, -3.38],
			[13.2, -3.23],
			[13.64, -3.09],
			[14, -2.94],
			[14, -2.79],
			[14, -2.65],
			[14, -2.5],
			[14, -2.36],
			[14, -2.21],
			[13.05, -2.06],
			[12.97, -1.92],
			[12.91, -1.77],
			[12.85, -1.62],
			[12.8, -1.48],
			[12.77, -1.33],
			[12.75, -1.19],
			[12.72, -1.04],
			[12.7, -.89],
			[12.7, -.75],
			[12.7, -.6],
			[12.7, -.45],
			[12.7, -.31],
			[12.7, -.16],
			[12.72, -.01],
			[12.74, .13],
			[12.76, .28],
			[12.78, .42],
			[12.8, .57],
			[12.81, .72],
			[12.83, .86],
			[12.85, 1.01],
			[12.87, 1.16],
			[12.89, 1.3],
			[12.91, 1.45],
			[12.96, 1.59],
			[13, 1.74],
			[13.04, 1.89],
			[13.08, 2.03],
			[12.78, 2.18]
		]),
		top: .022,
		bottom: -.034,
		pivotMax: .1313
	},
	"katakuchi": {
		edge: cmY([
			[4.06, -.78],
			[3.99, -.74],
			[3.96, -.71],
			[3.92, -.67],
			[3.89, -.64],
			[3.88, -.6],
			[3.86, -.57],
			[3.85, -.53],
			[3.85, -.49],
			[3.85, -.46],
			[3.84, -.42],
			[3.83, -.39],
			[3.82, -.35],
			[3.8, -.31],
			[3.8, -.28],
			[3.8, -.24],
			[3.8, -.21],
			[3.81, -.17],
			[3.83, -.14],
			[3.85, -.1],
			[3.86, -.06],
			[3.87, -.03],
			[3.89, .01],
			[3.9, .04],
			[3.91, .08],
			[3.93, .11],
			[3.95, .15],
			[3.97, .19],
			[4, .22],
			[4.02, .26],
			[4.05, .29],
			[4.08, .33],
			[4.12, .37],
			[4.15, .4],
			[4.19, .44],
			[4.22, .47],
			[4.28, .51],
			[4.38, .54],
			[4.49, .58]
		]),
		hinge: cmY([
			[4.31, -.78],
			[4.62, -.74],
			[4.77, -.71],
			[4.91, -.67],
			[5.04, -.64],
			[5.15, -.6],
			[5.2, -.57],
			[4.36, -.53],
			[4.34, -.49],
			[4.31, -.46],
			[4.33, -.42],
			[4.36, -.39],
			[4.4, -.35],
			[4.42, -.31],
			[4.45, -.28],
			[4.47, -.24],
			[4.5, -.21],
			[4.52, -.17],
			[4.54, -.14],
			[4.57, -.1],
			[4.59, -.06],
			[4.63, -.03],
			[4.69, .01],
			[4.74, .04],
			[4.79, .08],
			[4.85, .11],
			[4.9, .15],
			[4.91, .19],
			[4.92, .22],
			[4.94, .26],
			[4.95, .29],
			[4.95, .33],
			[4.95, .37],
			[4.95, .4],
			[4.96, .44],
			[4.97, .47],
			[4.99, .51],
			[5, .54],
			[4.91, .58]
		]),
		top: .006,
		bottom: -.008,
		pivotMax: .0487
	},
	"onagagure": {
		edge: cmY([
			[17.14, -4.38],
			[16.59, -4.19],
			[16.22, -4.01],
			[15.88, -3.82],
			[15.61, -3.64],
			[15.35, -3.45],
			[15.17, -3.27],
			[14.98, -3.08],
			[14.81, -2.89],
			[14.67, -2.71],
			[14.52, -2.52],
			[14.39, -2.34],
			[14.27, -2.15],
			[14.14, -1.96],
			[14.04, -1.78],
			[13.95, -1.59],
			[13.85, -1.41],
			[13.77, -1.22],
			[13.69, -1.04],
			[13.62, -.85],
			[13.67, -.66],
			[13.76, -.48],
			[13.86, -.29],
			[13.98, -.11],
			[14.09, .08],
			[14.18, .26],
			[14.28, .45],
			[14.37, .64],
			[14.46, .82],
			[14.55, 1.01],
			[14.65, 1.19],
			[14.75, 1.38],
			[14.86, 1.57],
			[14.97, 1.75],
			[15.1, 1.94],
			[15.24, 2.12],
			[15.52, 2.31],
			[15.89, 2.49],
			[16.5, 2.68]
		]),
		hinge: cmY([
			[17.87, -4.38],
			[18.52, -4.19],
			[18.64, -4.01],
			[18.64, -3.82],
			[18.64, -3.64],
			[18.64, -3.45],
			[18.64, -3.27],
			[17.21, -3.08],
			[17.07, -2.89],
			[16.97, -2.71],
			[16.91, -2.52],
			[16.85, -2.34],
			[16.79, -2.15],
			[16.77, -1.96],
			[16.74, -1.78],
			[16.71, -1.59],
			[16.71, -1.41],
			[16.73, -1.22],
			[16.76, -1.04],
			[16.78, -.85],
			[16.81, -.66],
			[16.86, -.48],
			[16.9, -.29],
			[16.95, -.11],
			[16.99, .08],
			[17.06, .26],
			[17.13, .45],
			[17.2, .64],
			[17.27, .82],
			[17.33, 1.01],
			[17.37, 1.19],
			[17.42, 1.38],
			[17.47, 1.57],
			[17.51, 1.75],
			[17.53, 1.94],
			[17.55, 2.12],
			[17.58, 2.31],
			[17.6, 2.49],
			[17.15, 2.68]
		]),
		top: .027,
		bottom: -.044,
		pivotMax: .1751
	},
	"isaki_young": {
		edge: cmY([
			[8.62, -2.48],
			[8.26, -2.38],
			[8.05, -2.28],
			[7.88, -2.18],
			[7.77, -2.07],
			[7.67, -1.97],
			[7.58, -1.87],
			[7.51, -1.77],
			[7.44, -1.67],
			[7.39, -1.57],
			[7.37, -1.46],
			[7.34, -1.36],
			[7.32, -1.26],
			[7.29, -1.16],
			[7.26, -1.06],
			[7.24, -.96],
			[7.21, -.85],
			[7.2, -.75],
			[7.2, -.65],
			[7.2, -.55],
			[7.17, -.45],
			[7.1, -.35],
			[7.03, -.25],
			[7.04, -.14],
			[7.12, -.04],
			[7.19, .06],
			[7.27, .16],
			[7.33, .26],
			[7.38, .36],
			[7.43, .47],
			[7.48, .57],
			[7.55, .67],
			[7.61, .77],
			[7.68, .87],
			[7.77, .97],
			[7.88, 1.08],
			[7.98, 1.18],
			[8.24, 1.28],
			[8.62, 1.38]
		]),
		hinge: cmY([
			[9.18, -2.48],
			[9.55, -2.38],
			[9.69, -2.28],
			[9.69, -2.18],
			[9.69, -2.07],
			[9.69, -1.97],
			[9.69, -1.87],
			[9.69, -1.77],
			[9.69, -1.67],
			[9.08, -1.57],
			[9.01, -1.46],
			[8.94, -1.36],
			[8.89, -1.26],
			[8.86, -1.16],
			[8.84, -1.06],
			[8.81, -.96],
			[8.8, -.85],
			[8.8, -.75],
			[8.8, -.65],
			[8.8, -.55],
			[8.8, -.45],
			[8.8, -.35],
			[8.8, -.25],
			[8.8, -.14],
			[8.8, -.04],
			[8.8, .06],
			[8.8, .16],
			[8.8, .26],
			[8.8, .36],
			[8.8, .47],
			[8.82, .57],
			[8.84, .67],
			[8.87, .77],
			[8.89, .87],
			[8.92, .97],
			[8.94, 1.08],
			[8.97, 1.18],
			[8.99, 1.28],
			[8.76, 1.38]
		]),
		top: .014,
		bottom: -.025,
		pivotMax: .0906
	},
	"kuchibuto": {
		edge: cmY([
			[14.76, -4.08],
			[13.97, -3.89],
			[13.59, -3.69],
			[13.36, -3.5],
			[13.13, -3.31],
			[12.91, -3.11],
			[12.72, -2.92],
			[12.52, -2.72],
			[12.39, -2.53],
			[12.26, -2.34],
			[12.13, -2.14],
			[12.02, -1.95],
			[11.93, -1.76],
			[11.83, -1.56],
			[11.76, -1.37],
			[11.71, -1.17],
			[11.65, -.98],
			[11.6, -.79],
			[11.6, -.59],
			[11.6, -.4],
			[11.6, -.21],
			[11.65, -.01],
			[11.71, .18],
			[11.76, .37],
			[11.83, .57],
			[11.91, .76],
			[12, .96],
			[12.08, 1.15],
			[12.18, 1.34],
			[12.29, 1.54],
			[12.4, 1.73],
			[12.52, 1.92],
			[12.68, 2.12],
			[12.84, 2.31],
			[13.01, 2.51],
			[13.35, 2.7],
			[13.69, 2.89],
			[14.13, 3.09],
			[14.96, 3.28]
		]),
		hinge: cmY([
			[15.04, -4.08],
			[15.82, -3.89],
			[15.82, -3.69],
			[15.82, -3.5],
			[15.82, -3.31],
			[15.82, -3.11],
			[15.82, -2.92],
			[14.57, -2.72],
			[14.54, -2.53],
			[14.51, -2.34],
			[14.5, -2.14],
			[14.5, -1.95],
			[14.5, -1.76],
			[14.49, -1.56],
			[14.47, -1.37],
			[14.44, -1.17],
			[14.41, -.98],
			[14.38, -.79],
			[14.36, -.59],
			[14.33, -.4],
			[14.3, -.21],
			[14.27, -.01],
			[14.25, .18],
			[14.22, .37],
			[14.21, .57],
			[14.24, .76],
			[14.27, .96],
			[14.29, 1.15],
			[14.34, 1.34],
			[14.4, 1.54],
			[14.45, 1.73],
			[14.51, 1.92],
			[14.59, 2.12],
			[14.68, 2.31],
			[14.76, 2.51],
			[14.84, 2.7],
			[14.93, 2.89],
			[15.01, 3.09],
			[15.09, 3.28]
		]),
		top: .033,
		bottom: -.041,
		pivotMax: .1482
	},
	"shibudai": {
		edge: cmY([
			[13.08, -4.18],
			[12.37, -3.99],
			[11.99, -3.79],
			[11.7, -3.6],
			[11.41, -3.41],
			[11.21, -3.21],
			[11.02, -3.02],
			[10.84, -2.82],
			[10.68, -2.63],
			[10.51, -2.44],
			[10.36, -2.24],
			[10.23, -2.05],
			[10.1, -1.86],
			[9.97, -1.66],
			[9.85, -1.47],
			[9.72, -1.27],
			[9.58, -1.08],
			[9.43, -.89],
			[9.27, -.69],
			[9.14, -.5],
			[9.02, -.31],
			[8.91, -.11],
			[9.08, .08],
			[9.26, .27],
			[9.4, .47],
			[9.53, .66],
			[9.63, .86],
			[9.72, 1.05],
			[9.81, 1.24],
			[9.88, 1.44],
			[9.94, 1.63],
			[10.03, 1.82],
			[10.27, 2.02],
			[10.52, 2.21],
			[10.91, 2.41],
			[11.4, 2.6],
			[11.98, 2.79],
			[12.56, 2.99],
			[13.38, 3.18]
		]),
		hinge: cmY([
			[13.86, -4.18],
			[14.44, -3.99],
			[14.92, -3.79],
			[14.92, -3.6],
			[14.92, -3.41],
			[14.92, -3.21],
			[13.84, -3.02],
			[13.69, -2.82],
			[13.59, -2.63],
			[13.56, -2.44],
			[13.52, -2.24],
			[13.5, -2.05],
			[13.5, -1.86],
			[13.5, -1.66],
			[13.5, -1.47],
			[13.5, -1.27],
			[13.5, -1.08],
			[13.5, -.89],
			[13.5, -.69],
			[13.5, -.5],
			[13.52, -.31],
			[13.55, -.11],
			[13.57, .08],
			[13.6, .27],
			[13.6, .47],
			[13.6, .66],
			[13.6, .86],
			[13.6, 1.05],
			[13.62, 1.24],
			[13.64, 1.44],
			[13.67, 1.63],
			[13.69, 1.82],
			[13.68, 2.02],
			[13.66, 2.21],
			[13.63, 2.41],
			[13.6, 2.6],
			[13.57, 2.79],
			[13.54, 2.99],
			[13.5, 3.18]
		]),
		top: .032,
		bottom: -.042,
		pivotMax: .1392
	},
	"shiira": {
		edge: cmY([
			[21.6, -4.78],
			[21.6, -4.6],
			[21.51, -4.43],
			[21.43, -4.25],
			[21.34, -4.08],
			[21.25, -3.9],
			[21.16, -3.73],
			[21.08, -3.55],
			[20.98, -3.38],
			[20.85, -3.2],
			[20.72, -3.03],
			[20.66, -2.85],
			[20.62, -2.68],
			[20.55, -2.5],
			[20.46, -2.33],
			[20.39, -2.15],
			[20.36, -1.98],
			[20.32, -1.8],
			[20.29, -1.63],
			[20.25, -1.45],
			[20.21, -1.27],
			[20.2, -1.1],
			[20.2, -.92],
			[20.2, -.75],
			[20.17, -.57],
			[20.12, -.4],
			[20.08, -.22],
			[20.04, -.05],
			[20.01, .13],
			[20.07, .3],
			[20.14, .48],
			[20.23, .65],
			[20.32, .83],
			[20.45, 1],
			[20.58, 1.18],
			[20.75, 1.35],
			[20.97, 1.53],
			[21.42, 1.7],
			[22.3, 1.88]
		]),
		hinge: cmY([
			[21.74, -4.78],
			[22.97, -4.6],
			[23.79, -4.43],
			[23.79, -4.25],
			[23.79, -4.08],
			[23.79, -3.9],
			[23.79, -3.73],
			[23.79, -3.55],
			[23.79, -3.38],
			[23.41, -3.2],
			[23.05, -3.03],
			[22.85, -2.85],
			[22.68, -2.68],
			[22.58, -2.5],
			[22.55, -2.33],
			[22.51, -2.15],
			[22.48, -1.98],
			[22.45, -1.8],
			[22.42, -1.63],
			[22.41, -1.45],
			[22.45, -1.27],
			[22.48, -1.1],
			[22.52, -.92],
			[22.55, -.75],
			[22.59, -.57],
			[22.61, -.4],
			[22.63, -.22],
			[22.66, -.05],
			[22.68, .13],
			[22.7, .3],
			[22.77, .48],
			[22.84, .65],
			[22.91, .83],
			[22.97, 1],
			[23.24, 1.18],
			[23.17, 1.35],
			[23.03, 1.53],
			[22.88, 1.7],
			[22.48, 1.88]
		]),
		top: .019,
		bottom: -.048,
		pivotMax: .2318
	},
	"bora": {
		edge: cmY([
			[16.22, -2.98],
			[15.79, -2.84],
			[15.52, -2.71],
			[15.25, -2.57],
			[15.04, -2.44],
			[14.9, -2.3],
			[14.78, -2.17],
			[14.69, -2.03],
			[14.6, -1.89],
			[14.53, -1.76],
			[14.46, -1.62],
			[14.4, -1.49],
			[14.36, -1.35],
			[14.33, -1.21],
			[14.29, -1.08],
			[14.26, -.94],
			[14.23, -.81],
			[14.2, -.67],
			[14.2, -.54],
			[14.2, -.4],
			[14.2, -.26],
			[14.18, -.13],
			[14.15, .01],
			[14.11, .14],
			[14.09, .28],
			[14.07, .41],
			[14.05, .55],
			[14.03, .69],
			[14.01, .82],
			[14.02, .96],
			[14.06, 1.09],
			[14.13, 1.23],
			[14.27, 1.37],
			[14.4, 1.5],
			[14.61, 1.64],
			[14.8, 1.77],
			[14.98, 1.91],
			[15.32, 2.04],
			[16.08, 2.18]
		]),
		hinge: cmY([
			[16.38, -2.98],
			[17.21, -2.84],
			[17.48, -2.71],
			[17.97, -2.57],
			[18.31, -2.44],
			[18.89, -2.3],
			[19.12, -2.17],
			[19.21, -2.03],
			[17.03, -1.89],
			[17.07, -1.76],
			[17.11, -1.62],
			[17.15, -1.49],
			[17.19, -1.35],
			[17.24, -1.21],
			[17.31, -1.08],
			[17.38, -.94],
			[17.45, -.81],
			[17.51, -.67],
			[17.58, -.54],
			[17.62, -.4],
			[17.66, -.26],
			[17.69, -.13],
			[17.73, .01],
			[17.76, .14],
			[17.79, .28],
			[17.84, .41],
			[17.89, .55],
			[17.94, .69],
			[18, .82],
			[18.05, .96],
			[18.1, 1.09],
			[18.12, 1.23],
			[18.14, 1.37],
			[18.16, 1.5],
			[18.18, 1.64],
			[18.2, 1.77],
			[17.76, 1.91],
			[17.03, 2.04],
			[16.3, 2.18]
		]),
		top: .022,
		bottom: -.03,
		pivotMax: .1809
	},
	"hirame": {
		edge: cmY([
			[19.43, -5.28],
			[18.72, -5.05],
			[18.35, -4.83],
			[17.97, -4.6],
			[17.65, -4.38],
			[17.37, -4.15],
			[17.16, -3.93],
			[16.98, -3.7],
			[16.83, -3.48],
			[16.69, -3.25],
			[16.58, -3.03],
			[16.5, -2.8],
			[16.43, -2.58],
			[16.36, -2.35],
			[16.29, -2.13],
			[16.23, -1.9],
			[16.18, -1.68],
			[16.14, -1.45],
			[16.1, -1.23],
			[16.06, -1],
			[16.01, -.77],
			[15.91, -.55],
			[15.77, -.32],
			[15.64, -.1],
			[15.5, .13],
			[15.35, .35],
			[15.12, .58],
			[15.1, .8],
			[15.33, 1.03],
			[15.55, 1.25],
			[15.75, 1.48],
			[15.88, 1.7],
			[16.04, 1.93],
			[16.32, 2.15],
			[16.63, 2.38],
			[17.01, 2.6],
			[17.69, 2.83],
			[18.39, 3.05],
			[19.46, 3.28]
		]),
		hinge: cmY([
			[21.02, -5.28],
			[21.33, -5.05],
			[21.33, -4.83],
			[21.33, -4.6],
			[21.33, -4.38],
			[21.33, -4.15],
			[21.26, -3.93],
			[20.94, -3.7],
			[20.47, -3.48],
			[19.93, -3.25],
			[19.59, -3.03],
			[19.35, -2.8],
			[19.24, -2.58],
			[19.13, -2.35],
			[19.05, -2.13],
			[18.99, -1.9],
			[18.92, -1.68],
			[18.9, -1.45],
			[18.9, -1.23],
			[18.9, -1],
			[18.93, -.77],
			[18.98, -.55],
			[19.03, -.32],
			[19.08, -.1],
			[19.13, .13],
			[19.18, .35],
			[19.23, .58],
			[19.28, .8],
			[19.35, 1.03],
			[19.43, 1.25],
			[19.52, 1.48],
			[19.6, 1.7],
			[19.7, 1.93],
			[19.79, 2.15],
			[19.89, 2.38],
			[19.99, 2.6],
			[20.08, 2.83],
			[20.18, 3.05],
			[19.66, 3.28]
		]),
		top: .033,
		bottom: -.053,
		pivotMax: .1996
	},
	"kinmedai": {
		edge: cmY([
			[12, -4.38],
			[11.32, -4.19],
			[11.02, -4],
			[10.88, -3.81],
			[10.74, -3.62],
			[10.59, -3.42],
			[10.45, -3.23],
			[10.31, -3.04],
			[10.16, -2.85],
			[10.02, -2.66],
			[9.88, -2.47],
			[9.75, -2.28],
			[9.62, -2.09],
			[9.5, -1.9],
			[9.37, -1.71],
			[9.21, -1.51],
			[9.02, -1.32],
			[8.87, -1.13],
			[8.77, -.94],
			[8.69, -.75],
			[8.64, -.56],
			[8.6, -.37],
			[8.6, -.18],
			[8.63, .01],
			[8.68, .21],
			[8.72, .4],
			[8.76, .59],
			[8.8, .78],
			[8.83, .97],
			[8.87, 1.16],
			[8.92, 1.35],
			[9, 1.54],
			[9.07, 1.73],
			[9.16, 1.92],
			[9.26, 2.12],
			[9.41, 2.31],
			[9.6, 2.5],
			[10.07, 2.69],
			[10.55, 2.88]
		]),
		hinge: cmY([
			[12.2, -4.38],
			[12.7, -4.19],
			[12.7, -4],
			[12.7, -3.81],
			[12.7, -3.62],
			[12.7, -3.42],
			[12.7, -3.23],
			[12.7, -3.04],
			[12.5, -2.85],
			[12.3, -2.66],
			[12.15, -2.47],
			[12.03, -2.28],
			[11.91, -2.09],
			[11.8, -1.9],
			[11.74, -1.71],
			[11.69, -1.51],
			[11.64, -1.32],
			[11.58, -1.13],
			[11.53, -.94],
			[11.47, -.75],
			[11.42, -.56],
			[11.38, -.37],
			[11.36, -.18],
			[11.34, .01],
			[11.31, .21],
			[11.3, .4],
			[11.3, .59],
			[11.3, .78],
			[11.3, .97],
			[11.3, 1.16],
			[11.32, 1.35],
			[11.35, 1.54],
			[11.38, 1.73],
			[11.4, 1.92],
			[11.44, 2.12],
			[11.47, 2.31],
			[11.5, 2.5],
			[11.55, 2.69],
			[11.59, 2.88]
		]),
		top: .029,
		bottom: -.044,
		pivotMax: .1183
	},
	"sanma": {
		edge: cmY([
			[10.06, -1.18],
			[9.96, -1.13],
			[9.88, -1.08],
			[9.83, -1.03],
			[9.79, -.98],
			[9.77, -.94],
			[9.74, -.89],
			[9.72, -.84],
			[9.69, -.79],
			[9.67, -.74],
			[9.65, -.69],
			[9.62, -.64],
			[9.6, -.59],
			[9.6, -.54],
			[9.6, -.49],
			[9.6, -.45],
			[9.6, -.4],
			[9.57, -.35],
			[9.55, -.3],
			[9.53, -.25],
			[9.5, -.2],
			[9.5, -.15],
			[9.5, -.1],
			[9.5, -.05],
			[9.5, -.01],
			[9.54, .04],
			[9.59, .09],
			[9.64, .14],
			[9.69, .19],
			[9.74, .24],
			[9.79, .29],
			[9.82, .34],
			[9.84, .39],
			[9.87, .44],
			[9.89, .48],
			[9.97, .53],
			[10.06, .58],
			[10.39, .63],
			[10.54, .68]
		]),
		hinge: cmY([
			[10.46, -1.18],
			[10.61, -1.13],
			[11.05, -1.08],
			[11.2, -1.03],
			[11.65, -.98],
			[11.79, -.94],
			[12.18, -.89],
			[12.18, -.84],
			[12.18, -.79],
			[12.18, -.74],
			[11.39, -.69],
			[11.34, -.64],
			[11.3, -.59],
			[11.27, -.54],
			[11.25, -.49],
			[11.22, -.45],
			[11.2, -.4],
			[11.17, -.35],
			[11.15, -.3],
			[11.12, -.25],
			[11.1, -.2],
			[11.1, -.15],
			[11.1, -.1],
			[11.1, -.05],
			[11.1, -.01],
			[11.1, .04],
			[11.1, .09],
			[11.1, .14],
			[11.1, .19],
			[11.12, .24],
			[11.14, .29],
			[11.17, .34],
			[11.19, .39],
			[11.22, .44],
			[11.24, .48],
			[11.27, .53],
			[11.29, .58],
			[11.24, .63],
			[11.14, .68]
		]),
		top: .007,
		bottom: -.012,
		pivotMax: .1143
	},
	"shimaaji": {
		edge: cmY([
			[14.25, -3.98],
			[13.83, -3.81],
			[13.59, -3.65],
			[13.38, -3.48],
			[13.21, -3.31],
			[13.04, -3.14],
			[12.88, -2.98],
			[12.71, -2.81],
			[12.57, -2.64],
			[12.49, -2.47],
			[12.4, -2.31],
			[12.32, -2.14],
			[12.25, -1.97],
			[12.18, -1.8],
			[12.11, -1.64],
			[12.05, -1.47],
			[11.98, -1.3],
			[11.91, -1.13],
			[11.85, -.97],
			[11.78, -.8],
			[11.71, -.63],
			[11.67, -.47],
			[11.62, -.3],
			[11.57, -.13],
			[11.54, .04],
			[11.7, .2],
			[11.76, .37],
			[11.81, .54],
			[11.85, .71],
			[11.89, .87],
			[11.95, 1.04],
			[12, 1.21],
			[12.06, 1.38],
			[12.14, 1.54],
			[12.31, 1.71],
			[12.52, 1.88],
			[12.77, 2.05],
			[13.03, 2.21],
			[13.36, 2.38]
		]),
		hinge: cmY([
			[14.4, -3.98],
			[15.24, -3.81],
			[15.54, -3.65],
			[15.54, -3.48],
			[15.54, -3.31],
			[15.54, -3.14],
			[15.54, -2.98],
			[15.54, -2.81],
			[15.35, -2.64],
			[14.97, -2.47],
			[14.81, -2.31],
			[14.64, -2.14],
			[14.5, -1.97],
			[14.38, -1.8],
			[14.28, -1.64],
			[14.22, -1.47],
			[14.17, -1.3],
			[14.11, -1.13],
			[14.08, -.97],
			[14.06, -.8],
			[14.03, -.63],
			[14.01, -.47],
			[14, -.3],
			[14, -.13],
			[14, .04],
			[14, .2],
			[14.02, .37],
			[14.04, .54],
			[14.06, .71],
			[14.08, .87],
			[14.11, 1.04],
			[14.13, 1.21],
			[14.16, 1.38],
			[14.19, 1.54],
			[14.23, 1.71],
			[14.28, 1.88],
			[14.33, 2.05],
			[14.38, 2.21],
			[14, 2.38]
		]),
		top: .024,
		bottom: -.04,
		pivotMax: .1454
	},
	"nodoguro": {
		edge: cmY([
			[7.74, -2.48],
			[7.37, -2.37],
			[7.03, -2.26],
			[6.87, -2.14],
			[6.7, -2.03],
			[6.53, -1.92],
			[6.41, -1.81],
			[6.3, -1.7],
			[6.24, -1.58],
			[6.19, -1.47],
			[6.13, -1.36],
			[6.07, -1.25],
			[6.02, -1.13],
			[5.96, -1.02],
			[5.91, -.91],
			[5.85, -.8],
			[5.79, -.69],
			[5.72, -.57],
			[5.64, -.46],
			[5.55, -.35],
			[5.44, -.24],
			[5.25, -.13],
			[5.16, -.01],
			[5.1, .1],
			[5.03, .21],
			[4.95, .32],
			[4.95, .43],
			[5.1, .55],
			[5.25, .66],
			[5.36, .77],
			[5.45, .88],
			[5.55, 1],
			[5.64, 1.11],
			[5.73, 1.22],
			[5.83, 1.33],
			[5.94, 1.44],
			[6.11, 1.56],
			[6.34, 1.67],
			[6.64, 1.78]
		]),
		hinge: cmY([
			[7.98, -2.48],
			[8.24, -2.37],
			[8.24, -2.26],
			[8.24, -2.14],
			[8.24, -2.03],
			[8.24, -1.92],
			[8.24, -1.81],
			[8.24, -1.7],
			[7.89, -1.58],
			[7.8, -1.47],
			[7.71, -1.36],
			[7.62, -1.25],
			[7.53, -1.13],
			[7.48, -1.02],
			[7.45, -.91],
			[7.42, -.8],
			[7.4, -.69],
			[7.37, -.57],
			[7.34, -.46],
			[7.31, -.35],
			[7.3, -.24],
			[7.3, -.13],
			[7.3, -.01],
			[7.3, .1],
			[7.3, .21],
			[7.3, .32],
			[7.32, .43],
			[7.34, .55],
			[7.35, .66],
			[7.37, .77],
			[7.38, .88],
			[7.4, 1],
			[7.4, 1.11],
			[7.4, 1.22],
			[7.4, 1.33],
			[7.41, 1.44],
			[7.44, 1.56],
			[7.47, 1.67],
			[7.5, 1.78]
		]),
		top: .018,
		bottom: -.025,
		pivotMax: .0761
	},
	"mahaze": {
		edge: cmY([
			[5.66, -1.18],
			[5.53, -1.12],
			[5.2, -1.05],
			[5.09, -.99],
			[5.02, -.92],
			[4.96, -.86],
			[4.9, -.79],
			[4.86, -.73],
			[4.83, -.66],
			[4.8, -.6],
			[4.73, -.53],
			[4.68, -.47],
			[4.65, -.4],
			[4.62, -.34],
			[4.59, -.27],
			[4.55, -.21],
			[4.52, -.14],
			[4.46, -.08],
			[4.33, -.01],
			[4.27, .05],
			[4.24, .11],
			[4.21, .18],
			[4.16, .24],
			[4.1, .31],
			[4.1, .37],
			[4.12, .44],
			[4.15, .5],
			[4.18, .57],
			[4.23, .63],
			[4.3, .7],
			[4.36, .76],
			[4.43, .83],
			[4.49, .89],
			[4.56, .96],
			[4.64, 1.02],
			[4.77, 1.09],
			[4.9, 1.15],
			[5.23, 1.22],
			[5.36, 1.28]
		]),
		hinge: cmY([
			[5.76, -1.18],
			[5.95, -1.12],
			[6.13, -1.05],
			[6.13, -.99],
			[6.13, -.92],
			[6.13, -.86],
			[6.13, -.79],
			[6.05, -.73],
			[5.92, -.66],
			[5.8, -.6],
			[5.77, -.53],
			[5.73, -.47],
			[5.7, -.4],
			[5.68, -.34],
			[5.66, -.27],
			[5.64, -.21],
			[5.61, -.14],
			[5.59, -.08],
			[5.57, -.01],
			[5.55, .05],
			[5.53, .11],
			[5.51, .18],
			[5.5, .24],
			[5.5, .31],
			[5.5, .37],
			[5.5, .44],
			[5.5, .5],
			[5.5, .57],
			[5.5, .63],
			[5.5, .7],
			[5.5, .76],
			[5.51, .83],
			[5.55, .89],
			[5.58, .96],
			[5.6, 1.02],
			[5.6, 1.09],
			[5.6, 1.15],
			[5.62, 1.22],
			[5.68, 1.28]
		]),
		top: .013,
		bottom: -.012,
		pivotMax: .0573
	},
	"kijihata": {
		edge: cmY([
			[9.52, -3.08],
			[9.06, -2.94],
			[8.72, -2.81],
			[8.45, -2.67],
			[8.19, -2.54],
			[7.97, -2.4],
			[7.78, -2.27],
			[7.69, -2.13],
			[7.59, -1.99],
			[7.46, -1.86],
			[7.32, -1.72],
			[7.22, -1.59],
			[7.13, -1.45],
			[7.04, -1.31],
			[6.95, -1.18],
			[6.86, -1.04],
			[6.77, -.91],
			[6.68, -.77],
			[6.59, -.64],
			[6.5, -.5],
			[6.41, -.36],
			[6.32, -.23],
			[6.27, -.09],
			[6.24, .04],
			[6.21, .18],
			[6.12, .31],
			[6.03, .45],
			[5.91, .59],
			[5.79, .72],
			[5.69, .86],
			[5.6, .99],
			[5.47, 1.13],
			[5.36, 1.27],
			[5.27, 1.4],
			[5.46, 1.54],
			[6.12, 1.67],
			[6.53, 1.81],
			[7, 1.94],
			[7.76, 2.08]
		]),
		hinge: cmY([
			[9.83, -3.08],
			[9.83, -2.94],
			[9.83, -2.81],
			[9.83, -2.67],
			[9.83, -2.54],
			[9.83, -2.4],
			[9.83, -2.27],
			[9.52, -2.13],
			[9.19, -1.99],
			[8.96, -1.86],
			[8.74, -1.72],
			[8.53, -1.59],
			[8.4, -1.45],
			[8.4, -1.31],
			[8.4, -1.18],
			[8.4, -1.04],
			[8.4, -.91],
			[8.4, -.77],
			[8.42, -.64],
			[8.43, -.5],
			[8.45, -.36],
			[8.46, -.23],
			[8.48, -.09],
			[8.49, .04],
			[8.54, .18],
			[8.6, .31],
			[8.66, .45],
			[8.72, .59],
			[8.78, .72],
			[8.84, .86],
			[8.9, .99],
			[8.98, 1.13],
			[9.06, 1.27],
			[9.14, 1.4],
			[9.22, 1.54],
			[9.29, 1.67],
			[9.35, 1.81],
			[9.31, 1.94],
			[9.04, 2.08]
		]),
		top: .021,
		bottom: -.031,
		pivotMax: .0908
	},
	"plush_turq": {
		edge: cmY([
			[6.92, -3.48],
			[6.39, -3.3],
			[6.07, -3.11],
			[5.8, -2.93],
			[5.56, -2.75],
			[5.44, -2.56],
			[5.34, -2.38],
			[5.25, -2.2],
			[5.16, -2.01],
			[5.07, -1.83],
			[4.99, -1.65],
			[4.94, -1.47],
			[4.9, -1.28],
			[4.86, -1.1],
			[4.82, -.92],
			[4.79, -.73],
			[4.75, -.55],
			[4.71, -.37],
			[4.7, -.18],
			[4.7, 0],
			[4.7, .18],
			[4.7, .37],
			[4.7, .55],
			[4.73, .73],
			[4.78, .92],
			[4.83, 1.1],
			[4.89, 1.28],
			[5.07, 1.47],
			[5.22, 1.65],
			[5.32, 1.83],
			[5.41, 2.01],
			[5.5, 2.2],
			[5.59, 2.38],
			[5.64, 2.56],
			[5.69, 2.75],
			[5.77, 2.93],
			[5.86, 3.11],
			[6, 3.3],
			[6.34, 3.48]
		]),
		hinge: cmY([
			[7.06, -3.48],
			[7.09, -3.3],
			[7.09, -3.11],
			[7.09, -2.93],
			[7.09, -2.75],
			[7.09, -2.56],
			[7.09, -2.38],
			[7.09, -2.2],
			[6.91, -2.01],
			[6.73, -1.83],
			[6.62, -1.65],
			[6.53, -1.47],
			[6.46, -1.28],
			[6.4, -1.1],
			[6.34, -.92],
			[6.29, -.73],
			[6.26, -.55],
			[6.23, -.37],
			[6.2, -.18],
			[6.2, 0],
			[6.2, .18],
			[6.2, .37],
			[6.2, .55],
			[6.2, .73],
			[6.23, .92],
			[6.25, 1.1],
			[6.27, 1.28],
			[6.3, 1.47],
			[6.33, 1.65],
			[6.37, 1.83],
			[6.4, 2.01],
			[6.44, 2.2],
			[6.48, 2.38],
			[6.51, 2.56],
			[6.55, 2.75],
			[6.59, 2.93],
			[6.62, 3.11],
			[6.66, 3.3],
			[6.7, 3.48]
		]),
		top: .035,
		bottom: -.035,
		pivotMax: .0661
	},
	"plush_tetra": {
		edge: cmY([
			[2.41, -.91],
			[2.34, -.86],
			[2.3, -.81],
			[2.26, -.77],
			[2.22, -.72],
			[2.19, -.67],
			[2.16, -.62],
			[2.14, -.57],
			[2.11, -.52],
			[2.09, -.48],
			[2.07, -.43],
			[2.05, -.38],
			[2.04, -.33],
			[2.02, -.28],
			[2.02, -.24],
			[2.01, -.19],
			[2.01, -.14],
			[2.01, -.09],
			[2.02, -.04],
			[2.02, .01],
			[2.03, .05],
			[2.05, .1],
			[2.06, .15],
			[2.07, .2],
			[2.08, .25],
			[2.1, .29],
			[2.11, .34],
			[2.13, .39],
			[2.14, .44],
			[2.15, .49],
			[2.17, .53],
			[2.18, .58],
			[2.19, .63],
			[2.19, .68],
			[2.2, .73],
			[2.2, .78],
			[2.2, .82],
			[2.21, .87],
			[2.21, .92]
		]),
		hinge: cmY([
			[2.6, -.91],
			[2.72, -.86],
			[2.78, -.81],
			[2.78, -.77],
			[2.78, -.72],
			[2.78, -.67],
			[2.78, -.62],
			[2.78, -.57],
			[2.7, -.52],
			[2.66, -.48],
			[2.62, -.43],
			[2.6, -.38],
			[2.58, -.33],
			[2.56, -.28],
			[2.56, -.24],
			[2.55, -.19],
			[2.55, -.14],
			[2.54, -.09],
			[2.54, -.04],
			[2.54, .01],
			[2.53, .05],
			[2.53, .1],
			[2.53, .15],
			[2.53, .2],
			[2.53, .25],
			[2.53, .29],
			[2.53, .34],
			[2.53, .39],
			[2.54, .44],
			[2.54, .49],
			[2.54, .53],
			[2.54, .58],
			[2.54, .63],
			[2.55, .68],
			[2.55, .73],
			[2.55, .78],
			[2.49, .82],
			[2.41, .87],
			[2.32, .92]
		]),
		top: .0094,
		bottom: -.0093,
		pivotMax: .026
	},
	"plush_blue": {
		edge: cmY([
			[6.22, -2.48],
			[5.78, -2.34],
			[5.49, -2.2],
			[5.14, -2.06],
			[4.92, -1.92],
			[4.77, -1.77],
			[4.63, -1.63],
			[4.56, -1.49],
			[4.52, -1.35],
			[4.47, -1.21],
			[4.42, -1.07],
			[4.38, -.93],
			[4.35, -.79],
			[4.31, -.65],
			[4.28, -.51],
			[4.24, -.36],
			[4.21, -.22],
			[4.16, -.08],
			[4.11, .06],
			[4.1, .2],
			[4.11, .34],
			[4.16, .48],
			[4.21, .62],
			[4.25, .76],
			[4.3, .91],
			[4.35, 1.05],
			[4.4, 1.19],
			[4.44, 1.33],
			[4.49, 1.47],
			[4.54, 1.61],
			[4.58, 1.75],
			[4.63, 1.89],
			[4.68, 2.03],
			[4.77, 2.17],
			[4.92, 2.32],
			[5.06, 2.46],
			[5.25, 2.6],
			[5.48, 2.74],
			[5.76, 2.88]
		]),
		hinge: cmY([
			[6.31, -2.48],
			[6.31, -2.34],
			[6.31, -2.2],
			[6.29, -2.06],
			[6.14, -1.92],
			[6.05, -1.77],
			[5.98, -1.63],
			[5.95, -1.49],
			[5.91, -1.35],
			[5.88, -1.21],
			[5.84, -1.07],
			[5.81, -.93],
			[5.77, -.79],
			[5.74, -.65],
			[5.7, -.51],
			[5.67, -.36],
			[5.63, -.22],
			[5.6, -.08],
			[5.57, .06],
			[5.54, .2],
			[5.51, .34],
			[5.5, .48],
			[5.5, .62],
			[5.5, .76],
			[5.5, .91],
			[5.52, 1.05],
			[5.55, 1.19],
			[5.57, 1.33],
			[5.59, 1.47],
			[5.62, 1.61],
			[5.65, 1.75],
			[5.68, 1.89],
			[5.71, 2.03],
			[5.73, 2.17],
			[5.76, 2.32],
			[5.79, 2.46],
			[5.85, 2.6],
			[5.92, 2.74],
			[5.99, 2.88]
		]),
		top: .029,
		bottom: -.025,
		pivotMax: .0587
	},
	"itoyori": {
		edge: cmY([
			[11.22, -2.38],
			[10.83, -2.28],
			[10.57, -2.17],
			[10.47, -2.07],
			[10.36, -1.96],
			[10.26, -1.86],
			[10.15, -1.75],
			[10.07, -1.65],
			[10, -1.55],
			[9.93, -1.44],
			[9.88, -1.34],
			[9.84, -1.23],
			[9.81, -1.13],
			[9.75, -1.03],
			[9.68, -.92],
			[9.61, -.82],
			[9.54, -.71],
			[9.47, -.61],
			[9.4, -.5],
			[9.37, -.4],
			[9.33, -.3],
			[9.29, -.19],
			[9.19, -.09],
			[9.12, .02],
			[9.21, .12],
			[9.26, .23],
			[9.31, .33],
			[9.34, .43],
			[9.38, .54],
			[9.41, .64],
			[9.45, .75],
			[9.48, .85],
			[9.52, .95],
			[9.55, 1.06],
			[9.59, 1.16],
			[9.67, 1.27],
			[9.77, 1.37],
			[10.03, 1.48],
			[10.34, 1.58]
		]),
		hinge: cmY([
			[11.66, -2.38],
			[11.97, -2.28],
			[11.97, -2.17],
			[11.97, -2.07],
			[11.97, -1.96],
			[11.97, -1.86],
			[11.97, -1.75],
			[11.97, -1.65],
			[11.74, -1.55],
			[11.54, -1.44],
			[11.44, -1.34],
			[11.38, -1.23],
			[11.34, -1.13],
			[11.31, -1.03],
			[11.27, -.92],
			[11.24, -.82],
			[11.2, -.71],
			[11.14, -.61],
			[11.07, -.5],
			[11, -.4],
			[10.97, -.3],
			[10.95, -.19],
			[10.92, -.09],
			[10.89, .02],
			[10.86, .12],
			[10.82, .23],
			[10.79, .33],
			[10.76, .43],
			[10.72, .54],
			[10.7, .64],
			[10.7, .75],
			[10.7, .85],
			[10.7, .95],
			[10.73, 1.06],
			[10.78, 1.16],
			[10.82, 1.27],
			[10.86, 1.37],
			[10.89, 1.48],
			[10.66, 1.58]
		]),
		top: .016,
		bottom: -.024,
		pivotMax: .1124
	},
	"ikanago": {
		edge: cmY([
			[4.11, -.34],
			[4.06, -.32],
			[4.02, -.3],
			[4, -.29],
			[3.98, -.27],
			[3.96, -.25],
			[3.94, -.23],
			[3.93, -.21],
			[3.91, -.19],
			[3.9, -.18],
			[3.89, -.16],
			[3.89, -.14],
			[3.88, -.12],
			[3.87, -.1],
			[3.86, -.09],
			[3.85, -.07],
			[3.84, -.05],
			[3.83, -.03],
			[3.82, -.01],
			[3.82, .01],
			[3.81, .02],
			[3.82, .04],
			[3.82, .06],
			[3.83, .08],
			[3.84, .1],
			[3.86, .11],
			[3.87, .13],
			[3.89, .15],
			[3.91, .17],
			[3.93, .19],
			[3.95, .2],
			[3.97, .22],
			[3.99, .24],
			[4.01, .26],
			[4.03, .28],
			[4.05, .3],
			[4.08, .31],
			[4.1, .33],
			[4.13, .35]
		]),
		hinge: cmY([
			[4.45, -.34],
			[4.55, -.32],
			[4.67, -.3],
			[4.67, -.29],
			[4.67, -.27],
			[4.67, -.25],
			[4.67, -.23],
			[4.61, -.21],
			[4.59, -.19],
			[4.58, -.18],
			[4.57, -.16],
			[4.56, -.14],
			[4.55, -.12],
			[4.55, -.1],
			[4.54, -.09],
			[4.54, -.07],
			[4.53, -.05],
			[4.53, -.03],
			[4.53, -.01],
			[4.52, .01],
			[4.52, .02],
			[4.51, .04],
			[4.51, .06],
			[4.51, .08],
			[4.52, .1],
			[4.52, .11],
			[4.53, .13],
			[4.53, .15],
			[4.53, .17],
			[4.53, .19],
			[4.54, .2],
			[4.54, .22],
			[4.54, .24],
			[4.54, .26],
			[4.53, .28],
			[4.53, .3],
			[4.48, .31],
			[4.42, .33],
			[4.36, .35]
		]),
		top: .0037,
		bottom: -.0036,
		pivotMax: .0463
	},
	"shirozake": {
		edge: cmY([
			[21.47, -4.88],
			[21.12, -4.67],
			[20.78, -4.47],
			[20.46, -4.26],
			[20.25, -4.05],
			[20.05, -3.85],
			[19.84, -3.64],
			[19.63, -3.43],
			[19.43, -3.23],
			[19.23, -3.02],
			[19.07, -2.81],
			[18.9, -2.6],
			[18.81, -2.4],
			[18.72, -2.19],
			[18.64, -1.98],
			[18.58, -1.78],
			[18.55, -1.57],
			[18.52, -1.36],
			[18.51, -1.16],
			[18.54, -.95],
			[18.58, -.74],
			[18.62, -.54],
			[18.68, -.33],
			[18.74, -.12],
			[18.8, .08],
			[18.85, .29],
			[18.91, .5],
			[18.97, .7],
			[19.06, .91],
			[19.18, 1.12],
			[19.3, 1.33],
			[19.42, 1.53],
			[19.54, 1.74],
			[19.65, 1.95],
			[19.77, 2.15],
			[19.96, 2.36],
			[20.17, 2.57],
			[20.45, 2.77],
			[20.86, 2.98]
		]),
		hinge: cmY([
			[21.64, -4.88],
			[22.64, -4.67],
			[23.37, -4.47],
			[24.09, -4.26],
			[24.69, -4.05],
			[25.29, -3.85],
			[25.74, -3.64],
			[24.56, -3.43],
			[24.53, -3.23],
			[24.56, -3.02],
			[24.6, -2.81],
			[24.57, -2.6],
			[24.53, -2.4],
			[24.5, -2.19],
			[24.39, -1.98],
			[24.29, -1.78],
			[24.19, -1.57],
			[24.08, -1.36],
			[23.98, -1.16],
			[23.87, -.95],
			[23.75, -.74],
			[23.64, -.54],
			[23.52, -.33],
			[23.44, -.12],
			[23.37, .08],
			[23.3, .29],
			[23.37, .5],
			[23.43, .7],
			[23.5, .91],
			[23.57, 1.12],
			[23.63, 1.33],
			[23.67, 1.53],
			[23.72, 1.74],
			[23.77, 1.95],
			[23.8, 2.15],
			[23.8, 2.36],
			[23.8, 2.57],
			[23.8, 2.77],
			[21.67, 2.98]
		]),
		top: .03,
		bottom: -.049,
		pivotMax: .2432
	},
	"sayori": {
		edge: cmY([
			[7.56, -.98],
			[7.47, -.94],
			[7.39, -.89],
			[7.3, -.85],
			[7.21, -.81],
			[7.16, -.76],
			[7.12, -.72],
			[7.07, -.67],
			[7.03, -.63],
			[6.99, -.59],
			[6.97, -.54],
			[6.95, -.5],
			[6.93, -.46],
			[6.91, -.41],
			[6.9, -.37],
			[6.9, -.32],
			[6.9, -.28],
			[6.9, -.24],
			[6.9, -.19],
			[6.9, -.15],
			[6.9, -.11],
			[6.92, -.06],
			[6.94, -.02],
			[6.96, .02],
			[6.98, .07],
			[7, .11],
			[7, .16],
			[7, .2],
			[7, .24],
			[7, .29],
			[7.03, .33],
			[7.07, .37],
			[7.14, .42],
			[7.22, .46],
			[7.31, .51],
			[7.35, .55],
			[7.39, .59],
			[7.44, .64],
			[7.48, .68]
		]),
		hinge: cmY([
			[8.18, -.98],
			[8.35, -.94],
			[8.81, -.89],
			[8.85, -.85],
			[8.89, -.81],
			[8.32, -.76],
			[8.24, -.72],
			[8.15, -.67],
			[8.06, -.63],
			[8, -.59],
			[8, -.54],
			[8, -.5],
			[7.98, -.46],
			[7.96, -.41],
			[7.93, -.37],
			[7.91, -.32],
			[7.9, -.28],
			[7.9, -.24],
			[7.9, -.19],
			[7.9, -.15],
			[7.9, -.11],
			[7.9, -.06],
			[7.9, -.02],
			[7.9, .02],
			[7.9, .07],
			[7.9, .11],
			[7.9, .16],
			[7.9, .2],
			[7.9, .24],
			[7.9, .29],
			[7.9, .33],
			[7.9, .37],
			[7.9, .42],
			[7.9, .46],
			[7.89, .51],
			[7.85, .55],
			[7.81, .59],
			[7.56, .64],
			[7.52, .68]
		]),
		top: .007,
		bottom: -.01,
		pivotMax: .0814
	},
	"nenbutsu": {
		edge: cmY([
			[2.96, -1.16],
			[2.83, -1.11],
			[2.75, -1.05],
			[2.69, -1],
			[2.64, -.95],
			[2.59, -.89],
			[2.56, -.84],
			[2.53, -.79],
			[2.49, -.73],
			[2.46, -.68],
			[2.42, -.63],
			[2.38, -.58],
			[2.36, -.52],
			[2.33, -.47],
			[2.31, -.42],
			[2.29, -.36],
			[2.27, -.31],
			[2.26, -.26],
			[2.25, -.2],
			[2.24, -.15],
			[2.23, -.1],
			[2.2, -.04],
			[2.16, .01],
			[2.09, .06],
			[2.07, .12],
			[2.08, .17],
			[2.1, .22],
			[2.13, .28],
			[2.17, .33],
			[2.2, .38],
			[2.23, .43],
			[2.27, .49],
			[2.3, .54],
			[2.34, .59],
			[2.39, .65],
			[2.45, .7],
			[2.51, .75],
			[2.59, .81],
			[2.72, .86]
		]),
		hinge: cmY([
			[3.23, -1.16],
			[3.41, -1.11],
			[3.41, -1.05],
			[3.41, -1],
			[3.41, -.95],
			[3.41, -.89],
			[3.41, -.84],
			[3.41, -.79],
			[3.32, -.73],
			[3.27, -.68],
			[3.22, -.63],
			[3.18, -.58],
			[3.15, -.52],
			[3.12, -.47],
			[3.1, -.42],
			[3.08, -.36],
			[3.06, -.31],
			[3.05, -.26],
			[3.04, -.2],
			[3.03, -.15],
			[3.03, -.1],
			[3.02, -.04],
			[3.02, .01],
			[3.02, .06],
			[3.02, .12],
			[3.03, .17],
			[3.03, .22],
			[3.04, .28],
			[3.04, .33],
			[3.05, .38],
			[3.06, .43],
			[3.07, .49],
			[3.08, .54],
			[3.08, .59],
			[3.1, .65],
			[3.11, .7],
			[3.13, .75],
			[3.13, .81],
			[3.01, .86]
		]),
		top: .0088,
		bottom: -.0118,
		pivotMax: .0316
	},
	"kyusen": {
		edge: cmY([
			[7.54, -1.78],
			[7.32, -1.71],
			[7.17, -1.63],
			[7.04, -1.56],
			[6.93, -1.49],
			[6.83, -1.42],
			[6.74, -1.34],
			[6.67, -1.27],
			[6.6, -1.2],
			[6.53, -1.13],
			[6.45, -1.05],
			[6.39, -.98],
			[6.37, -.91],
			[6.35, -.84],
			[6.32, -.76],
			[6.29, -.69],
			[6.25, -.62],
			[6.2, -.55],
			[6.15, -.47],
			[6.1, -.4],
			[6.06, -.33],
			[6.03, -.25],
			[5.99, -.18],
			[5.95, -.11],
			[5.92, -.04],
			[5.86, .04],
			[5.79, .11],
			[5.72, .18],
			[5.73, .25],
			[5.76, .33],
			[5.8, .4],
			[5.87, .47],
			[5.94, .54],
			[6.02, .62],
			[6.09, .69],
			[6.16, .76],
			[6.27, .83],
			[6.41, .91],
			[6.48, .98]
		]),
		hinge: cmY([
			[8.18, -1.78],
			[8.18, -1.71],
			[8.18, -1.63],
			[8.18, -1.56],
			[8.18, -1.49],
			[8.18, -1.42],
			[8.18, -1.34],
			[7.68, -1.27],
			[7.63, -1.2],
			[7.58, -1.13],
			[7.54, -1.05],
			[7.5, -.98],
			[7.5, -.91],
			[7.5, -.84],
			[7.5, -.76],
			[7.5, -.69],
			[7.5, -.62],
			[7.49, -.55],
			[7.47, -.47],
			[7.45, -.4],
			[7.43, -.33],
			[7.41, -.25],
			[7.4, -.18],
			[7.4, -.11],
			[7.4, -.04],
			[7.4, .04],
			[7.4, .11],
			[7.4, .18],
			[7.39, .25],
			[7.37, .33],
			[7.35, .4],
			[7.33, .47],
			[7.31, .54],
			[7.3, .62],
			[7.3, .69],
			[7.3, .76],
			[7.3, .83],
			[7.3, .91],
			[7.3, .98]
		]),
		top: .01,
		bottom: -.018,
		pivotMax: .0763
	},
	"maiwashi": {
		edge: cmY([
			[6.58, -1.38],
			[6.52, -1.32],
			[6.45, -1.25],
			[6.27, -1.19],
			[6.14, -1.12],
			[6.06, -1.06],
			[5.99, -.99],
			[5.93, -.93],
			[5.88, -.86],
			[5.85, -.8],
			[5.82, -.73],
			[5.78, -.67],
			[5.75, -.6],
			[5.72, -.54],
			[5.7, -.47],
			[5.7, -.41],
			[5.7, -.34],
			[5.7, -.28],
			[5.7, -.21],
			[5.7, -.15],
			[5.7, -.09],
			[5.7, -.02],
			[5.7, .04],
			[5.7, .11],
			[5.7, .17],
			[5.72, .24],
			[5.75, .3],
			[5.78, .37],
			[5.8, .43],
			[5.8, .5],
			[5.8, .56],
			[5.81, .63],
			[5.85, .69],
			[5.88, .76],
			[5.94, .82],
			[6.07, .89],
			[6.15, .95],
			[7.13, 1.02],
			[7.26, 1.08]
		]),
		hinge: cmY([
			[7.46, -1.38],
			[7.65, -1.32],
			[7.85, -1.25],
			[7.98, -1.19],
			[7.98, -1.12],
			[7.98, -1.06],
			[7.78, -.99],
			[7.65, -.93],
			[7.58, -.86],
			[7.55, -.8],
			[7.52, -.73],
			[7.49, -.67],
			[7.47, -.6],
			[7.45, -.54],
			[7.42, -.47],
			[7.4, -.41],
			[7.38, -.34],
			[7.36, -.28],
			[7.34, -.21],
			[7.32, -.15],
			[7.3, -.09],
			[7.27, -.02],
			[7.25, .04],
			[7.23, .11],
			[7.21, .17],
			[7.18, .24],
			[7.15, .3],
			[7.12, .37],
			[7.11, .43],
			[7.12, .5],
			[7.13, .56],
			[7.15, .63],
			[7.16, .69],
			[7.17, .76],
			[7.18, .82],
			[7.2, .89],
			[7.23, .95],
			[7.26, 1.02],
			[7.29, 1.08]
		]),
		top: .011,
		bottom: -.014,
		pivotMax: .0748
	},
	"royalgramma": {
		edge: cmY([
			[2.42, -.6],
			[2.31, -.57],
			[2.26, -.54],
			[2.21, -.51],
			[2.16, -.48],
			[2.12, -.46],
			[2.09, -.43],
			[2.06, -.4],
			[2.03, -.37],
			[2.01, -.34],
			[2, -.31],
			[1.98, -.28],
			[1.97, -.25],
			[1.95, -.22],
			[1.94, -.19],
			[1.93, -.17],
			[1.92, -.14],
			[1.91, -.11],
			[1.89, -.08],
			[1.88, -.05],
			[1.87, -.02],
			[1.85, .01],
			[1.84, .04],
			[1.82, .07],
			[1.88, .09],
			[1.9, .12],
			[1.91, .15],
			[1.92, .18],
			[1.94, .21],
			[1.95, .24],
			[1.97, .27],
			[2, .3],
			[2.02, .33],
			[2.04, .36],
			[2.06, .38],
			[2.09, .41],
			[2.12, .44],
			[2.16, .47],
			[2.22, .5]
		]),
		hinge: cmY([
			[2.56, -.6],
			[2.56, -.57],
			[2.56, -.54],
			[2.56, -.51],
			[2.51, -.48],
			[2.45, -.46],
			[2.41, -.43],
			[2.38, -.4],
			[2.36, -.37],
			[2.34, -.34],
			[2.33, -.31],
			[2.32, -.28],
			[2.31, -.25],
			[2.3, -.22],
			[2.3, -.19],
			[2.29, -.17],
			[2.29, -.14],
			[2.28, -.11],
			[2.28, -.08],
			[2.28, -.05],
			[2.28, -.02],
			[2.28, .01],
			[2.28, .04],
			[2.29, .07],
			[2.29, .09],
			[2.3, .12],
			[2.3, .15],
			[2.31, .18],
			[2.32, .21],
			[2.33, .24],
			[2.34, .27],
			[2.35, .3],
			[2.36, .33],
			[2.37, .36],
			[2.38, .38],
			[2.39, .41],
			[2.4, .44],
			[2.41, .47],
			[2.39, .5]
		]),
		top: .0052,
		bottom: -.0062,
		pivotMax: .0239
	},
	"debasuzume": {
		edge: cmY([
			[2.52, -.64],
			[2.43, -.61],
			[2.37, -.58],
			[2.33, -.56],
			[2.3, -.53],
			[2.27, -.5],
			[2.24, -.47],
			[2.21, -.45],
			[2.19, -.42],
			[2.17, -.39],
			[2.15, -.36],
			[2.14, -.34],
			[2.12, -.31],
			[2.11, -.28],
			[2.09, -.25],
			[2.08, -.23],
			[2.07, -.2],
			[2.05, -.17],
			[2.03, -.14],
			[2.01, -.11],
			[1.99, -.09],
			[1.97, -.06],
			[1.96, -.03],
			[1.97, -0],
			[1.99, .02],
			[2.01, .05],
			[2.03, .08],
			[2.04, .11],
			[2.05, .13],
			[2.06, .16],
			[2.07, .19],
			[2.08, .22],
			[2.09, .24],
			[2.1, .27],
			[2.12, .3],
			[2.15, .33],
			[2.19, .35],
			[2.24, .38],
			[2.35, .41]
		]),
		hinge: cmY([
			[2.72, -.64],
			[2.72, -.61],
			[2.72, -.58],
			[2.72, -.56],
			[2.72, -.53],
			[2.62, -.5],
			[2.58, -.47],
			[2.56, -.45],
			[2.54, -.42],
			[2.53, -.39],
			[2.52, -.36],
			[2.51, -.34],
			[2.5, -.31],
			[2.5, -.28],
			[2.49, -.25],
			[2.49, -.23],
			[2.48, -.2],
			[2.48, -.17],
			[2.48, -.14],
			[2.48, -.11],
			[2.48, -.09],
			[2.48, -.06],
			[2.48, -.03],
			[2.48, -0],
			[2.48, .02],
			[2.48, .05],
			[2.48, .08],
			[2.49, .11],
			[2.49, .13],
			[2.49, .16],
			[2.49, .19],
			[2.49, .22],
			[2.5, .24],
			[2.5, .27],
			[2.5, .3],
			[2.51, .33],
			[2.5, .35],
			[2.49, .38],
			[2.48, .41]
		]),
		top: .0043,
		bottom: -.0066,
		pivotMax: .0255
	},
	"amago": {
		edge: cmY([
			[6.96, -1.58],
			[6.83, -1.52],
			[6.7, -1.45],
			[6.57, -1.39],
			[6.44, -1.32],
			[6.31, -1.26],
			[6.2, -1.19],
			[6.16, -1.13],
			[6.13, -1.06],
			[6.1, -1],
			[6.03, -.93],
			[5.98, -.87],
			[5.95, -.8],
			[5.92, -.74],
			[5.89, -.67],
			[5.85, -.61],
			[5.82, -.54],
			[5.82, -.48],
			[5.89, -.41],
			[5.9, -.35],
			[5.9, -.29],
			[5.9, -.22],
			[5.94, -.16],
			[6, -.09],
			[6.04, -.03],
			[6.07, .04],
			[6.1, .1],
			[6.13, .17],
			[6.17, .23],
			[6.2, .3],
			[6.23, .36],
			[6.26, .43],
			[6.3, .49],
			[6.36, .56],
			[6.42, .62],
			[6.49, .69],
			[6.55, .75],
			[6.72, .82],
			[6.78, .88]
		]),
		hinge: cmY([
			[7.06, -1.58],
			[7.25, -1.52],
			[7.6, -1.45],
			[7.73, -1.39],
			[7.78, -1.32],
			[7.78, -1.26],
			[7.67, -1.19],
			[7.48, -1.13],
			[7.38, -1.06],
			[7.35, -1],
			[7.32, -.93],
			[7.24, -.87],
			[7.11, -.8],
			[7.1, -.74],
			[7.1, -.67],
			[7.1, -.61],
			[7.08, -.54],
			[7.06, -.48],
			[7.04, -.41],
			[7.02, -.35],
			[7.01, -.29],
			[7.04, -.22],
			[7.07, -.16],
			[7.1, -.09],
			[7.1, -.03],
			[7.1, .04],
			[7.1, .1],
			[7.1, .17],
			[7.1, .23],
			[7.1, .3],
			[7.13, .36],
			[7.16, .43],
			[7.2, .49],
			[7.2, .56],
			[7.2, .62],
			[7.2, .69],
			[7.2, .75],
			[7.18, .82],
			[7.12, .88]
		]),
		top: .009,
		bottom: -.016,
		pivotMax: .0728
	},
	"koi_showa": {
		edge: cmY([
			[19.14, -4.78],
			[18.64, -4.6],
			[18.14, -4.41],
			[17.76, -4.23],
			[17.5, -4.05],
			[17.25, -3.86],
			[17.01, -3.68],
			[16.8, -3.5],
			[16.61, -3.31],
			[16.45, -3.13],
			[16.31, -2.95],
			[16.18, -2.77],
			[16.09, -2.58],
			[16, -2.4],
			[15.92, -2.22],
			[15.84, -2.03],
			[15.76, -1.85],
			[15.67, -1.67],
			[15.6, -1.48],
			[15.6, -1.3],
			[15.6, -1.12],
			[15.6, -.93],
			[15.6, -.75],
			[15.6, -.57],
			[15.64, -.38],
			[15.7, -.2],
			[15.76, -.02],
			[15.82, .17],
			[15.88, .35],
			[15.98, .53],
			[16.09, .71],
			[16.2, .9],
			[16.27, 1.08],
			[16.35, 1.26],
			[16.45, 1.45],
			[16.63, 1.63],
			[16.81, 1.81],
			[17, 2],
			[17.36, 2.18]
		]),
		hinge: cmY([
			[20.67, -4.78],
			[21.06, -4.6],
			[21.06, -4.41],
			[19.99, -4.23],
			[19.76, -4.05],
			[19.63, -3.86],
			[19.54, -3.68],
			[19.45, -3.5],
			[19.37, -3.31],
			[19.31, -3.13],
			[19.25, -2.95],
			[19.19, -2.77],
			[19.13, -2.58],
			[19.1, -2.4],
			[19.1, -2.22],
			[19.1, -2.03],
			[19.1, -1.85],
			[19.1, -1.67],
			[19.1, -1.48],
			[19.1, -1.3],
			[19.1, -1.12],
			[19.1, -.93],
			[19.1, -.75],
			[19.1, -.57],
			[19.1, -.38],
			[19.15, -.2],
			[19.2, -.02],
			[19.24, .17],
			[19.29, .35],
			[19.34, .53],
			[19.4, .71],
			[19.47, .9],
			[19.52, 1.08],
			[19.55, 1.26],
			[19.59, 1.45],
			[19.27, 1.63],
			[18.76, 1.81],
			[18.21, 2],
			[17.46, 2.18]
		]),
		top: .022,
		bottom: -.048,
		pivotMax: .1968
	},
	"kamatsuka": {
		edge: cmY([
			[5.86, -.88],
			[5.77, -.84],
			[5.59, -.79],
			[5.55, -.75],
			[5.51, -.71],
			[5.46, -.66],
			[5.42, -.62],
			[5.37, -.57],
			[5.33, -.53],
			[5.19, -.49],
			[5.14, -.44],
			[5.1, -.4],
			[5.1, -.36],
			[5.1, -.31],
			[5.07, -.27],
			[5.02, -.22],
			[5, -.18],
			[5, -.14],
			[5, -.09],
			[5, -.05],
			[5, -.01],
			[5.02, .04],
			[5.04, .08],
			[5.06, .12],
			[5.08, .17],
			[5.1, .21],
			[5.1, .26],
			[5.1, .3],
			[5.14, .34],
			[5.19, .39],
			[5.23, .43],
			[5.27, .47],
			[5.32, .52],
			[5.36, .56],
			[5.41, .61],
			[5.45, .65],
			[5.49, .69],
			[5.54, .74],
			[5.58, .78]
		]),
		hinge: cmY([
			[5.92, -.88],
			[5.96, -.84],
			[6.46, -.79],
			[6.46, -.75],
			[6.46, -.71],
			[6.46, -.66],
			[6.46, -.62],
			[6.25, -.57],
			[6.16, -.53],
			[6.09, -.49],
			[6.07, -.44],
			[6.05, -.4],
			[6.03, -.36],
			[6.01, -.31],
			[5.98, -.27],
			[5.96, -.22],
			[5.94, -.18],
			[5.92, -.14],
			[5.9, -.09],
			[5.88, -.05],
			[5.87, -.01],
			[5.85, .04],
			[5.84, .08],
			[5.83, .12],
			[5.81, .17],
			[5.8, .21],
			[5.8, .26],
			[5.8, .3],
			[5.8, .34],
			[5.8, .39],
			[5.82, .43],
			[5.84, .47],
			[5.86, .52],
			[5.88, .56],
			[5.9, .61],
			[5.9, .65],
			[5.9, .69],
			[5.9, .74],
			[5.9, .78]
		]),
		top: .008,
		bottom: -.009,
		pivotMax: .0604
	},
	"shimadojou": {
		edge: cmY([
			[3.55, -.42],
			[3.49, -.4],
			[3.46, -.37],
			[3.43, -.35],
			[3.41, -.33],
			[3.38, -.3],
			[3.37, -.28],
			[3.36, -.26],
			[3.35, -.23],
			[3.35, -.21],
			[3.35, -.19],
			[3.35, -.16],
			[3.35, -.14],
			[3.35, -.12],
			[3.36, -.09],
			[3.36, -.07],
			[3.37, -.05],
			[3.37, -.02],
			[3.38, 0],
			[3.38, .02],
			[3.39, .05],
			[3.4, .07],
			[3.4, .1],
			[3.41, .12],
			[3.42, .14],
			[3.43, .17],
			[3.45, .19],
			[3.46, .21],
			[3.48, .24],
			[3.5, .26],
			[3.51, .28],
			[3.53, .31],
			[3.54, .33],
			[3.56, .35],
			[3.59, .38],
			[3.61, .4],
			[3.64, .42],
			[3.66, .45],
			[3.71, .47]
		]),
		hinge: cmY([
			[3.85, -.42],
			[3.97, -.4],
			[4.1, -.37],
			[4.18, -.35],
			[4.18, -.33],
			[4.18, -.3],
			[4.01, -.28],
			[3.96, -.26],
			[3.94, -.23],
			[3.92, -.21],
			[3.91, -.19],
			[3.9, -.16],
			[3.89, -.14],
			[3.88, -.12],
			[3.87, -.09],
			[3.86, -.07],
			[3.86, -.05],
			[3.85, -.02],
			[3.85, 0],
			[3.84, .02],
			[3.84, .05],
			[3.84, .07],
			[3.83, .1],
			[3.82, .12],
			[3.82, .14],
			[3.81, .17],
			[3.81, .19],
			[3.8, .21],
			[3.8, .24],
			[3.8, .26],
			[3.8, .28],
			[3.8, .31],
			[3.8, .33],
			[3.81, .35],
			[3.81, .38],
			[3.82, .4],
			[3.83, .42],
			[3.84, .45],
			[3.85, .47]
		]),
		top: .0049,
		bottom: -.0044,
		pivotMax: .0393
	},
	"oyanirami": {
		edge: cmY([
			[3.48, -1.38],
			[3.42, -1.32],
			[3.17, -1.27],
			[3.11, -1.21],
			[3.08, -1.15],
			[3.05, -1.1],
			[3.02, -1.04],
			[2.98, -.98],
			[2.93, -.93],
			[2.87, -.87],
			[2.81, -.81],
			[2.75, -.75],
			[2.7, -.7],
			[2.67, -.64],
			[2.64, -.58],
			[2.61, -.53],
			[2.57, -.47],
			[2.51, -.41],
			[2.48, -.36],
			[2.45, -.3],
			[2.42, -.24],
			[2.4, -.19],
			[2.4, -.13],
			[2.37, -.07],
			[2.32, -.02],
			[2.3, .04],
			[2.3, .1],
			[2.35, .15],
			[2.4, .21],
			[2.4, .27],
			[2.4, .33],
			[2.4, .38],
			[2.44, .44],
			[2.5, .5],
			[2.55, .55],
			[2.72, .61],
			[2.83, .67],
			[3.12, .72],
			[3.18, .78]
		]),
		hinge: cmY([
			[3.92, -1.38],
			[3.92, -1.32],
			[3.92, -1.27],
			[3.92, -1.21],
			[3.92, -1.15],
			[3.92, -1.1],
			[3.92, -1.04],
			[3.69, -.98],
			[3.66, -.93],
			[3.63, -.87],
			[3.61, -.81],
			[3.58, -.75],
			[3.55, -.7],
			[3.52, -.64],
			[3.5, -.58],
			[3.5, -.53],
			[3.5, -.47],
			[3.5, -.41],
			[3.5, -.36],
			[3.5, -.3],
			[3.5, -.24],
			[3.5, -.19],
			[3.5, -.13],
			[3.5, -.07],
			[3.5, -.02],
			[3.5, .04],
			[3.5, .1],
			[3.5, .15],
			[3.5, .21],
			[3.5, .27],
			[3.51, .33],
			[3.53, .38],
			[3.55, .44],
			[3.57, .5],
			[3.58, .55],
			[3.6, .61],
			[3.57, .67],
			[3.54, .72],
			[3.51, .78]
		]),
		top: .008,
		bottom: -.014,
		pivotMax: .0362
	},
	"koi_kohaku": {
		edge: cmY([
			[17.7, -4.78],
			[17.04, -4.59],
			[16.68, -4.41],
			[16.43, -4.22],
			[16.24, -4.04],
			[16.05, -3.85],
			[15.83, -3.67],
			[15.6, -3.48],
			[15.44, -3.29],
			[15.32, -3.11],
			[15.21, -2.92],
			[15.1, -2.74],
			[14.99, -2.55],
			[14.89, -2.36],
			[14.81, -2.18],
			[14.74, -1.99],
			[14.68, -1.81],
			[14.63, -1.62],
			[14.58, -1.44],
			[14.54, -1.25],
			[14.51, -1.06],
			[14.56, -.88],
			[14.6, -.69],
			[14.65, -.51],
			[14.69, -.32],
			[14.77, -.14],
			[14.84, .05],
			[14.92, .24],
			[15.01, .42],
			[15.1, .61],
			[15.2, .79],
			[15.29, .98],
			[15.38, 1.17],
			[15.51, 1.35],
			[15.65, 1.54],
			[15.76, 1.72],
			[15.85, 1.91],
			[16.09, 2.09],
			[17.26, 2.28]
		]),
		hinge: cmY([
			[18.02, -4.78],
			[19.22, -4.59],
			[19.77, -4.41],
			[20.12, -4.22],
			[20.12, -4.04],
			[20.12, -3.85],
			[19.79, -3.67],
			[19.38, -3.48],
			[19.23, -3.29],
			[19.07, -3.11],
			[18.92, -2.92],
			[18.82, -2.74],
			[18.73, -2.55],
			[18.63, -2.36],
			[18.54, -2.18],
			[18.47, -1.99],
			[18.41, -1.81],
			[18.36, -1.62],
			[18.3, -1.44],
			[18.25, -1.25],
			[18.2, -1.06],
			[18.2, -.88],
			[18.2, -.69],
			[18.2, -.51],
			[18.2, -.32],
			[18.2, -.14],
			[18.2, .05],
			[18.23, .24],
			[18.28, .42],
			[18.33, .61],
			[18.37, .79],
			[18.43, .98],
			[18.5, 1.17],
			[18.57, 1.35],
			[18.64, 1.54],
			[18.68, 1.72],
			[18.49, 1.91],
			[18.21, 2.09],
			[17.6, 2.28]
		]),
		top: .023,
		bottom: -.048,
		pivotMax: .1887
	},
	"nijimasu": {
		edge: cmY([
			[10.22, -2.18],
			[9.84, -2.08],
			[9.56, -1.98],
			[9.38, -1.88],
			[9.28, -1.78],
			[9.19, -1.69],
			[9.09, -1.59],
			[8.97, -1.49],
			[8.79, -1.39],
			[8.74, -1.29],
			[8.7, -1.19],
			[8.66, -1.09],
			[8.63, -.99],
			[8.6, -.89],
			[8.6, -.79],
			[8.6, -.7],
			[8.6, -.6],
			[8.63, -.5],
			[8.65, -.4],
			[8.67, -.3],
			[8.7, -.2],
			[8.73, -.1],
			[8.77, -0],
			[8.8, .1],
			[8.83, .19],
			[8.86, .29],
			[8.9, .39],
			[8.96, .49],
			[9.03, .59],
			[9.09, .69],
			[9.16, .79],
			[9.22, .89],
			[9.29, .99],
			[9.36, 1.09],
			[9.42, 1.18],
			[9.49, 1.28],
			[9.66, 1.38],
			[9.94, 1.48],
			[10.24, 1.58]
		]),
		hinge: cmY([
			[11.08, -2.18],
			[11.48, -2.08],
			[11.85, -1.98],
			[11.89, -1.88],
			[11.89, -1.78],
			[11.59, -1.69],
			[11.49, -1.59],
			[11.38, -1.49],
			[11.23, -1.39],
			[11.1, -1.29],
			[11.06, -1.19],
			[11.03, -1.09],
			[11, -.99],
			[10.95, -.89],
			[10.9, -.79],
			[10.87, -.7],
			[10.83, -.6],
			[10.8, -.5],
			[10.8, -.4],
			[10.8, -.3],
			[10.8, -.2],
			[10.8, -.1],
			[10.8, -0],
			[10.8, .1],
			[10.8, .19],
			[10.82, .29],
			[10.85, .39],
			[10.87, .49],
			[10.9, .59],
			[10.9, .69],
			[10.9, .79],
			[10.9, .89],
			[10.9, .99],
			[10.9, 1.09],
			[10.9, 1.18],
			[10.9, 1.28],
			[10.9, 1.38],
			[10.66, 1.48],
			[10.36, 1.58]
		]),
		top: .016,
		bottom: -.022,
		pivotMax: .1114
	},
	"oikawa_male": {
		edge: cmY([
			[4.76, -1.08],
			[4.66, -1.03],
			[4.48, -.98],
			[4.43, -.93],
			[4.37, -.87],
			[4.32, -.82],
			[4.3, -.77],
			[4.3, -.72],
			[4.27, -.67],
			[4.22, -.62],
			[4.2, -.56],
			[4.2, -.51],
			[4.2, -.46],
			[4.2, -.41],
			[4.2, -.36],
			[4.2, -.31],
			[4.2, -.25],
			[4.2, -.2],
			[4.2, -.15],
			[4.2, -.1],
			[4.2, -.05],
			[4.2, 0],
			[4.25, .05],
			[4.3, .11],
			[4.33, .16],
			[4.35, .21],
			[4.38, .26],
			[4.41, .31],
			[4.46, .36],
			[4.5, .42],
			[4.5, .47],
			[4.5, .52],
			[4.5, .57],
			[4.52, .62],
			[4.57, .67],
			[4.63, .73],
			[4.68, .78],
			[4.73, .83],
			[4.78, .88]
		]),
		hinge: cmY([
			[5.34, -1.08],
			[5.44, -1.03],
			[5.52, -.98],
			[5.57, -.93],
			[5.76, -.87],
			[5.76, -.82],
			[5.64, -.77],
			[5.54, -.72],
			[5.5, -.67],
			[5.5, -.62],
			[5.46, -.56],
			[5.41, -.51],
			[5.36, -.46],
			[5.31, -.41],
			[5.3, -.36],
			[5.3, -.31],
			[5.3, -.25],
			[5.3, -.2],
			[5.3, -.15],
			[5.3, -.1],
			[5.3, -.05],
			[5.3, 0],
			[5.3, .05],
			[5.3, .11],
			[5.3, .16],
			[5.3, .21],
			[5.3, .26],
			[5.29, .31],
			[5.24, .36],
			[5.2, .42],
			[5.2, .47],
			[5.2, .52],
			[5.2, .57],
			[5.19, .62],
			[5.18, .67],
			[5.16, .73],
			[5.14, .78],
			[5.12, .83],
			[5.11, .88]
		]),
		top: .009,
		bottom: -.011,
		pivotMax: .0541
	},
	"oikawa_male2": {
		edge: cmY([
			[4.76, -1.08],
			[4.66, -1.03],
			[4.48, -.98],
			[4.43, -.93],
			[4.37, -.87],
			[4.32, -.82],
			[4.3, -.77],
			[4.3, -.72],
			[4.27, -.67],
			[4.22, -.62],
			[4.2, -.56],
			[4.2, -.51],
			[4.2, -.46],
			[4.2, -.41],
			[4.2, -.36],
			[4.2, -.31],
			[4.2, -.25],
			[4.2, -.2],
			[4.2, -.15],
			[4.2, -.1],
			[4.2, -.05],
			[4.2, 0],
			[4.25, .05],
			[4.3, .11],
			[4.33, .16],
			[4.35, .21],
			[4.38, .26],
			[4.41, .31],
			[4.46, .36],
			[4.5, .42],
			[4.5, .47],
			[4.5, .52],
			[4.5, .57],
			[4.52, .62],
			[4.57, .67],
			[4.63, .73],
			[4.68, .78],
			[4.73, .83],
			[4.78, .88]
		]),
		hinge: cmY([
			[5.34, -1.08],
			[5.44, -1.03],
			[5.52, -.98],
			[5.57, -.93],
			[5.76, -.87],
			[5.76, -.82],
			[5.64, -.77],
			[5.54, -.72],
			[5.5, -.67],
			[5.5, -.62],
			[5.46, -.56],
			[5.41, -.51],
			[5.36, -.46],
			[5.31, -.41],
			[5.3, -.36],
			[5.3, -.31],
			[5.3, -.25],
			[5.3, -.2],
			[5.3, -.15],
			[5.3, -.1],
			[5.3, -.05],
			[5.3, 0],
			[5.3, .05],
			[5.3, .11],
			[5.3, .16],
			[5.3, .21],
			[5.3, .26],
			[5.29, .31],
			[5.24, .36],
			[5.2, .42],
			[5.2, .47],
			[5.2, .52],
			[5.2, .57],
			[5.19, .62],
			[5.18, .67],
			[5.16, .73],
			[5.14, .78],
			[5.12, .83],
			[5.11, .88]
		]),
		top: .009,
		bottom: -.011,
		pivotMax: .0541
	},
	"oikawa_female": {
		edge: cmY([
			[4.06, -.73],
			[4, -.7],
			[3.95, -.67],
			[3.9, -.63],
			[3.85, -.6],
			[3.79, -.57],
			[3.74, -.54],
			[3.71, -.51],
			[3.68, -.48],
			[3.65, -.44],
			[3.63, -.41],
			[3.61, -.38],
			[3.6, -.35],
			[3.58, -.32],
			[3.57, -.28],
			[3.55, -.25],
			[3.54, -.22],
			[3.52, -.19],
			[3.5, -.16],
			[3.5, -.12],
			[3.5, -.09],
			[3.5, -.06],
			[3.51, -.03],
			[3.53, 0],
			[3.54, .03],
			[3.56, .07],
			[3.57, .1],
			[3.58, .13],
			[3.59, .16],
			[3.6, .19],
			[3.61, .23],
			[3.63, .26],
			[3.64, .29],
			[3.67, .32],
			[3.7, .35],
			[3.73, .38],
			[3.8, .42],
			[3.89, .45],
			[3.96, .48]
		]),
		hinge: cmY([
			[4.24, -.73],
			[4.31, -.7],
			[4.4, -.67],
			[4.48, -.63],
			[4.54, -.6],
			[4.59, -.57],
			[4.59, -.54],
			[4.59, -.51],
			[4.4, -.48],
			[4.34, -.44],
			[4.27, -.41],
			[4.24, -.38],
			[4.22, -.35],
			[4.21, -.32],
			[4.19, -.28],
			[4.18, -.25],
			[4.17, -.22],
			[4.16, -.19],
			[4.15, -.16],
			[4.15, -.12],
			[4.15, -.09],
			[4.15, -.06],
			[4.15, -.03],
			[4.15, 0],
			[4.15, .03],
			[4.15, .07],
			[4.15, .1],
			[4.16, .13],
			[4.18, .16],
			[4.2, .19],
			[4.21, .23],
			[4.23, .26],
			[4.24, .29],
			[4.28, .32],
			[4.33, .35],
			[4.38, .38],
			[4.37, .42],
			[4.3, .45],
			[4.21, .48]
		]),
		top: .005,
		bottom: -.0075,
		pivotMax: .0431
	},
	"ayu": {
		edge: cmY([
			[5.66, -1.08],
			[5.57, -1.04],
			[5.49, -.99],
			[5.45, -.95],
			[5.41, -.91],
			[5.36, -.86],
			[5.32, -.82],
			[5.3, -.77],
			[5.3, -.73],
			[5.29, -.69],
			[5.24, -.64],
			[5.2, -.6],
			[5.16, -.56],
			[5.11, -.51],
			[5.1, -.47],
			[5.1, -.42],
			[5.1, -.38],
			[5.1, -.34],
			[5.1, -.29],
			[5.1, -.25],
			[5.1, -.21],
			[5.1, -.16],
			[5.1, -.12],
			[5.12, -.08],
			[5.17, -.03],
			[5.2, .01],
			[5.2, .06],
			[5.2, .1],
			[5.24, .14],
			[5.29, .19],
			[5.33, .23],
			[5.37, .27],
			[5.41, .32],
			[5.43, .36],
			[5.45, .41],
			[5.47, .45],
			[5.5, .49],
			[5.57, .54],
			[5.66, .58]
		]),
		hinge: cmY([
			[6.04, -1.08],
			[6.13, -1.04],
			[6.51, -.99],
			[6.55, -.95],
			[6.59, -.91],
			[6.6, -.86],
			[6.6, -.82],
			[6.27, -.77],
			[6.23, -.73],
			[6.19, -.69],
			[6.14, -.64],
			[6.1, -.6],
			[6.06, -.56],
			[6.01, -.51],
			[6, -.47],
			[6, -.42],
			[6, -.38],
			[6, -.34],
			[6, -.29],
			[6, -.25],
			[6, -.21],
			[6, -.16],
			[6, -.12],
			[6, -.08],
			[6, -.03],
			[6.01, .01],
			[6.03, .06],
			[6.05, .1],
			[6.07, .14],
			[6.09, .19],
			[6.1, .23],
			[6.1, .27],
			[6.1, .32],
			[6.1, .36],
			[6.11, .41],
			[6.15, .45],
			[6.19, .49],
			[5.83, .54],
			[5.74, .58]
		]),
		top: .006,
		bottom: -.011,
		pivotMax: .062
	},
	"medaka": {
		edge: cmY([
			[1.17, -.24],
			[1.15, -.23],
			[1.14, -.22],
			[1.12, -.21],
			[1.1, -.2],
			[1.09, -.19],
			[1.08, -.18],
			[1.08, -.16],
			[1.07, -.15],
			[1.06, -.14],
			[1.06, -.13],
			[1.05, -.12],
			[1.05, -.11],
			[1.04, -.1],
			[1.04, -.09],
			[1.03, -.08],
			[1.03, -.07],
			[1.03, -.06],
			[1.03, -.05],
			[1.02, -.04],
			[1.02, -.02],
			[1.02, -.01],
			[1.02, -0],
			[1.02, .01],
			[1.02, .02],
			[1.02, .03],
			[1.03, .04],
			[1.03, .05],
			[1.03, .06],
			[1.04, .07],
			[1.04, .08],
			[1.05, .09],
			[1.05, .11],
			[1.06, .12],
			[1.07, .13],
			[1.08, .14],
			[1.09, .15],
			[1.1, .16],
			[1.12, .17]
		]),
		hinge: cmY([
			[1.37, -.24],
			[1.39, -.23],
			[1.4, -.22],
			[1.4, -.21],
			[1.4, -.2],
			[1.4, -.19],
			[1.4, -.18],
			[1.4, -.16],
			[1.38, -.15],
			[1.36, -.14],
			[1.34, -.13],
			[1.33, -.12],
			[1.31, -.11],
			[1.3, -.1],
			[1.3, -.09],
			[1.29, -.08],
			[1.29, -.07],
			[1.28, -.06],
			[1.28, -.05],
			[1.28, -.04],
			[1.28, -.02],
			[1.28, -.01],
			[1.28, -0],
			[1.28, .01],
			[1.28, .02],
			[1.28, .03],
			[1.28, .04],
			[1.28, .05],
			[1.28, .06],
			[1.28, .07],
			[1.28, .08],
			[1.28, .09],
			[1.29, .11],
			[1.29, .12],
			[1.29, .13],
			[1.29, .14],
			[1.29, .15],
			[1.28, .16],
			[1.28, .17]
		]),
		top: .0019,
		bottom: -.0026,
		pivotMax: .0132
	},
	"motsugo": {
		edge: cmY([
			[2.65, -.53],
			[2.59, -.51],
			[2.55, -.48],
			[2.52, -.46],
			[2.49, -.44],
			[2.47, -.42],
			[2.44, -.39],
			[2.42, -.37],
			[2.4, -.35],
			[2.39, -.32],
			[2.38, -.3],
			[2.37, -.28],
			[2.36, -.26],
			[2.35, -.23],
			[2.35, -.21],
			[2.36, -.19],
			[2.37, -.16],
			[2.37, -.14],
			[2.38, -.12],
			[2.39, -.1],
			[2.4, -.07],
			[2.41, -.05],
			[2.42, -.03],
			[2.43, -0],
			[2.44, .02],
			[2.45, .04],
			[2.46, .07],
			[2.47, .09],
			[2.49, .11],
			[2.5, .13],
			[2.51, .16],
			[2.52, .18],
			[2.54, .2],
			[2.55, .23],
			[2.57, .25],
			[2.59, .27],
			[2.61, .29],
			[2.64, .32],
			[2.67, .34]
		]),
		hinge: cmY([
			[2.98, -.53],
			[3.06, -.51],
			[3.14, -.48],
			[3.15, -.46],
			[3.15, -.44],
			[3.15, -.42],
			[3.15, -.39],
			[3.15, -.37],
			[3.15, -.35],
			[2.98, -.32],
			[2.97, -.3],
			[2.95, -.28],
			[2.93, -.26],
			[2.92, -.23],
			[2.91, -.21],
			[2.9, -.19],
			[2.89, -.16],
			[2.88, -.14],
			[2.87, -.12],
			[2.86, -.1],
			[2.86, -.07],
			[2.85, -.05],
			[2.84, -.03],
			[2.84, -0],
			[2.83, .02],
			[2.83, .04],
			[2.84, .07],
			[2.84, .09],
			[2.85, .11],
			[2.85, .13],
			[2.86, .16],
			[2.87, .18],
			[2.87, .2],
			[2.88, .23],
			[2.89, .25],
			[2.9, .27],
			[2.91, .29],
			[2.87, .32],
			[2.8, .34]
		]),
		top: .0036,
		bottom: -.0055,
		pivotMax: .0295
	},
	"ginbuna": {
		edge: cmY([
			[7.15, -1.98],
			[6.84, -1.89],
			[6.67, -1.8],
			[6.53, -1.7],
			[6.4, -1.61],
			[6.29, -1.52],
			[6.16, -1.43],
			[6.01, -1.33],
			[5.74, -1.24],
			[5.65, -1.15],
			[5.59, -1.06],
			[5.55, -.96],
			[5.52, -.87],
			[5.5, -.78],
			[5.5, -.69],
			[5.5, -.59],
			[5.5, -.5],
			[5.5, -.41],
			[5.5, -.32],
			[5.5, -.23],
			[5.5, -.13],
			[5.5, -.04],
			[5.51, .05],
			[5.53, .14],
			[5.55, .24],
			[5.59, .33],
			[5.64, .42],
			[5.69, .51],
			[5.75, .61],
			[5.82, .7],
			[5.88, .79],
			[5.94, .88],
			[6.03, .98],
			[6.12, 1.07],
			[6.2, 1.16],
			[6.26, 1.25],
			[6.33, 1.35],
			[6.4, 1.44],
			[6.54, 1.53]
		]),
		hinge: cmY([
			[7.32, -1.98],
			[7.66, -1.89],
			[7.96, -1.8],
			[8.19, -1.7],
			[8.28, -1.61],
			[8.28, -1.52],
			[8.28, -1.43],
			[8.28, -1.33],
			[8.1, -1.24],
			[7.95, -1.15],
			[7.86, -1.06],
			[7.8, -.96],
			[7.74, -.87],
			[7.69, -.78],
			[7.65, -.69],
			[7.62, -.59],
			[7.59, -.5],
			[7.57, -.41],
			[7.56, -.32],
			[7.54, -.23],
			[7.52, -.13],
			[7.51, -.04],
			[7.51, .05],
			[7.52, .14],
			[7.54, .24],
			[7.55, .33],
			[7.57, .42],
			[7.59, .51],
			[7.6, .61],
			[7.62, .7],
			[7.64, .79],
			[7.66, .88],
			[7.7, .98],
			[7.74, 1.07],
			[7.55, 1.16],
			[7.24, 1.25],
			[7.01, 1.35],
			[6.78, 1.44],
			[6.63, 1.53]
		]),
		top: .0155,
		bottom: -.02,
		pivotMax: .0778
	},
	"yamame": {
		edge: cmY([
			[6.86, -1.28],
			[6.75, -1.22],
			[6.63, -1.17],
			[6.52, -1.11],
			[6.45, -1.05],
			[6.39, -1],
			[6.28, -.94],
			[6.18, -.88],
			[6.13, -.83],
			[6.08, -.77],
			[6.06, -.71],
			[6.03, -.65],
			[6, -.6],
			[6, -.54],
			[6, -.48],
			[6, -.43],
			[6, -.37],
			[6, -.31],
			[6, -.26],
			[6, -.2],
			[6, -.14],
			[6.01, -.09],
			[6.04, -.03],
			[6.06, .03],
			[6.09, .08],
			[6.12, .14],
			[6.15, .2],
			[6.18, .25],
			[6.21, .31],
			[6.27, .37],
			[6.31, .43],
			[6.34, .48],
			[6.37, .54],
			[6.4, .6],
			[6.43, .65],
			[6.45, .71],
			[6.48, .77],
			[6.55, .82],
			[6.66, .88]
		]),
		hinge: cmY([
			[7.36, -1.28],
			[7.53, -1.22],
			[7.62, -1.17],
			[7.62, -1.11],
			[7.62, -1.05],
			[7.2, -1],
			[7.14, -.94],
			[7.09, -.88],
			[7.06, -.83],
			[7.03, -.77],
			[7.01, -.71],
			[6.95, -.65],
			[6.9, -.6],
			[6.87, -.54],
			[6.84, -.48],
			[6.81, -.43],
			[6.8, -.37],
			[6.8, -.31],
			[6.8, -.26],
			[6.8, -.2],
			[6.83, -.14],
			[6.86, -.09],
			[6.89, -.03],
			[6.9, .03],
			[6.9, .08],
			[6.9, .14],
			[6.9, .2],
			[6.93, .25],
			[6.96, .31],
			[6.98, .37],
			[7.03, .43],
			[7.08, .48],
			[7.1, .54],
			[7.1, .6],
			[7.07, .65],
			[7.05, .71],
			[7.02, .77],
			[6.95, .82],
			[6.84, .88]
		]),
		top: .009,
		bottom: -.013,
		pivotMax: .0712
	},
	"blackbass": {
		edge: cmY([
			[10.98, -3.38],
			[10.32, -3.23],
			[9.95, -3.08],
			[9.65, -2.93],
			[9.37, -2.77],
			[9.18, -2.62],
			[8.99, -2.47],
			[8.84, -2.32],
			[8.71, -2.17],
			[8.59, -2.02],
			[8.48, -1.86],
			[8.39, -1.71],
			[8.3, -1.56],
			[8.21, -1.41],
			[8.14, -1.26],
			[8.08, -1.11],
			[8.02, -.95],
			[7.95, -.8],
			[7.88, -.65],
			[7.8, -.5],
			[7.72, -.35],
			[7.65, -.2],
			[7.56, -.05],
			[7.46, .11],
			[7.36, .26],
			[7.26, .41],
			[7.23, .56],
			[7.31, .71],
			[7.46, .86],
			[7.62, 1.02],
			[7.82, 1.17],
			[8.01, 1.32],
			[8.13, 1.47],
			[8.24, 1.62],
			[8.37, 1.77],
			[8.53, 1.93],
			[8.68, 2.08],
			[8.87, 2.23],
			[9.07, 2.38]
		]),
		hinge: cmY([
			[11.82, -3.38],
			[12.06, -3.23],
			[12.06, -3.08],
			[12.06, -2.93],
			[11.83, -2.77],
			[11.46, -2.62],
			[11.3, -2.47],
			[11.19, -2.32],
			[11.09, -2.17],
			[11.03, -2.02],
			[10.97, -1.86],
			[10.91, -1.71],
			[10.88, -1.56],
			[10.85, -1.41],
			[10.83, -1.26],
			[10.8, -1.11],
			[10.76, -.95],
			[10.73, -.8],
			[10.69, -.65],
			[10.65, -.5],
			[10.61, -.35],
			[10.61, -.2],
			[10.64, -.05],
			[10.66, .11],
			[10.68, .26],
			[10.7, .41],
			[10.75, .56],
			[10.79, .71],
			[10.83, .86],
			[10.88, 1.02],
			[10.92, 1.17],
			[10.97, 1.32],
			[11.02, 1.47],
			[11.07, 1.62],
			[11.11, 1.77],
			[11.15, 1.93],
			[11.18, 2.08],
			[11.06, 2.23],
			[10.22, 2.38]
		]),
		top: .024,
		bottom: -.034,
		pivotMax: .1119
	},
	"oscar": {
		edge: cmY([
			[8.32, -2.98],
			[7.94, -2.86],
			[7.75, -2.73],
			[7.52, -2.61],
			[7.28, -2.49],
			[7.1, -2.37],
			[6.94, -2.24],
			[6.82, -2.12],
			[6.77, -2],
			[6.73, -1.88],
			[6.67, -1.75],
			[6.59, -1.63],
			[6.51, -1.51],
			[6.46, -1.39],
			[6.42, -1.26],
			[6.38, -1.14],
			[6.34, -1.02],
			[6.3, -.9],
			[6.22, -.77],
			[6.13, -.65],
			[6.06, -.53],
			[6, -.4],
			[5.94, -.28],
			[5.9, -.16],
			[5.9, -.04],
			[5.9, .09],
			[5.95, .21],
			[6.01, .33],
			[6.05, .45],
			[6.09, .58],
			[6.2, .7],
			[6.32, .82],
			[6.44, .94],
			[6.57, 1.07],
			[6.69, 1.19],
			[6.81, 1.31],
			[6.89, 1.43],
			[6.97, 1.56],
			[7.24, 1.68]
		]),
		hinge: cmY([
			[9.36, -2.98],
			[9.52, -2.86],
			[9.52, -2.73],
			[9.52, -2.61],
			[9.52, -2.49],
			[9.52, -2.37],
			[9.52, -2.24],
			[9.52, -2.12],
			[9.52, -2],
			[9.44, -1.88],
			[9.27, -1.75],
			[9.16, -1.63],
			[9.09, -1.51],
			[9.01, -1.39],
			[8.94, -1.26],
			[8.88, -1.14],
			[8.83, -1.02],
			[8.78, -.9],
			[8.73, -.77],
			[8.69, -.65],
			[8.67, -.53],
			[8.65, -.4],
			[8.63, -.28],
			[8.61, -.16],
			[8.61, -.04],
			[8.63, .09],
			[8.64, .21],
			[8.66, .33],
			[8.68, .45],
			[8.7, .58],
			[8.68, .7],
			[8.64, .82],
			[8.61, .94],
			[8.58, 1.07],
			[8.55, 1.19],
			[8.52, 1.31],
			[8.4, 1.43],
			[8.03, 1.56],
			[7.66, 1.68]
		]),
		top: .017,
		bottom: -.03,
		pivotMax: .089
	},
	"cardinal": {
		edge: cmY([
			[1.42, -.28],
			[1.4, -.27],
			[1.38, -.26],
			[1.36, -.24],
			[1.35, -.23],
			[1.34, -.22],
			[1.33, -.21],
			[1.32, -.19],
			[1.31, -.18],
			[1.3, -.17],
			[1.3, -.16],
			[1.29, -.14],
			[1.29, -.13],
			[1.28, -.12],
			[1.28, -.11],
			[1.28, -.09],
			[1.28, -.08],
			[1.28, -.07],
			[1.28, -.06],
			[1.28, -.04],
			[1.28, -.03],
			[1.28, -.02],
			[1.29, -.01],
			[1.29, 0],
			[1.29, .02],
			[1.3, .03],
			[1.3, .04],
			[1.31, .05],
			[1.31, .07],
			[1.32, .08],
			[1.32, .09],
			[1.33, .1],
			[1.33, .12],
			[1.34, .13],
			[1.34, .14],
			[1.35, .15],
			[1.36, .17],
			[1.37, .18],
			[1.38, .19]
		]),
		hinge: cmY([
			[1.63, -.28],
			[1.63, -.27],
			[1.63, -.26],
			[1.63, -.24],
			[1.63, -.23],
			[1.56, -.22],
			[1.55, -.21],
			[1.54, -.19],
			[1.53, -.18],
			[1.52, -.17],
			[1.51, -.16],
			[1.51, -.14],
			[1.5, -.13],
			[1.5, -.12],
			[1.5, -.11],
			[1.49, -.09],
			[1.49, -.08],
			[1.49, -.07],
			[1.49, -.06],
			[1.48, -.04],
			[1.48, -.03],
			[1.48, -.02],
			[1.48, -.01],
			[1.48, 0],
			[1.48, .02],
			[1.48, .03],
			[1.49, .04],
			[1.49, .05],
			[1.49, .07],
			[1.49, .08],
			[1.49, .09],
			[1.5, .1],
			[1.5, .12],
			[1.5, .13],
			[1.51, .14],
			[1.51, .15],
			[1.52, .17],
			[1.52, .18],
			[1.5, .19]
		]),
		top: .0021,
		bottom: -.003,
		pivotMax: .0153
	},
	"neontetra": {
		edge: cmY([
			[1.22, -.28],
			[1.2, -.27],
			[1.18, -.26],
			[1.16, -.25],
			[1.15, -.23],
			[1.14, -.22],
			[1.13, -.21],
			[1.12, -.2],
			[1.11, -.19],
			[1.11, -.18],
			[1.1, -.16],
			[1.1, -.15],
			[1.09, -.14],
			[1.09, -.13],
			[1.09, -.12],
			[1.09, -.11],
			[1.09, -.09],
			[1.1, -.08],
			[1.1, -.07],
			[1.1, -.06],
			[1.11, -.05],
			[1.11, -.04],
			[1.11, -.03],
			[1.11, -.01],
			[1.12, -0],
			[1.12, .01],
			[1.13, .02],
			[1.13, .03],
			[1.14, .04],
			[1.14, .06],
			[1.15, .07],
			[1.16, .08],
			[1.16, .09],
			[1.17, .1],
			[1.17, .11],
			[1.19, .13],
			[1.2, .14],
			[1.21, .15],
			[1.22, .16]
		]),
		hinge: cmY([
			[1.39, -.28],
			[1.42, -.27],
			[1.42, -.26],
			[1.42, -.25],
			[1.42, -.23],
			[1.36, -.22],
			[1.34, -.21],
			[1.32, -.2],
			[1.32, -.19],
			[1.31, -.18],
			[1.31, -.16],
			[1.31, -.15],
			[1.3, -.14],
			[1.3, -.13],
			[1.3, -.12],
			[1.29, -.11],
			[1.29, -.09],
			[1.29, -.08],
			[1.29, -.07],
			[1.29, -.06],
			[1.29, -.05],
			[1.29, -.04],
			[1.29, -.03],
			[1.29, -.01],
			[1.29, -0],
			[1.29, .01],
			[1.3, .02],
			[1.3, .03],
			[1.3, .04],
			[1.31, .06],
			[1.31, .07],
			[1.31, .08],
			[1.32, .09],
			[1.32, .1],
			[1.32, .11],
			[1.32, .13],
			[1.33, .14],
			[1.33, .15],
			[1.31, .16]
		]),
		top: .0018,
		bottom: -.003,
		pivotMax: .0134
	},
	"ramynose": {
		edge: cmY([
			[1.56, -.31],
			[1.53, -.29],
			[1.5, -.28],
			[1.48, -.26],
			[1.47, -.25],
			[1.46, -.23],
			[1.45, -.21],
			[1.44, -.2],
			[1.43, -.18],
			[1.42, -.17],
			[1.41, -.15],
			[1.41, -.13],
			[1.4, -.12],
			[1.4, -.1],
			[1.4, -.09],
			[1.4, -.07],
			[1.4, -.05],
			[1.4, -.04],
			[1.4, -.02],
			[1.4, -.01],
			[1.4, .01],
			[1.4, .03],
			[1.41, .04],
			[1.41, .06],
			[1.41, .08],
			[1.41, .09],
			[1.42, .11],
			[1.42, .12],
			[1.42, .14],
			[1.42, .16],
			[1.43, .17],
			[1.43, .19],
			[1.44, .2],
			[1.44, .22],
			[1.45, .24],
			[1.46, .25],
			[1.46, .27],
			[1.47, .28],
			[1.49, .3]
		]),
		hinge: cmY([
			[1.76, -.31],
			[1.79, -.29],
			[1.79, -.28],
			[1.79, -.26],
			[1.79, -.25],
			[1.68, -.23],
			[1.67, -.21],
			[1.66, -.2],
			[1.65, -.18],
			[1.64, -.17],
			[1.63, -.15],
			[1.63, -.13],
			[1.62, -.12],
			[1.62, -.1],
			[1.62, -.09],
			[1.62, -.07],
			[1.62, -.05],
			[1.62, -.04],
			[1.62, -.02],
			[1.62, -.01],
			[1.63, .01],
			[1.63, .03],
			[1.63, .04],
			[1.63, .06],
			[1.64, .08],
			[1.64, .09],
			[1.65, .11],
			[1.65, .12],
			[1.65, .14],
			[1.65, .16],
			[1.65, .17],
			[1.65, .19],
			[1.65, .2],
			[1.65, .22],
			[1.65, .24],
			[1.64, .25],
			[1.64, .27],
			[1.63, .28],
			[1.61, .3]
		]),
		top: .0032,
		bottom: -.0033,
		pivotMax: .0168
	},
	"pandacory": {
		edge: cmY([
			[1.56, -.48],
			[1.5, -.45],
			[1.47, -.42],
			[1.44, -.4],
			[1.36, -.37],
			[1.29, -.34],
			[1.26, -.31],
			[1.18, -.28],
			[1.16, -.26],
			[1.13, -.23],
			[1.1, -.2],
			[1.07, -.17],
			[1.05, -.15],
			[1.05, -.12],
			[1.05, -.09],
			[1.05, -.06],
			[1.05, -.03],
			[1.05, -.01],
			[1.05, .02],
			[1.05, .05],
			[1.05, .08],
			[1.05, .11],
			[1.07, .13],
			[1.08, .16],
			[1.09, .19],
			[1.12, .22],
			[1.15, .25],
			[1.15, .27],
			[1.15, .3],
			[1.15, .33],
			[1.16, .36],
			[1.18, .38],
			[1.21, .41],
			[1.24, .44],
			[1.26, .47],
			[1.27, .5],
			[1.29, .52],
			[1.36, .55],
			[1.44, .58]
		]),
		hinge: cmY([
			[1.77, -.48],
			[1.8, -.45],
			[1.81, -.42],
			[1.81, -.4],
			[1.81, -.37],
			[1.81, -.34],
			[1.81, -.31],
			[1.81, -.28],
			[1.81, -.26],
			[1.81, -.23],
			[1.8, -.2],
			[1.77, -.17],
			[1.75, -.15],
			[1.73, -.12],
			[1.72, -.09],
			[1.71, -.06],
			[1.69, -.03],
			[1.68, -.01],
			[1.66, .02],
			[1.65, .05],
			[1.62, .08],
			[1.6, .11],
			[1.6, .13],
			[1.6, .16],
			[1.6, .19],
			[1.6, .22],
			[1.6, .25],
			[1.6, .27],
			[1.6, .3],
			[1.6, .33],
			[1.6, .36],
			[1.58, .38],
			[1.57, .41],
			[1.55, .44],
			[1.54, .47],
			[1.53, .5],
			[1.53, .52],
			[1.52, .55],
			[1.51, .58]
		]),
		top: .006,
		bottom: -.005,
		pivotMax: .0169
	},
	"urumeiwashi": {
		edge: cmY([
			[7.06, -1.18],
			[6.94, -1.12],
			[6.82, -1.06],
			[6.7, -1],
			[6.67, -.94],
			[6.64, -.88],
			[6.61, -.82],
			[6.56, -.76],
			[6.5, -.7],
			[6.47, -.64],
			[6.44, -.59],
			[6.41, -.53],
			[6.4, -.47],
			[6.4, -.41],
			[6.4, -.35],
			[6.4, -.29],
			[6.4, -.23],
			[6.4, -.17],
			[6.4, -.11],
			[6.4, -.05],
			[6.4, .01],
			[6.43, .07],
			[6.46, .13],
			[6.49, .19],
			[6.52, .25],
			[6.55, .31],
			[6.58, .37],
			[6.61, .43],
			[6.63, .49],
			[6.65, .54],
			[6.67, .6],
			[6.69, .66],
			[6.71, .72],
			[6.74, .78],
			[6.77, .84],
			[6.8, .9],
			[6.86, .96],
			[6.96, 1.02],
			[7.14, 1.08]
		]),
		hinge: cmY([
			[7.86, -1.18],
			[8.04, -1.12],
			[8.42, -1.06],
			[8.6, -1],
			[8.77, -.94],
			[8.77, -.88],
			[8.77, -.82],
			[8.77, -.76],
			[8.77, -.7],
			[8.7, -.64],
			[8.57, -.59],
			[8.45, -.53],
			[8.38, -.47],
			[8.35, -.41],
			[8.32, -.35],
			[8.29, -.29],
			[8.26, -.23],
			[8.23, -.17],
			[8.2, -.11],
			[8.2, -.05],
			[8.2, .01],
			[8.2, .07],
			[8.2, .13],
			[8.2, .19],
			[8.2, .25],
			[8.2, .31],
			[8.23, .37],
			[8.26, .43],
			[8.29, .49],
			[8.32, .54],
			[8.35, .6],
			[8.38, .66],
			[8.4, .72],
			[8.4, .78],
			[8.4, .84],
			[8.4, .9],
			[8.34, .96],
			[7.84, 1.02],
			[7.66, 1.08]
		]),
		top: .011,
		bottom: -.012,
		pivotMax: .085
	},
	"kibinago": {
		edge: cmY([
			[3.11, -.42],
			[3.08, -.4],
			[3.05, -.39],
			[3.03, -.37],
			[3.01, -.35],
			[3, -.34],
			[2.98, -.32],
			[2.96, -.3],
			[2.95, -.29],
			[2.94, -.27],
			[2.94, -.25],
			[2.93, -.23],
			[2.93, -.22],
			[2.92, -.2],
			[2.91, -.18],
			[2.91, -.17],
			[2.91, -.15],
			[2.9, -.13],
			[2.9, -.12],
			[2.9, -.1],
			[2.91, -.08],
			[2.91, -.07],
			[2.92, -.05],
			[2.93, -.03],
			[2.94, -.02],
			[2.95, 0],
			[2.95, .02],
			[2.96, .03],
			[2.97, .05],
			[2.98, .07],
			[2.99, .09],
			[3, .1],
			[3.01, .12],
			[3.03, .14],
			[3.04, .15],
			[3.06, .17],
			[3.09, .19],
			[3.12, .2],
			[3.15, .22]
		]),
		hinge: cmY([
			[3.48, -.42],
			[3.53, -.4],
			[3.53, -.39],
			[3.53, -.37],
			[3.53, -.35],
			[3.53, -.34],
			[3.52, -.32],
			[3.49, -.3],
			[3.48, -.29],
			[3.46, -.27],
			[3.44, -.25],
			[3.43, -.23],
			[3.42, -.22],
			[3.41, -.2],
			[3.4, -.18],
			[3.39, -.17],
			[3.39, -.15],
			[3.38, -.13],
			[3.37, -.12],
			[3.36, -.1],
			[3.36, -.08],
			[3.35, -.07],
			[3.35, -.05],
			[3.34, -.03],
			[3.34, -.02],
			[3.34, 0],
			[3.34, .02],
			[3.34, .03],
			[3.34, .05],
			[3.34, .07],
			[3.35, .09],
			[3.35, .1],
			[3.36, .12],
			[3.36, .14],
			[3.37, .15],
			[3.37, .17],
			[3.38, .19],
			[3.39, .2],
			[3.41, .22]
		]),
		top: .0024,
		bottom: -.0044,
		pivotMax: .0345
	},
	"gonzui": {
		edge: cmY([
			[4.58, -.78],
			[4.54, -.74],
			[4.51, -.71],
			[4.47, -.67],
			[4.44, -.64],
			[4.4, -.6],
			[4.28, -.57],
			[4.26, -.53],
			[4.25, -.49],
			[4.23, -.46],
			[4.21, -.42],
			[4.2, -.39],
			[4.2, -.35],
			[4.2, -.31],
			[4.18, -.28],
			[4.14, -.24],
			[4.11, -.21],
			[4.07, -.17],
			[4.04, -.14],
			[4, -.1],
			[3.96, -.06],
			[3.93, -.03],
			[3.9, .01],
			[3.9, .04],
			[3.9, .08],
			[3.91, .11],
			[3.95, .15],
			[3.99, .19],
			[4, .22],
			[4, .26],
			[4, .29],
			[4.03, .33],
			[4.07, .37],
			[4.1, .4],
			[4.14, .44],
			[4.17, .47],
			[4.31, .51],
			[4.34, .54],
			[4.38, .58]
		]),
		hinge: cmY([
			[4.99, -.78],
			[4.99, -.74],
			[4.99, -.71],
			[4.99, -.67],
			[4.99, -.64],
			[4.99, -.6],
			[4.99, -.57],
			[4.99, -.53],
			[4.98, -.49],
			[4.91, -.46],
			[4.84, -.42],
			[4.79, -.39],
			[4.75, -.35],
			[4.71, -.31],
			[4.7, -.28],
			[4.7, -.24],
			[4.7, -.21],
			[4.67, -.17],
			[4.64, -.14],
			[4.6, -.1],
			[4.6, -.06],
			[4.6, -.03],
			[4.6, .01],
			[4.6, .04],
			[4.6, .08],
			[4.6, .11],
			[4.6, .15],
			[4.6, .19],
			[4.62, .22],
			[4.66, .26],
			[4.69, .29],
			[4.7, .33],
			[4.7, .37],
			[4.7, .4],
			[4.7, .44],
			[4.7, .47],
			[4.71, .51],
			[4.74, .54],
			[4.78, .58]
		]),
		top: .006,
		bottom: -.008,
		pivotMax: .048
	},
	"kagokakidai": {
		edge: cmY([
			[4.66, -1.58],
			[4.53, -1.52],
			[4.4, -1.45],
			[4.29, -1.39],
			[4.22, -1.32],
			[4.16, -1.26],
			[4.1, -1.19],
			[4.06, -1.13],
			[4.03, -1.06],
			[4, -1],
			[3.98, -.93],
			[3.96, -.87],
			[3.93, -.8],
			[3.91, -.74],
			[3.85, -.67],
			[3.72, -.61],
			[3.67, -.54],
			[3.64, -.48],
			[3.61, -.41],
			[3.55, -.35],
			[3.5, -.29],
			[3.5, -.22],
			[3.5, -.16],
			[3.5, -.09],
			[3.5, -.03],
			[3.54, .04],
			[3.6, .1],
			[3.63, .17],
			[3.67, .23],
			[3.7, .3],
			[3.76, .36],
			[3.83, .43],
			[3.89, .49],
			[3.96, .56],
			[4.04, .62],
			[4.17, .69],
			[4.4, .75],
			[4.82, .82],
			[4.88, .88]
		]),
		hinge: cmY([
			[5.34, -1.58],
			[5.4, -1.52],
			[5.4, -1.45],
			[5.4, -1.39],
			[5.4, -1.32],
			[5.4, -1.26],
			[5.4, -1.19],
			[5.4, -1.13],
			[5.26, -1.06],
			[5.2, -1],
			[5.13, -.93],
			[5.07, -.87],
			[5, -.8],
			[5, -.74],
			[5, -.67],
			[5, -.61],
			[4.99, -.54],
			[4.97, -.48],
			[4.95, -.41],
			[4.94, -.35],
			[4.92, -.29],
			[4.91, -.22],
			[4.9, -.16],
			[4.9, -.09],
			[4.9, -.03],
			[4.9, .04],
			[4.9, .1],
			[4.9, .17],
			[4.9, .23],
			[4.9, .3],
			[4.9, .36],
			[4.9, .43],
			[4.9, .49],
			[4.9, .56],
			[4.9, .62],
			[4.9, .69],
			[4.9, .75],
			[4.9, .82],
			[4.9, .88]
		]),
		top: .009,
		bottom: -.016,
		pivotMax: .0505
	},
	"umazurahagi": {
		edge: cmY([
			[8.14, -1.18],
			[7.85, -1.07],
			[7.68, -.95],
			[7.54, -.84],
			[7.42, -.72],
			[7.31, -.61],
			[7.19, -.49],
			[7.09, -.38],
			[7.03, -.26],
			[6.97, -.15],
			[6.92, -.03],
			[6.86, .08],
			[6.8, .2],
			[6.74, .31],
			[6.69, .43],
			[6.63, .54],
			[6.6, .66],
			[6.67, .77],
			[6.7, .89],
			[6.7, 1],
			[6.7, 1.11],
			[6.7, 1.23],
			[6.7, 1.34],
			[6.7, 1.46],
			[6.7, 1.57],
			[6.73, 1.69],
			[6.77, 1.8],
			[6.8, 1.92],
			[6.8, 2.03],
			[6.8, 2.15],
			[6.82, 2.26],
			[6.86, 2.38],
			[6.9, 2.49],
			[6.94, 2.61],
			[6.97, 2.72],
			[7.02, 2.84],
			[7.1, 2.95],
			[7.18, 3.07],
			[7.44, 3.18]
		]),
		hinge: cmY([
			[8.26, -1.18],
			[8.6, -1.07],
			[8.67, -.95],
			[8.67, -.84],
			[8.67, -.72],
			[8.61, -.61],
			[8.49, -.49],
			[8.39, -.38],
			[8.33, -.26],
			[8.27, -.15],
			[8.22, -.03],
			[8.16, .08],
			[8.1, .2],
			[8.04, .31],
			[7.99, .43],
			[7.93, .54],
			[7.87, .66],
			[7.81, .77],
			[7.78, .89],
			[7.75, 1],
			[7.72, 1.11],
			[7.69, 1.23],
			[7.66, 1.34],
			[7.64, 1.46],
			[7.61, 1.57],
			[7.58, 1.69],
			[7.55, 1.8],
			[7.52, 1.92],
			[7.49, 2.03],
			[7.46, 2.15],
			[7.43, 2.26],
			[7.41, 2.38],
			[7.4, 2.49],
			[7.4, 2.61],
			[7.4, 2.72],
			[7.41, 2.84],
			[7.44, 2.95],
			[7.47, 3.07],
			[7.5, 3.18]
		]),
		top: .032,
		bottom: -.012,
		pivotMax: .0797
	},
	"kuromutsu": {
		edge: cmY([
			[12.35, -3.58],
			[11.95, -3.42],
			[11.55, -3.26],
			[11.3, -3.1],
			[11.14, -2.94],
			[10.98, -2.78],
			[10.78, -2.62],
			[10.58, -2.46],
			[10.44, -2.3],
			[10.35, -2.14],
			[10.25, -1.99],
			[10.16, -1.83],
			[10.06, -1.67],
			[9.96, -1.51],
			[9.86, -1.35],
			[9.74, -1.19],
			[9.62, -1.03],
			[9.55, -.87],
			[9.48, -.71],
			[9.42, -.55],
			[9.33, -.39],
			[9.22, -.23],
			[9.11, -.07],
			[9.01, .09],
			[9.15, .25],
			[9.27, .41],
			[9.38, .57],
			[9.44, .73],
			[9.5, .89],
			[9.61, 1.04],
			[9.73, 1.2],
			[9.86, 1.36],
			[10.02, 1.52],
			[10.18, 1.68],
			[10.34, 1.84],
			[10.58, 2],
			[10.86, 2.16],
			[11.16, 2.32],
			[11.72, 2.48]
		]),
		hinge: cmY([
			[13.56, -3.58],
			[14.04, -3.42],
			[14.18, -3.26],
			[14.18, -3.1],
			[14.18, -2.94],
			[14.18, -2.78],
			[14.18, -2.62],
			[14.18, -2.46],
			[13.11, -2.3],
			[12.98, -2.14],
			[12.86, -1.99],
			[12.78, -1.83],
			[12.72, -1.67],
			[12.67, -1.51],
			[12.62, -1.35],
			[12.6, -1.19],
			[12.6, -1.03],
			[12.6, -.87],
			[12.6, -.71],
			[12.6, -.55],
			[12.6, -.39],
			[12.63, -.23],
			[12.65, -.07],
			[12.68, .09],
			[12.71, .25],
			[12.73, .41],
			[12.76, .57],
			[12.79, .73],
			[12.82, .89],
			[12.85, 1.04],
			[12.88, 1.2],
			[12.91, 1.36],
			[12.94, 1.52],
			[12.98, 1.68],
			[13.01, 1.84],
			[13.03, 2],
			[13.05, 2.16],
			[13.07, 2.32],
			[13.1, 2.48]
		]),
		top: .025,
		bottom: -.036,
		pivotMax: .1318
	},
	"ishigakidai": {
		edge: cmY([
			[14.6, -4.56],
			[14.05, -4.36],
			[13.76, -4.16],
			[13.56, -3.96],
			[13.32, -3.76],
			[13.07, -3.55],
			[12.85, -3.35],
			[12.65, -3.15],
			[12.46, -2.95],
			[12.3, -2.75],
			[12.14, -2.55],
			[12, -2.35],
			[11.86, -2.15],
			[11.73, -1.95],
			[11.58, -1.75],
			[11.42, -1.54],
			[11.27, -1.34],
			[11.17, -1.14],
			[11.07, -.94],
			[10.98, -.74],
			[10.9, -.54],
			[10.82, -.34],
			[10.75, -.14],
			[10.74, .06],
			[10.88, .27],
			[11.02, .47],
			[11.18, .67],
			[11.28, .87],
			[11.38, 1.07],
			[11.47, 1.27],
			[11.55, 1.47],
			[11.63, 1.67],
			[11.71, 1.87],
			[11.79, 2.07],
			[11.98, 2.28],
			[12.18, 2.48],
			[12.38, 2.68],
			[12.66, 2.88],
			[13.14, 3.08]
		]),
		hinge: cmY([
			[14.67, -4.56],
			[14.67, -4.36],
			[14.67, -4.16],
			[14.67, -3.96],
			[14.24, -3.76],
			[13.97, -3.55],
			[13.79, -3.35],
			[13.64, -3.15],
			[13.58, -2.95],
			[13.55, -2.75],
			[13.52, -2.55],
			[13.5, -2.35],
			[13.5, -2.15],
			[13.5, -1.95],
			[13.5, -1.75],
			[13.5, -1.54],
			[13.5, -1.34],
			[13.5, -1.14],
			[13.5, -.94],
			[13.5, -.74],
			[13.5, -.54],
			[13.5, -.34],
			[13.5, -.14],
			[13.5, .06],
			[13.51, .27],
			[13.53, .47],
			[13.54, .67],
			[13.55, .87],
			[13.57, 1.07],
			[13.58, 1.27],
			[13.6, 1.47],
			[13.63, 1.67],
			[13.66, 1.87],
			[13.69, 2.07],
			[13.72, 2.28],
			[13.75, 2.48],
			[13.78, 2.68],
			[13.64, 2.88],
			[13.24, 3.08]
		]),
		top: .031,
		bottom: -.0458,
		pivotMax: .1387
	},
	"ishidai": {
		edge: cmY([
			[10.17, -3.44],
			[9.59, -3.29],
			[9.43, -3.13],
			[9.29, -2.98],
			[9.21, -2.83],
			[9.14, -2.67],
			[9.05, -2.52],
			[8.97, -2.37],
			[8.88, -2.21],
			[8.79, -2.06],
			[8.7, -1.91],
			[8.61, -1.76],
			[8.52, -1.6],
			[8.43, -1.45],
			[8.35, -1.3],
			[8.27, -1.14],
			[8.2, -.99],
			[8.16, -.84],
			[8.12, -.68],
			[8.06, -.53],
			[7.99, -.38],
			[7.91, -.22],
			[7.81, -.07],
			[7.71, .08],
			[7.61, .24],
			[7.51, .39],
			[7.5, .54],
			[7.55, .7],
			[7.62, .85],
			[7.7, 1],
			[7.78, 1.15],
			[7.85, 1.31],
			[7.93, 1.46],
			[8.01, 1.61],
			[8.17, 1.77],
			[8.31, 1.92],
			[8.42, 2.07],
			[8.78, 2.23],
			[9.24, 2.38]
		]),
		hinge: cmY([
			[10.25, -3.44],
			[10.25, -3.29],
			[10.25, -3.13],
			[10.25, -2.98],
			[10.17, -2.83],
			[9.89, -2.67],
			[9.64, -2.52],
			[9.55, -2.37],
			[9.49, -2.21],
			[9.42, -2.06],
			[9.39, -1.91],
			[9.37, -1.76],
			[9.34, -1.6],
			[9.32, -1.45],
			[9.3, -1.3],
			[9.28, -1.14],
			[9.26, -.99],
			[9.23, -.84],
			[9.21, -.68],
			[9.21, -.53],
			[9.23, -.38],
			[9.25, -.22],
			[9.27, -.07],
			[9.29, .08],
			[9.31, .24],
			[9.35, .39],
			[9.4, .54],
			[9.44, .7],
			[9.49, .85],
			[9.53, 1],
			[9.57, 1.15],
			[9.62, 1.31],
			[9.66, 1.46],
			[9.7, 1.61],
			[9.73, 1.77],
			[9.76, 1.92],
			[9.79, 2.07],
			[9.88, 2.23],
			[9.99, 2.38]
		]),
		top: .024,
		bottom: -.0346,
		pivotMax: .0973
	},
	"torafugu": {
		edge: cmY([
			[11.1, -3.68],
			[9.97, -3.49],
			[9.4, -3.3],
			[9.01, -3.11],
			[8.63, -2.92],
			[8.34, -2.72],
			[8.05, -2.53],
			[7.91, -2.34],
			[7.79, -2.15],
			[7.68, -1.96],
			[7.61, -1.77],
			[7.53, -1.58],
			[7.5, -1.39],
			[7.5, -1.2],
			[7.5, -1.01],
			[7.5, -.81],
			[7.5, -.62],
			[7.5, -.43],
			[7.5, -.24],
			[7.45, -.05],
			[7.39, .14],
			[7.32, .33],
			[7.18, .52],
			[7.04, .71],
			[7.14, .91],
			[7.4, 1.1],
			[7.63, 1.29],
			[7.87, 1.48],
			[8.04, 1.67],
			[8.19, 1.86],
			[8.35, 2.05],
			[8.54, 2.24],
			[8.73, 2.43],
			[8.96, 2.62],
			[9.19, 2.82],
			[9.48, 3.01],
			[9.8, 3.2],
			[10.11, 3.39],
			[10.7, 3.58]
		]),
		hinge: cmY([
			[11.39, -3.68],
			[12.23, -3.49],
			[12.58, -3.3],
			[12.58, -3.11],
			[12.58, -2.92],
			[12.58, -2.72],
			[12.58, -2.53],
			[12.58, -2.34],
			[12.58, -2.15],
			[12.58, -1.96],
			[12.37, -1.77],
			[12.22, -1.58],
			[12.06, -1.39],
			[11.9, -1.2],
			[11.8, -1.01],
			[11.71, -.81],
			[11.61, -.62],
			[11.52, -.43],
			[11.42, -.24],
			[11.33, -.05],
			[11.26, .14],
			[11.21, .33],
			[11.15, .52],
			[11.1, .71],
			[11.04, .91],
			[10.99, 1.1],
			[10.93, 1.29],
			[10.91, 1.48],
			[10.94, 1.67],
			[10.97, 1.86],
			[10.99, 2.05],
			[11.04, 2.24],
			[11.08, 2.43],
			[11.13, 2.62],
			[11.18, 2.82],
			[11.29, 3.01],
			[11.45, 3.2],
			[11.61, 3.39],
			[11.38, 3.58]
		]),
		top: .036,
		bottom: -.037,
		pivotMax: .117
	},
	"suzumedai": {
		edge: cmY([
			[3.66, -.93],
			[3.54, -.89],
			[3.46, -.84],
			[3.39, -.8],
			[3.33, -.75],
			[3.28, -.71],
			[3.23, -.66],
			[3.18, -.62],
			[3.14, -.57],
			[3.1, -.53],
			[3.07, -.49],
			[3.04, -.44],
			[3.01, -.4],
			[2.98, -.35],
			[2.95, -.31],
			[2.92, -.26],
			[2.89, -.22],
			[2.83, -.17],
			[2.78, -.13],
			[2.75, -.09],
			[2.72, -.04],
			[2.71, 0],
			[2.71, .05],
			[2.74, .09],
			[2.77, .14],
			[2.8, .18],
			[2.82, .23],
			[2.85, .27],
			[2.88, .32],
			[2.9, .36],
			[2.92, .4],
			[2.94, .45],
			[2.97, .49],
			[2.99, .54],
			[3.01, .58],
			[3.04, .63],
			[3.08, .67],
			[3.16, .72],
			[3.35, .76]
		]),
		hinge: cmY([
			[3.87, -.93],
			[3.87, -.89],
			[3.87, -.84],
			[3.87, -.8],
			[3.87, -.75],
			[3.81, -.71],
			[3.74, -.66],
			[3.7, -.62],
			[3.67, -.57],
			[3.64, -.53],
			[3.62, -.49],
			[3.61, -.44],
			[3.6, -.4],
			[3.59, -.35],
			[3.59, -.31],
			[3.58, -.26],
			[3.57, -.22],
			[3.56, -.17],
			[3.56, -.13],
			[3.55, -.09],
			[3.55, -.04],
			[3.54, 0],
			[3.54, .05],
			[3.53, .09],
			[3.53, .14],
			[3.52, .18],
			[3.52, .23],
			[3.52, .27],
			[3.51, .32],
			[3.51, .36],
			[3.52, .4],
			[3.53, .45],
			[3.53, .49],
			[3.54, .54],
			[3.55, .58],
			[3.57, .63],
			[3.59, .67],
			[3.6, .72],
			[3.62, .76]
		]),
		top: .0078,
		bottom: -.0095,
		pivotMax: .0365
	},
	"nishin": {
		edge: cmY([
			[10.04, -1.88],
			[9.79, -1.8],
			[9.63, -1.71],
			[9.5, -1.63],
			[9.37, -1.55],
			[9.26, -1.46],
			[9.18, -1.38],
			[9.1, -1.3],
			[9.01, -1.21],
			[8.93, -1.13],
			[8.87, -1.05],
			[8.83, -.97],
			[8.79, -.88],
			[8.77, -.8],
			[8.74, -.72],
			[8.71, -.63],
			[8.7, -.55],
			[8.7, -.47],
			[8.7, -.38],
			[8.7, -.3],
			[8.7, -.22],
			[8.72, -.13],
			[8.75, -.05],
			[8.78, .03],
			[8.81, .12],
			[8.83, .2],
			[8.86, .28],
			[8.89, .37],
			[8.92, .45],
			[8.97, .53],
			[9.01, .61],
			[9.05, .7],
			[9.09, .78],
			[9.16, .86],
			[9.25, .95],
			[9.33, 1.03],
			[9.41, 1.11],
			[9.5, 1.2],
			[9.66, 1.28]
		]),
		hinge: cmY([
			[10.48, -1.88],
			[10.81, -1.8],
			[11.15, -1.71],
			[11.25, -1.63],
			[11.25, -1.55],
			[11.25, -1.46],
			[11.25, -1.38],
			[11.25, -1.3],
			[11.22, -1.21],
			[11.06, -1.13],
			[10.9, -1.05],
			[10.78, -.97],
			[10.74, -.88],
			[10.7, -.8],
			[10.67, -.72],
			[10.64, -.63],
			[10.62, -.55],
			[10.6, -.47],
			[10.6, -.38],
			[10.6, -.3],
			[10.6, -.22],
			[10.6, -.13],
			[10.6, -.05],
			[10.6, .03],
			[10.6, .12],
			[10.6, .2],
			[10.6, .28],
			[10.6, .37],
			[10.6, .45],
			[10.6, .53],
			[10.6, .61],
			[10.6, .7],
			[10.6, .78],
			[10.6, .86],
			[10.6, .95],
			[10.6, 1.03],
			[10.57, 1.11],
			[10.41, 1.2],
			[10.24, 1.28]
		]),
		top: .013,
		bottom: -.019,
		pivotMax: .1082
	},
	"kusafugu": {
		edge: cmY([
			[3.71, -.85],
			[3.5, -.79],
			[3.39, -.73],
			[3.3, -.68],
			[3.3, -.62],
			[3.34, -.56],
			[3.36, -.5],
			[3.39, -.45],
			[3.41, -.39],
			[3.42, -.33],
			[3.43, -.27],
			[3.44, -.22],
			[3.44, -.16],
			[3.43, -.1],
			[3.42, -.04],
			[3.4, .01],
			[3.38, .07],
			[3.32, .13],
			[3.32, .19],
			[3.35, .24],
			[3.38, .3],
			[3.41, .36],
			[3.43, .42],
			[3.44, .48],
			[3.45, .53],
			[3.46, .59],
			[3.46, .65],
			[3.47, .71],
			[3.47, .76],
			[3.48, .82],
			[3.48, .88],
			[3.49, .94],
			[3.5, .99],
			[3.51, 1.05],
			[3.53, 1.11],
			[3.55, 1.17],
			[3.58, 1.22],
			[3.64, 1.28],
			[3.77, 1.34]
		]),
		hinge: cmY([
			[4.15, -.85],
			[4.43, -.79],
			[4.7, -.73],
			[4.78, -.68],
			[4.68, -.62],
			[4.62, -.56],
			[4.58, -.5],
			[4.54, -.45],
			[4.51, -.39],
			[4.49, -.33],
			[4.46, -.27],
			[4.45, -.22],
			[4.43, -.16],
			[4.42, -.1],
			[4.41, -.04],
			[4.41, .01],
			[4.4, .07],
			[4.41, .13],
			[4.41, .19],
			[4.42, .24],
			[4.42, .3],
			[4.43, .36],
			[4.43, .42],
			[4.44, .48],
			[4.44, .53],
			[4.45, .59],
			[4.45, .65],
			[4.45, .71],
			[4.45, .76],
			[4.44, .82],
			[4.44, .88],
			[4.43, .94],
			[4.42, .99],
			[4.41, 1.05],
			[4.38, 1.11],
			[4.35, 1.17],
			[4.31, 1.22],
			[4.22, 1.28],
			[4.05, 1.34]
		]),
		top: .0136,
		bottom: -.0087,
		pivotMax: .0453
	},
	"amadai": {
		edge: cmY([
			[13, -3.28],
			[12.43, -3.09],
			[12.16, -2.89],
			[11.9, -2.7],
			[11.8, -2.51],
			[11.71, -2.31],
			[11.56, -2.12],
			[11.42, -1.92],
			[11.32, -1.73],
			[11.22, -1.54],
			[11.11, -1.34],
			[10.99, -1.15],
			[10.88, -.96],
			[10.78, -.76],
			[10.68, -.57],
			[10.59, -.37],
			[10.49, -.18],
			[10.39, .01],
			[10.3, .21],
			[10.2, .4],
			[10.3, .59],
			[10.39, .79],
			[10.47, .98],
			[10.55, 1.17],
			[10.62, 1.37],
			[10.67, 1.56],
			[10.71, 1.76],
			[10.75, 1.95],
			[10.79, 2.14],
			[10.83, 2.34],
			[10.87, 2.53],
			[10.91, 2.72],
			[11.03, 2.92],
			[11.15, 3.11],
			[11.25, 3.31],
			[11.35, 3.5],
			[11.49, 3.69],
			[11.69, 3.89],
			[12.15, 4.08]
		]),
		hinge: cmY([
			[13.2, -3.28],
			[13.66, -3.09],
			[13.66, -2.89],
			[13.66, -2.7],
			[13.52, -2.51],
			[12.94, -2.31],
			[12.81, -2.12],
			[12.68, -1.92],
			[12.6, -1.73],
			[12.58, -1.54],
			[12.57, -1.34],
			[12.55, -1.15],
			[12.54, -.96],
			[12.53, -.76],
			[12.51, -.57],
			[12.5, -.37],
			[12.47, -.18],
			[12.45, .01],
			[12.42, .21],
			[12.4, .4],
			[12.4, .59],
			[12.4, .79],
			[12.4, .98],
			[12.4, 1.17],
			[12.44, 1.37],
			[12.49, 1.56],
			[12.54, 1.76],
			[12.59, 1.95],
			[12.63, 2.14],
			[12.67, 2.34],
			[12.72, 2.53],
			[12.76, 2.72],
			[12.81, 2.92],
			[12.87, 3.11],
			[12.94, 3.31],
			[13, 3.5],
			[13.04, 3.69],
			[13.08, 3.89],
			[12.78, 4.08]
		]),
		top: .041,
		bottom: -.033,
		pivotMax: .1288
	},
	"suketoudara": {
		edge: cmY([
			[14.76, -2.88],
			[14.51, -2.75],
			[14.26, -2.63],
			[14.01, -2.5],
			[13.88, -2.38],
			[13.75, -2.25],
			[13.65, -2.13],
			[13.55, -2],
			[13.46, -1.88],
			[13.35, -1.75],
			[13.23, -1.63],
			[13.1, -1.5],
			[13.02, -1.38],
			[12.94, -1.25],
			[12.87, -1.13],
			[12.79, -1],
			[12.71, -.88],
			[12.63, -.75],
			[12.55, -.63],
			[12.47, -.5],
			[12.39, -.37],
			[12.36, -.25],
			[12.33, -.12],
			[12.3, 0],
			[12.22, .13],
			[12.13, .25],
			[12.1, .38],
			[12.1, .5],
			[12.23, .63],
			[12.35, .75],
			[12.48, .88],
			[12.6, 1],
			[12.71, 1.13],
			[12.78, 1.25],
			[12.88, 1.38],
			[13.01, 1.5],
			[13.19, 1.63],
			[13.46, 1.75],
			[13.92, 1.88]
		]),
		hinge: cmY([
			[15.88, -2.88],
			[15.88, -2.75],
			[15.88, -2.63],
			[15.88, -2.5],
			[15.88, -2.38],
			[15.88, -2.25],
			[15.88, -2.13],
			[15.88, -2],
			[15.7, -1.88],
			[15.45, -1.75],
			[15.33, -1.63],
			[15.2, -1.5],
			[15.09, -1.38],
			[15.03, -1.25],
			[14.96, -1.13],
			[14.9, -1],
			[14.88, -.88],
			[14.85, -.75],
			[14.83, -.63],
			[14.8, -.5],
			[14.82, -.37],
			[14.84, -.25],
			[14.85, -.12],
			[14.87, 0],
			[14.89, .13],
			[14.91, .25],
			[14.93, .38],
			[14.94, .5],
			[14.96, .63],
			[14.98, .75],
			[15, .88],
			[15.01, 1],
			[15.03, 1.13],
			[15.04, 1.25],
			[15.06, 1.38],
			[15.08, 1.5],
			[15.09, 1.63],
			[14.94, 1.75],
			[14.16, 1.88]
		]),
		top: .019,
		bottom: -.029,
		pivotMax: .1537
	},
	"houbou": {
		edge: cmY([
			[12.24, -2.58],
			[11.93, -2.43],
			[11.78, -2.28],
			[11.63, -2.13],
			[11.51, -1.97],
			[11.39, -1.82],
			[11.28, -1.67],
			[11.19, -1.52],
			[11.1, -1.37],
			[11.01, -1.22],
			[10.9, -1.06],
			[10.78, -.91],
			[10.66, -.76],
			[10.51, -.61],
			[10.36, -.46],
			[10.25, -.31],
			[10.18, -.15],
			[10.1, -0],
			[9.99, .15],
			[9.88, .3],
			[9.78, .45],
			[9.72, .6],
			[9.66, .75],
			[9.59, .91],
			[9.44, 1.06],
			[9.29, 1.21],
			[9.19, 1.36],
			[9.1, 1.51],
			[9.1, 1.66],
			[9.1, 1.82],
			[9.1, 1.97],
			[9.1, 2.12],
			[9.1, 2.27],
			[9.18, 2.42],
			[9.28, 2.57],
			[9.34, 2.73],
			[9.39, 2.88],
			[9.53, 3.03],
			[9.84, 3.18]
		]),
		hinge: cmY([
			[12.4, -2.58],
			[13.34, -2.43],
			[13.34, -2.28],
			[13.34, -2.13],
			[13.34, -1.97],
			[13.34, -1.82],
			[13.34, -1.67],
			[13.34, -1.52],
			[13.07, -1.37],
			[12.79, -1.22],
			[12.59, -1.06],
			[12.47, -.91],
			[12.42, -.76],
			[12.4, -.61],
			[12.4, -.46],
			[12.4, -.31],
			[12.34, -.15],
			[12.28, -0],
			[12.22, .15],
			[12.18, .3],
			[12.16, .45],
			[12.13, .6],
			[12.11, .75],
			[12.08, .91],
			[12.06, 1.06],
			[12.03, 1.21],
			[12.01, 1.36],
			[11.99, 1.51],
			[11.97, 1.66],
			[11.95, 1.82],
			[11.93, 1.97],
			[11.91, 2.12],
			[11.91, 2.27],
			[11.93, 2.42],
			[11.95, 2.57],
			[11.98, 2.73],
			[12, 2.88],
			[11.43, 3.03],
			[11.05, 3.18]
		]),
		top: .032,
		bottom: -.026,
		pivotMax: .1246
	},
	"kobudai": {
		edge: cmY([
			[24.3, -9.98],
			[22.73, -9.55],
			[21.76, -9.13],
			[20.98, -8.7],
			[20.45, -8.28],
			[19.94, -7.85],
			[19.46, -7.43],
			[19.03, -7],
			[18.65, -6.58],
			[18.3, -6.15],
			[18, -5.73],
			[17.7, -5.3],
			[17.47, -4.88],
			[17.24, -4.45],
			[17.02, -4.03],
			[16.83, -3.6],
			[16.63, -3.18],
			[16.45, -2.75],
			[16.28, -2.33],
			[16.1, -1.9],
			[15.78, -1.47],
			[15.46, -1.05],
			[15.1, -.62],
			[14.85, -.2],
			[14.64, .23],
			[14.54, .65],
			[14.55, 1.08],
			[14.67, 1.5],
			[14.77, 1.93],
			[14.87, 2.35],
			[14.98, 2.78],
			[15.1, 3.2],
			[15.22, 3.63],
			[15.36, 4.05],
			[15.53, 4.48],
			[15.7, 4.9],
			[16.06, 5.33],
			[16.41, 5.75],
			[17.18, 6.18]
		]),
		hinge: cmY([
			[23.17, -9.98],
			[23.17, -9.55],
			[23.17, -9.13],
			[23.17, -8.7],
			[23.17, -8.28],
			[23.17, -7.85],
			[23.17, -7.43],
			[23.17, -7],
			[22.31, -6.58],
			[21.67, -6.15],
			[21.31, -5.73],
			[21.18, -5.3],
			[21.15, -4.88],
			[21.12, -4.45],
			[21.09, -4.03],
			[21.05, -3.6],
			[21, -3.18],
			[20.96, -2.75],
			[20.91, -2.33],
			[20.86, -1.9],
			[20.82, -1.47],
			[20.79, -1.05],
			[20.77, -.62],
			[20.76, -.2],
			[20.74, .23],
			[20.73, .65],
			[20.71, 1.08],
			[20.7, 1.5],
			[20.72, 1.93],
			[20.74, 2.35],
			[20.76, 2.78],
			[20.77, 3.2],
			[20.79, 3.63],
			[20.73, 4.05],
			[20.55, 4.48],
			[20.07, 4.9],
			[19.43, 5.33],
			[18.56, 5.75],
			[17.36, 6.18]
		]),
		top: .062,
		bottom: -.1,
		pivotMax: .2142
	},
	"kuromaguro": {
		edge: cmY([
			[26.18, -9.48],
			[24.53, -9.09],
			[23.74, -8.7],
			[23.22, -8.31],
			[22.93, -7.93],
			[22.67, -7.54],
			[22.5, -7.15],
			[22.32, -6.76],
			[22.17, -6.37],
			[22.07, -5.98],
			[21.97, -5.6],
			[21.89, -5.21],
			[21.86, -4.82],
			[21.83, -4.43],
			[21.8, -4.04],
			[21.83, -3.65],
			[21.86, -3.27],
			[21.89, -2.88],
			[21.95, -2.49],
			[22.03, -2.1],
			[22.11, -1.71],
			[22.2, -1.32],
			[22.31, -.93],
			[22.43, -.55],
			[22.55, -.16],
			[22.68, .23],
			[22.83, .62],
			[22.97, 1.01],
			[23.13, 1.4],
			[23.29, 1.78],
			[23.46, 2.17],
			[23.63, 2.56],
			[23.79, 2.95],
			[23.99, 3.34],
			[24.23, 3.73],
			[24.57, 4.11],
			[25.02, 4.5],
			[25.1, 4.89],
			[25.48, 5.28]
		]),
		hinge: cmY([
			[26.44, -9.48],
			[29.08, -9.09],
			[31.04, -8.7],
			[32.05, -8.31],
			[32.05, -7.93],
			[32.05, -7.54],
			[32.05, -7.15],
			[32.05, -6.76],
			[32.05, -6.37],
			[28.42, -5.98],
			[28.28, -5.6],
			[28.14, -5.21],
			[28.06, -4.82],
			[28, -4.43],
			[27.95, -4.04],
			[27.91, -3.65],
			[27.96, -3.27],
			[28.02, -2.88],
			[28.07, -2.49],
			[28.19, -2.1],
			[28.37, -1.71],
			[28.55, -1.32],
			[28.75, -.93],
			[29.08, -.55],
			[29.4, -.16],
			[29.72, .23],
			[30.04, .62],
			[30.36, 1.01],
			[30.7, 1.4],
			[31.08, 1.78],
			[31.47, 2.17],
			[32.05, 2.56],
			[32, 2.95],
			[31.15, 3.34],
			[30.44, 3.73],
			[29.61, 4.11],
			[27.79, 4.5],
			[26.86, 4.89],
			[25.57, 5.28]
		]),
		top: .053,
		bottom: -.095,
		pivotMax: .298
	},
	"shirogisu": {
		edge: cmY([
			[6.56, -1.18],
			[6.45, -1.13],
			[6.34, -1.07],
			[6.23, -1.02],
			[6.13, -.96],
			[6.02, -.91],
			[5.95, -.85],
			[5.9, -.8],
			[5.85, -.75],
			[5.79, -.69],
			[5.74, -.64],
			[5.69, -.58],
			[5.66, -.53],
			[5.64, -.48],
			[5.61, -.42],
			[5.58, -.37],
			[5.56, -.31],
			[5.53, -.26],
			[5.5, -.2],
			[5.5, -.15],
			[5.5, -.1],
			[5.44, -.04],
			[5.39, .01],
			[5.33, .07],
			[5.28, .12],
			[5.22, .18],
			[5.23, .23],
			[5.28, .28],
			[5.34, .34],
			[5.39, .39],
			[5.49, .45],
			[5.6, .5],
			[5.65, .55],
			[5.71, .61],
			[5.76, .66],
			[5.82, .72],
			[5.87, .77],
			[5.98, .83],
			[6.14, .88]
		]),
		hinge: cmY([
			[6.94, -1.18],
			[7.05, -1.13],
			[7.46, -1.07],
			[7.46, -1.02],
			[7.46, -.96],
			[7.46, -.91],
			[7.46, -.85],
			[7.46, -.8],
			[7.46, -.75],
			[7.09, -.69],
			[7.04, -.64],
			[6.99, -.58],
			[6.96, -.53],
			[6.94, -.48],
			[6.91, -.42],
			[6.88, -.37],
			[6.86, -.31],
			[6.83, -.26],
			[6.8, -.2],
			[6.8, -.15],
			[6.8, -.1],
			[6.8, -.04],
			[6.8, .01],
			[6.78, .07],
			[6.76, .12],
			[6.74, .18],
			[6.72, .23],
			[6.71, .28],
			[6.7, .34],
			[6.7, .39],
			[6.7, .45],
			[6.7, .5],
			[6.7, .55],
			[6.7, .61],
			[6.7, .66],
			[6.71, .72],
			[6.74, .77],
			[6.76, .83],
			[6.79, .88]
		]),
		top: .009,
		bottom: -.012,
		pivotMax: .0696
	},
	"kawahagi": {
		edge: cmY([
			[8.32, -1.48],
			[7.98, -1.39],
			[7.63, -1.31],
			[7.45, -1.22],
			[7.27, -1.14],
			[7.1, -1.05],
			[6.93, -.97],
			[6.77, -.88],
			[6.64, -.79],
			[6.51, -.71],
			[6.42, -.62],
			[6.34, -.54],
			[6.3, -.45],
			[6.28, -.36],
			[6.24, -.28],
			[6.2, -.19],
			[6.2, -.11],
			[6.2, -.02],
			[6.17, .06],
			[6.12, .15],
			[6.08, .24],
			[6.04, .32],
			[6, .41],
			[5.95, .49],
			[5.91, .58],
			[5.87, .66],
			[5.82, .75],
			[5.82, .84],
			[5.86, .92],
			[5.9, 1.01],
			[5.9, 1.09],
			[5.9, 1.18],
			[5.92, 1.27],
			[5.95, 1.35],
			[5.98, 1.44],
			[6.01, 1.52],
			[6.05, 1.61],
			[6.1, 1.69],
			[6.26, 1.78]
		]),
		hinge: cmY([
			[8.66, -1.48],
			[8.66, -1.39],
			[8.66, -1.31],
			[8.66, -1.22],
			[8.66, -1.14],
			[8.66, -1.05],
			[8.66, -.97],
			[8.66, -.88],
			[8.66, -.79],
			[8.61, -.71],
			[8.52, -.62],
			[8.45, -.54],
			[8.39, -.45],
			[8.32, -.36],
			[8.26, -.28],
			[8.19, -.19],
			[8.13, -.11],
			[8.07, -.02],
			[8, .06],
			[7.94, .15],
			[7.87, .24],
			[7.81, .32],
			[7.74, .41],
			[7.68, .49],
			[7.62, .58],
			[7.55, .66],
			[7.49, .75],
			[7.42, .84],
			[7.36, .92],
			[7.29, 1.01],
			[7.18, 1.09],
			[7.06, 1.18],
			[6.95, 1.27],
			[6.85, 1.35],
			[6.76, 1.44],
			[6.68, 1.52],
			[6.59, 1.61],
			[6.51, 1.69],
			[6.34, 1.78]
		]),
		top: .018,
		bottom: -.015,
		pivotMax: .0811
	},
	"kanpachi": {
		edge: cmY([
			[18.3, -5.08],
			[17.37, -4.88],
			[17.1, -4.67],
			[16.82, -4.47],
			[16.56, -4.26],
			[16.36, -4.06],
			[16.15, -3.85],
			[15.95, -3.65],
			[15.76, -3.45],
			[15.61, -3.24],
			[15.47, -3.04],
			[15.37, -2.83],
			[15.26, -2.63],
			[15.16, -2.43],
			[15.06, -2.22],
			[14.99, -2.02],
			[14.95, -1.81],
			[14.92, -1.61],
			[14.86, -1.4],
			[14.78, -1.2],
			[14.7, -1],
			[14.63, -.79],
			[14.56, -.59],
			[14.5, -.38],
			[14.44, -.18],
			[14.41, .03],
			[14.46, .23],
			[14.51, .43],
			[14.58, .64],
			[14.65, .84],
			[14.72, 1.05],
			[14.8, 1.25],
			[14.88, 1.45],
			[14.98, 1.66],
			[15.08, 1.86],
			[15.18, 2.07],
			[15.37, 2.27],
			[15.58, 2.48],
			[15.96, 2.68]
		]),
		hinge: cmY([
			[18.53, -5.08],
			[19.07, -4.88],
			[19.07, -4.67],
			[19.07, -4.47],
			[19.07, -4.26],
			[19.07, -4.06],
			[18.71, -3.85],
			[18.36, -3.65],
			[18.2, -3.45],
			[18.03, -3.24],
			[17.96, -3.04],
			[17.92, -2.83],
			[17.87, -2.63],
			[17.83, -2.43],
			[17.8, -2.22],
			[17.8, -2.02],
			[17.8, -1.81],
			[17.8, -1.61],
			[17.8, -1.4],
			[17.81, -1.2],
			[17.83, -1],
			[17.85, -.79],
			[17.86, -.59],
			[17.88, -.38],
			[17.9, -.18],
			[17.92, .03],
			[17.94, .23],
			[17.95, .43],
			[17.97, .64],
			[17.99, .84],
			[18.01, 1.05],
			[18.06, 1.25],
			[18.11, 1.45],
			[18.16, 1.66],
			[18.21, 1.86],
			[18.24, 2.07],
			[18.28, 2.27],
			[17.85, 2.48],
			[16.62, 2.68]
		]),
		top: .027,
		bottom: -.051,
		pivotMax: .184
	},
	"katsuo": {
		edge: cmY([
			[15.38, -4.18],
			[14.39, -3.99],
			[14.14, -3.8],
			[13.94, -3.61],
			[13.82, -3.43],
			[13.77, -3.24],
			[13.73, -3.05],
			[13.69, -2.86],
			[13.65, -2.67],
			[13.62, -2.48],
			[13.58, -2.3],
			[13.54, -2.11],
			[13.5, -1.92],
			[13.51, -1.73],
			[13.53, -1.54],
			[13.55, -1.35],
			[13.56, -1.17],
			[13.58, -.98],
			[13.59, -.79],
			[13.62, -.6],
			[13.66, -.41],
			[13.7, -.22],
			[13.73, -.03],
			[13.77, .15],
			[13.82, .34],
			[13.89, .53],
			[13.97, .72],
			[14.04, .91],
			[14.12, 1.1],
			[14.19, 1.28],
			[14.29, 1.47],
			[14.4, 1.66],
			[14.5, 1.85],
			[14.6, 2.04],
			[14.71, 2.23],
			[14.81, 2.41],
			[14.95, 2.6],
			[15.09, 2.79],
			[16.36, 2.98]
		]),
		hinge: cmY([
			[15.78, -4.18],
			[17.63, -3.99],
			[17.73, -3.8],
			[17.73, -3.61],
			[17.73, -3.43],
			[17.73, -3.24],
			[17.73, -3.05],
			[17.34, -2.86],
			[17.02, -2.67],
			[16.84, -2.48],
			[16.75, -2.3],
			[16.67, -2.11],
			[16.61, -1.92],
			[16.54, -1.73],
			[16.51, -1.54],
			[16.54, -1.35],
			[16.57, -1.17],
			[16.61, -.98],
			[16.68, -.79],
			[16.76, -.6],
			[16.86, -.41],
			[16.98, -.22],
			[17.11, -.03],
			[17.24, .15],
			[17.4, .34],
			[17.56, .53],
			[17.72, .72],
			[17.73, .91],
			[17.73, 1.1],
			[17.73, 1.28],
			[17.73, 1.47],
			[17.73, 1.66],
			[17.73, 1.85],
			[17.73, 2.04],
			[17.73, 2.23],
			[17.73, 2.41],
			[17.73, 2.6],
			[17.73, 2.79],
			[16.85, 2.98]
		]),
		top: .03,
		bottom: -.042,
		pivotMax: .178
	},
	"mahata": {
		edge: cmY([
			[15.73, -5.16],
			[15.04, -4.9],
			[14.56, -4.65],
			[14.15, -4.39],
			[13.81, -4.13],
			[13.51, -3.88],
			[13.23, -3.62],
			[13.01, -3.37],
			[12.79, -3.11],
			[12.57, -2.85],
			[12.35, -2.6],
			[12.13, -2.34],
			[11.98, -2.08],
			[11.84, -1.83],
			[11.7, -1.57],
			[11.56, -1.32],
			[11.43, -1.06],
			[11.3, -.8],
			[11.18, -.55],
			[11.08, -.29],
			[10.99, -.03],
			[10.88, .22],
			[10.62, .48],
			[10.38, .74],
			[10.23, .99],
			[10.15, 1.25],
			[10.4, 1.5],
			[10.66, 1.76],
			[10.93, 2.02],
			[11.23, 2.27],
			[11.52, 2.53],
			[11.93, 2.79],
			[12.34, 3.04],
			[12.6, 3.3],
			[12.85, 3.55],
			[13.11, 3.81],
			[13.49, 4.07],
			[13.96, 4.32],
			[14.55, 4.58]
		]),
		hinge: cmY([
			[15.8, -5.16],
			[15.8, -4.9],
			[15.8, -4.65],
			[15.8, -4.39],
			[15.8, -4.13],
			[15.8, -3.88],
			[15.78, -3.62],
			[15.16, -3.37],
			[14.84, -3.11],
			[14.62, -2.85],
			[14.47, -2.6],
			[14.32, -2.34],
			[14.33, -2.08],
			[14.37, -1.83],
			[14.41, -1.57],
			[14.46, -1.32],
			[14.52, -1.06],
			[14.58, -.8],
			[14.65, -.55],
			[14.74, -.29],
			[14.82, -.03],
			[14.91, .22],
			[14.98, .48],
			[15.06, .74],
			[15.14, .99],
			[15.21, 1.25],
			[15.27, 1.5],
			[15.32, 1.76],
			[15.38, 2.02],
			[15.46, 2.27],
			[15.56, 2.53],
			[15.66, 2.79],
			[15.75, 3.04],
			[15.8, 3.3],
			[15.8, 3.55],
			[15.8, 3.81],
			[15.8, 4.07],
			[15.8, 4.32],
			[15.45, 4.58]
		]),
		top: .046,
		bottom: -.0518,
		pivotMax: .1567
	},
	"shishamo": {
		edge: cmY([
			[4.98, -.78],
			[4.95, -.75],
			[4.91, -.71],
			[4.76, -.68],
			[4.69, -.65],
			[4.63, -.61],
			[4.58, -.58],
			[4.55, -.55],
			[4.51, -.51],
			[4.5, -.48],
			[4.5, -.45],
			[4.5, -.42],
			[4.48, -.38],
			[4.45, -.35],
			[4.42, -.32],
			[4.4, -.28],
			[4.4, -.25],
			[4.4, -.22],
			[4.4, -.18],
			[4.4, -.15],
			[4.4, -.12],
			[4.4, -.08],
			[4.4, -.05],
			[4.4, -.02],
			[4.42, .02],
			[4.45, .05],
			[4.48, .08],
			[4.52, .12],
			[4.55, .15],
			[4.58, .18],
			[4.6, .21],
			[4.6, .25],
			[4.6, .28],
			[4.6, .31],
			[4.6, .35],
			[4.6, .38],
			[4.61, .41],
			[4.65, .45],
			[4.68, .48]
		]),
		hinge: cmY([
			[5.34, -.78],
			[5.41, -.75],
			[5.47, -.71],
			[5.5, -.68],
			[5.5, -.65],
			[5.5, -.61],
			[5.5, -.58],
			[5.5, -.55],
			[5.5, -.51],
			[5.38, -.48],
			[5.35, -.45],
			[5.32, -.42],
			[5.28, -.38],
			[5.25, -.35],
			[5.22, -.32],
			[5.2, -.28],
			[5.2, -.25],
			[5.2, -.22],
			[5.2, -.18],
			[5.2, -.15],
			[5.2, -.12],
			[5.2, -.08],
			[5.2, -.05],
			[5.2, -.02],
			[5.2, .02],
			[5.2, .05],
			[5.2, .08],
			[5.2, .12],
			[5.2, .15],
			[5.2, .18],
			[5.2, .21],
			[5.2, .25],
			[5.2, .28],
			[5.2, .31],
			[5.2, .35],
			[5.2, .38],
			[5.21, .41],
			[5.25, .45],
			[5.28, .48]
		]),
		top: .005,
		bottom: -.008,
		pivotMax: .0531
	},
	"hatahata": {
		edge: cmY([
			[6.76, -1.18],
			[6.64, -1.12],
			[6.51, -1.06],
			[6.39, -.99],
			[6.3, -.93],
			[6.2, -.87],
			[6.11, -.81],
			[6.07, -.75],
			[6.04, -.68],
			[6.01, -.62],
			[5.96, -.56],
			[5.9, -.5],
			[5.83, -.43],
			[5.79, -.37],
			[5.76, -.31],
			[5.72, -.25],
			[5.69, -.19],
			[5.66, -.12],
			[5.63, -.06],
			[5.6, 0],
			[5.57, .06],
			[5.54, .12],
			[5.51, .19],
			[5.5, .25],
			[5.49, .31],
			[5.46, .37],
			[5.43, .43],
			[5.4, .5],
			[5.4, .56],
			[5.42, .62],
			[5.48, .68],
			[5.52, .75],
			[5.55, .81],
			[5.58, .87],
			[5.63, .93],
			[5.69, .99],
			[5.81, 1.06],
			[5.94, 1.12],
			[6.06, 1.18]
		]),
		hinge: cmY([
			[7.44, -1.18],
			[7.56, -1.12],
			[7.56, -1.06],
			[7.56, -.99],
			[7.56, -.93],
			[7.38, -.87],
			[7.35, -.81],
			[7.32, -.75],
			[7.29, -.68],
			[7.26, -.62],
			[7.23, -.56],
			[7.2, -.5],
			[7.2, -.43],
			[7.2, -.37],
			[7.2, -.31],
			[7.17, -.25],
			[7.14, -.19],
			[7.11, -.12],
			[7.1, -.06],
			[7.1, 0],
			[7.1, .06],
			[7.1, .12],
			[7.1, .19],
			[7.08, .25],
			[7.04, .31],
			[7.01, .37],
			[6.98, .43],
			[6.95, .5],
			[6.92, .56],
			[6.89, .62],
			[6.87, .68],
			[6.85, .75],
			[6.83, .81],
			[6.81, .87],
			[6.8, .93],
			[6.8, .99],
			[6.77, 1.06],
			[6.74, 1.12],
			[6.71, 1.18]
		]),
		top: .012,
		bottom: -.012,
		pivotMax: .0724
	},
	"konoshiro": {
		edge: cmY([
			[7.9, -1.88],
			[7.49, -1.8],
			[7.24, -1.71],
			[7.13, -1.63],
			[7.05, -1.55],
			[6.95, -1.46],
			[6.84, -1.38],
			[6.73, -1.3],
			[6.62, -1.21],
			[6.46, -1.13],
			[6.35, -1.05],
			[6.32, -.97],
			[6.36, -.88],
			[6.4, -.8],
			[6.43, -.72],
			[6.46, -.63],
			[6.48, -.55],
			[6.51, -.47],
			[6.54, -.38],
			[6.57, -.3],
			[6.59, -.22],
			[6.62, -.13],
			[6.65, -.05],
			[6.68, .03],
			[6.71, .12],
			[6.73, .2],
			[6.76, .28],
			[6.79, .37],
			[6.85, .45],
			[6.93, .53],
			[7, .61],
			[7.03, .7],
			[7.06, .78],
			[7.09, .86],
			[7.16, .95],
			[7.27, 1.03],
			[7.38, 1.11],
			[7.5, 1.2],
			[7.66, 1.28]
		]),
		hinge: cmY([
			[8.36, -1.88],
			[8.61, -1.8],
			[8.77, -1.71],
			[8.77, -1.63],
			[8.77, -1.55],
			[8.77, -1.46],
			[8.77, -1.38],
			[8.7, -1.3],
			[8.53, -1.21],
			[8.43, -1.13],
			[8.35, -1.05],
			[8.29, -.97],
			[8.27, -.88],
			[8.25, -.8],
			[8.23, -.72],
			[8.21, -.63],
			[8.2, -.55],
			[8.2, -.47],
			[8.2, -.38],
			[8.2, -.3],
			[8.17, -.22],
			[8.14, -.13],
			[8.12, -.05],
			[8.11, .03],
			[8.14, .12],
			[8.17, .2],
			[8.19, .28],
			[8.22, .37],
			[8.24, .45],
			[8.26, .53],
			[8.28, .61],
			[8.3, .7],
			[8.35, .78],
			[8.41, .86],
			[8.46, .95],
			[8.5, 1.03],
			[8.27, 1.11],
			[8.11, 1.2],
			[7.94, 1.28]
		]),
		top: .013,
		bottom: -.019,
		pivotMax: .0845
	},
	"makogarei": {
		edge: cmY([
			[13.02, -2.98],
			[12.57, -2.84],
			[12.34, -2.69],
			[12.15, -2.55],
			[12.01, -2.41],
			[11.91, -2.26],
			[11.81, -2.12],
			[11.77, -1.97],
			[11.73, -1.83],
			[11.7, -1.69],
			[11.65, -1.54],
			[11.6, -1.4],
			[11.5, -1.26],
			[11.41, -1.11],
			[11.36, -.97],
			[11.31, -.82],
			[11.22, -.68],
			[11.12, -.54],
			[11.03, -.39],
			[10.93, -.25],
			[10.87, -.11],
			[10.82, .04],
			[10.84, .18],
			[10.92, .32],
			[11.07, .47],
			[11.17, .61],
			[11.27, .76],
			[11.37, .9],
			[11.46, 1.04],
			[11.53, 1.19],
			[11.58, 1.33],
			[11.64, 1.47],
			[11.72, 1.62],
			[11.86, 1.76],
			[12.11, 1.91],
			[12.37, 2.05],
			[12.59, 2.19],
			[13.19, 2.34],
			[13.81, 2.48]
		]),
		hinge: cmY([
			[13.84, -2.98],
			[14.07, -2.84],
			[14.07, -2.69],
			[14.07, -2.55],
			[14.07, -2.41],
			[14.07, -2.26],
			[14.07, -2.12],
			[13.72, -1.97],
			[13.45, -1.83],
			[13.36, -1.69],
			[13.29, -1.54],
			[13.26, -1.4],
			[13.23, -1.26],
			[13.2, -1.11],
			[13.17, -.97],
			[13.14, -.82],
			[13.12, -.68],
			[13.11, -.54],
			[13.15, -.39],
			[13.18, -.25],
			[13.21, -.11],
			[13.24, .04],
			[13.27, .18],
			[13.3, .32],
			[13.33, .47],
			[13.36, .61],
			[13.39, .76],
			[13.43, .9],
			[13.47, 1.04],
			[13.51, 1.19],
			[13.55, 1.33],
			[13.59, 1.47],
			[13.64, 1.62],
			[13.68, 1.76],
			[13.72, 1.91],
			[13.76, 2.05],
			[13.81, 2.19],
			[13.85, 2.34],
			[13.89, 2.48]
		]),
		top: .025,
		bottom: -.03,
		pivotMax: .1373
	},
	"hokke": {
		edge: cmY([
			[12.32, -2.48],
			[11.96, -2.38],
			[11.81, -2.27],
			[11.68, -2.17],
			[11.61, -2.06],
			[11.54, -1.96],
			[11.45, -1.85],
			[11.35, -1.75],
			[11.26, -1.65],
			[11.19, -1.54],
			[11.13, -1.44],
			[11.07, -1.33],
			[11.01, -1.23],
			[10.96, -1.13],
			[10.91, -1.02],
			[10.87, -.92],
			[10.84, -.81],
			[10.8, -.71],
			[10.75, -.6],
			[10.7, -.5],
			[10.67, -.4],
			[10.63, -.29],
			[10.59, -.19],
			[10.54, -.08],
			[10.51, .02],
			[10.54, .13],
			[10.58, .23],
			[10.61, .33],
			[10.65, .44],
			[10.68, .54],
			[10.71, .65],
			[10.74, .75],
			[10.76, .85],
			[10.79, .96],
			[10.84, 1.06],
			[10.91, 1.17],
			[10.98, 1.27],
			[11.15, 1.38],
			[11.44, 1.48]
		]),
		hinge: cmY([
			[12.76, -2.48],
			[13.45, -2.38],
			[13.57, -2.27],
			[13.57, -2.17],
			[13.57, -2.06],
			[13.57, -1.96],
			[13.57, -1.85],
			[13.57, -1.75],
			[13.33, -1.65],
			[13.19, -1.54],
			[13.05, -1.44],
			[12.98, -1.33],
			[12.94, -1.23],
			[12.91, -1.13],
			[12.88, -1.02],
			[12.86, -.92],
			[12.84, -.81],
			[12.82, -.71],
			[12.8, -.6],
			[12.8, -.5],
			[12.8, -.4],
			[12.8, -.29],
			[12.8, -.19],
			[12.8, -.08],
			[12.82, .02],
			[12.85, .13],
			[12.87, .23],
			[12.89, .33],
			[12.91, .44],
			[12.94, .54],
			[12.96, .65],
			[12.99, .75],
			[13.01, .85],
			[13.03, .96],
			[13.05, 1.06],
			[13.07, 1.17],
			[13.09, 1.27],
			[12.8, 1.38],
			[11.98, 1.48]
		]),
		top: .015,
		bottom: -.025,
		pivotMax: .1322
	},
	"azumanishiki": {
		edge: cmY([
			[5.86, -1.48],
			[5.73, -1.42],
			[5.4, -1.35],
			[5.29, -1.29],
			[5.22, -1.22],
			[5.16, -1.16],
			[5.09, -1.09],
			[5.03, -1.03],
			[4.92, -.96],
			[4.8, -.9],
			[4.73, -.83],
			[4.67, -.77],
			[4.6, -.7],
			[4.57, -.64],
			[4.54, -.57],
			[4.5, -.51],
			[4.5, -.44],
			[4.49, -.38],
			[4.46, -.31],
			[4.42, -.25],
			[4.4, -.19],
			[4.4, -.12],
			[4.4, -.06],
			[4.4, .01],
			[4.4, .07],
			[4.4, .14],
			[4.4, .2],
			[4.47, .27],
			[4.5, .33],
			[4.5, .4],
			[4.5, .46],
			[4.51, .53],
			[4.55, .59],
			[4.58, .66],
			[4.64, .72],
			[4.77, .79],
			[4.85, .85],
			[4.93, .92],
			[5.06, .98]
		]),
		hinge: cmY([
			[6.04, -1.48],
			[6.17, -1.42],
			[6.3, -1.35],
			[6.43, -1.29],
			[6.5, -1.22],
			[6.5, -1.16],
			[6.48, -1.09],
			[6.35, -1.03],
			[6.28, -.96],
			[6.25, -.9],
			[6.22, -.83],
			[6.18, -.77],
			[6.15, -.7],
			[6.12, -.64],
			[6.09, -.57],
			[6.05, -.51],
			[6.02, -.44],
			[6, -.38],
			[6, -.31],
			[6, -.25],
			[6, -.19],
			[6, -.12],
			[6, -.06],
			[6, .01],
			[6, .07],
			[6, .14],
			[6, .2],
			[6, .27],
			[5.98, .33],
			[5.95, .4],
			[5.92, .46],
			[5.89, .53],
			[5.85, .59],
			[5.82, .66],
			[5.79, .72],
			[5.76, .79],
			[5.72, .85],
			[5.47, .92],
			[5.34, .98]
		]),
		top: .01,
		bottom: -.015,
		pivotMax: .0612
	},
	"shubunkin": {
		edge: cmY([
			[6.46, -1.48],
			[6.34, -1.42],
			[6.21, -1.36],
			[6.09, -1.29],
			[6.03, -1.23],
			[5.97, -1.17],
			[5.91, -1.11],
			[5.85, -1.05],
			[5.79, -.98],
			[5.76, -.92],
			[5.73, -.86],
			[5.7, -.8],
			[5.63, -.73],
			[5.59, -.67],
			[5.56, -.61],
			[5.52, -.55],
			[5.5, -.49],
			[5.5, -.42],
			[5.5, -.36],
			[5.5, -.3],
			[5.5, -.24],
			[5.5, -.18],
			[5.5, -.11],
			[5.55, -.05],
			[5.6, .01],
			[5.6, .07],
			[5.6, .13],
			[5.6, .2],
			[5.72, .26],
			[5.81, .32],
			[5.84, .38],
			[5.87, .45],
			[5.91, .51],
			[5.97, .57],
			[6.02, .63],
			[6.05, .69],
			[6.08, .76],
			[6.12, .82],
			[6.18, .88]
		]),
		hinge: cmY([
			[6.94, -1.48],
			[7.06, -1.42],
			[7.3, -1.36],
			[7.3, -1.29],
			[7.3, -1.23],
			[7.3, -1.17],
			[7.3, -1.11],
			[7.19, -1.05],
			[7.08, -.98],
			[7.02, -.92],
			[6.98, -.86],
			[6.95, -.8],
			[6.92, -.73],
			[6.89, -.67],
			[6.86, -.61],
			[6.82, -.55],
			[6.8, -.49],
			[6.8, -.42],
			[6.8, -.36],
			[6.8, -.3],
			[6.8, -.24],
			[6.8, -.18],
			[6.8, -.11],
			[6.85, -.05],
			[6.91, .01],
			[6.94, .07],
			[6.97, .13],
			[7, .2],
			[7, .26],
			[7, .32],
			[7, .38],
			[7, .45],
			[7, .51],
			[7, .57],
			[7, .63],
			[7, .69],
			[6.89, .76],
			[6.56, .82],
			[6.44, .88]
		]),
		top: .009,
		bottom: -.015,
		pivotMax: .0711
	},
	"herabuna": {
		edge: cmY([
			[12.34, -3.78],
			[11.92, -3.61],
			[11.58, -3.44],
			[11.27, -3.27],
			[11.1, -3.1],
			[10.93, -2.93],
			[10.76, -2.76],
			[10.59, -2.59],
			[10.44, -2.42],
			[10.31, -2.25],
			[10.19, -2.08],
			[10.1, -1.91],
			[10.02, -1.74],
			[9.94, -1.57],
			[9.85, -1.4],
			[9.79, -1.23],
			[9.75, -1.06],
			[9.72, -.89],
			[9.68, -.72],
			[9.65, -.55],
			[9.62, -.38],
			[9.62, -.21],
			[9.66, -.04],
			[9.71, .13],
			[9.75, .3],
			[9.79, .47],
			[9.87, .64],
			[9.96, .81],
			[10.04, .98],
			[10.12, 1.15],
			[10.22, 1.32],
			[10.39, 1.49],
			[10.56, 1.66],
			[10.73, 1.83],
			[10.88, 2],
			[11, 2.17],
			[11.14, 2.34],
			[11.31, 2.51],
			[11.64, 2.68]
		]),
		hinge: cmY([
			[12.45, -3.78],
			[12.88, -3.61],
			[13.3, -3.44],
			[13.66, -3.27],
			[14, -3.1],
			[14.34, -2.93],
			[14.68, -2.76],
			[14.71, -2.59],
			[14.59, -2.42],
			[14.06, -2.25],
			[13.94, -2.08],
			[13.81, -1.91],
			[13.74, -1.74],
			[13.68, -1.57],
			[13.62, -1.4],
			[13.56, -1.23],
			[13.49, -1.06],
			[13.43, -.89],
			[13.38, -.72],
			[13.34, -.55],
			[13.29, -.38],
			[13.25, -.21],
			[13.21, -.04],
			[13.24, .13],
			[13.3, .3],
			[13.36, .47],
			[13.42, .64],
			[13.51, .81],
			[13.59, .98],
			[13.67, 1.15],
			[13.7, 1.32],
			[13.7, 1.49],
			[13.7, 1.66],
			[13.7, 1.83],
			[13.7, 2],
			[13.12, 2.17],
			[12.78, 2.34],
			[12.5, 2.51],
			[12.23, 2.68]
		]),
		top: .027,
		bottom: -.038,
		pivotMax: .1384
	},
	"oranda": {
		edge: cmY([
			[5.64, -1.98],
			[5.34, -1.88],
			[5.07, -1.78],
			[4.91, -1.68],
			[4.77, -1.57],
			[4.67, -1.47],
			[4.58, -1.37],
			[4.51, -1.27],
			[4.44, -1.17],
			[4.38, -1.07],
			[4.33, -.96],
			[4.29, -.86],
			[4.25, -.76],
			[4.22, -.66],
			[4.19, -.56],
			[4.15, -.46],
			[4.12, -.35],
			[4.1, -.25],
			[4.1, -.15],
			[4.1, -.05],
			[4.12, .05],
			[4.15, .15],
			[4.18, .25],
			[4.23, .36],
			[4.28, .46],
			[4.32, .56],
			[4.35, .66],
			[4.39, .76],
			[4.4, .86],
			[4.4, .97],
			[4.4, 1.07],
			[4.42, 1.17],
			[4.46, 1.27],
			[4.49, 1.37],
			[4.57, 1.47],
			[4.68, 1.58],
			[4.78, 1.68],
			[4.88, 1.78],
			[5.14, 1.88]
		]),
		hinge: cmY([
			[5.76, -1.98],
			[6.36, -1.88],
			[6.53, -1.78],
			[6.53, -1.68],
			[6.53, -1.57],
			[6.53, -1.47],
			[6.47, -1.37],
			[6.38, -1.27],
			[6.31, -1.17],
			[6.24, -1.07],
			[6.19, -.96],
			[6.15, -.86],
			[6.12, -.76],
			[6.1, -.66],
			[6.1, -.56],
			[6.1, -.46],
			[6.08, -.35],
			[6.05, -.25],
			[6.02, -.15],
			[6, -.05],
			[6, .05],
			[6, .15],
			[6, .25],
			[6, .36],
			[6, .46],
			[6, .56],
			[5.98, .66],
			[5.96, .76],
			[5.93, .86],
			[5.91, .97],
			[5.92, 1.07],
			[5.94, 1.17],
			[5.97, 1.27],
			[5.99, 1.37],
			[5.95, 1.47],
			[5.88, 1.58],
			[5.82, 1.68],
			[5.68, 1.78],
			[5.53, 1.88]
		]),
		top: .019,
		bottom: -.02,
		pivotMax: .0613
	},
	"bluegill": {
		edge: cmY([
			[6.18, -1.83],
			[5.84, -1.75],
			[5.66, -1.67],
			[5.55, -1.58],
			[5.46, -1.5],
			[5.4, -1.42],
			[5.34, -1.34],
			[5.28, -1.26],
			[5.21, -1.18],
			[5.15, -1.09],
			[5.11, -1.01],
			[5.06, -.93],
			[5.02, -.85],
			[4.98, -.77],
			[4.94, -.68],
			[4.9, -.6],
			[4.85, -.52],
			[4.79, -.44],
			[4.74, -.36],
			[4.68, -.28],
			[4.59, -.19],
			[4.51, -.11],
			[4.43, -.03],
			[4.35, .05],
			[4.28, .13],
			[4.24, .22],
			[4.2, .3],
			[4.16, .38],
			[4.12, .46],
			[4.12, .54],
			[4.16, .63],
			[4.2, .71],
			[4.24, .79],
			[4.29, .87],
			[4.41, .95],
			[5.3, 1.03],
			[5.43, 1.12],
			[5.6, 1.2],
			[5.76, 1.28]
		]),
		hinge: cmY([
			[6.72, -1.83],
			[6.98, -1.75],
			[6.98, -1.67],
			[6.98, -1.58],
			[6.98, -1.5],
			[6.98, -1.42],
			[6.98, -1.34],
			[6.97, -1.26],
			[6.75, -1.18],
			[6.6, -1.09],
			[6.56, -1.01],
			[6.51, -.93],
			[6.48, -.85],
			[6.46, -.77],
			[6.43, -.68],
			[6.4, -.6],
			[6.37, -.52],
			[6.35, -.44],
			[6.32, -.36],
			[6.3, -.28],
			[6.3, -.19],
			[6.3, -.11],
			[6.3, -.03],
			[6.3, .05],
			[6.3, .13],
			[6.3, .22],
			[6.3, .3],
			[6.3, .38],
			[6.3, .46],
			[6.3, .54],
			[6.31, .63],
			[6.34, .71],
			[6.36, .79],
			[6.39, .87],
			[6.42, .95],
			[6.44, 1.03],
			[6.47, 1.12],
			[6.5, 1.2],
			[5.96, 1.28]
		]),
		top: .013,
		bottom: -.0185,
		pivotMax: .0654
	},
	"magoi": {
		edge: cmY([
			[20, -5.48],
			[19.18, -5.26],
			[18.8, -5.04],
			[18.53, -4.82],
			[18.25, -4.6],
			[17.99, -4.38],
			[17.84, -4.16],
			[17.69, -3.94],
			[17.55, -3.72],
			[17.4, -3.5],
			[17.25, -3.28],
			[17.14, -3.06],
			[17.04, -2.84],
			[16.94, -2.62],
			[16.84, -2.4],
			[16.74, -2.18],
			[16.65, -1.96],
			[16.58, -1.74],
			[16.51, -1.52],
			[16.47, -1.3],
			[16.43, -1.08],
			[16.4, -.86],
			[16.4, -.64],
			[16.4, -.42],
			[16.43, -.2],
			[16.47, .02],
			[16.51, .24],
			[16.59, .46],
			[16.66, .68],
			[16.75, .9],
			[16.86, 1.12],
			[16.97, 1.34],
			[17.08, 1.56],
			[17.19, 1.78],
			[17.3, 2],
			[17.43, 2.22],
			[17.56, 2.44],
			[17.76, 2.66],
			[18.14, 2.88]
		]),
		hinge: cmY([
			[20.18, -5.48],
			[21.01, -5.26],
			[21.59, -5.04],
			[21.9, -4.82],
			[21.9, -4.6],
			[21.9, -4.38],
			[21.9, -4.16],
			[21.52, -3.94],
			[21.18, -3.72],
			[20.92, -3.5],
			[20.76, -3.28],
			[20.67, -3.06],
			[20.59, -2.84],
			[20.51, -2.62],
			[20.45, -2.4],
			[20.39, -2.18],
			[20.34, -1.96],
			[20.3, -1.74],
			[20.3, -1.52],
			[20.3, -1.3],
			[20.3, -1.08],
			[20.3, -.86],
			[20.32, -.64],
			[20.34, -.42],
			[20.37, -.2],
			[20.39, .02],
			[20.45, .24],
			[20.54, .46],
			[20.62, .68],
			[20.7, .9],
			[20.73, 1.12],
			[20.75, 1.34],
			[20.78, 1.56],
			[20.81, 1.78],
			[20.84, 2],
			[20.87, 2.22],
			[19.72, 2.44],
			[19.28, 2.66],
			[18.75, 2.88]
		]),
		top: .029,
		bottom: -.055,
		pivotMax: .2103
	},
	"kamuruchi": {
		edge: cmY([
			[19.64, -2.98],
			[18.87, -2.84],
			[18.55, -2.71],
			[18.26, -2.57],
			[18.06, -2.44],
			[17.85, -2.3],
			[17.66, -2.17],
			[17.49, -2.03],
			[17.32, -1.89],
			[17.17, -1.76],
			[17.06, -1.62],
			[16.95, -1.49],
			[16.84, -1.35],
			[16.75, -1.21],
			[16.67, -1.08],
			[16.59, -.94],
			[16.5, -.81],
			[16.44, -.67],
			[16.37, -.54],
			[16.3, -.4],
			[16.2, -.26],
			[16.1, -.13],
			[16, .01],
			[15.9, .14],
			[15.81, .28],
			[15.8, .41],
			[15.8, .55],
			[15.86, .69],
			[15.97, .82],
			[16.07, .96],
			[16.17, 1.09],
			[16.27, 1.23],
			[16.37, 1.37],
			[16.53, 1.5],
			[16.72, 1.64],
			[16.92, 1.77],
			[17.15, 1.91],
			[17.41, 2.04],
			[17.75, 2.18]
		]),
		hinge: cmY([
			[21.38, -2.98],
			[22.04, -2.84],
			[22.04, -2.71],
			[21.6, -2.57],
			[21.13, -2.44],
			[20.84, -2.3],
			[20.61, -2.17],
			[20.43, -2.03],
			[20.29, -1.89],
			[20.16, -1.76],
			[20.08, -1.62],
			[20.06, -1.49],
			[20.03, -1.35],
			[20, -1.21],
			[19.98, -1.08],
			[19.96, -.94],
			[19.93, -.81],
			[19.91, -.67],
			[19.9, -.54],
			[19.9, -.4],
			[19.9, -.26],
			[19.9, -.13],
			[19.9, .01],
			[19.92, .14],
			[19.94, .28],
			[19.96, .41],
			[19.98, .55],
			[20, .69],
			[20.04, .82],
			[20.09, .96],
			[20.13, 1.09],
			[20.18, 1.23],
			[20.23, 1.37],
			[20.28, 1.5],
			[20.33, 1.64],
			[20.39, 1.77],
			[20.4, 1.91],
			[18.59, 2.04],
			[18.25, 2.18]
		]),
		top: .022,
		bottom: -.03,
		pivotMax: .2054
	},
	"kawamutsu": {
		edge: cmY([
			[4.6, -.95],
			[4.48, -.91],
			[4.41, -.87],
			[4.33, -.83],
			[4.27, -.79],
			[4.23, -.75],
			[4.19, -.71],
			[4.14, -.66],
			[4.1, -.62],
			[4.06, -.58],
			[4.02, -.54],
			[3.97, -.5],
			[3.92, -.46],
			[3.89, -.42],
			[3.88, -.38],
			[3.88, -.34],
			[3.89, -.3],
			[3.9, -.26],
			[3.9, -.22],
			[3.92, -.18],
			[3.93, -.13],
			[3.95, -.09],
			[3.96, -.05],
			[3.98, -.01],
			[4, .03],
			[4.03, .07],
			[4.05, .11],
			[4.07, .15],
			[4.1, .19],
			[4.12, .23],
			[4.14, .27],
			[4.17, .31],
			[4.19, .36],
			[4.22, .4],
			[4.25, .44],
			[4.29, .48],
			[4.33, .52],
			[4.38, .56],
			[4.46, .6]
		]),
		hinge: cmY([
			[4.92, -.95],
			[5.11, -.91],
			[5.25, -.87],
			[5.27, -.83],
			[5.27, -.79],
			[5.27, -.75],
			[5.1, -.71],
			[5.02, -.66],
			[4.99, -.62],
			[4.95, -.58],
			[4.92, -.54],
			[4.9, -.5],
			[4.88, -.46],
			[4.86, -.42],
			[4.85, -.38],
			[4.84, -.34],
			[4.83, -.3],
			[4.82, -.26],
			[4.81, -.22],
			[4.81, -.18],
			[4.8, -.13],
			[4.79, -.09],
			[4.79, -.05],
			[4.79, -.01],
			[4.79, .03],
			[4.79, .07],
			[4.79, .11],
			[4.79, .15],
			[4.79, .19],
			[4.8, .23],
			[4.8, .27],
			[4.8, .31],
			[4.82, .36],
			[4.83, .4],
			[4.84, .44],
			[4.86, .48],
			[4.87, .52],
			[4.89, .56],
			[4.73, .6]
		]),
		top: .0062,
		bottom: -.0097,
		pivotMax: .0495
	},
	"youkihi": {
		edge: cmY([
			[1.12, -.25],
			[1.11, -.24],
			[1.1, -.23],
			[1.09, -.22],
			[1.07, -.2],
			[1.06, -.19],
			[1.05, -.18],
			[1.05, -.17],
			[1.04, -.16],
			[1.03, -.15],
			[1.03, -.14],
			[1.02, -.13],
			[1.02, -.11],
			[1.02, -.1],
			[1.01, -.09],
			[1.01, -.08],
			[1, -.07],
			[.99, -.06],
			[.99, -.05],
			[.98, -.03],
			[.98, -.02],
			[.98, -.01],
			[.97, -0],
			[.97, .01],
			[.97, .02],
			[.96, .03],
			[.96, .04],
			[.97, .06],
			[.98, .07],
			[.99, .08],
			[1, .09],
			[1.01, .1],
			[1.03, .11],
			[1.04, .12],
			[1.06, .13],
			[1.07, .15],
			[1.09, .16],
			[1.1, .17],
			[1.12, .18]
		]),
		hinge: cmY([
			[1.31, -.25],
			[1.34, -.24],
			[1.37, -.23],
			[1.39, -.22],
			[1.39, -.2],
			[1.39, -.19],
			[1.39, -.18],
			[1.39, -.17],
			[1.39, -.16],
			[1.39, -.15],
			[1.31, -.14],
			[1.3, -.13],
			[1.29, -.11],
			[1.29, -.1],
			[1.28, -.09],
			[1.28, -.08],
			[1.28, -.07],
			[1.28, -.06],
			[1.27, -.05],
			[1.27, -.03],
			[1.27, -.02],
			[1.27, -.01],
			[1.26, -0],
			[1.26, .01],
			[1.26, .02],
			[1.26, .03],
			[1.26, .04],
			[1.26, .06],
			[1.26, .07],
			[1.26, .08],
			[1.26, .09],
			[1.26, .1],
			[1.26, .11],
			[1.26, .12],
			[1.26, .13],
			[1.26, .15],
			[1.27, .16],
			[1.27, .17],
			[1.28, .18]
		]),
		top: .002,
		bottom: -.0027,
		pivotMax: .013
	},
	"koi_ogon": {
		edge: cmY([
			[18.9, -4.78],
			[18.2, -4.58],
			[17.91, -4.38],
			[17.76, -4.18],
			[17.57, -3.97],
			[17.37, -3.77],
			[17.17, -3.57],
			[16.97, -3.37],
			[16.77, -3.17],
			[16.61, -2.97],
			[16.48, -2.76],
			[16.34, -2.56],
			[16.24, -2.36],
			[16.15, -2.16],
			[16.07, -1.96],
			[15.99, -1.76],
			[15.93, -1.55],
			[15.87, -1.35],
			[15.81, -1.15],
			[15.8, -.95],
			[15.8, -.75],
			[15.8, -.55],
			[15.8, -.35],
			[15.8, -.14],
			[15.85, .06],
			[15.92, .26],
			[15.99, .46],
			[16.09, .66],
			[16.21, .86],
			[16.32, 1.07],
			[16.44, 1.27],
			[16.56, 1.47],
			[16.68, 1.67],
			[16.87, 1.87],
			[17.07, 2.07],
			[17.28, 2.28],
			[17.48, 2.48],
			[17.62, 2.68],
			[17.86, 2.88]
		]),
		hinge: cmY([
			[19.14, -4.78],
			[20.38, -4.58],
			[21.19, -4.38],
			[22.08, -4.18],
			[22.08, -3.97],
			[21.64, -3.77],
			[21.27, -3.57],
			[21.07, -3.37],
			[20.88, -3.17],
			[20.74, -2.97],
			[20.61, -2.76],
			[20.49, -2.56],
			[20.43, -2.36],
			[20.37, -2.16],
			[20.32, -1.96],
			[20.26, -1.76],
			[20.21, -1.55],
			[20.16, -1.35],
			[20.11, -1.15],
			[20.1, -.95],
			[20.1, -.75],
			[20.1, -.55],
			[20.1, -.35],
			[20.1, -.14],
			[20.1, .06],
			[20.1, .26],
			[20.11, .46],
			[20.13, .66],
			[20.16, .86],
			[20.18, 1.07],
			[20.21, 1.27],
			[20.24, 1.47],
			[20.27, 1.67],
			[20.3, 1.87],
			[20.3, 2.07],
			[20.3, 2.28],
			[20.3, 2.48],
			[18.73, 2.68],
			[17.98, 2.88]
		]),
		top: .029,
		bottom: -.048,
		pivotMax: .207
	},
	"penguintetra": {
		edge: cmY([
			[1.95, -.41],
			[1.89, -.39],
			[1.86, -.37],
			[1.82, -.35],
			[1.8, -.33],
			[1.77, -.31],
			[1.76, -.29],
			[1.74, -.27],
			[1.69, -.25],
			[1.64, -.23],
			[1.63, -.21],
			[1.62, -.19],
			[1.62, -.17],
			[1.63, -.15],
			[1.64, -.13],
			[1.64, -.11],
			[1.66, -.09],
			[1.67, -.07],
			[1.68, -.05],
			[1.69, -.03],
			[1.7, -.02],
			[1.71, 0],
			[1.72, .02],
			[1.74, .04],
			[1.75, .06],
			[1.76, .08],
			[1.77, .1],
			[1.78, .12],
			[1.8, .14],
			[1.81, .16],
			[1.82, .18],
			[1.84, .2],
			[1.85, .22],
			[1.87, .24],
			[1.88, .26],
			[1.9, .28],
			[1.91, .3],
			[1.93, .32],
			[1.96, .34]
		]),
		hinge: cmY([
			[2.14, -.41],
			[2.2, -.39],
			[2.24, -.37],
			[2.24, -.35],
			[2.24, -.33],
			[2.24, -.31],
			[2.24, -.29],
			[2.16, -.27],
			[2.13, -.25],
			[2.12, -.23],
			[2.11, -.21],
			[2.1, -.19],
			[2.09, -.17],
			[2.08, -.15],
			[2.07, -.13],
			[2.06, -.11],
			[2.06, -.09],
			[2.05, -.07],
			[2.05, -.05],
			[2.04, -.03],
			[2.04, -.02],
			[2.04, 0],
			[2.04, .02],
			[2.04, .04],
			[2.04, .06],
			[2.04, .08],
			[2.05, .1],
			[2.05, .12],
			[2.06, .14],
			[2.06, .16],
			[2.06, .18],
			[2.05, .2],
			[2.05, .22],
			[2.05, .24],
			[2.04, .26],
			[2.03, .28],
			[2.02, .3],
			[2.01, .32],
			[2.01, .34]
		]),
		top: .0036,
		bottom: -.0043,
		pivotMax: .021
	},
	"abeny": {
		edge: cmY([
			[.67, -.2],
			[.62, -.19],
			[.59, -.18],
			[.57, -.16],
			[.56, -.15],
			[.56, -.14],
			[.56, -.13],
			[.56, -.12],
			[.57, -.11],
			[.57, -.09],
			[.58, -.08],
			[.58, -.07],
			[.58, -.06],
			[.59, -.05],
			[.59, -.03],
			[.6, -.02],
			[.6, -.01],
			[.6, 0],
			[.6, .01],
			[.6, .02],
			[.6, .04],
			[.6, .05],
			[.6, .06],
			[.59, .07],
			[.59, .08],
			[.58, .1],
			[.58, .11],
			[.58, .12],
			[.58, .13],
			[.58, .14],
			[.58, .16],
			[.59, .17],
			[.59, .18],
			[.59, .19],
			[.6, .2],
			[.6, .21],
			[.6, .23],
			[.61, .24],
			[.62, .25]
		]),
		hinge: cmY([
			[.81, -.2],
			[.81, -.19],
			[.81, -.18],
			[.81, -.16],
			[.81, -.15],
			[.81, -.14],
			[.81, -.13],
			[.8, -.12],
			[.79, -.11],
			[.77, -.09],
			[.76, -.08],
			[.75, -.07],
			[.75, -.06],
			[.74, -.05],
			[.73, -.03],
			[.73, -.02],
			[.73, -.01],
			[.72, 0],
			[.72, .01],
			[.72, .02],
			[.72, .04],
			[.72, .05],
			[.72, .06],
			[.72, .07],
			[.72, .08],
			[.72, .1],
			[.72, .11],
			[.72, .12],
			[.72, .13],
			[.72, .14],
			[.73, .16],
			[.73, .17],
			[.73, .18],
			[.73, .19],
			[.73, .2],
			[.73, .21],
			[.73, .23],
			[.72, .24],
			[.72, .25]
		]),
		top: .0027,
		bottom: -.0022,
		pivotMax: .0075
	},
	"electricyellow": {
		edge: cmY([
			[3, -.91],
			[2.84, -.87],
			[2.76, -.84],
			[2.7, -.8],
			[2.65, -.76],
			[2.61, -.73],
			[2.59, -.69],
			[2.56, -.65],
			[2.54, -.62],
			[2.52, -.58],
			[2.5, -.54],
			[2.48, -.51],
			[2.46, -.47],
			[2.45, -.43],
			[2.43, -.4],
			[2.42, -.36],
			[2.41, -.32],
			[2.4, -.29],
			[2.38, -.25],
			[2.37, -.21],
			[2.35, -.18],
			[2.34, -.14],
			[2.32, -.11],
			[2.31, -.07],
			[2.3, -.03],
			[2.28, 0],
			[2.28, .04],
			[2.29, .08],
			[2.31, .11],
			[2.33, .15],
			[2.35, .19],
			[2.38, .22],
			[2.41, .26],
			[2.44, .3],
			[2.48, .33],
			[2.53, .37],
			[2.58, .41],
			[2.64, .44],
			[2.74, .48]
		]),
		hinge: cmY([
			[3.24, -.91],
			[3.24, -.87],
			[3.24, -.84],
			[3.24, -.8],
			[3.24, -.76],
			[3.1, -.73],
			[3.05, -.69],
			[3.02, -.65],
			[3, -.62],
			[2.98, -.58],
			[2.97, -.54],
			[2.96, -.51],
			[2.95, -.47],
			[2.95, -.43],
			[2.94, -.4],
			[2.94, -.36],
			[2.93, -.32],
			[2.93, -.29],
			[2.93, -.25],
			[2.93, -.21],
			[2.94, -.18],
			[2.94, -.14],
			[2.94, -.11],
			[2.95, -.07],
			[2.96, -.03],
			[2.96, 0],
			[2.96, .04],
			[2.95, .08],
			[2.95, .11],
			[2.95, .15],
			[2.94, .19],
			[2.93, .22],
			[2.93, .26],
			[2.92, .3],
			[2.91, .33],
			[2.9, .37],
			[2.9, .41],
			[2.89, .44],
			[2.88, .48]
		]),
		top: .005,
		bottom: -.0093,
		pivotMax: .0302
	},
	"germanram": {
		edge: cmY([
			[1.95, -.64],
			[1.85, -.6],
			[1.79, -.56],
			[1.76, -.52],
			[1.73, -.48],
			[1.7, -.44],
			[1.68, -.4],
			[1.66, -.36],
			[1.64, -.32],
			[1.62, -.28],
			[1.6, -.24],
			[1.58, -.2],
			[1.57, -.16],
			[1.55, -.12],
			[1.54, -.08],
			[1.53, -.04],
			[1.52, -0],
			[1.51, .04],
			[1.5, .08],
			[1.5, .11],
			[1.49, .15],
			[1.48, .19],
			[1.46, .23],
			[1.45, .27],
			[1.44, .31],
			[1.44, .35],
			[1.44, .39],
			[1.43, .43],
			[1.43, .47],
			[1.43, .51],
			[1.44, .55],
			[1.45, .59],
			[1.45, .63],
			[1.46, .67],
			[1.47, .71],
			[1.49, .75],
			[1.5, .79],
			[1.52, .83],
			[1.56, .87]
		]),
		hinge: cmY([
			[2.16, -.64],
			[2.18, -.6],
			[2.18, -.56],
			[2.18, -.52],
			[2.18, -.48],
			[2.14, -.44],
			[2.12, -.4],
			[2.1, -.36],
			[2.09, -.32],
			[2.07, -.28],
			[2.05, -.24],
			[2.04, -.2],
			[2.03, -.16],
			[2.01, -.12],
			[2, -.08],
			[2, -.04],
			[1.99, -0],
			[1.99, .04],
			[1.98, .08],
			[1.98, .11],
			[1.98, .15],
			[1.98, .19],
			[1.98, .23],
			[1.98, .27],
			[1.97, .31],
			[1.97, .35],
			[1.97, .39],
			[1.96, .43],
			[1.96, .47],
			[1.95, .51],
			[1.94, .55],
			[1.93, .59],
			[1.93, .63],
			[1.91, .67],
			[1.9, .71],
			[1.88, .75],
			[1.87, .79],
			[1.84, .83],
			[1.74, .87]
		]),
		top: .0089,
		bottom: -.0066,
		pivotMax: .0203
	},
	"clownloach": {
		edge: cmY([
			[3.86, -.93],
			[3.73, -.88],
			[3.65, -.83],
			[3.59, -.78],
			[3.54, -.74],
			[3.5, -.69],
			[3.47, -.64],
			[3.44, -.59],
			[3.41, -.54],
			[3.39, -.49],
			[3.38, -.44],
			[3.36, -.39],
			[3.36, -.35],
			[3.35, -.3],
			[3.34, -.25],
			[3.34, -.2],
			[3.34, -.15],
			[3.34, -.1],
			[3.35, -.05],
			[3.36, -.01],
			[3.37, .04],
			[3.38, .09],
			[3.4, .14],
			[3.41, .19],
			[3.42, .24],
			[3.44, .29],
			[3.45, .34],
			[3.47, .38],
			[3.48, .43],
			[3.49, .48],
			[3.51, .53],
			[3.53, .58],
			[3.55, .63],
			[3.57, .68],
			[3.59, .73],
			[3.62, .77],
			[3.65, .82],
			[3.69, .87],
			[3.76, .92]
		]),
		hinge: cmY([
			[4.14, -.93],
			[4.35, -.88],
			[4.36, -.83],
			[4.36, -.78],
			[4.36, -.74],
			[4.36, -.69],
			[4.28, -.64],
			[4.21, -.59],
			[4.17, -.54],
			[4.14, -.49],
			[4.11, -.44],
			[4.09, -.39],
			[4.07, -.35],
			[4.05, -.3],
			[4.03, -.25],
			[4.01, -.2],
			[3.99, -.15],
			[3.98, -.1],
			[3.97, -.05],
			[3.96, -.01],
			[3.96, .04],
			[3.95, .09],
			[3.95, .14],
			[3.94, .19],
			[3.94, .24],
			[3.95, .29],
			[3.95, .34],
			[3.95, .38],
			[3.95, .43],
			[3.96, .48],
			[3.96, .53],
			[3.96, .58],
			[3.97, .63],
			[3.97, .68],
			[3.97, .73],
			[3.96, .77],
			[3.96, .82],
			[3.95, .87],
			[3.89, .92]
		]),
		top: .0094,
		bottom: -.0095,
		pivotMax: .0406
	},
	"sterbai": {
		edge: cmY([
			[1.92, -.5],
			[1.86, -.48],
			[1.81, -.45],
			[1.77, -.43],
			[1.74, -.41],
			[1.71, -.38],
			[1.69, -.36],
			[1.66, -.33],
			[1.64, -.31],
			[1.62, -.29],
			[1.59, -.26],
			[1.57, -.24],
			[1.55, -.22],
			[1.53, -.19],
			[1.52, -.17],
			[1.52, -.14],
			[1.51, -.12],
			[1.51, -.1],
			[1.5, -.07],
			[1.5, -.05],
			[1.5, -.03],
			[1.5, -0],
			[1.5, .02],
			[1.5, .04],
			[1.5, .07],
			[1.5, .09],
			[1.5, .12],
			[1.5, .14],
			[1.5, .16],
			[1.5, .19],
			[1.5, .21],
			[1.5, .23],
			[1.51, .26],
			[1.52, .28],
			[1.53, .31],
			[1.55, .33],
			[1.56, .35],
			[1.59, .38],
			[1.62, .4]
		]),
		hinge: cmY([
			[2.01, -.5],
			[2.01, -.48],
			[2.01, -.45],
			[2.01, -.43],
			[2.01, -.41],
			[2.01, -.38],
			[1.99, -.36],
			[1.97, -.33],
			[1.95, -.31],
			[1.94, -.29],
			[1.92, -.26],
			[1.91, -.24],
			[1.9, -.22],
			[1.89, -.19],
			[1.88, -.17],
			[1.87, -.14],
			[1.86, -.12],
			[1.85, -.1],
			[1.84, -.07],
			[1.83, -.05],
			[1.82, -.03],
			[1.81, -0],
			[1.79, .02],
			[1.78, .04],
			[1.77, .07],
			[1.76, .09],
			[1.75, .12],
			[1.75, .14],
			[1.75, .16],
			[1.75, .19],
			[1.75, .21],
			[1.75, .23],
			[1.75, .26],
			[1.76, .28],
			[1.76, .31],
			[1.76, .33],
			[1.77, .35],
			[1.77, .38],
			[1.75, .4]
		]),
		top: .0042,
		bottom: -.0052,
		pivotMax: .0187
	},
	"sumatra": {
		edge: cmY([
			[2, -.67],
			[1.96, -.65],
			[1.92, -.62],
			[1.88, -.6],
			[1.85, -.57],
			[1.83, -.55],
			[1.81, -.52],
			[1.8, -.5],
			[1.78, -.47],
			[1.77, -.45],
			[1.75, -.43],
			[1.74, -.4],
			[1.73, -.38],
			[1.72, -.35],
			[1.71, -.33],
			[1.7, -.3],
			[1.69, -.28],
			[1.69, -.25],
			[1.68, -.23],
			[1.68, -.2],
			[1.68, -.18],
			[1.68, -.16],
			[1.69, -.13],
			[1.69, -.11],
			[1.7, -.08],
			[1.71, -.06],
			[1.72, -.03],
			[1.73, -.01],
			[1.74, .02],
			[1.75, .04],
			[1.77, .06],
			[1.78, .09],
			[1.8, .11],
			[1.81, .14],
			[1.82, .16],
			[1.84, .19],
			[1.86, .21],
			[1.88, .24],
			[1.91, .26]
		]),
		hinge: cmY([
			[2.23, -.67],
			[2.28, -.65],
			[2.28, -.62],
			[2.28, -.6],
			[2.28, -.57],
			[2.28, -.55],
			[2.28, -.52],
			[2.28, -.5],
			[2.25, -.47],
			[2.23, -.45],
			[2.21, -.43],
			[2.18, -.4],
			[2.16, -.38],
			[2.14, -.35],
			[2.12, -.33],
			[2.11, -.3],
			[2.1, -.28],
			[2.09, -.25],
			[2.08, -.23],
			[2.08, -.2],
			[2.07, -.18],
			[2.06, -.16],
			[2.06, -.13],
			[2.05, -.11],
			[2.05, -.08],
			[2.04, -.06],
			[2.04, -.03],
			[2.04, -.01],
			[2.04, .02],
			[2.04, .04],
			[2.05, .06],
			[2.05, .09],
			[2.06, .11],
			[2.07, .14],
			[2.07, .16],
			[2.08, .19],
			[2.1, .21],
			[2.08, .24],
			[2.04, .26]
		]),
		top: .0028,
		bottom: -.0069,
		pivotMax: .0213
	},
	"espei": {
		edge: cmY([
			[1.14, -.29],
			[1.12, -.27],
			[1.1, -.26],
			[1.08, -.24],
			[1.07, -.23],
			[1.06, -.21],
			[1.06, -.2],
			[1.05, -.18],
			[1.04, -.17],
			[1.03, -.15],
			[1.01, -.14],
			[1, -.12],
			[1, -.11],
			[1, -.09],
			[1, -.08],
			[1.01, -.06],
			[1.01, -.05],
			[1.01, -.03],
			[1.01, -.02],
			[1.02, 0],
			[1.02, .02],
			[1.03, .03],
			[1.03, .05],
			[1.04, .06],
			[1.04, .08],
			[1.05, .09],
			[1.05, .11],
			[1.06, .12],
			[1.07, .14],
			[1.08, .15],
			[1.08, .17],
			[1.09, .18],
			[1.1, .2],
			[1.12, .21],
			[1.12, .23],
			[1.13, .24],
			[1.14, .26],
			[1.15, .27],
			[1.17, .29]
		]),
		hinge: cmY([
			[1.3, -.29],
			[1.35, -.27],
			[1.36, -.26],
			[1.36, -.24],
			[1.36, -.23],
			[1.36, -.21],
			[1.36, -.2],
			[1.36, -.18],
			[1.3, -.17],
			[1.29, -.15],
			[1.28, -.14],
			[1.28, -.12],
			[1.27, -.11],
			[1.27, -.09],
			[1.26, -.08],
			[1.25, -.06],
			[1.25, -.05],
			[1.24, -.03],
			[1.24, -.02],
			[1.23, 0],
			[1.23, .02],
			[1.23, .03],
			[1.22, .05],
			[1.22, .06],
			[1.22, .08],
			[1.22, .09],
			[1.22, .11],
			[1.22, .12],
			[1.22, .14],
			[1.23, .15],
			[1.23, .17],
			[1.24, .18],
			[1.24, .2],
			[1.25, .21],
			[1.25, .23],
			[1.26, .24],
			[1.25, .26],
			[1.24, .27],
			[1.22, .29]
		]),
		top: .0031,
		bottom: -.0031,
		pivotMax: .0128
	},
	"zebradanio": {
		edge: cmY([
			[1.57, -.28],
			[1.56, -.27],
			[1.54, -.26],
			[1.53, -.25],
			[1.51, -.24],
			[1.5, -.23],
			[1.49, -.22],
			[1.47, -.2],
			[1.46, -.19],
			[1.45, -.18],
			[1.44, -.17],
			[1.41, -.16],
			[1.38, -.15],
			[1.37, -.14],
			[1.37, -.13],
			[1.37, -.12],
			[1.37, -.11],
			[1.37, -.1],
			[1.37, -.09],
			[1.38, -.07],
			[1.39, -.06],
			[1.39, -.05],
			[1.4, -.04],
			[1.4, -.03],
			[1.41, -.02],
			[1.42, -.01],
			[1.43, 0],
			[1.43, .01],
			[1.44, .02],
			[1.45, .03],
			[1.46, .04],
			[1.47, .05],
			[1.48, .07],
			[1.49, .08],
			[1.5, .09],
			[1.51, .1],
			[1.51, .11],
			[1.52, .12],
			[1.54, .13]
		]),
		hinge: cmY([
			[1.82, -.28],
			[1.85, -.27],
			[1.86, -.26],
			[1.86, -.25],
			[1.86, -.24],
			[1.8, -.23],
			[1.79, -.22],
			[1.77, -.2],
			[1.77, -.19],
			[1.76, -.18],
			[1.75, -.17],
			[1.74, -.16],
			[1.74, -.15],
			[1.73, -.14],
			[1.73, -.13],
			[1.72, -.12],
			[1.72, -.11],
			[1.72, -.1],
			[1.71, -.09],
			[1.71, -.07],
			[1.7, -.06],
			[1.7, -.05],
			[1.7, -.04],
			[1.7, -.03],
			[1.69, -.02],
			[1.69, -.01],
			[1.69, 0],
			[1.69, .01],
			[1.69, .02],
			[1.69, .03],
			[1.69, .04],
			[1.69, .05],
			[1.69, .07],
			[1.69, .08],
			[1.69, .09],
			[1.69, .1],
			[1.69, .11],
			[1.69, .12],
			[1.69, .13]
		]),
		top: .0015,
		bottom: -.003,
		pivotMax: .0174
	},
	"dwarfgourami": {
		edge: cmY([
			[2.14, -.46],
			[2.06, -.44],
			[2, -.42],
			[1.96, -.4],
			[1.92, -.38],
			[1.89, -.36],
			[1.86, -.34],
			[1.84, -.31],
			[1.82, -.29],
			[1.8, -.27],
			[1.79, -.25],
			[1.77, -.23],
			[1.76, -.21],
			[1.74, -.19],
			[1.73, -.17],
			[1.72, -.15],
			[1.71, -.13],
			[1.7, -.11],
			[1.68, -.09],
			[1.67, -.07],
			[1.66, -.04],
			[1.64, -.02],
			[1.62, -0],
			[1.63, .02],
			[1.63, .04],
			[1.64, .06],
			[1.65, .08],
			[1.66, .1],
			[1.67, .12],
			[1.68, .14],
			[1.69, .16],
			[1.7, .18],
			[1.72, .21],
			[1.73, .23],
			[1.74, .25],
			[1.76, .27],
			[1.78, .29],
			[1.81, .31],
			[1.84, .33]
		]),
		hinge: cmY([
			[2.34, -.46],
			[2.34, -.44],
			[2.34, -.42],
			[2.34, -.4],
			[2.34, -.38],
			[2.34, -.36],
			[2.34, -.34],
			[2.34, -.31],
			[2.34, -.29],
			[2.34, -.27],
			[2.34, -.25],
			[2.34, -.23],
			[2.21, -.21],
			[2.19, -.19],
			[2.18, -.17],
			[2.17, -.15],
			[2.15, -.13],
			[2.15, -.11],
			[2.15, -.09],
			[2.14, -.07],
			[2.14, -.04],
			[2.14, -.02],
			[2.13, -0],
			[2.13, .02],
			[2.12, .04],
			[2.12, .06],
			[2.12, .08],
			[2.12, .1],
			[2.12, .12],
			[2.12, .14],
			[2.12, .16],
			[2.12, .18],
			[2.12, .21],
			[2.12, .23],
			[2.13, .25],
			[2.14, .27],
			[2.15, .29],
			[2.12, .31],
			[2.04, .33]
		]),
		top: .0035,
		bottom: -.0048,
		pivotMax: .0219
	},
	"piranha": {
		edge: cmY([
			[8.52, -3.18],
			[8.07, -3.04],
			[7.79, -2.89],
			[7.5, -2.75],
			[7.27, -2.61],
			[7.08, -2.46],
			[6.92, -2.32],
			[6.77, -2.17],
			[6.63, -2.03],
			[6.49, -1.89],
			[6.37, -1.74],
			[6.3, -1.6],
			[6.23, -1.46],
			[6.18, -1.31],
			[6.14, -1.17],
			[6.11, -1.02],
			[6.1, -.88],
			[6.1, -.74],
			[6.1, -.59],
			[6.11, -.45],
			[6.14, -.31],
			[6.17, -.16],
			[6.2, -.02],
			[6.22, .12],
			[6.25, .27],
			[6.28, .41],
			[6.31, .56],
			[6.34, .7],
			[6.37, .84],
			[6.4, .99],
			[6.47, 1.13],
			[6.54, 1.27],
			[6.61, 1.42],
			[6.72, 1.56],
			[6.83, 1.71],
			[6.97, 1.85],
			[7.19, 1.99],
			[7.4, 2.14],
			[7.74, 2.28]
		]),
		hinge: cmY([
			[8.93, -3.18],
			[8.93, -3.04],
			[8.93, -2.89],
			[8.93, -2.75],
			[8.93, -2.61],
			[8.93, -2.46],
			[8.93, -2.32],
			[8.93, -2.17],
			[8.93, -2.03],
			[8.93, -1.89],
			[8.61, -1.74],
			[8.4, -1.6],
			[8.26, -1.46],
			[8.18, -1.31],
			[8.14, -1.17],
			[8.11, -1.02],
			[8.04, -.88],
			[7.97, -.74],
			[7.9, -.59],
			[7.87, -.45],
			[7.84, -.31],
			[7.81, -.16],
			[7.8, -.02],
			[7.8, .12],
			[7.8, .27],
			[7.8, .41],
			[7.83, .56],
			[7.86, .7],
			[7.89, .84],
			[7.92, .99],
			[7.95, 1.13],
			[7.97, 1.27],
			[8.01, 1.42],
			[8.08, 1.56],
			[8.15, 1.71],
			[8.22, 1.85],
			[8.26, 1.99],
			[8.23, 2.14],
			[7.86, 2.28]
		]),
		top: .023,
		bottom: -.032,
		pivotMax: .0831
	},
	"ainame": {
		edge: cmY([
			[10.54, -2.28],
			[10.23, -2.18],
			[9.96, -2.07],
			[9.8, -1.97],
			[9.66, -1.86],
			[9.56, -1.76],
			[9.47, -1.65],
			[9.4, -1.55],
			[9.33, -1.45],
			[9.28, -1.34],
			[9.25, -1.24],
			[9.21, -1.13],
			[9.18, -1.03],
			[9.14, -.93],
			[9.11, -.82],
			[9.07, -.72],
			[9.04, -.61],
			[9, -.51],
			[8.94, -.4],
			[8.87, -.3],
			[8.8, -.2],
			[8.76, -.09],
			[8.73, .01],
			[8.68, .12],
			[8.58, .22],
			[8.47, .33],
			[8.37, .43],
			[8.28, .53],
			[8.23, .64],
			[8.22, .74],
			[8.27, .85],
			[8.33, .95],
			[8.38, 1.05],
			[8.46, 1.16],
			[8.56, 1.26],
			[8.7, 1.37],
			[8.86, 1.47],
			[9.13, 1.58],
			[9.52, 1.68]
		]),
		hinge: cmY([
			[11.2, -2.28],
			[11.2, -2.18],
			[11.2, -2.07],
			[11.2, -1.97],
			[11.2, -1.86],
			[11.2, -1.76],
			[11.2, -1.65],
			[11.2, -1.55],
			[11.13, -1.45],
			[10.91, -1.34],
			[10.76, -1.24],
			[10.63, -1.13],
			[10.53, -1.03],
			[10.48, -.93],
			[10.44, -.82],
			[10.41, -.72],
			[10.37, -.61],
			[10.34, -.51],
			[10.3, -.4],
			[10.3, -.3],
			[10.3, -.2],
			[10.3, -.09],
			[10.3, .01],
			[10.3, .12],
			[10.33, .22],
			[10.36, .33],
			[10.38, .43],
			[10.41, .53],
			[10.43, .64],
			[10.46, .74],
			[10.49, .85],
			[10.51, .95],
			[10.54, 1.05],
			[10.57, 1.16],
			[10.6, 1.26],
			[10.63, 1.37],
			[10.66, 1.47],
			[10.69, 1.58],
			[10.46, 1.68]
		]),
		top: .017,
		bottom: -.023,
		pivotMax: .1075
	},
	"hatchet": {
		edge: cmY([
			[1.31, .01],
			[1.29, .02],
			[1.28, .03],
			[1.26, .04],
			[1.24, .04],
			[1.23, .05],
			[1.22, .06],
			[1.21, .07],
			[1.2, .08],
			[1.19, .09],
			[1.19, .1],
			[1.18, .11],
			[1.18, .11],
			[1.17, .12],
			[1.16, .13],
			[1.16, .14],
			[1.15, .15],
			[1.14, .16],
			[1.14, .17],
			[1.13, .17],
			[1.13, .18],
			[1.13, .19],
			[1.13, .2],
			[1.13, .21],
			[1.13, .22],
			[1.13, .23],
			[1.14, .24],
			[1.14, .24],
			[1.14, .25],
			[1.15, .26],
			[1.15, .27],
			[1.16, .28],
			[1.17, .29],
			[1.18, .3],
			[1.19, .31],
			[1.2, .31],
			[1.21, .32],
			[1.22, .33],
			[1.23, .34]
		]),
		hinge: cmY([
			[1.46, .01],
			[1.46, .02],
			[1.46, .03],
			[1.46, .04],
			[1.46, .04],
			[1.43, .05],
			[1.42, .06],
			[1.4, .07],
			[1.39, .08],
			[1.39, .09],
			[1.38, .1],
			[1.38, .11],
			[1.38, .11],
			[1.37, .12],
			[1.37, .13],
			[1.36, .14],
			[1.36, .15],
			[1.36, .16],
			[1.35, .17],
			[1.35, .17],
			[1.34, .18],
			[1.34, .19],
			[1.33, .2],
			[1.33, .21],
			[1.33, .22],
			[1.32, .23],
			[1.32, .24],
			[1.31, .24],
			[1.31, .25],
			[1.3, .26],
			[1.3, .27],
			[1.3, .28],
			[1.3, .29],
			[1.3, .3],
			[1.3, .31],
			[1.3, .31],
			[1.31, .32],
			[1.31, .33],
			[1.31, .34]
		]),
		top: .0036,
		bottom: -1e-4,
		pivotMax: .0138
	},
	"pearlgourami": {
		edge: cmY([
			[3.91, -.63],
			[3.77, -.59],
			[3.69, -.55],
			[3.64, -.5],
			[3.59, -.46],
			[3.56, -.42],
			[3.54, -.38],
			[3.51, -.34],
			[3.49, -.29],
			[3.46, -.25],
			[3.41, -.21],
			[3.34, -.17],
			[3.24, -.12],
			[3.17, -.08],
			[3.14, -.04],
			[3.15, 0],
			[3.16, .04],
			[3.18, .09],
			[3.19, .13],
			[3.21, .17],
			[3.23, .21],
			[3.25, .25],
			[3.27, .3],
			[3.29, .34],
			[3.31, .38],
			[3.34, .42],
			[3.36, .46],
			[3.38, .51],
			[3.41, .55],
			[3.44, .59],
			[3.47, .63],
			[3.5, .68],
			[3.53, .72],
			[3.56, .76],
			[3.6, .8],
			[3.64, .84],
			[3.69, .89],
			[3.76, .93],
			[3.86, .97]
		]),
		hinge: cmY([
			[4.33, -.63],
			[4.38, -.59],
			[4.38, -.55],
			[4.38, -.5],
			[4.38, -.46],
			[4.38, -.42],
			[4.12, -.38],
			[4.1, -.34],
			[4.08, -.29],
			[4.07, -.25],
			[4.06, -.21],
			[4.05, -.17],
			[4.03, -.12],
			[4.02, -.08],
			[4.01, -.04],
			[4, 0],
			[3.99, .04],
			[3.98, .09],
			[3.96, .13],
			[3.95, .17],
			[3.94, .21],
			[3.93, .25],
			[3.92, .3],
			[3.92, .34],
			[3.91, .38],
			[3.91, .42],
			[3.91, .46],
			[3.92, .51],
			[3.93, .55],
			[3.94, .59],
			[3.95, .63],
			[3.97, .68],
			[3.99, .72],
			[4.01, .76],
			[4.04, .8],
			[4.06, .84],
			[4.08, .89],
			[4.07, .93],
			[4.03, .97]
		]),
		top: .0099,
		bottom: -.0065,
		pivotMax: .041
	},
	"madara": {
		edge: cmY([
			[21.39, -5.98],
			[20.17, -5.71],
			[19.49, -5.43],
			[19.07, -5.16],
			[18.69, -4.89],
			[18.42, -4.62],
			[18.14, -4.34],
			[17.97, -4.07],
			[17.82, -3.8],
			[17.67, -3.53],
			[17.52, -3.25],
			[17.37, -2.98],
			[17.22, -2.71],
			[17.08, -2.44],
			[16.99, -2.16],
			[16.9, -1.89],
			[16.81, -1.62],
			[16.74, -1.35],
			[16.68, -1.07],
			[16.61, -.8],
			[16.55, -.53],
			[16.48, -.25],
			[16.42, .02],
			[16.34, .29],
			[16.25, .56],
			[16.18, .84],
			[16.14, 1.11],
			[16.1, 1.38],
			[16.1, 1.65],
			[16.1, 1.93],
			[16.23, 2.2],
			[16.43, 2.47],
			[16.63, 2.74],
			[16.81, 3.02],
			[16.99, 3.29],
			[17.13, 3.56],
			[17.27, 3.83],
			[17.86, 4.11],
			[21.28, 4.38]
		]),
		hinge: cmY([
			[21.76, -5.98],
			[23.27, -5.71],
			[23.27, -5.43],
			[23.27, -5.16],
			[23.27, -4.89],
			[23.27, -4.62],
			[22.84, -4.34],
			[22.57, -4.07],
			[22.3, -3.8],
			[22.1, -3.53],
			[21.93, -3.25],
			[21.77, -2.98],
			[21.61, -2.71],
			[21.47, -2.44],
			[21.33, -2.16],
			[21.2, -1.89],
			[21.07, -1.62],
			[20.96, -1.35],
			[20.85, -1.07],
			[20.74, -.8],
			[20.72, -.53],
			[20.76, -.25],
			[20.8, .02],
			[20.84, .29],
			[20.88, .56],
			[20.94, .84],
			[21.03, 1.11],
			[21.11, 1.38],
			[21.2, 1.65],
			[21.28, 1.93],
			[21.37, 2.2],
			[21.47, 2.47],
			[21.57, 2.74],
			[21.68, 3.02],
			[21.78, 3.29],
			[21.89, 3.56],
			[22.17, 3.83],
			[22.48, 4.11],
			[21.9, 4.38]
		]),
		top: .044,
		bottom: -.06,
		pivotMax: .2213
	},
	"asianarowana": {
		edge: cmY([
			[20.54, -4.68],
			[19.96, -4.46],
			[19.74, -4.24],
			[19.52, -4.02],
			[18.9, -3.8],
			[16.98, -3.58],
			[16.7, -3.36],
			[16.47, -3.14],
			[16.36, -2.92],
			[16.25, -2.7],
			[16.18, -2.48],
			[16.14, -2.26],
			[16.11, -2.04],
			[16.1, -1.82],
			[16.1, -1.6],
			[16.11, -1.38],
			[16.17, -1.16],
			[16.23, -.94],
			[16.29, -.72],
			[16.33, -.5],
			[16.37, -.28],
			[16.42, -.06],
			[16.5, .16],
			[16.59, .38],
			[16.56, .6],
			[16.52, .82],
			[16.55, 1.04],
			[16.62, 1.26],
			[16.69, 1.48],
			[16.86, 1.7],
			[17.04, 1.92],
			[17.22, 2.14],
			[17.4, 2.36],
			[17.58, 2.58],
			[17.8, 2.8],
			[18.02, 3.02],
			[18.28, 3.24],
			[18.55, 3.46],
			[18.87, 3.68]
		]),
		hinge: cmY([
			[21.49, -4.68],
			[22.44, -4.46],
			[23.07, -4.24],
			[23.08, -4.02],
			[23.08, -3.8],
			[23.08, -3.58],
			[23.08, -3.36],
			[23.08, -3.14],
			[23.08, -2.92],
			[22.85, -2.7],
			[22.49, -2.48],
			[22.34, -2.26],
			[22.19, -2.04],
			[22.02, -1.82],
			[21.8, -1.6],
			[21.58, -1.38],
			[21.43, -1.16],
			[21.32, -.94],
			[21.21, -.72],
			[21.1, -.5],
			[21, -.28],
			[20.9, -.06],
			[20.81, .16],
			[20.71, .38],
			[20.66, .6],
			[20.62, .82],
			[20.58, 1.04],
			[20.54, 1.26],
			[20.5, 1.48],
			[20.47, 1.7],
			[20.44, 1.92],
			[20.41, 2.14],
			[20.45, 2.36],
			[20.53, 2.58],
			[20.6, 2.8],
			[19.46, 3.02],
			[19.21, 3.24],
			[19.06, 3.46],
			[18.91, 3.68]
		]),
		top: .037,
		bottom: -.047,
		pivotMax: .2158
	},
	"guppy": {
		edge: cmY([
			[1.82, -.28],
			[1.8, -.27],
			[1.78, -.25],
			[1.77, -.24],
			[1.77, -.23],
			[1.76, -.21],
			[1.75, -.2],
			[1.75, -.19],
			[1.74, -.17],
			[1.73, -.16],
			[1.73, -.15],
			[1.73, -.14],
			[1.72, -.12],
			[1.72, -.11],
			[1.71, -.1],
			[1.71, -.08],
			[1.7, -.07],
			[1.7, -.06],
			[1.69, -.04],
			[1.68, -.03],
			[1.68, -.02],
			[1.67, -0],
			[1.67, .01],
			[1.68, .02],
			[1.68, .04],
			[1.69, .05],
			[1.7, .06],
			[1.7, .08],
			[1.71, .09],
			[1.72, .1],
			[1.73, .11],
			[1.74, .13],
			[1.75, .14],
			[1.77, .15],
			[1.78, .17],
			[1.8, .18],
			[1.82, .19],
			[1.84, .21],
			[1.89, .22]
		]),
		hinge: cmY([
			[1.99, -.28],
			[2.03, -.27],
			[2.07, -.25],
			[2.11, -.24],
			[2.14, -.23],
			[2.17, -.21],
			[2.17, -.2],
			[2.17, -.19],
			[2.17, -.17],
			[2.07, -.16],
			[2.05, -.15],
			[2.04, -.14],
			[2.03, -.12],
			[2.02, -.11],
			[2.02, -.1],
			[2.01, -.08],
			[2.01, -.07],
			[2, -.06],
			[2, -.04],
			[1.99, -.03],
			[1.99, -.02],
			[1.99, -0],
			[1.98, .01],
			[1.98, .02],
			[1.98, .04],
			[1.98, .05],
			[1.98, .06],
			[1.98, .08],
			[1.98, .09],
			[1.98, .1],
			[1.98, .11],
			[1.99, .13],
			[1.99, .14],
			[2, .15],
			[2, .17],
			[2.01, .18],
			[2.01, .19],
			[2.01, .21],
			[2.02, .22]
		]),
		top: .0024,
		bottom: -.003,
		pivotMax: .0205
	},
	"neonrainbow": {
		edge: cmY([
			[1.95, -.45],
			[1.9, -.43],
			[1.87, -.42],
			[1.84, -.4],
			[1.83, -.38],
			[1.81, -.37],
			[1.8, -.35],
			[1.79, -.34],
			[1.78, -.32],
			[1.77, -.3],
			[1.77, -.29],
			[1.76, -.27],
			[1.76, -.25],
			[1.76, -.24],
			[1.75, -.22],
			[1.74, -.21],
			[1.74, -.19],
			[1.73, -.17],
			[1.73, -.16],
			[1.73, -.14],
			[1.72, -.12],
			[1.71, -.11],
			[1.71, -.09],
			[1.7, -.07],
			[1.7, -.06],
			[1.7, -.04],
			[1.69, -.03],
			[1.69, -.01],
			[1.7, .01],
			[1.7, .02],
			[1.71, .04],
			[1.72, .06],
			[1.73, .07],
			[1.74, .09],
			[1.75, .1],
			[1.76, .12],
			[1.77, .14],
			[1.78, .15],
			[1.81, .17]
		]),
		hinge: cmY([
			[2.14, -.45],
			[2.19, -.43],
			[2.22, -.42],
			[2.24, -.4],
			[2.26, -.38],
			[2.26, -.37],
			[2.26, -.35],
			[2.26, -.34],
			[2.26, -.32],
			[2.26, -.3],
			[2.08, -.29],
			[2.07, -.27],
			[2.06, -.25],
			[2.06, -.24],
			[2.05, -.22],
			[2.05, -.21],
			[2.04, -.19],
			[2.04, -.17],
			[2.04, -.16],
			[2.04, -.14],
			[2.04, -.12],
			[2.04, -.11],
			[2.04, -.09],
			[2.05, -.07],
			[2.05, -.06],
			[2.05, -.04],
			[2.05, -.03],
			[2.06, -.01],
			[2.06, .01],
			[2.07, .02],
			[2.07, .04],
			[2.08, .06],
			[2.08, .07],
			[2.09, .09],
			[2.1, .1],
			[2.1, .12],
			[2.11, .14],
			[2.11, .15],
			[2.12, .17]
		]),
		top: .0019,
		bottom: -.0047,
		pivotMax: .0212
	},
	"managatsuo": {
		edge: cmY([
			[11.92, -2.58],
			[11.56, -2.47],
			[11.39, -2.36],
			[11.15, -2.25],
			[10.98, -2.14],
			[10.93, -2.03],
			[10.89, -1.92],
			[10.85, -1.81],
			[10.8, -1.7],
			[10.76, -1.59],
			[10.71, -1.49],
			[10.67, -1.38],
			[10.63, -1.27],
			[10.6, -1.16],
			[10.6, -1.05],
			[10.6, -.94],
			[10.58, -.83],
			[10.55, -.72],
			[10.53, -.61],
			[10.5, -.5],
			[10.46, -.39],
			[10.43, -.28],
			[10.4, -.17],
			[10.4, -.06],
			[10.4, .05],
			[10.42, .16],
			[10.46, .27],
			[10.49, .38],
			[10.56, .49],
			[10.63, .59],
			[10.7, .7],
			[10.7, .81],
			[10.71, .92],
			[10.74, 1.03],
			[10.78, 1.14],
			[10.95, 1.25],
			[11.14, 1.36],
			[11.21, 1.47],
			[11.29, 1.58]
		]),
		hinge: cmY([
			[12.29, -2.58],
			[12.15, -2.47],
			[11.76, -2.36],
			[11.65, -2.25],
			[11.58, -2.14],
			[11.54, -2.03],
			[11.51, -1.92],
			[11.52, -1.81],
			[11.55, -1.7],
			[11.58, -1.59],
			[11.61, -1.49],
			[11.65, -1.38],
			[11.69, -1.27],
			[11.74, -1.16],
			[11.78, -1.05],
			[11.82, -.94],
			[11.84, -.83],
			[11.87, -.72],
			[11.9, -.61],
			[11.94, -.5],
			[11.98, -.39],
			[12.03, -.28],
			[12.07, -.17],
			[12.12, -.06],
			[12.16, .05],
			[12.2, .16],
			[12.24, .27],
			[12.29, .38],
			[12.29, .49],
			[12.29, .59],
			[12.29, .7],
			[12.29, .81],
			[12.29, .92],
			[12.29, 1.03],
			[12.29, 1.14],
			[12.29, 1.25],
			[12.29, 1.36],
			[12.06, 1.47],
			[11.66, 1.58]
		]),
		top: .016,
		bottom: -.026,
		pivotMax: .1222
	},
	"budai": {
		edge: cmY([
			[14.87, -4.08],
			[14.54, -3.88],
			[14.2, -3.68],
			[13.89, -3.48],
			[13.73, -3.28],
			[13.57, -3.09],
			[13.41, -2.89],
			[13.25, -2.69],
			[13.09, -2.49],
			[12.93, -2.29],
			[12.77, -2.09],
			[12.63, -1.89],
			[12.5, -1.69],
			[12.36, -1.49],
			[12.22, -1.29],
			[12.06, -1.1],
			[11.9, -.9],
			[11.74, -.7],
			[11.59, -.5],
			[11.43, -.3],
			[11.28, -.1],
			[11.14, .1],
			[11.02, .3],
			[10.9, .5],
			[10.75, .69],
			[10.6, .89],
			[10.47, 1.09],
			[10.43, 1.29],
			[10.5, 1.49],
			[10.59, 1.69],
			[10.69, 1.89],
			[10.77, 2.09],
			[10.85, 2.29],
			[10.94, 2.49],
			[11.04, 2.68],
			[11.18, 2.88],
			[11.38, 3.08],
			[11.76, 3.28],
			[12.5, 3.48]
		]),
		hinge: cmY([
			[15.24, -4.08],
			[15.24, -3.88],
			[15.24, -3.68],
			[15.24, -3.48],
			[15.24, -3.28],
			[15.24, -3.09],
			[15.24, -2.89],
			[15.24, -2.69],
			[15.02, -2.49],
			[14.81, -2.29],
			[14.65, -2.09],
			[14.5, -1.89],
			[14.43, -1.69],
			[14.36, -1.49],
			[14.3, -1.29],
			[14.22, -1.1],
			[14.15, -.9],
			[14.07, -.7],
			[14, -.5],
			[13.92, -.3],
			[13.85, -.1],
			[13.78, .1],
			[13.7, .3],
			[13.66, .5],
			[13.62, .69],
			[13.58, .89],
			[13.54, 1.09],
			[13.5, 1.29],
			[13.46, 1.49],
			[13.42, 1.69],
			[13.38, 1.89],
			[13.34, 2.09],
			[13.3, 2.29],
			[13.32, 2.49],
			[13.34, 2.68],
			[13.36, 2.88],
			[13.38, 3.08],
			[13.4, 3.28],
			[12.68, 3.48]
		]),
		top: .035,
		bottom: -.041,
		pivotMax: .1424
	},
	"akahata": {
		edge: cmY([
			[9.25, -3.01],
			[8.93, -2.87],
			[8.64, -2.72],
			[8.39, -2.58],
			[8.15, -2.43],
			[7.99, -2.29],
			[7.84, -2.14],
			[7.7, -2],
			[7.58, -1.85],
			[7.47, -1.71],
			[7.35, -1.57],
			[7.25, -1.42],
			[7.17, -1.28],
			[7.08, -1.13],
			[6.99, -.99],
			[6.94, -.84],
			[6.88, -.7],
			[6.82, -.55],
			[6.75, -.41],
			[6.66, -.26],
			[6.57, -.12],
			[6.49, .02],
			[6.43, .17],
			[6.37, .31],
			[6.32, .46],
			[6.24, .6],
			[6.15, .75],
			[6.07, .89],
			[5.98, 1.04],
			[5.89, 1.18],
			[5.81, 1.32],
			[5.72, 1.47],
			[5.59, 1.61],
			[5.44, 1.76],
			[5.8, 1.9],
			[6.09, 2.05],
			[6.32, 2.19],
			[6.51, 2.34],
			[6.92, 2.48]
		]),
		hinge: cmY([
			[9.36, -3.01],
			[9.36, -2.87],
			[9.36, -2.72],
			[9.36, -2.58],
			[9.36, -2.43],
			[9.36, -2.29],
			[9.29, -2.14],
			[9, -2],
			[8.78, -1.85],
			[8.64, -1.71],
			[8.54, -1.57],
			[8.52, -1.42],
			[8.56, -1.28],
			[8.59, -1.13],
			[8.56, -.99],
			[8.51, -.84],
			[8.5, -.7],
			[8.5, -.55],
			[8.5, -.41],
			[8.51, -.26],
			[8.53, -.12],
			[8.55, .02],
			[8.58, .17],
			[8.6, .31],
			[8.65, .46],
			[8.7, .6],
			[8.75, .75],
			[8.8, .89],
			[8.87, 1.04],
			[8.94, 1.18],
			[9.01, 1.32],
			[9.08, 1.47],
			[9.16, 1.61],
			[9.23, 1.76],
			[9.3, 1.9],
			[9.36, 2.05],
			[9.36, 2.19],
			[8.09, 2.34],
			[7.66, 2.48]
		]),
		top: .025,
		bottom: -.0303,
		pivotMax: .0899
	},
	"kue": {
		edge: cmY([
			[17.47, -5.77],
			[16.63, -5.51],
			[15.9, -5.25],
			[15.33, -4.98],
			[14.93, -4.72],
			[14.56, -4.46],
			[14.26, -4.2],
			[13.97, -3.94],
			[13.68, -3.68],
			[13.45, -3.41],
			[13.22, -3.15],
			[12.99, -2.89],
			[12.83, -2.63],
			[12.67, -2.37],
			[12.5, -2.1],
			[12.36, -1.84],
			[12.21, -1.58],
			[12.07, -1.32],
			[11.9, -1.06],
			[11.73, -.79],
			[11.56, -.53],
			[11.37, -.27],
			[11.05, -.01],
			[10.73, .25],
			[10.36, .51],
			[9.95, .78],
			[9.42, 1.04],
			[9.1, 1.3],
			[9.36, 1.56],
			[9.62, 1.82],
			[9.89, 2.09],
			[10.17, 2.35],
			[10.47, 2.61],
			[10.77, 2.87],
			[11, 3.13],
			[11.22, 3.39],
			[11.48, 3.66],
			[11.88, 3.92],
			[13.64, 4.18]
		]),
		hinge: cmY([
			[17.53, -5.77],
			[17.53, -5.51],
			[17.53, -5.25],
			[17.53, -4.98],
			[17.53, -4.72],
			[17.13, -4.46],
			[16.47, -4.2],
			[16.15, -3.94],
			[16.06, -3.68],
			[16, -3.41],
			[16, -3.15],
			[16, -2.89],
			[15.92, -2.63],
			[15.85, -2.37],
			[15.79, -2.1],
			[15.76, -1.84],
			[15.73, -1.58],
			[15.7, -1.32],
			[15.72, -1.06],
			[15.74, -.79],
			[15.76, -.53],
			[15.78, -.27],
			[15.8, -.01],
			[15.83, .25],
			[15.86, .51],
			[15.9, .78],
			[15.93, 1.04],
			[15.96, 1.3],
			[16, 1.56],
			[16.09, 1.82],
			[16.19, 2.09],
			[16.3, 2.35],
			[16.41, 2.61],
			[16.55, 2.87],
			[16.7, 3.13],
			[16.86, 3.39],
			[17.02, 3.66],
			[17.19, 3.92],
			[15.54, 4.18]
		]),
		top: .042,
		bottom: -.0579,
		pivotMax: .1648
	},
	"aigo": {
		edge: cmY([
			[11.25, -2.2],
			[10.85, -2.08],
			[10.61, -1.95],
			[10.43, -1.83],
			[10.31, -1.71],
			[10.13, -1.58],
			[9.96, -1.46],
			[9.84, -1.34],
			[9.71, -1.21],
			[9.63, -1.09],
			[9.55, -.97],
			[9.47, -.85],
			[9.41, -.72],
			[9.35, -.6],
			[9.29, -.48],
			[9.23, -.35],
			[9.18, -.23],
			[9.14, -.11],
			[9.08, .02],
			[8.96, .14],
			[8.94, .26],
			[9.02, .39],
			[9.1, .51],
			[9.14, .63],
			[9.19, .76],
			[9.2, .88],
			[9.2, 1],
			[9.2, 1.13],
			[9.22, 1.25],
			[9.27, 1.37],
			[9.32, 1.49],
			[9.37, 1.62],
			[9.44, 1.74],
			[9.56, 1.86],
			[9.69, 1.99],
			[9.81, 2.11],
			[9.93, 2.23],
			[10.28, 2.36],
			[10.66, 2.48]
		]),
		hinge: cmY([
			[11.32, -2.2],
			[11.32, -2.08],
			[11.32, -1.95],
			[11.32, -1.83],
			[11.32, -1.71],
			[11.13, -1.58],
			[10.97, -1.46],
			[10.88, -1.34],
			[10.79, -1.21],
			[10.7, -1.09],
			[10.65, -.97],
			[10.6, -.85],
			[10.55, -.72],
			[10.5, -.6],
			[10.48, -.48],
			[10.46, -.35],
			[10.45, -.23],
			[10.43, -.11],
			[10.41, .02],
			[10.4, .14],
			[10.4, .26],
			[10.4, .39],
			[10.4, .51],
			[10.4, .63],
			[10.4, .76],
			[10.4, .88],
			[10.4, 1],
			[10.4, 1.13],
			[10.4, 1.25],
			[10.4, 1.37],
			[10.4, 1.49],
			[10.42, 1.62],
			[10.45, 1.74],
			[10.47, 1.86],
			[10.5, 1.99],
			[10.54, 2.11],
			[10.59, 2.23],
			[10.64, 2.36],
			[10.69, 2.48]
		]),
		top: .025,
		bottom: -.0222,
		pivotMax: .1072
	},
	"shiroguchi": {
		edge: cmY([
			[12.41, -3.18],
			[11.78, -3.04],
			[11.43, -2.9],
			[11.19, -2.76],
			[11.02, -2.62],
			[10.87, -2.47],
			[10.73, -2.33],
			[10.59, -2.19],
			[10.46, -2.05],
			[10.36, -1.91],
			[10.25, -1.77],
			[10.15, -1.63],
			[10.04, -1.49],
			[9.93, -1.35],
			[9.84, -1.21],
			[9.74, -1.06],
			[9.65, -.92],
			[9.55, -.78],
			[9.43, -.64],
			[9.25, -.5],
			[9.07, -.36],
			[8.92, -.22],
			[8.9, -.08],
			[8.9, .06],
			[8.94, .21],
			[8.99, .35],
			[9.05, .49],
			[9.1, .63],
			[9.15, .77],
			[9.21, .91],
			[9.31, 1.05],
			[9.41, 1.19],
			[9.51, 1.33],
			[9.61, 1.47],
			[9.72, 1.62],
			[9.86, 1.76],
			[10, 1.9],
			[10.28, 2.04],
			[10.64, 2.18]
		]),
		hinge: cmY([
			[12.79, -3.18],
			[12.79, -3.04],
			[12.79, -2.9],
			[12.79, -2.76],
			[12.79, -2.62],
			[12.79, -2.47],
			[12.57, -2.33],
			[12.29, -2.19],
			[12.09, -2.05],
			[12.05, -1.91],
			[12.02, -1.77],
			[11.99, -1.63],
			[11.96, -1.49],
			[11.94, -1.35],
			[11.92, -1.21],
			[11.91, -1.06],
			[11.93, -.92],
			[11.95, -.78],
			[11.97, -.64],
			[11.99, -.5],
			[12.01, -.36],
			[12.03, -.22],
			[12.05, -.08],
			[12.07, .06],
			[12.09, .21],
			[12.11, .35],
			[12.12, .49],
			[12.14, .63],
			[12.16, .77],
			[12.18, .91],
			[12.19, 1.05],
			[12.2, 1.19],
			[12.2, 1.33],
			[12.2, 1.47],
			[12.2, 1.62],
			[12.2, 1.76],
			[12.2, 1.9],
			[11.99, 2.04],
			[11.58, 2.18]
		]),
		top: .022,
		bottom: -.032,
		pivotMax: .1239
	},
	"matoudai": {
		edge: cmY([
			[11.98, -4.58],
			[11.85, -4.34],
			[11.68, -4.1],
			[11.38, -3.86],
			[11.06, -3.63],
			[10.72, -3.39],
			[10.34, -3.15],
			[9.92, -2.91],
			[9.45, -2.67],
			[9, -2.43],
			[8.64, -2.2],
			[8.39, -1.96],
			[8.21, -1.72],
			[7.93, -1.48],
			[7.53, -1.24],
			[6.91, -1],
			[6.57, -.77],
			[6.33, -.53],
			[6.19, -.29],
			[6.09, -.05],
			[6.04, .19],
			[6, .43],
			[6.04, .67],
			[6.08, .9],
			[6.14, 1.14],
			[6.21, 1.38],
			[6.28, 1.62],
			[6.36, 1.86],
			[6.45, 2.1],
			[6.54, 2.33],
			[6.64, 2.57],
			[6.76, 2.81],
			[6.87, 3.05],
			[7.01, 3.29],
			[7.16, 3.53],
			[7.32, 3.76],
			[7.5, 4],
			[7.74, 4.24],
			[8.25, 4.48]
		]),
		hinge: cmY([
			[10.94, -4.58],
			[10.94, -4.34],
			[10.94, -4.1],
			[10.94, -3.86],
			[10.94, -3.63],
			[10.94, -3.39],
			[10.94, -3.15],
			[10.94, -2.91],
			[10.94, -2.67],
			[10.94, -2.43],
			[10.94, -2.2],
			[10.94, -1.96],
			[10.94, -1.72],
			[10.8, -1.48],
			[10.59, -1.24],
			[10.38, -1],
			[10.18, -.77],
			[10.05, -.53],
			[9.92, -.29],
			[9.78, -.05],
			[9.68, .19],
			[9.61, .43],
			[9.55, .67],
			[9.48, .9],
			[9.42, 1.14],
			[9.37, 1.38],
			[9.32, 1.62],
			[9.28, 1.86],
			[9.24, 2.1],
			[9.2, 2.33],
			[9.22, 2.57],
			[9.25, 2.81],
			[9.27, 3.05],
			[9.29, 3.29],
			[9.29, 3.53],
			[9.26, 3.76],
			[9.24, 4],
			[9.22, 4.24],
			[8.88, 4.48]
		]),
		top: .045,
		bottom: -.046,
		pivotMax: .1006
	},
	"akanehanagoi": {
		edge: cmY([
			[3.02, -.86],
			[2.95, -.82],
			[2.89, -.78],
			[2.84, -.74],
			[2.81, -.7],
			[2.78, -.66],
			[2.76, -.62],
			[2.74, -.58],
			[2.72, -.54],
			[2.71, -.5],
			[2.7, -.45],
			[2.68, -.41],
			[2.68, -.37],
			[2.67, -.33],
			[2.66, -.29],
			[2.65, -.25],
			[2.63, -.21],
			[2.61, -.17],
			[2.59, -.13],
			[2.56, -.09],
			[2.54, -.05],
			[2.54, -.01],
			[2.56, .03],
			[2.58, .07],
			[2.61, .11],
			[2.63, .15],
			[2.66, .19],
			[2.69, .23],
			[2.72, .27],
			[2.75, .32],
			[2.78, .36],
			[2.81, .4],
			[2.85, .44],
			[2.89, .48],
			[2.93, .52],
			[2.99, .56],
			[3.05, .6],
			[3.13, .64],
			[3.2, .68]
		]),
		hinge: cmY([
			[3.33, -.86],
			[3.49, -.82],
			[3.61, -.78],
			[3.7, -.74],
			[3.7, -.7],
			[3.33, -.66],
			[3.3, -.62],
			[3.29, -.58],
			[3.28, -.54],
			[3.28, -.5],
			[3.29, -.45],
			[3.29, -.41],
			[3.3, -.37],
			[3.31, -.33],
			[3.33, -.29],
			[3.34, -.25],
			[3.35, -.21],
			[3.36, -.17],
			[3.37, -.13],
			[3.38, -.09],
			[3.39, -.05],
			[3.4, -.01],
			[3.41, .03],
			[3.42, .07],
			[3.42, .11],
			[3.43, .15],
			[3.44, .19],
			[3.44, .23],
			[3.44, .27],
			[3.44, .32],
			[3.44, .36],
			[3.44, .4],
			[3.44, .44],
			[3.44, .48],
			[3.43, .52],
			[3.43, .56],
			[3.41, .6],
			[3.39, .64],
			[3.33, .68]
		]),
		top: .007,
		bottom: -.0088,
		pivotMax: .0347
	},
	"honsomewake": {
		edge: cmY([
			[3.13, -.68],
			[3.01, -.64],
			[2.94, -.61],
			[2.88, -.57],
			[2.83, -.54],
			[2.79, -.5],
			[2.75, -.47],
			[2.73, -.43],
			[2.7, -.4],
			[2.67, -.36],
			[2.65, -.33],
			[2.63, -.29],
			[2.62, -.26],
			[2.6, -.22],
			[2.58, -.19],
			[2.56, -.15],
			[2.54, -.12],
			[2.52, -.08],
			[2.5, -.05],
			[2.48, -.01],
			[2.45, .02],
			[2.42, .06],
			[2.41, .09],
			[2.4, .13],
			[2.42, .16],
			[2.44, .2],
			[2.46, .23],
			[2.48, .27],
			[2.5, .3],
			[2.53, .34],
			[2.55, .37],
			[2.58, .41],
			[2.61, .44],
			[2.65, .48],
			[2.69, .51],
			[2.72, .55],
			[2.78, .58],
			[2.87, .62],
			[2.97, .65]
		]),
		hinge: cmY([
			[3.41, -.68],
			[3.57, -.64],
			[3.7, -.61],
			[3.81, -.57],
			[3.86, -.54],
			[3.86, -.5],
			[3.67, -.47],
			[3.63, -.43],
			[3.6, -.4],
			[3.58, -.36],
			[3.56, -.33],
			[3.54, -.29],
			[3.53, -.26],
			[3.52, -.22],
			[3.51, -.19],
			[3.51, -.15],
			[3.5, -.12],
			[3.5, -.08],
			[3.5, -.05],
			[3.51, -.01],
			[3.52, .02],
			[3.53, .06],
			[3.53, .09],
			[3.53, .13],
			[3.54, .16],
			[3.54, .2],
			[3.54, .23],
			[3.54, .27],
			[3.54, .3],
			[3.54, .34],
			[3.54, .37],
			[3.54, .41],
			[3.53, .44],
			[3.52, .48],
			[3.51, .51],
			[3.5, .55],
			[3.49, .58],
			[3.44, .62],
			[3.3, .65]
		]),
		top: .0067,
		bottom: -.007,
		pivotMax: .0361
	},
	"somewake": {
		edge: cmY([
			[3.94, -1.38],
			[4.02, -1.32],
			[4.05, -1.26],
			[3.9, -1.2],
			[4.18, -1.14],
			[4.09, -1.08],
			[4.02, -1.02],
			[3.95, -.95],
			[3.9, -.89],
			[3.86, -.83],
			[3.81, -.77],
			[3.78, -.71],
			[3.75, -.65],
			[3.72, -.59],
			[3.69, -.53],
			[3.65, -.47],
			[3.6, -.41],
			[3.58, -.35],
			[3.56, -.29],
			[3.56, -.23],
			[3.58, -.16],
			[3.6, -.1],
			[3.6, -.04],
			[3.6, .02],
			[3.6, .08],
			[3.6, .14],
			[3.6, .2],
			[3.6, .26],
			[3.6, .32],
			[3.6, .38],
			[3.62, .44],
			[3.64, .5],
			[3.67, .57],
			[3.69, .63],
			[3.74, .69],
			[3.8, .75],
			[3.86, .81],
			[3.95, .87],
			[4.09, .93]
		]),
		hinge: cmY([
			[3.94, -1.38],
			[4.06, -1.32],
			[4.7, -1.26],
			[4.7, -1.2],
			[4.7, -1.14],
			[4.7, -1.08],
			[4.63, -1.02],
			[4.52, -.95],
			[4.48, -.89],
			[4.45, -.83],
			[4.43, -.77],
			[4.42, -.71],
			[4.41, -.65],
			[4.4, -.59],
			[4.38, -.53],
			[4.36, -.47],
			[4.34, -.41],
			[4.33, -.35],
			[4.31, -.29],
			[4.3, -.23],
			[4.29, -.16],
			[4.28, -.1],
			[4.27, -.04],
			[4.26, .02],
			[4.25, .08],
			[4.25, .14],
			[4.25, .2],
			[4.25, .26],
			[4.25, .32],
			[4.25, .38],
			[4.25, .44],
			[4.25, .5],
			[4.26, .57],
			[4.28, .63],
			[4.3, .69],
			[4.3, .75],
			[4.3, .81],
			[4.3, .87],
			[4.21, .93]
		]),
		top: .0095,
		bottom: -.014,
		pivotMax: .044
	},
	"napoleon": {
		edge: cmY([
			[23.82, -12.38],
			[21.23, -11.91],
			[20.5, -11.43],
			[19.85, -10.96],
			[19.33, -10.49],
			[18.82, -10.02],
			[18.47, -9.54],
			[18.12, -9.07],
			[17.77, -8.6],
			[17.48, -8.13],
			[17.2, -7.65],
			[16.92, -7.18],
			[16.65, -6.71],
			[16.42, -6.24],
			[16.18, -5.76],
			[15.95, -5.29],
			[15.71, -4.82],
			[15.47, -4.35],
			[15.24, -3.87],
			[15, -3.4],
			[14.7, -2.93],
			[14.4, -2.45],
			[14.16, -1.98],
			[13.95, -1.51],
			[13.85, -1.04],
			[13.81, -.56],
			[13.94, -.09],
			[14.07, .38],
			[14.26, .85],
			[14.48, 1.33],
			[14.72, 1.8],
			[15, 2.27],
			[15.3, 2.74],
			[15.61, 3.22],
			[15.85, 3.69],
			[15.97, 4.16],
			[16.67, 4.63],
			[18.22, 5.11],
			[19.64, 5.58]
		]),
		hinge: cmY([
			[22.08, -12.38],
			[22.08, -11.91],
			[22.08, -11.43],
			[22.08, -10.96],
			[22.08, -10.49],
			[22.08, -10.02],
			[21.52, -9.54],
			[20.78, -9.07],
			[20.39, -8.6],
			[20, -8.13],
			[19.81, -7.65],
			[19.68, -7.18],
			[19.6, -6.71],
			[19.6, -6.24],
			[19.6, -5.76],
			[19.58, -5.29],
			[19.54, -4.82],
			[19.5, -4.35],
			[19.45, -3.87],
			[19.41, -3.4],
			[19.39, -2.93],
			[19.37, -2.45],
			[19.35, -1.98],
			[19.33, -1.51],
			[19.32, -1.04],
			[19.31, -.56],
			[19.37, -.09],
			[19.44, .38],
			[19.51, .85],
			[19.58, 1.33],
			[19.6, 1.8],
			[19.6, 2.27],
			[19.6, 2.74],
			[19.6, 3.22],
			[19.6, 3.69],
			[19.62, 4.16],
			[19.65, 4.63],
			[19.67, 5.11],
			[19.7, 5.58]
		]),
		top: .056,
		bottom: -.124,
		pivotMax: .202
	},
	"hatatate": {
		edge: cmY([
			[2.63, -.35],
			[2.58, -.33],
			[2.55, -.31],
			[2.51, -.29],
			[2.48, -.27],
			[2.45, -.24],
			[2.43, -.22],
			[2.42, -.2],
			[2.4, -.18],
			[2.38, -.16],
			[2.37, -.14],
			[2.36, -.12],
			[2.35, -.1],
			[2.35, -.08],
			[2.34, -.06],
			[2.33, -.03],
			[2.32, -.01],
			[2.31, .01],
			[2.31, .03],
			[2.3, .05],
			[2.29, .07],
			[2.28, .09],
			[2.27, .11],
			[2.25, .13],
			[2.24, .16],
			[2.23, .18],
			[2.24, .2],
			[2.26, .22],
			[2.28, .24],
			[2.3, .26],
			[2.31, .28],
			[2.32, .3],
			[2.34, .32],
			[2.35, .34],
			[2.38, .37],
			[2.4, .39],
			[2.42, .41],
			[2.45, .43],
			[2.52, .45]
		]),
		hinge: cmY([
			[2.83, -.35],
			[2.9, -.33],
			[2.92, -.31],
			[2.92, -.29],
			[2.76, -.27],
			[2.72, -.24],
			[2.7, -.22],
			[2.69, -.2],
			[2.68, -.18],
			[2.67, -.16],
			[2.66, -.14],
			[2.66, -.12],
			[2.65, -.1],
			[2.65, -.08],
			[2.64, -.06],
			[2.64, -.03],
			[2.64, -.01],
			[2.64, .01],
			[2.64, .03],
			[2.64, .05],
			[2.64, .07],
			[2.65, .09],
			[2.65, .11],
			[2.66, .13],
			[2.67, .16],
			[2.67, .18],
			[2.68, .2],
			[2.69, .22],
			[2.7, .24],
			[2.71, .26],
			[2.71, .28],
			[2.72, .3],
			[2.73, .32],
			[2.74, .34],
			[2.75, .37],
			[2.76, .39],
			[2.77, .41],
			[2.78, .43],
			[2.74, .45]
		]),
		top: .0047,
		bottom: -.0037,
		pivotMax: .0275
	},
	"rurisuzume": {
		edge: cmY([
			[2.47, -.68],
			[2.4, -.65],
			[2.34, -.63],
			[2.3, -.6],
			[2.26, -.57],
			[2.23, -.55],
			[2.21, -.52],
			[2.19, -.49],
			[2.17, -.47],
			[2.15, -.44],
			[2.14, -.41],
			[2.12, -.39],
			[2.11, -.36],
			[2.1, -.33],
			[2.08, -.31],
			[2.07, -.28],
			[2.06, -.25],
			[2.04, -.23],
			[2.03, -.2],
			[2.01, -.18],
			[1.99, -.15],
			[1.98, -.12],
			[1.97, -.1],
			[1.97, -.07],
			[1.99, -.04],
			[2.01, -.02],
			[2.02, .01],
			[2.03, .04],
			[2.04, .06],
			[2.05, .09],
			[2.07, .12],
			[2.11, .14],
			[2.13, .17],
			[2.16, .2],
			[2.19, .22],
			[2.22, .25],
			[2.26, .28],
			[2.29, .3],
			[2.35, .33]
		]),
		hinge: cmY([
			[2.72, -.68],
			[2.72, -.65],
			[2.72, -.63],
			[2.72, -.6],
			[2.72, -.57],
			[2.59, -.55],
			[2.55, -.52],
			[2.53, -.49],
			[2.51, -.47],
			[2.5, -.44],
			[2.5, -.41],
			[2.49, -.39],
			[2.48, -.36],
			[2.48, -.33],
			[2.47, -.31],
			[2.47, -.28],
			[2.46, -.25],
			[2.46, -.23],
			[2.46, -.2],
			[2.46, -.18],
			[2.45, -.15],
			[2.45, -.12],
			[2.45, -.1],
			[2.45, -.07],
			[2.45, -.04],
			[2.45, -.02],
			[2.46, .01],
			[2.46, .04],
			[2.46, .06],
			[2.47, .09],
			[2.48, .12],
			[2.49, .14],
			[2.49, .17],
			[2.5, .2],
			[2.51, .22],
			[2.52, .25],
			[2.53, .28],
			[2.55, .3],
			[2.56, .33]
		]),
		top: .0035,
		bottom: -.007,
		pivotMax: .0254
	},
	"nanyouhagi": {
		edge: cmY([
			[9.73, -2.38],
			[9.25, -2.24],
			[8.92, -2.11],
			[8.66, -1.97],
			[8.48, -1.84],
			[8.3, -1.7],
			[8.1, -1.57],
			[7.95, -1.43],
			[7.85, -1.29],
			[7.74, -1.16],
			[7.62, -1.02],
			[7.49, -.89],
			[7.39, -.75],
			[7.35, -.61],
			[7.32, -.48],
			[7.26, -.34],
			[7.17, -.21],
			[7.09, -.07],
			[7.06, .06],
			[7.02, .2],
			[6.98, .34],
			[6.91, .47],
			[6.9, .61],
			[6.92, .74],
			[6.99, .88],
			[7.03, 1.01],
			[7.06, 1.15],
			[7.1, 1.29],
			[7.13, 1.42],
			[7.16, 1.56],
			[7.2, 1.69],
			[7.2, 1.83],
			[7.2, 1.97],
			[7.2, 2.1],
			[7.21, 2.24],
			[7.26, 2.37],
			[7.31, 2.51],
			[7.44, 2.64],
			[7.96, 2.78]
		]),
		hinge: cmY([
			[9.25, -2.38],
			[9.25, -2.24],
			[9.25, -2.11],
			[9.25, -1.97],
			[9.25, -1.84],
			[9.25, -1.7],
			[9.25, -1.57],
			[9.25, -1.43],
			[9.02, -1.29],
			[8.92, -1.16],
			[8.82, -1.02],
			[8.76, -.89],
			[8.72, -.75],
			[8.67, -.61],
			[8.63, -.48],
			[8.58, -.34],
			[8.54, -.21],
			[8.51, -.07],
			[8.47, .06],
			[8.43, .2],
			[8.39, .34],
			[8.35, .47],
			[8.31, .61],
			[8.27, .74],
			[8.23, .88],
			[8.2, 1.01],
			[8.16, 1.15],
			[8.12, 1.29],
			[8.08, 1.42],
			[8.04, 1.56],
			[8, 1.69],
			[7.98, 1.83],
			[7.96, 1.97],
			[7.93, 2.1],
			[7.91, 2.24],
			[7.91, 2.37],
			[7.94, 2.51],
			[7.97, 2.64],
			[8, 2.78]
		]),
		top: .028,
		bottom: -.024,
		pivotMax: .0863
	},
	"tsubameuo": {
		edge: cmY([
			[15.62, -5.88],
			[14.27, -5.64],
			[13.71, -5.4],
			[13.25, -5.16],
			[12.92, -4.93],
			[12.59, -4.69],
			[12.39, -4.45],
			[12.18, -4.21],
			[11.99, -3.97],
			[11.87, -3.73],
			[11.75, -3.5],
			[11.63, -3.26],
			[11.52, -3.02],
			[11.42, -2.78],
			[11.32, -2.54],
			[11.23, -2.3],
			[11.16, -2.07],
			[11.06, -1.83],
			[10.94, -1.59],
			[10.83, -1.35],
			[10.72, -1.11],
			[10.63, -.87],
			[10.7, -.63],
			[10.84, -.4],
			[10.95, -.16],
			[11.03, .08],
			[11.1, .32],
			[11.14, .56],
			[11.18, .8],
			[11.22, 1.03],
			[11.26, 1.27],
			[11.3, 1.51],
			[11.34, 1.75],
			[11.38, 1.99],
			[11.45, 2.23],
			[11.55, 2.46],
			[11.65, 2.7],
			[11.77, 2.94],
			[12.16, 3.18]
		]),
		hinge: cmY([
			[15.95, -5.88],
			[15.95, -5.64],
			[15.95, -5.4],
			[15.95, -5.16],
			[15.95, -4.93],
			[15.95, -4.69],
			[15.95, -4.45],
			[15.73, -4.21],
			[15.32, -3.97],
			[15.12, -3.73],
			[15, -3.5],
			[14.89, -3.26],
			[14.83, -3.02],
			[14.77, -2.78],
			[14.71, -2.54],
			[14.68, -2.3],
			[14.65, -2.07],
			[14.63, -1.83],
			[14.6, -1.59],
			[14.57, -1.35],
			[14.55, -1.11],
			[14.53, -.87],
			[14.5, -.63],
			[14.5, -.4],
			[14.5, -.16],
			[14.5, .08],
			[14.5, .32],
			[14.5, .56],
			[14.5, .8],
			[14.5, 1.03],
			[14.5, 1.27],
			[14.51, 1.51],
			[14.54, 1.75],
			[14.57, 1.99],
			[14.59, 2.23],
			[14.63, 2.46],
			[14.67, 2.7],
			[14.58, 2.94],
			[12.84, 3.18]
		]),
		top: .032,
		bottom: -.059,
		pivotMax: .1495
	},
	"harisenbon": {
		edge: cmY([
			[9.6, -2.58],
			[8.94, -2.46],
			[8.27, -2.33],
			[7.75, -2.21],
			[7.18, -2.09],
			[6.93, -1.97],
			[6.69, -1.84],
			[6.44, -1.72],
			[6.3, -1.6],
			[6.18, -1.48],
			[6.05, -1.35],
			[5.98, -1.23],
			[5.94, -1.11],
			[5.9, -.99],
			[5.9, -.86],
			[5.9, -.74],
			[5.9, -.62],
			[5.9, -.5],
			[5.9, -.37],
			[5.9, -.25],
			[5.9, -.13],
			[5.9, -0],
			[5.94, .12],
			[5.98, .24],
			[6, .36],
			[6, .49],
			[6, .61],
			[6.07, .73],
			[6.1, .85],
			[6.1, .98],
			[6.2, 1.1],
			[6.33, 1.22],
			[6.52, 1.34],
			[6.7, 1.47],
			[6.88, 1.59],
			[7.12, 1.71],
			[7.37, 1.83],
			[7.61, 1.96],
			[8.02, 2.08]
		]),
		hinge: cmY([
			[9.46, -2.58],
			[9.46, -2.46],
			[9.33, -2.33],
			[9.21, -2.21],
			[9.09, -2.09],
			[9.01, -1.97],
			[8.93, -1.84],
			[8.85, -1.72],
			[8.77, -1.6],
			[8.7, -1.48],
			[8.67, -1.35],
			[8.65, -1.23],
			[8.62, -1.11],
			[8.6, -.99],
			[8.57, -.86],
			[8.54, -.74],
			[8.5, -.62],
			[8.52, -.5],
			[8.55, -.37],
			[8.57, -.25],
			[8.59, -.13],
			[8.6, -0],
			[8.6, .12],
			[8.6, .24],
			[8.62, .36],
			[8.65, .49],
			[8.68, .61],
			[8.7, .73],
			[8.7, .85],
			[8.7, .98],
			[8.7, 1.1],
			[8.67, 1.22],
			[8.64, 1.34],
			[8.61, 1.47],
			[8.6, 1.59],
			[8.6, 1.71],
			[8.58, 1.83],
			[8.5, 1.96],
			[8.41, 2.08]
		]),
		top: .021,
		bottom: -.026,
		pivotMax: .0884
	},
	"fueyakko": {
		edge: cmY([
			[3.8, -1.65],
			[3.57, -1.58],
			[3.43, -1.52],
			[3.3, -1.45],
			[3.18, -1.38],
			[3.12, -1.32],
			[3.05, -1.25],
			[2.99, -1.18],
			[2.94, -1.12],
			[2.9, -1.05],
			[2.86, -.98],
			[2.81, -.92],
			[2.77, -.85],
			[2.72, -.78],
			[2.68, -.72],
			[2.63, -.65],
			[2.58, -.58],
			[2.52, -.52],
			[2.45, -.45],
			[2.39, -.39],
			[2.36, -.32],
			[2.33, -.25],
			[2.29, -.19],
			[2.27, -.12],
			[2.25, -.05],
			[2.27, .01],
			[2.29, .08],
			[2.35, .15],
			[2.41, .21],
			[2.48, .28],
			[2.5, .35],
			[2.51, .41],
			[2.58, .48],
			[2.62, .55],
			[2.66, .61],
			[2.69, .68],
			[2.7, .75],
			[2.7, .81],
			[2.7, .88]
		]),
		hinge: cmY([
			[4.04, -1.65],
			[4.04, -1.58],
			[4.04, -1.52],
			[4.04, -1.45],
			[4.04, -1.38],
			[4.04, -1.32],
			[4.04, -1.25],
			[4.04, -1.18],
			[3.92, -1.12],
			[3.76, -1.05],
			[3.67, -.98],
			[3.62, -.92],
			[3.58, -.85],
			[3.55, -.78],
			[3.52, -.72],
			[3.5, -.65],
			[3.48, -.58],
			[3.46, -.52],
			[3.45, -.45],
			[3.44, -.39],
			[3.43, -.32],
			[3.42, -.25],
			[3.41, -.19],
			[3.4, -.12],
			[3.39, -.05],
			[3.38, .01],
			[3.38, .08],
			[3.38, .15],
			[3.37, .21],
			[3.37, .28],
			[3.37, .35],
			[3.38, .41],
			[3.39, .48],
			[3.39, .55],
			[3.39, .61],
			[3.32, .68],
			[3.21, .75],
			[3.07, .81],
			[2.94, .88]
		]),
		top: .009,
		bottom: -.0167,
		pivotMax: .0359
	},
	"gar": {
		edge: cmY([
			[14.88, -1.98],
			[14.36, -1.88],
			[14.16, -1.78],
			[13.98, -1.68],
			[13.85, -1.58],
			[13.71, -1.49],
			[13.59, -1.39],
			[13.52, -1.29],
			[13.44, -1.19],
			[13.37, -1.09],
			[13.3, -.99],
			[13.26, -.89],
			[13.22, -.79],
			[13.18, -.69],
			[13.14, -.59],
			[13.1, -.5],
			[13.06, -.4],
			[13.02, -.3],
			[12.98, -.2],
			[12.94, -.1],
			[12.9, -0],
			[12.9, .1],
			[12.9, .2],
			[12.9, .3],
			[12.9, .39],
			[12.94, .49],
			[12.98, .59],
			[13.02, .69],
			[13.06, .79],
			[13.1, .89],
			[13.16, .99],
			[13.22, 1.09],
			[13.29, 1.19],
			[13.41, 1.29],
			[13.55, 1.38],
			[13.68, 1.48],
			[13.86, 1.58],
			[14.06, 1.68],
			[14.42, 1.78]
		]),
		hinge: cmY([
			[15.86, -1.98],
			[16.65, -1.88],
			[17.37, -1.78],
			[17.77, -1.68],
			[18.19, -1.58],
			[18.73, -1.49],
			[18.78, -1.39],
			[17.81, -1.29],
			[17.91, -1.19],
			[18.01, -1.09],
			[18.11, -.99],
			[18.2, -.89],
			[18.23, -.79],
			[18.25, -.69],
			[18.28, -.59],
			[18.3, -.5],
			[18.3, -.4],
			[18.3, -.3],
			[18.3, -.2],
			[18.3, -.1],
			[18.3, -0],
			[18.3, .1],
			[18.3, .2],
			[18.3, .3],
			[18.3, .39],
			[18.24, .49],
			[18.18, .59],
			[18.13, .69],
			[18.07, .79],
			[18.01, .89],
			[17.91, .99],
			[17.81, 1.09],
			[17.71, 1.19],
			[17.59, 1.29],
			[17.45, 1.38],
			[17.32, 1.48],
			[16.89, 1.58],
			[16.39, 1.68],
			[15.82, 1.78]
		]),
		top: .018,
		bottom: -.02,
		pivotMax: .1857
	},
	"kakurekumanomi": {
		edge: cmY([
			[2.46, -.83],
			[2.4, -.8],
			[2.38, -.76],
			[2.37, -.73],
			[2.35, -.7],
			[2.33, -.66],
			[2.32, -.63],
			[2.3, -.6],
			[2.3, -.56],
			[2.3, -.53],
			[2.3, -.5],
			[2.27, -.47],
			[2.23, -.43],
			[2.2, -.4],
			[2.2, -.37],
			[2.2, -.33],
			[2.2, -.3],
			[2.18, -.27],
			[2.17, -.23],
			[2.15, -.2],
			[2.13, -.17],
			[2.12, -.13],
			[2.1, -.1],
			[2.07, -.07],
			[2.03, -.03],
			[2, -0],
			[2, .03],
			[2, .07],
			[2, .1],
			[2.03, .13],
			[2.06, .16],
			[2.1, .2],
			[2.13, .23],
			[2.16, .26],
			[2.2, .3],
			[2.22, .33],
			[2.24, .36],
			[2.26, .4],
			[2.29, .43]
		]),
		hinge: cmY([
			[3.13, -.83],
			[3.13, -.8],
			[3.13, -.76],
			[3.13, -.73],
			[3.13, -.7],
			[3.13, -.66],
			[3.13, -.63],
			[3, -.6],
			[2.96, -.56],
			[2.93, -.53],
			[2.9, -.5],
			[2.88, -.47],
			[2.87, -.43],
			[2.85, -.4],
			[2.83, -.37],
			[2.82, -.33],
			[2.8, -.3],
			[2.8, -.27],
			[2.8, -.23],
			[2.8, -.2],
			[2.8, -.17],
			[2.8, -.13],
			[2.8, -.1],
			[2.8, -.07],
			[2.8, -.03],
			[2.8, -0],
			[2.8, .03],
			[2.8, .07],
			[2.8, .1],
			[2.82, .13],
			[2.83, .16],
			[2.85, .2],
			[2.87, .23],
			[2.88, .26],
			[2.9, .3],
			[2.9, .33],
			[2.9, .36],
			[2.9, .4],
			[2.9, .43]
		]),
		top: .0045,
		bottom: -.0085,
		pivotMax: .0293
	},
	"tatejima": {
		edge: cmY([
			[9.25, -5.18],
			[8.74, -4.95],
			[8.46, -4.72],
			[8.23, -4.5],
			[8.08, -4.27],
			[7.93, -4.04],
			[7.84, -3.81],
			[7.76, -3.58],
			[7.7, -3.36],
			[7.7, -3.13],
			[7.7, -2.9],
			[7.72, -2.67],
			[7.76, -2.45],
			[7.8, -2.22],
			[7.84, -1.99],
			[7.89, -1.76],
			[8.01, -1.53],
			[8.01, -1.31],
			[7.78, -1.08],
			[7.54, -.85],
			[7.25, -.62],
			[7.06, -.39],
			[7.01, -.17],
			[7.09, .06],
			[7.16, .29],
			[7.24, .52],
			[7.32, .75],
			[7.39, .97],
			[7.46, 1.2],
			[7.52, 1.43],
			[7.59, 1.66],
			[7.68, 1.88],
			[7.78, 2.11],
			[7.87, 2.34],
			[7.98, 2.57],
			[8.1, 2.8],
			[8.21, 3.02],
			[8.35, 3.25],
			[8.49, 3.48]
		]),
		hinge: cmY([
			[9.37, -5.18],
			[10.13, -4.95],
			[10.74, -4.72],
			[11.21, -4.5],
			[11.57, -4.27],
			[11.57, -4.04],
			[11.57, -3.81],
			[11.57, -3.58],
			[11.57, -3.36],
			[11.57, -3.13],
			[10.63, -2.9],
			[10.45, -2.67],
			[10.37, -2.45],
			[10.32, -2.22],
			[10.34, -1.99],
			[10.41, -1.76],
			[10.49, -1.53],
			[10.58, -1.31],
			[10.67, -1.08],
			[10.72, -.85],
			[10.76, -.62],
			[10.8, -.39],
			[10.77, -.17],
			[10.73, .06],
			[10.7, .29],
			[10.66, .52],
			[10.63, .75],
			[10.58, .97],
			[10.5, 1.2],
			[10.42, 1.43],
			[10.32, 1.66],
			[10.21, 1.88],
			[10.09, 2.11],
			[9.98, 2.34],
			[9.87, 2.57],
			[9.72, 2.8],
			[9.54, 3.02],
			[9.24, 3.25],
			[8.56, 3.48]
		]),
		top: .035,
		bottom: -.052,
		pivotMax: .1082
	},
	"kiirohagi": {
		edge: cmY([
			[6.94, -1.58],
			[6.64, -1.48],
			[6.37, -1.38],
			[6.21, -1.28],
			[6.06, -1.17],
			[5.91, -1.07],
			[5.77, -.97],
			[5.67, -.87],
			[5.57, -.77],
			[5.48, -.67],
			[5.41, -.56],
			[5.34, -.46],
			[5.27, -.36],
			[5.21, -.26],
			[5.14, -.16],
			[5.09, -.06],
			[5.05, .05],
			[5.02, .15],
			[4.98, .25],
			[4.95, .35],
			[4.92, .45],
			[4.9, .55],
			[4.93, .65],
			[4.98, .76],
			[5, .86],
			[5, .96],
			[5, 1.06],
			[5, 1.16],
			[5, 1.26],
			[5, 1.37],
			[5.02, 1.47],
			[5.06, 1.57],
			[5.09, 1.67],
			[5.14, 1.77],
			[5.19, 1.87],
			[5.24, 1.98],
			[5.29, 2.08],
			[5.38, 2.18],
			[5.48, 2.28]
		]),
		hinge: cmY([
			[6.41, -1.58],
			[6.41, -1.48],
			[6.41, -1.38],
			[6.41, -1.28],
			[6.41, -1.17],
			[6.41, -1.07],
			[6.41, -.97],
			[6.41, -.87],
			[6.37, -.77],
			[6.28, -.67],
			[6.23, -.56],
			[6.18, -.46],
			[6.11, -.36],
			[6.04, -.26],
			[5.99, -.16],
			[5.95, -.06],
			[5.92, .05],
			[5.88, .15],
			[5.85, .25],
			[5.82, .35],
			[5.78, .45],
			[5.75, .55],
			[5.72, .65],
			[5.66, .76],
			[5.59, .86],
			[5.53, .96],
			[5.5, 1.06],
			[5.5, 1.16],
			[5.5, 1.26],
			[5.5, 1.37],
			[5.5, 1.47],
			[5.5, 1.57],
			[5.52, 1.67],
			[5.56, 1.77],
			[5.59, 1.87],
			[5.64, 1.98],
			[5.69, 2.08],
			[5.7, 2.18],
			[5.7, 2.28]
		]),
		top: .023,
		bottom: -.016,
		pivotMax: .0596
	},
	"miyuki": {
		edge: cmY([
			[1.23, -.23],
			[1.21, -.22],
			[1.2, -.21],
			[1.18, -.2],
			[1.17, -.19],
			[1.16, -.18],
			[1.15, -.17],
			[1.14, -.16],
			[1.13, -.15],
			[1.13, -.14],
			[1.12, -.12],
			[1.12, -.11],
			[1.11, -.1],
			[1.11, -.09],
			[1.1, -.08],
			[1.1, -.07],
			[1.1, -.06],
			[1.09, -.05],
			[1.09, -.04],
			[1.09, -.03],
			[1.09, -.02],
			[1.09, -.01],
			[1.09, 0],
			[1.09, .01],
			[1.09, .02],
			[1.09, .03],
			[1.1, .04],
			[1.1, .05],
			[1.11, .06],
			[1.12, .08],
			[1.12, .09],
			[1.13, .1],
			[1.14, .11],
			[1.15, .12],
			[1.16, .13],
			[1.18, .14],
			[1.19, .15],
			[1.2, .16],
			[1.21, .17]
		]),
		hinge: cmY([
			[1.36, -.23],
			[1.38, -.22],
			[1.38, -.21],
			[1.38, -.2],
			[1.38, -.19],
			[1.37, -.18],
			[1.35, -.17],
			[1.34, -.16],
			[1.33, -.15],
			[1.32, -.14],
			[1.31, -.12],
			[1.31, -.11],
			[1.31, -.1],
			[1.3, -.09],
			[1.3, -.08],
			[1.3, -.07],
			[1.3, -.06],
			[1.3, -.05],
			[1.29, -.04],
			[1.29, -.03],
			[1.29, -.02],
			[1.29, -.01],
			[1.28, 0],
			[1.28, .01],
			[1.28, .02],
			[1.28, .03],
			[1.28, .04],
			[1.28, .05],
			[1.28, .06],
			[1.28, .08],
			[1.29, .09],
			[1.29, .1],
			[1.29, .11],
			[1.3, .12],
			[1.3, .13],
			[1.31, .14],
			[1.31, .15],
			[1.32, .16],
			[1.33, .17]
		]),
		top: .0019,
		bottom: -.0025,
		pivotMax: .0133
	},
	"ranchu": {
		edge: cmY([
			[3.48, -1.88],
			[3.38, -1.78],
			[3.28, -1.68],
			[3.18, -1.58],
			[3.07, -1.47],
			[2.99, -1.37],
			[2.94, -1.27],
			[2.87, -1.17],
			[2.77, -1.07],
			[2.68, -.97],
			[2.63, -.86],
			[2.59, -.76],
			[2.55, -.66],
			[2.52, -.56],
			[2.5, -.46],
			[2.5, -.36],
			[2.52, -.25],
			[2.55, -.15],
			[2.58, -.05],
			[2.62, .05],
			[2.68, .15],
			[2.72, .25],
			[2.75, .35],
			[2.79, .46],
			[2.83, .56],
			[2.88, .66],
			[2.92, .76],
			[2.95, .86],
			[2.99, .96],
			[3, 1.07],
			[3, 1.17],
			[3, 1.27],
			[3, 1.37],
			[3, 1.47],
			[3, 1.57],
			[3.04, 1.68],
			[3.09, 1.78],
			[3.18, 1.88],
			[3.36, 1.98]
		]),
		hinge: cmY([
			[4.06, -1.88],
			[4.36, -1.78],
			[4.63, -1.68],
			[4.79, -1.58],
			[4.85, -1.47],
			[4.85, -1.37],
			[4.85, -1.27],
			[4.77, -1.17],
			[4.68, -1.07],
			[4.63, -.97],
			[4.58, -.86],
			[4.53, -.76],
			[4.49, -.66],
			[4.45, -.56],
			[4.42, -.46],
			[4.4, -.36],
			[4.4, -.25],
			[4.4, -.15],
			[4.42, -.05],
			[4.45, .05],
			[4.48, .15],
			[4.5, .25],
			[4.5, .35],
			[4.5, .46],
			[4.49, .56],
			[4.47, .66],
			[4.46, .76],
			[4.44, .86],
			[4.42, .96],
			[4.41, 1.07],
			[4.38, 1.17],
			[4.34, 1.27],
			[4.31, 1.37],
			[4.26, 1.47],
			[4.21, 1.57],
			[4.16, 1.68],
			[4.11, 1.78],
			[3.94, 1.88],
			[3.66, 1.98]
		]),
		top: .02,
		bottom: -.019,
		pivotMax: .0455
	},
	"ryukin": {
		edge: cmY([
			[5.46, -1.68],
			[5.33, -1.61],
			[5.19, -1.55],
			[4.98, -1.48],
			[4.91, -1.41],
			[4.84, -1.34],
			[4.78, -1.28],
			[4.71, -1.21],
			[4.67, -1.14],
			[4.64, -1.07],
			[4.6, -1.01],
			[4.54, -.94],
			[4.5, -.87],
			[4.5, -.8],
			[4.5, -.74],
			[4.48, -.67],
			[4.45, -.6],
			[4.42, -.53],
			[4.4, -.47],
			[4.4, -.4],
			[4.4, -.33],
			[4.4, -.27],
			[4.4, -.2],
			[4.4, -.13],
			[4.4, -.06],
			[4.4, 0],
			[4.4, .07],
			[4.42, .14],
			[4.45, .21],
			[4.49, .27],
			[4.53, .34],
			[4.57, .41],
			[4.62, .48],
			[4.66, .54],
			[4.71, .61],
			[4.78, .68],
			[4.85, .75],
			[4.91, .81],
			[4.98, .88]
		]),
		hinge: cmY([
			[5.84, -1.68],
			[5.97, -1.61],
			[6.11, -1.55],
			[6.13, -1.48],
			[6.13, -1.41],
			[6.13, -1.34],
			[6.08, -1.28],
			[6.01, -1.21],
			[5.94, -1.14],
			[5.87, -1.07],
			[5.81, -1.01],
			[5.78, -.94],
			[5.76, -.87],
			[5.73, -.8],
			[5.71, -.74],
			[5.69, -.67],
			[5.67, -.6],
			[5.64, -.53],
			[5.62, -.47],
			[5.6, -.4],
			[5.6, -.33],
			[5.6, -.27],
			[5.6, -.2],
			[5.6, -.13],
			[5.6, -.06],
			[5.6, 0],
			[5.6, .07],
			[5.6, .14],
			[5.6, .21],
			[5.6, .27],
			[5.6, .34],
			[5.6, .41],
			[5.64, .48],
			[5.67, .54],
			[5.39, .61],
			[5.32, .68],
			[5.25, .75],
			[5.17, .81],
			[5.04, .88]
		]),
		top: .009,
		bottom: -.017,
		pivotMax: .0576
	},
	"nishikigoi": {
		edge: cmY([
			[17.44, -4.98],
			[16.75, -4.75],
			[16.2, -4.52],
			[15.91, -4.29],
			[15.66, -4.06],
			[15.43, -3.83],
			[15.25, -3.6],
			[15.07, -3.37],
			[14.89, -3.14],
			[14.7, -2.91],
			[14.61, -2.67],
			[14.52, -2.44],
			[14.43, -2.21],
			[14.33, -1.98],
			[14.27, -1.75],
			[14.22, -1.52],
			[14.2, -1.29],
			[14.2, -1.06],
			[14.21, -.83],
			[14.25, -.6],
			[14.29, -.37],
			[14.35, -.14],
			[14.43, .09],
			[14.51, .32],
			[14.65, .55],
			[14.79, .78],
			[15.07, 1.01],
			[15.34, 1.24],
			[15.57, 1.47],
			[15.8, 1.71],
			[15.92, 1.94],
			[16.01, 2.17],
			[16.04, 2.4],
			[16.08, 2.63],
			[16.11, 2.86],
			[16.16, 3.09],
			[16.22, 3.32],
			[16.45, 3.55],
			[16.92, 3.78]
		]),
		hinge: cmY([
			[18.24, -4.98],
			[19.4, -4.75],
			[19.85, -4.52],
			[19.85, -4.29],
			[19.85, -4.06],
			[19.55, -3.83],
			[19.3, -3.6],
			[19.08, -3.37],
			[18.91, -3.14],
			[18.75, -2.91],
			[18.59, -2.67],
			[18.49, -2.44],
			[18.39, -2.21],
			[18.3, -1.98],
			[18.24, -1.75],
			[18.18, -1.52],
			[18.12, -1.29],
			[18.08, -1.06],
			[18.05, -.83],
			[18.01, -.6],
			[18.01, -.37],
			[18.04, -.14],
			[18.06, .09],
			[18.08, .32],
			[18.1, .55],
			[18.13, .78],
			[18.15, 1.01],
			[18.17, 1.24],
			[18.19, 1.47],
			[18.2, 1.71],
			[18.2, 1.94],
			[18.2, 2.17],
			[18.2, 2.4],
			[18.2, 2.63],
			[18.17, 2.86],
			[18.03, 3.09],
			[17.87, 3.32],
			[17.57, 3.55],
			[17.05, 3.78]
		]),
		top: .038,
		bottom: -.05,
		pivotMax: .186
	},
	"dojou": {
		edge: cmY([
			[4.07, -.49],
			[4.03, -.47],
			[3.99, -.45],
			[3.96, -.42],
			[3.94, -.4],
			[3.92, -.38],
			[3.9, -.36],
			[3.89, -.34],
			[3.87, -.32],
			[3.86, -.29],
			[3.85, -.27],
			[3.84, -.25],
			[3.83, -.23],
			[3.82, -.21],
			[3.82, -.18],
			[3.81, -.16],
			[3.81, -.14],
			[3.8, -.12],
			[3.8, -.1],
			[3.8, -.07],
			[3.8, -.05],
			[3.81, -.03],
			[3.81, -.01],
			[3.82, .01],
			[3.83, .03],
			[3.83, .06],
			[3.84, .08],
			[3.86, .1],
			[3.87, .12],
			[3.88, .14],
			[3.9, .17],
			[3.92, .19],
			[3.94, .21],
			[3.97, .23],
			[4.01, .25],
			[4.07, .27],
			[4.13, .3],
			[4.25, .32],
			[4.37, .34]
		]),
		hinge: cmY([
			[4.28, -.49],
			[4.35, -.47],
			[4.45, -.45],
			[4.53, -.42],
			[4.64, -.4],
			[4.71, -.38],
			[4.58, -.36],
			[4.51, -.34],
			[4.47, -.32],
			[4.44, -.29],
			[4.42, -.27],
			[4.4, -.25],
			[4.39, -.23],
			[4.37, -.21],
			[4.36, -.18],
			[4.35, -.16],
			[4.35, -.14],
			[4.34, -.12],
			[4.33, -.1],
			[4.32, -.07],
			[4.32, -.05],
			[4.31, -.03],
			[4.31, -.01],
			[4.31, .01],
			[4.31, .03],
			[4.31, .06],
			[4.32, .08],
			[4.32, .1],
			[4.33, .12],
			[4.34, .14],
			[4.36, .17],
			[4.37, .19],
			[4.38, .21],
			[4.4, .23],
			[4.42, .25],
			[4.44, .27],
			[4.46, .3],
			[4.49, .32],
			[4.52, .34]
		]),
		top: .0036,
		bottom: -.0051,
		pivotMax: .0447
	},
	"comet": {
		edge: cmY([
			[6.86, -1.38],
			[6.75, -1.32],
			[6.53, -1.27],
			[6.42, -1.21],
			[6.38, -1.15],
			[6.35, -1.1],
			[6.32, -1.04],
			[6.28, -.98],
			[6.23, -.93],
			[6.14, -.87],
			[6.02, -.81],
			[5.95, -.75],
			[5.9, -.7],
			[5.9, -.64],
			[5.89, -.58],
			[5.86, -.53],
			[5.84, -.47],
			[5.81, -.41],
			[5.8, -.36],
			[5.8, -.3],
			[5.8, -.24],
			[5.81, -.19],
			[5.87, -.13],
			[5.9, -.07],
			[5.9, -.02],
			[5.9, .04],
			[5.9, .1],
			[5.93, .15],
			[5.96, .21],
			[5.98, .27],
			[6.01, .33],
			[6.04, .38],
			[6.07, .44],
			[6.1, .5],
			[6.15, .55],
			[6.22, .61],
			[6.33, .67],
			[6.42, .72],
			[6.48, .78]
		]),
		hinge: cmY([
			[6.94, -1.38],
			[7.05, -1.32],
			[7.37, -1.27],
			[7.48, -1.21],
			[7.59, -1.15],
			[7.69, -1.1],
			[7.69, -1.04],
			[7.38, -.98],
			[7.33, -.93],
			[7.28, -.87],
			[7.26, -.81],
			[7.23, -.75],
			[7.2, -.7],
			[7.18, -.64],
			[7.16, -.58],
			[7.14, -.53],
			[7.12, -.47],
			[7.1, -.41],
			[7.1, -.36],
			[7.1, -.3],
			[7.1, -.24],
			[7.1, -.19],
			[7.1, -.13],
			[7.1, -.07],
			[7.1, -.02],
			[7.1, .04],
			[7.1, .1],
			[7.1, .15],
			[7.1, .21],
			[7.1, .27],
			[7.1, .33],
			[7.1, .38],
			[7.1, .44],
			[7.1, .5],
			[7.13, .55],
			[7.15, .61],
			[7.18, .67],
			[6.68, .72],
			[6.62, .78]
		]),
		top: .008,
		bottom: -.014,
		pivotMax: .0724
	},
	"garra": {
		edge: cmY([
			[3.15, -.58],
			[3.08, -.55],
			[3.05, -.52],
			[3.01, -.5],
			[2.98, -.47],
			[2.96, -.44],
			[2.94, -.41],
			[2.92, -.38],
			[2.9, -.36],
			[2.88, -.33],
			[2.87, -.3],
			[2.86, -.27],
			[2.85, -.25],
			[2.84, -.22],
			[2.83, -.19],
			[2.83, -.16],
			[2.83, -.13],
			[2.84, -.11],
			[2.84, -.08],
			[2.85, -.05],
			[2.86, -.02],
			[2.87, .01],
			[2.88, .03],
			[2.89, .06],
			[2.9, .09],
			[2.91, .12],
			[2.93, .15],
			[2.94, .17],
			[2.95, .2],
			[2.96, .23],
			[2.97, .26],
			[2.98, .28],
			[2.99, .31],
			[3, .34],
			[3.01, .37],
			[3.04, .4],
			[3.06, .42],
			[3.1, .45],
			[3.14, .48]
		]),
		hinge: cmY([
			[3.5, -.58],
			[3.5, -.55],
			[3.5, -.52],
			[3.5, -.5],
			[3.5, -.47],
			[3.5, -.44],
			[3.5, -.41],
			[3.49, -.38],
			[3.45, -.36],
			[3.41, -.33],
			[3.37, -.3],
			[3.34, -.27],
			[3.32, -.25],
			[3.31, -.22],
			[3.29, -.19],
			[3.28, -.16],
			[3.27, -.13],
			[3.27, -.11],
			[3.26, -.08],
			[3.26, -.05],
			[3.26, -.02],
			[3.25, .01],
			[3.25, .03],
			[3.25, .06],
			[3.26, .09],
			[3.26, .12],
			[3.26, .15],
			[3.27, .17],
			[3.27, .2],
			[3.28, .23],
			[3.29, .26],
			[3.29, .28],
			[3.3, .31],
			[3.31, .34],
			[3.32, .37],
			[3.34, .4],
			[3.35, .42],
			[3.38, .45],
			[3.36, .48]
		]),
		top: .005,
		bottom: -.006,
		pivotMax: .0338
	},
	"donko": {
		edge: cmY([
			[5.04, -1.28],
			[4.85, -1.22],
			[4.67, -1.16],
			[4.49, -1.09],
			[4.36, -1.03],
			[4.25, -.97],
			[4.16, -.91],
			[4.07, -.85],
			[3.98, -.78],
			[3.92, -.72],
			[3.86, -.66],
			[3.8, -.6],
			[3.73, -.53],
			[3.67, -.47],
			[3.61, -.41],
			[3.57, -.35],
			[3.54, -.29],
			[3.51, -.22],
			[3.46, -.16],
			[3.4, -.1],
			[3.34, -.04],
			[3.28, .02],
			[3.21, .09],
			[3.2, .15],
			[3.2, .21],
			[3.2, .27],
			[3.2, .33],
			[3.2, .4],
			[3.26, .46],
			[3.31, .52],
			[3.34, .58],
			[3.37, .65],
			[3.4, .71],
			[3.43, .77],
			[3.47, .83],
			[3.5, .89],
			[3.71, .96],
			[4.04, 1.02],
			[4.16, 1.08]
		]),
		hinge: cmY([
			[5.2, -1.28],
			[5.2, -1.22],
			[5.2, -1.16],
			[5.2, -1.09],
			[5.2, -1.03],
			[5.2, -.97],
			[5.2, -.91],
			[5.05, -.85],
			[4.98, -.78],
			[4.92, -.72],
			[4.88, -.66],
			[4.85, -.6],
			[4.82, -.53],
			[4.79, -.47],
			[4.76, -.41],
			[4.72, -.35],
			[4.69, -.29],
			[4.66, -.22],
			[4.63, -.16],
			[4.6, -.1],
			[4.6, -.04],
			[4.6, .02],
			[4.6, .09],
			[4.6, .15],
			[4.6, .21],
			[4.6, .27],
			[4.6, .33],
			[4.6, .4],
			[4.62, .46],
			[4.64, .52],
			[4.66, .58],
			[4.68, .65],
			[4.71, .71],
			[4.77, .77],
			[4.83, .83],
			[4.89, .89],
			[4.84, .96],
			[4.76, 1.02],
			[4.64, 1.08]
		]),
		top: .011,
		bottom: -.013,
		pivotMax: .0488
	},
	"wakasagi": {
		edge: cmY([
			[3.96, -.56],
			[3.88, -.53],
			[3.82, -.51],
			[3.76, -.48],
			[3.72, -.45],
			[3.68, -.43],
			[3.65, -.4],
			[3.63, -.37],
			[3.61, -.35],
			[3.58, -.32],
			[3.55, -.29],
			[3.54, -.26],
			[3.53, -.24],
			[3.52, -.21],
			[3.52, -.18],
			[3.51, -.16],
			[3.51, -.13],
			[3.52, -.1],
			[3.52, -.08],
			[3.53, -.05],
			[3.54, -.02],
			[3.55, 0],
			[3.56, .03],
			[3.57, .06],
			[3.58, .08],
			[3.6, .11],
			[3.61, .14],
			[3.62, .16],
			[3.65, .19],
			[3.67, .22],
			[3.7, .25],
			[3.73, .27],
			[3.76, .3],
			[3.79, .33],
			[3.83, .35],
			[3.88, .38],
			[3.93, .41],
			[3.99, .43],
			[4.04, .46]
		]),
		hinge: cmY([
			[4.24, -.56],
			[4.38, -.53],
			[4.47, -.51],
			[4.59, -.48],
			[4.59, -.45],
			[4.59, -.43],
			[4.55, -.4],
			[4.51, -.37],
			[4.48, -.35],
			[4.46, -.32],
			[4.44, -.29],
			[4.43, -.26],
			[4.42, -.24],
			[4.42, -.21],
			[4.41, -.18],
			[4.41, -.16],
			[4.4, -.13],
			[4.4, -.1],
			[4.4, -.08],
			[4.4, -.05],
			[4.41, -.02],
			[4.41, 0],
			[4.41, .03],
			[4.41, .06],
			[4.41, .08],
			[4.42, .11],
			[4.42, .14],
			[4.42, .16],
			[4.43, .19],
			[4.44, .22],
			[4.45, .25],
			[4.45, .27],
			[4.44, .3],
			[4.44, .33],
			[4.41, .35],
			[4.39, .38],
			[4.35, .41],
			[4.31, .43],
			[4.25, .46]
		]),
		top: .0048,
		bottom: -.0058,
		pivotMax: .045
	},
	"iwana": {
		edge: cmY([
			[9.54, -1.98],
			[9.28, -1.89],
			[9.15, -1.8],
			[9.01, -1.71],
			[8.87, -1.62],
			[8.74, -1.52],
			[8.66, -1.43],
			[8.6, -1.34],
			[8.53, -1.25],
			[8.47, -1.16],
			[8.41, -1.07],
			[8.35, -.98],
			[8.3, -.89],
			[8.27, -.8],
			[8.24, -.71],
			[8.2, -.61],
			[8.2, -.52],
			[8.2, -.43],
			[8.2, -.34],
			[8.23, -.25],
			[8.29, -.16],
			[8.35, -.07],
			[8.41, .02],
			[8.43, .11],
			[8.45, .21],
			[8.47, .3],
			[8.5, .39],
			[8.55, .48],
			[8.61, .57],
			[8.67, .66],
			[8.73, .75],
			[8.8, .84],
			[8.86, .93],
			[8.94, 1.02],
			[9.07, 1.12],
			[9.21, 1.21],
			[9.35, 1.3],
			[9.48, 1.39],
			[9.74, 1.48]
		]),
		hinge: cmY([
			[10.68, -1.98],
			[10.88, -1.89],
			[10.88, -1.8],
			[10.88, -1.71],
			[10.88, -1.62],
			[10.77, -1.52],
			[10.63, -1.43],
			[10.54, -1.34],
			[10.48, -1.25],
			[10.43, -1.16],
			[10.39, -1.07],
			[10.36, -.98],
			[10.33, -.89],
			[10.3, -.8],
			[10.27, -.71],
			[10.24, -.61],
			[10.21, -.52],
			[10.2, -.43],
			[10.2, -.34],
			[10.2, -.25],
			[10.21, -.16],
			[10.24, -.07],
			[10.27, .02],
			[10.3, .11],
			[10.34, .21],
			[10.37, .3],
			[10.4, .39],
			[10.42, .48],
			[10.44, .57],
			[10.47, .66],
			[10.49, .75],
			[10.52, .84],
			[10.57, .93],
			[10.6, 1.02],
			[10.6, 1.12],
			[10.59, 1.21],
			[10.5, 1.3],
			[10.41, 1.39],
			[10.16, 1.48]
		]),
		top: .015,
		bottom: -.02,
		pivotMax: .1064
	},
	"yoshinobori": {
		edge: cmY([
			[2.29, -.45],
			[2.24, -.43],
			[2.18, -.4],
			[2.15, -.38],
			[2.13, -.36],
			[2.1, -.33],
			[2.08, -.31],
			[2.07, -.29],
			[2.05, -.26],
			[2.03, -.24],
			[2.02, -.22],
			[2.01, -.19],
			[1.99, -.17],
			[1.98, -.15],
			[1.97, -.12],
			[1.96, -.1],
			[1.95, -.08],
			[1.94, -.05],
			[1.92, -.03],
			[1.91, -.01],
			[1.89, .02],
			[1.87, .04],
			[1.85, .07],
			[1.83, .09],
			[1.81, .11],
			[1.82, .14],
			[1.83, .16],
			[1.85, .18],
			[1.88, .21],
			[1.9, .23],
			[1.92, .25],
			[1.95, .28],
			[1.97, .3],
			[2, .32],
			[2.03, .35],
			[2.06, .37],
			[2.09, .39],
			[2.14, .42],
			[2.21, .44]
		]),
		hinge: cmY([
			[2.55, -.45],
			[2.55, -.43],
			[2.55, -.4],
			[2.55, -.38],
			[2.55, -.36],
			[2.55, -.33],
			[2.55, -.31],
			[2.51, -.29],
			[2.46, -.26],
			[2.44, -.24],
			[2.42, -.22],
			[2.41, -.19],
			[2.4, -.17],
			[2.39, -.15],
			[2.39, -.12],
			[2.38, -.1],
			[2.38, -.08],
			[2.37, -.05],
			[2.37, -.03],
			[2.37, -.01],
			[2.36, .02],
			[2.36, .04],
			[2.37, .07],
			[2.38, .09],
			[2.38, .11],
			[2.39, .14],
			[2.4, .16],
			[2.41, .18],
			[2.42, .21],
			[2.43, .23],
			[2.44, .25],
			[2.45, .28],
			[2.46, .3],
			[2.47, .32],
			[2.48, .35],
			[2.49, .37],
			[2.5, .39],
			[2.51, .42],
			[2.52, .44]
		]),
		top: .0046,
		bottom: -.0047,
		pivotMax: .0249
	},
	"wakin": {
		edge: cmY([
			[6.26, -1.88],
			[6.1, -1.8],
			[5.95, -1.72],
			[5.87, -1.65],
			[5.83, -1.57],
			[5.79, -1.49],
			[5.71, -1.41],
			[5.63, -1.33],
			[5.58, -1.26],
			[5.54, -1.18],
			[5.5, -1.1],
			[5.46, -1.02],
			[5.42, -.95],
			[5.38, -.87],
			[5.34, -.79],
			[5.31, -.71],
			[5.27, -.63],
			[5.23, -.56],
			[5.2, -.48],
			[5.2, -.4],
			[5.2, -.32],
			[5.2, -.24],
			[5.2, -.17],
			[5.2, -.09],
			[5.2, -.01],
			[5.23, .07],
			[5.27, .15],
			[5.31, .22],
			[5.35, .3],
			[5.39, .38],
			[5.43, .46],
			[5.47, .53],
			[5.51, .61],
			[5.59, .69],
			[5.67, .77],
			[5.75, .85],
			[5.8, .92],
			[5.8, 1],
			[5.88, 1.08]
		]),
		hinge: cmY([
			[6.74, -1.88],
			[6.9, -1.8],
			[7.08, -1.72],
			[7.08, -1.65],
			[7.08, -1.57],
			[7.08, -1.49],
			[7.08, -1.41],
			[6.97, -1.33],
			[6.81, -1.26],
			[6.69, -1.18],
			[6.67, -1.1],
			[6.64, -1.02],
			[6.62, -.95],
			[6.59, -.87],
			[6.56, -.79],
			[6.54, -.71],
			[6.51, -.63],
			[6.5, -.56],
			[6.5, -.48],
			[6.5, -.4],
			[6.5, -.32],
			[6.5, -.24],
			[6.5, -.17],
			[6.5, -.09],
			[6.5, -.01],
			[6.51, .07],
			[6.52, .15],
			[6.54, .22],
			[6.55, .3],
			[6.56, .38],
			[6.58, .46],
			[6.59, .53],
			[6.6, .61],
			[6.6, .69],
			[6.6, .77],
			[6.41, .85],
			[6.26, .92],
			[6.15, 1],
			[6.03, 1.08]
		]),
		top: .011,
		bottom: -.019,
		pivotMax: .0671
	},
	"discus_turq": {
		edge: cmY([
			[5.36, -2.38],
			[5.13, -2.28],
			[4.87, -2.17],
			[4.77, -2.07],
			[4.68, -1.96],
			[4.63, -1.86],
			[4.58, -1.75],
			[4.53, -1.65],
			[4.48, -1.55],
			[4.45, -1.44],
			[4.41, -1.34],
			[4.37, -1.23],
			[4.31, -1.13],
			[4.28, -1.03],
			[4.24, -.92],
			[4.21, -.82],
			[4.16, -.71],
			[4.1, -.61],
			[4, -.5],
			[4, -.4],
			[4, -.3],
			[4, -.19],
			[4.01, -.09],
			[4.06, .02],
			[4.11, .12],
			[4.14, .23],
			[4.18, .33],
			[4.21, .43],
			[4.25, .54],
			[4.28, .64],
			[4.33, .75],
			[4.4, .85],
			[4.47, .95],
			[4.56, 1.06],
			[4.66, 1.16],
			[4.77, 1.27],
			[4.87, 1.37],
			[5.05, 1.48],
			[5.34, 1.58]
		]),
		hinge: cmY([
			[5.81, -2.38],
			[5.81, -2.28],
			[5.81, -2.17],
			[5.81, -2.07],
			[5.81, -1.96],
			[5.68, -1.86],
			[5.63, -1.75],
			[5.57, -1.65],
			[5.5, -1.55],
			[5.43, -1.44],
			[5.39, -1.34],
			[5.37, -1.23],
			[5.35, -1.13],
			[5.33, -1.03],
			[5.3, -.92],
			[5.28, -.82],
			[5.25, -.71],
			[5.23, -.61],
			[5.2, -.5],
			[5.17, -.4],
			[5.15, -.3],
			[5.12, -.19],
			[5.1, -.09],
			[5.1, .02],
			[5.1, .12],
			[5.1, .23],
			[5.11, .33],
			[5.13, .43],
			[5.16, .54],
			[5.19, .64],
			[5.22, .75],
			[5.25, .85],
			[5.28, .95],
			[5.32, 1.06],
			[5.35, 1.16],
			[5.39, 1.27],
			[5.4, 1.37],
			[5.4, 1.48],
			[5.4, 1.58]
		]),
		top: .016,
		bottom: -.024,
		pivotMax: .0544
	},
	"discus_blue": {
		edge: cmY([
			[5.67, -2.38],
			[5.54, -2.29],
			[5.41, -2.21],
			[5.25, -2.12],
			[5.11, -2.04],
			[4.98, -1.95],
			[4.88, -1.87],
			[4.82, -1.78],
			[4.76, -1.69],
			[4.71, -1.61],
			[4.66, -1.52],
			[4.62, -1.44],
			[4.58, -1.35],
			[4.53, -1.26],
			[4.49, -1.18],
			[4.46, -1.09],
			[4.44, -1.01],
			[4.41, -.92],
			[4.36, -.84],
			[4.3, -.75],
			[4.24, -.66],
			[4.19, -.58],
			[4.16, -.49],
			[4.14, -.41],
			[4.11, -.32],
			[4.16, -.24],
			[4.2, -.15],
			[4.22, -.06],
			[4.26, .02],
			[4.31, .11],
			[4.39, .19],
			[4.4, .28],
			[4.4, .37],
			[4.5, .45],
			[4.64, .54],
			[4.72, .62],
			[4.81, .71],
			[4.89, .79],
			[5.06, .88]
		]),
		hinge: cmY([
			[5.86, -2.38],
			[5.86, -2.29],
			[5.86, -2.21],
			[5.86, -2.12],
			[5.86, -2.04],
			[5.86, -1.95],
			[5.83, -1.87],
			[5.68, -1.78],
			[5.6, -1.69],
			[5.55, -1.61],
			[5.51, -1.52],
			[5.5, -1.44],
			[5.5, -1.35],
			[5.5, -1.26],
			[5.49, -1.18],
			[5.45, -1.09],
			[5.4, -1.01],
			[5.37, -.92],
			[5.35, -.84],
			[5.32, -.75],
			[5.3, -.66],
			[5.3, -.58],
			[5.3, -.49],
			[5.27, -.41],
			[5.24, -.32],
			[5.21, -.24],
			[5.2, -.15],
			[5.2, -.06],
			[5.2, .02],
			[5.2, .11],
			[5.2, .19],
			[5.2, .28],
			[5.22, .37],
			[5.25, .45],
			[5.28, .54],
			[5.31, .62],
			[5.34, .71],
			[5.36, .79],
			[5.39, .88]
		]),
		top: .009,
		bottom: -.024,
		pivotMax: .0548
	},
	"discus_red": {
		edge: cmY([
			[5.26, -2.08],
			[5.1, -2],
			[5.02, -1.92],
			[4.95, -1.85],
			[4.87, -1.77],
			[4.8, -1.69],
			[4.76, -1.61],
			[4.72, -1.53],
			[4.68, -1.46],
			[4.64, -1.38],
			[4.6, -1.3],
			[4.56, -1.22],
			[4.52, -1.15],
			[4.49, -1.07],
			[4.46, -.99],
			[4.44, -.91],
			[4.41, -.83],
			[4.38, -.76],
			[4.34, -.68],
			[4.3, -.6],
			[4.26, -.52],
			[4.22, -.44],
			[4.18, -.37],
			[4.14, -.29],
			[4.11, -.21],
			[4.1, -.13],
			[4.1, -.05],
			[4.12, .02],
			[4.2, .1],
			[4.24, .18],
			[4.28, .26],
			[4.3, .33],
			[4.3, .41],
			[4.3, .49],
			[4.37, .57],
			[4.45, .65],
			[4.55, .72],
			[4.71, .8],
			[4.94, .88]
		]),
		hinge: cmY([
			[5.86, -2.08],
			[5.86, -2],
			[5.86, -1.92],
			[5.86, -1.85],
			[5.86, -1.77],
			[5.7, -1.69],
			[5.66, -1.61],
			[5.62, -1.53],
			[5.59, -1.46],
			[5.56, -1.38],
			[5.53, -1.3],
			[5.51, -1.22],
			[5.49, -1.15],
			[5.47, -1.07],
			[5.46, -.99],
			[5.44, -.91],
			[5.43, -.83],
			[5.41, -.76],
			[5.39, -.68],
			[5.36, -.6],
			[5.33, -.52],
			[5.3, -.44],
			[5.27, -.37],
			[5.24, -.29],
			[5.2, -.21],
			[5.19, -.13],
			[5.18, -.05],
			[5.16, .02],
			[5.15, .1],
			[5.14, .18],
			[5.12, .26],
			[5.11, .33],
			[5.1, .41],
			[5.08, .49],
			[5.07, .57],
			[5.05, .65],
			[5.04, .72],
			[5.02, .8],
			[5, .88]
		]),
		top: .009,
		bottom: -.021,
		pivotMax: .0548
	},
	"apisto": {
		edge: cmY([
			[2.42, -.6],
			[2.36, -.57],
			[2.32, -.54],
			[2.28, -.51],
			[2.24, -.49],
			[2.21, -.46],
			[2.18, -.43],
			[2.16, -.4],
			[2.14, -.37],
			[2.13, -.34],
			[2.11, -.31],
			[2.1, -.28],
			[2.09, -.26],
			[2.08, -.23],
			[2.07, -.2],
			[2.07, -.17],
			[2.06, -.14],
			[2.04, -.11],
			[2.03, -.08],
			[2.02, -.06],
			[2.01, -.03],
			[2, 0],
			[1.99, .03],
			[1.99, .06],
			[2.01, .09],
			[2.02, .12],
			[2.04, .15],
			[2.06, .17],
			[2.08, .2],
			[2.1, .23],
			[2.13, .26],
			[2.15, .29],
			[2.17, .32],
			[2.2, .35],
			[2.23, .38],
			[2.26, .4],
			[2.31, .43],
			[2.35, .46],
			[2.42, .49]
		]),
		hinge: cmY([
			[2.68, -.6],
			[2.76, -.57],
			[2.76, -.54],
			[2.76, -.51],
			[2.76, -.49],
			[2.76, -.46],
			[2.76, -.43],
			[2.72, -.4],
			[2.68, -.37],
			[2.66, -.34],
			[2.64, -.31],
			[2.62, -.28],
			[2.6, -.26],
			[2.59, -.23],
			[2.57, -.2],
			[2.56, -.17],
			[2.55, -.14],
			[2.54, -.11],
			[2.54, -.08],
			[2.53, -.06],
			[2.52, -.03],
			[2.51, 0],
			[2.51, .03],
			[2.51, .06],
			[2.5, .09],
			[2.5, .12],
			[2.5, .15],
			[2.5, .17],
			[2.5, .2],
			[2.5, .23],
			[2.5, .26],
			[2.5, .29],
			[2.5, .32],
			[2.51, .35],
			[2.51, .38],
			[2.51, .4],
			[2.52, .43],
			[2.52, .46],
			[2.53, .49]
		]),
		top: .0051,
		bottom: -.0062,
		pivotMax: .0258
	},
	"swordtail": {
		edge: cmY([
			[3.73, -.6],
			[3.66, -.58],
			[3.61, -.55],
			[3.57, -.53],
			[3.55, -.51],
			[3.52, -.48],
			[3.5, -.46],
			[3.49, -.43],
			[3.47, -.41],
			[3.46, -.39],
			[3.45, -.36],
			[3.44, -.34],
			[3.43, -.32],
			[3.42, -.29],
			[3.41, -.27],
			[3.4, -.24],
			[3.38, -.22],
			[3.36, -.2],
			[3.34, -.17],
			[3.32, -.15],
			[3.29, -.13],
			[3.25, -.1],
			[3.23, -.08],
			[3.24, -.06],
			[3.24, -.03],
			[3.25, -.01],
			[3.26, .02],
			[3.27, .04],
			[3.28, .06],
			[3.3, .09],
			[3.31, .11],
			[3.33, .13],
			[3.34, .16],
			[3.35, .18],
			[3.37, .21],
			[3.39, .23],
			[3.43, .25],
			[3.47, .28],
			[3.53, .3]
		]),
		hinge: cmY([
			[3.96, -.6],
			[4.02, -.58],
			[4.08, -.55],
			[4.15, -.53],
			[4.21, -.51],
			[4.21, -.48],
			[4.21, -.46],
			[4.21, -.43],
			[4.21, -.41],
			[4.21, -.39],
			[4.21, -.36],
			[4.21, -.34],
			[3.92, -.32],
			[3.92, -.29],
			[3.91, -.27],
			[3.9, -.24],
			[3.9, -.22],
			[3.89, -.2],
			[3.89, -.17],
			[3.88, -.15],
			[3.88, -.13],
			[3.87, -.1],
			[3.87, -.08],
			[3.87, -.06],
			[3.86, -.03],
			[3.86, -.01],
			[3.85, .02],
			[3.85, .04],
			[3.84, .06],
			[3.84, .09],
			[3.83, .11],
			[3.83, .13],
			[3.82, .16],
			[3.82, .18],
			[3.81, .21],
			[3.8, .23],
			[3.8, .25],
			[3.75, .28],
			[3.71, .3]
		]),
		top: .0032,
		bottom: -.0062,
		pivotMax: .0396
	},
	"silverarowana": {
		edge: cmY([
			[31.26, -5.28],
			[30.17, -5.02],
			[29.63, -4.77],
			[29.36, -4.51],
			[29.18, -4.25],
			[29.05, -4],
			[28.92, -3.74],
			[28.78, -3.48],
			[28.43, -3.23],
			[28.05, -2.97],
			[27.67, -2.71],
			[27.28, -2.45],
			[26.8, -2.2],
			[26.42, -1.94],
			[26.13, -1.68],
			[25.84, -1.43],
			[25.62, -1.17],
			[25.47, -.91],
			[25.35, -.66],
			[25.27, -.4],
			[25.19, -.14],
			[25.14, .11],
			[25.11, .37],
			[25.15, .63],
			[25.18, .88],
			[25.27, 1.14],
			[25.4, 1.4],
			[25.53, 1.65],
			[25.68, 1.91],
			[25.82, 2.17],
			[26.03, 2.43],
			[26.28, 2.68],
			[26.54, 2.94],
			[26.8, 3.2],
			[27.09, 3.45],
			[27.42, 3.71],
			[27.93, 3.97],
			[28.45, 4.22],
			[29.28, 4.48]
		]),
		hinge: cmY([
			[31.56, -5.28],
			[32.82, -5.02],
			[33.65, -4.77],
			[34.02, -4.51],
			[34.02, -4.25],
			[34.02, -4],
			[34.02, -3.74],
			[34.02, -3.48],
			[33.3, -3.23],
			[32.97, -2.97],
			[32.71, -2.71],
			[32.57, -2.45],
			[32.51, -2.2],
			[32.45, -1.94],
			[32.4, -1.68],
			[32.34, -1.43],
			[32.28, -1.17],
			[32.23, -.91],
			[32.16, -.66],
			[32.09, -.4],
			[32.03, -.14],
			[31.96, .11],
			[31.89, .37],
			[31.82, .63],
			[31.76, .88],
			[31.7, 1.14],
			[31.66, 1.4],
			[31.63, 1.65],
			[31.6, 1.91],
			[31.57, 2.17],
			[31.54, 2.43],
			[31.51, 2.68],
			[31.27, 2.94],
			[30.71, 3.2],
			[30.05, 3.45],
			[29.79, 3.71],
			[29.6, 3.97],
			[29.47, 4.22],
			[29.4, 4.48]
		]),
		top: .045,
		bottom: -.053,
		pivotMax: .3267
	},
	"otocinclus": {
		edge: cmY([
			[1.25, -.24],
			[1.24, -.23],
			[1.22, -.21],
			[1.21, -.2],
			[1.2, -.19],
			[1.19, -.17],
			[1.18, -.16],
			[1.17, -.14],
			[1.16, -.13],
			[1.15, -.12],
			[1.13, -.1],
			[1.12, -.09],
			[1.11, -.08],
			[1.11, -.06],
			[1.1, -.05],
			[1.1, -.03],
			[1.1, -.02],
			[1.1, -.01],
			[1.1, .01],
			[1.09, .02],
			[1.09, .03],
			[1.09, .05],
			[1.1, .06],
			[1.1, .07],
			[1.1, .09],
			[1.11, .1],
			[1.11, .12],
			[1.11, .13],
			[1.12, .14],
			[1.12, .16],
			[1.13, .17],
			[1.13, .18],
			[1.14, .2],
			[1.14, .21],
			[1.14, .23],
			[1.15, .24],
			[1.16, .25],
			[1.17, .27],
			[1.18, .28]
		]),
		hinge: cmY([
			[1.49, -.24],
			[1.49, -.23],
			[1.49, -.21],
			[1.49, -.2],
			[1.49, -.19],
			[1.49, -.17],
			[1.46, -.16],
			[1.44, -.14],
			[1.43, -.13],
			[1.42, -.12],
			[1.41, -.1],
			[1.4, -.09],
			[1.39, -.08],
			[1.39, -.06],
			[1.38, -.05],
			[1.37, -.03],
			[1.37, -.02],
			[1.36, -.01],
			[1.36, .01],
			[1.36, .02],
			[1.36, .03],
			[1.36, .05],
			[1.36, .06],
			[1.35, .07],
			[1.35, .09],
			[1.35, .1],
			[1.35, .12],
			[1.36, .13],
			[1.36, .14],
			[1.36, .16],
			[1.36, .17],
			[1.36, .18],
			[1.36, .2],
			[1.36, .21],
			[1.36, .23],
			[1.35, .24],
			[1.35, .25],
			[1.35, .27],
			[1.32, .28]
		]),
		top: .003,
		bottom: -.0026,
		pivotMax: .0139
	},
	"cherrybarb": {
		edge: cmY([
			[1.48, -.36],
			[1.44, -.35],
			[1.42, -.33],
			[1.4, -.32],
			[1.38, -.3],
			[1.36, -.29],
			[1.34, -.28],
			[1.32, -.26],
			[1.31, -.25],
			[1.29, -.23],
			[1.28, -.22],
			[1.27, -.21],
			[1.25, -.19],
			[1.25, -.18],
			[1.24, -.16],
			[1.24, -.15],
			[1.24, -.14],
			[1.23, -.12],
			[1.23, -.11],
			[1.23, -.09],
			[1.23, -.08],
			[1.24, -.07],
			[1.24, -.05],
			[1.24, -.04],
			[1.25, -.03],
			[1.25, -.01],
			[1.26, 0],
			[1.26, .02],
			[1.27, .03],
			[1.28, .04],
			[1.29, .06],
			[1.29, .07],
			[1.3, .09],
			[1.31, .1],
			[1.32, .11],
			[1.33, .13],
			[1.34, .14],
			[1.37, .16],
			[1.39, .17]
		]),
		hinge: cmY([
			[1.68, -.36],
			[1.68, -.35],
			[1.68, -.33],
			[1.68, -.32],
			[1.66, -.3],
			[1.63, -.29],
			[1.62, -.28],
			[1.61, -.26],
			[1.61, -.25],
			[1.6, -.23],
			[1.59, -.22],
			[1.59, -.21],
			[1.59, -.19],
			[1.58, -.18],
			[1.58, -.16],
			[1.58, -.15],
			[1.58, -.14],
			[1.58, -.12],
			[1.57, -.11],
			[1.57, -.09],
			[1.57, -.08],
			[1.57, -.07],
			[1.57, -.05],
			[1.57, -.04],
			[1.57, -.03],
			[1.57, -.01],
			[1.57, 0],
			[1.57, .02],
			[1.57, .03],
			[1.57, .04],
			[1.57, .06],
			[1.58, .07],
			[1.58, .09],
			[1.58, .1],
			[1.58, .11],
			[1.58, .13],
			[1.58, .14],
			[1.56, .16],
			[1.53, .17]
		]),
		top: .0019,
		bottom: -.0038,
		pivotMax: .0162
	},
	"akahire": {
		edge: cmY([
			[1.2, -.24],
			[1.19, -.23],
			[1.17, -.22],
			[1.16, -.21],
			[1.15, -.2],
			[1.14, -.2],
			[1.13, -.19],
			[1.12, -.18],
			[1.12, -.17],
			[1.11, -.16],
			[1.1, -.15],
			[1.08, -.14],
			[1.07, -.13],
			[1.06, -.12],
			[1.06, -.11],
			[1.05, -.11],
			[1.04, -.1],
			[1.04, -.09],
			[1.05, -.08],
			[1.05, -.07],
			[1.05, -.06],
			[1.06, -.05],
			[1.06, -.04],
			[1.06, -.03],
			[1.07, -.03],
			[1.08, -.02],
			[1.08, -.01],
			[1.09, 0],
			[1.09, .01],
			[1.1, .02],
			[1.11, .03],
			[1.11, .04],
			[1.12, .05],
			[1.13, .06],
			[1.13, .06],
			[1.14, .07],
			[1.15, .08],
			[1.15, .09],
			[1.16, .1]
		]),
		hinge: cmY([
			[1.38, -.24],
			[1.38, -.23],
			[1.38, -.22],
			[1.38, -.21],
			[1.38, -.2],
			[1.38, -.2],
			[1.37, -.19],
			[1.36, -.18],
			[1.35, -.17],
			[1.34, -.16],
			[1.33, -.15],
			[1.32, -.14],
			[1.32, -.13],
			[1.31, -.12],
			[1.31, -.11],
			[1.3, -.11],
			[1.3, -.1],
			[1.3, -.09],
			[1.29, -.08],
			[1.29, -.07],
			[1.29, -.06],
			[1.28, -.05],
			[1.28, -.04],
			[1.28, -.03],
			[1.28, -.03],
			[1.28, -.02],
			[1.28, -.01],
			[1.28, 0],
			[1.28, .01],
			[1.28, .02],
			[1.28, .03],
			[1.28, .04],
			[1.28, .05],
			[1.28, .06],
			[1.28, .06],
			[1.29, .07],
			[1.29, .08],
			[1.29, .09],
			[1.3, .1]
		]),
		top: .0012,
		bottom: -.0026,
		pivotMax: .0132
	},
	"blackmolly": {
		edge: cmY([
			[2.17, -.54],
			[2.12, -.51],
			[2.08, -.49],
			[2.05, -.46],
			[2.03, -.44],
			[2.01, -.41],
			[2, -.39],
			[1.99, -.36],
			[1.97, -.34],
			[1.96, -.31],
			[1.94, -.28],
			[1.93, -.26],
			[1.92, -.23],
			[1.92, -.21],
			[1.91, -.18],
			[1.91, -.16],
			[1.9, -.13],
			[1.9, -.11],
			[1.9, -.08],
			[1.89, -.05],
			[1.89, -.03],
			[1.9, -0],
			[1.91, .02],
			[1.91, .05],
			[1.92, .07],
			[1.93, .1],
			[1.94, .12],
			[1.96, .15],
			[1.97, .17],
			[1.98, .2],
			[2, .23],
			[2.01, .25],
			[2.03, .28],
			[2.04, .3],
			[2.06, .33],
			[2.07, .35],
			[2.1, .38],
			[2.13, .4],
			[2.17, .43]
		]),
		hinge: cmY([
			[2.35, -.54],
			[2.42, -.51],
			[2.49, -.49],
			[2.49, -.46],
			[2.49, -.44],
			[2.43, -.41],
			[2.4, -.39],
			[2.38, -.36],
			[2.37, -.34],
			[2.36, -.31],
			[2.35, -.28],
			[2.34, -.26],
			[2.34, -.23],
			[2.33, -.21],
			[2.32, -.18],
			[2.32, -.16],
			[2.31, -.13],
			[2.31, -.11],
			[2.31, -.08],
			[2.31, -.05],
			[2.31, -.03],
			[2.31, -0],
			[2.32, .02],
			[2.32, .05],
			[2.33, .07],
			[2.33, .1],
			[2.34, .12],
			[2.34, .15],
			[2.35, .17],
			[2.35, .2],
			[2.36, .23],
			[2.36, .25],
			[2.37, .28],
			[2.37, .3],
			[2.38, .33],
			[2.39, .35],
			[2.4, .38],
			[2.4, .4],
			[2.41, .43]
		]),
		top: .0045,
		bottom: -.0056,
		pivotMax: .024
	},
	"glowlight": {
		edge: cmY([
			[1.23, -.29],
			[1.21, -.28],
			[1.2, -.27],
			[1.19, -.26],
			[1.17, -.24],
			[1.16, -.23],
			[1.15, -.22],
			[1.14, -.21],
			[1.13, -.2],
			[1.12, -.19],
			[1.11, -.18],
			[1.1, -.17],
			[1.09, -.15],
			[1.09, -.14],
			[1.08, -.13],
			[1.08, -.12],
			[1.07, -.11],
			[1.07, -.1],
			[1.07, -.09],
			[1.07, -.08],
			[1.08, -.06],
			[1.08, -.05],
			[1.09, -.04],
			[1.09, -.03],
			[1.1, -.02],
			[1.11, -.01],
			[1.12, 0],
			[1.12, .02],
			[1.13, .03],
			[1.13, .04],
			[1.14, .05],
			[1.15, .06],
			[1.15, .07],
			[1.17, .08],
			[1.18, .09],
			[1.2, .11],
			[1.22, .12],
			[1.24, .13],
			[1.27, .14]
		]),
		hinge: cmY([
			[1.34, -.29],
			[1.38, -.28],
			[1.38, -.27],
			[1.38, -.26],
			[1.38, -.24],
			[1.38, -.23],
			[1.38, -.22],
			[1.36, -.21],
			[1.34, -.2],
			[1.32, -.19],
			[1.31, -.18],
			[1.3, -.17],
			[1.3, -.15],
			[1.29, -.14],
			[1.29, -.13],
			[1.28, -.12],
			[1.28, -.11],
			[1.27, -.1],
			[1.27, -.09],
			[1.27, -.08],
			[1.26, -.06],
			[1.26, -.05],
			[1.26, -.04],
			[1.26, -.03],
			[1.25, -.02],
			[1.25, -.01],
			[1.25, 0],
			[1.25, .02],
			[1.25, .03],
			[1.25, .04],
			[1.25, .05],
			[1.26, .06],
			[1.26, .07],
			[1.27, .08],
			[1.27, .09],
			[1.29, .11],
			[1.3, .12],
			[1.31, .13],
			[1.32, .14]
		]),
		top: .0016,
		bottom: -.0031,
		pivotMax: .0131
	},
	"platy": {
		edge: cmY([
			[1.76, -.37],
			[1.73, -.35],
			[1.71, -.33],
			[1.69, -.3],
			[1.68, -.28],
			[1.66, -.26],
			[1.65, -.24],
			[1.63, -.22],
			[1.62, -.2],
			[1.61, -.17],
			[1.6, -.15],
			[1.58, -.13],
			[1.57, -.11],
			[1.56, -.09],
			[1.55, -.06],
			[1.55, -.04],
			[1.54, -.02],
			[1.54, 0],
			[1.53, .02],
			[1.53, .05],
			[1.53, .07],
			[1.54, .09],
			[1.54, .11],
			[1.54, .13],
			[1.55, .15],
			[1.55, .18],
			[1.56, .2],
			[1.56, .22],
			[1.57, .24],
			[1.57, .26],
			[1.58, .29],
			[1.59, .31],
			[1.61, .33],
			[1.62, .35],
			[1.64, .37],
			[1.66, .39],
			[1.69, .42],
			[1.72, .44],
			[1.76, .46]
		]),
		hinge: cmY([
			[1.97, -.37],
			[1.97, -.35],
			[1.97, -.33],
			[1.92, -.3],
			[1.9, -.28],
			[1.88, -.26],
			[1.87, -.24],
			[1.87, -.22],
			[1.86, -.2],
			[1.86, -.17],
			[1.85, -.15],
			[1.85, -.13],
			[1.84, -.11],
			[1.83, -.09],
			[1.83, -.06],
			[1.82, -.04],
			[1.82, -.02],
			[1.81, 0],
			[1.81, .02],
			[1.8, .05],
			[1.8, .07],
			[1.8, .09],
			[1.79, .11],
			[1.78, .13],
			[1.78, .15],
			[1.78, .18],
			[1.78, .2],
			[1.78, .22],
			[1.78, .24],
			[1.78, .26],
			[1.78, .29],
			[1.78, .31],
			[1.78, .33],
			[1.79, .35],
			[1.79, .37],
			[1.79, .39],
			[1.79, .42],
			[1.8, .44],
			[1.8, .46]
		]),
		top: .0048,
		bottom: -.0039,
		pivotMax: .0185
	},
	"congotetra": {
		edge: cmY([
			[3, -.59],
			[2.91, -.56],
			[2.84, -.54],
			[2.8, -.51],
			[2.76, -.48],
			[2.65, -.46],
			[2.61, -.43],
			[2.57, -.4],
			[2.55, -.38],
			[2.54, -.35],
			[2.53, -.32],
			[2.53, -.3],
			[2.52, -.27],
			[2.52, -.24],
			[2.53, -.22],
			[2.54, -.19],
			[2.55, -.16],
			[2.56, -.14],
			[2.57, -.11],
			[2.58, -.08],
			[2.59, -.06],
			[2.6, -.03],
			[2.61, -.01],
			[2.63, .02],
			[2.64, .05],
			[2.65, .07],
			[2.66, .1],
			[2.67, .13],
			[2.69, .15],
			[2.7, .18],
			[2.71, .21],
			[2.73, .23],
			[2.74, .26],
			[2.75, .29],
			[2.76, .31],
			[2.79, .34],
			[2.82, .37],
			[2.86, .39],
			[2.91, .42]
		]),
		hinge: cmY([
			[3.22, -.59],
			[3.25, -.56],
			[3.25, -.54],
			[3.25, -.51],
			[3.25, -.48],
			[3.25, -.46],
			[3.22, -.43],
			[3.17, -.4],
			[3.14, -.38],
			[3.12, -.35],
			[3.11, -.32],
			[3.09, -.3],
			[3.08, -.27],
			[3.06, -.24],
			[3.05, -.22],
			[3.04, -.19],
			[3.04, -.16],
			[3.03, -.14],
			[3.03, -.11],
			[3.02, -.08],
			[3.02, -.06],
			[3.01, -.03],
			[3.01, -.01],
			[3.01, .02],
			[3, .05],
			[3, .07],
			[3, .1],
			[2.99, .13],
			[2.99, .15],
			[2.99, .18],
			[2.99, .21],
			[3, .23],
			[3, .26],
			[3.01, .29],
			[3.01, .31],
			[3.02, .34],
			[3.02, .37],
			[3.03, .39],
			[3.05, .42]
		]),
		top: .0044,
		bottom: -.0061,
		pivotMax: .031
	},
	"ugui": {
		edge: cmY([
			[8.76, -1.58],
			[8.4, -1.5],
			[8.31, -1.41],
			[8.23, -1.33],
			[8.09, -1.25],
			[7.96, -1.16],
			[7.88, -1.08],
			[7.8, -1],
			[7.71, -.91],
			[7.68, -.83],
			[7.65, -.75],
			[7.62, -.67],
			[7.6, -.58],
			[7.6, -.5],
			[7.6, -.42],
			[7.6, -.33],
			[7.6, -.25],
			[7.6, -.17],
			[7.6, -.08],
			[7.6, 0],
			[7.6, .08],
			[7.63, .17],
			[7.67, .25],
			[7.72, .33],
			[7.78, .42],
			[7.83, .5],
			[7.89, .58],
			[7.93, .67],
			[7.97, .75],
			[8.03, .83],
			[8.11, .91],
			[8.2, 1],
			[8.28, 1.08],
			[8.36, 1.16],
			[8.45, 1.25],
			[8.53, 1.33],
			[8.63, 1.41],
			[8.79, 1.5],
			[8.96, 1.58]
		]),
		hinge: cmY([
			[9.36, -1.58],
			[9.61, -1.5],
			[9.73, -1.41],
			[9.73, -1.33],
			[9.7, -1.25],
			[9.56, -1.16],
			[9.48, -1.08],
			[9.4, -1],
			[9.36, -.91],
			[9.32, -.83],
			[9.28, -.75],
			[9.26, -.67],
			[9.23, -.58],
			[9.2, -.5],
			[9.2, -.42],
			[9.2, -.33],
			[9.2, -.25],
			[9.2, -.17],
			[9.19, -.08],
			[9.17, 0],
			[9.14, .08],
			[9.11, .17],
			[9.11, .25],
			[9.13, .33],
			[9.15, .42],
			[9.17, .5],
			[9.2, .58],
			[9.2, .67],
			[9.2, .75],
			[9.2, .83],
			[9.2, .91],
			[9.2, 1],
			[9.2, 1.08],
			[9.2, 1.16],
			[9.2, 1.25],
			[9.18, 1.33],
			[9.12, 1.41],
			[9.07, 1.5],
			[9.01, 1.58]
		]),
		top: .016,
		bottom: -.016,
		pivotMax: .094
	},
	"angelfish": {
		edge: cmY([
			[4.96, -.98],
			[4.82, -.91],
			[4.74, -.84],
			[4.64, -.77],
			[4.5, -.7],
			[4.46, -.63],
			[4.43, -.56],
			[4.4, -.49],
			[4.36, -.42],
			[4.33, -.35],
			[4.29, -.28],
			[4.25, -.21],
			[4.22, -.14],
			[4.18, -.07],
			[4.15, 0],
			[4.11, .07],
			[4.12, .14],
			[4.16, .21],
			[4.19, .28],
			[4.2, .35],
			[4.21, .42],
			[4.25, .49],
			[4.28, .56],
			[4.3, .63],
			[4.3, .7],
			[4.3, .77],
			[4.32, .84],
			[4.36, .91],
			[4.39, .98],
			[4.43, 1.05],
			[4.46, 1.12],
			[4.5, 1.19],
			[4.5, 1.26],
			[4.5, 1.33],
			[4.5, 1.4],
			[4.54, 1.47],
			[4.57, 1.54],
			[4.62, 1.61],
			[4.76, 1.68]
		]),
		hinge: cmY([
			[5.44, -.98],
			[5.44, -.91],
			[5.44, -.84],
			[5.44, -.77],
			[5.44, -.7],
			[5.33, -.63],
			[5.28, -.56],
			[5.25, -.49],
			[5.21, -.42],
			[5.17, -.35],
			[5.14, -.28],
			[5.1, -.21],
			[5.07, -.14],
			[5.04, -.07],
			[5, 0],
			[4.96, .07],
			[4.93, .14],
			[4.9, .21],
			[4.9, .28],
			[4.9, .35],
			[4.9, .42],
			[4.9, .49],
			[4.9, .56],
			[4.9, .63],
			[4.9, .7],
			[4.9, .77],
			[4.9, .84],
			[4.9, .91],
			[4.9, .98],
			[4.9, 1.05],
			[4.91, 1.12],
			[4.93, 1.19],
			[4.95, 1.26],
			[4.98, 1.33],
			[5, 1.4],
			[5, 1.47],
			[5, 1.54],
			[4.99, 1.61],
			[4.92, 1.68]
		]),
		top: .017,
		bottom: -.01,
		pivotMax: .0509
	},
	"baratanago": {
		edge: cmY([
			[2.13, -.47],
			[2.08, -.45],
			[2.05, -.43],
			[2.02, -.41],
			[2, -.39],
			[1.99, -.37],
			[1.97, -.35],
			[1.96, -.33],
			[1.95, -.31],
			[1.94, -.29],
			[1.93, -.27],
			[1.93, -.25],
			[1.92, -.23],
			[1.92, -.21],
			[1.91, -.19],
			[1.91, -.17],
			[1.91, -.15],
			[1.91, -.13],
			[1.91, -.11],
			[1.91, -.08],
			[1.91, -.06],
			[1.92, -.04],
			[1.92, -.02],
			[1.92, -0],
			[1.93, .02],
			[1.93, .04],
			[1.94, .06],
			[1.94, .08],
			[1.95, .1],
			[1.96, .12],
			[1.96, .14],
			[1.97, .16],
			[1.98, .18],
			[1.99, .2],
			[2, .22],
			[2.01, .24],
			[2.02, .26],
			[2.05, .28],
			[2.1, .3]
		]),
		hinge: cmY([
			[2.34, -.47],
			[2.39, -.45],
			[2.42, -.43],
			[2.42, -.41],
			[2.42, -.39],
			[2.42, -.37],
			[2.42, -.35],
			[2.38, -.33],
			[2.35, -.31],
			[2.33, -.29],
			[2.31, -.27],
			[2.3, -.25],
			[2.29, -.23],
			[2.27, -.21],
			[2.26, -.19],
			[2.26, -.17],
			[2.25, -.15],
			[2.24, -.13],
			[2.23, -.11],
			[2.23, -.08],
			[2.22, -.06],
			[2.22, -.04],
			[2.22, -.02],
			[2.22, -0],
			[2.22, .02],
			[2.22, .04],
			[2.23, .06],
			[2.23, .08],
			[2.24, .1],
			[2.25, .12],
			[2.26, .14],
			[2.27, .16],
			[2.28, .18],
			[2.3, .2],
			[2.31, .22],
			[2.32, .24],
			[2.34, .26],
			[2.36, .28],
			[2.38, .3]
		]),
		top: .0032,
		bottom: -.0049,
		pivotMax: .0233
	},
	"yaritanago": {
		edge: cmY([
			[3.06, -.73],
			[3, -.7],
			[2.97, -.67],
			[2.95, -.64],
			[2.93, -.61],
			[2.92, -.58],
			[2.9, -.55],
			[2.88, -.53],
			[2.85, -.5],
			[2.83, -.47],
			[2.82, -.44],
			[2.8, -.41],
			[2.78, -.38],
			[2.75, -.35],
			[2.74, -.32],
			[2.72, -.29],
			[2.71, -.26],
			[2.71, -.23],
			[2.72, -.2],
			[2.74, -.18],
			[2.75, -.15],
			[2.75, -.12],
			[2.75, -.09],
			[2.75, -.06],
			[2.76, -.03],
			[2.78, 0],
			[2.79, .03],
			[2.82, .06],
			[2.88, .09],
			[2.91, .12],
			[2.92, .15],
			[2.94, .18],
			[2.95, .2],
			[2.97, .23],
			[2.98, .26],
			[3, .29],
			[3.04, .32],
			[3.1, .35],
			[3.13, .38]
		]),
		hinge: cmY([
			[3.44, -.73],
			[3.5, -.7],
			[3.63, -.67],
			[3.67, -.64],
			[3.72, -.61],
			[3.57, -.58],
			[3.51, -.55],
			[3.49, -.53],
			[3.47, -.5],
			[3.46, -.47],
			[3.44, -.44],
			[3.41, -.41],
			[3.4, -.38],
			[3.4, -.35],
			[3.4, -.32],
			[3.39, -.29],
			[3.36, -.26],
			[3.35, -.23],
			[3.35, -.2],
			[3.35, -.18],
			[3.35, -.15],
			[3.37, -.12],
			[3.38, -.09],
			[3.4, -.06],
			[3.4, -.03],
			[3.4, 0],
			[3.4, .03],
			[3.4, .06],
			[3.42, .09],
			[3.43, .12],
			[3.45, .15],
			[3.46, .18],
			[3.48, .2],
			[3.49, .23],
			[3.5, .26],
			[3.5, .29],
			[3.5, .32],
			[3.5, .35],
			[3.44, .38]
		]),
		top: .004,
		bottom: -.0075,
		pivotMax: .0351
	},
	"togecho": {
		edge: cmY([
			[6.84, -2.28],
			[6.52, -2.17],
			[6.2, -2.07],
			[5.96, -1.96],
			[5.85, -1.85],
			[5.72, -1.75],
			[5.56, -1.64],
			[5.45, -1.53],
			[5.38, -1.43],
			[5.31, -1.32],
			[5.24, -1.21],
			[5.17, -1.1],
			[5.1, -1],
			[5.05, -.89],
			[4.99, -.78],
			[4.94, -.68],
			[4.9, -.57],
			[4.9, -.46],
			[4.91, -.36],
			[4.95, -.25],
			[4.99, -.14],
			[5.04, -.04],
			[5.11, .07],
			[5.18, .18],
			[5.23, .28],
			[5.26, .39],
			[5.3, .5],
			[5.33, .6],
			[5.37, .71],
			[5.41, .82],
			[5.48, .93],
			[5.55, 1.03],
			[5.61, 1.14],
			[5.64, 1.25],
			[5.66, 1.35],
			[5.69, 1.46],
			[5.74, 1.57],
			[5.82, 1.67],
			[5.89, 1.78]
		]),
		hinge: cmY([
			[6.97, -2.28],
			[6.97, -2.17],
			[6.97, -2.07],
			[6.97, -1.96],
			[6.97, -1.85],
			[6.94, -1.75],
			[6.68, -1.64],
			[6.53, -1.53],
			[6.43, -1.43],
			[6.37, -1.32],
			[6.34, -1.21],
			[6.3, -1.1],
			[6.3, -1],
			[6.3, -.89],
			[6.3, -.78],
			[6.3, -.68],
			[6.3, -.57],
			[6.3, -.46],
			[6.3, -.36],
			[6.3, -.25],
			[6.3, -.14],
			[6.3, -.04],
			[6.3, .07],
			[6.32, .18],
			[6.34, .28],
			[6.36, .39],
			[6.38, .5],
			[6.4, .6],
			[6.42, .71],
			[6.44, .82],
			[6.47, .93],
			[6.49, 1.03],
			[6.5, 1.14],
			[6.5, 1.25],
			[6.5, 1.35],
			[6.43, 1.46],
			[6.32, 1.57],
			[6.18, 1.67],
			[5.96, 1.78]
		]),
		top: .018,
		bottom: -.023,
		pivotMax: .0652
	},
	"minokasago": {
		edge: cmY([
			[11.56, -2.38],
			[11.31, -2.26],
			[11.07, -2.13],
			[10.82, -2.01],
			[10.7, -1.89],
			[10.6, -1.77],
			[10.49, -1.64],
			[10.39, -1.52],
			[10.28, -1.4],
			[10.19, -1.27],
			[10.13, -1.15],
			[10.06, -1.03],
			[10, -.91],
			[9.94, -.78],
			[9.88, -.66],
			[9.82, -.54],
			[9.74, -.41],
			[9.66, -.29],
			[9.57, -.17],
			[9.45, -.04],
			[9.17, .08],
			[8.8, .2],
			[8.61, .32],
			[8.48, .45],
			[8.43, .57],
			[8.38, .69],
			[8.33, .82],
			[8.28, .94],
			[8.22, 1.06],
			[8.22, 1.18],
			[8.25, 1.31],
			[8.28, 1.43],
			[8.32, 1.55],
			[8.36, 1.68],
			[8.4, 1.8],
			[8.44, 1.92],
			[8.48, 2.04],
			[8.56, 2.17],
			[8.68, 2.29]
		]),
		hinge: cmY([
			[12.2, -2.38],
			[12.66, -2.26],
			[12.85, -2.13],
			[12.99, -2.01],
			[12.99, -1.89],
			[12.67, -1.77],
			[12.46, -1.64],
			[12.38, -1.52],
			[12.3, -1.4],
			[12.25, -1.27],
			[12.2, -1.15],
			[12.15, -1.03],
			[12.1, -.91],
			[12.08, -.78],
			[12.07, -.66],
			[12.05, -.54],
			[12.03, -.41],
			[12.01, -.29],
			[12, -.17],
			[12, -.04],
			[12, .08],
			[12, .2],
			[12, .32],
			[12, .45],
			[11.99, .57],
			[11.98, .69],
			[11.96, .82],
			[11.95, .94],
			[11.93, 1.06],
			[11.91, 1.18],
			[11.9, 1.31],
			[11.52, 1.43],
			[11.29, 1.55],
			[11.01, 1.68],
			[10.72, 1.8],
			[10.36, 1.92],
			[9.97, 2.04],
			[9.55, 2.17],
			[8.81, 2.29]
		]),
		top: .0231,
		bottom: -.024,
		pivotMax: .1224
	}
};
function lineX(line, y) {
	if (y <= line[0][0]) return line[0][1];
	for (let i = 0; i + 1 < line.length; i++) {
		const [y0, x0] = line[i];
		const [y1, x1] = line[i + 1];
		if (y <= y1) return x0 + (x1 - x0) * (y - y0) / Math.max(y1 - y0, 1e-9);
	}
	return line[line.length - 1][1];
}
var HEAD_PHOTO = {
	x0: 832,
	z0: 451.5,
	k: 2720
};
var HEAD_FILES = {
	"aji": {
		file: "aji",
		box: [
			0,
			309,
			433,
			354
		]
	},
	"seabass": {
		file: "suzuki",
		box: [
			0,
			324,
			491,
			335
		]
	},
	"mebaru": {
		file: "mebaru",
		box: [
			0,
			282,
			543,
			428
		]
	},
	"kasago": {
		file: "kasago",
		box: [
			0,
			219,
			593,
			477
		]
	},
	"saba": {
		file: "saba",
		box: [
			0,
			311,
			456,
			347
		]
	},
	"tachiuo": {
		file: "tachiuo",
		box: [
			4,
			373,
			312,
			212
		]
	},
	"kamasu": {
		file: "kamasu",
		box: [
			0,
			357,
			505,
			253
		]
	},
	"sawara": {
		file: "sawara",
		box: [
			0,
			340,
			373,
			275
		]
	},
	"buri": {
		file: "buri",
		box: [
			0,
			322,
			498,
			341
		]
	},
	"hiramasa": {
		file: "hiramasa",
		box: [
			0,
			312,
			471,
			335
		]
	},
	"magochi": {
		file: "magochi",
		box: [
			0,
			289,
			526,
			332
		]
	},
	"kihada": {
		file: "kihada",
		box: [
			0,
			298,
			450,
			373
		]
	},
	"kurodai": {
		file: "kurodai",
		box: [
			0,
			308,
			497,
			421
		]
	},
	"madai": {
		file: "madai",
		box: [
			0,
			281,
			538,
			466
		]
	},
	"isaki": {
		file: "isaki",
		box: [
			0,
			299,
			450,
			377
		]
	},
	"katakuchi": {
		file: "katakuchi",
		box: [
			0,
			334,
			421,
			295
		]
	},
	"onagagure": {
		file: "onagagure",
		box: [
			0,
			299,
			407,
			376
		]
	},
	"isaki_young": {
		file: "isaki_young",
		box: [
			0,
			309,
			445,
			371
		]
	},
	"kuchibuto": {
		file: "kuchibuto",
		box: [
			0,
			258,
			429,
			419
		]
	},
	"shibudai": {
		file: "shibudai",
		box: [
			0,
			259,
			542,
			415
		]
	},
	"shiira": {
		file: "shiira",
		box: [
			0,
			345,
			366,
			299
		]
	},
	"bora": {
		file: "bora",
		box: [
			0,
			317,
			393,
			307
		]
	},
	"hirame": {
		file: "hirame",
		box: [
			0,
			317,
			446,
			376
		]
	},
	"kinmedai": {
		file: "kinmedai",
		box: [
			0,
			283,
			510,
			449
		]
	},
	"sanma": {
		file: "sanma",
		box: [
			0,
			365,
			388,
			222
		]
	},
	"shimaaji": {
		file: "shimaaji",
		box: [
			0,
			301,
			431,
			377
		]
	},
	"nodoguro": {
		file: "nodoguro",
		box: [
			0,
			275,
			581,
			397
		]
	},
	"mahaze": {
		file: "mahaze",
		box: [
			0,
			276,
			472,
			377
		]
	},
	"kijihata": {
		file: "kijihata",
		box: [
			0,
			293,
			616,
			402
		]
	},
	"gamingchinanago": {
		file: "gamingchinanago",
		box: [
			0,
			384,
			286,
			175
		]
	},
	"nishikianago": {
		file: "nishikianago",
		box: [
			0,
			384,
			286,
			175
		]
	},
	"chinanago": {
		file: "chinanago",
		box: [
			0,
			384,
			286,
			175
		]
	},
	"plush_turq": {
		file: "plush_turq",
		box: [
			310,
			230,
			352,
			459
		]
	},
	"plush_tetra": {
		file: "plush_tetra",
		box: [
			0,
			211,
			457,
			531
		]
	},
	"plush_blue": {
		file: "plush_blue",
		box: [
			239,
			223,
			403,
			453
		]
	},
	"itoyori": {
		file: "itoyori",
		box: [
			0,
			318,
			410,
			336
		]
	},
	"ikanago": {
		file: "ikanago",
		box: [
			0,
			365,
			388,
			218
		]
	},
	"shirozake": {
		file: "shirozake",
		box: [
			0,
			340,
			436,
			317
		]
	},
	"sayori": {
		file: "sayori",
		box: [
			0,
			360,
			522,
			212
		]
	},
	"nenbutsu": {
		file: "nenbutsu",
		box: [
			0,
			275,
			571,
			452
		]
	},
	"kyusen": {
		file: "kyusen",
		box: [
			0,
			323,
			477,
			325
		]
	},
	"maiwashi": {
		file: "maiwashi",
		box: [
			0,
			335,
			429,
			324
		]
	},
	"royalgramma": {
		file: "royalgramma",
		box: [
			8,
			268,
			489,
			372
		]
	},
	"debasuzume": {
		file: "debasuzume",
		box: [
			0,
			291,
			451,
			368
		]
	},
	"amago": {
		file: "amago",
		box: [
			0,
			336,
			429,
			321
		]
	},
	"koi_showa": {
		file: "koi_showa",
		box: [
			0,
			330,
			437,
			325
		]
	},
	"kamatsuka": {
		file: "kamatsuka",
		box: [
			0,
			340,
			413,
			284
		]
	},
	"shimadojou": {
		file: "shimadojou",
		box: [
			0,
			352,
			361,
			269
		]
	},
	"oyanirami": {
		file: "oyanirami",
		box: [
			0,
			285,
			583,
			416
		]
	},
	"koi_kohaku": {
		file: "koi_kohaku",
		box: [
			0,
			330,
			432,
			346
		]
	},
	"nijimasu": {
		file: "nijimasu",
		box: [
			0,
			331,
			439,
			321
		]
	},
	"oikawa_male": {
		file: "oikawa_male",
		box: [
			0,
			292,
			426,
			347
		]
	},
	"oikawa_male2": {
		file: "oikawa_male2",
		box: [
			0,
			292,
			426,
			347
		]
	},
	"oikawa_female": {
		file: "oikawa_female",
		box: [
			0,
			330,
			391,
			301
		]
	},
	"ayu": {
		file: "ayu",
		box: [
			0,
			349,
			385,
			292
		]
	},
	"medaka": {
		file: "medaka",
		box: [
			0,
			289,
			431,
			325
		]
	},
	"motsugo": {
		file: "motsugo",
		box: [
			0,
			341,
			433,
			301
		]
	},
	"ginbuna": {
		file: "ginbuna",
		box: [
			0,
			292,
			459,
			402
		]
	},
	"yamame": {
		file: "yamame",
		box: [
			0,
			348,
			423,
			295
		]
	},
	"blackbass": {
		file: "blackbass",
		box: [
			0,
			283,
			573,
			386
		]
	},
	"oscar": {
		file: "oscar",
		box: [
			0,
			273,
			517,
			422
		]
	},
	"cardinal": {
		file: "cardinal",
		box: [
			0,
			321,
			394,
			321
		]
	},
	"neontetra": {
		file: "neontetra",
		box: [
			13,
			319,
			410,
			330
		]
	},
	"ramynose": {
		file: "ramynose",
		box: [
			0,
			300,
			402,
			349
		]
	},
	"pandacory": {
		file: "pandacory",
		box: [
			26,
			302,
			544,
			460
		]
	},
	"urumeiwashi": {
		file: "urumeiwashi",
		box: [
			0,
			337,
			422,
			290
		]
	},
	"kibinago": {
		file: "kibinago",
		box: [
			0,
			377,
			377,
			242
		]
	},
	"gonzui": {
		file: "gonzui",
		box: [
			0,
			328,
			402,
			297
		]
	},
	"kagokakidai": {
		file: "kagokakidai",
		box: [
			31,
			313,
			492,
			385
		]
	},
	"umazurahagi": {
		file: "umazurahagi",
		box: [
			0,
			255,
			511,
			377
		]
	},
	"kuromutsu": {
		file: "kuromutsu",
		box: [
			0,
			313,
			526,
			369
		]
	},
	"ishigakidai": {
		file: "ishigakidai",
		box: [
			0,
			289,
			477,
			422
		]
	},
	"ishidai": {
		file: "ishidai",
		box: [
			0,
			279,
			493,
			435
		]
	},
	"torafugu": {
		file: "torafugu",
		box: [
			0,
			233,
			574,
			456
		]
	},
	"suzumedai": {
		file: "suzumedai",
		box: [
			0,
			263,
			479,
			391
		]
	},
	"nishin": {
		file: "nishin",
		box: [
			0,
			332,
			394,
			305
		]
	},
	"kusafugu": {
		file: "kusafugu",
		box: [
			0,
			225,
			491,
			395
		]
	},
	"amadai": {
		file: "amadai",
		box: [
			0,
			195,
			436,
			453
		]
	},
	"suketoudara": {
		file: "suketoudara",
		box: [
			0,
			333,
			459,
			292
		]
	},
	"houbou": {
		file: "houbou",
		box: [
			0,
			216,
			480,
			389
		]
	},
	"kobudai": {
		file: "kobudai",
		box: [
			0,
			261,
			569,
			512
		]
	},
	"kuromaguro": {
		file: "kuromaguro",
		box: [
			0,
			328,
			508,
			388
		]
	},
	"shirogisu": {
		file: "shirogisu",
		box: [
			0,
			329,
			472,
			290
		]
	},
	"kawahagi": {
		file: "kawahagi",
		box: [
			0,
			291,
			474,
			363
		]
	},
	"kanpachi": {
		file: "kanpachi",
		box: [
			0,
			335,
			478,
			346
		]
	},
	"katsuo": {
		file: "katsuo",
		box: [
			0,
			346,
			472,
			348
		]
	},
	"mahata": {
		file: "mahata",
		box: [
			0,
			249,
			562,
			453
		]
	},
	"shishamo": {
		file: "shishamo",
		box: [
			0,
			352,
			389,
			269
		]
	},
	"hatahata": {
		file: "hatahata",
		box: [
			0,
			292,
			408,
			337
		]
	},
	"konoshiro": {
		file: "konoshiro",
		box: [
			0,
			335,
			428,
			357
		]
	},
	"makogarei": {
		file: "makogarei",
		box: [
			0,
			299,
			395,
			378
		]
	},
	"hokke": {
		file: "hokke",
		box: [
			0,
			325,
			420,
			302
		]
	},
	"azumanishiki": {
		file: "azumanishiki",
		box: [
			32,
			303,
			431,
			371
		]
	},
	"shubunkin": {
		file: "shubunkin",
		box: [
			0,
			322,
			405,
			334
		]
	},
	"herabuna": {
		file: "herabuna",
		box: [
			0,
			301,
			455,
			419
		]
	},
	"oranda": {
		file: "oranda",
		box: [
			52,
			223,
			482,
			483
		]
	},
	"bluegill": {
		file: "bluegill",
		box: [
			1,
			286,
			544,
			392
		]
	},
	"magoi": {
		file: "magoi",
		box: [
			0,
			333,
			418,
			366
		]
	},
	"kamuruchi": {
		file: "kamuruchi",
		box: [
			0,
			334,
			470,
			260
		]
	},
	"kawamutsu": {
		file: "kawamutsu",
		box: [
			0,
			332,
			413,
			318
		]
	},
	"youkihi": {
		file: "youkihi",
		box: [
			0,
			297,
			469,
			329
		]
	},
	"koi_ogon": {
		file: "koi_ogon",
		box: [
			0,
			312,
			428,
			348
		]
	},
	"penguintetra": {
		file: "penguintetra",
		box: [
			0,
			298,
			427,
			347
		]
	},
	"abeny": {
		file: "abeny",
		box: [
			0,
			222,
			538,
			435
		]
	},
	"electricyellow": {
		file: "electricyellow",
		box: [
			0,
			312,
			493,
			371
		]
	},
	"germanram": {
		file: "germanram",
		box: [
			34,
			191,
			507,
			503
		]
	},
	"clownloach": {
		file: "clownloach",
		box: [
			0,
			290,
			450,
			373
		]
	},
	"sterbai": {
		file: "sterbai",
		box: [
			0,
			347,
			458,
			392
		]
	},
	"sumatra": {
		file: "sumatra",
		box: [
			0,
			356,
			460,
			372
		]
	},
	"espei": {
		file: "espei",
		box: [
			0,
			260,
			454,
			398
		]
	},
	"zebradanio": {
		file: "zebradanio",
		box: [
			2,
			335,
			427,
			278
		]
	},
	"dwarfgourami": {
		file: "dwarfgourami",
		box: [
			63,
			269,
			453,
			319
		]
	},
	"piranha": {
		file: "piranha",
		box: [
			0,
			275,
			511,
			463
		]
	},
	"maanago": {
		file: "maanago",
		box: [
			0,
			369,
			308,
			215
		]
	},
	"ainame": {
		file: "ainame",
		box: [
			0,
			305,
			449,
			337
		]
	},
	"hatchet": {
		file: "hatchet",
		box: [
			0,
			222,
			382,
			293
		]
	},
	"pearlgourami": {
		file: "pearlgourami",
		box: [
			13,
			189,
			450,
			351
		]
	},
	"madara": {
		file: "madara",
		box: [
			0,
			300,
			526,
			358
		]
	},
	"asianarowana": {
		file: "asianarowana",
		box: [
			0,
			254,
			463,
			348
		]
	},
	"guppy": {
		file: "guppy",
		box: [
			0,
			325,
			368,
			291
		]
	},
	"neonrainbow": {
		file: "neonrainbow",
		box: [
			0,
			326,
			414,
			308
		]
	},
	"managatsuo": {
		file: "managatsuo",
		box: [
			46,
			315,
			346,
			326
		]
	},
	"budai": {
		file: "budai",
		box: [
			0,
			246,
			472,
			431
		]
	},
	"akahata": {
		file: "akahata",
		box: [
			0,
			262,
			603,
			422
		]
	},
	"kue": {
		file: "kue",
		box: [
			0,
			307,
			648,
			398
		]
	},
	"aigo": {
		file: "aigo",
		box: [
			0,
			302,
			422,
			371
		]
	},
	"shiroguchi": {
		file: "shiroguchi",
		box: [
			0,
			307,
			483,
			371
		]
	},
	"matoudai": {
		file: "matoudai",
		box: [
			55,
			224,
			596,
			495
		]
	},
	"akanehanagoi": {
		file: "akanehanagoi",
		box: [
			8,
			230,
			462,
			395
		]
	},
	"honsomewake": {
		file: "honsomewake",
		box: [
			0,
			288,
			513,
			338
		]
	},
	"somewake": {
		file: "somewake",
		box: [
			65,
			267,
			410,
			399
		]
	},
	"napoleon": {
		file: "napoleon",
		box: [
			0,
			260,
			601,
			506
		]
	},
	"hatatate": {
		file: "hatatate",
		box: [
			22,
			393,
			392,
			301
		]
	},
	"rurisuzume": {
		file: "rurisuzume",
		box: [
			0,
			296,
			463,
			356
		]
	},
	"nanyouhagi": {
		file: "nanyouhagi",
		box: [
			0,
			236,
			457,
			450
		]
	},
	"utsubo": {
		file: "utsubo",
		box: [
			0,
			343,
			345,
			262
		]
	},
	"tsubameuo": {
		file: "tsubameuo",
		box: [
			332,
			347,
			322,
			318
		]
	},
	"harisenbon": {
		file: "harisenbon",
		box: [
			0,
			267,
			513,
			423
		]
	},
	"fueyakko": {
		file: "fueyakko",
		box: [
			0,
			326,
			693,
			360
		]
	},
	"gar": {
		file: "gar",
		box: [
			0,
			333,
			512,
			233
		]
	},
	"kakurekumanomi": {
		file: "kakurekumanomi",
		box: [
			0,
			296,
			500,
			381
		]
	},
	"tatejima": {
		file: "tatejima",
		box: [
			17,
			197,
			529,
			564
		]
	},
	"kiirohagi": {
		file: "kiirohagi",
		box: [
			76,
			273,
			431,
			416
		]
	},
	"miyuki": {
		file: "miyuki",
		box: [
			0,
			272,
			394,
			321
		]
	},
	"ranchu": {
		file: "ranchu",
		box: [
			37,
			90,
			552,
			602
		]
	},
	"ryukin": {
		file: "ryukin",
		box: [
			148,
			332,
			388,
			346
		]
	},
	"nishikigoi": {
		file: "nishikigoi",
		box: [
			0,
			270,
			435,
			407
		]
	},
	"dojou": {
		file: "dojou",
		box: [
			45,
			342,
			346,
			237
		]
	},
	"comet": {
		file: "comet",
		box: [
			0,
			322,
			386,
			315
		]
	},
	"garra": {
		file: "garra",
		box: [
			0,
			340,
			394,
			316
		]
	},
	"donko": {
		file: "donko",
		box: [
			0,
			283,
			570,
			367
		]
	},
	"wakasagi": {
		file: "wakasagi",
		box: [
			0,
			349,
			386,
			274
		]
	},
	"iwana": {
		file: "iwana",
		box: [
			0,
			322,
			417,
			325
		]
	},
	"yoshinobori": {
		file: "yoshinobori",
		box: [
			0,
			288,
			475,
			334
		]
	},
	"wakin": {
		file: "wakin",
		box: [
			0,
			336,
			447,
			379
		]
	},
	"discus_turq": {
		file: "discus_turq",
		box: [
			274,
			304,
			354,
			388
		]
	},
	"discus_blue": {
		file: "discus_blue",
		box: [
			290,
			336,
			340,
			334
		]
	},
	"discus_red": {
		file: "discus_red",
		box: [
			288,
			343,
			343,
			317
		]
	},
	"apisto": {
		file: "apisto",
		box: [
			12,
			316,
			449,
			368
		]
	},
	"swordtail": {
		file: "swordtail",
		box: [
			0,
			361,
			384,
			270
		]
	},
	"silverarowana": {
		file: "silverarowana",
		box: [
			36,
			281,
			409,
			311
		]
	},
	"otocinclus": {
		file: "otocinclus",
		box: [
			0,
			309,
			457,
			345
		]
	},
	"cherrybarb": {
		file: "cherrybarb",
		box: [
			0,
			347,
			459,
			323
		]
	},
	"akahire": {
		file: "akahire",
		box: [
			0,
			336,
			421,
			293
		]
	},
	"blackmolly": {
		file: "blackmolly",
		box: [
			0,
			301,
			428,
			373
		]
	},
	"glowlight": {
		file: "glowlight",
		box: [
			0,
			347,
			417,
			330
		]
	},
	"platy": {
		file: "platy",
		box: [
			0,
			275,
			420,
			391
		]
	},
	"congotetra": {
		file: "congotetra",
		box: [
			16,
			331,
			408,
			325
		]
	},
	"ugui": {
		file: "ugui",
		box: [
			0,
			304,
			411,
			324
		]
	},
	"angelfish": {
		file: "angelfish",
		box: [
			263,
			230,
			340,
			325
		]
	},
	"baratanago": {
		file: "baratanago",
		box: [
			0,
			324,
			388,
			336
		]
	},
	"mandarin": {
		file: "mandarin",
		box: [
			0,
			317,
			489,
			386
		]
	},
	"yaritanago": {
		file: "yaritanago",
		box: [
			0,
			345,
			409,
			327
		]
	},
	"unagi": {
		file: "unagi",
		box: [
			0,
			376,
			312,
			205
		]
	},
	"mongara": {
		file: "mongara",
		box: [
			0,
			149,
			481,
			631
		]
	},
	"togecho": {
		file: "togecho",
		box: [
			61,
			272,
			463,
			433
		]
	},
	"minokasago": {
		file: "minokasago",
		box: [
			4,
			299,
			468,
			364
		]
	},
	"chibidai": {
		file: "chibidai",
		box: [
			208,
			187,
			429,
			601
		]
	},
	"glasscat": {
		file: "glasscat",
		box: [
			0,
			332,
			366,
			274
		]
	}
};
var blank = null;
function blankTexture() {
	if (!blank) {
		blank = new THREE.DataTexture(new Uint8Array([
			0,
			0,
			0,
			0
		]), 1, 1);
		blank.needsUpdate = true;
	}
	return blank;
}
function padXY(line, n) {
	const pts = (line ?? [[0, 0]]).map(([x, y]) => new THREE.Vector2(x, y));
	while (pts.length < n) pts.push(pts[pts.length - 1].clone());
	return pts.slice(0, n);
}
function padLine(line, n) {
	const pts = (line ?? [[0, 0]]).map(([y, x]) => new THREE.Vector2(y, x));
	while (pts.length < n) pts.push(pts[pts.length - 1].clone());
	return pts.slice(0, n);
}
var cm = (pts) => pts.map(([x, y]) => [x / 100, y / 100]);
var MOUTHS = {
	"aji": {
		joint: [.106, -.009],
		close: 0,
		lowerLip: cm([
			[10.7, -.7],
			[11.05, -.58],
			[11.39, -.44],
			[11.71, -.26],
			[12.06, -.12],
			[12.4, 0]
		]),
		under: cm([
			[10.5, -1.7],
			[10.89, -1.45],
			[11.3, -1.23],
			[11.67, -.95],
			[12.03, -.67],
			[12.32, -.31],
			[12.5, -.1]
		]),
		jawEdge: cm([
			[10.7, -.64],
			[11.05, -.52],
			[11.39, -.38],
			[11.71, -.2],
			[12.06, -.06],
			[12.4, .06]
		]),
		upper: cm([
			[12.4, .2],
			[12.23, .07],
			[12.05, -.05],
			[11.9, -.2],
			[11.7, -.27],
			[11.49, -.34],
			[11.29, -.41],
			[11.11, -.53],
			[10.92, -.63],
			[10.72, -.69],
			[10.79, -.53],
			[10.94, -.4],
			[11.16, -.38],
			[11.36, -.31],
			[11.56, -.25],
			[11.75, -.15],
			[11.9, 0],
			[12.06, .16],
			[12.1, .35],
			[12.25, .35]
		]),
		upperPivot: [.121, .004],
		upperClose: 0,
		upperOpen: .07,
		photoClose: 0
	},
	"seabass": {
		joint: [.238, -.033],
		close: 0,
		lowerLip: cm([
			[23.8, -3.3],
			[24.03, -3.13],
			[24.26, -2.95],
			[24.5, -2.78],
			[24.74, -2.61],
			[24.98, -2.45],
			[25.22, -2.29],
			[25.47, -2.14],
			[25.72, -2],
			[25.98, -1.86],
			[26.23, -1.72],
			[26.48, -1.58],
			[26.73, -1.44],
			[26.98, -1.28],
			[27.23, -1.13],
			[27.47, -.97],
			[27.71, -.81],
			[27.95, -.65],
			[28.2, -.49],
			[28.45, -.34],
			[28.7, -.2],
			[28.97, -.11],
			[29.26, -.06],
			[29.55, -.08]
		]),
		under: cm([
			[23.2, -4.2],
			[24.45, -3.84],
			[25.66, -3.36],
			[26.88, -2.91],
			[28.06, -2.36],
			[29.15, -1.67],
			[30, -.7]
		]),
		jawEdge: cm([
			[23.8, -3.15],
			[24.03, -2.98],
			[24.26, -2.81],
			[24.49, -2.64],
			[24.72, -2.47],
			[24.96, -2.31],
			[25.2, -2.15],
			[25.45, -2.01],
			[25.69, -1.86],
			[25.95, -1.73],
			[26.2, -1.59],
			[26.45, -1.45],
			[26.7, -1.31],
			[26.95, -1.17],
			[27.2, -1.03],
			[27.46, -.9],
			[27.71, -.76],
			[27.93, -.58],
			[28.16, -.41],
			[28.39, -.24],
			[28.64, -.09],
			[28.89, .04],
			[29.17, .11],
			[29.45, .15]
		]),
		upper: cm([
			[29.3, .2],
			[28.87, .67],
			[28.35, .19],
			[27.76, -.22],
			[27.15, -.57],
			[26.49, -.85],
			[25.82, -1.07],
			[25.12, -1.22],
			[24.41, -1.33],
			[23.78, -1.62],
			[23.83, -2.29],
			[24.15, -2.88],
			[24.79, -3.2],
			[25.39, -2.81],
			[25.93, -2.34],
			[26.42, -1.83],
			[26.88, -1.28],
			[27.47, -.89],
			[28.05, -.48],
			[28.65, -.09]
		]),
		upperPivot: [.288, .006],
		upperClose: 0,
		upperOpen: .192,
		photoClose: 0
	},
	"mebaru": {
		joint: [.087, -.016],
		close: 0,
		lowerLip: cm([
			[8.9, -1.4],
			[9.34, -1.06],
			[9.74, -.67],
			[10.18, -.32],
			[10.6, .05],
			[11, -.2]
		]),
		under: cm([
			[8.5, -2],
			[9, -1.84],
			[9.43, -1.54],
			[9.85, -1.22],
			[10.24, -.86],
			[10.63, -.51],
			[11, -.2]
		]),
		jawEdge: cm([
			[8.9, -1.34],
			[9.34, -1],
			[9.74, -.61],
			[10.18, -.26],
			[10.6, .1],
			[11, -.15]
		]),
		upper: cm([
			[10.5, .4],
			[10.35, .17],
			[10.17, -.03],
			[9.97, -.23],
			[9.75, -.39],
			[9.52, -.55],
			[9.29, -.71],
			[9.1, -.9],
			[8.93, -1.11],
			[8.8, -1.35],
			[8.9, -1.43],
			[9.13, -1.27],
			[9.32, -1.08],
			[9.52, -.88],
			[9.71, -.69],
			[9.92, -.51],
			[10.14, -.34],
			[10.34, -.16],
			[10.55, .02],
			[10.69, .21]
		]),
		upperPivot: [.105, .003],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"kasago": {
		joint: [.083, -.016],
		close: 0,
		lowerLip: cm([
			[8.4, -1.5],
			[8.87, -1.16],
			[9.36, -.86],
			[9.86, -.57],
			[10.36, -.29],
			[10.9, -.1]
		]),
		under: cm([
			[7.9, -2.2],
			[8.54, -1.98],
			[9.17, -1.71],
			[9.73, -1.34],
			[10.3, -.97],
			[10.81, -.55],
			[11, -.3]
		]),
		jawEdge: cm([
			[8.4, -1.45],
			[8.87, -1.11],
			[9.36, -.81],
			[9.86, -.51],
			[10.36, -.23],
			[10.9, -.05]
		]),
		upper: cm([
			[10.9, 0],
			[10.79, .31],
			[10.54, .27],
			[10.26, .06],
			[9.95, -.12],
			[9.6, -.23],
			[9.26, -.35],
			[8.92, -.46],
			[8.57, -.57],
			[8.22, -.67],
			[8.12, -.93],
			[8.28, -1.26],
			[8.48, -1.45],
			[8.79, -1.27],
			[9.09, -1.07],
			[9.38, -.86],
			[9.68, -.65],
			[9.99, -.48],
			[10.31, -.3],
			[10.65, -.18]
		]),
		upperPivot: [.107, .004],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"saba": {
		joint: [.143, -.016],
		close: 0,
		lowerLip: cm([
			[14.5, -1.5],
			[15.11, -1.23],
			[15.68, -.89],
			[16.25, -.55],
			[16.85, -.26],
			[17.5, -.1]
		]),
		under: cm([
			[14, -2],
			[14.65, -1.78],
			[15.29, -1.56],
			[15.89, -1.24],
			[16.46, -.87],
			[17.07, -.56],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[14.5, -1.41],
			[15.11, -1.15],
			[15.68, -.8],
			[16.25, -.46],
			[16.85, -.17],
			[17.5, -.01]
		]),
		upper: cm([
			[17.4, 0],
			[17.34, .36],
			[17.02, .56],
			[16.98, .35],
			[16.76, .06],
			[16.44, -.15],
			[16.11, -.35],
			[15.78, -.55],
			[15.47, -.79],
			[15.16, -1.02],
			[14.83, -1.22],
			[14.47, -1.38],
			[14.66, -1.44],
			[15.02, -1.29],
			[15.35, -1.09],
			[15.68, -.89],
			[16.01, -.69],
			[16.35, -.49],
			[16.69, -.32],
			[17.05, -.17]
		]),
		upperPivot: [.171, .005],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"tachiuo": {
		joint: [.437, -.02],
		close: 0,
		lowerLip: cm([
			[44, -1.8],
			[45.14, -1.26],
			[46.32, -.81],
			[47.54, -.48],
			[48.8, -.4],
			[50, -.6]
		]),
		under: cm([
			[43.5, -2.5],
			[44.64, -2.39],
			[45.76, -2.11],
			[46.9, -1.92],
			[48.01, -1.65],
			[49.09, -1.24],
			[50, -.6]
		]),
		jawEdge: cm([
			[44, -1.55],
			[45.14, -1.01],
			[46.32, -.56],
			[47.54, -.23],
			[48.8, -.15],
			[50, -.35]
		]),
		upper: cm([
			[50, -.1],
			[49.43, .26],
			[48.77, .44],
			[48.1, .44],
			[47.56, .06],
			[47.01, -.33],
			[46.38, -.57],
			[45.73, -.79],
			[45.09, -1.01],
			[44.49, -1.35],
			[44.01, -1.8],
			[44.62, -1.49],
			[45.24, -1.22],
			[45.87, -.97],
			[46.52, -.74],
			[47.17, -.55],
			[47.84, -.43],
			[48.52, -.4],
			[49.2, -.4],
			[49.85, -.5]
		]),
		upperPivot: [.498, .002],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"kamasu": {
		joint: [.131, -.011],
		close: 0,
		lowerLip: cm([
			[13.3, -.9],
			[14.1, -.59],
			[14.95, -.46],
			[15.79, -.28],
			[16.64, -.17],
			[17.5, -.1]
		]),
		under: cm([
			[12.5, -1.5],
			[13.35, -1.29],
			[14.21, -1.1],
			[15.07, -.91],
			[15.93, -.72],
			[16.78, -.51],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[13.3, -.81],
			[14.1, -.5],
			[14.95, -.38],
			[15.79, -.19],
			[16.64, -.08],
			[17.5, -.01]
		]),
		upper: cm([
			[17.1, .2],
			[16.67, .27],
			[16.22, .16],
			[15.78, .06],
			[15.35, -.08],
			[14.92, -.23],
			[14.48, -.36],
			[14.05, -.49],
			[13.62, -.65],
			[13.24, -.89],
			[12.9, -1.2],
			[13.31, -1.02],
			[13.68, -.77],
			[14.12, -.63],
			[14.55, -.5],
			[14.99, -.39],
			[15.44, -.32],
			[15.88, -.22],
			[16.32, -.1],
			[16.77, -.02]
		]),
		upperPivot: [.169, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"sawara": {
		joint: [.327, -.024],
		close: 0,
		lowerLip: cm([
			[33, -2],
			[34.41, -1.57],
			[35.82, -1.14],
			[37.23, -.71],
			[38.66, -.36],
			[40, -.5]
		]),
		under: cm([
			[32.7, -3.8],
			[34.03, -3.49],
			[35.34, -3.12],
			[36.63, -2.66],
			[37.87, -2.1],
			[39.08, -1.47],
			[40, -.5]
		]),
		jawEdge: cm([
			[33, -1.8],
			[34.41, -1.37],
			[35.82, -.94],
			[37.23, -.51],
			[38.66, -.16],
			[40, -.3]
		]),
		upper: cm([
			[39.5, .3],
			[38.83, .64],
			[38.05, .59],
			[37.34, .23],
			[36.79, -.34],
			[36.1, -.73],
			[35.36, -1.04],
			[34.59, -1.27],
			[33.83, -1.52],
			[33.11, -1.84],
			[32.73, -2.49],
			[33.27, -2.77],
			[33.87, -2.23],
			[34.51, -1.77],
			[35.22, -1.39],
			[35.98, -1.14],
			[36.74, -.89],
			[37.49, -.62],
			[38.25, -.36],
			[39.02, -.14]
		]),
		upperPivot: [.392, .007],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"buri": {
		joint: [.327, -.016],
		close: 0,
		lowerLip: cm([
			[33.1, -1],
			[34.45, -.86],
			[35.79, -.66],
			[37.13, -.45],
			[38.46, -.22],
			[39.8, 0]
		]),
		under: cm([
			[32.6, -5.1],
			[34.13, -4.44],
			[35.64, -3.73],
			[37.11, -2.93],
			[38.52, -2.04],
			[39.53, -.82],
			[39.9, -.8]
		]),
		jawEdge: cm([
			[33.1, -.8],
			[34.45, -.66],
			[35.79, -.46],
			[37.13, -.25],
			[38.46, -.02],
			[39.8, .2]
		]),
		upper: cm([
			[39.8, .2],
			[39.53, 1],
			[38.99, 1.13],
			[38.32, .6],
			[37.54, .23],
			[36.72, -.04],
			[35.87, -.24],
			[35.02, -.38],
			[34.16, -.51],
			[33.31, -.66],
			[33.06, -1.33],
			[33.27, -2.17],
			[33.78, -2.84],
			[34.59, -2.84],
			[35.28, -2.33],
			[35.98, -1.83],
			[36.72, -1.37],
			[37.49, -.99],
			[38.29, -.65],
			[39.05, -.23]
		]),
		upperPivot: [.392, .014],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"hiramasa": {
		joint: [.375, -.037],
		close: 0,
		lowerLip: cm([
			[38.4, -3.5],
			[39.65, -2.79],
			[40.84, -2],
			[42.16, -1.45],
			[43.54, -1.08],
			[44.9, -1.3]
		]),
		under: cm([
			[37, -5.4],
			[38.42, -4.9],
			[39.81, -4.34],
			[41.18, -3.71],
			[42.51, -3.01],
			[43.8, -2.24],
			[44.9, -1.3]
		]),
		jawEdge: cm([
			[38.4, -3.27],
			[39.65, -2.57],
			[40.84, -1.77],
			[42.16, -1.23],
			[43.54, -.85],
			[44.9, -1.07]
		]),
		upper: cm([
			[44.8, -.5],
			[44.13, -.01],
			[43.25, -.07],
			[42.37, -.35],
			[41.47, -.49],
			[40.55, -.59],
			[39.66, -.83],
			[38.78, -1.08],
			[37.88, -1.29],
			[37.15, -1.74],
			[37.25, -2.63],
			[37.62, -3.46],
			[38.41, -3.49],
			[39.06, -2.84],
			[39.71, -2.19],
			[40.46, -1.67],
			[41.28, -1.26],
			[42.18, -1.1],
			[43.1, -.98],
			[44.01, -.86]
		]),
		upperPivot: [.439, .006],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"magochi": {
		joint: [.182, -.017],
		close: 0,
		lowerLip: cm([
			[18.4, -1.5],
			[19.14, -1.11],
			[19.94, -.84],
			[20.75, -.64],
			[21.58, -.46],
			[22.4, -.3]
		]),
		under: cm([
			[17.7, -2.3],
			[18.64, -2.13],
			[19.57, -1.97],
			[20.5, -1.75],
			[21.4, -1.45],
			[22.21, -.97],
			[22.5, -.5]
		]),
		jawEdge: cm([
			[18.4, -1.39],
			[19.14, -1],
			[19.94, -.73],
			[20.75, -.52],
			[21.58, -.35],
			[22.4, -.19]
		]),
		upper: cm([
			[22.4, 0],
			[22.07, .3],
			[21.6, .23],
			[21.14, .07],
			[20.69, -.12],
			[20.24, -.31],
			[19.8, -.5],
			[19.35, -.69],
			[18.91, -.9],
			[18.48, -1.12],
			[18.2, -1.49],
			[18.54, -1.66],
			[18.91, -1.34],
			[19.33, -1.09],
			[19.77, -.9],
			[20.23, -.74],
			[20.71, -.62],
			[21.18, -.51],
			[21.65, -.39],
			[22.12, -.27]
		]),
		upperPivot: [.221, .004],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"kihada": {
		joint: [.4239, -.0418],
		close: 0,
		lowerLip: cm([
			[42.68, -3.88],
			[43.95, -2.96],
			[45.27, -2.1],
			[46.72, -1.49],
			[48.21, -.99],
			[49.75, -.69]
		]),
		under: cm([
			[41.69, -5.97],
			[43.16, -5.28],
			[44.6, -4.51],
			[45.97, -3.64],
			[47.31, -2.72],
			[48.62, -1.75],
			[49.75, -.69]
		]),
		jawEdge: cm([
			[42.68, -3.63],
			[43.95, -2.71],
			[45.27, -1.85],
			[46.72, -1.24],
			[48.21, -.74],
			[49.75, -.44]
		]),
		upper: cm([
			[49.55, .11],
			[48.77, .56],
			[47.86, .7],
			[47.1, .49],
			[46.79, -.37],
			[46.14, -1.01],
			[45.31, -1.42],
			[44.45, -1.74],
			[43.57, -1.99],
			[42.67, -2.21],
			[42.31, -2.91],
			[42.62, -3.75],
			[43.38, -3.53],
			[44.11, -2.97],
			[44.84, -2.41],
			[45.62, -1.92],
			[46.42, -1.46],
			[47.24, -1.05],
			[48.1, -.72],
			[48.97, -.41]
		]),
		upperPivot: [.4906, .005],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"kurodai": {
		joint: [.168, -.028],
		close: 0,
		lowerLip: cm([
			[17.2, -2.6],
			[17.7, -2.38],
			[18.25, -2.3],
			[18.8, -2.28],
			[19.35, -2.2],
			[19.9, -2.2]
		]),
		under: cm([
			[16.6, -4.1],
			[17.24, -3.92],
			[17.87, -3.74],
			[18.49, -3.49],
			[19.07, -3.18],
			[19.61, -2.79],
			[19.9, -2.2]
		]),
		jawEdge: cm([
			[17.2, -2.5],
			[17.7, -2.28],
			[18.25, -2.2],
			[18.8, -2.18],
			[19.35, -2.1],
			[19.9, -2.1]
		]),
		upper: cm([
			[19.7, -1.3],
			[19.36, -1.44],
			[19.01, -1.56],
			[18.66, -1.68],
			[18.31, -1.8],
			[17.96, -1.91],
			[17.59, -1.98],
			[17.25, -2.12],
			[17.04, -2.39],
			[17.08, -2.74],
			[17.4, -2.8],
			[17.66, -2.54],
			[18, -2.38],
			[18.35, -2.28],
			[18.71, -2.21],
			[19.08, -2.2],
			[19.45, -2.2],
			[19.82, -2.2],
			[20, -1.93],
			[19.94, -1.58]
		]),
		upperPivot: [.197, -.013],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"madai": {
		joint: [.19, -.034],
		close: 0,
		lowerLip: cm([
			[19.3, -3.1],
			[19.9, -3.05],
			[20.49, -2.76],
			[21.1, -2.53],
			[21.75, -2.41],
			[22.4, -2.4]
		]),
		under: cm([
			[18, -5.1],
			[18.84, -4.82],
			[19.67, -4.49],
			[20.45, -4.09],
			[21.23, -3.66],
			[21.95, -3.14],
			[22.4, -2.4]
		]),
		jawEdge: cm([
			[19.3, -2.99],
			[19.9, -2.94],
			[20.49, -2.64],
			[21.1, -2.42],
			[21.75, -2.3],
			[22.4, -2.29]
		]),
		upper: cm([
			[22.4, -2.4],
			[22.47, -1.97],
			[22.34, -1.53],
			[22, -1.5],
			[21.68, -1.81],
			[21.27, -2.01],
			[20.84, -2.15],
			[20.4, -2.25],
			[19.96, -2.35],
			[19.53, -2.49],
			[19.08, -2.5],
			[18.97, -2.77],
			[19.14, -3.18],
			[19.51, -3.38],
			[19.86, -3.14],
			[20.22, -2.89],
			[20.63, -2.69],
			[21.06, -2.55],
			[21.5, -2.45],
			[21.95, -2.4]
		]),
		upperPivot: [.223, -.014],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"isaki": {
		joint: [.152, -.019],
		close: 0,
		lowerLip: cm([
			[15.5, -1.7],
			[15.82, -1.39],
			[16.19, -1.15],
			[16.59, -.96],
			[16.99, -.77],
			[17.4, -.6]
		]),
		under: cm([
			[14.7, -2.6],
			[15.36, -2.44],
			[15.94, -2.11],
			[16.5, -1.73],
			[17.04, -1.33],
			[17.35, -.75],
			[17.5, -.7]
		]),
		jawEdge: cm([
			[15.5, -1.61],
			[15.82, -1.3],
			[16.19, -1.07],
			[16.59, -.87],
			[16.99, -.68],
			[17.4, -.51]
		]),
		upper: cm([
			[17.1, 0],
			[16.89, -.21],
			[16.67, -.43],
			[16.44, -.62],
			[16.19, -.8],
			[15.92, -.94],
			[15.64, -1.06],
			[15.36, -1.18],
			[15.22, -1.39],
			[15.3, -1.69],
			[15.51, -1.89],
			[15.67, -1.64],
			[15.88, -1.42],
			[16.11, -1.22],
			[16.35, -1.04],
			[16.62, -.89],
			[16.89, -.75],
			[17.16, -.62],
			[17.4, -.46],
			[17.34, -.17]
		]),
		upperPivot: [.171, 0],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"katakuchi": {
		joint: [.043, -.0055],
		close: 0,
		lowerLip: cm([
			[4.45, -.5],
			[4.86, -.43],
			[5.27, -.38],
			[5.67, -.29],
			[6.07, -.17],
			[6.45, -.1]
		]),
		under: cm([
			[4.2, -.8],
			[4.6, -.75],
			[4.99, -.69],
			[5.38, -.58],
			[5.76, -.48],
			[6.13, -.33],
			[6.45, -.1]
		]),
		jawEdge: cm([
			[4.45, -.47],
			[4.86, -.4],
			[5.27, -.34],
			[5.67, -.25],
			[6.07, -.14],
			[6.45, -.07]
		]),
		upper: cm([
			[6.5, .15],
			[6.34, .09],
			[6.15, -.02],
			[5.95, -.13],
			[5.73, -.18],
			[5.51, -.23],
			[5.3, -.3],
			[5.07, -.34],
			[4.85, -.37],
			[4.63, -.41],
			[4.45, -.49],
			[4.66, -.46],
			[4.88, -.43],
			[5.11, -.4],
			[5.33, -.37],
			[5.55, -.32],
			[5.77, -.26],
			[5.98, -.19],
			[6.19, -.11],
			[6.4, -.02]
		]),
		upperPivot: [.0645, .002],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"onagagure": {
		joint: [.207, -.022],
		close: 0,
		lowerLip: cm([
			[21, -2],
			[21.3, -1.8],
			[21.6, -1.6],
			[21.9, -1.4],
			[22.2, -1.2],
			[22.5, -1]
		]),
		under: cm([
			[20.4, -3.5],
			[20.79, -3.11],
			[21.23, -2.77],
			[21.63, -2.37],
			[22.02, -1.97],
			[22.34, -1.52],
			[22.5, -1]
		]),
		jawEdge: cm([
			[21, -1.89],
			[21.3, -1.69],
			[21.6, -1.49],
			[21.9, -1.29],
			[22.2, -1.09],
			[22.5, -.89]
		]),
		upper: cm([
			[22.5, -.6],
			[22.35, -.37],
			[22.16, -.16],
			[21.97, .03],
			[21.84, -.07],
			[21.77, -.34],
			[21.7, -.6],
			[21.53, -.83],
			[21.36, -1.05],
			[21.2, -1.27],
			[21.04, -1.49],
			[20.91, -1.73],
			[21, -1.99],
			[21.22, -1.85],
			[21.45, -1.7],
			[21.68, -1.55],
			[21.91, -1.39],
			[22.14, -1.24],
			[22.37, -1.09],
			[22.5, -.88]
		]),
		upperPivot: [.219, .001],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"isaki_young": {
		joint: [.108, -.015],
		close: 0,
		lowerLip: cm([
			[11.1, -1.3],
			[11.38, -1.12],
			[11.62, -.89],
			[11.89, -.7],
			[12.17, -.52],
			[12.5, -.5]
		]),
		under: cm([
			[10.3, -2],
			[10.73, -1.83],
			[11.15, -1.66],
			[11.54, -1.42],
			[11.91, -1.14],
			[12.29, -.88],
			[12.5, -.5]
		]),
		jawEdge: cm([
			[11.1, -1.24],
			[11.38, -1.06],
			[11.62, -.83],
			[11.89, -.64],
			[12.17, -.46],
			[12.5, -.44]
		]),
		upper: cm([
			[12.2, 0],
			[12.08, -.18],
			[11.93, -.34],
			[11.75, -.47],
			[11.57, -.59],
			[11.39, -.71],
			[11.2, -.83],
			[11.02, -.94],
			[10.9, -1.09],
			[10.98, -1.28],
			[11.13, -1.37],
			[11.29, -1.21],
			[11.44, -1.06],
			[11.6, -.9],
			[11.78, -.78],
			[11.96, -.66],
			[12.15, -.54],
			[12.34, -.43],
			[12.5, -.29],
			[12.4, -.1]
		]),
		upperPivot: [.122, 0],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"kuchibuto": {
		joint: [.181, -.021],
		close: 0,
		lowerLip: cm([
			[18.3, -1.9],
			[18.5, -1.6],
			[18.76, -1.34],
			[19.06, -1.13],
			[19.36, -.93],
			[19.7, -.8]
		]),
		under: cm([
			[17.7, -3.1],
			[18.27, -2.81],
			[18.78, -2.42],
			[19.23, -1.97],
			[19.69, -1.51],
			[19.7, -.88],
			[19.9, -.9]
		]),
		jawEdge: cm([
			[18.3, -1.8],
			[18.5, -1.5],
			[18.76, -1.24],
			[19.06, -1.03],
			[19.36, -.83],
			[19.7, -.7]
		]),
		upper: cm([
			[19.5, .2],
			[19.66, -.03],
			[19.81, -.27],
			[19.9, -.52],
			[19.72, -.69],
			[19.48, -.82],
			[19.24, -.97],
			[19.01, -1.13],
			[18.8, -1.3],
			[18.6, -1.5],
			[18.43, -1.72],
			[18.27, -1.85],
			[18.23, -1.59],
			[18.3, -1.32],
			[18.42, -1.07],
			[18.57, -.83],
			[18.76, -.64],
			[18.96, -.44],
			[19.15, -.23],
			[19.3, 0]
		]),
		upperPivot: [.195, .002],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"shibudai": {
		joint: [.158, -.027],
		close: 0,
		lowerLip: cm([
			[16.2, -2.2],
			[16.87, -1.77],
			[17.58, -1.41],
			[18.29, -1.06],
			[19.02, -.76],
			[19.8, -.6]
		]),
		under: cm([
			[15.4, -3.9],
			[16.36, -3.47],
			[17.28, -2.97],
			[18.22, -2.52],
			[19.09, -1.93],
			[19.73, -1.2],
			[20, -1]
		]),
		jawEdge: cm([
			[16.2, -2.1],
			[16.87, -1.67],
			[17.58, -1.31],
			[18.29, -.96],
			[19.02, -.66],
			[19.8, -.5]
		]),
		upper: cm([
			[19.8, -.5],
			[19.79, .01],
			[19.35, .05],
			[18.96, -.34],
			[18.5, -.65],
			[18.02, -.92],
			[17.55, -1.22],
			[17.05, -1.47],
			[16.56, -1.72],
			[16.04, -1.92],
			[15.69, -2.28],
			[15.77, -2.78],
			[16.18, -2.91],
			[16.47, -2.44],
			[16.89, -2.08],
			[17.33, -1.75],
			[17.79, -1.44],
			[18.27, -1.15],
			[18.76, -.88],
			[19.27, -.68]
		]),
		upperPivot: [.195, .002],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"shiira": {
		joint: [.259, -.026],
		close: 0,
		lowerLip: cm([
			[25.9, -2.6],
			[26.68, -2.02],
			[27.46, -1.53],
			[28.24, -1.11],
			[29.02, -.76],
			[29.8, -.5]
		]),
		under: cm([
			[25.6, -4.1],
			[26.59, -3.74],
			[27.54, -3.28],
			[28.44, -2.74],
			[29.23, -2.04],
			[29.69, -1.13],
			[29.9, -.9]
		]),
		jawEdge: cm([
			[25.9, -2.45],
			[26.68, -1.87],
			[27.46, -1.38],
			[28.24, -.96],
			[29.02, -.61],
			[29.8, -.35]
		]),
		upper: cm([
			[29.8, -.3],
			[29.74, .17],
			[29.38, .22],
			[28.93, .08],
			[28.48, -.09],
			[28.05, -.29],
			[27.65, -.54],
			[27.25, -.8],
			[26.87, -1.08],
			[26.49, -1.36],
			[26.13, -1.64],
			[26.26, -2.06],
			[26.65, -2.28],
			[27, -1.96],
			[27.3, -1.6],
			[27.66, -1.3],
			[28.05, -1.03],
			[28.47, -.81],
			[28.91, -.62],
			[29.35, -.46]
		]),
		upperPivot: [.295, .002],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"bora": {
		joint: [.208, -.007],
		close: 0,
		lowerLip: cm([
			[20.8, -.7],
			[21.1, -.42],
			[21.4, -.18],
			[21.7, .02],
			[22, .18],
			[22.3, .3]
		]),
		under: cm([
			[20.5, -1.4],
			[20.94, -1.18],
			[21.36, -.95],
			[21.76, -.67],
			[22.16, -.41],
			[22.3, .04],
			[22.4, .1]
		]),
		jawEdge: cm([
			[20.8, -.59],
			[21.1, -.31],
			[21.4, -.07],
			[21.7, .13],
			[22, .29],
			[22.3, .41]
		]),
		upper: cm([
			[22.3, .3],
			[22.43, .45],
			[22.48, .62],
			[22.36, .78],
			[22.23, .9],
			[22.12, .75],
			[22, .6],
			[21.84, .47],
			[21.67, .37],
			[21.53, .23],
			[21.41, .07],
			[21.3, -.1],
			[21.19, -.26],
			[21.13, -.38],
			[21.31, -.29],
			[21.45, -.15],
			[21.62, -.04],
			[21.78, .08],
			[21.92, .2],
			[22.12, .21]
		]),
		upperPivot: [.222, .009],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"hirame": {
		joint: [.231, -.034],
		close: 0,
		lowerLip: cm([
			[23.7, -3],
			[24.15, -2.15],
			[24.69, -1.35],
			[25.42, -.73],
			[26.24, -.23],
			[27.1, .2]
		]),
		under: cm([
			[23, -4.6],
			[24.13, -3.81],
			[25.23, -2.98],
			[26.24, -2.06],
			[27.02, -1],
			[27.15, .03],
			[27.5, -.3]
		]),
		jawEdge: cm([
			[23.7, -2.86],
			[24.15, -2.01],
			[24.69, -1.22],
			[25.42, -.59],
			[26.24, -.1],
			[27.1, .34]
		]),
		upper: cm([
			[27.1, .4],
			[26.85, .95],
			[26.37, 1.02],
			[25.88, .62],
			[25.37, .24],
			[24.85, -.13],
			[24.33, -.5],
			[23.8, -.86],
			[23.32, -1.28],
			[22.93, -1.76],
			[22.8, -2.38],
			[23.06, -2.94],
			[23.59, -3.11],
			[23.92, -2.57],
			[24.22, -2.01],
			[24.58, -1.49],
			[25.01, -1.02],
			[25.53, -.65],
			[26.05, -.28],
			[26.6, .02]
		]),
		upperPivot: [.266, .012],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"kinmedai": {
		joint: [.14, -.029],
		close: 0,
		lowerLip: cm([
			[14.4, -2.7],
			[15, -2.05],
			[15.5, -1.32],
			[16.04, -.61],
			[16.64, .04],
			[17.2, .7]
		]),
		under: cm([
			[13.7, -3.9],
			[14.92, -3.16],
			[16.03, -2.27],
			[16.84, -1.12],
			[17.12, .28],
			[17.29, -.29],
			[17.5, .1]
		]),
		jawEdge: cm([
			[14.4, -2.61],
			[15, -1.96],
			[15.5, -1.23],
			[16.04, -.52],
			[16.64, .13],
			[17.2, .79]
		]),
		upper: cm([
			[17.1, .9],
			[16.69, 1.19],
			[16.32, .79],
			[16, .35],
			[15.7, -.11],
			[15.41, -.58],
			[14.99, -.92],
			[14.52, -1.19],
			[14.02, -1.41],
			[13.5, -1.6],
			[13.7, -2.1],
			[14.04, -2.54],
			[14.5, -2.6],
			[14.89, -2.21],
			[15.19, -1.76],
			[15.51, -1.31],
			[15.84, -.88],
			[16.17, -.44],
			[16.51, -.01],
			[16.86, .42]
		]),
		upperPivot: [.168, .012],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"sanma": {
		joint: [.123, -.006],
		close: 0,
		lowerLip: cm([
			[12.5, -.5],
			[12.99, -.33],
			[13.49, -.18],
			[13.99, -.05],
			[14.5, .07],
			[15, 0]
		]),
		under: cm([
			[12.1, -.9],
			[12.6, -.82],
			[13.1, -.7],
			[13.56, -.49],
			[14.05, -.36],
			[14.53, -.19],
			[15, 0]
		]),
		jawEdge: cm([
			[12.5, -.42],
			[12.99, -.25],
			[13.49, -.1],
			[13.99, .02],
			[14.5, .15],
			[15, .07]
		]),
		upper: cm([
			[14.7, .2],
			[14.51, .26],
			[14.29, .2],
			[14.05, .18],
			[13.83, .11],
			[13.6, .03],
			[13.37, -.04],
			[13.15, -.12],
			[12.92, -.19],
			[12.71, -.3],
			[12.54, -.46],
			[12.67, -.42],
			[12.89, -.35],
			[13.12, -.29],
			[13.35, -.22],
			[13.58, -.15],
			[13.81, -.1],
			[14.04, -.04],
			[14.27, .02],
			[14.51, .08]
		]),
		upperPivot: [.146, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"shimaaji": {
		joint: [.171, -.026],
		close: 0,
		lowerLip: cm([
			[17.4, -2.4],
			[17.85, -2.07],
			[18.28, -1.72],
			[18.69, -1.34],
			[19.18, -1.11],
			[19.7, -.9]
		]),
		under: cm([
			[16.6, -3.4],
			[17.41, -2.99],
			[18.24, -2.62],
			[19, -2.14],
			[19.47, -1.4],
			[19.75, -1.26],
			[20, -1.1]
		]),
		jawEdge: cm([
			[17.4, -2.3],
			[17.85, -1.97],
			[18.28, -1.62],
			[18.69, -1.24],
			[19.18, -1.01],
			[19.7, -.8]
		]),
		upper: cm([
			[19.6, -.2],
			[19.85, -.49],
			[19.77, -.83],
			[19.45, -1.02],
			[19.08, -1.14],
			[18.74, -1.31],
			[18.45, -1.55],
			[18.17, -1.82],
			[17.87, -2.05],
			[17.56, -2.28],
			[17.27, -2.27],
			[17.07, -1.95],
			[17.04, -1.59],
			[17.19, -1.28],
			[17.56, -1.19],
			[17.94, -1.11],
			[18.31, -1],
			[18.66, -.86],
			[18.99, -.67],
			[19.3, -.44]
		]),
		upperPivot: [.196, -.002],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"nodoguro": {
		joint: [.095, -.018],
		close: 0,
		lowerLip: cm([
			[10, -1.7],
			[10.41, -1.29],
			[10.82, -.88],
			[11.28, -.52],
			[11.79, -.25],
			[12.3, 0]
		]),
		under: cm([
			[9.2, -2.3],
			[9.93, -2.09],
			[10.61, -1.75],
			[11.3, -1.43],
			[11.91, -.98],
			[12.19, -.28],
			[12.5, -.4]
		]),
		jawEdge: cm([
			[10, -1.64],
			[10.41, -1.23],
			[10.82, -.82],
			[11.28, -.45],
			[11.79, -.19],
			[12.3, .06]
		]),
		upper: cm([
			[12.3, 0],
			[12.1, .3],
			[11.84, .24],
			[11.53, .03],
			[11.21, -.17],
			[10.88, -.36],
			[10.54, -.53],
			[10.21, -.7],
			[9.85, -.83],
			[9.5, -.96],
			[9.36, -1.21],
			[9.55, -1.52],
			[9.9, -1.67],
			[10.19, -1.51],
			[10.46, -1.24],
			[10.72, -.98],
			[11, -.72],
			[11.3, -.5],
			[11.62, -.3],
			[11.98, -.2]
		]),
		upperPivot: [.12, .003],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"mahaze": {
		joint: [.068, -.005],
		close: 0,
		lowerLip: cm([
			[7, -.4],
			[7.19, -.31],
			[7.34, -.18],
			[7.53, -.09],
			[7.71, .01],
			[7.9, .1]
		]),
		under: cm([
			[6.6, -1],
			[6.93, -.89],
			[7.25, -.78],
			[7.56, -.64],
			[7.8, -.4],
			[7.9, -.1],
			[8, 0]
		]),
		jawEdge: cm([
			[7, -.36],
			[7.19, -.27],
			[7.34, -.14],
			[7.53, -.05],
			[7.71, .05],
			[7.9, .14]
		]),
		upper: cm([
			[7.9, .1],
			[7.9, .24],
			[7.9, .38],
			[7.81, .49],
			[7.68, .49],
			[7.55, .43],
			[7.44, .34],
			[7.32, .26],
			[7.2, .2],
			[7.1, .1],
			[7.04, -.03],
			[7, -.16],
			[7, -.3],
			[7.04, -.38],
			[7.17, -.32],
			[7.27, -.23],
			[7.39, -.15],
			[7.52, -.09],
			[7.65, -.03],
			[7.77, .04]
		]),
		upperPivot: [.077, .005],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"kijihata": {
		joint: [.107, -.023],
		close: 0,
		lowerLip: cm([
			[11.2, -2.2],
			[11.95, -1.73],
			[12.74, -1.33],
			[13.48, -.85],
			[14.31, -.56],
			[15, -.7]
		]),
		under: cm([
			[10.5, -3],
			[11.35, -2.78],
			[12.16, -2.48],
			[12.99, -2.2],
			[13.77, -1.81],
			[14.53, -1.38],
			[15, -.7]
		]),
		jawEdge: cm([
			[11.2, -2.12],
			[11.95, -1.66],
			[12.74, -1.25],
			[13.48, -.77],
			[14.31, -.48],
			[15, -.62]
		]),
		upper: cm([
			[14.3, .3],
			[13.89, .06],
			[13.45, -.12],
			[13, -.26],
			[12.54, -.39],
			[12.11, -.6],
			[11.68, -.81],
			[11.26, -1.03],
			[10.88, -1.32],
			[10.77, -1.71],
			[11.01, -2.11],
			[11.42, -2.11],
			[11.81, -1.84],
			[12.21, -1.59],
			[12.64, -1.38],
			[13.05, -1.14],
			[13.44, -.87],
			[13.83, -.6],
			[14.23, -.34],
			[14.59, -.07]
		]),
		upperPivot: [.143, .003],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"gamingchinanago": {
		joint: [.169, -.002],
		close: 0,
		lowerLip: cm([
			[17.15, -.1],
			[17.28, -.1],
			[17.5, -.1]
		]),
		under: cm([
			[16.8, -.48],
			[17.05, -.47],
			[17.33, -.33],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[17.15, -.01],
			[17.28, -.01],
			[17.5, -.01]
		]),
		upper: cm([
			[17.5, 0],
			[17.48, .1],
			[17.36, .1],
			[17.23, .1],
			[17.15, .08],
			[17.15, -.05],
			[17.26, 0],
			[17.38, 0]
		]),
		upperPivot: [.173, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"nishikianago": {
		joint: [.169, -.002],
		close: 0,
		lowerLip: cm([
			[17.15, -.1],
			[17.28, -.1],
			[17.5, -.1]
		]),
		under: cm([
			[16.8, -.48],
			[17.05, -.47],
			[17.33, -.33],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[17.15, -.01],
			[17.28, -.01],
			[17.5, -.01]
		]),
		upper: cm([
			[17.5, 0],
			[17.48, .1],
			[17.36, .1],
			[17.23, .1],
			[17.15, .08],
			[17.15, -.05],
			[17.26, 0],
			[17.38, 0]
		]),
		upperPivot: [.173, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"chinanago": {
		joint: [.169, -.002],
		close: 0,
		lowerLip: cm([
			[17.15, -.1],
			[17.28, -.1],
			[17.5, -.1]
		]),
		under: cm([
			[16.8, -.48],
			[17.05, -.47],
			[17.33, -.33],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[17.15, -.01],
			[17.28, -.01],
			[17.5, -.01]
		]),
		upper: cm([
			[17.5, 0],
			[17.48, .1],
			[17.36, .1],
			[17.23, .1],
			[17.15, .08],
			[17.15, -.05],
			[17.26, 0],
			[17.38, 0]
		]),
		upperPivot: [.173, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"plush_turq": {
		joint: [.087, -.012],
		close: 0,
		lowerLip: cm([
			[8.9, -1],
			[9.04, -1],
			[9.15, -.95],
			[9.27, -.9],
			[9.37, -.83],
			[9.5, -.8]
		]),
		under: cm([
			[8.5, -2.4],
			[8.72, -2.17],
			[8.9, -1.9],
			[9.12, -1.67],
			[9.3, -1.4],
			[9.45, -1.11],
			[9.5, -.8]
		]),
		jawEdge: cm([
			[8.9, -.95],
			[9.04, -.95],
			[9.15, -.9],
			[9.27, -.85],
			[9.37, -.78],
			[9.5, -.75]
		]),
		upper: cm([
			[9.5, -.8],
			[9.5, -.68],
			[9.5, -.56],
			[9.47, -.45],
			[9.42, -.34],
			[9.35, -.25],
			[9.25, -.2],
			[9.13, -.23],
			[9.03, -.29],
			[8.96, -.38],
			[8.91, -.49],
			[8.9, -.61],
			[8.9, -.72],
			[8.9, -.84],
			[8.9, -.96],
			[8.98, -1],
			[9.1, -1],
			[9.19, -.91],
			[9.3, -.9],
			[9.39, -.81]
		]),
		upperPivot: [.093, -.002],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"plush_tetra": {
		joint: [.032, -.0024],
		close: 0,
		lowerLip: cm([
			[3.27, -.15],
			[3.33, -.15],
			[3.39, -.14],
			[3.45, -.13],
			[3.5, -.13],
			[3.56, -.11]
		]),
		under: cm([
			[3.13, -.61],
			[3.23, -.54],
			[3.33, -.47],
			[3.42, -.38],
			[3.5, -.29],
			[3.55, -.18],
			[3.58, -.16]
		]),
		jawEdge: cm([
			[3.27, -.13],
			[3.33, -.13],
			[3.39, -.12],
			[3.45, -.11],
			[3.5, -.11],
			[3.56, -.09]
		]),
		upper: cm([
			[3.56, -.11],
			[3.58, -.07],
			[3.59, -.03],
			[3.59, .02],
			[3.57, .06],
			[3.54, .09],
			[3.51, .08],
			[3.47, .06],
			[3.43, .03],
			[3.4, 0],
			[3.37, -.03],
			[3.34, -.06],
			[3.31, -.1],
			[3.28, -.13],
			[3.29, -.15],
			[3.34, -.15],
			[3.38, -.14],
			[3.43, -.13],
			[3.47, -.13],
			[3.52, -.12]
		]),
		upperPivot: [.0354, .001],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"plush_blue": {
		joint: [.08, -.008],
		close: 0,
		lowerLip: cm([
			[8.2, -.5],
			[8.27, -.57],
			[8.35, -.6],
			[8.45, -.6],
			[8.53, -.57],
			[8.6, -.5]
		]),
		under: cm([
			[7.9, -1.6],
			[8.1, -1.4],
			[8.31, -1.19],
			[8.54, -1.03],
			[8.6, -.76],
			[8.62, -.53],
			[8.7, -.6]
		]),
		jawEdge: cm([
			[8.2, -.46],
			[8.27, -.52],
			[8.35, -.56],
			[8.45, -.56],
			[8.53, -.52],
			[8.6, -.46]
		]),
		upper: cm([
			[8.6, -.5],
			[8.67, -.43],
			[8.7, -.35],
			[8.7, -.25],
			[8.7, -.15],
			[8.68, -.06],
			[8.64, .02],
			[8.59, .1],
			[8.49, .09],
			[8.42, .02],
			[8.37, -.06],
			[8.33, -.14],
			[8.29, -.23],
			[8.24, -.32],
			[8.2, -.4],
			[8.2, -.5],
			[8.27, -.57],
			[8.35, -.6],
			[8.45, -.6],
			[8.53, -.57]
		]),
		upperPivot: [.086, .001],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"itoyori": {
		joint: [.128, -.017],
		close: 0,
		lowerLip: cm([
			[12.8, -1.7],
			[13.22, -1.42],
			[13.64, -1.15],
			[14.06, -.89],
			[14.48, -.64],
			[14.9, -.4]
		]),
		under: cm([
			[12.5, -2.1],
			[12.99, -1.9],
			[13.46, -1.66],
			[13.91, -1.39],
			[14.36, -1.12],
			[14.73, -.75],
			[15, -.5]
		]),
		jawEdge: cm([
			[12.8, -1.62],
			[13.22, -1.34],
			[13.64, -1.07],
			[14.06, -.81],
			[14.48, -.56],
			[14.9, -.33]
		]),
		upper: cm([
			[15, -.2],
			[14.86, .04],
			[14.67, -.03],
			[14.46, -.2],
			[14.23, -.35],
			[14, -.5],
			[13.78, -.65],
			[13.55, -.8],
			[13.31, -.92],
			[13.04, -.99],
			[12.9, -1.21],
			[13.04, -1.44],
			[13.27, -1.42],
			[13.5, -1.27],
			[13.72, -1.12],
			[13.95, -.97],
			[14.18, -.81],
			[14.41, -.66],
			[14.61, -.49],
			[14.85, -.4]
		]),
		upperPivot: [.148, .001],
		upperClose: 0,
		upperOpen: .192,
		photoClose: 0
	},
	"ikanago": {
		joint: [.0515, -.0014],
		close: 0,
		lowerLip: cm([
			[5.15, -.14],
			[5.32, -.07],
			[5.49, -.02],
			[5.65, .01],
			[5.82, .01],
			[5.99, -.01]
		]),
		under: cm([
			[5.05, -.26],
			[5.21, -.23],
			[5.37, -.2],
			[5.53, -.16],
			[5.69, -.12],
			[5.86, -.09],
			[5.99, -.01]
		]),
		jawEdge: cm([
			[5.15, -.11],
			[5.32, -.04],
			[5.49, .01],
			[5.65, .04],
			[5.82, .04],
			[5.99, .02]
		]),
		upper: cm([
			[5.92, .05],
			[5.85, .06],
			[5.78, .04],
			[5.71, .03],
			[5.64, .03],
			[5.56, .04],
			[5.49, .04],
			[5.42, .02],
			[5.35, 0],
			[5.29, -.04],
			[5.23, -.08],
			[5.28, -.07],
			[5.35, -.05],
			[5.42, -.03],
			[5.49, -.01],
			[5.56, -0],
			[5.63, 0],
			[5.71, .01],
			[5.78, .01],
			[5.85, .02]
		]),
		upperPivot: [.0588, 7e-4],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"shirozake": {
		joint: [.255, -.03],
		close: 0,
		lowerLip: cm([
			[25.5, -3],
			[26.88, -2.29],
			[28.26, -1.6],
			[29.64, -.94],
			[31.02, -.31],
			[32.4, .3]
		]),
		under: cm([
			[25, -4.2],
			[26.4, -3.66],
			[27.81, -3.11],
			[29.18, -2.5],
			[30.48, -1.75],
			[31.74, -.92],
			[32.4, .3]
		]),
		jawEdge: cm([
			[25.5, -2.84],
			[26.88, -2.13],
			[28.26, -1.44],
			[29.64, -.78],
			[31.02, -.15],
			[32.4, .46]
		]),
		upper: cm([
			[32.4, .3],
			[32.23, 1],
			[31.55, 1.11],
			[30.9, .67],
			[30.18, .32],
			[29.44, .03],
			[28.69, -.24],
			[27.95, -.52],
			[27.26, -.92],
			[26.67, -1.44],
			[26.16, -2.06],
			[26.05, -2.7],
			[26.82, -2.63],
			[27.51, -2.22],
			[28.15, -1.75],
			[28.8, -1.29],
			[29.5, -.91],
			[30.21, -.55],
			[30.91, -.18],
			[31.61, .2]
		]),
		upperPivot: [.321, .012],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"sayori": {
		joint: [.095, -.005],
		close: 0,
		lowerLip: cm([
			[9.7, -.4],
			[10.67, .05],
			[11.75, .08],
			[12.84, -.02],
			[13.92, -.11],
			[15, -.2]
		]),
		under: cm([
			[9.3, -.8],
			[10.22, -.55],
			[11.17, -.39],
			[12.12, -.3],
			[13.08, -.3],
			[14.04, -.21],
			[15, -.2]
		]),
		jawEdge: cm([
			[9.7, -.33],
			[10.67, .13],
			[11.75, .15],
			[12.84, .06],
			[13.92, -.03],
			[15, -.12]
		]),
		upper: cm([
			[11.5, .2],
			[11.3, .2],
			[11.09, .2],
			[10.89, .2],
			[10.68, .2],
			[10.48, .19],
			[10.3, .1],
			[10.12, .01],
			[9.93, -.08],
			[9.78, -.22],
			[9.7, -.39],
			[9.87, -.31],
			[10.05, -.22],
			[10.24, -.13],
			[10.39, -.01],
			[10.59, .06],
			[10.78, .1],
			[10.99, .1],
			[11.19, .1],
			[11.4, .1]
		]),
		upperPivot: [.115, .002],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"nenbutsu": {
		joint: [.0384, -.0061],
		close: 0,
		lowerLip: cm([
			[4.02, -.49],
			[4.2, -.36],
			[4.37, -.24],
			[4.57, -.14],
			[4.77, -.06],
			[4.98, -.03]
		]),
		under: cm([
			[3.74, -1.01],
			[4.01, -.9],
			[4.26, -.76],
			[4.5, -.6],
			[4.73, -.42],
			[4.94, -.22],
			[5, -.12]
		]),
		jawEdge: cm([
			[4.02, -.46],
			[4.2, -.34],
			[4.37, -.21],
			[4.57, -.12],
			[4.77, -.04],
			[4.98, -0]
		]),
		upper: cm([
			[5, .05],
			[4.91, .17],
			[4.78, .11],
			[4.65, .03],
			[4.52, -.06],
			[4.38, -.14],
			[4.24, -.21],
			[4.11, -.29],
			[3.99, -.38],
			[3.87, -.48],
			[3.8, -.62],
			[3.87, -.72],
			[3.96, -.6],
			[4.04, -.47],
			[4.17, -.38],
			[4.29, -.28],
			[4.43, -.21],
			[4.57, -.14],
			[4.72, -.08],
			[4.86, -.02]
		]),
		upperPivot: [.0489, .0019],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"kyusen": {
		joint: [.096, -.009],
		close: 0,
		lowerLip: cm([
			[9.8, -.8],
			[9.97, -.56],
			[10.2, -.4],
			[10.48, -.31],
			[10.76, -.27],
			[11, -.3]
		]),
		under: cm([
			[9.4, -1.4],
			[9.68, -1.21],
			[9.99, -1.1],
			[10.27, -.92],
			[10.58, -.81],
			[10.81, -.57],
			[11, -.3]
		]),
		jawEdge: cm([
			[9.8, -.74],
			[9.97, -.51],
			[10.2, -.35],
			[10.48, -.25],
			[10.76, -.21],
			[11, -.24]
		]),
		upper: cm([
			[10.8, .1],
			[10.64, .02],
			[10.47, -.06],
			[10.29, -.1],
			[10.11, -.1],
			[9.94, -.18],
			[9.78, -.26],
			[9.63, -.37],
			[9.5, -.5],
			[9.63, -.63],
			[9.76, -.76],
			[9.89, -.71],
			[9.98, -.55],
			[10.12, -.46],
			[10.3, -.4],
			[10.46, -.32],
			[10.64, -.25],
			[10.81, -.19],
			[10.98, -.11],
			[10.96, .04]
		]),
		upperPivot: [.107, .002],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"maiwashi": {
		joint: [.083, -.006],
		close: 0,
		lowerLip: cm([
			[8.5, -.4],
			[8.79, -.26],
			[9.08, -.11],
			[9.4, -.1],
			[9.7, 0],
			[10, -.1]
		]),
		under: cm([
			[8.1, -1.2],
			[8.46, -1.08],
			[8.83, -.99],
			[9.17, -.82],
			[9.49, -.61],
			[9.8, -.4],
			[10, -.1]
		]),
		jawEdge: cm([
			[8.5, -.35],
			[8.79, -.21],
			[9.08, -.06],
			[9.4, -.05],
			[9.7, .05],
			[10, -.05]
		]),
		upper: cm([
			[9.9, .2],
			[9.85, .35],
			[9.7, .39],
			[9.62, .23],
			[9.48, .14],
			[9.32, .06],
			[9.16, -.02],
			[9, -.1],
			[8.83, -.1],
			[8.67, -.17],
			[8.56, -.29],
			[8.55, -.38],
			[8.7, -.3],
			[8.86, -.22],
			[9.02, -.14],
			[9.19, -.1],
			[9.36, -.1],
			[9.52, -.04],
			[9.69, 0],
			[9.85, .05]
		]),
		upperPivot: [.098, .004],
		upperClose: 0,
		upperOpen: .052,
		photoClose: 0
	},
	"royalgramma": {
		joint: [.0302, -.003],
		close: 0,
		lowerLip: cm([
			[3.1, -.26],
			[3.17, -.21],
			[3.25, -.14],
			[3.32, -.09],
			[3.4, -.04],
			[3.49, -.02]
		]),
		under: cm([
			[2.93, -.47],
			[3.05, -.43],
			[3.16, -.37],
			[3.27, -.3],
			[3.38, -.23],
			[3.46, -.14],
			[3.49, -.02]
		]),
		jawEdge: cm([
			[3.1, -.24],
			[3.17, -.19],
			[3.25, -.13],
			[3.32, -.07],
			[3.4, -.03],
			[3.49, -0]
		]),
		upper: cm([
			[3.46, .01],
			[3.46, .07],
			[3.43, .11],
			[3.39, .09],
			[3.34, .05],
			[3.29, .02],
			[3.24, -.02],
			[3.2, -.05],
			[3.15, -.09],
			[3.1, -.12],
			[3.06, -.17],
			[3.05, -.22],
			[3.08, -.27],
			[3.14, -.24],
			[3.18, -.2],
			[3.22, -.16],
			[3.27, -.13],
			[3.32, -.1],
			[3.37, -.07],
			[3.42, -.03]
		]),
		upperPivot: [.0342, .0013],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"debasuzume": {
		joint: [.0311, -.0028],
		close: 0,
		lowerLip: cm([
			[3.16, -.24],
			[3.23, -.21],
			[3.28, -.16],
			[3.34, -.1],
			[3.41, -.07],
			[3.49, -.07]
		]),
		under: cm([
			[3.07, -.52],
			[3.16, -.46],
			[3.25, -.39],
			[3.33, -.32],
			[3.41, -.24],
			[3.48, -.16],
			[3.5, -.09]
		]),
		jawEdge: cm([
			[3.16, -.22],
			[3.23, -.19],
			[3.28, -.14],
			[3.34, -.09],
			[3.41, -.05],
			[3.49, -.05]
		]),
		upper: cm([
			[3.42, .08],
			[3.38, .04],
			[3.35, .01],
			[3.31, -.02],
			[3.27, -.05],
			[3.24, -.09],
			[3.19, -.11],
			[3.15, -.14],
			[3.12, -.17],
			[3.12, -.22],
			[3.16, -.24],
			[3.21, -.23],
			[3.25, -.19],
			[3.28, -.16],
			[3.32, -.13],
			[3.36, -.1],
			[3.39, -.06],
			[3.44, -.04],
			[3.47, -0],
			[3.45, .04]
		]),
		upperPivot: [.0342, 8e-4],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"amago": {
		joint: [.079, -.011],
		close: 0,
		lowerLip: cm([
			[8.1, -1],
			[8.45, -.8],
			[8.81, -.63],
			[9.18, -.51],
			[9.52, -.29],
			[9.9, -.2]
		]),
		under: cm([
			[7.7, -1.5],
			[8.16, -1.41],
			[8.6, -1.24],
			[9.04, -1.06],
			[9.45, -.83],
			[9.79, -.51],
			[10, -.3]
		]),
		jawEdge: cm([
			[8.1, -.95],
			[8.45, -.75],
			[8.81, -.58],
			[9.18, -.46],
			[9.52, -.24],
			[9.9, -.15]
		]),
		upper: cm([
			[9.9, -.2],
			[10, 0],
			[9.81, .1],
			[9.58, .06],
			[9.37, -.02],
			[9.16, -.11],
			[8.94, -.19],
			[8.73, -.28],
			[8.56, -.44],
			[8.37, -.56],
			[8.23, -.73],
			[8.13, -.94],
			[8.24, -.93],
			[8.44, -.81],
			[8.63, -.69],
			[8.85, -.62],
			[9.07, -.54],
			[9.28, -.45],
			[9.47, -.32],
			[9.67, -.21]
		]),
		upperPivot: [.099, .002],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"koi_showa": {
		joint: [.243, -.036],
		close: 0,
		lowerLip: cm([
			[24.7, -3.5],
			[25.17, -3.18],
			[25.65, -2.88],
			[26.17, -2.65],
			[26.67, -2.38],
			[27.2, -2.2]
		]),
		under: cm([
			[23.3, -4.3],
			[24.04, -4.08],
			[24.77, -3.81],
			[25.47, -3.48],
			[26.2, -3.24],
			[26.86, -2.83],
			[27.2, -2.2]
		]),
		jawEdge: cm([
			[24.7, -3.36],
			[25.17, -3.04],
			[25.65, -2.74],
			[26.17, -2.51],
			[26.67, -2.24],
			[27.2, -2.06]
		]),
		upper: cm([
			[27.2, -2.2],
			[27.44, -1.92],
			[27.42, -1.56],
			[27.24, -1.36],
			[26.94, -1.58],
			[26.6, -1.74],
			[26.25, -1.88],
			[25.88, -1.98],
			[25.55, -2.15],
			[25.25, -2.37],
			[25.02, -2.67],
			[24.79, -2.97],
			[24.7, -3.32],
			[24.87, -3.39],
			[25.17, -3.17],
			[25.48, -2.96],
			[25.82, -2.79],
			[26.17, -2.65],
			[26.51, -2.48],
			[26.83, -2.29]
		]),
		upperPivot: [.272, -.014],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"kamatsuka": {
		joint: [.073, -.006],
		close: 0,
		lowerLip: cm([
			[7.4, -.6],
			[7.61, -.59],
			[7.78, -.5],
			[7.99, -.46],
			[8.19, -.4],
			[8.4, -.4]
		]),
		under: cm([
			[7, -.7],
			[7.25, -.7],
			[7.48, -.61],
			[7.72, -.6],
			[7.97, -.6],
			[8.19, -.5],
			[8.4, -.4]
		]),
		jawEdge: cm([
			[7.4, -.56],
			[7.61, -.55],
			[7.78, -.46],
			[7.99, -.41],
			[8.19, -.36],
			[8.4, -.36]
		]),
		upper: cm([
			[8.5, -.2],
			[8.4, -.1],
			[8.27, -.1],
			[8.2, -.17],
			[8.09, -.2],
			[7.96, -.22],
			[7.83, -.28],
			[7.7, -.3],
			[7.57, -.33],
			[7.48, -.42],
			[7.4, -.53],
			[7.47, -.6],
			[7.6, -.6],
			[7.7, -.5],
			[7.84, -.5],
			[7.97, -.47],
			[8.09, -.4],
			[8.23, -.4],
			[8.37, -.4],
			[8.47, -.33]
		]),
		upperPivot: [.084, -.001],
		upperClose: 0,
		upperOpen: .279,
		photoClose: 0
	},
	"shimadojou": {
		joint: [.0458, -.0018],
		close: 0,
		lowerLip: cm([
			[4.64, -.15],
			[4.7, -.12],
			[4.76, -.09],
			[4.82, -.06],
			[4.89, -.04],
			[4.95, -.01]
		]),
		under: cm([
			[4.46, -.28],
			[4.56, -.26],
			[4.66, -.22],
			[4.76, -.19],
			[4.86, -.14],
			[4.93, -.07],
			[4.96, -.05]
		]),
		jawEdge: cm([
			[4.64, -.12],
			[4.7, -.09],
			[4.76, -.06],
			[4.82, -.03],
			[4.89, -.02],
			[4.95, .02]
		]),
		upper: cm([
			[5, .06],
			[4.99, .1],
			[4.95, .13],
			[4.9, .11],
			[4.86, .09],
			[4.82, .06],
			[4.79, .03],
			[4.75, -.01],
			[4.72, -.04],
			[4.69, -.07],
			[4.66, -.11],
			[4.65, -.15],
			[4.69, -.12],
			[4.73, -.1],
			[4.77, -.08],
			[4.82, -.06],
			[4.86, -.05],
			[4.91, -.03],
			[4.95, -.01],
			[4.99, .01]
		]),
		upperPivot: [.0495, .0013],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"oyanirami": {
		joint: [.045, -.009],
		close: 0,
		lowerLip: cm([
			[4.6, -.8],
			[4.84, -.76],
			[5.05, -.5],
			[5.32, -.33],
			[5.62, -.19],
			[5.9, 0]
		]),
		under: cm([
			[4.3, -1.2],
			[4.66, -1.07],
			[5, -.9],
			[5.32, -.69],
			[5.66, -.52],
			[5.9, -.24],
			[6, -.1]
		]),
		jawEdge: cm([
			[4.6, -.77],
			[4.84, -.73],
			[5.05, -.47],
			[5.32, -.3],
			[5.62, -.16],
			[5.9, .03]
		]),
		upper: cm([
			[5.9, 0],
			[5.84, .16],
			[5.71, .11],
			[5.54, .02],
			[5.38, -.06],
			[5.2, -.13],
			[5.03, -.19],
			[4.86, -.27],
			[4.71, -.39],
			[4.58, -.52],
			[4.5, -.67],
			[4.61, -.81],
			[4.74, -.86],
			[4.87, -.73],
			[5, -.59],
			[5.09, -.42],
			[5.25, -.35],
			[5.43, -.29],
			[5.59, -.2],
			[5.76, -.12]
		]),
		upperPivot: [.058, .002],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"koi_kohaku": {
		joint: [.226, -.032],
		close: 0,
		lowerLip: cm([
			[23.1, -3.1],
			[23.41, -2.78],
			[23.69, -2.44],
			[24.04, -2.17],
			[24.42, -1.92],
			[24.8, -1.7]
		]),
		under: cm([
			[22.1, -3.8],
			[22.72, -3.62],
			[23.3, -3.35],
			[23.85, -3],
			[24.37, -2.62],
			[24.73, -2.12],
			[24.9, -1.9]
		]),
		jawEdge: cm([
			[23.1, -2.98],
			[23.41, -2.66],
			[23.69, -2.31],
			[24.04, -2.05],
			[24.42, -1.8],
			[24.8, -1.57]
		]),
		upper: cm([
			[24.8, -1.7],
			[24.95, -1.4],
			[24.99, -1.08],
			[24.77, -.9],
			[24.54, -1.11],
			[24.31, -1.33],
			[24, -1.45],
			[23.7, -1.6],
			[23.53, -1.89],
			[23.34, -2.16],
			[23.1, -2.4],
			[22.87, -2.63],
			[22.74, -2.89],
			[23, -3.07],
			[23.26, -2.94],
			[23.48, -2.69],
			[23.69, -2.43],
			[23.95, -2.23],
			[24.23, -2.05],
			[24.51, -1.86]
		]),
		upperPivot: [.247, -.01],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"nijimasu": {
		joint: [.118, -.016],
		close: 0,
		lowerLip: cm([
			[12, -1.4],
			[12.55, -1.11],
			[13.12, -.83],
			[13.69, -.56],
			[14.29, -.35],
			[14.9, -.2]
		]),
		under: cm([
			[11.7, -2.2],
			[12.42, -1.98],
			[13.14, -1.74],
			[13.82, -1.42],
			[14.47, -1.04],
			[14.83, -.43],
			[15, -.3]
		]),
		jawEdge: cm([
			[12, -1.32],
			[12.55, -1.03],
			[13.12, -.76],
			[13.69, -.49],
			[14.29, -.28],
			[14.9, -.12]
		]),
		upper: cm([
			[15, .1],
			[14.73, .27],
			[14.4, .15],
			[14.05, .06],
			[13.71, -.04],
			[13.39, -.2],
			[13.05, -.29],
			[12.75, -.49],
			[12.46, -.69],
			[12.21, -.94],
			[12.05, -1.25],
			[12.17, -1.29],
			[12.48, -1.11],
			[12.8, -.96],
			[13.13, -.83],
			[13.45, -.67],
			[13.78, -.53],
			[14.11, -.4],
			[14.46, -.31],
			[14.78, -.16]
		]),
		upperPivot: [.147, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"oikawa_male": {
		joint: [.063, -.005],
		close: 0,
		lowerLip: cm([
			[6.4, -.4],
			[6.53, -.37],
			[6.63, -.3],
			[6.75, -.25],
			[6.86, -.2],
			[6.92, -.18]
		]),
		under: cm([
			[6.1, -.8],
			[6.25, -.72],
			[6.38, -.62],
			[6.53, -.53],
			[6.7, -.5],
			[6.85, -.38],
			[6.92, -.2]
		]),
		jawEdge: cm([
			[6.4, -.36],
			[6.53, -.34],
			[6.63, -.27],
			[6.75, -.22],
			[6.86, -.17],
			[6.92, -.15]
		]),
		upper: cm([
			[7, 0],
			[7, .09],
			[6.93, .1],
			[6.86, .06],
			[6.8, -0],
			[6.74, -.06],
			[6.67, -.13],
			[6.61, -.19],
			[6.55, -.25],
			[6.49, -.31],
			[6.43, -.37],
			[6.45, -.4],
			[6.52, -.38],
			[6.58, -.32],
			[6.64, -.26],
			[6.71, -.2],
			[6.8, -.2],
			[6.88, -.2],
			[6.95, -.15],
			[7, -.09]
		]),
		upperPivot: [.068, .002],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"oikawa_male2": {
		joint: [.063, -.005],
		close: 0,
		lowerLip: cm([
			[6.4, -.4],
			[6.53, -.37],
			[6.63, -.3],
			[6.75, -.25],
			[6.86, -.2],
			[6.92, -.18]
		]),
		under: cm([
			[6.1, -.8],
			[6.25, -.72],
			[6.38, -.62],
			[6.53, -.53],
			[6.7, -.5],
			[6.85, -.38],
			[6.92, -.2]
		]),
		jawEdge: cm([
			[6.4, -.36],
			[6.53, -.34],
			[6.63, -.27],
			[6.75, -.22],
			[6.86, -.17],
			[6.92, -.15]
		]),
		upper: cm([
			[7, 0],
			[7, .09],
			[6.93, .1],
			[6.86, .06],
			[6.8, -0],
			[6.74, -.06],
			[6.67, -.13],
			[6.61, -.19],
			[6.55, -.25],
			[6.49, -.31],
			[6.43, -.37],
			[6.45, -.4],
			[6.52, -.38],
			[6.58, -.32],
			[6.64, -.26],
			[6.71, -.2],
			[6.8, -.2],
			[6.88, -.2],
			[6.95, -.15],
			[7, -.09]
		]),
		upperPivot: [.068, .002],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"oikawa_female": {
		joint: [.049, -.004],
		close: 0,
		lowerLip: cm([
			[5, -.3],
			[5.08, -.23],
			[5.18, -.19],
			[5.27, -.14],
			[5.36, -.09],
			[5.45, -.05]
		]),
		under: cm([
			[4.8, -.55],
			[4.94, -.49],
			[5.07, -.44],
			[5.2, -.35],
			[5.32, -.28],
			[5.43, -.19],
			[5.45, -.05]
		]),
		jawEdge: cm([
			[5, -.27],
			[5.08, -.21],
			[5.18, -.16],
			[5.27, -.11],
			[5.36, -.06],
			[5.45, -.02]
		]),
		upper: cm([
			[5.45, -.05],
			[5.5, 0],
			[5.49, .08],
			[5.45, .14],
			[5.39, .14],
			[5.33, .08],
			[5.28, .04],
			[5.21, .01],
			[5.16, -.04],
			[5.12, -.11],
			[5.07, -.16],
			[5.01, -.2],
			[4.95, -.25],
			[5, -.3],
			[5.06, -.25],
			[5.12, -.21],
			[5.19, -.18],
			[5.26, -.15],
			[5.32, -.11],
			[5.38, -.07]
		]),
		upperPivot: [.054, .0015],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"ayu": {
		joint: [.066, -.007],
		close: 0,
		lowerLip: cm([
			[6.7, -.6],
			[6.97, -.56],
			[7.23, -.44],
			[7.5, -.4],
			[7.76, -.3],
			[8, -.2]
		]),
		under: cm([
			[6.4, -1],
			[6.7, -.9],
			[7.01, -.82],
			[7.32, -.73],
			[7.61, -.6],
			[7.89, -.45],
			[8, -.2]
		]),
		jawEdge: cm([
			[6.7, -.56],
			[6.97, -.52],
			[7.23, -.4],
			[7.5, -.36],
			[7.76, -.26],
			[8, -.16]
		]),
		upper: cm([
			[8, -.2],
			[8, -.04],
			[7.87, 0],
			[7.72, -.04],
			[7.57, -.12],
			[7.42, -.19],
			[7.26, -.2],
			[7.11, -.25],
			[6.96, -.32],
			[6.81, -.39],
			[6.7, -.51],
			[6.7, -.67],
			[6.8, -.6],
			[6.94, -.53],
			[7.1, -.5],
			[7.26, -.47],
			[7.41, -.4],
			[7.55, -.32],
			[7.71, -.3],
			[7.88, -.3]
		]),
		upperPivot: [.079, .001],
		upperClose: 0,
		upperOpen: .052,
		photoClose: 0
	},
	"medaka": {
		joint: [.016, -4e-4],
		close: 0,
		lowerLip: cm([
			[1.65, .01],
			[1.66, .03],
			[1.67, .06],
			[1.69, .07],
			[1.71, .08],
			[1.73, .1]
		]),
		under: cm([
			[1.57, -.13],
			[1.62, -.09],
			[1.67, -.06],
			[1.71, -.01],
			[1.72, .05],
			[1.73, .09],
			[1.75, .07]
		]),
		jawEdge: cm([
			[1.65, .02],
			[1.66, .04],
			[1.67, .06],
			[1.69, .08],
			[1.71, .09],
			[1.73, .11]
		]),
		upper: cm([
			[1.73, .1],
			[1.73, .12],
			[1.72, .13],
			[1.7, .14],
			[1.69, .13],
			[1.67, .12],
			[1.66, .11],
			[1.65, .1],
			[1.64, .08],
			[1.64, .07],
			[1.63, .05],
			[1.63, .03],
			[1.64, .02],
			[1.65, .01],
			[1.66, .03],
			[1.67, .05],
			[1.68, .06],
			[1.69, .07],
			[1.7, .08],
			[1.72, .09]
		]),
		upperPivot: [.0167, .0012],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"motsugo": {
		joint: [.0359, -.0027],
		close: 0,
		lowerLip: cm([
			[3.63, -.23],
			[3.7, -.17],
			[3.76, -.11],
			[3.82, -.05],
			[3.89, -0],
			[3.97, .02]
		]),
		under: cm([
			[3.49, -.36],
			[3.59, -.31],
			[3.69, -.25],
			[3.79, -.2],
			[3.89, -.13],
			[3.96, -.04],
			[3.99, -.03]
		]),
		jawEdge: cm([
			[3.63, -.21],
			[3.7, -.15],
			[3.76, -.09],
			[3.82, -.03],
			[3.89, .02],
			[3.97, .04]
		]),
		upper: cm([
			[3.97, .02],
			[4, .07],
			[3.99, .12],
			[3.95, .16],
			[3.91, .15],
			[3.88, .1],
			[3.84, .06],
			[3.8, .02],
			[3.76, -.02],
			[3.73, -.07],
			[3.69, -.11],
			[3.65, -.16],
			[3.62, -.21],
			[3.65, -.21],
			[3.7, -.17],
			[3.74, -.13],
			[3.78, -.09],
			[3.82, -.05],
			[3.87, -.02],
			[3.91, .01]
		]),
		upperPivot: [.0391, .0017],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"ginbuna": {
		joint: [.0905, -.0105],
		close: 0,
		lowerLip: cm([
			[9.15, -.95],
			[9.35, -.92],
			[9.52, -.82],
			[9.67, -.68],
			[9.83, -.56],
			[9.95, -.4]
		]),
		under: cm([
			[8.9, -1.45],
			[9.13, -1.33],
			[9.36, -1.19],
			[9.58, -1.06],
			[9.77, -.88],
			[9.91, -.66],
			[9.95, -.4]
		]),
		jawEdge: cm([
			[9.15, -.9],
			[9.35, -.87],
			[9.52, -.77],
			[9.67, -.63],
			[9.83, -.51],
			[9.95, -.35]
		]),
		upper: cm([
			[10, -.3],
			[9.94, -.18],
			[9.87, -.07],
			[9.8, -.13],
			[9.72, -.23],
			[9.63, -.33],
			[9.56, -.44],
			[9.47, -.53],
			[9.38, -.62],
			[9.29, -.72],
			[9.22, -.83],
			[9.15, -.94],
			[9.27, -.94],
			[9.39, -.9],
			[9.5, -.83],
			[9.6, -.75],
			[9.69, -.66],
			[9.8, -.58],
			[9.89, -.49],
			[9.97, -.4]
		]),
		upperPivot: [.0985, -5e-4],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"yamame": {
		joint: [.08, -.01],
		close: 0,
		lowerLip: cm([
			[8.1, -.9],
			[8.48, -.74],
			[8.85, -.55],
			[9.21, -.36],
			[9.6, -.2],
			[10, -.1]
		]),
		under: cm([
			[7.9, -1.3],
			[8.32, -1.22],
			[8.71, -1.05],
			[9.11, -.92],
			[9.5, -.75],
			[9.78, -.44],
			[10, -.1]
		]),
		jawEdge: cm([
			[8.1, -.85],
			[8.48, -.69],
			[8.85, -.5],
			[9.21, -.31],
			[9.6, -.15],
			[10, -.05]
		]),
		upper: cm([
			[10, -.1],
			[10, .14],
			[9.86, .29],
			[9.63, .21],
			[9.41, .11],
			[9.26, -.08],
			[9.1, -.23],
			[8.87, -.3],
			[8.64, -.33],
			[8.44, -.46],
			[8.27, -.63],
			[8.1, -.81],
			[8.24, -.85],
			[8.46, -.76],
			[8.66, -.62],
			[8.89, -.54],
			[9.1, -.43],
			[9.3, -.3],
			[9.53, -.22],
			[9.77, -.16]
		]),
		upperPivot: [.099, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"blackbass": {
		joint: [.131, -.024],
		close: 0,
		lowerLip: cm([
			[13.7, -2.3],
			[14.33, -1.74],
			[14.89, -1.13],
			[15.5, -.55],
			[16.25, -.18],
			[17, .2]
		]),
		under: cm([
			[12.7, -3.2],
			[14.07, -2.71],
			[15.36, -2.04],
			[16.41, -1.13],
			[17, .2],
			[17.2, -.36],
			[17.5, -.4]
		]),
		jawEdge: cm([
			[13.7, -2.21],
			[14.33, -1.66],
			[14.89, -1.04],
			[15.5, -.46],
			[16.25, -.09],
			[17, .29]
		]),
		upper: cm([
			[17, .2],
			[16.81, .64],
			[16.4, .6],
			[15.94, .32],
			[15.45, .12],
			[14.92, -.03],
			[14.39, -.1],
			[13.89, -.32],
			[13.42, -.57],
			[13.03, -.93],
			[12.96, -1.42],
			[13.19, -1.91],
			[13.59, -2.24],
			[14, -2.02],
			[14.42, -1.67],
			[14.78, -1.27],
			[15.13, -.87],
			[15.55, -.53],
			[16.03, -.28],
			[16.52, -.04]
		]),
		upperPivot: [.166, .008],
		upperClose: 0,
		upperOpen: .436,
		photoClose: 0
	},
	"oscar": {
		joint: [.105, -.014],
		close: 0,
		lowerLip: cm([
			[10.8, -1.3],
			[11.11, -1.09],
			[11.37, -.83],
			[11.64, -.56],
			[11.96, -.37],
			[12.3, -.2]
		]),
		under: cm([
			[10.3, -2.7],
			[10.91, -2.32],
			[11.49, -1.88],
			[12.01, -1.38],
			[12.24, -.72],
			[12.33, -.4],
			[12.5, -.5]
		]),
		jawEdge: cm([
			[10.8, -1.24],
			[11.11, -1.03],
			[11.37, -.76],
			[11.64, -.5],
			[11.96, -.31],
			[12.3, -.14]
		]),
		upper: cm([
			[11.9, .3],
			[11.73, .13],
			[11.56, -.04],
			[11.36, -.19],
			[11.16, -.32],
			[10.94, -.44],
			[10.74, -.57],
			[10.56, -.74],
			[10.5, -.96],
			[10.57, -1.17],
			[10.76, -1.3],
			[10.95, -1.15],
			[11.14, -1.01],
			[11.34, -.86],
			[11.51, -.69],
			[11.66, -.51],
			[11.8, -.3],
			[12.01, -.19],
			[12.2, -.06],
			[12.07, .13]
		]),
		upperPivot: [.119, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"cardinal": {
		joint: [.0185, -.0015],
		close: 0,
		lowerLip: cm([
			[1.89, -.12],
			[1.9, -.1],
			[1.92, -.08],
			[1.94, -.05],
			[1.96, -.03],
			[1.99, -.03]
		]),
		under: cm([
			[1.84, -.21],
			[1.88, -.18],
			[1.91, -.15],
			[1.94, -.12],
			[1.97, -.09],
			[1.99, -.05],
			[2, -.05]
		]),
		jawEdge: cm([
			[1.89, -.11],
			[1.9, -.09],
			[1.92, -.07],
			[1.94, -.04],
			[1.96, -.02],
			[1.99, -.02]
		]),
		upper: cm([
			[1.95, .06],
			[1.94, .04],
			[1.93, .01],
			[1.92, -.01],
			[1.91, -.03],
			[1.9, -.05],
			[1.89, -.07],
			[1.87, -.09],
			[1.86, -.11],
			[1.87, -.13],
			[1.89, -.11],
			[1.91, -.09],
			[1.92, -.08],
			[1.94, -.06],
			[1.95, -.04],
			[1.98, -.03],
			[1.99, -.02],
			[1.99, 0],
			[1.99, .03],
			[1.97, .05]
		]),
		upperPivot: [.0195, 6e-4],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"neontetra": {
		joint: [.0161, -.0014],
		close: 0,
		lowerLip: cm([
			[1.64, -.11],
			[1.66, -.1],
			[1.68, -.08],
			[1.7, -.07],
			[1.73, -.06],
			[1.75, -.06]
		]),
		under: cm([
			[1.57, -.22],
			[1.61, -.21],
			[1.65, -.18],
			[1.68, -.16],
			[1.72, -.14],
			[1.74, -.1],
			[1.75, -.06]
		]),
		jawEdge: cm([
			[1.64, -.1],
			[1.66, -.09],
			[1.68, -.08],
			[1.7, -.06],
			[1.73, -.05],
			[1.75, -.05]
		]),
		upper: cm([
			[1.72, .03],
			[1.7, .03],
			[1.69, .02],
			[1.68, -0],
			[1.67, -.02],
			[1.67, -.04],
			[1.66, -.06],
			[1.66, -.07],
			[1.65, -.09],
			[1.64, -.11],
			[1.66, -.1],
			[1.67, -.09],
			[1.68, -.08],
			[1.7, -.07],
			[1.71, -.06],
			[1.73, -.04],
			[1.74, -.03],
			[1.75, -.02],
			[1.74, 0],
			[1.73, .02]
		]),
		upperPivot: [.0171, 3e-4],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"ramynose": {
		joint: [.0203, -.0018],
		close: 0,
		lowerLip: cm([
			[2.06, -.16],
			[2.09, -.13],
			[2.13, -.1],
			[2.16, -.07],
			[2.2, -.06],
			[2.23, -.03]
		]),
		under: cm([
			[1.98, -.24],
			[2.04, -.22],
			[2.1, -.19],
			[2.15, -.15],
			[2.21, -.11],
			[2.23, -.06],
			[2.25, -.06]
		]),
		jawEdge: cm([
			[2.06, -.15],
			[2.09, -.12],
			[2.13, -.09],
			[2.16, -.06],
			[2.2, -.04],
			[2.23, -.02]
		]),
		upper: cm([
			[2.2, .06],
			[2.22, .04],
			[2.24, .02],
			[2.24, -.01],
			[2.22, -.04],
			[2.2, -.05],
			[2.17, -.07],
			[2.15, -.08],
			[2.13, -.1],
			[2.11, -.12],
			[2.08, -.14],
			[2.06, -.16],
			[2.07, -.14],
			[2.08, -.11],
			[2.1, -.09],
			[2.12, -.06],
			[2.13, -.04],
			[2.15, -.01],
			[2.17, .01],
			[2.19, .03]
		]),
		upperPivot: [.022, 6e-4],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"pandacory": {
		joint: [.0222, -.003],
		close: 0,
		lowerLip: cm([
			[2.28, -.26],
			[2.31, -.27],
			[2.34, -.27],
			[2.36, -.26],
			[2.39, -.26],
			[2.42, -.25]
		]),
		under: cm([
			[2.13, -.36],
			[2.19, -.35],
			[2.24, -.35],
			[2.3, -.34],
			[2.35, -.33],
			[2.4, -.3],
			[2.42, -.25]
		]),
		jawEdge: cm([
			[2.28, -.25],
			[2.31, -.26],
			[2.34, -.26],
			[2.36, -.25],
			[2.39, -.25],
			[2.42, -.24]
		]),
		upper: cm([
			[2.42, -.25],
			[2.42, -.23],
			[2.42, -.21],
			[2.42, -.19],
			[2.41, -.17],
			[2.4, -.16],
			[2.38, -.17],
			[2.36, -.18],
			[2.34, -.19],
			[2.33, -.21],
			[2.31, -.22],
			[2.29, -.23],
			[2.28, -.24],
			[2.28, -.26],
			[2.3, -.27],
			[2.32, -.27],
			[2.34, -.27],
			[2.36, -.26],
			[2.38, -.26],
			[2.4, -.25]
		]),
		upperPivot: [.024, -.0016],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"urumeiwashi": {
		joint: [.095, -.004],
		close: 0,
		lowerLip: cm([
			[9.5, -.4],
			[9.8, -.31],
			[10.1, -.23],
			[10.4, -.15],
			[10.7, -.07],
			[11, 0]
		]),
		under: cm([
			[9.2, -.9],
			[9.54, -.81],
			[9.86, -.67],
			[10.19, -.55],
			[10.53, -.46],
			[10.82, -.28],
			[11, 0]
		]),
		jawEdge: cm([
			[9.5, -.35],
			[9.8, -.26],
			[10.1, -.17],
			[10.4, -.09],
			[10.7, -.02],
			[11, .06]
		]),
		upper: cm([
			[10.9, .2],
			[10.86, .34],
			[10.74, .4],
			[10.62, .32],
			[10.52, .22],
			[10.39, .14],
			[10.25, .1],
			[10.11, .05],
			[9.98, -.02],
			[9.87, -.13],
			[9.77, -.23],
			[9.75, -.3],
			[9.9, -.3],
			[10.05, -.25],
			[10.19, -.2],
			[10.34, -.2],
			[10.48, -.16],
			[10.61, -.09],
			[10.75, -.03],
			[10.86, .06]
		]),
		upperPivot: [.108, .004],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"kibinago": {
		joint: [.0378, -.0022],
		close: 0,
		lowerLip: cm([
			[3.78, -.22],
			[3.92, -.15],
			[4.07, -.1],
			[4.21, -.06],
			[4.36, -.04],
			[4.5, -.03]
		]),
		under: cm([
			[3.71, -.38],
			[3.86, -.36],
			[4, -.32],
			[4.14, -.27],
			[4.27, -.21],
			[4.39, -.13],
			[4.5, -.03]
		]),
		jawEdge: cm([
			[3.78, -.2],
			[3.92, -.13],
			[4.07, -.08],
			[4.21, -.04],
			[4.36, -.02],
			[4.5, -.01]
		]),
		upper: cm([
			[4.46, .03],
			[4.41, .07],
			[4.35, .06],
			[4.28, .04],
			[4.22, .03],
			[4.15, .02],
			[4.1, -.02],
			[4.04, -.05],
			[3.99, -.09],
			[3.93, -.13],
			[3.88, -.16],
			[3.9, -.16],
			[3.96, -.14],
			[4.02, -.12],
			[4.09, -.1],
			[4.15, -.09],
			[4.22, -.07],
			[4.28, -.05],
			[4.34, -.03],
			[4.41, -.01]
		]),
		upperPivot: [.0442, 7e-4],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"gonzui": {
		joint: [.054, -.005],
		close: 0,
		lowerLip: cm([
			[5.4, -.5],
			[5.6, -.36],
			[5.8, -.25],
			[6, -.17],
			[6.2, -.12],
			[6.4, -.1]
		]),
		under: cm([
			[5.3, -.7],
			[5.52, -.65],
			[5.74, -.58],
			[5.94, -.5],
			[6.15, -.45],
			[6.31, -.29],
			[6.4, -.1]
		]),
		jawEdge: cm([
			[5.4, -.47],
			[5.6, -.33],
			[5.8, -.22],
			[6, -.14],
			[6.2, -.09],
			[6.4, -.07]
		]),
		upper: cm([
			[6.5, 0],
			[6.48, .1],
			[6.36, .1],
			[6.24, .1],
			[6.14, .04],
			[6.04, 0],
			[5.94, -.06],
			[5.84, -.1],
			[5.74, -.16],
			[5.65, -.25],
			[5.57, -.33],
			[5.52, -.39],
			[5.63, -.34],
			[5.74, -.28],
			[5.85, -.23],
			[5.96, -.2],
			[6.07, -.16],
			[6.18, -.11],
			[6.3, -.1],
			[6.41, -.09]
		]),
		upperPivot: [.064, .001],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"kagokakidai": {
		joint: [.059, -.01],
		close: 0,
		lowerLip: cm([
			[5.9, -1],
			[6.1, -.85],
			[6.3, -.73],
			[6.5, -.63],
			[6.7, -.55],
			[6.9, -.5]
		]),
		under: cm([
			[5.8, -1.4],
			[6.04, -1.27],
			[6.26, -1.13],
			[6.46, -.94],
			[6.69, -.81],
			[6.9, -.67],
			[7, -.5]
		]),
		jawEdge: cm([
			[5.9, -.96],
			[6.1, -.82],
			[6.3, -.69],
			[6.5, -.59],
			[6.7, -.52],
			[6.9, -.46]
		]),
		upper: cm([
			[6.9, -.5],
			[6.99, -.41],
			[6.98, -.28],
			[6.89, -.21],
			[6.79, -.3],
			[6.65, -.3],
			[6.54, -.36],
			[6.43, -.43],
			[6.31, -.49],
			[6.22, -.58],
			[6.1, -.65],
			[6, -.72],
			[6, -.86],
			[6.09, -.9],
			[6.19, -.81],
			[6.28, -.72],
			[6.4, -.65],
			[6.52, -.6],
			[6.65, -.58],
			[6.77, -.52]
		]),
		upperPivot: [.069, -.002],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"umazurahagi": {
		joint: [.131, -.004],
		close: 0,
		lowerLip: cm([
			[13.1, -.4],
			[13.24, -.3],
			[13.38, -.21],
			[13.52, -.13],
			[13.66, -.06],
			[13.8, -0]
		]),
		under: cm([
			[13, -1],
			[13.3, -.9],
			[13.57, -.73],
			[13.8, -.5],
			[13.8, -.18],
			[13.84, -.13],
			[14, -.2]
		]),
		jawEdge: cm([
			[13.1, -.33],
			[13.24, -.23],
			[13.38, -.14],
			[13.52, -.06],
			[13.66, .01],
			[13.8, .07]
		]),
		upper: cm([
			[13.4, -.2],
			[13.47, -.13],
			[13.57, -.1],
			[13.67, -.1],
			[13.76, -.04],
			[13.83, .03],
			[13.9, .11],
			[13.9, .21],
			[13.89, .31],
			[13.81, .39],
			[13.71, .4],
			[13.63, .47],
			[13.54, .5],
			[13.44, .5],
			[13.4, .43],
			[13.4, .33],
			[13.4, .22],
			[13.4, .12],
			[13.4, .01],
			[13.4, -.09]
		]),
		upperPivot: [.135, .005],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"kuromutsu": {
		joint: [.154, -.024],
		close: 0,
		lowerLip: cm([
			[15.8, -2.2],
			[16.53, -1.59],
			[17.3, -1.03],
			[18.13, -.55],
			[19.01, -.17],
			[19.9, -.1]
		]),
		under: cm([
			[15, -3.2],
			[15.89, -2.76],
			[16.78, -2.31],
			[17.67, -1.87],
			[18.53, -1.38],
			[19.38, -.85],
			[19.9, -.1]
		]),
		jawEdge: cm([
			[15.8, -2.1],
			[16.53, -1.49],
			[17.3, -.93],
			[18.13, -.45],
			[19.01, -.07],
			[19.9, 0]
		]),
		upper: cm([
			[19.6, .2],
			[19.31, .55],
			[18.89, .34],
			[18.42, .11],
			[17.96, -.16],
			[17.49, -.4],
			[17.02, -.64],
			[16.55, -.88],
			[16.06, -1.08],
			[15.6, -1.3],
			[15.4, -1.75],
			[15.62, -2.2],
			[16.06, -1.98],
			[16.46, -1.63],
			[16.87, -1.29],
			[17.31, -1.01],
			[17.79, -.79],
			[18.26, -.57],
			[18.74, -.33],
			[19.22, -.12]
		]),
		upperPivot: [.192, .006],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"ishigakidai": {
		joint: [.176, -.02],
		close: 0,
		lowerLip: cm([
			[17.6, -2],
			[18.08, -1.69],
			[18.56, -1.44],
			[19.04, -1.24],
			[19.52, -1.09],
			[20, -1]
		]),
		under: cm([
			[17.3, -4.1],
			[17.79, -3.61],
			[18.29, -3.11],
			[18.78, -2.62],
			[19.28, -2.12],
			[19.77, -1.63],
			[20, -1]
		]),
		jawEdge: cm([
			[17.6, -1.9],
			[18.08, -1.59],
			[18.56, -1.34],
			[19.04, -1.14],
			[19.52, -.99],
			[20, -.9]
		]),
		upper: cm([
			[20, -1],
			[19.97, -.7],
			[19.85, -.42],
			[19.67, -.17],
			[19.46, -.04],
			[19.23, -.25],
			[18.97, -.42],
			[18.72, -.59],
			[18.45, -.73],
			[18.18, -.88],
			[17.95, -1.07],
			[17.8, -1.33],
			[17.86, -1.62],
			[18.11, -1.77],
			[18.35, -1.65],
			[18.58, -1.46],
			[18.83, -1.29],
			[19.12, -1.19],
			[19.4, -1.07],
			[19.69, -1]
		]),
		upperPivot: [.195, 0],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"ishidai": {
		joint: [.128, -.018],
		close: 0,
		lowerLip: cm([
			[12.8, -1.8],
			[13.24, -1.48],
			[13.68, -1.24],
			[14.12, -1.08],
			[14.56, -1],
			[15, -1]
		]),
		under: cm([
			[12.5, -3.3],
			[12.96, -2.93],
			[13.46, -2.64],
			[13.97, -2.34],
			[14.42, -1.98],
			[14.78, -1.52],
			[15, -1]
		]),
		jawEdge: cm([
			[12.8, -1.73],
			[13.24, -1.41],
			[13.68, -1.17],
			[14.12, -1.01],
			[14.56, -.93],
			[15, -.93]
		]),
		upper: cm([
			[15, -1],
			[14.96, -.73],
			[14.82, -.49],
			[14.65, -.33],
			[14.42, -.49],
			[14.16, -.58],
			[13.89, -.65],
			[13.62, -.72],
			[13.34, -.79],
			[13.08, -.82],
			[12.88, -1.02],
			[12.8, -1.27],
			[12.92, -1.52],
			[13.15, -1.53],
			[13.38, -1.38],
			[13.63, -1.26],
			[13.9, -1.17],
			[14.17, -1.11],
			[14.44, -1.04],
			[14.72, -1]
		]),
		upperPivot: [.147, -.003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"torafugu": {
		joint: [.161, -.007],
		close: 0,
		lowerLip: cm([
			[16.1, -.7],
			[16.38, -.55],
			[16.66, -.41],
			[16.94, -.29],
			[17.22, -.19],
			[17.5, -.1]
		]),
		under: cm([
			[15.5, -2.7],
			[15.99, -2.4],
			[16.44, -2.05],
			[16.8, -1.6],
			[17.16, -1.15],
			[17.45, -.66],
			[17.5, -.1]
		]),
		jawEdge: cm([
			[16.1, -.61],
			[16.38, -.46],
			[16.66, -.32],
			[16.94, -.2],
			[17.22, -.1],
			[17.5, -.01]
		]),
		upper: cm([
			[17.5, -.1],
			[17.45, .05],
			[17.4, .2],
			[17.33, .34],
			[17.22, .44],
			[17.07, .5],
			[16.91, .5],
			[16.77, .43],
			[16.66, .33],
			[16.59, .19],
			[16.52, .04],
			[16.5, -.11],
			[16.5, -.27],
			[16.56, -.41],
			[16.64, -.46],
			[16.77, -.36],
			[16.91, -.29],
			[17.05, -.22],
			[17.2, -.15],
			[17.34, -.1]
		]),
		upperPivot: [.17, .005],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"suzumedai": {
		joint: [.045, -.005],
		close: 0,
		lowerLip: cm([
			[4.5, -.5],
			[4.6, -.38],
			[4.7, -.3],
			[4.8, -.24],
			[4.9, -.22],
			[5, -.22]
		]),
		under: cm([
			[4.4, -.79],
			[4.51, -.7],
			[4.62, -.61],
			[4.73, -.53],
			[4.84, -.44],
			[4.95, -.34],
			[5, -.22]
		]),
		jawEdge: cm([
			[4.5, -.47],
			[4.6, -.36],
			[4.7, -.27],
			[4.8, -.22],
			[4.9, -.19],
			[5, -.19]
		]),
		upper: cm([
			[4.95, .04],
			[4.9, -.01],
			[4.85, -.06],
			[4.78, -.08],
			[4.72, -.12],
			[4.66, -.16],
			[4.61, -.21],
			[4.56, -.26],
			[4.52, -.32],
			[4.51, -.39],
			[4.57, -.41],
			[4.63, -.39],
			[4.68, -.34],
			[4.74, -.29],
			[4.79, -.25],
			[4.85, -.21],
			[4.91, -.17],
			[4.97, -.13],
			[5.02, -.08],
			[4.99, -.02]
		]),
		upperPivot: [.0495, 4e-4],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"nishin": {
		joint: [.119, -.009],
		close: 0,
		lowerLip: cm([
			[11.9, -.9],
			[12.32, -.55],
			[12.74, -.31],
			[13.16, -.17],
			[13.58, -.13],
			[14, -.2]
		]),
		under: cm([
			[11.6, -1.7],
			[12.02, -1.49],
			[12.43, -1.24],
			[12.87, -1.05],
			[13.27, -.8],
			[13.66, -.53],
			[14, -.2]
		]),
		jawEdge: cm([
			[11.9, -.83],
			[12.32, -.48],
			[12.74, -.24],
			[13.16, -.1],
			[13.58, -.06],
			[14, -.13]
		]),
		upper: cm([
			[13.9, .2],
			[13.76, .34],
			[13.58, .39],
			[13.4, .3],
			[13.21, .24],
			[13.02, .2],
			[12.82, .2],
			[12.64, .12],
			[12.49, -.02],
			[12.4, -.2],
			[12.26, -.34],
			[12.31, -.4],
			[12.51, -.4],
			[12.7, -.33],
			[12.9, -.3],
			[13.1, -.3],
			[13.28, -.21],
			[13.47, -.14],
			[13.64, -.06],
			[13.81, .05]
		]),
		upperPivot: [.137, .004],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"kusafugu": {
		joint: [.06, -.0026],
		close: 0,
		lowerLip: cm([
			[6, -.26],
			[6.09, -.23],
			[6.18, -.2],
			[6.26, -.17],
			[6.35, -.14],
			[6.44, -.1]
		]),
		under: cm([
			[5.9, -.77],
			[6.07, -.68],
			[6.23, -.56],
			[6.36, -.42],
			[6.41, -.24],
			[6.45, -.15],
			[6.48, -.18]
		]),
		jawEdge: cm([
			[6, -.23],
			[6.09, -.2],
			[6.18, -.17],
			[6.26, -.14],
			[6.35, -.1],
			[6.44, -.07]
		]),
		upper: cm([
			[6.44, -.1],
			[6.48, -.07],
			[6.49, -.02],
			[6.49, .03],
			[6.47, .07],
			[6.45, .12],
			[6.43, .16],
			[6.39, .2],
			[6.37, .16],
			[6.33, .13],
			[6.3, .09],
			[6.27, .05],
			[6.26, 0],
			[6.25, -.04],
			[6.24, -.09],
			[6.24, -.14],
			[6.26, -.18],
			[6.3, -.16],
			[6.35, -.14],
			[6.39, -.12]
		]),
		upperPivot: [.0639, .0019],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"amadai": {
		joint: [.149, -.024],
		close: 0,
		lowerLip: cm([
			[14.9, -2.4],
			[15.38, -2.16],
			[15.86, -1.95],
			[16.34, -1.77],
			[16.82, -1.62],
			[17.3, -1.5]
		]),
		under: cm([
			[14.5, -3.2],
			[15.06, -3.06],
			[15.62, -2.88],
			[16.16, -2.67],
			[16.66, -2.37],
			[17.13, -2.04],
			[17.3, -1.5]
		]),
		jawEdge: cm([
			[14.9, -2.31],
			[15.38, -2.07],
			[15.86, -1.86],
			[16.34, -1.68],
			[16.82, -1.53],
			[17.3, -1.41]
		]),
		upper: cm([
			[17.3, -.8],
			[17.02, -.85],
			[16.76, -1],
			[16.5, -1.15],
			[16.24, -1.28],
			[15.98, -1.43],
			[15.72, -1.57],
			[15.46, -1.72],
			[15.2, -1.85],
			[15.1, -2.09],
			[15.34, -2.19],
			[15.62, -2.09],
			[15.89, -1.96],
			[16.16, -1.85],
			[16.44, -1.73],
			[16.7, -1.6],
			[16.98, -1.51],
			[17.28, -1.5],
			[17.5, -1.35],
			[17.43, -1.07]
		]),
		upperPivot: [.172, -.007],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"suketoudara": {
		joint: [.181, -.019],
		close: 0,
		lowerLip: cm([
			[18.1, -1.9],
			[18.98, -1.37],
			[19.86, -.96],
			[20.74, -.66],
			[21.62, -.47],
			[22.5, -.4]
		]),
		under: cm([
			[17.6, -2.5],
			[18.48, -2.28],
			[19.36, -2.08],
			[20.23, -1.79],
			[21.07, -1.46],
			[21.87, -1.04],
			[22.5, -.4]
		]),
		jawEdge: cm([
			[18.1, -1.79],
			[18.98, -1.26],
			[19.86, -.85],
			[20.74, -.55],
			[21.62, -.36],
			[22.5, -.29]
		]),
		upper: cm([
			[22.3, .2],
			[21.91, .4],
			[21.48, .24],
			[21.06, .06],
			[20.63, -.09],
			[20.2, -.25],
			[19.79, -.45],
			[19.37, -.63],
			[18.96, -.84],
			[18.59, -1.11],
			[18.41, -1.51],
			[18.69, -1.75],
			[19.09, -1.52],
			[19.49, -1.29],
			[19.89, -1.07],
			[20.27, -.82],
			[20.66, -.58],
			[21.1, -.46],
			[21.53, -.29],
			[21.93, -.08]
		]),
		upperPivot: [.22, .004],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"houbou": {
		joint: [.145, -.021],
		close: 0,
		lowerLip: cm([
			[14.7, -2],
			[15.23, -1.91],
			[15.75, -1.79],
			[16.27, -1.67],
			[16.79, -1.56],
			[17.3, -1.4]
		]),
		under: cm([
			[14.1, -2.3],
			[14.69, -2.3],
			[15.26, -2.21],
			[15.84, -2.11],
			[16.42, -2],
			[16.98, -1.85],
			[17.3, -1.4]
		]),
		jawEdge: cm([
			[14.7, -1.91],
			[15.23, -1.82],
			[15.75, -1.7],
			[16.27, -1.58],
			[16.79, -1.47],
			[17.3, -1.31]
		]),
		upper: cm([
			[17.3, -1.4],
			[17.5, -1.18],
			[17.27, -1.01],
			[16.96, -1.15],
			[16.64, -1.25],
			[16.31, -1.3],
			[15.97, -1.31],
			[15.64, -1.39],
			[15.3, -1.4],
			[14.97, -1.42],
			[14.63, -1.48],
			[14.5, -1.71],
			[14.67, -1.97],
			[15, -1.95],
			[15.33, -1.89],
			[15.66, -1.81],
			[15.99, -1.73],
			[16.32, -1.66],
			[16.65, -1.59],
			[16.99, -1.52]
		]),
		upperPivot: [.173, -.01],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"kobudai": {
		joint: [.275, -.046],
		close: 0,
		lowerLip: cm([
			[28.6, -3.5],
			[29.76, -3.26],
			[30.93, -2.94],
			[32.12, -2.67],
			[33.31, -2.44],
			[34.5, -2.6]
		]),
		under: cm([
			[26.7, -10.4],
			[29.66, -10.97],
			[32.52, -10.22],
			[34.11, -7.87],
			[34.43, -4.87],
			[34.76, -3.3],
			[35, -6.3]
		]),
		jawEdge: cm([
			[28.6, -3.33],
			[29.76, -3.08],
			[30.93, -2.76],
			[32.12, -2.49],
			[33.31, -2.26],
			[34.5, -2.43]
		]),
		upper: cm([
			[34.2, -.4],
			[33.65, -.88],
			[33.01, -1.24],
			[32.34, -1.54],
			[31.66, -1.82],
			[30.98, -2.09],
			[30.29, -2.36],
			[29.67, -2.75],
			[29.02, -3.09],
			[28.73, -3.44],
			[29.43, -3.3],
			[30.15, -3.16],
			[30.86, -2.96],
			[31.57, -2.77],
			[32.29, -2.64],
			[33.01, -2.5],
			[33.73, -2.35],
			[34.46, -2.23],
			[34.78, -1.73],
			[34.6, -1.01]
		]),
		upperPivot: [.342, -.004],
		upperClose: 0,
		upperOpen: .209,
		photoClose: 0
	},
	"kuromaguro": {
		joint: [.382, -.045],
		close: 0,
		lowerLip: cm([
			[38.5, -4.1],
			[39.67, -3.21],
			[40.7, -2.1],
			[42.04, -1.41],
			[43.44, -.82],
			[44.9, -.5]
		]),
		under: cm([
			[37.1, -6.8],
			[38.61, -6.01],
			[40.06, -5.11],
			[41.46, -4.14],
			[42.77, -3.06],
			[44.01, -1.89],
			[44.9, -.5]
		]),
		jawEdge: cm([
			[38.5, -3.87],
			[39.67, -2.98],
			[40.7, -1.87],
			[42.04, -1.19],
			[43.44, -.6],
			[44.9, -.28]
		]),
		upper: cm([
			[44.8, .6],
			[44.19, 1.16],
			[43.43, .69],
			[42.72, .14],
			[42.03, -.45],
			[41.29, -1.01],
			[40.54, -1.55],
			[39.75, -2.03],
			[38.89, -2.37],
			[37.99, -2.58],
			[37.73, -3.26],
			[38.19, -4.02],
			[39.01, -3.79],
			[39.54, -3.02],
			[40.11, -2.3],
			[40.8, -1.68],
			[41.6, -1.22],
			[42.44, -.83],
			[43.28, -.44],
			[44.1, -.01]
		]),
		upperPivot: [.444, .01],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"shirogisu": {
		joint: [.084, -.006],
		close: 0,
		lowerLip: cm([
			[8.6, -.5],
			[8.87, -.36],
			[9.17, -.3],
			[9.46, -.22],
			[9.73, -.1],
			[10, -.2]
		]),
		under: cm([
			[8.3, -.9],
			[8.59, -.8],
			[8.88, -.68],
			[9.18, -.61],
			[9.46, -.48],
			[9.75, -.38],
			[10, -.2]
		]),
		jawEdge: cm([
			[8.6, -.45],
			[8.87, -.31],
			[9.17, -.25],
			[9.46, -.17],
			[9.73, -.05],
			[10, -.15]
		]),
		upper: cm([
			[10, -.1],
			[9.89, .01],
			[9.76, .1],
			[9.63, .03],
			[9.5, -.05],
			[9.35, -.12],
			[9.21, -.2],
			[9.06, -.25],
			[8.91, -.3],
			[8.76, -.37],
			[8.61, -.4],
			[8.65, -.48],
			[8.79, -.41],
			[8.93, -.33],
			[9.09, -.3],
			[9.25, -.3],
			[9.39, -.25],
			[9.54, -.18],
			[9.68, -.11],
			[9.84, -.1]
		]),
		upperPivot: [.098, .001],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"kawahagi": {
		joint: [.103, -.003],
		close: 0,
		lowerLip: cm([
			[10.3, -.3],
			[10.44, -.15],
			[10.58, -.05],
			[10.72, .01],
			[10.86, .03],
			[11, 0]
		]),
		under: cm([
			[10.1, -.8],
			[10.29, -.7],
			[10.48, -.61],
			[10.64, -.48],
			[10.83, -.37],
			[10.95, -.2],
			[11, 0]
		]),
		jawEdge: cm([
			[10.3, -.24],
			[10.44, -.1],
			[10.58, .01],
			[10.72, .07],
			[10.86, .08],
			[11, .06]
		]),
		upper: cm([
			[11, .05],
			[11, .13],
			[11, .22],
			[11, .3],
			[10.94, .36],
			[10.88, .42],
			[10.82, .48],
			[10.75, .5],
			[10.68, .48],
			[10.62, .42],
			[10.56, .36],
			[10.5, .3],
			[10.5, .22],
			[10.5, .13],
			[10.5, .05],
			[10.58, .05],
			[10.67, .05],
			[10.75, .05],
			[10.83, .05],
			[10.92, .05]
		]),
		upperPivot: [.106, .004],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"kanpachi": {
		joint: [.23, -.03],
		close: 0,
		lowerLip: cm([
			[23, -3],
			[23.86, -2.49],
			[24.72, -2.03],
			[25.58, -1.63],
			[26.44, -1.29],
			[27.3, -1]
		]),
		under: cm([
			[22.5, -4.2],
			[23.52, -3.83],
			[24.53, -3.43],
			[25.48, -2.91],
			[26.43, -2.38],
			[27.22, -1.72],
			[27.5, -1.3]
		]),
		jawEdge: cm([
			[23, -2.86],
			[23.86, -2.35],
			[24.72, -1.89],
			[25.58, -1.49],
			[26.44, -1.15],
			[27.3, -.86]
		]),
		upper: cm([
			[27.3, -1],
			[27.27, -.5],
			[26.87, -.27],
			[26.38, -.53],
			[25.88, -.76],
			[25.34, -.9],
			[24.79, -.94],
			[24.24, -.98],
			[23.7, -1.1],
			[23.18, -1.29],
			[22.91, -1.66],
			[23.04, -2.2],
			[23.31, -2.64],
			[23.85, -2.63],
			[24.35, -2.39],
			[24.79, -2.06],
			[25.23, -1.72],
			[25.69, -1.41],
			[26.22, -1.25],
			[26.76, -1.12]
		]),
		upperPivot: [.27, -.002],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"katsuo": {
		joint: [.21, -.02],
		close: 0,
		lowerLip: cm([
			[21, -2],
			[21.8, -1.39],
			[22.6, -.89],
			[23.4, -.49],
			[24.2, -.19],
			[25, 0]
		]),
		under: cm([
			[20.5, -3.2],
			[21.38, -2.85],
			[22.22, -2.4],
			[23.03, -1.9],
			[23.81, -1.36],
			[24.59, -.81],
			[25, 0]
		]),
		jawEdge: cm([
			[21, -1.88],
			[21.8, -1.27],
			[22.6, -.76],
			[23.4, -.36],
			[24.2, -.07],
			[25, .12]
		]),
		upper: cm([
			[25, 0],
			[24.67, .39],
			[24.27, .72],
			[23.95, .72],
			[23.9, .2],
			[23.56, -.17],
			[23.09, -.38],
			[22.61, -.57],
			[22.12, -.76],
			[21.64, -.95],
			[21.14, -1.07],
			[21.05, -1.46],
			[21.39, -1.76],
			[21.79, -1.46],
			[22.08, -1.03],
			[22.56, -.85],
			[23.04, -.65],
			[23.52, -.46],
			[24.01, -.3],
			[24.52, -.19]
		]),
		upperPivot: [.247, .004],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"mahata": {
		joint: [.181, -.037],
		close: 0,
		lowerLip: cm([
			[18.1, -3.7],
			[19.36, -2.84],
			[20.62, -2.02],
			[21.88, -1.24],
			[23.14, -.5],
			[24.4, .2]
		]),
		under: cm([
			[17.4, -5.5],
			[19.33, -4.82],
			[21.22, -4.03],
			[22.97, -2.96],
			[24.13, -1.49],
			[24.46, -.13],
			[25, -.7]
		]),
		jawEdge: cm([
			[18.1, -3.58],
			[19.36, -2.71],
			[20.62, -1.89],
			[21.88, -1.11],
			[23.14, -.37],
			[24.4, .32]
		]),
		upper: cm([
			[24.4, .2],
			[24.15, .91],
			[23.45, .93],
			[22.73, .61],
			[22.02, .25],
			[21.33, -.15],
			[20.65, -.56],
			[19.98, -.98],
			[19.29, -1.38],
			[18.61, -1.79],
			[18.2, -2.4],
			[18.61, -3.09],
			[19.2, -3.32],
			[19.84, -2.85],
			[20.41, -2.29],
			[21, -1.76],
			[21.62, -1.27],
			[22.24, -.78],
			[22.91, -.36],
			[23.65, -.05]
		]),
		upperPivot: [.239, .011],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"shishamo": {
		joint: [.059, -.005],
		close: 0,
		lowerLip: cm([
			[5.9, -.5],
			[6.12, -.38],
			[6.34, -.27],
			[6.56, -.17],
			[6.78, -.08],
			[7, 0]
		]),
		under: cm([
			[5.8, -.7],
			[6.02, -.59],
			[6.23, -.49],
			[6.46, -.41],
			[6.68, -.31],
			[6.84, -.13],
			[7, 0]
		]),
		jawEdge: cm([
			[5.9, -.46],
			[6.12, -.34],
			[6.34, -.23],
			[6.56, -.13],
			[6.78, -.04],
			[7, .04]
		]),
		upper: cm([
			[7, .1],
			[6.94, .22],
			[6.85, .3],
			[6.8, .21],
			[6.71, .11],
			[6.61, .01],
			[6.49, -.01],
			[6.39, -.1],
			[6.26, -.14],
			[6.17, -.23],
			[6.1, -.34],
			[6.04, -.46],
			[6.07, -.47],
			[6.19, -.4],
			[6.29, -.31],
			[6.41, -.24],
			[6.53, -.17],
			[6.63, -.08],
			[6.75, -.02],
			[6.88, .04]
		]),
		upperPivot: [.068, .003],
		upperClose: 0,
		upperOpen: .052,
		photoClose: 0
	},
	"hatahata": {
		joint: [.082, -.003],
		close: 0,
		lowerLip: cm([
			[8.2, -.3],
			[8.36, -.06],
			[8.52, .17],
			[8.68, .39],
			[8.84, .6],
			[9, .8]
		]),
		under: cm([
			[8.1, -.8],
			[8.36, -.62],
			[8.53, -.36],
			[8.7, -.09],
			[8.8, .21],
			[8.9, .51],
			[9, .8]
		]),
		jawEdge: cm([
			[8.2, -.26],
			[8.36, -.01],
			[8.52, .22],
			[8.68, .44],
			[8.84, .65],
			[9, .85]
		]),
		upper: cm([
			[8.8, 1.1],
			[8.93, 1.07],
			[8.96, .96],
			[8.87, .85],
			[8.81, .72],
			[8.74, .59],
			[8.68, .45],
			[8.64, .31],
			[8.59, .17],
			[8.52, .04],
			[8.43, -.07],
			[8.3, -.09],
			[8.3, .05],
			[8.34, .19],
			[8.41, .32],
			[8.48, .45],
			[8.54, .58],
			[8.61, .72],
			[8.65, .86],
			[8.7, .99]
		]),
		upperPivot: [.088, .011],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"konoshiro": {
		joint: [.095, -.011],
		close: 0,
		lowerLip: cm([
			[9.5, -1.1],
			[9.78, -.89],
			[10.06, -.69],
			[10.34, -.49],
			[10.62, -.29],
			[10.9, -.1]
		]),
		under: cm([
			[9.2, -1.6],
			[9.59, -1.41],
			[9.97, -1.21],
			[10.33, -.97],
			[10.64, -.66],
			[10.85, -.3],
			[11, -.3]
		]),
		jawEdge: cm([
			[9.5, -1.05],
			[9.78, -.84],
			[10.06, -.63],
			[10.34, -.43],
			[10.62, -.24],
			[10.9, -.05]
		]),
		upper: cm([
			[11, .1],
			[10.9, .25],
			[10.77, .24],
			[10.62, .12],
			[10.49, -.01],
			[10.35, -.15],
			[10.22, -.28],
			[10.06, -.39],
			[9.9, -.5],
			[9.81, -.67],
			[9.69, -.81],
			[9.67, -.88],
			[9.85, -.82],
			[10.02, -.74],
			[10.17, -.63],
			[10.31, -.49],
			[10.48, -.41],
			[10.62, -.28],
			[10.77, -.16],
			[10.94, -.06]
		]),
		upperPivot: [.108, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"makogarei": {
		joint: [.159, -.011],
		close: 0,
		lowerLip: cm([
			[15.9, -1.1],
			[16.2, -.83],
			[16.5, -.59],
			[16.8, -.39],
			[17.1, -.23],
			[17.4, -.1]
		]),
		under: cm([
			[15.7, -1.7],
			[16.11, -1.49],
			[16.53, -1.29],
			[16.89, -1.01],
			[17.26, -.74],
			[17.4, -.34],
			[17.5, -.3]
		]),
		jawEdge: cm([
			[15.9, -1.01],
			[16.2, -.74],
			[16.5, -.51],
			[16.8, -.31],
			[17.1, -.14],
			[17.4, -.01]
		]),
		upper: cm([
			[17.4, -.1],
			[17.4, .07],
			[17.3, .2],
			[17.18, .29],
			[17.02, .21],
			[16.94, .07],
			[16.84, -.06],
			[16.7, -.15],
			[16.54, -.23],
			[16.4, -.31],
			[16.32, -.46],
			[16.21, -.59],
			[16.25, -.7],
			[16.42, -.68],
			[16.55, -.58],
			[16.7, -.5],
			[16.85, -.42],
			[16.98, -.32],
			[17.1, -.2],
			[17.23, -.1]
		]),
		upperPivot: [.172, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"hokke": {
		joint: [.15, -.016],
		close: 0,
		lowerLip: cm([
			[15, -1.6],
			[15.46, -1.35],
			[15.92, -1.1],
			[16.38, -.84],
			[16.84, -.57],
			[17.3, -.3]
		]),
		under: cm([
			[14.7, -2],
			[15.27, -1.86],
			[15.79, -1.56],
			[16.34, -1.33],
			[16.88, -1.06],
			[17.24, -.67],
			[17.4, -.5]
		]),
		jawEdge: cm([
			[15, -1.51],
			[15.46, -1.27],
			[15.92, -1.01],
			[16.38, -.75],
			[16.84, -.49],
			[17.3, -.21]
		]),
		upper: cm([
			[17.3, -.3],
			[17.5, -.09],
			[17.36, .14],
			[17.16, .26],
			[16.95, .06],
			[16.71, -.1],
			[16.48, -.27],
			[16.24, -.43],
			[15.98, -.56],
			[15.71, -.66],
			[15.48, -.82],
			[15.32, -1.06],
			[15.33, -1.33],
			[15.57, -1.32],
			[15.81, -1.16],
			[16.06, -1.02],
			[16.32, -.89],
			[16.56, -.73],
			[16.8, -.57],
			[17.06, -.45]
		]),
		upperPivot: [.172, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"azumanishiki": {
		joint: [.068, -.007],
		close: 0,
		lowerLip: cm([
			[6.8, -.7],
			[6.92, -.59],
			[7.04, -.49],
			[7.16, -.39],
			[7.28, -.29],
			[7.4, -.2]
		]),
		under: cm([
			[6.6, -1.2],
			[6.8, -1.05],
			[7, -.9],
			[7.18, -.72],
			[7.36, -.54],
			[7.4, -.31],
			[7.5, -.3]
		]),
		jawEdge: cm([
			[6.8, -.66],
			[6.92, -.56],
			[7.04, -.45],
			[7.16, -.35],
			[7.28, -.26],
			[7.4, -.16]
		]),
		upper: cm([
			[7.1, -.5],
			[7.16, -.44],
			[7.2, -.36],
			[7.22, -.28],
			[7.28, -.22],
			[7.36, -.2],
			[7.43, -.17],
			[7.5, -.1],
			[7.5, -.02],
			[7.5, .07],
			[7.46, .14],
			[7.39, .19],
			[7.33, .13],
			[7.3, .06],
			[7.3, -.03],
			[7.28, -.12],
			[7.22, -.18],
			[7.17, -.25],
			[7.13, -.33],
			[7.1, -.41]
		]),
		upperPivot: [.074, .002],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"shubunkin": {
		joint: [.083, -.007],
		close: 0,
		lowerLip: cm([
			[8.3, -.7],
			[8.42, -.63],
			[8.54, -.56],
			[8.66, -.48],
			[8.78, -.39],
			[8.9, -.3]
		]),
		under: cm([
			[8.1, -1.1],
			[8.3, -1],
			[8.5, -.9],
			[8.66, -.74],
			[8.82, -.58],
			[8.9, -.38],
			[9, -.4]
		]),
		jawEdge: cm([
			[8.3, -.65],
			[8.42, -.59],
			[8.54, -.52],
			[8.66, -.44],
			[8.78, -.35],
			[8.9, -.26]
		]),
		upper: cm([
			[8.5, -.6],
			[8.57, -.53],
			[8.67, -.5],
			[8.75, -.45],
			[8.8, -.36],
			[8.84, -.3],
			[8.93, -.27],
			[9, -.19],
			[9, -.08],
			[8.98, .02],
			[8.91, .09],
			[8.81, .1],
			[8.7, .1],
			[8.6, .1],
			[8.52, .02],
			[8.5, -.07],
			[8.5, -.18],
			[8.5, -.28],
			[8.5, -.39],
			[8.5, -.49]
		]),
		upperPivot: [.088, .001],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"herabuna": {
		joint: [.158, -.016],
		close: 0,
		lowerLip: cm([
			[15.8, -1.6],
			[16.12, -1.41],
			[16.44, -1.19],
			[16.76, -.93],
			[17.08, -.63],
			[17.4, -.3]
		]),
		under: cm([
			[15.4, -2.4],
			[15.87, -2.13],
			[16.26, -1.76],
			[16.69, -1.43],
			[17.09, -1.08],
			[17.34, -.61],
			[17.5, -.5]
		]),
		jawEdge: cm([
			[15.8, -1.51],
			[16.12, -1.33],
			[16.44, -1.1],
			[16.76, -.84],
			[17.08, -.55],
			[17.4, -.21]
		]),
		upper: cm([
			[17.3, .2],
			[17.44, .03],
			[17.5, -.18],
			[17.4, -.3],
			[17.24, -.46],
			[17.08, -.62],
			[16.92, -.78],
			[16.76, -.94],
			[16.59, -1.08],
			[16.4, -1.2],
			[16.24, -1.36],
			[16.1, -1.34],
			[16.14, -1.12],
			[16.28, -.96],
			[16.46, -.84],
			[16.62, -.67],
			[16.74, -.49],
			[16.88, -.32],
			[17.04, -.16],
			[17.2, -0]
		]),
		upperPivot: [.172, .003],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"oranda": {
		joint: [.071, -.009],
		close: 0,
		lowerLip: cm([
			[7.1, -.9],
			[7.28, -.77],
			[7.46, -.64],
			[7.64, -.52],
			[7.82, -.41],
			[8, -.3]
		]),
		under: cm([
			[7, -1.7],
			[7.21, -1.49],
			[7.42, -1.28],
			[7.64, -1.06],
			[7.85, -.85],
			[8, -.6],
			[8, -.3]
		]),
		jawEdge: cm([
			[7.1, -.86],
			[7.28, -.73],
			[7.46, -.6],
			[7.64, -.48],
			[7.82, -.37],
			[8, -.26]
		]),
		upper: cm([
			[8, -.3],
			[8, -.18],
			[7.99, -.07],
			[7.93, .03],
			[7.86, .1],
			[7.76, .06],
			[7.69, -.03],
			[7.63, -.13],
			[7.58, -.24],
			[7.53, -.34],
			[7.46, -.44],
			[7.39, -.52],
			[7.34, -.63],
			[7.33, -.7],
			[7.45, -.68],
			[7.55, -.63],
			[7.64, -.56],
			[7.72, -.48],
			[7.81, -.39],
			[7.89, -.31]
		]),
		upperPivot: [.079, .001],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"bluegill": {
		joint: [.08, -.009],
		close: 0,
		lowerLip: cm([
			[8, -.9],
			[8.2, -.67],
			[8.4, -.5],
			[8.6, -.38],
			[8.8, -.31],
			[9, -.3]
		]),
		under: cm([
			[7.9, -1.4],
			[8.13, -1.27],
			[8.35, -1.11],
			[8.55, -.95],
			[8.74, -.75],
			[8.9, -.55],
			[9, -.3]
		]),
		jawEdge: cm([
			[8, -.85],
			[8.2, -.63],
			[8.4, -.45],
			[8.6, -.33],
			[8.8, -.27],
			[9, -.25]
		]),
		upper: cm([
			[8.7, .12],
			[8.81, .07],
			[8.87, -.02],
			[8.88, -.13],
			[8.8, -.2],
			[8.7, -.27],
			[8.62, -.35],
			[8.54, -.43],
			[8.45, -.51],
			[8.37, -.59],
			[8.29, -.67],
			[8.2, -.71],
			[8.17, -.62],
			[8.2, -.51],
			[8.25, -.41],
			[8.31, -.31],
			[8.38, -.22],
			[8.46, -.13],
			[8.54, -.04],
			[8.61, .04]
		]),
		upperPivot: [.087, .0012],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"magoi": {
		joint: [.253, -.036],
		close: 0,
		lowerLip: cm([
			[25.3, -3.6],
			[25.68, -3.43],
			[26.06, -3.22],
			[26.44, -2.98],
			[26.82, -2.71],
			[27.2, -2.4]
		]),
		under: cm([
			[24.7, -4.3],
			[25.3, -4.1],
			[25.89, -3.9],
			[26.42, -3.56],
			[26.95, -3.23],
			[27.2, -2.71],
			[27.3, -2.7]
		]),
		jawEdge: cm([
			[25.3, -3.46],
			[25.68, -3.29],
			[26.06, -3.08],
			[26.44, -2.84],
			[26.82, -2.57],
			[27.2, -2.26]
		]),
		upper: cm([
			[27.3, -1.6],
			[27.05, -1.75],
			[26.79, -1.9],
			[26.54, -1.99],
			[26.37, -2.23],
			[26.16, -2.44],
			[25.95, -2.65],
			[25.74, -2.86],
			[25.57, -3.1],
			[25.42, -3.36],
			[25.62, -3.49],
			[25.9, -3.4],
			[26.15, -3.23],
			[26.37, -3.03],
			[26.58, -2.82],
			[26.79, -2.61],
			[27.03, -2.46],
			[27.31, -2.35],
			[27.49, -2.13],
			[27.46, -1.85]
		]),
		upperPivot: [.272, -.017],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"kamuruchi": {
		joint: [.243, -.02],
		close: 0,
		lowerLip: cm([
			[24.7, -1.8],
			[25.76, -1.68],
			[26.78, -1.26],
			[27.79, -.8],
			[28.78, -.31],
			[29.7, .3]
		]),
		under: cm([
			[23.8, -2.8],
			[24.92, -2.5],
			[26.05, -2.29],
			[27.17, -1.97],
			[28.24, -1.54],
			[29.28, -1.04],
			[30, -.2]
		]),
		jawEdge: cm([
			[24.7, -1.65],
			[25.76, -1.53],
			[26.78, -1.11],
			[27.79, -.65],
			[28.78, -.16],
			[29.7, .45]
		]),
		upper: cm([
			[29.7, .3],
			[29.48, .81],
			[29.1, .82],
			[28.71, .41],
			[28.24, .03],
			[27.72, -.27],
			[27.18, -.53],
			[26.62, -.75],
			[26.05, -.95],
			[25.48, -1.15],
			[24.92, -1.39],
			[24.79, -1.83],
			[25.37, -1.79],
			[25.94, -1.6],
			[26.5, -1.38],
			[27.05, -1.14],
			[27.6, -.89],
			[28.15, -.63],
			[28.69, -.36],
			[29.2, -.03]
		]),
		upperPivot: [.292, .009],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"kawamutsu": {
		joint: [.0574, -.0058],
		close: 0,
		lowerLip: cm([
			[5.87, -.51],
			[5.98, -.43],
			[6.1, -.36],
			[6.21, -.28],
			[6.33, -.21],
			[6.45, -.15]
		]),
		under: cm([
			[5.61, -.78],
			[5.8, -.71],
			[5.99, -.63],
			[6.17, -.55],
			[6.33, -.43],
			[6.42, -.26],
			[6.48, -.23]
		]),
		jawEdge: cm([
			[5.87, -.48],
			[5.98, -.4],
			[6.1, -.32],
			[6.21, -.25],
			[6.33, -.17],
			[6.45, -.12]
		]),
		upper: cm([
			[6.44, .12],
			[6.37, .06],
			[6.3, -.01],
			[6.23, -.08],
			[6.15, -.14],
			[6.07, -.19],
			[6, -.25],
			[5.92, -.31],
			[5.86, -.38],
			[5.82, -.47],
			[5.89, -.5],
			[5.97, -.44],
			[6.05, -.39],
			[6.13, -.34],
			[6.21, -.28],
			[6.29, -.23],
			[6.37, -.18],
			[6.46, -.14],
			[6.5, -.06],
			[6.48, .03]
		]),
		upperPivot: [.0644, .0012],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"youkihi": {
		joint: [.0159, -4e-4],
		close: 0,
		lowerLip: cm([
			[1.63, -.01],
			[1.65, 0],
			[1.67, .03],
			[1.69, .06],
			[1.71, .07],
			[1.74, .08]
		]),
		under: cm([
			[1.55, -.14],
			[1.6, -.11],
			[1.64, -.07],
			[1.67, -.04],
			[1.72, -0],
			[1.73, .05],
			[1.75, .06]
		]),
		jawEdge: cm([
			[1.63, -0],
			[1.65, .01],
			[1.67, .04],
			[1.69, .06],
			[1.71, .08],
			[1.74, .09]
		]),
		upper: cm([
			[1.74, .08],
			[1.74, .1],
			[1.73, .12],
			[1.71, .13],
			[1.69, .13],
			[1.67, .12],
			[1.66, .11],
			[1.65, .09],
			[1.64, .07],
			[1.64, .05],
			[1.63, .03],
			[1.62, .01],
			[1.62, -0],
			[1.64, -.01],
			[1.65, 0],
			[1.66, .02],
			[1.67, .04],
			[1.69, .06],
			[1.7, .07],
			[1.72, .08]
		]),
		upperPivot: [.0168, .0013],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"koi_ogon": {
		joint: [.248, -.034],
		close: 0,
		lowerLip: cm([
			[25.1, -3.3],
			[25.56, -3.09],
			[25.94, -2.76],
			[26.35, -2.46],
			[26.78, -2.18],
			[27.2, -1.9]
		]),
		under: cm([
			[24.3, -3.7],
			[24.87, -3.51],
			[25.44, -3.32],
			[26, -3.1],
			[26.55, -2.86],
			[26.97, -2.45],
			[27.2, -1.9]
		]),
		jawEdge: cm([
			[25.1, -3.16],
			[25.56, -2.96],
			[25.94, -2.62],
			[26.35, -2.33],
			[26.78, -2.04],
			[27.2, -1.76]
		]),
		upper: cm([
			[27.3, -.9],
			[27.42, -1.25],
			[27.44, -1.59],
			[27.22, -1.88],
			[26.91, -2.09],
			[26.6, -2.3],
			[26.3, -2.5],
			[25.99, -2.71],
			[25.73, -2.97],
			[25.42, -3.18],
			[25.11, -3.27],
			[25.2, -2.91],
			[25.41, -2.62],
			[25.66, -2.34],
			[25.92, -2.08],
			[26.18, -1.82],
			[26.45, -1.55],
			[26.65, -1.25],
			[26.75, -.9],
			[26.96, -.76]
		]),
		upperPivot: [.268, -.007],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"penguintetra": {
		joint: [.025, -.0019],
		close: 0,
		lowerLip: cm([
			[2.53, -.16],
			[2.56, -.11],
			[2.59, -.07],
			[2.64, -.03],
			[2.68, 0],
			[2.74, .01]
		]),
		under: cm([
			[2.43, -.3],
			[2.49, -.26],
			[2.56, -.21],
			[2.62, -.17],
			[2.68, -.12],
			[2.73, -.06],
			[2.74, .01]
		]),
		jawEdge: cm([
			[2.53, -.15],
			[2.56, -.1],
			[2.59, -.05],
			[2.64, -.01],
			[2.68, .02],
			[2.74, .02]
		]),
		upper: cm([
			[2.72, .06],
			[2.7, .09],
			[2.67, .12],
			[2.64, .14],
			[2.61, .13],
			[2.61, .09],
			[2.6, .06],
			[2.58, .02],
			[2.56, -.01],
			[2.55, -.05],
			[2.54, -.08],
			[2.53, -.12],
			[2.53, -.16],
			[2.55, -.13],
			[2.57, -.1],
			[2.59, -.07],
			[2.62, -.04],
			[2.65, -.02],
			[2.68, 0],
			[2.71, .02]
		]),
		upperPivot: [.0265, .0013],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"abeny": {
		joint: [.0113, -6e-4],
		close: 0,
		lowerLip: cm([
			[1.16, -.03],
			[1.17, -.04],
			[1.19, -.03],
			[1.21, -.02],
			[1.23, -.02],
			[1.25, -.02]
		]),
		under: cm([
			[1.1, -.17],
			[1.13, -.15],
			[1.16, -.13],
			[1.19, -.11],
			[1.22, -.09],
			[1.25, -.06],
			[1.25, -.02]
		]),
		jawEdge: cm([
			[1.16, -.02],
			[1.17, -.03],
			[1.19, -.02],
			[1.21, -.02],
			[1.23, -.01],
			[1.25, -.01]
		]),
		upper: cm([
			[1.25, 0],
			[1.25, .02],
			[1.24, .03],
			[1.24, .04],
			[1.22, .05],
			[1.21, .05],
			[1.2, .04],
			[1.19, .03],
			[1.17, .02],
			[1.16, .01],
			[1.15, -0],
			[1.15, -.02],
			[1.16, -.03],
			[1.16, -.02],
			[1.17, -.01],
			[1.18, -.02],
			[1.2, -.02],
			[1.22, -.02],
			[1.23, -.02],
			[1.24, -.01]
		]),
		upperPivot: [.0124, 4e-4],
		upperClose: 0,
		upperOpen: .026,
		photoClose: 0
	},
	"electricyellow": {
		joint: [.0385, -.005],
		close: 0,
		lowerLip: cm([
			[3.98, -.43],
			[4.06, -.36],
			[4.14, -.3],
			[4.23, -.25],
			[4.32, -.2],
			[4.42, -.16]
		]),
		under: cm([
			[3.75, -.76],
			[3.98, -.67],
			[4.2, -.57],
			[4.4, -.43],
			[4.42, -.19],
			[4.46, -.36],
			[4.49, -.24]
		]),
		jawEdge: cm([
			[3.98, -.41],
			[4.06, -.34],
			[4.14, -.28],
			[4.23, -.23],
			[4.32, -.18],
			[4.42, -.14]
		]),
		upper: cm([
			[3.98, -.43],
			[4.04, -.37],
			[4.11, -.33],
			[4.18, -.28],
			[4.26, -.23],
			[4.33, -.19],
			[4.41, -.16],
			[4.47, -.11],
			[4.47, -.03],
			[4.43, .04],
			[4.37, .08],
			[4.3, .04],
			[4.23, -.02],
			[4.16, -.07],
			[4.1, -.12],
			[4.03, -.18],
			[3.97, -.23],
			[3.9, -.29],
			[3.87, -.36],
			[3.91, -.42]
		]),
		upperPivot: [.0438, 9e-4],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"germanram": {
		joint: [.0272, -.0021],
		close: 0,
		lowerLip: cm([
			[2.79, -.16],
			[2.82, -.12],
			[2.85, -.1],
			[2.89, -.08],
			[2.94, -.06],
			[2.98, -.07]
		]),
		under: cm([
			[2.69, -.35],
			[2.76, -.31],
			[2.81, -.26],
			[2.87, -.21],
			[2.94, -.16],
			[2.98, -.11],
			[2.99, -.11]
		]),
		jawEdge: cm([
			[2.79, -.15],
			[2.82, -.11],
			[2.85, -.08],
			[2.89, -.06],
			[2.94, -.05],
			[2.98, -.06]
		]),
		upper: cm([
			[2.94, .07],
			[2.92, .04],
			[2.89, .02],
			[2.86, .01],
			[2.84, -.01],
			[2.82, -.04],
			[2.8, -.07],
			[2.78, -.1],
			[2.77, -.13],
			[2.79, -.16],
			[2.81, -.13],
			[2.83, -.11],
			[2.86, -.09],
			[2.89, -.07],
			[2.92, -.06],
			[2.95, -.05],
			[2.98, -.04],
			[3, -.01],
			[2.98, .02],
			[2.96, .05]
		]),
		upperPivot: [.0294, 7e-4],
		upperClose: 0,
		upperOpen: .244,
		photoClose: 0
	},
	"clownloach": {
		joint: [.0515, -.0065],
		close: 0,
		lowerLip: cm([
			[5.27, -.59],
			[5.4, -.57],
			[5.54, -.54],
			[5.67, -.52],
			[5.81, -.51],
			[5.94, -.5]
		]),
		under: cm([
			[5.08, -.78],
			[5.23, -.75],
			[5.38, -.72],
			[5.54, -.69],
			[5.69, -.64],
			[5.83, -.6],
			[5.94, -.5]
		]),
		jawEdge: cm([
			[5.27, -.56],
			[5.4, -.54],
			[5.54, -.51],
			[5.67, -.49],
			[5.81, -.48],
			[5.94, -.47]
		]),
		upper: cm([
			[6, -.41],
			[5.97, -.33],
			[5.91, -.3],
			[5.84, -.35],
			[5.76, -.38],
			[5.68, -.4],
			[5.6, -.42],
			[5.52, -.44],
			[5.44, -.47],
			[5.36, -.5],
			[5.29, -.55],
			[5.31, -.58],
			[5.39, -.57],
			[5.47, -.55],
			[5.56, -.54],
			[5.64, -.53],
			[5.72, -.52],
			[5.81, -.51],
			[5.89, -.5],
			[5.97, -.49]
		]),
		upperPivot: [.0589, -.0031],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"sterbai": {
		joint: [.0232, -.0041],
		close: 0,
		lowerLip: cm([
			[2.39, -.38],
			[2.44, -.34],
			[2.5, -.32],
			[2.56, -.29],
			[2.63, -.28],
			[2.69, -.29]
		]),
		under: cm([
			[2.25, -.51],
			[2.33, -.48],
			[2.42, -.46],
			[2.5, -.44],
			[2.58, -.41],
			[2.66, -.37],
			[2.69, -.29]
		]),
		jawEdge: cm([
			[2.39, -.37],
			[2.44, -.33],
			[2.5, -.3],
			[2.56, -.28],
			[2.63, -.27],
			[2.69, -.28]
		]),
		upper: cm([
			[2.74, -.16],
			[2.71, -.13],
			[2.67, -.14],
			[2.63, -.17],
			[2.59, -.19],
			[2.55, -.21],
			[2.51, -.24],
			[2.47, -.27],
			[2.44, -.3],
			[2.41, -.34],
			[2.39, -.38],
			[2.43, -.35],
			[2.47, -.33],
			[2.52, -.31],
			[2.56, -.3],
			[2.61, -.28],
			[2.65, -.28],
			[2.7, -.29],
			[2.73, -.25],
			[2.74, -.21]
		]),
		upperPivot: [.027, -.0013],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"sumatra": {
		joint: [.027, -.0037],
		close: 0,
		lowerLip: cm([
			[2.78, -.3],
			[2.81, -.26],
			[2.85, -.22],
			[2.89, -.18],
			[2.93, -.15],
			[2.98, -.15]
		]),
		under: cm([
			[2.63, -.48],
			[2.7, -.44],
			[2.77, -.39],
			[2.84, -.34],
			[2.9, -.28],
			[2.96, -.23],
			[2.98, -.15]
		]),
		jawEdge: cm([
			[2.78, -.28],
			[2.81, -.24],
			[2.85, -.21],
			[2.89, -.17],
			[2.93, -.14],
			[2.98, -.14]
		]),
		upper: cm([
			[2.92, -.01],
			[2.95, -.02],
			[2.98, -.05],
			[2.99, -.09],
			[2.98, -.12],
			[2.95, -.15],
			[2.92, -.17],
			[2.88, -.19],
			[2.86, -.21],
			[2.83, -.24],
			[2.8, -.27],
			[2.78, -.3],
			[2.78, -.27],
			[2.79, -.24],
			[2.82, -.21],
			[2.84, -.18],
			[2.86, -.15],
			[2.88, -.12],
			[2.9, -.08],
			[2.91, -.05]
		]),
		upperPivot: [.029, 0],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"espei": {
		joint: [.016, -.001],
		close: 0,
		lowerLip: cm([
			[1.63, -.08],
			[1.65, -.05],
			[1.66, -.02],
			[1.68, 0],
			[1.7, .03],
			[1.72, .05]
		]),
		under: cm([
			[1.56, -.18],
			[1.62, -.14],
			[1.67, -.1],
			[1.72, -.05],
			[1.72, .03],
			[1.74, .01],
			[1.75, .04]
		]),
		jawEdge: cm([
			[1.63, -.07],
			[1.65, -.04],
			[1.66, -.01],
			[1.68, .01],
			[1.7, .04],
			[1.72, .06]
		]),
		upper: cm([
			[1.72, .05],
			[1.73, .07],
			[1.72, .1],
			[1.71, .11],
			[1.69, .11],
			[1.69, .08],
			[1.68, .06],
			[1.67, .04],
			[1.66, .02],
			[1.65, -.01],
			[1.64, -.03],
			[1.62, -.05],
			[1.61, -.07],
			[1.62, -.09],
			[1.64, -.07],
			[1.65, -.05],
			[1.66, -.03],
			[1.67, -0],
			[1.69, .02],
			[1.7, .03]
		]),
		upperPivot: [.017, .0012],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"zebradanio": {
		joint: [.021, -.001],
		close: 0,
		lowerLip: cm([
			[2.15, -.07],
			[2.16, -.04],
			[2.17, -.02],
			[2.19, 0],
			[2.22, .02],
			[2.24, .04]
		]),
		under: cm([
			[2.01, -.2],
			[2.07, -.17],
			[2.12, -.14],
			[2.18, -.1],
			[2.22, -.05],
			[2.24, .01],
			[2.25, .01]
		]),
		jawEdge: cm([
			[2.15, -.06],
			[2.16, -.03],
			[2.17, -.01],
			[2.19, .02],
			[2.22, .03],
			[2.24, .05]
		]),
		upper: cm([
			[2.24, .04],
			[2.23, .06],
			[2.22, .08],
			[2.21, .07],
			[2.19, .06],
			[2.18, .05],
			[2.17, .03],
			[2.16, .01],
			[2.15, -.01],
			[2.14, -.02],
			[2.13, -.04],
			[2.12, -.06],
			[2.14, -.07],
			[2.15, -.06],
			[2.16, -.05],
			[2.17, -.03],
			[2.18, -.01],
			[2.19, 0],
			[2.21, .02],
			[2.22, .03]
		]),
		upperPivot: [.0221, 7e-4],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"dwarfgourami": {
		joint: [.027, -9e-4],
		close: 0,
		lowerLip: cm([
			[2.75, -.03],
			[2.81, .01],
			[2.86, .06],
			[2.91, .12],
			[2.96, .17],
			[3, .15]
		]),
		under: cm([
			[2.66, -.3],
			[2.73, -.23],
			[2.79, -.17],
			[2.86, -.09],
			[2.91, -.02],
			[2.96, .07],
			[3, .15]
		]),
		jawEdge: cm([
			[2.75, -.01],
			[2.81, .02],
			[2.86, .08],
			[2.91, .13],
			[2.96, .18],
			[3, .16]
		]),
		upper: cm([
			[2.96, .24],
			[2.94, .28],
			[2.91, .29],
			[2.88, .26],
			[2.86, .22],
			[2.84, .19],
			[2.82, .16],
			[2.79, .12],
			[2.77, .09],
			[2.75, .05],
			[2.74, .01],
			[2.75, -.03],
			[2.78, -.02],
			[2.81, .01],
			[2.84, .04],
			[2.87, .07],
			[2.89, .1],
			[2.92, .13],
			[2.95, .16],
			[2.96, .2]
		]),
		upperPivot: [.0291, .0029],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"piranha": {
		joint: [.106, -.012],
		close: 0,
		lowerLip: cm([
			[10.9, -1],
			[11.16, -.84],
			[11.37, -.63],
			[11.59, -.41],
			[11.83, -.24],
			[12.1, -.1]
		]),
		under: cm([
			[10.5, -2.7],
			[11.41, -2.16],
			[11.9, -1.31],
			[12.07, -.26],
			[12.16, -1],
			[12.3, -.95],
			[12.4, -.5]
		]),
		jawEdge: cm([
			[10.9, -.94],
			[11.16, -.78],
			[11.37, -.57],
			[11.59, -.35],
			[11.83, -.17],
			[12.1, -.04]
		]),
		upper: cm([
			[12.1, .1],
			[12.1, .31],
			[12, .49],
			[11.85, .57],
			[11.69, .46],
			[11.62, .26],
			[11.54, .08],
			[11.43, -.1],
			[11.32, -.28],
			[11.2, -.45],
			[11.09, -.62],
			[10.97, -.79],
			[10.9, -.98],
			[11.07, -.92],
			[11.22, -.78],
			[11.37, -.63],
			[11.51, -.49],
			[11.66, -.34],
			[11.81, -.19],
			[11.95, -.05]
		]),
		upperPivot: [.12, .005],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"maanago": {
		joint: [.215, -.01],
		close: 0,
		lowerLip: cm([
			[21.5, -1],
			[22.18, -.74],
			[22.86, -.54],
			[23.54, -.4],
			[24.22, -.32],
			[24.9, -.3]
		]),
		under: cm([
			[21.1, -1.3],
			[21.78, -1.3],
			[22.45, -1.22],
			[23.12, -1.13],
			[23.78, -.96],
			[24.41, -.73],
			[24.9, -.3]
		]),
		jawEdge: cm([
			[21.5, -.88],
			[22.18, -.62],
			[22.86, -.42],
			[23.54, -.28],
			[24.22, -.2],
			[24.9, -.18]
		]),
		upper: cm([
			[25, 0],
			[24.78, .16],
			[24.45, .06],
			[24.12, -.02],
			[23.78, -.08],
			[23.44, -.15],
			[23.1, -.22],
			[22.77, -.31],
			[22.43, -.39],
			[22.14, -.57],
			[21.85, -.77],
			[22.07, -.73],
			[22.41, -.65],
			[22.75, -.57],
			[23.09, -.5],
			[23.42, -.44],
			[23.77, -.4],
			[24.11, -.4],
			[24.45, -.31],
			[24.78, -.23]
		]),
		upperPivot: [.248, .002],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"ainame": {
		joint: [.126, -.014],
		close: 0,
		lowerLip: cm([
			[12.6, -1.4],
			[13.08, -1.11],
			[13.56, -.88],
			[14.04, -.7],
			[14.52, -.57],
			[15, -.5]
		]),
		under: cm([
			[12.2, -2],
			[12.73, -1.86],
			[13.25, -1.68],
			[13.75, -1.47],
			[14.22, -1.19],
			[14.71, -.93],
			[15, -.5]
		]),
		jawEdge: cm([
			[12.6, -1.32],
			[13.08, -1.04],
			[13.56, -.8],
			[14.04, -.62],
			[14.52, -.5],
			[15, -.42]
		]),
		upper: cm([
			[14.7, .3],
			[14.51, .11],
			[14.25, .02],
			[14.02, -.12],
			[13.78, -.24],
			[13.52, -.33],
			[13.27, -.42],
			[13.04, -.57],
			[12.9, -.8],
			[12.9, -1.07],
			[13.12, -1.19],
			[13.35, -1.05],
			[13.55, -.87],
			[13.77, -.72],
			[14.01, -.59],
			[14.26, -.48],
			[14.52, -.39],
			[14.78, -.31],
			[14.97, -.13],
			[14.89, .11]
		]),
		upperPivot: [.147, .003],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"hatchet": {
		joint: [.016, .0012],
		close: 0,
		lowerLip: cm([
			[1.62, .14],
			[1.64, .17],
			[1.66, .2],
			[1.68, .22],
			[1.71, .25],
			[1.73, .27]
		]),
		under: cm([
			[1.59, -.02],
			[1.64, .03],
			[1.67, .08],
			[1.7, .14],
			[1.73, .2],
			[1.73, .26],
			[1.75, .26]
		]),
		jawEdge: cm([
			[1.62, .15],
			[1.64, .17],
			[1.66, .21],
			[1.68, .23],
			[1.71, .25],
			[1.73, .28]
		]),
		upper: cm([
			[1.7, .31],
			[1.68, .3],
			[1.67, .28],
			[1.66, .27],
			[1.65, .25],
			[1.64, .23],
			[1.63, .2],
			[1.63, .18],
			[1.62, .16],
			[1.61, .15],
			[1.63, .15],
			[1.64, .17],
			[1.65, .19],
			[1.66, .2],
			[1.67, .22],
			[1.69, .24],
			[1.7, .25],
			[1.72, .27],
			[1.73, .29],
			[1.72, .31]
		]),
		upperPivot: [.0169, .0031],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"pearlgourami": {
		joint: [.0513, .0014],
		close: 0,
		lowerLip: cm([
			[5.23, .26],
			[5.29, .25],
			[5.32, .31],
			[5.37, .36],
			[5.42, .4],
			[5.48, .4]
		]),
		under: cm([
			[4.99, -.22],
			[5.09, -.11],
			[5.2, -.02],
			[5.3, .09],
			[5.4, .2],
			[5.46, .33],
			[5.49, .33]
		]),
		jawEdge: cm([
			[5.23, .29],
			[5.29, .28],
			[5.32, .34],
			[5.37, .39],
			[5.42, .43],
			[5.48, .43]
		]),
		upper: cm([
			[5.45, .46],
			[5.44, .49],
			[5.41, .52],
			[5.37, .54],
			[5.35, .52],
			[5.33, .49],
			[5.3, .46],
			[5.28, .43],
			[5.26, .39],
			[5.25, .36],
			[5.23, .33],
			[5.22, .29],
			[5.24, .26],
			[5.27, .27],
			[5.3, .29],
			[5.32, .32],
			[5.35, .35],
			[5.38, .38],
			[5.41, .4],
			[5.44, .43]
		]),
		upperPivot: [.0535, .0053],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"madara": {
		joint: [.2784, -.0244],
		close: 0,
		lowerLip: cm([
			[27.84, -2.44],
			[29.18, -1.79],
			[30.51, -1.34],
			[31.85, -1.08],
			[33.18, -1.01],
			[34.52, -1.13]
		]),
		under: cm([
			[27.1, -5],
			[28.47, -4.74],
			[29.79, -4.34],
			[31.11, -3.9],
			[32.41, -3.41],
			[33.61, -2.72],
			[34.2, -1.6]
		]),
		jawEdge: cm([
			[27.84, -2.27],
			[29.18, -1.62],
			[30.51, -1.16],
			[31.85, -.9],
			[33.18, -.83],
			[34.52, -.95]
		]),
		upper: cm([
			[35, -.6],
			[34.59, .09],
			[33.94, -.46],
			[33.15, -.75],
			[32.32, -.91],
			[31.48, -1.07],
			[30.65, -1.27],
			[29.84, -1.52],
			[29.04, -1.8],
			[28.26, -2.14],
			[27.82, -2.83],
			[28.24, -3.44],
			[29.03, -3.25],
			[29.82, -2.91],
			[30.59, -2.56],
			[31.37, -2.21],
			[32.19, -1.99],
			[33.01, -1.78],
			[33.86, -1.65],
			[34.62, -1.32]
		]),
		upperPivot: [.345, .001],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"asianarowana": {
		joint: [.244, -.025],
		close: 0,
		lowerLip: cm([
			[24.8, -2],
			[25.31, -.61],
			[26.26, .54],
			[27.37, 1.55],
			[28.65, 2.32],
			[30, 2.5]
		]),
		under: cm([
			[23.9, -4.1],
			[25.18, -3.27],
			[26.38, -2.33],
			[27.47, -1.28],
			[28.41, -.08],
			[29.22, 1.21],
			[30, 2.5]
		]),
		jawEdge: cm([
			[24.8, -1.85],
			[25.31, -.46],
			[26.26, .69],
			[27.37, 1.7],
			[28.65, 2.47],
			[30, 2.65]
		]),
		upper: cm([
			[29.7, 2.7],
			[29.35, 3.31],
			[28.66, 3.15],
			[28.06, 2.65],
			[27.5, 2.1],
			[26.92, 1.58],
			[26.3, 1.1],
			[25.75, .55],
			[25.25, -.05],
			[24.86, -.71],
			[24.6, -1.44],
			[24.82, -1.91],
			[24.99, -1.14],
			[25.39, -.48],
			[25.88, .13],
			[26.41, .71],
			[26.99, 1.22],
			[27.6, 1.71],
			[28.24, 2.16],
			[28.96, 2.45]
		]),
		upperPivot: [.292, .032],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"guppy": {
		joint: [.0232, -6e-4],
		close: 0,
		lowerLip: cm([
			[2.36, -.03],
			[2.38, .01],
			[2.41, .05],
			[2.43, .09],
			[2.46, .11],
			[2.5, .09]
		]),
		under: cm([
			[2.26, -.15],
			[2.31, -.11],
			[2.35, -.08],
			[2.4, -.04],
			[2.44, -.01],
			[2.48, .04],
			[2.5, .09]
		]),
		jawEdge: cm([
			[2.36, -.02],
			[2.38, .02],
			[2.41, .06],
			[2.43, .1],
			[2.46, .13],
			[2.5, .1]
		]),
		upper: cm([
			[2.45, .13],
			[2.45, .15],
			[2.43, .18],
			[2.41, .18],
			[2.38, .18],
			[2.38, .16],
			[2.39, .13],
			[2.39, .11],
			[2.39, .08],
			[2.38, .06],
			[2.37, .04],
			[2.36, .01],
			[2.36, -.01],
			[2.36, -.02],
			[2.38, -0],
			[2.39, .02],
			[2.4, .04],
			[2.42, .06],
			[2.43, .08],
			[2.44, .11]
		]),
		upperPivot: [.0242, .0017],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"neonrainbow": {
		joint: [.0255, -.001],
		close: 0,
		lowerLip: cm([
			[2.58, -.07],
			[2.61, -.05],
			[2.64, -.02],
			[2.68, -.01],
			[2.71, .01],
			[2.75, 0]
		]),
		under: cm([
			[2.48, -.24],
			[2.53, -.2],
			[2.58, -.17],
			[2.63, -.13],
			[2.67, -.09],
			[2.71, -.04],
			[2.75, 0]
		]),
		jawEdge: cm([
			[2.58, -.06],
			[2.61, -.03],
			[2.64, -.01],
			[2.68, .01],
			[2.71, .02],
			[2.75, .01]
		]),
		upper: cm([
			[2.74, .06],
			[2.73, .08],
			[2.71, .09],
			[2.69, .1],
			[2.68, .07],
			[2.66, .05],
			[2.65, .04],
			[2.63, .02],
			[2.62, -0],
			[2.61, -.02],
			[2.59, -.04],
			[2.58, -.06],
			[2.59, -.06],
			[2.61, -.05],
			[2.63, -.03],
			[2.65, -.01],
			[2.67, -0],
			[2.69, .01],
			[2.71, .03],
			[2.73, .04]
		]),
		upperPivot: [.0269, .001],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"managatsuo": {
		joint: [.138, -.016],
		close: 0,
		lowerLip: cm([
			[13.8, -1.6],
			[14, -1.46],
			[14.2, -1.31],
			[14.4, -1.15],
			[14.6, -.98],
			[14.8, -.8]
		]),
		under: cm([
			[13.9, -2.1],
			[14.11, -1.89],
			[14.32, -1.68],
			[14.54, -1.46],
			[14.73, -1.24],
			[14.8, -.96],
			[14.9, -.9]
		]),
		jawEdge: cm([
			[13.8, -1.53],
			[14, -1.39],
			[14.2, -1.24],
			[14.4, -1.08],
			[14.6, -.91],
			[14.8, -.73]
		]),
		upper: cm([
			[15, -.1],
			[15, -.28],
			[14.95, -.45],
			[14.87, -.6],
			[14.81, -.77],
			[14.69, -.91],
			[14.53, -.99],
			[14.39, -1.11],
			[14.26, -1.24],
			[14.16, -1.38],
			[14.06, -1.46],
			[14, -1.31],
			[14.05, -1.15],
			[14.2, -1.05],
			[14.35, -.95],
			[14.48, -.82],
			[14.61, -.69],
			[14.74, -.56],
			[14.87, -.43],
			[14.94, -.27]
		]),
		upperPivot: [.149, .001],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"budai": {
		joint: [.177, -.009],
		close: 0,
		lowerLip: cm([
			[17.7, -.9],
			[18.14, -.7],
			[18.58, -.55],
			[19.02, -.45],
			[19.46, -.4],
			[19.9, -.4]
		]),
		under: cm([
			[17.4, -3.3],
			[17.95, -2.93],
			[18.47, -2.51],
			[18.95, -2.05],
			[19.42, -1.58],
			[19.81, -1.04],
			[19.9, -.4]
		]),
		jawEdge: cm([
			[17.7, -.8],
			[18.14, -.6],
			[18.58, -.45],
			[19.02, -.35],
			[19.46, -.3],
			[19.9, -.3]
		]),
		upper: cm([
			[18.1, -.7],
			[18.21, -.49],
			[18.38, -.32],
			[18.58, -.18],
			[18.79, -.06],
			[18.99, .06],
			[19.19, .2],
			[19.42, .27],
			[19.65, .35],
			[19.84, .32],
			[19.95, .11],
			[20, -.12],
			[19.96, -.34],
			[19.74, -.4],
			[19.5, -.4],
			[19.26, -.43],
			[19.03, -.49],
			[18.79, -.5],
			[18.56, -.55],
			[18.33, -.62]
		]),
		upperPivot: [.198, .004],
		upperClose: 0,
		upperOpen: .07,
		photoClose: 0
	},
	"akahata": {
		joint: [.11, -.024],
		close: 0,
		lowerLip: cm([
			[11, -2.4],
			[11.8, -1.8],
			[12.6, -1.33],
			[13.4, -1.01],
			[14.2, -.84],
			[15, -.8]
		]),
		under: cm([
			[10.5, -3.1],
			[11.35, -2.91],
			[12.19, -2.64],
			[13.01, -2.33],
			[13.79, -1.95],
			[14.53, -1.48],
			[15, -.8]
		]),
		jawEdge: cm([
			[11, -2.32],
			[11.8, -1.72],
			[12.6, -1.26],
			[13.4, -.94],
			[14.2, -.76],
			[15, -.73]
		]),
		upper: cm([
			[14.5, .2],
			[14.8, -.13],
			[14.62, -.52],
			[14.15, -.62],
			[13.7, -.8],
			[13.31, -1.06],
			[12.91, -1.33],
			[12.51, -1.59],
			[12.1, -1.84],
			[11.69, -2.09],
			[11.26, -2.12],
			[10.98, -1.74],
			[11.02, -1.32],
			[11.41, -1.07],
			[11.84, -.86],
			[12.26, -.62],
			[12.7, -.45],
			[13.15, -.28],
			[13.59, -.09],
			[14.04, .07]
		]),
		upperPivot: [.145, .002],
		upperClose: 0,
		upperOpen: .244,
		photoClose: 0
	},
	"kue": {
		joint: [.208, -.046],
		close: 0,
		lowerLip: cm([
			[20.8, -4.6],
			[22.48, -3.81],
			[24.16, -2.92],
			[25.84, -1.94],
			[27.52, -.87],
			[29.2, .3]
		]),
		under: cm([
			[20.3, -6.1],
			[22.6, -5.4],
			[24.86, -4.55],
			[27, -3.45],
			[28.92, -2.06],
			[29.21, .27],
			[30, -.6]
		]),
		jawEdge: cm([
			[20.8, -4.45],
			[22.48, -3.66],
			[24.16, -2.77],
			[25.84, -1.79],
			[27.52, -.72],
			[29.2, .45]
		]),
		upper: cm([
			[29.2, .3],
			[28.67, 1.18],
			[27.75, 1.09],
			[26.72, .86],
			[25.7, .58],
			[24.7, .19],
			[23.72, -.22],
			[22.74, -.64],
			[21.84, -1.21],
			[21.03, -1.89],
			[20.65, -2.81],
			[21.15, -3.74],
			[22.02, -4.24],
			[22.97, -3.76],
			[23.86, -3.18],
			[24.7, -2.53],
			[25.59, -1.94],
			[26.51, -1.4],
			[27.36, -.77],
			[28.25, -.18]
		]),
		upperPivot: [.283, .014],
		upperClose: 0,
		upperOpen: .244,
		photoClose: 0
	},
	"aigo": {
		joint: [.139, -.006],
		close: 0,
		lowerLip: cm([
			[13.9, -.6],
			[14.1, -.45],
			[14.3, -.35],
			[14.5, -.29],
			[14.7, -.27],
			[14.9, -.3]
		]),
		under: cm([
			[13.6, -1.5],
			[13.85, -1.33],
			[14.08, -1.12],
			[14.36, -1.01],
			[14.58, -.82],
			[14.76, -.57],
			[14.9, -.3]
		]),
		jawEdge: cm([
			[13.9, -.53],
			[14.1, -.38],
			[14.3, -.28],
			[14.5, -.22],
			[14.7, -.2],
			[14.9, -.22]
		]),
		upper: cm([
			[15, -.1],
			[15, .1],
			[14.93, .27],
			[14.78, .42],
			[14.61, .5],
			[14.42, .47],
			[14.23, .41],
			[14.03, .34],
			[13.84, .27],
			[13.68, .16],
			[13.59, -.01],
			[13.54, -.17],
			[13.64, -.34],
			[13.78, -.48],
			[13.96, -.58],
			[14.11, -.49],
			[14.26, -.34],
			[14.43, -.24],
			[14.62, -.2],
			[14.82, -.19]
		]),
		upperPivot: [.147, .005],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"shiroguchi": {
		joint: [.144, -.021],
		close: 0,
		lowerLip: cm([
			[14.4, -2.1],
			[15, -1.78],
			[15.6, -1.49],
			[16.2, -1.23],
			[16.8, -1],
			[17.4, -.8]
		]),
		under: cm([
			[14.1, -3],
			[14.76, -2.78],
			[15.42, -2.54],
			[16.04, -2.24],
			[16.62, -1.87],
			[17.17, -1.43],
			[17.4, -.8]
		]),
		jawEdge: cm([
			[14.4, -2.01],
			[15, -1.69],
			[15.6, -1.4],
			[16.2, -1.14],
			[16.8, -.91],
			[17.4, -.71]
		]),
		upper: cm([
			[17.4, -.8],
			[17.5, -.48],
			[17.36, -.22],
			[17.05, -.41],
			[16.73, -.57],
			[16.39, -.7],
			[16.05, -.84],
			[15.71, -.97],
			[15.38, -1.11],
			[15.05, -1.27],
			[14.73, -1.44],
			[14.53, -1.68],
			[14.73, -1.9],
			[15.06, -1.77],
			[15.38, -1.59],
			[15.69, -1.41],
			[16.03, -1.29],
			[16.38, -1.17],
			[16.72, -1.03],
			[17.06, -.93]
		]),
		upperPivot: [.174, -.002],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"matoudai": {
		joint: [.129, -.03],
		close: 0,
		lowerLip: cm([
			[12.9, -3],
			[13.82, -2.25],
			[14.74, -1.6],
			[15.66, -1.04],
			[16.58, -.57],
			[17.5, -.2]
		]),
		under: cm([
			[12.8, -4.5],
			[13.57, -3.73],
			[14.44, -3.1],
			[15.33, -2.49],
			[16.13, -1.77],
			[16.94, -1.05],
			[17.5, -.2]
		]),
		jawEdge: cm([
			[12.9, -2.91],
			[13.82, -2.16],
			[14.74, -1.51],
			[15.66, -.95],
			[16.58, -.48],
			[17.5, -.11]
		]),
		upper: cm([
			[17.1, .3],
			[16.81, .79],
			[16.24, 1],
			[15.63, .96],
			[15.19, .58],
			[14.85, .07],
			[14.53, -.45],
			[14.1, -.9],
			[13.67, -1.33],
			[13.23, -1.77],
			[12.84, -2.24],
			[12.99, -2.79],
			[13.52, -3],
			[14.04, -2.68],
			[14.5, -2.28],
			[14.9, -1.81],
			[15.28, -1.33],
			[15.69, -.87],
			[16.1, -.41],
			[16.59, -.04]
		]),
		upperPivot: [.169, .007],
		upperClose: 0,
		upperOpen: .349,
		photoClose: 0
	},
	"akanehanagoi": {
		joint: [.039, -.0055],
		close: 0,
		lowerLip: cm([
			[3.99, -.46],
			[4.09, -.38],
			[4.18, -.29],
			[4.3, -.23],
			[4.4, -.16],
			[4.5, -.18]
		]),
		under: cm([
			[3.83, -.68],
			[3.96, -.63],
			[4.09, -.56],
			[4.2, -.48],
			[4.32, -.39],
			[4.42, -.3],
			[4.5, -.18]
		]),
		jawEdge: cm([
			[3.99, -.44],
			[4.09, -.36],
			[4.18, -.27],
			[4.3, -.21],
			[4.4, -.14],
			[4.5, -.16]
		]),
		upper: cm([
			[4.45, -.13],
			[4.47, -.06],
			[4.42, -0],
			[4.37, -.05],
			[4.32, -.11],
			[4.27, -.17],
			[4.21, -.21],
			[4.15, -.26],
			[4.08, -.3],
			[4.02, -.34],
			[3.96, -.39],
			[3.93, -.46],
			[3.96, -.49],
			[4.02, -.44],
			[4.08, -.39],
			[4.13, -.34],
			[4.19, -.29],
			[4.26, -.26],
			[4.32, -.22],
			[4.38, -.17]
		]),
		upperPivot: [.0442, 0],
		upperClose: 0,
		upperOpen: .218,
		photoClose: 0
	},
	"honsomewake": {
		joint: [.0429, -.003],
		close: 0,
		lowerLip: cm([
			[4.37, -.21],
			[4.5, -.18],
			[4.62, -.15],
			[4.75, -.12],
			[4.88, -.08],
			[5, -.1]
		]),
		under: cm([
			[4.13, -.49],
			[4.28, -.44],
			[4.43, -.37],
			[4.58, -.33],
			[4.73, -.27],
			[4.88, -.2],
			[5, -.1]
		]),
		jawEdge: cm([
			[4.37, -.18],
			[4.5, -.16],
			[4.62, -.12],
			[4.75, -.09],
			[4.88, -.06],
			[5, -.08]
		]),
		upper: cm([
			[5.01, -.02],
			[4.97, .04],
			[4.91, .09],
			[4.85, .05],
			[4.78, .01],
			[4.71, -.02],
			[4.64, -.05],
			[4.57, -.07],
			[4.5, -.1],
			[4.43, -.13],
			[4.37, -.17],
			[4.37, -.21],
			[4.45, -.19],
			[4.52, -.18],
			[4.59, -.16],
			[4.67, -.14],
			[4.74, -.12],
			[4.81, -.1],
			[4.88, -.08],
			[4.96, -.06]
		]),
		upperPivot: [.0491, 9e-4],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"somewake": {
		joint: [.0545, -.0065],
		close: 0,
		lowerLip: cm([
			[5.6, -.55],
			[5.67, -.5],
			[5.72, -.45],
			[5.79, -.4],
			[5.85, -.35],
			[5.93, -.33]
		]),
		under: cm([
			[5.38, -1.11],
			[5.5, -.98],
			[5.62, -.84],
			[5.75, -.72],
			[5.88, -.59],
			[5.92, -.42],
			[5.99, -.39]
		]),
		jawEdge: cm([
			[5.6, -.52],
			[5.67, -.47],
			[5.72, -.42],
			[5.79, -.37],
			[5.85, -.32],
			[5.93, -.3]
		]),
		upper: cm([
			[5.84, -.04],
			[5.8, -.09],
			[5.76, -.14],
			[5.71, -.19],
			[5.67, -.24],
			[5.63, -.3],
			[5.61, -.36],
			[5.59, -.43],
			[5.58, -.49],
			[5.61, -.55],
			[5.66, -.51],
			[5.71, -.46],
			[5.76, -.42],
			[5.81, -.38],
			[5.87, -.35],
			[5.93, -.31],
			[5.97, -.26],
			[5.96, -.2],
			[5.92, -.15],
			[5.88, -.09]
		]),
		upperPivot: [.0584, -4e-4],
		upperClose: 0,
		upperOpen: .201,
		photoClose: 0
	},
	"napoleon": {
		joint: [.291, -.08],
		close: 0,
		lowerLip: cm([
			[29.9, -7.4],
			[30.96, -6.07],
			[32.26, -4.97],
			[33.79, -4.24],
			[35.38, -3.64],
			[37, -3.1]
		]),
		under: cm([
			[28.1, -11.5],
			[30.74, -10.47],
			[33.24, -9.1],
			[35.56, -7.47],
			[36.55, -4.89],
			[37.04, -4.1],
			[37.5, -3.9]
		]),
		jawEdge: cm([
			[29.9, -7.21],
			[30.96, -5.88],
			[32.26, -4.78],
			[33.79, -4.05],
			[35.38, -3.45],
			[37, -2.91]
		]),
		upper: cm([
			[37, -3.1],
			[37.14, -2.08],
			[36.72, -1.04],
			[36.02, -.17],
			[35.04, -.18],
			[34.23, -.97],
			[33.33, -1.65],
			[32.43, -2.33],
			[31.57, -3.07],
			[30.78, -3.87],
			[30.1, -4.77],
			[29.64, -5.78],
			[29.79, -6.88],
			[30.25, -6.91],
			[30.98, -6.05],
			[31.82, -5.3],
			[32.78, -4.71],
			[33.8, -4.23],
			[34.85, -3.82],
			[35.93, -3.46]
		]),
		upperPivot: [.357, .001],
		upperClose: 0,
		upperOpen: .201,
		photoClose: 0
	},
	"hatatate": {
		joint: [.031, -.002],
		close: 0,
		lowerLip: cm([
			[3.15, -.15],
			[3.23, -.11],
			[3.29, -.05],
			[3.35, .02],
			[3.41, .07],
			[3.49, .1]
		]),
		under: cm([
			[2.96, -.31],
			[3.07, -.28],
			[3.18, -.23],
			[3.29, -.17],
			[3.37, -.09],
			[3.45, -0],
			[3.49, .1]
		]),
		jawEdge: cm([
			[3.15, -.13],
			[3.23, -.09],
			[3.29, -.03],
			[3.35, .03],
			[3.41, .09],
			[3.49, .12]
		]),
		upper: cm([
			[3.48, .14],
			[3.45, .18],
			[3.42, .22],
			[3.38, .2],
			[3.34, .16],
			[3.31, .12],
			[3.28, .08],
			[3.25, .04],
			[3.22, -0],
			[3.19, -.04],
			[3.16, -.09],
			[3.15, -.14],
			[3.18, -.13],
			[3.23, -.11],
			[3.27, -.07],
			[3.3, -.04],
			[3.33, 0],
			[3.37, .04],
			[3.41, .07],
			[3.45, .1]
		]),
		upperPivot: [.0341, .0022],
		upperClose: 0,
		upperOpen: .07,
		photoClose: 0
	},
	"rurisuzume": {
		joint: [.0305, -.0035],
		close: 0,
		lowerLip: cm([
			[3.22, -.27],
			[3.26, -.23],
			[3.31, -.19],
			[3.35, -.15],
			[3.41, -.12],
			[3.46, -.09]
		]),
		under: cm([
			[3.01, -.57],
			[3.12, -.49],
			[3.22, -.4],
			[3.32, -.31],
			[3.42, -.21],
			[3.46, -.09],
			[3.5, -.12]
		]),
		jawEdge: cm([
			[3.22, -.25],
			[3.26, -.21],
			[3.31, -.17],
			[3.35, -.13],
			[3.41, -.1],
			[3.46, -.07]
		]),
		upper: cm([
			[3.45, .04],
			[3.41, 0],
			[3.37, -.03],
			[3.33, -.05],
			[3.29, -.08],
			[3.25, -.12],
			[3.21, -.15],
			[3.17, -.18],
			[3.14, -.21],
			[3.16, -.26],
			[3.19, -.3],
			[3.22, -.27],
			[3.26, -.23],
			[3.3, -.2],
			[3.33, -.17],
			[3.37, -.14],
			[3.42, -.11],
			[3.46, -.09],
			[3.49, -.05],
			[3.48, 0]
		]),
		upperPivot: [.0345, 4e-4],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"nanyouhagi": {
		joint: [.115, -.009],
		close: 0,
		lowerLip: cm([
			[11.9, -.7],
			[12.02, -.7],
			[12.12, -.68],
			[12.21, -.61],
			[12.29, -.69],
			[12.4, -.7]
		]),
		under: cm([
			[11.3, -2],
			[11.51, -1.79],
			[11.71, -1.59],
			[11.92, -1.38],
			[12.13, -1.17],
			[12.33, -.97],
			[12.4, -.7]
		]),
		jawEdge: cm([
			[11.9, -.64],
			[12.02, -.64],
			[12.12, -.61],
			[12.21, -.54],
			[12.29, -.63],
			[12.4, -.64]
		]),
		upper: cm([
			[12.3, 0],
			[12.22, -.08],
			[12.13, -.13],
			[12.03, -.18],
			[11.97, -.26],
			[11.92, -.36],
			[11.85, -.45],
			[11.8, -.53],
			[11.83, -.63],
			[11.91, -.7],
			[12.01, -.69],
			[12.09, -.61],
			[12.19, -.6],
			[12.3, -.6],
			[12.38, -.52],
			[12.46, -.44],
			[12.5, -.35],
			[12.5, -.24],
			[12.45, -.15],
			[12.38, -.08]
		]),
		upperPivot: [.123, -.001],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"utsubo": {
		joint: [.27, -.016],
		close: 0,
		lowerLip: cm([
			[29.5, -.9],
			[30.57, -.67],
			[31.65, -.55],
			[32.74, -.44],
			[33.82, -.32],
			[34.9, -.4]
		]),
		under: cm([
			[26.5, -2.8],
			[27.99, -2.71],
			[29.46, -2.44],
			[30.93, -2.17],
			[32.38, -1.81],
			[33.8, -1.34],
			[34.9, -.4]
		]),
		jawEdge: cm([
			[29.5, -.73],
			[30.57, -.5],
			[31.65, -.37],
			[32.74, -.26],
			[33.82, -.14],
			[34.9, -.23]
		]),
		upper: cm([
			[34.7, .1],
			[34.37, .48],
			[33.83, .41],
			[33.27, .33],
			[32.73, .22],
			[32.19, .09],
			[31.63, .02],
			[31.09, -.12],
			[30.57, -.31],
			[30.07, -.56],
			[29.59, -.84],
			[29.94, -.79],
			[30.48, -.68],
			[31.04, -.62],
			[31.59, -.56],
			[32.14, -.49],
			[32.69, -.38],
			[33.24, -.28],
			[33.8, -.22],
			[34.35, -.13]
		]),
		upperPivot: [.3258, -.0015],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"tsubameuo": {
		joint: [.18, -.038],
		close: 0,
		lowerLip: cm([
			[18, -3.8],
			[18.38, -3.33],
			[18.76, -2.99],
			[19.14, -2.79],
			[19.52, -2.73],
			[19.9, -2.8]
		]),
		under: cm([
			[17.9, -5.7],
			[18.27, -5.23],
			[18.66, -4.79],
			[19.03, -4.32],
			[19.39, -3.85],
			[19.75, -3.37],
			[19.9, -2.8]
		]),
		jawEdge: cm([
			[18, -3.75],
			[18.31, -3.37],
			[18.64, -3.01],
			[19.02, -2.7],
			[19.44, -2.45],
			[19.9, -2.29]
		]),
		upper: cm([
			[19.5, -1.1],
			[19.72, -1.35],
			[19.81, -1.66],
			[19.89, -1.99],
			[19.88, -2.3],
			[19.56, -2.4],
			[19.27, -2.54],
			[18.99, -2.72],
			[18.73, -2.93],
			[18.5, -3.16],
			[18.27, -3.41],
			[18.02, -3.36],
			[17.92, -3.05],
			[17.94, -2.72],
			[18.04, -2.41],
			[18.27, -2.18],
			[18.53, -1.98],
			[18.79, -1.77],
			[19.05, -1.56],
			[19.31, -1.36]
		]),
		upperPivot: [.195, -.011],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"harisenbon": {
		joint: [.115, -.005],
		close: 0,
		lowerLip: cm([
			[11.8, -.3],
			[11.93, -.3],
			[12.06, -.3],
			[12.18, -.3],
			[12.31, -.29],
			[12.4, -.2]
		]),
		under: cm([
			[11.2, -1.9],
			[11.42, -1.61],
			[11.66, -1.34],
			[11.93, -1.11],
			[12.19, -.87],
			[12.37, -.56],
			[12.4, -.2]
		]),
		jawEdge: cm([
			[11.8, -.24],
			[11.93, -.24],
			[12.06, -.24],
			[12.18, -.24],
			[12.31, -.23],
			[12.4, -.14]
		]),
		upper: cm([
			[11.8, -.3],
			[11.8, -.19],
			[11.81, -.09],
			[11.85, .01],
			[11.9, .1],
			[11.98, .18],
			[12.07, .23],
			[12.16, .28],
			[12.26, .27],
			[12.35, .22],
			[12.44, .16],
			[12.5, .08],
			[12.5, -.03],
			[12.48, -.12],
			[12.4, -.2],
			[12.32, -.28],
			[12.23, -.3],
			[12.12, -.3],
			[12.01, -.3],
			[11.91, -.3]
		]),
		upperPivot: [.1217, -5e-4],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"fueyakko": {
		joint: [.04, -.009],
		close: 0,
		lowerLip: cm([
			[4.65, -.85],
			[5.48, -.56],
			[6.35, -.45],
			[7.24, -.41],
			[8.12, -.42],
			[9, -.45]
		]),
		under: cm([
			[3.9, -1.8],
			[4.7, -1.39],
			[5.48, -.95],
			[6.33, -.68],
			[7.22, -.57],
			[8.12, -.55],
			[9, -.45]
		]),
		jawEdge: cm([
			[4.65, -.8],
			[5.48, -.52],
			[6.35, -.4],
			[7.24, -.37],
			[8.12, -.38],
			[9, -.41]
		]),
		upper: cm([
			[9, -.45],
			[8.62, -.29],
			[8.16, -.27],
			[7.71, -.25],
			[7.26, -.23],
			[6.8, -.21],
			[6.35, -.19],
			[5.9, -.2],
			[5.45, -.27],
			[5.03, -.43],
			[4.72, -.74],
			[4.96, -.73],
			[5.38, -.58],
			[5.83, -.49],
			[6.28, -.45],
			[6.73, -.43],
			[7.19, -.41],
			[7.64, -.41],
			[8.09, -.42],
			[8.55, -.44]
		]),
		upperPivot: [.0886, -.0031],
		upperClose: 0,
		upperOpen: .035,
		photoClose: 0
	},
	"gar": {
		joint: [.2103, -6e-4],
		close: 0,
		lowerLip: cm([
			[21.03, -.06],
			[21.29, -.03],
			[21.54, -.02],
			[21.8, -.02],
			[22.05, -.02],
			[22.31, -.02],
			[22.56, -.03],
			[22.82, -.04],
			[23.07, -.05],
			[23.33, -.06],
			[23.58, -.07],
			[23.84, -.08],
			[24.09, -.09],
			[24.35, -.09],
			[24.6, -.09],
			[24.86, -.08],
			[25.11, -.07],
			[25.37, -.05],
			[25.62, -.02],
			[25.87, .02],
			[26.12, .06],
			[26.37, .02],
			[26.55, -.16],
			[26.71, -.36]
		]),
		under: cm([
			[21.03, -1.32],
			[21.99, -1.2],
			[22.95, -1.09],
			[23.9, -.99],
			[24.86, -.92],
			[25.81, -.76],
			[26.7, -.4]
		]),
		jawEdge: cm([
			[21.03, .08],
			[21.29, .11],
			[21.54, .12],
			[21.8, .12],
			[22.05, .12],
			[22.31, .11],
			[22.56, .11],
			[22.82, .1],
			[23.07, .09],
			[23.33, .08],
			[23.58, .07],
			[23.84, .06],
			[24.09, .05],
			[24.35, .05],
			[24.6, .05],
			[24.86, .06],
			[25.11, .07],
			[25.37, .09],
			[25.62, .12],
			[25.87, .16],
			[26.12, .2],
			[26.37, .15],
			[26.55, -.02],
			[26.71, -.22]
		]),
		upper: cm([
			[21.03, -.06],
			[21.71, -.02],
			[22.4, -.03],
			[23.08, -.05],
			[23.77, -.08],
			[24.45, -.09],
			[25.14, -.07],
			[25.82, .01],
			[26.46, -.07],
			[27.01, -.31],
			[27.49, .12],
			[27.11, .5],
			[26.43, .42],
			[25.75, .33],
			[25.07, .27],
			[24.39, .22],
			[23.7, .2],
			[23.02, .2],
			[22.33, .22],
			[21.65, .21]
		]),
		upperPivot: [.27, .008],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"kakurekumanomi": {
		joint: [.035, -.005],
		close: 0,
		lowerLip: cm([
			[3.5, -.5],
			[3.6, -.38],
			[3.7, -.27],
			[3.8, -.2],
			[3.9, -.14],
			[4, -.1]
		]),
		under: cm([
			[3.4, -.7],
			[3.54, -.63],
			[3.68, -.59],
			[3.79, -.5],
			[3.87, -.36],
			[3.96, -.24],
			[4, -.1]
		]),
		jawEdge: cm([
			[3.5, -.49],
			[3.58, -.4],
			[3.67, -.3],
			[3.76, -.22],
			[3.86, -.13],
			[3.95, -.05]
		]),
		upper: cm([
			[3.6, -.37],
			[3.64, -.32],
			[3.69, -.28],
			[3.74, -.23],
			[3.79, -.19],
			[3.84, -.15],
			[3.89, -.1],
			[3.94, -.06],
			[3.99, -.01],
			[4, .05],
			[3.97, .1],
			[3.9, .1],
			[3.86, .06],
			[3.81, .01],
			[3.76, -.04],
			[3.72, -.08],
			[3.67, -.13],
			[3.62, -.18],
			[3.6, -.24],
			[3.6, -.31]
		]),
		upperPivot: [.039, .001],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"tatejima": {
		joint: [.139, -.017],
		close: 0,
		lowerLip: cm([
			[14.2, -1.4],
			[14.32, -1.27],
			[14.4, -1.11],
			[14.52, -.98],
			[14.64, -.86],
			[14.8, -.8]
		]),
		under: cm([
			[13.3, -3],
			[13.76, -2.64],
			[14.17, -2.23],
			[14.56, -1.81],
			[14.8, -1.31],
			[14.83, -.86],
			[15, -1]
		]),
		jawEdge: cm([
			[14.2, -1.32],
			[14.32, -1.19],
			[14.4, -1.03],
			[14.52, -.91],
			[14.64, -.78],
			[14.8, -.73]
		]),
		upper: cm([
			[14.8, -.8],
			[14.87, -.66],
			[14.86, -.52],
			[14.79, -.37],
			[14.72, -.23],
			[14.59, -.14],
			[14.47, -.15],
			[14.4, -.3],
			[14.35, -.45],
			[14.3, -.6],
			[14.25, -.75],
			[14.2, -.9],
			[14.15, -1.05],
			[14.1, -1.2],
			[14.17, -1.34],
			[14.27, -1.33],
			[14.35, -1.2],
			[14.43, -1.07],
			[14.55, -.95],
			[14.66, -.84]
		]),
		upperPivot: [.145, -.001],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"kiirohagi": {
		joint: [.082, -.012],
		close: 0,
		lowerLip: cm([
			[8.2, -1.2],
			[8.34, -1.09],
			[8.48, -1.02],
			[8.62, -1],
			[8.76, -1.03],
			[8.9, -1.1]
		]),
		under: cm([
			[7.7, -1.6],
			[7.92, -1.53],
			[8.14, -1.45],
			[8.36, -1.4],
			[8.59, -1.38],
			[8.8, -1.29],
			[8.9, -1.1]
		]),
		jawEdge: cm([
			[8.2, -1.16],
			[8.34, -1.04],
			[8.48, -.98],
			[8.62, -.96],
			[8.76, -.98],
			[8.9, -1.06]
		]),
		upper: cm([
			[8.2, -1.2],
			[8.3, -1.12],
			[8.4, -1.05],
			[8.52, -1.01],
			[8.64, -1],
			[8.76, -1.03],
			[8.87, -1.08],
			[8.96, -1.04],
			[9, -.93],
			[8.95, -.81],
			[8.89, -.7],
			[8.81, -.61],
			[8.72, -.53],
			[8.6, -.5],
			[8.51, -.59],
			[8.43, -.67],
			[8.34, -.76],
			[8.25, -.85],
			[8.2, -.95],
			[8.2, -1.08]
		]),
		upperPivot: [.086, -.005],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"miyuki": {
		joint: [.0167, 5e-4],
		close: 0,
		lowerLip: cm([
			[1.67, .05],
			[1.67, .05],
			[1.67, .05],
			[1.68, .05],
			[1.68, .05],
			[1.68, .06],
			[1.69, .06],
			[1.69, .06],
			[1.69, .06],
			[1.7, .06],
			[1.7, .06],
			[1.7, .06],
			[1.71, .06],
			[1.71, .06],
			[1.72, .06],
			[1.72, .06],
			[1.72, .06],
			[1.73, .06],
			[1.73, .06],
			[1.74, .06],
			[1.74, .06],
			[1.74, .06],
			[1.75, .06],
			[1.75, .06]
		]),
		under: cm([
			[1.67, -.06],
			[1.68, -.04],
			[1.7, -.02],
			[1.71, -0],
			[1.73, .02],
			[1.74, .04],
			[1.75, .06]
		]),
		jawEdge: cm([
			[1.67, .06],
			[1.67, .06],
			[1.67, .06],
			[1.68, .06],
			[1.68, .06],
			[1.68, .06],
			[1.69, .07],
			[1.69, .07],
			[1.69, .07],
			[1.7, .07],
			[1.7, .07],
			[1.7, .07],
			[1.71, .07],
			[1.71, .07],
			[1.72, .07],
			[1.72, .07],
			[1.72, .07],
			[1.73, .07],
			[1.73, .07],
			[1.74, .07],
			[1.74, .07],
			[1.74, .07],
			[1.75, .07],
			[1.75, .07]
		]),
		upper: cm([
			[1.72, .1],
			[1.72, .11],
			[1.71, .12],
			[1.7, .12],
			[1.69, .13],
			[1.68, .13],
			[1.67, .12],
			[1.67, .11],
			[1.67, .1],
			[1.67, .09],
			[1.67, .08],
			[1.67, .07],
			[1.67, .06],
			[1.67, .05],
			[1.67, .06],
			[1.68, .07],
			[1.69, .08],
			[1.7, .08],
			[1.71, .09],
			[1.72, .09]
		]),
		upperPivot: [.0168, .0013],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"ranchu": {
		joint: [.054, -.007],
		close: 0,
		lowerLip: cm([
			[5.6, -.6],
			[5.67, -.53],
			[5.7, -.43],
			[5.75, -.35],
			[5.83, -.27],
			[5.9, -.2]
		]),
		under: cm([
			[5.3, -1.2],
			[5.46, -1.04],
			[5.62, -.88],
			[5.79, -.71],
			[5.89, -.51],
			[5.9, -.29],
			[6, -.3]
		]),
		jawEdge: cm([
			[5.6, -.57],
			[5.67, -.5],
			[5.7, -.4],
			[5.75, -.32],
			[5.83, -.24],
			[5.9, -.17]
		]),
		upper: cm([
			[5.6, -.6],
			[5.68, -.52],
			[5.7, -.42],
			[5.76, -.34],
			[5.84, -.26],
			[5.92, -.18],
			[5.99, -.11],
			[6, 0],
			[5.95, .1],
			[5.9, .2],
			[5.82, .28],
			[5.72, .3],
			[5.7, .21],
			[5.74, .11],
			[5.79, .02],
			[5.8, -.09],
			[5.75, -.19],
			[5.71, -.29],
			[5.67, -.39],
			[5.63, -.5]
		]),
		upperPivot: [.058, .003],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"ryukin": {
		joint: [.067, -.01],
		close: 0,
		lowerLip: cm([
			[6.9, -.9],
			[7.01, -.79],
			[7.13, -.67],
			[7.24, -.56],
			[7.38, -.5],
			[7.5, -.4]
		]),
		under: cm([
			[6.5, -1.5],
			[6.69, -1.31],
			[6.92, -1.19],
			[7.13, -1.05],
			[7.28, -.83],
			[7.46, -.64],
			[7.5, -.4]
		]),
		jawEdge: cm([
			[6.9, -.86],
			[7.01, -.75],
			[7.13, -.63],
			[7.24, -.52],
			[7.38, -.46],
			[7.5, -.36]
		]),
		upper: cm([
			[7.5, -.4],
			[7.47, -.27],
			[7.4, -.15],
			[7.33, -.03],
			[7.23, .07],
			[7.13, .17],
			[7.1, .09],
			[7.15, 0],
			[7.24, -.09],
			[7.29, -.22],
			[7.23, -.35],
			[7.14, -.46],
			[7.06, -.58],
			[6.99, -.71],
			[6.93, -.84],
			[6.96, -.84],
			[7.06, -.74],
			[7.16, -.64],
			[7.27, -.53],
			[7.4, -.5]
		]),
		upperPivot: [.072, .001],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"nishikigoi": {
		joint: [.221, -.036],
		close: 0,
		lowerLip: cm([
			[22.5, -3.4],
			[22.96, -3.25],
			[23.4, -3.05],
			[23.83, -2.83],
			[24.27, -2.62],
			[24.7, -2.4]
		]),
		under: cm([
			[21.5, -4.2],
			[22.12, -4.02],
			[22.74, -3.85],
			[23.32, -3.59],
			[23.9, -3.3],
			[24.43, -2.95],
			[24.7, -2.4]
		]),
		jawEdge: cm([
			[22.5, -3.27],
			[22.96, -3.12],
			[23.4, -2.92],
			[23.83, -2.71],
			[24.27, -2.49],
			[24.7, -2.27]
		]),
		upper: cm([
			[24.7, -2.4],
			[24.94, -2.13],
			[25, -1.78],
			[24.88, -1.44],
			[24.75, -1.1],
			[24.52, -1.18],
			[24.29, -1.46],
			[24.11, -1.77],
			[23.91, -2.06],
			[23.62, -2.28],
			[23.36, -2.54],
			[23.1, -2.8],
			[22.85, -3.05],
			[22.59, -3.31],
			[22.72, -3.33],
			[23.07, -3.21],
			[23.4, -3.05],
			[23.72, -2.89],
			[24.05, -2.73],
			[24.37, -2.56]
		]),
		upperPivot: [.247, -.01],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"dojou": {
		joint: [.0532, -6e-4],
		close: 0,
		lowerLip: cm([
			[5.32, -.06],
			[5.33, -.06],
			[5.33, -.05],
			[5.34, -.05],
			[5.34, -.05],
			[5.35, -.05],
			[5.36, -.05],
			[5.36, -.05],
			[5.37, -.05],
			[5.37, -.05],
			[5.38, -.05],
			[5.39, -.05],
			[5.39, -.05],
			[5.4, -.05],
			[5.41, -.05],
			[5.41, -.05],
			[5.42, -.05],
			[5.42, -.05],
			[5.43, -.05],
			[5.44, -.06],
			[5.44, -.06],
			[5.45, -.06],
			[5.45, -.06],
			[5.46, -.06]
		]),
		under: cm([
			[5.32, -.25],
			[5.35, -.23],
			[5.39, -.2],
			[5.41, -.17],
			[5.44, -.14],
			[5.45, -.1],
			[5.46, -.06]
		]),
		jawEdge: cm([
			[5.32, -.03],
			[5.33, -.03],
			[5.33, -.02],
			[5.34, -.02],
			[5.34, -.02],
			[5.35, -.02],
			[5.36, -.02],
			[5.36, -.02],
			[5.37, -.02],
			[5.37, -.02],
			[5.38, -.02],
			[5.39, -.02],
			[5.39, -.02],
			[5.4, -.02],
			[5.41, -.02],
			[5.41, -.02],
			[5.42, -.02],
			[5.42, -.02],
			[5.43, -.02],
			[5.44, -.03],
			[5.44, -.03],
			[5.45, -.03],
			[5.45, -.03],
			[5.46, -.03]
		]),
		upper: cm([
			[5.46, -.06],
			[5.47, -.03],
			[5.47, -0],
			[5.48, .03],
			[5.47, .06],
			[5.45, .08],
			[5.43, .11],
			[5.42, .13],
			[5.39, .12],
			[5.37, .1],
			[5.35, .08],
			[5.33, .07],
			[5.32, .04],
			[5.32, .01],
			[5.32, -.02],
			[5.33, -.03],
			[5.36, -.02],
			[5.39, -.02],
			[5.42, -.02],
			[5.44, -.04]
		]),
		upperPivot: [.054, .0014],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"comet": {
		joint: [.083, -.007],
		close: 0,
		lowerLip: cm([
			[8.3, -.7],
			[8.42, -.61],
			[8.54, -.52],
			[8.66, -.42],
			[8.78, -.31],
			[8.9, -.2]
		]),
		under: cm([
			[8.2, -1],
			[8.34, -.88],
			[8.5, -.79],
			[8.64, -.68],
			[8.8, -.59],
			[8.92, -.46],
			[9, -.3]
		]),
		jawEdge: cm([
			[8.3, -.65],
			[8.42, -.57],
			[8.54, -.47],
			[8.66, -.37],
			[8.78, -.27],
			[8.9, -.16]
		]),
		upper: cm([
			[8.4, -.62],
			[8.47, -.57],
			[8.54, -.51],
			[8.62, -.45],
			[8.69, -.39],
			[8.75, -.33],
			[8.82, -.27],
			[8.89, -.21],
			[8.96, -.14],
			[9, -.07],
			[8.96, 0],
			[8.87, -.03],
			[8.81, -.1],
			[8.79, -.19],
			[8.74, -.26],
			[8.67, -.33],
			[8.6, -.39],
			[8.52, -.41],
			[8.44, -.46],
			[8.4, -.53]
		]),
		upperPivot: [.089, .001],
		upperClose: 0,
		upperOpen: .279,
		photoClose: 0
	},
	"garra": {
		joint: [.0394, -.0041],
		close: 0,
		lowerLip: cm([
			[3.94, -.41],
			[4.04, -.37],
			[4.15, -.34],
			[4.25, -.31],
			[4.36, -.29],
			[4.46, -.27]
		]),
		under: cm([
			[3.85, -.52],
			[3.97, -.51],
			[4.08, -.49],
			[4.19, -.47],
			[4.3, -.43],
			[4.4, -.37],
			[4.46, -.27]
		]),
		jawEdge: cm([
			[3.94, -.39],
			[4.04, -.35],
			[4.15, -.31],
			[4.25, -.29],
			[4.36, -.26],
			[4.46, -.25]
		]),
		upper: cm([
			[4.49, -.1],
			[4.44, -.07],
			[4.38, -.09],
			[4.33, -.12],
			[4.28, -.15],
			[4.23, -.18],
			[4.17, -.21],
			[4.12, -.24],
			[4.08, -.28],
			[4.03, -.33],
			[4.05, -.36],
			[4.11, -.34],
			[4.17, -.33],
			[4.23, -.32],
			[4.29, -.3],
			[4.35, -.3],
			[4.41, -.29],
			[4.46, -.27],
			[4.49, -.22],
			[4.5, -.16]
		]),
		upperPivot: [.0443, -9e-4],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"donko": {
		joint: [.061, -.009],
		close: 0,
		lowerLip: cm([
			[6.1, -.9],
			[6.48, -.62],
			[6.86, -.39],
			[7.24, -.21],
			[7.62, -.08],
			[8, 0]
		]),
		under: cm([
			[5.9, -1.2],
			[6.32, -1.19],
			[6.72, -1.04],
			[7.1, -.85],
			[7.48, -.65],
			[7.79, -.37],
			[8, 0]
		]),
		jawEdge: cm([
			[6.1, -.86],
			[6.48, -.58],
			[6.86, -.35],
			[7.24, -.17],
			[7.62, -.04],
			[8, .04]
		]),
		upper: cm([
			[7.6, .5],
			[7.43, .36],
			[7.23, .26],
			[7.04, .14],
			[6.88, -.01],
			[6.7, -.14],
			[6.5, -.25],
			[6.32, -.38],
			[6.2, -.55],
			[6.2, -.77],
			[6.36, -.69],
			[6.55, -.58],
			[6.77, -.51],
			[6.96, -.4],
			[7.14, -.27],
			[7.33, -.15],
			[7.5, -0],
			[7.66, .16],
			[7.82, .3],
			[7.8, .4]
		]),
		upperPivot: [.076, .005],
		upperClose: 0,
		upperOpen: .105,
		photoClose: 0
	},
	"wakasagi": {
		joint: [.0479, -.0027],
		close: 0,
		lowerLip: cm([
			[4.79, -.27],
			[4.93, -.2],
			[5.06, -.13],
			[5.2, -.04],
			[5.33, .04],
			[5.47, .14]
		]),
		under: cm([
			[4.69, -.44],
			[4.86, -.37],
			[5.04, -.3],
			[5.19, -.2],
			[5.35, -.1],
			[5.46, .04],
			[5.5, .06]
		]),
		jawEdge: cm([
			[4.79, -.24],
			[4.93, -.17],
			[5.06, -.1],
			[5.2, -.02],
			[5.33, .07],
			[5.47, .17]
		]),
		upper: cm([
			[5.44, .18],
			[5.4, .24],
			[5.35, .2],
			[5.32, .13],
			[5.27, .07],
			[5.21, .02],
			[5.14, -.02],
			[5.07, -.05],
			[5, -.09],
			[4.93, -.14],
			[4.87, -.18],
			[4.86, -.22],
			[4.94, -.19],
			[5.01, -.16],
			[5.08, -.12],
			[5.15, -.08],
			[5.21, -.03],
			[5.28, .01],
			[5.34, .06],
			[5.4, .12]
		]),
		upperPivot: [.0537, .0025],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"iwana": {
		joint: [.111, -.014],
		close: 0,
		lowerLip: cm([
			[11.1, -1.4],
			[11.66, -1.1],
			[12.22, -.85],
			[12.78, -.65],
			[13.34, -.5],
			[13.9, -.4]
		]),
		under: cm([
			[11, -1.9],
			[11.54, -1.72],
			[12.11, -1.62],
			[12.65, -1.45],
			[13.16, -1.18],
			[13.63, -.85],
			[13.9, -.4]
		]),
		jawEdge: cm([
			[11.1, -1.33],
			[11.66, -1.03],
			[12.22, -.78],
			[12.78, -.58],
			[13.34, -.43],
			[13.9, -.33]
		]),
		upper: cm([
			[14, 0],
			[13.83, .27],
			[13.55, .17],
			[13.28, .01],
			[13, -.15],
			[12.7, -.25],
			[12.39, -.33],
			[12.08, -.41],
			[11.81, -.59],
			[11.58, -.82],
			[11.36, -1.04],
			[11.43, -1.16],
			[11.73, -1.05],
			[12.03, -.93],
			[12.32, -.79],
			[12.61, -.66],
			[12.91, -.54],
			[13.21, -.45],
			[13.52, -.34],
			[13.8, -.2]
		]),
		upperPivot: [.138, .003],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"yoshinobori": {
		joint: [.0301, -.0025],
		close: 0,
		lowerLip: cm([
			[3.01, -.25],
			[3.1, -.21],
			[3.19, -.16],
			[3.28, -.11],
			[3.37, -.06],
			[3.46, -.01]
		]),
		under: cm([
			[2.95, -.38],
			[3.07, -.35],
			[3.2, -.31],
			[3.32, -.26],
			[3.42, -.18],
			[3.45, -.06],
			[3.49, -.08]
		]),
		jawEdge: cm([
			[3.01, -.23],
			[3.1, -.19],
			[3.19, -.14],
			[3.28, -.1],
			[3.37, -.05],
			[3.46, .01]
		]),
		upper: cm([
			[3.45, .14],
			[3.4, .11],
			[3.35, .08],
			[3.31, .05],
			[3.26, .01],
			[3.22, -.03],
			[3.18, -.07],
			[3.15, -.11],
			[3.12, -.16],
			[3.1, -.21],
			[3.13, -.2],
			[3.18, -.17],
			[3.23, -.14],
			[3.28, -.11],
			[3.33, -.08],
			[3.38, -.06],
			[3.43, -.03],
			[3.48, 0],
			[3.5, .05],
			[3.49, .11]
		]),
		upperPivot: [.0345, .0015],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"wakin": {
		joint: [.082, -.01],
		close: 0,
		lowerLip: cm([
			[8.2, -1],
			[8.36, -.88],
			[8.52, -.75],
			[8.68, -.61],
			[8.84, -.46],
			[9, -.3]
		]),
		under: cm([
			[8, -1.3],
			[8.24, -1.22],
			[8.43, -1.07],
			[8.64, -.93],
			[8.78, -.73],
			[8.93, -.54],
			[9, -.3]
		]),
		jawEdge: cm([
			[8.2, -.95],
			[8.36, -.83],
			[8.52, -.7],
			[8.68, -.56],
			[8.84, -.41],
			[9, -.26]
		]),
		upper: cm([
			[9, -.3],
			[9, -.16],
			[8.95, -.05],
			[8.85, .05],
			[8.75, .05],
			[8.7, -.07],
			[8.7, -.2],
			[8.6, -.3],
			[8.5, -.4],
			[8.44, -.52],
			[8.36, -.64],
			[8.3, -.75],
			[8.3, -.89],
			[8.39, -.99],
			[8.46, -.89],
			[8.53, -.77],
			[8.62, -.67],
			[8.68, -.54],
			[8.76, -.44],
			[8.88, -.36]
		]),
		upperPivot: [.088, .001],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"discus_turq": {
		joint: [.067, -.012],
		close: 0,
		lowerLip: cm([
			[6.7, -1.2],
			[6.84, -1.07],
			[6.98, -.95],
			[7.12, -.85],
			[7.26, -.77],
			[7.4, -.7]
		]),
		under: cm([
			[7, -1.6],
			[7.1, -1.4],
			[7.27, -1.23],
			[7.4, -1.06],
			[7.4, -.83],
			[7.44, -.78],
			[7.5, -.8]
		]),
		jawEdge: cm([
			[6.7, -1.16],
			[6.84, -1.03],
			[6.98, -.91],
			[7.12, -.81],
			[7.26, -.73],
			[7.4, -.66]
		]),
		upper: cm([
			[7.4, -.4],
			[7.3, -.4],
			[7.26, -.49],
			[7.21, -.57],
			[7.15, -.65],
			[7.08, -.72],
			[7.01, -.79],
			[6.97, -.87],
			[6.92, -.96],
			[6.95, -1],
			[7.03, -.97],
			[7.1, -.9],
			[7.1, -.8],
			[7.2, -.8],
			[7.27, -.73],
			[7.35, -.7],
			[7.44, -.66],
			[7.5, -.59],
			[7.5, -.5],
			[7.5, -.4]
		]),
		upperPivot: [.074, -.004],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"discus_blue": {
		joint: [.067, -.013],
		close: 0,
		lowerLip: cm([
			[6.7, -1.3],
			[6.86, -1.2],
			[7.02, -1.13],
			[7.18, -1.09],
			[7.34, -1.08],
			[7.5, -1.1]
		]),
		under: cm([
			[6.6, -2.1],
			[6.76, -1.94],
			[6.92, -1.78],
			[7.08, -1.62],
			[7.22, -1.45],
			[7.34, -1.26],
			[7.5, -1.1]
		]),
		jawEdge: cm([
			[6.7, -1.26],
			[6.86, -1.16],
			[7.02, -1.09],
			[7.18, -1.05],
			[7.34, -1.04],
			[7.5, -1.06]
		]),
		upper: cm([
			[7.5, -.9],
			[7.5, -.8],
			[7.42, -.72],
			[7.4, -.63],
			[7.33, -.6],
			[7.3, -.68],
			[7.22, -.7],
			[7.14, -.76],
			[7.07, -.83],
			[6.99, -.91],
			[6.92, -.98],
			[6.83, -1],
			[6.86, -1.06],
			[6.93, -1.13],
			[7, -1.2],
			[7.07, -1.13],
			[7.15, -1.05],
			[7.23, -1],
			[7.32, -.98],
			[7.4, -.9]
		]),
		upperPivot: [.073, -.006],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"discus_red": {
		joint: [.068, -.011],
		close: 0,
		lowerLip: cm([
			[6.8, -1.1],
			[6.94, -.9],
			[7.08, -.77],
			[7.22, -.71],
			[7.36, -.72],
			[7.5, -.8]
		]),
		under: cm([
			[6.6, -1.8],
			[6.76, -1.64],
			[6.96, -1.52],
			[7.09, -1.33],
			[7.24, -1.16],
			[7.34, -.96],
			[7.5, -.8]
		]),
		jawEdge: cm([
			[6.8, -1.06],
			[6.94, -.86],
			[7.08, -.73],
			[7.22, -.67],
			[7.36, -.68],
			[7.5, -.76]
		]),
		upper: cm([
			[7.3, -.3],
			[7.4, -.31],
			[7.41, -.41],
			[7.49, -.49],
			[7.44, -.56],
			[7.34, -.6],
			[7.26, -.64],
			[7.18, -.72],
			[7.1, -.8],
			[7.1, -.9],
			[6.99, -.9],
			[6.88, -.9],
			[6.8, -.87],
			[6.82, -.77],
			[6.86, -.67],
			[6.92, -.58],
			[6.99, -.51],
			[7.1, -.5],
			[7.15, -.4],
			[7.2, -.31]
		]),
		upperPivot: [.073, -.003],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"apisto": {
		joint: [.0303, -.0025],
		close: 0,
		lowerLip: cm([
			[3.03, -.25],
			[3.12, -.17],
			[3.21, -.12],
			[3.3, -.09],
			[3.39, -.07],
			[3.48, -.08]
		]),
		under: cm([
			[2.96, -.5],
			[3.07, -.46],
			[3.17, -.4],
			[3.27, -.34],
			[3.36, -.27],
			[3.44, -.18],
			[3.48, -.08]
		]),
		jawEdge: cm([
			[3.03, -.23],
			[3.12, -.16],
			[3.21, -.1],
			[3.3, -.07],
			[3.39, -.06],
			[3.48, -.06]
		]),
		upper: cm([
			[3.43, .1],
			[3.37, .08],
			[3.32, .06],
			[3.26, .04],
			[3.21, .02],
			[3.16, -.02],
			[3.13, -.06],
			[3.09, -.11],
			[3.06, -.15],
			[3.08, -.21],
			[3.13, -.24],
			[3.15, -.2],
			[3.19, -.15],
			[3.23, -.11],
			[3.28, -.08],
			[3.33, -.06],
			[3.39, -.04],
			[3.44, -.03],
			[3.49, .01],
			[3.47, .06]
		]),
		upperPivot: [.034, .0013],
		upperClose: 0,
		upperOpen: .192,
		photoClose: 0
	},
	"swordtail": {
		joint: [.0463, -.0016],
		close: 0,
		lowerLip: cm([
			[4.63, -.16],
			[4.7, -.08],
			[4.77, -.01],
			[4.85, .05],
			[4.92, .09],
			[4.99, .12]
		]),
		under: cm([
			[4.53, -.35],
			[4.62, -.29],
			[4.71, -.22],
			[4.8, -.15],
			[4.88, -.07],
			[4.94, .02],
			[4.99, .12]
		]),
		jawEdge: cm([
			[4.63, -.14],
			[4.7, -.05],
			[4.77, .02],
			[4.85, .07],
			[4.92, .12],
			[4.99, .15]
		]),
		upper: cm([
			[4.94, .19],
			[4.92, .22],
			[4.88, .24],
			[4.85, .24],
			[4.82, .22],
			[4.81, .18],
			[4.8, .14],
			[4.78, .11],
			[4.76, .07],
			[4.75, .03],
			[4.74, -0],
			[4.74, -.04],
			[4.76, -.06],
			[4.78, -.04],
			[4.81, -0],
			[4.83, .03],
			[4.85, .06],
			[4.88, .09],
			[4.9, .12],
			[4.93, .15]
		]),
		upperPivot: [.0483, .0023],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"silverarowana": {
		joint: [.341, -.038],
		close: 0,
		lowerLip: cm([
			[34.1, -3.8],
			[35.18, -2.14],
			[36.26, -.53],
			[37.34, 1.03],
			[38.42, 2.54],
			[39.5, 4]
		]),
		under: cm([
			[33.7, -4.8],
			[35.44, -3.71],
			[37.06, -2.44],
			[38.36, -.86],
			[39.31, .95],
			[39.5, 2.97],
			[40, 3.1]
		]),
		jawEdge: cm([
			[34.1, -3.6],
			[35.18, -1.94],
			[36.26, -.33],
			[37.34, 1.23],
			[38.42, 2.74],
			[39.5, 4.2]
		]),
		upper: cm([
			[39.5, 4],
			[38.75, 3.84],
			[38.06, 3.23],
			[37.61, 2.41],
			[37.09, 1.63],
			[36.57, .86],
			[36.07, .07],
			[35.63, -.75],
			[35.21, -1.58],
			[34.8, -2.42],
			[34.41, -3.27],
			[34.95, -2.99],
			[35.43, -2.2],
			[35.79, -1.34],
			[36.22, -.51],
			[36.71, .28],
			[37.26, 1.04],
			[37.76, 1.82],
			[38.28, 2.6],
			[38.84, 3.34]
		]),
		upperPivot: [.392, .041],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"otocinclus": {
		joint: [.0159, -.0023],
		close: 0,
		lowerLip: cm([
			[1.59, -.23],
			[1.66, -.21],
			[1.73, -.19],
			[1.8, -.17],
			[1.87, -.16],
			[1.94, -.14]
		]),
		under: cm([
			[1.56, -.24],
			[1.63, -.22],
			[1.7, -.25],
			[1.77, -.24],
			[1.84, -.23],
			[1.91, -.2],
			[1.94, -.14]
		]),
		jawEdge: cm([
			[1.59, -.22],
			[1.66, -.2],
			[1.73, -.18],
			[1.8, -.16],
			[1.87, -.15],
			[1.94, -.13]
		]),
		upper: cm([
			[2, -.07],
			[1.97, -.06],
			[1.93, -.08],
			[1.89, -.09],
			[1.85, -.1],
			[1.81, -.12],
			[1.77, -.13],
			[1.73, -.14],
			[1.69, -.16],
			[1.65, -.18],
			[1.62, -.22],
			[1.66, -.21],
			[1.7, -.2],
			[1.74, -.19],
			[1.78, -.18],
			[1.83, -.17],
			[1.87, -.16],
			[1.91, -.15],
			[1.95, -.14],
			[1.98, -.11]
		]),
		upperPivot: [.0198, -4e-4],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"cherrybarb": {
		joint: [.0205, -.002],
		close: 0,
		lowerLip: cm([
			[2.05, -.2],
			[2.08, -.17],
			[2.12, -.14],
			[2.15, -.12],
			[2.19, -.1],
			[2.22, -.08]
		]),
		under: cm([
			[1.98, -.28],
			[2.03, -.25],
			[2.09, -.23],
			[2.14, -.19],
			[2.19, -.16],
			[2.22, -.11],
			[2.23, -.11]
		]),
		jawEdge: cm([
			[2.05, -.19],
			[2.08, -.16],
			[2.12, -.13],
			[2.15, -.11],
			[2.19, -.09],
			[2.22, -.07]
		]),
		upper: cm([
			[2.22, -.08],
			[2.24, -.07],
			[2.25, -.04],
			[2.24, -.02],
			[2.23, 0],
			[2.2, .01],
			[2.18, -0],
			[2.16, -.02],
			[2.14, -.04],
			[2.13, -.06],
			[2.11, -.08],
			[2.1, -.1],
			[2.09, -.13],
			[2.08, -.15],
			[2.09, -.16],
			[2.11, -.15],
			[2.13, -.13],
			[2.15, -.12],
			[2.17, -.11],
			[2.2, -.09]
		]),
		upperPivot: [.0221, 2e-4],
		upperClose: 0,
		upperOpen: .157,
		photoClose: 0
	},
	"akahire": {
		joint: [.0156, -.0012],
		close: 0,
		lowerLip: cm([
			[1.56, -.12],
			[1.6, -.08],
			[1.64, -.05],
			[1.67, -.02],
			[1.71, -.01],
			[1.75, -.01]
		]),
		under: cm([
			[1.54, -.18],
			[1.58, -.15],
			[1.62, -.13],
			[1.66, -.11],
			[1.7, -.08],
			[1.73, -.05],
			[1.75, -.01]
		]),
		jawEdge: cm([
			[1.56, -.11],
			[1.6, -.07],
			[1.64, -.04],
			[1.67, -.02],
			[1.71, -0],
			[1.75, -0]
		]),
		upper: cm([
			[1.69, .07],
			[1.71, .06],
			[1.73, .05],
			[1.72, .03],
			[1.7, .01],
			[1.69, -0],
			[1.67, -.02],
			[1.65, -.03],
			[1.63, -.05],
			[1.62, -.07],
			[1.6, -.09],
			[1.59, -.11],
			[1.58, -.09],
			[1.59, -.06],
			[1.6, -.05],
			[1.62, -.03],
			[1.64, -.01],
			[1.65, .01],
			[1.66, .03],
			[1.68, .05]
		]),
		upperPivot: [.0169, 7e-4],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"blackmolly": {
		joint: [.0296, -9e-4],
		close: 0,
		lowerLip: cm([
			[2.96, -.09],
			[3.01, -.04],
			[3.06, .01],
			[3.11, .05],
			[3.16, .09],
			[3.21, .12]
		]),
		under: cm([
			[2.9, -.26],
			[2.99, -.19],
			[3.08, -.12],
			[3.17, -.05],
			[3.2, .06],
			[3.22, .07],
			[3.25, .08]
		]),
		jawEdge: cm([
			[2.96, -.07],
			[3.01, -.02],
			[3.06, .03],
			[3.11, .07],
			[3.16, .11],
			[3.21, .14]
		]),
		upper: cm([
			[3.21, .12],
			[3.2, .15],
			[3.2, .18],
			[3.17, .21],
			[3.14, .22],
			[3.12, .22],
			[3.11, .19],
			[3.08, .16],
			[3.06, .14],
			[3.04, .11],
			[3.02, .08],
			[3.01, .05],
			[3.02, .02],
			[3.03, -.01],
			[3.06, -0],
			[3.08, .02],
			[3.1, .05],
			[3.12, .07],
			[3.15, .09],
			[3.18, .11]
		]),
		upperPivot: [.0312, .0023],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"glowlight": {
		joint: [.0158, -.0014],
		close: 0,
		lowerLip: cm([
			[1.58, -.14],
			[1.61, -.1],
			[1.65, -.07],
			[1.68, -.04],
			[1.72, -.02],
			[1.75, -.01]
		]),
		under: cm([
			[1.56, -.2],
			[1.6, -.18],
			[1.64, -.15],
			[1.67, -.12],
			[1.7, -.09],
			[1.74, -.05],
			[1.75, -.01]
		]),
		jawEdge: cm([
			[1.58, -.13],
			[1.61, -.09],
			[1.65, -.06],
			[1.68, -.03],
			[1.72, -.01],
			[1.75, -0]
		]),
		upper: cm([
			[1.73, .06],
			[1.74, .04],
			[1.75, .02],
			[1.73, .01],
			[1.71, -.01],
			[1.69, -.02],
			[1.67, -.04],
			[1.66, -.05],
			[1.64, -.07],
			[1.63, -.09],
			[1.61, -.11],
			[1.61, -.09],
			[1.62, -.07],
			[1.63, -.05],
			[1.65, -.03],
			[1.65, -.01],
			[1.66, .01],
			[1.68, .03],
			[1.69, .05],
			[1.71, .07]
		]),
		upperPivot: [.0172, 7e-4],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"platy": {
		joint: [.0231, 3e-4],
		close: 0,
		lowerLip: cm([
			[2.31, .03],
			[2.34, .06],
			[2.37, .1],
			[2.4, .13],
			[2.43, .17],
			[2.46, .21]
		]),
		under: cm([
			[2.22, -.2],
			[2.32, -.13],
			[2.4, -.05],
			[2.45, .05],
			[2.46, .17],
			[2.47, .13],
			[2.5, .16]
		]),
		jawEdge: cm([
			[2.31, .04],
			[2.34, .08],
			[2.37, .11],
			[2.4, .15],
			[2.43, .18],
			[2.46, .22]
		]),
		upper: cm([
			[2.44, .2],
			[2.45, .22],
			[2.44, .25],
			[2.42, .26],
			[2.4, .27],
			[2.37, .28],
			[2.35, .27],
			[2.35, .25],
			[2.35, .22],
			[2.34, .19],
			[2.33, .17],
			[2.33, .14],
			[2.33, .11],
			[2.34, .09],
			[2.36, .07],
			[2.37, .09],
			[2.38, .11],
			[2.4, .13],
			[2.41, .16],
			[2.42, .18]
		]),
		upperPivot: [.0235, .0028],
		upperClose: 0,
		upperOpen: .087,
		photoClose: 0
	},
	"congotetra": {
		joint: [.0362, -.0023],
		close: 0,
		lowerLip: cm([
			[3.62, -.23],
			[3.7, -.15],
			[3.77, -.08],
			[3.85, -.03],
			[3.92, .01],
			[4, .04]
		]),
		under: cm([
			[3.46, -.48],
			[3.57, -.41],
			[3.67, -.33],
			[3.78, -.26],
			[3.88, -.18],
			[3.96, -.08],
			[4, .04]
		]),
		jawEdge: cm([
			[3.62, -.21],
			[3.7, -.13],
			[3.77, -.06],
			[3.85, -.01],
			[3.92, .03],
			[4, .06]
		]),
		upper: cm([
			[4, .12],
			[3.98, .17],
			[3.95, .2],
			[3.92, .2],
			[3.89, .16],
			[3.86, .12],
			[3.83, .08],
			[3.8, .04],
			[3.77, -0],
			[3.75, -.05],
			[3.73, -.09],
			[3.7, -.13],
			[3.72, -.15],
			[3.76, -.11],
			[3.79, -.08],
			[3.83, -.05],
			[3.86, -.01],
			[3.91, .01],
			[3.95, .04],
			[3.98, .07]
		]),
		upperPivot: [.0392, .0022],
		upperClose: 0,
		upperOpen: .044,
		photoClose: 0
	},
	"ugui": {
		joint: [.111, -.007],
		close: 0,
		lowerLip: cm([
			[11.1, -.7],
			[11.34, -.53],
			[11.58, -.38],
			[11.82, -.26],
			[12.06, -.17],
			[12.3, -.1]
		]),
		under: cm([
			[10.8, -1.2],
			[11.11, -1.04],
			[11.41, -.86],
			[11.73, -.72],
			[12.03, -.54],
			[12.29, -.31],
			[12.4, -.2]
		]),
		jawEdge: cm([
			[11.1, -.64],
			[11.34, -.46],
			[11.58, -.32],
			[11.82, -.2],
			[12.06, -.1],
			[12.3, -.04]
		]),
		upper: cm([
			[12.3, -.1],
			[12.42, .02],
			[12.48, .15],
			[12.4, .3],
			[12.26, .26],
			[12.12, .16],
			[11.98, .08],
			[11.86, -.04],
			[11.74, -.16],
			[11.59, -.24],
			[11.44, -.29],
			[11.31, -.39],
			[11.2, -.51],
			[11.28, -.6],
			[11.41, -.49],
			[11.53, -.38],
			[11.68, -.31],
			[11.83, -.24],
			[11.98, -.16],
			[12.13, -.1]
		]),
		upperPivot: [.123, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"angelfish": {
		joint: [.063, 0],
		close: 0,
		lowerLip: cm([
			[6.3, 0],
			[6.44, .17],
			[6.58, .31],
			[6.72, .4],
			[6.86, .47],
			[7, .5]
		]),
		under: cm([
			[6.2, -.5],
			[6.35, -.35],
			[6.51, -.19],
			[6.64, -.03],
			[6.75, .15],
			[6.9, .31],
			[7, .5]
		]),
		jawEdge: cm([
			[6.3, .04],
			[6.44, .2],
			[6.58, .34],
			[6.72, .44],
			[6.86, .51],
			[7, .54]
		]),
		upper: cm([
			[6.7, .8],
			[6.76, .74],
			[6.83, .67],
			[6.89, .61],
			[6.84, .54],
			[6.78, .48],
			[6.72, .42],
			[6.65, .35],
			[6.59, .29],
			[6.52, .22],
			[6.46, .16],
			[6.4, .11],
			[6.4, .2],
			[6.4, .29],
			[6.46, .36],
			[6.5, .43],
			[6.51, .51],
			[6.58, .58],
			[6.64, .64],
			[6.7, .71]
		]),
		upperPivot: [.067, .008],
		upperClose: 0,
		upperOpen: .244,
		photoClose: 0
	},
	"baratanago": {
		joint: [.0274, -.0023],
		close: 0,
		lowerLip: cm([
			[2.74, -.23],
			[2.79, -.18],
			[2.84, -.13],
			[2.88, -.09],
			[2.93, -.06],
			[2.98, -.03]
		]),
		under: cm([
			[2.68, -.33],
			[2.75, -.29],
			[2.82, -.25],
			[2.88, -.2],
			[2.94, -.14],
			[2.98, -.08],
			[3, -.06]
		]),
		jawEdge: cm([
			[2.74, -.22],
			[2.79, -.16],
			[2.84, -.12],
			[2.88, -.08],
			[2.93, -.04],
			[2.98, -.01]
		]),
		upper: cm([
			[2.98, -.03],
			[3, -0],
			[2.99, .03],
			[2.98, .06],
			[2.95, .07],
			[2.92, .04],
			[2.9, .02],
			[2.88, -.01],
			[2.85, -.04],
			[2.83, -.06],
			[2.81, -.09],
			[2.79, -.12],
			[2.78, -.16],
			[2.8, -.19],
			[2.82, -.16],
			[2.84, -.13],
			[2.86, -.1],
			[2.89, -.08],
			[2.92, -.07],
			[2.95, -.05]
		]),
		upperPivot: [.0296, 8e-4],
		upperClose: 0,
		upperOpen: .175,
		photoClose: 0
	},
	"mandarin": {
		joint: [.0275, -.0055],
		close: 0,
		lowerLip: cm([
			[2.75, -.55],
			[2.81, -.49],
			[2.86, -.44],
			[2.92, -.41],
			[2.97, -.4],
			[3.03, -.4]
		]),
		under: cm([
			[2.67, -.66],
			[2.76, -.63],
			[2.85, -.59],
			[2.95, -.55],
			[3.01, -.48],
			[3.03, -.41],
			[3.06, -.43]
		]),
		jawEdge: cm([
			[2.75, -.54],
			[2.81, -.47],
			[2.86, -.43],
			[2.92, -.4],
			[2.97, -.38],
			[3.03, -.39]
		]),
		upper: cm([
			[3.03, -.4],
			[3.05, -.37],
			[3.04, -.34],
			[3.02, -.31],
			[2.99, -.3],
			[2.96, -.33],
			[2.93, -.34],
			[2.89, -.36],
			[2.86, -.38],
			[2.84, -.41],
			[2.82, -.44],
			[2.8, -.47],
			[2.79, -.51],
			[2.8, -.49],
			[2.83, -.47],
			[2.86, -.44],
			[2.88, -.42],
			[2.92, -.4],
			[2.96, -.41],
			[2.99, -.41]
		]),
		upperPivot: [.03, -.0029],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"yaritanago": {
		joint: [.0405, -.004],
		close: 0,
		lowerLip: cm([
			[4.05, -.4],
			[4.13, -.34],
			[4.21, -.29],
			[4.29, -.25],
			[4.37, -.22],
			[4.45, -.2]
		]),
		under: cm([
			[3.9, -.55],
			[4, -.5],
			[4.1, -.45],
			[4.2, -.4],
			[4.3, -.35],
			[4.39, -.28],
			[4.45, -.2]
		]),
		jawEdge: cm([
			[4.05, -.38],
			[4.13, -.32],
			[4.21, -.27],
			[4.29, -.23],
			[4.37, -.2],
			[4.45, -.18]
		]),
		upper: cm([
			[4.5, -.1],
			[4.47, -.07],
			[4.42, -.06],
			[4.38, -.08],
			[4.34, -.11],
			[4.3, -.15],
			[4.27, -.18],
			[4.23, -.22],
			[4.2, -.25],
			[4.16, -.29],
			[4.15, -.33],
			[4.17, -.33],
			[4.21, -.29],
			[4.24, -.26],
			[4.29, -.25],
			[4.33, -.23],
			[4.38, -.21],
			[4.42, -.2],
			[4.47, -.18],
			[4.5, -.15]
		]),
		upperPivot: [.0445, 0],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"unagi": {
		joint: [.284, -.0045],
		close: 0,
		lowerLip: cm([
			[28.4, -.45],
			[28.72, -.37],
			[29.04, -.29],
			[29.36, -.22],
			[29.68, -.16],
			[30, -.1]
		]),
		under: cm([
			[28.1, -.95],
			[28.46, -.88],
			[28.81, -.76],
			[29.15, -.64],
			[29.49, -.5],
			[29.85, -.41],
			[30, -.1]
		]),
		jawEdge: cm([
			[28.4, -.3],
			[28.72, -.22],
			[29.04, -.14],
			[29.36, -.07],
			[29.68, -.01],
			[30, .05]
		]),
		upper: cm([
			[29.9, .1],
			[29.77, .2],
			[29.6, .2],
			[29.44, .12],
			[29.27, .1],
			[29.1, .1],
			[28.93, .04],
			[28.77, -.01],
			[28.6, -.07],
			[28.47, -.16],
			[28.41, -.31],
			[28.52, -.42],
			[28.69, -.38],
			[28.86, -.34],
			[29.03, -.29],
			[29.2, -.26],
			[29.37, -.23],
			[29.54, -.19],
			[29.7, -.13],
			[29.85, -.05]
		]),
		upperPivot: [.297, .003],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"mongara": {
		joint: [.1406, -2e-4],
		close: 0,
		lowerLip: cm([
			[14.06, -.02],
			[14.23, .05],
			[14.4, .11],
			[14.57, .16],
			[14.74, .2],
			[14.91, .23]
		]),
		under: cm([
			[14, -1.33],
			[14.4, -1.1],
			[14.7, -.75],
			[14.85, -.32],
			[14.9, .14],
			[14.92, -.14],
			[14.96, -0]
		]),
		jawEdge: cm([
			[14.06, .05],
			[14.23, .13],
			[14.4, .19],
			[14.57, .24],
			[14.74, .28],
			[14.91, .3]
		]),
		upper: cm([
			[14.06, -.02],
			[14.26, .06],
			[14.46, .13],
			[14.66, .18],
			[14.87, .22],
			[14.93, .4],
			[14.89, .6],
			[14.8, .79],
			[14.68, .96],
			[14.54, 1.13],
			[14.39, 1.27],
			[14.22, 1.4],
			[14.06, 1.37],
			[13.93, 1.2],
			[13.83, 1.02],
			[13.73, .83],
			[13.66, .63],
			[13.67, .43],
			[13.73, .23],
			[13.87, .07]
		]),
		upperPivot: [.1409, .0138],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	},
	"togecho": {
		joint: [.085, -.012],
		close: 0,
		lowerLip: cm([
			[8.5, -1.2],
			[8.68, -1.05],
			[8.86, -.96],
			[9.04, -.92],
			[9.22, -.93],
			[9.4, -1]
		]),
		under: cm([
			[8.3, -1.7],
			[8.5, -1.6],
			[8.71, -1.5],
			[8.91, -1.4],
			[9.11, -1.29],
			[9.31, -1.19],
			[9.4, -1]
		]),
		jawEdge: cm([
			[8.5, -1.16],
			[8.68, -1.01],
			[8.86, -.92],
			[9.04, -.88],
			[9.22, -.89],
			[9.4, -.95]
		]),
		upper: cm([
			[9.4, -.9],
			[9.4, -.79],
			[9.38, -.7],
			[9.28, -.68],
			[9.21, -.61],
			[9.11, -.56],
			[9.02, -.51],
			[8.94, -.56],
			[8.86, -.64],
			[8.78, -.72],
			[8.71, -.79],
			[8.63, -.87],
			[8.6, -.96],
			[8.67, -1],
			[8.78, -1],
			[8.89, -1],
			[8.99, -1],
			[9.09, -.96],
			[9.19, -.91],
			[9.29, -.9]
		]),
		upperPivot: [.09, -.005],
		upperClose: 0,
		upperOpen: .096,
		photoClose: 0
	},
	"minokasago": {
		joint: [.1407, -.0072],
		close: 0,
		lowerLip: cm([
			[14.07, -.72],
			[14.24, -.66],
			[14.4, -.6],
			[14.57, -.55],
			[14.73, -.5],
			[14.9, -.45]
		]),
		under: cm([
			[14, -1.34],
			[14.19, -1.23],
			[14.37, -1.11],
			[14.55, -.98],
			[14.7, -.83],
			[14.83, -.65],
			[14.9, -.45]
		]),
		jawEdge: cm([
			[14.07, -.65],
			[14.24, -.58],
			[14.4, -.52],
			[14.57, -.47],
			[14.73, -.42],
			[14.9, -.38]
		]),
		upper: cm([
			[14.9, -.45],
			[14.91, -.33],
			[14.9, -.22],
			[14.82, -.13],
			[14.71, -.1],
			[14.6, -.09],
			[14.5, -.15],
			[14.39, -.21],
			[14.3, -.29],
			[14.22, -.37],
			[14.14, -.45],
			[14.07, -.55],
			[14.05, -.65],
			[14.11, -.7],
			[14.22, -.66],
			[14.34, -.62],
			[14.45, -.58],
			[14.56, -.55],
			[14.67, -.52],
			[14.79, -.49]
		]),
		upperPivot: [.1477, -.0014],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"chibidai": {
		joint: [.083, -.004],
		close: 0,
		lowerLip: cm([
			[8.3, -.4],
			[8.64, -.33],
			[8.98, -.26],
			[9.32, -.18],
			[9.66, -.09],
			[10, 0]
		]),
		under: cm([
			[8.3, -3.3],
			[8.8, -2.9],
			[9.24, -2.42],
			[9.59, -1.88],
			[9.81, -1.27],
			[9.97, -.64],
			[10, 0]
		]),
		jawEdge: cm([
			[8.3, -.35],
			[8.64, -.28],
			[8.98, -.21],
			[9.32, -.13],
			[9.66, -.04],
			[10, .05]
		]),
		upper: cm([
			[10, 0],
			[10, .22],
			[9.99, .44],
			[9.92, .64],
			[9.85, .85],
			[9.74, .98],
			[9.53, .91],
			[9.35, .8],
			[9.16, .68],
			[8.98, .55],
			[8.81, .41],
			[8.66, .26],
			[8.54, .08],
			[8.59, -.09],
			[8.76, -.22],
			[8.97, -.29],
			[9.19, -.3],
			[9.4, -.27],
			[9.61, -.2],
			[9.8, -.1]
		]),
		upperPivot: [.098, .01],
		upperClose: 0,
		upperOpen: .262,
		photoClose: 0
	},
	"glasscat": {
		joint: [.035, -.001],
		close: 0,
		lowerLip: cm([
			[3.5, -.1],
			[3.55, -.06],
			[3.59, -.02],
			[3.64, .02],
			[3.68, .05],
			[3.73, .07]
		]),
		under: cm([
			[3.44, -.21],
			[3.5, -.17],
			[3.57, -.13],
			[3.63, -.09],
			[3.68, -.04],
			[3.72, .02],
			[3.74, .05]
		]),
		jawEdge: cm([
			[3.5, -.08],
			[3.55, -.04],
			[3.59, 0],
			[3.64, .03],
			[3.68, .06],
			[3.73, .09]
		]),
		upper: cm([
			[3.72, .08],
			[3.73, .11],
			[3.73, .13],
			[3.7, .16],
			[3.68, .15],
			[3.65, .14],
			[3.63, .12],
			[3.61, .09],
			[3.6, .07],
			[3.59, .04],
			[3.57, .01],
			[3.56, -.01],
			[3.55, -.04],
			[3.57, -.05],
			[3.59, -.03],
			[3.6, -.01],
			[3.62, .01],
			[3.65, .03],
			[3.67, .05],
			[3.69, .07]
		]),
		upperPivot: [.037, .0016],
		upperClose: 0,
		upperOpen: .131,
		photoClose: 0
	}
};

// ====================================================================================================
// 5. Preparing the mesh
// Run once after loading: cut the lips apart and add the jaw, gill-cover and fin-base data the shader needs.
// ====================================================================================================
function lineXofX(line, x) {
	if (x <= line[0][0]) return line[0][1];
	for (let i = 0; i + 1 < line.length; i++) {
		const [x0, y0] = line[i];
		const [x1, y1] = line[i + 1];
		if (x <= x1) return y0 + (y1 - y0) * (x - x0) / Math.max(x1 - x0, 1e-9);
	}
	return line[line.length - 1][1];
}
function mouthCutX(m) {
	const ux = m.upper.map((p) => p[0]);
	return [Math.min(m.jawEdge[0][0], ...ux), Math.max(m.lowerLip[m.lowerLip.length - 1][0] + .002, ...ux)];
}
function polyInside(poly, x, y) {
	let inside = false;
	let d = Infinity;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
		const ex = xj - xi;
		const ey = yj - yi;
		const t = THREE.MathUtils.clamp(((x - xi) * ex + (y - yi) * ey) / Math.max(ex * ex + ey * ey, 1e-12), 0, 1);
		d = Math.min(d, Math.hypot(x - xi - ex * t, y - yi - ey * t));
	}
	return inside ? d : -d;
}
function flattenAhead(geo, m, length) {
	const pos = geo.getAttribute("position");
	const fin = geo.getAttribute("_fin");
	if (m.close > 0 || !pos || !fin) return;
	const front = upperFront(m);
	const peak = m.lowerLip.reduce((a, b) => b[1] > a[1] ? b : a)[0];
	const reach = .015 * length;
	const underUpper = (x, y) => m.upper.some((a, i) => {
		const b = m.upper[(i + m.upper.length - 1) % m.upper.length];
		if (a[0] > x === b[0] > x) return false;
		const yc = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
		return yc > y && yc < y + reach;
	});
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const x = pos.getX(i);
		const y = pos.getY(i);
		const yl = lineXofX(m.lowerLip, x);
		if (y <= yl || polyInside(m.upper, x, y) > 0) continue;
		if (x <= front && (x <= peak || !underUpper(x, y))) continue;
		pos.setY(i, yl - 6e-4 + .03 * (y - yl));
	}
	pos.needsUpdate = true;
}
function lipCut(m, x) {
	const end = m.lowerLip[m.lowerLip.length - 1][0];
	return lineXofX(m.lowerLip, x) + (m.close > 0 && x > end ? .004 : 0);
}
function upperFront(m) {
	return Math.max(...m.upper.map((p) => p[0]));
}
function splitAtLip(geo, m) {
	const index = geo.getIndex();
	const pos = geo.getAttribute("position");
	const fin = geo.getAttribute("_fin");
	if (!index || !pos || !fin) return;
	const names = Object.keys(geo.attributes);
	const attrs = names.map((n) => geo.getAttribute(n));
	const offsets = [];
	let stride = 0;
	for (const a of attrs) {
		offsets.push(stride);
		stride += a.itemSize;
	}
	const iPos = offsets[names.indexOf("position")];
	const vert = (i) => {
		const v = [];
		attrs.forEach((a) => {
			for (let k = 0; k < a.itemSize; k++) v.push(comp(a, i, k));
		});
		return v;
	};
	const corner = Math.min(m.lowerLip[0][0], m.joint[0] - .008);
	const front = Math.max(...m.under.map((p) => p[0])) + .015;
	const f = (v) => v[iPos + 1] - lipCut(m, v[iPos]);
	const added = [];
	const sides = [];
	const keys = new Map();
	const addVert = (v, side) => {
		const key = `${side},${v[iPos].toFixed(6)},${v[iPos + 1].toFixed(6)},${v[iPos + 2].toFixed(6)}`;
		const found = keys.get(key);
		if (found !== void 0) return found;
		const id = pos.count + added.length;
		added.push(v.slice());
		sides.push(side);
		keys.set(key, id);
		return id;
	};
	const keep = [];
	const tris = [];
	for (let t = 0; t < index.count; t += 3) {
		const ids = [
			index.getX(t),
			index.getX(t + 1),
			index.getX(t + 2)
		];
		const tri = ids.map(vert);
		const xs = tri.map((v) => v[iPos]);
		const fs = tri.map(f);
		if (ids.some((i) => partOf(fin, i) !== 0) || Math.max(...xs) < corner || Math.min(...xs) > front || fs.every((x) => x >= 0) || fs.every((x) => x < 0)) {
			keep.push(...ids);
			continue;
		}
		for (const side of [1, -1]) {
			const poly = [];
			const own = [];
			for (let k = 0; k < 3; k++) {
				const a = tri[k];
				const b = tri[(k + 1) % 3];
				const fa = fs[k];
				const fb = fs[(k + 1) % 3];
				if (fa >= 0 === side > 0) {
					poly.push(a);
					own.push(true);
				}
				if (fa >= 0 !== fb >= 0) {
					const s = fa / (fa - fb);
					poly.push(a.map((x, j) => x + (b[j] - x) * s));
					own.push(false);
				}
			}
			if (poly.length < 3) continue;
			const vs = poly.map((v, k) => own[k] ? ids[tri.indexOf(v)] : addVert(v, side));
			for (let k = 1; k + 1 < vs.length; k++) tris.push(vs[0], vs[k], vs[k + 1]);
		}
	}
	if (!tris.length) return;
	const total = pos.count + added.length;
	attrs.forEach((a, n) => {
		const arr = new Float32Array(total * a.itemSize);
		for (let i = 0; i < pos.count; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = comp(a, i, k);
		added.forEach((v, j) => {
			for (let k = 0; k < a.itemSize; k++) arr[(pos.count + j) * a.itemSize + k] = v[offsets[n] + k];
		});
		geo.setAttribute(names[n], new THREE.BufferAttribute(arr, a.itemSize));
	});
	const idx = new Uint32Array(keep.length + tris.length);
	idx.set(keep);
	idx.set(tris, keep.length);
	geo.setIndex(new THREE.BufferAttribute(idx, 1));
	geo.computeBoundingSphere();
	const lipSide = new Int8Array(total);
	lipSide.set(sides, pos.count);
	geo.userData.lipSide = lipSide;
}
function roundUpperTip(geo, m, length) {
	const pos = geo.getAttribute("position");
	const fin = geo.getAttribute("_fin");
	if (!pos || !fin) return;
	const lipSide = geo.userData.lipSide;
	const r = .015 * length;
	const cx = upperFront(m) - r;
	const cy = lineXofX(m.lowerLip, cx) + r;
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const x = pos.getX(i);
		const y = pos.getY(i);
		if ((lipSide?.[i] || (y - lipCut(m, x) >= 0 ? 1 : -1)) < 0 || x <= cx || y >= cy) continue;
		const dx = x - cx;
		const dy = y - cy;
		const d = Math.hypot(dx, dy);
		if (d <= r) continue;
		pos.setXY(i, cx + dx * r / d, cy + dy * r / d);
	}
	pos.needsUpdate = true;
	geo.computeBoundingSphere();
}
function addJawWeights(geo, mouth) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!fin || !pos) return;
	const w = new Float32Array(pos.count * 2);
	if (mouth) {
		const front = Math.max(...mouth.under.map((p) => p[0]));
		const fall = Math.min(.008, .5 * (front - mouth.joint[0]));
		for (let i = 0; i < pos.count; i++) {
			if (partOf(fin, i) !== 0) continue;
			const x = pos.getX(i);
			const y = pos.getY(i);
			if (x > front + .015) continue;
			const yLip = lipCut(mouth, x);
			const side = geo.userData.lipSide?.[i] ?? 0;
			if (side > 0) continue;
			let k;
			if (side < 0 || y <= yLip) {
				k = 1 - THREE.MathUtils.smoothstep(lineXofX(mouth.under, x) - y, 0, fall);
				if (mouth.close === 0) {
					const span = front - mouth.joint[0];
					k = Math.max(k, THREE.MathUtils.smoothstep(x, front - .6 * span, front - .3 * span));
				}
			} else continue;
			w[i * 2] = k * THREE.MathUtils.smoothstep(x, mouth.joint[0] - fall, mouth.joint[0]);
		}
	}
	geo.setAttribute("jaw", new THREE.BufferAttribute(w, 2));
}
function addEyePivots(geo) {
	const fin = geo.getAttribute("_fin");
	const piv = geo.getAttribute("_piv");
	const pos = geo.getAttribute("position");
	if (!fin || !piv || !pos) return null;
	const eye = [];
	for (let i = 0; i < pos.count; i++) if (partOf(fin, i) === 6) eye.push(i);
	if (!eye.length || eye.some((i) => piv.getX(i) !== 0 || piv.getY(i) !== 0 || piv.getZ(i) !== 0)) return null;
	let out = null;
	for (const side of [1, -1]) {
		const vs = eye.filter((i) => Math.sign(pos.getZ(i)) === side);
		if (!vs.length) continue;
		const c = new THREE.Vector3();
		for (const i of vs) c.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
		c.divideScalar(vs.length);
		for (const i of vs) piv.setXYZ(i, c.x, -c.z, c.y);
		if (!out) {
			let r = 0;
			for (const i of vs) r = Math.max(r, Math.hypot(pos.getX(i) - c.x, pos.getY(i) - c.y));
			out = new THREE.Vector3(c.x, c.y, r);
		}
	}
	piv.needsUpdate = true;
	return out;
}
var comp = (a, i, k) => k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
function cutPlate(geo, o) {
	const index = geo.getIndex();
	const pos = geo.getAttribute("position");
	const fin = geo.getAttribute("_fin");
	if (!index || !pos || !geo.getAttribute("normal") || !fin) return;
	const names = Object.keys(geo.attributes);
	const attrs = names.map((n) => geo.getAttribute(n));
	const offsets = [];
	let stride = 0;
	for (const a of attrs) {
		offsets.push(stride);
		stride += a.itemSize;
	}
	const at = (n) => offsets[names.indexOf(n)];
	const iPos = at("position");
	const iNor = at("normal");
	const iFin = at("_fin");
	const vert = (i) => {
		const v = [];
		attrs.forEach((a) => {
			for (let k = 0; k < a.itemSize; k++) v.push(comp(a, i, k));
		});
		return v;
	};
	const limits = o.limits.map((f) => (v) => f(v[iPos], v[iPos + 1]));
	const clip = (poly, f) => {
		const out = [];
		for (let k = 0; k < poly.length; k++) {
			const a = poly[k];
			const b = poly[(k + 1) % poly.length];
			const fa = f(a);
			const fb = f(b);
			if (fa >= 0) out.push(a);
			if (fa >= 0 !== fb >= 0) {
				const t = fa / (fa - fb);
				out.push(a.map((x, j) => x + (b[j] - x) * t));
			}
		}
		return out;
	};
	const mid = (a, b) => a.map((x, j) => (x + b[j]) / 2);
	const subdivide = (tri) => {
		const s = o.subdiv;
		if (!s) return [tri];
		const [x0, x1, y0, y1] = s.box;
		const xs = tri.map((v) => v[iPos]);
		const ys = tri.map((v) => v[iPos + 1]);
		if (Math.max(...xs) < x0 || Math.min(...xs) > x1 || Math.max(...ys) < y0 || Math.min(...ys) > y1) return [tri];
		let out = [tri];
		for (let k = 0; k < s.n; k++) out = out.flatMap(([a, b, c]) => {
			const ab = mid(a, b);
			const bc = mid(b, c);
			const ca = mid(c, a);
			return [
				[
					a,
					ab,
					ca
				],
				[
					ab,
					b,
					bc
				],
				[
					ca,
					bc,
					c
				],
				[
					ab,
					bc,
					ca
				]
			];
		});
		return out;
	};
	const lift = o.lift;
	const thick = o.thick;
	const added = [];
	const keys = new Map();
	const tris = [];
	const addVert = (v) => {
		const key = `${v[iPos].toFixed(6)},${v[iPos + 1].toFixed(6)},${v[iPos + 2].toFixed(6)}`;
		const found = keys.get(key);
		if (found !== void 0) return found;
		const id = pos.count + added.length;
		added.push(v);
		keys.set(key, id);
		return id;
	};
	for (let t = 0; t < index.count; t += 3) {
		const ids = [
			index.getX(t),
			index.getX(t + 1),
			index.getX(t + 2)
		];
		if (ids.some((i) => partOf(fin, i) !== 0)) continue;
		const tri = ids.map(vert);
		const nz = tri.reduce((s, v) => s + v[iNor + 2], 0) / 3;
		if (o.sidesOnly && Math.abs(nz) < .3) continue;
		for (let poly of subdivide(tri)) {
			for (const f of limits) poly = clip(poly, f);
			if (poly.length < 3) continue;
			const vs = poly.map((v) => {
				const w = v.slice();
				const n = new THREE.Vector3(w[iNor], w[iNor + 1], w[iNor + 2]).normalize();
				w[iPos] += n.x * lift;
				w[iPos + 1] += n.y * lift;
				w[iPos + 2] += n.z * lift;
				w[iNor] = n.x;
				w[iNor + 1] = n.y;
				w[iNor + 2] = n.z;
				w[iFin] = o.part;
				w[iFin + 1] = o.weight(w[iPos], w[iPos + 1]);
				w[iFin + 2] = 0;
				return addVert(w);
			});
			for (let k = 1; k + 1 < vs.length; k++) tris.push(vs[0], vs[k], vs[k + 1]);
		}
	}
	if (!tris.length) return;
	const edgeUse = new Map();
	const ek = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;
	for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
		const e = ek(tris[t + k], tris[t + (k + 1) % 3]);
		edgeUse.set(e, (edgeUse.get(e) ?? 0) + 1);
	}
	const vOf = (i) => added[i - pos.count];
	const center = [
		0,
		0,
		0
	];
	for (const v of added) for (let k = 0; k < 3; k++) center[k] += v[iPos + k] / added.length;
	const flapTris = tris.length;
	for (let t = 0; t < flapTris; t += 3) for (let k = 0; k < 3; k++) {
		const a = tris[t + k];
		const b = tris[t + (k + 1) % 3];
		if (edgeUse.get(ek(a, b)) !== 1) continue;
		if (!o.rim(vOf(a)[iPos], vOf(a)[iPos + 1]) || !o.rim(vOf(b)[iPos], vOf(b)[iPos + 1])) continue;
		const rim = (i, depth) => {
			const w = vOf(i).slice();
			const n = new THREE.Vector3(w[iNor], w[iNor + 1], w[iNor + 2]);
			w[iPos] -= n.x * depth;
			w[iPos + 1] -= n.y * depth;
			w[iPos + 2] -= n.z * depth;
			const o = new THREE.Vector3(w[iPos] - center[0], w[iPos + 1] - center[1], 0).normalize();
			w[iNor] = o.x;
			w[iNor + 1] = o.y;
			w[iNor + 2] = 0;
			w[iFin + 2] = 1;
			return pos.count + added.push(w) - 1;
		};
		const [oa, ob, ia, ib] = [
			rim(a, 0),
			rim(b, 0),
			rim(a, thick),
			rim(b, thick)
		];
		tris.push(oa, ob, ib, oa, ib, ia);
	}
	const total = pos.count + added.length;
	attrs.forEach((a, n) => {
		const arr = new Float32Array(total * a.itemSize);
		for (let i = 0; i < pos.count; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = comp(a, i, k);
		added.forEach((v, j) => {
			for (let k = 0; k < a.itemSize; k++) arr[(pos.count + j) * a.itemSize + k] = v[offsets[n] + k];
		});
		geo.setAttribute(names[n], new THREE.BufferAttribute(arr, a.itemSize));
	});
	const idx = new Uint32Array(index.count + tris.length);
	for (let i = 0; i < index.count; i++) idx[i] = index.getX(i);
	idx.set(tris, index.count);
	geo.setIndex(new THREE.BufferAttribute(idx, 1));
	geo.computeBoundingSphere();
}
function addGillCover(geo, g, length) {
	const edgeX = (y) => lineX(g.edge, y);
	const hingeX = (y) => lineX(g.hinge, y);
	cutPlate(geo, {
		limits: [
			(x, y) => x - edgeX(y),
			(x, y) => hingeX(y) - x,
			(_x, y) => g.top - y,
			(_x, y) => y - g.bottom
		],
		part: 7,
		lift: .002 * length,
		thick: .004 * length,
		sidesOnly: true,
		weight: (x, y) => Math.max(0, Math.min(hingeX(y), g.pivotMax) - x) * THREE.MathUtils.smoothstep(g.top - y, 0, .02 * length),
		rim: (x, y) => Math.min(hingeX(y), g.pivotMax) - x > .006 * length && g.top - y > .004 * length,
		subdiv: {
			box: [
				Math.min(...g.edge.map((p) => p[1])),
				Math.max(...g.hinge.map((p) => p[1])),
				g.bottom,
				g.top
			],
			n: 2
		}
	});
}
function addJawPlate(geo, m, length) {
	const lip = m.lowerLip;
	const front = Math.max(...m.under.map((p) => p[0]));
	const x0 = m.lowerLip[0][0];
	const raise = (x) => .003 * (1 - THREE.MathUtils.smoothstep(x, x0, x0 + .025));
	cutPlate(geo, {
		limits: [
			(x, y) => lineXofX(lip, x) + raise(x) - y,
			(x, y) => y - lineXofX(m.under, x),
			(x) => x - m.joint[0],
			(x) => front - x
		],
		part: 8,
		lift: .0015 * length,
		thick: .003 * length,
		sidesOnly: false,
		weight: () => 1,
		rim: (x, y) => lineXofX(lip, x) + raise(x) - y < .0015 && x > m.joint[0] + .004
	});
}
function addUpperJawPlate(geo, m, length) {
	cutPlate(geo, {
		limits: m.close > 0 ? [(x, y) => polyInside(m.upper, x, y)] : [(x, y) => polyInside(m.upper, x, y), (x, y) => y - lipCut(m, x)],
		part: 9,
		lift: (m.close > 0 ? .0025 : .001) * length,
		thick: (m.close > 0 ? .003 : .0012) * length,
		sidesOnly: false,
		weight: () => 1,
		rim: (x, y) => Math.hypot(x - m.upperPivot[0], y - m.upperPivot[1]) > .004,
		subdiv: {
			box: [
				Math.min(...m.upper.map((p) => p[0])),
				Math.max(...m.upper.map((p) => p[0])),
				Math.min(...m.upper.map((p) => p[1])),
				Math.max(...m.upper.map((p) => p[1]))
			],
			n: m.close > 0 ? 3 : 2
		}
	});
}
var partOf = (fin, i) => Math.round(fin.getX(i));
var isFace = (fin, i) => fin.getZ(i) < -.5;
function padAttr(at, n) {
	const out = new Float32Array(at.count * n);
	for (let i = 0; i < at.count; i++) for (let c = 0; c < Math.min(n, at.itemSize); c++) out[i * n + c] = at.getComponent(i, c);
	return new THREE.BufferAttribute(out, n);
}
function fixFinEdges(geo, texHeight) {
	const fin = geo.getAttribute("_fin");
	const uv = geo.getAttribute("uv");
	if (!fin || !uv) return;
	let bodyV = 0;
	for (let i = 0; i < uv.count; i++) if (partOf(fin, i) === 0 && !isFace(fin, i)) bodyV = Math.max(bodyV, uv.getY(i));
	const minV = bodyV + 4 / texHeight;
	const maxV = bodyV - 1 / texHeight;
	for (let i = 0; i < uv.count; i++) {
		const p = partOf(fin, i);
		if (p !== 0 && p !== 6 && p !== 7 && uv.getY(i) < minV) uv.setY(i, minV);
		if (p === 0 && uv.getY(i) > maxV && !isFace(fin, i)) uv.setY(i, maxV);
	}
	uv.needsUpdate = true;
}
function finLayout(geo) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	const index = geo.getIndex();
	if (!fin || !pos || !index) return null;
	let x0 = Infinity;
	let x1 = -Infinity;
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		x0 = Math.min(x0, pos.getX(i));
		x1 = Math.max(x1, pos.getX(i));
	}
	const N = 100;
	const top = new Float32Array(N).fill(-Infinity);
	const bottom = new Float32Array(N).fill(Infinity);
	const bin = (x) => THREE.MathUtils.clamp(Math.floor((x - x0) / (x1 - x0) * N), 0, 99);
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const b = bin(pos.getX(i));
		top[b] = Math.max(top[b], pos.getY(i));
		bottom[b] = Math.min(bottom[b], pos.getY(i));
	}
	for (const arr of [top, bottom]) {
		const filled = [...arr.keys()].filter((k) => Number.isFinite(arr[k]));
		if (!filled.length) continue;
		for (let k = 0; k < N; k++) {
			if (Number.isFinite(arr[k])) continue;
			const a = filled.filter((j) => j < k).pop();
			const b = filled.find((j) => j > k);
			arr[k] = a === void 0 ? arr[b] : b === void 0 ? arr[a] : arr[a] + (arr[b] - arr[a]) * (k - a) / (b - a);
		}
	}
	const bodyAt = (x, upper) => {
		const b = bin(x);
		let y = upper ? Infinity : -Infinity;
		for (let k = Math.max(0, b - 1); k <= Math.min(99, b + 1); k++) {
			if (upper && Number.isFinite(top[k])) y = Math.min(y, top[k]);
			if (!upper && Number.isFinite(bottom[k])) y = Math.max(y, bottom[k]);
		}
		return y;
	};
	let bodyTop = -Infinity;
	let bodyBottom = Infinity;
	for (let k = 0; k < N; k++) {
		if (Number.isFinite(top[k])) bodyTop = Math.max(bodyTop, top[k]);
		if (Number.isFinite(bottom[k])) bodyBottom = Math.min(bodyBottom, bottom[k]);
	}
	const bodyMid = (bodyTop + bodyBottom) / 2;
	const parent = new Int32Array(pos.count).map((_, i) => i);
	const root = (i) => parent[i] === i ? i : parent[i] = root(parent[i]);
	for (let t = 0; t < index.count; t += 3) {
		const a = index.getX(t);
		if (partOf(fin, a) === 0) continue;
		parent[root(index.getX(t + 1))] = root(a);
		parent[root(index.getX(t + 2))] = root(a);
	}
	const plates = new Map();
	for (let i = 0; i < pos.count; i++) {
		const p = partOf(fin, i);
		if (p !== 1 && p !== 2) continue;
		const r = root(i);
		if (!plates.has(r)) plates.set(r, []);
		plates.get(r).push(i);
	}
	return {
		x0,
		x1,
		bodyAt,
		bodyMid,
		plates: [...plates.values()]
	};
}
var HORN_FRONT = new Set(["kawahagi", "umazurahagi"].filter(() => true));
function markFrontHorn(geo) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	const layout = finLayout(geo);
	if (!fin || !layout) return;
	let best = null;
	let bestX = -Infinity;
	for (const vs of layout.plates) {
		let ymin = Infinity;
		let xmax = -Infinity;
		for (const i of vs) {
			ymin = Math.min(ymin, pos.getY(i));
			xmax = Math.max(xmax, pos.getX(i));
		}
		if (ymin > layout.bodyMid && xmax > bestX) {
			bestX = xmax;
			best = vs;
		}
	}
	if (!best) return;
	for (const i of best) fin.setY(i, -1);
	fin.needsUpdate = true;
}
var GAMING = new Set(["gamingchinanago"]);
var NO_MOUTH = new Set([
	"jinmengyo",
	"tatsunootoshigo",
	"hakofugu",
	"pandacory",
	"sterbai",
	"fueyakko",
	"otocinclus",
	"kamatsuka",
	"shimadojou",
	"tsunodashi",
	"bristlenose",
	"sayori",
	"akaei",
	"chibidai"
]);
var FIN_NEAREST = new Set([
	"discus_blue",
	"discus_red",
	"discus_turq",
	"plush_turq",
	"plush_blue",
	"discus_pigeon",
	"angelfish",
	"tsubameuo",
	"fueyakko",
	"tatejima",
	"kiirohagi",
	"togecho",
	"tsunodashi"
]);
var FIN_ROOT = .012;
function bodySignedDistance(geo) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!fin || !pos) return null;
	let x0 = Infinity;
	let x1 = -Infinity;
	let y0 = Infinity;
	let y1 = -Infinity;
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		x0 = Math.min(x0, pos.getX(i));
		x1 = Math.max(x1, pos.getX(i));
		y0 = Math.min(y0, pos.getY(i));
		y1 = Math.max(y1, pos.getY(i));
	}
	if (!(x1 > x0)) return null;
	const cx = (x0 + x1) / 2;
	const cy = (y0 + y1) / 2;
	const NB = 720;
	const ring = new Array(NB).fill(null);
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const x = pos.getX(i);
		const y = pos.getY(i);
		const b = Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) / (2 * Math.PI) * NB) % NB;
		const r = Math.hypot(x - cx, y - cy);
		if (!ring[b] || ring[b][2] < r) ring[b] = [
			x,
			y,
			r
		];
	}
	const poly = ring.filter((p) => !!p);
	if (poly.length < 3) return null;
	return (x, y) => {
		let inside = false;
		let best = Infinity;
		for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
			const [ax, ay] = poly[j];
			const [bx, by] = poly[i];
			if (by > y !== ay > y && x < (ax - bx) * (y - by) / (ay - by) + bx) inside = !inside;
			const dx = bx - ax;
			const dy = by - ay;
			const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
			best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
		}
		return inside ? -best : best;
	};
}
function splitFinsAtBody(geo, sd, length) {
	const index = geo.getIndex();
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!index || !fin || !pos) return;
	const isRim = (i) => {
		const p = partOf(fin, i);
		return p === 1 || p === 2;
	};
	const eps = 5e-4 * length;
	const s = new Float32Array(pos.count);
	for (let i = 0; i < pos.count; i++) if (isRim(i)) s[i] = sd(pos.getX(i), pos.getY(i));
	const sign = (i) => Math.abs(s[i]) < eps ? 0 : Math.sign(s[i]);
	const names = Object.keys(geo.attributes);
	const src = names.map((n) => geo.getAttribute(n));
	const n0 = pos.count;
	const extra = src.map(() => []);
	const cuts = new Map();
	const cut = (a, b) => {
		const key = a < b ? `${a}_${b}` : `${b}_${a}`;
		let m = cuts.get(key);
		if (m !== void 0) return m;
		const ax = pos.getX(a);
		const ay = pos.getY(a);
		const bx = pos.getX(b);
		const by = pos.getY(b);
		let lo = 0;
		let hi = 1;
		const sa = Math.sign(s[a]);
		for (let k = 0; k < 24; k++) {
			const f = (lo + hi) / 2;
			if (Math.sign(sd(ax + (bx - ax) * f, ay + (by - ay) * f)) === sa) lo = f;
			else hi = f;
		}
		const f = (lo + hi) / 2;
		m = n0 + cuts.size;
		cuts.set(key, m);
		src.forEach((at, j) => {
			for (let k = 0; k < at.itemSize; k++) {
				const va = at.getComponent(a, k);
				extra[j].push(va + (at.getComponent(b, k) - va) * f);
			}
		});
		return m;
	};
	const groups = geo.groups.length ? geo.groups.map((g) => ({ ...g })) : [{
		start: 0,
		count: index.count,
		materialIndex: 0
	}];
	const out = [];
	const newGroups = [];
	for (const g of groups) {
		const start = out.length;
		for (let t = g.start; t < g.start + g.count; t += 3) {
			const v = [
				index.getX(t),
				index.getX(t + 1),
				index.getX(t + 2)
			];
			const sg = v.map(sign);
			if (!v.every(isRim) || !sg.includes(1) || !sg.includes(-1)) {
				out.push(v[0], v[1], v[2]);
				continue;
			}
			const ring = [];
			const zero = [];
			for (let k = 0; k < 3; k++) {
				const a = v[k];
				const b = v[(k + 1) % 3];
				if (sg[k] === 0) zero.push(ring.length);
				ring.push(a);
				if (sg[k] * sg[(k + 1) % 3] < 0) {
					zero.push(ring.length);
					ring.push(cut(a, b));
				}
			}
			if (zero.length !== 2) {
				out.push(v[0], v[1], v[2]);
				continue;
			}
			const [z1, z2] = zero;
			for (const [from, to] of [[z1, z2], [z2, z1 + ring.length]]) {
				const piece = [];
				for (let k = from; k <= to; k++) piece.push(ring[k % ring.length]);
				for (let k = 1; k + 1 < piece.length; k++) out.push(piece[0], piece[k], piece[k + 1]);
			}
		}
		newGroups.push({
			start,
			count: out.length - start,
			materialIndex: g.materialIndex
		});
	}
	if (!cuts.size) return;
	const total = n0 + cuts.size;
	names.forEach((n, j) => {
		const at = src[j];
		const arr = new Float32Array(total * at.itemSize);
		for (let i = 0; i < n0; i++) for (let k = 0; k < at.itemSize; k++) arr[i * at.itemSize + k] = at.getComponent(i, k);
		arr.set(extra[j], n0 * at.itemSize);
		geo.setAttribute(n, new THREE.BufferAttribute(arr, at.itemSize));
	});
	geo.setIndex(new THREE.BufferAttribute(total > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
	const hadGroups = geo.groups.length > 0;
	geo.clearGroups();
	if (hadGroups) for (const g of newGroups) geo.addGroup(g.start, g.count, g.materialIndex);
	geo.computeBoundingSphere();
}
function tailOnlyFlutter(geo) {
	const fin = geo.getAttribute("_fin");
	const fl = geo.getAttribute("flutter");
	if (!fin || !fl) return;
	for (let i = 0; i < fl.count; i++) if (partOf(fin, i) !== 3) fl.setX(i, 0);
	fl.needsUpdate = true;
}
function addFlutterWeights(geo, nearestRoot = -1) {
	const fin = geo.getAttribute("_fin");
	const pos = geo.getAttribute("position");
	if (!fin || !pos) return;
	const own = geo.getAttribute("_flutter");
	if (own) {
		const hh = new Float32Array(pos.count);
		for (let i = 0; i < pos.count; i++) if (partOf(fin, i) !== 0) hh[i] = own.getX(i) * .01 + 1e-4;
		geo.setAttribute("flutter", own);
		geo.setAttribute("finH", new THREE.BufferAttribute(hh, 1));
		return;
	}
	const w = new Float32Array(pos.count * 3);
	const h = new Float32Array(pos.count);
	for (let i = 0; i < pos.count; i++) if (partOf(fin, i) === 4) w[i * 3] = fin.getY(i);
	const layout = finLayout(geo);
	if (layout) {
		const { x0, bodyAt, bodyMid, plates } = layout;
		const sd = nearestRoot >= 0 ? bodySignedDistance(geo) : null;
		const cx = plates.map((vs) => vs.reduce((s, i) => s + pos.getX(i), 0) / vs.length);
		const rank = cx.map((x) => cx.filter((o) => o > x).length);
		plates.forEach((vs, n) => {
			let ymin = Infinity;
			let ymax = -Infinity;
			let xmin = Infinity;
			let xmax = -Infinity;
			for (const i of vs) {
				ymin = Math.min(ymin, pos.getY(i));
				ymax = Math.max(ymax, pos.getY(i));
				xmin = Math.min(xmin, pos.getX(i));
				xmax = Math.max(xmax, pos.getX(i));
			}
			let upper = ymin > bodyMid;
			let lower = ymax < bodyMid;
			if (!upper && !lower && (xmin + xmax) / 2 > x0 + .15 * (layout.x1 - x0)) {
				upper = vs.reduce((s, i) => s + pos.getY(i), 0) / vs.length > bodyMid;
				lower = !upper;
			}
			const d = vs.map((i) => {
				const x = pos.getX(i);
				const y = pos.getY(i);
				if (sd && (upper || lower)) return Math.max(0, sd(x, y) - nearestRoot);
				const v = upper ? y - bodyAt(x, true) : lower ? bodyAt(x, false) - y : x0 - x;
				return Number.isFinite(v) ? Math.max(0, v) : 0;
			});
			const far = Math.max(...d);
			if (far <= 0) return;
			if (vs.some((i) => fin.getY(i) < -.5)) return;
			const id = upper || lower ? (rank[n] + 1) * .618034 % 1 : -1;
			vs.forEach((i, k) => {
				w[i * 3] = d[k] / far;
				w[i * 3 + 1] = xmax > xmin ? (xmax - pos.getX(i)) / (xmax - xmin) : 0;
				w[i * 3 + 2] = id;
				if (upper || lower) h[i] = upper ? d[k] : -d[k];
			});
		});
	}
	geo.setAttribute("flutter", new THREE.BufferAttribute(w, 3));
	geo.setAttribute("finH", new THREE.BufferAttribute(h, 1));
}
function reshapeEnd(geo, dir, R, grow, want) {
	const pos = geo.getAttribute("position");
	const nor = geo.getAttribute("normal");
	const fin = geo.getAttribute("_fin");
	if (!pos || !nor || !fin) return;
	let tip = -Infinity;
	for (let i = 0; i < pos.count; i++) if (partOf(fin, i) === 0) tip = Math.max(tip, dir * pos.getX(i));
	const dxOf = (i) => tip - dir * pos.getX(i);
	const key = (dx) => Math.round(dx / R * 2e3);
	const rings = new Map();
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const dx = dxOf(i);
		if (dx > 2 * R) continue;
		const k = key(dx);
		rings.set(k, Math.max(rings.get(k) ?? 0, Math.abs(pos.getZ(i))));
	}
	const ks = [...rings.keys()].sort((a, b) => a - b);
	const kR = key(R);
	const a = ks.filter((k) => k <= kR).pop();
	const b = ks.find((k) => k >= kR);
	if (a === void 0 || b === void 0) return;
	const wR = a === b ? rings.get(a) : rings.get(a) + (rings.get(b) - rings.get(a)) * (kR - a) / (b - a);
	if (wR <= 0) return;
	for (let i = 0; i < pos.count; i++) {
		if (partOf(fin, i) !== 0) continue;
		const dx = dxOf(i);
		if (dx >= R) continue;
		const h = rings.get(key(dx)) ?? 0;
		if (h <= 0) continue;
		const s = grow ? Math.max(1, want(dx, wR) / h) : Math.min(1, want(dx, wR) / h);
		if (s === 1) continue;
		pos.setZ(i, pos.getZ(i) * s);
		const n = new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i) / s).normalize();
		nor.setXYZ(i, n.x, n.y, n.z);
	}
	pos.needsUpdate = true;
	nor.needsUpdate = true;
}
function roundSnout(geo, length) {
	const R = .04 * length;
	reshapeEnd(geo, 1, R, true, (dx, wR) => wR * Math.sqrt(dx / R));
}
function thinTailEnd(geo, length) {
	const R = .09 * length;
	reshapeEnd(geo, -1, R, false, (dx, wR) => wR * (.1 + .9 * THREE.MathUtils.smoothstep(dx, 0, R)));
}
function reachTailIntoBody(geo, length) {
	const layout = finLayout(geo);
	const pos = geo.getAttribute("position");
	if (!layout || !pos) return;
	const want = layout.x0 + .01 * length;
	for (const vs of layout.plates) {
		let xmin = Infinity;
		let xmax = -Infinity;
		for (const i of vs) {
			xmin = Math.min(xmin, pos.getX(i));
			xmax = Math.max(xmax, pos.getX(i));
		}
		if (xmin >= layout.x0 - .01 * length || xmax >= want) continue;
		for (const i of vs) if (pos.getX(i) > xmax - .002 * length) pos.setX(i, pos.getX(i) + want - xmax);
		pos.needsUpdate = true;
	}
}
function morph(src, w, h, r, grow) {
	const tmp = new Uint8Array(w * h);
	const out = new Uint8Array(w * h);
	const want = grow ? 1 : 0;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		let v = !grow && (x < r || x >= w - r) ? 0 : 1 - want;
		for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && v !== want; k++) if (src[y * w + k] === want) v = want;
		tmp[y * w + x] = v;
	}
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		let v = !grow && (y < r || y >= h - r) ? 0 : 1 - want;
		for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && v !== want; k++) if (tmp[k * w + x] === want) v = want;
		out[y * w + x] = v;
	}
	return out;
}
function fillTailPlate(px, W, box, inv, cu, layout, length, taper = 0, tailJoin = false, finSmooth = false) {
	const { u0, u1, v0, v1 } = box;
	if (finSmooth && tailJoin) return;
	const w = u1 - u0 + 1;
	const h = v1 - v0 + 1;
	if (w < 4 || h < 4) return;
	const at = (x, y) => ((v0 + y) * W + u0 + x) * 4;
	const solid = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) solid[y * w + x] = px[at(x, y) + 3] >= 128 ? 1 : 0;
	const perM = Math.hypot(cu.x, cu.y);
	const r = THREE.MathUtils.clamp(Math.round(.004 * length * perM), 2, 6);
	const closed = morph(morph(solid, w, h, r, true), w, h, r, false);
	const outside = new Uint8Array(w * h);
	const stack = [];
	const push = (i) => {
		if (!outside[i] && !closed[i] && !solid[i]) {
			outside[i] = 1;
			stack.push(i);
		}
	};
	for (let x = 0; x < w; x++) {
		push(x);
		push((h - 1) * w + x);
	}
	for (let y = 0; y < h; y++) {
		push(y * w);
		push(y * w + w - 1);
	}
	while (stack.length) {
		const i = stack.pop();
		const x = i % w;
		const y = (i - x) / w;
		if (x > 0) push(i - 1);
		if (x < w - 1) push(i + 1);
		if (y > 0) push(i - w);
		if (y < h - 1) push(i + w);
	}
	const S = new Float64Array((w + 1) * (h + 1) * 4);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const o = ((y + 1) * (w + 1) + x + 1) * 4;
		const a = ((y + 1) * (w + 1) + x) * 4;
		const b = (y * (w + 1) + x + 1) * 4;
		const c = (y * (w + 1) + x) * 4;
		const k = at(x, y);
		const s = solid[y * w + x];
		for (let ch = 0; ch < 4; ch++) S[o + ch] = (ch < 3 ? px[k + ch] * s : s) + S[a + ch] + S[b + ch] - S[c + ch];
	}
	const boxSum = (x, y, R, ch) => {
		const xa = Math.max(0, x - R), xb = Math.min(w, x + R + 1), ya = Math.max(0, y - R), yb = Math.min(h, y + R + 1);
		const I = (xx, yy) => S[(yy * (w + 1) + xx) * 4 + ch];
		return I(xb, yb) - I(xa, yb) - I(xb, ya) + I(xa, ya);
	};
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = y * w + x;
		if (solid[i] || !closed[i] && outside[i]) continue;
		let R = r + 2;
		let n = boxSum(x, y, R, 3);
		while (n < 1 && R < 64) n = boxSum(x, y, R *= 2, 3);
		if (n < 1) continue;
		const k = at(x, y);
		for (let ch = 0; ch < 3; ch++) px[k + ch] = boxSum(x, y, R, ch) / n * .88;
		px[k + 3] = 255;
		solid[i] = 1;
	}
	if (tailJoin) return;
	const { x0, bodyAt } = layout;
	const xIn = x0 + .01 * length;
	const yTop = bodyAt(xIn, true);
	const yBot = bodyAt(xIn, false);
	if (!Number.isFinite(yTop) || !Number.isFinite(yBot)) return;
	const margin = .015 * length;
	const p = new THREE.Vector3();
	const dir = cu.x > 0 ? 1 : -1;
	for (let y = 0; y < h; y++) {
		p.set(u0 + w / 2, v0 + y, 1).applyMatrix3(inv);
		const yr = p.y;
		if (yr > yTop + margin || yr < yBot - margin) continue;
		const offBody = yr > yTop || yr < yBot;
		const xEnd = offBody ? x0 : xIn;
		const maxGap = (offBody ? .012 : .03) * length;
		let last = -1;
		let lastX = -Infinity;
		for (let n = 0; n < w; n++) {
			const x = dir > 0 ? n : w - 1 - n;
			p.set(u0 + x, v0 + y, 1).applyMatrix3(inv);
			if (p.x > xEnd) break;
			if (solid[y * w + x]) {
				const xb = x - 3 * dir;
				last = xb >= 0 && xb < w && solid[y * w + xb] ? xb : x;
				lastX = p.x;
				continue;
			}
			if (last < 0 || p.x < x0 - .03 * length || xEnd - lastX > maxGap) continue;
			const k = at(x, y);
			const kf = at(last, y);
			px[k] = px[kf];
			px[k + 1] = px[kf + 1];
			px[k + 2] = px[kf + 2];
			px[k + 3] = 255;
			solid[y * w + x] = 1;
		}
	}
	const inset = .004 * length;
	const ys = new Float64Array(h);
	for (let x = 0; x < w; x++) {
		p.set(u0 + x, v0 + h / 2, 1).applyMatrix3(inv);
		const xc = p.x;
		if (xc < x0) continue;
		for (let y = 0; y < h; y++) ys[y] = p.set(u0 + x, v0 + y, 1).applyMatrix3(inv).y;
		for (const up of [true, false]) {
			const surf = bodyAt(xc, up);
			if (!Number.isFinite(surf)) continue;
			let best = -1;
			for (let y = 0; y < h; y++) {
				if (!solid[y * w + x] || (up ? ys[y] <= surf : ys[y] >= surf)) continue;
				if (best < 0 || (up ? ys[y] < ys[best] : ys[y] > ys[best])) best = y;
			}
			if (best < 0 || Math.abs(ys[best] - surf) > .015 * length) continue;
			const away = up === ys[Math.min(h - 1, best + 1)] > ys[best] ? 1 : -1;
			const yf = THREE.MathUtils.clamp(best + 3 * away, 0, h - 1);
			const kf = at(x, solid[yf * w + x] ? yf : best);
			const lim = up ? surf - inset : surf + inset;
			for (let y = 0; y < h; y++) {
				if (solid[y * w + x]) continue;
				const yy = ys[y];
				if (up ? yy >= ys[best] || yy < lim : yy <= ys[best] || yy > lim) continue;
				const k = at(x, y);
				px[k] = px[kf];
				px[k + 1] = px[kf + 1];
				px[k + 2] = px[kf + 2];
				px[k + 3] = 255;
			}
		}
	}
	if (taper > 0) {
		const yT = bodyAt(x0 + .005 * length, true);
		const yB = bodyAt(x0 + .005 * length, false);
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const k = at(x, y);
			if (px[k + 3] === 0) continue;
			p.set(u0 + x, v0 + y, 1).applyMatrix3(inv);
			const room = taper * Math.max(0, x0 - p.x);
			if (p.y - yT > room || yB - p.y > room) px[k + 3] = 0;
		}
	}
}
function fillFinBases(geo, map, length, minV, tailTaper = 0, tailJoin = false, finSmooth = false) {
	const fin = geo.getAttribute("_fin");
	const uv = geo.getAttribute("uv");
	const pos = geo.getAttribute("position");
	const index = geo.getIndex();
	const img = map.image;
	if (!fin || !uv || !pos || !index || !img?.width) return map;
	const W = img.width;
	const H = img.height;
	const canvas = document.createElement("canvas");
	canvas.width = W;
	canvas.height = H;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return map;
	ctx.drawImage(img, 0, 0);
	const data = ctx.getImageData(0, 0, W, H);
	const px = data.data;
	const layout = finLayout(geo);
	if (!layout) return map;
	const { x0, x1, bodyAt, bodyMid, plates } = layout;
	const inset = .006 * length;
	const maxGap = .01 * length;
	for (const vs of plates) {
		let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, su = 0, sxu = 0, syu = 0, sv = 0, sxv = 0, syv = 0;
		let xmin = Infinity, ymin = Infinity, ymax = -Infinity, umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
		for (const i of vs) {
			const x = pos.getX(i), y = pos.getY(i), u = uv.getX(i) * W, v = uv.getY(i) * H;
			sx += x;
			sy += y;
			sxx += x * x;
			sxy += x * y;
			syy += y * y;
			su += u;
			sxu += x * u;
			syu += y * u;
			sv += v;
			sxv += x * v;
			syv += y * v;
			xmin = Math.min(xmin, x);
			ymin = Math.min(ymin, y);
			ymax = Math.max(ymax, y);
			umin = Math.min(umin, u);
			umax = Math.max(umax, u);
			vmin = Math.min(vmin, v);
			vmax = Math.max(vmax, v);
		}
		const m = new THREE.Matrix3().set(sxx, sxy, sx, sxy, syy, sy, sx, sy, vs.length);
		if (Math.abs(m.determinant()) < 1e-12) continue;
		m.invert();
		const cu = new THREE.Vector3(sxu, syu, su).applyMatrix3(m);
		const cv = new THREE.Vector3(sxv, syv, sv).applyMatrix3(m);
		const inv = new THREE.Matrix3().set(cu.x, cu.y, cu.z, cv.x, cv.y, cv.z, 0, 0, 1);
		if (Math.abs(inv.determinant()) < 1e-12) continue;
		inv.invert();
		const p = new THREE.Vector3();
		const v0 = Math.max(Math.ceil(vmin), Math.ceil(minV * H));
		const v1 = Math.min(Math.floor(vmax), H - 1);
		if (xmin < x0 - .01 * length) {
			fillTailPlate(px, W, {
				u0: Math.max(0, Math.ceil(umin)),
				u1: Math.min(W - 1, Math.floor(umax)),
				v0,
				v1
			}, inv, cu, layout, length, tailTaper, tailJoin, finSmooth);
			continue;
		}
		const upper = ymin > bodyMid;
		if (!upper && ymax > bodyMid) continue;
		for (let u = Math.max(0, Math.ceil(umin)); u <= Math.min(W - 1, Math.floor(umax)); u++) {
			let vo = -1;
			if (upper) {
				for (let v = v1; v >= v0 && vo < 0; v--) if (px[(v * W + u) * 4 + 3] >= 128) vo = v;
			} else for (let v = v0; v <= v1 && vo < 0; v++) if (px[(v * W + u) * 4 + 3] >= 128) vo = v;
			if (vo < 0) continue;
			p.set(u, vo, 1).applyMatrix3(inv);
			if (p.x < x0 || p.x > x1) continue;
			const yIn = upper ? bodyAt(p.x, true) - inset : bodyAt(p.x, false) + inset;
			if (!Number.isFinite(yIn)) continue;
			if ((upper ? p.y - yIn : yIn - p.y) > inset + maxGap) continue;
			const vIn = Math.round(cv.x * p.x + cv.y * yIn + cv.z);
			const c = (THREE.MathUtils.clamp(upper ? vo - 3 : vo + 3, v0, v1) * W + u) * 4;
			const r = px[c];
			const g = px[c + 1];
			const b = px[c + 2];
			const a0 = upper ? vo + 1 : Math.max(vIn, v0);
			const a1 = upper ? Math.min(vIn, v1) : vo - 1;
			for (let v = a0; v <= a1; v++) {
				const k = (v * W + u) * 4;
				px[k] = r;
				px[k + 1] = g;
				px[k + 2] = b;
				px[k + 3] = 255;
			}
		}
	}
	ctx.putImageData(data, 0, 0);
	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = map.colorSpace;
	tex.flipY = map.flipY;
	tex.wrapS = map.wrapS;
	tex.wrapT = map.wrapT;
	tex.anisotropy = map.anisotropy;
	map.dispose();
	return tex;
}

// ====================================================================================================
// 6. Loading and building
// loadPhotoFish reads the glb files; buildPhotoFish makes one fish mesh (with a light version for distance).
// ====================================================================================================
async function loadPhotoFish(base = `/fish/`, pick = {}) {
	const loader = new GLTFLoader();
	const want = Object.entries(FILES).filter(([id]) => (!pick.only || pick.only.includes(id)) && !pick.skip?.includes(id));
	const lo = pick.lo === false ? null : "_lo";
	await Promise.all(want.map(async ([id, file]) => {
		await loadOne(loader, base, id, file, lo);
		if (pick.fixed !== false) await loadOne(loader, base, id, file, FIXED_SUFFIX, id + FIXED_SUFFIX + "_fixed", true, true);
	}));
}
var urlOf = (base, name) => typeof base === "string" ? base + name : base(name);
var FISH_V2_REBUILT = new Set([
	"aji",
	"katakuchi",
	"suzuki"
]);
var RIGID_BEND = { taiyaki: .45 };
[...FISH_V2_REBUILT];
function photoFishFiles() {
	return { ...FILES };
}
var FIXED_SUFFIX = "_lo3";
var OWN_FIXED_TEXTURE = new Set(["seabass"]);
async function loadOne(loader, base, id, file, loSuffix = "_lo", key = id, needLo = false, fixed = false) {
	try {
		const hi0 = fixed ? null : first(await loader.loadAsync(urlOf(base, `${file}.glb`)));
		if (!fixed && !hi0) return;
		const lo0 = loSuffix === null ? null : await loader.loadAsync(urlOf(base, `${file}${loSuffix}.glb`)).then(first, () => null);
		if ((needLo || fixed) && !lo0) return;
		const hi = fixed ? lo0 : hi0;
		const lo = fixed ? null : lo0;
		const fileTris = {
			hi: triCount(hi.geometry),
			lo: lo ? triCount(lo.geometry) : 0
		};
		const swim = hi.userData.swim;
		if (GAMING.has(id)) swim.gaming = true;
		const tk = FISH_V2_REBUILT.has(file) && urlOf(base, `${file}.glb`).includes("/v2/") ? id + "@v2" : id;
		const shared = fixed && !OWN_FIXED_TEXTURE.has(tk) ? assets.get(id)?.map ?? null : null;
		const photo = shared ?? hi.material.map;
		if (!photo) return;
		const texHeight = photo.image?.height ?? 640;
		let bodyV = 0;
		const fin = hi.geometry.getAttribute("_fin");
		const uvs = hi.geometry.getAttribute("uv");
		if (fin && uvs) {
			for (let i = 0; i < uvs.count; i++) if (partOf(fin, i) === 0 && !isFace(fin, i)) bodyV = Math.max(bodyV, uvs.getY(i));
		}
		const crafted = !!swim.crafted;
		const map = shared ?? (crafted ? photo : fillFinBases(hi.geometry, photo, swim.length, bodyV + 4 / texHeight, TAIL_TAPER[tk] ?? 0, !!swim.tailJoin, !!swim.finSmooth));
		const mouth = fixed || NO_MOUTH.has(tk) ? null : swim.mouth ?? MOUTHS[tk] ?? null;
		for (const g of lo ? [hi.geometry, lo.geometry] : [hi.geometry]) {
			if (!crafted) {
				fixFinEdges(g, texHeight);
				if ((!fixed || g !== hi.geometry) && !swim.humanHead) roundSnout(g, swim.length);
				thinTailEnd(g, swim.length);
				reachTailIntoBody(g, swim.length);
			}
			const root = FIN_NEAREST.has(tk) ? FIN_ROOT * swim.length : -1;
			if (root >= 0) {
				const sd = bodySignedDistance(g);
				if (sd) splitFinsAtBody(g, (x, y) => sd(x, y) - root, swim.length);
			}
			if (HORN_FRONT.has(tk.replace(/@v2$/, ""))) markFrontHorn(g);
			addFlutterWeights(g, root);
		}
		if (fixed) tailOnlyFlutter(hi.geometry);
		const gill = fixed ? null : swim.gill ?? GILLS[tk] ?? null;
		if (gill && !crafted) {
			addGillCover(hi.geometry, gill, swim.length);
			if (lo) addGillCover(lo.geometry, gill, swim.length);
		}
		if (crafted) for (const g of lo ? [hi.geometry, lo.geometry] : [hi.geometry]) {
			const j = g.getAttribute("_jaw");
			if (j) g.setAttribute("jaw", j);
			else addJawWeights(g, null);
			const pu = g.getAttribute("_puv");
			if (pu) g.setAttribute("pectUV", pu.itemSize === 4 ? pu : padAttr(pu, 4));
		}
		if (mouth && !crafted) {
			if (mouth.close === 0) {
				if (!swim.snoutKeep) flattenAhead(hi.geometry, mouth, swim.length);
				if (lo && !swim.snoutKeep) flattenAhead(lo.geometry, mouth, swim.length);
				splitAtLip(hi.geometry, mouth);
				if (lo) splitAtLip(lo.geometry, mouth);
			}
			if (!swim.jawSingle) addJawPlate(hi.geometry, mouth, swim.length);
			if (mouth.close > 0) addUpperJawPlate(hi.geometry, mouth, swim.length);
			if (lo) {
				if (!swim.jawSingle) addJawPlate(lo.geometry, mouth, swim.length);
				if (mouth.close > 0) addUpperJawPlate(lo.geometry, mouth, swim.length);
			}
			if (swim.mouthTipKeep && mouth.close === 0) for (const g of lo ? [hi.geometry, lo.geometry] : [hi.geometry]) roundUpperTip(g, mouth, swim.length);
		}
		if (!crafted) {
			addJawWeights(hi.geometry, mouth);
			if (lo) addJawWeights(lo.geometry, mouth);
		}
		const still = fixed || STILL.has(tk) || !!swim.rigid;
		if (swim.rigid) swim.rigidBend = RIGID_BEND[id] ?? 0;
		const eye = still ? null : addEyePivots(hi.geometry);
		if (eye && lo) addEyePivots(lo.geometry);
		map.anisotropy = 4;
		map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
		let photos = null;
		const hf = HEAD_FILES[tk];
		if (hf) {
			const tl = new THREE.TextureLoader();
			const load = async (f) => {
				const t = await tl.loadAsync(urlOf(base, f));
				t.colorSpace = THREE.SRGBColorSpace;
				t.flipY = false;
				t.anisotropy = 4;
				t.needsUpdate = true;
				return t;
			};
			photos = await Promise.all([load(`${hf.file}_head.webp`), load(`${hf.file}_cover.webp`)]).then(([head, cover]) => ({
				head,
				cover
			}), () => null);
		}
		if (swim.blindSide) {
			const blind = await new THREE.TextureLoader().loadAsync(urlOf(base, `${hf?.file ?? FILES[tk] ?? tk}_blind.webp`)).then((t) => {
				t.colorSpace = THREE.SRGBColorSpace;
				t.flipY = false;
				t.anisotropy = 4;
				t.needsUpdate = true;
				return t;
			}, () => void 0);
			if (blind) photos = {
				...photos ?? {
					head: blankTexture(),
					cover: blankTexture(),
					headless: true
				},
				blind
			};
		}
		const [x0, z0, k] = swim.photo ?? [
			HEAD_PHOTO.x0,
			HEAD_PHOTO.z0,
			HEAD_PHOTO.k
		];
		const headMap = {
			x0,
			z0,
			k,
			box: hf?.box ?? [
				0,
				0,
				1,
				1
			]
		};
		const sub = FIN_SUBDIV[tk] ?? 0;
		if (sub) for (const g of lo ? [hi.geometry, lo.geometry] : [hi.geometry]) subdivideFin(g, 1, sub);
		if (!crafted) for (const g of lo ? [hi.geometry, lo.geometry] : [hi.geometry]) {
			addPectUV(g);
			subdivideFin(g, 4, g === hi.geometry && !fixed ? 2 : 1);
			const pb = PECT_BASE[tk];
			if (pb) hugPectBase(g, pb, swim.length);
			addPectFlat(g);
		}
		const foldMax = FOLD_MAX[tk] ?? 1.1;
		const glbUrl = urlOf(base, `${file}.glb`);
		const bite = swim.rigid && !fixed ? await loadBiteFill(id, hi.geometry, (f) => glbUrl.slice(0, glbUrl.lastIndexOf("/") + 1) + f) : null;
		assets.set(key, {
			hi: hi.geometry,
			lo: lo?.geometry ?? null,
			map,
			swim,
			gill,
			mouth,
			eye,
			photos,
			headMap,
			still,
			foldMax,
			fileTris,
			tailFlutter: fixed,
			bite
		});
	} catch {}
}
function first(gltf) {
	let mesh = null;
	gltf.scene.traverse((o) => {
		if (!mesh && o.isMesh) mesh = o;
	});
	return mesh;
}
var triCount = (g) => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
function photoFishInfo(id) {
	const a = assets.get(id);
	if (!a) return null;
	const img = a.map.image;
	return {
		hi: triCount(a.hi),
		lo: triCount(a.lo),
		file: a.fileTris,
		texture: `${img?.width ?? "?"}×${img?.height ?? "?"}`,
		swim: a.swim
	};
}
new THREE.Matrix4();
new THREE.Matrix4();
function buildBatchedFish(key, a, length, batches) {
	const root = new THREE.Group();
	const anchor = new THREE.Object3D();
	const s = length / a.swim.length;
	anchor.scale.setScalar(s);
	anchor.rotation.y = -Math.PI / 2;
	anchor.position.z = s * (.47 * a.swim.length - a.swim.snout);
	root.add(anchor);
	const m = {
		anchor,
		swim: new THREE.Vector4(0, 1, 0, 0),
		neck: new THREE.Vector4(0, .23, .43, 0),
		flut: new THREE.Vector4(0, 0, 0, 0),
		head: 1,
		power: 0,
		shade: 0
	};
	const batch = batches.get(key, a);
	batch.add(m);
	const env = a.swim.env ?? [
		.02,
		-.08,
		.16
	];
	const tipEnv = env[0] + env[1] + env[2];
	return {
		root,
		shadows: [batch.shadow],
		dispose() {
			batch.remove(m);
		},
		detail(_on) {},
		shade(opacity) {
			m.shade = opacity;
		},
		swim(phase, amp, bend = 0) {
			const k = a.swim.rigid ? a.swim.rigidBend ?? 0 : 1;
			m.swim.set(phase / (Math.PI * 2), k * amp / (a.swim.amp * tipEnv), k * THREE.MathUtils.clamp(bend, -4, 4) * s, 0);
		},
		lieOnFloor(_up) {},
		lookAtViewer(_amount) {},
		finMove(_clock, _tilt, _fold, _steer, _wobble = 0, _pect = 0, _whim = 0) {},
		mouth(_open) {},
		mouthMax: 0,
		gill(_open) {},
		flutter(clock, amp, flag = 0, seed = 0) {
			m.flut.set(clock, amp, flag, seed);
		},
		flex(neck, from, to, cBend, head, power = 0) {
			const k = a.swim.rigid ? a.swim.rigidBend ?? 0 : 1;
			m.neck.set(k * neck, from, to, k * THREE.MathUtils.clamp(cBend, -6, 6) * s);
			m.head = head;
			m.power = power;
		}
	};
}
var FACE_MOODS = [
	{
		w: 4,
		e: [
			0,
			0,
			.8,
			0,
			.15,
			0
		]
	},
	{
		w: 3,
		e: [
			0,
			0,
			.6,
			0,
			.85,
			0
		]
	},
	{
		w: 1.5,
		e: [
			0,
			0,
			.9,
			.3,
			0,
			0
		]
	},
	{
		w: 1.2,
		e: [
			0,
			0,
			0,
			0,
			.95,
			.45
		]
	},
	{
		w: .8,
		e: [
			.1,
			0,
			0,
			0,
			1,
			.1
		]
	},
	{
		w: .5,
		e: [
			0,
			0,
			0,
			.25,
			.8,
			.9
		]
	},
	{
		w: .5,
		e: [
			.35,
			0,
			0,
			0,
			1,
			0
		]
	},
	{
		w: .3,
		e: [
			0,
			.35,
			0,
			0,
			0,
			.65
		]
	}
];
var VOWELS = [
	[
		.85,
		0,
		0
	],
	[
		.25,
		0,
		.55
	],
	[
		.18,
		.8,
		0
	],
	[
		.45,
		0,
		.3
	],
	[
		.55,
		.5,
		0
	],
	[
		0,
		.1,
		0
	]
];
var pickMood = () => {
	let r = Math.random() * FACE_MOODS.reduce((a, m) => a + m.w, 0);
	for (let i = 0; i < FACE_MOODS.length; i++) if ((r -= FACE_MOODS[i].w) < 0) return i;
	return 0;
};
function humanFace(u) {
	const cur = [
		0,
		0,
		0,
		0,
		0,
		0
	];
	const mouth = [
		0,
		0,
		0
	];
	const seed = Math.random();
	const eyeSeed = 100 * Math.random();
	let last = -1;
	let mood = 0;
	let talking = false;
	let until = 0;
	let sylT = 0;
	let loud = 1;
	let stress = 0;
	let blinkAt = 0;
	let blinks = 1;
	let askedAt = -1e9;
	const tgM = [
		0,
		0,
		0
	];
	const f = {
		over: null,
		drive: null,
		asked(t) {
			askedAt = t;
		},
		update(t, asked) {
			const ex = u.uExpr.value;
			const ex2 = u.uExpr2.value;
			if (f.over) {
				const o = f.over;
				ex.set(o[0] ?? 0, o[1] ?? 0, o[2] ?? 0, o[3] ?? 0);
				ex2.set(o[4] ?? 0, o[5] ?? 0, eyeSeed, ex2.w);
				return;
			}
			const dt = last < 0 ? 0 : THREE.MathUtils.clamp(t - last, 0, .1);
			last = t;
			const dv = f.drive;
			if (dv) {
				if (dv.talk && !talking) sylT = t;
				talking = dv.talk;
				loud = dv.loud ?? .85;
				until = t + 1;
			} else if (until === 0 || t < until - 20) {
				talking = false;
				until = t + .5 + 2.5 * Math.random();
			} else if (t >= until) {
				talking = !talking;
				if (talking) {
					if (Math.random() < .7) mood = pickMood();
					loud = .65 + .35 * Math.random();
					until = t + 1.5 + 3.5 * Math.random();
					sylT = t;
				} else until = t + .6 + 2.4 * Math.random();
			}
			if (talking) {
				if (t >= sylT) {
					if (Math.random() < .14) {
						tgM[0] = .05;
						tgM[1] = .1;
						tgM[2] = 0;
						sylT = t + .15 + .3 * Math.random();
						stress = 0;
					} else {
						const v = VOWELS[Math.floor(Math.random() * VOWELS.length)];
						const a = loud * (.7 + .45 * Math.random());
						tgM[0] = Math.min(1, v[0] * a);
						tgM[1] = v[1];
						tgM[2] = v[2];
						sylT = t + .1 + .16 * Math.random();
						stress = v[0] > .5 && Math.random() < .3 ? 1 : 0;
					}
				}
			} else {
				tgM[0] = tgM[1] = tgM[2] = 0;
				stress = 0;
			}
			const km = 1 - Math.exp(-dt / .05);
			for (let i = 0; i < 3; i++) mouth[i] += (tgM[i] - mouth[i]) * km;
			const tg = dv ? dv.mood : FACE_MOODS[mood].e;
			const k = 1 - Math.exp(-dt / .3);
			for (let i = 0; i < 6; i++) cur[i] += (tg[i] - cur[i]) * k;
			const br = t - askedAt < 1.5 ? THREE.MathUtils.clamp(asked, 0, 1) : .35 * (.5 - .5 * Math.cos(2 * Math.PI * (t / 1.6 + seed)));
			const calm = talking ? .15 : 1;
			const open = Math.min(1, cur[0] + mouth[0] + calm * .35 * br);
			const pout = Math.min(1, Math.max(cur[1], mouth[1]) + calm * .5 * br * (1 - mouth[0]));
			const smile = Math.min(1, cur[2] + .6 * mouth[2]);
			const brow = Math.min(1, cur[4] + .35 * stress);
			if (t > blinkAt + .2 || t < blinkAt - 10) {
				if (blinks > 1) blinks--, blinkAt = t + .12;
				else blinks = Math.random() < .2 ? 2 : 1, blinkAt = t + 2 + 4 * Math.random();
			}
			const bl = t >= blinkAt && !dv?.stare ? Math.sin(Math.PI * (t - blinkAt) / .2) : 0;
			ex.set(open, pout, smile, Math.max(cur[3], bl));
			ex2.set(brow, cur[5] * (1 - .6 * mouth[2]), eyeSeed, ex2.w);
		}
	};
	return f;
}
var biteAssets = new Map();
function buildPhotoFish(id, length, batches, asset) {
	const a = asset ?? assets.get(id);
	if (!a) return null;
	if (batches) return buildBatchedFish(id, a, length, batches);
	const { material, uniforms } = swimMaterial(a);
	const root = new THREE.Group();
	const lod = new THREE.LOD();
	const s = length / a.swim.length;
	const mb = a.mouth ? MOUTH_BREATH[id] : void 0;
	const mbSeed = Math.random() * 97;
	let mouthAsked = 0;
	const setMouth = () => {
		if (!a.mouth) {
			uniforms.uMouth.value = 0;
			return;
		}
		if (!mb) {
			uniforms.uMouth.value = mouthAsked;
			return;
		}
		const max = a.mouth.close + .35;
		const pass = BREATH_PASS * max;
		const big = Math.max(0, (mouthAsked - pass) / (max - pass)) * max;
		const t = uniforms.uTime.value / mb[1] + mbSeed;
		const k = .8 + .2 * (.5 + .5 * Math.sin(Math.floor(t) * 2.39 + mbSeed));
		const open = mb[0] * k * (.5 - .5 * Math.cos(2 * Math.PI * t));
		uniforms.uMouth.value = Math.max(big, open);
		uniforms.uBreathe.value.x = mb[2] * k * (.5 - .5 * Math.cos(2 * Math.PI * t - .9));
	};
	const face = a.swim.humanHead ? humanFace(uniforms) : null;
	lod.scale.setScalar(s);
	lod.rotation.y = -Math.PI / 2;
	lod.position.z = s * (.47 * a.swim.length - a.swim.snout);
	const shadeU = {
		...uniforms,
		uShade: { value: 0 },
		uShadeColor: { value: new THREE.Color(397332) }
	};
	const shadowMat = shadowMaterial(a.map, shadeU);
	const shadows = [];
	const biteU = a.bite ? uniforms : null;
	const biteCount = { n: 0 };
	const level = (geo) => {
		const mesh = new THREE.Mesh(geo, material);
		if (biteU) mesh.onBeforeRender = (_r, _s, camera) => {
			updateBiteCamera(biteU, mesh, camera);
		};
		const sh = new THREE.Mesh(geo, shadowMat);
		sh.renderOrder = 3;
		sh.visible = false;
		sh.userData.surfShadow = true;
		mesh.add(sh);
		shadows.push(sh);
		return mesh;
	};
	lod.addLevel(level(a.hi), 0);
	const loDist = 2.5 + length * 8;
	if (a.lo) lod.addLevel(level(a.lo), loDist, .1);
	const setDetail = lodBySize(lod, length, loDist);
	root.add(lod);
	const env = a.swim.env ?? [
		.02,
		-.08,
		.16
	];
	const tipEnv = env[0] + env[1] + env[2];
	let lastPhase = 0;
	let flap = Math.random();
	return {
		root,
		shadows,
		canBite: !!biteU,
		bite(x, y, z, r) {
			return biteU ? addBite(biteU, biteCount, new THREE.Vector3(x, y, z), r) : 0;
		},
		setBites(list) {
			if (biteU) setBites(biteU, biteCount, list);
		},
		frame: {
			snout: a.swim.snout,
			length: a.swim.length
		},
		clearBites() {
			if (!biteU) return;
			biteCount.n = 0;
			biteU.uTaiBiteN.value = 0;
		},
		detail(on) {
			setDetail(on);
		},
		uniforms,
		skin(other) {
			const b = other ? assets.get(other) : a;
			if (!b) return false;
			material.map = b.map;
			uniforms.uHeadTex.value = b.photos?.head ?? blankTexture();
			uniforms.uCoverTex.value = b.photos?.cover ?? blankTexture();
			uniforms.uGaming.value.x = b.swim.gaming ? 1 : 0;
			return true;
		},
		shade(opacity) {
			shadeU.uShade.value = opacity;
			for (const s of shadows) s.visible = opacity > .005;
		},
		swim(phase, amp, bend = 0, time = performance.now() / 1e3) {
			const cyc = phase / (Math.PI * 2);
			const slow = THREE.MathUtils.clamp(1 - (amp - .04) / .06, 0, 1);
			flap += Math.max(0, cyc - lastPhase) * .8;
			lastPhase = cyc;
			uniforms.uTime.value = time;
			uniforms.uGaming.value.y = time;
			if (mb) setMouth();
			face?.update(time, mouthAsked);
			const k = a.swim.rigid ? a.swim.rigidBend ?? 0 : 1;
			uniforms.uSwim.value.set(cyc, k * amp / (a.swim.amp * tipEnv), k * THREE.MathUtils.clamp(bend, -4, 4) * s, a.still ? 0 : .03 + slow * .08);
			if (a.still) uniforms.uFin.value.set(0, 0, 1, 0);
			else uniforms.uFin.value.set(flap, slow * .3, .15 + slow * .6, slow * .5);
		},
		lieOnFloor(up) {
			uniforms.uFloor.value = up;
		},
		lookAtViewer(amount) {
			uniforms.uLookAt.value = amount;
		},
		air(amount) {
			uniforms.uAir.value = amount;
		},
		finMove(clock, tilt, fold, steer, wobble = 0, pect = 0, whim = 0) {
			if (a.still) return;
			uniforms.uFinMove.value.set(clock, tilt, fold, steer);
			uniforms.uFinMove2.value.set(wobble, pect, whim, a.foldMax);
		},
		finGain(top, low, topFlag, lowFlag) {
			uniforms.uFinGain.value.set(top, low, topFlag, lowFlag);
		},
		mouth(open) {
			mouthAsked = open;
			face?.asked(uniforms.uTime.value);
			setMouth();
		},
		mouthMax: a.mouth ? a.mouth.close + .35 : face ? 1 : 0,
		voice(d) {
			if (face) face.drive = d;
		},
		eyeGlow(r, g, b) {
			uniforms.uEyeGlow.value.setRGB(r, g, b);
		},
		expression(w) {
			if (face) face.over = w;
			face?.update(uniforms.uTime.value, mouthAsked);
		},
		gill(open) {
			uniforms.uGill.value = a.gill ? open * (GILL_OPEN[id] ?? 1) : 0;
		},
		flutter(clock, amp, flag = 0, seed = 0) {
			if (a.still && !a.tailFlutter) return;
			uniforms.uFlut.value.set(clock, amp, flag, seed);
		},
		flex(neck, from, to, cBend, head, power = 0) {
			const k = a.swim.rigid ? a.swim.rigidBend ?? 0 : 1;
			uniforms.uNeck.value.set(k * neck, from, to, k * THREE.MathUtils.clamp(cBend, -6, 6) * s);
			uniforms.uHead.value = head;
			uniforms.uPower.value = power;
		}
	};
}

// ====================================================================================================
// 7. Species and swimming style
// ALL_SPECIES: size range and swimming numbers of each fish. GAME_STYLE: how the body bends and the gills breathe.
// ====================================================================================================
var ALL_SPECIES = [
	{
		"name": "アジ",
		"id": "aji",
		"en": "Horse Mackerel",
		"lengthCm": [16, 48],
		"bodyHeight": .25,
		"cruise": .4,
		"burst": 2,
		"glide": .35,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "メバル",
		"id": "mebaru",
		"en": "Rockfish",
		"lengthCm": [17, 33],
		"bodyHeight": .32,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": .35,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カサゴ",
		"id": "kasago",
		"en": "Scorpionfish",
		"lengthCm": [15, 33],
		"bodyHeight": .3,
		"cruise": .15,
		"burst": 1.2,
		"glide": .9,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シーバス",
		"id": "seabass",
		"en": "Seabass",
		"lengthCm": [50, 95],
		"bodyHeight": .24,
		"cruise": .6,
		"burst": 3.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "サバ",
		"id": "saba",
		"en": "Mackerel",
		"lengthCm": [20, 40],
		"bodyHeight": .2,
		"cruise": .6,
		"burst": 4,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "タチウオ",
		"id": "tachiuo",
		"en": "Cutlassfish",
		"lengthCm": [65, 145],
		"bodyHeight": .07,
		"cruise": .3,
		"burst": 2.5,
		"glide": .6,
		"hoverPitch": 0,
		"upright": 1.31,
		"maxBend": .08,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "サワラ",
		"id": "sawara",
		"en": "Spanish Mackerel",
		"lengthCm": [50, 100],
		"bodyHeight": .16,
		"cruise": .8,
		"burst": 4.5,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カマス",
		"id": "kamasu",
		"en": "Barracuda",
		"lengthCm": [22, 46],
		"bodyHeight": .13,
		"cruise": .5,
		"burst": 3,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ブリ",
		"id": "buri",
		"en": "Yellowtail",
		"lengthCm": [40, 100],
		"bodyHeight": .22,
		"cruise": .9,
		"burst": 5,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヒラマサ",
		"id": "hiramasa",
		"en": "Kingfish",
		"lengthCm": [50, 110],
		"bodyHeight": .21,
		"cruise": 1,
		"burst": 5.5,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マゴチ",
		"id": "magochi",
		"en": "Flathead",
		"lengthCm": [35, 65],
		"bodyHeight": .12,
		"cruise": .15,
		"burst": 2.5,
		"glide": .85,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クロダイ",
		"id": "kurodai",
		"en": "Black Sea Bream",
		"lengthCm": [28, 65],
		"bodyHeight": .38,
		"cruise": .35,
		"burst": 2.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マダイ",
		"id": "madai",
		"en": "Red Sea Bream",
		"lengthCm": [28, 90],
		"bodyHeight": .38,
		"cruise": .4,
		"burst": 3,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キハダ",
		"id": "kihada",
		"en": "Yellowfin Tuna",
		"lengthCm": [126, 150],
		"bodyHeight": .25,
		"cruise": 1.3,
		"burst": 7,
		"glide": .15,
		"hoverPitch": 0,
		"finFlutter": .006,
		"finFlag": .025,
		"finMove": 1
	},
	{
		"name": "イサキ",
		"id": "isaki",
		"en": "Chicken Grunt",
		"lengthCm": [22, 45],
		"bodyHeight": .27,
		"cruise": .4,
		"burst": 2.2,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "尾長グレ",
		"id": "onagagure",
		"en": "Largescale Blackfish",
		"lengthCm": [30, 62],
		"bodyHeight": .36,
		"cruise": .4,
		"burst": 3.2,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "口太グレ",
		"id": "kuchibuto",
		"en": "Opaleye",
		"lengthCm": [25, 52],
		"bodyHeight": .38,
		"cruise": .35,
		"burst": 2.6,
		"glide": .45,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シブダイ",
		"id": "shibudai",
		"en": "Star Snapper",
		"lengthCm": [40, 60],
		"bodyHeight": .33,
		"cruise": .35,
		"burst": 2.8,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カージナルテトラ",
		"id": "cardinal",
		"en": "Cardinal Tetra",
		"lengthCm": [3, 5],
		"bodyHeight": .22,
		"cruise": .06,
		"burst": .5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .03,
		"finMove": 1
	},
	{
		"name": "ディスカス（ブルーダイヤモンド）",
		"id": "discus_blue",
		"en": "Blue Diamond Discus",
		"lengthCm": [13, 17],
		"bodyHeight": .66,
		"cruise": .045,
		"burst": .6,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .004,
		"finFlag": .012,
		"finMove": 1
	},
	{
		"name": "ディスカス（レッドメロン）",
		"id": "discus_red",
		"en": "Red Melon Discus",
		"lengthCm": [13, 17],
		"bodyHeight": .66,
		"cruise": .045,
		"burst": .6,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .004,
		"finFlag": .012,
		"finMove": 1
	},
	{
		"name": "ディスカス（レッドターコイズ）",
		"id": "discus_turq",
		"en": "Red Turquoise Discus",
		"lengthCm": [13, 17],
		"bodyHeight": .66,
		"cruise": .045,
		"burst": .6,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .004,
		"finFlag": .012,
		"finMove": 1
	},
	{
		"name": "オイカワ（オス・婚姻色）",
		"id": "oikawa_male",
		"en": "Pale Chub (male)",
		"lengthCm": [12, 15],
		"bodyHeight": .19,
		"cruise": .35,
		"burst": 3,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .03,
		"finMove": 1
	},
	{
		"name": "オイカワ（メス）",
		"id": "oikawa_female",
		"en": "Pale Chub (female)",
		"lengthCm": [9, 12],
		"bodyHeight": .19,
		"cruise": .35,
		"burst": 3,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .03,
		"finMove": 1
	},
	{
		"name": "カタクチイワシ",
		"id": "katakuchi",
		"en": "Anchovy",
		"lengthCm": [8, 15],
		"bodyHeight": .17,
		"cruise": .4,
		"burst": 1.8,
		"glide": .2,
		"hoverPitch": 0
	},
	{
		"name": "マイワシ",
		"id": "maiwashi",
		"en": "Japanese Sardine",
		"lengthCm": [12, 24],
		"bodyHeight": .2,
		"cruise": .45,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ノドグロ",
		"id": "nodoguro",
		"en": "Blackthroat Seaperch",
		"lengthCm": [20, 35],
		"bodyHeight": .29,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クロムツ",
		"id": "kuromutsu",
		"en": "Japanese Bluefish",
		"lengthCm": [25, 45],
		"bodyHeight": .25,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "鮎",
		"id": "ayu",
		"en": "Ayu Sweetfish",
		"lengthCm": [15, 25],
		"bodyHeight": .21,
		"cruise": .45,
		"burst": 2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "錦鯉",
		"id": "nishikigoi",
		"en": "Nishikigoi Koi (Taisho Sanshoku)",
		"lengthCm": [30, 60],
		"bodyHeight": .31,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "メダカ",
		"id": "medaka",
		"en": "Himedaka",
		"lengthCm": [3, 4],
		"bodyHeight": .21,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "モツゴ",
		"id": "motsugo",
		"en": "Topmouth gudgeon",
		"lengthCm": [6, 9],
		"bodyHeight": .23,
		"cruise": .45,
		"burst": 2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヤリタナゴ",
		"id": "yaritanago",
		"en": "Yaritanago bitterling",
		"lengthCm": [7, 10],
		"bodyHeight": .31,
		"cruise": .3,
		"burst": 1.5,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヨシノボリ",
		"id": "yoshinobori",
		"en": "Yoshinobori goby",
		"lengthCm": [5, 8],
		"bodyHeight": .18,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ギンブナ",
		"id": "ginbuna",
		"en": "Silver crucian carp",
		"lengthCm": [15, 25],
		"bodyHeight": .35,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "金魚（和金）",
		"id": "wakin",
		"en": "Wakin goldfish",
		"lengthCm": [12, 20],
		"bodyHeight": .35,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヤマメ",
		"id": "yamame",
		"en": "Yamame trout",
		"lengthCm": [15, 22],
		"bodyHeight": .24,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ブラックバス",
		"id": "blackbass",
		"en": "Largemouth bass",
		"lengthCm": [30, 40],
		"bodyHeight": .32,
		"cruise": .3,
		"burst": 2,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ドジョウ",
		"id": "dojou",
		"en": "Oriental weatherfish",
		"lengthCm": [10, 14],
		"bodyHeight": .14,
		"cruise": .3,
		"burst": 1.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キビナゴ",
		"id": "kibinago",
		"en": "Silver-stripe round herring",
		"lengthCm": [8, 10],
		"bodyHeight": .17,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マハゼ",
		"id": "mahaze",
		"en": "Yellowfin goby",
		"lengthCm": [12, 18],
		"bodyHeight": .18,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シロギス",
		"id": "shirogisu",
		"en": "Japanese whiting",
		"lengthCm": [18, 25],
		"bodyHeight": .19,
		"cruise": .45,
		"burst": 2.2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カワハギ",
		"id": "kawahagi",
		"en": "Thread-sail filefish",
		"lengthCm": [20, 25],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.2,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "イシダイ",
		"id": "ishidai",
		"en": "Barred knifejaw",
		"lengthCm": [25, 35],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キジハタ",
		"id": "kijihata",
		"en": "Red-spotted grouper",
		"lengthCm": [25, 35],
		"bodyHeight": .33,
		"cruise": .2,
		"burst": 1.8,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アイナメ",
		"id": "ainame",
		"en": "Fat greenling",
		"lengthCm": [25, 35],
		"bodyHeight": .25,
		"cruise": .25,
		"burst": 1.8,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "トラフグ",
		"id": "torafugu",
		"en": "Tiger puffer",
		"lengthCm": [30, 40],
		"bodyHeight": .3,
		"cruise": .2,
		"burst": 1,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カツオ",
		"id": "katsuo",
		"en": "Skipjack tuna",
		"lengthCm": [40, 55],
		"bodyHeight": .28,
		"cruise": .8,
		"burst": 3,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カクレクマノミ",
		"id": "kakurekumanomi",
		"en": "Ocellaris clownfish",
		"lengthCm": [7, 10],
		"bodyHeight": .39,
		"cruise": .3,
		"burst": 1.8,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "オイカワ（オス・青緑）",
		"id": "oikawa_male2",
		"en": "Pale Chub (male, blue-green)",
		"lengthCm": [12, 15],
		"bodyHeight": .19,
		"cruise": .35,
		"burst": 3,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .03,
		"finMove": 1
	},
	{
		"name": "グラスキャット",
		"id": "glasscat",
		"en": "Glass catfish",
		"lengthCm": [6, 8],
		"bodyHeight": .15,
		"cruise": .3,
		"burst": 1.8,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "まるマダイ",
		"id": "chibidai",
		"en": "Round Red Sea Bream",
		"lengthCm": [15, 22],
		"bodyHeight": .55,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アイゴ",
		"id": "aigo",
		"en": "Mottled spinefoot",
		"lengthCm": [20, 35],
		"bodyHeight": .33,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シログチ",
		"id": "shiroguchi",
		"en": "White croaker",
		"lengthCm": [25, 40],
		"bodyHeight": .23,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アカハタ",
		"id": "akahata",
		"en": "Blacktip grouper",
		"lengthCm": [25, 40],
		"bodyHeight": .28,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ブダイ",
		"id": "budai",
		"en": "Japanese parrotfish",
		"lengthCm": [30, 45],
		"bodyHeight": .32,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マナガツオ",
		"id": "managatsuo",
		"en": "Japanese silver pomfret",
		"lengthCm": [25, 35],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "東錦",
		"id": "azumanishiki",
		"en": "Azuma nishiki goldfish",
		"lengthCm": [13, 15],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ゴンズイ",
		"id": "gonzui",
		"en": "Striped eel catfish",
		"lengthCm": [12, 15],
		"bodyHeight": .17,
		"cruise": .3,
		"burst": 1.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シイラ",
		"id": "shiira",
		"en": "Common dolphinfish",
		"lengthCm": [50, 60],
		"bodyHeight": .25,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "朱文金",
		"id": "shubunkin",
		"en": "Shubunkin goldfish",
		"lengthCm": [15, 20],
		"bodyHeight": .25,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "幹之（みゆき）メダカ",
		"id": "miyuki",
		"en": "Miyuki medaka",
		"lengthCm": [3, 4],
		"bodyHeight": .2,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アリゲーターガー",
		"id": "gar",
		"en": "Alligator gar",
		"lengthCm": [50, 60],
		"bodyHeight": .13,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ドクターフィッシュ",
		"id": "garra",
		"en": "Doctor fish (Garra rufa)",
		"lengthCm": [8, 10],
		"bodyHeight": .2,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "タイリクバラタナゴ",
		"id": "baratanago",
		"en": "Rosy bitterling",
		"lengthCm": [5, 7],
		"bodyHeight": .33,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヘラブナ",
		"id": "herabuna",
		"en": "Japanese white crucian carp",
		"lengthCm": [30, 40],
		"bodyHeight": .4,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カゴカキダイ",
		"id": "kagokakidai",
		"en": "Stripey",
		"lengthCm": [12, 15],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ウマヅラハギ",
		"id": "umazurahagi",
		"en": "Black scraper",
		"lengthCm": [25, 30],
		"bodyHeight": .33,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マトウダイ",
		"id": "matoudai",
		"en": "John Dory",
		"lengthCm": [30, 40],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "イトヨリダイ",
		"id": "itoyori",
		"en": "Golden threadfin bream",
		"lengthCm": [25, 35],
		"bodyHeight": .25,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アマダイ",
		"id": "amadai",
		"en": "Red tilefish",
		"lengthCm": [30, 40],
		"bodyHeight": .25,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "イカナゴ",
		"id": "ikanago",
		"en": "Japanese sand lance",
		"lengthCm": [10, 15],
		"bodyHeight": .1,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ウルメイワシ",
		"id": "urumeiwashi",
		"en": "Round herring",
		"lengthCm": [20, 25],
		"bodyHeight": .17,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "スケトウダラ",
		"id": "suketoudara",
		"en": "Alaska pollock",
		"lengthCm": [40, 50],
		"bodyHeight": .17,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "オランダシシガシラ",
		"id": "oranda",
		"en": "Oranda goldfish",
		"lengthCm": [14, 18],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ブルーギル",
		"id": "bluegill",
		"en": "Bluegill",
		"lengthCm": [15, 20],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コイ（真鯉）",
		"id": "magoi",
		"en": "Common carp",
		"lengthCm": [50, 60],
		"bodyHeight": .3,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クサフグ",
		"id": "kusafugu",
		"en": "Grass puffer",
		"lengthCm": [10, 15],
		"bodyHeight": .3,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シロザケ",
		"id": "shirozake",
		"en": "Chum salmon",
		"lengthCm": [60, 70],
		"bodyHeight": .2,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シシャモ",
		"id": "shishamo",
		"en": "Shishamo smelt",
		"lengthCm": [12, 15],
		"bodyHeight": .15,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ハタハタ",
		"id": "hatahata",
		"en": "Japanese sandfish",
		"lengthCm": [15, 20],
		"bodyHeight": .2,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コノシロ",
		"id": "konoshiro",
		"en": "Dotted gizzard shad",
		"lengthCm": [20, 25],
		"bodyHeight": .3,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ニシン",
		"id": "nishin",
		"en": "Pacific herring",
		"lengthCm": [25, 30],
		"bodyHeight": .2,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マダラ",
		"id": "madara",
		"en": "Pacific cod",
		"lengthCm": [60, 80],
		"bodyHeight": .2,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ボラ",
		"id": "bora",
		"en": "Flathead grey mullet",
		"lengthCm": [40, 50],
		"bodyHeight": .2,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ゲーミングチンアナゴ",
		"id": "gamingchinanago",
		"en": "Gaming garden eel",
		"lengthCm": [25, 40],
		"bodyHeight": .03,
		"cruise": .05,
		"burst": .5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ニシキアナゴ",
		"id": "nishikianago",
		"en": "Splendid garden eel",
		"lengthCm": [25, 40],
		"bodyHeight": .03,
		"cruise": .05,
		"burst": .5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "タツノオトシゴ",
		"id": "tatsunootoshigo",
		"en": "Crowned seahorse",
		"lengthCm": [7, 10],
		"bodyHeight": .4,
		"cruise": .06,
		"burst": .3,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "チンアナゴ",
		"id": "chinanago",
		"en": "Spotted garden eel",
		"lengthCm": [25, 40],
		"bodyHeight": .03,
		"cruise": .05,
		"burst": .5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マコガレイ",
		"id": "makogarei",
		"en": "Marbled flounder",
		"lengthCm": [25, 40],
		"bodyHeight": .45,
		"cruise": .2,
		"burst": 1.2,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ヒラメ",
		"id": "hirame",
		"en": "Japanese flounder",
		"lengthCm": [40, 70],
		"bodyHeight": .4,
		"cruise": .2,
		"burst": 1.2,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マアナゴ",
		"id": "maanago",
		"en": "Whitespotted conger",
		"lengthCm": [40, 60],
		"bodyHeight": .07,
		"cruise": .15,
		"burst": 1,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ニホンウナギ",
		"id": "unagi",
		"en": "Japanese eel",
		"lengthCm": [40, 70],
		"bodyHeight": .07,
		"cruise": .15,
		"burst": 1,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ウツボ",
		"id": "utsubo",
		"en": "Japanese moray eel",
		"lengthCm": [50, 80],
		"bodyHeight": .08,
		"cruise": .15,
		"burst": 1,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コメット",
		"id": "comet",
		"en": "Comet goldfish",
		"lengthCm": [15, 20],
		"bodyHeight": .3,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "サヨリ",
		"id": "sayori",
		"en": "Japanese halfbeak",
		"lengthCm": [25, 35],
		"bodyHeight": .1,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ナンヨウツバメウオ",
		"id": "tsubameuo",
		"en": "Longfin batfish",
		"lengthCm": [30, 45],
		"bodyHeight": .6,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マーブルハチェット",
		"id": "hatchet",
		"en": "Marbled hatchetfish",
		"lengthCm": [3, 4],
		"bodyHeight": .45,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アピストグラマ・カカトゥオイデス",
		"id": "apisto",
		"en": "Cockatoo dwarf cichlid",
		"lengthCm": [6, 8],
		"bodyHeight": .3,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "パールグラミー",
		"id": "pearlgourami",
		"en": "Pearl gourami",
		"lengthCm": [10, 12],
		"bodyHeight": .38,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ホウボウ",
		"id": "houbou",
		"en": "Red gurnard",
		"lengthCm": [30, 40],
		"bodyHeight": .2,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コブダイ",
		"id": "kobudai",
		"en": "Asian sheepshead wrasse",
		"lengthCm": [50, 80],
		"bodyHeight": .35,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ニシキテグリ",
		"id": "mandarin",
		"en": "Mandarinfish",
		"lengthCm": [5, 7],
		"bodyHeight": .25,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アジアアロワナ（紅龍）",
		"id": "asianarowana",
		"en": "Asian arowana, super red",
		"lengthCm": [50, 70],
		"bodyHeight": .22,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ソードテール",
		"id": "swordtail",
		"en": "Red swordtail",
		"lengthCm": [8, 12],
		"bodyHeight": .27,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コンゴテトラ",
		"id": "congotetra",
		"en": "Congo tetra",
		"lengthCm": [7, 8],
		"bodyHeight": .3,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ランチュウ",
		"id": "ranchu",
		"en": "Ranchu goldfish",
		"lengthCm": [10, 15],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "琉金",
		"id": "ryukin",
		"en": "Ryukin goldfish",
		"lengthCm": [12, 18],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ハリセンボン",
		"id": "harisenbon",
		"en": "Long-spine porcupinefish",
		"lengthCm": [20, 30],
		"bodyHeight": .4,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ミノカサゴ",
		"id": "minokasago",
		"en": "Lionfish",
		"lengthCm": [25, 35],
		"bodyHeight": .35,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シルバーアロワナ",
		"id": "silverarowana",
		"en": "Silver arowana",
		"lengthCm": [60, 90],
		"bodyHeight": .2,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "エンゼルフィッシュ",
		"id": "angelfish",
		"en": "Freshwater angelfish",
		"lengthCm": [12, 15],
		"bodyHeight": .6,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "グッピー",
		"id": "guppy",
		"en": "Fancy guppy",
		"lengthCm": [4, 6],
		"bodyHeight": .25,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カムルチー（ライギョ）",
		"id": "kamuruchi",
		"en": "Northern snakehead",
		"lengthCm": [50, 70],
		"bodyHeight": .17,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シマドジョウ",
		"id": "shimadojou",
		"en": "Striped spined loach",
		"lengthCm": [8, 11],
		"bodyHeight": .13,
		"cruise": .3,
		"burst": 1.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カマツカ",
		"id": "kamatsuka",
		"en": "Kamatsuka gudgeon",
		"lengthCm": [15, 20],
		"bodyHeight": .16,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ドンコ",
		"id": "donko",
		"en": "Donko sleeper",
		"lengthCm": [12, 20],
		"bodyHeight": .22,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カワムツ",
		"id": "kawamutsu",
		"en": "Dark chub",
		"lengthCm": [10, 15],
		"bodyHeight": .24,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ウグイ",
		"id": "ugui",
		"en": "Japanese dace",
		"lengthCm": [20, 30],
		"bodyHeight": .21,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アマゴ",
		"id": "amago",
		"en": "Amago trout",
		"lengthCm": [15, 25],
		"bodyHeight": .24,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "スズメダイ",
		"id": "suzumedai",
		"en": "Pearl-spot chromis",
		"lengthCm": [8, 12],
		"bodyHeight": .38,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ネンブツダイ",
		"id": "nenbutsu",
		"en": "Half-lined cardinalfish",
		"lengthCm": [8, 11],
		"bodyHeight": .35,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キュウセン",
		"id": "kyusen",
		"en": "Multicolorfin rainbowfish wrasse",
		"lengthCm": [15, 25],
		"bodyHeight": .2,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "マハタ",
		"id": "mahata",
		"en": "Sevenband grouper",
		"lengthCm": [40, 60],
		"bodyHeight": .32,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アカネハナゴイ",
		"id": "akanehanagoi",
		"en": "Peach fairy basslet",
		"lengthCm": [8, 10],
		"bodyHeight": .32,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ロイヤルグラマ",
		"id": "royalgramma",
		"en": "Royal gramma",
		"lengthCm": [6, 8],
		"bodyHeight": .3,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ホンソメワケベラ",
		"id": "honsomewake",
		"en": "Bluestreak cleaner wrasse",
		"lengthCm": [8, 11],
		"bodyHeight": .2,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ソメワケヤッコ",
		"id": "somewake",
		"en": "Bicolor angelfish",
		"lengthCm": [10, 13],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ネオンドワーフレインボー",
		"id": "neonrainbow",
		"en": "Neon dwarf rainbowfish",
		"lengthCm": [5, 6],
		"bodyHeight": .35,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "オトシンクルス",
		"id": "otocinclus",
		"en": "Otocinclus catfish",
		"lengthCm": [3.5, 4.5],
		"bodyHeight": .2,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "チェリーバルブ",
		"id": "cherrybarb",
		"en": "Cherry barb",
		"lengthCm": [4, 5],
		"bodyHeight": .3,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アカヒレ",
		"id": "akahire",
		"en": "White cloud mountain minnow",
		"lengthCm": [3, 4],
		"bodyHeight": .22,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ペンギンテトラ",
		"id": "penguintetra",
		"en": "Penguin tetra",
		"lengthCm": [5, 6],
		"bodyHeight": .3,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "楊貴妃メダカ",
		"id": "youkihi",
		"en": "Youkihi medaka",
		"lengthCm": [3, 4],
		"bodyHeight": .21,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "錦鯉（黄金）",
		"id": "koi_ogon",
		"en": "Koi, Yamabuki Ogon",
		"lengthCm": [50, 60],
		"bodyHeight": .31,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "錦鯉（昭和三色）",
		"id": "koi_showa",
		"en": "Koi, Showa Sanshoku",
		"lengthCm": [50, 60],
		"bodyHeight": .31,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ワカサギ",
		"id": "wakasagi",
		"en": "Japanese smelt",
		"lengthCm": [10, 13],
		"bodyHeight": .17,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "オヤニラミ",
		"id": "oyanirami",
		"en": "Japanese aucha perch",
		"lengthCm": [10, 13],
		"bodyHeight": .35,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "イワナ",
		"id": "iwana",
		"en": "White-spotted char",
		"lengthCm": [20, 35],
		"bodyHeight": .22,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ホッケ",
		"id": "hokke",
		"en": "Arabesque greenling",
		"lengthCm": [30, 40],
		"bodyHeight": .22,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "イシガキダイ",
		"id": "ishigakidai",
		"en": "Spotted knifejaw",
		"lengthCm": [30, 45],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クエ",
		"id": "kue",
		"en": "Longtooth grouper",
		"lengthCm": [50, 70],
		"bodyHeight": .3,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "シマアジ",
		"id": "shimaaji",
		"en": "White trevally",
		"lengthCm": [30, 50],
		"bodyHeight": .35,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "メガネモチノウオ",
		"id": "napoleon",
		"en": "Humphead wrasse",
		"lengthCm": [60, 90],
		"bodyHeight": .38,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "モンガラカワハギ",
		"id": "mongara",
		"en": "Clown triggerfish",
		"lengthCm": [25, 35],
		"bodyHeight": .48,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ハタタテハゼ",
		"id": "hatatate",
		"en": "Fire goby",
		"lengthCm": [6, 8],
		"bodyHeight": .2,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "デバスズメダイ",
		"id": "debasuzume",
		"en": "Blue green chromis",
		"lengthCm": [6, 8],
		"bodyHeight": .42,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "フエヤッコダイ",
		"id": "fueyakko",
		"en": "Forcepsfish",
		"lengthCm": [15, 20],
		"bodyHeight": .5,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "トゲチョウチョウウオ",
		"id": "togecho",
		"en": "Threadfin butterflyfish",
		"lengthCm": [15, 20],
		"bodyHeight": .6,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "アベニーパファー",
		"id": "abeny",
		"en": "Dwarf pufferfish",
		"lengthCm": [2, 3],
		"bodyHeight": .4,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "エレクトリックイエロー",
		"id": "electricyellow",
		"en": "Electric yellow cichlid",
		"lengthCm": [8, 10],
		"bodyHeight": .32,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ジャーマン・ブルー・ラム",
		"id": "germanram",
		"en": "German blue ram",
		"lengthCm": [5, 7],
		"bodyHeight": .45,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "オスカー",
		"id": "oscar",
		"en": "Oscar",
		"lengthCm": [20, 30],
		"bodyHeight": .42,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クラウンローチ",
		"id": "clownloach",
		"en": "Clown loach",
		"lengthCm": [10, 15],
		"bodyHeight": .27,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コリドラス・ステルバイ",
		"id": "sterbai",
		"en": "Sterba's cory",
		"lengthCm": [5, 6],
		"bodyHeight": .33,
		"cruise": .3,
		"burst": 2,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "スマトラ",
		"id": "sumatra",
		"en": "Tiger barb",
		"lengthCm": [5, 7],
		"bodyHeight": .45,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ゼブラダニオ",
		"id": "zebradanio",
		"en": "Zebra danio",
		"lengthCm": [4, 5],
		"bodyHeight": .22,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ラスボラ・エスパエ",
		"id": "espei",
		"en": "Lambchop rasbora",
		"lengthCm": [3, 4],
		"bodyHeight": .33,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ドワーフグラミー",
		"id": "dwarfgourami",
		"en": "Dwarf gourami",
		"lengthCm": [5, 7],
		"bodyHeight": .45,
		"cruise": .2,
		"burst": 1.2,
		"glide": .6,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ブラックモーリー",
		"id": "blackmolly",
		"en": "Black molly",
		"lengthCm": [5, 8],
		"bodyHeight": .32,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "グローライトテトラ",
		"id": "glowlight",
		"en": "Glowlight tetra",
		"lengthCm": [3, 4],
		"bodyHeight": .27,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "人面魚",
		"id": "jinmengyo",
		"en": "Human-faced carp",
		"lengthCm": [30, 50],
		"bodyHeight": .31,
		"cruise": .22,
		"burst": 1.3,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "錦鯉（紅白）",
		"id": "koi_kohaku",
		"en": "Nishikigoi koi, Kohaku",
		"lengthCm": [30, 60],
		"bodyHeight": .31,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ニジマス",
		"id": "nijimasu",
		"en": "Rainbow trout",
		"lengthCm": [20, 35],
		"bodyHeight": .24,
		"cruise": .45,
		"burst": 2.2,
		"glide": .25,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キンメダイ",
		"id": "kinmedai",
		"en": "Splendid alfonsino",
		"lengthCm": [25, 40],
		"bodyHeight": .38,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "サンマ",
		"id": "sanma",
		"en": "Pacific saury",
		"lengthCm": [25, 35],
		"bodyHeight": .12,
		"cruise": .6,
		"burst": 2.5,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "クロマグロ",
		"id": "kuromaguro",
		"en": "Pacific bluefin tuna",
		"lengthCm": [70, 90],
		"bodyHeight": .27,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "カンパチ",
		"id": "kanpachi",
		"en": "Greater amberjack",
		"lengthCm": [40, 70],
		"bodyHeight": .3,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ルリスズメダイ",
		"id": "rurisuzume",
		"en": "Sapphire devil damselfish",
		"lengthCm": [5, 8],
		"bodyHeight": .38,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "タテジマキンチャクダイ",
		"id": "tatejima",
		"en": "Emperor angelfish",
		"lengthCm": [25, 40],
		"bodyHeight": .55,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "キイロハギ",
		"id": "kiirohagi",
		"en": "Yellow tang",
		"lengthCm": [15, 20],
		"bodyHeight": .6,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ナンヨウハギ",
		"id": "nanyouhagi",
		"en": "Palette surgeonfish",
		"lengthCm": [20, 30],
		"bodyHeight": .45,
		"cruise": .45,
		"burst": 2,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ピラニア・ナッテリー",
		"id": "piranha",
		"en": "Red-bellied piranha",
		"lengthCm": [20, 30],
		"bodyHeight": .45,
		"cruise": .25,
		"burst": 1.5,
		"glide": .5,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ネオンテトラ",
		"id": "neontetra",
		"en": "Neon tetra",
		"lengthCm": [3, 4],
		"bodyHeight": .24,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "ラミーノーズテトラ",
		"id": "ramynose",
		"en": "Rummy-nose tetra",
		"lengthCm": [4, 5],
		"bodyHeight": .24,
		"cruise": .5,
		"burst": 2.5,
		"glide": .3,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "プラティ",
		"id": "platy",
		"en": "Southern platyfish",
		"lengthCm": [4, 6],
		"bodyHeight": .35,
		"cruise": .35,
		"burst": 2,
		"glide": .4,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	},
	{
		"name": "コリドラス・パンダ",
		"id": "pandacory",
		"en": "Panda cory",
		"lengthCm": [4, 5],
		"bodyHeight": .29,
		"cruise": .25,
		"burst": 1.8,
		"glide": .2,
		"hoverPitch": 0,
		"finFlutter": .008,
		"finFlag": .035,
		"finMove": 1
	}
];
var RESERVE_SPECIES = [];
var recordKey = (sp, _young) => sp.name;
var GILL_MAX = .35;
var BREATH_HZ = .8;
var GAME_STYLE = {
	neckFlex: .65,
	neckAt: .4,
	bodyBend: 1.5,
	tailLock: 0,
	tailOffset: 0,
	recoil: .2,
	flutter: 1,
	flag: 1,
	finMove: 1,
	finWhim: .55,
	gill: 1,
	mouth: 1,
	burst: 1,
	airAmp: .35,
	airFreq: .5,
	airGill: 1.5,
	airMouth: 1.5
};

// ====================================================================================================
// 8. Soft fins
// addSoftFins draws the fins semi-transparent: the body keeps the cut-out fins hidden and a copy of the fin triangles
// is drawn with a fading alpha from the fin base (FishActor.softFins).
// ====================================================================================================
var Q = {
	maxPixels: 37e5,
	maxRatio: 1.5,
	msaa: 4,
	bloom: true,
	motionBlur: true,
	dof: true,
	dofTaps: 64,
	shaftSteps: 20,
	shaftDiv: 2,
	shadowMap: 2048,
	particles: 1,
	meshRes: 1,
	mirrorEvery: 2,
	fishDetail: true,
	shafts: true,
	liveShade: true,
	fishShadows: true,
	blurFar: false,
	softFins: true
};
var FIN_FOCUS = {
	tFfDepth: { value: null },
	uFfRes: { value: new THREE.Vector2(1, 1) },
	uFfNear: { value: .02 },
	uFfFar: { value: 20 },
	uFfFocus: { value: 1 },
	uFfAperture: { value: 0 },
	uFfMaxR: { value: 0 }
};
function addFinFocus(sh, slack) {
	Object.assign(sh.uniforms, FIN_FOCUS);
	sh.fragmentShader = "uniform sampler2D tFfDepth;\nuniform vec2 uFfRes;\nuniform float uFfNear, uFfFar, uFfFocus, uFfAperture, uFfMaxR;\nfloat ffVis = 1.0;\nfloat ffZ(float d) { return uFfNear * uFfFar / (uFfFar - d * (uFfFar - uFfNear)); }\n" + sh.fragmentShader.replace("void main() {", `void main() {
  vec2 ffUv = gl_FragCoord.xy / uFfRes;
  float ffZf = ffZ(gl_FragCoord.z);
  if (ffZf > ffZ(texture2D(tFfDepth, ffUv).x) + ${slack}) discard;
  {
    float R = uFfMaxR * uFfRes.y;
    if (R > 0.5) {
      float rf = abs(ffZf - uFfFocus) / ffZf * uFfAperture * uFfRes.y;
      float cover = 0.0;
      const int FN = 16;
      for (int i = 1; i < FN; i++) {
        float fi = float(i);
        float rr = sqrt((fi - 0.5) / float(FN)) * R;
        vec2 uv = ffUv + vec2(cos(fi * 2.39996323), sin(fi * 2.39996323)) * rr / uFfRes;
        float z = ffZ(texture2D(tFfDepth, uv).x);
        float r = min(R, abs(z - uFfFocus) / z * uFfAperture * uFfRes.y);
        if (z < ffZf - 0.01 && r > rf + 1.5) cover += smoothstep(rr - 1.0, rr + 1.0, r);
      }
      ffVis = 1.0 - clamp(cover / float(FN - 1) * 1.5, 0.0, 1.0);
    }
  }`).replace(/\}\s*$/, "  gl_FragColor.a *= ffVis;\n}\n");
}
var FIN_HAZE = {
	uFhAbsorb: { value: new THREE.Vector3() },
	uFhScatter: { value: new THREE.Vector3() },
	uFhBoxMin: { value: new THREE.Vector3() },
	uFhBoxMax: { value: new THREE.Vector3() },
	tFhShaft: { value: null },
	uFhShaftTexel: { value: new THREE.Vector2() },
	uFhShaftBlur: { value: 0 },
	uFhShaft: { value: new THREE.Vector3() },
	uFhRes: { value: new THREE.Vector2(1, 1) },
	tFhDepth: { value: null },
	uFhNear: { value: .02 },
	uFhFar: { value: 20 }
};
function addFinHaze(sh) {
	if (![
		"physical",
		"lambert",
		"phong",
		"toon"
	].includes(sh.shaderID)) return;
	Object.assign(sh.uniforms, FIN_HAZE);
	sh.fragmentShader = "uniform vec3 uFhAbsorb, uFhScatter, uFhBoxMin, uFhBoxMax, uFhShaft;\nuniform sampler2D tFhShaft, tFhDepth;\nuniform vec2 uFhShaftTexel, uFhRes;\nuniform float uFhShaftBlur, uFhNear, uFhFar;\n" + sh.fragmentShader.replace(/\}\s*$/, `  {
    vec3 fhRd = transpose(mat3(viewMatrix)) * (-vViewPosition);
    float fhT = length(fhRd);
    fhRd /= fhT;
    vec3 fhInv = 1.0 / fhRd;
    vec3 fhT0 = (uFhBoxMin - cameraPosition) * fhInv, fhT1 = (uFhBoxMax - cameraPosition) * fhInv;
    vec3 fhMn = min(fhT0, fhT1), fhMx = max(fhT0, fhT1);
    float fhIn = max(max(fhMn.x, fhMn.y), max(fhMn.z, 0.0));
    float fhOut = min(min(fhMx.x, fhMx.y), min(fhMx.z, fhT));
    vec3 fhTr = exp(-uFhAbsorb * max(0.0, fhOut - fhIn));
    gl_FragColor.rgb = gl_FragColor.rgb * fhTr + uFhScatter * (1.0 - fhTr.b);
    vec2 fhUv = gl_FragCoord.xy / uFhRes;
    vec2 fhO = uFhShaftTexel * uFhShaftBlur;
    float fhS = texture2D(tFhShaft, fhUv).r * 0.4
      + (texture2D(tFhShaft, fhUv + vec2(fhO.x, fhO.y)).r + texture2D(tFhShaft, fhUv + vec2(-fhO.x, fhO.y)).r
       + texture2D(tFhShaft, fhUv + vec2(fhO.x, -fhO.y)).r + texture2D(tFhShaft, fhUv + vec2(-fhO.x, -fhO.y)).r) * 0.15;
    float fhD = texture2D(tFhDepth, fhUv).x;
    float fhZ = uFhNear * uFhFar / (uFhFar - fhD * (uFhFar - uFhNear));
    float fhTs = fhD >= 0.9999 ? 30.0 : fhZ * fhT / max(1e-4, vViewPosition.z);
    float fhLs = max(0.0, min(min(fhMx.x, fhMx.y), min(fhMx.z, fhTs)) - fhIn);
    float fhL = max(0.0, fhOut - fhIn);
    gl_FragColor.rgb += uFhShaft * fhS * (fhLs > 1e-4 ? clamp(fhL / fhLs, 0.0, 1.0) : 0.0);
  }
}
`);
}
var MIRROR_PASS = {
	before: new Set(),
	after: new Set()
};
var SH_MERGE = { on: !(typeof location !== "undefined" && new URLSearchParams(location.search).get("shmerge") === "0") };
var SOFT_FINS = {
	k: { value: .95 },
	kPect: { value: .75 },
	root: { value: .3 },
	rootTail: { value: .8 },
	cut: { value: .03 },
	near: .18,
	far: .14,
	blur: [.01, .0125],
	force: null,
	lowToo: false,
	singlePass: !(typeof location !== "undefined" && new URLSearchParams(location.search).get("sfpass") === "2"),
	parts: [
		1,
		2,
		3,
		4,
		5
	],
	post: false
};
var byMat = new WeakMap();
var all = new Set();
var finGeo = new WeakMap();
var SEL = () => SOFT_FINS.parts.map((p) => `abs(vPart - ${p.toFixed(1)}) < 0.5`).join(" || ");
var SF_VERT = "vPart = part;\nvSfW = flutter.x;\nvSfTail = abs(part - 1.0) < 0.5 && flutter.z < -0.5 ? 1.0 : 0.0;";
var SF_VARY = "varying float vSfW;\nvarying float vSfTail;\n";
var SF_UNI = {
	uSfK: SOFT_FINS.k,
	uSfKPect: SOFT_FINS.kPect,
	uSfCut: SOFT_FINS.cut,
	uSfRoot: SOFT_FINS.root,
	uSfRootTail: SOFT_FINS.rootTail
};
var SF_ALPHA = "float sfK = abs(vPart - 4.0) < 0.5 ? uSfKPect : uSfK;\nfloat sfA = mix(1.0, sfK, smoothstep(0.0, mix(uSfRoot, uSfRootTail, vSfTail), vSfW)) * clamp(diffuseColor.a, 0.0, 1.0);\n";
var K_PECT_LEGS = { value: .97 };
var legGeo = new WeakMap();
function hasLegs(g) {
	let v = legGeo.get(g);
	if (v === void 0) {
		const fin = g.getAttribute("_fin");
		v = false;
		if (fin) {
			for (let i = 0; i < fin.count; i++) if (Math.floor(fin.getX(i) + .5) === 12) {
				v = true;
				break;
			}
		}
		legGeo.set(g, v);
	}
	return v;
}
function finsOnly(g) {
	let f = finGeo.get(g);
	if (f) return f;
	const fin = g.getAttribute("_fin");
	const idx = g.getIndex();
	if (!fin || !idx) return g;
	const want = new Set(SOFT_FINS.parts);
	const part = (i) => Math.floor(fin.getX(i) + .5);
	const out = [];
	for (let t = 0; t < idx.count; t += 3) {
		const a = idx.getX(t);
		const b = idx.getX(t + 1);
		const c = idx.getX(t + 2);
		if (want.has(part(a)) || want.has(part(b)) || want.has(part(c))) out.push(a, b, c);
	}
	f = new THREE.BufferGeometry();
	for (const [k, v] of Object.entries(g.attributes)) f.setAttribute(k, v);
	f.setIndex(out);
	f.boundingSphere = g.boundingSphere;
	f.boundingBox = g.boundingBox;
	finGeo.set(g, f);
	return f;
}
function photoFishMesh(me) {
	const m = me.material;
	if (!me.isMesh || Array.isArray(me.material) || !m || me.userData.softFin) return false;
	if (me.isInstancedMesh) return false;
	if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return false;
	if (m.defines && "TAI_BITE" in m.defines) return false;
	if (!me.geometry.getAttribute("_fin") || !me.geometry.getAttribute("flutter")) return false;
	return m.alphaTest > 0 && !m.customProgramCacheKey().includes("shadow");
}
function addSoftFins(root, on = true) {
	if (!Q.softFins && !SOFT_FINS.lowToo) return [];
	if (SOFT_FINS.force === false) return [];
	const sel = SEL();
	const found = [];
	const walk = (o) => {
		if (o.userData.noSoftFins) return;
		const me = o;
		if (photoFishMesh(me) && !me.children.some((c) => c.userData.softFin)) found.push(me);
		for (const c of o.children) walk(c);
	};
	walk(root);
	const made = new Set();
	for (const mesh of found) {
		const m = mesh.material;
		let e = byMat.get(m);
		if (!e) {
			const lod = mesh.parent && mesh.parent.isLOD ? mesh.parent : null;
			e = {
				on: { value: on ? 1 : 0 },
				fins: [],
				body: mesh,
				main: { value: 1 },
				pw: { value: 0 },
				post: null,
				slack: { value: .004 },
				lod
			};
			const onU = e.on;
			const mainU = e.main;
			const pwU = e.pw;
			const slackU = e.slack;
			const prev = m.onBeforeCompile;
			const key = m.customProgramCacheKey.bind(m);
			const legU = hasLegs(mesh.geometry) ? { uSfKPect: K_PECT_LEGS } : {};
			const finMat = (dense) => {
				const c = m.clone();
				c.clippingPlanes = m.clippingPlanes;
				c.transparent = true;
				c.depthWrite = dense;
				c.alphaTest = 0;
				c.forceSinglePass = SOFT_FINS.singlePass;
				const denseU = { value: dense ? 1 : 0 };
				c.onBeforeCompile = (sh, r) => {
					prev.call(m, sh, r);
					Object.assign(sh.uniforms, SF_UNI, {
						uSfMain: mainU,
						uSfDense: denseU
					}, legU);
					sh.vertexShader = SF_VARY + sh.vertexShader.replace("vPart = part;", SF_VERT);
					const dDense = "sfA < 0.5 || uSfMain < 0.999";
					const dThin = "sfA >= 0.5 && uSfMain > 0.999";
					const drop = SH_MERGE.on ? `(uSfDense > 0.5 ? (${dDense}) : (${dThin}))` : dense ? dDense : dThin;
					sh.fragmentShader = `uniform float uSfK, uSfKPect, uSfCut, uSfRoot, uSfRootTail, uSfMain${SH_MERGE.on ? ", uSfDense" : ""};\nvarying float vSfW;
varying float vSfTail;
` + sh.fragmentShader.replace("void main() {", `void main() {\n  if (!(${sel})) discard;`).replace("#include <opaque_fragment>", `${SF_ALPHA}if (sfA < uSfCut || ${drop}) discard;\ndiffuseColor.a = sfA * uSfMain;\n#include <opaque_fragment>`);
				};
				c.customProgramCacheKey = () => key() + (SH_MERGE.on ? "-softfin" : dense ? "-softfin-dense" : "-softfin");
				c.userData.softFinMat = c;
				return c;
			};
			const c = finMat(true);
			const c2 = finMat(false);
			if (SOFT_FINS.post) {
				const p = m.clone();
				p.clippingPlanes = m.clippingPlanes;
				p.transparent = true;
				p.depthWrite = false;
				p.alphaTest = 0;
				p.forceSinglePass = SOFT_FINS.singlePass;
				p.onBeforeCompile = (sh, r) => {
					prev.call(m, sh, r);
					Object.assign(sh.uniforms, SF_UNI, {
						uSfPost: pwU,
						uSfSlack: slackU
					}, legU);
					sh.vertexShader = SF_VARY + sh.vertexShader.replace("vPart = part;", SF_VERT);
					sh.fragmentShader = "uniform float uSfK, uSfKPect, uSfCut, uSfRoot, uSfRootTail, uSfPost, uSfSlack;\n" + SF_VARY + sh.fragmentShader.replace("void main() {", `void main() {\n  if (!(${sel})) discard;`).replace("#include <opaque_fragment>", `${SF_ALPHA}if (sfA < uSfCut) discard;\ndiffuseColor.a = sfA * uSfPost;\n#include <opaque_fragment>`);
					addFinFocus(sh, "uSfSlack");
					addFinHaze(sh);
				};
				p.customProgramCacheKey = () => key() + "-softfin-post";
				const pm = new THREE.Mesh(finsOnly(mesh.geometry), p);
				pm.frustumCulled = mesh.frustumCulled;
				pm.renderOrder = mesh.renderOrder + 2;
				pm.userData.softFin = true;
				const bodyBefore = mesh.onBeforeRender;
				pm.onBeforeRender = function(...a) {
					if (p.map !== m.map) p.map = m.map;
					bodyBefore.apply(this, a);
				};
				pm.layers.set(1);
				pm.visible = false;
				if (lod) {
					pm.position.copy(mesh.position);
					pm.quaternion.copy(mesh.quaternion);
					pm.scale.copy(mesh.scale);
					lod.add(pm);
				} else mesh.add(pm);
				e.post = pm;
			}
			m.onBeforeCompile = (sh, r) => {
				prev.call(m, sh, r);
				sh.uniforms.uSfOn = onU;
				sh.fragmentShader = "uniform float uSfOn;\n" + sh.fragmentShader.replace("void main() {", `void main() {\n  if (uSfOn > 0.5 && (${sel})) discard;`);
			};
			m.customProgramCacheKey = () => key() + "-nofins";
			m.needsUpdate = true;
			m.userData.softFinClone = [c, c2];
			byMat.set(m, e);
			all.add(e);
		}
		const bodyMat = m;
		const bodyBefore = mesh.onBeforeRender;
		for (const fm of m.userData.softFinClone) {
			const fin = new THREE.Mesh(finsOnly(mesh.geometry), fm);
			fin.frustumCulled = mesh.frustumCulled;
			fin.renderOrder = mesh.renderOrder + (fm.depthWrite ? 1 : 2);
			fin.userData.softFin = true;
			fin.onBeforeRender = function(...a) {
				const fmat = fm;
				if (fmat.map !== bodyMat.map) fmat.map = bodyMat.map;
				bodyBefore.apply(this, a);
			};
			fin.layers.mask = mesh.layers.mask;
			fin.visible = e.on.value > .5;
			mesh.add(fin);
			e.fins.push(fin);
		}
		made.add(e);
	}
	return [...made];
}
function showFins(e) {
	const on = e.on.value > .5;
	const w = on && e.post ? e.pw.value : 0;
	e.main.value = 1 - w;
	for (const f of e.fins) f.visible = on && w < 1;
	if (e.post) e.post.visible = w > 0 && !e.batched;
}
var mirrorOff = [];
MIRROR_PASS.before.add(() => {
	for (const e of all) {
		if (e.on.value < .5) continue;
		e.on.value = 0;
		for (const f of e.fins) f.visible = false;
		mirrorOff.push(e);
	}
});
MIRROR_PASS.after.add(() => {
	for (const e of mirrorOff) {
		e.on.value = 1;
		showFins(e);
	}
	mirrorOff.length = 0;
});
new THREE.Sphere();
new THREE.Vector3();

// ====================================================================================================
// 9. Pectoral fins
// pectTargets decides the shape of each pectoral fin (spread, flap phase, twist) from speed, braking and turning,
// and applyPectPose passes it to the shader (FishActor.pectAuto).
// ====================================================================================================
function smoothRange(x, a, b) {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
var lerp = THREE.MathUtils.lerp;
function pectHover() {
	return {
		ph: 0,
		amp: .85,
		rest: .06,
		reach: 0,
		dvAmp: .6,
		dvLag: .3,
		cup: .7,
		duty: .5,
		pause: 0,
		sweep: .22,
		sweepLag: .5,
		spread: .85,
		area: .5,
		spanLag: 1,
		flow: 0,
		upOff: 0,
		lowOff: 0,
		jet: 0,
		flut: .004,
		ripple: .17,
		roll: 0
	};
}
new THREE.Quaternion();
new THREE.Quaternion();
new THREE.Vector3();
new THREE.Vector3();
new THREE.Vector3();
new THREE.Vector3();
new THREE.Vector3();
var PECT_HOVER = pectHover();
function pectTargets(out, v, vf, o, lean) {
	out.forEach((p, k) => {
		Object.assign(p, PECT_HOVER);
		p.amp = .85 - .15 * v;
		p.dvAmp = .6 - .3 * v;
		p.dvLag = .3 * (1 - smoothRange(v, .3, .9));
		p.cup = .7 - .3 * v;
		p.pause = .25 * smoothRange(v, .6, 1);
		p.flow = .35 * Math.max(0, vf);
		p.sweep = .22 + .1 * v;
		p.spread = .85 - .15 * v;
		p.roll = lean[k] * (1 - smoothRange(v, .2, .5));
		const sp = o.spread;
		p.spread = lerp(p.spread, 1, sp);
		p.reach += .3 * sp;
		p.roll += .35 * sp;
		const b = o.brake;
		p.reach += 1.35 * b;
		p.amp = lerp(p.amp, .25, b);
		p.spread = lerp(p.spread, 1, b);
		p.area = lerp(p.area, 0, b);
		p.lowOff += .45 * b;
		p.dvLag = lerp(p.dvLag, -.3, b);
		p.sweep = lerp(p.sweep, .05, b);
		p.roll = lerp(p.roll, .8, b);
		const bk = o.back;
		p.reach += .9 * bk;
		p.amp = lerp(p.amp, .7, bk);
		p.duty = lerp(p.duty, .38, bk);
		p.dvLag = lerp(p.dvLag, -.45, bk);
		p.dvAmp = lerp(p.dvAmp, .85, bk);
		p.spread = lerp(p.spread, 1, bk);
		p.area = lerp(p.area, .25, bk);
		p.sweep = lerp(p.sweep, .1, bk);
		p.roll = lerp(p.roll, .6, bk);
	});
	const s = Math.abs(o.turn);
	if (s > 0) {
		const outer = o.turn > 0 ? out[0] : out[1];
		const inner = o.turn > 0 ? out[1] : out[0];
		outer.amp = lerp(outer.amp, 1.15, s);
		outer.reach += .35 * s;
		outer.dvAmp = lerp(outer.dvAmp, .3, s);
		outer.lowOff -= .1 * s;
		outer.ripple = lerp(outer.ripple, .2, s);
		outer.roll = lerp(outer.roll, .3, s);
		inner.amp = lerp(inner.amp, .45, s);
		inner.reach += .75 * s;
		inner.upOff += .45 * s;
		inner.lowOff += .05 * s;
		inner.spread = lerp(inner.spread, 1, s);
		inner.cup = lerp(inner.cup, .2, s);
		inner.ripple = lerp(inner.ripple, .22, s);
		inner.roll = lerp(inner.roll, .95, s);
	}
	const f = o.fold;
	if (f > 0) for (const p of out) {
		p.amp *= 1 - f;
		p.rest *= 1 - f;
		p.reach *= 1 - f;
		p.spread = lerp(p.spread, .08, f);
		p.area *= 1 - f;
		p.flow = lerp(p.flow, .6, f);
		p.sweep *= 1 - f;
		p.roll *= 1 - f;
		p.ripple *= 1 - .7 * f;
	}
}
var TAU = Math.PI * 2;
var PECT_MAP = {
	amp: .9,
	hold: .22,
	areaK: .3,
	strokeK: .75 / .9,
	phase: 0,
	close: .1,
	narrow: 1,
	stiff: 1,
	axisFwd: .35,
	axisOut: -.15,
	roll: .5,
	cup: .3,
	tipLag: .4,
	sweep: 1.4,
	feather: 0,
	spread: 0,
	ripple: .3
};
function applyPectPose(u, L, R) {
	if (!u.uPectNew) return;
	const M = PECT_MAP;
	const avg = (k) => (L[k] + R[k]) / 2;
	const amp = Math.max(L.amp, R.amp, .001);
	u.uFin.value.x = L.ph / TAU + M.phase;
	u.uFin.value.y = .3;
	u.uPectNew.value.set(1, M.amp * M.strokeK * amp, M.sweep * avg("sweep"), M.feather);
	u.uPectNew2.value.set(M.spread * avg("spread"), avg("dvLag") / TAU, M.tipLag * avg("spanLag") / TAU, clamp(1 - avg("dvAmp"), 0, 1));
	u.uPectNew3.value.set(M.cup * avg("cup") / TAU, M.ripple * avg("ripple"), M.roll * L.roll, M.roll * R.roll);
	u.uPectNew5?.value.set(avg("spread"), M.areaK * avg("area"), M.narrow, 1);
	u.uPectNew6?.value.set(M.stiff, M.axisFwd, M.axisOut, 1);
	u.uPectNew4.value.set(clamp((L.amp - R.amp) / amp, 0, 1) * .5, clamp((R.amp - L.amp) / amp, 0, 1) * .5, 0, 0);
	const base = (u.uSwim?.value.w ?? 0) + (u.uPectRest?.value ?? 0);
	const open = (P) => P.rest + P.reach + .5 * (P.upOff + P.lowOff) - P.flow * .5 - base - M.close + M.hold * clamp(P.amp / .5, 0, 1);
	u.uPect2.value.set(open(L), open(R), (R.ph - L.ph) / TAU, 0);
}

// ====================================================================================================
// 10. Public API
// MOTIONS, FISH, loadFish, fishStats, createFish. FishActor is one fish: update(dt) runs its behaviour for the current
// motion and sets the shader values (swim, flex, flutter, finMove, mouth, gill, lookAtViewer, lieOnFloor).
// ====================================================================================================
var MOTIONS = [
	{
		id: "swim",
		ja: "ゆったり泳ぐ",
		en: "Cruise",
		noteJa: "ふだんの速さ。ゆっくりの魚は尾を数回振っては体をまっすぐにして滑るのをくり返す",
		noteEn: "Everyday cruising speed. Slow species beat the tail a few times, then glide with a straight body.",
		onLine: false
	},
	{
		id: "power",
		ja: "全速で泳ぐ",
		en: "Full speed",
		noteJa: "その魚のいちばん速い泳ぎ。頭から尾まで体全体を大きくうねらせ、ひれを畳む",
		noteEn: "Top speed. The whole body undulates from head to tail and the fins fold back.",
		onLine: false
	},
	{
		id: "turn",
		ja: "曲がる",
		en: "Turning",
		noteJa: "左右へゆっくり向きを変えながら泳ぐ。体が曲がる側へ弧になり、ひれを舵のように傾ける",
		noteEn: "Swims while slowly turning left and right. The body arcs into the turn and the fins steer.",
		onLine: false
	},
	{
		id: "hover",
		ja: "止まる",
		en: "Hover",
		noteJa: "その場に止まって呼吸する。胸びれで漕ぎ、目がきょろきょろ動く（メバルは頭を上げ、タチウオは立ち泳ぎ）",
		noteEn: "Holds still and breathes, sculling with the pectoral fins while the eyes dart around (some species tilt up or stand vertical).",
		onLine: false
	},
	{
		id: "range",
		ja: "口・えら・ひれを開く",
		en: "Full range",
		noteJa: "4 秒に 1 回、口とえらぶたをいっぱいに開け、ひれを大きく広げてから体にぴったり畳む（動かせる範囲の見本）",
		noteEn: "Every 4 s the mouth and gill covers open fully and the fins spread wide, then everything closes and folds flat (range-of-motion demo).",
		onLine: false
	},
	{
		id: "bite",
		ja: "くわえて首を振る",
		en: "Bite & shake",
		noteJa: "ルアーをくわえて小さく首を振る。首で曲げ、体も C 字にしなる",
		noteEn: "Holds a lure and shakes its head gently, bending at the neck with a C-shaped body.",
		onLine: true
	},
	{
		id: "hooked",
		ja: "掛かって暴れる",
		en: "Hooked fight",
		noteJa: "針に掛かり、大きく首を振って粘る。ひれをいっぱいに広げる",
		noteEn: "Hooked and fighting with big head shakes, fins spread wide.",
		onLine: true
	},
	{
		id: "tired",
		ja: "弱って横倒し",
		en: "Exhausted",
		noteJa: "力が抜けて横に倒れ、尾をゆっくり小さく振る",
		noteEn: "Worn out, rolls onto its side and beats the tail slowly.",
		onLine: true
	},
	{
		id: "air",
		ja: "空中で暴れる",
		en: "Out of water",
		noteJa: "抜き上げられて糸にぶら下がり、尾を振ってねじれる。えらと口を大きくあえがせ、目がこちらを見る",
		noteEn: "Lifted out on the line: hangs head-up, twists and kicks, gasps with mouth and gills, and looks at you.",
		onLine: true
	},
	{
		id: "landed",
		ja: "床で跳ねる",
		en: "Flopping",
		noteJa: "床に横たわってピチピチ跳ねる。はじめは強く、だんだん弱く（2.4 秒ごとにくり返す）",
		noteEn: "Lies on its side on the deck and flops, strong at first then weaker (repeats every 2.4 s).",
		onLine: false
	}
];
var ON_LINE = new Set([
	"bite",
	"hooked",
	"tired",
	"air"
]);
var YOUNG = {
	isaki_young: {
		of: "isaki",
		ja: "イサキ（幼魚）",
		en: "Grunt (juvenile)",
		lengthCm: [15, 28]
	},
	plush_tetra: {
		of: "cardinal",
		ja: "ぬいぐるみのカージナルテトラ",
		en: "Plush cardinal tetra",
		lengthCm: [8, 10]
	},
	plush_turq: {
		of: "discus_turq",
		ja: "ぬいぐるみのディスカス・赤",
		en: "Plush discus, red turquoise",
		lengthCm: [18, 22]
	},
	plush_blue: {
		of: "discus_blue",
		ja: "ぬいぐるみのディスカス・青",
		en: "Plush discus, blue diamond",
		lengthCm: [18, 22]
	}
};
var speciesById = (id) => [...ALL_SPECIES, ...RESERVE_SPECIES].find((s) => s.id === id);
function paramsOf(id) {
	const sp = speciesById(YOUNG[id]?.of ?? id);
	return {
		cruise: sp.cruise,
		burst: sp.burst,
		glide: sp.glide,
		hoverPitch: sp.hoverPitch,
		upright: sp.upright ?? 0,
		maxBend: sp.maxBend ?? .15,
		finFlutter: sp.finFlutter ?? (v2dev(sp.id) ? .008 : 0),
		finFlag: sp.finFlag ?? (v2dev(sp.id) ? .035 : 0),
		finMove: sp.finMove ?? (v2dev(sp.id) ? 1 : 0),
		bodyHeight: sp.bodyHeight
	};
}
var FISH = listFish();
function refreshFish() {
	FISH.splice(0, FISH.length, ...listFish());
}
function listFish() {
	return Object.entries(photoFishFiles()).flatMap(([id, file]) => {
		const y = YOUNG[id];
		if (y) return [{
			id,
			file,
			ja: y.ja,
			en: y.en,
			lengthCm: y.lengthCm,
			typicalCm: (y.lengthCm[0] + y.lengthCm[1]) / 2
		}];
		const sp = speciesById(id);
		if (!sp) return [];
		const lengthCm = [sp.lengthCm[0], sp.lengthCm[1]];
		return [{
			id,
			file,
			ja: recordKey(sp, false),
			en: sp.en,
			lengthCm,
			typicalCm: Math.round((lengthCm[0] + lengthCm[1]) / 2 * 10) / 10
		}];
	});
}
async function loadFish(baseUrl, ids) {
	await loadPhotoFish(baseUrl, {
		only: ids,
		fixed: false
	});
}
function fishStats(id) {
	const i = photoFishInfo(id);
	return i ? {
		hiTris: i.file.hi,
		loTris: i.file.lo,
		texture: i.texture
	} : null;
}
var v2dev = (id) => FISH_V2_REBUILT.has(id) && true;
var rand = (a, b) => a + (b - a) * Math.random();
var clamp = THREE.MathUtils.clamp;
var smooth = THREE.MathUtils.smoothstep;
var AXIS_X = new THREE.Vector3(1, 0, 0);
var AXIS_Y = new THREE.Vector3(0, 1, 0);
var AXIS_Z = new THREE.Vector3(0, 0, 1);
var MOUTH = .47;
var SAMPLE_BL = {
	swim: {
		knee: 1.5,
		top: 2
	},
	power: {
		knee: 7,
		top: 10
	}
};
var SWIM_FIN_GAIN = [
	.35,
	.1,
	.6,
	.35
];
var FIN_GAIN_ONE = [
	1,
	1,
	1,
	1
];
var SWIM_PECT_FLAT = 1;
function softCap(bl, c) {
	if (bl <= c.knee) return bl;
	const w = c.top - c.knee;
	return c.knee + w * (1 - Math.exp(-(bl - c.knee) / w));
}
var Gaze = class {
	on = true;
	left = 1 + Math.random() * 2;
	amount = 0;
	update(dt) {
		this.left -= dt;
		if (this.left <= 0) {
			this.on = !this.on;
			this.left = this.on ? 2 + Math.random() * 2 : .8 + Math.random() * 1.2;
		}
		this.amount += ((this.on ? 1 : 0) - this.amount) * Math.min(1, dt * 6);
		return this.amount;
	}
};
var SHAKE = {
	bite: THREE.MathUtils.degToRad(9),
	hooked: THREE.MathUtils.degToRad(25),
	tired: .04
};
var PECT_FREE = new Set([
	"swim",
	"power",
	"turn",
	"hover",
	"range",
	"bite"
]);
var FishActor = class FishActor {
	object = new THREE.Group();
	info;
	length;
	floorY;
	motion = "swim";
	style = { ...GAME_STYLE };
	drive = null;
	pectAuto = true;
	static softFins = true;
	body = new THREE.Group();
	plush;
	pectSt = {
		ph: Math.random(),
		P: [pectHover(), pectHover()],
		flat: null
	};
	mesh;
	p;
	gaze = new Gaze();
	seed = Math.random() * 100;
	base = new THREE.Quaternion();
	time = Math.random() * 100;
	phase = Math.random() * 10;
	finClock = Math.random() * 100;
	finFold = 0;
	finPect = .12;
	finGain = null;
	gillPhase = Math.random() * 10;
	mouthOpen = 0;
	shakePhase = Math.random() * 10;
	shakeAmp = 0;
	shakeAngle = 0;
	shakeShown = 0;
	roll = 0;
	pitch = 0;
	yaw = 0;
	exert = 0;
	speed = 0;
	prevSpeed = 0;
	decel = 0;
	intent = 0;
	turn = 0;
	thrust = 1;
	bursting = true;
	gaitT = Math.random();
	flop = 2.4;
	constructor(id, lengthCm) {
		const info = FISH.find((f) => f.id === id);
		if (!info) throw new Error(`unknown fish: ${id}`);
		this.info = info;
		this.length = (lengthCm ?? info.typicalCm) / 100;
		const mesh = buildPhotoFish(id, this.length);
		if (!mesh) throw new Error(`fish not loaded: ${id} (call loadFish first)`);
		this.mesh = mesh;
		this.p = paramsOf(id);
		this.floorY = -this.length * this.p.bodyHeight * .2;
		this.plush = id.startsWith("plush_");
		this.body.add(mesh.root);
		this.object.add(this.body);
		if (FishActor.softFins && !this.plush) addSoftFins(this.object, true);
	}
	setMotion(m) {
		if (m === this.motion) return;
		this.motion = m;
		this.flop = 2.4;
	}
	setDetail(d) {
		const lod = this.mesh.root.children[0];
		lod.autoUpdate = d === "auto";
		if (d !== "auto") lod.levels.forEach((l, i) => l.object.visible = d === "low" ? i === lod.levels.length - 1 : i === 0);
		else this.mesh.detail(true);
	}
	get currentSpeed() {
		return this.speed;
	}
	getMouth(out = new THREE.Vector3()) {
		return out.set(0, 0, this.length * MOUTH).applyQuaternion(this.body.quaternion);
	}
	update(dt) {
		const L = this.length;
		const m = this.motion;
		const p = this.p;
		const st = this.style;
		const lure = ON_LINE.has(m) || m === "landed";
		this.time += dt;
		const drive = this.drive;
		if (!lure) {
			const Lb = Math.max(L, .05);
			const want = drive ? Math.max(0, drive.speed) : m === "swim" || m === "turn" ? softCap(p.cruise / Lb, SAMPLE_BL.swim) * Lb : m === "power" ? softCap(p.burst / Lb, SAMPLE_BL.power) * Lb : 0;
			const bl = want / Lb;
			const inter = p.glide * (1 - smooth(bl, 1, 2.5));
			let target = want;
			let accel = 1.5;
			if (inter < .05) {
				this.thrust += (1 - this.thrust) * Math.min(1, dt * 4);
				this.intent = want;
			} else {
				this.gaitT -= dt;
				if (this.gaitT <= 0) {
					this.bursting = !this.bursting;
					this.gaitT = this.bursting ? rand(.3, .7) : rand(.3, 1.4) * inter * 2.5;
				}
				if (this.bursting) {
					this.thrust += (1 - this.thrust) * Math.min(1, dt * 8);
					target = want * (1 + inter * 1.5);
					accel = 3;
					this.intent = target;
				} else {
					this.thrust += (.12 - this.thrust) * Math.min(1, dt * 5);
					target = 0;
					accel = .8;
					this.intent = want;
				}
			}
			this.speed += (target - this.speed) * Math.min(1, dt * accel);
			let yawRate = 0;
			if (drive) yawRate = drive.turnRate;
			else if (m === "turn") {
				const k = this.bursting || inter < .05 ? 1 : .15;
				yawRate = .9 * Math.cos(this.time * .45) * k - .3 * this.yaw;
			}
			this.yaw = m === "turn" && !drive ? this.yaw + yawRate * dt : this.yaw * (1 - Math.min(1, dt * 2));
			this.turn += (yawRate - this.turn) * Math.min(1, dt * 5);
		} else {
			this.speed += (0 - this.speed) * Math.min(1, dt * 3);
			this.intent = 0;
			this.yaw *= 1 - Math.min(1, dt * 2);
			this.turn -= this.turn * Math.min(1, dt * 5);
		}
		this.shakeShown = this.shakeAngle;
		this.shakeAmp += ((SHAKE[m] ?? 0) - this.shakeAmp) * Math.min(1, dt * 4);
		const shakeHz = 1.3 / Math.sqrt(Math.max(L, .1));
		this.shakePhase += dt * Math.PI * 2 * shakeHz;
		this.shakeAngle = this.shakeAmp * Math.sin(this.shakePhase);
		let freq;
		let amp;
		let roll = clamp(-this.turn * .35, -.6, .6);
		let exert = 0;
		if (m === "landed") {
			this.flop -= dt;
			if (this.flop <= 0) this.flop = 2.4;
			const vigor = Math.max(.25, this.flop / 2.4);
			freq = 4 + 4 * vigor;
			amp = .12 + .25 * vigor;
			roll = -Math.PI / 2;
		} else if (m === "air") {
			freq = 7 * st.airFreq;
			amp = .3 * st.airAmp;
			roll = Math.sin(this.time * 9) * .7;
		} else if (m === "tired") {
			freq = 1.8;
			amp = .05;
			roll = -1.3;
		} else if (m === "hooked") {
			freq = 4.5;
			amp = .18;
		} else if (m === "bite") {
			freq = 4;
			amp = .11;
		} else {
			const bl = this.speed / Math.max(L, .05);
			freq = (4 * bl + 4) / 3 * (.35 + .65 * this.thrust);
			amp = (.035 + Math.min(bl / 6, 1) * .09) * (.2 + .8 * this.thrust);
			exert = smooth(bl, 3, 6);
		}
		exert *= st.burst;
		this.exert += (exert - this.exert) * Math.min(1, dt * 3);
		freq /= 1 + .8 * this.exert;
		amp *= 1 + .5 * this.exert;
		const lock = m === "bite" || m === "hooked" ? st.tailLock : 0;
		if (lock > 0) {
			freq = THREE.MathUtils.lerp(freq, shakeHz, lock);
			amp *= 1 + .6 * lock;
		}
		this.phase += dt * Math.PI * 2 * freq;
		if (lock > 0) {
			const d = this.shakePhase + st.tailOffset - this.phase;
			this.phase += Math.atan2(Math.sin(d), Math.cos(d)) * lock * Math.min(1, dt * 6);
		}
		const shaking = ON_LINE.has(m);
		const neck = shaking ? this.shakeShown * st.neckFlex : 0;
		const cBend = shaking ? -st.bodyBend * this.shakeShown / Math.max(L, .05) : 0;
		this.mesh.flex(neck, st.neckAt - .1, st.neckAt + .1, cBend, st.recoil, this.exert);
		const flow = lure ? 1 : Math.min(1, this.speed / Math.max(L, .05) / 3);
		this.finClock += dt * (1 + .6 * flow);
		const flag = p.finFlag * st.flag * (.6 + .7 * flow);
		this.mesh.flutter(this.finClock, p.finFlutter * st.flutter * (1 + .4 * flow), flag, this.seed % 1);
		const muscle = p.finMove * st.finMove;
		if (dt > 0) {
			const d = lure ? 0 : Math.max(0, (this.prevSpeed - this.speed) / dt) / Math.max(L, .05);
			this.decel += (d - this.decel) * Math.min(1, dt * 6);
			this.prevSpeed = this.speed;
		}
		const plan = this.finPlan(m);
		this.finFold += (plan.fold - this.finFold) * Math.min(1, dt * 3);
		let steer = lure ? 0 : clamp(this.turn * .3, -.35, .35);
		let pect = .6 * (.25 - .15 * this.finFold + Math.min(.3, this.decel * .1));
		let whim = st.finWhim;
		const m1 = Math.min(1, muscle);
		const gainTo = m === "swim" ? SWIM_FIN_GAIN : FIN_GAIN_ONE;
		const g = this.finGain ??= [...gainTo];
		for (let i = 0; i < 4; i++) g[i] += (gainTo[i] - g[i]) * Math.min(1, dt * 2);
		this.mesh.finGain?.(g[0], g[1], g[2], g[3]);
		if (m === "range") {
			const s = .5 - .5 * Math.cos(this.time * Math.PI * .5);
			this.mesh.finMove(this.finClock, .4 * s, 1 - s, 0, 0, -.6 + 1.02 * s, 0);
			this.mesh.gill(GILL_MAX * s);
			this.mesh.mouth(this.mesh.mouthMax * s);
		} else {
			this.mesh.finMove(this.finClock, plan.sway * muscle, this.finFold * m1, steer * muscle, plan.wobble * m1, pect * muscle, whim * m1);
			this.gillPhase += dt * Math.PI * 2 * BREATH_HZ;
			const gill = GILL_MAX * (.5 - .5 * Math.cos(this.gillPhase));
			const mouth = .6 * (this.mesh.mouthMax || .35) * (.5 - .5 * Math.cos(this.gillPhase + 1.4));
			this.mouthOpen += (mouth - this.mouthOpen) * Math.min(1, dt * 12);
			const aloft = m === "air";
			this.mesh.gill(gill * st.gill * (aloft ? st.airGill : 1));
			this.mesh.mouth(this.mouthOpen * st.mouth * (aloft ? st.airMouth : 1));
		}
		this.mesh.lookAtViewer(m === "air" || m === "landed" ? this.gaze.update(dt) : 0);
		let bend = -this.turn / Math.max(this.speed, .15, .5 * L);
		const most = p.maxBend / (.325 * .65 * L);
		bend = clamp(bend, -most, most);
		this.mesh.swim(this.phase, amp, bend, this.time);
		this.roll += (roll - this.roll) * Math.min(1, dt * 4);
		this.mesh.lieOnFloor(m === "landed" ? -Math.sin(this.roll) : 0);
		const bl = Math.max(this.speed, this.intent) / Math.max(L, .05);
		let pitch = lure ? 0 : p.hoverPitch * (1 - smooth(bl, .5, 2));
		if (!lure && p.upright) pitch = Math.max(pitch, p.upright * (1 - smooth(bl, .1, .35)));
		this.pitch += (pitch - this.pitch) * Math.min(1, dt * 1.5);
		const up = m === "air" ? -Math.PI / 2 : 0;
		this.base.slerp(new THREE.Quaternion().setFromAxisAngle(AXIS_X, up), Math.min(1, dt * 6));
		const q = this.body.quaternion;
		q.setFromAxisAngle(AXIS_Y, this.yaw + (shaking ? this.shakeShown : 0)).multiply(this.base);
		q.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, -this.pitch));
		q.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, this.roll));
		if (this.plush) this.plushPose();
		if (this.pectAuto) this.sharedPect(dt);
	}
	plushPose() {
		const m = this.mesh;
		m.flex(0, .3, .5, 0, 0, 0);
		m.flutter(0, 0, 0, 0);
		m.finMove(0, 0, .4, 0, 0, 0, 0);
		m.mouth(0);
		m.gill(0);
		m.swim(this.phase, 0, 0, this.time);
	}
	sharedPect(dt) {
		const u = this.mesh.uniforms;
		if (!u?.uPectNew) return;
		if (!PECT_FREE.has(this.motion)) {
			u.uPectNew4.value.z = this.pectSt.flat = 0;
			u.uPectNew5.value.z = PECT_MAP.narrow;
			return;
		}
		const st = this.pectSt;
		const v = Math.abs(this.speed / this.length);
		st.ph += dt * (1.1 + 1 * Math.min(1, v));
		const turn = clamp(this.turn * .5, -1, 1);
		const m = this.motion;
		pectTargets(st.P, Math.min(v, 1), v, {
			brake: clamp(this.decel * .25, 0, 1),
			back: 0,
			spread: m === "bite" ? .6 : 0,
			fold: m === "power" ? .5 : 0,
			turn,
			hz: 0
		}, [0, 0]);
		st.P[0].ph = st.P[1].ph = st.ph * Math.PI * 2;
		applyPectPose(u, st.P[0], st.P[1]);
		const flatTo = m === "swim" ? 1 : 0;
		st.flat ??= flatTo;
		st.flat += (flatTo - st.flat) * Math.min(1, dt * 2);
		u.uPectNew4.value.z = SWIM_PECT_FLAT * st.flat;
		u.uPectNew5.value.z *= 1 + -.7 * st.flat;
	}
	finPlan(m) {
		let r;
		if (m === "landed" || m === "air") r = [
			.3,
			.4,
			.6
		];
		else if (m === "tired") r = [
			.55,
			.08,
			.5
		];
		else if (m === "hooked") r = [
			.3,
			.35,
			.6
		];
		else if (m === "bite") r = [
			.35,
			.25,
			.6
		];
		else {
			const fast = smooth(this.speed / Math.max(this.length, .05), 1.5, 4);
			r = [
				.4 + .35 * fast,
				.2 - .14 * fast,
				.6 - .2 * fast
			];
			r[0] -= Math.min(.4, this.decel * .12) + Math.min(.2, Math.abs(this.turn) * .1);
		}
		return {
			fold: clamp(r[0], 0, 1),
			sway: r[1],
			wobble: r[2]
		};
	}
	dispose() {
		this.object.removeFromParent();
		this.object.traverse((o) => {
			const mesh = o;
			if (mesh.isMesh) mesh.material.dispose();
		});
	}
};
function createFish(id, lengthCm) {
	return new FishActor(id, lengthCm);
}
export { FISH, FishActor, MOTIONS, SOFT_FINS, createFish, fishStats, loadFish, refreshFish };
