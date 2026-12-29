/** A highlight as the database's functions answer it (0580, `app_private.highlight_json`). No imports. */
export type Highlight = {
  id: string
  player_id: string
  player: string
  team: string | null
  source: 'trim' | 'upload'
  video_id: string | null
  start_ms: number | null
  end_ms: number | null
  storage_path: string | null
  duration_ms: number
  video: { kind: 'link' | 'upload'; url: string | null; storage_path: string | null } | null
  event: { id: string; title: string; starts_at: string } | null
  minute: number | null
  kind: string
  note: string | null
  created_at: string
  by_me: boolean
  reviewed: boolean
  reaction: string | null
  shared_with_team: boolean
  hidden: boolean
  hidden_reason: string | null
  in_plan: boolean
  feedback: { id: string; body: string; at: string; by: string }[]
  can_coach?: boolean
  can_remove?: boolean
  reported_by_me?: boolean
}
export type HiddenHighlight = { id: string; hidden: true; hidden_reason: string | null; kind: string; created_at?: string }
