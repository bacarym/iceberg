export type ChatHeadingLevel = 1 | 2 | 3;

export type ChatBlock =
  | { type: "heading"; level: ChatHeadingLevel; text: string }
  | { type: "label"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; text: string };

const PROSE_FENCE_LANGS = new Set(["", "text", "markdown", "md", "txt"]);
const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const LABEL_ONLY_RE =
  /^([A-Za-zÀ-ÿ][\wÀ-ÿ'’\-/ ]{0,48})\s*:\s*$/;
const LABEL_VALUE_RE =
  /^([A-Za-zÀ-ÿ][\wÀ-ÿ'’\-/ ]{0,48})\s*:\s+(.+)$/;
const UNORDERED_RE = /^[-*•]\s+(.+)$/;
const ORDERED_RE = /^(\d+)\.\s+(.+)$/;
const FENCE_RE = /^```(\w+)?\s*$/;

function headingLevel(hashes: string): ChatHeadingLevel {
  return Math.min(hashes.length, 3) as ChatHeadingLevel;
}

function isProseFence(lang: string | undefined): boolean {
  return PROSE_FENCE_LANGS.has((lang ?? "").toLowerCase());
}

export function parseChatContent(content: string): ChatBlock[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  return parseLines(lines);
}

function parseLines(lines: string[]): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  let index = 0;

  const pushParagraph = (text: string) => {
    const trimmed = text.trim();
    if (trimmed) blocks.push({ type: "paragraph", text: trimmed });
  };

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed === "" || trimmed === "---" || trimmed === "***") {
      index += 1;
      continue;
    }

    const fence = trimmed.match(FENCE_RE);
    if (fence) {
      const lang = fence[1];
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !FENCE_RE.test(lines[index].trim())) {
        body.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      if (isProseFence(lang)) {
        blocks.push(...parseLines(body));
      } else {
        const code = body.join("\n").trim();
        if (code) blocks.push({ type: "code", text: code });
      }
      continue;
    }

    const heading = trimmed.match(HEADING_RE);
    if (heading) {
      blocks.push({
        type: "heading",
        level: headingLevel(heading[1]),
        text: heading[2].trim(),
      });
      index += 1;
      continue;
    }

    const labelOnly = trimmed.match(LABEL_ONLY_RE);
    if (labelOnly) {
      blocks.push({ type: "label", text: labelOnly[1].trim() });
      index += 1;
      continue;
    }

    const labelValue = trimmed.match(LABEL_VALUE_RE);
    if (labelValue && labelValue[1].length <= 24) {
      blocks.push({ type: "label", text: labelValue[1].trim() });
      pushParagraph(labelValue[2]);
      index += 1;
      continue;
    }

    const unordered = trimmed.match(UNORDERED_RE);
    if (unordered) {
      const items = [unordered[1]];
      index += 1;
      while (index < lines.length) {
        const next = lines[index].trim().match(UNORDERED_RE);
        if (!next) break;
        items.push(next[1]);
        index += 1;
      }
      blocks.push({ type: "list", ordered: false, items });
      continue;
    }

    const ordered = trimmed.match(ORDERED_RE);
    if (ordered) {
      const items = [ordered[2]];
      index += 1;
      while (index < lines.length) {
        const next = lines[index].trim().match(ORDERED_RE);
        if (!next) break;
        items.push(next[2]);
        index += 1;
      }
      blocks.push({ type: "list", ordered: true, items });
      continue;
    }

    pushParagraph(trimmed);
    index += 1;
  }

  return blocks;
}

export function visibleChatText(blocks: ChatBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "list") return block.items.join(" ");
      return block.text;
    })
    .join("\n");
}
