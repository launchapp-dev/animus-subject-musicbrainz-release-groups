import { describe, expect, it } from "vitest";
import {
  artistCreditString,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseReleaseGroupSubjectId,
  priorityFromRecord,
  queryWithConfiguredFilters,
  releaseCount,
  releaseGroupId,
  releaseGroupSubjectId,
  secondaryTypes,
  statusFromRecord,
  subjectFromRecord,
  tagNames,
  titleFromRecord,
  toIsoDate,
} from "./index";

const config = {
  apiUrl: "https://musicbrainz.org/ws/2",
  query: 'releasegroup:"News of the World"',
  userAgent: "animus-test/0.1 (mailto:opensource@launchapp.dev)",
  limit: 25,
};

const releaseGroup = {
  id: "c172ea98-3a82-3254-b8ad-25a4f465ba03",
  title: "News of the World",
  "first-release-date": "1977-10-28",
  "primary-type": "Album",
  "secondary-types": ["Compilation"],
  score: 100,
  "artist-credit": [
    {
      name: "Queen",
      joinphrase: "",
      artist: {
        id: "0383dadf-2a4e-4d10-a46a-e9e041da8eb3",
        name: "Queen",
        "sort-name": "Queen",
        type: "Group",
        country: "GB",
      },
    },
  ],
  releases: [{ id: "686abb7b-4d21-31bc-871d-e6cbb5a93b13", title: "News of the World", date: "1977-11-03", country: "US", status: "Official" }],
  tags: [{ name: "hard rock", count: 13 }],
  genres: [{ id: "51cb9f91-e6a2-41bf-891f-e78e3f1e52ab", name: "hard rock", count: 13 }],
};

describe("MusicBrainz release group helpers", () => {
  it("builds ids", () => {
    expect(releaseGroupSubjectId(releaseGroup.id)).toBe("musicbrainz.release_group:c172ea98-3a82-3254-b8ad-25a4f465ba03");
    expect(parseReleaseGroupSubjectId("musicbrainz.release_group:c172ea98-3a82-3254-b8ad-25a4f465ba03")).toBe(releaseGroup.id);
    expect(() => parseReleaseGroupSubjectId("musicbrainz.release_group:not-a-mbid")).toThrow(/expected id/);
  });

  it("maps release groups to subjects", () => {
    const subject = subjectFromRecord(config, releaseGroup, "2026-05-30T07:00:00Z");
    expect(subject.id).toBe("musicbrainz.release_group:c172ea98-3a82-3254-b8ad-25a4f465ba03");
    expect(subject.kind).toBe("musicbrainz.release_group");
    expect(subject.title).toBe("News of the World - Queen");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("album");
    expect(subject.assignee).toBe("Queen");
    expect(subject.priority).toBe(3);
    expect(subject.url).toBe("https://musicbrainz.org/release-group/c172ea98-3a82-3254-b8ad-25a4f465ba03");
    expect(subject.custom?.release_count).toBe(1);
  });

  it("extracts release group fields", () => {
    expect(releaseGroupId(releaseGroup)).toBe(releaseGroup.id);
    expect(titleFromRecord(releaseGroup)).toBe("News of the World - Queen");
    expect(artistCreditString(releaseGroup)).toBe("Queen");
    expect(secondaryTypes(releaseGroup)).toEqual(["Compilation"]);
    expect(releaseCount(releaseGroup)).toBe(1);
    expect(tagNames(releaseGroup.genres)).toEqual(["hard rock"]);
    expect(nativeStatus({ ...releaseGroup, "primary-type": "EP" })).toBe("ep");
    expect(statusFromRecord({ ...releaseGroup, score: 57 })).toBe("in-progress");
    expect(priorityFromRecord({ ...releaseGroup, score: 57 })).toBe(2);
  });

  it("labels and filters release groups", () => {
    expect(labelsFromRecord(releaseGroup)).toEqual(["musicbrainz", "release-group", "album", "artist:Queen", "released:1977", "secondary:Compilation", "genre:hard rock", "score:100"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "hard rock" }, releaseGroup)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, releaseGroup)).toBe(false);
    expect(matchesFilters(config, releaseGroup, { labels_all: ["musicbrainz", "release-group"] })).toBe(true);
  });

  it("normalizes query and dates", () => {
    expect(queryWithConfiguredFilters({ ...config, artistMbid: "0383dadf-2a4e-4d10-a46a-e9e041da8eb3", primaryType: "Album", secondaryType: "Compilation" })).toBe(
      'releasegroup:"News of the World" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3 AND primarytype:Album AND secondarytype:Compilation',
    );
    expect(toIsoDate("1977")).toBe("1977-01-01T00:00:00.000Z");
    expect(toIsoDate("1977-10")).toBe("1977-10-01T00:00:00.000Z");
  });
});
