import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
  Exam,
  ExamAttempt,
  ExamQuestion,
  FeedbackCategory,
  FeedbackLetter,
  FeedbackStatus,
  RemoteAttempt,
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
    if (q.section) clean.section = clampStr(q.section, 250);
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
