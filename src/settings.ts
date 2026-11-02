import { maps, type MapId } from './maps.ts';
import { normalizeBindings, type Bindings } from './bindings.ts';

export const resolutions = { native: 'Native', '1920x1080': '1920 × 1080 · 16:9', '1600x900': '1600 × 900 · 16:9',
  '1440x1080': '1440 × 1080 · 4:3', '1280x960': '1280 × 960 · 4:3', '1024x768': '1024 × 768 · 4:3',
  '1280x1024': '1280 × 1024 · 5:4' } as const;
export type Resolution = keyof typeof resolutions;
export type ViewSettings = { fov: number; x: number; y: number; z: number; bobLower: number; bobLat: number; bobVert: number; bobCycle: number };
export type CrosshairSettings = { size: number; gap: number; thickness: number; color: string; alpha: number; dot: boolean; outline: boolean };
export const speedPlacements = { crosshair: 'Crosshair', bottom: 'Bottom', both: 'Both', off: 'Off' } as const;
export const speedSizes = { s: 'Small', m: 'Medium', l: 'Large' } as const;
// speed: where the speed readout appears; offset: px between the crosshair and the readout under it.
export type HudSettings = { speed: keyof typeof speedPlacements; takeoff: boolean; decimals: 0 | 1 | 2; size: keyof typeof speedSizes;
  color: string; offset: number; keys: boolean; pb: boolean; hints: boolean; menuHint: boolean;
  // strafes: A/D and mouse direction above the crosshair; strafeOffset: px between them.
  strafes: boolean; strafeOffset: number };
export type Settings = { mapId: MapId; volume: number; tickRate: 64 | 128; sensitivity: number; mouseYaw: number; mousePitch: number;
  invertY: boolean; autoBhop: boolean; nullBind: boolean; jumpStats: boolean; showPlayers: boolean; joinPublic: boolean; sound: boolean; trail: boolean; viewmodel: boolean; leftHand: boolean; team: 'ct' | 't';
  appearance: 'dark' | 'light'; resolution: Resolution; scaling: 'stretch' | 'fit'; view: ViewSettings; crosshair: CrosshairSettings; hud: HudSettings; bindings: Bindings };
export const viewPresets: Record<string, ViewSettings> = {
  desktop: { fov: 60, x: 1, y: 1, z: -1, bobLower: 21, bobLat: 0.4, bobVert: 0.25, bobCycle: 0.98 },
  couch: { fov: 54, x: 0, y: 0, z: 0, bobLower: 21, bobLat: 0.4, bobVert: 0.25, bobCycle: 0.98 },
  classic: { fov: 68, x: 2.5, y: 0, z: -1.5, bobLower: 21, bobLat: 0.4, bobVert: 0.25, bobCycle: 0.98 },
};
export const viewRanges = { fov: [54, 68, 1], x: [-2, 2.5, 0.1], y: [-2, 2, 0.1], z: [-2, 2, 0.1],
  bobLower: [5, 30, 1], bobLat: [0.1, 2, 0.05], bobVert: [0.1, 2, 0.05], bobCycle: [0.1, 2, 0.01] } as const;
export const defaults: Settings = { mapId: 'kz_baxter', volume: 0.6, tickRate: 64, sensitivity: 2.4,
  mouseYaw: 0.022, mousePitch: 0.022, invertY: false, autoBhop: false, nullBind: false, jumpStats: false, showPlayers: true, joinPublic: true, sound: true, trail: true,
  viewmodel: true, leftHand: false, team: 'ct', appearance: 'dark', resolution: 'native', scaling: 'stretch', view: { ...viewPresets.desktop },
  crosshair: { size: 4, gap: 2, thickness: 1, color: '#eeeeee', alpha: 1, dot: false, outline: true },
  hud: { speed: 'crosshair', takeoff: true, decimals: 2, size: 'm', color: '#ffffff', offset: 72, keys: true, pb: true, hints: true, menuHint: true, strafes: true, strafeOffset: 56 },
  bindings: normalizeBindings(null) };
export function bounded(value: unknown, fallback: number, min: number, max: number) {
  const n = typeof value === 'number' || typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
export function normalizeSettings(value: unknown): Settings {
  const raw = value && typeof value === 'object' ? value as Partial<Settings> : {};
  const settings = structuredClone(defaults);
  if (maps.some(m => m.id === raw.mapId)) settings.mapId = raw.mapId!;
  settings.tickRate = raw.tickRate === 128 ? 128 : 64;
  settings.appearance = raw.appearance === 'light' ? 'light' : 'dark';
  settings.team = raw.team === 't' ? 't' : 'ct';
  if (raw.resolution && Object.hasOwn(resolutions, raw.resolution)) settings.resolution = raw.resolution;
  settings.scaling = raw.scaling === 'fit' ? 'fit' : 'stretch';
  settings.sensitivity = bounded(raw.sensitivity, defaults.sensitivity, 0.01, 20);
  settings.volume = bounded(raw.volume, defaults.volume, 0, 1);
  settings.mouseYaw = bounded(raw.mouseYaw, defaults.mouseYaw, 0.001, 0.1);
  settings.mousePitch = bounded(raw.mousePitch, defaults.mousePitch, 0.001, 0.1);
  for (const name of ['invertY', 'autoBhop', 'nullBind', 'jumpStats', 'showPlayers', 'joinPublic', 'sound', 'trail', 'viewmodel', 'leftHand'] as const)
    if (typeof raw[name] === 'boolean') settings[name] = raw[name];
  for (const name of Object.keys(viewRanges) as (keyof ViewSettings)[]) {
    const [min, max] = viewRanges[name]; settings.view[name] = bounded(raw.view?.[name], defaults.view[name], min, max);
  }
  const c = raw.crosshair;
  settings.crosshair.size = bounded(c?.size, defaults.crosshair.size, 0, 20);
  settings.crosshair.gap = bounded(c?.gap, defaults.crosshair.gap, -5, 20);
  settings.crosshair.thickness = bounded(c?.thickness, defaults.crosshair.thickness, 0.5, 5);
  settings.crosshair.alpha = bounded(c?.alpha, defaults.crosshair.alpha, 0, 1);
  if (typeof c?.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color)) settings.crosshair.color = c.color;
  for (const name of ['dot', 'outline'] as const) if (typeof c?.[name] === 'boolean') settings.crosshair[name] = c[name];
  const h = raw.hud as Partial<HudSettings> | undefined;
  // Before the HUD settings, turning off crosshairSpeed left speed only at the bottom.
  if (h?.speed && Object.hasOwn(speedPlacements, h.speed)) settings.hud.speed = h.speed;
  else if ((raw as { crosshairSpeed?: unknown }).crosshairSpeed === false) settings.hud.speed = 'bottom';
  if (h?.size && Object.hasOwn(speedSizes, h.size)) settings.hud.size = h.size;
  if (h?.decimals === 0 || h?.decimals === 1 || h?.decimals === 2) settings.hud.decimals = h.decimals;
  if (typeof h?.color === 'string' && /^#[0-9a-f]{6}$/i.test(h.color)) settings.hud.color = h.color;
  settings.hud.offset = bounded(h?.offset, defaults.hud.offset, 24, 320);
  settings.hud.strafeOffset = bounded(h?.strafeOffset, defaults.hud.strafeOffset, 24, 320);
  for (const name of ['takeoff', 'keys', 'pb', 'hints', 'menuHint', 'strafes'] as const) if (typeof h?.[name] === 'boolean') settings.hud[name] = h[name];
  settings.bindings = normalizeBindings(raw.bindings);
  return settings;
}
