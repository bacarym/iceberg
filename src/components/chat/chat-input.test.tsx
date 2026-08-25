import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetChatImageStoreForTests } from "@/lib/chat-images";
import { ChatInput } from "./chat-input";

vi.mock("@/lib/chat-images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat-images")>();
  return {
    ...actual,
    compressChatImage: vi.fn(async (file: File) => ({
      bytes: await file.arrayBuffer(),
      mimeType: file.type === "image/jpeg" ? "image/jpeg" : "image/png",
      name: file.name,
    })),
  };
});

function assignFiles(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", {
    configurable: true,
    value: files,
  });
  fireEvent.change(input);
}

describe("<ChatInput>", () => {
  beforeEach(() => {
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:preview");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
  });

  afterEach(() => {
    resetChatImageStoreForTests();
  });

  it("keeps a retry draft while exposing the current project model", () => {
    const onSend = vi.fn();
    const onModelChange = vi.fn();
    render(
      <ChatInput
        onSend={onSend}
        initialValue="Retry this request"
        autoFocus
        modelId="gpt-5.6-luna"
        onModelChange={onModelChange}
      />,
    );

    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Retry this request");
    expect(document.activeElement).toBe(textarea);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Model · GPT-5.6 Luna Max",
      }),
    );
    fireEvent.click(
      screen.getByRole("option", { name: "Gemini 3.6 Flash" }),
    );
    expect(onModelChange).toHaveBeenCalledWith("gemini-3.6-flash");

    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    expect(onSend).toHaveBeenCalledWith("Retry this request", undefined);
  });

  it("disables model changes while a message request is active", () => {
    render(
      <ChatInput
        onSend={vi.fn()}
        isLoading
        modelId="gemini-3.5-flash"
        onModelChange={vi.fn()}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.5 Flash",
    }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);

    fireEvent.click(trigger);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("sends an image-only message and rejects an 11th image", async () => {
    const onSend = vi.fn();
    const { container } = render(
      <ChatInput
        onSend={onSend}
        modelId="gpt-5.6-luna"
        onModelChange={vi.fn()}
      />,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const ten = Array.from({ length: 10 }, (_, index) =>
      new File(["png"], `shot-${index}.png`, { type: "image/png" }),
    );
    assignFiles(input, ten);

    await waitFor(() => {
      expect(screen.getByLabelText("Remove shot-0.png")).toBeTruthy();
    });

    assignFiles(input, [new File(["png"], "extra.png", { type: "image/png" })]);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        "You can attach up to 10 images.",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => {
      expect(onSend).toHaveBeenCalledWith(
        "",
        expect.arrayContaining([
          expect.objectContaining({ name: "shot-0.png", mimeType: "image/png" }),
        ]),
      );
    });
    expect(onSend.mock.calls[0][1]).toHaveLength(10);
  });

  it("rejects a gif from the file picker", async () => {
    const { container } = render(
      <ChatInput
        onSend={vi.fn()}
        modelId="gpt-5.6-luna"
        onModelChange={vi.fn()}
      />,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    assignFiles(input, [new File(["gif"], "anim.gif", { type: "image/gif" })]);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        "Use PNG, JPG, or WEBP images.",
      );
    });
  });
});
