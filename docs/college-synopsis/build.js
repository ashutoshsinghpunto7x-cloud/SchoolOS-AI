const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, BorderStyle, ShadingType, ImageRun, PageBreak, TableOfContents, Footer, PageNumber,
  LevelFormat, TabStopType,
} = require("docx");

const IMG = (n) => fs.readFileSync(path.join(__dirname, "img", n));
const FONT = "Times New Roman";
const W = 9360; // content width (A4 with 1" margins ~ 9026; we use A4 + margins below)
const CONTENT_W = 9026;

// ---------- helpers ----------
const t = (text, o = {}) => new TextRun({ text, font: FONT, size: 24, ...o });
const p = (text, o = {}) =>
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 360 }, ...o,
    children: Array.isArray(text) ? text : [t(text)] });
const center = (text, o = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [t(text, o)] });
const h1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text, font: FONT })] });
const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] });
const h3 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text, font: FONT })] });
const bullet = (text) => new Paragraph({ numbering: { reference: "bul", level: 0 }, spacing: { after: 60, line: 340 },
  children: Array.isArray(text) ? text : [t(text)] });
const bold = (text) => t(text, { bold: true });
const gap = () => new Paragraph({ children: [] });
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });
const code = (text) => text.split("\n").map((l) => new Paragraph({
  spacing: { after: 0, line: 252 }, shading: { type: ShadingType.CLEAR, fill: "F2F2F2" },
  children: [new TextRun({ text: l === "" ? " " : l, font: "Consolas", size: 18 })] }));
const caption = (text) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 },
  children: [t(text, { italics: true, size: 22 })] });

const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(widths, header, rows, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (txt, w, hd) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders,
    shading: hd ? { type: ShadingType.CLEAR, fill: "1F3A6E" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(txt).split("\n").map((line) => new Paragraph({ spacing: { after: 20 },
      children: [t(line, { size: o.size || 21, bold: hd, color: hd ? "FFFFFF" : undefined })] })),
  });
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i], false)) }))],
  });
}
function image(name, w, h) {
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 },
    children: [new ImageRun({ type: "png", data: IMG(name), transformation: { width: w, height: h },
      altText: { title: name, description: name, name } })] });
}
function placeholder(label) {
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: [CONTENT_W],
    rows: [new TableRow({ height: { value: 2600, rule: "atLeast" }, children: [new TableCell({
      width: { size: CONTENT_W, type: WidthType.DXA },
      borders: { top: { ...border, style: BorderStyle.DASHED }, bottom: { ...border, style: BorderStyle.DASHED },
        left: { ...border, style: BorderStyle.DASHED }, right: { ...border, style: BorderStyle.DASHED } },
      verticalAlign: "center",
      children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [t("[ Paste screenshot here ]", { italics: true, color: "808080" })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [t(label, { italics: true, color: "808080", size: 22 })] })],
    })] })],
  });
}

// ---------- front matter (text taken from the college format) ----------
const front = [];
const collegeHeader = () => [
  center("College Code: 361", { size: 20 }),
  center("R.R. INSTITUTE OF MODERN TECHNOLOGY", { bold: true, size: 30, color: "1F3A6E" }),
  center("(Approved by AICTE, New Delhi & Affiliated to AKTU, Lucknow)", { size: 20 }),
  center("NH-24, Sitapur Road, Bakshi Ka Talab, Lucknow – 226201, UP", { size: 20 }),
  center("Website: https://rrimt.ac.in/", { size: 20 }),
  center("DEPARTMENT OF COMPUTER SCIENCE ENGINEERING (AI&ML)", { bold: true, size: 24 }),
  new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: "1F3A6E", space: 4 } }, children: [] }),
];

// cover
front.push(
  gap(),
  center("A", { bold: true, size: 28 }),
  center("SYNOPSIS / MINI PROJECT REPORT", { bold: true, size: 32 }),
  center("on", { size: 24 }),
  center("SchoolOS AI", { bold: true, size: 44, color: "1F3A6E" }),
  center("A Multi-Tenant, AI-Assisted School Management Platform", { bold: true, size: 28 }),
  center("with Data Structures & Algorithms Analysis", { italics: true, size: 24 }),
  gap(),
  center("Submitted in the Partial Fulfillment of the Requirement for the Award of", { size: 24 }),
  center("Bachelor of Technology", { bold: true, size: 28 }),
  center("in", { size: 24 }),
  center("Computer Science Engineering (AI&ML)", { bold: true, size: 28 }),
  gap(),
  center("Submitted By", { bold: true }),
  center("Ashutosh Singh        Roll No: ____________________", { size: 26 }),
  gap(),
  center("Under the Guidance of", { bold: true }),
  center("< Guide Name >", { size: 26 }),
  center("< Designation >", { size: 24 }),
  gap(),
  center("Department of Computer Science Engineering (AI&ML)", { bold: true }),
  center("RRIMT, Lucknow, UP, India", { bold: true }),
  gap(),
  center("RR INSTITUTE OF MODERN TECHNOLOGY, LUCKNOW, UP, INDIA", { bold: true, size: 26, color: "1F3A6E" }),
  center("(Recognized by AICTE, Govt. of India & Affiliated to Dr. A.P.J. Abdul Kalam Technical University, Lucknow, UP)", { size: 20 }),
  center("AKTU College Code – 361", { size: 22 }),
  center("November (2026-27)", { bold: true, size: 26 }),
);

// vision / mission
front.push(pageBreak(), ...collegeHeader(),
  h3("College Vision – Institute"),
  p("We aspire to assert the significance of a high-quality education by producing competent professionals who can shape the destiny of our nation and provide it with a stronger and more developed stature. We envisage that in this competitive era, we should incorporate a great competitive zeal among the students to make them challenging professionals full of morality, ethics, and confidence, and they should be helpful to developing the nation and society."),
  h3("College Mission – Institute"),
  p("The mission of promoting bodies is to create a dynamic and collaborative climate to broaden our student’s managerial and technical competence and build an institute that is flexible and productive. We aspire to create a workforce of professionals with analytical skills who can dream of a better world and transform the dream into reality."),
  h3("Department – Vision"),
  p("To establish a scientific & technical environment which imparts quality education to achieve excellence in the field of Computer Science & Engineering specialised in Artificial Intelligence and Machine Learning to cater the evolving needs of the industry and society by maintaining human values, morals and ethics."),
  h3("Department – Mission"),
  p("M1 – To provide quality education in the field of Computer Science & Engineering and latest concepts and techniques like Artificial Intelligence and Machine Learning by adopting high-quality academic practices which enable our students to meet the demands of academia, industry, nation and the world at large."),
  p("M2 – To motivate students for higher studies, employability and research activities for the betterment of society."),
  p("M3 – To induce students with professional behaviour, leadership, ethics, morality and Indian values."),
);

