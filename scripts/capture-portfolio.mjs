// Captures only the public synthetic demo data.
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl = process.env.PORTFOLIO_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = path.join(projectRoot, "docs", "portfolio", "images");
const startServer = !process.env.PORTFOLIO_BASE_URL;

function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const check = async () => {
      try {
        const response = await fetch(`${url}/login`);
        if (response.ok) return resolve();
      } catch {
        // The local server is still starting.
      }

      if (Date.now() >= deadline) {
        return reject(new Error(`Servidor não respondeu em ${url} dentro de ${timeoutMs} ms.`));
      }
      setTimeout(check, 500);
    };
    void check();
  });
}

async function main() {
  await mkdir(outputDir, { recursive: true });

  const server = startServer
    ? spawn("npm", ["run", "start", "--", "--hostname", "127.0.0.1", "--port", "3000"], {
        cwd: projectRoot,
        env: {
          ...process.env,
          TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL ?? "file:./local.db",
          AUTH_SECRET: process.env.AUTH_SECRET ?? "portfolio-local-demo-secret",
          AUTH_TRUST_HOST: "true",
        },
        stdio: "inherit",
      })
    : undefined;

  try {
    await waitForServer(baseUrl);

    const browser = await chromium.launch({ headless: true, executablePath: process.env.PORTFOLIO_CHROMIUM_EXECUTABLE || undefined });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
    });

    await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("E-mail").fill("admin@demo.local");
    await page.getByLabel("Senha").fill("DemoAdmin!123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL("**/dashboard");
    await page.getByRole("heading", { name: "Dashboard executivo" }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".recharts-surface").length >= 2);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => {
      const text = document.querySelector("main")?.innerText ?? "";
      return /RECEITA\s+R\$\s*[1-9]/.test(text);
    });
    // Recharts uses JavaScript-driven animation; CSS animation cancellation is not enough.
    await page.waitForFunction(() => {
      const shapes = Array.from(document.querySelectorAll(".recharts-bar-rectangle path"));
      return shapes.filter(shape => shape.getBoundingClientRect().width > 8).length >= 5;
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(outputDir, "dashboard-demo.png"), animations: "disabled" });

    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    await page.waitForURL("**/customers");
    await page.locator('tbody a[href^="/customers/"]').first().waitFor();
    await page.screenshot({ path: path.join(outputDir, "customers-demo.png"), animations: "disabled" });

    await page.goto(`${baseUrl}/customers/customer-full-strategic-risk`);
    await page.getByRole("heading", { name: "Metalúrgica Estratégica" }).waitFor();
    await page.getByText("Scores de inteligência", { exact: true }).waitFor();
    await page.getByText("Risco de inatividade", { exact: true }).waitFor();
    await page.screenshot({
      path: path.join(outputDir, "customer-detail-demo.png"),
      animations: "disabled",
    });

    await browser.close();
    console.log(`Capturas geradas em ${path.relative(projectRoot, outputDir)}.`);
  } finally {
    if (server) server.kill("SIGTERM");
  }
}

void main();
