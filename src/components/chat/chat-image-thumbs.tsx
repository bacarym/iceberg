"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { getChatImage, type MessageAttachment } from "@/lib/chat-images";

interface PreviewItem {
  id: string;
  name: string;
  url: string | null;
}

export function ChatComposerThumbs({
  items,
  onRemove,
}: {
  items: PreviewItem[];
  onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-2 pb-2">
      {items.map((item) => (
        <div key={item.id} className="relative">
          <ThumbImage url={item.url} name={item.name} className="h-16 w-16" />
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            onClick={() => onRemove(item.id)}
            className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-fg text-bg"
          >
            <Icons.close className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ChatMessageImages({
  attachments,
  inverted,
}: {
  attachments: MessageAttachment[];
  inverted?: boolean;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    void Promise.all(
      attachments.map(async (attachment) => {
        const stored = await getChatImage(attachment.id);
        if (!stored) return null;
        const url = URL.createObjectURL(
          new Blob([stored.bytes], { type: stored.mimeType }),
        );
        objectUrls.push(url);
        return [attachment.id, url] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setUrls(Object.fromEntries(entries.filter(Boolean) as Array<[string, string]>));
    });
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [attachments]);

  if (!attachments.length) return null;
  const open = attachments.find((item) => item.id === openId);

  return (
    <>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {attachments.map((attachment) => (
          <button
            key={attachment.id}
            type="button"
            onClick={() => setOpenId(attachment.id)}
            className="overflow-hidden rounded-[8px] text-left"
          >
            <ThumbImage
              url={urls[attachment.id] ?? null}
              name={attachment.name}
              className={cn(
                "h-28 w-full",
                inverted && "ring-1 ring-bg/20",
              )}
            />
          </button>
        ))}
      </div>
      {open && urls[open.id] && (
        <button
          type="button"
          aria-label="Close image"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setOpenId(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={urls[open.id]}
            alt={open.name}
            className="max-h-full max-w-full rounded-lg"
          />
        </button>
      )}
    </>
  );
}

function ThumbImage({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg bg-bg-secondary",
        className,
      )}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[10px] text-fg-muted">
          {name}
        </div>
      )}
    </div>
  );
}
