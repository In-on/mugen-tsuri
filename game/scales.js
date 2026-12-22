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

// ---- 水中の光（釣った後の画面で、魚の体に当たる光） ----
// 真上からの光で背中が白く照り、水面のゆらぎの光が体の上を流れ、お腹のふちは下からの照り返しで光る
// x：時刻、y：強さ（釣った後の画面だけ WATER_POWER。釣り場では 0）、z：背中の照り、w：ゆらぎの光
export const waterLook = { value: new THREE.Vector4(0, 0, .6, .6) };
export const WATER_POWER = .7;   // 光全体の強さ（0 で光なし、1 で最大）
const WATER_HEAD = `
uniform vec4 uWater;
// 水面のゆらぎでできる、光の網（0〜1）
float waterNet(vec2 p, float t) {
  p += 0.55 * vec2(sin(p.y * 1.3 + t * 0.9), cos(p.x * 1.1 - t * 0.7));
  p += 0.3 * vec2(sin(p.y * 2.7 - t * 1.1), cos(p.x * 2.3 + t * 0.8));
  float a = abs(sin(p.x + t * 0.35) + sin(p.x * 0.5 + p.y * 0.87 - t * 0.3) + sin(p.x * 0.5 - p.y * 0.87 + t * 0.25));
  return pow(1.0 - a / 3.0, 5.0);
}
`;
const waterLight = shine => `
if (uWater.y > 0.0) {
  vec3 wV = normalize(vViewPosition);
  vec3 wP = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition;
  vec3 wN = (vec4(normal, 0.0) * viewMatrix).xyz;
  float wS = ${shine};
  // 光は斜め上から入るので、体の低いところほど少しずれて映る
  vec2 wQ = vec2(wP.x + wP.y * 0.35, wP.z * 0.8 + wP.y * 0.45) * 15.0;
  float net = smoothstep(0.1, 0.8, waterNet(wQ, uWater.x));
  float band = 0.5 + 0.5 * sin(wP.x * 5.0 + wP.y * 1.6 - uWater.x * 0.9 + 1.2 * sin(uWater.x * 0.37 + wP.x * 2.0));
  float lit = net * (0.4 + 0.9 * band) * uWater.w;
  float up = smoothstep(-0.5, 0.85, wN.y);
  float amt = uWater.y;
  // 光の色は、当たった所の魚の色を明るく鮮やかにした色（赤い魚は赤く、青い魚は青く光る。白い所は白いまま）
  vec3 wC = diffuseColor.rgb;
  float wL = dot(wC, vec3(0.299, 0.587, 0.114));
  wC = max(mix(vec3(wL), wC, 1.5), 0.0);
  wC = mix(vec3(1.0), wC / max(max(wC.r, max(wC.g, wC.b)), 0.04), 0.8);
  // 上は明るく、下は少し暗く。そこへゆらぎの光が流れる
  vec3 wD = vec3(mix(0.5, 0.74, up)) + wC * (lit * (0.7 + 1.0 * up) + 0.16 * band * up);
  reflectedLight.directDiffuse *= mix(vec3(1.0), wD, amt);
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), wD, amt);
  // 背中の照り：細い照りと、まわりのやわらかいにじみ
  vec3 wH = normalize(normalize((viewMatrix * vec4(0.12, 1.0, 0.2, 0.0)).xyz) + wV);
  float nh = max(dot(normal, wH), 0.0);
  float key = (pow(nh, 60.0) * 1.35 + pow(nh, 16.0) * 0.12) * smoothstep(0.08, 0.5, dot(normal, wV));
  reflectedLight.directSpecular *= mix(1.0, 0.25, amt); reflectedLight.indirectSpecular *= mix(1.0, 0.6, amt);
  reflectedLight.directSpecular += wC * key * wS * (0.22 + 2.4 * lit + 0.8 * band * band) * uWater.z * amt;
  reflectedLight.directSpecular += wC * lit * up * 0.05 * amt;   // 暗い色の魚でも、ほんのり色づいて見えるように
  // お腹のふちの照り返し
  float rim = pow(1.0 - max(dot(normal, wV), 0.0), 2.6) * smoothstep(0.1, -0.75, wN.y);
  reflectedLight.directSpecular += (0.25 * wC + diffuseColor.rgb) * rim * 0.45 * amt;
}
`;
export const WATER_FISH = waterLight('scaleShine');
// イカ・エビなど、別の作りの素材にも同じ光を足す
export function addWaterLight(root, shine) {
  root.traverse(o => {
    for (const m of [].concat(o.material ?? [])) {
      if (!m.isMeshStandardMaterial || m.userData.water) continue;
      m.userData.water = true;
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
      m.onBeforeCompile = (sh, r) => {
        prev.call(m, sh, r);
        sh.uniforms.uWater = waterLook;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WATER_HEAD)
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + waterLight(shine.toFixed(2)));
      };
      m.customProgramCacheKey = () => key() + '-water';
      m.needsUpdate = true;
    }
  });
}

export const SCALE_HEAD = `
uniform vec3 uScale;
uniform vec4 uScaleLook;
${WATER_HEAD}float scaleGloss = 0.0, scaleShine = 0.0;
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
  scaleShine = uScale.x > 0.5 ? clamp(0.4 + h0 * 13.0, 0.12, 2.4) : 0.8;   // うろこの山だけがキラッと光る
  scaleGloss *= clamp(1.0 + h0 * 4.0, 0.4, 1.6);            // うろこの中央は照り、ふちは沈む
  roughnessFactor = mix(roughnessFactor, uScaleLook.y, min(scaleGloss, 1.0));
  float sv = abs(dot(normal, normalize(vViewPosition)));
  scaleTint = mix(vec3(1.0), 0.8 + 0.4 * cos(6.2832 * (sv * 1.3 + vec3(0.0, 0.33, 0.67))), 0.35);
  // 照りに魚自身の色をのせる（白くかすませず、金魚は金色、サバは銀色に光る）
  scaleTint *= mix(vec3(1.0), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.05), 0.6);
}
`;
