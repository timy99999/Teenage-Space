import { useCallback, useEffect, useRef, useState } from 'react';

export type Phase = 'focus' | 'short' | 'long';
export const PHASE_MINUTES: Record<Phase, number> = { focus: 25, short: 5, long: 15 };
export const ROUNDS = 4;

const MINUTE_MS = 60_000;
/** Older than this, a timer left running is dropped rather than counted. */
const STALE_MS = 24 * 60 * MINUTE_MS;

interface TimerState {
  phase: Phase;
  /** Pomodoros finished since the last long break. */
  round: number;
  /** Of the running or paused pomodoro. */
  id: string | null;
  taskId: string | null;
  /** Set while running. */
  endsAt: number | null;
  /** Milliseconds left, set while paused. */
  left: number | null;
}

export interface FinishedFocus {
  id: string;
  taskId: string | null;
  minutes: number;
  finishedAt: string;
}

const IDLE: TimerState = { phase: 'focus', round: 0, id: null, taskId: null, endsAt: null, left: null };

function read(key: string): TimerState {
  try {
    return { ...IDLE, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return IDLE;
  }
}

/** The phase after this one, waiting to be started. */
function after(state: TimerState): TimerState {
  const round = state.phase === 'focus' ? state.round + 1 : state.phase === 'long' ? 0 : state.round;
  const phase = state.phase === 'focus' ? (round >= ROUNDS ? 'long' : 'short') : 'focus';
  return { ...IDLE, phase, round, taskId: state.taskId };
}

/** The timer is a moment in localStorage, not a countdown: it survives leaving the page and
 *  is the same in every tab. `onFinish` gets each finished pomodoro; several tabs may report
 *  the same one, under the same id. */
export function usePomodoro(userId: string, onFinish: (focus: FinishedFocus) => void) {
  const key = `ts-pomodoro:${userId}`;
  const [state, setState] = useState<TimerState>(() => read(key));
  const [now, setNow] = useState(() => Date.now());
  const audio = useRef<AudioContext | null>(null);
  const report = useRef(onFinish);
  report.current = onFinish;

  const store = useCallback(
    (next: TimerState) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // storage blocked: the timer lives as long as the page
      }
      setNow(Date.now());
      setState(next);
    },
    [key]
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) setState(read(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.35, 0.7].forEach((delay) => {
      const tone = ctx.createOscillator();
      const volume = ctx.createGain();
      tone.frequency.value = 660;
      volume.gain.setValueAtTime(0.2, ctx.currentTime + delay);
      volume.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.3);
      tone.connect(volume).connect(ctx.destination);
      tone.start(ctx.currentTime + delay);
      tone.stop(ctx.currentTime + delay + 0.3);
    });
  }, []);

  useEffect(() => {
    if (state.endsAt === null) return;
    const { endsAt } = state;
    const finish = () => {
      if (Date.now() - endsAt > STALE_MS) return store(IDLE);
      if (state.phase === 'focus' && state.id) {
        report.current({
          id: state.id,
          taskId: state.taskId,
          minutes: PHASE_MINUTES.focus,
          finishedAt: new Date(endsAt).toISOString()
        });
      }
      beep();
      store(after(state));
    };
    // One long timeout for the end: a hidden tab holds back intervals, but not this.
    const end = setTimeout(finish, Math.max(0, endsAt - Date.now()));
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearTimeout(end);
      clearInterval(tick);
    };
  }, [state, store, beep]);

  const full = PHASE_MINUTES[state.phase] * MINUTE_MS;
  const remaining = state.endsAt !== null ? Math.max(0, state.endsAt - now) : state.left ?? full;

  const start = () => {
    // Sound is allowed only from a click.
    audio.current ??= typeof AudioContext === 'undefined' ? null : new AudioContext();
    audio.current?.resume().catch(() => {});
    store({ ...state, id: state.id ?? crypto.randomUUID(), endsAt: Date.now() + remaining, left: null });
  };

  return {
    phase: state.phase,
    round: state.round,
    taskId: state.taskId,
    running: state.endsAt !== null,
    started: state.endsAt !== null || state.left !== null,
    remaining,
    share: 1 - remaining / full,
    start,
    pause: () => store({ ...state, endsAt: null, left: remaining }),
    /** Back to the start of the phase; an unfinished pomodoro is not counted. */
    reset: () => store({ ...IDLE, phase: state.phase, round: state.round, taskId: state.taskId }),
    skipBreak: () => store(after(state)),
    setTask: (taskId: string | null) => store({ ...state, taskId })
  };
}

export type Pomodoro = ReturnType<typeof usePomodoro>;

export function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
