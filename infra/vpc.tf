# resource "aws_vpc" "api" {
#   cidr_block           = "172.31.0.0/16"
#   enable_dns_hostnames = true
#   enable_dns_support   = true
#   provider             = aws.eu-west-1
# }

# resource "aws_subnet" "api-eu-west-1a" {
#   vpc_id                  = aws_vpc.api.id
#   map_public_ip_on_launch = true
#   provider                = aws.eu-west-1
#   cidr_block              = "172.31.32.0/20"
# }

# resource "aws_subnet" "api-eu-west-1b" {
#   vpc_id                  = aws_vpc.api.id
#   map_public_ip_on_launch = true
#   provider                = aws.eu-west-1
#   cidr_block              = "172.31.0.0/20"
# }

# resource "aws_subnet" "api-eu-west-1c" {
#   vpc_id                  = aws_vpc.api.id
#   map_public_ip_on_launch = true
#   provider                = aws.eu-west-1
#   cidr_block              = "172.31.16.0/20"
# }

# resource "aws_internet_gateway" "api" {
#   vpc_id   = aws_vpc.api.id
#   provider = aws.eu-west-1
# }

# resource "aws_route_table" "api" {
#   vpc_id   = aws_vpc.api.id
#   provider = aws.eu-west-1

#   route {
#     cidr_block = "0.0.0.0/0"
#     gateway_id = aws_internet_gateway.api.id
#   }
# }
