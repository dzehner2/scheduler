"use client";
import { useFormStatus } from "react-dom";

export default function ConfirmButton({
  message,
  className = "btn danger small",
  pending,
  children,
}: {
  message: string;
  className?: string;
  pending?: React.ReactNode;
  children: React.ReactNode;
}) {
  const status = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={status.pending}
      aria-busy={status.pending || undefined}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {status.pending && pending ? pending : children}
    </button>
  );
}
