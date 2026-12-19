# Music bed + sound design synthesised in numpy, voice laid on the timeline, music ducked under the voice.
import json, wave, numpy as np
SR = 44100
tl = json.load(open("tl.json", encoding="utf-8")); T = tl[-1]["e"]
N = int(T * SR) + SR
rng = np.random.default_rng(21)
S = {x["id"]: x for x in tl}
def W(sid, word, n=1):
    x = S[sid]
    for o, w in x["words"]:
        if w.lower().strip(".,?'’") == word.lower():
            n -= 1
            if n == 0: return x["vo"] + o
    raise KeyError(sid + ":" + word)
def note(m): return 440 * 2 ** ((m - 69) / 12)
def env(n, a, r):
    e = np.ones(n); A = min(int(a*SR), n); R = min(int(r*SR), n)
    if A: e[:A] = np.linspace(0, 1, A)
    if R: e[-R:] *= np.linspace(1, 0, R)
    return e
def add(buf, start, sig):
    i = int(max(0, start)*SR); j = min(N, i+len(sig))
    if j > i: buf[i:j] += sig[:j-i]
def bandnoise(n, lo, hi):
    x = rng.standard_normal(n); F = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1/SR)
    F[(f < lo) | (f > hi)] = 0; y = np.fft.irfft(F, n); return y / (np.abs(y).max() + 1e-9)
def pad(freqs, dur, vol=.06, a=.5, r=.7):
    n = int(dur*SR); t = np.arange(n)/SR; y = np.zeros(n)
    for f in freqs:
        for det in (-0.08, 0.0, 0.08):
            ff = f * 2 ** (det/12)
            for h, amp in ((1, 1), (2, .28), (3, .1)):
                y += amp * np.sin(2*np.pi*ff*h*t + rng.uniform(0, 6.28))
    return vol * y / len(freqs) / 3 * env(n, a, r)
def tone(f, dur, vol, decay):
    k = int(dur*SR); kt = np.arange(k)/SR
    return vol * (np.sin(2*np.pi*f*kt) + .25*np.sin(2*np.pi*2*f*kt)) * np.exp(-kt*decay)
def kick(v=.3):
    k = int(.35*SR); kt = np.arange(k)/SR
    return v*np.sin(2*np.pi*np.cumsum(46+120*np.exp(-kt*28))/SR)*np.exp(-kt*8)
def hat(v=.03):
    k = int(.06*SR); return v*bandnoise(k, 6500, 15000)*np.exp(-np.arange(k)/SR*70)
def clap(v=.07):
    k = int(.18*SR); kt = np.arange(k)/SR; return v*bandnoise(k, 900, 5000)*(np.exp(-kt*30)+.5*np.exp(-np.maximum(0,kt-.012)*30)*(kt>.012))
music = np.zeros(N); sfx = np.zeros(N)
k2 = int(2.2*SR); kt2 = np.arange(k2)/SR
BOOM = .55*np.sin(2*np.pi*np.cumsum(72*np.exp(-kt2*1.5)+32)/SR)*np.exp(-kt2*2.2) + .16*bandnoise(k2, 100, 6000)*np.exp(-kt2*8)
def boom(at, v=1): add(sfx, at, BOOM*v)
def pop(at, f=1300, v=.1): add(sfx, at, tone(f, .12, v, 40))
def ding(at, v=.08): add(sfx, at, tone(note(88), .9, v, 5)); add(sfx, at+.08, tone(note(93), .9, v, 5))
def coin(at): add(sfx, at, tone(note(95), .25, .08, 14)); add(sfx, at+.07, tone(note(100), .6, .08, 7))
def whoosh(at, dur=.6, v=.13):
    k = int(dur*SR); kt = np.arange(k)/SR; add(sfx, at, v*bandnoise(k, 400, 8000)*np.sin(np.pi*kt/kt[-1])**2)
def riser(end, dur, v=.09):
    n = int(dur*SR); p = np.linspace(0, 1, n)
    add(sfx, end-dur, (v*np.sin(2*np.pi*np.cumsum(180+1000*p**2)/SR) + .8*v*bandnoise(n, 500, 9000)) * p**2.4)
def stamp(at, v=1):
    k = int(.5*SR); kt = np.arange(k)/SR
    add(sfx, at, v*(.45*np.sin(2*np.pi*np.cumsum(110*np.exp(-kt*9)+45)/SR)*np.exp(-kt*10) + .22*bandnoise(k, 150, 4000)*np.exp(-kt*25)))
def thud(at, v=1): stamp(at, .8*v); add(sfx, at, .25*v*bandnoise(int(.9*SR), 60, 600)*np.exp(-np.arange(int(.9*SR))/SR*5))
def click(at, v=.07):
    k = int(.025*SR); add(sfx, at, v*bandnoise(k, 1500, 9000)*np.exp(-np.arange(k)/SR*200))
