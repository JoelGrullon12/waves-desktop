import { describe, expect, it } from "vitest";
import { membershipState, plannedChanges, tracksMissingFrom } from "@/lib/playlistMembership";

const memberships = new Map([
  ["t1", new Set(["p1", "p2"])],
  ["t2", new Set(["p1"])],
]);

describe("membershipState", () => {
  it("tells whether a playlist holds all, some or none of the tracks", () => {
    expect(membershipState("p1", ["t1", "t2"], memberships)).toBe("all");
    expect(membershipState("p2", ["t1", "t2"], memberships)).toBe("some");
    expect(membershipState("p3", ["t1", "t2"], memberships)).toBe("none");
  });

  it("knows only the source playlist without the local copy", () => {
    expect(membershipState("p1", ["t1"], null, "p9")).toBe("unknown");
    expect(membershipState("p9", ["t1"], null, "p9")).toBe("all");
  });
});

describe("tracksMissingFrom", () => {
  it("leaves out the tracks a playlist already holds", () => {
    expect(tracksMissingFrom("p2", ["t1", "t2"], memberships)).toEqual(["t2"]);
    expect(tracksMissingFrom("p3", ["t1", "t2"], null)).toEqual(["t1", "t2"]);
    expect(tracksMissingFrom("p9", ["t1"], null, "p9")).toEqual([]);
  });
});

describe("plannedChanges", () => {
  it("adds where something is missing and removes only what is known to be there", () => {
    const states: Record<string, ReturnType<typeof membershipState>> = {
      full: "all",
      partial: "some",
      empty: "none",
      unknown: "unknown",
    };
    const wanted = new Map([
      ["full", true],
      ["partial", true],
      ["empty", false],
      ["unknown", false],
    ]);
    expect(plannedChanges(wanted, (id) => states[id])).toEqual([{ playlistId: "partial", change: "add" }]);
    expect(plannedChanges(new Map([["full", false], ["partial", false]]), (id) => states[id])).toEqual([
      { playlistId: "full", change: "remove" },
      { playlistId: "partial", change: "remove" },
    ]);
  });
});
