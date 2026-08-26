"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import type { Message } from "@/types";
import { ChatMessageImages } from "./chat-image-thumbs";
import { parseChatContent, type ChatBlock } from "./format-chat-content";
import { ResearchCard } from "./research-card";

interface ChatMessageProps {
  message: Message;
  isLatest?: boolean;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("workspace-message", isUser && "justify-end")}
    >
      <div
        className={cn(
          "workspace-message-stack",
          isUser
            ? "workspace-message-stack-user"
            : "workspace-message-stack-assistant",
        )}
      >
        <div
          className={cn(
            "workspace-message-surface",
            isUser
              ? "workspace-user-message"
              : "workspace-assistant-message",
          )}
        >
          {message.content.trim() ? (
            <MessageContent content={message.content} />
          ) : null}
          {message.attachments?.length ? (
            <ChatMessageImages
              attachments={message.attachments}
            />
          ) : null}
        </div>

        {message.metadata?.researchTask && (
          <ResearchCard task={message.metadata.researchTask} />
        )}

        {message.metadata?.documentUpdate && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="workspace-inset-row flex items-center gap-2 px-3 py-2 text-sm text-fg"
          >
            <Icons.document className="w-4 h-4" />
            <span>Document updated</span>
          </motion.div>
        )}
      </div>

    </motion.div>
  );
}

function MessageContent({ content }: { content: string }) {
  return (
    <div className="workspace-message-copy">
      {parseChatContent(content).map((block, index) => (
        <ChatBlockView key={`${block.type}-${index}`} block={block} />
      ))}
    </div>
  );
}

function ChatBlockView({ block }: { block: ChatBlock }) {
  if (block.type === "heading") {
    return (
      <h3 className="workspace-message-heading">{block.text}</h3>
    );
  }
  if (block.type === "label") {
    return <p className="workspace-message-label">{block.text}</p>;
  }
  if (block.type === "paragraph") {
    return <p className="workspace-message-paragraph">{formatInlineText(block.text)}</p>;
  }
  if (block.type === "code") {
    return <pre className="workspace-message-code">{block.text}</pre>;
  }
  return (
    <div className="workspace-message-list">
      {block.items.map((item, index) => (
        <div key={index} className="workspace-message-list-item">
          <span className="workspace-message-list-mark">
            {block.ordered ? `${index + 1}.` : "•"}
          </span>
          <span>{formatInlineText(item)}</span>
        </div>
      ))}
    </div>
  );
}

function formatInlineText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-semibold text-fg">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className="workspace-message-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="workspace-message"
    >
      <div className="workspace-assistant-message px-4 py-3">
        <div className="flex gap-1.5 items-center h-5">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-2 h-2 rounded-full bg-fg-muted"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 1.2, delay: i * 0.2 }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}
