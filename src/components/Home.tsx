import { useMemo, useState } from 'react';
import type { ImageMap, RankList } from '../types';
import { STICKER_TINTS } from '../lib/data';
import { inkOn, timeAgo, tiltFor, tintFor } from '../lib/util';
import { Sheet } from './Sheet';
import { ConfirmDialog } from './Modal';
import { IconClose, IconCopy, IconPlus, IconShare, IconSpark, IconTrash } from './Icons';

type HomeProps = {
  lists: RankList[];
  images: ImageMap;
  onNew: () => void;
  onSample: () => void;
  onOpen: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  showInstallHint: boolean;
  onDismissInstallHint: () => void;
};

function CardPreview({ list, images }: { list: RankList; images: ImageMap }) {
  const tiers = list.tiers.slice(0, 5);
  return (
    <div className="card-preview" aria-hidden="true">
      {tiers.map((tier) => (
        <div className="mini-row" key={tier.id}>
          <span className="mini-label" style={{ background: tier.color, color: inkOn(tier.color) }}>
            {(tier.label || '?').slice(0, 2)}
          </span>
          <span className="mini-items">
            {tier.items.slice(0, 5).map((item) => {
              const src = item.imageId ? images[item.imageId] : undefined;
              return src ? (
                <img key={item.id} src={src} alt="" />
              ) : (
                <i key={item.id} style={{ background: STICKER_TINTS[tintFor(item.id, STICKER_TINTS.length)] }} />
              );
            })}
            {tier.items.length > 5 ? <em>+{tier.items.length - 5}</em> : null}
          </span>
        </div>
      ))}
      {tiers.length === 0 ? <p className="mini-empty">No tiers yet</p> : null}
    </div>
  );
}

export function Home({ lists, images, onNew, onSample, onOpen, onDuplicate, onDelete, showInstallHint, onDismissInstallHint }: HomeProps) {
  const [deleteTarget, setDeleteTarget] = useState<RankList | null>(null);
  const sorted = useMemo(() => [...lists].sort((a, b) => b.updatedAt - a.updatedAt), [lists]);

  return (
    <div className="home">
      <header className="home-head">
        <div className="logo-block">
          <p className="logo-kicker">sticker &amp; cut-out tier lists</p>
          <h1 className="logo" aria-label="Rank It">
            RANK <em>IT</em>
          </h1>
          <p className="logo-sub">Rank anything. Peel. Place. Share.</p>
        </div>
        {sorted.length > 0 ? (
          <button type="button" className="btn btn-primary new-btn" onClick={onNew}>
            <IconPlus /> New list
          </button>
        ) : null}
      </header>

      {showInstallHint ? (
        <aside className="install-hint" aria-label="Add Rank It to your Home Screen">
          <span className="install-icon" aria-hidden="true">
            <IconShare />
          </span>
          <p>
            <strong>Put Rank It on your Home Screen.</strong> In Safari, tap the Share button (a square with an arrow), then{' '}
            <strong>Add to Home Screen</strong>.
          </p>
          <button type="button" className="icon-btn small" aria-label="Hide this hint" title="Hide" onClick={onDismissInstallHint}>
            <IconClose />
          </button>
        </aside>
      ) : null}

      {sorted.length === 0 ? (
        <Sheet seed={5} tape className="hero-sheet">
          <div className="hero">
            <p className="hero-script">cut · peel · stick · rank</p>
            <h2 className="hero-title">Make a tier list that looks like a sticker sheet.</h2>
            <ol className="hero-steps">
              <li>
                <span className="step-num">1</span>
                <span>
                  <strong>Add stickers.</strong> Type a name or pick a photo. Photos are shrunk on your phone and stay on it.
                </span>
              </li>
              <li>
                <span className="step-num">2</span>
                <span>
                  <strong>Drag and rank.</strong> Move stickers into tiers. Rename tiers, add rows, change their colors.
                </span>
              </li>
              <li>
                <span className="step-num">3</span>
                <span>
                  <strong>Save or share.</strong> Export a PNG for your camera roll, or send a link with the names.
                </span>
              </li>
            </ol>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary btn-big" onClick={onNew}>
                <IconPlus /> Start a list
              </button>
              <button type="button" className="btn btn-ghost btn-big" onClick={onSample}>
                <IconSpark /> Try a sample
              </button>
            </div>
          </div>
        </Sheet>
      ) : (
        <section className="lists" aria-label="My lists">
          <div className="lists-head">
            <h2 className="lists-title">My sheets</h2>
            <span className="lists-count">
              {sorted.length} saved on this phone
            </span>
          </div>
          <div className="cards">
            {sorted.map((list, i) => {
              const count = list.tray.length + list.tiers.reduce((sum, t) => sum + t.items.length, 0);
              return (
                <article
                  className="list-card"
                  key={list.id}
                  style={{ ['--card-rot' as string]: `${tiltFor(list.id) * 0.3 - 0.5 + (i % 2 === 0 ? 0 : 0.8)}deg` }}
                >
                  <button type="button" className="card-main" onClick={() => onOpen(list.id)} aria-label={`Open ${list.title}`}>
                    <span className="card-title">{list.title}</span>
                    <span className="card-meta">
                      {count} sticker{count === 1 ? '' : 's'}
                      {list.tray.length ? ` · ${list.tray.length} to place` : ''} · edited {timeAgo(list.updatedAt)}
                    </span>
                    <CardPreview list={list} images={images} />
                  </button>
                  <div className="card-tools">
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-label={`Duplicate ${list.title}`}
                      title="Duplicate"
                      onClick={() => onDuplicate(list.id)}
                    >
                      <IconCopy />
                    </button>
                    <button
                      type="button"
                      className="icon-btn small danger"
                      aria-label={`Delete ${list.title}`}
                      title="Delete"
                      onClick={() => setDeleteTarget(list)}
                    >
                      <IconTrash />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <footer className="home-foot">
        <p>Everything is stored on this phone. No account, no cloud.</p>
      </footer>

      {deleteTarget ? (
        <ConfirmDialog
          title="Delete this list?"
          body={`“${deleteTarget.title}” and its ${deleteTarget.tray.length + deleteTarget.tiers.reduce((s, t) => s + t.items.length, 0)} stickers will be removed from this phone. This cannot be undone.`}
          confirmLabel="Delete list"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            onDelete(id);
          }}
        />
      ) : null}
    </div>
  );
}
