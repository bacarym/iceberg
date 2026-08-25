import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProjectModelMenu } from "./project-model-menu";

describe("<ProjectModelMenu>", () => {
  it("keeps the model accessible from a compact icon trigger", () => {
    render(
      <ProjectModelMenu
        modelId="gemini-3.6-flash"
        onModelChange={vi.fn()}
        compact
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.6 Flash",
    });

    expect(trigger.textContent).toContain("Model");
    fireEvent.click(trigger);
    expect(
      screen
        .getByRole("listbox", { name: "Choose project model" })
        .className,
    ).toContain("workspace-model-menu-compact");
  });

  it("shows the current model and selects another model by click", () => {
    const onModelChange = vi.fn();
    render(
      <ProjectModelMenu
        modelId="gemini-3.6-flash"
        onModelChange={onModelChange}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.6 Flash",
    });
    fireEvent.click(trigger);

    expect(
      screen.getByRole("option", { name: "Gemini 3.6 Flash" }).getAttribute(
        "aria-selected",
      ),
    ).toBe("true");
    fireEvent.click(
      screen.getByRole("option", { name: "Gemini 3.5 Flash" }),
    );

    expect(onModelChange).toHaveBeenCalledWith("gemini-3.5-flash");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it.each(["Enter", " ", "ArrowDown"])(
    "opens from the trigger with %s",
    (key) => {
      render(
        <ProjectModelMenu
          modelId="gpt-5.6-luna"
          onModelChange={vi.fn()}
        />,
      );
      const trigger = screen.getByRole("button", {
        name: "Model · GPT-5.6 Luna Max",
      });

      trigger.focus();
      fireEvent.keyDown(trigger, { key });

      expect(
        screen.getByRole("listbox", { name: "Choose project model" }),
      ).toBeDefined();
      expect(document.activeElement).toBe(
        screen.getByRole("option", { name: "GPT-5.6 Luna Max" }),
      );
    },
  );

  it("navigates options with arrows and selects with the keyboard", () => {
    const onModelChange = vi.fn();
    render(
      <ProjectModelMenu
        modelId="gpt-5.6-luna"
        onModelChange={onModelChange}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "Model · GPT-5.6 Luna Max",
    });

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const currentOption = screen.getByRole("option", {
      name: "GPT-5.6 Luna Max",
    });
    fireEvent.keyDown(currentOption, { key: "ArrowDown" });
    const nextOption = screen.getByRole("option", {
      name: "GPT-5.6 Luna Ultra",
    });
    expect(document.activeElement).toBe(nextOption);

    fireEvent.keyDown(nextOption, { key: "Enter" });
    expect(onModelChange).toHaveBeenCalledWith("gpt-5.6-luna-ultra");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Escape and restores focus to the trigger", () => {
    render(
      <ProjectModelMenu
        modelId="gemini-3.5-flash"
        onModelChange={vi.fn()}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.5 Flash",
    });

    fireEvent.click(trigger);
    const option = screen.getByRole("option", {
      name: "Gemini 3.5 Flash",
    });
    fireEvent.keyDown(option, { key: "Escape" });

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes when clicking outside", () => {
    render(
      <div>
        <ProjectModelMenu
          modelId="gemini-3.5-flash"
          onModelChange={vi.fn()}
        />
        <button type="button">Outside</button>
      </div>,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Model · Gemini 3.5 Flash",
      }),
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" }));

    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Tab without restoring focus to the trigger", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <ProjectModelMenu
          modelId="gemini-3.5-flash"
          onModelChange={vi.fn()}
        />
        <button type="button">After menu</button>
      </div>,
    );
    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.5 Flash",
    });

    await user.click(trigger);
    expect(document.activeElement).toBe(
      screen.getByRole("option", { name: "Gemini 3.5 Flash" }),
    );
    await user.tab();

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "After menu" }),
    );
    expect(document.activeElement).not.toBe(trigger);
  });

  it("closes on Shift+Tab from an option without a stale popup", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button type="button">Before menu</button>
        <ProjectModelMenu
          modelId="gemini-3.5-flash"
          onModelChange={vi.fn()}
        />
      </div>,
    );
    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.5 Flash",
    });

    await user.click(trigger);
    expect(document.activeElement).toBe(
      screen.getByRole("option", { name: "Gemini 3.5 Flash" }),
    );
    await user.tab({ shift: true });

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("cannot open or change the model while disabled", () => {
    const onModelChange = vi.fn();
    render(
      <ProjectModelMenu
        modelId="gemini-3.5-flash"
        onModelChange={onModelChange}
        disabled
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "Model · Gemini 3.5 Flash",
    }) as HTMLButtonElement;

    expect(trigger.disabled).toBe(true);
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: "ArrowDown" });

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onModelChange).not.toHaveBeenCalled();
  });
});
