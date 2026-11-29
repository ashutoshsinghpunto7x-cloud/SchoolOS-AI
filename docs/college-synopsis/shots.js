const puppeteer = require("puppeteer-core");
const path = require("path");
const fs = require("fs");
const OUT = path.join(__dirname, "img", "shots");
fs.mkdirSync(OUT, { recursive: true });
const BASE = "http://localhost:5183";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(page, user) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle2" });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
  await page.goto(BASE + "/login", { waitUntil: "networkidle2" });
  await page.type('input[type="text"], input[name="identifier"], input[type="email"]', user, { delay: 10 });
  await page.type('input[type="password"]', "Demo@123", { delay: 10 });
  await Promise.all([page.keyboard.press("Enter"), sleep(6000)]);
  console.log(user, "->", page.url());
}
async function shot(page, name, route) {
  if (route) await page.goto(BASE + route, { waitUntil: "networkidle2" });
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, name + ".png") });
  console.log("shot", name, page.url());
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: "new", defaultViewport: { width: 1366, height: 800 },
  });
  const page = await browser.newPage();
  await page.goto(BASE + "/login", { waitUntil: "networkidle2" });
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, "01_login.png") });

  await login(page, "demoprincipal@demo.schoolos.ai");
  await shot(page, "02_principal");

  await login(page, "demoteacher1@demo.schoolos.ai");
  await shot(page, "03a_teacher_dashboard");
  await shot(page, "03_attendance", "/teacher/attendance/6/A");
  await shot(page, "04_question_bank", "/teacher/question-bank");
  await shot(page, "05_academic_plan", "/teacher/academic-plan");

  await login(page, "demoreception@demo.schoolos.ai");
  await shot(page, "06_reception");

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
