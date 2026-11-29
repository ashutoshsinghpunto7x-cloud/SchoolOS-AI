"""Builds the report by filling the college's own format (.docx converted from the .doc),
keeping its page border, header blocks, logos, fonts and Content table."""
import copy, os, sys
from docx import Document
from docx.shared import Pt, Inches, RGBColor, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
SRC = os.path.join(HERE, "orig", "format.docx")
OUT = os.path.join(HERE, "SchoolOS_AI_Synopsis_Report_College_Format.docx")
PAGES = {}  # filled from pages.json on 2nd pass
if os.path.exists(os.path.join(HERE, "pages.json")):
    import json
    PAGES = json.load(open(os.path.join(HERE, "pages.json")))

doc = Document(SRC)
body = doc.element.body
els = list(body)
FONT = "Times New Roman"

# ---------------------------------------------------------------- helpers
def set_font(run, size=12, bold=None, italic=None, underline=None, name=FONT, color=None):
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rf = rpr.find(qn("w:rFonts"))
    if rf is None:
        rf = OxmlElement("w:rFonts"); rpr.insert(0, rf)
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rf.set(qn(a), name)
    run.font.size = Pt(size)
    if bold is not None: run.bold = bold
    if italic is not None: run.italic = italic
    if underline is not None: run.underline = underline
    if color: run.font.color.rgb = RGBColor.from_string(color)

def replace_text(par, new):
    runs = par.runs
    runs[0].text = new
    for r in runs[1:]:
        r._element.getparent().remove(r._element)

from docx.text.paragraph import Paragraph
P = lambda i: Paragraph(els[i], doc)

# ---------------------------------------------------------------- cover page
replace_text(P(3), "SchoolOS AI")
sub_el = copy.deepcopy(els[4]); els[3].addnext(sub_el)
sub = Paragraph(sub_el, doc); replace_text(sub, "A Multi-Tenant, AI-Assisted School Management Platform")
for r_ in sub.runs: set_font(r_, 14, bold=True)
replace_text(P(9), "Ashutosh Singh        Roll No: 2303611530028")
replace_text(P(10), "")
replace_text(P(15), "Akshit Sharma")
replace_text(P(16), "Tech Trainer")
replace_text(P(24), "November (2026-27)")

# ---------------------------------------------------------------- page structure of front matter
# Each page starts at a 'College Code: 361' paragraph. Make breaks explicit and drop filler paragraphs.
def page_break_before(el):
    par = Paragraph(el, doc)
    par.paragraph_format.page_break_before = True

for idx in (25, 51, 81, 102):
    page_break_before(els[idx])
filler = [12, 13] + list(range(43, 51)) + list(range(68, 81)) + list(range(99, 102)) + list(range(118, 125)) + [126]
for idx in filler:
    if idx in (126,):
        continue
    body.remove(els[idx])

# ---------------------------------------------------------------- Acknowledgement + Preface pages (copy header block of CO page)
table_el = els[125]
header_block = [els[i] for i in range(102, 108)]  # College Code .. dept box (anchors included)

def add_header_block(before_el):
    first = None
    for e in header_block:
        c = copy.deepcopy(e)
        before_el.addprevious(c)
        if first is None: first = c
    return first

def fmt_par(par, size=12, align=WD_ALIGN_PARAGRAPH.JUSTIFY, bold=False, before=0, after=6, line=1.5, underline=False, italic=False):
    par.alignment = align
    pf = par.paragraph_format
    pf.space_before = Pt(before); pf.space_after = Pt(after); pf.line_spacing = line
    return par

def make_par_before(el, text, **kw):
    newp = OxmlElement("w:p"); el.addprevious(newp)
    par = Paragraph(newp, doc)
    size = kw.pop("size", 12); bold = kw.pop("bold", False); underline = kw.pop("underline", False)
    italic = kw.pop("italic", False)
    fmt_par(par, **kw)
    if text:
        run = par.add_run(text); set_font(run, size, bold=bold, underline=underline, italic=italic)
    return par

def front_page(title, paragraphs):
    first = add_header_block(table_el)
    Paragraph(first, doc).paragraph_format.page_break_before = True
    make_par_before(table_el, title, size=14, bold=True, underline=True, align=WD_ALIGN_PARAGRAPH.CENTER, before=12, after=10)
    for t in paragraphs:
        if isinstance(t, tuple):
            make_par_before(table_el, t[0], align=WD_ALIGN_PARAGRAPH.RIGHT, bold=True, before=12)
        else:
            make_par_before(table_el, t)

front_page("ACKNOWLEDGEMENT", [
    "I would like to express my sincere gratitude to my project guide, Akshit Sharma, Tech Trainer, Department of Computer Science Engineering (AI&ML), R.R. Institute of Modern Technology, Lucknow, for the constant guidance, encouragement and valuable suggestions throughout the development of this project, SchoolOS AI.",
    "I am thankful to the Head of the Department and to all the faculty members of the department for providing the academic environment, laboratory facilities and resources that were needed to complete this work. I also thank the school staff whose day-to-day working problems shaped the features of this system.",
    "Finally, I thank my family and friends for their constant support and motivation.",
    ("Ashutosh Singh",),
])
front_page("PREFACE", [
    "Schools in India still run on a patchwork of paper registers, spreadsheets and chat groups. Teachers enter the same information several times, principals wait days for a consolidated view, and parents learn about a problem only after it has grown. SchoolOS AI is a single web platform that gives every role in a school – principal, teacher, parent, accountant, reception staff and operations manager – a separate workspace on top of one shared and secure data layer.",
    "This report describes the problem, the design, the technology and the testing of the platform. Because the project is submitted to the AI&ML branch of a B.Tech programme, special attention is given to the Data Structures and Algorithms (DSA) used inside the working code: hash maps and sets, a FIFO queue with a counting semaphore, a bounded ring buffer, a TTL cache, greedy selection with custom sorting, a fixed-window rate limiter and exponential back-off. Each concept is linked to the exact source file where it is used, together with its time and space complexity, in Chapters 5, 6, 7 and the Appendix.",
])

# the Content table page must begin on a new page
pb = OxmlElement("w:p")
ppr = OxmlElement("w:pPr"); pb.append(ppr)
r_ = OxmlElement("w:r"); br = OxmlElement("w:br"); br.set(qn("w:type"), "page"); r_.append(br); pb.append(r_)
table_el.addprevious(pb)

