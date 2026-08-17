/**
 * Database types for NIVARA.
 *
 * Faithful to the schema created by supabase/migrations/*.sql. Regenerate after
 * any migration with:
 *
 *   npx supabase gen types typescript --project-id <ref> > lib/supabase/database.types.ts
 *
 * The helper generics at the bottom are deliberately simpler than the ones the
 * Supabase CLI emits — same ergonomics, far less noise.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      area_context: {
        Row: {
          id: string;
          name: string;
          city: string;
          state: string | null;
          centroid_lat: number;
          centroid_lng: number;
          drainage_density_score: number;
          historical_waterlogging_score: number;
          population_density_band: string | null;
          notes: string | null;
          is_simulated: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          city: string;
          state?: string | null;
          centroid_lat: number;
          centroid_lng: number;
          drainage_density_score?: number;
          historical_waterlogging_score?: number;
          population_density_band?: string | null;
          notes?: string | null;
          is_simulated?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["area_context"]["Insert"]>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          role: Database["public"]["Enums"]["user_role"];
          area_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          area_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "profiles_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "area_context";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          id: string;
          reporter_id: string | null;
          image_path: string;
          description: string | null;
          lat: number;
          lng: number;
          accuracy_m: number | null;
          address_text: string | null;
          area_id: string | null;
          status: Database["public"]["Enums"]["report_status"];
          is_simulated: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reporter_id?: string | null;
          image_path: string;
          description?: string | null;
          lat: number;
          lng: number;
          accuracy_m?: number | null;
          address_text?: string | null;
          area_id?: string | null;
          status?: Database["public"]["Enums"]["report_status"];
          is_simulated?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["reports"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "reports_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "area_context";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_observations: {
        Row: {
          id: string;
          report_id: string;
          drain_visible: boolean | null;
          waste_detected: boolean | null;
          waste_types: Database["public"]["Enums"]["waste_type"][];
          blockage_severity:
            | Database["public"]["Enums"]["blockage_severity"]
            | null;
          water_accumulation_visible: boolean | null;
          evidence_quality:
            | Database["public"]["Enums"]["evidence_quality"]
            | null;
          observations: string | null;
          recommended_action: string | null;
          model: string | null;
          model_version: string | null;
          confidence: number | null;
          raw_response: Json | null;
          analysis_error: string | null;
          analysed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          drain_visible?: boolean | null;
          waste_detected?: boolean | null;
          waste_types?: Database["public"]["Enums"]["waste_type"][];
          blockage_severity?:
            | Database["public"]["Enums"]["blockage_severity"]
            | null;
          water_accumulation_visible?: boolean | null;
          evidence_quality?:
            | Database["public"]["Enums"]["evidence_quality"]
            | null;
          observations?: string | null;
          recommended_action?: string | null;
          model?: string | null;
          model_version?: string | null;
          confidence?: number | null;
          raw_response?: Json | null;
          analysis_error?: string | null;
          analysed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["ai_observations"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "ai_observations_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: true;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      incidents: {
        Row: {
          id: string;
          reference: string;
          title: string;
          primary_waste_type: Database["public"]["Enums"]["waste_type"] | null;
          lat: number;
          lng: number;
          /** Generated, rounded to ~110 m. The only coordinate anon may read. */
          approx_lat: number | null;
          approx_lng: number | null;
          area_id: string | null;
          status: Database["public"]["Enums"]["incident_status"];
          risk_score: number;
          risk_level: Database["public"]["Enums"]["risk_level"];
          risk_scored_at: string | null;
          report_count: number;
          first_reported_at: string;
          last_reported_at: string;
          assigned_to: string | null;
          resolved_at: string | null;
          resolution_notes: string | null;
          is_simulated: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reference?: string;
          title: string;
          primary_waste_type?: Database["public"]["Enums"]["waste_type"] | null;
          lat: number;
          lng: number;
          area_id?: string | null;
          status?: Database["public"]["Enums"]["incident_status"];
          risk_score?: number;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          risk_scored_at?: string | null;
          report_count?: number;
          first_reported_at?: string;
          last_reported_at?: string;
          assigned_to?: string | null;
          resolved_at?: string | null;
          resolution_notes?: string | null;
          is_simulated?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["incidents"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "incidents_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "area_context";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "incidents_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      incident_reports: {
        Row: {
          report_id: string;
          incident_id: string;
          link_reason: string;
          distance_m: number | null;
          minutes_apart: number | null;
          created_at: string;
        };
        Insert: {
          report_id: string;
          incident_id: string;
          link_reason?: string;
          distance_m?: number | null;
          minutes_apart?: number | null;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["incident_reports"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "incident_reports_incident_id_fkey";
            columns: ["incident_id"];
            isOneToOne: false;
            referencedRelation: "incidents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "incident_reports_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: true;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      risk_score_factors: {
        Row: {
          id: string;
          incident_id: string;
          run_id: string;
          factor_key: string;
          factor_label: string;
          raw_value: string | null;
          weight: number;
          points: number;
          explanation: string;
          total_score: number;
          risk_level: Database["public"]["Enums"]["risk_level"];
          computed_at: string;
        };
        Insert: {
          id?: string;
          incident_id: string;
          run_id: string;
          factor_key: string;
          factor_label: string;
          raw_value?: string | null;
          weight: number;
          points: number;
          explanation: string;
          total_score: number;
          risk_level: Database["public"]["Enums"]["risk_level"];
          computed_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["risk_score_factors"]["Insert"]
        >;
        Relationships: [
          {
            foreignKeyName: "risk_score_factors_incident_id_fkey";
            columns: ["incident_id"];
            isOneToOne: false;
            referencedRelation: "incidents";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          id: number;
          actor_id: string | null;
          actor_role: Database["public"]["Enums"]["user_role"] | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          from_value: Json | null;
          to_value: Json | null;
          note: string | null;
          created_at: string;
        };
        Insert: {
          actor_id?: string | null;
          actor_role?: Database["public"]["Enums"]["user_role"] | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          from_value?: Json | null;
          to_value?: Json | null;
          note?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["audit_log"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      public_incidents: {
        Row: {
          id: string | null;
          reference: string | null;
          title: string | null;
          primary_waste_type: Database["public"]["Enums"]["waste_type"] | null;
          risk_level: Database["public"]["Enums"]["risk_level"] | null;
          status: Database["public"]["Enums"]["incident_status"] | null;
          approx_lat: number | null;
          approx_lng: number | null;
          area_name: string | null;
          city: string | null;
          report_count: number | null;
          first_reported_at: string | null;
          last_reported_at: string | null;
          is_simulated: boolean | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      attach_report_to_incident: {
        Args: {
          p_report_id: string;
          p_radius_metres?: number;
          p_window_hours?: number;
        };
        Returns: {
          incident_id: string;
          created: boolean;
          already_linked: boolean;
          distance_m: number | null;
          minutes_apart: number | null;
          report_count: number;
        }[];
      };
      apply_risk_score: {
        Args: {
          p_incident_id: string;
          p_run_id: string;
          p_total_score: number;
          p_factors: Json;
        };
        Returns: Database["public"]["Enums"]["risk_level"];
      };
      update_incident_status: {
        Args: {
          p_incident_id: string;
          p_new_status: Database["public"]["Enums"]["incident_status"];
          p_actor_id: string;
          p_actor_role: Database["public"]["Enums"]["user_role"];
          p_note?: string | null;
        };
        Returns: {
          incident_id: string;
          new_status: Database["public"]["Enums"]["incident_status"];
          resolved_at: string | null;
          changed: boolean;
        }[];
      };
      distance_metres: {
        Args: { lat1: number; lng1: number; lat2: number; lng2: number };
        Returns: number;
      };
      risk_level_for_score: {
        Args: { score: number };
        Returns: Database["public"]["Enums"]["risk_level"];
      };
    };
    Enums: {
      user_role: "citizen" | "authority" | "admin";
      report_status: "submitted" | "analyzing" | "analyzed" | "analysis_failed";
      incident_status:
        | "submitted"
        | "under_review"
        | "assigned"
        | "in_progress"
        | "resolved"
        | "rejected";
      risk_level: "low" | "medium" | "high" | "critical";
      blockage_severity: "none" | "low" | "moderate" | "high" | "severe";
      evidence_quality: "low" | "medium" | "high";
      waste_type:
        | "plastic"
        | "organic"
        | "construction_debris"
        | "sewage"
        | "silt"
        | "mixed"
        | "other";
    };
    CompositeTypes: Record<never, never>;
  };
};

/* -------------------------------------------------------------------------- */
/*  Convenience aliases                                                       */
/* -------------------------------------------------------------------------- */

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];

export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];

export type Views<T extends keyof PublicSchema["Views"]> =
  PublicSchema["Views"][T]["Row"];

export type DbEnums<T extends keyof PublicSchema["Enums"]> =
  PublicSchema["Enums"][T];

export type Profile = Tables<"profiles">;
export type Report = Tables<"reports">;
export type AiObservation = Tables<"ai_observations">;
export type Incident = Tables<"incidents">;
export type RiskScoreFactor = Tables<"risk_score_factors">;
export type AreaContext = Tables<"area_context">;
export type AuditLogEntry = Tables<"audit_log">;
export type PublicIncident = Views<"public_incidents">;
