import React, { useMemo, useRef, useState } from 'react';
import {
  Aperture, AudioLines, Bot, Boxes, Camera, Car, CaseSensitive, ChevronRight, Circle, CircleDot, Clapperboard,
  Cloud, Crown, Disc3, Download, Film, Flame, FolderOpen, Heart, Image as ImageIcon, Layers3, Lightbulb,
  MessageSquare, Music, Orbit, Package, Palette, PanelBottom, Plus, Rocket, Search, Shapes, Sparkles, Star, Sun,
  TreePine, Type, Upload, Volume2, Wand2, Wallpaper, X, Trash2, FileUp, Link2,
} from 'lucide-react';
import { useStore } from '../store.js';
import {
  ASSET_TABS, MATERIALS, SHAPES, PARTICLE_PRESETS, EFFECTS, GRADIENT_PRESETS,
  BACKGROUND_IMAGES, BUILTIN_MEDIA, BUILTIN_AUDIO, ANIMATION_PRESETS, CAMERA_PRESETS,
  createTextObject, STOCK_PRESETS, buildAiElement, buildAiElementFromSpec,
} from '../lib/model.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Section, Spinner } from './ui.jsx';

const TAB_ICON = {
  stock: Package, text: Type, shapes: Shapes, objects: Boxes, images: ImageIcon,
  videos: Film, audio: AudioLines, backgrounds: Wallpaper, materials: Palette, effects: Aperture,
  particles: Sparkles, presets: Wand2,
};

const STOCK_ICONS = {
  speaker: Volume2, sparkles: Sparkles, disc: Disc3, flame: Flame, tree: TreePine, ball: Circle,
  asteroid: Orbit, rocket: Rocket, crown: Crown, camera: Camera, guitar: Music, car: Car,
  banner: PanelBottom, bubble: MessageSquare, sun: Sun, cloud: Cloud, heart: Heart, star: Star,
};

const TEXT_PRESETS = [
  { id: 'block', label: 'Bold Block', content: 'BOLD TITLE', kind: 'text3d', props: { text: { size: 1.05, extrude: 0.3, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.02 }, appearance: { color: '#f7c96b', metalness: 1, roughness: 0.18, glow: 0.4 }, material: { preset: 'gold' } } },
  { id: 'outline', label: 'Outline Display', content: 'OUTLINE', kind: 'text3d', props: { text: { size: 1.1, extrude: 0.1, outline: 0.06, outlineColor: '#22d3ee', letterSpacing: 0.12 }, appearance: { color: '#0b1116', metalness: 0.3, roughness: 0.4, glow: 1.1, emissive: '#22d3ee', emissiveIntensity: 1.2 } } },
  { id: 'chrome', label: 'Chrome Slab', content: 'CHROME', kind: 'text3d', props: { text: { size: 0.98, extrude: 0.42, bevel: 0.06, bevelSize: 0.03, letterSpacing: 0.05 }, appearance: { color: '#d9ecff', metalness: 1, roughness: 0.04, glow: 0.25 }, material: { preset: 'chrome' } } },
  { id: 'neon', label: 'Neon Script', content: 'NEON', kind: 'text3d', props: { text: { size: 1.02, extrude: 0.16, bevel: 0.02 }, appearance: { color: '#051015', emissive: '#ff5ce1', emissiveIntensity: 2.8, glow: 1.8, metalness: 0.2, roughness: 0.4 }, material: { preset: 'neon' } } },
  { id: 'caption', label: '2D Caption', content: 'A new way to move', kind: 'text2d', props: { text: { size: 0.28, weight: 600, letterSpacing: 0.02 }, appearance: { color: '#eaf7ff', unlit: true, glow: 0.15 } } },
  { id: 'lower3d', label: 'Lower Third', content: 'ALEX RIVERA', kind: 'text3d', props: { text: { size: 0.34, extrude: 0.1, bevel: 0.01, align: 'left' }, appearance: { color: '#f5f7fa', metalness: 0.6, roughness: 0.25 }, transform: { position: [-2.1, -0.95, 0.6] } } },
];