# ---------------------------------------------------------------- end of front-matter section
orig_sect = body.find(qn("w:sectPr"))
front_sect = copy.deepcopy(orig_sect)
# paragraph that carries the section break (after the Content table)
sec_p = OxmlElement("w:p"); sec_ppr = OxmlElement("w:pPr"); sec_p.append(sec_ppr); sec_ppr.append(front_sect)
orig_sect.addprevious(sec_p)
# existing trailing empty paragraph (126) stays before it; body section numbering = arabic from 1
pg = orig_sect.find(qn("w:pgNumType"))
pg.set(qn("w:fmt"), "decimal"); pg.set(qn("w:start"), "1")
if pg.get(qn("w:chapStyle")): del pg.attrib[qn("w:chapStyle")]
front_pg = front_sect.find(qn("w:pgNumType"))
if front_pg.get(qn("w:chapStyle")): del front_pg.attrib[qn("w:chapStyle")]

# ---------------------------------------------------------------- body writers (append before final sectPr)
def new_par(text="", size=12, bold=False, italic=False, underline=False, align=WD_ALIGN_PARAGRAPH.JUSTIFY,
            before=0, after=6, line=1.5, keep_next=False, page_break=False, color=None):
    par = doc.add_paragraph()
    par.alignment = align
    pf = par.paragraph_format
    pf.space_before = Pt(before); pf.space_after = Pt(after); pf.line_spacing = line
    pf.keep_with_next = keep_next; pf.page_break_before = page_break
    if text:
        run = par.add_run(text); set_font(run, size, bold=bold, italic=italic, underline=underline, color=color)
    return par

def mixed(parts, **kw):
    """parts: list of (text, bold)"""
    par = new_par(**kw)
    for text, b in parts:
        set_font(par.add_run(text), 12, bold=b)
    return par

def chapter(title):
    return new_par(title, size=16, bold=True, underline=True, align=WD_ALIGN_PARAGRAPH.CENTER,
                   before=6, after=14, line=1.15, keep_next=True, page_break=True)

def h2(text):
    return new_par(text, size=13, bold=True, align=WD_ALIGN_PARAGRAPH.LEFT, before=10, after=6, line=1.15, keep_next=True)

def h3(text):
    return new_par(text, size=12, bold=True, italic=True, align=WD_ALIGN_PARAGRAPH.LEFT, before=8, after=4, line=1.15, keep_next=True)

def para(text): return new_par(text)

def bullets(items):
    for it in items:
        par = new_par(after=3, line=1.3)
        par.paragraph_format.left_indent = Inches(0.35)
        par.paragraph_format.first_line_indent = Inches(-0.22)
        if isinstance(it, tuple):
            set_font(par.add_run("•  "), 12); set_font(par.add_run(it[0]), 12, bold=True); set_font(par.add_run(it[1]), 12)
        else:
            set_font(par.add_run("•  " + it), 12)

def shade(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), fill)
    tcPr.append(shd)

def table(widths_in, header, rows, size=10.5):
    t = doc.add_table(rows=1 + len(rows), cols=len(header))
    tblPr = t._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement(f"w:{edge}"); e.set(qn("w:val"), "single"); e.set(qn("w:sz"), "6"); e.set(qn("w:color"), "000000")
        borders.append(e)
    tblPr.append(borders)
    lay = OxmlElement("w:tblLayout"); lay.set(qn("w:type"), "fixed"); tblPr.append(lay)
    t.autofit = False
    for ri, rowdata in enumerate([header] + rows):
        row = t.rows[ri]
        if ri == 0:
            trPr = row._tr.get_or_add_trPr(); th = OxmlElement("w:tblHeader"); trPr.append(th)
        cs = OxmlElement("w:cantSplit"); row._tr.get_or_add_trPr().append(cs)
        for ci, val in enumerate(rowdata):
            c = row.cells[ci]; c.width = Inches(widths_in[ci])
            lines = str(val).split("\n")
            c.paragraphs[0].paragraph_format.space_after = Pt(1)
            for li, ln in enumerate(lines):
                par = c.paragraphs[0] if li == 0 else c.add_paragraph()
                par.paragraph_format.space_after = Pt(1); par.paragraph_format.line_spacing = 1.0
                set_font(par.add_run(ln), size, bold=(ri == 0))
            if ri == 0: shade(c, "F2DBDB")
    new_par(after=4, line=1.0)
    return t

def image(name, width_in, after=6, keep=False):
    par = new_par(align=WD_ALIGN_PARAGRAPH.CENTER, before=4, after=after, line=1.0, keep_next=keep)
    par.add_run().add_picture(os.path.join(IMG, name), width=Inches(width_in))

def code(text):
    lines = text.strip("\n").split("\n")
    for ln in lines:
        par = doc.add_paragraph()
        pf = par.paragraph_format; pf.space_after = Pt(0); pf.space_before = Pt(0); pf.line_spacing = 1.0
        pf.left_indent = Inches(0.15)
        ppr = par._p.get_or_add_pPr()
        shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), "F2F2F2")
        ppr.append(shd)
        run = par.add_run(ln if ln else " "); set_font(run, 8.5, name="Consolas")
    new_par(after=4, line=1.0)

def placeholder(label):
    t = doc.add_table(rows=1, cols=1)
    tblPr = t._tbl.tblPr
    b = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right"):
        e = OxmlElement(f"w:{edge}"); e.set(qn("w:val"), "dashed"); e.set(qn("w:sz"), "8"); e.set(qn("w:color"), "808080"); b.append(e)
    tblPr.append(b)
    row = t.rows[0]; row.height = Inches(1.9)
    c = row.cells[0]; c.width = Inches(6.5)
    p0 = c.paragraphs[0]; p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_before = Pt(60)
    set_font(p0.add_run("[ Paste screenshot here ]"), 11, italic=True, color="808080")
    p1 = c.add_paragraph(); p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p1.add_run(label), 11, italic=True, color="808080")
    new_par(after=6, line=1.0)

