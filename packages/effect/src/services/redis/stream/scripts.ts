export const REDIS_STREAM_MAILBOX_APPEND_SCRIPT = `-- reintersect:redis-stream-mailbox:append:v1
local latest = redis.call("XREVRANGE", KEYS[1], "+", "-", "COUNT", 1)
local generation = ARGV[3]

if #latest > 0 then
  local fields = latest[1][2]

  for index = 1, #fields, 2 do
    if fields[index] == "kind" and fields[index + 1] == "terminal" then
      return 0
    elseif fields[index] == "generation" then
      generation = fields[index + 1]
    end
  end
end

redis.call(
  "XADD",
  KEYS[1],
  "*",
  "generation",
  generation,
  "kind",
  ARGV[1],
  "payload",
  ARGV[2]
)
return 1`;
