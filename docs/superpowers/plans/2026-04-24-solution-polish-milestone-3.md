# Solution Finalization — Milestone 3 (PDF + Polish) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the final brief export format (PDF via the native browser print dialog) and smooth the rough edges — loading skeletons, error states, regenerate confirmations polish, and an end-to-end manual QA pass on 3 real projects.

**Architecture:** Add two pure functions to `src/lib/export.ts`: `generateBriefPDFHTML(brief, projectName)` and `exportBriefAsPDF(brief, projectName)`. Wire a "Save as PDF" button into `BriefPreview`'s toolbar. Add loading skeletons in `BriefPreview` and `ScopingWizard` when their parent marks them as "generating" for the first time. Verify the error banners (already added in M1/M2) look polished.

**Tech Stack:** Next.js 16, React 19, Vitest, native `window.print()` API (no new deps). Reuses the existing `generatePDFHTML`/`exportAsPDF` pattern.

**Spec:** `docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md` (§11.3 Brief PDF, §14 Milestone 3).

**Dependencies:** Milestones 1 and 2 must be merged. This milestone adds no new types, no routes, no store actions.

---

## Conventions

- cwd: `/Users/bacary.mbaye/Documents/iceberg-main`.
- Branch: `research-v2`.
- Each task ends with a commit.
- No Gemini calls added in M3.

---

## Task 1: Add `generateBriefPDFHTML` + `exportBriefAsPDF` to `src/lib/export.ts`

**Files:**
- Modify: `src/lib/export.ts`
- Modify: `src/lib/export.test.ts` (extend with PDF HTML tests)

The approach mirrors the existing `generatePDFHTML(doc: Document)` function: build a styled standalone HTML document, open a new window, call `window.print()`. The user picks "Save as PDF" from the print dialog.

- [ ] **Step 1: Add failing tests for `generateBriefPDFHTML`**

