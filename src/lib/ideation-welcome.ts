import type { Message, Phase, Project } from "@/types";

export const IDEATION_WELCOME_MARKER =
  "I'll help you discover an idea that shows enough potential";

export function isIdeationWelcomeText(content: string): boolean {
  return content.includes(IDEATION_WELCOME_MARKER);
}

export function getInitialDiscoveryRequest(
  project: Pick<Project, "name" | "currentPhase" | "messages" | "initialRequestSent" | "isPlaceholder">,
): string | null {
  if (project.currentPhase !== "ideation" || project.initialRequestSent) return null;
  if (project.messages.some((message) =>
    message.role !== "assistant" || !isIdeationWelcomeText(message.content),
  )) return null;
  const request = project.name.trim();
  // Missing project URLs have no submitted request. Old projects lack the flag.
  if (project.isPlaceholder || (
    project.isPlaceholder === undefined && /^Project .{1,8}$/u.test(request)
  )) return null;
  return request || null;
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
  if (currentPhase === "ideation" && !messages.some((message) => message.role === "user")) return messages;
  return messages.filter((message) => message.role !== "assistant" || !isIdeationWelcomeText(message.content));
}
