# Chat Image Analysis Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline. User authorized immediate implementation and skipped written-spec review. Do not commit unless asked.

**Goal:** Founders can attach screenshots in chat; the selected project model actually sees the pixels across Discover, Validate, Solution, Plan, Brief, and Scoping.

**Architecture:** Messages keep attachment metadata. Bytes live in IndexedDB (memory fallback in tests). The browser resolves the last 20 images to base64 before calling APIs. `callModelText` / `callModelJson` send Gemini `inline_data` and OpenAI Responses `input_image`.

**Tech Stack:** Next.js 16, React 19, Zustand persist, IndexedDB, existing Gemini/OpenAI client. No new npm dependency.

## Global Constraints

- English in code, comments, commits, tests, and user-facing UI copy
- `MAX_IMAGES_PER_MESSAGE = 10`, `MAX_RESEND_IMAGES = 20`
- Allowlist: `image/png`, `image/jpeg`, `image/webp`
- Never persist image bytes in `localStorage` key `iceberg-storage`
- Universal 20,000-token output cap unchanged; no cross-provider fallback
- Image-only send is allowed
- Paperclip sits left of `ProjectModelMenu`

---

### Task 1: Image helpers

**Files:**
- Create: `src/lib/chat-images/limits.ts`
- Create: `src/lib/chat-images/types.ts`
- Create: `src/lib/chat-images/collect.ts`
- Create: `src/lib/chat-images/validate.ts`
- Create: `src/lib/chat-images/store.ts`
- Create: `src/lib/chat-images/compress.ts`
- Create: `src/lib/chat-images/payload.ts`
- Create: `src/lib/chat-images/index.ts`
- Test: `src/lib/chat-images/*.test.ts`

**Produces:** `collectRecentAttachments`, `parseRequestImages`, `parseConversationMessages`, `putChatImage` / `getChatImages`, `attachmentsToModelImages`, `compressChatImage`

### Task 2: Types + multimodal client

**Files:**
- Modify: `src/types/index.ts` — `Message.attachments?: MessageAttachment[]`
- Modify: `src/lib/llm/client.ts` — `ModelMessage.images`, Gemini parts, OpenAI `input_image`, JSON + images
- Modify: `src/lib/research/research-llm-client.ts` — pass `images`
- Test: `src/lib/llm/client.test.ts`

**Produces:** Providers receive real image bytes. Empty text + images is a valid user turn.

### Task 3: Routes

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Modify: `src/app/api/solution/analyze/route.ts`
- Modify: `src/app/api/research/plan/route.ts`
- Modify: `src/lib/research/planner.ts`
- Modify: `src/app/api/solution/brief/route.ts`
- Modify: `src/app/api/solution/scoping/route.ts`
- Modify: `src/app/api/solution/scoping/refine/route.ts`
- Tests beside each route / planner

**Produces:** 400 on bad images; valid images forwarded to the model client.

### Task 4: Store + auto-actions

**Files:**
- Modify: `src/store/project-store.ts`
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `src/components/chat/scoping-wizard.tsx`
- Test: `src/store/project-store.test.ts`

**Produces:** `processUserMessage(content, attachments?)`, `prepareChatRetry()` returns `{ content, attachments }`, plan/brief/scoping/refine send last 20 images.

### Task 5: Composer + bubbles

**Files:**
- Modify: `src/components/ui/icons.tsx` — `Paperclip`
- Modify: `src/components/chat/chat-input.tsx`
- Modify: `src/components/chat/chat-message.tsx`
- Create: `src/components/chat/chat-image-thumbs.tsx`
- Tests for input attach / paste / 10-cap and retry restore

**Produces:** Attach, paste, drop, thumbnails, lightbox, image-only send.
