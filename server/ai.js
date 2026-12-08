// Provider-independent AI layer. Any OpenAI-compatible chat-completions endpoint works:
// OpenAI, Groq, OpenRouter, Together, LM Studio, Ollama (/v1), Azure-style gateways, etc.
// Without credentials the server uses a deterministic local planner so the studio still works.

const ENV = () => ({
  baseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  apiKey: process.env.AI_API_KEY || '',
  model: process.env.AI_MODEL || 'gpt-4o-mini',
  provider: process.env.AI_PROVIDER || (process.env.AI_API_KEY ? 'openai-compatible' : 'local'),
});

export function aiStatus() {
  const cfg = ENV();
  return {
    configured: Boolean(cfg.apiKey) || cfg.provider === 'ollama',
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.baseUrl.replace(/\/\/.*@/, '//'),
  };
}

const THEMES = {
  gold: { color: '#f7c96b', emissive: '#4a2d00', metalness: 1, roughness: 0.18, material: 'gold', accent: '#f5a524', secondary: '#22d3ee' },
  chrome: { color: '#d9ecff', emissive: '#0a1a24', metalness: 1, roughness: 0.04, material: 'chrome', accent: '#9cecff', secondary: '#5aa9ff' },
  neon: { color: '#051015', emissive: '#22d3ee', metalness: 0.2, roughness: 0.35, material: 'neon', accent: '#22d3ee', secondary: '#ff3ec8' },
  holographic: { color: '#8cf9ff', emissive: '#ff5ce1', metalness: 0.75, roughness: 0.12, material: 'holographic', accent: '#7cf7ff', secondary: '#ff5ce1' },
  glass: { color: '#bfefff', emissive: '#0e3340', metalness: 0.1, roughness: 0.05, material: 'glass', accent: '#9cecff', secondary: '#ffffff' },
  stone: { color: '#8f8c87', emissive: '#000000', metalness: 0.05, roughness: 0.92, material: 'stone', accent: '#d8cbb8', secondary: '#8a7a63' },
  fire: { color: '#1b0704', emissive: '#ff6a00', metalness: 0.6, roughness: 0.3, material: 'fire', accent: '#ff7a1a', secondary: '#f5a524' },
  plastic: { color: '#ff4f9a', emissive: '#3a0018', metalness: 0.15, roughness: 0.32, material: 'standard', accent: '#ff4f9a', secondary: '#22d3ee' },
  wedding: { color: '#f6e3c7', emissive: '#b98a58', metalness: 0.4, roughness: 0.3, material: 'gold', accent: '#f3d9b1', secondary: '#b98a58' },
  corporate: { color: '#dceeff', emissive: '#0e3355', metalness: 0.85, roughness: 0.14, material: 'chrome', accent: '#5aa9ff', secondary: '#d7e9ff' },
  gaming: { color: '#1b0709', emissive: '#ff3b3b', metalness: 0.95, roughness: 0.22, material: 'standard', accent: '#ff3b3b', secondary: '#22d3ee' },
  minimal: { color: '#f4f8fb', emissive: '#000000', metalness: 0.3, roughness: 0.3, material: 'standard', accent: '#d9e6ef', secondary: '#7f96a4' },
  birthday: { color: '#ff5ce1', emissive: '#ff5ce1', metalness: 0.4, roughness: 0.3, material: 'neon', accent: '#ff5ce1', secondary: '#f5a524' },
};

function detectTheme(prompt) {
  const p = prompt.toLowerCase();
  if (/gold|premium|luxury|award/.test(p)) return 'gold';
  if (/chrome|silver|metal|mirror/.test(p)) return 'chrome';
  if (/holo|sci[- ]?fi|cyber/.test(p)) return 'holographic';
  if (/glass|crystal|transparent/.test(p)) return 'glass';
  if (/stone|rock|concrete/.test(p)) return 'stone';
  if (/fire|burn|lava|ember/.test(p)) return 'fire';
  if (/wedding|bride|marriage|romantic/.test(p)) return 'wedding';
  if (/corporate|business|finance|tech company/.test(p)) return 'corporate';
  if (/game|gaming|esport|fps/.test(p)) return 'gaming';
  if (/birthday|party|celebrat/.test(p)) return 'birthday';
  if (/neon|glow|electric|club/.test(p)) return 'neon';
  if (/minimal|clean|white|editorial/.test(p)) return 'minimal';
  if (/plastic|playful|pop/.test(p)) return 'plastic';
  return 'gold';
}