// PEOs, PSOs
front.push(pageBreak(), ...collegeHeader(),
  h3("Department PEOs"),
  p("PEO1: Graduate of the program will be able to apply theoretical and technical principles of Computer Science & especially latest technologies like Artificial Intelligence and Machine to analyze and provide innovative solutions to real-life problems."),
  p("PEO2: Graduate of the program will be technically and professionally competent for employability, research & development, higher education and entrepreneurship with a zeal for continuous learning in the field of Computer Science & Engineering and related domains."),
  p("PEO3: Graduate of the program will be able to work individually as well as in teams with sound communicational skills."),
  h3("Department PSOs"),
  p("PSO1: The graduates should have the excellent capability to solve the problems and do innovation in the area of algorithm, data sciences, network & securities, deep learning, and web application with the help of available tools, technologies, and resources."),
  p("PSO2: The graduates should have the ability to apply multidisciplinary approaches to formulate and develop products based on existing knowledge and research for the industry and societal real problems."),
);

// POs
const POS = [
  ["PO1", "Engineering Knowledge", "Apply knowledge of mathematics, natural science, computing, engineering fundamentals and an engineering specialization as specified in WK1 to WK4 respectively to develop to the solution of complex engineering problems."],
  ["PO2", "Problem Analysis", "Identify, formulate, review research literature and analyze complex engineering problems reaching substantiated conclusions with consideration for sustainable development. (WK1 to WK4)"],
  ["PO3", "Design/Development of Solutions", "Design creative solutions for complex engineering problems and design/develop systems/components/processes to meet identified needs with consideration for the public health and safety, whole-life cost, net zero carbon, culture, society and environment as required. (WK5)"],
  ["PO4", "Conduct Investigations of Complex Problems", "Conduct investigations of complex engineering problems using research-based knowledge including design of experiments, modelling, analysis & interpretation of data to provide valid conclusions. (WK8)"],
  ["PO5", "Engineering Tool Usage", "Create, select and apply appropriate techniques, resources and modern engineering & IT tools, including prediction and modelling recognizing their limitations to solve complex engineering problems. (WK2 and WK6)"],
  ["PO6", "The Engineer and The World", "Analyze and evaluate societal and environmental aspects while solving complex engineering problems for its impact on sustainability with reference to economy, health, safety, legal framework, culture and environment. (WK1, WK5, and WK7)"],
  ["PO7", "Ethics", "Apply ethical principles and commit to professional ethics, human values, diversity and inclusion; adhere to national & international laws. (WK9)"],
  ["PO8", "Individual and Collaborative Team work", "Function effectively as an individual, and as a member or leader in diverse/multi-disciplinary teams."],
  ["PO9", "Communication", "Communicate effectively and inclusively within the engineering community and society at large, such as being able to comprehend and write effective reports and design documentation, make effective presentations considering cultural, language, and learning differences."],
  ["PO10", "Project Management and Finance", "Apply knowledge and understanding of engineering management principles and economic decision-making and apply these to one’s own work, as a member and leader in a team, and to manage projects and in multidisciplinary environments."],
  ["PO11", "Life-Long Learning", "Recognize the need for, and have the preparation and ability for i) independent and life-long learning ii) adaptability to new and emerging technologies and iii) critical thinking in the broadest context of technological change. (WK8)"],
];
front.push(pageBreak(), ...collegeHeader(), h3("PROGRAM OUTCOME"),
  ...POS.map(([a, b, c]) => p([bold(`${a}: ${b}: `), t(c, { size: 22 })], { spacing: { after: 80, line: 300 } })));

const COS = [
  "CO1: In a specialization domain of choice, students will be able to choose an appropriate topic for study and will be able to clearly formulate & state a research problem and analyze and understand the real-life problems and apply their knowledge to get programming Solution.",
  "CO2: For a selected Project topic, students will be able to compile the relevant literature and frame hypotheses for project as applicable and engage in the creative design process through the integration and application of diverse technical knowledge and expertise to meet customer need and address socials issues.",
  "CO3: For a selected topic, student manager will be able to plan a research design including the sampling, observational, statistical and operational designs if any and Use the various tools and techniques, coding practices for developing real life solution to the problems.",
  "CO4: For a selected topic, student manager will be able to compile relevant data, interpret & analyze it and test the hypotheses wherever applicable and Find out the error in software solution and establishing the process to design maintainable software solution.",
  "CO5: Based on the analysis and interpretation of the data collected, students will be able to arrive at logical conclusions and propose suitable recommendations on the research problem. Student manager will be able to create a logically coherent project report and will be able to defend work in front of a panel of examiners and Write the report about what they are doing in project and learning the team skills.",
];
front.push(pageBreak(), ...collegeHeader(), h3("COURSE OUTCOME"), ...COS.map((c) => p(c)));

// acknowledgement + preface
front.push(
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: "ACKNOWLEDGEMENT", font: FONT })] }),
  p("I express my sincere gratitude to my project guide, < Guide Name >, Department of Computer Science Engineering (AI&ML), RR Institute of Modern Technology, Lucknow, for the constant guidance, encouragement and valuable suggestions throughout this project."),
  p("I am also thankful to the Head of the Department and all the faculty members for providing the academic environment and resources needed to complete this work, and to my family and friends for their support."),
  p("Ashutosh Singh", { alignment: AlignmentType.RIGHT }),
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: "PREFACE", font: FONT })] }),
  p("Schools in India still run on a patchwork of registers, spreadsheets and chat groups. Teachers re-enter the same information several times, principals wait days for a consolidated view, and parents learn about a problem only after it has grown. SchoolOS AI is a single web platform that gives every role in a school – principal, teacher, parent, accountant, reception staff and operations manager – its own workspace on top of one shared, secure data layer."),
  p("This synopsis describes the problem, the design and the technology of the platform. Because the project is submitted to the AI&ML department of a B.Tech programme, it gives special attention to the Data Structures and Algorithms (DSA) used inside the working code: hash maps and sets, FIFO queues, a counting semaphore, a bounded ring buffer, a TTL cache, greedy selection with custom sorting, exponential back-off and a few more. Each concept is tied to the exact module where it is used, with its time and space complexity (see Chapter 5A)."),
);

// contents (real TOC field)
const toc = [
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: "CONTENTS", font: FONT })] }),
  new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }),
];

// ---------- body ----------
const body = [];

