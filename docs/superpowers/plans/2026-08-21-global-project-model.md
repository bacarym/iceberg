# Global Project Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist one project-level model, default it to GPT-5.6 Luna Max, use it for every LLM call, and prevent partial responses with a universal 20,000-token output ceiling.

**Architecture:** Add a global model catalog and provider-neutral text/JSON client. Persist `modelId` on `Project`, pass it explicitly to every generation API, and keep `ResearchRun.modelId` as an immutable snapshot. Replace direct Gemini calls with the shared client and reject incomplete responses before they reach localStorage.

**Tech Stack:** Next.js 16, React 19, TypeScript, Zustand persist middleware, Gemini `generateContent`, OpenAI Responses API, Vitest, Testing Library, Tailwind CSS.

**Design:** `docs/superpowers/specs/2026-08-21-global-project-model-design.md`

**Commit policy:** This plan does not create local commits because the user did not explicitly request commits.

---

## File map

**Create**

- `src/lib/llm/models.ts` — application-wide model catalog and default.
- `src/lib/llm/client.ts` — provider-neutral text and JSON execution.
- `src/lib/llm/client.test.ts` — Gemini/OpenAI payload, retry, and truncation tests.
- `src/components/chat/project-model-menu.tsx` — compact composer model selector.
- `src/components/chat/project-model-menu.test.tsx` — keyboard and pointer behavior.
- `src/app/api/solution/analyze/route.test.ts` — long-output and provider regression tests.
- `src/app/api/solution/welcome/route.test.ts` — selected-model forwarding.
- `src/app/dashboard/page.test.tsx` — project creation with selected model.

**Modify**

- `src/lib/research/models.ts` — compatibility re-exports from the global catalog.
- `src/lib/research/models.test.ts` — Luna Max default and compatibility.
- `src/lib/research/research-llm-client.ts` — delegate JSON work to the global client.
- `src/lib/research/research-llm-client.test.ts` — enforce 20,000-token requests.
- `src/types/index.ts` — add `Project.modelId`.
- `src/store/project-store.ts` — create/update/read project model and forward it.
- `src/store/project-store.test.ts` — persistence, migration, and request payloads.
- `src/app/dashboard/page.tsx` — model selection in New Exploration.
- `src/components/chat/chat-input.tsx` — render the compact model menu.
- `src/components/chat/chat-panel.tsx` — use project model and remove duplicate research selector.
- `src/components/chat/chat-panel.research-model.test.tsx` — project model drives planning.
- `src/components/chat/research-model-selector.tsx` — consume global catalog for creation UI.
- `src/components/chat/research-model-selector.test.tsx` — Luna Max default label.
- `src/components/chat/scoping-wizard.tsx` — pass project model to refinement.
- `src/app/app/[projectId]/page.tsx` — include model in Solution welcome.
- `src/app/api/chat/route.ts` — use shared text client and validate `modelId`.
- `src/app/api/chat/route.test.ts` — selected provider and no-partial response.
- `src/app/api/research/plan/route.ts` — validate global model IDs.
- `src/app/api/research/run/route.ts` — resolve the new Luna default for legacy runs.
- `src/app/api/research/plan/route.test.ts` — global model allowlist.
- `src/app/api/research/run/route.test.ts` — immutable run snapshot.
- `src/app/api/solution/analyze/route.ts` — shared JSON + text calls.
- `src/app/api/solution/welcome/route.ts` — selected provider text call.
- `src/app/api/solution/brief/route.ts` — selected provider JSON call.
- `src/app/api/solution/brief/route.test.ts` — model validation and forwarding.
- `src/app/api/solution/scoping/route.ts` — selected provider JSON call.
- `src/app/api/solution/scoping/route.test.ts` — model validation and forwarding.
- `src/app/api/solution/scoping/refine/route.ts` — selected provider JSON call.
- `src/app/api/solution/scoping/refine/route.test.ts` — model validation and forwarding.
- `README.md`, `AGENTS.md`, `SETUP.md` — global model behavior and provider keys.

---

### Task 1: Global model catalog and project persistence

**Files:**
- Create: `src/lib/llm/models.ts`
- Modify: `src/lib/research/models.ts`
- Modify: `src/lib/research/models.test.ts`
- Modify: `src/types/index.ts`
- Modify: `src/store/project-store.ts`
- Modify: `src/store/project-store.test.ts`

- [ ] **Step 1: Write failing catalog and store tests**

Add assertions equivalent to:

