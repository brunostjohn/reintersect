resource "aws_s3_bucket" "apollo" {
  bucket   = "reintersect-apollo-production"
  provider = aws.eu-west-1

  tags = {
    Environment = "Prod"
    Service     = "Apollo"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "apollo" {
  bucket = aws_s3_bucket.apollo.id

  rule {
    id     = "abort_incomplete_multipart_upload"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  provider = aws.eu-west-1
}

resource "aws_s3_bucket_ownership_controls" "apollo" {
  bucket = aws_s3_bucket.apollo.id
  rule {
    object_ownership = "BucketOwnerPreferred"
  }
  provider = aws.eu-west-1
}

resource "aws_s3_bucket_acl" "apollo" {
  depends_on = [aws_s3_bucket_ownership_controls.apollo]

  bucket   = aws_s3_bucket.apollo.id
  acl      = "private"
  provider = aws.eu-west-1
}

resource "aws_s3_bucket_policy" "apollo" {
  bucket = aws_s3_bucket.apollo.id

  policy = jsonencode({
    Statement = [
      {
        Action = "s3:GetObject"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.apollo.arn
          }
        }
        Effect = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Resource = "${aws_s3_bucket.apollo.arn}/*"
        Sid      = "AllowCloudFrontServicePrincipalReadOnly"
      }
    ]
    Version = "2012-10-17"
  })
  provider = aws.eu-west-1
}

resource "aws_cloudfront_origin_access_control" "apollo" {
  name                              = "apollo-policy"
  description                       = "Allow CloudFront to access the Apollo bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
  provider                          = aws.us-east-1
}

resource "aws_cloudfront_distribution" "apollo" {
  depends_on = [aws_acm_certificate.apollo]
  origin {
    domain_name              = aws_s3_bucket.apollo.bucket_regional_domain_name
    origin_id                = aws_s3_bucket.apollo.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.apollo.id
  }

  default_cache_behavior {
    allowed_methods        = ["HEAD", "GET"]
    cached_methods         = ["HEAD", "GET"]
    target_origin_id       = aws_s3_bucket.apollo.bucket_regional_domain_name
    viewer_protocol_policy = "redirect-to-https"
    compress               = true

    # "Managed-CachingOptimized"
    cache_policy_id            = "658327ea-f89d-4fab-a63d-7e88639e58f6"
    origin_request_policy_id   = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"
    response_headers_policy_id = "5cc3b908-e619-4b99-88e5-2cf7f45965bd"
  }

  enabled         = true
  is_ipv6_enabled = true
  price_class     = "PriceClass_100"

  aliases = ["apollo.cdn.reintersect.com"]

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate.apollo.arn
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
    Service     = "Apollo"
  }
}

resource "cloudflare_dns_record" "apollo_cname" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "apollo.cdn.reintersect.com"
  content = aws_cloudfront_distribution.apollo.domain_name
  ttl     = 60
}

resource "aws_cloudfront_public_key" "apollo" {
  name = "apollo-public-key"
  # if there's no newline at the end, this will keep getting destroy modified
  encoded_key = "${nonsensitive(data.infisical_secrets.common_secrets.secrets["backend_signer_pubkey"].value)}\n"
  provider    = aws.us-east-1
}

resource "aws_cloudfront_key_group" "apollo" {
  depends_on = [aws_cloudfront_public_key.apollo]
  name       = "apollo-key-group"
  items      = [aws_cloudfront_public_key.apollo.id]
  provider   = aws.us-east-1
}
