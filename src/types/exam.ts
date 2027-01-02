export type QuestionType = 'mcq' | 'multi_mcq' | 'true_false' | 'short_answer';

export interface ExamOption {
  label: string;
  text: string;
  image?: string;
}

export interface TrueFalseItem {
  label: string;
  text: string;
  correct: boolean | null;
}

export interface ExamQuestion {
  id: string;
  number: number;
  subNumber?: number;
  groupId?: string;
  section?: string;
  passage?: string;
  passageImages?: string[];
  type: QuestionType;
  prompt: string;
  image?: string;
  images?: string[];
  options: ExamOption[];
  correctOption: string | null;
  correctOptions?: string[];
  tfItems: TrueFalseItem[];
  shortAnswer: string | null;
  explanation?: string;
  detectedBy?: 'underline' | 'color' | 'bold' | 'highlight' | 'asterisk' | 'answer_key' | 'manual' | null;
}

export interface ExamSettings {
  durationMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  allowInstantCheck: boolean;
  totalPoints: number;
}

export interface Exam {
  id: string;
  title: string;
  description?: string;
  sourceName?: string;
  sourceType: 'docx' | 'text' | 'sample';
  isPublished?: boolean;
  ownerId?: string;
  createdAt: number;
  updatedAt: number;
  settings: ExamSettings;
  questions: ExamQuestion[];
}

export type ExamMode = 'exam' | 'practice';

export type QuestionAnswerValue =
  | { type: 'mcq'; value: string }
  | { type: 'multi_mcq'; value: string[] }
  | { type: 'true_false'; value: Record<string, boolean> }
  | { type: 'short_answer'; value: string };

export interface StudentIdentity {
  name: string;
  className: string;
}

export interface ExamDraft {
  examId: string;
  sessionId?: string;
  mode: ExamMode;
  answers: Record<string, QuestionAnswerValue>;
  flaggedIds: string[];
  remainingSeconds: number;
  startedAt: number;
  currentIndex: number;
  questionOrder: string[];
  optionOrders: Record<string, string[]>;
  retryOnlyWrong?: boolean;
}

export interface GradedQuestionDetail {
  questionId: string;
  number: number;
  type: QuestionType;
  status: 'correct' | 'partial' | 'wrong' | 'unanswered';
  pointsEarned: number;
  maxPoints: number;
  userAnswer?: QuestionAnswerValue;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examTitle: string;
  studentName?: string;
  studentClass?: string;
  mode: ExamMode;
  startedAt: number;
  finishedAt: number;
  durationSeconds: number;
  score: number;
  maxScore: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  answers: Record<string, QuestionAnswerValue>;
  flaggedIds: string[];
  details: GradedQuestionDetail[];
  questionSnapshot: ExamQuestion[];
  retryOnlyWrong?: boolean;
}

export interface RemoteAttempt {
  id: string;
  examId: string;
  examTitle: string;
  studentName: string;
  studentClass: string;
  mode: ExamMode;
  score: number;
  maxScore: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  durationSeconds: number;
  createdAt: number;
}

export type FeedbackCategory = 'suggestion' | 'wrong_answer' | 'typo' | 'other';
export type FeedbackStatus = 'unread' | 'read' | 'resolved';

export interface FeedbackLetter {
  id: string;
  studentName: string;
  studentClass: string;
  examId: string;
  examTitle: string;
  attemptScore: number;
  category: FeedbackCategory;
  message: string;
  status: FeedbackStatus;
  adminReply: string;
  createdAt: number;
  updatedAt: number;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  note: string;
  createdBy: string;
  createdAt: number;
}

export type UserRole = 'none' | 'admin' | 'ctv';

export interface CtvPermissions {
  canSelectAnswer: boolean;
  canEditQuestion: boolean;
  canEditAnswer: boolean;
  allowedExamIds: string[];
}

export interface CollaboratorRecord extends CtvPermissions {
  id: string;
  email: string;
  note: string;
  active: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export type NotificationTargetType = 'all' | 'user';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  targetType: NotificationTargetType;
  targetStudentName: string;
  targetStudentClass: string;
  createdBy: string;
  createdAt: number;
}

export interface WelcomeSetting {
  enabled: boolean;
  title: string;
  body: string;
  version: number;
  updatedBy: string;
  updatedAt: number;
}

export interface ParseResult {
  questions: ExamQuestion[];
  detectedAnswerCount: number;
  warnings: string[];
  detectedFormatNotes: string[];
}

export interface DeviceRecord {
  deviceId: string;
  deviceName: string;
  studentName: string;
  studentClass: string;
  nameLocked: boolean;
  isBanned: boolean;
  banReason: string;
  updatedBy: string;
  lastSeenAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface UserBanRule {
  id: string;
  targetName: string;
  targetClass: string;
  normalizedName: string;
  normalizedClass: string;
  reason: string;
  createdBy: string;
  createdAt: number;
}

export interface ExamStats {
  examId: string;
  viewCount: number;
  showViewCount: boolean;
  updatedAt: number;
}

export type ExamSessionStatus = 'in_progress' | 'submitted';

export interface ExamSession {
  id: string;
  deviceId: string;
  studentName: string;
  studentClass: string;
  examId: string;
  examTitle: string;
  mode: ExamMode;
  status: ExamSessionStatus;
  answeredCount: number;
  totalQuestions: number;
  startedAt: number;
  updatedAt: number;
}

export type AppView =
  | 'library'
  | 'create'
  | 'exam'
  | 'result'
  | 'history'
  | 'guide'
  | 'admin_results'
  | 'admin_stats'
  | 'admin_feedback'
  | 'admin_notifications'
  | 'admin_devices'
  | 'admin_roles';