```ts
expect(DEFAULT_APP_MODEL_ID).toBe("gpt-5.6-luna");
expect(getAppModel("gpt-5.6-luna").label).toBe("GPT-5.6 Luna Max");

const id = useProjectStore.getState().createProject(
  "Creator workflows",
  "gemini-3.5-flash",
);
expect(useProjectStore.getState().projects.find((p) => p.id === id)?.modelId)
  .toBe("gemini-3.5-flash");

useProjectStore.getState().setProjectModel("gpt-5.6-luna");
expect(useProjectStore.getState().getCurrentProject()?.modelId)
  .toBe("gpt-5.6-luna");
```

Also test that `resolveAppModelId(undefined)` returns Luna Max for legacy data.

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
npx vitest run src/lib/research/models.test.ts src/store/project-store.test.ts
```

Expected: failures for missing global catalog, new `createProject` argument, and store actions.

- [ ] **Step 3: Implement the catalog**

Create:

```ts
export type AppModelId =
  | "gemini-3.5-flash"
  | "gemini-3.6-flash"
  | "gpt-5.6-luna";

export const MAX_MODEL_OUTPUT_TOKENS = 20_000;
export const DEFAULT_APP_MODEL_ID: AppModelId = "gpt-5.6-luna";

export const APP_MODELS = [
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    provider: "gemini",
    description: "Fast and stable for everyday work.",
  },
  {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    provider: "gemini",
    description: "Balanced speed and quality.",
  },
  {
    id: "gpt-5.6-luna",
    label: "GPT-5.6 Luna Max",
    provider: "openai",
    description: "Maximum reasoning for complex work.",
    recommended: true,
    warning: "Higher latency",
  },
] as const;
```

Export `isAppModelId`, `resolveAppModelId`, and `getAppModel`. Make
`src/lib/research/models.ts` re-export compatibility aliases so existing
research code remains valid during migration.

- [ ] **Step 4: Persist the model on projects**

Add:

```ts
export interface Project {
  // Existing fields...
  modelId?: AppModelId;
}
```

Change the store contract to:

```ts
createProject: (name: string, modelId?: AppModelId) => string;
setProjectModel: (modelId: AppModelId) => void;
getProjectModel: () => AppModelId;
```

New projects store `resolveAppModelId(modelId)`. Legacy projects resolve at
read time without destructive migration.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run:

```bash
npx vitest run src/lib/research/models.test.ts src/store/project-store.test.ts
```

Expected: all tests pass.

---

### Task 2: Provider-neutral 20,000-token client

**Files:**
- Create: `src/lib/llm/client.ts`
- Create: `src/lib/llm/client.test.ts`
- Modify: `src/lib/research/research-llm-client.ts`
- Modify: `src/lib/research/research-llm-client.test.ts`

- [ ] **Step 1: Write failing provider tests**

Cover:

```ts
await callModelText({
  modelId: "gpt-5.6-luna",
  system: "You are concise.",
  messages: [{ role: "user", content: "Hello" }],
});
expect(openAiBody.max_output_tokens).toBe(20_000);
expect(openAiBody.reasoning).toEqual({ effort: "max" });

await callModelJson({
  modelId: "gemini-3.6-flash",
  prompt: "Return JSON",
  schemaName: "answer",
  schema: ANSWER_SCHEMA,
});
expect(geminiBody.generationConfig.maxOutputTokens).toBe(20_000);
```

Add incomplete-response cases:

- Gemini `finishReason: "MAX_TOKENS"` twice throws `ModelClientError("incomplete")`.
- OpenAI `status: "incomplete"` twice throws the same typed error.
- Partial text from either attempt is never returned.
- Missing provider key throws `configuration`.
- Unsupported model is rejected before fetch.

- [ ] **Step 2: Run tests and verify RED**

Run:

```bash
npx vitest run src/lib/llm/client.test.ts src/lib/research/research-llm-client.test.ts
```

Expected: missing module and old token-limit failures.

- [ ] **Step 3: Implement the shared contracts**

Use:

```ts
export interface ModelMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CallModelTextOptions {
  modelId: AppModelId;
  system?: string;
  prompt?: string;
  messages?: ModelMessage[];
  temperature?: number;
}

export interface CallModelJsonOptions extends CallModelTextOptions {
  schemaName: string;
  schema: Record<string, unknown>;
  validate?: (value: unknown) => boolean;
}

