import { createHmac } from "node:crypto";

import { Queue, Worker } from "bullmq";
import Redis from "ioredis";

import type { AppConfig } from "../config.js";
import { decrypt } from "./crypto.js";

export type EmailJob = {
  html: string;
  subject: string;
  text: string;
  to: string;
};

export type WebhookJob = {
  event: string;
  payload: Record<string, unknown>;
  secretEncrypted: string;
  url: string;
};

export type QueueService = {
  close: () => Promise<void>;
  enqueueEmail: (job: EmailJob) => Promise<void>;
  enqueueWebhook: (job: WebhookJob) => Promise<void>;
};

type MailTransport = {
  sendMail: (input: {
    from: string;
    html: string;
    subject: string;
    text: string;
    to: string;
  }) => Promise<unknown>;
};

export async function createQueueService(config: AppConfig, transporter: MailTransport) {
  if (config.QUEUE_DRIVER === "inline" || config.NODE_ENV === "test") {
    return createInlineQueueService(config, transporter);
  }

  const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  const emailQueue = new Queue("email", { connection });
  const webhookQueue = new Queue("webhook", { connection });

  const emailWorker = new Worker(
    "email",
    async (job) => {
      const data = job.data as EmailJob;
      await transporter.sendMail({
        from: config.SMTP_FROM,
        to: data.to,
        subject: data.subject,
        text: data.text,
        html: data.html
      });
    },
    { connection }
  );

  const webhookWorker = new Worker(
    "webhook",
    async (job) => {
      const data = job.data as WebhookJob;
      const body = JSON.stringify({
        event: data.event,
        payload: data.payload
      });
      const signingSecret = decrypt(config.TOKEN_ENCRYPTION_KEY, data.secretEncrypted);
      const signature = createHmac("sha256", signingSecret).update(body).digest("hex");

      await fetch(data.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-openstream-signature": signature,
          "x-openstream-event": data.event
        },
        body
      });
    },
    { connection }
  );

  return {
    async enqueueEmail(job: EmailJob) {
      await emailQueue.add("send", job, {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000
        }
      });
    },
    async enqueueWebhook(job: WebhookJob) {
      await webhookQueue.add("deliver", job, {
        attempts: 4,
        backoff: {
          type: "exponential",
          delay: 1500
        }
      });
    },
    async close() {
      await Promise.all([emailWorker.close(), webhookWorker.close(), emailQueue.close(), webhookQueue.close()]);
      await connection.quit();
    }
  } satisfies QueueService;
}

function createInlineQueueService(config: AppConfig, transporter: MailTransport): QueueService {
  return {
    async enqueueEmail(job) {
      await transporter.sendMail({
        from: config.SMTP_FROM,
        to: job.to,
        subject: job.subject,
        text: job.text,
        html: job.html
      });
    },
    async enqueueWebhook(job) {
      const body = JSON.stringify({
        event: job.event,
        payload: job.payload
      });
      const signingSecret = decrypt(config.TOKEN_ENCRYPTION_KEY, job.secretEncrypted);
      const signature = createHmac("sha256", signingSecret).update(body).digest("hex");

      await fetch(job.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-openstream-signature": signature,
          "x-openstream-event": job.event
        },
        body
      });
    },
    async close() {
      return;
    }
  };
}
