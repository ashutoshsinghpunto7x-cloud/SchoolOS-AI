import pymupdf, re, json, sys
pdf = sys.argv[1]
d = pymupdf.open(pdf); n = len(d); FRONT = 8
texts = [re.sub(r'[ \t]+', ' ', p.get_text()) for p in d]
roman = ['i','ii','iii','iv','v','vi','vii','viii']
pages = {f"r{k}": roman[k-2] for k in range(2, 10)}
def find(pattern):
    for i in range(FRONT, n):
        if re.search(pattern, texts[i], flags=re.M): return i - FRONT + 1
starts = {f"Chapter {c}": find(rf'^Chapter {c} : ') for c in range(1, 12)}
starts["APPENDIX"] = find(r'^APPENDIX\s*$')
titles = {"1.1":"Background","1.2":"Objective","1.3":"Purpose","1.4":"Limitation","2.1":"Economic","2.2":"Technical","2.3":"Behavioral",
 "3.1":"Problem","3.2":"Planning","3.3":"Software","3.4":"SDLC","4.1":"Previous","4.2":"Technology","4.3":"IDE","6.1":"DFD","6.2":"ER","6.3":"Data",
 "7.1":"Input","7.2":"Validation","7.3":"Program","11.1":"References","11.2":"Bibliography"}
for k, w in titles.items(): starts[k] = find(rf'^{re.escape(k)} {w}')
print(starts)
total = n - FRONT
order = [f"Chapter {c}" for c in range(1, 12)] + ["APPENDIX"]
for i, k in enumerate(order):
    end = (starts[order[i+1]] - 1) if i+1 < len(order) else total
    pages[k] = f"{starts[k]} - {end}" if end > starts[k] else str(starts[k])
for k in titles: pages[k] = str(starts[k])
json.dump(pages, open('pages.json','w'))
print(pages)