# ================================================================ CHAPTER 1
chapter("Chapter 1 : Introduction")
h2("1.1   Background")
para("A school produces a large amount of data every day: attendance of every student, marks of every exam, fee receipts, staff salaries, timetables, syllabus progress, visitor entries and admission enquiries. In most schools this data still lives in paper registers or in separate spreadsheets. Reports are therefore slow, error-prone and hard to audit, and information cannot be shared safely between the people who need it.")
para("Commercial school-ERP products exist, but they are often expensive, built for large urban schools, and weak in the work that consumes most of a teacher’s time – preparing question papers, planning chapters against the academic calendar and entering marks. Progress in large language models makes it practical to automate a part of this work, provided that the AI output is always reviewed by a human.")
para("SchoolOS AI is a multi-tenant web platform in which many schools share one deployment while the data of each school stays isolated. It combines conventional school management (attendance, marks, fees, salary, reception) with AI-assisted tools (question extraction from textbook photos, question-paper generation, voice and Hindi commands for the principal). Behind these features the back end uses a number of classical data structures and algorithms – hash maps, queues, semaphores, caches, greedy selection and sorting – which are analysed in this report.")
h2("1.2   Objective")
bullets([
    "To build one secure platform with a separate, role-specific workspace for the Principal, Teacher, Parent, Accountant, Reception and Operations staff.",
    "To remove repeated data entry: a value entered once (a student, a chapter, an exam) should feed every module that needs it.",
    "To use AI for drafting work (extracting questions from a photo, suggesting column mappings) while keeping the teacher in control of the final result.",
    "To design the back end around well-chosen data structures and algorithms and to analyse them in terms of time and space complexity.",
    "To keep the system reliable under load by bounding concurrency to external APIs, rate limiting, caching and processing bulk work in the background.",
])
h2("1.3   Purpose & Scope")
para("The purpose of the project is to give small and mid-sized schools an affordable digital back-office that works in any browser. The scope of this submission is the working web application (React front end, Node.js / Express back end, MongoDB database) and includes:")
bullets([
    "Authentication and role-based access control with token rotation, per-user rate limiting and audit logs.",
    "Academic modules: attendance, marks and report cards, timetable, academic plan and teacher planner.",
    "Question Bank: chapter capture from photos, AI question extraction, question-paper and worksheet generation, mock tests.",
    "Administrative modules: fees, salary, expenses, procurement and inventory.",
    "Reception modules: visitors, enquiries, follow-ups, admission forms and recruitment tracking.",
    "Communication: bulk WhatsApp / notification sending through a background job queue, and a bulk-import engine for Excel files.",
    "DSA analysis: every important algorithm and data structure in the code is identified, explained and analysed (Chapters 5, 6, 7 and Appendix).",
])
h2("1.4   Limitation")
bullets([
    "The mobile application in the repository (apps/mobile) is not part of this submission; the web application is the active product.",
    "Online fee payment is not integrated; parents can only view fee status.",
    "WhatsApp message delivery depends on Meta template approval and is stubbed in test mode.",
    "The scheduler and the bulk-send worker pool run inside a single Node.js process (see Chapter 10).",
])

# ================================================================ CHAPTER 2
chapter("Chapter 2 : Feasibility Study")
h2("2.1   Economic Feasibility")
para("The whole stack is built with open-source software (Node.js, React, MongoDB, Redis). Development needs only a laptop. Running costs are low: MongoDB Atlas, Render and Cloudflare R2 have free or entry-level plans suitable for development and small-school use. The only usage-based cost is the OpenAI API, which is controlled by a global concurrency limiter and by calling AI only on an explicit user action. Compared with the licence fees of commercial school ERPs, the platform is economically feasible for a small school.")
h2("2.2   Technical Feasibility")
para("All technologies used are mature and well documented. TypeScript is used end-to-end and a shared package (packages/types) keeps request and response types identical between server and web client. The application is already deployed and has been exercised with k6 load tests, so the technical risk is low. The skills required – JavaScript, databases, data structures and algorithms – are within the skill set of the team.")
h2("2.3   Behavioral Feasibility")
para("Typical school users are teachers and administrators aged 40–60 who are not very comfortable with software. The interface was therefore designed with larger type, clear labels, simple one-task screens and Hindi / voice assistance. AI output is always shown as a draft that the user confirms before saving. This human-in-the-loop design is expected to give good user acceptance; feedback from school staff can be added after the demonstration.")

# ================================================================ CHAPTER 3
chapter("Chapter 3 : Requirement & Analysis")
h2("3.1   Problem Definition")
para("To design and implement a secure, multi-tenant school management system that (a) replaces paper registers and spreadsheets with role-based digital workflows, (b) uses AI to remove repetitive teacher work without removing teacher control, and (c) stays responsive and correct when many users act at the same time.")
para("From the point of view of Data Structures and Algorithms, the system must solve the following concrete problems:")
bullets([
    ("Selection problem: ", "choose questions from a large pool so that the requested marks and difficulty mix are met and no question repeats (greedy selection, sorting, hash set)."),
    ("Allocation problem: ", "spread chapters over a limited number of teaching days after removing holidays and exam days (greedy allocation with a cursor)."),
    ("Concurrency problem: ", "limit simultaneous calls to a rate-limited external API without rejecting users (semaphore and FIFO queue, exponential back-off)."),
    ("Lookup problem: ", "recognise that “IX”, “ix” and “9” are the same class, and read frequently used settings without hitting the database each time (hash map, TTL cache)."),
    ("Protection problem: ", "stop brute-force and flooding by counting requests per user or IP in a time window (fixed-window counter)."),
])
h2("3.2   Planning & Scheduling (Flow Chart & Gantt/Pert Chart)")
para("The work was planned over 16 weeks in eight overlapping phases. The Gantt chart is shown below, followed by the flow chart of the greedy question-selection algorithm used by the paper generator.")
image("gantt.png", 6.2)
image("flow_greedy.png", 4.1)
h2("3.3   Software / Hardware Requirements")
h3("Software requirements")
table([1.9, 4.9], ["Item", "Requirement"], [
    ["Operating system", "Windows 10/11, Linux or macOS (development); any OS with a modern browser (users)"],
    ["Runtime", "Node.js 20 or later with npm workspaces (monorepo)"],
    ["Language", "TypeScript 5"],
    ["Database", "MongoDB (Atlas cloud or local); Redis (optional – cache and locks)"],
    ["Front end", "React 18, Vite 5, Tailwind CSS, TanStack Query"],
    ["External services", "OpenAI API, WhatsApp Cloud API, Cloudflare R2 object storage"],
    ["Browser", "Current Chrome, Edge or Firefox"],
])
h3("Hardware requirements")
table([1.9, 4.9], ["Item", "Requirement"], [
    ["Development machine", "Intel i5 / Ryzen 5 class processor, 8 GB RAM (16 GB recommended), 20 GB free disk"],
    ["Server (deployment)", "1 vCPU and 512 MB – 1 GB RAM cloud instance is enough for a pilot school"],
    ["Client", "Any laptop, desktop or phone with a browser and an internet connection"],
])
h2("3.4   SDLC Model")
para("An Iterative / Agile model was followed. Each module (for example Attendance, Question Bank, Reception) was built as a vertical slice – data model, service, API and screen – then tried out and refined in the next iteration. This suited the project because the requirements became clear only after early versions were used. The git history of the project (over 200 commits) records these iterations.")
table([1.5, 5.3], ["Phase", "Activity in this project"], [
    ["Requirements", "Requirements gathered from school workflows; a Software Requirement Document written for the Reception module"],
    ["Design", "Role matrix, DFD, ER diagram, API contracts and shared type definitions in packages/types"],
    ["Implementation", "Feature-by-feature modules under apps/server/src/features and apps/web/src/features"],
    ["Testing", "Unit tests, manual end-to-end checks, k6 performance and chaos tests"],
    ["Deployment", "Render (API), MongoDB Atlas, Cloudflare R2; automatic redeploy on push to main"],
    ["Maintenance", "Audit logs, error events, Ops Centre dashboard, feature flags"],
])

