#!/bin/bash

GIT_HASH=$(git rev-parse --short HEAD)
cd ../../
docker build -t $ECR_REGISTRY/$ECR_REPOSITORY:latest -f apps/backend/Dockerfile --platform linux/amd64 --build-arg GIT_VERSION_HASH=$GIT_HASH .
docker push $ECR_REGISTRY/$ECR_REPOSITORY:latest
docker tag $ECR_REGISTRY/$ECR_REPOSITORY:latest $ECR_REGISTRY/$ECR_REPOSITORY:$GIT_HASH
docker push $ECR_REGISTRY/$ECR_REPOSITORY:$GIT_HASH
aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --force-new-deployment --region $AWS_REGION