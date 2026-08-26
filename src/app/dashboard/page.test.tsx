import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

const storeState = vi.hoisted(() => ({
  projects: [] as Array<never>,
  createProject: vi.fn(() => "project-1"),
  deleteProject: vi.fn(),
  importProject: vi.fn(() => "msokd6nnagm"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

vi.mock("@/store/project-store", () => ({
  useProjectStore: () => storeState,
}));

import DashboardPage from "./page";

function openNewExploration() {
  fireEvent.click(screen.getByRole("button", { name: "New Project" }));
  return screen.getByRole("dialog", { name: "New Exploration" });
}

describe("<DashboardPage> project model selection", () => {
  beforeEach(() => {
    navigation.push.mockClear();
    storeState.createProject.mockClear();
    storeState.deleteProject.mockClear();
    storeState.importProject.mockClear();
  });

  it("defaults new explorations to the recommended Luna model", () => {
    const { unmount } = render(<DashboardPage />);
    const dialog = openNewExploration();

    expect(
      (within(dialog).getByLabelText(
        "GPT-5.6 Luna Max",
      ) as HTMLInputElement).checked,
    ).toBe(true);
    expect(within(dialog).getByText("Recommended")).toBeDefined();

    unmount();
  });

  it("creates with the selected model and resets Luna after creation", async () => {
    const { unmount } = render(<DashboardPage />);
    const dialog = openNewExploration();

    fireEvent.click(within(dialog).getByLabelText("Gemini 3.6 Flash"));
    fireEvent.change(
      within(dialog).getByLabelText("What problem are you exploring?"),
      { target: { value: "Creator workflows" } },
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Start exploring" }),
    );

    expect(storeState.createProject).toHaveBeenCalledWith(
      "Creator workflows",
      "gemini-3.6-flash",
    );
    expect(navigation.push).toHaveBeenCalledWith("/app/project-1");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const reopenedDialog = openNewExploration();
    expect(
      (within(reopenedDialog).getByLabelText(
        "GPT-5.6 Luna Max",
      ) as HTMLInputElement).checked,
    ).toBe(true);

    unmount();
  });

  it.each(["cancel", "close", "backdrop", "escape"] as const)(
    "resets fields and restores opener focus after %s",
    async (closeMethod) => {
      const user = userEvent.setup();
      const { unmount } = render(<DashboardPage />);
      const opener = screen.getByRole("button", { name: "New Project" });
      await user.click(opener);
      const dialog = screen.getByRole("dialog", { name: "New Exploration" });
      const nameInput = within(dialog).getByLabelText(
        "What problem are you exploring?",
      );

      expect(document.activeElement).toBe(nameInput);
      await user.type(nameInput, "Temporary name");
      await user.click(within(dialog).getByLabelText("Gemini 3.5 Flash"));

      if (closeMethod === "cancel") {
        await user.click(
          within(dialog).getByRole("button", { name: "Cancel" }),
        );
      } else if (closeMethod === "close") {
        await user.click(
          within(dialog).getByRole("button", {
            name: "Close new exploration",
          }),
        );
      } else if (closeMethod === "backdrop") {
        fireEvent.click(dialog.parentElement as HTMLElement);
      } else {
        await user.keyboard("{Escape}");
      }

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.activeElement).toBe(opener);

      await user.click(opener);
      const reopenedDialog = screen.getByRole("dialog", {
        name: "New Exploration",
      });
      expect(
        (
          within(reopenedDialog).getByLabelText(
            "What problem are you exploring?",
          ) as HTMLInputElement
        ).value,
      ).toBe("");
      expect(
        (within(reopenedDialog).getByLabelText(
          "GPT-5.6 Luna Max",
        ) as HTMLInputElement).checked,
      ).toBe(true);

      unmount();
    },
  );

  it("traps focus and keeps the dialog usable in short viewports", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DashboardPage />);
    await user.click(screen.getByRole("button", { name: "New Project" }));
    const dialog = screen.getByRole("dialog", { name: "New Exploration" });
    const closeButton = within(dialog).getByRole("button", {
      name: "Close new exploration",
    });
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" });

    expect(dialog.getAttribute("aria-describedby")).toBe(
      "new-exploration-description",
    );
    expect(
      within(dialog).getByText(
        "Choose a starting model. You can change it later in the chat.",
      ),
    ).toBeDefined();
    expect(dialog.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialog.className).toContain("overflow-y-auto");

    closeButton.focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(cancelButton);

    cancelButton.focus();
    await user.tab();
    expect(document.activeElement).toBe(closeButton);

    unmount();
  });

  it("imports a project file and keeps it on the dashboard", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DashboardPage />);
    const file = new File(
      [
        JSON.stringify({
          version: 1,
          project: {
            id: "msokd6nnagm",
            name: "Friendship breakup app",
            currentPhase: "ideation",
            phases: {
              ideation: "completed",
              research: "completed",
              solution: "current",
            },
            document: { id: "doc_1" },
            messages: [],
          },
        }),
      ],
      "iceberg-friendship-breakup-app-msokd6nnagm.json",
      { type: "application/json" },
    );

    await user.upload(
      document.querySelector('input[type="file"]') as HTMLInputElement,
      file,
    );

    await waitFor(() => {
      expect(storeState.importProject).toHaveBeenCalledWith(
        expect.objectContaining({ id: "msokd6nnagm" }),
      );
      expect(navigation.push).not.toHaveBeenCalled();
      expect(screen.getByRole("status").textContent).toContain("Imported");
    });

    unmount();
  });

  it("keeps creation disabled until the exploration has a name", () => {
    const { unmount } = render(<DashboardPage />);
    const dialog = openNewExploration();

    expect(
      (
        within(dialog).getByRole("button", {
          name: "Start exploring",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    unmount();
  });
});
