resource "aws_db_subnet_group" "reintersect_db_subnet_group" {
  name       = "reintersect-db-subnet-group"
  subnet_ids = aws_subnet.db_subnet[*].id

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }

  provider = aws.eu-west-1
}

resource "aws_rds_cluster" "reintersect_db_cluster" {
  cluster_identifier           = "reintersect-db-cluster"
  engine                       = "aurora-postgresql"
  engine_mode                  = "provisioned"
  engine_version               = "16.8"
  database_name                = "reintersect"
  master_username              = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_db_username"].value)
  master_password              = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_db_password"].value)
  vpc_security_group_ids       = [aws_security_group.aurora.id]
  availability_zones           = ["eu-west-1a", "eu-west-1b", "eu-west-1c"]
  backup_retention_period      = 7
  performance_insights_enabled = true
  preferred_backup_window      = "00:00-03:00"
  preferred_maintenance_window = "wed:03:00-wed:06:00"

  db_subnet_group_name = aws_db_subnet_group.reintersect_db_subnet_group.name
  storage_encrypted    = true
  skip_final_snapshot  = true

  enabled_cloudwatch_logs_exports = [
    "iam-db-auth-error",
    "instance",
    "postgresql",
  ]

  serverlessv2_scaling_configuration {
    max_capacity = 2
    min_capacity = 0.5
  }

  lifecycle {
    create_before_destroy = true
  }

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }
  provider = aws.eu-west-1
}

resource "aws_rds_cluster_instance" "reintersect_db_cluster_instance" {
  cluster_identifier  = aws_rds_cluster.reintersect_db_cluster.id
  instance_class      = "db.serverless"
  engine              = aws_rds_cluster.reintersect_db_cluster.engine
  engine_version      = aws_rds_cluster.reintersect_db_cluster.engine_version
  publicly_accessible = true
  monitoring_interval = 60

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }
  provider = aws.eu-west-1
}

data "aws_iam_policy_document" "monitoring-rds-assume-role-policy" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["monitoring.rds.amazonaws.com"]
    }
  }

  provider = aws.eu-west-1
}

resource "aws_iam_role" "rds-enhanced-monitoring" {
  name_prefix        = "rds-enhanced-mon-reintersect-"
  assume_role_policy = data.aws_iam_policy_document.monitoring-rds-assume-role-policy.json

  tags = {
    Service     = "ReintersectAPI"
    Environment = "Production"
  }
  provider = aws.eu-west-1
}

resource "aws_iam_role_policy_attachment" "rds-enhanced-monitoring-policy-attach" {
  role       = aws_iam_role.rds-enhanced-monitoring.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"

  provider = aws.eu-west-1
}
