resource "aws_s3_bucket" "apollo" {
  bucket   = "reintersect-apollo"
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

    forwarded_values {
      query_string = false

      cookies {
        forward = "none"
      }
    }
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
}
