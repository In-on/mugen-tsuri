# リールを巻く音の候補を合成して WAV に書き出す（ゲームでは同じ作りを WebAudio で鳴らす）
# 使い方: python reel_sounds.py <出力フォルダ>
import sys, os, wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(3)

def t_(d): return np.arange(int(SR * d)) / SR
def noise(d): return rng.standard_normal(int(SR * d))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'bandpass', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'lowpass', fs=SR, output='sos'), x)
def env(d, a=.12, r=.35):
    t = t_(d); e = np.ones_like(t)
    e *= np.clip(t / a, 0, 1); e *= np.clip((d - t) / r, 0, 1); return e
def crank(t, hz, depth, sharp=1.0):
    # ハンドルを回すたびの強弱（周期 hz）。ゆらぎを足して機械っぽさを減らす
    ph = 2 * np.pi * np.cumsum(hz * (1 + .06 * np.sin(2 * np.pi * .7 * t))) / SR
    return 1 - depth + depth * (.5 + .5 * np.sin(ph)) ** sharp
def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * .7
    y = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(os.path.join(out, name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes())

D = 3.6; t = t_(D)

# 1) シュルシュル（基本）: 糸がスプールに巻かれる擦れ音＋ハンドルの回転
line = bp(noise(D), 1100, 3600) * crank(t, 7.5, .55, 1.5)
body = bp(noise(D), 160, 420) * crank(t, 2.2, .5) * .9
save("reel_1_shuru.wav", (line * .8 + body) * env(D))

# 2) 重めのシュルル: 低めの擦れ音と、重い回転のうなり
line = bp(noise(D), 500, 1700, 3) * crank(t, 5.5, .6, 1.3)
rumble = lp(noise(D), 140, 3) * crank(t, 1.8, .55) * 3.0
save("reel_2_heavy.wav", (line + rumble) * env(D))

# 3) 糸が張ったシュルシュル: 負荷で少し音程が上下する擦れ音＋低いうなり
f0 = 650 + 220 * np.sin(2 * np.pi * .35 * t) + 90 * np.sin(2 * np.pi * 1.9 * t)
n = noise(D); y = np.zeros_like(n)
# ゆっくり動く共鳴（細い帯域）を小さなブロックで切り替えて作る
blk = 512
for i in range(0, len(n), blk):
    c = f0[i]; seg = n[max(0, i - 2048): i + blk]
    y[i:i + blk] = bp(seg, c * .8, c * 1.25, 2)[-len(n[i:i + blk]):]
tense = y * crank(t, 6.5, .45)
rumble = lp(noise(D), 180, 3) * crank(t, 2.0, .5) * 2.2
hiss = bp(noise(D), 2500, 6000) * .15
save("reel_3_tension.wav", (tense + rumble + hiss) * env(D))

# 4) 大型リールの重い回転音: ギアの低い唸り（音程あり）＋なめらかな擦れ
gear_hz = 95 * (1 + .04 * np.sin(2 * np.pi * 2.1 * t))
ph = 2 * np.pi * np.cumsum(gear_hz) / SR
gear = sum(np.sin(k * ph) / k ** 1.3 for k in range(1, 9))
gear = lp(gear, 900) * crank(t, 2.1, .4) * .5
fric = bp(noise(D), 700, 2200) * crank(t, 6.3, .5, 1.4) * .7
save("reel_4_bigreel.wav", (gear + fric + lp(noise(D), 120) * 1.5) * env(D))

print("ok")

# ---- 追加の候補 ----
# 5) ローターが空気を切るシュッシュッ＋糸の擦れ（スピニングリール風）
rot = bp(noise(D), 300, 1200, 3) * crank(t, 4.4, .8, 3.0) * 1.3
line = bp(noise(D), 900, 2400) * crank(t, 8.8, .35) * .6
save("reel_5_rotor.wav", (rot + line + lp(noise(D), 150) * 1.2) * env(D))

# 6) 低くてどっしりしたゴロゴロ＋シュルル（ベアリングの重い転がり）
roll = lp(noise(D), 220, 4) * crank(t, 1.7, .5) * 4.0
grain = bp(noise(D), 60, 160, 2) * (1 + .5 * np.sin(2 * np.pi * 23 * t)) * 2.0
line = bp(noise(D), 400, 1100, 3) * crank(t, 5.0, .55, 1.4) * .9
save("reel_6_deep.wav", (roll + grain + line) * env(D))

# 7) 水から上がる糸のシャー＋重い巻き（濡れた感じ）
wet = bp(noise(D), 1500, 5000) * (0.6 + .4 * np.abs(np.sin(2 * np.pi * 1.1 * t))) * .5
drops = np.zeros(len(t))
for c in rng.uniform(.2, D - .3, 14):
    i = int(c * SR); n_ = int(.03 * SR); f = rng.uniform(900, 1600)
    k = np.arange(n_) / SR; drops[i:i + n_] += np.sin(2 * np.pi * f * (1 + 8 * k) * k) * np.exp(-k * 120) * .6
body = bp(noise(D), 300, 900, 3) * crank(t, 5.2, .55, 1.3) + lp(noise(D), 160) * 1.5
save("reel_7_wet.wav", (wet + drops + body) * env(D))

# 8) ゆっくり力強く巻く（ひと巻きごとに重く沈む）
slow = crank(t, 1.25, .75, 2.0)
line = bp(noise(D), 450, 1400, 3) * crank(t, 4.0, .5, 1.3) * slow
thump = lp(noise(D), 110, 4) * slow * 4.5
save("reel_8_slowpower.wav", (line + thump) * env(D))

# 9) 速巻きの連続したシュルルルル（なめらか・中音）
line = bp(noise(D), 700, 2000, 3) * crank(t, 11.0, .3)
whirr = bp(noise(D), 180, 500, 2) * crank(t, 3.3, .35) * 1.2
save("reel_9_fast.wav", (line + whirr) * env(D))
print("more ok")
