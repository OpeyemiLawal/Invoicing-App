/**
 * Database types for the Supabase client.
 * Hand-written to match supabase/migrations (Milestones 1-3). When you have the
 * Supabase CLI linked, you can regenerate with:  pnpm db:types
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type OrderStatus = "pending" | "in_progress" | "completed" | "delivered" | "cancelled";
export type InvoiceStatus = "draft" | "issued" | "void";
export type PaymentStatus = "draft" | "void" | "unpaid" | "partially_paid" | "paid" | "overdue";
export type PaymentMethod = "cash" | "bank_transfer" | "pos";

/** Frozen at issue / payment time. Money and dates are strings (exact). */
export type BusinessSnapshot = {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_path: string | null;
  invoice_footer: string | null;
  receipt_footer: string | null;
};
export type CustomerSnapshot = {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
};

export type InvoiceRow = {
  id: string;
  business_id: string;
  customer_id: string;
  order_id: string | null;
  status: InvoiceStatus;
  invoice_number: string | null;
  invoice_year: number | null;
  invoice_seq: number | null;
  issue_date: string;
  due_date: string | null;
  discount_amount: string;
  subtotal_amount: string | null;
  total_amount: string | null;
  notes: string | null;
  business_snapshot: BusinessSnapshot | null;
  customer_snapshot: CustomerSnapshot | null;
  issued_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  replaces_invoice_id: string | null;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentRow = {
  id: string;
  business_id: string;
  invoice_id: string;
  customer_id: string;
  payment_number: string;
  payment_year: number;
  payment_seq: number;
  amount: string;
  method: PaymentMethod;
  paid_at: string;
  transaction_reference: string | null;
  notes: string | null;
  client_request_id: string | null;
  created_by: string;
  created_at: string;
};

export type ReceiptRow = {
  id: string;
  business_id: string;
  payment_id: string;
  receipt_number: string;
  issued_at: string;
  business_snapshot: BusinessSnapshot;
  customer_snapshot: CustomerSnapshot;
  invoice_number: string;
  invoice_total: string;
  amount: string;
  method: PaymentMethod;
  paid_at: string;
  total_paid_to_date: string;
  balance_after: string;
};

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
          gender: "male" | "female" | null;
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
          garment_id: string | null;
          varies_by_style: boolean;
        };
        Insert: { name: string; sort_order?: number; garment_id?: string | null; varies_by_style?: boolean };
        Update: { name?: string; archived_at?: string | null; sort_order?: number };
        Relationships: [];
      };
      measurement_garments: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          sort_order: number;
          is_default: boolean;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { name: string; sort_order?: number };
        Update: { name?: string; sort_order?: number; archived_at?: string | null };
        Relationships: [];
      };
      measurement_styles: {
        Row: {
          id: string;
          business_id: string;
          garment_id: string;
          name: string;
          sort_order: number;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { garment_id: string; name: string; sort_order?: number };
        Update: { name?: string; sort_order?: number; archived_at?: string | null };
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
          garment_id: string | null;
          garment_name: string | null;
          style_id: string | null;
          style_name: string | null;
          style_sort: number | null;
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
          style_id: string | null;
          garment_id: string | null;
          style_name: string | null;
          garment_name: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      invoices: { Row: InvoiceRow; Insert: never; Update: never; Relationships: [] };
      invoice_items: {
        Row: {
          id: string;
          business_id: string;
          invoice_id: string;
          position: number;
          description: string;
          quantity: number;
          unit_price: string;
          line_total: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      payments: { Row: PaymentRow; Insert: never; Update: never; Relationships: [] };
      payment_reversals: {
        Row: {
          id: string;
          business_id: string;
          payment_id: string;
          reason: string;
          reversed_at: string;
          created_by: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      receipts: { Row: ReceiptRow; Insert: never; Update: never; Relationships: [] };
    };
    Views: {
      invoices_with_balance: {
        Row: InvoiceRow & {
          amount_paid: string;
          balance_due: string | null;
          payment_status: PaymentStatus;
        };
        Relationships: [];
      };
      customer_balances: {
        Row: {
          customer_id: string;
          total_invoiced: string;
          total_paid: string;
          balance_due: string;
          open_invoices: number;
          overdue_invoices: number;
        };
        Relationships: [];
      };
      payments_with_status: {
        Row: PaymentRow & {
          reversal_id: string | null;
          reversal_reason: string | null;
          reversed_at: string | null;
          is_reversed: boolean;
        };
        Relationships: [];
      };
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
      dashboard_summary: {
        Args: Record<PropertyKey, never>;
        Returns: {
          today: string;
          customers_active: number;
          customers_archived: number;
          orders_total: number;
          orders_active: number;
          orders_completed: number;
          orders_delivered: number;
          orders_cancelled: number;
          deliveries_overdue: number;
          deliveries_next_7_days: number;
          invoices_draft: number;
          invoices_open: number;
          invoices_unpaid: number;
          invoices_partially_paid: number;
          invoices_overdue: number;
          outstanding_total: string;
          overdue_total: string;
        }[];
      };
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
      create_invoice_draft: {
        Args: {
          p_customer_id: string;
          p_issue_date: string | null;
          p_due_date: string | null;
          p_discount: string;
          p_notes: string | null;
          p_items: Json;
          p_client_request_id?: string | null;
        };
        Returns: string;
      };
      create_invoice_from_order: {
        Args: { p_order_id: string; p_client_request_id?: string | null };
        Returns: string;
      };
      update_invoice_draft: {
        Args: {
          p_invoice_id: string;
          p_issue_date: string | null;
          p_due_date: string | null;
          p_discount: string;
          p_notes: string | null;
          p_items: Json;
        };
        Returns: undefined;
      };
      discard_invoice_draft: { Args: { p_invoice_id: string }; Returns: undefined };
      issue_invoice: { Args: { p_invoice_id: string }; Returns: string };
      void_invoice: { Args: { p_invoice_id: string; p_reason: string }; Returns: undefined };
      create_replacement_draft: {
        Args: { p_voided_invoice_id: string; p_client_request_id?: string | null };
        Returns: string;
      };
      record_payment: {
        Args: {
          p_invoice_id: string;
          p_amount: string;
          p_method: PaymentMethod;
          p_paid_at: string;
          p_transaction_reference: string | null;
          p_notes: string | null;
          p_client_request_id?: string | null;
        };
        Returns: { payment_id: string; receipt_id: string };
      };
      reverse_payment: { Args: { p_payment_id: string; p_reason: string }; Returns: undefined };
    };
    Enums: { order_status: OrderStatus; invoice_status: InvoiceStatus; payment_method: PaymentMethod };
    CompositeTypes: { [_ in never]: never };
  };
};