export class ModelClientError extends Error {
  constructor(
    message: string,
    readonly code:
      | "configuration"
      | "provider"
      | "invalid_output"
      | "incomplete"
      | "refusal",
  ) {
    super(message);
  }
}
```

Both providers must always receive `MAX_MODEL_OUTPUT_TOKENS`. Retry only
`incomplete` and `invalid_output`, once, with the same model and ceiling.

- [ ] **Step 4: Implement text and JSON provider adapters**

Gemini:

```ts
generationConfig: {
  temperature,
  maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
  responseMimeType: json ? "application/json" : "text/plain",
  ...(supportsDisabledThinking(modelId)
    ? { thinkingConfig: { thinkingBudget: 0 } }
    : {}),
}
```

OpenAI:

```ts
{
  model: modelId,
  input,
  store: false,
  reasoning: { effort: "max" },
  max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
  ...(json ? { text: { format: jsonSchemaFormat } } : {}),
}
```

Validate JSON locally for both providers. Never return candidate/output text
when provider completion metadata says incomplete.

- [ ] **Step 5: Delegate the research wrapper**

Keep `callResearchModel` and `ResearchModelError` as compatibility exports, but
implement them by calling `callModelJson` and mapping `ModelClientError`.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run:

```bash
npx vitest run src/lib/llm/client.test.ts src/lib/research/research-llm-client.test.ts
```

Expected: all tests pass with exactly 20,000 tokens in every provider payload.

---

### Task 3: Discover chat and Solution analysis

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Modify: `src/app/api/chat/route.test.ts`
- Modify: `src/app/api/solution/analyze/route.ts`
- Create: `src/app/api/solution/analyze/route.test.ts`
- Modify: `src/store/project-store.ts`
- Modify: `src/store/project-store.test.ts`

- [ ] **Step 1: Write failing route tests**

For `/api/chat`:

```ts
const res = await POST(makeRequest({
  modelId: "gpt-5.6-luna",
  phase: "ideation",
  messages: [{ role: "user", content: "Explore creator workflows" }],
}));
expect(openAiRequest.model).toBe("gpt-5.6-luna");
expect(openAiRequest.max_output_tokens).toBe(20_000);
```

For `/api/solution/analyze`, mock two successful provider calls and assert:

- first call requests JSON through the selected provider;
- second call requests text through the same provider;
- both use 20,000 tokens;
- repeated incomplete text returns HTTP 502 with no `message`;
- repeated incomplete JSON returns HTTP 502 instead of resetting Level 1;
- unsupported model returns HTTP 400.

- [ ] **Step 2: Run route tests and verify RED**

Run:

```bash
npx vitest run src/app/api/chat/route.test.ts src/app/api/solution/analyze/route.test.ts
```

Expected: hardcoded Gemini and truncation behavior fail the new assertions.

- [ ] **Step 3: Migrate `/api/chat`**

Add `modelId?: unknown` to the body. Resolve legacy missing IDs to Luna Max,
reject invalid explicit IDs, then call:

```ts
const message = await callModelText({
  modelId,
  system: systemWithContext,
  messages: conversationHistory.map(({ role, parts }) => ({
    role: role === "model" ? "assistant" : "user",
    content: parts[0].text,
  })),
  temperature: 0.7,
});
```

Remove the direct Gemini URL, local retry, and `GEMINI_MODEL` resolution.

- [ ] **Step 4: Migrate `/api/solution/analyze`**

Validate the model once. Replace analysis with `callModelJson` and define a
strict schema for the existing analysis object. Replace the conversation call
with `callModelText`. Map errors:

```ts
if (error instanceof ModelClientError) {
  const status = error.code === "configuration" ? 503 : 502;
  return NextResponse.json({ error: error.message }, { status });
}
```

Do not keep the parse-failure Level 1 fallback.

- [ ] **Step 5: Forward project model from the store**

Include `modelId: resolveAppModelId(currentProject.modelId)` in:

- `sendWelcomeMessage` → `/api/chat`
- non-Solution `processUserMessage` → `/api/chat`
- Solution `processUserMessage` → `/api/solution/analyze`

Keep the user's message and existing `finally { setLoading(false) }` behavior
when the route returns an error.

- [ ] **Step 6: Run route and store tests**

Run:

```bash
npx vitest run src/app/api/chat/route.test.ts src/app/api/solution/analyze/route.test.ts src/store/project-store.test.ts
```

Expected: all pass; no partial message can be persisted.

---

### Task 4: Solution welcome, brief, scoping, and refinement

**Files:**
- Modify: `src/app/api/solution/welcome/route.ts`
- Create: `src/app/api/solution/welcome/route.test.ts`
- Modify: `src/app/api/solution/brief/route.ts`
- Modify: `src/app/api/solution/brief/route.test.ts`
- Modify: `src/app/api/solution/scoping/route.ts`
- Modify: `src/app/api/solution/scoping/route.test.ts`
- Modify: `src/app/api/solution/scoping/refine/route.ts`
- Modify: `src/app/api/solution/scoping/refine/route.test.ts`
- Modify: `src/app/app/[projectId]/page.tsx`
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `src/components/chat/scoping-wizard.tsx`

- [ ] **Step 1: Write failing route forwarding tests**

For every route, send `modelId: "gpt-5.6-luna"` and assert the OpenAI provider
is called with `max_output_tokens: 20_000`. Send `modelId: "unknown"` and
expect HTTP 400.

For JSON routes, mock an invalid first response and valid retry; verify both
attempts stay on Luna Max and neither exceeds 20,000 tokens.

- [ ] **Step 2: Run tests and verify RED**

Run:

```bash
npx vitest run src/app/api/solution
```

Expected: routes still call `callGemini` and do not validate `modelId`.

- [ ] **Step 3: Replace direct Gemini calls**

Use `callModelText` for welcome and `callModelJson` for brief/scoping/refine.
Keep the existing domain parsers as defense-in-depth after schema validation.

Every route starts with:

```ts
const modelId = readRequestedModel(body.modelId);
if (!modelId.ok) {
  return NextResponse.json({ error: "Unsupported model" }, { status: 400 });
}
```

- [ ] **Step 4: Forward model from each UI caller**

Add the current project model to:

- Solution welcome in `src/app/app/[projectId]/page.tsx`
- Brief and backlog generation in `chat-panel.tsx`
- Story refinement in `scoping-wizard.tsx`

Pass `modelId` as a typed prop to `ScopingWizard`; do not read global store
state inside the child.

- [ ] **Step 5: Run all Solution route tests**

Run:

```bash
npx vitest run src/app/api/solution src/components/chat/scoping-wizard.test.tsx
```

Expected: all pass.

---

### Task 5: Project-creation and composer model UX

**Files:**
- Modify: `src/app/dashboard/page.tsx`
- Create: `src/app/dashboard/page.test.tsx`
- Create: `src/components/chat/project-model-menu.tsx`
- Create: `src/components/chat/project-model-menu.test.tsx`
- Modify: `src/components/chat/chat-input.tsx`
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `src/components/chat/research-model-selector.tsx`
- Modify: `src/components/chat/research-model-selector.test.tsx`
- Modify: `src/components/chat/chat-panel.research-model.test.tsx`

- [ ] **Step 1: Write failing UI tests**

Project creation:

```ts
expect(screen.getByLabelText("GPT-5.6 Luna Max")).toBeChecked();
await user.click(screen.getByLabelText("Gemini 3.6 Flash"));
await user.type(screen.getByLabelText("What problem are you exploring?"), "Test");
await user.click(screen.getByRole("button", { name: "Start exploring" }));
expect(createProject).toHaveBeenCalledWith("Test", "gemini-3.6-flash");
```

Composer:

```ts
await user.click(screen.getByRole("button", { name: /GPT-5.6 Luna Max/ }));
await user.click(screen.getByRole("option", { name: "Gemini 3.5 Flash" }));
expect(onModelChange).toHaveBeenCalledWith("gemini-3.5-flash");
```

Also test keyboard open/select/Escape, disabled state while sending, and the
current model label.

- [ ] **Step 2: Run UI tests and verify RED**

Run:

```bash
npx vitest run src/app/dashboard/page.test.tsx src/components/chat/project-model-menu.test.tsx src/components/chat/research-model-selector.test.tsx src/components/chat/chat-panel.research-model.test.tsx
```

Expected: missing creation and composer controls.

- [ ] **Step 3: Add model selection to New Exploration**

Use the existing card selector with global labels. Initialize:

```ts
const [newProjectModel, setNewProjectModel] =
  useState<AppModelId>(DEFAULT_APP_MODEL_ID);
