#!/usr/bin/env node

// Loads the production build in a real browser and fails if it does not render.
//
// `pnpm build` succeeding tells us nothing about whether the bundle runs: a
// miscompiled dependency throws on load, React never mounts, and the page is
// blank. That is invisible to tsc, eslint and jest, and `pnpm start` does not
// minify so it does not reproduce either. webpack 5.114.0 shipped exactly this
// (see #1864), and the only reason we found it was someone opening the built
// site by hand.
//
// Run after `pnpm build`:
//   pnpm test:smoke
//
// Needs Google Chrome. Uses the system install by default; set
// SMOKE_BROWSER_PATH to point at a specific binary.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(root, "html");
const screenshotDir = path.join(root, "smoke-screenshots");

// Enough of a static server to serve the build. The bundle is loaded by a
// classic <script defer>, but .wasm has to be right or instantiateStreaming
// rejects, so the map is not purely cosmetic.
const mimeTypes = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".ico": "image/x-icon",
};

function serve(directory) {
  const server = createServer(async (req, res) => {
    const urlPath = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    // The app is a SPA: unknown paths fall back to index.html, matching the
    // devServer `historyApiFallback` and how it is hosted.
    const candidate = urlPath.endsWith("/") ? `${urlPath}index.html` : urlPath;
    const resolved = path.join(directory, path.normalize(candidate));
    if (!resolved.startsWith(directory)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    try {
      const body = await readFile(resolved);
      res.writeHead(200, {
        "content-type":
          mimeTypes[path.extname(resolved)] ?? "application/octet-stream",
      });
      res.end(body);
    } catch {
      try {
        const body = await readFile(path.join(directory, "index.html"));
        res.writeHead(200, { "content-type": mimeTypes[".html"] });
        res.end(body);
      } catch {
        res.writeHead(404).end("not found");
      }
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, port: server.address().port }),
    );
  });
}

// playwright-core ships no browser of its own, by design: it keeps this a
// zero-dependency devDependency and no install-time download. So find one
// already on the machine - the GitHub runner images carry Google Chrome, and
// developers have Chrome or Chromium. SMOKE_BROWSER_PATH overrides everything.
async function launchBrowser() {
  if (process.env.SMOKE_BROWSER_PATH) {
    return chromium.launch({
      executablePath: process.env.SMOKE_BROWSER_PATH,
    });
  }
  const failures = [];
  for (const channel of ["chrome", "chromium", "msedge"]) {
    try {
      return await chromium.launch({ channel });
    } catch (error) {
      failures.push(`${channel}: ${error.message.split("\n")[0]}`);
    }
  }
  throw new Error(
    `no browser found - install Google Chrome, or set SMOKE_BROWSER_PATH.\n  ${failures.join("\n  ")}`,
  );
}

async function main() {
  // Fail loudly rather than smoke-testing a stale or missing build.
  try {
    await readFile(path.join(buildDir, "index.html"));
  } catch {
    throw new Error(`no build found in ${buildDir} — run \`pnpm build\` first`);
  }
  await mkdir(screenshotDir, { recursive: true });

  const { server, port } = await serve(buildDir);
  const url = `http://127.0.0.1:${port}/`;

  const browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });

  // Uncaught exceptions are the signal that matters: a bundle that throws on
  // load is the failure mode this guards against.
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  let renderFailure = null;
  try {
    await page.goto(url, { waitUntil: "load", timeout: 30000 });
    // React mounting into #root is the thing that does not happen when the
    // bundle throws. Waiting on it is both the assertion and the settle.
    await page.waitForFunction(
      () => document.querySelector("#root")?.childElementCount > 0,
      undefined,
      { timeout: 20000 },
    );
  } catch (error) {
    renderFailure = error.message;
  }

  // Nala's components are the part that broke: a <leo-button> with no
  // shadowRoot means its Svelte runtime never mounted, even if React did.
  const nala = await page.evaluate(() => {
    const elements = [...document.querySelectorAll("*")].filter((el) =>
      el.tagName.toLowerCase().startsWith("leo-"),
    );
    return {
      found: elements.length,
      upgraded: elements.filter((el) => el.shadowRoot).length,
    };
  });

  const screenshot = path.join(screenshotDir, "home.png");
  await page.screenshot({ path: screenshot, fullPage: true });

  await browser.close();
  server.close();

  const problems = [];
  if (renderFailure) problems.push(`#root never rendered: ${renderFailure}`);
  if (pageErrors.length)
    problems.push(`uncaught error(s):\n    ${pageErrors.join("\n    ")}`);
  if (nala.found === 0) problems.push("no leo-* components in the page");
  else if (nala.upgraded === 0)
    problems.push(`${nala.found} leo-* components present but none upgraded`);

  console.log(`screenshot: ${path.relative(root, screenshot)}`);
  console.log(
    `leo-* components: ${nala.found} found, ${nala.upgraded} upgraded`,
  );
  if (consoleErrors.length) {
    // Reported, not fatal: a static serve has no /api backend, so request
    // failures here are expected and must not fail the build.
    console.log(
      `console errors (not fatal):\n    ${consoleErrors.join("\n    ")}`,
    );
  }

  if (problems.length) {
    console.error(`\nsmoke test FAILED:\n  - ${problems.join("\n  - ")}`);
    process.exit(1);
  }
  console.log("\nsmoke test passed: the built app renders");
}

main().catch((error) => {
  console.error(`smoke test errored: ${error.message}`);
  process.exit(1);
});
