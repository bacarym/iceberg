import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatMessage } from "./chat-message";

describe("<ChatMessage> formatting", () => {
  it("renders titles and labels without markdown tags", () => {
    render(
      <ChatMessage
        message={{
          id: "msg-format",
          role: "assistant",
          content: `# 22. Confidentialité, données locales et suppression
\`\`\`text
Purpose :
Permettre à l’utilisateur de comprendre ce qui est local.
\`\`\``,
          timestamp: new Date(),
          phase: "solution",
        }}
      />,
    );

    const copy = screen.getByText(
      "22. Confidentialité, données locales et suppression",
    );
    expect(copy.tagName).toBe("H3");
    expect(screen.getByText("Purpose")).toBeDefined();
    expect(screen.getByText("Permettre à l’utilisateur de comprendre ce qui est local.")).toBeDefined();
    expect(document.body.textContent).not.toContain("```");
    expect(document.body.textContent).not.toContain("# 22");
  });
});
