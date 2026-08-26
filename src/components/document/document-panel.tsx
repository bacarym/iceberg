"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import {
  generateMarkdown,
  copyToClipboard,
  exportAsMarkdown,
  exportAsPDF,
  exportAsText,
  exportAsWord,
} from "@/lib/export";
import { useProjectStore } from "@/store/project-store";
import {
  documentPreviewText,
  parseDocumentText,
  type DocumentDisplayBlock,
} from "@/lib/format-document-content";
import type { Document, DocumentContent, DocumentSection, Phase, TableData } from "@/types";

interface DocumentPanelProps {
  document: Document;
  currentPhase: Phase;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

const phaseConfig: Record<Phase, { icon: typeof Icons.ideation; label: string; emptyHint: string }> = {
  ideation: { icon: Icons.ideation, label: "Discover", emptyHint: "Notes fill in as you chat. Close this sheet to continue." },
  research: { icon: Icons.research, label: "Validate", emptyHint: "Research findings will populate here when your research completes." },
  solution: { icon: Icons.solution, label: "Solution", emptyHint: "Your product spec is building here. Each level adds detail." },
};

const PHASE_ORDER: Phase[] = ["ideation", "research", "solution"];

function sectionPreview(section: DocumentSection): string {
  for (const item of section.content) {
    if (item.type === "text" || item.type === "quote") {
      return documentPreviewText(String(item.value), {
        skipHeading: section.title,
      });
    }
    if (item.type === "list" && Array.isArray(item.value)) {
      return item.value.join(" ");
    }
    if (item.type === "metric") {
      return String(item.value);
    }
  }
  return "";
}

type MenuView = "closed" | "root" | "download";

export function DocumentPanel({
  document: researchDoc,
  currentPhase,
  isCollapsed = false,
  onToggleCollapse,
}: DocumentPanelProps) {
  const clearDocumentContent = useProjectStore((state) => state.clearDocumentContent);
  const openDocumentSectionTitle = useProjectStore(
    (state) => state.openDocumentSectionTitle,
  );
  const openDocumentSection = useProjectStore((state) => state.openDocumentSection);
  const [menu, setMenu] = useState<MenuView>("closed");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const documentIdRef = useRef(researchDoc.id);

  const hasContent = researchDoc.sections.some((section) => section.content.length > 0);
  const filledSections = researchDoc.sections.filter((section) => section.content.length > 0);
  const openSection =
    filledSections.find((section) => section.id === openSectionId) ?? null;
  const sectionsByPhase = PHASE_ORDER.map((phase) => ({
    phase,
    sections: filledSections
      .filter((section) => section.phase === phase)
      .sort((left, right) => left.order - right.order),
  })).filter((group) => group.sections.length > 0);

  useEffect(() => {
    if (!openDocumentSectionTitle) return;
    const match = researchDoc.sections.find(
      (section) =>
        section.title === openDocumentSectionTitle && section.content.length > 0,
    );
    if (match) setOpenSectionId(match.id);
  }, [openDocumentSectionTitle, researchDoc.sections]);

  useEffect(() => {
    if (documentIdRef.current === researchDoc.id) return;
    documentIdRef.current = researchDoc.id;
    setOpenSectionId(null);
  }, [researchDoc.id]);

  const closeOpenDocument = () => {
    setOpenSectionId(null);
    openDocumentSection(null);
  };

  const openSectionById = (sectionId: string) => {
    const section = filledSections.find((item) => item.id === sectionId);
    setOpenSectionId(sectionId);
    if (section) openDocumentSection(section.title);
  };

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    if (menu === "closed") return;
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenu("closed");
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu("closed");
    };
    window.document.addEventListener("mousedown", handlePointer);
    window.document.addEventListener("keydown", handleKey);
    return () => {
      window.document.removeEventListener("mousedown", handlePointer);
      window.document.removeEventListener("keydown", handleKey);
    };
  }, [menu]);

  const handleCopy = async () => {
    const success = await copyToClipboard(generateMarkdown(researchDoc));
    showToast(success ? "Copied to clipboard" : "Failed to copy", success ? "success" : "error");
    setMenu("closed");
  };

  const handleDownload = (format: "word" | "pdf" | "text" | "markdown") => {
    if (format === "word") exportAsWord(researchDoc);
    if (format === "pdf") exportAsPDF(researchDoc);
    if (format === "text") exportAsText(researchDoc);
    if (format === "markdown") exportAsMarkdown(researchDoc);
    if (format !== "pdf") {
      showToast("Download started", "success");
    }
    setMenu("closed");
  };

  const handleConfirmDelete = () => {
    closeOpenDocument();
    clearDocumentContent();
    setConfirmDelete(false);
    setMenu("closed");
    showToast("Document content cleared", "success");
  };

  if (isCollapsed) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex h-full w-12 flex-col items-center py-3"
      >
        <button
          onClick={onToggleCollapse}
          aria-label="Expand research document"
          className="rounded p-1.5 text-fg hover:bg-bg-secondary"
        >
          <Icons.panelOpen className="h-[18px] w-[18px]" />
        </button>
        <div className="mt-4">
          <Icons.document className="h-5 w-5 text-fg-muted" />
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ x: 12, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      className="relative flex h-full w-full flex-col bg-transparent"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={cn(
              "absolute left-4 right-4 top-4 z-50 rounded-[8px] p-3 shadow-lg",
              toast.type === "success" ? "bg-success text-white" : "bg-error text-white",
            )}
          >
            <div className="flex items-center gap-2">
              {toast.type === "success" ? (
                <Icons.check className="h-4 w-4" />
              ) : (
                <Icons.error className="h-4 w-4" />
              )}
              <span className="text-sm font-medium">{toast.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {openSection ? (
        <div className="workspace-document-card" data-testid="document-reader-card">
          <div className="workspace-toolbar">
            <div className="flex min-w-0 items-center gap-2">
              <Icons.document className="h-4 w-4 shrink-0 text-fg" />
              <h2 className="workspace-toolbar-title">{openSection.title}</h2>
            </div>

            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={closeOpenDocument}
                aria-label="Close document"
                className="workspace-icon-button"
              >
                <Icons.close className="h-[18px] w-[18px]" />
              </button>
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenu((current) => (current === "closed" ? "root" : "closed"))}
                  aria-label="Document actions"
                  aria-expanded={menu !== "closed"}
                  aria-haspopup="menu"
                  className="workspace-icon-button"
                >
                  <Icons.moreVertical className="h-[18px] w-[18px]" />
                </button>

                <AnimatePresence>
                  {menu !== "closed" && (
                    <motion.div
                      role="menu"
                      initial={{ opacity: 0, scale: 0.96, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -4 }}
                      className="workspace-document-menu"
                    >
                      {menu === "root" ? (
                        <>
                          <MenuItem
                            icon={<Icons.copy className="h-4 w-4" />}
                            label="Copy"
                            disabled={!hasContent}
                            onClick={() => void handleCopy()}
                          />
                          <MenuItem
                            icon={<Icons.trash className="h-4 w-4" />}
                            label="Delete"
                            disabled={!hasContent}
                            danger
                            onClick={() => {
                              setMenu("closed");
                              setConfirmDelete(true);
                            }}
                          />
                          <MenuItem
                            icon={<Icons.download className="h-4 w-4" />}
                            label="Download"
                            disabled={!hasContent}
                            trailing={<Icons.chevronRight className="h-3.5 w-3.5" />}
                            onClick={() => setMenu("download")}
                          />
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setMenu("root")}
                            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-fg-muted hover:bg-bg-secondary"
                          >
                            Back
                          </button>
                          <MenuItem label="Word" onClick={() => handleDownload("word")} />
                          <MenuItem label="PDF" onClick={() => handleDownload("pdf")} />
                          <MenuItem label="Text" onClick={() => handleDownload("text")} />
                          <MenuItem label="Markdown" onClick={() => handleDownload("markdown")} />
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <article className="workspace-document-column">
              <h1 className="workspace-document-title">{openSection.title}</h1>
              <div className="mt-8 space-y-3">
                {openSection.content.map((item) => (
                  <PaperBlock
                    key={item.id}
                    item={item}
                    skipHeading={openSection.title}
                  />
                ))}
              </div>
            </article>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!hasContent ? (
            <EmptyDocument
              currentPhase={currentPhase}
              onClose={onToggleCollapse}
            />
          ) : (
            <DocumentLibrary
              groups={sectionsByPhase}
              onOpen={openSectionById}
            />
          )}
        </div>
      )}

      <AnimatePresence>
        {confirmDelete && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm"
            onClick={() => setConfirmDelete(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="clear-document-title"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 id="clear-document-title" className="mb-2 font-semibold text-fg">
                Delete document content?
              </h3>
              <p className="mb-4 text-sm text-fg-muted">
                This clears the generated sections. The project and its titles stay in place.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="workspace-btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="workspace-btn-danger"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function MenuItem({
  label,
  onClick,
  icon,
  trailing,
  danger = false,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  trailing?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors",
        danger
          ? "workspace-menu-item-danger"
          : "text-fg hover:bg-bg-secondary",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {trailing}
    </button>
  );
}

function DocumentLibrary({
  groups,
  onOpen,
}: {
  groups: { phase: Phase; sections: DocumentSection[] }[];
  onOpen: (sectionId: string) => void;
}) {
  return (
    <div className="workspace-doc-library">
      {groups.map(({ phase, sections }) => {
        const config = phaseConfig[phase];
        return (
          <section key={phase} className="workspace-doc-stage">
            <h3 className="workspace-doc-stage-label">{config.label}</h3>
            <div className="workspace-doc-grid">
              {sections.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  aria-label={section.title}
                  onClick={() => onOpen(section.id)}
                  className="workspace-doc-card"
                >
                  <span className="workspace-doc-card-preview">
                    {sectionPreview(section)}
                  </span>
                  <span className="workspace-doc-card-title">{section.title}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function EmptyDocument({
  currentPhase,
  onClose,
}: {
  currentPhase: Phase;
  onClose?: () => void;
}) {
  const config = phaseConfig[currentPhase];
  const PhaseIcon = config.icon;
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-bg-secondary">
        <PhaseIcon className="h-7 w-7 text-fg-muted" />
      </div>
      <h3 className="mb-1 font-semibold text-fg">{config.label}</h3>
      <p className="mb-4 max-w-[240px] text-sm text-fg-muted">{config.emptyHint}</p>
      {onClose ? (
        <button type="button" className="workspace-btn-secondary" onClick={onClose}>
          Back to chat
        </button>
      ) : null}
    </div>
  );
}

function PaperBlock({
  item,
  skipHeading,
}: {
  item: DocumentContent;
  skipHeading?: string;
}) {
  return (
    <div>
      {item.label && (
        <p className="workspace-document-label">{item.label}</p>
      )}
      {item.type === "text" && (
        <DocumentProse
          text={item.value as string}
          skipHeading={skipHeading}
        />
      )}
      {item.type === "quote" && (
        <blockquote className="workspace-document-quote">
          {documentPreviewText(String(item.value), { skipHeading })}
        </blockquote>
      )}
      {item.type === "metric" && (
        <p className="workspace-document-body font-medium">{String(item.value)}</p>
      )}
      {item.type === "list" && Array.isArray(item.value) && (
        <DocumentList items={item.value} />
      )}
      {item.type === "table" && (
        <PaperTable table={item.value as TableData} />
      )}
    </div>
  );
}

function DocumentProse({
  text,
  skipHeading,
}: {
  text: string;
  skipHeading?: string;
}) {
  const blocks = parseDocumentText(text, { skipHeading });
  if (blocks.length === 0) return null;
  return (
    <div className="workspace-document-prose">
      {blocks.map((block, index) => (
        <DocumentBlockView key={`${block.type}-${index}`} block={block} />
      ))}
    </div>
  );
}

function DocumentBlockView({ block }: { block: DocumentDisplayBlock }) {
  if (block.type === "heading") {
    return <h2 className="workspace-document-heading">{block.text}</h2>;
  }
  if (block.type === "label") {
    return <p className="workspace-document-label">{block.text}</p>;
  }
  if (block.type === "quote") {
    return <blockquote className="workspace-document-quote">{block.text}</blockquote>;
  }
  if (block.type === "list") {
    return <DocumentList items={block.items} />;
  }
  return <p className="workspace-document-body">{block.text}</p>;
}

function DocumentList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
      {items.map((value, index) => (
        <li key={index} className="workspace-document-body flex items-start gap-2">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg" />
          <span>{value}</span>
        </li>
      ))}
    </ul>
  );
}

function PaperTable({ table }: { table: TableData }) {
  if (!table.headers || !table.rows) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="workspace-document-body w-full text-left">
        <thead className="bg-bg-secondary text-fg">
          <tr>
            {table.headers.map((header) => (
              <th key={header} className="px-3 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-line">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-3 py-2 text-fg-secondary">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
