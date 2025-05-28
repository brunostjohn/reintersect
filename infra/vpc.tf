resource "aws_vpc" "api" {
  cidr_block           = "172.31.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_subnet" "api-public" {
  count                   = 2
  cidr_block              = cidrsubnet(aws_vpc.api.cidr_block, 8, count.index)
  availability_zone       = ["eu-west-1a", "eu-west-1b"][count.index]
  vpc_id                  = aws_vpc.api.id
  map_public_ip_on_launch = true

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_subnet" "db_subnet" {
  count                   = 2
  cidr_block              = cidrsubnet(aws_vpc.api.cidr_block, 8, count.index + 100)
  vpc_id                  = aws_vpc.api.id
  availability_zone       = ["eu-west-1a", "eu-west-1b"][count.index]
  map_public_ip_on_launch = true

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_subnet" "elasticache_subnet" {
  count                   = 2
  cidr_block              = cidrsubnet(aws_vpc.api.cidr_block, 8, count.index + 200)
  vpc_id                  = aws_vpc.api.id
  availability_zone       = ["eu-west-1a", "eu-west-1b"][count.index]
  map_public_ip_on_launch = true

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_internet_gateway" "gw" {
  vpc_id = aws_vpc.api.id

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_route" "internet_access" {
  route_table_id         = aws_vpc.api.main_route_table_id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.gw.id

  provider = aws.eu-west-1
}

resource "aws_eip" "gw" {
  count      = 2
  domain     = "vpc"
  depends_on = [aws_internet_gateway.gw]

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

