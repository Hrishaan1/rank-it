import { useMemo } from 'react';
import { decodeShare, payloadToList, type SharePayload } from '../lib/share';
import { Board } from './Board';
import { Sheet } from './Sheet';
import { IconLink, IconPlus } from './Icons';

type SharedViewProps = {
  code: string;
  onSaveCopy: (payload: SharePayload) => void;
  onMakeOwn: () => void;
};

/** Read-only view of a ranking that arrived through a share link. */
export function SharedView({ code, onSaveCopy, onMakeOwn }: SharedViewProps) {
  const payload = useMemo(() => decodeShare(code), [code]);
  const list = useMemo(() => (payload ? payloadToList(payload) : null), [payload]);

  if (!payload || !list) {
    return (
      <div className="shared-view">
        <header className="shared-bar">
          <a className="brand-mini" href="#/" aria-label="Rank It home">
            RANK <em>IT</em>
          </a>
        </header>
        <Sheet seed={23} className="broken-sheet">
          <div className="broken">
            <p className="hero-script">oops</p>
            <h1 className="hero-title">This link is broken or incomplete.</h1>
            <p className="modal-body">Ask for a new link, or start your own ranking.</p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary btn-big" onClick={onMakeOwn}>
                <IconPlus /> Start a list
              </button>
              <a className="btn btn-ghost btn-big" href="#/">
                Open Rank It
              </a>
            </div>
          </div>
        </Sheet>
      </div>
    );
  }

  const count = list.tray.length + list.tiers.reduce((s, t) => s + t.items.length, 0);

  return (
    <div className="shared-view">
      <style>{`.shared-view .tier-items:empty::before { content: none; }`}</style>
      <header className="shared-bar">
        <a className="brand-mini" href="#/" aria-label="Rank It home">
          RANK <em>IT</em>
        </a>
        <span className="shared-badge">
          <IconLink /> shared list
        </span>
      </header>

      <section className="shared-head">
        <h1 className="shared-title">{list.title}</h1>
        <p className="shared-sub">
          {count} sticker{count === 1 ? '' : 's'} · shared as text only, so photos are not in the link
        </p>
      </section>

      <Board list={list} images={{}} readOnly />

      <div className="shared-actions">
        <button type="button" className="btn btn-primary btn-big" onClick={() => onSaveCopy(payload)}>
          Save a copy &amp; edit
        </button>
        <button type="button" className="btn btn-ghost btn-big" onClick={onMakeOwn}>
          <IconPlus /> Make my own list
        </button>
      </div>
    </div>
  );
}
