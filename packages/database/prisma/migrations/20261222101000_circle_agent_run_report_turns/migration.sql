SET LOCAL lock_timeout = '5s';

-- db-object CircleAgentTurn_requester_check sha256:43742d5fbadbc1a7eb40c9f796e192480bfbf8f679506b536d251db99688ca4b
ALTER TABLE "CircleAgentTurn" DROP CONSTRAINT IF EXISTS "CircleAgentTurn_requester_check";
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_requester_check" CHECK (("trigger" IN ('explicit', 'implicit', 'checkBack', 'runReport')) = ("triggeredByMemberId" IS NOT NULL));
