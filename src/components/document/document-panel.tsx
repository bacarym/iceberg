"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { formatDate } from "@/lib/utils";
import { 
  generateMarkdown, 
  copyToClipboard, 
  exportAsMarkdown, 
  exportAsPDF,
  exportAsHTML 
} from "@/lib/export";
import type { Document, DocumentSection, Phase } from "@/types";

interface DocumentPanelProps {
  document: Document;
  currentPhase: Phase;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

const phaseConfig: Record<Phase, { icon: typeof Icons.ideation; label: string }> = {
  ideation: { icon: Icons.ideation, label: "Ideation" },
  research: { icon: Icons.research, label: "Research" },
  solution: { icon: Icons.solution, label: "Solution" },
};

export function DocumentPanel({
  document,
  currentPhase,
  isCollapsed = false,
  onToggleCollapse,
}: DocumentPanelProps) {
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleCopy = async () => {
    const markdown = generateMarkdown(document);
    const success = await copyToClipboard(markdown);
    if (success) {
      showToast("Copied to clipboard!", "success");
    } else {
      showToast("Failed to copy", "error");
    }
  };

  const handleExportMarkdown = () => {
    exportAsMarkdown(document);
    showToast("Markdown file downloaded!", "success");
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    exportAsPDF(document);
    setShowExportMenu(false);
  };

  const handleExportHTML = () => {
    exportAsHTML(document);
    showToast("HTML file downloaded!", "success");
    setShowExportMenu(false);
  };

  if (isCollapsed) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="w-12 h-full border-l border-line bg-sidebar flex flex-col items-center py-4"
      >
        <button
          onClick={onToggleCollapse}
          className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
        >
          <Icons.panelOpen className="w-5 h-5" />
        </button>
        <div className="mt-4">
          <Icons.document className="w-5 h-5 text-fg-muted" />
        </div>
      </motion.div>
    );
  }

  const sectionsByPhase = document.sections.reduce((acc, section) => {
    if (!acc[section.phase]) acc[section.phase] = [];
    acc[section.phase].push(section);
    return acc;
  }, {} as Record<Phase, DocumentSection[]>);

  const hasContent = document.sections.some((s) => s.content.length > 0);

  return (
    <motion.div
      initial={{ x: 20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      className="w-[380px] h-full border-l border-line bg-sidebar flex flex-col relative"
    >
      {/* Toast notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={cn(
              "absolute top-4 left-4 right-4 z-50 p-3 rounded-xl shadow-lg",
              toast.type === "success" ? "bg-success text-white" : "bg-error text-white"
            )}
          >
            <div className="flex items-center gap-2">
              {toast.type === "success" ? (
                <Icons.check className="w-4 h-4" />
              ) : (
                <Icons.error className="w-4 h-4" />
              )}
              <span className="text-sm font-medium">{toast.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="p-4 border-b border-line/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-primary-muted flex items-center justify-center">
              <Icons.document className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-fg text-sm">Research Doc</h2>
              <p className="text-xs text-fg-muted">{formatDate(new Date(document.updatedAt))}</p>
            </div>
          </div>
          
          <div className="flex items-center gap-1">
            <div className="relative">
              <button 
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
              >
                <Icons.download className="w-4 h-4" />
              </button>

              {/* Export dropdown menu */}
              <AnimatePresence>
                {showExportMenu && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -5 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -5 }}
                    className="absolute right-0 top-full mt-1 w-48 bg-surface border border-line rounded-xl shadow-lg overflow-hidden z-50"
                  >
                    <div className="p-1">
                      <button
                        onClick={handleExportMarkdown}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-fg hover:bg-bg-secondary rounded-lg transition-colors"
                      >
                        <Icons.document className="w-4 h-4 text-fg-muted" />
                        <span>Export as Markdown</span>
                      </button>
                      <button
                        onClick={handleExportPDF}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-fg hover:bg-bg-secondary rounded-lg transition-colors"
                      >
                        <Icons.download className="w-4 h-4 text-fg-muted" />
                        <span>Export as PDF</span>
                      </button>
                      <button
                        onClick={handleExportHTML}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-fg hover:bg-bg-secondary rounded-lg transition-colors"
                      >
                        <Icons.globe className="w-4 h-4 text-fg-muted" />
                        <span>Export as HTML</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {onToggleCollapse && (
              <button
                onClick={onToggleCollapse}
                className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
              >
                <Icons.panelClose className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {!hasContent ? (
          <div className="flex flex-col items-center justify-center h-full p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-bg-secondary flex items-center justify-center mb-4">
              <Icons.document className="w-7 h-7 text-fg-muted" />
            </div>
            <h3 className="font-semibold text-fg mb-1">Empty document</h3>
            <p className="text-sm text-fg-muted max-w-[220px]">
              Start chatting to automatically fill your research document
            </p>
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {(["ideation", "research", "solution"] as Phase[]).map((phase) => {
              const sections = sectionsByPhase[phase] || [];
              const isCurrentPhase = phase === currentPhase;
              const hasSections = sections.some((s) => s.content.length > 0);
              if (!hasSections && !isCurrentPhase) return null;

              const config = phaseConfig[phase];
              const PhaseIcon = config.icon;

              return (
                <div key={phase}>
                  <div className="flex items-center gap-2 mb-2">
                    <div className={cn(
                      "w-6 h-6 rounded-lg flex items-center justify-center",
                      isCurrentPhase ? "bg-primary text-primary-foreground" : "bg-bg-secondary text-fg-muted"
                    )}>
                      <PhaseIcon className="w-3.5 h-3.5" />
                    </div>
                    <span className={cn(
                      "text-sm font-medium",
                      isCurrentPhase ? "text-primary" : "text-fg"
                    )}>
                      {config.label}
                    </span>
                    {isCurrentPhase && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-primary-muted text-primary">
                        Active
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 ml-8">
                    {sections.filter((s) => s.content.length > 0).map((section) => (
                      <SectionCard
                        key={section.id}
                        section={section}
                        isActive={activeSection === section.id}
                        onClick={() => setActiveSection(activeSection === section.id ? null : section.id)}
                      />
                    ))}

                    {sections.every((s) => s.content.length === 0) && isCurrentPhase && (
                      <div className="p-3 rounded-xl border border-dashed border-line text-center">
                        <p className="text-xs text-fg-muted">Content will appear here</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-line/50">
        <div className="flex gap-2">
          <button 
            onClick={handleCopy}
            disabled={!hasContent}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all border border-line",
              hasContent 
                ? "bg-bg-secondary text-fg hover:bg-bg-tertiary" 
                : "bg-bg-secondary/50 text-fg-muted cursor-not-allowed"
            )}
          >
            <Icons.copy className="w-3.5 h-3.5" />
            Copy
          </button>
          <button 
            onClick={handleExportPDF}
            disabled={!hasContent}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all",
              hasContent 
                ? "bg-fg text-bg hover:bg-fg/90" 
                : "bg-fg/50 text-bg/70 cursor-not-allowed"
            )}
          >
            <Icons.download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* Click outside to close export menu */}
      {showExportMenu && (
        <div 
          className="fixed inset-0 z-40" 
          onClick={() => setShowExportMenu(false)}
        />
      )}
    </motion.div>
  );
}

function SectionCard({
  section,
  isActive,
  onClick,
}: {
  section: DocumentSection;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <motion.div
      layout
      data-section={section.title}
      className={cn(
        "rounded-xl border transition-all duration-200 cursor-pointer overflow-hidden",
        isActive ? "border-primary bg-surface" : "border-line bg-surface hover:border-line-hover"
      )}
      onClick={onClick}
    >
      <div className="p-3">
        <div className="flex items-center justify-between">
          <h4 className="font-medium text-sm text-fg">{section.title}</h4>
          <motion.div animate={{ rotate: isActive ? 180 : 0 }} transition={{ duration: 0.2 }}>
            <Icons.chevronDown className="w-4 h-4 text-fg-muted" />
          </motion.div>
        </div>

        {!isActive && section.content.length > 0 && (
          <p className="text-xs text-fg-muted mt-1 line-clamp-2">
            {typeof section.content[0].value === "string"
              ? section.content[0].value
              : Array.isArray(section.content[0].value)
              ? section.content[0].value[0]
              : ""}
          </p>
        )}
      </div>

      <AnimatePresence>
        {isActive && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 pt-1 border-t border-line space-y-2">
              {section.content.map((item) => (
                <div key={item.id}>
                  {item.label && <p className="text-xs font-medium text-fg-muted mb-1">{item.label}</p>}
                  {item.type === "text" && (
                    <p className="text-sm text-fg-secondary whitespace-pre-wrap">{item.value as string}</p>
                  )}
                  {item.type === "list" && Array.isArray(item.value) && (
                    <ul className="space-y-1">
                      {item.value.map((v, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-fg-secondary">
                          <span className="text-primary mt-0.5">•</span>
                          <span>{v}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
