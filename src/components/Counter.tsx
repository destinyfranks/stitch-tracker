interface Props { value: number; onChange: (n: number) => void; label: string }

export function Counter({ value, onChange, label }: Props) {
  return (
    <div className="counter" role="group" aria-label={label}>
      <div className="counter-label">{label}</div>
      <button className="btn round" onClick={() => onChange(Math.max(0, value - 1))} aria-label="Decrease row count">−</button>
      <output className="counter-value" aria-live="polite">{value}</output>
      <button className="btn round primary" onClick={() => onChange(value + 1)} aria-label="Increase row count">+</button>
      <button className="btn ghost sm" onClick={() => onChange(0)} disabled={!value}>Reset</button>
    </div>
  );
}
