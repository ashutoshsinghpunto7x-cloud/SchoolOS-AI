# Builds tl.js (scene timing synced to voice-over) from vo.json
import json
vo = json.load(open("vo.json"))
# scene: (lead before voice, tail after voice, min length)
SPEC = {
 "chaos":    (0.8, 0.5, 0),
 "converge": (1.4, 0.9, 4.6),
 "reveal":   (0.5, 0.9, 4.8),
 "tagline":  (0.4, 0.8, 0),
 "dash":     (0.35, 0.6, 0),
 "attend":   (0.35, 0.6, 0),
 "paper":    (0.35, 0.8, 6.0),
 "plan":     (0.35, 0.6, 0),
 "admit":    (0.35, 0.6, 0),
 "ai":       (0.35, 1.0, 0),
 "roles":    (0.35, 0.8, 0),
 "outro":    (0.6, 2.6, 0),
}
t = 0.0; tl = []
for sid, (lead, tail, mn) in SPEC.items():
    d = max(lead + vo[sid]["dur"] + tail, mn)
    tl.append({"id": sid, "s": round(t, 3), "e": round(t + d, 3), "vo": round(t + lead, 3), "file": vo[sid]["file"]})
    t += d
json.dump(tl, open("tl.json", "w"), indent=1)
open("tl.js", "w").write("window.TL=" + json.dumps(tl) + ";window.TOTAL=" + str(round(t, 2)) + ";")
for x in tl: print(x["id"], x["s"], x["e"])
print("TOTAL", round(t, 2))