function extractTitle(prompt, fallback = 'VIDNIMATOR') {
  const quoted = prompt.match(/["“']([^"”']{2,32})["”']/);
  if (quoted) return quoted[1].toUpperCase();
  const titled = prompt.match(/\b(?:title|text|word|name|logo)\s+(?:that\s+says\s+|saying\s+|reads\s+)?([A-Z][A-Za-z0-9 &.-]{1,24})/);
  if (titled) return titled[1].trim().toUpperCase();
  const caps = prompt.match(/\b([A-Z][A-Z0-9]{2,14})\b/);
  if (caps && !['DJ', 'VFX', 'AI', '3D', '2D', 'MP4'].includes(caps[1])) return caps[1];
  return fallback;
}

export function localScenePlan(prompt) {
  const p = String(prompt || '').toLowerCase();
  const themeName = detectTheme(p);
  const theme = THEMES[themeName];
  const reactive = /bass|audio|music|beat|speaker|react|visuali[sz]er|pump/.test(p);
  const cameraMove = /fly|sweep|pan/.test(p) ? 'flyby' : /orbit|spin around/.test(p) ? 'orbit' : /pull|zoom out/.test(p) ? 'pullout' : /shake|handheld/.test(p) ? 'shake' : 'pushin';
  const extras = [];
  if (/halo|ring|chrome background|rotating|orbit/.test(p)) extras.push('halo');
  if (/particle|spark|dust|ember|snow|confetti/.test(p)) extras.push('particles');
  if (/floor|reflection|reflective/.test(p)) extras.push('floor');
  if (/speaker|pump/.test(p)) extras.push('speakers');
  if (/visuali[sz]er|spectrum|bars/.test(p)) extras.push('bars');
  if (/logo/.test(p)) extras.push('logo');
  const cinematic = /cinematic|dramatic|film|moody|reveal/.test(p);
  const title = extractTitle(prompt, /dj/.test(p) ? 'DJ NOVA' : 'VIDNIMATOR');
  return {
    kind: 'scene',
    source: 'local',
    name: title.length > 2 ? `${title} — AI Scene` : 'AI Scene',
    title,
    subtitle: /dj/.test(p) ? 'LIVE FROM THE GRID / 2026' : 'MOTION DESIGNED BY VIDNIMATOR',
    theme: themeName,
    themeValues: theme,
    accent: theme.accent,
    secondary: theme.secondary,
    background: /transparent|overlay|lower third/.test(p) ? 'transparent' : /city|urban|street/.test(p) ? 'city' : /wedding|floral/.test(p) ? 'floral' : /grid|wireframe/.test(p) ? 'grid' : 'gradient',
    cameraMove,
    extras,
    reactive,
    cinematic,
    duration: /short|quick|intro/.test(p) ? 6 : 10,
    suggestions: [
      'Dial the camera keys in the timeline to taste — the fly-by is fully editable.',
      reactive ? 'Open the Audio panel and replace the demo track with your own mix.' : 'Add a track in the Audio panel to drive the glow and scale.',
      'Publish the result from the toolbar to submit it for homepage review.',
    ],
  };
}

const SCENE_SYSTEM = `You are the scene planner for Vidnimator, a 3D motion-graphics studio.
Return ONE JSON object and nothing else. Schema:
{
  "kind":"scene",
  "name":"short project name",
  "title":"MAIN TITLE (<= 18 chars)",
  "subtitle":"small caption",
  "theme":"gold|chrome|neon|holographic|glass|stone|fire|wedding|corporate|gaming|minimal|plastic|birthday",
  "accent":"#hex", "secondary":"#hex",
  "background":"gradient|transparent|city|floral|grid",
  "cameraMove":"flyby|orbit|pullout|pushin|shake",
  "extras":["halo","particles","floor","speakers","bars","logo"],
  "reactive":true,
  "cinematic":true,
  "duration":8,
  "suggestions":["3 short actionable tips"]
}
Keep titles uppercase and safe. Do not include code, markdown or commentary.`;