// Chapter 1
body.push(h1("Chapter 1: Introduction"),
  h2("1.1 Background"),
  p("A school generates a large amount of day-to-day data: attendance for every student every day, marks for every exam, fee receipts, staff salaries, timetables, syllabus progress, visitor entries and admission enquiries. In most schools this data lives in paper registers or in separate spreadsheets. Reports are therefore slow, error-prone and hard to audit, and information cannot be shared safely between the people who need it."),
  p("Commercial school-ERP products exist, but they are often expensive, built for large urban schools, and weak on the work that actually consumes teachers’ time – preparing question papers, planning chapters against the academic calendar, and entering marks. Recent progress in large language models makes it practical to automate part of this work, provided the AI is used carefully and every result is reviewed by a human."),
  p("SchoolOS AI is a multi-tenant web platform in which many schools share one deployment while each school’s data stays isolated. It combines conventional school management (attendance, marks, fees, salary, reception) with AI-assisted tools (question extraction from textbook photos, question-paper generation, voice and Hindi commands for the principal)."),
  h2("1.2 Objective"),
  bullet("To build one secure platform with a separate, role-specific workspace for Principal, Teacher, Parent, Accountant, Reception and Operations staff."),
  bullet("To reduce repeated data entry – a value entered once (a student, a chapter, an exam) should feed every module that needs it."),
  bullet("To use AI for drafting work (extracting questions from a photo, filling marks, suggesting column mappings) while keeping the teacher in control."),
  bullet("To design the back end around efficient, well-chosen data structures and algorithms, and to analyse them in terms of time and space complexity."),
  bullet("To make the system reliable under load: bounded concurrency to external APIs, rate limiting, caching and background job processing."),
  h2("1.3 Purpose & Scope"),
  p("The purpose of the project is to give small and mid-sized schools an affordable digital back-office that works on any browser. The scope of this submission covers the working web application (React front end, Node.js/Express back end, MongoDB database) and includes:"),
  bullet("Authentication and role-based access control with token rotation, per-user rate limiting and audit logs."),
  bullet("Academic modules: attendance, marks and report cards, timetable, academic plan / teacher planner."),
  bullet("Question Bank: chapter capture from photos, AI question extraction, paper and worksheet generation."),
  bullet("Administrative modules: fees, salary, expenses, procurement and inventory."),
  bullet("Reception modules: visitor management, enquiries, follow-ups, admission forms, recruitment tracking."),
  bullet("Communication: bulk WhatsApp/notification sending through a background job queue."),
  bullet("A bulk-import engine for students, fees and attendance from Excel files."),
  h2("1.4 Limitation"),
  bullet("The mobile app under apps/mobile is not part of this submission; the web application is the active product."),
  bullet("Online fee payment is not integrated; parents can only view fee status."),
  bullet("WhatsApp message delivery depends on Meta template approval and is stubbed in test mode."),
  bullet("The current scheduler and queue run inside a single Node.js process (see Chapter 10 for how this can be scaled)."),
);

// Chapter 2
body.push(h1("Chapter 2: Feasibility Study"),
  h2("2.1 Economic Feasibility"),
  p("The whole stack is built from open-source software (Node.js, React, MongoDB, Redis). Development needs only a laptop. Running costs are low: the MongoDB Atlas and Render free/entry tiers are suitable for development and small-school use, and object storage on Cloudflare R2 has a free monthly allowance. The only usage-based cost is the OpenAI API, which is controlled by a global concurrency limiter and by running AI only on explicit user action. Compared with the licence fees of commercial school ERPs, the platform is economically feasible for a small school."),
  h2("2.2 Technical Feasibility"),
  p("All technologies used are mature and well documented. TypeScript is used end-to-end, and a shared package (packages/types) keeps request and response types identical between server and web client. The project already runs in a deployed environment and has been exercised with k6 load tests, so the technical risk is low. The team’s existing skills in JavaScript, databases and algorithms are sufficient."),
  h2("2.3 Behavioral Feasibility"),
  p("Typical school users are teachers and administrators aged 40–60 who are not very comfortable with software. The interface was therefore designed with larger type, clear labels, simple one-task screens and Hindi/voice assistance. AI output is always shown as a draft that the user confirms. This human-in-the-loop design is expected to give good behavioral acceptance; feedback from school staff can be added here after the demo."),
);

// Chapter 3
body.push(h1("Chapter 3: Requirement & Analysis"),
  h2("3.1 Problem Definition"),
  p("To design and implement a secure, multi-tenant school management system that (a) replaces paper registers and spreadsheets with role-based digital workflows, (b) uses AI to remove repetitive teacher work without removing teacher control, and (c) stays responsive and correct when many users act at once. In algorithmic terms the system must select questions to satisfy marks and difficulty constraints, allocate chapters to a limited number of teaching days, bound concurrent calls to an external API, and cache and rate-limit requests efficiently."),
  h2("3.2 Planning & Scheduling (Flow Chart & Gantt Chart)"),
  p("The work was planned over 16 weeks in eight overlapping phases. Figure 3.1 shows the Gantt chart. Figure 3.2 shows the flow chart of one of the core algorithms, the greedy question selection used by the paper generator."),
  image("gantt.png", 600, 301), caption("Figure 3.1: Gantt chart"),
  image("flow_greedy.png", 380, 431), caption("Figure 3.2: Flow chart of greedy question selection"),
  h2("3.3 Software / Hardware Requirements"),
  h3("Software requirements"),
  table([3200, 5826], ["Item", "Requirement"], [
    ["Operating system", "Windows 10/11, Linux or macOS (development); any OS with a modern browser (users)"],
    ["Runtime", "Node.js 20 or later, npm workspaces (monorepo)"],
    ["Language", "TypeScript 5"],
    ["Database", "MongoDB (Atlas cloud or local), Redis (optional cache / locks)"],
    ["Front end", "React 18, Vite 5, Tailwind CSS, TanStack Query"],
    ["External services", "OpenAI API, WhatsApp Cloud API, Cloudflare R2 object storage"],
    ["Browser", "Chrome / Edge / Firefox (current versions)"],
  ]),
  gap(), h3("Hardware requirements"),
  table([3200, 5826], ["Item", "Requirement"], [
    ["Development machine", "Intel i5 / Ryzen 5 class CPU, 8 GB RAM (16 GB recommended), 20 GB free disk"],
    ["Server (deployment)", "1 vCPU, 512 MB – 1 GB RAM cloud instance is enough for a pilot school"],
    ["Client", "Any laptop, desktop or phone with a browser and internet connection"],
  ]),
  h2("3.4 SDLC Model"),
  p("An Iterative / Agile model was followed. Each module (for example Attendance, Question Bank, Reception) was built as a vertical slice – data model, service, API, screen – then tried out and refined in the next iteration. This suited the project because requirements became clearer only after teachers and office staff used early versions. The git history of the project (over 200 commits) records these iterations."),
  table([1800, 7226], ["Phase", "Activity in this project"], [
    ["Requirements", "Requirements gathered from school workflows; SRD written for the Reception module"],
    ["Design", "Role matrix, DFD, ER diagram, API and type definitions in packages/types"],
    ["Implementation", "Feature-by-feature modules under apps/server/src/features and apps/web/src/features"],
    ["Testing", "Unit tests, manual end-to-end checks, k6 performance and chaos tests"],
    ["Deployment", "Render (API), MongoDB Atlas, Cloudflare R2; automatic redeploy on push"],
    ["Maintenance", "Audit logs, error events, Ops Centre dashboard, feature flags"],
  ]),
);

