import type { ExamAttempt, ExamDraft, StudentIdentity } from '../types/exam';

const KEYS = {
  STUDENT: 'azotavippro_student_v1',
  MY_ATTEMPTS: 'azotavippro_my_attempts_v1',
  DRAFT: 'azotavippro_active_draft_v1',
  FONT_SCALE: 'azotavippro_font_scale_v1',
  VIEW_PREF: 'azotavippro_runner_mode_v1',
  THEME: 'azotavippro_theme_v1',
  READ_NOTIFS: 'testlqd_read_notifs_v1',
  SEEN_WELCOME: 'testlqd_seen_welcome_v1',
  DEVICE_ID: 'testlqd_device_id_v1',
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

export function loadReadNotificationIds(): string[] {
  const list = safeRead<unknown>(KEYS.READ_NOTIFS, []);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
}

export function saveReadNotificationIds(ids: string[]): void {
  safeWrite(KEYS.READ_NOTIFS, Array.from(new Set(ids)).slice(-300));
}

export function loadSeenWelcomeVersion(): number {
  try {
    const raw = window.localStorage.getItem(KEYS.SEEN_WELCOME);
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

export function saveSeenWelcomeVersion(version: number): void {
  try {
    window.localStorage.setItem(KEYS.SEEN_WELCOME, String(Math.max(0, Math.floor(version))));
  } catch {
    // ignore
  }
}

const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(KEYS.DEVICE_ID);
    if (existing && DEVICE_ID_REGEX.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
    const next = `dev_${randomPart}`.slice(0, 64);
    window.localStorage.setItem(KEYS.DEVICE_ID, next);
    return next;
  } catch {
    return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectFriendlyDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Thiết bị không xác định';
  const ua = navigator.userAgent || '';

  let browser = 'Trình duyệt';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/CocCoc/i.test(ua)) browser = 'Cốc Cốc';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Zalo/i.test(ua)) browser = 'Zalo';
  else if (/FBAN|FBAV/i.test(ua)) browser = 'Facebook';
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Không rõ HĐH';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} · ${os}`.slice(0, 120);
}