```

Call `createProject(name, newProjectModel)` and reset to Luna Max after closing
or creating.

- [ ] **Step 4: Build the compact composer menu**

Implement an accessible listbox-style menu:

- button label: `Model · GPT-5.6 Luna Max`;
- options from `APP_MODELS`;
- selected check mark;
- closes on selection, Escape, and outside click;
- touch targets at least 40px high;
- responsive menu anchored above the composer.

- [ ] **Step 5: Connect the composer to project state**

Extend `ChatInput`:

```ts
modelId: AppModelId;
onModelChange: (modelId: AppModelId) => void;
```

In `ChatPanel`, pass `resolveAppModelId(project.modelId)` and
`setProjectModel`. Disable the menu while a message request is active so the
in-flight request remains deterministic.

- [ ] **Step 6: Remove the duplicate pre-research selector**

Delete `selectedResearchModel` local state and the large selector rendered
before planning. `generatePlan` reads the project model. Keep read-only run
badges in Plan and Running.

- [ ] **Step 7: Run UI tests and verify GREEN**

Run the same command from Step 2. Expected: all pass.

---

### Task 6: Research snapshot consistency and documentation

**Files:**
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `src/app/api/research/plan/route.ts`
- Modify: `src/app/api/research/run/route.ts`
- Modify: `src/app/api/research/plan/route.test.ts`
- Modify: `src/app/api/research/run/route.test.ts`
- Modify: `src/lib/research/planner.test.ts`
- Modify: `src/lib/research/synthesizer.test.ts`
- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify: `SETUP.md`

- [ ] **Step 1: Write failing snapshot tests**

Assert:

```ts
const run = await generatePlan({
  projectId: "p1",
  topic: "creator workflows",
  mode: "deep",
  modelId: "gpt-5.6-luna",
});
expect(run.modelId).toBe("gpt-5.6-luna");
```

Then change the project model in the UI/store and verify rerun/add-agent hooks
still use the persisted run model, while a new plan uses the updated model.

- [ ] **Step 2: Run research tests and verify RED where defaults changed**

Run:

```bash
npx vitest run src/app/api/research src/lib/research src/components/chat/chat-panel.research-model.test.tsx
```

Expected: legacy/default assertions still expect Gemini 3.6 or local selector
state.

- [ ] **Step 3: Migrate defaults and imports**

Use `resolveAppModelId` in API validation and run normalization. Preserve
explicit old run values. Missing run values now resolve to Luna Max.

Ensure the Plan request generated by `ChatPanel` always uses:

```ts
modelId: resolveAppModelId(getCurrentProject()?.modelId)
```

- [ ] **Step 4: Update documentation**

Document:

- one model per project;
- Luna Max default;
- composer selector behavior;
- active run immutability;
- `OPENAI_API_KEY` required for the default;
- universal 20,000-token ceiling;
- no automatic provider fallback.

- [ ] **Step 5: Run focused research tests**

Run the command from Step 2. Expected: all pass.

---

### Task 7: Full verification and QA report

**Files:**
- Update: `steps/step-03-execute.md`
- Update: `steps/step-04-verify.md`
- Create: `qa-reports/2026-08-21_HHMM_global-project-model.html`

- [ ] **Step 1: Run targeted static checks**

```bash
npx tsc --noEmit
npx eslint src/lib/llm src/lib/research src/store/project-store.ts src/app/api src/app/dashboard/page.tsx src/components/chat src/app/app/'[projectId]'/page.tsx
```

Expected: zero errors in changed files.

- [ ] **Step 2: Run focused and full tests**

```bash
npx vitest run src/lib/llm src/lib/research src/store src/app/api src/app/dashboard src/components/chat
npm test
```

Expected: all tests pass.

- [ ] **Step 3: Run production build**

```bash
npm run build
```

Expected: exit 0 and all application routes compile.

- [ ] **Step 4: Run security hygiene checks**

Confirm changed files contain:

- no API key literals;
- no `console.log`/`console.debug`;
- no TODO/FIXME/HACK markers;
- no provider response bodies exposed to clients;
- no silent model fallback.

- [ ] **Step 5: Execute QA Agent visual workflow**

Validate incrementally with dev-browser:

1. New Exploration defaults to GPT-5.6 Luna Max.
2. Another model can be selected before creation.
3. Composer displays the persisted model.
4. Composer model can be changed with pointer and keyboard.
5. A subsequent message uses the changed model.
6. Plan and Running show the immutable run snapshot.

Capture and individually review at:

- desktop 1440×900;
- tablet 768×1024;
- mobile 375×812.

Apply the seven-point visual checklist to every screenshot.

- [ ] **Step 6: Write the five-phase HTML QA report**

Include:

1. Phase 1 — Analysis and scope.
2. Phase 2 — Test plan.
3. Phase 3 — Explicit plan review.
4. Phase 4 — Per-test execution and visual verdicts.
5. Phase 5 — Final verdict and reviewer recommendations.

Print the absolute path before claiming completion.

- [ ] **Step 7: Return the mandatory verification summary**

```text
## Verification
- Typecheck: clean
- Lint: clean
- QA Agent: EXECUTED — pass/bugs found
- Files changed: [complete list]
```
