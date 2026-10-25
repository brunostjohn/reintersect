-- CreateEnum
CREATE TYPE "PersonKind" AS ENUM ('member', 'external');

-- CreateEnum
CREATE TYPE "VoiceResolution" AS ENUM ('pending', 'auto', 'confirmed', 'labeled', 'unknown');

-- CreateEnum
CREATE TYPE "VoiceChannel" AS ENUM ('memo', 'personal', 'room');

-- CreateEnum
CREATE TYPE "VoiceprintSource" AS ENUM ('memo', 'meeting', 'label', 'auto');

-- CreateEnum
CREATE TYPE "VoiceMemoStatus" AS ENUM ('pending', 'transcribing', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "PersonItemSource" AS ENUM ('call', 'memo', 'message');

-- CreateEnum
CREATE TYPE "PersonItemResolution" AS ENUM ('answered', 'relayed', 'manual', 'dismissed');

-- CreateEnum
CREATE TYPE "PersonPromiseStatus" AS ENUM ('open', 'kept', 'dropped');

-- CreateEnum
CREATE TYPE "PersonMergeReason" AS ENUM ('email', 'name', 'voice');

-- CreateEnum
CREATE TYPE "CallOrigin" AS ENUM ('call', 'room');

-- AlterEnum
ALTER TYPE "CallParticipantKind" ADD VALUE 'voice';
