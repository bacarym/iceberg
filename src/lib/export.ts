import type { Document, Phase, DocumentSection, DocumentContent, TableData, Backlog } from "@/types";
import { formatDate } from "./utils";

/**
 * Generate Markdown export of the document
 */
export function generateMarkdown(doc: Document): string {
  let md = `# ${doc.projectName}\n\n`;
  md += `*Problem Discovery Document*\n`;
  md += `*Generated on ${formatDate(doc.updatedAt)}*\n\n`;
  md += `---\n\n`;

  const phases: Phase[] = ["ideation", "research", "solution"];
  const phaseNames: Record<Phase, string> = {
    ideation: "🔦 Discovery Phase",
    research: "🔍 Validation Phase",
    solution: "📄 Documentation Phase",
  };

  phases.forEach((phase) => {
    const sections = doc.sections.filter(
      (s) => s.phase === phase && s.content.length > 0
    );

    if (sections.length === 0) return;

    md += `## ${phaseNames[phase]}\n\n`;

    sections.forEach((section) => {
      md += `### ${section.title}\n\n`;
      md += formatSectionContent(section.content);
      md += "\n";
    });
  });

  md += `---\n\n`;
  md += `*Document exported from Iceberg - Problem Discovery Platform*\n`;

  return md;
}

/**
 * Format section content to markdown
 */
function formatSectionContent(content: DocumentContent[]): string {
  let result = "";

  content.forEach((item) => {
    if (item.label) {
      result += `**${item.label}**: `;
    }

    switch (item.type) {
      case "text":
        result += `${item.value as string}\n\n`;
        break;

      case "list":
        if (Array.isArray(item.value)) {
          item.value.forEach((v) => {
            result += `- ${v}\n`;
          });
          result += "\n";
        }
        break;

      case "table":
        const tableData = item.value as TableData;
        if (tableData.headers && tableData.rows) {
          // Header row
          result += `| ${tableData.headers.join(" | ")} |\n`;
          // Separator row
          result += `| ${tableData.headers.map(() => "---").join(" | ")} |\n`;
          // Data rows
          tableData.rows.forEach((row) => {
            result += `| ${row.join(" | ")} |\n`;
          });
          result += "\n";
        }
        break;

      case "quote":
        result += `> ${item.value as string}\n\n`;
        break;

      case "metric":
        result += `📊 **${item.value}**\n\n`;
        break;

      default:
        result += `${item.value}\n\n`;
    }

    // Add sources if available
    if (item.sources && item.sources.length > 0) {
      result += `*Sources: ${item.sources.join(", ")}*\n\n`;
    }
  });

  return result;
}

/**
 * Copy markdown to clipboard
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error("Failed to copy to clipboard:", err);
    // Fallback for older browsers
    try {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Download file
 */
export function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Export document as Markdown file
 */
export function exportAsMarkdown(doc: Document) {
  const markdown = generateMarkdown(doc);
  const filename = `${doc.projectName.replace(/\s+/g, "-").toLowerCase()}-research.md`;
  downloadFile(markdown, filename, "text/markdown");
}

/**
 * Generate HTML for PDF export (styled)
 */
