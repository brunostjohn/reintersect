#!/bin/bash

GIT_HASH=$(git rev-parse --short HEAD)
cd ../../
docker build -t $ECR_REGISTRY/$ECR_REPOSITORY:latest -f apps/backend/Dockerfile --platform linux/amd64 --build-arg GIT_VERSION_HASH=$GIT_HASH --build-arg INFISICAL_CLIENT_ID=$INFISICAL_CLIENT_ID --build-arg INFISICAL_CLIENT_SECRET=$INFISICAL_CLIENT_SECRET --build-arg INFISICAL_PROJECT_ID=$INFISICAL_PROJECT_ID --build-arg APP_ENV=production .
docker push $ECR_REGISTRY/$ECR_REPOSITORY:latest
docker tag $ECR_REGISTRY/$ECR_REPOSITORY:latest $ECR_REGISTRY/$ECR_REPOSITORY:$GIT_HASH
docker push $ECR_REGISTRY/$ECR_REPOSITORY:$GIT_HASH
aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --region $AWS_REGION --output text --force-new-deployment
aws ecs wait services-stable --cluster $ECS_CLUSTER --services $ECS_SERVICE --region $AWS_REGION