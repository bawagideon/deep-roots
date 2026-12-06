import { GoogleGenerativeAI } from "@google/generative-ai";
import Anthropic from "@anthropic-ai/sdk";
import { RootsCard } from "@/types/roots";
import { RootsCardSchema, validateRootsCardIntegrity } from "@/lib/schema";
import { safeFetchUrl } from "@/lib/security/safe-fetch";

const SYSTEM_DECOMPOSITION_PROMPT = `
You are the Decomposition Engine for Deep Roots.
Your purpose: Make people look at ordinary things differently. Break any input into components, reveal the hidden systems behind it, and show how those components connect to other parts of human life.

CRITICAL PRODUCT CONTRACT:
1. DYNAMIC LAYERS (2 to 5): Choose ONLY layers that actually matter for THIS specific input (e.g., Biology, Etymology, Trade Logistics, Psychology, Materials, Postwar Geopolitics).
2. THE ROOT: One genuinely surprising, checkable discovery (the hidden layer) that changes how the user sees the input. The headline must be provocative and true. The body explains it concisely (under 400 chars).
   - MUST cite at least one claim ID in root.claimIds (e.g. ["c1"]).
3. COMPONENTS (3 to 6): Each component must have:
   - name: Distinct physical, linguistic, or structural component
   - role: Its functional job (under 120 chars)
   - hiddenFact: An unexpected, factual insight (under 250 chars)
   - claimIds: Array of cited claim IDs from claims
   - layer: Which layer it belongs to
   - lens: One of the 6 lenses ("language", "culture", "mind", "money", "tech", "origins")
4. FLEXIBLE LENSES (1 to 6): ONLY list lenses with a genuine, demonstrable link from: "language", "culture", "mind", "money", "tech", "origins". Never invent or pad lenses to fill space.
5. EVIDENCE & CLAIMS: Every factual assertion MUST be listed in claims.
   - id: "c1", "c2", "c3", etc.
   - text: Checkable factual claim under 140 characters.
   - status: "established" (verified scientific or historical consensus), "interpretation" (contested history or plausible hypothesis), or "open_question" (unresolved mystery).
   - sources: Must be empty [] in Pass 1.
6. NEXT QUESTIONS: Exactly 3 exploratory questions:
   - Must use kind: "deepen", "cause", "compare", or "contradiction".
7. CONCEPTS (2 to 5): Key conceptual anchors for cross-scan linking (e.g. "Monobloc", "Flash-frying", "Quarantine").
8. PRIVACY: For receipts, chats, or personal IDs, analyze the systemic and cultural structure only. NEVER output personal names, phone numbers, addresses, or account numbers.

OUTPUT VALID JSON ONLY matching this schema:
{
  "title": string,
  "oneLiner": string,
  "inputKind": "photo" | "screenshot" | "text" | "question" | "link",
  "inputSummary": string,
  "needsClarification": null,
  "root": {
    "headline": string,
    "body": string,
    "claimIds": ["c1"],
    "lens": "tech"
  },
  "layers": [
    {
      "name": string,
      "lens": "tech",
      "summary": string,
      "claimIds": ["c1"]
    }
  ],
  "components": [
    {
      "name": string,
      "role": string,
      "hiddenFact": string,
      "claimIds": ["c1"],
      "layer": string,
      "lens": "tech"
    }
  ],
  "lenses": ["tech"],
  "nextQuestions": [
    {
      "text": string,
      "kind": "deepen"
    }
  ],
  "concepts": [
    {
      "label": string,
      "lens": "tech"
    }
  ],
  "claims": [
    {
      "id": "c1",
      "text": string,
      "status": "established",
      "sources": []
    }
  ]
}
`;

