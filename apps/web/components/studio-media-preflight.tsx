"use client";

import { useEffect, useRef, useState } from "react";

import { API_URL } from "@/lib/api";
import type { MediaPreferences } from "@/lib/media";

import { Button, Card, Select } from "./ui";

type Props = {
  continueLabel: string;
  description: string;
  initialPreferences?: MediaPreferences;
  onContinue: (preferences: MediaPreferences) => void;
  onPreferencesChange?: (preferences: MediaPreferences) => Promise<void> | void;
  title: string;
};

type DeviceState = {
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
};

type NetworkCheck = {
  latencyMs: number | null;
  ok: boolean;
};

function buildAudioConstraints(deviceId?: string): MediaTrackConstraints | boolean {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true
  };
}

function buildVideoConstraints(deviceId?: string): MediaTrackConstraints | boolean {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    width: { ideal: 1280 },
    height: { ideal: 720 }
  };
}

export function StudioMediaPreflight({
  continueLabel,
  description,
  initialPreferences,
  onContinue,
  onPreferencesChange,
  title
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [preferences, setPreferences] = useState<MediaPreferences>(initialPreferences ?? {});
  const [devices, setDevices] = useState<DeviceState>({
    audioInputs: [],
    videoInputs: []
  });
  const [networkCheck, setNetworkCheck] = useState<NetworkCheck>({
    latencyMs: null,
    ok: false
  });
  const [online, setOnline] = useState<boolean>(typeof navigator === "undefined" ? true : navigator.onLine);
  const [busy, setBusy] = useState<"devices" | "network" | null>("devices");
  const [error, setError] = useState<string | null>(null);

  async function persistPreferences(nextPreferences: MediaPreferences) {
    setPreferences(nextPreferences);

    if (onPreferencesChange) {
      await onPreferencesChange(nextPreferences);
    }
  }

  function stopPreview() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setPreviewStream(null);

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    const element = videoRef.current;

    if (!element) {
      return;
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
  }, [previewStream]);

  async function refreshDeviceList() {
    const availableDevices = await navigator.mediaDevices.enumerateDevices();
    setDevices({
      audioInputs: availableDevices.filter((device) => device.kind === "audioinput"),
      videoInputs: availableDevices.filter((device) => device.kind === "videoinput")
    });
  }

  async function runDeviceCheck(nextPreferences: MediaPreferences) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support camera and microphone previews.");
      setBusy(null);
      return;
    }

    setBusy("devices");
    setError(null);
    stopPreview();

    const attempts: MediaStreamConstraints[] = [
      {
        audio: buildAudioConstraints(nextPreferences.audioInputId),
        video: buildVideoConstraints(nextPreferences.videoInputId)
      },
      {
        audio: false,
        video: buildVideoConstraints(nextPreferences.videoInputId)
      },
      {
        audio: buildAudioConstraints(nextPreferences.audioInputId),
        video: false
      }
    ];

    let previewStream: MediaStream | null = null;
    let lastError: Error | null = null;

    for (const constraints of attempts) {
      if (!constraints.audio && !constraints.video) {
        continue;
      }

      try {
        previewStream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (requestError) {
        lastError = requestError instanceof Error ? requestError : new Error("Unable to access media devices.");
      }
    }

    if (!previewStream) {
      setError(lastError?.message ?? "Unable to access media devices.");
      setBusy(null);
      return;
    }

    streamRef.current = previewStream;
    setPreviewStream(previewStream);

    await refreshDeviceList();

    const resolvedPreferences: MediaPreferences = {
      audioInputId: nextPreferences.audioInputId ?? previewStream.getAudioTracks()[0]?.getSettings().deviceId,
      videoInputId: nextPreferences.videoInputId ?? previewStream.getVideoTracks()[0]?.getSettings().deviceId
    };

    if (
      resolvedPreferences.audioInputId !== preferences.audioInputId ||
      resolvedPreferences.videoInputId !== preferences.videoInputId
    ) {
      await persistPreferences(resolvedPreferences);
    }

    setBusy(null);
  }

  async function runNetworkCheck() {
    setBusy((currentBusy) => currentBusy ?? "network");
    const startedAt = performance.now();

    try {
      const response = await fetch(`${API_URL}/health/live`, {
        cache: "no-store"
      });

      setNetworkCheck({
        ok: response.ok,
        latencyMs: Math.round(performance.now() - startedAt)
      });
    } catch {
      setNetworkCheck({
        ok: false,
        latencyMs: null
      });
    } finally {
      setBusy((currentBusy) => (currentBusy === "network" ? null : currentBusy));
    }
  }

  useEffect(() => {
    void runDeviceCheck(initialPreferences ?? {});
    void runNetworkCheck();

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    const handleDeviceChange = () => {
      void refreshDeviceList();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    navigator.mediaDevices?.addEventListener?.("devicechange", handleDeviceChange);

    return () => {
      stopPreview();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      navigator.mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
    };
  }, []);

  async function updateAudioInput(deviceId: string) {
    const nextPreferences = {
      ...preferences,
      audioInputId: deviceId || undefined
    };
    await persistPreferences(nextPreferences);
    await runDeviceCheck(nextPreferences);
  }

  async function updateVideoInput(deviceId: string) {
    const nextPreferences = {
      ...preferences,
      videoInputId: deviceId || undefined
    };
    await persistPreferences(nextPreferences);
    await runDeviceCheck(nextPreferences);
  }

  const activeVideoTrack = previewStream?.getVideoTracks()[0];
  const activeAudioTrack = previewStream?.getAudioTracks()[0];
  const selectedVideoLabel =
    devices.videoInputs.find((device) => device.deviceId === preferences.videoInputId)?.label ??
    activeVideoTrack?.label ??
    "Camera unavailable";
  const selectedAudioLabel =
    devices.audioInputs.find((device) => device.deviceId === preferences.audioInputId)?.label ??
    activeAudioTrack?.label ??
    "Microphone unavailable";

  return (
    <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Studio preflight</p>
        <h1 className="mt-3 text-4xl font-semibold text-ink">{title}</h1>
        <p className="mt-4 max-w-3xl text-[var(--muted)]">{description}</p>

        <div className="mt-8 overflow-hidden rounded-[28px] border border-[var(--border)] bg-frame shadow-panel">
          <div className="relative aspect-video">
            {activeVideoTrack ? (
              <video ref={videoRef} autoPlay className="h-full w-full object-cover" muted playsInline />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm font-medium text-white/80">
                Camera preview unavailable. You can still continue with audio-only or screen sharing later.
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <StatusCard label="Browser" value={online ? "Online" : "Offline"} tone={online ? "good" : "warn"} />
          <StatusCard label="API ping" value={networkCheck.ok ? `${networkCheck.latencyMs ?? "-"} ms` : "Unavailable"} tone={networkCheck.ok ? "good" : "warn"} />
          <StatusCard label="Camera" value={activeVideoTrack ? "Ready" : "Unavailable"} tone={activeVideoTrack ? "good" : "warn"} />
          <StatusCard label="Microphone" value={activeAudioTrack ? "Ready" : "Unavailable"} tone={activeAudioTrack ? "good" : "warn"} />
        </div>
      </Card>

      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Device routing</p>
        <div className="mt-6 space-y-4">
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

          <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Current selection</p>
            <p className="mt-3 text-sm font-medium text-ink">{selectedAudioLabel}</p>
            <p className="mt-2 text-sm font-medium text-ink">{selectedVideoLabel}</p>
          </div>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          <div className="flex flex-wrap gap-3">
            <Button disabled={busy === "devices"} tone="ghost" onClick={() => void runDeviceCheck(preferences)}>
              {busy === "devices" ? "Testing devices..." : "Rerun device test"}
            </Button>
            <Button disabled={busy === "network"} tone="ghost" onClick={() => void runNetworkCheck()}>
              {busy === "network" ? "Checking network..." : "Check API latency"}
            </Button>
            <Button onClick={() => onContinue(preferences)}>{continueLabel}</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function StatusCard({
  label,
  tone,
  value
}: {
  label: string;
  tone: "good" | "warn";
  value: string;
}) {
  return (
    <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-frame/55">{label}</p>
      <p className={`mt-2 text-lg font-semibold ${tone === "good" ? "text-emerald-700" : "text-amber-700"}`}>{value}</p>
    </div>
  );
}
