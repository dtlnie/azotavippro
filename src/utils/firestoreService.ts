import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AdminUserRecord,
  AppNotification,
  CollaboratorRecord,
  CtvPermissions,
  DeviceRecord,
  Exam,
  ExamAttempt,
  ExamMode,
  ExamQuestion,
  ExamSession,
  ExamStats,
  FeedbackCategory,
  FeedbackLetter,
  FeedbackStatus,
  NotificationTargetType,
  RemoteAttempt,
  UserBanRule,
  UserRole,
  WelcomeSetting,
} from '../types/exam';
import { compressDataUrlImage, estimateJsonByteSize } from './imageCompress';

const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function safeId(prefix: string): string {
  const raw = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

function clampStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeQuestionsForFirestore(questions: ExamQuestion[]): ExamQuestion[] {
  return questions.slice(0, 300).map((q, idx) => {
    const clean: ExamQuestion = {
      id: ID_REGEX.test(q.id) ? q.id : safeId('q'),
      number: idx + 1,
      type: q.type,
      prompt: clampStr(q.prompt, 4000),
      options: (q.options || []).slice(0, 8).map((opt) => {
        const o: { label: string; text: string; image?: string } = {
          label: clampStr(opt.label, 4),
          text: clampStr(opt.text, 1000),
        };
        if (opt.image && typeof opt.image === 'string') {
          o.image = opt.image;
        }
        return o;
      }),
      correctOption: q.correctOption ? clampStr(q.correctOption, 4) : null,
      tfItems: (q.tfItems || []).slice(0, 8).map((it) => ({
        label: clampStr(it.label, 4),
        text: clampStr(it.text, 1000),
        correct: typeof it.correct === 'boolean' ? it.correct : null,
      })),
      shortAnswer: q.shortAnswer ? clampStr(q.shortAnswer, 120) : null,
      explanation: clampStr(q.explanation || '', 3000),
      detectedBy: q.detectedBy ?? null,
    };
    if (Array.isArray(q.correctOptions) && q.correctOptions.length > 0) {
      clean.correctOptions = Array.from(
        new Set(
          q.correctOptions
            .map((lbl) => clampStr(lbl, 4).toUpperCase())
            .filter(Boolean)
        )
      )
        .sort()
        .slice(0, 8);
    }
    if (typeof q.subNumber === 'number' && Number.isFinite(q.subNumber) && q.subNumber > 0) {
      clean.subNumber = Math.round(q.subNumber);
    }
    if (q.groupId && typeof q.groupId === 'string') {
      clean.groupId = clampStr(q.groupId, 64);
    }
    if (q.section) clean.section = clampStr(q.section, 250);
    if (q.passage && typeof q.passage === 'string' && q.passage.trim()) {
      clean.passage = clampStr(q.passage, 6000);
    }
    if (Array.isArray(q.passageImages) && q.passageImages.length > 0) {
      const validPassageImages = q.passageImages
        .filter((im): im is string => typeof im === 'string' && im.length > 0)
        .slice(0, 4);
      if (validPassageImages.length > 0) {
        clean.passageImages = validPassageImages;
      }
    }
    const rawImages =
      Array.isArray(q.images) && q.images.length > 0
        ? q.images.filter((im): im is string => typeof im === 'string' && im.length > 0).slice(0, 6)
        : q.image && typeof q.image === 'string'
          ? [q.image]
          : [];
    if (rawImages.length > 0) {
      clean.image = rawImages[0];
      if (rawImages.length > 1) {
        clean.images = rawImages;
      }
    }
    return clean;
  });
}

async function compressQuestionImages(questions: ExamQuestion[]): Promise<ExamQuestion[]> {
  let totalImages = 0;
  for (const q of questions) {
    if (Array.isArray(q.images) && q.images.length > 0) {
      totalImages += q.images.length;
    } else if (q.image) {
      totalImages += 1;
    }
    if (Array.isArray(q.passageImages) && q.passageImages.length > 0) {
      totalImages += q.passageImages.length;
    }
    totalImages += (q.options || []).filter((o) => o.image).length;
  }
  const maxW = totalImages > 15 ? 620 : totalImages > 8 ? 760 : 900;
  const qual = totalImages > 15 ? 0.62 : totalImages > 8 ? 0.7 : 0.75;

  return Promise.all(
    questions.map(async (q) => {
      const next: ExamQuestion = { ...q };
      if (Array.isArray(q.images) && q.images.length > 0) {
        const compressedList = await Promise.all(
          q.images.map((im) =>
            im.startsWith('data:image/') ? compressDataUrlImage(im, maxW, qual) : im
          )
        );
        next.images = compressedList;
        next.image = compressedList[0];
      } else if (q.image && q.image.startsWith('data:image/')) {
        next.image = await compressDataUrlImage(q.image, maxW, qual);
      }
      if (Array.isArray(q.passageImages) && q.passageImages.length > 0) {
        next.passageImages = await Promise.all(
          q.passageImages.map((im) =>
            im.startsWith('data:image/') ? compressDataUrlImage(im, maxW, qual) : im
          )
        );
      }
      if (q.options?.some((o) => o.image && o.image.startsWith('data:image/'))) {
        next.options = await Promise.all(
          q.options.map(async (o) =>
            o.image && o.image.startsWith('data:image/')
              ? { ...o, image: await compressDataUrlImage(o.image, Math.min(600, maxW), qual) }
              : o
          )
        );
      }
      return next;
    })
  );
}

// ==========================================
// RBAC Admin Check
// ==========================================

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function listAdmins(): Promise<AdminUserRecord[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        email: String(data.email || ''),
        note: String(data.note || ''),
        createdBy: String(data.createdBy || ''),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAdminRecord(params: {
  uid: string;
  email: string;
  note: string;
  createdBy: string;
}): Promise<void> {
  const cleanUid = params.uid.trim();
  if (!ID_REGEX.test(cleanUid)) {
    throw new Error('UID không hợp lệ (chỉ gồm chữ, số, dấu gạch ngang/dưới).');
  }
  const path = `admins/${cleanUid}`;
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: clampStr(params.email, 160),
      note: clampStr(params.note, 160),
      createdBy: clampStr(params.createdBy, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminRecord(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// RBAC CTV (Collaborator by Email)
// ==========================================

const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Deterministic, collision-free document ID encoding matching firestore.rules ctvDocId().
 */
export function emailToCtvId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/_/g, '_u')
    .replace(/-/g, '_h')
    .replace(/\./g, '_d')
    .replace(/@/g, '_a')
    .replace(/\+/g, '_p');
}

function mapCollaboratorDoc(id: string, data: Record<string, unknown>): CollaboratorRecord {
  const rawAllowed = Array.isArray(data.allowedExamIds)
    ? data.allowedExamIds.filter((x): x is string => typeof x === 'string' && ID_REGEX.test(x)).slice(0, 50)
    : [];
  return {
    id: String(data.id || id),
    email: String(data.email || '').toLowerCase(),
    note: String(data.note || ''),
    active: data.active === true,
    canSelectAnswer: data.canSelectAnswer === true,
    canEditQuestion: data.canEditQuestion === true,
    canEditAnswer: data.canEditAnswer === true,
    allowedExamIds: rawAllowed,
    createdBy: String(data.createdBy || ''),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export async function checkUserRoleAndPermissions(user: User | null): Promise<{
  role: UserRole;
  ctvPermissions: CtvPermissions | null;
}> {
  if (!user || !user.emailVerified) {
    return { role: 'none', ctvPermissions: null };
  }
  const emailLower = (user.email || '').trim().toLowerCase();
  if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return { role: 'admin', ctvPermissions: null };
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return { role: 'admin', ctvPermissions: null };
    }
  } catch {
    // continue checking CTV role
  }

  if (emailLower && emailLower.length <= 100) {
    const ctvId = emailToCtvId(emailLower);
    if (ID_REGEX.test(ctvId)) {
      try {
        const ctvSnap = await getDoc(doc(db, 'collaborators', ctvId));
        if (ctvSnap.exists()) {
          const rec = mapCollaboratorDoc(ctvSnap.id, ctvSnap.data() as Record<string, unknown>);
          if (rec.active && rec.email === emailLower) {
            return {
              role: 'ctv',
              ctvPermissions: {
                canSelectAnswer: rec.canSelectAnswer,
                canEditQuestion: rec.canEditQuestion,
                canEditAnswer: rec.canEditAnswer,
                allowedExamIds: rec.allowedExamIds,
              },
            };
          }
        }
      } catch {
        // not authorized as CTV
      }
    }
  }

  return { role: 'none', ctvPermissions: null };
}

export async function listCollaborators(): Promise<CollaboratorRecord[]> {
  const path = 'collaborators';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCollaboratorDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCollaboratorRecord(params: {
  email: string;
  note: string;
  canSelectAnswer: boolean;
  canEditQuestion: boolean;
  canEditAnswer: boolean;
  allowedExamIds: string[];
  createdBy: string;
}): Promise<CollaboratorRecord> {
  const emailLower = params.email.trim().toLowerCase();
  if (!EMAIL_BASIC_REGEX.test(emailLower) || emailLower.length > 100) {
    throw new Error('Email không hợp lệ (tối đa 100 ký tự).');
  }
  const ctvId = emailToCtvId(emailLower);
  if (!ID_REGEX.test(ctvId)) {
    throw new Error('Email chứa ký tự đặc biệt chưa được hỗ trợ.');
  }
  const allowedExamIds = Array.from(
    new Set(params.allowedExamIds.filter((id) => ID_REGEX.test(id)))
  ).slice(0, 50);

  const path = `collaborators/${ctvId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'collaborators', ctvId));
    if (existingSnap.exists()) {
      throw new Error(`Email ${emailLower} đã có trong danh sách CTV. Hãy chỉnh sửa trực tiếp bên dưới.`);
    }
    const cleanNote = clampStr(params.note, 160);
    await setDoc(doc(db, 'collaborators', ctvId), {
      id: ctvId,
      email: emailLower,
      note: cleanNote,
      active: true,
      canSelectAnswer: Boolean(params.canSelectAnswer),
      canEditQuestion: Boolean(params.canEditQuestion),
      canEditAnswer: Boolean(params.canEditAnswer),
      allowedExamIds,
      createdBy: clampStr(params.createdBy, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: ctvId,
      email: emailLower,
      note: cleanNote,
      active: true,
      canSelectAnswer: Boolean(params.canSelectAnswer),
      canEditQuestion: Boolean(params.canEditQuestion),
      canEditAnswer: Boolean(params.canEditAnswer),
      allowedExamIds,
      createdBy: params.createdBy,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('đã có trong danh sách CTV')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCollaboratorRecord(params: {
  id: string;
  note: string;
  active: boolean;
  canSelectAnswer: boolean;
  canEditQuestion: boolean;
  canEditAnswer: boolean;
  allowedExamIds: string[];
}): Promise<void> {
  if (!ID_REGEX.test(params.id)) {
    throw new Error('Mã CTV không hợp lệ.');
  }
  const allowedExamIds = Array.from(
    new Set(params.allowedExamIds.filter((id) => ID_REGEX.test(id)))
  ).slice(0, 50);
  const path = `collaborators/${params.id}`;
  try {
    await updateDoc(doc(db, 'collaborators', params.id), {
      note: clampStr(params.note, 160),
      active: Boolean(params.active),
      canSelectAnswer: Boolean(params.canSelectAnswer),
      canEditQuestion: Boolean(params.canEditQuestion),
      canEditAnswer: Boolean(params.canEditAnswer),
      allowedExamIds,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCollaboratorRecord(id: string): Promise<void> {
  const path = `collaborators/${id}`;
  try {
    await deleteDoc(doc(db, 'collaborators', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Exams (TTL-cached reads for ~20+ concurrent students)
// ==========================================

function mapExamDoc(id: string, data: Record<string, unknown>): Exam {
  return {
    id: String(data.id || id),
    title: String(data.title || 'Đề thi không tên'),
    description: typeof data.description === 'string' ? data.description : '',
    sourceName: typeof data.sourceName === 'string' ? data.sourceName : '',
    sourceType:
      data.sourceType === 'docx' || data.sourceType === 'text' || data.sourceType === 'sample'
        ? data.sourceType
        : 'text',
    isPublished: data.isPublished === true,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
    settings: {
      durationMinutes: Number(data.durationMinutes) || 15,
      shuffleQuestions: data.shuffleQuestions === true,
      shuffleOptions: data.shuffleOptions === true,
      allowInstantCheck: data.allowInstantCheck !== false,
      totalPoints: Number(data.totalPoints) || 10,
    },
    questions: Array.isArray(data.questions) ? (data.questions as ExamQuestion[]) : [],
  };
}

let publishedExamCache: { fetchedAt: number; data: Exam[] } | null = null;
const EXAM_CACHE_TTL_MS = 60_000; // 60s cache cuts redundant Firestore reads during class peak

export function invalidateExamCache(): void {
  publishedExamCache = null;
}

export async function fetchPublishedExams(forceRefresh = false): Promise<Exam[]> {
  if (
    !forceRefresh &&
    publishedExamCache &&
    Date.now() - publishedExamCache.fetchedAt < EXAM_CACHE_TTL_MS
  ) {
    return publishedExamCache.data;
  }

  const path = 'exams';
  try {
    const q = query(collection(db, path), where('isPublished', '==', true), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => mapExamDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    publishedExamCache = { fetchedAt: Date.now(), data: items };
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllExamsForAdmin(): Promise<Exam[]> {
  const path = 'exams';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapExamDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchExamsForCtv(allowedExamIds: string[]): Promise<Exam[]> {
  const published = await fetchPublishedExams(true);
  const byId = new Map(published.map((e) => [e.id, e]));
  const missingIds = allowedExamIds.filter((id) => ID_REGEX.test(id) && !byId.has(id)).slice(0, 50);

  if (missingIds.length > 0) {
    const results = await Promise.all(
      missingIds.map(async (id) => {
        try {
          const snap = await getDoc(doc(db, 'exams', id));
          return snap.exists() ? mapExamDoc(snap.id, snap.data() as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      })
    );
    for (const ex of results) {
      if (ex) byId.set(ex.id, ex);
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function updateExamQuestionsByCtv(params: {
  exam: Exam;
  questions: ExamQuestion[];
}): Promise<Exam> {
  const examId = params.exam.id;
  if (!ID_REGEX.test(examId)) {
    throw new Error('Mã đề thi không hợp lệ.');
  }
  const compressedQuestions = await compressQuestionImages(params.questions);
  const cleanQuestions = sanitizeQuestionsForFirestore(compressedQuestions);
  if (cleanQuestions.length !== params.exam.questions.length) {
    throw new Error('CTV không có quyền thêm hoặc xóa câu hỏi trong đề đã lưu.');
  }
  const approxBytes = estimateJsonByteSize({ questions: cleanQuestions });
  if (approxBytes > 920_000) {
    throw new Error('Dung lượng câu hỏi vượt giới hạn (~900KB).');
  }
  const path = `exams/${examId}`;
  try {
    await updateDoc(doc(db, 'exams', examId), {
      questions: cleanQuestions,
      updatedAt: serverTimestamp(),
    });
    invalidateExamCache();
    return {
      ...params.exam,
      questions: cleanQuestions,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertExamToFirestore(params: {
  exam: Exam;
  isNew: boolean;
  ownerUid: string;
}): Promise<Exam> {
  const { exam, isNew, ownerUid } = params;
  const examId = ID_REGEX.test(exam.id) ? exam.id : safeId('exam');
  const compressedQuestions = await compressQuestionImages(exam.questions);
  const cleanQuestions = sanitizeQuestionsForFirestore(compressedQuestions);

  if (cleanQuestions.length === 0) {
    throw new Error('Đề thi phải có ít nhất 1 câu hỏi.');
  }

  const payloadBase = {
    title: clampStr(exam.title || `Đề kiểm tra ${cleanQuestions.length} câu`, 200),
    description: clampStr(exam.description || '', 500),
    sourceName: clampStr(exam.sourceName || '', 200),
    sourceType: (exam.sourceType === 'docx' || exam.sourceType === 'sample'
      ? exam.sourceType
      : 'text') as Exam['sourceType'],
    isPublished: exam.isPublished !== false,
    questionCount: Math.round(cleanQuestions.length),
    durationMinutes: Math.max(1, Math.min(300, Math.round(exam.settings.durationMinutes || 15))),
    shuffleQuestions: Boolean(exam.settings.shuffleQuestions),
    shuffleOptions: Boolean(exam.settings.shuffleOptions),
    allowInstantCheck: Boolean(exam.settings.allowInstantCheck),
    totalPoints: Math.max(1, Math.min(100, Number(exam.settings.totalPoints) || 10)),
    questions: cleanQuestions,
  };

  // Hard guard against Firestore's 1MB document limit
  const approxBytes = estimateJsonByteSize(payloadBase);
  if (approxBytes > 920_000) {
    throw new Error(
      `Dung lượng đề quá lớn (${Math.round(approxBytes / 1024)}KB). Vui lòng giảm bớt số ảnh lớn trong file Word (giới hạn ~900KB mỗi đề).`
    );
  }

  const path = `exams/${examId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'exams', examId), {
        id: examId,
        ...payloadBase,
        ownerId: clampStr(ownerUid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'exams', examId), {
        ...payloadBase,
        updatedAt: serverTimestamp(),
      });
    }
    invalidateExamCache();
    return {
      ...exam,
      id: examId,
      title: payloadBase.title,
      description: payloadBase.description,
      sourceName: payloadBase.sourceName,
      sourceType: payloadBase.sourceType,
      isPublished: payloadBase.isPublished,
      ownerId: isNew ? ownerUid : exam.ownerId,
      updatedAt: Date.now(),
      settings: {
        durationMinutes: payloadBase.durationMinutes,
        shuffleQuestions: payloadBase.shuffleQuestions,
        shuffleOptions: payloadBase.shuffleOptions,
        allowInstantCheck: payloadBase.allowInstantCheck,
        totalPoints: payloadBase.totalPoints,
      },
      questions: cleanQuestions,
    };
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function toggleExamPublishStatus(examId: string, isPublished: boolean): Promise<void> {
  const path = `exams/${examId}`;
  try {
    await updateDoc(doc(db, 'exams', examId), {
      isPublished,
      updatedAt: serverTimestamp(),
    });
    invalidateExamCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExamFromFirestore(examId: string): Promise<void> {
  const path = `exams/${examId}`;
  try {
    await deleteDoc(doc(db, 'exams', examId));
    invalidateExamCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Student Attempts (1 write per finished exam; Admin reads all)
// ==========================================

export async function submitAttemptToFirestore(attempt: ExamAttempt): Promise<void> {
  const attemptId = ID_REGEX.test(attempt.id) ? attempt.id : safeId('att');
  if (!ID_REGEX.test(attempt.examId)) return;

  const path = `attempts/${attemptId}`;
  try {
    await setDoc(doc(db, 'attempts', attemptId), {
      id: attemptId,
      examId: attempt.examId,
      examTitle: clampStr(attempt.examTitle, 200),
      studentName: clampStr(attempt.studentName || 'Học sinh', 80),
      studentClass: clampStr(attempt.studentClass || '', 40),
      mode: attempt.mode === 'practice' ? 'practice' : 'exam',
      score: Math.max(0, Math.min(100, Number(attempt.score.toFixed(2)))),
      maxScore: Math.max(1, Math.min(100, Number(attempt.maxScore))),
      correctCount: Math.max(0, Math.min(300, Math.round(attempt.correctCount))),
      partialCount: Math.max(0, Math.min(300, Math.round(attempt.partialCount))),
      wrongCount: Math.max(0, Math.min(300, Math.round(attempt.wrongCount))),
      unansweredCount: Math.max(0, Math.min(300, Math.round(attempt.unansweredCount))),
      totalQuestions: Math.max(1, Math.min(300, Math.round(attempt.totalQuestions))),
      durationSeconds: Math.max(0, Math.min(21600, Math.round(attempt.durationSeconds))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllAttemptsForAdmin(): Promise<RemoteAttempt[]> {
  const path = 'attempts';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        examId: String(data.examId || ''),
        examTitle: String(data.examTitle || ''),
        studentName: String(data.studentName || 'Ẩn danh'),
        studentClass: String(data.studentClass || ''),
        mode: data.mode === 'practice' ? 'practice' : 'exam',
        score: Number(data.score) || 0,
        maxScore: Number(data.maxScore) || 10,
        correctCount: Number(data.correctCount) || 0,
        partialCount: Number(data.partialCount) || 0,
        wrongCount: Number(data.wrongCount) || 0,
        unansweredCount: Number(data.unansweredCount) || 0,
        totalQuestions: Number(data.totalQuestions) || 1,
        durationSeconds: Number(data.durationSeconds) || 0,
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAttemptFromFirestore(attemptId: string): Promise<void> {
  const path = `attempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, 'attempts', attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Post-exam Feedback Letters (Students write; Admin reads/replies/deletes)
// ==========================================

export async function submitFeedbackLetter(params: {
  studentName: string;
  studentClass: string;
  examId: string;
  examTitle: string;
  attemptScore: number;
  category: FeedbackCategory;
  message: string;
}): Promise<string> {
  const cleanMessage = params.message.trim();
  if (cleanMessage.length < 3) {
    throw new Error('Nội dung thư góp ý cần ít nhất 3 ký tự.');
  }
  const fbId = safeId('fb');
  const path = `feedbacks/${fbId}`;
  try {
    await setDoc(doc(db, 'feedbacks', fbId), {
      id: fbId,
      studentName: clampStr(params.studentName || 'Học sinh', 80),
      studentClass: clampStr(params.studentClass || '', 40),
      examId: clampStr(params.examId || '', 128),
      examTitle: clampStr(params.examTitle || '', 200),
      attemptScore: Math.max(0, Math.min(100, Number(params.attemptScore.toFixed(2)))),
      category: params.category,
      message: clampStr(cleanMessage, 1500),
      status: 'unread',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fbId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllFeedbacksForAdmin(): Promise<FeedbackLetter[]> {
  const path = 'feedbacks';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const status: FeedbackStatus =
        data.status === 'read' || data.status === 'resolved' ? data.status : 'unread';
      const category: FeedbackCategory =
        data.category === 'wrong_answer' || data.category === 'typo' || data.category === 'other'
          ? data.category
          : 'suggestion';
      return {
        id: String(data.id || d.id),
        studentName: String(data.studentName || 'Học sinh'),
        studentClass: String(data.studentClass || ''),
        examId: String(data.examId || ''),
        examTitle: String(data.examTitle || ''),
        attemptScore: Number(data.attemptScore) || 0,
        category,
        message: String(data.message || ''),
        status,
        adminReply: String(data.adminReply || ''),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFeedbackByAdmin(params: {
  feedbackId: string;
  status: FeedbackStatus;
  adminReply: string;
}): Promise<void> {
  const path = `feedbacks/${params.feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedbacks', params.feedbackId), {
      status: params.status,
      adminReply: clampStr(params.adminReply, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFeedbackFromFirestore(feedbackId: string): Promise<void> {
  const path = `feedbacks/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedbacks', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Admin Notifications Inbox & Welcome Settings
// ==========================================

export async function fetchNotifications(): Promise<AppNotification[]> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const targetType: NotificationTargetType = data.targetType === 'user' ? 'user' : 'all';
      return {
        id: String(data.id || d.id),
        title: String(data.title || ''),
        body: String(data.body || ''),
        targetType,
        targetStudentName: String(data.targetStudentName || ''),
        targetStudentClass: String(data.targetStudentClass || ''),
        createdBy: String(data.createdBy || ''),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createNotification(params: {
  title: string;
  body: string;
  targetType: NotificationTargetType;
  targetStudentName?: string;
  targetStudentClass?: string;
  createdBy: string;
}): Promise<AppNotification> {
  const title = clampStr(params.title, 160);
  const body = clampStr(params.body, 2000);
  if (!title) throw new Error('Vui lòng nhập tiêu đề thông báo.');
  if (!body) throw new Error('Vui lòng nhập nội dung thông báo.');
  const targetStudentName =
    params.targetType === 'user' ? clampStr(params.targetStudentName || '', 80) : '';
  const targetStudentClass =
    params.targetType === 'user' ? clampStr(params.targetStudentClass || '', 40) : '';
  if (params.targetType === 'user' && !targetStudentName) {
    throw new Error('Vui lòng chọn hoặc nhập tên người nhận.');
  }

  const notifId = safeId('notif');
  const path = `notifications/${notifId}`;
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      title,
      body,
      targetType: params.targetType,
      targetStudentName,
      targetStudentClass,
      createdBy: clampStr(params.createdBy, 128),
      createdAt: serverTimestamp(),
    });
    return {
      id: notifId,
      title,
      body,
      targetType: params.targetType,
      targetStudentName,
      targetStudentClass,
      createdBy: params.createdBy,
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteNotification(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchWelcomeSetting(): Promise<WelcomeSetting | null> {
  const path = 'settings/welcome';
  try {
    const snap = await getDoc(doc(db, 'settings', 'welcome'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      enabled: data.enabled === true,
      title: String(data.title || ''),
      body: String(data.body || ''),
      version: Math.max(1, Math.floor(Number(data.version) || 1)),
      updatedBy: String(data.updatedBy || ''),
      updatedAt: toMillis(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveWelcomeSetting(params: {
  enabled: boolean;
  title: string;
  body: string;
  version: number;
  updatedBy: string;
}): Promise<WelcomeSetting> {
  const title = clampStr(params.title, 160);
  const body = clampStr(params.body, 2000);
  const version = Math.max(1, Math.min(1_000_000, Math.floor(params.version || 1)));
  if (params.enabled && (!title || !body)) {
    throw new Error('Khi bật lời chào lần đầu, vui lòng nhập đầy đủ tiêu đề và nội dung.');
  }
  const path = 'settings/welcome';
  try {
    await setDoc(doc(db, 'settings', 'welcome'), {
      enabled: Boolean(params.enabled),
      title,
      body,
      version,
      updatedBy: clampStr(params.updatedBy, 128),
      updatedAt: serverTimestamp(),
    });
    return {
      enabled: Boolean(params.enabled),
      title,
      body,
      version,
      updatedBy: params.updatedBy,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWelcomeSetting(): Promise<void> {
  const path = 'settings/welcome';
  try {
    await deleteDoc(doc(db, 'settings', 'welcome'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Device Registry, Name Lock & User/Device Bans
// ==========================================

function normalizeIdentityText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function fnv1aHex(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Computes a deterministic, safe ASCII Firestore doc ID for a name (+ optional class) ban.
 */
export function computeBanRuleId(targetName: string, targetClass = ''): string {
  const normName = normalizeIdentityText(targetName);
  const normClass = normalizeIdentityText(targetClass);
  const key = `${normName}::${normClass}`;
  return `ban_${fnv1aHex(key, 0x811c9dc5)}_${fnv1aHex(`v2|${key}`, 0x9e3779b9)}`;
}

function mapDeviceDoc(id: string, data: Record<string, unknown>): DeviceRecord {
  return {
    deviceId: String(data.deviceId || id),
    deviceName: String(data.deviceName || 'Thiết bị'),
    studentName: String(data.studentName || ''),
    studentClass: String(data.studentClass || ''),
    nameLocked: data.nameLocked === true,
    isBanned: data.isBanned === true,
    banReason: String(data.banReason || ''),
    updatedBy: String(data.updatedBy || ''),
    lastSeenAt: toMillis(data.lastSeenAt),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapBanDoc(id: string, data: Record<string, unknown>): UserBanRule {
  return {
    id: String(data.id || id),
    targetName: String(data.targetName || ''),
    targetClass: String(data.targetClass || ''),
    normalizedName: String(data.normalizedName || ''),
    normalizedClass: String(data.normalizedClass || ''),
    reason: String(data.reason || ''),
    createdBy: String(data.createdBy || ''),
    createdAt: toMillis(data.createdAt),
  };
}

/**
 * Fetches this browser's device record (if registered) to enforce name locks & bans.
 */
export async function fetchOwnDeviceRecord(deviceId: string): Promise<DeviceRecord | null> {
  if (!ID_REGEX.test(deviceId)) return null;
  try {
    const snap = await getDoc(doc(db, 'devices', deviceId));
    if (!snap.exists()) return null;
    return mapDeviceDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Registers or updates this browser's own device entry without overwriting admin-controlled flags.
 */
export async function syncOwnDeviceRecord(params: {
  deviceId: string;
  deviceName: string;
  studentName: string;
  studentClass: string;
}): Promise<DeviceRecord | null> {
  if (!ID_REGEX.test(params.deviceId)) return null;
  const cleanDeviceName = clampStr(params.deviceName || 'Thiết bị', 120);
  const cleanName = clampStr(params.studentName || '', 80);
  const cleanClass = clampStr(params.studentClass || '', 40);

  try {
    const ref = doc(db, 'devices', params.deviceId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        deviceId: params.deviceId,
        deviceName: cleanDeviceName,
        studentName: cleanName,
        studentClass: cleanClass,
        nameLocked: false,
        isBanned: false,
        banReason: '',
        updatedBy: '',
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const now = Date.now();
      return {
        deviceId: params.deviceId,
        deviceName: cleanDeviceName,
        studentName: cleanName,
        studentClass: cleanClass,
        nameLocked: false,
        isBanned: false,
        banReason: '',
        updatedBy: '',
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      };
    }

    const current = mapDeviceDoc(snap.id, snap.data() as Record<string, unknown>);
    if (current.isBanned) {
      return current;
    }

    const nextName = current.nameLocked ? current.studentName : cleanName;
    const nextClass = current.nameLocked ? current.studentClass : cleanClass;

    await updateDoc(ref, {
      deviceName: cleanDeviceName,
      studentName: nextName,
      studentClass: nextClass,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      ...current,
      deviceName: cleanDeviceName,
      studentName: nextName,
      studentClass: nextClass,
      lastSeenAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Checks whether a student name (+ optional class) matches an active ban rule.
 * Uses exact deterministic hash getDoc reads to avoid exposing a public ban list.
 */
export async function checkUserBanRule(
  studentName: string,
  studentClass: string
): Promise<UserBanRule | null> {
  const normName = normalizeIdentityText(studentName);
  if (!normName) return null;
  const normClass = normalizeIdentityText(studentClass);

  const idsToCheck = [computeBanRuleId(normName, '')];
  if (normClass) {
    idsToCheck.push(computeBanRuleId(normName, normClass));
  }

  for (const banId of idsToCheck) {
    try {
      const snap = await getDoc(doc(db, 'bans', banId));
      if (snap.exists()) {
        return mapBanDoc(snap.id, snap.data() as Record<string, unknown>);
      }
    } catch {
      // ignore transient error
    }
  }
  return null;
}

export async function listDevicesForAdmin(): Promise<DeviceRecord[]> {
  const path = 'devices';
  try {
    const q = query(collection(db, path), orderBy('lastSeenAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDeviceDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateDeviceByAdmin(params: {
  deviceId: string;
  studentName: string;
  studentClass: string;
  nameLocked: boolean;
  isBanned: boolean;
  banReason: string;
  updatedBy: string;
}): Promise<void> {
  if (!ID_REGEX.test(params.deviceId)) {
    throw new Error('Mã thiết bị không hợp lệ.');
  }
  const path = `devices/${params.deviceId}`;
  try {
    await updateDoc(doc(db, 'devices', params.deviceId), {
      studentName: clampStr(params.studentName, 80),
      studentClass: clampStr(params.studentClass, 40),
      nameLocked: Boolean(params.nameLocked),
      isBanned: Boolean(params.isBanned),
      banReason: clampStr(params.banReason, 300),
      updatedBy: clampStr(params.updatedBy, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDeviceByAdmin(deviceId: string): Promise<void> {
  const path = `devices/${deviceId}`;
  try {
    await deleteDoc(doc(db, 'devices', deviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listBanRulesForAdmin(): Promise<UserBanRule[]> {
  const path = 'bans';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBanDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addBanRuleByAdmin(params: {
  targetName: string;
  targetClass: string;
  reason: string;
  createdBy: string;
}): Promise<UserBanRule> {
  const cleanName = clampStr(params.targetName, 80);
  const cleanClass = clampStr(params.targetClass, 40);
  const cleanReason = clampStr(params.reason, 300);
  if (!cleanName) {
    throw new Error('Vui lòng nhập tên người dùng cần chặn.');
  }
  const normalizedName = normalizeIdentityText(cleanName);
  const normalizedClass = normalizeIdentityText(cleanClass);
  const banId = computeBanRuleId(normalizedName, normalizedClass);
  const path = `bans/${banId}`;
  try {
    await setDoc(doc(db, 'bans', banId), {
      id: banId,
      targetName: cleanName,
      targetClass: cleanClass,
      normalizedName,
      normalizedClass,
      reason: cleanReason,
      createdBy: clampStr(params.createdBy, 128),
      createdAt: serverTimestamp(),
    });
    return {
      id: banId,
      targetName: cleanName,
      targetClass: cleanClass,
      normalizedName,
      normalizedClass,
      reason: cleanReason,
      createdBy: params.createdBy,
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteBanRuleByAdmin(banId: string): Promise<void> {
  const path = `bans/${banId}`;
  try {
    await deleteDoc(doc(db, 'bans', banId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Exam View Stats & Visibility Controls
// ==========================================

function mapExamStatsDoc(id: string, data: Record<string, unknown>): ExamStats {
  return {
    examId: String(data.examId || id),
    viewCount: Math.max(0, Math.floor(Number(data.viewCount) || 0)),
    showViewCount: data.showViewCount !== false,
    updatedAt: toMillis(data.updatedAt),
  };
}

/**
 * Fetches publicly visible exam view counts (for students).
 */
export async function fetchPublicExamStats(): Promise<Record<string, ExamStats>> {
  try {
    const q = query(
      collection(db, 'examStats'),
      where('showViewCount', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    const map: Record<string, ExamStats> = {};
    for (const d of snap.docs) {
      const st = mapExamStatsDoc(d.id, d.data() as Record<string, unknown>);
      map[st.examId] = st;
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Fetches all exam view counters regardless of visibility (Admin only).
 */
export async function fetchAllExamStatsForAdmin(): Promise<Record<string, ExamStats>> {
  const path = 'examStats';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const map: Record<string, ExamStats> = {};
    for (const d of snap.docs) {
      const st = mapExamStatsDoc(d.id, d.data() as Record<string, unknown>);
      map[st.examId] = st;
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Increments viewCount by 1 when a student opens an exam to begin.
 * Falls back to creating the stats doc (viewCount: 1, showViewCount: true) if missing.
 */
export async function incrementExamViewCount(examId: string): Promise<void> {
  if (!ID_REGEX.test(examId)) return;
  const ref = doc(db, 'examStats', examId);
  try {
    await updateDoc(ref, {
      viewCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'not-found') {
      try {
        await setDoc(ref, {
          examId,
          viewCount: 1,
          showViewCount: true,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore silent race condition or hidden/unpublished exam
      }
    }
  }
}

/**
 * Admin toggle to show or hide an exam's visit count from students.
 */
export async function setExamStatsVisibility(params: {
  examId: string;
  showViewCount: boolean;
  currentViewCount?: number;
}): Promise<ExamStats> {
  if (!ID_REGEX.test(params.examId)) {
    throw new Error('Mã đề thi không hợp lệ.');
  }
  const path = `examStats/${params.examId}`;
  const ref = doc(db, 'examStats', params.examId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = mapExamStatsDoc(snap.id, snap.data() as Record<string, unknown>);
      await updateDoc(ref, {
        showViewCount: Boolean(params.showViewCount),
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        showViewCount: Boolean(params.showViewCount),
        updatedAt: Date.now(),
      };
    }
    const nextCount = Math.max(0, Math.floor(params.currentViewCount || 0));
    await setDoc(ref, {
      examId: params.examId,
      viewCount: nextCount,
      showViewCount: Boolean(params.showViewCount),
      updatedAt: serverTimestamp(),
    });
    return {
      examId: params.examId,
      viewCount: nextCount,
      showViewCount: Boolean(params.showViewCount),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==========================================
// Exam Sessions (In-progress / Abandoned / Submitted Tracking)
// ==========================================

function mapExamSessionDoc(id: string, data: Record<string, unknown>): ExamSession {
  return {
    id: String(data.id || id),
    deviceId: String(data.deviceId || ''),
    studentName: String(data.studentName || 'Học sinh'),
    studentClass: String(data.studentClass || ''),
    examId: String(data.examId || ''),
    examTitle: String(data.examTitle || ''),
    mode: data.mode === 'practice' ? 'practice' : 'exam',
    status: data.status === 'submitted' ? 'submitted' : 'in_progress',
    answeredCount: Math.max(0, Math.floor(Number(data.answeredCount) || 0)),
    totalQuestions: Math.max(1, Math.floor(Number(data.totalQuestions) || 1)),
    startedAt: toMillis(data.startedAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export async function createExamSessionRecord(params: {
  sessionId: string;
  deviceId: string;
  studentName: string;
  studentClass: string;
  examId: string;
  examTitle: string;
  mode: ExamMode;
  totalQuestions: number;
}): Promise<void> {
  if (
    !ID_REGEX.test(params.sessionId) ||
    !ID_REGEX.test(params.deviceId) ||
    !ID_REGEX.test(params.examId)
  ) {
    return;
  }
  const safeTotal = Math.max(1, Math.min(300, Math.round(params.totalQuestions)));
  try {
    await setDoc(doc(db, 'examSessions', params.sessionId), {
      id: params.sessionId,
      deviceId: params.deviceId,
      studentName: clampStr(params.studentName || 'Học sinh', 80),
      studentClass: clampStr(params.studentClass || '', 40),
      examId: params.examId,
      examTitle: clampStr(params.examTitle || 'Đề thi', 200),
      mode: params.mode === 'practice' ? 'practice' : 'exam',
      status: 'in_progress',
      answeredCount: 0,
      totalQuestions: safeTotal,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking analytics write
  }
}

export async function updateExamSessionProgress(params: {
  sessionId: string;
  studentName: string;
  studentClass: string;
  answeredCount: number;
  totalQuestions: number;
  status: 'in_progress' | 'submitted';
}): Promise<void> {
  if (!ID_REGEX.test(params.sessionId)) return;
  const safeTotal = Math.max(1, Math.min(300, Math.round(params.totalQuestions)));
  const safeAnswered = Math.max(0, Math.min(safeTotal, Math.round(params.answeredCount)));
  try {
    await updateDoc(doc(db, 'examSessions', params.sessionId), {
      studentName: clampStr(params.studentName || 'Học sinh', 80),
      studentClass: clampStr(params.studentClass || '', 40),
      answeredCount: safeAnswered,
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking analytics write (fails silently if already submitted)
  }
}

export async function fetchAllExamSessionsForAdmin(): Promise<ExamSession[]> {
  const path = 'examSessions';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapExamSessionDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteExamSessionByAdmin(sessionId: string): Promise<void> {
  const path = `examSessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'examSessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
