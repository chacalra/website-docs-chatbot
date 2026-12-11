// Uses the running demo like a visitor and photographs it into shots/.
// 1. Write OWNER_PASSWORD in .env and start the demo: docker compose up --build -d
// 2. OWNER_PASSWORD=the-same pnpm record
// 3. pnpm video
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright-core";

const CHAT = "http://localhost:8111", SITE = "http://localhost:8112";
const here = new URL("./", import.meta.url);
const shots = new URL("shots/", here);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 570, height: 545 }, deviceScaleFactor: 1.68 });
const page = await context.newPage();
const shot = (name) => page.screenshot({ path: new URL(`${name}.png`, shots).pathname, caret: "hide" });

// The answer comes in a moment: wait a little, to photograph the chat while it is looking.
await page.route("**/api/ask", async (route) => {
  await new Promise((r) => setTimeout(r, 600));
  await route.continue();
});

async function ask(name, question) {
  for (let i = 1; i <= question.length; i++) {
    await page.keyboard.type(question[i - 1]);
    await shot(`${name}-type-${i}`);
  }
  await page.keyboard.press("Enter");
  await page.getByText("Looking it up…").waitFor();
  await shot(`${name}-wait`);
  await page.getByText("Looking it up…").waitFor({ state: "detached" });
  await page.waitForTimeout(200);
  await shot(`${name}-answer`);
}

await page.goto(SITE);
await page.locator(".open").waitFor();
await shot("site");
await page.locator(".open").click();
await page.mouse.move(5, 5);
await page.waitForTimeout(200);
await shot("open");
await ask("cancel", "Can I cancel a class?");
await ask("canada", "Do you deliver to Canada?");
await ask("pay", "Can I pay in instalments?");

// More visitors, so that the owner's list has something in it.
for (const question of ["Can I pay in instalments?", "Do you sell clay by the bag?", "Can I pay in instalments?", "Do you sell clay by the bag?", "Is there a waiting list?"]) {
  const response = await fetch(`${CHAT}/api/ask`, {
    method: "POST", headers: { Origin: SITE, "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  });
  if ((await response.json()).kind !== "unknown") throw new Error(`The chat has an answer for: ${question}`);
}
const owner = await browser.newPage({
  viewport: { width: 570, height: 545 }, deviceScaleFactor: 1.68,
  httpCredentials: { username: "owner", password: process.env.OWNER_PASSWORD },
});
await owner.goto(`${CHAT}/owner`);
await owner.screenshot({ path: new URL("owner.png", shots).pathname });
await browser.close();

// The real document, where the first answer comes from.
execFileSync("pdftoppm", ["-png", "-r", "150", "-f", "2", "-l", "2", "-singlefile",
  new URL("../documents/class-guide.pdf", here).pathname, new URL("document", shots).pathname]);
