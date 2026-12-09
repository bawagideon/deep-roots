import { test, expect } from "@playwright/test";

test.describe("Full Journey: Two-Account Isolation, Truthful Tree Edges & Field-Guide UX", () => {
  test("Account A and Account B data isolation, truthful graph edges & interactive UX", async ({ browser }) => {
    // =========================================================================
    // 1. ACCOUNT A JOURNEY
    // =========================================================================
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();

    // 1.1 Visit Welcome Page & Complete Onboarding
    await pageA.goto("/welcome");
    await expect(pageA).toHaveTitle(/Deep Roots/i);
    await expect(pageA.locator("button:has-text('Continue')")).toBeVisible();
    await pageA.locator("button:has-text('Skip for now')").click();
    await pageA.waitForURL("/");

    // 1.2 Verify Homepage Curiosity Bar & Dynamic Starter Daily Root before personal scans
    await expect(pageA.locator("input[placeholder='What have you always wondered about?']")).toBeVisible();
    const initialBodyA = await pageA.textContent("body");
    expect(initialBodyA).toContain("Daily Starter Root");
    expect(initialBodyA).toContain("Curated Example");

    // 1.3 Seed Account A with 2 connected discoveries + 1 unlinked discovery + 1 real edge
    const makeRoot = (
      id: string,
      title: string,
      depth: number,
      lens: "tech" | "origins" | "money",
      parentId?: string
    ) => ({
      id,
      parentId,
      depth,
      inputKind: "text",
      title,
      lenses: [lens],
      isSeeded: false,
      syncState: "local",
      createdAt: new Date().toISOString(),
      card: {
        title,
        oneLiner: `Field guide exploration of ${title}.`,
        inputKind: "text",
        inputSummary: title,
        root: {
          headline: `Surprising historical system behind ${title}.`,
          body: `Detailed factual explanation of how ${title} operates across history and material science.`,
          claimIds: ["c1"],
          lens,
        },
        layers: [
          {
            name: "Hydrostatic & Material Physics",
            summary: `Physical constraints shaping ${title}.`,
            claimIds: ["c1"],
            lens,
          },
          {
            name: "Civic Infrastructure",
            summary: `How institutions funded and maintained ${title}.`,
            claimIds: ["c1"],
            lens,
          },
        ],
        components: [
          {
            name: "Venter Bridge",
            role: "Low horizontal substructure supporting the siphon sag point",
            hiddenFact: "Built to decrease static pressure head on lead joints.",
            claimIds: ["c1"],
            layer: "Hydrostatic & Material Physics",
            lens,
          },
          {
            name: "Header Tank",
            role: "Intake reservoir transitioning open channel to pressurized pipe",
            hiddenFact: "Equipped with sediment settling chambers.",
            claimIds: ["c1"],
            layer: "Civic Infrastructure",
            lens,
          },
          {
            name: "Receiving Tank",
            role: "Outlet calming basin",
            hiddenFact: "Dissipated kinetic energy before resuming open flume flow.",
            claimIds: ["c1"],
            lens,
          },
        ],
        claims: [
          {
            id: "c1",
            text: `Verified architectural evidence recorded for ${title}.`,
            status: "established",
            evidenceStatus: "supported",
            sources: [
              {
                title: "Engineering Archive Record",
                url: "https://en.wikipedia.org/wiki/Aqueduct_(water_supply)",
                retrievedAt: new Date().toISOString(),
                excerpt: "Inverted siphons carried water across deep river valleys.",
              },
            ],
          },
        ],
        lenses: [lens],
        nextQuestions: [
          { kind: "deepen", text: `How did craftsmen seal joints inside ${title}?` },
          { kind: "cause", text: `Why was ${title} chosen over masonry arches?` },
          { kind: "compare", text: `How does ${title} compare with modern ductile iron mains?` },
        ],
        concepts: [{ label: "Inverted Siphons", lens }],
      },
    });

    const disc1 = makeRoot(
      "root-account-a-exclusive-101",
      "Roman Aqueduct Pozzolana Hydraulic Siphon",
      0,
      "tech"
    );
    const disc2 = makeRoot(
      "root-account-a-child-102",
      "Lead Fistulae Cast-Seam Pipework",
      1,
      "origins",
      "root-account-a-exclusive-101"
    );
    const disc3 = makeRoot(
      "root-account-a-unlinked-103",
      "Unlinked Obsidian Mirror Carving",
      0,
      "money"
    );
    const edge12 = {
      id: "edge-a-101-102",
      fromRoot: "root-account-a-exclusive-101",
      toRoot: "root-account-a-child-102",
      type: "parent",
      why: "Exploring how siphon joints sealed high-pressure flows.",
      createdAt: new Date().toISOString(),
    };

    await pageA.evaluate(
      ({ rootsToAdd, edgeToAdd }) => {
        const existingRoots = JSON.parse(localStorage.getItem("deeproots_guest_roots") || "[]");
        localStorage.setItem("deeproots_guest_roots", JSON.stringify([...rootsToAdd, ...existingRoots]));
        const existingEdges = JSON.parse(localStorage.getItem("deeproots_guest_edges") || "[]");
        localStorage.setItem("deeproots_guest_edges", JSON.stringify([...existingEdges, edgeToAdd]));
        window.dispatchEvent(new Event("deeproots_storage_updated"));
      },
      { rootsToAdd: [disc1, disc2, disc3], edgeToAdd: edge12 }
    );

    // 1.4 Verify Homepage now shows personalized Daily Root and Continue exploring
    await pageA.goto("/");
    await pageA.waitForTimeout(400);
    const homeWithPersonal = await pageA.textContent("body");
    expect(homeWithPersonal).toContain("Your Root of the day");
    expect(homeWithPersonal).toContain("Continue exploring");

    // 1.5 Verify Root Card interactive UX: sync badge, systemic layers, accordion unfold, evidence inspect
    await pageA.goto("/root/root-account-a-exclusive-101");
    await pageA.waitForTimeout(500);
    const rootBodyA = await pageA.textContent("body");
    expect(rootBodyA).toContain("Roman Aqueduct Pozzolana Hydraulic Siphon");
    expect(rootBodyA).toContain("Saved locally");
    expect(rootBodyA).toContain("Hidden layers & systems");
    expect(rootBodyA).toContain("Hydrostatic & Material Physics");

    // Unfold second component ("Header Tank") without navigating/failing
    await pageA.locator("button:has-text('Header Tank')").click();
    await expect(pageA.locator("button:has-text('Dig deeper into Header Tank')")).toBeVisible();

    // Expand inline evidence ledger
    await pageA.locator("button:has-text('Sources (1)')").first().click();
    await expect(pageA.locator("text=Engineering Archive Record")).toBeVisible();

    // Verify BottomTabBar is hidden on /root/[id] so sticky actions stay unobstructed
    await expect(pageA.locator("nav a[href='/tree']")).toHaveCount(0);
    await expect(pageA.locator("button:has-text('Open in Tree')")).toBeVisible();

    // Click systemic layer card to filter parts by layer, then clear
    await pageA.locator("button:has-text('Hydrostatic & Material Physics')").first().click();
    await expect(pageA.locator("button:has-text('Layer: Hydrostatic & Material Physics')")).toBeVisible();
    await pageA.locator("button:has-text('Layer: Hydrostatic & Material Physics')").click();

    // Verify custom rabbit-hole question input is present
    await expect(
      pageA.locator("input[placeholder='Ask your own follow-up question about this...']")
    ).toBeVisible();

    // Open Share modal and verify 3D FoilTiltCard renders inside
    await pageA.locator("button:has-text('Share')").last().click();
    await expect(pageA.locator("[aria-label*='Foil card']")).toBeVisible();
    await pageA.locator("button:has-text('Close')").click();

    // 1.6 Verify Truthful Tree Graph renders ONLY real persisted edge and separates Unlinked Discovery
    await pageA.goto("/tree");
    await pageA.waitForTimeout(600);
    await pageA.locator("button:has-text('All (incl. examples)')").click();
    await pageA.waitForTimeout(300);

    // Expect exactly 1 personal edge rendered (never 2 fake radial spokes to disc3!)
    const renderedEdgeCount = await pageA.locator("svg g[data-edge-id]").count();
    expect(renderedEdgeCount).toBe(1);

    // Exercise Zoom & Reset controls on Tree graph
    await pageA.locator("button[aria-label='Zoom in']").click();
    await expect(pageA.locator("text=125%")).toBeVisible();
    await pageA.locator("button[aria-label='Reset graph view']").click();

    // Exercise Search filter and restore full view
    const treeSearch = pageA.locator("input[placeholder*='Search discoveries']");
    await treeSearch.fill("Obsidian");
    await expect(pageA.locator("svg g[data-node-id]")).toHaveCount(1);
    await pageA.locator("button[aria-label='Clear search']").click();

    // Click connected node disc1 and verify Real connections panel shows disc2
    await pageA.locator("svg g[data-node-id='root-account-a-exclusive-101']").click();
    const focusPanel1 = await pageA.textContent("body");
    expect(focusPanel1).toContain("Real connections (1)");
    expect(focusPanel1).toContain("Lead Fistulae Cast-Seam Pipework");

    // Click unlinked node disc3 and verify honest "Unlinked discovery" state
    await pageA.locator("svg g[data-node-id='root-account-a-unlinked-103']").click();
    const focusPanel3 = await pageA.textContent("body");
    expect(focusPanel3).toContain("Unlinked discovery");

    // 1.7 Visit Progress (/me) and Profile (/profile) and confirm personal-only stats
    await pageA.goto("/me");
    await pageA.waitForTimeout(400);
    const meText = await pageA.textContent("body");
    expect(meText).toContain("Continue exploring");
    expect(meText).toContain("Your roots");

    await pageA.goto("/profile");
    await pageA.waitForTimeout(500);
    const profileTextA = await pageA.textContent("body");
    expect(profileTextA).toContain("Profile");
    expect(profileTextA).toContain("Roots");

    await contextA.close();

    // =========================================================================
    // 2. ACCOUNT B JOURNEY (Isolated context: no cookies or storage from Account A)
    // =========================================================================
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();

    await pageB.addInitScript(() => {
      localStorage.setItem("deeproots_welcomed", "true");
    });

    // 2.1 Visit Home Page on Account B — must NOT leak Account A data
    await pageB.goto("/");
    await pageB.waitForTimeout(500);
    const bodyB = await pageB.textContent("body");
    expect(bodyB).not.toContain("Roman Aqueduct Pozzolana Hydraulic Siphon");
    expect(bodyB).toContain("Daily Starter Root");

    // 2.2 Account B /me must report 0 personal roots and 0 personal links (no inflation from starter examples)
    await pageB.goto("/me");
    await pageB.waitForTimeout(400);
    const meTextB = await pageB.textContent("body");
    expect(meTextB).toContain("Plant your first discovery");

    // 2.3 Account B cannot read Account A's discovery at /root/root-account-a-exclusive-101
    await pageB.goto("/root/root-account-a-exclusive-101");
    await pageB.waitForTimeout(400);
    const rootPageTextB = await pageB.textContent("body");
    expect(rootPageTextB).not.toContain("Roman Aqueduct Pozzolana Hydraulic Siphon");

    // 2.4 Account B creates their own separate discovery
    const accountBDiscovery = makeRoot(
      "root-account-b-exclusive-202",
      "Magnetic Levitation Inductrack",
      0,
      "money"
    );

    await pageB.evaluate((disc) => {
      const existing = JSON.parse(localStorage.getItem("deeproots_guest_roots") || "[]");
      localStorage.setItem("deeproots_guest_roots", JSON.stringify([disc, ...existing]));
      window.dispatchEvent(new Event("deeproots_storage_updated"));
    }, accountBDiscovery);

    await pageB.goto("/root/root-account-b-exclusive-202");
    await pageB.waitForTimeout(500);
    expect(await pageB.textContent("body")).toContain("Magnetic Levitation Inductrack");

    await contextB.close();
  });

  // =========================================================================
  // 3. MOBILE VIEWPORT & GRAPH NAVIGATION
  // =========================================================================
  test("Mobile navigation, bottom tab bar and responsive layout", async ({ browser }) => {
    const mobileContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
    });

    const page = await mobileContext.newPage();

    await page.addInitScript(() => {
      localStorage.setItem("deeproots_welcomed", "true");
    });

    await page.goto("/");
    await page.waitForTimeout(500);

    const homeTab = page.locator("a[href='/']").first();
    const treeTab = page.locator("a[href='/tree']").first();
    const scanTab = page.locator("a[href='/scan']").first();

    await expect(homeTab).toBeVisible();
    await expect(treeTab).toBeVisible();
    await expect(scanTab).toBeVisible();

    // Quick-launch Photo camera scanner first and verify fallback/controls work in headless browser
    await page.goto("/scan");
    await page.waitForTimeout(500);
    await expect(page.locator("button:has-text('Choose photo')")).toBeVisible();

    // Exit Scan viewfinder back to Home and launch Type mode
    const photoExitBtn = page.locator("button:has(svg.lucide-x)").first();
    await photoExitBtn.click();
    await page.waitForTimeout(400);

    // Quick-launch Type mode directly from Home
    await page.locator("a[href='/scan?mode=type']").click();
    await page.waitForTimeout(500);
    expect(page.url()).toContain("/scan");

    const textarea = page.locator("textarea");
    await expect(textarea.first()).toBeVisible();

    // Exit Scan viewfinder back to main app and navigate via Bottom Tab Bar
    const exitBtn = page.locator("button:has(svg.lucide-x)").first();
    await exitBtn.click();
    await page.waitForTimeout(500);

    await expect(treeTab).toBeVisible();
    await treeTab.click();
    await page.waitForTimeout(600);
    expect(page.url()).toContain("/tree");

    const treeContainer = page.locator("div[data-tree-container]").first();
    await expect(treeContainer).toBeVisible();

    await mobileContext.close();
  });

  // =========================================================================
  // 4. LIVE PWA INSTALLABILITY (MANIFEST, ICONS, APPLE META & SERVICE WORKER)
  // =========================================================================
  test("Live PWA manifest, icons, iOS standalone metadata, and active Service Worker", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("deeproots_welcomed", "true");
    });

    await page.goto("/", { waitUntil: "load" });
    await page.waitForTimeout(500);

    // Verify Apple iOS + Manifest link tags in rendered DOM
    const headTags = await page.evaluate(() => {
      const manifestHref = document
        .querySelector('link[rel="manifest"]')
        ?.getAttribute("href");
      const appleCapable = document
        .querySelector('meta[name="apple-mobile-web-app-capable"]')
        ?.getAttribute("content");
      const appleStatus = document
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.getAttribute("content");
      const appleTouch = document
        .querySelector('link[rel="apple-touch-icon"]')
        ?.getAttribute("href");
      return { manifestHref, appleCapable, appleStatus, appleTouch };
    });

    expect(headTags.manifestHref).toBe("/manifest.json");
    expect(headTags.appleCapable).toBe("yes");
    expect(headTags.appleStatus).toBe("black-translucent");
    expect(headTags.appleTouch).toBe("/apple-touch-icon.png");

    // Verify HTTP 200 & headers for manifest, icons, and sw.js
    const manifestRes = await page.request.get("/manifest.json");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.display).toBe("standalone");
    expect(manifestJson.start_url).toBe("/");

    for (const asset of ["/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/sw.js"]) {
      const assetRes = await page.request.get(asset);
      expect(assetRes.status(), `Expected ${asset} to return 200`).toBe(200);
    }

    // Wait for real Service Worker activation in Chromium
    const swState = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return {
        scope: reg.scope,
        activeScript: reg.active?.scriptURL || null,
        state: reg.active?.state || null,
      };
    });

    expect(swState.activeScript).toContain("/sw.js");
    expect(["activating", "activated"]).toContain(swState.state);
  });

  // =========================================================================
  // 5. MISSING CLERK ENV RESILIENCE (/profile, /settings, /sign-in, /sign-up)
  // =========================================================================
  test("Core auth-adjacent routes render cleanly without crashing when Clerk env keys are absent", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    for (const route of ["/welcome", "/", "/profile", "/settings", "/sign-in", "/sign-up", "/try"]) {
      const response = await page.goto(route, { waitUntil: "load" });
      expect(response?.status(), `Expected non-500 response for ${route}`).toBeLessThan(500);
      const bodyText = await page.textContent("body");
      expect(bodyText).not.toContain("Application error: a client-side exception has occurred");
    }

    expect(pageErrors).toEqual([]);
  });
});
