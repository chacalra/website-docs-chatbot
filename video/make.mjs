// Makes the whole video again, from zero, with one command:
//
//   pnpm make ai     with the AI: needs a key in ../.env
//   pnpm make demo   without AI
//
// It starts its own copy of the chat, checks the mode, records, renders and stops the copy.
// demo.mp4 and shots/ only change if everything went well.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { renameSync, rmSync } from "node:fs";
import { record, CHAT } from "./record.mjs";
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

if (await fetch(`${CHAT}/health`).catch(() => null)) stop("Stop the chat that is running first: docker compose down");

const fresh = new URL("shots.new/", here), old = new URL("shots/", here);
let problem;
try {
  console.log("Starting the chat...");
  docker("up", "--build", "-d", "--wait");
  const { demo } = await (await fetch(`${CHAT}/api/settings`)).json();
  if (mode === "ai" && demo) throw new Error("STOPPED: the AI is off. Put a key in .env first: ./set-key.sh");
  if (mode === "demo" && !demo) throw new Error("STOPPED: the AI is on, because there is a key in .env. Use: pnpm make ai");

  console.log("Recording...");
  const replies = await record(fresh, mode, password);
  console.log("\nThese are the answers in the video. Read them:\n");
  for (const r of replies) console.log(`  ${r.question}\n    ${r.text.replaceAll("\n", " ")}\n    ${r.sources.map((s) => `[${s.document}] ${s.quote}`).join("\n    ")}\n`);
} catch (e) {
  problem = e.message;
} finally {
  docker("down", "-v");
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
