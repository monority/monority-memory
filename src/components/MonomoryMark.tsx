import { LogoMark } from '@monority/ui/logo-mark';

/**
 * Marque monomory : re-export fin de `LogoMark` (@monority/ui) pour rester
 * aligne sur le systeme de design ui.monority.dev.
 */
export function MonomoryMark({
  className = 'h-6 w-6',
  size,
  tokenThemed = false,
}: {
  className?: string;
  size?: number;
  tokenThemed?: boolean;
}) {
  return (
    <LogoMark
      size={size ?? 24}
      variant="current"
      className={className}
      data-token-themed={tokenThemed ? 'true' : undefined}
    />
  );
}