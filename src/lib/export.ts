import type { Document, Phase, DocumentSection, DocumentContent, TableData, Backlog, Brief } from "@/types";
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
 * Generate a plain-text export of the document (no markdown markers).
 */
export function generatePlainText(doc: Document): string {
  const lines: string[] = [
    doc.projectName,
    "Problem Discovery Document",
    `Generated on ${formatDate(doc.updatedAt)}`,
    "",
  ];

  const phases: Phase[] = ["ideation", "research", "solution"];
  const phaseNames: Record<Phase, string> = {
    ideation: "Discovery Phase",
    research: "Validation Phase",
    solution: "Documentation Phase",
  };

  phases.forEach((phase) => {
    const sections = doc.sections.filter(
      (section) => section.phase === phase && section.content.length > 0,
    );
    if (sections.length === 0) return;

    lines.push(phaseNames[phase]);
    lines.push("");
    sections.forEach((section) => {
      lines.push(section.title);
      lines.push("");
      lines.push(formatSectionPlainText(section.content).trimEnd());
      lines.push("");
    });
  });

  lines.push("Document exported from Iceberg - Problem Discovery Platform");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

function formatSectionPlainText(content: DocumentContent[]): string {
  return content
    .map((item) => {
      const label = item.label ? `${item.label}: ` : "";
      switch (item.type) {
        case "text":
        case "quote":
        case "metric":
          return `${label}${item.value as string}`;
        case "list":
          if (!Array.isArray(item.value)) return label;
          return `${label}${item.value.map((value) => `- ${value}`).join("\n")}`;
        case "table": {
          const table = item.value as TableData;
          if (!table.headers || !table.rows) return label;
          const header = table.headers.join(" | ");
          const rows = table.rows.map((row) => row.join(" | ")).join("\n");
          return `${label}${header}\n${rows}`;
        }
        default:
          return `${label}${String(item.value)}`;
      }
    })
    .join("\n\n");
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

export function exportAsText(doc: Document) {
  const text = generatePlainText(doc);
  const filename = `${doc.projectName.replace(/\s+/g, "-").toLowerCase()}-research.txt`;
  downloadFile(text, filename, "text/plain");
}

export function generateWordHTML(doc: Document): string {
  return generatePDFHTML(doc).replace(
    "<html>",
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">',
  );
}

export function exportAsWord(doc: Document) {
  const html = generateWordHTML(doc);
  const filename = `${doc.projectName.replace(/\s+/g, "-").toLowerCase()}-research.doc`;
  downloadFile(html, filename, "application/msword");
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
    @import url('https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=swap');
    
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Rubik', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #26251e;
      background: #fdfcf9;
      padding: 40px;
      max-width: 800px;
      margin: 0 auto;
    }
    
    .header {
      border-bottom: 1px solid #dbd6ca;
      padding-bottom: 24px;
      margin-bottom: 32px;
    }
    
    .header h1 {
      font-size: 28px;
      font-weight: 600;
      color: #26251e;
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
      border-left: 3px solid #26251e;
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
      color: #26251e;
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

/**
 * Backslash-escape markdown control chars so LLM-generated strings can't break
 * the list rendering of the exported backlog. Covers the chars that matter for
 * our output shape: bold/italic markers, code/fence, links, headers, quotes,
 * table pipes, tildes, and backslash itself.
 */
function escapeMarkdown(s: string): string {
  return s.replace(/[\\`*_#>\[\]|~]/g, (ch) => `\\${ch}`);
}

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
      lines.push(`- [ ] **${escapeMarkdown(s.title)}**${s.estimate ? ` _(${s.estimate})_` : ""}`);
      if (s.description) lines.push(`  - _${escapeMarkdown(s.description)}_`);
      for (const ac of s.acceptanceCriteria) {
        lines.push(
          `  - [ ] **Given** ${escapeMarkdown(ac.given)}, **when** ${escapeMarkdown(ac.when)}, **then** ${escapeMarkdown(ac.then)}`,
        );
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

function escapeBriefHTML(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function generateBriefPDFHTML(brief: Brief, projectName: string): string {
  const esc = escapeBriefHTML;
  const name = esc(projectName);
  const gen = new Date(brief.generatedAt).toLocaleString();

  const personasHTML = brief.personas
    .map(
      (p) => `
    <div class="persona">
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.description)}</p>
      ${p.quote ? `<blockquote>"${esc(p.quote)}"</blockquote>` : ""}
      ${p.painPoints.length > 0 ? `<p><strong>Pain points:</strong></p><ul>${p.painPoints.map((pp) => `<li>${esc(pp)}</li>`).join("")}</ul>` : ""}
      ${p.goals.length > 0 ? `<p><strong>Goals:</strong></p><ul>${p.goals.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>` : ""}
    </div>`,
    )
    .join("");

  const byPriority: Record<"P0" | "P1" | "P2", typeof brief.mvpFeatures> = { P0: [], P1: [], P2: [] };
  for (const f of brief.mvpFeatures) byPriority[f.priority].push(f);
  const priorityLabels = {
    P0: "P0 — Critical",
    P1: "P1 — Important",
    P2: "P2 — Nice to have",
  };
  const mvpHTML = (["P0", "P1", "P2"] as const)
    .filter((k) => byPriority[k].length > 0)
    .map(
      (k) => `
    <div class="priority-group">
      <h3>${priorityLabels[k]}</h3>
      <ul>
        ${byPriority[k].map((f) => `<li><strong>${esc(f.title)}</strong>: ${esc(f.description)}</li>`).join("")}
      </ul>
    </div>`,
    )
    .join("");

  const flowsHTML = brief.userFlows
    .map(
      (flow) => `
    <div class="flow">
      <h3>${esc(flow.name)}</h3>
      <ol>
        ${flow.steps.map((s) => `<li>${esc(s)}</li>`).join("")}
      </ol>
    </div>`,
    )
    .join("");

  const stack = brief.techStack;
  const apis = stack.thirdPartyApis.length > 0
    ? `<li><strong>Third-party APIs:</strong> ${stack.thirdPartyApis.map(esc).join(", ")}</li>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${name} — Build Brief</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 14px; line-height: 1.6; color: #1a1a1a;
    padding: 40px; max-width: 800px; margin: 0 auto;
  }
  .header { border-bottom: 2px solid #e5e5e5; padding-bottom: 24px; margin-bottom: 32px; }
  .header h1 { font-size: 28px; font-weight: 700; color: #111; margin-bottom: 8px; }
  .header .subtitle { font-size: 14px; color: #666; }
  .header .date { font-size: 12px; color: #999; margin-top: 4px; }
  h2 {
    font-size: 18px; font-weight: 600; color: #333;
    margin: 24px 0 12px; padding-bottom: 8px;
    border-bottom: 1px solid #eee;
  }
  h3 { font-size: 14px; font-weight: 600; color: #444; margin: 12px 0 6px; }
  p { color: #555; margin-bottom: 8px; }
  ul, ol { margin: 6px 0 10px 20px; }
  li { color: #555; margin-bottom: 4px; }
  blockquote {
    border-left: 3px solid #10b981;
    padding: 6px 12px; margin: 6px 0;
    font-style: italic; color: #555;
    background: #f7fefc;
  }
  .persona, .flow, .priority-group { margin-bottom: 14px; }
  .footer {
    margin-top: 40px; padding-top: 20px;
    border-top: 1px solid #eee;
    font-size: 11px; color: #999; text-align: center;
  }
  @media print {
    body { padding: 20px; }
    h2 { page-break-after: avoid; }
    .persona, .flow, .priority-group { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="header">
    <h1>${name}</h1>
    <div class="subtitle">Build Brief</div>
    <div class="date">Generated on ${esc(gen)}</div>
  </div>

  <h2>Executive Summary</h2>
  <p>${esc(brief.executiveSummary)}</p>

  <h2>Personas</h2>
  ${personasHTML || "<p><em>No personas identified.</em></p>"}

  <h2>Problem Evidence</h2>
  <p><strong>Problem:</strong> ${esc(brief.problemEvidence.problem)}</p>
  <ul>
    <li><strong>Intensity:</strong> ${brief.problemEvidence.intensity}/10</li>
    <li><strong>Mentions:</strong> ${brief.problemEvidence.mentions}</li>
    <li><strong>Sources:</strong> ${brief.problemEvidence.sources}</li>
  </ul>
  ${brief.problemEvidence.quote ? `<blockquote>"${esc(brief.problemEvidence.quote)}"</blockquote>` : ""}

  <h2>Solution Overview</h2>
  <p>${esc(brief.solutionOverview).replace(/\n/g, "<br/>")}</p>

  <h2>MVP Features</h2>
  ${mvpHTML || "<p><em>No features.</em></p>"}

  <h2>User Flows</h2>
  ${flowsHTML || "<p><em>No flows.</em></p>"}

  <h2>Tech Stack</h2>
  <ul>
    <li><strong>Frontend:</strong> ${esc(stack.frontend)}</li>
    <li><strong>Backend:</strong> ${esc(stack.backend)}</li>
    <li><strong>Database:</strong> ${esc(stack.database)}</li>
    <li><strong>Hosting:</strong> ${esc(stack.hosting)}</li>
    ${apis}
  </ul>
  <p><strong>Rationale:</strong> ${esc(stack.reasoning)}</p>

  <div class="footer">Generated by Iceberg — Problem Discovery Platform</div>
</body>
</html>`;
}

export function exportBriefAsPDF(brief: Brief, projectName: string) {
  const html = generateBriefPDFHTML(brief, projectName);
  const win = window.open("", "_blank");
  if (!win) {
    alert("Pop-up blocked — please allow pop-ups to export the brief as PDF.");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.onload = () => {
    setTimeout(() => win.print(), 300);
  };
}
