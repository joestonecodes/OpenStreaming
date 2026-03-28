import { PutObjectCommand } from "@aws-sdk/client-s3";
import { defaultRoleTemplates } from "@openstream/shared";
import { DestinationProvider, StudioParticipantState, StudioParticipantType, StudioRole } from "@prisma/client";

import { getConfig } from "../src/config.js";
import { getPrismaClient } from "../src/db.js";
import { hashPassword } from "../src/lib/auth.js";
import { generateWorkspaceEventSlug } from "../src/lib/broadcast-events.js";
import { encrypt, sha256 } from "../src/lib/crypto.js";
import { createStorageService } from "../src/lib/storage.js";
import { createDefaultStudioScenes } from "../src/lib/studios.js";
import { createWorkspaceWithOwner } from "../src/lib/workspaces.js";

const config = getConfig();
const prisma = getPrismaClient();
const storage = createStorageService(config);

async function main() {
  await storage.ensureBucket();

  const email = "demo@openstream.local";
  const passwordHash = await hashPassword("openstream123!");

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      name: "Demo Producer",
      passwordHash,
      emailVerifiedAt: new Date(),
      isInstanceAdmin: true
    },
    create: {
      email,
      name: "Demo Producer",
      passwordHash,
      emailVerifiedAt: new Date(),
      isInstanceAdmin: true
    }
  });

  let workspace = await prisma.workspace.findFirst({
    where: { slug: "demo-studio" }
  });

  if (!workspace) {
    workspace = await createWorkspaceWithOwner(prisma, {
      name: "Demo Studio",
      ownerUserId: user.id,
      tier: "pro"
    });

    await prisma.workspace.update({
      where: { id: workspace.id },
      data: {
        slug: "demo-studio",
        description: "Seeded workspace for self-hosted OpenStream demos."
      }
    });
  }

  for (const template of defaultRoleTemplates) {
    const existingRole = await prisma.role.findFirst({
      where: {
        workspaceId: workspace.id,
        key: template.key,
        isSystem: true
      }
    });

    if (existingRole) {
      await prisma.role.update({
        where: { id: existingRole.id },
        data: {
          name: template.name,
          description: template.description,
          permissions: template.permissions
        }
      });
    }
  }

  const existingDestination = await prisma.destination.findFirst({
    where: { workspaceId: workspace.id, name: "Sample RTMPS" }
  });

  if (!existingDestination) {
    await prisma.destination.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        provider: DestinationProvider.CUSTOM_RTMP,
        name: "Sample RTMPS",
        rtmpUrl: "rtmps://live.example.com/app",
        streamKeyEncrypted: encrypt(config.TOKEN_ENCRYPTION_KEY, "demo-stream-key"),
        retryPolicy: { maxAttempts: 3, backoffMs: 1500 }
      }
    });
  }

  const primaryDestination = await prisma.destination.findFirst({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "asc" }
  });

  let studio = await prisma.studio.findFirst({
    where: { workspaceId: workspace.id, name: "Weekly Control Room" }
  });

  if (!studio) {
    studio = await prisma.studio.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        name: "Weekly Control Room",
        description: "Seeded control room for guest invites, greenroom management, and scene switching."
      }
    });

    const scenes = [];
    for (const scene of createDefaultStudioScenes(user.id)) {
      scenes.push(
        await prisma.studioScene.create({
          data: {
            studioId: studio.id,
            createdById: user.id,
            name: scene.name,
            layout: scene.layout,
            position: scene.position,
            config: scene.config
          }
        })
      );
    }

    await prisma.studio.update({
      where: { id: studio.id },
      data: {
        activeSceneId: scenes[0]?.id ?? null,
        status: "REHEARSAL"
      }
    });
  }

  const sampleGuest = await prisma.studioParticipant.findFirst({
    where: {
      studioId: studio.id,
      displayName: "Avery Guest"
    }
  });

  if (!sampleGuest) {
    await prisma.studioParticipant.create({
      data: {
        studioId: studio.id,
        displayName: "Avery Guest",
        participantType: StudioParticipantType.GUEST,
        role: StudioRole.GUEST,
        state: StudioParticipantState.GREENROOM,
        isReady: true
      }
    });
  }

  const scheduledEvent = await prisma.broadcastEvent.findFirst({
    where: {
      workspaceId: workspace.id,
      title: "Friday Creator Q&A"
    }
  });

  if (!scheduledEvent && primaryDestination) {
    await prisma.broadcastEvent.create({
      data: {
        workspaceId: workspace.id,
        studioId: studio.id,
        createdById: user.id,
        title: "Friday Creator Q&A",
        slug: await generateWorkspaceEventSlug(prisma, workspace.id, "Friday Creator Q&A", new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)),
        description: "Seeded upcoming event with a mapped RTMPS destination and linked studio.",
        status: "SCHEDULED",
        mode: "LIVE_STUDIO",
        privacy: "UNLISTED",
        scheduledFor: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        expectedDurationMin: 60,
        tags: ["community", "q-and-a"],
        metadata: {
          countdownSeconds: 90,
          registrationRequired: false,
          notes: "Seeded event for the OpenStream scheduler demo."
        },
        destinations: {
          create: [
            {
              destination: {
                connect: {
                  id: primaryDestination.id
                }
              },
              position: 0,
              metadata: {
                source: "seed"
              }
            }
          ]
        }
      }
    });
  }

  const draftEvent = await prisma.broadcastEvent.findFirst({
    where: {
      workspaceId: workspace.id,
      title: "Podcast Roundtable Draft"
    }
  });

  if (!draftEvent && primaryDestination) {
    await prisma.broadcastEvent.create({
      data: {
        workspaceId: workspace.id,
        studioId: studio.id,
        createdById: user.id,
        title: "Podcast Roundtable Draft",
        slug: await generateWorkspaceEventSlug(prisma, workspace.id, "Podcast Roundtable Draft"),
        description: "Seeded draft event for testing scheduling and destination remapping.",
        status: "DRAFT",
        mode: "LIVE_STUDIO",
        privacy: "PRIVATE",
        expectedDurationMin: 45,
        tags: ["draft", "podcast"],
        metadata: {
          registrationRequired: true,
          notes: "Invite producer before switching this to scheduled."
        },
        destinations: {
          create: [
            {
              destination: {
                connect: {
                  id: primaryDestination.id
                }
              },
              position: 0,
              metadata: {
                source: "seed"
              }
            }
          ]
        }
      }
    });
  }

  const objectKey = `${workspace.id}/seed/demo-brand-note.txt`;
  await storage.client.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: objectKey,
      Body: "OpenStream demo asset\n",
      ContentType: "text/plain"
    })
  );

  const asset = await prisma.asset.findFirst({
    where: { workspaceId: workspace.id, objectKey }
  });

  if (!asset) {
    await prisma.asset.create({
      data: {
        workspaceId: workspace.id,
        uploadedById: user.id,
        name: "Demo Brand Note",
        objectKey,
        kind: "document",
        contentType: "text/plain",
        sizeBytes: 22,
        status: "ready"
      }
    });
  }

  const webhook = await prisma.webhookEndpoint.findFirst({
    where: { workspaceId: workspace.id, name: "Demo Audit Sink" }
  });

  if (!webhook) {
    await prisma.webhookEndpoint.create({
      data: {
        workspaceId: workspace.id,
        name: "Demo Audit Sink",
        url: "http://localhost:8081/openstream-demo-webhook",
        events: ["workspace.invited", "destination.created"],
        secretEncrypted: encrypt(config.TOKEN_ENCRYPTION_KEY, "demo-webhook-secret")
      }
    });
  }

  const keyHash = sha256("demo-workspace-key");
  const existingCredential = await prisma.apiCredential.findUnique({
    where: { secretHash: keyHash }
  });

  if (!existingCredential) {
    await prisma.apiCredential.create({
      data: {
        workspaceId: workspace.id,
        name: "Demo Workspace Key",
        type: "WORKSPACE_API_KEY",
        prefix: "demo-work",
        secretHash: keyHash,
        scopes: ["destinations:write", "assets:read"]
      }
    });
  }

  console.log("Seed complete.");
  console.log("Demo email:", email);
  console.log("Demo password: openstream123!");
}

await main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
