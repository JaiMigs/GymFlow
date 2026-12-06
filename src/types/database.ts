/**
 * Shared PostgreSQL enum literals, constant value arrays, and database record interfaces.
 * Safe for both Client Components, Edge Middleware, and Server modules.
 */

export const USER_ROLES = ["SUPER_ADMIN", "MEMBER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const GENDERS = [
  "MALE",
  "FEMALE",
  "OTHER",
  "PREFER_NOT_TO_SAY",
] as const;
export type Gender = (typeof GENDERS)[number];

export const MEMBER_STATUSES = [
  "ACTIVE",
  "EXPIRED",
  "FROZEN",
  "INACTIVE",
] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const PLAN_TYPES = ["MEMBERSHIP", "WALK_IN"] as const;
export type PlanType = (typeof PLAN_TYPES)[number];

export const MEMBERSHIP_STATUSES = [
  "ACTIVE",
  "EXPIRED",
  "FROZEN",
  "CANCELLED",
] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const CHECK_IN_METHODS = ["QR", "MANUAL"] as const;
export type CheckInMethod = (typeof CHECK_IN_METHODS)[number];

export const PAYMENT_TYPES = ["MEMBERSHIP", "WALK_IN"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const PAYMENT_METHODS = ["CASH"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["PAID", "VOIDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  "EXPIRING_SOON",
  "EXPIRED",
  "RENEWED",
  "FROZEN",
  "RESUMED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface UserSafeRecord {
  id: string;
  username: string;
  role: UserRole;
  mustChangePassword: boolean;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemberRecord {
  id: string;
  userId: string;
  gymId: string;
  fullName: string;
  contactNumber: string;
  dateOfBirth: string;
  gender: Gender;
  photoUrl: string | null;
  status: MemberStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlanRecord {
  id: string;
  name: string;
  planType: PlanType;
  price: string;
  durationDays: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MembershipRecord {
  id: string;
  memberId: string;
  planId: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  frozenAt: string | null;
  frozenRemainingDays: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AttendanceLogRecord {
  id: string;
  memberId: string;
  checkInMethod: CheckInMethod;
  checkedInAt: Date;
  recordedBy: string;
}

export interface WalkInLogRecord {
  id: string;
  planId: string;
  guestName: string | null;
  notes: string | null;
  visitedAt: Date;
  recordedBy: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  paymentType: PaymentType;
  memberId: string | null;
  membershipId: string | null;
  walkInLogId: string | null;
  planNameSnapshot: string;
  amount: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  voidReason: string | null;
  voidedAt: Date | null;
  paidAt: Date;
  recordedBy: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  relatedMemberId: string | null;
  dedupKey: string | null;
  createdAt: Date;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface GymSettingsRecord {
  id: number;
  gymName: string;
  gymAddress: string;
  gymContact: string;
  expiringSoonDays: number;
  checkinCooldownMinutes: number;
  nextGymIdSequence: number;
  updatedAt: Date;
}
