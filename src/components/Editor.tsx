import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import type { ImageMap, Item, RankList, Tier } from '../types';
import { ITEM_NAME_MAX, LABEL_MAX, MAX_ITEMS, TITLE_MAX, makeItem, makeTier, nextColorInPalette, nextTierColor, nextTierLabel } from '../lib/data';
import { compressImage, nameFromFile } from '../lib/images';
import { renderListPng } from '../lib/exportPng';
import { shareUrlFor } from '../lib/share';
import { safeFileName, uid } from '../lib/util';
import { Board } from './Board';
import { ConfirmDialog, Modal } from './Modal';
import { IconBack, IconCamera, IconCopy, IconDots, IconDownload, IconLink, IconPng, IconPlus, IconShare, IconTrash } from './Icons';
import type { Notify } from './Toast';

type EditorProps = {
  list: RankList;
  images: ImageMap;
  notify: Notify;
  onChange: (updater: (list: RankList) => RankList) => void;
  onAddImages: (added: ImageMap) => void;
  onNavigate: (hash: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

type ExportState = {
  url: string;
  file: File;
  canShare: boolean;
  width: number;
  height: number;
  name: string;
};

function countItems(list: RankList): { placed: number; tray: number; total: number } {
  const placed = list.tiers.reduce((sum, t) => sum + t.items.length, 0);
  const tray = list.tray.length;
  return { placed, tray, total: placed + tray };
}

export function Editor({ list, images, notify, onChange, onAddImages, onNavigate, onDuplicate, onDelete }: EditorProps) {
  const [newName, setNewName] = useState('');
  const [addingPhotos, setAddingPhotos] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dockStatic, setDockStatic] = useState(false);
  const [scrollTier, setScrollTier] = useState<string | null>(null);

  const textRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const shareInputRef = useRef<HTMLInputElement>(null);
  const undoRef = useRef<RankList | null>(null);
  const exportUrlRef = useRef<string | null>(null);
  const textFocusedRef = useRef(false);
  const blurTimerRef = useRef<number | null>(null);

  const counts = countItems(list);
  const shareUrl = useMemo(() => shareUrlFor(list), [list]);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
    };
  }, []);

  // Scroll a freshly added tier into view.
  useEffect(() => {
    if (!scrollTier) return;
    const el = document.querySelector(`[data-tier-row="${scrollTier}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setScrollTier(null);
  }, [scrollTier, list.tiers.length]);

  /** Apply a change. Undoable changes keep the list as it was before the change. */
  const commit = (updater: (l: RankList) => RankList, opts?: { undoMessage?: string; toast?: string }) => {
    const snapshot = list;
    onChange(updater);
    if (opts?.undoMessage) {
      undoRef.current = snapshot;
      notify(opts.undoMessage, {
        label: 'Undo',
        run: () => {
          if (undoRef.current === snapshot) {
            undoRef.current = null;
            onChange(() => snapshot);
          }
        },
      });
    } else if (opts?.toast) {
      notify(opts.toast);
    }
  };

  // ---- title -------------------------------------------------------------
  const setTitle = (value: string) => onChange((l) => ({ ...l, title: value.slice(0, TITLE_MAX) }));
  const commitTitle = (value: string) => {
    if (!value.trim()) setTitle('Untitled ranking');
  };

  // ---- tier operations ---------------------------------------------------
  const moveItems = (tiers: Tier[], tray: Item[]) => {
    onChange((l) => ({ ...l, tiers, tray }));
  };

  const deleteItem = (tierId: string, itemId: string) => {
    let name = 'Sticker';
    for (const tier of list.tiers) for (const item of tier.items) if (item.id === itemId) name = item.name;
    for (const item of list.tray) if (item.id === itemId) name = item.name;
    commit(
      (l) => ({
        ...l,
        tiers: l.tiers.map((t) => (t.id === tierId ? { ...t, items: t.items.filter((i) => i.id !== itemId) } : t)),
        tray: l.tray.filter((i) => i.id !== itemId),
      }),
      { undoMessage: `Removed “${name}”` },
    );
  };

  const deleteTier = (tierId: string) => {
    const tier = list.tiers.find((t) => t.id === tierId);
    if (!tier) return;
    const moved = tier.items;
    commit(
      (l) => {
        const idx = l.tiers.findIndex((t) => t.id === tierId);
        if (idx < 0) return l;
        const tiers = l.tiers.filter((t) => t.id !== tierId);
        return { ...l, tiers, tray: [...moved, ...l.tray] };
      },
      {
        undoMessage: moved.length
          ? `Tier removed · ${moved.length} sticker${moved.length === 1 ? '' : 's'} moved to To be placed`
          : 'Tier removed',
      },
    );
  };

  const moveTier = (tierId: string, dir: -1 | 1) => {
    onChange((l) => {
      const idx = l.tiers.findIndex((t) => t.id === tierId);
      const j = idx + dir;
      if (idx < 0 || j < 0 || j >= l.tiers.length) return l;
      const tiers = [...l.tiers];
      [tiers[idx], tiers[j]] = [tiers[j], tiers[idx]];
      return { ...l, tiers };
    });
  };

  const changeLabel = (tierId: string, label: string) => {
    onChange((l) => ({ ...l, tiers: l.tiers.map((t) => (t.id === tierId ? { ...t, label: label.slice(0, LABEL_MAX) } : t)) }));
  };

  const commitLabel = (tierId: string, label: string) => {
    if (!label.trim()) changeLabel(tierId, '—');
  };

  const cycleColor = (tierId: string) => {
    onChange((l) => ({
      ...l,
      tiers: l.tiers.map((t) =>
        t.id === tierId
          ? { ...t, color: nextColorInPalette(t.color, l.tiers.filter((o) => o.id !== tierId).map((o) => o.color)) }
          : t,
      ),
    }));
  };

  const addTier = () => {
    if (list.tiers.length >= 24) {
      notify('That is the maximum of 24 tiers.');
      return;
    }
    const tier = makeTier(nextTierLabel(list.tiers), nextTierColor(list.tiers));
    onChange((l) => ({ ...l, tiers: [...l.tiers, tier] }));
    setScrollTier(tier.id);
  };

  // ---- adding items ------------------------------------------------------
  const addTextItem = () => {
    const name = newName.replace(/\s+/g, ' ').trim().slice(0, ITEM_NAME_MAX);
    if (!name) {
      textRef.current?.focus();
      return;
    }
    if (counts.total >= MAX_ITEMS) {
      notify('This list is full (500 stickers).');
      return;
    }
    const item = makeItem(name);
    commit((l) => ({ ...l, tray: [...l.tray, item] }));
    setNewName('');
  };

  const onPickPhotos = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const chosen = Array.from(files).slice(0, 12);
    setAddingPhotos(true);
    const added: ImageMap = {};
    const items: Item[] = [];
    let failed = 0;
    for (const file of chosen) {
      try {
        const dataUrl = await compressImage(file);
        const imageId = uid();
        added[imageId] = dataUrl;
        items.push(makeItem(nameFromFile(file.name), imageId));
      } catch {
        failed += 1;
      }
    }
    if (items.length) {
      onAddImages(added);
      commit((l) => {
        const room = Math.max(0, MAX_ITEMS - (l.tray.length + l.tiers.reduce((s, t) => s + t.items.length, 0)));
        return { ...l, tray: [...l.tray, ...items.slice(0, room)] };
      });
    }
    setAddingPhotos(false);
    if (photoRef.current) photoRef.current.value = '';
    if (items.length && failed) {
      notify(`Added ${items.length} photo${items.length === 1 ? '' : 's'}. ${failed} could not be read.`);
    } else if (items.length) {
      notify(`Added ${items.length} photo${items.length === 1 ? '' : 's'} to To be placed`);
    } else if (failed) {
      notify(`Could not read ${failed === 1 ? 'that photo' : `${failed} photos`}. Try a JPEG or a screenshot.`);
    }
  };

  // ---- dock focus handling (keeps the field above the iPhone keyboard) ----
  const onTextFocus = (e: FocusEvent<HTMLInputElement>) => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    textFocusedRef.current = true;
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    setDockStatic(true);
    const el = e.currentTarget;
    window.setTimeout(() => {
      if (document.activeElement === el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 90);
  };

  const onTextBlur = () => {
    textFocusedRef.current = false;
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    // Wait briefly so a tap on Add or Photo still lands on the button before the dock moves.
    blurTimerRef.current = window.setTimeout(() => {
      if (!textFocusedRef.current) setDockStatic(false);
    }, 260);
  };

  const onBoardTouch = () => {
    if (!textFocusedRef.current) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active === textRef.current) active.blur();
  };

  // ---- share -------------------------------------------------------------
  const copyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        notify('Link copied');
        return;
      }
    } catch {
      // Clipboard permission denied: try the selection fallback below.
    }
    const input = shareInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    notify(ok ? 'Link copied' : 'Select the link, then copy it.');
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: list.title, text: `My ranking: ${list.title}`, url: shareUrl });
    } catch (err) {
      if ((err as DOMException | undefined)?.name !== 'AbortError') notify('Could not open the share sheet. Copy the link instead.');
    }
  };

  // ---- export PNG --------------------------------------------------------
  const makePng = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      // Let the button repaint its "Making PNG…" label before the canvas work starts.
      await new Promise((r) => window.setTimeout(r, 30));
      const result = await renderListPng(list, images);
      const name = `${safeFileName(list.title)}-rank-it.png`;
      const file = new File([result.blob], name, { type: 'image/png' });
      let canShare = false;
      try {
        canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      } catch {
        canShare = false;
      }
      const url = URL.createObjectURL(result.blob);
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = url;
      setExportState({ url, file, canShare, width: result.width, height: result.height, name });
    } catch {
      notify('Could not make the PNG. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const closeExport = () => {
    setExportState(null);
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
  };

  const sharePng = async () => {
    if (!exportState) return;
    try {
      await navigator.share({ files: [exportState.file], title: list.title, text: `${list.title} — ranked on Rank It` });
    } catch (err) {
      if ((err as DOMException | undefined)?.name !== 'AbortError') notify('Could not share. Use Download instead.');
    }
  };

  const downloadPng = () => {
    if (!exportState) return;
    const a = document.createElement('a');
    a.href = exportState.url;
    a.download = exportState.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify('PNG download started');
  };

  // ---- render ------------------------------------------------------------
  return (
    <div className="editor">
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Back to my lists" title="My lists" onClick={() => onNavigate('#/')}>
          <IconBack />
        </button>
        <input
          className="title-input"
          value={list.title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={(e) => commitTitle(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          aria-label="List title"
          placeholder="Name this ranking"
          title="Tap to rename"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="done"
        />
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="List options"
            title="List options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconDots />
          </button>
          {menuOpen ? (
            <>
              <button type="button" className="menu-scrim" aria-label="Close options" tabIndex={-1} onClick={() => setMenuOpen(false)} />
              <div className="menu-panel" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDuplicate();
                  }}
                >
                  <IconCopy /> Duplicate list
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                >
                  <IconTrash /> Delete list
                </button>
              </div>
            </>
          ) : null}
        </div>
      </header>

      <div className="action-strip">
        <span className="sticker-count">
          {counts.total} sticker{counts.total === 1 ? '' : 's'}
          {counts.tray ? ` · ${counts.tray} to place` : ''}
        </span>
        <div className="action-strip-btns">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setShareOpen(true)}>
            <IconLink /> Share link
          </button>
          <button type="button" className="btn btn-accent btn-small" onClick={() => void makePng()} disabled={exporting}>
            <IconPng /> {exporting ? 'Making PNG…' : 'Export PNG'}
          </button>
        </div>
      </div>

      {counts.total === 0 ? (
        <p className="howto">
          Type a name or pick a photo below. Then drag stickers into tiers. On a phone, hold a sticker for a moment, or drag it
          by its dotted grip.
        </p>
      ) : null}

      <Board
        list={list}
        images={images}
        onItemsMove={moveItems}
        onDeleteItem={deleteItem}
        onDeleteTier={deleteTier}
        onMoveTier={moveTier}
        onLabelChange={changeLabel}
        onLabelCommit={commitLabel}
        onCycleColor={cycleColor}
        onAddTier={addTier}
        onBoardTouch={onBoardTouch}
      />

      <div className={`dock${dockStatic ? ' is-static' : ''}`}>
        <span className="dock-tape" aria-hidden="true" />
        <form
          className="dock-form"
          onSubmit={(e) => {
            e.preventDefault();
            addTextItem();
          }}
        >
          <input
            ref={textRef}
            className="dock-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onFocus={onTextFocus}
            onBlur={onTextBlur}
            placeholder="Type a name…"
            aria-label="Sticker name"
            maxLength={ITEM_NAME_MAX}
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
          />
          <button type="submit" className="btn btn-ink dock-add" aria-label="Add sticker">
            <IconPlus /> <span>Add</span>
          </button>
          <button
            type="button"
            className="btn btn-accent dock-photo"
            onClick={() => photoRef.current?.click()}
            disabled={addingPhotos}
            aria-label="Add photos from your phone"
          >
            {addingPhotos ? <span className="spinner" aria-hidden="true" /> : <IconCamera />}
            <span>{addingPhotos ? 'Adding…' : 'Photo'}</span>
          </button>
        </form>
        <input
          ref={photoRef}
          className="visually-hidden"
          type="file"
          accept="image/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onPickPhotos(e.target.files)}
        />
      </div>

      {shareOpen ? (
        <Modal onClose={() => setShareOpen(false)} labelledBy="share-title" className="share-card">
          <h2 id="share-title" className="modal-title">
            Share this ranking
          </h2>
          <p className="modal-body">The link carries the title, tiers and names only. Photos stay on this phone.</p>
          <input
            ref={shareInputRef}
            className="share-url"
            readOnly
            value={shareUrl}
            aria-label="Share link"
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
          />
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setShareOpen(false)}>
              Close
            </button>
            {canNativeShare ? (
              <button type="button" className="btn btn-accent" onClick={() => void nativeShare()}>
                <IconShare /> Share…
              </button>
            ) : null}
            <button type="button" className="btn btn-ink" onClick={() => void copyLink()} data-autofocus>
              <IconLink /> Copy link
            </button>
          </div>
        </Modal>
      ) : null}

      {exportState ? (
        <Modal onClose={closeExport} labelledBy="export-title" className="export-card">
          <h2 id="export-title" className="modal-title">
            Your PNG is ready
          </h2>
          <div className="export-preview">
            <img src={exportState.url} alt={`${list.title} tier list as an image`} />
          </div>
          <p className="modal-body small">
            {exportState.width} × {exportState.height} px. On an iPhone you can also long-press the picture to save it to Photos.
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={closeExport}>
              Close
            </button>
            {exportState.canShare ? (
              <button type="button" className="btn btn-accent" onClick={() => void sharePng()}>
                <IconShare /> Share / Save
              </button>
            ) : null}
            <button type="button" className="btn btn-ink" onClick={downloadPng} data-autofocus={exportState.canShare ? undefined : true}>
              <IconDownload /> Download
            </button>
          </div>
        </Modal>
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete this list?"
          body={`“${list.title}” and its ${counts.total} sticker${counts.total === 1 ? '' : 's'} will be removed from this phone. This cannot be undone.`}
          confirmLabel="Delete list"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            onDelete();
          }}
        />
      ) : null}
    </div>
  );
}
