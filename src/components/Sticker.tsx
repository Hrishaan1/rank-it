import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { ImageMap, Item } from '../types';
import { STICKER_TINTS } from '../lib/data';
import { tiltFor, tintFor } from '../lib/util';
import { IconClose, IconGrip } from './Icons';

export function chipFontSize(name: string): number {
  const n = name.length;
  if (n <= 4) return 16;
  if (n <= 9) return 13.5;
  if (n <= 16) return 12;
  if (n <= 28) return 10.5;
  return 9.5;
}

/** The visual sticker itself: white border, photo or tinted name chip, caption. */
export function StickerCard({ item, images, lifted = false }: { item: Item; images: ImageMap; lifted?: boolean }) {
  const src = item.imageId ? images[item.imageId] : undefined;
  const style = { '--rot': `${tiltFor(item.id)}deg` } as CSSProperties;
  if (src) {
    return (
      <div className={`sticker-card sticker-photo${lifted ? ' is-lifted' : ''}`} style={style}>
        <img className="sticker-img" src={src} alt="" draggable={false} />
        <span className="sticker-caption">{item.name}</span>
      </div>
    );
  }
  return (
    <div className={`sticker-card sticker-text${lifted ? ' is-lifted' : ''}`} style={style}>
      <span
        className="sticker-chip"
        style={{ background: STICKER_TINTS[tintFor(item.id, STICKER_TINTS.length)], fontSize: chipFontSize(item.name) }}
      >
        {item.name}
      </span>
    </div>
  );
}

type StickerProps = {
  item: Item;
  images: ImageMap;
  dimmed?: boolean;
  readOnly?: boolean;
  onPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
  onDelete?: (itemId: string) => void;
};

/** An interactive sticker with a grip (drag handle) and a remove button. */
export function Sticker({ item, images, dimmed = false, readOnly = false, onPointerDown, onDelete }: StickerProps) {
  return (
    <div
      className={`sticker${dimmed ? ' is-dragging-source' : ''}${readOnly ? ' is-readonly' : ''}`}
      data-item-id={item.id}
      onPointerDown={readOnly ? undefined : onPointerDown}
      onContextMenu={(e) => {
        // Long-press on a touch screen must not open the browser menu mid-drag.
        if (!readOnly) e.preventDefault();
      }}
    >
      <StickerCard item={item} images={images} />
      {readOnly ? null : (
        <>
          <button
            type="button"
            className="sticker-btn grip"
            aria-label={`Drag ${item.name}`}
            title="Drag to move"
            onPointerDown={(e) => {
              e.stopPropagation();
              onPointerDown?.(e);
            }}
          >
            <IconGrip />
          </button>
          <button
            type="button"
            className="sticker-btn kill"
            aria-label={`Remove ${item.name}`}
            title="Remove sticker"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(item.id);
            }}
          >
            <IconClose />
          </button>
        </>
      )}
    </div>
  );
}
