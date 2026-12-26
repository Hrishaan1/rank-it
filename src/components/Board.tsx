import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { TRAY_ID, findItem, type DropTarget, type ImageMap, type Item, type RankList, type Tier } from '../types';
import { LABEL_MAX, MAX_TIERS } from '../lib/data';
import { inkOn } from '../lib/util';
import { Sheet } from './Sheet';
import { Sticker, StickerCard } from './Sticker';
import { IconClose, IconDown, IconPalette, IconPlus, IconUp } from './Icons';

export type BoardProps = {
  list: RankList;
  images: ImageMap;
  readOnly?: boolean;
  onItemsMove?: (tiers: Tier[], tray: Item[]) => void;
  onDeleteItem?: (tierId: string, itemId: string) => void;
  onDeleteTier?: (tierId: string) => void;
  onMoveTier?: (tierId: string, dir: -1 | 1) => void;
  onLabelChange?: (tierId: string, label: string) => void;
  onLabelCommit?: (tierId: string, label: string) => void;
  onCycleColor?: (tierId: string) => void;
  onAddTier?: () => void;
  /** The board blurs any focused input (for example the add-item field) when touched. */
  onBoardTouch?: () => void;
};

type DragState = { itemId: string; tierId: string; w: number; h: number };

type DragRuntime = {
  item: Item;
  tierId: string;
  pointerId: number;
  w: number;
  h: number;
  offX: number;
  offY: number;
  x: number;
  y: number;
  overTier: string | null;
  overIndex: number | null;
  raf: number;
  cleanup: () => void;
};

type PendingPress = {
  timer: number;
  pointerId: number;
  cleanup: () => void;
};

function tierFontSize(label: string): number {
  const n = label.trim().length;
  if (n <= 1) return 30;
  if (n === 2) return 29;
  if (n === 3) return 24;
  if (n === 4) return 20;
  if (n <= 6) return 16;
  return 14;
}

/**
 * Where would the dragged sticker land in this container?
 * Returns an index among the *other* stickers, in reading order.
 */
function insertionIndex(container: Element, draggedId: string, x: number, y: number): number {
  const els = Array.from(container.querySelectorAll<HTMLElement>('[data-item-id]')).filter(
    (el) => el.dataset.itemId !== draggedId,
  );
  for (let i = 0; i < els.length; i += 1) {
    const r = els[i].getBoundingClientRect();
    if (y < r.top + r.height * 0.5 - 6) return i;
    if (y < r.bottom - 6 && x < r.left + r.width * 0.5) return i;
  }
  return els.length;
}