export default function AssetLibrary() {
  const assetTab = useStore((s) => s.assetTab);
  const assetSearch = useStore((s) => s.assetSearch);
  const setUI = useStore((s) => s.setUI);
  const addObject = useStore((s) => s.addObject);
  const addObjectData = useStore((s) => s.addObjectData);
  const project = useStore((s) => s.project);
  const assets = useStore((s) => s.assets);
  const selection = useStore((s) => s.selectedIds);
  const selectedId = useStore((s) => s.selectedId);
  const applyMaterialToSelected = useStore((s) => s.applyMaterialToSelected);
  const applyEffect = useStore((s) => s.applyEffect);
  const applyAnimationPreset = useStore((s) => s.applyAnimationPreset);
  const applyCameraPreset = useStore((s) => s.applyCameraPreset);
  const customCameraPresets = useStore((s) => s.customCameraPresets);
  const applyCustomCameraPreset = useStore((s) => s.applyCustomCameraPreset);
  const user = useStore((s) => s.user);
  const advancedMode = useStore((s) => s.advancedMode);
  const advanced = Boolean(user && advancedMode);
  const addObjectsData = useStore((s) => s.addObjectsData);
  const aiElements = useStore((s) => s.aiElements);
  const saveAiElement = useStore((s) => s.saveAiElement);
  const importElementToAssets = useStore((s) => s.importElementToAssets);
  const [aiBusy, setAiBusy] = useState(false);
  const deleteAiElement = useStore((s) => s.deleteAiElement);
  const insertAiElement = useStore((s) => s.insertAiElement);
  const [aiPrompt, setAiPrompt] = useState('');
  const uploadMedia = useStore((s) => s.uploadMedia);
  const insertAssetFromUrl = useStore((s) => s.insertAssetFromUrl);
  const setAudio = useStore((s) => s.setAudio);
  const updateProject = useStore((s) => s.updateProject);
  const setModal = useStore((s) => s.setModal);
  const toast = useStore((s) => s.toast);
  const removeUploadedAsset = useStore((s) => s.removeUploadedAsset);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const q = assetSearch.trim().toLowerCase();
  const hasSelection = selection.length > 0 || selectedId;
  const filtered = (label) => !q || label.toLowerCase().includes(q);
  const addSfx = useStore((s) => s.addSfx);
  const [importUrl, setImportUrl] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const uploadTile = () => fileRef.current?.click();

  const kindForFile = (file) => {
    const ext = String(file?.name || '').split('.').pop()?.toLowerCase() || '';
    const mime = String(file?.type || '').toLowerCase();
    if (['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext) || mime.startsWith('audio/')) return 'audio';
    if (['mp4', 'webm', 'mov', 'm4v'].includes(ext) || mime.startsWith('video/')) return 'video';
    if (['glb', 'gltf', 'bin'].includes(ext)) return 'model';
    if (['ttf', 'otf', 'woff', 'woff2'].includes(ext) || mime.startsWith('font/')) return 'font';
    if (ext === 'json' || mime === 'application/json') return 'font';
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif'].includes(ext) || mime.startsWith('image/')) return 'image';
    return null;
  };

  const insertImported = async (asset, kind) => {
    if (kind === 'audio') {
      let duration = 0;
      try {
        const el = document.createElement('audio');
        el.preload = 'metadata';
        el.src = asset.url;
        duration = await new Promise((resolve) => {
          el.onloadedmetadata = () => resolve(el.duration || 0);
          el.onerror = () => resolve(0);
          setTimeout(() => resolve(el.duration || 0), 2500);
        });
      } catch { /* duration stays 0; analyzer will decode on use */ }
      setAudio({ name: asset.name, src: asset.url, duration });
      toast(`Audio imported: ${asset.name}`, 'success');
    } else if (kind === 'video') {
      addObject('video', { name: asset.name, video: { src: asset.url } });
      toast(`Video added to timeline: ${asset.name}`, 'success');
    } else if (kind === 'model') {
      addObject('model', { name: asset.name, model: { src: asset.url } });
      toast(`3D model added: ${asset.name}`, 'success');
    } else if (kind === 'font') {
      toast('Font file saved to your assets — open Text → Import font to activate it.', 'info');
    } else {
      addObject('image', { name: asset.name, image: { src: asset.url, fit: 'contain' } });
      toast(`Image added: ${asset.name}`, 'success');
    }
  };

  const handleFiles = async (files, forcedKind = '') => {
    const list = [...files].filter(Boolean);
    if (!list.length) return;
    setBusy(true);
    const errors = [];
    let imported = 0;
    try {
      for (const file of list) {
        try {
          const kind = forcedKind === 'audio' && kindForFile(file) === 'audio' ? 'audio'
            : forcedKind === 'video' && kindForFile(file) === 'video' ? 'video'
              : forcedKind || kindForFile(file);
          if (!kind) {
            errors.push(`${file.name}: unsupported type — use images, audio (MP3/WAV/OGG/M4A), video (MP4/WebM/MOV), GLB/GLTF models or TTF/OTF fonts.`);
            continue;
          }
          if (kind === 'font') {
            await useStore.getState().importFont(file);
            imported += 1;
            continue;
          }
          const asset = await uploadMedia(file, kind);
          await insertImported(asset, kind);
          imported += 1;
        } catch (error) {
          errors.push(`${file.name}: ${error.message}`);
        }
      }
      if (imported) toast(`Imported ${imported} file${imported > 1 ? 's' : ''}.`, 'success');
      if (errors.length) toast(errors.join('\n'), 'error');
    } finally {
      setBusy(false);
      setOver(false);
    }
  };

  const insertByUrl = async (event) => {
    event.preventDefault();
    const url = importUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) { toast('Paste a full https:// link to an image, audio, video or GLB file.', 'error'); return; }
    setImportBusy(true);
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(`Link returned ${res.status}. The host may block hotlinking — download the file and drop it here instead.`);
      const name = decodeURIComponent(url.split(/[#?]/)[0].split('/').pop() || 'imported-file');
      const blob = await res.blob();
      const file = new File([blob], name.includes('.') ? name : `${name}.bin`, { type: blob.type || 'application/octet-stream' });
      const kind = kindForFile(file);
      if (!kind) throw new Error('That link does not look like an image, audio, video, GLB model or font file.');
      if (kind === 'font') throw new Error('Fonts from links are not supported — download the font file and drop it in the Text tab.');
      const asset = await uploadMedia(file, kind);
      await insertImported(asset, kind);
      setImportUrl('');
    } catch (error) {
      toast(`Could not import link: ${error.message}`, 'error');
    } finally {
      setImportBusy(false);
    }
  };

  const onDrop = (event) => {
    event.preventDefault();
    handleFiles(event.dataTransfer.files);
  };

  const addText = (preset) => {
    const object = createTextObject(preset.kind, {
      content: preset.content,
      name: preset.label,
      text: preset.props?.text,
      appearance: preset.props?.appearance,
      transform: preset.props?.transform,
      material: preset.props?.material?.preset,
    });
    addObjectData(object);
  };

  const addShape = (shape) => {
    addObject('shape', {
      name: shape.label,
      shape: { kind: shape.kind },
      transform: shape.kind === 'plane' ? { position: [0, -1.2, -1], rotation: [-Math.PI / 2, 0, 0], scale: [20, 20, 1] } : { position: [0, 1.4, 0] },
    });
  };

  const addPrimitive = (shape) => addShape(shape);

  const setBackground = (patch, label) => {
    updateProject((p) => { p.background = { ...p.background, ...patch }; }, { history: true, label: label || 'Change background' });
  };

  const insertStock = (preset) => {
    const objects = preset.build();
    addObjectsData(objects, { label: `Add ${preset.label}` });
    toast(`${preset.label} added to timeline.`, 'success');
  };

  const generateAiElement = async (event) => {
    event?.preventDefault();
    const prompt = aiPrompt.trim();
    if (!user) { setModal('auth', true); return; }
    if (prompt.length < 3) { toast('Describe the element you want, e.g. “glowing asteroid with fire trail”.', 'warn'); return; }
    setAiBusy(true);
    let generated;
    try {
      // Same server AI pipeline as the scene/project generator (OpenAI when
      // configured, built-in element planner otherwise).
      const data = await api.post('/api/ai/element', { prompt });
      const spec = data.result || data.element || null;
      generated = spec ? buildAiElementFromSpec(spec, prompt) : buildAiElement(prompt);
    } catch {
      generated = buildAiElement(prompt);
    } finally {
      setAiBusy(false);
    }
    const saved = saveAiElement({ name: generated.name, prompt, objects: generated.objects });
    importElementToAssets(saved);
    addObjectsData(generated.objects, { label: `AI element: ${generated.name}` });
    setAiPrompt('');
    toast(`${generated.name} generated, added to your timeline and saved to Assets (3D Objects).`, 'success');
  };

  const myAiElements = (aiElements || []).filter((e) => !user || e.userId === user.id || e.username === user.username);

  const instantiateAsset = async (asset) => {
    if (asset.type === 'audio') {
      setAudio({ name: asset.name, src: asset.url, duration: 0 });
      try {
        const el = document.createElement('audio');
        el.preload = 'metadata';
        el.src = asset.url;
        el.onloadedmetadata = () => setAudio({ name: asset.name, src: asset.url, duration: el.duration || 0 });
      } catch { /* analyzer will decode on use */ }
    }
    else if (asset.type === 'video') addObject('video', { name: asset.name, video: { src: asset.url } });
    else if (asset.type === 'model') addObject('model', { name: asset.name, model: { src: asset.url } });
    else addObject('image', { name: asset.name, image: { src: asset.url } });
  };

  const addAudioAsSfx = async (asset) => {
    if (!asset?.url) return;
    try {
      await addSfx({ name: asset.name, src: asset.url, start: useStore.getState().time || 0 });
      toast(`Sound FX added at playhead: ${asset.name}`, 'success');
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  const imageAssets = (assets || []).filter((a) => a.type === 'image' && filtered(a.name));
  const videoAssets = (assets || []).filter((a) => a.type === 'video' && filtered(a.name));
  const audioAssets = (assets || []).filter((a) => a.type === 'audio' && filtered(a.name));
  const modelAssets = (assets || []).filter((a) => a.type === 'model' && filtered(a.name));
  const elementAssets = (assets || []).filter((a) => a.type === 'element' && filtered(a.name));

  // Simple workspace (guests always; signed-in users by default): stock
  // elements, text, images, audio, backgrounds and materials/textures.
  // Project templates live on the PROJECTS page (Templates button, top bar).
  const SIMPLE_TAB_IDS = ['stock', 'text', 'images', 'audio', 'backgrounds', 'materials'];
  const visibleTabs = advanced ? ASSET_TABS : ASSET_TABS.filter((t) => SIMPLE_TAB_IDS.includes(t.id));
  React.useEffect(() => {
    if (!SIMPLE_TAB_IDS.includes(assetTab) && !advanced) setUI({ assetTab: 'stock' });
    if (assetTab === 'templates') setUI({ assetTab: 'stock' });
  }, [advanced, assetTab, setUI]);

  return (
    <div className="assetlib">
      <div className="assetlib-top">
        <div className="searchbox">
          <Search />
          <input
            type="search"
            placeholder={`Search ${ASSET_TABS.find((t) => t.id === assetTab)?.label?.toLowerCase() || 'assets'}…`}
            value={assetSearch}
            onChange={(e) => setUI({ assetSearch: e.target.value })}
          />
          {assetSearch ? <button type="button" className="iconbtn sm" onClick={() => setUI({ assetSearch: '' })}><X /></button> : null}
        </div>
        <div className="tabs asset-tabs" style={{ flexWrap: 'wrap', rowGap: 4, paddingBottom: 4 }}>
          {visibleTabs.map((tab) => {
            const Icon = TAB_ICON[tab.id] || Layers3;
            return (
              <button key={tab.id} type="button" className={`tab-btn ${assetTab === tab.id ? 'active' : ''}`} onClick={() => setUI({ assetTab: tab.id })} title={tab.label}>
                <Icon size={11} />{tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="asset-scroll"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*,video/*,audio/*,.glb,.gltf,.ttf,.otf,.woff,.woff2,.json,.bin"
          onChange={(e) => { handleFiles(e.target.files, ''); e.target.value = ''; }}
        />
        <div className="asset-import-card">
          <button type="button" className="btn primary block" onClick={uploadTile} disabled={busy}>
            {busy ? <Spinner small /> : <FileUp />}Import files to workspace
          </button>
          <div className="tiny dim" style={{ marginTop: 4 }}>
            Images, sounds/music, video, GLB/GLTF 3D models and fonts — or drag &amp; drop anywhere here. Files upload to the server and are added to your timeline + Assets.
          </div>
          <form className="row" style={{ gap: 5, marginTop: 8 }} onSubmit={insertByUrl}>
            <input
              type="url"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="…or paste an https:// file link"
              aria-label="Import file from link"
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="submit" className="btn sm" disabled={importBusy || !importUrl.trim()}>
              {importBusy ? <Spinner small /> : <Link2 />}Import link
            </button>
          </form>
        </div>
        {over ? <div className="dropzone over"><Upload />Drop files to import — images, audio, video, GLB models, fonts</div> : null}
        {busy ? <div className="row" style={{ padding: 6, gap: 8 }}><Spinner small /><span className="tiny dim">Uploading and importing…</span></div> : null}

        {assetTab === 'stock' ? (
          <>
            <div className="asset-section ai-element-card">
              <div className="asset-section-title"><span><Bot size={11} /> AI element generator</span><span className="chip amber">{user ? 'signed in' : 'members'}</span></div>
              {user ? (
                <form className="col" style={{ gap: 6 }} onSubmit={generateAiElement}>
                  <input value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value.slice(0, 120))} placeholder="e.g. glowing asteroid with fire trail" maxLength={120} />
                  <button type="submit" className="btn sm primary block" disabled={aiBusy}>{aiBusy ? <Spinner small /> : <Bot />}{aiBusy ? 'Generating with AI…' : 'Generate & add element'}</button>
                  <div className="tiny dim">Generated elements are inserted into your timeline and auto-imported into your Assets (3D Objects) and saved below.</div>
                </form>
              ) : (
                <div className="col" style={{ gap: 6 }}>
                  <div className="tiny" style={{ color: 'var(--ink-3)' }}>Sign in to generate custom elements (asteroids, rockets, creatures…) with AI and keep them in your library.</div>
                  <button type="button" className="btn sm primary block" onClick={() => setModal('auth', true)}><Bot />Sign in to generate</button>
                </div>
              )}
            </div>

            {[...new Set(STOCK_PRESETS.map((p) => p.category))].map((category) => (
              <div key={category} className="asset-section">
                <div className="asset-section-title"><span>{category}</span><span className="tiny dim">{STOCK_PRESETS.filter((p) => p.category === category && filtered(`${p.label} ${(p.keywords || []).join(' ')}`)).length}</span></div>
                <div className="asset-grid three">
                  {STOCK_PRESETS.filter((p) => p.category === category && filtered(`${p.label} ${(p.keywords || []).join(' ')}`)).map((preset) => {
                    const Icon = STOCK_ICONS[preset.icon] || Package;
                    return (
                      <button key={preset.id} type="button" className="asset-tile" onClick={() => insertStock(preset)} title={`Add ${preset.label} to timeline`}>
                        <Icon /><span>{preset.label}</span><em>stock</em>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {myAiElements.length ? (
              <div className="asset-section">
                <div className="asset-section-title"><span>Your AI elements</span><span className="tiny dim">{myAiElements.length}</span></div>
                <div className="col" style={{ gap: 5 }}>
                  {myAiElements.map((entry) => (
                    <div key={entry.id} className="project-list-item" style={{ marginBottom: 0 }}>
                      <Bot size={13} style={{ color: 'var(--cyan)', flex: 'none' }} />
                      <div className="info"><b>{entry.name}</b><span>“{entry.prompt}”</span></div>
                      <button type="button" className="btn sm primary" onClick={() => { insertAiElement(entry.id); toast(`${entry.name} added.`, 'success'); }}>Add</button>
                      <button type="button" className="iconbtn sm danger" title="Delete saved element" onClick={() => deleteAiElement(entry.id)}><Trash2 /></button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {assetTab === 'text' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>Add text</span></div>
              <div className="asset-grid">
                <button type="button" className="asset-tile" onClick={() => addObject('text3d', { content: 'NEW TITLE', name: '3D Title' })}><Type /><span>3D Text</span><em>extruded</em></button>
                <button type="button" className="asset-tile" onClick={() => addObject('text2d', { content: 'Caption text', name: '2D Text' })}><CaseSensitive /><span>2D Text</span><em>flat</em></button>
                <button type="button" className="asset-tile" onClick={uploadTile}><Upload /><span>Import font</span><em>TTF/JSON</em></button>
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Type presets</span><span className="tiny dim">{TEXT_PRESETS.filter((p) => filtered(p.label)).length}</span></div>
              <div className="asset-grid">
                {TEXT_PRESETS.filter((p) => filtered(`${p.label} ${p.content}`)).map((p) => (
                  <button key={p.id} type="button" className="asset-tile" onClick={() => addText(p)}><Type /><span>{p.label}</span><em>{p.kind === 'text3d' ? '3D' : '2D'}</em></button>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {assetTab === 'shapes' ? (
          <div className="asset-section">
            <div className="asset-section-title"><span>Primitives</span><span className="tiny dim">{SHAPES.filter((s) => filtered(s.label)).length}</span></div>
            <div className="asset-grid three">
              {SHAPES.filter((s) => filtered(s.label)).map((s) => (
                <button key={s.kind} type="button" className="asset-tile" onClick={() => addShape(s)}><Shapes /><span>{s.label}</span></button>
              ))}
            </div>
            <div className="tiny dim" style={{ marginTop: 6 }}>Shapes are real meshes. Assign materials in the inspector.</div>
          </div>
        ) : null}

        {assetTab === 'objects' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>3D primitives</span></div>
              <div className="asset-grid three">
                {SHAPES.filter((s) => filtered(s.label)).map((s) => (
                  <button key={s.kind} type="button" className="asset-tile" onClick={() => addPrimitive(s)}><Boxes /><span>{s.label}</span></button>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Imported models</span><span className="tiny dim">GLB / GLTF</span></div>
              <div className="dropzone" onClick={uploadTile} style={{ cursor: 'pointer', marginBottom: 8 }}>
                <Boxes /><div><b>Import 3D model</b></div><div className="tiny dim">GLB / GLTF from your device — added to the timeline instantly</div>
              </div>
              <div className="asset-grid">
                <button type="button" className="asset-tile" onClick={uploadTile}><Upload /><span>Load model</span><em>.glb</em></button>
                {modelAssets.map((a) => (
                  <button key={a.id} type="button" className="asset-tile" onClick={() => instantiateAsset(a)} title={a.name}>
                    <Boxes /><span className="nowrap" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
                    <em>model</em>
                  </button>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>AI elements</span><span className="tiny dim">auto-imported</span></div>
              {elementAssets.length ? (
                <div className="col" style={{ gap: 5 }}>
                  {elementAssets.map((a) => {
                    const entryId = String(a.url || '').replace('ai-element://', '');
                    return (
                      <div key={a.id} className="project-list-item" style={{ marginBottom: 0 }}>
                        <Bot size={13} style={{ color: 'var(--cyan)', flex: 'none' }} />
                        <div className="info"><b>{a.name}</b><span>{a.prompt || 'AI generated element'}</span></div>
                        <button type="button" className="btn sm primary" onClick={() => { insertAiElement(entryId); toast(`${a.name} added.`, 'success'); }}>Add</button>
                        <button type="button" className="iconbtn sm danger" title="Delete asset" onClick={() => { removeUploadedAsset(a.id); deleteAiElement(entryId); }}><Trash2 /></button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="tiny dim">Elements you generate with AI in the Stock tab appear here automatically as your own assets.</div>
              )}
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Lights</span></div>
              <div className="asset-grid">
                <button type="button" className="asset-tile" onClick={() => addObject('light', { light: { lightType: 'point', intensity: 60, color: '#ffffff' } })}><Lightbulb /><span>Point</span></button>
                <button type="button" className="asset-tile" onClick={() => addObject('light', { light: { lightType: 'spot', intensity: 90, color: '#22d3ee', angle: 0.6 } })}><Lightbulb /><span>Spot</span></button>
                <button type="button" className="asset-tile" onClick={() => addObject('light', { light: { lightType: 'directional', intensity: 3, color: '#ffffff' } })}><Lightbulb /><span>Directional</span></button>
                <button type="button" className="asset-tile" onClick={() => addObject('light', { light: { lightType: 'ambient', intensity: 0.6, color: '#8fd8ff' } })}><Lightbulb /><span>Ambient</span></button>
              </div>
            </div>
          </>
        ) : null}

        {assetTab === 'images' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>Import</span></div>
              <div className="dropzone" onClick={uploadTile} style={{ cursor: 'pointer', marginBottom: 8 }}>
                <Upload /><div><b>Drop images here</b></div><div className="tiny dim">PNG, JPG, JPEG, WEBP, safe SVG · replaces textures with animation intact</div>
              </div>
              <div className="asset-grid three">
                {BUILTIN_MEDIA.filter((m) => filtered(m.name)).map((m) => (
                  <button key={m.id} type="button" className="asset-tile wide" onClick={() => addObject('image', { name: m.name, image: { src: m.src } })}>
                    <img src={m.src} alt="" style={{ width: '100%', height: 52, objectFit: 'cover', borderRadius: 2 }} />
                    <span>{m.name}</span>
                  </button>
                ))}
                {imageAssets.map((a) => (
                  <button key={a.id} type="button" className="asset-tile wide" onClick={() => instantiateAsset(a)}>
                    <img src={a.url} alt="" style={{ width: '100%', height: 52, objectFit: 'cover', borderRadius: 2 }} />
                    <span className="nowrap" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
                    <button type="button" className="iconbtn sm" style={{ position: 'absolute', right: 4, top: 4 }} onClick={(e) => { e.stopPropagation(); removeUploadedAsset(a.id); }}><Trash2 /></button>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {assetTab === 'videos' ? (
          <div className="asset-section">
            <div className="asset-section-title"><span>Video layers</span></div>
            <div className="dropzone" onClick={uploadTile} style={{ cursor: 'pointer', marginBottom: 8 }}>
              <Film /><div><b>Drop video files</b></div><div className="tiny dim">MP4, WEBM, MOV — played muted and synced to the timeline</div>
            </div>
            <div className="asset-grid">
              {videoAssets.map((a) => (
                <button key={a.id} type="button" className="asset-tile" onClick={() => instantiateAsset(a)}><Film /><span className="nowrap">{a.name}</span><em>video</em></button>
              ))}
              {!videoAssets.length ? <Empty title="No videos yet">Drop an MP4 or WEBM to add a video layer.</Empty> : null}
            </div>
          </div>
        ) : null}

        {assetTab === 'audio' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>Audio track</span></div>
              <div className="dropzone" onClick={uploadTile} style={{ cursor: 'pointer', marginBottom: 8 }}>
                <AudioLines /><div><b>Drop audio</b></div><div className="tiny dim">MP3, WAV, OGG, M4A — decoded for real FFT reactivity</div>
              </div>
              <div className="asset-grid">
                {BUILTIN_AUDIO.filter((a) => filtered(a.name)).map((a) => (
                  <button key={a.id} type="button" className="asset-tile" onClick={() => setAudio({ name: a.name, src: a.src, duration: a.duration })}>
                    <AudioLines /><span>{a.name}</span><em>built-in</em>
                  </button>
                ))}
                {audioAssets.map((a) => (
                  <div key={a.id} className="asset-tile" style={{ cursor: 'default' }}>
                    <AudioLines />
                    <span className="nowrap" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
                    <em>uploaded</em>
                    <div className="row" style={{ gap: 4, justifyContent: 'center', marginTop: 5, flexWrap: 'wrap' }}>
                      <button type="button" className="btn sm primary" onClick={() => instantiateAsset(a)}>Use as track</button>
                      <button type="button" className="btn sm" onClick={() => addAudioAsSfx(a)}>Add as SFX</button>
                      <button type="button" className="iconbtn sm danger" title="Remove asset" onClick={() => removeUploadedAsset(a.id)}><Trash2 /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Reactive bands</span></div>
              <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                {['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'treble', 'volume'].map((band) => (
                  <button key={band} type="button" className="band-pill" onClick={() => useStore.getState().connectAudioBand(band, 'appearance.glow')}>{band}</button>
                ))}
              </div>
              <div className="tiny dim" style={{ marginTop: 5 }}>Click a band to connect it to glow on the selected layer, then fine-tune in Inspector → Audio.</div>
              <button type="button" className="btn sm block" style={{ marginTop: 8 }} onClick={() => setModal('audio', true)}><AudioLines />Open audio panel</button>
            </div>
          </>
        ) : null}

        {assetTab === 'backgrounds' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>Gradients</span></div>
              <div className="asset-grid three">
                {GRADIENT_PRESETS.filter((g) => filtered(g.label)).map((g) => (
                  <button key={g.id} type="button" className="asset-tile" onClick={() => setBackground({ type: 'gradient', color: g.color, color2: g.color2, image: null }, `Background: ${g.label}`)}>
                    <span style={{ display: 'block', width: '100%', height: 34, background: `linear-gradient(140deg, ${g.color}, ${g.color2})`, borderRadius: 2, border: '1px solid var(--line)' }} />
                    <span>{g.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Images</span></div>
              <div className="asset-grid three">
                {BACKGROUND_IMAGES.filter((b) => filtered(b.label)).map((b) => (
                  <button key={b.id} type="button" className="asset-tile wide" onClick={() => setBackground({ type: 'image', image: b.src }, `Background: ${b.label}`)}>
                    <img src={b.src} alt="" style={{ width: '100%', height: 48, objectFit: 'cover', borderRadius: 2 }} />
                    <span>{b.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Solid / Transparent</span></div>
              <div className="row" style={{ gap: 6 }}>
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(project.background.color) ? project.background.color : '#05070b'} onChange={(e) => setBackground({ type: 'solid', color: e.target.value, image: null })} style={{ width: 44, height: 30, padding: 2 }} aria-label="Background color" />
                <button type="button" className="btn sm" onClick={() => setBackground({ type: 'gradient', color: project.background.color, color2: project.background.color2 })}>Gradient</button>
                <button type="button" className="btn sm" onClick={() => setBackground({ type: 'transparent' })}>Transparent</button>
              </div>
              <div className="tiny dim" style={{ marginTop: 6 }}>Transparent background exports as alpha only with PNG sequence.</div>
            </div>
          </>
        ) : null}

        {assetTab === 'materials' ? (
          <div className="asset-section">
            <div className="asset-section-title"><span>Material library</span><span className="tiny dim">{hasSelection ? 'applies to selection' : 'select a layer'}</span></div>
            <div className="material-grid">
              {MATERIALS.filter((m) => filtered(`${m.name} ${m.group}`)).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`material-swatch ${project.objects.find((o) => o.id === selectedId)?.material?.preset === m.id ? 'active' : ''}`}
                  style={{ '--swatch': m.swatch }}
                  onClick={() => applyMaterialToSelected(m.id)}
                  title={m.name}
                >
                  <span className="material-name">{m.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {assetTab === 'effects' ? (
          <div className="asset-section">
            <div className="asset-section-title"><span>Post effects</span></div>
            <div style={{ display: 'grid', gap: 5 }}>
              {EFFECTS.filter((e) => filtered(e.label)).map((effect) => {
                const active = project.effects?.[effect.field]?.enabled;
                return (
                  <div key={effect.id} className="row" style={{ gap: 6, border: '1px solid var(--line)', padding: '5px 7px', background: active ? 'rgba(34,211,238,0.06)' : 'transparent' }}>
                    <Aperture size={12} style={{ color: active ? 'var(--cyan)' : 'var(--ink-3)' }} />
                    <span className="small" style={{ flex: 1 }}>{effect.label}</span>
                    <button type="button" className={`switch ${active ? 'on' : ''}`} onClick={() => {
                      if (active) updateProject((p) => { p.effects[effect.field] = { ...p.effects[effect.field], enabled: false }; }, { history: true, label: `Disable ${effect.label}` });
                      else applyEffect(effect.id);
                    }} aria-label={effect.label} />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {assetTab === 'particles' ? (
          <div className="asset-section">
            <div className="asset-section-title"><span>Particle systems</span></div>
            <div className="asset-grid three">
              {PARTICLE_PRESETS.filter((p) => filtered(p.label)).map((p) => (
                <button key={p.id} type="button" className="asset-tile" onClick={() => addObject('particles', { name: `${p.label} Particles`, particles: { ...p } })}>
                  <span style={{ width: 14, height: 14, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, ${p.color2}, ${p.color})`, boxShadow: `0 0 10px ${p.color}` }} />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
            <div className="tiny dim" style={{ marginTop: 6 }}>Particles are GPU-shaded and deterministic against timeline time.</div>
          </div>
        ) : null}

        {assetTab === 'presets' ? (
          <>
            <div className="asset-section">
              <div className="asset-section-title"><span>Animation presets</span><span className="tiny dim">{hasSelection ? 'selected layer' : 'select a layer'}</span></div>
              <div className="asset-grid three">
                {ANIMATION_PRESETS.filter((p) => filtered(p.label)).map((p) => (
                  <button key={p.id} type="button" className="asset-tile" onClick={() => applyAnimationPreset(p.id)} title={p.group}>
                    <Wand2 /><span>{p.label}</span><em>{p.group}</em>
                  </button>
                ))}
              </div>
            </div>
            <div className="asset-section">
              <div className="asset-section-title"><span>Camera moves</span></div>
              <div className="asset-grid three">
                {CAMERA_PRESETS.filter((p) => filtered(p.label)).map((p) => (
                  <button key={p.id} type="button" className="asset-tile" onClick={() => applyCameraPreset(p.id)}><Clapperboard /><span>{p.label}</span></button>
                ))}
                {(customCameraPresets || []).filter((p) => filtered(p.name)).map((p) => (
                  <button key={p.id} type="button" className="asset-tile" onClick={() => applyCustomCameraPreset(p.id)} title="Custom camera move"><Clapperboard /><span>{p.name}</span></button>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
