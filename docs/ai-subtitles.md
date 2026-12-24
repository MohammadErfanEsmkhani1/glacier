# Glacier subtitle tracks

Subtitle tracks are independent from the existing Experience feature. A track belongs to one catalogue title and, for series, a specific season and episode.

## Capabilities

- Upload original SRT, WebVTT, ASS, or SSA files (UTF-8; maximum 25 MB per track).
- Keep the original file in a private Supabase Storage bucket.
- Parse subtitle cues and group dialogue into timestamped windows of about 60 seconds with a 15-second overlap.
- Generate multilingual-e5-small embeddings in the browser and save each window as an AI Discovery scene/dialogue document.
- Show visitor downloads on the title page only when the track is approved and download permission is enabled.
- Preserve source name, source URL, licence/permission basis, attribution, checksum, language, and episode metadata.

## Apply the migration

Run **supabase/migrations/202612240001_ai_subtitle_tracks.sql** manually in the Supabase SQL Editor after the AI Discovery migration has been applied.

It creates:
- public.ai_subtitle_tracks for track metadata and independent AI/download permissions.
- A private Storage bucket named glacier-subtitles.
- Admin-only upload/update/delete policies.
- A public read/signing policy limited to tracks that are both approved and explicitly allowed for download.

The migration does not copy, modify, or delete existing title data or Experience tables. It creates a new AI-specific table and bucket. Review the SQL before applying it to a shared Supabase project.

## Upload and review workflow

1. Apply the migration above.
2. Sign in as a Glacier administrator and open **Admin → AI Library → Subtitle library**.
3. Choose the title, language, subtitle file, and (for series) season and episode.
4. Record the source, URL, licence/permission basis, and attribution.
5. Explicitly select **Permit AI processing** if the source terms permit AI processing.
6. Explicitly select **Permit visitor downloads** only if redistribution of the original file is permitted.
7. Upload. The original file and track metadata are saved as a draft. If AI processing was selected, timestamped AI documents are also created as drafts.
8. Approve the track in Subtitle library. Separately review and approve its AI documents in the Knowledge documents list. Track approval does not automatically publish AI text.

A draft or rejected track remains private. An approved track with download permission is displayed on its title page using a short-lived signed URL. If download permission is disabled, the original file remains private even if the track is approved for internal management.

## AI search behavior

The chunks preserve timestamps and, for series, season/episode numbers. The current search RPC returns the best document per title, so a dialogue match points to the relevant title and its matched excerpt. Detailed player seek links are not generated because Glacier does not host or control the video playback timeline.

AI document approval and subtitle-file download permission are separate. A subtitle source may be suitable for internal AI processing but not redistribution, or suitable for download but not AI processing.

## Large corpora

The Admin upload is intended for individual subtitle tracks. It is not designed for very large datasets such as the multi-gigabyte Filimo ASR corpus. Those require a separate server-side preprocessing/import pipeline with source-specific rights review, title/episode mapping, deduplication, and incremental embedding jobs.
