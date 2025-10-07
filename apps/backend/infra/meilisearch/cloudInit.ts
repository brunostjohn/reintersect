/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { meilisearchMasterKey } = await import("../secrets");

export const MEILISEARCH_CLOUD_INIT = $interpolate`#cloud-config
package_update: true
package_upgrade: true

packages:
  - docker
  - docker-compose
  - amazon-ssm-agent

runcmd:
  # Start and enable Docker service
  - systemctl start docker
  - systemctl enable docker
  
  # Start and enable Amazon SSM Agent
  - systemctl start amazon-ssm-agent
  - systemctl enable amazon-ssm-agent
  
  # Add ec2-user to docker group
  - usermod -a -G docker ec2-user
  
  # Format and mount the EBS block device (/dev/xvdb) - only format if not already formatted
  - |
    if ! blkid /dev/xvdb; then
      echo "Formatting /dev/xvdb as it appears to be unformatted"
      mkfs.ext4 /dev/xvdb
    else
      echo "/dev/xvdb is already formatted, skipping format step"
    fi
  - mkdir -p /opt/meilisearch
  - mount /dev/xvdb /opt/meilisearch
  - |
    # Only add to fstab if not already present
    if ! grep -q "/dev/xvdb /opt/meilisearch" /etc/fstab; then
      echo '/dev/xvdb /opt/meilisearch ext4 defaults,nofail 0 2' >> /etc/fstab
    fi
  
  # Create meilisearch data directory on the mounted volume
  - mkdir -p /opt/meilisearch/data
  - cd /opt/meilisearch
  
  # Create docker-compose.yml for meilisearch
  - |
    cat > docker-compose.yml << 'EOF'
    services:
      meilisearch:
        image: getmeili/meilisearch:v1.16
        container_name: meilisearch
        ports:
          - "80:80"
        environment:
          - MEILI_ENV=production
          - MEILI_HTTP_ADDR=0.0.0.0:80
          - MEILI_DB_PATH=/meili_data
          - MEILI_DUMP_DIR=/meili_data/dumps
          - MEILI_SNAPSHOT_DIR=/meili_data/snapshots
          - MEILI_MAX_INDEXING_MEMORY=2GB
          - MEILI_MAX_INDEXING_THREADS=4
          - MEILI_EXPERIMENTAL_LOGS_MODE=json
          - MEILI_NO_ANALYTICS=true
          - MEILI_MASTER_KEY=${meilisearchMasterKey.value}
        volumes:
          - /opt/meilisearch/data:/meili_data
        restart: unless-stopped
        healthcheck:
          test: ["CMD", "curl", "-f", "http://localhost:80/health"]
          interval: 30s
          timeout: 10s
          retries: 3
          start_period: 40s
    EOF
  
  # Create environment file for meilisearch master key
  - |
    cat > .env << 'EOF'
    MEILISEARCH_MASTER_KEY=${meilisearchMasterKey.value}
    EOF
  
  # Set proper permissions
  - chown -R ec2-user:ec2-user /opt/meilisearch
  - chmod 600 /opt/meilisearch/.env
  
  # Pull meilisearch image
  - docker pull getmeili/meilisearch:v1.16
  
  # Start meilisearch with docker-compose
  - cd /opt/meilisearch && docker-compose up -d
  
  # Wait for meilisearch to be ready
  - sleep 30
  
  # Verify meilisearch is running
  - docker ps | grep meilisearch
  - curl -f http://localhost:80/health || echo "Meilisearch health check failed"

final_message: "Meilisearch setup completed successfully!"
`;
