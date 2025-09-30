-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('NewCirclePost', 'NewPostReply');

-- AlterTable
ALTER TABLE "public"."organization" ADD COLUMN     "emailDomain" TEXT,
ADD COLUMN     "letUsersJoinByDomain" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "public"."Notification" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "isSnoozed" BOOLEAN NOT NULL DEFAULT false,
    "snoozedUntil" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3)[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "readAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "avatar" TEXT,
    "primaryActionLabel" TEXT,
    "primaryActionIsCompleted" BOOLEAN NOT NULL DEFAULT false,
    "primaryActionUrl" TEXT,
    "secondaryActionLabel" TEXT,
    "secondaryActionIsCompleted" BOOLEAN NOT NULL DEFAULT false,
    "secondaryActionUrl" TEXT,
    "tags" TEXT[],
    "data" JSONB NOT NULL,
    "redirectUrl" TEXT,
    "notificationType" TEXT NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."OAuthApplication" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecret" TEXT,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "redirectURLs" TEXT NOT NULL,
    "metadata" TEXT,
    "type" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."OAuthAccessToken" (
    "id" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."OAuthConsent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "scopes" TEXT NOT NULL,
    "consentGiven" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_id_idx" ON "public"."Notification"("id");

-- CreateIndex
CREATE INDEX "Notification_memberId_idx" ON "public"."Notification"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthApplication_id_key" ON "public"."OAuthApplication"("id");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthApplication_clientId_key" ON "public"."OAuthApplication"("clientId");

-- CreateIndex
CREATE INDEX "OAuthApplication_id_idx" ON "public"."OAuthApplication"("id");

-- CreateIndex
CREATE INDEX "OAuthApplication_clientId_idx" ON "public"."OAuthApplication"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthAccessToken_accessToken_key" ON "public"."OAuthAccessToken"("accessToken");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthAccessToken_refreshToken_key" ON "public"."OAuthAccessToken"("refreshToken");

-- CreateIndex
CREATE INDEX "OAuthAccessToken_id_idx" ON "public"."OAuthAccessToken"("id");

-- CreateIndex
CREATE INDEX "OAuthAccessToken_clientId_idx" ON "public"."OAuthAccessToken"("clientId");

-- CreateIndex
CREATE INDEX "OAuthAccessToken_userId_idx" ON "public"."OAuthAccessToken"("userId");

-- CreateIndex
CREATE INDEX "OAuthConsent_userId_idx" ON "public"."OAuthConsent"("userId");

-- CreateIndex
CREATE INDEX "OAuthConsent_clientId_idx" ON "public"."OAuthConsent"("clientId");

-- CreateIndex
CREATE INDEX "OAuthConsent_id_idx" ON "public"."OAuthConsent"("id");

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "public"."member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OAuthApplication" ADD CONSTRAINT "OAuthApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OAuthAccessToken" ADD CONSTRAINT "OAuthAccessToken_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."OAuthApplication"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OAuthAccessToken" ADD CONSTRAINT "OAuthAccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OAuthConsent" ADD CONSTRAINT "OAuthConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."OAuthConsent" ADD CONSTRAINT "OAuthConsent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."OAuthApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
