export function Logo({ className = "" }: { className?: string }) {
  return <img className={className} src="/prazzo-logo.svg" width="144" height="63" alt="PRAZZO" />;
}

export function BrandMark({ size = 36 }: { size?: number }) {
  return <img className="shrink-0" src="/icon-source.svg" width={size} height={size} alt="PRAZZO" />;
}
