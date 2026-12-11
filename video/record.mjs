// Uses the chat like a visitor and photographs it into a folder.
// If an answer is not the one in script.json, it stops: nothing wrong gets into the video.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

export const CHAT = "http://localhost:8111", SITE = "http://localhost:8112";
const here = new URL("./", import.meta.url);
const VIEW = { width: 1027, height: 530 }; // the website, as it is seen inside the window of the video

export async function record(folder, mode, password) {
  const script = JSON.parse(readFileSync(new URL("script.json", here)));
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const file = (name) => new URL(name, folder).pathname;
  const replies = [];

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1.8 });
    const shot = (name) => page.screenshot({ path: file(`${name}.jpg`), type: "jpeg", quality: 93, caret: "hide" });
    // Puts every animation of the chat at one moment, to photograph it step by step.
    const freeze = (ms) => page.evaluate((ms) => {
      for (const a of document.getElementById("docs-chatbot").shadowRoot.getAnimations()) { a.pause(); a.currentTime = ms; }
    }, ms);
    const middle = async (locator) => {
      const b = await locator.boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };

    // The answer is held until the chat has been photographed while it is looking.
    let letGo;
    await page.route("**/api/ask", async (route) => {
      const held = new Promise((r) => (letGo = r));
      const response = await route.fetch({ timeout: 90_000 });
      await held;
      await route.fulfill({ response });
    });

    async function ask(q, name) {
      for (let i = 1; i <= q.ask.length; i++) {
        await page.keyboard.type(q.ask[i - 1]);
        await shot(`${name}-type-${i}`);
      }
      const answered = page.waitForResponse("**/api/ask", { timeout: 100_000 });
      await page.keyboard.press("Enter");
      await page.locator(".dots").waitFor();
      for (let i = 0; i < 11; i++) {
        await freeze(1100 + i * 100);
        await shot(`${name}-wait-${i}`);
      }
      letGo();
      const reply = await (await answered).json();
      check(q, reply);
      replies.push({ question: q.ask, ...reply });
      await page.locator(".dots").waitFor({ state: "detached" });
      await freeze(5000);
      await shot(`${name}-answer`);
      // If the answer is long, its end too.
      await page.locator(".log").evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await shot(`${name}-end`);
    }

    await page.goto(SITE);
    await page.locator(".open").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await freeze(5000);
    await shot("site-0");
    const end = await page.evaluate(() => document.querySelector(".cards").getBoundingClientRect().top - 190);
    for (let i = 1; i <= 40; i++) { // looking around the website
      const x = i / 40;
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), end * x * x * (3 - 2 * x));
      await shot(`site-${i}`);
    }
    const places = { bubble: await middle(page.locator(".open")) };
    await page.locator(".open").click();
    for (let i = 0; i <= 8; i++) {
      await freeze(i * 35);
      await shot(`open-${i}`);
    }
    await freeze(5000);
    places.input = await middle(page.locator("input"));
    places.send = await middle(page.locator("form button"));
    await page.mouse.move(5, 300);
    for (const [i, q] of script[mode].entries()) {
      await ask(q, `q${i}`);
      // Pictures of just the chat, bigger, to use outside the video.
      await big(browser, page, file(`chat-${i}.png`), i ? null : file("wide.png"));
    }

    // More visitors, so that the owner's list has something in it.
    for (const question of script.unanswered) {
      const response = await fetch(`${CHAT}/api/ask`, {
        method: "POST", headers: { Origin: SITE, "Content-Type": "application/json" }, body: JSON.stringify({ question }),
      });
      check({ ask: question, unknown: true }, await response.json());
    }
    const owner = await browser.newPage({
      viewport: VIEW, deviceScaleFactor: 1.8, httpCredentials: { username: "owner", password },
    });
    await owner.goto(`${CHAT}/owner`);
    await owner.screenshot({ path: file("owner.jpg"), type: "jpeg", quality: 93 });

    // A phone, with the same conversation.
    const state = await page.evaluate(() => sessionStorage.getItem("docs-chatbot"));
    const phone = await browser.newPage({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await phone.goto(SITE);
    await phone.locator(".open").waitFor();
    await phone.waitForTimeout(700);
    await phone.screenshot({ path: file("phone-site.png") });
    await phone.evaluate((s) => sessionStorage.setItem("docs-chatbot", JSON.stringify(JSON.parse(s).slice(0, 2))), state);
    await phone.reload();
    await phone.locator(".open").tap();
    await phone.waitForTimeout(700);
    await phone.screenshot({ path: file("phone-chat.png") });

    // The real document, where the first answer comes from.
    const source = replies[0].sources[0];
    execFileSync("pdftoppm", ["-png", "-r", "220", "-f", String(source.page), "-l", String(source.page), "-singlefile",
      new URL(`../documents/${source.document}`, here).pathname, file("document")], { stdio: "ignore" });

    writeFileSync(file("shots.json"), JSON.stringify({ mode, places, script: script[mode], replies }, null, 1));
    return replies;
  } finally {
    await browser.close();
  }
}

// Just the chat, with the last question and its answer. And if asked, the whole website too.
async function big(browser, page, path, wide) {
  const state = await page.evaluate(() => sessionStorage.getItem("docs-chatbot"));
  const other = await browser.newPage({ viewport: { width: 800, height: 620 }, deviceScaleFactor: 2.5 });
  await other.goto(SITE);
  await other.evaluate((s) => sessionStorage.setItem("docs-chatbot", JSON.stringify(JSON.parse(s).slice(-2))), state);
  await other.reload();
  await other.locator(".open").click();
  await other.locator("input").blur();
  await other.addStyleTag({ content: "@media all { .bare > *:not(#docs-chatbot) { visibility: hidden } .bare, html:has(.bare) { background: transparent !important } }" });
  await other.evaluate(() => document.body.classList.add("bare"));
  await other.waitForTimeout(600);
  await other.locator(".panel").screenshot({ path, omitBackground: true });
  if (wide) {
    await other.evaluate(() => document.body.classList.remove("bare"));
    await other.setViewportSize({ width: 1120, height: 640 });
    await other.waitForTimeout(300);
    await other.screenshot({ path: wide });
  }
  await other.close();
}

function check(q, reply) {
  const all = JSON.stringify(reply).toLowerCase();
  const problems = [];
  if (q.unknown) {
    if (reply.kind !== "unknown") problems.push(`it should say "I don't know"`);
  } else {
    if (reply.kind !== "answer") problems.push("it should have an answer");
    else if (reply.sources[0].document !== q.document) problems.push(`the source should be ${q.document}`);
    for (const words of q.says) if (!all.includes(words.toLowerCase())) problems.push(`"${words}" should be in it`);
    if (reply.text.length > 330) problems.push("it's too long to read in the video");
  }
  if (problems.length) {
    throw new Error(`STOPPED: unexpected answer, so nothing has been changed.\n  Question: ${q.ask}\n  Problem:  ${problems.join("; ")}\n  Answer:   ${JSON.stringify(reply)}`);
  }
}
