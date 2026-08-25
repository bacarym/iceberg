# Chat Image Analysis — Design

**Date:** 2026-08-23  
**Status:** Approved in chat; implementation authorized immediately

## Goal

Let a founder attach screenshots (or other product images) in Iceberg chat
so the selected project model can see the pixels and give a concrete UI /
product opinion.

Images stay in the conversation. Later turns, research planning, Build Brief,
and Scoping can still see recent screenshots.

## Product behavior

1. Attach from a paperclip left of the project model menu, by `Cmd+V` /
   `Ctrl+V` paste, or by drag-and-drop on the composer.
2. A message may include **up to 10 images**. Image-only send is allowed.
3. Allowed types: PNG, JPG, WEBP. Other types show a clear error. No fake
   assistant message.
4. Images are compressed before storage (max edge 1600px) so they stay sharp
   enough for UI critique without bloating storage or provider payloads.
5. Chat bubbles show thumbnails. Clicking one opens the full image.
6. Images persist with the conversation (metadata in the project, bytes
   outside `localStorage`).
7. Later turns resend the last **20 images** of the project, attached to the
   messages they originally belonged to.
8. Automatic actions **Plan research**, **Build Brief**, **Scoping**, and
   story refine also receive those last 20 images.
9. Gemini and Luna receive real image bytes (`inline_data` / Responses
   `input_image`). Filenames alone are not enough.
10. The project model is unchanged. There is no cross-provider fallback.

## Limits

| Limit | Value |
|---|---|
| Images per message | 10 |
| Images resent per request | 20 |
| Allowed MIME types | `image/png`, `image/jpeg`, `image/webp` |
| Max original file | 8 MB |
| Max compressed file | 900 KB |
| Max edge after resize | 1600 px |

## Storage

- `Message.attachments` stores `{ id, mimeType, name }` only.
- Image bytes live in IndexedDB (`iceberg-chat-images`). Tests and
  environments without IndexedDB use an in-memory map.
- `iceberg-storage` (Zustand persist) must never contain image bytes.

## API contract

Chat / analyze messages:

```ts
{ role: "user" | "assistant"; content: string; images?: ModelImage[] }
```

Plan / brief / scoping / refine may also send top-level `images`.

```ts
type ModelImage = { mimeType: "image/png" | "image/jpeg" | "image/webp"; data: string }
```

`data` is raw base64 (no `data:` prefix). Invalid images return HTTP 400.

The browser resolves attachment IDs to base64 **before** `fetch`. The server
never receives IndexedDB IDs.

## Out of scope

- Auth, multi-user, or a backend database
- Video, PDF, or HEIC
- Automatic cross-provider fallback
- Sending image IDs to the server
