import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import {
  CHECK_IN_METHODS,
  GENDERS,
  MEMBERSHIP_STATUSES,
  MEMBER_STATUSES,
  NOTIFICATION_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  PLAN_TYPES,
  USER_ROLES,
} from "@/types/database";

// ---------------------------------------------------------------------------
// PostgreSQL Enums
// ---------------------------------------------------------------------------

export const userRoleEnum = pgEnum("user_role", USER_ROLES);
export const genderEnum = pgEnum("gender", GENDERS);
export const memberStatusEnum = pgEnum("member_status", MEMBER_STATUSES);
export const planTypeEnum = pgEnum("plan_type", PLAN_TYPES);
export const membershipStatusEnum = pgEnum(
  "membership_status",
  MEMBERSHIP_STATUSES
);
export const checkInMethodEnum = pgEnum("check_in_method", CHECK_IN_METHODS);
export const paymentTypeEnum = pgEnum("payment_type", PAYMENT_TYPES);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUSES);
export const notificationTypeEnum = pgEnum(
  "notification_type",
  NOTIFICATION_TYPES
);

// ---------------------------------------------------------------------------
// 1. users — Authentication & RBAC
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull(),
    mustChangePassword: boolean("must_change_password")
      .notNull()
      .default(false),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_username_uidx").on(t.username),
    index("users_role_idx").on(t.role, t.isActive),
  ]
);

// ---------------------------------------------------------------------------
// 2. members — Member Profiles
// ---------------------------------------------------------------------------

export const members = pgTable(
  "members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    gymId: text("gym_id").notNull(),
    fullName: text("full_name").notNull(),
    contactNumber: text("contact_number").notNull(),
    dateOfBirth: date("date_of_birth", { mode: "string" }).notNull(),
    gender: genderEnum("gender").notNull(),
    photoUrl: text("photo_url"),
    status: memberStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("members_gym_id_format_chk", sql`${t.gymId} ~ '^GYM-[0-9]{4,}$'`),
    uniqueIndex("members_gym_id_uidx").on(t.gymId),
    uniqueIndex("members_user_id_uidx").on(t.userId),
    index("members_status_idx").on(t.status),
    index("members_full_name_idx").on(t.fullName),
    index("members_created_at_idx").on(t.createdAt.desc()),
  ]
);

// ---------------------------------------------------------------------------
// 3. plans — Configurable Plans & Pricing
// ---------------------------------------------------------------------------

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    planType: planTypeEnum("plan_type").notNull(),
    price: numeric("price", { precision: 10, scale: 2 }).notNull(),
    durationDays: integer("duration_days"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("plans_price_positive_chk", sql`${t.price} > 0`),
    check(
      "plans_duration_chk",
      sql`(${t.planType} = 'MEMBERSHIP' AND ${t.durationDays} IS NOT NULL AND ${t.durationDays} > 0) OR (${t.planType} = 'WALK_IN' AND ${t.durationDays} IS NULL)`
    ),
    uniqueIndex("plans_name_uidx").on(t.name),
    index("plans_type_active_idx").on(t.planType, t.isActive),
  ]
);

// ---------------------------------------------------------------------------
// 4. memberships — Active & Historical Member Subscriptions
// ---------------------------------------------------------------------------

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    status: membershipStatusEnum("status").notNull().default("ACTIVE"),
    frozenAt: date("frozen_at", { mode: "string" }),
    frozenRemainingDays: integer("frozen_remaining_days"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("memberships_end_after_start_chk", sql`${t.endDate} >= ${t.startDate}`),
    check(
      "memberships_frozen_days_nonneg_chk",
      sql`${t.frozenRemainingDays} IS NULL OR ${t.frozenRemainingDays} >= 0`
    ),
    check(
      "memberships_frozen_state_chk",
      sql`(${t.status} = 'FROZEN' AND ${t.frozenAt} IS NOT NULL AND ${t.frozenRemainingDays} IS NOT NULL) OR (${t.status} <> 'FROZEN' AND ${t.frozenAt} IS NULL AND ${t.frozenRemainingDays} IS NULL)`
    ),
    index("memberships_member_status_idx").on(t.memberId, t.status),
    index("memberships_status_end_date_idx").on(t.status, t.endDate),
    uniqueIndex("memberships_one_live_per_member_uidx")
      .on(t.memberId)
      .where(sql`${t.status} IN ('ACTIVE', 'FROZEN')`),
  ]
);

