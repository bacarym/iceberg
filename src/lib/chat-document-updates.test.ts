import { describe, expect, it } from "vitest";
import {
  lastUserMessageText,
  resolveChatDocuments,
  userAskedToSaveDocument,
} from "./chat-document-updates";

describe("userAskedToSaveDocument", () => {
  it("detects the French create-in-Solution request", () => {
    expect(
      userAskedToSaveDocument(
        "ok créé moi document dans la section solution avec l'ensemble des ecrans/prompts",
      ),
    ).toBe(true);
  });

  it("detects an English save-to-notes request", () => {
    expect(
      userAskedToSaveDocument("Save this as a document in Notes"),
    ).toBe(true);
  });

  it("ignores ordinary chat that mentions a document", () => {
    expect(
      userAskedToSaveDocument("The research document already covers ghosting."),
    ).toBe(false);
  });
});

describe("resolveChatDocuments", () => {
  it("saves a dumped spec when the user asked for a document card", () => {
    const result = resolveChatDocuments({
      userMessage:
        "ok créé moi document dans la section solution avec l'ensemble des ecrans/prompts",
      assistantMessage: `# Document Solution – Prompts fonctionnels des écrans

Ceci est le document pret a integrer.

## Prompt commun
Application iOS locale.`,
    });

    expect(result.message).toContain("C’est dans Notes");
    expect(result.message).not.toContain("Prompt commun");
    expect(result.documentUpdates).toHaveLength(1);
    expect(result.documentUpdates[0]?.title).toBe(
      "Document Solution – Prompts fonctionnels des écrans",
    );
    expect(String(result.documentUpdates[0]?.content[0]?.value)).toContain(
      "Prompt commun",
    );
  });

  it("prefers a structured document fence and keeps the short chat line", () => {
    const result = resolveChatDocuments({
      userMessage: "Create a document with the screen prompts",
      assistantMessage: `I'll add this to Notes.

\`\`\`document title="Screens & prompts"
# Onboarding
Ask the breakup date.
\`\`\``,
    });

    expect(result.message).toBe("I'll add this to Notes.");
    expect(result.documentUpdates[0]?.title).toBe("Screens & prompts");
    expect(String(result.documentUpdates[0]?.content[0]?.value)).toContain(
      "Onboarding",
    );
  });

  it("leaves a normal coaching reply in chat", () => {
    const result = resolveChatDocuments({
      userMessage: "Who pays for this?",
      assistantMessage: "Based on the research, I would start B2C.",
    });

    expect(result.message).toBe("Based on the research, I would start B2C.");
    expect(result.documentUpdates).toEqual([]);
  });
});

describe("lastUserMessageText", () => {
  it("returns the latest non-empty user turn", () => {
    expect(
      lastUserMessageText([
        { role: "user", content: "First" },
        { role: "assistant", content: "Ok" },
        { role: "user", content: "  " },
        { role: "user", content: "Create the document" },
      ]),
    ).toBe("Create the document");
  });
});
