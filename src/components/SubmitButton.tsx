"use client";
import { useFormStatus } from "react-dom";

/**
 * A form's submit button that shows it is working: while the form is sending it is
 * disabled (so a second click does nothing), marked busy for screen readers, and
 * shows `pending` text if given.
 */
export default function SubmitButton({
  children,
  pending,
  className = "btn",
  title,
  name,
  value,
  formNoValidate,
}: {
  children: React.ReactNode;
  pending?: React.ReactNode;
  className?: string;
  title?: string;
  name?: string;
  value?: string;
  formNoValidate?: boolean;
}) {
  const status = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      title={title}
      name={name}
      value={value}
      formNoValidate={formNoValidate}
      disabled={status.pending}
      aria-busy={status.pending || undefined}
    >
      {status.pending && pending ? pending : children}
    </button>
  );
}
