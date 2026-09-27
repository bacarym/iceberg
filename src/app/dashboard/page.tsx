"use client";

import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useProjectStore } from "@/store/project-store";
import { ProjectModelSelector } from "@/components/chat/research-model-selector";
import {
  DEFAULT_APP_MODEL_ID,
  type AppModelId,
} from "@/lib/llm/models";
import type { Phase } from "@/types";
import {
  downloadProjectTransfer,
  extractProjectsFromTransfer,
} from "@/lib/project-transfer";

export default function DashboardPage() {
  const router = useRouter();
  const { projects, createProject, deleteProject, importProject } =
    useProjectStore();
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectModel, setNewProjectModel] =
    useState<AppModelId>(DEFAULT_APP_MODEL_ID);
  const newProjectDialogRef = useRef<HTMLDivElement>(null);
  const newProjectOpenerRef = useRef<HTMLButtonElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  const openNewProjectModal = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    newProjectOpenerRef.current = event.currentTarget;
    setNewProjectName("");
    setNewProjectModel(DEFAULT_APP_MODEL_ID);
    setShowNewProjectModal(true);
  };

  const closeNewProjectModal = useCallback(() => {
    setShowNewProjectModal(false);
    setNewProjectName("");
    setNewProjectModel(DEFAULT_APP_MODEL_ID);
    newProjectOpenerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!showNewProjectModal) return;

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeNewProjectModal();
        return;
      }
      if (event.key !== "Tab" || !newProjectDialogRef.current) return;

      const focusableElements = Array.from(
        newProjectDialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements.at(-1);
      if (!firstElement || !lastElement) return;

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      document.removeEventListener("keydown", handleDialogKeyDown);
    };
  }, [closeNewProjectModal, showNewProjectModal]);

  const handleCreateProject = () => {
    if (newProjectName.trim()) {
      const newId = createProject(newProjectName.trim(), newProjectModel);
      closeNewProjectModal();
      setNewProjectName("");
      router.push(`/app/${newId}`);
    }
  };

  const handleDeleteProject = (projectId: string) => {
    deleteProject(projectId);
    setShowDeleteModal(null);
  };

  const handleImportFile = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const incoming = extractProjectsFromTransfer(parsed);
      const imported = incoming.map((project) => importProject(project));
      const lastId = imported.at(-1);
      const lastName =
        incoming.find((project) => project.id === lastId)?.name ?? "Project";
      setImportError(null);
      setImportNotice(
        imported.length > 1
          ? `Imported ${imported.length} projects. Open one when you are ready.`
          : `Imported ${lastName}. Open it when you are ready.`,
      );
    } catch (error) {
      setImportNotice(null);
      setImportError(
        error instanceof Error
          ? error.message
          : "This file is not a valid Iceberg project export.",
      );
    }
  };

  const getPhaseConfig = (phase: Phase) => {
    const configs = {
      ideation: { label: "Discover", icon: Icons.ideation },
      research: { label: "Validate", icon: Icons.research },
      solution: { label: "Solution", icon: Icons.solution },
    };
    return configs[phase];
  };

  const formatDate = (date: Date | string) => {
    const d = new Date(date);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);
    if (hours < 1) return "Just now";
    if (hours < 24) return `${hours}h ago`;
    if (days === 1) return "Yesterday";
    return `${days} days ago`;
  };

  if (!mounted) {
    return (
      <div className="dashboard-shell flex items-center justify-center">
        <Icons.loading className="h-8 w-8 animate-spin text-fg-muted" />
      </div>
    );
  }

  return (
    <div className="dashboard-shell">
      <aside className="workspace-panel dashboard-sidebar">
        <Link href="/" className="dashboard-brand">
          <div className="dashboard-brand-mark">
            <Icons.sparkles className="h-4 w-4" />
          </div>
          <span className="text-[16px] font-semibold leading-[22px]">Iceberg</span>
        </Link>

        <nav className="flex-1">
          <Link href="/dashboard" className="dashboard-nav-item">
            <Icons.document className="h-4 w-4" />
            <span>Projects</span>
            {projects.length > 0 && (
              <span className="dashboard-nav-count">{projects.length}</span>
            )}
          </Link>
        </nav>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <h1 className="dashboard-title">Projects</h1>
            <p className="dashboard-subtitle">
              {projects.length === 0
                ? "Start exploring problems worth solving"
                : `${projects.length} exploration${projects.length > 1 ? "s" : ""}`}
            </p>
            {importError && (
              <p className="mt-2 text-sm text-[var(--workspace-danger)]" role="alert">
                {importError}
              </p>
            )}
            {importNotice && (
              <p className="mt-2 text-sm text-[var(--workspace-ink)]" role="status">
                {importNotice}
              </p>
            )}
          </div>
          <div className="dashboard-header-actions">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="workspace-btn-secondary"
            >
              <Icons.upload className="h-4 w-4" />
              Import
            </button>
            <button
              type="button"
              onClick={openNewProjectModal}
              className="workspace-btn-primary"
            >
              <Icons.plus className="h-4 w-4" />
              New Project
            </button>
          </div>
        </header>

        {/* Content */}
        <div>
          {projects.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="py-20 text-center"
            >
              <div className="dashboard-create-icon mx-auto mb-5">
                <Icons.search className="h-5 w-5" />
              </div>
              <h2 className="dashboard-title mb-2">No explorations yet</h2>
              <p className="dashboard-subtitle mx-auto max-w-md">
                Use New Project above to start, or Import a notebook you already have.
              </p>
            </motion.div>
          ) : (
            <div className="dashboard-grid">
              {projects.map((project, index) => {
                const phaseConfig = getPhaseConfig(project.currentPhase);
                const PhaseIcon = phaseConfig.icon;

                return (
                  <motion.div
                    key={project.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                    className="dashboard-project-row"
                  >
                    <Link
                      href={`/app/${project.id}`}
                      className="dashboard-project-card"
                    >
                      <div className="dashboard-project-icon">
                        <PhaseIcon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="dashboard-project-name line-clamp-1">
                          {project.name}
                        </h3>
                        <p className="dashboard-project-meta">
                          {phaseConfig.label}
                          {" · "}
                          Updated {formatDate(project.updatedAt)}
                          {" · "}
                          {project.messages.length} messages
                        </p>
                      </div>
                    </Link>

                    <div className="dashboard-card-actions">
                      <button
                        type="button"
                        onClick={() => downloadProjectTransfer(project)}
                        aria-label={`Export ${project.name}`}
                        className="workspace-icon-button"
                      >
                        <Icons.download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeleteModal(project.id)}
                        aria-label={`Delete ${project.name}`}
                        className="workspace-icon-button"
                      >
                        <Icons.trash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* New Project Modal */}
      <AnimatePresence>
        {showNewProjectModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-fg/10 backdrop-blur-sm"
            onClick={closeNewProjectModal}
          >
            <motion.div
              ref={newProjectDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-exploration-title"
              aria-describedby="new-exploration-description"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="dashboard-dialog max-h-[calc(100dvh-2rem)] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2
                  id="new-exploration-title"
                  className="text-xl font-semibold text-fg"
                >
                  New Exploration
                </h2>
                <button
                  onClick={closeNewProjectModal}
                  aria-label="Close new exploration"
                  className="workspace-icon-button"
                >
                  <Icons.close className="w-5 h-5" />
                </button>
              </div>

              <p
                id="new-exploration-description"
                className="mb-5 text-sm text-fg-muted"
              >
                Choose a starting model. You can change it later in the chat.
              </p>

              <div className="mb-6">
                <label htmlFor="projectName" className="block text-sm font-medium text-fg mb-2">
                  What problem are you exploring?
                </label>
                <textarea
                  id="projectName"
                  rows={4}
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Describe your request, target market and constraints…"
                  autoFocus
                  data-initial-focus
                  className="dashboard-input resize-y"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleCreateProject();
                    }
                  }}
                />
                <p className="mt-2 text-xs leading-5 text-fg-muted">
                  This will be your first message. The assistant will ask for details only when needed.
                </p>
              </div>

              <div className="mb-6">
                <ProjectModelSelector
                  value={newProjectModel}
                  onChange={setNewProjectModel}
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeNewProjectModal}
                  className="workspace-btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim()}
                  className="workspace-btn flex-1"
                >
                  Start exploring
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {showDeleteModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-fg/10 backdrop-blur-sm"
            onClick={() => setShowDeleteModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="dashboard-dialog max-w-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="dashboard-project-icon">
                  <Icons.error className="w-5 h-5 text-error" />
                </div>
                <h2 className="text-lg font-semibold text-fg">Delete Project?</h2>
              </div>

              <p className="text-fg-secondary mb-6">
                This action cannot be undone. All messages and document content will be permanently deleted.
              </p>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(null)}
                  className="workspace-btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteProject(showDeleteModal)}
                  className="workspace-btn-danger flex-1"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
