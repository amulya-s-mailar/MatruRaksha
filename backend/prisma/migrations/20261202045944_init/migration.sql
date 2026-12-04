-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "preferredLanguage" TEXT NOT NULL DEFAULT 'kn',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "userAgent" TEXT,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeviceToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DeviceToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ASHAWorker" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "ashaCode" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "subCentre" TEXT,
    "phc" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ASHAWorker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "patientCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER,
    "phone" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "address" TEXT,
    "bloodGroup" TEXT,
    "assignedAshaId" TEXT,
    "consentDataProcessing" BOOLEAN NOT NULL DEFAULT false,
    "consentSms" BOOLEAN NOT NULL DEFAULT false,
    "consentGivenAt" DATETIME,
    "consentVersion" TEXT,
    "latestRiskLevel" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Patient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Patient_assignedAshaId_fkey" FOREIGN KEY ("assignedAshaId") REFERENCES "ASHAWorker" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FamilyContact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "notifyOnSos" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "FamilyContact_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Pregnancy" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "lmpDate" TEXT,
    "eddDate" TEXT NOT NULL,
    "gravida" INTEGER,
    "para" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "rchId" TEXT,
    "highRiskFactors" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Pregnancy_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HealthCheckin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "pregnancyId" TEXT,
    "submittedById" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "pregnancyWeek" INTEGER,
    "medicinesTaken" BOOLEAN,
    "checkupAttended" BOOLEAN,
    "voiceTranscript" TEXT,
    "transcriptConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "recordedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "HealthCheckin_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HealthCheckin_pregnancyId_fkey" FOREIGN KEY ("pregnancyId") REFERENCES "Pregnancy" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "HealthCheckin_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SymptomReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "checkinId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "present" BOOLEAN NOT NULL,
    "inputMethod" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SymptomReport_checkinId_fkey" FOREIGN KEY ("checkinId") REFERENCES "HealthCheckin" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HealthObservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "checkinId" TEXT,
    "ashaVisitId" TEXT,
    "type" TEXT NOT NULL,
    "value" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HealthObservation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HealthObservation_checkinId_fkey" FOREIGN KEY ("checkinId") REFERENCES "HealthCheckin" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "checkinId" TEXT,
    "level" TEXT NOT NULL,
    "detectedSigns" TEXT NOT NULL,
    "reasons" TEXT NOT NULL,
    "followUps" TEXT NOT NULL DEFAULT '[]',
    "recommendedAction" TEXT NOT NULL,
    "ruleSetVersion" TEXT NOT NULL,
    "escalationStatus" TEXT NOT NULL,
    "assessedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RiskAssessment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiskAssessment_checkinId_fkey" FOREIGN KEY ("checkinId") REFERENCES "HealthCheckin" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ANCVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "visitNumber" INTEGER NOT NULL,
    "scheduledDate" TEXT,
    "completedDate" TEXT,
    "facility" TEXT,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "ANCVisit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MedicineReminder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "scheduleType" TEXT NOT NULL,
    "timeOfDay" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "nextDueAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL,
    "snoozedUntil" DATETIME,
    "lastCompletedAt" DATETIME,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "MedicineReminder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReminderLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reminderId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "at" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReminderLog_reminderId_fkey" FOREIGN KEY ("reminderId") REFERENCES "MedicineReminder" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReminderLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Vaccination" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "vaccine" TEXT NOT NULL,
    "dueDate" TEXT,
    "givenDate" TEXT,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Vaccination_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PMSMAVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "scheduledDate" TEXT NOT NULL,
    "attendedDate" TEXT,
    "facility" TEXT,
    "status" TEXT NOT NULL,
    "findings" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "PMSMAVisit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ASHAVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "ashaId" TEXT NOT NULL,
    "visitDate" DATETIME NOT NULL,
    "visitType" TEXT NOT NULL,
    "observations" TEXT,
    "bpSystolic" INTEGER,
    "bpDiastolic" INTEGER,
    "weightKg" REAL,
    "hbGdl" REAL,
    "ifaTabletsGiven" INTEGER,
    "ifaAdherence" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "nextVisitDate" TEXT,
    "riskLevel" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "ASHAVisit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ASHAVisit_ashaId_fkey" FOREIGN KEY ("ashaId") REFERENCES "ASHAWorker" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Hospital" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "village" TEXT,
    "district" TEXT NOT NULL,
    "phone" TEXT,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "has24x7" BOOLEAN NOT NULL DEFAULT false,
    "hasBloodBank" BOOLEAN NOT NULL DEFAULT false,
    "hasCEmONC" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "ashaId" TEXT,
    "hospitalId" TEXT,
    "reason" TEXT NOT NULL,
    "urgency" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "referredAt" DATETIME NOT NULL,
    "outcome" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Referral_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Referral_ashaId_fkey" FOREIGN KEY ("ashaId") REFERENCES "ASHAWorker" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Referral_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EmergencyEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "emergencyType" TEXT NOT NULL DEFAULT 'GENERAL',
    "latitude" REAL,
    "longitude" REAL,
    "locationAccuracy" REAL,
    "locationAt" DATETIME,
    "triggeredAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL,
    "internetAvailable" BOOLEAN NOT NULL,
    "smsStatus" TEXT NOT NULL DEFAULT 'NONE',
    "pushStatus" TEXT NOT NULL DEFAULT 'NONE',
    "assignedAshaId" TEXT,
    "acknowledgedAt" DATETIME,
    "acknowledgedById" TEXT,
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    "resolutionNotes" TEXT,
    "cancelledReason" TEXT,
    "source" TEXT NOT NULL DEFAULT 'APP',
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmergencyEvent_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmergencyEvent_assignedAshaId_fkey" FOREIGN KEY ("assignedAshaId") REFERENCES "ASHAWorker" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EmergencyDeliveryAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "emergencyEventId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipientType" TEXT NOT NULL,
    "recipientRef" TEXT,
    "recipientPhoneMasked" TEXT,
    "status" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "providerMessageId" TEXT,
    "origin" TEXT NOT NULL,
    "nextRetryAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmergencyDeliveryAttempt_emergencyEventId_fkey" FOREIGN KEY ("emergencyEventId") REFERENCES "EmergencyEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" TEXT NOT NULL DEFAULT '{}',
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Message_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncQueue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "baseUpdatedAt" DATETIME,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT,
    "entityId" TEXT,
    "ip" TEXT,
    "metadata" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceToken_token_key" ON "DeviceToken"("token");

