import { describe, expect, it } from "vitest";

import { buildUniqueSlug, slugify } from "./slug.js";

describe("slug helpers", () => {
  it("slugifies display text", () => {
    expect(slugify("My Demo Workspace")).toBe("my-demo-workspace");
  });

  it("adds suffixes when requested", () => {
    expect(buildUniqueSlug("Demo", "2")).toBe("demo-2");
  });
});
