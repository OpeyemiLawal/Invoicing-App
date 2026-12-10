/**
 * Database types for the Supabase client.
 * Hand-written to match supabase/migrations (Milestone 1). When you have the
 * Supabase CLI linked, regenerate with:  pnpm db:types
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      business_settings: {
        Row: {
          id: string;
          business_name: string;
          phone: string | null;
          email: string | null;
          address: string | null;
          logo_path: string | null;
          invoice_footer: string | null;
          receipt_footer: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: {
          business_name?: string;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          logo_path?: string | null;
          invoice_footer?: string | null;
          receipt_footer?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          business_id: string | null;
          full_name: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: {
          full_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "business_settings";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_business: {
        Args: { p_business_name: string };
        Returns: string;
      };
      current_business_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
