-- Normalize existing waitlist emails to lowercase
UPDATE "waitlist" SET "email" = LOWER("email");