// Chapter 4
body.push(h1("Chapter 4: Survey of Technology"),
  h2("4.1 Previous Work"),
  p("School management systems such as open-source student information systems and commercial ERPs cover attendance, fees and report cards but generally treat each module as an isolated form-and-table application. Recent research and products on AI in education focus on tutoring and automatic grading. Fewer systems address the teacher’s preparation workload (chapter planning, question-paper creation) or the practical engineering issues of calling a rate-limited AI service from a multi-user web application. This project builds on well-known ideas – RBAC, multi-tenancy, job queues, TTL caches, semaphores – and applies them in a school context."),
  h2("4.2 Technology Used (Front End, Back End, Database)"),
  table([2200, 3300, 3526], ["Layer", "Technology", "Why it was chosen"], [
    ["Front end", "React 18, TypeScript, Vite, Tailwind CSS, TanStack Query", "Component reuse, fast builds, server-state caching"],
    ["Back end", "Node.js, Express 4, TypeScript", "Non-blocking I/O suits many small API calls"],
    ["Validation", "Zod", "One schema validates and types each request"],
    ["Database", "MongoDB with Mongoose 8", "Flexible documents, per-school scoping by schoolId"],
    ["Cache / locks", "Redis (ioredis) with in-memory fallback", "Shared TTL cache, distributed locks, metrics"],
    ["Security", "JWT access + rotating refresh tokens, bcrypt, WebAuthn, express-rate-limit", "Stateless auth, brute-force protection"],
    ["AI", "OpenAI API (vision + text)", "Question extraction, paper gap-filling, column mapping"],
    ["Logging", "Winston, in-process ring buffer", "Structured logs, Ops Centre log viewer"],
    ["Storage", "Cloudflare R2, MongoDB GridFS", "Photos, ID proofs, question figures"],
  ]),
  h2("4.3 IDE, API, Various Tools"),
  bullet("IDE: Visual Studio Code, Claude Code (AI pair-programming assistant)."),
  bullet("APIs: OpenAI API, WhatsApp Cloud API, Cloudflare R2 (S3-compatible API)."),
  bullet("Tools: Git and GitHub, npm workspaces, Postman, MongoDB Compass, k6 (load testing), Render dashboard, n8n (workflow automation)."),
);

// Chapter 5
body.push(h1("Chapter 5: Preliminary Module Description"),
  p("The platform is a monorepo containing the web client, the API server and a shared types package. The server has about 68 feature modules and 100+ database models. The main modules are summarised below."),
  table([2300, 6726], ["Module", "Description"], [
    ["Authentication & RBAC", "Login with JWT access token and rotating refresh token; role and school checked on every request through an AuthContext; per-user and per-IP rate limiting; audit and security-event logging."],
    ["Principal Workspace", "Consolidated dashboard, approvals, school-wide timetable grid, reports, and a voice / Hindi AI assistant that navigates screens."],
    ["Teacher Workspace", "Attendance, marks entry (photo/voice assisted), timetable, academic plan and chapter-wise planner, behaviour notes."],
    ["Parent Workspace", "Read-only view of a child’s attendance, academics, fees and notices."],
    ["Question Bank", "Chapter capture from textbook photos, AI extraction with duplicate/chapter merge tools, paper and worksheet generator, mock-test engine with ranked leaderboard."],
    ["Accountant & Operations", "Salary, expenses, vendors, purchase requests to orders, inventory."],
    ["Reception", "Visitor passes, enquiries, follow-ups, admission-form tracking, CV collection, interviews, front-office reports, task automation."],
    ["Communication", "Bulk WhatsApp / notification send as persistent background jobs with progress tracking and crash-resume."],
    ["Import Engine", "Excel upload, header auto-detection, heuristic and AI column mapping, class-name normalisation, validation and duplicate handling."],
    ["Ops Centre", "Internal monitoring: logs, errors, metrics, feature flags, maintenance mode, school management."],
  ]),
);