# ================================================================ CHAPTER 4
chapter("Chapter 4 : Survey of Technology")
h2("4.1   Previous Work")
para("School management systems, both open-source student information systems and commercial ERPs, cover attendance, fees and report cards, but usually treat each module as an isolated form-and-table application. Work on AI in education has mostly focused on tutoring and automatic grading. Fewer systems address the teacher’s preparation workload (chapter planning, question-paper creation) or the engineering problems of calling a rate-limited AI service from a multi-user web application. This project builds on well-known ideas – role-based access control, multi-tenancy, job queues, TTL caches, semaphores, back-off – and applies them in a school setting.")
h2("4.2   Technology Used (Front End, Backend, Database)")
table([1.2, 2.7, 2.9], ["Layer", "Technology", "Why it was chosen"], [
    ["Front end", "React 18, TypeScript, Vite, Tailwind CSS, TanStack Query", "Component reuse, fast builds, caching of server state"],
    ["Back end", "Node.js, Express 4, TypeScript", "Non-blocking I/O suits many small API calls"],
    ["Validation", "Zod", "One schema validates and types every request"],
    ["Database", "MongoDB with Mongoose 8", "Flexible documents, per-school scoping by schoolId"],
    ["Cache / locks", "Redis (ioredis) with in-memory fallback", "Shared TTL cache, distributed locks, metrics"],
    ["Security", "JWT access + rotating refresh tokens, bcrypt, WebAuthn, express-rate-limit", "Stateless auth, brute-force protection"],
    ["AI", "OpenAI API (vision and text)", "Question extraction, paper gap-filling, column mapping"],
    ["Logging", "Winston and an in-process ring buffer", "Structured logs and the Ops Centre log viewer"],
    ["Storage", "Cloudflare R2, MongoDB GridFS", "Photos, ID proofs, question figures"],
])
h2("4.3   IDE, API, Various Tools")
bullets([
    "IDE: Visual Studio Code and Claude Code (AI pair-programming assistant).",
    "APIs: OpenAI API, WhatsApp Cloud API and Cloudflare R2 (S3-compatible API).",
    "Tools: Git and GitHub, npm workspaces, Postman, MongoDB Compass, k6 (load testing), Render dashboard and n8n (workflow automation).",
])

# ================================================================ CHAPTER 5
chapter("Chapter 5 : Preliminary Module Description")
para("The platform is a monorepo containing the web client, the API server and a shared types package. The server has about 68 feature modules and over 100 database models. The main modules are described below; for each module the data structures and algorithms (DSA) used inside it are named, and Chapter 7.3 explains them in detail with code and complexity.")
mods = [
    ("1. Authentication & Role-Based Access. ", "Login with a JWT access token and a rotating refresh token; the role and the school are checked on every request through an AuthContext; audit and security events are logged.", "Fixed-window counter keyed per user / IP (rate limiting); JWT verification on every request."),
    ("2. Principal Workspace. ", "Consolidated dashboard, approvals, a whole-school timetable grid, reports, and a voice / Hindi AI assistant that navigates screens.", "Standard array filtering, grouping and sorting to build dashboard and report views."),
    ("3. Teacher Workspace and Academic Plan. ", "Attendance, marks entry (photo / voice assisted), timetable, and a chapter-wise academic plan with week and month views.", "Greedy allocation of chapters to teaching days with a cursor, Set of holidays, Map of exam dates, modulo indexing of topics."),
    ("4. Parent Workspace. ", "Read-only view of a child’s attendance, academics, fees and notices.", "Array filtering and linear search over a child’s records."),
    ("5. Question Bank and Mock Tests. ", "Chapter capture from textbook photos, AI extraction with duplicate and chapter-merge tools, paper and worksheet generator, ranked mock-test leaderboard.", "Greedy selection, Set (no duplicate question), Map grouping by marks, multi-key sort, semaphore and exponential back-off for AI calls, linear search for rank."),
    ("6. Accountant and Operations. ", "Salary, expenses, vendors, purchase requests to orders, inventory.", "Array grouping, totals and sorting of records."),
    ("7. Reception. ", "Visitor passes, enquiries, follow-ups, admission-form tracking, CV collection, interviews, front-office reports and task automation.", "Time-based filtering for overdue follow-ups; array grouping for reports."),
    ("8. Communication. ", "Bulk WhatsApp / notification send as persistent background jobs with progress tracking and crash recovery.", "Persistent FIFO queue of job items and a pool of 8 concurrent workers."),
    ("9. Import Engine. ", "Excel upload, header auto-detection, heuristic and AI column mapping, class-name normalisation, validation and duplicate handling.", "String normalisation with regular expressions, alias hash map, Roman-to-digit lookup table, Set de-duplication."),
    ("10. Ops Centre. ", "Internal monitoring: logs, errors, metrics, feature flags, maintenance mode and school management.", "Bounded ring buffer of the last 2000 logs, TTL cache for feature flags and maintenance state."),
]
for a, b, c in mods:
    par = new_par(after=2, line=1.3)
    set_font(par.add_run(a), 12, bold=True); set_font(par.add_run(b), 12)
    par = new_par(after=6, line=1.3)
    par.paragraph_format.left_indent = Inches(0.3)
    set_font(par.add_run("DSA used: "), 12, bold=True, italic=True); set_font(par.add_run(c), 12, italic=True)
