"use client";

import { Fragment } from "react";
import type { Confidence } from "@/lib/schemas";
import { useWorkspace } from "./WorkspaceProvider";

export { formatDate, formatMonth } from "@/lib/format";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-[#0b4844] disabled:bg-[#7fa6a3]",
  secondary: "border border-line bg-card text-ink hover:bg-paper disabled:text-muted",
  ghost: "text-accent hover:bg-accent-soft disabled:text-muted",
  danger: "border border-[#e6c2bb] bg-card text-[#9c2f22] hover:bg-[#f9e1dc]",
};

export function Button({
  variant = "primary",
  className = "",
  busy,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

const CONFIDENCE_STYLE: Record<Confidence, string> = {
  high: "bg-[#e3f2e6] text-[#1f6b3a]",
  medium: "bg-[#fbf0cf] text-[#6b4f00]",
  low: "bg-[#f9e1dc] text-[#9c2f22]",
};

export function ConfidenceBadge({ level }: { level: Confidence }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${CONFIDENCE_STYLE[level]}`}>
      {level === "high" ? "Strong evidence" : level === "medium" ? "Some evidence" : "Thin evidence"}
    </span>
  );
}

export const ENERGY_STYLE = {
  energising: { bg: "var(--energising-bg)", fg: "var(--energising)", label: "Energising", mark: "▲" },
  mixed: { bg: "var(--mixed-bg)", fg: "var(--mixed)", label: "Mixed", mark: "●" },
  draining: { bg: "var(--draining-bg)", fg: "var(--draining)", label: "Draining", mark: "▼" },
  unknown: { bg: "var(--unknown-bg)", fg: "var(--unknown)", label: "Not enough data", mark: "?" },
} as const;

export function ErrorNote({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-[#e6c2bb] bg-[#fbeeea] px-4 py-3 text-sm text-[#7d2419]">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
          Try again
        </button>
      )}
    </div>
  );
}

/** Live region for long AI calls, so screen reader users hear progress too. */
export function Working({ active, label }: { active: boolean; label: string }) {
  return (
    <p aria-live="polite" className="text-sm text-muted">
      {active ? (
        <span className="inline-flex items-center gap-2">
          <Spinner /> {label}
        </span>
      ) : null}
    </p>
  );
}

export function EvidenceChips({ ids, title }: { ids: string[]; title: string }) {
  const { showEvidence } = useWorkspace();
  if (ids.length === 0) return <span className="text-xs text-muted">No evidence cited</span>;
  return (
    <button
      type="button"
      onClick={() => showEvidence(ids, title)}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1 text-xs font-medium text-ink hover:border-accent"
    >
      <span aria-hidden="true">📎</span>
      {ids.length} source {ids.length === 1 ? "item" : "items"}
      <span className="sr-only">: view evidence for {title}</span>
    </button>
  );
}

/** Renders model text, turning [E12] or [E3, E4] into buttons that open the evidence. */
export function CitedText({
  text,
  className = "",
  as: Tag = "p",
}: {
  text: string;
  className?: string;
  as?: "p" | "span";
}) {
  const { showEvidence, evidenceById } = useWorkspace();
  const parts = text.split(/(\[(?:E\d{1,5}(?:\s*,\s*)?)+\])/g);
  return (
    <Tag className={`whitespace-pre-wrap leading-relaxed ${className}`}>
      {parts.map((part, i) => {
        const ids = part.match(/E\d{1,5}/g);
        if (!ids || !/^\[/.test(part)) return <Fragment key={i}>{withBold(part)}</Fragment>;
        const known = ids.filter((id) => evidenceById.has(id));
        return (
          <button
            key={i}
            type="button"
            onClick={() => showEvidence(ids, `Evidence ${ids.join(", ")}`)}
            className={`mx-0.5 rounded px-1 font-mono text-[0.8em] font-semibold ${known.length === ids.length ? "bg-accent-soft text-accent hover:underline" : "bg-[#f9e1dc] text-[#9c2f22]"}`}
            aria-label={`View evidence ${ids.join(", ")}`}
          >
            {ids.join(", ")}
          </button>
        );
      })}
    </Tag>
  );
}

/** Models occasionally emit **bold** despite instructions; show it as bold rather than raw asterisks. */
function withBold(text: string): React.ReactNode {
  const pieces = text.split(/\*\*([^*\n]+)\*\*/g);
  if (pieces.length === 1) return text;
  return pieces.map((p, i) => (i % 2 === 1 ? <strong key={i}>{p}</strong> : <Fragment key={i}>{p}</Fragment>));
}

export function SectionHeading({
  id,
  title,
  description,
  action,
}: {
  id?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h2 id={id} className="font-display text-3xl tracking-tight">
          {title}
        </h2>
        {description && <p className="mt-2 text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card p-5 ${className}`}>{children}</div>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/60 px-6 py-12 text-center">
      <h3 className="font-display text-xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
