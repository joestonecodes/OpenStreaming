import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  API_URL: z.string().url().default("http://localhost:4000"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  SESSION_COOKIE_NAME: z.string().default("os_session"),
  SESSION_SECRET: z.string().min(16),
  TOKEN_ENCRYPTION_KEY: z.string().min(16),
  PUBLIC_ORIGIN: z.string().url().default("http://localhost:3000"),
  TRUSTED_PROXY: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().min(1),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  LIVEKIT_API_URL: z.string().url().default("http://localhost:7880"),
  LIVEKIT_WS_URL: z.string().url().default("ws://localhost:7880"),
  LIVEKIT_API_KEY: z.string().min(1).default("devkey"),
  LIVEKIT_API_SECRET: z.string().min(1).default("secret"),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((value) => value !== "false"),
  ALLOW_PRIVATE_RTMP_DESTINATIONS: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  ENTITLEMENT_DEFAULT_TIER: z.string().default("community"),
  INSTANCE_NAME: z.string().default("OpenStream"),
  QUEUE_DRIVER: z.enum(["inline", "bullmq"]).default("bullmq")
});

export type AppConfig = z.infer<typeof envSchema> & {
  isProduction: boolean;
};

export function getConfig(): AppConfig {
  const parsed = envSchema.parse(process.env);
  return {
    ...parsed,
    isProduction: parsed.NODE_ENV === "production"
  };
}
