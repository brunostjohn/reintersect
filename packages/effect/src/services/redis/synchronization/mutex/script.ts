/** How many transition events a mutex stream retains. Readers only ever need the recent tail. */
export const MUTEX_EVENT_HISTORY = 64;

export const MUTEX_TRANSITION_SCRIPT = `
-- reintersect:redis-sync:mutex-transition:v2
local key = KEYS[1]
local action = ARGV[1]
local operationId = ARGV[2]
local unlockId = ARGV[3]
local acquisitionId = ARGV[4]
local nextUnlockId = ARGV[5]
local leaseMs = tonumber(ARGV[6])
local retentionMs = tonumber(ARGV[7])
local heldLeaseUntil = tonumber(ARGV[8])
local mailboxGeneration = ARGV[9]
local timestamp = redis.call("TIME")
local now = (tonumber(timestamp[1]) * 1000) + math.floor(tonumber(timestamp[2]) / 1000)
local entries = redis.call("XREVRANGE", key, "+", "-", "COUNT", 1)
local exists = #entries > 0
local state = {
  status = "unlocked",
  acquisitionId = cjson.null,
  unlockId = cjson.null,
  leaseUntil = cjson.null
}

if exists then
  local fields = entries[1][2]
  for index = 1, #fields, 2 do
    if fields[index] == "payload" then
      local decoded = cjson.decode(fields[index + 1])
      if decoded.state ~= nil then
        state = decoded.state
      end
    elseif fields[index] == "generation" then
      mailboxGeneration = fields[index + 1]
    end
  end
end

if state.status == "locked" and tonumber(state.leaseUntil) <= now then
  state = {
    status = "unlocked",
    acquisitionId = cjson.null,
    unlockId = cjson.null,
    leaseUntil = cjson.null
  }
end

local accepted = false
local reason = "not-owned"
local eventType = action
local append = action ~= "probe" and (exists or action == "acquire")
local owns = state.status == "locked"
  and state.unlockId == unlockId
  and (acquisitionId == "" or state.acquisitionId == acquisitionId)

if action == "acquire" then
  if state.status == "unlocked" then
    accepted = true
    reason = "acquired"
    state = {
      status = "locked",
      acquisitionId = acquisitionId,
      unlockId = unlockId,
      leaseUntil = now + leaseMs
    }
  else
    reason = "held"
  end
elseif action == "renew" then
  if owns then
    accepted = true
    reason = "renewed"
    state.leaseUntil = now + leaseMs
  end
elseif action == "pass" then
  if owns then
    accepted = true
    reason = "passed"
    state.unlockId = nextUnlockId
    state.leaseUntil = now + leaseMs
  end
elseif action == "release" then
  if state.status == "unlocked" then
    accepted = true
    reason = "unlocked"
    append = false
  elseif owns then
    accepted = true
    reason = "released"
    state = {
      status = "unlocked",
      acquisitionId = cjson.null,
      unlockId = cjson.null,
      leaseUntil = cjson.null
    }
  end
elseif action == "break" then
  accepted = true
  eventType = "release"
  if state.status == "unlocked" then
    reason = "unlocked"
    append = false
  else
    reason = "broken"
    state = {
      status = "unlocked",
      acquisitionId = cjson.null,
      unlockId = cjson.null,
      leaseUntil = cjson.null
    }
  end
elseif action == "break-held" then
  eventType = "release"
  if state.status == "unlocked" then
    accepted = true
    reason = "unlocked"
    append = false
  elseif state.acquisitionId == acquisitionId
    and state.unlockId == unlockId
    and tonumber(state.leaseUntil) == heldLeaseUntil then
    accepted = true
    reason = "broken"
    state = {
      status = "unlocked",
      acquisitionId = cjson.null,
      unlockId = cjson.null,
      leaseUntil = cjson.null
    }
  else
    reason = "held"
    append = false
  end
elseif action == "probe" then
  accepted = true
  reason = state.status
end

local event = {
  type = eventType,
  operationId = operationId,
  accepted = accepted,
  reason = reason,
  state = state
}

-- A held lock appends one entry per renewal, so the stream is capped: readers only ever need the
-- recent tail, and XREAD still resumes correctly from a cursor whose entry has been trimmed away.
if append then
  redis.call(
    "XADD",
    key,
    "MAXLEN",
    ${MUTEX_EVENT_HISTORY},
    "*",
    "generation",
    mailboxGeneration,
    "kind",
    "message",
    "payload",
    cjson.encode(event)
  )
end

-- "probe" is a read-only observation, so it must never extend the key's lifetime; otherwise a
-- polling isLocked() keeps a dead mutex's stream alive indefinitely.
if accepted and action ~= "probe" and state.status == "locked" then
  redis.call("PEXPIRE", key, leaseMs)
elseif accepted and eventType == "release" and exists then
  redis.call("PEXPIRE", key, retentionMs)
end

return cjson.encode({
  accepted = accepted,
  reason = reason,
  operationId = operationId,
  now = now,
  state = state
})
`;
