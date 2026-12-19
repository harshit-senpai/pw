"use client";

import { memo, useId, useMemo } from "react";
import type { Confidence } from "@/lib/constants";
import { splitCitations } from "@/lib/evidence";
import { useActions, useWorkspace } from "./WorkspaceProvider";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover disabled:bg-accent-disabled",
  secondary: "border border-line bg-card text-ink hover:bg-paper disabled:text-muted",
  ghost: "text-accent hover:bg-accent-soft disabled:text-muted",
  danger: "border border-danger-line bg-card text-danger hover:bg-danger-soft",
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

// ---------- Form controls ----------

const CONTROL = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";

interface FieldProps {
  label: string;
  /** Shown after the label in muted text, e.g. "optional". */
  hint?: string;
  className?: string;
}

function FieldShell({ label, hint, className = "", children }: FieldProps & { children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label} {hint && <span className="font-normal text-muted">({hint})</span>}
      </label>
      {children(id)}
    </div>
  );
}

export function TextInput({ label, hint, className, ...props }: FieldProps & React.InputHTMLAttributes<HTMLInputElement>) {
  return <FieldShell {...{ label, hint, className }}>{(id) => <input id={id} {...props} className={CONTROL} />}</FieldShell>;
}

export function TextArea({ label, hint, className, ...props }: FieldProps & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <FieldShell {...{ label, hint, className }}>{(id) => <textarea id={id} {...props} className={CONTROL} />}</FieldShell>;
}

export function Checkbox({
  label,
  ...props
}: { label: React.ReactNode } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <label className="flex items-center gap-2 text-sm whitespace-nowrap">
      <input type="checkbox" {...props} className="size-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

// ---------- Status ----------

const CONFIDENCE_STYLE: Record<Confidence, { className: string; label: string }> = {
  high: { className: "bg-success-soft text-success", label: "Strong evidence" },
  medium: { className: "bg-warn-soft text-warn", label: "Some evidence" },
  low: { className: "bg-danger-soft text-danger", label: "Thin evidence" },
};

export function ConfidenceBadge({ level }: { level: Confidence }) {
  const { className, label } = CONFIDENCE_STYLE[level];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}>{label}</span>;
}

export function PrivateBadge() {
  return <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-semibold text-white">Private</span>;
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
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger-line bg-danger-bg px-4 py-3 text-sm text-danger-ink">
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

// ---------- Evidence ----------

export function EvidenceChips({ ids, title }: { ids: string[]; title: string }) {
  const { showEvidence } = useActions();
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
export const CitedText = memo(function CitedText({ text, className = "" }: { text: string; className?: string }) {
  const { evidenceById } = useWorkspace();
  const { showEvidence } = useActions();
  const parts = useMemo(() => splitCitations(text), [text]);
  return (
    <p className={`whitespace-pre-wrap leading-relaxed ${className}`}>
      {parts.map((part, i) => {
        if ("text" in part) return part.text;
        const label = part.ids.join(", ");
        const allKnown = part.ids.every((id) => evidenceById.has(id));
        return (
          <button
            key={i}
            type="button"
            onClick={() => showEvidence(part.ids, `Evidence ${label}`)}
            className={`mx-0.5 rounded px-1 font-mono text-[0.8em] font-semibold ${allKnown ? "bg-accent-soft text-accent hover:underline" : "bg-danger-soft text-danger"}`}
            aria-label={`View evidence ${label}`}
          >
            {label}
          </button>
        );
      })}
    </p>
  );
});

// ---------- Layout ----------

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
