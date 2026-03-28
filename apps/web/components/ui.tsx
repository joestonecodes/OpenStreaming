"use client";

import clsx from "clsx";

export function Button(
  props: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    tone?: "primary" | "secondary" | "ghost";
  }
) {
  const { className, tone = "primary", ...rest } = props;

  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-[4px] border px-4 py-2.5 text-sm font-medium transition",
        tone === "primary" && "border-frame bg-frame text-white hover:bg-ink",
        tone === "secondary" && "border-[var(--border)] bg-white text-ink hover:bg-[#f4f6f8]",
        tone === "ghost" && "border-[var(--border)] bg-transparent text-ink hover:bg-[#f4f6f8]",
        className
      )}
      {...rest}
    />
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx("rounded-[6px] border border-[var(--border)] bg-[var(--panel)] p-6 shadow-panel", className)}>{children}</div>;
}

export function Field(
  props: React.InputHTMLAttributes<HTMLInputElement> & {
    label: string;
  }
) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-2 text-sm text-[var(--muted)]">
      <span>{label}</span>
      <input
        className={clsx(
          "rounded-[4px] border border-[var(--border)] bg-[#fbfbfc] px-4 py-3 text-sm text-ink outline-none transition focus:border-frame",
          className
        )}
        {...rest}
      />
    </label>
  );
}

export function Select(
  props: React.SelectHTMLAttributes<HTMLSelectElement> & {
    label: string;
  }
) {
  const { label, className, children, ...rest } = props;
  return (
    <label className="flex flex-col gap-2 text-sm text-[var(--muted)]">
      <span>{label}</span>
      <select
        className={clsx(
          "rounded-[4px] border border-[var(--border)] bg-[#fbfbfc] px-4 py-3 text-sm text-ink outline-none transition focus:border-frame",
          className
        )}
        {...rest}
      >
        {children}
      </select>
    </label>
  );
}

export function TextArea(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    label: string;
  }
) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-2 text-sm text-[var(--muted)]">
      <span>{label}</span>
      <textarea
        className={clsx(
          "min-h-28 rounded-[4px] border border-[var(--border)] bg-[#fbfbfc] px-4 py-3 text-sm text-ink outline-none transition focus:border-frame",
          className
        )}
        {...rest}
      />
    </label>
  );
}

export function Badge({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex rounded-[4px] bg-[#eef1f4] px-3 py-1 text-xs font-medium text-frame">{children}</span>;
}
