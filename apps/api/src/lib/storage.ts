import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import type { AppConfig } from "../config.js";

export type StorageService = ReturnType<typeof createStorageService>;

export function createStorageService(config: AppConfig) {
  const client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY,
      secretAccessKey: config.S3_SECRET_KEY
    }
  });

  return {
    client,
    async healthcheck() {
      await client.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }));
      return true;
    },
    async ensureBucket() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }));
      } catch {
        await client.send(new CreateBucketCommand({ Bucket: config.S3_BUCKET }));
      }
    },
    async getUploadUrl(objectKey: string, contentType: string) {
      return getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: objectKey,
          ContentType: contentType
        }),
        { expiresIn: 900 }
      );
    },
    async getDownloadUrl(objectKey: string) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: objectKey
        }),
        { expiresIn: 900 }
      );
    },
    async exists(objectKey: string) {
      try {
        await client.send(
          new HeadObjectCommand({
            Bucket: config.S3_BUCKET,
            Key: objectKey
          })
        );
        return true;
      } catch {
        return false;
      }
    },
    async deleteObject(objectKey: string) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: objectKey
        })
      );
    }
  };
}
