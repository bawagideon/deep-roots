import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG signature check (8 bytes) + IHDR width (bytes 16..19) & height (bytes 20..23) big-endian
  assert.equal(buf[0], 0x89, `${filePath} must be valid PNG`);
  assert.equal(buf[1], 0x50, `${filePath} must be valid PNG`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

describe("Android & iOS PWA Installability Verification Suite", () => {
  it("provides a complete standalone Web App Manifest with valid separate any & maskable icons", () => {
    const manifestPath = path.join(process.cwd(), "public/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));

    assert.equal(manifest.id, "/");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.scope, "/");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.background_color, "#0E1411");
    assert.equal(manifest.theme_color, "#0E1411");
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);

    const any192 = manifest.icons.find((i: any) => i.sizes === "192x192" && i.purpose === "any");
    const maskable192 = manifest.icons.find((i: any) => i.sizes === "192x192" && i.purpose === "maskable");
    const any512 = manifest.icons.find((i: any) => i.sizes === "512x512" && i.purpose === "any");
    const maskable512 = manifest.icons.find((i: any) => i.sizes === "512x512" && i.purpose === "maskable");

    assert.ok(any192 && maskable192, "192x192 must declare separate any and maskable icons");
    assert.ok(any512 && maskable512, "512x512 must declare separate any and maskable icons");

    for (const icon of manifest.icons) {
      const diskPath = path.join(process.cwd(), "public", icon.src.replace(/^\//, ""));
      assert.ok(fs.existsSync(diskPath), `Referenced icon ${icon.src} must exist on disk`);
      const dims = readPngDimensions(diskPath);
      const [expW, expH] = String(icon.sizes).split("x").map(Number);
      assert.equal(dims.width, expW, `${icon.src} PNG width must match ${expW}`);
      assert.equal(dims.height, expH, `${icon.src} PNG height must match ${expH}`);
    }

    const appleTouchPath = path.join(process.cwd(), "public/apple-touch-icon.png");
    assert.ok(fs.existsSync(appleTouchPath), "apple-touch-icon.png must exist");
    const appleDims = readPngDimensions(appleTouchPath);
    assert.ok(appleDims.width >= 180 && appleDims.height >= 180, "iOS touch icon must be >= 180x180");
  });

  it("uses resilient precaching in public/sw.js with zero 404 routes", () => {
    const sw = fs.readFileSync(path.join(process.cwd(), "public/sw.js"), "utf-8");
    assert.ok(!sw.includes("'/history'"), "sw.js must not precache nonexistent /history route");
    assert.ok(sw.includes("Promise.allSettled"), "sw.js must precache resiliently without aborting install");
    assert.ok(sw.includes("addEventListener('install'"), "sw.js registers install listener");
    assert.ok(sw.includes("addEventListener('activate'"), "sw.js registers activate listener");
    assert.ok(sw.includes("addEventListener('fetch'"), "sw.js registers fetch listener");
  });

  it("configures iOS appleWebApp metadata, viewportFit cover, and Next.js PWA headers", () => {
    const layout = fs.readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf-8");
    assert.ok(layout.includes("appleWebApp"), "layout.tsx configures Apple Web App standalone tags");
    assert.ok(layout.includes('statusBarStyle: "black-translucent"'), "Uses black-translucent iOS status bar");
    assert.ok(layout.includes('viewportFit: "cover"'), "Uses viewportFit: cover for notch/Dynamic Island");
    assert.ok(layout.includes('manifest: "/manifest.json"'), "Links manifest.json");

    const nextConfig = fs.readFileSync(path.join(process.cwd(), "next.config.mjs"), "utf-8");
    assert.ok(nextConfig.includes("/sw.js") && nextConfig.includes("/manifest.json"), "Configures explicit headers for /sw.js and /manifest.json");
  });

  it("registers SW cleanly even when document is already loaded and handles Android + iOS install prompts", () => {
    const reg = fs.readFileSync(
      path.join(process.cwd(), "src/components/pwa/ServiceWorkerRegister.tsx"),
      "utf-8"
    );
    assert.ok(reg.includes('document.readyState === "complete"'), "Handles already-loaded documents");
    assert.ok(reg.includes("beforeinstallprompt"), "Handles Chromium/Android beforeinstallprompt");
    assert.ok(reg.includes("Add to Home Screen"), "Provides Safari iOS Add to Home Screen instructions");
  });
});