def scratch(at, dur, v=.035):
    k = int(dur*SR); kt = np.arange(k)/SR
    add(sfx, at, v*bandnoise(k, 2500, 7000)*(.6+.4*np.sin(2*np.pi*11*kt))*env(k, .05, .1))
def buzz(at):
    for q in (0, .13):
        k = int(.09*SR); add(sfx, at+q, .07*np.sign(np.sin(2*np.pi*170*np.arange(k)/SR))*env(k, .005, .03))
def boing(at):
    k = int(.6*SR); kt = np.arange(k)/SR; f = 300 + 260*np.sin(2*np.pi*3.2*kt)*np.exp(-kt*4)
    add(sfx, at, .12*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-kt*5))
def shutter(at): click(at, .14); click(at+.07, .1); add(sfx, at, .05*bandnoise(int(.12*SR), 3000, 12000)*np.exp(-np.arange(int(.12*SR))/SR*40))
def sparkle(at, n=6, base=88):
    for i in range(n): add(sfx, at+i*.06, tone(note(base+[0,4,7,12,16,19,24][i%7]), .7, .045, 6))

# ---- hook: tense drone and a ticking clock ----
H = S["hook"]; tu = S["turn"]["s"]; nb = W("hook", "nobody")
n = int((tu-H["s"])*SR); t = np.arange(n)/SR
add(music, 0, (np.sin(2*np.pi*55*t)+.5*np.sin(2*np.pi*58.3*t)+.25*np.sin(2*np.pi*110.5*t))*np.linspace(.06, .2, n)*env(n, .8, .2))
tk = .45
while tk < nb: click(tk, .05 if int(tk/.5) % 2 else .08); tk += .5
whoosh(W("hook","Registers")-.25, .5); thud(W("hook","Registers")+.45, .5)
whoosh(W("hook","Excel")-.15, .45, .1)
pop(W("hook","sheets")+.35, 900, .08); pop(W("hook","different")+.05, 800, .08)
for i, o in enumerate((-.3, -.18, -.06, .06, .18)): pop(W("hook","apps")+o+.1, 1500+i*120, .09)
buzz(W("hook","still"))
boom(nb - .05, .9)
riser(tu, 1.1, .08)
# ---- turn: lift into the bright groove ----
boom(tu, .7); sparkle(tu+.05, 5, 86)
for i in range(7): add(sfx, W("turn","one")-.25+i*.06, .04*bandnoise(int(.3*SR), 600, 6000)*np.linspace(1, 0, int(.3*SR)))
riser(W("turn","system")+.1, .55, .05); pop(W("turn","system")+.12, 1100, .12); ding(W("turn","system")+.2, .05)
for i in range(0, 14, 2): pop(W("turn","students")+i*.045-.1, 1200+i*40, .06)
# ---- free ----
for w in ("teacher", "login", "parent"): pop(W("free", w), 1000, .1); whoosh(W("free", w)-.1, .3, .05)
stamp(W("free","free")-.1+.3, 1.1)
# ---- build: pencil on blueprint ----
scratch(W("build","Think"), .9); scratch(W("build","building"), 1.0); scratch(W("build","floors"), .7)
for i in range(3): add(sfx, W("build","grows")+i*.2, tone(note(81+i*4), .6, .04, 6))
# ---- essentials ----
g = W("ess","ground")-.1
n = int(1.1*SR); add(sfx, g, .2*bandnoise(n, 40, 400)*np.linspace(.2, 1, n)*env(n, .1, .15))
thud(g+1.0, .6)
coin(W("ess","Twenty")+.6)
for w in ("Students","attendance","fees","exams","report","parent"): pop(W("ess", w), 1250, .09)
# ---- smart ----
fd = W("smart","floor")-.25
n = int(.62*SR); kt = np.arange(n)/SR; add(sfx, fd, .05*np.sin(2*np.pi*np.cumsum(1500-1100*kt/kt[-1])/SR)*env(n, .02, .05))
thud(fd+.62, 1)
coin(W("smart","thirty-five")+.7)
for w in ("Front","admissions","accounts","academic","WhatsApp"): pop(W("smart", w), 1350, .09)
# ---- tease: music drops, drum roll into Premium ----
te = S["tease"]; P0 = W("prem","Premium")
n = int((P0-(te["vo"]+.6))*SR); kt = np.arange(n)/SR
roll = bandnoise(n, 200, 4000)*(.5+.5*np.sign(np.sin(2*np.pi*14*kt)))*np.linspace(.02, .16, n)**1.3
add(sfx, te["vo"]+.6, roll)
for i in range(3): add(sfx, te["s"]+.3+i*.9, .25*kick(1)[:int(.3*SR)])
riser(P0, 1.6, .07)
# ---- premium ----
boom(P0, 1.1); add(sfx, P0, .12*bandnoise(int(1.8*SR), 3000, 14000)*np.exp(-np.arange(int(1.8*SR))/SR*2.5))
thud(P0-.55+.62, .7); thud(P0-.35+.62, .8)
sparkle(P0+.5, 7, 88); sparkle(P0+1.0, 7, 93)
coin(W("prem","Forty-five")+.7)
for w in ("assistant","Hindi","Daily","marks"): pop(W("prem", w), 1250, .09)
add(sfx, W("prem","talk")+.05, tone(note(84), .3, .06, 12)); add(sfx, W("prem","English")+.05, tone(note(91), .35, .06, 10))
ding(W("prem","Daily")+.1, .06); shutter(W("prem","photo")); ding(W("prem","photo")+.3, .05)
whoosh(S["prem"]["e"]-.9, 1.0, .16); riser(S["prem"]["e"]+.05, .9, .05)
# ---- website ----
for i in range(14): click(W("web","website")+i*.05, .045)
for w in ("updated","every","month"): ding(W("web", w), .05)
for w in ("Hosting","domain","design"): pop(W("web", w), 1400, .1)
stamp(W("web","included")-.1+.3, 1.1)
# ---- customisation ----
whoosh(W("custom","format")-.1, .5, .08)
for j, o in enumerate((.3, .55, .8)):
    for i in range(7): click(W("custom","forms")+o+i*.06, .035)
