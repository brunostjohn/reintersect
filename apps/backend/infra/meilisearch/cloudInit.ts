/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { meilisearchMasterKey } = await import("../secrets");

const meilisearchLogGroup = new aws.cloudwatch.LogGroup("MeilisearchLogGroup", {
  retentionInDays: 7,
});

export const MEILISEARCH_CLOUD_INIT = $interpolate`#cloud-config
package_update: true
package_upgrade: true

packages:
  - docker
  - amazon-ssm-agent

write_files:
  - path: /etc/sysctl.d/enabled_ipv4_forwarding.conf
    content: |
      net.ipv4.conf.all.forwarding=1
  - path: /tmp/docker-compose.yml
    content: |
      services:
        meilisearch:
          image: getmeili/meilisearch:v1.23.0
          container_name: meilisearch
          logging:
            driver: awslogs
            options:
              awslogs-group: ${meilisearchLogGroup.name}
              awslogs-region: ${aws.getRegionOutput().name}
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
            - MEILI_EXPERIMENTAL_DUMPLESS_UPGRADE=true
            - MEILI_MASTER_KEY=${meilisearchMasterKey.value}
          volumes:
            - /opt/meilisearch/data:/meili_data
          restart: always
          healthcheck:
            test: ["CMD", "curl", "-f", "http://localhost:80/health"]
            interval: 30s
            timeout: 10s
            retries: 3
            start_period: 40s

runcmd:
  - systemctl start docker
  - systemctl enable docker
  - systemctl start amazon-ssm-agent
  - systemctl enable amazon-ssm-agent
  - usermod -a -G docker ec2-user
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
  - mkdir -p /opt/meilisearch/data
  - chown -R ec2-user:ec2-user /opt/meilisearch
  - curl -L https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m) -o /usr/bin/docker-compose
  - chmod +x /usr/bin/docker-compose
  - cd /opt/meilisearch && docker-compose -f /tmp/docker-compose.yml up -d
`;