-- CreateIndex
CREATE INDEX "DeviceToken_userId_idx" ON "DeviceToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ASHAWorker_userId_key" ON "ASHAWorker"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ASHAWorker_ashaCode_key" ON "ASHAWorker"("ashaCode");

-- CreateIndex
CREATE INDEX "ASHAWorker_district_village_idx" ON "ASHAWorker"("district", "village");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_userId_key" ON "Patient"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_patientCode_key" ON "Patient"("patientCode");

-- CreateIndex
CREATE INDEX "Patient_assignedAshaId_idx" ON "Patient"("assignedAshaId");

-- CreateIndex
CREATE INDEX "Patient_district_village_idx" ON "Patient"("district", "village");

-- CreateIndex
CREATE INDEX "Patient_latestRiskLevel_idx" ON "Patient"("latestRiskLevel");

-- CreateIndex
CREATE INDEX "Patient_updatedAt_idx" ON "Patient"("updatedAt");

-- CreateIndex
CREATE INDEX "FamilyContact_patientId_idx" ON "FamilyContact"("patientId");

-- CreateIndex
CREATE INDEX "FamilyContact_updatedAt_idx" ON "FamilyContact"("updatedAt");

-- CreateIndex
CREATE INDEX "Pregnancy_patientId_status_idx" ON "Pregnancy"("patientId", "status");

-- CreateIndex
CREATE INDEX "Pregnancy_updatedAt_idx" ON "Pregnancy"("updatedAt");

-- CreateIndex
CREATE INDEX "HealthCheckin_patientId_recordedAt_idx" ON "HealthCheckin"("patientId", "recordedAt");

-- CreateIndex
CREATE INDEX "HealthCheckin_updatedAt_idx" ON "HealthCheckin"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SymptomReport_checkinId_code_key" ON "SymptomReport"("checkinId", "code");

