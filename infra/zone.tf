resource "cloudflare_zone" "reintersect" {
  name = "reintersect.com"
  account = {
    id = nonsensitive(data.infisical_secrets.common_secrets.secrets["cloudflare_account_id"].value)
  }
}
