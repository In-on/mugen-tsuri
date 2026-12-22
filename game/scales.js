import * as THREE from 'three';
// 魚の表面のうろこの質感（無限釣り用）。魚の写真に写っているうろこの明暗を細かい凹凸として読み取り、
// 模様とずれない1枚ずつのうろこのふくらみと、うっすらした光沢（見る角度で少し色づく銀色のつや）を足す。
// うろこの無い魚は凹凸をほとんど付けず、ぬれた肌のつやだけにする。
const words = s => s.trim().split(/\s+/);
const SKIN = new Set(words(`jinbei utsubo unagi maanago gonzui torafugu kusafugu harisenbon abeny kawahagi umazurahagi
  tatsunootoshigo gamingchinanago nishikianago chinanago tachiuo pandacory sterbai otocinclus dojou shimadojou clownloach
  mandarin houbou glasscat hatahata`));
// 全体の調整：凹凸の深さ、つやの細さ（小さいほど鋭い）、直接の光の照り、まわりの映りこみ
export const scaleLook = { value: new THREE.Vector4(.0016, .34, 2.3, .55) };

// x：凹凸の深さ（体長に対して）、y：光沢の強さ、z：体長
export function setScale(v, id, a) {
  v.set(SKIN.has(id) ? .2 : 1, id === 'tachiuo' ? 1.4 : 1, a.swim.length);
}

export const SCALE_HEAD = `
uniform vec3 uScale;
uniform vec4 uScaleLook;
float scaleGloss = 0.0;
vec3 scaleTint = vec3(1.0);
// 写真の細かい明暗だけを取り出す（大きなもようや色の差は除く）
#define scaleH(uv) dot(textureGrad(map, uv, u0, u1).rgb - textureGrad(map, uv, u0 * 10.0, u1 * 10.0).rgb, vec3(0.299, 0.587, 0.114))
`;
// 法線が決まったあと、光の計算の前
export const SCALE_NORMAL = `
vec2 u0 = dFdx(vMapUv), u1 = dFdy(vMapUv);
vec3 e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition), m0 = dFdx(vModel);
if (gl_FrontFacing && vRim < 0.5 && (vPart < 0.5 || (vPart > 6.5 && vPart < 8.5))) {
  scaleGloss = uScale.y;
  float h0 = scaleH(vMapUv);
  vec2 dH = vec2(scaleH(vMapUv + u0) - scaleH(vMapUv - u0), scaleH(vMapUv + u1) - scaleH(vMapUv - u1)) * 0.5;
  // 体長あたりの深さ → 画面上の傾き
  float worldL = uScale.z * length(e0) / max(length(m0), 1e-7);
  vec3 r1 = cross(e1, normal), r2 = cross(normal, e0);
  float det = dot(e0, r1);
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2) * worldL * uScaleLook.x * 10.0 * uScale.x / max(abs(det), 1e-9);
  g *= 1.0 / (1.0 + length(g) * 1.6);                       // もようの境目で折れすぎないように
  g *= smoothstep(0.1, 0.45, abs(dot(normal, normalize(vViewPosition))));
  normal = normalize(normal - g);
  scaleGloss *= clamp(1.0 + h0 * 4.0, 0.4, 1.6);            // うろこの中央は照り、ふちは沈む
  roughnessFactor = mix(roughnessFactor, uScaleLook.y, min(scaleGloss, 1.0));
  float sv = abs(dot(normal, normalize(vViewPosition)));
  scaleTint = mix(vec3(1.0), 0.8 + 0.4 * cos(6.2832 * (sv * 1.3 + vec3(0.0, 0.33, 0.67))), 0.35);
  // 照りに魚自身の色をのせる（白くかすませず、金魚は金色、サバは銀色に光る）
  scaleTint *= mix(vec3(1.0), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.05), 0.6);
}
`;
