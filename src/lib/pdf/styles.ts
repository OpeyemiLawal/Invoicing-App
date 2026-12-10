import { StyleSheet } from "@react-pdf/renderer";

import { PDF_FONT } from "@/lib/pdf/fonts";

// Calm, print-friendly palette matching the app (charcoal text, bronze accent).
export const C = {
  text: "#2b2724",
  muted: "#7a7169",
  border: "#e4ded6",
  soft: "#f6f3ef",
  brand: "#9a7448",
  danger: "#b4232a",
  success: "#1f7a4d",
};

export const s = StyleSheet.create({
  // Large text sets its own lineHeight below; otherwise it inherits the body's and overlaps.
  page: { fontFamily: PDF_FONT, fontSize: 9.5, color: C.text, padding: 40, lineHeight: 1.4 },
  bigAmount: { fontSize: 18, fontWeight: 700, lineHeight: 1.25, marginVertical: 2 },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  brandBlock: { flexDirection: "row", gap: 10, maxWidth: 300 },
  logo: { width: 52, height: 52, objectFit: "contain" },
  businessName: { fontSize: 14, fontWeight: 700, lineHeight: 1.25, marginBottom: 2 },
  muted: { color: C.muted },
  docTitle: { fontSize: 20, fontWeight: 700, textAlign: "right", letterSpacing: 1, lineHeight: 1.2, marginBottom: 2 },
  docNumber: { fontSize: 10, textAlign: "right", marginTop: 2 },
  metaRow: { flexDirection: "row", justifyContent: "flex-end", gap: 6, marginTop: 1 },
  section: { flexDirection: "row", justifyContent: "space-between", marginBottom: 18 },
  label: { fontSize: 8, color: C.muted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 3 },
  bold: { fontWeight: 700 },
  table: { borderTopWidth: 1, borderColor: C.border },
  th: { flexDirection: "row", backgroundColor: C.soft, paddingVertical: 6, paddingHorizontal: 8 },
  tr: { flexDirection: "row", paddingVertical: 7, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: C.border },
  colDesc: { flex: 1, paddingRight: 8 },
  colQty: { width: 40, textAlign: "right" },
  colPrice: { width: 90, textAlign: "right" },
  colTotal: { width: 95, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "auto", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    marginTop: 3,
    borderTopWidth: 1,
    borderColor: C.text,
  },
  footer: { marginTop: 28, paddingTop: 10, borderTopWidth: 1, borderColor: C.border, color: C.muted },
  stamp: {
    position: "absolute",
    top: 330,
    left: 90,
    fontSize: 72,
    fontWeight: 700,
    opacity: 0.12,
    transform: "rotate(-30deg)",
  },
  banner: { padding: 10, borderRadius: 4, marginBottom: 16, borderWidth: 1 },
});
