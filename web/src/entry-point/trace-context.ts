export type SpanContext = Readonly<{ traceId: string; spanId: string }>;

// W3C Trace Context: version 00, then the trace, the parent span and the sampled flag.
export const toTraceparent = ({ traceId, spanId }: SpanContext): string =>
  `00-${traceId}-${spanId}-01`;