export function generatePDFHTML(doc: Document): string {
  const phases: Phase[] = ["ideation", "research", "solution"];
  const phaseNames: Record<Phase, { name: string; icon: string }> = {
    ideation: { name: "Discovery Phase", icon: "🔦" },
    research: { name: "Validation Phase", icon: "🔍" },
    solution: { name: "Documentation Phase", icon: "📄" },
  };

  let sectionsHTML = "";

  phases.forEach((phase) => {
    const sections = doc.sections.filter(
      (s) => s.phase === phase && s.content.length > 0
    );

    if (sections.length === 0) return;

    const phaseInfo = phaseNames[phase];
    sectionsHTML += `
      <div class="phase">
        <h2>${phaseInfo.icon} ${phaseInfo.name}</h2>
        ${sections.map((section) => `
          <div class="section">
            <h3>${section.title}</h3>
            ${formatContentForHTML(section.content)}
          </div>
        `).join("")}
      </div>
    `;
  });

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${doc.projectName} - Research Document</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #1a1a1a;
      padding: 40px;
      max-width: 800px;
      margin: 0 auto;
    }
    
    .header {
      border-bottom: 2px solid #e5e5e5;
      padding-bottom: 24px;
      margin-bottom: 32px;
    }
    
    .header h1 {
      font-size: 28px;
      font-weight: 700;
      color: #111;
      margin-bottom: 8px;
    }
    
    .header .subtitle {
      font-size: 14px;
      color: #666;
    }
    
    .header .date {
      font-size: 12px;
      color: #999;
      margin-top: 4px;
    }
    
    .phase {
      margin-bottom: 32px;
    }
    
    .phase h2 {
      font-size: 18px;
      font-weight: 600;
      color: #333;
      margin-bottom: 16px;
      padding-bottom: 8px;
      border-bottom: 1px solid #eee;
    }
    
    .section {
      margin-bottom: 20px;
      padding-left: 16px;
      border-left: 3px solid #10b981;
    }
    
    .section h3 {
      font-size: 14px;
      font-weight: 600;
      color: #444;
      margin-bottom: 8px;
    }
    
    .section p {
      color: #555;
      margin-bottom: 8px;
    }
    
    .section ul {
      list-style: none;
      padding-left: 0;
    }
    
    .section ul li {
      color: #555;
      padding-left: 16px;
      position: relative;
      margin-bottom: 4px;
    }
    
    .section ul li:before {
      content: "•";
      color: #10b981;
      position: absolute;
      left: 0;
    }
    
    .footer {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #eee;
      font-size: 11px;
      color: #999;
      text-align: center;
    }
    
    @media print {
      body {
        padding: 20px;
      }
      
      .phase {
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${doc.projectName}</h1>
    <div class="subtitle">Problem Discovery Document</div>
    <div class="date">Generated on ${formatDate(doc.updatedAt)}</div>
  </div>
  
  ${sectionsHTML}
  
  <div class="footer">
    Document exported from Iceberg - Problem Discovery Platform
  </div>
</body>
</html>
  `;
}

/**
 * Format content array to HTML
 */
function formatContentForHTML(content: DocumentContent[]): string {
  return content
    .map((item) => {
      switch (item.type) {
        case "text":
          return `<p>${escapeHTML(item.value as string)}</p>`;

        case "list":
          if (Array.isArray(item.value)) {
            return `<ul>${item.value
              .map((v) => `<li>${escapeHTML(v)}</li>`)
              .join("")}</ul>`;
          }
          return "";

        case "quote":
          return `<blockquote>${escapeHTML(item.value as string)}</blockquote>`;

        case "metric":
          return `<p><strong>📊 ${escapeHTML(item.value as string)}</strong></p>`;

        default:
          return `<p>${escapeHTML(String(item.value))}</p>`;
      }
    })
    .join("");
}

/**
 * Escape HTML special characters
 */
function escapeHTML(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Export document as PDF (opens print dialog)
 */
export function exportAsPDF(doc: Document) {
  const html = generatePDFHTML(doc);
  
  // Open new window with the HTML content
  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    
    // Wait for fonts to load then print
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
      }, 250);
    };
  }
}

/**
 * Export as HTML file
 */
export function exportAsHTML(doc: Document) {
  const html = generatePDFHTML(doc);
  const filename = `${doc.projectName.replace(/\s+/g, "-").toLowerCase()}-research.html`;
  downloadFile(html, filename, "text/html");
}

/**
 * Generate markdown for a Backlog, grouped by priority with checkboxes.
 */
const BACKLOG_PRIORITY_LABELS: Record<"P0" | "P1" | "P2", string> = {
  P0: "P0 — Critical",
  P1: "P1 — Important",
  P2: "P2 — Nice to have",
};

export function backlogToMarkdown(backlog: Backlog, projectName: string): string {
  const lines: string[] = [];
  lines.push(`# ${projectName} — Product Backlog`);
  lines.push("");
  lines.push(`_Generated on ${new Date(backlog.generatedAt).toLocaleString()}_`);
  lines.push("");
  lines.push("---");
  lines.push("");

  for (const level of ["P0", "P1", "P2"] as const) {
    const stories = backlog.stories.filter((s) => s.priority === level);
    if (stories.length === 0) continue;
    lines.push(`## ${BACKLOG_PRIORITY_LABELS[level]}`);
    lines.push("");
    for (const s of stories) {
      lines.push(`- [ ] **${s.title}**${s.estimate ? ` _(${s.estimate})_` : ""}`);
      if (s.description) lines.push(`  - _${s.description}_`);
      for (const ac of s.acceptanceCriteria) {
        lines.push(`  - [ ] **Given** ${ac.given}, **when** ${ac.when}, **then** ${ac.then}`);
      }
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("_Generated by Iceberg — Problem Discovery Platform_");
  return lines.join("\n");
}

export function exportBacklogAsMarkdown(backlog: Backlog, projectName: string) {
  const md = backlogToMarkdown(backlog, projectName);
  const filename = `${projectName.replace(/\s+/g, "-").toLowerCase()}-backlog.md`;
  downloadFile(md, filename, "text/markdown");
}
