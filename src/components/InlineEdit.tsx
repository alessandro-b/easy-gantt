import { useEffect, useRef, useState } from "react";
import { IconPencil, IconCheck, IconX } from "./Icons";

interface InlineEditProps {
  value: string;
  /** Called with the new value when the user confirms (Enter or ✓). */
  onSubmit: (newValue: string) => void;
  /** Disable editing entirely (read-only mode). */
  disabled?: boolean;
  /** Render as a textarea instead of a single-line input. */
  multiline?: boolean;
  /** Placeholder shown when value is empty (both view and edit mode). */
  placeholder?: string;
  /** Extra className for the input/textarea element. */
  inputClassName?: string;
  /** Extra className for the displayed text in view mode. */
  displayClassName?: string;
  /** Extra className for the outer wrapper. */
  className?: string;
  /** Accessible label for screen readers (defaults to placeholder). */
  ariaLabel?: string;
  /** Optional: number of rows for the textarea variant. */
  rows?: number;
  /** Optional: maxLength forwarded to the input/textarea. */
  maxLength?: number;
}

/**
 * Click-to-edit field. Shows the value as plain text with a pencil button
 * (visible on hover); click anywhere on the text or the pencil to enter
 * edit mode. Confirm with Enter or the ✓ button. Cancel with Escape, the ✗
 * button, or by clicking outside.
 *
 * For `multiline`, Enter inserts a newline and confirmation is via Ctrl+Enter
 * or the ✓ button.
 */
export function InlineEdit({
  value,
  onSubmit,
  disabled = false,
  multiline = false,
  placeholder,
  inputClassName,
  displayClassName,
  className,
  ariaLabel,
  rows = 3,
  maxLength,
}: InlineEditProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Sync external value changes while not editing.
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  // Focus + select on enter-edit.
  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (el instanceof HTMLInputElement) el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  // Click-outside cancels (does NOT commit), per the agreed UX:
  // "termina quando pigi il baffo o invio".
  useEffect(() => {
    if (!editing) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setDraft(value);
        setEditing(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [editing, value]);

  function startEdit() {
    if (disabled) return;
    setDraft(value);
    setEditing(true);
  }
  function commit() {
    if (draft !== value) onSubmit(draft);
    setEditing(false);
  }
  function cancel() {
    setDraft(value);
    setEditing(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key === "Enter") {
      if (multiline && !(e.ctrlKey || e.metaKey)) return; // newline
      e.preventDefault();
      commit();
    }
  }

  const label = ariaLabel ?? placeholder ?? "Edit value";

  if (!editing) {
    const isEmpty = value.trim().length === 0;
    return (
      <div className={`inline-edit ${className ?? ""}`}>
        <span
          className={`inline-edit-display ${displayClassName ?? ""} ${
            isEmpty ? "is-empty" : ""
          } ${multiline ? "multiline" : ""}`}
          aria-label={label}
        >
          <span className="inline-edit-text">
            {isEmpty ? placeholder ?? "—" : value}
          </span>
        </span>
        {!disabled && (
          <button
            type="button"
            className="inline-edit-btn inline-edit-pencil-btn"
            onClick={startEdit}
            aria-label="Edit"
            title="Edit"
          >
            <IconPencil size={12} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`inline-edit editing ${className ?? ""}`} ref={wrapRef}>
      {multiline ? (
        <textarea
          ref={inputRef as React.RefObject<HTMLTextAreaElement>}
          className={inputClassName}
          value={draft}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={label}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
      ) : (
        <input
          ref={inputRef as React.RefObject<HTMLInputElement>}
          className={inputClassName}
          value={draft}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={label}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
      )}
      <div className="inline-edit-actions">
        <button
          type="button"
          className="inline-edit-btn ok"
          onClick={commit}
          title={multiline ? "Confirm (Ctrl+Enter)" : "Confirm (Enter)"}
          aria-label="Confirm"
        >
          <IconCheck size={12} />
        </button>
        <button
          type="button"
          className="inline-edit-btn cancel"
          onClick={cancel}
          title="Cancel (Esc)"
          aria-label="Cancel"
        >
          <IconX size={12} />
        </button>
      </div>
    </div>
  );
}
