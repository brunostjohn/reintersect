terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "5.92.0"
    }

    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "5.3.0"
    }

    infisical = {
      version = "0.15.1"
      source  = "infisical/infisical"
    }
  }

  backend "s3" {
    bucket = "reintersect-tfstate"
    key    = "terraform.tfstate"
    region = "eu-west-1"
  }
}

provider "infisical" {
  auth = {
    universal = {
      client_id     = var.infisical_client_id
      client_secret = var.infisical_client_secret
    }
  }
}

data "infisical_secrets" "common_secrets" {
  env_slug     = "dev"
  workspace_id = var.infisical_workspace_id
  folder_path  = "/"
}

provider "aws" {
  access_key = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_access_key_id"].value)
  secret_key = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_secret_access_key"].value)
  region     = "eu-west-1"
  alias      = "eu-west-1"
}

provider "aws" {
  access_key = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_access_key_id"].value)
  secret_key = nonsensitive(data.infisical_secrets.common_secrets.secrets["aws_secret_access_key"].value)
  region     = "us-east-1"
  alias      = "us-east-1"
}

provider "cloudflare" {
  api_token = nonsensitive(data.infisical_secrets.common_secrets.secrets["cloudflare_api_token"].value)
}
