"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { generateId } from "@/lib/utils";
import {
  MAX_IMAGES_PER_MESSAGE,
  compressChatImage,
  deleteChatImage,
  getChatImage,
  putChatImage,
  sourceFileError,
  type MessageAttachment,
} from "@/lib/chat-images";
import { ChatComposerThumbs } from "./chat-image-thumbs";
import { ProjectModelMenu } from "./project-model-menu";
import type { AppModelId } from "@/lib/llm/models";

const EMPTY_ATTACHMENTS: MessageAttachment[] = [];

interface PendingImage extends MessageAttachment {
  previewUrl: string;
}

interface ChatInputProps {
  onSend: (message: string, attachments?: MessageAttachment[]) => void;
  modelId: AppModelId;
  onModelChange: (modelId: AppModelId) => void;
  isLoading?: boolean;
  modelSelectionDisabled?: boolean;
  placeholder?: string;
  disabled?: boolean;
  initialValue?: string;
  initialAttachments?: MessageAttachment[];
  autoFocus?: boolean;
  hideTopBorder?: boolean;
}

export function ChatInput({
  onSend,
  modelId,
  onModelChange,
  isLoading = false,
  modelSelectionDisabled = false,
  placeholder = "Type a message or drop a screenshot",
  disabled = false,
  initialValue = "",
  initialAttachments = EMPTY_ATTACHMENTS,
  autoFocus = false,
  hideTopBorder = false,
}: ChatInputProps) {
  const [value, setValue] = useState(initialValue);
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
    }
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    if (!initialAttachments.length) return;
    void Promise.all(
      initialAttachments.map(async (attachment) => {
        const stored = await getChatImage(attachment.id);
        const previewUrl = stored
          ? URL.createObjectURL(new Blob([stored.bytes], { type: stored.mimeType }))
          : "";
        if (previewUrl) urls.push(previewUrl);
        return { ...attachment, previewUrl };
      }),
    ).then((items) => {
      if (!cancelled) setPending(items);
    });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [initialAttachments]);

  const canSend =
    (value.trim().length > 0 || pending.length > 0) && !isLoading && !disabled;

  const addFiles = async (files: File[]) => {
    if (!files.length || disabled || isLoading) return;
    setError(null);
    if (pending.length + files.length > MAX_IMAGES_PER_MESSAGE) {
      setError("You can attach up to 10 images.");
      return;
    }
    const added: PendingImage[] = [];
    for (const file of files) {
      const invalid = sourceFileError(file);
      if (invalid) {
        setError(invalid);
        continue;
      }
      try {
        const compressed = await compressChatImage(file);
        const attachment: PendingImage = {
          id: generateId(),
          mimeType: compressed.mimeType,
          name: compressed.name,
          previewUrl: URL.createObjectURL(
            new Blob([compressed.bytes], { type: compressed.mimeType }),
          ),
        };
        await putChatImage({
          id: attachment.id,
          mimeType: compressed.mimeType,
          name: compressed.name,
          bytes: compressed.bytes,
        });
        added.push(attachment);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Couldn't process that image. Try another screenshot.",
        );
      }
    }
    if (added.length) {
      setPending((current) => [...current, ...added]);
    }
  };

  const removePending = (id: string) => {
    setPending((current) => {
      const target = current.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return current.filter((item) => item.id !== id);
    });
    void deleteChatImage(id);
  };

  const handleSubmit = () => {
    if (!canSend) return;
    const attachments = pending.map(({ id, mimeType, name }) => ({
      id,
      mimeType,
      name,
    }));
    onSend(value.trim(), attachments.length ? attachments : undefined);
    setValue("");
    pending.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setPending([]);
    setError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const coarsePointer =
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: coarse)").matches;
    if (coarsePointer) return;
    e.preventDefault();
    handleSubmit();
  };

  return (
    <div
      className={cn(
        "workspace-composer-area",
        !hideTopBorder && "workspace-composer-area-bordered",
      )}
    >
      <div
        className={cn(
          "workspace-composer",
          "focus-within:border-fg/30",
          isDragging && "border-fg/40",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          void addFiles(Array.from(event.dataTransfer.files));
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files);
          if (!files.length) return;
          event.preventDefault();
          void addFiles(files);
        }}
      >
        <div className="px-3">
          <ChatComposerThumbs
            items={pending.map((item) => ({
              id: item.id,
              name: item.name,
              url: item.previewUrl,
            }))}
            onRemove={removePending}
          />
        </div>

        {error && (
          <p className="px-3 pb-2 text-xs text-error" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-end px-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(event) => {
              void addFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <button
            type="button"
            aria-label="Attach images"
            disabled={disabled || isLoading}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "workspace-attach-button mb-0.5 shrink-0",
              "hover:text-fg",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            <Icons.paperclip className="h-4 w-4" />
          </button>
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || isLoading}
            autoFocus={autoFocus}
            rows={1}
            className={cn(
              "min-w-0 flex-1 resize-none bg-transparent text-[14px] leading-[22px] text-fg",
              "placeholder:text-fg-muted/60",
              "focus:outline-none",
              "disabled:cursor-not-allowed disabled:opacity-50",
              "max-h-[160px] px-2.5 py-0",
            )}
          />
          <div className="mb-0.5 flex items-center gap-1">
            <ProjectModelMenu
              modelId={modelId}
              onModelChange={onModelChange}
              disabled={disabled || isLoading || modelSelectionDisabled}
              compact
            />
            <motion.button
              type="button"
              aria-label="Send message"
              onClick={handleSubmit}
              disabled={!canSend}
              className={cn(
                "workspace-send-button shrink-0",
                canSend && "workspace-send-button-active",
              )}
              whileHover={canSend ? { scale: 1.05 } : undefined}
              whileTap={canSend ? { scale: 0.95 } : undefined}
            >
              {isLoading ? (
                <Icons.loading className="w-4 h-4 animate-spin" />
              ) : (
                <Icons.send className="w-4 h-4" />
              )}
            </motion.button>
          </div>
        </div>
      </div>

    </div>
  );
}
