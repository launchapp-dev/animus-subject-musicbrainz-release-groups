import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-musicbrainz-release-groups";
const VERSION = "0.1.0";
const SUBJECT_KIND = "musicbrainz.release_group";
const DEFAULT_API_URL = "https://musicbrainz.org/ws/2";
const DEFAULT_QUERY = 'releasegroup:"News of the World" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3';
const DEFAULT_USER_AGENT = `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`;

interface Config {
  apiUrl: string;
  query: string;
  artistMbid?: string;
  primaryType?: string;
  secondaryType?: string;
  userAgent: string;
  localQuery?: string;
  limit: number;
}

interface MusicBrainzArtist {
  id?: string;
  name?: string;
  "sort-name"?: string;
  type?: string;
  country?: string;
  disambiguation?: string;
}

interface MusicBrainzArtistCredit {
  name?: string;
  joinphrase?: string;
  artist?: MusicBrainzArtist;
}

interface MusicBrainzRelease {
  id?: string;
  title?: string;
  date?: string;
  country?: string;
  status?: string;
}

interface MusicBrainzTag {
  count?: number;
  id?: string;
  name?: string;
  disambiguation?: string;
}

interface MusicBrainzReleaseGroup {
  id?: string;
  title?: string;
  score?: number;
  disambiguation?: string;
  "first-release-date"?: string;
  "primary-type"?: string;
  "secondary-types"?: string[] | null;
  "artist-credit"?: MusicBrainzArtistCredit[];
  releases?: MusicBrainzRelease[];
  tags?: MusicBrainzTag[];
  genres?: MusicBrainzTag[];
}

interface MusicBrainzReleaseGroupSearchResponse {
  created?: string;
  count?: number;
  offset?: number;
  "release-groups"?: MusicBrainzReleaseGroup[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("MUSICBRAINZ_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("MUSICBRAINZ_RELEASE_GROUP_QUERY") ?? DEFAULT_QUERY,
    artistMbid: optionalEnv("MUSICBRAINZ_RELEASE_GROUP_ARTIST_MBID"),
    primaryType: optionalEnv("MUSICBRAINZ_RELEASE_GROUP_PRIMARY_TYPE"),
    secondaryType: optionalEnv("MUSICBRAINZ_RELEASE_GROUP_SECONDARY_TYPE"),
    userAgent: optionalEnv("MUSICBRAINZ_USER_AGENT") ?? DEFAULT_USER_AGENT,
    localQuery: optionalEnv("MUSICBRAINZ_RELEASE_GROUP_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("MUSICBRAINZ_RELEASE_GROUP_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function releaseGroupSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseReleaseGroupSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const mbid = decodePart(raw).trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mbid)) {
    throw new Error(`expected id '${SUBJECT_KIND}:<release-group-mbid>', got '${id}'`);
  }
  return mbid;
}

function releaseGroupId(releaseGroup: MusicBrainzReleaseGroup): string {
  return releaseGroup.id ?? "";
}

function toIsoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = /^\d{4}$/.test(value) ? `${value}-01-01` : /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : value;
  const millis = Date.parse(normalized);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function artistCreditString(releaseGroup: MusicBrainzReleaseGroup): string | undefined {
  const credit = releaseGroup["artist-credit"] ?? [];
  const rendered = credit
    .map((part) => `${part.name ?? part.artist?.name ?? ""}${part.joinphrase ?? ""}`)
    .join("")
    .trim();
  return rendered || undefined;
}

function firstArtistName(releaseGroup: MusicBrainzReleaseGroup): string | undefined {
  const first = releaseGroup["artist-credit"]?.[0];
  return first?.name ?? first?.artist?.name;
}

function normalizedType(value: string | undefined): string {
  return value?.toLowerCase().replace(/\s+/g, "-") ?? "release-group";
}

function secondaryTypes(releaseGroup: MusicBrainzReleaseGroup): string[] {
  return releaseGroup["secondary-types"] ?? [];
}

function releaseCount(releaseGroup: MusicBrainzReleaseGroup): number {
  return releaseGroup.releases?.length ?? 0;
}

function tagNames(tags: MusicBrainzTag[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.name).filter((name): name is string => Boolean(name)))];
}

