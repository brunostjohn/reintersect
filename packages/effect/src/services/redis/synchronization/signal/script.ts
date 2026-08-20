export const SIGNAL_TRANSITION_SCRIPT = `
-- reintersect:redis-sync:signal-transition:v1
local key = KEYS[1]
local action = ARGV[1]
local requestedOperationId = ARGV[2]
local requestedGeneration = ARGV[3]
local receiverId = ARGV[4]
local ackWindowMs = tonumber(ARGV[5])
local signalTtlMs = tonumber(ARGV[6])
local retentionMs = tonumber(ARGV[7])
local mailboxGeneration = ARGV[8]
local timestamp = redis.call("TIME")
local now = (tonumber(timestamp[1]) * 1000) + math.floor(tonumber(timestamp[2]) / 1000)
local entries = redis.call("XRANGE", key, "-", "+")
local canonicalOperationId = nil
local canonicalGeneration = nil
local deadline = now
local acknowledged = false
local completed = false

for entryIndex = 1, #entries do
  local fields = entries[entryIndex][2]
  local kind = nil
  local payload = nil
  for fieldIndex = 1, #fields, 2 do
    if fields[fieldIndex] == "kind" then
      kind = fields[fieldIndex + 1]
    elseif fields[fieldIndex] == "payload" then
      payload = fields[fieldIndex + 1]
    elseif fields[fieldIndex] == "generation" then
      mailboxGeneration = fields[fieldIndex + 1]
    end
  end
  if kind == "message" and payload ~= nil then
    local decodedOk, event = pcall(cjson.decode, payload)
    if decodedOk and event.type == "signal" and canonicalOperationId == nil then
      canonicalOperationId = event.operationId
      canonicalGeneration = event.generation
      deadline = event.deadline
    elseif decodedOk and event.type == "ack" then
      acknowledged = true
    elseif decodedOk and event.type == "complete" then
      completed = true
    end
  end
end

local function result(status)
  return cjson.encode({
    status = status,
    operationId = canonicalOperationId or requestedOperationId,
    generation = canonicalGeneration or requestedGeneration,
    deadline = deadline,
    now = now,
    acknowledged = acknowledged,
    completed = completed
  })
end

if action == "signal" then
  if canonicalOperationId == nil then
    canonicalOperationId = requestedOperationId
    canonicalGeneration = requestedGeneration
    deadline = now + ackWindowMs
    local event = {
      type = "signal",
      operationId = canonicalOperationId,
      generation = canonicalGeneration,
      deadline = deadline
    }
    redis.call(
      "XADD",
      key,
      "*",
      "generation",
      mailboxGeneration,
      "kind",
      "message",
      "payload",
      cjson.encode(event)
    )
    redis.call("PEXPIRE", key, signalTtlMs)
    return result("created")
  end
  return result("existing")
end

if canonicalOperationId == nil
  or canonicalOperationId ~= requestedOperationId
  or canonicalGeneration ~= requestedGeneration then
  return result("missing")
end

if action == "complete" then
  if not completed then
    completed = true
    local event = {
      type = "complete",
      operationId = canonicalOperationId,
      generation = canonicalGeneration
    }
    redis.call(
      "XADD",
      key,
      "*",
      "generation",
      mailboxGeneration,
      "kind",
      "message",
      "payload",
      cjson.encode(event)
    )
    redis.call("PEXPIRE", key, retentionMs)
  end
  return result("completed")
end

if completed then
  return result("completed")
end

if now >= deadline then
  completed = true
  local event = {
    type = "complete",
    operationId = canonicalOperationId,
    generation = canonicalGeneration
  }
  redis.call(
    "XADD",
    key,
    "*",
    "generation",
    mailboxGeneration,
    "kind",
    "message",
    "payload",
    cjson.encode(event)
  )
  redis.call("PEXPIRE", key, retentionMs)
  return result("completed")
end

if acknowledged then
  return result("already-acked")
end

acknowledged = true
completed = true
local ack = {
  type = "ack",
  operationId = canonicalOperationId,
  generation = canonicalGeneration,
  receiverId = receiverId
}
local completion = {
  type = "complete",
  operationId = canonicalOperationId,
  generation = canonicalGeneration
}
redis.call(
  "XADD",
  key,
  "*",
  "generation",
  mailboxGeneration,
  "kind",
  "message",
  "payload",
  cjson.encode(ack)
)
redis.call(
  "XADD",
  key,
  "*",
  "generation",
  mailboxGeneration,
  "kind",
  "message",
  "payload",
  cjson.encode(completion)
)
redis.call("PEXPIRE", key, retentionMs)
return result("acked")
`;
