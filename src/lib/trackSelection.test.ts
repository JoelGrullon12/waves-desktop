import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, selectedInOrder, selectTrack } from "@/lib/trackSelection";

const ORDER = ["a", "b", "c", "d", "e"];
const click = (trackId: string, isToggle = false, isRange = false) => ({ trackId, isToggle, isRange });
const ids = (selection: { selectedIds: ReadonlySet<string> }) => [...selection.selectedIds].sort();

describe("selectTrack", () => {
  it("selects one row with a plain click", () => {
    const first = selectTrack(EMPTY_SELECTION, click("b"), ORDER);
    expect(ids(selectTrack(first, click("d"), ORDER))).toEqual(["d"]);
  });

  it("adds and removes rows with Ctrl", () => {
    let selection = selectTrack(EMPTY_SELECTION, click("b"), ORDER);
    selection = selectTrack(selection, click("d", true), ORDER);
    expect(ids(selection)).toEqual(["b", "d"]);
    selection = selectTrack(selection, click("b", true), ORDER);
    expect(ids(selection)).toEqual(["d"]);
  });

  it("selects a range with Shift from the anchor, either direction", () => {
    const anchored = selectTrack(EMPTY_SELECTION, click("b"), ORDER);
    expect(ids(selectTrack(anchored, click("d", false, true), ORDER))).toEqual(["b", "c", "d"]);
    const backwards = selectTrack(EMPTY_SELECTION, click("d"), ORDER);
    expect(ids(selectTrack(backwards, click("a", false, true), ORDER))).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps the anchor so a second Shift click moves the range end", () => {
    let selection = selectTrack(EMPTY_SELECTION, click("c"), ORDER);
    selection = selectTrack(selection, click("e", false, true), ORDER);
    selection = selectTrack(selection, click("a", false, true), ORDER);
    expect(ids(selection)).toEqual(["a", "b", "c"]);
  });

  it("adds a range to the selection with Ctrl+Shift", () => {
    let selection = selectTrack(EMPTY_SELECTION, click("a"), ORDER);
    selection = selectTrack(selection, click("d", true), ORDER);
    selection = selectTrack(selection, click("e", true, true), ORDER);
    expect(ids(selection)).toEqual(["a", "d", "e"]);
  });

  it("treats Shift without an anchor as a plain click", () => {
    expect(ids(selectTrack(EMPTY_SELECTION, click("c", false, true), ORDER))).toEqual(["c"]);
  });
});

describe("selectedInOrder", () => {
  it("returns the selected items in list order", () => {
    const selection = { selectedIds: new Set(["d", "a"]), anchorId: "d" };
    expect(selectedInOrder(ORDER.map((id) => ({ id })), selection).map((item) => item.id)).toEqual(["a", "d"]);
  });
});
