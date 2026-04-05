"use client";

import clsx from "clsx";
import { LogOut, Mic, MicOff, MonitorUp, ScreenShare, Video, VideoOff, Volume2 } from "lucide-react";
import Link from "next/link";
import { ConnectionState, Room, RoomEvent, Track } from "livekit-client";
import { useEffect, useRef, useState } from "react";

import type { MediaPreferences, StudioMediaSessionResponse } from "@/lib/media";
import { formatStudioEnum, type StudioSnapshot } from "@/lib/studio";

import { MediaTrackTile } from "./media-track-tile";
import { Button, Card, Select } from "./ui";

type Props = {
  autoJoin?: boolean;
  connectLabel?: string;
  description: string;
  fetchMediaSession: () => Promise<StudioMediaSessionResponse>;
  initialPreferences?: MediaPreferences;
  onPublishedFeedsChange?: (feeds: StudioMediaFeed[]) => void;
  onPreferencesChange?: (preferences: MediaPreferences) => Promise<void> | void;
  onSnapshot?: (snapshot: StudioSnapshot) => void;
  preflightHref?: string;
  snapshot?: StudioSnapshot | null;
  title: string;
  variant?: "controlDock" | "dock" | "full";
};

export type StudioMediaFeed = {
  audioTrack: Track | null;
  isLocal: boolean;
  participantId: string | null;
  previewStream?: MediaStream | null;
  subtitle: string;
  title: string;
  videoTrack: Track | null;
};

type DeviceState = {
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
};

function buildAudioOptions(deviceId?: string) {
  if (!deviceId) {
    return {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    };
  }

  return {
    deviceId,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true
  };
}

function buildVideoOptions(deviceId?: string) {
  return deviceId ? { deviceId } : undefined;
}

function buildPreviewConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    width: { ideal: 1280 },
    height: { ideal: 720 }
  };
}

function shouldRetryPreviewWithoutDevice(error: unknown) {
  return error instanceof DOMException && (error.name === "NotFoundError" || error.name === "OverconstrainedError");
}

function shouldRetryCameraWithoutDevice(error: unknown) {
  if (error instanceof DOMException) {
    return (
      error.name === "NotFoundError" ||
      error.name === "OverconstrainedError" ||
      error.name === "NotReadableError" ||
      error.name === "AbortError"
    );
  }

  return error instanceof Error && /camera|videoinput|device/i.test(error.message);
}

function extractPreviewDeviceId(stream: MediaStream) {
  return stream.getVideoTracks()[0]?.getSettings().deviceId;
}

function extractActiveCameraDeviceId(room: Room) {
  const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track as { mediaStreamTrack?: MediaStreamTrack } | null;
  return track?.mediaStreamTrack?.getSettings().deviceId;
}

function extractParticipantId(identity: string) {
  const parts = identity.split(":");
  return parts.length >= 3 ? parts[2] : null;
}

function findSnapshotParticipant(snapshot: StudioSnapshot | null | undefined, identity: string) {
  const participantId = extractParticipantId(identity);
  return participantId ? snapshot?.participants.find((participant) => participant.id === participantId) ?? null : null;
}

function isTrackEnabled(room: Room | null, source: Track.Source) {
  const publication = room?.localParticipant.getTrackPublication(source);
  return Boolean(publication?.track && !publication.isMuted);
}

function formatConnectionState(state: ConnectionState) {
  if (state === ConnectionState.SignalReconnecting) {
    return "Signal reconnecting";
  }

  return state.charAt(0).toUpperCase() + state.slice(1);
}

