from PIL import Image, ImageDraw, ImageFont
import math, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "img")
F = "C:/Windows/Fonts/arial.ttf"
FB = "C:/Windows/Fonts/arialbd.ttf"
def font(s, b=False): return ImageFont.truetype(FB if b else F, s)

NAVY = (20, 40, 90); BLUE = (46, 99, 190); LIGHT = (225, 235, 252); GREY = (90, 90, 90)
GREEN = (225, 245, 232); AMBER = (255, 243, 214); WHITE = (255, 255, 255)

def canvas(w, h):
    im = Image.new("RGB", (w, h), WHITE)
    return im, ImageDraw.Draw(im)

def center_text(d, box, text, f, fill=NAVY, spacing=4):
    x0, y0, x1, y1 = box
    lines = text.split("\n")
    hs = [d.textbbox((0, 0), l, font=f)[3] for l in lines]
    total = sum(hs) + spacing * (len(lines) - 1)
    y = (y0 + y1) / 2 - total / 2
    for l, h in zip(lines, hs):
        w = d.textlength(l, font=f)
        d.text(((x0 + x1) / 2 - w / 2, y), l, font=f, fill=fill)
        y += h + spacing

def rbox(d, box, text, fill=LIGHT, f=None, outline=BLUE, r=14):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=3)
    center_text(d, box, text, f or font(22, True))

def arrow(d, p, q, label=None, color=GREY, off=(0, -14)):
    d.line([p, q], fill=color, width=3)
    ang = math.atan2(q[1] - p[1], q[0] - p[0])
    for s in (+1, -1):
        a = ang + math.pi + s * 0.45
        d.line([q, (q[0] + 16 * math.cos(a), q[1] + 16 * math.sin(a))], fill=color, width=3)
    if label:
        f = font(17)
        mx, my = (p[0] + q[0]) / 2 + off[0], (p[1] + q[1]) / 2 + off[1]
        w = d.textlength(label, font=f)
        d.rectangle([mx - w / 2 - 3, my - 2, mx + w / 2 + 3, my + 22], fill=WHITE)
        d.text((mx - w / 2, my), label, font=f, fill=GREY)

def edge(b1, b2):
    c1 = ((b1[0] + b1[2]) / 2, (b1[1] + b1[3]) / 2)
    c2 = ((b2[0] + b2[2]) / 2, (b2[1] + b2[3]) / 2)
    def clip(b, c, t):
        dx, dy = t[0] - c[0], t[1] - c[1]
        hw, hh = (b[2] - b[0]) / 2, (b[3] - b[1]) / 2
        k = min(hw / abs(dx) if dx else 1e9, hh / abs(dy) if dy else 1e9)
        return (c[0] + dx * k, c[1] + dy * k)
    return clip(b1, c1, c2), clip(b2, c2, c1)

def link(d, b1, b2, label=None, off=(0, -14)):
    p, q = edge(b1, b2)
    arrow(d, p, q, label, off=off)

NL = chr(10)

# ---------------- DFD level 1 ----------------
im, d = canvas(1500, 1000)
d.text((20, 15), "Figure 6.2  Level-1 DFD", font=font(26, True), fill=NAVY)
user = (80, 110, 400, 200); rbox(d, user, "Users (all roles)", fill=GREEN, outline=(60, 130, 90), r=6)
auth = (590, 100, 910, 210); rbox(d, auth, "1.0 Authentication" + NL + "& Role Check", f=font(21, True))
acad = (1100, 90, 1420, 220); rbox(d, acad, "2.0 Academic" + NL + "(Attendance, Marks," + NL + "Planner)", f=font(21, True))
fees = (80, 450, 400, 570); rbox(d, fees, "4.0 Fees, Salary" + NL + "& Expenses", f=font(21, True))
qb = (1100, 430, 1420, 560); rbox(d, qb, "3.0 Question Bank" + NL + "& Paper Generator", f=font(21, True))
d1 = (560, 420, 940, 490); d2 = (560, 540, 940, 610)
for b, t in ((d1, "D1  MongoDB (collections)"), (d2, "D2  Redis (cache, locks)")):
    d.rectangle(b, fill=WHITE, outline=NAVY, width=3); center_text(d, b, t, font(21, True))
rec = (80, 780, 400, 900); rbox(d, rec, "6.0 Reception" + NL + "(Visitors, Enquiry)", f=font(21, True))
com = (590, 780, 910, 900); rbox(d, com, "5.0 Communication" + NL + "(Bulk Send)", f=font(21, True))
ext = (1100, 790, 1420, 890); rbox(d, ext, "OpenAI / WhatsApp", fill=AMBER, outline=(180, 130, 20), r=6)
link(d, user, auth, "login, JWT")
link(d, auth, acad, "AuthContext")
link(d, acad, d1, "read / write", off=(10, -30))
link(d, acad, qb, "chapters")
link(d, fees, d1, "records")
link(d, qb, d1, "questions")
link(d, qb, ext, "AI calls")
link(d, com, ext, "messages")
link(d, com, d2, "job locks")
link(d, rec, d2, "tasks", off=(10, 10))
im.save(f"{OUT}/dfd1.png")

# ---------------- ER diagram ----------------
im, d = canvas(1500, 1300)
d.text((20, 15), "Figure 6.3  ER Diagram (core entities)", font=font(26, True), fill=NAVY)
E = {
    "User": ((80, 90, 330, 160), ["_id", "role", "schoolId", "email"]),
    "School": ((540, 90, 790, 160), ["_id", "name", "settings"]),
    "Teacher": ((1000, 90, 1250, 160), ["_id", "employeeId", "subjects[]"]),
    "SchoolClass": ((80, 450, 330, 520), ["_id", "name", "sections[]"]),
    "Student": ((540, 450, 790, 520), ["_id", "class", "section", "parentId"]),
    "Attendance": ((1000, 450, 1250, 520), ["_id", "date", "studentId", "status"]),
    "SyllabusChapter": ((80, 800, 330, 870), ["_id", "class", "subject", "topics[]"]),
    "FeeRecord": ((540, 800, 790, 870), ["_id", "studentId", "amount", "status"]),
    "Question": ((80, 1100, 330, 1170), ["_id", "chapterId", "marks", "difficulty"]),
}
for n, (b, attrs) in E.items():
    d.rectangle(b, fill=LIGHT, outline=BLUE, width=3)
    center_text(d, b, n, font(22, True))
    y = b[3] + 6
    for a in attrs:
        d.text((b[0] + 6, y), "- " + a, font=font(17), fill=GREY); y += 22
rel = [("School", "User", "has 1..N"), ("School", "Teacher", "employs"), ("School", "Student", "enrols"),
       ("Student", "SchoolClass", "belongs to"), ("Student", "Attendance", "marked on"),
       ("Student", "FeeRecord", "owes"), ("SchoolClass", "SyllabusChapter", "studies"),
       ("SyllabusChapter", "Question", "has 1..N"), ("Teacher", "Attendance", "marks")]
for a, b, l in rel: link(d, E[a][0], E[b][0], l, off=(0, -26))
im.save(f"{OUT}/er.png")
print("ok")
