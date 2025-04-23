resource "aws_ecr_repository" "api" {
  name                 = "reintersect/backend"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}