export function Board(props: BoardProps) {
  const { list, images, readOnly = false } = props;

  const ghostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragRuntime | null>(null);
  const pendingRef = useRef<PendingPress | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);

  // Event listeners outlive a single render, so they read the newest props from here.
  const propsRef = useRef(props);
  propsRef.current = props;

  const cancelPending = () => {
    const p = pendingRef.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    p.cleanup();
    pendingRef.current = null;
  };

  const moveGhost = (rt: DragRuntime) => {
    const g = ghostRef.current;
    if (g) g.style.transform = `translate3d(${rt.x - rt.offX}px, ${rt.y - rt.offY}px, 0)`;
  };

  const recompute = (rt: DragRuntime) => {
    // Aim with the middle of the sticker, not the finger: grabbing a sticker by its
    // corner and letting go must leave it exactly where it was.
    const cx = rt.x - rt.offX + rt.w / 2;
    const cy = rt.y - rt.offY + rt.h / 2;
    const el = document.elementFromPoint(cx, cy);
    const zone = el ? (el.closest('[data-drop-tier]') as HTMLElement | null) : null;
    let overTier: string | null = null;
    let overIndex: number | null = null;
    if (zone && zone.dataset.dropTier) {
      overTier = zone.dataset.dropTier;
      overIndex = insertionIndex(zone, rt.item.id, cx, cy);
    }
    if (rt.overTier !== overTier || rt.overIndex !== overIndex) {
      rt.overTier = overTier;
      rt.overIndex = overIndex;
      setDrop(overTier !== null && overIndex !== null ? { tierId: overTier, index: overIndex } : null);
    }
  };

  const finishDrag = (commit: boolean) => {
    const rt = dragRef.current;
    if (!rt) return;
    dragRef.current = null;
    rt.cleanup();
    setDrag(null);
    setDrop(null);
    if (!commit || rt.overTier === null || rt.overIndex === null) return;

    const targetId = rt.overTier;
    const targetIndex = rt.overIndex;
    const { list: current, onItemsMove } = propsRef.current;
    if (!onItemsMove) return;

    // Locate the item in the current list.
    let fromTierId: string | null = null;
    let fromIndex = -1;
    for (const tier of current.tiers) {
      const idx = tier.items.findIndex((i) => i.id === rt.item.id);
      if (idx >= 0) {
        fromTierId = tier.id;
        fromIndex = idx;
        break;
      }
    }
    if (fromTierId === null) {
      fromIndex = current.tray.findIndex((i) => i.id === rt.item.id);
      if (fromIndex >= 0) fromTierId = TRAY_ID;
    }
    if (fromTierId === null) return;
    // Dropped back exactly where it started: nothing to do.
    if (fromTierId === targetId && fromIndex === targetIndex) return;

    const tiers = current.tiers.map((t) => ({ ...t, items: t.items.filter((i) => i.id !== rt.item.id) }));
    let tray = current.tray.filter((i) => i.id !== rt.item.id);
    if (targetId === TRAY_ID) {
      tray = [...tray];
      tray.splice(Math.min(targetIndex, tray.length), 0, rt.item);
    } else {
      const target = tiers.find((t) => t.id === targetId);
      if (!target) return;
      target.items = [...target.items];
      target.items.splice(Math.min(targetIndex, target.items.length), 0, rt.item);
    }
    onItemsMove(tiers, tray);
  };

  const beginDrag = (item: Item, tierId: string, stickerEl: HTMLElement, startX: number, startY: number, pointerId: number) => {
    if (dragRef.current) return;
    const rect = stickerEl.getBoundingClientRect();
    const rt: DragRuntime = {
      item,
      tierId,
      pointerId,
      w: rect.width,
      h: rect.height,
      offX: Math.max(4, Math.min(rect.width - 4, startX - rect.left)),
      offY: Math.max(4, Math.min(rect.height - 4, startY - rect.top)),
      x: startX,
      y: startY,
      overTier: null,
      overIndex: null,
      raf: 0,
      cleanup: () => {},
    };
    dragRef.current = rt;
    setDrop(null);
    setDrag({ itemId: item.id, tierId, w: rect.width, h: rect.height });

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== rt.pointerId) return;
      if (ev.cancelable) ev.preventDefault();
      rt.x = ev.clientX;
      rt.y = ev.clientY;
      moveGhost(rt);
      recompute(rt);
    };
    // Stop the page from scrolling once a sticker is in the air.
    const onTouchMove = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault();
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === rt.pointerId) finishDrag(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === rt.pointerId) finishDrag(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') finishDrag(false);
    };

    const tick = () => {
      if (dragRef.current !== rt) return;
      const vh = window.innerHeight;
      const topEdge = 84;
      const bottomEdge = 136;
      let dy = 0;
      if (rt.y < topEdge) dy = -Math.min(18, Math.ceil((topEdge - rt.y) / 5));
      else if (rt.y > vh - bottomEdge) dy = Math.min(18, Math.ceil((rt.y - (vh - bottomEdge)) / 5));
      if (dy !== 0) {
        window.scrollBy(0, dy);
        recompute(rt);
      }
      rt.raf = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
    document.body.classList.add('is-dragging');
    rt.raf = requestAnimationFrame(tick);

    rt.cleanup = () => {
      cancelAnimationFrame(rt.raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('is-dragging');
    };
    recompute(rt);
  };

  const onStickerPointerDown = (e: ReactPointerEvent<HTMLElement>, item: Item, tierId: string) => {
    if (readOnly) return;
    const target = e.target as Element;
    if (target.closest('.kill')) return;
    const stickerEl = target.closest('.sticker') as HTMLElement | null;
    if (!stickerEl) return;
    const viaGrip = Boolean(target.closest('.grip'));

    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      e.preventDefault();
      beginDrag(item, tierId, stickerEl, e.clientX, e.clientY, e.pointerId);
      return;
    }
    if (viaGrip) {
      beginDrag(item, tierId, stickerEl, e.clientX, e.clientY, e.pointerId);
      return;
    }

    // Touch or pen on the sticker body: hold briefly to pick the sticker up.
    // A normal swipe moves more than 9 px and keeps scrolling the page.
    cancelPending();
    const sx = e.clientX;
    const sy = e.clientY;
    const pointerId = e.pointerId;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 9) cancelPending();
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) cancelPending();
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    const timer = window.setTimeout(() => {
      if (pendingRef.current?.pointerId !== pointerId) return;
      pendingRef.current = null;
      cleanup();
      beginDrag(item, tierId, stickerEl, sx, sy, pointerId);
    }, 230);
    pendingRef.current = { timer, pointerId, cleanup };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  useEffect(() => {
    return () => {
      const p = pendingRef.current;
      if (p) {
        window.clearTimeout(p.timer);
        p.cleanup();
        pendingRef.current = null;
      }
      const rt = dragRef.current;
      if (rt) {
        rt.cleanup();
        dragRef.current = null;
      }
    };
  }, []);

  // The ghost is mounted by React, then moved by direct style writes for a steady 60 fps.
  useLayoutEffect(() => {
    if (drag && dragRef.current && ghostRef.current) {
      ghostRef.current.style.transform = `translate3d(${dragRef.current.x - dragRef.current.offX}px, ${dragRef.current.y - dragRef.current.offY}px, 0)`;
    }
  }, [drag]);

  const draggingItem = drag ? findItem(list, drag.itemId) : null;

  const renderSticker = (item: Item, tierId: string) => (
    <Sticker
      key={item.id}
      item={item}
      images={images}
      dimmed={drag?.itemId === item.id}
      readOnly={readOnly}
      onPointerDown={(e) => onStickerPointerDown(e, item, tierId)}
      onDelete={(itemId) => props.onDeleteItem?.(tierId, itemId)}
    />
  );

  const trayIsDrop = drop?.tierId === TRAY_ID;
  const trayCells: ReactNode[] = [];
  list.tray.forEach((item, idx) => {
    if (trayIsDrop && drop.index === idx) trayCells.push(<div key={`tray-slot-${idx}`} className="drop-slot" aria-hidden="true" />);
    trayCells.push(renderSticker(item, TRAY_ID));
  });
  if (trayIsDrop && drop.index >= list.tray.length) trayCells.push(<div key="tray-slot-end" className="drop-slot" aria-hidden="true" />);

  const showTray = !readOnly || list.tray.length > 0;

  return (
    <>
      <div
        className={`board${drag ? ' is-drag-active' : ''}`}
        onPointerDownCapture={() => props.onBoardTouch?.()}
      >
        <Sheet seed={11} tape className="board-sheet">
          <div className="board-inner">
            {list.tiers.map((tier, i) => {
              const isDrop = drop?.tierId === tier.id;
              const cells: ReactNode[] = [];
              tier.items.forEach((item, idx) => {
                if (isDrop && drop.index === idx) cells.push(<div key={`slot-${idx}`} className="drop-slot" aria-hidden="true" />);
                cells.push(renderSticker(item, tier.id));
              });
              if (isDrop && drop.index >= tier.items.length) cells.push(<div key="slot-end" className="drop-slot" aria-hidden="true" />);

              return (
                <section
                  key={tier.id}
                  className={`tier-row${isDrop ? ' is-drop-target' : ''}`}
                  data-tier-row={tier.id}
                  data-drop-tier={tier.id}
                  aria-label={`Tier ${tier.label || '?'}`}
                >
                  <div className="tier-label" style={{ background: tier.color, color: inkOn(tier.color) }}>
                    {readOnly ? (
                      <span className="tier-letter" style={{ fontSize: tierFontSize(tier.label) }}>
                        {tier.label}
                      </span>
                    ) : (
                      <input
                        className="tier-input"
                        value={tier.label}
                        maxLength={LABEL_MAX}
                        aria-label={`Tier ${i + 1} label`}
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="characters"
                        enterKeyHint="done"
                        onChange={(e) => props.onLabelChange?.(tier.id, e.target.value)}
                        onBlur={(e) => props.onLabelCommit?.(tier.id, e.target.value)}
                        onFocus={(e) => e.target.select()}
                        style={{ fontSize: tierFontSize(tier.label) }}
                      />
                    )}
                    {readOnly ? null : (
                      <div className="tier-tools">
                        <button
                          type="button"
                          onClick={() => props.onMoveTier?.(tier.id, -1)}
                          disabled={i === 0}
                          aria-label={`Move tier ${tier.label || i + 1} up`}
                          title="Move tier up"
                        >
                          <IconUp />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onMoveTier?.(tier.id, 1)}
                          disabled={i === list.tiers.length - 1}
                          aria-label={`Move tier ${tier.label || i + 1} down`}
                          title="Move tier down"
                        >
                          <IconDown />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onCycleColor?.(tier.id)}
                          aria-label={`Change the color of tier ${tier.label || i + 1}`}
                          title="Change color"
                        >
                          <IconPalette />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onDeleteTier?.(tier.id)}
                          aria-label={`Remove tier ${tier.label || i + 1}`}
                          title="Remove tier"
                        >
                          <IconClose />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="tier-items">{cells}</div>
                </section>
              );
            })}

            {!readOnly && list.tiers.length < MAX_TIERS ? (
              <div className="add-tier-row">
                <button type="button" className="add-tier" onClick={() => props.onAddTier?.()}>
                  <IconPlus /> Add a tier
                </button>
              </div>
            ) : null}

            {showTray ? (
              <section
                className={`tray${trayIsDrop ? ' is-drop-target' : ''}${list.tray.length ? '' : ' is-empty'}`}
                data-drop-tier={TRAY_ID}
                aria-label="To be placed"
              >
                <div className="tray-head">
                  <span className="tray-title">{readOnly ? 'Unranked' : 'To be placed'}</span>
                  {readOnly ? null : (
                    <span className="tray-hint">
                      {list.tray.length
                        ? 'Drag a sticker up into a tier. On a phone, hold it for a moment first.'
                        : 'New stickers land here. Drag them up into a tier.'}
                    </span>
                  )}
                </div>
                <div className="tray-items">{trayCells}</div>
              </section>
            ) : null}
          </div>
        </Sheet>
      </div>

      {drag && draggingItem
        ? createPortal(
            <div className="drag-ghost" ref={ghostRef} style={{ width: drag.w }} aria-hidden="true">
              <StickerCard item={draggingItem} images={images} lifted />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
