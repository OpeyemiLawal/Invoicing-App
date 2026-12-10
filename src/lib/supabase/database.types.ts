/**
 * Database types for the Supabase client.
 * Hand-written to match supabase/migrations (Milestones 1-2). When you have the
 * Supabase CLI linked, you can regenerate with:  pnpm db:types
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type OrderStatus = "pending" | "in_progress" | "completed" | "delivered" | "cancelled";

type OrderRow = {
  id: string;
  business_id: string;
  order_number: string;
  order_year: number;
  order_seq: number;
  customer_id: string;
  measurement_profile_id: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  status: OrderStatus;
  notes: string | null;
  client_request_id: string | null;
  status_changed_at: string;
  completed_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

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
        Update: { full_name?: string | null };
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          business_id: string;
          full_name: string;
          gender: "male" | "female";
          phone: string | null;
          phone_digits: string | null;
          email: string | null;
          address: string | null;
          notes: string | null;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          full_name: string;
          gender: "male" | "female";
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
        };
        Update: {
          full_name?: string;
          gender?: "male" | "female";
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
          archived_at?: string | null;
        };
        Relationships: [];
      };
      measurement_templates: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          unit: string;
          sort_order: number;
          is_default: boolean;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { name: string; sort_order?: number };
        Update: { name?: string; archived_at?: string | null };
        Relationships: [];
      };
      measurement_profiles: {
        Row: {
          id: string;
          business_id: string;
          customer_id: string;
          measured_on: string;
          unit: string;
          notes: string | null;
          based_on_profile_id: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      measurement_values: {
        Row: {
          id: string;
          business_id: string;
          profile_id: string;
          template_id: string;
          field_name: string;
          unit: string;
          sort_order: number;
          value: number;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "measurement_values_profile_fk";
            columns: ["business_id", "profile_id"];
            isOneToOne: false;
            referencedRelation: "measurement_profiles";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      orders: {
        Row: OrderRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          business_id: string;
          order_id: string;
          position: number;
          category: string;
          description: string | null;
          quantity: number;
          unit_price: string;
          line_total: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      orders_with_totals: {
        Row: OrderRow & {
          total_amount: string;
          item_count: number;
          total_quantity: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      create_business: { Args: { p_business_name: string }; Returns: string };
      current_business_id: { Args: Record<PropertyKey, never>; Returns: string | null };
      lagos_today: { Args: Record<PropertyKey, never>; Returns: string };
      create_measurement_profile: {
        Args: {
          p_customer_id: string;
          p_measured_on: string;
          p_notes: string | null;
          p_values: Json;
          p_based_on_profile_id?: string | null;
        };
        Returns: string;
      };
      create_order: {
        Args: {
          p_customer_id: string;
          p_measurement_profile_id: string | null;
          p_order_date: string;
          p_expected_delivery_date: string | null;
          p_notes: string | null;
          p_items: Json;
          p_client_request_id?: string | null;
        };
        Returns: string;
      };
      update_order: {
        Args: {
          p_order_id: string;
          p_measurement_profile_id: string | null;
          p_order_date: string;
          p_expected_delivery_date: string | null;
          p_notes: string | null;
          p_items: Json;
        };
        Returns: undefined;
      };
      set_order_status: {
        Args: { p_order_id: string; p_status: OrderStatus };
        Returns: undefined;
      };
    };
    Enums: { order_status: OrderStatus };
    CompositeTypes: { [_ in never]: never };
  };
};
