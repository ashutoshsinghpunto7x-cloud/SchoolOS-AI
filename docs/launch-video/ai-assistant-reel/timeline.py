import json
vo = json.load(open("vo.json", encoding="utf-8"))
# id: (lead, tail, min_dur)
SPEC = {"hook":(0.4,0.15,0),"meet":(0.2,0.25,0),"ask":(0.15,0.15,0),"context":(0.15,0.2,0),
        "agent":(0.15,0.15,0),"approve":(0.15,0.45,0),"voice":(0.15,0.15,0),"outro":(0.25,0.85,0)}
t=0.0; tl=[]
for sid,(lead,tail,mn) in SPEC.items():
    d=max(lead+vo[sid]["dur"]+tail,mn)
    tl.append({"id":sid,"s":round(t,3),"e":round(t+d,3),"vo":round(t+lead,3),"dur":vo[sid]["dur"],"file":vo[sid]["file"],"words":vo[sid]["words"]})
    t+=d
json.dump(tl,open("tl.json","w",encoding="utf-8"),indent=1,ensure_ascii=False)
open("tl.js","w",encoding="utf-8").write("window.TL="+json.dumps(tl,ensure_ascii=False)+";window.TOTAL="+str(round(t,2))+";")
for x in tl: print(x["id"],x["s"],x["e"],[(w[1],w[0]) for w in x["words"]])
print("TOTAL",round(t,2))
