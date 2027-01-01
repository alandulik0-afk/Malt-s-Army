interface RoleTagProps {
  name: string;
  color: string;
  className?: string;
}

// Clean typographic role indicator matching zero-pill discipline
export function RoleTag({ name, color, className = '' }: RoleTagProps) {
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#A855F7';
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium tracking-wide whitespace-nowrap shrink-0 ${className}`}
      style={{ color: safeColor }}
    >
      <span
        className="inline-block w-2 h-2 shrink-0 rounded-[2px]"
        style={{ backgroundColor: safeColor }}
        aria-hidden="true"
      />
      <span>{name}</span>
    </span>
  );
}