// Chapter 5A - DSA
body.push(h1("Chapter 5A: Data Structures & Algorithms Used"),
  p("This chapter lists the data structures and algorithms that are actually used in the project source code. Every entry names the file where the concept is found, explains why it was chosen, and gives its time and space complexity. File paths are relative to apps/server/src."),
  h2("5A.1 Summary Table"),
  table([520, 2050, 3050, 1750, 1656], ["No.", "DSA concept", "Where used in the project", "Time", "Space"], [
    ["1", "Hash Map (Map / object)", "classNameKey, exam-block reservation, marks-per-chapter counters, grouping questions by marks, TTL cache store", "O(1) avg lookup", "O(n)"],
    ["2", "Hash Set (Set)", "Selected-question ids, allowed question types, holiday dates, class-name spelling variants", "O(1) avg", "O(n)"],
    ["3", "Queue (FIFO)", "Semaphore wait queue; bulk-send job items; AI jobs", "O(1) enqueue*", "O(w)"],
    ["4", "Counting Semaphore", "Global limit on concurrent OpenAI calls (lib/semaphore.ts)", "O(1) acquire", "O(w)"],
    ["5", "Bounded buffer / ring buffer", "Last 2000 logs for the Ops Centre (lib/log-buffer.ts)", "O(1) push*", "O(k) fixed"],
    ["6", "TTL cache (lazy expiry)", "Feature flags, maintenance mode, module restrictions (lib/redis-ttl-cache.ts)", "O(1)", "O(n)"],
    ["7", "Sorting with custom comparator", "Question candidate ordering, marks groups, leaderboard", "O(n log n)", "O(n)"],
    ["8", "Greedy algorithm", "Question selection (paper-generator.service.ts); chapter-to-day allocation (academic-plan.util.ts)", "O(n log n)", "O(n)"],
    ["9", "Sequential cursor / two-pointer scan", "fillChaptersIntoDays walks days and chapters with one cursor", "O(d + c)", "O(d)"],
    ["10", "Modulo (cyclic) indexing", "Topic titles cycle through a chapter’s topics", "O(1)", "O(1)"],
    ["11", "Linear search", "Student rank = findIndex in leaderboard; filters by level / text in log viewer", "O(n)", "O(1)"],
    ["12", "Fixed-window counter", "express-rate-limit keyed per user or IP (middlewares/rateLimiter.ts)", "O(1) per request", "O(u)"],
    ["13", "Exponential back-off with jitter", "OpenAI 429 retry loop (openai.provider.ts)", "O(attempts)", "O(1)"],
    ["14", "Worker pool (bounded parallelism)", "8 concurrent workers send bulk messages (bulk-processor.ts)", "O(m / 8)", "O(m)"],
    ["15", "Tree / hierarchy", "Subject → chapter → topic → sub-topic; school → class → section → student", "O(depth)", "O(n)"],
    ["16", "String normalisation + regex matching", "Column-header matching in HeuristicMapper; ISO-date detection in cache", "O(L)", "O(L)"],
  ], { size: 19 }),
  p("* The ring buffer and the semaphore queue use JavaScript arrays with push/shift. Array.shift() is O(n) in the worst case; Section 5A.4 explains how a true circular array or linked list would make it O(1).", { spacing: { before: 100, after: 120, line: 300 } }),

  h2("5A.2 Hash Map and Hash Set"),
  p("A hash map stores key–value pairs and finds a key in O(1) average time by hashing. The project uses JavaScript Map and Set wherever it needs “have I seen this?” or “group by this key” questions answered quickly instead of scanning an array."),
  bullet([bold("Question selection: "), t("a Set of already-selected question ids prevents the same question being chosen twice for one paper (O(1) check instead of O(n)). A second Set holds the allowed question types.")]),
  bullet([bold("Grouping: "), t("groupByMarks puts questions into a Map keyed by marks (2, 3, 5 …) so sections can be printed in order.")]),
  bullet([bold("Class-name matching: "), t("a lookup table maps Roman numerals to digits (I→1 … XII→12) and back. classNameKey() uses it so that “IX”, “ix” and “9” resolve to the same class; classNameVariants() builds a Set of every spelling so a database query can use $in.")]),
  bullet([bold("Exam reservation: "), t("reserveExamBlocks() keeps Maps of date string → exam so the planner can test in O(1) whether a day is a revision or assessment day.")]),
  h2("5A.3 Queue, Semaphore and Worker Pool"),
  p("A queue is first-in-first-out. The Semaphore class in lib/semaphore.ts is a counting semaphore: it lets at most N tasks run, and every extra task waits in a FIFO queue of callbacks. When a running task finishes, release() hands its slot directly to the oldest waiter. This protects the external OpenAI API (which has a shared rate limit) from being flooded when many teachers upload photos at once, without rejecting any request."),
  p("The bulk-send processor applies the same idea to messaging: all recipients are stored as job items, and a pool of 8 workers takes items one by one. Because items are persisted, a job can be resumed after a crash."),
  h2("5A.4 Ring Buffer (Bounded Buffer)"),
  p("lib/log-buffer.ts keeps the most recent 2000 log entries in memory for the Ops Centre log viewer. When the buffer is full the oldest entry is dropped, so memory never grows without limit. The current code does push() then shift(); shift() on a JavaScript array is O(n) in the worst case. A textbook ring buffer with a fixed array and a head index makes both insertion and eviction O(1). This is listed as a possible optimisation in Chapter 10."),
  h2("5A.5 TTL Cache with Lazy Expiry"),
  p("createTtlCache() in lib/redis-ttl-cache.ts is a time-to-live cache. Each entry stores its data and an expiry timestamp in a Map. On get(), if the timestamp has passed the entry is deleted and treated as a miss (lazy expiry – no background sweeper is needed). When Redis is configured the same API is served from Redis with PX expiry so that several server instances share one cache; if Redis fails the cache falls back to the local Map."),
  h2("5A.6 Sorting with a Custom Comparator"),
  p("The paper generator sorts candidate questions with a two-level comparator: first questions whose difficulty still has quota left, then questions that have been used least (shorter usageHistory). This spreads questions across papers and honours the teacher’s difficulty mix. Mock-test leaderboards are sorted by score descending and, for ties, by earlier submission time – a multi-key sort. JavaScript’s sort is a stable O(n log n) algorithm (TimSort), so equal elements keep their order."),
  h2("5A.7 Greedy Algorithms"),
  p("A greedy algorithm makes the locally best choice at each step and never revisits it."),
  bullet([bold("Question selection (selectQuestions): "), t("marks buckets are processed in ascending order; for each bucket the best candidates are taken immediately. It is fast and predictable. It is not guaranteed to find the globally optimal mix, which is why a second pass asks the AI to fill any shortage.")]),
  bullet([bold("Chapter scheduling (fillChaptersIntoDays): "), t("chapters, in stored order, are laid onto the remaining teaching days. Each chapter takes estimatedPeriods days; chapters without an estimate share the leftover days evenly (floor of leftover ÷ count, at least 1). If days run out, a warning is produced instead of silently truncating.")]),
  h3("Algorithm: greedy question selection"),
  ...code(`Input : pool P, marksBreakdown B (marks, count), difficultyMix D
Output: selected list S

sort B by marks ascending
S <- empty list ; chosen <- empty Set ; remaining <- copy of D
for each (marks, count) in B:
    C <- { q in P : q.marks = marks and q.id not in chosen and type allowed }
    sort C by (remaining[q.difficulty] > 0 first, then fewer usages first)
    for q in first 'count' items of C:
        add q to S ; add q.id to chosen
        if remaining[q.difficulty] > 0 : remaining[q.difficulty] -= 1
return S`),
  p("Complexity: if the pool has n questions and B has b buckets, filtering costs O(b·n) and sorting each bucket costs O(n log n), so the whole algorithm is O(b · n log n) time and O(n) space. Since b is small (usually under 6) it behaves like O(n log n)."),
  h2("5A.8 Sequential Scan with a Cursor and Modulo Indexing"),
  p("fillChaptersIntoDays keeps one integer cursor into the array of teaching days and advances it as chapters consume days; each day is visited once, so the loop is linear. Topic titles inside a chapter use topics[(i − 1) % topics.length], i.e. cyclic indexing, so a chapter with 3 topics and 5 days repeats topics instead of running out."),
  h3("Algorithm: chapter-to-day allocation"),
  ...code(`Input : teachDays[0..d-1], chapters[0..c-1]
total   <- sum of estimatedPeriods (unset counts as 0)
unest   <- number of chapters with no estimate
perUnes <- max(1, floor((d - total) / unest))     // if unest > 0
cursor  <- 0
for each chapter in order:
    span <- chapter.estimatedPeriods or perUnes
    left <- d - cursor
    if left <= 0 : warn("not scheduled") ; continue
    span <- min(span, left)                        // warn if reduced
    for i in 0 .. span-1:
        assign teachDays[cursor] to chapter (title depends on i)
        cursor <- cursor + 1
if cursor < d : warn("days left unassigned")`),
  p("Complexity: O(d + c) time (each day assigned at most once, each chapter handled once) and O(d) space for the output."),
  h2("5A.9 Rate Limiting (Fixed-Window Counter)"),
  p("express-rate-limit keeps a counter per key and resets it when the time window ends. The project chooses the key with a small function: if the request carries a valid access token the key is user:<userId>, otherwise it falls back to the client IP. This avoids the situation where all teachers behind one school Wi-Fi share a single bucket. The login route has a separate limiter keyed on the submitted email so that one account cannot be attacked from many IP addresses. Each check is an O(1) hash-map lookup and increment."),
  h2("5A.10 Exponential Back-off with Jitter"),
  p("When OpenAI answers HTTP 429 (rate limited), the provider waits and retries. The delay is retry-after if the server gave one; otherwise min(maxBackoff, base × 2^(attempt−1)) plus a random jitter of up to 500 ms. The jitter prevents many waiting jobs from retrying at exactly the same moment. The semaphore slot is released between attempts so a sleeping job does not block others."),
  h3("Algorithm: retry with exponential back-off"),
  ...code(`for attempt = 1 .. MAX_ATTEMPTS:
    try  : return call()
    catch: if not 429 or attempt = MAX_ATTEMPTS : throw
           wait <- retryAfter ?? min(MAX, BASE * 2^(attempt-1)) + random(0..500)
           sleep(wait)`),
  h2("5A.11 Trees and Hierarchies"),
  p("Curriculum data forms a tree: a school has classes, a class has subjects, a subject has chapters, a chapter has topics and sub-topics (the Content Intelligence module stores this topic/sub-topic tree). Organisational data forms another: school → class → section → student. Walking such a tree to build a view is O(n) in the number of nodes, and finding a node by following known ids costs O(depth)."),
  h2("5A.12 String Matching and Normalisation"),
  p("The import engine must match uploaded Excel headers (for example “Father Name”, “father_name”, “FATHER-NAME”) to internal fields. HeuristicMapper lower-cases the header and strips spaces, underscores, dots and apostrophes with a regular expression, then looks the result up in a hash map of known aliases. Normalisation is O(L) in the header length and the lookup is O(1). An optional OpenAI-based mapper is used only when the user explicitly presses “AI Auto Map”."),
  h2("5A.13 Complexity Comparison: Why These Choices"),
  table([2700, 3500, 2826], ["Task", "Naive approach", "Approach used"], [
    ["Is question already chosen?", "Scan array of chosen questions: O(n)", "Set lookup: O(1)"],
    ["Limit concurrent AI calls", "Reject extra requests, or fire all at once and get 429", "Semaphore + FIFO queue: all served, none rejected"],
    ["Keep latest logs", "Unbounded array: memory grows forever", "Bounded buffer of 2000 entries"],
    ["Read feature flags on each request", "Query MongoDB every time: O(1) network round trip per request", "TTL cache: memory / Redis hit"],
    ["Rank a student", "Re-sort all attempts for every student", "Sort once in the database, findIndex on the list"],
    ["Retry after 429", "Retry immediately in a loop", "Exponential back-off + jitter"],
  ]),
);

