-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `role` ENUM('SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'VIEWER') NOT NULL DEFAULT 'SUPPORT',
    `avatarColor` VARCHAR(191) NOT NULL DEFAULT '#2e6f52',
    `slackUserId` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `tokenHash` VARCHAR(191) NOT NULL,
    `userAgent` TEXT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Session_tokenHash_key`(`tokenHash`),
    INDEX `Session_userId_idx`(`userId`),
    INDEX `Session_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Client` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `type` ENUM('CLIENT', 'PARTNER', 'PROSPECT') NOT NULL DEFAULT 'CLIENT',
    `stage` ENUM('CONTACT', 'CADRAGE', 'INTEGRATION', 'SANDBOX', 'RECETTE', 'PRODUCTION', 'SUSPENDED', 'LOST') NOT NULL DEFAULT 'CONTACT',
    `ownerId` VARCHAR(191) NULL,
    `groupId` VARCHAR(191) NULL,
    `whatsappGroup` VARCHAR(191) NULL,
    `contactName` VARCHAR(191) NULL,
    `contactEmail` VARCHAR(191) NULL,
    `contactPhone` VARCHAR(191) NULL,
    `technologies` JSON NULL,
    `satisfaction` ENUM('VERY_SATISFIED', 'SATISFIED', 'NEUTRAL', 'DISSATISFIED', 'CRITICAL') NULL,
    `lastContactAt` DATETIME(3) NULL,
    `nextAction` TEXT NULL,
    `nextActionAt` DATETIME(3) NULL,
    `portalToken` VARCHAR(191) NOT NULL,
    `portalEnabled` BOOLEAN NOT NULL DEFAULT false,
    `notes` TEXT NULL,
    `archivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Client_portalToken_key`(`portalToken`),
    INDEX `Client_ownerId_idx`(`ownerId`),
    INDEX `Client_groupId_idx`(`groupId`),
    INDEX `Client_stage_idx`(`stage`),
    INDEX `Client_lastContactAt_idx`(`lastContactAt`),
    INDEX `Client_archivedAt_idx`(`archivedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Contact` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `channel` ENUM('WHATSAPP', 'EMAIL', 'CALL', 'MEETING', 'OTHER') NOT NULL DEFAULT 'WHATSAPP',
    `occurredAt` DATETIME(3) NOT NULL,
    `summary` TEXT NOT NULL,
    `stageAfter` ENUM('CONTACT', 'CADRAGE', 'INTEGRATION', 'SANDBOX', 'RECETTE', 'PRODUCTION', 'SUSPENDED', 'LOST') NULL,
    `satisfactionAfter` ENUM('VERY_SATISFIED', 'SATISFIED', 'NEUTRAL', 'DISSATISFIED', 'CRITICAL') NULL,
    `nextAction` TEXT NULL,
    `nextActionAt` DATETIME(3) NULL,
    `source` ENUM('MANUAL', 'WHATSAPP_IMPORT', 'PORTAL') NOT NULL DEFAULT 'MANUAL',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Contact_clientId_occurredAt_idx`(`clientId`, `occurredAt`),
    INDEX `Contact_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Blocker` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `side` ENUM('BPAY', 'CLIENT', 'THIRD_PARTY') NOT NULL DEFAULT 'BPAY',
    `severity` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING_CLIENT', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `assigneeId` VARCHAR(191) NULL,
    `category` VARCHAR(191) NULL,
    `canonicalCategory` VARCHAR(191) NULL,
    `origin` ENUM('MANUAL', 'AI', 'PORTAL') NOT NULL DEFAULT 'MANUAL',
    `analysisId` VARCHAR(191) NULL,
    `openedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Blocker_clientId_status_idx`(`clientId`, `status`),
    INDEX `Blocker_assigneeId_idx`(`assigneeId`),
    INDEX `Blocker_canonicalCategory_idx`(`canonicalCategory`),
    INDEX `Blocker_analysisId_idx`(`analysisId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CadenceRule` (
    `stage` ENUM('CONTACT', 'CADRAGE', 'INTEGRATION', 'SANDBOX', 'RECETTE', 'PRODUCTION', 'SUSPENDED', 'LOST') NOT NULL,
    `maxSilenceDays` INTEGER NOT NULL,
    `escalateAfterHrs` INTEGER NOT NULL DEFAULT 48,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`stage`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FollowUpTask` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `assigneeId` VARCHAR(191) NULL,
    `reason` ENUM('SILENCE_SLA', 'NEXT_ACTION_DUE', 'MANUAL') NOT NULL DEFAULT 'SILENCE_SLA',
    `detail` TEXT NULL,
    `dueAt` DATETIME(3) NOT NULL,
    `status` ENUM('OPEN', 'DONE', 'ESCALATED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `escalatedAt` DATETIME(3) NULL,
    `escalatedToId` VARCHAR(191) NULL,
    `completedAt` DATETIME(3) NULL,
    `closedByContactId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `FollowUpTask_assigneeId_status_idx`(`assigneeId`, `status`),
    INDEX `FollowUpTask_clientId_status_idx`(`clientId`, `status`),
    INDEX `FollowUpTask_dueAt_idx`(`dueAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MilestoneTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `stage` ENUM('CONTACT', 'CADRAGE', 'INTEGRATION', 'SANDBOX', 'RECETTE', 'PRODUCTION', 'SUSPENDED', 'LOST') NOT NULL,
    `position` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `MilestoneTemplate_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClientMilestone` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'DONE', 'BLOCKED') NOT NULL DEFAULT 'PENDING',
    `doneAt` DATETIME(3) NULL,
    `doneBy` ENUM('TEAM', 'CLIENT') NULL,
    `note` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ClientMilestone_clientId_idx`(`clientId`),
    UNIQUE INDEX `ClientMilestone_clientId_templateId_key`(`clientId`, `templateId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WhatsappImport` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `uploadedById` VARCHAR(191) NULL,
    `fileName` VARCHAR(191) NOT NULL,
    `rawText` LONGTEXT NOT NULL,
    `messageCount` INTEGER NOT NULL DEFAULT 0,
    `firstMessageAt` DATETIME(3) NULL,
    `lastMessageAt` DATETIME(3) NULL,
    `lastMessageHash` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WhatsappImport_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AiAnalysis` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NULL,
    `importId` VARCHAR(191) NULL,
    `kind` ENUM('IMPORT_ANALYSIS', 'RELANCE_DRAFT', 'PRODUCT_FRICTION') NOT NULL,
    `status` ENUM('PENDING', 'RUNNING', 'DONE', 'ERROR') NOT NULL DEFAULT 'PENDING',
    `model` VARCHAR(191) NULL,
    `inputTokens` INTEGER NULL,
    `outputTokens` INTEGER NULL,
    `result` JSON NULL,
    `error` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,

    INDEX `AiAnalysis_clientId_kind_idx`(`clientId`, `kind`),
    INDEX `AiAnalysis_importId_idx`(`importId`),
    INDEX `AiAnalysis_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SatisfactionResponse` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `score` INTEGER NOT NULL,
    `comment` TEXT NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SatisfactionResponse_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ActivityLog` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `clientId` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `meta` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ActivityLog_clientId_createdAt_idx`(`clientId`, `createdAt`),
    INDEX `ActivityLog_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppSetting` (
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    `updatedBy` VARCHAR(191) NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ChannelConnection` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('SLACK', 'EMAIL', 'MESSENGER') NOT NULL,
    `status` ENUM('DISABLED', 'ACTIVE', 'ERROR') NOT NULL DEFAULT 'DISABLED',
    `credentials` TEXT NOT NULL,
    `config` JSON NULL,
    `lastError` TEXT NULL,
    `lastUsedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ChannelConnection_type_key`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PushSubscription` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `endpoint` VARCHAR(512) NOT NULL,
    `p256dh` VARCHAR(191) NOT NULL,
    `auth` VARCHAR(191) NOT NULL,
    `userAgent` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastUsedAt` DATETIME(3) NULL,
    `expiredAt` DATETIME(3) NULL,

    UNIQUE INDEX `PushSubscription_endpoint_key`(`endpoint`),
    INDEX `PushSubscription_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserGroup` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `color` VARCHAR(191) NOT NULL DEFAULT '#2e6f52',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `UserGroup_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserGroupMember` (
    `groupId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `isLead` BOOLEAN NOT NULL DEFAULT false,
    `addedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `UserGroupMember_userId_idx`(`userId`),
    PRIMARY KEY (`groupId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClientMerchant` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `merchantId` INTEGER NOT NULL,
    `label` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ClientMerchant_merchantId_key`(`merchantId`),
    INDEX `ClientMerchant_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProactiveAlert` (
    `id` VARCHAR(191) NOT NULL,
    `kind` ENUM('STUCK_TRANSACTIONS', 'FAILURE_RATE_SPIKE', 'PROVIDER_OUTAGE', 'MISSING_CALLBACK_URL', 'CALLBACK_NOT_DELIVERED') NOT NULL,
    `severity` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    `signature` VARCHAR(191) NOT NULL,
    `detectedOn` DATE NOT NULL,
    `merchantId` INTEGER NULL,
    `merchantName` VARCHAR(191) NULL,
    `clientId` VARCHAR(191) NULL,
    `title` VARCHAR(191) NOT NULL,
    `facts` JSON NOT NULL,
    `draftMessage` TEXT NULL,
    `status` ENUM('NEW', 'ACKNOWLEDGED', 'MESSAGE_SENT', 'DISMISSED') NOT NULL DEFAULT 'NEW',
    `handledById` VARCHAR(191) NULL,
    `sentAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProactiveAlert_status_severity_idx`(`status`, `severity`),
    INDEX `ProactiveAlert_clientId_idx`(`clientId`),
    INDEX `ProactiveAlert_detectedOn_idx`(`detectedOn`),
    UNIQUE INDEX `ProactiveAlert_signature_detectedOn_key`(`signature`, `detectedOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MerchantDaily` (
    `merchantId` INTEGER NOT NULL,
    `day` DATE NOT NULL,
    `provider` VARCHAR(60) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `transactions` INTEGER NOT NULL DEFAULT 0,
    `successes` INTEGER NOT NULL DEFAULT 0,
    `failures` INTEGER NOT NULL DEFAULT 0,
    `pending` INTEGER NOT NULL DEFAULT 0,
    `volume` DOUBLE NOT NULL DEFAULT 0,
    `commission` DOUBLE NOT NULL DEFAULT 0,
    `commissionLost` DOUBLE NOT NULL DEFAULT 0,
    `zeroRateSuccesses` INTEGER NOT NULL DEFAULT 0,
    `syncedAt` DATETIME(3) NOT NULL,

    INDEX `MerchantDaily_day_idx`(`day`),
    INDEX `MerchantDaily_merchantId_day_idx`(`merchantId`, `day`),
    PRIMARY KEY (`merchantId`, `day`, `provider`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Client` ADD CONSTRAINT `Client_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Client` ADD CONSTRAINT `Client_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `UserGroup`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Contact` ADD CONSTRAINT `Contact_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Contact` ADD CONSTRAINT `Contact_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Blocker` ADD CONSTRAINT `Blocker_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Blocker` ADD CONSTRAINT `Blocker_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Blocker` ADD CONSTRAINT `Blocker_analysisId_fkey` FOREIGN KEY (`analysisId`) REFERENCES `AiAnalysis`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FollowUpTask` ADD CONSTRAINT `FollowUpTask_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FollowUpTask` ADD CONSTRAINT `FollowUpTask_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FollowUpTask` ADD CONSTRAINT `FollowUpTask_escalatedToId_fkey` FOREIGN KEY (`escalatedToId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FollowUpTask` ADD CONSTRAINT `FollowUpTask_closedByContactId_fkey` FOREIGN KEY (`closedByContactId`) REFERENCES `Contact`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientMilestone` ADD CONSTRAINT `ClientMilestone_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientMilestone` ADD CONSTRAINT `ClientMilestone_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `MilestoneTemplate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WhatsappImport` ADD CONSTRAINT `WhatsappImport_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WhatsappImport` ADD CONSTRAINT `WhatsappImport_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AiAnalysis` ADD CONSTRAINT `AiAnalysis_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AiAnalysis` ADD CONSTRAINT `AiAnalysis_importId_fkey` FOREIGN KEY (`importId`) REFERENCES `WhatsappImport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SatisfactionResponse` ADD CONSTRAINT `SatisfactionResponse_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ActivityLog` ADD CONSTRAINT `ActivityLog_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ActivityLog` ADD CONSTRAINT `ActivityLog_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PushSubscription` ADD CONSTRAINT `PushSubscription_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserGroupMember` ADD CONSTRAINT `UserGroupMember_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `UserGroup`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserGroupMember` ADD CONSTRAINT `UserGroupMember_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientMerchant` ADD CONSTRAINT `ClientMerchant_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProactiveAlert` ADD CONSTRAINT `ProactiveAlert_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