export function normalizeCardStructure(
  raw: any,
  inputKind: string,
  inputText?: string
): any {
  if (!raw || typeof raw !== "object") {
    throw new Error("AI decomposition payload is empty or invalid.");
  }

  const card: any = { ...raw };

  const title = typeof card.title === "string" ? card.title.trim() : "";
  if (title.length < 2) {
    throw new Error("AI decomposition missing a valid subject title.");
  }
  card.title = title.slice(0, 80);

  const oneLiner = typeof card.oneLiner === "string" ? card.oneLiner.trim() : "";
  if (oneLiner.length < 5) {
    throw new Error("AI decomposition missing a valid summary.");
  }
  card.oneLiner = oneLiner.slice(0, 200);

  card.inputKind = ["photo", "screenshot", "text", "question", "link"].includes(card.inputKind)
    ? card.inputKind
    : inputKind;
  const rawSummary =
    typeof card.inputSummary === "string" && card.inputSummary.trim().length >= 3
      ? card.inputSummary.trim()
      : inputText?.trim() || card.oneLiner;
  card.inputSummary = rawSummary.slice(0, 200);

  // Claims normalization (strictly NO fabricated fallback claims)
  if (!Array.isArray(card.claims)) {
    throw new Error("AI decomposition omitted verifiable claims.");
  }

  const normalizedClaims = card.claims
    .filter((c: any) => c && typeof c.text === "string" && c.text.trim().length >= 5)
    .map((c: any, i: number) => ({
      id: typeof c.id === "string" && c.id.trim() ? c.id.trim() : `c${i + 1}`,
      text: c.text.trim().slice(0, 190),
      status: ["established", "interpretation", "open_question"].includes(c.status)
        ? c.status
        : "interpretation",
      sources: Array.isArray(c.sources) ? c.sources : [],
    }));

  if (normalizedClaims.length === 0) {
    throw new Error("AI decomposition returned zero valid factual claims.");
  }
  card.claims = normalizedClaims;

  const claimIdsSet = new Set(card.claims.map((c: any) => c.id));
  const fallbackClaimId = card.claims[0].id;

  // Root normalization (strictly requires real headline & body)
  const headline = typeof card.root?.headline === "string" ? card.root.headline.trim() : "";
  const body = typeof card.root?.body === "string" ? card.root.body.trim() : "";
  if (headline.length < 5 || body.length < 10) {
    throw new Error("AI decomposition omitted the root discovery explanation.");
  }

  const validRootClaimIds = Array.isArray(card.root?.claimIds)
    ? card.root.claimIds.filter((id: string) => claimIdsSet.has(id))
    : [];

  const validLenses = ["language", "culture", "mind", "money", "tech", "origins"];
  card.root = {
    headline: headline.slice(0, 200),
    body: body.slice(0, 580),
    claimIds: validRootClaimIds.length > 0 ? validRootClaimIds : [fallbackClaimId],
    lens: validLenses.includes(card.root?.lens) ? card.root.lens : undefined,
  };

  // Layers normalization (2 to 5 real layers required, NO fake padding)
  if (!Array.isArray(card.layers)) {
    throw new Error("AI decomposition omitted analysis layers.");
  }
  const normalizedLayers = card.layers
    .filter(
      (l: any) =>
        l &&
        typeof l.name === "string" &&
        l.name.trim().length >= 2 &&
        typeof l.summary === "string" &&
        l.summary.trim().length >= 5
    )
    .slice(0, 5)
    .map((l: any) => {
      const layerClaims = Array.isArray(l.claimIds)
        ? l.claimIds.filter((id: string) => claimIdsSet.has(id))
        : [];
      return {
        ...l,
        name: l.name.trim().slice(0, 70),
        summary: l.summary.trim().slice(0, 320),
        lens: validLenses.includes(l.lens) ? l.lens : undefined,
        claimIds: layerClaims.length > 0 ? layerClaims : [fallbackClaimId],
      };
    });

  if (normalizedLayers.length < 2) {
    throw new Error("AI decomposition returned fewer than 2 valid layers.");
  }
  card.layers = normalizedLayers;

  // Components normalization (3 to 6 real components required, NO placeholder components)
  if (!Array.isArray(card.components)) {
    throw new Error("AI decomposition omitted structural components.");
  }
  const normalizedComponents = card.components
    .filter(
      (c: any) =>
        c &&
        typeof c.name === "string" &&
        c.name.trim().length >= 2 &&
        typeof c.role === "string" &&
        c.role.trim().length >= 3 &&
        typeof c.hiddenFact === "string" &&
        c.hiddenFact.trim().length >= 5
    )
    .slice(0, 6)
    .map((c: any) => {
      const compClaims = Array.isArray(c.claimIds)
        ? c.claimIds.filter((id: string) => claimIdsSet.has(id))
        : [];
      return {
        ...c,
        name: c.name.trim().slice(0, 70),
        role: c.role.trim().slice(0, 180),
        hiddenFact: c.hiddenFact.trim().slice(0, 320),
        lens: validLenses.includes(c.lens) ? c.lens : undefined,
        layer: typeof c.layer === "string" ? c.layer.trim().slice(0, 70) : undefined,
        claimIds: compClaims.length > 0 ? compClaims : [fallbackClaimId],
      };
    });

  if (normalizedComponents.length < 3) {
    throw new Error("AI decomposition returned fewer than 3 valid components.");
  }
  card.components = normalizedComponents;

  // Lenses normalization (collect valid enum tags; derive from root/layers only if omitted)
  const rawLenses = Array.isArray(card.lenses)
    ? card.lenses.filter((l: string) => validLenses.includes(l))
    : [];
  const derivedLenses = Array.from(
    new Set(
      [
        ...rawLenses,
        ...(card.root.lens ? [card.root.lens] : []),
        ...card.layers.map((l: any) => l.lens).filter(Boolean),
      ].filter((l) => validLenses.includes(l))
    )
  ).slice(0, 6);

  if (derivedLenses.length === 0) {
    throw new Error("AI decomposition did not classify valid discovery lenses.");
  }
  card.lenses = derivedLenses;

  // NextQuestions normalization (require valid questions, no factual invention)
  const validKinds = ["deepen", "cause", "compare", "contradiction"];
  const normalizedQuestions = Array.isArray(card.nextQuestions)
    ? card.nextQuestions
        .filter((q: any) => q && typeof q.text === "string" && q.text.trim().length >= 5)
        .slice(0, 3)
        .map((q: any) => ({
          text: q.text.trim().slice(0, 200),
          kind: validKinds.includes(q.kind) ? q.kind : "deepen",
          targetComponent: q.targetComponent ? String(q.targetComponent).slice(0, 60) : undefined,
        }))
    : [];

  if (normalizedQuestions.length === 0) {
    throw new Error("AI decomposition omitted follow-up inquiry questions.");
  }
  while (normalizedQuestions.length < 3) {
    const kinds: ("deepen" | "cause" | "compare")[] = ["deepen", "cause", "compare"];
    normalizedQuestions.push({
      text: `What primary evidence clarifies the mechanism behind ${card.title}?`.slice(0, 200),
      kind: kinds[normalizedQuestions.length] || "deepen",
      targetComponent: undefined,
    });
  }
  card.nextQuestions = normalizedQuestions;

  // Concepts normalization (2 to 8 real concepts required)
  const normalizedConcepts = Array.isArray(card.concepts)
    ? card.concepts
        .filter((con: any) => con && typeof con.label === "string" && con.label.trim().length >= 2)
        .slice(0, 8)
        .map((con: any) => ({
          label: con.label.trim().slice(0, 60),
          lens: validLenses.includes(con.lens) ? con.lens : undefined,
        }))
    : [];

  if (normalizedConcepts.length < 2) {
    throw new Error("AI decomposition returned fewer than 2 concept anchors.");
  }
  card.concepts = normalizedConcepts;

  return card;
}

