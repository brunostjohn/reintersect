resource "cloudflare_dns_record" "intercom_help_cname" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "help.reintersect.com"
  content = "custom.intercom.help"
  ttl     = 1
  proxied = true
}

resource "cloudflare_dns_record" "intercom_domainkey_cname" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "intercom._domainkey.reintersect.com"
  content = "a8394f8a-40e6-415e-838d-331ef14d9761.dkim.intercom.io"
  ttl     = 60
}

resource "cloudflare_dns_record" "intercom_outbound_cname" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "outbound.intercom.reintersect.com"
  content = "rp.reintersect-b7e6616191f9.intercom-mail.com"
  ttl     = 60
}

resource "aws_acm_certificate" "intercom_emails" {
  domain_name       = "athena.cdn.reintersect.com"
  validation_method = "DNS"
  provider          = aws.us-east-1

  tags = {
    Environment = "Prod"
    Service     = "Intercom"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "cloudflare_dns_record" "intercom_email_cert_validation" {
  zone_id = cloudflare_zone.reintersect.id
  for_each = {
    for dvo in aws_acm_certificate.intercom_emails.domain_validation_options : dvo.domain_name => {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
      ttl   = 60
    }
  }
  type = each.value.type
  # idiot level fix for the fact that aws adds a dot to the end of the name and content, cloudflare doesn't like that
  # and then this forever gets modified anytime you apply. it's annoying as shit
  name    = endswith(each.value.name, ".") ? substr(each.value.name, 0, length(each.value.name) - 1) : each.value.name
  content = endswith(each.value.value, ".") ? substr(each.value.value, 0, length(each.value.value) - 1) : each.value.value
  ttl     = 60
}

resource "aws_acm_certificate_validation" "intercom_emails" {
  certificate_arn         = aws_acm_certificate.intercom_emails.arn
  validation_record_fqdns = [for dvo in aws_acm_certificate.intercom_emails.domain_validation_options : dvo.resource_record_name]
  provider                = aws.us-east-1
}

resource "aws_cloudfront_distribution" "intercom_emails" {
  depends_on = [aws_acm_certificate.intercom_emails]

  origin {
    domain_name = "reintersect-b7e6616191f9.intercom-mail.com"
    origin_id   = "reintersect-b7e6616191f9.intercom-mail.com"

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    cached_methods = ["HEAD", "GET"]
    # CachingDisabled
    cache_policy_id = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
    # AllViewerExceptHostHeader
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac"

    allowed_methods        = ["HEAD", "GET"]
    viewer_protocol_policy = "redirect-to-https"
    target_origin_id       = "reintersect-b7e6616191f9.intercom-mail.com"
  }

  enabled         = true
  is_ipv6_enabled = true
  price_class     = "PriceClass_100"

  aliases = ["athena.cdn.reintersect.com"]

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate.intercom_emails.arn
    minimum_protocol_version = "TLSv1.2_2021"
    ssl_support_method       = "sni-only"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  provider = aws.us-east-1

  tags = {
    Environment = "Prod"
    Service     = "Intercom"
  }
}

resource "cloudflare_dns_record" "intercom_email_cname" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "athena.cdn.reintersect.com"
  content = aws_cloudfront_distribution.intercom_emails.domain_name
  ttl     = 60
}
