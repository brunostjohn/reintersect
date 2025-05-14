resource "cloudflare_dns_record" "dmarc" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "TXT"
  name    = "_dmarc"
  content = "v=DMARC1; p=none"
  ttl     = 60
}