// ---------------------------------------------------------------------------
// 5. attendance_logs — Member Check-In Records (Check-In Only)
// ---------------------------------------------------------------------------

export const attendanceLogs = pgTable(
  "attendance_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    checkInMethod: checkInMethodEnum("check_in_method").notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("attendance_checked_in_at_idx").on(t.checkedInAt.desc()),
    index("attendance_member_time_idx").on(t.memberId, t.checkedInAt.desc()),
  ]
);

// ---------------------------------------------------------------------------
// 6. walk_in_logs — Quick Walk-In Guest Visits
// ---------------------------------------------------------------------------

export const walkInLogs = pgTable(
  "walk_in_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    guestName: text("guest_name"),
    notes: text("notes"),
    visitedAt: timestamp("visited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("walk_in_logs_visited_at_idx").on(t.visitedAt.desc()),
    index("walk_in_logs_plan_id_idx").on(t.planId),
  ]
);

// ---------------------------------------------------------------------------
// 7. payments — Append-Only Cash Ledger & Receipt Source
// ---------------------------------------------------------------------------

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    receiptNumber: text("receipt_number").notNull(),
    paymentType: paymentTypeEnum("payment_type").notNull(),
    memberId: uuid("member_id").references(() => members.id, {
      onDelete: "restrict",
    }),
    membershipId: uuid("membership_id").references(() => memberships.id, {
      onDelete: "restrict",
    }),
    walkInLogId: uuid("walk_in_log_id").references(() => walkInLogs.id, {
      onDelete: "restrict",
    }),
    planNameSnapshot: text("plan_name_snapshot").notNull(),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method")
      .notNull()
      .default("CASH"),
    status: paymentStatusEnum("status").notNull().default("PAID"),
    voidReason: text("void_reason"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    check(
      "payments_receipt_format_chk",
      sql`${t.receiptNumber} ~ '^RCP-[0-9]{8}-[0-9]{4,}$'`
    ),
    check("payments_amount_positive_chk", sql`${t.amount} > 0`),
    check(
      "payments_target_fk_chk",
      sql`(${t.paymentType} = 'MEMBERSHIP' AND ${t.memberId} IS NOT NULL AND ${t.membershipId} IS NOT NULL AND ${t.walkInLogId} IS NULL) OR (${t.paymentType} = 'WALK_IN' AND ${t.walkInLogId} IS NOT NULL AND ${t.memberId} IS NULL AND ${t.membershipId} IS NULL)`
    ),
    check(
      "payments_void_state_chk",
      sql`(${t.status} = 'PAID' AND ${t.voidReason} IS NULL AND ${t.voidedAt} IS NULL) OR (${t.status} = 'VOIDED' AND ${t.voidReason} IS NOT NULL AND char_length(trim(${t.voidReason})) >= 5 AND ${t.voidedAt} IS NOT NULL)`
    ),
    uniqueIndex("payments_receipt_number_uidx").on(t.receiptNumber),
    uniqueIndex("payments_walk_in_log_uidx").on(t.walkInLogId),
    index("payments_paid_at_idx").on(t.paidAt.desc()),
    index("payments_status_paid_at_idx").on(t.status, t.paidAt.desc()),
    index("payments_member_paid_at_idx").on(t.memberId, t.paidAt.desc()),
  ]
);

// ---------------------------------------------------------------------------
// 8. notifications — In-App Alerts (Admin & Member)
// ---------------------------------------------------------------------------

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    isRead: boolean("is_read").notNull().default(false),
    relatedMemberId: uuid("related_member_id").references(() => members.id, {
      onDelete: "set null",
    }),
    dedupKey: text("dedup_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("notifications_user_read_idx").on(
      t.userId,
      t.isRead,
      t.createdAt.desc()
    ),
    index("notifications_related_member_idx").on(t.relatedMemberId),
    uniqueIndex("notifications_user_dedup_uidx")
      .on(t.userId, t.dedupKey)
      .where(sql`${t.dedupKey} IS NOT NULL`),
  ]
);

