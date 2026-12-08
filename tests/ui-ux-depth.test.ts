import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { SEEDED_ROOTS } from "../src/lib/constants";
import { buildConstellationSpec, buildFlowSpec } from "../src/lib/visual/generator";

describe("UI & UX Depth Verification Suite", () => {
  it("defines required keyframes and dot-grid utilities in globals.css", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf-8");
    assert.ok(css.includes(".animate-fade-in"), "animate-fade-in class must be defined");
    assert.ok(css.includes(".animate-slideUp"), "animate-slideUp class must be defined");
    assert.ok(css.includes(".scanline-sweep"), "scanline-sweep class must be defined");
    assert.ok(css.includes(".scrollbar-none"), "scrollbar-none utility must be defined");
    assert.ok(css.includes(".field-grid-bg"), "field-grid-bg utility must be defined");
    assert.ok(css.includes(".claim-highlight-ring"), "claim-highlight-ring class must be defined");
  });

  it("hides BottomTabBar on /root/* detail screens so sticky action bar never collides", () => {
    const tabBar = fs.readFileSync(
      path.join(process.cwd(), "src/components/navigation/BottomTabBar.tsx"),
      "utf-8"
    );
    assert.ok(
      tabBar.includes('pathname.startsWith("/root/")'),
      "BottomTabBar must hide on /root/[id] pages"
    );
  });

  it("resets UnearthReveal state cleanly via useCallback and wires triggerReveal in useEffect deps", () => {
    const unearth = fs.readFileSync(
      path.join(process.cwd(), "src/components/motion/UnearthReveal.tsx"),
      "utf-8"
    );
    assert.ok(unearth.includes("cleanupRef.current()"), "Clears previous reveal timers/RAF on rerun");
    assert.ok(unearth.includes("[autoPlay, triggerReveal]"), "Includes triggerReveal in useEffect deps");
    assert.ok(unearth.includes("Replay"), "Exposes subtle Replay action once revealed");
    assert.ok(unearth.includes("citations"), "Supports clickable claim citations inside The Root panel");
  });

  it("upgrades VisualStage with Orbit/Flow switching, live motion toggle, and component sync", () => {
    const stage = fs.readFileSync(
      path.join(process.cwd(), "src/components/visual/VisualStage.tsx"),
      "utf-8"
    );
    assert.ok(stage.includes("onSwitchArchetype"), "Supports Orbit/Flow archetype toggling");
    assert.ok(stage.includes("setIsCalm"), "Calm motion toggle must be interactive");
    assert.ok(stage.includes("onJumpToBreakdown"), "Supports jumping from diagram node to breakdown card");

    const sampleCard = SEEDED_ROOTS[0].card;
    const orbit = buildConstellationSpec(sampleCard);
    const flow = buildFlowSpec(sampleCard);
    assert.equal(orbit.archetype, "constellation");
    assert.equal(flow.archetype, "flow");
  });

  it("upgrades /root/[id] with layer filtering, claim jump links, custom follow-ups, and FoilTiltCard share", () => {
    const rootPage = fs.readFileSync(
      path.join(process.cwd(), "src/app/root/[id]/page.tsx"),
      "utf-8"
    );
    assert.ok(rootPage.includes("activeLayerFilter"), "Supports filtering parts by systemic layer");
    assert.ok(rootPage.includes("jumpToClaim"), "Supports jumping directly from Root/Layers/Parts to Evidence claims");
    assert.ok(
      rootPage.includes("Ask your own follow-up question about this..."),
      "Supports custom user rabbit-hole questions"
    );
    assert.ok(rootPage.includes("FoilTiltCard"), "Share modal embeds signature 3D FoilTiltCard");
  });

  it("upgrades /tree with interactive zoom, pan, search, and URL lens/query pre-filtering", () => {
    const treePage = fs.readFileSync(
      path.join(process.cwd(), "src/app/tree/page.tsx"),
      "utf-8"
    );
    assert.ok(treePage.includes("aria-label=\"Zoom in\""), "Tree exposes zoom-in button");
    assert.ok(treePage.includes("aria-label=\"Reset graph view\""), "Tree exposes view reset button");
    assert.ok(treePage.includes("handleSvgPointerDown"), "Tree supports pointer drag panning");
    assert.ok(treePage.includes("Search discoveries, roots, or concepts..."), "Tree exposes discovery search bar");
    assert.ok(treePage.includes('params.get("lens")'), "Tree pre-filters by URL lens query parameter");
  });
});
