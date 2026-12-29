export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      academies: {
        Row: {
          active_kids_provider: boolean
          block_rsvp_when_overdue: boolean
          card_fee_passthrough: boolean
          club_mode: boolean
          contact_email: string | null
          created_at: string
          created_by: string | null
          directory_visibility: Database["public"]["Enums"]["directory_visibility"]
          dm_policy: Database["public"]["Enums"]["dm_policy"]
          fee_reminders: boolean
          first_link_at: string | null
          founded_by_claim: boolean
          id: string
          leaderboards_audience: string
          leaderboards_min_age: number
          logo_url: string | null
          miniroos_scores: boolean
          name: string
          overdue_grace_days: number
          photo_required: boolean
          plan: string
          playfootball_fees_disclosed_at: string | null
          playfootball_fees_disclosed_season: string | null
          playfootball_url: string | null
          primary_colour: string
          public_player_names: Database["public"]["Enums"]["public_names_mode"]
          requires_playfootball: boolean
          secondary_colour: string | null
          setup_completed_at: string | null
          setup_started_at: string
          sibling_discount_bps: number[]
          slug: string
          standdown_days: number
          suburb: string | null
          timezone: string
          two_step_asked_at: string | null
          two_step_required: boolean
          type: Database["public"]["Enums"]["org_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_kids_provider?: boolean
          block_rsvp_when_overdue?: boolean
          card_fee_passthrough?: boolean
          club_mode?: boolean
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          directory_visibility?: Database["public"]["Enums"]["directory_visibility"]
          dm_policy?: Database["public"]["Enums"]["dm_policy"]
          fee_reminders?: boolean
          first_link_at?: string | null
          founded_by_claim?: boolean
          id?: string
          leaderboards_audience?: string
          leaderboards_min_age?: number
          logo_url?: string | null
          miniroos_scores?: boolean
          name: string
          overdue_grace_days?: number
          photo_required?: boolean
          plan?: string
          playfootball_fees_disclosed_at?: string | null
          playfootball_fees_disclosed_season?: string | null
          playfootball_url?: string | null
          primary_colour?: string
          public_player_names?: Database["public"]["Enums"]["public_names_mode"]
          requires_playfootball?: boolean
          secondary_colour?: string | null
          setup_completed_at?: string | null
          setup_started_at?: string
          sibling_discount_bps?: number[]
          slug: string
          standdown_days?: number
          suburb?: string | null
          timezone?: string
          two_step_asked_at?: string | null
          two_step_required?: boolean
          type?: Database["public"]["Enums"]["org_type"]
          updated_at?: string
        }
        Update: {
          active_kids_provider?: boolean
          block_rsvp_when_overdue?: boolean
          card_fee_passthrough?: boolean
          club_mode?: boolean
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          directory_visibility?: Database["public"]["Enums"]["directory_visibility"]
          dm_policy?: Database["public"]["Enums"]["dm_policy"]
          fee_reminders?: boolean
          first_link_at?: string | null
          founded_by_claim?: boolean
          id?: string
          leaderboards_audience?: string
          leaderboards_min_age?: number
          logo_url?: string | null
          miniroos_scores?: boolean
          name?: string
          overdue_grace_days?: number
          photo_required?: boolean
          plan?: string
          playfootball_fees_disclosed_at?: string | null
          playfootball_fees_disclosed_season?: string | null
          playfootball_url?: string | null
          primary_colour?: string
          public_player_names?: Database["public"]["Enums"]["public_names_mode"]
          requires_playfootball?: boolean
          secondary_colour?: string | null
          setup_completed_at?: string | null
          setup_started_at?: string
          sibling_discount_bps?: number[]
          slug?: string
          standdown_days?: number
          suburb?: string | null
          timezone?: string
          two_step_asked_at?: string | null
          two_step_required?: boolean
          type?: Database["public"]["Enums"]["org_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "academies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_billing: {
        Row: {
          academy_id: string
          becs_enabled: boolean
          charges_enabled: boolean
          connected_at: string | null
          country: string
          currency: string
          details_submitted: boolean
          payouts_enabled: boolean
          requirements: Json | null
          stripe_account_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          becs_enabled?: boolean
          charges_enabled?: boolean
          connected_at?: string | null
          country?: string
          currency?: string
          details_submitted?: boolean
          payouts_enabled?: boolean
          requirements?: Json | null
          stripe_account_id?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          becs_enabled?: boolean
          charges_enabled?: boolean
          connected_at?: string | null
          country?: string
          currency?: string
          details_submitted?: boolean
          payouts_enabled?: boolean
          requirements?: Json | null
          stripe_account_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "academy_billing_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: true
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_extras: {
        Row: {
          academy_id: string
          added_at: string
          added_by: string | null
          feature: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_at?: string
          added_by?: string | null
          feature: string
        }
        Update: {
          academy_id?: string
          added_at?: string
          added_by?: string | null
          feature?: string
        }
        Relationships: [
          {
            foreignKeyName: "academy_extras_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_extras_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_features: {
        Row: {
          academy_id: string
          changed_at: string
          changed_by: string | null
          enabled: boolean
          feature: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          changed_at?: string
          changed_by?: string | null
          enabled: boolean
          feature: string
        }
        Update: {
          academy_id?: string
          changed_at?: string
          changed_by?: string | null
          enabled?: boolean
          feature?: string
        }
        Relationships: [
          {
            foreignKeyName: "academy_features_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_features_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_invites: {
        Row: {
          academy_name_hint: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          note: string | null
          redeemed_academy: string | null
          redeemed_at: string | null
          redeemed_by: string | null
          revoked_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          academy_name_hint?: string | null
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          note?: string | null
          redeemed_academy?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          revoked_at?: string | null
          token?: string
        }
        Update: {
          academy_name_hint?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          note?: string | null
          redeemed_academy?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "academy_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_invites_redeemed_academy_fkey"
            columns: ["redeemed_academy"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_invites_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_members: {
        Row: {
          academy_id: string
          id: string
          invited_by: string | null
          joined_at: string
          profile_id: string
          removed_at: string | null
          role: Database["public"]["Enums"]["academy_role"]
          roles: Database["public"]["Enums"]["academy_role"][]
          status: Database["public"]["Enums"]["member_status"]
          via_family: boolean
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          profile_id: string
          removed_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          roles?: Database["public"]["Enums"]["academy_role"][]
          status?: Database["public"]["Enums"]["member_status"]
          via_family?: boolean
        }
        Update: {
          academy_id?: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          profile_id?: string
          removed_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          roles?: Database["public"]["Enums"]["academy_role"][]
          status?: Database["public"]["Enums"]["member_status"]
          via_family?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "academy_members_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academy_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academy_sponsors: {
        Row: {
          academy_id: string
          active: boolean
          created_at: string
          id: string
          logo_url: string | null
          name: string
          slots: string[]
          sort: number
          tagline: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          active?: boolean
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          slots?: string[]
          sort?: number
          tagline?: string | null
          url?: string | null
        }
        Update: {
          academy_id?: string
          active?: boolean
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          slots?: string[]
          sort?: number
          tagline?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "academy_sponsors_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      account_emails: {
        Row: {
          created_at: string
          email: string
          news_opt_in_at: string | null
          profile_id: string
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          news_opt_in_at?: string | null
          profile_id: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          news_opt_in_at?: string | null
          profile_id?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_emails_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_log: {
        Row: {
          academy_id: string
          action: string
          actor_id: string | null
          at: string
          detail: NonNullable<Json>
          id: number
          subject_id: string | null
          subject_kind: string | null
          subject_name: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          action: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          subject_id?: string | null
          subject_kind?: string | null
          subject_name?: string | null
        }
        Update: {
          academy_id?: string
          action?: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          subject_id?: string | null
          subject_kind?: string | null
          subject_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analysis_pro_intents: {
        Row: {
          academy_id: string | null
          buyer_id: string
          created_at: string
          family_child_id: string | null
          id: string
          plan: string
          platform: string
          player_id: string | null
          product_id: string | null
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          buyer_id: string
          created_at?: string
          family_child_id?: string | null
          id?: string
          plan: string
          platform: string
          player_id?: string | null
          product_id?: string | null
          used_at?: string | null
        }
        Update: {
          academy_id?: string | null
          buyer_id?: string
          created_at?: string
          family_child_id?: string | null
          id?: string
          plan?: string
          platform?: string
          player_id?: string | null
          product_id?: string | null
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analysis_pro_intents_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analysis_pro_intents_family_child_id_fkey"
            columns: ["family_child_id"]
            isOneToOne: false
            referencedRelation: "family_children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analysis_pro_intents_player_fk"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      attendance_details: {
        Row: {
          academy_id: string
          event_id: string
          player_id: string
          reason: string | null
          reason_note: string | null
          set_by: string | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          event_id: string
          player_id: string
          reason?: string | null
          reason_note?: string | null
          set_by?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          event_id?: string
          player_id?: string
          reason?: string | null
          reason_note?: string | null
          set_by?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_details_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_details_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "attendance_details_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "attendance_details_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bans: {
        Row: {
          academy_id: string
          ends_on: string | null
          id: string
          issued_at: string
          issued_by: string | null
          lift_note: string | null
          lifted_at: string | null
          lifted_by: string | null
          note: string | null
          person_name: string | null
          player_id: string | null
          profile_id: string | null
          reason: string
          starts_on: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          ends_on?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          lift_note?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          note?: string | null
          person_name?: string | null
          player_id?: string | null
          profile_id?: string | null
          reason: string
          starts_on?: string
        }
        Update: {
          academy_id?: string
          ends_on?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          lift_note?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          note?: string | null
          person_name?: string | null
          player_id?: string | null
          profile_id?: string | null
          reason?: string
          starts_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "bans_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_jobs: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          done_at: string | null
          id: number
          kind: string
          last_error: string | null
          payload: NonNullable<Json>
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          done_at?: string | null
          id?: number
          kind: string
          last_error?: string | null
          payload?: NonNullable<Json>
          result?: Json | null
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          done_at?: string | null
          id?: number
          kind?: string
          last_error?: string | null
          payload?: NonNullable<Json>
          result?: Json | null
        }
        Relationships: []
      }
      calendar_feeds: {
        Row: {
          created_at: string
          last_read_at: string | null
          profile_id: string
          read_count: number
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_read_at?: string | null
          profile_id: string
          read_count?: number
          token?: string
        }
        Update: {
          created_at?: string
          last_read_at?: string | null
          profile_id?: string
          read_count?: number
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_feeds_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      casual_staff_pay: {
        Row: {
          academy_id: string
          amount_cents: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          paid_on: string | null
          person_name: string
          quantity: number
          rate_cents: number
          unit: string
          updated_at: string
          worked_on: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          paid_on?: string | null
          person_name: string
          quantity: number
          rate_cents: number
          unit?: string
          updated_at?: string
          worked_on: string
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          paid_on?: string | null
          person_name?: string
          quantity?: number
          rate_cents?: number
          unit?: string
          updated_at?: string
          worked_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "casual_staff_pay_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casual_staff_pay_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_members: {
        Row: {
          academy_id: string
          channel_id: string
          id: string
          joined_at: string
          last_read_at: string
          muted: boolean
          profile_id: string
          role: Database["public"]["Enums"]["channel_member_role"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          channel_id: string
          id?: string
          joined_at?: string
          last_read_at?: string
          muted?: boolean
          profile_id: string
          role?: Database["public"]["Enums"]["channel_member_role"]
        }
        Update: {
          academy_id?: string
          channel_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string
          muted?: boolean
          profile_id?: string
          role?: Database["public"]["Enums"]["channel_member_role"]
        }
        Relationships: [
          {
            foreignKeyName: "channel_members_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_members_channel_fkey"
            columns: ["channel_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "channel_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      channels: {
        Row: {
          academy_id: string
          age_group: string | null
          archived_at: string | null
          audience: string
          competition_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          dm_key: string | null
          icon_url: string | null
          id: string
          name: string | null
          posting_mode: Database["public"]["Enums"]["posting_mode"]
          restrictions: NonNullable<Json>
          status: Database["public"]["Enums"]["channel_status"]
          stream_id: string | null
          team_id: string | null
          type: Database["public"]["Enums"]["channel_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          age_group?: string | null
          archived_at?: string | null
          audience?: string
          competition_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          dm_key?: string | null
          icon_url?: string | null
          id?: string
          name?: string | null
          posting_mode?: Database["public"]["Enums"]["posting_mode"]
          restrictions?: NonNullable<Json>
          status?: Database["public"]["Enums"]["channel_status"]
          stream_id?: string | null
          team_id?: string | null
          type: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          age_group?: string | null
          archived_at?: string | null
          audience?: string
          competition_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          dm_key?: string | null
          icon_url?: string | null
          id?: string
          name?: string | null
          posting_mode?: Database["public"]["Enums"]["posting_mode"]
          restrictions?: NonNullable<Json>
          status?: Database["public"]["Enums"]["channel_status"]
          stream_id?: string | null
          team_id?: string | null
          type?: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channels_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channels_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channels_stream_fkey"
            columns: ["stream_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "streams"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "channels_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      child_analysis_pro: {
        Row: {
          academy_id: string | null
          buyer_id: string | null
          cancel_at_period_end: boolean
          comp_reason: string | null
          created_at: string
          currency: string | null
          current_period_end: string | null
          current_period_start: string | null
          ended_reason: string | null
          family_child_id: string | null
          id: string
          past_due_since: string | null
          plan: string | null
          player_id: string | null
          price_cents: number | null
          refund_cents: number | null
          source: string
          status: string
          store_original_id: string | null
          store_product_id: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          superseded_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          buyer_id?: string | null
          cancel_at_period_end?: boolean
          comp_reason?: string | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          ended_reason?: string | null
          family_child_id?: string | null
          id?: string
          past_due_since?: string | null
          plan?: string | null
          player_id?: string | null
          price_cents?: number | null
          refund_cents?: number | null
          source: string
          status: string
          store_original_id?: string | null
          store_product_id?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          superseded_at?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string | null
          buyer_id?: string | null
          cancel_at_period_end?: boolean
          comp_reason?: string | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          ended_reason?: string | null
          family_child_id?: string | null
          id?: string
          past_due_since?: string | null
          plan?: string | null
          player_id?: string | null
          price_cents?: number | null
          refund_cents?: number | null
          source?: string
          status?: string
          store_original_id?: string | null
          store_product_id?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          superseded_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_analysis_pro_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_analysis_pro_family_child_id_fkey"
            columns: ["family_child_id"]
            isOneToOne: false
            referencedRelation: "family_children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_analysis_pro_player_fk"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      child_analysis_pro_history: {
        Row: {
          action: string
          actor_id: string | null
          at: string
          detail: NonNullable<Json>
          entitlement_id: string | null
          id: number
          status: string
          until: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          entitlement_id?: string | null
          id?: number
          status: string
          until?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          entitlement_id?: string | null
          id?: number
          status?: string
          until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "child_analysis_pro_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_analysis_pro_history_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "child_analysis_pro"
            referencedColumns: ["id"]
          },
        ]
      }
      club_alerts: {
        Row: {
          academy_id: string
          body: string
          id: string
          kind: string
          recipients: number
          scope: NonNullable<Json>
          sent_at: string
          sent_by: string | null
          teams: string[]
          title: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          body: string
          id?: string
          kind: string
          recipients?: number
          scope: NonNullable<Json>
          sent_at?: string
          sent_by?: string | null
          teams?: string[]
          title: string
        }
        Update: {
          academy_id?: string
          body?: string
          id?: string
          kind?: string
          recipients?: number
          scope?: NonNullable<Json>
          sent_at?: string
          sent_by?: string | null
          teams?: string[]
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_alerts_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_alerts_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_domains: {
        Row: {
          academy_id: string
          checked_at: string | null
          created_at: string
          created_by: string | null
          domain: string
          id: string
          last_result: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          checked_at?: string | null
          created_at?: string
          created_by?: string | null
          domain: string
          id?: string
          last_result?: string | null
          verified_at?: string | null
        }
        Update: {
          academy_id?: string
          checked_at?: string | null
          created_at?: string
          created_by?: string | null
          domain?: string
          id?: string
          last_result?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_domains_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_domains_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_email_templates: {
        Row: {
          academy_id: string
          body: string
          kind: string
          subject: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          body: string
          kind: string
          subject: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          body?: string
          kind?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_email_templates_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_email_templates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_audiences: {
        Row: {
          academy_id: string
          age_group: string | null
          event_id: string
          id: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          age_group?: string | null
          event_id: string
          id?: string
          team_id?: string | null
        }
        Update: {
          academy_id?: string
          age_group?: string | null
          event_id?: string
          id?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_event_audiences_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_audiences_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "club_event_audiences_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      club_event_bookings: {
        Row: {
          academy_id: string
          adults: number
          amount_cents: number
          answered_at: string
          arrived_adults: number
          arrived_kids: number
          check_code: string
          checked_in_at: string | null
          checked_in_by: string | null
          currency: string
          event_id: string
          hold_until: string | null
          id: string
          kids: number
          lines: NonNullable<Json>
          paid_at: string | null
          pay_status: string
          profile_id: string
          promoted_at: string | null
          refunded_at: string | null
          status: string
          stripe_payment_intent: string | null
          stripe_refund_id: string | null
          stripe_session_id: string | null
          updated_at: string
          waitlisted_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          adults?: number
          amount_cents?: number
          answered_at?: string
          arrived_adults?: number
          arrived_kids?: number
          check_code?: string
          checked_in_at?: string | null
          checked_in_by?: string | null
          currency?: string
          event_id: string
          hold_until?: string | null
          id?: string
          kids?: number
          lines?: NonNullable<Json>
          paid_at?: string | null
          pay_status?: string
          profile_id: string
          promoted_at?: string | null
          refunded_at?: string | null
          status: string
          stripe_payment_intent?: string | null
          stripe_refund_id?: string | null
          stripe_session_id?: string | null
          updated_at?: string
          waitlisted_at?: string | null
        }
        Update: {
          academy_id?: string
          adults?: number
          amount_cents?: number
          answered_at?: string
          arrived_adults?: number
          arrived_kids?: number
          check_code?: string
          checked_in_at?: string | null
          checked_in_by?: string | null
          currency?: string
          event_id?: string
          hold_until?: string | null
          id?: string
          kids?: number
          lines?: NonNullable<Json>
          paid_at?: string | null
          pay_status?: string
          profile_id?: string
          promoted_at?: string | null
          refunded_at?: string | null
          status?: string
          stripe_payment_intent?: string | null
          stripe_refund_id?: string | null
          stripe_session_id?: string | null
          updated_at?: string
          waitlisted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_event_bookings_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_bookings_checked_in_by_fkey"
            columns: ["checked_in_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_bookings_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "club_event_bookings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_tickets: {
        Row: {
          academy_id: string
          event_id: string
          id: string
          name: string
          price_cents: number
          retired_at: string | null
          sort: number
          who: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          event_id: string
          id?: string
          name: string
          price_cents?: number
          retired_at?: string | null
          sort?: number
          who?: string
        }
        Update: {
          academy_id?: string
          event_id?: string
          id?: string
          name?: string
          price_cents?: number
          retired_at?: string | null
          sort?: number
          who?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_tickets_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_tickets_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      club_event_updates: {
        Row: {
          academy_id: string
          body: string
          event_id: string
          id: string
          sent_at: string
          sent_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          body: string
          event_id: string
          id?: string
          sent_at?: string
          sent_by?: string | null
        }
        Update: {
          academy_id?: string
          body?: string
          event_id?: string
          id?: string
          sent_at?: string
          sent_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_event_updates_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_event_updates_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "club_events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "club_event_updates_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_events: {
        Row: {
          academy_id: string
          address: string | null
          audience_club: boolean
          audience_league_clubs: boolean
          audience_public: boolean
          audience_staff: boolean
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          guests_allowed: boolean
          id: string
          last_nudged_at: string | null
          max_party: number
          photo_path: string | null
          rsvp_closes_at: string | null
          starts_at: string
          title: string
          updated_at: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          address?: string | null
          audience_club?: boolean
          audience_league_clubs?: boolean
          audience_public?: boolean
          audience_staff?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          guests_allowed?: boolean
          id?: string
          last_nudged_at?: string | null
          max_party?: number
          photo_path?: string | null
          rsvp_closes_at?: string | null
          starts_at: string
          title: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          academy_id?: string
          address?: string | null
          audience_club?: boolean
          audience_league_clubs?: boolean
          audience_public?: boolean
          audience_staff?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          guests_allowed?: boolean
          id?: string
          last_nudged_at?: string | null
          max_party?: number
          photo_path?: string | null
          rsvp_closes_at?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_events_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_message_recipients: {
        Row: {
          academy_id: string
          message_id: string
          notified_at: string | null
          profile_id: string
          seen_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          message_id: string
          notified_at?: string | null
          profile_id: string
          seen_at?: string | null
        }
        Update: {
          academy_id?: string
          message_id?: string
          notified_at?: string | null
          profile_id?: string
          seen_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_message_recipients_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_message_recipients_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "club_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_message_recipients_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_messages: {
        Row: {
          academy_id: string
          attachments: NonNullable<Json>
          audience: NonNullable<Json>
          body: string
          created_at: string
          id: string
          pinned: boolean
          recipient_count: number
          relevant_until: string | null
          sender_id: string | null
          sent_at: string | null
          status: string
          urgent: boolean
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          attachments?: NonNullable<Json>
          audience?: NonNullable<Json>
          body: string
          created_at?: string
          id?: string
          pinned?: boolean
          recipient_count?: number
          relevant_until?: string | null
          sender_id?: string | null
          sent_at?: string | null
          status?: string
          urgent?: boolean
        }
        Update: {
          academy_id?: string
          attachments?: NonNullable<Json>
          audience?: NonNullable<Json>
          body?: string
          created_at?: string
          id?: string
          pinned?: boolean
          recipient_count?: number
          relevant_until?: string | null
          sender_id?: string | null
          sent_at?: string | null
          status?: string
          urgent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_messages_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_news: {
        Row: {
          academy_id: string
          body: string
          created_at: string
          created_by: string | null
          id: string
          image_height: number | null
          image_url: string | null
          image_width: number | null
          photo_ok_at: string | null
          photo_ok_by: string | null
          published_at: string | null
          published_by: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_height?: number | null
          image_url?: string | null
          image_width?: number | null
          photo_ok_at?: string | null
          photo_ok_by?: string | null
          published_at?: string | null
          published_by?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_height?: number | null
          image_url?: string | null
          image_width?: number | null
          photo_ok_at?: string | null
          photo_ok_by?: string | null
          published_at?: string | null
          published_by?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_news_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_news_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_news_photo_ok_by_fkey"
            columns: ["photo_ok_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_news_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_roles: {
        Row: {
          academy_id: string
          age_group: string | null
          created_at: string
          granted_by: string | null
          id: string
          profile_id: string
          role: Database["public"]["Enums"]["club_role"]
          scope_kind: string
          stream_id: string | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          age_group?: string | null
          created_at?: string
          granted_by?: string | null
          id?: string
          profile_id: string
          role: Database["public"]["Enums"]["club_role"]
          scope_kind?: string
          stream_id?: string | null
          team_id?: string | null
        }
        Update: {
          academy_id?: string
          age_group?: string | null
          created_at?: string
          granted_by?: string | null
          id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["club_role"]
          scope_kind?: string
          stream_id?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_roles_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_roles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_roles_stream_fkey"
            columns: ["stream_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "streams"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "club_roles_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      club_site_settings: {
        Row: {
          about: string | null
          academy_id: string
          show_training: boolean
          tagline: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          academy_id: string
          show_training?: boolean
          tagline?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          about?: string | null
          academy_id?: string
          show_training?: boolean
          tagline?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_site_settings_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: true
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_site_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_announcements: {
        Row: {
          body: string
          club_count: number
          competition_id: string
          id: string
          sent_at: string
          sent_by: string
          urgent: boolean
        }
        ComputedFields: never
        Insert: {
          body: string
          club_count?: number
          competition_id: string
          id?: string
          sent_at?: string
          sent_by: string
          urgent?: boolean
        }
        Update: {
          body?: string
          club_count?: number
          competition_id?: string
          id?: string
          sent_at?: string
          sent_by?: string
          urgent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "competition_announcements_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_announcements_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_clubs: {
        Row: {
          academy_id: string
          competition_id: string
          created_at: string
          id: string
          invited_by: string | null
          joined_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          competition_id: string
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          status?: string
        }
        Update: {
          academy_id?: string
          competition_id?: string
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_clubs_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_clubs_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_clubs_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_discipline_rules: {
        Row: {
          blue_cards: boolean
          blue_minutes: number
          competition_id: string
          games_per_red: number
          games_per_yellow_suspension: number
          updated_at: string
          yellows_per_suspension: number
        }
        ComputedFields: never
        Insert: {
          blue_cards?: boolean
          blue_minutes?: number
          competition_id: string
          games_per_red?: number
          games_per_yellow_suspension?: number
          updated_at?: string
          yellows_per_suspension?: number
        }
        Update: {
          blue_cards?: boolean
          blue_minutes?: number
          competition_id?: string
          games_per_red?: number
          games_per_yellow_suspension?: number
          updated_at?: string
          yellows_per_suspension?: number
        }
        Relationships: [
          {
            foreignKeyName: "competition_discipline_rules_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: true
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_divisions: {
        Row: {
          age_group: string | null
          allow_playing_up: boolean
          born_after: string | null
          born_before: string | null
          borrow_cap: number | null
          competition_id: string
          division: string
          finals_min_games: number | null
          forfeit_score: number
          grading_note: string | null
          id: string
          ladder_enabled: boolean
          match_length_mins: number | null
          pitch_size: string | null
          points_draw: number
          points_loss: number
          points_win: number
          rank: number | null
          scores_public: boolean
          sheet_lock_mins: number
          squad_size_max: number | null
          squad_size_min: number | null
          tie_break: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          age_group?: string | null
          allow_playing_up?: boolean
          born_after?: string | null
          born_before?: string | null
          borrow_cap?: number | null
          competition_id: string
          division: string
          finals_min_games?: number | null
          forfeit_score?: number
          grading_note?: string | null
          id?: string
          ladder_enabled?: boolean
          match_length_mins?: number | null
          pitch_size?: string | null
          points_draw?: number
          points_loss?: number
          points_win?: number
          rank?: number | null
          scores_public?: boolean
          sheet_lock_mins?: number
          squad_size_max?: number | null
          squad_size_min?: number | null
          tie_break?: string
          updated_at?: string
        }
        Update: {
          age_group?: string | null
          allow_playing_up?: boolean
          born_after?: string | null
          born_before?: string | null
          borrow_cap?: number | null
          competition_id?: string
          division?: string
          finals_min_games?: number | null
          forfeit_score?: number
          grading_note?: string | null
          id?: string
          ladder_enabled?: boolean
          match_length_mins?: number | null
          pitch_size?: string | null
          points_draw?: number
          points_loss?: number
          points_win?: number
          rank?: number | null
          scores_public?: boolean
          sheet_lock_mins?: number
          squad_size_max?: number | null
          squad_size_min?: number | null
          tie_break?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_divisions_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_entries: {
        Row: {
          academy_id: string | null
          captain_id: string | null
          competition_id: string
          created_at: string
          display_name: string
          division: string
          group_label: string | null
          id: string
          join_code: string | null
          nominated_at: string | null
          nomination_note: string | null
          pay_mode: string | null
          proposed_division: string | null
          seed: number | null
          squad_locked_at: string | null
          squad_size: number | null
          team_id: string | null
          withdrawn_at: string | null
          withdrawn_note: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          captain_id?: string | null
          competition_id: string
          created_at?: string
          display_name: string
          division: string
          group_label?: string | null
          id?: string
          join_code?: string | null
          nominated_at?: string | null
          nomination_note?: string | null
          pay_mode?: string | null
          proposed_division?: string | null
          seed?: number | null
          squad_locked_at?: string | null
          squad_size?: number | null
          team_id?: string | null
          withdrawn_at?: string | null
          withdrawn_note?: string | null
        }
        Update: {
          academy_id?: string | null
          captain_id?: string | null
          competition_id?: string
          created_at?: string
          display_name?: string
          division?: string
          group_label?: string | null
          id?: string
          join_code?: string | null
          nominated_at?: string | null
          nomination_note?: string | null
          pay_mode?: string | null
          proposed_division?: string | null
          seed?: number | null
          squad_locked_at?: string | null
          squad_size?: number | null
          team_id?: string | null
          withdrawn_at?: string | null
          withdrawn_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competition_entries_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_captain_id_fkey"
            columns: ["captain_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      competition_entry_requests: {
        Row: {
          captain: boolean
          club_name: string
          competition_id: string
          contact_email: string | null
          contact_name: string
          contact_phone: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          division: string | null
          entry_id: string | null
          id: string
          invite_id: string | null
          ip_hash: string | null
          note: string | null
          pay_mode: string | null
          squad_size: number | null
          status: string
          team_name: string
        }
        ComputedFields: never
        Insert: {
          captain?: boolean
          club_name: string
          competition_id: string
          contact_email?: string | null
          contact_name: string
          contact_phone?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          division?: string | null
          entry_id?: string | null
          id?: string
          invite_id?: string | null
          ip_hash?: string | null
          note?: string | null
          pay_mode?: string | null
          squad_size?: number | null
          status?: string
          team_name: string
        }
        Update: {
          captain?: boolean
          club_name?: string
          competition_id?: string
          contact_email?: string | null
          contact_name?: string
          contact_phone?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          division?: string | null
          entry_id?: string | null
          id?: string
          invite_id?: string | null
          ip_hash?: string | null
          note?: string | null
          pay_mode?: string | null
          squad_size?: number | null
          status?: string
          team_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_entry_requests_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entry_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entry_requests_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entry_requests_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "competition_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_fees: {
        Row: {
          competition_id: string
          division: string
          fee_cents: number
          instructions: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          division?: string
          fee_cents: number
          instructions?: string | null
          updated_at?: string
        }
        Update: {
          competition_id?: string
          division?: string
          fee_cents?: number
          instructions?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_fees_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_invites: {
        Row: {
          club_name: string
          competition_id: string
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          emailed_at: string | null
          emailed_count: number
          entry_id: string | null
          expires_at: string
          id: string
          invited_by: string
          redeemed_academy: string | null
          redeemed_at: string | null
          redeemed_by: string | null
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          club_name: string
          competition_id: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          emailed_at?: string | null
          emailed_count?: number
          entry_id?: string | null
          expires_at?: string
          id?: string
          invited_by: string
          redeemed_academy?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
          token?: string
        }
        Update: {
          club_name?: string
          competition_id?: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          emailed_at?: string | null
          emailed_count?: number
          entry_id?: string | null
          expires_at?: string
          id?: string
          invited_by?: string
          redeemed_academy?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_invites_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_invites_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_invites_redeemed_academy_fkey"
            columns: ["redeemed_academy"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_invites_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_levies: {
        Row: {
          competition_id: string
          division: string
          instructions: string | null
          levy_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          division?: string
          instructions?: string | null
          levy_cents: number
          updated_at?: string
        }
        Update: {
          competition_id?: string
          division?: string
          instructions?: string | null
          levy_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_levies_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_referee_fees: {
        Row: {
          competition_id: string
          fee_cents: number
          role: Database["public"]["Enums"]["referee_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          fee_cents: number
          role: Database["public"]["Enums"]["referee_role"]
          updated_at?: string
        }
        Update: {
          competition_id?: string
          fee_cents?: number
          role?: Database["public"]["Enums"]["referee_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_referee_fees_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competitions: {
        Row: {
          club_allocate_hours: number
          created_at: string
          created_by: string | null
          draw_checked_at: string | null
          ended_at: string | null
          ends_on: string | null
          entries_open: boolean
          fees_decided_at: string | null
          flowing_until: string | null
          flowing_window_days: number
          id: string
          late_decline_hours: number
          mode: Database["public"]["Enums"]["competition_mode"]
          name: string
          notes: string | null
          organiser: string | null
          organiser_id: string
          previous_competition_id: string | null
          public_slug: string | null
          published_at: string | null
          season: string | null
          self_appoint: boolean
          self_appoint_grades: string[] | null
          starts_on: string | null
          status: Database["public"]["Enums"]["team_status"]
          team_links: boolean
          type: Database["public"]["Enums"]["competition_type"]
          updated_at: string
          visibility: string
          wizard_draft: Json | null
          wizard_touched_at: string | null
        }
        ComputedFields: never
        Insert: {
          club_allocate_hours?: number
          created_at?: string
          created_by?: string | null
          draw_checked_at?: string | null
          ended_at?: string | null
          ends_on?: string | null
          entries_open?: boolean
          fees_decided_at?: string | null
          flowing_until?: string | null
          flowing_window_days?: number
          id?: string
          late_decline_hours?: number
          mode?: Database["public"]["Enums"]["competition_mode"]
          name: string
          notes?: string | null
          organiser?: string | null
          organiser_id: string
          previous_competition_id?: string | null
          public_slug?: string | null
          published_at?: string | null
          season?: string | null
          self_appoint?: boolean
          self_appoint_grades?: string[] | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["team_status"]
          team_links?: boolean
          type?: Database["public"]["Enums"]["competition_type"]
          updated_at?: string
          visibility?: string
          wizard_draft?: Json | null
          wizard_touched_at?: string | null
        }
        Update: {
          club_allocate_hours?: number
          created_at?: string
          created_by?: string | null
          draw_checked_at?: string | null
          ended_at?: string | null
          ends_on?: string | null
          entries_open?: boolean
          fees_decided_at?: string | null
          flowing_until?: string | null
          flowing_window_days?: number
          id?: string
          late_decline_hours?: number
          mode?: Database["public"]["Enums"]["competition_mode"]
          name?: string
          notes?: string | null
          organiser?: string | null
          organiser_id?: string
          previous_competition_id?: string | null
          public_slug?: string | null
          published_at?: string | null
          season?: string | null
          self_appoint?: boolean
          self_appoint_grades?: string[] | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["team_status"]
          team_links?: boolean
          type?: Database["public"]["Enums"]["competition_type"]
          updated_at?: string
          visibility?: string
          wizard_draft?: Json | null
          wizard_touched_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitions_academy_id_fkey"
            columns: ["organiser_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_previous_competition_id_fkey"
            columns: ["previous_competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_reminders: {
        Row: {
          academy_id: string
          id: string
          profile_id: string
          sent_at: string
          sent_by: string | null
          what: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          id?: string
          profile_id: string
          sent_at?: string
          sent_by?: string | null
          what: string
        }
        Update: {
          academy_id?: string
          id?: string
          profile_id?: string
          sent_at?: string
          sent_by?: string | null
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_reminders_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compliance_reminders_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compliance_reminders_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      concussion_standdowns: {
        Row: {
          academy_id: string
          concussion_id: string
          created_at: string
          days: number
          player_id: string
          reminded_on: string | null
          return_on: string
          steps: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          concussion_id: string
          created_at?: string
          days: number
          player_id: string
          reminded_on?: string | null
          return_on: string
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          academy_id?: string
          concussion_id?: string
          created_at?: string
          days?: number
          player_id?: string
          reminded_on?: string | null
          return_on?: string
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "concussion_standdowns_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "concussion_standdowns_concussion_id_fkey"
            columns: ["concussion_id"]
            isOneToOne: true
            referencedRelation: "player_concussions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "concussion_standdowns_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      conduct_reports: {
        Row: {
          academy_id: string
          category: Database["public"]["Enums"]["conduct_category"]
          created_at: string
          description: string
          id: string
          involves_child: boolean
          occurred_on: string | null
          outcome: string | null
          referred_to: string | null
          reported_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["conduct_status"]
          subject_name: string | null
          subject_profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          category: Database["public"]["Enums"]["conduct_category"]
          created_at?: string
          description: string
          id?: string
          involves_child?: boolean
          occurred_on?: string | null
          outcome?: string | null
          referred_to?: string | null
          reported_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["conduct_status"]
          subject_name?: string | null
          subject_profile_id?: string | null
        }
        Update: {
          academy_id?: string
          category?: Database["public"]["Enums"]["conduct_category"]
          created_at?: string
          description?: string
          id?: string
          involves_child?: boolean
          occurred_on?: string | null
          outcome?: string | null
          referred_to?: string | null
          reported_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["conduct_status"]
          subject_name?: string | null
          subject_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conduct_reports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conduct_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conduct_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conduct_reports_subject_profile_id_fkey"
            columns: ["subject_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_acceptances: {
        Row: {
          academy_id: string
          accepted: boolean
          accepted_at: string
          document_id: string
          id: string
          player_id: string | null
          profile_id: string
          signed_name: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          accepted: boolean
          accepted_at?: string
          document_id: string
          id?: string
          player_id?: string | null
          profile_id: string
          signed_name?: string | null
        }
        Update: {
          academy_id?: string
          accepted?: boolean
          accepted_at?: string
          document_id?: string
          id?: string
          player_id?: string | null
          profile_id?: string
          signed_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consent_acceptances_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_document_fkey"
            columns: ["document_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "consent_documents"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "consent_acceptances_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "consent_acceptances_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_documents: {
        Row: {
          academy_id: string
          audience: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          kind: Database["public"]["Enums"]["consent_kind"]
          live_at: string | null
          published_at: string | null
          required: boolean
          retired_at: string | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          audience?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: Database["public"]["Enums"]["consent_kind"]
          live_at?: string | null
          published_at?: string | null
          required?: boolean
          retired_at?: string | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          academy_id?: string
          audience?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["consent_kind"]
          live_at?: string | null
          published_at?: string | null
          required?: boolean
          retired_at?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "consent_documents_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          emailed_at: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          ip_hash: string | null
          message: string
          name: string
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          emailed_at?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          ip_hash?: string | null
          message: string
          name: string
          profile_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          emailed_at?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          ip_hash?: string | null
          message?: string
          name?: string
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_messages_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_messages_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_message_archive: {
        Row: {
          academy_id: string
          attachments: NonNullable<Json>
          body: string | null
          channel_id: string
          created_at: string
          deleted_at: string
          deleted_by: string | null
          id: string
          message_id: string
          purge_after: string
          sender_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          attachments?: NonNullable<Json>
          body?: string | null
          channel_id: string
          created_at: string
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          message_id: string
          purge_after?: string
          sender_id?: string | null
        }
        Update: {
          academy_id?: string
          attachments?: NonNullable<Json>
          body?: string | null
          channel_id?: string
          created_at?: string
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          message_id?: string
          purge_after?: string
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deleted_message_archive_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      development_plans: {
        Row: {
          academy_id: string
          agreed_at: string | null
          coach_comment: string | null
          created_at: string
          created_by: string | null
          family_agreed_at: string | null
          family_agreed_by: string | null
          family_comment: string | null
          goals: NonNullable<Json>
          id: string
          player_agreed_at: string | null
          player_comment: string | null
          player_id: string
          review_on: string | null
          shared_at: string | null
          shared_by: string | null
          status: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          agreed_at?: string | null
          coach_comment?: string | null
          created_at?: string
          created_by?: string | null
          family_agreed_at?: string | null
          family_agreed_by?: string | null
          family_comment?: string | null
          goals?: NonNullable<Json>
          id?: string
          player_agreed_at?: string | null
          player_comment?: string | null
          player_id: string
          review_on?: string | null
          shared_at?: string | null
          shared_by?: string | null
          status?: string
          updated_at?: string
          version: number
        }
        Update: {
          academy_id?: string
          agreed_at?: string | null
          coach_comment?: string | null
          created_at?: string
          created_by?: string | null
          family_agreed_at?: string | null
          family_agreed_by?: string | null
          family_comment?: string | null
          goals?: NonNullable<Json>
          id?: string
          player_agreed_at?: string | null
          player_comment?: string | null
          player_id?: string
          review_on?: string | null
          shared_at?: string | null
          shared_by?: string | null
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "development_plans_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_plans_family_agreed_by_fkey"
            columns: ["family_agreed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_plans_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "development_plans_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_codes: {
        Row: {
          attempts: number
          channel: string
          code_hash: string
          consumed_at: string | null
          created_at: string
          demo_code: string | null
          email: string
          expires_at: string
          id: string
          ip_hash: string | null
          payload: NonNullable<Json>
          purpose: string
          salt: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel?: string
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          demo_code?: string | null
          email: string
          expires_at: string
          id?: string
          ip_hash?: string | null
          payload?: NonNullable<Json>
          purpose: string
          salt: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          channel?: string
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          demo_code?: string | null
          email?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          payload?: NonNullable<Json>
          purpose?: string
          salt?: string
          user_id?: string | null
        }
        Relationships: []
      }
      email_confirmations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          profile_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          profile_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          profile_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_confirmations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_claims: {
        Row: {
          academy_id: string | null
          competition_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          entry_id: string
          id: string
          profile_id: string
          status: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          competition_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entry_id: string
          id?: string
          profile_id: string
          status?: string
          team_id?: string | null
        }
        Update: {
          academy_id?: string | null
          competition_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entry_id?: string
          id?: string
          profile_id?: string
          status?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entry_claims_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_claims_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_claims_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_claims_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_claims_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_claims_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_fees: {
        Row: {
          academy_id: string
          amount_cents: number
          club_academy_id: string | null
          competition_id: string
          created_at: string
          entry_id: string
          id: string
          method: string | null
          note: string | null
          paid_at: string | null
          status: Database["public"]["Enums"]["entry_fee_status"]
          stripe_payment_intent: string | null
          stripe_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          club_academy_id?: string | null
          competition_id: string
          created_at?: string
          entry_id: string
          id?: string
          method?: string | null
          note?: string | null
          paid_at?: string | null
          status?: Database["public"]["Enums"]["entry_fee_status"]
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          club_academy_id?: string | null
          competition_id?: string
          created_at?: string
          entry_id?: string
          id?: string
          method?: string | null
          note?: string | null
          paid_at?: string | null
          status?: Database["public"]["Enums"]["entry_fee_status"]
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entry_fees_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_fees_club_academy_id_fkey"
            columns: ["club_academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_fees_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_fees_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: true
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_squads: {
        Row: {
          academy_id: string
          added_by: string | null
          age_exempt: boolean
          age_exempt_by: string | null
          competition_id: string
          created_at: string
          entry_id: string
          id: string
          number: number | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          age_exempt?: boolean
          age_exempt_by?: string | null
          competition_id: string
          created_at?: string
          entry_id: string
          id?: string
          number?: number | null
          player_id: string
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          age_exempt?: boolean
          age_exempt_by?: string | null
          competition_id?: string
          created_at?: string
          entry_id?: string
          id?: string
          number?: number | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_squads_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_squads_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_squads_age_exempt_by_fkey"
            columns: ["age_exempt_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_squads_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_squads_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_squads_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_attendance: {
        Row: {
          academy_id: string
          event_id: string
          id: string
          marked_at: string
          marked_by: string | null
          note: string | null
          player_id: string
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          event_id: string
          id?: string
          marked_at?: string
          marked_by?: string | null
          note?: string | null
          player_id: string
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          event_id?: string
          id?: string
          marked_at?: string
          marked_by?: string | null
          note?: string | null
          player_id?: string
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_attendance_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendance_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_attendance_marked_by_fkey"
            columns: ["marked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendance_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_checklist_ticks: {
        Row: {
          academy_id: string
          event_id: string
          item: string
          ticked_at: string
          ticked_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          event_id: string
          item: string
          ticked_at?: string
          ticked_by?: string | null
        }
        Update: {
          academy_id?: string
          event_id?: string
          item?: string
          ticked_at?: string
          ticked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_checklist_ticks_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_checklist_ticks_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_checklist_ticks_ticked_by_fkey"
            columns: ["ticked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_duties: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          id: string
          player_id: string
          requested_swap_at: string | null
          swap_note: string | null
          team_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          id?: string
          player_id: string
          requested_swap_at?: string | null
          swap_note?: string | null
          team_id: string
          title: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          id?: string
          player_id?: string
          requested_swap_at?: string | null
          swap_note?: string | null
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_duties_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_duties_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_duties_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_duties_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_job_helpers: {
        Row: {
          academy_id: string
          added_by: string | null
          created_at: string
          job_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          created_at?: string
          job_id: string
          profile_id: string
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          created_at?: string
          job_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_job_helpers_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_job_helpers_job_id_academy_id_fkey"
            columns: ["job_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "event_jobs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_job_helpers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_jobs: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          end_time: string | null
          event_id: string
          id: string
          note: string | null
          position: number
          spots: number
          start_time: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          event_id: string
          id?: string
          note?: string | null
          position?: number
          spots?: number
          start_time?: string | null
          title: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          event_id?: string
          id?: string
          note?: string | null
          position?: number
          spots?: number
          start_time?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_jobs_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_jobs_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_lineup_players: {
        Row: {
          academy_id: string
          id: string
          lineup_id: string
          player_id: string
          position: string | null
          role: Database["public"]["Enums"]["lineup_role"]
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          id?: string
          lineup_id: string
          player_id: string
          position?: string | null
          role?: Database["public"]["Enums"]["lineup_role"]
          sort_order?: number
        }
        Update: {
          academy_id?: string
          id?: string
          lineup_id?: string
          player_id?: string
          position?: string | null
          role?: Database["public"]["Enums"]["lineup_role"]
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_lineup_players_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_lineup_players_lineup_fk"
            columns: ["lineup_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "event_lineups"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_lineup_players_player_fk"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_lineups: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          event_id: string
          formation: string | null
          id: string
          note: string | null
          published_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          event_id: string
          formation?: string | null
          id?: string
          note?: string | null
          published_at?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          event_id?: string
          formation?: string | null
          id?: string
          note?: string | null
          published_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_lineups_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_lineups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_lineups_event_fk"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_officials: {
        Row: {
          academy_id: string
          declined_at: string | null
          event_id: string
          name: string | null
          profile_id: string | null
          role: string
          set_at: string
          set_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          declined_at?: string | null
          event_id: string
          name?: string | null
          profile_id?: string | null
          role: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          academy_id?: string
          declined_at?: string | null
          event_id?: string
          name?: string | null
          profile_id?: string | null
          role?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_officials_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_officials_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_officials_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_officials_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_photos: {
        Row: {
          academy_id: string
          added_by: string | null
          created_at: string
          event_id: string
          height: number | null
          hidden_at: string | null
          hidden_by: string | null
          id: string
          storage_path: string
          thumb_path: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          created_at?: string
          event_id: string
          height?: number | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          storage_path: string
          thumb_path?: string | null
          width?: number | null
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          created_at?: string
          event_id?: string
          height?: number | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          storage_path?: string
          thumb_path?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "event_photos_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_photos_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_photos_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_photos_hidden_by_fkey"
            columns: ["hidden_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_playbook: {
        Row: {
          academy_id: string
          attached_at: string
          attached_by: string | null
          event_id: string
          id: string
          item_id: string | null
          kind: string
          name: string
          position: number
          shared: boolean
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          attached_at?: string
          attached_by?: string | null
          event_id: string
          id?: string
          item_id?: string | null
          kind: string
          name: string
          position?: number
          shared?: boolean
          snapshot: NonNullable<Json>
        }
        Update: {
          academy_id?: string
          attached_at?: string
          attached_by?: string | null
          event_id?: string
          id?: string
          item_id?: string | null
          kind?: string
          name?: string
          position?: number
          shared?: boolean
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "event_playbook_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_playbook_attached_by_fkey"
            columns: ["attached_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_playbook_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_playbook_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "playbook_items"
            referencedColumns: ["id"]
          },
        ]
      }
      event_player_stats: {
        Row: {
          academy_id: string
          assists: number
          entered_by: string | null
          event_id: string
          goals: number
          minutes: number | null
          minutes_source: string | null
          note: string | null
          player_id: string
          potm: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          assists?: number
          entered_by?: string | null
          event_id: string
          goals?: number
          minutes?: number | null
          minutes_source?: string | null
          note?: string | null
          player_id: string
          potm?: boolean
          updated_at?: string
        }
        Update: {
          academy_id?: string
          assists?: number
          entered_by?: string | null
          event_id?: string
          goals?: number
          minutes?: number | null
          minutes_source?: string | null
          note?: string | null
          player_id?: string
          potm?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_player_stats_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_player_stats_entered_by_fkey"
            columns: ["entered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_player_stats_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_player_stats_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_pulse: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          mood: number
          note: string | null
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          mood: number
          note?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          mood?: number
          note?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_pulse_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_pulse_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_pulse_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          id: string
          note: string | null
          player_id: string | null
          profile_id: string
          status: Database["public"]["Enums"]["rsvp_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          id?: string
          note?: string | null
          player_id?: string | null
          profile_id: string
          status: Database["public"]["Enums"]["rsvp_status"]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          id?: string
          note?: string | null
          player_id?: string | null
          profile_id?: string
          status?: Database["public"]["Enums"]["rsvp_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_rsvps_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_rsvps_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_scans: {
        Row: {
          academy_id: string
          created_at: string
          error: string | null
          found: number
          id: string
          model: string | null
          processed_at: string | null
          profile_id: string
          purge_after: string
          raw: Json | null
          share: boolean
          status: string
          storage_path: string | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          error?: string | null
          found?: number
          id?: string
          model?: string | null
          processed_at?: string | null
          profile_id: string
          purge_after?: string
          raw?: Json | null
          share?: boolean
          status?: string
          storage_path?: string | null
          team_id?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          error?: string | null
          found?: number
          id?: string
          model?: string | null
          processed_at?: string | null
          profile_id?: string
          purge_after?: string
          raw?: Json | null
          share?: boolean
          status?: string
          storage_path?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_scans_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_scans_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_scans_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_series: {
        Row: {
          academy_id: string
          address: string | null
          arrive_mins: number | null
          at_time: string
          created_at: string
          created_by: string | null
          days: number[]
          duration_mins: number
          ends_on: string
          id: string
          kit_colour: string | null
          notes: string | null
          pitch_id: string | null
          program_id: string | null
          starts_on: string
          team_id: string | null
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
          venue: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          address?: string | null
          arrive_mins?: number | null
          at_time: string
          created_at?: string
          created_by?: string | null
          days: number[]
          duration_mins?: number
          ends_on: string
          id?: string
          kit_colour?: string | null
          notes?: string | null
          pitch_id?: string | null
          program_id?: string | null
          starts_on: string
          team_id?: string | null
          title: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
        }
        Update: {
          academy_id?: string
          address?: string | null
          arrive_mins?: number | null
          at_time?: string
          created_at?: string
          created_by?: string | null
          days?: number[]
          duration_mins?: number
          ends_on?: string
          id?: string
          kit_colour?: string | null
          notes?: string | null
          pitch_id?: string | null
          program_id?: string | null
          starts_on?: string
          team_id?: string | null
          title?: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_series_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_series_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_series_pitch_id_fkey"
            columns: ["pitch_id"]
            isOneToOne: false
            referencedRelation: "pitches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_series_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_series_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_series_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      event_ticker: {
        Row: {
          academy_id: string
          assist_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          detail: Json | null
          event_id: string
          id: string
          kind: string
          message_id: string | null
          minute: number | null
          note: string | null
          period: number | null
          player_id: string | null
          source: string
          stoppage: number | null
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          assist_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          detail?: Json | null
          event_id: string
          id?: string
          kind: string
          message_id?: string | null
          minute?: number | null
          note?: string | null
          period?: number | null
          player_id?: string | null
          source?: string
          stoppage?: number | null
          undone_at?: string | null
        }
        Update: {
          academy_id?: string
          assist_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          detail?: Json | null
          event_id?: string
          id?: string
          kind?: string
          message_id?: string | null
          minute?: number | null
          note?: string | null
          period?: number | null
          player_id?: string | null
          source?: string
          stoppage?: number | null
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_ticker_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_ticker_assist_id_academy_id_fkey"
            columns: ["assist_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_ticker_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_ticker_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "event_ticker_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_ticker_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      event_videos: {
        Row: {
          academy_id: string
          added_by: string | null
          created_at: string
          event_id: string
          id: string
          kickoff_ms: number | null
          kind: string
          marks: NonNullable<Json>
          second_half_ms: number | null
          storage_path: string | null
          title: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          created_at?: string
          event_id: string
          id?: string
          kickoff_ms?: number | null
          kind: string
          marks?: NonNullable<Json>
          second_half_ms?: number | null
          storage_path?: string | null
          title?: string | null
          url?: string | null
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          created_at?: string
          event_id?: string
          id?: string
          kickoff_ms?: number | null
          kind?: string
          marks?: NonNullable<Json>
          second_half_ms?: number | null
          storage_path?: string | null
          title?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_videos_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_videos_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_videos_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      events: {
        Row: {
          academy_id: string
          address: string | null
          arrive_at: string | null
          cancellation_note: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          competition_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          external_ref: string | null
          fixture_id: string | null
          ground_day: boolean
          id: string
          kit_colour: string | null
          kit_field: string | null
          kit_field_words: string | null
          kit_keeper_words: string | null
          kit_note: string | null
          notes: string | null
          opponent: string | null
          our_score: number | null
          pitch_id: string | null
          potm_vote_open: boolean
          private_to: string | null
          program_id: string | null
          result_note: string | null
          round: string | null
          score_entered_at: string | null
          score_entered_by: string | null
          series_id: string | null
          source: string
          source_scan_id: string | null
          starts_at: string
          team_id: string | null
          their_score: number | null
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
          venue: string | null
          venue_id: string | null
          was_home: boolean | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          address?: string | null
          arrive_at?: string | null
          cancellation_note?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          competition_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          external_ref?: string | null
          fixture_id?: string | null
          ground_day?: boolean
          id?: string
          kit_colour?: string | null
          kit_field?: string | null
          kit_field_words?: string | null
          kit_keeper_words?: string | null
          kit_note?: string | null
          notes?: string | null
          opponent?: string | null
          our_score?: number | null
          pitch_id?: string | null
          potm_vote_open?: boolean
          private_to?: string | null
          program_id?: string | null
          result_note?: string | null
          round?: string | null
          score_entered_at?: string | null
          score_entered_by?: string | null
          series_id?: string | null
          source?: string
          source_scan_id?: string | null
          starts_at: string
          team_id?: string | null
          their_score?: number | null
          title: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
          was_home?: boolean | null
        }
        Update: {
          academy_id?: string
          address?: string | null
          arrive_at?: string | null
          cancellation_note?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          competition_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          external_ref?: string | null
          fixture_id?: string | null
          ground_day?: boolean
          id?: string
          kit_colour?: string | null
          kit_field?: string | null
          kit_field_words?: string | null
          kit_keeper_words?: string | null
          kit_note?: string | null
          notes?: string | null
          opponent?: string | null
          our_score?: number | null
          pitch_id?: string | null
          potm_vote_open?: boolean
          private_to?: string | null
          program_id?: string | null
          result_note?: string | null
          round?: string | null
          score_entered_at?: string | null
          score_entered_by?: string | null
          series_id?: string | null
          source?: string
          source_scan_id?: string | null
          starts_at?: string
          team_id?: string | null
          their_score?: number | null
          title?: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
          was_home?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "events_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_competition_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_pitch_id_fkey"
            columns: ["pitch_id"]
            isOneToOne: false
            referencedRelation: "pitches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_private_to_fkey"
            columns: ["private_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_scan_fkey"
            columns: ["source_scan_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "event_scans"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "events_score_entered_by_fkey"
            columns: ["score_entered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_series_fkey"
            columns: ["series_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "event_series"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "events_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      family_children: {
        Row: {
          created_at: string
          first_name: string
          id: string
          owner_id: string
          team_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_name: string
          id?: string
          owner_id: string
          team_name?: string | null
        }
        Update: {
          created_at?: string
          first_name?: string
          id?: string
          owner_id?: string
          team_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_children_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      family_game_events: {
        Row: {
          assist_mine: boolean
          at: string
          client_id: string
          created_at: string
          detail: NonNullable<Json>
          game_id: string
          id: string
          kind: string
          mine: boolean
          minute: number | null
          period: number | null
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          assist_mine?: boolean
          at: string
          client_id: string
          created_at?: string
          detail?: NonNullable<Json>
          game_id: string
          id?: string
          kind: string
          mine?: boolean
          minute?: number | null
          period?: number | null
          undone_at?: string | null
        }
        Update: {
          assist_mine?: boolean
          at?: string
          client_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          game_id?: string
          id?: string
          kind?: string
          mine?: boolean
          minute?: number | null
          period?: number | null
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_game_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "family_games"
            referencedColumns: ["id"]
          },
        ]
      }
      family_games: {
        Row: {
          academy_id: string | null
          assists: number
          created_at: string
          family_child_id: string | null
          goals: number
          id: string
          minutes: number | null
          notes: string | null
          opponent: string
          our_score: number | null
          owner_id: string
          period_minutes: number
          periods: number
          played_on: string
          player_id: string | null
          state: string
          their_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          assists?: number
          created_at?: string
          family_child_id?: string | null
          goals?: number
          id?: string
          minutes?: number | null
          notes?: string | null
          opponent: string
          our_score?: number | null
          owner_id: string
          period_minutes?: number
          periods?: number
          played_on: string
          player_id?: string | null
          state?: string
          their_score?: number | null
          updated_at?: string
        }
        Update: {
          academy_id?: string | null
          assists?: number
          created_at?: string
          family_child_id?: string | null
          goals?: number
          id?: string
          minutes?: number | null
          notes?: string | null
          opponent?: string
          our_score?: number | null
          owner_id?: string
          period_minutes?: number
          periods?: number
          played_on?: string
          player_id?: string | null
          state?: string
          their_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_games_family_child_id_fkey"
            columns: ["family_child_id"]
            isOneToOne: false
            referencedRelation: "family_children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_games_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_games_player_fk"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      family_invites: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          email: string
          guardian_name: string | null
          id: string
          import_batch_id: string | null
          linked_at: string | null
          linked_profile: string | null
          phone: string | null
          player_id: string
          relationship: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          email: string
          guardian_name?: string | null
          id?: string
          import_batch_id?: string | null
          linked_at?: string | null
          linked_profile?: string | null
          phone?: string | null
          player_id: string
          relationship?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          email?: string
          guardian_name?: string | null
          id?: string
          import_batch_id?: string | null
          linked_at?: string | null
          linked_profile?: string | null
          phone?: string | null
          player_id?: string
          relationship?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_invites_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_invites_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_invites_linked_profile_fkey"
            columns: ["linked_profile"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_invites_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      fitness_results: {
        Row: {
          academy_id: string
          player_id: string
          session_id: string
          test: string
          value: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          player_id: string
          session_id: string
          test: string
          value: number
        }
        Update: {
          academy_id?: string
          player_id?: string
          session_id?: string
          test?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "fitness_results_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fitness_results_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "fitness_results_session_id_academy_id_fkey"
            columns: ["session_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "fitness_sessions"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      fitness_sessions: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          held_on: string
          id: string
          note: string | null
          team_id: string
          tests: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          held_on: string
          id?: string
          note?: string | null
          team_id: string
          tests: string[]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          held_on?: string
          id?: string
          note?: string | null
          team_id?: string
          tests?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fitness_sessions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fitness_sessions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fitness_sessions_team_id_academy_id_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      fixture_change_notes: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          request_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixture_change_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_notes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "fixture_change_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      fixture_change_requests: {
        Row: {
          answer_note: string | null
          answered_at: string | null
          answered_by: string | null
          by_entry_id: string
          competition_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          fixture_id: string
          id: string
          other_entry_id: string | null
          proposed_by: string | null
          proposed_field: string | null
          proposed_starts_at: string | null
          proposed_venue: string | null
          reason: string
          status: Database["public"]["Enums"]["change_request_status"]
        }
        ComputedFields: never
        Insert: {
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          by_entry_id: string
          competition_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          fixture_id: string
          id?: string
          other_entry_id?: string | null
          proposed_by?: string | null
          proposed_field?: string | null
          proposed_starts_at?: string | null
          proposed_venue?: string | null
          reason: string
          status?: Database["public"]["Enums"]["change_request_status"]
        }
        Update: {
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          by_entry_id?: string
          competition_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          fixture_id?: string
          id?: string
          other_entry_id?: string | null
          proposed_by?: string | null
          proposed_field?: string | null
          proposed_starts_at?: string | null
          proposed_venue?: string | null
          reason?: string
          status?: Database["public"]["Enums"]["change_request_status"]
        }
        Relationships: [
          {
            foreignKeyName: "fixture_change_requests_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_by_entry_id_fkey"
            columns: ["by_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_other_entry_id_fkey"
            columns: ["other_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_change_requests_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fixture_tallies: {
        Row: {
          away: number
          competition_id: string
          fixture_id: string
          home: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          away?: number
          competition_id: string
          fixture_id: string
          home?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          away?: number
          competition_id?: string
          fixture_id?: string
          home?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fixture_tallies_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_tallies_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: true
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_tallies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fixtures: {
        Row: {
          away_entry_id: string | null
          away_score: number | null
          away_source: string | null
          cancel_reason: string | null
          checkin_key: string
          competition_id: string
          created_at: string
          division: string
          duration_mins: number | null
          ended_at: string | null
          ended_by: string | null
          external_ref: string | null
          field_label: string | null
          group_label: string | null
          home_entry_id: string | null
          home_score: number | null
          home_source: string | null
          id: string
          notes: string | null
          pens_away: number | null
          pens_home: number | null
          pinned: boolean
          pitch_id: string | null
          referee_verified_at: string | null
          referee_verified_by: string | null
          round: string | null
          score_disputed: boolean
          score_entered_at: string | null
          score_entered_by: string | null
          stage: string
          starts_at: string | null
          status: Database["public"]["Enums"]["fixture_status"]
          updated_at: string
          venue_id: string | null
          venue_label: string | null
        }
        ComputedFields: never
        Insert: {
          away_entry_id?: string | null
          away_score?: number | null
          away_source?: string | null
          cancel_reason?: string | null
          checkin_key?: string
          competition_id: string
          created_at?: string
          division: string
          duration_mins?: number | null
          ended_at?: string | null
          ended_by?: string | null
          external_ref?: string | null
          field_label?: string | null
          group_label?: string | null
          home_entry_id?: string | null
          home_score?: number | null
          home_source?: string | null
          id?: string
          notes?: string | null
          pens_away?: number | null
          pens_home?: number | null
          pinned?: boolean
          pitch_id?: string | null
          referee_verified_at?: string | null
          referee_verified_by?: string | null
          round?: string | null
          score_disputed?: boolean
          score_entered_at?: string | null
          score_entered_by?: string | null
          stage?: string
          starts_at?: string | null
          status?: Database["public"]["Enums"]["fixture_status"]
          updated_at?: string
          venue_id?: string | null
          venue_label?: string | null
        }
        Update: {
          away_entry_id?: string | null
          away_score?: number | null
          away_source?: string | null
          cancel_reason?: string | null
          checkin_key?: string
          competition_id?: string
          created_at?: string
          division?: string
          duration_mins?: number | null
          ended_at?: string | null
          ended_by?: string | null
          external_ref?: string | null
          field_label?: string | null
          group_label?: string | null
          home_entry_id?: string | null
          home_score?: number | null
          home_source?: string | null
          id?: string
          notes?: string | null
          pens_away?: number | null
          pens_home?: number | null
          pinned?: boolean
          pitch_id?: string | null
          referee_verified_at?: string | null
          referee_verified_by?: string | null
          round?: string | null
          score_disputed?: boolean
          score_entered_at?: string | null
          score_entered_by?: string | null
          stage?: string
          starts_at?: string | null
          status?: Database["public"]["Enums"]["fixture_status"]
          updated_at?: string
          venue_id?: string | null
          venue_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fixtures_away_entry_id_fkey"
            columns: ["away_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_home_entry_id_fkey"
            columns: ["home_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_pitch_id_fkey"
            columns: ["pitch_id"]
            isOneToOne: false
            referencedRelation: "pitches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_referee_verified_by_fkey"
            columns: ["referee_verified_by"]
            isOneToOne: false
            referencedRelation: "referees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_score_entered_by_fkey"
            columns: ["score_entered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixtures_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      follower_pushes: {
        Row: {
          attempts: number
          body: string
          competition_id: string
          created_at: string
          dedupe_key: string
          entry_id: string
          fixture_id: string | null
          follower_id: string
          id: string
          kind: string
          scheduled_for: string
          sent_at: string | null
          skipped: boolean
          tag: string
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body: string
          competition_id: string
          created_at?: string
          dedupe_key: string
          entry_id: string
          fixture_id?: string | null
          follower_id: string
          id?: string
          kind: string
          scheduled_for?: string
          sent_at?: string | null
          skipped?: boolean
          tag: string
          title: string
          url: string
        }
        Update: {
          attempts?: number
          body?: string
          competition_id?: string
          created_at?: string
          dedupe_key?: string
          entry_id?: string
          fixture_id?: string | null
          follower_id?: string
          id?: string
          kind?: string
          scheduled_for?: string
          sent_at?: string | null
          skipped?: boolean
          tag?: string
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "follower_pushes_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follower_pushes_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follower_pushes_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follower_pushes_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "team_followers"
            referencedColumns: ["id"]
          },
        ]
      }
      forfeit_requests: {
        Row: {
          club_decided_at: string | null
          club_decided_by: string | null
          club_note: string | null
          competition_id: string
          created_at: string
          entry_id: string
          fixture_id: string
          id: string
          league_decided_at: string | null
          league_decided_by: string | null
          league_note: string | null
          reason: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          club_decided_at?: string | null
          club_decided_by?: string | null
          club_note?: string | null
          competition_id: string
          created_at?: string
          entry_id: string
          fixture_id: string
          id?: string
          league_decided_at?: string | null
          league_decided_by?: string | null
          league_note?: string | null
          reason: string
          requested_by: string
          status?: string
        }
        Update: {
          club_decided_at?: string | null
          club_decided_by?: string | null
          club_note?: string | null
          competition_id?: string
          created_at?: string
          entry_id?: string
          fixture_id?: string
          id?: string
          league_decided_at?: string | null
          league_decided_by?: string | null
          league_note?: string | null
          reason?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "forfeit_requests_club_decided_by_fkey"
            columns: ["club_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forfeit_requests_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forfeit_requests_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forfeit_requests_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forfeit_requests_league_decided_by_fkey"
            columns: ["league_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forfeit_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      highlight_feedback: {
        Row: {
          academy_id: string
          author_id: string | null
          body: string
          created_at: string
          highlight_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          author_id?: string | null
          body: string
          created_at?: string
          highlight_id: string
          id?: string
        }
        Update: {
          academy_id?: string
          author_id?: string | null
          body?: string
          created_at?: string
          highlight_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "highlight_feedback_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "highlight_feedback_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "highlight_feedback_highlight_fkey"
            columns: ["highlight_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "player_highlights"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      highlight_reports: {
        Row: {
          academy_id: string
          created_at: string
          highlight_id: string
          id: string
          report_id: string
          reported_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          highlight_id: string
          id?: string
          report_id: string
          reported_by?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          highlight_id?: string
          id?: string
          report_id?: string
          reported_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "highlight_reports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "highlight_reports_highlight_fkey"
            columns: ["highlight_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "player_highlights"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "highlight_reports_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "conduct_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "highlight_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      import_batches: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string
          created_players: number
          file_name: string | null
          id: string
          kind: string
          matched_players: number
          removed_players: number | null
          rows_sent: number
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by: string
          created_players?: number
          file_name?: string | null
          id?: string
          kind?: string
          matched_players?: number
          removed_players?: number | null
          rows_sent?: number
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string
          created_players?: number
          file_name?: string | null
          id?: string
          kind?: string
          matched_players?: number
          removed_players?: number | null
          rows_sent?: number
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_batches_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_batches_undone_by_fkey"
            columns: ["undone_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      imported_games: {
        Row: {
          academy_id: string
          away: string
          away_score: number | null
          division: string | null
          external_ref: string | null
          home: string
          home_score: number | null
          id: string
          imported_at: string
          imported_by: string | null
          local_date: string
          round: string | null
          season: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          away: string
          away_score?: number | null
          division?: string | null
          external_ref?: string | null
          home: string
          home_score?: number | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          local_date: string
          round?: string | null
          season: string
        }
        Update: {
          academy_id?: string
          away?: string
          away_score?: number | null
          division?: string | null
          external_ref?: string | null
          home?: string
          home_score?: number | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          local_date?: string
          round?: string | null
          season?: string
        }
        Relationships: [
          {
            foreignKeyName: "imported_games_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imported_games_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incident_reports: {
        Row: {
          academy_id: string
          ambulance: boolean
          created_at: string
          event_id: string | null
          first_aid: string | null
          id: string
          occurred_at: string
          outcome: string | null
          parent_told: boolean
          player_id: string | null
          reported_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["incident_status"]
          team_id: string | null
          what: string
          who: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          ambulance?: boolean
          created_at?: string
          event_id?: string | null
          first_aid?: string | null
          id?: string
          occurred_at?: string
          outcome?: string | null
          parent_told?: boolean
          player_id?: string | null
          reported_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["incident_status"]
          team_id?: string | null
          what: string
          who?: string | null
        }
        Update: {
          academy_id?: string
          ambulance?: boolean
          created_at?: string
          event_id?: string | null
          first_aid?: string | null
          id?: string
          occurred_at?: string
          outcome?: string | null
          parent_told?: boolean
          player_id?: string | null
          reported_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["incident_status"]
          team_id?: string | null
          what?: string
          who?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incident_reports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incident_reports_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "incident_reports_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "incident_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incident_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_teams: {
        Row: {
          academy_id: string
          invite_id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          invite_id: string
          team_id: string
        }
        Update: {
          academy_id?: string
          invite_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_teams_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invite_teams_invite_fkey"
            columns: ["invite_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "invite_teams_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      invites: {
        Row: {
          academy_id: string
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          expires_at: string
          full_name: string | null
          id: string
          invited_by: string
          phone: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["academy_role"]
          status: Database["public"]["Enums"]["invite_status"]
          token: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by: string
          phone: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          status?: Database["public"]["Enums"]["invite_status"]
          token?: string
        }
        Update: {
          academy_id?: string
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string
          phone?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          status?: Database["public"]["Enums"]["invite_status"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      join_attempts: {
        Row: {
          created_at: string
          id: number
          ip_hash: string
          link_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          ip_hash: string
          link_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          ip_hash?: string
          link_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "join_attempts_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "join_links"
            referencedColumns: ["id"]
          },
        ]
      }
      join_link_redemptions: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          link_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          link_id: string
          profile_id: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          link_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "join_link_redemptions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_link_redemptions_link_fkey"
            columns: ["link_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "join_links"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "join_link_redemptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      join_links: {
        Row: {
          academy_id: string
          code: string
          created_at: string
          created_by: string
          expires_at: string
          id: string
          label: string | null
          max_uses: number | null
          revoked_at: string | null
          role: Database["public"]["Enums"]["academy_role"]
          team_id: string | null
          token: string
          use_count: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          code?: string
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          label?: string | null
          max_uses?: number | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          team_id?: string | null
          token?: string
          use_count?: number
        }
        Update: {
          academy_id?: string
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          label?: string | null
          max_uses?: number | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["academy_role"]
          team_id?: string | null
          token?: string
          use_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "join_links_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_links_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      join_requests: {
        Row: {
          academy_id: string
          children: NonNullable<Json>
          children_names: string[]
          claimed_at: string | null
          conduct_document_id: string | null
          conduct_signed_at: string | null
          conduct_signed_name: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          dob: string | null
          email: string | null
          expires_at: string
          full_name: string
          id: string
          join_link_id: string | null
          message: string | null
          news_opt_in_at: string | null
          phone: string | null
          profile_id: string | null
          secret_hash: string
          status: Database["public"]["Enums"]["join_request_status"]
          team_id: string | null
          wanted_note: string | null
          wanted_role: Database["public"]["Enums"]["role_request_kind"] | null
          wanted_team_ids: string[]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          children?: NonNullable<Json>
          children_names?: string[]
          claimed_at?: string | null
          conduct_document_id?: string | null
          conduct_signed_at?: string | null
          conduct_signed_name?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          dob?: string | null
          email?: string | null
          expires_at?: string
          full_name: string
          id?: string
          join_link_id?: string | null
          message?: string | null
          news_opt_in_at?: string | null
          phone?: string | null
          profile_id?: string | null
          secret_hash: string
          status?: Database["public"]["Enums"]["join_request_status"]
          team_id?: string | null
          wanted_note?: string | null
          wanted_role?: Database["public"]["Enums"]["role_request_kind"] | null
          wanted_team_ids?: string[]
        }
        Update: {
          academy_id?: string
          children?: NonNullable<Json>
          children_names?: string[]
          claimed_at?: string | null
          conduct_document_id?: string | null
          conduct_signed_at?: string | null
          conduct_signed_name?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          dob?: string | null
          email?: string | null
          expires_at?: string
          full_name?: string
          id?: string
          join_link_id?: string | null
          message?: string | null
          news_opt_in_at?: string | null
          phone?: string | null
          profile_id?: string | null
          secret_hash?: string
          status?: Database["public"]["Enums"]["join_request_status"]
          team_id?: string | null
          wanted_note?: string | null
          wanted_role?: Database["public"]["Enums"]["role_request_kind"] | null
          wanted_team_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "join_requests_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_requests_conduct_document_id_fkey"
            columns: ["conduct_document_id"]
            isOneToOne: false
            referencedRelation: "consent_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_requests_link_fkey"
            columns: ["join_link_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "join_links"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "join_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_requests_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      kit_items: {
        Row: {
          academy_id: string
          archived_at: string | null
          created_at: string
          created_by: string | null
          garment: string
          id: string
          image_url: string | null
          name: string
          price_cents: number
          print_name: boolean
          print_number: boolean
          required: boolean
          sizes: string[]
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          garment?: string
          id?: string
          image_url?: string | null
          name: string
          price_cents?: number
          print_name?: boolean
          print_number?: boolean
          required?: boolean
          sizes: string[]
          sort?: number
          updated_at?: string
        }
        Update: {
          academy_id?: string
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          garment?: string
          id?: string
          image_url?: string | null
          name?: string
          price_cents?: number
          print_name?: boolean
          print_number?: boolean
          required?: boolean
          sizes?: string[]
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kit_items_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kit_order_batches: {
        Row: {
          academy_id: string
          garments: number
          id: string
          note: string | null
          reference: string
          sent_at: string
          sent_by: string | null
          supplier: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          garments?: number
          id?: string
          note?: string | null
          reference: string
          sent_at?: string
          sent_by?: string | null
          supplier?: string
        }
        Update: {
          academy_id?: string
          garments?: number
          id?: string
          note?: string | null
          reference?: string
          sent_at?: string
          sent_by?: string | null
          supplier?: string
        }
        Relationships: [
          {
            foreignKeyName: "kit_order_batches_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_order_batches_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kit_order_lines: {
        Row: {
          academy_id: string
          batch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          player_id: string | null
          print_name: string | null
          print_number: number | null
          program_id: string
          quantity: number
          registration_request_id: string | null
          request_id: string | null
          size: string
          unit_price_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          player_id?: string | null
          print_name?: string | null
          print_number?: number | null
          program_id: string
          quantity?: number
          registration_request_id?: string | null
          request_id?: string | null
          size: string
          unit_price_cents: number
          updated_at?: string
        }
        Update: {
          academy_id?: string
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          player_id?: string | null
          print_name?: string | null
          print_number?: number | null
          program_id?: string
          quantity?: number
          registration_request_id?: string | null
          request_id?: string | null
          size?: string
          unit_price_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kit_order_lines_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_order_lines_batch_fkey"
            columns: ["batch_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "kit_order_batches"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "kit_order_lines_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kit_order_lines_item_fkey"
            columns: ["item_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "kit_items"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "kit_order_lines_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "kit_order_lines_program_fkey"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "kit_order_lines_registration_fkey"
            columns: ["registration_request_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "registration_requests"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "kit_order_lines_request_fkey"
            columns: ["request_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      ladder_adjustments: {
        Row: {
          competition_id: string
          division: string
          entry_id: string
          id: string
          made_at: string
          made_by: string | null
          points: number
          reason: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          division: string
          entry_id: string
          id?: string
          made_at?: string
          made_by?: string | null
          points: number
          reason: string
        }
        Update: {
          competition_id?: string
          division?: string
          entry_id?: string
          id?: string
          made_at?: string
          made_by?: string | null
          points?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "ladder_adjustments_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_adjustments_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ladder_adjustments_made_by_fkey"
            columns: ["made_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      league_roles: {
        Row: {
          academy_id: string
          created_at: string
          granted_by: string | null
          id: string
          profile_id: string
          role: Database["public"]["Enums"]["league_role"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          granted_by?: string | null
          id?: string
          profile_id: string
          role: Database["public"]["Enums"]["league_role"]
        }
        Update: {
          academy_id?: string
          created_at?: string
          granted_by?: string | null
          id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["league_role"]
        }
        Relationships: [
          {
            foreignKeyName: "league_roles_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_roles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      levy_payments: {
        Row: {
          amount_cents: number
          club_academy_id: string
          competition_id: string
          created_at: string
          id: string
          method: string
          note: string | null
          paid_on: string
          recorded_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          club_academy_id: string
          competition_id: string
          created_at?: string
          id?: string
          method: string
          note?: string | null
          paid_on?: string
          recorded_by?: string | null
        }
        Update: {
          amount_cents?: number
          club_academy_id?: string
          competition_id?: string
          created_at?: string
          id?: string
          method?: string
          note?: string | null
          paid_on?: string
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "levy_payments_club_academy_id_fkey"
            columns: ["club_academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "levy_payments_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "levy_payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lineup_family_notes: {
        Row: {
          academy_id: string
          body: string
          event_id: string
          id: string
          kind: string
          player_id: string
          sent_at: string
          sent_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          body: string
          event_id: string
          id?: string
          kind: string
          player_id: string
          sent_at?: string
          sent_by?: string | null
        }
        Update: {
          academy_id?: string
          body?: string
          event_id?: string
          id?: string
          kind?: string
          player_id?: string
          sent_at?: string
          sent_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lineup_family_notes_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineup_family_notes_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "lineup_family_notes_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "lineup_family_notes_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lineup_plan_players: {
        Row: {
          academy_id: string
          note: string | null
          plan_id: string
          player_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          note?: string | null
          plan_id: string
          player_id: string
          reason?: string | null
        }
        Update: {
          academy_id?: string
          note?: string | null
          plan_id?: string
          player_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lineup_plan_players_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineup_plan_players_plan_id_academy_id_fkey"
            columns: ["plan_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "lineup_plans"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "lineup_plan_players_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      lineup_plans: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          event_id: string
          format: number
          formation: string
          id: string
          lineup: NonNullable<Json>
          name: string
          note: string | null
          published_at: string | null
          published_by: string | null
          told: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          event_id: string
          format: number
          formation: string
          id?: string
          lineup?: NonNullable<Json>
          name?: string
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          told?: Json | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          event_id?: string
          format?: number
          formation?: string
          id?: string
          lineup?: NonNullable<Json>
          name?: string
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          told?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lineup_plans_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineup_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineup_plans_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "lineup_plans_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      link_previews: {
        Row: {
          description: string | null
          fetched_at: string
          image_url: string | null
          ok: boolean
          site_name: string | null
          title: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          ok?: boolean
          site_name?: string | null
          title?: string | null
          url: string
        }
        Update: {
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          ok?: boolean
          site_name?: string | null
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      match_boards: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          extra_minutes: number
          format: number
          formation: string
          game_ms: number | null
          lineup: NonNullable<Json>
          period_minutes: number
          periods: number
          result_saved_at: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          extra_minutes?: number
          format: number
          formation: string
          game_ms?: number | null
          lineup?: NonNullable<Json>
          period_minutes: number
          periods?: number
          result_saved_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          extra_minutes?: number
          format?: number
          formation?: string
          game_ms?: number | null
          lineup?: NonNullable<Json>
          period_minutes?: number
          periods?: number
          result_saved_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_boards_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_boards_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "match_boards_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_corrections: {
        Row: {
          competition_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          detail: string
          entry_id: string | null
          fixture_id: string
          id: string
          kind: string
          proposed_away: number | null
          proposed_home: number | null
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          detail: string
          entry_id?: string | null
          fixture_id: string
          id?: string
          kind: string
          proposed_away?: number | null
          proposed_home?: number | null
          requested_by: string
          status?: string
        }
        Update: {
          competition_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          detail?: string
          entry_id?: string | null
          fixture_id?: string
          id?: string
          kind?: string
          proposed_away?: number | null
          proposed_home?: number | null
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_corrections_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_corrections_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_corrections_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_corrections_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_corrections_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_events: {
        Row: {
          competition_id: string
          created_at: string
          created_by: string | null
          entry_id: string
          fixture_id: string
          id: string
          kind: Database["public"]["Enums"]["match_event_kind"]
          minute: number | null
          note: string | null
          player_id: string | null
          sanction_code: string | null
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          created_by?: string | null
          entry_id: string
          fixture_id: string
          id?: string
          kind: Database["public"]["Enums"]["match_event_kind"]
          minute?: number | null
          note?: string | null
          player_id?: string | null
          sanction_code?: string | null
        }
        Update: {
          competition_id?: string
          created_at?: string
          created_by?: string | null
          entry_id?: string
          fixture_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["match_event_kind"]
          minute?: number | null
          note?: string | null
          player_id?: string | null
          sanction_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_events_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sheet_log: {
        Row: {
          action: string
          actor: string | null
          at: string
          competition_id: string
          detail: NonNullable<Json>
          entry_id: string | null
          fixture_id: string
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          competition_id: string
          detail?: NonNullable<Json>
          entry_id?: string | null
          fixture_id: string
          id?: number
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          competition_id?: string
          detail?: NonNullable<Json>
          entry_id?: string | null
          fixture_id?: string
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_sheet_log_actor_fkey"
            columns: ["actor"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheet_log_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheet_log_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sheet_players: {
        Row: {
          number: number | null
          player_id: string
          sheet_id: string
          starting: boolean
        }
        ComputedFields: never
        Insert: {
          number?: number | null
          player_id: string
          sheet_id: string
          starting?: boolean
        }
        Update: {
          number?: number | null
          player_id?: string
          sheet_id?: string
          starting?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "match_sheet_players_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "match_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sheets: {
        Row: {
          captain_player_id: string | null
          competition_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          entry_id: string
          fixture_id: string
          id: string
          keeper_player_id: string | null
          our_score: number | null
          status: Database["public"]["Enums"]["sheet_status"]
          submitted_at: string
          submitted_by: string | null
          their_score: number | null
        }
        ComputedFields: never
        Insert: {
          captain_player_id?: string | null
          competition_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          entry_id: string
          fixture_id: string
          id?: string
          keeper_player_id?: string | null
          our_score?: number | null
          status?: Database["public"]["Enums"]["sheet_status"]
          submitted_at?: string
          submitted_by?: string | null
          their_score?: number | null
        }
        Update: {
          captain_player_id?: string | null
          competition_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          entry_id?: string
          fixture_id?: string
          id?: string
          keeper_player_id?: string | null
          our_score?: number | null
          status?: Database["public"]["Enums"]["sheet_status"]
          submitted_at?: string
          submitted_by?: string | null
          their_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "match_sheets_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheets_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheets_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheets_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sheets_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          academy_id: string
          created_at: string
          emoji: string
          id: string
          message_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          profile_id: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_message_fkey"
            columns: ["message_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "message_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reports: {
        Row: {
          academy_id: string
          channel_id: string
          created_at: string
          id: string
          message_id: string
          note: string | null
          outcome: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reported_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["report_status"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          channel_id: string
          created_at?: string
          id?: string
          message_id: string
          note?: string | null
          outcome?: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reported_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
        }
        Update: {
          academy_id?: string
          channel_id?: string
          created_at?: string
          id?: string
          message_id?: string
          note?: string | null
          outcome?: string | null
          reason?: Database["public"]["Enums"]["report_reason"]
          reported_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
        }
        Relationships: [
          {
            foreignKeyName: "message_reports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reports_channel_fkey"
            columns: ["channel_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "message_reports_message_fkey"
            columns: ["message_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "message_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_translations: {
        Row: {
          body: string
          channel_id: string
          created_at: string
          lang: string
          message_id: string
          model: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          channel_id: string
          created_at?: string
          lang: string
          message_id: string
          model?: string | null
        }
        Update: {
          body?: string
          channel_id?: string
          created_at?: string
          lang?: string
          message_id?: string
          model?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_translations_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          academy_id: string
          approved_at: string | null
          approved_by: string | null
          attachments: NonNullable<Json>
          audience: string
          body: string | null
          channel_id: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          edited_at: string | null
          event_id: string | null
          id: string
          is_announcement: boolean
          mention_everyone: boolean
          mentions: string[]
          pinned_at: string | null
          pinned_by: string | null
          poll_id: string | null
          relevant_until: string | null
          reply_to_id: string | null
          scheduled_for: string | null
          sender_id: string | null
          status: Database["public"]["Enums"]["message_status"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          approved_at?: string | null
          approved_by?: string | null
          attachments?: NonNullable<Json>
          audience?: string
          body?: string | null
          channel_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          edited_at?: string | null
          event_id?: string | null
          id?: string
          is_announcement?: boolean
          mention_everyone?: boolean
          mentions?: string[]
          pinned_at?: string | null
          pinned_by?: string | null
          poll_id?: string | null
          relevant_until?: string | null
          reply_to_id?: string | null
          scheduled_for?: string | null
          sender_id?: string | null
          status?: Database["public"]["Enums"]["message_status"]
        }
        Update: {
          academy_id?: string
          approved_at?: string | null
          approved_by?: string | null
          attachments?: NonNullable<Json>
          audience?: string
          body?: string | null
          channel_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          edited_at?: string | null
          event_id?: string | null
          id?: string
          is_announcement?: boolean
          mention_everyone?: boolean
          mentions?: string[]
          pinned_at?: string | null
          pinned_by?: string | null
          poll_id?: string | null
          relevant_until?: string | null
          reply_to_id?: string | null
          scheduled_for?: string | null
          sender_id?: string | null
          status?: Database["public"]["Enums"]["message_status"]
        }
        Relationships: [
          {
            foreignKeyName: "messages_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_channel_fkey"
            columns: ["channel_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "messages_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_poll_fkey"
            columns: ["poll_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      news_consents: {
        Row: {
          at: string
          email: string | null
          id: number
          opted_in: boolean
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          email?: string | null
          id?: never
          opted_in: boolean
          profile_id: string
        }
        Update: {
          at?: string
          email?: string | null
          id?: never
          opted_in?: boolean
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_consents_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_emails: {
        Row: {
          message_id: string
          profile_id: string
          provider_id: string | null
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          profile_id: string
          provider_id?: string | null
          sent_at?: string
        }
        Update: {
          message_id?: string
          profile_id?: string
          provider_id?: string | null
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_emails_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notice_emails_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_nudges: {
        Row: {
          academy_id: string
          message_id: string
          nudged_at: string
          nudged_by: string | null
          nudged_on: string
          people: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          message_id: string
          nudged_at?: string
          nudged_by?: string | null
          nudged_on?: string
          people?: number
        }
        Update: {
          academy_id?: string
          message_id?: string
          nudged_at?: string
          nudged_by?: string | null
          nudged_on?: string
          people?: number
        }
        Relationships: [
          {
            foreignKeyName: "notice_nudges_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notice_nudges_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notice_nudges_nudged_by_fkey"
            columns: ["nudged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_reads: {
        Row: {
          channel_id: string
          last_read_at: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          last_read_at?: string
          profile_id: string
        }
        Update: {
          channel_id?: string
          last_read_at?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_reads_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notice_reads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_queue: {
        Row: {
          academy_id: string
          attempts: number
          body: string | null
          created_at: string
          dedupe_key: string | null
          escalate_sms: boolean
          id: string
          kind: string
          last_error: string | null
          payload: NonNullable<Json>
          profile_id: string
          scheduled_for: string
          sent_at: string | null
          sms_attempts: number
          sms_sent_at: string | null
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          attempts?: number
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          escalate_sms?: boolean
          id?: string
          kind: string
          last_error?: string | null
          payload?: NonNullable<Json>
          profile_id: string
          scheduled_for?: string
          sent_at?: string | null
          sms_attempts?: number
          sms_sent_at?: string | null
          title: string
          url?: string | null
        }
        Update: {
          academy_id?: string
          attempts?: number
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          escalate_sms?: boolean
          id?: string
          kind?: string
          last_error?: string | null
          payload?: NonNullable<Json>
          profile_id?: string
          scheduled_for?: string
          sent_at?: string | null
          sms_attempts?: number
          sms_sent_at?: string | null
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_queue_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_queue_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_links: {
        Row: {
          academy_id: string
          created_at: string
          expires_at: string
          id: string
          offer_id: string
          profile_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          expires_at: string
          id?: string
          offer_id: string
          profile_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          offer_id?: string
          profile_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offer_links_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_links_offer_fkey"
            columns: ["offer_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "offer_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          academy_id: string
          accept_started_at: string | null
          accepted_mailed_at: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decline_reason: string | null
          expires_at: string
          id: string
          kind: string
          player_id: string
          registration_id: string | null
          reminded_at: string | null
          squad_program_id: string
          status: Database["public"]["Enums"]["offer_status"]
          trial_registration_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          accept_started_at?: string | null
          accepted_mailed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decline_reason?: string | null
          expires_at: string
          id?: string
          kind?: string
          player_id: string
          registration_id?: string | null
          reminded_at?: string | null
          squad_program_id: string
          status?: Database["public"]["Enums"]["offer_status"]
          trial_registration_id?: string | null
        }
        Update: {
          academy_id?: string
          accept_started_at?: string | null
          accepted_mailed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decline_reason?: string | null
          expires_at?: string
          id?: string
          kind?: string
          player_id?: string
          registration_id?: string | null
          reminded_at?: string | null
          squad_program_id?: string
          status?: Database["public"]["Enums"]["offer_status"]
          trial_registration_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offers_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "offers_squad_program_fkey"
            columns: ["squad_program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "offers_trial_registration_fkey"
            columns: ["trial_registration_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "program_registrations"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      org_billing: {
        Row: {
          academy_id: string
          billing_abn: string | null
          billing_email: string | null
          billing_interval: string | null
          billing_name: string | null
          cancel_at_period_end: boolean
          coach_pro_price_cents: number | null
          coach_pro_teams: number
          created_at: string
          currency: string | null
          current_period_end: string | null
          custom_note: string | null
          custom_team_price_cents: number | null
          free: boolean | null
          free_reason: string | null
          payment_method: Json | null
          price_cents: number | null
          started_by: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          teams_billed: number | null
          trial_ends_at: string | null
          unpaid_since: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          billing_abn?: string | null
          billing_email?: string | null
          billing_interval?: string | null
          billing_name?: string | null
          cancel_at_period_end?: boolean
          coach_pro_price_cents?: number | null
          coach_pro_teams?: number
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          custom_note?: string | null
          custom_team_price_cents?: number | null
          free?: boolean | null
          free_reason?: string | null
          payment_method?: Json | null
          price_cents?: number | null
          started_by?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          teams_billed?: number | null
          trial_ends_at?: string | null
          unpaid_since?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          billing_abn?: string | null
          billing_email?: string | null
          billing_interval?: string | null
          billing_name?: string | null
          cancel_at_period_end?: boolean
          coach_pro_price_cents?: number | null
          coach_pro_teams?: number
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          custom_note?: string | null
          custom_team_price_cents?: number | null
          free?: boolean | null
          free_reason?: string | null
          payment_method?: Json | null
          price_cents?: number | null
          started_by?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          teams_billed?: number | null
          trial_ends_at?: string | null
          unpaid_since?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_billing_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: true
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_billing_started_by_fkey"
            columns: ["started_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      org_billing_history: {
        Row: {
          academy_id: string
          action: string
          actor_id: string | null
          at: string
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          action: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Update: {
          academy_id?: string
          action?: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "org_billing_history_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_billing_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      org_billing_invoices: {
        Row: {
          academy_id: string
          amount_paid_cents: number
          attempted: boolean
          buyer: NonNullable<Json>
          created_at: string
          currency: string
          due_at: string | null
          gst_cents: number
          id: string
          issued_at: string | null
          lines: NonNullable<Json>
          number: string | null
          paid_at: string | null
          seller: NonNullable<Json>
          status: string
          stripe_invoice_id: string
          total_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_paid_cents?: number
          attempted?: boolean
          buyer?: NonNullable<Json>
          created_at?: string
          currency?: string
          due_at?: string | null
          gst_cents: number
          id?: string
          issued_at?: string | null
          lines?: NonNullable<Json>
          number?: string | null
          paid_at?: string | null
          seller?: NonNullable<Json>
          status: string
          stripe_invoice_id: string
          total_cents: number
          updated_at?: string
        }
        Update: {
          academy_id?: string
          amount_paid_cents?: number
          attempted?: boolean
          buyer?: NonNullable<Json>
          created_at?: string
          currency?: string
          due_at?: string | null
          gst_cents?: number
          id?: string
          issued_at?: string | null
          lines?: NonNullable<Json>
          number?: string | null
          paid_at?: string | null
          seller?: NonNullable<Json>
          status?: string
          stripe_invoice_id?: string
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_billing_invoices_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      org_billing_reminders: {
        Row: {
          academy_id: string
          emailed_at: string | null
          episode: string
          id: number
          sent_at: string
          step: string
          told: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          emailed_at?: string | null
          episode: string
          id?: number
          sent_at?: string
          step: string
          told?: number
        }
        Update: {
          academy_id?: string
          emailed_at?: string | null
          episode?: string
          id?: number
          sent_at?: string
          step?: string
          told?: number
        }
        Relationships: [
          {
            foreignKeyName: "org_billing_reminders_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      passkey_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          profile_id: string | null
          purpose: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          challenge: string
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string | null
          purpose: string
          used_at?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string | null
          purpose?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "passkey_challenges_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      passkeys: {
        Row: {
          algorithm: number
          backed_up: boolean
          created_at: string
          credential_id: string
          device_name: string | null
          id: string
          last_used_at: string | null
          profile_id: string
          public_key: string
          sign_count: number
          transports: string[]
        }
        ComputedFields: never
        Insert: {
          algorithm: number
          backed_up?: boolean
          created_at?: string
          credential_id: string
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          profile_id: string
          public_key: string
          sign_count?: number
          transports?: string[]
        }
        Update: {
          algorithm?: number
          backed_up?: boolean
          created_at?: string
          credential_id?: string
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          profile_id?: string
          public_key?: string
          sign_count?: number
          transports?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "passkeys_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_promises: {
        Row: {
          academy_id: string
          by_date: string
          created_at: string
          id: string
          player_id: string | null
          profile_id: string
          request_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          by_date: string
          created_at?: string
          id?: string
          player_id?: string | null
          profile_id: string
          request_id: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          by_date?: string
          created_at?: string
          id?: string
          player_id?: string | null
          profile_id?: string
          request_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_promises_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "payment_promises_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_request_fkey"
            columns: ["request_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      payment_requests: {
        Row: {
          academy_id: string
          amount_cents: number
          archived_at: string | null
          closes_at: string | null
          competition_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          deposit_bps: number | null
          deposit_cents: number | null
          deposit_non_refundable: boolean
          description: string | null
          due_on: string | null
          id: string
          instalment_every_days: number
          instalments: number
          per_player: boolean
          program_id: string | null
          team_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          archived_at?: string | null
          closes_at?: string | null
          competition_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deposit_bps?: number | null
          deposit_cents?: number | null
          deposit_non_refundable?: boolean
          description?: string | null
          due_on?: string | null
          id?: string
          instalment_every_days?: number
          instalments?: number
          per_player?: boolean
          program_id?: string | null
          team_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          archived_at?: string | null
          closes_at?: string | null
          competition_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deposit_bps?: number | null
          deposit_cents?: number | null
          deposit_non_refundable?: boolean
          description?: string | null
          due_on?: string | null
          id?: string
          instalment_every_days?: number
          instalments?: number
          per_player?: boolean
          program_id?: string | null
          team_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_requests_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_requests_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_requests_program_fk"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "payment_requests_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      payments: {
        Row: {
          academy_id: string
          amount_cents: number
          card_fee_cents: number
          created_at: string
          currency: string
          hand_note: string | null
          id: string
          instalment_seq: number
          method: string | null
          paid_at: string | null
          part: string | null
          player_id: string | null
          profile_id: string | null
          recorded_by: string | null
          refunded_at: string | null
          registration_request_id: string | null
          request_id: string
          status: string
          stripe_payment_intent: string | null
          stripe_session_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          card_fee_cents?: number
          created_at?: string
          currency?: string
          hand_note?: string | null
          id?: string
          instalment_seq?: number
          method?: string | null
          paid_at?: string | null
          part?: string | null
          player_id?: string | null
          profile_id?: string | null
          recorded_by?: string | null
          refunded_at?: string | null
          registration_request_id?: string | null
          request_id: string
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          card_fee_cents?: number
          created_at?: string
          currency?: string
          hand_note?: string | null
          id?: string
          instalment_seq?: number
          method?: string | null
          paid_at?: string | null
          part?: string | null
          player_id?: string | null
          profile_id?: string | null
          recorded_by?: string | null
          refunded_at?: string | null
          registration_request_id?: string | null
          request_id?: string
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "payments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_registration_request_id_fkey"
            columns: ["registration_request_id"]
            isOneToOne: false
            referencedRelation: "registration_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_request_fkey"
            columns: ["request_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      pitch_availability: {
        Row: {
          academy_id: string
          closes: string
          id: string
          opens: string
          pitch_id: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          closes: string
          id?: string
          opens: string
          pitch_id: string
          weekday: number
        }
        Update: {
          academy_id?: string
          closes?: string
          id?: string
          opens?: string
          pitch_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "pitch_availability_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pitch_availability_pitch_id_academy_id_fkey"
            columns: ["pitch_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "pitches"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      pitch_size_rules: {
        Row: {
          academy_id: string
          age_group: string
          size: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          age_group: string
          size: string
        }
        Update: {
          academy_id?: string
          age_group?: string
          size?: string
        }
        Relationships: [
          {
            foreignKeyName: "pitch_size_rules_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      pitches: {
        Row: {
          academy_id: string
          created_at: string
          h: number
          id: string
          name: string
          parent_id: string | null
          size: string
          sort: number
          venue_id: string
          w: number
          x: number
          y: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          h?: number
          id?: string
          name: string
          parent_id?: string | null
          size?: string
          sort?: number
          venue_id: string
          w?: number
          x?: number
          y?: number
        }
        Update: {
          academy_id?: string
          created_at?: string
          h?: number
          id?: string
          name?: string
          parent_id?: string | null
          size?: string
          sort?: number
          venue_id?: string
          w?: number
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "pitches_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pitches_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "pitches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pitches_venue_id_academy_id_fkey"
            columns: ["venue_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          note: string | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note?: string | null
          profile_id: string
        }
        Update: {
          created_at?: string
          note?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admins_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_status: {
        Row: {
          body: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          resolved_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          resolved_at?: string | null
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          resolved_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_status_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_items: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          kind: string
          name: string
          starter_key: string | null
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          kind: string
          name: string
          starter_key?: string | null
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          kind?: string
          name?: string
          starter_key?: string | null
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbook_items_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_items_team_id_academy_id_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      player_clips: {
        Row: {
          academy_id: string
          added_by: string | null
          created_at: string
          event_id: string | null
          id: string
          note: string | null
          player_id: string
          shared_with_family: boolean
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          note?: string | null
          player_id: string
          shared_with_family?: boolean
          title: string
          url: string
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          note?: string | null
          player_id?: string
          shared_with_family?: boolean
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_clips_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_clips_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_clips_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_clips_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      player_concussions: {
        Row: {
          academy_id: string
          clearance_note: string | null
          clearance_path: string | null
          clearance_uploaded_at: string | null
          clearance_uploaded_by: string | null
          cleared_at: string | null
          cleared_by: string | null
          created_at: string
          decision_note: string | null
          id: string
          note: string | null
          occurred_on: string
          player_id: string
          recorded_by: string | null
          status: Database["public"]["Enums"]["concussion_status"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          clearance_note?: string | null
          clearance_path?: string | null
          clearance_uploaded_at?: string | null
          clearance_uploaded_by?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          decision_note?: string | null
          id?: string
          note?: string | null
          occurred_on: string
          player_id: string
          recorded_by?: string | null
          status?: Database["public"]["Enums"]["concussion_status"]
        }
        Update: {
          academy_id?: string
          clearance_note?: string | null
          clearance_path?: string | null
          clearance_uploaded_at?: string | null
          clearance_uploaded_by?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          decision_note?: string | null
          id?: string
          note?: string | null
          occurred_on?: string
          player_id?: string
          recorded_by?: string | null
          status?: Database["public"]["Enums"]["concussion_status"]
        }
        Relationships: [
          {
            foreignKeyName: "player_concussions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_concussions_clearance_uploaded_by_fkey"
            columns: ["clearance_uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_concussions_cleared_by_fkey"
            columns: ["cleared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_concussions_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_concussions_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_guardians: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          is_primary: boolean
          player_id: string
          profile_id: string
          relationship: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          is_primary?: boolean
          player_id: string
          profile_id: string
          relationship?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          player_id?: string
          profile_id?: string
          relationship?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_guardians_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_guardians_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_guardians_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_highlights: {
        Row: {
          academy_id: string
          created_at: string
          created_by: string | null
          duration_ms: number
          end_ms: number | null
          event_id: string | null
          hidden_at: string | null
          hidden_by: string | null
          hidden_reason: string | null
          id: string
          in_plan_at: string | null
          kind: string
          minute: number | null
          note: string | null
          player_id: string
          reaction: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          shared_at: string | null
          shared_by: string | null
          shared_with_team: boolean
          size_bytes: number | null
          source: string
          start_ms: number | null
          storage_path: string | null
          team_id: string | null
          video_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          created_by?: string | null
          duration_ms: number
          end_ms?: number | null
          event_id?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          in_plan_at?: string | null
          kind: string
          minute?: number | null
          note?: string | null
          player_id: string
          reaction?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shared_at?: string | null
          shared_by?: string | null
          shared_with_team?: boolean
          size_bytes?: number | null
          source: string
          start_ms?: number | null
          storage_path?: string | null
          team_id?: string | null
          video_id?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          created_by?: string | null
          duration_ms?: number
          end_ms?: number | null
          event_id?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          in_plan_at?: string | null
          kind?: string
          minute?: number | null
          note?: string | null
          player_id?: string
          reaction?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shared_at?: string | null
          shared_by?: string | null
          shared_with_team?: boolean
          size_bytes?: number | null
          source?: string
          start_ms?: number | null
          storage_path?: string | null
          team_id?: string | null
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_highlights_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_highlights_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_highlights_event_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_highlights_hidden_by_fkey"
            columns: ["hidden_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_highlights_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_highlights_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_highlights_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_highlights_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_highlights_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "event_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      player_logins: {
        Row: {
          academy_id: string
          adult_at: string | null
          claimed_at: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          email: string | null
          ended_at: string | null
          ended_by: string | null
          invited_by: string
          phone: string | null
          player_id: string
          profile_id: string | null
          status: string
          token_expires_at: string | null
          token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          adult_at?: string | null
          claimed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          ended_at?: string | null
          ended_by?: string | null
          invited_by: string
          phone?: string | null
          player_id: string
          profile_id?: string | null
          status?: string
          token_expires_at?: string | null
          token_hash?: string | null
        }
        Update: {
          academy_id?: string
          adult_at?: string | null
          claimed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          ended_at?: string | null
          ended_by?: string | null
          invited_by?: string
          phone?: string | null
          player_id?: string
          profile_id?: string | null
          status?: string
          token_expires_at?: string | null
          token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_logins_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_logins_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_logins_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_logins_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_logins_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_medical: {
        Row: {
          academy_id: string
          allergies: string | null
          ambulance_cover: string | null
          coach_note: string | null
          conditions: string | null
          created_at: string
          dietary: string | null
          doctor_name: string | null
          doctor_phone: string | null
          emergency_name: string | null
          emergency_phone: string | null
          emergency_relation: string | null
          first_aid_consent: boolean
          medicare_number: string | null
          medications: string | null
          player_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          allergies?: string | null
          ambulance_cover?: string | null
          coach_note?: string | null
          conditions?: string | null
          created_at?: string
          dietary?: string | null
          doctor_name?: string | null
          doctor_phone?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          first_aid_consent?: boolean
          medicare_number?: string | null
          medications?: string | null
          player_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          allergies?: string | null
          ambulance_cover?: string | null
          coach_note?: string | null
          conditions?: string | null
          created_at?: string
          dietary?: string | null
          doctor_name?: string | null
          doctor_phone?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          first_aid_consent?: boolean
          medicare_number?: string | null
          medications?: string | null
          player_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_medical_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_medical_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_medical_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_profiles: {
        Row: {
          academy_id: string
          back_about: string | null
          captaincy: string | null
          development_status: string | null
          injured: boolean
          injured_note: string | null
          injured_since: string | null
          injury_at: string | null
          injury_by: string | null
          player_id: string
          position: string | null
          second_position: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          back_about?: string | null
          captaincy?: string | null
          development_status?: string | null
          injured?: boolean
          injured_note?: string | null
          injured_since?: string | null
          injury_at?: string | null
          injury_by?: string | null
          player_id: string
          position?: string | null
          second_position?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          back_about?: string | null
          captaincy?: string | null
          development_status?: string | null
          injured?: boolean
          injured_note?: string | null
          injured_since?: string | null
          injury_at?: string | null
          injury_by?: string | null
          player_id?: string
          position?: string | null
          second_position?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_profiles_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_profiles_injury_by_fkey"
            columns: ["injury_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_profiles_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "player_profiles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_reports: {
        Row: {
          academy_id: string
          author_id: string | null
          body: string
          created_at: string
          goal_progress: Json | null
          id: string
          kind: string
          next_review_on: string | null
          plan_id: string | null
          player_id: string
          published_at: string | null
          ratings: NonNullable<Json>
          shared_with_family: boolean
          term: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          author_id?: string | null
          body: string
          created_at?: string
          goal_progress?: Json | null
          id?: string
          kind?: string
          next_review_on?: string | null
          plan_id?: string | null
          player_id: string
          published_at?: string | null
          ratings?: NonNullable<Json>
          shared_with_family?: boolean
          term?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          author_id?: string | null
          body?: string
          created_at?: string
          goal_progress?: Json | null
          id?: string
          kind?: string
          next_review_on?: string | null
          plan_id?: string | null
          player_id?: string
          published_at?: string | null
          ratings?: NonNullable<Json>
          shared_with_family?: boolean
          term?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_reports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_reports_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_reports_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "development_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_reports_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      players: {
        Row: {
          academy_id: string
          created_at: string
          dob: string | null
          ff_number: string | null
          fifa_id: string | null
          full_name: string
          gender: Database["public"]["Enums"]["player_gender"] | null
          id: string
          import_batch_id: string | null
          notes: string | null
          official_status: Database["public"]["Enums"]["official_rego_status"]
          official_status_at: string | null
          official_status_by: string | null
          photo_url: string | null
          preferred_name: string | null
          profile_id: string | null
          public_name_hidden: boolean
          school: string | null
          shirt_size: Database["public"]["Enums"]["kit_size"] | null
          shorts_size: Database["public"]["Enums"]["kit_size"] | null
          socks_size: Database["public"]["Enums"]["sock_size"] | null
          team_id: string | null
          team_since: string | null
          team_told_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          dob?: string | null
          ff_number?: string | null
          fifa_id?: string | null
          full_name: string
          gender?: Database["public"]["Enums"]["player_gender"] | null
          id?: string
          import_batch_id?: string | null
          notes?: string | null
          official_status?: Database["public"]["Enums"]["official_rego_status"]
          official_status_at?: string | null
          official_status_by?: string | null
          photo_url?: string | null
          preferred_name?: string | null
          profile_id?: string | null
          public_name_hidden?: boolean
          school?: string | null
          shirt_size?: Database["public"]["Enums"]["kit_size"] | null
          shorts_size?: Database["public"]["Enums"]["kit_size"] | null
          socks_size?: Database["public"]["Enums"]["sock_size"] | null
          team_id?: string | null
          team_since?: string | null
          team_told_at?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          dob?: string | null
          ff_number?: string | null
          fifa_id?: string | null
          full_name?: string
          gender?: Database["public"]["Enums"]["player_gender"] | null
          id?: string
          import_batch_id?: string | null
          notes?: string | null
          official_status?: Database["public"]["Enums"]["official_rego_status"]
          official_status_at?: string | null
          official_status_by?: string | null
          photo_url?: string | null
          preferred_name?: string | null
          profile_id?: string | null
          public_name_hidden?: boolean
          school?: string | null
          shirt_size?: Database["public"]["Enums"]["kit_size"] | null
          shorts_size?: Database["public"]["Enums"]["kit_size"] | null
          socks_size?: Database["public"]["Enums"]["sock_size"] | null
          team_id?: string | null
          team_since?: string | null
          team_told_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_official_status_by_fkey"
            columns: ["official_status_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      playfootball_imports: {
        Row: {
          academy_id: string
          id: string
          imported_at: string
          imported_by: string | null
          matched: number
          rows_sent: number
          unmatched: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          matched?: number
          rows_sent?: number
          unmatched?: number
        }
        Update: {
          academy_id?: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          matched?: number
          rows_sent?: number
          unmatched?: number
        }
        Relationships: [
          {
            foreignKeyName: "playfootball_imports_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playfootball_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      playfootball_rows: {
        Row: {
          academy_id: string
          claimed_at: string | null
          claimed_by: string | null
          dob: string | null
          ffa_number: string | null
          fifa_id: string | null
          full_name: string | null
          id: string
          import_id: string | null
          imported_at: string
          player_id: string | null
          status: Database["public"]["Enums"]["official_rego_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          claimed_at?: string | null
          claimed_by?: string | null
          dob?: string | null
          ffa_number?: string | null
          fifa_id?: string | null
          full_name?: string | null
          id?: string
          import_id?: string | null
          imported_at?: string
          player_id?: string | null
          status?: Database["public"]["Enums"]["official_rego_status"]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          claimed_at?: string | null
          claimed_by?: string | null
          dob?: string | null
          ffa_number?: string | null
          fifa_id?: string | null
          full_name?: string | null
          id?: string
          import_id?: string | null
          imported_at?: string
          player_id?: string | null
          status?: Database["public"]["Enums"]["official_rego_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "playfootball_rows_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playfootball_rows_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playfootball_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "playfootball_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playfootball_rows_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_votes: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          note: string | null
          option_ids: string[]
          player_id: string | null
          poll_id: string
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          note?: string | null
          option_ids: string[]
          player_id?: string | null
          poll_id: string
          profile_id: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          note?: string | null
          option_ids?: string[]
          player_id?: string | null
          poll_id?: string
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_votes_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "poll_votes_poll_fkey"
            columns: ["poll_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "poll_votes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      polls: {
        Row: {
          academy_id: string
          anonymous: boolean
          channel_id: string
          closed_at: string | null
          closes_at: string | null
          created_at: string
          created_by: string
          id: string
          linked_event_id: string | null
          message_id: string | null
          multi: boolean
          options: NonNullable<Json>
          question: string
          type: Database["public"]["Enums"]["poll_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          anonymous?: boolean
          channel_id: string
          closed_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          linked_event_id?: string | null
          message_id?: string | null
          multi?: boolean
          options?: NonNullable<Json>
          question: string
          type?: Database["public"]["Enums"]["poll_type"]
          updated_at?: string
        }
        Update: {
          academy_id?: string
          anonymous?: boolean
          channel_id?: string
          closed_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          linked_event_id?: string | null
          message_id?: string | null
          multi?: boolean
          options?: NonNullable<Json>
          question?: string
          type?: Database["public"]["Enums"]["poll_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "polls_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "polls_channel_fkey"
            columns: ["channel_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "polls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "polls_event_fkey"
            columns: ["linked_event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "polls_message_fkey"
            columns: ["message_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      potm_votes: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          player_id: string
          voter_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          player_id: string
          voter_id: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          player_id?: string
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "potm_votes_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "potm_votes_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "potm_votes_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "potm_votes_voter_id_fkey"
            columns: ["voter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          appearance: string
          avatar_url: string | null
          chat_language: string | null
          colour_mode: string
          created_at: string
          erased_at: string | null
          first_name: string
          full_name: string
          id: string
          last_name: string
          middle_name: string | null
          name_check_needed: boolean
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appearance?: string
          avatar_url?: string | null
          chat_language?: string | null
          colour_mode?: string
          created_at?: string
          erased_at?: string | null
          first_name?: string
          full_name?: string
          id: string
          last_name?: string
          middle_name?: string | null
          name_check_needed?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          appearance?: string
          avatar_url?: string | null
          chat_language?: string | null
          colour_mode?: string
          created_at?: string
          erased_at?: string | null
          first_name?: string
          full_name?: string
          id?: string
          last_name?: string
          middle_name?: string | null
          name_check_needed?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      program_registrations: {
        Row: {
          academy_id: string
          answers: NonNullable<Json>
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          player_id: string
          program_id: string
          status: Database["public"]["Enums"]["registration_status"]
          submitted_by: string
          updated_at: string
          waitlist_position: number | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          answers?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          player_id: string
          program_id: string
          status?: Database["public"]["Enums"]["registration_status"]
          submitted_by: string
          updated_at?: string
          waitlist_position?: number | null
        }
        Update: {
          academy_id?: string
          answers?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          player_id?: string
          program_id?: string
          status?: Database["public"]["Enums"]["registration_status"]
          submitted_by?: string
          updated_at?: string
          waitlist_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "program_registrations_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_registrations_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_registrations_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "program_registrations_program_fkey"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "program_registrations_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          academy_id: string
          born_from_year: number | null
          born_to_year: number | null
          capacity: number | null
          closes_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          gender: Database["public"]["Enums"]["player_gender"] | null
          id: string
          kind: Database["public"]["Enums"]["program_kind"]
          kit_order: boolean
          name: string
          opens_at: string | null
          pay_timing: string
          payment_request_id: string | null
          payment_required: boolean
          questions: NonNullable<Json>
          refund_bps_after: number
          requires_official_rego: boolean
          season: string | null
          starts_on: string | null
          status: Database["public"]["Enums"]["program_status"]
          team_id: string | null
          updated_at: string
          waitlist_enabled: boolean
          withdraw_until: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          born_from_year?: number | null
          born_to_year?: number | null
          capacity?: number | null
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          gender?: Database["public"]["Enums"]["player_gender"] | null
          id?: string
          kind?: Database["public"]["Enums"]["program_kind"]
          kit_order?: boolean
          name: string
          opens_at?: string | null
          pay_timing?: string
          payment_request_id?: string | null
          payment_required?: boolean
          questions?: NonNullable<Json>
          refund_bps_after?: number
          requires_official_rego?: boolean
          season?: string | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["program_status"]
          team_id?: string | null
          updated_at?: string
          waitlist_enabled?: boolean
          withdraw_until?: string | null
        }
        Update: {
          academy_id?: string
          born_from_year?: number | null
          born_to_year?: number | null
          capacity?: number | null
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          gender?: Database["public"]["Enums"]["player_gender"] | null
          id?: string
          kind?: Database["public"]["Enums"]["program_kind"]
          kit_order?: boolean
          name?: string
          opens_at?: string | null
          pay_timing?: string
          payment_request_id?: string | null
          payment_required?: boolean
          questions?: NonNullable<Json>
          refund_bps_after?: number
          requires_official_rego?: boolean
          season?: string | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["program_status"]
          team_id?: string | null
          updated_at?: string
          waitlist_enabled?: boolean
          withdraw_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "programs_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programs_payment_request_fkey"
            columns: ["payment_request_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "programs_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string | null
          created_at: string
          device_label: string | null
          endpoint: string
          failed_at: string | null
          failure_count: number
          id: string
          last_used_at: string | null
          p256dh: string | null
          platform: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          auth?: string | null
          created_at?: string
          device_label?: string | null
          endpoint: string
          failed_at?: string | null
          failure_count?: number
          id?: string
          last_used_at?: string | null
          p256dh?: string | null
          platform?: string
          profile_id: string
        }
        Update: {
          auth?: string | null
          created_at?: string
          device_label?: string | null
          endpoint?: string
          failed_at?: string | null
          failure_count?: number
          id?: string
          last_used_at?: string | null
          p256dh?: string | null
          platform?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_appointments: {
        Row: {
          academy_id: string
          batch_id: string | null
          checked_in_at: string | null
          competition_id: string
          created_at: string
          fee_cents: number | null
          fixture_id: string
          id: string
          offered_at: string
          offered_by: string | null
          referee_id: string
          report: Json | null
          reported_at: string | null
          responded_at: string | null
          response_note: string | null
          role: Database["public"]["Enums"]["referee_role"]
          status: Database["public"]["Enums"]["appointment_status"]
          withdrawn_note: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          batch_id?: string | null
          checked_in_at?: string | null
          competition_id: string
          created_at?: string
          fee_cents?: number | null
          fixture_id: string
          id?: string
          offered_at?: string
          offered_by?: string | null
          referee_id: string
          report?: Json | null
          reported_at?: string | null
          responded_at?: string | null
          response_note?: string | null
          role?: Database["public"]["Enums"]["referee_role"]
          status?: Database["public"]["Enums"]["appointment_status"]
          withdrawn_note?: string | null
        }
        Update: {
          academy_id?: string
          batch_id?: string | null
          checked_in_at?: string | null
          competition_id?: string
          created_at?: string
          fee_cents?: number | null
          fixture_id?: string
          id?: string
          offered_at?: string
          offered_by?: string | null
          referee_id?: string
          report?: Json | null
          reported_at?: string | null
          responded_at?: string | null
          response_note?: string | null
          role?: Database["public"]["Enums"]["referee_role"]
          status?: Database["public"]["Enums"]["appointment_status"]
          withdrawn_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "referee_appointments_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_appointments_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_appointments_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_appointments_offered_by_fkey"
            columns: ["offered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_appointments_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "referees"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_blockouts: {
        Row: {
          academy_id: string
          created_at: string
          ends_at: string
          id: string
          reason: string | null
          referee_id: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          ends_at: string
          id?: string
          reason?: string | null
          referee_id: string
          starts_at: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          reason?: string | null
          referee_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "referee_blockouts_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_blockouts_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "referees"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_payment_items: {
        Row: {
          academy_id: string
          amount_cents: number
          appointment_id: string
          created_at: string
          id: string
          paid_at: string | null
          referee_id: string
          run_id: string
          status: Database["public"]["Enums"]["payment_item_status"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          appointment_id: string
          created_at?: string
          id?: string
          paid_at?: string | null
          referee_id: string
          run_id: string
          status?: Database["public"]["Enums"]["payment_item_status"]
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          appointment_id?: string
          created_at?: string
          id?: string
          paid_at?: string | null
          referee_id?: string
          run_id?: string
          status?: Database["public"]["Enums"]["payment_item_status"]
        }
        Relationships: [
          {
            foreignKeyName: "referee_payment_items_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_payment_items_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "referee_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_payment_items_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "referees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_payment_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "referee_payment_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_payment_runs: {
        Row: {
          academy_id: string
          competition_id: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          paid_at: string | null
          paid_method: string | null
          period_from: string
          period_to: string
          status: Database["public"]["Enums"]["payment_run_status"]
          total_cents: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          competition_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          paid_at?: string | null
          paid_method?: string | null
          period_from: string
          period_to: string
          status?: Database["public"]["Enums"]["payment_run_status"]
          total_cents?: number
        }
        Update: {
          academy_id?: string
          competition_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          paid_at?: string | null
          paid_method?: string | null
          period_from?: string
          period_to?: string
          status?: Database["public"]["Enums"]["payment_run_status"]
          total_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "referee_payment_runs_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_payment_runs_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_payment_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referees: {
        Row: {
          academy_id: string
          allocated_by_club: string | null
          bank_details: string | null
          claim_token: string
          claimed_at: string | null
          created_at: string
          created_by: string | null
          full_name: string
          grade: string | null
          id: string
          payee_name: string | null
          phone: string | null
          profile_id: string | null
          status: string
          under_18: boolean
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          allocated_by_club?: string | null
          bank_details?: string | null
          claim_token?: string
          claimed_at?: string | null
          created_at?: string
          created_by?: string | null
          full_name: string
          grade?: string | null
          id?: string
          payee_name?: string | null
          phone?: string | null
          profile_id?: string | null
          status?: string
          under_18?: boolean
        }
        Update: {
          academy_id?: string
          allocated_by_club?: string | null
          bank_details?: string | null
          claim_token?: string
          claimed_at?: string | null
          created_at?: string
          created_by?: string | null
          full_name?: string
          grade?: string | null
          id?: string
          payee_name?: string | null
          phone?: string | null
          profile_id?: string | null
          status?: string
          under_18?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "referees_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referees_allocated_by_club_fkey"
            columns: ["allocated_by_club"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referees_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referees_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      refunds: {
        Row: {
          academy_id: string
          amount_cents: number
          id: string
          issued_at: string | null
          issued_by: string | null
          note: string | null
          payment_id: string
          player_id: string | null
          reason: string | null
          registration_id: string | null
          requested_at: string
          requested_by: string | null
          status: Database["public"]["Enums"]["refund_status"]
          stripe_refund_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          note?: string | null
          payment_id: string
          player_id?: string | null
          reason?: string | null
          registration_id?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: Database["public"]["Enums"]["refund_status"]
          stripe_refund_id?: string | null
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          note?: string | null
          payment_id?: string
          player_id?: string | null
          reason?: string | null
          registration_id?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: Database["public"]["Enums"]["refund_status"]
          stripe_refund_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "refunds_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_payment_fkey"
            columns: ["payment_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "refunds_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "refunds_registration_fkey"
            columns: ["registration_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "program_registrations"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "refunds_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_attempts: {
        Row: {
          created_at: string
          id: number
          ip_hash: string
          program_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          ip_hash: string
          program_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          ip_hash?: string
          program_id?: string | null
        }
        Relationships: []
      }
      registration_drafts: {
        Row: {
          academy_id: string
          code: string | null
          created_at: string
          draft: NonNullable<Json>
          expires_at: string
          id: string
          profile_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          code?: string | null
          created_at?: string
          draft: NonNullable<Json>
          expires_at?: string
          id?: string
          profile_id?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          code?: string | null
          created_at?: string
          draft?: NonNullable<Json>
          expires_at?: string
          id?: string
          profile_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "registration_drafts_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_drafts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_requests: {
        Row: {
          academy_id: string
          answers: NonNullable<Json>
          child_dob: string
          child_gender: string | null
          child_name: string
          claimed_at: string | null
          conduct_document_id: string | null
          conduct_signed_at: string | null
          conduct_signed_name: string | null
          consents: NonNullable<Json>
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          emergency_name: string | null
          emergency_phone: string | null
          emergency_relation: string | null
          expires_at: string
          family_replied_at: string | null
          family_reply: string | null
          ffa_number: string | null
          fifa_id: string | null
          for_self: boolean
          guardian_email: string | null
          guardian_name: string
          guardian_phone: string | null
          id: string
          info_note: string | null
          info_requested_at: string | null
          info_requested_by: string | null
          kit: Json | null
          official_confirmed_at: string | null
          official_confirmed_by: string | null
          photo_path: string | null
          player_id: string | null
          playfootball_row_id: string | null
          profile_id: string | null
          program_id: string | null
          register_as: string
          registration_id: string | null
          role_note: string | null
          secret_hash: string
          shirt_size: Database["public"]["Enums"]["kit_size"] | null
          shorts_size: Database["public"]["Enums"]["kit_size"] | null
          status: string
          wwcc_checked_at: string | null
          wwcc_checked_by: string | null
          wwcc_expires_on: string | null
          wwcc_number: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          answers?: NonNullable<Json>
          child_dob: string
          child_gender?: string | null
          child_name: string
          claimed_at?: string | null
          conduct_document_id?: string | null
          conduct_signed_at?: string | null
          conduct_signed_name?: string | null
          consents?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          expires_at?: string
          family_replied_at?: string | null
          family_reply?: string | null
          ffa_number?: string | null
          fifa_id?: string | null
          for_self?: boolean
          guardian_email?: string | null
          guardian_name: string
          guardian_phone?: string | null
          id?: string
          info_note?: string | null
          info_requested_at?: string | null
          info_requested_by?: string | null
          kit?: Json | null
          official_confirmed_at?: string | null
          official_confirmed_by?: string | null
          photo_path?: string | null
          player_id?: string | null
          playfootball_row_id?: string | null
          profile_id?: string | null
          program_id?: string | null
          register_as?: string
          registration_id?: string | null
          role_note?: string | null
          secret_hash: string
          shirt_size?: Database["public"]["Enums"]["kit_size"] | null
          shorts_size?: Database["public"]["Enums"]["kit_size"] | null
          status?: string
          wwcc_checked_at?: string | null
          wwcc_checked_by?: string | null
          wwcc_expires_on?: string | null
          wwcc_number?: string | null
        }
        Update: {
          academy_id?: string
          answers?: NonNullable<Json>
          child_dob?: string
          child_gender?: string | null
          child_name?: string
          claimed_at?: string | null
          conduct_document_id?: string | null
          conduct_signed_at?: string | null
          conduct_signed_name?: string | null
          consents?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          expires_at?: string
          family_replied_at?: string | null
          family_reply?: string | null
          ffa_number?: string | null
          fifa_id?: string | null
          for_self?: boolean
          guardian_email?: string | null
          guardian_name?: string
          guardian_phone?: string | null
          id?: string
          info_note?: string | null
          info_requested_at?: string | null
          info_requested_by?: string | null
          kit?: Json | null
          official_confirmed_at?: string | null
          official_confirmed_by?: string | null
          photo_path?: string | null
          player_id?: string | null
          playfootball_row_id?: string | null
          profile_id?: string | null
          program_id?: string | null
          register_as?: string
          registration_id?: string | null
          role_note?: string | null
          secret_hash?: string
          shirt_size?: Database["public"]["Enums"]["kit_size"] | null
          shorts_size?: Database["public"]["Enums"]["kit_size"] | null
          status?: string
          wwcc_checked_at?: string | null
          wwcc_checked_by?: string | null
          wwcc_expires_on?: string | null
          wwcc_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registration_requests_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_conduct_document_id_fkey"
            columns: ["conduct_document_id"]
            isOneToOne: false
            referencedRelation: "consent_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_info_requested_by_fkey"
            columns: ["info_requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_official_confirmed_by_fkey"
            columns: ["official_confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_playfootball_row_id_fkey"
            columns: ["playfootball_row_id"]
            isOneToOne: false
            referencedRelation: "playfootball_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_requests_program_fk"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "registration_requests_wwcc_checked_by_fkey"
            columns: ["wwcc_checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      respect_marks: {
        Row: {
          about_entry_id: string
          by_entry_id: string | null
          coaches: number
          competition_id: string
          created_at: string
          fixture_id: string
          id: string
          marker_id: string
          marker_role: string
          note: string | null
          players: number
          spectators: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          about_entry_id: string
          by_entry_id?: string | null
          coaches: number
          competition_id: string
          created_at?: string
          fixture_id: string
          id?: string
          marker_id: string
          marker_role: string
          note?: string | null
          players: number
          spectators: number
          updated_at?: string
        }
        Update: {
          about_entry_id?: string
          by_entry_id?: string | null
          coaches?: number
          competition_id?: string
          created_at?: string
          fixture_id?: string
          id?: string
          marker_id?: string
          marker_role?: string
          note?: string | null
          players?: number
          spectators?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "respect_marks_about_entry_id_fkey"
            columns: ["about_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respect_marks_by_entry_id_fkey"
            columns: ["by_entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respect_marks_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respect_marks_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respect_marks_marker_id_fkey"
            columns: ["marker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      result_safety_checks: {
        Row: {
          academy_id: string
          answered_at: string | null
          answered_by: string | null
          cards: NonNullable<Json>
          created_at: string
          event_id: string
          head_knocks: NonNullable<Json>
          held_at: string | null
          held_by: string | null
          held_ours: number | null
          held_theirs: number | null
          served: NonNullable<Json>
          state: string
          suspensions: NonNullable<Json>
          team_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          answered_at?: string | null
          answered_by?: string | null
          cards?: NonNullable<Json>
          created_at?: string
          event_id: string
          head_knocks?: NonNullable<Json>
          held_at?: string | null
          held_by?: string | null
          held_ours?: number | null
          held_theirs?: number | null
          served?: NonNullable<Json>
          state?: string
          suspensions?: NonNullable<Json>
          team_id: string
        }
        Update: {
          academy_id?: string
          answered_at?: string | null
          answered_by?: string | null
          cards?: NonNullable<Json>
          created_at?: string
          event_id?: string
          head_knocks?: NonNullable<Json>
          held_at?: string | null
          held_by?: string | null
          held_ours?: number | null
          held_theirs?: number | null
          served?: NonNullable<Json>
          state?: string
          suspensions?: NonNullable<Json>
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_safety_checks_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_safety_checks_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_safety_checks_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "result_safety_checks_held_by_fkey"
            columns: ["held_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_safety_checks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      role_requests: {
        Row: {
          academy_id: string
          area: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          kind: Database["public"]["Enums"]["role_request_kind"]
          note: string | null
          profile_id: string
          status: Database["public"]["Enums"]["role_request_status"]
          team_ids: string[]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          area?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          kind: Database["public"]["Enums"]["role_request_kind"]
          note?: string | null
          profile_id: string
          status?: Database["public"]["Enums"]["role_request_status"]
          team_ids?: string[]
        }
        Update: {
          academy_id?: string
          area?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["role_request_kind"]
          note?: string | null
          profile_id?: string
          status?: Database["public"]["Enums"]["role_request_status"]
          team_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "role_requests_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      safeguarding_officers: {
        Row: {
          academy_id: string
          appointed_at: string
          appointed_by: string | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          appointed_at?: string
          appointed_by?: string | null
          profile_id: string
        }
        Update: {
          academy_id?: string
          appointed_at?: string
          appointed_by?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "safeguarding_officers_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safeguarding_officers_appointed_by_fkey"
            columns: ["appointed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safeguarding_officers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      season_ai_rewrites: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          profile_id?: string | null
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "season_ai_rewrites_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_ai_rewrites_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      season_rollovers: {
        Row: {
          academy_id: string
          confirmed_at: string
          confirmed_by: string | null
          from_season: string
          id: string
          plan: NonNullable<Json>
          result: Json | null
          snapshot: NonNullable<Json>
          to_season: string
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          confirmed_at?: string
          confirmed_by?: string | null
          from_season: string
          id?: string
          plan: NonNullable<Json>
          result?: Json | null
          snapshot: NonNullable<Json>
          to_season: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          academy_id?: string
          confirmed_at?: string
          confirmed_by?: string | null
          from_season?: string
          id?: string
          plan?: NonNullable<Json>
          result?: Json | null
          snapshot?: NonNullable<Json>
          to_season?: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "season_rollovers_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_rollovers_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_rollovers_undone_by_fkey"
            columns: ["undone_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      security_attempts: {
        Row: {
          at: string
          id: number
          key_hash: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: never
          key_hash: string
          kind: string
        }
        Update: {
          at?: string
          id?: never
          key_hash?: string
          kind?: string
        }
        Relationships: []
      }
      sign_in_aliases: {
        Row: {
          alias_id: string
          created_at: string
          profile_id: string
          provider: string
        }
        ComputedFields: never
        Insert: {
          alias_id: string
          created_at?: string
          profile_id: string
          provider: string
        }
        Update: {
          alias_id?: string
          created_at?: string
          profile_id?: string
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "sign_in_aliases_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_impressions: {
        Row: {
          day: string
          sponsor_id: string
          views: number
        }
        ComputedFields: never
        Insert: {
          day: string
          sponsor_id: string
          views?: number
        }
        Update: {
          day?: string
          sponsor_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_impressions_sponsor_id_fkey"
            columns: ["sponsor_id"]
            isOneToOne: false
            referencedRelation: "academy_sponsors"
            referencedColumns: ["id"]
          },
        ]
      }
      squad_numbers: {
        Row: {
          academy_id: string
          assigned_by: string | null
          created_at: string
          id: string
          number: number
          player_id: string
          season: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          number: number
          player_id: string
          season: string
        }
        Update: {
          academy_id?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          number?: number
          player_id?: string
          season?: string
        }
        Relationships: [
          {
            foreignKeyName: "squad_numbers_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_numbers_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_numbers_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      staff_accreditations: {
        Row: {
          academy_id: string
          created_at: string
          expires_on: string
          id: string
          note: string | null
          number: string | null
          profile_id: string
          title: string
          verified_at: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          expires_on: string
          id?: string
          note?: string | null
          number?: string | null
          profile_id: string
          title: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          expires_on?: string
          id?: string
          note?: string | null
          number?: string | null
          profile_id?: string
          title?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_accreditations_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_accreditations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_accreditations_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_clearances: {
        Row: {
          academy_id: string
          created_at: string
          expires_on: string
          id: string
          kind: Database["public"]["Enums"]["clearance_kind"]
          note: string | null
          number: string
          outcome: Database["public"]["Enums"]["clearance_outcome"]
          profile_id: string
          updated_at: string
          verified_at: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          expires_on: string
          id?: string
          kind?: Database["public"]["Enums"]["clearance_kind"]
          note?: string | null
          number: string
          outcome: Database["public"]["Enums"]["clearance_outcome"]
          profile_id: string
          updated_at?: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          expires_on?: string
          id?: string
          kind?: Database["public"]["Enums"]["clearance_kind"]
          note?: string | null
          number?: string
          outcome?: Database["public"]["Enums"]["clearance_outcome"]
          profile_id?: string
          updated_at?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_clearances_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_clearances_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_clearances_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      streams: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "streams_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      support_replies: {
        Row: {
          body: string
          created_at: string
          from_staff: boolean
          id: string
          profile_id: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_staff?: boolean
          id?: string
          profile_id?: string | null
          request_id: string
        }
        Update: {
          body?: string
          created_at?: string
          from_staff?: boolean
          id?: string
          profile_id?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_replies_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_replies_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "support_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      support_requests: {
        Row: {
          academy_id: string | null
          body: string
          created_at: string
          id: string
          profile_id: string
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id?: string | null
          body: string
          created_at?: string
          id?: string
          profile_id: string
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          academy_id?: string | null
          body?: string
          created_at?: string
          id?: string
          profile_id?: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      suspensions: {
        Row: {
          academy_id: string
          appeal_note: string | null
          appealed_at: string | null
          competition_id: string | null
          decided_at: string | null
          decided_by: string | null
          entry_id: string | null
          from_club_event_id: string | null
          from_event_id: string | null
          from_fixture_id: string | null
          games: number
          id: string
          issued_at: string
          issued_by: string | null
          note: string | null
          player_id: string
          reason: string
          sanction_code: string | null
          scope: string
          served: number
          status: Database["public"]["Enums"]["suspension_status"]
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          appeal_note?: string | null
          appealed_at?: string | null
          competition_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          entry_id?: string | null
          from_club_event_id?: string | null
          from_event_id?: string | null
          from_fixture_id?: string | null
          games: number
          id?: string
          issued_at?: string
          issued_by?: string | null
          note?: string | null
          player_id: string
          reason: string
          sanction_code?: string | null
          scope?: string
          served?: number
          status?: Database["public"]["Enums"]["suspension_status"]
        }
        Update: {
          academy_id?: string
          appeal_note?: string | null
          appealed_at?: string | null
          competition_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          entry_id?: string | null
          from_club_event_id?: string | null
          from_event_id?: string | null
          from_fixture_id?: string | null
          games?: number
          id?: string
          issued_at?: string
          issued_by?: string | null
          note?: string | null
          player_id?: string
          reason?: string
          sanction_code?: string | null
          scope?: string
          served?: number
          status?: Database["public"]["Enums"]["suspension_status"]
        }
        Relationships: [
          {
            foreignKeyName: "suspensions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_from_club_event_id_fkey"
            columns: ["from_club_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_from_event_id_fkey"
            columns: ["from_event_id"]
            isOneToOne: false
            referencedRelation: "match_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_from_fixture_id_fkey"
            columns: ["from_fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspensions_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      team_coach_pro: {
        Row: {
          academy_id: string
          added_by: string | null
          billing_interval: string | null
          cancel_at_period_end: boolean
          comp_reason: string | null
          created_at: string
          currency: string | null
          current_period_end: string | null
          past_due_since: string | null
          price_cents: number | null
          source: string
          status: string
          stripe_customer_id: string | null
          stripe_session_id: string | null
          stripe_subscription_id: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          added_by?: string | null
          billing_interval?: string | null
          cancel_at_period_end?: boolean
          comp_reason?: string | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          past_due_since?: string | null
          price_cents?: number | null
          source: string
          status: string
          stripe_customer_id?: string | null
          stripe_session_id?: string | null
          stripe_subscription_id?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          added_by?: string | null
          billing_interval?: string | null
          cancel_at_period_end?: boolean
          comp_reason?: string | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          past_due_since?: string | null
          price_cents?: number | null
          source?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_session_id?: string | null
          stripe_subscription_id?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_coach_pro_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_coach_pro_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_coach_pro_team_fk"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      team_coach_pro_history: {
        Row: {
          academy_id: string
          action: string
          actor_id: string | null
          at: string
          detail: NonNullable<Json>
          id: number
          status: string
          team_id: string
          until: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          action: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          status: string
          team_id: string
          until?: string | null
        }
        Update: {
          academy_id?: string
          action?: string
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          status?: string
          team_id?: string
          until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_coach_pro_history_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_coach_pro_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_coach_pro_history_team_fk"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      team_duties: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          position: number
          team_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          position?: number
          team_id: string
          title: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          position?: number
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_duties_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_duties_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      team_followers: {
        Row: {
          auth: string
          competition_id: string
          created_at: string
          delivered_at: string | null
          endpoint: string
          entry_id: string
          failures: number
          id: string
          p256dh: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          competition_id: string
          created_at?: string
          delivered_at?: string | null
          endpoint: string
          entry_id: string
          failures?: number
          id?: string
          p256dh: string
        }
        Update: {
          auth?: string
          competition_id?: string
          created_at?: string
          delivered_at?: string | null
          endpoint?: string
          entry_id?: string
          failures?: number
          id?: string
          p256dh?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_followers_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_followers_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "competition_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          profile_id: string
          role: Database["public"]["Enums"]["academy_role"]
          team_id: string
          via_family: boolean
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          profile_id: string
          role?: Database["public"]["Enums"]["academy_role"]
          team_id: string
          via_family?: boolean
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["academy_role"]
          team_id?: string
          via_family?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "team_members_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      teams: {
        Row: {
          academy_id: string
          age_group: string
          capacity: number | null
          created_at: string
          created_by: string | null
          ended_at: string | null
          external_ref: string | null
          gender: Database["public"]["Enums"]["team_gender"] | null
          home_venue_id: string | null
          id: string
          kit_alt: string | null
          kit_away: string | null
          kit_home: string | null
          kit_keeper: string | null
          label: string | null
          name: string
          rolled_from: string | null
          season: string
          skip_import: boolean
          status: Database["public"]["Enums"]["team_status"]
          stream_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          age_group: string
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          external_ref?: string | null
          gender?: Database["public"]["Enums"]["team_gender"] | null
          home_venue_id?: string | null
          id?: string
          kit_alt?: string | null
          kit_away?: string | null
          kit_home?: string | null
          kit_keeper?: string | null
          label?: string | null
          name: string
          rolled_from?: string | null
          season?: string
          skip_import?: boolean
          status?: Database["public"]["Enums"]["team_status"]
          stream_id?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          age_group?: string
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          external_ref?: string | null
          gender?: Database["public"]["Enums"]["team_gender"] | null
          home_venue_id?: string | null
          id?: string
          kit_alt?: string | null
          kit_away?: string | null
          kit_home?: string | null
          kit_keeper?: string | null
          label?: string | null
          name?: string
          rolled_from?: string | null
          season?: string
          skip_import?: boolean
          status?: Database["public"]["Enums"]["team_status"]
          stream_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_home_venue_fkey"
            columns: ["home_venue_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "teams_rolled_from_fkey"
            columns: ["rolled_from"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_stream_fkey"
            columns: ["stream_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "streams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      training_loads: {
        Row: {
          academy_id: string
          created_at: string
          event_id: string
          load: number | null
          logged_as: string
          logged_by: string | null
          minutes: number
          player_id: string
          rpe: number
          session_at: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          event_id: string
          load?: never
          logged_as: string
          logged_by?: string | null
          minutes: number
          player_id: string
          rpe: number
          session_at: string
          team_id: string
          updated_at?: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          event_id?: string
          load?: never
          logged_as?: string
          logged_by?: string | null
          minutes?: number
          player_id?: string
          rpe?: number
          session_at?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_loads_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_loads_event_id_academy_id_fkey"
            columns: ["event_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "training_loads_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_loads_player_id_academy_id_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      translation_takes: {
        Row: {
          academy_id: string
          created_at: string
          id: string
          n: number
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          created_at?: string
          id?: string
          n: number
          profile_id: string
        }
        Update: {
          academy_id?: string
          created_at?: string
          id?: string
          n?: number
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "translation_takes_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "translation_takes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_placements: {
        Row: {
          academy_id: string
          decided_at: string
          decided_by: string | null
          id: string
          player_id: string
          program_id: string
          published_at: string | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          player_id: string
          program_id: string
          published_at?: string | null
          team_id?: string | null
        }
        Update: {
          academy_id?: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          player_id?: string
          program_id?: string
          published_at?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trial_placements_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_placements_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_placements_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "trial_placements_program_fkey"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "trial_placements_team_fkey"
            columns: ["team_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      trial_ratings: {
        Row: {
          academy_id: string
          coach_id: string
          created_at: string
          id: string
          note: string | null
          player_id: string
          program_id: string
          rating: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          coach_id: string
          created_at?: string
          id?: string
          note?: string | null
          player_id: string
          program_id: string
          rating: number
          updated_at?: string
        }
        Update: {
          academy_id?: string
          coach_id?: string
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string
          program_id?: string
          rating?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trial_ratings_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_ratings_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_ratings_player_fkey"
            columns: ["player_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "trial_ratings_program_fkey"
            columns: ["program_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "academy_id"]
          },
        ]
      }
      trialist_steps: {
        Row: {
          academy_id: string
          confirmed_at: string | null
          declined_at: string | null
          invited_at: string | null
          invited_event_id: string | null
          registration_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          confirmed_at?: string | null
          declined_at?: string | null
          invited_at?: string | null
          invited_event_id?: string | null
          registration_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          confirmed_at?: string | null
          declined_at?: string | null
          invited_at?: string | null
          invited_event_id?: string | null
          registration_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trialist_steps_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trialist_steps_invited_event_id_fkey"
            columns: ["invited_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trialist_steps_registration_fkey"
            columns: ["registration_id", "academy_id"]
            isOneToOne: false
            referencedRelation: "program_registrations"
            referencedColumns: ["id", "academy_id"]
          },
          {
            foreignKeyName: "trialist_steps_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trusted_devices: {
        Row: {
          created_at: string
          device_hash: string
          id: string
          label: string | null
          last_used_at: string
          profile_id: string
          trusted_until: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_hash: string
          id?: string
          label?: string | null
          last_used_at?: string
          profile_id: string
          trusted_until: string
        }
        Update: {
          created_at?: string
          device_hash?: string
          id?: string
          label?: string | null
          last_used_at?: string
          profile_id?: string
          trusted_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "trusted_devices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      two_step_codes: {
        Row: {
          attempts: number
          channel: string
          code_hash: string | null
          created_at: string
          demo_code: string | null
          destination: string
          expires_at: string
          profile_id: string
          salt: string | null
          sends: number
          sent_to: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          code_hash?: string | null
          created_at?: string
          demo_code?: string | null
          destination: string
          expires_at: string
          profile_id: string
          salt?: string | null
          sends?: number
          sent_to: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          channel?: string
          code_hash?: string | null
          created_at?: string
          demo_code?: string | null
          destination?: string
          expires_at?: string
          profile_id?: string
          salt?: string | null
          sends?: number
          sent_to?: string
          window_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_step_codes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      two_step_passes: {
        Row: {
          passed_at: string
          profile_id: string
          session_id: string
          trusted_until: string
        }
        ComputedFields: never
        Insert: {
          passed_at?: string
          profile_id: string
          session_id: string
          trusted_until: string
        }
        Update: {
          passed_at?: string
          profile_id?: string
          session_id?: string
          trusted_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_step_passes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_settings: {
        Row: {
          compact_lists: boolean
          created_at: string
          digest_minutes: number
          home_order: string
          home_sections: Json | null
          notify_announcements: boolean
          notify_messages: boolean
          notify_reminder_24h: boolean
          notify_reminder_2h: boolean
          notify_rsvp_changes: boolean
          password_deferred_at: string | null
          password_set_at: string | null
          profile_id: string
          quiet_hours_enabled: boolean
          quiet_hours_end: string
          quiet_hours_start: string
          text_scale: string
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          compact_lists?: boolean
          created_at?: string
          digest_minutes?: number
          home_order?: string
          home_sections?: Json | null
          notify_announcements?: boolean
          notify_messages?: boolean
          notify_reminder_24h?: boolean
          notify_reminder_2h?: boolean
          notify_rsvp_changes?: boolean
          password_deferred_at?: string | null
          password_set_at?: string | null
          profile_id: string
          quiet_hours_enabled?: boolean
          quiet_hours_end?: string
          quiet_hours_start?: string
          text_scale?: string
          theme?: string
          updated_at?: string
        }
        Update: {
          compact_lists?: boolean
          created_at?: string
          digest_minutes?: number
          home_order?: string
          home_sections?: Json | null
          notify_announcements?: boolean
          notify_messages?: boolean
          notify_reminder_24h?: boolean
          notify_reminder_2h?: boolean
          notify_rsvp_changes?: boolean
          password_deferred_at?: string | null
          password_set_at?: string | null
          profile_id?: string
          quiet_hours_enabled?: boolean
          quiet_hours_end?: string
          quiet_hours_start?: string
          text_scale?: string
          theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          academy_id: string
          address: string | null
          amenities: NonNullable<Json>
          created_at: string
          id: string
          lat: number | null
          lng: number | null
          name: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          address?: string | null
          amenities?: NonNullable<Json>
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          academy_id?: string
          address?: string | null
          amenities?: NonNullable<Json>
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "venues_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
        ]
      }
      voucher_redemptions: {
        Row: {
          academy_id: string
          amount_cents: number
          created_at: string
          id: string
          player_id: string | null
          profile_id: string
          request_id: string
          voucher_id: string
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          amount_cents: number
          created_at?: string
          id?: string
          player_id?: string | null
          profile_id: string
          request_id: string
          voucher_id: string
        }
        Update: {
          academy_id?: string
          amount_cents?: number
          created_at?: string
          id?: string
          player_id?: string | null
          profile_id?: string
          request_id?: string
          voucher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voucher_redemptions_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voucher_redemptions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voucher_redemptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voucher_redemptions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voucher_redemptions_voucher_id_fkey"
            columns: ["voucher_id"]
            isOneToOne: false
            referencedRelation: "vouchers"
            referencedColumns: ["id"]
          },
        ]
      }
      vouchers: {
        Row: {
          academy_id: string
          active: boolean
          amount_cents: number | null
          child_dob: string | null
          child_name: string | null
          code: string
          created_at: string
          created_by: string | null
          entered_by: string | null
          expires_on: string | null
          id: string
          kind: string
          label: string
          max_uses: number | null
          percent_bps: number | null
          program_id: string | null
          redeemed_at: string | null
          redeemed_by: string | null
          registration_request_id: string | null
          used_count: number
          voucher_number: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          active?: boolean
          amount_cents?: number | null
          child_dob?: string | null
          child_name?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          entered_by?: string | null
          expires_on?: string | null
          id?: string
          kind?: string
          label: string
          max_uses?: number | null
          percent_bps?: number | null
          program_id?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          registration_request_id?: string | null
          used_count?: number
          voucher_number?: string | null
        }
        Update: {
          academy_id?: string
          active?: boolean
          amount_cents?: number | null
          child_dob?: string | null
          child_name?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          entered_by?: string | null
          expires_on?: string | null
          id?: string
          kind?: string
          label?: string
          max_uses?: number | null
          percent_bps?: number | null
          program_id?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          registration_request_id?: string | null
          used_count?: number
          voucher_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vouchers_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: false
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vouchers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vouchers_entered_by_fkey"
            columns: ["entered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vouchers_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vouchers_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vouchers_registration_request_id_fkey"
            columns: ["registration_request_id"]
            isOneToOne: false
            referencedRelation: "registration_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      xero_settings: {
        Row: {
          academy_id: string
          mapping: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academy_id: string
          mapping?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academy_id?: string
          mapping?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "xero_settings_academy_id_fkey"
            columns: ["academy_id"]
            isOneToOne: true
            referencedRelation: "academies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "xero_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abandon_round: {
        Args: {
          p_cancel?: boolean
          p_competition: string
          p_division: string
          p_note?: string
          p_reason: string
          p_round: string
        }
        Returns: number
      }
      academy_invite_tree: {
        Args: { p_academy: string }
        Returns: {
          depth: number
          full_name: string
          invited_by: string
          inviter_name: string
          path: string[]
          profile_id: string
          role: Database["public"]["Enums"]["academy_role"]
          status: Database["public"]["Enums"]["member_status"]
        }[]
      }
      academy_results: { Args: { p_academy: string }; Returns: Json }
      accept_offer: {
        Args: { p_offer: string; p_token?: string }
        Returns: Json
      }
      account_lookup: {
        Args: { p_email: string; p_phone: string }
        Returns: Json
      }
      accreditation_board: { Args: { p_academy?: string }; Returns: Json }
      active_kids_to_redeem: {
        Args: { p_academy: string }
        Returns: {
          child_dob: string
          child_name: string
          entered_at: string
          family: string
          fee_title: string
          off_cents: number
          redeemed_at: string
          redeemed_by: string
          voucher_id: string
          voucher_number: string
          waiting: boolean
        }[]
      }
      add_club_domain: {
        Args: { p_academy: string; p_domain: string }
        Returns: string
      }
      add_division: {
        Args: {
          p_age_group?: string
          p_competition: string
          p_division: string
          p_pitch_size?: string
        }
        Returns: string
      }
      add_family_child: {
        Args: { p_first_name: string; p_team_name?: string }
        Returns: string
      }
      add_fixture_change_note: {
        Args: { p_body: string; p_request: string }
        Returns: string
      }
      add_match_photos: {
        Args: { p_event: string; p_photos: Json }
        Returns: Json
      }
      add_match_video: {
        Args: {
          p_event: string
          p_kind: string
          p_path?: string
          p_title?: string
          p_url?: string
        }
        Returns: Json
      }
      add_member_role: {
        Args: {
          p_academy: string
          p_profile: string
          p_role: Database["public"]["Enums"]["academy_role"]
        }
        Returns: Database["public"]["Enums"]["academy_role"][]
      }
      add_pitch: { Args: { p_name?: string; p_venue: string }; Returns: string }
      add_player_clip: {
        Args: {
          p_event?: string
          p_note?: string
          p_player: string
          p_share?: boolean
          p_title: string
          p_url: string
        }
        Returns: string
      }
      add_referee: {
        Args: {
          p_competition: string
          p_full_name: string
          p_grade?: string
          p_phone?: string
          p_profile?: string
        }
        Returns: string
      }
      add_suspension: {
        Args: {
          p_competition: string
          p_games: number
          p_note?: string
          p_player: string
          p_reason: string
        }
        Returns: string
      }
      add_to_channel: {
        Args: {
          p_channel: string
          p_profile: string
          p_role?: Database["public"]["Enums"]["channel_member_role"]
        }
        Returns: undefined
      }
      admin_hub: { Args: { p_academy: string }; Returns: Json }
      analysis_pro_children: { Args: Record<PropertyKey, never>; Returns: Json }
      analysis_pro_ended: {
        Args: {
          p_entitlement: string
          p_reason?: string
          p_refund_cents: number
        }
        Returns: boolean
      }
      analysis_pro_intent: {
        Args: {
          p_id: string
          p_kind: string
          p_plan: string
          p_platform?: string
        }
        Returns: Json
      }
      analysis_pro_record: { Args: { p: Json }; Returns: Json }
      analysis_pro_refresh_markers: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      announcement_reach: { Args: { p_message: string }; Returns: Json }
      answer_all_training: { Args: { p_player: string }; Returns: Json }
      answer_development_plan: {
        Args: { p_agree: boolean; p_comment?: string; p_plan: string }
        Returns: Json
      }
      answer_fixture_change: {
        Args: { p_agree: boolean; p_note?: string; p_request: string }
        Returns: undefined
      }
      answer_safety_check: {
        Args: { p_answers: Json; p_event: string }
        Returns: Json
      }
      applied_migration: { Args: { p_name: string }; Returns: string }
      apply_active_kids_voucher: {
        Args: {
          p_child_dob: string
          p_child_name: string
          p_number: string
          p_player: string
          p_request: string
        }
        Returns: Json
      }
      apply_imported_results: {
        Args: { p_academy: string; p_events: Json; p_team: string }
        Returns: Json
      }
      apply_referee_allocation: {
        Args: { p_competition: string; p_rows: Json }
        Returns: Json
      }
      appoint_referee: {
        Args: {
          p_fixture: string
          p_referee: string
          p_role?: Database["public"]["Enums"]["referee_role"]
        }
        Returns: string
      }
      archive_kit_item: {
        Args: { p_archived?: boolean; p_item: string }
        Returns: undefined
      }
      ask_for_helpers: { Args: { p_event: string }; Returns: number }
      ask_to_join: {
        Args: {
          p_children?: Json
          p_conduct_document?: string
          p_conduct_name?: string
          p_message?: string
          p_slug: string
        }
        Returns: Json
      }
      attach_playbook: {
        Args: { p_event: string; p_items: string[]; p_share?: boolean }
        Returns: Json
      }
      attempt_allowed: {
        Args: {
          p_key: string
          p_kind: string
          p_max: number
          p_minutes: number
        }
        Returns: boolean
      }
      attempts_over: {
        Args: {
          p_key: string
          p_kind: string
          p_max: number
          p_minutes: number
        }
        Returns: boolean
      }
      attendance_details: { Args: { p_event: string }; Returns: Json }
      attendance_summary: {
        Args: { p_academy: string; p_from?: string; p_team?: string }
        Returns: {
          absent: number
          excused: number
          late: number
          player_id: string
          player_name: string
          present: number
          rate: number
          sessions: number
          unmarked: number
        }[]
      }
      availability_grid: {
        Args: { p_past?: number; p_team: string; p_upcoming?: number }
        Returns: Json
      }
      ban_person: {
        Args: {
          p_academy: string
          p_ends_on?: string
          p_name?: string
          p_note?: string
          p_player?: string
          p_profile?: string
          p_reason: string
        }
        Returns: string
      }
      bans_list: { Args: { p_academy: string }; Returns: Json }
      billing_invoice: { Args: { p_invoice: string }; Returns: Json }
      billing_invoice_record: {
        Args: { p: Json; p_academy: string }
        Returns: string
      }
      billing_notice: { Args: { p_academy: string }; Returns: Json }
      billing_record: { Args: { p: Json; p_academy: string }; Returns: string }
      billing_refresh_markers: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      billing_state: { Args: { p_academy: string }; Returns: Json }
      block_person: { Args: { p_profile: string }; Returns: Json }
      board_event: {
        Args: {
          p_assist?: string
          p_at?: string
          p_client_id: string
          p_detail?: Json
          p_event: string
          p_kind: string
          p_minute?: number
          p_note?: string
          p_period?: number
          p_player?: string
          p_stoppage?: number
        }
        Returns: Json
      }
      board_minutes: { Args: { p_event: string }; Returns: Json }
      board_save_result: { Args: { p_event: string }; Returns: Json }
      board_setup: { Args: { p_event: string; p_setup: Json }; Returns: Json }
      board_share_timeline: { Args: { p_event: string }; Returns: Json }
      board_undo: {
        Args: { p_client_id: string; p_event: string }
        Returns: Json
      }
      broadcast_to_competition: {
        Args: { p_body: string; p_competition: string; p_urgent?: boolean }
        Returns: number
      }
      build_referee_payment_run: {
        Args: {
          p_competition: string
          p_from: string
          p_note?: string
          p_to: string
        }
        Returns: string
      }
      bulk_invite_clubs: {
        Args: { p_clubs: Json; p_competition: string; p_division: string }
        Returns: {
          club_name: string
          token: string
        }[]
      }
      bulk_scores: {
        Args: { p_competition: string; p_rows: Json }
        Returns: Json
      }
      calendar_feed_events: {
        Args: { p_token: string }
        Returns: {
          address: string
          arrive_at: string
          cancelled_at: string
          ends_at: string
          event_id: string
          kit_colour: string
          opponent: string
          starts_at: string
          timezone: string
          title: string
          updated_at: string
          venue: string
        }[]
      }
      call_off_day: {
        Args: {
          p_academy: string
          p_date: string
          p_note?: string
          p_reason?: string
          p_team?: string
          p_venue?: string
        }
        Returns: Json
      }
      call_off_fixtures: {
        Args: {
          p_cancel?: boolean
          p_competition: string
          p_date: string
          p_note?: string
          p_pitch?: string
          p_reason: string
          p_venue?: string
        }
        Returns: Json
      }
      can_post_in_channel: {
        Args: { p_channel: string; p_reply_to?: string }
        Returns: boolean
      }
      cancel_club_event: {
        Args: { p_event: string; p_reason?: string }
        Returns: Json
      }
      cancel_scheduled_message: {
        Args: { p_message: string }
        Returns: undefined
      }
      captain_teams: { Args: { p_competition: string }; Returns: Json }
      card_fee_cents: {
        Args: { p_academy: string; p_amount: number }
        Returns: number
      }
      card_sponsors: { Args: { p_academy: string }; Returns: Json }
      cast_poll_vote: {
        Args: {
          p_note?: string
          p_options: string[]
          p_player?: string
          p_poll: string
        }
        Returns: undefined
      }
      channel_mentionables: { Args: { p_channel: string }; Returns: Json }
      channel_messages: {
        Args: { p_before?: string; p_channel: string; p_limit?: number }
        Returns: {
          attachments: Json
          audience: string
          body: string
          created_at: string
          deleted_at: string
          edited_at: string
          event: Json
          event_id: string
          id: string
          is_announcement: boolean
          pinned_at: string
          poll: Json
          poll_id: string
          reply_count: number
          reply_to_announcement: boolean
          reply_to_body: string
          reply_to_id: string
          reply_to_name: string
          sender_id: string
          sender_label: string
          sender_name: string
          sender_role: Database["public"]["Enums"]["academy_role"]
        }[]
      }
      channel_screen: { Args: { p_channel: string }; Returns: Json }
      chat_screen: { Args: { p_academy?: string }; Returns: Json }
      check_in_club_event: {
        Args: {
          p_adults?: number
          p_booking?: string
          p_code?: string
          p_event: string
          p_kids?: number
        }
        Returns: Json
      }
      check_join_rate: {
        Args: { p_ip_hash: string; p_link: string }
        Returns: boolean
      }
      check_registration: {
        Args: {
          p_academy_slug: string
          p_child_dob: string
          p_consents: Json
          p_program: string
        }
        Returns: string
      }
      check_registration_rate: {
        Args: { p_ip_hash: string; p_program: string }
        Returns: boolean
      }
      check_role_registration: {
        Args: { p_academy_slug: string; p_consents: Json; p_dob: string }
        Returns: string
      }
      child_analysis: { Args: { p_player: string }; Returns: Json }
      child_game_timeline: {
        Args: { p_event: string; p_player: string }
        Returns: Json
      }
      child_login_state: { Args: { p_player: string }; Returns: Json }
      child_privacy: { Args: { p_player: string }; Returns: Json }
      claim_competition_invite: {
        Args: { p_academy: string; p_team?: string; p_token: string }
        Returns: string
      }
      claim_entry: { Args: { p_entry: string; p_slug: string }; Returns: Json }
      claim_follower_pushes: {
        Args: { p_limit?: number }
        Returns: {
          auth: string
          body: string
          endpoint: string
          follower_id: string
          id: string
          p256dh: string
          tag: string
          title: string
          url: string
        }[]
      }
      claim_membership: {
        Args: { p_academy: string; p_profile: string; p_team?: string }
        Returns: undefined
      }
      claim_notifications: {
        Args: { p_limit?: number }
        Returns: {
          auth: string
          body: string
          endpoint: string
          id: string
          kind: string
          p256dh: string
          platform: string
          profile_id: string
          sub_id: string
          title: string
          url: string
        }[]
      }
      claim_player_invite: { Args: { p_token: string }; Returns: Json }
      claim_player_login: { Args: Record<PropertyKey, never>; Returns: Json }
      claim_playfootball_child: {
        Args: {
          p_academy: string
          p_dob: string
          p_ffa: string
          p_name: string
        }
        Returns: Json
      }
      claim_referee: { Args: { p_token: string }; Returns: Json }
      claim_sms_escalations: {
        Args: { p_limit?: number }
        Returns: {
          body: string
          id: string
          phone: string
          profile_id: string
          title: string
        }[]
      }
      clearance_board: {
        Args: { p_academy?: string }
        Returns: {
          academy_role: Database["public"]["Enums"]["academy_role"]
          coaches: string
          days_left: number
          expires_on: string
          full_name: string
          kind: Database["public"]["Enums"]["clearance_kind"]
          number: string
          outcome: Database["public"]["Enums"]["clearance_outcome"]
          profile_id: string
          state: string
          verified_at: string
          verified_by: string
        }[]
      }
      close_ground: {
        Args: {
          p_academy: string
          p_date: string
          p_note?: string
          p_reason?: string
          p_venue: string
        }
        Returns: Json
      }
      close_squad_vote: {
        Args: { p_event: string; p_player?: string }
        Returns: Json
      }
      close_support_request: { Args: { p_request: string }; Returns: undefined }
      close_team_room: {
        Args: { p_audience: string; p_team: string }
        Returns: Json
      }
      club_alert_targets: { Args: { p_academy: string }; Returns: Json }
      club_allocate_referee: {
        Args: {
          p_fixture: string
          p_full_name: string
          p_grade?: string
          p_phone?: string
        }
        Returns: string
      }
      club_allocate_window: { Args: { p_fixture: string }; Returns: Json }
      club_decide_forfeit: {
        Args: { p_approve: boolean; p_note?: string; p_request: string }
        Returns: undefined
      }
      club_end_player_login: { Args: { p_player: string }; Returns: Json }
      club_event: { Args: { p_event: string }; Returns: Json }
      club_event_booking_paid: {
        Args: { p_intent: string; p_session: string }
        Returns: string
      }
      club_event_booking_refunded: {
        Args: { p_booking: string; p_refund: string }
        Returns: boolean
      }
      club_event_host: { Args: { p_event: string }; Returns: Json }
      club_health: { Args: { p_academy?: string }; Returns: Json }
      club_leaderboards: { Args: { p_academy: string }; Returns: Json }
      club_messages_sent: { Args: { p_academy: string }; Returns: Json }
      club_news_feed: { Args: { p_academy: string }; Returns: Json }
      club_officials: { Args: { p_academy: string }; Returns: Json }
      club_player_logins: { Args: { p_academy: string }; Returns: Json }
      club_rosters: {
        Args: { p_academy: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      club_site_admin: { Args: { p_academy: string }; Returns: Json }
      club_suspensions: { Args: { p_team: string }; Returns: Json }
      clubs_to_join: { Args: { p_query: string }; Returns: Json }
      coach_dashboard: { Args: { p_team: string }; Returns: Json }
      coach_pro: {
        Args: { p_academy: string }
        Returns: {
          can_manage: boolean
          cancel_at_period_end: boolean
          is_on: boolean
          status: string
          team_id: string
          team_name: string
          until: string
        }[]
      }
      coach_pro_bill: {
        Args: { p_on: boolean; p_profile?: string; p_team: string }
        Returns: string
      }
      coach_pro_record: {
        Args: {
          p_cancel_at_period_end: boolean
          p_currency?: string
          p_customer: string
          p_interval?: string
          p_period_end: string
          p_price_cents?: number
          p_profile: string
          p_session: string
          p_status: string
          p_subscription: string
          p_team: string
        }
        Returns: string
      }
      coach_pro_state: { Args: { p_academy: string }; Returns: Json }
      coach_team_places: { Args: { p_team: string }; Returns: Json }
      comp_analysis_pro: {
        Args: {
          p_id: string
          p_kind: string
          p_on?: boolean
          p_reason?: string
          p_until?: string
        }
        Returns: boolean
      }
      comp_coach_pro: {
        Args: {
          p_on?: boolean
          p_reason?: string
          p_team: string
          p_until?: string
        }
        Returns: boolean
      }
      competition_appointments: {
        Args: { p_competition: string; p_division?: string }
        Returns: Json
      }
      competition_clubs_entered: {
        Args: { p_competition: string }
        Returns: Json
      }
      competition_contacts: {
        Args: { p_competition: string }
        Returns: {
          academy_id: string
          accepted_by: string
          club_name: string
          contact_email: string
          contact_name: string
          contact_phone: string
          status: string
        }[]
      }
      competition_fees_view: { Args: { p_competition: string }; Returns: Json }
      competition_followers: {
        Args: { p_competition: string }
        Returns: number
      }
      competition_ladder: {
        Args: { p_competition: string; p_division: string }
        Returns: {
          drawn: number
          entry_id: string
          goal_difference: number
          goals_against: number
          goals_for: number
          group_label: string
          lost: number
          played: number
          points: number
          team_name: string
          won: number
        }[]
      }
      competition_ladder_breakdown: {
        Args: { p_competition: string; p_division: string; p_entry: string }
        Returns: Json
      }
      competition_people: { Args: { p_competition: string }; Returns: Json }
      competition_run_sheet: {
        Args: { p_competition: string; p_division?: string }
        Returns: {
          away_entry_id: string
          away_name: string
          away_score: number
          can_score: boolean
          division: string
          field_label: string
          fixture_id: string
          group_label: string
          home_entry_id: string
          home_name: string
          home_score: number
          referees: string
          round: string
          starts_at: string
          status: Database["public"]["Enums"]["fixture_status"]
        }[]
      }
      competition_seasons: { Args: { p_competition: string }; Returns: Json }
      competition_setup: { Args: { p_competition: string }; Returns: Json }
      compliance_dashboard: { Args: { p_academy: string }; Returns: Json }
      compliance_export: { Args: { p_academy: string }; Returns: Json }
      compliance_remind: {
        Args: { p_academy: string; p_profile: string; p_what?: string }
        Returns: Json
      }
      compliance_remind_all: {
        Args: { p_academy: string; p_states?: string[]; p_what?: string }
        Returns: Json
      }
      conduct_documents: { Args: { p_academy: string }; Returns: Json }
      conduct_register: { Args: { p_academy?: string }; Returns: Json }
      conduct_signatures: {
        Args: { p_academy: string; p_program?: string }
        Returns: Json
      }
      conduct_to_sign: {
        Args: { p_academy: string; p_for?: string }
        Returns: Json
      }
      confirm_match_sheet: {
        Args: { p_entry: string; p_fixture: string }
        Returns: undefined
      }
      confirm_official_rego: {
        Args: { p_confirmed?: boolean; p_request: string }
        Returns: undefined
      }
      confirm_rollover: {
        Args: {
          p_academy: string
          p_from: string
          p_plan: Json
          p_tell?: boolean
          p_to: string
        }
        Returns: Json
      }
      confirm_wwcc_check: {
        Args: { p_checked?: boolean; p_request: string }
        Returns: undefined
      }
      convert_poll_to_event: {
        Args: {
          p_poll: string
          p_starts_at: string
          p_title: string
          p_type?: Database["public"]["Enums"]["event_type"]
          p_venue?: string
        }
        Returns: string
      }
      copy_playbook_item: {
        Args: { p_item?: string; p_starter?: string; p_team: string }
        Returns: Json
      }
      count_sponsor_views: { Args: { p_slug: string }; Returns: number }
      create_academy: {
        Args: {
          p_colour?: string
          p_name: string
          p_timezone?: string
          p_type?: Database["public"]["Enums"]["org_type"]
        }
        Returns: string
      }
      create_channel: {
        Args: {
          p_academy: string
          p_members?: string[]
          p_mode?: Database["public"]["Enums"]["posting_mode"]
          p_name: string
          p_team?: string
        }
        Returns: string
      }
      create_event_series: {
        Args: {
          p_academy: string
          p_address?: string
          p_arrive?: number
          p_days: number[]
          p_duration?: number
          p_from: string
          p_kit_colour?: string
          p_notes?: string
          p_team?: string
          p_time: string
          p_title: string
          p_type?: Database["public"]["Enums"]["event_type"]
          p_until: string
          p_venue?: string
        }
        Returns: Json
      }
      create_finals: {
        Args: {
          p_competition: string
          p_division: string
          p_fields?: string[]
          p_final_at?: string
          p_game_mins?: number
          p_gap_mins?: number
          p_start_at: string
          p_top?: number
          p_venue_label?: string
        }
        Returns: number
      }
      create_ground_day: {
        Args: {
          p_academy: string
          p_date: string
          p_jobs?: Json
          p_venue: string
        }
        Returns: string
      }
      create_imported_events: {
        Args: {
          p_academy: string
          p_cancel_missing?: boolean
          p_events: Json
          p_team: string
        }
        Returns: {
          cancelled: number
          created: number
          skipped: number
          updated: number
        }[]
      }
      create_scanned_events: {
        Args: { p_events: Json; p_scan: string }
        Returns: string[]
      }
      create_training_series: {
        Args: {
          p_academy: string
          p_arrive?: number
          p_days: number[]
          p_duration?: number
          p_from: string
          p_pitch?: string
          p_team?: string
          p_time: string
          p_title: string
          p_until: string
          p_venue?: string
        }
        Returns: Json
      }
      create_trial_sessions: {
        Args: {
          p_days: number[]
          p_duration?: number
          p_from: string
          p_program: string
          p_time: string
          p_until: string
          p_venue?: string
        }
        Returns: Json
      }
      cross_group_standings: {
        Args: { p_competition: string; p_division: string; p_position: number }
        Returns: {
          entry_id: string
          goal_difference: number
          goals_for: number
          group_label: string
          points: number
          team_name: string
        }[]
      }
      decide_concussion_clearance: {
        Args: { p_accept: boolean; p_concussion: string; p_note?: string }
        Returns: undefined
      }
      decide_entry_claim: {
        Args: { p_approve: boolean; p_claim: string }
        Returns: Json
      }
      decide_entry_request: {
        Args: {
          p_accept: boolean
          p_division?: string
          p_note?: string
          p_request: string
        }
        Returns: Json
      }
      decide_fixture_change: {
        Args: { p_approve: boolean; p_note?: string; p_request: string }
        Returns: undefined
      }
      decide_match_correction: {
        Args: { p_apply: boolean; p_correction: string; p_note?: string }
        Returns: undefined
      }
      decide_player_login: {
        Args: { p_approve: boolean; p_player: string }
        Returns: Json
      }
      decide_role_request: {
        Args: { p_approve: boolean; p_note?: string; p_request: string }
        Returns: Json
      }
      decline_offer: {
        Args: { p_offer: string; p_reason?: string }
        Returns: undefined
      }
      decline_official_duty: {
        Args: { p_event: string; p_role: string }
        Returns: Json
      }
      defer_password: { Args: Record<PropertyKey, never>; Returns: boolean }
      delete_family_game: { Args: { p_game: string }; Returns: boolean }
      delete_fitness_session: { Args: { p_session: string }; Returns: Json }
      delete_lineup_plan: { Args: { p_plan: string }; Returns: Json }
      delete_playbook_item: {
        Args: { p_item: string; p_team: string }
        Returns: Json
      }
      deposit_cents_for: {
        Args: { p_net: number; p_request: string }
        Returns: number
      }
      desk_club: { Args: { p_academy: string }; Returns: Json }
      desk_events: { Args: { p_academy: string }; Returns: Json }
      desk_kpis: { Args: { p_academy: string }; Returns: Json }
      desk_league: { Args: { p_academy: string }; Returns: Json }
      development_plans: { Args: { p_player: string }; Returns: Json }
      discard_development_plan: { Args: { p_plan: string }; Returns: Json }
      discipline_report: { Args: { p_competition: string }; Returns: Json }
      division_table: { Args: { p_team: string }; Returns: Json }
      draw_quality: {
        Args: { p_competition: string; p_division: string }
        Returns: Json
      }
      email_code_allowed: {
        Args: { p_email: string; p_ip_hash: string; p_purpose: string }
        Returns: Json
      }
      email_templates: { Args: { p_academy: string }; Returns: Json }
      enable_club_mode: { Args: { p_academy: string }; Returns: boolean }
      end_event_series: {
        Args: {
          p_delete?: boolean
          p_from?: string
          p_reason?: string
          p_series: string
        }
        Returns: Json
      }
      end_match: {
        Args: { p_fixture: string; p_note?: string }
        Returns: string
      }
      end_player_login: { Args: { p_player: string }; Returns: Json }
      end_season: { Args: { p_competition: string }; Returns: Json }
      enqueue_event_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ensure_system_channel: {
        Args: {
          p_academy: string
          p_age_group?: string
          p_name?: string
          p_type: Database["public"]["Enums"]["channel_type"]
        }
        Returns: string
      }
      enter_sheet_score: {
        Args: {
          p_entry: string
          p_fixture: string
          p_ours: number
          p_theirs: number
        }
        Returns: Json
      }
      entry_claims_waiting: { Args: { p_competition: string }; Returns: Json }
      entry_nominations: { Args: { p_competition: string }; Returns: Json }
      entry_requests: { Args: { p_competition: string }; Returns: Json }
      erase_me: { Args: Record<PropertyKey, never>; Returns: Json }
      event_checklist: { Args: { p_event: string }; Returns: Json }
      event_duties: { Args: { p_event: string }; Returns: Json }
      event_helpers: { Args: { p_event: string }; Returns: Json }
      event_kit: { Args: { p_event: string }; Returns: Json }
      event_lineup: { Args: { p_event: string }; Returns: Json }
      event_live: { Args: { p_event: string }; Returns: Json }
      event_officials: { Args: { p_event: string }; Returns: Json }
      event_playbook: { Args: { p_event: string }; Returns: Json }
      event_pulse_view: { Args: { p_event: string }; Returns: Json }
      event_register: {
        Args: { p_event: string }
        Returns: {
          note: string
          player_id: string
          player_name: string
          rsvp: string
          squad_number: number
          status: Database["public"]["Enums"]["attendance_status"]
        }[]
      }
      event_result: {
        Args: { p_event: string }
        Returns: {
          entered_at: string
          entered_by: string
          note: string
          ours: number
          outcome: string
          source: string
          theirs: number
          was_home: boolean
        }[]
      }
      event_rpe: { Args: { p_event: string }; Returns: Json }
      event_rsvp_summary: {
        Args: { p_event: string }
        Returns: {
          going: number
          maybe: number
          no_reply: number
          out_count: number
        }[]
      }
      event_stats: { Args: { p_event: string }; Returns: Json }
      exempt_player_age: {
        Args: { p_entry: string; p_exempt: boolean; p_player: string }
        Returns: undefined
      }
      expire_stale_join_requests: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_registrations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      extras_on: { Args: { p_academy: string }; Returns: string[] }
      family_game: { Args: { p_game: string }; Returns: Json }
      family_game_event: {
        Args: {
          p_assist_mine?: boolean
          p_at: string
          p_client_id: string
          p_detail?: Json
          p_game: string
          p_kind: string
          p_mine?: boolean
          p_minute?: number
          p_period?: number
        }
        Returns: boolean
      }
      family_game_undo: {
        Args: { p_client_id: string; p_game: string }
        Returns: boolean
      }
      family_games_of: { Args: { p_id: string; p_kind: string }; Returns: Json }
      fan_out_club_messages: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      features_off: { Args: { p_academy: string }; Returns: string[] }
      field_impact: {
        Args: {
          p_competition: string
          p_date: string
          p_field?: string
          p_venue?: string
        }
        Returns: Json
      }
      file_conduct_report: {
        Args: {
          p_academy: string
          p_category: Database["public"]["Enums"]["conduct_category"]
          p_description: string
          p_involves_child?: boolean
          p_occurred_on?: string
          p_subject_name?: string
          p_subject_profile?: string
        }
        Returns: string
      }
      file_incident_report: {
        Args: {
          p_academy: string
          p_ambulance?: boolean
          p_event?: string
          p_first_aid?: string
          p_occurred_at?: string
          p_parent_told?: boolean
          p_player?: string
          p_what: string
          p_who?: string
        }
        Returns: string
      }
      finance_export: {
        Args: { p_academy: string }
        Returns: {
          balance_cents: number
          deposit_cents: number
          deposit_paid_cents: number
          due_on: string
          fee_cents: number
          guardian_name: string
          guardian_phone: string
          instalments: number
          net_cents: number
          outstanding_cents: number
          paid_at: string
          paid_cents: number
          player_id: string
          player_name: string
          request_id: string
          scope_kind: string
          scope_name: string
          status: string
          stripe_payment_intents: string
          title: string
        }[]
      }
      finish_entry_claim: {
        Args: { p_academy?: string; p_entry: string }
        Returns: Json
      }
      fitness_team: { Args: { p_team: string }; Returns: Json }
      fixture_change_requests: {
        Args: { p_competition: string }
        Returns: Json
      }
      fixture_checkin_key: { Args: { p_fixture: string }; Returns: string }
      fixture_pitch: { Args: { p_fixture: string }; Returns: Json }
      fixture_sides: { Args: { p_fixture: string }; Returns: Json }
      fixtures_screen: {
        Args: { p_academy?: string; p_days?: number }
        Returns: Json
      }
      follow_team_push: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_entry: string
          p_p256dh: string
          p_slug: string
        }
        Returns: Json
      }
      follower_pushes_done: {
        Args: { p_failed: string[]; p_gone: string[]; p_sent: string[] }
        Returns: Json
      }
      forfeit_fixture: {
        Args: { p_fixture: string; p_forfeiting_entry: string; p_note?: string }
        Returns: undefined
      }
      forfeit_requests_view: {
        Args: { p_competition: string }
        Returns: {
          away: string
          club_decided_at: string
          club_note: string
          created_at: string
          division: string
          entry_id: string
          entry_name: string
          fixture_id: string
          home: string
          id: string
          league_decided_at: string
          league_note: string
          reason: string
          requested_by_name: string
          round: string
          starts_at: string
          status: string
        }[]
      }
      game_screen: { Args: { p_event: string }; Returns: Json }
      generate_fixtures: {
        Args: {
          p_competition: string
          p_division: string
          p_fields?: string[]
          p_game_mins?: number
          p_gap_mins?: number
          p_legs?: number
          p_replace?: boolean
          p_round_every_days?: number
          p_skip_dates?: string[]
          p_start_at: string
          p_venue_label?: string
        }
        Returns: number
      }
      generate_fixtures_managed: {
        Args: {
          p_competition: string
          p_division: string
          p_fields?: string[]
          p_game_mins?: number
          p_gap_mins?: number
          p_legs?: number
          p_replace?: boolean
          p_round_every_days?: number
          p_skip_dates?: string[]
          p_start_at: string
          p_venue_label?: string
        }
        Returns: number
      }
      generate_fixtures_on_pitches: {
        Args: {
          p_competition: string
          p_division: string
          p_first_date: string
          p_game_mins?: number
          p_gap_mins?: number
          p_legs?: number
          p_replace?: boolean
          p_round_every_days?: number
          p_skip_dates?: string[]
          p_venue: string
        }
        Returns: Json
      }
      get_reaction_voters: {
        Args: { p_emoji: string; p_message: string }
        Returns: {
          avatar_url: string
          full_name: string
          profile_id: string
        }[]
      }
      give_player_login: {
        Args: { p_email?: string; p_phone?: string; p_player: string }
        Returns: Json
      }
      give_respect_marks: {
        Args: {
          p_about_entry: string
          p_coaches: number
          p_fixture: string
          p_note?: string
          p_players: number
          p_spectators: number
        }
        Returns: string
      }
      grant_club_role: {
        Args: {
          p_academy: string
          p_age_group?: string
          p_profile: string
          p_role: Database["public"]["Enums"]["club_role"]
          p_scope_kind?: string
          p_stream?: string
          p_team?: string
        }
        Returns: string
      }
      grant_league_role: {
        Args: {
          p_competition: string
          p_profile: string
          p_role: Database["public"]["Enums"]["league_role"]
        }
        Returns: undefined
      }
      ground_slots: { Args: { p_venue: string }; Returns: Json }
      group_channel_info: { Args: { p_channel: string }; Returns: Json }
      group_overview: { Args: { p_academy: string }; Returns: Json }
      handle_contact_message: {
        Args: { p_done?: boolean; p_message: string }
        Returns: undefined
      }
      head_to_head: { Args: { p_fixture: string }; Returns: Json }
      help_with: { Args: { p_job: string }; Returns: Json }
      hide_highlight: {
        Args: { p_hide: boolean; p_highlight: string; p_reason?: string }
        Returns: boolean
      }
      highlight: { Args: { p_highlight: string }; Returns: Json }
      highlight_sources: { Args: { p_player: string }; Returns: Json }
      highlights_to_review: { Args: { p_academy: string }; Returns: Json }
      home_competitions: { Args: { p_academy?: string }; Returns: Json }
      home_jobs: {
        Args: { p_academy?: string; p_persona?: string }
        Returns: Json
      }
      home_layout: { Args: { p_academy?: string }; Returns: Json }
      home_screen: { Args: { p_academy?: string }; Returns: Json }
      i_am_billing_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      i_may_pay: { Args: Record<PropertyKey, never>; Returns: boolean }
      i_may_run_billing: { Args: { p_academy: string }; Returns: boolean }
      i_may_run_club: {
        Args: { p_academy: string; p_area: string }
        Returns: boolean
      }
      import_guardians: {
        Args: { p_academy: string; p_batch?: string; p_rows: Json }
        Returns: Json
      }
      import_league_draw: {
        Args: { p_competition: string; p_rows: Json }
        Returns: Json
      }
      import_official_status: {
        Args: { p_academy: string; p_rows: Json }
        Returns: Json
      }
      import_players: {
        Args: {
          p_academy: string
          p_batch?: string
          p_rows: Json
          p_season?: string
          p_team: string
        }
        Returns: Json
      }
      import_screen: { Args: { p_academy?: string }; Returns: Json }
      incident_register: { Args: { p_academy?: string }; Returns: Json }
      invite_player_login: {
        Args: { p_email: string; p_player: string }
        Returns: Json
      }
      is_academy_coach: { Args: { p_academy: string }; Returns: boolean }
      is_team_coach: { Args: { p_team: string }; Returns: boolean }
      join_captain_team: {
        Args: {
          p_code: string
          p_dob: string
          p_full_name: string
          p_profile: string
        }
        Returns: Json
      }
      keep_join_conduct: {
        Args: { p_players: string[]; p_request: string }
        Returns: number
      }
      kit_catalogue: { Args: { p_academy: string }; Returns: Json }
      kit_cents_for_registration: {
        Args: { p_registration: string }
        Returns: number
      }
      kit_for: { Args: { p_player?: string; p_program: string }; Returns: Json }
      kit_list: { Args: { p_academy?: string; p_team?: string }; Returns: Json }
      kit_mark_sent: {
        Args: { p_academy: string; p_note?: string; p_only_paid?: boolean }
        Returns: Json
      }
      kit_orders: { Args: { p_academy: string }; Returns: Json }
      kit_supplier_rows: {
        Args: { p_academy: string; p_order?: string }
        Returns: Json
      }
      league_decide_forfeit: {
        Args: { p_approve: boolean; p_note?: string; p_request: string }
        Returns: undefined
      }
      league_games: {
        Args: { p_academy: string; p_days?: number }
        Returns: Json
      }
      league_officials: { Args: { p_competition: string }; Returns: Json }
      levy_statement: { Args: { p_competition: string }; Returns: Json }
      lift_ban: { Args: { p_ban: string; p_note?: string }; Returns: boolean }
      lift_club_suspension: {
        Args: { p_note?: string; p_suspension: string }
        Returns: Json
      }
      lineup_planner: { Args: { p_event: string }; Returns: Json }
      live_tick: {
        Args: {
          p_assist?: string
          p_at?: string
          p_client_id?: string
          p_event: string
          p_kind: string
          p_minute?: number
          p_note?: string
          p_player?: string
        }
        Returns: Json
      }
      lock_entry_squad: {
        Args: { p_entry: string; p_locked: boolean }
        Returns: undefined
      }
      log_family_game: {
        Args: { p: Json; p_id: string; p_kind: string }
        Returns: string
      }
      log_rpe: {
        Args: { p_event: string; p_player: string; p_rpe: number }
        Returns: Json
      }
      log_squad_rpe: {
        Args: { p_entries: Json; p_event: string }
        Returns: Json
      }
      log_training_effort: {
        Args: { p_event: string; p_rpe: number }
        Returns: Json
      }
      make_highlight: {
        Args: { p_data: Json; p_player: string }
        Returns: string
      }
      make_offer: {
        Args: {
          p_days?: number
          p_registration: string
          p_squad_program: string
        }
        Returns: string
      }
      mark_active_kids_redeemed: {
        Args: { p_redeemed: boolean; p_voucher: string }
        Returns: undefined
      }
      mark_channel_read: { Args: { p_channel: string }; Returns: undefined }
      mark_club_message_seen: {
        Args: { p_message: string }
        Returns: undefined
      }
      mark_entry_fee: {
        Args: {
          p_fee: string
          p_method?: string
          p_note?: string
          p_status: Database["public"]["Enums"]["entry_fee_status"]
        }
        Returns: undefined
      }
      mark_entry_fees_free: {
        Args: { p_competition: string }
        Returns: undefined
      }
      mark_password_set: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_referee_run_paid: {
        Args: { p_method?: string; p_run: string }
        Returns: undefined
      }
      mark_scan_purged: { Args: { p_scan: string }; Returns: undefined }
      mark_staff_pay: {
        Args: { p_delete?: boolean; p_id: string; p_paid_on?: string }
        Returns: undefined
      }
      mark_video: {
        Args: {
          p_at_ms: number
          p_kind?: string
          p_label: string
          p_video: string
        }
        Returns: Json
      }
      match_board: { Args: { p_event: string }; Returns: Json }
      match_corrections_view: {
        Args: { p_competition: string }
        Returns: {
          away: string
          created_at: string
          decided_at: string
          decision_note: string
          detail: string
          division: string
          entry_name: string
          fixture_id: string
          home: string
          id: string
          kind: string
          proposed_away: number
          proposed_home: number
          requested_by_name: string
          round: string
          status: string
        }[]
      }
      match_day_ops: { Args: { p_competition: string }; Returns: Json }
      match_photos: { Args: { p_event: string }; Returns: Json }
      match_sheet_view: { Args: { p_fixture: string }; Returns: Json }
      matchday_videos: { Args: { p_event: string }; Returns: Json }
      may_add_coach_pro: { Args: { p_team: string }; Returns: boolean }
      member_contact: {
        Args: { p_academy: string; p_profile: string }
        Returns: {
          can_dm: boolean
          full_name: string
          is_me: boolean
          phone: string
          profile_id: string
          role: Database["public"]["Enums"]["academy_role"]
          teams: string[]
        }[]
      }
      member_directory: {
        Args: { p_academy: string }
        Returns: {
          avatar_url: string
          full_name: string
          phone: string
          profile_id: string
          role: Database["public"]["Enums"]["academy_role"]
          teams: string[]
        }[]
      }
      member_emails: {
        Args: { p_academy: string }
        Returns: {
          email: string
          profile_id: string
          verified: boolean
        }[]
      }
      member_record_gaps: { Args: { p_academy: string }; Returns: Json }
      mirror_fixture: { Args: { p_fixture: string }; Returns: undefined }
      month_dots: {
        Args: { p_academy?: string; p_month?: string }
        Returns: {
          events: number
          has_match: boolean
          on_date: string
        }[]
      }
      move_pitch: {
        Args: { p_pitch: string; p_x: number; p_y: number }
        Returns: undefined
      }
      move_players: {
        Args: { p_academy: string; p_moves: Json }
        Returns: Json
      }
      my_account: { Args: Record<PropertyKey, never>; Returns: Json }
      my_appointments: { Args: Record<PropertyKey, never>; Returns: Json }
      my_blocks: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          full_name: string
          profile_id: string
        }[]
      }
      my_calendar_token: { Args: { p_rotate?: boolean }; Returns: string }
      my_channels: {
        Args: { p_academy: string }
        Returns: {
          channel_id: string
          last_message_at: string
          last_message_body: string
          last_sender_name: string
          muted: boolean
          my_role: Database["public"]["Enums"]["channel_member_role"]
          name: string
          posting_mode: Database["public"]["Enums"]["posting_mode"]
          status: Database["public"]["Enums"]["channel_status"]
          team_id: string
          type: Database["public"]["Enums"]["channel_type"]
          unread_count: number
        }[]
      }
      my_club_access: { Args: { p_academy: string }; Returns: Json }
      my_club_events: { Args: { p_academy?: string }; Returns: Json }
      my_club_messages: { Args: { p_academy: string }; Returns: Json }
      my_competition_access: { Args: { p_competition: string }; Returns: Json }
      my_conduct: { Args: Record<PropertyKey, never>; Returns: Json }
      my_digest_minutes: { Args: Record<PropertyKey, never>; Returns: number }
      my_email: { Args: Record<PropertyKey, never>; Returns: Json }
      my_entries: { Args: { p_competition: string }; Returns: Json }
      my_entry_claim: {
        Args: { p_entry: string; p_slug: string }
        Returns: Json
      }
      my_entry_fees: { Args: { p_competition: string }; Returns: Json }
      my_family: { Args: Record<PropertyKey, never>; Returns: Json }
      my_highlights: { Args: { p_academy: string }; Returns: Json }
      my_join_requests: { Args: Record<PropertyKey, never>; Returns: Json }
      my_kit_lines: { Args: { p_academy: string }; Returns: Json }
      my_leaderboards: { Args: { p_academy: string }; Returns: Json }
      my_levy_statement: { Args: { p_competition: string }; Returns: Json }
      my_lineup_notes: { Args: { p_event: string }; Returns: Json }
      my_matchdays: {
        Args: { p_academy: string; p_limit?: number }
        Returns: Json
      }
      my_offers: { Args: Record<PropertyKey, never>; Returns: Json }
      my_official_duties: { Args: { p_academy: string }; Returns: Json }
      my_organisations: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          logo_url: string
          name: string
          primary_colour: string
          role: Database["public"]["Enums"]["academy_role"]
          slug: string
          type: Database["public"]["Enums"]["org_type"]
        }[]
      }
      my_organisations_with_competitions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_payment_requests: {
        Args: { p_academy: string }
        Returns: {
          amount_cents: number
          balance_cents: number
          can_pay: boolean
          card_fee_cents: number
          closes_at: string
          currency: string
          deposit_cents: number
          deposit_non_refundable: boolean
          deposit_status: string
          description: string
          due_on: string
          paid_at: string
          payment_id: string
          player_id: string
          player_name: string
          promised_by: string
          request_id: string
          status: string
          team_name: string
          title: string
          total_cents: number
          voucher_cents: number
          voucher_label: string
        }[]
      }
      my_player_state: { Args: Record<PropertyKey, never>; Returns: Json }
      my_poll_votes: {
        Args: { p_poll: string }
        Returns: {
          note: string
          option_ids: string[]
          player_id: string
          player_name: string
        }[]
      }
      my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          full_name: string
          id: string
          phone: string
        }[]
      }
      my_registrations: { Args: Record<PropertyKey, never>; Returns: Json }
      my_respect_marks: { Args: { p_fixture: string }; Returns: Json }
      my_role_requests: { Args: { p_academy: string }; Returns: Json }
      my_rpe_prompts: { Args: Record<PropertyKey, never>; Returns: Json }
      my_rsvps_for_event: {
        Args: { p_event: string }
        Returns: {
          by_name: string
          note: string
          player_id: string
          player_name: string
          status: Database["public"]["Enums"]["rsvp_status"]
        }[]
      }
      my_scheduled_messages: { Args: { p_channel: string }; Returns: Json }
      my_seasons: { Args: { p_academy?: string }; Returns: Json }
      my_sign_in: { Args: Record<PropertyKey, never>; Returns: Json }
      my_training: {
        Args: { p_academy?: string; p_days?: number }
        Returns: Json
      }
      my_upcoming_events: {
        Args: { p_academy: string; p_days?: number }
        Returns: {
          address: string
          arrive_at: string
          cancelled_at: string
          competition: string
          confirmed_at: string
          ends_at: string
          going: number
          id: string
          kit_colour: string
          my_children: number
          my_replies: number
          no_reply: number
          opponent: string
          private_to: string
          round: string
          source: string
          starts_at: string
          team_id: string
          team_name: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          venue: string
        }[]
      }
      names_to_check: { Args: { p_academy: string }; Returns: Json }
      nav_badges: { Args: { p_academy?: string }; Returns: Json }
      needs_you: { Args: { p_academy?: string }; Returns: Json }
      new_season_from: {
        Args: {
          p_competition: string
          p_ends_on?: string
          p_name: string
          p_season: string
          p_slug?: string
          p_starts_on: string
        }
        Returns: Json
      }
      next_squad_number: {
        Args: { p_academy: string; p_preferred?: number; p_season: string }
        Returns: number
      }
      nominate_entry: {
        Args: { p_division: string; p_entry: string; p_note?: string }
        Returns: undefined
      }
      normalise_phone: { Args: { p_phone: string }; Returns: string }
      note_appeal: {
        Args: { p_note: string; p_suspension: string }
        Returns: undefined
      }
      note_draw_checked: { Args: { p_competition: string }; Returns: undefined }
      notice_clubs_seen: {
        Args: { p_channel: string; p_message_ids: string[] }
        Returns: Json
      }
      notice_email_recipients: {
        Args: { p_message: string }
        Returns: {
          competition: string
          email: string
          league: string
          profile_id: string
          reply_to: string
          standing: string
        }[]
      }
      notices_reach: {
        Args: { p_channel: string; p_message_ids: string[] }
        Returns: {
          message_id: string
          seen: number
          total: number
        }[]
      }
      nudge_club_event: { Args: { p_event: string }; Returns: number }
      nudge_non_responders: { Args: { p_event: string }; Returns: Json }
      nudge_notice_clubs: { Args: { p_message: string }; Returns: Json }
      nudge_unregistered: {
        Args: { p_academy: string; p_season: string }
        Returns: number
      }
      offer_returning_places: {
        Args: {
          p_academy: string
          p_players?: string[]
          p_season: string
          p_until: string
        }
        Returns: Json
      }
      open_competition_direct: {
        Args: { p_competition: string; p_other: string }
        Returns: string
      }
      open_direct_channel: {
        Args: { p_academy: string; p_other: string }
        Returns: string
      }
      open_games_for_me: { Args: Record<PropertyKey, never>; Returns: Json }
      open_offer_link: {
        Args: { p_offer: string; p_token: string }
        Returns: Json
      }
      open_potm_vote: {
        Args: { p_event: string; p_open?: boolean }
        Returns: Json
      }
      open_squad_vote: { Args: { p_event: string }; Returns: Json }
      open_support_request: {
        Args: { p_academy?: string; p_body: string; p_subject: string }
        Returns: string
      }
      open_team_room: {
        Args: { p_audience: string; p_team: string }
        Returns: Json
      }
      outstanding_consents: {
        Args: { p_player: string }
        Returns: {
          body: string
          document_id: string
          kind: Database["public"]["Enums"]["consent_kind"]
          required: boolean
          title: string
          version: number
        }[]
      }
      outstanding_fees: {
        Args: { p_academy: string }
        Returns: {
          days_overdue: number
          guardian_name: string
          guardian_phone: string
          net_cents: number
          next_due: string
          outstanding_cents: number
          paid_cents: number
          player_id: string
          player_name: string
          promised_by: string
          request_id: string
          title: string
        }[]
      }
      overturn_suspension: {
        Args: { p_note: string; p_suspension: string }
        Returns: undefined
      }
      payment_receipt: { Args: { p_payment: string }; Returns: Json }
      payment_register: {
        Args: { p_request: string }
        Returns: {
          amount_cents: number
          balance_cents: number
          by_hand: boolean
          deposit_cents: number
          guardian: string
          guardian_phone: string
          paid_at: string
          player_id: string
          player_name: string
          promised_by: string
          status: string
        }[]
      }
      peek_competition_invite: {
        Args: { p_token: string }
        Returns: {
          club_name: string
          competition_name: string
          division: string
          organiser_name: string
          starts_on: string
          status: string
        }[]
      }
      pending_messages: {
        Args: { p_channel: string }
        Returns: {
          attachments: Json
          body: string
          created_at: string
          id: string
          sender_id: string
          sender_name: string
        }[]
      }
      photo_consent_check: { Args: { p_channel: string }; Returns: Json }
      pitch_size_rules_for: { Args: { p_academy: string }; Returns: Json }
      place_trial_player: {
        Args: { p_player: string; p_program: string; p_team: string }
        Returns: undefined
      }
      platform_billing: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          academy_id: string
          channels: number
          created_at: string
          last_activity: string
          members: number
          messages: number
          name: string
          plan: string
          players: number
          slug: string
          teams: number
          type: Database["public"]["Enums"]["org_type"]
        }[]
      }
      platform_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_7d: number
          competitions: number
          messages: number
          organisations: number
          people: number
          players: number
          teams: number
        }[]
      }
      playbook: { Args: { p_team: string }; Returns: Json }
      player_answer: {
        Args: { p_event: string; p_going: boolean; p_note?: string }
        Returns: Json
      }
      player_attendance: { Args: { p_player: string }; Returns: Json }
      player_card: { Args: { p_player: string }; Returns: Json }
      player_career: { Args: { p_player: string }; Returns: Json }
      player_development: { Args: { p_player: string }; Returns: Json }
      player_fitness: { Args: { p_player: string }; Returns: Json }
      player_home: { Args: { p_academy?: string }; Returns: Json }
      player_load: { Args: { p_player: string }; Returns: Json }
      player_potm: { Args: { p_player: string }; Returns: Json }
      player_profile: { Args: { p_player: string }; Returns: Json }
      player_reel: { Args: { p_player: string }; Returns: Json }
      player_season_stats: { Args: { p_player: string }; Returns: Json }
      player_standdown: { Args: { p_player: string }; Returns: Json }
      players_chat_state: { Args: { p_channel: string }; Returns: Json }
      playfootball_import_status: { Args: { p_academy: string }; Returns: Json }
      poll_counts: {
        Args: { p_poll: string }
        Returns: {
          option_id: string
          votes: number
        }[]
      }
      poll_non_responders: {
        Args: { p_poll: string }
        Returns: {
          full_name: string
          player_id: string
          player_name: string
          profile_id: string
        }[]
      }
      poll_results: {
        Args: { p_poll: string }
        Returns: {
          label: string
          option_id: string
          voted_by_me: boolean
          votes: number
        }[]
      }
      postpone_fixture: {
        Args: {
          p_cancel?: boolean
          p_fixture: string
          p_note?: string
          p_reason: string
        }
        Returns: undefined
      }
      potm_vote: { Args: { p_event: string }; Returns: Json }
      preview_club_alert: {
        Args: { p_academy: string; p_scope: Json }
        Returns: Json
      }
      preview_club_message: {
        Args: { p_academy: string; p_audience: Json }
        Returns: Json
      }
      preview_imported_events: {
        Args: { p_academy: string; p_events: Json; p_team: string }
        Returns: Json
      }
      preview_player_moves: {
        Args: { p_academy: string; p_moves: Json }
        Returns: Json
      }
      preview_season_plan: {
        Args: { p_academy: string; p_from: string; p_to: string }
        Returns: Json
      }
      preview_season_rollover: {
        Args: { p_academy: string; p_from: string; p_to: string }
        Returns: Json
      }
      promise_to_pay: {
        Args: { p_by?: string; p_player?: string; p_request: string }
        Returns: Json
      }
      propose_fixture_change: {
        Args: {
          p_field?: string
          p_fixture: string
          p_reason: string
          p_starts_at?: string
          p_venue?: string
        }
        Returns: string
      }
      propose_referee_allocation: {
        Args: { p_competition: string; p_date: string; p_division?: string }
        Returns: Json
      }
      public_academy: { Args: { p_slug: string }; Returns: Json }
      public_brand: { Args: { p_kind?: string; p_slug: string }; Returns: Json }
      public_captain_team: {
        Args: { p_code: string; p_slug: string }
        Returns: Json
      }
      public_club_by_domain: { Args: { p_host: string }; Returns: string }
      public_club_event: { Args: { p_event: string }; Returns: Json }
      public_club_events: { Args: { p_slug: string }; Returns: Json }
      public_club_fixtures: { Args: { p_slug: string }; Returns: Json }
      public_club_ladders: { Args: { p_slug: string }; Returns: Json }
      public_club_live_today: { Args: { p_slug: string }; Returns: Json }
      public_club_news: {
        Args: { p_id?: string; p_slug: string }
        Returns: Json
      }
      public_club_site: { Args: { p_slug: string }; Returns: Json }
      public_competition_clubs: { Args: { p_slug: string }; Returns: Json }
      public_competition_entry: { Args: { p_slug: string }; Returns: Json }
      public_competition_seasons: { Args: { p_slug: string }; Returns: Json }
      public_find_clubs: { Args: { p_query?: string }; Returns: Json }
      public_fixture: {
        Args: { p_fixture: string; p_slug: string }
        Returns: Json
      }
      public_head_to_head: {
        Args: { p_fixture: string; p_slug: string }
        Returns: Json
      }
      public_ladder_breakdown: {
        Args: { p_entry: string; p_slug: string }
        Returns: Json
      }
      public_live_today: { Args: { p_slug: string }; Returns: Json }
      public_match_centre: { Args: { p_slug: string }; Returns: Json }
      public_programs: { Args: { p_slug: string }; Returns: Json }
      public_sponsors: { Args: { p_slug: string }; Returns: Json }
      public_status: { Args: Record<PropertyKey, never>; Returns: Json }
      public_switches: { Args: { p_slug: string }; Returns: Json }
      public_team_link: { Args: { p_slug: string }; Returns: Json }
      public_teams_to_follow: { Args: { p_query: string }; Returns: Json }
      publish_club_news: {
        Args: { p_delete?: boolean; p_id: string; p_on: boolean }
        Returns: undefined
      }
      publish_conduct: {
        Args: {
          p_academy: string
          p_audience: string
          p_body: string
          p_title: string
        }
        Returns: Json
      }
      publish_lineup: {
        Args: { p_event: string; p_published?: boolean; p_tell_out?: boolean }
        Returns: undefined
      }
      publish_lineup_plan: {
        Args: { p_options?: Json; p_plan: string }
        Returns: Json
      }
      publish_scheduled_messages: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      publish_teams: {
        Args: { p_academy: string; p_program?: string; p_teams?: string[] }
        Returns: Json
      }
      publish_teams_preview: {
        Args: { p_academy: string; p_program?: string }
        Returns: Json
      }
      pulse_in: {
        Args: { p_event: string; p_mood: number; p_note?: string }
        Returns: Json
      }
      purge_expired_message_archive: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_accreditation_warnings: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_billing_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_clearance_warnings: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_duty_reminders: { Args: { p_now?: string }; Returns: number }
      queue_entry_fee_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_fee_reminders: { Args: Record<PropertyKey, never>; Returns: number }
      queue_match_day_pushes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_official_rego_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_playfootball_import_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_standdown_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      queue_team_sheet_reminders: { Args: { p_now?: string }; Returns: number }
      quote_payment: {
        Args: { p_player?: string; p_request: string }
        Returns: Json
      }
      rate_trial_player: {
        Args: {
          p_note?: string
          p_player: string
          p_program: string
          p_rating: number
        }
        Returns: string
      }
      reaction_counts: {
        Args: { p_message_ids: string[] }
        Returns: {
          emoji: string
          message_id: string
          reacted_by_me: boolean
          reaction_count: number
        }[]
      }
      read_receipts: {
        Args: { p_channel: string; p_message_ids: string[] }
        Returns: {
          member_count: number
          message_id: string
          read_count: number
        }[]
      }
      recent_wake_calls: {
        Args: { p_minutes?: number }
        Returns: {
          created: string
          id: number
          ms: number
          status_code: number
        }[]
      }
      record_accreditation: {
        Args: {
          p_academy: string
          p_expires_on: string
          p_note?: string
          p_number?: string
          p_profile: string
          p_title: string
        }
        Returns: string
      }
      record_clearance: {
        Args: {
          p_academy: string
          p_expires_on: string
          p_kind?: Database["public"]["Enums"]["clearance_kind"]
          p_note?: string
          p_number: string
          p_outcome: Database["public"]["Enums"]["clearance_outcome"]
          p_profile: string
        }
        Returns: string
      }
      record_club_domain_check: {
        Args: { p_domain: string; p_result: string; p_verified: boolean }
        Returns: undefined
      }
      record_concussion: {
        Args: { p_note?: string; p_occurred_on: string; p_player: string }
        Returns: string
      }
      record_levy_payment: {
        Args: {
          p_amount_cents: number
          p_club: string
          p_competition: string
          p_method?: string
          p_note?: string
          p_paid_on?: string
        }
        Returns: Json
      }
      record_match_event: {
        Args: {
          p_code?: string
          p_entry: string
          p_fixture: string
          p_kind: Database["public"]["Enums"]["match_event_kind"]
          p_minute?: number
          p_note?: string
          p_player?: string
        }
        Returns: string
      }
      record_payment_by_hand: {
        Args: { p_note?: string; p_player: string; p_request: string }
        Returns: Json
      }
      redeem_voucher: {
        Args: { p_code: string; p_player: string; p_request: string }
        Returns: Json
      }
      referee_availability: { Args: { p_fixture: string }; Returns: Json }
      referee_check_in: { Args: { p_appointment: string }; Returns: string }
      referee_check_in_by_key: {
        Args: { p_fixture: string; p_key: string }
        Returns: Json
      }
      referee_payments: { Args: { p_competition: string }; Returns: Json }
      referee_payments_export: {
        Args: { p_competition: string }
        Returns: {
          amount_cents: number
          bank_details: string
          game: string
          grade: string
          item_status: string
          paid_at: string
          paid_method: string
          played_on: string
          referee: string
          role: string
          run_period: string
          run_status: string
        }[]
      }
      referee_pool: { Args: { p_competition: string }; Returns: Json }
      referee_verify_by_phone: {
        Args: { p_fixture: string; p_phone: string; p_word: string }
        Returns: Json
      }
      refund_by_hand: { Args: { p_refund: string }; Returns: undefined }
      refund_club_event_booking: {
        Args: { p_booking: string }
        Returns: boolean
      }
      refunds_to_issue: { Args: { p_academy: string }; Returns: Json }
      registration_queue: {
        Args: { p_academy?: string; p_status?: string }
        Returns: {
          answers: Json
          child_dob: string
          child_gender: string
          child_name: string
          consents: Json
          created_at: string
          decided_at: string
          decided_by: string
          decision_note: string
          existing_official_status: string
          existing_player_id: string
          family_replied_at: string
          family_reply: string
          ffa_number: string
          fifa_id: string
          guardian_email: string
          guardian_name: string
          guardian_phone: string
          info_note: string
          info_requested_at: string
          official_confirmed_at: string
          photo_path: string
          program_id: string
          program_name: string
          register_as: string
          registration_id: string
          registration_status: string
          request_id: string
          requires_official: boolean
          role_note: string
          spots_left: number
          status: string
          wwcc_checked_at: string
          wwcc_expires_on: string
          wwcc_number: string
        }[]
      }
      registrations_export: {
        Args: { p_academy: string; p_program?: string }
        Returns: {
          answers: Json
          child_dob: string
          child_gender: string
          child_name: string
          consents: Json
          created_at: string
          decided_at: string
          decision_note: string
          ffa_number: string
          fifa_id: string
          for_self: boolean
          guardian_email: string
          guardian_name: string
          guardian_phone: string
          official_confirmed_at: string
          player_id: string
          program_id: string
          program_name: string
          questions: Json
          request_id: string
          season: string
          status: string
          team_name: string
        }[]
      }
      remind_who_owes: { Args: { p_academy: string }; Returns: Json }
      remove_accreditation: {
        Args: { p_accreditation: string }
        Returns: undefined
      }
      remove_club_domain: { Args: { p_domain: string }; Returns: undefined }
      remove_family_child: { Args: { p_child: string }; Returns: boolean }
      remove_highlight: { Args: { p_highlight: string }; Returns: Json }
      remove_match_photo: { Args: { p_photo: string }; Returns: Json }
      remove_match_video: { Args: { p_video: string }; Returns: Json }
      remove_member_role: {
        Args: {
          p_academy: string
          p_profile: string
          p_role: Database["public"]["Enums"]["academy_role"]
        }
        Returns: Database["public"]["Enums"]["academy_role"][]
      }
      remove_passkey: { Args: { p_passkey: string }; Returns: boolean }
      reopen_match: {
        Args: { p_fixture: string; p_note: string }
        Returns: undefined
      }
      reopen_season: {
        Args: { p_competition: string; p_note?: string }
        Returns: undefined
      }
      reping_club_message: { Args: { p_message: string }; Returns: number }
      reping_unread: { Args: { p_message: string }; Returns: Json }
      reply_support: {
        Args: { p_body: string; p_request: string }
        Returns: string
      }
      report_highlight: {
        Args: { p_highlight: string; p_reason: string }
        Returns: string
      }
      report_message: {
        Args: {
          p_message: string
          p_note?: string
          p_reason: Database["public"]["Enums"]["report_reason"]
        }
        Returns: string
      }
      request_competition_entry: {
        Args: {
          p_captain?: boolean
          p_club_name: string
          p_contact_email: string
          p_contact_name: string
          p_contact_phone: string
          p_division: string
          p_ip_hash: string
          p_note: string
          p_pay_mode?: string
          p_slug: string
          p_squad_size?: number
          p_team_name: string
        }
        Returns: string
      }
      request_duty_swap: {
        Args: { p_duty: string; p_note?: string }
        Returns: Json
      }
      request_forfeit: {
        Args: { p_entry: string; p_fixture: string; p_reason: string }
        Returns: string
      }
      request_match_correction: {
        Args: {
          p_away?: number
          p_detail: string
          p_fixture: string
          p_home?: number
          p_kind: string
        }
        Returns: string
      }
      request_registration_info: {
        Args: { p_note: string; p_request: string }
        Returns: undefined
      }
      request_role: {
        Args: {
          p_academy: string
          p_area?: string
          p_kind: Database["public"]["Enums"]["role_request_kind"]
          p_note?: string
          p_teams?: string[]
        }
        Returns: string
      }
      require_two_step: { Args: { p_academy: string }; Returns: boolean }
      reschedule_fixture: {
        Args: {
          p_field?: string
          p_fixture: string
          p_starts_at: string
          p_venue_label?: string
        }
        Returns: undefined
      }
      reschedule_message: {
        Args: { p_at: string; p_body?: string; p_message: string }
        Returns: undefined
      }
      reset_email_template: {
        Args: { p_academy: string; p_kind: string }
        Returns: undefined
      }
      resolve_finals: {
        Args: { p_competition: string; p_division: string }
        Returns: number
      }
      resolve_source: {
        Args: { p_competition: string; p_division: string; p_source: string }
        Returns: string
      }
      respect_dashboard: { Args: { p_competition: string }; Returns: Json }
      respond_appointment: {
        Args: { p_accept: boolean; p_appointment: string; p_note?: string }
        Returns: undefined
      }
      restore_match_photo: { Args: { p_photo: string }; Returns: Json }
      retire_conduct: {
        Args: { p_academy: string; p_audience: string }
        Returns: number
      }
      review_conduct_report: {
        Args: {
          p_outcome?: string
          p_referred_to?: string
          p_report: string
          p_status: Database["public"]["Enums"]["conduct_status"]
        }
        Returns: undefined
      }
      review_development_plan: {
        Args: {
          p_body: string
          p_next_review?: string
          p_plan: string
          p_progress?: Json
        }
        Returns: Json
      }
      review_highlight: {
        Args: {
          p_add_to_plan?: boolean
          p_feedback?: string
          p_highlight: string
          p_link?: string
          p_reaction?: string
          p_share?: boolean
        }
        Returns: Json
      }
      review_incident: {
        Args: { p_outcome: string; p_report: string }
        Returns: undefined
      }
      review_report: {
        Args: {
          p_outcome: string
          p_report: string
          p_status: Database["public"]["Enums"]["report_status"]
        }
        Returns: boolean
      }
      revoke_club_role: { Args: { p_role_id: string }; Returns: undefined }
      revoke_league_role: {
        Args: {
          p_competition: string
          p_profile: string
          p_role: Database["public"]["Enums"]["league_role"]
        }
        Returns: undefined
      }
      revoke_member_tree: {
        Args: { p_academy: string; p_profile: string }
        Returns: number
      }
      role_requests_pending: { Args: { p_academy: string }; Returns: Json }
      roll_over_season: {
        Args: { p_academy: string; p_from: string; p_plan?: Json; p_to: string }
        Returns: Json
      }
      rollover_report: {
        Args: { p_academy: string; p_season: string }
        Returns: Json
      }
      rollover_wizard: {
        Args: { p_academy: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      roster_team_duties: {
        Args: { p_games?: number; p_team: string }
        Returns: Json
      }
      rsvp_club_event: {
        Args: {
          p_adults?: number
          p_event: string
          p_going: boolean
          p_kids?: number
          p_lines?: Json
        }
        Returns: Json
      }
      rule_on_score: {
        Args: {
          p_away: number
          p_fixture: string
          p_home: number
          p_note?: string
          p_pens_away?: number
          p_pens_home?: number
        }
        Returns: undefined
      }
      safeguarding_queue: {
        Args: {
          p_academy?: string
          p_status?: Database["public"]["Enums"]["report_status"]
        }
        Returns: {
          body: string
          channel_name: string
          created_at: string
          deleted: boolean
          note: string
          outcome: string
          reason: Database["public"]["Enums"]["report_reason"]
          report_id: string
          reporter: string
          reviewed_at: string
          reviewed_by: string
          sender_name: string
          status: Database["public"]["Enums"]["report_status"]
        }[]
      }
      safety_check: { Args: { p_event: string }; Returns: Json }
      saturday_view: {
        Args: { p_academy: string; p_date?: string }
        Returns: Json
      }
      save_club_event: {
        Args: { p_academy: string; p_data: Json; p_event: string }
        Returns: string
      }
      save_club_news: {
        Args: { p_academy: string; p_data: Json; p_id: string }
        Returns: string
      }
      save_club_site: {
        Args: {
          p_about: string
          p_academy: string
          p_show_training: boolean
          p_tagline: string
        }
        Returns: undefined
      }
      save_development_plan: {
        Args: { p_data: Json; p_player: string }
        Returns: Json
      }
      save_email_template: {
        Args: {
          p_academy: string
          p_body: string
          p_kind: string
          p_subject: string
        }
        Returns: undefined
      }
      save_fitness_session: {
        Args: {
          p_held_on: string
          p_note?: string
          p_results: Json
          p_session: string
          p_team: string
          p_tests: string[]
        }
        Returns: Json
      }
      save_kit_item: {
        Args: { p_academy: string; p_data: Json; p_item: string }
        Returns: string
      }
      save_lineup_plan: {
        Args: { p_data: Json; p_event: string; p_plan: string }
        Returns: Json
      }
      save_playbook_item: {
        Args: {
          p_club?: boolean
          p_data: Json
          p_item: string
          p_kind: string
          p_name: string
          p_team: string
        }
        Returns: Json
      }
      save_staff_pay: {
        Args: { p_academy: string; p_data: Json; p_id: string }
        Returns: string
      }
      save_xero_settings: {
        Args: { p_academy: string; p_mapping: Json }
        Returns: undefined
      }
      scans_due_for_purge: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          storage_path: string
        }[]
      }
      schedule_message: {
        Args: {
          p_announcement?: boolean
          p_at: string
          p_body: string
          p_channel: string
        }
        Returns: string
      }
      scores_shown: { Args: { p_team: string }; Returns: boolean }
      search_chat: {
        Args: { p_academy?: string; p_limit?: number; p_query: string }
        Returns: Json
      }
      season_ai_take: { Args: { p_academy: string }; Returns: number }
      season_analysis: {
        Args: { p_academy: string; p_places?: number }
        Returns: Json
      }
      season_fixtures: {
        Args: { p_academy: string; p_season: string }
        Returns: Json
      }
      seed_entry_squad: { Args: { p_entry: string }; Returns: number }
      self_appoint: { Args: { p_fixture: string }; Returns: string }
      send_club_alert: {
        Args: {
          p_academy: string
          p_body: string
          p_kind: string
          p_scope: Json
        }
        Returns: Json
      }
      send_club_event_update: {
        Args: { p_body: string; p_event: string }
        Returns: number
      }
      send_club_message: {
        Args: {
          p_academy: string
          p_audience?: Json
          p_body: string
          p_pinned?: boolean
          p_until?: string
          p_urgent?: boolean
        }
        Returns: string
      }
      set_academy_logo: {
        Args: { p_academy: string; p_url: string }
        Returns: undefined
      }
      set_analysis_pro: { Args: { p: Json }; Returns: Json }
      set_attendance_detail: {
        Args: {
          p_event: string
          p_player: string
          p_reason?: string
          p_reason_note?: string
          p_tags?: string[]
        }
        Returns: Json
      }
      set_billing_details: {
        Args: {
          p_abn: string
          p_academy: string
          p_email: string
          p_name: string
        }
        Returns: boolean
      }
      set_billing_setting: {
        Args: { p_key: string; p_value: Json }
        Returns: Json
      }
      set_bye: { Args: { p_fixture: string }; Returns: undefined }
      set_chat_language: { Args: { p_lang: string }; Returns: undefined }
      set_child_public_name: {
        Args: { p_hidden: boolean; p_player: string }
        Returns: undefined
      }
      set_competition_fee: {
        Args: {
          p_competition: string
          p_division: string
          p_fee_cents: number
          p_instructions?: string
        }
        Returns: undefined
      }
      set_competition_levy: {
        Args: {
          p_competition: string
          p_division: string
          p_instructions?: string
          p_levy_cents: number
        }
        Returns: Json
      }
      set_consent: {
        Args: { p_accepted: boolean; p_document: string; p_player: string }
        Returns: undefined
      }
      set_digest_minutes: { Args: { p_minutes: number }; Returns: undefined }
      set_entry_division: {
        Args: { p_division: string; p_entry: string; p_note?: string }
        Returns: undefined
      }
      set_event_jobs: { Args: { p_event: string; p_jobs: Json }; Returns: Json }
      set_event_official: {
        Args: {
          p_event: string
          p_name?: string
          p_profile?: string
          p_role: string
        }
        Returns: Json
      }
      set_event_result: {
        Args: {
          p_event: string
          p_home?: boolean
          p_note?: string
          p_ours?: number
          p_theirs?: number
        }
        Returns: undefined
      }
      set_extra: {
        Args: { p_academy: string; p_feature: string; p_on: boolean }
        Returns: boolean
      }
      set_feature: {
        Args: { p_academy: string; p_enabled: boolean; p_feature: string }
        Returns: boolean
      }
      set_fixture_flowing: {
        Args: { p_competition: string; p_days?: number; p_until: string }
        Returns: undefined
      }
      set_home_sections: { Args: { p_sections: Json }; Returns: Json }
      set_kit_order: {
        Args: { p_lines: Json; p_player: string; p_program: string }
        Returns: Json
      }
      set_kit_sizes: {
        Args: {
          p_player: string
          p_shirt?: Database["public"]["Enums"]["kit_size"]
          p_shorts?: Database["public"]["Enums"]["kit_size"]
          p_socks?: Database["public"]["Enums"]["sock_size"]
        }
        Returns: undefined
      }
      set_leaderboards: {
        Args: { p_academy: string; p_audience: string; p_min_age: number }
        Returns: Json
      }
      set_lineup: {
        Args: {
          p_event: string
          p_formation?: string
          p_note?: string
          p_players: Json
        }
        Returns: string
      }
      set_match_kit: {
        Args: {
          p_event: string
          p_field: string
          p_field_words?: string
          p_keeper_words?: string
          p_note?: string
        }
        Returns: Json
      }
      set_member_name: {
        Args: {
          p_academy: string
          p_first: string
          p_last?: string
          p_middle?: string
          p_profile: string
        }
        Returns: Json
      }
      set_my_bank_details: {
        Args: {
          p_details: string
          p_payee_name?: string
          p_referee: string
          p_under_18?: boolean
        }
        Returns: undefined
      }
      set_my_email: {
        Args: { p_email: string; p_news?: boolean }
        Returns: Json
      }
      set_my_name: {
        Args: { p_first: string; p_last?: string; p_middle?: string }
        Returns: Json
      }
      set_my_news: { Args: { p_news: boolean }; Returns: Json }
      set_my_profile: {
        Args: { p_full_name: string; p_phone: string }
        Returns: undefined
      }
      set_official_status: {
        Args: {
          p_ff_number?: string
          p_player: string
          p_status: Database["public"]["Enums"]["official_rego_status"]
        }
        Returns: undefined
      }
      set_org_billing: {
        Args: { p_academy: string; p_deal: Json }
        Returns: Json
      }
      set_pitch_hours: {
        Args: { p_hours: Json; p_pitch: string }
        Returns: number
      }
      set_pitch_size_rules: {
        Args: { p_academy: string; p_rules: Json }
        Returns: number
      }
      set_platform_setting: {
        Args: { p_key: string; p_value: Json }
        Returns: Json
      }
      set_player_injury: {
        Args: {
          p_back_about?: string
          p_injured: boolean
          p_note?: string
          p_player: string
        }
        Returns: Json
      }
      set_player_of_match: {
        Args: { p_event: string; p_note?: string; p_player?: string }
        Returns: Json
      }
      set_player_photo: {
        Args: { p_path: string; p_player: string }
        Returns: undefined
      }
      set_player_profile: {
        Args: { p_data: Json; p_player: string }
        Returns: Json
      }
      set_player_stats: {
        Args: { p_event: string; p_rows: Json }
        Returns: Json
      }
      set_program_deposit: {
        Args: {
          p_deposit_cents: number
          p_deposit_percent: number
          p_non_refundable?: boolean
          p_program: string
          p_rest_by?: string
        }
        Returns: Json
      }
      set_program_fee: {
        Args: {
          p_amount_cents: number
          p_due_on?: string
          p_every_days?: number
          p_instalments?: number
          p_program: string
          p_title?: string
        }
        Returns: string
      }
      set_program_kit: {
        Args: { p_on: boolean; p_program: string }
        Returns: undefined
      }
      set_public_name_hidden: {
        Args: { p_hidden: boolean; p_player: string }
        Returns: boolean
      }
      set_push_wake_config: {
        Args: { p_secret: string; p_url: string }
        Returns: undefined
      }
      set_referee_fee: {
        Args: {
          p_competition: string
          p_fee_cents: number
          p_role: Database["public"]["Enums"]["referee_role"]
        }
        Returns: undefined
      }
      set_referee_rules: {
        Args: {
          p_club_allocate_hours?: number
          p_competition: string
          p_grades?: string[]
          p_late_decline_hours: number
          p_self_appoint: boolean
        }
        Returns: undefined
      }
      set_standdown_days: {
        Args: { p_academy: string; p_days: number }
        Returns: Json
      }
      set_standdown_return: {
        Args: { p_concussion: string; p_return_on: string }
        Returns: Json
      }
      set_team_duties: {
        Args: { p_team: string; p_titles: string[] }
        Returns: Json
      }
      set_team_kits: {
        Args: {
          p_alt?: string
          p_away: string
          p_home: string
          p_keeper?: string
          p_team: string
        }
        Returns: Json
      }
      set_training_slot: {
        Args: { p_pitch: string; p_series: string }
        Returns: Json
      }
      set_trial_form: { Args: { p_program: string }; Returns: Json }
      set_video_timeline: {
        Args: {
          p_kickoff_ms: number
          p_second_half_ms?: number
          p_video: string
        }
        Returns: Json
      }
      setup_progress: { Args: { p_academy?: string }; Returns: Json }
      share_development_plan: { Args: { p_plan: string }; Returns: Json }
      share_player_report: {
        Args: { p_report: string; p_share: boolean }
        Returns: undefined
      }
      shift_round: {
        Args: {
          p_competition: string
          p_days: number
          p_division: string
          p_round: string
        }
        Returns: number
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      sign_conduct: {
        Args: { p_academy: string; p_name: string; p_player: string }
        Returns: Json
      }
      simple_home: {
        Args: { p_academy?: string; p_persona?: string }
        Returns: Json
      }
      split_pitch: {
        Args: { p_into: number; p_pitch: string }
        Returns: number
      }
      squad_profiles: { Args: { p_team: string }; Returns: Json }
      squad_view: { Args: { p_academy: string }; Returns: Json }
      staff_pay: {
        Args: { p_academy: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      start_first_team: {
        Args: { p_academy: string; p_age_group?: string; p_name?: string }
        Returns: Json
      }
      start_import_batch: {
        Args: { p_academy: string; p_file?: string; p_kind?: string }
        Returns: string
      }
      start_timing: { Args: { p_academy: string }; Returns: Json }
      stop_helping: {
        Args: { p_job: string; p_profile?: string }
        Returns: Json
      }
      store_imported_games: {
        Args: { p_academy: string; p_rows: Json; p_season: string }
        Returns: Json
      }
      submit_concussion_clearance: {
        Args: { p_concussion: string; p_note?: string; p_path: string }
        Returns: undefined
      }
      submit_match_sheet: {
        Args: {
          p_captain?: string
          p_entry: string
          p_fixture: string
          p_keeper?: string
          p_players: Json
        }
        Returns: string
      }
      submit_referee_report: {
        Args: { p_appointment: string; p_report: Json }
        Returns: undefined
      }
      support_threads: { Args: { p_inbox?: boolean }; Returns: Json }
      sweep_club_events: { Args: Record<PropertyKey, never>; Returns: Json }
      take_down_match_photo: { Args: { p_photo: string }; Returns: Json }
      take_duty: { Args: { p_duty: string }; Returns: Json }
      take_register: {
        Args: { p_event: string; p_marks: Json }
        Returns: number
      }
      tap_score: {
        Args: {
          p_away: number
          p_final?: boolean
          p_fixture: string
          p_home: number
        }
        Returns: Json
      }
      team_coach_alerts: {
        Args: { p_team: string }
        Returns: {
          coach_note: string
          player_id: string
          player_name: string
        }[]
      }
      team_competitions: { Args: { p_academy?: string }; Returns: Json }
      team_form: { Args: { p_n?: number; p_team: string }; Returns: Json }
      team_history: { Args: { p_team: string }; Returns: Json }
      team_join_code: { Args: { p_team: string }; Returns: Json }
      team_leaderboard: { Args: { p_team: string }; Returns: Json }
      team_load: { Args: { p_team: string }; Returns: Json }
      team_minutes: { Args: { p_team: string }; Returns: Json }
      team_rooms: { Args: { p_team: string }; Returns: Json }
      team_season_stats: { Args: { p_team: string }; Returns: Json }
      team_standdowns: { Args: { p_team: string }; Returns: Json }
      team_training: { Args: { p_team: string }; Returns: Json }
      tick_checklist: {
        Args: { p_done?: boolean; p_event: string; p_item: string }
        Returns: Json
      }
      tick_standdown_step: {
        Args: { p_concussion: string; p_done?: boolean; p_step: string }
        Returns: Json
      }
      to_e164: {
        Args: { p_default_country?: string; p_raw: string }
        Returns: string
      }
      tournament_wizard: {
        Args: { p_action?: string; p_draft: Json }
        Returns: Json
      }
      translation_budget_take: {
        Args: { p_academy: string; p_n: number; p_profile: string }
        Returns: undefined
      }
      translations_for: {
        Args: { p_lang: string; p_message_ids: string[] }
        Returns: Json
      }
      trial_board: { Args: { p_program: string }; Returns: Json }
      trial_bulk: {
        Args: {
          p_accept_by?: string
          p_action: string
          p_event?: string
          p_program: string
          p_registrations?: string[]
          p_squad_program?: string
        }
        Returns: Json
      }
      trial_offers: { Args: { p_program: string }; Returns: Json }
      trialists: { Args: { p_program: string }; Returns: Json }
      two_step_forget_devices: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      two_step_needed: { Args: Record<PropertyKey, never>; Returns: boolean }
      two_step_pass: {
        Args: {
          p_device?: string
          p_label?: string
          p_profile: string
          p_session: string
          p_trust?: boolean
        }
        Returns: Json
      }
      two_step_state: { Args: { p_academy: string }; Returns: string }
      two_step_status: { Args: Record<PropertyKey, never>; Returns: Json }
      two_step_trust_this_session: { Args: { p_device: string }; Returns: Json }
      unblock_person: { Args: { p_profile: string }; Returns: boolean }
      undo_event_import: {
        Args: { p_academy: string; p_refs: string[]; p_team: string }
        Returns: number
      }
      undo_import_batch: { Args: { p_batch: string }; Returns: Json }
      undo_last_tick: { Args: { p_event: string }; Returns: Json }
      undo_levy_payment: { Args: { p_payment: string }; Returns: Json }
      undo_referee_allocation: { Args: { p_batch: string }; Returns: Json }
      undo_rollover: { Args: { p_rollover: string }; Returns: Json }
      unfollow_team_push: {
        Args: { p_endpoint: string; p_entry: string }
        Returns: Json
      }
      unmark_video: { Args: { p_mark: string; p_video: string }; Returns: Json }
      unpublish_lineup_plan: { Args: { p_event: string }; Returns: Json }
      unrecord_payment_by_hand: {
        Args: { p_payment: string }
        Returns: undefined
      }
      venue_layout: { Args: { p_venue: string }; Returns: Json }
      video_moments: { Args: { p_video: string }; Returns: Json }
      void_referee_run: { Args: { p_run: string }; Returns: undefined }
      volunteer_gaps: { Args: { p_academy: string }; Returns: Json }
      vote_player_of_match: {
        Args: { p_event: string; p_player: string }
        Returns: Json
      }
      welfare_contacts: { Args: { p_academy: string }; Returns: Json }
      whats_on: {
        Args: { p_academy: string; p_date: string }
        Returns: {
          cancelled: boolean
          event_id: string
          started: boolean
          starts_at: string
          team_name: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          venue: string
        }[]
      }
      who_hasnt_answered: {
        Args: { p_event: string }
        Returns: {
          guardian_id: string
          guardian_name: string
          guardian_phone: string
          player_id: string
          player_name: string
        }[]
      }
      withdraw_appointment: {
        Args: { p_appointment: string; p_note?: string }
        Returns: undefined
      }
      withdraw_entry: {
        Args: { p_entry: string; p_note?: string }
        Returns: Json
      }
      withdraw_fixture_change: {
        Args: { p_request: string }
        Returns: undefined
      }
      withdraw_forfeit_request: {
        Args: { p_request: string }
        Returns: undefined
      }
      withdraw_join_request: { Args: { p_request: string }; Returns: boolean }
      withdraw_registration: {
        Args: { p_reason?: string; p_registration: string }
        Returns: Json
      }
      withdraw_role_request: { Args: { p_request: string }; Returns: boolean }
      write_player_report: {
        Args: {
          p_body: string
          p_kind: string
          p_player: string
          p_ratings?: Json
          p_share?: boolean
          p_term?: string
        }
        Returns: string
      }
      xero_mapping: { Args: { p_academy: string }; Returns: Json }
      xero_rows: {
        Args: { p_academy: string; p_from: string; p_to: string }
        Returns: Json
      }
      zone_time: { Args: { p_zone: string }; Returns: string }
    }
    Enums: {
      academy_role: "owner" | "admin" | "coach" | "parent" | "player"
      appointment_status: "offered" | "accepted" | "declined" | "withdrawn"
      attendance_status: "present" | "absent" | "late" | "excused"
      change_request_status:
        | "proposed"
        | "agreed"
        | "declined"
        | "approved"
        | "rejected"
        | "withdrawn"
      channel_member_role: "host" | "co_host" | "member"
      channel_status: "active" | "archived"
      channel_type:
        | "team"
        | "age_group"
        | "coaches"
        | "academy_wide"
        | "direct"
        | "custom"
        | "notices"
        | "clubs"
        | "referees"
        | "stream"
        | "committee"
        | "managers"
      clearance_kind: "wwcc" | "exemption"
      clearance_outcome: "cleared" | "applied" | "barred" | "not_found"
      club_role:
        | "president"
        | "secretary"
        | "registrar"
        | "treasurer"
        | "coordinator"
        | "team_manager"
        | "welfare_officer"
        | "volunteer_coordinator"
        | "volunteer"
      competition_mode: "managed" | "comms_only"
      competition_type:
        | "season"
        | "tournament"
        | "gala_day"
        | "friendly_series"
        | "other"
      concussion_status: "active" | "clearance_submitted" | "cleared"
      conduct_category:
        | "disclosure"
        | "allegation"
        | "concern"
        | "boundary_breach"
        | "other"
      conduct_status: "open" | "referred" | "closed"
      consent_kind:
        | "code_of_conduct"
        | "photo_media"
        | "medical_treatment"
        | "transport"
        | "privacy"
        | "terms"
        | "other"
      directory_visibility: "staff_only" | "all"
      dm_policy: "staff_only" | "open"
      entry_fee_status: "owed" | "paid" | "waived"
      event_type: "match" | "training" | "social" | "other" | "tournament"
      fixture_status:
        | "scheduled"
        | "in_progress"
        | "final"
        | "forfeit"
        | "bye"
        | "postponed"
        | "cancelled"
      incident_status: "open" | "reviewed"
      invite_status: "pending" | "accepted" | "declined" | "revoked" | "expired"
      join_request_status: "pending" | "approved" | "declined" | "expired"
      kit_size:
        | "4"
        | "6"
        | "8"
        | "10"
        | "12"
        | "14"
        | "16"
        | "YXS"
        | "YS"
        | "YM"
        | "YL"
        | "S"
        | "M"
        | "L"
        | "XL"
        | "2XL"
        | "3XL"
      league_role:
        | "competition_manager"
        | "referee_coordinator"
        | "discipline_officer"
        | "ground_manager"
      lineup_role: "starting" | "bench" | "out"
      match_event_kind:
        | "goal"
        | "assist"
        | "yellow"
        | "red"
        | "blue"
        | "sub_on"
        | "sub_off"
        | "own_goal"
      member_status: "invited" | "active" | "removed"
      message_status: "published" | "pending" | "rejected" | "scheduled"
      offer_status: "open" | "accepted" | "declined"
      official_rego_status:
        | "unknown"
        | "pending"
        | "registered"
        | "not_required"
      org_type: "academy" | "club" | "league" | "school" | "other"
      payment_item_status: "pending" | "paid" | "void"
      payment_run_status: "draft" | "paid"
      player_gender: "female" | "male" | "other"
      poll_type: "simple" | "availability"
      posting_mode: "open" | "hosts_only" | "replies_only"
      program_kind:
        | "squad"
        | "development"
        | "trial"
        | "camp"
        | "term_class"
        | "tournament"
        | "tour"
        | "other"
      program_status: "draft" | "open" | "closed"
      public_names_mode: "off" | "initials" | "full"
      referee_role: "referee" | "assistant" | "fourth"
      refund_status: "requested" | "issued" | "failed" | "declined"
      registration_status:
        | "pending"
        | "approved"
        | "rejected"
        | "waitlisted"
        | "withdrawn"
      report_reason:
        | "inappropriate"
        | "bullying"
        | "safeguarding"
        | "spam"
        | "wrong_channel"
        | "other"
      report_status: "open" | "actioned" | "dismissed"
      role_request_kind:
        | "coach"
        | "team_manager"
        | "volunteer"
        | "referee"
        | "president"
        | "secretary"
        | "registrar"
        | "treasurer"
        | "welfare_officer"
      role_request_status: "pending" | "approved" | "declined" | "withdrawn"
      rsvp_status: "yes" | "no" | "maybe"
      sheet_status: "submitted" | "confirmed" | "disputed"
      sock_size: "K9-12" | "K13-3" | "2-7" | "7-11" | "11-14"
      suspension_status: "active" | "served" | "overturned"
      team_gender: "boys" | "girls" | "mixed" | "men" | "women"
      team_status: "active" | "ended"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      academy_role: ["owner", "admin", "coach", "parent", "player"],
      appointment_status: ["offered", "accepted", "declined", "withdrawn"],
      attendance_status: ["present", "absent", "late", "excused"],
      change_request_status: [
        "proposed",
        "agreed",
        "declined",
        "approved",
        "rejected",
        "withdrawn",
      ],
      channel_member_role: ["host", "co_host", "member"],
      channel_status: ["active", "archived"],
      channel_type: [
        "team",
        "age_group",
        "coaches",
        "academy_wide",
        "direct",
        "custom",
        "notices",
        "clubs",
        "referees",
        "stream",
        "committee",
        "managers",
      ],
      clearance_kind: ["wwcc", "exemption"],
      clearance_outcome: ["cleared", "applied", "barred", "not_found"],
      club_role: [
        "president",
        "secretary",
        "registrar",
        "treasurer",
        "coordinator",
        "team_manager",
        "welfare_officer",
        "volunteer_coordinator",
        "volunteer",
      ],
      competition_mode: ["managed", "comms_only"],
      competition_type: [
        "season",
        "tournament",
        "gala_day",
        "friendly_series",
        "other",
      ],
      concussion_status: ["active", "clearance_submitted", "cleared"],
      conduct_category: [
        "disclosure",
        "allegation",
        "concern",
        "boundary_breach",
        "other",
      ],
      conduct_status: ["open", "referred", "closed"],
      consent_kind: [
        "code_of_conduct",
        "photo_media",
        "medical_treatment",
        "transport",
        "privacy",
        "terms",
        "other",
      ],
      directory_visibility: ["staff_only", "all"],
      dm_policy: ["staff_only", "open"],
      entry_fee_status: ["owed", "paid", "waived"],
      event_type: ["match", "training", "social", "other", "tournament"],
      fixture_status: [
        "scheduled",
        "in_progress",
        "final",
        "forfeit",
        "bye",
        "postponed",
        "cancelled",
      ],
      incident_status: ["open", "reviewed"],
      invite_status: ["pending", "accepted", "declined", "revoked", "expired"],
      join_request_status: ["pending", "approved", "declined", "expired"],
      kit_size: [
        "4",
        "6",
        "8",
        "10",
        "12",
        "14",
        "16",
        "YXS",
        "YS",
        "YM",
        "YL",
        "S",
        "M",
        "L",
        "XL",
        "2XL",
        "3XL",
      ],
      league_role: [
        "competition_manager",
        "referee_coordinator",
        "discipline_officer",
        "ground_manager",
      ],
      lineup_role: ["starting", "bench", "out"],
      match_event_kind: [
        "goal",
        "assist",
        "yellow",
        "red",
        "blue",
        "sub_on",
        "sub_off",
        "own_goal",
      ],
      member_status: ["invited", "active", "removed"],
      message_status: ["published", "pending", "rejected", "scheduled"],
      offer_status: ["open", "accepted", "declined"],
      official_rego_status: [
        "unknown",
        "pending",
        "registered",
        "not_required",
      ],
      org_type: ["academy", "club", "league", "school", "other"],
      payment_item_status: ["pending", "paid", "void"],
      payment_run_status: ["draft", "paid"],
      player_gender: ["female", "male", "other"],
      poll_type: ["simple", "availability"],
      posting_mode: ["open", "hosts_only", "replies_only"],
      program_kind: [
        "squad",
        "development",
        "trial",
        "camp",
        "term_class",
        "tournament",
        "tour",
        "other",
      ],
      program_status: ["draft", "open", "closed"],
      public_names_mode: ["off", "initials", "full"],
      referee_role: ["referee", "assistant", "fourth"],
      refund_status: ["requested", "issued", "failed", "declined"],
      registration_status: [
        "pending",
        "approved",
        "rejected",
        "waitlisted",
        "withdrawn",
      ],
      report_reason: [
        "inappropriate",
        "bullying",
        "safeguarding",
        "spam",
        "wrong_channel",
        "other",
      ],
      report_status: ["open", "actioned", "dismissed"],
      role_request_kind: [
        "coach",
        "team_manager",
        "volunteer",
        "referee",
        "president",
        "secretary",
        "registrar",
        "treasurer",
        "welfare_officer",
      ],
      role_request_status: ["pending", "approved", "declined", "withdrawn"],
      rsvp_status: ["yes", "no", "maybe"],
      sheet_status: ["submitted", "confirmed", "disputed"],
      sock_size: ["K9-12", "K13-3", "2-7", "7-11", "11-14"],
      suspension_status: ["active", "served", "overturned"],
      team_gender: ["boys", "girls", "mixed", "men", "women"],
      team_status: ["active", "ended"],
    },
  },
} as const
