import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { ShieldAlert } from 'lucide-react';
import { AdminDevicesView } from './components/AdminDevicesView';
import { AdminFeedbackView } from './components/AdminFeedbackView';
import { AdminLoginView } from './components/AdminLoginView';
import { AdminNotificationsView } from './components/AdminNotificationsView';
import { AdminResultsView } from './components/AdminResultsView';
import { AdminRolesView } from './components/AdminRolesView';
import { AdminStatsView } from './components/AdminStatsView';
import { BlockedAccessView } from './components/BlockedAccessView';
import { CreatorView } from './components/CreatorView';
import { ExamRunner } from './components/ExamRunner';
import { HistoryView } from './components/HistoryView';
import { LibraryView } from './components/LibraryView';
import { NotificationsInboxModal } from './components/NotificationsInboxModal';
import { ResultView } from './components/ResultView';
import { StudentEntryView } from './components/StudentEntryModal';
import { TopBar } from './components/TopBar';
import { WelcomeModal } from './components/WelcomeModal';
import { createInitialSampleExams } from './data/sampleExams';
import {
  auth,
  getReadableAuthError,
  getReadableFirestoreError,
  googleProvider,
  testConnection,
  type AuthErrorDetail,
} from './firebase';
import type {
  AdminUserRecord,
  AppNotification,
  AppView,
  CollaboratorRecord,
  CtvPermissions,
  DeviceRecord,
  Exam,
  ExamAttempt,
  ExamDraft,
  ExamMode,
  ExamQuestion,
  ExamSession,
  ExamStats,
  FeedbackCategory,
  FeedbackLetter,
  FeedbackStatus,
  NotificationTargetType,
  QuestionAnswerValue,
  RemoteAttempt,
  StudentIdentity,
  UserBanRule,
  UserRole,
  WelcomeSetting,
} from './types/exam';
import { gradeExamAttempt, shuffleArray, shuffleQuestionGroups } from './utils/examParser';
import {
  addAdminRecord,
  addBanRuleByAdmin,
  addCollaboratorRecord,
  checkUserBanRule,
  checkUserRoleAndPermissions,
  createExamSessionRecord,
  createNotification,
  deleteAttemptFromFirestore,
  deleteBanRuleByAdmin,
  deleteDeviceByAdmin,
  deleteExamFromFirestore,
  deleteExamSessionByAdmin,
  deleteFeedbackFromFirestore,
  deleteNotification,
  deleteWelcomeSetting,
  fetchAllAttemptsForAdmin,
  fetchAllExamsForAdmin,
  fetchAllExamSessionsForAdmin,
  fetchAllExamStatsForAdmin,
  fetchAllFeedbacksForAdmin,
  fetchExamsForCtv,
  fetchNotifications,
  fetchOwnDeviceRecord,
  fetchPublicExamStats,
  fetchPublishedExams,
  fetchWelcomeSetting,
  incrementExamViewCount,
  listAdmins,
  listBanRulesForAdmin,
  listCollaborators,
  listDevicesForAdmin,
  removeAdminRecord,
  removeCollaboratorRecord,
  saveWelcomeSetting,
  setExamStatsVisibility,
  submitAttemptToFirestore,
  submitFeedbackLetter,
  syncOwnDeviceRecord,
  toggleExamPublishStatus,
  updateCollaboratorRecord,
  updateDeviceByAdmin,
  updateExamQuestionsByCtv,
  updateExamSessionProgress,
  updateFeedbackByAdmin,
  upsertExamToFirestore,
} from './utils/firestoreService';
import {
  detectFriendlyDeviceName,
  getOrCreateDeviceId,
  loadDraft,
  loadMyAttempts,
  loadReadNotificationIds,
  loadSeenWelcomeVersion,
  loadStudentIdentity,
  loadTheme,
  saveDraft,
  saveMyAttempts,
  saveReadNotificationIds,
  saveSeenWelcomeVersion,
  saveStudentIdentity,
  saveTheme,
} from './utils/storage';

function countAnsweredQuestions(answers: Record<string, QuestionAnswerValue>): number {
  let count = 0;
  for (const a of Object.values(answers)) {
    if (!a) continue;
    if (a.type === 'mcq' && a.value) count += 1;
    else if (a.type === 'multi_mcq' && a.value.length > 0) count += 1;
    else if (a.type === 'true_false' && Object.keys(a.value).length > 0) count += 1;
    else if (a.type === 'short_answer' && a.value.trim().length > 0) count += 1;
  }
  return count;
}

function buildDraft(
  exam: Exam,
  mode: ExamMode,
  subsetQuestions?: ExamQuestion[],
  retryOnlyWrong = false,
  sessionId?: string
): ExamDraft {
  const baseQuestions =
    subsetQuestions && subsetQuestions.length > 0 ? subsetQuestions : exam.questions;
  const ordered =
    exam.settings.shuffleQuestions && !retryOnlyWrong
      ? shuffleQuestionGroups(baseQuestions)
      : baseQuestions;
  const optionOrders: Record<string, string[]> = {};
  for (const q of ordered) {
    if (q.type === 'mcq' || q.type === 'multi_mcq') {
      const labels = q.options.map((o) => o.label);
      optionOrders[q.id] = exam.settings.shuffleOptions ? shuffleArray(labels) : labels;
    }
  }

  return {
    examId: exam.id,
    sessionId,
    mode,
    answers: {},
    flaggedIds: [],
    remainingSeconds: mode === 'practice' ? 0 : exam.settings.durationMinutes * 60,
    startedAt: Date.now(),
    currentIndex: 0,
    questionOrder: ordered.map((q) => q.id),
    optionOrders,
    retryOnlyWrong,
  };
}

function checkIsAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/admin(?:\/|$)/i.test(window.location.pathname);
}

