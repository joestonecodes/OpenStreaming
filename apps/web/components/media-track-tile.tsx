"use client";

import { Track } from "livekit-client";
import { useEffect, useRef } from "react";

type Props = {
  audioTrack: Track | null;
  emptyLabel?: string;
  isLocal?: boolean;
  previewStream?: MediaStream | null;
  subtitle?: string;
  title: string;
  videoTrack: Track | null;
};

export function MediaTrackTile({
  audioTrack,
  emptyLabel,
  isLocal = false,
  previewStream = null,
  subtitle,
  title,
  videoTrack
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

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

  useEffect(() => {
    const element = audioRef.current;
    if (!element || !audioTrack || isLocal) {
      return;
    }

    audioTrack.attach(element);
    void element.play().catch(() => undefined);

    return () => {
      audioTrack.detach(element);
    };
  }, [audioTrack, isLocal]);

  return (
    <div className="paper-panel overflow-hidden">
      <div className="relative aspect-video bg-[linear-gradient(180deg,#e5dfd7_0%,#d2cbc2_100%)]">
        {videoTrack || previewStream ? (
          <video ref={videoRef} autoPlay className="h-full w-full object-cover" muted={isLocal} playsInline />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm font-medium text-[var(--muted)]">
            {emptyLabel ?? "No camera feed"}
          </div>
        )}
        {!isLocal && audioTrack ? <audio ref={audioRef} autoPlay /> : null}
      </div>
      <div className="px-4 py-4">
        <p className="text-base font-semibold text-[var(--text)]">{title}</p>
        {subtitle ? <p className="mt-1 text-sm text-[var(--muted)]">{subtitle}</p> : null}
      </div>
    </div>
  );
}