Append to `src/lib/export.test.ts`:
```ts
import { generateBriefPDFHTML } from "./export";
import type { Brief } from "@/types";

const mockBrief: Brief = {
  id: "brief_1",
  projectId: "proj_1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  executiveSummary: "A lean summary.",
  personas: [
    { name: "Nina", description: "Newbie", quote: "help", painPoints: ["confused"], goals: ["safe"] },
  ],
  problemEvidence: {
    problem: "Setup confusion",
    intensity: 8,
    mentions: 42,
    quote: "I don't know where to start",
    sources: 7,
  },
  solutionOverview: "A guided widget.",
  mvpFeatures: [
    { id: "f1", title: "Brand picker", priority: "P0", description: "Pick a brand" },
    { id: "f2", title: "Tracking", priority: "P1", description: "Track setup" },
  ],
  userFlows: [{ name: "Setup", steps: ["one", "two"] }],
  techStack: {
    frontend: "Next.js",
    backend: "Next.js",
    database: "Postgres",
    hosting: "Vercel",
    thirdPartyApis: ["Stripe"],
    reasoning: "Lean",
  },
  markdown: "# Ledger — Build Brief\n...",
};

describe("generateBriefPDFHTML", () => {
  it("produces a standalone HTML document", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<html>");
    expect(html).toContain("</html>");
  });

  it("includes all 7 sections as <h2> headings", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("Executive Summary");
    expect(html).toContain("Personas");
    expect(html).toContain("Problem Evidence");
    expect(html).toContain("Solution Overview");
    expect(html).toContain("MVP Features");
    expect(html).toContain("User Flows");
    expect(html).toContain("Tech Stack");
  });

  it("includes project name in the <title> and <h1>", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("<title>Ledger Helper — Build Brief</title>");
    expect(html).toMatch(/<h1[^>]*>Ledger Helper/);
  });

  it.each([
    ["persona.name", (b: Brief, v: string): Brief => ({ ...b, personas: [{ ...b.personas[0], name: v }] })],
    ["persona.description", (b, v) => ({ ...b, personas: [{ ...b.personas[0], description: v }] })],
    ["persona.quote", (b, v) => ({ ...b, personas: [{ ...b.personas[0], quote: v }] })],
    ["persona.painPoints[0]", (b, v) => ({ ...b, personas: [{ ...b.personas[0], painPoints: [v] }] })],
    ["persona.goals[0]", (b, v) => ({ ...b, personas: [{ ...b.personas[0], goals: [v] }] })],
    ["executiveSummary", (b, v) => ({ ...b, executiveSummary: v })],
    ["solutionOverview", (b, v) => ({ ...b, solutionOverview: v })],
    ["problemEvidence.problem", (b, v) => ({ ...b, problemEvidence: { ...b.problemEvidence, problem: v } })],
    ["problemEvidence.quote", (b, v) => ({ ...b, problemEvidence: { ...b.problemEvidence, quote: v } })],
    ["mvpFeatures[0].title", (b, v) => ({ ...b, mvpFeatures: [{ ...b.mvpFeatures[0], title: v }] })],
    ["mvpFeatures[0].description", (b, v) => ({ ...b, mvpFeatures: [{ ...b.mvpFeatures[0], description: v }] })],
    ["userFlows[0].name", (b, v) => ({ ...b, userFlows: [{ ...b.userFlows[0], name: v }] })],
    ["userFlows[0].steps[0]", (b, v) => ({ ...b, userFlows: [{ ...b.userFlows[0], steps: [v] }] })],
    ["techStack.frontend", (b, v) => ({ ...b, techStack: { ...b.techStack, frontend: v } })],
    ["techStack.backend", (b, v) => ({ ...b, techStack: { ...b.techStack, backend: v } })],
    ["techStack.database", (b, v) => ({ ...b, techStack: { ...b.techStack, database: v } })],
    ["techStack.hosting", (b, v) => ({ ...b, techStack: { ...b.techStack, hosting: v } })],
    ["techStack.thirdPartyApis[0]", (b, v) => ({ ...b, techStack: { ...b.techStack, thirdPartyApis: [v] } })],
    ["techStack.reasoning", (b, v) => ({ ...b, techStack: { ...b.techStack, reasoning: v } })],
    ["projectName (passed arg)", (b) => b],
  ])("escapes HTML in field %s (XSS defense in depth)", (field, mutate) => {
    const payload = "<script>alert('xss')</script>";
    const modified = mutate(mockBrief, payload);
    const name = field === "projectName (passed arg)" ? payload : "Ledger Helper";
    const html = generateBriefPDFHTML(modified, name);
    expect(html).not.toMatch(/<script[^>]*>alert/i);
    expect(html).toContain("&lt;script&gt;");
  });

  it("groups MVP features by priority", () => {
    const html = generateBriefPDFHTML(mockBrief, "P");
    const p0Idx = html.indexOf("P0");
    const p1Idx = html.indexOf("P1");
    expect(p0Idx).toBeGreaterThan(-1);
    expect(p1Idx).toBeGreaterThan(p0Idx);
  });
});
```

- [ ] **Step 2: Run tests — expect fail**

Run: `npm test -- export.test.ts`
Expected: FAIL (`generateBriefPDFHTML` not exported).

- [ ] **Step 3: Implement the PDF HTML generator**

