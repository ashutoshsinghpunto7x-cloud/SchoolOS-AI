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

# hook: night ambience + music-box twinkles, riser into the reveal
h0, h1 = S["hook"]["s"], S["meet"]["s"]
add(music, h0, pad([note(50), note(57), note(62)], h1-h0+.3, .05))
for i, m in enumerate([74, 81, 78, 86, 83, 90]):
    add(music, h0 + .3 + i*.45, tone(note(m), 1.2, .045, 4))
add(sfx, W("hook","never") - .1, tone(note(88), 1.0, .08, 5))           # window lights
n = int(1.2*SR); p = np.linspace(0, 1, n)
add(music, h1 - 1.2, (.08*np.sin(2*np.pi*np.cumsum(200+900*p**2)/SR) + .07*bandnoise(n, 400, 8000)) * p**2.5)

# meet: impact + sparkle chime arpeggio
k = int(2.0*SR); kt = np.arange(k)/SR
boom = .5*np.sin(2*np.pi*np.cumsum(70*np.exp(-kt*1.6)+34)/SR)*np.exp(-kt*2.4) + .15*bandnoise(k, 100, 6000)*np.exp(-kt*9)
add(sfx, h1, boom)
for i, m in enumerate([81, 85, 88, 93, 97]):
    add(sfx, h1 + .08 + i*.07, tone(note(m), .8, .06, 6))

# groove from "ask" to the outro: D  Bm  G  A, 2.2 s per chord, 109 bpm feel
prog = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]]
start, end = S["ask"]["s"], S["outro"]["s"] + .2
cd = 2.2; i = 0; t0 = start
while t0 < end:
    ch = prog[i % 4]; add(music, t0, pad([note(m) for m in ch], cd + .7, .05))
    add(music, t0, .09*np.sin(2*np.pi*note(ch[0]-12)*np.arange(int(cd*SR))/SR)*env(int(cd*SR), .03, .4))
    for j in range(8):
        m = ch[[0, 2, 3, 2, 1, 2, 3, 2][j]] + 12
        add(music, t0 + j*cd/8, .045*tone(note(m), .45, 1, 8))
    for j in range(4):
        kk = int(.35*SR); kt = np.arange(kk)/SR
        add(music, t0+j*cd/4, .26*np.sin(2*np.pi*np.cumsum(48+110*np.exp(-kt*30))/SR)*np.exp(-kt*9))
        kk = int(.05*SR); add(music, t0+j*cd/4+cd/8, .03*bandnoise(kk, 6000, 15000)*np.exp(-np.arange(kk)/SR*80))
    t0 += cd; i += 1

# UI sounds
def pop(at, f=1400): add(sfx, at, tone(f, .12, .12, 40))
def click(at): k = int(.03*SR); add(sfx, at, .25*bandnoise(k, 2000, 9000)*np.exp(-np.arange(k)/SR*150))
def ding(at): add(sfx, at, tone(note(88), .9, .09, 5)); add(sfx, at+.09, tone(note(93), .9, .09, 5))
a = S["ask"]["s"]
for r, f in ((.35, 1200), (1.6, 1600), (3.4, 1200), (4.1, 1600)): pop(a + r, f)
c = S["context"]["s"]
for r, f in ((.2, 1200), (1.3, 1600)): pop(c + r, f)
add(sfx, W("context","knows") , tone(note(86), .6, .07, 6))
# "It acts." hit
ag = W("agent","acts"); add(sfx, ag - .05, boom*.8)
click(W("agent","period")); ding(W("agent","period") + .45)
pop(W("agent","parents") + .3, 1800); pop(W("agent","absent") + .2, 1800)
ap = S["approve"]["s"]
for r in (.3, .65, 1.0, 1.3): add(sfx, ap + r, .05*bandnoise(int(.25*SR), 3000, 9000)*env(int(.25*SR), .01, .2))  # typing
click(W("approve","yes") + .05); ding(W("approve","yes") + .2)
pop(S["voice"]["s"] + .05, 900); ding(W("voice","plans"))
# whooshes on cuts
for x in tl[1:]:
    k = int(.6*SR); kt = np.arange(k)/SR
    add(sfx, x["s"] - .35, .13 * bandnoise(k, 400, 8000) * np.sin(np.pi*kt/kt[-1])**2)
# outro: final hit + tonic chord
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
