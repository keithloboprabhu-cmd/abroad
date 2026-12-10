import { beforeEach, describe, expect, it } from "vitest";
import { getProfile, searchProfiles } from "@/data/publicProfiles";
import { whereIs } from "./friends";
import { useSemester } from "./store";

describe("finding friends on Abroad!", () => {
  it("matches a handle, a first name or a last name, and ignores a leading @", () => {
    expect(searchProfiles("@jonahk").map((p) => p.handle)).toEqual(["jonahk"]);
    expect(searchProfiles("ella").map((p) => p.name)).toEqual(["Ella Whitaker"]);
    expect(searchProfiles("chen").map((p) => p.name)).toEqual(["Zoe Chen"]);
  });

  it("waits for two letters and finds nothing for a stranger", () => {
    expect(searchProfiles("e")).toEqual([]);
    expect(searchProfiles("nobody here")).toEqual([]);
  });
});

describe("linked and manual friends", () => {
  beforeEach(() => useSemester.getState().reset());

  it("adds a friend from their account with their calendar, once", () => {
    const store = useSemester.getState();
    store.addFriendFromProfile("acct-ella");
    store.addFriendFromProfile("acct-ella");
    const { friends, presences } = useSemester.getState();
    expect(friends).toHaveLength(1);
    expect(friends[0]).toMatchObject({ name: "Ella Whitaker", programCityId: "madrid", canHost: true, accountId: "acct-ella" });
    expect(presences.map((p) => [p.cityId, p.start, p.source])).toEqual([
      ["lisbon", "2027-02-12", "calendar"],
      ["paris", "2027-03-19", "calendar"],
    ]);
  });

  it("keeps calendar trips out of your hands", () => {
    useSemester.getState().addFriendFromProfile("acct-ella");
    const first = useSemester.getState().presences[0];
    useSemester.getState().removePresence(first.id);
    expect(useSemester.getState().presences).toHaveLength(2);
  });

  it("re-reads linked calendars without touching trips you added for others", () => {
    const store = useSemester.getState();
    store.addFriendFromProfile("acct-jonah");
    store.addFriend({ name: "Sam", programCityId: "rome", canHost: false });
    const sam = useSemester.getState().friends.find((f) => f.name === "Sam")!;
    store.addPresence({ friendId: sam.id, cityId: "naples", start: "2027-03-05", end: "2027-03-07", canHost: false });
    store.syncLinkedFriends();
    store.syncLinkedFriends();
    const { presences } = useSemester.getState();
    expect(presences.filter((p) => p.source === "calendar")).toHaveLength(getProfile("acct-jonah")!.away.length);
    expect(presences.filter((p) => p.friendId === sam.id).map((p) => p.cityId)).toEqual(["naples"]);
  });

  it("assumes a friend with no account is in their city every weekend until you add a trip", () => {
    useSemester.getState().addFriend({ name: "Sam", programCityId: "rome", canHost: true });
    const { friends, presences } = useSemester.getState();
    expect(whereIs(friends[0], presences, { start: "2027-02-13", end: "2027-02-14" })).toMatchObject({ cityId: "rome", presence: null, canHost: true });
  });
});
