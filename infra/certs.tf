resource "aws_acm_certificate" "apollo" {
  domain_name       = "apollo.cdn.reintersect.com"
  validation_method = "DNS"
  provider          = aws.us-east-1

  tags = {
    Environment = "Prod"
    Service     = "Apollo"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "cloudflare_dns_record" "apollo_cert_validation" {
  zone_id = cloudflare_zone.reintersect.id
  for_each = {
    for dvo in aws_acm_certificate.apollo.domain_validation_options : dvo.domain_name => {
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

resource "aws_acm_certificate_validation" "apollo" {
  certificate_arn         = aws_acm_certificate.apollo.arn
  validation_record_fqdns = [for dvo in aws_acm_certificate.apollo.domain_validation_options : dvo.resource_record_name]
  provider                = aws.us-east-1
}

resource "aws_acm_certificate" "api" {
  domain_name       = "api.reintersect.com"
  validation_method = "DNS"
  provider          = aws.eu-west-1

  tags = {
    Environment = "Prod"
    Service     = "API"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "cloudflare_dns_record" "api_cert_validation" {
  zone_id = cloudflare_zone.reintersect.id
  for_each = {
    for dvo in aws_acm_certificate.api.domain_validation_options : dvo.domain_name => {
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

resource "aws_acm_certificate_validation" "api" {
  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for dvo in aws_acm_certificate.api.domain_validation_options : dvo.resource_record_name]
  provider                = aws.eu-west-1
}
