import type { ExamAttempt, ExamDraft, StudentIdentity } from '../types/exam';

const KEYS = {
  STUDENT: 'azotavippro_student_v1',
  MY_ATTEMPTS: 'azotavippro_my_attempts_v1',
  DRAFT: 'azotavippro_active_draft_v1',
  FONT_SCALE: 'azotavippro_font_scale_v1',
  VIEW_PREF: 'azotavippro_runner_mode_v1',
  THEME: 'azotavippro_theme_v1',
} as const;

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadStudentIdentity(): StudentIdentity | null {
  return safeRead<StudentIdentity | null>(KEYS.STUDENT, null);
}

export function saveStudentIdentity(student: StudentIdentity | null): void {
  if (!student) {
    try {
      window.localStorage.removeItem(KEYS.STUDENT);
    } catch {
      // ignore
    }
    return;
  }
  safeWrite(KEYS.STUDENT, student);
}

export function loadMyAttempts(): ExamAttempt[] {
  return safeRead<ExamAttempt[]>(KEYS.MY_ATTEMPTS, []);
}

export function saveMyAttempts(attempts: ExamAttempt[]): boolean {
  return safeWrite(KEYS.MY_ATTEMPTS, attempts.slice(0, 50));
}

export function loadDraft(): ExamDraft | null {
  return safeRead<ExamDraft | null>(KEYS.DRAFT, null);
}

export function saveDraft(draft: ExamDraft | null): void {
  if (!draft) {
    try {
      window.localStorage.removeItem(KEYS.DRAFT);
    } catch {
      // ignore
    }
    return;
  }
  safeWrite(KEYS.DRAFT, draft);
}

export function loadFontScale(): 'sm' | 'md' | 'lg' {
  const val = safeRead<string>(KEYS.FONT_SCALE, 'md');
  return val === 'sm' || val === 'lg' ? val : 'md';
}

export function saveFontScale(scale: 'sm' | 'md' | 'lg'): void {
  safeWrite(KEYS.FONT_SCALE, scale);
}

export function loadRunnerLayout(): 'all' | 'single' {
  const val = safeRead<string>(KEYS.VIEW_PREF, 'all');
  return val === 'single' ? 'single' : 'all';
}

export function saveRunnerLayout(layout: 'all' | 'single'): void {
  safeWrite(KEYS.VIEW_PREF, layout);
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const val = window.localStorage.getItem(KEYS.THEME);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // ignore
  }
}
