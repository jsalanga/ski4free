import type { Discipline, QualityTier, RideEvent } from './types';
import type { CourseLine } from './types';
import type { Look } from './riders';

/** Free Ride has no score, Score Run is points and medals, Classic is the endless chase. */
export type Mode = 'free' | 'score' | 'classic';
export interface LastPick { mode?: Mode; mountain?: string; course?: string; discipline?: Discipline; rider?: string; colour?: number }
export type Medal = 'none' | 'bronze' | 'silver' | 'gold';
/** Each resort's own words: Mammoth's five steps, then Big Bear's four. */
export type Rating = 'easiest' | 'slightly-difficult' | 'difficult' | 'very-difficult' | 'extremely-difficult' | 'easier' | 'more-difficult' | 'most-difficult' | 'expert';
export interface CourseInfo { id: string; name: string; tagline: string; rating: Rating; ratingNote?: string; conditions: string; length: number; drop: number; avgDeg: number; maxDeg: number; line: CourseLine['line']; medals: { bronze: number; silver: number; gold: number } }
export interface MountainInfo { id: string; name: string; region: string; summitFt: number; verticalFt: number; attribution: string[]; courses: CourseInfo[] }
export interface TrickPopup { label: string; points: number; kind: 'trick' | 'bonus' | 'bad' }
export interface HudState {
  /** Classic only: a gate or a jump has just sped the rider up. */ boost?: boolean;
  speedKmh: number; score: number; pending: number; multiplier: number; comboTime: number; // comboTime 1..0 remaining
  progress: number; time: number; charge: number; airborne: boolean; airTime: number; offCourse: boolean; elevationM: number; mode: Mode; place: string;
  /** Classic: metres ridden, and the yeti's place on screen (-1..1, +y up) and metres behind. */
  dist: number; yeti: { x: number; y: number; gap: number; seen: boolean } | null;
}
export interface RunResult { courseId: string; discipline: Discipline; score: number; time: number; medal: Medal; best: number; isBest: boolean; topSpeedKmh: number; airTime: number; bestCombo: number; crashes: number; nearMisses: number; bestTrick: string }
export interface ClassicResult { discipline: Discipline; dist: number; best: number; isBest: boolean; time: number; topSpeedKmh: number; escapes: number; code: string; bestTrick: string }
export interface Settings { quality: QualityTier | 'auto'; music: number; sfx: number; muted: boolean; reduceMotion: boolean; units: 'mph' | 'kmh' }
export interface TouchInput { steer: number; tuck: boolean; brake: boolean; jump: boolean; grab: 0 | 1 | 2 | 3; flip: number }

/** What the game gives the UI. */
export interface UIHost {
  mountain: MountainInfo;
  mountains: { id: string; name: string; region: string; summitFt: number; verticalFt: number; courses: number }[];
  /** Swaps to another mountain behind the loading screen. False if it could not be loaded, with the old one still there. */
  openMountain(id: string): Promise<boolean>;
  /** height sample in metres for the relief map, world x/z in metres (map spans -2048..2048) */
  heightAt(x: number, z: number): number;
  bestScore(courseId: string, d: Discipline): { score: number; medal: Medal } | null;
  settings: Settings;
  saveSettings(s: Settings): void;
  /** Move the background camera to show a course on the live 3D mountain. null = title orbit. */
  previewCourse(courseId: string | null): void;
  /** Who rides, in what. `dress` loads the rider if needed and remembers the choice; false if they could not be loaded. */
  look: Look; dress(l: Look): Promise<boolean>;
  /** Shows the chosen rider up close behind the gear screen. */
  stage(on: boolean): void;
  startRun(courseId: string, d: Discipline, mode: Mode): void;
  /** Modes that can be picked, and what was picked last time. */
  modes: Mode[]; last: LastPick;
  /** Classic: a new mountain, or the one behind a shared code. Null when the code makes no sense. */
  startClassic(d: Discipline, code?: string): void; checkCode(code: string): string | null; bestDistance: number;
  /** A mountain code that came with the link, until it is used. */
  invite: string | null;
  /** Photo mode, from the pause menu. */ photo?(): void;
  pause(): void; resume(): void; restart(): void; quitToMenu(): void;
  touch: TouchInput;            // UI writes, game reads every frame
  sound(name: 'hover' | 'select' | 'back' | 'start' | 'medal'): void;
}
export type Screen = 'loading' | 'title' | 'mode' | 'mountain' | 'course' | 'gear' | 'ride' | 'paused' | 'bottom' | 'results';
export interface GameUI {
  show(s: Screen): void; readonly screen: Screen;
  setLoading(f: number, label: string): void;
  updateHud(h: HudState): void;
  popup(p: TrickPopup): void;
  message(text: string, kind?: 'info' | 'warn'): void;
  countdown(n: number | 'GO'): void;
  results(r: RunResult): void;
  classicResults(r: ClassicResult): void;
  setTouchVisible(v: boolean): void;
  /** Switches the touch tuck off. */
  /** Lets the tuck go. `over`: the ride has ended, so buttons and messages go too. */
  standUp(over?: boolean): void;
  /** Back to the mode menu with an explanation. */
  trouble(text: string): void;
  /** Gamepad/keyboard menu navigation */
  nav(dir: 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'pause'): void;
}
export type CreateUI = (root: HTMLElement, host: UIHost) => GameUI;

export interface AudioState { speed: number; mode: 'ground' | 'air' | 'rail' | 'crash'; slip: number; lean: number; brake: number; powder: number; tuck: number; wind: number; discipline: Discipline; paused: boolean }
export interface GameAudio {
  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void;
  update(s: AudioState, dt: number): void;
  event(e: RideEvent): void;
  ui(name: 'hover' | 'select' | 'back' | 'start' | 'medal' | 'count' | 'go' | 'trick' | 'combo'): void;
  /** Adaptive music: 'menu' calm, 'ride' energetic, 'results' warm. intensity 0..1 follows the combo. */
  music(scene: 'menu' | 'ride' | 'results' | 'off', intensity?: number): void;
  /** The yeti: `near` 0..1 sets how loud. */
  yeti(name: 'roar' | 'step' | 'grab' | 'gulp' | 'giveup', near?: number): void;
  setVolumes(music: number, sfx: number, muted: boolean): void;
}
export type CreateAudio = () => GameAudio;
