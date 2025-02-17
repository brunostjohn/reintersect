resource "aws_acm_certificate" "apollo" {
  domain_name       = "apollo.cdn.reintersect.com"
  validation_method = "DNS"
  provider          = aws.us-east-1
}

resource "aws_acm_certificate" "api" {
  domain_name       = "api.reintersect.com"
  validation_method = "DNS"
  provider          = aws.eu-west-1
}