function nativeStatus(releaseGroup: MusicBrainzReleaseGroup): string {
  return normalizedType(releaseGroup["primary-type"]);
}

function statusFromRecord(releaseGroup: MusicBrainzReleaseGroup): SubjectStatus {
  if ((releaseGroup.score ?? 100) < 70) return "in-progress";
  return "ready";
}

function priorityFromRecord(releaseGroup: MusicBrainzReleaseGroup): number {
  if ((releaseGroup.score ?? 100) < 70) return 2;
  return 3;
}

function titleFromRecord(releaseGroup: MusicBrainzReleaseGroup): string {
  const artistCredit = artistCreditString(releaseGroup);
  const title = releaseGroup.title ?? releaseGroupId(releaseGroup);
  return artistCredit ? `${title} - ${artistCredit}` : title;
}

function labelsFromRecord(releaseGroup: MusicBrainzReleaseGroup): string[] {
  const labels = new Set<string>(["musicbrainz", "release-group", nativeStatus(releaseGroup)]);
  const artistName = firstArtistName(releaseGroup);
  if (artistName) labels.add(`artist:${artistName}`);
  if (releaseGroup["first-release-date"]) labels.add(`released:${releaseGroup["first-release-date"].slice(0, 4)}`);
  for (const type of secondaryTypes(releaseGroup)) labels.add(`secondary:${type}`);
  for (const genre of tagNames(releaseGroup.genres).slice(0, 3)) labels.add(`genre:${genre}`);
  if (releaseGroup.score !== undefined) labels.add(`score:${Math.floor(releaseGroup.score / 10) * 10}`);
  return [...labels];
}

