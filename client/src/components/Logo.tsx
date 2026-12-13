export function Logo({ className = "" }: { className?: string }) {
  // Marca geométrica: coluna de "andamentos" empilhados com um marcador de destaque.
  return (
    <svg
      className={className}
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      aria-label="Painel de Andamentos"
      role="img"
    >
      <rect x="4" y="4" width="24" height="24" rx="5" strokeWidth="2" />
      <line x1="10" y1="11" x2="22" y2="11" strokeWidth="2" strokeLinecap="round" />
      <line x1="10" y1="16" x2="22" y2="16" strokeWidth="2" strokeLinecap="round" />
      <line x1="10" y1="21" x2="17" y2="21" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Marca preenchida com gradiente, para cabeçalhos e tela de acesso. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <span className="brand-mark shrink-0" style={{ width: size, height: size }}>
      <svg
        width={Math.round(size * 0.58)}
        height={Math.round(size * 0.58)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <line x1="5" y1="6.5" x2="19" y2="6.5" />
        <line x1="5" y1="12" x2="19" y2="12" />
        <line x1="5" y1="17.5" x2="12.5" y2="17.5" />
        <circle cx="17.5" cy="17.5" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}
