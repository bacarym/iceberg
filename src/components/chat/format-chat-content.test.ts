import { describe, expect, it } from "vitest";
import { parseChatContent, visibleChatText } from "./format-chat-content";

const SCREEN_SAMPLE = `# 22. Confidentialité, données locales et suppression
\`\`\`text
Conçois la description fonctionnelle de l’espace consacré aux données et à la confidentialité.

Purpose :
Permettre à l’utilisateur de comprendre ce qui est local, ce qui est envoyé et ce qui se passe s’il supprime l’application.

Entry :
Accès depuis les réglages ou depuis l’information de confidentialité.

Fonctionnement :
Expliquer que les réponses, émotions, notes, textes, lettres non
\`\`\``;

describe("parseChatContent", () => {
  it("hides heading hashes and text fences, keeping title / labels / paragraphs", () => {
    const blocks = parseChatContent(SCREEN_SAMPLE);
    const text = visibleChatText(blocks);

    expect(text).not.toContain("#");
    expect(text).not.toContain("```");
    expect(blocks[0]).toEqual({
      type: "heading",
      level: 1,
      text: "22. Confidentialité, données locales et suppression",
    });
    expect(blocks.map((block) => block.type)).toEqual([
      "heading",
      "paragraph",
      "label",
      "paragraph",
      "label",
      "paragraph",
      "label",
      "paragraph",
    ]);
    expect(
      blocks.filter((block) => block.type === "label").map((block) => block.text),
    ).toEqual(["Purpose", "Entry", "Fonctionnement"]);
  });

  it("keeps real code fences as code without showing backticks", () => {
    const blocks = parseChatContent("```json\n{\"ok\":true}\n```");
    expect(blocks).toEqual([{ type: "code", text: '{"ok":true}' }]);
    expect(visibleChatText(blocks)).not.toContain("```");
  });

  it("renders markdown lists and bold without leftover markers", () => {
    const blocks = parseChatContent("## Next\n- **Keep** local notes\n1. Delete the app");
    expect(blocks[0]).toEqual({ type: "heading", level: 2, text: "Next" });
    expect(blocks[1]).toEqual({
      type: "list",
      ordered: false,
      items: ["**Keep** local notes"],
    });
    expect(blocks[2]).toEqual({
      type: "list",
      ordered: true,
      items: ["Delete the app"],
    });
    expect(visibleChatText(blocks)).not.toMatch(/^#/m);
  });
});