Append to `src/lib/export.ts`:
```ts
import type { Brief } from "@/types";

function escapeBriefHTML(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function generateBriefPDFHTML(brief: Brief, projectName: string): string {
  const esc = escapeBriefHTML;
  const name = esc(projectName);
  const gen = new Date(brief.generatedAt).toLocaleString();

  const personasHTML = brief.personas
    .map(
      (p) => `
    <div class="persona">
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.description)}</p>
      ${p.quote ? `<blockquote>"${esc(p.quote)}"</blockquote>` : ""}
      ${p.painPoints.length > 0 ? `<p><strong>Pain points:</strong></p><ul>${p.painPoints.map((pp) => `<li>${esc(pp)}</li>`).join("")}</ul>` : ""}
      ${p.goals.length > 0 ? `<p><strong>Goals:</strong></p><ul>${p.goals.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>` : ""}
    </div>`,
    )
    .join("");

  const byPriority: Record<"P0" | "P1" | "P2", typeof brief.mvpFeatures> = {
    P0: [],
    P1: [],
    P2: [],
  };
  for (const f of brief.mvpFeatures) byPriority[f.priority].push(f);
  const priorityLabels = {
    P0: "P0 — Critical",
    P1: "P1 — Important",
    P2: "P2 — Nice to have",
  };
  const mvpHTML = (["P0", "P1", "P2"] as const)
    .filter((k) => byPriority[k].length > 0)
    .map(
      (k) => `
    <div class="priority-group">
      <h3>${priorityLabels[k]}</h3>
      <ul>
        ${byPriority[k].map((f) => `<li><strong>${esc(f.title)}</strong>: ${esc(f.description)}</li>`).join("")}
      </ul>
    </div>`,
    )
    .join("");

  const flowsHTML = brief.userFlows
    .map(
      (flow) => `
    <div class="flow">
      <h3>${esc(flow.name)}</h3>
      <ol>
        ${flow.steps.map((s) => `<li>${esc(s)}</li>`).join("")}
      </ol>
    </div>`,
    )
    .join("");

  const stack = brief.techStack;
  const apis = stack.thirdPartyApis.length > 0
    ? `<li><strong>Third-party APIs:</strong> ${stack.thirdPartyApis.map(esc).join(", ")}</li>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${name} — Build Brief</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 14px; line-height: 1.6; color: #1a1a1a;
    padding: 40px; max-width: 800px; margin: 0 auto;
  }
  .header { border-bottom: 2px solid #e5e5e5; padding-bottom: 24px; margin-bottom: 32px; }
  .header h1 { font-size: 28px; font-weight: 700; color: #111; margin-bottom: 8px; }
  .header .subtitle { font-size: 14px; color: #666; }
  .header .date { font-size: 12px; color: #999; margin-top: 4px; }
  h2 {
    font-size: 18px; font-weight: 600; color: #333;
    margin: 24px 0 12px; padding-bottom: 8px;
    border-bottom: 1px solid #eee;
  }
  h3 { font-size: 14px; font-weight: 600; color: #444; margin: 12px 0 6px; }
  p { color: #555; margin-bottom: 8px; }
  ul, ol { margin: 6px 0 10px 20px; }
  li { color: #555; margin-bottom: 4px; }
  blockquote {
    border-left: 3px solid #10b981;
    padding: 6px 12px; margin: 6px 0;
    font-style: italic; color: #555;
    background: #f7fefc;
  }
  .persona, .flow, .priority-group { margin-bottom: 14px; }
  .footer {
    margin-top: 40px; padding-top: 20px;
    border-top: 1px solid #eee;
    font-size: 11px; color: #999; text-align: center;
  }
  @media print {
    body { padding: 20px; }
    h2 { page-break-after: avoid; }
    .persona, .flow, .priority-group { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="header">
    <h1>${name}</h1>
    <div class="subtitle">Build Brief</div>
    <div class="date">Generated on ${esc(gen)}</div>
  </div>

  <h2>Executive Summary</h2>
  <p>${esc(brief.executiveSummary)}</p>

  <h2>Personas</h2>
  ${personasHTML || "<p><em>No personas identified.</em></p>"}

  <h2>Problem Evidence</h2>
  <p><strong>Problem:</strong> ${esc(brief.problemEvidence.problem)}</p>
  <ul>
    <li><strong>Intensity:</strong> ${brief.problemEvidence.intensity}/10</li>
    <li><strong>Mentions:</strong> ${brief.problemEvidence.mentions}</li>
    <li><strong>Sources:</strong> ${brief.problemEvidence.sources}</li>
  </ul>
  ${brief.problemEvidence.quote ? `<blockquote>"${esc(brief.problemEvidence.quote)}"</blockquote>` : ""}

  <h2>Solution Overview</h2>
  <p>${esc(brief.solutionOverview).replace(/\n/g, "<br/>")}</p>

  <h2>MVP Features</h2>
  ${mvpHTML || "<p><em>No features.</em></p>"}

  <h2>User Flows</h2>
  ${flowsHTML || "<p><em>No flows.</em></p>"}

  <h2>Tech Stack</h2>
  <ul>
    <li><strong>Frontend:</strong> ${esc(stack.frontend)}</li>
    <li><strong>Backend:</strong> ${esc(stack.backend)}</li>
    <li><strong>Database:</strong> ${esc(stack.database)}</li>
    <li><strong>Hosting:</strong> ${esc(stack.hosting)}</li>
    ${apis}
  </ul>
  <p><strong>Rationale:</strong> ${esc(stack.reasoning)}</p>

  <div class="footer">Generated by Iceberg — Problem Discovery Platform</div>
</body>
</html>`;
}

export function exportBriefAsPDF(brief: Brief, projectName: string) {
  const html = generateBriefPDFHTML(brief, projectName);
  const win = window.open("", "_blank");
  if (!win) {
    alert("Pop-up blocked — please allow pop-ups to export the brief as PDF.");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.onload = () => {
    setTimeout(() => win.print(), 300);
  };
}
```

> Note: the existing `escapeHTML` function (used by `generatePDFHTML`) is scoped locally; we duplicate as `escapeBriefHTML` to avoid cross-module coupling changes. If you prefer, export the existing one and reuse — just update the imports accordingly.

- [ ] **Step 4: Run tests**

Run: `npm test -- export.test.ts`
Expected: previous tests still pass + 5 new tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/export.ts src/lib/export.test.ts
git commit -m "feat(solution-polish): add generateBriefPDFHTML + exportBriefAsPDF"
```

---

## Task 2: Add "Save as PDF" button to `<BriefPreview>`

**Files:**
- Modify: `src/components/chat/brief-preview.tsx`

- [ ] **Step 1: Update the toolbar**

In `src/components/chat/brief-preview.tsx`, find the toolbar block (around the `Copy` and `Download .md` buttons). Add a third button:

```tsx
        <button
          onClick={() => exportBriefAsPDF(brief, projectName)}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors flex items-center gap-1"
        >
          <Icons.document className="w-3 h-3" />
          Save as PDF
        </button>
```

And update the import at the top of the file:

```tsx
import { copyToClipboard, downloadFile, exportBriefAsPDF } from "@/lib/export";
```

- [ ] **Step 2: TypeScript check + manual smoke**

Run: `npx tsc --noEmit`
Expected: no errors.

Start dev server. Open a project with a generated brief. Click **Save as PDF** — a new browser tab opens with the styled brief, then the native print dialog appears. Select "Save as PDF" as the destination and save. Verify the PDF contains all 7 sections with proper formatting.

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/brief-preview.tsx
git commit -m "feat(solution-polish): wire Save-as-PDF button into BriefPreview"
```

---

## Task 3: Loading skeletons for initial generation

**Files:**
- Modify: `src/components/chat/chat-panel.tsx`

When the user clicks a CTA in `SolutionFinale`, the CTA already shows a spinner (added in M1/M2). But the area below is empty until the API returns. Add a lightweight skeleton while `isGenerating` is active and there's no artifact yet.

- [ ] **Step 1: Add the skeleton component inline in `ChatPanel`**

Inside `src/components/chat/chat-panel.tsx`, before the `ChatPanel` default export, add a small inline component:

```tsx
function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div className="bg-surface border border-line rounded-2xl p-6 animate-pulse">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-5 h-5 rounded-full bg-bg-secondary" />
        <div className="h-4 w-48 rounded bg-bg-secondary" />
      </div>
      <div className="space-y-2">
        <div className="h-3 w-3/4 rounded bg-bg-secondary" />
        <div className="h-3 w-full rounded bg-bg-secondary" />
        <div className="h-3 w-5/6 rounded bg-bg-secondary" />
      </div>
      <p className="text-xs text-fg-muted mt-4">{label}</p>
    </div>
  );
}
```

- [ ] **Step 2: Render the skeleton in the solution finalization block**

Update the JSX added in M1 Task 7 + M2 Task 8 to include the skeletons:

```tsx
  {showSolutionFinale && (
    <div className="p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <SolutionFinale
          hasBrief={!!brief}
          hasBacklog={!!backlog}
          isGenerating={isGenerating}
          onGenerateBrief={handleGenerateBrief}
          onGenerateBacklog={handleGenerateBacklog}
          briefGeneratedAt={brief?.generatedAt}
          backlogGeneratedAt={backlog?.generatedAt}
        />
        {briefError && (
          <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm flex items-center justify-between">
            <span>{briefError}</span>
            <button onClick={handleGenerateBrief} className="underline font-medium">Retry</button>
          </div>
        )}
        {backlogError && (
          <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm flex items-center justify-between">
            <span>{backlogError}</span>
            <button onClick={handleGenerateBacklog} className="underline font-medium">Retry</button>
          </div>
        )}
        {isGenerating === "brief" && !brief && (
          <LoadingSkeleton label="Generating your build brief… this takes about 15 seconds." />
        )}
        {isGenerating === "backlog" && !backlog && (
          <LoadingSkeleton label="Drafting user stories from your MVP features…" />
        )}
        {brief && project && (
          <BriefPreview
            brief={brief}
            projectName={project.name}
            onRegenerate={handleRegenerateBrief}
            isRegenerating={isGenerating === "brief"}
          />
        )}
        {backlog && project && (
          <ScopingWizard
            backlog={backlog}
            projectName={project.name}
            projectId={project.id}
            onUpdateStory={updateStory}
            onSplitStory={splitStory}
            onDeleteStory={deleteStory}
            onRegenerateBacklog={handleRegenerateBacklog}
            productSpecForRefine={project.productSpec}
            isRegenerating={isGenerating === "backlog"}
          />
        )}
      </div>
    </div>
  )}
```

- [ ] **Step 3: TS check + smoke**

Run: `npx tsc --noEmit`
Expected: no errors.

Start dev server, click "Export Build Brief" on a clean project — the skeleton should appear immediately, then swap out for the rendered brief after generation.

- [ ] **Step 4: Commit**

```bash
git add src/components/chat/chat-panel.tsx
git commit -m "feat(solution-polish): add loading skeletons + retry on errors during solution finalization"
```

---

## Task 4: Manual QA pass on 3 real projects

**Files:**
- Create: `docs/solution-finalization/qa-pass-m3.md`

- [ ] **Step 1: Prepare 3 test scenarios**

Pick 3 distinct project types to cover breadth. Suggested scenarios:

1. **B2C with strong research** — project like "Crypto newbies buying their first hardware wallet" with a completed research report + selected problem.
2. **B2B with weaker research signal** — project like "SaaS onboarding for HR teams" with a lighter research signal (fewer sources).
3. **Project without research (legacy or skipped)** — create a fresh project, fast-forward the solution state programmatically or manually complete the 5 levels, then test the brief and scoping with no research report attached.

- [ ] **Step 2: For each scenario, run this checklist**

Save findings in `docs/solution-finalization/qa-pass-m3.md`:
```markdown
# Solution Finalization — Milestone 3 QA Pass

## Scenario 1: [Project name]

- [ ] Solution phase reaches `isComplete === true`.
- [ ] `SolutionFinale` card appears in the chat under the last message.
- [ ] Click **Export Build Brief** → spinner in CTA → skeleton appears below → brief renders in ~15s.
- [ ] Brief contains all 7 sections with non-generic content.
- [ ] Personas reference quotes from research (if research present).
- [ ] Click **Copy** → clipboard contains the markdown (paste into a scratch editor to verify).
- [ ] Click **Download .md** → file downloads, opens in any markdown viewer.
- [ ] Click **Save as PDF** → new tab opens with styled layout, print dialog appears, "Save as PDF" option produces a valid PDF.
- [ ] `SolutionFinale` transitions from "both missing" to "backlog missing" layout.
- [ ] Click **Enter Scoping Mode** → spinner → skeleton → backlog renders.
- [ ] Wizard mode: navigate 3 stories, edit a title inline, edit a Given field, verify persistence after a page reload.
- [ ] Click **Regen AC** on one story → new AC appear, story ID stable.
- [ ] Click **Split** → 2 new stories replace original, total count +1.
- [ ] Click **Delete** on one story → removed from backlog, total -1.
- [ ] Switch to **Table** mode → all stories visible, click a title → jumps back to wizard on that story.
- [ ] Click **Export .md** in scoping → file downloads with stories grouped by priority and checkboxes intact.
- [ ] Click **Regenerate** on the brief → confirmation dialog → confirm → new brief replaces old.

## Scenario 2: [Project name]
(same checklist)

## Scenario 3: [Project name]
(same checklist)

## Summary

- **Pass count:** X/Y
- **Issues found:** list any P0-P2 issues with screenshots / steps to reproduce
```

- [ ] **Step 3: If any P0 issues are found, create follow-up tasks**

File bugs at the bottom of the QA doc with severity tags. Only P0 blockers should prevent closing M3.

- [ ] **Step 4: Commit**

```bash
git add docs/solution-finalization/qa-pass-m3.md
git commit -m "docs(solution-polish): M3 QA pass results"
```

---

## Task 5: Final status doc

**Files:**
- Create: `docs/solution-finalization/milestone-3-done.md`

- [ ] **Step 1: Write the status doc**

```markdown
# Solution Finalization — Milestone 3 Status

## Shipped in M3

- `generateBriefPDFHTML(brief, projectName)` + `exportBriefAsPDF(brief, projectName)` in `src/lib/export.ts`, following the existing `generatePDFHTML` / `exportAsPDF` print-dialog pattern.
- "Save as PDF" button in `BriefPreview` toolbar.
- Loading skeletons in `ChatPanel` for initial brief and backlog generation.
- Error banners with inline Retry button for both brief and backlog failures.
- Manual QA pass across 3 scenarios (see `qa-pass-m3.md`).

## Spec coverage (across M1 + M2 + M3)

- SC1 — SolutionFinale appears when Level 5 is complete ✓
- SC2 — Brief generation < 15s, rendered inline + Document Panel ✓
- SC3 — Brief exports: Markdown in-app ✓, download .md ✓, copy to clipboard ✓, PDF via print dialog ✓
- SC4 — Scoping generation < 20s, returns 5-15 stories ✓
- SC5 — ScopingWizard with wizard + table views, inline edits persist on blur ✓
- SC6 — Regenerate single story AC, split into 2, delete ✓
- SC7 — Backlog markdown export grouped by priority ✓
- SC8 — Both artifacts persist in localStorage and survive reload ✓
- SC9 — Regenerate soft confirmation dialogs for both ✓
- SC10 — Brief generator reads research from legacy `researchReport` OR v2 `researchRuns[0].report` ✓

## No new dependencies

`package.json` is unchanged throughout M1-M3. All PDF generation uses the native browser print dialog.

## How to verify

1. `npm test` → all tests pass (≥ 33 tests total).
2. `npx tsc --noEmit` → clean.
3. Manual QA: see `docs/solution-finalization/qa-pass-m3.md` for the 3-scenario checklist.
```

- [ ] **Step 2: Commit**

```bash
git add docs/solution-finalization/milestone-3-done.md
git commit -m "docs(solution-polish): M3 final status doc"
```

---

## Final Verification (M3)

- [ ] `npm test` — all tests pass, no regression on M1/M2 tests.
- [ ] `npx tsc --noEmit` — clean.
- [ ] `package.json` diff between M1 start and M3 end shows **no new dependencies**.
- [ ] The 3-scenario QA pass in `qa-pass-m3.md` shows ≥ 95% pass rate, no P0 issues open.
- [ ] `SolutionFinale` + `BriefPreview` + `ScopingWizard` all survive a full page reload and restore state correctly from localStorage.

---

## Self-Review Check

- **Spec coverage:** all SC1-SC10 met (see status doc). No gaps.
- **Placeholder scan:** no TBDs in any code step.
- **Type consistency:** `Brief` fields used in `generateBriefPDFHTML` match the type definition. Priority labels in the PDF generator match those in `backlogToMarkdown` and `serializeBriefToMarkdown`.
- **No new deps:** verified explicitly in Task 5 status doc.

No gaps block M3 completion.
