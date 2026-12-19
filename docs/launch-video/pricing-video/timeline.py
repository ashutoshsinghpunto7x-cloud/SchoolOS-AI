import json, re
def phrases(text, words):
    toks = text.split()
    if len(toks) != len(words): print("token mismatch", text); return None
    out = [[]]
    for i, tok in enumerate(toks):
        out[-1].append(i)
        n = len(out[-1])
        if (re.search(r"[.?!…]$", tok) and n >= 2) or (tok.endswith(",") and n >= 3) or n >= 9: out.append([])
    if not out[-1]: out.pop()
    if len(out) > 1 and len(out[-1]) < 2: last = out.pop(); out[-1] += last
    return [[c[0], c[-1]] for c in out]
vo = json.load(open("vo.json", encoding="utf-8"))
# id: (lead, tail) seconds around the voice line
SPEC = {"hook":(0.5,0.35),"turn":(0.3,0.5),"free":(0.2,0.6),"build":(0.25,0.4),"ess":(0.25,0.5),
        "smart":(0.3,0.5),"tease":(0.35,1.3),"prem":(0.6,0.6),"web":(0.45,0.7),"custom":(0.35,0.6),
        "value":(0.35,0.9),"outro":(0.4,3.4)}
t=0.0; tl=[]
for sid,(lead,tail) in SPEC.items():
    d=lead+vo[sid]["dur"]+tail
    tl.append({"id":sid,"s":round(t,3),"e":round(t+d,3),"vo":round(t+lead,3),"dur":vo[sid]["dur"],"file":vo[sid]["file"],"words":vo[sid]["words"],"ph":phrases(vo[sid]["text"],vo[sid]["words"])})
    t+=d
json.dump(tl,open("tl.json","w",encoding="utf-8"),indent=1,ensure_ascii=False)
open("tl.js","w",encoding="utf-8").write("window.TL="+json.dumps(tl,ensure_ascii=False)+";window.TOTAL="+str(round(t,2))+";")
for x in tl: print(x["id"],x["s"],x["e"],' '.join(f'{w[1]}@{w[0]}' for w in x["words"]))
print("TOTAL",round(t,2))