// Chapter 6
body.push(h1("Chapter 6: System Design"),
  h2("6.1 DFD (0-Level, 1-Level)"),
  p("Figure 6.1 shows the context diagram: all users interact only with the platform, which in turn talks to external services. Figure 6.2 breaks the platform into six main processes and two data stores. A level-2 DFD can be drawn for any one process (for example 3.0 Question Bank) on request."),
  image("dfd0.png", 600, 386), caption("Figure 6.1: Level-0 DFD (context diagram)"),
  image("dfd1.png", 600, 400), caption("Figure 6.2: Level-1 DFD"),
  h2("6.2 ER Diagram"),
  p("Figure 6.3 shows the core entities and their relationships. Every business entity carries a schoolId, which is the basis of multi-tenant isolation: a repository query always includes the caller’s schoolId."),
  image("er.png", 520, 450), caption("Figure 6.3: ER diagram (core entities)"),
  h2("6.3 Data Structure (Tables of Database)"),
  p("MongoDB stores documents in collections. The most important collections and key fields are shown below (_id is the primary key in each)."),
  table([2100, 4326, 2600], ["Collection", "Key fields", "Relations / indexes"], [
    ["users", "role, email, passwordHash, schoolId, refresh-token family", "Unique email; schoolId"],
    ["schools", "name, settings, academic year", "Parent of all tenant data"],
    ["students", "name, class, section, parentId, admission no.", "Index (schoolId, class, section)"],
    ["teachers", "name, employeeId, email, subjects[]", "Linked to Employee by employeeId"],
    ["attendance", "date, studentId, status, markedBy", "Unique (schoolId, studentId, date)"],
    ["marks / exams", "examId, studentId, subject, marks", "(examId, studentId)"],
    ["feeRecords", "studentId, head, amount, paid, receiptNo", "Counter collection for receipt numbers"],
    ["syllabusChapters", "class, subject, chapterName, topics[], estimatedPeriods", "Parent of questions"],
    ["questions", "chapterId, marks, difficulty, type, usageHistory[]", "Index (schoolId, chapterId, marks)"],
    ["academicPlans", "class, subject, days[] (date, chapter, topic)", "Built by the greedy scheduler"],
    ["bulkSendJobs / items", "recipients, status, counters, progress", "Resumed after crash"],
    ["auditLogs / errorEvents", "actor, action, time, severity", "Time-ordered"],
  ], { size: 20 }),
);

