# Music bed + SFX synthesised in numpy, voice-over laid on the timeline, music ducked under voice.
import json, wave, numpy as np
SR = 44100
tl = json.load(open("tl.json", encoding="utf-8")); T = tl[-1]["e"]
N = int(T * SR) + SR
rng = np.random.default_rng(11)
t_all = np.arange(N) / SR
S = {x["id"]: x for x in tl}
def W(sid, word, n=1):
    x = S[sid]
    for o, w in x["words"]:
        if w.lower().strip(".,?'") == word.lower():
            n -= 1
            if n == 0: return x["vo"] + o
    raise KeyError(word)
def note(m): return 440 * 2 ** ((m - 69) / 12)
def env(n, a, r):
    e = np.ones(n); A = min(int(a*SR), n); R = min(int(r*SR), n)
    if A: e[:A] = np.linspace(0, 1, A)
    if R: e[-R:] *= np.linspace(1, 0, R)
    return e
def add(buf, start, sig):
    i = int(start*SR); j = min(N, i+len(sig)); buf[i:j] += sig[:j-i]
def bandnoise(n, lo, hi):
    x = rng.standard_normal(n); F = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1/SR)
    F[(f < lo) | (f > hi)] = 0; y = np.fft.irfft(F, n); return y / (np.abs(y).max() + 1e-9)
def pad(freqs, dur, vol=.06):
    n = int(dur*SR); t = np.arange(n)/SR; y = np.zeros(n)
    for f in freqs:
        for det in (-0.1, 0.0, 0.1):
            ff = f * 2 ** (det/12)
            for h, a in ((1, 1), (2, .3), (3, .12)):
                y += a * np.sin(2*np.pi*ff*h*t + rng.uniform(0, 6.28))
    return vol * y / len(freqs) / 3 * env(n, .5, .7)
def tone(f, dur, vol, decay):
    k = int(dur*SR); kt = np.arange(k)/SR
    return vol * (np.sin(2*np.pi*f*kt) + .25*np.sin(2*np.pi*2*f*kt)) * np.exp(-kt*decay)
music = np.zeros(N); sfx = np.zeros(N)

# hook: warm pad + neon hum while the school draws, uneasy note on "But"
h0 = S["hook"]["s"]; b0 = S["blind"]["s"]; rv = S["reveal"]["s"]
add(music, h0, pad([note(50), note(57), note(62)], W("hook","But") - h0 + .4, .05))
add(music, W("hook","But"), pad([note(49), note(56), note(61)], b0 - W("hook","But") + .3, .05))
for w in ("really", "know", "happening"): add(sfx, W("hook", w), tone(note(76), .5, .06, 9))
add(sfx, W("hook","today") - .1, tone(note(70), .8, .08, 5))
# blind: tense drone, notification buzzes, stamp hit
n = int((rv-b0)*SR); t = np.arange(n)/SR
add(music, b0, (np.sin(2*np.pi*55*t)+.5*np.sin(2*np.pi*58.3*t))*np.linspace(.1, .26, n)*env(n, .6, .3))
k = int(2.0*SR); kt = np.arange(k)/SR
boom = .5*np.sin(2*np.pi*np.cumsum(70*np.exp(-kt*1.6)+34)/SR)*np.exp(-kt*2.4) + .15*bandnoise(k, 100, 6000)*np.exp(-kt*9)
for w in ("Pending", "Forgotten", "Late", "And"):
    at = W("blind", w) - .1
    for q in (0, .12): add(sfx, at+q, .09*np.sign(np.sin(2*np.pi*180*np.arange(int(.08*SR))/SR))*env(int(.08*SR), .005, .03))