export function StudioMediaRoom({
  autoJoin = false,
  connectLabel = "Enter studio",
  description,
  fetchMediaSession,
  initialPreferences,
  onPublishedFeedsChange,
  onPreferencesChange,
  onSnapshot,
  preflightHref,
  snapshot,
  title,
  variant = "full"
}: Props) {
  const roomRef = useRef<Room | null>(null);
  const preferencesRef = useRef<MediaPreferences>(initialPreferences ?? {});
  const attemptedAutoJoinRef = useRef(false);
  const attemptedPreviewRef = useRef(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [devices, setDevices] = useState<DeviceState>({
    audioInputs: [],
    videoInputs: []
  });
  const [preferences, setPreferences] = useState<MediaPreferences>(initialPreferences ?? {});
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [connectedParticipant, setConnectedParticipant] = useState<StudioMediaSessionResponse["participant"] | null>(null);
  const [canPlaybackAudio, setCanPlaybackAudio] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [roomVersion, setRoomVersion] = useState(0);

  useEffect(() => {
    const nextPreferences = initialPreferences ?? {};
    preferencesRef.current = nextPreferences;
    setPreferences(nextPreferences);
  }, [initialPreferences?.audioInputId, initialPreferences?.videoInputId]);

  useEffect(() => {
    void loadDevices(false);

    return () => {
      const currentRoom = roomRef.current;
      if (currentRoom) {
        currentRoom.disconnect();
        currentRoom.removeAllListeners();
      }
      stopPreview();
    };
  }, []);

  useEffect(() => {
    if (!autoJoin || attemptedAutoJoinRef.current || roomRef.current || busy) {
      return;
    }

    attemptedAutoJoinRef.current = true;
    void connectRoom();
  }, [autoJoin, busy]);

  useEffect(() => {
    if (variant !== "full" || autoJoin || attemptedPreviewRef.current || roomRef.current || previewStream || busy) {
      return;
    }

    attemptedPreviewRef.current = true;
    void ensureLocalPreview(preferencesRef.current.videoInputId, true);
  }, [autoJoin, busy, previewStream, variant]);

  async function persistPreferences(nextPreferences: MediaPreferences) {
    preferencesRef.current = nextPreferences;
    setPreferences(nextPreferences);

    if (onPreferencesChange) {
      await onPreferencesChange(nextPreferences);
    }
  }

  function stopPreview() {
    setPreviewStream((currentStream) => {
      currentStream?.getTracks().forEach((track) => track.stop());
      return null;
    });
  }

  function releasePreviewStream(stream?: MediaStream | null) {
    if (!stream) {
      return;
    }

    stream.getTracks().forEach((track) => track.stop());
    setPreviewStream((currentStream) => (currentStream === stream ? null : currentStream));
  }

  async function loadDevices(requestPermissions: boolean) {
    try {
      const [audioInputs, videoInputs] = await Promise.all([
        Room.getLocalDevices("audioinput", requestPermissions),
        Room.getLocalDevices("videoinput", requestPermissions)
      ]);

      setDevices({
        audioInputs,
        videoInputs
      });
    } catch {
      setDevices({
        audioInputs: [],
        videoInputs: []
      });
    }
  }

  async function ensureLocalPreview(deviceId?: string, requestPermissions = true) {
    if (!navigator.mediaDevices?.getUserMedia) {
      return null;
    }

    setBusy((currentBusy) => currentBusy ?? "preview");

    try {
      let nextPreviewStream: MediaStream;

      try {
        nextPreviewStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: buildPreviewConstraints(deviceId)
        });
      } catch (previewError) {
        if (!deviceId || !shouldRetryPreviewWithoutDevice(previewError)) {
          throw previewError;
        }

        nextPreviewStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: buildPreviewConstraints()
        });

        const resolvedDeviceId = extractPreviewDeviceId(nextPreviewStream);
        const nextPreferences = {
          ...preferencesRef.current,
          videoInputId: resolvedDeviceId || undefined
        };
        await persistPreferences(nextPreferences);
      }

      setPreviewStream((currentStream) => {
        currentStream?.getTracks().forEach((track) => track.stop());
        return nextPreviewStream;
      });

      await loadDevices(requestPermissions);
      return nextPreviewStream;
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Unable to load a local camera preview.");
      return null;
    } finally {
      setBusy((currentBusy) => (currentBusy === "preview" ? null : currentBusy));
    }
  }

  function bumpRoomVersion() {
    setRoomVersion((currentVersion) => currentVersion + 1);
  }

  async function enableCamera(roomInstance: Room, preferredDeviceId?: string) {
    const nextDeviceOptions = buildVideoOptions(preferredDeviceId);

    try {
      await roomInstance.localParticipant.setCameraEnabled(true, nextDeviceOptions);
    } catch (cameraError) {
      if (!preferredDeviceId || !shouldRetryCameraWithoutDevice(cameraError)) {
        throw cameraError;
      }

      await roomInstance.localParticipant.setCameraEnabled(true, buildVideoOptions());

      const resolvedDeviceId = extractActiveCameraDeviceId(roomInstance);
      if (resolvedDeviceId && resolvedDeviceId !== preferencesRef.current.videoInputId) {
        await persistPreferences({
          ...preferencesRef.current,
          videoInputId: resolvedDeviceId
        });
      }
    }
  }

  async function connectRoom() {
    if (busy || roomRef.current) {
      return;
    }

    setBusy("connect");
    setError(null);

    const preview = await ensureLocalPreview(preferencesRef.current.videoInputId, true);
    const videoInputId = preview ? extractPreviewDeviceId(preview) ?? preferencesRef.current.videoInputId : preferencesRef.current.videoInputId;
    releasePreviewStream(preview);

    const nextRoom = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: buildAudioOptions(preferencesRef.current.audioInputId),
      videoCaptureDefaults: buildVideoOptions(videoInputId)
    });

    const handleConnectionState = (state: ConnectionState) => {
      setConnectionState(state);
      if (state === ConnectionState.Disconnected) {
        setRoom(null);
      }
      bumpRoomVersion();
    };

    nextRoom
      .on(RoomEvent.ConnectionStateChanged, handleConnectionState)
      .on(RoomEvent.ParticipantConnected, bumpRoomVersion)
      .on(RoomEvent.ParticipantDisconnected, bumpRoomVersion)
      .on(RoomEvent.TrackSubscribed, bumpRoomVersion)
      .on(RoomEvent.TrackUnsubscribed, bumpRoomVersion)
      .on(RoomEvent.TrackMuted, bumpRoomVersion)
      .on(RoomEvent.TrackUnmuted, bumpRoomVersion)
      .on(RoomEvent.LocalTrackPublished, bumpRoomVersion)
      .on(RoomEvent.LocalTrackUnpublished, bumpRoomVersion)
      .on(RoomEvent.MediaDevicesChanged, () => {
        void loadDevices(false);
        bumpRoomVersion();
      })
      .on(RoomEvent.MediaDevicesError, (mediaError) => {
        setError(mediaError.message);
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, (playing) => {
        setCanPlaybackAudio(playing);
      })
      .on(RoomEvent.Disconnected, () => {
        roomRef.current = null;
        attemptedPreviewRef.current = false;
        setRoom(null);
        setConnectedParticipant(null);
        setCanPlaybackAudio(true);
        bumpRoomVersion();
      })
      .on(RoomEvent.ActiveDeviceChanged, (kind, deviceId) => {
        if (kind === "audioinput" || kind === "videoinput") {
          const nextPreferences =
            kind === "audioinput"
              ? {
                  ...preferencesRef.current,
                  audioInputId: deviceId
                }
              : {
                  ...preferencesRef.current,
                  videoInputId: deviceId
                };
          void persistPreferences(nextPreferences);
        }
        bumpRoomVersion();
      });

    try {
      const session = await fetchMediaSession();
      onSnapshot?.(session.snapshot);

      await nextRoom.prepareConnection(session.mediaSession.serverUrl, session.mediaSession.token);
      await nextRoom.connect(session.mediaSession.serverUrl, session.mediaSession.token);

      roomRef.current = nextRoom;
      setRoom(nextRoom);
      setConnectedParticipant(session.participant);
      setConnectionState(nextRoom.state);
      setCanPlaybackAudio(nextRoom.canPlaybackAudio);

      const publishErrors: string[] = [];

      try {
        await nextRoom.localParticipant.setMicrophoneEnabled(true, buildAudioOptions(preferencesRef.current.audioInputId));
      } catch (microphoneError) {
        publishErrors.push(
          microphoneError instanceof Error ? `Microphone: ${microphoneError.message}` : "Microphone unavailable."
        );
      }

      try {
        await enableCamera(nextRoom, videoInputId);
      } catch (cameraError) {
        publishErrors.push(cameraError instanceof Error ? `Camera: ${cameraError.message}` : "Camera unavailable.");
      }

      if (!nextRoom.canPlaybackAudio) {
        try {
          await nextRoom.startAudio();
        } catch {
          setCanPlaybackAudio(false);
        }
      }

      if (publishErrors.length) {
        setError(publishErrors.join(" "));
      }

      await loadDevices(true);
      bumpRoomVersion();
    } catch (connectError) {
      nextRoom.disconnect();
      nextRoom.removeAllListeners();
      setError(connectError instanceof Error ? connectError.message : "Unable to connect to the media room.");
    } finally {
      setBusy(null);
    }
  }

  async function disconnectRoom() {
    if (!roomRef.current) {
      return;
    }

    setBusy("disconnect");
    const currentRoom = roomRef.current;
    currentRoom.disconnect();
    currentRoom.removeAllListeners();
    roomRef.current = null;
    attemptedPreviewRef.current = false;
    setRoom(null);
    setConnectedParticipant(null);
    setConnectionState(ConnectionState.Disconnected);
    setCanPlaybackAudio(true);
    setBusy(null);
  }

  async function toggleMicrophone() {
    const currentRoom = roomRef.current;
    if (!currentRoom) {
      return;
    }

    setBusy("microphone");
    setError(null);

    try {
      await currentRoom.localParticipant.setMicrophoneEnabled(
        !isTrackEnabled(currentRoom, Track.Source.Microphone),
        buildAudioOptions(preferencesRef.current.audioInputId)
      );
      bumpRoomVersion();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to update microphone state.");
    } finally {
      setBusy(null);
    }
  }

  async function toggleCamera() {
    const currentRoom = roomRef.current;
    if (!currentRoom) {
      return;
    }

    setBusy("camera");
    setError(null);

    try {
      const shouldEnable = !isTrackEnabled(currentRoom, Track.Source.Camera);

      if (shouldEnable) {
        releasePreviewStream(previewStream);
        await enableCamera(currentRoom, preferencesRef.current.videoInputId);
      } else {
        await currentRoom.localParticipant.setCameraEnabled(false);
      }

      bumpRoomVersion();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to update camera state.");
    } finally {
      setBusy(null);
    }
  }

  async function toggleScreenShare() {
    const currentRoom = roomRef.current;
    if (!currentRoom) {
      return;
    }

    setBusy("screen");
    setError(null);

    try {
      const hasScreenShare = Boolean(currentRoom.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track);
      await currentRoom.localParticipant.setScreenShareEnabled(!hasScreenShare);
      bumpRoomVersion();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to update screen share.");
    } finally {
      setBusy(null);
    }
  }

  async function startAudioPlayback() {
    const currentRoom = roomRef.current;
    if (!currentRoom) {
      return;
    }

    setBusy("audio");
    setError(null);

    try {
      await currentRoom.startAudio();
      setCanPlaybackAudio(currentRoom.canPlaybackAudio);
    } catch (playbackError) {
      setError(playbackError instanceof Error ? playbackError.message : "Unable to start room audio playback.");
    } finally {
      setBusy(null);
    }
  }

  async function updateAudioInput(deviceId: string) {
    const nextPreferences = {
      ...preferencesRef.current,
      audioInputId: deviceId || undefined
    };
    await persistPreferences(nextPreferences);

    if (roomRef.current && deviceId) {
      try {
        await roomRef.current.switchActiveDevice("audioinput", deviceId);
        bumpRoomVersion();
      } catch (deviceError) {
        setError(deviceError instanceof Error ? deviceError.message : "Unable to switch microphones.");
      }
    }
  }

  async function updateVideoInput(deviceId: string) {
    const nextPreferences = {
      ...preferencesRef.current,
      videoInputId: deviceId || undefined
    };
    await persistPreferences(nextPreferences);

    if (!roomRef.current || previewStream) {
      await ensureLocalPreview(nextPreferences.videoInputId, true);
    }

    if (roomRef.current && deviceId) {
      try {
        await roomRef.current.switchActiveDevice("videoinput", deviceId);
        bumpRoomVersion();
      } catch (deviceError) {
        setError(deviceError instanceof Error ? deviceError.message : "Unable to switch cameras.");
      }
    }
  }

  const roomInstance = roomRef.current ?? room;
  const localParticipant = roomInstance?.localParticipant;
  const localSnapshotParticipant = connectedParticipant
    ? snapshot?.participants.find((participant) => participant.id === connectedParticipant.id) ?? null
    : null;
  const localCameraTrack = (localParticipant?.getTrackPublication(Track.Source.Camera)?.track ?? null) as Track | null;
  const localAudioTrack = (localParticipant?.getTrackPublication(Track.Source.Microphone)?.track ?? null) as Track | null;
  const localScreenTrack = (localParticipant?.getTrackPublication(Track.Source.ScreenShare)?.track ?? null) as Track | null;
  const remoteParticipants = roomInstance ? Array.from(roomInstance.remoteParticipants.values()) : [];
  const selectedMicrophone =
    devices.audioInputs.find((device) => device.deviceId === preferences.audioInputId)?.label ?? "System default microphone";
  const selectedCamera =
    devices.videoInputs.find((device) => device.deviceId === preferences.videoInputId)?.label ?? "System default camera";
  const isDock = variant === "dock";

  useEffect(() => {
    if (localCameraTrack && previewStream) {
      stopPreview();
    }
  }, [localCameraTrack, previewStream]);

  const remoteTiles = remoteParticipants
    .map((participant) => {
      const screenTrack = (participant.getTrackPublication(Track.Source.ScreenShare)?.track ?? null) as Track | null;
      const videoTrack = (participant.getTrackPublication(Track.Source.Camera)?.track ?? null) as Track | null;
      const audioTrack = (participant.getTrackPublication(Track.Source.Microphone)?.track ?? null) as Track | null;
      const snapshotParticipant = findSnapshotParticipant(snapshot, participant.identity);
      const subtitleParts = [];

      if (snapshotParticipant) {
        subtitleParts.push(formatStudioEnum(snapshotParticipant.role));
        subtitleParts.push(formatStudioEnum(snapshotParticipant.state));
      }

      if (screenTrack) {
        subtitleParts.push("Screen share");
      }

      return {
        id: participant.identity,
        audioTrack,
        participantId: snapshotParticipant?.id ?? extractParticipantId(participant.identity) ?? null,
        subtitle: subtitleParts.join(" / "),
        title: snapshotParticipant?.displayName ?? participant.name ?? participant.identity,
        videoTrack: screenTrack ?? videoTrack
      };
    })
    .sort((left, right) => left.title.localeCompare(right.title));

  const localSubtitleParts: string[] = [];
  if (localSnapshotParticipant) {
    localSubtitleParts.push(formatStudioEnum(localSnapshotParticipant.role));
    localSubtitleParts.push(formatStudioEnum(localSnapshotParticipant.state));
  }
  if (localScreenTrack) {
    localSubtitleParts.push("Screen share live");
  }

  useEffect(() => {
    if (!onPublishedFeedsChange) {
      return;
    }

    const feeds: StudioMediaFeed[] = [];

    if (connectedParticipant || previewStream || localCameraTrack || localScreenTrack) {
      feeds.push({
        audioTrack: localAudioTrack,
        isLocal: true,
        participantId: connectedParticipant?.id ?? localSnapshotParticipant?.id ?? null,
        previewStream,
        subtitle: localSubtitleParts.join(" / "),
        title: connectedParticipant?.displayName ?? "You",
        videoTrack: localScreenTrack ?? localCameraTrack
      });
    }

    feeds.push(
      ...remoteTiles.map((tile) => ({
        audioTrack: tile.audioTrack,
        isLocal: false,
        participantId: tile.participantId,
        previewStream: null,
        subtitle: tile.subtitle,
        title: tile.title,
        videoTrack: tile.videoTrack
      }))
    );

    onPublishedFeedsChange(feeds);
  }, [
    connectedParticipant?.displayName,
    connectedParticipant?.id,
    localAudioTrack,
    localCameraTrack,
    localScreenTrack,
    localSnapshotParticipant?.id,
    localSubtitleParts,
    onPublishedFeedsChange,
    previewStream,
    remoteTiles
  ]);

  useEffect(() => {
    if (!onPublishedFeedsChange) {
      return;
    }

    return () => {
      onPublishedFeedsChange([]);
    };
  }, [onPublishedFeedsChange]);

  if (!roomInstance) {
    if (variant === "controlDock") {
      return (
        <div className="flex flex-col items-center gap-3">
          <DockPreviewCard
            label="Camera preview"
            previewStream={previewStream}
            subtitle={previewStream ? "Local camera preview" : "Preview your camera before you enter the studio."}
            title="Not connected"
            videoTrack={null}
          />
          <div className="border border-white/10 bg-white/6 px-4 py-2 text-[11px] uppercase tracking-[0.3em] text-white/55">
            {busy === "connect" ? "Connecting" : "Ready"}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Button className="h-12 w-auto bg-[#b44f1f] px-6 text-white hover:bg-[#c45c2a]" disabled={busy === "connect"} onClick={() => void connectRoom()}>
              {busy === "connect" ? "Entering..." : connectLabel}
            </Button>
            <Button className="h-12 bg-white/8 px-5 text-white hover:bg-white/12" disabled={busy === "preview"} tone="ghost" onClick={() => void ensureLocalPreview(preferences.videoInputId, true)}>
              {busy === "preview" ? "Loading preview..." : "Preview camera"}
            </Button>
            {preflightHref ? (
              <Link href={preflightHref}>
                <Button className="h-12 bg-white/8 px-5 text-white hover:bg-white/12" tone="ghost">
                  Check devices
                </Button>
              </Link>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-center gap-4 text-[11px] text-white/42">
            <span>{selectedMicrophone}</span>
            <span>{selectedCamera}</span>
          </div>
          {error ? <div className="border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-100">{error}</div> : null}
        </div>
      );
    }

    return (
      <Card className={clsx("space-y-6", isDock && "border-white/8 bg-[#0f131a] text-white shadow-none")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className={clsx("text-xs uppercase tracking-[0.35em] text-frame/55", isDock && "text-white/40")}>Studio entry</p>
            <h2 className={clsx("mt-3 text-3xl font-semibold text-ink", isDock && "text-white")}>{title}</h2>
            <p className={clsx("mt-3 max-w-3xl text-[var(--muted)]", isDock && "text-white/58")}>{description}</p>
          </div>
          <div className={clsx("rounded-3xl border border-[var(--border)] bg-white px-5 py-4", isDock && "border-white/10 bg-white/6")}>
            <p className={clsx("text-xs uppercase tracking-[0.2em] text-frame/55", isDock && "text-white/42")}>Status</p>
            <p className={clsx("mt-2 text-lg font-semibold text-ink", isDock && "text-white")}>{busy === "connect" ? "Connecting..." : "Ready to enter"}</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <MetricCard label="Microphone preset" tone={isDock ? "studio" : "default"} value={selectedMicrophone} />
          <MetricCard label="Camera preset" tone={isDock ? "studio" : "default"} value={selectedCamera} />
          <MetricCard label="Room state" tone={isDock ? "studio" : "default"} value={formatConnectionState(connectionState)} />
        </div>

        {error ? (
          <div className={clsx("rounded-3xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700", isDock && "border-red-500/30 bg-red-500/10 text-red-100")}>{error}</div>
        ) : null}

        <div className={clsx("overflow-hidden rounded-3xl border border-[var(--border)] bg-frame", isDock && "border-white/10 bg-[#121722]")}>
          <div className="relative aspect-video">
            {previewStream ? (
              <video
                autoPlay
                className="h-full w-full object-cover"
                muted
                playsInline
                ref={(element) => {
                  if (!element || element.srcObject === previewStream) {
                    return;
                  }

                  element.srcObject = previewStream;
                  void element.play().catch(() => undefined);
                }}
              />
            ) : (
              <div className={clsx("flex h-full items-center justify-center px-6 text-center text-sm font-medium text-white/80", isDock && "text-white/58")}>
                Preview your camera here before joining the room.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button disabled={busy === "connect"} onClick={() => void connectRoom()}>
            {busy === "connect" ? "Entering..." : connectLabel}
          </Button>
          <Button disabled={busy === "preview"} tone="ghost" onClick={() => void ensureLocalPreview(preferences.videoInputId, true)}>
            {busy === "preview" ? "Loading preview..." : "Preview camera"}
          </Button>
          {preflightHref ? (
            <Link href={preflightHref}>
              <Button className={clsx(isDock && "bg-white/8 text-white hover:bg-white/12")} tone="ghost">Check devices</Button>
            </Link>
          ) : null}
        </div>
      </Card>
    );
  }

  if (variant === "controlDock") {
    return (
      <div className="flex flex-col items-center gap-3">
        <DockPreviewCard
          label={localScreenTrack ? "Screen share preview" : "Camera preview"}
          previewStream={previewStream}
          subtitle={localSnapshotParticipant ? `${formatStudioEnum(localSnapshotParticipant.role)} - ${formatStudioEnum(localSnapshotParticipant.state)}` : "Local preview"}
          title={connectedParticipant?.displayName ?? "You"}
          videoTrack={localScreenTrack ?? localCameraTrack}
        />
        <div className="border border-white/10 bg-white/6 px-4 py-2 text-[11px] uppercase tracking-[0.3em] text-white/55">
          {formatConnectionState(connectionState)}
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Button
            aria-label={isTrackEnabled(roomInstance, Track.Source.Microphone) ? "Mute microphone" : "Unmute microphone"}
            className={clsx(
              "h-12 w-12 p-0 text-white",
              isTrackEnabled(roomInstance, Track.Source.Microphone) ? "bg-white/10 hover:bg-white/14" : "bg-[#b44f1f] hover:bg-[#c45c2a]"
            )}
            disabled={!roomInstance || busy === "microphone"}
            tone="ghost"
            onClick={() => void toggleMicrophone()}
            title={isTrackEnabled(roomInstance, Track.Source.Microphone) ? "Mute microphone" : "Unmute microphone"}
          >
            {isTrackEnabled(roomInstance, Track.Source.Microphone) ? <Mic className="mx-auto h-5 w-5" /> : <MicOff className="mx-auto h-5 w-5" />}
          </Button>
          <Button
            aria-label={isTrackEnabled(roomInstance, Track.Source.Camera) ? "Turn camera off" : "Turn camera on"}
            className={clsx(
              "h-12 w-12 p-0 text-white",
              isTrackEnabled(roomInstance, Track.Source.Camera) ? "bg-white/10 hover:bg-white/14" : "bg-[#b44f1f] hover:bg-[#c45c2a]"
            )}
            disabled={!roomInstance || busy === "camera"}
            tone="ghost"
            onClick={() => void toggleCamera()}
            title={isTrackEnabled(roomInstance, Track.Source.Camera) ? "Turn camera off" : "Turn camera on"}
          >
            {isTrackEnabled(roomInstance, Track.Source.Camera) ? <Video className="mx-auto h-5 w-5" /> : <VideoOff className="mx-auto h-5 w-5" />}
          </Button>
          <Button
            aria-label={localScreenTrack ? "Stop screen share" : "Share screen"}
            className={clsx("h-12 w-12 p-0 text-white", localScreenTrack ? "bg-[#b44f1f] hover:bg-[#c45c2a]" : "bg-white/10 hover:bg-white/14")}
            disabled={!roomInstance || busy === "screen"}
            tone="ghost"
            onClick={() => void toggleScreenShare()}
            title={localScreenTrack ? "Stop screen share" : "Share screen"}
          >
            <ScreenShare className="mx-auto h-5 w-5" />
          </Button>
          {!canPlaybackAudio && roomInstance ? (
            <Button
              aria-label="Enable room audio"
              className="h-12 w-12 bg-white/10 p-0 text-white hover:bg-white/14"
              disabled={busy === "audio"}
              tone="ghost"
              onClick={() => void startAudioPlayback()}
              title="Enable room audio"
            >
              <Volume2 className="mx-auto h-5 w-5" />
            </Button>
          ) : null}
          {preflightHref ? (
            <Link href={preflightHref}>
              <Button
                aria-label="Open device setup"
                className="h-12 w-12 bg-white/10 p-0 text-white hover:bg-white/14"
                tone="ghost"
                title="Open device setup"
              >
                <MonitorUp className="mx-auto h-5 w-5" />
              </Button>
            </Link>
          ) : null}
          <Button
            aria-label="Disconnect"
            className="h-12 w-12 bg-white/10 p-0 text-white hover:bg-white/14"
            disabled={!roomInstance || busy === "disconnect"}
            tone="ghost"
            onClick={() => void disconnectRoom()}
            title="Disconnect"
          >
            <LogOut className="mx-auto h-5 w-5" />
          </Button>
        </div>

        <div className="flex flex-wrap justify-center gap-4 text-[11px] text-white/42">
          <span>{selectedMicrophone}</span>
          <span>{selectedCamera}</span>
          <span>{remoteParticipants.length} guests</span>
        </div>

        {error ? <div className="border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-100">{error}</div> : null}
      </div>
    );
  }

  if (variant === "dock") {
    return (
      <Card className="space-y-5 border-white/8 bg-[#0f131a] text-white shadow-none">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-white/40">Studio transport</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">{title}</h2>
            <p className="mt-2 text-sm text-white/58">{description}</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/6 px-4 py-3 text-right">
            <p className="text-xs uppercase tracking-[0.2em] text-white/42">State</p>
            <p className="mt-1 text-sm font-semibold text-white">{formatConnectionState(connectionState)}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard label="Mic" tone="studio" value={isTrackEnabled(roomInstance, Track.Source.Microphone) ? "Live" : "Muted"} />
          <MetricCard label="Camera" tone="studio" value={isTrackEnabled(roomInstance, Track.Source.Camera) ? "Live" : "Off"} />
          <MetricCard label="Guests" tone="studio" value={String(remoteParticipants.length)} />
        </div>

        <div className="flex flex-wrap gap-3">
          <Button className="bg-white/8 text-white hover:bg-white/12" disabled={!roomInstance || busy === "microphone"} tone="ghost" onClick={() => void toggleMicrophone()}>
            {busy === "microphone"
              ? "Updating mic..."
              : isTrackEnabled(roomInstance, Track.Source.Microphone)
                ? "Mute mic"
                : "Unmute mic"}
          </Button>
          <Button className="bg-white/8 text-white hover:bg-white/12" disabled={!roomInstance || busy === "camera"} tone="ghost" onClick={() => void toggleCamera()}>
            {busy === "camera"
              ? "Updating camera..."
              : isTrackEnabled(roomInstance, Track.Source.Camera)
                ? "Camera off"
                : "Camera on"}
          </Button>
          <Button className="bg-white/8 text-white hover:bg-white/12" disabled={!roomInstance || busy === "screen"} tone="ghost" onClick={() => void toggleScreenShare()}>
            {busy === "screen" ? "Updating share..." : localScreenTrack ? "Stop share" : "Share screen"}
          </Button>
          {!canPlaybackAudio && roomInstance ? (
            <Button className="bg-white/8 text-white hover:bg-white/12" disabled={busy === "audio"} tone="ghost" onClick={() => void startAudioPlayback()}>
              {busy === "audio" ? "Enabling audio..." : "Enable room audio"}
            </Button>
          ) : null}
          <Button className="bg-white/14 text-white hover:bg-white/18" disabled={!roomInstance || busy === "disconnect"} tone="secondary" onClick={() => void disconnectRoom()}>
            {busy === "disconnect" ? "Disconnecting..." : "Disconnect"}
          </Button>
        </div>

        {error ? (
          <div className="rounded-3xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div>
        ) : null}

        <DockPreviewCard
          label={localScreenTrack ? "Screen share preview" : "Camera preview"}
          previewStream={previewStream}
          subtitle={localSnapshotParticipant ? `${formatStudioEnum(localSnapshotParticipant.role)} / ${formatStudioEnum(localSnapshotParticipant.state)}` : "Local preview"}
          title={connectedParticipant?.displayName ?? "You"}
          videoTrack={localScreenTrack ?? localCameraTrack}
        />

        <div className="grid gap-4 md:grid-cols-2">
          <Select className="border-white/10 bg-[#151922] text-white" label="Microphone" value={preferences.audioInputId ?? ""} onChange={(event) => void updateAudioInput(event.target.value)}>
            <option value="">System default</option>
            {devices.audioInputs.map((device, index) => (
              <option key={device.deviceId || `${device.kind}-${index}`} value={device.deviceId}>
                {device.label || `Microphone ${index + 1}`}
              </option>
            ))}
          </Select>
          <Select className="border-white/10 bg-[#151922] text-white" label="Camera" value={preferences.videoInputId ?? ""} onChange={(event) => void updateVideoInput(event.target.value)}>
            <option value="">System default</option>
            {devices.videoInputs.map((device, index) => (
              <option key={device.deviceId || `${device.kind}-${index}`} value={device.deviceId}>
                {device.label || `Camera ${index + 1}`}
              </option>
            ))}
          </Select>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Live media room</p>
        <h2 className="mt-3 text-3xl font-semibold text-ink">{title}</h2>
        <p className="mt-4 max-w-3xl text-[var(--muted)]">{description}</p>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <MetricCard label="Connection" value={formatConnectionState(connectionState)} />
          <MetricCard label="Room participants" value={roomInstance ? String(roomInstance.numParticipants || remoteParticipants.length + 1) : "0"} />
          <MetricCard label="Mic" value={isTrackEnabled(roomInstance, Track.Source.Microphone) ? "Live" : "Muted"} />
          <MetricCard label="Camera" value={isTrackEnabled(roomInstance, Track.Source.Camera) ? "Live" : "Off"} />
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button disabled={busy === "disconnect"} tone="secondary" onClick={() => void disconnectRoom()}>
            {busy === "disconnect" ? "Disconnecting..." : "Disconnect media"}
          </Button>
          <Button disabled={!roomInstance || busy === "microphone"} tone="ghost" onClick={() => void toggleMicrophone()}>
            {busy === "microphone"
              ? "Updating mic..."
              : isTrackEnabled(roomInstance, Track.Source.Microphone)
                ? "Mute microphone"
                : "Unmute microphone"}
          </Button>
          <Button disabled={!roomInstance || busy === "camera"} tone="ghost" onClick={() => void toggleCamera()}>
            {busy === "camera"
              ? "Updating camera..."
              : isTrackEnabled(roomInstance, Track.Source.Camera)
                ? "Turn camera off"
                : "Turn camera on"}
          </Button>
          <Button disabled={!roomInstance || busy === "screen"} tone="ghost" onClick={() => void toggleScreenShare()}>
            {busy === "screen" ? "Updating share..." : localScreenTrack ? "Stop screen share" : "Share screen"}
          </Button>
          {!canPlaybackAudio && roomInstance ? (
            <Button disabled={busy === "audio"} tone="ghost" onClick={() => void startAudioPlayback()}>
              {busy === "audio" ? "Enabling audio..." : "Enable room audio"}
            </Button>
          ) : null}
        </div>

        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Select label="Microphone" value={preferences.audioInputId ?? ""} onChange={(event) => void updateAudioInput(event.target.value)}>
            <option value="">System default</option>
            {devices.audioInputs.map((device, index) => (
              <option key={device.deviceId || `${device.kind}-${index}`} value={device.deviceId}>
                {device.label || `Microphone ${index + 1}`}
              </option>
            ))}
          </Select>
          <Select label="Camera" value={preferences.videoInputId ?? ""} onChange={(event) => void updateVideoInput(event.target.value)}>
            <option value="">System default</option>
            {devices.videoInputs.map((device, index) => (
              <option key={device.deviceId || `${device.kind}-${index}`} value={device.deviceId}>
                {device.label || `Camera ${index + 1}`}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Published feeds</p>
        <div className="mt-6 space-y-4">
          <MediaTrackTile
            audioTrack={localAudioTrack}
            emptyLabel="Join the LiveKit room to publish your camera."
            isLocal
            previewStream={previewStream}
            subtitle={localSubtitleParts.join(" / ")}
            title={connectedParticipant?.displayName ?? "You"}
            videoTrack={localScreenTrack ?? localCameraTrack}
          />

          {remoteTiles.length ? (
            <div className="grid gap-4">
              {remoteTiles.map((tile) => (
                <MediaTrackTile
                  key={`${tile.id}-${roomVersion}`}
                  audioTrack={tile.audioTrack}
                  subtitle={tile.subtitle}
                  title={tile.title}
                  videoTrack={tile.videoTrack}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 p-4 text-sm text-[var(--muted)]">
              Remote cameras and screen shares will appear here once other guests or producers join the room.
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function MetricCard({
  label,
  tone = "default",
  value
}: {
  label: string;
  tone?: "default" | "studio";
  value: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-3xl border p-4",
        tone === "default" && "border-[var(--border)] bg-white",
        tone === "studio" && "border-white/8 bg-[#121722]"
      )}
    >
      <p className={clsx("text-xs uppercase tracking-[0.2em] text-frame/55", tone === "studio" && "text-white/42")}>{label}</p>
      <p className={clsx("mt-2 text-lg font-semibold text-ink", tone === "studio" && "text-white")}>{value}</p>
    </div>
  );
}

function DockPreviewCard({
  label,
  previewStream,
  subtitle,
  title,
  videoTrack
}: {
  label: string;
  previewStream?: MediaStream | null;
  subtitle: string;
  title: string;
  videoTrack: Track | null;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return;
    }

    if (videoTrack) {
      videoTrack.attach(element);
      void element.play().catch(() => undefined);

      return () => {
        videoTrack.detach(element);
      };
    }

    if (!previewStream) {
      element.srcObject = null;
      return;
    }

    element.srcObject = previewStream;
    void element.play().catch(() => undefined);

    return () => {
      if (element.srcObject === previewStream) {
        element.srcObject = null;
      }
    };
  }, [previewStream, videoTrack]);

  return (
    <div className="w-full max-w-[320px] overflow-hidden rounded-[22px] border border-white/10 bg-[#121722]">
      <div className="relative aspect-video bg-[linear-gradient(180deg,#1c2330_0%,#10151c_100%)]">
        <div className="absolute left-3 top-3 z-10 rounded-full bg-black/35 px-2.5 py-1 text-[10px] uppercase tracking-[0.25em] text-white/72">
          {label}
        </div>
        {videoTrack || previewStream ? (
          <video ref={videoRef} autoPlay className="h-full w-full object-cover" muted playsInline />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-white/58">
            Enter the studio to start your camera preview.
          </div>
        )}
      </div>
      <div className="px-4 py-3">
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="mt-1 text-xs text-white/50">{subtitle}</p>
      </div>
    </div>
  );
}