// Chapter 7
body.push(h1("Chapter 7: Detailed Design"),
  h2("7.1 Input / Output Screenshot of Project"),
  p("Insert one screenshot per screen below before submission (run the application and capture the browser window). The figure numbers are already reserved."),
  placeholder("Figure 7.1: Login screen"),
  gap(), placeholder("Figure 7.2: Principal dashboard"),
  gap(), placeholder("Figure 7.3: Teacher – attendance entry"),
  gap(), placeholder("Figure 7.4: Question Bank – chapter capture and paper generator"),
  gap(), placeholder("Figure 7.5: Academic plan – week / month view"),
  gap(), placeholder("Figure 7.6: Ops Centre – logs viewer (ring buffer output)"),
  h2("7.2 Validation Checks"),
  bullet("Request validation: every API body, query and parameter is parsed with a Zod schema; invalid input returns a 400 error before reaching business logic."),
  bullet("Authentication: access token verified on every request; refresh tokens rotate, and reuse is detected."),
  bullet("Authorisation: role checks and schoolId scoping prevent one school or role from reading another’s data."),
  bullet("Rate limiting: general API limit per user/IP, a stricter login limit per IP, and a per-account login limit."),
  bullet("Business rules: teachers cannot edit past attendance; same-day edit cutoff is set by the principal; duplicate attendance rows and duplicate fee payments are blocked by unique indexes."),
  bullet("Import validation: file type and size, header detection, row-level error report, class-name normalisation."),
  bullet("AI output validation: extracted questions are checked for schema, chapter and marks before saving; users review before saving."),
  h2("7.3 Program Code"),
  p("Selected code from the project that implements the DSA concepts of Chapter 5A is given below."),
  h3("(a) Counting semaphore with FIFO queue – lib/semaphore.ts"),
  ...code(`export class Semaphore {
  private available: number;
  private readonly waiters: (() => void)[] = [];
  constructor(max: number) { this.available = max; }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try { return await fn(); }
    finally { this.release(); }
  }
  private acquire(): Promise<void> {
    if (this.available > 0) { this.available--; return Promise.resolve(); }
    return new Promise((resolve) => this.waiters.push(resolve));   // enqueue
  }
  private release(): void {
    const next = this.waiters.shift();                              // dequeue (FIFO)
    if (next) next(); else this.available++;
  }
}`),
  gap(), h3("(b) Greedy selection with Set and custom sort – question-bank/paper-generator.service.ts"),
  ...code(`function selectQuestions(pool: IQuestion[], config: PaperGenerationConfig): IQuestion[] {
  const remaining = { ...config.difficultyMix };
  const selectedIds = new Set<string>();
  const selected: IQuestion[] = [];
  const typeFilter = new Set(config.questionTypes);
  const sortedBreakdown = [...config.marksBreakdown].sort((a, b) => a.marks - b.marks);

  for (const entry of sortedBreakdown) {
    const candidates = pool.filter((q) => q.marks === entry.marks
      && !selectedIds.has(String(q._id))
      && (typeFilter.size === 0 || typeFilter.has(q.questionType)));

    candidates.sort((a, b) => {
      const aP = remaining[a.difficulty] > 0 ? 0 : 1;
      const bP = remaining[b.difficulty] > 0 ? 0 : 1;
      if (aP !== bP) return aP - bP;
      return a.usageHistory.length - b.usageHistory.length;
    });
    for (const q of candidates.slice(0, entry.count)) {
      selectedIds.add(String(q._id)); selected.push(q);
      if (remaining[q.difficulty] > 0) remaining[q.difficulty] -= 1;
    }
  }
  return selected;
}`),
  gap(), h3("(c) Bounded ring buffer – lib/log-buffer.ts"),
  ...code(`const MAX_ENTRIES = 2000;
const buffer: BufferedLogEntry[] = [];

export function pushLog(entry: Omit<BufferedLogEntry, 'id'>): void {
  buffer.push({ ...entry, id: String(++seq) });
  if (buffer.length > MAX_ENTRIES) buffer.shift();   // evict oldest
}`),
  gap(), h3("(d) Hash-map normalisation – lib/class-name.ts"),
  ...code(`const ROMAN_TO_DIGIT: Record<string, string> = {
  I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6',
  VII: '7', VIII: '8', IX: '9', X: '10', XI: '11', XII: '12',
};
export function classNameKey(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  return ROMAN_TO_DIGIT[trimmed] ?? trimmed;          // O(1) lookup
}`),
  gap(), h3("(e) Exponential back-off – ai/providers/llm/openai.provider.ts"),
  ...code(`for (let attempt = 1; attempt <= RATE_LIMIT_MAX_ATTEMPTS; attempt++) {
  try { return await aiConcurrency.run(fn); }
  catch (err) {
    if (!is429(err) || attempt === RATE_LIMIT_MAX_ATTEMPTS) throw err;
    const backoff = retryAfterMs(err)
      ?? Math.min(MAX_BACKOFF, BASE_BACKOFF * 2 ** (attempt - 1)) + Math.random() * 500;
    await sleep(backoff);
  }
}`),
);

// Chapter 8
body.push(h1("Chapter 8: Testing Techniques"),
  p("Several levels of testing were used."),
  bullet([bold("Unit testing: "), t("pure functions such as classNameKey, fillChaptersIntoDays and selectQuestions can be tested with fixed inputs, because they do not touch the database. The repository also contains automated tests for the question-extraction service.")]),
  bullet([bold("Integration / manual end-to-end testing: "), t("each module was exercised in the browser with seeded demo data (a demo workspace gives safe teacher and principal logins that are separate from real school data).")]),
  bullet([bold("Performance and chaos testing: "), t("a k6 framework simulates teachers, receptionists, accountants and principals working at the same time. It checks correctness (no duplicate attendance rows, no duplicate payments, no race conditions) as well as latency.")]),
  bullet([bold("Security testing: "), t("an authorisation / IDOR review found and fixed six access-control gaps; rate limits and token rotation were verified.")]),
  h2("8.1 Sample Test Cases"),
  table([700, 3000, 3000, 2326], ["ID", "Test", "Expected result", "Status"], [
    ["T1", "classNameKey('ix'), classNameKey(' 9 ')", "Both return '9' / '9' – same class", "____"],
    ["T2", "Semaphore(2) with 5 tasks started together", "Only 2 run at once; others wait and run in arrival order", "____"],
    ["T3", "Generate paper: 3 buckets, difficulty mix 40/40/20", "No duplicate question ids; quotas respected where pool allows", "____"],
    ["T4", "Chapters need 30 periods, only 25 days exist", "25 days filled; warning for the chapter that did not fit", "____"],
    ["T5", "Push 2005 log lines", "Buffer holds the latest 2000; oldest 5 removed", "____"],
    ["T6", "11 login attempts in 15 minutes from one IP", "11th returns 429 RATE_LIMIT_EXCEEDED", "____"],
    ["T7", "Two parallel requests mark the same attendance", "One row only, no 500 error", "____"],
    ["T8", "OpenAI returns 429", "Retry with growing delay, then success or clear error", "____"],
  ], { size: 20 }),
  p("Note: fill in the Status column (Pass / Fail) with the results of your own run before submission.", { spacing: { before: 100 } }),
  h2("8.2 Load-Test Findings"),
  p("The k6 certification report shows that under a realistic mixed workload the general request latency stays within target (average about 207 ms, 95th percentile about 514 ms), with zero server errors, zero duplicate writes and zero race conditions in the tested range. It also found one real weakness, slow login under concurrency caused by bcrypt hashing on one Node process; the cost factor was reduced, which cut login p95 at 100 concurrent teachers from 9.14 s to 914 ms. A bulk attendance save was converted to a single bulkWrite, cutting its p95 from 4.64 s to 995 ms. This is a good example of an algorithmic improvement (many writes → one batched write) measured on real hardware."),
);

