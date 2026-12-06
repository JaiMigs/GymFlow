"use client";

import * as React from "react";
import { cn } from "@/lib/client/cn";

export type AvatarSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: "h-9 w-9 text-xs",
  md: "h-12 w-12 text-sm",
  lg: "h-14 w-14 text-base",
  xl: "h-24 w-24 text-2xl",
};

function getInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface MemberAvatarProps {
  fullName: string;
  photoUrl?: string | null;
  size?: AvatarSize;
  className?: string;
}

export function MemberAvatar({
  fullName,
  photoUrl,
  size = "md",
  className,
}: MemberAvatarProps) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);

  const showImage = Boolean(photoUrl && failedUrl !== photoUrl);
  const initials = getInitials(fullName);

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-800 text-emerald-300 font-bold select-none border border-slate-200",
        SIZE_CLASSES[size],
        className
      )}
      aria-label={fullName}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl!}
          alt={fullName}
          onError={() => setFailedUrl(photoUrl ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </div>
  );
}