function subjectFromRecord(_config: Config, releaseGroup: MusicBrainzReleaseGroup, fetchedAt = new Date().toISOString()): Subject {
  const releaseAt = toIsoDate(releaseGroup["first-release-date"]);
  const genres = tagNames(releaseGroup.genres);
  const releases = releaseCount(releaseGroup);
  return {
    id: releaseGroupSubjectId(releaseGroupId(releaseGroup)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(releaseGroup),
    description: [releaseGroup["primary-type"], releaseGroup["first-release-date"], genres[0], releases ? `${releases} releases` : undefined, releaseGroup.disambiguation].filter(Boolean).join(" ") || `MusicBrainz release group ${releaseGroupId(releaseGroup)}`,
    status: statusFromRecord(releaseGroup),
    created_at: releaseAt ?? fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(releaseGroup),
    assignee: firstArtistName(releaseGroup),
    url: releaseGroupId(releaseGroup) ? `https://musicbrainz.org/release-group/${releaseGroupId(releaseGroup)}` : undefined,
    native_status: nativeStatus(releaseGroup),
    priority: priorityFromRecord(releaseGroup),
    custom: {
      mbid: releaseGroupId(releaseGroup),
      title: releaseGroup.title,
      artist_credit: artistCreditString(releaseGroup),
      first_release_date: releaseGroup["first-release-date"],
      primary_type: releaseGroup["primary-type"],
      secondary_types: secondaryTypes(releaseGroup),
      disambiguation: releaseGroup.disambiguation,
      release_count: releases,
      releases: releaseGroup.releases,
      tags: releaseGroup.tags,
      genres: releaseGroup.genres,
      score: releaseGroup.score,
      raw: releaseGroup,
    },
  };
}

function queryWithConfiguredFilters(config: Config): string {
  const parts = [config.query];
  if (config.artistMbid) parts.push(`arid:${config.artistMbid}`);
  if (config.primaryType) parts.push(`primarytype:${config.primaryType}`);
  if (config.secondaryType) parts.push(`secondarytype:${config.secondaryType}`);
  return parts.join(" AND ");
}

function matchesConfiguredFilters(config: Config, releaseGroup: MusicBrainzReleaseGroup): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    releaseGroup.id,
    releaseGroup.title,
    releaseGroup.disambiguation,
    releaseGroup["first-release-date"],
    releaseGroup["primary-type"],
    secondaryTypes(releaseGroup).join(" "),
    artistCreditString(releaseGroup),
    releaseGroup["artist-credit"]?.map((credit) => credit.artist?.id).join(" "),
    releaseGroup.releases?.map((release) => [release.id, release.title, release.date, release.country, release.status].filter(Boolean).join(" ")).join(" "),
    tagNames(releaseGroup.tags).join(" "),
    tagNames(releaseGroup.genres).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, releaseGroup: MusicBrainzReleaseGroup, params: SubjectListParams): boolean {
  if (!releaseGroupId(releaseGroup) || !matchesConfiguredFilters(config, releaseGroup)) return false;
  const subject = subjectFromRecord(config, releaseGroup);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class MusicBrainzReleaseGroupsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      try {
        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            "User-Agent": this.config.userAgent,
          },
        });
        const text = await response.text();
        if (response.status === 503 || response.status === 429) {
          lastError = new Error(`MusicBrainz API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
          continue;
        }
        if (!response.ok) throw new Error(`MusicBrainz API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
        return JSON.parse(text) as T;
      } catch (err) {
        lastError = err;
        if (attempt === 2) break;
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async list(): Promise<MusicBrainzReleaseGroup[]> {
    const response = await this.requestJson<MusicBrainzReleaseGroupSearchResponse>("/release-group/", {
      query: queryWithConfiguredFilters(this.config),
      fmt: "json",
      limit: this.config.limit,
    });
    return response["release-groups"] ?? [];
  }

  async get(id: string): Promise<MusicBrainzReleaseGroup> {
    return this.requestJson<MusicBrainzReleaseGroup>(`/release-group/${encodePart(id)}`, {
      fmt: "json",
      inc: "artists+releases+tags+genres",
    });
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: MusicBrainzReleaseGroupsClient; config: Config } | null = null;
  const runtime = (): { client: MusicBrainzReleaseGroupsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new MusicBrainzReleaseGroupsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseReleaseGroupSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["album", "single", "ep", "broadcast", "other", "release-group"],
        status_dispatch_hints: [{ native_status: "album", status: "ready" }],
        custom_fields: ["mbid", "title", "artist_credit", "first_release_date", "primary_type", "secondary_types", "disambiguation", "release_count", "releases", "tags", "genres", "score", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  MusicBrainzReleaseGroupsClient,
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
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "MusicBrainz release group search subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "MUSICBRAINZ_RELEASE_GROUP_QUERY", description: `Optional MusicBrainz Lucene release-group query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "MUSICBRAINZ_RELEASE_GROUP_ARTIST_MBID", description: "Optional MusicBrainz artist MBID filter appended to the release-group query.", required: false },
    { name: "MUSICBRAINZ_RELEASE_GROUP_PRIMARY_TYPE", description: "Optional primary type filter appended to the release-group query, such as Album or Single.", required: false },
    { name: "MUSICBRAINZ_RELEASE_GROUP_SECONDARY_TYPE", description: "Optional secondary type filter appended to the release-group query, such as Compilation or Live.", required: false },
    { name: "MUSICBRAINZ_USER_AGENT", description: "Optional meaningful MusicBrainz User-Agent with app and contact information.", required: false },
    { name: "MUSICBRAINZ_API_URL", description: `Optional MusicBrainz API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "MUSICBRAINZ_RELEASE_GROUP_LOCAL_QUERY", description: "Optional local text query applied to release groups after fetch.", required: false },
    { name: "MUSICBRAINZ_RELEASE_GROUP_LIMIT", description: "Optional maximum release-group count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
