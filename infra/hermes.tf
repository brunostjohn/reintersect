# resource "cloudflare_r2_bucket" "hermes" {
#   account_id    = nonsensitive(data.infisical_secrets.common_secrets.secrets["cloudflare_account_id"].value)
#   name          = "hermes"
#   location      = "weur"
#   storage_class = "Standard"
# }

# resource "cloudflare_r2_custom_domain" "hermes" {
#   account_id  = nonsensitive(data.infisical_secrets.common_secrets.secrets["cloudflare_account_id"].value)
#   bucket_name = cloudflare_r2_bucket.hermes.id
#   domain      = "hermes.cdn.reintersect.com"
#   enabled     = true
#   zone_id     = cloudflare_zone.reintersect.id
#   min_tls     = "1.2"
# }
