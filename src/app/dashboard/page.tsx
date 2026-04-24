"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useProjectStore } from "@/store/project-store";
import type { Phase } from "@/types";

export default function DashboardPage() {
  const router = useRouter();
  const { projects, createProject, deleteProject } = useProjectStore();
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [mounted, setMounted] = useState(false);

  // Prevent hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleCreateProject = () => {
    if (newProjectName.trim()) {
      const newId = createProject(newProjectName.trim());
      setShowNewProjectModal(false);
      setNewProjectName("");
      router.push(`/app/${newId}`);
    }
  };

  const handleDeleteProject = (projectId: string) => {
    deleteProject(projectId);
    setShowDeleteModal(null);
  };

  const getPhaseConfig = (phase: Phase) => {
    const configs = {
      ideation: { label: "Discover", color: "bg-warning-muted text-warning", icon: Icons.ideation },
      research: { label: "Validate", color: "bg-primary-muted text-primary", icon: Icons.research },
      solution: { label: "Document", color: "bg-success-muted text-success", icon: Icons.solution },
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

  const getProgress = (project: typeof projects[0]) => {
    const phaseProgress = {
      ideation: 33,
      research: 66,
      solution: 100,
    };
    const baseProgress = project.phases[project.currentPhase] === "completed" 
      ? phaseProgress[project.currentPhase]
      : Math.max(0, phaseProgress[project.currentPhase] - 20);
    
    // Add progress based on messages
    const messageBonus = Math.min(15, project.messages.length * 2);
    return Math.min(100, baseProgress + messageBonus);
  };

  if (!mounted) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <Icons.loading className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      {/* Sidebar */}
      <aside className="fixed left-0 top-0 bottom-0 w-64 bg-sidebar border-r border-line p-4 flex flex-col">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5 mb-8 px-2">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
            <Icons.sparkles className="w-5 h-5 text-primary-foreground" />
          </div>
          <span className="font-semibold text-fg text-lg tracking-tight">Iceberg</span>
        </Link>

        {/* Navigation */}
        <nav className="flex-1 space-y-1">
          <Link href="/dashboard" className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-primary-light text-primary font-medium">
            <Icons.document className="w-5 h-5" />
            <span>Projects</span>
            {projects.length > 0 && (
              <span className="ml-auto text-xs bg-primary/10 px-2 py-0.5 rounded-full">
                {projects.length}
              </span>
            )}
          </Link>
          <Link href="/dashboard" className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-fg-secondary hover:bg-bg-secondary hover:text-fg transition-all">
            <Icons.settings className="w-5 h-5" />
            <span>Settings</span>
          </Link>
        </nav>

        {/* User */}
        <div className="border-t border-line pt-4 mt-4">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-full bg-primary-muted flex items-center justify-center">
              <Icons.user className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-fg truncate">User</p>
              <p className="text-xs text-fg-muted truncate">Free plan</p>
            </div>
            <button className="p-1.5 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors">
              <Icons.logout className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="pl-64">
        {/* Header */}
        <header className="sticky top-0 z-10 bg-bg/80 backdrop-blur-xl border-b border-line/50">
          <div className="px-8 h-16 flex items-center justify-between">
            <div>
              <h1 className="text-xl font-semibold text-fg">Projects</h1>
              <p className="text-sm text-fg-muted">
                {projects.length === 0 
                  ? "Start exploring problems worth solving" 
                  : `${projects.length} exploration${projects.length > 1 ? 's' : ''}`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowNewProjectModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-fg text-bg text-sm font-medium hover:bg-fg/90 transition-all"
              >
                <Icons.plus className="w-4 h-4" />
                New Project
              </button>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="p-8">
          {projects.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center py-20"
            >
              <div className="w-20 h-20 rounded-3xl bg-bg-secondary flex items-center justify-center mx-auto mb-6">
                <Icons.search className="w-10 h-10 text-fg-muted" />
              </div>
              <h2 className="text-xl font-semibold text-fg mb-2">No explorations yet</h2>
              <p className="text-fg-secondary mb-8 max-w-md mx-auto">
                Start by exploring a problem you&apos;re curious about. We&apos;ll help you validate if it&apos;s worth solving.
              </p>
              <button
                onClick={() => setShowNewProjectModal(true)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-fg text-bg font-medium hover:bg-fg/90 transition-all"
              >
                <Icons.plus className="w-4 h-4" />
                Start exploring
              </button>
            </motion.div>
          ) : (
            <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-4">
              {/* New project card */}
              <motion.button
                onClick={() => setShowNewProjectModal(true)}
                className="h-[180px] border-2 border-dashed border-line rounded-2xl hover:border-primary hover:bg-primary-light/30 transition-all flex flex-col items-center justify-center group"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
              >
                <div className="w-12 h-12 rounded-2xl bg-bg-secondary group-hover:bg-primary-muted flex items-center justify-center mb-3 transition-colors">
                  <Icons.plus className="w-6 h-6 text-fg-muted group-hover:text-primary transition-colors" />
                </div>
                <span className="font-medium text-fg-secondary group-hover:text-fg transition-colors">New Exploration</span>
              </motion.button>

              {/* Project cards */}
              {projects.map((project, index) => {
                const phaseConfig = getPhaseConfig(project.currentPhase);
                const PhaseIcon = phaseConfig.icon;
                const progress = getProgress(project);
                
                return (
                  <motion.div
                    key={project.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                    className="relative group"
                  >
                    <Link
                      href={`/app/${project.id}`}
                      className="block h-[180px] bg-surface rounded-2xl border border-line p-5 hover:shadow-lg hover:border-line-hover transition-all"
                    >
                      <div className="flex items-start justify-between mb-4">
                        <div className="w-11 h-11 rounded-xl bg-bg-secondary flex items-center justify-center group-hover:bg-primary-muted transition-colors">
                          <PhaseIcon className="w-5 h-5 text-fg-muted group-hover:text-primary transition-colors" />
                        </div>
                        <span className={cn("text-xs font-medium px-2.5 py-1 rounded-full", phaseConfig.color)}>
                          {phaseConfig.label}
                        </span>
                      </div>
                      
                      <h3 className="font-semibold text-fg mb-1 group-hover:text-primary transition-colors line-clamp-1">
                        {project.name}
                      </h3>
                      <p className="text-sm text-fg-muted mb-4">
                        Updated {formatDate(project.updatedAt)}
                      </p>

                      {/* Progress bar */}
                      <div className="mt-auto">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-fg-muted">{project.messages.length} messages</span>
                          <span className="font-medium text-fg">{progress}%</span>
                        </div>
                        <div className="h-1.5 bg-bg-secondary rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </Link>

                    {/* Delete button */}
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        setShowDeleteModal(project.id);
                      }}
                      className="absolute top-3 right-3 p-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 opacity-0 group-hover:opacity-100 hover:bg-red-50 dark:hover:bg-red-900/30 hover:border-red-300 dark:hover:border-red-700 hover:text-red-500 transition-all z-10"
                    >
                      <Icons.close className="w-3.5 h-3.5" />
                    </button>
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
            onClick={() => setShowNewProjectModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-surface rounded-2xl border border-line p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold text-fg">New Exploration</h2>
                <button
                  onClick={() => setShowNewProjectModal(false)}
                  className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
                >
                  <Icons.close className="w-5 h-5" />
                </button>
              </div>

              <div className="mb-6">
                <label htmlFor="projectName" className="block text-sm font-medium text-fg mb-2">
                  What problem are you exploring?
                </label>
                <input
                  id="projectName"
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g., Meal planning for busy professionals"
                  autoFocus
                  className="w-full px-4 py-3 rounded-xl bg-input text-fg border border-line placeholder:text-fg-muted/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  onKeyDown={(e) => e.key === "Enter" && handleCreateProject()}
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowNewProjectModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-line text-fg-secondary hover:bg-bg-secondary transition-all font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim()}
                  className={cn(
                    "flex-1 px-4 py-2.5 rounded-xl bg-fg text-bg font-medium transition-all",
                    newProjectName.trim() ? "hover:bg-fg/90" : "opacity-50 cursor-not-allowed"
                  )}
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
              className="w-full max-w-sm bg-surface rounded-2xl border border-line p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-error-muted flex items-center justify-center">
                  <Icons.error className="w-5 h-5 text-error" />
                </div>
                <h2 className="text-lg font-semibold text-fg">Delete Project?</h2>
              </div>

              <p className="text-fg-secondary mb-6">
                This action cannot be undone. All messages and document content will be permanently deleted.
              </p>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowDeleteModal(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-line text-fg-secondary hover:bg-bg-secondary transition-all font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteProject(showDeleteModal)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white font-medium hover:bg-red-600 transition-all"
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
