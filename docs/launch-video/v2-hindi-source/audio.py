# Synthesises a music bed + SFX, lays the voice-over on the timeline, ducks music under voice.
import json, wave, numpy as np
SR = 44100
tl = json.load(open("tl.json")); T = tl[-1]["e"]
N = int(T * SR) + SR
rng = np.random.default_rng(7)
t_all = np.arange(N) / SR
S = {x["id"]: x["s"] for x in tl}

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
        for det in (-0.12, 0.0, 0.12):
            ff = f * 2 ** (det/12)
            for h, a in ((1, 1), (2, .35), (3, .15), (4, .06)):
                y += a * np.sin(2*np.pi*ff*h*t + rng.uniform(0, 6.28))
    return vol * y / len(freqs) / 3 * env(n, .6, .8)

music = np.zeros(N); sfx = np.zeros(N)

# --- chaos: tense drone + accelerating clock ticks
c0, c1 = S["chaos"], S["converge"]
n = int((c1-c0)*SR); t = np.arange(n)/SR
drone = (np.sin(2*np.pi*55*t) + .5*np.sin(2*np.pi*58.3*t) + .3*np.sin(2*np.pi*110*t)) * np.linspace(.12, .3, n) * env(n, 1.5, .4)
add(music, c0, drone)
tt = c0 + .6; gap = .55
while tt < c1 - .3:
    k = np.arange(int(.03*SR)); add(sfx, tt, .16*np.sin(2*np.pi*2400*k/SR)*np.exp(-k/SR*160))
    tt += gap; gap = max(.2, gap*.95)
# glitch hits on the big words
for r in (3.7, 4.6, 6.1, 8.6):
    k = int(.18*SR); add(sfx, c0+r, .22*bandnoise(k, 800, 9000)*np.exp(-np.arange(k)/SR*25))

# --- converge: riser into the reveal
r0, r1 = S["converge"], S["reveal"]
n = int((r1-r0)*SR); t = np.arange(n)/SR; p = t/t[-1]
riser = .10*np.sin(2*np.pi*np.cumsum(180+700*p**2)/SR) * p**2
riser += .09*bandnoise(n, 300, 7000) * p**3
add(music, r0, riser * env(n, .3, .05))
add(music, r0, pad([note(57), note(64)], r1-r0, .05))

# --- reveal hit
k = int(2.2*SR); kt = np.arange(k)/SR
boom = .55*np.sin(2*np.pi*np.cumsum(65*np.exp(-kt*1.5)+32)/SR)*np.exp(-kt*2.2) + .18*bandnoise(k, 100, 6000)*np.exp(-kt*9)
add(sfx, r1, boom)

# --- uplifting progression A  F#m  D  E  (I vi IV V), 2.4 s per chord
prog = [[57, 61, 64, 71], [54, 61, 66, 69], [50, 57, 62, 66], [52, 59, 64, 68]]
start, end = S["reveal"] + .1, S["outro"] + .2
cd = 2.4; i = 0; t0 = start
while t0 < end:
    ch = prog[i % 4]; add(music, t0, pad([note(m) for m in ch], cd + .8, .055))
    add(music, t0, .09*np.sin(2*np.pi*note(ch[0]-12)*np.arange(int(cd*SR))/SR)*env(int(cd*SR), .05, .5))
    if t0 >= S["tagline"]:  # pluck arpeggio, 8ths at 100 bpm
        for j in range(8):
            m = ch[[0, 1, 2, 3, 2, 1, 2, 3][j]] + 12
            k = int(.5*SR); kt = np.arange(k)/SR
            pl = (np.sin(2*np.pi*note(m)*kt) + .3*np.sin(2*np.pi*note(m)*2*kt)) * np.exp(-kt*7)
            add(music, t0 + j*.3, .05*pl)
    if t0 >= S["dash"]:  # soft kick + hat
        for j in range(4):
            k = int(.35*SR); kt = np.arange(k)/SR
            add(music, t0+j*.6, .28*np.sin(2*np.pi*np.cumsum(50+110*np.exp(-kt*30))/SR)*np.exp(-kt*9))
            kk = int(.05*SR); add(music, t0+j*.6+.3, .035*bandnoise(kk, 6000, 15000)*np.exp(-np.arange(kk)/SR*80))
    t0 += cd; i += 1

# --- outro: final hit + long tonic chord
o = S["outro"]
add(sfx, o, boom*.8)
add(music, o, pad([note(m) for m in (45, 57, 61, 64, 69, 71)], T-o, .07))

# --- whooshes on every cut after the reveal
for x in tl[3:]:
    k = int(.6*SR); kt = np.arange(k)/SR
    w = bandnoise(k, 400, 8000) * np.sin(np.pi*kt/kt[-1])**2
    add(sfx, x["s"]-.35, .14*w)

# --- voice
voice = np.zeros(N)
for x in tl:
    with wave.open(x["file"]) as w:
        ch = w.getnchannels(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)/32768
        if ch == 2: a = a.reshape(-1, 2).mean(1)
        assert w.getframerate() == SR
    add(voice, x["vo"], a * 1.0)

# duck music under voice
e = np.abs(voice); win = int(.25*SR)
c = np.concatenate([[0], np.cumsum(e)]); idx = np.clip(np.arange(N) + win//2, 0, N); lo = np.clip(idx - win, 0, N); e = (c[idx] - c[lo]) / win;e = np.clip(e/ (e.max()*.25), 0, 1)
duck = 1 - .6*e
mix = music*duck*.55 + sfx*.8 + voice*1.15
mix *= np.minimum(1, np.maximum(0, (T - t_all)/1.6))  # fade out end
mix = np.tanh(mix*1.2)/np.tanh(1.2)
mix = mix / np.abs(mix).max() * .92
st = np.stack([mix, mix], 1)
with wave.open("mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st*32767).astype(np.int16).tobytes())
print("ok", T)
