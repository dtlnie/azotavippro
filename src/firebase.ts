import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'baolamhh66@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = (() => {
  if (typeof window !== 'undefined') {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      // Fallback if Firestore instance was already initialized
    }
  }
  return getFirestore(app, firebaseConfig.firestoreDatabaseId);
})();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        console.warn('Thiết bị đang ngoại tuyến (offline). Không thể kết nối Firestore.');
      } else {
        console.error('Please check your Firebase configuration.');
      }
      return false;
    }
    // Server responded (e.g. permission-denied from default-deny rule), confirming live connectivity
    return true;
  }
}

export function getReadableFirestoreError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Hệ thống đã chạm giới hạn lượt đọc/ghi miễn phí trong ngày. Vui lòng thử lại sau khi hạn mức đặt lại.';
  }
  if (raw.toLowerCase().includes('permission') || raw.includes('PERMISSION_DENIED')) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  if (
    raw.includes('client is offline') ||
    raw.includes('network') ||
    raw.toLowerCase().includes('unavailable') ||
    raw.toLowerCase().includes('could not reach')
  ) {
    return 'Không thể kết nối máy chủ. Hãy kiểm tra đường truyền mạng.';
  }
  return 'Có lỗi xảy ra khi đồng bộ dữ liệu. Vui lòng thử lại.';
}

export interface AuthErrorDetail {
  code: string;
  message: string;
  unauthorizedDomain?: string;
  canTryRedirect?: boolean;
}

export function getReadableAuthError(error: unknown): AuthErrorDetail | null {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code || '';
  const msg = errObj?.message || String(error || '');

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    msg.includes('popup-closed-by-user') ||
    msg.includes('cancelled-popup-request')
  ) {
    return null;
  }

  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      unauthorizedDomain: host,
      message: `Tên miền "${host}" chưa được thêm vào Authorized domains trong Firebase Console → Authentication → Settings.`,
    };
  }

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        'Chưa bật đăng nhập Google trong Firebase Console → Authentication → Sign-in method → Google.',
    };
  }

  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      canTryRedirect: true,
      message:
        'Trình duyệt đã chặn cửa sổ đăng nhập Google (popup). Hãy cho phép popup hoặc bấm nút chuyển hướng bên dưới.',
    };
  }

  if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message: 'Lỗi kết nối mạng khi xác thực Google. Vui lòng kiểm tra Internet rồi thử lại.',
    };
  }

  if (code === 'auth/web-storage-unsupported' || code === 'auth/third-party-cookie-blocked') {
    return {
      code: code || 'auth/storage-blocked',
      message:
        'Trình duyệt đang chặn cookie bên thứ ba hoặc bộ nhớ web (thường gặp trong khung xem trước hoặc chế độ ẩn danh). Hãy mở web ở tab mới.',
    };
  }

  return {
    code: code || 'auth/unknown',
    canTryRedirect: true,
    message: `Không thể đăng nhập Google (${code || 'lỗi không xác định'}). Vui lòng thử lại hoặc kiểm tra cấu hình Firebase Authentication.`,
  };
}