// Chapter 9
body.push(h1("Chapter 9: Implementation & Maintenance"),
  h2("9.1 Implementation"),
  bullet("Monorepo with npm workspaces: apps/server (API), apps/web (React client), apps/mobile (not active), packages/types (shared TypeScript types)."),
  bullet("Layering on the server: routes → controllers → services → repositories → Mongoose models. Business logic and algorithms live in services and utility files, which keeps them testable."),
  bullet("Deployment: API on Render, database on MongoDB Atlas, files on Cloudflare R2, optional Redis. Code pushed to the main branch is built and deployed automatically."),
  bullet("Configuration through environment variables, validated at start-up."),
  h2("9.2 Maintenance"),
  bullet("Corrective: error events and a root-cause classifier record failures; the Ops Centre shows them with the in-memory log buffer."),
  bullet("Adaptive: feature flags, module restrictions and maintenance mode (cached by the TTL cache) let new features be rolled out or switched off per school without redeploying."),
  bullet("Perfective: performance tests are repeatable with the k6 framework; findings are tracked in a certification document."),
  bullet("Preventive: audit logs, security events and automatic stuck-job recovery for bulk sends."),
);

// Chapter 10
body.push(h1("Chapter 10: Limitations, Future Scope & Enhancements"),
  h2("10.1 Limitations"),
  bullet("Schedulers and the bulk-send worker pool run inside one Node.js process; a restart pauses them until recovery logic resumes them."),
  bullet("Some searches use regular-expression scans, which are O(n) over a collection and become slow for very large schools."),
  bullet("The question selector is greedy and may not find the best possible combination when the pool is tight."),
  bullet("No online payment gateway; WhatsApp sending depends on external approvals."),
  h2("10.2 Future Scope & Enhancements"),
  bullet("Replace array.shift() in the log buffer and semaphore queue with a true circular buffer or linked-list queue for guaranteed O(1)."),
  bullet("Replace regex scans with a text index or a trie / inverted index for fast search and autocomplete."),
  bullet("Use dynamic programming (bounded knapsack) or integer programming for question-paper generation to meet marks and difficulty targets exactly."),
  bullet("Model the timetable as a graph-colouring / constraint-satisfaction problem to detect clashes and generate a timetable automatically."),
  bullet("Use a priority queue (min-heap) for the task scheduler so that the earliest-due follow-up or reminder is always at the top."),
  bullet("Add machine-learning models (for example attendance-risk and result-prediction) and use a proper job queue (BullMQ) with horizontal scaling."),
  bullet("Integrate a payment gateway and a native mobile app."),
);

// Chapter 11
body.push(h1("Chapter 11: References & Bibliography"),
  h2("11.1 References"),
  ...[
    "T. H. Cormen, C. E. Leiserson, R. L. Rivest and C. Stein, Introduction to Algorithms, 4th ed., MIT Press, 2022.",
    "M. A. Weiss, Data Structures and Algorithm Analysis in C++/Java, Pearson.",
    "A. Silberschatz, P. B. Galvin and G. Gagne, Operating System Concepts (semaphores and synchronisation), Wiley.",
    "MongoDB Documentation – https://www.mongodb.com/docs/",
    "Node.js Documentation – https://nodejs.org/en/docs",
    "Express.js Documentation – https://expressjs.com/",
    "React Documentation – https://react.dev/",
    "OpenAI API Documentation – https://platform.openai.com/docs",
    "Redis Documentation – https://redis.io/docs/",
    "Grafana k6 Documentation – https://k6.io/docs/",
    "ECMAScript Language Specification (Map, Set, Array.prototype.sort) – https://tc39.es/ecma262/",
  ].map((r, i) => p(`[${i + 1}]  ${r}`, { spacing: { after: 80, line: 300 } })),
  h2("11.2 Bibliography"),
  bullet("S. Sommerville, Software Engineering, Pearson."),
  bullet("R. S. Pressman, Software Engineering: A Practitioner’s Approach, McGraw-Hill."),
  bullet("Ian Goodfellow et al., Deep Learning, MIT Press (background for the AI&ML component)."),
);

// Appendix
body.push(h1("Appendix"),
  h2("Appendix A: Big-O Cheat Sheet for the Structures Used"),
  table([2700, 1500, 1500, 1500, 1826], ["Structure", "Access", "Search", "Insert", "Delete"], [
    ["Array", "O(1)", "O(n)", "O(1) end / O(n) middle", "O(n)"],
    ["Hash Map / Set", "–", "O(1) avg", "O(1) avg", "O(1) avg"],
    ["Queue (linked list)", "–", "O(n)", "O(1)", "O(1)"],
    ["Ring buffer", "O(1)", "O(n)", "O(1)", "O(1)"],
    ["Balanced tree / sort", "–", "O(log n)", "O(log n)", "O(log n)"],
  ]),
  gap(),
  h2("Appendix B: Where to Find the DSA in the Source"),
  table([4200, 4826], ["File (apps/server/src/…)", "Concept"], [
    ["lib/semaphore.ts", "Counting semaphore, FIFO wait queue"],
    ["lib/log-buffer.ts", "Bounded / ring buffer, linear filter search"],
    ["lib/redis-ttl-cache.ts", "TTL cache, hash map, lazy expiry"],
    ["lib/class-name.ts", "Hash-map lookup, Set de-duplication"],
    ["features/question-bank/paper-generator.service.ts", "Greedy selection, Set, Map grouping, custom sort"],
    ["features/academic-plan/academic-plan.util.ts", "Cursor scan, modulo indexing, Map of exam dates"],
    ["features/mock-tests/test-attempt.repository.ts", "Multi-key sort for leaderboard"],
    ["features/ai/providers/llm/openai.provider.ts", "Semaphore use, exponential back-off with jitter"],
    ["features/communication/queue/bulk-processor.ts", "Worker pool, persistent queue"],
    ["middlewares/rateLimiter.ts", "Fixed-window counter keyed by user / IP"],
    ["features/import/ai-mapper/ai-mapper.interface.ts", "String normalisation, alias hash map"],
  ]),
);

// ---------- document ----------
const doc = new Document({
  creator: "Ashutosh Singh",
  title: "SchoolOS AI – Synopsis / Mini Project Report",
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 34, bold: true, color: "1F3A6E" },
        paragraph: { spacing: { before: 240, after: 240 }, keepNext: true, outlineLevel: 0, alignment: AlignmentType.CENTER } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 28, bold: true, color: "000000" },
        paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 25, bold: true, italics: true, color: "333333" },
        paragraph: { spacing: { before: 160, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [{ reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
      t("SchoolOS AI – B.Tech CSE (AI&ML), RRIMT Lucknow          Page ", { size: 18 }),
      new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18 })] })] }) },
    children: [...front, ...toc, ...body],
  }],
});

Packer.toBuffer(doc).then((buf) => {
  const out = path.join(__dirname, "SchoolOS_AI_Synopsis_Report.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out, buf.length);
});