h2("Table 5.1 – Summary of DSA concepts in the project")
table([0.4, 1.55, 2.95, 0.95, 0.95], ["No.", "Concept", "Where used (apps/server/src)", "Time", "Space"], [
    ["1", "Hash Map", "lib/class-name.ts; paper-generator (group by marks); academic-plan.util (exam dates)", "O(1) avg", "O(n)"],
    ["2", "Hash Set", "paper-generator (chosen ids, types); holiday dates; class-name variants", "O(1) avg", "O(n)"],
    ["3", "Queue (FIFO)", "lib/semaphore.ts wait queue; communication/queue/bulk-processor.ts", "O(1)*", "O(w)"],
    ["4", "Counting Semaphore", "lib/semaphore.ts used by ai/providers/llm/openai.provider.ts", "O(1)", "O(w)"],
    ["5", "Ring (bounded) buffer", "lib/log-buffer.ts – last 2000 logs", "O(1)*", "O(k)"],
    ["6", "TTL cache", "lib/redis-ttl-cache.ts – flags, maintenance, restrictions", "O(1)", "O(n)"],
    ["7", "Sorting (comparator)", "paper-generator; mock-tests leaderboard sort", "O(n log n)", "O(n)"],
    ["8", "Greedy algorithm", "selectQuestions; fillChaptersIntoDays", "O(n log n)", "O(n)"],
    ["9", "Cursor scan + modulo", "academic-plan.util.ts", "O(d + c)", "O(d)"],
    ["10", "Linear search", "rank = findIndex in leaderboard; log filters", "O(n)", "O(1)"],
    ["11", "Fixed-window counter", "middlewares/rateLimiter.ts", "O(1)", "O(u)"],
    ["12", "Exponential back-off", "openai.provider.ts (HTTP 429 retry)", "O(a)", "O(1)"],
    ["13", "Worker pool", "bulk-processor.ts (8 workers)", "O(m / 8)", "O(m)"],
    ["14", "Tree / hierarchy", "subject → chapter → topic; school → class → section → student", "O(depth)", "O(n)"],
    ["15", "String normalisation", "import/ai-mapper (HeuristicMapper)", "O(L)", "O(L)"],
], size=9.5)
para("* Implemented with a JavaScript array using push / shift; shift is O(n) in the worst case, so a linked list or circular array would give strict O(1) (see Chapter 10). Legend: n = items, w = waiting tasks, k = buffer size, d = teaching days, c = chapters, u = distinct users, a = retry attempts, m = recipients, L = string length.")

# ================================================================ CHAPTER 6
chapter("Chapter 6 : System Design")
h2("6.1   DFD (0–Level, 1–Level, 2–Level, 3-Level*)")
para("The level-0 DFD (context diagram) shows that every user interacts only with the platform, which in turn talks to external services. The level-1 DFD breaks the platform into six main processes and two data stores. A level-2 DFD can be drawn for any one process (for example 3.0 Question Bank) on request.")
image("dfd0.png", 5.1)
image("dfd1.png", 5.3)
h2("6.2   ER - Diagram")
para("The figure below shows the core entities and their relationships. Every business entity carries a schoolId, which is the basis of multi-tenant isolation: each repository query includes the caller’s schoolId.")
image("er.png", 5.2)
h2("6.3   Data Structure (Tables of Database)")
para("MongoDB stores documents in collections. The most important collections and their key fields are listed below (_id is the primary key of every collection).")
table([1.5, 3.1, 2.2], ["Collection", "Key fields", "Relations / indexes"], [
    ["users", "role, email, passwordHash, schoolId, refresh-token family", "Unique email; schoolId"],
    ["schools", "name, settings, academic year", "Parent of all tenant data"],
    ["students", "name, class, section, parentId, admission no.", "Index (schoolId, class, section)"],
    ["teachers", "name, employeeId, email, subjects[]", "Linked to Employee by employeeId"],
    ["attendance", "date, studentId, status, markedBy", "(schoolId, studentId, date)"],
    ["marks / exams", "examId, studentId, subject, marks", "(examId, studentId)"],
    ["feeRecords", "studentId, head, amount, paid, receiptNo", "Counter collection for receipt numbers"],
    ["syllabusChapters", "class, subject, chapterName, topics[], estimatedPeriods", "Parent of questions"],
    ["questions", "chapterId, marks, difficulty, type, usageHistory[]", "Index (schoolId, chapterId, marks)"],
    ["academicPlans", "class, subject, days[] (date, chapter, topic)", "Produced by the greedy scheduler"],
    ["bulkSendJobs / items", "recipients, status, counters, progress", "Items persisted so jobs can resume"],
    ["auditLogs / errorEvents", "actor, action, time, severity", "Time-ordered"],
], size=10)
h3("In-memory data structures used by the application code")
para("Besides the database collections, the server uses the following in-memory structures. They are the data structures analysed in Chapter 7.3.")
table([1.6, 2.4, 2.8], ["Structure", "Holds", "Why this structure"], [
    ["Set<string>", "Ids of questions already chosen for a paper", "O(1) membership test prevents duplicates"],
    ["Map<number, Question[]>", "Questions grouped by marks", "Direct access to a marks group; sorted once for printing"],
    ["Map<string, {examId, examName}>", "Date → exam block (revision / assessment day)", "O(1) test whether a date is reserved"],
    ["Record<string, string>", "Roman numeral ↔ digit table for class names", "Constant-time normalisation"],
    ["Array used as FIFO queue", "Callbacks waiting for a semaphore slot", "First come, first served; nobody is rejected"],
    ["Array used as bounded buffer", "Last 2000 log entries", "Fixed memory; oldest entry evicted"],
    ["Map<string, {data, expiresAt}>", "Cached flags / settings", "O(1) lookup; lazy expiry on read"],
], size=10)

# ================================================================ CHAPTER 7
chapter("Chapter 7 : Detailed Design")
h2("7.1   Input / Output Screenshot of  Project")
para("The figures below are screenshots of the running application (captured from the local build with the demo school data; names shown are fictitious).")
def shot(name, w, cap):
    image("shots/" + name, w, after=2, keep=True)
    new_par(cap, size=11, italic=True, align=WD_ALIGN_PARAGRAPH.CENTER, before=0, after=10, line=1.0)
