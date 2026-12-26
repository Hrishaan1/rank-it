import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImageMap, RankList } from './types';
import { collectImageIds } from './types';
import { cloneList, makeList, makeSampleList } from './lib/data';
import { loadImages, loadLists, loadMeta, saveImages, saveLists, saveMeta, type Meta } from './lib/storage';
import { decodeShare, payloadToList, sanitizeList, type SharePayload } from './lib/share';
import { uid } from './lib/util';
import { Editor } from './components/Editor';
import { Home } from './components/Home';
import { SharedView } from './components/SharedView';
import { Toast, useToast } from './components/Toast';

type Route = { name: 'home' } | { name: 'list'; id: string } | { name: 'shared'; code: string };

function parseHash(hash: string): Route {
  const s = hash.replace(/^#\/?/, '');
  if (s.startsWith('list/')) {
    let id = '';
    try {
      id = decodeURIComponent(s.slice(5));
    } catch {
      id = '';
    }
    if (id) return { name: 'list', id };
  }
  if (s.startsWith('s/')) {
    const code = s.slice(2);
    if (code) return { name: 'shared', code };
  }
  return { name: 'home' };
}

function loadInitial(): { lists: RankList[]; images: ImageMap } {
  const lists = loadLists().sort((a, b) => a.createdAt - b.createdAt);
  const used = collectImageIds(lists);
  const all = loadImages();
  const images: ImageMap = {};
  for (const [key, value] of Object.entries(all)) {
    if (used.has(key)) images[key] = value;
  }
  return { lists, images };
}

export default function App() {
  const initial = useRef<{ lists: RankList[]; images: ImageMap } | null>(null);
  if (!initial.current) initial.current = loadInitial();

  const [lists, setLists] = useState<RankList[]>(initial.current.lists);
  const [images, setImages] = useState<ImageMap>(initial.current.images);
  const [meta, setMeta] = useState<Meta>(() => loadMeta());
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [canInstallHint, setCanInstallHint] = useState(false);
  const { toast, notify, dismiss } = useToast();

  const listsRef = useRef(lists);
  listsRef.current = lists;
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const quotaWarned = useRef(false);

  // ---- persistence ---------------------------------------------------------
  useEffect(() => {
    saveLists(lists);
  }, [lists]);

  useEffect(() => {
    const ok = saveImages(images);
    if (!ok && !quotaWarned.current) {
      quotaWarned.current = true;
      notify('Storage is full. Delete some photos or lists to save more.');
    }
    if (ok) quotaWarned.current = false;
  }, [images, notify]);

  // Drop photos that no list uses any more when the app is closed or hidden.
  useEffect(() => {
    const onHide = () => {
      const used = collectImageIds(listsRef.current);
      const kept: ImageMap = {};
      for (const [key, value] of Object.entries(imagesRef.current)) {
        if (used.has(key)) kept[key] = value;
      }
      saveImages(kept);
      saveLists(listsRef.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  // ---- routing -------------------------------------------------------------
  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((hash: string) => {
    if (window.location.hash === hash) setRoute(parseHash(hash));
    else window.location.hash = hash;
  }, []);

  const routeKey = route.name === 'list' ? `list:${route.id}` : route.name === 'shared' ? `s:${route.code}` : 'home';
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeKey]);

  const activeList = route.name === 'list' ? (lists.find((l) => l.id === route.id) ?? null) : null;
  const missing = route.name === 'list' && activeList === null;

  useEffect(() => {
    if (missing) {
      notify('That list is not on this phone.');
      navigate('#/');
    }
  }, [missing, navigate, notify]);

  // Show the Home Screen tip on iPhone and iPad browsers, until it is dismissed.
  useEffect(() => {
    const ua = navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setCanInstallHint(isIos && !standalone);
  }, []);

  // ---- document title --------------------------------------------------------
  useEffect(() => {
    let title = 'Rank It — Sticker Tier List Maker';
    if (route.name === 'list' && activeList) title = `${activeList.title} · Rank It`;
    else if (route.name === 'shared') {
      const payload = decodeShare(route.code);
      title = `${payload ? payload.t : 'Shared list'} · Rank It`;
    }
    document.title = title;
  }, [route, activeList]);

  // ---- list actions ----------------------------------------------------------
  const changeList = (id: string, updater: (list: RankList) => RankList) => {
    setLists((cur) => cur.map((l) => (l.id === id ? { ...updater(l), updatedAt: Date.now() } : l)));
  };

  const addImages = useCallback((added: ImageMap) => {
    setImages((cur) => ({ ...cur, ...added }));
  }, []);

  const createList = (list: RankList) => {
    setLists((cur) => [...cur, list]);
    navigate(`#/list/${list.id}`);
  };

  const handleNew = () => createList(makeList());

  const handleSample = () => {
    createList(makeSampleList());
    notify('Sample list added. Drag stickers from “To be placed” into tiers.');
  };

  const duplicateFromHome = (id: string) => {
    setLists((cur) => {
      const src = cur.find((l) => l.id === id);
      if (!src) return cur;
      return [...cur, cloneList(src)];
    });
    notify('List duplicated');
  };

  const deleteFromHome = (id: string) => {
    setLists((cur) => cur.filter((l) => l.id !== id));
    notify('List deleted');
  };

  const duplicateFromEditor = () => {
    if (!activeList) return;
    const copy = cloneList(activeList);
    setLists((cur) => [...cur, copy]);
    navigate(`#/list/${copy.id}`);
    notify(`Copied to “${copy.title}”`);
  };

  const deleteFromEditor = () => {
    if (!activeList) return;
    const id = activeList.id;
    setLists((cur) => cur.filter((l) => l.id !== id));
    navigate('#/');
    notify('List deleted');
  };

  const dismissInstallHint = () => {
    const next = { ...meta, installHintDismissed: true };
    setMeta(next);
    saveMeta(next);
  };

  const saveSharedCopy = (payload: SharePayload) => {
    const fresh = sanitizeList(payloadToList(payload));
    const copy: RankList = listsRef.current.some((l) => l.id === fresh.id) ? { ...fresh, id: uid() } : fresh;
    setLists((cur) => [...cur, copy]);
    navigate(`#/list/${copy.id}`);
    notify('Saved a copy to your lists. Photos were not in the link.');
  };

  // ---- render ----------------------------------------------------------------
  let view;
  if (route.name === 'shared') {
    view = <SharedView code={route.code} onSaveCopy={saveSharedCopy} onMakeOwn={handleNew} />;
  } else if (activeList) {
    view = (
      <Editor
        key={activeList.id}
        list={activeList}
        images={images}
        notify={notify}
        onChange={(updater) => changeList(activeList.id, updater)}
        onAddImages={addImages}
        onNavigate={navigate}
        onDuplicate={duplicateFromEditor}
        onDelete={deleteFromEditor}
      />
    );
  } else {
    view = (
      <Home
        lists={lists}
        images={images}
        onNew={handleNew}
        onSample={handleSample}
        onOpen={(id) => navigate(`#/list/${id}`)}
        onDuplicate={duplicateFromHome}
        onDelete={deleteFromHome}
        showInstallHint={canInstallHint && !meta.installHintDismissed}
        onDismissInstallHint={dismissInstallHint}
      />
    );
  }

  return (
    <div className="app">
      {view}
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
