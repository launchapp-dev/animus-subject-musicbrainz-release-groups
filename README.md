# animus-subject-musicbrainz-release-groups

Animus subject backend for MusicBrainz release group search results.

The plugin queries the MusicBrainz release-group search API, maps release-group records into Animus subjects, and supports local filtering by status, assignee, labels, and update time.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `MUSICBRAINZ_RELEASE_GROUP_QUERY` | MusicBrainz Lucene release-group query. Defaults to `releasegroup:"News of the World" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3`. |
| `MUSICBRAINZ_RELEASE_GROUP_ARTIST_MBID` | Artist MBID filter appended to the query. |
| `MUSICBRAINZ_RELEASE_GROUP_PRIMARY_TYPE` | Primary type filter appended to the query, such as `Album` or `Single`. |
| `MUSICBRAINZ_RELEASE_GROUP_SECONDARY_TYPE` | Secondary type filter appended to the query, such as `Compilation` or `Live`. |
| `MUSICBRAINZ_USER_AGENT` | Meaningful MusicBrainz User-Agent with app and contact information. |
| `MUSICBRAINZ_API_URL` | API base URL. Defaults to `https://musicbrainz.org/ws/2`. |
| `MUSICBRAINZ_RELEASE_GROUP_LOCAL_QUERY` | Local text query applied after fetch. |
| `MUSICBRAINZ_RELEASE_GROUP_LIMIT` | Maximum release groups to return, 1-100. Defaults to `25`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-musicbrainz-release-groups
```
