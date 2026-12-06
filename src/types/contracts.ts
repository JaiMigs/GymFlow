import type {
  CheckInMethod,
  Gender,
  MembershipStatus,
  MemberStatus,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  PlanType,
  UserRole,
} from "./database";

export type {
  CheckInMethod,
  Gender,
  MembershipStatus,
  MemberStatus,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  PlanType,
  UserRole,
};

export const SESSION_COOKIE_NAME = "gymflow_session";

export const AUDIT_ACTIONS = [
  "MEMBER_CREATED",
  "MEMBER_UPDATED",
  "MEMBER_ARCHIVED",
  "MEMBER_REACTIVATED",
  "PASSWORD_RESET",
  "PASSWORD_CHANGED",
  "PLAN_CREATED",
  "PLAN_UPDATED",
  "PLAN_TOGGLED",
  "MEMBERSHIP_RENEWED",
  "MEMBERSHIP_FROZEN",
  "MEMBERSHIP_RESUMED",
  "WALK_IN_LOGGED",
  "PAYMENT_VOIDED",
  "SETTINGS_UPDATED",
  "DATA_BACKUP_EXPORTED",
  "DAILY_SYNC_EXECUTED",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type ActionErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "MUST_CHANGE_PASSWORD"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ActionErrorCode;
      error: string;
      fieldErrors?: Record<string, string[]>;
    };

export interface SessionPayload {
  sub: string;
  username: string;
  role: UserRole;
  memberId: string | null;
  gymId: string | null;
  mustChangePassword: boolean;
  iat: number;
  exp: number;
}

export interface SessionUserDTO {
  userId: string;
  username: string;
  role: UserRole;
  memberId: string | null;
  gymId: string | null;
  mustChangePassword: boolean;
}

export interface PlanDTO {
  id: string;
  name: string;
  planType: PlanType;
  price: string;
  durationDays: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipSummaryDTO {
  id: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  frozenAt: string | null;
  frozenRemainingDays: number | null;
  daysRemaining: number;
  isExpiringSoon: boolean;
}

export interface MemberListItemDTO {
  id: string;
  gymId: string;
  fullName: string;
  contactNumber: string;
  dateOfBirth: string;
  gender: Gender;
  photoUrl: string | null;
  status: MemberStatus;
  currentMembership: MembershipSummaryDTO | null;
  createdAt: string;
}

export interface ReceiptDTO {
  id: string;
  receiptNumber: string;
  paymentType: PaymentType;
  memberId: string | null;
  gymId: string | null;
  payerName: string;
  planNameSnapshot: string;
  amount: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  voidReason: string | null;
  voidedAt: string | null;
  paidAt: string;
  gymName: string;
  gymAddress: string;
  gymContact: string;
}

export type CheckInResultDTO =
  | {
      outcome: "ALLOWED";
      attendanceId: string;
      checkedInAt: string;
      method: CheckInMethod;
      member: MemberListItemDTO;
    }
  | {
      outcome: "COOLDOWN";
      priorCheckedInAt: string;
      cooldownMinutes: number;
      member: MemberListItemDTO;
    }
  | {
      outcome: "BLOCKED";
      reason: "EXPIRED" | "FROZEN" | "INACTIVE";
      member: MemberListItemDTO;
    };

export interface AdminDashboardDTO {
  todayPht: string;
  todayCheckInsTotal: number;
  todayMemberCheckIns: number;
  todayWalkInCheckIns: number;
  todayCashRevenue: string;
  monthCashRevenue: string;
  counts: {
    active: number;
    expiringSoon: number;
    expired: number;
    frozen: number;
    inactive: number;
  };
  expiringSoonDays: number;
  recentCheckIns: Array<{
    id: string;
    type: "MEMBER" | "WALK_IN";
    label: string;
    subLabel: string;
    method: CheckInMethod | "WALK_IN";
    occurredAt: string;
  }>;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  relatedMemberId: string | null;
  createdAt: string;
}

export interface GymSettingsDTO {
  gymName: string;
  gymAddress: string;
  gymContact: string;
  expiringSoonDays: number;
  checkinCooldownMinutes: number;
}

export type PhotoStorageMode =
  | "SUPABASE_STORAGE"
  | "FALLBACK_DATA_URL"
  | "UNAVAILABLE";

export interface PhotoUploadResponse {
  ok: true;
  photoUrl: string | null;
  storageMode: PhotoStorageMode;
  warning?: string;
}

export interface LoginRequestDTO {
  identifier: string;
  password: string;
}

export interface LoginResponseDTO {
  ok: true;
  redirectTo: "/admin" | "/member" | "/change-password";
  user: SessionUserDTO;
}

export interface IncomeReportDTO {
  totalRevenue: string;
  transactionCount: number;
  voidedCount: number;
  byPlan: Array<{
    planName: string;
    paymentType: PaymentType;
    count: number;
    totalAmount: string;
  }>;
  dailySeries: Array<{
    date: string;
    totalAmount: number;
    count: number;
  }>;
  transactions: ReceiptDTO[];
}

export interface AttendanceReportDTO {
  totalCheckIns: number;
  memberCheckIns: number;
  walkInCheckIns: number;
  byDayOfWeek: Array<{ day: string; count: number }>;
  byHour: Array<{ hour: number; label: string; count: number }>;
  memberLogs: Array<{
    id: string;
    gymId: string;
    fullName: string;
    method: CheckInMethod;
    checkedInAt: string;
  }>;
}

export interface MembershipReportDTO {
  counts: {
    active: number;
    expiringSoon: number;
    expired: number;
    frozen: number;
    inactive: number;
    newlyRegistered: number;
  };
  members: MemberListItemDTO[];
}

export interface AuditLogItemDTO {
  id: string;
  actorUsername: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}