-- CreateIndex
CREATE INDEX "HealthObservation_patientId_type_recordedAt_idx" ON "HealthObservation"("patientId", "type", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RiskAssessment_checkinId_key" ON "RiskAssessment"("checkinId");

-- CreateIndex
CREATE INDEX "RiskAssessment_patientId_assessedAt_idx" ON "RiskAssessment"("patientId", "assessedAt");

-- CreateIndex
CREATE INDEX "RiskAssessment_level_assessedAt_idx" ON "RiskAssessment"("level", "assessedAt");

-- CreateIndex
CREATE INDEX "ANCVisit_patientId_idx" ON "ANCVisit"("patientId");

-- CreateIndex
CREATE INDEX "ANCVisit_updatedAt_idx" ON "ANCVisit"("updatedAt");

-- CreateIndex
CREATE INDEX "MedicineReminder_patientId_status_idx" ON "MedicineReminder"("patientId", "status");

-- CreateIndex
CREATE INDEX "MedicineReminder_updatedAt_idx" ON "MedicineReminder"("updatedAt");

-- CreateIndex
CREATE INDEX "ReminderLog_patientId_at_idx" ON "ReminderLog"("patientId", "at");

-- CreateIndex
CREATE INDEX "ReminderLog_updatedAt_idx" ON "ReminderLog"("updatedAt");

-- CreateIndex
CREATE INDEX "Vaccination_patientId_idx" ON "Vaccination"("patientId");

-- CreateIndex
CREATE INDEX "Vaccination_updatedAt_idx" ON "Vaccination"("updatedAt");

-- CreateIndex
CREATE INDEX "PMSMAVisit_patientId_idx" ON "PMSMAVisit"("patientId");

-- CreateIndex
CREATE INDEX "PMSMAVisit_updatedAt_idx" ON "PMSMAVisit"("updatedAt");

-- CreateIndex
CREATE INDEX "ASHAVisit_patientId_visitDate_idx" ON "ASHAVisit"("patientId", "visitDate");

-- CreateIndex
CREATE INDEX "ASHAVisit_ashaId_nextVisitDate_idx" ON "ASHAVisit"("ashaId", "nextVisitDate");

-- CreateIndex
CREATE INDEX "ASHAVisit_updatedAt_idx" ON "ASHAVisit"("updatedAt");

-- CreateIndex
CREATE INDEX "Hospital_district_idx" ON "Hospital"("district");

-- CreateIndex
CREATE INDEX "Hospital_updatedAt_idx" ON "Hospital"("updatedAt");

-- CreateIndex
CREATE INDEX "Referral_patientId_idx" ON "Referral"("patientId");

-- CreateIndex
CREATE INDEX "Referral_updatedAt_idx" ON "Referral"("updatedAt");

-- CreateIndex
CREATE INDEX "EmergencyEvent_status_triggeredAt_idx" ON "EmergencyEvent"("status", "triggeredAt");

-- CreateIndex
CREATE INDEX "EmergencyEvent_assignedAshaId_status_idx" ON "EmergencyEvent"("assignedAshaId", "status");

-- CreateIndex
CREATE INDEX "EmergencyEvent_patientId_idx" ON "EmergencyEvent"("patientId");

-- CreateIndex
CREATE INDEX "EmergencyEvent_updatedAt_idx" ON "EmergencyEvent"("updatedAt");

-- CreateIndex
CREATE INDEX "EmergencyDeliveryAttempt_emergencyEventId_idx" ON "EmergencyDeliveryAttempt"("emergencyEventId");

-- CreateIndex
CREATE INDEX "EmergencyDeliveryAttempt_status_nextRetryAt_idx" ON "EmergencyDeliveryAttempt"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "EmergencyDeliveryAttempt_updatedAt_idx" ON "EmergencyDeliveryAttempt"("updatedAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_updatedAt_idx" ON "Notification"("updatedAt");

-- CreateIndex
CREATE INDEX "Message_patientId_sentAt_idx" ON "Message"("patientId", "sentAt");

-- CreateIndex
CREATE INDEX "Message_updatedAt_idx" ON "Message"("updatedAt");

-- CreateIndex
CREATE INDEX "SyncQueue_userId_receivedAt_idx" ON "SyncQueue"("userId", "receivedAt");

-- CreateIndex
CREATE INDEX "SyncQueue_status_idx" ON "SyncQueue"("status");

-- CreateIndex
CREATE INDEX "SyncQueue_entity_entityId_idx" ON "SyncQueue"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
