"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useParams, useRouter } from "next/navigation";
import { Sidebar } from "@/components/sidebar/sidebar";
import { ChatPanel } from "@/components/chat/chat-panel";
import { DocumentPanel } from "@/components/document/document-panel";
import { useProjectStore } from "@/store/project-store";
import { getInitialDiscoveryRequest } from "@/lib/ideation-welcome";
import { Icons } from "@/components/ui/icons";
import {
  resolveAppModelIdStrict,
  type AppModelId,
} from "@/lib/llm/models";
import type { ResearchProblem, ResearchReport } from "@/types";

const SOLUTION_WELCOME_ERROR =
  "We couldn't start the Solution phase. Try again.";

function subscribeToProjectHydration(onStoreChange: () => void) {
  return (
    useProjectStore.persist?.onFinishHydration(onStoreChange) ?? (() => {})
  );
}

function getProjectHydrationSnapshot() {
  return useProjectStore.persist?.hasHydrated() ?? true;
}

interface SolutionWelcomePayload {
  researchReport: ResearchReport;
  selectedProblem: ResearchProblem | null;
  modelId: AppModelId;
}

interface SolutionWelcomeContext {
  key: string;
  projectId: string;
  payload: SolutionWelcomePayload;
  autoAttempted: boolean;
}

interface SolutionWelcomeRequest {
  token: number;
  projectId: string;
  contextKey: string;
  payload: SolutionWelcomePayload;
  controller: AbortController;
}