add(sfx, W("blind","about") - .05, boom*.7)
n = int(.9*SR); p = np.linspace(0, 1, n)
add(music, rv - .9, (.08*np.sin(2*np.pi*np.cumsum(200+900*p**2)/SR) + .07*bandnoise(n, 400, 8000)) * p**2.5)
add(sfx, rv, boom)
for i, m in enumerate([81, 85, 88, 93]): add(sfx, rv + .08 + i*.07, tone(note(m), .8, .06, 6))
# groove from reveal to outro
prog = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]]
start, end = rv + .1, S["outro"]["s"] + .2
cd = 2.2; i = 0; t0 = start
while t0 < end:
    ch = prog[i % 4]; add(music, t0, pad([note(m) for m in ch], cd + .7, .05))
    add(music, t0, .09*np.sin(2*np.pi*note(ch[0]-12)*np.arange(int(cd*SR))/SR)*env(int(cd*SR), .03, .4))
    for j in range(8):
        m = ch[[0, 2, 3, 2, 1, 2, 3, 2][j]] + 12
        add(music, t0 + j*cd/8, .045*tone(note(m), .45, 1, 8))
    if t0 >= S["fees"]["s"] - .5:
        for j in range(4):
            kk = int(.35*SR); kt = np.arange(kk)/SR
            add(music, t0+j*cd/4, .26*np.sin(2*np.pi*np.cumsum(48+110*np.exp(-kt*30))/SR)*np.exp(-kt*9))
            kk = int(.05*SR); add(music, t0+j*cd/4+cd/8, .03*bandnoise(kk, 6000, 15000)*np.exp(-np.arange(kk)/SR*80))
    t0 += cd; i += 1
def pop(at, f=1400): add(sfx, at, tone(f, .12, .12, 40))
def ding(at): add(sfx, at, tone(note(88), .9, .09, 5)); add(sfx, at+.09, tone(note(93), .9, .09, 5))
def coin(at): add(sfx, at, tone(note(95), .25, .08, 14)); add(sfx, at+.07, tone(note(100), .5, .08, 8))
add(sfx, W("reveal","pocket") - .4, .12*bandnoise(int(.5*SR), 200, 3000)*env(int(.5*SR), .05, .3))
coin(W("fees","collected")); pop(W("fees","pending") - .1, 700)
for r in (.2, .45, .7): pop(S["admit"]["s"] + r, 1000 + r*600)
add(sfx, W("admit","followed"), tone(note(84), .9, .07, 4)); ding(W("admit","away"))
for w in ("Staff", "salaries", "expenses"): pop(W("staff", w), 1300)
ding(W("staff","place"))
ding(W("ask","week") + .6)
for x in tl[1:]:
    k = int(.6*SR); kt = np.arange(k)/SR
    add(sfx, x["s"] - .35, .13 * bandnoise(k, 400, 8000) * np.sin(np.pi*kt/kt[-1])**2)
o = S["outro"]["s"]
add(sfx, o, boom*.75)
add(music, o, pad([note(m) for m in (38, 50, 57, 62, 66, 69)], T-o, .07))
for i, m in enumerate([74, 78, 81, 86]): add(music, o + 2.6 + i*.18, tone(note(m), 1.5, .05, 3))

voice = np.zeros(N)
for x in tl:
    with wave.open(x["file"]) as w:
        ch = w.getnchannels(); arr = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)/32768
        if ch == 2: arr = arr.reshape(-1, 2).mean(1)
        assert w.getframerate() == SR
    add(voice, x["vo"], arr)
e = np.abs(voice); win = int(.25*SR)
cs = np.concatenate([[0], np.cumsum(e)]); idx = np.clip(np.arange(N) + win//2, 0, N); lo = np.clip(idx - win, 0, N)
e = np.clip(((cs[idx] - cs[lo]) / win) / (e.max()*.25 + 1e-9) * 4, 0, 1)
mix = music*(1 - .6*e)*.6 + sfx*.8 + voice*1.15
mix *= np.minimum(1, np.maximum(0, (T - t_all)/1.2))
mix = np.tanh(mix*1.2)/np.tanh(1.2); mix = mix / np.abs(mix).max() * .92
with wave.open("mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.stack([mix, mix], 1)*32767).astype(np.int16).tobytes())
print("ok", T)