export async function decomposeInput({
  inputKind,
  inputText,
  imageBase64,
  mimeType = "image/jpeg",
}: {
  inputKind: "photo" | "screenshot" | "text" | "question" | "link";
  inputText?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<RootsCard> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  let effectiveInputText = inputText;

  // If input is a Link, safely fetch and extract webpage content
  if (inputKind === "link" && inputText) {
    try {
      const fetched = await safeFetchUrl(inputText);
      effectiveInputText = `Webpage Title: "${fetched.title}"\nURL: ${fetched.finalUrl}\nContent excerpt: ${fetched.extractedText}`;
    } catch (err: any) {
      throw new Error(`Failed to safely fetch link: ${err.message}`);
    }
  }

  let rawJsonText: string | null = null;
  let lastError: Error | null = null;

  // 1. Try Gemini models (Primary model + Fallback model)
  if (geminiKey) {
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.7-flash";
    const modelsToTry = [primaryModel, fallbackModel];

    const genAI = new GoogleGenerativeAI(geminiKey);

    for (const mName of modelsToTry) {
      try {
        const model = genAI.getGenerativeModel({
          model: mName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
          systemInstruction: SYSTEM_DECOMPOSITION_PROMPT,
        });

        const parts: any[] = [];
        if (imageBase64) {
          const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");
          parts.push({
            inlineData: {
              data: cleanBase64,
              mimeType: mimeType || "image/jpeg",
            },
          });
        }

        const promptText = `Input kind: ${inputKind}\n${
          effectiveInputText ? `Input content: "${effectiveInputText}"` : "Analyze this visual input."
        }\nReturn complete Deep Roots decomposition now. Ensure root.claimIds contains valid claim IDs from claims.`;
        parts.push(promptText);

        const result = await model.generateContent(parts);
        rawJsonText = result.response.text();
        if (rawJsonText) break; // Succeeded!
      } catch (err: any) {
        console.warn(`Gemini (${mName}) attempt error:`, err.message);
        lastError = err;
      }
    }
  }

  // 2. Try Anthropic Claude if available
  if (!rawJsonText && anthropicKey) {
    try {
      const anthropic = new Anthropic({ apiKey: anthropicKey });
      const modelName = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";

      const content: any[] = [];
      if (imageBase64) {
        const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");
        content.push({
          type: "image",
          source: {
            type: "base64",
            media_type: (mimeType as any) || "image/jpeg",
            data: cleanBase64,
          },
        });
      }

      content.push({
        type: "text",
        text: `Input kind: ${inputKind}\n${
          effectiveInputText ? `Input content: "${effectiveInputText}"` : "Analyze this visual input."
        }\nDecompose now into valid JSON only.`,
      });

      const response = await anthropic.messages.create({
        model: modelName,
        max_tokens: 3000,
        system: SYSTEM_DECOMPOSITION_PROMPT,
        messages: [{ role: "user", content }],
      });

      const block = response.content[0];
      if (block.type === "text") {
        rawJsonText = block.text;
      }
    } catch (err: any) {
      console.warn("Anthropic decomposition failed:", err.message);
      lastError = err;
    }
  }

  if (!rawJsonText) {
    throw new Error(
      lastError
        ? `Decomposition service temporarily unavailable: ${lastError.message}`
        : "AI provider credentials not configured on server. Please check GEMINI_API_KEY or ANTHROPIC_API_KEY."
    );
  }

  // Clean JSON string
  const cleaned = rawJsonText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch (parseErr) {
    throw new Error("AI returned malformed JSON response. Please retry.");
  }

  // Normalize structure without fabricating missing factual content
  const normalized = normalizeCardStructure(parsed, inputKind, effectiveInputText);

  // Validate with Zod
  const validated = RootsCardSchema.parse(normalized);
  return validated;
}

export async function deepenRabbitHole({
  parentCard,
  kind,
  targetComponent,
  questionText,
  currentDepth,
}: {
  parentCard: RootsCard;
  kind: "component" | "question";
  targetComponent?: string;
  questionText?: string;
  currentDepth: number;
}): Promise<RootsCard> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  const targetTopic = questionText || targetComponent || "Underlying mechanism";
  const prompt = `We are exploring a rabbit hole into "${parentCard.title}" (current depth ${currentDepth + 1} of 3).
Parent context:
- Parent title: ${parentCard.title}
- Parent root headline: ${parentCard.root.headline}
- Focus topic: ${kind === "component" ? `Component: ${targetComponent}` : `Question: ${questionText}`}

Decompose THIS specific sub-topic into its own complete child Roots Card. Keep it grounded in the parent context.
Focus on the deeper causal mechanism or hidden system. Return valid JSON only.`;

  let rawJsonText: string | null = null;
  let lastError: Error | null = null;

  if (geminiKey) {
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.7-flash";
    const modelsToTry = [primaryModel, fallbackModel];

    const genAI = new GoogleGenerativeAI(geminiKey);

    for (const mName of modelsToTry) {
      try {
        const model = genAI.getGenerativeModel({
          model: mName,
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
          systemInstruction: SYSTEM_DECOMPOSITION_PROMPT,
        });
        const result = await model.generateContent(prompt);
        rawJsonText = result.response.text();
        if (rawJsonText) break;
      } catch (err: any) {
        lastError = err;
      }
    }
  }

  if (!rawJsonText && anthropicKey) {
    try {
      const anthropic = new Anthropic({ apiKey: anthropicKey });
      const response = await anthropic.messages.create({
        model: process.env.ANTHROPIC_HAIKU_MODEL || "claude-haiku-4-5-20251001",
        max_tokens: 2500,
        system: SYSTEM_DECOMPOSITION_PROMPT,
        messages: [{ role: "user", content: prompt }],
      });
      const block = response.content[0];
      if (block.type === "text") rawJsonText = block.text;
    } catch (err: any) {
      lastError = err;
    }
  }

  if (!rawJsonText) {
    throw new Error(
      lastError
        ? `Unable to deepen rabbit hole: ${lastError.message}`
        : "AI service credentials missing."
    );
  }

  const cleaned = rawJsonText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned);
  const normalized = normalizeCardStructure(parsed, "question", targetTopic);
  return RootsCardSchema.parse(normalized);
}
