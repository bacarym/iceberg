import { generateId } from "@/lib/utils";
import type { DocumentContent } from "@/types";

export interface ChatDocumentUpdate {
  title: string;
  content: DocumentContent[];
}

const SAVE_VERB =
  /\b(create|save|add|put|write|make|draft|pin|cree|creer|ajoute|ajouter|mets|mettre|sauvegarde|sauvegarder|enregistre|enregistrer)\b/;
const DOC_NOUN =
  /\b(document|documents|note|notes|fiche|fiches|card|cards|carte|cartes)\b/;

export function foldChatText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, " ");
}

export function looksFrench(text: string): boolean {
  if (/[àâäéèêëïîôùûüç]/i.test(text)) return true;
  return /\b(le|la|les|un|une|des|dans|avec|moi|pour|cree|creer|ajoute|section|ecran|ecrans)\b/.test(
    foldChatText(text),
  );
}

export function userAskedToSaveDocument(userText: string): boolean {
  const text = foldChatText(userText);
  if (SAVE_VERB.test(text) && DOC_NOUN.test(text)) return true;
  if (
    /\b(document|fiche).{0,48}\b(solution|notes|validate|discover)\b/.test(text)
  ) {
    return true;
  }
  return (
    /\b(dans|in)\s+(la\s+)?(section\s+)?(solution|notes)\b/.test(text) &&
    DOC_NOUN.test(text)
  );
}

export function lastUserMessageText(
  messages: Array<{ role: string; content?: string }>,
): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "user" && message.content?.trim()) {
      return message.content;
    }
  }
  return "";
}

function titleFromMarkdown(text: string, fallback: string): string {
  const heading = text.match(/^#{1,3}\s+(.+)$/m);
  if (!heading) return fallback;
  const title = heading[1].replace(/[*_`]/g, "").trim();
  return title.slice(0, 80) || fallback;
}

function fallbackDocumentTitle(userText: string): string {
  const text = foldChatText(userText);
  if (/\b(ecran|ecrans|screen|screens|prompt|prompts)\b/.test(text)) {
    return looksFrench(userText) ? "Écrans et prompts" : "Screens & prompts";
  }
  return looksFrench(userText) ? "Notes Solution" : "Solution notes";
}

function confirmationMessage(titles: string[], french: boolean): string {
  const listed = titles.map((title) => `“${title}”`).join(french ? " et " : " and ");
  return french
    ? `C’est dans Notes : ${listed}. Ouvre Notes pour le lire.`
    : `Saved to Notes as ${listed}. Open Notes to read it.`;
}

function toUpdate(title: string, value: string): ChatDocumentUpdate | null {
  const trimmedTitle = title.trim();
  const trimmedValue = value.trim();
  if (!trimmedTitle || !trimmedValue) return null;
  return {
    title: trimmedTitle.slice(0, 80),
    content: [
      {
        id: generateId(),
        type: "text",
        value: trimmedValue,
      },
    ],
  };
}

function extractStructuredDocuments(message: string): {
  chat: string;
  updates: ChatDocumentUpdate[];
} {
  const updates: ChatDocumentUpdate[] = [];
  let chat = message;

  const patterns = [
    /```document(?:\s+title\s*=\s*"([^"]+)")?\s*\n([\s\S]*?)```/gi,
    /<<<DOCUMENT(?:\s+title="([^"]+)")?>>>\s*([\s\S]*?)<<<END DOCUMENT>>>/gi,
  ];

  for (const pattern of patterns) {
    chat = chat.replace(pattern, (_match, title: string | undefined, body: string) => {
      const update = toUpdate(
        title || titleFromMarkdown(body, "Notes"),
        body,
      );
      if (update) updates.push(update);
      return "";
    });
  }

  return { chat: chat.replace(/\n{3,}/g, "\n\n").trim(), updates };
}

export function resolveChatDocuments(input: {
  userMessage: string;
  assistantMessage: string;
}): { message: string; documentUpdates: ChatDocumentUpdate[] } {
  const assistantMessage = input.assistantMessage.trim();
  const structured = extractStructuredDocuments(assistantMessage);
  if (structured.updates.length > 0) {
    const titles = structured.updates.map((update) => update.title);
    return {
      message:
        structured.chat ||
        confirmationMessage(titles, looksFrench(input.userMessage)),
      documentUpdates: structured.updates,
    };
  }

  if (
    userAskedToSaveDocument(input.userMessage) &&
    assistantMessage.length >= 40
  ) {
    const title = titleFromMarkdown(
      assistantMessage,
      fallbackDocumentTitle(input.userMessage),
    );
    const update = toUpdate(title, assistantMessage);
    if (update) {
      return {
        message: confirmationMessage([title], looksFrench(input.userMessage)),
        documentUpdates: [update],
      };
    }
  }

  return { message: assistantMessage, documentUpdates: [] };
}

export const SAVE_DOCUMENT_PROMPT = `
## SAVING DOCUMENTS TO NOTES
When the user asks you to create, save, or add a document, note, or card (any language):
- Put the full document in a fenced block:
\`\`\`document title="Short title"
markdown body
\`\`\`
- Above the fence, write ONE short sentence saying it is now in Notes.
- Do not paste the full document in the chat sentence.
If they did not ask to save a document, do not use this fence.`;
