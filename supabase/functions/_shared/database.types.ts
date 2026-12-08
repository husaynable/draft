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
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      clubs: {
        Row: {
          full_name: string | null
          short_name: string
        }
        Insert: {
          full_name?: string | null
          short_name: string
        }
        Update: {
          full_name?: string | null
          short_name?: string
        }
        Relationships: []
      }
      gameweeks: {
        Row: {
          gameweek: number
          hus_budget: number | null
          is_processed: boolean
          last_gameday: string
          saidhus_budget: number | null
          season: string
        }
        Insert: {
          gameweek: number
          hus_budget?: number | null
          is_processed?: boolean
          last_gameday: string
          saidhus_budget?: number | null
          season?: string
        }
        Update: {
          gameweek?: number
          hus_budget?: number | null
          is_processed?: boolean
          last_gameday?: string
          saidhus_budget?: number | null
          season?: string
        }
        Relationships: []
      }
      live_pick_points: {
        Row: {
          effective_points: number
          gameweek: number
          minutes: number
          pick_id: number
          raw_points: number
          season: string
          stats_json: Json
          updated_at: string
        }
        Insert: {
          effective_points?: number
          gameweek: number
          minutes?: number
          pick_id: number
          raw_points?: number
          season?: string
          stats_json?: Json
          updated_at?: string
        }
        Update: {
          effective_points?: number
          gameweek?: number
          minutes?: number
          pick_id?: number
          raw_points?: number
          season?: string
          stats_json?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_pick_points_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: true
            referencedRelation: "picks"
            referencedColumns: ["id"]
          },
        ]
      }
      live_sync_state: {
        Row: {
          active_fixtures_count: number
          fixtures_checked_at: string | null
          gameweek: number
          is_completed: boolean
          last_live_poll_at: string | null
          next_check_at: string | null
          season: string
          updated_at: string
        }
        Insert: {
          active_fixtures_count?: number
          fixtures_checked_at?: string | null
          gameweek: number
          is_completed?: boolean
          last_live_poll_at?: string | null
          next_check_at?: string | null
          season?: string
          updated_at?: string
        }
        Update: {
          active_fixtures_count?: number
          fixtures_checked_at?: string | null
          gameweek: number
          is_completed?: boolean
          last_live_poll_at?: string | null
          next_check_at?: string | null
          season?: string
          updated_at?: string
        }
        Relationships: []
      }
      picks: {
        Row: {
          club: string
          gameweek: number
          id: number
          is_captain: boolean
          owner: string
          pick_order: number
          player: string
          position: string
          price: number
          season: string
        }
        Insert: {
          club: string
          gameweek: number
          id?: number
          is_captain: boolean
          owner: string
          pick_order: number
          player: string
          position: string
          price: number
          season?: string
        }
        Update: {
          club?: string
          gameweek?: number
          id?: number
          is_captain?: boolean
          owner?: string
          pick_order?: number
          player?: string
          position?: string
          price?: number
          season?: string
        }
        Relationships: [
          {
            foreignKeyName: "picks_club_fkey"
            columns: ["club"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["short_name"]
          },
          {
            foreignKeyName: "picks_season_player_fkey"
            columns: ["season", "player"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["season", "name"]
          },
        ]
      }
      players: {
        Row: {
          club: string | null
          fantasy_id: number | null
          name: string
          photo_url: string | null
          positions: string[]
          season: string
        }
        Insert: {
          club?: string | null
          fantasy_id?: number | null
          name: string
          photo_url?: string | null
          positions?: string[]
          season?: string
        }
        Update: {
          club?: string | null
          fantasy_id?: number | null
          name?: string
          photo_url?: string | null
          positions?: string[]
          season?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_club_fkey"
            columns: ["club"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["short_name"]
          },
        ]
      }
      positions: {
        Row: {
          position: string
        }
        Insert: {
          position: string
        }
        Update: {
          position?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: number
          owner: string
          p256dh: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: number
          owner: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: number
          owner?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      results: {
        Row: {
          gameweek: number | null
          id: number
          is_captain: boolean | null
          minutes: number | null
          owner: string | null
          pick_id: number | null
          pick_order: number | null
          player: string | null
          points: number
          position: string | null
          price: number | null
          season: string
          stats_json: Json | null
        }
        Insert: {
          gameweek?: number | null
          id?: number
          is_captain?: boolean | null
          minutes?: number | null
          owner?: string | null
          pick_id?: number | null
          pick_order?: number | null
          player?: string | null
          points: number
          position?: string | null
          price?: number | null
          season?: string
          stats_json?: Json | null
        }
        Update: {
          gameweek?: number | null
          id?: number
          is_captain?: boolean | null
          minutes?: number | null
          owner?: string | null
          pick_id?: number | null
          pick_order?: number | null
          player?: string | null
          points?: number
          position?: string | null
          price?: number | null
          season?: string
          stats_json?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "results_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: false
            referencedRelation: "picks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: false
            referencedRelation: "unprocessed_players"
            referencedColumns: ["pick_id"]
          },
          {
            foreignKeyName: "results_position_fkey"
            columns: ["position"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["position"]
          },
          {
            foreignKeyName: "results_season_player_fkey"
            columns: ["season", "player"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["season", "name"]
          },
        ]
      }
    }
    Views: {
      all_results: {
        Row: {
          club: string | null
          id: number | null
          name: string | null
          photo_url: string | null
          points: number | null
          season: string | null
        }
        Relationships: []
      }
      all_results_history: {
        Row: {
          club: string | null
          gameweek: number | null
          is_captain: boolean | null
          minutes: number | null
          name: string | null
          owner: string | null
          photo_url: string | null
          pick_order: number | null
          points: number | null
          position: string | null
          positions: string[] | null
          price: number | null
          season: string | null
          stats_json: Json | null
        }
        Relationships: []
      }
      all_results_v2: {
        Row: {
          club: string | null
          gameweek: number | null
          is_captain: boolean | null
          minutes: number | null
          name: string | null
          owner: string | null
          photo_url: string | null
          pick_order: number | null
          points: number | null
          position: string | null
          positions: string[] | null
          price: number | null
          season: string | null
          stats_json: Json | null
        }
        Relationships: []
      }
      all_results_with_gw: {
        Row: {
          club: string | null
          gameweek: number | null
          id: number | null
          name: string | null
          owner: string | null
          photo_url: string | null
          points: number | null
          season: string | null
        }
        Relationships: []
      }
      all_results_with_owner: {
        Row: {
          club: string | null
          id: number | null
          name: string | null
          owner: string | null
          photo_url: string | null
          points: number | null
          season: string | null
        }
        Relationships: []
      }
      player_stats: {
        Row: {
          avg_points: number | null
          club: string | null
          name: string | null
          photo_url: string | null
          total_picks: number | null
          total_points: number | null
        }
        Relationships: []
      }
      player_stats_by_owner: {
        Row: {
          avg_points: number | null
          club: string | null
          name: string | null
          owner: string | null
          photo_url: string | null
          total_picks: number | null
          total_points: number | null
        }
        Relationships: []
      }
      player_stats_by_owner_v2: {
        Row: {
          avg_points: number | null
          club: string | null
          name: string | null
          owner: string | null
          photo_url: string | null
          total_picks: number | null
          total_points: number | null
        }
        Relationships: []
      }
      player_stats_v2: {
        Row: {
          avg_points: number | null
          club: string | null
          name: string | null
          photo_url: string | null
          total_picks: number | null
          total_points: number | null
        }
        Relationships: []
      }
      unprocessed_players: {
        Row: {
          fantasy_id: number | null
          gameweek: number | null
          is_captain: boolean | null
          pick_id: number | null
          player: string | null
          season: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      search_players: {
        Args: { search_term: string; season_param: string }
        Returns: {
          club: string | null
          fantasy_id: number | null
          name: string
          photo_url: string | null
          positions: string[]
          season: string
        }[]
        SetofOptions: {
          from: "*"
          to: "players"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      trigger_live_points_check: { Args: Record<PropertyKey, never>; Returns: undefined }
      unaccent: { Args: { "": string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
