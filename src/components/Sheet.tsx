import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { tornPolygon } from '../lib/util';

type SheetProps = {
  seed?: number;
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
  /** Add two strips of washi tape across the top corners. */
  tape?: boolean;
};

/**
 * A torn-paper sheet. The clip-path gives the ragged edge, the wrapper's
 * drop-shadow filter adds a white paper fiber edge and a soft offset shadow.
 */
export function Sheet({ seed = 7, className = '', children, style, tape = false }: SheetProps) {
  const clip = useMemo(() => tornPolygon(seed), [seed]);
  return (
    <div className={`sheet-wrap ${className}`.trim()} style={style}>
      <div className="sheet" style={{ clipPath: clip }}>
        {children}
      </div>
      {tape ? (
        <>
          <span className="tape tape-left" aria-hidden="true" />
          <span className="tape tape-right" aria-hidden="true" />
        </>
      ) : null}
    </div>
  );
}