boing(W("custom","app")); ding(W("custom","name")+.1, .06)
# ---- value ----
for i in range(10): add(sfx, W("value","ten")-.1+i*.07, tone(note(76+i % 5*2), .15, .05, 25))
sparkle(W("value","twelve"), 5, 91)
for i in range(16): click(W("value","one")-.2+i*.085, .04)
coin(W("value","one")+1.2); ding(W("value","day")+.1, .05)
# ---- outro ----
for w in ("data","Upgrade"): whoosh(W("outro", w)-.15, .35, .06)
for i in range(3): add(sfx, W("outro","Upgrade")+.2+i*.08, tone(note(81+i*5), .4, .05, 9))
pop(W("outro","pilot")-.6, 1000, .08)
so = W("outro","SchoolOS")
boom(so-.15, .6); sparkle(so, 7, 86)
# whooshes on scene changes
for x in tl[1:]:
    if x["id"] not in ("ess","smart","tease","prem"): whoosh(x["s"]-.35, .6, .1)

# ---- music: D major groove, I-V-vi-IV ----
prog = [[50,57,62,66],[45,52,57,61],[47,54,59,62],[43,50,55,59]]
cd = 2.0
def groove(start, end, drums=True, arpv=.045, bright=False):
    i = 0; t0 = start
    while t0 < end - .2:
        ch = prog[i % 4]; d = min(cd, end-t0)
        add(music, t0, pad([note(m) for m in ch], d+.6, .045, .3, .6))
        add(music, t0, .08*np.sin(2*np.pi*note(ch[0]-12)*np.arange(int(d*SR))/SR)*env(int(d*SR), .02, .3))
        for j in range(8):
            if t0+j*cd/8 >= end: break
            m = ch[[0,2,3,2,1,2,3,2][j]] + (24 if bright and j % 2 else 12)
            add(music, t0+j*cd/8, arpv*tone(note(m), .4, 1, 9))
        if drums:
            for j in range(4):
                if t0+j*cd/4 >= end: break
                add(music, t0+j*cd/4, kick(.24))
                add(music, t0+j*cd/4+cd/8, hat(.028))
                if j % 2: add(music, t0+j*cd/4, clap(.05))
        t0 += cd; i += 1
groove(tu, S["free"]["s"], drums=False)
groove(S["free"]["s"], S["build"]["s"])
groove(S["build"]["s"], S["ess"]["s"]+.4, drums=False, arpv=.03)
groove(S["ess"]["s"]+.4, te["s"]+.2)
add(music, te["s"], pad([note(m) for m in (38, 50, 57, 64)], P0-te["s"], .05, .4, .2))
groove(P0, S["value"]["s"], bright=True)
groove(S["value"]["s"], S["outro"]["s"], drums=False, arpv=.035)
o = S["outro"]["s"]
groove(o, so-.1, drums=False, arpv=.03)
add(music, so-.15, pad([note(m) for m in (38, 50, 57, 62, 66, 69, 74)], T-so+.2, .08, .05, 2.5))
for i, m in enumerate([74, 78, 81, 86, 90]): add(music, so+.5+i*.16, tone(note(m), 1.6, .05, 3))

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
t_all = np.arange(N)/SR
mix = music*(1 - .55*e)*.62 + sfx*.75*(1 - .25*e) + voice*1.2
mix *= np.minimum(1, np.maximum(0, (T - t_all)/1.5))
mix = np.tanh(mix*1.2)/np.tanh(1.2); mix = mix / np.abs(mix).max() * .92
with wave.open("mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.stack([mix, mix], 1)*32767).astype(np.int16).tobytes())
print("ok", round(T, 2))
