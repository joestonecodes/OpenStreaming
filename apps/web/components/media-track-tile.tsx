"use client";

import { Track } from "livekit-client";
import { useEffect, useRef } from "react";

type Props = {
  audioTrack: Track | null;
  emptyLabel?: string;
  isLocal?: boolean;
  subtitle?: string;
  title: string;
  videoTrack: Track | null;
};

export function MediaTrackTile({ audioTrack, emptyLabel, isLocal = false, subtitle, title, videoTrack }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !videoTrack) {
      return;
    }

    videoTrack.attach(element);
    return () => {
      videoTrack.detach(element);
    };
  }, [videoTrack]);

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
    <div className="overflow-hidden border border-[var(--border)] bg-white shadow-panel">
      <div className="relative aspect-video bg-frame">
        {videoTrack ? (
          <video ref={videoRef} autoPlay className="h-full w-full object-cover" muted={isLocal} playsInline />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm font-medium text-white/80">
            {emptyLabel ?? "No camera feed"}
          </div>
        )}
        {!isLocal && audioTrack ? <audio ref={audioRef} autoPlay /> : null}
      </div>
      <div className="px-4 py-4">
        <p className="text-base font-semibold text-ink">{title}</p>
        {subtitle ? <p className="mt-1 text-sm text-[var(--muted)]">{subtitle}</p> : null}
      </div>
    </div>
  );
}