shot("01_login.png", 5.4, "Figure 7.1 – Login screen (email / username and password; rate-limited on the server)")
shot("02_principal.png", 5.4, "Figure 7.2 – Principal dashboard: attendance today, pending approvals, quick actions")
shot("pair1.png", 4.6, "Figure 7.3 – Teacher: attendance entry for Class 6-A (left) and Question Bank (right)")
shot("pair2.png", 4.6, "Figure 7.4 – Question-paper generator inputs (left, drives the greedy selection) and Academic Plan for Class 6-A Maths (right, output of the chapter-to-day allocation)")
shot("06_reception.png", 5.4, "Figure 7.5 – Reception dashboard: visitors, tasks and follow-ups")
h2("7.2   Validation Checks")
bullets([
    ("Request validation: ", "every API body, query and parameter is parsed with a Zod schema; invalid input returns a 400 error before it reaches business logic."),
    ("Authentication: ", "the access token is verified on every request; refresh tokens rotate and reuse is detected."),
    ("Authorisation: ", "role checks and schoolId scoping stop one school or role from reading another’s data."),
    ("Rate limiting: ", "a general API limit per user / IP, a stricter login limit per IP (10 attempts in 15 minutes) and a per-account login limit."),
    ("Business rules: ", "teachers cannot edit past attendance; the same-day edit cut-off is set by the principal; duplicate attendance rows and duplicate fee payments are prevented."),
    ("Import validation: ", "file type and size, header detection, row-level error report, class-name normalisation."),
    ("AI output validation: ", "extracted questions are checked for schema, chapter and marks, and are reviewed by the user before saving."),
])
h2("7.3   Program Code")
para("This section gives the main algorithms of the project with their code, explanation and complexity analysis. File names are relative to apps/server/src.")

h3("(a) Hash Map and Hash Set – lib/class-name.ts")
para("A lookup table converts Roman numerals to digits, so that “IX”, “ix” and “9” all resolve to the same class. classNameVariants() builds a Set of every spelling so that one database query with $in finds the record whatever spelling it was saved with. Lookup and insertion in a hash table are O(1) on average; a naive comparison loop would be O(k) per name.")
code("""const ROMAN_TO_DIGIT: Record<string, string> = {
  I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6',
  VII: '7', VIII: '8', IX: '9', X: '10', XI: '11', XII: '12',
};
export function classNameKey(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  return ROMAN_TO_DIGIT[trimmed] ?? trimmed;      // O(1) lookup
}
export function classNameVariants(raw: string): string[] {
  const trimmed = raw.trim(), upper = trimmed.toUpperCase();
  const forms = new Set([trimmed, upper, upper.toLowerCase()]);   // Set removes duplicates
  const alt = ROMAN_TO_DIGIT[upper] ?? DIGIT_TO_ROMAN[upper];
  if (alt) forms.add(alt).add(alt.toUpperCase()).add(alt.toLowerCase());
  return [...forms];
}""")

h3("(b) Queue and Counting Semaphore – lib/semaphore.ts")
para("A semaphore lets at most N tasks run at once. Extra tasks wait in a FIFO queue and are served in arrival order, so no request is rejected. It is used to cap simultaneous OpenAI calls, because the API has a shared rate limit. acquire() and release() are O(1) apart from the array shift (see Chapter 10); the space used is O(w) for w waiting tasks.")
code("""export class Semaphore {
  private available: number;
  private readonly waiters: (() => void)[] = [];
  constructor(max: number) { this.available = max; }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try { return await fn(); } finally { this.release(); }
  }
  private acquire(): Promise<void> {
    if (this.available > 0) { this.available--; return Promise.resolve(); }
    return new Promise((resolve) => this.waiters.push(resolve));   // enqueue
  }
  private release(): void {
    const next = this.waiters.shift();                              // dequeue (FIFO)
    if (next) next(); else this.available++;
  }
}""")

h3("(c) Greedy Selection with Set and Custom Sort – question-bank/paper-generator.service.ts")
para("The paper generator must pick questions for each marks bucket. It processes the buckets in ascending order and, inside a bucket, sorts the candidates so that questions whose difficulty still has quota come first and the least-used questions come before the most-used ones; the best candidates are taken immediately (greedy choice). A Set of chosen ids prevents repeats. Because the choice is never reconsidered, the result is fast but not guaranteed to be the global optimum; if a bucket stays short, the AI is asked to write the missing questions.")
code("""function selectQuestions(pool, config) {
  const remaining = { ...config.difficultyMix };
  const selectedIds = new Set<string>();
  const selected = [];
  const typeFilter = new Set(config.questionTypes);
  const sortedBreakdown = [...config.marksBreakdown].sort((a, b) => a.marks - b.marks);

  for (const entry of sortedBreakdown) {
    const candidates = pool.filter((q) => q.marks === entry.marks
      && !selectedIds.has(String(q._id))
      && (typeFilter.size === 0 || typeFilter.has(q.questionType)));

    candidates.sort((a, b) => {
      const aP = remaining[a.difficulty] > 0 ? 0 : 1;
      const bP = remaining[b.difficulty] > 0 ? 0 : 1;
      if (aP !== bP) return aP - bP;                       // quota-available first
      return a.usageHistory.length - b.usageHistory.length; // then least used
    });
    for (const q of candidates.slice(0, entry.count)) {
      selectedIds.add(String(q._id)); selected.push(q);
      if (remaining[q.difficulty] > 0) remaining[q.difficulty] -= 1;
    }
  }
  return selected;
}""")
para("Complexity: with n questions in the pool and b marks buckets, filtering costs O(b·n) and sorting each bucket costs O(n log n), so the algorithm runs in O(b · n log n) time and O(n) space. Since b is small (usually below 6) it behaves like O(n log n).")

h3("(d) Chapter-to-Day Allocation (cursor scan) – academic-plan/academic-plan.util.ts")
para("The academic plan lays chapters, in order, onto the remaining teaching days. A single integer cursor walks through the array of days, so every day is visited once. A chapter with an estimate takes that many days; chapters without an estimate share the leftover days equally. Topic titles use cyclic (modulo) indexing so that a short topic list repeats instead of running out. If days run out, a warning is generated instead of silently dropping the chapter.")
code("""total   <- sum of estimatedPeriods (unset counts as 0)
unest   <- number of chapters without estimate
perUnes <- max(1, floor((days - total) / unest))      // if unest > 0
cursor  <- 0
for each chapter in order:
    span <- chapter.estimatedPeriods or perUnes
    left <- days - cursor
    if left <= 0 : warn("not scheduled") ; continue
    span <- min(span, left)                            // warn if reduced
    for i in 0 .. span-1:
        title <- (i = 0) ? "Introduction to " + name
                         : topics[(i - 1) mod topics.length]
        assign teachDays[cursor] to chapter ; cursor <- cursor + 1
if cursor < days : warn("days left unassigned")""")
para("Complexity: O(d + c) time for d teaching days and c chapters, and O(d) space for the output plan.")

