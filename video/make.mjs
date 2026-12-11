// Makes the whole video again, from zero, with one command:
//
//   pnpm make ai     with the AI: the key in ../.env or, without one, the sign-in of `ant auth login`
//   pnpm make demo   without AI
//
// It starts its own copy of the chat, checks the mode, records, renders and stops the copy.
// demo.mp4 and shots/ only change if everything went well.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { record, CHAT, SITE } from "./record.mjs";
import { render } from "./render.mjs";

const mode = process.argv[2];
if (!["ai", "demo"].includes(mode)) stop("Say which one: pnpm make ai  or  pnpm make demo");
const here = new URL("./", import.meta.url);
const password = randomBytes(12).toString("hex");

function stop(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}
function docker(...args) {
  const files = ["-f", "../compose.yaml", "-f", "compose.yaml"];
  const result = spawnSync("docker", ["compose", "-p", "docs-chatbot-video", "--project-directory", "..", ...files, ...args], {
    cwd: here, env: { ...process.env, VIDEO_PASSWORD: password }, encoding: "utf8",
  });
  if (result.status) throw new Error(result.stderr);
}

// With the sign-in there is no Docker: it stays on this computer, outside any container.
const env = new URL("../.env", import.meta.url);
const signIn = mode === "ai" && !(existsSync(env) && /^AI_API_KEY=\S/m.test(readFileSync(env, "utf8")));
const running = [];
let folder;
async function start() {
  if (!signIn) return docker("up", "--build", "-d", "--wait");
  const cwd = new URL("../", import.meta.url).pathname, python = `${cwd}.venv/bin/python`;
  if (spawnSync("uv", ["sync", "--frozen", "--quiet"], { cwd, stdio: "inherit" }).status) throw new Error("uv could not prepare the program");
  folder = mkdtempSync(`${tmpdir()}/docs-chatbot-`);
  const run = (args, more) => running.push(spawn(python, args, { cwd, env: { ...process.env, ...more }, stdio: ["ignore", "ignore", "inherit"] }));
  run(["-m", "chatbot"], { PORT: "8111", AI_API_KEY: "", AI_SIGN_IN: "yes", DATABASE: `${folder}/chat.db`, OWNER_PASSWORD: password });
  run(["-m", "http.server", "8112", "--bind", "127.0.0.1", "--directory", "website"]);
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${CHAT}/health`).catch(() => null) && await fetch(SITE).catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("The chat did not start");
}
function finish() {
  if (!signIn) return docker("down", "-v");
  for (const p of running) p.kill();
  if (folder) rmSync(folder, { recursive: true, force: true });
}

if (await fetch(`${CHAT}/health`).catch(() => null)) stop("Stop the chat that is running first: docker compose down");

const fresh = new URL("shots.new/", here), old = new URL("shots/", here);
let problem;
try {
  console.log("Starting the chat...");
  await start();
  const { demo } = await (await fetch(`${CHAT}/api/settings`)).json();
  if (mode === "ai" && demo) throw new Error("STOPPED: the AI is off. Put a key in .env (./set-key.sh) or run: ant auth login");
  if (mode === "demo" && !demo) throw new Error("STOPPED: the AI is on, because there is a key in .env. Use: pnpm make ai");

  console.log("Recording...");
  const replies = await record(fresh, mode, password);
  console.log("\nThese are the answers in the video. Read them:\n");
  for (const r of replies) console.log(`  ${r.question}\n    ${r.text.replaceAll("\n", " ")}\n    ${r.sources.map((s) => `[${s.document}] ${s.quote}`).join("\n    ")}\n`);
} catch (e) {
  problem = e.message;
} finally {
  finish();
}
if (problem) {
  rmSync(fresh, { recursive: true, force: true });
  stop(problem);
}

console.log("Rendering the video (a few minutes)...");
const film = new URL("new.mp4", here);
await render(fresh, film);
rmSync(old, { recursive: true, force: true });
renameSync(fresh, old);
renameSync(film, new URL("demo.mp4", here));
console.log("Done: video/demo.mp4");
