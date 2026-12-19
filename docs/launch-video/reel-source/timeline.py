import json
vo = json.load(open("vo.json", encoding="utf-8"))
SPEC = {"chaos":(0.9,0.4,0),"converge":(1.2,0.5,3.5),"reveal":(1.0,0.3,3.4),"dash":(0.3,0.5,3.0),
        "attend":(0.3,0.5,3.2),"paper":(0.3,0.5,3.6),"ai":(0.3,0.5,3.4),"outro":(0.5,0.65,0)}
t=0.0; tl=[]
for sid,(lead,tail,mn) in SPEC.items():
    d=max(lead+vo[sid]["dur"]+tail,mn)
    tl.append({"id":sid,"s":round(t,3),"e":round(t+d,3),"vo":round(t+lead,3),"dur":vo[sid]["dur"],"file":vo[sid]["file"],"words":vo[sid]["words"]})
    t+=d
json.dump(tl,open("tl.json","w",encoding="utf-8"),indent=1,ensure_ascii=False)
open("tl.js","w",encoding="utf-8").write("window.TL="+json.dumps(tl,ensure_ascii=False)+";window.TOTAL="+str(round(t,2))+";")
for x in tl: print(x["id"],x["s"],x["e"])
print("TOTAL",round(t,2))