const COMMAND_SYSTEM = `You are the live editing agent inside Vidnimator. Convert a user's editing command into JSON.
Return ONE JSON object:
{"message":"one short sentence","intents":[ ... ]}
Allowed intents:
{"type":"set","target":"selected|allText|camera|project|light","path":"appearance.metalness","value":1}
{"type":"keyframe","target":"selected|camera|project","path":"transform.rotation.y","from":0,"to":6.283,"start":0,"duration":6,"ease":"easeInOut"}
{"type":"audioMap","target":"selected|camera","band":"subBass|bass|lowMid|mid|highMid|treble|volume","prop":"appearance.glow","mode":"add|set|multiply","min":0,"max":1.2,"sensitivity":1.2,"threshold":0.2}
{"type":"addObject","object":"halo|particles|bars|speakers|floor|light","theme":"accent"}
{"type":"effect","name":"bloom|chromatic|vignette|grain|distortion|lensFlare|cinematicGrade","enabled":true,"value":0.8}
{"type":"cameraMove","move":"flyby|orbit|pullout|pushin|shake","duration":4}
{"type":"preset","name":"cinematicReveal|typewriter|float|bassReactive|goldMaterial|chromeMaterial|neonMaterial"}
Paths are relative to the target object. Use numbers only for values. No markdown.`;