export default function App() {
  // Dual theme (JraiFast warm paper Light / deep navy Dark)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());

  // Route state (/admin vs /)
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => checkIsAdminPath());

  // Auth & RBAC state
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('none');
  const [ctvPermissions, setCtvPermissions] = useState<CtvPermissions | null>(null);
  const isAdmin = userRole === 'admin';
  const isCtv = userRole === 'ctv';
  const isStaff = isAdmin || isCtv;
  const [authLoading, setAuthLoading] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState<AuthErrorDetail | null>(null);
  const [unauthorizedUser, setUnauthorizedUser] = useState<User | null>(null);

  // Student identity (required for non-admin visitors)
  const [student, setStudent] = useState<StudentIdentity | null>(() => loadStudentIdentity());
  const [editingStudentName, setEditingStudentName] = useState(false);

  // Device tracking, name lock & ban status
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [ownDeviceRecord, setOwnDeviceRecord] = useState<DeviceRecord | null>(null);
  const [activeBanRule, setActiveBanRule] = useState<UserBanRule | null>(null);

  // Shared Firestore state
  const [exams, setExams] = useState<Exam[]>([]);
  const [examsLoading, setExamsLoading] = useState(true);
  const [seedingSamples, setSeedingSamples] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Admin-only collections
  const [adminAttempts, setAdminAttempts] = useState<RemoteAttempt[]>([]);
  const [adminAttemptsLoading, setAdminAttemptsLoading] = useState(false);
  const [adminFeedbacks, setAdminFeedbacks] = useState<FeedbackLetter[]>([]);
  const [adminFeedbacksLoading, setAdminFeedbacksLoading] = useState(false);
  const [adminDevices, setAdminDevices] = useState<DeviceRecord[]>([]);
  const [adminBans, setAdminBans] = useState<UserBanRule[]>([]);
  const [adminDevicesLoading, setAdminDevicesLoading] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [collaborators, setCollaborators] = useState<CollaboratorRecord[]>([]);
  const [examStatsMap, setExamStatsMap] = useState<Record<string, ExamStats>>({});
  const [adminSessions, setAdminSessions] = useState<ExamSession[]>([]);
  const [adminStatsLoading, setAdminStatsLoading] = useState(false);

  // Debounced abandoned-session tracking refs
  const sessionTimerRef = useRef<number | null>(null);
  const lastSyncedSessionRef = useRef<{ sessionId: string; answeredCount: number } | null>(null);
  const pendingSessionPayloadRef = useRef<{
    sessionId: string;
    studentName: string;
    studentClass: string;
    answeredCount: number;
    totalQuestions: number;
  } | null>(null);

  // Notifications inbox & first-visit welcome popup
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [welcomeSetting, setWelcomeSetting] = useState<WelcomeSetting | null>(null);
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => loadReadNotificationIds());
  const [inboxOpen, setInboxOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [welcomePreview, setWelcomePreview] = useState<{ title: string; body: string } | null>(null);

  // Student local history & active exam draft (0 Firestore writes during exam!)
  const [myAttempts, setMyAttempts] = useState<ExamAttempt[]>(() => loadMyAttempts());
  const [activeDraft, setActiveDraft] = useState<ExamDraft | null>(() => loadDraft());

  // Navigation
  const [view, setView] = useState<AppView>('library');
  const [createTab, setCreateTab] = useState<'docx' | 'text'>('docx');
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [runningExam, setRunningExam] = useState<Exam | null>(null);
  const [runningDraft, setRunningDraft] = useState<ExamDraft | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<ExamAttempt | null>(null);

  // Sync /admin route with browser Back / Forward buttons
  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(checkIsAdminPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPath = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setIsAdminRoute(/^\/admin(?:\/|$)/i.test(path));
  }, []);

  // Sync theme to document root + meta theme-color
  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#080D18' : '#F6F5F0');
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Startup connection validation & complete redirect sign-in if returning from Google
  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          setAdminLoginError(null);
        }
      })
      .catch((err) => {
        const detail = getReadableAuthError(err);
        if (detail) {
          setAdminLoginError(detail);
        }
      });
  }, []);

  // Auth readiness & RBAC verification
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (user) {
        const access = await checkUserRoleAndPermissions(user);
        setUserRole(access.role);
        setCtvPermissions(access.ctvPermissions);
        if (access.role === 'none') {
          setUnauthorizedUser(user);
        } else {
          setUnauthorizedUser(null);
          setAdminLoginError(null);
        }
      } else {
        setUserRole('none');
        setCtvPermissions(null);
        setUnauthorizedUser(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Load exams based on verified role (TTL cached for ~20+ concurrent students)
  const loadExamsForCurrentRole = useCallback(
    async (forceRefresh = false) => {
      setExamsLoading(true);
      setSyncError(null);
      try {
        let list: Exam[];
        if (userRole === 'admin') {
          list = await fetchAllExamsForAdmin();
        } else if (userRole === 'ctv') {
          list = await fetchExamsForCtv(ctvPermissions?.allowedExamIds || []);
        } else {
          list = await fetchPublishedExams(forceRefresh);
        }
        setExams(list);
      } catch (err) {
        setSyncError(getReadableFirestoreError(err));
      } finally {
        setExamsLoading(false);
      }
    },
    [userRole, ctvPermissions]
  );

  useEffect(() => {
    if (!authReady) return;
    void loadExamsForCurrentRole(false);
  }, [authReady, loadExamsForCurrentRole]);

  // Persist student's own local attempt log
  useEffect(() => {
    saveMyAttempts(myAttempts);
  }, [myAttempts]);

  // Admin data loaders
  const loadAdminAttempts = useCallback(async () => {
    if (!isAdmin) return;
    setAdminAttemptsLoading(true);
    try {
      const data = await fetchAllAttemptsForAdmin();
      setAdminAttempts(data);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    } finally {
      setAdminAttemptsLoading(false);
    }
  }, [isAdmin]);

  const loadAdminFeedbacks = useCallback(async () => {
    if (!isAdmin) return;
    setAdminFeedbacksLoading(true);
    try {
      const data = await fetchAllFeedbacksForAdmin();
      setAdminFeedbacks(data);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    } finally {
      setAdminFeedbacksLoading(false);
    }
  }, [isAdmin]);

  const loadAdminUsers = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await listAdmins();
      setAdminUsers(data);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    }
  }, [isAdmin]);

  const loadCollaborators = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await listCollaborators();
      setCollaborators(data);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    }
  }, [isAdmin]);

  const loadNotificationsAndWelcome = useCallback(async () => {
    setNotificationsLoading(true);
    try {
      const [notifs, welcome] = await Promise.all([
        fetchNotifications().catch(() => [] as AppNotification[]),
        fetchWelcomeSetting(),
      ]);
      setNotifications(notifs);
      setWelcomeSetting(welcome);
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void loadNotificationsAndWelcome();
  }, [authReady, loadNotificationsAndWelcome]);

  const loadAdminDevicesAndBans = useCallback(async () => {
    if (!isAdmin) return;
    setAdminDevicesLoading(true);
    try {
      const [devs, bans] = await Promise.all([
        listDevicesForAdmin(),
        listBanRulesForAdmin(),
      ]);
      setAdminDevices(devs);
      setAdminBans(bans);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    } finally {
      setAdminDevicesLoading(false);
    }
  }, [isAdmin]);

  const loadExamStatsForCurrentRole = useCallback(async () => {
    try {
      const map = isAdmin ? await fetchAllExamStatsForAdmin() : await fetchPublicExamStats();
      setExamStatsMap(map);
    } catch {
      // Non-blocking stats fetch
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!authReady) return;
    void loadExamStatsForCurrentRole();
  }, [authReady, loadExamStatsForCurrentRole]);

  const loadAdminStatsBundle = useCallback(async () => {
    if (!isAdmin) return;
    setAdminStatsLoading(true);
    try {
      const [statsMap, sessions, attemptsList, devicesList] = await Promise.all([
        fetchAllExamStatsForAdmin(),
        fetchAllExamSessionsForAdmin(),
        fetchAllAttemptsForAdmin(),
        listDevicesForAdmin(),
      ]);
      setExamStatsMap(statsMap);
      setAdminSessions(sessions);
      setAdminAttempts(attemptsList);
      setAdminDevices(devicesList);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    } finally {
      setAdminStatsLoading(false);
    }
  }, [isAdmin]);

  const flushPendingSessionProgress = useCallback(() => {
    if (sessionTimerRef.current !== null) {
      window.clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
    const pending = pendingSessionPayloadRef.current;
    if (!pending) return;
    pendingSessionPayloadRef.current = null;
    lastSyncedSessionRef.current = {
      sessionId: pending.sessionId,
      answeredCount: pending.answeredCount,
    };
    void updateExamSessionProgress({
      ...pending,
      status: 'in_progress',
    });
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSessionProgress();
      }
    };
    const onPageHide = () => {
      flushPendingSessionProgress();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushPendingSessionProgress]);

  // Verify this browser's device record (name lock, admin rename, ban status)
  useEffect(() => {
    if (!authReady || isStaff) return;
    let cancelled = false;
    void (async () => {
      const dev = await fetchOwnDeviceRecord(deviceId);
      if (cancelled) return;
      if (dev) {
        setOwnDeviceRecord(dev);
        if (dev.isBanned) return;
        if (dev.nameLocked && dev.studentName.trim()) {
          const lockedIdentity: StudentIdentity = {
            name: dev.studentName.trim(),
            className: dev.studentClass.trim(),
          };
          setStudent(lockedIdentity);
          saveStudentIdentity(lockedIdentity);
          setEditingStudentName(false);
          const banRule = await checkUserBanRule(lockedIdentity.name, lockedIdentity.className);
          if (!cancelled) setActiveBanRule(banRule);
          return;
        }
        // Admin renamed user without hard-locking: apply admin's updated name
        if (
          dev.updatedBy &&
          dev.studentName.trim() &&
          (dev.studentName.trim() !== student?.name || dev.studentClass.trim() !== student?.className)
        ) {
          const syncedIdentity: StudentIdentity = {
            name: dev.studentName.trim(),
            className: dev.studentClass.trim(),
          };
          setStudent(syncedIdentity);
          saveStudentIdentity(syncedIdentity);
        }
      }

      if (student?.name) {
        const banRule = await checkUserBanRule(student.name, student.className);
        if (!cancelled) setActiveBanRule(banRule);
        if (!banRule && !dev) {
          const created = await syncOwnDeviceRecord({
            deviceId,
            deviceName: detectFriendlyDeviceName(),
            studentName: student.name,
            studentClass: student.className,
          });
          if (!cancelled && created) setOwnDeviceRecord(created);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only check on startup / role change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isStaff, deviceId]);

  // Preload unread feedback count once when admin logs in
  useEffect(() => {
    if (isAdmin) {
      void loadAdminFeedbacks();
    } else {
      setAdminAttempts([]);
      setAdminFeedbacks([]);
      setAdminDevices([]);
      setAdminBans([]);
      setAdminUsers([]);
      setCollaborators([]);
      setAdminSessions([]);
    }
  }, [isAdmin, loadAdminFeedbacks]);

  // Show welcome modal once when a non-staff student enters the library
  useEffect(() => {
    if (
      !authReady ||
      isStaff ||
      !student ||
      editingStudentName ||
      view !== 'library' ||
      !welcomeSetting?.enabled ||
      !welcomeSetting.body.trim()
    ) {
      return;
    }
    if (loadSeenWelcomeVersion() < welcomeSetting.version) {
      setWelcomeOpen(true);
    }
  }, [authReady, editingStudentName, isStaff, student, view, welcomeSetting]);

  // Guard admin-only routes strictly (CTV may open 'create' only when editing an allowed exam)
  const hasAnyCtvEditPerm = Boolean(
    ctvPermissions &&
      (ctvPermissions.canSelectAnswer ||
        ctvPermissions.canEditQuestion ||
        ctvPermissions.canEditAnswer)
  );
  const canCtvOpenEditor = Boolean(
    isCtv &&
      hasAnyCtvEditPerm &&
      editingExam &&
      ctvPermissions?.allowedExamIds.includes(editingExam.id)
  );

  useEffect(() => {
    if (!authReady) return;
    const strictAdminViews: AppView[] = [
      'admin_results',
      'admin_stats',
      'admin_feedback',
      'admin_notifications',
      'admin_devices',
      'admin_roles',
    ];
    if (!isAdmin && strictAdminViews.includes(view)) {
      setView('library');
      return;
    }
    if (view === 'create' && !isAdmin && !canCtvOpenEditor) {
      setView('library');
    }
  }, [authReady, isAdmin, canCtvOpenEditor, view]);

  const handleAdminSignIn = useCallback(async () => {
    setAdminLoginError(null);
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const access = await checkUserRoleAndPermissions(cred.user);
      if (access.role === 'none') {
        setUserRole('none');
        setCtvPermissions(null);
        setUnauthorizedUser(cred.user);
        setAdminLoginError({
          code: 'auth/not-admin',
          message: 'Tài khoản Google này chưa được cấp quyền Quản trị hoặc CTV.',
        });
      } else {
        setUserRole(access.role);
        setCtvPermissions(access.ctvPermissions);
        setUnauthorizedUser(null);
        setEditingStudentName(false);
        navigateToPath('/admin');
        setView('library');
      }
    } catch (err) {
      const detail = getReadableAuthError(err);
      if (detail) {
        setAdminLoginError(detail);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [navigateToPath]);

  const handleAdminSignInRedirect = useCallback(async () => {
    setAdminLoginError(null);
    setAuthLoading(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const detail = getReadableAuthError(err);
      if (detail) {
        setAdminLoginError(detail);
      }
      setAuthLoading(false);
    }
  }, []);

  const handleAdminSignOut = useCallback(async () => {
    await signOut(auth);
    setUserRole('none');
    setCtvPermissions(null);
    setUnauthorizedUser(null);
    setEditingExam(null);
    setView('library');
    navigateToPath('/');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [navigateToPath]);

  const handleEnterAsStudent = useCallback(
    async (identity: StudentIdentity) => {
      if (ownDeviceRecord?.nameLocked) {
        setEditingStudentName(false);
        return;
      }
      const banRule = await checkUserBanRule(identity.name, identity.className);
      if (banRule) {
        setActiveBanRule(banRule);
        setStudent(identity);
        saveStudentIdentity(identity);
        setEditingStudentName(false);
        return;
      }
      setActiveBanRule(null);
      setStudent(identity);
      saveStudentIdentity(identity);
      setEditingStudentName(false);
      setView('library');
      window.scrollTo({ top: 0, behavior: 'instant' });
      void syncOwnDeviceRecord({
        deviceId,
        deviceName: detectFriendlyDeviceName(),
        studentName: identity.name,
        studentClass: identity.className,
      }).then((rec) => {
        if (rec) setOwnDeviceRecord(rec);
      });
    },
    [deviceId, ownDeviceRecord?.nameLocked]
  );

  const handleNavigate = useCallback(
    (nextView: AppView) => {
      if (nextView === 'create') {
        if (!isAdmin) return;
        setEditingExam(null);
      }
      if (nextView === 'admin_results') {
        if (!isAdmin) return;
        void loadAdminAttempts();
      }
      if (nextView === 'admin_stats') {
        if (!isAdmin) return;
        void loadAdminStatsBundle();
      }
      if (nextView === 'admin_feedback') {
        if (!isAdmin) return;
        void loadAdminFeedbacks();
      }
      if (nextView === 'admin_notifications') {
        if (!isAdmin) return;
        void loadNotificationsAndWelcome();
        void loadAdminAttempts();
      }
      if (nextView === 'admin_devices') {
        if (!isAdmin) return;
        void loadAdminDevicesAndBans();
      }
      if (nextView === 'admin_roles') {
        if (!isAdmin) return;
        void loadAdminUsers();
        void loadCollaborators();
      }
      setView(nextView);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [
      isAdmin,
      loadAdminAttempts,
      loadAdminDevicesAndBans,
      loadAdminFeedbacks,
      loadAdminStatsBundle,
      loadAdminUsers,
      loadCollaborators,
      loadNotificationsAndWelcome,
    ]
  );

  const handleOpenCreate = useCallback(
    (tab: 'docx' | 'text') => {
      if (!isAdmin) return;
      setEditingExam(null);
      setCreateTab(tab);
      setView('create');
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [isAdmin]
  );

  const handleStartExam = useCallback(
    (exam: Exam, mode: ExamMode) => {
      const shouldTrack = !isStaff;
      const sessionId = shouldTrack
        ? `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
        : undefined;
      const draft = buildDraft(exam, mode, undefined, false, sessionId);
      setActiveDraft(draft);
      saveDraft(draft);
      setRunningExam(exam);
      setRunningDraft(draft);
      setView('exam');
      window.scrollTo({ top: 0, behavior: 'instant' });

      if (shouldTrack && sessionId) {
        lastSyncedSessionRef.current = { sessionId, answeredCount: 0 };
        pendingSessionPayloadRef.current = null;
        void incrementExamViewCount(exam.id);
        setExamStatsMap((prev) => {
          const cur = prev[exam.id];
          if (!cur) return prev;
          return {
            ...prev,
            [exam.id]: { ...cur, viewCount: cur.viewCount + 1, updatedAt: Date.now() },
          };
        });
        void createExamSessionRecord({
          sessionId,
          deviceId,
          studentName: student?.name || 'Học sinh',
          studentClass: student?.className || '',
          examId: exam.id,
          examTitle: exam.title,
          mode,
          totalQuestions: exam.questions.length,
        });
      }
    },
    [deviceId, isStaff, student]
  );

  const handleResumeDraft = useCallback(() => {
    if (!activeDraft) return;
    const exam = exams.find((e) => e.id === activeDraft.examId);
    if (!exam) {
      setActiveDraft(null);
      saveDraft(null);
      return;
    }
    setRunningExam(exam);
    setRunningDraft(activeDraft);
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeDraft, exams]);

  const handleDiscardDraft = useCallback(() => {
    flushPendingSessionProgress();
    setActiveDraft(null);
    saveDraft(null);
  }, [flushPendingSessionProgress]);

  const handleSaveDraft = useCallback(
    (draft: ExamDraft) => {
      setActiveDraft(draft);
      saveDraft(draft);

      if (isStaff || !draft.sessionId || draft.retryOnlyWrong) return;
      const answeredCount = countAnsweredQuestions(draft.answers);
      const last = lastSyncedSessionRef.current;
      if (last && last.sessionId === draft.sessionId && last.answeredCount === answeredCount) {
        return;
      }

      pendingSessionPayloadRef.current = {
        sessionId: draft.sessionId,
        studentName: student?.name || 'Học sinh',
        studentClass: student?.className || '',
        answeredCount,
        totalQuestions: Math.max(1, draft.questionOrder.length),
      };

      if (sessionTimerRef.current !== null) {
        window.clearTimeout(sessionTimerRef.current);
      }
      sessionTimerRef.current = window.setTimeout(() => {
        flushPendingSessionProgress();
      }, 5000);
    },
    [flushPendingSessionProgress, isStaff, student]
  );

  const handleSaveExam = useCallback(
    async (saved: Exam, startMode?: ExamMode) => {
      if (isCtv) {
        if (
          !editingExam ||
          !ctvPermissions ||
          !hasAnyCtvEditPerm ||
          !ctvPermissions.allowedExamIds.includes(editingExam.id) ||
          saved.id !== editingExam.id
        ) {
          throw new Error('Bạn chỉ được phép sửa các đề thi do Quản trị viên cấp quyền.');
        }
        const persisted = await updateExamQuestionsByCtv({
          exam: editingExam,
          questions: saved.questions,
        });
        setExams((prev) => prev.map((e) => (e.id === persisted.id ? persisted : e)));
        setEditingExam(null);
        setView('library');
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }

      if (!isAdmin || !authUser) {
        throw new Error('Chỉ Quản trị viên mới có quyền lưu đề thi.');
      }
      const exists = exams.some((e) => e.id === saved.id);
      const persisted = await upsertExamToFirestore({
        exam: saved,
        isNew: !exists,
        ownerUid: authUser.uid,
      });

      setExams((prev) =>
        exists ? prev.map((e) => (e.id === persisted.id ? persisted : e)) : [persisted, ...prev]
      );
      setEditingExam(null);

      if (startMode) {
        handleStartExam(persisted, startMode);
      } else {
        setView('library');
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    [authUser, ctvPermissions, editingExam, exams, handleStartExam, hasAnyCtvEditPerm, isAdmin, isCtv]
  );

  const handleTogglePublish = useCallback(
    async (examId: string, nextPublished: boolean) => {
      if (!isAdmin) return;
      try {
        await toggleExamPublishStatus(examId, nextPublished);
        setExams((prev) =>
          prev.map((e) =>
            e.id === examId ? { ...e, isPublished: nextPublished, updatedAt: Date.now() } : e
          )
        );
      } catch (err) {
        setSyncError(getReadableFirestoreError(err));
      }
    },
    [isAdmin]
  );

  const handleEditExam = useCallback(
    (exam: Exam) => {
      const canCtvEditThis =
        isCtv && hasAnyCtvEditPerm && Boolean(ctvPermissions?.allowedExamIds.includes(exam.id));
      if (!isAdmin && !canCtvEditThis) return;
      setEditingExam(exam);
      setCreateTab(exam.sourceType === 'docx' ? 'docx' : 'text');
      setView('create');
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [ctvPermissions, hasAnyCtvEditPerm, isAdmin, isCtv]
  );

  const handleDeleteExam = useCallback(
    async (examId: string) => {
      if (!isAdmin) return;
      try {
        await deleteExamFromFirestore(examId);
        setExams((prev) => prev.filter((e) => e.id !== examId));
        setActiveDraft((prev) => {
          if (prev?.examId === examId) {
            saveDraft(null);
            return null;
          }
          return prev;
        });
      } catch (err) {
        setSyncError(getReadableFirestoreError(err));
      }
    },
    [isAdmin]
  );

  const handleSeedSamples = useCallback(async () => {
    if (!isAdmin || !authUser) return;
    setSeedingSamples(true);
    setSyncError(null);
    try {
      const samples = createInitialSampleExams().map((ex) => ({
        ...ex,
        isPublished: true,
      }));
      const savedList: Exam[] = [];
      for (const s of samples) {
        const saved = await upsertExamToFirestore({
          exam: s,
          isNew: true,
          ownerUid: authUser.uid,
        });
        savedList.push(saved);
      }
      setExams((prev) => [...savedList, ...prev]);
    } catch (err) {
      setSyncError(getReadableFirestoreError(err));
    } finally {
      setSeedingSamples(false);
    }
  }, [authUser, isAdmin]);

  const handleSubmitAttempt = useCallback(
    (params: {
      answers: Record<string, QuestionAnswerValue>;
      flaggedIds: string[];
      durationSeconds: number;
      orderedQuestions: ExamQuestion[];
    }) => {
      if (!runningExam || !runningDraft) return;
      const graded = gradeExamAttempt(
        params.orderedQuestions,
        params.answers,
        runningExam.settings.totalPoints
      );

      const submitterName = isAdmin
        ? authUser?.displayName || authUser?.email || 'Admin'
        : isCtv
          ? authUser?.displayName || authUser?.email || 'CTV'
          : student?.name || 'Học sinh';
      const submitterClass = isAdmin ? 'Quản trị' : isCtv ? 'CTV' : student?.className || '';

      const attempt: ExamAttempt = {
        id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        examId: runningExam.id,
        examTitle: runningExam.title,
        studentName: submitterName,
        studentClass: submitterClass,
        mode: runningDraft.mode,
        startedAt: runningDraft.startedAt,
        finishedAt: Date.now(),
        durationSeconds: params.durationSeconds,
        score: graded.score,
        maxScore: graded.maxScore,
        correctCount: graded.correctCount,
        partialCount: graded.partialCount,
        wrongCount: graded.wrongCount,
        unansweredCount: graded.unansweredCount,
        totalQuestions: params.orderedQuestions.length,
        answers: params.answers,
        flaggedIds: params.flaggedIds,
        details: graded.details,
        questionSnapshot: params.orderedQuestions,
        retryOnlyWrong: runningDraft.retryOnlyWrong,
      };

      // Save locally for immediate student review & history
      setMyAttempts((prev) => [attempt, ...prev]);
      setActiveDraft(null);
      saveDraft(null);
      setSelectedAttempt(attempt);
      setRunningExam(null);
      setRunningDraft(null);
      setView('result');
      window.scrollTo({ top: 0, behavior: 'instant' });

      // Cancel any pending debounced progress write and mark session as submitted
      if (sessionTimerRef.current !== null) {
        window.clearTimeout(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
      pendingSessionPayloadRef.current = null;
      if (!isStaff && runningDraft.sessionId && !runningDraft.retryOnlyWrong) {
        const answeredCount = countAnsweredQuestions(params.answers);
        void updateExamSessionProgress({
          sessionId: runningDraft.sessionId,
          studentName: submitterName,
          studentClass: submitterClass,
          answeredCount,
          totalQuestions: Math.max(1, params.orderedQuestions.length),
          status: 'submitted',
        });
      }

      // Single lightweight Firestore write on exam submit (only non-retry real attempts)
      if (!runningDraft.retryOnlyWrong) {
        void submitAttemptToFirestore(attempt).catch((err) => {
          console.error('Failed to sync attempt to Firestore:', err);
        });
      }
    },
    [authUser, isAdmin, isCtv, isStaff, runningDraft, runningExam, student]
  );

  const handleSendFeedback = useCallback(
    async (params: { category: FeedbackCategory; message: string; attempt: ExamAttempt }) => {
      await submitFeedbackLetter({
        studentName: params.attempt.studentName || student?.name || 'Học sinh',
        studentClass: params.attempt.studentClass || student?.className || '',
        examId: params.attempt.examId,
        examTitle: params.attempt.examTitle,
        attemptScore: params.attempt.score,
        category: params.category,
        message: params.message,
      });
      if (isAdmin) {
        void loadAdminFeedbacks();
      }
    },
    [isAdmin, loadAdminFeedbacks, student]
  );

  const handleUpdateFeedback = useCallback(
    async (id: string, status: FeedbackStatus, adminReply: string) => {
      if (!isAdmin) return;
      await updateFeedbackByAdmin({ feedbackId: id, status, adminReply });
      setAdminFeedbacks((prev) =>
        prev.map((f) => (f.id === id ? { ...f, status, adminReply, updatedAt: Date.now() } : f))
      );
    },
    [isAdmin]
  );

  const handleDeleteFeedback = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteFeedbackFromFirestore(id);
      setAdminFeedbacks((prev) => prev.filter((f) => f.id !== id));
    },
    [isAdmin]
  );

  const handleDeleteRemoteAttempt = useCallback(
    async (attemptId: string) => {
      if (!isAdmin) return;
      await deleteAttemptFromFirestore(attemptId);
      setAdminAttempts((prev) => prev.filter((a) => a.id !== attemptId));
    },
    [isAdmin]
  );

  const handleAddAdmin = useCallback(
    async (params: { uid: string; email: string; note: string }) => {
      if (!isAdmin || !authUser) return;
      await addAdminRecord({ ...params, createdBy: authUser.uid });
      await loadAdminUsers();
    },
    [authUser, isAdmin, loadAdminUsers]
  );

  const handleRemoveAdmin = useCallback(
    async (uid: string) => {
      if (!isAdmin) return;
      await removeAdminRecord(uid);
      setAdminUsers((prev) => prev.filter((a) => a.uid !== uid));
    },
    [isAdmin]
  );

  const handleAddCollaborator = useCallback(
    async (params: {
      email: string;
      note: string;
      canSelectAnswer: boolean;
      canEditQuestion: boolean;
      canEditAnswer: boolean;
      allowedExamIds: string[];
    }) => {
      if (!isAdmin || !authUser) return;
      await addCollaboratorRecord({ ...params, createdBy: authUser.uid });
      await loadCollaborators();
    },
    [authUser, isAdmin, loadCollaborators]
  );

  const handleUpdateCollaborator = useCallback(
    async (params: {
      id: string;
      note: string;
      active: boolean;
      canSelectAnswer: boolean;
      canEditQuestion: boolean;
      canEditAnswer: boolean;
      allowedExamIds: string[];
    }) => {
      if (!isAdmin) return;
      await updateCollaboratorRecord(params);
      await loadCollaborators();
    },
    [isAdmin, loadCollaborators]
  );

  const handleRemoveCollaborator = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await removeCollaboratorRecord(id);
      setCollaborators((prev) => prev.filter((c) => c.id !== id));
    },
    [isAdmin]
  );

  const handleSendNotification = useCallback(
    async (params: {
      title: string;
      body: string;
      targetType: NotificationTargetType;
      targetStudentName?: string;
      targetStudentClass?: string;
    }) => {
      if (!isAdmin || !authUser) return;
      const created = await createNotification({ ...params, createdBy: authUser.uid });
      setNotifications((prev) => [created, ...prev]);
    },
    [authUser, isAdmin]
  );

  const handleDeleteNotification = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    },
    [isAdmin]
  );

  const handleSaveWelcome = useCallback(
    async (params: { enabled: boolean; title: string; body: string; version: number }) => {
      if (!isAdmin || !authUser) return;
      const saved = await saveWelcomeSetting({ ...params, updatedBy: authUser.uid });
      setWelcomeSetting(saved);
    },
    [authUser, isAdmin]
  );

  const handleDeleteWelcome = useCallback(async () => {
    if (!isAdmin) return;
    await deleteWelcomeSetting();
    setWelcomeSetting(null);
    setWelcomeOpen(false);
    setWelcomePreview(null);
  }, [isAdmin]);

  const handleUpdateDevice = useCallback(
    async (params: {
      deviceId: string;
      studentName: string;
      studentClass: string;
      nameLocked: boolean;
      isBanned: boolean;
      banReason: string;
    }) => {
      if (!isAdmin || !authUser) return;
      await updateDeviceByAdmin({ ...params, updatedBy: authUser.uid });
      setAdminDevices((prev) =>
        prev.map((d) =>
          d.deviceId === params.deviceId
            ? {
                ...d,
                studentName: params.studentName,
                studentClass: params.studentClass,
                nameLocked: params.nameLocked,
                isBanned: params.isBanned,
                banReason: params.banReason,
                updatedBy: authUser.uid,
                updatedAt: Date.now(),
              }
            : d
        )
      );
    },
    [authUser, isAdmin]
  );

  const handleDeleteDevice = useCallback(
    async (targetDeviceId: string) => {
      if (!isAdmin) return;
      await deleteDeviceByAdmin(targetDeviceId);
      setAdminDevices((prev) => prev.filter((d) => d.deviceId !== targetDeviceId));
    },
    [isAdmin]
  );

  const handleAddBanRule = useCallback(
    async (params: { targetName: string; targetClass: string; reason: string }) => {
      if (!isAdmin || !authUser) return;
      const created = await addBanRuleByAdmin({ ...params, createdBy: authUser.uid });
      setAdminBans((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
    },
    [authUser, isAdmin]
  );

  const handleDeleteBanRule = useCallback(
    async (banId: string) => {
      if (!isAdmin) return;
      await deleteBanRuleByAdmin(banId);
      setAdminBans((prev) => prev.filter((b) => b.id !== banId));
    },
    [isAdmin]
  );

  const handleToggleViewCountVisibility = useCallback(
    async (examId: string, nextVisible: boolean) => {
      if (!isAdmin) return;
      try {
        const currentViewCount = examStatsMap[examId]?.viewCount || 0;
        const updated = await setExamStatsVisibility({
          examId,
          showViewCount: nextVisible,
          currentViewCount,
        });
        setExamStatsMap((prev) => ({ ...prev, [examId]: updated }));
      } catch (err) {
        setSyncError(getReadableFirestoreError(err));
      }
    },
    [examStatsMap, isAdmin]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      if (!isAdmin) return;
      try {
        await deleteExamSessionByAdmin(sessionId);
        setAdminSessions((prev) => prev.filter((s) => s.id !== sessionId));
      } catch (err) {
        setSyncError(getReadableFirestoreError(err));
      }
    },
    [isAdmin]
  );

  const handleMarkNotifRead = useCallback((id: string) => {
    setReadNotifIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveReadNotificationIds(next);
      return next;
    });
  }, []);

  const readNotifSet = useMemo(() => new Set(readNotifIds), [readNotifIds]);

  const studentNotifications = useMemo(() => {
    if (isStaff || !student) return [];
    const myName = student.name.trim().toLowerCase();
    const myClass = student.className.trim().toLowerCase();
    return notifications.filter((n) => {
      if (n.targetType === 'all') return true;
      const targetName = n.targetStudentName.trim().toLowerCase();
      if (!targetName || targetName !== myName) return false;
      const targetClass = n.targetStudentClass.trim().toLowerCase();
      if (!targetClass) return true;
      return targetClass === myClass;
    });
  }, [isStaff, notifications, student]);

  const handleMarkAllNotifsRead = useCallback(() => {
    setReadNotifIds((prev) => {
      const next = Array.from(new Set([...prev, ...studentNotifications.map((n) => n.id)]));
      saveReadNotificationIds(next);
      return next;
    });
  }, [studentNotifications]);

  const unreadNotifCount = useMemo(
    () => studentNotifications.filter((n) => !readNotifSet.has(n.id)).length,
    [readNotifSet, studentNotifications]
  );

  const handleCloseWelcome = useCallback(() => {
    setWelcomeOpen(false);
    if (welcomeSetting) {
      saveSeenWelcomeVersion(welcomeSetting.version);
    }
  }, [welcomeSetting]);

  const handleRetryAll = useCallback(
    (examId: string) => {
      const exam = exams.find((e) => e.id === examId);
      if (exam) {
        handleStartExam(exam, 'exam');
      } else {
        setView('library');
      }
    },
    [exams, handleStartExam]
  );

  const handleRetryWrong = useCallback((attempt: ExamAttempt) => {
    const wrongIds = new Set(
      attempt.details.filter((d) => d.status !== 'correct').map((d) => d.questionId)
    );
    const subset = attempt.questionSnapshot.filter((q) => wrongIds.has(q.id));
    if (subset.length === 0) return;

    const tempExam: Exam = {
      id: attempt.examId,
      title: `${attempt.examTitle} (Ôn câu sai)`,
      sourceType: 'text',
      isPublished: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      settings: {
        durationMinutes: Math.max(5, Math.ceil(subset.length * 1.5)),
        shuffleQuestions: false,
        shuffleOptions: false,
        allowInstantCheck: true,
        totalPoints: 10,
      },
      questions: subset,
    };

    const draft = buildDraft(tempExam, 'practice', subset, true);
    setRunningExam(tempExam);
    setRunningDraft(draft);
    setActiveDraft(draft);
    saveDraft(draft);
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  // Auth loading gate
  if (!authReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div className="text-center">
          <span className="text-2xl font-extrabold tracking-[-0.025em] text-[var(--text-primary)]">
            Test<span className="text-[var(--accent)]">LQD</span>
          </span>
          <p className="mt-2 text-xs text-[var(--text-muted)]">Đang khởi động...</p>
        </div>
      </div>
    );
  }

  // Signed in with a non-admin / non-CTV Google account: show clear RBAC denial + email & UID
  if (unauthorizedUser && !isStaff) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="max-w-md w-full jf-card-elevated p-7 text-center animate-panel-enter">
          <ShieldAlert className="w-10 h-10 text-[var(--danger)] mx-auto" />
          <h1 className="mt-3 text-lg font-bold text-[var(--text-primary)]">
            Tài khoản chưa có quyền truy cập
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <strong>{unauthorizedUser.email}</strong> chưa được cấp quyền Quản trị hoặc Cộng tác viên (CTV) trên TestLQD. Hãy gửi <strong>email</strong> cho chủ hệ thống để được thêm làm CTV, hoặc gửi UID bên dưới nếu cần quyền Quản trị toàn phần.
          </p>
          <div className="mt-4 p-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)] break-all space-y-1">
            <div>Email: {unauthorizedUser.email}</div>
            <div>UID: {unauthorizedUser.uid}</div>
          </div>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="w-full py-2.5 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[12px] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Đăng xuất &amp; vào làm bài như học sinh
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active 120fps exam runner
  if (view === 'exam' && runningExam && runningDraft) {
    return (
      <ExamRunner
        exam={runningExam}
        mode={runningDraft.mode}
        initialDraft={runningDraft}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onSaveDraft={handleSaveDraft}
        onSubmitAttempt={handleSubmitAttempt}
        onExit={() => {
          flushPendingSessionProgress();
          setView('library');
          window.scrollTo({ top: 0, behavior: 'instant' });
        }}
      />
    );
  }

  // Dedicated /admin route: require verified Admin or CTV sign-in
  if (isAdminRoute && !isStaff) {
    return (
      <AdminLoginView
        authLoading={authLoading}
        error={adminLoginError}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAdminSignIn={() => void handleAdminSignIn()}
        onAdminSignInRedirect={() => void handleAdminSignInRedirect()}
        onBackToStudent={() => {
          setAdminLoginError(null);
          navigateToPath('/');
        }}
      />
    );
  }

  // Non-staff device/user ban gate (keep /admin accessible so Admin can always sign in)
  if (!isStaff && !isAdminRoute && (ownDeviceRecord?.isBanned || activeBanRule)) {
    const isDeviceBan = Boolean(ownDeviceRecord?.isBanned);
    return (
      <BlockedAccessView
        deviceId={deviceId}
        banType={isDeviceBan ? 'device' : 'user'}
        reason={isDeviceBan ? ownDeviceRecord?.banReason || '' : activeBanRule?.reason || ''}
        studentLabel={
          student
            ? `${student.name}${student.className ? ` · ${student.className}` : ''}`
            : activeBanRule?.targetName
        }
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onGoToAdminLogin={() => navigateToPath('/admin')}
      />
    );
  }

  // Non-staff visitors on / must enter their name first (or change name if not locked)
  const isNameLocked = !isStaff && Boolean(ownDeviceRecord?.nameLocked);
  if (!isStaff && (!student || (editingStudentName && !isNameLocked))) {
    return (
      <StudentEntryView
        initialStudent={student}
        nameLocked={isNameLocked}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onEnterAsStudent={(identity) => void handleEnterAsStudent(identity)}
        onCancel={student ? () => setEditingStudentName(false) : undefined}
      />
    );
  }

  const unreadFeedbackCount = isAdmin
    ? adminFeedbacks.filter((f) => f.status === 'unread').length
    : 0;

  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar
        currentView={view}
        isAdmin={isAdmin}
        userRole={userRole}
        unreadFeedbackCount={unreadFeedbackCount}
        unreadNotifCount={unreadNotifCount}
        nameLocked={isNameLocked}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onNavigate={handleNavigate}
        onOpenInbox={() => setInboxOpen(true)}
        onAdminSignOut={() => void handleAdminSignOut()}
        onChangeStudentName={() => {
          if (!isNameLocked) setEditingStudentName(true);
        }}
      />

      {syncError ? (
        <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="p-3 rounded-[10px] bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-xs font-medium text-[var(--danger)] flex items-center justify-between gap-3">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="font-semibold hover:underline shrink-0"
            >
              Đóng
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex-1">
        {view === 'library' ? (
          <LibraryView
            exams={exams}
            attempts={myAttempts}
            activeDraft={activeDraft}
            isAdmin={isAdmin}
            userRole={userRole}
            ctvPermissions={isCtv ? ctvPermissions : null}
            student={student}
            nameLocked={isNameLocked}
            loading={examsLoading}
            seeding={seedingSamples}
            onRefresh={() => {
              void loadExamsForCurrentRole(true);
              void loadExamStatsForCurrentRole();
            }}
            onSeedSamples={() => void handleSeedSamples()}
            onStartExam={handleStartExam}
            onResumeDraft={handleResumeDraft}
            onDiscardDraft={handleDiscardDraft}
            onEditExam={handleEditExam}
            onDeleteExam={(id) => void handleDeleteExam(id)}
            onTogglePublish={(id, next) => void handleTogglePublish(id, next)}
            examStatsMap={examStatsMap}
            onToggleViewCountVisibility={(id, next) => void handleToggleViewCountVisibility(id, next)}
            onOpenCreate={handleOpenCreate}
            onChangeStudentName={() => setEditingStudentName(true)}
          />
        ) : null}

        {view === 'create' && (isAdmin || canCtvOpenEditor) ? (
          <CreatorView
            initialTab={createTab}
            editingExam={editingExam}
            ctvPermissions={isCtv ? ctvPermissions : null}
            onSaveExam={handleSaveExam}
            onCancel={() => handleNavigate('library')}
          />
        ) : null}

        {view === 'result' && selectedAttempt ? (
          <ResultView
            attempt={selectedAttempt}
            studentName={
              isAdmin
                ? authUser?.displayName || authUser?.email || 'Admin'
                : isCtv
                  ? authUser?.displayName || authUser?.email || 'CTV'
                  : student?.name || 'Học sinh'
            }
            studentClass={isAdmin ? 'Quản trị' : isCtv ? 'CTV' : student?.className || ''}
            onRetryAll={handleRetryAll}
            onRetryWrong={handleRetryWrong}
            onBackToLibrary={() => handleNavigate('library')}
            onSendFeedback={handleSendFeedback}
          />
        ) : null}

        {view === 'history' && !isStaff ? (
          <HistoryView
            attempts={myAttempts}
            onViewAttempt={(att) => {
              setSelectedAttempt(att);
              setView('result');
              window.scrollTo({ top: 0, behavior: 'instant' });
            }}
            onDeleteAttempt={(id) => setMyAttempts((prev) => prev.filter((a) => a.id !== id))}
            onGoToLibrary={() => handleNavigate('library')}
          />
        ) : null}

        {view === 'admin_results' && isAdmin ? (
          <AdminResultsView
            exams={exams}
            attempts={adminAttempts}
            loading={adminAttemptsLoading}
            onRefresh={() => void loadAdminAttempts()}
            onDeleteAttempt={(id) => void handleDeleteRemoteAttempt(id)}
            onQuickBanStudent={handleAddBanRule}
            onOpenManageDevices={() => handleNavigate('admin_devices')}
          />
        ) : null}

        {view === 'admin_stats' && isAdmin ? (
          <AdminStatsView
            exams={exams}
            examStatsMap={examStatsMap}
            sessions={adminSessions}
            attempts={adminAttempts}
            devices={adminDevices}
            loading={adminStatsLoading}
            onRefresh={() => void loadAdminStatsBundle()}
            onToggleExamPublish={handleTogglePublish}
            onToggleViewCountVisibility={handleToggleViewCountVisibility}
            onDeleteSession={handleDeleteSession}
            onQuickBanStudent={handleAddBanRule}
            onOpenResults={() => handleNavigate('admin_results')}
            onOpenDevices={() => handleNavigate('admin_devices')}
          />
        ) : null}

        {view === 'admin_feedback' && isAdmin ? (
          <AdminFeedbackView
            feedbacks={adminFeedbacks}
            loading={adminFeedbacksLoading}
            onRefresh={() => void loadAdminFeedbacks()}
            onUpdateFeedback={handleUpdateFeedback}
            onDeleteFeedback={(id) => void handleDeleteFeedback(id)}
          />
        ) : null}

        {view === 'admin_notifications' && isAdmin ? (
          <AdminNotificationsView
            notifications={notifications}
            notificationsLoading={notificationsLoading}
            welcomeSetting={welcomeSetting}
            attempts={adminAttempts}
            onRefresh={() => {
              void loadNotificationsAndWelcome();
              void loadAdminAttempts();
            }}
            onSendNotification={handleSendNotification}
            onDeleteNotification={handleDeleteNotification}
            onSaveWelcome={handleSaveWelcome}
            onDeleteWelcome={handleDeleteWelcome}
            onPreviewWelcome={(title, body) => setWelcomePreview({ title, body })}
          />
        ) : null}

        {view === 'admin_devices' && isAdmin ? (
          <AdminDevicesView
            devices={adminDevices}
            bans={adminBans}
            loading={adminDevicesLoading}
            onRefresh={() => void loadAdminDevicesAndBans()}
            onUpdateDevice={handleUpdateDevice}
            onDeleteDevice={handleDeleteDevice}
            onAddBanRule={handleAddBanRule}
            onDeleteBanRule={handleDeleteBanRule}
          />
        ) : null}

        {view === 'admin_roles' && isAdmin && authUser ? (
          <AdminRolesView
            currentUid={authUser.uid}
            currentEmail={authUser.email || ''}
            admins={adminUsers}
            exams={exams}
            collaborators={collaborators}
            onAddAdmin={handleAddAdmin}
            onRemoveAdmin={handleRemoveAdmin}
            onAddCollaborator={handleAddCollaborator}
            onUpdateCollaborator={handleUpdateCollaborator}
            onRemoveCollaborator={handleRemoveCollaborator}
          />
        ) : null}
      </div>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>TestLQD • Tùng Lâm</span>
          <span>
            {isAdmin
              ? `Quản trị viên: ${authUser?.email || ''}`
              : isCtv
                ? `Cộng tác viên (CTV): ${authUser?.email || ''}`
                : student
                  ? `Thí sinh: ${student.name}${student.className ? ` · ${student.className}` : ''}`
                  : ''}
          </span>
        </div>
      </footer>

      {!isStaff && student ? (
        <NotificationsInboxModal
          open={inboxOpen}
          notifications={studentNotifications}
          readIds={readNotifSet}
          studentName={student.name}
          studentClass={student.className}
          onMarkRead={handleMarkNotifRead}
          onMarkAllRead={handleMarkAllNotifsRead}
          onClose={() => setInboxOpen(false)}
        />
      ) : null}

      <WelcomeModal
        open={welcomePreview !== null || welcomeOpen}
        title={welcomePreview?.title ?? welcomeSetting?.title ?? ''}
        body={welcomePreview?.body ?? welcomeSetting?.body ?? ''}
        isPreview={welcomePreview !== null}
        onClose={() => {
          if (welcomePreview !== null) {
            setWelcomePreview(null);
          } else {
            handleCloseWelcome();
          }
        }}
      />
    </div>
  );
}
