import { Line, Svg, Text, View } from "@react-pdf/renderer";

import { PDF_DISPLAY_FONT } from "@/lib/pdf/fonts";
import { C } from "@/lib/pdf/styles";

/**
 * The tape measure on paper. Full length = 100%; the yellow part is how much
 * has been paid. Ticks every 2%, longer every 10%, numbered every 10.
 * `width` is the drawing width in points (the page's content width).
 */
export function PdfTape({ width, percent, height = 18 }: { width: number; percent: number; height?: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = (width * pct) / 100;
  const ticks: { x: number; long: boolean }[] = [];
  for (let i = 2; i < 100; i += 2) ticks.push({ x: (width * i) / 100, long: i % 10 === 0 });

  return (
    <View style={{ width, height, position: "relative" }}>
      <View style={{ position: "absolute", left: 0, top: 0, width, height, backgroundColor: C.tapeTrack, borderRadius: 2 }} />
      {pct > 0 ? (
        <View style={{ position: "absolute", left: 0, top: 0, width: filled, height, backgroundColor: C.tape, borderRadius: 2 }}>
          <View style={{ position: "absolute", left: 0, top: 0, width: 3, height, backgroundColor: C.text }} />
        </View>
      ) : null}
      <Svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }}>
        {ticks.map((t) => (
          <Line
            key={t.x}
            x1={t.x}
            x2={t.x}
            y1={height}
            y2={height - (t.long ? height * 0.6 : height * 0.32)}
            stroke={C.text}
            strokeWidth={t.long ? 0.8 : 0.5}
            strokeOpacity={t.x <= filled ? 0.85 : 0.35}
          />
        ))}
      </Svg>
      {ticks
        .filter((t) => t.long)
        .map((t, i) => (
          <Text
            key={t.x}
            style={{
              position: "absolute",
              top: 1.5,
              left: t.x - 12,
              width: 10,
              textAlign: "right",
              fontSize: 5.5,
              fontWeight: 700,
              lineHeight: 1,
              color: t.x <= filled ? "#2a2200" : C.faint,
            }}
          >
            {(i + 1) * 10}
          </Text>
        ))}
    </View>
  );
}

/** A plain length of tape across the top edge of the page (decoration only). */
export function PdfTapeEdge({ width }: { width: number }) {
  const height = 8;
  const ticks: number[] = [];
  for (let x = 6; x < width; x += 6) ticks.push(x);
  return (
    <View fixed style={{ position: "absolute", top: 0, left: 0, width, height, backgroundColor: C.tape }}>
      <Svg width={width} height={height}>
        {ticks.map((x, i) => (
          <Line key={x} x1={x} x2={x} y1={height} y2={i % 5 === 4 ? 2.5 : 5} stroke={C.text} strokeWidth={0.5} strokeOpacity={0.7} />
        ))}
      </Svg>
    </View>
  );
}

/**
 * "Body Amor" watermark: very faint indigo, set diagonally across the middle
 * of every page. Faint enough not to get in the way of reading or printing.
 */
export function PdfWatermark({ pageWidth, pageHeight, fontSize }: { pageWidth: number; pageHeight: number; fontSize: number }) {
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: 0,
        top: pageHeight / 2 - fontSize * 0.55,
        width: pageWidth,
        alignItems: "center",
        transform: "rotate(-28deg)",
      }}
    >
      <Text
        style={{
          fontFamily: PDF_DISPLAY_FONT,
          fontWeight: 700,
          fontSize,
          lineHeight: 1,
          color: C.ink,
          opacity: 0.055,
        }}
      >
        Body Amor
      </Text>
    </View>
  );
}
