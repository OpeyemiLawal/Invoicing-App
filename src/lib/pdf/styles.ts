import { StyleSheet } from "@react-pdf/renderer";

import { PDF_DISPLAY_FONT, PDF_FONT } from "@/lib/pdf/fonts";

/**
 * Same language as the app ("indigo and tape"), tuned for paper:
 * indigo ink on white, hairline rules, no filled backgrounds except the tape.
 */
export const C = {
  text: "#16173a",
  ink: "#1d2366",
  muted: "#5b5f80",
  faint: "#8a8eab",
  border: "#dfe1ea",
  tape: "#f6c62b",
  tapeTrack: "#eceef5",
  danger: "#c0392f",
  success: "#1e7a53",
};

export const s = StyleSheet.create({
  // Large text sets its own lineHeight below; otherwise it inherits the body's and overlaps.
  page: { fontFamily: PDF_FONT, fontSize: 9.5, color: C.text, paddingHorizontal: 44, paddingTop: 34, paddingBottom: 40, lineHeight: 1.45 },
  display: { fontFamily: PDF_DISPLAY_FONT, fontWeight: 700, color: C.ink, lineHeight: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 22, marginBottom: 26 },
  brandBlock: { flexDirection: "row", gap: 10, maxWidth: 270 },
  logo: { width: 48, height: 48, objectFit: "contain" },
  businessName: { fontSize: 13, fontWeight: 700, lineHeight: 1.25, marginBottom: 2, color: C.ink },
  muted: { color: C.muted },
  docTitle: { fontFamily: PDF_DISPLAY_FONT, fontWeight: 700, fontSize: 38, color: C.ink, textAlign: "right", lineHeight: 1 },
  docNumber: { fontSize: 10.5, fontWeight: 700, textAlign: "right", marginTop: 6 },
  metaRow: { flexDirection: "row", justifyContent: "flex-end", gap: 6, marginTop: 1.5 },
  section: { flexDirection: "row", justifyContent: "space-between", marginBottom: 20 },
  label: { fontSize: 8.5, color: C.muted, marginBottom: 3 },
  bold: { fontWeight: 700 },
  table: { borderTopWidth: 1.25, borderColor: C.ink },
  th: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 2, borderBottomWidth: 0.75, borderColor: C.border },
  thText: { fontSize: 8.5, color: C.muted },
  tr: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 2, borderBottomWidth: 0.75, borderColor: C.border },
  colDesc: { flex: 1, paddingRight: 8 },
  colQty: { width: 40, textAlign: "right" },
  colPrice: { width: 90, textAlign: "right" },
  colTotal: { width: 95, textAlign: "right" },
  totals: { marginTop: 14, marginLeft: "auto", width: 250 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    marginTop: 3,
    borderTopWidth: 1.25,
    borderColor: C.ink,
  },
  footer: { marginTop: 30, paddingTop: 10, borderTopWidth: 0.75, borderColor: C.border, color: C.muted, fontSize: 8.5 },
  stamp: {
    position: "absolute",
    top: 330,
    left: 90,
    fontFamily: PDF_DISPLAY_FONT,
    fontSize: 96,
    fontWeight: 700,
    opacity: 0.1,
    transform: "rotate(-30deg)",
  },
  banner: { padding: 10, borderRadius: 4, marginBottom: 16, borderWidth: 1 },
});
