"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import type { Message } from "@/types";
import { ResearchCard } from "./research-card";

interface ChatMessageProps {
  message: Message;
  isLatest?: boolean;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const isQuestion = isAssistant && message.content.trim().endsWith("?");

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex gap-3 px-6 py-4", isUser && "justify-end")}
    >
      {isAssistant && (
        <div className="shrink-0">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
            <Icons.sparkles className="w-4 h-4 text-primary-foreground" />
          </div>
        </div>
      )}

      <div className={cn("max-w-[75%] space-y-2", isUser && "items-end")}>
        <div
          className={cn(
            "px-4 py-3 rounded-2xl",
            isUser && "bg-fg text-bg rounded-br-lg",
            isAssistant && !isQuestion && "bg-surface border border-line rounded-bl-lg",
            isQuestion && "bg-primary/5 border border-primary/20 rounded-bl-lg"
          )}
        >
          <MessageContent content={message.content} isUser={isUser} />
        </div>

        {message.metadata?.researchTask && (
          <ResearchCard task={message.metadata.researchTask} />
        )}

        {message.metadata?.documentUpdate && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary-muted text-primary text-sm"
          >
            <Icons.document className="w-4 h-4" />
            <span>Document updated</span>
          </motion.div>
        )}
      </div>

      {isUser && (
        <div className="shrink-0">
          <div className="w-8 h-8 rounded-xl bg-bg-secondary flex items-center justify-center">
            <Icons.user className="w-4 h-4 text-fg-muted" />
          </div>
        </div>
      )}
    </motion.div>
  );
}

function MessageContent({ content, isUser }: { content: string; isUser?: boolean }) {
  const lines = content.split("\n");
  
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((line, index) => {
        if (line.startsWith("### ")) {
          return (
            <h4 key={index} className={cn("font-semibold mt-3 first:mt-0", isUser ? "text-bg" : "text-fg")}>
              {line.replace("### ", "")}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={index} className={cn("font-semibold text-base mt-4 first:mt-0", isUser ? "text-bg" : "text-fg")}>
              {line.replace("## ", "")}
            </h3>
          );
        }
        if (line.startsWith("- ") || line.startsWith("• ")) {
          return (
            <div key={index} className="flex gap-2 pl-1">
              <span className={cn("mt-1", isUser ? "text-bg/70" : "text-primary")}>•</span>
              <span>{formatInlineText(line.replace(/^[-•]\s*/, ""), isUser)}</span>
            </div>
          );
        }
        const numberedMatch = line.match(/^(\d+)\.\s(.+)/);
        if (numberedMatch) {
          return (
            <div key={index} className="flex gap-2 pl-1">
              <span className={cn("font-medium min-w-[1.5rem]", isUser ? "text-bg/70" : "text-primary")}>
                {numberedMatch[1]}.
              </span>
              <span>{formatInlineText(numberedMatch[2], isUser)}</span>
            </div>
          );
        }
        if (line.trim() === "") {
          return <div key={index} className="h-2" />;
        }
        return <p key={index}>{formatInlineText(line, isUser)}</p>;
      })}
    </div>
  );
}

function formatInlineText(text: string, isUser?: boolean) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className={cn("font-semibold", isUser ? "text-bg" : "text-fg")}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

export function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex gap-3 px-6 py-4"
    >
      <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
        <Icons.sparkles className="w-4 h-4 text-primary-foreground" />
      </div>
      <div className="px-4 py-3 rounded-2xl bg-surface border border-line rounded-bl-lg">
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