async function callAI(system, user, timeoutMs = 45000) {
  const cfg = ENV();
  if (!cfg.apiKey && cfg.provider !== 'ollama') throw new Error('AI provider is not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`AI provider returned ${res.status}: ${detail.slice(0, 220)}`);
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content;
    if (!text) throw new Error('AI provider returned an empty response');
    return extractJson(text);
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(text) {
  const trimmed = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(trimmed); } catch { /* continue */ }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error('AI response was not valid JSON');
}

function sanitizePlan(plan, prompt) {
  const themeName = THEMES[plan.theme] ? plan.theme : detectTheme(prompt);
  const theme = THEMES[themeName];
  return {
    kind: 'scene',
    source: 'ai',
    name: String(plan.name || 'AI Scene').slice(0, 80),
    title: String(plan.title || extractTitle(prompt)).slice(0, 22).toUpperCase(),
    subtitle: String(plan.subtitle || 'MOTION DESIGNED BY VIDNIMATOR').slice(0, 64).toUpperCase(),
    theme: themeName,
    themeValues: theme,
    accent: /^#[0-9a-f]{6}$/i.test(plan.accent || '') ? plan.accent : theme.accent,
    secondary: /^#[0-9a-f]{6}$/i.test(plan.secondary || '') ? plan.secondary : theme.secondary,
    background: ['gradient', 'transparent', 'city', 'floral', 'grid'].includes(plan.background) ? plan.background : 'gradient',
    cameraMove: ['flyby', 'orbit', 'pullout', 'pushin', 'shake'].includes(plan.cameraMove) ? plan.cameraMove : 'pushin',
    extras: Array.isArray(plan.extras) ? plan.extras.filter((x) => ['halo', 'particles', 'floor', 'speakers', 'bars', 'logo'].includes(x)) : [],
    reactive: Boolean(plan.reactive),
    cinematic: Boolean(plan.cinematic),
    duration: Math.min(30, Math.max(4, Number(plan.duration) || 10)),
    suggestions: Array.isArray(plan.suggestions) ? plan.suggestions.slice(0, 4).map((s) => String(s).slice(0, 180)) : [],
  };
}

function sanitizeIntents(result) {
  const allowed = new Set(['set', 'keyframe', 'audioMap', 'addObject', 'effect', 'cameraMove', 'preset']);
  const targets = new Set(['selected', 'allText', 'camera', 'project', 'light']);
  const clean = [];
  for (const raw of Array.isArray(result.intents) ? result.intents.slice(0, 24) : []) {
    if (!raw || !allowed.has(raw.type)) continue;
    const intent = { ...raw };
    if ('target' in intent && !targets.has(intent.target)) intent.target = 'selected';
    if ('path' in intent) intent.path = String(intent.path).replace(/\.\./g, '').slice(0, 80);
    for (const key of ['value', 'from', 'to', 'start', 'duration', 'min', 'max', 'sensitivity', 'threshold']) {
      if (key in intent) {
        const num = Number(intent[key]);
        if (!Number.isFinite(num)) delete intent[key]; else intent[key] = num;
      }
    }
    clean.push(intent);
  }
  return clean;
}

export async function generateScene(prompt) {
  const fallback = localScenePlan(prompt);
  if (!aiStatus().configured) return fallback;
  try {
    const result = await callAI(SCENE_SYSTEM, `Prompt: ${String(prompt).slice(0, 1200)}`);
    return sanitizePlan(result, prompt);
  } catch (error) {
    return { ...fallback, source: 'local-fallback', note: `AI provider unavailable (${error.message}). Used the built-in scene planner.` };
  }
}

function localCommand(command, context) {
  const c = String(command || '').toLowerCase();
  const sel = context?.selection;
  const objectName = sel?.name ? `"${sel.name}"` : 'selected object';
  const objectType = sel?.type || '';
  const intents = [];
  const notes = [];

  if (/metallic|metal|chrome/.test(c)) {
    intents.push({ type: 'set', target: 'selected', path: 'appearance.metalness', value: 1 });
    intents.push({ type: 'set', target: 'selected', path: 'appearance.roughness', value: /chrome/.test(c) ? 0.05 : 0.18 });
    notes.push(`Polished metal applied to ${objectName}.`);
  }
  if (/more (extrusion|deep|thick)|extrusion depth|thicker/.test(c) || /increase.*extru/.test(c)) {
    const cur = Number(sel?.text?.extrude ?? 0.2);
    intents.push({ type: 'set', target: 'selected', path: 'text.extrude', value: Math.min(1.6, +(cur + 0.15).toFixed(3)) });
    notes.push('Extrusion depth increased.');
  }
  if (/glow|neon|emissive/.test(c) && !/glow off/.test(c)) {
    intents.push({ type: 'set', target: 'selected', path: 'appearance.glow', value: /more|stronger|brighter/.test(c) ? 2 : 1.2 });
    intents.push({ type: 'set', target: 'selected', path: 'appearance.emissiveIntensity', value: 1.5 });
    notes.push('Glow boosted.');
  }
  if (/360|full rotation|spin|rotate/.test(c)) {
    const slow = /slow/.test(c);
    intents.push({ type: 'keyframe', target: 'selected', path: 'transform.rotation.y', from: 0, to: 6.2832, start: 0, duration: slow ? 10 : 5, ease: 'linear' });
    notes.push('A full 360° Y rotation was keyframed.');
  }
  if (/bass|react to (the )?(music|beat|audio)/.test(c)) {
    intents.push({ type: 'audioMap', target: 'selected', band: 'bass', prop: 'appearance.glow', mode: 'add', min: 0, max: 1.6, sensitivity: 1.4, threshold: 0.2 });
    if (objectType === 'text3d' || objectType === 'text2d') {
      intents.push({ type: 'audioMap', target: 'selected', band: 'bass', prop: 'transform.scale.y', mode: 'add', min: 0, max: 0.09, sensitivity: 1.2, threshold: 0.22 });
    }
    notes.push('Bass reactivity connected to glow and scale. Add a track in the Audio panel.');
  }
  if (/cinematic reveal|reveal/.test(c)) {
    intents.push({ type: 'preset', name: 'cinematicReveal' });
    intents.push({ type: 'effect', name: 'cinematicGrade', enabled: true, value: 0.6 });
    notes.push('Cinematic reveal preset applied.');
  }
  if (/final (two|2) seconds|move closer|push in|dolly/.test(c)) {
    const dur = context?.project?.duration || 8;
    intents.push({ type: 'keyframe', target: 'camera', path: 'camera.position.z', from: context?.camera?.position?.[2] ?? 9, to: Math.max(3.2, (context?.camera?.position?.[2] ?? 9) * 0.68), start: Math.max(0, dur - 2), duration: Math.min(2, dur), ease: 'easeInOut' });
    notes.push('Camera pushes closer over the final two seconds.');
  }
  if (/lighting|cinematic|moody/.test(c) || /more (light|bright)/.test(c)) {
    intents.push({ type: 'effect', name: 'cinematicGrade', enabled: true, value: 0.5 });
    notes.push('Cinematic grade enabled.');
  }
  if (/particle|spark|dust|ember/.test(c)) {
    intents.push({ type: 'addObject', object: 'particles', theme: 'accent' });
    notes.push('Particle system added to the scene.');
  }
  if (/typewriter/.test(c)) {
    intents.push({ type: 'preset', name: 'typewriter' });
    notes.push('Typewriter animation applied to the selected text.');
  }
  if (/float|floating/.test(c)) {
    intents.push({ type: 'preset', name: 'float' });
    notes.push('Floating idle animation applied.');
  }
  if (!intents.length) {
    intents.push({ type: 'preset', name: 'cinematicReveal' });
    notes.push('No direct mapping found — applied a safe cinematic reveal to the selection. Try naming a property, material or band.');
  }
  return {
    kind: 'command',
    source: 'local',
    message: notes.join(' '),
    intents,
    suggestions: ['Enable Auto Key before scrubbing and changing values.', 'Use the timeline curve editor for fine interpolation control.'],
  };
}

const ELEMENT_PRESET_IDS = [
  'speakers', 'disco-ball', 'dj-deck', 'fire', 'tree', 'ball', 'asteroid', 'rocket',
  'crown', 'camera-prop', 'guitar', 'car', 'fish', 'shark', 'bird',
  'lower-banner', 'speech-bubble', 'sun', 'cloud', 'heart', 'star',
];

const ELEMENT_KEYWORDS = {
  fish: ['fish', 'goldfish', 'koi', 'salmon', 'aquarium', 'angelfish'],
  shark: ['shark', 'jaws', 'predator'],
  bird: ['bird', 'eagle', 'owl', 'pigeon', 'seagull'],
  asteroid: ['asteroid', 'meteor', 'comet'],
  'disco-ball': ['disco', 'mirror ball'],
  speakers: ['speaker', 'subwoofer', 'sound system'],
  'dj-deck': ['dj deck', 'turntable', 'vinyl', 'mixer'],
  fire: ['fire', 'flame', 'inferno', 'bonfire'],
  tree: ['tree', 'forest', 'plant'],
  rocket: ['rocket', 'spaceship', 'launch'],
  crown: ['crown', 'royal', 'king', 'queen'],
  'camera-prop': ['camera', 'film camera', 'camcorder'],
  guitar: ['guitar'],
  car: ['car', 'vehicle', 'sports car'],
  sun: ['sun', 'sunny'],
  cloud: ['cloud', 'sky'],
  heart: ['heart', 'love'],
  star: ['star'],
  ball: ['ball', 'beach ball'],
};

function singularWord(w) {
  if (w.length > 3 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

export function localElementPlan(prompt) {
  const text = String(prompt || '').toLowerCase();
  const tokens = new Set(text.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(singularWord));
  let presetId = null;
  let bestScore = 0;
  for (const [id, keywords] of Object.entries(ELEMENT_KEYWORDS)) {
    let score = 0;
    for (const kw of keywords) {
      if (kw.includes(' ') && text.includes(kw)) score += 24;
      else if (tokens.has(singularWord(kw))) score += 10 + kw.length;
    }
    if (score > bestScore) { bestScore = score; presetId = id; }
  }
  const accent = /neon|cyber/.test(text) ? '#22d3ee'
    : /fire|lava|dragon/.test(text) ? '#ff6a00'
      : /gold|royal/.test(text) ? '#f5a524'
        : /ice|frost|water|ocean/.test(text) ? '#38bdf8'
          : /toxic|acid|slime/.test(text) ? '#84cc16'
            : /sunset/.test(text) ? '#fb923c'
              : /pink|rose/.test(text) ? '#ff5ce1'
                : '#22d3ee';
  return {
    kind: 'element',
    source: 'local',
    presetId,
    name: String(prompt || 'AI Element').trim().slice(0, 48),
    accent,
    tail: /trail|comet/.test(text) ? 'asteroid' : /smoke/.test(text) ? 'smoke' : /magic|sparkle|fairy/.test(text) ? 'magic' : /fire/.test(text) ? 'asteroid' : null,
    glare: /glow|neon|bright|shine|shiny|magic/.test(text),
    shake: /shake|angry|rumble|earthquake/.test(text),
    shiny: /shiny|chrome|mirror|glossy|metal/.test(text),
    scale: 1,
  };
}

const ELEMENT_SYSTEM = `You are the element planner for Vidnimator, a 3D motion-graphics studio.
The user describes ONE element to insert into a scene (e.g. "a fish", "glowing asteroid with fire trail").
Return ONE JSON object and nothing else:
{"kind":"element","presetId":"<one of the ids below>","name":"short element name","accent":"#hex","tail":"fairy|magic|smoke|asteroid|null","glare":true,"shake":false,"shiny":false,"scale":1}
Preset ids: ${ELEMENT_PRESET_IDS.join(', ')}
Rules: presetId MUST be one of those ids and MUST match what the user asked for (a fish request must be "fish", never speakers). If nothing matches, pick the closest visual cousin (e.g. shark for a big fish). accent is a hex color fitting the prompt. tail is a trail type or null. scale between 0.7 and 1.5. No markdown, no commentary.`;

function sanitizeElementPlan(plan, prompt) {
  const fallback = localElementPlan(prompt);
  const presetId = ELEMENT_PRESET_IDS.includes(plan?.presetId) ? plan.presetId : fallback.presetId;
  return {
    kind: 'element',
    source: 'ai',
    presetId,
    name: String(plan?.name || fallback.name || 'AI Element').slice(0, 48),
    accent: /^#[0-9a-f]{6}$/i.test(plan?.accent || '') ? plan.accent : fallback.accent,
    tail: ['fairy', 'magic', 'smoke', 'asteroid'].includes(plan?.tail) ? plan.tail : fallback.tail,
    glare: Boolean(plan?.glare ?? fallback.glare),
    shake: Boolean(plan?.shake ?? fallback.shake),
    shiny: Boolean(plan?.shiny ?? fallback.shiny),
    scale: Math.min(1.6, Math.max(0.6, Number(plan?.scale) || fallback.scale || 1)),
  };
}

export async function generateElement(prompt) {
  const fallback = localElementPlan(prompt);
  if (!aiStatus().configured) return fallback;
  try {
    const result = await callAI(ELEMENT_SYSTEM, `Prompt: ${String(prompt).slice(0, 800)}`);
    return sanitizeElementPlan(result, prompt);
  } catch (error) {
    return { ...fallback, source: 'local-fallback', note: `AI provider unavailable (${error.message}). Used the built-in element planner.` };
  }
}

export async function runCommand(command, context = {}) {
  const fallback = localCommand(command, context);
  if (!aiStatus().configured) return fallback;
  try {
    const user = JSON.stringify({
      command: String(command).slice(0, 800),
      selection: context.selection || null,
      project: context.project || null,
    });
    const result = await callAI(COMMAND_SYSTEM, user);
    return {
      kind: 'command',
      source: 'ai',
      message: String(result.message || 'Applied your changes.').slice(0, 300),
      intents: sanitizeIntents(result),
      suggestions: Array.isArray(result.suggestions) ? result.suggestions.slice(0, 3) : [],
    };
  } catch (error) {
    return { ...fallback, source: 'local-fallback', note: `AI provider unavailable (${error.message}). Used the built-in command parser.` };
  }
}