// ---------------------------------------------------------------------------
// 9. audit_logs — Append-Only Accountability Trail
// ---------------------------------------------------------------------------

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("audit_logs_created_at_idx").on(t.createdAt.desc()),
    index("audit_logs_action_idx").on(t.action, t.createdAt.desc()),
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
  ]
);

// ---------------------------------------------------------------------------
// 10. gym_settings — Single-Row Gym Configuration
// ---------------------------------------------------------------------------

export const gymSettings = pgTable(
  "gym_settings",
  {
    id: integer("id").primaryKey().default(1),
    gymName: text("gym_name").notNull().default("GymFlow Fitness"),
    gymAddress: text("gym_address").notNull().default(""),
    gymContact: text("gym_contact").notNull().default(""),
    expiringSoonDays: integer("expiring_soon_days").notNull().default(5),
    checkinCooldownMinutes: integer("checkin_cooldown_minutes")
      .notNull()
      .default(10),
    nextGymIdSequence: integer("next_gym_id_sequence").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("gym_settings_singleton_chk", sql`${t.id} = 1`),
    check(
      "gym_settings_expiring_days_chk",
      sql`${t.expiringSoonDays} BETWEEN 3 AND 7`
    ),
    check(
      "gym_settings_cooldown_chk",
      sql`${t.checkinCooldownMinutes} BETWEEN 1 AND 120`
    ),
    check("gym_settings_seq_chk", sql`${t.nextGymIdSequence} >= 1`),
  ]
);

// ---------------------------------------------------------------------------
// Drizzle Relations
// ---------------------------------------------------------------------------

export const usersRelations = relations(users, ({ one, many }) => ({
  memberProfile: one(members, {
    fields: [users.id],
    references: [members.userId],
  }),
  notifications: many(notifications),
  recordedAttendance: many(attendanceLogs),
  recordedWalkIns: many(walkInLogs),
  recordedPayments: many(payments),
  auditLogs: many(auditLogs),
}));

export const membersRelations = relations(members, ({ one, many }) => ({
  user: one(users, {
    fields: [members.userId],
    references: [users.id],
  }),
  memberships: many(memberships),
  attendanceLogs: many(attendanceLogs),
  payments: many(payments),
  notifications: many(notifications),
}));

export const plansRelations = relations(plans, ({ many }) => ({
  memberships: many(memberships),
  walkInLogs: many(walkInLogs),
}));

export const membershipsRelations = relations(memberships, ({ one, many }) => ({
  member: one(members, {
    fields: [memberships.memberId],
    references: [members.id],
  }),
  plan: one(plans, {
    fields: [memberships.planId],
    references: [plans.id],
  }),
  payments: many(payments),
}));

export const attendanceLogsRelations = relations(attendanceLogs, ({ one }) => ({
  member: one(members, {
    fields: [attendanceLogs.memberId],
    references: [members.id],
  }),
  recordedByUser: one(users, {
    fields: [attendanceLogs.recordedBy],
    references: [users.id],
  }),
}));

export const walkInLogsRelations = relations(walkInLogs, ({ one }) => ({
  plan: one(plans, {
    fields: [walkInLogs.planId],
    references: [plans.id],
  }),
  recordedByUser: one(users, {
    fields: [walkInLogs.recordedBy],
    references: [users.id],
  }),
  payment: one(payments, {
    fields: [walkInLogs.id],
    references: [payments.walkInLogId],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  member: one(members, {
    fields: [payments.memberId],
    references: [members.id],
  }),
  membership: one(memberships, {
    fields: [payments.membershipId],
    references: [memberships.id],
  }),
  walkInLog: one(walkInLogs, {
    fields: [payments.walkInLogId],
    references: [walkInLogs.id],
  }),
  recordedByUser: one(users, {
    fields: [payments.recordedBy],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  relatedMember: one(members, {
    fields: [notifications.relatedMemberId],
    references: [members.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));
