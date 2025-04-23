resource "aws_alb" "main" {
  name            = "api-prod-load-balancer"
  subnets         = aws_subnet.api-public.*.id
  security_groups = [aws_security_group.lb.id]

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_alb_target_group" "app" {
  name        = "api-prod-target-group"
  port        = 3000
  protocol    = "HTTP"
  vpc_id      = aws_vpc.api.id
  target_type = "ip"

  health_check {
    healthy_threshold   = "3"
    interval            = "30"
    protocol            = "HTTP"
    matcher             = "200"
    timeout             = "3"
    path                = "/healthz"
    unhealthy_threshold = "2"
  }

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_alb_listener" "front_end" {
  load_balancer_arn = aws_alb.main.id
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = aws_acm_certificate.api.arn

  default_action {
    target_group_arn = aws_alb_target_group.app.id
    type             = "forward"
  }

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "cloudflare_dns_record" "api_alb" {
  zone_id = cloudflare_zone.reintersect.id
  type    = "CNAME"
  name    = "api.reintersect.com"
  content = aws_alb.main.dns_name
  ttl     = 60
}