export default function AppPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.projectId as string;
  const initialized = useRef(false);
  const solutionWelcomeContextRef = useRef<SolutionWelcomeContext | null>(null);
  const solutionWelcomeRequestRef = useRef<SolutionWelcomeRequest | null>(null);
  const solutionWelcomeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const solutionWelcomeTokenRef = useRef(0);
  const [solutionWelcomeError, setSolutionWelcomeError] = useState<
    string | null
  >(null);
  const [solutionWelcomePending, setSolutionWelcomePending] = useState(false);
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const hasHydrated = useSyncExternalStore(
    subscribeToProjectHydration,
    getProjectHydrationSnapshot,
    () => false,
  );
  const [mobilePanel, setMobilePanel] = useState<"navigation" | "document" | null>(
    null,
  );

  useEffect(() => {
    if (!mobilePanel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobilePanel(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobilePanel]);

  const {
    projects,
    currentProjectId,
    getCurrentProject,
    createProject,
    loadProject,
    startDiscovery,
    setPhase,
    processUserMessage,
    isLoading,
    isDocumentPanelCollapsed,
    toggleDocumentPanel,
    welcomeSent,
    getResearchReport,
    getSelectedProblem,
    addMessageToProject,
    openDocumentSectionTitle,
  } = useProjectStore();

  useEffect(() => {
    if (openDocumentSectionTitle) {
      setMobilePanel("document");
    }
  }, [openDocumentSectionTitle]);

  const project = getCurrentProject();

  const clearSolutionWelcomeTimer = useCallback(() => {
    if (solutionWelcomeTimerRef.current === null) return;
    clearTimeout(solutionWelcomeTimerRef.current);
    solutionWelcomeTimerRef.current = null;
  }, []);

  const invalidateSolutionWelcomeRequest = useCallback(() => {
    const request = solutionWelcomeRequestRef.current;
    if (!request) return;
    solutionWelcomeRequestRef.current = null;
    request.controller.abort();
    setSolutionWelcomePending(false);
  }, []);

  const attemptSolutionWelcome = useCallback(
    async (isRetry: boolean) => {
      const context = solutionWelcomeContextRef.current;
      if (
        !context ||
        solutionWelcomeRequestRef.current ||
        (!isRetry && context.autoAttempted)
      ) {
        return;
      }

      context.autoAttempted = true;
      const controller = new AbortController();
      const request: SolutionWelcomeRequest = {
        token: solutionWelcomeTokenRef.current + 1,
        projectId: context.projectId,
        contextKey: context.key,
        payload: context.payload,
        controller,
      };
      solutionWelcomeTokenRef.current = request.token;
      solutionWelcomeRequestRef.current = request;
      setSolutionWelcomeError(null);
      setSolutionWelcomePending(true);
      try {
        const response = await fetch("/api/solution/welcome", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request.payload),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Solution welcome request failed");

        const data = (await response.json()) as { message?: unknown };
        if (typeof data.message !== "string" || data.message.trim().length === 0) {
          throw new Error("Solution welcome response was invalid");
        }
        if (
          solutionWelcomeRequestRef.current?.token !== request.token ||
          solutionWelcomeContextRef.current?.key !== request.contextKey
        ) {
          return;
        }

        setSolutionWelcomeError(null);
        addMessageToProject(request.projectId, "assistant", data.message);
      } catch {
        if (
          solutionWelcomeRequestRef.current?.token === request.token &&
          solutionWelcomeContextRef.current?.key === request.contextKey &&
          !controller.signal.aborted
        ) {
          setSolutionWelcomeError(SOLUTION_WELCOME_ERROR);
        }
      } finally {
        if (solutionWelcomeRequestRef.current?.token === request.token) {
          solutionWelcomeRequestRef.current = null;
          setSolutionWelcomePending(false);
        }
      }
    },
    [addMessageToProject],
  );

  useEffect(
    () => () => {
      clearSolutionWelcomeTimer();
      invalidateSolutionWelcomeRequest();
      solutionWelcomeContextRef.current = null;
    },
    [clearSolutionWelcomeTimer, invalidateSolutionWelcomeRequest],
  );

  // Initialize or load project
  useEffect(() => {
    if (!mounted || !hasHydrated || initialized.current) return;
    initialized.current = true;

    // Check if project exists in storage
    const existingProject = projects.find(p => p.id === projectId);
    
    if (existingProject) {
      // Load existing project
      loadProject(projectId);
    } else {
      // Create new project with the ID from URL
      const newId = createProject(`Project ${projectId.slice(0, 8)}`, undefined, { isPlaceholder: true });
      // If URL ID doesn't match created ID, redirect to the new project
      if (newId !== projectId) {
        router.replace(`/app/${newId}`);
      }
    }
  }, [mounted, hasHydrated, projectId, projects, loadProject, createProject, router]);

  // Treat the submitted exploration text as the first request, including older
  // projects that only received the stock welcome.
  useEffect(() => {
    if (
      !mounted ||
      !hasHydrated ||
      !project ||
      currentProjectId !== projectId ||
      project.currentPhase !== "ideation"
    ) {
      return;
    }
    if (!getInitialDiscoveryRequest(project) && (welcomeSent || project.messages.length > 0)) return;
    const timer = setTimeout(() => {
      void startDiscovery();
    }, 300);
    return () => clearTimeout(timer);
  }, [mounted, hasHydrated, project, welcomeSent, startDiscovery, currentProjectId, projectId]);

  // Send solution phase welcome message when entering solution phase
  useEffect(() => {
    const activeProject = projects.find(
      (candidate) => candidate.id === currentProjectId,
    );
    if (!mounted || !activeProject || activeProject.currentPhase !== "solution") {
      clearSolutionWelcomeTimer();
      invalidateSolutionWelcomeRequest();
      solutionWelcomeContextRef.current = null;
      setSolutionWelcomeError(null);
      return;
    }
    
    // Check if there are already messages in solution phase
    const solutionMessages = activeProject.messages.filter(
      (message) => message.phase === "solution",
    );
    if (solutionMessages.length > 0) {
      clearSolutionWelcomeTimer();
      invalidateSolutionWelcomeRequest();
      solutionWelcomeContextRef.current = null;
      setSolutionWelcomeError(null);
      return;
    }

    const activeRequest = solutionWelcomeRequestRef.current;
    if (activeRequest?.projectId === activeProject.id) {
      return;
    }
    
    // Check if research was done
    const researchReport = getResearchReport();
    if (!researchReport) {
      clearSolutionWelcomeTimer();
      invalidateSolutionWelcomeRequest();
      solutionWelcomeContextRef.current = null;
      // No research done - redirect back to research phase
      setPhase("research");
      return;
    }

    let modelId: AppModelId;
    try {
      modelId = resolveAppModelIdStrict(activeProject.modelId);
    } catch {
      clearSolutionWelcomeTimer();
      invalidateSolutionWelcomeRequest();
      solutionWelcomeContextRef.current = null;
      setSolutionWelcomeError(SOLUTION_WELCOME_ERROR);
      return;
    }

    const payload: SolutionWelcomePayload = {
      researchReport,
      selectedProblem: getSelectedProblem(),
      modelId,
    };
    const contextKey = JSON.stringify({
      projectId: activeProject.id,
      ...payload,
    });
    if (solutionWelcomeContextRef.current?.key === contextKey) return;

    clearSolutionWelcomeTimer();
    invalidateSolutionWelcomeRequest();
    solutionWelcomeContextRef.current = {
      key: contextKey,
      projectId: activeProject.id,
      payload,
      autoAttempted: false,
    };
    setSolutionWelcomeError(null);

    solutionWelcomeTimerRef.current = setTimeout(() => {
      solutionWelcomeTimerRef.current = null;
      void attemptSolutionWelcome(false);
    }, 300);
  }, [
    mounted,
    projects,
    currentProjectId,
    getResearchReport,
    getSelectedProblem,
    setPhase,
    attemptSolutionWelcome,
    clearSolutionWelcomeTimer,
    invalidateSolutionWelcomeRequest,
  ]);

  // Show loading until mounted and project loaded
  if (!mounted || !hasHydrated || !project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg">
        <Icons.loading className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="workspace-shell">
      <div className="workspace-mobile-bar">
        <button
          type="button"
          onClick={() => setMobilePanel("navigation")}
          className="workspace-mobile-bar-button"
          aria-label="Open navigation"
        >
          <Icons.menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
        <p className="workspace-mobile-bar-title">{project.name}</p>
        <button
          type="button"
          onClick={() => setMobilePanel("document")}
          className="workspace-mobile-bar-button"
          aria-label="Open research document"
        >
          <Icons.document className="h-4 w-4" />
          <span>Notes</span>
        </button>
      </div>

      <div
        className={
          isDocumentPanelCollapsed
            ? "workspace-split workspace-split-document-collapsed"
            : "workspace-split"
        }
      >
        <div className="workspace-panel min-h-0 min-w-0 overflow-hidden">
          <ChatPanel
            key={project.id}
            messages={project.messages}
            onSendMessage={processUserMessage}
            isLoading={isLoading}
            currentPhase={project.currentPhase}
            phases={project.phases}
            onPhaseChange={setPhase}
            solutionWelcomeError={solutionWelcomeError}
            solutionWelcomePending={solutionWelcomePending}
            onRetrySolutionWelcome={() => {
              void attemptSolutionWelcome(true);
            }}
            onDismissSolutionWelcome={() => setSolutionWelcomeError(null)}
            onOpenDocument={() => setMobilePanel("document")}
          />
        </div>

        <div className="workspace-panel workspace-panel-plain hidden min-h-0 min-w-0 overflow-hidden lg:block">
          <DocumentPanel
            document={project.document}
            currentPhase={project.currentPhase}
            isCollapsed={isDocumentPanelCollapsed}
            onToggleCollapse={toggleDocumentPanel}
          />
        </div>
      </div>

      {mobilePanel && (
        <div
          className="workspace-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={mobilePanel === "navigation" ? "Navigation" : "Research notes"}
        >
          <div className="workspace-sheet-bar">
            <p className="workspace-sheet-title">
              {mobilePanel === "navigation" ? "Navigation" : "Notes"}
            </p>
            <button
              type="button"
              onClick={() => setMobilePanel(null)}
              className="workspace-mobile-bar-button"
              aria-label="Close panel"
            >
              <Icons.close className="h-5 w-5" />
              <span>Close</span>
            </button>
          </div>
          <div className="workspace-sheet-body">
            {mobilePanel === "navigation" ? (
              <Sidebar
                currentPhase={project.currentPhase}
                phases={project.phases}
                onPhaseChange={(phase) => {
                  setPhase(phase);
                  setMobilePanel(null);
                }}
                projectName={project.name}
                isCollapsed={false}
                onToggleCollapse={() => setMobilePanel(null)}
                className="!w-full max-w-none"
              />
            ) : (
              <DocumentPanel
                document={project.document}
                currentPhase={project.currentPhase}
                isCollapsed={false}
                onToggleCollapse={() => setMobilePanel(null)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
