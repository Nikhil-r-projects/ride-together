import { describe, it, expect, beforeEach } from "vitest";
import { loadSaved, toggleSaved, setLabel, clearLabel, removeSaved, isSaved, labelled } from "@/lib/savedPlaces";

const cafe = { lat: 12.97, lng: 77.59, name: "Third Wave Coffee" };
const office = { lat: 12.93, lng: 77.62, name: "Office" };

describe("saved places (Home, Work, starred)", () => {
  beforeEach(() => localStorage.clear());

  it("stars and un-stars a place, and remembers it", () => {
    let list = toggleSaved(loadSaved(), cafe);
    expect(isSaved(list, cafe)).toBe(true);
    expect(isSaved(loadSaved(), { lat: 12.97005, lng: 77.59005 })).toBe(true); // same spot, a few metres off
    list = toggleSaved(list, cafe);
    expect(loadSaved()).toHaveLength(0);
  });

  it("keeps only one Home and one Work", () => {
    let list = setLabel(loadSaved(), cafe, "home");
    list = setLabel(list, office, "home");
    expect(labelled(list, "home")?.name).toBe("Office");
    expect(list.filter(p => p.label === "home")).toHaveLength(1);
    list = setLabel(list, cafe, "work");
    expect(labelled(loadSaved(), "work")?.name).toBe("Third Wave Coffee");
    list = clearLabel(list, "work");
    expect(labelled(list, "work")).toBeNull();
  });

  it("un-starring Home doesn't delete Home", () => {
    const list = setLabel(loadSaved(), cafe, "home");
    expect(labelled(toggleSaved(list, cafe), "home")).not.toBeNull();
    expect(removeSaved(list, cafe)).toHaveLength(0);
  });

  it("ignores broken or tampered storage", () => {
    localStorage.setItem("mapz:saved-places", JSON.stringify([{ name: "x", lat: 999, lng: 0 }, { name: 5 }, "junk", cafe]));
    expect(loadSaved().map(p => p.name)).toEqual(["Third Wave Coffee"]);
    localStorage.setItem("mapz:saved-places", "{not json");
    expect(loadSaved()).toEqual([]);
  });
});
