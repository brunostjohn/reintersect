-- DropForeignKey
ALTER TABLE "OAuthConsent" DROP CONSTRAINT "OAuthConsent_clientId_fkey";

-- AddForeignKey
ALTER TABLE "OAuthConsent" ADD CONSTRAINT "OAuthConsent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "OAuthApplication"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;
