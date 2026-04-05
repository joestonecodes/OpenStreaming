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
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-[4px] border px-4 py-2 text-[15px] font-semibold transition duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50",
        tone === "primary" &&
          "border-transparent bg-[var(--accent)] text-white hover:bg-[var(--accent-active)] active:scale-[0.98]",
        tone === "secondary" &&
          "border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)] active:scale-[0.98]",
        tone === "ghost" &&
          "border-[var(--line)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-muted)] active:scale-[0.98]",
        className
      )}
      {...rest}
    />
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx("paper-panel p-6", className)}>{children}</div>;
}

export function Field(
  props: React.InputHTMLAttributes<HTMLInputElement> & {
    label: string;
  }
) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-medium text-[var(--muted)]">{label}</span>
      <input
        className={clsx(
          "rounded-[4px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-[15px] text-[var(--text)] outline-none transition placeholder:text-[var(--muted-soft)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[rgba(9,127,232,0.12)]",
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
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-medium text-[var(--muted)]">{label}</span>
      <select
        className={clsx(
          "rounded-[4px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-[15px] text-[var(--text)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[rgba(9,127,232,0.12)]",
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
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-medium text-[var(--muted)]">{label}</span>
      <textarea
        className={clsx(
          "min-h-28 rounded-[4px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-[15px] text-[var(--text)] outline-none transition placeholder:text-[var(--muted-soft)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[rgba(9,127,232,0.12)]",
          className
        )}
        {...rest}
      />
    </label>
  );
}

export function Badge({ children }: { children: React.ReactNode }) {
  return <span className="paper-pill">{children}</span>;
}
