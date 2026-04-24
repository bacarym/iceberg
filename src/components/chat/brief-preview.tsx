"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { copyToClipboard, downloadFile, exportBriefAsPDF } from "@/lib/export";
import type { Brief } from "@/types";

interface BriefPreviewProps {
  brief: Brief;
  projectName: string;
  onRegenerate: () => void;
  isRegenerating?: boolean;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
}

function escapeMarkdownHTML(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Renders a safe subset of markdown. ALWAYS escape before applying inline formatting regex,
// so LLM-generated or user-influenced content cannot inject raw HTML (XSS defense).
// Exported for unit testing.
export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  const out: React.ReactNode[] = [];
  let inList = false;
  const flushList = (buffer: React.ReactNode[]) => {
    if (buffer.length > 0) {
      out.push(
        <ul key={out.length} className="list-disc ml-6 my-2 text-fg-secondary space-y-1">
          {buffer}
        </ul>,
      );
    }
  };
  let listBuffer: React.ReactNode[] = [];

  const applyInline = (raw: string): string => {
    const escaped = escapeMarkdownHTML(raw);
    return escaped.replace(/\*\*(.+?)\*\*/g, '<strong class="text-fg">$1</strong>');
  };

  lines.forEach((line, i) => {
    if (line.startsWith("### ")) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      // React auto-escapes children, so passing raw text is XSS-safe.
      out.push(
        <h3 key={i} className="text-base font-semibold text-fg mt-4 mb-2">
          {line.slice(4)}
        </h3>,
      );
    } else if (line.startsWith("## ")) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      out.push(
        <h2
          key={i}
          className="text-lg font-semibold text-fg mt-6 mb-3 border-b border-line pb-1"
        >
          {line.slice(3)}
        </h2>,
      );
    } else if (line.startsWith("# ")) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      out.push(
        <h1 key={i} className="text-xl font-bold text-fg mb-3">
          {line.slice(2)}
        </h1>,
      );
    } else if (line.startsWith("> ")) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      out.push(
        <blockquote
          key={i}
          className="border-l-2 border-primary pl-4 italic text-fg-secondary my-2"
        >
          {line.slice(2)}
        </blockquote>,
      );
    } else if (line.startsWith("- ")) {
      if (!inList) {
        inList = true;
        listBuffer = [];
      }
      // We DO need explicit escape here because we use dangerouslySetInnerHTML
      // to support inline **bold** formatting.
      listBuffer.push(
        <li
          key={i}
          className="text-fg-secondary"
          dangerouslySetInnerHTML={{ __html: applyInline(line.slice(2)) }}
        />,
      );
    } else if (/^\d+\.\s/.test(line)) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      const text = line.replace(/^\d+\.\s/, "");
      out.push(
        <li key={i} className="ml-6 list-decimal text-fg-secondary">
          {text}
        </li>,
      );
    } else if (line.trim() === "---") {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      out.push(<hr key={i} className="my-4 border-line" />);
    } else if (line.trim()) {
      if (inList) {
        flushList(listBuffer);
        listBuffer = [];
        inList = false;
      }
      out.push(
        <p
          key={i}
          className="text-fg-secondary leading-relaxed my-2"
          dangerouslySetInnerHTML={{ __html: applyInline(line) }}
        />,
      );
    } else if (inList) {
      flushList(listBuffer);
      listBuffer = [];
      inList = false;
    }
  });
  if (inList) flushList(listBuffer);
  return <div>{out}</div>;
}

export function BriefPreview({
  brief,
  projectName,
  onRegenerate,
  isRegenerating,
}: BriefPreviewProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [regenConfirm, setRegenConfirm] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(brief.markdown);
    setCopyStatus(ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  };

  const handleDownloadMd = () => {
    downloadFile(brief.markdown, `${slugify(projectName)}-brief.md`, "text/markdown");
  };

  const confirmRegenerate = () => {
    setRegenConfirm(false);
    onRegenerate();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="p-4 bg-primary-muted/30 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icons.document className="w-5 h-5 text-primary" />
          <div>
            <div className="font-semibold text-fg">Build Brief</div>
            <div className="text-xs text-fg-muted">
              Generated {new Date(brief.generatedAt).toLocaleString()}
            </div>
          </div>
        </div>
        <button
          onClick={() => setRegenConfirm(true)}
          disabled={isRegenerating}
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-60 transition-colors flex items-center gap-1"
        >
          {isRegenerating ? (
            <Icons.loading className="w-3 h-3 animate-spin" />
          ) : (
            <Icons.refresh className="w-3 h-3" />
          )}
          Regenerate
        </button>
      </div>

      <div className="sticky top-0 z-10 px-4 py-2 bg-bg/80 backdrop-blur border-b border-line flex items-center gap-2">
        <button
          onClick={handleCopy}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1",
            copyStatus === "copied"
              ? "bg-success-muted text-success"
              : "bg-bg-secondary hover:bg-primary-muted text-fg-secondary",
          )}
        >
          <Icons.document className="w-3 h-3" />
          {copyStatus === "copied" ? "Copied!" : copyStatus === "error" ? "Failed" : "Copy"}
        </button>
        <button
          onClick={handleDownloadMd}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors flex items-center gap-1"
        >
          <Icons.arrowRight className="w-3 h-3 -rotate-90" />
          Download .md
        </button>
        <button
          onClick={() => exportBriefAsPDF(brief, projectName)}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors flex items-center gap-1"
        >
          <Icons.document className="w-3 h-3" />
          Save as PDF
        </button>
      </div>

      <div className="p-5 max-h-[600px] overflow-y-auto">
        <SimpleMarkdown content={brief.markdown} />
      </div>

      {regenConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm"
          onClick={() => setRegenConfirm(false)}
        >
          <div
            className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold text-fg mb-2">Regenerate brief?</h3>
            <p className="text-sm text-fg-muted mb-4">
              This will replace the current brief with a fresh generation. The current version
              cannot be recovered.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setRegenConfirm(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary"
              >
                Cancel
              </button>
              <button
                onClick={confirmRegenerate}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-fg text-bg hover:bg-fg/90"
              >
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
