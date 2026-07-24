CREATE TABLE "UserWebPushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "keysAuth" TEXT NOT NULL,
    "keysP256dh" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserWebPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserWebPushSubscription_endpoint_key"
ON "UserWebPushSubscription"("endpoint");

CREATE INDEX "UserWebPushSubscription_userId_idx"
ON "UserWebPushSubscription"("userId");

ALTER TABLE "UserWebPushSubscription"
ADD CONSTRAINT "UserWebPushSubscription_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "user"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