h3("(e) Bounded Ring Buffer – lib/log-buffer.ts")
para("The Ops Centre shows the latest log lines. A bounded buffer keeps only the newest 2000 entries so that memory never grows without limit; when it is full, the oldest entry is evicted. Insertion is O(1) amortised and space is O(k) with k = 2000. A textbook circular array with a head index would make eviction strictly O(1), whereas Array.shift() is O(n) in the worst case.")
code("""const MAX_ENTRIES = 2000;
const buffer: BufferedLogEntry[] = [];
export function pushLog(entry): void {
  buffer.push({ ...entry, id: String(++seq) });
  if (buffer.length > MAX_ENTRIES) buffer.shift();     // evict the oldest
}""")

h3("(f) TTL Cache with Lazy Expiry – lib/redis-ttl-cache.ts")
para("Feature flags, maintenance mode and module restrictions are read on almost every request, so they are cached. Each entry stores the data and an expiry time in a Map. On a read, if the time has passed the entry is deleted and treated as a miss (lazy expiry – no background sweeper). With Redis configured, the same interface uses Redis keys with a millisecond expiry so that all server instances share one cache; if Redis fails it falls back to the local Map. Get and set are O(1); space is O(n) for n cached keys.")
code("""function getLocal(key) {
  const entry = local.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) { local.delete(key); return undefined; }  // lazy expiry
  return entry.data;
}""")

h3("(g) Rate Limiting and Exponential Back-off – middlewares/rateLimiter.ts, openai.provider.ts")
para("The API limiter is a fixed-window counter: one counter per key, reset when the time window ends, each check O(1). The key is user:<id> when a valid token is present, otherwise the client IP, so teachers behind one school Wi-Fi do not share a single bucket. When OpenAI answers HTTP 429, the provider retries with exponential back-off plus random jitter, so waiting jobs do not all retry at the same moment; the semaphore slot is released between attempts.")
code("""for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  try { return await aiConcurrency.run(fn); }
  catch (err) {
    if (!is429(err) || attempt === MAX_ATTEMPTS) throw err;
    const backoff = retryAfterMs(err)
      ?? Math.min(MAX_BACKOFF, BASE_BACKOFF * 2 ** (attempt - 1)) + Math.random() * 500;
    await sleep(backoff);                               // waits 1x, 2x, 4x ... base
  }
}""")
para("Complexity: O(a) time for a attempts, O(1) space.")

h3("(h) Leaderboard: Multi-key Sort and Linear Search – mock-tests")
para("Attempts are returned sorted by score (descending) and, for equal scores, by earlier submission time. A student’s rank is found with a linear search (findIndex) in the sorted list, plus one. Sorting is O(n log n) and is done once in the database; the search is O(n).")
code("""TestAttempt.find({ testId, schoolId }).sort({ score: -1, submittedAt: 1 })
...
const rank = leaderboard.findIndex((a) => a.studentId === childId) + 1;""")

# ================================================================ CHAPTER 8
chapter("Chapter 8 : Testing Techniques")
para("Several levels of testing were used.")
bullets([
    ("Unit testing: ", "pure functions such as classNameKey, fillChaptersIntoDays and selectQuestions can be tested with fixed inputs because they do not touch the database. The repository also contains automated tests for the question-extraction service."),
    ("Integration / end-to-end testing: ", "each module was exercised in the browser with seeded demo data (a demo workspace gives safe teacher and principal logins separate from real school data)."),
    ("Performance and chaos testing: ", "a k6 framework simulates teachers, receptionists, accountants and principals working together. It checks correctness (no duplicate attendance rows, no duplicate payments, no race conditions) as well as latency."),
    ("Security testing: ", "an authorisation / IDOR review found and fixed six access-control gaps; rate limits and token rotation were verified."),
])
h2("Sample test cases")
table([0.5, 2.5, 2.7, 1.1], ["ID", "Test", "Expected result", "Status"], [
    ["T1", "classNameKey('ix') and classNameKey(' 9 ')", "Both resolve to '9' – same class", "____"],
    ["T2", "Semaphore(2) with 5 tasks started together", "Only 2 run at once; others wait and run in arrival order", "____"],
    ["T3", "Generate a paper: 3 marks buckets, difficulty mix 40 / 40 / 20", "No duplicate question ids; quotas respected where the pool allows", "____"],
    ["T4", "Chapters need 30 periods but only 25 days exist", "25 days filled; warning for the chapter that did not fit", "____"],
    ["T5", "Push 2005 log lines into the buffer", "Latest 2000 kept; oldest 5 removed", "____"],
    ["T6", "11 login attempts in 15 minutes from one IP", "11th attempt returns 429 RATE_LIMIT_EXCEEDED", "____"],
    ["T7", "Two parallel requests mark the same attendance", "One row only, no server error", "____"],
    ["T8", "OpenAI returns 429", "Retry with growing delay, then success or a clear error", "____"],
], size=10)
para("Note: fill in the Status column (Pass / Fail) with the results of your own run before submission.")
h2("Load-test findings")
para("The k6 certification report shows that under a realistic mixed workload the general request latency stays within target (average about 207 ms, 95th percentile about 514 ms) with zero server errors, zero duplicate writes and zero race conditions in the tested range. It also found one real weakness: slow login under concurrency, caused by bcrypt hashing on a single Node process. After reducing the cost factor, login p95 at 100 concurrent teachers fell from 9.14 s to 914 ms. A bulk attendance save was converted from many writes to a single bulkWrite, which cut its p95 from 4.64 s to 995 ms – an example of an algorithmic improvement (many operations replaced by one batched operation) measured on real hardware.")

# ================================================================ CHAPTER 9
chapter("Chapter 9 : Implementation & Maintenance")
h2("Implementation")
bullets([
    "Monorepo with npm workspaces: apps/server (API), apps/web (React client), apps/mobile (not active) and packages/types (shared TypeScript types).",
    "Layering on the server: routes → controllers → services → repositories → Mongoose models. Business logic and algorithms live in services and utility files, which keeps them testable.",
    "Deployment: API on Render, database on MongoDB Atlas, files on Cloudflare R2, optional Redis. Code pushed to the main branch is built and deployed automatically.",
    "Configuration through environment variables validated at start-up.",
])
h2("Maintenance")
bullets([
    ("Corrective: ", "error events and a root-cause classifier record failures; the Ops Centre shows them together with the in-memory log buffer."),
    ("Adaptive: ", "feature flags, module restrictions and maintenance mode (kept in the TTL cache) let new features be switched on or off per school without redeploying."),
    ("Perfective: ", "performance tests can be repeated with the k6 framework; findings are tracked in a certification document."),
    ("Preventive: ", "audit logs, security events and automatic recovery of stuck bulk-send jobs."),
])

