"use client";

import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";

interface ChatInputProps {
  onSend: (message: string) => void;
  isLoading?: boolean;
  placeholder?: string;
  disabled?: boolean;
}

export function ChatInput({
  onSend,
  isLoading = false,
  placeholder = "Type your message...",
  disabled = false,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
    }
  }, [value]);

  const handleSubmit = () => {
    if (value.trim() && !isLoading && !disabled) {
      onSend(value.trim());
      setValue("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="p-4 border-t border-line/50 bg-bg">
      <div
        className={cn(
          "flex items-end gap-2 p-2 rounded-2xl",
          "bg-surface border border-line",
          "focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10"
        )}
      >
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled || isLoading}
          rows={1}
          className={cn(
            "flex-1 bg-transparent text-fg text-sm resize-none",
            "placeholder:text-fg-muted/50",
            "focus:outline-none",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "px-3 py-2 max-h-[160px]"
          )}
        />

        <motion.button
          onClick={handleSubmit}
          disabled={!value.trim() || isLoading || disabled}
          className={cn(
            "shrink-0 w-9 h-9 rounded-xl",
            "flex items-center justify-center",
            "transition-all duration-200",
            value.trim() && !isLoading
              ? "bg-fg text-bg hover:bg-fg/90"
              : "bg-bg-secondary text-fg-muted"
          )}
          whileHover={value.trim() && !isLoading ? { scale: 1.05 } : undefined}
          whileTap={value.trim() && !isLoading ? { scale: 0.95 } : undefined}
        >
          {isLoading ? (
            <Icons.loading className="w-4 h-4 animate-spin" />
          ) : (
            <Icons.send className="w-4 h-4" />
          )}
        </motion.button>
      </div>

      <p className="mt-2 text-center text-xs text-fg-muted">
        <kbd className="px-1.5 py-0.5 rounded bg-bg-secondary text-fg-muted font-mono text-[10px]">
          Enter
        </kbd>
        {" "}to send •{" "}
        <kbd className="px-1.5 py-0.5 rounded bg-bg-secondary text-fg-muted font-mono text-[10px]">
          Shift+Enter
        </kbd>
        {" "}new line
      </p>
    </div>
  );
}
