export default function Logo({ size = "lg" }: { size?: "sm" | "lg" }) {
  return (
    <span className={`logo logo-${size}`} aria-label="Landline">
      <span className="logo-word">Landline</span>
      <span className="logo-stripes" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}
