import type { Message, Phase, Project } from "@/types";

export const IDEATION_WELCOME_MARKER =
  "I'll help you discover an idea that shows enough potential";

export function isIdeationWelcomeText(content: string): boolean {
  return content.includes(IDEATION_WELCOME_MARKER);
}

export function shouldRejectIdeationWelcome(
  project: Pick<Project, "currentPhase" | "messages">,
  role: Message["role"],
  content: string,
): boolean {
  if (role !== "assistant" || !isIdeationWelcomeText(content)) {
    return false;
  }
  if (project.currentPhase !== "ideation") return true;
  if (project.messages.length > 0) return true;
  return project.messages.some((message) =>
    isIdeationWelcomeText(message.content),
  );
}

export function withoutStrayIdeationWelcomes(
  messages: Message[],
  currentPhase: Phase,
): Message[] {
  if (currentPhase === "ideation") return messages;
  return messages.filter((message) => !isIdeationWelcomeText(message.content));
}
