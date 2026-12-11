// Renders index.html, with the pictures made by record.mjs, to a 1920×1080 video.
//   node render.mjs                 the whole video again, with the pictures in shots/
//   node render.mjs 3 12.4 45       just those seconds, as images in frames/
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const FPS = 30;
const here = new URL("./", import.meta.url);

export async function render(shots, film, stills) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  page.on("pageerror", (e) => { throw e; });
  await page.goto(new URL("index.html", here).href);
  const data = JSON.parse(readFileSync(new URL("shots.json", shots)));
  const seconds = await page.evaluate(([d, f]) => window.ready(d, f), [data, shots.href]);
  const draw = (t) => page.evaluate((x) => window.draw(x), t);

  if (stills) {
    mkdirSync(new URL("frames/", here), { recursive: true });
    for (const t of stills) {
      await draw(t);
      await page.screenshot({ path: fileURLToPath(new URL(`frames/${t}.png`, here)) });
    }
  } else {
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", FPS, "-c:v", "mjpeg", "-i", "-",
      // A silent sound track: some players and sites refuse a video without one.
      "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest", "-c:a", "aac", "-b:a", "64k",
      "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      fileURLToPath(film)].map(String), { stdio: ["pipe", "inherit", "inherit"] });
    const exit = once(ff, "exit");
    for (let i = 0; i < seconds * FPS; i++) {
      await draw(i / FPS);
      const jpeg = await page.screenshot({ type: "jpeg", quality: 95 });
      if (!ff.stdin.write(jpeg)) await once(ff.stdin, "drain");
    }
    ff.stdin.end();
    const [code] = await exit;
    if (code) throw new Error("ffmpeg failed");
  }
  await browser.close();
  return seconds;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stills = process.argv.slice(2).map(Number);
  await render(new URL("shots/", here), new URL("demo.mp4", here), stills.length ? stills : null);
}
