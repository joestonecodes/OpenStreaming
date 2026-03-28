import { describe, expect, it } from "vitest";

import { validateRtmpUrl } from "./destinations.js";

describe("destination validation", () => {
  it("accepts rtmp urls", () => {
    expect(validateRtmpUrl("rtmps://live.example.com/app").protocol).toBe("rtmps:");
  });

  it("rejects non-rtmp urls", () => {
    expect(() => validateRtmpUrl("https://example.com")).toThrowError(/rtmp/i);
  });
});