# ================================================================ CHAPTER 10
chapter("Chapter 10 : Limitations, Future Scope & Enhancements")
h2("Limitations")
bullets([
    "Schedulers and the bulk-send worker pool run inside one Node.js process; a restart pauses them until the recovery logic resumes them.",
    "Some searches use regular-expression scans, which are O(n) over a collection and become slow for very large schools.",
    "The question selector is greedy and may not find the best possible combination when the pool is small.",
    "No online payment gateway; WhatsApp sending depends on external approvals.",
])
h2("Future Scope & Enhancements")
bullets([
    ("Strict O(1) queue / buffer: ", "replace Array.shift() in the log buffer and semaphore queue with a circular array or a linked-list queue."),
    ("Search: ", "replace regex scans with a text index, or a trie / inverted index, for fast search and autocomplete."),
    ("Exact paper generation: ", "use dynamic programming (bounded knapsack) or integer programming to meet marks and difficulty targets exactly."),
    ("Timetable generation: ", "model the timetable as a graph-colouring / constraint-satisfaction problem to detect clashes and build timetables automatically."),
    ("Task scheduling: ", "use a priority queue (min-heap) so that the earliest-due follow-up or reminder is always at the top."),
    ("AI and scale: ", "add machine-learning models (attendance-risk, result prediction), a proper job queue (BullMQ) and horizontal scaling."),
    ("Product: ", "integrate a payment gateway and a native mobile application."),
])

# ================================================================ CHAPTER 11
chapter("Chapter 11 : References & Bibliography")
h2("11.1   References")
refs = [
    "T. H. Cormen, C. E. Leiserson, R. L. Rivest and C. Stein, Introduction to Algorithms, 4th ed., MIT Press, 2022.",
    "M. A. Weiss, Data Structures and Algorithm Analysis, Pearson.",
    "A. Silberschatz, P. B. Galvin and G. Gagne, Operating System Concepts (semaphores and synchronisation), Wiley.",
    "MongoDB Documentation – https://www.mongodb.com/docs/",
    "Node.js Documentation – https://nodejs.org/en/docs",
    "Express.js Documentation – https://expressjs.com/",
    "React Documentation – https://react.dev/",
    "OpenAI API Documentation – https://platform.openai.com/docs",
    "Redis Documentation – https://redis.io/docs/",
    "Grafana k6 Documentation – https://k6.io/docs/",
    "ECMAScript Language Specification (Map, Set, Array.prototype.sort) – https://tc39.es/ecma262/",
]
for i, r in enumerate(refs, 1):
    new_par(f"[{i}]  {r}", after=4, line=1.3, align=WD_ALIGN_PARAGRAPH.LEFT)
h2("11.2   Bibliography")
bullets([
    "I. Sommerville, Software Engineering, Pearson.",
    "R. S. Pressman, Software Engineering: A Practitioner’s Approach, McGraw-Hill.",
    "I. Goodfellow, Y. Bengio and A. Courville, Deep Learning, MIT Press (background for the AI&ML component).",
])

# ================================================================ APPENDIX
chapter("APPENDIX")
h2("Appendix A: Big-O Cheat Sheet for the Structures Used")
table([2.0, 1.1, 1.1, 1.4, 1.2], ["Structure", "Access", "Search", "Insert", "Delete"], [
    ["Array", "O(1)", "O(n)", "O(1) end / O(n) middle", "O(n)"],
    ["Hash Map / Set", "–", "O(1) avg", "O(1) avg", "O(1) avg"],
    ["Queue (linked list)", "–", "O(n)", "O(1)", "O(1)"],
    ["Ring buffer (circular array)", "O(1)", "O(n)", "O(1)", "O(1)"],
    ["Sorted order (sorting)", "–", "O(log n) binary", "O(n log n) sort", "–"],
])
h2("Appendix B: Where to Find the DSA in the Source Code")
table([3.5, 3.3], ["File (apps/server/src/…)", "Concept"], [
    ["lib/semaphore.ts", "Counting semaphore, FIFO wait queue"],
    ["lib/log-buffer.ts", "Bounded / ring buffer, linear filter search"],
    ["lib/redis-ttl-cache.ts", "TTL cache, hash map, lazy expiry"],
    ["lib/class-name.ts", "Hash-map lookup, Set de-duplication"],
    ["features/question-bank/paper-generator.service.ts", "Greedy selection, Set, Map grouping, custom sort"],
    ["features/academic-plan/academic-plan.util.ts", "Cursor scan, modulo indexing, Map of exam dates"],
    ["features/mock-tests/test-attempt.repository.ts", "Multi-key sort for the leaderboard"],
    ["features/ai/providers/llm/openai.provider.ts", "Semaphore use, exponential back-off with jitter"],
    ["features/communication/queue/bulk-processor.ts", "Worker pool, persistent queue"],
    ["middlewares/rateLimiter.ts", "Fixed-window counter keyed by user / IP"],
    ["features/import/ai-mapper/ai-mapper.interface.ts", "String normalisation, alias hash map"],
])

# ---------------------------------------------------------------- Content (Index) table: page numbers
tbl = doc.tables[0]
def last_cell_text(row):
    seen, cells = set(), []
    for c in row.cells:
        if id(c._tc) in seen: continue
        seen.add(id(c._tc)); cells.append(c)
    return cells

def set_cell(cell, text):
    par = cell.paragraphs[0]
    if par.runs:
        par.runs[0].text = text
        for r in par.runs[1:]: r._element.getparent().remove(r._element)
    else:
        par.add_run(text)

serial = 0
for ri, row in enumerate(tbl.rows):
    if ri < 2: continue
    cells = last_cell_text(row)
    key = " ".join(c.text.strip() for c in cells[:-1]).strip()
    # serial numbers: only for rows whose first cell is a number (fix the template's 8 -> 12 jump)
    if cells[0].text.strip().isdigit():
        serial += 1
        set_cell(cells[0], str(serial))
    if PAGES:
        import re
        first = cells[0].text.strip()
        if 2 <= ri <= 9:
            key = f"r{ri}"
        elif first == "" and len(cells) >= 4:
            key = cells[1].text.strip()                      # e.g. "1.1"
        else:
            m = re.match(r"(Chapter \d+)", cells[1].text.strip())
            key = m.group(1) if m else cells[1].text.strip()  # "Chapter 1" / "APPENDIX"
        if key in PAGES:
            set_cell(cells[-1], PAGES[key])

doc.core_properties.title = "SchoolOS AI - Synopsis / Mini Project Report"
doc.core_properties.author = "Ashutosh Singh"
doc.save(OUT)
print("saved", OUT)
